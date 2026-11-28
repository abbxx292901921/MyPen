import { hashString } from "./tileMapGen";
import type {
  AtlasNode,
  AtlasNodeKind,
  BiomeId,
  JourneyState,
  RouteDefinition,
  WorldDefinition,
} from "./types";

export const ATLAS_VIEWBOX = {
  width: 1000,
  height: 640,
} as const;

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

export interface CartographicNode {
  node: AtlasNode;
  x: number;
  y: number;
  tier: SettlementTier;
  radius: number;
  isCurrent: boolean;
  isRumored: boolean;
  isSecret: boolean;
  isDiscovered: boolean;
  labelX: number;
  labelY: number;
  textAnchor: "middle" | "start" | "end";
  subLabelY: number;
}

export interface CartographicRoute {
  route: RouteDefinition;
  from: { x: number; y: number };
  to: { x: number; y: number };
  control: { x: number; y: number };
  pathD: string;
  labelX: number;
  labelY: number;
  status: RouteStatus;
  danger: RouteDefinition["danger"];
  isActiveJourney: boolean;
  progressRatio: number;
  direction: "forward" | "backward";
}

export interface TerrainRidge {
  x: number;
  y: number;
  scale: number;
}

export interface TerrainTree {
  x: number;
  y: number;
  scale: number;
}

export interface TerrainReed {
  x: number;
  y: number;
}

export interface SeaWave {
  x: number;
  y: number;
  width: number;
}

export interface FogSector {
  x: number;
  y: number;
  r: number;
  label?: string;
}

export interface AtlasCartographyLayout {
  landPaths: string[];
  bathymetryPaths: string[];
  biomePatches: Array<{ d: string; biome: "marsh" | "wood" }>;
  breakwaterPath: string | null;
  saltPanGrid: Array<{ x: number; y: number; w: number; h: number }>;
  ridges: TerrainRidge[];
  trees: TerrainTree[];
  reeds: TerrainReed[];
  waves: SeaWave[];
  fogSectors: FogSector[];
  nodes: CartographicNode[];
  routes: CartographicRoute[];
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

function smoothClosedPolygon(points: Array<{ x: number; y: number }>): string {
  if (points.length < 3) return "";
  const n = points.length;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % n];
    const midX = (p0.x + p1.x) / 2;
    const midY = (p0.y + p1.y) / 2;
    if (i === 0) {
      const prev = points[n - 1];
      const startX = (prev.x + p0.x) / 2;
      const startY = (prev.y + p0.y) / 2;
      parts.push(`M ${startX.toFixed(1)} ${startY.toFixed(1)}`);
    }
    parts.push(`Q ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`);
  }
  parts.push("Z");
  return parts.join(" ");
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

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function buildHollowHourGeography(
  nodeCoords: Map<string, { x: number; y: number }>,
): {
  landPaths: string[];
  bathymetryPaths: string[];
  biomePatches: Array<{ d: string; biome: "marsh" | "wood" }>;
  breakwaterPath: string;
  saltPanGrid: Array<{ x: number; y: number; w: number; h: number }>;
  ridges: TerrainRidge[];
  trees: TerrainTree[];
  reeds: TerrainReed[];
  waves: SeaWave[];
} {
  const mb = nodeCoords.get("marrow-bay") || { x: 240, y: 340 };
  const sw = nodeCoords.get("saltwatch-landing") || { x: 610, y: 190 };
  const gf = nodeCoords.get("glassfen-crossing") || { x: 740, y: 455 };

  // Main crescent coast wrapping Marrow Bay harbor, sweeping northeast past Saltwatch,
  // dipping north of the Glassfen tidal channel so Glassfen Crossing sits across the black fen water.
  const mainLand = smoothClosedPolygon([
    { x: 56, y: 112 },
    { x: 185, y: 84 },
    { x: 345, y: 74 },
    { x: 525, y: 70 },
    { x: 685, y: 78 },
    { x: Math.min(920, sw.x + 220), y: 108 },
    { x: 938, y: 224 },
    { x: 918, y: 332 },
    { x: gf.x + 86, y: gf.y - 84 },
    { x: gf.x - 40, y: gf.y - 76 },
    { x: gf.x - 135, y: gf.y - 16 },
    { x: (mb.x + gf.x) / 2 - 20, y: (mb.y + gf.y) / 2 + 24 },
    { x: mb.x + 92, y: mb.y + 54 },
    { x: mb.x + 6, y: mb.y + 62 },
    { x: mb.x - 76, y: mb.y + 42 },
    { x: mb.x - 128, y: mb.y + 18 },
    { x: 66, y: mb.y + 12 },
  ]);

  // Eastern marsh island across the Glassfen tidal channel
  const fenSpit = smoothClosedPolygon([
    { x: gf.x - 52, y: gf.y - 38 },
    { x: gf.x + 82, y: gf.y - 46 },
    { x: gf.x + 124, y: gf.y + 32 },
    { x: gf.x + 22, y: gf.y + 78 },
    { x: gf.x - 72, y: gf.y + 34 },
  ]);

  // Bathymetry outer shelf curves along the bay
  const outerBathymetry = smoothClosedPolygon([
    { x: 40, y: 88 },
    { x: 958, y: 66 },
    { x: 958, y: 556 },
    { x: gf.x - 120, y: gf.y + 106 },
    { x: mb.x + 48, y: mb.y + 114 },
    { x: mb.x - 144, y: mb.y + 92 },
    { x: 42, y: mb.y + 44 },
  ]);

  // Coastal marsh & pine patches near routes
  const marshPatch = smoothClosedPolygon([
    { x: mb.x + 118, y: mb.y - 78 },
    { x: sw.x - 36, y: sw.y + 16 },
    { x: sw.x + 68, y: sw.y + 92 },
    { x: mb.x + 210, y: mb.y - 4 },
  ]);

  const woodPatch = smoothClosedPolygon([
    { x: mb.x + 115, y: mb.y + 10 },
    { x: (mb.x + gf.x) / 2 + 54, y: (mb.y + gf.y) / 2 - 42 },
    { x: gf.x - 86, y: gf.y - 36 },
    { x: (mb.x + gf.x) / 2 - 46, y: (mb.y + gf.y) / 2 + 34 },
  ]);

  // Seawall breakwater curving toward the outer reef, clear of the uncharted fog ring
  const breakwaterPath = `M ${mb.x - 88} ${mb.y + 34} Q ${mb.x - 106} ${mb.y + 78} ${mb.x - 56} ${mb.y + 92}`;

  const saltPanGrid = [
    { x: sw.x + 64, y: sw.y - 26, w: 32, h: 18 },
    { x: sw.x + 102, y: sw.y - 26, w: 32, h: 18 },
    { x: sw.x + 64, y: sw.y - 2, w: 32, h: 18 },
    { x: sw.x + 102, y: sw.y - 2, w: 32, h: 18 },
  ];

  const ridges: TerrainRidge[] = [
    { x: 132, y: 162, scale: 1.05 },
    { x: 176, y: 146, scale: 0.9 },
    { x: 222, y: 166, scale: 0.95 },
    { x: 356, y: 132, scale: 1.0 },
    { x: 404, y: 120, scale: 0.88 },
    { x: 785, y: 152, scale: 1.0 },
    { x: 830, y: 174, scale: 0.85 },
  ];

  const trees: TerrainTree[] = [
    { x: 372, y: 398, scale: 1 },
    { x: 398, y: 414, scale: 0.85 },
    { x: 504, y: 354, scale: 0.95 },
    { x: 554, y: 468, scale: 1.0 },
    { x: 582, y: 454, scale: 0.86 },
    { x: 274, y: 196, scale: 0.9 },
    { x: 782, y: 278, scale: 0.92 },
  ];

  const reeds: TerrainReed[] = [
    { x: 446, y: 270 },
    { x: 518, y: 236 },
    { x: 640, y: 316 },
    { x: 678, y: 486 },
    { x: 794, y: 496 },
  ];

  const waves: SeaWave[] = [
    { x: 86, y: 468, width: 44 },
    { x: 288, y: 544, width: 52 },
    { x: 422, y: 512, width: 40 },
    { x: 522, y: 566, width: 48 },
    { x: 112, y: 574, width: 38 },
  ];

  return {
    landPaths: [mainLand, fenSpit],
    bathymetryPaths: [outerBathymetry],
    biomePatches: [
      { d: marshPatch, biome: "marsh" },
      { d: woodPatch, biome: "wood" },
    ],
    breakwaterPath,
    saltPanGrid,
    ridges,
    trees,
    reeds,
    waves,
  };
}

function buildProceduralGeography(
  world: WorldDefinition,
  landNodes: AtlasNode[],
  nodeCoords: Map<string, { x: number; y: number }>,
): {
  landPaths: string[];
  bathymetryPaths: string[];
  biomePatches: Array<{ d: string; biome: "marsh" | "wood" }>;
  breakwaterPath: string | null;
  saltPanGrid: Array<{ x: number; y: number; w: number; h: number }>;
  ridges: TerrainRidge[];
  trees: TerrainTree[];
  reeds: TerrainReed[];
  waves: SeaWave[];
} {
  const rng = makeRng(world.seed || hashString(world.id));
  const pointsAnchor =
    landNodes.length > 0
      ? landNodes.map((n) => nodeCoords.get(n.id) || { x: n.x, y: n.y })
      : [{ x: 500, y: 320 }];

  const cx =
    pointsAnchor.reduce((sum, p) => sum + p.x, 0) / Math.max(1, pointsAnchor.length);
  const cy =
    pointsAnchor.reduce((sum, p) => sum + p.y, 0) / Math.max(1, pointsAnchor.length);

  // Build radial coastal perimeter enclosing all land nodes with organic bays/peninsulas
  const sectors = 16;
  const landPts: Array<{ x: number; y: number }> = [];
  const bathPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < sectors; i++) {
    const theta = (i / sectors) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    let maxProj = 155;
    for (const p of pointsAnchor) {
      const vx = p.x - cx;
      const vy = p.y - cy;
      const dist = Math.hypot(vx, vy);
      const align = dist > 1 ? (vx * cos + vy * sin) / dist : 0;
      if (align > 0.25) {
        maxProj = Math.max(maxProj, dist * align + 96);
      }
    }

    const jitter = 0.88 + rng() * 0.24;
    const r = Math.min(430, maxProj * jitter);
    const px = Math.max(46, Math.min(954, cx + cos * r));
    const py = Math.max(46, Math.min(594, cy + sin * Math.min(265, r * 0.72)));
    landPts.push({ x: px, y: py });

    const br = r + 34;
    bathPts.push({
      x: Math.max(30, Math.min(970, cx + cos * br)),
      y: Math.max(30, Math.min(610, cy + sin * Math.min(285, br * 0.75))),
    });
  }

  const avoidNodes = (x: number, y: number, minDist = 72) =>
    pointsAnchor.every((p) => distSq(x, y, p.x, p.y) > minDist * minDist);

  const ridges: TerrainRidge[] = [];
  const trees: TerrainTree[] = [];
  const reeds: TerrainReed[] = [];

  const dominantBiome: BiomeId = world.routes[0]?.biome || "coastal-marsh";

  for (let i = 0; i < 16; i++) {
    const x = 130 + rng() * 740;
    const y = 95 + rng() * 430;
    if (!avoidNodes(x, y, 74)) continue;
    // Keep roughly inside inner span
    if (distSq(x, y, cx, cy) > 330 * 330) continue;
    if (i % 3 === 0) {
      ridges.push({ x: Math.round(x), y: Math.round(y), scale: 0.85 + rng() * 0.25 });
    } else if (dominantBiome.includes("wood")) {
      trees.push({ x: Math.round(x), y: Math.round(y), scale: 0.85 + rng() * 0.22 });
    } else {
      reeds.push({ x: Math.round(x), y: Math.round(y) });
    }
  }

  const waves: SeaWave[] = [
    { x: 92, y: 552, width: 42 },
    { x: 842, y: 556, width: 44 },
    { x: 112, y: 108, width: 38 },
  ];

  return {
    landPaths: [smoothClosedPolygon(landPts)],
    bathymetryPaths: [smoothClosedPolygon(bathPts)],
    biomePatches: [],
    breakwaterPath: null,
    saltPanGrid: [],
    ridges,
    trees,
    reeds,
    waves,
  };
}

export function computeLabelPlacement(
  node: AtlasNode,
  x: number,
  y: number,
  radius: number,
  allCoords: Array<{ id: string; x: number; y: number }>,
  routeMids: Array<{ x: number; y: number }>,
): { labelX: number; labelY: number; textAnchor: "middle" | "start" | "end"; subLabelY: number } {
  const candidates: Array<{
    dx: number;
    dy: number;
    anchor: "middle" | "start" | "end";
    bias: number;
  }> = [
    { dx: 0, dy: radius + 24, anchor: "middle", bias: 0 },
    { dx: 0, dy: -(radius + 22), anchor: "middle", bias: 6 },
    { dx: radius + 16, dy: -2, anchor: "start", bias: 14 },
    { dx: -(radius + 16), dy: -2, anchor: "end", bias: 16 },
  ];

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const lx = x + cand.dx;
    const ly = y + cand.dy;
    let score = -cand.bias;

    // Penalize out-of-frame edges (especially considering wide names)
    const approxHalfW = Math.min(115, Math.max(48, node.name.length * 5.2));
    if (cand.anchor === "middle") {
      if (lx - approxHalfW < 36 || lx + approxHalfW > 964) score -= 500;
    } else if (cand.anchor === "start") {
      if (lx + approxHalfW * 1.8 > 964) score -= 500;
    } else {
      if (lx - approxHalfW * 1.8 < 36) score -= 500;
    }
    if (ly < 54 || ly > 596) score -= 500;

    // Penalize proximity to other nodes or route labels
    for (const other of allCoords) {
      if (other.id === node.id) continue;
      const d = Math.hypot(lx - other.x, ly - other.y);
      if (d < 92) score -= (92 - d) * 4;
    }
    for (const mid of routeMids) {
      const d = Math.hypot(lx - mid.x, ly - mid.y);
      if (d < 64) score -= (64 - d) * 3;
    }

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return {
    labelX: Math.round(x + best.dx),
    labelY: Math.round(y + best.dy),
    textAnchor: best.anchor,
    subLabelY: Math.round(y + best.dy + 17),
  };
}

export function buildAtlasCartographyLayout({
  world,
  visibleNodes,
  discoveredIds,
  currentNodeId,
  journey,
  directorOverlay,
  dragPos,
}: {
  world: WorldDefinition;
  visibleNodes: AtlasNode[];
  discoveredIds: string[];
  currentNodeId: string;
  journey: JourneyState | null;
  directorOverlay: boolean;
  dragPos?: { nodeId: string; x: number; y: number } | null;
}): AtlasCartographyLayout {
  const discoveredSet = new Set(discoveredIds);
  const visibleNodeMap = new Map<string, AtlasNode>();
  const nodeCoords = new Map<string, { x: number; y: number }>();

  for (const node of visibleNodes) {
    visibleNodeMap.set(node.id, node);
    const x = dragPos && dragPos.nodeId === node.id ? dragPos.x : node.x;
    const y = dragPos && dragPos.nodeId === node.id ? dragPos.y : node.y;
    nodeCoords.set(node.id, { x, y });
  }

  // Compute curved routes first so label placement can avoid route midpoints
  const cartoRoutes: CartographicRoute[] = [];
  for (let idx = 0; idx < world.routes.length; idx++) {
    const route = world.routes[idx];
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

    // Gentle deterministic curve away from straight axis
    const sign = idx % 2 === 0 ? -1 : 1;
    const arch = Math.min(48, Math.max(20, len * 0.12)) * sign;
    const control = {
      x: Math.round((a.x + b.x) / 2 + nx * arch),
      y: Math.round((a.y + b.y) / 2 + ny * arch),
    };

    const isActiveJourney = journey?.routeId === route.id;
    const endpointsSecret =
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

    const mid = pointOnRouteCurve({ from: a, to: b, control }, 0.5);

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
      pathD: `M ${a.x} ${a.y} Q ${control.x} ${control.y} ${b.x} ${b.y}`,
      labelX: Math.round(mid.x),
      labelY: Math.round(mid.y + 4),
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

  const cartoNodes: CartographicNode[] = visibleNodes.map((node) => {
    const coords = nodeCoords.get(node.id)!;
    const { tier, radius } = tierForKind(node.kind);
    const isDiscovered =
      discoveredSet.has(node.id) || node.visibility === "discovered";
    const isSecret =
      node.visibility === "director-only" || node.visibility === "hidden";
    const isRumored = !isSecret && !isDiscovered;
    const placement = computeLabelPlacement(
      node,
      coords.x,
      coords.y,
      radius,
      allNodeList,
      routeMids,
    );

    return {
      node,
      x: coords.x,
      y: coords.y,
      tier,
      radius,
      isCurrent: currentNodeId === node.id,
      isRumored,
      isSecret,
      isDiscovered,
      ...placement,
    };
  });

  // Fog / Unmapped treatments:
  // 1) Rumored or locked nodes carry soft fog shrouds around their pin
  // 2) Hidden/director-only nodes that are NOT currently shown cast an "Uncharted Waters" veil
  const fogSectors: FogSector[] = [];
  for (const cn of cartoNodes) {
    if (cn.isRumored) {
      fogSectors.push({ x: cn.x, y: cn.y, r: 74 });
    }
  }
  const hiddenCount = world.atlasNodes.filter(
    (n) => !visibleNodeMap.has(n.id),
  ).length;
  if (hiddenCount > 0 && !directorOverlay) {
    const hiddenSample = world.atlasNodes.find((n) => !visibleNodeMap.has(n.id));
    if (hiddenSample) {
      fogSectors.push({
        x: Math.max(90, Math.min(910, hiddenSample.x)),
        y: Math.max(90, Math.min(550, hiddenSample.y)),
        r: 86,
        label: "Uncharted Shoals",
      });
    }
  }

  const isHollowHour =
    world.id === "the-hollow-hour" ||
    (nodeCoords.has("marrow-bay") && nodeCoords.has("saltwatch-landing"));

  const geo = isHollowHour
    ? buildHollowHourGeography(nodeCoords)
    : buildProceduralGeography(
        world,
        visibleNodes.filter((n) => n.kind !== "dungeon"),
        nodeCoords,
      );

  return {
    ...geo,
    fogSectors,
    nodes: cartoNodes,
    routes: cartoRoutes,
    scaleMilesPer100Px: 2,
  };
}
