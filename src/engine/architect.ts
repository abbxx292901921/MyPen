import { DND_5E_STANDARD_ARRAY, GENERATOR_VERSION } from "./config";
import {
  buildAtlasFromContinentAndSpec,
  buildWorldGraphFromCustomMap,
  generateGeographySpecOffline,
  rasterizeGeographyToContinent,
  validateAndSanitizeGeographySpec,
} from "./continentGen";
import { DEFAULT_PAPER_DOLL } from "./kenneyCatalog";
import { streamChat, validateConnectionPreflight } from "./llm";
import type { PromptMessage } from "./prompt";
import { hashString, verifyMapReachability, generateTileMapFromPlan } from "./tileMapGen";
import { cleanText, slugify } from "./security";
import { buildWorldChunkGraphAndRegionBiomeGrid, verifyWorldChunkGraph } from "./worldGraph";
import { expandWorldChunkContent } from "./worldExpansion";
import type {
  AppSettings,
  ArchitectDraft,
  AtlasNode,
  LoreEntry,
  NpcRecord,
  QuestRecord,
  WorldDefinition,
  WorldGeographySpec,
} from "./types";

export function createInitialArchitectDraft(): ArchitectDraft {
  return {
    id: "architect-draft-current",
    updatedAt: Date.now(),
    activeStage: 1,
    mapMode: "ai-designed",
    worldSeed: "",
    seed: {
      title: "The Lantern Ward",
      place: "Cinderfen",
      premise:
        "Three tide-locked wards share one dying lighthouse while rival bell-founders bargain over the last ember-glass.",
      tone: "atmospheric noir, quiet mystery, coastal craft",
      scale: "regional",
      themes: "memory, debt, shifting tides",
      mapStyle: "coastal",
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
        paperDoll: { ...DEFAULT_PAPER_DOLL },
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
    geographySpec: null,
    customContinent: null,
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
    const mode = next.mapMode || "ai-designed";
    const seedInfo = {
      title: s.title,
      place: s.place,
      premise: s.premise,
      tone: s.tone,
      scale: s.scale,
      themes: s.themes,
      mapStyle: s.mapStyle,
      worldSeed: mode === "seeded" ? next.worldSeed : "",
    };

    if (mode === "custom" && next.customContinent) {
      const built = buildWorldGraphFromCustomMap({
        grid: next.customContinent,
        pois: next.atlas?.nodes || [],
        seedInfo,
        cast: next.bible?.cast || [],
        existingLore: next.lore || undefined,
      });
      next.customContinent = built.grid;
      next.atlas = {
        nodes: built.nodes,
        routes: built.routes,
        mapPlans: built.mapPlans,
      };
      next.lore = built.lore;
    } else {
      const spec = generateGeographySpecOffline(seedInfo);
      const effectiveSeed =
        mode === "seeded" && String(next.worldSeed || "").trim()
          ? hashString(`seed:${String(next.worldSeed).trim()}:${s.scale}:${s.mapStyle}`)
          : seedNum;
      const grid = rasterizeGeographyToContinent(spec, effectiveSeed);
      const built = buildAtlasFromContinentAndSpec({
        spec,
        grid,
        seedInfo,
        cast: next.bible?.cast || [],
        gridSeed: effectiveSeed,
      });
      next.geographySpec = spec;
      next.customContinent = grid;
      next.atlas = {
        nodes: built.nodes,
        routes: built.routes,
        mapPlans: built.mapPlans,
      };
      next.lore = built.lore;
    }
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

  // Validate tile map reachability & non-trapped exits for each map plan
  for (const plan of Object.values(atlas.mapPlans)) {
    if (plan.kind === "settlement" && (!plan.exits || plan.exits.length === 0)) {
      issues.push(`Settlement "${plan.name}" has no outgoing exits.`);
    }
    if (plan.kind === "route" && (plan.width > 200 || plan.height > 200)) {
      issues.push(`Route chunk "${plan.name}" exceeds compact 200-tile cap (${plan.width}x${plan.height}).`);
    }
    const mapData = generateTileMapFromPlan(plan);
    const check = verifyMapReachability(mapData);
    if (!check.ok) {
      issues.push(
        `Tile map "${plan.name}" has unreachable targets: ${check.unreachableTargets.join(", ")}`,
      );
    }
  }

  // Validate WorldChunkGraph invariants
  const { chunkGraph } = buildWorldChunkGraphAndRegionBiomeGrid({
    id: draft.id,
    version: 1,
    title: draft.seed.title,
    place: draft.seed.place,
    premise: draft.seed.premise,
    tone: draft.seed.tone,
    generatorVersion: GENERATOR_VERSION,
    seed: 1,
    director: { name: "Aurora", title: "World Director", style: "", voiceNote: "" },
    startingLocationId: atlas.nodes[0].id,
    startingMapId: atlas.nodes[0].mapId || "",
    atlasNodes: atlas.nodes,
    routes: atlas.routes,
    mapPlans: atlas.mapPlans,
    lore: draft.lore || [],
    npcTemplates: draft.bible?.cast || [],
    questTemplates: draft.quests || [],
    continentGrid: draft.customContinent || undefined,
  });
  issues.push(...verifyWorldChunkGraph(chunkGraph, atlas.mapPlans));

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
  const hasPlans = Boolean(
    draft.atlas && Object.keys(draft.atlas.mapPlans || {}).length > 0,
  );
  let completed =
    draft.atlas && hasPlans && draft.bible && draft.quests && draft.openingProse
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

  if (!completed.atlas || Object.keys(completed.atlas.mapPlans || {}).length === 0) {
    completed = generateArchitectStage(completed, 3);
  }

  const mode = completed.mapMode || "ai-designed";
  const seedNum =
    mode === "seeded" && String(completed.worldSeed || "").trim()
      ? hashString(
          `seed:${String(completed.worldSeed).trim()}:${completed.seed.scale}:${completed.seed.mapStyle}`,
        )
      : hashString(completed.seed.title);

  const continentGrid =
    mode === "custom" && completed.customContinent
      ? { ...completed.customContinent, terrainLocked: true }
      : completed.customContinent ||
        (completed.geographySpec
          ? rasterizeGeographyToContinent(completed.geographySpec, seedNum)
          : undefined);

  const hub = completed.atlas!.nodes[0];
  const world: WorldDefinition = {
    id: `world-${slugify(completed.seed.title)}-${Date.now().toString(36)}`,
    version: 1,
    title: completed.seed.title,
    place: completed.seed.place,
    premise: completed.seed.premise,
    tone: completed.seed.tone,
    generatorVersion: GENERATOR_VERSION,
    seed: seedNum,
    director: {
      name: "Aurora",
      title: "World Director",
      style: `Literary and responsive. Tone: ${completed.seed.tone}`,
      voiceNote: completed.seed.themes,
    },
    startingLocationId: hub.id,
    startingMapId: hub.mapId || Object.keys(completed.atlas!.mapPlans)[0],
    atlasNodes: completed.atlas!.nodes,
    routes: completed.atlas!.routes,
    mapPlans: completed.atlas!.mapPlans,
    lore: completed.lore || [],
    npcTemplates: completed.bible?.cast || [],
    questTemplates: completed.quests || [],
    customBackgroundAssetId: completed.customBackgroundAssetId ?? null,
    mapMode: mode,
    worldSeed: mode === "seeded" ? completed.worldSeed || "" : undefined,
    geographySpec: completed.geographySpec || undefined,
    continentGrid,
  };

  const expandedWorld = expandWorldChunkContent(world);
  world.mapPlans = expandedWorld.mapPlans;
  world.chunkAtlas = expandedWorld.chunkAtlas;

  const { chunkGraph, regionBiomeGrid } = buildWorldChunkGraphAndRegionBiomeGrid(world);
  world.chunkGraph = chunkGraph;
  world.regionBiomeGrid = regionBiomeGrid;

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
    if (draft.mapMode === "custom" && draft.customContinent) {
      const existingPois = (draft.atlas?.nodes || []).map((n) => ({
        id: n.id,
        name: n.name,
        kind: n.kind,
        x: Math.round(n.x),
        y: Math.round(n.y),
      }));
      return [
        sys,
        {
          role: "user",
          content: `${context}
WORLD BIBLE: ${JSON.stringify(draft.bible || {})}
CUSTOM LOCKED MAP POIS: ${JSON.stringify(existingPois)}
The terrain is player-locked. Do NOT invent terrain matrices or change map geometry. Author lore entries and POI summaries only as JSON:
{
  "lore": [
    { "id": "lore-slug", "title": "Title", "category": "location|faction|history|rumor|npc", "publicText": "...", "directorSecret": "...", "linkedNodeIds": ["poi-id"], "tags": ["tag"] }
  ]
}`,
        },
      ];
    }

    return [
      sys,
      {
        role: "user",
        content: `${context}
WORLD BIBLE: ${JSON.stringify(draft.bible || {})}
Generate Stage 3 as a high-level WorldGeographySpec + Linked Lore JSON.
CRITICAL: Do NOT invent per-tile coordinates, sprite indices, or tile arrays. Only describe high-level geography (coastlineProfile, biomeZones, mountainRanges, roads, pois) and let the deterministic auto-tiler rasterize tiles:
{
  "geographySpec": {
    "coastlineProfile": "harbor-bay|continent|archipelago|peninsula|inland",
    "biomeZones": [
      { "id": "zone-1", "biome": "grass|sand|stone|snow|dirt|autumn", "centerX": 0.35, "centerY": 0.5, "radiusX": 0.4, "radiusY": 0.35, "weight": 1.2 }
    ],
    "mountainRanges": [
      { "name": "Ridge Name", "fromX": 0.35, "fromY": 0.2, "toX": 0.6, "toY": 0.4, "width": 1, "snowCapped": false }
    ],
    "pois": [
      { "id": "slug", "name": "Name", "kind": "town|settlement|landmark|dungeon", "visibility": "discovered|rumored|director-only", "x": 0.25, "y": 0.5, "summary": "...", "services": ["Inn"], "landmark": "castle|igloo|trees|crystals|mushrooms", "isStartingHub": true }
    ],
    "roads": [
      { "fromPoiId": "slug-1", "toPoiId": "slug-2", "name": "Road Name", "danger": "low|moderate|high" }
    ]
  },
  "lore": [
    { "id": "lore-slug", "title": "Title", "category": "location|faction|history|rumor|npc", "publicText": "...", "directorSecret": "...", "linkedNodeIds": ["slug"], "tags": ["tag"] }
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
    const s = next.seed;
    const mode = next.mapMode || "ai-designed";
    const seedInfo = {
      title: s.title,
      place: s.place,
      premise: s.premise,
      tone: s.tone,
      scale: s.scale,
      themes: s.themes,
      mapStyle: s.mapStyle,
      worldSeed: mode === "seeded" ? next.worldSeed : "",
    };

    const parseLoreList = (rawLore: unknown, validNodeIds: Set<string>): LoreEntry[] | null => {
      if (!Array.isArray(rawLore)) return null;
      return rawLore.slice(0, 20).map((raw, idx) => {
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
            ? l.linkedNodeIds.map((nid) => slugify(nid)).filter((nid) => validNodeIds.has(nid))
            : [],
          linkedLoreIds: [],
          tags: Array.isArray(l.tags)
            ? l.tags.slice(0, 6).map((t) => cleanText(t, 30)).filter(Boolean)
            : [],
        };
      });
    };

    if (mode === "custom" && next.customContinent) {
      const built = buildWorldGraphFromCustomMap({
        grid: next.customContinent,
        pois: next.atlas?.nodes || [],
        seedInfo,
        cast: next.bible?.cast || [],
      });
      next.customContinent = built.grid;
      next.atlas = {
        nodes: built.nodes,
        routes: built.routes,
        mapPlans: built.mapPlans,
      };
      const nodeIds = new Set(built.nodes.map((n) => n.id));
      next.lore = parseLoreList(json.lore, nodeIds) || built.lore;
    } else {
      let rawSpecObj: Record<string, unknown> | null = null;
      if (json.geographySpec && typeof json.geographySpec === "object" && !Array.isArray(json.geographySpec)) {
        rawSpecObj = json.geographySpec as Record<string, unknown>;
      } else if (Array.isArray(json.pois) || Array.isArray(json.biomeZones)) {
        rawSpecObj = json;
      } else if (Array.isArray(json.nodes) && json.nodes.length > 0) {
        // Legacy fallback adapter: translate { nodes, routes } into high-level WorldGeographySpec
        const rawNodes = json.nodes as Array<Record<string, unknown>>;
        const convertedPois = rawNodes.slice(0, 10).map((n, idx) => {
          const rawX = Number(n.x);
          const rawY = Number(n.y);
          return {
            id: slugify(n.id || n.name || `node-${idx}`),
            name: cleanText(n.name, 80, `Settlement ${idx + 1}`),
            kind: n.kind,
            visibility: n.visibility,
            x: Number.isFinite(rawX) ? (rawX > 1 ? rawX / 1000 : rawX) : 0.25 + idx * 0.2,
            y: Number.isFinite(rawY) ? (rawY > 1 ? rawY / 640 : rawY) : 0.35 + (idx % 2) * 0.25,
            summary: cleanText(n.summary, 360),
            services: Array.isArray(n.services) ? n.services : [],
            isStartingHub: idx === 0,
          };
        });
        const rawRoutes = Array.isArray(json.routes)
          ? (json.routes as Array<Record<string, unknown>>)
          : [];
        const convertedRoads = rawRoutes.map((r, idx) => ({
          fromPoiId: slugify(r.fromId || convertedPois[0]?.id),
          toPoiId: slugify(r.toId || convertedPois[1]?.id || convertedPois[0]?.id),
          name: cleanText(r.name, 80, `Route ${idx + 1}`),
          danger: r.danger === "high" || r.danger === "moderate" ? r.danger : "low",
        }));
        rawSpecObj = {
          coastlineProfile: s.mapStyle === "coastal" ? "harbor-bay" : "continent",
          biomeZones: [
            {
              id: "zone-core",
              biome: s.mapStyle === "stonework" ? "stone" : s.mapStyle === "woodland" ? "autumn" : "grass",
              centerX: 0.48,
              centerY: 0.5,
              radiusX: 0.45,
              radiusY: 0.42,
              weight: 1.1,
            },
          ],
          mountainRanges: [],
          pois: convertedPois,
          roads: convertedRoads,
        };
      } else {
        throw new Error("Stage 3 response must include 'geographySpec' or atlas nodes.");
      }

      const spec: WorldGeographySpec = validateAndSanitizeGeographySpec(rawSpecObj, seedInfo);
      const effectiveSeed =
        mode === "seeded" && String(next.worldSeed || "").trim()
          ? hashString(`seed:${String(next.worldSeed).trim()}:${s.scale}:${s.mapStyle}`)
          : hashString(`${s.title}:${s.place}:${s.premise}`);
      const grid = rasterizeGeographyToContinent(spec, effectiveSeed);
      const built = buildAtlasFromContinentAndSpec({
        spec,
        grid,
        seedInfo,
        cast: next.bible?.cast || [],
        gridSeed: effectiveSeed,
      });

      next.geographySpec = spec;
      next.customContinent = grid;
      next.atlas = {
        nodes: built.nodes,
        routes: built.routes,
        mapPlans: built.mapPlans,
      };
      const nodeIds = new Set(built.nodes.map((n) => n.id));
      next.lore = parseLoreList(json.lore, nodeIds) || built.lore;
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

