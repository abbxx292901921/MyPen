import { useEffect, useState } from "react";
import { KENNEY_SHEETS } from "../engine/kenneyCatalog";

export interface KenneySheetImages {
  rpg: HTMLImageElement | null;
  characters: HTMLImageElement | null;
  mapAtlas: HTMLImageElement | null;
  mapGrid: HTMLImageElement | null;
}

export interface KenneyAssetsState {
  ready: boolean;
  loadedCount: number;
  totalCount: number;
  sheets: KenneySheetImages;
  errors: string[];
}

type SheetKey = keyof KenneySheetImages;

const SHEET_KEYS: SheetKey[] = ["rpg", "characters", "mapAtlas", "mapGrid"];

let cachedState: KenneyAssetsState = {
  ready: false,
  loadedCount: 0,
  totalCount: SHEET_KEYS.length,
  sheets: {
    rpg: null,
    characters: null,
    mapAtlas: null,
    mapGrid: null,
  },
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
  const nextErrors: string[] = [];

  for (const key of SHEET_KEYS) {
    const img = new Image();
    const src = KENNEY_SHEETS[key].path;

    const finalize = (ok: boolean) => {
      completed += 1;
      if (ok) {
        nextSheets[key] = img;
      } else {
        nextErrors.push(`Failed to load ${src}`);
      }
      cachedState = {
        ready: Boolean(nextSheets.rpg && nextSheets.characters && nextSheets.mapAtlas),
        loadedCount: completed,
        totalCount: SHEET_KEYS.length,
        sheets: { ...nextSheets },
        errors: [...nextErrors],
      };
      notify();
    };

    img.onload = () => finalize(true);
    img.onerror = () => finalize(false);
    img.src = src;

    // Handle cached synchronous image completion cleanly
    if (img.complete && img.naturalWidth > 0 && !nextSheets[key]) {
      finalize(true);
    }
  }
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
