import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_SETTINGS, PROVIDER_PRESETS } from "./config";
import { createHollowHourWorld, DEMO_OPENING } from "./demoWorld";
import {
  generateTileMapFromPlan,
  generatePocketMap,
  verifyMapReachability,
  isTileWalkable,
} from "./tileMapGen";
import {
  applyDelta,
  createInitialProgress,
  equipItemToSlot,
  hydrateProgress,
  resolveCheck,
  stateSummary,
} from "./state";
import {
  escapeAttr,
  escapeHtml,
  normalizeCheckResult,
  renderRich,
  sanitizeEndpointUrl,
  stripSecretsFromSettings,
  validateCharacterImport,
  validateSaveImport,
  validateWorldImport,
} from "./security";
import { parseDirectorReply, visibleStreamText } from "./protocol";
import { buildMessages, historyMessages } from "./prompt";
import {
  activeProviderBadge,
  buildChatRequest,
  modelsEndpoint,
  normalizeEndpoint,
  parseSseStream,
  validateConnectionPreflight,
} from "./llm";
import { generateMockReply } from "./mockDirector";
import {
  findPendingCheckForRecovery,
  TurnTokenManager,
} from "./turnController";
import {
  createInitialArchitectDraft,
  generateArchitectStage,
  validateArchitectDraft,
} from "./architect";
import type { AppSettings, TranscriptMessage } from "./types";

test("map generation is deterministic and all demo world warps/POIs are reachable", () => {
  const world = createHollowHourWorld();
  for (const plan of Object.values(world.mapPlans)) {
    const a = generateTileMapFromPlan(plan);
    const b = generateTileMapFromPlan(plan);
    assert.deepEqual(a.tiles, b.tiles);
    const reach = verifyMapReachability(a);
    assert.equal(
      reach.ok,
      true,
      `Map ${plan.id} has unreachable targets: ${reach.unreachableTargets.join(", ")}`,
    );
    assert.equal(isTileWalkable(a.tiles[a.spawn.y][a.spawn.x]), true);
  }
});

test("pocket maps are deterministic per route + progress + seed", () => {
  const p1 = generatePocketMap({
    routeId: "old-sluice-road",
    routeName: "Old Sluice Road",
    progress: 2,
    routeSeed: 4401,
    biome: "coastal-marsh",
    returnMapId: "old-sluice-road-map",
  });
  const p2 = generatePocketMap({
    routeId: "old-sluice-road",
    routeName: "Old Sluice Road",
    progress: 2,
    routeSeed: 4401,
    biome: "coastal-marsh",
    returnMapId: "old-sluice-road-map",
  });
  const p3 = generatePocketMap({
    routeId: "old-sluice-road",
    routeName: "Old Sluice Road",
    progress: 3,
    routeSeed: 4401,
    biome: "coastal-marsh",
    returnMapId: "old-sluice-road-map",
  });

  assert.equal(p1.key, p2.key);
  assert.deepEqual(p1.data.tiles, p2.data.tiles);
  assert.notEqual(p1.key, p3.key);
  assert.equal(verifyMapReachability(p1.data).ok, true);
});

test("prompt summary stays compact and includes map, routes, POIs, and scene lore without raw tiles", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);
  const summary = stateSummary(state, world);
  assert.match(summary, /LOCATION: The Brass Kettle/);
  assert.match(summary, /ADJACENT ROUTES: Old Sluice Road/);
  assert.match(summary, /NEARBY POIS: Wall of Disagreeing Clocks/);
  assert.match(summary, /SCENE LORE:/);
  assert.doesNotMatch(summary, /"tiles":/);
});

test("historyMessages preserves the original opening passage even past budget", () => {
  const msgs: TranscriptMessage[] = [
    { id: "m0", saveId: "s", role: "narrator", text: DEMO_OPENING, createdAt: 1 },
  ];
  for (let i = 1; i <= 30; i += 1) {
    msgs.push({
      id: `m${i}`,
      saveId: "s",
      role: i % 2 === 1 ? "user" : "narrator",
      text: `Turn passage ${i} ` + "x".repeat(400),
      createdAt: i + 1,
    });
  }
  const hist = historyMessages(msgs);
  assert.equal(hist[0].role, "assistant");
  assert.equal(hist[0].content, DEMO_OPENING.trim());
  assert.ok(hist.length <= 18);
});

test("hostile imports with HTML/script payloads are escaped, clamped, and IDs regenerated", () => {
  const hostileCheck = normalizeCheckResult({
    attr: "wis",
    skill: '<img src=x onerror="alert(1)">',
    dc: 999,
    roll: 200,
    modifier: 999,
    label: '<script>alert("xss")</script>',
    stakes: '"><svg onload=alert(1)>',
  });
  assert.ok(hostileCheck);
  assert.equal(hostileCheck.roll, 20);
  assert.equal(hostileCheck.dc, 30);
  assert.equal(
    escapeHtml(hostileCheck.label).includes("<script>"),
    false,
  );
  assert.equal(
    escapeAttr(hostileCheck.stakes).includes('"><svg'),
    false,
  );

  const charPreview = validateCharacterImport({
    name: '<script>alert(1)</script>Kaelen',
    level: 999,
    xp: -500,
    attributes: { str: 99, dex: -4, wis: "NaN" },
    inventory: [{ id: "bad<id>", name: 'Blade" onmouseover="alert(1)', qty: -9 }],
  });
  assert.equal(charPreview.protagonist.level, 20);
  assert.equal(charPreview.protagonist.xp, 0);
  assert.equal(charPreview.attributes.str, 30);
  assert.equal(charPreview.attributes.dex, 1);
  assert.equal(charPreview.attributes.wis, 10);
  assert.equal(charPreview.inventory[0].qty, 1);
  assert.doesNotMatch(charPreview.inventory[0].id, /<|>/);

  const hostileSave = {
    format: "mypen-save",
    save: {
      id: "old-id-1",
      state: {
        protagonist: { name: "<b>Ada</b>", level: 999 },
        health: { current: 500, max: 12 },
        attributes: { int: 99 },
      },
    },
    messages: [
      {
        id: "old-msg",
        role: "check",
        text: "",
        check: { attr: "int", skill: "Arcana", dc: 12, stakes: "Read rune" },
        result: { roll: 99, modifier: 99, dc: 12, label: "<script>bad</script>" },
      },
    ],
  };

  const imported = validateSaveImport(hostileSave, hydrateProgress);
  assert.notEqual(imported.save.id, "old-id-1");
  assert.equal(imported.save.protagonist.level, 20);
  assert.equal(imported.save.health.current, 12);
  assert.equal(imported.save.attributes.int, 30);
  assert.equal(imported.messages[0].result?.roll, 20);

  const rendered = renderRich('<script>evil()</script>\n\n"Hello," she said.');
  assert.ok(!rendered.includes("<script>"));
  assert.ok(rendered.includes("&lt;script&gt;"));
});

test("validateWorldImport rejects malformed worlds and sanitizes valid worlds", () => {
  assert.throws(() => validateWorldImport({ title: "" }), /title/i);
  const w = validateWorldImport({
    id: "evil<id>",
    title: "Storm Harbor",
    atlasNodes: [
      { id: "n1", name: "Harbor", x: -50, y: 9000, visibility: "discovered" },
    ],
    routes: [{ fromId: "n1", toId: "n1", name: "Loop" }],
    mapPlans: {},
    lore: [{ title: "Stone", publicText: "Old stone", directorSecret: "Hidden" }],
  });
  assert.notEqual(w.id, "evil<id>");
  assert.ok(w.atlasNodes[0].x >= 40 && w.atlasNodes[0].y <= 600);
});

test("turn cancellation token rejects stale commits after stop, restart, or import", () => {
  const mgr = new TurnTokenManager();
  const t1 = mgr.next();
  assert.equal(mgr.isCurrent(t1), true);
  const t2 = mgr.invalidate();
  assert.equal(mgr.isCurrent(t1), false);
  assert.equal(mgr.isCurrent(t2), true);
});

test("pending check continuation is recovered when unresolved after reload or failure", () => {
  const world = createHollowHourWorld();
  const state = createInitialProgress(world);
  const check = { attr: "wis" as const, skill: "Observation", dc: 13, stakes: "See key" };
  const result = resolveCheck(state, check, () => 0.99);

  const msgs: TranscriptMessage[] = [
    { id: "m1", saveId: state.id, role: "narrator", text: "Opening.", createdAt: 1 },
    { id: "m2", saveId: state.id, role: "user", text: "Watch Mara.", createdAt: 2 },
    { id: "m3", saveId: state.id, role: "check", text: "", createdAt: 3, check, result },
  ];

  const recovered = findPendingCheckForRecovery(state, msgs);
  assert.ok(recovered);
  assert.equal(recovered.checkMessageId, "m3");
  assert.equal(recovered.result.roll, 20);

  msgs.push({
    id: "m4",
    saveId: state.id,
    role: "narrator",
    text: "Resolved.",
    createdAt: 4,
  });
  assert.equal(findPendingCheckForRecovery(state, msgs), null);
});

test("OOC invariant blocks clock advancement unless canon correction is explicitly allowed", () => {
  const s0 = createInitialProgress();
  const beforeMinutes = s0.clock.minutes;
  const { state: s1 } = applyDelta(
    s0,
    { time: { advance_minutes: 60 }, recap: "OOC note" },
    { ooc: true, allowCanonCorrection: false },
  );
  assert.equal(s1.clock.minutes, beforeMinutes);

  const { state: s2 } = applyDelta(
    s0,
    { time: { advance_minutes: 60 }, flags: { canon_correction: true } },
    { ooc: true, allowCanonCorrection: true },
  );
  assert.equal(s2.clock.minutes, beforeMinutes + 60);
});

test("equipment and item slot consistency holds across slot changes and removal", () => {
  let s = createInitialProgress();
  s = equipItemToSlot(s, "oilskin-coat", "mainhand");
  assert.equal(s.equipment.armor, null);
  assert.equal(s.equipment.mainhand, "oilskin-coat");

  const res = applyDelta(s, {
    inventory: { update: [{ id: "oilskin-coat", slot: null }] },
  });
  assert.equal(res.state.equipment.mainhand, null);
});

test("provider URL normalization preserves query params, strips secrets on export, and preserves temperature 0", () => {
  assert.equal(
    normalizeEndpoint("https://integrate.api.nvidia.com/v1?api-version=2024"),
    "https://integrate.api.nvidia.com/v1/chat/completions?api-version=2024",
  );
  assert.equal(
    modelsEndpoint("https://openrouter.ai/api/v1/chat/completions?foo=bar"),
    "https://openrouter.ai/api/v1/models?foo=bar",
  );
  assert.throws(
    () => normalizeEndpoint("https://user:pass@example.com/v1"),
    /credentials/i,
  );

  const cleanUrl = sanitizeEndpointUrl("https://user:pass@api.example.com/v1?api_key=secret123&mode=fast");
  assert.equal(cleanUrl, "https://api.example.com/v1?mode=fast");

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    preset: "nvidia",
    endpoint: PROVIDER_PRESETS.nvidia.endpoint,
    apiKey: "nvapi-secret-key",
    model: "meta/llama-3.1-70b-instruct",
    temperature: 0,
    mock: false,
  };
  assert.equal(activeProviderBadge(settings), "NVIDIA · meta/llama-3.1-70b-instruct");
  validateConnectionPreflight(settings);

  const req = buildChatRequest(settings, [{ role: "user", content: "hi" }]);
  const parsedBody = JSON.parse(req.body);
  assert.equal(parsedBody.temperature, 0);
  assert.equal(req.headers.Authorization, "Bearer nvapi-secret-key");

  const stripped = stripSecretsFromSettings(settings);
  assert.equal(stripped.apiKey, "");
});

test("parseSseStream flushes and parses final SSE line even with no trailing newline", async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"Rain "}}]}\n',
    'data: {"choices":[{"delta":{"content":"falls."}}]}', // NO trailing \n
  ];
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const enc = new TextEncoder();
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  const tokens: string[] = [];
  const full = await parseSseStream(stream.getReader(), (t) => tokens.push(t));
  assert.equal(full, "Rain falls.");
  assert.deepEqual(tokens, ["Rain ", "falls."]);
});

test("protocol warns explicitly when state block is missing or malformed", () => {
  const missing = parseDirectorReply("Pure prose without state block.");
  assert.equal(missing.warning, "missing_state_block");
  assert.equal(missing.prose, "Pure prose without state block.");

  const malformed = parseDirectorReply("Prose.\n<state>{bad json</state>");
  assert.equal(malformed.warning, "malformed_state_block");
  assert.equal(visibleStreamText("Hello\n<state>{..."), "Hello");
});

test("mock director uses current protagonist name instead of hardcoding Ren", () => {
  const world = createHollowHourWorld();
  const s = createInitialProgress(world);
  s.protagonist.name = "Lyra";

  const raw = generateMockReply({
    state: s,
    userText: "I sit down across from Mara.",
    mode: "turn",
    settings: DEFAULT_SETTINGS,
    world,
  });
  const parsed = parseDirectorReply(raw);
  assert.match(parsed.prose, /Lyra/);
  assert.doesNotMatch(parsed.prose, /\bRen\b/);
});

test("buildMessages prepares clean non-duplicated turn prompts", () => {
  const world = createHollowHourWorld();
  const s = createInitialProgress(world);
  const built = buildMessages({
    state: s,
    messages: [
      { id: "1", saveId: s.id, role: "narrator", text: "Opening.", createdAt: 1 },
      { id: "2", saveId: s.id, role: "user", text: "Look at Mara.", createdAt: 2 },
    ],
    userText: "Look at Mara.",
    settings: DEFAULT_SETTINGS,
    world,
  });
  const users = built.filter((m) => m.role === "user");
  assert.equal(users.length, 1);
  assert.equal(users[0].content, "Look at Mara.");
});

test("staged world architect builds valid, reachable multi-stage world", () => {
  let draft = createInitialArchitectDraft();
  draft = generateArchitectStage(draft, 2);
  draft = generateArchitectStage(draft, 3);
  draft = generateArchitectStage(draft, 4);
  draft = generateArchitectStage(draft, 5);
  assert.deepEqual(validateArchitectDraft(draft), []);
  assert.equal(draft.validationIssues.length, 0);
});
