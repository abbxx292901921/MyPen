import { ATTRS, DND_5E_SKILLS, SLOTS } from "./config";
import { sanitizePaperDoll } from "./kenneyCatalog";
import type {
  AmbientCritter,
  AppSettings,
  AtlasNode,
  AttrKey,
  BiomeId,
  BuildingPrefabKind,
  BuildingStyle,
  CheckResult,
  CheckSpec,
  ChunkMetadata,
  ContinentGridData,
  ContinentTerrain,
  EquipSlot,
  HazardPlan,
  InteriorTemplateKind,
  InventoryItem,
  LandmarkStampKind,
  LoreEntry,
  MapMode,
  MapPlan,
  NpcRecord,
  PoiPlan,
  Protagonist,
  QuestRecord,
  RouteDefinition,
  RouteEventSpec,
  SaveProgress,
  SkillEntry,
  TranscriptMessage,
  WorldBiomeTheme,
  WorldDefinition,
  WorldGeographySpec,
} from "./types";

// ---------------------------------------------------------------------------
// Escaping & Rich Text AST (zero raw HTML passthrough)

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function escapeAttr(value: unknown): string {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function userTextHtml(text: unknown): string {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

export function renderRich(text: unknown): string {
  const source = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!source) return "";
  return source
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${renderInlineHtml(paragraph)}</p>`)
    .join("");
}

function renderInlineHtml(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/"([^"\n]+)"/g, '<span class="dialogue">"$1"</span>');
  out = out.replace(/\[([^\]\n]+)\]/g, '<span class="aside">[$1]</span>');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  out = out.replace(/\n/g, "<br>");
  return out;
}

export type InlineSegment =
  | { type: "text"; value: string }
  | { type: "dialogue"; value: string }
  | { type: "aside"; value: string }
  | { type: "strong"; value: string }
  | { type: "em"; value: string };

export function parseRichParagraphs(text: unknown): InlineSegment[][] {
  const source = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!source) return [];
  return source
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(parseInlineSegments);
}

const INLINE_TOKEN_RE = /("[^"\n]+"|\[[^\]\n]+\]|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;

function parseInlineSegments(paragraph: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let lastIndex = 0;
  for (const match of paragraph.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ type: "text", value: paragraph.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith('"') && token.endsWith('"')) {
      segments.push({ type: "dialogue", value: token });
    } else if (token.startsWith("[") && token.endsWith("]")) {
      segments.push({ type: "aside", value: token });
    } else if (token.startsWith("**") && token.endsWith("**")) {
      segments.push({ type: "strong", value: token.slice(2, -2) });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      segments.push({ type: "em", value: token.slice(1, -1) });
    } else {
      segments.push({ type: "text", value: token });
    }
    lastIndex = idx + token.length;
  }
  if (lastIndex < paragraph.length) {
    segments.push({ type: "text", value: paragraph.slice(lastIndex) });
  }
  return segments;
}

// ---------------------------------------------------------------------------
// Clamping, slugging, and secret stripping

export function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function clampNum(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function cleanText(value: unknown, maxLen: number, fallback = ""): string {
  const s = String(value ?? "").trim();
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

export function slugify(value: unknown): string {
  const slug = String(value ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "entry";
}

export function regenerateId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

const SENSITIVE_QUERY_KEYS = new Set([
  "key",
  "api_key",
  "apikey",
  "token",
  "access_token",
  "secret",
  "auth",
  "authorization",
  "password",
  "x-api-key",
]);

export function sanitizeEndpointUrl(rawUrl: unknown): string {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    u.username = "";
    u.password = "";
    for (const k of Array.from(u.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(k.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return "";
  }
}

export function stripSecretsFromSettings(
  settings: AppSettings,
): Omit<AppSettings, "apiKey"> & { apiKey: "" } {
  return {
    ...settings,
    endpoint: sanitizeEndpointUrl(settings.endpoint),
    apiKey: "",
  };
}

const VALID_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export function validateImageUploadFile(file: {
  type: string;
  size: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!VALID_IMAGE_TYPES.has(String(file.type || "").toLowerCase())) {
    return {
      ok: false,
      reason: "Only PNG, JPEG, or WebP images are supported.",
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      reason: "Image must be non-empty and under 4 MB.",
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Check normalization (prevents XSS / untrusted check result payloads)

export function normalizeCheckSpec(raw: unknown): CheckSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const attr = ATTRS.includes(r.attr as AttrKey) ? (r.attr as AttrKey) : "wis";
  const dc = clampInt(r.dc, 5, 30, 12);
  return {
    attr,
    skill: cleanText(r.skill, 60),
    dc,
    stakes: cleanText(r.stakes, 240),
  };
}

export function normalizeCheckResult(raw: unknown): CheckResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const attr = ATTRS.includes(r.attr as AttrKey) ? (r.attr as AttrKey) : "wis";
  const roll = clampInt(r.roll, 1, 20, 10);
  const modifier = clampInt(r.modifier, -10, 20, 0);
  const dc = clampInt(r.dc, 5, 30, 12);
  const total = roll + modifier;
  const crit = roll === 20 ? "success" : roll === 1 ? "failure" : null;
  const success = crit ? crit === "success" : total >= dc;
  const skill = cleanText(r.skill, 60);
  const label = cleanText(r.label, 80, skill ? `${skill} check` : `${attr.toUpperCase()} check`);
  const stakes = cleanText(r.stakes, 240);
  const sign = modifier >= 0 ? "+" : "−";
  return {
    attr,
    skill,
    dc,
    roll,
    modifier,
    total,
    success,
    crit,
    label,
    stakes,
    text: `d20 ${roll} ${sign} ${Math.abs(modifier)} = ${total} vs DC ${dc} — ${
      crit === "success"
        ? "critical success"
        : crit === "failure"
          ? "critical failure"
          : success
            ? "success"
            : "failure"
    }`,
  };
}

// ---------------------------------------------------------------------------
// Character & NPC import validation

export interface CharacterImportPreview {
  kind: "protagonist" | "npc";
  protagonist: Protagonist;
  attributes: Record<AttrKey, number>;
  skills: SkillEntry[];
  inventory: InventoryItem[];
  npcRecord: NpcRecord;
  warnings: string[];
}

export function validateCharacterImport(raw: unknown): CharacterImportPreview {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Character file must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];

  const sourceChar =
    obj.protagonist && typeof obj.protagonist === "object"
      ? (obj.protagonist as Record<string, unknown>)
      : obj;

  const name = cleanText(sourceChar.name, 60);
  if (!name) {
    throw new Error("Character import requires a non-empty name.");
  }

  const kind: "protagonist" | "npc" =
    obj.kind === "npc" || obj.role !== undefined ? "npc" : "protagonist";

  const protagonist: Protagonist = {
    name,
    pronouns: cleanText(sourceChar.pronouns, 30, "they/them"),
    description: cleanText(sourceChar.description ?? obj.note, 500, "A traveler with an unwritten past."),
    race: cleanText(sourceChar.race, 40) || undefined,
    background: cleanText(sourceChar.background, 40) || undefined,
    archetype: cleanText(sourceChar.archetype ?? obj.role, 40) || undefined,
    level: clampInt(sourceChar.level, 1, 20, 1),
    xp: clampInt(sourceChar.xp, 0, 1_000_000, 0),
    portraitAssetId: null,
    paperDoll: sourceChar.paperDoll ? sanitizePaperDoll(sourceChar.paperDoll) : undefined,
  };

  if (Number(sourceChar.level) !== protagonist.level && sourceChar.level !== undefined) {
    warnings.push(`Level clamped to ${protagonist.level}.`);
  }

  const rawAttrs =
    (obj.attributes && typeof obj.attributes === "object"
      ? (obj.attributes as Record<string, unknown>)
      : {}) || {};
  const attributes: Record<AttrKey, number> = {
    str: clampInt(rawAttrs.str, 1, 30, 10),
    dex: clampInt(rawAttrs.dex, 1, 30, 10),
    con: clampInt(rawAttrs.con, 1, 30, 10),
    int: clampInt(rawAttrs.int, 1, 30, 10),
    wis: clampInt(rawAttrs.wis, 1, 30, 10),
    cha: clampInt(rawAttrs.cha, 1, 30, 10),
  };

  const skills: SkillEntry[] = [];
  if (Array.isArray(obj.skills)) {
    for (const entry of obj.skills.slice(0, 24)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const sName = cleanText(e.name, 60);
      if (!sName) continue;
      const canonical = DND_5E_SKILLS.find(
        (k) => k.name.toLowerCase() === sName.toLowerCase(),
      );
      const attr = ATTRS.includes(e.attr as AttrKey)
        ? (e.attr as AttrKey)
        : canonical?.attr || "wis";
      skills.push({
        name: sName,
        attr,
        rank: clampInt(e.rank, 0, 6, 1),
      });
    }
  }

  const inventory: InventoryItem[] = [];
  const usedIds = new Set<string>();
  if (Array.isArray(obj.inventory)) {
    for (const rawItem of obj.inventory.slice(0, 50)) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const item = rawItem as Record<string, unknown>;
      const iName = cleanText(item.name, 80);
      if (!iName) continue;
      let id = slugify(iName);
      let n = 2;
      while (usedIds.has(id)) {
        id = `${slugify(iName)}-${n}`;
        n += 1;
      }
      usedIds.add(id);
      const slot = SLOTS.includes(item.slot as EquipSlot)
        ? (item.slot as EquipSlot)
        : null;
      inventory.push({
        id,
        name: iName,
        note: cleanText(item.note, 240),
        qty: clampInt(item.qty, 1, 999, 1),
        slot,
      });
    }
  }

  const npcRecord: NpcRecord = {
    id: regenerateId("npc"),
    name,
    role: cleanText(obj.role ?? protagonist.archetype, 80, "Traveler"),
    note: protagonist.description.slice(0, 300),
    attitude: cleanText(obj.attitude, 40, "neutral"),
  };

  return {
    kind,
    protagonist,
    attributes,
    skills,
    inventory,
    npcRecord,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// World Definition validator (regenerates/sanitizes untrusted world JSON)

export function validateWorldImport(raw: unknown): WorldDefinition {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("World file must be a JSON object.");
  }
  const w = raw as Record<string, unknown>;
  const title = cleanText(w.title, 100);
  if (!title) {
    throw new Error("World import requires a title.");
  }

  const nodesRaw = Array.isArray(w.atlasNodes) ? w.atlasNodes : [];
  if (nodesRaw.length === 0) {
    throw new Error("World import must contain at least one atlas node.");
  }

  const nodeIdMap = new Map<string, string>();
  const atlasNodes: AtlasNode[] = [];
  for (let i = 0; i < Math.min(nodesRaw.length, 40); i += 1) {
    const n = nodesRaw[i] as Record<string, unknown>;
    if (!n || typeof n !== "object") continue;
    const oldId = cleanText(n.id, 60, `node-${i}`);
    const newId = slugify(oldId) + (nodeIdMap.has(slugify(oldId)) ? `-${i}` : "");
    nodeIdMap.set(oldId, newId);
    const vis = (
      ["discovered", "rumored", "locked", "hidden", "director-only"] as const
    ).includes(n.visibility as AtlasNode["visibility"])
      ? (n.visibility as AtlasNode["visibility"])
      : "discovered";
    const kind = (
      ["city", "town", "settlement", "dungeon", "landmark", "interior"] as const
    ).includes(n.kind as AtlasNode["kind"])
      ? (n.kind as AtlasNode["kind"])
      : "settlement";
    atlasNodes.push({
      id: newId,
      name: cleanText(n.name, 80, `Place ${i + 1}`),
      kind,
      parentId: n.parentId ? cleanText(n.parentId, 60) : null,
      mapId: n.mapId ? slugify(n.mapId) : null,
      x: clampNum(n.x, 40, 960, 200 + i * 150),
      y: clampNum(n.y, 40, 600, 300),
      visibility: vis,
      summary: cleanText(n.summary, 400),
      services: Array.isArray(n.services)
        ? n.services.slice(0, 12).map((s) => cleanText(s, 40)).filter(Boolean)
        : [],
      loreIds: Array.isArray(n.loreIds)
        ? n.loreIds.slice(0, 20).map((s) => slugify(s))
        : [],
      hydrated: typeof n.hydrated === "boolean" ? n.hydrated : undefined,
    });
  }

  if (atlasNodes.length === 0) {
    throw new Error("World import had no valid atlas nodes.");
  }

  // Remap parentId references safely
  for (const node of atlasNodes) {
    if (node.parentId && nodeIdMap.has(node.parentId)) {
      node.parentId = nodeIdMap.get(node.parentId)!;
    } else if (node.parentId && !atlasNodes.some((x) => x.id === node.parentId)) {
      node.parentId = null;
    }
  }

  const VALID_BIOMES: readonly BiomeId[] = [
    "harbor",
    "coastal-marsh",
    "wooded-causeway",
    "interior-tavern",
    "interior-shop",
    "interior-stone",
    "river-ford",
    "wooded-clearing",
    "overlook",
    "cave",
    "dungeon",
  ];
  const VALID_EVENT_KINDS: readonly RouteEventSpec["kind"][] = [
    "trader",
    "pilgrim",
    "weather",
    "rumor",
    "broken-cart",
    "animal-sign",
    "quiet-rest",
    "discovery",
    "danger",
  ];
  const VALID_POI_KINDS: readonly PoiPlan["kind"][] = [
    "examine",
    "service",
    "lore",
    "quest",
    "rest",
    "secret",
  ];

  const routesRaw = Array.isArray(w.routes) ? w.routes : [];
  const routes: RouteDefinition[] = [];
  for (let i = 0; i < Math.min(routesRaw.length, 60); i += 1) {
    const r = routesRaw[i] as Record<string, unknown>;
    if (!r || typeof r !== "object") continue;
    const fromId = nodeIdMap.get(cleanText(r.fromId, 60)) || atlasNodes[0].id;
    const toId = nodeIdMap.get(cleanText(r.toId, 60)) || atlasNodes[0].id;
    const biome = VALID_BIOMES.includes(r.biome as BiomeId)
      ? (r.biome as BiomeId)
      : "coastal-marsh";
    routes.push({
      id: slugify(r.id || r.name || `route-${i}`),
      name: cleanText(r.name, 80, `Route ${i + 1}`),
      fromId,
      toId,
      biome,
      length: clampInt(r.length, 2, 12, 4),
      seed: clampInt(r.seed, 1, 999_999_999, 1000 + i),
      danger:
        r.danger === "high" || r.danger === "moderate" ? r.danger : "low",
      weatherExposure: cleanText(r.weatherExposure, 120, "open road"),
      landmarks: Array.isArray(r.landmarks)
        ? r.landmarks.slice(0, 12).map((l) => cleanText(l, 80)).filter(Boolean)
        : [],
      mapPlanId: slugify(r.mapPlanId || `route-map-${i}`),
      eventTable: Array.isArray(r.eventTable)
        ? r.eventTable.slice(0, 16).map((ev, j) => {
            const e = (ev && typeof ev === "object" ? ev : {}) as Record<string, unknown>;
            const evKind = VALID_EVENT_KINDS.includes(e.kind as RouteEventSpec["kind"])
              ? (e.kind as RouteEventSpec["kind"])
              : "rumor";
            return {
              id: slugify(e.id || `ev-${j}`),
              kind: evKind,
              title: cleanText(e.title, 80, "Roadside Sight"),
              description: cleanText(e.description, 320, "Mist drifts over the ditches."),
              stakes: cleanText(e.stakes, 200, "Observe or continue."),
              peaceful: e.peaceful !== false,
            };
          })
        : [],
      isSecret: typeof r.isSecret === "boolean" ? r.isSecret : undefined,
      gridPath: Array.isArray(r.gridPath)
        ? r.gridPath
            .slice(0, 120)
            .filter((pt): pt is Record<string, unknown> => Boolean(pt && typeof pt === "object"))
            .map((pt) => ({
              x: clampInt(pt.x, 0, 24, 0),
              y: clampInt(pt.y, 0, 15, 0),
            }))
        : undefined,
    });
  }

  const rawPlans =
    w.mapPlans && typeof w.mapPlans === "object" && !Array.isArray(w.mapPlans)
      ? (w.mapPlans as Record<string, unknown>)
      : {};
  const mapPlans: Record<string, MapPlan> = {};
  for (const [key, val] of Object.entries(rawPlans).slice(0, 80)) {
    if (!val || typeof val !== "object") continue;
    const p = val as Record<string, unknown>;
    const cleanId = slugify(p.id || key);
    const kind = (["settlement", "route", "interior", "pocket"] as const).includes(
      p.kind as MapPlan["kind"],
    )
      ? (p.kind as MapPlan["kind"])
      : "settlement";
    const maxMapDim = kind === "route" ? 200 : 48;
    const width = clampInt(p.width, 8, maxMapDim, 18);
    const height = clampInt(p.height, 8, maxMapDim, 14);
    const spawnObj = (p.spawn && typeof p.spawn === "object" ? p.spawn : {}) as Record<
      string,
      unknown
    >;
    const planBiome = VALID_BIOMES.includes(p.biome as BiomeId)
      ? (p.biome as BiomeId)
      : kind === "interior"
        ? "interior-tavern"
        : "harbor";
    const VALID_THEMES: readonly WorldBiomeTheme[] = [
      "forested-town",
      "farmland-hamlet",
      "highland-cliff",
      "riverland",
      "capital-city",
      "desert-badlands",
    ];
    const VALID_STYLES: readonly BuildingStyle[] = ["timber", "sandstone", "light_stone", "slate"];
    const VALID_PREFABS: readonly BuildingPrefabKind[] = [
      "tavern",
      "cottage",
      "smithy",
      "market",
      "guildhall",
      "keep",
      "ruin",
    ];
    const VALID_INT_TEMPLATES: readonly InteriorTemplateKind[] = [
      "tavern_taproom",
      "inn_quarters",
      "smithy",
      "herbalist_cottage",
      "general_store",
      "guardhouse",
      "cellar",
      "watchtower",
      "crypt",
      "cave_greybox",
      "dungeon_greybox",
    ];
    const VALID_CHUNK_WATER: readonly ChunkMetadata["waterFeature"][] = [
      "none",
      "brook",
      "river",
      "pond",
      "lake",
      "coast",
    ];
    const VALID_ROUTE_TEMPLATES: readonly NonNullable<ChunkMetadata["template"]>[] = [
      "straight",
      "elbow",
      "zigzag",
      "junction",
      "dead_end",
      "waterside",
      "highland_pass",
    ];
    const VALID_CHUNK_PURPOSES: readonly NonNullable<ChunkMetadata["purpose"]>[] = [
      "overlook",
      "campsite",
      "secret",
      "cave",
      "enemy",
      "lore_gate",
    ];
    const sanitizeChunk = (raw: unknown, fallbackId: string): ChunkMetadata | undefined => {
      if (!raw || typeof raw !== "object") return undefined;
      const c = raw as Record<string, unknown>;
      return {
        id: cleanText(c.id, 80, fallbackId),
        gridX: clampInt(c.gridX, 0, 24, 2),
        gridY: clampInt(c.gridY, 0, 15, 2),
        biomeTheme: VALID_THEMES.includes(c.biomeTheme as WorldBiomeTheme)
          ? (c.biomeTheme as WorldBiomeTheme)
          : "forested-town",
        template: VALID_ROUTE_TEMPLATES.includes(c.template as NonNullable<ChunkMetadata["template"]>)
          ? (c.template as NonNullable<ChunkMetadata["template"]>)
          : undefined,
        waterFeature: VALID_CHUNK_WATER.includes(c.waterFeature as ChunkMetadata["waterFeature"])
          ? (c.waterFeature as ChunkMetadata["waterFeature"])
          : "none",
        mountainInfluence: clampNum(c.mountainInfluence, 0, 1, 0),
        cityGroupId: c.cityGroupId ? cleanText(c.cityGroupId, 60) : undefined,
        district: c.district ? cleanText(c.district, 40) : undefined,
        purpose: VALID_CHUNK_PURPOSES.includes(c.purpose as NonNullable<ChunkMetadata["purpose"]>)
          ? (c.purpose as NonNullable<ChunkMetadata["purpose"]>)
          : undefined,
        parentChunkId: c.parentChunkId ? cleanText(c.parentChunkId, 80) : undefined,
        cells: Array.isArray(c.cells)
          ? c.cells.slice(0, 80).map((pt) => {
              const cell = (pt && typeof pt === "object" ? pt : {}) as Record<string, unknown>;
              return {
                x: clampInt(cell.x, 0, 24, 0),
                y: clampInt(cell.y, 0, 15, 0),
              };
            })
          : undefined,
        orderIndex: Number.isFinite(Number(c.orderIndex))
          ? clampInt(c.orderIndex, 0, 32, 0)
          : undefined,
        chainLength: Number.isFinite(Number(c.chainLength))
          ? clampInt(c.chainLength, 1, 32, 1)
          : undefined,
      };
    };
    const sanitizeHazards = (raw: unknown, width: number, height: number): HazardPlan[] | undefined => {
      if (!Array.isArray(raw)) return undefined;
      return raw
        .slice(0, 24)
        .map((item, index) => {
          const hr = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
          const kind = (["spikes", "darts", "lava", "collapsing_floor"] as const).includes(
            hr.kind as HazardPlan["kind"],
          )
            ? (hr.kind as HazardPlan["kind"])
            : "spikes";
          return {
            id: cleanText(hr.id, 80, `hazard-${index}`),
            kind,
            x: clampInt(hr.x, 1, width - 2, 2),
            y: clampInt(hr.y, 1, height - 2, 2),
            dc: clampInt(hr.dc, 8, 20, 12),
            damage: clampInt(hr.damage, 1, 20, 4),
            attr: ATTRS.includes(hr.attr as AttrKey) ? (hr.attr as AttrKey) : "dex",
            description: cleanText(hr.description, 240),
          };
        });
    };
    const VALID_PORTALS = new Set([
      "exit",
      "door",
      "stair_up",
      "stair_down",
      "ladder_up",
      "ladder_down",
    ]);

    mapPlans[cleanId] = {
      id: cleanId,
      name: cleanText(p.name, 80, cleanId),
      parentId: p.parentId ? slugify(p.parentId) : null,
      atlasNodeId: p.atlasNodeId
        ? nodeIdMap.get(cleanText(p.atlasNodeId, 60)) || null
        : null,
      kind,
      biome: planBiome,
      biomeTheme: VALID_THEMES.includes(p.biomeTheme as WorldBiomeTheme)
        ? (p.biomeTheme as WorldBiomeTheme)
        : undefined,
      buildingStyle: VALID_STYLES.includes(p.buildingStyle as BuildingStyle)
        ? (p.buildingStyle as BuildingStyle)
        : undefined,
      interiorTemplate: VALID_INT_TEMPLATES.includes(p.interiorTemplate as InteriorTemplateKind)
        ? (p.interiorTemplate as InteriorTemplateKind)
        : undefined,
      subFloorParentId: p.subFloorParentId ? slugify(p.subFloorParentId) : undefined,
      floorLevel: Number.isFinite(Number(p.floorLevel))
        ? clampInt(p.floorLevel, -5, 10, 1)
        : undefined,
      width,
      height,
      seed: clampInt(p.seed, 1, 999_999_999, 42),
      generatorVersion: clampInt(p.generatorVersion, 1, 99, 1),
      spawn: {
        x: clampInt(spawnObj.x, 1, width - 2, Math.floor(width / 2)),
        y: clampInt(spawnObj.y, 1, height - 2, Math.floor(height / 2)),
      },
      buildings: Array.isArray(p.buildings)
        ? p.buildings.slice(0, 20).map((b, bi) => {
            const br = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
            return {
              id: slugify(br.id || `b-${bi}`),
              name: cleanText(br.name, 80, "Building"),
              x: clampInt(br.x, 1, width - 5, 3),
              y: clampInt(br.y, 1, height - 5, 3),
              w: clampInt(br.w, 3, 12, 5),
              h: clampInt(br.h, 3, 10, 4),
              targetMapId: slugify(br.targetMapId || cleanId),
              doorOffsetX: clampInt(br.doorOffsetX, 1, 10, 2),
              style: VALID_STYLES.includes(br.style as BuildingStyle)
                ? (br.style as BuildingStyle)
                : undefined,
              prefabKind: VALID_PREFABS.includes(br.prefabKind as BuildingPrefabKind)
                ? (br.prefabKind as BuildingPrefabKind)
                : undefined,
              windowColumns: Array.isArray(br.windowColumns)
                ? br.windowColumns
                    .slice(0, 8)
                    .map((c) => clampInt(c, 1, 10, 1))
                : undefined,
              elevation: Number.isFinite(Number(br.elevation))
                ? clampInt(br.elevation, 0, 2, 0)
                : undefined,
            };
          })
        : undefined,
      pois: Array.isArray(p.pois)
        ? p.pois.slice(0, 24).map((poi, pi) => {
            const pr = (poi && typeof poi === "object" ? poi : {}) as Record<string, unknown>;
            const poiKind = VALID_POI_KINDS.includes(pr.kind as PoiPlan["kind"])
              ? (pr.kind as PoiPlan["kind"])
              : "examine";
            return {
              id: slugify(pr.id || `poi-${pi}`),
              name: cleanText(pr.name, 80, "Landmark"),
              kind: poiKind,
              x: clampInt(pr.x, 1, width - 2, 4),
              y: clampInt(pr.y, 1, height - 2, 4),
              description: cleanText(pr.description, 320),
              loreId: pr.loreId ? slugify(pr.loreId) : undefined,
              revealNodeId: pr.revealNodeId ? nodeIdMap.get(cleanText(pr.revealNodeId, 60)) || slugify(pr.revealNodeId) : undefined,
              secretKey: pr.secretKey ? cleanText(pr.secretKey, 100) : undefined,
            };
          })
        : [],
      npcs: Array.isArray(p.npcs)
        ? p.npcs.slice(0, 24).map((npc, ni) => {
            const nr = (npc && typeof npc === "object" ? npc : {}) as Record<string, unknown>;
            return {
              npcId: slugify(nr.npcId || nr.name || `npc-${ni}`),
              name: cleanText(nr.name, 80, "Traveler"),
              role: cleanText(nr.role, 60),
              x: clampInt(nr.x, 1, width - 2, 5),
              y: clampInt(nr.y, 1, height - 2, 5),
              spriteHue: /^#[0-9a-f]{6}$/i.test(String(nr.spriteHue || ""))
                ? String(nr.spriteHue)
                : "#d9a65c",
            };
          })
        : [],
      critters: Array.isArray(p.critters)
        ? p.critters.slice(0, 16).map((c, ci) => {
            const cr = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
            const cKind = (["cow", "sheep", "pig", "slime", "skeleton"] as const).includes(
              cr.kind as AmbientCritter["kind"],
            )
              ? (cr.kind as AmbientCritter["kind"])
              : "sheep";
            return {
              id: slugify(cr.id || `critter-${ci}`),
              kind: cKind,
              x: clampInt(cr.x, 1, width - 2, 4),
              y: clampInt(cr.y, 1, height - 2, 4),
              patrolRadius: clampInt(cr.patrolRadius, 0, 6, 2),
              hostile: Boolean(cr.hostile),
            };
          })
        : undefined,
      chunk: sanitizeChunk(p.chunk, cleanId),
      hazards: sanitizeHazards(p.hazards, width, height),
      exits: Array.isArray(p.exits)
        ? p.exits.slice(0, 12).map((ex, ei) => {
            const er = (ex && typeof ex === "object" ? ex : {}) as Record<string, unknown>;
            return {
              side:
                er.side === "north" ||
                er.side === "south" ||
                er.side === "east" ||
                er.side === "west"
                  ? er.side
                  : "door",
              x: clampInt(er.x, 0, width - 1, Math.floor(width / 2)),
              y: clampInt(er.y, 0, height - 1, height - 1),
              targetMapId: slugify(er.targetMapId || cleanId),
              targetSpawnX: clampInt(er.targetSpawnX, 0, 200, 5),
              targetSpawnY: clampInt(er.targetSpawnY, 0, 200, 5),
              label: cleanText(er.label, 80, `Exit ${ei + 1}`),
              portalKind:
                typeof er.portalKind === "string" && VALID_PORTALS.has(er.portalKind)
                  ? (er.portalKind as NonNullable<MapPlan["exits"]>[number]["portalKind"])
                  : undefined,
              gateStatus:
                er.gateStatus === "gated" || er.gateStatus === "unbuilt_stub"
                  ? er.gateStatus
                  : "open",
              blockReason: er.blockReason ? cleanText(er.blockReason, 160) : undefined,
            };
          })
        : [],
    };
  }

  const loreRaw = Array.isArray(w.lore) ? w.lore : [];
  const lore: LoreEntry[] = loreRaw.slice(0, 80).map((entry, idx) => {
    const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const cat = (
      ["location", "npc", "faction", "history", "rumor", "item", "quest"] as const
    ).includes(e.category as LoreEntry["category"])
      ? (e.category as LoreEntry["category"])
      : "location";
    return {
      id: slugify(e.id || e.title || `lore-${idx}`),
      title: cleanText(e.title, 100, `Lore ${idx + 1}`),
      category: cat,
      publicText: cleanText(e.publicText, 1200),
      directorSecret: cleanText(e.directorSecret, 1200),
      linkedNodeIds: Array.isArray(e.linkedNodeIds)
        ? e.linkedNodeIds
            .slice(0, 16)
            .map((nid) => nodeIdMap.get(cleanText(nid, 60)) || slugify(nid))
        : [],
      linkedLoreIds: Array.isArray(e.linkedLoreIds)
        ? e.linkedLoreIds.slice(0, 16).map((lid) => slugify(lid))
        : [],
      tags: Array.isArray(e.tags)
        ? e.tags.slice(0, 10).map((t) => cleanText(t, 30)).filter(Boolean)
        : [],
    };
  });

  const npcTemplatesRaw = Array.isArray(w.npcTemplates) ? w.npcTemplates : [];
  const usedNpcIds = new Set<string>();
  const npcTemplates: NpcRecord[] = npcTemplatesRaw
    .slice(0, 80)
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && cleanText((item as Record<string, unknown>).name, 80)),
    )
    .map((n, i) => {
      let id = slugify(n.id || n.name || `npc-${i}`);
      while (usedNpcIds.has(id)) id = `${id}-${i}`;
      usedNpcIds.add(id);
      const rawLoc = n.locationId ? cleanText(n.locationId, 60) : "";
      const mappedLoc = rawLoc ? nodeIdMap.get(rawLoc) || slugify(rawLoc) : undefined;
      return {
        id,
        name: cleanText(n.name, 80),
        role: cleanText(n.role, 80),
        note: cleanText(n.note, 300),
        attitude: cleanText(n.attitude, 40, "neutral"),
        locationId: mappedLoc,
        mapId: n.mapId ? slugify(n.mapId) : undefined,
        portraitAssetId: null,
      };
    });

  const questTemplatesRaw = Array.isArray(w.questTemplates) ? w.questTemplates : [];
  const usedQuestIds = new Set<string>();
  const questTemplates: QuestRecord[] = questTemplatesRaw
    .slice(0, 80)
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && cleanText((item as Record<string, unknown>).title, 100)),
    )
    .map((q, i) => {
      let id = slugify(q.id || q.title || `quest-${i}`);
      while (usedQuestIds.has(id)) id = `${id}-${i}`;
      usedQuestIds.add(id);
      const rawTarget = q.targetNodeId ? cleanText(q.targetNodeId, 60) : "";
      const mappedTarget = rawTarget
        ? nodeIdMap.get(rawTarget) || (atlasNodes.some((n) => n.id === slugify(rawTarget)) ? slugify(rawTarget) : undefined)
        : undefined;
      return {
        id,
        title: cleanText(q.title, 100),
        detail: cleanText(q.detail, 400),
        status: q.status === "complete" ? "complete" : "active",
        targetNodeId: mappedTarget,
      };
    });

  const startMapId =
    w.startingMapId && mapPlans[slugify(w.startingMapId)]
      ? slugify(w.startingMapId)
      : Object.keys(mapPlans)[0] || atlasNodes[0].mapId || "start-map";

  if (!mapPlans[startMapId]) {
    mapPlans[startMapId] = {
      id: startMapId,
      name: atlasNodes[0].name,
      parentId: null,
      atlasNodeId: atlasNodes[0].id,
      kind: "settlement",
      biome: "harbor",
      width: 18,
      height: 14,
      seed: 101,
      generatorVersion: 1,
      spawn: { x: 9, y: 7 },
      pois: [],
      npcs: [],
      exits: [],
    };
  }

  const VALID_MAP_MODES: readonly MapMode[] = ["ai-designed", "seeded", "custom"];
  const mapMode = VALID_MAP_MODES.includes(w.mapMode as MapMode)
    ? (w.mapMode as MapMode)
    : undefined;
  const worldSeed =
    typeof w.worldSeed === "string" && w.worldSeed.trim()
      ? cleanText(w.worldSeed, 80)
      : undefined;

  const VALID_TERRAINS: readonly ContinentTerrain[] = [
    "water",
    "grass",
    "sand",
    "stone",
    "snow",
    "dirt",
    "autumn",
  ];
  const VALID_LANDMARKS: readonly LandmarkStampKind[] = [
    "castle",
    "igloo",
    "trees",
    "crystals",
    "mushrooms",
  ];

  let continentGrid: ContinentGridData | undefined;
  if (w.continentGrid && typeof w.continentGrid === "object" && !Array.isArray(w.continentGrid)) {
    const cg = w.continentGrid as Record<string, unknown>;
    const rows = Array.isArray(cg.terrain) ? cg.terrain : [];
    const expectedH = 16;
    const expectedW = 25;
    if (rows.length === expectedH && rows.every((r) => Array.isArray(r) && r.length === expectedW)) {
      const terrain: ContinentTerrain[][] = rows.map((row) =>
        (row as unknown[]).map((cell) =>
          VALID_TERRAINS.includes(cell as ContinentTerrain) ? (cell as ContinentTerrain) : "water",
        ),
      );
      const rawRoads = Array.isArray(cg.roads) ? cg.roads : [];
      const roads: boolean[][] = Array.from({ length: expectedH }, (_, ry) => {
        const rr = rawRoads[ry];
        return Array.isArray(rr) && rr.length === expectedW
          ? rr.map((v) => Boolean(v))
          : Array.from({ length: expectedW }, () => false);
      });
      const rawMarks = Array.isArray(cg.landmarks) ? cg.landmarks : [];
      const landmarks = rawMarks
        .slice(0, 120)
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
        .map((l) => ({
          x: clampInt(l.x, 0, expectedW - 1, 0),
          y: clampInt(l.y, 0, expectedH - 1, 0),
          kind: VALID_LANDMARKS.includes(l.kind as LandmarkStampKind)
            ? (l.kind as LandmarkStampKind)
            : "trees",
          variant: Number.isFinite(Number(l.variant)) ? Math.round(Number(l.variant)) : 0,
        }));
      continentGrid = {
        width: expectedW,
        height: expectedH,
        terrain,
        roads,
        landmarks,
        terrainLocked: Boolean(cg.terrainLocked),
      };
    }
  }

  let geographySpec: WorldGeographySpec | undefined;
  if (w.geographySpec && typeof w.geographySpec === "object" && !Array.isArray(w.geographySpec)) {
    const gs = w.geographySpec as Record<string, unknown>;
    const coast = (["harbor-bay", "continent", "archipelago", "peninsula", "inland"] as const).includes(
      gs.coastlineProfile as WorldGeographySpec["coastlineProfile"],
    )
      ? (gs.coastlineProfile as WorldGeographySpec["coastlineProfile"])
      : "continent";
    const validLandBiomes = VALID_TERRAINS.filter(
      (t): t is Exclude<ContinentTerrain, "water"> => t !== "water",
    );
    geographySpec = {
      coastlineProfile: coast,
      biomeZones: Array.isArray(gs.biomeZones)
        ? gs.biomeZones
            .slice(0, 8)
            .filter((z): z is Record<string, unknown> => Boolean(z && typeof z === "object"))
            .map((z, idx) => ({
              id: slugify(z.id || `zone-${idx}`),
              biome: validLandBiomes.includes(z.biome as Exclude<ContinentTerrain, "water">)
                ? (z.biome as Exclude<ContinentTerrain, "water">)
                : "grass",
              centerX: clampNum(z.centerX, 0.05, 0.95, 0.5),
              centerY: clampNum(z.centerY, 0.05, 0.95, 0.5),
              radiusX: clampNum(z.radiusX, 0.1, 0.8, 0.35),
              radiusY: clampNum(z.radiusY, 0.1, 0.8, 0.32),
              weight: clampNum(z.weight, 0.3, 3, 1),
            }))
        : [],
      mountainRanges: Array.isArray(gs.mountainRanges)
        ? gs.mountainRanges
            .slice(0, 6)
            .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
            .map((m, idx) => ({
              name: cleanText(m.name, 60, `Ridge ${idx + 1}`),
              fromX: clampNum(m.fromX, 0.05, 0.95, 0.3),
              fromY: clampNum(m.fromY, 0.05, 0.95, 0.25),
              toX: clampNum(m.toX, 0.05, 0.95, 0.6),
              toY: clampNum(m.toY, 0.05, 0.95, 0.45),
              width: clampInt(m.width, 1, 3, 1),
              snowCapped: Boolean(m.snowCapped),
            }))
        : [],
      roads: Array.isArray(gs.roads)
        ? gs.roads
            .slice(0, 20)
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
            .map((r, idx) => ({
              fromPoiId: nodeIdMap.get(cleanText(r.fromPoiId, 60)) || slugify(r.fromPoiId),
              toPoiId: nodeIdMap.get(cleanText(r.toPoiId, 60)) || slugify(r.toPoiId),
              name: cleanText(r.name, 80, `Road ${idx + 1}`),
              danger: r.danger === "high" || r.danger === "moderate" ? r.danger : "low",
              isSecret: typeof r.isSecret === "boolean" ? r.isSecret : undefined,
            }))
        : [],
      pois: Array.isArray(gs.pois)
        ? gs.pois
            .slice(0, 20)
            .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
            .map((p, idx) => ({
              id: nodeIdMap.get(cleanText(p.id, 60)) || slugify(p.id || p.name || `poi-${idx}`),
              name: cleanText(p.name, 80, `Point ${idx + 1}`),
              kind: (["city", "town", "settlement", "dungeon", "landmark", "interior"] as const).includes(
                p.kind as AtlasNode["kind"],
              )
                ? (p.kind as AtlasNode["kind"])
                : "settlement",
              visibility: (["discovered", "rumored", "locked", "hidden", "director-only"] as const).includes(
                p.visibility as AtlasNode["visibility"],
              )
                ? (p.visibility as AtlasNode["visibility"])
                : "discovered",
              x: clampNum(p.x, 0.05, 0.95, 0.5),
              y: clampNum(p.y, 0.05, 0.95, 0.5),
              summary: cleanText(p.summary, 360),
              services: Array.isArray(p.services)
                ? p.services.slice(0, 8).map((s) => cleanText(s, 40)).filter(Boolean)
                : [],
              landmark: VALID_LANDMARKS.includes(p.landmark as LandmarkStampKind)
                ? (p.landmark as LandmarkStampKind)
                : undefined,
              isStartingHub: Boolean(p.isStartingHub),
            }))
        : [],
    };
  }

  return {
    id: regenerateId("world"),
    version: clampInt(w.version, 1, 999_999, 1),
    title,
    place: cleanText(w.place, 100, atlasNodes[0].name),
    premise: cleanText(w.premise, 600),
    tone: cleanText(w.tone, 200, "literary mystery"),
    generatorVersion: clampInt(w.generatorVersion, 1, 99, 1),
    seed: clampInt(w.seed, 1, 999_999_999, 1847),
    director: {
      name: "Aurora",
      title: "World Director",
      style: cleanText(
        (w.director as Record<string, unknown> | undefined)?.style,
        240,
        "Literary, sensory, unhurried.",
      ),
      voiceNote: cleanText(
        (w.director as Record<string, unknown> | undefined)?.voiceNote,
        200,
      ),
    },
    startingLocationId:
      nodeIdMap.get(cleanText(w.startingLocationId, 60)) || atlasNodes[0].id,
    startingMapId: startMapId,
    atlasNodes,
    routes,
    mapPlans,
    lore,
    npcTemplates,
    questTemplates,
    customBackgroundAssetId: null,
    mapMode,
    worldSeed,
    geographySpec,
    continentGrid,
  };
}

// ---------------------------------------------------------------------------
// Strict Save Export / Import validation

export interface ValidatedSaveImport {
  save: SaveProgress;
  messages: TranscriptMessage[];
  world: WorldDefinition | null;
}

export function validateSaveImport(
  raw: unknown,
  hydrateFn: (rawState: unknown, fallbackWorld?: WorldDefinition) => SaveProgress,
): ValidatedSaveImport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Import file must be a JSON object.");
  }
  const data = raw as Record<string, unknown>;
  if (data.format !== "mypen-save" && data.format !== "mypen-bundle") {
    throw new Error("That file is not a valid MyPen save export.");
  }
  if (!data.save || typeof data.save !== "object") {
    throw new Error("Save data is missing or malformed.");
  }
  if (!Array.isArray(data.messages)) {
    throw new Error("Save transcript is missing.");
  }

  const world = data.world ? validateWorldImport(data.world) : null;
  const saveId = regenerateId("save");
  const rawSaveObj = data.save as Record<string, unknown>;
  const rawState = rawSaveObj.state ?? rawSaveObj;
  const hydrated = hydrateFn(rawState, world || undefined);
  hydrated.id = saveId;
  if (world) hydrated.worldId = world.id;

  // Logical timestamp initialization from imported transcript
  let baseStamp = Date.now() - Math.min(data.messages.length, 500) * 1000;
  const messages: TranscriptMessage[] = [];

  for (const rawMsg of data.messages.slice(0, 1000)) {
    if (!rawMsg || typeof rawMsg !== "object") continue;
    const m = rawMsg as Record<string, unknown>;
    const role = (["user", "ooc", "narrator", "check"] as const).includes(
      m.role as TranscriptMessage["role"],
    )
      ? (m.role as TranscriptMessage["role"])
      : "narrator";
    const parsedTime = Number(m.createdAt);
    baseStamp = Number.isFinite(parsedTime) && parsedTime > baseStamp
      ? Math.round(parsedTime)
      : baseStamp + 1;

    const msg: TranscriptMessage = {
      id: regenerateId("msg"),
      saveId,
      role,
      text: cleanText(m.text, 16000),
      createdAt: baseStamp,
      isDirectorNote: Boolean(m.isDirectorNote),
    };

    if (m.stateBefore && typeof m.stateBefore === "object") {
      const sb = hydrateFn(m.stateBefore, world || undefined);
      sb.id = saveId;
      msg.stateBefore = sb;
    }
    if (m.stateAfter && typeof m.stateAfter === "object") {
      const sa = hydrateFn(m.stateAfter, world || undefined);
      sa.id = saveId;
      msg.stateAfter = sa;
    }
    if (Array.isArray(m.suggestions)) {
      msg.suggestions = m.suggestions
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 120))
        .slice(0, 3);
    }
    if (role === "check") {
      msg.check = normalizeCheckSpec(m.check) || {
        attr: "wis",
        skill: "Observation",
        dc: 12,
        stakes: "",
      };
      msg.result = m.result ? normalizeCheckResult(m.result) : null;
    }
    messages.push(msg);
  }

  return { save: hydrated, messages, world };
}
