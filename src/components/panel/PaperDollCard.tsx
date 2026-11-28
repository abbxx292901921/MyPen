import React, { useEffect, useRef, useState } from "react";
import { Dices, Shirt } from "lucide-react";

import {
  EQUIPMENT_LAYERS,
  STAT_KEYS,
  computeStats,
  generateSelection,
  normalizeSelection,
} from "../../engine/paperDoll";
import type { PaperDollRegistry, PaperDollSelection } from "../../engine/paperDoll";
import {
  CHARACTER_REGISTRY_URL,
  characterSheetUrl,
  loadCharacterRegistry,
  loadImage,
  paintPaperDoll,
} from "../../engine/paperDollRender";

const LAYER_LABELS: Record<string, string> = {
  pants: "Pants",
  armor: "Armor / clothes",
  head: "Hair / helmet / hat",
  weapon: "Weapon",
  shield: "Shield",
};

const LAYER_STEP: Record<string, string> = {
  pants: "2",
  armor: "3",
  head: "4",
  weapon: "5",
  shield: "6",
};

interface PaperDollCardProps {
  selection: PaperDollSelection;
  onCommit: (selection: PaperDollSelection) => void;
  busy: boolean;
}

export const PaperDollCard: React.FC<PaperDollCardProps> = ({
  selection,
  onCommit,
  busy,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [registry, setRegistry] = useState<PaperDollRegistry | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [dawnlikeImage, setDawnlikeImage] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PaperDollSelection>(selection);

  // The registry and sheet load once and are shared through module-level caches.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadCharacterRegistry(CHARACTER_REGISTRY_URL),
      loadCharacterRegistry(CHARACTER_REGISTRY_URL).then((r) =>
        loadImage(characterSheetUrl(r, CHARACTER_REGISTRY_URL)),
      ),
      loadImage("./assets/dawnlike/Dawnlike.png"),
    ])
      .then(([r, img, dawnlike]) => {
        if (cancelled) return;
        setRegistry(r);
        setImage(img);
        setDawnlikeImage(dawnlike);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Character assets unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const live = editing ? draft : selection;
  const normalized = registry ? normalizeSelection(registry, live) : live;
  const stats = registry ? computeStats(registry, normalized) : null;

  useEffect(() => {
    if (!canvasRef.current || !registry || !image) return;
    paintPaperDoll(canvasRef.current, live, image, registry, 6, dawnlikeImage || undefined);
  }, [live, registry, image, dawnlikeImage]);

  const setLayer = (layer: string, value: string) => {
    setDraft((prev) => ({
      ...prev,
      items: { ...prev.items, [layer]: value || null },
    }));
  };

  const randomize = () => {
    if (!registry) return;
    setDraft(generateSelection(registry, draft.role));
  };

  const onRoleChange = (role: string) => {
    if (!registry) return;
    setDraft(generateSelection(registry, role));
  };

  const commit = () => {
    onCommit(registry ? normalizeSelection(registry, draft) : draft);
    setEditing(false);
  };

  if (error) {
    return (
      <section
        aria-label="Paper doll"
        className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
      >
        <p className="text-[11px] text-[var(--ink-faint)]">{error}</p>
      </section>
    );
  }

  if (!editing) {
    return (
      <section
        aria-label="Paper doll"
        className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
      >
        <div className="flex items-center gap-3">
          <canvas
            ref={canvasRef}
            width={96}
            height={96}
            aria-label={`${normalized.baseBody} sprite`}
            className="w-16 h-16 rounded-lg border border-[var(--line)] shrink-0"
            style={{ imageRendering: "pixelated" }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wider text-[var(--brass)]">
              Paper doll
            </div>
            <div className="text-xs text-[var(--ink)] truncate capitalize">
              {normalized.role.replace(/_/g, " ")}
            </div>
            {stats && (
              <div className="text-[10px] text-[var(--ink-faint)] mt-0.5 font-mono">
                {STAT_KEYS.map((key) => `${key.slice(0, 3).toUpperCase()} ${stats[key]}`).join(" ")}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={busy || !registry}
            onClick={() => {
              setDraft(selection);
              setEditing(true);
            }}
            aria-label="Customise paper doll"
            className="p-1.5 rounded border border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50 shrink-0"
          >
            <Shirt className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Paper doll customiser"
      className="rounded-xl border border-[var(--brass)]/35 bg-[var(--bg-2)] p-3 space-y-2.5"
    >
      <div className="flex items-start gap-3">
        <canvas
          ref={canvasRef}
          width={96}
          height={96}
          aria-label="Sprite preview"
          className="w-20 h-20 rounded-lg border border-[var(--line)] shrink-0"
          style={{ imageRendering: "pixelated" }}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <label className="block">
            <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">Role</span>
            <select
              value={draft.role}
              disabled={!registry}
              onChange={(e) => onRoleChange(e.target.value)}
              className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
            >
              {registry &&
                Object.entries(registry.roles).map(([id, role]) => (
                  <option key={id} value={id}>
                    {role.label}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!registry}
            onClick={randomize}
            className="inline-flex items-center gap-1 text-[10px] text-[var(--brass)] hover:underline disabled:opacity-50"
          >
            <Dices className="w-3 h-3" aria-hidden="true" />
            Randomize weighted role
          </button>
        </div>
      </div>

      {stats && (
        <div className="text-[10px] text-[var(--teal)] font-mono">
          {STAT_KEYS.map((key) => `${key.slice(0, 3).toUpperCase()} ${stats[key] >= 0 ? "+" : ""}${stats[key]}`).join("  ")}
        </div>
      )}

      <label className="block">
        <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">
          1 · Base body
        </span>
        <select
          value={draft.baseBody}
          disabled={!registry}
          onChange={(e) => setDraft((prev) => ({ ...prev, baseBody: e.target.value }))}
          className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
        >
          {registry?.baseBodies.map((body) => (
            <option key={body.id} value={body.id}>
              {body.name}
            </option>
          ))}
        </select>
      </label>

      {EQUIPMENT_LAYERS.map((layer) => (
        <label key={layer} className="block">
          <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">
            {LAYER_STEP[layer]} · {LAYER_LABELS[layer]}
          </span>
          <select
            value={draft.items[layer] || ""}
            disabled={!registry}
            onChange={(e) => setLayer(layer, e.target.value)}
            className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
          >
            <option value="">None</option>
            {registry?.items
              .filter((item) => item.layer === layer)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
        </label>
      ))}

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={commit}
          disabled={busy || !registry}
          className="flex-1 rounded border border-[var(--brass)] bg-[var(--brass)] px-2 py-1.5 text-[11px] font-semibold text-[#1a1208] disabled:opacity-50"
        >
          Save character
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(selection);
            setEditing(false);
          }}
          className="rounded border border-[var(--line)] px-2 py-1.5 text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)]"
        >
          Cancel
        </button>
      </div>
    </section>
  );
};

interface PaperDollThumbProps {
  selection: PaperDollSelection;
  registry: PaperDollRegistry | null;
  image: HTMLImageElement | null;
  dawnlikeImage?: HTMLImageElement | null;
  scale?: number;
}

/** Read-only thumb used by the debug viewer and any roster list. */
export const PaperDollThumb: React.FC<PaperDollThumbProps> = ({
  selection,
  registry,
  image,
  dawnlikeImage,
  scale = 4,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current || !registry || !image) return;
    paintPaperDoll(ref.current, selection, image, registry, scale, dawnlikeImage || undefined);
  }, [selection, registry, image, dawnlikeImage, scale]);
  return (
    <canvas
      ref={ref}
      width={16 * scale}
      height={16 * scale}
      aria-label="paper doll"
      className="rounded border border-[var(--line)]"
      style={{ imageRendering: "pixelated" }}
    />
  );
};