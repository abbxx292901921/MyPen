import test from "node:test";
import assert from "node:assert/strict";

import { createHollowHourWorld } from "./demoWorld";
import { createInitialProgress } from "./state";
import type { WorldPace } from "./types";
import {
  advanceWorldSimulation,
  hydratePoi,
  mutatePoiStatus,
  normalizeWorldPace,
  revealAtlas,
} from "./worldSimulation";

function fixture(worldPace: WorldPace = "standard") {
  const world = createHollowHourWorld();
  world.worldPace = worldPace;
  world.stepsPerHour = 12;
  world.maxMajorEventsPerWeek = 2;
  const state = createInitialProgress(world);
  return { world, state };
}

test("atlas reveals are upgrade-only, journal idempotently, and hide rumored identities", () => {
  const { world, state } = fixture();
  const originalLabel = world.atlasNodes.find((node) => node.id === "bell-vault")
    ?.labelOverride;

  const rumor = revealAtlas(world, state, {
    targetIdOrCoords: "bell-vault",
    level: "rumored",
    reason: "dream",
  });
  assert.equal(rumor.previousLevel, null);
  assert.equal(rumor.level, "rumored");
  assert.equal(rumor.changed, true);
  assert.equal(
    rumor.world.atlasNodes.find((node) => node.id === "bell-vault")?.labelOverride,
    "???",
  );
  assert.equal(rumor.state.revealJournal?.length, 1);
  assert.equal(originalLabel, undefined);
  assert.equal(world.atlasNodes.find((node) => node.id === "bell-vault")?.visibility, "director-only");

  const explored = revealAtlas(rumor.world, rumor.state, {
    targetIdOrCoords: "bell-vault",
    level: "explored",
    reason: "walking discovery",
  });
  assert.equal(explored.previousLevel, "rumored");
  assert.equal(explored.state.atlasReveals?.["bell-vault"].level, "explored");
  assert.equal(
    explored.world.atlasNodes.find((node) => node.id === "bell-vault")?.labelOverride,
    undefined,
  );
  assert.equal(explored.state.revealJournal?.length, 2);

  explored.state.clock.minutes += 30;
  const repeated = revealAtlas(explored.world, explored.state, {
    targetIdOrCoords: "bell-vault",
    level: "rumored",
    labelOverride: "A secret name",
    reason: "tavern rumor",
  });
  assert.equal(repeated.changed, false);
  assert.equal(repeated.level, "explored");
  assert.equal(repeated.state.revealJournal?.length, 2);
  assert.equal(
    repeated.world.atlasNodes.find((node) => node.id === "bell-vault")?.labelOverride,
    undefined,
  );
});

test("atlas reveals resolve NPC targets, expose connected roads, and retain coordinate landmarks", () => {
  const { world, state } = fixture();
  const roadReveal = revealAtlas(world, state, {
    targetIdOrCoords: "glassfen-crossing",
    level: "charted",
    revealRoad: true,
    radiusTiles: 3,
    reason: "bought map",
  });
  assert.deepEqual(roadReveal.revealedRoads, ["glassfen-crossing→marrow-bay"]);
  assert.equal(roadReveal.radiusTiles, 3);
  assert.equal(roadReveal.state.atlasReveals?.["glassfen-crossing"].level, "charted");

  const npcReveal = revealAtlas(roadReveal.world, roadReveal.state, {
    targetIdOrCoords: "mara-voss",
    level: "charted",
    reason: "tavern rumor",
  });
  assert.equal(npcReveal.targetId, "marrow-bay");

  const landmark = revealAtlas(npcReveal.world, npcReveal.state, {
    targetIdOrCoords: { x: 920, y: 590 },
    level: "rumored",
    labelOverride: "Violet smoke",
    reason: "smoke plume",
  });
  assert.equal(landmark.resolved, true);
  assert.equal(landmark.previousLevel, null);
  assert.equal(landmark.targetId, "landmark-violet-smoke-920-590");
  assert.equal(landmark.world.atlasNodes.length, world.atlasNodes.length + 1);
  assert.equal(landmark.state.atlasReveals?.[landmark.targetId].labelOverride, "Violet smoke");
  assert.deepEqual(landmark.state.atlasReveals?.[landmark.targetId].coordinates, {
    x: 920,
    y: 590,
  });

  const sameCell = revealAtlas(landmark.world, landmark.state, {
    targetIdOrCoords: { x: 920, y: 590 },
    level: "charted",
    reason: "bought map",
  });
  assert.equal(sameCell.targetId, landmark.targetId);
  assert.equal(sameCell.world.atlasNodes.length, landmark.world.atlasNodes.length);
});

test("POI hydration enforces all eligibility paths and uses a stable versioned seed", () => {
  const { world, state } = fixture();
  const distant = world.atlasNodes.find((node) => node.id === "glassfen-crossing")!;
  distant.visibility = "hidden";
  distant.significance = { score: 20, band: "minor" };
  distant.travelMinutes = {};

  const ineligible = hydratePoi(world, state, distant.id);
  assert.equal(ineligible.eligible, false);
  assert.equal(ineligible.changed, false);
  assert.equal(ineligible.hydrated, false);

  const majorWorld = structuredClone(world);
  majorWorld.atlasNodes.find((node) => node.id === distant.id)!.significance = {
    score: 82,
    band: "major",
  };
  const first = hydratePoi(majorWorld, state, distant.id);
  const second = hydratePoi(majorWorld, state, distant.id);
  assert.deepEqual(first.eligibility, ["major"]);
  assert.equal(first.seed, `${world.seed}:${distant.id}:0`);
  assert.equal(first.seed, second.seed);
  assert.equal(first.seedHash, second.seedHash);
  assert.equal(first.changed, true);
  assert.equal(first.hydrated, true);
  assert.equal(first.world.mapPlans[distant.mapId!].seed, first.seedHash);
  assert.equal(majorWorld.atlasNodes.find((node) => node.id === distant.id)?.hydrated, false);

  const revisit = hydratePoi(first.world, first.state, distant.id);
  assert.equal(revisit.changed, false);
  assert.deepEqual(revisit.eligibility, ["major", "already-hydrated"]);
  assert.equal(revisit.seed, first.seed);
  assert.equal(revisit.state.revealJournal?.length, first.state.revealJournal?.length);

  const nearbyWorld = structuredClone(world);
  const nearby = nearbyWorld.atlasNodes.find((node) => node.id === "bell-vault")!;
  nearby.travelMinutes = { "marrow-bay": 45 };
  nearby.significance = { score: 20, band: "minor" };
  const nearResult = hydratePoi(nearbyWorld, state, nearby.id);
  assert.deepEqual(nearResult.eligibility, ["nearby"]);

  const starting = hydratePoi(world, state, "saltwatch-landing", {
    isStartingArea: true,
  });
  assert.deepEqual(starting.eligibility, ["starting-area"]);
});

test("status mutations survive before lazy hydration without generating tiles", () => {
  const { world, state } = fixture();
  const mutation = mutatePoiStatus(world, state, "glassfen-crossing", "ruined", {
    reason: "dragon raid",
  });
  assert.equal(mutation.changed, true);
  assert.equal(mutation.previousStatus, "intact");
  assert.equal(mutation.hydrated, false);
  assert.equal(mutation.state.worldEvents?.length, 1);
  assert.equal(mutation.world.worldEvents?.length, 1);
  assert.equal(world.atlasNodes.find((node) => node.id === "glassfen-crossing")?.status, "intact");

  const hydrated = hydratePoi(mutation.world, mutation.state, "glassfen-crossing", {
    isStartingArea: true,
  });
  assert.equal(hydrated.status, "ruined");
  assert.equal(hydrated.seed, `${world.seed}:glassfen-crossing:0`);
  assert.equal(hydrated.hydrated, true);

  const capped = mutatePoiStatus(mutation.world, mutation.state, "saltwatch-landing", "ruined");
  assert.equal(capped.changed, true);
  const atCap = mutatePoiStatus(capped.world, capped.state, "bell-vault", "ruined");
  assert.equal(atCap.allowed, false);
  assert.equal(atCap.changed, false);
});

test("world pace normalization applies weights, pressure, cooldowns, and setting bounds", () => {
  assert.deepEqual(
    ["slow", "standard", "chaotic"].map(
      (pace) => normalizeWorldPace(pace as WorldPace).stepWeight,
    ),
    [0.75, 1, 1.5],
  );
  assert.deepEqual(
    ["slow", "standard", "chaotic"].map(
      (pace) => normalizeWorldPace(pace as WorldPace).eventPressure,
    ),
    [0.5, 1, 2],
  );
  assert.equal(normalizeWorldPace("slow").cooldownMinutes, 4320);
  assert.equal(normalizeWorldPace("standard").cooldownMinutes, 2880);
  assert.equal(normalizeWorldPace("chaotic").cooldownMinutes, 1440);
  assert.equal(normalizeWorldPace("standard", 0, 99).stepsPerHour, 1);
  assert.equal(normalizeWorldPace("standard", 60, 99).maxMajorEventsPerWeek, 10);
  assert.equal(normalizeWorldPace("standard", 61, 0).stepsPerHour, 60);
  assert.equal(normalizeWorldPace("standard", 61, 0).maxMajorEventsPerWeek, 0);
});

test("world simulation uses paced steps, OOC does not advance time, and weekly caps roll", () => {
  for (const pace of ["slow", "standard", "chaotic"] as const) {
    const { world, state } = fixture(pace);
    const hour = advanceWorldSimulation(world, state, 60, "travel");
    assert.equal(hour.steps, pace === "slow" ? 9 : pace === "chaotic" ? 18 : 12);
    assert.equal(hour.state.clock.minutes, (state.clock.minutes + 60) % 1440);
    assert.equal(state.clock.minutes, 1180);

    const ooc = advanceWorldSimulation(world, state, 600, "OOC: rules question");
    assert.equal(ooc.minutesAdvanced, 0);
    assert.equal(ooc.steps, 0);
    assert.deepEqual(ooc.state.clock, state.clock);

    const week = advanceWorldSimulation(world, state, 7 * 1440, "weekly simulation");
    assert.ok(week.events.length > 0, `${pace} should schedule deterministic events`);
    assert.ok(week.events.length <= 2);
    assert.equal(week.state.worldEvents?.length, week.events.length);
    for (const event of week.events) {
      const node = week.world.atlasNodes.find((candidate) => candidate.id === event.poiId);
      assert.equal(event.severity, "major");
      assert.equal(node?.status, "ruined");
      assert.notEqual(node?.hydrated, true);
      assert.notEqual(node?.id, state.currentNodeId);
    }

    const later = advanceWorldSimulation(week.world, week.state, 7 * 1440, "next week");
    const end = (later.state.clock.day - 1) * 1440 + later.state.clock.minutes;
    const rolling = later.state.worldEvents!.filter(
      (event) =>
        event.severity === "major" &&
        (event.occurredAt ?? 0) > end - 7 * 1440 &&
        (event.occurredAt ?? 0) <= end,
    );
    assert.ok(rolling.length <= 2);
  }

  const { world, state } = fixture("chaotic");
  world.maxMajorEventsPerWeek = 0;
  const disabled = advanceWorldSimulation(world, state, 14 * 1440, "quiet world");
  assert.equal(disabled.events.length, 0);
  assert.equal(disabled.state.worldEvents?.length ?? 0, 0);
});
