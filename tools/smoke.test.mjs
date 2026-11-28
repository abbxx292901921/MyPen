// MyPen smoke tests. Pure modules only: no DOM, no IndexedDB, no network.
// Run with: node tools/smoke.test.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  createInitialState,
  hydrateState,
  applyDelta,
  resolveCheck,
  stateSummary,
} from "../js/state.js";
import { parseDirectorReply, visibleStreamText, normalizeCheck } from "../js/protocol.js";
import { buildMessages, buildSystemPrompt } from "../js/prompt.js";
import { generateMockReply } from "../js/mock-director.js";
import { renderRich, escapeHtml, escapeAttr } from "../js/render.js";
import { normalizeEndpoint, modelsEndpoint } from "../js/llm.js";
import {
  DEFAULT_PAPER_DOLL,
  computeStats,
  generateCharacter,
  normalizeCharacter,
  validateRegistry,
} from "../js/characters.js";
import { monsterById } from "../js/asset-store.js";

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const settings = {
  toggles: {
    dice: true,
    dontSpeakForMe: true,
    chatty: false,
  },
};

// ---------------------------------------------------------------------------
// State

test("initial state has the demo cast, kit, and clock", () => {
  const s = createInitialState();
  assert.equal(s.protagonist.name, "Ren");
  assert.equal(s.health.current, 10);
  assert.equal(s.health.max, 10);
  assert.equal(s.inventory.length, 2);
  assert.equal(s.equipment.armor, "oilskin-coat");
  assert.equal(s.quests[0].status, "active");
  assert.equal(s.npcs[0].name, "Mara Voss");
  assert.match(stateSummary(s), /Mara Voss/);
  assert.match(stateSummary(s), /FLAGS: none/);
});

test("hydrateState repairs hostile or partial saves", () => {
  const s = hydrateState({
    health: { current: 99, max: 5 },
    clock: { minutes: 5000, day: -3 },
    inventory: [null, { name: "Key" }],
    skills: [{ name: "X", attr: "bad", rank: 99 }],
  });
  assert.equal(s.health.max, 5);
  assert.equal(s.health.current, 5);
  assert.equal(s.clock.minutes, 1439);
  assert.equal(s.clock.day, 1);
  assert.equal(s.inventory.length, 1);
  assert.equal(s.inventory[0].name, "Key");
  assert.equal(s.skills[0].attr, "wis");
  assert.equal(s.skills[0].rank, 5);
});

test("applyDelta advances time, health, inventory, quests, NPCs, and flags", () => {
  let s = createInitialState();
  s = applyDelta(s, {
    time: { advance_minutes: 120 },
    health: { delta: -2 },
    location: "The Docks",
    weather: "fog",
    xp: 2,
    inventory: {
      add: [{ name: "Moth key", note: "Brass.", slot: null }],
      update: [{ id: "oilskin-coat", note: "Soaked through." }],
    },
    quests: {
      add: [{ title: "Find the lock" }],
      update: [{ id: "deliver-the-letter", status: "complete" }],
    },
    npcs: {
      add: [{ name: "The man in oilskin", role: "Watcher", attitude: "hostile" }],
    },
    flags: { met_mara: true },
    recap: "Ren has a key.",
  });

  assert.equal(s.clock.minutes, (19 * 60 + 40 + 120) % 1440);
  assert.equal(s.clock.day, 1);
  assert.equal(s.health.current, 8);
  assert.equal(s.location, "The Docks");
  assert.equal(s.weather, "fog");
  assert.equal(s.protagonist.xp, 2);
  assert.equal(s.inventory.length, 3);
  assert.equal(s.inventory.find((i) => i.name === "Moth key").id, "moth-key");
  assert.equal(s.inventory.find((i) => i.id === "oilskin-coat").note, "Soaked through.");
  assert.equal(s.quests.find((q) => q.title === "Find the lock").status, "active");
  assert.equal(s.quests.find((q) => q.id === "deliver-the-letter").status, "complete");
  assert.equal(s.npcs.find((n) => n.name === "The man in oilskin").attitude, "hostile");
  assert.equal(s.flags.met_mara, true);
  assert.equal(s.recap, "Ren has a key.");
});

test("time crosses midnight without losing the day count", () => {
  let s = createInitialState();
  s.clock.minutes = 23 * 60 + 50;
  s = applyDelta(s, { time: { advance_minutes: 20 } });
  assert.equal(s.clock.day, 2);
  assert.equal(s.clock.minutes, 10);
});

test("removing an equipped item clears its slot", () => {
  let s = createInitialState();
  s = applyDelta(s, { inventory: { remove: ["Oilskin coat"] } });
  assert.equal(s.inventory.length, 1);
  assert.equal(s.equipment.armor, null);
});

test("equipment can be set by item name", () => {
  let s = createInitialState();
  s = applyDelta(s, {
    inventory: { add: [{ name: "Moth key", slot: "trinket" }] },
    equipment: { trinket: "Moth key" },
  });
  assert.equal(s.equipment.trinket, "moth-key");
  assert.equal(s.inventory.find((i) => i.id === "moth-key").slot, "trinket");
});

test("delta values are clamped instead of trusted", () => {
  const s = applyDelta(createInitialState(), {
    inventory: { add: [{ name: "A", qty: -5 }] },
    attributes: { wis: 99 },
    health: { delta: -999 },
  });
  assert.equal(s.inventory.at(-1).qty, 1);
  assert.equal(s.attributes.wis, 30);
  assert.equal(s.health.current, 0);
});

test("quests can be updated by title", () => {
  const s = applyDelta(createInitialState(), {
    quests: { update: [{ title: "Deliver the letter", status: "complete" }] },
  });
  assert.equal(s.quests[0].status, "complete");
});

// ---------------------------------------------------------------------------
// Asset foundations

const registry = validateRegistry(
  JSON.parse(await readFile(new URL("../assets/kenney/characters/items_registry.json", import.meta.url), "utf8")),
);
const manifest = JSON.parse(
  await readFile(new URL("../assets/asset_manifest.json", import.meta.url), "utf8"),
);
const monsterIndex = JSON.parse(
  await readFile(new URL("../assets/dawnlike/monsters_index.json", import.meta.url), "utf8"),
);

test("paper-doll defaults hydrate safely and remain prompt-readable", () => {
  const initial = createInitialState();
  assert.deepEqual(initial.protagonist.paperDoll, DEFAULT_PAPER_DOLL);
  assert.match(stateSummary(initial), /PAPER DOLL: role=rogue/);
  const hostile = hydrateState({
    protagonist: {
      paperDoll: { role: "<script>", baseBody: 42, items: { armor: "bad-id!", weapon: null } },
    },
  });
  assert.equal(hostile.protagonist.paperDoll.role, "rogue");
  assert.equal(hostile.protagonist.paperDoll.baseBody, "human_light");
  assert.equal(hostile.protagonist.paperDoll.items.armor, "armor_leather");
  assert.equal(hostile.protagonist.paperDoll.items.weapon, null);
});

test("measured Kenney grids match their exact PNG dimensions", () => {
  assert.equal(manifest.sheets["kenney-rpg"].tileSize, 16);
  assert.equal(manifest.sheets["kenney-rpg"].spacing, 1);
  assert.equal(manifest.sheets["kenney-characters"].columns, 54);
  assert.equal(manifest.sheets["kenney-map-atlas"].tileSize, 64);
  assert.equal(manifest.sheets["kenney-map-grid"].spacing, 0);
  for (const sheet of Object.values(manifest.sheets)) {
    assert.equal(sheet.pitch, sheet.tileSize + sheet.spacing);
    assert.ok(sheet.columns > 0 && sheet.rows > 0);
  }
});

test("every item has a unique ID, valid layer, and in-bounds sprite", () => {
  const ids = new Set();
  const sheet = manifest.sheets["kenney-characters"];
  for (const entry of [...registry.baseBodies, ...registry.items]) {
    assert.ok(!ids.has(entry.id));
    ids.add(entry.id);
    assert.ok(entry.sprite.col < sheet.columns && entry.sprite.row < sheet.rows);
    if (entry.layer) assert.ok(["pants", "armor", "head", "weapon", "shield"].includes(entry.layer));
  }
});

test("role generation biases equipment without hard-locking choices", () => {
  const knight = generateCharacter(registry, "knight", () => 0);
  assert.equal(knight.role, "knight");
  assert.equal(knight.items.armor, "tunic_rust");
  assert.equal(knight.items.weapon, "sword_wood");
  const normalized = normalizeCharacter(registry, knight);
  assert.deepEqual(normalized, knight);
  const stats = computeStats(registry, DEFAULT_PAPER_DOLL);
  assert.deepEqual(stats, { attack: 2, defense: 2, magic: 0, speed: 1 });
  const repaired = normalizeCharacter(registry, {
    role: "unknown",
    baseBody: "missing",
    items: { armor: "dagger_iron", weapon: "dagger_iron" },
  });
  assert.equal(repaired.items.armor, null);
  assert.equal(repaired.items.weapon, "dagger_iron");
});

test("DawnLike index contains only curated creatures and paired source frames", () => {
  assert.equal(monsterIndex.count, 720);
  assert.deepEqual(monsterIndex.unmatchedSourceNames, []);
  assert.equal(new Set(monsterIndex.monsters.map((monster) => monster.id)).size, monsterIndex.count);
  for (const monster of monsterIndex.monsters) {
    assert.ok(!/potion|\bwall\b|\bfloor\b|scroll|\bwand\b|armor$/.test(monster.name));
    for (const frame of [monster.frame0, monster.frame1].filter(Boolean)) {
      assert.ok(frame.x >= 0 && frame.y >= 0 && frame.x + frame.width <= 2048);
      assert.ok(frame.y + frame.height <= 1024);
    }
  }
  for (const id of ["ghost", "goblin", "firedrake", "lobster", "frog", "iron_golem"]) {
    assert.ok(monsterById(monsterIndex, id)?.frame1);
  }
  assert.equal(monsterById(monsterIndex, "iron golem").group, "construct");
});

// ---------------------------------------------------------------------------
// Checks

test("resolveCheck applies attribute modifier, skill rank, DC, and crits", () => {
  const s = createInitialState();
  const check = {
    attr: "wis",
    skill: "Observation",
    dc: 13,
    stakes: "See what Mara palmed.",
  };

  const fail = resolveCheck(s, check, () => 0);
  assert.equal(fail.roll, 1);
  assert.equal(fail.modifier, 3);
  assert.equal(fail.crit, "failure");
  assert.equal(fail.success, false);

  const win = resolveCheck(s, check, () => 0.999);
  assert.equal(win.roll, 20);
  assert.equal(win.crit, "success");
  assert.equal(win.success, true);

  const normal = resolveCheck(s, check, () => 0.5);
  assert.equal(normal.roll, 11);
  assert.equal(normal.total, 14);
  assert.equal(normal.success, true);
  assert.match(normal.text, /vs DC 13/);
});

test("normalizeCheck repairs missing or hostile fields", () => {
  const c = normalizeCheck({ attr: "luck", dc: 99, skill: "x".repeat(100), stakes: "s" });
  assert.equal(c.attr, "wis");
  assert.equal(c.dc, 30);
  assert.equal(c.skill.length, 60);
  assert.equal(normalizeCheck(null), null);
});

// ---------------------------------------------------------------------------
// Protocol

test("parseDirectorReply separates prose from a state block", () => {
  const raw = `The rain finds every gap in the awning.

<state>
{
  "delta": { "location": "The Docks" },
  "check": null,
  "suggestions": ["Go", "Stay"]
}
</state>`;
  const reply = parseDirectorReply(raw);
  assert.equal(reply.prose, "The rain finds every gap in the awning.");
  assert.equal(reply.delta.location, "The Docks");
  assert.equal(reply.check, null);
  assert.deepEqual(reply.suggestions, ["Go", "Stay"]);
  assert.equal(reply.error, null);
  assert.equal(visibleStreamText(raw), "The rain finds every gap in the awning.");
});

test("parseDirectorReply keeps prose when the state JSON is malformed", () => {
  const reply = parseDirectorReply('Prose.\n<state>{"delta":</state>');
  assert.equal(reply.prose, "Prose.");
  assert.equal(reply.error, "state block was not valid JSON");
  assert.deepEqual(reply.delta, {});
});

test("parseDirectorReply trims an unclosed state block", () => {
  const reply = parseDirectorReply('Prose.\n<state>{"delta":{}}');
  assert.equal(reply.prose, "Prose.");
  assert.match(reply.error, /not closed/);
});

test("parseDirectorReply accepts a fenced JSON fallback", () => {
  const reply = parseDirectorReply('Prose.\n```json\n{"delta":{"xp":1}}\n```');
  assert.equal(reply.prose, "Prose.");
  assert.equal(reply.delta.xp, 1);
});

test("visibleStreamText hides the state block while streaming", () => {
  assert.equal(visibleStreamText("The door opens.\n\n<state>{\"delta\":{}"), "The door opens.");
});

// ---------------------------------------------------------------------------
// Prompt

test("buildSystemPrompt carries the world, agency, and check contract", () => {
  const system = buildSystemPrompt(createInitialState(), settings);
  assert.match(system, /MYPEN/);
  assert.match(system, /The Hollow Hour/);
  assert.match(system, /Never write Ren's dialogue/);
  assert.match(system, /d20/);
  assert.match(system, /Do not roll dice yourself/);
  assert.match(system, /<state>/);
});

test("buildMessages does not duplicate the current player message", () => {
  const s = createInitialState();
  const messages = [
    { role: "narrator", text: "Opening." },
    { role: "user", text: "I look around." },
  ];
  const built = buildMessages({
    state: s,
    messages,
    userText: "I look around.",
    settings,
  });
  const userRows = built.filter((m) => m.role === "user");
  assert.equal(userRows.length, 1);
  assert.equal(userRows[0].content, "I look around.");
  assert.ok(built.some((m) => /CURRENT STATE/.test(m.content)));
});

test("buildMessages sends the engine check result back to the director", () => {
  const built = buildMessages({
    state: createInitialState(),
    messages: [{ role: "narrator", text: "The drawer clicks." }],
    userText: "",
    settings,
    mode: "check",
    checkResult: { text: "d20 11 + 3 = 14 vs DC 13 — success" },
  });
  assert.ok(built.some((m) => /ENGINE CHECK RESULT/.test(m.content)));
  assert.ok(built.some((m) => /resolve the check/i.test(m.content)));
});

test("buildMessages treats OOC as a direct channel without duplication", () => {
  const built = buildMessages({
    state: createInitialState(),
    messages: [{ role: "user", text: "OOC: is this canon?" }],
    userText: "OOC: is this canon?",
    settings,
    mode: "ooc",
  });
  const userRows = built.filter((m) => m.role === "user");
  assert.equal(userRows.length, 1);
  assert.ok(built.some((m) => /out of character/i.test(m.content)));
});

// ---------------------------------------------------------------------------
// Mock director

test("mock director opens the scene, calls a check, and resolves it", () => {
  const s0 = createInitialState();
  const first = parseDirectorReply(
    generateMockReply({ state: s0, userText: "I sit down.", mode: "turn", settings }),
  );
  assert.match(first.prose, /Mara Voss/);
  assert.equal(first.delta.flags.met_mara, true);

  const s1 = applyDelta(s0, first.delta);
  const second = parseDirectorReply(
    generateMockReply({ state: s1, userText: "I wait.", mode: "turn", settings }),
  );
  assert.ok(second.check);
  assert.equal(second.check.attr, "wis");

  const s2 = applyDelta(s1, second.delta);
  const result = resolveCheck(s2, second.check, () => 0.999);
  const third = parseDirectorReply(
    generateMockReply({ state: s2, userText: "", mode: "check", checkResult: result, settings }),
  );
  assert.match(third.prose, /Good/);
  assert.ok(third.delta.inventory.add.some((i) => i.name === "Moth key"));
  assert.ok(third.delta.quests.add.some((q) => /moth key/i.test(q.title)));
});

test("mock director makes failure interesting", () => {
  const s = createInitialState();
  s.flags.met_mara = true;
  s.flags.check_pending = true;
  const check = { attr: "wis", skill: "Observation", dc: 13, stakes: "See it." };
  const result = resolveCheck(s, check, () => 0);
  const reply = parseDirectorReply(
    generateMockReply({ state: s, userText: "", mode: "check", checkResult: result, settings }),
  );
  assert.match(reply.prose, /didn't see it/);
  assert.equal(reply.delta.flags.missed_key, true);
  assert.equal(reply.delta.inventory, undefined);
});

// ---------------------------------------------------------------------------
// Rendering

test("renderRich escapes HTML before adding its own markup", () => {
  const html = renderRich('A <script>alert(1)</script> line.\n\n"Hello," she said. *Softly.*');
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes('class="dialogue"'));
  assert.ok(html.includes("<em>Softly.</em>"));
});

test("escape helpers cover text and attribute contexts", () => {
  assert.equal(escapeHtml("<&>"), "&lt;&amp;&gt;");
  assert.equal(escapeAttr('a"b'), "a&quot;b");
});

// ---------------------------------------------------------------------------
// Endpoints

test("endpoint normalization accepts base URLs and full completion URLs", () => {
  assert.equal(
    normalizeEndpoint("https://openrouter.ai/api/v1"),
    "https://openrouter.ai/api/v1/chat/completions",
  );
  assert.equal(
    normalizeEndpoint("https://api.openai.com/v1/chat/completions"),
    "https://api.openai.com/v1/chat/completions",
  );
  assert.equal(
    modelsEndpoint("https://openrouter.ai/api/v1"),
    "https://openrouter.ai/api/v1/models",
  );
  assert.throws(() => normalizeEndpoint(""), /No endpoint/);
  assert.throws(() => normalizeEndpoint("ftp://example.com"), /http/);
});

// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

for (const { name, fn } of tests) {
  try {
    await fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(error?.stack || error);
  }
}

console.log(`\n${passed} passed, ${failed} failed, ${tests.length} total`);
if (failed > 0) process.exitCode = 1;
