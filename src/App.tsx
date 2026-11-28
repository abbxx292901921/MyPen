import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS, PROSE_SIZES, SETTINGS_KEY } from "./engine/config";
import { sanitizeEndpointUrl } from "./engine/security";
import { clone } from "./engine/state";
import { TurnTokenManager } from "./engine/turnController";
import {
  registerServiceWorker,
  useOnlineStatus,
  usePWAInstall,
} from "./services/pwa";
import { useMyPenWorkspace } from "./hooks/useMyPenWorkspace";
import { useTurnRunner } from "./hooks/useTurnRunner";
import { useMapActions } from "./hooks/useMapActions";
import { HeaderBar, type WorkspaceView } from "./components/HeaderBar";
import { StoryFeed } from "./components/StoryFeed";
import { ComposerBar } from "./components/ComposerBar";
import { MapStudio } from "./components/MapStudio";
import { SidePanel, type PanelTab } from "./components/SidePanel";
import { MenuDrawer } from "./components/MenuDrawer";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { ImportPreviewModal } from "./components/ImportPreviewModal";
import { ArchitectWizardModal } from "./components/ArchitectWizardModal";
import { AssetDebugModal } from "./components/AssetDebugModal";
import { TacticalEncounterModal } from "./components/TacticalEncounterModal";
import { NarrativeEncounterCard } from "./components/NarrativeEncounterCard";
import type { AppSettings } from "./engine/types";

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return clone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      endpoint:
        sanitizeEndpointUrl(parsed.endpoint) || DEFAULT_SETTINGS.endpoint,
      toggles: {
        ...DEFAULT_SETTINGS.toggles,
        ...(parsed.toggles || {}),
      },
      display: {
        ...DEFAULT_SETTINGS.display,
        ...(parsed.display || {}),
      },
    };
  } catch {
    return clone(DEFAULT_SETTINGS);
  }
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [busy, setBusy] = useState(false);

  const [viewMode, setViewMode] = useState<WorkspaceView>("story");
  const [panelTab, setPanelTab] = useState<PanelTab>("sheet");
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [architectOpen, setArchitectOpen] = useState(false);
  const [assetDebugOpen, setAssetDebugOpen] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    tone: "info" | "warn" | "error";
  } | null>(null);

  const isOnline = useOnlineStatus();
  const pwaInstall = usePWAInstall();
  const tokenMgrRef = useRef(new TurnTokenManager());

  const showToast = useCallback(
    (message: string, tone: "info" | "warn" | "error" = "info") => {
      setToast({ message, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors on settings
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.display.theme;
    document.documentElement.style.setProperty(
      "--prose-size",
      PROSE_SIZES[settings.display.proseSize] || "18px",
    );
    document.body.classList.toggle("reduce-motion", !settings.toggles.motion);
  }, [settings]);

  useEffect(() => {
    registerServiceWorker();
  }, []);

  const workspace = useMyPenWorkspace({
    settings,
    busy,
    tokenMgrRef,
    showToast,
  });

  const turnRunner = useTurnRunner({
    settings,
    busy,
    setBusy,
    activeSave: workspace.activeSave,
    activeWorld: workspace.activeWorld,
    messages: workspace.messages,
    setMessages: workspace.setMessages,
    nextTimestamp: workspace.nextTimestamp,
    persistSaveAndCache: workspace.persistSaveAndCache,
    persistWorldAndCache: workspace.persistWorldAndCache,
    showToast,
    onOpenSettings: () => setSettingsOpen(true),
    tokenMgrRef,
  });

  const mapActions = useMapActions({
    activeSave: workspace.activeSave,
    setActiveSave: workspace.setActiveSave,
    activeWorld: workspace.activeWorld,
    busy,
    viewMode,
    setViewMode,
    setMobilePanelOpen,
    persistSaveAndCache: workspace.persistSaveAndCache,
    persistWorldAndCache: workspace.persistWorldAndCache,
    runTurn: turnRunner.runTurn,
    showToast,
  });

  const activeTacticalEncounter =
    settings.toggles.tacticalEncounter &&
    workspace.activeSave?.activeEncounter?.tactical
      ? workspace.activeSave.activeEncounter
      : null;

  // Escape closes the topmost modal / drawer cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (activeTacticalEncounter) {
        void mapActions.handleCloseTacticalToNarrative();
      } else if (workspace.pendingImport) {
        workspace.setPendingImport(null);
      } else if (architectOpen) {
        setArchitectOpen(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (menuOpen) {
        setMenuOpen(false);
      } else if (mobilePanelOpen) {
        setMobilePanelOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTacticalEncounter,
    architectOpen,
    mapActions,
    menuOpen,
    mobilePanelOpen,
    settingsOpen,
    workspace,
  ]);

  if (!workspace.bootReady || !workspace.activeSave || !workspace.activeWorld) {
    return (
      <div className="h-screen grid place-items-center bg-[var(--bg)] text-[var(--ink-dim)] text-sm">
        Opening MyPen…
      </div>
    );
  }

  const { activeSave, activeWorld, messages, worlds, saves, storageInfo } =
    workspace;

  return (
    <div className="h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)] overflow-hidden">
      <HeaderBar
        state={activeSave}
        settings={settings}
        isOnline={isOnline}
        viewMode={viewMode}
        onChangeView={setViewMode}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenMobilePanel={() => setMobilePanelOpen(true)}
      />

      {/* Toast notification banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-2 text-xs border-b flex items-center justify-between gap-3 ${
            toast.tone === "error"
              ? "bg-[var(--rose)]/15 border-[var(--rose)]/40 text-[var(--rose)]"
              : toast.tone === "warn"
                ? "bg-[var(--brass-soft)] border-[var(--brass)]/40 text-[var(--brass)]"
                : "bg-[var(--panel)] border-[var(--line-soft)] text-[var(--ink-dim)]"
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split / Story / Map Workspace */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {(viewMode === "story" || viewMode === "split") && (
          <div
            className={`flex flex-col min-w-0 min-h-0 flex-1 ${
              viewMode === "split" ? "border-r border-[var(--line-soft)]" : ""
            }`}
          >
            <StoryFeed
              messages={messages}
              state={activeSave}
              settings={settings}
              busy={busy}
              streamRaw={turnRunner.streamRaw}
              pendingCheck={turnRunner.pendingCheck}
              onSelectSuggestion={(s) => void turnRunner.runTurn(s)}
              onEditMessage={turnRunner.handleEditMessage}
              onDeleteMessage={turnRunner.handleDeleteMessage}
              onResolvePendingCheck={turnRunner.handleResolvePendingCheck}
            />

            <NarrativeEncounterCard
              encounter={activeSave.activeEncounter}
              locationLabel={
                activeWorld.routes.find(
                  (r) => r.id === activeSave.activeEncounter?.locationId,
                )?.name ||
                activeWorld.atlasNodes.find(
                  (n) => n.id === activeSave.activeEncounter?.locationId,
                )?.name ||
                activeSave.location
              }
              tacticalEnabled={settings.toggles.tacticalEncounter}
              busy={busy}
              onResolve={(outcome) =>
                void mapActions.handleResolveNarrativeEncounter(outcome)
              }
              onAskAurora={mapActions.handleAskAurora}
              onOpenTactical={() => void mapActions.handleStartTacticalSkirmish()}
              onDismiss={() => void mapActions.handleDismissEncounter()}
            />

            <ComposerBar
              protagonistName={activeSave.protagonist.name}
              composerText={turnRunner.composerText}
              busy={busy}
              canUndo={messages.length > 1}
              pendingCheck={turnRunner.pendingCheck}
              settings={settings}
              onChangeText={turnRunner.setComposerText}
              onSubmitTurn={turnRunner.runTurn}
              onStop={turnRunner.handleStop}
              onUndoLastTurn={turnRunner.handleUndoLastTurn}
              onStartTacticalSkirmish={mapActions.handleStartTacticalSkirmish}
            />
          </div>
        )}

        {(viewMode === "map" || viewMode === "split") && (
          <section
            aria-label="Atlas and walkable maps"
            className="flex-1 min-w-0 min-h-0 flex flex-col"
          >
            {viewMode === "map" && (
              <NarrativeEncounterCard
                encounter={activeSave.activeEncounter}
                locationLabel={
                  activeWorld.routes.find(
                    (r) => r.id === activeSave.activeEncounter?.locationId,
                  )?.name ||
                  activeWorld.atlasNodes.find(
                    (n) => n.id === activeSave.activeEncounter?.locationId,
                  )?.name ||
                  activeSave.location
                }
                tacticalEnabled={settings.toggles.tacticalEncounter}
                busy={busy}
                onResolve={(outcome) =>
                  void mapActions.handleResolveNarrativeEncounter(outcome)
                }
                onAskAurora={mapActions.handleAskAurora}
                onOpenTactical={() =>
                  void mapActions.handleStartTacticalSkirmish()
                }
                onDismiss={() => void mapActions.handleDismissEncounter()}
              />
            )}

            <MapStudio
              world={activeWorld}
              state={activeSave}
              reduceMotion={!settings.toggles.motion}
              directorOverlay={settings.toggles.directorMapOverlay}
              theme={settings.display.theme}
              onToggleDirectorOverlay={() =>
                updateSettings({
                  ...settings,
                  toggles: {
                    ...settings.toggles,
                    directorMapOverlay: !settings.toggles.directorMapOverlay,
                  },
                })
              }
              onUpdateWorld={workspace.persistWorldAndCache}
              onMovePlayer={mapActions.handleMovePlayer}
              onWarpToMap={mapActions.handleWarpToMap}
              onStartJourney={mapActions.handleStartJourney}
              onAdvanceJourney={mapActions.handleAdvanceJourney}
              onStepOffRoad={mapActions.handleStepOffRoad}
              onLookAround={mapActions.handleLookAround}
              onMakeCamp={mapActions.handleMakeCamp}
              onAskAurora={mapActions.handleAskAurora}
              onTalkNpc={mapActions.handleTalkNpc}
              onInspectPoi={mapActions.handleInspectPoi}
            />
          </section>
        )}

        <SidePanel
          state={activeSave}
          world={activeWorld}
          settings={settings}
          busy={busy}
          isMobileDrawerOpen={mobilePanelOpen}
          activeTab={panelTab}
          onChangeTab={setPanelTab}
          onCloseMobileDrawer={() => setMobilePanelOpen(false)}
          onUpdateState={workspace.updateActiveState}
          onUpdateWorld={workspace.persistWorldAndCache}
          onAskAurora={mapActions.handleAskAurora}
          onFocusMapNode={(nodeId) => {
            setMobilePanelOpen(false);
            if (viewMode === "story") setViewMode("map");
            const node = activeWorld.atlasNodes.find((n) => n.id === nodeId);
            if (node?.mapId && activeWorld.mapPlans[node.mapId]) {
              const plan = activeWorld.mapPlans[node.mapId];
              void mapActions.handleWarpToMap(
                plan.id,
                plan.spawn.x,
                plan.spawn.y,
                node.name,
                node.id,
              );
            }
          }}
        />
      </main>

      {/* Drawers & Modals */}
      <MenuDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        saves={saves}
        worlds={worlds}
        activeSaveId={activeSave.id}
        settings={settings}
        storageInfo={storageInfo}
        canInstallPwa={pwaInstall.isInstallable}
        isStandalonePwa={pwaInstall.isInstalled}
        onPromptInstallPwa={pwaInstall.install}
        onSwitchSave={workspace.switchSaveSlot}
        onCreateNewSaveInWorld={workspace.createNewSaveInWorld}
        onDuplicateSave={workspace.duplicateSaveSlotById}
        onRenameSave={workspace.renameSaveSlotById}
        onDeleteSave={workspace.deleteSaveSlotById}
        onExportSave={workspace.handleExportSave}
        onExportWorld={workspace.handleExportWorld}
        onImportFile={workspace.handleImportFile}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenArchitect={() => setArchitectOpen(true)}
        onOpenAssetDebug={() => setAssetDebugOpen(true)}
        onRestartScenario={workspace.handleRestartScenario}
        onToggleSetting={(key) =>
          updateSettings({
            ...settings,
            toggles: {
              ...settings.toggles,
              [key]: !settings.toggles[key],
            },
          })
        }
        onClearAllData={workspace.handleClearAllData}
      />

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={updateSettings}
      />

      <ImportPreviewModal
        pending={workspace.pendingImport}
        onCancel={() => workspace.setPendingImport(null)}
        onConfirmSave={workspace.handleConfirmSaveImport}
        onConfirmWorld={workspace.handleConfirmWorldImport}
        onConfirmCharacter={workspace.handleConfirmCharacterImport}
      />

      <ArchitectWizardModal
        open={architectOpen}
        settings={settings}
        onClose={() => setArchitectOpen(false)}
        onLaunchWorld={workspace.handleLaunchArchitectWorld}
      />

      {assetDebugOpen && (
        <AssetDebugModal
          onClose={() => setAssetDebugOpen(false)}
          world={activeWorld}
          state={activeSave}
          onCommitPhase2={async (nextWorld, nextState) => {
            await workspace.persistWorldAndCache(nextWorld);
            await workspace.persistSaveAndCache(nextState);
          }}
        />
      )}

      <TacticalEncounterModal
        encounter={activeTacticalEncounter}
        state={activeSave}
        onMove={mapActions.handleTacticalMove}
        onAction={mapActions.handleTacticalAction}
        onCloseToNarrative={() => void mapActions.handleCloseTacticalToNarrative()}
      />
    </div>
  );
}
