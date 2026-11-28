import React, { useState } from "react";
import { CheckCircle2, Circle, Pencil, Plus, Trash2 } from "lucide-react";
import { cleanText, regenerateId } from "../../engine/security";
import type { QuestRecord, SaveProgress, WorldDefinition } from "../../engine/types";

interface QuestsTabProps {
  state: SaveProgress;
  world: WorldDefinition;
  busy: boolean;
  activeQuestCount: number;
  onUpdateState: (updater: (prev: SaveProgress) => SaveProgress) => Promise<void>;
  onFocusMapNode: (nodeId: string) => void;
}

export const QuestsTab: React.FC<QuestsTabProps> = ({
  state,
  world,
  busy,
  activeQuestCount,
  onUpdateState,
  onFocusMapNode,
}) => {
  const [showQuestForm, setShowQuestForm] = useState(false);
  const [editingQuestId, setEditingQuestId] = useState<string | null>(null);
  const [questForm, setQuestForm] = useState<{
    title: string;
    detail: string;
    targetNodeId: string;
  }>({ title: "", detail: "", targetNodeId: "" });

  const openAddQuest = () => {
    setEditingQuestId(null);
    setQuestForm({ title: "", detail: "", targetNodeId: "" });
    setShowQuestForm(true);
  };

  const openEditQuest = (q: QuestRecord) => {
    setEditingQuestId(q.id);
    setQuestForm({
      title: q.title,
      detail: q.detail,
      targetNodeId: q.targetNodeId || "",
    });
    setShowQuestForm(true);
  };

  const submitQuestForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const title = cleanText(questForm.title, 100);
    if (!title) return;
    const detail = cleanText(questForm.detail, 400);
    const targetNodeId = questForm.targetNodeId || undefined;

    await onUpdateState((prev) => {
      if (editingQuestId) {
        return {
          ...prev,
          quests: prev.quests.map((q) =>
            q.id === editingQuestId ? { ...q, title, detail, targetNodeId } : q,
          ),
        };
      }
      return {
        ...prev,
        quests: [
          ...prev.quests,
          {
            id: regenerateId("q"),
            title,
            detail,
            status: "active",
            targetNodeId,
          },
        ],
      };
    });
    setShowQuestForm(false);
    setEditingQuestId(null);
  };

  const toggleQuestStatus = async (id: string) => {
    if (busy) return;
    await onUpdateState((prev) => ({
      ...prev,
      quests: prev.quests.map((q) =>
        q.id === id
          ? { ...q, status: q.status === "complete" ? "active" : "complete" }
          : q,
      ),
    }));
  };

  const deleteQuest = async (id: string) => {
    if (busy) return;
    await onUpdateState((prev) => ({
      ...prev,
      quests: prev.quests.filter((q) => q.id !== id),
    }));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)]">
          Quests ({activeQuestCount} active)
        </h3>
        <button
          type="button"
          disabled={busy}
          onClick={openAddQuest}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line)] text-xs text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Quest</span>
        </button>
      </div>

      {showQuestForm && (
        <form
          onSubmit={submitQuestForm}
          className="rounded-xl border border-[var(--brass)]/40 bg-[var(--bg-2)] p-3 space-y-2"
        >
          <div>
            <label
              htmlFor="quest-title-input"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Quest Title
            </label>
            <input
              id="quest-title-input"
              type="text"
              value={questForm.title}
              onChange={(e) =>
                setQuestForm((f) => ({ ...f, title: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
              required
            />
          </div>
          <div>
            <label
              htmlFor="quest-target-select"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Atlas Pin Target (optional)
            </label>
            <select
              id="quest-target-select"
              value={questForm.targetNodeId}
              onChange={(e) =>
                setQuestForm((f) => ({ ...f, targetNodeId: e.target.value }))
              }
              className="w-full px-2 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
            >
              <option value="">None</option>
              {world.atlasNodes
                .filter((n) => n.visibility !== "director-only")
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="quest-detail-input"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Detail
            </label>
            <textarea
              id="quest-detail-input"
              rows={2}
              value={questForm.detail}
              onChange={(e) =>
                setQuestForm((f) => ({ ...f, detail: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowQuestForm(false)}
              className="px-2.5 py-1 rounded text-xs border border-[var(--line)] text-[var(--ink-dim)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded text-xs bg-[var(--brass)] text-[var(--bg)] font-medium"
            >
              {editingQuestId ? "Save" : "Add"}
            </button>
          </div>
        </form>
      )}

      {state.quests.length === 0 ? (
        <p className="text-xs text-[var(--ink-faint)] py-4 text-center">
          No quests recorded yet.
        </p>
      ) : (
        <div className="space-y-2">
          {state.quests.map((q) => {
            const targetNode = q.targetNodeId
              ? world.atlasNodes.find((n) => n.id === q.targetNodeId)
              : null;
            const done = q.status === "complete";
            return (
              <div
                key={q.id}
                className={`rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 ${
                  done ? "opacity-70" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleQuestStatus(q.id)}
                    aria-label={
                      done
                        ? `Mark ${q.title} active`
                        : `Mark ${q.title} complete`
                    }
                    className="flex items-start gap-2 text-left min-w-0 flex-1"
                  >
                    {done ? (
                      <CheckCircle2
                        className="w-4 h-4 text-[var(--teal)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="w-4 h-4 text-[var(--brass)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`text-xs font-medium ${
                        done
                          ? "line-through text-[var(--ink-dim)]"
                          : "text-[var(--ink)]"
                      }`}
                    >
                      {q.title}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditQuest(q)}
                      aria-label={`Edit ${q.title}`}
                      className="p-1 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => deleteQuest(q.id)}
                      aria-label={`Delete ${q.title}`}
                      className="p-1 text-[var(--ink-faint)] hover:text-[var(--rose)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {q.detail && (
                  <p className="text-[11px] text-[var(--ink-dim)] mt-1.5 pl-6 leading-snug">
                    {q.detail}
                  </p>
                )}
                {targetNode && (
                  <div className="mt-2 pl-6">
                    <button
                      type="button"
                      onClick={() => onFocusMapNode(targetNode.id)}
                      className="text-[11px] text-[var(--brass)] hover:underline"
                    >
                      Pin on Atlas: {targetNode.name}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
