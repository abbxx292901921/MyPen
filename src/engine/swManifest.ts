export const BASE_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

// Reference-only pack material that the runtime never slices from. Vite's own
// hashed JS/CSS bundles also live under `assets/`, so these are exclusions —
// never a blanket allowlist, or the shell would lose its own scripts.
const NON_RUNTIME_ASSET_PATTERNS: Array<RegExp> = [
  /^assets\/kenney\/.*(Preview|Sample)/i,
  /^assets\/kenney\/.*_magenta\.png$/i,
  /^assets\/kenney\/.*\/Vector\//i,
  /^assets\/kenney\/.*\/Map\//i,
  /\.tmx$/i,
  /\.swf$/i,
  /\.url$/i,
  // Unused integer upscales (mapPack_tilesheet_2X.png and friends).
  /_[2-4]X\.png$/i,
];

export function isCacheableRuntimeAsset(clean: string): boolean {
  return !NON_RUNTIME_ASSET_PATTERNS.some((pattern) => pattern.test(clean));
}

export interface SwAssetManifest {
  version: string;
  generatedAt: string;
  assets: string[];
}

export function buildSwAssetsManifest(
  relativeDistFiles: string[],
  cacheVersion: string,
): SwAssetManifest {
  const seen = new Set<string>(BASE_SHELL_ASSETS);
  const sorted = [...relativeDistFiles].sort();

  for (const raw of sorted) {
    const clean = raw.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (!clean) continue;
    // Never precache the service worker itself, source maps, the asset manifest, or
    // preview/reference artwork that the runtime does not slice from.
    if (
      clean === "sw.js" ||
      clean === "sw-assets.json" ||
      clean.endsWith(".map") ||
      clean.startsWith("assets/aistudio/") ||
      !isCacheableRuntimeAsset(clean)
    ) {
      continue;
    }
    seen.add(`./${clean}`);
  }

  return {
    version: cacheVersion,
    generatedAt: new Date().toISOString(),
    assets: Array.from(seen),
  };
}
