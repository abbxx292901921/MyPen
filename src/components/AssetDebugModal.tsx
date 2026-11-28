import React, { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";

import { fetchJSON } from "../engine/assetStore";
import {
  DEFAULT_PAPER_DOLL,
  EQUIPMENT_LAYERS,
  STAT_KEYS,
  computeStats,
  generateSelection,
  normalizeSelection,
} from "../engine/paperDoll";
import type { PaperDollRegistry, PaperDollSelection } from "../engine/paperDoll";
import {
  CHARACTER_REGISTRY_URL,
  characterSheetUrl,
  loadCharacterRegistry,
  loadImage,
  paintAtlasFrame,
  paintPaperDoll,
} from "../engine/paperDollRender";
import { PaperDollThumb } from "./panel/PaperDollCard";
import { Phase2Preview } from "./Phase2Preview";
import type { SaveProgress, WorldDefinition } from "../engine/types";

interface SheetSpec {
  width: number;
  height: number;
  tileSize: number;
  spacing: number;
  pitch: number;
  columns: number;
  rows: number;
  path: string;
}

interface AssetManifest {
  sheets: Record<string, SheetSpec>;
}

interface MonsterFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface MonsterEntry {
  id: string;
  name: string;
  group: string;
  frame0: MonsterFrame;
  frame1: MonsterFrame | null;
}

interface MonsterIndex {
  count: number;
  monsters: MonsterEntry[];
}

const SHEET_SAMPLES: Array<{ id: string; label: string; cols: number; rows: number; scale: number }> = [
  { id: "kenney-rpg", label: "Kenney RPG", cols: 8, rows: 4, scale: 4 },
  { id: "kenney-characters", label: "Kenney Characters", cols: 9, rows: 4, scale: 4 },
  { id: "kenney-map-grid", label: "Kenney Map Pack", cols: 6, rows: 3, scale: 1 },
];

const MONSTER_SAMPLES = [
  "ghost",
  "goblin",
  "firedrake",
  "lobster",
  "frog",
  "iron_golem",
  "cogdog",
  "skeleton",
  "human_zombie",
  "water_elemental",
  "giant_scorpion",
  "wyvern",
];

const ROLE_IDS = ["knight", "rogue", "tavern_brawler", "wizard", "goblin", "villager"];

/** Sliced comparison sheet: draws real tiles plus (col,row) labels. */
const SheetProbe: React.FC<{ sheet: SheetSpec; image: HTMLImageElement; cols: number; rows: number; scale: number }> =
  ({ sheet, image, cols, rows, scale }) => {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
      const canvas = ref.current;
      if (!canvas) return;
      const cell = sheet.tileSize * scale;
      canvas.width = cols * cell;
      canvas.height = rows * cell;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.font = `${Math.max(7, scale * 2)}px ui-monospace, monospace`;
      ctx.textBaseline = "middle";

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const x = col * cell;
          const y = row * cell;
          ctx.drawImage(
            image,
            col * sheet.pitch,
            row * sheet.pitch,
            sheet.tileSize,
            sheet.tileSize,
            x,
            y,
            cell,
            cell,
          );
          ctx.strokeStyle = "rgba(217,166,92,.65)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
          ctx.fillStyle = "rgba(5,8,12,.78)";
          ctx.fillRect(x + 1, y + cell - 12, cell - 2, 11);
          ctx.fillStyle = "#f4efe5";
          ctx.fillText(`${col},${row}`, x + 3, y + cell - 6);
        }
      }
    }, [sheet, image, cols, rows, scale]);

    return (
      <canvas
        ref={ref}
        className="block w-full h-auto rounded border border-[var(--line)]"
        style={{ imageRendering: "pixelated" }}
      />
    );
  };

/** Two-frame animated monster cell. */
const MonsterCell: React.FC<{ monster: MonsterEntry; image: HTMLImageElement; frame: number }> = ({
  monster,
  image,
  frame,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const frameRect = frame ? monster.frame1 : null;
    paintAtlasFrame(ref.current, image, frameRect || monster.frame0, 4);
  }, [monster, image, frame]);
  return (
    <div className="flex flex-col items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] p-2">
      <canvas
        ref={ref}
        width={64}
        height={64}
        aria-label={monster.name}
        style={{ imageRendering: "pixelated" }}
      />
      <strong className="font-literary text-[11px] text-[var(--ink)] capitalize truncate w-full text-center">
        {monster.name}
      </strong>
      <span className="text-[9px] text-[var(--ink-faint)] font-mono truncate w-full text-center">
        {monster.group}
      </span>
    </div>
  );
};

export const AssetDebugModal: React.FC<{
  onClose: () => void;
  world: WorldDefinition;
  state: SaveProgress;
  onCommitPhase2?: (world: WorldDefinition, state: SaveProgress) => Promise<void>;
}> = ({ onClose, world, state, onCommitPhase2 }) => {
  const [manifest, setManifest] = useState<AssetManifest | null>(null);
  const [registry, setRegistry] = useState<PaperDollRegistry | null>(null);
  const [monsterIndex, setMonsterIndex] = useState<MonsterIndex | null>(null);
  const [images, setImages] = useState<{
    sheets: Record<string, HTMLImageElement>;
    characters: HTMLImageElement | null;
    dawnlike: HTMLImageElement | null;
  }>({ sheets: {}, characters: null, dawnlike: null });
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PaperDollSelection | null>(null);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchJSON<AssetManifest>("./assets/asset_manifest.json"),
      loadCharacterRegistry(CHARACTER_REGISTRY_URL),
      fetchJSON<MonsterIndex>("./assets/dawnlike/monsters_index.json"),
    ])
      .then(async ([m, r, idx]) => {
        if (cancelled) return;
        setManifest(m);
        setRegistry(r);
        setMonsterIndex(idx);
        const entries = Object.entries(m.sheets);
        const imgs = await Promise.all(
          [
            ...entries.map(([, sheet]) => loadImage(sheet.path)),
            loadImage(characterSheetUrl(r, CHARACTER_REGISTRY_URL)),
            loadImage("./assets/dawnlike/Dawnlike.png"),
          ].filter(Boolean),
        );
        if (cancelled) return;
        setImages({
          sheets: Object.fromEntries(entries.map(([id], i) => [id, imgs[i]])),
          characters: imgs[entries.length],
          dawnlike: imgs[entries.length + 1],
        });
        setPicker(generateSelection(r, "knight"));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Asset debug failed to load.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Two-frame animation; stop when the tab hides so the browser is idle.
  useEffect(() => {
    if (!monsterIndex || !images.dawnlike) return;
    const timer = window.setInterval(() => setFrame((f) => (f ? 0 : 1)), 480);
    return () => window.clearInterval(timer);
  }, [monsterIndex, images.dawnlike]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const monsters = React.useMemo(() => {
    if (!monsterIndex) return [];
    return MONSTER_SAMPLES.map((id) => monsterIndex.monsters.find((m) => m.id === id)).filter(
      (m): m is MonsterEntry => Boolean(m),
    );
  }, [monsterIndex]);

  const randomCharacters = registry
    ? ROLE_IDS.map((role) => ({ role, selection: generateSelection(registry, role) }))
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Asset debug"
    >
      <div className="flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-2)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div>
            <div className="text-[9px] uppercase tracking-[0.15em] text-[var(--brass)]">
              Temporary Phase 1 tools
            </div>
            <h1 className="font-literary text-lg text-[var(--ink)]">Asset debug</h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close asset debug"
            className="p-1.5 rounded border border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {error && <p className="text-[11px] text-[var(--rose)]">{error}</p>}
          {!manifest && !error && (
            <p className="flex items-center gap-2 text-[11px] text-[var(--ink-faint)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Loading local sprite atlases…
            </p>
          )}

          {manifest && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-literary text-base text-[var(--ink)]">
                  <span className="text-[var(--brass)] mr-2">01</span>Sheet alignment
                </h2>
                <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[9px] text-[var(--teal)] font-mono">
                  Measured from PNG alpha + dimensions
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-dim)]">
                Coordinates are source <strong>(col,row)</strong>. Each cell uses the measured
                pitch; nearest-neighbor scaling is enforced.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {SHEET_SAMPLES.map((sample) => {
                  const sheet = manifest.sheets[sample.id];
                  const img = images.sheets[sample.id];
                  if (!sheet || !img) return null;
                  return (
                    <div
                      key={sample.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--bg-2)] p-3"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-literary text-sm text-[var(--ink)]">{sample.label}</h3>
                        <span className="text-[9px] text-[var(--ink-faint)] font-mono">
                          {sheet.width}×{sheet.height}
                        </span>
                      </div>
                      <div className="text-[9px] text-[var(--brass)] font-mono my-1">
                        {sheet.tileSize}px tile · {sheet.spacing}px spacing · pitch {sheet.pitch}
                      </div>
                      <SheetProbe
                        sheet={sheet}
                        image={img}
                        cols={sample.cols}
                        rows={sample.rows}
                        scale={sample.scale}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {registry && images.characters && (
            <section className="space-y-3">
              <h2 className="font-literary text-base text-[var(--ink)]">
                <span className="text-[var(--brass)] mr-2">02</span>Six-layer paper dolls
              </h2>
              <p className="text-[11px] text-[var(--ink-dim)]">
                Draw order: baseBody → pants → armor → hair/helmet → weapon → shield. Role weights
                bias odds but never exclude an item.
              </p>
              <button
                type="button"
                onClick={() => setPicker({ ...DEFAULT_PAPER_DOLL, items: { ...DEFAULT_PAPER_DOLL.items } })}
                className="rounded border border-[var(--brass)] px-2.5 py-1 text-[10px] text-[var(--brass)]"
              >
                Rogue preset
              </button>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {randomCharacters.map(({ role, selection }) => {
                  const stats = computeStats(registry, selection);
                  return (
                    <div
                      key={role}
                      className="flex flex-col items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] p-2"
                    >
                      <PaperDollThumb
                        selection={selection}
                        registry={registry}
                        image={images.characters}
                        dawnlikeImage={images.dawnlike}
                        scale={4}
                      />
                      <strong className="font-literary text-[11px] text-[var(--ink)] capitalize text-center leading-tight">
                        {role.replace(/_/g, " ")}
                      </strong>
                      <span className="text-[8px] text-[var(--teal)] font-mono">
                        {STAT_KEYS.map((k) => `${k.slice(0, 3).toUpperCase()}${stats[k]}`).join(" ")}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg-2)] p-3 sm:grid-cols-[160px_1fr]">
                <div className="flex flex-col items-center gap-2">
                  {picker && (
                    <PaperDollThumb
                      selection={picker}
                      registry={registry}
                      image={images.characters}
                      dawnlikeImage={images.dawnlike}
                      scale={6}
                    />
                  )}
                  {picker && registry && (
                    <div className="text-[9px] text-[var(--teal)] font-mono text-center">
                      {STAT_KEYS.map((k) => {
                        const stats = computeStats(registry, picker);
                        return `${k.slice(0, 3).toUpperCase()} ${stats[k]}`;
                      }).join("  ")}
                    </div>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">Role</span>
                    <select
                      value={picker?.role}
                      onChange={(e) => picker && setPicker(generateSelection(registry, e.target.value))}
                      className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
                    >
                      {Object.entries(registry.roles).map(([id, r]) => (
                        <option key={id} value={id}>{r.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">
                      1 · Base body
                    </span>
                    <select
                      value={picker?.baseBody}
                      onChange={(e) =>
                        setPicker((p) => (p ? { ...p, baseBody: e.target.value } : p))
                      }
                      className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
                    >
                      {registry.baseBodies.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </label>
                  {EQUIPMENT_LAYERS.map((layer) => (
                    <label key={layer} className="block">
                      <span className="text-[9px] uppercase tracking-wider text-[var(--ink-faint)]">
                        {layer}
                      </span>
                      <select
                        value={picker?.items[layer] || ""}
                        onChange={(e) =>
                          setPicker((p) =>
                            p ? { ...p, items: { ...p.items, [layer]: e.target.value || null } } : p,
                          )
                        }
                        className="mt-0.5 w-full text-[11px] rounded border border-[var(--line)] bg-[var(--bg)] px-1.5 py-1"
                      >
                        <option value="">None</option>
                        {registry.items
                          .filter((item) => item.layer === layer)
                          .map((item) => (
                            <option key={item.id} value={item.id}>{item.name}</option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            </section>
          )}

          <Phase2Preview
            world={world}
            state={state}
            onCommit={onCommitPhase2}
          />

          {monsterIndex && images.dawnlike && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-literary text-base text-[var(--ink)]">
                  <span className="text-[var(--brass)] mr-2">03</span>DawnLike creature index
                </h2>
                <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[9px] text-[var(--teal)] font-mono">
                  {monsterIndex.count} creatures / NPCs · zero items or terrain
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-dim)]">
                Two-frame samples are read from <code>monsters_index.json</code>. DawnLike has no
                literal crab region; lobster is the aquatic crustacean sample.
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                {monsters.map((m) => (
                  <MonsterCell key={m.id} monster={m} image={images.dawnlike!} frame={frame} />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};