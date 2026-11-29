import React, { useState } from "react";
import { CheckCircle2, RefreshCw, X, AlertTriangle } from "lucide-react";
import { PROVIDER_PRESETS } from "../engine/config";
import { fetchModels, testConnection } from "../engine/llm";
import type { AppSettings, ProviderPresetId } from "../engine/types";
import { AssetDebug } from "./AssetDebug";

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  onClose,
  settings,
  onSaveSettings,
}) => {
  const [models, setModels] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [statusError, setStatusError] = useState<boolean>(false);
  const [testing, setTesting] = useState(false);
  const [assetDebugOpen, setAssetDebugOpen] = useState(false);

  if (!open) return null;

  const selectPreset = (presetId: ProviderPresetId) => {
    const preset = PROVIDER_PRESETS[presetId];
    setStatusMsg("");
    setStatusError(false);
    setModels([]);
    onSaveSettings({
      ...settings,
      preset: presetId,
      mock: presetId === "offline",
      endpoint: preset.endpoint || settings.endpoint,
      model: preset.defaultModel,
    });
  };

  const handleFetchModels = async () => {
    setTesting(true);
    setStatusMsg("");
    setStatusError(false);
    try {
      const list = await fetchModels(settings);
      setModels(list);
      setStatusMsg(
        list.length
          ? `Loaded ${list.length} models.`
          : "Endpoint responded, but no models list was returned.",
      );
      if (list.length > 0 && !list.includes(settings.model)) {
        onSaveSettings({ ...settings, model: list[0] });
      }
    } catch (err) {
      setStatusError(true);
      setStatusMsg(err instanceof Error ? err.message : "Could not load models.");
    } finally {
      setTesting(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg("");
    setStatusError(false);
    try {
      const res = await testConnection(settings);
      if (res.models.length > 0) setModels(res.models);
      setStatusMsg(res.message);
    } catch (err) {
      setStatusError(true);
      setStatusMsg(err instanceof Error ? err.message : "Connection test failed.");
    } finally {
      setTesting(false);
    }
  };

  const currentPreset = PROVIDER_PRESETS[settings.preset] || PROVIDER_PRESETS.custom;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="Provider and display settings"
    >
      <div className="w-full max-w-[430px] h-full bg-[var(--panel)] border-l border-[var(--line)] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)]">
          <div>
            <h2 className="font-literary text-lg text-[var(--ink)]">
              Director & Display
            </h2>
            <p className="text-[11px] text-[var(--ink-faint)]">
              Keys stay only in this browser. Failed live calls never fake success.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto mypen-scroll p-4 space-y-5">
          {/* Provider Presets */}
          <section aria-label="Provider presets" className="space-y-2.5">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              Director Provider
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(["offline", "nvidia", "openrouter", "custom"] as ProviderPresetId[]).map(
                (id) => {
                  const p = PROVIDER_PRESETS[id];
                  const active = settings.preset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectPreset(id)}
                      aria-pressed={active}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                        active
                          ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]"
                          : "border-[var(--line-soft)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <div className="font-medium">{p.shortLabel}</div>
                      <div className="text-[10px] opacity-80 truncate mt-0.5">
                        {id === "offline" ? "Local demo" : p.requiresKey ? "API key" : "Local/custom"}
                      </div>
                    </button>
                  );
                },
              )}
            </div>
            <p className="text-[11px] text-[var(--ink-dim)]">{currentPreset.description}</p>
          </section>

          {/* Endpoint + Key + Model when not offline */}
          {settings.preset !== "offline" && (
            <section aria-label="Connection configuration" className="space-y-3">
              <div>
                <label
                  htmlFor="settings-endpoint-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  OpenAI-Compatible Base URL
                </label>
                <input
                  id="settings-endpoint-input"
                  type="url"
                  value={settings.endpoint}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, endpoint: e.target.value, mock: false })
                  }
                  placeholder="https://integrate.api.nvidia.com/v1"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)] font-mono-tab"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-apikey-input"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Bearer API Key {currentPreset.requiresKey ? "(Required)" : "(Optional for local servers)"}
                </label>
                <input
                  id="settings-apikey-input"
                  type="password"
                  autoComplete="off"
                  value={settings.apiKey}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, apiKey: e.target.value, mock: false })
                  }
                  placeholder={
                    settings.preset === "custom" ? "Optional Bearer key" : "Paste key here"
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="settings-model-input"
                    className="text-[11px] text-[var(--ink-dim)]"
                  >
                    Model ID
                  </label>
                  <button
                    type="button"
                    disabled={testing}
                    onClick={handleFetchModels}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--brass)] hover:underline disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Fetch /models</span>
                  </button>
                </div>

                {models.length > 0 && (
                  <div className="mb-2">
                    <label htmlFor="settings-model-picker" className="sr-only">
                      Select fetched model
                    </label>
                    <select
                      id="settings-model-picker"
                      value={models.includes(settings.model) ? settings.model : ""}
                      onChange={(e) => {
                        if (e.target.value) {
                          onSaveSettings({ ...settings, model: e.target.value, mock: false });
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
                    >
                      <option value="">Choose from fetched models…</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <input
                  id="settings-model-input"
                  type="text"
                  value={settings.model}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, model: e.target.value, mock: false })
                  }
                  placeholder={currentPreset.defaultModel}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)] font-mono-tab"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="settings-temp-input"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Temperature (0–2)
                  </label>
                  <input
                    id="settings-temp-input"
                    type="number"
                    step={0.1}
                    min={0}
                    max={2}
                    value={settings.temperature}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onSaveSettings({
                        ...settings,
                        temperature: Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 0,
                      });
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)] font-mono-tab"
                  />
                </div>
                <div>
                  <label
                    htmlFor="settings-maxtokens-input"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Max Tokens
                  </label>
                  <input
                    id="settings-maxtokens-input"
                    type="number"
                    step={100}
                    min={256}
                    max={8192}
                    value={settings.maxTokens}
                    onChange={(e) =>
                      onSaveSettings({
                        ...settings,
                        maxTokens: Number(e.target.value) || 1400,
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-xs text-[var(--ink)] font-mono-tab"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTest}
                  className="px-3 py-2 rounded-lg border border-[var(--brass)] text-xs text-[var(--brass)] hover:bg-[var(--brass-soft)] disabled:opacity-50"
                >
                  {testing ? "Testing…" : "Test Connection"}
                </button>
              </div>
            </section>
          )}

          {settings.preset === "offline" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTest}
                className="px-3 py-2 rounded-lg border border-[var(--brass)] text-xs text-[var(--brass)] hover:bg-[var(--brass-soft)]"
              >
                Verify Offline Director
              </button>
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className={`rounded-lg border p-2.5 text-xs flex items-start gap-2 ${
                statusError
                  ? "border-[var(--rose)]/60 bg-[var(--rose)]/10 text-[var(--rose)]"
                  : "border-[var(--teal)]/60 bg-[var(--teal)]/10 text-[var(--teal)]"
              }`}
            >
              {statusError ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Display & Accessibility */}
          <section aria-label="Display and accessibility" className="space-y-3 pt-2 border-t border-[var(--line-soft)]">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
              Reading & Map Display
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[11px] text-[var(--ink-dim)] mb-1">Theme</span>
                <div className="flex gap-1.5">
                  {(["ink", "paper"] as const).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      onClick={() =>
                        onSaveSettings({
                          ...settings,
                          display: { ...settings.display, theme },
                        })
                      }
                      aria-pressed={settings.display.theme === theme}
                      className={`flex-1 px-2.5 py-1.5 rounded border text-xs capitalize ${
                        settings.display.theme === theme
                          ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]"
                          : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
                      }`}
                    >
                      {theme}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] text-[var(--ink-dim)] mb-1">
                  Prose Size
                </span>
                <div className="flex gap-1.5">
                  {(["sm", "md", "lg"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        onSaveSettings({
                          ...settings,
                          display: { ...settings.display, proseSize: sz },
                        })
                      }
                      aria-pressed={settings.display.proseSize === sz}
                      className={`flex-1 px-2 py-1.5 rounded border text-xs uppercase ${
                        settings.display.proseSize === sz
                          ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]"
                          : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line-soft)] text-xs cursor-pointer">
              <span className="text-[var(--ink-dim)]">Animations & smooth scrolling</span>
              <input
                type="checkbox"
                checked={settings.toggles.motion}
                onChange={() =>
                  onSaveSettings({
                    ...settings,
                    toggles: { ...settings.toggles, motion: !settings.toggles.motion },
                  })
                }
                className="accent-[var(--brass)]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line-soft)] text-xs cursor-pointer">
              <span className="text-[var(--ink-dim)]">
                Show Director-only secrets on Atlas
              </span>
              <input
                type="checkbox"
                checked={settings.toggles.directorMapOverlay}
                onChange={() =>
                  onSaveSettings({
                    ...settings,
                    toggles: {
                      ...settings.toggles,
                      directorMapOverlay: !settings.toggles.directorMapOverlay,
                    },
                  })
                }
                className="accent-[var(--brass)]"
              />
            </label>

            <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line-soft)] text-xs cursor-pointer">
              <span className="text-[var(--ink-dim)]">
                Optional tactical encounter grid (Pokémon-style)
              </span>
              <input
                type="checkbox"
                checked={settings.toggles.tacticalEncounter}
                onChange={() =>
                  onSaveSettings({
                    ...settings,
                    toggles: {
                      ...settings.toggles,
                      tacticalEncounter: !settings.toggles.tacticalEncounter,
                    },
                  })
                }
                className="accent-[var(--brass)]"
              />
            </label>

            <div className="pt-1">
              <button
                type="button"
                data-testid="open-asset-debug-btn"
                onClick={() => setAssetDebugOpen(true)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] hover:bg-[var(--bg-3)] border border-[var(--line-soft)] text-xs text-left text-[var(--ink)] flex items-center justify-between transition"
              >
                <span>Inspect Verified Tile &amp; Sprite Swatches (AssetDebug)</span>
                <span className="text-[11px] text-[var(--brass)]">Open</span>
              </button>
            </div>
          </section>
        </div>
      </div>
      <AssetDebug open={assetDebugOpen} onClose={() => setAssetDebugOpen(false)} />
    </div>
  );
};
