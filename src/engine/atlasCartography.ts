import { ATLAS_VIEWBOX as GRID_CONST_VIEWBOX } from "./atlasCartographyViewbox";
import { CONTINENT_CELL_H, CONTINENT_CELL_W, atlasCoordsToGrid } from "./continentGen";
import { hashString } from "./tileMapGen";
import type {
  AtlasNode,
  AtlasNodeKind,
  ContinentGridData,
  JourneyState,
  RouteDefinition,
  WorldDefinition,
} from "./types";

export const ATLAS_VIEWBOX = GRID_CONST_VIEWBOX;

export interface AtlasPalette {
  seaDeep: string;
  seaMid: string;
  shallows: string;
  bathymetry: string;
  landFill: string;
  landInner: string;
  landShoreStroke: string;
  marshFill: string;
  woodFill: string;
  hatching: string;
  gridLine: string;
  frameBorder: string;
  ink: string;
  inkDim: string;
  inkMuted: string;
  brass: string;
  brassSoft: string;
  teal: string;
  rose: string;
  fogFill: string;
  fogStroke: string;
  halo: string;
  paperAccent: string;
}

export function getAtlasPalette(theme: "ink" | "paper" = "ink"): AtlasPalette {
  if (theme === "paper") {
    return {
      seaDeep: "#ced9d4",
      seaMid: "#dae3de",
      shallows: "#c1d1cb",
      bathymetry: "rgba(36, 120, 93, 0.24)",
      landFill: "#efe7d6",
      landInner: "#f7f0e2",
      landShoreStroke: "#6d6250",
      marshFill: "rgba(74, 124, 102, 0.17)",
      woodFill: "rgba(78, 110, 72, 0.17)",
      hatching: "rgba(130, 102, 62, 0.16)",
      gridLine: "rgba(122, 98, 62, 0.1)",
      frameBorder: "rgba(154, 100, 30, 0.45)",
      ink: "#262018",
      inkDim: "#574d3f",
      inkMuted: "#766b5b",
      brass: "#9a641e",
      brassSoft: "rgba(154, 100, 30, 0.16)",
      teal: "#217459",
      rose: "#a84f4f",
      fogFill: "rgba(210, 220, 214, 0.8)",
      fogStroke: "rgba(92, 82, 68, 0.4)",
      halo: "#efe7d6",
      paperAccent: "#faf5e9",
    };
  }
  return {
    seaDeep: "#080d14",
    seaMid: "#0c141f",
    shallows: "#111f2c",
    bathymetry: "rgba(103, 195, 164, 0.16)",
    landFill: "#151c24",
    landInner: "#1a232e",
    landShoreStroke: "#5c6a72",
    marshFill: "rgba(62, 104, 92, 0.24)",
    woodFill: "rgba(58, 82, 64, 0.24)",
    hatching: "rgba(217, 166, 92, 0.12)",
    gridLine: "rgba(217, 166, 92, 0.06)",
    frameBorder: "rgba(217, 166, 92, 0.34)",
    ink: "#ede6d8",
    inkDim: "#b8af9e",
    inkMuted: "#877f70",
    brass: "#d9a65c",
    brassSoft: "rgba(217, 166, 92, 0.2)",
    teal: "#67c3a4",
    rose: "#d97b7b",
    fogFill: "rgba(8, 13, 20, 0.76)",
    fogStroke: "rgba(164, 156, 141, 0.38)",
    halo: "#0c131d",
    paperAccent: "#1f2732",
  };
}

export type SettlementTier = "capital" | "settlement" | "outpost" | "vault";
export type RouteStatus = "active" | "known" | "rumored" | "secret";
export type AtlasPinColor = "green" | "blue" | "red" | "gold" | "cream";

export interface CartographicNode {
  node: AtlasNode;
  x: number;
  y: number;
  tier: SettlementTier;
  pinColor: AtlasPinColor;
  radius: number;
  isCurrent: boolean;
  isRumored: boolean;
  isSecret: boolean;
  isDiscovered: boolean;
  labelX: number;
  labelY: number;
  textAnchor: "middle" | "start" | "end";
  subLabelY: number;
  leaderLine: { x1: number; y1: number; x2: number; y2: number } | null;
}

export interface CartographicRoute {
  route: RouteDefinition;
  from: { x: number; y: number };
  to: { x: number; y: number };
  control: { x: number; y: number };
  waypoints: Array<{ x: number; y: number }>;
  pathD: string;
  labelX: number;
  labelY: number;
  status: RouteStatus;
  danger: RouteDefinition["danger"];
  isActiveJourney: boolean;
  progressRatio: number;
  direction: "forward" | "backward";
}

export interface AtlasParticle {
  id: string;
  kind: "mist" | "smoke" | "ember" | "cloud";
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

export interface AtlasSeaCreature {
  id: string;
  kind: "sea-serpent" | "kraken";
  x: number;
  y: number;
  scale: number;
}

export interface AtlasCartographyLayout {
  nodes: CartographicNode[];
  routes: CartographicRoute[];
  particles: AtlasParticle[];
  seaCreatures: AtlasSeaCreature[];
  scaleMilesPer100Px: number;
}

function makeRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function tierForKind(kind: AtlasNodeKind): { tier: SettlementTier; radius: number } {
  switch (kind) {
    case "city":
    case "town":
      return { tier: "capital", radius: 21 };
    case "settlement":
      return { tier: "settlement", radius: 17 };
    case "dungeon":
      return { tier: "vault", radius: 16 };
    default:
      return { tier: "outpost", radius: 15 };
  }
}

export function pointOnRouteCurve(
  route: Pick<CartographicRoute, "from" | "to" | "control">,
  tRaw: number,
): { x: number; y: number; angleDeg: number } {
  const t = Math.max(0, Math.min(1, tRaw));
  const mt = 1 - t;
  const x = mt * mt * route.from.x + 2 * mt * t * route.control.x + t * t * route.to.x;
  const y = mt * mt * route.from.y + 2 * mt * t * route.control.y + t * t * route.to.y;
  const dx =
    2 * mt * (route.control.x - route.from.x) + 2 * t * (route.to.x - route.control.x);
  const dy =
    2 * mt * (route.control.y - route.from.y) + 2 * t * (route.to.y - route.control.y);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { x, y, angleDeg };
}

export function buildUnovaWaypoints(
  a: { x: number; y: number },
  b: { x: number; y: number },
  idx: number,
): Array<{ x: number; y: number }> {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < 18 || absY < 18) {
    return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }

  const nudge = ((idx % 3) - 1) * 14;
  if (absX >= absY) {
    const midX = Math.round((a.x + b.x) / 2 + nudge);
    const diagHalf = Math.round(absY / 2);
    const signX = dx >= 0 ? 1 : -1;
    const x1 = Math.round(midX - signX * diagHalf);
    const x2 = Math.round(midX + signX * diagHalf);
    // Guard against overshooting endpoints when endpoints are close in X
    if (
      (dx >= 0 && x1 >= a.x + 8 && x2 <= b.x - 8) ||
      (dx < 0 && x1 <= a.x - 8 && x2 >= b.x + 8)
    ) {
      return [
        { x: a.x, y: a.y },
        { x: x1, y: a.y },
        { x: x2, y: b.y },
        { x: b.x, y: b.y },
      ];
    }
    const cornerX = Math.round((a.x + b.x) / 2);
    return [
      { x: a.x, y: a.y },
      { x: cornerX, y: a.y },
      { x: cornerX, y: b.y },
      { x: b.x, y: b.y },
    ];
  }

  const midY = Math.round((a.y + b.y) / 2 + nudge);
  const diagHalf = Math.round(absX / 2);
  const signY = dy >= 0 ? 1 : -1;
  const y1 = Math.round(midY - signY * diagHalf);
  const y2 = Math.round(midY + signY * diagHalf);
  if (
    (dy >= 0 && y1 >= a.y + 8 && y2 <= b.y - 8) ||
    (dy < 0 && y1 <= a.y - 8 && y2 >= b.y + 8)
  ) {
    return [
      { x: a.x, y: a.y },
      { x: a.x, y: y1 },
      { x: b.x, y: y2 },
      { x: b.x, y: b.y },
    ];
  }
  const cornerY = Math.round((a.y + b.y) / 2);
  return [
    { x: a.x, y: a.y },
    { x: a.x, y: cornerY },
    { x: b.x, y: cornerY },
    { x: b.x, y: b.y },
  ];
}

export function pointOnRoutePolyline(
  waypoints: ReadonlyArray<{ x: number; y: number }>,
  tRaw: number,
): { x: number; y: number; angleDeg: number } {
  if (waypoints.length === 0) return { x: 0, y: 0, angleDeg: 0 };
  if (waypoints.length === 1) return { x: waypoints[0].x, y: waypoints[0].y, angleDeg: 0 };
  const t = Math.max(0, Math.min(1, tRaw));
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const seg = Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].y - waypoints[i].y);
    segLens.push(seg);
    total += seg;
  }
  if (total <= 0.001) {
    return { x: waypoints[0].x, y: waypoints[0].y, angleDeg: 0 };
  }
  let targetDist = t * total;
  for (let i = 0; i < segLens.length; i += 1) {
    const len = segLens[i];
    if (targetDist <= len || i === segLens.length - 1) {
      const p0 = waypoints[i];
      const p1 = waypoints[i + 1];
      const ratio = len > 0.001 ? Math.max(0, Math.min(1, targetDist / len)) : 0;
      return {
        x: p0.x + (p1.x - p0.x) * ratio,
        y: p0.y + (p1.y - p0.y) * ratio,
        angleDeg: (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI,
      };
    }
    targetDist -= len;
  }
  const last = waypoints[waypoints.length - 1];
  return { x: last.x, y: last.y, angleDeg: 0 };
}

export function computeLabelPlacement(
  node: AtlasNode,
  x: number,
  y: number,
  radius: number,
  allCoords: Array<{ id: string; x: number; y: number }>,
  routeMids: Array<{ x: number; y: number }>,
  placedLabels: Array<{ x: number; y: number; halfW: number }> = [],
): {
  labelX: number;
  labelY: number;
  textAnchor: "middle" | "start" | "end";
  subLabelY: number;
  leaderLine: { x1: number; y1: number; x2: number; y2: number } | null;
} {
  const candidates: Array<{
    dx: number;
    dy: number;
    anchor: "middle" | "start" | "end";
    bias: number;
    far?: boolean;
  }> = [
    { dx: 0, dy: radius + 24, anchor: "middle", bias: 0 },
    { dx: 0, dy: -(radius + 22), anchor: "middle", bias: 6 },
    { dx: radius + 14, dy: 4, anchor: "start", bias: 10 },
    { dx: -(radius + 14), dy: 4, anchor: "end", bias: 10 },
    { dx: radius + 28, dy: radius + 26, anchor: "start", bias: 24, far: true },
    { dx: -(radius + 28), dy: radius + 26, anchor: "end", bias: 24, far: true },
    { dx: 0, dy: radius + 48, anchor: "middle", bias: 34, far: true },
    { dx: 0, dy: -(radius + 46), anchor: "middle", bias: 34, far: true },
  ];

  const approxHalfW = Math.min(125, Math.max(48, node.name.length * 5.8));
  let best = candidates[0];
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const lx = x + cand.dx;
    const ly = y + cand.dy;
    let score = -cand.bias;

    if (cand.anchor === "middle") {
      if (lx - approxHalfW < 28 || lx + approxHalfW > 972) score -= 600;
    } else if (cand.anchor === "start") {
      if (lx < 28 || lx + approxHalfW * 1.9 > 972) score -= 600;
    } else {
      if (lx > 972 || lx - approxHalfW * 1.9 < 28) score -= 600;
    }
    if (ly < 48 || ly > 594) score -= 600;
    // Avoid top-left cartouche and top-right compass rose
    if (lx < 260 && ly < 92) score -= 350;
    if (lx > 880 && ly < 108) score -= 350;

    for (const other of allCoords) {
      if (other.id === node.id) continue;
      const d = Math.hypot(lx - other.x, ly - other.y);
      if (d < 92) score -= (92 - d) * 4;
    }
    for (const mid of routeMids) {
      const d = Math.hypot(lx - mid.x, ly - mid.y);
      if (d < 64) score -= (64 - d) * 3;
    }
    for (const prev of placedLabels) {
      const horizSep = Math.abs(lx - prev.x);
      const vertSep = Math.abs(ly - prev.y);
      if (horizSep < approxHalfW + prev.halfW && vertSep < 36) {
        score -= 220;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  let labelX = Math.round(x + best.dx);
  let labelY = Math.round(y + best.dy);
  let textAnchor = best.anchor;

  // Hard edge-safety guard so labels near west/east borders never clip off-canvas
  if (textAnchor === "middle" && labelX - approxHalfW < 28) {
    textAnchor = "start";
    labelX = Math.max(30, Math.round(x + radius + 12));
  } else if (textAnchor === "middle" && labelX + approxHalfW > 972) {
    textAnchor = "end";
    labelX = Math.min(970, Math.round(x - radius - 12));
  }
  labelX = Math.max(30, Math.min(ATLAS_VIEWBOX.width - 30, labelX));
  labelY = Math.max(44, Math.min(ATLAS_VIEWBOX.height - 24, labelY));

  const displaced = Math.hypot(labelX - x, labelY - y);
  const leaderLine =
    best.far && displaced > radius + 28
      ? {
          x1: x + Math.round(((labelX - x) / displaced) * (radius + 4)),
          y1: y + Math.round(((labelY - y) / displaced) * (radius + 4)),
          x2: labelX - Math.round(((labelX - x) / displaced) * 8),
          y2: labelY - Math.round(((labelY - y) / displaced) * 8),
        }
      : null;

  return {
    labelX,
    labelY,
    textAnchor,
    subLabelY: labelY + 17,
    leaderLine,
  };
}

function buildParticles(
  world: WorldDefinition,
  cartoNodes: CartographicNode[],
): AtlasParticle[] {
  const seed = (world.seed || hashString(world.id)) ^ 0x9e3779b9;
  const rng = makeRng(seed);
  const particles: AtlasParticle[] = [];

  for (let i = 0; i < 10; i += 1) {
    const isCloud = i % 3 === 0;
    particles.push({
      id: `p-atmo-${i}`,
      kind: isCloud ? "cloud" : "mist",
      x: Math.round(80 + rng() * 840),
      y: Math.round(70 + rng() * 500),
      vx: isCloud ? 8 + rng() * 6 : 4 + rng() * 4,
      vy: (rng() - 0.5) * 1.8,
      radius: isCloud ? 28 + rng() * 24 : 14 + rng() * 14,
      alpha: isCloud ? 0.09 + rng() * 0.06 : 0.14 + rng() * 0.08,
    });
  }

  const anchors = cartoNodes.filter((n) => n.isDiscovered || n.isCurrent).slice(0, 3);
  anchors.forEach((cn, idx) => {
    particles.push({
      id: `p-smoke-${idx}`,
      kind: idx === 0 ? "ember" : "smoke",
      x: cn.x + Math.round((rng() - 0.5) * 12),
      y: cn.y - cn.radius - 6,
      vx: 2 + rng() * 2,
      vy: -(4 + rng() * 4),
      radius: idx === 0 ? 3.2 : 5.5,
      alpha: idx === 0 ? 0.42 : 0.24,
    });
  });

  return particles;
}

function buildSeaCreatures(
  world: WorldDefinition,
  cartoNodes: CartographicNode[],
): AtlasSeaCreature[] {
  const grid = world.continentGrid;
  if (!grid || !grid.terrain || grid.terrain.length === 0) return [];
  const h = grid.terrain.length;
  const w = grid.terrain[0]?.length || 0;
  const deepWaterSpots: Array<{ x: number; y: number }> = [];

  for (let gy = 2; gy < h - 2; gy += 1) {
    for (let gx = 2; gx < w - 2; gx += 1) {
      if (grid.terrain[gy][gx] !== "water") continue;
      // Require 3x3 surrounding water so sea monster never crowds land shorelines
      let allWater = true;
      for (let dy = -1; dy <= 1 && allWater; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (grid.terrain[gy + dy]?.[gx + dx] !== "water") {
            allWater = false;
            break;
          }
        }
      }
      if (!allWater) continue;
      const ax = gx * 40 + 20;
      const ay = gy * 40 + 20;
      const farFromPins = cartoNodes.every(
        (n) => Math.hypot(n.x - ax, n.y - ay) > 130,
      );
      if (farFromPins) {
        deepWaterSpots.push({ x: ax, y: ay });
      }
    }
  }

  if (deepWaterSpots.length === 0) return [];
  const rng = makeRng((world.seed || hashString(world.id)) + 411);
  const firstIdx = Math.floor(rng() * deepWaterSpots.length);
  const first = deepWaterSpots[firstIdx];
  const creatures: AtlasSeaCreature[] = [
    {
      id: "creature-serpent",
      kind: "sea-serpent",
      x: first.x,
      y: first.y,
      scale: 1,
    },
  ];

  const second = deepWaterSpots.find(
    (pt) => Math.hypot(pt.x - first.x, pt.y - first.y) > 280,
  );
  if (second) {
    creatures.push({
      id: "creature-kraken",
      kind: "kraken",
      x: second.x,
      y: second.y,
      scale: 0.92,
    });
  }
  return creatures;
}

function traceGridRoadPath(
  grid: ContinentGridData | undefined,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Array<{ x: number; y: number }> | null {
  if (!grid || !grid.roads || grid.roads.length === 0) return null;
  const h = grid.height;
  const w = grid.width;
  const start = atlasCoordsToGrid(from.x, from.y);
  const goal = atlasCoordsToGrid(to.x, to.y);
  if (!grid.roads[start.y]?.[start.x] || !grid.roads[goal.y]?.[goal.x]) {
    return null;
  }

  const total = w * h;
  const prev = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const startIdx = start.y * w + start.x;
  const goalIdx = goal.y * w + goal.x;
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === goalIdx) break;
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (visited[nIdx] || !grid.roads[ny]?.[nx]) continue;
      visited[nIdx] = 1;
      prev[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!visited[goalIdx]) return null;
  const path: Array<{ x: number; y: number }> = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const tx = trace % w;
    const ty = Math.floor(trace / w);
    path.push({
      x: tx * CONTINENT_CELL_W + CONTINENT_CELL_W / 2,
      y: ty * CONTINENT_CELL_H + CONTINENT_CELL_H / 2,
    });
    if (trace === startIdx) break;
    trace = prev[trace];
  }
  path.reverse();
  if (path.length >= 2) {
    path[0] = { x: from.x, y: from.y };
    path[path.length - 1] = { x: to.x, y: to.y };
  }
  return path;
}

export function buildAtlasCartographyLayout({
  world,
  visibleNodes,
  discoveredIds,
  currentNodeId,
  journey,
  directorOverlay = false,
}: {
  world: WorldDefinition;
  visibleNodes: AtlasNode[];
  discoveredIds: string[];
  currentNodeId: string;
  journey: JourneyState | null;
  directorOverlay?: boolean;
}): AtlasCartographyLayout {
  const discoveredSet = new Set(discoveredIds);
  const visibleNodeMap = new Map<string, AtlasNode>();
  const nodeCoords = new Map<string, { x: number; y: number }>();

  for (const node of visibleNodes) {
    visibleNodeMap.set(node.id, node);
    nodeCoords.set(node.id, { x: node.x, y: node.y });
  }

  const cartoRoutes: CartographicRoute[] = [];
  for (let idx = 0; idx < world.routes.length; idx += 1) {
    const route = world.routes[idx];
    const isActiveJourney = journey?.routeId === route.id;
    if (
      route.isSecret &&
      !directorOverlay &&
      !isActiveJourney &&
      !discoveredSet.has(`route:${route.id}`)
    ) {
      continue;
    }

    const nodeA = visibleNodeMap.get(route.fromId);
    const nodeB = visibleNodeMap.get(route.toId);
    if (!nodeA || !nodeB) continue;

    const a = nodeCoords.get(nodeA.id)!;
    const b = nodeCoords.get(nodeB.id)!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;

    const sign = idx % 2 === 0 ? -1 : 1;
    const arch = Math.min(48, Math.max(20, len * 0.12)) * sign;
    const control = {
      x: Math.round((a.x + b.x) / 2 + nx * arch),
      y: Math.round((a.y + b.y) / 2 + ny * arch),
    };

    const endpointsSecret =
      Boolean(route.isSecret) ||
      nodeA.visibility === "director-only" ||
      nodeB.visibility === "director-only" ||
      nodeA.visibility === "hidden" ||
      nodeB.visibility === "hidden";
    const endpointsRumored =
      nodeA.visibility === "rumored" ||
      nodeB.visibility === "rumored" ||
      nodeA.visibility === "locked" ||
      (!discoveredSet.has(nodeA.id) && nodeA.visibility !== "discovered") ||
      (!discoveredSet.has(nodeB.id) && nodeB.visibility !== "discovered");

    const status: RouteStatus = isActiveJourney
      ? "active"
      : endpointsSecret
        ? "secret"
        : endpointsRumored
          ? "rumored"
          : "known";

    let waypoints: Array<{ x: number; y: number }> | null = null;
    if (route.gridPath && route.gridPath.length >= 2) {
      waypoints = route.gridPath.map((pt) => ({
        x: pt.x * CONTINENT_CELL_W + CONTINENT_CELL_W / 2,
        y: pt.y * CONTINENT_CELL_H + CONTINENT_CELL_H / 2,
      }));
      waypoints[0] = { x: a.x, y: a.y };
      waypoints[waypoints.length - 1] = { x: b.x, y: b.y };
    } else if (!route.isSecret) {
      waypoints = traceGridRoadPath(world.continentGrid, a, b);
    }
    if (!waypoints) {
      waypoints = buildUnovaWaypoints(a, b, idx);
    }

    const pathD = waypoints
      .map((pt, pIdx) => `${pIdx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
      .join(" ");
    const mid = pointOnRoutePolyline(waypoints, 0.5);

    const progressRatio =
      isActiveJourney && journey
        ? journey.direction === "forward"
          ? journey.progress / Math.max(1, journey.length)
          : 1 - journey.progress / Math.max(1, journey.length)
        : 0;

    cartoRoutes.push({
      route,
      from: a,
      to: b,
      control,
      waypoints,
      pathD,
      labelX: Math.round(mid.x),
      labelY: Math.round(mid.y - 10),
      status,
      danger: route.danger,
      isActiveJourney,
      progressRatio,
      direction: journey?.direction || "forward",
    });
  }

  const allNodeList = visibleNodes.map((n) => ({
    id: n.id,
    ...nodeCoords.get(n.id)!,
  }));
  const routeMids = cartoRoutes.map((r) => ({ x: r.labelX, y: r.labelY }));
  const placedLabels: Array<{ x: number; y: number; halfW: number }> = [];

  const cartoNodes: CartographicNode[] = visibleNodes.map((node) => {
    const coords = nodeCoords.get(node.id)!;
    const { tier, radius } = tierForKind(node.kind);
    const isDiscovered =
      discoveredSet.has(node.id) || node.visibility === "discovered";
    const isSecret =
      node.visibility === "director-only" || node.visibility === "hidden";
    const isRumored = !isSecret && !isDiscovered;
    const isCurrent = currentNodeId === node.id;
    const placement = computeLabelPlacement(
      node,
      coords.x,
      coords.y,
      radius,
      allNodeList,
      routeMids,
      placedLabels,
    );
    placedLabels.push({
      x: placement.labelX,
      y: placement.labelY,
      halfW: Math.min(115, Math.max(48, node.name.length * 5.2)),
    });

    const pinColor: AtlasPinColor = isCurrent
      ? "blue"
      : isSecret
        ? "red"
        : tier === "capital"
          ? "gold"
          : isRumored
            ? "cream"
            : "green";

    return {
      node,
      x: coords.x,
      y: coords.y,
      tier,
      pinColor,
      radius,
      isCurrent,
      isRumored,
      isSecret,
      isDiscovered,
      ...placement,
    };
  });

  const particles = buildParticles(world, cartoNodes);
  const seaCreatures = buildSeaCreatures(world, cartoNodes);

  return {
    nodes: cartoNodes,
    routes: cartoRoutes,
    particles,
    seaCreatures,
    scaleMilesPer100Px: 2,
  };
}
