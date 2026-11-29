import type {
  BiomeId,
  CharacterPaperDoll,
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
    innerCorners: [20, 19, 5, 4],
    full: 17,
  },
  grass: {
    threeByThree: [6, 7, 8, 21, 22, 23, 36, 37, 38],
    innerCorners: [25, 24, 10, 9],
    full: 22,
  },
  stone: {
    threeByThree: [11, 12, 13, 26, 27, 28, 41, 42, 43],
    innerCorners: [30, 29, 15, 14],
    full: 27,
  },
  snow: {
    threeByThree: [61, 62, 63, 76, 77, 78, 91, 92, 93],
    innerCorners: [80, 79, 65, 64],
    full: 77,
  },
  dirt: {
    threeByThree: [66, 67, 68, 81, 82, 83, 96, 97, 98],
    innerCorners: [85, 84, 70, 69],
    full: 82,
  },
  autumn: {
    threeByThree: [71, 72, 73, 86, 87, 88, 101, 102, 103],
    innerCorners: [90, 89, 75, 74],
    full: 87,
  },
};

export const MAP_SEA_TILE_ID = 188;
export const MAP_SHALLOW_TILE_ID = 187;
export const MAP_RIPPLE_TILE_ID = 171;

export const MAP_PIN_TILES = {
  green: 136,
  blue: 137,
  red: 153,
  gold: 154,
  cream: 170,
} as const;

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
  castle: [100, 59, 99],
  igloo: [95, 94],
  trees: [35, 40, 54, 55, 109, 110, 115],
  crystals: [44, 45, 179],
  mushrooms: [104, 105, 34, 39],
};

export interface ContinentLayerSpec {
  tileId: number;
  rect: SpriteRect;
  quadrants?: readonly [number, number, number, number];
}

export interface ContinentTileDrawSpec {
  tileId: number;
  rect: SpriteRect;
  quadrants?: readonly [number, number, number, number];
  underTileId?: number;
  underRect?: SpriteRect;
  underSpecs?: ContinentLayerSpec[];
}

const BIOME_BLEND_RANK: Record<ContinentTerrain, number> = {
  water: 0,
  dirt: 1,
  sand: 2,
  grass: 3,
  autumn: 4,
  stone: 5,
  snow: 6,
};

function computeLandLayerSpec(
  layerBiome: Exclude<ContinentTerrain, "water">,
  neighborAt: (tx: number, ty: number) => ContinentTerrain,
  x: number,
  y: number,
): ContinentLayerSpec {
  const rank = BIOME_BLEND_RANK[layerBiome];
  const isLowerAt = (tx: number, ty: number) =>
    BIOME_BLEND_RANK[neighborAt(tx, ty)] < rank;

  const wN = isLowerAt(x, y - 1);
  const wS = isLowerAt(x, y + 1);
  const wW = isLowerAt(x - 1, y);
  const wE = isLowerAt(x + 1, y);
  const wNW = isLowerAt(x - 1, y - 1);
  const wNE = isLowerAt(x + 1, y - 1);
  const wSW = isLowerAt(x - 1, y + 1);
  const wSE = isLowerAt(x + 1, y + 1);

  const biomeSet = MAP_BIOME_TILES[layerBiome];
  const qTL =
    wN && wW
      ? biomeSet.threeByThree[0]
      : wN
        ? biomeSet.threeByThree[1]
        : wW
          ? biomeSet.threeByThree[3]
          : wNW
            ? biomeSet.innerCorners[0]
            : biomeSet.full;
  const qTR =
    wN && wE
      ? biomeSet.threeByThree[2]
      : wN
        ? biomeSet.threeByThree[1]
        : wE
          ? biomeSet.threeByThree[5]
          : wNE
            ? biomeSet.innerCorners[1]
            : biomeSet.full;
  const qBL =
    wS && wW
      ? biomeSet.threeByThree[6]
      : wS
        ? biomeSet.threeByThree[7]
        : wW
          ? biomeSet.threeByThree[3]
          : wSW
            ? biomeSet.innerCorners[2]
            : biomeSet.full;
  const qBR =
    wS && wE
      ? biomeSet.threeByThree[8]
      : wS
        ? biomeSet.threeByThree[7]
        : wE
          ? biomeSet.threeByThree[5]
          : wSE
            ? biomeSet.innerCorners[3]
            : biomeSet.full;

  let tileId = biomeSet.full;
  if (wN && wW) tileId = biomeSet.threeByThree[0];
  else if (wN && wE) tileId = biomeSet.threeByThree[2];
  else if (wS && wW) tileId = biomeSet.threeByThree[6];
  else if (wS && wE) tileId = biomeSet.threeByThree[8];
  else if (wN) tileId = biomeSet.threeByThree[1];
  else if (wW) tileId = biomeSet.threeByThree[3];
  else if (wE) tileId = biomeSet.threeByThree[5];
  else if (wS) tileId = biomeSet.threeByThree[7];
  else if (wNW) tileId = biomeSet.innerCorners[0];
  else if (wNE) tileId = biomeSet.innerCorners[1];
  else if (wSW) tileId = biomeSet.innerCorners[2];
  else if (wSE) tileId = biomeSet.innerCorners[3];

  const allSame = qTL === qTR && qTR === qBL && qBL === qBR;
  if (allSame) {
    return { tileId: qTL, rect: getMapPackRect(qTL) };
  }

  return {
    tileId,
    rect: getMapPackRect(tileId),
    quadrants: [qTL, qTR, qBL, qBR] as const,
  };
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
    const touchesLand =
      (y > 0 && terrain[y - 1][x] !== "water") ||
      (y < height - 1 && terrain[y + 1][x] !== "water") ||
      (x > 0 && terrain[y][x - 1] !== "water") ||
      (x < width - 1 && terrain[y][x + 1] !== "water");
    const tileId = touchesLand ? MAP_SHALLOW_TILE_ID : MAP_SEA_TILE_ID;
    return { tileId, rect: getMapPackRect(tileId) };
  }

  const selfRank = BIOME_BLEND_RANK[cell];
  // Treat out-of-bounds as continuing the same landmass edge so open-edge continents bleed off-canvas cleanly
  const neighborAt = (tx: number, ty: number): ContinentTerrain =>
    ty < 0 || ty >= height || tx < 0 || tx >= width ? cell : (terrain[ty][tx] ?? "water");

  const topSpec = computeLandLayerSpec(cell, neighborAt, x, y);
  const fullTileId = MAP_BIOME_TILES[cell].full;
  const needsUnder = Boolean(topSpec.quadrants) || topSpec.tileId !== fullTileId;

  let underSpecs: ContinentLayerSpec[] | undefined;
  let underTileId: number | undefined;
  if (needsUnder) {
    const lowerMap = new Map<number, ContinentTerrain>();
    for (const [nx, ny] of [
      [x, y - 1],
      [x, y + 1],
      [x - 1, y],
      [x + 1, y],
      [x - 1, y - 1],
      [x + 1, y - 1],
      [x - 1, y + 1],
      [x + 1, y + 1],
    ]) {
      const nb = neighborAt(nx, ny);
      const nbRank = BIOME_BLEND_RANK[nb];
      if (nbRank < selfRank) {
        lowerMap.set(nbRank, nb);
      }
    }
    const orderedLower = Array.from(lowerMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, b]) => b);

    if (orderedLower.length > 0) {
      underSpecs = orderedLower.map((lb, idx) => {
        if (lb === "water") {
          return {
            tileId: MAP_SHALLOW_TILE_ID,
            rect: getMapPackRect(MAP_SHALLOW_TILE_ID),
          };
        }
        if (idx === 0) {
          const fid = MAP_BIOME_TILES[lb].full;
          return { tileId: fid, rect: getMapPackRect(fid) };
        }
        return computeLandLayerSpec(lb, neighborAt, x, y);
      });
      underTileId = underSpecs[0].tileId;
    }
  }

  return {
    tileId: topSpec.tileId,
    rect: topSpec.rect,
    quadrants: topSpec.quadrants,
    underTileId,
    underRect: underTileId ? getMapPackRect(underTileId) : undefined,
    underSpecs,
  };
}

function drawContinentLayerSpec(
  ctx: CanvasRenderingContext2D,
  mapAtlas: CanvasImageSource,
  layer: ContinentLayerSpec,
  dx: number,
  dy: number,
  cellW: number,
  cellH: number,
): void {
  if (!layer.quadrants) {
    ctx.drawImage(
      mapAtlas,
      layer.rect.x,
      layer.rect.y,
      layer.rect.w,
      layer.rect.h,
      dx,
      dy,
      cellW,
      cellH,
    );
    return;
  }
  const [qTL, qTR, qBL, qBR] = layer.quadrants;
  const rTL = getMapPackRect(qTL);
  const rTR = getMapPackRect(qTR);
  const rBL = getMapPackRect(qBL);
  const rBR = getMapPackRect(qBR);
  const hw = cellW / 2;
  const hh = cellH / 2;
  ctx.drawImage(mapAtlas, rTL.x, rTL.y, 32, 32, dx, dy, hw, hh);
  ctx.drawImage(mapAtlas, rTR.x + 32, rTR.y, 32, 32, dx + hw, dy, hw, hh);
  ctx.drawImage(mapAtlas, rBL.x, rBL.y + 32, 32, 32, dx, dy + hh, hw, hh);
  ctx.drawImage(mapAtlas, rBR.x + 32, rBR.y + 32, 32, 32, dx + hw, dy + hh, hw, hh);
}

export function drawContinentTerrainSpec(
  ctx: CanvasRenderingContext2D,
  mapAtlas: CanvasImageSource,
  spec: ContinentTileDrawSpec,
  dx: number,
  dy: number,
  cellW: number,
  cellH: number,
): void {
  if (spec.underSpecs && spec.underSpecs.length > 0) {
    for (const under of spec.underSpecs) {
      drawContinentLayerSpec(ctx, mapAtlas, under, dx, dy, cellW, cellH);
    }
  } else if (spec.underRect) {
    ctx.drawImage(
      mapAtlas,
      spec.underRect.x,
      spec.underRect.y,
      spec.underRect.w,
      spec.underRect.h,
      dx,
      dy,
      cellW,
      cellH,
    );
  }
  drawContinentLayerSpec(ctx, mapAtlas, spec, dx, dy, cellW, cellH);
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
    grass: {
      threeByThreeOrigin: { col: 5, row: 0 },
      twoByTwoOrigin: { col: 5, row: 0 },
      full: { col: 5, row: 1 },
      alt: { col: 5, row: 0 },
    },
    dirt: {
      threeByThreeOrigin: { col: 7, row: 9 },
      twoByTwoOrigin: { col: 7, row: 9 },
      full: { col: 8, row: 10 },
    },
    water: {
      threeByThreeOrigin: { col: 2, row: 0 },
      twoByTwoOrigin: { col: 2, row: 0 },
      full: { col: 3, row: 1 },
    },
    cobble: {
      threeByThreeOrigin: { col: 3, row: 25 },
      twoByTwoOrigin: { col: 3, row: 25 },
      full: { col: 4, row: 26 },
      alt: { col: 32, row: 12 },
    },
    wood_floor: {
      threeByThreeOrigin: { col: 0, row: 25 },
      twoByTwoOrigin: { col: 0, row: 25 },
      full: { col: 1, row: 26 },
      bridge: { col: 8, row: 2 },
    },
    sandstone_floor: {
      threeByThreeOrigin: { col: 6, row: 25 },
      full: { col: 7, row: 26 },
    },
    slate_floor: {
      full: { col: 32, row: 12 },
    },
    red_rug: {
      threeByThreeOrigin: { col: 10, row: 19 },
      full: { col: 11, row: 20 },
    },
    blue_rug: {
      threeByThreeOrigin: { col: 10, row: 22 },
      full: { col: 11, row: 23 },
    },
  },
  buildings: {
    oak: {
      wall: { col: 15, row: 15 },
      window: { col: 44, row: 2 },
      door: { col: 32, row: 0 },
      roof: { col: 18, row: 21 },
      roofNw: { col: 17, row: 21 },
      roofN: { col: 18, row: 21 },
      roofNe: { col: 19, row: 21 },
      roofW: { col: 17, row: 22 },
      roofMid: { col: 18, row: 22 },
      roofE: { col: 19, row: 22 },
      roofSw: { col: 17, row: 23 },
      roofS: { col: 18, row: 23 },
      roofSe: { col: 19, row: 23 },
    },
    timber: {
      wall: { col: 35, row: 15 },
      window: { col: 46, row: 2 },
      door: { col: 33, row: 0 },
      roof: { col: 25, row: 21 },
      roofNw: { col: 24, row: 21 },
      roofN: { col: 25, row: 21 },
      roofNe: { col: 26, row: 21 },
      roofW: { col: 24, row: 22 },
      roofMid: { col: 25, row: 22 },
      roofE: { col: 26, row: 22 },
      roofSw: { col: 24, row: 23 },
      roofS: { col: 25, row: 23 },
      roofSe: { col: 26, row: 23 },
    },
    stone: {
      wall: { col: 21, row: 15 },
      window: { col: 47, row: 2 },
      door: { col: 34, row: 0 },
      roof: { col: 32, row: 21 },
      roofNw: { col: 31, row: 21 },
      roofN: { col: 32, row: 21 },
      roofNe: { col: 33, row: 21 },
      roofW: { col: 31, row: 22 },
      roofMid: { col: 32, row: 22 },
      roofE: { col: 33, row: 22 },
      roofSw: { col: 31, row: 23 },
      roofS: { col: 32, row: 23 },
      roofSe: { col: 33, row: 23 },
    },
    slate: {
      wall: { col: 28, row: 15 },
      window: { col: 45, row: 2 },
      door: { col: 36, row: 0 },
      roof: { col: 39, row: 21 },
      roofNw: { col: 38, row: 21 },
      roofN: { col: 39, row: 21 },
      roofNe: { col: 40, row: 21 },
      roofW: { col: 38, row: 22 },
      roofMid: { col: 39, row: 22 },
      roofE: { col: 40, row: 22 },
      roofSw: { col: 38, row: 23 },
      roofS: { col: 39, row: 23 },
      roofSe: { col: 40, row: 23 },
    },
  },
  props: {
    bar_counter: { col: 11, row: 4 },
    table: { col: 19, row: 6 },
    table_round: { col: 52, row: 27 },
    stool: { col: 18, row: 6 },
    stool_alt: { col: 51, row: 27 },
    bed: { col: 12, row: 3 },
    bed_alt: { col: 12, row: 1 },
    hearth: { col: 54, row: 8 },
    shelf: { col: 43, row: 12 },
    stair_up_stone: { col: 29, row: 18 },
    stair_down_stone: { col: 30, row: 18 },
    stair_up_wood: { col: 36, row: 18 },
    stair_down_wood: { col: 37, row: 18 },
    ladder_up: { col: 42, row: 22 },
    ladder_down: { col: 41, row: 22 },
    barrel: { col: 41, row: 10 },
    tree: { col: 13, row: 9 },
    treeAutumn: { col: 14, row: 9 },
    treePine: { col: 15, row: 9 },
    bush: { col: 26, row: 11 },
    lamp: { col: 51, row: 17 },
    shrine: { col: 40, row: 8 },
  },
  ruins: {
    ash: { col: 8, row: 10 },
    brokenWall: { col: 21, row: 15 },
    rubble: { col: 51, row: 11 },
  },
} as const;

export type RpgBuildingKey = keyof typeof RPG_MANIFEST.buildings;

export function resolveRpgBuildingKey(
  style: string | null | undefined,
  biome: BiomeId,
): RpgBuildingKey {
  if (style === "timber") return "timber";
  if (style === "sandstone") return "oak";
  if (style === "light_stone") return "stone";
  if (style === "slate") return "slate";
  if (biome === "interior-stone" || biome === "overlook") return "stone";
  if (biome === "harbor") return "slate";
  return "timber";
}

export interface RpgTileDrawSpec {
  baseRect: SpriteRect;
  overlayRect?: SpriteRect;
  overlayWindowRect?: SpriteRect;
}

export interface RpgDrawOptions {
  buildingStyle?: string | null;
  buildingStyleGrid?: (string | null)[][];
  windowMask?: boolean[][];
}

export function pickRpgTileDrawSpec(
  tile: TileKind,
  tiles: TileKind[][],
  x: number,
  y: number,
  biome: BiomeId,
  options?: RpgDrawOptions,
): RpgTileDrawSpec {
  const height = tiles.length;
  const width = tiles[0]?.length || 0;
  const isStoneBiome =
    biome === "interior-stone" || biome === "harbor" || biome === "overlook";
  const isInterior = biome.startsWith("interior-");
  const cellStyle = options?.buildingStyleGrid?.[y]?.[x] ?? options?.buildingStyle;
  const styleKey = resolveRpgBuildingKey(cellStyle, biome);
  const buildingStyle = RPG_MANIFEST.buildings[styleKey];

  const interiorFloorCoord =
    biome === "interior-stone"
      ? RPG_MANIFEST.terrain.cobble.full
      : biome === "interior-shop"
        ? RPG_MANIFEST.terrain.wood_floor.full
        : RPG_MANIFEST.terrain.wood_floor.full;

  const groundCoord = isInterior
    ? interiorFloorCoord
    : isStoneBiome
      ? RPG_MANIFEST.terrain.cobble.full
      : RPG_MANIFEST.terrain.grass.full;
  const groundRect = rpgGridToRect(groundCoord);
  const hashCell = ((x * 73856093) ^ (y * 19349663)) >>> 0;

  if (tile === "grass") {
    return {
      baseRect: rpgGridToRect(
        hashCell % 7 === 0
          ? RPG_MANIFEST.terrain.grass.alt
          : RPG_MANIFEST.terrain.grass.full,
      ),
    };
  }
  if (tile === "floor") {
    return {
      baseRect: rpgGridToRect(
        biome === "interior-stone"
          ? hashCell % 5 === 0
            ? RPG_MANIFEST.terrain.cobble.alt
            : RPG_MANIFEST.terrain.cobble.full
          : RPG_MANIFEST.terrain.wood_floor.full,
      ),
    };
  }
  if (tile === "rug") {
    const rSpec =
      biome === "interior-stone"
        ? RPG_MANIFEST.terrain.blue_rug
        : RPG_MANIFEST.terrain.red_rug;
    const isRug = (tx: number, ty: number) =>
      ty >= 0 && ty < height && tx >= 0 && tx < width && tiles[ty][tx] === "rug";
    const n = isRug(x, y - 1);
    const s = isRug(x, y + 1);
    const w = isRug(x - 1, y);
    const e = isRug(x + 1, y);
    const ox = !w ? 0 : !e ? 2 : 1;
    const oy = !n ? 0 : !s ? 2 : 1;
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect({
        col: rSpec.threeByThreeOrigin.col + ox,
        row: rSpec.threeByThreeOrigin.row + oy,
      }),
    };
  }
  if (tile === "road" || tile === "path") {
    const useCobble = biome === "harbor" || biome === "overlook";
    if (useCobble && tile === "road") {
      return {
        baseRect: rpgGridToRect(
          hashCell % 4 === 0
            ? RPG_MANIFEST.terrain.cobble.alt
            : RPG_MANIFEST.terrain.cobble.full,
        ),
      };
    }
    const tSpec = RPG_MANIFEST.terrain.dirt;
    const same = (tx: number, ty: number) =>
      ty >= 0 && ty < height && tx >= 0 && tx < width
        ? tiles[ty][tx] === "road" ||
          tiles[ty][tx] === "path" ||
          tiles[ty][tx] === "exit" ||
          tiles[ty][tx] === "door" ||
          tiles[ty][tx] === "bridge"
        : true;
    const n = same(x, y - 1);
    const s = same(x, y + 1);
    const w = same(x - 1, y);
    const e = same(x + 1, y);
    const ox = !w ? 0 : !e ? 2 : 1;
    const oy = !n ? 0 : !s ? 2 : 1;
    if (n && s && w && e) {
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
    const isWaterLike = (tx: number, ty: number) => {
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return true;
      const nb = tiles[ty][tx];
      return nb === "water" || nb === "bridge" || nb === "dock";
    };
    const wN = isWaterLike(x, y - 1);
    const wS = isWaterLike(x, y + 1);
    const wW = isWaterLike(x - 1, y);
    const wE = isWaterLike(x + 1, y);
    if (wN && wS && wW && wE) {
      return { baseRect: rpgGridToRect(RPG_MANIFEST.terrain.water.full) };
    }
    const ox = !wW ? 0 : !wE ? 2 : 1;
    const oy = !wN ? 0 : !wS ? 2 : 1;
    const wSpec = RPG_MANIFEST.terrain.water;
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full),
      overlayRect: rpgGridToRect({
        col: wSpec.threeByThreeOrigin.col + ox,
        row: wSpec.threeByThreeOrigin.row + oy,
      }),
    };
  }
  if (tile === "bridge" || tile === "dock") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.water.full),
      overlayRect: rpgGridToRect(RPG_MANIFEST.terrain.wood_floor.bridge),
    };
  }
  if (tile === "wall") {
    const hasWindow = Boolean(options?.windowMask?.[y]?.[x]);
    return {
      baseRect: rpgGridToRect(buildingStyle.wall),
      overlayWindowRect: hasWindow ? rpgGridToRect(buildingStyle.window) : undefined,
    };
  }
  if (tile === "roof") {
    const sameRoof = (tx: number, ty: number) => {
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return false;
      if (tiles[ty][tx] !== "roof") return false;
      const nbStyle = options?.buildingStyleGrid?.[ty]?.[tx];
      const curStyle = options?.buildingStyleGrid?.[y]?.[x];
      if (curStyle && nbStyle && curStyle !== nbStyle) return false;
      return true;
    };
    const rUp = sameRoof(x, y - 1);
    const rDown = sameRoof(x, y + 1);
    const rLeft = sameRoof(x - 1, y);
    const rRight = sameRoof(x + 1, y);
    let roofCoord: GridCoord = buildingStyle.roofMid;
    if (!rUp && !rLeft) roofCoord = buildingStyle.roofNw;
    else if (!rUp && !rRight) roofCoord = buildingStyle.roofNe;
    else if (!rUp) roofCoord = buildingStyle.roofN;
    else if (!rDown && !rLeft) roofCoord = buildingStyle.roofSw;
    else if (!rDown && !rRight) roofCoord = buildingStyle.roofSe;
    else if (!rDown) roofCoord = buildingStyle.roofS;
    else if (!rLeft) roofCoord = buildingStyle.roofW;
    else if (!rRight) roofCoord = buildingStyle.roofE;
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(roofCoord),
    };
  }
  if (tile === "door" || tile === "exit") {
    return {
      baseRect: isInterior ? groundRect : rpgGridToRect(RPG_MANIFEST.terrain.dirt.full),
      overlayRect: tile === "door" ? rpgGridToRect(buildingStyle.door) : undefined,
    };
  }
  if (tile === "stair_up") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(
        isStoneBiome
          ? RPG_MANIFEST.props.stair_up_stone
          : RPG_MANIFEST.props.stair_up_wood,
      ),
    };
  }
  if (tile === "stair_down") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(
        isStoneBiome
          ? RPG_MANIFEST.props.stair_down_stone
          : RPG_MANIFEST.props.stair_down_wood,
      ),
    };
  }
  if (tile === "ladder_up") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.ladder_up),
    };
  }
  if (tile === "ladder_down") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.ladder_down),
    };
  }
  if (tile === "tree" || tile === "tree_small") {
    const treeCoord =
      biome === "wooded-causeway" || biome === "wooded-clearing"
        ? hashCell % 3 === 0
          ? RPG_MANIFEST.props.treePine
          : RPG_MANIFEST.props.tree
        : hashCell % 5 === 0
          ? RPG_MANIFEST.props.treeAutumn
          : RPG_MANIFEST.props.tree;
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full),
      overlayRect: rpgGridToRect(treeCoord),
    };
  }
  if (tile === "bush") {
    return {
      baseRect: rpgGridToRect(RPG_MANIFEST.terrain.grass.full),
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.bush),
    };
  }
  if (tile === "rubble" || tile === "rock") {
    return {
      baseRect: groundRect,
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
      overlayRect: rpgGridToRect(
        hashCell % 2 === 0 ? RPG_MANIFEST.props.table : RPG_MANIFEST.props.table_round,
      ),
    };
  }
  if (tile === "stool") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(
        hashCell % 2 === 0 ? RPG_MANIFEST.props.stool : RPG_MANIFEST.props.stool_alt,
      ),
    };
  }
  if (tile === "bed") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(
        hashCell % 2 === 0 ? RPG_MANIFEST.props.bed : RPG_MANIFEST.props.bed_alt,
      ),
    };
  }
  if (tile === "hearth") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.hearth),
    };
  }
  if (tile === "shelf") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.shelf),
    };
  }
  if (tile === "lamp") {
    return {
      baseRect: groundRect,
      overlayRect: rpgGridToRect(RPG_MANIFEST.props.lamp),
    };
  }
  return {
    baseRect: groundRect,
    overlayRect: rpgGridToRect(RPG_MANIFEST.props.shrine),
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

export const PAPER_DOLL_LAYERS: readonly CharLayerName[] = [
  "baseBody",
  "pants",
  "armor",
  "head",
  "weapon",
  "shield",
];

export const CHAR_BASE_BODIES: readonly CharRegistryEntry[] = [
  { id: "human_light", name: "Light skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 0, row: 0 } },
  { id: "human_light_alt", name: "Warm light skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 1, row: 0 } },
  { id: "human_brown", name: "Brown skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 0, row: 2 } },
  { id: "human_brown_alt", name: "Deep brown skin", layer: "baseBody", tags: ["humanoid"], sprite: { col: 1, row: 2 } },
  { id: "goblin_green", name: "Green goblin", layer: "baseBody", tags: ["goblinoid"], sprite: { col: 0, row: 3 } },
  { id: "goblin_green_alt", name: "Olive goblin", layer: "baseBody", tags: ["goblinoid"], sprite: { col: 1, row: 3 } },
];

export const CHAR_ITEMS: readonly CharRegistryEntry[] = [
  // Pants (col 3 verified full 28px trousers at y=13..15)
  { id: "pants_charcoal", name: "Charcoal trousers", layer: "pants", tags: ["cloth", "dark"], sprite: { col: 3, row: 0 } },
  { id: "pants_brown", name: "Brown trousers", layer: "pants", tags: ["cloth", "leather"], sprite: { col: 3, row: 1 } },
  { id: "pants_gray", name: "Gray trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 2 } },
  { id: "pants_traveler", name: "Traveler trousers", layer: "pants", tags: ["leather", "light"], sprite: { col: 3, row: 3 } },
  { id: "pants_rust", name: "Rust trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 5 } },
  { id: "pants_teal", name: "Teal trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 6 } },
  { id: "pants_plum", name: "Plum trousers", layer: "pants", tags: ["cloth", "arcane"], sprite: { col: 3, row: 7 } },
  { id: "pants_moss", name: "Moss trousers", layer: "pants", tags: ["cloth"], sprite: { col: 3, row: 8 } },
  // Armor
  { id: "tunic_rust", name: "Rust tunic", layer: "armor", tags: ["cloth", "light"], sprite: { col: 6, row: 0 } },
  { id: "tunic_teal", name: "Teal tunic", layer: "armor", tags: ["cloth", "light"], sprite: { col: 10, row: 0 } },
  { id: "robe_teal", name: "Teal robe", layer: "armor", tags: ["cloth", "robe"], sprite: { col: 13, row: 0 } },
  { id: "robe_lavender", name: "Lavender robe", layer: "armor", tags: ["cloth", "robe", "arcane"], sprite: { col: 17, row: 0 } },
  { id: "armor_leather", name: "Leather armor", layer: "armor", tags: ["leather", "medium"], sprite: { col: 6, row: 4 } },
  { id: "armor_chain", name: "Chain armor", layer: "armor", tags: ["chain", "heavy"], sprite: { col: 10, row: 4 } },
  { id: "armor_plate", name: "Plate armor", layer: "armor", tags: ["plate", "heavy"], sprite: { col: 12, row: 4 } },
  { id: "armor_dark_leather", name: "Dark leather coat", layer: "armor", tags: ["leather", "medium", "dark"], sprite: { col: 14, row: 5 } },
  // Head
  { id: "hair_brown_short", name: "Short brown hair", layer: "head", tags: ["hair"], sprite: { col: 19, row: 0 } },
  { id: "hair_black_long", name: "Long black hair", layer: "head", tags: ["hair", "dark"], sprite: { col: 24, row: 4 } },
  { id: "cap_brown", name: "Brown cap", layer: "head", tags: ["hat", "cloth"], sprite: { col: 28, row: 8 } },
  { id: "helmet_iron", name: "Iron helmet", layer: "head", tags: ["helmet", "plate", "heavy"], sprite: { col: 28, row: 6 } },
  { id: "helmet_dark", name: "Dark helmet", layer: "head", tags: ["helmet", "plate", "dark"], sprite: { col: 29, row: 6 } },
  { id: "wizard_hat_blue", name: "Blue wizard hat", layer: "head", tags: ["hat", "arcane"], sprite: { col: 29, row: 8 } },
  { id: "wizard_hat_purple", name: "Purple wizard hat", layer: "head", tags: ["hat", "arcane"], sprite: { col: 30, row: 8 } },
  { id: "hood_green", name: "Green hood", layer: "head", tags: ["hood", "cloth"], sprite: { col: 31, row: 7 } },
  { id: "hood_gray", name: "Gray hood", layer: "head", tags: ["hood", "cloth", "dark"], sprite: { col: 29, row: 7 } },
  // Weapon (distinct verified coords)
  { id: "sword_iron", name: "Iron sword", layer: "weapon", tags: ["sword", "medium"], sprite: { col: 44, row: 6 } },
  { id: "broadsword_iron", name: "Broadsword", layer: "weapon", tags: ["sword", "heavy"], sprite: { col: 47, row: 1 } },
  { id: "bow_wood", name: "Wooden bow", layer: "weapon", tags: ["bow", "wood", "light"], sprite: { col: 52, row: 0 } },
  { id: "dagger_iron", name: "Iron dagger", layer: "weapon", tags: ["dagger", "light"], sprite: { col: 44, row: 9 } },
  { id: "staff_arcane", name: "Arcane staff", layer: "weapon", tags: ["staff", "arcane"], sprite: { col: 42, row: 2 } },
  { id: "hammer_iron", name: "Iron warhammer", layer: "weapon", tags: ["hammer", "heavy"], sprite: { col: 50, row: 5 } },
  // Shield
  { id: "shield_round_wood", name: "Round wooden shield", layer: "shield", tags: ["shield", "wood", "light"], sprite: { col: 33, row: 1 } },
  { id: "shield_kite_steel", name: "Steel kite shield", layer: "shield", tags: ["shield", "heavy"], sprite: { col: 38, row: 2 } },
  { id: "shield_round_teal", name: "Round teal shield", layer: "shield", tags: ["shield", "arcane"], sprite: { col: 37, row: 6 } },
];

export const DEFAULT_PAPER_DOLL: CharacterPaperDoll = {
  baseBodyId: "human_light",
  pantsId: "pants_traveler",
  armorId: "armor_dark_leather",
  headId: "hood_gray",
  weaponId: "dagger_iron",
  shieldId: null,
};

export function getPaperDollOptions(layer: CharLayerName): readonly CharRegistryEntry[] {
  if (layer === "baseBody") return CHAR_BASE_BODIES;
  return CHAR_ITEMS.filter((item) => item.layer === layer);
}

export function sanitizePaperDoll(
  raw: unknown,
  fallback: CharacterPaperDoll = DEFAULT_PAPER_DOLL,
): CharacterPaperDoll {
  const r =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const pickValid = (
    id: unknown,
    layer: CharLayerName,
    defId: string,
  ): string => {
    const pool = getPaperDollOptions(layer);
    if (typeof id === "string" && pool.some((e) => e.id === id)) return id;
    return pool.some((e) => e.id === defId) ? defId : pool[0].id;
  };
  const pickOptional = (
    id: unknown,
    layer: "weapon" | "shield",
    defId: string | null,
  ): string | null => {
    if (id === null || id === "") return null;
    const pool = getPaperDollOptions(layer);
    if (typeof id === "string") {
      return pool.some((e) => e.id === id) ? id : defId;
    }
    return defId;
  };
  return {
    baseBodyId: pickValid(r.baseBodyId, "baseBody", fallback.baseBodyId),
    pantsId: pickValid(r.pantsId, "pants", fallback.pantsId),
    armorId: pickValid(r.armorId, "armor", fallback.armorId),
    headId: pickValid(r.headId, "head", fallback.headId),
    weaponId: pickOptional(r.weaponId, "weapon", fallback.weaponId),
    shieldId: pickOptional(r.shieldId, "shield", fallback.shieldId),
  };
}

export function randomizePaperDoll(seed = Date.now()): CharacterPaperDoll {
  let s = (Math.floor(seed) >>> 0) || 1;
  const nextInt = (max: number) => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s % max;
  };
  const bodies = getPaperDollOptions("baseBody");
  const pants = getPaperDollOptions("pants");
  const armor = getPaperDollOptions("armor");
  const head = getPaperDollOptions("head");
  const weaponOpts: Array<string | null> = [
    ...getPaperDollOptions("weapon").map((x) => x.id),
    null,
  ];
  const shieldOpts: Array<string | null> = [
    null,
    ...getPaperDollOptions("shield").map((x) => x.id),
  ];
  return {
    baseBodyId: bodies[nextInt(bodies.length)].id,
    pantsId: pants[nextInt(pants.length)].id,
    armorId: armor[nextInt(armor.length)].id,
    headId: head[nextInt(head.length)].id,
    weaponId: weaponOpts[nextInt(weaponOpts.length)],
    shieldId: shieldOpts[nextInt(shieldOpts.length)],
  };
}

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
  if (/wizard|mage|scholar|archivist|keeper|witch|sorcerer|cler|monk/.test(s)) {
    return "wizard";
  }
  if (/rogue|courier|scout|broker|thief|ranger|smuggler|investigator|surveyor/.test(s)) {
    return "rogue";
  }
  if (/goblin|raider|bandit|cutthroat/.test(s)) return "goblin";
  if (/brawler|bartender|tavern|smith|dock|ferry/.test(s)) return "tavern_brawler";
  return "villager";
}

export function buildPaperDollSpriteStack(
  paperDoll: CharacterPaperDoll,
  roleKey: CharacterSpriteStack["roleKey"] = "rogue",
): CharacterSpriteStack {
  const clean = sanitizePaperDoll(paperDoll);
  const layers: CharacterSpriteStack["layers"] = [];
  const pushEntry = (layer: CharLayerName, id: string | null) => {
    if (!id) return;
    const entry = getPaperDollOptions(layer).find((e) => e.id === id);
    if (entry) {
      layers.push({ layer, id: entry.id, rect: charGridToRect(entry.sprite) });
    }
  };
  pushEntry("baseBody", clean.baseBodyId);
  pushEntry("pants", clean.pantsId);
  pushEntry("armor", clean.armorId);
  pushEntry("head", clean.headId);
  pushEntry("weapon", clean.weaponId);
  pushEntry("shield", clean.shieldId);
  return { roleKey, layers };
}

export function selectNpcPaperDoll(
  roleOrArchetype: string,
  seedKey: string,
  equipmentNames: string[] = [],
): CharacterPaperDoll {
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

  return {
    baseBodyId: baseBody.id,
    pantsId: pants.id,
    armorId: armor.id,
    headId: head.id,
    weaponId,
    shieldId,
  };
}

export function selectCharacterSpriteLayers(
  roleOrArchetype: string,
  seedKey: string,
  equipmentNames: string[] = [],
  paperDoll?: CharacterPaperDoll | null,
): CharacterSpriteStack {
  const roleKey = inferCharacterRole(roleOrArchetype);
  if (paperDoll) {
    return buildPaperDollSpriteStack(paperDoll, roleKey);
  }
  const deterministic = selectNpcPaperDoll(roleOrArchetype, seedKey, equipmentNames);
  return buildPaperDollSpriteStack(deterministic, roleKey);
}
