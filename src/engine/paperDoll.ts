// Paper-doll item registry: weights, stats, and sprite coordinates.
// Pure module — no DOM, no network. The director only ever sees item IDs.

export type PaperDollLayer = "pants" | "armor" | "head" | "weapon" | "shield";

export const EQUIPMENT_LAYERS: PaperDollLayer[] = ["pants", "armor", "head", "weapon", "shield"];

export const PAPER_DOLL_LAYERS = ["baseBody", ...EQUIPMENT_LAYERS] as const;

export const STAT_KEYS = ["attack", "defense", "magic", "speed"] as const;

export type StatKey = (typeof STAT_KEYS)[number];

export type Stats = Record<StatKey, number>;

export interface RegistrySprite {
  col: number;
  row: number;
}

export interface RegistryStats {
  attack?: number;
  defense?: number;
  magic?: number;
  speed?: number;
}

export interface BaseBodyEntry {
  id: string;
  name: string;
  tags: string[];
  stats?: RegistryStats;
  sprite: RegistrySprite;
}

export interface ItemEntry {
  id: string;
  name: string;
  layer: PaperDollLayer;
  tags: string[];
  stats?: RegistryStats;
  sprite: RegistrySprite;
  source?: {
    sheet: "dawnlike";
    frame: { x: number; y: number; width: number; height: number };
  };
}

export interface PaperDollRole {
  label: string;
  baseBodies?: Record<string, number>;
  tagWeights?: Partial<Record<PaperDollLayer, Record<string, number>>>;
  items?: Partial<Record<PaperDollLayer, Record<string, number>>>;
  emptyWeight?: Partial<Record<PaperDollLayer, number>>;
}

export interface PaperDollRegistry {
  version: number;
  sheet: string;
  tileSize: number;
  spacing: number;
  layers: string[];
  baseBodies: BaseBodyEntry[];
  items: ItemEntry[];
  roles: Record<string, PaperDollRole>;
}

export interface PaperDollSelection {
  role: string;
  baseBody: string;
  items: Record<PaperDollLayer, string | null>;
}

export const DEFAULT_PAPER_DOLL: PaperDollSelection = {
  role: "rogue",
  baseBody: "human_light",
  items: {
    pants: "pants_teal",
    armor: "armor_leather",
    head: "hair_brown_short",
    weapon: "dagger_iron",
    shield: null,
  },
};

/**
 * Structural-only repair for saves and hostile input, safe to call synchronously.
 * It guarantees a well-formed selection. Pass the registry to also drop unknown
 * IDs; without it, `"nope"` surviving is expected and `normalizeSelection`
 * removes it later at render time.
 */
export function sanitizePaperDoll(
  raw: unknown,
  registry?: PaperDollRegistry,
): PaperDollSelection {
  const structural = sanitizeStructure(raw);
  return registry ? normalizeSelection(registry, structural) : structural;
}

function sanitizeStructure(raw: unknown): PaperDollSelection {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const safeId = (value: unknown, fallback: string | null): string | null => {
    if (value === null) return null;
    return typeof value === "string" && /^[a-z0-9_]{1,64}$/.test(value) ? value : fallback;
  };
  const rawItems = (input.items && typeof input.items === "object" ? input.items : {}) as Record<
    string,
    unknown
  >;
  const items: Record<PaperDollLayer, string | null> = {
    pants: null,
    armor: null,
    head: null,
    weapon: null,
    shield: null,
  };
  for (const layer of EQUIPMENT_LAYERS) {
    items[layer] = safeId(rawItems[layer], DEFAULT_PAPER_DOLL.items[layer]);
  }
  return {
    role: safeId(input.role, DEFAULT_PAPER_DOLL.role) as string,
    baseBody: safeId(input.baseBody, DEFAULT_PAPER_DOLL.baseBody) as string,
    items,
  };
}

/** Validate a registry once at load; throws on anything that would slice wrong. */
export function validateRegistry(registry: PaperDollRegistry): PaperDollRegistry {
  if (!registry || !Array.isArray(registry.items) || !Array.isArray(registry.baseBodies)) {
    throw new Error("The character item registry is malformed.");
  }
  if (!registry.roles || !Number.isFinite(registry.tileSize) || !Number.isFinite(registry.spacing)) {
    throw new Error("The character item registry is missing grid or role data.");
  }
  const ids = new Set<string>();
  for (const entry of [...registry.baseBodies, ...registry.items]) {
    if (!entry?.id || ids.has(entry.id) || !validSprite(entry.sprite)) {
      throw new Error(`Invalid or duplicate character registry entry: ${entry?.id || "unknown"}`);
    }
    ids.add(entry.id);
  }
  return registry;
}

/** Coerce untrusted/hostile state into a valid selection. Never throws. */
export function normalizeSelection(registry: PaperDollRegistry, raw: unknown): PaperDollSelection {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const role = isRole(registry, input.role) ? String(input.role) : "villager";
  const baseBody =
    registry.baseBodies.find((body) => body.id === input.baseBody)?.id ||
    registry.baseBodies[0]?.id ||
    DEFAULT_PAPER_DOLL.baseBody;

  const rawItems = (input.items && typeof input.items === "object" ? input.items : {}) as Record<
    string,
    unknown
  >;
  const items: Record<PaperDollLayer, string | null> = {
    pants: null,
    armor: null,
    head: null,
    weapon: null,
    shield: null,
  };
  for (const layer of EQUIPMENT_LAYERS) {
    const requested = typeof rawItems[layer] === "string" ? String(rawItems[layer]) : null;
    items[layer] =
      requested === null
        ? null
        : registry.items.find((item) => item.id === requested && item.layer === layer)?.id ?? null;
  }
  return { role, baseBody, items };
}

/**
 * Weighted role generator. Role rules multiply odds — they never zero an item out,
 * so every role stays able to produce an off-theme loadout.
 */
export function generateSelection(
  registry: PaperDollRegistry,
  requestedRole = "villager",
  rng: () => number = Math.random,
): PaperDollSelection {
  validateRegistry(registry);
  const role = registry.roles[requestedRole] ? requestedRole : "villager";
  const rules = registry.roles[role];

  const baseBody =
    weightedPick(
      registry.baseBodies.map((body) => ({
        value: body.id,
        weight: positiveWeight(rules.baseBodies?.[body.id] ?? 1),
      })),
      rng,
    ) ?? registry.baseBodies[0]?.id ?? DEFAULT_PAPER_DOLL.baseBody;

  const items: Record<PaperDollLayer, string | null> = {
    pants: null,
    armor: null,
    head: null,
    weapon: null,
    shield: null,
  };

  for (const layer of EQUIPMENT_LAYERS) {
    const choices: Array<{ value: string | null; weight: number }> = registry.items
      .filter((item) => item.layer === layer)
      .map((item) => ({ value: item.id, weight: itemWeight(item, layer, rules) }));
    const emptyWeight = rules.emptyWeight?.[layer] ?? (layer === "pants" ? 0.1 : 1);
    choices.push({ value: null, weight: positiveWeight(emptyWeight) });
    items[layer] = weightedPick(choices, rng);
  }

  return { role, baseBody, items };
}

/** Sum base-body + equipped item stats. Stats live only in the registry. */
export function computeStats(
  registry: PaperDollRegistry,
  character: PaperDollSelection,
): Stats {
  const totals: Stats = { attack: 0, defense: 0, magic: 0, speed: 0 };
  const body = registry.baseBodies.find((entry) => entry.id === character.baseBody);
  addStats(totals, body?.stats);
  for (const layer of EQUIPMENT_LAYERS) {
    const id = character.items?.[layer];
    if (!id) continue;
    const item = registry.items.find((entry) => entry.id === id && entry.layer === layer);
    addStats(totals, item?.stats);
  }
  return totals;
}

/** Ordered draw stack for the six-layer composite. */
export function selectionToLayers(
  registry: PaperDollRegistry,
  character: PaperDollSelection,
): Array<BaseBodyEntry | ItemEntry> {
  const body = registry.baseBodies.find((entry) => entry.id === character.baseBody);
  const equipped = EQUIPMENT_LAYERS.map((layer) => {
    const id = character.items?.[layer];
    if (!id) return undefined;
    return registry.items.find((item) => item.id === id && item.layer === layer);
  });
  return [body, ...equipped].filter((entry): entry is BaseBodyEntry | ItemEntry => Boolean(entry));
}

function itemWeight(item: ItemEntry, layer: PaperDollLayer, rules: PaperDollRole): number {
  let weight = positiveWeight(rules.items?.[layer]?.[item.id] ?? 1);
  const tagWeights = rules.tagWeights?.[layer] || {};
  for (const tag of item.tags || []) {
    if (tagWeights[tag] !== undefined) weight *= positiveWeight(tagWeights[tag]);
  }
  return weight;
}

function weightedPick(choices: Array<{ value: string | null; weight: number }>, rng: () => number) {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  if (total <= 0) return choices[0]?.value ?? null;
  const roll = Number(rng());
  let cursor = (Number.isFinite(roll) ? Math.min(0.999999999, Math.max(0, roll)) : 0) * total;
  for (const choice of choices) {
    cursor -= choice.weight;
    if (cursor < 0) return choice.value;
  }
  return choices[choices.length - 1]?.value ?? null;
}

function positiveWeight(value: number | undefined): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function addStats(totals: Stats, stats?: RegistryStats) {
  if (!stats) return;
  for (const key of STAT_KEYS) {
    const value = Number(stats[key]);
    if (Number.isFinite(value)) totals[key] += value;
  }
}

function validSprite(sprite: RegistrySprite | undefined): boolean {
  return Boolean(
    sprite &&
      Number.isInteger(sprite.col) &&
      sprite.col >= 0 &&
      Number.isInteger(sprite.row) &&
      sprite.row >= 0,
  );
}

function isRole(registry: PaperDollRegistry, value: unknown): boolean {
  return typeof value === "string" && Boolean(registry.roles[value]);
}