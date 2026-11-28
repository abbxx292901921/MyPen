import { hashString } from "./tileMapGen";
import type {
  AtlasNode,
  AtlasRevealLevel,
  AtlasRevealRecord,
  PoiStatus,
  SaveProgress,
  WorldDefinition,
  WorldEvent,
  WorldPace,
} from "./types";

const MINUTES_PER_DAY = 1440;
const MINUTES_PER_WEEK = MINUTES_PER_DAY * 7;
const COORDINATE_MATCH_RADIUS = 24;
const DEFAULT_STEPS_PER_HOUR = 6;
const DEFAULT_MAJOR_EVENTS_PER_WEEK = 2;
const DEFAULT_SIGNIFICANT_HYDRATION_SCORE = 70;
const DEFAULT_TRAVEL_RADIUS_MINUTES = 60;
const REVEAL_RANK: Record<AtlasRevealLevel, number> = {
  rumored: 1,
  charted: 2,
  explored: 3,
};

export interface WorldPaceSettings {
  worldPace: WorldPace;
  stepsPerHour: number;
  maxMajorEventsPerWeek: number;
  stepWeight: number;
  eventPressure: number;
  cooldownMinutes: number;
}

export type WorldPaceInput =
  | WorldPace
  | Partial<
      Pick<
        WorldDefinition,
        "worldPace" | "stepsPerHour" | "maxMajorEventsPerWeek"
      >
    >
  | null
  | undefined;

export interface RevealAtlasOptions {
  targetIdOrCoords: string | { x: number; y: number };
  level: AtlasRevealLevel;
  labelOverride?: string;
  radiusTiles?: number;
  revealRoad?: boolean;
  reason: string;
}

export type RevealAtlasResult = AtlasRevealRecord & {
  world: WorldDefinition;
  state: SaveProgress;
  resolved: boolean;
};

export interface HydratePoiOptions {
  reason?: string;
  activePoiId?: string;
  isStartingArea?: boolean;
  significantHydrationScore?: number;
  travelRadiusMinutes?: number;
}

export type HydrationEligibility =
  | "starting-area"
  | "major"
  | "nearby"
  | "already-hydrated";

export interface HydratePoiResult {
  world: WorldDefinition;
  state: SaveProgress;
  poiId: string;
  eligible: boolean;
  changed: boolean;
  hydrated: boolean;
  status: PoiStatus;
  mapVersion: number;
  seed: string;
  seedHash: number;
  eligibility: HydrationEligibility[];
}

export interface MutatePoiStatusOptions {
  eventId?: string;
  type?: string;
  reason?: string;
  severity?: "minor" | "major";
  reveal?: string;
}

export interface MutatePoiStatusResult {
  world: WorldDefinition;
  state: SaveProgress;
  poiId: string;
  previousStatus: PoiStatus;
  status: PoiStatus;
  hydrated: boolean;
  allowed: boolean;
  changed: boolean;
  event?: WorldEvent;
}

export interface AdvanceWorldSimulationResult {
  world: WorldDefinition;
  state: SaveProgress;
  minutesAdvanced: number;
  steps: number;
  events: WorldEvent[];
  pace: WorldPaceSettings;
}

function clone<T>(value: T): T {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : (JSON.parse(JSON.stringify(value)) as T);
}

function clampInteger(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.round(numeric)));
}

function absoluteMinute(state: Pick<SaveProgress, "clock">): number {
  const day = Math.max(1, Math.floor(Number(state.clock.day) || 1));
  const minutes = Math.max(0, Math.floor(Number(state.clock.minutes) || 0));
  return (day - 1) * MINUTES_PER_DAY + minutes;
}

function clockStamp(minute: number): string {
  const normalized = Math.max(0, Math.floor(minute));
  const day = Math.floor(normalized / MINUTES_PER_DAY) + 1;
  const minuteOfDay = normalized % MINUTES_PER_DAY;
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return `day ${day} · ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function revealLevelFor(node: AtlasNode): AtlasRevealLevel | null {
  if (node.visibility === "rumored") return "rumored";
  if (node.visibility === "charted") return "charted";
  if (node.visibility === "explored" || node.visibility === "discovered") {
    return "explored";
  }
  return null;
}

function currentRevealLevel(
  state: SaveProgress,
  node: AtlasNode,
): AtlasRevealLevel | null {
  return state.atlasReveals?.[node.id]?.level ?? revealLevelFor(node);
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "unknown"
  );
}

function resolveNpcPoi(
  world: WorldDefinition,
  state: SaveProgress,
  entityId: string,
): AtlasNode | undefined {
  const npc = [...state.npcs, ...world.npcTemplates].find(
    (candidate) => candidate.id === entityId,
  );
  if (!npc) return undefined;
  return world.atlasNodes.find(
    (node) =>
      node.id === npc.locationId ||
      (npc.mapId !== undefined && node.mapId === npc.mapId),
  );
}

function createCoordinateLandmark(
  coordinates: { x: number; y: number },
  level: AtlasRevealLevel,
  labelOverride: string | undefined,
): AtlasNode {
  const label = labelOverride?.trim() || "Unknown landmark";
  const id = `landmark-${slug(label)}-${Math.round(coordinates.x)}-${Math.round(coordinates.y)}`;
  return {
    id,
    name: label,
    kind: "landmark",
    parentId: null,
    mapId: null,
    x: coordinates.x,
    y: coordinates.y,
    visibility: level,
    summary: "A lightweight landmark recorded on the atlas.",
    services: [],
    loreIds: [],
    status: "intact",
    hydrated: false,
    mapVersion: 0,
    significance: { score: 0, band: "minor" },
    travelMinutes: {},
    labelOverride: labelOverride?.trim() || (level === "rumored" ? "???" : undefined),
  };
}

function resolveRevealTarget(
  world: WorldDefinition,
  state: SaveProgress,
  options: RevealAtlasOptions,
): { node?: AtlasNode; created: boolean; coordinates?: { x: number; y: number } } {
  if (typeof options.targetIdOrCoords === "string") {
    const id = options.targetIdOrCoords.trim();
    return {
      node:
        world.atlasNodes.find((node) => node.id === id) ??
        resolveNpcPoi(world, state, id),
      created: false,
    };
  }

  const coordinates = {
    x: clampInteger(options.targetIdOrCoords.x, 0, 1000, 0),
    y: clampInteger(options.targetIdOrCoords.y, 0, 640, 0),
  };
  let nearest: AtlasNode | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const node of world.atlasNodes) {
    const distance = Math.hypot(node.x - coordinates.x, node.y - coordinates.y);
    if (distance < nearestDistance) {
      nearest = node;
      nearestDistance = distance;
    }
  }
  if (nearest && nearestDistance <= COORDINATE_MATCH_RADIUS) {
    return { node: nearest, created: false, coordinates };
  }

  const node = createCoordinateLandmark(
    coordinates,
    options.level,
    options.labelOverride,
  );
  world.atlasNodes.push(node);
  return { node, created: true, coordinates };
}

function nodeIsKnown(state: SaveProgress, node: AtlasNode): boolean {
  return currentRevealLevel(state, node) !== null;
}

function connectedRoads(
  world: WorldDefinition,
  state: SaveProgress,
  targetId: string,
): string[] {
  const roads: string[] = [];
  for (const route of world.routes) {
    const otherId =
      route.fromId === targetId
        ? route.toId
        : route.toId === targetId
          ? route.fromId
          : null;
    if (!otherId) continue;
    const other = world.atlasNodes.find((node) => node.id === otherId);
    if (other && nodeIsKnown(state, other)) roads.push(`${targetId}→${otherId}`);
  }
  return roads;
}

export function normalizeWorldPace(
  input: WorldPaceInput = "standard",
  stepsPerHour?: number,
  maxMajorEventsPerWeek?: number,
): WorldPaceSettings {
  const settings = typeof input === "object" && input !== null ? input : {};
  const rawPace = typeof input === "string" ? input : settings.worldPace;
  const worldPace: WorldPace =
    rawPace === "slow" || rawPace === "chaotic" || rawPace === "standard"
      ? rawPace
      : "standard";
  const normalizedSteps = clampInteger(
    stepsPerHour ?? settings.stepsPerHour,
    1,
    60,
    DEFAULT_STEPS_PER_HOUR,
  );
  const normalizedCap = clampInteger(
    maxMajorEventsPerWeek ?? settings.maxMajorEventsPerWeek,
    0,
    10,
    DEFAULT_MAJOR_EVENTS_PER_WEEK,
  );
  const stepWeight = worldPace === "slow" ? 0.75 : worldPace === "chaotic" ? 1.5 : 1;
  const eventPressure = worldPace === "slow" ? 0.5 : worldPace === "chaotic" ? 2 : 1;
  const cooldownMinutes =
    worldPace === "slow"
      ? MINUTES_PER_DAY * 3
      : worldPace === "chaotic"
        ? MINUTES_PER_DAY
        : MINUTES_PER_DAY * 2;
  return {
    worldPace,
    stepsPerHour: normalizedSteps,
    maxMajorEventsPerWeek: normalizedCap,
    stepWeight,
    eventPressure,
    cooldownMinutes,
  };
}

export function revealAtlas(
  world: WorldDefinition,
  state: SaveProgress,
  options: RevealAtlasOptions,
): RevealAtlasResult {
  const nextWorld = clone(world);
  const nextState = clone(state);
  nextState.atlasReveals ??= {};
  nextState.revealJournal ??= [];
  const now = absoluteMinute(nextState);
  const journaledAt = clockStamp(now);
  const radiusTiles = clampInteger(options.radiusTiles ?? 0, 0, 1_000_000, 0);
  const reason = options.reason.trim() || "discovery";
  const target = resolveRevealTarget(nextWorld, nextState, options);

  if (!target.node) {
    return {
      id: "",
      targetId:
        typeof options.targetIdOrCoords === "string" ? options.targetIdOrCoords : "",
      level: options.level,
      previousLevel: null,
      changed: false,
      radiusTiles,
      revealedRoads: [],
      reason,
      journaledAt,
      labelOverride: options.labelOverride,
      world: nextWorld,
      state: nextState,
      resolved: false,
    };
  }

  const node = target.node;
  const existing = nextState.atlasReveals[node.id];
  const previousLevel = target.created
    ? null
    : (existing?.level ?? revealLevelFor(node));
  const upgraded =
    target.created ||
    previousLevel === null ||
    REVEAL_RANK[options.level] > REVEAL_RANK[previousLevel];
  const previousRoads = existing?.revealedRoads ?? [];
  const requestedRoads = options.revealRoad
    ? connectedRoads(nextWorld, nextState, node.id)
    : [];
  const revealedRoads = Array.from(new Set([...previousRoads, ...requestedRoads]));
  const roadsAdded = requestedRoads.some((road) => !previousRoads.includes(road));
  const changed = upgraded || target.created || roadsAdded;

  if (upgraded) {
    node.visibility = options.level;
    const suppliedLabel = options.labelOverride?.trim();
    if (suppliedLabel) node.labelOverride = suppliedLabel;
    else if (options.level === "rumored") node.labelOverride = "???";
    else if (node.labelOverride === "???") delete node.labelOverride;

    if (options.level !== "rumored" && !nextState.discoveredIds.includes(node.id)) {
      nextState.discoveredIds.push(node.id);
    }
  }

  if (!changed) {
    return {
      id: existing?.id ?? "",
      targetId: node.id,
      level: previousLevel ?? options.level,
      previousLevel,
      changed: false,
      radiusTiles: existing?.radiusTiles ?? radiusTiles,
      revealedRoads: previousRoads,
      reason,
      journaledAt: existing?.journaledAt ?? journaledAt,
      coordinates: existing?.coordinates ?? target.coordinates,
      labelOverride: node.labelOverride,
      world: nextWorld,
      state: nextState,
      resolved: true,
    };
  }

  const record: AtlasRevealRecord = {
    id:
      existing?.id ??
      `reveal-${hashString(`${nextState.id}:${node.id}:${options.level}:${now}:${nextState.revealJournal.length}`)}`,
    targetId: node.id,
    level: upgraded ? options.level : (previousLevel ?? options.level),
    previousLevel,
    changed: true,
    radiusTiles: upgraded ? radiusTiles : (existing?.radiusTiles ?? radiusTiles),
    revealedRoads,
    reason: upgraded || !existing ? reason : existing.reason,
    journaledAt: upgraded || !existing ? journaledAt : existing.journaledAt,
    coordinates: target.coordinates ?? existing?.coordinates,
    labelOverride: node.labelOverride,
  };
  nextState.atlasReveals[node.id] = record;
  if (upgraded || !existing) nextState.revealJournal.push(clone(record));

  return {
    ...clone(record),
    reason,
    world: nextWorld,
    state: nextState,
    resolved: true,
  };
}

function uniqueEvents(world: WorldDefinition, state: SaveProgress): WorldEvent[] {
  const byId = new Map<string, WorldEvent>();
  for (const event of [...(world.worldEvents ?? []), ...(state.worldEvents ?? [])]) {
    if (!byId.has(event.id)) byId.set(event.id, event);
  }
  return Array.from(byId.values());
}

function majorEventsInWindow(
  world: WorldDefinition,
  state: SaveProgress,
  at: number,
): WorldEvent[] {
  return uniqueEvents(world, state).filter((event) => {
    const occurredAt = Number(event.occurredAt ?? 0);
    return (
      event.severity === "major" &&
      Number.isFinite(occurredAt) &&
      occurredAt <= at &&
      occurredAt > at - MINUTES_PER_WEEK
    );
  });
}

function appendEvent(
  world: WorldDefinition,
  state: SaveProgress,
  event: WorldEvent,
): void {
  world.worldEvents ??= [];
  state.worldEvents ??= [];
  world.worldEvents.push(clone(event));
  state.worldEvents.push(clone(event));
}

function applyStatus(
  node: AtlasNode,
  world: WorldDefinition,
  state: SaveProgress,
  status: PoiStatus,
  event: WorldEvent,
): void {
  node.status = status;
  appendEvent(world, state, event);
}

export function mutatePoiStatus(
  world: WorldDefinition,
  state: SaveProgress,
  poiId: string,
  status: PoiStatus,
  options: MutatePoiStatusOptions = {},
): MutatePoiStatusResult {
  const nextWorld = clone(world);
  const nextState = clone(state);
  const node = nextWorld.atlasNodes.find((candidate) => candidate.id === poiId);
  const previousStatus = node?.status ?? "intact";
  const nextStatus = status.trim() || "intact";
  const now = absoluteMinute(nextState);
  const severity = options.severity ?? "major";
  const pace = normalizeWorldPace(nextWorld);
  const allowed =
    Boolean(node) &&
    (severity !== "major" ||
      majorEventsInWindow(nextWorld, nextState, now).length <
        pace.maxMajorEventsPerWeek);

  if (!node || previousStatus === nextStatus || !allowed) {
    return {
      world: nextWorld,
      state: nextState,
      poiId,
      previousStatus,
      status: previousStatus,
      hydrated: node?.hydrated ?? false,
      allowed,
      changed: false,
    };
  }

  const event: WorldEvent = {
    id:
      options.eventId ??
      `event-${hashString(`${nextWorld.seed}:${poiId}:${nextStatus}:${now}:${uniqueEvents(nextWorld, nextState).length}`)}`,
    type: options.type ?? "poi-status",
    severity,
    poiId,
    status: nextStatus,
    occurredAt: now,
    at: clockStamp(now),
    reason: options.reason?.trim() || "world event",
    reveal: options.reveal,
  };
  applyStatus(node, nextWorld, nextState, nextStatus, event);
  return {
    world: nextWorld,
    state: nextState,
    poiId,
    previousStatus,
    status: nextStatus,
    hydrated: node.hydrated ?? false,
    allowed: true,
    changed: true,
    event,
  };
}

export function hydratePoi(
  world: WorldDefinition,
  state: SaveProgress,
  poiId: string,
  options: HydratePoiOptions = {},
): HydratePoiResult {
  const nextWorld = clone(world);
  const nextState = clone(state);
  const node = nextWorld.atlasNodes.find((candidate) => candidate.id === poiId);
  const mapVersion = clampInteger(node?.mapVersion, 0, 999_999, 0);
  const status = node?.status ?? "intact";
  const seed = `${nextWorld.seed}:${poiId}:${mapVersion}`;
  const seedHash = hashString(seed);
  if (!node) {
    return {
      world: nextWorld,
      state: nextState,
      poiId,
      eligible: false,
      changed: false,
      hydrated: false,
      status,
      mapVersion,
      seed,
      seedHash,
      eligibility: [],
    };
  }

  const activePoiId = options.activePoiId ?? nextState.currentNodeId;
  const activeNode = nextWorld.atlasNodes.find(
    (candidate) => candidate.id === activePoiId,
  );
  const significantScore = Math.max(
    0,
    Number(options.significantHydrationScore ?? DEFAULT_SIGNIFICANT_HYDRATION_SCORE),
  );
  const travelRadius = Math.max(
    0,
    Number(options.travelRadiusMinutes ?? DEFAULT_TRAVEL_RADIUS_MINUTES),
  );
  const directTravel = node.travelMinutes?.[activePoiId];
  const reverseTravel = activeNode?.travelMinutes?.[poiId];
  const travelMinutes = directTravel ?? reverseTravel;
  const eligibility: HydrationEligibility[] = [];
  if (
    options.isStartingArea ||
    poiId === nextWorld.startingLocationId ||
    poiId === nextState.currentNodeId
  ) {
    eligibility.push("starting-area");
  }
  if (
    node.significance?.band === "major" &&
    Number(node.significance.score) >= significantScore
  ) {
    eligibility.push("major");
  }
  if (
    travelMinutes !== undefined &&
    Number.isFinite(Number(travelMinutes)) &&
    Number(travelMinutes) <= travelRadius
  ) {
    eligibility.push("nearby");
  }
  if (node.hydrated) eligibility.push("already-hydrated");

  const eligible = eligibility.length > 0;
  const changed = eligible && !node.hydrated;
  let revealedWorld = nextWorld;
  let revealedState = nextState;
  if (eligible) {
    node.hydrated = true;
    node.mapVersion = mapVersion;
    node.status = status;
    if (node.mapId && nextWorld.mapPlans[node.mapId]) {
      nextWorld.mapPlans[node.mapId].seed = seedHash;
    }
    const revealed = revealAtlas(nextWorld, nextState, {
      targetIdOrCoords: poiId,
      level: "explored",
      reason: options.reason?.trim() || "hydrated access",
    });
    revealedWorld = revealed.world;
    revealedState = revealed.state;
  }

  return {
    world: revealedWorld,
    state: revealedState,
    poiId,
    eligible,
    changed,
    hydrated: eligible || Boolean(node.hydrated),
    status,
    mapVersion,
    seed,
    seedHash,
    eligibility,
  };
}

function randomFor(world: WorldDefinition, step: number, salt: string): number {
  return hashString(`${world.seed}:${world.id}:${step}:${salt}`) / 4_294_967_296;
}

function isOocReason(reason: string): boolean {
  return /^ooc(?:\b|:)/i.test(reason.trim());
}

export function advanceWorldSimulation(
  world: WorldDefinition,
  state: SaveProgress,
  minutes: number,
  reason: string,
): AdvanceWorldSimulationResult {
  const nextWorld = clone(world);
  const nextState = clone(state);
  const pace = normalizeWorldPace(nextWorld);
  const minutesAdvanced = isOocReason(reason)
    ? 0
    : Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  const start = absoluteMinute(nextState);
  const end = start + minutesAdvanced;
  nextState.clock = {
    day: Math.floor(end / MINUTES_PER_DAY) + 1,
    minutes: end % MINUTES_PER_DAY,
  };

  const events: WorldEvent[] = [];
  const stepMinutes = 60 / (pace.stepsPerHour * pace.stepWeight);
  const firstStep = Math.floor(start / stepMinutes) + 1;
  const lastStep = Math.floor(end / stepMinutes);
  const steps = Math.max(0, lastStep - firstStep + 1);
  const eventReason = reason.trim() || "world simulation";

  for (let step = firstStep; step <= lastStep; step += 1) {
    const at = Math.min(end, Math.floor(step * stepMinutes));
    const recentMajor = majorEventsInWindow(nextWorld, nextState, at);
    if (recentMajor.length >= pace.maxMajorEventsPerWeek) continue;
    const lastMajorAt = recentMajor.reduce(
      (latest, event) => Math.max(latest, Number(event.occurredAt ?? 0)),
      Number.NEGATIVE_INFINITY,
    );
    if (at - lastMajorAt < pace.cooldownMinutes) continue;
    if (randomFor(nextWorld, step, "event") >= 0.12 * pace.eventPressure) continue;

    const candidates = nextWorld.atlasNodes.filter(
      (node) =>
        node.id !== nextState.currentNodeId &&
        node.mapId !== nextState.currentMapId &&
        (node.status ?? "intact") === "intact",
    );
    if (candidates.length === 0) continue;
    const node =
      candidates[
        Math.floor(randomFor(nextWorld, step, "poi") * candidates.length)
      ];
    const event: WorldEvent = {
      id: `world-event-${hashString(`${nextWorld.seed}:${nextWorld.id}:${step}`)}`,
      type: "offscreen-ruin",
      severity: "major",
      poiId: node.id,
      status: "ruined",
      occurredAt: at,
      at: clockStamp(at),
      reason: eventReason,
    };
    applyStatus(node, nextWorld, nextState, "ruined", event);
    events.push(event);
  }

  return {
    world: nextWorld,
    state: nextState,
    minutesAdvanced,
    steps,
    events,
    pace,
  };
}
