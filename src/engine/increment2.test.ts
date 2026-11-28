import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildArchitectStagePrompt,
  createInitialArchitectDraft,
  generateArchitectStage,
  parseArchitectStageResponse,
  runArchitectStageLive,
} from "./architect";
import { CACHE_NAME, DEFAULT_SETTINGS } from "./config";
import { createHollowHourWorld } from "./demoWorld";
import {
  canDeleteSaveSlot,
  duplicateSaveSlot,
  groupSavesByWorld,
  renameSaveSlot,
  selectSaveSlotOnBoot,
} from "./saveSlots";
import { createInitialProgress, hydrateProgress } from "./state";
import { buildSwAssetsManifest } from "./swManifest";
import {
  createTacticalEncounter,
  executeTacticalAction,
  stepTacticalMove,
} from "./tactical";
import type { TranscriptMessage } from "./types";

// ---------------------------------------------------------------------------
// 1. Save Slot Library
// ---------------------------------------------------------------------------

test("Save slot library: boot selection respects activeSaveId without newest-save overwrite", () => {
  const world = createHollowHourWorld();
  const slotA = {
    ...createInitialProgress(world),
    id: "save-a",
    name: "Slot A",
    updatedAt: 1000,
  };
  const slotB = {
    ...createInitialProgress(world),
    id: "save-b",
    name: "Slot B (newer)",
    updatedAt: 9999,
  };

  // Even though slotB is newer in listSaves() order ([slotB, slotA]), explicit pointer picks slotA.
  const picked = selectSaveSlotOnBoot([slotB, slotA], "save-a");
  assert.equal(picked?.id, "save-a");

  // Unknown stored pointer gracefully falls back to first save.
  const fallback = selectSaveSlotOnBoot([slotB, slotA], "missing-id");
  assert.equal(fallback?.id, "save-b");
});

test("Save slot library: active slot cannot be deleted; duplicate & rename isolate IDs", () => {
  const world = createHollowHourWorld();
  const base = { ...createInitialProgress(world), id: "save-1", name: "Run One" };
  const messages: TranscriptMessage[] = [
    {
      id: "msg-1",
      saveId: "save-1",
      role: "narrator",
      text: "Opening scene.",
      createdAt: 100,
    },
    {
      id: "msg-2",
      saveId: "save-1",
      role: "user",
      text: "Look around",
      createdAt: 200,
    },
  ];

  // Single save cannot be deleted
  assert.equal(canDeleteSaveSlot([base], "save-1", "save-1").allowed, false);

  const dup = duplicateSaveSlot(base, messages, "Run One Branch");
  assert.notEqual(dup.save.id, base.id);
  assert.equal(dup.save.name, "Run One Branch");
  assert.equal(dup.messages.length, 2);
  assert.ok(dup.messages.every((m) => m.saveId === dup.save.id));
  assert.notEqual(dup.messages[0].id, messages[0].id);

  // Active slot blocked; inactive duplicate allowed
  assert.equal(
    canDeleteSaveSlot([base, dup.save], base.id, base.id).allowed,
    false,
  );
  assert.equal(
    canDeleteSaveSlot([base, dup.save], dup.save.id, base.id).allowed,
    true,
  );

  // Rename trims/validates
  const renamed = renameSaveSlot(dup.save, "  Harbor Branch  ");
  assert.equal(renamed.name, "Harbor Branch");
  assert.throws(() => renameSaveSlot(dup.save, "   "), /empty/i);

  // Grouping by world
  const groups = groupSavesByWorld([base, renamed], [world]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].saves.length, 2);
});

// ---------------------------------------------------------------------------
// 2. Tactical Encounter Engine (optional, narrative remains default)
// ---------------------------------------------------------------------------

test("Tactical encounter is off by default and resolves grid movement + d20 math cleanly", () => {
  assert.equal(DEFAULT_SETTINGS.toggles.tacticalEncounter, false);

  const world = createHollowHourWorld();
  let state = createInitialProgress(world);
  state.activeEncounter = createTacticalEncounter(state, world, {
    enemyName: "Pier Sentinel",
  });

  assert.equal(state.activeEncounter.outcome, "pending");
  assert.equal(state.activeEncounter.tactical?.width, 7);
  assert.equal(state.activeEncounter.tactical?.height, 5);

  // Move north onto (1,1), then east onto cover tile (2,1)
  state = stepTacticalMove(state, 0, -1, () => 0.1);
  assert.deepEqual(state.activeEncounter?.tactical?.playerPos, { x: 1, y: 1 });

  state = stepTacticalMove(state, 1, 0, () => 0.1);
  assert.deepEqual(state.activeEncounter?.tactical?.playerPos, { x: 2, y: 1 });
  assert.equal(state.activeEncounter?.tactical?.playerStance, "positioned");

  // Guard action raises defense stance
  state = executeTacticalAction(state, "guard", () => 0.05);
  assert.equal(state.activeEncounter?.tactical?.playerStance, "guarded");

  // Parley with high deterministic roll resolves cleanly
  state = executeTacticalAction(state, "parley", () => 0.99); // natural 20 -> 12 dmg
  assert.equal(state.activeEncounter?.outcome, "resolved");

  // Hydrate preserves tactical grid safely
  const hydrated = hydrateProgress(state, world);
  assert.equal(hydrated.activeEncounter?.outcome, "resolved");
  assert.equal(hydrated.activeEncounter?.tactical?.enemyName, "Pier Sentinel");

  // Disengage path from a fresh skirmish
  let skirmish = createInitialProgress(world);
  skirmish.activeEncounter = createTacticalEncounter(skirmish, world);
  skirmish = executeTacticalAction(skirmish, "disengage");
  assert.equal(skirmish.activeEncounter?.outcome, "avoided");

  // Exit tile path: player starts at (1,2), exit is at (0,2)
  let escapeRun = createInitialProgress(world);
  escapeRun.activeEncounter = createTacticalEncounter(escapeRun, world);
  escapeRun = stepTacticalMove(escapeRun, -1, 0);
  assert.equal(escapeRun.activeEncounter?.outcome, "avoided");
});

// ---------------------------------------------------------------------------
// 3. Live World Architect Validation & Retries
// ---------------------------------------------------------------------------

test("Live World Architect parses staged responses, preserves earlier stages, and never falls back silently", async () => {
  const initial = createInitialArchitectDraft();
  const s2Prompt = buildArchitectStagePrompt(initial, 2);
  assert.equal(s2Prompt.length, 2);
  assert.match(s2Prompt[1].content, /Stage 2/);

  const afterS2 = parseArchitectStageResponse(
    initial,
    2,
    JSON.stringify({
      setting: "Rain-slicked piers above a submerged brass bell-foundry.",
      factions: ["Lamp-Guild", "Tide-Callers"],
      cast: [
        {
          name: "Archivist Vey",
          role: "Keeper",
          note: "Counts missed bell tolls.",
          attitude: "guarded",
        },
      ],
      conflicts: "Guild lockout threatens the outer beacon.",
      secrets: "The beacon holds back a reef leviathan.",
      startingSituation: "Kestrel steps off the ferry at dusk.",
    }),
  );
  assert.ok(afterS2.bible);
  assert.equal(afterS2.bible?.cast[0].name, "Archivist Vey");

  // Stage 3 malformed JSON throws strictly AND keeps Stage 2 bible untouched on caller draft
  assert.throws(
    () => parseArchitectStageResponse(afterS2, 3, "not valid json here"),
    /valid JSON object|Malformed JSON/i,
  );
  assert.equal(afterS2.bible?.cast[0].name, "Archivist Vey");

  // Live call in offline mode must reject rather than silently invoking offline generator
  await assert.rejects(
    () =>
      runArchitectStageLive({
        draft: afterS2,
        stage: 3,
        settings: DEFAULT_SETTINGS,
      }),
    /Offline Demo is active/i,
  );

  // Live call missing API key for NVIDIA must reject loudly
  await assert.rejects(
    () =>
      runArchitectStageLive({
        draft: afterS2,
        stage: 3,
        settings: {
          ...DEFAULT_SETTINGS,
          preset: "nvidia",
          mock: false,
          endpoint: "https://integrate.api.nvidia.com/v1",
          model: "meta/llama-3.1-70b-instruct",
          apiKey: "",
        },
      }),
    /requires an API key/i,
  );

  // Explicit offline generation still works when called directly
  const offlineS3 = generateArchitectStage(afterS2, 3);
  assert.ok(offlineS3.atlas && offlineS3.atlas.nodes.length >= 3);
});

// ---------------------------------------------------------------------------
// 4. Service Worker Asset Manifest & Post-Export Hardening
// ---------------------------------------------------------------------------

test("SW manifest builder and hardening rules preserve exact hashed assets and prod-only registration", () => {
  const manifest = buildSwAssetsManifest(
    [
      "index.html",
      "manifest.webmanifest",
      "sw.js",
      "sw-assets.json",
      "assets\\index-Abc123.js",
      "assets/index-Def456.css",
      "assets/index-Abc123.js.map",
      "./icons/icon-192.svg",
    ],
    CACHE_NAME,
  );

  assert.equal(manifest.version, "mypen-v0.5.0");
  assert.ok(manifest.assets.includes("./assets/index-Abc123.js"));
  assert.ok(manifest.assets.includes("./assets/index-Def456.css"));
  assert.ok(manifest.assets.includes("./icons/icon-192.svg"));
  assert.ok(manifest.assets.includes("./index.html"));
  assert.ok(!manifest.assets.includes("./sw.js"));
  assert.ok(!manifest.assets.includes("./sw-assets.json"));
  assert.ok(!manifest.assets.includes("./assets/index-Abc123.js.map"));

  const swSource = fs.readFileSync(
    path.resolve(process.cwd(), "public/sw.js"),
    "utf8",
  );
  assert.match(swSource, /mypen-v0\.5\.0/);
  assert.match(swSource, /ignoreSearch:\s*true/);
  assert.match(swSource, /ignoreVary:\s*true/);
  assert.match(swSource, /sw-assets\.json/);

  const pwaSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/services/pwa.ts"),
    "utf8",
  );
  assert.match(pwaSource, /import\.meta\.env\.PROD/);
});
