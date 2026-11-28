// Canvas compositor for the six-layer Kenney character sheet.
// The offscreen buffer is built once and blitted with smoothing disabled.

import {
  normalizeSelection,
  selectionToLayers,
  type PaperDollRegistry,
  type PaperDollSelection,
} from "./paperDoll";

const registryPromises = new Map<string, Promise<PaperDollRegistry>>();
const imagePromises = new Map<string, Promise<HTMLImageElement>>();

export const CHARACTER_REGISTRY_URL = "./assets/kenney/characters/items_registry.json";

export function loadCharacterRegistry(
  url = CHARACTER_REGISTRY_URL,
): Promise<PaperDollRegistry> {
  const existing = registryPromises.get(url);
  if (existing) return existing;

  const promise = fetch(url)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Character registry failed to load (${response.status}).`);
      }
      return response.json();
    })
    .catch((error: unknown) => {
      registryPromises.delete(url);
      throw error;
    });

  registryPromises.set(url, promise);
  return promise;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  const existing = imagePromises.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      imagePromises.delete(url);
      reject(new Error(`Sprite sheet failed to load: ${url}`));
    };
    image.src = url;
  });

  imagePromises.set(url, promise);
  return promise;
}

/**
 * The registry stores its sheet relative to the registry file itself
 * ("./Spritesheet/…"), so resolution must start from the registry URL — not from
 * the app base, or the path lands at the site root.
 */
export function characterSheetUrl(registry: PaperDollRegistry, registryUrl: string): string {
  const base = new URL(import.meta.env.BASE_URL || "/", window.location.href);
  const registryAbsolute = new URL(registryUrl.replace(/^\.?\//, ""), base);
  return new URL(registry.sheet, registryAbsolute).href;
}

export function spriteRect(registry: PaperDollRegistry, sprite: { col: number; row: number }) {
  const pitch = registry.tileSize + registry.spacing;
  return {
    x: sprite.col * pitch,
    y: sprite.row * pitch,
    width: registry.tileSize,
    height: registry.tileSize,
  };
}

/** Build the composite on an offscreen canvas, then blit it to `target`. */
export function paintPaperDoll(
  target: HTMLCanvasElement,
  character: PaperDollSelection,
  image: HTMLImageElement,
  registry: PaperDollRegistry,
  scale = 1,
  dawnlikeImage?: HTMLImageElement,
): void {
  const buffer = document.createElement("canvas");
  buffer.width = registry.tileSize;
  buffer.height = registry.tileSize;
  const bufferCtx = buffer.getContext("2d");
  if (!bufferCtx) throw new Error("This browser cannot render 2D canvases.");

  bufferCtx.imageSmoothingEnabled = false;
  // Unknown or wrong-layer IDs are dropped here, so a bad save can never slice
  // a shield out of the armor region.
  for (const entry of selectionToLayers(registry, normalizeSelection(registry, character))) {
    const source = "source" in entry ? entry.source : undefined;
    if (source?.sheet === "dawnlike" && dawnlikeImage) {
      const frame = source.frame;
      bufferCtx.drawImage(
        dawnlikeImage,
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        0,
        0,
        registry.tileSize,
        registry.tileSize,
      );
      continue;
    }
    const rect = spriteRect(registry, entry.sprite);
    bufferCtx.drawImage(
      image,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      0,
      0,
      registry.tileSize,
      registry.tileSize,
    );
  }

  target.width = registry.tileSize * scale;
  target.height = registry.tileSize * scale;
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("This browser cannot render 2D canvases.");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(buffer, 0, 0, target.width, target.height);
}

/** Blit a raw DawnLike atlas frame — used by the debug monster viewer. */
export function paintAtlasFrame(
  target: HTMLCanvasElement,
  image: HTMLImageElement,
  frame: { x: number; y: number; width: number; height: number },
  scale = 4,
): void {
  target.width = frame.width * scale;
  target.height = frame.height * scale;
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("This browser cannot render 2D canvases.");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(
    image,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    target.width,
    target.height,
  );
}