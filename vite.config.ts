import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSwAssetsManifest } from "./src/engine/swManifest.ts";
import { CACHE_NAME } from "./src/engine/config.ts";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function mypenSwAssetManifest(): Plugin {
  return {
    name: "mypen-sw-asset-manifest",
    apply: "build",
    closeBundle(error?: Error) {
      if (error) return;

      const distDir = path.resolve(rootDir, "dist");
      if (!fs.existsSync(distDir)) return;

      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else files.push(path.relative(distDir, full).split(path.sep).join("/"));
        }
      };
      walk(distDir);

      const manifest = buildSwAssetsManifest(files, CACHE_NAME);
      fs.writeFileSync(
        path.join(distDir, "sw-assets.json"),
        `${JSON.stringify(manifest, null, 2)}\n`,
        "utf8",
      );
    },
  };
}

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? "/MyPen/" : "/",
  plugins: [react(), tailwindcss(), mypenSwAssetManifest()],
  server: {
    host: "0.0.0.0",
    port: 3000,
  },
});