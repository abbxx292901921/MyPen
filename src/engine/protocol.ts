import { normalizeCheckSpec } from "./security";
import type { DirectorDelta, ParsedDirectorReply } from "./types";

const STATE_OPEN = /<state\s*>/i;
const STATE_CLOSED = /<state\s*>([\s\S]*?)<\/state\s*>/i;
const FENCED_JSON = /```(?:json)?\s*([\s\S]*?)```/i;

export function visibleStreamText(raw: string): string {
  const text = String(raw || "");
  const match = text.match(STATE_OPEN);
  return (match && match.index !== undefined ? text.slice(0, match.index) : text).trimEnd();
}

export function parseDirectorReply(raw: string): ParsedDirectorReply {
  const text = String(raw || "").trim();
  if (!text) {
    return {
      prose: "",
      delta: {},
      check: null,
      suggestions: [],
      error: "empty reply",
      warning: "missing_state_block",
    };
  }

  let prose = text;
  let payload: Record<string, unknown> | null = null;
  let error: string | null = null;
  let warning: ParsedDirectorReply["warning"] = null;

  const closed = text.match(STATE_CLOSED);
  if (closed && closed.index !== undefined) {
    prose = text.slice(0, closed.index).trim();
    payload = tryParse(closed[1]);
    if (!payload) {
      error = "state block was not valid JSON";
      warning = "malformed_state_block";
    }
  } else if (STATE_OPEN.test(text)) {
    const open = text.search(STATE_OPEN);
    prose = text.slice(0, open).trim();
    error = "state block was not closed";
    warning = "unclosed_state_block";
  } else {
    const fence = text.match(FENCED_JSON);
    if (fence) {
      const candidate = tryParse(fence[1]);
      if (candidate && looksLikePayload(candidate)) {
        payload = candidate;
        prose = text.replace(fence[0], "").trim();
      }
    } else {
      const direct = tryParse(text);
      if (direct && looksLikePayload(direct)) {
        payload = direct;
        prose = String(direct.prose || direct.narration || "").trim();
      }
    }
    if (!payload) {
      warning = "missing_state_block";
    }
  }

  const delta: DirectorDelta =
    payload &&
    payload.delta &&
    typeof payload.delta === "object" &&
    !Array.isArray(payload.delta)
      ? (payload.delta as DirectorDelta)
      : {};

  return {
    prose:
      prose ||
      (payload ? String(payload.prose || payload.narration || "").trim() : ""),
    delta,
    check: normalizeCheckSpec(payload ? payload.check : null),
    suggestions: normalizeSuggestions(payload ? payload.suggestions : null),
    error,
    warning,
  };
}

export const normalizeCheck = normalizeCheckSpec;

function normalizeSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim().slice(0, 120))
    .slice(0, 3);
}

function looksLikePayload(value: Record<string, unknown>): boolean {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value.delta ||
        value.check ||
        value.prose ||
        value.narration ||
        value.suggestions),
  );
}

function tryParse(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}
