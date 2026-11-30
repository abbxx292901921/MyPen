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
  | "overlook"
  | "cave"
  | "dungeon";

export type TileKind =
  | "grass"
  | "road"
  | "path"
  | "water"
  | "cliff"
  | "wall"
  | "roof"
  | "floor"
  | "door"
  | "tree"
  | "tree_small"
  | "counter"
  | "table"
  | "stool"
  | "bed"
  | "hearth"
  | "rug"
  | "shelf"
  | "lamp"
  | "bridge"
  | "dock"
  | "fence"
  | "farmland"
  | "sand"
  | "flower"
  | "rock"
  | "crop"
  | "shrine"
  | "bush"
  | "rubble"
  | "stair_up"
  | "stair_down"
  | "ladder_up"
  | "ladder_down"
  | "cave_floor"
  | "cave_wall"
  | "lava"
  | "trap_spikes"
  | "trap_darts"
  | "collapse"
  | "exit";

export type BuildingStyle = "timber" | "sandstone" | "light_stone" | "slate";

export type BuildingPrefabKind =
  | "tavern"
  | "cottage"
  | "smithy"
  | "market"
  | "guildhall"
  | "keep"
  | "ruin";

export type InteriorTemplateKind =
  | "tavern_taproom"
  | "inn_quarters"
  | "smithy"
  | "herbalist_cottage"
  | "general_store"
  | "guardhouse"
  | "cellar"
  | "watchtower"
  | "crypt"
  | "cave_greybox"
  | "dungeon_greybox";

export type WorldBiomeTheme =
  | "forested-town"
  | "farmland-hamlet"
  | "highland-cliff"
  | "riverland"
  | "capital-city"
  | "desert-badlands";

export type AmbientCritterKind = "cow" | "sheep" | "pig" | "slime" | "skeleton";

export interface AmbientCritter {
  id: string;
  kind: AmbientCritterKind;
  x: number;
  y: number;
  patrolRadius?: number;
  hostile?: boolean;
}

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

export interface CharacterPaperDoll {
  baseBodyId: string;
  pantsId: string;
  armorId: string;
  headId: string;
  weaponId: string | null;
  shieldId: string | null;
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
  paperDoll?: CharacterPaperDoll;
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
  isSecret?: boolean;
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
  isSecret?: boolean;
  gridPath?: Array<{ x: number; y: number }>;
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
  style?: BuildingStyle;
  prefabKind?: BuildingPrefabKind;
  windowColumns?: number[];
  elevation?: number;
}

export interface PoiPlan {
  id: string;
  name: string;
  kind: "examine" | "service" | "lore" | "quest" | "rest" | "secret";
  x: number;
  y: number;
  description: string;
  loreId?: string;
  revealNodeId?: string;
  secretKey?: string;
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
  portalKind?: "exit" | "door" | "stair_up" | "stair_down" | "ladder_up" | "ladder_down";
  gateStatus?: "open" | "gated" | "unbuilt_stub";
  blockReason?: string;
}

export type ChunkWaterFeature = "none" | "brook" | "river" | "pond" | "lake" | "coast";
export type RouteChunkTemplate =
  | "straight"
  | "elbow"
  | "zigzag"
  | "junction"
  | "dead_end"
  | "waterside"
  | "highland_pass";
export type ChunkNodeKind = "route" | "poi" | "city" | "cave" | "dungeon";
export type DeadEndPurpose = "overlook" | "campsite" | "secret" | "cave" | "enemy" | "lore_gate";

export interface ChunkMetadata {
  id: string;
  gridX: number;
  gridY: number;
  biomeTheme: WorldBiomeTheme;
  template?: RouteChunkTemplate;
  waterFeature: ChunkWaterFeature;
  mountainInfluence: number;
  cityGroupId?: string;
  district?: string;
  purpose?: DeadEndPurpose;
  parentChunkId?: string;
  /** Full continent cells covered by this chunk's atlas segment. */
  cells?: Array<{ x: number; y: number }>;
  orderIndex?: number;
  chainLength?: number;
}

export interface HazardPlan {
  id: string;
  kind: "spikes" | "darts" | "lava" | "collapsing_floor";
  x: number;
  y: number;
  dc: number;
  damage: number;
  attr: AttrKey;
  description: string;
}

export interface MapPlan {
  id: string;
  name: string;
  parentId: string | null;
  atlasNodeId: string | null;
  kind: "settlement" | "route" | "interior" | "pocket";
  biome: BiomeId;
  biomeTheme?: WorldBiomeTheme;
  buildingStyle?: BuildingStyle;
  interiorTemplate?: InteriorTemplateKind;
  subFloorParentId?: string | null;
  floorLevel?: number;
  width: number;
  height: number;
  seed: number;
  generatorVersion: number;
  spawn: { x: number; y: number };
  buildings?: BuildingPlan[];
  pois?: PoiPlan[];
  npcs?: MapNpcPlacement[];
  critters?: AmbientCritter[];
  exits?: EdgeExit[];
  chunk?: ChunkMetadata;
  hazards?: HazardPlan[];
}

export interface WarpPoint {
  x: number;
  y: number;
  targetMapId: string;
  targetSpawnX: number;
  targetSpawnY: number;
  label: string;
  portalKind?: "exit" | "door" | "stair_up" | "stair_down" | "ladder_up" | "ladder_down";
  gateStatus?: "open" | "gated" | "unbuilt_stub";
  blockReason?: string;
}

export interface PoiInteraction {
  id: string;
  name: string;
  kind: PoiPlan["kind"];
  x: number;
  y: number;
  description: string;
  loreId?: string;
  revealNodeId?: string;
  secretKey?: string;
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
  biomeTheme?: WorldBiomeTheme;
  buildingStyle?: BuildingStyle;
  width: number;
  height: number;
  seed: number;
  generatorVersion: number;
  tiles: TileKind[][];
  elevationGrid?: number[][];
  buildingStyleGrid?: (BuildingStyle | null)[][];
  windowMask?: boolean[][];
  spawn: { x: number; y: number };
  warps: WarpPoint[];
  pois: PoiInteraction[];
  npcs: NpcToken[];
  critters?: AmbientCritter[];
  encounterZones: EncounterZone[];
  chunk?: ChunkMetadata;
  hazards?: HazardPlan[];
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

export interface IOGate {
  side: "north" | "south" | "east" | "west" | "vertical";
  x: number;
  y: number;
  targetChunkId: string;
  targetSpawnX: number;
  targetSpawnY: number;
  status: "open" | "gated" | "unbuilt_stub";
  blockReason?: string;
}

export interface POIChunk {
  id: string;
  atlasNodeId: string;
  name: string;
  biomeTheme: WorldBiomeTheme;
  mapPlanId: string;
  subFloorMapIds: string[];
  districtMapIds?: string[];
  gates: IOGate[];
  atlasX: number;
  atlasY: number;
}

export interface RouteChunk {
  id: string;
  routeId: string;
  name: string;
  biome: BiomeId;
  biomeTheme: WorldBiomeTheme;
  mapPlanId: string;
  orderIndex: number;
  fromChunkId: string;
  toChunkId: string;
  width: number;
  height: number;
  gates: IOGate[];
}

export interface WorldChunkGraph {
  rootPoiId: string;
  pois: Record<string, POIChunk>;
  routes: Record<string, RouteChunk>;
}

export interface RegionBiomeGrid {
  width: number;
  height: number;
  scaleTilesPerCell: number;
  biomes: WorldBiomeTheme[][];
  roadPolylines: Array<{
    routeId: string;
    points: Array<{ x: number; y: number }>;
    chunkIds: string[];
  }>;
}

export interface ChunkAtlasNode extends ChunkMetadata {
  kind: ChunkNodeKind;
  name: string;
  mapPlanId: string;
  atlasNodeId?: string;
  routeId?: string;
  gates: IOGate[];
}

export interface ChunkCityGroup {
  id: string;
  name: string;
  atlasNodeId: string;
  chunkIds: string[];
  waterfront: boolean;
}

export interface WorldChunkAtlas {
  version: 1;
  seed: number;
  width: number;
  height: number;
  chunks: Record<string, ChunkAtlasNode>;
  cityGroups: Record<string, ChunkCityGroup>;
  hydrology: Array<{
    id: string;
    kind: "river" | "tributary" | "lake";
    chunkIds: string[];
  }>;
  mountainRanges: Array<{
    id: string;
    name: string;
    chunkIds: string[];
  }>;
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
  chunkAtlas?: WorldChunkAtlas;
  chunkGraph?: WorldChunkGraph;
  regionBiomeGrid?: RegionBiomeGrid;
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
