import React, { useMemo } from "react";
import { Backpack, BookMarked, Compass, User, X } from "lucide-react";
import { SheetTab } from "./panel/SheetTab";
import { PackTab } from "./panel/PackTab";
import { QuestsTab } from "./panel/QuestsTab";
import { LoreTab } from "./panel/LoreTab";
import type {
  AppSettings,
  SaveProgress,
  WorldDefinition,
} from "../engine/types";

export type PanelTab = "sheet" | "pack" | "quests" | "lore";

interface SidePanelProps {
  state: SaveProgress;
  world: WorldDefinition;
  settings: AppSettings;
  busy: boolean;
  isMobileDrawerOpen: boolean;
  activeTab: PanelTab;
  onChangeTab: (tab: PanelTab) => void;
  onCloseMobileDrawer: () => void;
  onUpdateState: (updater: (prev: SaveProgress) => SaveProgress) => Promise<void>;
  onUpdateWorld: (nextWorld: WorldDefinition) => Promise<void>;
  onAskAurora: (topic: string) => void;
  onFocusMapNode: (nodeId: string) => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  state,
  world,
  settings,
  busy,
  isMobileDrawerOpen,
  activeTab,
  onChangeTab,
  onCloseMobileDrawer,
  onUpdateState,
  onUpdateWorld,
  onAskAurora,
  onFocusMapNode,
}) => {
  const activeQuestCount = useMemo(
    () => state.quests.filter((q) => q.status !== "complete").length,
    [state.quests],
  );

  const panelBody = (
    <div className="flex flex-col h-full bg-[var(--panel)] text-[var(--ink)]">
      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-[var(--line-soft)] px-2 pt-2 gap-1">
        <div
          role="tablist"
          aria-label="Character and world panels"
          className="flex items-center gap-0.5 flex-1 min-w-0 overflow-x-auto"
        >
          {(
            [
              { id: "sheet", label: "Sheet", icon: User },
              { id: "pack", label: `Pack (${state.inventory.length})`, icon: Backpack },
              { id: "quests", label: `Quests (${activeQuestCount})`, icon: Compass },
              { id: "lore", label: `Lore (${world.lore.length})`, icon: BookMarked },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(t.id)}
                className={`flex items-center gap-1 px-2 py-2 text-[11px] font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "border-[var(--brass)] text-[var(--brass)]"
                    : "border-transparent text-[var(--ink-dim)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onCloseMobileDrawer}
          aria-label="Close character panel"
          className="lg:hidden p-1.5 rounded text-[var(--ink-dim)] hover:text-[var(--ink)]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto mypen-scroll p-3.5 space-y-4">
        {activeTab === "sheet" && (
          <SheetTab
            state={state}
            world={world}
            settings={settings}
            busy={busy}
            onUpdateState={onUpdateState}
            onAskAurora={onAskAurora}
          />
        )}
        {activeTab === "pack" && (
          <PackTab state={state} busy={busy} onUpdateState={onUpdateState} />
        )}
        {activeTab === "quests" && (
          <QuestsTab
            state={state}
            world={world}
            busy={busy}
            activeQuestCount={activeQuestCount}
            onUpdateState={onUpdateState}
            onFocusMapNode={onFocusMapNode}
          />
        )}
        {activeTab === "lore" && (
          <LoreTab
            state={state}
            world={world}
            busy={busy}
            onAskAurora={onAskAurora}
            onFocusMapNode={onFocusMapNode}
            onUpdateWorld={onUpdateWorld}
          />
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="Character and world panel"
        className="hidden lg:flex w-[350px] shrink-0 border-l border-[var(--line-soft)] flex-col overflow-hidden"
      >
        {panelBody}
      </aside>

      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/60"
          role="dialog"
          aria-modal="true"
          aria-label="Character and world panel"
        >
          <div className="w-full max-w-[360px] h-full shadow-2xl border-l border-[var(--line)]">
            {panelBody}
          </div>
        </div>
      )}
    </>
  );
};
