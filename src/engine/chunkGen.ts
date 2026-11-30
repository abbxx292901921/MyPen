import {
  CONTINENT_CELL_H,
  CONTINENT_CELL_W,
  CONTINENT_HEIGHT,
  CONTINENT_WIDTH,
  atlasCoordsToGrid,
} from "./continentGen";
import { themeForBiome } from "./prefabs";
import type {
  ChunkAtlasNode,
  ChunkMetadata,
  ChunkNodeKind,
  ChunkWaterFeature,
  EdgeExit,
  IOGate,
  MapPlan,
  RouteChunkTemplate,
  WorldBiomeTheme,
  WorldChunkAtlas,
  WorldDefinition,
} from "./types";

export interface ChunkBiomeDefinition {
  id: WorldBiomeTheme;
  label: string;
  routeTemplates: readonly RouteChunkTemplate[];
  treeDensity: number;
  brookChance: number;
  mountainChance: number;
}

// Biomes are data, not branches in the route generator. New biome content can be
// added here and in template registries without changing world/chunk planning.
export const CHUNK_BIOME_REGISTRY: Record<WorldBiomeTheme, ChunkBiomeDefinition> = {
  "forested-town": {
    id: "forested-town",
    label: "Forest",
    routeTemplates: ["straight", "elbow", "zigzag", "junction", "waterside"],
    treeDensity: 0.14,
    brookChance: 0.16,
    mountainChance: 0.06,
  },
  "farmland-hamlet": {
    id: "farmland-hamlet",
    label: "Farmland",
    routeTemplates: ["straight", "elbow", "junction", "waterside"],
    treeDensity: 0.08,
    brookChance: 0.12,
    mountainChance: 0.04,
  },
  "highland-cliff": {
    id: "highland-cliff",
    label: "Highlands",
    routeTemplates: ["elbow", "zigzag", "highland_pass", "waterside"],
    treeDensity: 0.07,
    brookChance: 0.1,
    mountainChance: 0.8,
  },
  riverland: {
    id: "riverland",
    label: "Riverland",
    routeTemplates: ["straight", "elbow", "junction", "waterside"],
    treeDensity: 0.1,
    brookChance: 0.32,
    mountainChance: 0.05,
  },
  "capital-city": {
    id: "capital-city",
    label: "City outskirts",
    routeTemplates: ["straight", "elbow", "junction", "waterside"],
    treeDensity: 0.07,
    brookChance: 0.12,
    mountainChance: 0.03,
  },
  "desert-badlands": {
    id: "desert-badlands",
    label: "Badlands",
    routeTemplates: ["straight", "elbow", "zigzag", "highland_pass"],
    treeDensity: 0.04,
    brookChance: 0.04,
    mountainChance: 0.38,
  },
};

export const ROUTE_TEMPLATE_REGISTRY: Record<
  RouteChunkTemplate,
  { label: string; minWidth: number; maxTurns: number; deadEnd: boolean }
> = {
  straight: { label: "Straight shot", minWidth: 2, maxTurns: 1, deadEnd: false },
  elbow: { label: "Staggered elbows", minWidth: 2, maxTurns: 3, deadEnd: false },
  zigzag: { label: "Orthogonal switchbacks", minWidth: 2, maxTurns: 5, deadEnd: false },
  junction: { label: "Branch junction", minWidth: 2, maxTurns: 3, deadEnd: false },
  dead_end: { label: "Destination dead end", minWidth: 2, maxTurns: 3, deadEnd: true },
  waterside: { label: "Waterside passage", minWidth: 2, maxTurns: 3, deadEnd: false },
  highland_pass: { label: "Highland pass", minWidth: 2, maxTurns: 5, deadEnd: false },
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function routeChain(startId: string, plans: Record<string, MapPlan>): MapPlan[] {
  const result: MapPlan[] = [];
  const seen = new Set<string>();
  let id: string | undefined = startId;
  while (id && !seen.has(id)) {
    const plan: MapPlan | undefined = plans[id];
    if (!plan || plan.kind !== "route") break;
    seen.add(id);
    result.push(plan);
    id = (plan.exits || []).find(
      (ex) => plans[ex.targetMapId]?.kind === "route" && !seen.has(ex.targetMapId),
    )?.targetMapId;
  }
  return result;
}

function terrainAt(world: WorldDefinition, gx: number, gy: number) {
  const grid = world.continentGrid;
  if (!grid) return "grass" as const;
  const x = clampInt(gx, 0, grid.width - 1);
  const y = clampInt(gy, 0, grid.height - 1);
  return grid.terrain[y]?.[x] || "grass";
}

function chooseWaterFeature(
  world: WorldDefinition,
  plan: MapPlan,
  gx: number,
  gy: number,
): ChunkWaterFeature {
  const terrain = terrainAt(world, gx, gy);
  if (terrain === "water") {
    let waterNeighbors = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (terrainAt(world, gx + dx, gy + dy) === "water") waterNeighbors += 1;
    }
    return waterNeighbors >= 3 ? "lake" : "river";
  }
  if (plan.chunk?.waterFeature && plan.chunk.waterFeature !== "none") {
    return plan.chunk.waterFeature;
  }
  const biome = CHUNK_BIOME_REGISTRY[plan.biomeTheme || themeForBiome(plan.biome)];
  const roll = (hash(`${world.seed}:${plan.id}:water`) % 1000) / 1000;
  if (roll < biome.brookChance * 0.28) return "pond";
  if (roll < biome.brookChance) return "brook";
  return "none";
}

function chooseMountainInfluence(world: WorldDefinition, plan: MapPlan, gx: number, gy: number) {
  const terrain = terrainAt(world, gx, gy);
  if (terrain === "stone" || terrain === "snow") return 0.92;
  if (plan.chunk?.mountainInfluence) return plan.chunk.mountainInfluence;
  const biome = CHUNK_BIOME_REGISTRY[plan.biomeTheme || themeForBiome(plan.biome)];
  const roll = (hash(`${world.seed}:${plan.id}:mountain`) % 1000) / 1000;
  if (roll < biome.mountainChance) return 0.45 + ((hash(plan.id) % 40) / 100);
  return 0;
}

function chooseTemplate(
  plan: MapPlan,
  water: ChunkWaterFeature,
  mountain: number,
  index: number,
): RouteChunkTemplate {
  if (plan.chunk?.template) return plan.chunk.template;
  if ((plan.exits || []).length > 2) return "junction";
  if (mountain >= 0.55) return "highland_pass";
  if (water === "river" || water === "lake" || water === "brook") return "waterside";
  const biome = CHUNK_BIOME_REGISTRY[plan.biomeTheme || themeForBiome(plan.biome)];
  const options = biome.routeTemplates.filter((t) => t !== "dead_end");
  return options[(hash(`${plan.id}:${index}`) + index) % options.length] || "elbow";
}

function nodeKindForPlan(plan: MapPlan, cityGroupIds: Set<string>): ChunkNodeKind {
  if (plan.biome === "cave") return "cave";
  if (plan.biome === "dungeon") return "dungeon";
  if (plan.kind === "route") return "route";
  if (cityGroupIds.has(plan.atlasNodeId || "")) return "city";
  return "poi";
}

function toGate(exit: EdgeExit, targetChunkId: string): IOGate {
  return {
    side:
      exit.side === "north" || exit.side === "south" || exit.side === "east" || exit.side === "west"
        ? exit.side
        : "vertical",
    x: exit.x,
    y: exit.y,
    targetChunkId,
    targetSpawnX: exit.targetSpawnX,
    targetSpawnY: exit.targetSpawnY,
    status: exit.gateStatus || "open",
    blockReason: exit.blockReason,
  };
}

function appendManhattan(
  out: Array<{ x: number; y: number }>,
  a: { x: number; y: number },
  b: { x: number; y: number },
  horizontalFirst: boolean,
  width: number,
  height: number,
): void {
  const push = (x: number, y: number) => {
    const point = { x: clampInt(x, 0, width - 1), y: clampInt(y, 0, height - 1) };
    const last = out[out.length - 1];
    if (!last || last.x !== point.x || last.y !== point.y) out.push(point);
  };
  let x = a.x;
  let y = a.y;
  push(x, y);
  const walkX = () => {
    while (x !== b.x) {
      x += Math.sign(b.x - x);
      push(x, y);
    }
  };
  const walkY = () => {
    while (y !== b.y) {
      y += Math.sign(b.y - y);
      push(x, y);
    }
  };
  if (horizontalFirst) {
    walkX();
    walkY();
  } else {
    walkY();
    walkX();
  }
}

function denseRouteCells(
  world: WorldDefinition,
  route: WorldDefinition["routes"][number],
  a: { x: number; y: number },
  b: { x: number; y: number },
  minimumCells: number,
): Array<{ x: number; y: number }> {
  const width = world.continentGrid?.width || CONTINENT_WIDTH;
  const height = world.continentGrid?.height || CONTINENT_HEIGHT;
  const out: Array<{ x: number; y: number }> = [];
  const raw = route.gridPath && route.gridPath.length >= 2 ? route.gridPath : [a, b];
  const points = [a, ...raw, b];
  for (let i = 0; i < points.length - 1; i += 1) {
    appendManhattan(out, points[i], points[i + 1], (hash(`${route.id}:${i}`) & 1) === 0, width, height);
  }

  // Very short atlas links still need one cell per playable chunk. Add an
  // explicit scenic detour instead of stacking several chunks on one square.
  let detour = 0;
  while (out.length < minimumCells && detour < 5) {
    detour += 1;
    const end = out[out.length - 1];
    const before = out[Math.max(0, out.length - 2)];
    const side = (hash(`${route.id}:detour:${detour}`) & 1) === 0 ? 1 : -1;
    const horizontal = before.y === end.y;
    const mid = {
      x: clampInt(end.x + (horizontal ? 0 : side * (2 + detour)), 1, width - 2),
      y: clampInt(end.y + (horizontal ? side * (2 + detour) : 0), 1, height - 2),
    };
    out.pop();
    appendManhattan(out, before, mid, horizontal, width, height);
    appendManhattan(out, mid, end, !horizontal, width, height);
  }
  return out;
}

export function buildWorldChunkAtlas(world: WorldDefinition): WorldChunkAtlas {
  const width = world.continentGrid?.width || CONTINENT_WIDTH;
  const height = world.continentGrid?.height || CONTINENT_HEIGHT;
  const chunks: Record<string, ChunkAtlasNode> = {};
  const mapToChunk = new Map<string, string>();
  const cityGroups: WorldChunkAtlas["cityGroups"] = {};
  const cityNodeIds = new Set(
    world.atlasNodes
      .filter(
        (node) =>
          node.kind === "city" ||
          world.mapPlans[node.mapId || ""]?.biomeTheme === "capital-city",
      )
      .map((node) => node.id),
  );

  for (const node of world.atlasNodes) {
    cityGroups[node.id] = {
      id: node.id,
      name: node.name,
      atlasNodeId: node.id,
      chunkIds: [],
      waterfront: false,
    };
  }

  const allPlans = Object.values(world.mapPlans);
  const routePlans = new Set<string>();
  for (const route of world.routes) {
    for (const plan of routeChain(route.mapPlanId, world.mapPlans)) routePlans.add(plan.id);
  }

  // POIs, city districts, routes, and explicitly planned interiors all share one
  // coordinate space. Interior nodes additionally retain their parent gate.
  for (const plan of allPlans) {
    const isPoi = plan.kind === "settlement" || (plan.atlasNodeId && plan.kind === "interior");
    const isRoute = routePlans.has(plan.id);
    const isExtraRoute = plan.kind === "route" && !routePlans.has(plan.id) && plan.chunk;
    const isGreybox = plan.biome === "cave" || plan.biome === "dungeon";
    if (!isPoi && !isRoute && !isExtraRoute && !isGreybox) continue;
    if (plan.kind === "interior" && !isGreybox && !cityNodeIds.has(plan.atlasNodeId || "")) {
      continue;
    }
    if (plan.kind === "interior" && !isGreybox) continue;

    const atlasNode = world.atlasNodes.find((node) => node.id === plan.atlasNodeId);
    const base = atlasNode ? atlasCoordsToGrid(atlasNode.x, atlasNode.y) : { x: 2, y: 2 };
    const old = plan.chunk;
    const gridX = clampInt(old?.gridX ?? base.x, 0, width - 1);
    const gridY = clampInt(old?.gridY ?? base.y, 0, height - 1);
    const water = plan.kind === "route" ? chooseWaterFeature(world, plan, gridX, gridY) : old?.waterFeature || "none";
    const mountain = plan.kind === "route" ? chooseMountainInfluence(world, plan, gridX, gridY) : old?.mountainInfluence || 0;
    const kind = nodeKindForPlan(plan, cityNodeIds);
    const chunkId = old?.id || plan.id;
    const metadata: ChunkMetadata = {
      id: chunkId,
      gridX,
      gridY,
      biomeTheme: plan.biomeTheme || themeForBiome(plan.biome),
      template: plan.kind === "route" ? chooseTemplate(plan, water, mountain, 0) : undefined,
      waterFeature: water,
      mountainInfluence: mountain,
      cityGroupId: old?.cityGroupId || (kind === "city" ? plan.atlasNodeId || undefined : undefined),
      district: old?.district,
      purpose: old?.purpose,
      parentChunkId: old?.parentChunkId,
      cells: old?.cells || [{ x: gridX, y: gridY }],
      orderIndex: old?.orderIndex,
      chainLength: old?.chainLength,
    };
    chunks[chunkId] = {
      ...metadata,
      kind,
      name: plan.name,
      mapPlanId: plan.id,
      atlasNodeId: plan.atlasNodeId || undefined,
      routeId: world.routes.find((route) => routeChain(route.mapPlanId, world.mapPlans).some((p) => p.id === plan.id))?.id,
      gates: [],
    };
    mapToChunk.set(plan.id, chunkId);

    if (kind === "city" && plan.atlasNodeId) {
      const group = cityGroups[plan.atlasNodeId];
      if (group && !group.chunkIds.includes(chunkId)) group.chunkIds.push(chunkId);
      if (group && (water !== "none" || plan.biome === "harbor")) group.waterfront = true;
    }
  }

  // Route chains own continuous coverage cells from POI to POI. A long atlas
  // segment remains visibly attached even when one playable chunk spans it.
  for (const route of world.routes) {
    const chain = routeChain(route.mapPlanId, world.mapPlans);
    const from = world.atlasNodes.find((node) => node.id === route.fromId);
    const to = world.atlasNodes.find((node) => node.id === route.toId);
    if (!from || !to || chain.length === 0) continue;
    const a = atlasCoordsToGrid(from.x, from.y);
    const b = atlasCoordsToGrid(to.x, to.y);
    const dense = denseRouteCells(world, route, a, b, chain.length + 2);
    chain.forEach((plan, index) => {
      const chunk = chunks[plan.id];
      if (!chunk) return;
      const startIndex = Math.floor((index * (dense.length - 1)) / chain.length);
      const endIndex = Math.floor(((index + 1) * (dense.length - 1)) / chain.length);
      const cells = dense.slice(startIndex, Math.max(startIndex + 2, endIndex + 1));
      const anchor = cells[Math.min(cells.length - 1, Math.max(0, Math.floor(cells.length / 2)))];
      chunk.cells = cells;
      chunk.orderIndex = index;
      chunk.chainLength = chain.length;
      chunk.gridX = clampInt(anchor.x, 0, width - 1);
      chunk.gridY = clampInt(anchor.y, 0, height - 1);
      const featureCell =
        cells.find((cell) => terrainAt(world, cell.x, cell.y) === "water") ||
        cells.find((cell) => terrainAt(world, cell.x, cell.y) === "stone" || terrainAt(world, cell.x, cell.y) === "snow") ||
        anchor;
      chunk.waterFeature = chooseWaterFeature(world, plan, featureCell.x, featureCell.y);
      chunk.mountainInfluence = chooseMountainInfluence(world, plan, featureCell.x, featureCell.y);
      chunk.template = chooseTemplate(plan, chunk.waterFeature, chunk.mountainInfluence, index);
    });
  }

  for (const chunk of Object.values(chunks)) {
    const plan = world.mapPlans[chunk.mapPlanId];
    chunk.gates = (plan?.exits || [])
      .map((ex) => {
        const target = mapToChunk.get(ex.targetMapId);
        return target ? toGate(ex, target) : null;
      })
      .filter((gate): gate is IOGate => Boolean(gate));
  }

  const waterChunks = Object.values(chunks).filter((chunk) => chunk.waterFeature !== "none");
  const mountainChunks = Object.values(chunks).filter((chunk) => chunk.mountainInfluence >= 0.45);
  const hydrology: WorldChunkAtlas["hydrology"] = [];
  const lakeIds = waterChunks.filter((c) => c.waterFeature === "lake").map((c) => c.id);
  if (lakeIds.length) hydrology.push({ id: "lake-system", kind: "lake", chunkIds: lakeIds });
  const riverIds = waterChunks.filter((c) => c.waterFeature === "river").map((c) => c.id);
  if (riverIds.length) hydrology.push({ id: "main-river", kind: "river", chunkIds: riverIds });
  const tributaryIds = waterChunks.filter((c) => c.waterFeature === "brook" || c.waterFeature === "pond").map((c) => c.id);
  if (tributaryIds.length) hydrology.push({ id: "tributaries", kind: "tributary", chunkIds: tributaryIds });

  return {
    version: 1,
    seed: world.seed,
    width,
    height,
    chunks,
    cityGroups: Object.fromEntries(Object.entries(cityGroups).filter(([, group]) => group.chunkIds.length > 1)),
    hydrology,
    mountainRanges: mountainChunks.length
      ? [{ id: "ridge-system", name: "The Chunked Ridge", chunkIds: mountainChunks.map((c) => c.id) }]
      : [],
  };
}

function insideForExit(plan: MapPlan, exit: EdgeExit) {
  if (exit.side === "west") return { x: Math.min(2, plan.width - 1), y: exit.y };
  if (exit.side === "east") return { x: Math.max(0, plan.width - 3), y: exit.y };
  if (exit.side === "north") return { x: exit.x, y: Math.min(2, plan.height - 1) };
  if (exit.side === "south") return { x: exit.x, y: Math.max(0, plan.height - 3) };
  return { x: exit.x, y: exit.y };
}

// Move only route gates. Settlement/door positions stay stable, then all links
// are synchronized in a second pass so opposite chunks no longer mirror by rote.
export function varyRouteGatePositions(plans: Record<string, MapPlan>, seed: number): void {
  const routePlans = Object.values(plans).filter((plan) => plan.kind === "route" && plan.chunk);
  for (const plan of routePlans) {
    (plan.exits || []).forEach((exit, index) => {
      if (exit.side === "door") return;
      const h = hash(`${seed}:${plan.id}:${exit.side}:${index}`);
      const offsets = [0.22, 0.68, 0.4, 0.78, 0.32];
      const t = offsets[(h + index) % offsets.length];
      if (exit.side === "west" || exit.side === "east") {
        exit.x = exit.side === "west" ? 0 : plan.width - 1;
        exit.y = clampInt(plan.height * t, 4, plan.height - 5);
      } else {
        exit.y = exit.side === "north" ? 0 : plan.height - 1;
        exit.x = clampInt(plan.width * t, 4, plan.width - 5);
      }
    });
  }

  for (const plan of Object.values(plans)) {
    for (const exit of plan.exits || []) {
      const target = plans[exit.targetMapId];
      if (!target) continue;
      const reciprocal = (target.exits || []).find((ex) => ex.targetMapId === plan.id);
      if (reciprocal) {
        const spawn = insideForExit(target, reciprocal);
        exit.targetSpawnX = spawn.x;
        exit.targetSpawnY = spawn.y;
      }
    }
    if (plan.kind === "route" && plan.exits?.[0]) {
      plan.spawn = insideForExit(plan, plan.exits[0]);
    }
  }
}

// Attach semantic planning data to plans. Plans without this metadata continue
// through the legacy generator, which is important for old saves/imports.
export function planWorldChunks(world: WorldDefinition): WorldDefinition {
  const mapPlans: Record<string, MapPlan> = Object.fromEntries(
    Object.entries(world.mapPlans).map(([id, plan]) => [id, { ...plan, exits: (plan.exits || []).map((ex) => ({ ...ex })) }]),
  );
  const draft: WorldDefinition = { ...world, mapPlans };
  let atlas = buildWorldChunkAtlas(draft);
  for (const chunk of Object.values(atlas.chunks)) {
    const plan = mapPlans[chunk.mapPlanId];
    if (!plan) continue;
    const { kind: _kind, name: _name, mapPlanId: _mapPlanId, gates: _gates, atlasNodeId: _atlasNodeId, routeId: _routeId, ...metadata } = chunk;
    plan.chunk = metadata;
    if (plan.kind === "route") {
      plan.biomeTheme = chunk.biomeTheme;
    }
  }
  varyRouteGatePositions(mapPlans, world.seed);
  atlas = buildWorldChunkAtlas({ ...draft, mapPlans });
  return { ...draft, mapPlans, chunkAtlas: atlas };
}
