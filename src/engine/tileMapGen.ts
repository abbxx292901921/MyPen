import { GENERATOR_VERSION } from "./config";
import type {
  BiomeId,
  EdgeExit,
  EncounterZone,
  MapPlan,
  NpcToken,
  PoiInteraction,
  TileKind,
  TileMapData,
  TilePatch,
  WarpPoint,
} from "./types";

// Deterministic FNV-1a 32-bit hash for string seeds
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Deterministic Mulberry32 PRNG
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WALKABLE_TILES = new Set<TileKind>([
  "grass",
  "road",
  "floor",
  "door",
  "bridge",
  "dock",
  "exit",
  "shrine",
]);

export function isTileWalkable(tile: TileKind): boolean {
  return WALKABLE_TILES.has(tile);
}

export function generateTileMapFromPlan(
  plan: MapPlan,
  patches: TilePatch[] = [],
): TileMapData {
  const width = Math.max(8, Math.min(48, Math.round(plan.width)));
  const height = Math.max(8, Math.min(48, Math.round(plan.height)));
  const rng = mulberry32(plan.seed ^ (plan.generatorVersion * 31337));

  const tiles: TileKind[][] = [];
  const baseTile: TileKind =
    plan.kind === "interior" ? "floor" : "grass";

  for (let y = 0; y < height; y += 1) {
    const row: TileKind[] = [];
    for (let x = 0; x < width; x += 1) {
      row.push(baseTile);
    }
    tiles.push(row);
  }

  if (plan.kind === "interior") {
    buildInteriorLayout(tiles, width, height, plan, rng);
  } else if (plan.kind === "route") {
    buildRouteLayout(tiles, width, height, plan, rng);
  } else if (plan.kind === "pocket") {
    buildPocketLayout(tiles, width, height, plan, rng);
  } else {
    buildSettlementLayout(tiles, width, height, plan, rng);
  }

  const warps: WarpPoint[] = [];

  // Place buildings and their doors
  for (const b of plan.buildings || []) {
    const bx = clamp(b.x, 1, width - 4);
    const by = clamp(b.y, 1, height - 4);
    const bw = clamp(b.w, 3, width - bx - 1);
    const bh = clamp(b.h, 3, height - by - 1);

    for (let y = by; y < by + bh; y += 1) {
      for (let x = bx; x < bx + bw; x += 1) {
        tiles[y][x] = y < by + Math.max(1, Math.floor(bh / 2)) ? "roof" : "wall";
      }
    }

    const doorX = clamp(bx + (b.doorOffsetX ?? Math.floor(bw / 2)), bx + 1, bx + bw - 2);
    const doorY = by + bh - 1;
    tiles[doorY][doorX] = "door";

    // Guarantee road approach in front of the door
    if (doorY + 1 < height) {
      tiles[doorY + 1][doorX] = "road";
    }
    warps.push({
      x: doorX,
      y: doorY,
      targetMapId: b.targetMapId,
      targetSpawnX: 7,
      targetSpawnY: 8,
      label: `Enter ${b.name}`,
    });
  }

  // Place edge/door exits
  for (const ex of plan.exits || []) {
    const exX = clamp(ex.x, 0, width - 1);
    const exY = clamp(ex.y, 0, height - 1);
    tiles[exY][exX] = ex.side === "door" ? "door" : "exit";
    warps.push({
      x: exX,
      y: exY,
      targetMapId: ex.targetMapId,
      targetSpawnX: ex.targetSpawnX,
      targetSpawnY: ex.targetSpawnY,
      label: ex.label,
    });
    carvePath(tiles, plan.spawn.x, plan.spawn.y, exX, exY);
  }

  // Ensure every building door is connected by road to spawn
  for (const warp of warps) {
    const approachY = Math.min(height - 1, warp.y + 1);
    if (plan.kind === "settlement") {
      carvePath(tiles, plan.spawn.x, plan.spawn.y, warp.x, approachY);
    }
  }

  // Place POIs on walkable tiles (or adjacent)
  const pois: PoiInteraction[] = (plan.pois || []).map((p) => {
    const px = clamp(p.x, 1, width - 2);
    const py = clamp(p.y, 1, height - 2);
    if (!isTileWalkable(tiles[py][px])) {
      tiles[py][px] = plan.kind === "interior" ? "floor" : "road";
    }
    if (p.kind === "rest" && plan.kind !== "interior") {
      tiles[py][px] = "shrine";
    }
    carvePath(tiles, plan.spawn.x, plan.spawn.y, px, py);
    return { ...p, x: px, y: py };
  });

  // Place NPCs
  const npcs: NpcToken[] = (plan.npcs || []).map((n) => {
    const nx = clamp(n.x, 1, width - 2);
    const ny = clamp(n.y, 1, height - 2);
    if (!isTileWalkable(tiles[ny][nx])) {
      tiles[ny][nx] = plan.kind === "interior" ? "floor" : "road";
    }
    return { ...n, x: nx, y: ny };
  });

  // Ensure spawn tile is walkable
  const spawn = {
    x: clamp(plan.spawn.x, 0, width - 1),
    y: clamp(plan.spawn.y, 0, height - 1),
  };
  if (!isTileWalkable(tiles[spawn.y][spawn.x])) {
    tiles[spawn.y][spawn.x] = plan.kind === "interior" ? "floor" : "road";
  }

  // Apply deterministic patches saved by player/director
  for (const patch of patches) {
    if (
      patch.y >= 0 &&
      patch.y < height &&
      patch.x >= 0 &&
      patch.x < width
    ) {
      tiles[patch.y][patch.x] = patch.tile;
    }
  }

  const encounterZones: EncounterZone[] =
    plan.kind === "route"
      ? [
          {
            id: `${plan.id}-zone-1`,
            x: Math.floor(width * 0.35),
            y: Math.floor(height * 0.25),
            w: Math.max(3, Math.floor(width * 0.3)),
            h: Math.max(3, Math.floor(height * 0.5)),
            danger: "low",
          },
        ]
      : [];

  return {
    id: plan.id,
    name: plan.name,
    kind: plan.kind,
    biome: plan.biome,
    width,
    height,
    seed: plan.seed,
    generatorVersion: plan.generatorVersion,
    tiles,
    spawn,
    warps,
    pois,
    npcs,
    encounterZones,
  };
}

function buildInteriorLayout(
  tiles: TileKind[][],
  w: number,
  h: number,
  plan: MapPlan,
  rng: () => number,
): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        tiles[y][x] = "wall";
      }
    }
  }
  // Furniture & room-floor partitioning by biome
  if (plan.biome === "interior-tavern") {
    for (let x = 3; x <= 6 && x < w - 2; x += 1) tiles[3][x] = "counter";
    if (w > 8 && h > 6) {
      tiles[5][3] = "table";
      tiles[5][9] = "table";
      tiles[2][2] = "lamp";
      tiles[2][w - 3] = "lamp";
    }
  } else if (plan.biome === "interior-shop") {
    for (let x = 3; x < w - 3; x += 2) {
      tiles[3][x] = "counter";
    }
    tiles[2][w - 3] = "lamp";
  } else if (
    plan.biome === "interior-stone" &&
    w >= 14 &&
    h >= 12 &&
    /(vault|cistern|undercroft|dungeon|crypt)/i.test(plan.id)
  ) {
    // Dungeon / room-floor layer: split into stone chambers with arched passages & shallow drainage channels
    const midX = Math.floor(w / 2);
    const midY = Math.floor(h / 2);
    for (let y = 1; y < h - 1; y += 1) {
      if (y !== midY && y !== midY - 1 && y !== 3) {
        tiles[y][midX] = "wall";
      }
    }
    for (let x = 1; x < w - 1; x += 1) {
      if (x !== 3 && x !== w - 4 && x !== midX) {
        tiles[midY - 2][x] = "wall";
      }
    }
    // Corner lamps & drainage water trough along upper corners
    tiles[2][2] = "lamp";
    tiles[2][w - 3] = "lamp";
    tiles[h - 3][2] = "lamp";
    if (w >= 16) {
      tiles[1][midX - 2] = "water";
      tiles[1][midX + 2] = "water";
    }
  } else {
    tiles[2][2] = "lamp";
    tiles[2][w - 3] = "lamp";
    if (rng() > 0.3 && w > 8) {
      tiles[5][5] = "table";
    }
  }
}

function buildSettlementLayout(
  tiles: TileKind[][],
  w: number,
  h: number,
  plan: MapPlan,
  rng: () => number,
): void {
  // Border trees / water for harbor
  const southExit = (plan.exits || []).find(
    (ex) => ex.side === "south" || ex.y >= h - 3,
  );
  const dockCenter = southExit ? clamp(southExit.x, 2, w - 3) : 4;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (plan.biome === "harbor" && y >= h - 3) {
        const onMainDock = x >= 3 && x <= 5;
        const onSouthExitPier =
          Boolean(southExit) && Math.abs(x - dockCenter) <= 1;
        tiles[y][x] = onMainDock || onSouthExitPier ? "dock" : "water";
      } else if (y === 0 || x === 0 || x === w - 1 || y === h - 1) {
        tiles[y][x] = "tree";
      } else if (rng() < 0.08) {
        tiles[y][x] = rng() < 0.5 ? "bush" : "tree";
      }
    }
  }
  // Main plaza road
  const roadY = Math.min(h - 4, Math.max(4, plan.spawn.y));
  for (let x = 1; x < w - 1; x += 1) {
    tiles[roadY][x] = "road";
  }
  if (w > 12 && roadY > 3) {
    tiles[roadY - 1][Math.floor(w / 2)] = "lamp";
  }
}

function buildRouteLayout(
  tiles: TileKind[][],
  w: number,
  h: number,
  plan: MapPlan,
  rng: () => number,
): void {
  const horizontal = w >= h;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        tiles[y][x] = "tree";
      } else if (rng() < 0.14) {
        tiles[y][x] = rng() < 0.6 ? "tree" : "bush";
      }
    }
  }
  if (horizontal) {
    const midY = Math.floor(h / 2);
    for (let x = 0; x < w; x += 1) {
      tiles[midY][x] = "road";
      tiles[midY - 1][x] = "road";
    }
    // Stream crossing with bridge
    const streamX = Math.floor(w * 0.55);
    for (let y = 1; y < h - 1; y += 1) {
      if (y === midY || y === midY - 1) {
        tiles[y][streamX] = "bridge";
      } else {
        tiles[y][streamX] = "water";
      }
    }
  } else {
    const midX = Math.floor(w / 2);
    for (let y = 0; y < h; y += 1) {
      tiles[y][midX] = "road";
      tiles[y][midX - 1] = "road";
    }
    const streamY = Math.floor(h * 0.55);
    for (let x = 1; x < w - 1; x += 1) {
      if (x === midX || x === midX - 1) {
        tiles[streamY][x] = "bridge";
      } else {
        tiles[streamY][x] = "water";
      }
    }
  }
}

function buildPocketLayout(
  tiles: TileKind[][],
  w: number,
  h: number,
  plan: MapPlan,
  rng: () => number,
): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        tiles[y][x] = "tree";
      } else if (rng() < 0.16) {
        tiles[y][x] = rng() < 0.5 ? "bush" : "tree";
      }
    }
  }
  if (plan.biome === "river-ford") {
    const riverX = Math.floor(w * 0.62);
    for (let y = 1; y < h - 1; y += 1) {
      tiles[y][riverX] = y >= Math.floor(h / 2) - 1 && y <= Math.floor(h / 2) ? "bridge" : "water";
    }
  } else if (plan.biome === "overlook") {
    for (let x = 2; x < w - 2; x += 1) {
      tiles[2][x] = "water";
    }
  }
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  for (let y = cy - 1; y <= cy + 1; y += 1) {
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      tiles[y][x] = "grass";
    }
  }
  tiles[cy][cx] = "shrine";
}

function carvePath(
  tiles: TileKind[][],
  sx: number,
  sy: number,
  tx: number,
  ty: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const startX = clamp(sx, 0, w - 1);
  const startY = clamp(sy, 0, h - 1);
  const gx = clamp(tx, 0, w - 1);
  const gy = clamp(ty, 0, h - 1);

  const makeRoad = (cx: number, cy: number) => {
    const cur = tiles[cy][cx];
    if (
      cur === "exit" ||
      cur === "door" ||
      cur === "shrine" ||
      cur === "bridge" ||
      cur === "dock" ||
      cur === "floor"
    ) {
      return;
    }
    if (cur === "water") {
      tiles[cy][cx] = "bridge";
      return;
    }
    tiles[cy][cx] = "road";
  };

  // Dijkstra/0-1 style shortest path that avoids buildings (roof/wall/counter/table)
  // so roads route cleanly around structures rather than punching holes through roofs.
  const total = w * h;
  const dist = new Int32Array(total).fill(1_000_000);
  const prev = new Int32Array(total).fill(-1);
  const startIdx = startY * w + startX;
  const goalIdx = gy * w + gx;
  dist[startIdx] = 0;

  const queue: number[] = [startIdx];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    // Small grids (<=48x48), pop minimum-cost element
    let bestPos = 0;
    for (let i = 1; i < queue.length; i += 1) {
      if (dist[queue[i]] < dist[queue[bestPos]]) bestPos = i;
    }
    const curIdx = queue.splice(bestPos, 1)[0];
    if (curIdx === goalIdx) break;
    const cx = curIdx % w;
    const cy = Math.floor(curIdx / w);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      const tile = tiles[ny][nx];
      let stepCost = 1;
      if (nx === gx && ny === gy) {
        stepCost = 1;
      } else if (tile === "roof" || tile === "wall" || tile === "counter" || tile === "table") {
        stepCost = 500; // strongly avoid cutting through buildings or furniture
      } else if (tile === "water") {
        stepCost = 8; // prefer land/dock over water unless needed
      } else if (tile === "tree" || tile === "bush" || tile === "lamp") {
        stepCost = 3;
      } else if (tile === "road" || tile === "dock" || tile === "bridge" || tile === "floor") {
        stepCost = 1;
      } else {
        stepCost = 2;
      }
      const nextDist = dist[curIdx] + stepCost;
      if (nextDist < dist[nIdx]) {
        dist[nIdx] = nextDist;
        prev[nIdx] = curIdx;
        queue.push(nIdx);
      }
    }
  }

  if (prev[goalIdx] !== -1 || startIdx === goalIdx) {
    let trace = goalIdx;
    while (trace !== -1) {
      const rx = trace % w;
      const ry = Math.floor(trace / w);
      makeRoad(rx, ry);
      if (trace === startIdx) break;
      trace = prev[trace];
    }
    return;
  }

  // Fallback L-path if unreachable
  let x = startX;
  let y = startY;
  while (x !== gx) {
    makeRoad(x, y);
    x += x < gx ? 1 : -1;
  }
  while (y !== gy) {
    makeRoad(x, y);
    y += y < gy ? 1 : -1;
  }
  makeRoad(gx, gy);
}

// Deterministic pocket map when stepping off a route road
export interface PocketMapSeedInput {
  routeId: string;
  routeName: string;
  progress: number;
  routeSeed: number;
  biome: BiomeId;
  returnMapId: string;
}

const POCKET_ARCHETYPES: Array<{
  kind: string;
  biome: BiomeId;
  title: string;
  poiName: string;
  poiDesc: string;
}> = [
  {
    kind: "ford",
    biome: "river-ford",
    title: "Tidal Stone Ford",
    poiName: "Flat Stepping Stones",
    poiDesc: "Smooth slate slabs bridging cold brackish water, fringed with wild mint.",
  },
  {
    kind: "clearing",
    biome: "wooded-clearing",
    title: "Sheltered Alder Clearing",
    poiName: "Old Stone Hearth",
    poiDesc: "A cold ring of beach-stones beside mossy alder roots. Dry firewood sits stacked beneath bark.",
  },
  {
    kind: "overlook",
    biome: "overlook",
    title: "Fog-Rim Overlook",
    poiName: "Boundary Marker",
    poiDesc: "A weathered survey stone looking out over gray water and distant lantern-poles.",
  },
  {
    kind: "shrine",
    biome: "wooded-clearing",
    title: "Wayfarer's Reed Shrine",
    poiName: "Brass Bell Niche",
    poiDesc: "A miniature roofed niche holding tarnished sea-glass and a dry brass striker.",
  },
];

export function pocketMapKeyFor(routeId: string, progress: number, routeSeed: number): string {
  return `pocket:${routeId}:${progress}:${routeSeed}`;
}

export function generatePocketMap(input: PocketMapSeedInput): {
  key: string;
  plan: MapPlan;
  data: TileMapData;
} {
  const key = pocketMapKeyFor(input.routeId, input.progress, input.routeSeed);
  const seed = hashString(key);
  const rng = mulberry32(seed);
  const pick = POCKET_ARCHETYPES[Math.floor(rng() * POCKET_ARCHETYPES.length)];

  const plan: MapPlan = {
    id: key,
    name: `${pick.title} (off ${input.routeName}, step ${input.progress})`,
    parentId: input.returnMapId,
    atlasNodeId: null,
    kind: "pocket",
    biome: pick.biome,
    width: 14,
    height: 11,
    seed,
    generatorVersion: GENERATOR_VERSION,
    spawn: { x: 2, y: 5 },
    pois: [
      {
        id: `pocket-poi-${seed}`,
        name: pick.poiName,
        kind: "rest",
        x: 7,
        y: 5,
        description: pick.poiDesc,
      },
    ],
    exits: [
      {
        side: "west",
        x: 0,
        y: 5,
        targetMapId: input.returnMapId,
        targetSpawnX: 10,
        targetSpawnY: 7,
        label: `Return to ${input.routeName}`,
      },
    ],
  };

  return {
    key,
    plan,
    data: generateTileMapFromPlan(plan),
  };
}

// Verify BFS reachability from spawn to every warp and POI
export function verifyMapReachability(map: TileMapData): {
  ok: boolean;
  unreachableTargets: string[];
} {
  const visited = new Set<string>();
  const queue: Array<{ x: number; y: number }> = [map.spawn];
  visited.add(`${map.spawn.x},${map.spawn.y}`);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      const k = `${nx},${ny}`;
      if (visited.has(k)) continue;
      if (!isTileWalkable(map.tiles[ny][nx])) continue;
      visited.add(k);
      queue.push({ x: nx, y: ny });
    }
  }

  const unreachableTargets: string[] = [];
  for (const w of map.warps) {
    if (!visited.has(`${w.x},${w.y}`)) {
      unreachableTargets.push(`warp:${w.label}`);
    }
  }
  for (const p of map.pois) {
    if (!visited.has(`${p.x},${p.y}`)) {
      unreachableTargets.push(`poi:${p.name}`);
    }
  }

  return {
    ok: unreachableTargets.length === 0,
    unreachableTargets,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}
