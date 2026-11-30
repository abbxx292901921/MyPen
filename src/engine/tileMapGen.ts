import { GENERATOR_VERSION } from "./config";
import { CHUNK_BIOME_REGISTRY } from "./chunkGen";
import {
  applyInteriorTemplate,
  buildingStyleForTheme,
  defaultWindowColumns,
  pickInteriorTemplateKind,
  themeForBiome,
} from "./prefabs";
import type {
  AmbientCritter,
  BiomeId,
  BuildingStyle,
  EncounterZone,
  MapPlan,
  NpcToken,
  PoiInteraction,
  TileKind,
  TileMapData,
  TilePatch,
  WarpPoint,
  WorldBiomeTheme,
} from "./types";

const PATH_WIDTH = 3;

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
  "path",
  "farmland",
  "sand",
  "flower",
  "crop",
  "rug",
  "floor",
  "door",
  "bridge",
  "dock",
  "exit",
  "shrine",
  "stair_up",
  "stair_down",
  "ladder_up",
  "ladder_down",
  "cave_floor",
  "trap_spikes",
  "trap_darts",
  "collapse",
]);

const ELEVATION_PORTAL_TILES = new Set<TileKind>([
  "stair_up",
  "stair_down",
  "ladder_up",
  "ladder_down",
  "door",
  "exit",
]);

export function isTileWalkable(tile: TileKind): boolean {
  return WALKABLE_TILES.has(tile);
}

export function canStepElevation(
  map: Pick<TileMapData, "tiles" | "elevationGrid" | "width" | "height">,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): boolean {
  if (toX < 0 || toY < 0 || toX >= map.width || toY >= map.height) return false;
  if (!isTileWalkable(map.tiles[toY][toX])) return false;
  if (!map.elevationGrid) return true;
  const eFrom = map.elevationGrid[fromY]?.[fromX] ?? 0;
  const eTo = map.elevationGrid[toY]?.[toX] ?? 0;
  if (eFrom === eTo) return true;
  if (Math.abs(eFrom - eTo) > 1) return false;
  return (
    ELEVATION_PORTAL_TILES.has(map.tiles[fromY][fromX]) ||
    ELEVATION_PORTAL_TILES.has(map.tiles[toY][toX])
  );
}

export function findNearestWalkableTile(
  map: Pick<TileMapData, "tiles" | "elevationGrid" | "width" | "height" | "spawn">,
  pos: { x: number; y: number },
): { x: number; y: number } {
  const w = map.width;
  const h = map.height;
  if (w <= 0 || h <= 0) return { x: 0, y: 0 };

  const px = Math.max(0, Math.min(w - 1, Math.round(pos.x)));
  const py = Math.max(0, Math.min(h - 1, Math.round(pos.y)));

  const total = w * h;
  const sx = Math.max(0, Math.min(w - 1, Math.round(map.spawn.x)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(map.spawn.y)));
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  if (isTileWalkable(map.tiles[sy]?.[sx])) {
    const startIdx = sy * w + sx;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      if (cx + 1 < w) {
        const n = cur + 1;
        if (!visited[n] && canStepElevation(map, cx, cy, cx + 1, cy)) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cx - 1 >= 0) {
        const n = cur - 1;
        if (!visited[n] && canStepElevation(map, cx, cy, cx - 1, cy)) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cy + 1 < h) {
        const n = cur + w;
        if (!visited[n] && canStepElevation(map, cx, cy, cx, cy + 1)) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cy - 1 >= 0) {
        const n = cur - w;
        if (!visited[n] && canStepElevation(map, cx, cy, cx, cy - 1)) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }
  }

  if (visited[py * w + px] === 1 && isTileWalkable(map.tiles[py]?.[px])) {
    return { x: px, y: py };
  }

  // Find closest reachable walkable tile to requested (px, py)
  let bestX = -1;
  let bestY = -1;
  let bestDist = Infinity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (visited[y * w + x] !== 1 || !isTileWalkable(map.tiles[y][x])) continue;
      const d = Math.abs(x - px) + Math.abs(y - py);
      if (d < bestDist) {
        bestDist = d;
        bestX = x;
        bestY = y;
      }
    }
  }
  if (bestX !== -1) return { x: bestX, y: bestY };

  // Fallback if spawn itself was somehow isolated/unwalkable: nearest walkable tile
  if (isTileWalkable(map.tiles[py]?.[px])) {
    return { x: px, y: py };
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!isTileWalkable(map.tiles[y][x])) continue;
      const d = Math.abs(x - px) + Math.abs(y - py);
      if (d < bestDist) {
        bestDist = d;
        bestX = x;
        bestY = y;
      }
    }
  }
  return bestX !== -1 ? { x: bestX, y: bestY } : { x: sx, y: sy };
}

export function generateTileMapFromPlan(
  plan: MapPlan,
  patches: TilePatch[] = [],
): TileMapData {
  // Compact Chunked Architecture: routes capped strictly at <= 200 on longest axis
  const maxDim = plan.kind === "route" ? 200 : 48;
  const width = Math.max(8, Math.min(maxDim, Math.round(plan.width)));
  const height = Math.max(8, Math.min(maxDim, Math.round(plan.height)));
  const rng = mulberry32(plan.seed ^ (plan.generatorVersion * 31337));
  const biomeTheme: WorldBiomeTheme = plan.biomeTheme || themeForBiome(plan.biome);

  const tiles: TileKind[][] = [];
  const elevationGrid: number[][] = [];
  const buildingStyleGrid: (BuildingStyle | null)[][] = [];
  const windowMask: boolean[][] = [];
  const baseTile: TileKind =
    plan.kind === "interior"
      ? plan.biome === "cave" || plan.biome === "dungeon"
        ? "cave_floor"
        : "floor"
      : "grass";

  for (let y = 0; y < height; y += 1) {
    const row: TileKind[] = [];
    const eRow: number[] = [];
    const bRow: (BuildingStyle | null)[] = [];
    const wRow: boolean[] = [];
    for (let x = 0; x < width; x += 1) {
      row.push(baseTile);
      eRow.push(0);
      bRow.push(null);
      wRow.push(false);
    }
    tiles.push(row);
    elevationGrid.push(eRow);
    buildingStyleGrid.push(bRow);
    windowMask.push(wRow);
  }

  const generatedRoutePois: PoiInteraction[] = [];
  if (plan.kind === "interior") {
    const template =
      plan.interiorTemplate ||
      pickInteriorTemplateKind(plan.biome, `${plan.id} ${plan.name}`, plan.seed);
    if (template === "cave_greybox" || template === "dungeon_greybox") {
      buildGreyboxInteriorLayout(tiles, elevationGrid, width, height, plan, template, rng);
    } else {
      applyInteriorTemplate(tiles, windowMask, width, height, template, plan.seed, rng);
    }
  } else if (plan.kind === "route") {
    if (plan.chunk) {
      buildChunkRouteLayout(tiles, elevationGrid, width, height, plan, biomeTheme, rng, generatedRoutePois);
    } else {
      buildLegacyRouteLayout(tiles, elevationGrid, width, height, plan, biomeTheme, rng);
    }
  } else if (plan.kind === "pocket") {
    buildPocketLayout(tiles, elevationGrid, width, height, plan, rng);
  } else {
    buildSettlementLayout(tiles, elevationGrid, width, height, plan, biomeTheme, rng);
  }

  const warps: WarpPoint[] = [];

  // Place buildings and their doors (with complete 3x3 roof rows + exterior windowColumns)
  (plan.buildings || []).forEach((b, bIdx) => {
    const bx = clamp(b.x, 1, width - 4);
    const by = clamp(b.y, 1, height - 4);
    const bw = clamp(b.w, 3, width - bx - 1);
    const bh = clamp(b.h, 3, height - by - 1);
    const roofRows = bh <= 3 ? 1 : Math.max(2, Math.ceil(bh / 2));
    const bStyle: BuildingStyle =
      b.style || plan.buildingStyle || buildingStyleForTheme(biomeTheme, bIdx);
    const doorOff = clamp(b.doorOffsetX ?? Math.floor(bw / 2), 1, bw - 2);
    const winCols = new Set(defaultWindowColumns(bw, doorOff, b.windowColumns));

    for (let y = by; y < by + bh; y += 1) {
      for (let x = bx; x < bx + bw; x += 1) {
        const isRoof = y < by + roofRows;
        tiles[y][x] = isRoof ? "roof" : "wall";
        buildingStyleGrid[y][x] = bStyle;
        if (b.elevation && b.elevation > 0) {
          elevationGrid[y][x] = b.elevation;
        }
        const localX = x - bx;
        if (!isRoof && y === by + bh - 1 && winCols.has(localX)) {
          windowMask[y][x] = true;
        } else if (!isRoof && bh >= 5 && y === by + bh - 2 && winCols.has(localX)) {
          windowMask[y][x] = true;
        }
      }
    }

    const doorX = clamp(bx + doorOff, bx + 1, bx + bw - 2);
    const doorY = by + bh - 1;
    tiles[doorY][doorX] = "door";
    windowMask[doorY][doorX] = false;

    // Guarantee road approach in front of the door + Cute Fantasy door framing
    if (doorY + 1 < height) {
      stampDoorApron(tiles, elevationGrid, doorX, doorY);
      // Frame outside the building footprint only on open grass (preserves carve-guard-test)
      if (width >= 20 && height >= 16) {
        if (doorX - 1 >= 1 && tiles[doorY + 1][doorX - 1] === "grass") {
          tiles[doorY + 1][doorX - 1] = bIdx % 2 === 0 ? "lamp" : "flower";
        }
        if (doorX + 1 < width - 1 && tiles[doorY + 1][doorX + 1] === "grass") {
          tiles[doorY + 1][doorX + 1] = "flower";
        }
      }
    }

    warps.push({
      x: doorX,
      y: doorY,
      targetMapId: b.targetMapId,
      targetSpawnX: 7,
      targetSpawnY: 8,
      label: `Enter ${b.name}`,
      portalKind: "door",
      gateStatus: "open",
    });
  });

  const isLargeRoute = plan.kind === "route" && (Boolean(plan.chunk) || width * height > 4096);

  // Place edge / door / stair / ladder exits
  for (const ex of plan.exits || []) {
    const exX = clamp(ex.x, 0, width - 1);
    const exY = clamp(ex.y, 0, height - 1);
    if (
      ex.portalKind === "stair_up" ||
      ex.portalKind === "stair_down" ||
      ex.portalKind === "ladder_up" ||
      ex.portalKind === "ladder_down"
    ) {
      tiles[exY][exX] = ex.portalKind;
    } else {
      tiles[exY][exX] = ex.side === "door" ? "door" : "exit";
    }
    windowMask[exY][exX] = false;

    warps.push({
      x: exX,
      y: exY,
      targetMapId: ex.targetMapId,
      targetSpawnX: ex.targetSpawnX,
      targetSpawnY: ex.targetSpawnY,
      label: ex.label,
      portalKind: ex.portalKind || (ex.side === "door" ? "door" : "exit"),
      gateStatus: ex.gateStatus || "open",
      blockReason: ex.blockReason,
    });

    if (plan.kind === "settlement") {
      connectWidePath(tiles, elevationGrid, plan, plan.spawn, { x: exX, y: exY });
    } else if (isLargeRoute) {
      connectPointToRouteSpine(tiles, elevationGrid, exX, exY, PATH_WIDTH);
    } else {
      carvePath(
        tiles,
        elevationGrid,
        plan.spawn.x,
        plan.spawn.y,
        exX,
        exY,
        plan.biome === "cave" || plan.biome === "dungeon" ? "cave_floor" : "road",
      );
    }
  }

  // Ensure every building door is connected by road to spawn
  for (const warp of warps) {
    const approachY = Math.min(height - 1, warp.y + 1);
    if (plan.kind === "settlement") {
      connectWidePath(tiles, elevationGrid, plan, plan.spawn, {
        x: warp.x,
        y: approachY,
      });
    }
  }

  // Place POIs on walkable tiles (or adjacent)
  const pois: PoiInteraction[] = [...(plan.pois || []), ...generatedRoutePois].map((p) => {
    const px = clamp(p.x, 1, width - 2);
    const py = clamp(p.y, 1, height - 2);
    if (!isTileWalkable(tiles[py][px])) {
      tiles[py][px] =
        plan.kind === "interior"
          ? plan.biome === "cave" || plan.biome === "dungeon"
            ? "cave_floor"
            : "floor"
          : "road";
    }
    if (p.kind === "rest" && plan.kind !== "interior") {
      tiles[py][px] = "shrine";
    }
    if (plan.kind === "settlement") {
      connectWidePath(tiles, elevationGrid, plan, plan.spawn, { x: px, y: py });
    } else if (isLargeRoute) {
      connectPointToRouteSpine(tiles, elevationGrid, px, py, PATH_WIDTH);
    } else {
      carvePath(
        tiles,
        elevationGrid,
        plan.spawn.x,
        plan.spawn.y,
        px,
        py,
        plan.biome === "cave" || plan.biome === "dungeon" ? "cave_floor" : "road",
      );
    }
    return { ...p, x: px, y: py };
  });

  // Place NPCs
  const npcs: NpcToken[] = (plan.npcs || []).map((n) => {
    const nx = clamp(n.x, 1, width - 2);
    const ny = clamp(n.y, 1, height - 2);
    if (!isTileWalkable(tiles[ny][nx])) {
      tiles[ny][nx] =
        plan.kind === "interior"
          ? plan.biome === "cave" || plan.biome === "dungeon"
            ? "cave_floor"
            : "floor"
          : "road";
    }
    if (plan.kind === "route" && (plan.chunk || width * height > 4096)) {
      connectPointToRouteSpine(tiles, elevationGrid, nx, ny, PATH_WIDTH);
    }
    return { ...n, x: nx, y: ny };
  });

  // Ensure spawn tile is walkable and matched to local elevation
  const spawn = {
    x: clamp(plan.spawn.x, 0, width - 1),
    y: clamp(plan.spawn.y, 0, height - 1),
  };
  if (!isTileWalkable(tiles[spawn.y][spawn.x])) {
    tiles[spawn.y][spawn.x] =
      plan.kind === "interior"
        ? plan.biome === "cave" || plan.biome === "dungeon"
          ? "cave_floor"
          : "floor"
        : "road";
  }

  // Guarantee clear N-S ramp up onto highland-cliff town upper terrace before cliff rims are painted
  if (plan.kind === "settlement" && biomeTheme === "highland-cliff" && width >= 24 && height >= 18) {
    const roadY = Math.min(height - 4, Math.max(4, plan.spawn.y));
    const midX = Math.floor(width / 2);
    let rampX = -1;
    for (let d = 0; d <= Math.floor(width / 2) - 2 && rampX === -1; d += 1) {
      for (const candidate of d === 0 ? [midX] : [midX - d, midX + d]) {
        if (candidate < 2 || candidate >= width - 2) continue;
        let blocked = false;
        for (let y = 2; y <= roadY; y += 1) {
          const t = tiles[y][candidate];
          if (t === "wall" || t === "roof" || t === "door" || t === "fence" || t === "water") {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          rampX = candidate;
          break;
        }
      }
    }
    if (rampX !== -1) {
      for (let y = 2; y <= roadY; y += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const x = rampX + dx;
          if (x < 1 || x >= width - 1) continue;
          const cur = tiles[y][x];
          if (cur !== "exit" && cur !== "door" && cur !== "shrine") {
            tiles[y][x] = cur === "water" ? "bridge" : "road";
            elevationGrid[y][x] = 0;
          }
        }
      }
    }
  }

  if (plan.kind === "settlement") {
    nestleRouteTrees(tiles, plan);
  }

  // Paint cliff edge rims on elevated tiles overlooking lower elevation
  if (plan.kind !== "interior") {
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        if (elevationGrid[y][x] > elevationGrid[y + 1][x]) {
          const cur = tiles[y][x];
          if (cur === "road" || cur === "path" || cur === "bridge") {
            tiles[y][x] = "stair_down";
          } else if (
            cur === "grass" ||
            cur === "sand" ||
            cur === "bush" ||
            cur === "rock"
          ) {
            tiles[y][x] = "cliff";
          }
        }
      }
    }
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

  // Final path sanitation for chunked routes: one-tile islands disappear and
  // one-wide spurs gain a 2x2 minimum. Legacy generators keep their old behavior.
  if (plan.chunk?.template) normalizeChunkRoutePaths(tiles, elevationGrid);

  // Generate animated ambient critters (farm animals in towns, slimes/skeletons on routes/crypts)
  const critters: AmbientCritter[] = plan.critters
    ? [...plan.critters]
    : generateAmbientCritters(tiles, plan, biomeTheme, width, height, rng);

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
    biomeTheme,
    buildingStyle: plan.buildingStyle,
    width,
    height,
    seed: plan.seed,
    generatorVersion: plan.generatorVersion,
    tiles,
    elevationGrid,
    buildingStyleGrid,
    windowMask,
    spawn,
    warps,
    pois,
    npcs,
    critters,
    encounterZones,
    chunk: plan.chunk,
    hazards: plan.hazards?.map((hazard) => ({ ...hazard })),
  };
}

function generateAmbientCritters(
  tiles: TileKind[][],
  plan: MapPlan,
  theme: WorldBiomeTheme,
  w: number,
  h: number,
  rng: () => number,
): AmbientCritter[] {
  const out: AmbientCritter[] = [];
  if (plan.kind === "settlement" && w >= 22 && h >= 16) {
    const farmCandidates: Array<{ x: number; y: number }> = [];
    for (let y = 2; y < h - 3; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        if (tiles[y][x] === "farmland" || (tiles[y][x] === "grass" && x > w - 8 && y > 3 && y < h - 5)) {
          farmCandidates.push({ x, y });
        }
      }
    }
    const kinds: Array<AmbientCritter["kind"]> =
      theme === "desert-badlands" ? ["sheep"] : ["cow", "sheep", "pig"];
    for (let i = 0; i < Math.min(3, farmCandidates.length); i += 1) {
      const idx = Math.floor((i + 0.5) * (farmCandidates.length / 3));
      const pt = farmCandidates[idx];
      if (!pt) continue;
      out.push({
        id: `${plan.id}-critter-${i}`,
        kind: kinds[(plan.seed + i) % kinds.length],
        x: pt.x,
        y: pt.y,
        patrolRadius: 2,
        hostile: false,
      });
    }
  } else if (plan.kind === "route") {
    for (let i = 0; i < 4; i += 1) {
      const cx = clamp(Math.floor(w * (0.2 + i * 0.2)), 4, w - 5);
      const cy = clamp(Math.floor(h * (0.28 + (rng() - 0.5) * 0.35)), 4, h - 5);
      if (isTileWalkable(tiles[cy][cx])) {
        out.push({
          id: `${plan.id}-wild-${i}`,
          kind: plan.biome === "overlook" || i % 3 === 2 ? "skeleton" : "slime",
          x: cx,
          y: cy,
          patrolRadius: 3,
          hostile: true,
        });
      }
    }
  } else if (plan.kind === "interior" && /crypt|vault|cistern/i.test(plan.id)) {
    out.push({
      id: `${plan.id}-skel-0`,
      kind: "skeleton",
      x: clamp(Math.floor(w * 0.72), 2, w - 3),
      y: clamp(Math.floor(h * 0.45), 2, h - 3),
      patrolRadius: 2,
      hostile: true,
    });
  }
  return out;
}

function buildSettlementLayout(
  tiles: TileKind[][],
  elevationGrid: number[][],
  w: number,
  h: number,
  plan: MapPlan,
  theme: WorldBiomeTheme,
  rng: () => number,
): void {
  const southExit = (plan.exits || []).find(
    (ex) => ex.side === "south" || ex.y >= h - 3,
  );
  const dockCenter = southExit ? clamp(southExit.x, 2, w - 3) : 4;
  const isLargeTown = w >= 24 && h >= 18;
  const streamCenter = clamp(Math.floor(w / 2) + ((plan.seed % 3) - 1), 3, w - 4);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const riverlandStream =
        plan.biome === "harbor" && theme === "riverland" && Math.abs(x - streamCenter) <= 1;
      const riverlandBank =
        plan.biome === "harbor" && theme === "riverland" && Math.abs(x - streamCenter) === 2;
      const harborRiver = plan.biome === "harbor" && theme !== "riverland" && y >= h - 3;
      if (riverlandStream || harborRiver) {
        const onSouthExitPier =
          Boolean(southExit) && Math.abs(x - dockCenter) <= 1 && y >= h - 4;
        tiles[y][x] = onSouthExitPier ? "dock" : "water";
      } else if (riverlandBank) {
        tiles[y][x] = "sand";
      } else if (y === 0 || x === 0 || x === w - 1 || y === h - 1) {
        tiles[y][x] = "tree";
      } else if (
        isLargeTown &&
        (y === 1 || x === 1 || x === w - 2) &&
        rng() < 0.72
      ) {
        // Thick natural forest perimeter around towns
        tiles[y][x] = rng() < 0.45 ? "tree_small" : "tree";
      } else if (theme === "desert-badlands" && rng() < 0.35) {
        tiles[y][x] = rng() < 0.08 ? "rock" : "sand";
      } else if (rng() < 0.075) {
        const roll = rng();
        tiles[y][x] =
          roll < 0.35 ? "flower" : roll < 0.65 ? "bush" : roll < 0.85 ? "tree_small" : "tree";
      }
    }
  }

  // Highland town upper north terrace (tier-1 plateau)
  if (theme === "highland-cliff" && isLargeTown) {
    for (let y = 1; y <= 5; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        elevationGrid[y][x] = 1;
      }
    }
  }

  // Main town avenue / plaza: three wide with a deliberate civic clearing.
  const roadY = Math.min(h - 4, Math.max(4, plan.spawn.y));
  stampRoadSegment(
    tiles,
    elevationGrid,
    { x: 1, y: roadY },
    { x: w - 2, y: roadY },
    PATH_WIDTH,
  );
  stampTownClearing(tiles, elevationGrid, Math.floor(w / 2), roadY + 1, 2);

  if (w > 12 && roadY > 3) {
    tiles[roadY - 1][Math.floor(w / 2)] = "lamp";
  }

  // Fenced farmland pasture pocket on larger towns (avoiding buildings/exits)
  if (isLargeTown && (theme === "forested-town" || theme === "farmland-hamlet" || theme === "riverland")) {
    const fx0 = w - 8;
    const fy0 = Math.max(3, h - 9);
    const fx1 = w - 3;
    const fy1 = h - 5;
    const blockedByBuilding = (plan.buildings || []).some(
      (b) => b.x < fx1 + 2 && b.x + b.w + 1 > fx0 && b.y < fy1 + 2 && b.y + b.h + 1 > fy0,
    );
    if (!blockedByBuilding && fy1 > fy0 + 2) {
      for (let y = fy0; y <= fy1; y += 1) {
        for (let x = fx0; x <= fx1; x += 1) {
          const onBorder = x === fx0 || x === fx1 || y === fy0 || y === fy1;
          if (onBorder) {
            if (!(x === fx0 && y === fy0 + 1)) {
              tiles[y][x] = "fence";
            }
          } else {
            tiles[y][x] = (x + y) % 2 === 0 ? "crop" : "farmland";
          }
        }
      }
    }
  }
}

function stampBrush(
  tiles: TileKind[][],
  cx: number,
  cy: number,
  radius: number,
  kind: TileKind,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const r2 = radius * radius;
  const minY = Math.max(1, cy - radius);
  const maxY = Math.min(h - 2, cy + radius);
  const minX = Math.max(1, cx - radius);
  const maxX = Math.min(w - 2, cx + radius);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        const cur = tiles[y][x];
        if (cur !== "exit" && cur !== "door" && cur !== "shrine") {
          tiles[y][x] = kind;
        }
      }
    }
  }
}

function drawSplineRoad(
  tiles: TileKind[][],
  pts: Array<{ x: number; y: number }>,
  halfWidth: number,
): void {
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(8, Math.ceil(segLen * 1.5));
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = Math.round(
        0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      );
      const y = Math.round(
        0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      );
      stampBrush(tiles, x, y, halfWidth, "road");
    }
  }
}

function connectWidePath(
  tiles: TileKind[][],
  elevationGrid: number[][],
  plan: MapPlan,
  start: { x: number; y: number },
  end: { x: number; y: number },
): void {
  const points = findTravelerRoute(tiles, elevationGrid, start, end, plan) || [start, end];
  stampRoadPolyline(tiles, elevationGrid, points, PATH_WIDTH);
  roundRoadCorners(tiles, elevationGrid, points);
}

function stampDoorApron(
  tiles: TileKind[][],
  elevationGrid: number[][],
  doorX: number,
  doorY: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = doorY + 1; y <= Math.min(h - 2, doorY + 2); y += 1) {
    for (let x = Math.max(1, doorX - 1); x <= Math.min(w - 2, doorX + 1); x += 1) {
      const cur = tiles[y][x];
      if (cur === "wall" || cur === "roof" || cur === "door") continue;
      tiles[y][x] = cur === "water" ? "bridge" : "road";
      elevationGrid[y][x] = 0;
    }
  }
}

function stampTownClearing(
  tiles: TileKind[][],
  elevationGrid: number[][],
  cx: number,
  cy: number,
  radius: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = Math.max(1, cy - radius); y <= Math.min(h - 2, cy + radius); y += 1) {
    for (let x = Math.max(1, cx - radius); x <= Math.min(w - 2, cx + radius); x += 1) {
      const cur = tiles[y][x];
      if (cur === "wall" || cur === "roof" || cur === "door" || cur === "water") continue;
      if (cur !== "road" && cur !== "bridge") tiles[y][x] = "road";
      elevationGrid[y][x] = 0;
    }
  }
}

function routeGatePoint(
  plan: MapPlan,
  index: number,
  w: number,
  h: number,
): { x: number; y: number } {
  const exit = plan.exits?.[index];
  if (exit) {
    return {
      x: clamp(exit.x, 0, w - 1),
      y: clamp(exit.y, 0, h - 1),
    };
  }
  const horizontal = w >= h;
  return index === 0
    ? { x: horizontal ? 0 : Math.floor(w / 2), y: horizontal ? Math.floor(h / 2) : 0 }
    : { x: horizontal ? w - 1 : Math.floor(w / 2), y: horizontal ? Math.floor(h / 2) : h - 1 };
}

function stampRoadSegment(
  tiles: TileKind[][],
  elevationGrid: number[][],
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const horizontal = a.y === b.y;
  const vertical = a.x === b.x;
  if (!horizontal && !vertical) {
    const elbow = { x: b.x, y: a.y };
    stampRoadSegment(tiles, elevationGrid, a, elbow, width);
    stampRoadSegment(tiles, elevationGrid, elbow, b, width);
    return;
  }
  const minX = clamp(Math.min(a.x, b.x), 0, w - 1);
  const maxX = clamp(Math.max(a.x, b.x), 0, w - 1);
  const minY = clamp(Math.min(a.y, b.y), 0, h - 1);
  const maxY = clamp(Math.max(a.y, b.y), 0, h - 1);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      for (let brush = 0; brush < width; brush += 1) {
        const px = clamp(x + (vertical ? brush : 0), 0, w - 1);
        const py = clamp(y + (horizontal ? brush : 0), 0, h - 1);
        const cur = tiles[py][px];
        if (
          cur === "door" ||
          cur === "exit" ||
          cur === "shrine" ||
          cur === "wall" ||
          cur === "roof" ||
          cur === "counter" ||
          cur === "table" ||
          cur === "shelf" ||
          cur === "hearth" ||
          cur === "bed" ||
          cur === "stool"
        )
          continue;
        tiles[py][px] = cur === "water" ? "bridge" : "road";
        elevationGrid[py][px] = 0;
      }
    }
  }
}

function stampRoadPolyline(
  tiles: TileKind[][],
  elevationGrid: number[][],
  points: Array<{ x: number; y: number }>,
  width: number,
): void {
  for (let i = 0; i < points.length - 1; i += 1) {
    stampRoadSegment(tiles, elevationGrid, points[i], points[i + 1], width);
  }
}

function orthogonalRoutePoints(
  start: { x: number; y: number },
  end: { x: number; y: number },
  template: NonNullable<MapPlan["chunk"]>["template"],
  w: number,
  h: number,
  rng: () => number,
): Array<{ x: number; y: number }> {
  const horizontal = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
  const turns = template === "straight" ? 1 : template === "elbow" || template === "waterside" ? 3 : 5;
  const points: Array<{ x: number; y: number }> = [start];
  const count = Math.max(1, Math.floor(turns / 2));
  let previous = start;
  for (let i = 1; i <= count; i += 1) {
    const t = i / (count + 1);
    const sign = i % 2 === 1 ? 1 : -1;
    if (horizontal) {
      const x = clamp(Math.round(start.x + (end.x - start.x) * t), 3, w - 4);
      const amplitude = template === "straight" ? 0 : Math.max(3, Math.floor(h * (template === "zigzag" || template === "highland_pass" ? 0.26 : 0.18)));
      const y = clamp(Math.round(start.y + (end.y - start.y) * t + sign * amplitude * (0.55 + rng() * 0.45)), 4, h - 5);
      points.push({ x, y: previous.y }, { x, y });
    } else {
      const y = clamp(Math.round(start.y + (end.y - start.y) * t), 3, h - 4);
      const amplitude = template === "straight" ? 0 : Math.max(3, Math.floor(w * (template === "zigzag" || template === "highland_pass" ? 0.26 : 0.18)));
      const x = clamp(Math.round(start.x + (end.x - start.x) * t + sign * amplitude * (0.55 + rng() * 0.45)), 4, w - 5);
      points.push({ x: previous.x, y }, { x, y });
    }
    previous = points[points.length - 1];
  }
  const last = points[points.length - 1];
  if (horizontal) points.push({ x: end.x, y: last.y });
  else points.push({ x: last.x, y: end.y });
  points.push(end);
  return points.filter((point, index) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
}

function paintChunkMountains(
  tiles: TileKind[][],
  elevationGrid: number[][],
  plan: MapPlan,
  influence: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const phase = (plan.seed % 997) * 0.013;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const broad =
        Math.sin(x * 0.055 + phase) * 0.72 +
        Math.cos(y * 0.073 - phase * 0.7) * 0.58 +
        Math.sin((x + y) * 0.027 + phase * 1.3) * 0.42;
      const height = clamp(Math.floor((broad + 1.25) * influence * 1.45), 0, 3);
      elevationGrid[y][x] = height;
      if (height >= 2) {
        const roll = hashString(`${plan.id}:rock:${x}:${y}`) % 10;
        if (roll < 3) tiles[y][x] = "rock";
      }
    }
  }
}

function stampWaterSegment(
  tiles: TileKind[][],
  elevationGrid: number[][],
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const horizontal = a.y === b.y;
  const minX = clamp(Math.min(a.x, b.x), 0, w - 1);
  const maxX = clamp(Math.max(a.x, b.x), 0, w - 1);
  const minY = clamp(Math.min(a.y, b.y), 0, h - 1);
  const maxY = clamp(Math.max(a.y, b.y), 0, h - 1);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      for (let brush = 0; brush < width; brush += 1) {
        const px = clamp(x + (!horizontal ? brush : 0), 0, w - 1);
        const py = clamp(y + (horizontal ? brush : 0), 0, h - 1);
        const cur = tiles[py][px];
        if (cur === "door" || cur === "exit" || cur === "shrine") continue;
        tiles[py][px] = cur === "road" || cur === "path" || cur === "bridge" ? "bridge" : "water";
        elevationGrid[py][px] = 0;
      }
    }
  }
}

function paintChunkWater(
  tiles: TileKind[][],
  elevationGrid: number[][],
  plan: MapPlan,
  horizontalRoad: boolean,
  rng: () => number,
): void {
  const feature = plan.chunk?.waterFeature || "none";
  if (feature === "none") return;
  const h = tiles.length;
  const w = tiles[0].length;

  if (feature === "pond" || feature === "lake" || feature === "coast") {
    const rx = feature === "pond" ? clamp(Math.floor(w * 0.07), 4, 8) : clamp(Math.floor(w * 0.12), 8, 17);
    const ry = feature === "pond" ? clamp(Math.floor(h * 0.1), 3, 6) : clamp(Math.floor(h * 0.18), 6, 13);
    const cx = clamp(Math.floor(w * (0.35 + rng() * 0.3)), rx + 2, w - rx - 3);
    const cy = clamp(Math.floor(h * (rng() < 0.5 ? 0.22 : 0.78)), ry + 2, h - ry - 3);
    for (let y = Math.max(1, cy - ry - 1); y <= Math.min(h - 2, cy + ry + 1); y += 1) {
      for (let x = Math.max(1, cx - rx - 1); x <= Math.min(w - 2, cx + rx + 1); x += 1) {
        const jitter = ((hashString(`${plan.id}:shore:${x}:${y}`) % 100) / 100 - 0.5) * 0.16;
        const d = ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry);
        if (d > 1 + jitter) continue;
        const cur = tiles[y][x];
        // Roads skim a lake shore; only rivers and brooks receive bridges.
        if (cur === "road" || cur === "path" || cur === "exit" || cur === "door" || cur === "shrine") continue;
        tiles[y][x] = "water";
        elevationGrid[y][x] = 0;
      }
    }
    return;
  }

  const width = feature === "river" ? 3 : 2;
  const base = horizontalRoad ? Math.floor(w * (0.42 + rng() * 0.2)) : Math.floor(h * (0.42 + rng() * 0.2));
  const span = horizontalRoad ? h : w;
  const points: Array<{ x: number; y: number }> = [];
  let offset = 0;
  for (let step = 0; step <= span; step += 12) {
    if (step > 0 && rng() < 0.78) offset += rng() < 0.5 ? -2 : 2;
    offset = clamp(offset, -6, 6);
    points.push(horizontalRoad ? { x: clamp(base + offset, 2, w - 4), y: clamp(step, 0, h - 1) } : { x: clamp(step, 0, w - 1), y: clamp(base + offset, 2, h - 4) });
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const elbow = horizontalRoad ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    stampWaterSegment(tiles, elevationGrid, a, elbow, width);
    stampWaterSegment(tiles, elevationGrid, elbow, b, width);
  }
}

const NORMALIZED_PATH_TILES = new Set<TileKind>(["road", "path", "bridge"]);

function isPathLike(tile: TileKind | undefined): boolean {
  return Boolean(tile && NORMALIZED_PATH_TILES.has(tile));
}

function normalizeChunkRoutePaths(
  tiles: TileKind[][],
  elevationGrid: number[][],
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const idx = (x: number, y: number) => y * w + x;
  const visited = new Set<number>();
  // Decks end at the shoreline; their dry-land approaches become ordinary road.
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (tiles[y][x] !== "bridge") continue;
      const touchesWater =
        tiles[y - 1]?.[x] === "water" ||
        tiles[y + 1]?.[x] === "water" ||
        tiles[y][x - 1] === "water" ||
        tiles[y][x + 1] === "water";
      if (!touchesWater) tiles[y][x] = "road";
    }
  }

  const safeToWiden = new Set<TileKind>([
    "grass",
    "flower",
    "bush",
    "tree",
    "tree_small",
    "rock",
    "rubble",
  ]);

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!isPathLike(tiles[y][x]) || visited.has(idx(x, y))) continue;
      const component: Array<{ x: number; y: number }> = [];
      const queue: Array<{ x: number; y: number }> = [{ x, y }];
      visited.add(idx(x, y));
      while (queue.length > 0) {
        const cur = queue.shift()!;
        component.push(cur);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (!isPathLike(tiles[ny][nx]) || visited.has(idx(nx, ny))) continue;
          visited.add(idx(nx, ny));
          queue.push({ x: nx, y: ny });
        }
      }

      const minX = Math.min(...component.map((point) => point.x));
      const maxX = Math.max(...component.map((point) => point.x));
      const minY = Math.min(...component.map((point) => point.y));
      const maxY = Math.max(...component.map((point) => point.y));
      if (component.length === 1) {
        const only = component[0];
        if (tiles[only.y][only.x] !== "bridge") tiles[only.y][only.x] = "grass";
        elevationGrid[only.y][only.x] = 0;
        continue;
      }

      if (maxX - minX < 1) {
        for (const point of component) {
          if (point.x <= 1 || point.x >= w - 2) continue;
          for (const side of [point.x - 1, point.x + 1]) {
            if (safeToWiden.has(tiles[point.y][side])) {
              tiles[point.y][side] = "road";
              elevationGrid[point.y][side] = 0;
            }
          }
        }
      }
      if (maxY - minY < 1) {
        for (const point of component) {
          if (point.y <= 1 || point.y >= h - 2) continue;
          for (const side of [point.y - 1, point.y + 1]) {
            if (safeToWiden.has(tiles[side][point.x])) {
              tiles[side][point.x] = "road";
              elevationGrid[side][point.x] = 0;
            }
          }
        }
      }
    }
  }
}

function findTravelerRoute(
  tiles: TileKind[][],
  elevationGrid: number[][],
  start: { x: number; y: number },
  end: { x: number; y: number },
  plan: MapPlan,
): Array<{ x: number; y: number }> | null {
  const h = tiles.length;
  const w = tiles[0].length;
  const total = w * h;
  if (total <= 0) return null;
  const template = plan.chunk?.template || "elbow";
  const water = plan.chunk?.waterFeature || "none";
  const stateCount = total * 4;
  const dist = new Float64Array(stateCount);
  dist.fill(Number.POSITIVE_INFINITY);
  const prev = new Int32Array(stateCount);
  prev.fill(-1);
  const closed = new Uint8Array(stateCount);
  const heapStates: number[] = [];
  const heapCosts: number[] = [];
  const dirs = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
  ];
  const heuristic = (x: number, y: number) =>
    (Math.abs(end.x - x) + Math.abs(end.y - y)) * 0.82;
  const push = (state: number, cost: number) => {
    let i = heapStates.length;
    heapStates.push(state);
    heapCosts.push(cost);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCosts[parent] <= cost) break;
      heapStates[i] = heapStates[parent];
      heapCosts[i] = heapCosts[parent];
      i = parent;
    }
    heapStates[i] = state;
    heapCosts[i] = cost;
  };
  const pop = (): { state: number; cost: number } | null => {
    if (heapStates.length === 0) return null;
    const state = heapStates[0];
    const cost = heapCosts[0];
    const lastState = heapStates.pop()!;
    const lastCost = heapCosts.pop()!;
    if (heapStates.length > 0) {
      let i = 0;
      while (true) {
        const left = i * 2 + 1;
        const right = left + 1;
        if (left >= heapStates.length) break;
        let child = left;
        if (right < heapStates.length && heapCosts[right] < heapCosts[left]) child = right;
        if (heapCosts[child] >= lastCost) break;
        heapStates[i] = heapStates[child];
        heapCosts[i] = heapCosts[child];
        i = child;
      }
      heapStates[i] = lastState;
      heapCosts[i] = lastCost;
    }
    return { state, cost };
  };

  const sx = clamp(start.x, 0, w - 1);
  const sy = clamp(start.y, 0, h - 1);
  const gx = clamp(end.x, 0, w - 1);
  const gy = clamp(end.y, 0, h - 1);
  for (let dir = 0; dir < 4; dir += 1) {
    const state = (sy * w + sx) * 4 + dir;
    dist[state] = 0;
    push(state, heuristic(sx, sy));
  }

  let goalState = -1;
  let guard = 0;
  while (heapStates.length > 0 && guard < stateCount * 3) {
    guard += 1;
    const current = pop()!;
    if (closed[current.state]) continue;
    closed[current.state] = 1;
    const cell = Math.floor(current.state / 4);
    const direction = current.state % 4;
    const x = cell % w;
    const y = Math.floor(cell / w);
    if (x === gx && y === gy) {
      goalState = current.state;
      break;
    }
    for (let nd = 0; nd < 4; nd += 1) {
      const nx = x + dirs[nd].dx;
      const ny = y + dirs[nd].dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const tile = tiles[ny][nx];
      let step = 1;
      if (tile === "road" || tile === "path" || tile === "bridge") step = 0.72;
      else if (tile === "flower" || tile === "bush") step = 1.12;
      else if (tile === "tree_small") step = 1.75;
      else if (tile === "tree") step = 5.2;
      else if (tile === "rock" || tile === "rubble") step = 7;
      else if (
        tile === "wall" ||
        tile === "roof" ||
        tile === "counter" ||
        tile === "table" ||
        tile === "shelf" ||
        tile === "hearth" ||
        tile === "bed" ||
        tile === "stool" ||
        tile === "cave_wall"
      )
        step = 500;
      else if (tile === "cliff") step = 42;
      else if (tile === "water") step = water === "river" || water === "brook" ? 5.5 : 78;
      const fromElevation = elevationGrid[y]?.[x] ?? 0;
      const toElevation = elevationGrid[ny]?.[nx] ?? 0;
      step += toElevation * (template === "highland_pass" ? 0.65 : 1.7);
      step += Math.abs(toElevation - fromElevation) * 3.2;
      const turnPenalty =
        template === "straight" ? 3.2 : template === "elbow" || template === "waterside" ? 1.25 : 0.52;
      if (nd !== direction) step += turnPenalty;
      if ((nd + 2) % 4 === direction) step += 3.5;
      const nextState = (ny * w + nx) * 4 + nd;
      const nextDist = dist[current.state] + step;
      if (nextDist >= dist[nextState]) continue;
      dist[nextState] = nextDist;
      prev[nextState] = current.state;
      push(nextState, nextDist + heuristic(nx, ny));
    }
  }
  if (goalState < 0) return null;

  const cells: Array<{ x: number; y: number }> = [];
  let cursor = goalState;
  while (cursor >= 0) {
    const cell = Math.floor(cursor / 4);
    cells.push({ x: cell % w, y: Math.floor(cell / w) });
    cursor = prev[cursor];
  }
  cells.reverse();
  if (cells.length <= 2) return cells;
  const points: Array<{ x: number; y: number }> = [cells[0]];
  for (let i = 1; i < cells.length - 1; i += 1) {
    const before = cells[i - 1];
    const current = cells[i];
    const after = cells[i + 1];
    const d1x = current.x - before.x;
    const d1y = current.y - before.y;
    const d2x = after.x - current.x;
    const d2y = after.y - current.y;
    if (d1x !== d2x || d1y !== d2y) points.push(current);
  }
  points.push(cells[cells.length - 1]);
  return points;
}

function roundRoadCorners(
  tiles: TileKind[][],
  elevationGrid: number[][],
  points: Array<{ x: number; y: number }>,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let i = 1; i < points.length - 1; i += 1) {
    const before = points[i - 1];
    const corner = points[i];
    const after = points[i + 1];
    const d1x = Math.sign(corner.x - before.x);
    const d1y = Math.sign(corner.y - before.y);
    const d2x = Math.sign(after.x - corner.x);
    const d2y = Math.sign(after.y - corner.y);
    if (d1x === d2x && d1y === d2y) continue;
    // A compact 3x3 turnout gives the autotiler inner/outer corner pieces to
    // work with instead of a hard single-cell right angle.
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = corner.x + dx;
        const y = corner.y + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const cur = tiles[y][x];
        if (
          cur === "door" ||
          cur === "exit" ||
          cur === "shrine" ||
          cur === "wall" ||
          cur === "roof" ||
          cur === "counter" ||
          cur === "table" ||
          cur === "shelf" ||
          cur === "hearth" ||
          cur === "bed" ||
          cur === "stool"
        )
          continue;
        tiles[y][x] = cur === "water" ? "bridge" : "road";
        elevationGrid[y][x] = 0;
      }
    }
  }
}

function nestleRouteTrees(tiles: TileKind[][], plan: MapPlan): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      if (tiles[y][x] !== "grass" && tiles[y][x] !== "flower" && tiles[y][x] !== "bush") continue;
      const besideRoad =
        isPathLike(tiles[y - 1][x]) ||
        isPathLike(tiles[y + 1][x]) ||
        isPathLike(tiles[y][x - 1]) ||
        isPathLike(tiles[y][x + 1]);
      if (!besideRoad) continue;
      const roll = hashString(`${plan.id}:verge:${x}:${y}`) % 100;
      if (roll < 24) tiles[y][x] = roll < 7 ? "tree" : "tree_small";
    }
  }
}

function paintRouteObstacles(
  tiles: TileKind[][],
  elevationGrid: number[][],
  plan: MapPlan,
  rng: () => number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const groveCount = 2 + (plan.seed % 2);
  for (let i = 0; i < groveCount; i += 1) {
    const cx = clamp(Math.floor(w * (0.16 + rng() * 0.68)), 5, w - 6);
    const cy = clamp(Math.floor(h * (0.16 + rng() * 0.68)), 5, h - 6);
    const rx = 3 + Math.floor(rng() * 3);
    const ry = 2 + Math.floor(rng() * 3);
    for (let y = Math.max(2, cy - ry); y <= Math.min(h - 3, cy + ry); y += 1) {
      for (let x = Math.max(2, cx - rx); x <= Math.min(w - 3, cx + rx); x += 1) {
        const d = ((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry);
        if (d <= 1) tiles[y][x] = rng() < 0.72 ? "tree" : "tree_small";
      }
    }
  }

  if ((plan.chunk?.waterFeature || "none") === "none" && rng() < 0.62) {
    const cx = clamp(Math.floor(w * (0.2 + rng() * 0.6)), 6, w - 7);
    const cy = clamp(Math.floor(h * (0.2 + rng() * 0.6)), 5, h - 6);
    const rx = 3 + Math.floor(rng() * 3);
    const ry = 2 + Math.floor(rng() * 3);
    for (let y = Math.max(2, cy - ry); y <= Math.min(h - 3, cy + ry); y += 1) {
      for (let x = Math.max(2, cx - rx); x <= Math.min(w - 3, cx + rx); x += 1) {
        const d = ((x - cx) ** 2) / (rx * rx) + ((y - cy) ** 2) / (ry * ry);
        if (d <= 1) {
          tiles[y][x] = "water";
          elevationGrid[y][x] = 0;
        }
      }
    }
  }

  if ((plan.chunk?.mountainInfluence || 0) >= 0.45) {
    const horizontal = rng() < 0.5;
    const length = 8 + Math.floor(rng() * 9);
    const sx = clamp(Math.floor(w * (0.2 + rng() * 0.5)), 3, w - length - 4);
    const sy = clamp(Math.floor(h * (0.2 + rng() * 0.5)), 3, h - length - 4);
    for (let i = 0; i < length; i += 1) {
      const x = horizontal ? sx + i : sx + Math.floor(i / 3);
      const y = horizontal ? sy + Math.floor(i / 3) : sy + i;
      if (x <= 1 || y <= 1 || x >= w - 2 || y >= h - 2) continue;
      tiles[y][x] = i % 4 === 0 ? "rock" : "cliff";
      elevationGrid[y][x] = 2;
    }
  }
}

function addRouteClearingsAndBranches(
  tiles: TileKind[][],
  elevationGrid: number[][],
  plan: MapPlan,
  mainPoints: Array<{ x: number; y: number }>,
  horizontal: boolean,
  generatedPois: PoiInteraction[],
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  if (mainPoints.length < 2) return;

  const plaza = mainPoints[Math.floor(mainPoints.length / 2)];
  stampTownClearing(tiles, elevationGrid, plaza.x, plaza.y, 2);

  if (plan.chunk?.template === "dead_end" || w * h < 3200) return;
  const branchCount = plan.chunk?.template === "junction" ? 2 : (plan.seed % 3 === 0 ? 2 : 1);
  for (let i = 0; i < branchCount; i += 1) {
    const anchor = mainPoints[Math.min(mainPoints.length - 2, Math.max(1, Math.floor(((i + 1) * mainPoints.length) / (branchCount + 1))))];
    const side = (plan.seed + i) % 2 === 0 ? 1 : -1;
    const length = 8 + ((plan.seed + i * 7) % 8);
    const drift = ((plan.seed + i * 11) % 7) - 3;
    const destination = horizontal
      ? {
          x: clamp(anchor.x + drift, 4, w - 5),
          y: clamp(anchor.y + side * length, 4, h - 5),
        }
      : {
          x: clamp(anchor.x + side * length, 4, w - 5),
          y: clamp(anchor.y + drift, 4, h - 5),
        };
    const elbow = horizontal
      ? { x: anchor.x, y: destination.y }
      : { x: destination.x, y: anchor.y };
    stampRoadPolyline(tiles, elevationGrid, [anchor, elbow, destination], PATH_WIDTH);
    roundRoadCorners(tiles, elevationGrid, [anchor, elbow, destination]);

    // A destination clearing is a real inspectable POI, not just decorative road.
    for (let y = Math.max(1, destination.y - 2); y <= Math.min(h - 2, destination.y + 2); y += 1) {
      for (let x = Math.max(1, destination.x - 2); x <= Math.min(w - 2, destination.x + 2); x += 1) {
        const cur = tiles[y][x];
        if (cur === "tree" || cur === "tree_small" || cur === "rock" || cur === "bush") {
          tiles[y][x] = "grass";
          elevationGrid[y][x] = 0;
        }
      }
    }
    tiles[destination.y][destination.x] = "shrine";
    elevationGrid[destination.y][destination.x] = 0;
    generatedPois.push({
      id: `${plan.id}-trail-clearing-${i}`,
      name: i % 2 === 0 ? "Travelers' Clearing" : "Waystone Rest",
      kind: "rest",
      x: destination.x,
      y: destination.y,
      description:
        i % 2 === 0
          ? "A sheltered clearing where the side trail ends in a fire-blackened rest ring."
          : "A waystone marks the end of the side trail and the easier walk back to the main road.",
    });
  }
}

function buildChunkRouteLayout(
  tiles: TileKind[][],
  elevationGrid: number[][],
  w: number,
  h: number,
  plan: MapPlan,
  theme: WorldBiomeTheme,
  rng: () => number,
  generatedPois: PoiInteraction[] = [],
): void {
  const biome = CHUNK_BIOME_REGISTRY[theme];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || x === 0 || y === h - 1 || x === w - 1) {
        tiles[y][x] = "tree";
        continue;
      }
      const roll = rng();
      if (roll < biome.treeDensity * 0.62) tiles[y][x] = "tree";
      else if (roll < biome.treeDensity) tiles[y][x] = "tree_small";
      else if (roll < biome.treeDensity + 0.035) tiles[y][x] = "flower";
      else if (roll < biome.treeDensity + 0.05) tiles[y][x] = "bush";
    }
  }

  const mountain = plan.chunk?.mountainInfluence || 0;
  if (mountain >= 0.35) paintChunkMountains(tiles, elevationGrid, plan, mountain);

  const start = routeGatePoint(plan, 0, w, h);
  const hasSecondGate = Boolean(plan.exits?.[1]);
  const horizontal = hasSecondGate
    ? Math.abs(routeGatePoint(plan, 1, w, h).x - start.x) >= Math.abs(routeGatePoint(plan, 1, w, h).y - start.y)
    : w >= h;
  const end = hasSecondGate
    ? routeGatePoint(plan, 1, w, h)
    : {
        x: horizontal ? clamp(Math.floor(w * 0.76), 5, w - 5) : start.x,
        y: horizontal ? start.y : clamp(Math.floor(h * 0.76), 5, h - 5),
      };
  const template = plan.chunk?.template || "elbow";
  paintRouteObstacles(tiles, elevationGrid, plan, rng);
  // Water is planned before the trail so travelers can choose a ford or walk
  // around a lake. Roads no longer bend for purely geometric reasons.
  paintChunkWater(tiles, elevationGrid, plan, horizontal, rng);
  const mainPoints =
    findTravelerRoute(tiles, elevationGrid, start, end, plan) ||
    orthogonalRoutePoints(start, end, template, w, h, rng);
  stampRoadPolyline(tiles, elevationGrid, mainPoints, PATH_WIDTH);

  for (let i = 2; i < (plan.exits || []).length; i += 1) {
    const branch = routeGatePoint(plan, i, w, h);
    const anchor = mainPoints[Math.min(mainPoints.length - 1, Math.max(1, Math.floor(mainPoints.length * (0.35 + i * 0.12))))];
    const branchPoints =
      findTravelerRoute(tiles, elevationGrid, anchor, branch, plan) ||
      (horizontal
        ? [anchor, { x: branch.x, y: anchor.y }, branch]
        : [anchor, { x: anchor.x, y: branch.y }, branch]);
    stampRoadPolyline(tiles, elevationGrid, branchPoints, PATH_WIDTH);
    roundRoadCorners(tiles, elevationGrid, branchPoints);
  }
  roundRoadCorners(tiles, elevationGrid, mainPoints);
  addRouteClearingsAndBranches(tiles, elevationGrid, plan, mainPoints, horizontal, generatedPois);

  if (template === "dead_end") {
    const purpose = plan.chunk?.purpose;
    if (purpose === "campsite" || purpose === "overlook" || purpose === "secret") {
      tiles[end.y][end.x] = "shrine";
    }
    if (purpose === "overlook") {
      for (let x = Math.max(1, end.x - 3); x <= Math.min(w - 2, end.x + 3); x += 1) {
        if (tiles[end.y]?.[x] !== "road") tiles[end.y][x] = "rock";
      }
    }
  }

  nestleRouteTrees(tiles, plan);

  // Lamps are sparse wayfinding accents at actual turns, not repeated set dressing.
  for (let i = 1; i < mainPoints.length - 1; i += 2) {
    const point = mainPoints[i];
    const lx = clamp(point.x + 2, 1, w - 2);
    const ly = clamp(point.y - 2, 1, h - 2);
    if (tiles[ly][lx] === "grass" || tiles[ly][lx] === "flower") tiles[ly][lx] = "lamp";
  }
}

function buildGreyboxInteriorLayout(
  tiles: TileKind[][],
  elevationGrid: number[][],
  w: number,
  h: number,
  plan: MapPlan,
  template: "cave_greybox" | "dungeon_greybox",
  rng: () => number,
): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      tiles[y][x] = "cave_wall";
      elevationGrid[y][x] = 0;
    }
  }

  const rooms: Array<{ x: number; y: number; rx: number; ry: number }> = [];
  if (template === "cave_greybox") {
    const count = 5;
    for (let i = 0; i < count; i += 1) {
      rooms.push({
        x: clamp(Math.round(5 + (w - 11) * (i / (count - 1)) + (rng() - 0.5) * 4), 5, w - 6),
        y: clamp(Math.round(h * (i % 2 === 0 ? 0.34 : 0.66) + (rng() - 0.5) * 4), 5, h - 6),
        rx: 4 + Math.floor(rng() * 3),
        ry: 3 + Math.floor(rng() * 3),
      });
    }
  } else {
    const cols = 3;
    const rows = 2;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        rooms.push({
          x: Math.floor((col + 0.5) * (w / cols)),
          y: Math.floor((row + 0.5) * (h / rows)),
          rx: Math.max(3, Math.floor(w / 10)),
          ry: Math.max(3, Math.floor(h / 9)),
        });
      }
    }
  }

  for (const room of rooms) {
    for (let y = Math.max(1, room.y - room.ry); y <= Math.min(h - 2, room.y + room.ry); y += 1) {
      for (let x = Math.max(1, room.x - room.rx); x <= Math.min(w - 2, room.x + room.rx); x += 1) {
        const d = ((x - room.x) ** 2) / (room.rx * room.rx) + ((y - room.y) ** 2) / (room.ry * room.ry);
        if (template === "dungeon_greybox" || d <= 1.08) tiles[y][x] = "cave_floor";
      }
    }
  }

  for (let i = 0; i < rooms.length - 1; i += 1) {
    const a = rooms[i];
    const b = rooms[i + 1];
    const elbow = i % 2 === 0 ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    for (const [from, to] of [[a, elbow], [elbow, b]]) {
      const minX = Math.max(1, Math.min(from.x, to.x) - 1);
      const maxX = Math.min(w - 2, Math.max(from.x, to.x) + 1);
      const minY = Math.max(1, Math.min(from.y, to.y) - 1);
      const maxY = Math.min(h - 2, Math.max(from.y, to.y) + 1);
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (from.x === to.x || from.y === to.y) tiles[y][x] = "cave_floor";
        }
      }
    }
  }

  if (template === "dungeon_greybox") {
    const lavaRoom = rooms[Math.min(4, rooms.length - 1)];
    for (let y = lavaRoom.y - 2; y <= lavaRoom.y + 2; y += 1) {
      for (let x = lavaRoom.x - 3; x <= lavaRoom.x + 3; x += 1) {
        if (x > 1 && y > 1 && x < w - 2 && y < h - 2 && Math.abs(x - lavaRoom.x) + Math.abs(y - lavaRoom.y) <= 3) {
          tiles[y][x] = "lava";
        }
      }
    }
    // A guaranteed two-tile bridge across the lava demonstration chamber.
    for (let x = lavaRoom.x - 4; x <= lavaRoom.x + 4; x += 1) {
      if (tiles[lavaRoom.y]?.[x] === "lava") tiles[lavaRoom.y][x] = "bridge";
      if (tiles[lavaRoom.y + 1]?.[x] === "lava") tiles[lavaRoom.y + 1][x] = "bridge";
    }
  } else {
    const wetRoom = rooms[Math.min(2, rooms.length - 1)];
    for (let y = wetRoom.y - 1; y <= wetRoom.y + 1; y += 1) {
      for (let x = wetRoom.x - 2; x <= wetRoom.x + 2; x += 1) {
        if (tiles[y]?.[x] === "cave_floor" && x !== wetRoom.x) tiles[y][x] = "water";
      }
    }
  }

  for (const hazard of plan.hazards || []) {
    const x = clamp(hazard.x, 1, w - 2);
    const y = clamp(hazard.y, 1, h - 2);
    if (hazard.kind === "lava") tiles[y][x] = "lava";
    else if (hazard.kind === "spikes") tiles[y][x] = "trap_spikes";
    else if (hazard.kind === "darts") tiles[y][x] = "trap_darts";
    else tiles[y][x] = "collapse";
  }
}

function buildLegacyRouteLayout(
  tiles: TileKind[][],
  elevationGrid: number[][],
  w: number,
  h: number,
  plan: MapPlan,
  theme: WorldBiomeTheme,
  rng: () => number,
): void {
  const horizontal = w >= h;
  const exits = plan.exits || [];
  const pStart =
    exits[0] && (exits[0].x >= 0 || exits[0].y >= 0)
      ? { x: clamp(exits[0].x, 0, w - 1), y: clamp(exits[0].y, 0, h - 1) }
      : horizontal
        ? { x: 0, y: Math.floor(h / 2) }
        : { x: Math.floor(w / 2), y: 0 };
  const pEnd =
    exits[1] && (exits[1].x >= 0 || exits[1].y >= 0)
      ? { x: clamp(exits[1].x, 0, w - 1), y: clamp(exits[1].y, 0, h - 1) }
      : horizontal
        ? { x: w - 1, y: Math.floor(h / 2) }
        : { x: Math.floor(w / 2), y: h - 1 };

  // 1. Wilderness cover & 2-tier elevation ridge terrace
  const cliffFactor = plan.biome === "overlook" || plan.biome === "river-ford" ? 0.04 : 0.018;
  for (let y = 0; y < h; y += 1) {
    const isRowBorder = y === 0 || y === h - 1;
    for (let x = 0; x < w; x += 1) {
      if (isRowBorder || x === 0 || x === w - 1) {
        tiles[y][x] = "tree";
      } else {
        if (
          (theme === "highland-cliff" || plan.biome === "overlook") &&
          y > 3 &&
          y < Math.floor(h * 0.42) &&
          x > 4 &&
          x < w - 5
        ) {
          elevationGrid[y][x] = y < Math.floor(h * 0.22) ? 2 : 1;
        }
        const roll = rng();
        if (roll < 0.09) {
          tiles[y][x] = "tree";
        } else if (roll < 0.13) {
          tiles[y][x] = "tree_small";
        } else if (roll < 0.16) {
          tiles[y][x] = "flower";
        } else if (roll < 0.16 + cliffFactor) {
          tiles[y][x] = "rock";
        }
      }
    }
  }

  // 2. Winding main spline road + switchback bends between exits
  const isLarge = w * h > 4096;
  const roadRadius = isLarge ? 2 : 1;
  const bendAmp = isLarge
    ? Math.max(6, Math.floor(Math.min(w, h) * 0.2))
    : Math.max(2, Math.floor(Math.min(w, h) * 0.16));

  const spinePts: Array<{ x: number; y: number }> = [pStart];
  const segments = isLarge ? 4 : 3;
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const bx = Math.round(pStart.x + (pEnd.x - pStart.x) * t);
    const by = Math.round(pStart.y + (pEnd.y - pStart.y) * t);
    const sign = i % 2 === 1 ? 1 : -1;
    const offset = Math.round(sign * bendAmp * (0.65 + rng() * 0.45));
    if (horizontal) {
      spinePts.push({
        x: clamp(bx, 2, w - 3),
        y: clamp(by + offset, 4, h - 5),
      });
    } else {
      spinePts.push({
        x: clamp(bx + offset, 4, w - 5),
        y: clamp(by, 2, h - 3),
      });
    }
  }
  spinePts.push(pEnd);

  drawSplineRoad(tiles, spinePts, roadRadius);

  // Flatten elevation along road spine + spawn so main travel stays smoothly terraced
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      if (tiles[y][x] === "road") elevationGrid[y][x] = 0;
    }
  }

  for (const pt of [pStart, pEnd, plan.spawn]) {
    stampBrush(tiles, clamp(pt.x, 1, w - 2), clamp(pt.y, 1, h - 2), roadRadius + 1, "road");
    elevationGrid[clamp(pt.y, 0, h - 1)][clamp(pt.x, 0, w - 1)] = 0;
  }

  // 3. Scenic fork loop trail on large routes
  if (spinePts.length >= 4 && Math.min(w, h) >= 24) {
    const anchorA = spinePts[1];
    const anchorB = spinePts[spinePts.length - 2];
    const midFork = horizontal
      ? {
          x: Math.round((anchorA.x + anchorB.x) / 2),
          y: clamp(Math.round((anchorA.y + anchorB.y) / 2 + bendAmp * 1.1), 5, h - 6),
        }
      : {
          x: clamp(Math.round((anchorA.x + anchorB.x) / 2 + bendAmp * 1.1), 5, w - 6),
          y: Math.round((anchorA.y + anchorB.y) / 2),
        };
    drawSplineRoad(tiles, [anchorA, midFork, anchorB], 1);
    stampBrush(tiles, midFork.x, midFork.y, 3, "grass");
    tiles[midFork.y][midFork.x] = "shrine";
    elevationGrid[midFork.y][midFork.x] = 0;
    if (midFork.x + 2 < w - 2) {
      tiles[midFork.y][midFork.x + 2] = "lamp";
    }
  }

  // 4. Meandering river / stream crossing with bridge decks over every road intersection
  const riverHalfWidth = isLarge ? 1 : 0;
  if (horizontal) {
    const riverBaseX = Math.floor(w * 0.54);
    for (let y = 1; y < h - 1; y += 1) {
      const meander = Math.round(Math.sin(y * 0.16) * (isLarge ? 3 : 1));
      for (let dx = -riverHalfWidth; dx <= riverHalfWidth; dx += 1) {
        const rx = clamp(riverBaseX + meander + dx, 2, w - 3);
        elevationGrid[y][rx] = 0;
        const cur = tiles[y][rx];
        if (cur === "road" || cur === "bridge") {
          tiles[y][rx] = "bridge";
        } else if (cur !== "exit" && cur !== "door" && cur !== "shrine") {
          tiles[y][rx] = "water";
        }
      }
    }
  } else {
    const riverBaseY = Math.floor(h * 0.54);
    for (let x = 1; x < w - 1; x += 1) {
      const meander = Math.round(Math.sin(x * 0.16) * (isLarge ? 3 : 1));
      for (let dy = -riverHalfWidth; dy <= riverHalfWidth; dy += 1) {
        const ry = clamp(riverBaseY + meander + dy, 2, h - 3);
        elevationGrid[ry][x] = 0;
        const cur = tiles[ry][x];
        if (cur === "road" || cur === "bridge") {
          tiles[ry][x] = "bridge";
        } else if (cur !== "exit" && cur !== "door" && cur !== "shrine") {
          tiles[ry][x] = "water";
        }
      }
    }
  }

  // 5. Roadside lanterns at bends
  for (let i = 1; i < spinePts.length - 1; i += 1) {
    const pt = spinePts[i];
    const lx = clamp(pt.x + 2, 2, w - 3);
    const ly = clamp(pt.y - 2, 2, h - 3);
    if (tiles[ly][lx] === "grass" || tiles[ly][lx] === "bush" || tiles[ly][lx] === "flower") {
      tiles[ly][lx] = "lamp";
    }
  }
}

function buildPocketLayout(
  tiles: TileKind[][],
  elevationGrid: number[][],
  w: number,
  h: number,
  plan: MapPlan,
  rng: () => number,
): void {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        tiles[y][x] = "tree";
      } else if (rng() < 0.14) {
        tiles[y][x] = rng() < 0.4 ? "flower" : rng() < 0.7 ? "tree_small" : "tree";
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
      elevationGrid[2][x] = 1;
      tiles[2][x] = "cliff";
    }
  }
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  for (let y = cy - 1; y <= cy + 1; y += 1) {
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      tiles[y][x] = "grass";
      elevationGrid[y][x] = 0;
    }
  }
  tiles[cy][cx] = "shrine";
}

function connectPointToRouteSpine(
  tiles: TileKind[][],
  elevationGrid: number[][],
  tx: number,
  ty: number,
  brushRadius: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const gx = clamp(tx, 0, w - 1);
  const gy = clamp(ty, 0, h - 1);

  let bestX = -1;
  let bestY = -1;
  const maxScan = Math.max(w, h);
  for (let r = 1; r < maxScan && bestX === -1; r += 2) {
    for (let dy = -r; dy <= r; dy += 2) {
      const rem = r - Math.abs(dy);
      for (const dx of rem === 0 ? [0] : [-rem, rem]) {
        const cx = gx + dx;
        const cy = gy + dy;
        if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1) continue;
        const t = tiles[cy][cx];
        if (t === "road" || t === "bridge") {
          bestX = cx;
          bestY = cy;
          break;
        }
      }
      if (bestX !== -1) break;
    }
  }

  if (bestX === -1) return;

  let cx = bestX;
  let cy = bestY;
  const paintTile = (rx: number, ry: number) => {
    // Connectors carry a 2x2 minimum. A connector ending on the map edge stamps
    // inward so gate aprons never become isolated one-tile islands.
    const upset = brushRadius === 1 && ry <= 1 ? 1 : 0;
    const upx = brushRadius === 1 && rx <= 1 ? 1 : 0;
    for (let oy = 0; oy < brushRadius + upset; oy += 1) {
      for (let ox = 0; ox < brushRadius + upx; ox += 1) {
        const px = clamp(rx + ox, 0, w - 1);
        const py = clamp(ry + oy, 0, h - 1);
        elevationGrid[py][px] = 0;
        const cur = tiles[py][px];
        if (
          cur === "exit" ||
          cur === "door" ||
          cur === "shrine" ||
          cur === "bridge" ||
          cur === "dock" ||
          ELEVATION_PORTAL_TILES.has(cur)
        ) {
          continue;
        }
        tiles[py][px] = cur === "water" ? "bridge" : "road";
      }
    }
  };

  let step = 0;
  while (cx !== gx || cy !== gy) {
    paintTile(cx, cy);
    step += 1;
    const dx = gx - cx;
    const dy = gy - cy;
    if (dx !== 0 && (dy === 0 || step % 2 === 0)) {
      cx += dx > 0 ? 1 : -1;
    } else if (dy !== 0) {
      cy += dy > 0 ? 1 : -1;
    }
  }
  paintTile(gx, gy);
}

function carvePath(
  tiles: TileKind[][],
  elevationGrid: number[][],
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  floorTile: TileKind = "road",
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
      cur === "floor" ||
      cur === "rug" ||
      cur === "cave_floor" ||
      cur === "trap_spikes" ||
      cur === "trap_darts" ||
      cur === "collapse" ||
      cur === "lava" ||
      ELEVATION_PORTAL_TILES.has(cur)
    ) {
      return;
    }
    if (elevationGrid[cy][cx] > 0) {
      elevationGrid[cy][cx] = 0;
    }
    if (cur === "water") {
      tiles[cy][cx] = "bridge";
      return;
    }
    tiles[cy][cx] = floorTile;
  };

  const total = w * h;
  if (total > 4096) {
    let x = startX;
    let y = startY;
    while (x !== gx || y !== gy) {
      makeRoad(x, y);
      if (Math.abs(gx - x) >= Math.abs(gy - y) && x !== gx) {
        x += x < gx ? 1 : -1;
      } else if (y !== gy) {
        y += y < gy ? 1 : -1;
      }
    }
    makeRoad(gx, gy);
    return;
  }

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
      } else if (
        tile === "roof" ||
        tile === "wall" ||
        tile === "counter" ||
        tile === "table" ||
        tile === "shelf" ||
        tile === "hearth" ||
        tile === "bed" ||
        tile === "stool" ||
        tile === "cave_wall"
      ) {
        stepCost = 500;
      } else if (tile === "lava") {
        stepCost = 5000;
      } else if (tile === "water" || tile === "cliff" || tile === "fence") {
        stepCost = 8;
      } else if (tile === "tree" || tile === "tree_small" || tile === "bush" || tile === "rubble" || tile === "lamp") {
        stepCost = 3;
      } else if (tile === "road" || tile === "path" || tile === "dock" || tile === "bridge" || tile === "floor" || tile === "rug") {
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
  returnSpawn?: { x: number; y: number };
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
        targetSpawnX: input.returnSpawn?.x ?? 10,
        targetSpawnY: input.returnSpawn?.y ?? 7,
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

// Verify fast typed-array BFS reachability from spawn to every warp and POI (enforcing elevation checks)
export function verifyMapReachability(map: TileMapData): {
  ok: boolean;
  unreachableTargets: string[];
} {
  const w = map.width;
  const h = map.height;
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const sx = clamp(map.spawn.x, 0, w - 1);
  const sy = clamp(map.spawn.y, 0, h - 1);
  const startIdx = sy * w + sx;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;

    if (cx + 1 < w) {
      const n = cur + 1;
      if (!visited[n] && canStepElevation(map, cx, cy, cx + 1, cy)) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
    if (cx - 1 >= 0) {
      const n = cur - 1;
      if (!visited[n] && canStepElevation(map, cx, cy, cx - 1, cy)) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
    if (cy + 1 < h) {
      const n = cur + w;
      if (!visited[n] && canStepElevation(map, cx, cy, cx, cy + 1)) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
    if (cy - 1 >= 0) {
      const n = cur - w;
      if (!visited[n] && canStepElevation(map, cx, cy, cx, cy - 1)) {
        visited[n] = 1;
        queue[tail++] = n;
      }
    }
  }

  const unreachableTargets: string[] = [];
  for (const warp of map.warps) {
    const wx = clamp(warp.x, 0, w - 1);
    const wy = clamp(warp.y, 0, h - 1);
    if (!visited[wy * w + wx]) {
      unreachableTargets.push(`warp:${warp.label}`);
    }
  }
  for (const poi of map.pois) {
    const px = clamp(poi.x, 0, w - 1);
    const py = clamp(poi.y, 0, h - 1);
    if (!visited[py * w + px]) {
      unreachableTargets.push(`poi:${poi.name}`);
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
