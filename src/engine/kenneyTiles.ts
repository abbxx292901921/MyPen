// Pure semantic tile lookup shared by the regional atlas and walkable renderer.

export const AUTO_TILE_ORDER = ["nw", "n", "ne", "w", "center", "e", "sw", "s", "se"] as const;
export type AutoTileKey = (typeof AUTO_TILE_ORDER)[number];
export type GridPoint = { col: number; row: number };

export interface MapBiomeManifest {
  threeByThree: string[];
  twoByTwo: string[];
  full: string;
}

export interface MapTilesManifest {
  version: number;
  tileSize: number;
  directory: string;
  sea: string;
  biomes: Record<string, MapBiomeManifest>;
  connectors: { yellowPath: string[] };
  landmarks: Record<string, string | string[]>;
}

export interface RpgTerrainManifest {
  threeByThreeOrigin: GridPoint;
  twoByTwoOrigin: GridPoint;
  full: GridPoint;
}

export interface RpgTilesManifest {
  version: number;
  sheet: string;
  tileSize: number;
  spacing: number;
  terrain: Record<string, RpgTerrainManifest>;
  buildings: Record<string, Record<string, GridPoint>>;
  props: Record<string, GridPoint>;
  ruins: Record<string, GridPoint>;
}

/** Four-neighbor N=1, E=2, S=4, W=8 bitmask. */
export function neighborMask(
  width: number,
  height: number,
  x: number,
  y: number,
  matches: (x: number, y: number) => boolean,
): number {
  let mask = 0;
  if (y > 0 && matches(x, y - 1)) mask |= 1;
  if (x < width - 1 && matches(x + 1, y)) mask |= 2;
  if (y < height - 1 && matches(x, y + 1)) mask |= 4;
  if (x > 0 && matches(x - 1, y)) mask |= 8;
  return mask;
}

const MASK_TO_TILE: Record<number, AutoTileKey> = {
  0: "center", 1: "s", 2: "w", 3: "sw",
  4: "n", 5: "s", 6: "nw", 7: "w",
  8: "e", 9: "se", 10: "w", 11: "s",
  12: "ne", 13: "e", 14: "n", 15: "center",
};

export function autoTileKey(mask: number): AutoTileKey {
  return MASK_TO_TILE[mask & 15];
}

export function autoTileIndex(mask: number): number {
  return AUTO_TILE_ORDER.indexOf(autoTileKey(mask));
}

export function rpgAutoTile(manifest: RpgTilesManifest, terrain: string, mask: number): GridPoint {
  const entry = manifest.terrain[terrain] || manifest.terrain.grass;
  const index = autoTileIndex(mask);
  if (mask === 0 || mask === 15) return entry.full;
  const origin = entry.threeByThreeOrigin;
  return { col: origin.col + (index % 3), row: origin.row + Math.floor(index / 3) };
}

export function mapAutoTile(manifest: MapTilesManifest, biome: string, mask: number): string {
  const entry = manifest.biomes[biome] || manifest.biomes.grass;
  if (mask === 0 || mask === 15) return entry.full;
  return entry.threeByThree[autoTileIndex(mask)] || entry.full;
}

export function validateMapManifest(manifest: MapTilesManifest): void {
  if (manifest.tileSize !== 64) throw new Error("Kenney map tiles must be 64px.");
  for (const [id, biome] of Object.entries(manifest.biomes)) {
    if (biome.threeByThree.length !== 9 || biome.twoByTwo.length !== 4 || !biome.full) {
      throw new Error(`Incomplete regional auto-tile biome: ${id}`);
    }
  }
}

export function validateRpgManifest(manifest: RpgTilesManifest): void {
  if (manifest.tileSize !== 16 || manifest.spacing !== 1) {
    throw new Error("Kenney RPG tiles must use a 16px grid with 1px gutters.");
  }
  for (const id of ["grass", "dirt", "water", "cobble", "wood_floor"]) {
    if (!manifest.terrain[id]) throw new Error(`Missing RPG terrain: ${id}`);
  }
  for (const id of ["bar_counter", "table", "stool", "mug", "barrel", "bed", "fireplace", "rug"]) {
    if (!manifest.props[id]) throw new Error(`Missing tavern prop: ${id}`);
  }
}
