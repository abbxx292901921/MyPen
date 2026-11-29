import React, { useEffect } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  DoorOpen,
  MessageSquare,
  Shield,
  Swords,
  X,
} from "lucide-react";
import { manhattanDist, type TacticalAction } from "../engine/tactical";
import type { EncounterRecord, SaveProgress } from "../engine/types";
import { KenneyPaperDollCanvas } from "./KenneyPaperDollCanvas";

interface TacticalEncounterModalProps {
  encounter: EncounterRecord | null;
  state: SaveProgress;
  onMove: (dx: number, dy: number) => void;
  onAction: (action: TacticalAction) => void;
  onCloseToNarrative: () => void;
}

export const TacticalEncounterModal: React.FC<TacticalEncounterModalProps> = ({
  encounter,
  state,
  onMove,
  onAction,
  onCloseToNarrative,
}) => {
  const tac = encounter?.tactical;
  const isOpen = Boolean(encounter && tac);

  useEffect(() => {
    if (!isOpen || !encounter || encounter.outcome !== "pending") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === "ArrowUp" || e.key === "w") {
        e.preventDefault();
        onMove(0, -1);
      } else if (e.key === "ArrowDown" || e.key === "s") {
        e.preventDefault();
        onMove(0, 1);
      } else if (e.key === "ArrowLeft" || e.key === "a") {
        e.preventDefault();
        onMove(-1, 0);
      } else if (e.key === "ArrowRight" || e.key === "d") {
        e.preventDefault();
        onMove(1, 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, encounter, onMove]);

  if (!isOpen || !encounter || !tac) return null;

  const isPending = encounter.outcome === "pending";
  const dist = manhattanDist(tac.playerPos, tac.enemyPos);
  const playerHpPct = Math.round(
    (state.health.current / Math.max(1, state.health.max)) * 100,
  );
  const enemyHpPct = Math.round(
    (tac.enemyHp / Math.max(1, tac.enemyMaxHp)) * 100,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Tactical encounter grid"
      data-testid="tactical-encounter-modal"
    >
      <div className="w-full max-w-[680px] max-h-[92vh] rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)] bg-[var(--bg-2)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Swords className="w-4 h-4 text-[var(--brass)] shrink-0" aria-hidden="true" />
              <h2 className="font-literary text-base sm:text-lg text-[var(--ink)] truncate">
                {encounter.title}
              </h2>
            </div>
            <p className="text-[11px] text-[var(--ink-dim)] truncate mt-0.5">
              Round {tac.round} · {encounter.stakes}
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseToNarrative}
            aria-label="Abandon tactical view and return to narrative"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:text-[var(--ink)] hover:border-[var(--brass)] shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Return to Narrative</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto mypen-scroll p-4 space-y-4">
          {/* Combatant Status Cards (Pokémon-inspired HP plates) */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded border border-[var(--line)] bg-[#141922] grid place-items-center shrink-0">
                    <KenneyPaperDollCanvas
                      paperDoll={state.protagonist.paperDoll}
                      size={24}
                      label={`${state.protagonist.name} sprite`}
                    />
                  </div>
                  <span className="text-xs font-semibold text-[var(--ink)] truncate">
                    {state.protagonist.name}
                  </span>
                </div>
                <span className="text-[11px] font-mono-tab text-[var(--brass)] shrink-0">
                  {state.health.current}/{state.health.max} HP · {tac.playerStance}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg)] mt-2 overflow-hidden border border-[var(--line-soft)]">
                <div
                  className="h-full bg-[var(--teal)] transition-all"
                  style={{ width: `${Math.max(0, Math.min(100, playerHpPct))}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  {tac.enemyName}{" "}
                  <span className="text-[var(--ink-faint)] font-normal">
                    ({tac.enemyRole})
                  </span>
                </span>
                <span className="text-[11px] font-mono-tab text-[var(--rose)]">
                  {tac.enemyHp}/{tac.enemyMaxHp} Resolve
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg)] mt-2 overflow-hidden border border-[var(--line-soft)]">
                <div
                  className="h-full bg-[var(--rose)] transition-all"
                  style={{ width: `${Math.max(0, Math.min(100, enemyHpPct))}%` }}
                />
              </div>
            </div>
          </div>

          {/* 7x5 Tactical Grid + Movement Pad */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start justify-between gap-4 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] p-3.5">
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${tac.width}, minmax(0, 1fr))` }}
              role="grid"
              aria-label="Tactical encounter grid"
            >
              {tac.tiles.map((row, y) =>
                row.map((kind, x) => {
                  const isPlayer = tac.playerPos.x === x && tac.playerPos.y === y;
                  const isEnemy = tac.enemyPos.x === x && tac.enemyPos.y === y;
                  const dx = x - tac.playerPos.x;
                  const dy = y - tac.playerPos.y;
                  const isStepAdjacent =
                    isPending && Math.abs(dx) + Math.abs(dy) === 1 && kind !== "hazard" && !isEnemy;

                  let tileCls = "border-[var(--line-soft)] bg-[var(--panel)] text-[var(--ink-faint)]";
                  if (kind === "cover") {
                    tileCls = "border-[var(--brass)]/40 bg-[var(--bg-2)] text-[var(--brass)]";
                  } else if (kind === "hazard") {
                    tileCls = "border-[var(--rose)]/45 bg-[var(--rose)]/10 text-[var(--rose)]";
                  } else if (kind === "exit") {
                    tileCls = "border-[var(--teal)]/60 bg-[var(--teal)]/15 text-[var(--teal)]";
                  }

                  if (isPlayer) {
                    tileCls = "border-[var(--teal)] bg-[var(--teal)]/25 text-[var(--ink)] font-bold ring-1 ring-[var(--teal)]";
                  } else if (isEnemy) {
                    tileCls = "border-[var(--rose)] bg-[var(--rose)]/25 text-[var(--ink)] font-bold ring-1 ring-[var(--rose)]";
                  } else if (isStepAdjacent) {
                    tileCls += " hover:border-[var(--brass)] cursor-pointer";
                  }

                  const symbol = isPlayer
                    ? state.protagonist.name.slice(0, 1).toUpperCase()
                    : isEnemy
                      ? tac.enemyName.slice(0, 1).toUpperCase()
                      : kind === "cover"
                        ? "⛨"
                        : kind === "hazard"
                          ? "≈"
                          : kind === "exit"
                            ? "⇢"
                            : "·";

                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      disabled={!isStepAdjacent}
                      onClick={() => isStepAdjacent && onMove(dx, dy)}
                      aria-label={`Grid (${x}, ${y}) ${kind}${isPlayer ? `, ${state.protagonist.name}` : ""}${isEnemy ? `, ${tac.enemyName}` : ""}`}
                      className={`w-10 h-10 sm:w-11 sm:h-11 rounded-md border text-xs font-mono-tab flex items-center justify-center transition-colors ${tileCls}`}
                    >
                      {symbol}
                    </button>
                  );
                }),
              )}
            </div>

            {/* D-pad & Legend */}
            <div className="flex flex-col items-center gap-3 shrink-0">
              <div className="grid grid-cols-3 gap-1" aria-label="Tactical movement controls">
                <span />
                <button
                  type="button"
                  disabled={!isPending}
                  onClick={() => onMove(0, -1)}
                  aria-label="Move north on tactical grid"
                  className="p-2 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-40"
                >
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <span />
                <button
                  type="button"
                  disabled={!isPending}
                  onClick={() => onMove(-1, 0)}
                  aria-label="Move west on tactical grid"
                  className="p-2 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-40"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <div className="w-8 h-8 rounded border border-[var(--line-soft)] bg-[var(--bg-2)] grid place-items-center text-[10px] font-mono-tab text-[var(--ink-faint)]">
                  d:{dist}
                </div>
                <button
                  type="button"
                  disabled={!isPending}
                  onClick={() => onMove(1, 0)}
                  aria-label="Move east on tactical grid"
                  className="p-2 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-40"
                >
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <span />
                <button
                  type="button"
                  disabled={!isPending}
                  onClick={() => onMove(0, 1)}
                  aria-label="Move south on tactical grid"
                  className="p-2 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-40"
                >
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <span />
              </div>

              <div className="text-[10px] text-[var(--ink-faint)] space-y-0.5 text-left">
                <div>⛨ Cover (+2 AC, +2 strike)</div>
                <div>≈ Hazard (impassable)</div>
                <div>⇢ Exit (clean disengage)</div>
              </div>
            </div>
          </div>

          {/* Command Deck or Resolution Banner */}
          {isPending ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Tactical commands">
              <button
                type="button"
                onClick={() => onAction("strike")}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold hover:opacity-95"
              >
                <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Strike (d20)</span>
              </button>
              <button
                type="button"
                onClick={() => onAction("guard")}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--teal)] hover:text-[var(--teal)]"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Guard (+3 AC)</span>
              </button>
              <button
                type="button"
                onClick={() => onAction("parley")}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Parley (CHA)</span>
              </button>
              <button
                type="button"
                onClick={() => onAction("disengage")}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-xs text-[var(--ink-dim)] hover:border-[var(--rose)] hover:text-[var(--rose)]"
              >
                <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Disengage</span>
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--teal)]/50 bg-[var(--teal)]/10 p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--teal)]">
                  Encounter {encounter.outcome}
                </div>
                <p className="text-xs text-[var(--ink)] mt-0.5">
                  {encounter.notes || "The skirmish has concluded."}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseToNarrative}
                className="px-3.5 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
              >
                Return to Narrative
              </button>
            </div>
          )}

          {/* Skirmish Log */}
          <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
            <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] mb-1.5">
              Skirmish Log
            </div>
            <ul className="space-y-1 text-xs text-[var(--ink-dim)] max-h-28 overflow-y-auto mypen-scroll">
              {tac.log.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
