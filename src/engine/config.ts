import type {
  AppSettings,
  AttrKey,
  EquipSlot,
  ProviderPresetId,
} from "./types";

export const APP_VERSION = "0.3.2";
export const CACHE_PREFIX = "mypen-";
export const CACHE_NAME = `${CACHE_PREFIX}v${APP_VERSION}`;
export const DB_NAME = "mypen";
export const DB_VERSION = 2;
export const SETTINGS_KEY = "mypen.settings";
export const ACTIVE_SAVE_KEY = "mypen.activeSaveId";
export const GENERATOR_VERSION = 1;

export const ATTRS: AttrKey[] = ["str", "dex", "con", "int", "wis", "cha"];

export const ATTR_LABELS: Record<AttrKey, string> = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
};

export const ATTR_FULL_NAMES: Record<AttrKey, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

// Canonical D&D 5e skills mapped to their governing ability score
export const DND_5E_SKILLS: Array<{ name: string; attr: AttrKey }> = [
  { name: "Acrobatics", attr: "dex" },
  { name: "Animal Handling", attr: "wis" },
  { name: "Arcana", attr: "int" },
  { name: "Athletics", attr: "str" },
  { name: "Deception", attr: "cha" },
  { name: "History", attr: "int" },
  { name: "Insight", attr: "wis" },
  { name: "Intimidation", attr: "cha" },
  { name: "Investigation", attr: "int" },
  { name: "Medicine", attr: "wis" },
  { name: "Nature", attr: "int" },
  { name: "Observation", attr: "wis" },
  { name: "Perception", attr: "wis" },
  { name: "Performance", attr: "cha" },
  { name: "Persuasion", attr: "cha" },
  { name: "Religion", attr: "int" },
  { name: "Sleight of Hand", attr: "dex" },
  { name: "Stealth", attr: "dex" },
  { name: "Survival", attr: "wis" },
];

export const DND_5E_STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

export const SLOTS: EquipSlot[] = [
  "mainhand",
  "offhand",
  "armor",
  "head",
  "trinket",
];

export const SLOT_LABELS: Record<EquipSlot, string> = {
  mainhand: "Mainhand",
  offhand: "Offhand",
  armor: "Armor",
  head: "Head",
  trinket: "Trinket",
};

export const PROSE_SIZES: Record<"sm" | "md" | "lg", string> = {
  sm: "16px",
  md: "18px",
  lg: "20px",
};

export interface ProviderPreset {
  id: ProviderPresetId;
  label: string;
  shortLabel: string;
  endpoint: string;
  defaultModel: string;
  requiresKey: boolean;
  description: string;
}

export const PROVIDER_PRESETS: Record<ProviderPresetId, ProviderPreset> = {
  offline: {
    id: "offline",
    label: "Offline Demo",
    shortLabel: "Offline Demo",
    endpoint: "",
    defaultModel: "aurora-demo",
    requiresKey: false,
    description:
      "Deterministic local Aurora director. Zero network calls and zero API keys required.",
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    shortLabel: "NVIDIA",
    endpoint: "https://integrate.api.nvidia.com/v1",
    defaultModel: "meta/llama-3.1-70b-instruct",
    requiresKey: true,
    description: "NVIDIA NIM OpenAI-compatible inference endpoint.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    shortLabel: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/auto",
    requiresKey: true,
    description: "OpenRouter multi-model gateway.",
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI-Compatible",
    shortLabel: "Custom",
    endpoint: "http://localhost:11434/v1",
    defaultModel: "llama3.1",
    requiresKey: false,
    description:
      "Any OpenAI-compatible server, including local Ollama, LM Studio, or vLLM.",
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  preset: "offline",
  endpoint: "https://openrouter.ai/api/v1",
  apiKey: "",
  model: "openrouter/auto",
  temperature: 0.9,
  maxTokens: 1400,
  mock: true,
  visionModel: "",
  imageModel: "",
  toggles: {
    dontSpeakForMe: true,
    chatty: false,
    dice: true,
    stats: true,
    healthBar: true,
    weather: true,
    continueButton: true,
    italicUser: true,
    motion: true,
    directorMapOverlay: false,
    tacticalEncounter: false,
  },
  display: {
    theme: "ink",
    proseSize: "md",
  },
};
