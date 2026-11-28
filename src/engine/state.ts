import { ATTR_LABELS, ATTRS, SLOT_LABELS, SLOTS } from "./config";
import { createHollowHourWorld } from "./demoWorld";
import {
  DEFAULT_PAPER_DOLL,
  EQUIPMENT_LAYERS,
  normalizeSelection,
  sanitizePaperDoll,
} from "./paperDoll";
import {
  clampInt,
  cleanText,
  normalizeCheckResult,
  normalizeCheckSpec,
  regenerateId,
  slugify,
} from "./security";
import type {
  AttrKey,
  CheckResult,
  CheckSpec,
  DirectorDelta,
  EquipSlot,
  JourneyState,
  SaveProgress,
  TilePatch,
  WorldDefinition,
  AtlasRevealRecord,
  WorldEvent,
} from "./types";
import type { PaperDollRegistry } from "./paperDoll";

export function clone<T>(value: T): T {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

export function bumpWorldVersion(world: WorldDefinition): WorldDefinition {
  return {
    ...world,
    version: Math.max(1, clampInt(world.version, 1, 999_999, 1) + 1),
  };
}

export function phaseFor(minutes: number): string {
  const h = Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export function clockLabel(state: Pick<SaveProgress, "clock">): string {
  const minutes = ((state.clock.minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h24 % 12 || 12;
  const suffix = h24 < 12 ? "AM" : "PM";
  return `Day ${state.clock.day} · ${phaseFor(minutes)} · ${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function mod(score: number): number {
  return Math.floor((Number(score) - 10) / 2);
}

export function proficiencyBonus(level: number): number {
  return Math.ceil(clampInt(level, 1, 20, 1) / 4) + 1;
}

export function createInitialProgress(
  world: WorldDefinition = createHollowHourWorld(),
): SaveProgress {
  const isDemo = world.id === "the-hollow-hour";
  const startPlan = world.mapPlans[world.startingMapId];
  const now = Date.now();

  return {
    version: 2,
    id: regenerateId("save"),
    worldId: world.id,
    name: world.title,
    worldMeta: {
      id: world.id,
      title: world.title,
      place: world.place,
      premise: world.premise,
      tone: world.tone,
    },
    protagonist: {
      name: "Ren",
      pronouns: "they/them",
      description: isDemo
        ? "A courier with rain in their boots and a letter that will not cool."
        : "A traveler stepping into an unwritten chapter.",
      race: "Human",
      background: "Courier",
      archetype: "Rogue",
      level: 1,
      xp: 0,
      portraitAssetId: null,
      paperDoll: sanitizePaperDoll(DEFAULT_PAPER_DOLL),
    },
    location: startPlan?.name || world.place,
    currentNodeId: world.startingLocationId,
    currentMapId: world.startingMapId,
    playerPos: startPlan ? { ...startPlan.spawn } : { x: 7, y: 8 },
    discoveredIds: world.atlasNodes
      .filter((n) => n.visibility === "discovered")
      .map((n) => n.id),
    unlockedIds: [],
    discoveredPocketKeys: [],
    mapPatches: {},
    journey: null,
    activeEncounter: null,
    weather: "steady rain",
    clock: { day: 1, minutes: 19 * 60 + 40 },
    turn: 0,
    health: { current: 10, max: 10 },
    attributes: { str: 10, dex: 14, con: 12, int: 13, wis: 15, cha: 12 },
    skills: [
      { name: "Observation", attr: "wis", rank: 2 },
      { name: "Persuasion", attr: "cha", rank: 1 },
      { name: "Stealth", attr: "dex", rank: 2 },
    ],
    inventory: isDemo
      ? [
          {
            id: "sealed-letter",
            name: "Sealed letter",
            note: "Addressed to no one. The wax is still warm.",
            qty: 1,
            slot: null,
          },
          {
            id: "oilskin-coat",
            name: "Oilskin coat",
            note: "Smells of tar and travel. Keeps the rain out.",
            qty: 1,
            slot: "armor",
          },
        ]
      : [],
    equipment: {
      mainhand: null,
      offhand: null,
      armor: isDemo ? "oilskin-coat" : null,
      head: null,
      trinket: null,
    },
    quests: clone(world.questTemplates),
    npcs: clone(world.npcTemplates),
    flags: {},
    recap: isDemo
      ? "Ren came in out of the rain with a sealed letter that has been warm for five hours. Mara Voss has not looked up."
      : world.premise,
    pendingCheck: null,
    atlasReveals: {},
    revealJournal: [],
    worldEvents: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function hydrateProgress(
  raw: unknown,
  fallbackWorld?: WorldDefinition,
  registry?: PaperDollRegistry,
): SaveProgress {
  const base = createInitialProgress(fallbackWorld || createHollowHourWorld());
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;

  const s = clone(base);
  s.id = cleanText(r.id, 80, base.id);
  s.worldId = cleanText(r.worldId, 80, base.worldId);
  s.name = cleanText(r.name, 100, base.name);

  if (r.worldMeta && typeof r.worldMeta === "object") {
    const wm = r.worldMeta as Record<string, unknown>;
    s.worldMeta = {
      id: cleanText(wm.id, 80, base.worldMeta.id),
      title: cleanText(wm.title, 100, base.worldMeta.title),
      place: cleanText(wm.place, 100, base.worldMeta.place),
      premise: cleanText(wm.premise, 600, base.worldMeta.premise),
      tone: cleanText(wm.tone, 200, base.worldMeta.tone),
    };
  }

  if (r.protagonist && typeof r.protagonist === "object") {
    const p = r.protagonist as Record<string, unknown>;
    s.protagonist = {
      name: cleanText(p.name, 60, base.protagonist.name),
      pronouns: cleanText(p.pronouns, 30, base.protagonist.pronouns),
      description: cleanText(p.description, 500, base.protagonist.description),
      race: cleanText(p.race, 40) || base.protagonist.race,
      background: cleanText(p.background, 40) || base.protagonist.background,
      archetype: cleanText(p.archetype, 40) || base.protagonist.archetype,
      level: clampInt(p.level, 1, 20, base.protagonist.level),
      xp: clampInt(p.xp, 0, 1_000_000_000, base.protagonist.xp),
      portraitAssetId:
        typeof p.portraitAssetId === "string" && p.portraitAssetId
          ? cleanText(p.portraitAssetId, 80)
          : null,
      paperDoll: sanitizePaperDoll(p.paperDoll ?? base.protagonist.paperDoll, registry),
    };
  }

  s.location = cleanText(r.location, 120, base.location);
  s.currentNodeId = cleanText(r.currentNodeId, 80, base.currentNodeId);
  s.currentMapId = cleanText(r.currentMapId, 80, base.currentMapId);

  if (r.playerPos && typeof r.playerPos === "object") {
    const pp = r.playerPos as Record<string, unknown>;
    s.playerPos = {
      x: clampInt(pp.x, 0, 48, base.playerPos.x),
      y: clampInt(pp.y, 0, 48, base.playerPos.y),
    };
  }

  if (Array.isArray(r.discoveredIds)) {
    s.discoveredIds = Array.from(
      new Set(
        r.discoveredIds
          .slice(0, 100)
          .map((id) => cleanText(id, 80))
          .filter(Boolean),
      ),
    );
  }
  if (Array.isArray(r.unlockedIds)) {
    s.unlockedIds = Array.from(
      new Set(
        r.unlockedIds
          .slice(0, 100)
          .map((id) => cleanText(id, 80))
          .filter(Boolean),
      ),
    );
  }
  if (Array.isArray(r.discoveredPocketKeys)) {
    s.discoveredPocketKeys = Array.from(
      new Set(
        r.discoveredPocketKeys
          .slice(0, 100)
          .map((k) => cleanText(k, 100))
          .filter(Boolean),
      ),
    );
  }

  if (r.mapPatches && typeof r.mapPatches === "object" && !Array.isArray(r.mapPatches)) {
    const patches: Record<string, TilePatch[]> = {};
    for (const [mapId, list] of Object.entries(
      r.mapPatches as Record<string, unknown>,
    ).slice(0, 40)) {
      if (!Array.isArray(list)) continue;
      patches[cleanText(mapId, 80)] = list
        .slice(0, 200)
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => ({
          x: clampInt(p.x, 0, 48, 0),
          y: clampInt(p.y, 0, 48, 0),
          tile: cleanText(p.tile, 24, "road") as TilePatch["tile"],
          note: p.note ? cleanText(p.note, 200) : undefined,
        }));
    }
    s.mapPatches = patches;
  }

  if (r.journey && typeof r.journey === "object") {
    const j = r.journey as Record<string, unknown>;
    const rawEv =
      j.activeEvent && typeof j.activeEvent === "object"
        ? (j.activeEvent as Record<string, unknown>)
        : null;
    const validEvKinds = [
      "trader",
      "pilgrim",
      "weather",
      "rumor",
      "broken-cart",
      "animal-sign",
      "quiet-rest",
      "discovery",
      "danger",
    ] as const;
    s.journey = {
      routeId: cleanText(j.routeId, 80),
      fromId: cleanText(j.fromId, 80),
      toId: cleanText(j.toId, 80),
      direction: j.direction === "backward" ? "backward" : "forward",
      progress: clampInt(j.progress, 0, 20, 0),
      length: clampInt(j.length, 1, 20, 4),
      mode: j.mode === "walk" || j.mode === "fast" ? j.mode : "atlas",
      activeEvent: rawEv
        ? {
            id: cleanText(rawEv.id, 80, "route-event"),
            kind: validEvKinds.includes(
              rawEv.kind as (typeof validEvKinds)[number],
            )
              ? (rawEv.kind as (typeof validEvKinds)[number])
              : "rumor",
            title: cleanText(rawEv.title, 100, "Roadside Sight"),
            description: cleanText(rawEv.description, 320),
            stakes: cleanText(rawEv.stakes, 240),
            peaceful: rawEv.peaceful !== false,
            progress: clampInt(rawEv.progress, 0, 20, 0),
          }
        : null,
      pocketMapKey: j.pocketMapKey ? cleanText(j.pocketMapKey, 120) : null,
      lastLookAroundBeat: j.lastLookAroundBeat
        ? cleanText(j.lastLookAroundBeat, 500)
        : null,
    };
  }

  if (r.activeEncounter && typeof r.activeEncounter === "object") {
    const ae = r.activeEncounter as Record<string, unknown>;
    const outcome = (
      ["pending", "resolved", "avoided", "camped"] as const
    ).includes(ae.outcome as "pending" | "resolved" | "avoided" | "camped")
      ? (ae.outcome as "pending" | "resolved" | "avoided" | "camped")
      : "pending";
    const tacRaw =
      ae.tactical && typeof ae.tactical === "object"
        ? (ae.tactical as Record<string, unknown>)
        : null;
    s.activeEncounter = {
      id: cleanText(ae.id, 80, regenerateId("enc")),
      title: cleanText(ae.title, 100, "Sudden Confrontation"),
      participants: Array.isArray(ae.participants)
        ? ae.participants.slice(0, 8).map((p) => cleanText(p, 60)).filter(Boolean)
        : [],
      locationId: cleanText(ae.locationId, 80, s.currentNodeId),
      stakes: cleanText(ae.stakes, 240),
      initialState: cleanText(ae.initialState, 240),
      outcome,
      notes: ae.notes ? cleanText(ae.notes, 400) : undefined,
      tactical: tacRaw
        ? {
            width: clampInt(tacRaw.width, 5, 9, 7),
            height: clampInt(tacRaw.height, 4, 7, 5),
            tiles: Array.isArray(tacRaw.tiles)
              ? (tacRaw.tiles as Array<Array<"open" | "cover" | "hazard" | "exit">>)
              : [],
            playerPos: {
              x: clampInt((tacRaw.playerPos as Record<string, unknown> | undefined)?.x, 0, 8, 1),
              y: clampInt((tacRaw.playerPos as Record<string, unknown> | undefined)?.y, 0, 6, 2),
            },
            enemyPos: {
              x: clampInt((tacRaw.enemyPos as Record<string, unknown> | undefined)?.x, 0, 8, 5),
              y: clampInt((tacRaw.enemyPos as Record<string, unknown> | undefined)?.y, 0, 6, 2),
            },
            enemyName: cleanText(tacRaw.enemyName, 80, "Adversary"),
            enemyRole: cleanText(tacRaw.enemyRole, 60, "Watcher"),
            enemyHp: clampInt(tacRaw.enemyHp, 0, 200, 10),
            enemyMaxHp: clampInt(tacRaw.enemyMaxHp, 1, 200, 10),
            playerStance:
              tacRaw.playerStance === "guarded" || tacRaw.playerStance === "positioned"
                ? tacRaw.playerStance
                : "neutral",
            round: clampInt(tacRaw.round, 1, 100, 1),
            log: Array.isArray(tacRaw.log)
              ? tacRaw.log.slice(-12).map((l) => cleanText(l, 200)).filter(Boolean)
              : [],
          }
        : undefined,
    };
  }

  s.weather = cleanText(r.weather, 80, base.weather);
  s.recap = cleanText(r.recap, 800, base.recap);
  s.turn = clampInt(r.turn, 0, 1_000_000_000, 0);

  if (r.clock && typeof r.clock === "object") {
    const c = r.clock as Record<string, unknown>;
    s.clock = {
      day: clampInt(c.day, 1, 1_000_000_000, base.clock.day),
      minutes: clampInt(c.minutes, 0, 1439, base.clock.minutes),
    };
  }

  if (r.health && typeof r.health === "object") {
    const h = r.health as Record<string, unknown>;
    const max = clampInt(h.max, 1, 999, base.health.max);
    s.health = {
      max,
      current: clampInt(h.current, 0, max, max),
    };
  }

  if (r.attributes && typeof r.attributes === "object") {
    const a = r.attributes as Record<string, unknown>;
    for (const attr of ATTRS) {
      s.attributes[attr] = clampInt(a[attr], 1, 30, base.attributes[attr]);
    }
  }

  if (Array.isArray(r.skills)) {
    s.skills = r.skills
      .slice(0, 30)
      .filter((sk): sk is Record<string, unknown> => Boolean(sk && typeof sk.name === "string"))
      .map((sk) => ({
        name: cleanText(sk.name, 60),
        attr: ATTRS.includes(sk.attr as AttrKey) ? (sk.attr as AttrKey) : "wis",
        rank: clampInt(sk.rank, 0, 6, 0),
      }))
      .filter((sk) => sk.name.length > 0);
  }

  if (Array.isArray(r.inventory)) {
    const usedIds = new Set<string>();
    s.inventory = r.inventory
      .slice(0, 120)
      .filter((it): it is Record<string, unknown> => Boolean(it && it.name))
      .map((it, i) => {
        const name = cleanText(it.name, 80);
        const rawSlug = slugify(it.id || name || `item-${i}`);
        let id = rawSlug;
        let suffix = 2;
        while (usedIds.has(id)) {
          id = `${rawSlug}-${suffix}`;
          suffix += 1;
        }
        usedIds.add(id);
        return {
          id,
          name,
          note: cleanText(it.note, 240),
          qty: clampInt(it.qty, 1, 999, 1),
          slot: SLOTS.includes(it.slot as EquipSlot) ? (it.slot as EquipSlot) : null,
        };
      });
  }

  // Keep equipment strictly consistent with existing inventory & item slots
  const rawEquip =
    r.equipment && typeof r.equipment === "object"
      ? (r.equipment as Record<string, unknown>)
      : {};
  for (const slot of SLOTS) {
    const candidateId = rawEquip[slot];
    if (typeof candidateId !== "string" || !candidateId) {
      s.equipment[slot] = null;
      continue;
    }
    const item = s.inventory.find(
      (i) => i.id === candidateId || i.name.toLowerCase() === candidateId.toLowerCase(),
    );
    if (item && item.slot === slot) {
      s.equipment[slot] = item.id;
    } else {
      s.equipment[slot] = null;
    }
  }

  if (Array.isArray(r.quests)) {
    s.quests = r.quests
      .slice(0, 80)
      .filter((q): q is Record<string, unknown> => Boolean(q && q.title))
      .map((q, i) => ({
        id: slugify(q.id || q.title || `quest-${i}`),
        title: cleanText(q.title, 100),
        detail: cleanText(q.detail, 400),
        status: q.status === "complete" ? "complete" : "active",
        targetNodeId: q.targetNodeId ? cleanText(q.targetNodeId, 80) : undefined,
      }));
  }

  if (Array.isArray(r.npcs)) {
    s.npcs = r.npcs
      .slice(0, 80)
      .filter((n): n is Record<string, unknown> => Boolean(n && n.name))
      .map((n, i) => ({
        id: slugify(n.id || n.name || `npc-${i}`),
        name: cleanText(n.name, 80),
        role: cleanText(n.role, 80),
        note: cleanText(n.note, 300),
        attitude: cleanText(n.attitude, 40),
        locationId: n.locationId ? cleanText(n.locationId, 80) : undefined,
        mapId: n.mapId ? cleanText(n.mapId, 80) : undefined,
        portraitAssetId:
          typeof n.portraitAssetId === "string" && n.portraitAssetId
            ? cleanText(n.portraitAssetId, 80)
            : null,
      }));
  }

  if (r.flags && typeof r.flags === "object" && !Array.isArray(r.flags)) {
    const cleanFlags: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(r.flags).slice(0, 120)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        cleanFlags[cleanText(k, 60)] = typeof v === "string" ? v.slice(0, 200) : v;
      }
    }
    s.flags = cleanFlags;
  }

  if (r.pendingCheck && typeof r.pendingCheck === "object") {
    const pc = r.pendingCheck as Record<string, unknown>;
    const check = normalizeCheckSpec(pc.check);
    const result = normalizeCheckResult(pc.result);
    if (check && result && typeof pc.checkMessageId === "string") {
      s.pendingCheck = {
        checkMessageId: cleanText(pc.checkMessageId, 80),
        check,
        result,
      };
    }
  }

  if (r.atlasReveals && typeof r.atlasReveals === "object" && !Array.isArray(r.atlasReveals)) {
    const reveals: Record<string, AtlasRevealRecord> = {};
    for (const [id, value] of Object.entries(r.atlasReveals).slice(0, 100)) {
      const record = cleanRevealRecord(value);
      if (record) reveals[cleanText(id, 80)] = record;
    }
    s.atlasReveals = reveals;
  }
  if (Array.isArray(r.revealJournal)) {
    s.revealJournal = r.revealJournal.slice(-100).map(cleanRevealRecord).filter((record): record is AtlasRevealRecord => Boolean(record));
  }
  if (Array.isArray(r.worldEvents)) {
    s.worldEvents = r.worldEvents.slice(-100).map(cleanWorldEvent).filter((event): event is WorldEvent => Boolean(event));
  }

  s.createdAt = clampInt(r.createdAt, 0, Number.MAX_SAFE_INTEGER, base.createdAt);
  s.updatedAt = clampInt(r.updatedAt, 0, Number.MAX_SAFE_INTEGER, base.updatedAt);

  return s;
}

function cleanRevealRecord(raw: unknown): AtlasRevealRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const level = (["rumored", "charted", "explored"] as const).includes(value.level as "rumored") ? value.level as AtlasRevealRecord["level"] : null;
  const targetId = cleanText(value.targetId || value.id, 80);
  if (!level || !targetId) return null;
  const previousLevel = (["rumored", "charted", "explored"] as const).includes(value.previousLevel as "rumored") ? value.previousLevel as AtlasRevealRecord["previousLevel"] : null;
  return {
    id: cleanText(value.id, 100, `reveal-${targetId}`),
    targetId,
    level,
    previousLevel,
    changed: value.changed !== false,
    radiusTiles: clampInt(value.radiusTiles, 0, 20, 0),
    revealedRoads: Array.isArray(value.revealedRoads) ? value.revealedRoads.slice(0, 20).map((id) => cleanText(id, 120)).filter(Boolean) : [],
    reason: cleanText(value.reason, 100, "discovery"),
    journaledAt: cleanText(value.journaledAt, 80),
    labelOverride: value.labelOverride ? cleanText(value.labelOverride, 80) : undefined,
  };
}

function cleanWorldEvent(raw: unknown): WorldEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const id = cleanText(value.id, 100);
  if (!id) return null;
  return {
    id,
    type: value.type ? cleanText(value.type, 80) : undefined,
    severity: value.severity === "major" ? "major" : "minor",
    poiId: value.poiId ? cleanText(value.poiId, 80) : undefined,
    status: value.status ? cleanText(value.status, 40) : undefined,
    occurredAt: Number.isFinite(Number(value.occurredAt)) ? Number(value.occurredAt) : undefined,
    at: value.at ? cleanText(value.at, 80) : undefined,
    reason: value.reason ? cleanText(value.reason, 100) : undefined,
    reveal: value.reveal ? cleanText(value.reveal, 100) : undefined,
  };
}

export function skillFor(state: SaveProgress, name: string) {
  const needle = String(name || "").trim().toLowerCase();
  if (!needle) return null;
  return state.skills.find((s) => s.name.toLowerCase() === needle) || null;
}

export function resolveCheck(
  state: SaveProgress,
  check: CheckSpec,
  rng: () => number = Math.random,
): CheckResult {
  const skill = skillFor(state, check.skill);
  const attr: AttrKey = ATTRS.includes(check.attr)
    ? check.attr
    : skill
      ? skill.attr
      : "wis";
  const rank = skill ? clampInt(skill.rank, 0, 6, 0) : 0;
  const modifier = mod(state.attributes[attr]) + rank;
  const roll = Math.floor(rng() * 20) + 1;
  const total = roll + modifier;
  const dc = clampInt(check.dc, 5, 30, 12);
  const crit = roll === 20 ? "success" : roll === 1 ? "failure" : null;
  const success = crit ? crit === "success" : total >= dc;
  const label = skill
    ? `${skill.name} check`
    : `${ATTR_LABELS[attr] || attr.toUpperCase()} check`;
  const sign = modifier >= 0 ? "+" : "−";
  return {
    attr,
    skill: skill ? skill.name : "",
    dc,
    roll,
    modifier,
    total,
    success,
    crit,
    label,
    stakes: cleanText(check.stakes, 240),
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
// Delta application (including OOC invariant guard)

export interface ApplyDeltaOptions {
  ooc?: boolean;
  allowCanonCorrection?: boolean;
  world?: WorldDefinition;
}

export function applyDelta(
  state: SaveProgress,
  delta: DirectorDelta | undefined | null,
  options: ApplyDeltaOptions = {},
): { state: SaveProgress; worldUpdated: WorldDefinition | null } {
  if (!delta || typeof delta !== "object") {
    return { state, worldUpdated: null };
  }
  const s = clone(state);
  let worldUpdated: WorldDefinition | null = null;
  s.flags = s.flags && typeof s.flags === "object" ? s.flags : {};

  // OOC invariant: OOC replies never advance clock unless explicit canon correction allows it
  if (!options.ooc || options.allowCanonCorrection) {
    applyTime(s, delta.time);
  }

  applyHealth(s, delta.health);
  applyStrings(s, delta);
  applyProtagonist(s, delta.protagonist, delta.xp, delta.level);
  applyAttributes(s, delta.attributes);
  applySkills(s, delta.skills);
  applyInventory(s, delta.inventory);
  applyEquipment(s, delta.equipment);
  applyQuests(s, delta.quests);
  applyNpcs(s, delta.npcs);
  applyEncounter(s, delta.encounter);
  applyFlags(s, delta.flags);

  if (delta.map) {
    worldUpdated = applyMapDelta(s, delta.map, options.world);
  }

  s.health.current = clampInt(s.health.current, 0, s.health.max, s.health.max);
  s.updatedAt = Date.now();
  return { state: s, worldUpdated };
}

function applyTime(state: SaveProgress, time: DirectorDelta["time"]): void {
  if (!time || typeof time !== "object") return;
  if (Number.isFinite(Number(time.advance_minutes))) {
    const advance = Math.round(Number(time.advance_minutes));
    if (advance) {
      const total =
        state.clock.minutes + Math.max(-720, Math.min(1440, advance));
      const days = Math.floor(total / 1440);
      state.clock.minutes = ((total % 1440) + 1440) % 1440;
      state.clock.day = Math.max(1, state.clock.day + days);
    }
  }
  if (Number.isFinite(Number(time.set_minutes))) {
    state.clock.minutes = clampInt(time.set_minutes, 0, 1439, state.clock.minutes);
  }
  if (Number.isFinite(Number(time.set_day))) {
    state.clock.day = clampInt(time.set_day, 1, 1_000_000_000, state.clock.day);
  }
}

function applyHealth(state: SaveProgress, health: DirectorDelta["health"]): void {
  if (!health || typeof health !== "object") return;
  if (Number.isFinite(Number(health.max))) {
    state.health.max = clampInt(health.max, 1, 999, state.health.max);
  }
  if (Number.isFinite(Number(health.set))) {
    state.health.current = clampInt(
      health.set,
      0,
      state.health.max,
      state.health.current,
    );
  }
  if (Number.isFinite(Number(health.delta))) {
    state.health.current = clampInt(
      state.health.current + Math.round(Number(health.delta)),
      0,
      state.health.max,
      state.health.current,
    );
  }
}

function applyStrings(state: SaveProgress, delta: DirectorDelta): void {
  if (typeof delta.location === "string" && delta.location.trim()) {
    state.location = delta.location.trim().slice(0, 120);
  }
  if (typeof delta.currentNodeId === "string" && delta.currentNodeId.trim()) {
    state.currentNodeId = delta.currentNodeId.trim().slice(0, 80);
    if (!state.discoveredIds.includes(state.currentNodeId)) {
      state.discoveredIds.push(state.currentNodeId);
    }
  }
  if (typeof delta.currentMapId === "string" && delta.currentMapId.trim()) {
    state.currentMapId = delta.currentMapId.trim().slice(0, 80);
  }
  if (typeof delta.weather === "string" && delta.weather.trim()) {
    state.weather = delta.weather.trim().slice(0, 80);
  }
  if (typeof delta.recap === "string" && delta.recap.trim()) {
    state.recap = delta.recap.trim().slice(0, 800);
  }
}

function applyProtagonist(
  state: SaveProgress,
  protagonist: DirectorDelta["protagonist"],
  xp?: number,
  level?: number,
): void {
  if (protagonist && typeof protagonist === "object") {
    if (typeof protagonist.name === "string" && protagonist.name.trim()) {
      state.protagonist.name = protagonist.name.trim().slice(0, 60);
    }
    if (typeof protagonist.pronouns === "string" && protagonist.pronouns.trim()) {
      state.protagonist.pronouns = protagonist.pronouns.trim().slice(0, 30);
    }
    if (typeof protagonist.description === "string") {
      state.protagonist.description = protagonist.description.trim().slice(0, 500);
    }
    if (Number.isFinite(Number(protagonist.level))) {
      state.protagonist.level = clampInt(protagonist.level, 1, 20, 1);
    }
    if (protagonist.paperDoll) {
      // Only structural repair here; unknown IDs are dropped at render time by
      // normalizeSelection against the real registry.
      state.protagonist.paperDoll = sanitizePaperDoll(protagonist.paperDoll);
    }
  }
  if (Number.isFinite(Number(xp))) {
    state.protagonist.xp = clampInt(
      state.protagonist.xp + Number(xp),
      0,
      1_000_000_000,
      0,
    );
  }
  if (Number.isFinite(Number(level))) {
    state.protagonist.level = clampInt(level, 1, 20, state.protagonist.level);
  }
}

function applyAttributes(
  state: SaveProgress,
  attributes: DirectorDelta["attributes"],
): void {
  if (!attributes || typeof attributes !== "object") return;
  for (const attr of ATTRS) {
    if (Number.isFinite(Number(attributes[attr]))) {
      state.attributes[attr] = clampInt(
        attributes[attr],
        1,
        30,
        state.attributes[attr],
      );
    }
  }
}

function applySkills(state: SaveProgress, skills: DirectorDelta["skills"]): void {
  if (!skills || typeof skills !== "object") return;
  const add = Array.isArray(skills.add) ? skills.add : [];
  const update = Array.isArray(skills.update) ? skills.update : [];
  for (const raw of add) {
    if (!raw || !raw.name) continue;
    const name = String(raw.name).trim().slice(0, 60);
    if (!name || skillFor(state, name)) continue;
    state.skills.push({
      name,
      attr: ATTRS.includes(raw.attr as AttrKey) ? (raw.attr as AttrKey) : "wis",
      rank: clampInt(raw.rank, 0, 6, 0),
    });
  }
  for (const raw of update) {
    if (!raw || !raw.name) continue;
    const skill = skillFor(state, raw.name);
    if (!skill) continue;
    if (Number.isFinite(Number(raw.rank))) {
      skill.rank = clampInt(raw.rank, 0, 6, skill.rank);
    }
    if (ATTRS.includes(raw.attr as AttrKey)) skill.attr = raw.attr as AttrKey;
  }
}

function applyInventory(
  state: SaveProgress,
  inventory: DirectorDelta["inventory"],
): void {
  if (!inventory || typeof inventory !== "object") return;

  for (const raw of Array.isArray(inventory.add) ? inventory.add : []) {
    const name = String(raw?.name || raw?.title || "").trim().slice(0, 80);
    if (!name) continue;
    const existing = findItem(state, name);
    if (existing) {
      existing.qty = clampInt(
        existing.qty + (Number(raw.qty) || 1),
        1,
        999,
        existing.qty,
      );
      if (raw.note) existing.note = String(raw.note).slice(0, 240);
      continue;
    }
    state.inventory.push({
      id: uniqueId(state.inventory, slugify(name)),
      name,
      note: String(raw.note || "").slice(0, 240),
      qty: clampInt(raw.qty, 1, 999, 1),
      slot: SLOTS.includes(raw.slot as EquipSlot) ? (raw.slot as EquipSlot) : null,
    });
  }

  for (const key of Array.isArray(inventory.remove) ? inventory.remove : []) {
    const item = findItem(state, key);
    if (!item) continue;
    state.inventory = state.inventory.filter((i) => i.id !== item.id);
    for (const slot of SLOTS) {
      if (state.equipment[slot] === item.id) state.equipment[slot] = null;
    }
  }

  for (const raw of Array.isArray(inventory.update) ? inventory.update : []) {
    if (!raw) continue;
    const item = findItem(state, raw.id || raw.name);
    if (!item) continue;
    if (typeof raw.name === "string" && raw.name.trim()) {
      item.name = raw.name.trim().slice(0, 80);
    }
    if (typeof raw.note === "string") item.note = raw.note.slice(0, 240);
    if (Number.isFinite(Number(raw.qty))) {
      item.qty = clampInt(raw.qty, 1, 999, item.qty);
    }
    if (raw.slot === null || SLOTS.includes(raw.slot as EquipSlot)) {
      item.slot = raw.slot as EquipSlot | null;
      // Keep equipment slots consistent whenever an item's slot changes
      for (const slot of SLOTS) {
        if (state.equipment[slot] === item.id && slot !== item.slot) {
          state.equipment[slot] = null;
        }
      }
    }
  }
}

function applyEquipment(
  state: SaveProgress,
  equipment: DirectorDelta["equipment"],
): void {
  if (!equipment || typeof equipment !== "object") return;
  for (const slot of SLOTS) {
    if (!(slot in equipment)) continue;
    const value = equipment[slot];
    if (value === null || value === "") {
      state.equipment[slot] = null;
      continue;
    }
    const item = findItem(state, value);
    if (item) {
      // Clear any previous slot that held this item before assigning the new slot
      for (const other of SLOTS) {
        if (other !== slot && state.equipment[other] === item.id) {
          state.equipment[other] = null;
        }
      }
      item.slot = slot;
      state.equipment[slot] = item.id;
    }
  }
}

function applyQuests(state: SaveProgress, quests: DirectorDelta["quests"]): void {
  if (!quests || typeof quests !== "object") return;

  for (const raw of Array.isArray(quests.add) ? quests.add : []) {
    const title = String(raw?.title || raw?.name || "").trim().slice(0, 100);
    if (!title) continue;
    if (state.quests.some((q) => q.title.toLowerCase() === title.toLowerCase())) {
      continue;
    }
    state.quests.push({
      id: uniqueId(state.quests, slugify(title)),
      title,
      detail: String(raw.detail || "").slice(0, 400),
      status: "active",
      targetNodeId: raw.targetNodeId ? cleanText(raw.targetNodeId, 80) : undefined,
    });
  }

  for (const raw of Array.isArray(quests.update) ? quests.update : []) {
    if (!raw) continue;
    const quest =
      state.quests.find((q) => q.id === raw.id) ||
      state.quests.find(
        (q) => q.title.toLowerCase() === String(raw.title || "").toLowerCase(),
      );
    if (!quest) continue;
    if (typeof raw.title === "string" && raw.title.trim()) {
      quest.title = raw.title.trim().slice(0, 100);
    }
    if (typeof raw.detail === "string") quest.detail = raw.detail.slice(0, 400);
    if (raw.status === "complete" || raw.status === "active") {
      quest.status = raw.status;
    }
    if (raw.targetNodeId) quest.targetNodeId = cleanText(raw.targetNodeId, 80);
  }

  for (const key of Array.isArray(quests.remove) ? quests.remove : []) {
    state.quests = state.quests.filter(
      (q) => q.id !== key && q.title.toLowerCase() !== String(key).toLowerCase(),
    );
  }
}

function applyNpcs(state: SaveProgress, npcs: DirectorDelta["npcs"]): void {
  if (!npcs || typeof npcs !== "object") return;

  for (const raw of Array.isArray(npcs.add) ? npcs.add : []) {
    const name = String(raw?.name || "").trim().slice(0, 80);
    if (!name) continue;
    const existing = state.npcs.find(
      (n) => n.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) continue;
    state.npcs.push({
      id: uniqueId(state.npcs, slugify(name)),
      name,
      role: String(raw.role || "").slice(0, 80),
      note: String(raw.note || "").slice(0, 300),
      attitude: String(raw.attitude || "").slice(0, 40),
      locationId: raw.locationId ? cleanText(raw.locationId, 80) : state.currentNodeId,
      mapId: raw.mapId ? cleanText(raw.mapId, 80) : state.currentMapId,
    });
  }

  for (const raw of Array.isArray(npcs.update) ? npcs.update : []) {
    if (!raw) continue;
    const npc =
      state.npcs.find((n) => n.id === raw.id) ||
      state.npcs.find(
        (n) => n.name.toLowerCase() === String(raw.name || "").toLowerCase(),
      );
    if (!npc) continue;
    if (typeof raw.name === "string" && raw.name.trim()) {
      npc.name = raw.name.trim().slice(0, 80);
    }
    if (typeof raw.role === "string") npc.role = raw.role.slice(0, 80);
    if (typeof raw.note === "string") npc.note = raw.note.slice(0, 300);
    if (typeof raw.attitude === "string") npc.attitude = raw.attitude.slice(0, 40);
    if (typeof raw.locationId === "string") npc.locationId = cleanText(raw.locationId, 80);
    if (typeof raw.mapId === "string") npc.mapId = cleanText(raw.mapId, 80);
  }
}

function applyEncounter(
  state: SaveProgress,
  encounter: DirectorDelta["encounter"],
): void {
  if (encounter === undefined) return;
  if (encounter === null || encounter.action === "clear") {
    state.activeEncounter = null;
    return;
  }
  const validOutcomes = ["pending", "resolved", "avoided", "camped"] as const;
  const actionOutcome =
    encounter.action === "resolve"
      ? "resolved"
      : encounter.action === "avoid"
        ? "avoided"
        : encounter.action === "camp"
          ? "camped"
          : undefined;
  const requestedOutcome = validOutcomes.includes(
    encounter.outcome as (typeof validOutcomes)[number],
  )
    ? (encounter.outcome as (typeof validOutcomes)[number])
    : actionOutcome;

  if (state.activeEncounter && (!encounter.id || encounter.id === state.activeEncounter.id)) {
    const cur = state.activeEncounter;
    state.activeEncounter = {
      ...cur,
      title:
        typeof encounter.title === "string" && encounter.title.trim()
          ? cleanText(encounter.title, 100, cur.title)
          : cur.title,
      participants: Array.isArray(encounter.participants)
        ? encounter.participants.slice(0, 8).map((p) => cleanText(p, 60)).filter(Boolean)
        : cur.participants,
      locationId:
        typeof encounter.locationId === "string" && encounter.locationId.trim()
          ? cleanText(encounter.locationId, 80, cur.locationId)
          : cur.locationId,
      stakes:
        typeof encounter.stakes === "string" && encounter.stakes.trim()
          ? cleanText(encounter.stakes, 240, cur.stakes)
          : cur.stakes,
      initialState:
        typeof encounter.initialState === "string" && encounter.initialState.trim()
          ? cleanText(encounter.initialState, 240, cur.initialState)
          : cur.initialState,
      outcome: requestedOutcome || cur.outcome,
      notes:
        typeof encounter.notes === "string"
          ? cleanText(encounter.notes, 400)
          : cur.notes,
    };
    return;
  }

  const title = cleanText(encounter.title, 100);
  if (!title) return;
  const participants = Array.isArray(encounter.participants)
    ? encounter.participants.slice(0, 8).map((p) => cleanText(p, 60)).filter(Boolean)
    : [state.protagonist.name];
  state.activeEncounter = {
    id: encounter.id ? cleanText(encounter.id, 80) : regenerateId("enc"),
    title,
    participants: participants.length > 0 ? participants : [state.protagonist.name],
    locationId: cleanText(encounter.locationId, 80, state.currentNodeId),
    stakes: cleanText(encounter.stakes, 240, "Navigate the confrontation safely."),
    initialState: cleanText(
      encounter.initialState,
      240,
      `Active encounter in ${state.location}.`,
    ),
    outcome: requestedOutcome || "pending",
    notes: encounter.notes ? cleanText(encounter.notes, 400) : undefined,
  };
}

function applyFlags(state: SaveProgress, flags: DirectorDelta["flags"]): void {
  if (!flags || typeof flags !== "object") return;
  for (const [key, value] of Object.entries(flags)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      state.flags[String(key).slice(0, 60)] =
        typeof value === "string" ? value.slice(0, 200) : value;
    }
  }
}

function applyMapDelta(
  state: SaveProgress,
  mapDelta: NonNullable<DirectorDelta["map"]>,
  world?: WorldDefinition,
): WorldDefinition | null {
  if (Array.isArray(mapDelta.revealNodes)) {
    for (const id of mapDelta.revealNodes) {
      const cleanId = cleanText(id, 80);
      if (cleanId && !state.discoveredIds.includes(cleanId)) {
        state.discoveredIds.push(cleanId);
      }
    }
  }
  if (Array.isArray(mapDelta.unlockNodes)) {
    for (const id of mapDelta.unlockNodes) {
      const cleanId = cleanText(id, 80);
      if (cleanId && !state.unlockedIds.includes(cleanId)) {
        state.unlockedIds.push(cleanId);
      }
    }
  }
  if (Array.isArray(mapDelta.moveNpc)) {
    for (const mv of mapDelta.moveNpc) {
      const npc = state.npcs.find((n) => n.id === mv.id);
      if (npc) {
        if (mv.locationId) npc.locationId = cleanText(mv.locationId, 80);
        if (mv.mapId) npc.mapId = cleanText(mv.mapId, 80);
      }
    }
  }

  if (!world) return null;
  let mutated = false;
  const nextWorld = clone(world);

  if (Array.isArray(mapDelta.addNodes)) {
    for (const rawNode of mapDelta.addNodes) {
      const name = cleanText(rawNode.name, 80);
      if (!name) continue;
      const id = rawNode.id ? slugify(rawNode.id) : slugify(name);
      if (nextWorld.atlasNodes.some((n) => n.id === id)) continue;

      // Auto-place cleanly around anchor if coordinates are omitted
      const anchor =
        nextWorld.atlasNodes.find((n) => n.id === rawNode.connectFromId) ||
        nextWorld.atlasNodes.find((n) => n.id === state.currentNodeId) ||
        nextWorld.atlasNodes[0];
      const angle = (nextWorld.atlasNodes.length * 1.35) % (Math.PI * 2);
      const x =
        typeof rawNode.x === "number" && Number.isFinite(rawNode.x)
          ? Math.max(60, Math.min(940, rawNode.x))
          : Math.max(80, Math.min(920, Math.round((anchor?.x || 500) + Math.cos(angle) * 180)));
      const y =
        typeof rawNode.y === "number" && Number.isFinite(rawNode.y)
          ? Math.max(60, Math.min(580, rawNode.y))
          : Math.max(80, Math.min(560, Math.round((anchor?.y || 320) + Math.sin(angle) * 140)));

      nextWorld.atlasNodes.push({
        id,
        name,
        kind: rawNode.kind || "landmark",
        parentId: null,
        mapId: null,
        x,
        y,
        visibility: rawNode.visibility || "discovered",
        summary: cleanText(rawNode.summary, 300),
        services: [],
        loreIds: [],
      });
      if ((rawNode.visibility || "discovered") === "discovered") {
        if (!state.discoveredIds.includes(id)) state.discoveredIds.push(id);
      }
      mutated = true;
    }
  }

  if (Array.isArray(mapDelta.addRoutes)) {
    for (const rawRoute of mapDelta.addRoutes) {
      if (!rawRoute.fromId || !rawRoute.toId) continue;
      const fromNode = nextWorld.atlasNodes.find((n) => n.id === rawRoute.fromId);
      const toNode = nextWorld.atlasNodes.find((n) => n.id === rawRoute.toId);
      if (!fromNode || !toNode) continue;
      const routeId = slugify(`${fromNode.id}-${toNode.id}`);
      if (nextWorld.routes.some((r) => r.id === routeId)) continue;
      nextWorld.routes.push({
        id: routeId,
        name: cleanText(rawRoute.name, 80, `${fromNode.name} — ${toNode.name}`),
        fromId: fromNode.id,
        toId: toNode.id,
        biome: rawRoute.biome || "coastal-marsh",
        length: 4,
        seed: Math.abs(nextWorld.seed + nextWorld.routes.length * 97),
        danger: "low",
        weatherExposure: "open country",
        landmarks: [],
        mapPlanId: `${routeId}-map`,
        eventTable: [],
      });
      mutated = true;
    }
  }

  if (!mutated) return null;
  return bumpWorldVersion(nextWorld);
}

// ---------------------------------------------------------------------------
// Prompt-facing summary (compact map, routes, POIs, journey, scene-relevant lore)

export function stateSummary(
  state: SaveProgress,
  world?: WorldDefinition,
): string {
  const inv = state.inventory.length
    ? state.inventory
        .map((i) => {
          const equipped = SLOTS.some((slot) => state.equipment[slot] === i.id);
          return `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}${equipped ? " (equipped)" : ""}${i.note ? ` — ${i.note}` : ""}`;
        })
        .join("; ")
    : "empty";
  const quests = state.quests.length
    ? state.quests
        .map(
          (q) =>
            `[${q.status}] ${q.title}${q.targetNodeId ? ` (@${q.targetNodeId})` : ""}${q.detail ? ` — ${q.detail}` : ""}`,
        )
        .join("; ")
    : "none";
  const presentNpcs = state.npcs.filter(
    (n) =>
      !n.mapId ||
      n.mapId === state.currentMapId ||
      n.locationId === state.currentNodeId,
  );
  const npcs = presentNpcs.length
    ? presentNpcs
        .map(
          (n) =>
            `${n.name}${n.role ? ` (${n.role})` : ""}${n.attitude ? ` — ${n.attitude}` : ""}${n.note ? `. ${n.note}` : ""}`,
        )
        .join("; ")
    : "none";
  const attrs = ATTRS.map(
    (a) =>
      `${ATTR_LABELS[a]} ${state.attributes[a]} (${mod(state.attributes[a]) >= 0 ? "+" : ""}${mod(state.attributes[a])})`,
  ).join(", ");
  const skills = state.skills.length
    ? state.skills
        .map((s) => `${s.name} +${s.rank} (${String(s.attr).toUpperCase()})`)
        .join(", ")
    : "none";
  const equipment = SLOTS.map((slot) => {
    const item = state.inventory.find((i) => i.id === state.equipment[slot]);
    return `${SLOT_LABELS[slot]}: ${item ? item.name : "empty"}`;
  }).join("; ");
  const flags = Object.entries(state.flags || {})
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");

  const lines = [
    `WORLD: ${state.worldMeta.title} — ${state.worldMeta.place}. ${state.worldMeta.premise}`,
    `TONE: ${state.worldMeta.tone}`,
    `LOCATION: ${state.location} (map=${state.currentMapId}, node=${state.currentNodeId}, coords=${state.playerPos.x},${state.playerPos.y})`,
    `TIME: ${clockLabel(state)}`,
    `WEATHER: ${state.weather}`,
    `PROTAGONIST: ${state.protagonist.name} (${state.protagonist.pronouns}), level ${state.protagonist.level}, ${state.health.current}/${state.health.max} HP. ${state.protagonist.description}`,
    `PAPER DOLL: role=${state.protagonist.paperDoll.role}, baseBody=${state.protagonist.paperDoll.baseBody}, ${EQUIPMENT_LAYERS.map(
      (layer) => `${layer}=${state.protagonist.paperDoll.items[layer] || "none"}`,
    ).join(", ")}. Item IDs resolve through the character registry; never invent coordinates.`,
    `ATTRIBUTES: ${attrs}`,
    `SKILLS: ${skills}`,
    `EQUIPMENT: ${equipment}`,
    `INVENTORY: ${inv}`,
    `QUESTS: ${quests}`,
    `NPCS PRESENT: ${npcs}`,
  ];

  if (world) {
    const currentMap = world.mapPlans[state.currentMapId];
    const activeNodeId = currentMap?.atlasNodeId || state.currentNodeId;
    const adjacentRoutes = world.routes
      .filter(
        (r) => r.fromId === activeNodeId || r.toId === activeNodeId,
      )
      .map((r) => {
        const destId = r.fromId === activeNodeId ? r.toId : r.fromId;
        const dest = world.atlasNodes.find((n) => n.id === destId);
        return `${r.name} -> ${dest?.name || destId} (${r.biome}, ${r.danger} danger)`;
      });
    const knownPois = (currentMap?.pois || []).map((p) => p.name);
    const relevantLore = world.lore
      .filter((l) => l.linkedNodeIds.includes(activeNodeId))
      .slice(0, 4)
      .map(
        (l) =>
          `${l.title}: ${l.publicText}${l.directorSecret ? ` [Director secret: ${l.directorSecret}]` : ""}`,
      );

    const worldGraph = world.atlasNodes.map((node) => {
      const reveal = state.atlasReveals?.[node.id]?.level || (node.visibility === "rumored" ? "rumored" : node.visibility === "hidden" || node.visibility === "director-only" ? "hidden" : "charted");
      const label = reveal === "rumored" ? "???" : node.labelOverride || node.name;
      return `${node.id}=${label}[${reveal}; ${node.status || "intact"}; ${node.hydrated ? `hydrated@v${node.mapVersion || 0}` : "unhydrated"}]`;
    });
    lines.push(
      `WORLD PACE: ${world.worldPace || "standard"}, ${world.stepsPerHour || 6} steps/hour, max ${world.maxMajorEventsPerWeek ?? 2} major events/week`,
      `WORLD GRAPH: ${worldGraph.join("; ") || "none"}`,
      `ADJACENT ROUTES: ${adjacentRoutes.length ? adjacentRoutes.join("; ") : "none"}`,
    );
    lines.push(
      `NEARBY POIS: ${knownPois.length ? knownPois.join(", ") : "none"}`,
    );
    if (state.journey) {
      lines.push(
        `JOURNEY: route=${state.journey.routeId}, progress=${state.journey.progress}/${state.journey.length}, mode=${state.journey.mode}${state.journey.pocketMapKey ? `, pocket=${state.journey.pocketMapKey}` : ""}`,
      );
    }
    if (relevantLore.length) {
      lines.push(`SCENE LORE:\n${relevantLore.map((x) => `- ${x}`).join("\n")}`);
    }
  }

  if (state.activeEncounter) {
    const enc = state.activeEncounter;
    lines.push(
      `ACTIVE ENCOUNTER: ${enc.title} [${enc.outcome}] at ${enc.locationId} — participants: ${enc.participants.join(", ") || state.protagonist.name}; stakes: ${enc.stakes}; initial: ${enc.initialState}${enc.notes ? `; notes: ${enc.notes}` : ""}`,
    );
  }

  lines.push(`FLAGS: ${flags || "none"}`);
  lines.push(`RECAP: ${state.recap}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Helpers

export function findItem(state: SaveProgress, key: unknown) {
  if (key === null || key === undefined) return null;
  const needle = String(key).trim().toLowerCase();
  if (!needle) return null;
  return (
    state.inventory.find((i) => i.id.toLowerCase() === needle) ||
    state.inventory.find((i) => i.name.toLowerCase() === needle) ||
    null
  );
}

function uniqueId(collection: Array<{ id: string }>, base: string): string {
  const used = new Set(collection.map((x) => x.id));
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

export function equipItemToSlot(
  state: SaveProgress,
  itemId: string,
  nextSlot: EquipSlot | null,
): SaveProgress {
  const s = clone(state);
  const item = s.inventory.find((i) => i.id === itemId);
  if (!item) return s;

  // Clear any slot currently holding this item if slot changed or unequipping
  for (const slot of SLOTS) {
    if (s.equipment[slot] === item.id && slot !== nextSlot) {
      s.equipment[slot] = null;
    }
  }
  item.slot = nextSlot;
  if (nextSlot) {
    s.equipment[nextSlot] = item.id;
  }
  return s;
}
