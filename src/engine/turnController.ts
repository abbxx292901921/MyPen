import type { PendingCheckState, SaveProgress, TranscriptMessage } from "./types";

// Monotonically increasing turn-generation / session token.
// Guarantees a stopped, restarted, imported, or superseded async turn
// can NEVER commit stale messages or state into the active save.
export class TurnTokenManager {
  private generation = 0;

  next(): number {
    this.generation += 1;
    return this.generation;
  }

  invalidate(): number {
    this.generation += 1;
    return this.generation;
  }

  isCurrent(token: number): boolean {
    return token === this.generation;
  }

  current(): number {
    return this.generation;
  }
}

// Recovers an unresolved check continuation after a failed request, Stop, or reload.
// If the transcript ends with a resolved check card (msg.role === 'check' && msg.result)
// that has no subsequent narrator resolution message, return it so the UI/turn loop
// can resume or display the pending continuation without dropping the check result.
export function findPendingCheckForRecovery(
  state: SaveProgress,
  messages: TranscriptMessage[],
): PendingCheckState | null {
  if (state.pendingCheck) {
    return state.pendingCheck;
  }

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "narrator") {
      // Already resolved by a subsequent narrator passage
      return null;
    }
    if (m.role === "check" && m.check && m.result) {
      return {
        checkMessageId: m.id,
        check: m.check,
        result: m.result,
      };
    }
    if (m.role === "user") {
      return null;
    }
  }
  return null;
}
