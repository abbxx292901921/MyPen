import React, { useState } from "react";
import {
  Check,
  Compass,
  Copy,
  FolderOpen,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { canDeleteSaveSlot, groupSavesByWorld } from "../engine/saveSlots";
import type { SaveProgress, WorldDefinition } from "../engine/types";

interface SaveLibraryPanelProps {
  saves: SaveProgress[];
  worlds: WorldDefinition[];
  activeSaveId: string;
  onSwitchSave: (saveId: string) => Promise<void>;
  onCreateNewSaveInWorld: (worldId: string) => Promise<void>;
  onDuplicateSave: (saveId: string) => Promise<void>;
  onRenameSave: (saveId: string, nextName: string) => Promise<void>;
  onDeleteSave: (saveId: string) => Promise<void>;
  onCloseDrawer: () => void;
}

export const SaveLibraryPanel: React.FC<SaveLibraryPanelProps> = ({
  saves,
  worlds,
  activeSaveId,
  onSwitchSave,
  onCreateNewSaveInWorld,
  onDuplicateSave,
  onRenameSave,
  onDeleteSave,
  onCloseDrawer,
}) => {
  const [editingSaveId, setEditingSaveId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);

  const groups = groupSavesByWorld(saves, worlds);

  const startRename = (save: SaveProgress) => {
    setSlotError(null);
    setEditingSaveId(save.id);
    setDraftName(save.name || save.protagonist?.name || "Unknown traveler");
  };

  const commitRename = async (saveId: string) => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setSlotError("Save slot name cannot be empty.");
      return;
    }
    setBusyId(saveId);
    setSlotError(null);
    try {
      await onRenameSave(saveId, trimmed);
      setEditingSaveId(null);
    } catch (err) {
      setSlotError(
        err instanceof Error ? err.message : "Could not rename save slot.",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-label="Saved adventures" className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] flex items-center gap-1.5">
          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Save Slot Library ({saves.length})</span>
        </h3>
        <span className="text-[11px] text-[var(--ink-faint)]">
          {worlds.length} {worlds.length === 1 ? "world" : "worlds"}
        </span>
      </div>

      {slotError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--rose)]/60 bg-[var(--rose)]/10 px-2.5 py-1.5 text-[11px] text-[var(--rose)]"
        >
          {slotError}
        </div>
      )}

      <div className="space-y-3">
        {groups.map(({ world, saves: worldSaves }) => (
          <div
            key={world.id}
            className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--ink)] truncate">
                  {world.title}
                </div>
                <div className="text-[10px] text-[var(--ink-faint)] truncate">
                  {world.place} · {worldSaves.length}{" "}
                  {worldSaves.length === 1 ? "slot" : "slots"}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setBusyId(`new-${world.id}`);
                  try {
                    await onCreateNewSaveInWorld(world.id);
                    onCloseDrawer();
                  } finally {
                    setBusyId(null);
                  }
                }}
                disabled={busyId === `new-${world.id}`}
                aria-label={`New save slot in ${world.title}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--brass)] hover:border-[var(--brass)] shrink-0"
              >
                <Compass className="w-3 h-3" aria-hidden="true" />
                <span>New Slot</span>
              </button>
            </div>

            {worldSaves.length === 0 ? (
              <p className="text-[11px] text-[var(--ink-faint)] px-1 py-1">
                No saves yet for this world.
              </p>
            ) : (
              <div className="space-y-1.5">
                {worldSaves.map((s) => {
                  const isActive = s.id === activeSaveId;
                  const isEditing = editingSaveId === s.id;
                  const deleteCheck = canDeleteSaveSlot(
                    saves,
                    s.id,
                    activeSaveId,
                  );

                  return (
                    <div
                      key={s.id}
                      data-testid={`save-slot-${s.id}`}
                      className={`rounded-lg border p-2 transition-colors ${
                        isActive
                          ? "border-[var(--brass)] bg-[var(--brass-soft)]"
                          : "border-[var(--line-soft)] bg-[var(--panel)]"
                      }`}
                    >
                      {isEditing ? (
                        <div
                          className="flex items-center gap-1.5"
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.stopPropagation();
                              setEditingSaveId(null);
                            }
                          }}
                        >
                          <label htmlFor={`rename-${s.id}`} className="sr-only">
                            Rename save slot
                          </label>
                          <input
                            id={`rename-${s.id}`}
                            type="text"
                            value={draftName}
                            autoFocus
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void commitRename(s.id);
                              }
                            }}
                            className="flex-1 min-w-0 px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--brass)] text-xs text-[var(--ink)]"
                          />
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => void commitRename(s.id)}
                            aria-label="Save slot name"
                            className="p-1.5 rounded bg-[var(--brass)] text-[#1a1208]"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSaveId(null)}
                            aria-label="Cancel rename"
                            className="p-1.5 rounded border border-[var(--line)] text-[var(--ink-dim)]"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (isActive) {
                                onCloseDrawer();
                                return;
                              }
                              setBusyId(s.id);
                              try {
                                await onSwitchSave(s.id);
                                onCloseDrawer();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            aria-current={isActive ? "true" : undefined}
                            className="text-left min-w-0 flex-1"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-[var(--ink)] truncate">
                                {s.name || s.protagonist?.name || "Unknown traveler"}
                              </span>
                              {isActive && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--brass)] shrink-0">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--ink-dim)] truncate mt-0.5">
                              {s.protagonist?.name || "Unknown traveler"} · {s.location || "Unknown location"} · Day {s.clock?.day || 1} · Turn{" "}
                              {s.turn}
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => startRename(s)}
                              aria-label={`Rename save ${s.name || s.protagonist?.name || "Unknown traveler"}`}
                              title="Rename slot"
                              className="p-1.5 rounded text-[var(--ink-faint)] hover:text-[var(--ink)]"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={async () => {
                                setBusyId(s.id);
                                setSlotError(null);
                                try {
                                  await onDuplicateSave(s.id);
                                } catch (err) {
                                  setSlotError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not duplicate save slot.",
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              aria-label={`Duplicate save ${s.name || s.protagonist?.name || "Unknown traveler"}`}
                              title="Duplicate slot"
                              className="p-1.5 rounded text-[var(--ink-faint)] hover:text-[var(--brass)]"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={!deleteCheck.allowed || busyId === s.id}
                              onClick={async () => {
                                setBusyId(s.id);
                                setSlotError(null);
                                try {
                                  await onDeleteSave(s.id);
                                } catch (err) {
                                  setSlotError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not delete save slot.",
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              aria-label={
                                deleteCheck.allowed
                                  ? `Delete save ${s.name || s.protagonist?.name || "Unknown traveler"}`
                                  : `Cannot delete active save ${s.name || s.protagonist?.name || "Unknown traveler"}`
                              }
                              title={
                                deleteCheck.allowed
                                  ? "Delete slot"
                                  : deleteCheck.reason
                              }
                              className="p-1.5 rounded text-[var(--ink-faint)] hover:text-[var(--rose)] disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
