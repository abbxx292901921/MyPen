import React from "react";
import { Menu, Map as MapIcon, BookOpen, Columns2, WifiOff } from "lucide-react";
import { activeProviderBadge } from "../engine/llm";
import { phaseFor } from "../engine/state";
import type { AppSettings, SaveProgress } from "../engine/types";

export type WorkspaceView = "story" | "map" | "split";

interface HeaderBarProps {
  state: SaveProgress;
  settings: AppSettings;
  isOnline: boolean;
  viewMode: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  onOpenMenu: () => void;
  onOpenSettings: () => void;
  onOpenMobilePanel: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  state,
  settings,
  isOnline,
  viewMode,
  onChangeView,
  onOpenMenu,
  onOpenSettings,
  onOpenMobilePanel,
}) => {
  const phase = phaseFor(state.clock.minutes);
  const subParts = [state.worldMeta.place, phase];
  if (settings.toggles.weather && state.weather) {
    subParts.push(state.weather);
  }
  const badge = activeProviderBadge(settings);
  const isOfflineDemo = settings.mock || settings.preset === "offline";
  const hpPct = Math.max(
    0,
    Math.min(100, (state.health.current / Math.max(1, state.health.max)) * 100),
  );

  return (
    <header className="shrink-0 border-b border-[var(--line-soft)] bg-[var(--bg)]">
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 py-2 sm:py-2.5">
        {/* Left: Menu + Current Location */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[calc(100%-80px)] sm:basis-auto">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open menu"
            className="grid place-items-center w-9 h-9 shrink-0 rounded-lg border border-transparent text-[var(--ink-dim)] hover:border-[var(--line)] hover:text-[var(--ink)] transition-colors"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <h1 className="font-literary text-base sm:text-[17px] leading-tight text-[var(--ink)] truncate">
              {state.location}
            </h1>
            <div className="text-[11px] text-[var(--ink-faint)] truncate mt-0.5">
              {subParts.join(" · ")}
            </div>
          </div>
        </div>

        {/* Mobile Sheet button on first row */}
        <button
          type="button"
          onClick={onOpenMobilePanel}
          className="sm:hidden px-3 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)] whitespace-nowrap shrink-0"
        >
          Sheet
        </button>

        {/* Center: View Switcher (Story / Atlas & Map / Split) */}
        <nav
          aria-label="Workspace view"
          className="flex items-center gap-1 p-1 rounded-lg bg-[var(--panel)] border border-[var(--line-soft)] shrink-0"
        >
          <button
            type="button"
            onClick={() => onChangeView("story")}
            aria-pressed={viewMode === "story"}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              viewMode === "story"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Story</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView("map")}
            aria-pressed={viewMode === "map"}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              viewMode === "map"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Map</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView("split")}
            aria-pressed={viewMode === "split"}
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              viewMode === "split"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Split</span>
          </button>
        </nav>

        {/* Right: Active Provider/Model Badge + Clock + Tablet Sheet Button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto sm:ml-0">
          {!isOnline && (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[var(--brass)]"
              title="Browser is currently offline"
            >
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline</span>
            </span>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            data-testid="active-model-badge"
            aria-label={`Active provider and model: ${badge}. Open connection settings.`}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium whitespace-nowrap max-w-[165px] truncate transition-colors ${
              isOfflineDemo
                ? "border-[var(--brass)]/50 bg-[var(--brass-soft)] text-[var(--brass)] hover:border-[var(--brass)]"
                : "border-[var(--teal)]/50 bg-[var(--panel)] text-[var(--teal)] hover:border-[var(--teal)]"
            }`}
          >
            {badge}
          </button>

          <div className="hidden lg:block font-mono-tab text-[11px] text-[var(--ink-faint)] whitespace-nowrap">
            Day {state.clock.day} · Turn {state.turn}
          </div>

          <button
            type="button"
            onClick={onOpenMobilePanel}
            className="hidden sm:inline-flex lg:hidden px-3 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)] whitespace-nowrap shrink-0"
          >
            Sheet
          </button>
        </div>
      </div>

      {/* Health bar strip */}
      {settings.toggles.healthBar && (
        <div className="flex items-center gap-3 px-4 sm:px-5 py-1.5 border-t border-[var(--line-soft)] bg-[var(--bg)]">
          <span className="text-[10px] font-medium tracking-wider uppercase text-[var(--teal)] shrink-0">
            Health
          </span>
          <div
            className="relative flex-1 h-1.5 rounded-full bg-[var(--panel-2)] overflow-hidden"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${hpPct}%`,
                background: "linear-gradient(90deg, #3f9c7c, #7bd7b7)",
              }}
            />
          </div>
          <span className="font-mono-tab text-[11px] text-[var(--teal)] shrink-0">
            {state.health.current}/{state.health.max}
          </span>
        </div>
      )}
    </header>
  );
};
