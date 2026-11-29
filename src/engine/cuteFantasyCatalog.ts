import type { SpriteRect } from "./kenneyCatalog";
import type { AmbientCritterKind, TileKind, WorldBiomeTheme } from "./types";

// Verified Cute Fantasy outdoor sheets in public/assets/aistudio/
// House_1_Wood_Base_Blue is intentionally excluded — all buildings use Kenney RPG.
export const CUTE_FANTASY_SHEETS = {
  grassMiddle: { path: "./assets/aistudio/Grass_Middle_5c904081.png", w: 16, h: 16 },
  pathMiddle: { path: "./assets/aistudio/Path_Middle_fda52516.png", w: 16, h: 16 },
  waterMiddle: { path: "./assets/aistudio/Water_Middle_4df8a7a5.png", w: 16, h: 16 },
  pathTile: { path: "./assets/aistudio/Path_Tile_300ac8ca.png", w: 48, h: 96 },
  waterTile: { path: "./assets/aistudio/Water_Tile_7304a5ec.png", w: 48, h: 96 },
  cliffTile: { path: "./assets/aistudio/Cliff_Tile_5a94736f.png", w: 48, h: 96 },
  beachTile: { path: "./assets/aistudio/Beach_Tile_67b47a69.png", w: 80, h: 48 },
  farmLandTile: { path: "./assets/aistudio/FarmLand_Tile_9f8bf460.png", w: 48, h: 48 },
  fences: { path: "./assets/aistudio/Fences_8e23ba3a.png", w: 64, h: 64 },
  bridgeWood: { path: "./assets/aistudio/Bridge_Wood_af176043.png", w: 144, h: 64 },
  oakTree: { path: "./assets/aistudio/Oak_Tree_4e4477c0.png", w: 64, h: 80 },
  oakTreeSmall: { path: "./assets/aistudio/Oak_Tree_Small_fe4c8028.png", w: 96, h: 48 },
  outdoorDecor: { path: "./assets/aistudio/Outdoor_Decor_Free_104723d6.png", w: 112, h: 192 },
  chest: { path: "./assets/aistudio/Chest_631ab53e.png", w: 16, h: 16 },
  cow: { path: "./assets/aistudio/Cow_c9766651.png", w: 64, h: 64, cols: 2, rows: 2 },
  sheep: { path: "./assets/aistudio/Sheep_104d69fe.png", w: 64, h: 64, cols: 2, rows: 2 },
  pig: { path: "./assets/aistudio/Pig_3681cc8d.png", w: 64, h: 64, cols: 2, rows: 2 },
  slime: { path: "./assets/aistudio/Slime_Green_eb72e242.png", w: 512, h: 192, cols: 8, rows: 3 },
  skeleton: { path: "./assets/aistudio/Skeleton_7b36a5f5.png", w: 192, h: 320, cols: 6, rows: 10 },
  player: { path: "./assets/aistudio/Player_ed230a84.png", w: 192, h: 320, cols: 6, rows: 10 },
  playerActions: { path: "./assets/aistudio/Player_Actions_9230ed93.png", w: 96, h: 576, cols: 2, rows: 12 },
} as const;

export type CuteFantasySheetKey = keyof typeof CUTE_FANTASY_SHEETS;

export interface BiomeVisualThemeConfig {
  id: WorldBiomeTheme;
  label: string;
  tintOverlay: string | null;
  grassFilter: string;
  waterTint: string | null;
  buildingStyle: "timber" | "sandstone" | "light_stone" | "slate";
  treeDensity: number;
  hasFarms: boolean;
  hasCliffs: boolean;
  hasBeach: boolean;
}

export const WORLD_BIOME_THEMES: Record<WorldBiomeTheme, BiomeVisualThemeConfig> = {
  "forested-town": {
    id: "forested-town",
    label: "Forested Town",
    tintOverlay: null,
    grassFilter: "saturate(1.04) brightness(0.98)",
    waterTint: null,
    buildingStyle: "timber",
    treeDensity: 0.14,
    hasFarms: true,
    hasCliffs: false,
    hasBeach: false,
  },
  "farmland-hamlet": {
    id: "farmland-hamlet",
    label: "Farmland Hamlet",
    tintOverlay: "rgba(218, 188, 96, 0.08)",
    grassFilter: "saturate(1.08) hue-rotate(-6deg) brightness(1.02)",
    waterTint: null,
    buildingStyle: "timber",
    treeDensity: 0.08,
    hasFarms: true,
    hasCliffs: false,
    hasBeach: false,
  },
  "highland-cliff": {
    id: "highland-cliff",
    label: "Highland Cliff",
    tintOverlay: "rgba(116, 138, 152, 0.12)",
    grassFilter: "saturate(0.84) brightness(0.94)",
    waterTint: "rgba(20, 48, 72, 0.14)",
    buildingStyle: "light_stone",
    treeDensity: 0.07,
    hasFarms: false,
    hasCliffs: true,
    hasBeach: false,
  },
  riverland: {
    id: "riverland",
    label: "Riverland Crossing",
    tintOverlay: "rgba(72, 148, 128, 0.08)",
    grassFilter: "saturate(1.05) brightness(0.97)",
    waterTint: null,
    buildingStyle: "slate",
    treeDensity: 0.11,
    hasFarms: true,
    hasCliffs: true,
    hasBeach: true,
  },
  "capital-city": {
    id: "capital-city",
    label: "Capital Harbor City",
    tintOverlay: null,
    grassFilter: "saturate(0.95) brightness(0.96)",
    waterTint: null,
    buildingStyle: "slate",
    treeDensity: 0.05,
    hasFarms: false,
    hasCliffs: true,
    hasBeach: false,
  },
  "desert-badlands": {
    id: "desert-badlands",
    label: "Sandstone Badlands",
    tintOverlay: "rgba(212, 162, 84, 0.22)",
    grassFilter: "sepia(0.45) saturate(1.18) brightness(1.02)",
    waterTint: "rgba(38, 118, 120, 0.18)",
    buildingStyle: "sandstone",
    treeDensity: 0.04,
    hasFarms: false,
    hasCliffs: true,
    hasBeach: true,
  },
};

export const CUTE_RECTS = {
  grassFull: { x: 0, y: 0, w: 16, h: 16 },
  pathFull: { x: 0, y: 0, w: 16, h: 16 },
  waterFull: { x: 0, y: 0, w: 16, h: 16 },
  chest: { x: 0, y: 0, w: 16, h: 16 },
  oakTree: { x: 0, y: 0, w: 64, h: 80 },
  oakTreeSmall: { x: 32, y: 0, w: 32, h: 48 },
  oakTreeSmallClear: { x: 64, y: 0, w: 32, h: 48 },
  treeStump: { x: 0, y: 0, w: 32, h: 48 },
  // Outdoor_Decor_Free_104723d6.png (112x192 = 7x12 of 16x16)
  lampPost: { x: 64, y: 64, w: 16, h: 48 }, // col 4, rows 4..6
  tuftGrass: [
    { x: 0, y: 0, w: 16, h: 16 },
    { x: 16, y: 0, w: 16, h: 16 },
    { x: 32, y: 0, w: 16, h: 16 },
  ] as readonly SpriteRect[],
  wildFlowers: [
    { x: 0, y: 16, w: 16, h: 16 },
    { x: 16, y: 16, w: 16, h: 16 },
    { x: 32, y: 16, w: 16, h: 16 },
    { x: 0, y: 128, w: 16, h: 16 },
    { x: 16, y: 128, w: 16, h: 16 },
    { x: 0, y: 144, w: 16, h: 16 },
    { x: 16, y: 144, w: 16, h: 16 },
  ] as readonly SpriteRect[],
  pottedFlowers: [
    { x: 32, y: 128, w: 16, h: 16 },
    { x: 48, y: 128, w: 16, h: 16 },
    { x: 32, y: 144, w: 16, h: 16 },
    { x: 48, y: 144, w: 16, h: 16 },
  ] as readonly SpriteRect[],
  rocks: [
    { x: 16, y: 32, w: 16, h: 16 },
    { x: 32, y: 32, w: 16, h: 16 },
    { x: 0, y: 48, w: 16, h: 16 },
    { x: 16, y: 48, w: 16, h: 16 },
    { x: 32, y: 48, w: 16, h: 16 },
  ] as readonly SpriteRect[],
  crops: [
    { x: 48, y: 16, w: 16, h: 16 },
    { x: 64, y: 16, w: 16, h: 16 },
    { x: 80, y: 16, w: 16, h: 16 },
    { x: 96, y: 16, w: 16, h: 16 },
    { x: 48, y: 32, w: 16, h: 16 },
    { x: 64, y: 32, w: 16, h: 16 },
    { x: 80, y: 32, w: 16, h: 16 },
    { x: 96, y: 32, w: 16, h: 16 },
  ] as readonly SpriteRect[],
  signCarrot: { x: 48, y: 0, w: 16, h: 16 },
  signWheat: { x: 80, y: 0, w: 16, h: 16 },
  stumpSmall: { x: 0, y: 32, w: 16, h: 16 },
  mushroom: { x: 32, y: 112, w: 16, h: 16 },
} as const;

export function pickThreeBySixAutoTile(
  isSame: (dx: number, dy: number) => boolean,
): { col: number; row: number; isCenter: boolean } {
  const n = isSame(0, -1);
  const s = isSame(0, 1);
  const w = isSame(-1, 0);
  const e = isSame(1, 0);

  if (!n && !w) return { col: 0, row: 0, isCenter: false };
  if (!n && !e) return { col: 2, row: 0, isCenter: false };
  if (!s && !w) return { col: 0, row: 2, isCenter: false };
  if (!s && !e) return { col: 2, row: 2, isCenter: false };
  if (!n) return { col: 1, row: 0, isCenter: false };
  if (!s) return { col: 1, row: 2, isCenter: false };
  if (!w) return { col: 0, row: 1, isCenter: false };
  if (!e) return { col: 2, row: 1, isCenter: false };

  // All 4 cardinal neighbors match -> check inner corners (rows 3..4, cols 0..1)
  const nw = isSame(-1, -1);
  const ne = isSame(1, -1);
  const sw = isSame(-1, 1);
  const se = isSame(1, 1);
  if (!se) return { col: 0, row: 3, isCenter: false };
  if (!sw) return { col: 1, row: 3, isCenter: false };
  if (!ne) return { col: 0, row: 4, isCenter: false };
  if (!nw) return { col: 1, row: 4, isCenter: false };

  return { col: 1, row: 1, isCenter: true };
}

export function pickThreeBySixRect(
  isSame: (dx: number, dy: number) => boolean,
): { rect: SpriteRect; isCenter: boolean } {
  const cell = pickThreeBySixAutoTile(isSame);
  return {
    rect: { x: cell.col * 16, y: cell.row * 16, w: 16, h: 16 },
    isCenter: cell.isCenter,
  };
}

export function pickBeachRect(
  isSand: (dx: number, dy: number) => boolean,
): SpriteRect {
  const n = isSand(0, -1);
  const s = isSand(0, 1);
  const w = isSand(-1, 0);
  const e = isSand(1, 0);
  if (!n && !w) return { x: 0, y: 0, w: 16, h: 16 };
  if (!n && !e) return { x: 32, y: 0, w: 16, h: 16 };
  if (!s && !w) return { x: 0, y: 32, w: 16, h: 16 };
  if (!s && !e) return { x: 32, y: 32, w: 16, h: 16 };
  if (!n) return { x: 16, y: 0, w: 16, h: 16 };
  if (!s) return { x: 16, y: 32, w: 16, h: 16 };
  if (!w) return { x: 0, y: 16, w: 16, h: 16 };
  if (!e) return { x: 32, y: 16, w: 16, h: 16 };

  const nw = isSand(-1, -1);
  const ne = isSand(1, -1);
  const sw = isSand(-1, 1);
  const se = isSand(1, 1);
  if (!se) return { x: 48, y: 0, w: 16, h: 16 };
  if (!sw) return { x: 64, y: 0, w: 16, h: 16 };
  if (!ne) return { x: 48, y: 16, w: 16, h: 16 };
  if (!nw) return { x: 64, y: 16, w: 16, h: 16 };
  return { x: 16, y: 16, w: 16, h: 16 };
}

export function pickFarmLandRect(
  isFarm: (dx: number, dy: number) => boolean,
): SpriteRect {
  const n = isFarm(0, -1);
  const s = isFarm(0, 1);
  const w = isFarm(-1, 0);
  const e = isFarm(1, 0);
  const col = !w ? 0 : !e ? 2 : 1;
  const row = !n ? 0 : !s ? 2 : 1;
  return { x: col * 16, y: row * 16, w: 16, h: 16 };
}

// Cardinal bitmask: N=1, E=2, S=4, W=8 mapped to verified Fences_8e23ba3a.png 4x4 grid
const FENCE_MASK_CELLS: Readonly<Record<number, { col: number; row: number }>> = {
  0: { col: 0, row: 3 }, // isolated post
  1: { col: 0, row: 2 }, // N only (bottom end of vertical)
  2: { col: 1, row: 0 }, // E only (left end of horizontal)
  3: { col: 1, row: 3 }, // N + E (SW inner corner)
  4: { col: 0, row: 0 }, // S only (top end of vertical)
  5: { col: 0, row: 1 }, // N + S
  6: { col: 1, row: 1 }, // E + S
  7: { col: 1, row: 2 }, // N + E + S
  8: { col: 3, row: 0 }, // W only (right end of horizontal)
  9: { col: 3, row: 3 }, // N + W
  10: { col: 2, row: 0 }, // E + W
  11: { col: 2, row: 3 }, // N + E + W
  12: { col: 3, row: 1 }, // S + W
  13: { col: 3, row: 2 }, // N + S + W
  14: { col: 2, row: 1 }, // E + S + W
  15: { col: 2, row: 2 }, // N + E + S + W
};

export function pickFenceRect(tiles: TileKind[][], x: number, y: number): SpriteRect {
  const h = tiles.length;
  const w = tiles[0]?.length || 0;
  let mask = 0;
  const connects = (tx: number, ty: number) =>
    ty >= 0 && ty < h && tx >= 0 && tx < w && tiles[ty][tx] === "fence";
  if (connects(x, y - 1)) mask |= 1;
  if (connects(x + 1, y)) mask |= 2;
  if (connects(x, y + 1)) mask |= 4;
  if (connects(x - 1, y)) mask |= 8;
  const cell = FENCE_MASK_CELLS[mask] ?? FENCE_MASK_CELLS[0];
  return { x: cell.col * 16, y: cell.row * 16, w: 16, h: 16 };
}

export function pickBridgeWoodRect(
  tiles: TileKind[][],
  x: number,
  y: number,
): SpriteRect {
  const h = tiles.length;
  const w = tiles[0]?.length || 0;
  const isDeck = (tx: number, ty: number) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return false;
    const t = tiles[ty][tx];
    return t === "bridge" || t === "dock";
  };
  const left = isDeck(x - 1, y);
  const right = isDeck(x + 1, y);
  const up = isDeck(x, y - 1);
  const down = isDeck(x, y + 1);
  const verticalSpan = (up || down) && !(left && right);

  if (verticalSpan) {
    // Vertical bridge span (cols 3..5 in Bridge_Wood, centered planks+rails x:60..84)
    if (!up) return { x: 60, y: 16, w: 24, h: 16 };
    if (!down) return { x: 60, y: 48, w: 24, h: 16 };
    return { x: 60, y: 32, w: 24, h: 16 };
  }
  // Horizontal boardwalk / bridge deck
  if (!left) return { x: 0, y: 16, w: 16, h: 32 };
  if (!right) return { x: 32, y: 16, w: 16, h: 32 };
  return { x: 16, y: 16, w: 16, h: 32 };
}

export function getAnimatedSpriteRect(
  kind: AmbientCritterKind | "player",
  sheetWidth: number,
  sheetHeight: number,
  frameTick: number,
  rowIndex = 0,
): SpriteRect {
  const spec =
    kind === "player"
      ? CUTE_FANTASY_SHEETS.player
      : CUTE_FANTASY_SHEETS[kind];
  const cols = spec.cols;
  const rows = spec.rows;
  const fw = Math.max(1, Math.floor((sheetWidth || spec.w) / cols));
  const fh = Math.max(1, Math.floor((sheetHeight || spec.h) / rows));
  const col = ((frameTick % cols) + cols) % cols;
  const row = Math.max(0, Math.min(rows - 1, rowIndex));
  return {
    x: col * fw,
    y: row * fh,
    w: fw,
    h: fh,
  };
}
