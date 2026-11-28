import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  DEFAULT_PAPER_DOLL,
  EQUIPMENT_LAYERS,
  computeStats,
  generateSelection,
  normalizeSelection,
  sanitizePaperDoll,
  selectionToLayers,
  validateRegistry,
} from "./paperDoll";
import type { PaperDollRegistry, PaperDollSelection } from "./paperDoll";
import { buildSwAssetsManifest } from "./swManifest";
import { createInitialProgress, hydrateProgress } from "./state";

const registry = validateRegistry(
  JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), "public/assets/kenney/characters/items_registry.json"),
      "utf8",
    ),
  ) as PaperDollRegistry,
);

// Deterministic pseudo-random sequence so generator assertions are stable.
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test("registry ships six composable layers and role weights", () => {
  assert.equal(registry.baseBodies.length, 6);
  assert.deepEqual(EQUIPMENT_LAYERS, ["pants", "armor", "head", "weapon", "shield"]);
  assert.deepEqual(DEFAULT_PAPER_DOLL.items, {
    pants: "pants_teal",
    armor: "armor_leather",
    head: "hair_brown_short",
    weapon: "dagger_iron",
    shield: null,
  });
  assert.deepEqual(
    registry.items.find((item) => item.id === "hair_brown_short")?.sprite,
    { col: 19, row: 0 },
  );
  assert.deepEqual(
    registry.items.find((item) => item.id === "armor_leather")?.sprite,
    { col: 6, row: 4 },
  );
  assert.deepEqual(
    registry.items.find((item) => item.id === "sword_iron")?.sprite,
    { col: 44, row: 6 },
  );
  assert.equal(registry.items.find((item) => item.id === "sword_iron")?.source, undefined);
  assert.ok(registry.items.length >= 60);
  for (const role of ["knight", "rogue", "tavern_brawler", "wizard", "goblin", "villager"]) {
    assert.ok(registry.roles[role], `missing role ${role}`);
  }
  // Every layer must be populated, or the composite would silently drop a sheet.
  for (const layer of EQUIPMENT_LAYERS) {
    assert.ok(registry.items.some((item) => item.layer === layer), `empty layer ${layer}`);
  }
  // Both green goblin bodies must exist so the goblin role has a real base.
  assert.ok(registry.baseBodies.some((body) => body.tags.includes("goblinoid")));
});

test("every registry sprite maps inside the measured 54x12 character grid", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), "public/assets/asset_manifest.json"), "utf8"),
  );
  const sheet = manifest.sheets["kenney-characters"];
  assert.equal(sheet.tileSize, 16);
  assert.equal(sheet.spacing, 1);
  assert.equal(sheet.columns, 54);
  assert.equal(sheet.rows, 12);

  const all = [...registry.baseBodies, ...registry.items];
  for (const entry of all) {
    assert.ok(
      entry.sprite.col >= 0 &&
        entry.sprite.col < sheet.columns &&
        entry.sprite.row >= 0 &&
        entry.sprite.row < sheet.rows,
      `${entry.id} at (${entry.sprite.col},${entry.sprite.row}) falls outside the sheet`,
    );
  }
});

test("Rogue preset uses the strict six-layer compositor order", () => {
  const layers = selectionToLayers(registry, DEFAULT_PAPER_DOLL);
  assert.deepEqual(
    layers.map((entry) => entry.id),
    ["human_light", "pants_teal", "armor_leather", "hair_brown_short", "dagger_iron"],
  );
});

test("all swords use compatible Kenney dagger-blade cells, never DawnLike overrides", () => {
  const swords = registry.items.filter((item) => item.tags.includes("sword"));
  assert.equal(swords.length, 5);
  swords.forEach((sword, index) => {
    assert.equal(sword.source, undefined, sword.id);
    assert.deepEqual(sword.sprite, { col: 42 + index, row: 6 }, sword.id);
  });
});

test("generation is deterministic for a fixed seed", () => {
  const a = generateSelection(registry, "knight", seededRng(12345));
  const b = generateSelection(registry, "knight", seededRng(12345));
  assert.deepEqual(a, b);
  assert.equal(a.role, "knight");
});

test("role weights bias odds without hard-locking any layer", () => {
  const rng = seededRng(98765);
  let goblinBodies = 0;
  const runs = 120;
  let highestAttack = 0;
  let anyNonRobedWizard = false;

  for (let i = 0; i < runs; i += 1) {
    const goblin = generateSelection(registry, "goblin", rng);
    if (goblin.baseBody === "goblin_green" || goblin.baseBody === "goblin_green_alt") {
      goblinBodies += 1;
    }
    const stats = computeStats(registry, goblin);
    highestAttack = Math.max(highestAttack, stats.attack);

    const wizard = generateSelection(registry, "wizard", rng);
    const armor = registry.items.find((item) => item.id === wizard.items.armor);
    // Weighted, not locked: a wizard can still roll an off-theme armour piece.
    if (armor && !armor.tags.includes("robe")) anyNonRobedWizard = true;
  }

  // Bias is real...
  assert.ok(goblinBodies > runs * 0.5, `expected goblin base bias, saw ${goblinBodies}/${runs}`);
  assert.ok(highestAttack > 0, "goblin should be able to produce a real weapon");
  // ...but not absolute.
  assert.ok(anyNonRobedWizard, "wizard role locked the robe; weights must not hard-exclude");
});

test("stats come only from registry entries", () => {
  const selection: PaperDollSelection = {
    role: "knight",
    baseBody: "human_light",
    items: {
      pants: null,
      armor: "armor_plate",
      head: "helmet_iron",
      weapon: "sword_iron",
      shield: "shield_kite_steel",
    },
  };
  const stats = computeStats(registry, selection);
  const plate = registry.items.find((item) => item.id === "armor_plate")!;
  const sword = registry.items.find((item) => item.id === "sword_iron")!;
  const kite = registry.items.find((item) => item.id === "shield_kite_steel")!;
  const helmet = registry.items.find((item) => item.id === "helmet_iron")!;

  assert.equal(stats.defense, 5 + 2 + 4 + (plate.stats?.defense ? 0 : 0));
  assert.equal(stats.defense, 11);
  assert.equal(stats.attack, sword.stats?.attack ?? 0);
  assert.equal(stats.speed, (plate.stats?.speed ?? 0) + (kite.stats?.speed ?? 0));
  assert.equal(stats.magic, 0);
  assert.notEqual(stats.defense, 0);
  assert.equal(helmet.layer, "head");
});

test("normalizeSelection rejects wrong-layer and unknown ids", () => {
  const repaired = normalizeSelection(registry, {
    role: "not-a-role",
    baseBody: "not-a-body",
    items: {
      // A shield placed in the armor slot must be dropped, not accepted.
      armor: "shield_kite_teal",
      weapon: "dagger_iron",
      pants: "potion_of_healing",
      head: null,
      shield: undefined,
    },
  });
  assert.equal(repaired.role, "villager");
  assert.equal(repaired.baseBody, registry.baseBodies[0].id);
  assert.equal(repaired.items.armor, null);
  assert.equal(repaired.items.weapon, "dagger_iron");
  assert.equal(repaired.items.pants, null);
  assert.equal(repaired.items.head, null);
  assert.equal(repaired.items.shield, null);
});

test("sanitizePaperDoll is synchronous and registry-free", () => {
  const hostile = sanitizePaperDoll({
    role: "<script>alert(1)</script>",
    baseBody: 42,
    items: {
      armor: "bad-id!",
      weapon: null,
      pants: { evil: true },
      head: undefined,
    },
  });
  assert.equal(hostile.role, DEFAULT_PAPER_DOLL.role);
  assert.equal(hostile.baseBody, DEFAULT_PAPER_DOLL.baseBody);
  assert.equal(hostile.items.armor, DEFAULT_PAPER_DOLL.items.armor);
  assert.equal(hostile.items.weapon, null);
  assert.equal(hostile.items.pants, DEFAULT_PAPER_DOLL.items.pants);
  assert.equal(sanitizePaperDoll(null).role, DEFAULT_PAPER_DOLL.role);
});

test("paper doll persists through save hydration and hostile import", () => {
  const initial = createInitialProgress();
  assert.deepEqual(initial.protagonist.paperDoll, DEFAULT_PAPER_DOLL);

  const hostile = hydrateProgress(
    {
      protagonist: {
        name: "Shell",
        paperDoll: {
          role: "wizard",
          baseBody: "goblin_green",
          items: { armor: "robe_violet", weapon: "staff_arcane", pants: "nope", head: null, shield: null },
        },
      },
    },
    undefined,
    registry,
  );
  assert.equal(hostile.protagonist.paperDoll.role, "wizard");
  assert.equal(hostile.protagonist.paperDoll.baseBody, "goblin_green");
  assert.equal(hostile.protagonist.paperDoll.items.weapon, "staff_arcane");
  // Unknown ids become "nothing equipped" rather than granting a free item.
  assert.equal(hostile.protagonist.paperDoll.items.pants, null);
  assert.equal(hostile.protagonist.paperDoll.items.head, null);
  assert.equal(hostile.protagonist.paperDoll.items.shield, null);
});

test("SW manifest caches runtime atlases but skips reference artwork", () => {
  const manifest = buildSwAssetsManifest(
    [
      "index.html",
      "assets/index-Abc123.js",
      "assets/kenney/rpg/Spritesheet/roguelikeSheet_transparent.png",
      "assets/kenney/rpg/Preview.png",
      "assets/kenney/rpg/Map/sample_indoor.tmx",
      "assets/kenney/characters/Spritesheet/roguelikeChar_magenta.png",
      "assets/kenney/map/Vector/mapPack_vector.svg",
      "assets/kenney/map/PNG/mapTile_001.png",
      "assets/dawnlike/monsters_index.json",
      "assets/dawnlike/Dawnlike.png",
    ],
    "mypen-v0.5.0",
  );

  assert.ok(manifest.assets.includes("./assets/index-Abc123.js"));
  assert.ok(manifest.assets.includes("./assets/kenney/rpg/Spritesheet/roguelikeSheet_transparent.png"));
  assert.ok(manifest.assets.includes("./assets/dawnlike/monsters_index.json"));
  assert.ok(manifest.assets.includes("./assets/dawnlike/Dawnlike.png"));

  assert.ok(!manifest.assets.includes("./assets/kenney/rpg/Preview.png"));
  assert.ok(!manifest.assets.includes("./assets/kenney/rpg/Map/sample_indoor.tmx"));
  assert.ok(!manifest.assets.includes("./assets/kenney/characters/Spritesheet/roguelikeChar_magenta.png"));
  assert.ok(!manifest.assets.includes("./assets/kenney/map/Vector/mapPack_vector.svg"));
  assert.ok(manifest.assets.includes("./assets/kenney/map/PNG/mapTile_001.png"));
});