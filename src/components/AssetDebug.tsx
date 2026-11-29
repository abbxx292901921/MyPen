import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import {
  CUTE_RECTS,
  type CuteFantasySheetKey,
} from "../engine/cuteFantasyCatalog";
import {
  RPG_MANIFEST,
  rpgGridToRect,
  type GridCoord,
  type SpriteRect,
} from "../engine/kenneyCatalog";
import { useKenneyAssets } from "../services/kenneyAssets";

interface SwatchTileProps {
  image: HTMLImageElement | null;
  rect: SpriteRect;
  bgImage?: HTMLImageElement | null;
  bgRect?: SpriteRect;
  label: string;
  meta?: string;
}

const SwatchTile: React.FC<SwatchTileProps> = ({
  image,
  rect,
  bgImage,
  bgRect,
  label,
  meta,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle checkerboard so transparency is obvious
    for (let y = 0; y < canvas.height; y += 8) {
      for (let x = 0; x < canvas.width; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? "#161b22" : "#1d242e";
        ctx.fillRect(x, y, 8, 8);
      }
    }
    if (bgImage && bgRect) {
      ctx.drawImage(
        bgImage,
        bgRect.x,
        bgRect.y,
        bgRect.w,
        bgRect.h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }
    if (image) {
      const scale = Math.min(canvas.width / rect.w, canvas.height / rect.h);
      const dw = Math.round(rect.w * scale);
      const dh = Math.round(rect.h * scale);
      const dx = Math.round((canvas.width - dw) / 2);
      const dy = Math.round((canvas.height - dh) / 2);
      ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, dx, dy, dw, dh);
    }
  }, [image, rect, bgImage, bgRect]);

  return (
    <div className="flex flex-col items-center gap-1 rounded-md border border-[var(--line-soft)] bg-[var(--bg-2)] p-1.5 text-center">
      <canvas
        ref={canvasRef}
        width={48}
        height={48}
        className="w-12 h-12 rounded border border-[var(--line)] pixel-canvas"
      />
      <span className="text-[10px] font-medium text-[var(--ink)] leading-tight">
        {label}
      </span>
      {meta && (
        <span className="text-[9px] font-mono-tab text-[var(--ink-faint)] leading-none">
          {meta}
        </span>
      )}
    </div>
  );
};

interface AssetDebugProps {
  open: boolean;
  onClose: () => void;
}

export const AssetDebug: React.FC<AssetDebugProps> = ({ open, onClose }) => {
  const { sheets, cute, ready, cuteReady, loadedCount, totalCount } = useKenneyAssets();
  if (!open) return null;

  const rpg = sheets.rpg;
  const rpgCoord = (c: GridCoord) => rpgGridToRect(c);
  const metaCoord = (c: GridCoord) => `c${c.col},r${c.row}`;

  const floorSwatches: Array<{ label: string; coord: GridCoord }> = [
    { label: "Wood Floor", coord: RPG_MANIFEST.terrain.wood_floor.full },
    { label: "Cobble Floor", coord: RPG_MANIFEST.terrain.cobble.full },
    { label: "Sandstone Floor", coord: RPG_MANIFEST.terrain.sandstone_floor.full },
    { label: "Slate Floor", coord: RPG_MANIFEST.terrain.slate_floor.full },
    { label: "Red Rug", coord: RPG_MANIFEST.terrain.red_rug.full },
    { label: "Blue Rug", coord: RPG_MANIFEST.terrain.blue_rug.full },
    { label: "Kenney Bridge", coord: RPG_MANIFEST.terrain.wood_floor.bridge },
  ];

  const propSwatches: Array<{ label: string; coord: GridCoord }> = [
    { label: "Bar Counter", coord: RPG_MANIFEST.props.bar_counter },
    { label: "Table", coord: RPG_MANIFEST.props.table },
    { label: "Round Table", coord: RPG_MANIFEST.props.table_round },
    { label: "Stool", coord: RPG_MANIFEST.props.stool },
    { label: "Bed", coord: RPG_MANIFEST.props.bed },
    { label: "Hearth", coord: RPG_MANIFEST.props.hearth },
    { label: "Wall Shelf (N only)", coord: RPG_MANIFEST.props.shelf },
    { label: "Stair Up (Stone)", coord: RPG_MANIFEST.props.stair_up_stone },
    { label: "Stair Down (Stone)", coord: RPG_MANIFEST.props.stair_down_stone },
    { label: "Stair Up (Wood)", coord: RPG_MANIFEST.props.stair_up_wood },
    { label: "Stair Down (Wood)", coord: RPG_MANIFEST.props.stair_down_wood },
    { label: "Ladder Up", coord: RPG_MANIFEST.props.ladder_up },
    { label: "Ladder Down", coord: RPG_MANIFEST.props.ladder_down },
  ];

  const roofStyles = [
    { key: "timber", title: "Timber" },
    { key: "oak", title: "Sandstone" },
    { key: "stone", title: "Light Stone" },
    { key: "slate", title: "Dark Slate" },
  ] as const;

  const cuteTerrainSwatches: Array<{
    label: string;
    sheet: CuteFantasySheetKey;
    rect: SpriteRect;
    meta: string;
  }> = [
    { label: "Grass", sheet: "grassMiddle", rect: CUTE_RECTS.grassFull, meta: "16x16" },
    { label: "Path Mid", sheet: "pathMiddle", rect: CUTE_RECTS.pathFull, meta: "16x16" },
    { label: "Water Mid", sheet: "waterMiddle", rect: CUTE_RECTS.waterFull, meta: "16x16" },
    { label: "Path 3x3 Ctr", sheet: "pathTile", rect: { x: 16, y: 16, w: 16, h: 16 }, meta: "c1,r1" },
    { label: "Water Bank N", sheet: "waterTile", rect: { x: 16, y: 0, w: 16, h: 16 }, meta: "c1,r0" },
    { label: "Cliff Face S", sheet: "cliffTile", rect: { x: 16, y: 32, w: 16, h: 16 }, meta: "c1,r2" },
    { label: "Beach NW", sheet: "beachTile", rect: { x: 0, y: 0, w: 16, h: 16 }, meta: "c0,r0" },
    { label: "Farmland", sheet: "farmLandTile", rect: { x: 16, y: 16, w: 16, h: 16 }, meta: "c1,r1" },
    { label: "Fence H", sheet: "fences", rect: { x: 32, y: 0, w: 16, h: 16 }, meta: "c2,r0" },
    { label: "Bridge H", sheet: "bridgeWood", rect: { x: 16, y: 16, w: 16, h: 32 }, meta: "16x32" },
    { label: "Bridge V", sheet: "bridgeWood", rect: { x: 60, y: 32, w: 24, h: 16 }, meta: "24x16" },
    { label: "Oak Tree", sheet: "oakTree", rect: CUTE_RECTS.oakTree, meta: "64x80" },
    { label: "Small Oak", sheet: "oakTreeSmall", rect: CUTE_RECTS.oakTreeSmall, meta: "32x48" },
    { label: "Lamp Post", sheet: "outdoorDecor", rect: CUTE_RECTS.lampPost, meta: "16x48" },
    { label: "Flowers", sheet: "outdoorDecor", rect: CUTE_RECTS.wildFlowers[0], meta: "16x16" },
    { label: "Chest", sheet: "chest", rect: CUTE_RECTS.chest, meta: "16x16" },
  ];

  const critterSwatches: Array<{
    label: string;
    sheet: CuteFantasySheetKey;
    rect: SpriteRect;
    meta: string;
  }> = [
    { label: "Cow", sheet: "cow", rect: { x: 0, y: 0, w: 32, h: 32 }, meta: "2x2" },
    { label: "Sheep", sheet: "sheep", rect: { x: 0, y: 0, w: 32, h: 32 }, meta: "2x2" },
    { label: "Pig", sheet: "pig", rect: { x: 0, y: 0, w: 32, h: 32 }, meta: "2x2" },
    { label: "Slime", sheet: "slime", rect: { x: 0, y: 0, w: 64, h: 64 }, meta: "8x3" },
    { label: "Skeleton", sheet: "skeleton", rect: { x: 0, y: 0, w: 32, h: 32 }, meta: "6x10" },
    { label: "CF Player", sheet: "player", rect: { x: 0, y: 0, w: 32, h: 32 }, meta: "6x10" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Verified Tile & Sprite Asset Debug"
      data-testid="asset-debug-modal"
    >
      <div className="w-full max-w-[820px] max-h-[88vh] rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--line-soft)]">
          <div>
            <h2 className="font-literary text-base text-[var(--ink)]">
              Asset Swatch Verifier (Kenney RPG + Cute Fantasy)
            </h2>
            <p className="text-[11px] text-[var(--ink-faint)]">
              Loaded {loadedCount}/{totalCount} sheets · Kenney {ready ? "Ready" : "Loading"} · Cute Fantasy {cuteReady ? "Ready" : "Loading"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Asset Swatch Verifier"
            className="p-1.5 rounded text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto mypen-scroll p-4 space-y-5">
          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--brass)] font-semibold">
              1. Verified Kenney RPG Floors, Rugs & Bridge (Non-Shelf Coordinates)
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
              {floorSwatches.map((s) => (
                <SwatchTile
                  key={s.label}
                  image={rpg}
                  rect={rpgCoord(s.coord)}
                  label={s.label}
                  meta={metaCoord(s.coord)}
                />
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--brass)] font-semibold">
              2. Kenney RPG Buildings — Complete 3x3 Solid Roofs, Walls, Windows & Doors
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {roofStyles.map((st) => {
                const b = RPG_MANIFEST.buildings[st.key];
                const tiles = [
                  { l: "NW", c: b.roofNw },
                  { l: "N", c: b.roofN },
                  { l: "NE", c: b.roofNe },
                  { l: "W", c: b.roofW },
                  { l: "Mid", c: b.roofMid },
                  { l: "E", c: b.roofE },
                  { l: "SW", c: b.roofSw },
                  { l: "S", c: b.roofS },
                  { l: "SE", c: b.roofSe },
                ];
                return (
                  <div
                    key={st.key}
                    className="rounded-lg border border-[var(--line-soft)] bg-[var(--bg)] p-2.5 space-y-2"
                  >
                    <div className="text-xs font-semibold text-[var(--ink)]">{st.title}</div>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {tiles.map((t) => (
                        <SwatchTile
                          key={`${st.key}-${t.l}`}
                          image={rpg}
                          rect={rpgCoord(t.c)}
                          label={t.l}
                          meta={metaCoord(t.c)}
                        />
                      ))}
                      <SwatchTile
                        image={rpg}
                        rect={rpgCoord(b.wall)}
                        label="Wall"
                        meta={metaCoord(b.wall)}
                      />
                      <SwatchTile
                        image={rpg}
                        bgImage={rpg}
                        bgRect={rpgCoord(b.wall)}
                        rect={rpgCoord(b.window)}
                        label="Window"
                        meta={metaCoord(b.window)}
                      />
                      <SwatchTile
                        image={rpg}
                        bgImage={rpg}
                        bgRect={rpgCoord(b.wall)}
                        rect={rpgCoord(b.door)}
                        label="Door"
                        meta={metaCoord(b.door)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--brass)] font-semibold">
              3. Kenney RPG Interior Furniture, Stairs & Ladders
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
              {propSwatches.map((s) => (
                <SwatchTile
                  key={s.label}
                  image={rpg}
                  rect={rpgCoord(s.coord)}
                  label={s.label}
                  meta={metaCoord(s.coord)}
                />
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--teal)] font-semibold">
              4. Cute Fantasy Outdoors — Terrain, Bridges, Fences, Trees & Props
            </h3>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {cuteTerrainSwatches.map((s) => (
                <SwatchTile
                  key={s.label}
                  image={cute[s.sheet]}
                  rect={s.rect}
                  label={s.label}
                  meta={s.meta}
                />
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-[11px] uppercase tracking-wider text-[var(--teal)] font-semibold">
              5. Cute Fantasy Animated Farm Critters, Enemies & Player
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {critterSwatches.map((s) => (
                <SwatchTile
                  key={s.label}
                  image={cute[s.sheet]}
                  rect={s.rect}
                  label={s.label}
                  meta={s.meta}
                />
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
