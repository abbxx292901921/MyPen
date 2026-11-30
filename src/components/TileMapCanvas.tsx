import React, { useEffect, useMemo, useRef } from "react";
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Compass, DoorOpen } from "lucide-react";
import { canStepElevation, findNearestWalkableTile } from "../engine/tileMapGen";
import {
  pickRpgTileDrawSpec,
  selectCharacterSpriteLayers,
  type RpgDrawOptions,
} from "../engine/kenneyCatalog";
import {
  CUTE_RECTS,
  WORLD_BIOME_THEMES,
  getAnimatedSpriteRect,
  pickBeachRect,
  pickFarmLandRect,
  pickFenceRect,
  pickThreeBySixRect,
} from "../engine/cuteFantasyCatalog";
import { drawCaveWaterTile, drawGreyboxTile, isGreyboxTile } from "../engine/greyboxCatalog";
import { drawProceduralRoofTile } from "../engine/roofCatalog";
import { getTintedSpriteCanvas, useKenneyAssets } from "../services/kenneyAssets";
import type {
  CharacterPaperDoll,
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
  protagonistPaperDoll?: CharacterPaperDoll | null;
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
  protagonistPaperDoll = null,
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
  const drawFrameRef = useRef<((ts: number) => void) | null>(null);
  const { ready, cuteReady, sheets, cute } = useKenneyAssets();

  const safePos = useMemo(
    () => findNearestWalkableTile(mapData, playerPos),
    [mapData, playerPos],
  );
  const safePosRef = useRef(safePos);
  safePosRef.current = safePos;

  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;

  // Adjacent interactions within Manhattan distance <= 1
  const standingWarp = mapData.warps.find(
    (w) => w.x === safePos.x && w.y === safePos.y,
  );
  const nearbyWarp =
    standingWarp ||
    mapData.warps.find(
      (w) => Math.abs(w.x - safePos.x) + Math.abs(w.y - safePos.y) <= 1,
    );
  const nearbyNpc = mapData.npcs.find(
    (n) => Math.abs(n.x - safePos.x) + Math.abs(n.y - safePos.y) <= 1,
  );
  const nearbyPoi = mapData.pois.find(
    (p) => Math.abs(p.x - safePos.x) + Math.abs(p.y - safePos.y) <= 1,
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
    const curPos = safePosRef.current;
    const curMap = mapDataRef.current;
    const nx = curPos.x + dx;
    const ny = curPos.y + dy;
    if (nx < 0 || ny < 0 || nx >= curMap.width || ny >= curMap.height) return;
    if (!canStepElevation(curMap, curPos.x, curPos.y, nx, ny)) return;
    const targetWarp = curMap.warps.find((w) => w.x === nx && w.y === ny);
    if (
      targetWarp &&
      (targetWarp.gateStatus === "gated" || targetWarp.gateStatus === "unbuilt_stub")
    ) {
      onTriggerWarp(targetWarp);
      return;
    }
    safePosRef.current = { x: nx, y: ny };
    onMove(nx, ny);
    if (targetWarp) {
      onTriggerWarp(targetWarp);
    }
  };

  const handlersRef = useRef({
    attemptStep,
    onTalkNpc,
    onInteractPoi,
    onTriggerWarp,
    nearbyNpc,
    nearbyPoi,
    nearbyWarp,
  });
  handlersRef.current = {
    attemptStep,
    onTalkNpc,
    onInteractPoi,
    onTriggerWarp,
    nearbyNpc,
    nearbyPoi,
    nearbyWarp,
  };

  // Keyboard navigation bound stably per mapData.id so rapid key repeats never drop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const h = handlersRef.current;
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        h.attemptStep(0, -1);
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        h.attemptStep(0, 1);
      } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        h.attemptStep(-1, 0);
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        h.attemptStep(1, 0);
      } else if (e.key === "e" || e.key === "E") {
        if (h.nearbyNpc) h.onTalkNpc(h.nearbyNpc);
        else if (h.nearbyPoi) h.onInteractPoi(h.nearbyPoi);
        else if (h.nearbyWarp) h.onTriggerWarp(h.nearbyWarp);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mapData.id]);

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
    const isInterior =
      mapData.kind === "interior" || mapData.biome.startsWith("interior-");
    const themeId = mapData.biomeTheme || "forested-town";
    const themeCfg =
      WORLD_BIOME_THEMES[themeId] || WORLD_BIOME_THEMES["forested-town"];

    const rpgOpts: RpgDrawOptions = {
      buildingStyle: mapData.buildingStyle,
      buildingStyleGrid: mapData.buildingStyleGrid,
      windowMask: mapData.windowMask,
    };

    const getThemedCute = (
      img: HTMLImageElement | null,
      key: string,
      useWaterTint = false,
    ): CanvasImageSource | null => {
      if (!img) return null;
      const filterCss = useWaterTint ? "" : themeCfg.grassFilter;
      const tintOverlay = useWaterTint ? themeCfg.waterTint : themeCfg.tintOverlay;
      if (!filterCss && !tintOverlay) return img;
      return getTintedSpriteCanvas(img, filterCss, tintOverlay, `${key}:${themeId}`);
    };

    const rpgContrastSrc = sheets.rpg
      ? getTintedSpriteCanvas(
          sheets.rpg,
          "contrast(1.12) saturate(1.15)",
          null,
          "rpg:contrast",
        )
      : null;

    const drawFrame = (ts: number) => {
      animPhaseRef.current = reduceMotion ? 0 : Math.floor(ts / 450) % 2;
      const critterTick = reduceMotion ? 0 : Math.floor(ts / 300);
      const worldW = mapData.width * TILE_PX;
      const worldH = mapData.height * TILE_PX;
      const pos = safePosRef.current;

      let camX = pos.x * TILE_PX + TILE_PX / 2 - viewW / 2;
      let camY = pos.y * TILE_PX + TILE_PX / 2 - viewH / 2;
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
      const useCuteOutdoors = !isInterior && Boolean(cute.grassMiddle);

      const grassSrc = useCuteOutdoors
        ? getThemedCute(cute.grassMiddle, "grassMiddle")
        : null;
      const waterTileSrc = useCuteOutdoors
        ? getThemedCute(cute.waterTile, "waterTile", true)
        : null;
      const cliffSrc = useCuteOutdoors
        ? getThemedCute(cute.cliffTile, "cliffTile")
        : null;
      const oakTreeSrc = useCuteOutdoors
        ? getThemedCute(cute.oakTree, "oakTree")
        : null;
      const oakSmallSrc = useCuteOutdoors
        ? getThemedCute(cute.oakTreeSmall, "oakTreeSmall")
        : null;

      // Viewport culling bounds so route & town maps stay under 16ms frame budget
      const startX = Math.max(0, Math.floor(camX / TILE_PX) - 1);
      const endX = Math.min(mapData.width - 1, Math.ceil((camX + viewW) / TILE_PX) + 1);
      const startY = Math.max(0, Math.floor(camY / TILE_PX) - 1);
      const endY = Math.min(mapData.height - 1, Math.ceil((camY + viewH) / TILE_PX) + 1);

      const tileAt = (tx: number, ty: number): TileKind =>
        ty >= 0 && ty < mapData.height && tx >= 0 && tx < mapData.width
          ? mapData.tiles[ty][tx]
          : "grass";

      // Pass 1: Ground, water, farmland, fences, bridges, cliffs, and Kenney buildings/interiors
      for (let y = startY; y <= endY; y += 1) {
        const row = mapData.tiles[y];
        if (!row) continue;
        for (let x = startX; x <= endX; x += 1) {
          const tile = row[x];
          const px = x * TILE_PX;
          const py = y * TILE_PX;
          const cellHash = ((x * 73856093) ^ (y * 19349663)) >>> 0;

          if ((mapData.biome === "cave" || mapData.biome === "dungeon") && tile === "water") {
            drawCaveWaterTile(ctx, mapData.tiles, x, y, px, py, TILE_PX, animPhaseRef.current, cellHash);
            continue;
          }
          if (isGreyboxTile(tile)) {
            drawGreyboxTile(ctx, tile, px, py, TILE_PX, animPhaseRef.current, cellHash);
            continue;
          }
          if (tile === "bridge" && (mapData.biome === "cave" || mapData.biome === "dungeon")) {
            const nearLava =
              mapData.tiles[y - 1]?.[x] === "lava" ||
              mapData.tiles[y + 1]?.[x] === "lava" ||
              mapData.tiles[y]?.[x - 1] === "lava" ||
              mapData.tiles[y]?.[x + 1] === "lava";
            if (nearLava) {
              drawGreyboxTile(ctx, "lava", px, py, TILE_PX, animPhaseRef.current, cellHash);
            } else {
              drawCaveWaterTile(ctx, mapData.tiles, x, y, px, py, TILE_PX, animPhaseRef.current, cellHash);
            }
            drawBridgeDeck(ctx, mapData.tiles, x, y, px, py, TILE_PX, false);
            continue;
          }

          if (tile === "roof") {
            const currentStyle =
              mapData.buildingStyleGrid?.[y]?.[x] || mapData.buildingStyle || "timber";
            const sameRoof = (tx: number, ty: number) =>
              mapData.tiles[ty]?.[tx] === "roof" &&
              (mapData.buildingStyleGrid?.[ty]?.[tx] || currentStyle) === currentStyle;
            drawProceduralRoofTile(
              ctx,
              currentStyle,
              {
                top: !sameRoof(x, y - 1),
                bottom: !sameRoof(x, y + 1),
                left: !sameRoof(x - 1, y),
                right: !sameRoof(x + 1, y),
              },
              px,
              py,
              TILE_PX,
              cellHash,
            );
            continue;
          }

          if (useCuteOutdoors && grassSrc) {
            // Base Cute Fantasy grass (replaced by water middle on deep water)
            const drawGrassBase = () => {
              ctx.drawImage(
                grassSrc,
                CUTE_RECTS.grassFull.x,
                CUTE_RECTS.grassFull.y,
                CUTE_RECTS.grassFull.w,
                CUTE_RECTS.grassFull.h,
                px,
                py,
                TILE_PX,
                TILE_PX,
              );
            };

            if (tile === "water") {
              const res = pickThreeBySixRect((dx, dy) => {
                const nb = tileAt(x + dx, y + dy);
                return nb === "water" || nb === "bridge" || nb === "dock";
              });
              if (res.isCenter) {
                drawCalmWater(ctx, px, py, TILE_PX, animPhaseRef.current, cellHash);
              } else if (waterTileSrc) {
                drawGrassBase();
                ctx.drawImage(
                  waterTileSrc,
                  res.rect.x,
                  res.rect.y,
                  res.rect.w,
                  res.rect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              } else {
                drawTile(ctx, tile, px, py, TILE_PX, pal, animPhaseRef.current, (x + y) % 2 === 0);
              }
              if (animPhaseRef.current === 1) {
                ctx.fillStyle = "rgba(180, 225, 245, 0.16)";
                ctx.fillRect(px + 6, py + 9, 8, 2);
                ctx.fillRect(px + 11, py + 19, 7, 2);
              }
            } else if (tile === "bridge" || tile === "dock") {
              drawCalmWater(ctx, px, py, TILE_PX, animPhaseRef.current, cellHash);
              drawBridgeDeck(ctx, mapData.tiles, x, y, px, py, TILE_PX, tile === "dock");
            } else if (tile === "road" || tile === "path" || tile === "exit") {
              drawGrassBase();
              const isRoadLike = (dx: number, dy: number) => {
                const nb = tileAt(x + dx, y + dy);
                return (
                  nb === "road" ||
                  nb === "path" ||
                  nb === "exit" ||
                  nb === "door"
                );
              };
              const res = pickThreeBySixRect(isRoadLike);
              if (res.isCenter && cute.pathMiddle) {
                ctx.drawImage(
                  cute.pathMiddle,
                  CUTE_RECTS.pathFull.x,
                  CUTE_RECTS.pathFull.y,
                  CUTE_RECTS.pathFull.w,
                  CUTE_RECTS.pathFull.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              } else if (cute.pathTile) {
                ctx.drawImage(
                  cute.pathTile,
                  res.rect.x,
                  res.rect.y,
                  res.rect.w,
                  res.rect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
              if (tile === "exit") {
                ctx.strokeStyle = "rgba(217, 166, 92, 0.72)";
                ctx.lineWidth = 1.5;
                ctx.strokeRect(px + 2, py + 2, TILE_PX - 4, TILE_PX - 4);
              }
            } else if (tile === "sand") {
              drawGrassBase();
              if (cute.beachTile) {
                const bRect = pickBeachRect((dx, dy) => tileAt(x + dx, y + dy) === "sand");
                ctx.drawImage(
                  cute.beachTile,
                  bRect.x,
                  bRect.y,
                  bRect.w,
                  bRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
            } else if (tile === "farmland" || tile === "crop") {
              drawGrassBase();
              if (cute.farmLandTile) {
                const fRect = pickFarmLandRect((dx, dy) => {
                  const nb = tileAt(x + dx, y + dy);
                  return nb === "farmland" || nb === "crop";
                });
                ctx.drawImage(
                  cute.farmLandTile,
                  fRect.x,
                  fRect.y,
                  fRect.w,
                  fRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
              if (tile === "crop" && cute.outdoorDecor) {
                const cRect = CUTE_RECTS.crops[cellHash % CUTE_RECTS.crops.length];
                ctx.drawImage(
                  cute.outdoorDecor,
                  cRect.x,
                  cRect.y,
                  cRect.w,
                  cRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
            } else if (tile === "fence") {
              drawGrassBase();
              if (cute.fences) {
                const fRect = pickFenceRect(mapData.tiles, x, y);
                ctx.drawImage(
                  cute.fences,
                  fRect.x,
                  fRect.y,
                  fRect.w,
                  fRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
            } else if (tile === "cliff") {
              drawGrassBase();
              if (cliffSrc) {
                const curEl = mapData.elevationGrid?.[y]?.[x] ?? 0;
                const cRes = pickThreeBySixRect((dx, dy) => {
                  const nb = tileAt(x + dx, y + dy);
                  const nbEl = mapData.elevationGrid?.[y + dy]?.[x + dx] ?? curEl;
                  return nb === "cliff" || nbEl > curEl;
                });
                ctx.drawImage(
                  cliffSrc,
                  cRes.rect.x,
                  cRes.rect.y,
                  cRes.rect.w,
                  cRes.rect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              } else {
                drawTile(ctx, "rubble", px, py, TILE_PX, pal, animPhaseRef.current, (x + y) % 2 === 0);
              }
            } else if (tile === "flower" || tile === "bush" || tile === "rock" || tile === "rubble") {
              drawGrassBase();
              if (cute.outdoorDecor) {
                const dRect =
                  tile === "flower"
                    ? CUTE_RECTS.wildFlowers[cellHash % CUTE_RECTS.wildFlowers.length]
                    : tile === "bush"
                      ? CUTE_RECTS.tuftGrass[cellHash % CUTE_RECTS.tuftGrass.length]
                      : CUTE_RECTS.rocks[cellHash % CUTE_RECTS.rocks.length];
                ctx.drawImage(
                  cute.outdoorDecor,
                  dRect.x,
                  dRect.y,
                  dRect.w,
                  dRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
            } else if (tile === "shrine") {
              drawGrassBase();
              if (cute.chest) {
                ctx.drawImage(
                  cute.chest,
                  CUTE_RECTS.chest.x,
                  CUTE_RECTS.chest.y,
                  CUTE_RECTS.chest.w,
                  CUTE_RECTS.chest.h,
                  px + 2,
                  py + 2,
                  TILE_PX - 4,
                  TILE_PX - 4,
                );
              }
            } else if (
              tile === "wall" ||
              tile === "door" ||
              tile === "stair_up" ||
              tile === "stair_down" ||
              tile === "ladder_up" ||
              tile === "ladder_down"
            ) {
              drawGrassBase();
              if (rpgSheet) {
                // Soft baked footprint drop shadow beneath south wall/door edges
                const below = tileAt(x, y + 1);
                if (
                  (tile === "wall" || tile === "door") &&
                  below !== "wall" &&
                  below !== "door" &&
                  below !== "roof"
                ) {
                  ctx.fillStyle = "rgba(0, 0, 0, 0.30)";
                  ctx.fillRect(px, py + TILE_PX - 2, TILE_PX, 7);
                }

                const spec = pickRpgTileDrawSpec(
                  tile,
                  mapData.tiles,
                  x,
                  y,
                  mapData.biome,
                  rpgOpts,
                );
                const rpgDrawSrc =
                  (tile === "wall" || tile === "door") && rpgContrastSrc
                    ? rpgContrastSrc
                    : rpgSheet;
                if (tile === "wall") {
                  ctx.drawImage(
                    rpgDrawSrc,
                    spec.baseRect.x,
                    spec.baseRect.y,
                    spec.baseRect.w,
                    spec.baseRect.h,
                    px,
                    py,
                    TILE_PX,
                    TILE_PX,
                  );
                } else if (tile === "door") {
                  const wallBacking = pickRpgTileDrawSpec(
                    "wall",
                    mapData.tiles,
                    x,
                    y,
                    mapData.biome,
                    rpgOpts,
                  );
                  ctx.drawImage(
                    rpgDrawSrc,
                    wallBacking.baseRect.x,
                    wallBacking.baseRect.y,
                    wallBacking.baseRect.w,
                    wallBacking.baseRect.h,
                    px,
                    py,
                    TILE_PX,
                    TILE_PX,
                  );
                }
                if (spec.overlayRect) {
                  ctx.drawImage(
                    rpgDrawSrc,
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
                if (spec.overlayWindowRect) {
                  ctx.drawImage(
                    rpgDrawSrc,
                    spec.overlayWindowRect.x,
                    spec.overlayWindowRect.y,
                    spec.overlayWindowRect.w,
                    spec.overlayWindowRect.h,
                    px,
                    py,
                    TILE_PX,
                    TILE_PX,
                  );
                }
                if (tile === "door") {
                  ctx.strokeStyle = "rgba(217, 166, 92, 0.55)";
                  ctx.lineWidth = 1.4;
                  ctx.strokeRect(px + 1, py + 1, TILE_PX - 2, TILE_PX - 2);
                }
              } else {
                drawTile(ctx, tile, px, py, TILE_PX, pal, animPhaseRef.current, (x + y) % 2 === 0);
              }
            } else {
              // grass, tree, tree_small, lamp bases -> Cute Fantasy grass + light tuft accent
              drawGrassBase();
              if (tile === "grass" && cute.outdoorDecor && cellHash % 11 === 0) {
                const tRect = CUTE_RECTS.tuftGrass[cellHash % CUTE_RECTS.tuftGrass.length];
                ctx.drawImage(
                  cute.outdoorDecor,
                  tRect.x,
                  tRect.y,
                  tRect.w,
                  tRect.h,
                  px,
                  py,
                  TILE_PX,
                  TILE_PX,
                );
              }
            }

            // Elevation cliff-drop soft ambient shadow beneath upper plateau edge
            if (
              mapData.elevationGrid &&
              y > 0 &&
              (mapData.elevationGrid[y - 1]?.[x] ?? 0) >
                (mapData.elevationGrid[y]?.[x] ?? 0)
            ) {
              ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
              ctx.fillRect(px, py, TILE_PX, 5);
            }
          } else if (rpgSheet) {
            const spec = pickRpgTileDrawSpec(
              tile,
              mapData.tiles,
              x,
              y,
              mapData.biome,
              rpgOpts,
            );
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
            if (spec.overlayWindowRect) {
              ctx.drawImage(
                rpgSheet,
                spec.overlayWindowRect.x,
                spec.overlayWindowRect.y,
                spec.overlayWindowRect.w,
                spec.overlayWindowRect.h,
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
            } else if (
              tile === "door" ||
              tile === "exit" ||
              tile === "stair_up" ||
              tile === "stair_down" ||
              tile === "ladder_up" ||
              tile === "ladder_down"
            ) {
              ctx.strokeStyle =
                tile.startsWith("stair") || tile.startsWith("ladder")
                  ? "rgba(103, 195, 164, 0.65)"
                  : "rgba(217, 166, 92, 0.55)";
              ctx.lineWidth = 1.5;
              ctx.strokeRect(px + 1, py + 1, TILE_PX - 2, TILE_PX - 2);
            }
          } else {
            drawTile(ctx, tile, px, py, TILE_PX, pal, animPhaseRef.current, (x + y) % 2 === 0);
          }
        }
      }

      // Pass 2: POI ground markers (culled to visible viewport)
      for (const poi of mapData.pois) {
        if (poi.x < startX - 1 || poi.x > endX + 1 || poi.y < startY - 1 || poi.y > endY + 1) {
          continue;
        }
        const px = poi.x * TILE_PX + TILE_PX / 2;
        const py = poi.y * TILE_PX + TILE_PX / 2;
        const isSecret = poi.kind === "secret";
        ctx.fillStyle = isSecret
          ? directorOverlay
            ? "rgba(217, 123, 123, 0.34)"
            : "rgba(103, 195, 164, 0.16)"
          : "rgba(103, 195, 164, 0.28)";
        ctx.beginPath();
        ctx.arc(px, py, isSecret ? 8 : 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isSecret
          ? directorOverlay
            ? "#d97b7b"
            : "#88d4b7"
          : "#67c3a4";
        ctx.fillRect(px - 3, py - 3, 6, 6);
      }

      // Pass 3: Y-Sorted multi-tile trees/lamps, animated critters, NPCs, and Player
      type DrawableEntity = {
        sortY: number;
        draw: () => void;
      };
      const entities: DrawableEntity[] = [];

      if (useCuteOutdoors) {
        const propStartX = Math.max(0, startX - 1);
        const propEndX = Math.min(mapData.width - 1, endX + 1);
        const propStartY = Math.max(0, startY - 1);
        const propEndY = Math.min(mapData.height - 1, endY + 3);
        for (let y = propStartY; y <= propEndY; y += 1) {
          const row = mapData.tiles[y];
          if (!row) continue;
          for (let x = propStartX; x <= propEndX; x += 1) {
            const tile = row[x];
            if (tile !== "tree" && tile !== "tree_small" && tile !== "lamp") continue;
            const px = x * TILE_PX;
            const py = y * TILE_PX;
            if (tile === "tree" && oakTreeSrc) {
              entities.push({
                sortY: py + TILE_PX,
                draw: () => {
                  const w = Math.round(TILE_PX * 2.05);
                  const h = Math.round(TILE_PX * 2.55);
                  ctx.drawImage(
                    oakTreeSrc,
                    CUTE_RECTS.oakTree.x,
                    CUTE_RECTS.oakTree.y,
                    CUTE_RECTS.oakTree.w,
                    CUTE_RECTS.oakTree.h,
                    px + TILE_PX / 2 - w / 2,
                    py + TILE_PX - h + 3,
                    w,
                    h,
                  );
                },
              });
            } else if (tile === "tree_small" && oakSmallSrc) {
              entities.push({
                sortY: py + TILE_PX,
                draw: () => {
                  const w = Math.round(TILE_PX * 1.25);
                  const h = Math.round(TILE_PX * 1.85);
                  ctx.drawImage(
                    oakSmallSrc,
                    CUTE_RECTS.oakTreeSmall.x,
                    CUTE_RECTS.oakTreeSmall.y,
                    CUTE_RECTS.oakTreeSmall.w,
                    CUTE_RECTS.oakTreeSmall.h,
                    px + TILE_PX / 2 - w / 2,
                    py + TILE_PX - h + 3,
                    w,
                    h,
                  );
                },
              });
            } else if (tile === "lamp" && cute.outdoorDecor) {
              entities.push({
                sortY: py + TILE_PX,
                draw: () => {
                  ctx.fillStyle = "rgba(240, 207, 154, 0.22)";
                  ctx.beginPath();
                  ctx.arc(px + TILE_PX / 2, py + 4, 18, 0, Math.PI * 2);
                  ctx.fill();
                  const w = Math.round(TILE_PX * 0.9);
                  const h = Math.round(TILE_PX * 2.35);
                  ctx.drawImage(
                    cute.outdoorDecor!,
                    CUTE_RECTS.lampPost.x,
                    CUTE_RECTS.lampPost.y,
                    CUTE_RECTS.lampPost.w,
                    CUTE_RECTS.lampPost.h,
                    px + TILE_PX / 2 - w / 2,
                    py + TILE_PX - h + 2,
                    w,
                    h,
                  );
                },
              });
            }
          }
        }
      }

      // Animated Cute Fantasy ambient critters (farm animals + slimes + skeletons)
      for (const critter of mapData.critters || []) {
        if (
          critter.x < startX - 2 ||
          critter.x > endX + 2 ||
          critter.y < startY - 2 ||
          critter.y > endY + 2
        ) {
          continue;
        }
        const sheetImg = cute[critter.kind];
        if (!sheetImg) continue;
        const cx = critter.x * TILE_PX;
        const cy = critter.y * TILE_PX;
        entities.push({
          sortY: cy + TILE_PX,
          draw: () => {
            const rect = getAnimatedSpriteRect(
              critter.kind,
              sheetImg.naturalWidth,
              sheetImg.naturalHeight,
              critterTick,
              0,
            );
            ctx.fillStyle = "rgba(0,0,0,0.28)";
            ctx.beginPath();
            ctx.ellipse(cx + TILE_PX / 2, cy + TILE_PX - 3, 8, 3.2, 0, 0, Math.PI * 2);
            ctx.fill();
            const drawSize = critter.kind === "skeleton" ? TILE_PX * 1.15 : TILE_PX * 1.05;
            ctx.drawImage(
              sheetImg,
              rect.x,
              rect.y,
              rect.w,
              rect.h,
              cx + TILE_PX / 2 - drawSize / 2,
              cy + TILE_PX - drawSize - 1,
              drawSize,
              drawSize,
            );
          },
        });
      }

      const charReady = Boolean(
        charSheet && charSheet.complete && charSheet.naturalWidth > 0,
      );

      // NPC tokens (culled to visible viewport)
      for (const npc of mapData.npcs) {
        if (npc.x < startX - 1 || npc.x > endX + 1 || npc.y < startY - 1 || npc.y > endY + 1) {
          continue;
        }
        const nx = npc.x * TILE_PX;
        const ny = npc.y * TILE_PX;
        entities.push({
          sortY: ny + TILE_PX,
          draw: () => {
            if (charReady && charSheet) {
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
          },
        });
      }

      // Player token
      const px = pos.x * TILE_PX;
      const py = pos.y * TILE_PX;
      entities.push({
        sortY: py + TILE_PX + 0.5,
        draw: () => {
          const playerStack = charReady
            ? selectCharacterSpriteLayers(
                protagonistArchetype,
                protagonistName,
                protagonistEquipmentNames,
                protagonistPaperDoll,
              )
            : null;
          if (charReady && charSheet && playerStack && playerStack.layers.length > 0) {
            ctx.fillStyle = "rgba(0,0,0,0.48)";
            ctx.beginPath();
            ctx.ellipse(px + TILE_PX / 2, py + TILE_PX - 4, 9, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(240, 207, 154, 0.85)";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px + TILE_PX / 2, py + TILE_PX / 2, TILE_PX / 2 - 2, 0, Math.PI * 2);
            ctx.stroke();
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
        },
      });

      entities.sort((a, b) => a.sortY - b.sortY);
      for (const ent of entities) {
        ent.draw();
      }

      ctx.restore();

      if (mapData.biome === "cave" || mapData.biome === "dungeon") {
        const playerScreenX = pos.x * TILE_PX + TILE_PX / 2 - camX;
        const playerScreenY = pos.y * TILE_PX + TILE_PX / 2 - camY;
        const radius = TILE_PX * (mapData.biome === "dungeon" ? 6 : 7);
        const vignette = ctx.createRadialGradient(
          playerScreenX,
          playerScreenY,
          TILE_PX * 1.8,
          playerScreenX,
          playerScreenY,
          radius,
        );
        vignette.addColorStop(0, "rgba(3, 6, 10, 0)");
        vignette.addColorStop(0.58, "rgba(3, 6, 10, 0.10)");
        vignette.addColorStop(1, "rgba(2, 4, 8, 0.82)");
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, viewW, viewH);
      }

      if (!reduceMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrameRef.current = drawFrame;
    drawFrame(0);
    return () => {
      drawFrameRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    mapData,
    protagonistName,
    protagonistArchetype,
    protagonistEquipmentNames,
    protagonistPaperDoll,
    directorOverlay,
    reduceMotion,
    ready,
    cuteReady,
    sheets,
    cute,
  ]);

  // Trigger immediate single-frame redraw when player moves while reduceMotion is active
  useEffect(() => {
    if (!reduceMotion || !drawFrameRef.current) return;
    const id = requestAnimationFrame(() => drawFrameRef.current?.(0));
    return () => cancelAnimationFrame(id);
  }, [reduceMotion, safePos.x, safePos.y]);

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
    let camX = safePos.x * TILE_PX + TILE_PX / 2 - viewW / 2;
    let camY = safePos.y * TILE_PX + TILE_PX / 2 - viewH / 2;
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

    const dx = tx - safePos.x;
    const dy = ty - safePos.y;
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
          data-cute-ready={cuteReady ? "true" : "false"}
          onClick={handleCanvasClick}
          className="w-full h-auto block pixel-canvas cursor-crosshair"
          aria-label={`Walkable tile map of ${mapData.name}. Use WASD, arrow keys, D-pad, or tap tiles to move.`}
        />
        <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-black/70 text-[11px] font-mono-tab text-[#e9e3d7]">
          {mapData.name} · ({safePos.x}, {safePos.y})
        </div>

        {/* Compact Route Minimap on Large 100:1 Route Maps */}
        {mapData.kind === "route" && (mapData.width > 48 || mapData.height > 48) && (
          <div
            data-testid="route-minimap"
            aria-label={`Route minimap (${mapData.width} by ${mapData.height} tiles)`}
            className="absolute top-2.5 right-2.5 rounded-md border border-[var(--line)] bg-black/75 p-1.5 backdrop-blur-xs pointer-events-none"
          >
            <svg
              width={96}
              height={Math.max(28, Math.min(64, Math.round((96 * mapData.height) / Math.max(1, mapData.width))))}
              viewBox={`0 0 ${mapData.width} ${mapData.height}`}
              preserveAspectRatio="none"
              className="block"
            >
              <rect width={mapData.width} height={mapData.height} fill="#101820" />
              {mapData.warps.map((w, idx) => (
                <circle
                  key={`mm-w-${idx}`}
                  cx={w.x}
                  cy={w.y}
                  r={Math.max(8, mapData.width * 0.018)}
                  fill="#d9a65c"
                />
              ))}
              {mapData.pois.map((p) => (
                <circle
                  key={`mm-p-${p.id}`}
                  cx={p.x}
                  cy={p.y}
                  r={Math.max(6, mapData.width * 0.014)}
                  fill={p.kind === "secret" ? "#d97b7b" : "#67c3a4"}
                  opacity={p.kind === "secret" && !directorOverlay ? 0.45 : 0.9}
                />
              ))}
              <circle
                cx={safePos.x}
                cy={safePos.y}
                r={Math.max(10, mapData.width * 0.022)}
                fill="#f0cf9a"
                stroke="#0b0e13"
                strokeWidth={Math.max(2, mapData.width * 0.005)}
              />
            </svg>
          </div>
        )}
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

function drawCalmWater(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  phase: number,
  hash: number,
): void {
  // Continuous calm water instead of a different noisy texture in every cell.
  // Shore autotiles are still drawn separately, so lakes read as one surface.
  ctx.fillStyle = phase === 0 ? "#397aa5" : "#3a7da8";
  ctx.fillRect(px, py, size, size);
  ctx.fillStyle = "rgba(176, 220, 233, 0.18)";
  const drift = (hash + phase * 5) % 13;
  if (hash % 4 === 0) ctx.fillRect(px + 4 + drift, py + 8, 9, 1);
  if (hash % 7 === 0) ctx.fillRect(px + 12 - Math.floor(drift / 2), py + 22, 7, 1);
}

function drawBridgeDeck(
  ctx: CanvasRenderingContext2D,
  tiles: TileKind[][],
  x: number,
  y: number,
  px: number,
  py: number,
  size: number,
  dock: boolean,
): void {
  const deckAt = (tx: number, ty: number) => {
    const tile = tiles[ty]?.[tx];
    return tile === "bridge" || tile === "dock";
  };
  const horizontal = deckAt(x - 1, y) || deckAt(x + 1, y);
  const vertical = !horizontal && (deckAt(x, y - 1) || deckAt(x, y + 1));
  ctx.fillStyle = dock ? "#705238" : "#795638";
  ctx.fillRect(px, py + (horizontal ? 2 : 0), size, size - (horizontal ? 4 : 0));
  if (vertical) ctx.fillRect(px + 2, py, size - 4, size);

  ctx.strokeStyle = "rgba(48, 29, 16, 0.62)";
  ctx.lineWidth = 1;
  if (horizontal || !vertical) {
    for (let plank = 5; plank < size; plank += 5) {
      ctx.beginPath();
      ctx.moveTo(px, py + plank + 0.5);
      ctx.lineTo(px + size, py + plank + 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = "#3f2c1d";
    ctx.fillRect(px, py + 1, size, 2);
    ctx.fillRect(px, py + size - 3, size, 2);
    ctx.fillStyle = "#a17a4e";
    if (!deckAt(x - 1, y)) ctx.fillRect(px, py, 3, size);
    if (!deckAt(x + 1, y)) ctx.fillRect(px + size - 3, py, 3, size);
  } else {
    for (let plank = 5; plank < size; plank += 5) {
      ctx.beginPath();
      ctx.moveTo(px + plank + 0.5, py);
      ctx.lineTo(px + plank + 0.5, py + size);
      ctx.stroke();
    }
    ctx.fillStyle = "#3f2c1d";
    ctx.fillRect(px + 1, py, 2, size);
    ctx.fillRect(px + size - 3, py, 2, size);
    ctx.fillStyle = "#a17a4e";
    if (!deckAt(x, y - 1)) ctx.fillRect(px, py, size, 3);
    if (!deckAt(x, y + 1)) ctx.fillRect(px, py + size - 3, size, 3);
  }
}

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
  if (tile === "rubble") {
    ctx.fillStyle = pal.ground;
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "#6c727a";
    ctx.fillRect(px + 5, py + 12, 8, 6);
    ctx.fillRect(px + 15, py + 8, 7, 6);
    ctx.fillStyle = "#8a919b";
    ctx.fillRect(px + 10, py + 17, 9, 5);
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
