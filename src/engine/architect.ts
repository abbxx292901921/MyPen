import { DND_5E_STANDARD_ARRAY, GENERATOR_VERSION } from "./config";
import { streamChat, validateConnectionPreflight } from "./llm";
import type { PromptMessage } from "./prompt";
import { hashString, verifyMapReachability, generateTileMapFromPlan } from "./tileMapGen";
import { DEFAULT_PAPER_DOLL, sanitizePaperDoll } from "./paperDoll";
import { cleanText, slugify } from "./security";
import type {
  AppSettings,
  ArchitectDraft,
  AtlasNode,
  LoreEntry,
  MapPlan,
  NpcRecord,
  QuestRecord,
  RouteDefinition,
  WorldDefinition,
} from "./types";

export function createInitialArchitectDraft(): ArchitectDraft {
  return {
    id: "architect-draft-current",
    updatedAt: Date.now(),
    activeStage: 1,
    seed: {
      title: "The Lantern Ward",
      place: "Cinderfen",
      premise:
        "Three tide-locked wards share one dying lighthouse while rival bell-founders bargain over the last ember-glass.",
      tone: "atmospheric noir, quiet mystery, coastal craft",
      scale: "regional",
      themes: "memory, debt, shifting tides",
      mapStyle: "coastal",
      worldPace: "standard",
      stepsPerHour: 6,
      maxMajorEventsPerWeek: 2,
      protagonist: {
        name: "Kestrel",
        pronouns: "she/her",
        description:
          "A former harbor surveyor carrying an uncalibrated astrolabe and a debt to the lamp-guild.",
        race: "Half-Elf",
        background: "Guild Artisan",
        archetype: "Investigator",
        level: 1,
        xp: 0,
        portraitAssetId: null,
        paperDoll: sanitizePaperDoll(DEFAULT_PAPER_DOLL),
      },
      attributes: {
        str: DND_5E_STANDARD_ARRAY[5], // 8
        dex: DND_5E_STANDARD_ARRAY[1], // 14
        con: DND_5E_STANDARD_ARRAY[3], // 12
        int: DND_5E_STANDARD_ARRAY[0], // 15
        wis: DND_5E_STANDARD_ARRAY[2], // 13
        cha: DND_5E_STANDARD_ARRAY[4], // 10
      },
      skills: [
        { name: "Investigation", attr: "int", rank: 2 },
        { name: "Perception", attr: "wis", rank: 2 },
        { name: "Stealth", attr: "dex", rank: 1 },
      ],
    },
    bible: null,
    atlas: null,
    quests: null,
    lore: null,
    validationIssues: [],
    openingProse: null,
    illustrationNote: null,
    customBackgroundAssetId: null,
  };
}

export function generateArchitectStage(
  draft: ArchitectDraft,
  stage: number,
): ArchitectDraft {
  const next: ArchitectDraft = JSON.parse(JSON.stringify(draft));
  next.updatedAt = Date.now();
  const s = next.seed;
  const seedNum = hashString(`${s.title}:${s.place}:${s.premise}`);

  if (stage === 2) {
    const placeSlug = slugify(s.place);
    next.bible = {
      setting: `${s.place} sits on a ${s.mapStyle} shelf shaped by ${s.themes}. Every ward measures time by the lighthouse horn rather than the sun.`,
      factions: [
        `The ${s.place} Lamp-Guild`,
        "The Marsh-Ferry Compact",
        "The Unwritten Archive",
      ],
      cast: [
        {
          id: "ward-keeper-sol",
          name: "Keeper Solenne",
          role: "Lighthouse Archivist",
          note: "Maintains the lens logbook; trusts measurements more than promises.",
          attitude: "guarded",
          locationId: placeSlug,
          mapId: `${placeSlug}-inn`,
        },
        {
          id: "broker-tamsin",
          name: "Tamsin Reed",
          role: "Ferry Broker",
          note: "Knows every unmarked jetty along the low-water channels.",
          attitude: "pragmatic",
          locationId: `${placeSlug}-quay`,
          mapId: `${placeSlug}-quay-ext`,
        },
      ],
      conflicts: `The primary prism is cracking while two factions claim salvage rights over the outer beacon.`,
      secrets: `Director secret: the lighthouse beam does not guide ships in—it keeps something beneath the outer shoals asleep.`,
      startingSituation: `${s.protagonist.name} arrives at dusk just as the beacon skips a beat.`,
    };
  }

  if (stage === 3) {
    const hubId = slugify(s.place) || "haven";
    const northId = `${hubId}-quay`;
    const southId = `${hubId}-fen`;
    const secretId = `${hubId}-undercroft`;

    const nodes: AtlasNode[] = [
      {
        id: hubId,
        name: s.place,
        kind: "town",
        parentId: null,
        mapId: `${hubId}-ext`,
        x: 260,
        y: 320,
        visibility: "discovered",
        summary: `The main settlement of ${s.title}, anchored by its weathered lantern inn.`,
        services: ["Lantern Inn", "Surveyor's Bench"],
        loreIds: [`lore-${hubId}`],
      },
      {
        id: northId,
        name: `${s.place} North Quay`,
        kind: "settlement",
        parentId: null,
        mapId: `${northId}-ext`,
        x: 620,
        y: 195,
        visibility: "discovered",
        summary: "Timber jetties and customs sheds at the mouth of the channel.",
        services: ["Ferry Skiffs", "Supply Shed"],
        loreIds: [`lore-${northId}`],
      },
      {
        id: southId,
        name: "Alder Weir",
        kind: "settlement",
        parentId: null,
        mapId: `${southId}-ext`,
        x: 700,
        y: 450,
        visibility: "rumored",
        summary: "An old sluice settlement perched above tidal reed-beds.",
        services: ["Weir Watchpost"],
        loreIds: [],
      },
      {
        id: secretId,
        name: "Sunken Lens Undercroft",
        kind: "dungeon",
        parentId: hubId,
        mapId: `${secretId}-map`,
        x: 170,
        y: 485,
        visibility: "director-only",
        summary: "A sealed stone cistern beneath the old seawall.",
        services: [],
        loreIds: [],
      },
    ];

    const routeNorthId = `${hubId}-to-quay`;
    const routeSouthId = `${hubId}-to-weir`;
    const routes: RouteDefinition[] = [
      {
        id: routeNorthId,
        name: "Harbor Causeway",
        fromId: hubId,
        toId: northId,
        biome: "coastal-marsh",
        length: 4,
        seed: (seedNum % 9000) + 111,
        danger: "low",
        weatherExposure: "salt wind and fog",
        landmarks: ["Broken Capstan", "Pilgrim Bellpost"],
        mapPlanId: `${routeNorthId}-map`,
        eventTable: [
          {
            id: "arch-ev-1",
            kind: "quiet-rest",
            title: "Cormorants on the Pilings",
            description: "Sea-birds dry their wings along the timber posts in companionable silence.",
            stakes: "Observe or keep walking.",
            peaceful: true,
          },
          {
            id: "arch-ev-2",
            kind: "trader",
            title: "Lantern-Oil Hawker",
            description: "A handcart peddler offers dry wicks and harbor rumors.",
            stakes: "Trade news or pass.",
            peaceful: true,
          },
        ],
      },
      {
        id: routeSouthId,
        name: "Reedbank Track",
        fromId: hubId,
        toId: southId,
        biome: "wooded-causeway",
        length: 5,
        seed: (seedNum % 9000) + 222,
        danger: "moderate",
        weatherExposure: "alder cover and culvert mist",
        landmarks: ["Sunken Milestone", "Twin Alders"],
        mapPlanId: `${routeSouthId}-map`,
        eventTable: [
          {
            id: "arch-ev-3",
            kind: "animal-sign",
            title: "Heron Prints in Silt",
            description: "Long three-toed tracks wind cleanly beside the dike.",
            stakes: "Pause or press on.",
            peaceful: true,
          },
        ],
      },
    ];

    const mapPlans: Record<string, MapPlan> = {
      [`${hubId}-ext`]: {
        id: `${hubId}-ext`,
        name: `${s.place} — Main Ward`,
        parentId: null,
        atlasNodeId: hubId,
        kind: "settlement",
        biome: s.mapStyle === "woodland" ? "wooded-causeway" : "harbor",
        width: 20,
        height: 16,
        seed: (seedNum % 5000) + 1,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 9, y: 8 },
        buildings: [
          {
            id: `${hubId}-inn-b`,
            name: "The Lantern Inn",
            x: 5,
            y: 3,
            w: 6,
            h: 4,
            targetMapId: `${hubId}-inn`,
            doorOffsetX: 3,
          },
        ],
        pois: [
          {
            id: `${hubId}-bell`,
            name: "Signal Horn Post",
            kind: "examine",
            x: 13,
            y: 7,
            description: "A bronze fog-horn bolted to basalt masonry.",
          },
        ],
        npcs: [],
        exits: [
          {
            side: "east",
            x: 19,
            y: 8,
            targetMapId: `${routeNorthId}-map`,
            targetSpawnX: 1,
            targetSpawnY: 7,
            label: "To Harbor Causeway",
          },
        ],
      },
      [`${hubId}-inn`]: {
        id: `${hubId}-inn`,
        name: "The Lantern Inn",
        parentId: `${hubId}-ext`,
        atlasNodeId: hubId,
        kind: "interior",
        biome: "interior-tavern",
        width: 14,
        height: 11,
        seed: (seedNum % 5000) + 2,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 7, y: 8 },
        pois: [
          {
            id: "inn-hearth",
            name: "Copper Hearth",
            kind: "rest",
            x: 4,
            y: 3,
            description: "Dry warmth and kettle steam.",
          },
        ],
        npcs: [
          {
            npcId: "ward-keeper-sol",
            name: "Keeper Solenne",
            role: "Archivist",
            x: 5,
            y: 4,
            spriteHue: "#d9a65c",
          },
        ],
        exits: [
          {
            side: "door",
            x: 7,
            y: 10,
            targetMapId: `${hubId}-ext`,
            targetSpawnX: 8,
            targetSpawnY: 8,
            label: `Step out into ${s.place}`,
          },
        ],
      },
      [`${routeNorthId}-map`]: {
        id: `${routeNorthId}-map`,
        name: "Harbor Causeway",
        parentId: null,
        atlasNodeId: hubId,
        kind: "route",
        biome: "coastal-marsh",
        width: 22,
        height: 14,
        seed: routes[0].seed,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 2, y: 7 },
        pois: [],
        npcs: [],
        exits: [
          {
            side: "west",
            x: 0,
            y: 7,
            targetMapId: `${hubId}-ext`,
            targetSpawnX: 17,
            targetSpawnY: 8,
            label: `Return to ${s.place}`,
          },
          {
            side: "east",
            x: 21,
            y: 7,
            targetMapId: `${northId}-ext`,
            targetSpawnX: 2,
            targetSpawnY: 7,
            label: `Enter ${s.place} North Quay`,
          },
        ],
      },
      [`${northId}-ext`]: {
        id: `${northId}-ext`,
        name: `${s.place} North Quay`,
        parentId: null,
        atlasNodeId: northId,
        kind: "settlement",
        biome: "harbor",
        width: 18,
        height: 14,
        seed: (seedNum % 5000) + 3,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 2, y: 7 },
        pois: [],
        npcs: [
          {
            npcId: "broker-tamsin",
            name: "Tamsin Reed",
            role: "Ferry Broker",
            x: 9,
            y: 7,
            spriteHue: "#67c3a4",
          },
        ],
        exits: [
          {
            side: "west",
            x: 0,
            y: 7,
            targetMapId: `${routeNorthId}-map`,
            targetSpawnX: 19,
            targetSpawnY: 7,
            label: "To Harbor Causeway",
          },
        ],
      },
      [`${southId}-ext`]: {
        id: `${southId}-ext`,
        name: "Alder Weir",
        parentId: null,
        atlasNodeId: southId,
        kind: "settlement",
        biome: "coastal-marsh",
        width: 18,
        height: 14,
        seed: (seedNum % 5000) + 4,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 9, y: 7 },
        pois: [],
        npcs: [],
        exits: [],
      },
      [`${routeSouthId}-map`]: {
        id: `${routeSouthId}-map`,
        name: "Reedbank Track",
        parentId: null,
        atlasNodeId: hubId,
        kind: "route",
        biome: "wooded-causeway",
        width: 16,
        height: 20,
        seed: routes[1].seed,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 7, y: 2 },
        pois: [],
        npcs: [],
        exits: [
          {
            side: "north",
            x: 7,
            y: 0,
            targetMapId: `${hubId}-ext`,
            targetSpawnX: 9,
            targetSpawnY: 13,
            label: `Return to ${s.place}`,
          },
          {
            side: "south",
            x: 7,
            y: 19,
            targetMapId: `${southId}-ext`,
            targetSpawnX: 9,
            targetSpawnY: 7,
            label: "Enter Alder Weir",
          },
        ],
      },
      [`${secretId}-map`]: {
        id: `${secretId}-map`,
        name: "Sunken Lens Undercroft",
        parentId: `${hubId}-ext`,
        atlasNodeId: secretId,
        kind: "interior",
        biome: "interior-stone",
        width: 12,
        height: 10,
        seed: (seedNum % 5000) + 5,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 6, y: 8 },
        pois: [],
        npcs: [],
        exits: [
          {
            side: "door",
            x: 6,
            y: 9,
            targetMapId: `${hubId}-ext`,
            targetSpawnX: 9,
            targetSpawnY: 8,
            label: `Return to ${s.place}`,
          },
        ],
      },
    };

    next.atlas = { nodes, routes, mapPlans };
    next.lore = [
      {
        id: `lore-${hubId}`,
        title: s.place,
        category: "location",
        publicText: next.bible?.setting || s.premise,
        directorSecret: next.bible?.secrets || "",
        linkedNodeIds: [hubId, secretId],
        linkedLoreIds: [`lore-${northId}`],
        tags: ["settlement", s.mapStyle],
      },
      {
        id: `lore-${northId}`,
        title: `${s.place} North Quay`,
        category: "location",
        publicText: " customs sheds and ferry moorings at the harbor mouth.",
        directorSecret: "Smugglers move unlogged glass prisms here at slack tide.",
        linkedNodeIds: [northId],
        linkedLoreIds: [`lore-${hubId}`],
        tags: ["quay", "ferry"],
      },
    ];
  }

  if (stage === 4) {
    const nodes = next.atlas?.nodes || [];
    const hub = nodes[0];
    const north = nodes[1];
    const quests: QuestRecord[] = [
      {
        id: "main-beacon-quest",
        title: `Inspect the ${s.place} beacon ledger`,
        detail: `${s.protagonist.name} must learn why the lighthouse missed its dusk interval.`,
        status: "active",
        targetNodeId: hub?.id,
      },
      {
        id: "side-quay-quest",
        title: `Speak with ${next.bible?.cast[1]?.name || "the ferry broker"}`,
        detail: "Find out which packet boat bypassed inspection before dusk.",
        status: "active",
        targetNodeId: north?.id,
      },
    ];
    next.quests = quests;
  }

  if (stage === 5) {
    next.validationIssues = validateArchitectDraft(next);
  }

  if (stage === 6) {
    next.illustrationNote = `Unlabeled cartographic frame prepared for ${s.title} (${s.mapStyle} palette). Pins and labels remain owned by the app.`;
  }

  if (stage === 7) {
    next.openingProse = `Rain beads along the shuttered glass of The Lantern Inn as ${s.protagonist.name} sets a salt-stained satchel beside the hearth. Out beyond the harbor breakwater, the great lens turns once, falters for half a breath, and casts a long pale sweep across ${s.place}.\n\nAcross the room, ${next.bible?.cast[0]?.name || "the archivist"} closes a brass-bound logbook with a decisive snap.`;
  }

  next.activeStage = Math.max(next.activeStage, stage);
  return next;
}

export function validateArchitectDraft(draft: ArchitectDraft): string[] {
  const issues: string[] = [];
  if (!cleanText(draft.seed.title, 100)) issues.push("World title is required.");
  if (!cleanText(draft.seed.place, 100)) issues.push("Starter place is required.");
  if (!cleanText(draft.seed.protagonist.name, 60)) {
    issues.push("Protagonist name is required.");
  }

  const atlas = draft.atlas;
  if (!atlas || atlas.nodes.length === 0) {
    issues.push("Atlas has no locations yet (complete Stage 3).");
    return issues;
  }

  const seenNodeIds = new Set<string>();
  for (const n of atlas.nodes) {
    if (seenNodeIds.has(n.id)) issues.push(`Duplicate node ID: ${n.id}`);
    seenNodeIds.add(n.id);
    if (n.x < 0 || n.x > 1000 || n.y < 0 || n.y > 640) {
      issues.push(`Node ${n.name} coordinates out of bounds.`);
    }
  }

  for (const r of atlas.routes) {
    if (!seenNodeIds.has(r.fromId) || !seenNodeIds.has(r.toId)) {
      issues.push(`Route ${r.name} references an unknown settlement.`);
    }
  }

  // Verify required discovered nodes are reachable from starter node
  const startId = atlas.nodes[0].id;
  const reachable = new Set<string>([startId]);
  const q = [startId];
  while (q.length > 0) {
    const cur = q.shift()!;
    for (const r of atlas.routes) {
      const nextId =
        r.fromId === cur ? r.toId : r.toId === cur ? r.fromId : null;
      if (nextId && !reachable.has(nextId)) {
        reachable.add(nextId);
        q.push(nextId);
      }
    }
  }
  for (const n of atlas.nodes) {
    if (n.visibility !== "director-only" && !reachable.has(n.id)) {
      issues.push(`Settlement "${n.name}" is disconnected from starter node.`);
    }
  }

  // Validate tile map reachability for each map plan
  for (const plan of Object.values(atlas.mapPlans)) {
    const mapData = generateTileMapFromPlan(plan);
    const check = verifyMapReachability(mapData);
    if (!check.ok) {
      issues.push(
        `Tile map "${plan.name}" has unreachable targets: ${check.unreachableTargets.join(", ")}`,
      );
    }
  }

  for (const quest of draft.quests || []) {
    if (quest.targetNodeId && !seenNodeIds.has(quest.targetNodeId)) {
      issues.push(`Quest "${quest.title}" points to missing node ${quest.targetNodeId}.`);
    }
  }

  return issues;
}

export function canonizeArchitectDraft(draft: ArchitectDraft): {
  world: WorldDefinition;
  openingProse: string;
} {
  const completed =
    draft.atlas && draft.bible && draft.quests && draft.openingProse
      ? draft
      : generateArchitectStage(
          generateArchitectStage(
            generateArchitectStage(
              generateArchitectStage(draft, 2),
              3,
            ),
            4,
          ),
          7,
        );

  const hub = completed.atlas!.nodes[0];
  const world: WorldDefinition = {
    id: `world-${slugify(completed.seed.title)}-${Date.now().toString(36)}`,
    version: 1,
    title: completed.seed.title,
    place: completed.seed.place,
    premise: completed.seed.premise,
    tone: completed.seed.tone,
    generatorVersion: GENERATOR_VERSION,
    seed: hashString(completed.seed.title),
    director: {
      name: "Aurora",
      title: "World Director",
      style: `Literary and responsive. Tone: ${completed.seed.tone}`,
      voiceNote: completed.seed.themes,
    },
    startingLocationId: hub.id,
    startingMapId: hub.mapId || Object.keys(completed.atlas!.mapPlans)[0],
    atlasNodes: completed.atlas!.nodes.map((node) => ({
      ...node,
      status: node.status || "intact",
      hydrated: node.id === hub.id,
      mapVersion: node.mapVersion || 0,
      significance: node.significance || { score: node.id === hub.id ? 85 : 45, band: node.id === hub.id ? "major" : "standard" },
    })),
    routes: completed.atlas!.routes,
    mapPlans: completed.atlas!.mapPlans,
    lore: completed.lore || [],
    npcTemplates: completed.bible?.cast || [],
    questTemplates: completed.quests || [],
    worldPace: completed.seed.worldPace || "standard",
    stepsPerHour: Math.max(1, Math.min(60, Math.round(completed.seed.stepsPerHour || 6))),
    maxMajorEventsPerWeek: Math.max(0, Math.min(10, Math.round(completed.seed.maxMajorEventsPerWeek ?? 2))),
    worldEvents: [],
    customBackgroundAssetId: completed.customBackgroundAssetId ?? null,
  };

  return {
    world,
    openingProse:
      completed.openingProse ||
      `${completed.seed.protagonist.name} arrives at ${completed.seed.place}.`,
  };
}

// ---------------------------------------------------------------------------
// Live Provider-Backed Staged Generation (explicit, strict, single-stage retryable)

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("Provider response did not contain a valid JSON object.");
  }
  const slice = cleaned.slice(firstBrace, lastBrace + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(slice);
  } catch (err) {
    throw new Error(
      `Malformed JSON from provider: ${err instanceof Error ? err.message : "parse error"}`,
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Provider JSON root must be an object.");
  }
  return parsed as Record<string, unknown>;
}

export function buildArchitectStagePrompt(
  draft: ArchitectDraft,
  stage: number,
): PromptMessage[] {
  const s = draft.seed;
  const sys: PromptMessage = {
    role: "system",
    content:
      "You are Aurora, World Architect for MyPen. Return ONLY a single raw JSON object matching the requested schema. No markdown commentary outside JSON.",
  };

  const context = `SEED: Title="${s.title}", Place="${s.place}", Tone="${s.tone}", Biome="${s.mapStyle}", Themes="${s.themes}", Premise="${s.premise}", Protagonist="${s.protagonist.name}" (${s.protagonist.archetype || "Traveler"}).`;

  if (stage === 2) {
    return [
      sys,
      {
        role: "user",
        content: `${context}
Generate Stage 2 (World Bible) as JSON:
{
  "setting": "2-3 evocative sentences",
  "factions": ["Faction 1", "Faction 2", "Faction 3"],
  "cast": [
    { "name": "NPC Name", "role": "Role", "note": "Secret/hook", "attitude": "guarded|warm|pragmatic" }
  ],
  "conflicts": "Primary political/supernatural tension",
  "secrets": "Director-only underlying truth",
  "startingSituation": "1-2 sentences placing ${s.protagonist.name} on scene"
}`,
      },
    ];
  }

  if (stage === 3) {
    return [
      sys,
      {
        role: "user",
        content: `${context}
WORLD BIBLE: ${JSON.stringify(draft.bible || {})}
Generate Stage 3 (Regional Atlas & Linked Lore) with 3-4 settlements/landmarks (including 1 director-only secret node), 2-3 connecting routes, and 2-4 lore entries as JSON:
{
  "nodes": [
    { "id": "slug", "name": "Name", "kind": "town|settlement|landmark|dungeon", "x": 240, "y": 320, "visibility": "discovered|rumored|director-only", "summary": "...", "services": ["Inn"] }
  ],
  "routes": [
    { "id": "route-slug", "name": "Road Name", "fromId": "node-slug-1", "toId": "node-slug-2", "biome": "coastal-marsh|wooded-causeway|harbor", "length": 4, "danger": "low|moderate|high", "weatherExposure": "...", "landmarks": ["..."] }
  ],
  "lore": [
    { "id": "lore-slug", "title": "Title", "category": "location|faction|history|rumor|npc", "publicText": "...", "directorSecret": "...", "linkedNodeIds": ["node-slug"], "tags": ["tag"] }
  ]
}`,
      },
    ];
  }

  if (stage === 4) {
    const nodeSummary = (draft.atlas?.nodes || [])
      .filter((n) => n.visibility !== "director-only")
      .map((n) => `${n.id} (${n.name})`)
      .join(", ");
    return [
      sys,
      {
        role: "user",
        content: `${context}
AVAILABLE ATLAS NODES: ${nodeSummary || s.place}
Generate Stage 4 (Initial Quests) pinned to valid node IDs as JSON:
{
  "quests": [
    { "title": "Quest title", "detail": "One-sentence hook", "targetNodeId": "valid-node-id" }
  ]
}`,
      },
    ];
  }

  if (stage === 6) {
    return [
      sys,
      {
        role: "user",
        content: `${context}
Generate Stage 6 (Unlabeled Cartographic Prompt / Style Note) as JSON:
{ "illustrationNote": "Brief visual art direction for an unlabeled regional map frame." }`,
      },
    ];
  }

  // stage === 7
  return [
    sys,
    {
      role: "user",
      content: `${context}
BIBLE: ${JSON.stringify(draft.bible || {})}
QUESTS: ${JSON.stringify(draft.quests || [])}
Generate Stage 7 (Opening Prose — 2-3 literary paragraphs introducing ${s.protagonist.name} at ${s.place} without deciding player choices) as JSON:
{ "openingProse": "Paragraph 1\\n\\nParagraph 2" }`,
    },
  ];
}

function buildMapPlansForLiveAtlas(
  draft: ArchitectDraft,
  nodes: AtlasNode[],
  routes: RouteDefinition[],
): Record<string, MapPlan> {
  const mapPlans: Record<string, MapPlan> = {};
  const seedBase = hashString(`${draft.seed.title}:${draft.seed.place}`);

  nodes.forEach((node, idx) => {
    const extId = node.mapId || `${node.id}-ext`;
    node.mapId = extId;
    const outgoing = routes.filter(
      (r) => r.fromId === node.id || r.toId === node.id,
    );
    const exits = outgoing.slice(0, 2).map((r, ei) => ({
      side: (ei === 0 ? "east" : "south") as "east" | "south",
      x: ei === 0 ? 19 : 9,
      y: ei === 0 ? 7 : 15,
      targetMapId: r.mapPlanId,
      targetSpawnX: ei === 0 ? 2 : 7,
      targetSpawnY: ei === 0 ? 7 : 2,
      label: `Travel ${r.name}`,
    }));

    mapPlans[extId] = {
      id: extId,
      name: node.name,
      parentId: null,
      atlasNodeId: node.id,
      kind: node.visibility === "director-only" ? "interior" : "settlement",
      biome:
        node.visibility === "director-only"
          ? "interior-stone"
          : draft.seed.mapStyle === "woodland"
            ? "wooded-causeway"
            : "harbor",
      width: 20,
      height: 16,
      seed: ((seedBase + idx * 73) % 9000) + 100,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 9, y: 8 },
      pois: [
        {
          id: `${node.id}-landmark`,
          name: `${node.name} Marker`,
          kind: "examine",
          x: 11,
          y: 6,
          description: node.summary || `A notable point in ${node.name}.`,
        },
      ],
      npcs: [],
      exits,
    };
  });

  routes.forEach((route, idx) => {
    const fromNode = nodes.find((n) => n.id === route.fromId) || nodes[0];
    const toNode = nodes.find((n) => n.id === route.toId) || nodes[0];
    mapPlans[route.mapPlanId] = {
      id: route.mapPlanId,
      name: route.name,
      parentId: null,
      atlasNodeId: fromNode?.id || null,
      kind: "route",
      biome: route.biome,
      width: 22,
      height: 14,
      seed: route.seed,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 2, y: 7 },
      pois: [],
      npcs: [],
      exits: [
        {
          side: "west",
          x: 0,
          y: 7,
          targetMapId: fromNode.mapId || `${fromNode.id}-ext`,
          targetSpawnX: 16,
          targetSpawnY: 7,
          label: `Return to ${fromNode.name}`,
        },
        {
          side: "east",
          x: 21,
          y: 7,
          targetMapId: toNode.mapId || `${toNode.id}-ext`,
          targetSpawnX: 3,
          targetSpawnY: 8,
          label: `Enter ${toNode.name}`,
        },
      ],
    };
    if (!route.eventTable.length) {
      route.eventTable.push({
        id: `live-ev-${idx}`,
        kind: "quiet-rest",
        title: `Milestone on ${route.name}`,
        description: `The road winds past ${route.landmarks[0] || "weathered boundary stones"}.`,
        stakes: "Take in the road or press onward.",
        peaceful: true,
      });
    }
  });

  return mapPlans;
}

export function parseArchitectStageResponse(
  draft: ArchitectDraft,
  stage: number,
  rawText: string,
): ArchitectDraft {
  const json = extractJsonObject(rawText);
  const next: ArchitectDraft = JSON.parse(JSON.stringify(draft));
  next.updatedAt = Date.now();

  if (stage === 2) {
    const setting = cleanText(json.setting, 600);
    if (!setting) {
      throw new Error("Stage 2 response missing required 'setting' field.");
    }
    const castRaw = Array.isArray(json.cast) ? json.cast : [];
    const cast: NpcRecord[] = castRaw
      .slice(0, 8)
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
      .map((c, idx) => ({
        id: slugify(c.id || c.name || `npc-${idx}`),
        name: cleanText(c.name, 80, `Character ${idx + 1}`),
        role: cleanText(c.role, 80, "Local"),
        note: cleanText(c.note, 300),
        attitude: cleanText(c.attitude, 40, "guarded"),
      }));
    next.bible = {
      setting,
      factions: Array.isArray(json.factions)
        ? json.factions.slice(0, 6).map((f) => cleanText(f, 80)).filter(Boolean)
        : [],
      cast,
      conflicts: cleanText(json.conflicts, 400, "Tensions simmer across the region."),
      secrets: cleanText(json.secrets, 400),
      startingSituation: cleanText(json.startingSituation, 300),
    };
  } else if (stage === 3) {
    const nodesRaw = Array.isArray(json.nodes) ? json.nodes : [];
    if (nodesRaw.length === 0) {
      throw new Error("Stage 3 response must include at least one atlas node.");
    }
    const seenIds = new Set<string>();
    const nodes: AtlasNode[] = nodesRaw.slice(0, 12).map((raw, idx) => {
      const n = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      let id = slugify(n.id || n.name || `node-${idx}`);
      while (seenIds.has(id)) id = `${id}-${idx}`;
      seenIds.add(id);
      const vis = (["discovered", "rumored", "charted", "explored", "locked", "hidden", "director-only"] as const).includes(
        n.visibility as AtlasNode["visibility"],
      )
        ? (n.visibility as AtlasNode["visibility"])
        : "discovered";
      const kind = (["city", "town", "settlement", "dungeon", "landmark", "interior"] as const).includes(
        n.kind as AtlasNode["kind"],
      )
        ? (n.kind as AtlasNode["kind"])
        : "settlement";
      return {
        id,
        name: cleanText(n.name, 80, `Settlement ${idx + 1}`),
        kind,
        parentId: null,
        mapId: `${id}-ext`,
        x: Math.max(80, Math.min(920, Number(n.x) || 220 + idx * 180)),
        y: Math.max(80, Math.min(560, Number(n.y) || 240 + (idx % 2) * 160)),
        visibility: vis,
        summary: cleanText(n.summary, 400),
        services: Array.isArray(n.services)
          ? n.services.slice(0, 8).map((sv) => cleanText(sv, 40)).filter(Boolean)
          : [],
        loreIds: [],
      };
    });

    const nodeIds = new Set(nodes.map((n) => n.id));
    const routesRaw = Array.isArray(json.routes) ? json.routes : [];
    const routes: RouteDefinition[] = routesRaw.slice(0, 16).map((raw, idx) => {
      const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const fromId = nodeIds.has(slugify(r.fromId)) ? slugify(r.fromId) : nodes[0].id;
      const toId =
        nodeIds.has(slugify(r.toId)) && slugify(r.toId) !== fromId
          ? slugify(r.toId)
          : (nodes[1] || nodes[0]).id;
      const id = slugify(r.id || r.name || `route-${idx}`);
      return {
        id,
        name: cleanText(r.name, 80, `Route ${idx + 1}`),
        fromId,
        toId,
        biome:
          r.biome === "wooded-causeway" || r.biome === "harbor" || r.biome === "coastal-marsh"
            ? r.biome
            : "coastal-marsh",
        length: Math.max(2, Math.min(10, Math.round(Number(r.length) || 4))),
        seed: (hashString(id) % 9000) + 100,
        danger: r.danger === "high" || r.danger === "moderate" ? r.danger : "low",
        weatherExposure: cleanText(r.weatherExposure, 120, "open road"),
        landmarks: Array.isArray(r.landmarks)
          ? r.landmarks.slice(0, 6).map((l) => cleanText(l, 80)).filter(Boolean)
          : [],
        mapPlanId: `${id}-map`,
        eventTable: [],
      };
    });

    const mapPlans = buildMapPlansForLiveAtlas(next, nodes, routes);
    next.atlas = { nodes, routes, mapPlans };

    if (Array.isArray(json.lore)) {
      next.lore = json.lore.slice(0, 20).map((raw, idx) => {
        const l = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        return {
          id: slugify(l.id || l.title || `lore-${idx}`),
          title: cleanText(l.title, 100, `Lore ${idx + 1}`),
          category: (
            ["location", "npc", "faction", "history", "rumor", "item", "quest"] as const
          ).includes(l.category as LoreEntry["category"])
            ? (l.category as LoreEntry["category"])
            : "location",
          publicText: cleanText(l.publicText, 1000),
          directorSecret: cleanText(l.directorSecret, 1000),
          linkedNodeIds: Array.isArray(l.linkedNodeIds)
            ? l.linkedNodeIds.map((nid) => slugify(nid)).filter((nid) => nodeIds.has(nid))
            : [],
          linkedLoreIds: [],
          tags: Array.isArray(l.tags)
            ? l.tags.slice(0, 6).map((t) => cleanText(t, 30)).filter(Boolean)
            : [],
        };
      });
    }
  } else if (stage === 4) {
    const questsRaw = Array.isArray(json.quests) ? json.quests : [];
    if (questsRaw.length === 0) {
      throw new Error("Stage 4 response must include at least one quest.");
    }
    const validNodeIds = new Set((next.atlas?.nodes || []).map((n) => n.id));
    next.quests = questsRaw.slice(0, 8).map((raw, idx) => {
      const q = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const target = q.targetNodeId ? slugify(q.targetNodeId) : undefined;
      return {
        id: slugify(q.id || q.title || `quest-${idx}`),
        title: cleanText(q.title, 100, `Quest ${idx + 1}`),
        detail: cleanText(q.detail, 400),
        status: "active",
        targetNodeId: target && validNodeIds.has(target) ? target : undefined,
      };
    });
  } else if (stage === 6) {
    const note = cleanText(json.illustrationNote, 500);
    if (!note) {
      throw new Error("Stage 6 response missing 'illustrationNote'.");
    }
    next.illustrationNote = note;
  } else if (stage === 7) {
    const prose = cleanText(json.openingProse, 3000);
    if (!prose) {
      throw new Error("Stage 7 response missing 'openingProse'.");
    }
    next.openingProse = prose;
  }

  next.activeStage = Math.max(next.activeStage, stage);
  return next;
}

export async function runArchitectStageLive({
  draft,
  stage,
  settings,
  signal,
}: {
  draft: ArchitectDraft;
  stage: number;
  settings: AppSettings;
  signal?: AbortSignal;
}): Promise<ArchitectDraft> {
  if (stage === 5) {
    const next: ArchitectDraft = JSON.parse(JSON.stringify(draft));
    next.validationIssues = validateArchitectDraft(next);
    next.activeStage = Math.max(next.activeStage, 5);
    next.updatedAt = Date.now();
    return next;
  }

  if (settings.mock || settings.preset === "offline") {
    throw new Error(
      "Offline Demo is active. Select a live provider in Settings or explicitly choose Offline Generation.",
    );
  }

  // Preflight throws explicit error if endpoint/model/key is invalid; NO silent offline fallback.
  validateConnectionPreflight(settings);

  const messages = buildArchitectStagePrompt(draft, stage);
  const rawReply = await streamChat({
    settings,
    messages,
    signal,
  });

  return parseArchitectStageResponse(draft, stage, rawReply);
}

