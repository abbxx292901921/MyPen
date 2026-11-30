import { CONTINENT_HEIGHT, CONTINENT_WIDTH, atlasCoordsToGrid } from "./continentGen";
import { themeForBiome } from "./prefabs";
import type {
  EdgeExit,
  IOGate,
  MapPlan,
  POIChunk,
  RegionBiomeGrid,
  RouteChunk,
  WorldBiomeTheme,
  WorldChunkGraph,
  WorldDefinition,
} from "./types";

function collectRouteChunkChain(
  startPlanId: string,
  mapPlans: Record<string, MapPlan>,
): MapPlan[] {
  const chain: MapPlan[] = [];
  const seen = new Set<string>();
  let curId: string | undefined = startPlanId;

  while (curId && !seen.has(curId)) {
    const plan: MapPlan | undefined = mapPlans[curId];
    if (!plan || plan.kind !== "route") break;
    seen.add(curId);
    chain.push(plan);
    const nextRouteExit: EdgeExit | undefined = (plan.exits || []).find(
      (ex) => mapPlans[ex.targetMapId]?.kind === "route" && !seen.has(ex.targetMapId),
    );
    curId = nextRouteExit?.targetMapId;
  }
  return chain;
}

function exitSideToGateSide(side: string): IOGate["side"] {
  if (side === "north" || side === "south" || side === "east" || side === "west") {
    return side;
  }
  return "vertical";
}

export function buildWorldChunkGraphAndRegionBiomeGrid(
  world: WorldDefinition,
): {
  chunkGraph: WorldChunkGraph;
  regionBiomeGrid: RegionBiomeGrid;
} {
  const pois: Record<string, POIChunk> = {};
  const routes: Record<string, RouteChunk> = {};
  const mapToChunkId = new Map<string, string>();

  for (const node of world.atlasNodes) {
    const extId = node.mapId || `${node.id}-ext`;
    const extPlan = world.mapPlans[extId];
    const districtMapIds = Object.values(world.mapPlans)
      .filter((m) => m.id !== extId && m.atlasNodeId === node.id && m.kind === "settlement")
      .map((m) => m.id);
    const subFloorMapIds = Object.values(world.mapPlans)
      .filter(
        (m) =>
          m.id !== extId &&
          m.atlasNodeId === node.id &&
          (m.kind === "interior" || Boolean(m.subFloorParentId)),
      )
      .map((m) => m.id);

    const biomeTheme: WorldBiomeTheme =
      extPlan?.biomeTheme || themeForBiome(extPlan?.biome || "harbor");

    mapToChunkId.set(extId, node.id);
    for (const districtId of districtMapIds) {
      mapToChunkId.set(districtId, node.id);
    }
    for (const subId of subFloorMapIds) {
      mapToChunkId.set(subId, node.id);
    }

    pois[node.id] = {
      id: node.id,
      atlasNodeId: node.id,
      name: node.name,
      biomeTheme,
      mapPlanId: extId,
      districtMapIds,
      subFloorMapIds,
      gates: [],
      atlasX: node.x,
      atlasY: node.y,
    };
  }

  // Extra generated route chunks (dead-end spurs and their backlinks) are part of
  // the playable graph even though they do not appear in `world.routes`.
  for (const plan of Object.values(world.mapPlans)) {
    if (plan.kind !== "route" || !plan.chunk) continue;
    if (mapToChunkId.has(plan.id)) continue;
    mapToChunkId.set(plan.id, plan.chunk.id);
  }

  for (const route of world.routes) {
    const chain = collectRouteChunkChain(route.mapPlanId, world.mapPlans);
    for (let idx = 0; idx < chain.length; idx += 1) {
      const plan = chain[idx];
      const chunkId = plan.id;
      mapToChunkId.set(plan.id, chunkId);

      const prevChunkId = idx === 0 ? route.fromId : chain[idx - 1].id;
      const nextChunkId = idx === chain.length - 1 ? route.toId : chain[idx + 1].id;

      const gates: IOGate[] = (plan.exits || []).map((ex) => {
        const targetChunkId =
          mapToChunkId.get(ex.targetMapId) ||
          (ex.targetMapId === world.mapPlans[route.fromId]?.id ? route.fromId : undefined) ||
          (ex.targetMapId === world.mapPlans[route.toId]?.id ? route.toId : undefined) ||
          ex.targetMapId;
        return {
          side: exitSideToGateSide(ex.side),
          x: ex.x,
          y: ex.y,
          targetChunkId,
          targetSpawnX: ex.targetSpawnX,
          targetSpawnY: ex.targetSpawnY,
          status: ex.gateStatus || "open",
          blockReason: ex.blockReason,
        };
      });

      routes[chunkId] = {
        id: chunkId,
        routeId: route.id,
        name: plan.name,
        biome: plan.biome,
        biomeTheme: plan.biomeTheme || themeForBiome(plan.biome),
        mapPlanId: plan.id,
        orderIndex: idx,
        fromChunkId: prevChunkId,
        toChunkId: nextChunkId,
        width: plan.width,
        height: plan.height,
        gates,
      };
    }
  }

  // Include planned spurs/dead-end route chunks in the derived chunk graph.
  const mainRouteChunkIds = new Set(Object.keys(routes));
  for (const plan of Object.values(world.mapPlans)) {
    if (plan.kind !== "route" || !plan.chunk || mainRouteChunkIds.has(plan.id)) continue;
    gates: {
      const gates: IOGate[] = (plan.exits || []).map((ex) => {
        const targetChunkId =
          mapToChunkId.get(ex.targetMapId) ||
          (ex.targetMapId === world.mapPlans[plan.chunk!.parentChunkId || ""]?.id
            ? plan.chunk!.parentChunkId
            : undefined) ||
          ex.targetMapId;
        return {
          side: exitSideToGateSide(ex.side),
          x: ex.x,
          y: ex.y,
          targetChunkId,
          targetSpawnX: ex.targetSpawnX,
          targetSpawnY: ex.targetSpawnY,
          status: ex.gateStatus || "open",
          blockReason: ex.blockReason,
        };
      });
      routes[plan.id] = {
        id: plan.chunk.id,
        routeId: plan.chunk.parentChunkId || plan.id,
        name: plan.name,
        biome: plan.biome,
        biomeTheme: plan.biomeTheme || themeForBiome(plan.biome),
        mapPlanId: plan.id,
        orderIndex: 999,
        fromChunkId: gates[0]?.targetChunkId || plan.chunk.parentChunkId || plan.id,
        toChunkId: gates[gates.length - 1]?.targetChunkId || plan.chunk.parentChunkId || plan.id,
        width: plan.width,
        height: plan.height,
        gates,
      };
    }
  }

  // Populate POI gates pointing only into adjacent RouteChunks or vertical sub-floors
  for (const node of world.atlasNodes) {
    const poi = pois[node.id];
    const extPlan = world.mapPlans[poi.mapPlanId];
    if (!extPlan) continue;
    const districtPlans = (poi.districtMapIds || [])
      .map((id) => world.mapPlans[id])
      .filter((plan): plan is MapPlan => Boolean(plan));
    for (const districtPlan of districtPlans) {
      for (const ex of districtPlan.exits || []) {
        const targetChunkId = mapToChunkId.get(ex.targetMapId) || ex.targetMapId;
        poi.gates.push({
          side: exitSideToGateSide(ex.side),
          x: ex.x,
          y: ex.y,
          targetChunkId,
          targetSpawnX: ex.targetSpawnX,
          targetSpawnY: ex.targetSpawnY,
          status: ex.gateStatus || "open",
          blockReason: ex.blockReason,
        });
      }
    }
    for (const ex of extPlan.exits || []) {
      const targetChunkId = mapToChunkId.get(ex.targetMapId) || ex.targetMapId;
      poi.gates.push({
        side: exitSideToGateSide(ex.side),
        x: ex.x,
        y: ex.y,
        targetChunkId,
        targetSpawnX: ex.targetSpawnX,
        targetSpawnY: ex.targetSpawnY,
        status: ex.gateStatus || "open",
        blockReason: ex.blockReason,
      });
    }
    // Also record cross-POI vertical gates (e.g. Harbor Watch -> Bell Vault)
    for (const subId of poi.subFloorMapIds) {
      const subPlan = world.mapPlans[subId];
      if (!subPlan) continue;
      for (const ex of subPlan.exits || []) {
        const targetChunkId = mapToChunkId.get(ex.targetMapId);
        if (targetChunkId && targetChunkId !== node.id) {
          poi.gates.push({
            side: "vertical",
            x: ex.x,
            y: ex.y,
            targetChunkId,
            targetSpawnX: ex.targetSpawnX,
            targetSpawnY: ex.targetSpawnY,
            status: ex.gateStatus || "open",
            blockReason: ex.blockReason,
          });
        }
      }
    }
  }

  const grid = world.continentGrid;
  const gridW = grid?.width || CONTINENT_WIDTH;
  const gridH = grid?.height || CONTINENT_HEIGHT;
  const biomes: WorldBiomeTheme[][] = [];

  for (let y = 0; y < gridH; y += 1) {
    const row: WorldBiomeTheme[] = [];
    for (let x = 0; x < gridW; x += 1) {
      const cell = grid?.terrain?.[y]?.[x] || "grass";
      if (cell === "water") row.push("riverland");
      else if (cell === "sand") row.push("desert-badlands");
      else if (cell === "stone" || cell === "snow") row.push("highland-cliff");
      else if (cell === "autumn" || cell === "dirt") row.push("farmland-hamlet");
      else row.push("forested-town");
    }
    biomes.push(row);
  }

  const roadPolylines: RegionBiomeGrid["roadPolylines"] = world.routes
    .filter((route) => !route.isSecret)
    .map((route) => {
      const fromNode = world.atlasNodes.find((n) => n.id === route.fromId);
      const toNode = world.atlasNodes.find((n) => n.id === route.toId);
      let points: Array<{ x: number; y: number }> = [];
      if (route.gridPath && route.gridPath.length >= 2) {
        points = route.gridPath.map((pt) => ({ x: pt.x, y: pt.y }));
      } else if (fromNode && toNode) {
        const f = atlasCoordsToGrid(fromNode.x, fromNode.y);
        const t = atlasCoordsToGrid(toNode.x, toNode.y);
        points.push(f, { x: t.x, y: f.y }, t);
      }
      const chain = collectRouteChunkChain(route.mapPlanId, world.mapPlans);
      return {
        routeId: route.id,
        points,
        chunkIds: chain.map((c) => c.id),
      };
    });

  return {
    chunkGraph: {
      rootPoiId: world.startingLocationId || world.atlasNodes[0]?.id || "root",
      pois,
      routes,
    },
    regionBiomeGrid: {
      width: gridW,
      height: gridH,
      scaleTilesPerCell: 50,
      biomes,
      roadPolylines,
    },
  };
}

export function verifyWorldChunkGraph(
  graph: WorldChunkGraph,
  mapPlans: Record<string, MapPlan>,
): string[] {
  const issues: string[] = [];

  for (const rc of Object.values(graph.routes)) {
    const plan = mapPlans[rc.mapPlanId];
    if (!plan) {
      issues.push(`Route chunk '${rc.id}' missing backing MapPlan.`);
      continue;
    }
    if (plan.width > 200 || plan.height > 200) {
      issues.push(
        `Route chunk '${rc.id}' exceeds compact 200-tile cap (${plan.width}x${plan.height}).`,
      );
    }
    // Verify bidirectional link to predecessor & successor
    for (const g of rc.gates) {
      const targetPoi = graph.pois[g.targetChunkId];
      const targetRoute = graph.routes[g.targetChunkId];
      if (!targetPoi && !targetRoute) {
        issues.push(`Route chunk '${rc.id}' gate targets unknown chunk '${g.targetChunkId}'.`);
      } else if (targetPoi) {
        const hasBack = targetPoi.gates.some((pg) => pg.targetChunkId === rc.id);
        if (!hasBack) {
          issues.push(`POI '${targetPoi.id}' missing return gate to route chunk '${rc.id}'.`);
        }
      } else if (targetRoute) {
        const hasBack = targetRoute.gates.some((rg) => rg.targetChunkId === rc.id);
        if (!hasBack) {
          issues.push(`Route chunk '${targetRoute.id}' missing return gate to '${rc.id}'.`);
        }
      }
    }
  }

  for (const poi of Object.values(graph.pois)) {
    for (const gate of poi.gates) {
      if (gate.side !== "vertical" && gate.targetChunkId !== poi.id && graph.pois[gate.targetChunkId]) {
        issues.push(
          `POI '${poi.id}' links horizontally directly to POI '${gate.targetChunkId}' without intermediate RouteChunk.`,
        );
      }
    }
  }

  return issues;
}
