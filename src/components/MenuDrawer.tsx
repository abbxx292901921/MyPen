import React, { useRef } from "react";
import {
  Boxes,
  Download,
  FileJson,
  HardDrive,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { SaveLibraryPanel } from "./SaveLibraryPanel";
import type {
  AppSettings,
  SaveProgress,
  WorldDefinition,
} from "../engine/types";

interface MenuDrawerProps {
  open: boolean;
  onClose: () => void;
  saves: SaveProgress[];
  worlds: WorldDefinition[];
  activeSaveId: string;
  settings: AppSettings;
  storageInfo: {
    persisted: boolean | null;
    usageBytes: number | null;
    quotaBytes: number | null;
  };
  canInstallPwa: boolean;
  isStandalonePwa: boolean;
  onPromptInstallPwa: () => Promise<boolean>;
  onSwitchSave: (saveId: string) => Promise<void>;
  onCreateNewSaveInWorld: (worldId: string) => Promise<void>;
  onDuplicateSave: (saveId: string) => Promise<void>;
  onRenameSave: (saveId: string, nextName: string) => Promise<void>;
  onDeleteSave: (saveId: string) => Promise<void>;
  onExportSave: () => void;
  onExportWorld: () => void;
  onImportFile: (file: File) => void;
  onOpenSettings: () => void;
  onOpenArchitect: () => void;
  onOpenAssetDebug: () => void;
  onRestartScenario: () => Promise<void>;
  onToggleSetting: (key: keyof AppSettings["toggles"]) => void;
  onClearAllData: () => Promise<void>;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  open,
  onClose,
  saves,
  worlds,
  activeSaveId,
  settings,
  storageInfo,
  canInstallPwa,
  isStandalonePwa,
  onPromptInstallPwa,
  onSwitchSave,
  onCreateNewSaveInWorld,
  onDuplicateSave,
  onRenameSave,
  onDeleteSave,
  onExportSave,
  onExportWorld,
  onImportFile,
  onOpenSettings,
  onOpenArchitect,
  onOpenAssetDebug,
  onRestartScenario,
  onToggleSetting,
  onClearAllData,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmClear, setConfirmClear] = React.useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="MyPen menu and library"
    >
      <div className="w-full max-w-[390px] h-full bg-[var(--panel)] border-r border-[var(--line)] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)]">
          <div>
            <h2 className="font-literary text-lg text-[var(--ink)]">MyPen × Aurora</h2>
            <p className="text-[11px] text-[var(--ink-faint)]">
              Local-first stories, worlds & cartography
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="p-1.5 rounded text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto mypen-scroll p-4 space-y-5">
          {/* Primary actions */}
          <section className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--brass)]"
            >
              <SlidersHorizontal className="w-4 h-4 text-[var(--brass)]" aria-hidden="true" />
              <span>AI & Display</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenArchitect();
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--brass)]/50 bg-[var(--brass-soft)] text-xs text-[var(--brass)] hover:border-[var(--brass)]"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>World Architect</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAssetDebug();
              }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
            >
              <Boxes className="w-4 h-4" aria-hidden="true" />
              <span>Asset Debug</span>
            </button>
          </section>

          {/* Saves & Worlds Library */}
          <SaveLibraryPanel
            saves={saves}
            worlds={worlds}
            activeSaveId={activeSaveId}
            onSwitchSave={onSwitchSave}
            onCreateNewSaveInWorld={onCreateNewSaveInWorld}
            onDuplicateSave={onDuplicateSave}
            onRenameSave={onRenameSave}
            onDeleteSave={onDeleteSave}
            onCloseDrawer={onClose}
          />

          {/* Import / Export */}
          <section aria-label="Import and export" className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              Backup & Transfer
            </h3>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportFile(file);
                  onClose();
                }
                e.target.value = "";
              }}
            />
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={onExportSave}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--brass)]"
              >
                <span className="flex items-center gap-2">
                  <Download className="w-3.5 h-3.5 text-[var(--brass)]" aria-hidden="true" />
                  <span>Export Save & World Bundle (JSON)</span>
                </span>
              </button>
              <button
                type="button"
                onClick={onExportWorld}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--brass)]"
              >
                <span className="flex items-center gap-2">
                  <FileJson className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                  <span>Export World Canon Only (JSON)</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] text-xs text-[var(--ink)] hover:border-[var(--brass)]"
              >
                <span className="flex items-center gap-2">
                  <Upload className="w-3.5 h-3.5 text-[var(--brass)]" aria-hidden="true" />
                  <span>Import Save, World, or Character JSON</span>
                </span>
              </button>
            </div>
            <p className="text-[11px] text-[var(--ink-faint)]">
              Exports strip API keys and endpoint credentials automatically.
            </p>
          </section>

          {/* Director & Play Toggles */}
          <section aria-label="Director and interface rules" className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              Play & Rules
            </h3>
            <div className="space-y-1.5">
              {(
                [
                  ["dontSpeakForMe", "Never speak or act for protagonist"],
                  ["chatty", "Aurora asides & sensory cadence"],
                  ["dice", "App-controlled 5e d20 checks"],
                  ["stats", "Show Attributes & Skills"],
                  ["healthBar", "Show Health bar"],
                  ["weather", "Show Weather in header"],
                  ["continueButton", "Show Continue button"],
                  ["italicUser", "Italicize player turns"],
                  ["tacticalEncounter", "Optional Pokémon-style tactical encounters"],
                ] as Array<[keyof AppSettings["toggles"], string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg bg-[var(--bg-2)] border border-[var(--line-soft)] text-xs cursor-pointer"
                >
                  <span className="text-[var(--ink-dim)]">{label}</span>
                  <input
                    type="checkbox"
                    checked={settings.toggles[key]}
                    onChange={() => onToggleSetting(key)}
                    className="accent-[var(--brass)]"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* PWA & Storage Health */}
          <section aria-label="Offline storage and app install" className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Local Storage & Install</span>
            </h3>
            <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 text-[11px] text-[var(--ink-dim)] space-y-1.5">
              <div>
                Persistent storage:{" "}
                <strong className="text-[var(--ink)]">
                  {storageInfo.persisted === true
                    ? "Granted"
                    : storageInfo.persisted === false
                      ? "Best-effort (export backups regularly)"
                      : "Checking"}
                </strong>
              </div>
              {storageInfo.usageBytes !== null && (
                <div>
                  Used{" "}
                  <span className="font-mono-tab">
                    {formatBytes(storageInfo.usageBytes)}
                  </span>
                  {storageInfo.quotaBytes !== null &&
                    ` of ${formatBytes(storageInfo.quotaBytes)}`}
                </div>
              )}
              {canInstallPwa && !isStandalonePwa && (
                <button
                  type="button"
                  onClick={() => onPromptInstallPwa()}
                  className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[var(--brass)] text-[var(--brass)] text-xs"
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Install MyPen App</span>
                </button>
              )}
              {!canInstallPwa && !isStandalonePwa && (
                <p className="text-[var(--ink-faint)]">
                  On iOS Safari, tap Share then Add to Home Screen for standalone offline play.
                </p>
              )}
            </div>
          </section>

          {/* Reset Actions */}
          <section className="pt-2 border-t border-[var(--line-soft)] space-y-2">
            <button
              type="button"
              onClick={async () => {
                await onRestartScenario();
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:text-[var(--ink)] hover:border-[var(--brass)]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restart Current Scenario</span>
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--rose)]/40 text-xs text-[var(--rose)] hover:bg-[var(--rose)]/10"
              >
                Clear All Local Data
              </button>
            ) : (
              <div className="rounded-lg border border-[var(--rose)] bg-[var(--bg-2)] p-2.5 text-xs space-y-2">
                <p className="text-[var(--rose)]">
                  Erase all local saves, custom worlds, assets, and drafts?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 rounded border border-[var(--line)] text-[var(--ink-dim)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmClear(false);
                      await onClearAllData();
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded bg-[var(--rose)] text-white"
                  >
                    Erase Everything
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
