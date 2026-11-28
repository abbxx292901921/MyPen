import React, { useEffect, useRef } from "react";
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Compass, DoorOpen } from "lucide-react";
import { isTileWalkable } from "../engine/tileMapGen";
import {
  pickRpgTileDrawSpec,
  selectCharacterSpriteLayers,
} from "../engine/kenneyCatalog";
import { useKenneyAssets } from "../services/kenneyAssets";
import type {
  LoreEntry,
  NpcToken,
  PoiInteraction,
  TileKind,
  TileMapData,
  WarpPoint,
} from "../engine/types";

interface TileMapCanvasProps {
  mapData: TileMapData;
  playerPos: { x: number; y: number };
  protagonistName: string;
  protagonistArchetype?: string;
  protagonistEquipmentNames?: string[];
  reduceMotion: boolean;
  worldLore?: LoreEntry[];
  directorOverlay?: boolean;
  onMove: (nx: number, ny: number) => void;
  onTriggerWarp: (warp: WarpPoint) => void;
  onInteractPoi: (poi: PoiInteraction) => void;
  onTalkNpc: (npc: NpcToken) => void;
}

const TILE_PX = 28;

const BIOME_PALETTE: Record<
  string,
  { ground: string; groundAlt: string; road: string; wall: string; roof: string }
> = {
  harbor: {
    ground: "#22322b",
    groundAlt: "#293c34",
    road: "#4c5159",
    wall: "#786c5c",
    roof: "#8f4a3c",
  },
  "coastal-marsh": {
    ground: "#29392c",
    groundAlt: "#314434",
    road: "#5a5346",
    wall: "#6c6356",
    roof: "#7c523b",
  },
  "wooded-causeway": {
    ground: "#213324",
    groundAlt: "#283e2b",
    road: "#5e4e3a",
    wall: "#6b5a48",
    roof: "#5d4332",
  },
  "interior-tavern": {
    ground: "#3b2c20",
    groundAlt: "#453426",
    road: "#523e2d",
    wall: "#241b15",
    roof: "#1b140f",
  },
  "interior-shop": {
    ground: "#342c28",
    groundAlt: "#3e342f",
    road: "#4d413a",
    wall: "#211c1a",
    roof: "#171412",
  },
  "interior-stone": {
    ground: "#2a2f38",
    groundAlt: "#313742",
    road: "#3c4350",
    wall: "#1a1e26",
    roof: "#13161c",
  },
  "river-ford": {
    ground: "#263a2f",
    groundAlt: "#2e4638",
    road: "#5f5b52",
    wall: "#5b554c",
    roof: "#6b4f3a",
  },
  "wooded-clearing": {
    ground: "#243827",
    groundAlt: "#2c4530",
    road: "#5b4f3e",
    wall: "#5b5040",
    roof: "#624632",
  },
  overlook: {
    ground: "#2d3538",
    groundAlt: "#364044",
    road: "#575b61",
    wall: "#4e5157",
    roof: "#695542",
  },
};

export const TileMapCanvas: React.FC<TileMapCanvasProps> = ({
  mapData,
  playerPos,
  protagonistName,
  protagonistArchetype = "Adventurer",
  protagonistEquipmentNames = [],
  reduceMotion,
  worldLore = [],
  directorOverlay = false,
  onMove,
  onTriggerWarp,
  onInteractPoi,
  onTalkNpc,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animPhaseRef = useRef(0);
  const { ready, sheets } = useKenneyAssets();

  // Adjacent interactions within Manhattan distance <= 1
  const standingWarp = mapData.warps.find(
    (w) => w.x === playerPos.x && w.y === playerPos.y,
  );
  const nearbyWarp =
    standingWarp ||
    mapData.warps.find(
      (w) => Math.abs(w.x - playerPos.x) + Math.abs(w.y - playerPos.y) <= 1,
    );
  const nearbyNpc = mapData.npcs.find(
    (n) => Math.abs(n.x - playerPos.x) + Math.abs(n.y - playerPos.y) <= 1,
  );
  const nearbyPoi = mapData.pois.find(
    (p) => Math.abs(p.x - playerPos.x) + Math.abs(p.y - playerPos.y) <= 1,
  );
  const nearbyPoiLore = nearbyPoi
    ? worldLore.find(
        (l) =>
          l.id === nearbyPoi.loreId ||
          l.title.toLowerCase() === nearbyPoi.name.toLowerCase() ||
          l.tags.some((t) => nearbyPoi.name.toLowerCase().includes(t.toLowerCase())),
      ) || null
    : null;

  const attemptStep = (dx: number, dy: number) => {
    const nx = playerPos.x + dx;
    const ny = playerPos.y + dy;
    if (nx < 0 || ny < 0 || nx >= mapData.width || ny >= mapData.height) return;
    const targetWarp = mapData.warps.find((w) => w.x === nx && w.y === ny);
    const tile = mapData.tiles[ny][nx];
    if (!isTileWalkable(tile)) return;
    onMove(nx, ny);
    if (targetWarp) {
      onTriggerWarp(targetWarp);
    }
  };

  // Keyboard navigation when canvas container or window receives WASD / Arrows (if not typing in input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        attemptStep(0, -1);
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        attemptStep(0, 1);
      } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        attemptStep(-1, 0);
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        attemptStep(1, 0);
      } else if (e.key === "e" || e.key === "E") {
        if (nearbyNpc) onTalkNpc(nearbyNpc);
        else if (nearbyPoi) onInteractPoi(nearbyPoi);
        else if (nearbyWarp) onTriggerWarp(nearbyWarp);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playerPos.x, playerPos.y, mapData.id, nearbyNpc, nearbyPoi, nearbyWarp]);

  // Draw Canvas 2D map with camera following player
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const viewW = canvas.width;
    const viewH = canvas.height;
    const pal = BIOME_PALETTE[mapData.biome] || BIOME_PALETTE.harbor;

    const drawFrame = (ts: number) => {
      animPhaseRef.current = reduceMotion ? 0 : Math.floor(ts / 450) % 2;
      const worldW = mapData.width * TILE_PX;
      const worldH = mapData.height * TILE_PX;

      let camX = playerPos.x * TILE_PX + TILE_PX / 2 - viewW / 2;
      let camY = playerPos.y * TILE_PX + TILE_PX / 2 - viewH / 2;
      camX =
        worldW <= viewW
          ? -(viewW - worldW) / 2
          : Math.max(0, Math.min(worldW - viewW, camX));
      camY =
        worldH <= viewH
          ? -(viewH - worldH) / 2
          : Math.max(0, Math.min(worldH - viewH, camY));

      ctx.fillStyle = "#0b0e13";
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.save();
      ctx.translate(-Math.round(camX), -Math.round(camY));
      ctx.imageSmoothingEnabled = false;

      const rpgSheet = sheets.rpg;
      const charSheet = sheets.characters;

      for (let y = 0; y < mapData.height; y += 1) {
        for (let x = 0; x < mapData.width; x += 1) {
          const tile = mapData.tiles[y][x];
          const px = x * TILE_PX;
          const py = y * TILE_PX;
          if (rpgSheet) {
            const spec = pickRpgTileDrawSpec(tile, mapData.tiles, x, y, mapData.biome);
            ctx.drawImage(
              rpgSheet,
              spec.baseRect.x,
              spec.baseRect.y,
              spec.baseRect.w,
              spec.baseRect.h,
              px,
              py,
              TILE_PX,
              TILE_PX,
            );
            if (spec.overlayRect) {
              ctx.drawImage(
                rpgSheet,
                spec.overlayRect.x,
                spec.overlayRect.y,
                spec.overlayRect.w,
                spec.overlayRect.h,
                px,
                py,
                TILE_PX,
                TILE_PX,
              );
            }
            if (tile === "water" && animPhaseRef.current === 1) {
              ctx.fillStyle = "rgba(180, 225, 245, 0.14)";
              ctx.fillRect(px + 6, py + 9, 8, 2);
              ctx.fillRect(px + 11, py + 19, 7, 2);
            } else if (tile === "lamp") {
              ctx.fillStyle = "rgba(240, 207, 154, 0.18)";
              ctx.beginPath();
              ctx.arc(px + TILE_PX / 2, py + TILE_PX / 2, 12, 0, Math.PI * 2);
              ctx.fill();
            } else if (tile === "door" || tile === "exit") {
              ctx.strokeStyle = "rgba(217, 166, 92, 0.55)";
              ctx.lineWidth = 1.5;
              ctx.strokeRect(px + 1, py + 1, TILE_PX - 2, TILE_PX - 2);
            }
          } else {
            drawTile(ctx, tile, px, py, TILE_PX, pal, animPhaseRef.current, (x + y) % 2 === 0);
          }
        }
      }

      // Draw POI markers
      for (const poi of mapData.pois) {
        const px = poi.x * TILE_PX + TILE_PX / 2;
        const py = poi.y * TILE_PX + TILE_PX / 2;
        ctx.fillStyle = "rgba(103, 195, 164, 0.28)";
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#67c3a4";
        ctx.fillRect(px - 3, py - 3, 6, 6);
      }

      // Draw NPC tokens
      for (const npc of mapData.npcs) {
        const nx = npc.x * TILE_PX;
        const ny = npc.y * TILE_PX;
        if (charSheet) {
          ctx.fillStyle = "rgba(0,0,0,0.4)";
          ctx.beginPath();
          ctx.ellipse(nx + TILE_PX / 2, ny + TILE_PX - 4, 8, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          const stack = selectCharacterSpriteLayers(npc.role, npc.npcId || npc.name);
          for (const layer of stack.layers) {
            ctx.drawImage(
              charSheet,
              layer.rect.x,
              layer.rect.y,
              layer.rect.w,
              layer.rect.h,
              nx,
              ny,
              TILE_PX,
              TILE_PX,
            );
          }
        } else {
          drawCharacterToken(
            ctx,
            nx,
            ny,
            TILE_PX,
            npc.spriteHue || "#d9a65c",
            npc.name.slice(0, 1).toUpperCase(),
          );
        }
      }

      // Draw Player token
      const px = playerPos.x * TILE_PX;
      const py = playerPos.y * TILE_PX;
      if (charSheet) {
        ctx.fillStyle = "rgba(0,0,0,0.48)";
        ctx.beginPath();
        ctx.ellipse(px + TILE_PX / 2, py + TILE_PX - 4, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(240, 207, 154, 0.85)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px + TILE_PX / 2, py + TILE_PX / 2, TILE_PX / 2 - 2, 0, Math.PI * 2);
        ctx.stroke();
        const playerStack = selectCharacterSpriteLayers(
          protagonistArchetype,
          protagonistName,
          protagonistEquipmentNames,
        );
        for (const layer of playerStack.layers) {
          ctx.drawImage(
            charSheet,
            layer.rect.x,
            layer.rect.y,
            layer.rect.w,
            layer.rect.h,
            px,
            py,
            TILE_PX,
            TILE_PX,
          );
        }
      } else {
        drawCharacterToken(
          ctx,
          px,
          py,
          TILE_PX,
          "#f0cf9a",
          protagonistName.slice(0, 1).toUpperCase() || "P",
          true,
        );
      }

      ctx.restore();

      if (!reduceMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(0);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    mapData,
    playerPos.x,
    playerPos.y,
    protagonistName,
    protagonistArchetype,
    protagonistEquipmentNames,
    reduceMotion,
    ready,
    sheets,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;

    const viewW = canvas.width;
    const viewH = canvas.height;
    const worldW = mapData.width * TILE_PX;
    const worldH = mapData.height * TILE_PX;
    let camX = playerPos.x * TILE_PX + TILE_PX / 2 - viewW / 2;
    let camY = playerPos.y * TILE_PX + TILE_PX / 2 - viewH / 2;
    camX =
      worldW <= viewW
        ? -(viewW - worldW) / 2
        : Math.max(0, Math.min(worldW - viewW, camX));
    camY =
      worldH <= viewH
        ? -(viewH - worldH) / 2
        : Math.max(0, Math.min(worldH - viewH, camY));

    const tx = Math.floor((clickX + camX) / TILE_PX);
    const ty = Math.floor((clickY + camY) / TILE_PX);
    if (tx < 0 || ty < 0 || tx >= mapData.width || ty >= mapData.height) return;

    const dx = tx - playerPos.x;
    const dy = ty - playerPos.y;
    if (dx === 0 && dy === 0) return;

    if (Math.abs(dx) >= Math.abs(dy)) {
      attemptStep(dx > 0 ? 1 : -1, 0);
    } else {
      attemptStep(0, dy > 0 ? 1 : -1);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative rounded-xl border border-[var(--line)] bg-[#0b0e13] overflow-hidden">
        <canvas
          ref={canvasRef}
          width={560}
          height={360}
          data-testid="tile-map-canvas"
          data-kenney-ready={sheets.rpg && sheets.characters ? "true" : "false"}
          onClick={handleCanvasClick}
          className="w-full h-auto block pixel-canvas cursor-crosshair"
          aria-label={`Walkable tile map of ${mapData.name}. Use WASD, arrow keys, D-pad, or tap tiles to move.`}
        />
        <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-black/70 text-[11px] font-mono-tab text-[#e9e3d7]">
          {mapData.name} · ({playerPos.x}, {playerPos.y})
        </div>
      </div>

      {/* Context Interaction & Touch D-Pad Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3">
        {/* Touch / Click D-pad */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Movement controls">
          <button
            type="button"
            onClick={() => attemptStep(-1, 0)}
            aria-label="Move west"
            className="grid place-items-center w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => attemptStep(0, -1)}
              aria-label="Move north"
              className="grid place-items-center w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
            >
              <ArrowUp className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => attemptStep(0, 1)}
              aria-label="Move south"
              className="grid place-items-center w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
            >
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => attemptStep(1, 0)}
            aria-label="Move east"
            className="grid place-items-center w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brass)]"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="hidden sm:inline ml-2 text-[11px] text-[var(--ink-faint)]">
            WASD / Arrows · Tap tile
          </span>
        </div>

        {/* Context Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {nearbyNpc && (
            <button
              type="button"
              onClick={() => onTalkNpc(nearbyNpc)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--brass)] text-[#1a1208] text-xs font-semibold whitespace-nowrap"
            >
              <span>Talk to {nearbyNpc.name}</span>
            </button>
          )}
          {nearbyPoi && (
            <button
              type="button"
              onClick={() => onInteractPoi(nearbyPoi)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--teal)]/60 bg-[var(--bg)] text-[var(--teal)] text-xs font-medium whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Inspect {nearbyPoi.name}</span>
            </button>
          )}
          {nearbyWarp && (
            <button
              type="button"
              onClick={() => onTriggerWarp(nearbyWarp)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brass)] bg-[var(--bg)] text-[var(--brass)] text-xs font-medium whitespace-nowrap"
            >
              <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{nearbyWarp.label}</span>
            </button>
          )}
          {!nearbyNpc && !nearbyPoi && !nearbyWarp && (
            <span className="text-xs text-[var(--ink-faint)]">
              Walk near a door, NPC, or lantern marker to interact.
            </span>
          )}
        </div>
      </div>

      {nearbyPoi && (
        <div
          data-testid="nearby-poi-card"
          className="rounded-xl border border-[var(--teal)]/40 bg-[var(--panel)] p-3 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-literary text-sm text-[var(--ink)]">
              {nearbyPoi.name}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-[var(--teal)]">
              {nearbyPoi.kind}
            </span>
          </div>
          <p className="text-[var(--ink-dim)] leading-relaxed">
            {nearbyPoi.description}
          </p>
          {nearbyPoiLore && (
            <div className="pt-1.5 border-t border-[var(--line-soft)] space-y-1">
              <div className="text-[11px] font-medium text-[var(--brass)]">
                Public Lore · {nearbyPoiLore.title}
              </div>
              <p className="text-[11px] text-[var(--ink-dim)] leading-relaxed">
                {nearbyPoiLore.publicText}
              </p>
              {directorOverlay && nearbyPoiLore.directorSecret && (
                <p className="text-[11px] text-[var(--rose)] leading-relaxed">
                  Director Secret: {nearbyPoiLore.directorSecret}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: TileKind,
  px: number,
  py: number,
  size: number,
  pal: { ground: string; groundAlt: string; road: string; wall: string; roof: string },
  animPhase: number,
  checker: boolean,
): void {
  if (tile === "grass") {
    ctx.fillStyle = checker ? pal.ground : pal.groundAlt;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fillRect(px + 6, py + 8, 2, 4);
    ctx.fillRect(px + 18, py + 18, 2, 4);
    return;
  }
  if (tile === "floor") {
    ctx.fillStyle = checker ? pal.ground : pal.groundAlt;
    ctx.fillRect(px, py, size, size);
    ctx.strokeStyle = "rgba(0,0,0,0.22)";
    ctx.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
    return;
  }
  if (tile === "road") {
    ctx.fillStyle = pal.road;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fillRect(px + 4, py + 5, 7, 5);
    ctx.fillRect(px + 15, py + 16, 8, 5);
    return;
  }
  if (tile === "water") {
    ctx.fillStyle = animPhase === 0 ? "#1a384c" : "#1e4157";
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#4d8ca8";
    ctx.fillRect(px + 5 + animPhase * 3, py + 9, 8, 2);
    ctx.fillRect(px + 11 - animPhase * 2, py + 19, 7, 2);
    return;
  }
  if (tile === "bridge" || tile === "dock") {
    ctx.fillStyle = "#1a384c";
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#6e5137";
    ctx.fillRect(px + 1, py + 2, size - 2, size - 4);
    ctx.fillStyle = "#4c3724";
    for (let i = 6; i < size; i += 7) {
      ctx.fillRect(px + 2, py + i, size - 4, 1);
    }
    return;
  }
  if (tile === "wall") {
    ctx.fillStyle = pal.wall;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(px, py + size - 5, size, 5);
    ctx.fillStyle = "#d9a65c";
    ctx.fillRect(px + 9, py + 8, 10, 8);
    return;
  }
  if (tile === "roof") {
    ctx.fillStyle = pal.roof;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(px, py + size - 3, size, 3);
    return;
  }
  if (tile === "door" || tile === "exit") {
    ctx.fillStyle = tile === "door" ? "#3b2818" : pal.road;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#d9a65c";
    ctx.fillRect(px + 6, py + 5, size - 12, size - 8);
    ctx.fillStyle = "#1a1208";
    ctx.fillRect(px + size - 11, py + 13, 3, 3);
    return;
  }
  if (tile === "tree") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#3a291a";
    ctx.fillRect(px + 11, py + 16, 6, 9);
    ctx.fillStyle = "#1f472c";
    ctx.beginPath();
    ctx.arc(px + size / 2, py + 12, 10, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (tile === "bush") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#2b5739";
    ctx.beginPath();
    ctx.arc(px + size / 2, py + size / 2 + 2, 8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (tile === "counter" || tile === "table") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = tile === "counter" ? "#7a5332" : "#614228";
    ctx.fillRect(px + 3, py + 4, size - 6, size - 8);
    return;
  }
  if (tile === "lamp") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(217, 166, 92, 0.25)";
    ctx.beginPath();
    ctx.arc(px + size / 2, py + size / 2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0cf9a";
    ctx.fillRect(px + 11, py + 10, 6, 8);
    return;
  }
  if (tile === "shrine") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#67c3a4";
    ctx.fillRect(px + 8, py + 7, 12, 14);
    ctx.fillStyle = "#e9e3d7";
    ctx.fillRect(px + 11, py + 10, 6, 6);
  }
}

function drawCharacterToken(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  color: string,
  initial: string,
  isPlayer = false,
): void {
  const cx = px + size / 2;
  const cy = py + size / 2;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 8, 8, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - 1, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = isPlayer ? 2.2 : 1.5;
  ctx.strokeStyle = isPlayer ? "#0b0e13" : "#18202b";
  ctx.stroke();

  ctx.fillStyle = "#0b0e13";
  ctx.font = "bold 10px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(initial, cx, cy);
}
