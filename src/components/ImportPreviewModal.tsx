import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  Globe,
  ImagePlus,
  UserPlus,
  X,
} from "lucide-react";
import {
  cleanText,
  validateImageUploadFile,
  type CharacterImportPreview,
  type ValidatedSaveImport,
} from "../engine/security";
import type { NpcRecord, WorldDefinition } from "../engine/types";

export type PendingImportPayload =
  | { kind: "save"; data: ValidatedSaveImport }
  | { kind: "world"; data: WorldDefinition }
  | { kind: "character"; data: CharacterImportPreview };

interface ImportPreviewModalProps {
  pending: PendingImportPayload | null;
  onCancel: () => void;
  onConfirmSave: (data: ValidatedSaveImport) => Promise<void>;
  onConfirmWorld: (world: WorldDefinition) => Promise<void>;
  onConfirmCharacter: (
    preview: CharacterImportPreview,
    importAs: "protagonist" | "npc",
    portraitFile?: File | null,
  ) => Promise<void>;
}

const ATTITUDES: NpcRecord["attitude"][] = [
  "allied",
  "neutral",
  "guarded",
  "hostile",
];

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
  pending,
  onCancel,
  onConfirmSave,
  onConfirmWorld,
  onConfirmCharacter,
}) => {
  const [charMode, setCharMode] = useState<"protagonist" | "npc">("protagonist");
  const [mappedFields, setMappedFields] = useState({
    name: "",
    pronouns: "they/them",
    race: "",
    archetype: "",
    background: "",
    level: 1,
    attitude: "neutral" as NpcRecord["attitude"],
    description: "",
  });
  const [portraitFile, setPortraitFile] = useState<File | null>(null);
  const [portraitPreviewUrl, setPortraitPreviewUrl] = useState<string | null>(
    null,
  );
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPortraitFile(null);
    setPortraitError(null);
    if (pending?.kind === "character") {
      const c = pending.data;
      setCharMode(c.kind);
      setMappedFields({
        name: c.protagonist.name,
        pronouns: c.protagonist.pronouns,
        race: c.protagonist.race || "",
        archetype: c.protagonist.archetype || c.npcRecord.role || "",
        background: c.protagonist.background || "",
        level: c.protagonist.level,
        attitude: c.npcRecord.attitude,
        description: c.protagonist.description || c.npcRecord.note || "",
      });
    }
  }, [pending]);

  useEffect(() => {
    if (!portraitFile) {
      setPortraitPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(portraitFile);
    setPortraitPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [portraitFile]);

  if (!pending) return null;

  const handlePortraitChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const check = validateImageUploadFile(file);
    if (!check.ok) {
      setPortraitError(check.reason);
      return;
    }
    setPortraitError(null);
    setPortraitFile(file);
  };

  const handleConfirm = async () => {
    setBusy(true);
    try {
      if (pending.kind === "save") {
        await onConfirmSave(pending.data);
      } else if (pending.kind === "world") {
        await onConfirmWorld(pending.data);
      } else {
        const cleanName = cleanText(
          mappedFields.name,
          60,
          pending.data.protagonist.name,
        );
        const cleanDesc = cleanText(
          mappedFields.description,
          500,
          pending.data.protagonist.description,
        );
        const mappedPreview: CharacterImportPreview = {
          ...pending.data,
          protagonist: {
            ...pending.data.protagonist,
            name: cleanName,
            pronouns: cleanText(mappedFields.pronouns, 30, "they/them"),
            race: cleanText(mappedFields.race, 40) || undefined,
            archetype: cleanText(mappedFields.archetype, 40) || undefined,
            background: cleanText(mappedFields.background, 40) || undefined,
            level: Math.max(
              1,
              Math.min(20, Math.round(Number(mappedFields.level) || 1)),
            ),
            description: cleanDesc,
          },
          npcRecord: {
            ...pending.data.npcRecord,
            name: cleanName,
            role: cleanText(mappedFields.archetype, 50, "Traveler"),
            attitude: mappedFields.attitude,
            note: cleanText(mappedFields.description, 300),
          },
        };
        await onConfirmCharacter(mappedPreview, charMode, portraitFile);
      }
      onCancel();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label="Import preview and confirmation"
    >
      <div className="w-full max-w-[540px] max-h-[90vh] flex flex-col rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)]">
          <div className="flex items-center gap-2">
            {pending.kind === "save" && (
              <FileArchive className="w-4 h-4 text-[var(--brass)]" aria-hidden="true" />
            )}
            {pending.kind === "world" && (
              <Globe className="w-4 h-4 text-[var(--teal)]" aria-hidden="true" />
            )}
            {pending.kind === "character" && (
              <UserPlus className="w-4 h-4 text-[var(--brass)]" aria-hidden="true" />
            )}
            <h2 className="font-literary text-base text-[var(--ink)]">
              {pending.kind === "save"
                ? "Import Save Bundle"
                : pending.kind === "world"
                  ? "Import World Definition"
                  : "Import Character / NPC & Map Fields"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel import"
            className="p-1 text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto mypen-scroll">
          {pending.kind === "save" && (
            <div className="space-y-2">
              <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-1">
                <div className="font-medium text-[var(--ink)]">
                  {pending.data.save.protagonist.name} ·{" "}
                  {pending.data.save.worldMeta.title}
                </div>
                <div className="text-[var(--ink-dim)]">
                  {pending.data.save.location} · {pending.data.messages.length} messages ·
                  Day {pending.data.save.clock.day}, Turn {pending.data.save.turn}
                </div>
                {pending.data.world && (
                  <div className="text-[var(--teal)]">
                    Includes sanitized canonical world ({pending.data.world.atlasNodes.length}{" "}
                    nodes, {pending.data.world.lore.length} lore entries)
                  </div>
                )}
              </div>
              <p className="text-[var(--ink-faint)]">
                IDs were regenerated and untrusted markup stripped. Import writes atomically into IndexedDB before activating.
              </p>
            </div>
          )}

          {pending.kind === "world" && (
            <div className="space-y-2">
              <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-1">
                <div className="font-medium text-[var(--ink)]">
                  {pending.data.title} · v{pending.data.version}
                </div>
                <div className="text-[var(--ink-dim)]">{pending.data.place}</div>
                <p className="text-[var(--ink-dim)] mt-1">{pending.data.premise}</p>
                <div className="text-[11px] text-[var(--teal)] pt-1">
                  {pending.data.atlasNodes.length} atlas locations ·{" "}
                  {pending.data.routes.length} routes ·{" "}
                  {Object.keys(pending.data.mapPlans).length} tile maps ·{" "}
                  {pending.data.lore.length} lore ·{" "}
                  {pending.data.npcTemplates.length} NPC templates ·{" "}
                  {pending.data.questTemplates.length} quest templates
                </div>
              </div>
            </div>
          )}

          {pending.kind === "character" && (
            <div className="space-y-3" data-testid="character-import-mapping">
              <div>
                <span className="block text-[11px] text-[var(--ink-dim)] mb-1.5">
                  Apply imported character to current adventure as:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCharMode("protagonist")}
                    aria-pressed={charMode === "protagonist"}
                    className={`px-3 py-2 rounded-lg border text-xs ${
                      charMode === "protagonist"
                        ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-medium"
                        : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
                    }`}
                  >
                    Protagonist Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => setCharMode("npc")}
                    aria-pressed={charMode === "npc"}
                    className={`px-3 py-2 rounded-lg border text-xs ${
                      charMode === "npc"
                        ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-medium"
                        : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
                    }`}
                  >
                    Cast NPC
                  </button>
                </div>
              </div>

              {/* Editable Field Mapping */}
              <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    Field Mapping Before Import
                  </span>
                  <span className="text-[11px] text-[var(--ink-faint)]">
                    {pending.data.skills.length} skills · {pending.data.inventory.length} items
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="imp-char-name"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      Name
                    </label>
                    <input
                      id="imp-char-name"
                      type="text"
                      value={mappedFields.name}
                      onChange={(e) =>
                        setMappedFields((f) => ({ ...f, name: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="imp-char-role"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      {charMode === "npc" ? "NPC Role" : "Class / Archetype"}
                    </label>
                    <input
                      id="imp-char-role"
                      type="text"
                      value={mappedFields.archetype}
                      onChange={(e) =>
                        setMappedFields((f) => ({ ...f, archetype: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                </div>

                {charMode === "protagonist" ? (
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label
                        htmlFor="imp-char-pronouns"
                        className="block text-[11px] text-[var(--ink-dim)] mb-1"
                      >
                        Pronouns
                      </label>
                      <input
                        id="imp-char-pronouns"
                        type="text"
                        value={mappedFields.pronouns}
                        onChange={(e) =>
                          setMappedFields((f) => ({ ...f, pronouns: e.target.value }))
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="imp-char-race"
                        className="block text-[11px] text-[var(--ink-dim)] mb-1"
                      >
                        Race
                      </label>
                      <input
                        id="imp-char-race"
                        type="text"
                        value={mappedFields.race}
                        onChange={(e) =>
                          setMappedFields((f) => ({ ...f, race: e.target.value }))
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="imp-char-bg"
                        className="block text-[11px] text-[var(--ink-dim)] mb-1"
                      >
                        Background
                      </label>
                      <input
                        id="imp-char-bg"
                        type="text"
                        value={mappedFields.background}
                        onChange={(e) =>
                          setMappedFields((f) => ({ ...f, background: e.target.value }))
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="imp-char-lvl"
                        className="block text-[11px] text-[var(--ink-dim)] mb-1"
                      >
                        Level
                      </label>
                      <input
                        id="imp-char-lvl"
                        type="number"
                        min={1}
                        max={20}
                        value={mappedFields.level}
                        onChange={(e) =>
                          setMappedFields((f) => ({
                            ...f,
                            level: Number(e.target.value) || 1,
                          }))
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="imp-npc-attitude"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      NPC Attitude
                    </label>
                    <select
                      id="imp-npc-attitude"
                      value={mappedFields.attitude}
                      onChange={(e) =>
                        setMappedFields((f) => ({
                          ...f,
                          attitude: e.target.value as NpcRecord["attitude"],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    >
                      {ATTITUDES.map((att) => (
                        <option key={att} value={att}>
                          {att}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="imp-char-desc"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    {charMode === "npc" ? "NPC Note" : "Character Description"}
                  </label>
                  <textarea
                    id="imp-char-desc"
                    rows={2}
                    value={mappedFields.description}
                    onChange={(e) =>
                      setMappedFields((f) => ({ ...f, description: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>

                {/* Optional Portrait Upload */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--line-soft)]">
                  <div className="flex items-center gap-2">
                    {portraitPreviewUrl && (
                      <img
                        src={portraitPreviewUrl}
                        alt="Portrait preview"
                        className="w-9 h-9 rounded-lg object-cover border border-[var(--line)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => portraitInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:border-[var(--brass)]"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[var(--brass)]" aria-hidden="true" />
                      <span>{portraitFile ? "Replace Portrait" : "Optional Portrait"}</span>
                    </button>
                    {portraitFile && (
                      <button
                        type="button"
                        onClick={() => setPortraitFile(null)}
                        className="text-[11px] text-[var(--ink-faint)] hover:text-[var(--rose)]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <span className="text-[10px] text-[var(--ink-faint)]">
                    PNG/JPEG/WebP ≤ 4 MB
                  </span>
                  <input
                    ref={portraitInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePortraitChange}
                    className="hidden"
                    aria-label="Upload optional character portrait"
                  />
                </div>
                {portraitError && (
                  <p className="text-[11px] text-[var(--rose)]">{portraitError}</p>
                )}
              </div>

              {pending.data.warnings.length > 0 && (
                <div className="rounded-lg border border-[var(--brass)]/50 bg-[var(--brass-soft)] p-2.5 text-[11px] text-[var(--brass)] space-y-1">
                  {pending.data.warnings.map((w, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line-soft)]">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-[var(--ink-dim)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--brass)] text-[#1a1208] font-semibold disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busy ? "Importing…" : "Confirm Safe Import"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
