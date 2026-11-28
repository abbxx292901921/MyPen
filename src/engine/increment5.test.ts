import test from "node:test";
import assert from "node:assert/strict";

import {
  canonizeArchitectDraft,
  createInitialArchitectDraft,
  generateArchitectStage,
  parseArchitectStageResponse,
  validateArchitectDraft,
} from "./architect";
import {
  buildWorldGraphFromCustomMap,
  CONTINENT_CELL_H,
  CONTINENT_CELL_W,
  CONTINENT_HEIGHT,
  CONTINENT_WIDTH,
  createBlankContinentGrid,
  ensureNodeMapHydrated,
  generateGeographySpecOffline,
  rasterizeGeographyToContinent,
  serializeCustomMapExport,
  validateAndSanitizeGeographySpec,
  validateCustomMapImport,
} from "./continentGen";
import { createHollowHourWorld } from "./demoWorld";
import {
  getMapPackRect,
  KENNEY_SHEETS,
  MAP_ROAD_BITMASK_TILES,
  pickContinentLandmarkTile,
  pickContinentRoadTile,
  pickContinentTerrainTile,
  pickRpgTileDrawSpec,
  selectCharacterSpriteLayers,
} from "./kenneyCatalog";
import { validateWorldImport } from "./security";
import { applyDelta, createInitialProgress } from "./state";
import {
  generateTileMapFromPlan,
  verifyMapReachability,
} from "./tileMapGen";
import type { AtlasNode, ContinentTerrain } from "./types";

test("Kenney catalog resolves all 188 mapPack rects, 16 road bitmasks, biome edges, RPG tiles, and character layers", () => {
  for (let id = 1; id <= 188; id += 1) {
    const rect = getMapPackRect(id);
    assert.equal(rect.w, 64);
    assert.equal(rect.h, 64);
    assert.ok(rect.x >= 0 && rect.x + rect.w <= KENNEY_SHEETS.mapAtlas.width);
    assert.ok(rect.y >= 0 && rect.y + rect.h <= KENNEY_SHEETS.mapAtlas.height);
  }

  // Test all 16 road cardinal bitmasks
  for (let mask = 0; mask < 16; mask += 1) {
    assert.ok(MAP_ROAD_BITMASK_TILES[mask] > 0);
  }
  const roads = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => false));
  roads[2][2] = true;
  roads[1][2] = true; // N
  roads[2][3] = true; // E
  roads[3][2] = true; // S
  roads[2][1] = true; // W
  const cross = pickContinentRoadTile(roads, 2, 2);
  assert.equal(cross?.bitmask, 15);
  assert.equal(cross?.tileId, MAP_ROAD_BITMASK_TILES[15]);

  // Test shoreline + interior auto-tiling across all 6 land biomes
  const biomes: Exclude<ContinentTerrain, "water">[] = [
    "grass",
    "sand",
    "stone",
    "snow",
    "dirt",
    "autumn",
  ];
  for (const b of biomes) {
    const terrain: ContinentTerrain[][] = [
      ["water", "water", "water"],
      ["water", b, b],
      ["water", b, b],
    ];
    const corner = pickContinentTerrainTile(terrain, 1, 1);
    assert.ok(corner.underTileId && corner.underRect);
    const lmk = pickContinentLandmarkTile({ kind: "castle", variant: 0 });
    assert.equal(lmk.rect.w, 64);
  }

  // RPG tilesheet spec covers road edges and docks within sheet bounds
  const harborWorld = createHollowHourWorld();
  const harborMap = generateTileMapFromPlan(harborWorld.mapPlans["marrow-bay-ext"]);
  const roadSpec = pickRpgTileDrawSpec(
    "road",
    harborMap.tiles,
    harborMap.spawn.x,
    harborMap.spawn.y,
    harborMap.biome,
  );
  assert.ok(roadSpec.baseRect.x + roadSpec.baseRect.w <= KENNEY_SHEETS.rpg.width);
  assert.ok(roadSpec.baseRect.y + roadSpec.baseRect.h <= KENNEY_SHEETS.rpg.height);

  // Character layered sprite assembly reflects role & equipment
  const knight = selectCharacterSpriteLayers("Watch Captain", "orin", ["Steel Plate", "Kite Shield"]);
  assert.equal(knight.roleKey, "knight");
  assert.ok(knight.layers.some((l) => l.layer === "weapon"));
  assert.ok(knight.layers.some((l) => l.layer === "shield"));
  for (const l of knight.layers) {
    assert.equal(l.rect.w, 16);
    assert.ok(l.rect.x + l.rect.w <= KENNEY_SHEETS.characters.width);
    assert.ok(l.rect.y + l.rect.h <= KENNEY_SHEETS.characters.height);
  }
});

test("World & tile generators preserve buildings on carvePath, build harbor docks, and keep all settlements reachable", () => {
  // Path carving between spawn and opposite exit must never overwrite roof/wall tiles
  const blockedMap = generateTileMapFromPlan({
    id: "carve-guard-test",
    name: "Carve Guard",
    parentId: null,
    atlasNodeId: "carve-guard",
    kind: "settlement",
    biome: "wooded-causeway",
    width: 18,
    height: 14,
    seed: 42,
    generatorVersion: 1,
    spawn: { x: 9, y: 10 },
    buildings: [
      { id: "b1", name: "Hall", x: 6, y: 3, w: 6, h: 4, targetMapId: "b1-int", doorOffsetX: 3 },
    ],
    exits: [
      { side: "north", x: 9, y: 0, targetMapId: "other", targetSpawnX: 5, targetSpawnY: 5, label: "North Gate" },
    ],
  });
  for (let y = 3; y < 7; y += 1) {
    for (let x = 6; x < 12; x += 1) {
      const expected = y < 5 ? "roof" : (x === 9 && y === 6 ? "door" : "wall");
      assert.equal(blockedMap.tiles[y][x], expected);
    }
  }
  assert.equal(verifyMapReachability(blockedMap).ok, true);

  // Hollow Hour maps all pass reachability and harbor includes dock tiles
  const hollow = createHollowHourWorld();
  assert.ok(hollow.continentGrid && hollow.continentGrid.terrain.length === CONTINENT_HEIGHT);
  const marrowMap = generateTileMapFromPlan(hollow.mapPlans["marrow-bay-ext"]);
  assert.ok(
    marrowMap.tiles.some((row) => row.some((t) => t === "dock")),
    "Harbor settlement should render dock planks along southern water exit",
  );
  for (const plan of Object.values(hollow.mapPlans)) {
    const mapData = generateTileMapFromPlan(plan);
    const check = verifyMapReachability(mapData);
    assert.equal(check.ok, true, `${plan.id} unreachable: ${check.unreachableTargets.join(",")}`);
  }

  // Stage 3 architect generates connected settlements with non-empty exits and zero trapped towns
  let draft = createInitialArchitectDraft();
  draft.seed.title = "Frostwatch Accord";
  draft.seed.place = "Glacier Gate";
  draft.seed.premise = "An icebound frontier lighthouse guarded by snow-trench scouts.";
  draft = generateArchitectStage(draft, 2);
  draft = generateArchitectStage(draft, 3);
  draft = generateArchitectStage(draft, 4);
  const issues = validateArchitectDraft(draft);
  assert.deepEqual(issues, []);
  for (const plan of Object.values(draft.atlas!.mapPlans)) {
    if (plan.kind === "settlement") {
      assert.ok((plan.exits || []).length > 0, `Settlement ${plan.name} must have exits`);
    }
  }
});

test("Three New World modes: AI-Designed default (no seed), Seeded reproducible, and Custom terrain-locked round-trip", () => {
  // 1. Default AI-Designed World requires no seed and sanitizes rogue tile matrices
  const initial = createInitialArchitectDraft();
  assert.equal(initial.mapMode, "ai-designed");
  assert.equal(initial.worldSeed, "");

  const sanitized = validateAndSanitizeGeographySpec(
    {
      coastlineProfile: "archipelago",
      tiles: [[999, 999]], // rogue raw tile matrix that AI must not dictate
      biomeZones: [{ id: "z1", biome: "snow", centerX: 0.4, centerY: 0.5, radiusX: 0.5, radiusY: 0.5 }],
      mountainRanges: [{ name: "North Spine", fromX: 0.2, fromY: 0.2, toX: 0.8, toY: 0.3, snowCapped: true }],
      pois: [
        { id: "iceport", name: "Iceport", kind: "town", visibility: "discovered", x: 0.25, y: 0.5, isStartingHub: true },
        { id: "cairn", name: "Beacon Cairn", kind: "settlement", visibility: "rumored", x: 0.72, y: 0.45 },
      ],
      roads: [{ fromPoiId: "iceport", toPoiId: "cairn", name: "Frost Track", danger: "moderate" }],
    },
    initial.seed,
  );
  assert.equal("tiles" in (sanitized as unknown as Record<string, unknown>), false);
  assert.equal(sanitized.coastlineProfile, "archipelago");

  // Live Stage 3 parsing uses WorldGeographySpec and generates connected World Graph
  const s2 = generateArchitectStage(initial, 2);
  const parsedLive = parseArchitectStageResponse(
    s2,
    3,
    JSON.stringify({
      geographySpec: sanitized,
      lore: [{ title: "Iceport Charter", category: "location", publicText: "An anchorage in pack ice.", linkedNodeIds: ["iceport"] }],
    }),
  );
  assert.ok(parsedLive.customContinent && !parsedLive.customContinent.terrainLocked);
  assert.ok(parsedLive.atlas && parsedLive.atlas.nodes.length >= 2);

  // 2. Seeded Procedural is reproducible per seed
  const specA1 = generateGeographySpecOffline({ ...initial.seed, worldSeed: "alpha-1847" });
  const specA2 = generateGeographySpecOffline({ ...initial.seed, worldSeed: "alpha-1847" });
  const specB = generateGeographySpecOffline({ ...initial.seed, worldSeed: "beta-9001" });
  assert.deepEqual(specA1, specA2);
  assert.notDeepEqual(specA1.pois[0], specB.pois[0]);

  // 3. Custom Map Mode locks terrain across hydration, deltas, world import, and custom-map JSON round-trip
  const painted = createBlankContinentGrid("water", true);
  for (let y = 5; y <= 10; y += 1) {
    for (let x = 6; x <= 18; x += 1) {
      painted.terrain[y][x] = x > 14 ? "snow" : "grass";
    }
  }
  for (let x = 8; x <= 16; x += 1) painted.roads[8][x] = true;
  painted.landmarks.push({ x: 8, y: 8, kind: "castle", variant: 0 });
  painted.landmarks.push({ x: 16, y: 8, kind: "igloo", variant: 0 });

  const customPois: AtlasNode[] = [
    {
      id: "alpha-keep",
      name: "Alpha Keep",
      kind: "town",
      parentId: null,
      mapId: "alpha-keep-ext",
      x: 8 * CONTINENT_CELL_W + 20,
      y: 8 * CONTINENT_CELL_H + 20,
      visibility: "discovered",
      summary: "Painted capital.",
      services: ["Keep"],
      loreIds: [],
      hydrated: true,
    },
    {
      id: "frost-igloo",
      name: "Frost Igloo",
      kind: "settlement",
      parentId: null,
      mapId: "frost-igloo-ext",
      x: 16 * CONTINENT_CELL_W + 20,
      y: 8 * CONTINENT_CELL_H + 20,
      visibility: "rumored",
      summary: "Far snow outpost.",
      services: ["Hearth"],
      loreIds: [],
      hydrated: false,
    },
  ];

  // Round-trip mypen-custom-map JSON export/import
  const exported = serializeCustomMapExport({
    title: "Painted Reach",
    place: "Alpha Keep",
    grid: painted,
    pois: customPois,
  });
  const imported = validateCustomMapImport(JSON.parse(JSON.stringify(exported)));
  assert.equal(imported.grid.terrainLocked, true);
  assert.equal(imported.grid.terrain[8][16], "snow");
  assert.equal(imported.grid.width, CONTINENT_WIDTH);

  let customDraft = createInitialArchitectDraft();
  customDraft.mapMode = "custom";
  customDraft.customContinent = imported.grid;
  customDraft.atlas = { nodes: imported.pois, routes: [], mapPlans: {} };
  const { world: customWorld } = canonizeArchitectDraft(customDraft);

  assert.equal(customWorld.mapMode, "custom");
  assert.equal(customWorld.continentGrid?.terrainLocked, true);
  assert.equal(customWorld.continentGrid?.terrain[8][16], "snow");

  // Lazy POI hydration creates interior for frost-igloo without mutating custom continentGrid
  const beforeGridJson = JSON.stringify(customWorld.continentGrid);
  const hydrated = ensureNodeMapHydrated(customWorld, "frost-igloo");
  assert.equal(hydrated.changed, true);
  assert.ok(hydrated.world.mapPlans["frost-igloo-inn"]);
  assert.equal(JSON.stringify(hydrated.world.continentGrid), beforeGridJson);

  // Delta updates + world import preserve terrainLocked continentGrid cleanly
  const save = createInitialProgress(hydrated.world);
  const deltaApplied = applyDelta(
    save,
    { map: { addNodes: [{ name: "New Shrine", x: 500, y: 320, connectFromId: "alpha-keep" }] } },
    { world: hydrated.world },
  );
  assert.ok(deltaApplied.worldUpdated);
  assert.equal(JSON.stringify(deltaApplied.worldUpdated?.continentGrid), beforeGridJson);

  const reimportedWorld = validateWorldImport(JSON.parse(JSON.stringify(hydrated.world)));
  assert.equal(reimportedWorld.mapMode, "custom");
  assert.equal(reimportedWorld.continentGrid?.terrainLocked, true);
  assert.equal(reimportedWorld.continentGrid?.terrain[8][16], "snow");

  // Direct buildWorldGraphFromCustomMap builds reachable maps
  const direct = buildWorldGraphFromCustomMap({
    grid: imported.grid,
    pois: imported.pois,
    seedInfo: initial.seed,
  });
  assert.equal(direct.grid.terrainLocked, true);
  assert.ok(direct.routes.length >= 1);
});
