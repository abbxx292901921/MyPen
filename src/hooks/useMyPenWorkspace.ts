import { useCallback, useEffect, useRef, useState } from "react";
import { ACTIVE_SAVE_KEY, GENERATOR_VERSION } from "../engine/config";
import { buildWorldGraphFromCustomMap } from "../engine/continentGen";
import { expandWorldChunkContent } from "../engine/worldExpansion";
import { buildWorldChunkGraphAndRegionBiomeGrid, verifyWorldChunkGraph } from "../engine/worldGraph";
import { createHollowHourWorld, DEMO_OPENING } from "../engine/demoWorld";
import {
  canDeleteSaveSlot,
  duplicateSaveSlot,
  selectSaveSlotOnBoot,
} from "../engine/saveSlots";
import {
  cleanText,
  regenerateId,
  slugify,
  stripSecretsFromSettings,
  validateCharacterImport,
  validateImageUploadFile,
  validateSaveImport,
  validateWorldImport,
  type CharacterImportPreview,
  type ValidatedSaveImport,
} from "../engine/security";
import { bumpWorldVersion, clone, createInitialProgress, hydrateProgress } from "../engine/state";
import { findNearestWalkableTile, generateTileMapFromPlan, hashString } from "../engine/tileMapGen";
import type { TurnTokenManager } from "../engine/turnController";
import type { PendingImportPayload } from "../components/ImportPreviewModal";
import {
  clearAllData,
  clearMessages,
  commitSaveBundleAtomic,
  deleteSave,
  listMessages,
  listSaves,
  listWorlds,
  openDB,
  putAsset,
  putSave,
  putWorld,
  renameSaveAtomic,
  requestPersistentStorage,
} from "../services/db";
import type {
  AppSettings,
  ArchitectDraft,
  AtlasNode,
  ContinentGridData,
  SaveProgress,
  TranscriptMessage,
  WorldDefinition,
} from "../engine/types";

export const INITIAL_SUGGESTIONS = [
  "Look at Mara Voss",
  "Examine the sealed letter",
  "Step to the window and check the street",
];

function readActiveSavePointer(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SAVE_KEY);
  } catch {
    return null;
  }
}

function writeActiveSavePointer(saveId: string): void {
  try {
    localStorage.setItem(ACTIVE_SAVE_KEY, saveId);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function nextSaveNodeId(
  save: SaveProgress,
  plan: { atlasNodeId: string | null },
): string | null {
  if (save.currentNodeId) return save.currentNodeId;
  return plan.atlasNodeId;
}

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function useMyPenWorkspace({
  settings,
  busy,
  tokenMgrRef,
  showToast,
}: {
  settings: AppSettings;
  busy: boolean;
  tokenMgrRef: React.MutableRefObject<TurnTokenManager>;
  showToast: (message: string, tone?: "info" | "warn" | "error") => void;
}) {
  const [worlds, setWorlds] = useState<WorldDefinition[]>([]);
  const [saves, setSaves] = useState<SaveProgress[]>([]);
  const [activeWorld, setActiveWorld] = useState<WorldDefinition | null>(null);
  const [activeSave, setActiveSave] = useState<SaveProgress | null>(null);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [bootReady, setBootReady] = useState(false);
  const [pendingImport, setPendingImport] =
    useState<PendingImportPayload | null>(null);
  const [storageInfo, setStorageInfo] = useState<{
    persisted: boolean | null;
    usageBytes: number | null;
    quotaBytes: number | null;
  }>({ persisted: null, usageBytes: null, quotaBytes: null });

  const lastStampRef = useRef<number>(Date.now());

  const nextTimestamp = useCallback((existing?: TranscriptMessage[]) => {
    const maxLoaded = (existing || []).reduce(
      (max, m) => Math.max(max, m.createdAt || 0),
      0,
    );
    const next = Math.max(Date.now(), lastStampRef.current + 1, maxLoaded + 1);
    lastStampRef.current = next;
    return next;
  }, []);

  const loadWorkspace = useCallback(async (preferredSaveId?: string) => {
    await openDB();
    let worldRows = await listWorlds();
    if (worldRows.length === 0) {
      const demo = createHollowHourWorld();
      await putWorld(demo);
      worldRows = [demo];
    }

    let saveRows = await listSaves();
    if (saveRows.length === 0) {
      const world = worldRows[0];
      const initialSave = createInitialProgress(world);
      const openingMsg: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: initialSave.id,
        role: "narrator",
        text: DEMO_OPENING,
        createdAt: Date.now(),
        suggestions: INITIAL_SUGGESTIONS,
        stateBefore: clone(initialSave),
        stateAfter: clone(initialSave),
      };
      await commitSaveBundleAtomic({
        world,
        save: initialSave,
        messages: [openingMsg],
      });
      saveRows = [initialSave];
    }

    const pointerId = preferredSaveId ?? readActiveSavePointer();
    const chosenSaveRaw =
      selectSaveSlotOnBoot(saveRows, pointerId) || saveRows[0];
    writeActiveSavePointer(chosenSaveRaw.id);

    const matchingWorld =
      worldRows.find((w) => w.id === chosenSaveRaw.worldId) || worldRows[0];
    const chosenSave = hydrateProgress(chosenSaveRaw, matchingWorld);
    const msgs = await listMessages(chosenSave.id);
    lastStampRef.current = Math.max(
      Date.now(),
      ...msgs.map((m) => m.createdAt || 0),
    );

    setWorlds(worldRows);
    setSaves(saveRows);
    setActiveWorld(matchingWorld);
    setActiveSave(chosenSave);
    setMessages(msgs);
    setBootReady(true);
  }, []);

  useEffect(() => {
    loadWorkspace().catch((err) => {
      showToast(
        err instanceof Error ? err.message : "Failed to open local database.",
        "error",
      );
    });
    requestPersistentStorage().then(setStorageInfo).catch(() => {});
  }, [loadWorkspace, showToast]);

  const persistSaveAndCache = useCallback(async (nextSave: SaveProgress) => {
    const stamped = { ...nextSave, updatedAt: Date.now() };
    await putSave(stamped);
    setActiveSave(stamped);
    setSaves((prev) => {
      const others = prev.filter((s) => s.id !== stamped.id);
      return [stamped, ...others];
    });
    return stamped;
  }, []);

  const persistWorldAndCache = useCallback(
    async (nextWorld: WorldDefinition) => {
      await putWorld(nextWorld);
      setActiveWorld(nextWorld);
      setWorlds((prev) =>
        prev.map((w) => (w.id === nextWorld.id ? nextWorld : w)),
      );
      setActiveSave((prev) => {
        if (!prev || prev.worldId !== nextWorld.id) return prev;
        const syncedMeta = {
          id: nextWorld.id,
          title: nextWorld.title,
          place: nextWorld.place,
          premise: nextWorld.premise,
          tone: nextWorld.tone,
        };
        const updatedSave: SaveProgress = {
          ...prev,
          worldMeta: syncedMeta,
        };
        void putSave(updatedSave).catch(() => {});
        return updatedSave;
      });
    },
    [],
  );

  const updateActiveState = useCallback(
    async (updater: (prev: SaveProgress) => SaveProgress) => {
      if (!activeSave || busy) return;
      const next = updater(activeSave);
      await persistSaveAndCache(next);
    },
    [activeSave, busy, persistSaveAndCache],
  );

  const switchSaveSlot = useCallback(
    async (saveId: string) => {
      if (busy) return;
      tokenMgrRef.current.invalidate();
      await loadWorkspace(saveId);
    },
    [busy, loadWorkspace, tokenMgrRef],
  );

  const createNewSaveInWorld = useCallback(
    async (worldId: string) => {
      const world = worlds.find((w) => w.id === worldId);
      if (!world || busy) return;
      tokenMgrRef.current.invalidate();
      const fresh = createInitialProgress(world);
      const countInWorld = saves.filter((s) => s.worldId === world.id).length;
      fresh.name =
        countInWorld > 0 ? `${world.title} (${countInWorld + 1})` : world.title;

      const opening: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: fresh.id,
        role: "narrator",
        text:
          world.id === "the-hollow-hour"
            ? DEMO_OPENING
            : `${world.premise}\n\n${fresh.protagonist.name} arrives at ${world.place}.`,
        createdAt: nextTimestamp([]),
        suggestions:
          world.id === "the-hollow-hour"
            ? INITIAL_SUGGESTIONS
            : [`Look around ${world.place}`],
        stateBefore: clone(fresh),
        stateAfter: clone(fresh),
      };
      await commitSaveBundleAtomic({ save: fresh, messages: [opening] });
      await loadWorkspace(fresh.id);
      showToast(`Started fresh slot in ${world.title}.`, "info");
    },
    [busy, loadWorkspace, nextTimestamp, saves, showToast, tokenMgrRef, worlds],
  );

  const duplicateSaveSlotById = useCallback(
    async (saveId: string) => {
      if (busy) return;
      const source = saves.find((s) => s.id === saveId);
      if (!source) return;
      const sourceMessages =
        activeSave?.id === saveId ? messages : await listMessages(saveId);
      const duplicated = duplicateSaveSlot(source, sourceMessages);
      await commitSaveBundleAtomic({
        save: duplicated.save,
        messages: duplicated.messages,
      });
      // Keep current active save pointer unchanged so duplicate does not accidentally overwrite active progress
      const refreshedSaves = await listSaves();
      setSaves(refreshedSaves);
      showToast(`Duplicated "${duplicated.save.name}".`, "info");
    },
    [activeSave?.id, busy, messages, saves, showToast],
  );

  const renameSaveSlotById = useCallback(
    async (saveId: string, nextName: string) => {
      const updated = await renameSaveAtomic(saveId, nextName);
      if (!updated) return;
      setSaves((prev) => prev.map((s) => (s.id === saveId ? updated : s)));
      if (activeSave?.id === saveId) {
        setActiveSave((prev) =>
          prev ? { ...prev, name: updated.name, updatedAt: updated.updatedAt } : prev,
        );
      }
      showToast(`Renamed save slot to "${updated.name}".`, "info");
    },
    [activeSave?.id, showToast],
  );

  const deleteSaveSlotById = useCallback(
    async (saveId: string) => {
      if (!activeSave) return;
      const check = canDeleteSaveSlot(saves, saveId, activeSave.id);
      if (!check.allowed) {
        showToast(check.reason || "Cannot delete this save slot.", "warn");
        return;
      }
      await deleteSave(saveId);
      await loadWorkspace(activeSave.id);
      showToast("Deleted save slot.", "info");
    },
    [activeSave, loadWorkspace, saves, showToast],
  );

  const handleExportSave = useCallback(() => {
    if (!activeSave || !activeWorld) return;
    const payload = {
      format: "mypen-bundle",
      exportedAt: new Date().toISOString(),
      world: activeWorld,
      save: activeSave,
      messages,
      settingsSnapshot: stripSecretsFromSettings(settings),
    };
    downloadJson(
      `mypen-${activeSave.protagonist.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "save"}.json`,
      payload,
    );
    showToast("Exported save bundle (API keys stripped).", "info");
  }, [activeSave, activeWorld, messages, settings, showToast]);

  const handleExportWorld = useCallback(() => {
    if (!activeWorld) return;
    downloadJson(`mypen-world-${activeWorld.id}.json`, {
      format: "mypen-world",
      exportedAt: new Date().toISOString(),
      world: activeWorld,
    });
    showToast("Exported world canon JSON.", "info");
  }, [activeWorld, showToast]);

  const handleImportFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (parsed.format === "mypen-save" || parsed.format === "mypen-bundle") {
          const validated = validateSaveImport(parsed, hydrateProgress);
          setPendingImport({ kind: "save", data: validated });
        } else if (
          parsed.format === "mypen-world" ||
          parsed.atlasNodes ||
          (parsed.world && typeof parsed.world === "object")
        ) {
          const worldSrc =
            parsed.world && typeof parsed.world === "object"
              ? parsed.world
              : parsed;
          const validated = validateWorldImport(worldSrc);
          setPendingImport({ kind: "world", data: validated });
        } else {
          const preview = validateCharacterImport(parsed);
          setPendingImport({ kind: "character", data: preview });
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not parse import file.",
          "error",
        );
      }
    },
    [showToast],
  );

  const handleConfirmSaveImport = useCallback(
    async (data: ValidatedSaveImport) => {
      if (busy) return;
      tokenMgrRef.current.invalidate();
      await commitSaveBundleAtomic({
        world: data.world,
        save: data.save,
        messages: data.messages,
      });
      await loadWorkspace(data.save.id);
      showToast("Imported save bundle safely.", "info");
    },
    [busy, loadWorkspace, showToast, tokenMgrRef],
  );

  const handleConfirmWorldImport = useCallback(
    async (world: WorldDefinition) => {
      if (busy) return;
      tokenMgrRef.current.invalidate();
      const freshSave = createInitialProgress(world);
      const openingMsg: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: freshSave.id,
        role: "narrator",
        text: `${world.premise}\n\n${freshSave.protagonist.name} arrives at ${world.place}.`,
        createdAt: nextTimestamp([]),
        suggestions: [`Look around ${world.place}`, "Check the local notices"],
        stateBefore: clone(freshSave),
        stateAfter: clone(freshSave),
      };
      await commitSaveBundleAtomic({
        world,
        save: freshSave,
        messages: [openingMsg],
      });
      await loadWorkspace(freshSave.id);
      showToast(`Imported world "${world.title}".`, "info");
    },
    [busy, loadWorkspace, nextTimestamp, showToast, tokenMgrRef],
  );

  const handleConfirmCharacterImport = useCallback(
    async (
      preview: CharacterImportPreview,
      importAs: "protagonist" | "npc",
      portraitFile?: File | null,
    ) => {
      if (!activeSave || busy) return;
      let portraitAssetId: string | null = null;
      if (portraitFile) {
        const check = validateImageUploadFile(portraitFile);
        if (!check.ok) {
          showToast(check.reason, "warn");
          return;
        }
        portraitAssetId = `portrait-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        await putAsset({
          id: portraitAssetId,
          mimeType: portraitFile.type,
          name: portraitFile.name,
          blob: portraitFile,
          createdAt: Date.now(),
        });
      }

      if (importAs === "protagonist") {
        const next: SaveProgress = {
          ...activeSave,
          protagonist: {
            ...preview.protagonist,
            portraitAssetId:
              portraitAssetId ?? activeSave.protagonist.portraitAssetId ?? null,
          },
          attributes: { ...preview.attributes },
          skills:
            preview.skills.length > 0 ? [...preview.skills] : activeSave.skills,
          inventory:
            preview.inventory.length > 0
              ? [...preview.inventory]
              : activeSave.inventory,
        };
        await persistSaveAndCache(next);
        showToast(`Updated protagonist to ${preview.protagonist.name}.`, "info");
      } else {
        const npc = {
          ...preview.npcRecord,
          locationId: activeSave.currentNodeId,
          mapId: activeSave.currentMapId,
          portraitAssetId,
        };
        await persistSaveAndCache({
          ...activeSave,
          npcs: [...activeSave.npcs, npc],
        });
        showToast(`Added ${npc.name} to cast NPCs.`, "info");
      }
    },
    [activeSave, busy, persistSaveAndCache, showToast],
  );

  const handleLaunchArchitectWorld = useCallback(
    async ({
      world,
      draft,
      openingProse,
    }: {
      world: WorldDefinition;
      draft: ArchitectDraft;
      openingProse: string;
    }) => {
      tokenMgrRef.current.invalidate();
      const freshSave = createInitialProgress(world);
      freshSave.protagonist = clone(draft.seed.protagonist);
      freshSave.attributes = clone(draft.seed.attributes);
      freshSave.skills = clone(draft.seed.skills);
      freshSave.recap = world.premise;
      const openingMsg: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: freshSave.id,
        role: "narrator",
        text: openingProse,
        createdAt: nextTimestamp([]),
        suggestions: [
          `Take in ${world.place}`,
          "Check local rumors",
          "Inspect the nearby landmark",
        ],
        stateBefore: clone(freshSave),
        stateAfter: clone(freshSave),
      };
      await commitSaveBundleAtomic({
        world,
        save: freshSave,
        messages: [openingMsg],
      });
      await loadWorkspace(freshSave.id);
      showToast(`Launched "${world.title}".`, "info");
    },
    [loadWorkspace, nextTimestamp, showToast, tokenMgrRef],
  );

  const handleStartCampaignOnCustomMap = useCallback(
    async ({
      title,
      place,
      premise,
      grid,
      pois,
    }: {
      title: string;
      place: string;
      premise?: string;
      grid: ContinentGridData;
      pois: AtlasNode[];
    }) => {
      if (busy) return;
      tokenMgrRef.current.invalidate();
      const safeTitle = cleanText(title, 100, "Custom Realm");
      const safePlace = cleanText(place, 100, pois[0]?.name || "Custom Haven");
      const safePremise = cleanText(
        premise,
        360,
        `An original frontier charted across ${safePlace}.`,
      );
      const seedInfo = {
        title: safeTitle,
        place: safePlace,
        premise: safePremise,
        tone: "grounded adventure",
        scale: "regional" as const,
        themes: "exploration, cartography",
        mapStyle: "coastal" as const,
      };
      const built = buildWorldGraphFromCustomMap({
        grid,
        pois,
        seedInfo,
      });
      const worldId = `${slugify(safeTitle)}-${Date.now().toString(36).slice(-4)}`;
      const startNode = built.nodes[0];
      const newWorld: WorldDefinition = {
        id: worldId,
        version: 1,
        title: safeTitle,
        place: safePlace,
        premise: safePremise,
        tone: seedInfo.tone,
        generatorVersion: GENERATOR_VERSION,
        seed: hashString(safeTitle),
        director: {
          name: "Aurora",
          title: "Campaign Director",
          style: "grounded cartographic fantasy",
          voiceNote: "Observant, tactile, and faithful to the player's charted world.",
        },
        startingLocationId: startNode?.id || "haven",
        startingMapId: startNode?.mapId || `${startNode?.id || "haven"}-ext`,
        atlasNodes: built.nodes,
        routes: built.routes,
        mapPlans: built.mapPlans,
        lore: built.lore,
        npcTemplates: [],
        questTemplates: [],
        mapMode: "custom",
        continentGrid: built.grid,
      };
      const expandedWorld = expandWorldChunkContent(newWorld);
      const finalWorld: WorldDefinition = {
        ...expandedWorld,
        id: newWorld.id,
        seed: newWorld.seed,
        mapMode: "custom",
      };
      const freshSave = createInitialProgress(finalWorld);
      freshSave.recap = newWorld.premise;
      const openingMsg: TranscriptMessage = {
        id: regenerateId("msg"),
        saveId: freshSave.id,
        role: "narrator",
        text: `${newWorld.premise}\n\n${freshSave.protagonist.name} stands at the edge of ${startNode?.name || newWorld.place}, fresh ink still drying on the regional chart.`,
        createdAt: nextTimestamp([]),
        suggestions: [
          `Look around ${startNode?.name || newWorld.place}`,
          "Inspect local roads on the atlas",
          "Ask Aurora about nearby landmarks",
        ],
        stateBefore: clone(freshSave),
        stateAfter: clone(freshSave),
      };
      await commitSaveBundleAtomic({
        world: finalWorld,
        save: freshSave,
        messages: [openingMsg],
      });
      await loadWorkspace(freshSave.id);
      showToast(`Started campaign on custom map "${newWorld.title}".`, "info");
    },
    [busy, loadWorkspace, nextTimestamp, showToast, tokenMgrRef],
  );

  const handleRestartScenario = useCallback(async () => {
    if (!activeSave || !activeWorld || busy) return;
    tokenMgrRef.current.invalidate();
    const fresh = createInitialProgress(activeWorld);
    fresh.id = activeSave.id;
    fresh.name = activeSave.name;
    await clearMessages(fresh.id);
    const opening: TranscriptMessage = {
      id: regenerateId("msg"),
      saveId: fresh.id,
      role: "narrator",
      text:
        activeWorld.id === "the-hollow-hour"
          ? DEMO_OPENING
          : `${activeWorld.premise}\n\n${fresh.protagonist.name} arrives at ${activeWorld.place}.`,
      createdAt: nextTimestamp([]),
      suggestions:
        activeWorld.id === "the-hollow-hour"
          ? INITIAL_SUGGESTIONS
          : [`Look around ${activeWorld.place}`],
      stateBefore: clone(fresh),
      stateAfter: clone(fresh),
    };
    await commitSaveBundleAtomic({ save: fresh, messages: [opening] });
    await loadWorkspace(fresh.id);
    showToast("Scenario restarted cleanly.", "info");
  }, [activeSave, activeWorld, busy, loadWorkspace, nextTimestamp, showToast, tokenMgrRef]);

  const handleRebuildDemoTerrain = useCallback(async () => {
    if (!activeSave || !activeWorld || busy) return;
    if (activeWorld.id !== "the-hollow-hour") {
      showToast("Rebuild demo terrain is currently only available for the Hollow Hour demo.", "warn");
      return;
    }
    if (activeSave.journey) {
      showToast("Finish or cancel the active journey before rebuilding terrain.", "warn");
      return;
    }
    tokenMgrRef.current.invalidate();

    const source = createHollowHourWorld();
    const expanded = expandWorldChunkContent({
      ...source,
      id: activeWorld.id,
      lore: [...activeWorld.lore, ...source.lore.filter((entry) => !activeWorld.lore.some((old) => old.id === entry.id))],
    });

    const nextWorld: WorldDefinition = {
      ...activeWorld,
      mapPlans: expanded.mapPlans,
      continentGrid: expanded.continentGrid,
      chunkAtlas: expanded.chunkAtlas,
      atlasNodes: expanded.atlasNodes,
      routes: expanded.routes,
      startingLocationId: expanded.startingLocationId,
      startingMapId: expanded.startingMapId,
      geographySpec: expanded.geographySpec,
      npcTemplates: activeWorld.npcTemplates,
      questTemplates: activeWorld.questTemplates,
      customBackgroundAssetId: activeWorld.customBackgroundAssetId,
      mapMode: activeWorld.mapMode,
      worldSeed: activeWorld.worldSeed,
      version: activeWorld.version + 1,
      generatorVersion: GENERATOR_VERSION,
    };

    const { chunkGraph, regionBiomeGrid } = buildWorldChunkGraphAndRegionBiomeGrid(nextWorld);
    nextWorld.chunkGraph = chunkGraph;
    nextWorld.regionBiomeGrid = regionBiomeGrid;
    const graphIssues = verifyWorldChunkGraph(chunkGraph, nextWorld.mapPlans);
    if (graphIssues.length > 0) {
      showToast(`Terrain rebuilt with ${graphIssues.length} chunk warnings.`, "warn");
    }

    const targetPlan =
      nextWorld.mapPlans[activeSave.currentMapId] ||
      nextWorld.mapPlans[nextWorld.startingMapId] ||
      Object.values(nextWorld.mapPlans)[0];
    if (!targetPlan) {
      showToast("Rebuild failed: no map plans available.", "error");
      return;
    }
    const patched = activeSave.mapPatches[targetPlan.id] || [];
    const rebuiltMap = generateTileMapFromPlan(targetPlan, patched);
    const safePos = findNearestWalkableTile(rebuiltMap, activeSave.playerPos);

    const nextSave: SaveProgress = {
      ...activeSave,
      worldId: nextWorld.id,
      currentMapId: targetPlan.id,
      currentNodeId:
        targetPlan.atlasNodeId ?? nextSaveNodeId(activeSave, targetPlan) ?? "",
      playerPos: safePos,
      location: targetPlan.name,
      mapPatches: { ...activeSave.mapPatches },
    };

    await commitSaveBundleAtomic({ world: nextWorld, save: nextSave, messages: [] });
    await loadWorkspace(nextSave.id);
    showToast("Demo terrain rebuilt in place. Story, cast, loot, and discoveries were kept.", "info");
  }, [activeSave, activeWorld, busy, loadWorkspace, showToast, tokenMgrRef]);

  const handleClearAllData = useCallback(async () => {
    tokenMgrRef.current.invalidate();
    await clearAllData();
    try {
      localStorage.removeItem(ACTIVE_SAVE_KEY);
    } catch {
      // Ignore storage errors
    }
    await loadWorkspace();
    showToast("Cleared local storage and restored Hollow Hour starter.", "info");
  }, [loadWorkspace, showToast, tokenMgrRef]);

  return {
    worlds,
    saves,
    activeWorld,
    activeSave,
    setActiveSave,
    messages,
    setMessages,
    bootReady,
    storageInfo,
    pendingImport,
    setPendingImport,
    nextTimestamp,
    loadWorkspace,
    persistSaveAndCache,
    persistWorldAndCache,
    updateActiveState,
    switchSaveSlot,
    createNewSaveInWorld,
    duplicateSaveSlotById,
    renameSaveSlotById,
    deleteSaveSlotById,
    handleExportSave,
    handleExportWorld,
    handleImportFile,
    handleConfirmSaveImport,
    handleConfirmWorldImport,
    handleConfirmCharacterImport,
    handleLaunchArchitectWorld,
    handleStartCampaignOnCustomMap,
    handleRestartScenario,
    handleRebuildDemoTerrain,
    handleClearAllData,
  };
}
