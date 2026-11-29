import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Download,
  ImagePlus,
  RefreshCw,
  Rocket,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  ATTR_LABELS,
  ATTRS,
  DND_5E_STANDARD_ARRAY,
} from "../engine/config";
import {
  canonizeArchitectDraft,
  createInitialArchitectDraft,
  generateArchitectStage,
  runArchitectStageLive,
  validateArchitectDraft,
} from "../engine/architect";
import {
  cloneContinentGrid,
  CONTINENT_CELL_H,
  CONTINENT_CELL_W,
  CONTINENT_HEIGHT,
  CONTINENT_WIDTH,
  createBlankContinentGrid,
  serializeCustomMapExport,
  validateCustomMapImport,
} from "../engine/continentGen";
import {
  drawContinentTerrainSpec,
  pickContinentLandmarkTile,
  pickContinentRoadTile,
  pickContinentTerrainTile,
} from "../engine/kenneyCatalog";
import { activeProviderBadge } from "../engine/llm";
import { cleanText, slugify, validateImageUploadFile } from "../engine/security";
import { useKenneyAssets } from "../services/kenneyAssets";
import { getArchitectDraft, getAsset, putArchitectDraft, putAsset } from "../services/db";
import type {
  AppSettings,
  ArchitectDraft,
  AtlasNode,
  AttrKey,
  ContinentGridData,
  ContinentTerrain,
  LandmarkStampKind,
  MapMode,
  RouteDefinition,
  WorldDefinition,
} from "../engine/types";

type WizardBrush =
  | { kind: "terrain"; terrain: ContinentTerrain }
  | { kind: "road"; erase?: boolean }
  | { kind: "landmark"; landmark: LandmarkStampKind | "erase" }
  | { kind: "add-poi" };

const WIZARD_TERRAINS: readonly ContinentTerrain[] = [
  "grass",
  "sand",
  "stone",
  "snow",
  "dirt",
  "autumn",
  "water",
];

const WIZARD_LANDMARKS: readonly LandmarkStampKind[] = [
  "castle",
  "igloo",
  "trees",
  "crystals",
  "mushrooms",
];

const WIZARD_TERRAIN_COLOR: Record<ContinentTerrain, string> = {
  water: "#163448",
  grass: "#355e3b",
  sand: "#b89f6d",
  stone: "#5d646b",
  snow: "#cbd8de",
  dirt: "#7a5e44",
  autumn: "#8c5738",
};

function createStarterCustomIsland(): {
  grid: ContinentGridData;
  pois: AtlasNode[];
} {
  const grid = createBlankContinentGrid("water", true);
  for (let y = 4; y < 12; y += 1) {
    for (let x = 5; x < 20; x += 1) {
      grid.terrain[y][x] = x > 14 ? "autumn" : "grass";
    }
  }
  for (let x = 7; x <= 16; x += 1) {
    grid.roads[8][x] = true;
  }
  grid.landmarks.push(
    { x: 7, y: 8, kind: "castle", variant: 0 },
    { x: 16, y: 8, kind: "trees", variant: 1 },
  );
  const pois: AtlasNode[] = [
    {
      id: "custom-haven",
      name: "Starter Haven",
      kind: "town",
      parentId: null,
      mapId: "custom-haven-ext",
      x: 7 * CONTINENT_CELL_W + CONTINENT_CELL_W / 2,
      y: 8 * CONTINENT_CELL_H + CONTINENT_CELL_H / 2,
      visibility: "discovered",
      summary: "The starting harbor and crossroads of your custom continent.",
      services: ["Inn & Hearth", "Provisioner"],
      loreIds: [],
      hydrated: true,
    },
    {
      id: "eastern-outpost",
      name: "Eastern Watch",
      kind: "settlement",
      parentId: null,
      mapId: "eastern-outpost-ext",
      x: 16 * CONTINENT_CELL_W + CONTINENT_CELL_W / 2,
      y: 8 * CONTINENT_CELL_H + CONTINENT_CELL_H / 2,
      visibility: "discovered",
      summary: "An outer frontier lookout along the eastern road.",
      services: ["Watchpost"],
      loreIds: [],
      hydrated: false,
    },
  ];
  return { grid, pois };
}

interface ArchitectWizardModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onLaunchWorld: (args: {
    world: WorldDefinition;
    draft: ArchitectDraft;
    openingProse: string;
  }) => Promise<void>;
}

const STAGES = [
  { id: 1, title: "Seed & 5e Hero" },
  { id: 2, title: "World Bible" },
  { id: 3, title: "Atlas & Tile Maps" },
  { id: 4, title: "Quests & Hooks" },
  { id: 5, title: "Review, Edit & Audit" },
  { id: 6, title: "Cartographic Frame" },
  { id: 7, title: "Opening Scene" },
];

const VISIBILITY_OPTIONS: AtlasNode["visibility"][] = [
  "discovered",
  "rumored",
  "hidden",
  "director-only",
];

const DANGER_OPTIONS: RouteDefinition["danger"][] = ["low", "moderate", "high"];

export const ArchitectWizardModal: React.FC<ArchitectWizardModalProps> = ({
  open,
  settings,
  onClose,
  onLaunchWorld,
}) => {
  const [draft, setDraft] = useState<ArchitectDraft>(createInitialArchitectDraft);
  const [stage, setStage] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [generationMode, setGenerationMode] = useState<"live" | "offline">(() =>
    settings.mock || settings.preset === "offline" ? "offline" : "live",
  );
  const [stageError, setStageError] = useState<{
    stage: number;
    message: string;
  } | null>(null);
  const [artworkPreviewUrl, setArtworkPreviewUrl] = useState<string | null>(
    null,
  );
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [wizardBrush, setWizardBrush] = useState<WizardBrush>({
    kind: "terrain",
    terrain: "grass",
  });
  const [customStatus, setCustomStatus] = useState<string | null>(null);
  const artworkUploadRef = useRef<HTMLInputElement | null>(null);
  const wizardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wizardImportRef = useRef<HTMLInputElement | null>(null);
  const kenneyAssets = useKenneyAssets();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setStageError(null);
    setArtworkError(null);
    setGenerationMode(
      settings.mock || settings.preset === "offline" ? "offline" : "live",
    );
    getArchitectDraft()
      .then((saved) => {
        if (!active || !saved) return;
        setDraft(saved);
        setStage(saved.activeStage || 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, settings.mock, settings.preset]);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    if (!open || !draft.customBackgroundAssetId) {
      setArtworkPreviewUrl(null);
      return;
    }
    getAsset(draft.customBackgroundAssetId)
      .then((rec) => {
        if (!active || !rec) return;
        objUrl = URL.createObjectURL(rec.blob);
        setArtworkPreviewUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [open, draft.customBackgroundAssetId]);

  const effectiveMapMode: MapMode = draft.mapMode || "ai-designed";
  const customGrid = useMemo(
    () => draft.customContinent || createBlankContinentGrid("water", true),
    [draft.customContinent],
  );
  const customPois = useMemo(
    () => draft.atlas?.nodes || [],
    [draft.atlas?.nodes],
  );

  // Redraw Wizard Custom Map Painter Canvas when in stage 1 + custom mode
  useEffect(() => {
    if (!open || stage !== 1 || effectiveMapMode !== "custom") return;
    const canvas = wizardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mapAtlas = kenneyAssets.sheets.mapAtlas;
    const atlasW = CONTINENT_WIDTH * CONTINENT_CELL_W;
    const atlasH = CONTINENT_HEIGHT * CONTINENT_CELL_H;
    ctx.fillStyle = "#122636";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(canvas.width / atlasW, canvas.height / atlasH);
    ctx.imageSmoothingEnabled = true;

    for (let gy = 0; gy < customGrid.height; gy += 1) {
      for (let gx = 0; gx < customGrid.width; gx += 1) {
        const dx = gx * CONTINENT_CELL_W;
        const dy = gy * CONTINENT_CELL_H;
        const cell = customGrid.terrain[gy]?.[gx] ?? "water";

        if (mapAtlas) {
          const tSpec = pickContinentTerrainTile(customGrid.terrain, gx, gy);
          drawContinentTerrainSpec(
            ctx,
            mapAtlas,
            tSpec,
            dx,
            dy,
            CONTINENT_CELL_W,
            CONTINENT_CELL_H,
          );
          const roadSpec = pickContinentRoadTile(customGrid.roads, gx, gy);
          if (roadSpec) {
            ctx.drawImage(
              mapAtlas,
              roadSpec.rect.x,
              roadSpec.rect.y,
              roadSpec.rect.w,
              roadSpec.rect.h,
              dx,
              dy,
              CONTINENT_CELL_W,
              CONTINENT_CELL_H,
            );
          }
        } else {
          ctx.fillStyle = WIZARD_TERRAIN_COLOR[cell];
          ctx.fillRect(dx, dy, CONTINENT_CELL_W, CONTINENT_CELL_H);
          if (customGrid.roads[gy]?.[gx]) {
            ctx.fillStyle = "#d9a65c";
            ctx.fillRect(dx + 12, dy + 12, 16, 16);
          }
        }
      }
    }

    for (const lm of customGrid.landmarks) {
      const dx = lm.x * CONTINENT_CELL_W;
      const dy = lm.y * CONTINENT_CELL_H;
      if (mapAtlas) {
        const lSpec = pickContinentLandmarkTile(lm);
        ctx.drawImage(
          mapAtlas,
          lSpec.rect.x,
          lSpec.rect.y,
          lSpec.rect.w,
          lSpec.rect.h,
          dx,
          dy,
          CONTINENT_CELL_W,
          CONTINENT_CELL_H,
        );
      } else {
        ctx.fillStyle = "#d9a65c";
        ctx.fillRect(dx + 14, dy + 14, 12, 12);
      }
    }

    // Light grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= CONTINENT_WIDTH; gx += 1) {
      ctx.beginPath();
      ctx.moveTo(gx * CONTINENT_CELL_W, 0);
      ctx.lineTo(gx * CONTINENT_CELL_W, atlasH);
      ctx.stroke();
    }
    for (let gy = 0; gy <= CONTINENT_HEIGHT; gy += 1) {
      ctx.beginPath();
      ctx.moveTo(0, gy * CONTINENT_CELL_H);
      ctx.lineTo(atlasW, gy * CONTINENT_CELL_H);
      ctx.stroke();
    }

    // POI markers
    customPois.forEach((poi, idx) => {
      ctx.fillStyle = idx === 0 ? "#67c3a4" : "#d9a65c";
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#10141c";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.font = "bold 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeText(poi.name, poi.x, Math.max(20, poi.y - 16));
      ctx.fillStyle = "#f4efe6";
      ctx.fillText(poi.name, poi.x, Math.max(20, poi.y - 16));
    });

    ctx.restore();
  }, [open, stage, effectiveMapMode, customGrid, customPois, kenneyAssets.sheets.mapAtlas]);

  if (!open) return null;

  const persistDraft = async (next: ArchitectDraft) => {
    setDraft(next);
    await putArchitectDraft(next).catch(() => {});
  };

  const persistStage5Edit = async (next: ArchitectDraft) => {
    const liveIssues = validateArchitectDraft(next);
    await persistDraft({ ...next, validationIssues: liveIssues });
  };

  const runStage = async (
    targetStage: number,
    explicitMode?: "live" | "offline",
  ) => {
    const mode = explicitMode || generationMode;
    setLoading(true);
    setStageError(null);
    try {
      const next =
        mode === "offline"
          ? generateArchitectStage(draft, targetStage)
          : await runArchitectStageLive({
              draft,
              stage: targetStage,
              settings,
            });
      await persistDraft(next);
      setStage(targetStage);
    } catch (err) {
      setStage(targetStage);
      setStageError({
        stage: targetStage,
        message:
          err instanceof Error
            ? err.message
            : `Stage ${targetStage} generation failed.`,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleApplyStandardArray = async () => {
    const order: AttrKey[] = ["int", "dex", "wis", "con", "cha", "str"];
    const nextAttrs = { ...draft.seed.attributes };
    order.forEach((attr, idx) => {
      nextAttrs[attr] = DND_5E_STANDARD_ARRAY[idx];
    });
    await persistDraft({
      ...draft,
      seed: { ...draft.seed, attributes: nextAttrs },
    });
  };

  const handleResetDraft = async () => {
    const fresh = createInitialArchitectDraft();
    await persistDraft(fresh);
    setStage(1);
  };

  const handleUploadArtwork = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || loading) return;
    const check = validateImageUploadFile(file);
    if (!check.ok) {
      setArtworkError(check.reason);
      return;
    }
    setArtworkError(null);
    const id = `arch-bg-${Date.now().toString(36)}`;
    await putAsset({
      id,
      mimeType: file.type,
      name: file.name,
      blob: file,
      createdAt: Date.now(),
    });
    await persistDraft({
      ...draft,
      customBackgroundAssetId: id,
    });
  };

  const handleLaunch = async () => {
    setLoading(true);
    try {
      const { world, openingProse } = canonizeArchitectDraft(draft);
      await onLaunchWorld({ world, draft, openingProse });
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMapMode = async (mode: MapMode) => {
    if (mode === "custom") {
      const starter = !draft.customContinent ? createStarterCustomIsland() : null;
      await persistDraft({
        ...draft,
        mapMode: "custom",
        customContinent: starter ? starter.grid : draft.customContinent,
        atlas: starter
          ? { nodes: starter.pois, routes: [], mapPlans: {} }
          : draft.atlas,
      });
      return;
    }
    await persistDraft({
      ...draft,
      mapMode: mode,
      geographySpec: null,
      customContinent: null,
      atlas: null,
      quests: null,
      openingProse: null,
      activeStage: 1,
    });
  };

  const handleWizardCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = wizardCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ax = Math.round(((e.clientX - rect.left) / rect.width) * (CONTINENT_WIDTH * CONTINENT_CELL_W));
    const ay = Math.round(((e.clientY - rect.top) / rect.height) * (CONTINENT_HEIGHT * CONTINENT_CELL_H));
    const gx = Math.max(0, Math.min(CONTINENT_WIDTH - 1, Math.floor(ax / CONTINENT_CELL_W)));
    const gy = Math.max(0, Math.min(CONTINENT_HEIGHT - 1, Math.floor(ay / CONTINENT_CELL_H)));

    const nextGrid = cloneContinentGrid(customGrid);
    nextGrid.terrainLocked = true;

    if (wizardBrush.kind === "terrain") {
      nextGrid.terrain[gy][gx] = wizardBrush.terrain;
      if (wizardBrush.terrain === "water") {
        nextGrid.roads[gy][gx] = false;
        nextGrid.landmarks = nextGrid.landmarks.filter((l) => l.x !== gx || l.y !== gy);
      }
      void persistDraft({ ...draft, mapMode: "custom", customContinent: nextGrid });
      return;
    }

    if (wizardBrush.kind === "road") {
      nextGrid.roads[gy][gx] = !wizardBrush.erase;
      if (!wizardBrush.erase && nextGrid.terrain[gy][gx] === "water") {
        nextGrid.terrain[gy][gx] = "dirt";
      }
      void persistDraft({ ...draft, mapMode: "custom", customContinent: nextGrid });
      return;
    }

    if (wizardBrush.kind === "landmark") {
      nextGrid.landmarks = nextGrid.landmarks.filter((l) => l.x !== gx || l.y !== gy);
      if (wizardBrush.landmark !== "erase") {
        if (nextGrid.terrain[gy][gx] === "water") {
          nextGrid.terrain[gy][gx] = wizardBrush.landmark === "igloo" ? "snow" : "grass";
        }
        nextGrid.landmarks.push({
          x: gx,
          y: gy,
          kind: wizardBrush.landmark,
          variant: (gx + gy) % 6,
        });
      }
      void persistDraft({ ...draft, mapMode: "custom", customContinent: nextGrid });
      return;
    }

    // add-poi
    if (nextGrid.terrain[gy][gx] === "water") {
      nextGrid.terrain[gy][gx] = "grass";
    }
    const idx = customPois.length + 1;
    const name = `Landmark ${idx}`;
    const id = slugify(`${name}-${Date.now().toString(36).slice(-3)}`);
    const nextPois: AtlasNode[] = [
      ...customPois,
      {
        id,
        name,
        kind: customPois.length === 0 ? "town" : "settlement",
        parentId: null,
        mapId: `${id}-ext`,
        x: ax,
        y: ay,
        visibility: "discovered",
        summary: `Custom POI placed at (${gx}, ${gy}).`,
        services: ["Waystation"],
        loreIds: [],
        hydrated: customPois.length === 0,
      },
    ];
    setCustomStatus(`Placed "${name}" at (${gx}, ${gy}).`);
    void persistDraft({
      ...draft,
      mapMode: "custom",
      customContinent: nextGrid,
      atlas: {
        nodes: nextPois,
        routes: draft.atlas?.routes || [],
        mapPlans: draft.atlas?.mapPlans || {},
      },
    });
  };

  const handleWizardExportCustomMap = () => {
    const payload = serializeCustomMapExport({
      title: draft.seed.title,
      place: draft.seed.place,
      grid: customGrid,
      pois: customPois,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mypen-custom-map-${slugify(draft.seed.title)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setCustomStatus("Exported custom map JSON.");
  };

  const handleWizardImportCustomMap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const validated = validateCustomMapImport(JSON.parse(await file.text()));
      await persistDraft({
        ...draft,
        mapMode: "custom",
        seed: {
          ...draft.seed,
          title: validated.title || draft.seed.title,
          place: validated.place || draft.seed.place,
        },
        customContinent: validated.grid,
        atlas: {
          nodes: validated.pois,
          routes: [],
          mapPlans: {},
        },
      });
      setCustomStatus(`Imported "${validated.title}" (${validated.pois.length} POIs).`);
    } catch (err) {
      setCustomStatus(
        err instanceof Error ? err.message : "Could not import custom map JSON.",
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-label="Staged World Architect"
    >
      <div className="w-full max-w-[820px] max-h-[90vh] rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--brass)]" aria-hidden="true" />
            <div>
              <h2 className="font-literary text-lg text-[var(--ink)]">
                World Architect · 7-Stage Generator
              </h2>
              <p className="text-[11px] text-[var(--ink-faint)]">
                Auto-saved in IndexedDB after every stage so you can resume, edit, or retry any step.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close World Architect"
            className="p-1.5 rounded text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Stage Stepper */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-[var(--line-soft)] bg-[var(--bg-2)] overflow-x-auto">
          {STAGES.map((st) => {
            const active = stage === st.id;
            const done =
              (st.id === 1 && Boolean(draft.seed.title)) ||
              (st.id === 2 && Boolean(draft.bible)) ||
              (st.id === 3 && Boolean(draft.atlas)) ||
              (st.id === 4 && Boolean(draft.quests)) ||
              (st.id === 5 && draft.activeStage >= 5) ||
              (st.id === 6 && Boolean(draft.illustrationNote)) ||
              (st.id === 7 && Boolean(draft.openingProse));
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStage(st.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)]"
                    : done
                      ? "border-[var(--teal)]/40 bg-[var(--panel)] text-[var(--teal)]"
                      : "border-[var(--line-soft)] bg-[var(--panel)] text-[var(--ink-dim)]"
                }`}
              >
                {st.id}. {st.title}
              </button>
            );
          })}
        </div>

        {/* Mode Switcher Bar: Live Provider vs Explicit Offline */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[var(--line-soft)] bg-[var(--panel)] text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--ink-faint)]">Generator Mode:</span>
            <button
              type="button"
              onClick={() => {
                setGenerationMode("live");
                setStageError(null);
              }}
              aria-pressed={generationMode === "live"}
              className={`px-2 py-1 rounded border transition-colors ${
                generationMode === "live"
                  ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-medium"
                  : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
              }`}
            >
              Live Provider ({activeProviderBadge(settings)})
            </button>
            <button
              type="button"
              onClick={() => {
                setGenerationMode("offline");
                setStageError(null);
              }}
              aria-pressed={generationMode === "offline"}
              className={`px-2 py-1 rounded border transition-colors ${
                generationMode === "offline"
                  ? "border-[var(--teal)] bg-[var(--teal)]/15 text-[var(--teal)] font-medium"
                  : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)]"
              }`}
            >
              Offline Deterministic
            </button>
          </div>
          <span className="text-[var(--ink-faint)]">
            {generationMode === "live"
              ? "Strict live JSON mode · no silent fallback"
              : "Explicit offline demo builder"}
          </span>
        </div>

        {/* Stage Body */}
        <div className="flex-1 overflow-y-auto mypen-scroll p-4 space-y-4 text-xs">
          {stageError && (
            <div
              role="alert"
              data-testid="architect-stage-error"
              className="rounded-lg border border-[var(--rose)]/60 bg-[var(--rose)]/10 p-3 space-y-2"
            >
              <div className="flex items-start gap-2 text-[var(--rose)]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">
                    Stage {stageError.stage} failed — completed stages preserved
                  </div>
                  <p className="mt-0.5 text-[var(--ink)]">{stageError.message}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runStage(stageError.stage, "live")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--brass)] bg-[var(--panel)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Retry Stage {stageError.stage}</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setGenerationMode("offline");
                    void runStage(stageError.stage, "offline");
                  }}
                  className="px-2.5 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                >
                  Use Offline Generation Instead
                </button>
              </div>
            </div>
          )}

          {stage === 1 && (
            <div className="space-y-4">
              {/* Three New World Map Modes */}
              <div
                data-testid="map-mode-selector"
                className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    Continent Map Mode
                  </span>
                  <span className="text-[11px] text-[var(--ink-dim)]">
                    {effectiveMapMode === "ai-designed"
                      ? "Default · no seed required"
                      : effectiveMapMode === "seeded"
                        ? "Reproducible geography"
                        : "Player-painted terrain locked"}
                  </span>
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  {(
                    [
                      [
                        "ai-designed",
                        "AI-Designed World",
                        "AI authors biome zones, ridges & POIs from your prompt — no seed needed.",
                      ],
                      [
                        "seeded",
                        "Seeded Procedural",
                        "Deterministic continent & POIs generated from an optional seed.",
                      ],
                      [
                        "custom",
                        "Custom Map",
                        "Paint terrain, roads & landmarks on the 25×16 Kenney grid.",
                      ],
                    ] as const
                  ).map(([modeId, label, desc]) => {
                    const active = effectiveMapMode === modeId;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        data-testid={`map-mode-${modeId}`}
                        aria-pressed={active}
                        onClick={() => void handleSelectMapMode(modeId)}
                        className={`text-left p-2.5 rounded-lg border transition-colors ${
                          active
                            ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--ink)]"
                            : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                        }`}
                      >
                        <div
                          className={`text-xs font-semibold ${
                            active ? "text-[var(--brass)]" : "text-[var(--ink)]"
                          }`}
                        >
                          {label}
                        </div>
                        <p className="text-[11px] text-[var(--ink-dim)] mt-0.5 leading-snug">
                          {desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {effectiveMapMode === "seeded" && (
                  <div className="pt-1">
                    <label
                      htmlFor="arch-world-seed"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      World Seed (optional — leave blank to derive from campaign title)
                    </label>
                    <input
                      id="arch-world-seed"
                      data-testid="world-seed-input"
                      type="text"
                      value={draft.worldSeed ?? ""}
                      onChange={(e) =>
                        void persistDraft({
                          ...draft,
                          worldSeed: e.target.value,
                          geographySpec: null,
                          customContinent: null,
                          atlas: null,
                          quests: null,
                          openingProse: null,
                          activeStage: 1,
                        })
                      }
                      placeholder="Optional seed phrase or number (blank by default)"
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                )}

                {effectiveMapMode === "custom" && (
                  <div
                    data-testid="wizard-custom-map-editor"
                    className="pt-2 border-t border-[var(--line-soft)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--teal)] font-medium">
                        25×16 Custom Continent Painter (Terrain Locked)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const blank = createBlankContinentGrid("water", true);
                            void persistDraft({
                              ...draft,
                              mapMode: "custom",
                              customContinent: blank,
                            });
                          }}
                          className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                        >
                          Clear Sea
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const starter = createStarterCustomIsland();
                            void persistDraft({
                              ...draft,
                              mapMode: "custom",
                              customContinent: starter.grid,
                              atlas: {
                                nodes: starter.pois,
                                routes: [],
                                mapPlans: {},
                              },
                            });
                          }}
                          className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                        >
                          Island Starter
                        </button>
                        <button
                          type="button"
                          onClick={handleWizardExportCustomMap}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)]"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => wizardImportRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)]"
                        >
                          <Upload className="w-3 h-3" aria-hidden="true" />
                          <span>Import</span>
                        </button>
                        <input
                          ref={wizardImportRef}
                          type="file"
                          accept="application/json,.json"
                          onChange={(e) => void handleWizardImportCustomMap(e)}
                          className="hidden"
                          aria-label="Import custom map JSON into wizard"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {WIZARD_TERRAINS.map((t) => {
                        const active =
                          wizardBrush.kind === "terrain" && wizardBrush.terrain === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() =>
                              setWizardBrush({ kind: "terrain", terrain: t })
                            }
                            className={`px-2 py-1 rounded border capitalize ${
                              active
                                ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-semibold"
                                : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)]"
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setWizardBrush({ kind: "road", erase: false })}
                        className={`px-2 py-1 rounded border ${
                          wizardBrush.kind === "road" && !wizardBrush.erase
                            ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-semibold"
                            : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)]"
                        }`}
                      >
                        Road
                      </button>
                      <button
                        type="button"
                        onClick={() => setWizardBrush({ kind: "road", erase: true })}
                        className={`px-2 py-1 rounded border ${
                          wizardBrush.kind === "road" && wizardBrush.erase
                            ? "border-[var(--rose)] bg-[var(--rose)]/15 text-[var(--rose)] font-semibold"
                            : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)]"
                        }`}
                      >
                        Erase Road
                      </button>
                      {WIZARD_LANDMARKS.map((lm) => (
                        <button
                          key={lm}
                          type="button"
                          onClick={() =>
                            setWizardBrush({ kind: "landmark", landmark: lm })
                          }
                          className={`px-2 py-1 rounded border capitalize ${
                            wizardBrush.kind === "landmark" &&
                            wizardBrush.landmark === lm
                              ? "border-[var(--teal)] bg-[var(--teal)]/15 text-[var(--teal)] font-semibold"
                              : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)]"
                          }`}
                        >
                          +{lm}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setWizardBrush({ kind: "add-poi" })}
                        className={`px-2 py-1 rounded border font-medium ${
                          wizardBrush.kind === "add-poi"
                            ? "border-[var(--brass)] bg-[var(--brass)] text-[#1a1208]"
                            : "border-[var(--brass)]/50 bg-[var(--panel)] text-[var(--brass)]"
                        }`}
                      >
                        + Add POI
                      </button>
                    </div>

                    <div className="rounded-lg border border-[var(--line)] overflow-hidden bg-[#122636]">
                      <canvas
                        ref={wizardCanvasRef}
                        width={CONTINENT_WIDTH * 64}
                        height={CONTINENT_HEIGHT * 64}
                        data-testid="wizard-custom-canvas"
                        data-kenney-ready={kenneyAssets.sheets.mapAtlas ? "true" : "false"}
                        onClick={handleWizardCanvasClick}
                        className="w-full h-auto block cursor-crosshair"
                      />
                    </div>

                    {customPois.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {customPois.map((poi, idx) => (
                          <div
                            key={poi.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] bg-[var(--panel)]"
                          >
                            <input
                              type="text"
                              aria-label={`Custom POI ${idx + 1} name`}
                              value={poi.name}
                              onChange={(e) => {
                                const nextPois = customPois.map((p, i) =>
                                  i === idx ? { ...p, name: e.target.value } : p,
                                );
                                void persistDraft({
                                  ...draft,
                                  atlas: {
                                    nodes: nextPois,
                                    routes: draft.atlas?.routes || [],
                                    mapPlans: draft.atlas?.mapPlans || {},
                                  },
                                });
                              }}
                              className="w-28 bg-transparent text-[var(--ink)] focus:outline-none"
                            />
                            {customPois.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove ${poi.name}`}
                                onClick={() => {
                                  const nextPois = customPois.filter((_, i) => i !== idx);
                                  void persistDraft({
                                    ...draft,
                                    atlas: {
                                      nodes: nextPois,
                                      routes: draft.atlas?.routes || [],
                                      mapPlans: draft.atlas?.mapPlans || {},
                                    },
                                  });
                                }}
                                className="text-[var(--ink-faint)] hover:text-[var(--rose)]"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--ink-dim)]">
                        {customStatus ||
                          "Click Next & Generate to author Story & Quests on top of your locked custom map, or Start Campaign immediately."}
                      </span>
                      <button
                        type="button"
                        disabled={loading}
                        data-testid="wizard-start-custom-btn"
                        onClick={() => void handleLaunch()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--brass)] text-[#1a1208] font-semibold"
                      >
                        <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Start Campaign on This Map</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="arch-title"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    World Title
                  </label>
                  <input
                    id="arch-title"
                    type="text"
                    value={draft.seed.title}
                    onChange={(e) =>
                      void persistDraft({
                        ...draft,
                        seed: { ...draft.seed, title: e.target.value },
                        ...(effectiveMapMode !== "custom"
                          ? {
                              geographySpec: null,
                              customContinent: null,
                              atlas: null,
                              quests: null,
                              openingProse: null,
                            }
                          : {}),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="arch-place"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Starter Place
                  </label>
                  <input
                    id="arch-place"
                    type="text"
                    value={draft.seed.place}
                    onChange={(e) =>
                      void persistDraft({
                        ...draft,
                        seed: { ...draft.seed, place: e.target.value },
                        ...(effectiveMapMode !== "custom"
                          ? {
                              geographySpec: null,
                              customContinent: null,
                              atlas: null,
                              quests: null,
                              openingProse: null,
                            }
                          : {}),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="arch-premise"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Premise & Central Tension
                </label>
                <textarea
                  id="arch-premise"
                  rows={2}
                  value={draft.seed.premise}
                  onChange={(e) =>
                    void persistDraft({
                      ...draft,
                      seed: { ...draft.seed, premise: e.target.value },
                      ...(effectiveMapMode !== "custom"
                        ? {
                            geographySpec: null,
                            customContinent: null,
                            atlas: null,
                            quests: null,
                            openingProse: null,
                          }
                        : {}),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="arch-tone"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Tone
                  </label>
                  <input
                    id="arch-tone"
                    type="text"
                    value={draft.seed.tone}
                    onChange={(e) =>
                      void persistDraft({
                        ...draft,
                        seed: { ...draft.seed, tone: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="arch-style"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Terrain Biome
                  </label>
                  <select
                    id="arch-style"
                    value={draft.seed.mapStyle}
                    onChange={(e) =>
                      void persistDraft({
                        ...draft,
                        seed: {
                          ...draft.seed,
                          mapStyle: e.target.value as ArchitectDraft["seed"]["mapStyle"],
                        },
                        ...(effectiveMapMode !== "custom"
                          ? {
                              geographySpec: null,
                              customContinent: null,
                              atlas: null,
                              quests: null,
                              openingProse: null,
                            }
                          : {}),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                  >
                    <option value="coastal">Coastal Harbor</option>
                    <option value="woodland">Woodland Causeway</option>
                    <option value="stonework">Stonework Bastion</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="arch-hero-name"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Protagonist Name
                  </label>
                  <input
                    id="arch-hero-name"
                    type="text"
                    value={draft.seed.protagonist.name}
                    onChange={(e) =>
                      void persistDraft({
                        ...draft,
                        seed: {
                          ...draft.seed,
                          protagonist: {
                            ...draft.seed.protagonist,
                            name: e.target.value,
                          },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--ink-dim)]">
                    D&D 5e Ability Scores (Standard Array: 15, 14, 13, 12, 10, 8)
                  </span>
                  <button
                    type="button"
                    onClick={handleApplyStandardArray}
                    className="text-[11px] text-[var(--brass)] hover:underline"
                  >
                    Apply Standard Array
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {ATTRS.map((attr) => (
                    <div key={attr}>
                      <label
                        htmlFor={`arch-attr-${attr}`}
                        className="block text-[10px] text-[var(--ink-faint)] mb-0.5"
                      >
                        {ATTR_LABELS[attr]}
                      </label>
                      <input
                        id={`arch-attr-${attr}`}
                        type="number"
                        min={3}
                        max={20}
                        value={draft.seed.attributes[attr]}
                        onChange={(e) =>
                          void persistDraft({
                            ...draft,
                            seed: {
                              ...draft.seed,
                              attributes: {
                                ...draft.seed.attributes,
                                [attr]: Math.max(3, Math.min(20, Number(e.target.value) || 10)),
                              },
                            },
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)] font-mono-tab"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {stage === 2 && (
            <div className="space-y-3">
              {!draft.bible ? (
                <p className="text-[var(--ink-dim)]">
                  Generate the World Bible (factions, cast, conflicts, and Aurora secrets) from your Seed.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] mb-1">
                      Setting & Factions
                    </div>
                    <p className="text-[var(--ink)] leading-relaxed">{draft.bible.setting}</p>
                    <p className="text-[var(--teal)] mt-2">
                      Factions: {draft.bible.factions.join(" · ")}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] mb-1">
                      Cast
                    </div>
                    <ul className="space-y-1 text-[var(--ink-dim)]">
                      {draft.bible.cast.map((c) => (
                        <li key={c.id}>
                          <strong className="text-[var(--ink)]">{c.name}</strong> ({c.role}) —{" "}
                          {c.note}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-[var(--brass)]/35 bg-[var(--bg-2)] p-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--brass)] mb-1">
                      Conflicts & Director Secret
                    </div>
                    <p className="text-[var(--ink-dim)]">{draft.bible.conflicts}</p>
                    <p className="text-[var(--ink)] mt-1.5">{draft.bible.secrets}</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => runStage(2)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{draft.bible ? "Regenerate World Bible" : "Generate Stage 2"}</span>
              </button>
            </div>
          )}

          {stage === 3 && (
            <div className="space-y-3">
              {!draft.atlas ? (
                <p className="text-[var(--ink-dim)]">
                  Synthesize regional Atlas nodes, overland routes, walkable tile map plans, interiors, and linked lore.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] mb-1">
                      Atlas Locations ({draft.atlas.nodes.length})
                    </div>
                    <ul className="space-y-1 text-[var(--ink-dim)]">
                      {draft.atlas.nodes.map((n) => (
                        <li key={n.id}>
                          <strong className="text-[var(--ink)]">{n.name}</strong> · {n.kind} ·{" "}
                          {n.visibility}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] mb-1">
                      Routes & Tile Maps ({Object.keys(draft.atlas.mapPlans).length})
                    </div>
                    <ul className="space-y-1 text-[var(--ink-dim)]">
                      {draft.atlas.routes.map((r) => (
                        <li key={r.id}>
                          {r.name} ({r.biome}, {r.length} segments)
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => runStage(3)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{draft.atlas ? "Regenerate Atlas & Maps" : "Generate Stage 3"}</span>
              </button>
            </div>
          )}

          {stage === 4 && (
            <div className="space-y-3">
              {!draft.quests ? (
                <p className="text-[var(--ink-dim)]">
                  Generate initial quests pinned directly to settlements in your Atlas.
                </p>
              ) : (
                <div className="space-y-2">
                  {draft.quests.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3"
                    >
                      <div className="font-medium text-[var(--ink)]">{q.title}</div>
                      <div className="text-[var(--ink-dim)] mt-0.5">{q.detail}</div>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => runStage(4)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{draft.quests ? "Regenerate Quests" : "Generate Stage 4"}</span>
              </button>
            </div>
          )}

          {stage === 5 && (
            <div className="space-y-4" data-testid="architect-stage-5-review">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[var(--ink-dim)]">
                  Review and refine generated world canon before validation and launch.
                </p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runStage(5)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run Reachability & Schema Audit</span>
                </button>
              </div>

              {draft.activeStage >= 5 && (
                <div
                  className={`rounded-lg border p-3 ${
                    draft.validationIssues.length === 0
                      ? "border-[var(--teal)]/50 bg-[var(--teal)]/10 text-[var(--teal)]"
                      : "border-[var(--rose)]/50 bg-[var(--rose)]/10 text-[var(--rose)]"
                  }`}
                >
                  {draft.validationIssues.length === 0 ? (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>All settlements, routes, and interior warps are reachable!</span>
                    </div>
                  ) : (
                    <ul className="space-y-1">
                      {draft.validationIssues.map((issue, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{issue}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Seed & Hero Inline Review */}
              <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2.5">
                <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                  Seed & Protagonist
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="rev-seed-title"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      Title
                    </label>
                    <input
                      id="rev-seed-title"
                      type="text"
                      value={draft.seed.title}
                      onChange={(e) =>
                        void persistStage5Edit({
                          ...draft,
                          seed: { ...draft.seed, title: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rev-seed-place"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      Starter Place
                    </label>
                    <input
                      id="rev-seed-place"
                      type="text"
                      value={draft.seed.place}
                      onChange={(e) =>
                        void persistStage5Edit({
                          ...draft,
                          seed: { ...draft.seed, place: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rev-hero-name"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      Protagonist
                    </label>
                    <input
                      id="rev-hero-name"
                      type="text"
                      value={draft.seed.protagonist.name}
                      onChange={(e) =>
                        void persistStage5Edit({
                          ...draft,
                          seed: {
                            ...draft.seed,
                            protagonist: {
                              ...draft.seed.protagonist,
                              name: e.target.value,
                            },
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="rev-seed-premise"
                    className="block text-[11px] text-[var(--ink-dim)] mb-1"
                  >
                    Premise
                  </label>
                  <textarea
                    id="rev-seed-premise"
                    rows={2}
                    value={draft.seed.premise}
                    onChange={(e) =>
                      void persistStage5Edit({
                        ...draft,
                        seed: { ...draft.seed, premise: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                  />
                </div>
              </div>

              {/* World Bible Review */}
              {draft.bible && (
                <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2.5">
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    World Bible
                  </div>
                  <div>
                    <label
                      htmlFor="rev-bible-setting"
                      className="block text-[11px] text-[var(--ink-dim)] mb-1"
                    >
                      Setting
                    </label>
                    <textarea
                      id="rev-bible-setting"
                      rows={2}
                      value={draft.bible.setting}
                      onChange={(e) =>
                        void persistStage5Edit({
                          ...draft,
                          bible: { ...draft.bible!, setting: e.target.value },
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="rev-bible-conflicts"
                        className="block text-[11px] text-[var(--ink-dim)] mb-1"
                      >
                        Conflicts
                      </label>
                      <textarea
                        id="rev-bible-conflicts"
                        rows={2}
                        value={draft.bible.conflicts}
                        onChange={(e) =>
                          void persistStage5Edit({
                            ...draft,
                            bible: { ...draft.bible!, conflicts: e.target.value },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rev-bible-secrets"
                        className="block text-[11px] text-[var(--brass)] mb-1"
                      >
                        Director Secrets
                      </label>
                      <textarea
                        id="rev-bible-secrets"
                        rows={2}
                        value={draft.bible.secrets}
                        onChange={(e) =>
                          void persistStage5Edit({
                            ...draft,
                            bible: { ...draft.bible!, secrets: e.target.value },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--panel)] border border-[var(--line)] text-[var(--ink)]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Atlas Locations & Routes Review */}
              {draft.atlas && (
                <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2.5">
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    Atlas Nodes & Routes
                  </div>
                  <div className="space-y-2">
                    {draft.atlas.nodes.map((node, idx) => (
                      <div
                        key={node.id}
                        className="rounded border border-[var(--line-soft)] bg-[var(--panel)] p-2.5 space-y-1.5"
                      >
                        <div className="grid sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label
                              htmlFor={`rev-node-name-${node.id}`}
                              className="block text-[10px] text-[var(--ink-faint)] mb-0.5"
                            >
                              Node Name
                            </label>
                            <input
                              id={`rev-node-name-${node.id}`}
                              type="text"
                              value={node.name}
                              onChange={(e) => {
                                const nextNodes = draft.atlas!.nodes.map((n, i) =>
                                  i === idx ? { ...n, name: e.target.value } : n,
                                );
                                void persistStage5Edit({
                                  ...draft,
                                  atlas: { ...draft.atlas!, nodes: nextNodes },
                                });
                              }}
                              className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`rev-node-vis-${node.id}`}
                              className="block text-[10px] text-[var(--ink-faint)] mb-0.5"
                            >
                              Visibility
                            </label>
                            <select
                              id={`rev-node-vis-${node.id}`}
                              value={node.visibility}
                              onChange={(e) => {
                                const vis = e.target.value as AtlasNode["visibility"];
                                const nextNodes = draft.atlas!.nodes.map((n, i) =>
                                  i === idx ? { ...n, visibility: vis } : n,
                                );
                                void persistStage5Edit({
                                  ...draft,
                                  atlas: { ...draft.atlas!, nodes: nextNodes },
                                });
                              }}
                              className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                            >
                              {VISIBILITY_OPTIONS.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <input
                          type="text"
                          aria-label={`Summary for ${node.name}`}
                          value={node.summary}
                          onChange={(e) => {
                            const nextNodes = draft.atlas!.nodes.map((n, i) =>
                              i === idx ? { ...n, summary: e.target.value } : n,
                            );
                            void persistStage5Edit({
                              ...draft,
                              atlas: { ...draft.atlas!, nodes: nextNodes },
                            });
                          }}
                          className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink-dim)]"
                        />
                      </div>
                    ))}

                    {draft.atlas.routes.map((route, idx) => (
                      <div
                        key={route.id}
                        className="rounded border border-[var(--line-soft)] bg-[var(--panel)] p-2 grid sm:grid-cols-3 gap-2 items-center"
                      >
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`rev-route-name-${route.id}`}
                            className="block text-[10px] text-[var(--ink-faint)] mb-0.5"
                          >
                            Route Name
                          </label>
                          <input
                            id={`rev-route-name-${route.id}`}
                            type="text"
                            value={route.name}
                            onChange={(e) => {
                              const nextRoutes = draft.atlas!.routes.map((r, i) =>
                                i === idx ? { ...r, name: e.target.value } : r,
                              );
                              void persistStage5Edit({
                                ...draft,
                                atlas: { ...draft.atlas!, routes: nextRoutes },
                              });
                            }}
                            className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`rev-route-danger-${route.id}`}
                            className="block text-[10px] text-[var(--ink-faint)] mb-0.5"
                          >
                            Danger
                          </label>
                          <select
                            id={`rev-route-danger-${route.id}`}
                            value={route.danger}
                            onChange={(e) => {
                              const danger = e.target.value as RouteDefinition["danger"];
                              const nextRoutes = draft.atlas!.routes.map((r, i) =>
                                i === idx ? { ...r, danger } : r,
                              );
                              void persistStage5Edit({
                                ...draft,
                                atlas: { ...draft.atlas!, routes: nextRoutes },
                              });
                            }}
                            className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                          >
                            {DANGER_OPTIONS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quests Review */}
              {draft.quests && draft.quests.length > 0 && (
                <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2">
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    Starter Quests
                  </div>
                  {draft.quests.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded border border-[var(--line-soft)] bg-[var(--panel)] p-2 space-y-1.5"
                    >
                      <input
                        type="text"
                        aria-label={`Quest ${idx + 1} title`}
                        value={q.title}
                        onChange={(e) => {
                          const nextQuests = draft.quests!.map((item, i) =>
                            i === idx ? { ...item, title: e.target.value } : item,
                          );
                          void persistStage5Edit({ ...draft, quests: nextQuests });
                        }}
                        className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)] font-medium"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Quest ${idx + 1} detail`}
                        value={q.detail}
                        onChange={(e) => {
                          const nextQuests = draft.quests!.map((item, i) =>
                            i === idx ? { ...item, detail: e.target.value } : item,
                          );
                          void persistStage5Edit({ ...draft, quests: nextQuests });
                        }}
                        className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink-dim)]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Lore Review */}
              {draft.lore && draft.lore.length > 0 && (
                <div className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-3 space-y-2">
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)]">
                    Linked Lore Entries
                  </div>
                  {draft.lore.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="rounded border border-[var(--line-soft)] bg-[var(--panel)] p-2 space-y-1.5"
                    >
                      <input
                        type="text"
                        aria-label={`Lore ${idx + 1} title`}
                        value={entry.title}
                        onChange={(e) => {
                          const nextLore = draft.lore!.map((item, i) =>
                            i === idx ? { ...item, title: e.target.value } : item,
                          );
                          void persistStage5Edit({
                            ...draft,
                            lore: nextLore,
                          });
                        }}
                        className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)] font-medium"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Lore ${idx + 1} public text`}
                        value={entry.publicText}
                        onChange={(e) => {
                          const nextLore = draft.lore!.map((item, i) =>
                            i === idx
                              ? { ...item, publicText: cleanText(e.target.value, 1500) }
                              : item,
                          );
                          void persistStage5Edit({
                            ...draft,
                            lore: nextLore,
                          });
                        }}
                        className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink-dim)]"
                      />
                      <textarea
                        rows={1}
                        aria-label={`Lore ${idx + 1} director secret`}
                        value={entry.directorSecret}
                        onChange={(e) => {
                          const nextLore = draft.lore!.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  directorSecret: cleanText(e.target.value, 1500),
                                }
                              : item,
                          );
                          void persistStage5Edit({
                            ...draft,
                            lore: nextLore,
                          });
                        }}
                        placeholder="Director secret (optional)"
                        className="w-full px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--brass)]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {stage === 6 && (
            <div className="space-y-3" data-testid="architect-stage-6-adapter">
              <p className="text-[var(--ink-dim)]">
                Optional cartographic adapter: record an art direction prompt or attach your own regional map artwork locally in IndexedDB. App-owned pins remain anchored in code.
              </p>

              <div>
                <label
                  htmlFor="arch-illustration-note"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Cartographic Art Direction Note
                </label>
                <textarea
                  id="arch-illustration-note"
                  rows={3}
                  value={draft.illustrationNote ?? ""}
                  onChange={(e) =>
                    void persistDraft({
                      ...draft,
                      illustrationNote: e.target.value,
                    })
                  }
                  placeholder="Describe ink style, coastal palette, compass rose, or paper grain..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
                />
              </div>

              {artworkPreviewUrl && (
                <div className="rounded-lg border border-[var(--line)] bg-[var(--bg-2)] p-2 flex items-center justify-between gap-3">
                  <img
                    src={artworkPreviewUrl}
                    alt="Attached regional atlas artwork preview"
                    className="h-20 w-32 object-cover rounded border border-[var(--line)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void persistDraft({
                        ...draft,
                        customBackgroundAssetId: null,
                      })
                    }
                    className="px-2.5 py-1 rounded border border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--rose)]"
                  >
                    Remove Artwork
                  </button>
                </div>
              )}

              {artworkError && (
                <p className="text-[11px] text-[var(--rose)]">{artworkError}</p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runStage(6)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Prepare Cartographic Frame</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => artworkUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink)] hover:border-[var(--teal)]"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                  <span>
                    {draft.customBackgroundAssetId
                      ? "Replace Atlas Artwork"
                      : "Attach Atlas Artwork"}
                  </span>
                </button>
                <input
                  ref={artworkUploadRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadArtwork}
                  className="hidden"
                  aria-label="Attach custom cartographic atlas image"
                />
              </div>
            </div>
          )}

          {stage === 7 && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="arch-opening-prose"
                  className="block text-[11px] text-[var(--ink-dim)] mb-1"
                >
                  Opening Scene Prose (editable before launch)
                </label>
                <textarea
                  id="arch-opening-prose"
                  rows={6}
                  value={draft.openingProse ?? ""}
                  onChange={(e) =>
                    void persistDraft({ ...draft, openingProse: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-2)] border border-[var(--line)] font-literary text-sm leading-relaxed text-[var(--ink)]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => runStage(7)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] hover:bg-[var(--brass-soft)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{draft.openingProse ? "Regenerate Opening" : "Draft Opening Scene"}</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleLaunch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] font-semibold"
                >
                  <Rocket className="w-4 h-4" aria-hidden="true" />
                  <span>Canonize & Launch New World</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--line-soft)] bg-[var(--bg-2)]">
          <button
            type="button"
            onClick={handleResetDraft}
            className="text-xs text-[var(--ink-faint)] hover:text-[var(--rose)]"
          >
            Reset Draft
          </button>

          <div className="flex items-center gap-2">
            {stage > 1 && (
              <button
                type="button"
                onClick={() => setStage((s) => Math.max(1, s - 1))}
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-dim)]"
              >
                Previous
              </button>
            )}
            {stage < 7 ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  if (stage === 1) {
                    void runStage(2);
                  } else {
                    void runStage(stage + 1);
                  }
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold disabled:opacity-50"
              >
                {loading ? "Generating…" : "Next & Generate"}
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleLaunch}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold disabled:opacity-50"
              >
                <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Launch World</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
