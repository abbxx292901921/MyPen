import type {
  BiomeId,
  ContinentLandmark,
  ContinentTerrain,
  LandmarkStampKind,
  TileKind,
} from "./types";

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridCoord {
  col: number;
  row: number;
}

export const KENNEY_SHEETS = {
  rpg: {
    path: "./assets/kenney/rpg/Spritesheet/roguelikeSheet_transparent.png",
    width: 968,
    height: 526,
    tileSize: 16,
    spacing: 1,
    pitch: 17,
    columns: 57,
    rows: 31,
  },
  characters: {
    path: "./assets/kenney/characters/Spritesheet/roguelikeChar_transparent.png",
    width: 918,
    height: 203,
    tileSize: 16,
    spacing: 1,
    pitch: 17,
    columns: 54,
    rows: 12,
  },
  mapAtlas: {
    path: "./assets/kenney/map/Spritesheet/mapPack_spritesheet.png",
    width: 896,
    height: 896,
    tileSize: 64,
    spacing: 0,
    pitch: 64,
    columns: 14,
    rows: 14,
  },
  mapGrid: {
    path: "./assets/kenney/map/Tilesheet/mapPack_tilesheet.png",
    width: 1088,
    height: 768,
    tileSize: 64,
    spacing: 0,
    pitch: 64,
    columns: 17,
    rows: 12,
  },
} as const;

// ---------------------------------------------------------------------------
// Kenney Map Pack (mapPack_spritesheet.xml — all 188 subtextures at 64x64)

const MAP_TILE_COORDS: ReadonlyArray<readonly [number, number]> = [
  // 001..010
  [0, 192], [0, 128], [0, 64], [0, 0], [384, 576], [832, 256], [832, 192], [832, 128], [832, 64], [832, 0],
  // 011..020
  [768, 832], [768, 768], [768, 704], [768, 640], [768, 576], [768, 512], [768, 448], [768, 384], [768, 320], [768, 256],
  // 021..030
  [768, 192], [768, 128], [768, 64], [768, 0], [704, 832], [704, 768], [704, 704], [704, 640], [704, 576], [704, 512],
  // 031..040
  [704, 448], [704, 384], [704, 320], [704, 256], [704, 192], [704, 128], [704, 64], [704, 0], [640, 832], [640, 768],
  // 041..050
  [640, 704], [640, 640], [640, 576], [640, 512], [640, 448], [640, 384], [640, 320], [640, 256], [640, 192], [640, 128],
  // 051..060
  [640, 64], [640, 0], [576, 832], [576, 768], [576, 704], [576, 640], [576, 576], [576, 512], [576, 448], [576, 384],
  // 061..070
  [576, 320], [576, 256], [576, 192], [576, 128], [576, 64], [576, 0], [512, 832], [512, 768], [512, 704], [512, 640],
  // 071..080
  [512, 576], [512, 512], [512, 448], [512, 384], [512, 320], [512, 256], [512, 192], [512, 128], [512, 64], [512, 0],
  // 081..090
  [448, 832], [448, 768], [448, 704], [448, 640], [448, 576], [448, 512], [448, 448], [448, 384], [448, 320], [448, 256],
  // 091..100
  [448, 192], [448, 128], [448, 64], [448, 0], [384, 832], [384, 768], [384, 704], [384, 640], [832, 320], [384, 512],
  // 101..110
  [384, 448], [384, 384], [384, 320], [384, 256], [384, 192], [384, 128], [384, 64], [384, 0], [320, 832], [320, 768],
  // 111..120
  [320, 704], [320, 640], [320, 576], [320, 512], [320, 448], [320, 384], [320, 320], [320, 256], [320, 192], [320, 128],
  // 121..130
  [320, 64], [320, 0], [256, 832], [256, 768], [256, 704], [256, 640], [256, 576], [256, 512], [256, 448], [256, 384],
  // 131..140
  [256, 320], [256, 256], [256, 192], [256, 128], [256, 64], [256, 0], [192, 832], [192, 768], [192, 704], [192, 640],
  // 141..150
  [192, 576], [192, 512], [192, 448], [192, 384], [192, 320], [192, 256], [192, 192], [192, 128], [192, 64], [192, 0],
  // 151..160
  [128, 832], [128, 768], [128, 704], [128, 640], [128, 576], [128, 512], [128, 448], [128, 384], [128, 320], [128, 256],
  // 161..170
  [128, 192], [128, 128], [128, 64], [128, 0], [64, 832], [64, 768], [64, 704], [64, 640], [64, 576], [64, 512],
  // 171..180
  [64, 448], [64, 384], [64, 320], [64, 256], [64, 192], [64, 128], [64, 64], [64, 0], [0, 832], [0, 768],
  // 181..188
  [0, 704], [0, 640], [0, 576], [0, 512], [0, 448], [0, 384], [0, 320], [0, 256],
];

export function getMapPackRect(tileNumber: number): SpriteRect {
  const idx = Math.max(1, Math.min(MAP_TILE_COORDS.length, Math.round(tileNumber))) - 1;
  const [x, y] = MAP_TILE_COORDS[idx];
  return { x, y, w: 64, h: 64 };
}

export function getMapPackRectByName(filename: string): SpriteRect {
  const m = /mapTile_(\d+)/.exec(filename);
  return getMapPackRect(m ? Number(m[1]) : 188);
}

interface BiomeAutoTileIds {
  // [nw, n, ne, w, center, e, sw, s, se]
  threeByThree: readonly [number, number, number, number, number, number, number, number, number];
  // inner corners [innerNW, innerNE, innerSW, innerSE]
  innerCorners: readonly [number, number, number, number];
  full: number;
}

// Verified directly against mapPack_spritesheet.png alpha & RGB edge coverage
export const MAP_BIOME_TILES: Record<Exclude<ContinentTerrain, "water">, BiomeAutoTileIds> = {
  sand: {
    threeByThree: [1, 2, 3, 16, 17, 18, 31, 32, 33],
    innerCorners: [4, 5, 19, 20],
    full: 17,
  },
  grass: {
    threeByThree: [6, 7, 8, 21, 22, 23, 36, 37, 38],
    innerCorners: [9, 10, 24, 25],
    full: 22,
  },
  stone: {
    threeByThree: [11, 12, 13, 26, 27, 28, 41, 42, 43],
    innerCorners: [14, 15, 29, 30],
    full: 27,
  },
  snow: {
    threeByThree: [61, 62, 63, 76, 77, 78, 91, 92, 93],
    innerCorners: [64, 65, 79, 80],
    full: 77,
  },
  dirt: {
    threeByThree: [66, 67, 68, 81, 82, 83, 96, 97, 98],
    innerCorners: [69, 70, 84, 85],
    full: 82,
  },
  autumn: {
    threeByThree: [71, 72, 73, 86, 87, 88, 101, 102, 103],
    innerCorners: [74, 75, 89, 90],
    full: 87,
  },
};

export const MAP_SEA_TILE_ID = 188;
export const MAP_SHALLOW_TILE_ID = 187;

// Cardinal bitmask: N=1, E=2, S=4, W=8 -> exact yellowPath tile in mapPack_spritesheet.xml
export const MAP_ROAD_BITMASK_TILES: Readonly<Record<number, number>> = {
  0: 128, // isolated crossing / plaza hub
  1: 146, // N only
  2: 147, // E only
  3: 138, // N + E
  4: 129, // S only
  5: 126, // N + S
  6: 121, // E + S
  7: 143, // N + E + S
  8: 130, // W only
  9: 139, // N + W
  10: 127, // E + W
  11: 142, // N + E + W
  12: 122, // S + W
  13: 144, // N + S + W
  14: 125, // E + S + W
  15: 128, // N + E + S + W
};

export const MAP_LANDMARK_TILES: Record<LandmarkStampKind, readonly number[]> = {
  castle: [100, 99, 170, 50],
  igloo: [94, 95],
  trees: [131, 132, 133, 134, 135, 136],
  crystals: [137, 44, 45],
  mushrooms: [153, 154],
};

export interface ContinentTileDrawSpec {
  tileId: number;
  rect: SpriteRect;
  underTileId?: number;
  underRect?: SpriteRect;
}

export function pickContinentTerrainTile(
  terrain: ContinentTerrain[][],
  x: number,
  y: number,
): ContinentTileDrawSpec {
  const height = terrain.length;
  const width = terrain[0]?.length || 0;
  const cell = terrain[y]?.[x] ?? "water";

  if (cell === "water") {
    // Subtle shallow wave near coastline
    const touchesLand =
      (y > 0 && terrain[y - 1][x] !== "water") ||
      (y < height - 1 && terrain[y + 1][x] !== "water") ||
      (x > 0 && terrain[y][x - 1] !== "water") ||
      (x < width - 1 && terrain[y][x + 1] !== "water");
    const tileId = touchesLand ? MAP_SHALLOW_TILE_ID : MAP_SEA_TILE_ID;
    return { tileId, rect: getMapPackRect(tileId) };
  }

  const isWaterAt = (tx: number, ty: number) =>
    ty < 0 || ty >= height || tx < 0 || tx >= width ? true : terrain[ty][tx] === "water";

  const wN = isWaterAt(x, y - 1);
  const wS = isWaterAt(x, y + 1);
  const wW = isWaterAt(x - 1, y);
  const wE = isWaterAt(x + 1, y);

  const biomeSet = MAP_BIOME_TILES[cell];
  let tileId = biomeSet.full;

  // Map cardinal shoreline checks onto 3x3 auto-tile block [nw, n, ne, w, center, e, sw, s, se]
  if (wN && wW) tileId = biomeSet.threeByThree[0];
  else if (wN && wE) tileId = biomeSet.threeByThree[2];
  else if (wS && wW) tileId = biomeSet.threeByThree[6];
  else if (wS && wE) tileId = biomeSet.threeByThree[8];
  else if (wN) tileId = biomeSet.threeByThree[1];
  else if (wW) tileId = biomeSet.threeByThree[3];
  else if (wE) tileId = biomeSet.threeByThree[5];
  else if (wS) tileId = biomeSet.threeByThree[7];
  else {
    // Inner diagonal bay corners when all 4 cardinal neighbors are land
    if (isWaterAt(x - 1, y - 1)) tileId = biomeSet.innerCorners[0];
    else if (isWaterAt(x + 1, y - 1)) tileId = biomeSet.innerCorners[1];
    else if (isWaterAt(x - 1, y + 1)) tileId = biomeSet.innerCorners[2];
    else if (isWaterAt(x + 1, y + 1)) tileId = biomeSet.innerCorners[3];
  }

  return {
    tileId,
    rect: getMapPackRect(tileId),
    underTileId: tileId !== biomeSet.full ? MAP_SHALLOW_TILE_ID : undefined,
    underRect: tileId !== biomeSet.full ? getMapPackRect(MAP_SHALLOW_TILE_ID) : undefined,
  };
}

export function pickContinentRoadTile(
  roads: boolean[][],
  x: number,
  y: number,
): { bitmask: number; tileId: number; rect: SpriteRect } | null {
  if (!roads[y]?.[x]) return null;
  const h = roads.length;
  const w = roads[0]?.length || 0;
  let mask = 0;
  if (y > 0 && roads[y - 1][x]) mask |= 1; // N
  if (x < w - 1 && roads[y][x + 1]) mask |= 2; // E
  if (y < h - 1 && roads[y + 1][x]) mask |= 4; // S
  if (x > 0 && roads[y][x - 1]) mask |= 8; // W
  const tileId = MAP_ROAD_BITMASK_TILES[mask] ?? 128;
  return { bitmask: mask, tileId, rect: getMapPackRect(tileId) };
}

export function pickContinentLandmarkTile(
  landmark: Pick<ContinentLandmark, "kind" | "variant">,
): { tileId: number; rect: SpriteRect } {
  const pool = MAP_LANDMARK_TILES[landmark.kind] || MAP_LANDMARK_TILES.trees;
  const idx = Math.abs(landmark.variant || 0) % pool.length;
  const tileId = pool[idx];
  return { tileId, rect: getMapPackRect(tileId) };
}

// ---------------------------------------------------------------------------
// Kenney Roguelike RPG Sheet (roguelikeSheet_transparent.png + rpg_tiles_manifest.json)

export function rpgGridToRect(coord: GridCoord): SpriteRect {
  const pitch = KENNEY_SHEETS.rpg.pitch;
  const size = KENNEY_SHEETS.rpg.tileSize;
  return {
    x: coord.col * pitch,
    y: coord.row * pitch,
    w: size,
    h: size,
  };
}

export const RPG_MANIFEST = {
  terrain: {
    grass: { threeByThreeOrigin: { col: 2, row: 0 }, twoByTwoOrigin: { col: 0, row: 1 }, full: { col: 5, row: 1 } },
    dirt: { threeByThreeOrigin: { col: 9, row: 0 }, twoByTwoOrigin: { col: 7, row: 1 }, full: { col: 12, row: 1 } },
    water: { threeByThreeOrigin: { col: 2, row: 0 }, twoByTwoOrigin: { col: 0, row: 1 }, full: { col: 3, row: 1 } },
    cobble: { threeByThreeOrigin: { col: 16, row: 0 }, twoByTwoOrigin: { col: 14, row: 1 }, full: { col: 19, row: 1 } },
    wood_floor: { threeByThreeOrigin: { col: 23, row: 0 }, twoByTwoOrigin: { col: 21, row: 1 }, full: { col: 26, row: 1 } },
  },
  buildings: {
    oak: {
      wall: { col: 16, row: 10 },
      roof: { col: 20, row: 21 },
      door: { col: 15, row: 10 },
      window: { col: 16, row: 10 },
    },
    stone: {
      wall: { col: 21, row: 21 },
      roof: { col: 22, row: 21 },
      door: { col: 23, row: 21 },
      window: { col: 24, row: 21 },
    },
  },
  props: {
    bar_counter: { col: 29, row: 0 },
    table: { col: 25, row: 0 },
    stool: { col: 28, row: 0 },
    mug: { col: 32, row: 0 },
    barrel: { col: 30, row: 0 },
    bed: { col: 44, row: 2 },
    fireplace: { col: 51, row: 11 },
    rug: { col: 11, row: 17 },
    tree: { col: 10, row: 7 },
    lamp: { col: 33, row: 2 },
  },
  ruins: {
    ash: { col: 12, row: 1 },
    brokenWall: { col: 21, row: 21 },
    rubble: { col: 29, row: 5 },
  },
} as const;

export interface RpgTileDrawSpec {
  baseRect: SpriteRect;
  overlayRect?: SpriteRect;
}

export function pickRpgTileDrawSpec(
  tile: TileKind,
  tiles: TileKind[][],
  x: number,
  y: number,
  biome: BiomeId,
): RpgTileDrawSpec {
  const height = tiles.length;
  const width = tiles[0]?.length || 0;
  const isStoneBiome = biome === "interior-stone" || biome === "harbor" || biome === "overlook";
  const isInterior = biome.startsWith("interior-");
  const buildingStyle = isStoneBiome ? RPG_MANIFEST.buildings.stone : RPG_MANIFEST.buildings.oak;

  const groundCoord = isStoneBiome
    ? RPG_MANIFEST.terrain.cobble.full
    : isInterior
      ? RPG_MANIFEST.terrain.wood_floor.full
      : RPG_MANIFEST.terrain.grass.full;
  const groundRect = rpgGridToRect(groundCoord);

  if (tile === "grass") {
    return { baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full) };
  }
  if (tile === "floor") {
    return {
      baseRect: rpgGridToRect(
        isStoneBiome
          ? RPG_MANIFEST.terrain.cobble.full
          : RPG_MANIFEST.terrain.wood_floor.full,
      ),
    };
  }
  if (tile === "road") {
    const tSpec =
      biome === "harbor" || biome === "overlook"
        ? RPG_MANIFEST.terrain.cobble
        : RPG_MANIFEST.terrain.dirt;
    // 3x3 auto-tile road edges against surrounding non-road tiles
    const same = (tx: number, ty: number) =>
      ty >= 0 && ty < height && tx >= 0 && tx < width
        ? tiles[ty][tx] === "road" || tiles[ty][tx] === "exit" || tiles[ty][tx] === "door"
        : true;
    const n = same(x, y - 1);
    const s = same(x, y + 1);
    const w = same(x - 1, y);
    const e = same(x + 1, y);
    let ox = 1;
    let oy = 1;
    if (!n && !w) {
      ox = 0;
      oy = 0;
    } else if (!n && !e) {
      ox = 2;
      oy = 0;
    } else if (!s && !w) {
      ox = 0;
      oy = 2;
    } else if (!s && !e) {
      ox = 2;
      oy = 2;
    } else if (!n) {
      ox = 1;
      oy = 0;
    } else if (!s) {
      ox = 1;
      oy = 2;
    } else if (!w) {
      ox = 0;
      oy = 1;
    } else if (!e) {
      ox = 2;
      oy = 1;
    } else {
      return { baseRect: rpgGridToRect(tSpec.full) };
    }
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect({
        col: tSpec.threeByThreeOrigin.col + ox,
        row: tSpec.threeByThreeOrigin.row + oy,
      }),
    };
  }
  if (tile === "water") {
    return { baseRect: rpgGridToRect(RPG_MANIFEST.terrain.water.full) };
  }
  if (tile === "bridge" || tile === "dock") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.water.full),
      overlayRect: rpgGridToRect(RPG_MANIFEST.terrain.wood_floor.full),
    };
  }
  if (tile === "wall") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(buildingStyle.wall),
    };
  }
  if (tile === "roof") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(buildingStyle.roof),
    };
  }
  if (tile === "door" || tile === "exit") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.dirt.full),
      overlayRect: rpgGridToRect(buildingStyle.door),
    };
  }
  if (tile === "tree") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full),
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.tree),
    };
  }
  if (tile === "bush") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full),
      overlayRect: rpgGridToRect(RPG_MANIFEST.ruins.rubble),
    };
  }
  if (tile === "counter") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.bar_counter),
    };
  }
  if (tile === "table") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.table),
    };
  }
  if (tile === "lamp") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.lamp),
    };
  }
  // shrine / fallback
  return {
    baseRect: groundRect,
    overlayRect: rpgGridToRect(RPG_MANIFEST.props.fireplace),
  };
}

// ---------------------------------------------------------------------------
// Kenney Character Spritesheet (roguelikeChar_transparent.png + items_registry.json)

export type CharLayerName = "baseBody" | "pants" | "armor" | "head" | "weapon" | "shield";

export interface CharRegistryEntry {
  id: string;
  name: string;
  layer: CharLayerName;
  tags: string[];
  sprite: GridCoord;
}

export const CHAR_BASE_BODIES: readonly CharRegistryEntry[] = [
  { id: "human_light", name: "Light skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 0, row: 0 } },
  { id: "human_light_alt", name: "Light skin · alternate", layer: "baseBody", tags: ["humanoid"], sprite: { col: 1, row: 0 } },
  { id: "human_brown", name: "Brown skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 0, row: 2 } },
  { id: "human_brown_alt", name: "Brown skin · alternate", layer: "baseBody", tags: ["humanoid"], sprite: { col: 1, row: 2 } },
  { id: "goblin_green", name: "Green goblin", layer: "baseBody", tags: ["goblinoid"], sprite: { col: 0, row: 3 } },
  { id: "goblin_green_alt", name: "Green goblin · alternate", layer: "baseBody", tags: ["goblinoid"], sprite: { col: 1, row: 3 } },
];

export const CHAR_ITEMS: readonly CharRegistryEntry[] = [
  // Pants
  { id: "pants_charcoal", name: "Charcoal trousers", layer: "pants", tags: ["cloth", "dark"], sprite: { col: 3, row: 0 } },
  { id: "pants_brown", name: "Brown trousers", layer: "pants", tags: ["cloth", "leather"], sprite: { col: 3, row: 1 } },
  { id: "pants_gray", name: "Gray trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 2 } },
  { id: "pants_teal", name: "Teal trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 4 } },
  { id: "pants_traveler", name: "Traveler wraps", layer: "pants", tags: ["leather", "light"], sprite: { col: 3, row: 9 } },
  // Armor
  { id: "tunic_rust", name: "Rust tunic", layer: "armor", tags: ["cloth", "light"], sprite: { col: 6, row: 0 } },
  { id: "tunic_teal", name: "Teal tunic", layer: "armor", tags: ["cloth", "light"], sprite: { col: 10, row: 0 } },
  { id: "robe_teal", name: "Teal robe", layer: "armor", tags: ["cloth", "robe"], sprite: { col: 13, row: 0 } },
  { id: "robe_lavender", name: "Lavender robe", layer: "armor", tags: ["cloth", "robe", "arcane"], sprite: { col: 17, row: 0 } },
  { id: "armor_leather", name: "Leather armor", layer: "armor", tags: ["leather", "medium"], sprite: { col: 6, row: 4 } },
  { id: "armor_chain", name: "Chain armor", layer: "armor", tags: ["chain", "heavy"], sprite: { col: 10, row: 4 } },
  { id: "armor_plate", name: "Plate armor", layer: "armor", tags: ["plate", "heavy"], sprite: { col: 12, row: 4 } },
  { id: "armor_dark_leather", name: "Dark leather armor", layer: "armor", tags: ["leather", "medium", "dark"], sprite: { col: 14, row: 5 } },
  // Head
  { id: "hair_brown_short", name: "Short brown hair", layer: "head", tags: ["hair"], sprite: { col: 19, row: 0 } },
  { id: "hair_black_long", name: "Long black hair", layer: "head", tags: ["hair", "dark"], sprite: { col: 24, row: 4 } },
  { id: "cap_brown", name: "Brown cap", layer: "head", tags: ["hat", "cloth"], sprite: { col: 28, row: 8 } },
  { id: "helmet_iron", name: "Iron helmet", layer: "head", tags: ["helmet", "plate", "heavy"], sprite: { col: 28, row: 6 } },
  { id: "wizard_hat_blue", name: "Blue wizard hat", layer: "head", tags: ["hat", "arcane"], sprite: { col: 29, row: 8 } },
  { id: "hood_green", name: "Green hood", layer: "head", tags: ["hood", "cloth"], sprite: { col: 31, row: 7 } },
  { id: "hood_gray", name: "Gray hood", layer: "head", tags: ["hood", "cloth", "dark"], sprite: { col: 29, row: 7 } },
  // Weapon
  { id: "sword_iron", name: "Iron sword", layer: "weapon", tags: ["sword", "medium"], sprite: { col: 44, row: 6 } },
  { id: "bow_wood", name: "Wooden bow", layer: "weapon", tags: ["bow", "wood", "light"], sprite: { col: 52, row: 0 } },
  { id: "dagger_iron", name: "Iron dagger", layer: "weapon", tags: ["dagger", "light"], sprite: { col: 44, row: 6 } },
  { id: "staff_arcane", name: "Arcane staff", layer: "weapon", tags: ["staff", "arcane"], sprite: { col: 42, row: 2 } },
  { id: "hammer_iron", name: "Iron warhammer", layer: "weapon", tags: ["hammer", "heavy"], sprite: { col: 50, row: 5 } },
  // Shield
  { id: "shield_round_wood", name: "Round wooden shield", layer: "shield", tags: ["shield", "wood", "light"], sprite: { col: 33, row: 1 } },
  { id: "shield_kite_steel", name: "Steel kite shield", layer: "shield", tags: ["shield", "heavy"], sprite: { col: 38, row: 2 } },
  { id: "shield_round_teal", name: "Round teal shield", layer: "shield", tags: ["shield", "arcane"], sprite: { col: 37, row: 6 } },
];

export interface CharacterSpriteStack {
  roleKey: "knight" | "rogue" | "wizard" | "tavern_brawler" | "goblin" | "villager";
  layers: Array<{ layer: CharLayerName; id: string; rect: SpriteRect }>;
}

export function charGridToRect(coord: GridCoord): SpriteRect {
  const pitch = KENNEY_SHEETS.characters.pitch;
  const size = KENNEY_SHEETS.characters.tileSize;
  return {
    x: coord.col * pitch,
    y: coord.row * pitch,
    w: size,
    h: size,
  };
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function inferCharacterRole(
  roleOrArchetype: string,
): CharacterSpriteStack["roleKey"] {
  const s = String(roleOrArchetype || "").toLowerCase();
  if (/knight|guard|paladin|soldier|watch|warden|captain/.test(s)) return "knight";
  if (/wizard|mage|scholar|archivist|keeper|mage|witch|sorcerer|cler|monk/.test(s)) {
    return "wizard";
  }
  if (/rogue|courier|scout|broker|thief|ranger|smuggler|investigator|surveyor/.test(s)) {
    return "rogue";
  }
  if (/goblin|raider|bandit|cutthroat/.test(s)) return "goblin";
  if (/brawler|bartender|tavern|smith|dock|ferry/.test(s)) return "tavern_brawler";
  return "villager";
}

export function selectCharacterSpriteLayers(
  roleOrArchetype: string,
  seedKey: string,
  equipmentNames: string[] = [],
): CharacterSpriteStack {
  const roleKey = inferCharacterRole(roleOrArchetype);
  const hash = stableHash(`${roleKey}:${seedKey}`);
  const equipText = equipmentNames.join(" ").toLowerCase();

  const pickById = (id: string, fallbackList: readonly CharRegistryEntry[]) =>
    fallbackList.find((x) => x.id === id) || fallbackList[hash % fallbackList.length];

  const baseBody =
    roleKey === "goblin"
      ? pickById(hash % 2 === 0 ? "goblin_green" : "goblin_green_alt", CHAR_BASE_BODIES)
      : CHAR_BASE_BODIES[hash % 4];

  const pants =
    roleKey === "rogue"
      ? pickById("pants_traveler", CHAR_ITEMS)
      : roleKey === "wizard"
        ? pickById("pants_teal", CHAR_ITEMS)
        : pickById("pants_charcoal", CHAR_ITEMS);

  let armorId = "tunic_teal";
  if (/plate|mail|steel/.test(equipText) || roleKey === "knight") armorId = "armor_plate";
  else if (/robe|cloak|vestment/.test(equipText) || roleKey === "wizard") armorId = "robe_lavender";
  else if (/oilskin|leather|coat/.test(equipText) || roleKey === "rogue") armorId = "armor_dark_leather";
  else if (roleKey === "tavern_brawler") armorId = "tunic_rust";
  const armor = pickById(armorId, CHAR_ITEMS);

  let headId = "hair_brown_short";
  if (roleKey === "knight") headId = "helmet_iron";
  else if (roleKey === "wizard") headId = "wizard_hat_blue";
  else if (roleKey === "rogue") headId = "hood_gray";
  else if (roleKey === "goblin") headId = "hood_green";
  else if (hash % 2 === 1) headId = "hair_black_long";
  const head = pickById(headId, CHAR_ITEMS);

  let weaponId: string | null = null;
  if (/staff|wand|rod/.test(equipText) || roleKey === "wizard") weaponId = "staff_arcane";
  else if (/bow/.test(equipText)) weaponId = "bow_wood";
  else if (/sword/.test(equipText) || roleKey === "knight") weaponId = "sword_iron";
  else if (/dagger|knife|blade/.test(equipText) || roleKey === "rogue") weaponId = "dagger_iron";
  else if (roleKey === "tavern_brawler") weaponId = "hammer_iron";

  let shieldId: string | null = null;
  if (/shield|buckler/.test(equipText) || roleKey === "knight") {
    shieldId = roleKey === "knight" ? "shield_kite_steel" : "shield_round_wood";
  }

  const stack: CharacterSpriteStack["layers"] = [
    { layer: "baseBody", id: baseBody.id, rect: charGridToRect(baseBody.sprite) },
    { layer: "pants", id: pants.id, rect: charGridToRect(pants.sprite) },
    { layer: "armor", id: armor.id, rect: charGridToRect(armor.sprite) },
    { layer: "head", id: head.id, rect: charGridToRect(head.sprite) },
  ];

  if (weaponId) {
    const wItem = CHAR_ITEMS.find((x) => x.id === weaponId);
    if (wItem) stack.push({ layer: "weapon", id: wItem.id, rect: charGridToRect(wItem.sprite) });
  }
  if (shieldId) {
    const sItem = CHAR_ITEMS.find((x) => x.id === shieldId);
    if (sItem) stack.push({ layer: "shield", id: sItem.id, rect: charGridToRect(sItem.sprite) });
  }

  return { roleKey, layers: stack };
}
