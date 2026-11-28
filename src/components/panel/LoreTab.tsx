import React, { useMemo, useState } from "react";
import { Eye, EyeOff, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { cleanText, regenerateId } from "../../engine/security";
import { bumpWorldVersion } from "../../engine/state";
import type { LoreEntry, SaveProgress, WorldDefinition } from "../../engine/types";

interface LoreTabProps {
  state: SaveProgress;
  world: WorldDefinition;
  busy: boolean;
  onAskAurora: (topic: string) => void;
  onFocusMapNode: (nodeId: string) => void;
  onUpdateWorld: (nextWorld: WorldDefinition) => Promise<void>;
}

const LORE_CATEGORIES: LoreEntry["category"][] = [
  "location",
  "npc",
  "faction",
  "history",
  "rumor",
  "item",
  "quest",
];

interface LoreFormDraft {
  title: string;
  category: LoreEntry["category"];
  tagsText: string;
  publicText: string;
  directorSecret: string;
  linkedNodeIds: string[];
  linkedLoreIds: string[];
}

function emptyLoreDraft(): LoreFormDraft {
  return {
    title: "",
    category: "rumor",
    tagsText: "",
    publicText: "",
    directorSecret: "",
    linkedNodeIds: [],
    linkedLoreIds: [],
  };
}

export const LoreTab: React.FC<LoreTabProps> = ({
  state,
  world,
  busy,
  onAskAurora,
  onFocusMapNode,
  onUpdateWorld,
}) => {
  const [loreQuery, setLoreQuery] = useState("");
  const [loreCategory, setLoreCategory] = useState<string>("all");
  const [expandedLoreIds, setExpandedLoreIds] = useState<Record<string, boolean>>(
    {},
  );
  const [revealedSecretIds, setRevealedSecretIds] = useState<
    Record<string, boolean>
  >({});
  const [editingTargetId, setEditingTargetId] = useState<string | "new" | null>(
    null,
  );
  const [draft, setDraft] = useState<LoreFormDraft>(emptyLoreDraft);

  const filteredLore = useMemo(() => {
    const q = loreQuery.trim().toLowerCase();
    return world.lore.filter((entry) => {
      if (loreCategory !== "all" && entry.category !== loreCategory) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.publicText.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [world.lore, loreQuery, loreCategory]);

  const loreById = useMemo(() => {
    const map = new Map<string, LoreEntry>();
    for (const l of world.lore) map.set(l.id, l);
    return map;
  }, [world.lore]);

  const startNewLore = () => {
    setDraft(emptyLoreDraft());
    setEditingTargetId("new");
  };

  const startEditLore = (entry: LoreEntry) => {
    setDraft({
      title: entry.title,
      category: entry.category,
      tagsText: entry.tags.join(", "),
      publicText: entry.publicText,
      directorSecret: entry.directorSecret,
      linkedNodeIds: [...entry.linkedNodeIds],
      linkedLoreIds: [...entry.linkedLoreIds],
    });
    setEditingTargetId(entry.id);
    setExpandedLoreIds((m) => ({ ...m, [entry.id]: true }));
  };

  const toggleDraftNodeLink = (nodeId: string) => {
    setDraft((prev) => ({
      ...prev,
      linkedNodeIds: prev.linkedNodeIds.includes(nodeId)
        ? prev.linkedNodeIds.filter((id) => id !== nodeId)
        : [...prev.linkedNodeIds, nodeId],
    }));
  };

  const toggleDraftLoreLink = (loreId: string) => {
    setDraft((prev) => ({
      ...prev,
      linkedLoreIds: prev.linkedLoreIds.includes(loreId)
        ? prev.linkedLoreIds.filter((id) => id !== loreId)
        : [...prev.linkedLoreIds, loreId],
    }));
  };

  const handleSaveLore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !editingTargetId) return;
    const title = cleanText(draft.title, 100);
    if (!title) return;

    const entryId =
      editingTargetId === "new" ? regenerateId("lore") : editingTargetId;
    const validNodeIds = draft.linkedNodeIds.filter((nid) =>
      world.atlasNodes.some((n) => n.id === nid),
    );
    const validLoreIds = draft.linkedLoreIds.filter(
      (lid) => lid !== entryId && world.lore.some((l) => l.id === lid),
    );
    const tags = draft.tagsText
      .split(",")
      .map((t) => cleanText(t, 40))
      .filter(Boolean)
      .slice(0, 8);

    const savedEntry: LoreEntry = {
      id: entryId,
      title,
      category: draft.category,
      tags,
      publicText: cleanText(
        draft.publicText,
        1500,
        "Public record pending observation.",
      ),
      directorSecret: cleanText(draft.directorSecret, 1500),
      linkedNodeIds: validNodeIds,
      linkedLoreIds: validLoreIds,
    };

    const nextLore =
      editingTargetId === "new"
        ? [savedEntry, ...world.lore]
        : world.lore.map((l) => (l.id === entryId ? savedEntry : l));

    const nextNodes = world.atlasNodes.map((node) => {
      const shouldLink = validNodeIds.includes(node.id);
      const hasLink = node.loreIds.includes(entryId);
      if (shouldLink && !hasLink) {
        return { ...node, loreIds: [...node.loreIds, entryId] };
      }
      if (!shouldLink && hasLink) {
        return { ...node, loreIds: node.loreIds.filter((id) => id !== entryId) };
      }
      return node;
    });

    await onUpdateWorld(
      bumpWorldVersion({
        ...world,
        lore: nextLore,
        atlasNodes: nextNodes,
      }),
    );
    setExpandedLoreIds((m) => ({ ...m, [entryId]: true }));
    setEditingTargetId(null);
  };

  const handleDeleteLore = async (entryId: string) => {
    if (busy) return;
    const nextLore = world.lore
      .filter((l) => l.id !== entryId)
      .map((l) => ({
        ...l,
        linkedLoreIds: l.linkedLoreIds.filter((id) => id !== entryId),
      }));
    const nextNodes = world.atlasNodes.map((node) => ({
      ...node,
      loreIds: node.loreIds.filter((id) => id !== entryId),
    }));
    await onUpdateWorld(
      bumpWorldVersion({
        ...world,
        lore: nextLore,
        atlasNodes: nextNodes,
      }),
    );
    if (editingTargetId === entryId) {
      setEditingTargetId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="w-3.5 h-3.5 text-[var(--ink-faint)] absolute left-2.5 top-2.5"
              aria-hidden="true"
            />
            <label htmlFor="lore-search-input" className="sr-only">
              Search linked lore
            </label>
            <input
              id="lore-search-input"
              type="search"
              value={loreQuery}
              onChange={(e) => setLoreQuery(e.target.value)}
              placeholder="Search places, factions, rumors..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={startNewLore}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Lore</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="lore-category-select"
            className="text-[11px] text-[var(--ink-faint)]"
          >
            Category · World v{world.version}
          </label>
          <select
            id="lore-category-select"
            value={loreCategory}
            onChange={(e) => setLoreCategory(e.target.value)}
            className="px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink-dim)]"
          >
            <option value="all">All ({world.lore.length})</option>
            <option value="location">Locations</option>
            <option value="npc">People</option>
            <option value="faction">Factions</option>
            <option value="history">History</option>
            <option value="rumor">Rumors</option>
            <option value="item">Items</option>
            <option value="quest">Quests</option>
          </select>
        </div>
      </div>

      {editingTargetId !== null && (
        <form
          onSubmit={handleSaveLore}
          data-testid="lore-editor-form"
          className="rounded-xl border border-[var(--brass)]/50 bg-[var(--bg-2)] p-3 space-y-2.5 text-xs"
        >
          <div className="font-medium text-[var(--brass)]">
            {editingTargetId === "new" ? "Create Lore Entry" : "Edit Lore Entry"}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label
                htmlFor="lore-edit-title"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Title
              </label>
              <input
                id="lore-edit-title"
                type="text"
                required
                value={draft.title}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, title: e.target.value }))
                }
                placeholder="e.g., Harbor Customs Seal"
                className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
              />
            </div>
            <div>
              <label
                htmlFor="lore-edit-category"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Category
              </label>
              <select
                id="lore-edit-category"
                value={draft.category}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    category: e.target.value as LoreEntry["category"],
                  }))
                }
                className="w-full px-2 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
              >
                {LORE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="lore-edit-tags"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Tags (comma-separated)
            </label>
            <input
              id="lore-edit-tags"
              type="text"
              value={draft.tagsText}
              onChange={(e) =>
                setDraft((d) => ({ ...d, tagsText: e.target.value }))
              }
              placeholder="harbor, brass, bell-guild"
              className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="lore-edit-public"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Public Lore (player-facing)
            </label>
            <textarea
              id="lore-edit-public"
              rows={3}
              required
              value={draft.publicText}
              onChange={(e) =>
                setDraft((d) => ({ ...d, publicText: e.target.value }))
              }
              placeholder="What travelers, locals, and signage openly reveal."
              className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="lore-edit-secret"
              className="block text-[11px] text-[var(--brass)] mb-1"
            >
              Director Secret (Aurora only, hidden unless revealed)
            </label>
            <textarea
              id="lore-edit-secret"
              rows={2}
              value={draft.directorSecret}
              onChange={(e) =>
                setDraft((d) => ({ ...d, directorSecret: e.target.value }))
              }
              placeholder="Hidden truth or faction plot."
              className="w-full px-2.5 py-1.5 rounded-md bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
            />
          </div>

          {world.atlasNodes.length > 0 && (
            <div>
              <span className="block text-[11px] text-[var(--ink-dim)] mb-1">
                Linked Map Pins
              </span>
              <div className="flex flex-wrap gap-1.5">
                {world.atlasNodes.map((node) => {
                  const checked = draft.linkedNodeIds.includes(node.id);
                  return (
                    <label
                      key={node.id}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                        checked
                          ? "border-[var(--teal)] bg-[var(--panel)] text-[var(--teal)]"
                          : "border-[var(--line-soft)] bg-[var(--panel)] text-[var(--ink-dim)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraftNodeLink(node.id)}
                        className="accent-[var(--teal)]"
                      />
                      <span>{node.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {world.lore.some((l) => l.id !== editingTargetId) && (
            <div>
              <span className="block text-[11px] text-[var(--ink-dim)] mb-1">
                Linked Lore Entries
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto mypen-scroll">
                {world.lore
                  .filter((l) => l.id !== editingTargetId)
                  .map((other) => {
                    const checked = draft.linkedLoreIds.includes(other.id);
                    return (
                      <label
                        key={other.id}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                          checked
                            ? "border-[var(--brass)] bg-[var(--panel)] text-[var(--brass)]"
                            : "border-[var(--line-soft)] bg-[var(--panel)] text-[var(--ink-dim)]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDraftLoreLink(other.id)}
                          className="accent-[var(--brass)]"
                        />
                        <span>{other.title}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingTargetId(null)}
              className="px-2.5 py-1 rounded border border-[var(--line)] text-[var(--ink-dim)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1 rounded bg-[var(--brass)] text-[#1a1208] font-semibold"
            >
              Save Lore
            </button>
          </div>
        </form>
      )}

      {filteredLore.length === 0 ? (
        <p className="text-xs text-[var(--ink-faint)] py-4 text-center">
          No matching lore entries.
        </p>
      ) : (
        <div className="space-y-2">
          {filteredLore.map((entry) => {
            const isExpanded = Boolean(expandedLoreIds[entry.id]);
            const secretOpen = Boolean(revealedSecretIds[entry.id]);
            return (
              <article
                key={entry.id}
                className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedLoreIds((m) => ({
                      ...m,
                      [entry.id]: !m[entry.id],
                    }))
                  }
                  aria-expanded={isExpanded}
                  className="w-full text-left flex items-start justify-between gap-2"
                >
                  <div>
                    <h4 className="font-literary text-sm text-[var(--ink)]">
                      {entry.title}
                    </h4>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] mt-0.5">
                      {entry.category}
                      {entry.tags.length > 0 ? ` · ${entry.tags.join(" · ")}` : ""}
                    </div>
                  </div>
                  <span className="text-[11px] text-[var(--brass)] shrink-0">
                    {isExpanded ? "Hide" : "Read"}
                  </span>
                </button>

                {isExpanded && (
                  <div className="mt-2.5 pt-2.5 border-t border-[var(--line-soft)] space-y-2.5">
                    <p className="text-xs text-[var(--ink-dim)] leading-relaxed">
                      {entry.publicText}
                    </p>

                    {(entry.linkedNodeIds.length > 0 ||
                      entry.linkedLoreIds.length > 0) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                        {entry.linkedNodeIds.map((nid) => {
                          const node = world.atlasNodes.find((n) => n.id === nid);
                          if (!node) return null;
                          return (
                            <button
                              key={nid}
                              type="button"
                              onClick={() => onFocusMapNode(nid)}
                              className="text-[var(--teal)] hover:underline"
                            >
                              Map: {node.name}
                            </button>
                          );
                        })}
                        {entry.linkedLoreIds.map((lid) => {
                          const rel = loreById.get(lid);
                          if (!rel) return null;
                          return (
                            <button
                              key={lid}
                              type="button"
                              onClick={() =>
                                setExpandedLoreIds((m) => ({ ...m, [lid]: true }))
                              }
                              className="text-[var(--brass)] hover:underline"
                            >
                              Lore: {rel.title}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {entry.directorSecret && (
                      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSecretIds((m) => ({
                              ...m,
                              [entry.id]: !m[entry.id],
                            }))
                          }
                          aria-expanded={secretOpen}
                          className="flex items-center gap-1.5 text-[11px] text-[var(--brass)]"
                        >
                          {secretOpen ? (
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {secretOpen
                              ? "Hide Director Secret"
                              : "Reveal Director Secret"}
                          </span>
                        </button>
                        {secretOpen && (
                          <p className="mt-1.5 text-[11px] text-[var(--ink-dim)] leading-relaxed">
                            {entry.directorSecret}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditLore(entry)}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-dim)] hover:text-[var(--brass)] disabled:opacity-50"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteLore(entry.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-dim)] hover:text-[var(--rose)] disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAskAurora(
                            `Tell me what ${state.protagonist.name} would reasonably know or hear locally about "${entry.title}" without spoiling hidden secrets.`,
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--brass)] hover:underline disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        <span>Ask Aurora</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
