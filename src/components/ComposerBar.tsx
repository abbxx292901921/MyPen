import React, { useRef } from "react";
import { ArrowUp, RotateCcw, Square, Swords } from "lucide-react";
import type { AppSettings, PendingCheckState } from "../engine/types";

interface ComposerBarProps {
  protagonistName: string;
  composerText: string;
  busy: boolean;
  canUndo: boolean;
  pendingCheck: PendingCheckState | null;
  settings: AppSettings;
  onChangeText: (value: string) => void;
  onSubmitTurn: (rawInput: string) => Promise<void>;
  onStop: () => void;
  onUndoLastTurn: () => Promise<void>;
  onStartTacticalSkirmish: () => Promise<void>;
}

export const ComposerBar: React.FC<ComposerBarProps> = ({
  protagonistName,
  composerText,
  busy,
  canUndo,
  pendingCheck,
  settings,
  onChangeText,
  onSubmitTurn,
  onStop,
  onUndoLastTurn,
  onStartTacticalSkirmish,
}) => {
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && composerText.trim()) {
          void onSubmitTurn(composerText);
        }
      }}
      className="shrink-0 border-t border-[var(--line-soft)] bg-[var(--bg)] px-3 sm:px-5 py-3"
    >
      <div className="max-w-[720px] mx-auto">
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <label htmlFor="turn-composer" className="sr-only">
              Write your action, dialogue, or OOC note to Aurora
            </label>
            <textarea
              id="turn-composer"
              ref={composerRef}
              rows={2}
              value={composerText}
              disabled={busy}
              onChange={(e) => onChangeText(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !busy &&
                  composerText.trim()
                ) {
                  e.preventDefault();
                  void onSubmitTurn(composerText);
                }
              }}
              placeholder={`What does ${protagonistName} do? (Prefix with OOC: to ask Aurora directly)`}
              className="w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] disabled:opacity-60"
            />
          </div>

          {busy ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--rose)] text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!composerText.trim()}
              aria-label="Send turn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--brass)] text-[#1a1208] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <ArrowUp className="w-4 h-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          )}
        </div>

        {/* Secondary Composer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[11px] text-[var(--ink-faint)]">
          <div className="flex flex-wrap items-center gap-3">
            {canUndo && !busy && (
              <button
                type="button"
                onClick={() => void onUndoLastTurn()}
                className="inline-flex items-center gap-1 hover:text-[var(--ink)]"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Undo turn</span>
              </button>
            )}
            {settings.toggles.continueButton && !busy && !pendingCheck && (
              <button
                type="button"
                onClick={() => void onSubmitTurn("")}
                className="hover:text-[var(--brass)]"
              >
                Continue scene →
              </button>
            )}
            {settings.toggles.tacticalEncounter && !busy && (
              <button
                type="button"
                onClick={() => void onStartTacticalSkirmish()}
                className="inline-flex items-center gap-1 text-[var(--brass)] hover:underline"
              >
                <Swords className="w-3 h-3" aria-hidden="true" />
                <span>Tactical Skirmish</span>
              </button>
            )}
          </div>
          <span className="hidden sm:inline">
            Enter to send · Shift+Enter newline
          </span>
        </div>
      </div>
    </form>
  );
};
