import { GENERATOR_VERSION } from "./config";
import { atlasCoordsToGrid } from "./continentGen";
import { planWorldChunks } from "./chunkGen";
import { planSettlementBuildings } from "./prefabs";
import type { ChunkMetadata, EdgeExit, MapPlan, WorldDefinition } from "./types";

function clonePlan(plan: MapPlan): MapPlan {
  return {
    ...plan,
    pois: (plan.pois || []).map((poi) => ({ ...poi })),
    npcs: (plan.npcs || []).map((npc) => ({ ...npc })),
    critters: (plan.critters || []).map((critter) => ({ ...critter })),
    exits: (plan.exits || []).map((exit) => ({ ...exit })),
    buildings: (plan.buildings || []).map((building) => ({ ...building })),
    hazards: (plan.hazards || []).map((hazard) => ({ ...hazard })),
  };
}

function clonePlans(plans: Record<string, MapPlan>): Record<string, MapPlan> {
  const out: Record<string, MapPlan> = {};
  for (const [id, plan] of Object.entries(plans)) out[id] = clonePlan(plan);
  return out;
}

function syncLink(plans: Record<string, MapPlan>, fromId: string, toId: string): void {
  const from = plans[fromId];
  const to = plans[toId];
  if (!from || !to) return;
  const forward = (from.exits || []).find((exit) => exit.targetMapId === toId);
  const back = (to.exits || []).find((exit) => exit.targetMapId === fromId);
  if (forward && back) {
    const fromSpawn = inside(back, to);
    const toSpawn = inside(forward, from);
    forward.targetSpawnX = fromSpawn.x;
    forward.targetSpawnY = fromSpawn.y;
    back.targetSpawnX = toSpawn.x;
    back.targetSpawnY = toSpawn.y;
    return;
  }
  if (forward) {
    const spawn = inside(forward, from);
    forward.targetSpawnX = spawn.x;
    forward.targetSpawnY = spawn.y;
  }
  if (back) {
    const spawn = inside(back, to);
    back.targetSpawnX = spawn.x;
    back.targetSpawnY = spawn.y;
  }
}

function inside(exit: EdgeExit, plan: MapPlan) {
  if (exit.side === "west") return { x: 2, y: exit.y };
  if (exit.side === "east") return { x: Math.max(0, plan.width - 3), y: exit.y };
  if (exit.side === "north") return { x: exit.x, y: 2 };
  if (exit.side === "south") return { x: exit.x, y: Math.max(0, plan.height - 3) };
  return { x: exit.x, y: exit.y };
}

function connectDistricts(
  plans: Record<string, MapPlan>,
  from: MapPlan,
  fromSide: EdgeExit["side"],
  fromCoord: { x: number; y: number },
  to: MapPlan,
  toSide: EdgeExit["side"],
  toCoord: { x: number; y: number },
  fromLabel: string,
  toLabel: string,
): void {
  from.exits = [
    ...(from.exits || []),
    {
      side: fromSide,
      ...fromCoord,
      targetMapId: to.id,
      targetSpawnX: toCoord.x,
      targetSpawnY: toCoord.y,
      label: fromLabel,
      portalKind: "exit",
      gateStatus: "open",
    },
  ];
  to.exits = [
    ...(to.exits || []),
    {
      side: toSide,
      ...toCoord,
      targetMapId: from.id,
      targetSpawnX: fromCoord.x,
      targetSpawnY: fromCoord.y,
      label: toLabel,
      portalKind: "exit",
      gateStatus: "open",
    },
  ];
  syncLink(plans, from.id, to.id);
}

function makeDistrict(
  plans: Record<string, MapPlan>,
  world: WorldDefinition,
  nodeId: string,
  districtIdSuffix: string,
  districtPlanId: string,
  width: number,
  height: number,
  seed: number,
): MapPlan {
  const districtSlug = `${nodeId}-${districtIdSuffix}`;
  const built = planSettlementBuildings({
    extId: districtPlanId,
    atlasNodeId: nodeId,
    nodeName: districtIdSuffix.replace(/-/g, " "),
    width,
    height,
    seed,
    biome: "harbor",
    biomeTheme: "capital-city",
    spawn: { x: 4, y: Math.floor(height / 2) },
    minBuildings: 4,
    existingBuildings: [],
    idPrefix: districtSlug,
  });

  const plan: MapPlan = {
    id: districtPlanId,
    name: `${world.atlasNodes.find((node) => node.id === nodeId)?.name || nodeId} — ${districtIdSuffix.replace(/-/g, " ")}`,
    parentId: null,
    atlasNodeId: nodeId,
    kind: "settlement",
    biome: "harbor",
    biomeTheme: "capital-city",
    width,
    height,
    seed,
    generatorVersion: GENERATOR_VERSION,
    spawn: { x: 4, y: Math.floor(height / 2) },
    buildings: built.buildings,
    pois: [],
    npcs: [],
    exits: [],
    chunk: {
      id: districtPlanId,
      gridX: 2,
      gridY: 2,
      biomeTheme: "capital-city",
      waterFeature: "coast",
      mountainInfluence: 0,
      cityGroupId: nodeId,
      district: districtIdSuffix,
    },
  };
  plans[districtPlanId] = plan;
  Object.assign(plans, built.companionInteriors);
  return plan;
}

export function expandWorldChunkContent(world: WorldDefinition): WorldDefinition {
  const plans = clonePlans(world.mapPlans);
  // Multi-chunk city: core ward, docks, and river gate. Existing routes stay on the
  // core ward to preserve the starting map and long-lived save coordinates.
  const capitalNodeIds = new Set(
    world.atlasNodes
      .filter(
        (n) =>
          n.kind === "city" ||
          (n.kind === "town" && world.mapPlans[n.mapId || ""]?.biomeTheme === "capital-city"),
      )
      .map((n) => n.id),
  );

  for (const node of world.atlasNodes.filter((n) => capitalNodeIds.has(n.id))) {
    const dockId = `${node.id}-docks`;
    const marketId = `${node.id}-market`;
    const core = plans[`${node.id}-ext`] || plans[node.mapId || ""];
    if (!core || plans[dockId]) continue;

    const nodeGrid = atlasCoordsToGrid(node.x, node.y);
    const base = core.chunk || {
      id: `${node.id}-ext`,
      gridX: nodeGrid.x,
      gridY: nodeGrid.y,
      biomeTheme: core.biomeTheme || "capital-city",
      waterFeature: core.biome === "harbor" ? "coast" : "none",
      mountainInfluence: 0,
      cityGroupId: node.id,
      district: "core",
    };
    core.chunk = {
      ...base,
      gridX: nodeGrid.x,
      gridY: nodeGrid.y,
      cityGroupId: node.id,
      district: "core",
    };

    const docks = makeDistrict(plans, world, node.id, "docks", dockId, core.width, Math.min(26, core.height), core.seed + 37);
    const market = makeDistrict(plans, world, node.id, "market", marketId, Math.min(28, core.width), core.height, core.seed + 71);
    docks.chunk = { ...docks.chunk!, gridX: Math.max(0, nodeGrid.x + 1), gridY: nodeGrid.y };
    market.chunk = { ...market.chunk!, gridX: nodeGrid.x, gridY: Math.max(0, nodeGrid.y + 1) };

    connectDistricts(
      plans,
      core,
      "east",
      { x: core.width - 1, y: 6 },
      docks,
      "west",
      { x: 0, y: 13 },
      `Trade toward ${docks.name}`,
      `Return to ${core.name}`,
    );
    connectDistricts(
      plans,
      core,
      "south",
      { x: Math.max(3, core.width - 7), y: core.height - 1 },
      market,
      "north",
      { x: 5, y: 0 },
      `Cross to ${market.name}`,
      `Return to ${core.name}`,
    );
    connectDistricts(
      plans,
      docks,
      "north",
      { x: Math.max(3, docks.width - 8), y: 0 },
      market,
      "east",
      { x: market.width - 1, y: 8 },
      `Carry goods to ${market.name}`,
      `Walk down to ${docks.name}`,
    );
  }

  // Meaningful cave/dead-end branch + two-floor dungeon demo.
  const anchorPlan = plans["old-sluice-road-map"] || Object.values(plans).find((plan) => plan.kind === "route");
  if (anchorPlan && !plans[`${anchorPlan.id}-cliffspur`]) {
    const source = anchorPlan;
    const spurId = `${source.id}-cliffspur`;
    const caveId = `${source.id}-hollow-cave`;
    const dungeonId = `${source.id}-vault`;

    const spur: MapPlan = {
      id: spurId,
      name: `${source.name} — Cliff Spur`,
      parentId: null,
      atlasNodeId: source.atlasNodeId,
      kind: "route",
      biome: source.biome,
      biomeTheme: source.biomeTheme,
      width: 76,
      height: 62,
      seed: source.seed + 991,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 4, y: 3 },
      pois: [
        {
          id: `poi-${spurId}-overlook`,
          name: "Cliffside Survey Post",
          kind: "examine",
          x: 62,
          y: 28,
          description: "A surveyor carved directions into the stone, then made an unmarked entrance deeper inside.",
        },
      ],
      npcs: [],
      exits: [
        {
          side: "north",
          x: 6,
          y: 0,
          targetMapId: source.id,
          targetSpawnX: 4,
          targetSpawnY: 3,
          label: `Return to ${source.name}`,
          portalKind: "exit",
          gateStatus: "open",
        },
      ],
      chunk: {
        id: spurId,
        gridX: source.chunk?.gridX ?? 2,
        gridY: source.chunk?.gridY ?? 2,
        biomeTheme: source.biomeTheme || "forested-town",
        template: "dead_end",
        waterFeature: source.chunk?.waterFeature || "none",
        mountainInfluence: Math.max(0.45, source.chunk?.mountainInfluence || 0),
        purpose: "secret",
        parentChunkId: source.id,
      },
    };
    plans[spurId] = spur;

    source.exits = [
      ...(source.exits || []),
      {
        side: "south",
        x: Math.max(8, source.width - 26),
        y: source.height - 1,
        targetMapId: spur.id,
        targetSpawnX: 4,
        targetSpawnY: 3,
        label: "Investigate the cliff spur",
        portalKind: "exit",
        gateStatus: "open",
      },
    ];

    const cave: MapPlan = {
      id: caveId,
      name: "Tidehollow Cave",
      parentId: source.id,
      atlasNodeId: source.atlasNodeId,
      kind: "interior",
      biome: "cave",
      biomeTheme: "highland-cliff",
      interiorTemplate: "cave_greybox",
      width: 42,
      height: 34,
      seed: source.seed + 2233,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 5, y: 6 },
      pois: [
        {
          id: `poi-${caveId}-pool`,
          name: "Brinewell Pool",
          kind: "examine",
          x: 27,
          y: 11,
          description: "An underground pool feeds a vent the surveyors never managed to sound.",
        },
        {
          id: `poi-${caveId}-niche`,
          name: "Moth-Mark Niche",
          kind: "secret",
          x: 34,
          y: 19,
          description: "Cloth wrappings and a moth-marked ledger grinding stone.",
          secretKey: `secret-${caveId}`,
        },
      ],
      npcs: [],
      exits: [
        {
          side: "door",
          x: 5,
          y: 6,
          targetMapId: spur.id,
          targetSpawnX: 62,
          targetSpawnY: 30,
          label: "Climb out to the cliff spur",
          portalKind: "ladder_up",
          gateStatus: "open",
        },
        {
          side: "south",
          x: 35,
          y: 28,
          targetMapId: dungeonId,
          targetSpawnX: 5,
          targetSpawnY: 5,
          label: "Descend into the vault",
          portalKind: "stair_down",
          gateStatus: "open",
        },
      ],
      hazards: [
        {
          id: `hazard-${caveId}-fall`,
          kind: "collapsing_floor",
          x: 12,
          y: 18,
          dc: 12,
          damage: 3,
          attr: "dex",
          description: "A chalked limestone flag hides a drop into dark water.",
        },
      ],
      chunk: {
        id: caveId,
        gridX: spur.chunk!.gridX,
        gridY: spur.chunk!.gridY,
        biomeTheme: "highland-cliff",
        waterFeature: "brook",
        mountainInfluence: 0.8,
        purpose: "cave",
        parentChunkId: spur.id,
      },
    };
    plans[caveId] = cave;

    const dungeon: MapPlan = {
      id: dungeonId,
      name: "The Drowned Vault",
      parentId: cave.id,
      atlasNodeId: source.atlasNodeId,
      kind: "interior",
      biome: "dungeon",
      biomeTheme: "highland-cliff",
      interiorTemplate: "dungeon_greybox",
      width: 44,
      height: 36,
      seed: source.seed + 4711,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 5, y: 5 },
      pois: [
        {
          id: `poi-${dungeonId}-lock`,
          name: "Votive Lockbox",
          kind: "rest",
          x: 22,
          y: 9,
          description: "A salt-stained lockbox keeps a surveyor's key.",
        },
        {
          id: `poi-${dungeonId}-lastgate`,
          name: "Moth-Sealed Gate",
          kind: "examine",
          x: 37,
          y: 27,
          description: "The vault proper lies behind an unopened seal; this is only its forecourt.",
        },
      ],
      npcs: [],
      exits: [
        {
          side: "north",
          x: 5,
          y: 5,
          targetMapId: cave.id,
          targetSpawnX: 33,
          targetSpawnY: 27,
          label: "Climb back to Tidehollow Cave",
          portalKind: "stair_up",
          gateStatus: "open",
        },
      ],
      hazards: [
        {
          id: `hazard-${dungeonId}-spikes`,
          kind: "spikes",
          x: 14,
          y: 9,
          dc: 13,
          damage: 4,
          attr: "dex",
          description: "Corridor spikes reset when the floor plate compresses.",
        },
        {
          id: `hazard-${dungeonId}-darts`,
          kind: "darts",
          x: 30,
          y: 18,
          dc: 12,
          damage: 3,
          attr: "dex",
          description: "Hollow pipe vents release poisoned surveyor's darts.",
        },
        {
          id: `hazard-${dungeonId}-collapse`,
          kind: "collapsing_floor",
          x: 14,
          y: 27,
          dc: 14,
          damage: 5,
          attr: "dex",
          description: "The lava-adjacent forecourt floor is only a crust of slate.",
        },
        {
          id: `hazard-${dungeonId}-lava`,
          kind: "lava",
          x: 22,
          y: 27,
          dc: 15,
          damage: 8,
          attr: "con",
          description: "The vault's failing forge channel still runs hot.",
        },
      ],
      chunk: {
        id: dungeonId,
        gridX: cave.chunk!.gridX,
        gridY: cave.chunk!.gridY,
        biomeTheme: "highland-cliff",
        waterFeature: "none",
        mountainInfluence: 0.95,
        purpose: "enemy",
        parentChunkId: cave.id,
      },
    };
    plans[dungeonId] = dungeon;

    // Attach the spur's cave door and keep the spur-to-cave relationship explicit.
    spur.exits = [
      ...(spur.exits || []),
      {
        side: "south",
        x: 62,
        y: 29,
        targetMapId: cave.id,
        targetSpawnX: 5,
        targetSpawnY: 6,
        label: "Enter Tidehollow Cave",
        portalKind: "door",
        gateStatus: "open",
      },
    ];
    syncLink(plans, source.id, spur.id);
    syncLink(plans, spur.id, cave.id);
    syncLink(plans, cave.id, dungeon.id);
  }

  const lore = [...world.lore];
  const cavePlan = Object.values(plans).find((plan) => plan.biome === "cave");
  if (cavePlan && !lore.some((entry) => entry.id === `lore-${cavePlan.id}`)) {
    lore.push({
      id: `lore-${cavePlan.id}`,
      title: "Tidehollow Cave",
      category: "location",
      publicText: "Old surveyors closed the tide channel and left a working stair behind it.",
      directorSecret: "The stair descends into the Drowned Vault, whose seal predates the town charter.",
      linkedNodeIds: cavePlan.atlasNodeId ? [cavePlan.atlasNodeId] : [],
      linkedLoreIds: [],
      tags: ["cave", "terrain", "generated"],
    });
  }

  const planned = planWorldChunks({ ...world, mapPlans: plans });
  return { ...world, mapPlans: planned.mapPlans, chunkAtlas: planned.chunkAtlas, lore };
}

export function cityChunksForNode(world: WorldDefinition, nodeId: string): MapPlan[] {
  return Object.values(world.mapPlans).filter(
    (plan) => plan.kind === "settlement" && plan.atlasNodeId === nodeId,
  );
}

export function chunkPlanForMap(world: WorldDefinition, mapId: string): ChunkMetadata | undefined {
  return world.mapPlans[mapId]?.chunk;
}

export function findNodeForName(world: WorldDefinition, name: string) {
  return world.atlasNodes.find((node) => node.name === name) || null;
}