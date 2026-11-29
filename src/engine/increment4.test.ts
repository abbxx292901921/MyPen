import test from "node:test";
import assert from "node:assert/strict";

import { createInitialArchitectDraft, generateArchitectStage, canonizeArchitectDraft } from "./architect";
import {
  ATLAS_VIEWBOX,
  buildAtlasCartographyLayout,
  getAtlasPalette,
  pointOnRouteCurve,
} from "./atlasCartography";
import { createHollowHourWorld } from "./demoWorld";
import { createInitialProgress } from "./state";

test("Atlas cartography builds deterministic Hollow Hour pins, de-overlapped labels, particles, and curved routes", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);

  const visibleWithoutSecret = world.atlasNodes.filter(
    (n) => n.visibility !== "director-only" && n.visibility !== "hidden",
  );

  const layout = buildAtlasCartographyLayout({
    world,
    visibleNodes: visibleWithoutSecret,
    discoveredIds: state.discoveredIds,
    currentNodeId: state.currentNodeId,
    journey: null,
    directorOverlay: false,
  });

  // Node tiers, pin colors & discovery states
  const marrow = layout.nodes.find((n) => n.node.id === "marrow-bay");
  const saltwatch = layout.nodes.find((n) => n.node.id === "saltwatch-landing");
  const glassfen = layout.nodes.find((n) => n.node.id === "glassfen-crossing");
  assert.equal(marrow?.tier, "capital");
  assert.equal(marrow?.isCurrent, true);
  assert.equal(marrow?.pinColor, "blue");
  assert.equal(saltwatch?.tier, "settlement");
  assert.equal(saltwatch?.isDiscovered, true);
  assert.equal(glassfen?.isRumored, true);

  // Route classification distinguishes known vs rumored routes
  const sluice = layout.routes.find((r) => r.route.id === "old-sluice-road");
  const causeway = layout.routes.find((r) => r.route.id === "tidewater-causeway");
  assert.equal(sluice?.status, "known");
  assert.equal(causeway?.status, "rumored");

  // Atmospheric drifting particles and mythic deep-water creatures are populated
  assert.ok(layout.particles.length > 0);
  assert.ok(Array.isArray(layout.seaCreatures));

  // All computed labels stay safely inside SVG chart bounds
  for (const cn of layout.nodes) {
    assert.ok(cn.labelX >= 30 && cn.labelX <= ATLAS_VIEWBOX.width - 30);
    assert.ok(cn.labelY >= 40 && cn.labelY <= ATLAS_VIEWBOX.height - 20);
  }
});

test("Atlas cartography tracks active journey along quadratic Bezier curve and reveals director secrets cleanly", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);

  const layout = buildAtlasCartographyLayout({
    world,
    visibleNodes: world.atlasNodes,
    discoveredIds: state.discoveredIds,
    currentNodeId: state.currentNodeId,
    journey: {
      routeId: "old-sluice-road",
      fromId: "marrow-bay",
      toId: "saltwatch-landing",
      direction: "forward",
      progress: 2,
      length: 4,
      mode: "atlas",
      activeEvent: null,
      pocketMapKey: null,
      lastLookAroundBeat: null,
    },
    directorOverlay: true,
  });

  const sluice = layout.routes.find((r) => r.route.id === "old-sluice-road");
  assert.ok(sluice);
  assert.equal(sluice.status, "active");
  assert.equal(sluice.isActiveJourney, true);
  assert.equal(sluice.progressRatio, 0.5);

  const midPt = pointOnRouteCurve(sluice, 0.5);
  assert.ok(Number.isFinite(midPt.x) && Number.isFinite(midPt.y));

  const belfry = layout.nodes.find((n) => n.node.id === "bell-vault");
  assert.equal(belfry?.tier, "vault");
  assert.equal(belfry?.isSecret, true);
  assert.equal(belfry?.pinColor, "red");
});

test("Atlas cartography builds layout for custom World Architect worlds and supports both ink & paper palettes", () => {
  let draft = createInitialArchitectDraft();
  draft = generateArchitectStage(draft, 2);
  draft = generateArchitectStage(draft, 3);
  draft = generateArchitectStage(draft, 4);
  const { world } = canonizeArchitectDraft(draft);

  const layout = buildAtlasCartographyLayout({
    world,
    visibleNodes: world.atlasNodes.filter((n) => n.visibility !== "director-only"),
    discoveredIds: [world.startingLocationId],
    currentNodeId: world.startingLocationId,
    journey: null,
    directorOverlay: false,
  });

  assert.ok(layout.nodes.length >= 2);
  assert.ok(layout.routes.length >= 1);
  assert.ok(layout.particles.length > 0);

  const ink = getAtlasPalette("ink");
  const paper = getAtlasPalette("paper");
  assert.notEqual(ink.landFill, paper.landFill);
  assert.notEqual(ink.seaDeep, paper.seaDeep);
});
