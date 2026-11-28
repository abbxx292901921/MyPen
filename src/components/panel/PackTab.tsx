import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { SLOT_LABELS, SLOTS } from "../../engine/config";
import { cleanText, regenerateId, slugify } from "../../engine/security";
import { equipItemToSlot } from "../../engine/state";
import type { EquipSlot, InventoryItem, SaveProgress } from "../../engine/types";

interface PackTabProps {
  state: SaveProgress;
  busy: boolean;
  onUpdateState: (updater: (prev: SaveProgress) => SaveProgress) => Promise<void>;
}

export const PackTab: React.FC<PackTabProps> = ({
  state,
  busy,
  onUpdateState,
}) => {
  const [showItemForm, setShowItemForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<{
    name: string;
    note: string;
    qty: number;
    slot: EquipSlot | "";
  }>({ name: "", note: "", qty: 1, slot: "" });

  const openAddItem = () => {
    setEditingItemId(null);
    setItemForm({ name: "", note: "", qty: 1, slot: "" });
    setShowItemForm(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditingItemId(item.id);
    setItemForm({
      name: item.name,
      note: item.note,
      qty: item.qty,
      slot: item.slot || "",
    });
    setShowItemForm(true);
  };

  const submitItemForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleanName = cleanText(itemForm.name, 80);
    if (!cleanName) return;
    const slot: EquipSlot | null = itemForm.slot ? itemForm.slot : null;
    const qty = Math.max(1, Math.min(999, Math.round(Number(itemForm.qty) || 1)));
    const note = cleanText(itemForm.note, 240);

    await onUpdateState((prev) => {
      if (editingItemId) {
        let next = {
          ...prev,
          inventory: prev.inventory.map((item) =>
            item.id === editingItemId ? { ...item, name: cleanName, note, qty } : item,
          ),
        };
        next = equipItemToSlot(next, editingItemId, slot);
        return next;
      }

      const id = `${slugify(cleanName)}-${regenerateId("it").slice(-4)}`;
      let next: SaveProgress = {
        ...prev,
        inventory: [...prev.inventory, { id, name: cleanName, note, qty, slot }],
      };
      if (slot) {
        next = equipItemToSlot(next, id, slot);
      }
      return next;
    });

    setShowItemForm(false);
    setEditingItemId(null);
  };

  const toggleEquipItem = async (item: InventoryItem) => {
    if (busy) return;
    const targetSlot: EquipSlot | null = item.slot || "trinket";
    const isEquipped = SLOTS.some((s) => state.equipment[s] === item.id);
    await onUpdateState((prev) =>
      isEquipped
        ? equipItemToSlot(prev, item.id, null)
        : equipItemToSlot(prev, item.id, targetSlot),
    );
  };

  const deleteItem = async (id: string) => {
    if (busy) return;
    await onUpdateState((prev) => {
      const next = equipItemToSlot(prev, id, null);
      return {
        ...next,
        inventory: next.inventory.filter((i) => i.id !== id),
      };
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-faint)]">
          Inventory ({state.inventory.length})
        </h3>
        <button
          type="button"
          disabled={busy}
          onClick={openAddItem}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--line)] text-xs text-[var(--brass)] hover:border-[var(--brass)] disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Item</span>
        </button>
      </div>

      {showItemForm && (
        <form
          onSubmit={submitItemForm}
          className="rounded-xl border border-[var(--brass)]/40 bg-[var(--bg-2)] p-3 space-y-2"
        >
          <div>
            <label
              htmlFor="item-name-input"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Item Name
            </label>
            <input
              id="item-name-input"
              type="text"
              value={itemForm.name}
              onChange={(e) =>
                setItemForm((f) => ({ ...f, name: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="item-qty-input"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Quantity
              </label>
              <input
                id="item-qty-input"
                type="number"
                min={1}
                max={999}
                value={itemForm.qty}
                onChange={(e) =>
                  setItemForm((f) => ({
                    ...f,
                    qty: Number(e.target.value) || 1,
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
              />
            </div>
            <div>
              <label
                htmlFor="item-slot-select"
                className="block text-[11px] text-[var(--ink-dim)] mb-1"
              >
                Equip Slot
              </label>
              <select
                id="item-slot-select"
                value={itemForm.slot}
                onChange={(e) =>
                  setItemForm((f) => ({
                    ...f,
                    slot: e.target.value as EquipSlot | "",
                  }))
                }
                className="w-full px-2 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
              >
                <option value="">None (Carried)</option>
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor="item-note-input"
              className="block text-[11px] text-[var(--ink-dim)] mb-1"
            >
              Note
            </label>
            <input
              id="item-note-input"
              type="text"
              value={itemForm.note}
              onChange={(e) =>
                setItemForm((f) => ({ ...f, note: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-xs text-[var(--ink)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowItemForm(false)}
              className="px-2.5 py-1 rounded text-xs border border-[var(--line)] text-[var(--ink-dim)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded text-xs bg-[var(--brass)] text-[var(--bg)] font-medium"
            >
              {editingItemId ? "Save" : "Add"}
            </button>
          </div>
        </form>
      )}

      {state.inventory.length === 0 ? (
        <p className="text-xs text-[var(--ink-faint)] py-4 text-center">
          Your pack is empty.
        </p>
      ) : (
        <div className="space-y-2">
          {state.inventory.map((item) => {
            const equippedSlot = SLOTS.find((s) => state.equipment[s] === item.id);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--ink)]">
                      {item.name}
                      {item.qty > 1 && (
                        <span className="ml-1.5 font-mono-tab text-[var(--ink-dim)]">
                          ×{item.qty}
                        </span>
                      )}
                    </div>
                    {equippedSlot && (
                      <div className="text-[10px] text-[var(--teal)] mt-0.5">
                        Equipped in {SLOT_LABELS[equippedSlot]}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.slot && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleEquipItem(item)}
                        className="px-2 py-0.5 rounded border border-[var(--line)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--teal)] hover:border-[var(--teal)]"
                      >
                        {equippedSlot ? "Unequip" : "Equip"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditItem(item)}
                      aria-label={`Edit ${item.name}`}
                      className="p-1 text-[var(--ink-faint)] hover:text-[var(--ink)]"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => deleteItem(item.id)}
                      aria-label={`Delete ${item.name}`}
                      className="p-1 text-[var(--ink-faint)] hover:text-[var(--rose)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {item.note && (
                  <p className="text-[11px] text-[var(--ink-dim)] mt-1.5 leading-snug">
                    {item.note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
