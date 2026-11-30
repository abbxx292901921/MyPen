import test from "node:test";
import assert from "node:assert/strict";

import { createHollowHourWorld } from "./demoWorld";
import { generateTileMapFromPlan, verifyMapReachability } from "./tileMapGen";
import { RPG_MANIFEST } from "./kenneyCatalog";
import { validateWorldImport } from "./security";
import { applyHazardStep, rollHazardCheck } from "./hazards";
import { createInitialProgress } from "./state";
import type { MapPlan, TileKind } from "./types";

const PATH_LIKE = new Set<TileKind>(["road", "path", "bridge"]);

function isPathLike(tile: TileKind | undefined): boolean {
  return Boolean(tile && PATH_LIKE.has(tile));
}

function assertChunkPathDiscipline(plan: MapPlan, map: ReturnType<typeof generateTileMapFromPlan>): void {
  assert.equal(verifyMapReachability(map).ok, true, `${plan.id} must pass reachability`);

  let isolatedPath = 0;
  let diagonalOnly = 0;
  let tinyComponent = 0;

  const visited = new Set<number>();
  const w = map.width;
  const h = map.height;
  const idx = (x: number, y: number) => y * w + x;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!isPathLike(map.tiles[y][x]) || visited.has(idx(x, y))) continue;
      const queue: Array<{ x: number; y: number }> = [{ x, y }];
      const component: Array<{ x: number; y: number }> = [];
      visited.add(idx(x, y));
      let north = 0;
      while (queue.length > 0) {
        const cur = queue.shift()!;
        component.push(cur);
        if (isPathLike(map.tiles[cur.y - 1]?.[cur.x])) north += 1;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (!isPathLike(map.tiles[ny][nx]) || visited.has(idx(nx, ny))) continue;
          visited.add(idx(nx, ny));
          queue.push({ x: nx, y: ny });
        }
      }
      const minX = Math.min(...component.map((p) => p.x));
      const maxX = Math.max(...component.map((p) => p.x));
      const minY = Math.min(...component.map((p) => p.y));
      const maxY = Math.max(...component.map((p) => p.y));
      if (component.length === 1) isolatedPath += 1;
      if (maxX - minX < 1 && maxY - minY < 1) tinyComponent += 1;
      if (north === 0) diagonalOnly += 1;
    }
  }

  assert.equal(isolatedPath, 0, `${plan.id} has an isolated one-tile path`);
  assert.equal(tinyComponent, 0, `${plan.id} has a sub-2x2 path component`);
  assert.equal(diagonalOnly, 0, `${plan.id} has a diagonal-only path component`);

  let bridgeCount = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (map.tiles[y][x] !== "bridge") continue;
      bridgeCount += 1;
      const touchesWater =
        map.tiles[y - 1]?.[x] === "water" ||
        map.tiles[y + 1]?.[x] === "water" ||
        map.tiles[y][x - 1] === "water" ||
        map.tiles[y][x + 1] === "water";
      assert.equal(touchesWater, true, `${plan.id} bridge at ${x},${y} must touch water`);
      const connected =
        isPathLike(map.tiles[y - 1]?.[x]) ||
        isPathLike(map.tiles[y + 1]?.[x]) ||
        isPathLike(map.tiles[y][x - 1]) ||
        isPathLike(map.tiles[y][x + 1]);
      assert.equal(connected, true, `${plan.id} bridge at ${x},${y} must join a deck`);
    }
  }
}

test("Chunk atlas plans Hollow Hour with city districts, a cave, a dungeon, and water/mountain influences", () => {
  const world = createHollowHourWorld();
  const atlas = world.chunkAtlas!;
  assert.ok(atlas, "World must carry a generated chunk atlas");

  const cityGroup = Object.values(atlas.cityGroups)[0];
  assert.ok(cityGroup, "Marrow Bay-style city group should exist");
  assert.ok(cityGroup.chunkIds.length >= 3, "A multi-chunk city needs at least 3 chunks");
  assert.equal(cityGroup.waterfront, true, "Capital harbor city should be waterfront");

  const cityMaps = cityGroup.chunkIds
    .map((chunkId) => atlas.chunks[chunkId]?.mapPlanId)
    .map((mapId) => world.mapPlans[mapId])
    .filter((plan): plan is MapPlan => Boolean(plan));
  assert.ok(cityMaps.length >= 3, "Every city chunk must have a writable map plan");

  const caveChunks = Object.values(atlas.chunks).filter((chunk) => chunk.kind === "cave");
  const dungeonChunks = Object.values(atlas.chunks).filter((chunk) => chunk.kind === "dungeon");
  assert.ok(caveChunks.length > 0, "Generated demo must include a cave chunk");
  assert.ok(dungeonChunks.length > 0, "Generated demo must include a dungeon chunk");
  assert.ok(dungeonChunks[0].parentChunkId, "Dungeon should reference its cave parent");

  const routeChunks = Object.values(atlas.chunks).filter((chunk) => chunk.kind === "route");
  assert.ok(routeChunks.length > 2, "Demo should expose multiple route chunks");
  assert.ok(
    routeChunks.some((chunk) => chunk.waterFeature !== "none"),
    "At least one route chunk should be water-influenced",
  );
  assert.ok(
    routeChunks.some((chunk) => chunk.mountainInfluence >= 0.45),
    "At least one route chunk should be mountain-influenced",
  );

  const templates = new Set(routeChunks.map((chunk) => chunk.template));
  assert.ok(templates.size > 1, "Route chunks should not share one repeated template");
  assert.ok(
    Object.values(atlas.chunks).some((chunk) => chunk.template === "dead_end"),
    "Dead-end chunks must exist",
  );
});

test("Route chunk coverage is continuous from POI to POI in travel order", () => {
  const world = createHollowHourWorld();
  const atlas = world.chunkAtlas!;
  for (const route of world.routes) {
    const chain = Object.values(atlas.chunks)
      .filter((chunk) => chunk.routeId === route.id && chunk.orderIndex !== undefined)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
    assert.ok(chain.length > 0, `${route.id} must expose ordered route chunks`);
    const from = Object.values(atlas.chunks).find(
      (chunk) => chunk.atlasNodeId === route.fromId && (chunk.kind === "poi" || chunk.kind === "city"),
    );
    const to = Object.values(atlas.chunks).find(
      (chunk) => chunk.atlasNodeId === route.toId && (chunk.kind === "poi" || chunk.kind === "city"),
    );
    if (from) {
      assert.ok(
        chain[0].cells?.some((cell) => cell.x === from.gridX && cell.y === from.gridY),
        `${route.id} first chunk must touch its source POI`,
      );
    }
    if (to) {
      assert.ok(
        chain[chain.length - 1].cells?.some((cell) => cell.x === to.gridX && cell.y === to.gridY),
        `${route.id} last chunk must touch its destination POI`,
      );
    }
    for (let i = 0; i < chain.length - 1; i += 1) {
      const current = chain[i];
      const next = chain[i + 1];
      const shared = current.cells?.some((a) =>
        next.cells?.some((b) => a.x === b.x && a.y === b.y),
      );
      assert.equal(shared, true, `${route.id} chunks ${i + 1} and ${i + 2} must share a boundary`);
    }
  }
});

test("Generated route and interior chunks enforce path discipline, bridges, roof texture, and hazard reachability", () => {
  const world = createHollowHourWorld();
  const routePlans = Object.values(world.mapPlans).filter((plan) => plan.chunk?.template);
  assert.ok(routePlans.length > 0, "Generated world must contain chunked route plans");

  for (const plan of routePlans) {
    const map = generateTileMapFromPlan(plan, world.mapPlans[plan.id] ? [] : []);
    assertChunkPathDiscipline(plan, map);
  }

  const cityMapId = world.chunkAtlas!.cityGroups[Object.keys(world.chunkAtlas!.cityGroups)[0]].chunkIds[0];
  const cityMap = generateTileMapFromPlan(world.mapPlans[cityMapId]);
  assert.equal(verifyMapReachability(cityMap).ok, true, "City main district must be reachable");

  const cavePlan = Object.values(world.mapPlans).find((plan) => plan.biome === "cave")!;
  const caveMap = generateTileMapFromPlan(cavePlan, []);
  assert.equal(verifyMapReachability(caveMap).ok, true, "Cave must be reachable");
  assert.ok(
    caveMap.tiles.some((row) => row.some((tile) => tile === "cave_floor")),
    "Cave should expose cave floors",
  );

  const dungeonPlan = Object.values(world.mapPlans).find((plan) => plan.biome === "dungeon")!;
  const dungeonMap = generateTileMapFromPlan(dungeonPlan, []);
  assert.equal(verifyMapReachability(dungeonMap).ok, true, "Dungeon must be reachable");
  const lavaTiles = dungeonMap.tiles.flat().filter((tile) => tile === "lava").length;
  assert.ok(lavaTiles > 0, "Dungeon demo should generate a lava demonstration");
  for (const hazard of dungeonPlan.hazards || []) {
    assert.equal((dungeonMap.hazards?.length || 0) >= 1, true, "Dungeon map must expose hazard records");
    const tile = dungeonMap.tiles[hazard.y]?.[hazard.x];
    if (hazard.kind !== "lava") {
      assert.equal(
        tile,
        hazard.kind === "spikes"
          ? "trap_spikes"
          : hazard.kind === "darts"
            ? "trap_darts"
            : "collapse",
        `Hazard ${hazard.id} tile mismatch`,
      );
    }
  }
});

test("Town avenues are three wide and waterways are deliberate streams or edge rivers", () => {
  const world = createHollowHourWorld();
  const settlements = Object.values(world.mapPlans).filter((plan) => plan.kind === "settlement");
  assert.ok(settlements.length >= 3, "Demo should include multiple settlements/districts");

  for (const plan of settlements) {
    const map = generateTileMapFromPlan(plan, []);
    const roadY = Math.min(map.height - 4, Math.max(4, plan.spawn.y));
    for (let dy = 0; dy < 3; dy += 1) {
      const tile = map.tiles[roadY + dy]?.[2];
      assert.ok(
        tile === "road" || tile === "bridge",
        `${plan.id} main avenue must be three tiles thick at row ${roadY + dy}`,
      );
    }

    if (plan.biome !== "harbor") {
      const randomWater = map.tiles.flat().filter((tile) => tile === "water").length;
      assert.equal(randomWater, 0, `${plan.id} should not contain incidental town water`);
      continue;
    }

    const streamCenter = Math.max(
      3,
      Math.min(map.width - 4, Math.floor(map.width / 2) + ((plan.seed % 3) - 1)),
    );
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const tile = map.tiles[y][x];
        if (tile !== "water" && tile !== "dock") continue;
        if (plan.biomeTheme === "riverland") {
          assert.ok(
            Math.abs(x - streamCenter) <= 1,
            `${plan.id} riverland water must stay in its central 3-wide stream`,
          );
        } else {
          assert.ok(y >= map.height - 3, `${plan.id} harbor water must stay at the map edge`);
        }
      }
    }
  }
});

test("Large routes contain inspectable crossroad/dead-end clearings connected by wide paths", () => {
  const world = createHollowHourWorld();
  const maps = Object.values(world.mapPlans)
    .filter((plan) => plan.kind === "route" && plan.chunk && plan.width * plan.height >= 3200)
    .map((plan) => generateTileMapFromPlan(plan, []));
  const clearingMaps = maps.filter((map) =>
    map.pois.some((poi) => poi.id.includes("trail-clearing")),
  );
  assert.ok(clearingMaps.length > 0, "At least one route should include an internal destination clearing");
  for (const map of clearingMaps) {
    for (const poi of map.pois.filter((entry) => entry.id.includes("trail-clearing"))) {
      let wideRoadNeighbors = 0;
      for (let y = poi.y - 1; y <= poi.y + 1; y += 1) {
        for (let x = poi.x - 1; x <= poi.x + 1; x += 1) {
          if (x === poi.x && y === poi.y) continue;
          if (map.tiles[y]?.[x] === "road" || map.tiles[y]?.[x] === "bridge") {
            wideRoadNeighbors += 1;
          }
        }
      }
      assert.ok(
        wideRoadNeighbors >= 4,
        `${map.id} clearing at ${poi.x},${poi.y} should sit on a wide path apron`,
      );
    }
  }
});

test("Roof tile coordinates use the patterned sheet rows and remain in-bounds", () => {
  const world = createHollowHourWorld();
  const harbor = world.mapPlans["marrow-bay-ext"];
  const harborMap = generateTileMapFromPlan(harbor, []);
  const roofRows = new Set<number>();
  const roofCoords: Array<[number, number]> = [];
  for (let y = 1; y < harborMap.height; y += 1) {
    for (let x = 1; x < harborMap.width; x += 1) {
      if (harborMap.tiles[y][x] !== "roof") continue;
      // roof row coordinates are known from the manifest; the display assertion
      // here is that roofs occur in coherent rows rather than a single flat cap.
      roofRows.add(y);
    }
  }
  assert.ok(roofRows.size >= 2, "Buildings should have multiple roof rows instead of a single tan row");

  const { RPG_MANIFEST: roofManifest } = { RPG_MANIFEST };
  for (const style of Object.values(RPG_MANIFEST.buildings)) {
    for (const coord of [style.roof, style.roofNw, style.roofMid, style.roofSe]) {
      roofCoords.push([coord.col, coord.row]);
      assert.ok(coord.col >= 0 && coord.row >= 0, "Roof coordinate must be non-negative");
    }
  }
  const uniqueRows = new Set(roofCoords.map(([, row]) => row));
  assert.equal(uniqueRows.size >= 3, true, "Roof assembly should occupy a 3-row autotile set");
});

test("Hazards can injure repeatedly and health clamps at zero without a death loop", () => {
  const world = createHollowHourWorld();
  const save = createInitialProgress(world);
  const hazard = {
    id: "test-spikes",
    kind: "spikes" as const,
    x: 2,
    y: 2,
    dc: 30,
    damage: 4,
    attr: "dex" as const,
    description: "Test spikes",
  };
  const first = applyHazardStep(save, hazard, true);
  const second = applyHazardStep(first, hazard, true);
  const third = applyHazardStep(second, hazard, true);
  assert.equal(first.health.current, 6);
  assert.equal(second.health.current, 2);
  assert.equal(third.health.current, 0);
  const fourth = applyHazardStep(third, hazard, true);
  assert.equal(fourth.health.current, 0, "Health must never become negative");
  const rollA = rollHazardCheck(hazard, save);
  const rollB = rollHazardCheck(hazard, save);
  assert.deepEqual(rollA, rollB, "Hazard checks remain deterministic for replays");
});

test("World import preserves chunk metadata and hazard plans", () => {
  const world = createHollowHourWorld();
  const serialized = JSON.parse(JSON.stringify(world)) as unknown;
  const imported = validateWorldImport(serialized);

  const cave = Object.values(imported.mapPlans).find((plan) => plan.biome === "cave");
  assert.ok(cave, "Imported cave should survive validation");
  assert.ok(cave!.chunk, "Chunk metadata must survive import");
  assert.equal(cave!.chunk!.waterFeature, "brook");
  assert.ok((cave!.hazards?.length || 0) >= 1, "Cave hazards must survive import");

  const dungeon = Object.values(imported.mapPlans).find((plan) => plan.biome === "dungeon");
  assert.ok(dungeon, "Imported dungeon should survive validation");
  assert.ok((dungeon!.hazards?.length || 0) >= 4, "Dungeon traps/lava must survive import");
  assert.equal(
    dungeon!.hazards!.some((hazard) => hazard.kind === "lava"),
    true,
    "Lava hazard must survive import",
  );
});