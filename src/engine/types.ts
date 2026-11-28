export type AttrKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type EquipSlot = "mainhand" | "offhand" | "armor" | "head" | "trinket";

export type ProviderPresetId = "offline" | "nvidia" | "openrouter" | "custom";

export type AtlasNodeVisibility =
  | "discovered"
  | "rumored"
  | "locked"
  | "hidden"
  | "director-only";

export type AtlasNodeKind =
  | "city"
  | "town"
  | "settlement"
  | "dungeon"
  | "landmark"
  | "interior";

export type BiomeId =
  | "harbor"
  | "coastal-marsh"
  | "wooded-causeway"
  | "interior-tavern"
  | "interior-shop"
  | "interior-stone"
  | "river-ford"
  | "wooded-clearing"
  | "overlook";

export type TileKind =
  | "grass"
  | "road"
  | "water"
  | "wall"
  | "roof"
  | "floor"
  | "door"
  | "tree"
  | "counter"
  | "table"
  | "lamp"
  | "bridge"
  | "dock"
  | "shrine"
  | "bush"
  | "exit";

export interface SkillEntry {
  name: string;
  attr: AttrKey;
  rank: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  note: string;
  qty: number;
  slot: EquipSlot | null;
}

export interface QuestRecord {
  id: string;
  title: string;
  detail: string;
  status: "active" | "complete";
  targetNodeId?: string;
}

export interface NpcRecord {
  id: string;
  name: string;
  role: string;
  note: string;
  attitude: string;
  locationId?: string;
  mapId?: string;
  portraitAssetId?: string | null;
}

export interface Protagonist {
  name: string;
  pronouns: string;
  description: string;
  race?: string;
  background?: string;
  archetype?: string;
  level: number;
  xp: number;
  portraitAssetId?: string | null;
}

export type MapMode = "ai-designed" | "seeded" | "custom";

export type ContinentTerrain =
  | "water"
  | "grass"
  | "sand"
  | "stone"
  | "snow"
  | "dirt"
  | "autumn";

export type LandmarkStampKind =
  | "castle"
  | "igloo"
  | "trees"
  | "crystals"
  | "mushrooms";

export interface ContinentLandmark {
  x: number;
  y: number;
  kind: LandmarkStampKind;
  variant?: number;
}

export interface ContinentGridData {
  width: number;
  height: number;
  terrain: ContinentTerrain[][];
  roads: boolean[][];
  landmarks: ContinentLandmark[];
  terrainLocked?: boolean;
}

export interface WorldGeographyBiomeZone {
  id: string;
  biome: Exclude<ContinentTerrain, "water">;
  centerX: number; // normalized 0..1
  centerY: number; // normalized 0..1
  radiusX: number; // normalized 0.1..0.7
  radiusY: number; // normalized 0.1..0.7
  weight?: number;
}

export interface WorldGeographyMountainRange {
  name: string;
  fromX: number; // normalized 0..1
  fromY: number;
  toX: number;
  toY: number;
  width: number; // 1..3 cells
  snowCapped?: boolean;
}

export interface WorldGeographyRoadSpec {
  fromPoiId: string;
  toPoiId: string;
  name: string;
  danger?: "low" | "moderate" | "high";
}

export interface WorldGeographyPoiSpec {
  id: string;
  name: string;
  kind: AtlasNodeKind;
  visibility?: AtlasNodeVisibility;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  summary: string;
  services?: string[];
  landmark?: LandmarkStampKind;
  isStartingHub?: boolean;
}

export interface WorldGeographySpec {
  coastlineProfile: "harbor-bay" | "continent" | "archipelago" | "peninsula" | "inland";
  biomeZones: WorldGeographyBiomeZone[];
  mountainRanges: WorldGeographyMountainRange[];
  roads: WorldGeographyRoadSpec[];
  pois: WorldGeographyPoiSpec[];
}

export interface AtlasNode {
  id: string;
  name: string;
  kind: AtlasNodeKind;
  parentId: string | null;
  mapId: string | null;
  x: number; // 0..1000 normalized atlas coordinate
  y: number; // 0..640 normalized atlas coordinate
  visibility: AtlasNodeVisibility;
  summary: string;
  services: string[];
  loreIds: string[];
  hydrated?: boolean;
}

export interface RouteEventSpec {
  id: string;
  kind:
    | "trader"
    | "pilgrim"
    | "weather"
    | "rumor"
    | "broken-cart"
    | "animal-sign"
    | "quiet-rest"
    | "discovery"
    | "danger";
  title: string;
  description: string;
  stakes: string;
  peaceful: boolean;
}

export interface RouteDefinition {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  biome: BiomeId;
  length: number;
  seed: number;
  danger: "low" | "moderate" | "high";
  weatherExposure: string;
  landmarks: string[];
  mapPlanId: string;
  eventTable: RouteEventSpec[];
}

export interface BuildingPlan {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  targetMapId: string;
  doorOffsetX?: number;
}

export interface PoiPlan {
  id: string;
  name: string;
  kind: "examine" | "service" | "lore" | "quest" | "rest";
  x: number;
  y: number;
  description: string;
  loreId?: string;
}

export interface MapNpcPlacement {
  npcId: string;
  name: string;
  role: string;
  x: number;
  y: number;
  spriteHue: string;
}

export interface EdgeExit {
  side: "north" | "south" | "east" | "west" | "door";
  x: number;
  y: number;
  targetMapId: string;
  targetSpawnX: number;
  targetSpawnY: number;
  label: string;
}

export interface MapPlan {
  id: string;
  name: string;
  parentId: string | null;
  atlasNodeId: string | null;
  kind: "settlement" | "route" | "interior" | "pocket";
  biome: BiomeId;
  width: number;
  height: number;
  seed: number;
  generatorVersion: number;
  spawn: { x: number; y: number };
  buildings?: BuildingPlan[];
  pois?: PoiPlan[];
  npcs?: MapNpcPlacement[];
  exits?: EdgeExit[];
}

export interface WarpPoint {
  x: number;
  y: number;
  targetMapId: string;
  targetSpawnX: number;
  targetSpawnY: number;
  label: string;
}

export interface PoiInteraction {
  id: string;
  name: string;
  kind: PoiPlan["kind"];
  x: number;
  y: number;
  description: string;
  loreId?: string;
}

export interface NpcToken {
  npcId: string;
  name: string;
  role: string;
  x: number;
  y: number;
  spriteHue: string;
}

export interface EncounterZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  danger: "low" | "moderate" | "high";
}

export interface TileMapData {
  id: string;
  name: string;
  kind: MapPlan["kind"];
  biome: BiomeId;
  width: number;
  height: number;
  seed: number;
  generatorVersion: number;
  tiles: TileKind[][];
  spawn: { x: number; y: number };
  warps: WarpPoint[];
  pois: PoiInteraction[];
  npcs: NpcToken[];
  encounterZones: EncounterZone[];
}

export interface TilePatch {
  x: number;
  y: number;
  tile: TileKind;
  note?: string;
}

export interface RouteEvent {
  id: string;
  kind: RouteEventSpec["kind"];
  title: string;
  description: string;
  stakes: string;
  peaceful: boolean;
  progress: number;
  resolvedChoice?: "scout" | "avoid" | "investigate" | "stop" | "continue";
}

export interface JourneyState {
  routeId: string;
  fromId: string;
  toId: string;
  direction: "forward" | "backward";
  progress: number;
  length: number;
  mode: "walk" | "atlas" | "fast";
  activeEvent: RouteEvent | null;
  pocketMapKey: string | null;
  lastLookAroundBeat: string | null;
}

export type TacticalTileKind = "open" | "cover" | "hazard" | "exit";

export interface TacticalEncounterState {
  width: number;
  height: number;
  tiles: TacticalTileKind[][];
  playerPos: { x: number; y: number };
  enemyPos: { x: number; y: number };
  enemyName: string;
  enemyRole: string;
  enemyHp: number;
  enemyMaxHp: number;
  playerStance: "neutral" | "guarded" | "positioned";
  round: number;
  log: string[];
}

export interface EncounterRecord {
  id: string;
  title: string;
  participants: string[];
  locationId: string;
  stakes: string;
  initialState: string;
  outcome: "pending" | "resolved" | "avoided" | "camped";
  notes?: string;
  tactical?: TacticalEncounterState;
}

export interface LoreEntry {
  id: string;
  title: string;
  category:
    | "location"
    | "npc"
    | "faction"
    | "history"
    | "rumor"
    | "item"
    | "quest";
  publicText: string;
  directorSecret: string;
  linkedNodeIds: string[];
  linkedLoreIds: string[];
  tags: string[];
}

export interface DirectorProfile {
  name: string;
  title: string;
  style: string;
  voiceNote: string;
}

export interface WorldDefinition {
  id: string;
  version: number;
  title: string;
  place: string;
  premise: string;
  tone: string;
  generatorVersion: number;
  seed: number;
  director: DirectorProfile;
  startingLocationId: string;
  startingMapId: string;
  atlasNodes: AtlasNode[];
  routes: RouteDefinition[];
  mapPlans: Record<string, MapPlan>;
  lore: LoreEntry[];
  npcTemplates: NpcRecord[];
  questTemplates: QuestRecord[];
  customBackgroundAssetId?: string | null;
  mapMode?: MapMode;
  worldSeed?: string;
  geographySpec?: WorldGeographySpec;
  continentGrid?: ContinentGridData;
}

export interface CheckSpec {
  attr: AttrKey;
  skill: string;
  dc: number;
  stakes: string;
}

export interface CheckResult {
  attr: AttrKey;
  skill: string;
  dc: number;
  roll: number;
  modifier: number;
  total: number;
  success: boolean;
  crit: "success" | "failure" | null;
  label: string;
  stakes: string;
  text: string;
}

export interface PendingCheckState {
  checkMessageId: string;
  check: CheckSpec;
  result: CheckResult;
}

export interface SaveProgress {
  version: number;
  id: string;
  worldId: string;
  name: string;
  worldMeta: {
    id: string;
    title: string;
    place: string;
    premise: string;
    tone: string;
  };
  protagonist: Protagonist;
  location: string;
  currentNodeId: string;
  currentMapId: string;
  playerPos: { x: number; y: number };
  discoveredIds: string[];
  unlockedIds: string[];
  discoveredPocketKeys: string[];
  mapPatches: Record<string, TilePatch[]>;
  journey: JourneyState | null;
  activeEncounter: EncounterRecord | null;
  weather: string;
  clock: { day: number; minutes: number };
  turn: number;
  health: { current: number; max: number };
  attributes: Record<AttrKey, number>;
  skills: SkillEntry[];
  inventory: InventoryItem[];
  equipment: Record<EquipSlot, string | null>;
  quests: QuestRecord[];
  npcs: NpcRecord[];
  flags: Record<string, string | number | boolean>;
  recap: string;
  pendingCheck: PendingCheckState | null;
  createdAt: number;
  updatedAt: number;
}

export interface TranscriptMessage {
  id: string;
  saveId: string;
  role: "user" | "ooc" | "narrator" | "check";
  text: string;
  createdAt: number;
  isDirectorNote?: boolean;
  stateBefore?: SaveProgress;
  stateAfter?: SaveProgress;
  suggestions?: string[];
  check?: CheckSpec;
  result?: CheckResult | null;
}

export interface AppSettings {
  preset: ProviderPresetId;
  endpoint: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  mock: boolean;
  visionModel?: string;
  imageModel?: string;
  toggles: {
    dontSpeakForMe: boolean;
    chatty: boolean;
    dice: boolean;
    stats: boolean;
    healthBar: boolean;
    weather: boolean;
    continueButton: boolean;
    italicUser: boolean;
    motion: boolean;
    directorMapOverlay: boolean;
    tacticalEncounter: boolean;
  };
  display: {
    theme: "ink" | "paper";
    proseSize: "sm" | "md" | "lg";
  };
}

export interface DirectorDelta {
  time?: {
    advance_minutes?: number;
    set_minutes?: number;
    set_day?: number;
  };
  location?: string;
  currentNodeId?: string;
  currentMapId?: string;
  weather?: string;
  health?: {
    delta?: number;
    set?: number;
    max?: number;
  };
  protagonist?: Partial<Protagonist>;
  xp?: number;
  level?: number;
  attributes?: Partial<Record<AttrKey, number>>;
  skills?: {
    add?: Array<Partial<SkillEntry>>;
    update?: Array<Partial<SkillEntry>>;
  };
  inventory?: {
    add?: Array<Partial<InventoryItem> & { title?: string }>;
    remove?: string[];
    update?: Array<Partial<InventoryItem> & { id?: string; name?: string }>;
  };
  equipment?: Partial<Record<EquipSlot, string | null>>;
  quests?: {
    add?: Array<Partial<QuestRecord> & { name?: string }>;
    update?: Array<Partial<QuestRecord>>;
    remove?: string[];
  };
  npcs?: {
    add?: Array<Partial<NpcRecord>>;
    update?: Array<Partial<NpcRecord>>;
  };
  map?: {
    revealNodes?: string[];
    unlockNodes?: string[];
    moveNpc?: Array<{ id: string; locationId?: string; mapId?: string }>;
    addNodes?: Array<{
      id?: string;
      name: string;
      kind?: AtlasNodeKind;
      summary?: string;
      visibility?: AtlasNodeVisibility;
      x?: number;
      y?: number;
      connectFromId?: string;
    }>;
    addRoutes?: Array<{
      fromId: string;
      toId: string;
      name?: string;
      biome?: BiomeId;
    }>;
  };
  encounter?:
    | (Partial<EncounterRecord> & {
        action?: "clear" | "resolve" | "avoid" | "camp";
      })
    | null;
  flags?: Record<string, string | number | boolean>;
  recap?: string;
}

export interface ParsedDirectorReply {
  prose: string;
  delta: DirectorDelta;
  check: CheckSpec | null;
  suggestions: string[];
  error: string | null;
  warning: "missing_state_block" | "malformed_state_block" | "unclosed_state_block" | null;
}

export interface AssetBlobRecord {
  id: string;
  mimeType: string;
  name: string;
  blob: Blob;
  createdAt: number;
}

export interface ArchitectDraft {
  id: string;
  updatedAt: number;
  activeStage: number;
  mapMode?: MapMode;
  worldSeed?: string;
  seed: {
    title: string;
    place: string;
    premise: string;
    tone: string;
    scale: "compact" | "regional" | "expansive";
    themes: string;
    mapStyle: "coastal" | "woodland" | "stonework";
    protagonist: Protagonist;
    attributes: Record<AttrKey, number>;
    skills: SkillEntry[];
  };
  geographySpec?: WorldGeographySpec | null;
  customContinent?: ContinentGridData | null;
  bible: {
    setting: string;
    factions: string[];
    cast: NpcRecord[];
    conflicts: string;
    secrets: string;
    startingSituation: string;
  } | null;
  atlas: {
    nodes: AtlasNode[];
    routes: RouteDefinition[];
    mapPlans: Record<string, MapPlan>;
  } | null;
  quests: QuestRecord[] | null;
  lore: LoreEntry[] | null;
  validationIssues: string[];
  openingProse: string | null;
  illustrationNote: string | null;
  customBackgroundAssetId?: string | null;
}
