import test from "node:test";
import assert from "node:assert/strict";

import { createHollowHourWorld } from "./demoWorld";
import {
  createEncounterFromRouteEvent,
  dismissConcludedEncounter,
  findSignificantFastTravelEvent,
  resolveNarrativeEncounter,
} from "./encounters";
import { generateMockReply } from "./mockDirector";
import { parseDirectorReply } from "./protocol";
import {
  validateImageUploadFile,
  validateWorldImport,
} from "./security";
import {
  applyDelta,
  bumpWorldVersion,
  createInitialProgress,
  hydrateProgress,
} from "./state";
import {
  createTacticalEncounter,
  detachTacticalView,
  executeTacticalAction,
} from "./tactical";
import { generateTileMapFromPlan, verifyMapReachability } from "./tileMapGen";
import { DEFAULT_SETTINGS } from "./config";

test("validateWorldImport preserves npcTemplates, questTemplates, route event kinds, POI kinds, biomes, and version", () => {
  const sourceWorld = createHollowHourWorld();
  sourceWorld.version = 4;

  const reimported = validateWorldImport(sourceWorld);
  assert.equal(reimported.version, 4);
  assert.equal(reimported.npcTemplates.length, sourceWorld.npcTemplates.length);
  assert.equal(reimported.questTemplates.length, sourceWorld.questTemplates.length);

  // Event kinds & peaceful flags survive
  const sluiceRoute = reimported.routes.find((r) => r.name === "Old Sluice Road");
  assert.ok(sluiceRoute);
  assert.equal(sluiceRoute.biome, "coastal-marsh");
  assert.ok(sluiceRoute.eventTable.some((e) => e.kind === "broken-cart"));
  assert.ok(sluiceRoute.eventTable.some((e) => e.kind === "pilgrim"));
  assert.ok(sluiceRoute.eventTable.some((e) => e.kind === "danger"));

  const causewayRoute = reimported.routes.find(
    (r) => r.name === "Tidewater Causeway",
  );
  assert.ok(causewayRoute);
  assert.ok(causewayRoute.eventTable.some((e) => e.kind === "rumor"));

  // Map plan biomes & POI kinds survive
  const harborMap = Object.values(reimported.mapPlans).find(
    (m) => m.name === "Marrow Bay — Harbor Quarter",
  );
  assert.ok(harborMap);
  assert.equal(harborMap.biome, "harbor");
  assert.ok(harborMap.pois?.some((p) => p.kind === "lore"));
  assert.ok(harborMap.pois?.some((p) => p.kind === "examine"));

  const workshopMap = Object.values(reimported.mapPlans).find(
    (m) => m.name === "Mara's Clockwork Shop",
  );
  assert.ok(workshopMap);
  assert.ok(workshopMap.pois?.some((p) => p.kind === "service"));

  // Template location/target references point to regenerated node IDs
  const nodeIds = new Set(reimported.atlasNodes.map((n) => n.id));
  for (const npc of reimported.npcTemplates) {
    if (npc.locationId) assert.ok(nodeIds.has(npc.locationId));
  }
  for (const q of reimported.questTemplates) {
    if (q.targetNodeId) assert.ok(nodeIds.has(q.targetNodeId));
  }
});

test("bumpWorldVersion increments world version cleanly without invalidating saves", () => {
  const world = createHollowHourWorld();
  assert.equal(world.version, 1);

  const edited = bumpWorldVersion({
    ...world,
    title: "The Hollow Hour — Revised",
  });
  assert.equal(edited.version, 2);
  assert.equal(edited.id, world.id);

  const save = createInitialProgress(world);
  const hydrated = hydrateProgress(save, edited);
  assert.equal(hydrated.worldId, edited.id);
  assert.equal(hydrated.location, save.location);
});

test("Narrative encounters from routes and fast travel reuse EncounterRecord with tactical & director deltas", () => {
  const world = createHollowHourWorld();
  const state0 = createInitialProgress(world);
  const sluiceRoute = world.routes.find((r) => r.id === "old-sluice-road")!;

  // Fast travel finds significant event rather than silently teleporting
  const sig = findSignificantFastTravelEvent(sluiceRoute);
  assert.ok(sig);
  assert.equal(sig.event.kind, "danger");

  const enc = createEncounterFromRouteEvent(state0, sluiceRoute, sig.event, 2);
  assert.equal(enc.outcome, "pending");
  assert.equal(enc.locationId, sluiceRoute.id);
  assert.ok(enc.participants.length >= 2);
  assert.ok(enc.stakes.length > 0);
  assert.ok(enc.initialState.length > 0);

  // Tactical mode reuses pending EncounterRecord
  const withNarrativeEnc = { ...state0, activeEncounter: enc };
  const tacEnc = createTacticalEncounter(withNarrativeEnc, world);
  assert.equal(tacEnc.id, enc.id);
  assert.equal(tacEnc.title, enc.title);
  assert.deepEqual(tacEnc.participants, enc.participants);
  assert.equal(tacEnc.stakes, enc.stakes);
  assert.ok(tacEnc.tactical);

  // Detaching tactical preserves narrative encounter
  const detached = detachTacticalView({
    ...withNarrativeEnc,
    activeEncounter: tacEnc,
  });
  assert.equal(detached.activeEncounter?.id, enc.id);
  assert.equal(detached.activeEncounter?.tactical, undefined);

  // Resolving tactically or narratively sets outcome cleanly
  const resolved = resolveNarrativeEncounter(
    detached,
    "avoided",
    "Slipped past the lantern.",
  );
  assert.equal(resolved.activeEncounter?.outcome, "avoided");
  const dismissed = dismissConcludedEncounter(resolved);
  assert.equal(dismissed.activeEncounter, null);

  // Tactical strike/disengage also resolves the shared encounter
  const tacResolved = executeTacticalAction(
    { ...withNarrativeEnc, activeEncounter: tacEnc },
    "disengage",
  );
  assert.equal(tacResolved.activeEncounter?.outcome, "avoided");

  // Aurora <state> delta.encounter attaches and clears encounter
  const deltaAttached = applyDelta(state0, {
    encounter: {
      title: "Custom Dockside Confrontation",
      participants: ["Ren", "Harbor Factor"],
      locationId: "harbor-watch",
      stakes: "Keep the sealed packet dry.",
      initialState: "Two watchmen block the pilings.",
      outcome: "pending",
    },
  });
  assert.equal(
    deltaAttached.state.activeEncounter?.title,
    "Custom Dockside Confrontation",
  );

  // Mock director doorBeat attaches encounter via delta once Mara has been met
  const stateMetMara = {
    ...state0,
    flags: { ...state0.flags, met_mara: true },
  };
  const doorReply = parseDirectorReply(
    generateMockReply({
      state: stateMetMara,
      userText: "Answer the door downstairs.",
      mode: "turn",
      settings: DEFAULT_SETTINGS,
      world,
    }),
  );
  assert.ok(doorReply.delta?.encounter);
  const afterDoor = applyDelta(stateMetMara, doorReply.delta!);
  assert.equal(afterDoor.state.activeEncounter?.outcome, "pending");
});

test("Seawall Cistern dungeon room-floor layer is reachable and connected between Harbor Watch and Drowned Belfry", () => {
  const world = createHollowHourWorld();
  const cisternPlan = world.mapPlans["seawall-cistern-map"];
  assert.ok(cisternPlan);
  assert.equal(cisternPlan.biome, "interior-stone");

  const tileMap = generateTileMapFromPlan(cisternPlan);
  const reach = verifyMapReachability(tileMap);
  assert.equal(reach.ok, true, reach.unreachableTargets.join(", "));
  assert.ok(tileMap.warps.some((w) => w.targetMapId === "harbor-watch"));
  assert.ok(tileMap.warps.some((w) => w.targetMapId === "bell-vault-map"));
  // Multi-chamber stone walls carved inside dungeon interior
  const interiorWallCount = tileMap.tiles
    .slice(2, tileMap.height - 2)
    .flat()
    .filter((t) => t === "wall").length;
  assert.ok(interiorWallCount >= 8);
});

test("validateImageUploadFile enforces supported MIME types and size limits", () => {
  assert.equal(
    validateImageUploadFile({ type: "image/png", size: 1024 }).ok,
    true,
  );
  assert.equal(
    validateImageUploadFile({ type: "image/webp", size: 2048 }).ok,
    true,
  );
  assert.equal(
    validateImageUploadFile({ type: "image/svg+xml", size: 512 }).ok,
    false,
  );
  assert.equal(
    validateImageUploadFile({ type: "image/jpeg", size: 6 * 1024 * 1024 }).ok,
    false,
  );
  assert.equal(
    validateImageUploadFile({ type: "image/png", size: 0 }).ok,
    false,
  );
});
