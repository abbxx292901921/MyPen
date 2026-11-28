import React from "react";
import { Check, Compass, ShieldAlert, Sparkles, Swords, Tent, Wind, X } from "lucide-react";
import type { EncounterRecord } from "../engine/types";

interface NarrativeEncounterCardProps {
  encounter: EncounterRecord | null | undefined;
  locationLabel?: string;
  tacticalEnabled: boolean;
  busy: boolean;
  onResolve: (outcome: "resolved" | "avoided" | "camped") => void;
  onAskAurora: (topic: string) => void;
  onOpenTactical?: () => void;
  onDismiss: () => void;
}

export const NarrativeEncounterCard: React.FC<NarrativeEncounterCardProps> = ({
  encounter,
  locationLabel,
  tacticalEnabled,
  busy,
  onResolve,
  onAskAurora,
  onOpenTactical,
  onDismiss,
}) => {
  if (!encounter || encounter.tactical) return null;

  const isPending = encounter.outcome === "pending";

  return (
    <section
      aria-label="Active encounter"
      data-testid="narrative-encounter-card"
      className="mx-3 sm:mx-5 mt-2 rounded-xl border border-[var(--brass)]/50 bg-[var(--panel)] p-3 text-xs shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <ShieldAlert
              className={`w-3.5 h-3.5 shrink-0 ${
                isPending ? "text-[var(--brass)]" : "text-[var(--teal)]"
              }`}
              aria-hidden="true"
            />
            <h3 className="font-literary text-sm text-[var(--ink)] truncate">
              {encounter.title}
            </h3>
            <span className="text-[10px] uppercase tracking-wider text-[var(--brass)] font-mono-tab">
              · {encounter.outcome}
            </span>
          </div>
          <div className="text-[11px] text-[var(--ink-faint)] mt-0.5 flex flex-wrap gap-x-2">
            <span>
              <Compass className="w-3 h-3 inline mr-0.5" aria-hidden="true" />
              {locationLabel || encounter.locationId}
            </span>
            {encounter.participants.length > 0 && (
              <span>· {encounter.participants.join(", ")}</span>
            )}
          </div>
        </div>

        {!isPending && (
          <button
            type="button"
            disabled={busy}
            onClick={onDismiss}
            aria-label="Dismiss concluded encounter"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>Dismiss</span>
          </button>
        )}
      </div>

      {encounter.stakes && (
        <p className="text-[11px] text-[var(--brass)] mt-1.5">
          Stakes: {encounter.stakes}
        </p>
      )}
      {encounter.initialState && (
        <p className="text-[11px] text-[var(--ink-dim)] mt-1 leading-relaxed">
          {encounter.initialState}
        </p>
      )}
      {encounter.notes && (
        <p className="text-[11px] text-[var(--ink-faint)] mt-1">
          {encounter.notes}
        </p>
      )}

      {isPending && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onResolve("resolved")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--brass)] text-[#1a1208] font-semibold text-[11px] disabled:opacity-50"
          >
            <Check className="w-3 h-3" aria-hidden="true" />
            <span>Resolve</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onResolve("avoided")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink)] hover:border-[var(--teal)] text-[11px] disabled:opacity-50"
          >
            <Wind className="w-3 h-3" aria-hidden="true" />
            <span>Avoid</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onResolve("camped")}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)] text-[11px] disabled:opacity-50"
          >
            <Tent className="w-3 h-3" aria-hidden="true" />
            <span>Make Camp</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onAskAurora(
                `How can I handle the active encounter "${encounter.title}" (${encounter.stakes})?`,
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line)] text-[var(--teal)] hover:border-[var(--teal)] text-[11px] disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>Ask Aurora</span>
          </button>
          {tacticalEnabled && onOpenTactical && (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenTactical}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)] text-[11px] disabled:opacity-50"
            >
              <Swords className="w-3 h-3" aria-hidden="true" />
              <span>Tactical Grid</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
};
