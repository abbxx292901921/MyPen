import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Eye,
  EyeOff,
  Footprints,
  ImagePlus,
  MapPin,
  Move,
  Navigation,
  Sparkles,
  Trees,
  Tent,
  Zap,
} from "lucide-react";
import {
  generatePocketMap,
  generateTileMapFromPlan,
} from "../engine/tileMapGen";
import { validateImageUploadFile } from "../engine/security";
import { bumpWorldVersion } from "../engine/state";
import { getAsset, putAsset } from "../services/db";
import { RegionalAtlasCanvas } from "./RegionalAtlasCanvas";
import { TileMapCanvas } from "./TileMapCanvas";
import type {
  AtlasNode,
  JourneyState,
  NpcToken,
  PoiInteraction,
  RouteDefinition,
  RouteEvent,
  SaveProgress,
  TileMapData,
  WarpPoint,
  WorldDefinition,
} from "../engine/types";

interface MapStudioProps {
  world: WorldDefinition;
  state: SaveProgress;
  reduceMotion: boolean;
  directorOverlay: boolean;
  theme?: "ink" | "paper";
  onToggleDirectorOverlay: () => void;
  onUpdateWorld: (nextWorld: WorldDefinition) => Promise<void>;
  onMovePlayer: (nx: number, ny: number) => void;
  onWarpToMap: (
    targetMapId: string,
    spawnX: number,
    spawnY: number,
    label: string,
    nodeId?: string,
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
}

export const MapStudio: React.FC<MapStudioProps> = ({
  world,
  state,
  reduceMotion,
  directorOverlay,
  theme = "ink",
  onToggleDirectorOverlay,
  onUpdateWorld,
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
}) => {
  const [subView, setSubView] = useState<"atlas" | "walk">("atlas");
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    state.currentNodeId || world.startingLocationId,
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [editPinsMode, setEditPinsMode] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [bgImageUrl, setBgImageUrl] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const bgUploadRef = useRef<HTMLInputElement | null>(null);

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
    if (state.currentMapId.startsWith("pocket:") && state.journey) {
      const route = world.routes.find((r) => r.id === state.journey?.routeId);
      if (route) {
        const pocket = generatePocketMap({
          routeId: route.id,
          routeName: route.name,
          progress: state.journey.progress,
          routeSeed: route.seed,
          biome: route.biome,
          returnMapId: route.mapPlanId,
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
  }, [world, state.currentMapId, state.journey, state.mapPatches]);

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

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!editPinsMode || !draggingNodeId || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(
      Math.max(40, Math.min(960, ((e.clientX - rect.left) / rect.width) * 1000)),
    );
    const y = Math.round(
      Math.max(40, Math.min(600, ((e.clientY - rect.top) / rect.height) * 640)),
    );
    setDragPos({ nodeId: draggingNodeId, x, y });
  };

  const commitPinDrag = () => {
    if (!draggingNodeId) return;
    const pending = dragPos;
    setDraggingNodeId(null);
    setDragPos(null);
    if (!pending || pending.nodeId !== draggingNodeId) return;
    const prevNode = world.atlasNodes.find((n) => n.id === pending.nodeId);
    if (!prevNode || (prevNode.x === pending.x && prevNode.y === pending.y)) {
      return;
    }
    const nextWorld = bumpWorldVersion({
      ...world,
      atlasNodes: world.atlasNodes.map((n) =>
        n.id === pending.nodeId ? { ...n, x: pending.x, y: pending.y } : n,
      ),
    });
    void onUpdateWorld(nextWorld);
  };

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
    );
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
            onClick={() => setSubView("walk")}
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
                onClick={() => setEditPinsMode((v) => !v)}
                aria-pressed={editPinsMode}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap ${
                  editPinsMode
                    ? "border-[var(--brass)] text-[var(--brass)] bg-[var(--brass-soft)]"
                    : "border-[var(--line)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
                }`}
              >
                <Move className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{editPinsMode ? "Done Dragging" : "Move Pins"}</span>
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
            </>
          )}
        </div>
      </div>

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

      {/* Main Content: Regional Atlas OR Walkable Tile Map */}
      {subView === "atlas" ? (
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
            editPinsMode={editPinsMode}
            reduceMotion={reduceMotion}
            theme={theme}
            bgImageUrl={bgImageUrl}
            dragPos={dragPos}
            svgRef={svgRef}
            onSelectNode={(nodeId) => {
              setSelectedRouteId(null);
              setSelectedNodeId(nodeId);
            }}
            onSelectRoute={(routeId) => {
              setSelectedRouteId(routeId);
            }}
            onStartPinDrag={(node) => {
              if (editPinsMode) {
                setDraggingNodeId(node.id);
                setDragPos({ nodeId: node.id, x: node.x, y: node.y });
              }
            }}
            onPointerMove={handleSvgPointerMove}
            onPointerUpOrLeave={commitPinDrag}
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
            <TileMapCanvas
              mapData={activeTileMap}
              playerPos={state.playerPos}
              protagonistName={state.protagonist.name}
              reduceMotion={reduceMotion}
              worldLore={world.lore}
              directorOverlay={directorOverlay}
              onMove={onMovePlayer}
              onTriggerWarp={(w) => void handleWarp(w)}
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
