import { useEffect, useState } from "react";
import { KENNEY_SHEETS } from "../engine/kenneyCatalog";
import {
  CUTE_FANTASY_SHEETS,
  type CuteFantasySheetKey,
} from "../engine/cuteFantasyCatalog";

export interface KenneySheetImages {
  rpg: HTMLImageElement | null;
  characters: HTMLImageElement | null;
  mapAtlas: HTMLImageElement | null;
  mapGrid: HTMLImageElement | null;
}

export type CuteFantasySheetImages = Record<CuteFantasySheetKey, HTMLImageElement | null>;

export interface KenneyAssetsState {
  ready: boolean;
  cuteReady: boolean;
  loadedCount: number;
  totalCount: number;
  sheets: KenneySheetImages;
  cute: CuteFantasySheetImages;
  errors: string[];
}

type KenneyKey = keyof KenneySheetImages;
const KENNEY_KEYS: KenneyKey[] = ["rpg", "characters", "mapAtlas", "mapGrid"];
const CUTE_KEYS = Object.keys(CUTE_FANTASY_SHEETS) as CuteFantasySheetKey[];
const TOTAL_COUNT = KENNEY_KEYS.length + CUTE_KEYS.length;

function createEmptyCute(): CuteFantasySheetImages {
  return {
    grassMiddle: null,
    pathMiddle: null,
    waterMiddle: null,
    pathTile: null,
    waterTile: null,
    cliffTile: null,
    beachTile: null,
    farmLandTile: null,
    fences: null,
    bridgeWood: null,
    oakTree: null,
    oakTreeSmall: null,
    outdoorDecor: null,
    chest: null,
    cow: null,
    sheep: null,
    pig: null,
    slime: null,
    skeleton: null,
    player: null,
    playerActions: null,
  };
}

let cachedState: KenneyAssetsState = {
  ready: false,
  cuteReady: false,
  loadedCount: 0,
  totalCount: TOTAL_COUNT,
  sheets: {
    rpg: null,
    characters: null,
    mapAtlas: null,
    mapGrid: null,
  },
  cute: createEmptyCute(),
  errors: [],
};

let loadStarted = false;
const listeners = new Set<(next: KenneyAssetsState) => void>();

function notify() {
  for (const cb of listeners) {
    cb(cachedState);
  }
}

function startLoading(): void {
  if (loadStarted || typeof Image === "undefined") return;
  loadStarted = true;

  let completed = 0;
  const nextSheets: KenneySheetImages = { ...cachedState.sheets };
  const nextCute: CuteFantasySheetImages = { ...cachedState.cute };
  const nextErrors: string[] = [];

  const updateState = () => {
    cachedState = {
      ready: Boolean(nextSheets.rpg && nextSheets.characters && nextSheets.mapAtlas),
      cuteReady: Boolean(
        nextCute.grassMiddle &&
          nextCute.pathTile &&
          nextCute.waterTile &&
          nextCute.cliffTile &&
          nextCute.oakTree,
      ),
      loadedCount: completed,
      totalCount: TOTAL_COUNT,
      sheets: { ...nextSheets },
      cute: { ...nextCute },
      errors: [...nextErrors],
    };
    notify();
  };

  for (const key of KENNEY_KEYS) {
    const img = new Image();
    const src = KENNEY_SHEETS[key].path;
    let done = false;
    const finalize = (ok: boolean) => {
      if (done) return;
      done = true;
      completed += 1;
      if (ok) {
        nextSheets[key] = img;
      } else {
        nextErrors.push(`Failed to load ${src}`);
      }
      updateState();
    };
    img.onload = () => finalize(true);
    img.onerror = () => finalize(false);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      finalize(true);
    }
  }

  for (const key of CUTE_KEYS) {
    const img = new Image();
    const src = CUTE_FANTASY_SHEETS[key].path;
    let done = false;
    const finalize = (ok: boolean) => {
      if (done) return;
      done = true;
      completed += 1;
      if (ok) {
        nextCute[key] = img;
      } else {
        nextErrors.push(`Failed to load ${src}`);
      }
      updateState();
    };
    img.onload = () => finalize(true);
    img.onerror = () => finalize(false);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      finalize(true);
    }
  }
}

// Offscreen cached biome-tinted canvas helper so biome filters never re-tint per-frame
const tintedImageCache = new Map<string, HTMLCanvasElement>();

export function getTintedSpriteCanvas(
  source: HTMLImageElement,
  filterCss: string,
  tintOverlay: string | null,
  cacheKey: string,
): HTMLCanvasElement {
  const hit = tintedImageCache.get(cacheKey);
  if (hit) return hit;

  const off = document.createElement("canvas");
  off.width = source.naturalWidth || source.width;
  off.height = source.naturalHeight || source.height;
  const octx = off.getContext("2d");
  if (octx) {
    octx.imageSmoothingEnabled = false;
    octx.filter = filterCss || "none";
    octx.drawImage(source, 0, 0);
    octx.filter = "none";
    if (tintOverlay) {
      octx.globalCompositeOperation = "source-atop";
      octx.fillStyle = tintOverlay;
      octx.fillRect(0, 0, off.width, off.height);
      octx.globalCompositeOperation = "source-over";
    }
  }
  tintedImageCache.set(cacheKey, off);
  return off;
}

export function useKenneyAssets(): KenneyAssetsState {
  const [state, setState] = useState<KenneyAssetsState>(cachedState);

  useEffect(() => {
    listeners.add(setState);
    startLoading();
    setState(cachedState);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return state;
}
