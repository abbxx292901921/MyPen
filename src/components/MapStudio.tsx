import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Download,
  Eye,
  EyeOff,
  Footprints,
  ImagePlus,
  MapPin,
  Navigation,
  Paintbrush,
  Rocket,
  Sparkles,
  Trees,
  Tent,
  Upload,
  Zap,
} from "lucide-react";
import {
  buildWorldGraphFromCustomMap,
  cloneContinentGrid,
  CONTINENT_WIDTH,
  CONTINENT_HEIGHT,
  deriveContinentFromWorld,
  serializeCustomMapExport,
  validateCustomMapImport,
} from "../engine/continentGen";
import {
  findNearestWalkableTile,
  generateTileMapFromPlan,
  generatePocketMap,
} from "../engine/tileMapGen";
import { cleanText, slugify, validateImageUploadFile } from "../engine/security";
import { bumpWorldVersion } from "../engine/state";
import { expandWorldChunkContent } from "../engine/worldExpansion";
import { GENERATOR_VERSION } from "../engine/config";
import { getAsset, putAsset } from "../services/db";
import { RegionalAtlasCanvas } from "./RegionalAtlasCanvas";
import { TileMapCanvas } from "./TileMapCanvas";
import { DeveloperChunkMap } from "./DeveloperChunkMap";
import type {
  AtlasNode,
  AtlasNodeKind,
  AtlasNodeVisibility,
  ContinentGridData,
  ContinentTerrain,
  JourneyState,
  LandmarkStampKind,
  NpcToken,
  PoiInteraction,
  RouteDefinition,
  RouteEvent,
  SaveProgress,
  TileMapData,
  WarpPoint,
  WorldDefinition,
} from "../engine/types";

type SandboxTool =
  | { kind: "terrain"; terrain: ContinentTerrain }
  | { kind: "road"; erase?: boolean }
  | { kind: "landmark"; landmark: LandmarkStampKind | "erase" }
  | { kind: "add-poi" };

const SANDBOX_TERRAINS: readonly ContinentTerrain[] = [
  "grass",
  "sand",
  "stone",
  "snow",
  "dirt",
  "autumn",
  "water",
];

const SANDBOX_LANDMARKS: readonly LandmarkStampKind[] = [
  "castle",
  "igloo",
  "trees",
  "crystals",
  "mushrooms",
];

interface MapStudioProps {
  world: WorldDefinition;
  state: SaveProgress;
  reduceMotion: boolean;
  directorOverlay: boolean;
  theme?: "ink" | "paper";
  onToggleDirectorOverlay: () => void;
  onUpdateWorld: (nextWorld: WorldDefinition) => Promise<void>;
  onStartCampaignOnCustomMap?: (args: {
    title: string;
    place: string;
    premise?: string;
    grid: ContinentGridData;
    pois: AtlasNode[];
  }) => Promise<void>;
  onMovePlayer: (nx: number, ny: number) => void;
  onWarpToMap: (
    targetMapId: string,
    spawnX: number,
    spawnY: number,
    label: string,
    nodeId?: string,
    opts?: { gateStatus?: WarpPoint["gateStatus"]; blockReason?: string },
  ) => Promise<void>;
  onStartJourney: (
    route: RouteDefinition,
    mode: JourneyState["mode"],
  ) => Promise<void>;
  onAdvanceJourney: (choice?: RouteEvent["resolvedChoice"]) => Promise<void>;
  onStepOffRoad: () => Promise<void>;
  onLookAround: () => Promise<void>;
  onMakeCamp: () => Promise<void>;
  onAskAurora: (topic: string) => void;
  onTalkNpc: (npc: NpcToken) => void;
  onInspectPoi: (poi: PoiInteraction) => void;
  onRebuildDemoTerrain?: () => void;
}

export const MapStudio: React.FC<MapStudioProps> = ({
  world,
  state,
  reduceMotion,
  directorOverlay,
  theme = "ink",
  onToggleDirectorOverlay,
  onUpdateWorld,
  onStartCampaignOnCustomMap,
  onMovePlayer,
  onWarpToMap,
  onStartJourney,
  onAdvanceJourney,
  onStepOffRoad,
  onLookAround,
  onMakeCamp,
  onAskAurora,
  onTalkNpc,
  onInspectPoi,
  onRebuildDemoTerrain,
}) => {
  const [subView, setSubView] = useState<"atlas" | "walk" | "chunks">("atlas");
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    state.currentNodeId || world.startingLocationId,
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [previewMapId, setPreviewMapId] = useState<string | null>(null);
  const [sandboxMode, setSandboxMode] = useState(false);
  const [sandboxTool, setSandboxTool] = useState<SandboxTool>({
    kind: "terrain",
    terrain: "grass",
  });
  const [sandboxStatus, setSandboxStatus] = useState<string | null>(null);
  const commitWorld = async (nextWorld: WorldDefinition) => {
    const planned = expandWorldChunkContent(nextWorld);
    await onUpdateWorld(
      bumpWorldVersion({
        ...planned,
        chunkAtlas: planned.chunkAtlas,
      }),
    );
  };
  const [bgImageUrl, setBgImageUrl] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const bgUploadRef = useRef<HTMLInputElement | null>(null);
  const customMapImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (
      state.currentMapId.startsWith("pocket:") ||
      state.journey?.mode === "walk"
    ) {
      setSubView("walk");
    }
  }, [state.currentMapId, state.journey?.mode]);

  // Load optional background image blob from IndexedDB assets store
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const assetId = world.customBackgroundAssetId;
    if (!assetId) {
      setBgImageUrl(null);
      return;
    }
    getAsset(assetId)
      .then((rec) => {
        if (!active || !rec) return;
        objectUrl = URL.createObjectURL(rec.blob);
        setBgImageUrl(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [world.customBackgroundAssetId]);

  // Resolve active TileMapData (either from world.mapPlans or deterministic pocket map)
  const activeTileMap: TileMapData | null = useMemo(() => {
    if (previewMapId) {
      const previewPlan = world.mapPlans[previewMapId];
      return previewPlan ? generateTileMapFromPlan(previewPlan, []) : null;
    }
    if (state.currentMapId.startsWith("pocket:") && state.journey) {
      const route = world.routes.find((r) => r.id === state.journey?.routeId);
      if (route) {
        const returnPlan = world.mapPlans[route.mapPlanId];
        const pocket = generatePocketMap({
          routeId: route.id,
          routeName: route.name,
          progress: state.journey.progress,
          routeSeed: route.seed,
          biome: route.biome,
          returnMapId: route.mapPlanId,
          returnSpawn: returnPlan?.spawn,
        });
        return pocket.data;
      }
    }
    const plan =
      world.mapPlans[state.currentMapId] ||
      world.mapPlans[world.startingMapId] ||
      Object.values(world.mapPlans)[0];
    if (!plan) return null;
    return generateTileMapFromPlan(plan, state.mapPatches[plan.id] || []);
  }, [world, state.currentMapId, state.journey, state.mapPatches, previewMapId]);

  const safePlayerPos = useMemo(
    () =>
      activeTileMap
        ? findNearestWalkableTile(activeTileMap, previewMapId ? activeTileMap.spawn : state.playerPos)
        : state.playerPos,
    [activeTileMap, state.playerPos, previewMapId],
  );

  const visibleNodes = useMemo(() => {
    return world.atlasNodes.filter((n) => {
      if (n.visibility === "director-only" || n.visibility === "hidden") {
        return directorOverlay || state.discoveredIds.includes(n.id);
      }
      return true;
    });
  }, [world.atlasNodes, directorOverlay, state.discoveredIds]);

  const selectedNode =
    world.atlasNodes.find((n) => n.id === selectedNodeId) ||
    visibleNodes[0] ||
    null;

  const selectedRoute =
    world.routes.find((r) => r.id === selectedRouteId) || null;

  const activeJourneyRoute = state.journey
    ? world.routes.find((r) => r.id === state.journey?.routeId) || null
    : null;

  const questTargetNodeIds = useMemo(
    () =>
      new Set(
        state.quests
          .filter((q) => q.status === "active" && q.targetNodeId)
          .map((q) => q.targetNodeId!),
      ),
    [state.quests],
  );

  const protagonistEquipmentNames = useMemo(() => {
    const names: string[] = [];
    for (const eqId of Object.values(state.equipment)) {
      if (!eqId) continue;
      const item = state.inventory.find((it) => it.id === eqId || it.name === eqId);
      names.push(item ? item.name : eqId);
    }
    return names;
  }, [state.equipment, state.inventory]);

  const activeContinentGrid = useMemo(
    () => world.continentGrid ?? deriveContinentFromWorld(world),
    [world],
  );

  const handleBackgroundUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!validateImageUploadFile(file).ok) return;
    const id = `map-bg-${Date.now().toString(36)}`;
    await putAsset({
      id,
      mimeType: file.type,
      name: file.name,
      blob: file,
      createdAt: Date.now(),
    });
    await onUpdateWorld(
      bumpWorldVersion({ ...world, customBackgroundAssetId: id }),
    );
  };

  const handleClearBackground = async () => {
    if (!world.customBackgroundAssetId) return;
    await onUpdateWorld(
      bumpWorldVersion({ ...world, customBackgroundAssetId: null }),
    );
  };

  const handleWarp = async (warp: WarpPoint) => {
    const targetPlan = world.mapPlans[warp.targetMapId];
    await onWarpToMap(
      warp.targetMapId,
      warp.targetSpawnX,
      warp.targetSpawnY,
      targetPlan?.name || warp.label,
      targetPlan?.atlasNodeId || undefined,
      { gateStatus: warp.gateStatus, blockReason: warp.blockReason },
    );
  };

  const handleSandboxCellClick = (gx: number, gy: number, ax: number, ay: number) => {
    if (gx < 0 || gx >= CONTINENT_WIDTH || gy < 0 || gy >= CONTINENT_HEIGHT) return;
    const nextGrid = cloneContinentGrid(activeContinentGrid);
    nextGrid.terrainLocked = true;

    if (sandboxTool.kind === "terrain") {
      nextGrid.terrain[gy][gx] = sandboxTool.terrain;
      if (sandboxTool.terrain === "water") {
        nextGrid.roads[gy][gx] = false;
        nextGrid.landmarks = nextGrid.landmarks.filter((l) => l.x !== gx || l.y !== gy);
      }
      void commitWorld({
          ...world,
          mapMode: "custom",
          continentGrid: nextGrid,
        });
      return;
    }

    if (sandboxTool.kind === "road") {
      nextGrid.roads[gy][gx] = !sandboxTool.erase;
      if (!sandboxTool.erase && nextGrid.terrain[gy][gx] === "water") {
        nextGrid.terrain[gy][gx] = "dirt";
      }
      void commitWorld({
          ...world,
          mapMode: "custom",
          continentGrid: nextGrid,
        });
      return;
    }

    if (sandboxTool.kind === "landmark") {
      nextGrid.landmarks = nextGrid.landmarks.filter((l) => l.x !== gx || l.y !== gy);
      if (sandboxTool.landmark !== "erase") {
        if (nextGrid.terrain[gy][gx] === "water") {
          nextGrid.terrain[gy][gx] = sandboxTool.landmark === "igloo" ? "snow" : "grass";
        }
        nextGrid.landmarks.push({
          x: gx,
          y: gy,
          kind: sandboxTool.landmark,
          variant: (gx + gy) % 6,
        });
      }
      void commitWorld({
          ...world,
          mapMode: "custom",
          continentGrid: nextGrid,
        });
      return;
    }

    // add-poi
    if (nextGrid.terrain[gy][gx] === "water") {
      nextGrid.terrain[gy][gx] = "grass";
    }
    const idx = world.atlasNodes.length + 1;
    const poiName = `New Outpost ${idx}`;
    const poiId = slugify(`${poiName}-${Date.now().toString(36).slice(-3)}`);
    const mapId = `${poiId}-ext`;
    const newNode: AtlasNode = {
      id: poiId,
      name: poiName,
      kind: "settlement",
      parentId: null,
      mapId,
      x: ax,
      y: ay,
      visibility: "discovered",
      summary: `A player-charted outpost placed at (${gx}, ${gy}).`,
      services: ["Campfire", "Milepost"],
      loreIds: [],
      hydrated: false,
    };

    const anchorNode = selectedNode || world.atlasNodes[0];
    const newPlan = {
      id: mapId,
      name: `${poiName} — Quarter`,
      parentId: null,
      atlasNodeId: poiId,
      kind: "settlement" as const,
      biome: "wooded-causeway" as const,
      width: 20,
      height: 16,
      seed: ((world.seed + idx * 91) % 50000) + 17,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 10, y: 8 },
      pois: [
        {
          id: `${poiId}-marker`,
          name: `${poiName} Milestone`,
          kind: "examine" as const,
          x: 12,
          y: 8,
          description: newNode.summary,
        },
      ],
      npcs: [],
      exits: anchorNode?.mapId
        ? [
            {
              side: "west" as const,
              x: 0,
              y: 8,
              targetMapId: anchorNode.mapId,
              targetSpawnX: world.mapPlans[anchorNode.mapId]?.spawn.x ?? 8,
              targetSpawnY: world.mapPlans[anchorNode.mapId]?.spawn.y ?? 8,
              label: `Back to ${anchorNode.name}`,
            },
          ]
        : [],
    };

    const nextRoutes = [...world.routes];
    const nextPlans = { ...world.mapPlans, [mapId]: newPlan };
    if (anchorNode) {
      const routeId = slugify(`${anchorNode.id}-to-${poiId}`);
      const routeMapId = `${routeId}-map`;
      nextRoutes.push({
        id: routeId,
        name: `${anchorNode.name} — ${poiName} Track`,
        fromId: anchorNode.id,
        toId: poiId,
        biome: "wooded-causeway",
        length: 3,
        seed: ((world.seed + idx * 131) % 50000) + 23,
        danger: "low",
        weatherExposure: "open country",
        landmarks: [`${poiName} Milepost`],
        mapPlanId: routeMapId,
        eventTable: [],
      });
      nextPlans[routeMapId] = {
        id: routeMapId,
        name: `${anchorNode.name} — ${poiName} Track`,
        parentId: null,
        atlasNodeId: anchorNode.id,
        kind: "route",
        biome: "wooded-causeway",
        width: 20,
        height: 14,
        seed: ((world.seed + idx * 149) % 50000) + 31,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 3, y: 7 },
        pois: [],
        npcs: [],
        exits: [
          {
            side: "west",
            x: 0,
            y: 7,
            targetMapId: anchorNode.mapId || world.startingMapId,
            targetSpawnX: 10,
            targetSpawnY: 8,
            label: `Return to ${anchorNode.name}`,
          },
          {
            side: "east",
            x: 19,
            y: 7,
            targetMapId: mapId,
            targetSpawnX: 10,
            targetSpawnY: 8,
            label: `Enter ${poiName}`,
          },
        ],
      };
    }

    setSelectedNodeId(poiId);
    setSelectedRouteId(null);
    setSandboxStatus(`Added "${poiName}" at (${gx}, ${gy}).`);
    void onUpdateWorld(
      bumpWorldVersion({
        ...world,
        mapMode: "custom",
        continentGrid: nextGrid,
        atlasNodes: [...world.atlasNodes, newNode],
        routes: nextRoutes,
        mapPlans: nextPlans,
      }),
    );
  };

  const handleExportCustomMap = () => {
    const payload = serializeCustomMapExport({
      title: world.title,
      place: world.place,
      grid: activeContinentGrid,
      pois: world.atlasNodes,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mypen-custom-map-${slugify(world.title)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSandboxStatus("Exported custom map JSON.");
  };

  const handleImportCustomMap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const validated = validateCustomMapImport(parsed);
      const rebuilt = buildWorldGraphFromCustomMap({
        grid: validated.grid,
        pois: validated.pois,
        seedInfo: {
          title: validated.title,
          place: validated.place,
          premise: world.premise,
          tone: world.tone,
          scale: "regional",
          themes: "custom map",
          mapStyle: "coastal",
        },
        existingLore: world.lore,
      });
      await onUpdateWorld(
        bumpWorldVersion({
          ...world,
          mapMode: "custom",
          continentGrid: rebuilt.grid,
          atlasNodes: rebuilt.nodes,
          routes: rebuilt.routes,
          mapPlans: { ...world.mapPlans, ...rebuilt.mapPlans },
        }),
      );
      if (rebuilt.nodes[0]) {
        setSelectedNodeId(rebuilt.nodes[0].id);
        setSelectedRouteId(null);
      }
      setSandboxStatus(`Imported "${validated.title}" (${validated.pois.length} POIs).`);
    } catch (err) {
      setSandboxStatus(
        err instanceof Error ? err.message : "Failed to import custom map JSON.",
      );
    }
  };

  const openPlan = (mapId: string) => {
    if (!world.mapPlans[mapId]) return;
    setPreviewMapId(mapId);
    setSubView("walk");
  };

  const travelToPreview = async () => {
    if (!previewMapId) return;
    const plan = world.mapPlans[previewMapId];
    if (!plan) return;
    await onWarpToMap(plan.id, plan.spawn.x, plan.spawn.y, plan.name, plan.atlasNodeId || undefined);
    setPreviewMapId(null);
    setSubView("walk");
  };

  const isOnRouteOrPocket =
    Boolean(state.journey) ||
    activeTileMap?.kind === "route" ||
    activeTileMap?.kind === "pocket";

  return (
    <section
      aria-label="World Atlas and Tile Map"
      className="flex flex-col h-full min-h-0 bg-[var(--bg-2)] overflow-y-auto mypen-scroll p-3 sm:p-4 gap-3"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--panel)] border border-[var(--line-soft)]">
          <button
            type="button"
            onClick={() => setSubView("atlas")}
            aria-pressed={subView === "atlas"}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              subView === "atlas"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Regional Atlas</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewMapId(null);
              setSubView("walk");
            }}
            aria-pressed={subView === "walk"}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              subView === "walk"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Walkable Map</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView("chunks")}
            aria-pressed={subView === "chunks"}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              subView === "chunks"
                ? "bg-[var(--panel-2)] text-[var(--brass)]"
                : "text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Chunk Map</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleDirectorOverlay}
            aria-pressed={directorOverlay}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap ${
              directorOverlay
                ? "border-[var(--teal)] text-[var(--teal)] bg-[var(--panel)]"
                : "border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            {directorOverlay ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Director Secrets</span>
          </button>

          {subView === "atlas" && (
            <>
              <button
                type="button"
                data-testid="sandbox-editor-toggle"
                onClick={() => setSandboxMode((v) => !v)}
                aria-pressed={sandboxMode}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap ${
                  sandboxMode
                    ? "border-[var(--teal)] text-[var(--teal)] bg-[var(--teal)]/15 font-medium"
                    : "border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{sandboxMode ? "Close Sandbox" : "Sandbox Editor"}</span>
              </button>
              <button
                type="button"
                onClick={() => bgUploadRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:text-[var(--ink)] whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Atlas Skin</span>
              </button>
              {world.customBackgroundAssetId && (
                <button
                  type="button"
                  onClick={() => void handleClearBackground()}
                  className="px-2 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--ink-faint)] hover:text-[var(--rose)] whitespace-nowrap"
                >
                  Clear Skin
                </button>
              )}
              <span
                data-testid="atlas-version-label"
                className="text-[11px] font-mono-tab text-[var(--ink-faint)]"
              >
                v{world.version}
              </span>
              <input
                ref={bgUploadRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleBackgroundUpload}
                className="hidden"
                aria-label="Upload custom atlas background image"
              />
              <input
                ref={customMapImportRef}
                type="file"
                accept="application/json,.json"
                data-testid="sandbox-import-input"
                onChange={(e) => void handleImportCustomMap(e)}
                className="hidden"
                aria-label="Import custom map JSON"
              />
            </>
          )}
        </div>
      </div>

      {/* Custom Map Sandbox Editor Panel */}
      {subView === "atlas" && sandboxMode && (
        <div
          data-testid="sandbox-editor-panel"
          className="rounded-xl border border-[var(--teal)]/45 bg-[var(--panel)] p-3.5 flex flex-col gap-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-[var(--teal)]">
                Custom Continent Sandbox · Terrain Locked: {activeContinentGrid.terrainLocked ? "On" : "Off"}
              </div>
              <div className="text-[11px] text-[var(--ink-dim)]">
                Select a brush below, then click any grid cell on the Regional Atlas to paint terrain, roads, landmarks, or drop a POI.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportCustomMap}
                data-testid="sandbox-export-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => customMapImportRef.current?.click()}
                data-testid="sandbox-import-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import JSON</span>
              </button>
              {onStartCampaignOnCustomMap && (
                <button
                  type="button"
                  data-testid="start-custom-campaign-btn"
                  onClick={() =>
                    void onStartCampaignOnCustomMap({
                      title: `${world.title} (Custom)`,
                      place: world.place,
                      premise: world.premise,
                      grid: activeContinentGrid,
                      pois: world.atlasNodes,
                    }).then(() => setSandboxMode(false))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--brass)] text-[#1a1208] font-semibold"
                >
                  <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Start Campaign on This Map</span>
                </button>
              )}
            </div>
          </div>

          {/* Terrain, Road, Landmark, and POI Brushes */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SANDBOX_TERRAINS.map((t) => {
              const active = sandboxTool.kind === "terrain" && sandboxTool.terrain === t;
              return (
                <button
                  key={t}
                  type="button"
                  data-testid={`sandbox-brush-${t}`}
                  onClick={() => setSandboxTool({ kind: "terrain", terrain: t })}
                  className={`px-2 py-1 rounded border capitalize ${
                    active
                      ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-semibold"
                      : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                  }`}
                >
                  {t}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="sandbox-brush-road"
              onClick={() => setSandboxTool({ kind: "road", erase: false })}
              className={`px-2 py-1 rounded border ${
                sandboxTool.kind === "road" && !sandboxTool.erase
                  ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-semibold"
                  : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
              }`}
            >
              Road
            </button>
            <button
              type="button"
              onClick={() => setSandboxTool({ kind: "road", erase: true })}
              className={`px-2 py-1 rounded border ${
                sandboxTool.kind === "road" && sandboxTool.erase
                  ? "border-[var(--rose)] bg-[var(--rose)]/15 text-[var(--rose)] font-semibold"
                  : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
              }`}
            >
              Erase Road
            </button>
            {SANDBOX_LANDMARKS.map((lm) => {
              const active = sandboxTool.kind === "landmark" && sandboxTool.landmark === lm;
              return (
                <button
                  key={lm}
                  type="button"
                  data-testid={`sandbox-stamp-${lm}`}
                  onClick={() => setSandboxTool({ kind: "landmark", landmark: lm })}
                  className={`px-2 py-1 rounded border capitalize ${
                    active
                      ? "border-[var(--teal)] bg-[var(--teal)]/15 text-[var(--teal)] font-semibold"
                      : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                  }`}
                >
                  +{lm}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSandboxTool({ kind: "landmark", landmark: "erase" })}
              className={`px-2 py-1 rounded border ${
                sandboxTool.kind === "landmark" && sandboxTool.landmark === "erase"
                  ? "border-[var(--rose)] bg-[var(--rose)]/15 text-[var(--rose)] font-semibold"
                  : "border-[var(--line)] bg-[var(--bg-2)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
              }`}
            >
              Clear Stamp
            </button>
            <button
              type="button"
              data-testid="sandbox-tool-add-poi"
              onClick={() => setSandboxTool({ kind: "add-poi" })}
              className={`px-2.5 py-1 rounded border font-medium ${
                sandboxTool.kind === "add-poi"
                  ? "border-[var(--brass)] bg-[var(--brass)] text-[#1a1208]"
                  : "border-[var(--brass)]/50 bg-[var(--bg-2)] text-[var(--brass)]"
              }`}
            >
              + Add POI Pin
            </button>
          </div>

          {/* Selected POI Quick Rename / Kind / Visibility */}
          {selectedNode && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line-soft)]">
              <span className="text-[11px] text-[var(--ink-faint)]">Selected Pin:</span>
              <input
                type="text"
                aria-label="Rename selected POI"
                value={selectedNode.name}
                onChange={(e) => {
                  const nextName = cleanText(e.target.value, 80, selectedNode.name);
                  void onUpdateWorld(
                    bumpWorldVersion({
                      ...world,
                      atlasNodes: world.atlasNodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, name: nextName } : n,
                      ),
                    }),
                  );
                }}
                className="px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)] min-w-[140px]"
              />
              <select
                aria-label="Selected POI kind"
                value={selectedNode.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as AtlasNodeKind;
                  void onUpdateWorld(
                    bumpWorldVersion({
                      ...world,
                      atlasNodes: world.atlasNodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, kind: nextKind } : n,
                      ),
                    }),
                  );
                }}
                className="px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
              >
                <option value="town">town</option>
                <option value="settlement">settlement</option>
                <option value="landmark">landmark</option>
                <option value="dungeon">dungeon</option>
              </select>
              <select
                aria-label="Selected POI visibility"
                value={selectedNode.visibility}
                onChange={(e) => {
                  const vis = e.target.value as AtlasNodeVisibility;
                  void onUpdateWorld(
                    bumpWorldVersion({
                      ...world,
                      atlasNodes: world.atlasNodes.map((n) =>
                        n.id === selectedNode.id ? { ...n, visibility: vis } : n,
                      ),
                    }),
                  );
                }}
                className="px-2 py-1 rounded bg-[var(--bg-2)] border border-[var(--line)] text-[var(--ink)]"
              >
                <option value="discovered">discovered</option>
                <option value="rumored">rumored</option>
                <option value="director-only">director-only</option>
              </select>
              {world.atlasNodes.length > 1 && selectedNode.id !== world.startingLocationId && (
                <button
                  type="button"
                  onClick={() => {
                    const remaining = world.atlasNodes.filter(
                      (n) => n.id !== selectedNode.id,
                    );
                    const remainingRoutes = world.routes.filter(
                      (r) => r.fromId !== selectedNode.id && r.toId !== selectedNode.id,
                    );
                    setSelectedNodeId(remaining[0]?.id || world.startingLocationId);
                    void onUpdateWorld(
                      bumpWorldVersion({
                        ...world,
                        atlasNodes: remaining,
                        routes: remainingRoutes,
                      }),
                    );
                  }}
                  className="px-2 py-1 rounded border border-[var(--line)] text-[var(--rose)] hover:border-[var(--rose)]"
                >
                  Delete POI
                </button>
              )}
              {sandboxStatus && (
                <span className="text-[11px] text-[var(--teal)] ml-auto">
                  {sandboxStatus}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active Route Journey & Pocket Map Controls */}
      {(state.journey || isOnRouteOrPocket) && (
        <div className="rounded-xl border border-[var(--brass)]/45 bg-[var(--panel)] p-3.5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--brass)]">
                {activeJourneyRoute
                  ? `On ${activeJourneyRoute.name}`
                  : activeTileMap?.name || "On the Road"}
              </div>
              <div className="text-xs text-[var(--ink-dim)] mt-0.5">
                {state.journey
                  ? `Progress step ${state.journey.progress} of ${state.journey.length} · ${
                      activeJourneyRoute?.weatherExposure || "open travel"
                    }`
                  : "Walking route ground"}
              </div>
            </div>
            {state.journey?.pocketMapKey && (
              <span className="text-xs font-mono-tab text-[var(--teal)]">
                Pocket: {state.journey.pocketMapKey.split(":").slice(1, 3).join(" · step ")}
              </span>
            )}
          </div>

          {/* Active Travel Interruption Choices */}
          {state.journey?.activeEvent && (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
              <div className="text-xs font-semibold text-[var(--ink)]">
                {state.journey.activeEvent.title}
              </div>
              <p className="text-xs text-[var(--ink-dim)] mt-1 leading-relaxed">
                {state.journey.activeEvent.description}
              </p>
              <div className="flex flex-wrap gap-2 mt-2.5">
                {(
                  [
                    ["scout", "Scout"],
                    ["avoid", "Avoid"],
                    ["investigate", "Investigate"],
                    ["stop", "Stop Here"],
                    ["continue", "Continue"],
                  ] as const
                ).map(([choice, label]) => (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => void onAdvanceJourney(choice)}
                    className="px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--panel)] text-xs text-[var(--ink)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Four Signature Route Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onLookAround()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)] hover:border-[var(--teal)] hover:text-[var(--teal)]"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Look around</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void onStepOffRoad().then(() => setSubView("walk"));
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
            >
              <Trees className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Step off the road</span>
            </button>
            <button
              type="button"
              onClick={() => void onMakeCamp()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
            >
              <Tent className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Make camp</span>
            </button>
            {state.journey && !state.journey.activeEvent && (
              <button
                type="button"
                onClick={() => void onAdvanceJourney()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
              >
                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Continue traveling</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content: Developer Chunk Map, Regional Atlas OR Walkable Tile Map */}
      {subView === "chunks" ? (
        <DeveloperChunkMap
          world={world}
          currentMapId={state.currentMapId}
          onOpenPlan={(mapId) => void openPlan(mapId)}
          onRebuildTerrain={world.id === "the-hollow-hour" ? onRebuildDemoTerrain : undefined}
        />
      ) : subView === "atlas" ? (
        <div className="flex flex-col gap-4">
          <RegionalAtlasCanvas
            world={world}
            visibleNodes={visibleNodes}
            discoveredIds={state.discoveredIds}
            currentNodeId={state.currentNodeId}
            selectedNodeId={selectedNodeId}
            selectedRouteId={selectedRouteId}
            questTargetNodeIds={questTargetNodeIds}
            journey={state.journey}
            directorOverlay={directorOverlay}
            sandboxMode={sandboxMode}
            reduceMotion={reduceMotion}
            theme={theme}
            bgImageUrl={bgImageUrl}
            svgRef={svgRef}
            onSelectNode={(nodeId) => {
              setSelectedRouteId(null);
              setSelectedNodeId(nodeId);
            }}
            onSelectRoute={(routeId) => {
              setSelectedRouteId(routeId);
            }}
            onSandboxCellClick={handleSandboxCellClick}
          />

          {/* Selected Node or Route Inspector Card */}
          {selectedRoute ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-literary text-lg text-[var(--ink)]">
                    {selectedRoute.name}
                  </h2>
                  <p className="text-xs text-[var(--ink-faint)] mt-0.5">
                    {selectedRoute.biome} · {selectedRoute.length} leagues ·{" "}
                    {selectedRoute.danger} danger · {selectedRoute.weatherExposure}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAskAurora(`Tell me about the route ${selectedRoute.name}`)
                  }
                  className="px-2.5 py-1 rounded-md border border-[var(--line)] text-xs text-[var(--teal)] hover:border-[var(--teal)]"
                >
                  Ask Aurora
                </button>
              </div>
              {selectedRoute.landmarks.length > 0 && (
                <p className="text-xs text-[var(--ink-dim)]">
                  Landmarks: {selectedRoute.landmarks.join(" · ")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onStartJourney(selectedRoute, "walk").then(() =>
                      setSubView("walk"),
                    );
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
                >
                  <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Walk Route Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onStartJourney(selectedRoute, "atlas")}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] text-[var(--brass)] text-xs font-medium"
                >
                  <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Journey on Atlas</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onStartJourney(selectedRoute, "fast")}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--ink)] text-xs"
                >
                  <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Fast Travel</span>
                </button>
              </div>
            </div>
          ) : (
            selectedNode && (
              <NodeInspectorCard
                node={selectedNode}
                world={world}
                state={state}
                directorOverlay={directorOverlay}
                onEnterMap={async (mapId) => {
                  const plan = world.mapPlans[mapId];
                  if (!plan) return;
                  await onWarpToMap(
                    plan.id,
                    plan.spawn.x,
                    plan.spawn.y,
                    plan.name,
                    nodeIdForPlan(plan, selectedNode),
                  );
                  setSubView("walk");
                }}
                onAskAurora={onAskAurora}
                onStartRoute={(r, mode) => {
                  void onStartJourney(r, mode).then(() => {
                    if (mode === "walk") setSubView("walk");
                  });
                }}
              />
            )
          )}
        </div>
      ) : (
        activeTileMap && (
          <div className="flex flex-col gap-3">
            {previewMapId && (
              <div className="rounded-lg border border-[var(--brass)] bg-[var(--panel)] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--ink-dim)]">
                  Read-only chunk preview — your party has not moved.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void travelToPreview()}
                    className="px-2.5 py-1 rounded-md bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
                  >
                    Travel here
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMapId(null)}
                    className="px-2.5 py-1 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)]"
                  >
                    Exit preview
                  </button>
                </div>
              </div>
            )}
            <TileMapCanvas
              mapData={activeTileMap}
              playerPos={safePlayerPos}
              protagonistName={state.protagonist.name}
              protagonistArchetype={state.protagonist.archetype}
              protagonistEquipmentNames={protagonistEquipmentNames}
              protagonistPaperDoll={state.protagonist.paperDoll}
              reduceMotion={reduceMotion}
              worldLore={world.lore}
              directorOverlay={directorOverlay}
              onMove={previewMapId ? () => {} : onMovePlayer}
              onTriggerWarp={previewMapId ? () => {} : (w) => void handleWarp(w)}
              onInteractPoi={onInspectPoi}
              onTalkNpc={onTalkNpc}
            />

            {/* Quick Interior / Settlement Map Switcher for the current settlement */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[var(--ink-dim)]">
                Current layer:{" "}
                <span className="text-[var(--ink)] font-medium">
                  {activeTileMap.name}
                </span>{" "}
                ({activeTileMap.kind})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(world.mapPlans)
                  .filter(
                    (p) =>
                      p.atlasNodeId ===
                        (world.mapPlans[state.currentMapId]?.atlasNodeId ||
                          state.currentNodeId) && p.id !== state.currentMapId,
                  )
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        void onWarpToMap(
                          p.id,
                          p.spawn.x,
                          p.spawn.y,
                          p.name,
                          p.atlasNodeId || undefined,
                        )
                      }
                      className="px-2.5 py-1 rounded-md border border-[var(--line)] text-xs text-[var(--ink-dim)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
                    >
                      Go to {p.name}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )
      )}
    </section>
  );
};

function nodeIdForPlan(plan: { atlasNodeId: string | null }, fallback: AtlasNode) {
  return plan.atlasNodeId || fallback.id;
}

const NodeInspectorCard: React.FC<{
  node: AtlasNode;
  world: WorldDefinition;
  state: SaveProgress;
  directorOverlay: boolean;
  onEnterMap: (mapId: string) => Promise<void>;
  onAskAurora: (topic: string) => void;
  onStartRoute: (route: RouteDefinition, mode: JourneyState["mode"]) => void;
}> = ({
  node,
  world,
  state,
  directorOverlay,
  onEnterMap,
  onAskAurora,
  onStartRoute,
}) => {
  const presentNpcs = state.npcs.filter((n) => n.locationId === node.id);
  const routes = world.routes.filter(
    (r) => r.fromId === node.id || r.toId === node.id,
  );
  const relevantQuests = state.quests.filter(
    (q) => q.status === "active" && q.targetNodeId === node.id,
  );
  const interiors = Object.values(world.mapPlans).filter(
    (p) => p.atlasNodeId === node.id && p.kind === "interior",
  );
  const linkedLore = world.lore.filter(
    (l) => node.loreIds.includes(l.id) || l.linkedNodeIds.includes(node.id),
  );

  return (
    <div
      data-testid="atlas-node-card"
      className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[var(--brass)]" aria-hidden="true" />
            <h2 className="font-literary text-lg text-[var(--ink)]">{node.name}</h2>
          </div>
          <div className="text-xs text-[var(--ink-faint)] mt-0.5">
            {node.kind} · {node.visibility}
            {node.services.length > 0 && ` · ${node.services.join(" · ")}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onAskAurora(`Place: ${node.name}`)}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--line)] text-xs text-[var(--teal)] hover:border-[var(--teal)] whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ask Aurora</span>
        </button>
      </div>

      <p className="text-xs sm:text-sm text-[var(--ink-dim)] leading-relaxed">
        {node.summary}
      </p>

      {presentNpcs.length > 0 && (
        <div className="text-xs text-[var(--ink-dim)]">
          <span className="text-[var(--ink-faint)]">Present: </span>
          {presentNpcs.map((n) => `${n.name} (${n.role})`).join(", ")}
        </div>
      )}

      {relevantQuests.length > 0 && (
        <div className="text-xs text-[var(--brass)]">
          Quest target: {relevantQuests.map((q) => q.title).join(" · ")}
        </div>
      )}

      {linkedLore.length > 0 && (
        <div
          data-testid="atlas-node-public-lore"
          className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg-2)] p-2.5 space-y-1.5 text-xs"
        >
          <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">
            Linked Public Lore
          </div>
          {linkedLore.map((l) => (
            <div key={l.id} className="space-y-0.5">
              <div className="font-medium text-[var(--ink)]">{l.title}</div>
              <p className="text-[var(--ink-dim)] leading-snug">{l.publicText}</p>
              {directorOverlay && l.directorSecret && (
                <p className="text-[var(--rose)] leading-snug">
                  Director Secret: {l.directorSecret}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {node.mapId && world.mapPlans[node.mapId] && (
          <button
            type="button"
            onClick={() => void onEnterMap(node.mapId!)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold"
          >
            <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Walk {node.name}</span>
          </button>
        )}
        {interiors.map((interior) => (
          <button
            key={interior.id}
            type="button"
            onClick={() => void onEnterMap(interior.id)}
            className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)] hover:border-[var(--brass)] hover:text-[var(--brass)]"
          >
            Enter {interior.name}
          </button>
        ))}
        {routes.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onStartRoute(r, "atlas")}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--teal)]/60 text-xs text-[var(--teal)] hover:border-[var(--teal)]"
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Travel {r.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
