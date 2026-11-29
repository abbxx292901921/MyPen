import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpen, Maximize2, ZoomIn } from "lucide-react";
import {
  ATLAS_VIEWBOX,
  buildAtlasCartographyLayout,
  getAtlasPalette,
  pointOnRoutePolyline,
  type AtlasParticle,
  type AtlasSeaCreature,
  type CartographicNode,
  type CartographicRoute,
} from "../engine/atlasCartography";
import {
  CONTINENT_CELL_H,
  CONTINENT_CELL_W,
  CONTINENT_HEIGHT,
  CONTINENT_WIDTH,
  deriveContinentFromWorld,
} from "../engine/continentGen";
import {
  drawContinentTerrainSpec,
  getMapPackRect,
  MAP_PIN_TILES,
  MAP_RIPPLE_TILE_ID,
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
  sandboxMode?: boolean;
  reduceMotion: boolean;
  theme?: "ink" | "paper";
  bgImageUrl: string | null;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelectNode: (nodeId: string) => void;
  onSelectRoute: (routeId: string) => void;
  onSandboxCellClick?: (gx: number, gy: number, atlasX: number, atlasY: number) => void;
}

function computeViewBox(
  zoomLevel: "fit" | "focus",
  sandboxMode: boolean,
  focusCoords: { x: number; y: number } | null,
): { x: number; y: number; w: number; h: number } {
  if (zoomLevel === "fit" || sandboxMode || !focusCoords) {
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

function drawSeaCreatureStamp(
  ctx: CanvasRenderingContext2D,
  creature: AtlasSeaCreature,
  palette: ReturnType<typeof getAtlasPalette>,
): void {
  ctx.save();
  ctx.translate(creature.x, creature.y);
  ctx.scale(creature.scale, creature.scale);
  ctx.strokeStyle = palette.bathymetry;
  ctx.fillStyle = palette.shallows;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = 0.72;

  if (creature.kind === "sea-serpent") {
    // Three arched serpentine coils + crested head emerging from deep water
    ctx.beginPath();
    ctx.moveTo(-26, 6);
    ctx.quadraticCurveTo(-18, -10, -10, 6);
    ctx.quadraticCurveTo(-2, -12, 6, 6);
    ctx.quadraticCurveTo(14, -9, 22, 4);
    ctx.lineTo(29, -4);
    ctx.lineTo(24, -1);
    ctx.stroke();

    // Subtle crest fin + eye speck
    ctx.beginPath();
    ctx.arc(24, -4, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = palette.brass;
    ctx.fill();

    // Water disturbance wake
    ctx.beginPath();
    ctx.moveTo(-28, 9);
    ctx.lineTo(26, 9);
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else {
    // Kraken mantle + radiating curled tentacles
    ctx.beginPath();
    ctx.ellipse(0, -6, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const tentacles = [
      "M -5 2 Q -14 10 -20 3",
      "M -3 3 Q -9 14 -13 11",
      "M 3 3 Q 9 14 13 11",
      "M 5 2 Q 14 10 20 3",
    ];
    for (const d of tentacles) {
      const p = new Path2D(d);
      ctx.stroke(p);
    }
  }

  ctx.restore();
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
  sandboxMode = false,
  reduceMotion,
  theme = "ink",
  bgImageUrl,
  svgRef,
  onSelectNode,
  onSelectRoute,
  onSandboxCellClick,
}) => {
  const uid = useId().replace(/:/g, "");
  const [zoomMode, setZoomMode] = useState<"fit" | "focus">("fit");
  const [showLegend, setShowLegend] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const continentCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particleElsRef = useRef<Record<string, SVGGElement | null>>({});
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
      }),
    [world, visibleNodes, discoveredIds, currentNodeId, journey, directorOverlay],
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
    () => computeViewBox(zoomMode, sandboxMode, focusCoords),
    [zoomMode, sandboxMode, focusCoords],
  );

  // Render Kenney mapPack_spritesheet.png terrain, transitions, roads, landmarks,
  // sparse ocean ripples, mythic sea creatures, and Kenney pin markers at native 1600x1024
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
    ctx.imageSmoothingEnabled = true;

    const rippleRect = getMapPackRect(MAP_RIPPLE_TILE_ID);

    for (let gy = 0; gy < continentGrid.height; gy += 1) {
      for (let gx = 0; gx < continentGrid.width; gx += 1) {
        const dx = gx * CONTINENT_CELL_W;
        const dy = gy * CONTINENT_CELL_H;
        const cell = continentGrid.terrain[gy]?.[gx] ?? "water";

        if (mapAtlas) {
          const tSpec = pickContinentTerrainTile(continentGrid.terrain, gx, gy);
          drawContinentTerrainSpec(
            ctx,
            mapAtlas,
            tSpec,
            dx,
            dy,
            CONTINENT_CELL_W,
            CONTINENT_CELL_H,
          );

          // Sparse water ripples in deep sea tiles (no noisy wave ticks everywhere)
          if (
            cell === "water" &&
            tSpec.tileId !== 187 &&
            ((gx * 17 + gy * 31) % 19 === 0)
          ) {
            ctx.save();
            ctx.globalAlpha = 0.55;
            ctx.drawImage(
              mapAtlas,
              rippleRect.x,
              rippleRect.y,
              rippleRect.w,
              rippleRect.h,
              dx,
              dy,
              CONTINENT_CELL_W,
              CONTINENT_CELL_H,
            );
            ctx.restore();
          }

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

    // Kenney landmarks & roguelite tree stamps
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

    // Sparse mythic sea monsters in deep ocean cells
    for (const creature of layout.seaCreatures) {
      drawSeaCreatureStamp(ctx, creature, palette);
    }

    // Kenney map pack POI pin stamps centered cleanly at each static node position
    if (mapAtlas) {
      for (const cn of layout.nodes) {
        const pinTileId = MAP_PIN_TILES[cn.pinColor] ?? MAP_PIN_TILES.green;
        const pRect = getMapPackRect(pinTileId);
        const drawSize = cn.tier === "capital" ? 30 : 25;
        ctx.drawImage(
          mapAtlas,
          pRect.x,
          pRect.y,
          pRect.w,
          pRect.h,
          cn.x - drawSize / 2,
          cn.y - drawSize / 2,
          drawSize,
          drawSize,
        );
      }
    }

    // Subtle cartographic grid lines when sandbox painting is active
    if (sandboxMode) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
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
  }, [
    continentGrid,
    activeBox,
    assets.sheets.mapAtlas,
    palette,
    sandboxMode,
    layout.seaCreatures,
    layout.nodes,
  ]);

  // Lightweight atmospheric particle drift (smoke/fog/embers/clouds) via direct SVG transform
  useEffect(() => {
    const resetPositions = () => {
      for (const p of layout.particles) {
        const el = particleElsRef.current[p.id];
        if (el) {
          el.setAttribute("transform", `translate(${p.x}, ${p.y})`);
        }
      }
    };

    resetPositions();
    if (reduceMotion || layout.particles.length === 0) return;

    let rafId = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      const dt = (now - startMs) / 1000;
      for (const p of layout.particles) {
        const el = particleElsRef.current[p.id];
        if (!el) continue;
        if (p.kind === "smoke" || p.kind === "ember") {
          const cycle = (dt * 0.45) % 1;
          const px = p.x + p.vx * cycle * 3.5;
          const py = p.y + p.vy * cycle * 4.5;
          el.setAttribute("transform", `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
          el.setAttribute("opacity", String((p.alpha * (1 - cycle * 0.65)).toFixed(2)));
        } else {
          const spanW = ATLAS_VIEWBOX.width - 60;
          const rawX = p.x + p.vx * dt;
          const px = 30 + (((rawX - 30) % spanW) + spanW) % spanW;
          const py = Math.max(40, Math.min(600, p.y + Math.sin(dt * 0.6 + p.x) * 4));
          el.setAttribute("transform", `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [layout.particles, reduceMotion]);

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
            disabled={sandboxMode}
            onClick={() => setZoomMode((z) => (z === "fit" ? "focus" : "fit"))}
            aria-pressed={zoomMode === "focus" && !sandboxMode}
            data-testid="atlas-zoom-toggle"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--panel)] text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)] hover:border-[var(--brass)] disabled:opacity-45 whitespace-nowrap"
          >
            {zoomMode === "focus" && !sandboxMode ? (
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

      {/* Main Kenney 1600x1024 Smoothed Canvas + Lightweight Vector Overlay */}
      <div
        className="relative rounded-xl border border-[var(--line)] overflow-hidden"
        style={{ backgroundColor: palette.seaDeep }}
      >
        <canvas
          ref={continentCanvasRef}
          width={CONTINENT_WIDTH * 64}
          height={CONTINENT_HEIGHT * 64}
          data-testid="continent-canvas"
          data-kenney-ready={assets.sheets.mapAtlas ? "true" : "false"}
          className="absolute inset-0 w-full h-full pointer-events-none block"
        />
        <svg
          ref={svgRef}
          viewBox={`${activeBox.x} ${activeBox.y} ${activeBox.w} ${activeBox.h}`}
          data-testid="regional-atlas-svg"
          data-theme-mode={theme}
          data-zoom-mode={sandboxMode ? "fit" : zoomMode}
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

            <clipPath id={`${uid}-chart-clip`}>
              <rect x="14" y="14" width="972" height="612" rx="6" />
            </clipPath>
          </defs>

          <g clipPath={`url(#${uid}-chart-clip)`}>
            {/* Optional User Custom Atlas Skin */}
            {bgImageUrl && (
              <image
                href={bgImageUrl}
                x="14"
                y="14"
                width="972"
                height="612"
                preserveAspectRatio="xMidYMid slice"
                opacity="0.38"
                pointerEvents="none"
              />
            )}

            {/* Subtle surveyor graticule across chart */}
            <rect
              width="1000"
              height="640"
              fill={`url(#${uid}-graticule)`}
              pointerEvents="none"
            />

            {/* Atmospheric drifting particles (mist, cloud shadows, hearth smoke/embers) */}
            <g data-testid="atlas-particles" pointerEvents="none">
              {layout.particles.map((p: AtlasParticle) => (
                <g
                  key={p.id}
                  ref={(el) => {
                    particleElsRef.current[p.id] = el;
                  }}
                  transform={`translate(${p.x}, ${p.y})`}
                  opacity={p.alpha}
                >
                  {p.kind === "cloud" ? (
                    <ellipse
                      rx={p.radius}
                      ry={p.radius * 0.48}
                      fill={palette.halo}
                    />
                  ) : p.kind === "ember" ? (
                    <circle r={p.radius} fill={palette.brass} />
                  ) : p.kind === "smoke" ? (
                    <circle r={p.radius} fill={palette.inkDim} />
                  ) : (
                    <ellipse
                      rx={p.radius * 1.3}
                      ry={p.radius * 0.45}
                      fill={palette.paperAccent}
                    />
                  )}
                </g>
              ))}
            </g>

            {/* Routes Layer */}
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

            {/* Static POI Pins (non-draggable) & de-overlapped labels */}
            {layout.nodes.map((cn) => {
              const isSelected =
                selectedNodeId === cn.node.id && !selectedRouteId;
              const isQuestTarget = questTargetNodeIds.has(cn.node.id);
              const isHovered = hoveredId === `node:${cn.node.id}`;
              return (
                <AtlasNodeShape
                  key={cn.node.id}
                  cn={cn}
                  hasKenneyAtlas={Boolean(assets.sheets.mapAtlas)}
                  palette={palette}
                  isSelected={isSelected}
                  isQuestTarget={isQuestTarget}
                  isHovered={isHovered}
                  reduceMotion={reduceMotion}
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

          {/* Cartographic Double-Ruled Frame & Graduated Ticks */}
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

          {/* Top-Left Title Cartouche */}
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

          {/* Top-Right 4-Point Brass & Ink Compass Rose */}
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
            <polygon points="0,-22 5,-4 -5,-4" fill={palette.brass} />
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

          {/* Bottom-Right League Scale Bar */}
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

      {/* Collapsible Cartographic Legend */}
      {showLegend && (
        <div
          data-testid="atlas-legend"
          className="rounded-lg border border-[var(--line-soft)] bg-[var(--panel)] px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[var(--ink-dim)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="6" fill={palette.landInner} stroke={palette.brass} strokeWidth="1.5" />
              <circle cx="7" cy="7" r="2.2" fill={palette.brass} />
            </svg>
            <span>Town / Capital</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" fill={palette.landInner} stroke={palette.inkDim} strokeWidth="1.4" />
              <circle cx="7" cy="7" r="2" fill={palette.ink} />
            </svg>
            <span>Settlement</span>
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
  const isRumored = cr.status === "rumored";
  const isSecret = cr.status === "secret";
  const isActive = cr.status === "active";

  const traveler = isActive ? pointOnRoutePolyline(cr.waypoints, cr.progressRatio) : null;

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
        opacity: isHovered || isSelected || isActive ? 1 : isRumored ? 0.85 : 0.96,
      }}
    >
      {/* Wide transparent click target along autotiled road */}
      <path d={cr.pathD} fill="none" stroke="transparent" strokeWidth="32" />
      <rect
        x={cr.labelX - 75}
        y={cr.labelY - 18}
        width="150"
        height="34"
        rx="8"
        fill="transparent"
      />

      <text
        x={cr.labelX}
        y={cr.labelY}
        textAnchor="middle"
        fill={
          isActive
            ? "#fef08a"
            : isSelected
              ? "#fde047"
              : isSecret
                ? palette.rose
                : isRumored
                  ? palette.inkDim
                  : palette.ink
        }
        fontSize={isActive || isSelected ? 14 : 13}
        fontStyle="italic"
        fontWeight={isActive || isSelected ? 700 : 600}
        fontFamily="Georgia, serif"
        paintOrder="stroke"
        stroke={palette.halo}
        strokeWidth="5"
        strokeLinejoin="round"
      >
        {cr.route.name}
        {isRumored ? " ?" : ""}
      </text>

      {traveler && (
        <g transform={`translate(${traveler.x}, ${traveler.y})`}>
          <circle
            r="14"
            fill="#22c55e"
            fillOpacity="0.22"
            stroke="#22c55e"
            strokeWidth="1.6"
            strokeDasharray="3 2"
          />
          <circle
            r="8.5"
            fill="#facc15"
            stroke="#0f172a"
            strokeWidth="2.2"
          />
          <circle r="3" fill="#0f172a" />
        </g>
      )}
    </g>
  );
};

// ---------------------------------------------------------------------------
// Static POI Pin Subcomponent (non-draggable)
// ---------------------------------------------------------------------------

const AtlasNodeShape: React.FC<{
  cn: CartographicNode;
  hasKenneyAtlas: boolean;
  palette: ReturnType<typeof getAtlasPalette>;
  isSelected: boolean;
  isQuestTarget: boolean;
  isHovered: boolean;
  reduceMotion: boolean;
  onSelect: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onHoverChange: (hover: boolean) => void;
}> = ({
  cn,
  hasKenneyAtlas,
  palette,
  isSelected,
  isQuestTarget,
  isHovered,
  reduceMotion,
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
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onKeyDown={onKeyDown}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className="cursor-pointer focus:outline-none"
    >
      <circle r="30" fill="transparent" />

      {/* Leader line only when label was displaced to avoid collision */}
      {cn.leaderLine && (
        <line
          x1={cn.leaderLine.x1 - cn.x}
          y1={cn.leaderLine.y1 - cn.y}
          x2={cn.leaderLine.x2 - cn.x}
          y2={cn.leaderLine.y2 - cn.y}
          stroke={palette.inkMuted}
          strokeWidth="1"
          strokeDasharray="2 2"
          opacity="0.7"
          pointerEvents="none"
        />
      )}

      <g
        style={{
          transform: `scale(${scale})`,
          transition: reduceMotion ? undefined : "transform 160ms ease",
        }}
      >
        {cn.isCurrent && (
          <circle
            r={cn.radius + 9}
            fill="none"
            stroke={palette.teal}
            strokeWidth="2"
            strokeDasharray="5 3"
          />
        )}

        {isSelected && (
          <circle
            r={cn.radius + 5}
            fill="none"
            stroke={palette.brass}
            strokeWidth="1.6"
          />
        )}

        <circle
          r={cn.radius}
          fill={hasKenneyAtlas ? "transparent" : palette.landInner}
          stroke={ringStroke}
          strokeWidth={isSelected ? 2.6 : cn.tier === "capital" ? 2.2 : 1.8}
          strokeDasharray={cn.isRumored || cn.isSecret ? "4 3" : undefined}
        />

        {!hasKenneyAtlas && (
          <circle
            r={cn.tier === "capital" ? 5 : 4}
            fill={cn.isCurrent ? palette.teal : palette.brass}
          />
        )}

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
        fontSize={cn.tier === "capital" ? 20 : 17}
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
        fontSize="12.5"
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
