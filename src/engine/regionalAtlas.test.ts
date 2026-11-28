import test from "node:test";
import assert from "node:assert/strict";
import { createHollowHourWorld } from "./demoWorld";
import { generateRegionalAtlas, tileForRegionalCell } from "./regionalAtlas";
import { createInitialProgress } from "./state";
import type { MapTilesManifest } from "./kenneyTiles";

const manifest = { tileSize: 64, connectors: { yellowPath: ["road.png"] }, biomes: { grass: { full: "full.png", threeByThree: Array(9).fill("tile.png"), twoByTwo: [] }, stone: { full: "sea.png", threeByThree: Array(9).fill("sea.png"), twoByTwo: [] } } } as unknown as MapTilesManifest;

test("regional continent is deterministic, graph-connected, and has a ??? rumor", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);
  const a = generateRegionalAtlas(world, state);
  const b = generateRegionalAtlas(world, state);
  assert.deepEqual(a, b);
  assert.ok(a.cells.flat().filter((cell) => cell.land).length > 250);
  assert.ok(a.pins.some((pin) => pin.level === "rumored" && pin.label === "???"));
  for (const pin of a.pins) {
    assert.ok(a.cells[pin.y][pin.x].land);
    if (pin.level !== "hidden") assert.notEqual(a.cells[pin.y][pin.x].fog, "hidden");
  }
  assert.ok(a.pins.some((pin) => pin.level === "hidden"), "director-only POIs stay hidden");
  assert.ok(a.cells.flat().some((cell) => cell.road));
  assert.ok(tileForRegionalCell(manifest, a, a.pins[0].x, a.pins[0].y));
});

test("an explored legacy save still has an unknown-coordinate ??? preview rumor", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);
  state.discoveredIds = world.atlasNodes.map((node) => node.id);
  for (const node of world.atlasNodes) node.visibility = "discovered";
  const atlas = generateRegionalAtlas(world, state);
  assert.ok(atlas.pins.some((pin) => pin.level === "rumored" && pin.label === "???" && pin.node.id.startsWith("rumor-")));
});

test("different seeds change the continent without moving canonical POI anchors", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);
  const a = generateRegionalAtlas(world, state);
  const b = generateRegionalAtlas({ ...world, seed: world.seed + 1 }, state);
  assert.notDeepEqual(a.cells.map((row) => row.map((cell) => cell.land)), b.cells.map((row) => row.map((cell) => cell.land)));
  assert.deepEqual(a.pins.map(({ x, y }) => ({ x, y })), b.pins.map(({ x, y }) => ({ x, y })));
});
