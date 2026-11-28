import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpen, Maximize2, ZoomIn } from "lucide-react";
import {
  ATLAS_VIEWBOX,
  buildAtlasCartographyLayout,
  getAtlasPalette,
  pointOnRouteCurve,
  type CartographicNode,
  type CartographicRoute,
} from "../engine/atlasCartography";
import {
  CONTINENT_CELL_H,
  CONTINENT_CELL_W,
  deriveContinentFromWorld,
} from "../engine/continentGen";
import {
  pickContinentLandmarkTile,
  pickContinentRoadTile,
  pickContinentTerrainTile,
} from "../engine/kenneyCatalog";
import { useKenneyAssets } from "../services/kenneyAssets";
import type {
  AtlasNode,
  ContinentTerrain,
  JourneyState,
  WorldDefinition,
} from "../engine/types";

const TERRAIN_FALLBACK_COLOR: Record<ContinentTerrain, string> = {
  water: "#163448",
  grass: "#355e3b",
  sand: "#b89f6d",
  stone: "#5d646b",
  snow: "#cbd8de",
  dirt: "#7a5e44",
  autumn: "#8c5738",
};

interface RegionalAtlasCanvasProps {
  world: WorldDefinition;
  visibleNodes: AtlasNode[];
  discoveredIds: string[];
  currentNodeId: string;
  selectedNodeId: string;
  selectedRouteId: string | null;
  questTargetNodeIds: Set<string>;
  journey: JourneyState | null;
  directorOverlay: boolean;
  editPinsMode: boolean;
  sandboxMode?: boolean;
  reduceMotion: boolean;
  theme?: "ink" | "paper";
  bgImageUrl: string | null;
  dragPos: { nodeId: string; x: number; y: number } | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectNode: (nodeId: string) => void;
  onSelectRoute: (routeId: string) => void;
  onStartPinDrag: (node: AtlasNode) => void;
  onSandboxCellClick?: (gx: number, gy: number, atlasX: number, atlasY: number) => void;
  onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUpOrLeave: () => void;
}

function computeViewBox(
  zoomLevel: "fit" | "focus",
  editPinsMode: boolean,
  focusCoords: { x: number; y: number } | null,
): { x: number; y: number; w: number; h: number } {
  if (zoomLevel === "fit" || editPinsMode || !focusCoords) {
    return { x: 0, y: 0, w: ATLAS_VIEWBOX.width, h: ATLAS_VIEWBOX.height };
  }
  const w = 625;
  const h = 400;
  const x = Math.max(
    0,
    Math.min(ATLAS_VIEWBOX.width - w, Math.round(focusCoords.x - w / 2)),
  );
  const y = Math.max(
    0,
    Math.min(ATLAS_VIEWBOX.height - h, Math.round(focusCoords.y - h / 2)),
  );
  return { x, y, w, h };
}

export const RegionalAtlasCanvas: React.FC<RegionalAtlasCanvasProps> = ({
  world,
  visibleNodes,
  discoveredIds,
  currentNodeId,
  selectedNodeId,
  selectedRouteId,
  questTargetNodeIds,
  journey,
  directorOverlay,
  editPinsMode,
  sandboxMode = false,
  reduceMotion,
  theme = "ink",
  bgImageUrl,
  dragPos,
  svgRef,
  onSelectNode,
  onSelectRoute,
  onStartPinDrag,
  onSandboxCellClick,
  onPointerMove,
  onPointerUpOrLeave,
}) => {
  const uid = useId().replace(/:/g, "");
  const [zoomMode, setZoomMode] = useState<"fit" | "focus">("fit");
  const [showLegend, setShowLegend] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const continentCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const assets = useKenneyAssets();

  const palette = useMemo(() => getAtlasPalette(theme), [theme]);
  const continentGrid = useMemo(
    () => world.continentGrid ?? deriveContinentFromWorld(world),
    [world],
  );

  const layout = useMemo(
    () =>
      buildAtlasCartographyLayout({
        world,
        visibleNodes,
        discoveredIds,
        currentNodeId,
        journey,
        directorOverlay,
        dragPos,
      }),
    [world, visibleNodes, discoveredIds, currentNodeId, journey, directorOverlay, dragPos],
  );

  const focusCoords = useMemo(() => {
    if (selectedRouteId) {
      const r = layout.routes.find((rt) => rt.route.id === selectedRouteId);
      if (r) return { x: r.labelX, y: r.labelY };
    }
    const targetNode =
      layout.nodes.find((n) => n.node.id === selectedNodeId) ||
      layout.nodes.find((n) => n.isCurrent) ||
      layout.nodes[0];
    return targetNode ? { x: targetNode.x, y: targetNode.y } : null;
  }, [layout.nodes, layout.routes, selectedNodeId, selectedRouteId]);

  const activeBox = useMemo(
    () => computeViewBox(zoomMode, editPinsMode || sandboxMode, focusCoords),
    [zoomMode, editPinsMode, sandboxMode, focusCoords],
  );

  useEffect(() => {
    const canvas = continentCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mapAtlas = assets.sheets.mapAtlas;
    ctx.fillStyle = palette.seaDeep;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(canvas.width / activeBox.w, canvas.height / activeBox.h);
    ctx.translate(-activeBox.x, -activeBox.y);
    ctx.imageSmoothingEnabled = false;

    for (let gy = 0; gy < continentGrid.height; gy += 1) {
      for (let gx = 0; gx < continentGrid.width; gx += 1) {
        const dx = gx * CONTINENT_CELL_W;
        const dy = gy * CONTINENT_CELL_H;
        const cell = continentGrid.terrain[gy]?.[gx] ?? "water";

        if (mapAtlas) {
          const tSpec = pickContinentTerrainTile(continentGrid.terrain, gx, gy);
          if (tSpec.underRect) {
            ctx.drawImage(
              mapAtlas,
              tSpec.underRect.x,
              tSpec.underRect.y,
              tSpec.underRect.w,
              tSpec.underRect.h,
              dx,
              dy,
              CONTINENT_CELL_W,
              CONTINENT_CELL_H,
            );
          }
          ctx.drawImage(
            mapAtlas,
            tSpec.rect.x,
            tSpec.rect.y,
            tSpec.rect.w,
            tSpec.rect.h,
            dx,
            dy,
            CONTINENT_CELL_W,
            CONTINENT_CELL_H,
          );

          const roadSpec = pickContinentRoadTile(continentGrid.roads, gx, gy);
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
          ctx.fillStyle = TERRAIN_FALLBACK_COLOR[cell] || palette.landFill;
          ctx.fillRect(dx, dy, CONTINENT_CELL_W, CONTINENT_CELL_H);
          if (continentGrid.roads[gy]?.[gx]) {
            ctx.fillStyle = "#c9a66b";
            ctx.fillRect(dx + 12, dy + 12, CONTINENT_CELL_W - 24, CONTINENT_CELL_H - 24);
          }
        }
      }
    }

    for (const lm of continentGrid.landmarks) {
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
        ctx.fillStyle = palette.brass;
        ctx.fillRect(dx + 14, dy + 14, 12, 12);
      }
    }

    // Subtle cartographic grid lines when sandbox painting is active
    if (sandboxMode) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= continentGrid.width; gx += 1) {
        ctx.beginPath();
        ctx.moveTo(gx * CONTINENT_CELL_W, 0);
        ctx.lineTo(gx * CONTINENT_CELL_W, ATLAS_VIEWBOX.height);
        ctx.stroke();
      }
      for (let gy = 0; gy <= continentGrid.height; gy += 1) {
        ctx.beginPath();
        ctx.moveTo(0, gy * CONTINENT_CELL_H);
        ctx.lineTo(ATLAS_VIEWBOX.width, gy * CONTINENT_CELL_H);
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [continentGrid, activeBox, assets.sheets.mapAtlas, palette, sandboxMode]);

  const handleKeyActivate = (
    e: React.KeyboardEvent,
    action: () => void,
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      action();
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact Cartography Sub-bar: Zoom / Fit + Legend toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-[11px] text-[var(--ink-dim)] truncate">
          <span className="font-literary text-[var(--ink)]">{world.title}</span>
          <span aria-hidden="true"> · </span>
          <span>Chart of {world.place}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={editPinsMode}
            onClick={() => setZoomMode((z) => (z === "fit" ? "focus" : "fit"))}
            aria-pressed={zoomMode === "focus" && !editPinsMode}
            data-testid="atlas-zoom-toggle"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--panel)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-45 whitespace-nowrap"
          >
            {zoomMode === "focus" && !editPinsMode ? (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-[var(--brass)]" aria-hidden="true" />
                <span>Fit Chart</span>
              </>
            ) : (
              <>
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Focus Pin</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            aria-expanded={showLegend}
            data-testid="atlas-legend-toggle"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] whitespace-nowrap ${
              showLegend
                ? "border-[var(--brass)]/50 bg-[var(--panel)] text-[var(--brass)]"
                : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Map Key</span>
          </button>
        </div>
      </div>

      {/* Main Canvas + SVG Cartography Frame */}
      <div
        className="relative rounded-xl border border-[var(--line)] overflow-hidden"
        style={{ backgroundColor: palette.seaDeep }}
      >
        <canvas
          ref={continentCanvasRef}
          width={ATLAS_VIEWBOX.width}
          height={ATLAS_VIEWBOX.height}
          data-testid="continent-canvas"
          data-kenney-ready={assets.sheets.mapAtlas ? "true" : "false"}
          className="absolute inset-0 w-full h-full pointer-events-none block pixel-canvas"
        />
        <svg
          ref={svgRef}
          viewBox={`${activeBox.x} ${activeBox.y} ${activeBox.w} ${activeBox.h}`}
          data-testid="regional-atlas-svg"
          data-theme-mode={theme}
          data-zoom-mode={editPinsMode || sandboxMode ? "fit" : zoomMode}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUpOrLeave}
          onPointerLeave={onPointerUpOrLeave}
          onClick={(e) => {
            if (!sandboxMode || !onSandboxCellClick || !svgRef.current) return;
            const rect = svgRef.current.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const ax = activeBox.x + ((e.clientX - rect.left) / rect.width) * activeBox.w;
            const ay = activeBox.y + ((e.clientY - rect.top) / rect.height) * activeBox.h;
            const gx = Math.max(
              0,
              Math.min(continentGrid.width - 1, Math.floor(ax / CONTINENT_CELL_W)),
            );
            const gy = Math.max(
              0,
              Math.min(continentGrid.height - 1, Math.floor(ay / CONTINENT_CELL_H)),
            );
            onSandboxCellClick(gx, gy, Math.round(ax), Math.round(ay));
          }}
          className={`relative z-10 w-full h-auto block select-none ${
            sandboxMode ? "cursor-crosshair" : ""
          }`}
          role="img"
          aria-label={`Regional Atlas of ${world.title}`}
        >
          <defs>
            {/* Sea gradient */}
            <radialGradient id={`${uid}-sea-grad`} cx="45%" cy="55%" r="72%">
              <stop offset="0%" stopColor={palette.shallows} />
              <stop offset="55%" stopColor={palette.seaMid} />
              <stop offset="100%" stopColor={palette.seaDeep} />
            </radialGradient>

            {/* Subtle surveyor graticule */}
            <pattern
              id={`${uid}-graticule`}
              width="80"
              height="80"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 80 0 L 0 0 0 80"
                fill="none"
                stroke={palette.gridLine}
                strokeWidth="1"
              />
              <path
                d="M 38 40 H 42 M 40 38 V 42"
                fill="none"
                stroke={palette.gridLine}
                strokeWidth="1"
              />
            </pattern>

            {/* Fine diagonal shore / unmapped hatching */}
            <pattern
              id={`${uid}-fog-hatch`}
              width="12"
              height="12"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(32)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="12"
                stroke={palette.fogStroke}
                strokeWidth="1.2"
              />
            </pattern>

            {/* Subtle coastal stipple pattern for landmass texture */}
            <pattern
              id={`${uid}-land-stipple`}
              width="28"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="5" cy="7" r="0.8" fill={palette.hatching} />
              <circle cx="19" cy="14" r="0.7" fill={palette.hatching} />
              <circle cx="11" cy="23" r="0.8" fill={palette.hatching} />
            </pattern>

            {/* Soft radial shroud for rumored / uncharted areas */}
            <radialGradient id={`${uid}-fog-veil`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={palette.fogFill} stopOpacity="0.88" />
              <stop offset="68%" stopColor={palette.fogFill} stopOpacity="0.45" />
              <stop offset="100%" stopColor={palette.fogFill} stopOpacity="0" />
            </radialGradient>

            {/* Inner chart clip for landmass & skin */}
            <clipPath id={`${uid}-chart-clip`}>
              <rect x="14" y="14" width="972" height="612" rx="6" />
            </clipPath>
          </defs>

          {/* 1. Open Sea & Graticule */}
          <rect
            width="1000"
            height="640"
            fill={assets.sheets.mapAtlas ? "none" : `url(#${uid}-sea-grad)`}
            pointerEvents="none"
          />

          <g clipPath={`url(#${uid}-chart-clip)`}>
            <g pointerEvents="none">
            {/* Bathymetry tidal contour rings */}
            {layout.bathymetryPaths.map((d, idx) => (
              <path
                key={`bath-${idx}`}
                d={d}
                fill={palette.shallows}
                fillOpacity={assets.sheets.mapAtlas ? 0.1 : 0.48}
                stroke={palette.bathymetry}
                strokeWidth="1.5"
                strokeDasharray="6 6"
                opacity={assets.sheets.mapAtlas ? 0.45 : 1}
              />
            ))}

            {/* Quiet sea wave ticks */}
            {layout.waves.map((w, idx) => (
              <g
                key={`wave-${idx}`}
                transform={`translate(${w.x}, ${w.y})`}
                stroke={palette.bathymetry}
                strokeWidth="1.4"
                fill="none"
                strokeLinecap="round"
              >
                <path
                  d={`M 0 0 Q ${w.width * 0.25} -4 ${w.width * 0.5} 0 T ${w.width} 0`}
                />
                <path
                  d={`M 6 6 Q ${w.width * 0.3} 2 ${w.width * 0.55} 6`}
                  opacity="0.7"
                />
              </g>
            ))}

            {/* 2. Landmasses with double coastal ink contour */}
            {layout.landPaths.map((d, idx) => (
              <g key={`land-${idx}`}>
                {/* Outer coastal halo */}
                <path
                  d={d}
                  fill="none"
                  stroke={palette.bathymetry}
                  strokeWidth="7"
                  strokeLinejoin="round"
                  opacity={assets.sheets.mapAtlas ? 0.35 : 1}
                />
                {/* Main land surface */}
                <path
                  d={d}
                  fill={palette.landFill}
                  fillOpacity={assets.sheets.mapAtlas ? 0.14 : 0.88}
                  stroke={palette.landShoreStroke}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  opacity={assets.sheets.mapAtlas ? 0.55 : 1}
                />
                {/* Quiet interior stipple */}
                <path
                  d={d}
                  fill={`url(#${uid}-land-stipple)`}
                  opacity={assets.sheets.mapAtlas ? 0.3 : 1}
                />
              </g>
            ))}

            {/* 3. Optional User Custom Atlas Skin */}
            {bgImageUrl && (
              <image
                href={bgImageUrl}
                x="14"
                y="14"
                width="972"
                height="612"
                preserveAspectRatio="xMidYMid slice"
                opacity="0.42"
              />
            )}

            {/* 4. Biome zones (coastal marsh / woodland) */}
            {layout.biomePatches.map((patch, idx) => (
              <path
                key={`biome-${idx}`}
                d={patch.d}
                fill={
                  patch.biome === "marsh" ? palette.marshFill : palette.woodFill
                }
                stroke={palette.hatching}
                strokeWidth="1"
                strokeDasharray="3 4"
              />
            ))}

            {/* Harbor breakwater masonry arc */}
            {layout.breakwaterPath && (
              <path
                d={layout.breakwaterPath}
                fill="none"
                stroke={palette.landShoreStroke}
                strokeWidth="5"
                strokeDasharray="10 3"
                strokeLinecap="round"
              />
            )}

            {/* Evaporation salt pans near Saltwatch Landing */}
            {layout.saltPanGrid.length > 0 && (
              <g stroke={palette.bathymetry} strokeWidth="1" fill={palette.shallows} fillOpacity="0.45">
                {layout.saltPanGrid.map((pan, idx) => (
                  <rect
                    key={`pan-${idx}`}
                    x={pan.x}
                    y={pan.y}
                    width={pan.w}
                    height={pan.h}
                    rx="2"
                  />
                ))}
              </g>
            )}

            {/* Survey graticule across chart */}
            <rect width="1000" height="640" fill={`url(#${uid}-graticule)`} />

            {/* 5. Hand-drawn Terrain Sketches (ridges, pines, marsh reeds) */}
            {layout.ridges.map((r, idx) => (
              <g
                key={`ridge-${idx}`}
                transform={`translate(${r.x}, ${r.y}) scale(${r.scale})`}
                stroke={palette.inkMuted}
                strokeWidth="1.4"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.65"
              >
                <path d="M -18 8 L -3 -9 L 14 8" />
                <path d="M -3 -9 L 2 0 L -2 8" strokeWidth="1" opacity="0.7" />
              </g>
            ))}

            {layout.trees.map((t, idx) => (
              <g
                key={`tree-${idx}`}
                transform={`translate(${t.x}, ${t.y}) scale(${t.scale})`}
                stroke={palette.teal}
                strokeWidth="1.2"
                fill={palette.woodFill}
                opacity="0.78"
              >
                <path d="M 0 -11 L -7 2 H 7 Z" />
                <path d="M 0 -5 L -8 7 H 8 Z" />
                <line x1="0" y1="7" x2="0" y2="11" stroke={palette.inkMuted} />
              </g>
            ))}

            {layout.reeds.map((rd, idx) => (
              <g
                key={`reed-${idx}`}
                transform={`translate(${rd.x}, ${rd.y})`}
                stroke={palette.teal}
                strokeWidth="1.3"
                fill="none"
                strokeLinecap="round"
                opacity="0.7"
              >
                <path d="M -5 5 Q -6 -4 -9 -8" />
                <path d="M 0 6 L 0 -9" />
                <path d="M 5 5 Q 7 -3 10 -7" />
              </g>
            ))}

            {/* 6. Fog / Unmapped Veils */}
            {layout.fogSectors.map((fog, idx) => (
              <g key={`fog-${idx}`} pointerEvents="none">
                <circle
                  cx={fog.x}
                  cy={fog.y}
                  r={fog.r}
                  fill={`url(#${uid}-fog-veil)`}
                />
                <circle
                  cx={fog.x}
                  cy={fog.y}
                  r={fog.r * 0.78}
                  fill={`url(#${uid}-fog-hatch)`}
                  opacity="0.52"
                />
                <circle
                  cx={fog.x}
                  cy={fog.y}
                  r={fog.r * 0.78}
                  fill="none"
                  stroke={palette.fogStroke}
                  strokeWidth="1.2"
                  strokeDasharray="4 6"
                />
                {fog.label && (
                  <text
                    x={fog.x}
                    y={fog.y + 4}
                    textAnchor="middle"
                    fill={palette.inkMuted}
                    fontSize="12"
                    fontStyle="italic"
                    fontFamily="Georgia, serif"
                    paintOrder="stroke"
                    stroke={palette.halo}
                    strokeWidth="4"
                  >
                    {fog.label}
                  </text>
                )}
              </g>
            ))}
            </g>

            {/* 7. Routes Layer */}
            <g style={{ pointerEvents: sandboxMode ? "none" : "auto" }}>
              {layout.routes.map((cr) => (
                <AtlasRouteShape
                  key={cr.route.id}
                  cr={cr}
                  palette={palette}
                  isSelected={selectedRouteId === cr.route.id}
                  isHovered={hoveredId === `route:${cr.route.id}`}
                  reduceMotion={reduceMotion}
                  onSelect={() => onSelectRoute(cr.route.id)}
                  onKeyDown={(e) =>
                    handleKeyActivate(e, () => onSelectRoute(cr.route.id))
                  }
                  onHoverChange={(hover) =>
                    setHoveredId(hover ? `route:${cr.route.id}` : null)
                  }
                />
              ))}
            </g>

            {/* 8. Settlements / Landmarks / Dungeons Layer */}
            {layout.nodes.map((cn) => {
              const isSelected =
                selectedNodeId === cn.node.id && !selectedRouteId;
              const isQuestTarget = questTargetNodeIds.has(cn.node.id);
              const isHovered = hoveredId === `node:${cn.node.id}`;
              return (
                <AtlasNodeShape
                  key={cn.node.id}
                  cn={cn}
                  palette={palette}
                  isSelected={isSelected}
                  isQuestTarget={isQuestTarget}
                  isHovered={isHovered}
                  editPinsMode={editPinsMode}
                  reduceMotion={reduceMotion}
                  onPointerDown={() => onStartPinDrag(cn.node)}
                  onSelect={() => onSelectNode(cn.node.id)}
                  onKeyDown={(e) =>
                    handleKeyActivate(e, () => onSelectNode(cn.node.id))
                  }
                  onHoverChange={(hover) =>
                    setHoveredId(hover ? `node:${cn.node.id}` : null)
                  }
                />
              );
            })}
          </g>

          {/* 9. Cartographic Double-Ruled Frame & Graduated Ticks */}
          <g pointerEvents="none">
          <rect
            x="10"
            y="10"
            width="980"
            height="620"
            rx="8"
            fill="none"
            stroke={palette.frameBorder}
            strokeWidth="2"
          />
          <rect
            x="16"
            y="16"
            width="968"
            height="608"
            rx="5"
            fill="none"
            stroke={palette.frameBorder}
            strokeWidth="1"
            opacity="0.7"
          />
          {/* Alternating scale ticks along top and bottom borders */}
          {[140, 260, 380, 500, 620, 740, 860].map((tx) => (
            <g key={`tick-x-${tx}`} stroke={palette.frameBorder} strokeWidth="1.2">
              <line x1={tx} y1="10" x2={tx} y2="16" />
              <line x1={tx} y1="624" x2={tx} y2="630" />
            </g>
          ))}
          {[120, 220, 320, 420, 520].map((ty) => (
            <g key={`tick-y-${ty}`} stroke={palette.frameBorder} strokeWidth="1.2">
              <line x1="10" y1={ty} x2="16" y2={ty} />
              <line x1="984" y1={ty} x2="990" y2={ty} />
            </g>
          ))}
          </g>

          {/* 10. Top-Left Title Cartouche */}
          <g transform="translate(30, 28)" pointerEvents="none">
            <rect
              x="0"
              y="0"
              width="216"
              height="48"
              rx="4"
              fill={palette.landInner}
              fillOpacity="0.92"
              stroke={palette.frameBorder}
              strokeWidth="1.2"
            />
            <text
              x="12"
              y="20"
              fill={palette.ink}
              fontSize="14"
              fontWeight="700"
              fontFamily="Georgia, serif"
            >
              {world.place}
            </text>
            <text
              x="12"
              y="37"
              fill={palette.inkDim}
              fontSize="11"
              fontFamily="sans-serif"
            >
              {world.title}
            </text>
          </g>

          {/* 11. Top-Right 4-Point Brass & Ink Compass Rose */}
          <g
            transform="translate(936, 62)"
            pointerEvents="none"
            aria-hidden="true"
          >
            <circle
              r="26"
              fill={palette.landInner}
              fillOpacity="0.86"
              stroke={palette.frameBorder}
              strokeWidth="1.2"
            />
            <circle
              r="18"
              fill="none"
              stroke={palette.frameBorder}
              strokeWidth="0.8"
              strokeDasharray="2 3"
            />
            {/* North point (brass) */}
            <polygon points="0,-22 5,-4 -5,-4" fill={palette.brass} />
            {/* South/East/West points */}
            <polygon points="0,22 4,4 -4,4" fill={palette.inkMuted} />
            <polygon points="22,0 4,4 4,-4" fill={palette.inkMuted} />
            <polygon points="-22,0 -4,4 -4,-4" fill={palette.inkMuted} />
            <circle r="3" fill={palette.paperAccent} stroke={palette.brass} strokeWidth="1.2" />
            <text
              x="0"
              y="-29"
              textAnchor="middle"
              fill={palette.brass}
              fontSize="10"
              fontWeight="700"
              fontFamily="Georgia, serif"
            >
              N
            </text>
          </g>

          {/* 12. Bottom-Right League Scale Bar */}
          <g transform="translate(812, 588)" pointerEvents="none">
            <rect
              x="-8"
              y="-14"
              width="160"
              height="34"
              rx="4"
              fill={palette.landInner}
              fillOpacity="0.88"
              stroke={palette.frameBorder}
              strokeWidth="1"
            />
            <line
              x1="4"
              y1="6"
              x2="104"
              y2="6"
              stroke={palette.inkDim}
              strokeWidth="1.5"
            />
            <rect x="4" y="2" width="50" height="4" fill={palette.brass} />
            <rect
              x="54"
              y="2"
              width="50"
              height="4"
              fill="none"
              stroke={palette.inkDim}
              strokeWidth="1"
            />
            <text x="4" y="-2" fill={palette.inkDim} fontSize="10" fontFamily="monospace">
              0
            </text>
            <text
              x="54"
              y="-2"
              textAnchor="middle"
              fill={palette.inkDim}
              fontSize="10"
              fontFamily="monospace"
            >
              {layout.scaleMilesPer100Px}
            </text>
            <text
              x="104"
              y="-2"
              textAnchor="middle"
              fill={palette.inkDim}
              fontSize="10"
              fontFamily="monospace"
            >
              {layout.scaleMilesPer100Px * 2} lg
            </text>
          </g>
        </svg>
      </div>

      {/* Quick-Select Strip for 390px Mobile & Keyboard Convenience */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        aria-label="Chart quick-select"
      >
        {layout.nodes.map((cn) => {
          const active = selectedNodeId === cn.node.id && !selectedRouteId;
          return (
            <button
              key={`qnode-${cn.node.id}`}
              type="button"
              onClick={() => onSelectNode(cn.node.id)}
              className={`px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap transition-colors ${
                active
                  ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-medium"
                  : cn.isCurrent
                    ? "border-[var(--teal)]/60 bg-[var(--panel)] text-[var(--teal)]"
                    : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink-dim)] hover:text-[var(--ink)]"
              }`}
            >
              {cn.isCurrent ? `You: ${cn.node.name}` : cn.node.name}
            </button>
          );
        })}
        {layout.routes.map((cr) => {
          const active = selectedRouteId === cr.route.id;
          return (
            <button
              key={`qroute-${cr.route.id}`}
              type="button"
              onClick={() => onSelectRoute(cr.route.id)}
              className={`px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap transition-colors ${
                active
                  ? "border-[var(--brass)] bg-[var(--brass-soft)] text-[var(--brass)] font-medium"
                  : cr.isActiveJourney
                    ? "border-[var(--teal)] bg-[var(--panel)] text-[var(--teal)]"
                    : "border-[var(--line-soft)] bg-[var(--bg)] text-[var(--ink-faint)] hover:text-[var(--ink)]"
              }`}
            >
              {cr.route.name}
            </button>
          );
        })}
      </div>

      {/* Collapsible Cartographic Legend (unboxed editorial layout, zero static pills) */}
      {showLegend && (
        <div
          data-testid="atlas-legend"
          className="rounded-lg border border-[var(--line-soft)] bg-[var(--panel)] px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[var(--ink-dim)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="6" fill={palette.landInner} stroke={palette.brass} strokeWidth="1.5" />
              <path d="M4 9 V5.5 L7 3.5 L10 5.5 V9 Z" fill="none" stroke={palette.ink} strokeWidth="1.1" />
            </svg>
            <span>Town</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" fill={palette.landInner} stroke={palette.inkDim} strokeWidth="1.4" />
              <circle cx="7" cy="7" r="2" fill={palette.ink} />
            </svg>
            <span>Settlement</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
              <line x1="1" y1="5" x2="19" y2="5" stroke={palette.brass} strokeWidth="2.2" />
            </svg>
            <span>Known Road</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
              <line x1="1" y1="5" x2="19" y2="5" stroke={palette.inkMuted} strokeWidth="2" strokeDasharray="4 3" />
            </svg>
            <span>Rumored Track</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
              <line x1="1" y1="5" x2="19" y2="5" stroke={palette.teal} strokeWidth="3" />
              <circle cx="10" cy="5" r="3" fill={palette.brass} />
            </svg>
            <span>Active Journey</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" fill="none" stroke={palette.teal} strokeWidth="1.6" strokeDasharray="3 2" />
              <circle cx="7" cy="7" r="2.2" fill={palette.teal} />
            </svg>
            <span>Your Position</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <polygon points="7,1 8.8,5.2 13,7 8.8,8.8 7,13 5.2,8.8 1,7 5.2,5.2" fill={palette.brass} />
            </svg>
            <span>Quest Target</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="5.5" fill={palette.fogFill} stroke={palette.fogStroke} strokeDasharray="2 2" />
            </svg>
            <span>Uncharted / Secret</span>
          </span>
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Route Shape Subcomponent
// ---------------------------------------------------------------------------

const AtlasRouteShape: React.FC<{
  cr: CartographicRoute;
  palette: ReturnType<typeof getAtlasPalette>;
  isSelected: boolean;
  isHovered: boolean;
  reduceMotion: boolean;
  onSelect: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onHoverChange: (hover: boolean) => void;
}> = ({
  cr,
  palette,
  isSelected,
  isHovered,
  reduceMotion,
  onSelect,
  onKeyDown,
  onHoverChange,
}) => {
  const isKnown = cr.status === "known";
  const isRumored = cr.status === "rumored";
  const isSecret = cr.status === "secret";
  const isActive = cr.status === "active";

  const strokeColor = isActive
    ? palette.teal
    : isSelected
      ? palette.brass
      : isSecret
        ? palette.rose
        : isRumored
          ? palette.inkMuted
          : palette.inkDim;

  const dashArray = isSecret
    ? "3 6"
    : isRumored
      ? "7 6"
      : cr.danger === "moderate"
        ? "14 5"
        : cr.danger === "high"
          ? "6 4"
          : undefined;

  // Compute milestone bead points along the curve for active or known roads
  const milestones = [0.25, 0.5, 0.75].map((t) => pointOnRouteCurve(cr, t));
  const traveler = isActive ? pointOnRouteCurve(cr, cr.progressRatio) : null;

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`Route ${cr.route.name}: ${cr.status}, ${cr.danger} danger, ${cr.route.length} leagues`}
      aria-pressed={isSelected}
      data-testid={`atlas-route-${cr.route.id}`}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className="cursor-pointer focus:outline-none"
      style={{
        transition: reduceMotion ? undefined : "opacity 160ms ease",
        opacity: isHovered || isSelected || isActive ? 1 : 0.92,
      }}
    >
      {/* Generous invisible hit area for mouse & touch */}
      <path d={cr.pathD} fill="none" stroke="transparent" strokeWidth="32" />
      <rect
        x={Math.min(cr.labelX, (cr.from.x + cr.to.x) / 2) - 70}
        y={Math.min(cr.labelY, (cr.from.y + cr.to.y) / 2) - 20}
        width="160"
        height="48"
        rx="8"
        fill="transparent"
      />

      {/* Road casing (outer dark border for visual clarity over terrain) */}
      <path
        d={cr.pathD}
        fill="none"
        stroke={palette.halo}
        strokeWidth={isActive || isSelected ? 7.5 : 5.5}
        strokeLinecap="round"
        opacity={isRumored ? 0.45 : 0.85}
      />

      {/* Primary roadbed stroke */}
      <path
        d={cr.pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={isActive ? 4 : isSelected ? 3.5 : isKnown ? 2.6 : 2}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        opacity={isRumored ? 0.72 : 0.95}
      />

      {/* Active route milestone pips */}
      {(isActive || isSelected) &&
        milestones.map((pt, idx) => (
          <circle
            key={`ms-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r="2.4"
            fill={palette.halo}
            stroke={isActive ? palette.teal : palette.brass}
            strokeWidth="1.2"
          />
        ))}

      {/* Route Name — clean unboxed cartographic label with halo stroke */}
      <text
        x={cr.labelX}
        y={cr.labelY}
        textAnchor="middle"
        fill={
          isActive
            ? palette.teal
            : isSelected
              ? palette.brass
              : isSecret
                ? palette.rose
                : isRumored
                  ? palette.inkMuted
                  : palette.inkDim
        }
        fontSize={isActive || isSelected ? 15 : 14}
        fontStyle="italic"
        fontWeight={isActive || isSelected ? 600 : 500}
        fontFamily="Georgia, serif"
        paintOrder="stroke"
        stroke={palette.halo}
        strokeWidth="5"
        strokeLinejoin="round"
      >
        {cr.route.name}
        {isRumored ? " ?" : ""}
      </text>

      {/* Advancing Traveler Token */}
      {traveler && (
        <g transform={`translate(${traveler.x}, ${traveler.y})`}>
          <circle
            r="14"
            fill={palette.teal}
            fillOpacity="0.22"
            stroke={palette.teal}
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
          <circle
            r="8.5"
            fill={palette.brass}
            stroke={palette.halo}
            strokeWidth="2"
          />
          <circle r="3" fill={palette.halo} />
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------------------
// Node Shape Subcomponent (Tiered Settlements, Vaults, Outposts)
// ---------------------------------------------------------------------------

const AtlasNodeShape: React.FC<{
  cn: CartographicNode;
  palette: ReturnType<typeof getAtlasPalette>;
  isSelected: boolean;
  isQuestTarget: boolean;
  isHovered: boolean;
  editPinsMode: boolean;
  reduceMotion: boolean;
  onPointerDown: () => void;
  onSelect: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onHoverChange: (hover: boolean) => void;
}> = ({
  cn,
  palette,
  isSelected,
  isQuestTarget,
  isHovered,
  editPinsMode,
  reduceMotion,
  onPointerDown,
  onSelect,
  onKeyDown,
  onHoverChange,
}) => {
  const statusTag = cn.isSecret
    ? "Director Secret"
    : cn.isCurrent
      ? "Current Location"
      : isQuestTarget
        ? "Quest Target"
        : cn.isRumored
          ? "Rumored"
          : cn.node.kind;

  const ringStroke = cn.isSecret
    ? palette.rose
    : isSelected
      ? palette.brass
      : cn.isCurrent
        ? palette.teal
        : cn.isRumored
          ? palette.inkMuted
          : palette.inkDim;

  const scale = isHovered || isSelected ? 1.07 : 1;

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${cn.node.name} (${statusTag})`}
      aria-pressed={isSelected}
      data-testid={`atlas-node-${cn.node.id}`}
      transform={`translate(${cn.x}, ${cn.y})`}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={onKeyDown}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className={
        editPinsMode
          ? "cursor-grab focus:outline-none"
          : "cursor-pointer focus:outline-none"
      }
    >
      {/* Generous invisible hit circle */}
      <circle r="30" fill="transparent" />

      <g
        style={{
          transform: `scale(${scale})`,
          transition: reduceMotion ? undefined : "transform 160ms ease",
        }}
      >
        {/* Outer Current Position Beacon Ring */}
        {cn.isCurrent && (
          <circle
            r={cn.radius + 9}
            fill="none"
            stroke={palette.teal}
            strokeWidth="2"
            strokeDasharray="5 3"
          />
        )}

        {/* Selected Brass Selection Halo */}
        {isSelected && (
          <circle
            r={cn.radius + 5}
            fill="none"
            stroke={palette.brass}
            strokeWidth="1.6"
          />
        )}

        {/* Medallion Body */}
        <circle
          r={cn.radius}
          fill={
            cn.isSecret
              ? palette.paperAccent
              : cn.isCurrent
                ? palette.shallows
                : palette.landInner
          }
          stroke={ringStroke}
          strokeWidth={isSelected ? 2.8 : cn.tier === "capital" ? 2.4 : 2}
          strokeDasharray={cn.isRumored || cn.isSecret ? "4 3" : undefined}
        />

        {/* Tiered Hand-Drawn Iconography inside Medallion */}
        {cn.tier === "capital" && (
          <g
            stroke={cn.isCurrent ? palette.teal : palette.brass}
            strokeWidth="1.5"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {/* Gabled harbor town + clocktower spire */}
            <path d="M -9 7 V -1 L -5 -5 L -1 -1 V 7" />
            <path d="M -1 7 V -4 L 3 -10 L 7 -4 V 7" />
            <line x1="-11" y1="7" x2="11" y2="7" />
            <circle cx="3" cy="-2" r="1.3" fill={palette.brass} />
          </g>
        )}

        {cn.tier === "settlement" && (
          <g
            stroke={cn.isRumored ? palette.inkMuted : palette.ink}
            strokeWidth="1.4"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d="M -7 6 V -1 L 0 -6 L 7 -1 V 6 Z" />
            <line x1="-1" y1="6" x2="-1" y2="2" />
            <line x1="1" y1="6" x2="1" y2="2" />
          </g>
        )}

        {cn.tier === "vault" && (
          <g
            stroke={cn.isSecret ? palette.rose : palette.inkDim}
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
          >
            {/* Submerged arch / iron bars */}
            <path d="M -6 7 V -1 A 6 6 0 0 1 6 -1 V 7" />
            <line x1="-2" y1="-2" x2="-2" y2="7" />
            <line x1="2" y1="-2" x2="2" y2="7" />
          </g>
        )}

        {cn.tier === "outpost" && (
          <g
            stroke={palette.brass}
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
          >
            <path d="M -4 7 L -2 -6 H 2 L 4 7" />
            <circle cx="0" cy="-2" r="1.4" fill={palette.brass} />
          </g>
        )}

        {/* Quest Target Star Crest (upper-right) */}
        {isQuestTarget && (
          <g transform={`translate(${cn.radius - 1}, ${-(cn.radius - 1)})`}>
            <polygon
              points="0,-8 2.2,-2.2 8,0 2.2,2.2 0,8 -2.2,2.2 -8,0 -2.2,-2.2"
              fill={palette.brass}
              stroke={palette.halo}
              strokeWidth="1.4"
            />
          </g>
        )}

        {/* Rumored '?' seal (upper-left) */}
        {cn.isRumored && (
          <g transform={`translate(${-(cn.radius - 2)}, ${-(cn.radius - 2)})`}>
            <circle
              r="7"
              fill={palette.landInner}
              stroke={palette.inkMuted}
              strokeWidth="1.2"
            />
            <text
              y="3.5"
              textAnchor="middle"
              fill={palette.inkDim}
              fontSize="10"
              fontWeight="700"
              fontFamily="sans-serif"
            >
              ?
            </text>
          </g>
        )}
      </g>

      {/* Settlement Label + Subtitle with high-contrast backdrop halo */}
      <text
        x={cn.labelX - cn.x}
        y={cn.labelY - cn.y}
        textAnchor={cn.textAnchor}
        fill={
          cn.isSecret
            ? palette.rose
            : cn.isCurrent
              ? palette.teal
              : cn.isRumored
                ? palette.inkDim
                : palette.ink
        }
        fontSize={cn.tier === "capital" ? 21 : 18}
        fontWeight="700"
        fontFamily="Georgia, serif"
        paintOrder="stroke"
        stroke={palette.halo}
        strokeWidth="6"
        strokeLinejoin="round"
      >
        {cn.node.name}
      </text>

      <text
        x={cn.labelX - cn.x}
        y={cn.subLabelY - cn.y}
        textAnchor={cn.textAnchor}
        fill={
          cn.isSecret
            ? palette.rose
            : isQuestTarget
              ? palette.brass
              : cn.isCurrent
                ? palette.teal
                : palette.inkMuted
        }
        fontSize="13"
        fontWeight="500"
        fontFamily="sans-serif"
        paintOrder="stroke"
        stroke={palette.halo}
        strokeWidth="4.5"
        strokeLinejoin="round"
      >
        {statusTag}
      </text>
    </g>
  );
};
