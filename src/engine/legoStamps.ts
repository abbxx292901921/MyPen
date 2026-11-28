import { mulberry32 } from "./tileMapGen";
import type { TileKind } from "./types";

export type StampState = "intact" | "ruined";
export type WallStyle = "oak" | "stone";
export interface StampPoint { x: number; y: number }
export interface BuildingStampOptions extends StampPoint {
  w: number;
  h: number;
  state?: StampState;
  style?: WallStyle;
  seed?: number;
}
export interface RoomStampOptions extends BuildingStampOptions {
  tavern?: boolean;
}
export interface ClearingStampOptions extends StampPoint {
  radius: number;
  state?: StampState;
  seed?: number;
}

const STAMP_WALKABLE = new Set<string>(["grass", "road", "floor", "door", "bridge", "dock", "exit", "shrine", "cobble", "wood_floor", "dirt", "ash"]);
const stampWalkable = (tile: TileKind | undefined): boolean => Boolean(tile && STAMP_WALKABLE.has(tile));

function set(tiles: TileKind[][], x: number, y: number, tile: TileKind): void {
  if (y >= 0 && y < tiles.length && x >= 0 && x < tiles[0].length) tiles[y][x] = tile;
}

/** Parametric bounded building: roof, walls, one south door, and optional damage. */
export function stampBuilding(tiles: TileKind[][], options: BuildingStampOptions): StampPoint {
  const { x, y, state = "intact", seed = 1 } = options;
  const w = Math.max(4, Math.round(options.w));
  const h = Math.max(4, Math.round(options.h));
  const rng = mulberry32(seed);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      let tile: TileKind = dy < Math.max(2, Math.floor(h / 2)) ? "roof" : edge ? "wall" : "wood_floor";
      if (state === "ruined") {
        if (tile === "wood_floor") tile = "ash";
        if ((tile === "wall" || tile === "roof") && rng() < 0.34) tile = "broken_wall";
        if (tile === "ash" && rng() < 0.16) tile = "rubble";
      }
      set(tiles, x + dx, y + dy, tile);
    }
  }
  const door = { x: x + Math.floor(w / 2), y: y + h - 1 };
  set(tiles, door.x, door.y, "door");
  // Two-tile exterior approach and one-tile side clearance are mandatory.
  set(tiles, door.x, door.y + 1, "cobble");
  set(tiles, door.x, door.y + 2, "cobble");
  set(tiles, door.x - 1, door.y + 1, "cobble");
  set(tiles, door.x + 1, door.y + 1, "cobble");
  return door;
}

/** Parametric inn/room with deliberately sparse furniture (>=35% open floor). */
export function stampRoomInterior(tiles: TileKind[][], options: RoomStampOptions): StampPoint {
  const { x, y, state = "intact", tavern = true } = options;
  const w = Math.max(8, Math.round(options.w));
  const h = Math.max(7, Math.round(options.h));
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      set(tiles, x + dx, y + dy, edge ? (state === "ruined" && (dx + dy) % 4 === 0 ? "broken_wall" : "wall") : state === "ruined" ? "ash" : "wood_floor");
    }
  }
  if (state === "intact") {
    if (tavern) {
      for (let dx = 2; dx < Math.min(w - 2, 6); dx += 1) set(tiles, x + dx, y + 2, "bar_counter");
      set(tiles, x + 3, y + 1, "mug");
      set(tiles, x + 2, y + 3, "stool");
      set(tiles, x + w - 3, y + 2, "barrel");
      set(tiles, x + w - 4, y + h - 3, "table");
      set(tiles, x + w - 3, y + h - 3, "stool");
      set(tiles, x + 2, y + h - 3, "rug");
      set(tiles, x + w - 2, y + 1, "fireplace");
    } else {
      set(tiles, x + 2, y + 2, "bed");
      set(tiles, x + w - 3, y + 2, "table");
    }
  } else {
    set(tiles, x + 2, y + 2, "rubble");
    set(tiles, x + w - 3, y + h - 3, "rubble");
  }
  const door = { x: x + Math.floor(w / 2), y: y + h - 1 };
  set(tiles, door.x, door.y, "door");
  set(tiles, door.x, door.y - 1, state === "ruined" ? "ash" : "wood_floor");
  set(tiles, door.x, door.y - 2, state === "ruined" ? "ash" : "wood_floor");
  return door;
}

export function stampClearing(tiles: TileKind[][], options: ClearingStampOptions): void {
  const { x, y, radius, state = "intact", seed = 1 } = options;
  const rng = mulberry32(seed);
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy > radius * radius) continue;
      let tile: TileKind = state === "ruined" ? "ash" : "grass";
      if (state === "ruined" && rng() < 0.1) tile = "rubble";
      set(tiles, x + dx, y + dy, tile);
    }
  }
}

export interface MapAudit {
  ok: boolean;
  openRatio: number;
  issues: string[];
}

/** Enforces the generation contract independently of Canvas or asset loading. */
export function auditMapGuardrails(tiles: TileKind[][], doors: StampPoint[]): MapAudit {
  const issues: string[] = [];
  let open = 0;
  let total = 0;
  for (const row of tiles) {
    for (const tile of row) {
      total += 1;
      if (stampWalkable(tile)) open += 1;
    }
  }
  const openRatio = total ? open / total : 0;
  if (openRatio < 0.35) issues.push(`Open negative space ${(openRatio * 100).toFixed(1)}% is below 35%.`);
  for (const door of doors) {
    const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let hasTwoTileApproach = false;
    for (const [dx, dy] of neighbors) {
      const first = tiles[door.y + dy]?.[door.x + dx];
      const second = tiles[door.y + dy * 2]?.[door.x + dx * 2];
      if (first && second && stampWalkable(first) && stampWalkable(second)) {
        hasTwoTileApproach = true;
      }
    }
    if (!hasTwoTileApproach) issues.push(`Door ${door.x},${door.y} has no two-tile walkable approach.`);
  }
  return { ok: issues.length === 0, openRatio, issues };
}

export function createTavernTown(seed: number, state: StampState = "intact"): { tiles: TileKind[][]; doors: StampPoint[] } {
  const width = 30;
  const height = 22;
  const tiles = Array.from({ length: height }, () => Array.from({ length: width }, () => "grass" as TileKind));
  stampClearing(tiles, { x: 15, y: 12, radius: 10, state, seed });
  // Broad two-tile road network guarantees comfortable door approaches.
  for (let y = 11; y <= 12; y += 1) for (let x = 1; x < width - 1; x += 1) set(tiles, x, y, state === "ruined" && (x + y) % 7 === 0 ? "ash" : "cobble");
  for (let x = 14; x <= 15; x += 1) for (let y = 3; y < height - 1; y += 1) set(tiles, x, y, state === "ruined" && (x + y) % 7 === 0 ? "ash" : "cobble");
  const doors = [
    stampBuilding(tiles, { x: 5, y: 4, w: 8, h: 6, state, style: "oak", seed: seed + 11 }),
    stampBuilding(tiles, { x: 18, y: 4, w: 6, h: 5, state, style: "stone", seed: seed + 23 }),
    stampBuilding(tiles, { x: 19, y: 14, w: 5, h: 4, state, style: "oak", seed: seed + 37 }),
  ];
  // Tavern yard props stay away from the road and door clearance.
  if (state === "intact") {
    set(tiles, 4, 11, "table");
    set(tiles, 4, 12, "stool");
    set(tiles, 6, 11, "barrel");
    set(tiles, 13, 10, "lamp");
    set(tiles, 16, 10, "lamp");
  } else {
    set(tiles, 5, 11, "rubble");
    set(tiles, 18, 12, "rubble");
  }
  return { tiles, doors };
}
