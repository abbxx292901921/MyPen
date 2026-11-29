import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  ATTR_FULL_NAMES,
  ATTR_LABELS,
  ATTRS,
  DND_5E_SKILLS,
  SLOT_LABELS,
  SLOTS,
} from "../../engine/config";
import {
  CHAR_ITEMS,
  DEFAULT_PAPER_DOLL,
  getPaperDollOptions,
  PAPER_DOLL_LAYERS,
  randomizePaperDoll,
  sanitizePaperDoll,
  selectNpcPaperDoll,
  type CharLayerName,
} from "../../engine/kenneyCatalog";
import { cleanText, regenerateId, validateImageUploadFile } from "../../engine/security";
import { clockLabel, equipItemToSlot, mod, proficiencyBonus } from "../../engine/state";
import { getAsset, putAsset } from "../../services/db";
import { AuroraAvatar } from "../AuroraAvatar";
import { KenneyPaperDollCanvas } from "../KenneyPaperDollCanvas";
import type {
  AppSettings,
  AttrKey,
  CharacterPaperDoll,
  NpcRecord,
  SaveProgress,
  WorldDefinition,
} from "../../engine/types";

interface SheetTabProps {
  state: SaveProgress;
  world: WorldDefinition;
  settings: AppSettings;
  busy: boolean;
  onUpdateState: (updater: (prev: SaveProgress) => SaveProgress) => Promise<void>;
  onAskAurora: (topic: string) => void;
}

const ATTITUDES: NpcRecord["attitude"][] = [
  "allied",
  "neutral",
  "guarded",
  "hostile",
];

const AssetPortraitThumb: React.FC<{
  assetId?: string | null;
  alt: string;
  fallbackInitial: string;
  paperDoll?: CharacterPaperDoll | null;
  sizeClass?: string;
}> = ({ assetId, alt, fallbackInitial, paperDoll, sizeClass = "w-10 h-10" }) => {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    if (!assetId) {
      setUrl(null);
      return;
    }
    getAsset(assetId)
      .then((rec) => {
        if (!active || !rec) return;
        objUrl = URL.createObjectURL(rec.blob);
        setUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [assetId]);

  if (url) {
    return (
      <img
        src={url}
        alt={alt}
        className={`${sizeClass} rounded-lg object-cover border border-[var(--line)] shrink-0`}
      />
    );
  }

  if (paperDoll) {
    return (
      <div
        className={`${sizeClass} rounded-lg border border-[var(--line)] bg-[var(--panel)] grid place-items-center overflow-hidden shrink-0`}
      >
        <KenneyPaperDollCanvas paperDoll={paperDoll} size={44} label={alt} />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-lg border border-[var(--line)] bg-[var(--panel)] grid place-items-center font-literary text-sm text-[var(--brass)] shrink-0`}
    >
      {fallbackInitial}
    </div>
  );
};

const LAYER_LABELS: Record<CharLayerName, string> = {
  baseBody: "Body",
  pants: "Pants",
  armor: "Armor",
  head: "Head",
  weapon: "Weapon",
  shield: "Shield",
};

const LAYER_FIELD_MAP: Record<CharLayerName, keyof CharacterPaperDoll> = {
  baseBody: "baseBodyId",
  pants: "pantsId",
  armor: "armorId",
  head: "headId",
  weapon: "weaponId",
  shield: "shieldId",
};

export const SheetTab: React.FC<SheetTabProps> = ({
  state,
  world,
  settings,
  busy,
  onUpdateState,
  onAskAurora,
}) => {
  const [editingSheet, setEditingSheet] = useState(false);
  const [charDraft, setCharDraft] = useState({
    name: state.protagonist.name,
    pronouns: state.protagonist.pronouns,
    description: state.protagonist.description,
    race: state.protagonist.race || "",
    background: state.protagonist.background || "",
    archetype: state.protagonist.archetype || "",
    level: state.protagonist.level,
  });
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const heroPortraitInputRef = useRef<HTMLInputElement | null>(null);

  const [editingNpcId, setEditingNpcId] = useState<string | "new" | null>(null);
  const [npcDraft, setNpcDraft] = useState<{
    name: string;
    role: string;
    attitude: NpcRecord["attitude"];
    locationId: string;
    note: string;
    portraitAssetId: string | null;
  }>({
    name: "",
    role: "",
    attitude: "neutral",
    locationId: world.startingLocationId,
    note: "",
    portraitAssetId: null,
  });
  const npcPortraitInputRef = useRef<HTMLInputElement | null>(null);

  const profBonus = proficiencyBonus(state.protagonist.level);

  const startEditSheet = () => {
    setCharDraft({
      name: state.protagonist.name,
      pronouns: state.protagonist.pronouns,
      description: state.protagonist.description,
      race: state.protagonist.race || "",
      background: state.protagonist.background || "",
      archetype: state.protagonist.archetype || "",
      level: state.protagonist.level,
    });
    setEditingSheet(true);
  };

  const handleUploadHeroPortrait = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    const check = validateImageUploadFile(file);
    if (!check.ok) {
      setPortraitError(check.reason);
      return;
    }
    setPortraitError(null);
    const assetId = `portrait-hero-${Date.now().toString(36)}`;
    await putAsset({
      id: assetId,
      mimeType: file.type,
      name: file.name,
      blob: file,
      createdAt: Date.now(),
    });
    await onUpdateState((prev) => ({
      ...prev,
      protagonist: { ...prev.protagonist, portraitAssetId: assetId },
    }));
  };

  const handleUploadNpcPortrait = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    const check = validateImageUploadFile(file);
    if (!check.ok) {
      setPortraitError(check.reason);
      return;
    }
    setPortraitError(null);
    const assetId = `portrait-npc-${Date.now().toString(36)}`;
    await putAsset({
      id: assetId,
      mimeType: file.type,
      name: file.name,
      blob: file,
      createdAt: Date.now(),
    });
    setNpcDraft((d) => ({ ...d, portraitAssetId: assetId }));
  };

  const saveSheetEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    await onUpdateState((prev) => ({
      ...prev,
      protagonist: {
        ...prev.protagonist,
        name: cleanText(charDraft.name, 60, prev.protagonist.name),
        pronouns: cleanText(charDraft.pronouns, 30, prev.protagonist.pronouns),
        description: cleanText(
          charDraft.description,
          500,
          prev.protagonist.description,
        ),
        race: cleanText(charDraft.race, 40) || undefined,
        background: cleanText(charDraft.background, 40) || undefined,
        archetype: cleanText(charDraft.archetype, 40) || undefined,
        level: Math.max(1, Math.min(20, Math.round(Number(charDraft.level) || 1))),
      },
    }));
    setEditingSheet(false);
  };

  const startNewNpc = () => {
    setNpcDraft({
      name: "",
      role: "Contact",
      attitude: "neutral",
      locationId: state.currentNodeId || world.startingLocationId,
      note: "",
      portraitAssetId: null,
    });
    setEditingNpcId("new");
  };

  const startEditNpc = (npc: NpcRecord) => {
    setNpcDraft({
      name: npc.name,
      role: npc.role,
      attitude: npc.attitude,
      locationId: npc.locationId || state.currentNodeId || world.startingLocationId,
      note: npc.note,
      portraitAssetId: npc.portraitAssetId ?? null,
    });
    setEditingNpcId(npc.id);
  };

  const handleSaveNpc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !editingNpcId) return;
    const name = cleanText(npcDraft.name, 60);
    if (!name) return;

    const npcId =
      editingNpcId === "new" ? regenerateId("npc") : editingNpcId;
    const node = world.atlasNodes.find((n) => n.id === npcDraft.locationId);
    const record: NpcRecord = {
      id: npcId,
      name,
      role: cleanText(npcDraft.role, 50, "Local"),
      attitude: npcDraft.attitude,
      locationId: npcDraft.locationId || state.currentNodeId,
      mapId: node?.mapId || state.currentMapId || "",
      note: cleanText(npcDraft.note, 300),
      portraitAssetId: npcDraft.portraitAssetId,
    };

    await onUpdateState((prev) => ({
      ...prev,
      npcs:
        editingNpcId === "new"
          ? [...prev.npcs, record]
          : prev.npcs.map((n) => (n.id === npcId ? record : n)),
    }));
    setEditingNpcId(null);
  };

  const handleRemoveNpc = async (npcId: string) => {
    if (busy) return;
    await onUpdateState((prev) => ({
      ...prev,
      npcs: prev.npcs.filter((n) => n.id !== npcId),
    }));
    if (editingNpcId === npcId) {
      setEditingNpcId(null);
    }
  };

  const handleAdjustAttr = async (attr: AttrKey, delta: number) => {
    if (busy) return;
    await onUpdateState((prev) => ({
      ...prev,
      attributes: {
        ...prev.attributes,
        [attr]: Math.max(1, Math.min(30, prev.attributes[attr] + delta)),
      },
    }));
  };

  const addSkill = async (skillName: string) => {
    if (busy) return;
    const def = DND_5E_SKILLS.find((s) => s.name === skillName);
    if (!def) return;
    await onUpdateState((prev) => {
      if (
        prev.skills.some((s) => s.name.toLowerCase() === def.name.toLowerCase())
      ) {
        return prev;
      }
      return {
        ...prev,
        skills: [...prev.skills, { name: def.name, attr: def.attr, rank: 1 }],
      };
    });
  };

  return (
    <>
      <section
        aria-label="Aurora world director"
        className="rounded-xl border border-[var(--brass)]/35 bg-[var(--bg-2)] p-3"
      >
        <div className="flex items-start gap-2.5">
          <AuroraAvatar size={36} />
          <div className="min-w-0 flex-1">
            <div className="font-literary text-sm text-[var(--brass)] truncate">
              {world.director.name} · {world.director.title}
            </div>
            <p className="text-[11px] text-[var(--ink-dim)] mt-0.5 leading-snug">
              {world.director.style}
            </p>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-faint)]">
          <span className="truncate">{clockLabel(state)}</span>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onAskAurora(
                `Summarize the current situation around ${state.location} without advancing the clock.`,
              )
            }
            className="inline-flex items-center gap-1 text-[var(--brass)] hover:underline whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            <span>Ask Aurora</span>
          </button>
        </div>
      </section>

      <section
        aria-label="Protagonist profile"
        className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
      >
        {!editingSheet ? (
          <>
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <AssetPortraitThumb
                  assetId={state.protagonist.portraitAssetId}
                  alt={`${state.protagonist.name} portrait`}
                  fallbackInitial={state.protagonist.name.slice(0, 1).toUpperCase() || "P"}
                  paperDoll={sanitizePaperDoll(state.protagonist.paperDoll)}
                  sizeClass="w-12 h-12"
                />
                <div className="min-w-0">
                  <h2 className="font-literary text-lg leading-tight text-[var(--ink)] truncate">
                    {state.protagonist.name}
                  </h2>
                  <div className="text-[11px] text-[var(--ink-dim)] mt-0.5">
                    {[
                      state.protagonist.pronouns,
                      state.protagonist.race,
                      state.protagonist.archetype,
                      `Lvl ${state.protagonist.level}`,
                      `Prof +${profBonus}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={startEditSheet}
                aria-label="Edit protagonist sheet"
                className="p-1.5 rounded border border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50 shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[var(--ink-dim)] mt-2 leading-relaxed">
              {state.protagonist.description}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-faint)]">
              <span>
                {state.protagonist.background ? `${state.protagonist.background} · ` : ""}
                XP <span className="font-mono-tab">{state.protagonist.xp}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => heroPortraitInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[var(--brass)] hover:underline disabled:opacity-50"
                >
                  <ImagePlus className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {state.protagonist.portraitAssetId ? "Change Portrait" : "Portrait"}
                  </span>
                </button>
                {state.protagonist.portraitAssetId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onUpdateState((prev) => ({
                        ...prev,
                        protagonist: { ...prev.protagonist, portraitAssetId: null },
                      }))
                    }
                    className="text-[var(--ink-faint)] hover:text-[var(--rose)]"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                ref={heroPortraitInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadHeroPortrait}
                className="hidden"
                aria-label="Upload protagonist portrait"
              />
            </div>
            {portraitError && (
              <p className="mt-1.5 text-[11px] text-[var(--rose)]">{portraitError}</p>
            )}

            {/* Paper-Doll Sprite Customizer */}
            {(() => {
              const currentDoll = sanitizePaperDoll(state.protagonist.paperDoll);
              const cycleLayer = (layer: CharLayerName, delta: number) => {
                const field = LAYER_FIELD_MAP[layer];
                const rawOpts = getPaperDollOptions(layer).map((x) => ({
                  id: x.id as string | null,
                  name: x.name,
                }));
                const opts =
                  layer === "weapon" || layer === "shield"
                    ? [{ id: null, name: "None" }, ...rawOpts]
                    : rawOpts;
                const curVal = currentDoll[field];
                const idx = Math.max(
                  0,
                  opts.findIndex((o) => o.id === curVal),
                );
                const next = opts[(idx + delta + opts.length) % opts.length];
                const updated = sanitizePaperDoll({
                  ...currentDoll,
                  [field]: next.id,
                });
                void onUpdateState((prev) => ({
                  ...prev,
                  protagonist: { ...prev.protagonist, paperDoll: updated },
                }));
              };

              const labelFor = (layer: CharLayerName) => {
                const val = currentDoll[LAYER_FIELD_MAP[layer]];
                if (!val) return "None";
                const entry =
                  layer === "baseBody"
                    ? getPaperDollOptions("baseBody").find((x) => x.id === val)
                    : CHAR_ITEMS.find((x) => x.id === val);
                return entry?.name || String(val);
              };

              return (
                <div
                  data-testid="paper-doll-customizer"
                  className="mt-3 pt-3 border-t border-[var(--line-soft)] space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] font-medium">
                      Paper Doll Sprite
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="paper-doll-randomize"
                        onClick={() => {
                          const next = randomizePaperDoll(Date.now());
                          void onUpdateState((prev) => ({
                            ...prev,
                            protagonist: { ...prev.protagonist, paperDoll: next },
                          }));
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50"
                      >
                        <Shuffle className="w-3 h-3" aria-hidden="true" />
                        <span>Randomize</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="paper-doll-reset"
                        onClick={() => {
                          void onUpdateState((prev) => ({
                            ...prev,
                            protagonist: {
                              ...prev.protagonist,
                              paperDoll: { ...DEFAULT_PAPER_DOLL },
                            },
                          }));
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)] disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-20 h-20 rounded-xl border border-[var(--line)] bg-[#141922] grid place-items-center shrink-0">
                      <KenneyPaperDollCanvas
                        paperDoll={currentDoll}
                        size={72}
                        testId="paper-doll-canvas"
                        label={`${state.protagonist.name} paper-doll sprite`}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      {PAPER_DOLL_LAYERS.map((layer) => (
                        <div
                          key={layer}
                          className="flex items-center justify-between gap-1.5 text-[11px]"
                        >
                          <span className="text-[var(--ink-faint)] w-12 shrink-0">
                            {LAYER_LABELS[layer]}
                          </span>
                          <div className="flex items-center gap-1 min-w-0 flex-1 justify-end">
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`paper-doll-${layer}-prev`}
                              aria-label={`Previous ${LAYER_LABELS[layer]}`}
                              onClick={() => cycleLayer(layer, -1)}
                              className="p-0.5 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50"
                            >
                              <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <span
                              data-testid={`paper-doll-${layer}-value`}
                              className="truncate text-[var(--ink)] text-center min-w-[84px] max-w-[110px]"
                            >
                              {labelFor(layer)}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`paper-doll-${layer}-next`}
                              aria-label={`Next ${LAYER_LABELS[layer]}`}
                              onClick={() => cycleLayer(layer, 1)}
                              className="p-0.5 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50"
                            >
                              <ChevronRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        ) : (
          <form onSubmit={saveSheetEdit} className="space-y-2.5">
            <div>
              <label
                htmlFor="char-name-input"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Protagonist Name
              </label>
              <input
                id="char-name-input"
                type="text"
                value={charDraft.name}
                onChange={(e) =>
                  setCharDraft((d) => ({ ...d, name: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="char-pronouns-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Pronouns
                </label>
                <input
                  id="char-pronouns-input"
                  type="text"
                  value={charDraft.pronouns}
                  onChange={(e) =>
                    setCharDraft((d) => ({ ...d, pronouns: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="char-level-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Level (1–20)
                </label>
                <input
                  id="char-level-input"
                  type="number"
                  min={1}
                  max={20}
                  value={charDraft.level}
                  onChange={(e) =>
                    setCharDraft((d) => ({
                      ...d,
                      level: Number(e.target.value) || 1,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="char-race-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Race
                </label>
                <input
                  id="char-race-input"
                  type="text"
                  value={charDraft.race}
                  onChange={(e) =>
                    setCharDraft((d) => ({ ...d, race: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="char-class-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Class
                </label>
                <input
                  id="char-class-input"
                  type="text"
                  value={charDraft.archetype}
                  onChange={(e) =>
                    setCharDraft((d) => ({ ...d, archetype: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="char-bg-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Background
                </label>
                <input
                  id="char-bg-input"
                  type="text"
                  value={charDraft.background}
                  onChange={(e) =>
                    setCharDraft((d) => ({ ...d, background: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="char-desc-input"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Description
              </label>
              <textarea
                id="char-desc-input"
                rows={3}
                value={charDraft.description}
                onChange={(e) =>
                  setCharDraft((d) => ({ ...d, description: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSheet(false)}
                className="px-2.5 py-1 rounded text-xs border border-[var(--line)] text-[var(--ink-dim)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded text-xs bg-[var(--brass)] text-[#1a1208] font-semibold"
              >
                Save
              </button>
            </div>
          </form>
        )}
      </section>

      {settings.toggles.stats && (
        <section aria-label="D&D 5e Attributes">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)]">
              5e Ability Scores
            </h3>
            <span className="font-mono-tab text-[11px] text-[var(--ink-dim)]">
              Proficiency +{profBonus}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {ATTRS.map((attr) => {
              const score = state.attributes[attr];
              const m = mod(score);
              return (
                <div
                  key={attr}
                  title={ATTR_FULL_NAMES[attr]}
                  className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] px-2.5 py-2 flex flex-col items-center"
                >
                  <span className="text-[10px] tracking-wider text-[var(--ink-faint)]">
                    {ATTR_LABELS[attr]}
                  </span>
                  <span className="font-mono-tab text-base font-semibold text-[var(--ink)] mt-0.5">
                    {m >= 0 ? `+${m}` : m}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdjustAttr(attr, -1)}
                      aria-label={`Decrease ${ATTR_FULL_NAMES[attr]}`}
                      className="w-4 h-4 grid place-items-center rounded text-[11px] text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--panel)] disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="font-mono-tab text-[11px] text-[var(--ink-dim)]">
                      {score}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdjustAttr(attr, 1)}
                      aria-label={`Increase ${ATTR_FULL_NAMES[attr]}`}
                      className="w-4 h-4 grid place-items-center rounded text-[11px] text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--panel)] disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {settings.toggles.stats && (
        <section aria-label="Skills">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)]">
              Proficient Skills
            </h3>
            <label htmlFor="add-skill-select" className="sr-only">
              Add 5e skill
            </label>
            <select
              id="add-skill-select"
              value=""
              disabled={busy}
              onChange={(e) => {
                if (e.target.value) addSkill(e.target.value);
              }}
              className="text-[11px] bg-[var(--bg-2)] border border-[var(--line)] rounded px-2 py-0.5 text-[var(--ink-dim)]"
            >
              <option value="">+ Add 5e skill</option>
              {DND_5E_SKILLS.filter(
                (k) =>
                  !state.skills.some(
                    (s) => s.name.toLowerCase() === k.name.toLowerCase(),
                  ),
              ).map((k) => (
                <option key={k.name} value={k.name}>
                  {k.name} ({k.attr.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            {state.skills.map((skill) => {
              const totalMod = mod(state.attributes[skill.attr]) + skill.rank;
              return (
                <div
                  key={skill.name}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] text-xs"
                >
                  <div>
                    <span className="text-[var(--ink)]">{skill.name}</span>
                    <span className="ml-1.5 text-[10px] text-[var(--ink-faint)] uppercase">
                      {skill.attr}
                    </span>
                  </div>
                  <span className="font-mono-tab text-[var(--teal)]">
                    {totalMod >= 0 ? `+${totalMod}` : totalMod}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section aria-label="Equipment slots">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)] mb-2 flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Equipped Gear</span>
        </h3>
        <div className="space-y-1.5">
          {SLOTS.map((slot) => {
            const eqId = state.equipment[slot];
            const item = state.inventory.find((i) => i.id === eqId);
            return (
              <div
                key={slot}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] text-xs"
              >
                <span className="text-[11px] text-[var(--ink-faint)] w-16 shrink-0">
                  {SLOT_LABELS[slot]}
                </span>
                <span className="text-[var(--ink)] truncate flex-1">
                  {item ? item.name : "Empty"}
                </span>
                {item && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onUpdateState((prev) => equipItemToSlot(prev, item.id, null))
                    }
                    className="text-[11px] text-[var(--ink-dim)] hover:text-[var(--rose)] whitespace-nowrap"
                  >
                    Unequip
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-label="Cast NPCs">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cast NPCs ({state.npcs.length})</span>
          </h3>
          <button
            type="button"
            disabled={busy}
            onClick={startNewNpc}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--brass)] hover:underline disabled:opacity-50"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Add NPC</span>
          </button>
        </div>

        {editingNpcId !== null && (
          <form
            onSubmit={handleSaveNpc}
            data-testid="npc-editor-form"
            className="mb-2.5 rounded-xl border border-[var(--brass)]/50 bg-[var(--bg-2)] p-3 space-y-2 text-xs"
          >
            <div className="font-medium text-[var(--brass)]">
              {editingNpcId === "new" ? "Add Cast NPC" : "Edit Cast NPC"}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="npc-name-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Name
                </label>
                <input
                  id="npc-name-input"
                  type="text"
                  required
                  value={npcDraft.name}
                  onChange={(e) =>
                    setNpcDraft((d) => ({ ...d, name: e.target.value }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="npc-role-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Role
                </label>
                <input
                  id="npc-role-input"
                  type="text"
                  value={npcDraft.role}
                  onChange={(e) =>
                    setNpcDraft((d) => ({ ...d, role: e.target.value }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="npc-attitude-select"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Attitude
                </label>
                <select
                  id="npc-attitude-select"
                  value={npcDraft.attitude}
                  onChange={(e) =>
                    setNpcDraft((d) => ({
                      ...d,
                      attitude: e.target.value as NpcRecord["attitude"],
                    }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                >
                  {ATTITUDES.map((att) => (
                    <option key={att} value={att}>
                      {att}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="npc-location-select"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Location
                </label>
                <select
                  id="npc-location-select"
                  value={npcDraft.locationId}
                  onChange={(e) =>
                    setNpcDraft((d) => ({ ...d, locationId: e.target.value }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                >
                  {world.atlasNodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label
                htmlFor="npc-note-input"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Note
              </label>
              <textarea
                id="npc-note-input"
                rows={2}
                value={npcDraft.note}
                onChange={(e) =>
                  setNpcDraft((d) => ({ ...d, note: e.target.value }))
                }
                className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => npcPortraitInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--brass)] hover:underline"
                >
                  <ImagePlus className="w-3 h-3" aria-hidden="true" />
                  <span>{npcDraft.portraitAssetId ? "Change Portrait" : "Portrait"}</span>
                </button>
                {npcDraft.portraitAssetId && (
                  <button
                    type="button"
                    onClick={() =>
                      setNpcDraft((d) => ({ ...d, portraitAssetId: null }))
                    }
                    className="text-[11px] text-[var(--ink-faint)] hover:text-[var(--rose)]"
                  >
                    Clear
                  </button>
                )}
                <input
                  ref={npcPortraitInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadNpcPortrait}
                  className="hidden"
                  aria-label="Upload NPC portrait"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNpcId(null)}
                  className="px-2 py-1 rounded border border-[var(--line)] text-[var(--ink-dim)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-[var(--brass)] text-[#1a1208] font-semibold"
                >
                  Save NPC
                </button>
              </div>
            </div>
          </form>
        )}

        {state.npcs.length === 0 ? (
          <p className="text-xs text-[var(--ink-faint)]">No cast NPCs recorded yet.</p>
        ) : (
          <div className="space-y-1.5">
            {state.npcs.map((npc) => {
              const locName =
                world.atlasNodes.find((n) => n.id === npc.locationId)?.name ||
                npc.locationId;
              return (
                <div
                  key={npc.id}
                  data-testid={`cast-npc-${npc.id}`}
                  className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-2.5 flex items-start gap-2.5 text-xs"
                >
                  <AssetPortraitThumb
                    assetId={npc.portraitAssetId}
                    alt={`${npc.name} portrait`}
                    fallbackInitial={npc.name.slice(0, 1).toUpperCase() || "N"}
                    paperDoll={selectNpcPaperDoll(npc.role, npc.id || npc.name)}
                    sizeClass="w-9 h-9"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--ink)] truncate">
                        {npc.name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditNpc(npc)}
                          aria-label={`Edit NPC ${npc.name}`}
                          className="p-1 text-[var(--ink-dim)] hover:text-[var(--brass)]"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemoveNpc(npc.id)}
                          aria-label={`Remove NPC ${npc.name}`}
                          className="p-1 text-[var(--ink-dim)] hover:text-[var(--rose)]"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-[var(--ink-faint)]">
                      {npc.role} · {npc.attitude} · {locName}
                    </div>
                    {npc.note && (
                      <p className="text-[11px] text-[var(--ink-dim)] mt-1 leading-snug">
                        {npc.note}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
};
