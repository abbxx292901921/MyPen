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
    // Never precache the service worker itself, source maps, or the manifest of assets
    if (
      clean === "sw.js" ||
      clean === "sw-assets.json" ||
      clean.endsWith(".map") ||
      clean.startsWith("assets/aistudio/")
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
