import { mapAutoTile, type MapTilesManifest } from "./kenneyTiles";
import { hashString, mulberry32 } from "./tileMapGen";
import type { AtlasNode, SaveProgress, WorldDefinition } from "./types";

export type AtlasBiome = "grass" | "sand" | "stone" | "snow" | "dirt" | "autumn";
export type FogLevel = "hidden" | "rumored" | "charted" | "explored";
export interface RegionalCell {
  x: number;
  y: number;
  land: boolean;
  biome: AtlasBiome;
  road: boolean;
  landmark: string | null;
  fog: FogLevel;
}
export interface RegionalPin {
  node: AtlasNode;
  x: number;
  y: number;
  level: FogLevel;
  label: string;
  landmark: string;
}
export interface RegionalAtlasData {
  width: number;
  height: number;
  cells: RegionalCell[][];
  pins: RegionalPin[];
}

const LEVEL_RANK: Record<FogLevel, number> = { hidden: 0, rumored: 1, charted: 2, explored: 3 };
const BIOMES: AtlasBiome[] = ["grass", "sand", "stone", "snow", "dirt", "autumn"];

function stronger(a: FogLevel, b: FogLevel): FogLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

function legacyLevel(world: WorldDefinition, state: SaveProgress, node: AtlasNode): FogLevel {
  const records = (state as SaveProgress & { atlasReveals?: Record<string, { level?: FogLevel }> }).atlasReveals;
  const explicit = records?.[node.id]?.level;
  if (explicit && explicit in LEVEL_RANK) return explicit;
  if (state.discoveredIds.includes(node.id)) return "explored";
  if (node.visibility === "discovered") return "charted";
  if (node.visibility === "rumored") return "rumored";
  return "hidden";
}

function revealDisc(cells: RegionalCell[][], x: number, y: number, radius: number, level: FogLevel): void {
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy > radius * radius + 1) continue;
      const cell = cells[y + dy]?.[x + dx];
      if (cell) cell.fog = stronger(cell.fog, level);
    }
  }
}

function nodeCell(node: AtlasNode, width: number, height: number): { x: number; y: number } {
  return {
    x: Math.max(2, Math.min(width - 3, Math.round((node.x / 1000) * (width - 1)))),
    y: Math.max(2, Math.min(height - 3, Math.round((node.y / 640) * (height - 1)))),
  };
}

function line(a: { x: number; y: number }, b: { x: number; y: number }): Array<{ x: number; y: number }> {
  const points = [];
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
  for (let i = 0; i <= steps; i += 1) {
    points.push({ x: Math.round(a.x + ((b.x - a.x) * i) / steps), y: Math.round(a.y + ((b.y - a.y) * i) / steps) });
  }
  return points;
}

/** Generate one deterministic continent from the world seed and its existing POI graph. */
export function generateRegionalAtlas(world: WorldDefinition, state: SaveProgress, width = 42, height = 26): RegionalAtlasData {
  const rng = mulberry32(world.seed ^ hashString(`${world.id}:continent`));
  const noise = Array.from({ length: height }, () => Array.from({ length: width }, () => rng()));
  const cells: RegionalCell[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: RegionalCell[] = [];
    for (let x = 0; x < width; x += 1) {
      const dx = (x - width * 0.49) / (width * 0.49);
      const dy = (y - height * 0.5) / (height * 0.48);
      const coast = 1 - dx * dx - dy * dy;
      const land = coast + (noise[y][x] - 0.5) * 0.34 > 0.11;
      const biomeIndex = Math.abs(Math.floor((x / width) * 2 + (y / height) * 4 + noise[y][x] * 2)) % BIOMES.length;
      row.push({ x, y, land, biome: land ? BIOMES[biomeIndex] : "grass", road: false, landmark: null, fog: "hidden" });
    }
    cells.push(row);
  }

  const pins: RegionalPin[] = world.atlasNodes.map((node) => {
    const pos = nodeCell(node, width, height);
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const cell = cells[pos.y + dy]?.[pos.x + dx];
      if (cell && dx * dx + dy * dy <= 5) cell.land = true;
    }
    const level = legacyLevel(world, state, node);
    revealDisc(cells, pos.x, pos.y, level === "explored" ? 3 : level === "charted" ? 1 : 0, level);
    const landmark = node.kind === "dungeon" ? "crystals" : node.kind === "landmark" ? "trees" : node.name.toLowerCase().includes("frost") ? "igloo" : "castle";
    cells[pos.y][pos.x].landmark = landmark;
    const override = (node as AtlasNode & { labelOverride?: string }).labelOverride;
    return { node, ...pos, level, label: level === "rumored" ? "???" : override || node.name, landmark };
  });

  const byId = new Map(pins.map((pin) => [pin.node.id, pin]));
  for (const route of world.routes) {
    const from = byId.get(route.fromId);
    const to = byId.get(route.toId);
    if (!from || !to) continue;
    const known = Math.max(LEVEL_RANK[from.level], LEVEL_RANK[to.level]) >= LEVEL_RANK.charted;
    for (const point of line(from, to)) {
      const cell = cells[point.y]?.[point.x];
      if (!cell) continue;
      cell.land = true;
      cell.road = true;
      if (known) cell.fog = stronger(cell.fog, "charted");
    }
  }

  // Unknown-coordinate rumors are legal atlas knowledge. Keep one in the test
  // preview even when an old save has already explored every canonical POI.
  if (!pins.some((pin) => pin.level === "rumored")) {
    const x = Math.max(3, width - 7);
    const y = Math.max(3, height - 6);
    const id = `rumor-${world.seed}`;
    const node: AtlasNode = {
      id,
      name: "Uncharted rumor",
      kind: "landmark",
      parentId: null,
      mapId: null,
      x: Math.round((x / (width - 1)) * 1000),
      y: Math.round((y / (height - 1)) * 640),
      visibility: "rumored",
      summary: "A weak, unnamed rumor with no canonical POI attached.",
      services: [],
      loreIds: [],
      status: "intact",
      hydrated: false,
      mapVersion: 0,
    };
    cells[y][x].land = true;
    cells[y][x].landmark = "mushrooms";
    cells[y][x].fog = "rumored";
    pins.push({ node, x, y, level: "rumored", label: "???", landmark: "mushrooms" });
  }
  return { width, height, cells, pins };
}

export function tileForRegionalCell(manifest: MapTilesManifest, atlas: RegionalAtlasData, x: number, y: number): string | null {
  const cell = atlas.cells[y]?.[x];
  if (!cell || cell.fog === "hidden") return null;
  if (cell.road) return manifest.connectors.yellowPath[(x + y) % manifest.connectors.yellowPath.length];
  if (!cell.land) return manifest.sea;
  let mask = 0;
  const matches = (nx: number, ny: number) => Boolean(atlas.cells[ny]?.[nx]?.land);
  if (matches(x, y - 1)) mask |= 1;
  if (matches(x + 1, y)) mask |= 2;
  if (matches(x, y + 1)) mask |= 4;
  if (matches(x - 1, y)) mask |= 8;
  return mapAutoTile(manifest, cell.biome, mask);
}
