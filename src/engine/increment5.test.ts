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

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function decodePngRgba(filePath: string): DecodedPng {
  const buf = fs.readFileSync(filePath);
  let pos = 8;
  let width = 0;
  let height = 0;
  let ct = 0;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Buffer[] = [];

  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      ct = data[9];
    } else if (type === "PLTE") {
      plte = new Uint8Array(data);
    } else if (type === "tRNS") {
      trns = new Uint8Array(data);
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : ct === 3 ? 1 : 4;
  const stride = width * bpp;
  const recon = new Uint8Array(height * stride);

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y += 1) {
    const f = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const val = raw[rowIn + i];
      const a = i >= bpp ? recon[rowOut + i - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + i] : 0;
      const c = y > 0 && i >= bpp ? recon[rowOut - stride + i - bpp] : 0;
      let out = val;
      if (f === 1) out = (val + a) & 0xff;
      else if (f === 2) out = (val + b) & 0xff;
      else if (f === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (f === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[rowOut + i] = out;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    if (ct === 6) {
      rgba[i * 4] = recon[i * 4];
      rgba[i * 4 + 1] = recon[i * 4 + 1];
      rgba[i * 4 + 2] = recon[i * 4 + 2];
      rgba[i * 4 + 3] = recon[i * 4 + 3];
    } else if (ct === 3 && plte) {
      const idx = recon[i];
      rgba[i * 4] = plte[idx * 3] ?? 0;
      rgba[i * 4 + 1] = plte[idx * 3 + 1] ?? 0;
      rgba[i * 4 + 2] = plte[idx * 3 + 2] ?? 0;
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    } else {
      rgba[i * 4] = recon[i * bpp];
      rgba[i * 4 + 1] = recon[i * bpp + 1] ?? recon[i * bpp];
      rgba[i * 4 + 2] = recon[i * bpp + 2] ?? recon[i * bpp];
      rgba[i * 4 + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function sampleTileStats(
  png: DecodedPng,
  col: number,
  row: number,
  pitch = 17,
  tileSize = 16,
) {
  const ox = col * pitch;
  const oy = row * pitch;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let opaque = 0;
  let transparent = 0;
  for (let y = 0; y < tileSize; y += 1) {
    for (let x = 0; x < tileSize; x += 1) {
      const idx = ((oy + y) * png.width + (ox + x)) * 4;
      const a = png.rgba[idx + 3];
      if (a > 20) {
        rSum += png.rgba[idx];
        gSum += png.rgba[idx + 1];
        bSum += png.rgba[idx + 2];
        opaque += 1;
      } else {
        transparent += 1;
      }
    }
  }
  return {
    opaque,
    transparent,
    r: opaque ? rSum / opaque : 0,
    g: opaque ? gSum / opaque : 0,
    b: opaque ? bSum / opaque : 0,
  };
}

test("Kenney PNG sheets match semantic RPG manifest and unique character registry coordinates", () => {
  const root = process.cwd();
  const rpgPng = decodePngRgba(
    path.join(root, "public/assets/kenney/rpg/Spritesheet/roguelikeSheet_transparent.png"),
  );
  const rpgManifest = JSON.parse(
    fs.readFileSync(path.join(root, "public/assets/kenney/rpg/rpg_tiles_manifest.json"), "utf8"),
  );

  const grass = sampleTileStats(rpgPng, rpgManifest.terrain.grass.full.col, rpgManifest.terrain.grass.full.row);
  assert.ok(grass.opaque > 200 && grass.g > grass.r && grass.g > grass.b, "Grass tile must be green-dominant");

  const water = sampleTileStats(rpgPng, rpgManifest.terrain.water.full.col, rpgManifest.terrain.water.full.row);
  assert.ok(water.opaque > 200 && water.b > water.r, "Water tile must be blue-dominant");

  const dirt = sampleTileStats(rpgPng, rpgManifest.terrain.dirt.full.col, rpgManifest.terrain.dirt.full.row);
  assert.ok(dirt.opaque > 200 && dirt.r > dirt.b, "Dirt tile must be warm brown-dominant");

  const bridge = sampleTileStats(rpgPng, rpgManifest.terrain.wood_floor.bridge.col, rpgManifest.terrain.wood_floor.bridge.row);
  assert.ok(bridge.opaque > 50, "Bridge tile must contain non-empty wood plank pixels");

  const rubble = sampleTileStats(rpgPng, rpgManifest.ruins.rubble.col, rpgManifest.ruins.rubble.row);
  assert.ok(rubble.opaque > 50, "Rubble tile must contain stone pixels");

  for (const propKey of ["tree", "shrine", "lamp"] as const) {
    const coord = rpgManifest.props[propKey];
    const stats = sampleTileStats(rpgPng, coord.col, coord.row);
    assert.ok(stats.opaque > 30 && stats.transparent > 0, `Prop ${propKey} must have both sprite pixels and transparency`);
  }

  assert.notDeepEqual(rpgManifest.buildings.oak.roofS, rpgManifest.buildings.oak.roofN);
  assert.notDeepEqual(rpgManifest.buildings.stone.roofS, rpgManifest.buildings.stone.roofN);

  const charPng = decodePngRgba(
    path.join(root, "public/assets/kenney/characters/Spritesheet/roguelikeChar_transparent.png"),
  );
  const charReg = JSON.parse(
    fs.readFileSync(path.join(root, "public/assets/kenney/characters/items_registry.json"), "utf8"),
  );
  const seenCoords = new Set<string>();
  const allEntries = [...charReg.baseBodies, ...charReg.items];
  for (const entry of allEntries) {
    const key = `${entry.sprite.col},${entry.sprite.row}`;
    assert.equal(seenCoords.has(key), false, `Duplicate character coord ${key} for ${entry.id}`);
    seenCoords.add(key);
    const stats = sampleTileStats(charPng, entry.sprite.col, entry.sprite.row);
    assert.ok(stats.opaque > 10, `Character sprite ${entry.id} (${key}) has too few opaque pixels (${stats.opaque})`);
  }
});

test("Default continent coastline continues off map edges and 100:1 route maps pass fast reachability with secret POIs", () => {
  const initial = createInitialArchitectDraft();
  const continentSpec = generateGeographySpecOffline({ ...initial.seed, worldSeed: "continental-edge" });
  continentSpec.coastlineProfile = "continent";
  const continentGrid = rasterizeGeographyToContinent(continentSpec, 777);

  let touchesOuterEdge = false;
  for (let x = 0; x < CONTINENT_WIDTH; x += 1) {
    if (continentGrid.terrain[0][x] !== "water" || continentGrid.terrain[CONTINENT_HEIGHT - 1][x] !== "water") {
      touchesOuterEdge = true;
    }
  }
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    if (continentGrid.terrain[y][0] !== "water" || continentGrid.terrain[y][CONTINENT_WIDTH - 1] !== "water") {
      touchesOuterEdge = true;
    }
  }
  assert.equal(touchesOuterEdge, true, "Default continent coastline should continue off at least one map edge");

  const archSpec = { ...continentSpec, coastlineProfile: "archipelago" as const };
  const archGrid = rasterizeGeographyToContinent(archSpec, 777);
  for (let x = 0; x < CONTINENT_WIDTH; x += 1) {
    assert.equal(archGrid.terrain[0][x], "water");
    assert.equal(archGrid.terrain[CONTINENT_HEIGHT - 1][x], "water");
  }

  // Hollow Hour 50:1 compact chained route scale (<= 200 longest axis) & secret spur verification
  const hollow = createHollowHourWorld();
  const sluicePlan = hollow.mapPlans["old-sluice-road-map"];
  const sluicePlan2 = hollow.mapPlans["old-sluice-road-2-map"];
  const causewayPlan = hollow.mapPlans["tidewater-causeway-map"];
  const causewayPlan2 = hollow.mapPlans["tidewater-causeway-2-map"];
  assert.ok(sluicePlan.width <= 200 && sluicePlan.height <= 200);
  assert.ok(sluicePlan2 && sluicePlan2.width <= 200 && sluicePlan2.height <= 200);
  assert.ok(causewayPlan.width <= 200 && causewayPlan.height <= 200);
  assert.ok(causewayPlan2 && causewayPlan2.width <= 200 && causewayPlan2.height <= 200);
  assert.ok((sluicePlan.pois || []).some((p) => p.kind === "secret"), "Old Sluice Road should contain a hidden secret spur");

  const t0 = performance.now();
  const sluiceTileMap = generateTileMapFromPlan(sluicePlan);
  const check = verifyMapReachability(sluiceTileMap);
  const elapsedMs = performance.now() - t0;
  assert.equal(check.ok, true, `Route chunk unreachable: ${check.unreachableTargets.join(",")}`);
  assert.ok(elapsedMs < 2000, `Route gen + BFS took too long: ${elapsedMs.toFixed(1)}ms`);
});
