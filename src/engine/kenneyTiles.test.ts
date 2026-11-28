import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { autoTileIndex, autoTileKey, mapAutoTile, rpgAutoTile, validateMapManifest, validateRpgManifest, type MapTilesManifest, type RpgTilesManifest } from "./kenneyTiles";

const mapManifest = JSON.parse(fs.readFileSync(path.resolve("public/assets/kenney/map/map_tiles_manifest.json"), "utf8")) as MapTilesManifest;
const rpgManifest = JSON.parse(fs.readFileSync(path.resolve("public/assets/kenney/rpg/rpg_tiles_manifest.json"), "utf8")) as RpgTilesManifest;

test("all sixteen four-neighbor masks resolve to a real auto-tile", () => {
  const seen = new Set<string>();
  for (let mask = 0; mask < 16; mask += 1) {
    const key = autoTileKey(mask);
    assert.ok(key);
    assert.ok(autoTileIndex(mask) >= 0 && autoTileIndex(mask) < 9);
    seen.add(key);
    assert.ok(mapAutoTile(mapManifest, "grass", mask).endsWith(".png"));
    const frame = rpgAutoTile(rpgManifest, "grass", mask);
    assert.ok(frame.col >= 0 && frame.col < 57 && frame.row >= 0 && frame.row < 31);
  }
  assert.ok(seen.has("center"));
  assert.ok(seen.has("nw"));
  assert.ok(seen.has("se"));
  assert.equal(rpgAutoTile(rpgManifest, "grass", 15).col, 5);
  assert.equal(rpgAutoTile(rpgManifest, "grass", 15).row, 1);
});

test("named Kenney manifests contain every required biome and tavern prop", () => {
  validateMapManifest(mapManifest);
  validateRpgManifest(rpgManifest);
  assert.deepEqual(Object.keys(mapManifest.biomes).sort(), ["autumn", "dirt", "grass", "sand", "snow", "stone"]);
  for (const biome of Object.values(mapManifest.biomes)) {
    for (const file of [...biome.threeByThree, ...biome.twoByTwo, biome.full]) {
      assert.ok(fs.existsSync(path.resolve("public/assets/kenney/map/PNG", file)), file);
    }
  }
});
