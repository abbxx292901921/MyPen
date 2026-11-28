import { cleanText, regenerateId } from "./security";
import { clone } from "./state";
import type { SaveProgress, TranscriptMessage, WorldDefinition } from "./types";

export function selectSaveSlotOnBoot(
  saves: SaveProgress[],
  storedActiveSaveId?: string | null,
): SaveProgress | null {
  if (!Array.isArray(saves) || saves.length === 0) return null;
  if (storedActiveSaveId) {
    const exact = saves.find((s) => s.id === storedActiveSaveId);
    if (exact) return exact;
  }
  return saves[0];
}

export function canDeleteSaveSlot(
  saves: SaveProgress[],
  targetSaveId: string,
  activeSaveId: string,
): { allowed: boolean; reason?: string } {
  if (targetSaveId === activeSaveId) {
    return {
      allowed: false,
      reason: "Switch to another save slot before deleting the active slot.",
    };
  }
  if (saves.length <= 1) {
    return {
      allowed: false,
      reason: "At least one save slot must remain.",
    };
  }
  return { allowed: true };
}

export function renameSaveSlot(
  save: SaveProgress,
  nextName: string,
): SaveProgress {
  const cleaned = cleanText(nextName, 80);
  if (!cleaned) {
    throw new Error("Save slot name cannot be empty.");
  }
  return {
    ...save,
    name: cleaned,
    updatedAt: Date.now(),
  };
}

export function duplicateSaveSlot(
  sourceSave: SaveProgress,
  sourceMessages: TranscriptMessage[],
  customName?: string,
): { save: SaveProgress; messages: TranscriptMessage[] } {
  const now = Date.now();
  const newSaveId = regenerateId("save");
  const baseName = cleanText(customName, 80) || `${sourceSave.name} (Copy)`.slice(0, 80);

  const newSave: SaveProgress = {
    ...clone(sourceSave),
    id: newSaveId,
    name: baseName,
    createdAt: now,
    updatedAt: now,
  };

  const newMessages: TranscriptMessage[] = sourceMessages.map((msg, idx) => {
    const cloned = clone(msg);
    cloned.id = regenerateId("msg");
    cloned.saveId = newSaveId;
    cloned.createdAt = msg.createdAt || now + idx;
    if (cloned.stateBefore) cloned.stateBefore.id = newSaveId;
    if (cloned.stateAfter) cloned.stateAfter.id = newSaveId;
    return cloned;
  });

  if (newSave.pendingCheck) {
    newSave.pendingCheck = null;
  }

  return { save: newSave, messages: newMessages };
}

export function groupSavesByWorld(
  saves: SaveProgress[],
  worlds: WorldDefinition[],
): Array<{ world: WorldDefinition; saves: SaveProgress[] }> {
  const groups: Array<{ world: WorldDefinition; saves: SaveProgress[] }> = [];
  const usedIds = new Set<string>();

  for (const world of worlds) {
    const worldSaves = saves
      .filter((s) => s.worldId === world.id)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (worldSaves.length > 0) {
      groups.push({ world, saves: worldSaves });
      for (const s of worldSaves) usedIds.add(s.id);
    } else {
      groups.push({ world, saves: [] });
    }
  }

  // Fallback bucket for saves referencing an unknown worldId
  const orphans = saves.filter((s) => !usedIds.has(s.id));
  if (orphans.length > 0 && groups.length > 0) {
    groups[0].saves.push(...orphans);
  }

  return groups;
}
