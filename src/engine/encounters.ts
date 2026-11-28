import { cleanText, regenerateId } from "./security";
import { clone } from "./state";
import type {
  EncounterRecord,
  RouteDefinition,
  RouteEventSpec,
  SaveProgress,
} from "./types";

function inferParticipants(
  state: SaveProgress,
  route: RouteDefinition,
  ev: RouteEventSpec,
): string[] {
  const hero = state.protagonist.name || "Ren";
  const lower = `${ev.title} ${ev.description} ${ev.kind}`.toLowerCase();

  if (ev.kind === "broken-cart" || lower.includes("bram")) {
    return [hero, "Old Bram"];
  }
  if (ev.kind === "trader" || lower.includes("peddler") || lower.includes("hawker")) {
    return [hero, "Tallow & Wax Peddler"];
  }
  if (ev.kind === "pilgrim" || lower.includes("apprentice")) {
    return [hero, "Bell-Tuner's Apprentice"];
  }
  if (
    ev.kind === "danger" ||
    lower.includes("lantern") ||
    lower.includes("watcher")
  ) {
    return [hero, "Lantern Watcher"];
  }
  if (lower.includes("courier") || lower.includes("customs")) {
    return [hero, "Mud-Splashed Courier"];
  }
  if (ev.kind === "animal-sign") {
    return [hero, "Marsh Wildlife"];
  }
  return [hero, route.name];
}

export function isSignificantRouteEvent(ev: RouteEventSpec): boolean {
  return !ev.peaceful || ev.kind === "danger" || ev.kind === "discovery";
}

export function findSignificantFastTravelEvent(
  route: RouteDefinition,
): { event: RouteEventSpec; index: number } | null {
  if (!route.eventTable.length) return null;
  const dangerIdx = route.eventTable.findIndex(
    (e) => !e.peaceful || e.kind === "danger",
  );
  if (dangerIdx >= 0) {
    return { event: route.eventTable[dangerIdx], index: dangerIdx };
  }
  const notableIdx = route.eventTable.findIndex(
    (e) => e.kind === "discovery" || e.kind === "rumor" || e.kind === "broken-cart",
  );
  if (notableIdx >= 0) {
    return { event: route.eventTable[notableIdx], index: notableIdx };
  }
  return null;
}

export function createEncounterFromRouteEvent(
  state: SaveProgress,
  route: RouteDefinition,
  ev: RouteEventSpec,
  progress?: number,
): EncounterRecord {
  const stepText =
    typeof progress === "number" ? ` (step ${progress}/${route.length})` : "";
  return {
    id: regenerateId("enc"),
    title: cleanText(ev.title, 100, `Encounter on ${route.name}`),
    participants: inferParticipants(state, route, ev),
    locationId: route.id,
    stakes: cleanText(ev.stakes, 240, "Navigate the road event safely."),
    initialState: cleanText(
      ev.description,
      240,
      `Road encounter along ${route.name}.`,
    ),
    outcome: "pending",
    notes: `${ev.kind} on ${route.name}${stepText}`,
  };
}

export function resolveNarrativeEncounter(
  state: SaveProgress,
  outcome: Exclude<EncounterRecord["outcome"], "pending">,
  note?: string,
): SaveProgress {
  if (!state.activeEncounter) return state;
  const s = clone(state);
  const enc = s.activeEncounter!;
  const cleanNote =
    cleanText(note, 400) ||
    (outcome === "resolved"
      ? `Resolved "${enc.title}" on the scene.`
      : outcome === "avoided"
        ? `Bypassed "${enc.title}" without escalating.`
        : `Made camp and waited out "${enc.title}".`);
  s.activeEncounter = {
    ...enc,
    outcome,
    notes: cleanNote,
    tactical: undefined,
  };
  if (outcome === "camped") {
    s.health.current = Math.min(s.health.max, s.health.current + 1);
  }
  s.updatedAt = Date.now();
  return s;
}

export function dismissConcludedEncounter(state: SaveProgress): SaveProgress {
  if (!state.activeEncounter) return state;
  const s = clone(state);
  s.activeEncounter = null;
  s.updatedAt = Date.now();
  return s;
}
