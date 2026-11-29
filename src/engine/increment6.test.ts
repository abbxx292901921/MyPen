import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  canonizeArchitectDraft,
  createInitialArchitectDraft,
  generateArchitectStage,
} from "./architect";
import { buildAtlasCartographyLayout } from "./atlasCartography";
import {
  computeMeanderingRoadCells,
  generateGeographySpecOffline,
  rasterizeGeographyToContinent,
} from "./continentGen";
import { CUTE_FANTASY_SHEETS, getAnimatedSpriteRect } from "./cuteFantasyCatalog";
import { createHollowHourWorld } from "./demoWorld";
import {
  RPG_MANIFEST,
  pickContinentTerrainTile,
  pickRpgTileDrawSpec,
} from "./kenneyCatalog";
import { BUILDING_PREFABS, planSettlementBuildings } from "./prefabs";
import {
  canStepElevation,
  findNearestWalkableTile,
  generateTileMapFromPlan,
  isTileWalkable,
  verifyMapReachability,
} from "./tileMapGen";
import type { ContinentTerrain } from "./types";
import { buildWorldChunkGraphAndRegionBiomeGrid, verifyWorldChunkGraph } from "./worldGraph";

test("All 21 Cute Fantasy sheets exist in public/assets and House_1_Wood_Base_Blue is never referenced in src/", () => {
  const root = process.cwd();
  const publicDir = path.join(root, "public");
  for (const [key, spec] of Object.entries(CUTE_FANTASY_SHEETS)) {
    const cleanRel = spec.path.replace(/^\.\//, "");
    const abs = path.join(publicDir, cleanRel);
    assert.equal(fs.existsSync(abs), true, `Missing Cute Fantasy sheet ${key} at ${abs}`);
    assert.equal(cleanRel.includes("House_1_Wood_Base_Blue"), false, "Forbidden Cute Fantasy house sheet referenced");
  }

  const scanSrc = (dir: string): string[] => {
    const hits: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        hits.push(...scanSrc(full));
      } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
        const text = fs.readFileSync(full, "utf8");
        if (text.includes("House_1_Wood_Base_Blue_4746e837") || text.includes("House_1_Wood_Base_Blue.png")) {
          hits.push(full);
        }
      }
    }
    return hits;
  };
  assert.deepEqual(scanSrc(path.join(root, "src")), [], "House_1_Wood_Base_Blue PNG must not be referenced in app source");
});

test("Animated Cute Fantasy critters compute frame rects dynamically from natural image sizes", () => {
  const cowFrame1 = getAnimatedSpriteRect("cow", 128, 128, 1, 0);
  assert.deepEqual(cowFrame1, { x: 64, y: 0, w: 64, h: 64 });
  const slimeFrame3 = getAnimatedSpriteRect("slime", 512, 192, 3, 1);
  assert.deepEqual(slimeFrame3, { x: 192, y: 64, w: 64, h: 64 });
});

test("Kenney RPG buildings have solid 3x3 roof edges, verified floors/bridge, and north-wall-only interior windows & shelves", () => {
  assert.deepEqual(RPG_MANIFEST.terrain.wood_floor.bridge, { col: 8, row: 2 });
  assert.notEqual(
    `${RPG_MANIFEST.terrain.wood_floor.full.col},${RPG_MANIFEST.terrain.wood_floor.full.row}`,
    `${RPG_MANIFEST.props.shelf.col},${RPG_MANIFEST.props.shelf.row}`,
  );

  const world = createHollowHourWorld();
  const interiorIds = Object.values(world.mapPlans)
    .filter((p) => p.kind === "interior")
    .map((p) => p.id);
  assert.ok(interiorIds.includes("brass-kettle-2f"), "Upper loft interior brass-kettle-2f should exist");

  for (const id of interiorIds) {
    const map = generateTileMapFromPlan(world.mapPlans[id]);
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (map.tiles[y][x] === "shelf") {
          assert.ok(y <= 1, `Shelf at (${x},${y}) in ${id} must stay on north wall (y <= 1)`);
        }
        if (map.windowMask?.[y]?.[x]) {
          assert.ok(y <= 1, `Interior window at (${x},${y}) in ${id} must stay on north wall (y <= 1)`);
        }
      }
    }
    const check = verifyMapReachability(map);
    assert.equal(check.ok, true, `Interior ${id} unreachable: ${check.unreachableTargets.join(",")}`);
  }

  // Verify Hollow Hour town roofs resolve solid corner tiles instead of mismatched walls
  const town = generateTileMapFromPlan(world.mapPlans["marrow-bay-ext"]);
  let checkedRoof = false;
  for (let y = 1; y < town.height - 1; y += 1) {
    for (let x = 1; x < town.width - 1; x += 1) {
      if (town.tiles[y][x] === "roof") {
        const spec = pickRpgTileDrawSpec("roof", town.tiles, x, y, town.biome, {
          buildingStyle: town.buildingStyle,
          buildingStyleGrid: town.buildingStyleGrid,
          windowMask: town.windowMask,
        });
        assert.ok(spec.overlayRect && spec.overlayRect.w === 16 && spec.overlayRect.h === 16);
        checkedRoof = true;
      }
    }
  }
  assert.equal(checkedRoof, true);
});

test("Multi-building settlements generate 4+ non-overlapping buildings with exterior windows and pass reachability", () => {
  const { buildings, companionInteriors } = planSettlementBuildings({
    extId: "oak-haven-ext",
    atlasNodeId: "oak-haven",
    nodeName: "Oak Haven",
    width: 32,
    height: 24,
    seed: 12345,
    biome: "wooded-clearing",
    biomeTheme: "forested-town",
    existingBuildings: [],
    spawn: { x: 16, y: 12 },
  });
  assert.ok(buildings.length >= 4, `Expected >= 4 buildings, got ${buildings.length}`);
  assert.ok(Object.keys(companionInteriors).length >= 4);
  assert.ok(Object.keys(BUILDING_PREFABS).length >= 7);

  for (let i = 0; i < buildings.length; i += 1) {
    assert.ok((buildings[i].windowColumns || []).length >= 1, `Building ${buildings[i].name} missing exterior windows`);
    for (let j = i + 1; j < buildings.length; j += 1) {
      const a = buildings[i];
      const b = buildings[j];
      const overlaps =
        a.x < b.x + b.w + 1 &&
        a.x + a.w + 1 > b.x &&
        a.y < b.y + b.h + 1 &&
        a.y + a.h + 1 > b.y;
      assert.equal(overlaps, false, `Buildings ${a.name} and ${b.name} overlap`);
    }
  }
});

test("2-Tier Elevation blocks direct cliff stepping unless connected by stair/ladder/door/exit", () => {
  const elevMap = {
    width: 5,
    height: 4,
    tiles: [
      ["grass", "grass", "grass", "grass", "grass"],
      ["grass", "grass", "stair_up", "grass", "grass"],
      ["grass", "grass", "grass", "grass", "grass"],
      ["grass", "grass", "grass", "grass", "grass"],
    ] as import("./types").TileKind[][],
    elevationGrid: [
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  };

  // Blocked from climbing directly from lower ground (1,2) onto cliff (1,1)
  assert.equal(canStepElevation(elevMap, 1, 2, 1, 1), false);
  // Allowed via stair_up portal at (2,1)
  assert.equal(canStepElevation(elevMap, 2, 2, 2, 1), true);
  // Allowed moving on same elevation tier
  assert.equal(canStepElevation(elevMap, 1, 2, 2, 2), true);
});

test("Hollow Hour WorldChunkGraph and every generated MapPlan satisfy strict graph, <=200 route, and reachability invariants", () => {
  const hollow = createHollowHourWorld();
  const { chunkGraph, regionBiomeGrid } = buildWorldChunkGraphAndRegionBiomeGrid(hollow);
  assert.deepEqual(verifyWorldChunkGraph(chunkGraph, hollow.mapPlans), []);
  assert.equal(regionBiomeGrid.scaleTilesPerCell, 50);

  for (const plan of Object.values(hollow.mapPlans)) {
    if (plan.kind === "route") {
      assert.ok(plan.width <= 200 && plan.height <= 200, `Route ${plan.id} exceeds 200 tiles`);
    }
    const map = generateTileMapFromPlan(plan);
    const check = verifyMapReachability(map);
    assert.equal(check.ok, true, `Hollow Hour map ${plan.id} unreachable: ${check.unreachableTargets.join(",")}`);
  }
});

test("Seeded World Architect runs produce distinct geography + Unova chamfered yellow route polylines + non-clipping edge labels", () => {
  let d1 = createInitialArchitectDraft();
  d1.mapMode = "seeded";
  d1.worldSeed = "alpha-fjord-101";
  d1 = generateArchitectStage(d1, 2);
  d1 = generateArchitectStage(d1, 3);
  d1 = generateArchitectStage(d1, 4);
  const w1 = canonizeArchitectDraft(d1).world;

  let d2 = createInitialArchitectDraft();
  d2.mapMode = "seeded";
  d2.worldSeed = "sunken-badlands-999";
  d2 = generateArchitectStage(d2, 2);
  d2 = generateArchitectStage(d2, 3);
  d2 = generateArchitectStage(d2, 4);
  const w2 = canonizeArchitectDraft(d2).world;

  assert.notEqual(w1.seed, w2.seed);
  assert.deepEqual(verifyWorldChunkGraph(w1.chunkGraph!, w1.mapPlans), []);
  assert.deepEqual(verifyWorldChunkGraph(w2.chunkGraph!, w2.mapPlans), []);

  // Verify Unova polylines and non-clipping labels
  const layout = buildAtlasCartographyLayout({
    world: w1,
    visibleNodes: w1.atlasNodes,
    discoveredIds: w1.atlasNodes.map((n) => n.id),
    currentNodeId: w1.startingLocationId,
    journey: null,
  });
  for (const rt of layout.routes) {
    assert.ok(rt.waypoints.length >= 2);
    assert.ok(rt.pathD.startsWith("M ") && rt.pathD.includes(" L "));
  }
  for (const cn of layout.nodes) {
    assert.ok(cn.labelX >= 30 && cn.labelX <= 970);
    assert.ok(cn.labelY >= 40 && cn.labelY <= 620);
  }
});

test("4-quadrant continent auto-tiling prevents rectangular cutouts on opposite-edge & multi-biome intersections", () => {
  // Single stone strip between sand and grass & narrow sand peninsula over water
  const grid: ContinentTerrain[][] = [
    ["water", "water", "water", "water", "water"],
    ["water", "sand", "stone", "grass", "water"],
    ["water", "sand", "water", "grass", "water"],
    ["water", "water", "water", "water", "water"],
  ];
  const stoneSpec = pickContinentTerrainTile(grid, 2, 1);
  assert.ok(stoneSpec.quadrants && stoneSpec.quadrants.length === 4, "Stone ridge should compose 4 seamless 32x32 quadrants");
  assert.ok(stoneSpec.underSpecs && stoneSpec.underSpecs.length >= 1, "Stone edge should render ordered underSpecs beneath it");

  const sandBridgeSpec = pickContinentTerrainTile(grid, 1, 2);
  assert.ok(sandBridgeSpec.quadrants && sandBridgeSpec.quadrants.length === 4, "Sand peninsula should compose 4 quadrants without flat edge cutouts");
});

test("Randomized meandering roads, 1/6th secret non-displayed routes, highland-cliff ramp, findNearestWalkableTile & custom quick-launch", () => {
  const pathA = computeMeanderingRoadCells({ x: 2, y: 2 }, { x: 18, y: 12 }, 11111);
  const pathB = computeMeanderingRoadCells({ x: 2, y: 2 }, { x: 18, y: 12 }, 99999);
  assert.ok(pathA.length >= 25 && pathB.length >= 25);
  // Every step is cardinal 4-connected
  for (let i = 1; i < pathA.length; i += 1) {
    const step = Math.abs(pathA[i].x - pathA[i - 1].x) + Math.abs(pathA[i].y - pathA[i - 1].y);
    assert.equal(step, 1, "Meandering road steps must remain 4-connected");
  }
  assert.notDeepEqual(pathA, pathB, "Different seeds produce distinct road shapes");

  // Statistical verification (~1/6 of random secondary routes become secret) & hidden from grid.roads + public layout
  let totalRandomRoads = 0;
  let secretCount = 0;
  let foundSecretWorld: ReturnType<typeof canonizeArchitectDraft>["world"] | null = null;
  for (let i = 0; i < 60; i += 1) {
    const spec = generateGeographySpecOffline({
      title: `Seeded World ${i}`,
      place: "Oakford",
      premise: "Frontier trade crossroads.",
      tone: "mystery",
      scale: "expansive",
      themes: "roads, rumors",
      mapStyle: "woodland",
      worldSeed: `secret-stat-${i}`,
    });
    const secondary = spec.roads.filter((r) => r.name === "Smuggler's Cut" || r.name === "Old Cairn Shortcut");
    for (const r of secondary) {
      totalRandomRoads += 1;
      if (r.isSecret) secretCount += 1;
    }
    if (!foundSecretWorld && secondary.some((r) => r.isSecret)) {
      let d = createInitialArchitectDraft();
      d.mapMode = "seeded";
      d.worldSeed = `secret-stat-${i}`;
      d.seed.title = `Seeded World ${i}`;
      d.seed.place = "Oakford";
      d.seed.scale = "expansive";
      d.seed.mapStyle = "woodland";
      d = generateArchitectStage(generateArchitectStage(generateArchitectStage(d, 2), 3), 4);
      foundSecretWorld = canonizeArchitectDraft(d).world;
    }
  }
  const secretRate = secretCount / totalRandomRoads;
  assert.ok(secretRate > 0.05 && secretRate < 0.35, `Expected ~1/6 secret routes, got ${(secretRate * 100).toFixed(1)}%`);
  assert.ok(foundSecretWorld, "Should find at least one generated world containing a secret route");

  const secretRoute = foundSecretWorld!.routes.find((r) => r.isSecret);
  assert.ok(secretRoute, "Secret route exists in world graph state");
  assert.equal(secretRoute!.gridPath, undefined, "Secret route omits autotiler gridPath");

  const publicLayout = buildAtlasCartographyLayout({
    world: foundSecretWorld!,
    visibleNodes: foundSecretWorld!.atlasNodes.filter((n) => n.visibility !== "director-only"),
    discoveredIds: foundSecretWorld!.atlasNodes.filter((n) => n.visibility === "discovered").map((n) => n.id),
    currentNodeId: foundSecretWorld!.startingLocationId,
    journey: null,
    directorOverlay: false,
  });
  assert.equal(publicLayout.routes.some((rt) => rt.route.id === secretRoute!.id), false, "Secret route hidden on public Atlas");

  const directorLayout = buildAtlasCartographyLayout({
    world: foundSecretWorld!,
    visibleNodes: foundSecretWorld!.atlasNodes,
    discoveredIds: foundSecretWorld!.atlasNodes.map((n) => n.id),
    currentNodeId: foundSecretWorld!.startingLocationId,
    journey: null,
    directorOverlay: true,
  });
  assert.equal(directorLayout.routes.some((rt) => rt.route.id === secretRoute!.id), true, "Secret route visible in Director Secrets");

  // Ensure grid.roads skips secret road cells when rasterized
  const secretOnlySpec = generateGeographySpecOffline({
    title: "Secret Only",
    place: "Haven",
    premise: "Test",
    tone: "quiet",
    scale: "compact",
    themes: "mist",
    mapStyle: "woodland",
    worldSeed: "only-test",
  });
  secretOnlySpec.roads = [
    { fromPoiId: secretOnlySpec.pois[0].id, toPoiId: secretOnlySpec.pois[1].id, name: "Hidden Track", danger: "low", isSecret: true },
  ];
  const noRoadsGrid = rasterizeGeographyToContinent(secretOnlySpec, 42);
  const anyRoadStamped = noRoadsGrid.roads.some((row) => row.some(Boolean));
  assert.equal(anyRoadStamped, false, "Secret routes must not stamp yellow autotiler roads onto continentGrid.roads");

  // Highland-cliff town N-S ramp + findNearestWalkableTile guard
  const cliffTown = generateTileMapFromPlan({
    id: "cliff-haven-ext",
    name: "Cliff Haven — Quarter",
    parentId: null,
    atlasNodeId: "cliff-haven",
    kind: "settlement",
    biome: "overlook",
    biomeTheme: "highland-cliff",
    width: 28,
    height: 20,
    seed: 777,
    generatorVersion: 2,
    spawn: { x: 14, y: 10 },
    buildings: [{ id: "b1", name: "Hall", x: 4, y: 3, w: 6, h: 4, targetMapId: "h-inn", doorOffsetX: 3 }],
    pois: [{ id: "p-top", name: "High Look", kind: "examine", x: 14, y: 2, description: "Top terrace." }],
    npcs: [],
    exits: [],
  });
  assert.equal(verifyMapReachability(cliffTown).ok, true);
  const snapped = findNearestWalkableTile(cliffTown, { x: 0, y: 0 });
  assert.equal(isTileWalkable(cliffTown.tiles[snapped.y][snapped.x]), true);

  // Custom map quick-launch with empty mapPlans produces full mapPlans via Stage 3
  const customDraft = createInitialArchitectDraft();
  customDraft.mapMode = "custom";
  customDraft.customContinent = rasterizeGeographyToContinent(secretOnlySpec, 99);
  customDraft.atlas = { nodes: [], routes: [], mapPlans: {} };
  const customWorld = canonizeArchitectDraft(customDraft).world;
  assert.ok(Object.keys(customWorld.mapPlans).length >= 2, "Custom map quick-launch must populate mapPlans");
  assert.ok(customWorld.mapPlans[customWorld.startingMapId], "Custom world startingMapId must resolve to a valid MapPlan");
});
