# MyPen × Aurora — AI Studio implementation handoff

You are taking over an existing, working local-first interactive-fiction PWA called MyPen. The full current source follows this brief. Build real, inspectable functionality, not a landing page, static mockup, or architecture lecture. Preserve the good existing spine while implementing the foundation repairs and the flagship layered-map vertical slice.

Work autonomously and make sensible product decisions. Do not stop to ask for clarification. Prioritize a complete, playable, tested vertical slice over broad stubs. If the AI Studio environment favors React/TypeScript/Vite, that is acceptable, but keep the architecture modular and the app fully installable as a PWA. If possible, retain the existing lightweight vanilla-module approach. Do not add accounts, telemetry, analytics, advertising, or a required backend.

## 1. Product identity

MyPen is a single-player interactive-fiction engine. The player owns the protagonist; a named Director persona called Aurora owns the world, NPCs, narration, and director-facing lore. The app owns durable state, maps, dice, persistence, imports, and validation.

The demo world is The Hollow Hour: Marrow Bay, the Brass Kettle, a courier named Ren, clockmaker Mara Voss, and a sealed letter that will not cool. Keep this original content. Do not copy SlyPen text, code, branding, or assets.

Aurora should be visibly identified as the Director, not confused with an in-world NPC. Provide a Director profile with a name, portrait/avatar placeholder generated locally, storytelling style, and an “Ask Aurora” OOC action on places and lore entries.

The UI should remain literary and reading-first: dark ink/brass/teal palette, excellent typography, restrained chrome, responsive mobile layout, accessible controls, and an installable app shell. Maps should feel like a natural extension of the story, not a separate admin dashboard.

## 2. Existing behavior that must survive

- Story feed with narrator prose, player turns, OOC notes, suggestions, streaming, Stop, and Continue.
- Director replies contain prose followed by one `<state>` JSON block with `delta`, `check`, and `suggestions`.
- App-controlled checks: d20 + attribute modifier + skill rank against a hidden DC. The Director asks for a check; the app rolls; the Director resolves the result. Failure complicates rather than dead-ends.
- Editable character Sheet, Pack, equipment, and Quests.
- NPCs, health, attributes, skills, XP/level, inventory, equipment, quests, weather, location, clock, flags, and recap.
- IndexedDB saves and transcript, per-turn snapshots, undo, edit, delete-and-rewind.
- Export/import, restart scenario, settings, ink/paper themes, prose size, reduced motion.
- Offline demo director that works without a key or network.
- PWA manifest, icons, service worker, relative paths, and offline reload.

## 3. Foundation repairs — non-negotiable

The existing source has known boundary bugs. Fix these before extending the same patterns.

### Secure rendering and imports

The current ordinary prose renderer escapes correctly, but imported protagonist level/XP, attributes, item/quest/NPC IDs, and imported check results can reach `innerHTML` unsafely. This is persistent XSS and can expose the local API key.

- Treat every imported file and every model response as untrusted.
- Hydrate and validate every field, clamp all numeric values, bound all strings and collections, regenerate internal IDs, and normalize imported checks/results.
- Escape all text and attribute interpolations even when a value is expected to be numeric.
- Import through one strict schema/validator and one atomic transaction. Do not replace live state until persistence succeeds.
- Add hostile-import tests, including HTML payloads in level, attributes, IDs, check results, lore, maps, and character files.

### Turn and check integrity

- Use a monotonically increasing turn-generation/session token. A stopped, restarted, imported, or superseded turn must never commit into the current save.
- Keep the UI busy until the original asynchronous turn actually settles. Guard restart/import/panel mutations while a turn is active, or abort and await the active operation first.
- Recover pending check continuations after a failed request, Stop, or reload. A saved check result must not be silently dropped from subsequent history.
- Enforce OOC invariants in the application: no clock advancement and no fiction checks unless an explicit canon-correction operation allows them. Render director replies as OOC notes.
- Preserve the original opening in prompt history while staying within the history budget.
- Initialize logical message timestamps from loaded/imported transcripts.

### Networking and offline behavior

- Preserve zero temperature instead of replacing it with the default.
- Normalize endpoints with `URL`, preserving query parameters correctly.
- Flush and parse the final SSE buffer even when the last line has no newline.
- Warn when the state block is missing, not only when it is malformed.
- Preflight connection configuration before writing a user turn.
- Strip API keys and sensitive URL credentials/query secrets from exports.
- Service-worker activation may delete only old MyPen-prefixed caches, never every cache on the origin.
- Await cache writes correctly. Never cache cross-origin requests or requests carrying Authorization.
- Request persistent browser storage where available and expose quota/export guidance.

### Smaller correctness and accessibility repairs

- Keep equipment and item slots consistent after any slot change.
- Make reduced motion cover JavaScript typewriter effects and smooth scrolling as well as CSS.
- Use the current protagonist name in offline demo prose rather than hardcoding Ren.
- Give dynamic form controls persistent accessible labels.
- Ensure check-card actions are visible on hover and keyboard focus.

## 4. Provider presets and visible model identity

Provide four simple connection choices:

1. Offline Demo — no network and no key.
2. NVIDIA NIM — base URL `https://integrate.api.nvidia.com/v1`.
3. OpenRouter — base URL `https://openrouter.ai/api/v1`.
4. Custom OpenAI-compatible endpoint, including local servers.

Requirements:

- Presets fill the endpoint but leave it editable.
- Bearer API key where required; optional key for compatible local servers.
- Model picker populated from `GET /models` when available, with manual model ID fallback.
- Test Connection with useful HTTP/CORS/auth errors.
- Streaming Chat Completions and non-streaming fallback.
- Active model/provider badge in the header, for example “Offline Demo”, “NVIDIA · model-id”, or “OpenRouter · model-id”.
- Default to Offline Demo so first run needs no secrets.
- Never silently fall back from a failed real call to the mock director.
- Optional later overrides for vision and image-generation models; keep the initial UI simple.

The current disconnected-feeling dialogue is caused by the deterministic offline mock, not a real model. Make that state unmistakable in the UI and make the mock respond more clearly to current player input and current protagonist data.

## 5. Canonical world and save separation

Use three conceptual layers, even if bundled into one export:

- World definition: atlas, map plans, generated tile maps, lore, NPC definitions, quest definitions, shared assets, generator versions and seeds.
- Save progress: current map/coordinates, moved NPCs, discoveries, quest state, inventory, health, transcript, flags, map patches, and current journey.
- Optional assets: tilesets, portraits, illustrated backgrounds. Store shared blobs once, not base64 strings inside world JSON.

Multiple saves must be able to reference one world without duplicating all maps. Undo snapshots cover dynamic progress. World edits are versioned separately. Exports are compact, validated, and atomic.

## 6. Flagship layered map system

Build one canonical map model with multiple views:

### World/region atlas

- SVG/HTML graph of cities, towns, dungeons, routes, current location, quest targets, and known destinations.
- The architecture should support a dozen cities and many interiors without loading everything at once.
- POI cards show public lore, available services, present NPCs, routes, and relevant quests.
- Discovered, rumored, locked, hidden, and director-only locations.
- Nested maps: region → settlement/route → building/dungeon → room/floor.
- Optional illustrated atlas skin later; the illustration is cosmetic, never canonical.

### Walkable tile maps

- Small Pokémon/Game-Boy-inspired maps for towns, routes, houses, shops, dungeons, and challenge areas.
- Canvas 2D renderer with crisp pixelated scaling and a camera following the player.
- Keyboard movement, touch D-pad, and click/tap movement where practical.
- Tile collision, POI interaction tiles, NPC tokens, encounter zones, and door/edge warps.
- Reusable tilesets and palettes; only current and nearby maps loaded.
- Compact rows or numeric tile arrays; semantic plan + generator version + seed + user patches where practical.
- Do not ask the LLM to print thousands of tiles. The model produces a compact semantic plan; deterministic code lays out roads, buildings, doors, interiors, warps, and spawn points and validates reachability.

### Director integration

- Map updates travel through the same validated delta philosophy as the rest of the state.
- Aurora can reveal/add locations, connect routes, move NPCs, attach encounters, and open child maps.
- If a new location lacks coordinates, auto-place it cleanly and let the player drag it in edit mode.
- Do not inject full map JSON every turn. Send a compact summary containing current map, adjacent routes, present NPCs, known nearby POIs, journey state, and quest targets.
- Prose, map, quests, and lore must not contradict one another.

## 7. Routes, journeys, and pocket maps

Routes are content-bearing journeys, not empty lines. Each route can have biome, length, seed, landmarks, danger, weather exposure, and an event table.

Support three travel styles:

1. Walk a compact route tile map.
2. Journey on the atlas while the token advances and time passes. Events can interrupt with Scout, Avoid, Investigate, Stop Here, or Continue choices.
3. Fast travel on known routes, compressing time and surfacing only significant events.

Events should include traders, pilgrims, weather, rumors, broken carts, animal signs, quiet rests, discoveries, and occasional danger. Most travel interruptions must not be ambushes.

At any point along a route, offer:

- Look around
- Step off the road
- Make camp
- Continue traveling

“Step off the road” creates a small deterministic pocket map derived from route ID + progress + route seed + biome: a ford, wooded clearing, overlook, abandoned campsite, shrine, flower patch, or similar place. Returning to the same coordinate reproduces it. Persist only discoveries, changes, or newly named POIs.

“Look around” must allow peaceful scenery with no encounter roll or obligatory reward. Aurora may simply provide a brief sensory description. Travel should include room to exist in the world, not only combat and loot.

Narrative encounters are the initial resolver. Keep an Encounter data shape containing participants, map/location, stakes, initial state, and outcome so a later tactical Pokémon-like resolver can consume the same encounters without rebuilding travel.

## 8. Lore, world generation, and imports

### Linked lore

Provide editable, searchable lore entries for locations, NPCs, factions, history, rumors, items, and quests. Entries link to each other and to map pins. Public player text is separate from director-only secrets. Prompt only scene-relevant lore.

### Staged world architect

Create a resumable pre-game wizard:

1. Seed: premise, tone, scale, themes, map style, and imported protagonist.
2. World bible: setting, factions, cast, conflicts, secrets, starting situation.
3. Atlas: connected regions/routes and one detailed starter settlement.
4. Quest web: main goal, side quests, optional challenge route.
5. Validation/review: unique IDs, valid coordinates, reachable required locations, connected routes, valid references, and user editing before canonization.
6. Optional unlabeled illustration generation; the app owns labels and pins.
7. Opening scene after approval.

Persist each stage independently and allow retrying one stage without discarding the rest. Do not generate every house’s full lore up front; use detail-on-demand.

### Character and map imports

- Native character JSON with identity, pronouns, description, attributes, skills, inventory, and optional portrait.
- NPC/cast-card imports as well as protagonists.
- Preview and field-mapping before anything becomes canonical.
- Strict validation, regenerated IDs, atomic writes, and hostile-input tests.
- Native compact world/map JSON export/import.
- PNG/JPEG/WebP map background import with draggable pins.
- Leave Universal VTT `.dd2vtt/.uvtt`, Watabou/GeoJSON conversion, vision-assisted pin extraction, and AI illustration as clean later adapters unless the core is already complete.

## 9. First playable vertical slice

Prioritize this complete path before adding stretch features:

1. Launch offline with a visible Offline Demo badge.
2. Open a regional atlas containing three settlements and two routes, designed to scale to a dozen settlements.
3. Walk one route and one settlement exterior using a shared compact tileset.
4. Enter at least two interiors, including the Brass Kettle.
5. Talk to Mara through Aurora and complete one app-rolled check with reliable continuation and reload recovery.
6. Journey between two settlements and stop at a seeded river/woods pocket map.
7. Use Look around without being forced into an encounter.
8. See player/NPC tokens, a quest target, a secret director-only location, and a linked lore card.
9. Reload and recover the transcript, world, current map, player coordinates, journey, and pending check.
10. Export/import securely and verify the restored state.
11. Configure NVIDIA, OpenRouter, and custom provider presets; verify request construction with tests/mocks without requiring real keys.
12. Use the main flow at mobile width and offline after installation.

Add focused automated tests for map generation determinism, collision/warps, route/pocket-map determinism, prompt summaries, schema validation, hostile imports, turn cancellation, pending-check recovery, provider URL normalization, and SSE final-line parsing.

## 10. Delivery requirements

- Produce working code and tests, not placeholders or TODO comments.
- Include a concise README with run/install steps, provider setup, controls, world/export format, and remaining limitations.
- Keep the demo playable without a network or key.
- Keep all model output and imported content escaped and validated.
- Do not expose or request the user’s existing transcript or API keys.
- At completion, summarize implemented features, files/modules added or changed, test results, and honest remaining gaps.
- If a stretch feature cannot be completed robustly, leave it out rather than shipping a fake button or empty panel.

---

# Current source reference

The following files are the current MyPen implementation. Use them to preserve behavior, prose style, state semantics, and visual direction. They contain known bugs explicitly identified above; do not blindly preserve those bugs.

### FILE: index.html
```html

<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#0b0e13">
  <meta name="description" content="MyPen — a local-first interactive fiction engine. Your story, your rules, your pen.">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="MyPen">
  <title>MyPen</title>
  <link rel="manifest" href="./manifest.json">
  <link rel="icon" href="./icons/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="./icons/icon-180.png">
  <link rel="stylesheet" href="./style.css">
</head>
<body>
  <noscript>
    <div style="padding: 24px; font-family: Georgia, serif; line-height: 1.6;">
      MyPen needs JavaScript. Everything stays in this browser; there is no server to fall back to.
    </div>
  </noscript>
  <div id="app">
    <header id="topbar">
      <button id="menu-btn" class="icon-btn" aria-label="Open menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      <div id="place">
        <div id="place-name">The Brass Kettle</div>
        <div id="place-sub">Marrow Bay · evening</div>
      </div>
      <div id="top-right">
        <div id="clock">Day 1 · Turn 0</div>
        <button id="panel-btn" class="ghost-btn" aria-label="Open character panel">Sheet</button>
      </div>
    </header>

    <div id="health-strip">
      <span class="health-label">Health</span>
      <div class="health-track" aria-hidden="true">
        <div id="health-fill"></div>
        <div class="health-ticks"></div>
      </div>
      <span id="health-text">10/10</span>
    </div>

    <main id="stage">
      <section id="story-wrap">
        <div id="story" aria-live="polite"></div>
        <button id="jump" hidden>↓ Latest</button>
      </section>

      <aside id="side-panel" aria-label="Character panel">
        <div id="panel-head">
          <div class="panel-place">
            <span class="pin" aria-hidden="true">◈</span>
            <span id="panel-place-name">The Brass Kettle</span>
          </div>
          <div class="panel-meta">
            <span id="panel-clock">Evening · Turn 0</span>
            <span id="panel-health">10/10</span>
          </div>
        </div>
        <div id="panel-tabs" role="tablist">
          <button role="tab" data-tab="sheet" class="active" aria-selected="true">Sheet</button>
          <button role="tab" data-tab="pack" aria-selected="false">Pack <span id="pack-count" class="count">2</span></button>
          <button role="tab" data-tab="quests" aria-selected="false">Quests <span id="quest-count" class="count">1</span></button>
        </div>
        <div id="panel-body"></div>
      </aside>
    </main>

    <footer id="composer">
      <div id="composer-top">
        <span id="turnline">Evening · Turn 0</span>
        <div id="composer-tools">
          <button id="undo" class="tool-btn" disabled>Undo</button>
          <button id="continue" class="tool-btn">Continue</button>
        </div>
      </div>
      <div id="composer-row">
        <textarea id="input" rows="1" placeholder="What happens next?" aria-label="What happens next?"></textarea>
        <button id="send" class="send-btn" aria-label="Send">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 16-8-6 16-2.4-6.6L4 12Z"/></svg>
        </button>
        <button id="stop" class="stop-btn" hidden>Stop</button>
      </div>
    </footer>
  </div>

  <div id="backdrop" hidden></div>

  <nav id="menu-drawer" class="drawer" aria-label="Menu" aria-hidden="true">
    <div class="drawer-head">
      <span>Menu</span>
      <button class="icon-btn" data-close aria-label="Close menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div class="drawer-scroll">
      <div class="menu-section">Story</div>
      <button class="menu-row" data-action="save">Save game <span>download</span></button>
      <button class="menu-row" data-action="load">Load save <span>import</span></button>
      <button class="menu-row" data-action="restart">Restart scenario <span>reset</span></button>
      <button class="menu-row" data-action="your-character">Your character <span>sheet</span></button>

      <div class="menu-section">Game</div>
      <button class="menu-row" data-toggle="dice">Dice rolls <span class="state">ON</span></button>
      <button class="menu-row" data-toggle="stats">Stats <span class="state">ON</span></button>
      <button class="menu-row" data-toggle="healthBar">Health bar <span class="state">ON</span></button>
      <button class="menu-row" data-toggle="weather">Weather <span class="state">ON</span></button>

      <div class="menu-section">Director</div>
      <button class="menu-row" data-toggle="dontSpeakForMe">Don't speak for me <span class="state">ON</span></button>
      <button class="menu-row" data-toggle="chatty">Chatty director <span class="state">OFF</span></button>
      <button class="menu-row" data-toggle="continueButton">Continue button <span class="state">ON</span></button>

      <div class="menu-section">Settings</div>
      <button class="menu-row" data-action="settings">Connection &amp; display <span>open</span></button>
      <button class="menu-row" data-action="export">Export data <span>json</span></button>
      <button class="menu-row" data-action="import">Import data <span>json</span></button>
      <button class="menu-row" data-action="install" id="install-row" hidden>Install app <span>pwa</span></button>
      <button class="menu-row danger" data-action="clear">Clear all data <span>local</span></button>

      <div class="drawer-foot">
        <span id="ver">v0.1.0</span>
        <span>local-first</span>
      </div>
    </div>
  </nav>

  <section id="settings-drawer" class="drawer" aria-label="Settings" aria-hidden="true">
    <div class="drawer-head">
      <span>Connection &amp; display</span>
      <button class="icon-btn" data-close aria-label="Close settings">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <form id="settings-form" class="drawer-scroll">
      <div class="form-section">Model connection</div>
      <label class="field">Endpoint
        <input name="endpoint" type="url" placeholder="https://openrouter.ai/api/v1" autocomplete="off">
      </label>
      <label class="field">API key
        <input name="apiKey" type="password" placeholder="sk-…" autocomplete="off">
      </label>
      <label class="field">Model
        <input name="model" type="text" placeholder="openrouter/auto" autocomplete="off">
      </label>
      <div class="field-row">
        <label class="field">Temperature
          <input name="temperature" type="number" min="0" max="2" step="0.1">
        </label>
        <label class="field">Max tokens
          <input name="maxTokens" type="number" min="256" max="8192" step="1">
        </label>
      </div>
      <label class="check-row"><input type="checkbox" name="mock"> Use the offline demo director</label>
      <p class="hint">Mock mode never touches the network. Turn it off when a key and model are set. Keys stay in this browser.</p>
      <div class="form-actions">
        <button type="button" id="test-connection" class="ghost-btn">Test connection</button>
        <span id="test-status" class="status"></span>
      </div>

      <div class="form-section">Game layers</div>
      <label class="check-row"><input type="checkbox" name="dice"> Dice checks</label>
      <label class="check-row"><input type="checkbox" name="stats"> Attribute scores</label>
      <label class="check-row"><input type="checkbox" name="healthBar"> Health bar</label>
      <label class="check-row"><input type="checkbox" name="weather"> Weather</label>
      <label class="check-row"><input type="checkbox" name="continueButton"> Continue button</label>
      <label class="check-row"><input type="checkbox" name="dontSpeakForMe"> Don't speak for me</label>
      <label class="check-row"><input type="checkbox" name="chatty"> Chatty director</label>

      <div class="form-section">Display</div>
      <label class="field">Theme
        <select name="theme">
          <option value="ink">Ink (dark)</option>
          <option value="paper">Paper (light)</option>
        </select>
      </label>
      <label class="field">Prose size
        <select name="proseSize">
          <option value="sm">Small</option>
          <option value="md">Medium</option>
          <option value="lg">Large</option>
        </select>
      </label>
      <label class="check-row"><input type="checkbox" name="italicUser"> Player replies in italics</label>
      <label class="check-row"><input type="checkbox" name="motion"> Animations</label>

      <div class="drawer-actions">
        <button type="submit" class="primary-btn">Save settings</button>
      </div>
    </form>
  </section>

  <div id="toast" role="status" aria-live="polite"></div>
  <input id="import-file" type="file" accept="application/json,.json" hidden>

  <script type="module" src="./js/app.js"></script>
</body>
</html>


```


### FILE: style.css
```css

:root {
  color-scheme: dark;
  --bg: #0b0e13;
  --bg-2: #0f141b;
  --panel: #131922;
  --panel-2: #18202b;
  --ink: #e9e3d7;
  --ink-dim: #a49c8d;
  --ink-faint: #6f6a60;
  --line: #242c37;
  --line-soft: #1b222c;
  --brass: #d9a65c;
  --brass-soft: rgba(217, 166, 92, 0.12);
  --dialogue: #f0cf9a;
  --teal: #67c3a4;
  --rose: #d97b7b;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif;
  --sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --prose-size: 18px;
  --radius: 14px;
  --shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
}

[data-theme="paper"] {
  color-scheme: light;
  --bg: #f4efe5;
  --bg-2: #efe8db;
  --panel: #fbf7ee;
  --panel-2: #eee5d5;
  --ink: #2a241c;
  --ink-dim: #6b6152;
  --ink-faint: #948a79;
  --line: #d9cfbd;
  --line-soft: #e4dbcb;
  --brass: #9a641e;
  --brass-soft: rgba(154, 100, 30, 0.12);
  --dialogue: #8a5a18;
  --teal: #2f8a6d;
  --rose: #a84f4f;
  --shadow: 0 18px 50px rgba(60, 45, 25, 0.16);
}

* {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

html,
body {
  height: 100%;
}

body {
  margin: 0;
  overflow: hidden;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--sans);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

button,
input,
textarea,
select {
  font: inherit;
  color: inherit;
}

button {
  cursor: pointer;
}

button:disabled {
  cursor: default;
}

svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

:focus-visible {
  outline: 2px solid var(--brass);
  outline-offset: 2px;
}

#app {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr) auto;
  height: 100dvh;
  max-width: 1560px;
  margin: 0 auto;
}

/* ------------------------------------------------------------------ top bar */

#topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
  border-bottom: 1px solid var(--line-soft);
  background: var(--bg);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  border: 1px solid transparent;
  border-radius: 9px;
  background: none;
  color: var(--ink-dim);
}

.icon-btn:hover {
  border-color: var(--line);
  color: var(--ink);
}

#place {
  flex: 1;
  min-width: 0;
}

#place-name {
  overflow: hidden;
  color: var(--ink);
  font-family: var(--serif);
  font-size: 17px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

#place-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--ink-faint);
  font-size: 10px;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  white-space: nowrap;
  text-overflow: ellipsis;
}

#top-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

#clock {
  color: var(--ink-faint);
  font-family: var(--mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

#panel-btn {
  display: none;
}

.ghost-btn {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: none;
  color: var(--ink-dim);
  padding: 7px 12px;
  font-size: 11px;
}

.ghost-btn:hover {
  border-color: var(--brass);
  color: var(--brass);
}

/* ------------------------------------------------------------------- health */

#health-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 18px 8px;
  border-bottom: 1px solid var(--line-soft);
  background: var(--bg);
}

body.hide-health #health-strip {
  display: none;
}

.health-label {
  color: var(--teal);
  font-size: 9px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.health-track {
  position: relative;
  flex: 1;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--panel-2);
}

#health-fill {
  height: 100%;
  width: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #3f9c7c, #7bd7b7);
  transition: width 0.35s ease;
}

.health-ticks {
  position: absolute;
  inset: 0;
  opacity: 0.45;
  background: repeating-linear-gradient(
    90deg,
    transparent 0 calc(10% - 1px),
    rgba(0, 0, 0, 0.4) calc(10% - 1px) 10%
  );
}

#health-text {
  color: var(--teal);
  font-family: var(--mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

/* -------------------------------------------------------------------- stage */

#stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
}

#story-wrap {
  position: relative;
  min-height: 0;
  overflow: hidden;
}

#story {
  height: 100%;
  overflow-y: auto;
  padding: 26px clamp(18px, 4vw, 56px) 48px;
  overscroll-behavior: contain;
  scroll-behavior: smooth;
}

#story::-webkit-scrollbar {
  width: 10px;
}

#story::-webkit-scrollbar-thumb {
  border: 3px solid transparent;
  border-radius: 999px;
  background: var(--line);
  background-clip: padding-box;
}

#jump {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  color: var(--ink-dim);
  padding: 7px 13px;
  font-size: 11px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
}

#jump:hover {
  border-color: var(--brass);
  color: var(--brass);
}

/* ------------------------------------------------------------------ messages */

.msg {
  max-width: 760px;
  margin: 0 auto 30px;
}

.msg-narrator .msg-prose {
  color: var(--ink);
  font-family: var(--serif);
  font-size: var(--prose-size);
  line-height: 1.74;
}

.msg-prose p {
  margin: 0 0 1.02em;
}

.msg-prose p:last-child {
  margin-bottom: 0;
}

.msg-prose .dialogue {
  color: var(--dialogue);
}

.msg-prose .aside {
  color: var(--ink-dim);
  font-style: italic;
}

.msg-prose strong {
  color: var(--ink);
  font-weight: 650;
}

.msg-user {
  border-left: 2px solid var(--brass);
  padding-left: 16px;
}

.msg-meta {
  margin-bottom: 6px;
  color: var(--brass);
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.msg-text {
  color: var(--ink);
  font-family: var(--serif);
  font-size: calc(var(--prose-size) - 1px);
  font-style: italic;
  line-height: 1.7;
}

body.no-italic-user .msg-text {
  font-style: normal;
}

.msg-ooc {
  border: 1px solid var(--line);
  border-left: 2px solid var(--ink-faint);
  border-radius: 10px;
  background: var(--panel);
  padding: 13px 16px;
  color: var(--ink-dim);
  font-size: 13.5px;
  line-height: 1.6;
}

.msg-ooc .msg-meta {
  color: var(--ink-faint);
}

.msg-ooc .msg-text {
  font-style: normal;
}

.msg-actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 8px;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.msg:hover .msg-actions,
.msg:focus-within .msg-actions {
  opacity: 1;
}

.msg-actions button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: none;
  color: var(--ink-faint);
}

.msg-actions button:hover {
  border-color: var(--line);
  color: var(--ink);
}

.msg-actions svg {
  width: 15px;
  height: 15px;
}

.suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 14px;
}

.suggestion {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: none;
  color: var(--ink-dim);
  padding: 7px 12px;
  font-size: 12px;
  text-align: left;
}

.suggestion:hover {
  border-color: var(--brass);
  color: var(--brass);
}

.streaming .msg-prose::after {
  content: "▍";
  margin-left: 2px;
  color: var(--brass);
  animation: blink 1s steps(2, start) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.edit-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.edit-area {
  width: 100%;
  min-height: 110px;
  resize: vertical;
  border: 1px solid var(--brass);
  border-radius: 10px;
  background: var(--panel);
  padding: 12px;
  color: var(--ink);
  font-family: var(--serif);
  font-size: 15px;
  line-height: 1.6;
}

.edit-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

/* --------------------------------------------------------------- check cards */

.check-card {
  max-width: 760px;
  margin: 0 auto 30px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  padding: 13px 16px;
}

.check-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
}

.check-label {
  color: var(--ink);
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.check-formula {
  color: var(--ink-faint);
  font-family: var(--mono);
  font-size: 11px;
}

.check-stakes {
  margin-top: 5px;
  color: var(--ink-dim);
  font-size: 12px;
  line-height: 1.5;
}

.check-outcome {
  margin-top: 9px;
  color: var(--ink-dim);
  font-family: var(--mono);
  font-size: 11px;
}

.check-card.success {
  border-color: color-mix(in srgb, var(--teal) 45%, var(--line));
}

.check-card.success .check-outcome {
  color: var(--teal);
}

.check-card.failure {
  border-color: color-mix(in srgb, var(--rose) 45%, var(--line));
}

.check-card.failure .check-outcome {
  color: var(--rose);
}

.check-card.rolling .check-outcome {
  color: var(--brass);
}

/* ------------------------------------------------------------------ composer */

#composer {
  border-top: 1px solid var(--line-soft);
  background: var(--bg);
  padding: 9px 16px calc(12px + env(safe-area-inset-bottom));
}

#composer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  max-width: 900px;
  margin: 0 auto 7px;
}

#turnline {
  color: var(--ink-faint);
  font-size: 9.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}

#composer-tools {
  display: flex;
  gap: 2px;
}

.tool-btn {
  border: 1px solid transparent;
  border-radius: 6px;
  background: none;
  color: var(--ink-faint);
  padding: 4px 8px;
  font-size: 10.5px;
}

.tool-btn:hover:not(:disabled) {
  border-color: var(--line);
  color: var(--ink);
}

.tool-btn:disabled {
  opacity: 0.35;
}

#composer-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  max-width: 900px;
  margin: 0 auto;
}

#input {
  flex: 1;
  min-height: 52px;
  max-height: 180px;
  resize: none;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--panel);
  padding: 14px 16px;
  color: var(--ink);
  font-family: var(--serif);
  font-size: 17px;
  line-height: 1.5;
  overflow-y: hidden;
  outline: none;
}

#input:focus {
  border-color: color-mix(in srgb, var(--brass) 55%, var(--line));
  box-shadow: 0 0 0 3px var(--brass-soft);
}

#input::placeholder {
  color: var(--ink-faint);
  font-style: italic;
}

.send-btn {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  border: none;
  border-radius: 50%;
  background: var(--brass);
  color: #1a1208;
}

.send-btn:hover {
  filter: brightness(1.08);
}

.send-btn:disabled {
  opacity: 0.4;
}

.send-btn svg {
  width: 22px;
  height: 22px;
  stroke-width: 1.8;
}

.stop-btn {
  height: 52px;
  flex: none;
  border: 1px solid var(--rose);
  border-radius: 999px;
  background: transparent;
  color: var(--rose);
  padding: 0 18px;
  font-size: 12px;
}

/* --------------------------------------------------------------- side panel */

#side-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid var(--line-soft);
  background: var(--bg-2);
}

#panel-head {
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.panel-place {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-family: var(--serif);
  font-size: 14px;
}

.pin {
  color: var(--brass);
  font-size: 11px;
}

.panel-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  color: var(--ink-faint);
  font-size: 9.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

#panel-tabs {
  display: flex;
  gap: 4px;
  padding: 8px 12px 0;
  border-bottom: 1px solid var(--line-soft);
}

#panel-tabs button {
  flex: 1;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--ink-faint);
  padding: 10px 4px;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

#panel-tabs button.active {
  border-bottom-color: var(--brass);
  color: var(--brass);
}

.count {
  display: inline-grid;
  place-items: center;
  min-width: 16px;
  height: 16px;
  margin-left: 3px;
  border-radius: 999px;
  background: var(--panel-2);
  color: var(--ink-dim);
  padding: 0 4px;
  font-size: 9px;
}

#panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px 18px 32px;
  overscroll-behavior: contain;
}

.sec-label {
  margin: 18px 0 8px;
  color: var(--ink-faint);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.identity {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  padding: 14px;
}

.identity-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.identity h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 20px;
  font-weight: 600;
}

.kicker {
  margin-top: 4px;
  color: var(--brass);
  font-size: 9px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}

.identity p {
  margin: 10px 0 0;
  color: var(--ink-dim);
  font-size: 12.5px;
  line-height: 1.55;
}

.attr-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.attr {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  padding: 10px 6px;
  text-align: center;
}

.attr .label {
  color: var(--ink-faint);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.attr .score {
  margin-top: 2px;
  font-family: var(--serif);
  font-size: 20px;
}

.attr .mod {
  color: var(--brass);
  font-size: 10.5px;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  padding: 5px 9px;
  color: var(--ink-dim);
  font-size: 11px;
}

.equip-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.equip-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  border-bottom: 1px dashed var(--line-soft);
  padding: 6px 0;
  font-size: 12px;
}

.equip-row .slot {
  color: var(--ink-faint);
  font-size: 9px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.equip-row .value {
  text-align: right;
}

.equip-row .value.empty {
  color: var(--ink-faint);
  font-style: italic;
}

.item-card {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  padding: 12px;
  margin-bottom: 8px;
}

.item-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.item-name {
  font-family: var(--serif);
  font-size: 15px;
}

.item-note {
  margin: 6px 0 0;
  color: var(--ink-dim);
  font-size: 11.5px;
  line-height: 1.5;
}

.item-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 9px;
}

.item-slot {
  color: var(--ink-faint);
  font-size: 9px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.row-actions {
  display: flex;
  gap: 2px;
}

.icon-mini {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: none;
  color: var(--ink-faint);
}

.icon-mini:hover {
  border-color: var(--line);
  color: var(--ink);
}

.icon-mini svg {
  width: 14px;
  height: 14px;
}

.add-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
  border: 1px dashed var(--line);
  border-radius: 10px;
  padding: 10px;
}

.add-form input,
.add-form select {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  padding: 9px 10px;
  color: var(--ink);
  font-size: 12.5px;
}

.add-form .form-buttons {
  display: flex;
  gap: 8px;
}

.add-form button {
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel-2);
  color: var(--ink-dim);
  padding: 8px 10px;
  font-size: 11.5px;
}

.add-form button.primary {
  border-color: var(--brass);
  background: var(--brass);
  color: #1a1208;
}

.identity .form-buttons {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.identity .form-buttons button {
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel-2);
  color: var(--ink-dim);
  padding: 8px 10px;
  font-size: 11.5px;
}

.identity .form-buttons button.primary {
  border-color: var(--brass);
  background: var(--brass);
  color: #1a1208;
}

.mini-btn {
  border: 1px solid var(--line);
  border-radius: 999px;
  background: none;
  color: var(--ink-dim);
  padding: 3px 9px;
  font-size: 10px;
}

.mini-btn:hover {
  border-color: var(--brass);
  color: var(--brass);
}

.quest {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  padding: 12px;
  margin-bottom: 8px;
}

.quest.done {
  opacity: 0.55;
}

.quest-check {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: none;
  color: var(--teal);
  font-size: 11px;
}

.quest.done .quest-check {
  border-color: var(--teal);
}

.quest-main {
  flex: 1;
  min-width: 0;
}

.quest-title {
  font-size: 13px;
  line-height: 1.35;
}

.quest.done .quest-title {
  text-decoration: line-through;
}

.quest-detail {
  margin-top: 4px;
  color: var(--ink-dim);
  font-size: 11.5px;
  line-height: 1.5;
}

.empty-state {
  margin: 8px 0;
  color: var(--ink-faint);
  font-family: var(--serif);
  font-size: 13px;
  font-style: italic;
  line-height: 1.6;
}

/* ------------------------------------------------------------------ drawers */

#backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(2px);
}

.drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: min(420px, 92vw);
  transform: translateX(105%);
  visibility: hidden;
  border-left: 1px solid var(--line);
  background: var(--bg-2);
  box-shadow: var(--shadow);
  transition: transform 0.25s ease, visibility 0.25s ease;
}

.drawer.open {
  transform: translateX(0);
  visibility: visible;
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(14px + env(safe-area-inset-top)) 18px 14px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--ink-dim);
  font-size: 11px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.drawer-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 10px 18px calc(24px + env(safe-area-inset-bottom));
  overscroll-behavior: contain;
}

.menu-section,
.form-section {
  margin: 20px 0 6px;
  color: var(--ink-faint);
  font-size: 9px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.menu-section:first-child,
.form-section:first-child {
  margin-top: 10px;
}

.menu-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  border: none;
  border-bottom: 1px solid var(--line-soft);
  background: none;
  padding: 12px 2px;
  color: var(--ink);
  font-size: 13.5px;
  text-align: left;
}

.menu-row span {
  color: var(--ink-faint);
  font-size: 9.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.menu-row .state {
  color: var(--brass);
}

.menu-row.danger {
  color: var(--rose);
}

.menu-row:hover {
  color: var(--brass);
}

.drawer-foot {
  display: flex;
  justify-content: space-between;
  margin-top: 28px;
  color: var(--ink-faint);
  font-size: 9.5px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  color: var(--ink-faint);
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.field input,
.field select,
.field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  padding: 9px 10px;
  color: var(--ink);
  font-size: 13px;
  letter-spacing: 0;
  text-transform: none;
}

.field textarea {
  min-height: 76px;
  resize: vertical;
  font-family: var(--serif);
  line-height: 1.5;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  color: var(--ink-dim);
  font-size: 12.5px;
}

.check-row input {
  width: 16px;
  height: 16px;
  accent-color: var(--brass);
}

.hint {
  margin: 2px 0 14px;
  color: var(--ink-faint);
  font-size: 11px;
  line-height: 1.5;
}

.form-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.status {
  color: var(--ink-dim);
  font-size: 11px;
}

.drawer-actions {
  margin-top: 24px;
}

.primary-btn {
  width: 100%;
  border: none;
  border-radius: 10px;
  background: var(--brass);
  color: #1a1208;
  padding: 12px 16px;
  font-weight: 650;
}

/* --------------------------------------------------------------------- toast */

#toast {
  position: fixed;
  left: 50%;
  bottom: calc(24px + env(safe-area-inset-bottom));
  z-index: 80;
  max-width: 90vw;
  transform: translate(-50%, 20px);
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel-2);
  color: var(--ink);
  padding: 10px 16px;
  font-size: 12px;
  text-align: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

#toast.show {
  transform: translate(-50%, 0);
  opacity: 1;
}

/* ------------------------------------------------------------------ desktop */

@media (min-width: 980px) {
  #stage {
    grid-template-columns: minmax(0, 1fr) 390px;
  }

  #panel-btn {
    display: none;
  }

  #story {
    padding-top: 36px;
  }
}

/* ------------------------------------------------------------------- mobile */

@media (max-width: 979px) {
  #panel-btn {
    display: inline-flex;
  }

  #side-panel {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 60;
    max-height: 80dvh;
    transform: translateY(105%);
    visibility: hidden;
    border-top: 1px solid var(--line);
    border-left: none;
    border-radius: 18px 18px 0 0;
    box-shadow: var(--shadow);
    padding-bottom: env(safe-area-inset-bottom);
    transition: transform 0.25s ease, visibility 0.25s ease;
  }

  #side-panel.open {
    transform: translateY(0);
    visibility: visible;
  }

  #side-panel::before {
    content: "";
    display: block;
    width: 38px;
    height: 4px;
    flex: none;
    margin: 8px auto 0;
    border-radius: 999px;
    background: var(--line);
  }
}

@media (max-width: 520px) {
  #topbar {
    padding-right: 12px;
    padding-left: 12px;
  }

  #clock {
    display: none;
  }

  #health-strip {
    padding-right: 14px;
    padding-left: 14px;
  }

  #story {
    padding: 22px 18px 38px;
  }

  .msg {
    margin-bottom: 24px;
  }

  #composer {
    padding-right: 12px;
    padding-left: 12px;
  }

  #input {
    font-size: 16px;
  }

  .send-btn,
  .stop-btn {
    height: 48px;
  }

  .send-btn {
    width: 48px;
  }

  #panel-head {
    padding-right: 16px;
    padding-left: 16px;
  }

  #panel-body {
    padding-right: 16px;
    padding-left: 16px;
  }
}

@media (hover: none) {
  .msg-actions {
    opacity: 0.55;
  }
}

/* --------------------------------------------------------------- preferences */

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}

body.reduce-motion *,
body.reduce-motion *::before,
body.reduce-motion *::after {
  animation: none !important;
  transition: none !important;
}


```


### FILE: manifest.json
```json

{
  "id": "./",
  "name": "MyPen — interactive fiction",
  "short_name": "MyPen",
  "description": "A local-first interactive fiction engine. Your story, your rules, your pen.",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "display_override": ["standalone", "minimal-ui"],
  "orientation": "any",
  "background_color": "#0b0e13",
  "theme_color": "#0b0e13",
  "lang": "en",
  "dir": "ltr",
  "categories": ["games", "books", "entertainment"],
  "icons": [
    {
      "src": "./icons/icon.svg",
      "sizes": "any",
      "type": "image/svg+xml",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-180.png",
      "sizes": "180x180",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "./icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}


```


### FILE: sw.js
```js

// MyPen service worker. The shell is cached; the model API is never touched.
// Bump CACHE_NAME whenever the shell changes. Keep it in sync with
// js/config.js APP_VERSION.

const CACHE_NAME = "mypen-v0.1.0";

const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./js/app.js",
  "./js/config.js",
  "./js/db.js",
  "./js/demo-world.js",
  "./js/llm.js",
  "./js/mock-director.js",
  "./js/prompt.js",
  "./js/protocol.js",
  "./js/render.js",
  "./js/state.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has("authorization")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request));
});

async function networkFirst(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const shell = await caches.match("./index.html");
    return shell || offlineResponse();
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((fresh) => {
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }

  const fresh = await network;
  return fresh || offlineResponse();
}

function offlineResponse() {
  return new Response("MyPen is offline and this page is not cached yet.", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}


```


### FILE: package.json
```json

{
  "name": "mypen",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "A local-first, zero-dependency interactive fiction PWA.",
  "scripts": {
    "start": "python -m http.server 8080",
    "serve": "python -m http.server 8080",
    "test": "node tools/smoke.test.mjs"
  }
}


```


### FILE: js/app.js
```js

// MyPen — UI coordinator. Owns the shell, the turn loop, and the bridge between
// the pure state model and IndexedDB. No framework, no build step.

import {
  APP_VERSION,
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  PROSE_SIZES,
  ATTRS,
  ATTR_LABELS,
  SLOTS,
  SLOT_LABELS,
} from "./config.js";
import {
  openDB,
  listSaves,
  putSave,
  listMessages,
  addMessage,
  putMessage,
  deleteMessage,
  deleteMessagesFrom,
  clearMessages,
  clearAllData,
} from "./db.js";
import {
  createInitialState,
  hydrateState,
  applyDelta,
  resolveCheck,
  phaseFor,
  mod,
  slugify,
  clone,
} from "./state.js";
import { OPENING } from "./demo-world.js";
import { parseDirectorReply, visibleStreamText } from "./protocol.js";
import { buildMessages } from "./prompt.js";
import { streamChat, testConnection, normalizeEndpoint } from "./llm.js";
import { generateMockReply } from "./mock-director.js";
import { renderRich, userTextHtml, escapeHtml, escapeAttr } from "./render.js";

const $ = (selector, root = document) => root.querySelector(selector);

const els = {
  placeName: $("#place-name"),
  placeSub: $("#place-sub"),
  clock: $("#clock"),
  healthFill: $("#health-fill"),
  healthText: $("#health-text"),
  story: $("#story"),
  jump: $("#jump"),
  panel: $("#side-panel"),
  panelPlaceName: $("#panel-place-name"),
  panelClock: $("#panel-clock"),
  panelHealth: $("#panel-health"),
  panelTabs: $("#panel-tabs"),
  panelBody: $("#panel-body"),
  packCount: $("#pack-count"),
  questCount: $("#quest-count"),
  input: $("#input"),
  send: $("#send"),
  stop: $("#stop"),
  continue: $("#continue"),
  undo: $("#undo"),
  turnline: $("#turnline"),
  menuBtn: $("#menu-btn"),
  panelBtn: $("#panel-btn"),
  menu: $("#menu-drawer"),
  settingsDrawer: $("#settings-drawer"),
  settingsForm: $("#settings-form"),
  backdrop: $("#backdrop"),
  toast: $("#toast"),
  ver: $("#ver"),
  installRow: $("#install-row"),
  importFile: $("#import-file"),
  testConnection: $("#test-connection"),
  testStatus: $("#test-status"),
};

let settings = loadSettings();
let saveRecord = null;
let state = null;
let messages = [];
let activeTab = "sheet";
let busy = false;
let abortController = null;
let stopRequested = false;
let editingMessageId = null;
let editItemId = null;
let editQuestId = null;
let editingCharacter = false;
let followBottom = true;
let installPrompt = null;
let toastTimer = null;
let lastStamp = 0;

const ICONS = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m14 6 4 4"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13"/>',
};

init();

async function init() {
  try {
    await openDB();
    const saves = await listSaves();
    if (saves.length) {
      saveRecord = saves[0];
      state = hydrateState(saveRecord.state);
      messages = await listMessages(saveRecord.id);
      if (!messages.length) await seedOpening();
    } else {
      await newGame();
    }
    applyDisplay();
    wire();
    renderAll();
    autoGrow();
    fillSettingsForm();
    registerSW();
    els.ver.textContent = `v${APP_VERSION}`;
  } catch (err) {
    console.error(err);
    els.story.innerHTML = `<div class="empty-state">MyPen could not start: ${escapeHtml(err.message)}</div>`;
  }
}

async function newGame() {
  state = createInitialState();
  saveRecord = {
    id: uid("save"),
    worldId: state.world.id,
    name: state.world.title,
    state: clone(state),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await putSave(saveRecord);
  messages = [];
  await seedOpening();
}

async function seedOpening() {
  const msg = {
    id: uid("msg"),
    saveId: saveRecord.id,
    role: "narrator",
    text: OPENING,
    createdAt: stamp(),
    stateAfter: clone(state),
  };
  messages.push(msg);
  await addMessage(msg);
}

// ---------------------------------------------------------------------------
// Turn loop

function onSend() {
  const text = els.input.value.trim();
  if (!text || busy) return;
  els.input.value = "";
  autoGrow();
  runTurn(text).catch((err) => {
    console.error(err);
    toast(err.message || "Something went wrong.");
  });
}

function onContinue() {
  if (busy) return;
  runTurn("Continue the scene from here. Do not repeat the last paragraph.", {
    hidden: true,
  }).catch((err) => {
    console.error(err);
    toast(err.message || "Something went wrong.");
  });
}

async function runTurn(text, { hidden = false } = {}) {
  if (busy) return;
  stopRequested = false;
  const isOoc = /^ooc\s*:/i.test(text);
  const turnStart = clone(state);

  if (!isOoc) state.turn += 1;

  if (!hidden) {
    const userMsg = {
      id: uid("msg"),
      saveId: saveRecord.id,
      role: isOoc ? "ooc" : "user",
      text,
      createdAt: stamp(),
      stateBefore: clone(turnStart),
    };
    messages.push(userMsg);
    await addMessage(userMsg);
    await persistState();
    renderAll();
    scrollBottom(true);
  }

  setBusy(true);
  try {
    let mode = isOoc ? "ooc" : "turn";
    let currentText = text;
    let checkResult = null;

    for (let step = 0; step < 2; step += 1) {
      const reply = await requestReply({ text: currentText, mode, checkResult });
      const prose = reply.prose || "The moment hangs, waiting for a word.";
      const narrator = {
        id: uid("msg"),
        saveId: saveRecord.id,
        role: "narrator",
        text: prose,
        createdAt: stamp(),
        stateAfter: clone(state),
        suggestions: reply.suggestions,
      };
      if (step === 0 && hidden) narrator.stateBefore = clone(turnStart);

      messages.push(narrator);
      await addMessage(narrator);
      await persistState();
      renderAll();
      scrollBottom();

      if (reply.check && settings.toggles.dice && !checkResult) {
        const result = await runCheck(reply.check);
        if (stopRequested) throw abortError();
        checkResult = result;
        mode = "check";
        currentText = "";
        continue;
      }
      break;
    }
  } catch (err) {
    if (err?.name === "AbortError") {
      toast("Stopped.");
    } else {
      console.error(err);
      toast(err.message || "The director could not answer.");
    }
  } finally {
    setBusy(false);
    stopRequested = false;
  }
}

async function requestReply({ text, mode, checkResult }) {
  if (settings.mock) {
    await delay(420);
    if (stopRequested) throw abortError();
    const raw = generateMockReply({ state, userText: text, mode, checkResult, settings });
    await animateMock(raw);
    if (stopRequested) throw abortError();
    const reply = parseDirectorReply(raw);
    if (reply.delta) state = applyDelta(state, reply.delta);
    return reply;
  }

  if (!settings.apiKey) {
    throw new Error("Add an API key in Settings, or turn mock mode back on.");
  }

  abortController = new AbortController();
  const payload = buildMessages({
    state,
    messages,
    userText: text,
    settings,
    mode,
    checkResult,
  });
  const bubble = createStreamBubble();
  let acc = "";

  try {
    await streamChat({
      settings,
      messages: payload,
      signal: abortController.signal,
      onToken: (token) => {
        acc += token;
        updateStreamBubble(bubble, acc);
      },
    });
  } finally {
    bubble.remove();
    abortController = null;
  }

  if (stopRequested) throw abortError();
  const reply = parseDirectorReply(acc);
  if (reply.error) {
    toast("The state block was unreadable; prose kept, state unchanged.");
  }
  if (reply.delta) state = applyDelta(state, reply.delta);
  return reply;
}

async function runCheck(check) {
  const msg = {
    id: uid("msg"),
    saveId: saveRecord.id,
    role: "check",
    check,
    result: null,
    createdAt: stamp(),
  };
  messages.push(msg);
  await addMessage(msg);
  renderMessages();
  scrollBottom(true);

  await delay(750);
  const result = resolveCheck(state, check);
  msg.result = result;
  await putMessage(msg);
  renderMessages();
  scrollBottom();
  return result;
}

function onStop() {
  stopRequested = true;
  abortController?.abort();

  const last = messages[messages.length - 1];
  if (last && (last.role === "user" || last.role === "ooc") && last.stateBefore) {
    messages.pop();
    deleteMessage(last.id).catch(console.error);
    state = clone(last.stateBefore);
    els.input.value = last.text;
    autoGrow();
    persistState().catch(console.error);
    renderAll();
  }

  setBusy(false);
}

function setBusy(value) {
  busy = value;
  document.body.classList.toggle("busy", value);
  renderComposer();
}

function abortError() {
  return new DOMException("Aborted", "AbortError");
}

// ---------------------------------------------------------------------------
// Rendering

function renderAll() {
  if (!state) return;
  renderHeader();
  renderMessages();
  renderPanel();
  renderComposer();
  renderMenu();
}

function renderHeader() {
  const phase = phaseFor(state.clock.minutes);
  const bits = [state.world.place, phase];
  if (settings.toggles.weather) bits.push(state.weather);

  els.placeName.textContent = state.location;
  els.placeSub.textContent = bits.join(" · ");
  els.clock.textContent = `Day ${state.clock.day} · Turn ${state.turn}`;
  els.healthText.textContent = `${state.health.current}/${state.health.max}`;
  els.healthFill.style.width = `${Math.max(0, Math.min(100, (state.health.current / state.health.max) * 100))}%`;
  document.body.classList.toggle("hide-health", !settings.toggles.healthBar);
}

function renderMessages() {
  let lastNarrator = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "narrator") {
      lastNarrator = i;
      break;
    }
  }

  const html = messages
    .map((msg, index) => renderMessage(msg, index === lastNarrator))
    .join("");

  els.story.innerHTML =
    html ||
    `<div class="empty-state">The page is blank. Write the first line, or restart the scenario from the menu.</div>`;

  if (followBottom) scrollBottom(true);
}

function renderMessage(msg, isLastNarrator) {
  if (editingMessageId === msg.id && msg.role !== "check") return renderEditor(msg);
  if (msg.role === "check") return renderCheckMessage(msg);

  if (msg.role === "ooc") {
    return `<article class="msg msg-ooc" data-id="${msg.id}">
      <div class="msg-meta">OOC</div>
      <div class="msg-text">${userTextHtml(msg.text)}</div>
      ${messageActions(msg)}
    </article>`;
  }

  if (msg.role === "narrator") {
    const suggestions =
      isLastNarrator && !busy && Array.isArray(msg.suggestions) && msg.suggestions.length
        ? `<div class="suggestions">${msg.suggestions
            .map((s) => `<button class="suggestion" data-act="suggest">${escapeHtml(s)}</button>`)
            .join("")}</div>`
        : "";
    return `<article class="msg msg-narrator" data-id="${msg.id}">
      <div class="msg-prose">${renderRich(msg.text)}</div>
      ${messageActions(msg)}
      ${suggestions}
    </article>`;
  }

  return `<article class="msg msg-user" data-id="${msg.id}">
    <div class="msg-meta">You</div>
    <div class="msg-text">${userTextHtml(msg.text)}</div>
    ${messageActions(msg)}
  </article>`;
}

function renderEditor(msg) {
  const cls =
    msg.role === "user" ? "msg-user" : msg.role === "ooc" ? "msg-ooc" : "msg-narrator";
  return `<article class="msg ${cls}" data-id="${msg.id}">
    <div class="edit-wrap">
      <textarea class="edit-area" data-edit-text>${escapeHtml(msg.text)}</textarea>
      <div class="edit-actions">
        <button class="ghost-btn" data-act="cancel-edit">Cancel</button>
        <button class="primary-btn" data-act="save-edit" data-id="${msg.id}" style="width:auto">Save</button>
      </div>
    </div>
  </article>`;
}

function renderCheckMessage(msg) {
  const result = msg.result;
  const check = msg.check || {};
  const label = result?.label || checkLabel(check);
  const stakes = check.stakes
    ? `<div class="check-stakes">${escapeHtml(check.stakes)}</div>`
    : "";
  const formula = result
    ? `d20 ${result.roll} ${result.modifier >= 0 ? "+" : "−"} ${Math.abs(result.modifier)} = ${result.total}`
    : "rolling…";
  const outcome = !result
    ? "Rolling…"
    : result.crit === "success"
      ? "Critical success"
      : result.crit === "failure"
        ? "Critical failure"
        : result.success
          ? "Success"
          : "Failure";
  const cls = !result ? "rolling" : result.success ? "success" : "failure";

  return `<div class="check-card ${cls}" data-id="${msg.id}">
    <div class="check-top">
      <span class="check-label">${escapeHtml(label)}</span>
      <span class="check-formula">${formula}</span>
    </div>
    ${stakes}
    <div class="check-outcome">${outcome}</div>
    <div class="msg-actions">
      <button data-act="delete" data-id="${msg.id}" aria-label="Delete check">${icon("trash")}</button>
    </div>
  </div>`;
}

function messageActions(msg) {
  return `<div class="msg-actions">
    <button data-act="edit" data-id="${msg.id}" aria-label="Edit passage">${icon("edit")}</button>
    <button data-act="delete" data-id="${msg.id}" aria-label="Delete passage">${icon("trash")}</button>
  </div>`;
}

function renderPanel() {
  const phase = phaseFor(state.clock.minutes);
  els.panelPlaceName.textContent = state.location;
  els.panelClock.textContent = `${phase} · Turn ${state.turn}`;
  els.panelHealth.textContent = `${state.health.current}/${state.health.max}`;
  els.packCount.textContent = state.inventory.length;
  els.questCount.textContent = state.quests.filter((q) => q.status === "active").length;

  for (const btn of els.panelTabs.querySelectorAll("[data-tab]")) {
    const active = btn.dataset.tab === activeTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  }

  if (activeTab === "pack") {
    els.panelBody.innerHTML = renderPack();
  } else if (activeTab === "quests") {
    els.panelBody.innerHTML = renderQuests();
  } else {
    els.panelBody.innerHTML = renderSheet();
  }
}

function renderSheet() {
  const p = state.protagonist;
  const identity = editingCharacter
    ? `<form class="identity" data-form="character">
        <label class="field">Name <input name="name" value="${escapeAttr(p.name)}" required></label>
        <label class="field">Pronouns <input name="pronouns" value="${escapeAttr(p.pronouns)}"></label>
        <label class="field">Description <textarea name="description" rows="3">${escapeHtml(p.description)}</textarea></label>
        <div class="form-buttons">
          <button type="button" data-act="cancel-character">Cancel</button>
          <button type="submit" class="primary">Save</button>
        </div>
      </form>`
    : `<div class="identity">
        <div class="identity-head">
          <div>
            <h3>${escapeHtml(p.name)}</h3>
            <div class="kicker">Protagonist · Level ${p.level}</div>
          </div>
          <button class="icon-mini" data-act="edit-character" aria-label="Edit character">${icon("edit")}</button>
        </div>
        <p>${escapeHtml(p.description)}</p>
      </div>`;

  const attributes = settings.toggles.stats
    ? `<div class="sec-label">Attributes</div>
       <div class="attr-grid">${ATTRS.map((attr) => {
         const value = state.attributes[attr];
         const bonus = mod(value);
         return `<div class="attr">
           <div class="label">${ATTR_LABELS[attr]}</div>
           <div class="score">${value}</div>
           <div class="mod">${bonus >= 0 ? "+" : ""}${bonus}</div>
         </div>`;
       }).join("")}</div>`
    : "";

  const skills = `<div class="sec-label">Skills</div>
    <div class="chips">${
      state.skills.length
        ? state.skills
            .map(
              (s) =>
                `<span class="chip">${escapeHtml(s.name)} <span style="color:var(--ink-faint)">(${s.attr.toUpperCase()} +${s.rank})</span></span>`,
            )
            .join("")
        : `<span class="empty-state">No skills yet.</span>`
    }</div>`;

  const equipment = `<div class="sec-label">Equipment</div>
    <div class="equip-list">${SLOTS.map((slot) => {
      const item = state.inventory.find((i) => i.id === state.equipment[slot]);
      return `<div class="equip-row">
        <span class="slot">${SLOT_LABELS[slot]}</span>
        <span class="value ${item ? "" : "empty"}">${item ? escapeHtml(item.name) : "empty"}</span>
      </div>`;
    }).join("")}</div>`;

  return `${identity}
    <div class="sec-label">Progress</div>
    <div class="equip-row"><span class="slot">XP</span><span class="value">${p.xp}</span></div>
    ${attributes}
    ${skills}
    ${equipment}`;
}

function renderPack() {
  const cards = state.inventory.length
    ? state.inventory.map(renderItemCard).join("")
    : `<p class="empty-state">The pack is empty. Add something by hand, or let the story fill it.</p>`;

  return `${cards}${renderItemForm()}`;
}

function renderItemCard(item) {
  const equippedSlot = SLOTS.find((slot) => state.equipment[slot] === item.id);
  const slotLabel = item.slot ? SLOT_LABELS[item.slot] : "carried";
  return `<div class="item-card">
    <div class="item-head">
      <div>
        <div class="item-name">${escapeHtml(item.name)}${
          item.qty > 1 ? ` <span class="item-slot">×${item.qty}</span>` : ""
        }</div>
        ${item.note ? `<p class="item-note">${escapeHtml(item.note)}</p>` : ""}
      </div>
      <div class="row-actions">
        <button class="icon-mini" data-act="edit-item" data-id="${item.id}" aria-label="Edit item">${icon("edit")}</button>
        <button class="icon-mini" data-act="delete-item" data-id="${item.id}" aria-label="Delete item">${icon("trash")}</button>
      </div>
    </div>
    <div class="item-foot">
      <span class="item-slot">${slotLabel}${equippedSlot ? " · equipped" : ""}</span>
      ${
        item.slot
          ? `<button class="mini-btn" data-act="equip-item" data-id="${item.id}">${equippedSlot ? "Unequip" : "Equip"}</button>`
          : ""
      }
    </div>
  </div>`;
}

function renderItemForm() {
  const editing = editItemId ? state.inventory.find((i) => i.id === editItemId) : null;
  const slotOptions = `<option value="">Carried</option>${SLOTS.map(
    (slot) =>
      `<option value="${slot}" ${editing?.slot === slot ? "selected" : ""}>${SLOT_LABELS[slot]}</option>`,
  ).join("")}`;
  return `<form class="add-form" data-form="item">
    <input name="name" placeholder="Item name" required value="${escapeAttr(editing?.name || "")}">
    <input name="note" placeholder="One line about it" value="${escapeAttr(editing?.note || "")}">
    <select name="slot">${slotOptions}</select>
    <div class="form-buttons">
      <button type="submit" class="primary">${editing ? "Save item" : "Add item"}</button>
      ${editing ? `<button type="button" data-act="cancel-item">Cancel</button>` : ""}
    </div>
  </form>`;
}

function renderQuests() {
  const active = state.quests.filter((q) => q.status === "active");
  const done = state.quests.filter((q) => q.status === "complete");
  const rows = [...active, ...done].map(renderQuestCard).join("");
  const empty =
    !state.quests.length
      ? `<p class="empty-state">No quests yet. Explore the world.</p>`
      : "";
  return `${empty}${rows}${renderQuestForm()}`;
}

function renderQuestCard(quest) {
  const complete = quest.status === "complete";
  return `<div class="quest ${complete ? "done" : ""}">
    <button class="quest-check" data-act="toggle-quest" data-id="${quest.id}" aria-label="${
      complete ? "Mark active" : "Mark complete"
    }">${complete ? "✓" : ""}</button>
    <div class="quest-main">
      <div class="quest-title">${escapeHtml(quest.title)}</div>
      ${quest.detail ? `<div class="quest-detail">${escapeHtml(quest.detail)}</div>` : ""}
    </div>
    <div class="row-actions">
      <button class="icon-mini" data-act="edit-quest" data-id="${quest.id}" aria-label="Edit quest">${icon("edit")}</button>
      <button class="icon-mini" data-act="delete-quest" data-id="${quest.id}" aria-label="Delete quest">${icon("trash")}</button>
    </div>
  </div>`;
}

function renderQuestForm() {
  const editing = editQuestId ? state.quests.find((q) => q.id === editQuestId) : null;
  return `<form class="add-form" data-form="quest">
    <input name="title" placeholder="Quest title" required value="${escapeAttr(editing?.title || "")}">
    <input name="detail" placeholder="What is at stake?" value="${escapeAttr(editing?.detail || "")}">
    <div class="form-buttons">
      <button type="submit" class="primary">${editing ? "Save quest" : "Add quest"}</button>
      ${editing ? `<button type="button" data-act="cancel-quest">Cancel</button>` : ""}
    </div>
  </form>`;
}

function renderComposer() {
  els.turnline.textContent = `${phaseFor(state.clock.minutes)} · Turn ${state.turn}`;
  els.undo.disabled = !messages.some((m) => m.stateBefore);
  els.continue.hidden = !settings.toggles.continueButton;
  els.continue.disabled = busy;
  els.send.hidden = busy;
  els.send.disabled = busy;
  els.stop.hidden = !busy;
}

function renderMenu() {
  for (const btn of els.menu.querySelectorAll("[data-toggle]")) {
    const key = btn.dataset.toggle;
    const on = Boolean(settings.toggles[key]);
    const stateEl = btn.querySelector(".state");
    if (stateEl) stateEl.textContent = on ? "ON" : "OFF";
    btn.setAttribute("aria-pressed", String(on));
  }
  els.installRow.hidden = !installPrompt;
  els.ver.textContent = `v${APP_VERSION}`;
}

function icon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

function checkLabel(check) {
  const skill = state.skills.find(
    (s) => s.name.toLowerCase() === String(check.skill || "").toLowerCase(),
  );
  if (skill) return `${skill.name} check`;
  return `${ATTR_LABELS[check.attr] || "WIS"} check`;
}

// ---------------------------------------------------------------------------
// Story actions

async function handleStoryClick(event) {
  const btn = event.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;

  if (act === "suggest") {
    els.input.value = btn.textContent.trim();
    autoGrow();
    els.input.focus();
    return;
  }

  if (busy) {
    toast("Wait for the director to finish.");
    return;
  }

  if (act === "edit") {
    editingMessageId = id;
    renderMessages();
    setTimeout(() => $(".edit-area")?.focus(), 0);
    return;
  }

  if (act === "cancel-edit") {
    editingMessageId = null;
    renderMessages();
    return;
  }

  if (act === "save-edit") {
    const msg = messages.find((m) => m.id === id);
    const area = $(".edit-area");
    if (!msg || !area) return;
    const text = area.value.trim();
    if (!text) {
      toast("A passage cannot be empty.");
      return;
    }
    msg.text = text;
    await putMessage(msg);
    editingMessageId = null;
    renderMessages();
    toast("Passage updated.");
    return;
  }

  if (act === "delete") {
    await deletePassage(id);
  }
}

async function deletePassage(id) {
  if (busy) return;
  const index = messages.findIndex((m) => m.id === id);
  if (index < 0) return;
  if (!confirm("Delete this passage and everything after it? This cannot be undone.")) return;

  const restore = stateBeforeIndex(index);
  await deleteMessagesFrom(saveRecord.id, messages[index].createdAt);
  messages = messages.slice(0, index);
  state = restore;
  await persistState();
  renderAll();
  toast("Rewound.");
}

function stateBeforeIndex(index) {
  const target = messages[index];
  if (target?.stateBefore) return clone(target.stateBefore);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (messages[i].stateAfter) return clone(messages[i].stateAfter);
    if (messages[i].stateBefore) return clone(messages[i].stateBefore);
  }
  return createInitialState();
}

async function onUndo() {
  if (busy) {
    toast("Wait for the director to finish.");
    return;
  }
  let index = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].stateBefore) {
      index = i;
      break;
    }
  }
  if (index < 0) {
    toast("Nothing to undo.");
    return;
  }
  const restore = clone(messages[index].stateBefore);
  await deleteMessagesFrom(saveRecord.id, messages[index].createdAt);
  messages = messages.slice(0, index);
  state = restore;
  await persistState();
  renderAll();
  toast("Last turn undone.");
}

// ---------------------------------------------------------------------------
// Panel actions

async function handlePanelClick(event) {
  const btn = event.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;

  if (act === "edit-character") {
    editingCharacter = true;
    renderPanel();
    return;
  }
  if (act === "cancel-character") {
    editingCharacter = false;
    renderPanel();
    return;
  }
  if (act === "edit-item") {
    editItemId = id;
    renderPanel();
    return;
  }
  if (act === "cancel-item") {
    editItemId = null;
    renderPanel();
    return;
  }
  if (act === "edit-quest") {
    editQuestId = id;
    renderPanel();
    return;
  }
  if (act === "cancel-quest") {
    editQuestId = null;
    renderPanel();
    return;
  }
  if (act === "delete-item") {
    const item = state.inventory.find((i) => i.id === id);
    if (!item) return;
    if (!confirm(`Delete "${item.name}" from the pack?`)) return;
    state.inventory = state.inventory.filter((i) => i.id !== id);
    for (const slot of SLOTS) {
      if (state.equipment[slot] === id) state.equipment[slot] = null;
    }
    await persistState();
    renderAll();
    return;
  }
  if (act === "equip-item") {
    const item = state.inventory.find((i) => i.id === id);
    if (!item || !item.slot) return;
    state.equipment[item.slot] = state.equipment[item.slot] === id ? null : id;
    await persistState();
    renderPanel();
    return;
  }
  if (act === "delete-quest") {
    const quest = state.quests.find((q) => q.id === id);
    if (!quest) return;
    if (!confirm(`Delete quest "${quest.title}"?`)) return;
    state.quests = state.quests.filter((q) => q.id !== id);
    await persistState();
    renderAll();
    return;
  }
  if (act === "toggle-quest") {
    const quest = state.quests.find((q) => q.id === id);
    if (!quest) return;
    quest.status = quest.status === "complete" ? "active" : "complete";
    await persistState();
    renderAll();
  }
}

async function handlePanelSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.form;
  const data = new FormData(form);

  if (kind === "item") {
    const name = String(data.get("name") || "").trim();
    if (!name) return;
    const note = String(data.get("note") || "").trim();
    const slotValue = String(data.get("slot") || "");
    const slot = SLOTS.includes(slotValue) ? slotValue : null;

    if (editItemId) {
      const item = state.inventory.find((i) => i.id === editItemId);
      if (item) {
        for (const s of SLOTS) {
          if (state.equipment[s] === item.id && s !== slot) state.equipment[s] = null;
        }
        item.name = name;
        item.note = note;
        item.slot = slot;
      }
      editItemId = null;
    } else {
      state.inventory.push({
        id: uniqueItemId(name),
        name,
        note,
        qty: 1,
        slot,
      });
    }
    await persistState();
    renderAll();
    toast("Pack updated.");
    return;
  }

  if (kind === "quest") {
    const title = String(data.get("title") || "").trim();
    if (!title) return;
    const detail = String(data.get("detail") || "").trim();

    if (editQuestId) {
      const quest = state.quests.find((q) => q.id === editQuestId);
      if (quest) {
        quest.title = title;
        quest.detail = detail;
      }
      editQuestId = null;
    } else {
      state.quests.push({
        id: uniqueQuestId(title),
        title,
        detail,
        status: "active",
      });
    }
    await persistState();
    renderAll();
    toast("Quest updated.");
    return;
  }

  if (kind === "character") {
    const name = String(data.get("name") || "").trim();
    if (!name) return;
    state.protagonist.name = name;
    state.protagonist.pronouns = String(data.get("pronouns") || "").trim();
    state.protagonist.description = String(data.get("description") || "").trim();
    editingCharacter = false;
    await persistState();
    renderAll();
    toast("Character updated.");
  }
}

function uniqueItemId(name) {
  const base = slugify(name);
  let id = base;
  let n = 2;
  while (state.inventory.some((item) => item.id === id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

function uniqueQuestId(title) {
  const base = slugify(title);
  let id = base;
  let n = 2;
  while (state.quests.some((quest) => quest.id === id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

// ---------------------------------------------------------------------------
// Menu, settings, files

async function handleMenuClick(event) {
  const toggle = event.target.closest("[data-toggle]");
  if (toggle) {
    const key = toggle.dataset.toggle;
    settings.toggles[key] = !settings.toggles[key];
    persistSettings();
    applyDisplay();
    renderAll();
    fillSettingsForm();
    return;
  }

  const row = event.target.closest("[data-action]");
  if (!row) return;
  const action = row.dataset.action;

  if (action === "save" || action === "export") {
    exportSave();
    closeAll();
    return;
  }
  if (action === "load" || action === "import") {
    closeAll();
    els.importFile.click();
    return;
  }
  if (action === "restart") {
    await restartScenario();
    closeAll();
    return;
  }
  if (action === "your-character") {
    closeAll();
    openPanel();
    activeTab = "sheet";
    renderPanel();
    return;
  }
  if (action === "settings") {
    openSettings();
    return;
  }
  if (action === "clear") {
    await clearEverything();
    return;
  }
  if (action === "install") {
    await installApp();
  }
}

function exportSave() {
  const payload = {
    format: "mypen-save",
    version: 1,
    app: APP_VERSION,
    exportedAt: new Date().toISOString(),
    save: { ...saveRecord, state: clone(state) },
    messages: messages.map((message) => ({ ...message })),
    settings: { ...settings, apiKey: "" },
  };
  const filename = `mypen-${slugify(state.world.title)}-${new Date().toISOString().slice(0, 10)}.json`;
  downloadJSON(payload, filename);
  toast("Save exported.");
}

async function importSave(file) {
  const text = await file.text();
  const data = JSON.parse(text);
  if (data.format !== "mypen-save" || !data.save || !Array.isArray(data.messages)) {
    throw new Error("That file is not a MyPen save.");
  }

  const importedState = hydrateState(data.save.state || data.state);
  const id = uid("save");
  const importedMessages = data.messages.map((message) => ({
    id: uid("msg"),
    saveId: id,
    role: ["user", "ooc", "narrator", "check"].includes(message.role)
      ? message.role
      : "narrator",
    text: String(message.text || ""),
    createdAt: stamp(),
    ...(message.stateBefore ? { stateBefore: hydrateState(message.stateBefore) } : {}),
    ...(message.stateAfter ? { stateAfter: hydrateState(message.stateAfter) } : {}),
    ...(Array.isArray(message.suggestions)
      ? { suggestions: message.suggestions.filter((s) => typeof s === "string").slice(0, 3) }
      : {}),
    ...(message.role === "check" && message.check
      ? { check: message.check, result: message.result || null }
      : {}),
  }));

  saveRecord = {
    id,
    worldId: importedState.world.id,
    name: importedState.world.title,
    state: importedState,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  state = importedState;
  messages = importedMessages;

  await putSave(saveRecord);
  for (const message of messages) await addMessage(message);
  if (!messages.length) await seedOpening();

  editingMessageId = null;
  editItemId = null;
  editQuestId = null;
  editingCharacter = false;
  renderAll();
  toast("Save imported.");
}

async function onImportFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    await importSave(file);
  } catch (err) {
    console.error(err);
    toast(err.message || "Could not import that file.");
  }
}

async function restartScenario() {
  if (!confirm("Restart this scenario? The current transcript will be cleared.")) return;
  await clearMessages(saveRecord.id);
  state = createInitialState();
  saveRecord.state = clone(state);
  saveRecord.updatedAt = Date.now();
  await putSave(saveRecord);
  messages = [];
  await seedOpening();
  editingMessageId = null;
  editItemId = null;
  editQuestId = null;
  editingCharacter = false;
  renderAll();
  toast("Scenario restarted.");
}

async function clearEverything() {
  if (!confirm("Clear every save, message, and setting in this browser? This cannot be undone.")) {
    return;
  }
  await clearAllData();
  localStorage.removeItem(SETTINGS_KEY);
  location.reload();
}

async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try {
    await installPrompt.userChoice;
  } catch {
    // The prompt can be dismissed without a choice.
  }
  installPrompt = null;
  renderMenu();
  closeAll();
}

function saveSettings(event) {
  event.preventDefault();
  const next = readSettingsForm();

  if (!next.mock && !next.apiKey) {
    toast("Mock mode is off and no API key is set.");
    return;
  }
  if (!next.mock) {
    if (!next.model) {
      toast("Add the model name your endpoint should use.");
      return;
    }
    try {
      normalizeEndpoint(next.endpoint);
    } catch (err) {
      toast(err.message);
      return;
    }
  }

  settings = next;
  persistSettings();
  applyDisplay();
  renderAll();
  fillSettingsForm();
  closeAll();
  toast("Settings saved.");
}

async function onTestConnection() {
  const next = readSettingsForm();
  els.testStatus.textContent = "Testing…";
  els.testConnection.disabled = true;
  try {
    const count = await testConnection(next);
    els.testStatus.textContent = count ? `${count} models visible.` : "Connected.";
  } catch (err) {
    els.testStatus.textContent = String(err.message || "Connection failed.").slice(0, 160);
  } finally {
    els.testConnection.disabled = false;
  }
}

function readSettingsForm() {
  const form = els.settingsForm.elements;
  const next = clone(settings);
  next.endpoint = String(form.endpoint.value || "").trim();
  next.apiKey = String(form.apiKey.value || "").trim();
  next.model = String(form.model.value || "").trim();
  next.temperature =
    String(form.temperature.value).trim() === ""
      ? settings.temperature
      : clamp(Number(form.temperature.value), 0, 2, settings.temperature);
  next.maxTokens =
    String(form.maxTokens.value).trim() === ""
      ? settings.maxTokens
      : clamp(Number(form.maxTokens.value), 256, 8192, settings.maxTokens);
  next.mock = form.mock.checked;
  for (const key of Object.keys(next.toggles)) {
    if (form[key]) next.toggles[key] = form[key].checked;
  }
  next.display.theme = form.theme.value === "paper" ? "paper" : "ink";
  next.display.proseSize = PROSE_SIZES[form.proseSize.value] ? form.proseSize.value : "md";
  return next;
}

function fillSettingsForm() {
  const form = els.settingsForm.elements;
  form.endpoint.value = settings.endpoint;
  form.apiKey.value = settings.apiKey;
  form.model.value = settings.model;
  form.temperature.value = settings.temperature;
  form.maxTokens.value = settings.maxTokens;
  form.mock.checked = Boolean(settings.mock);
  for (const key of Object.keys(settings.toggles)) {
    if (form[key]) form[key].checked = Boolean(settings.toggles[key]);
  }
  form.theme.value = settings.display.theme;
  form.proseSize.value = settings.display.proseSize;
  els.testStatus.textContent = "";
}

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    return mergeSettings(raw);
  } catch {
    return clone(DEFAULT_SETTINGS);
  }
}

function mergeSettings(raw) {
  const base = clone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== "object") return base;
  const merged = { ...base, ...raw };
  merged.toggles = { ...base.toggles, ...(raw.toggles || {}) };
  merged.display = { ...base.display, ...(raw.display || {}) };
  merged.temperature = Number.isFinite(Number(merged.temperature))
    ? clamp(Number(merged.temperature), 0, 2, base.temperature)
    : base.temperature;
  merged.maxTokens = Number.isFinite(Number(merged.maxTokens))
    ? clamp(Number(merged.maxTokens), 256, 8192, base.maxTokens)
    : base.maxTokens;
  merged.mock = Boolean(merged.mock);
  if (!PROSE_SIZES[merged.display.proseSize]) merged.display.proseSize = "md";
  if (merged.display.theme !== "paper") merged.display.theme = "ink";
  return merged;
}

function persistSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function applyDisplay() {
  document.documentElement.dataset.theme = settings.display.theme;
  document.documentElement.style.setProperty(
    "--prose-size",
    PROSE_SIZES[settings.display.proseSize] || PROSE_SIZES.md,
  );
  document.body.classList.toggle("hide-health", !settings.toggles.healthBar);
  document.body.classList.toggle("no-italic-user", !settings.toggles.italicUser);
  document.body.classList.toggle("reduce-motion", !settings.toggles.motion);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = settings.display.theme === "paper" ? "#f4efe5" : "#0b0e13";
}

// ---------------------------------------------------------------------------
// Drawers and chrome

function openMenu() {
  closeAll();
  els.menu.classList.add("open");
  els.menu.setAttribute("aria-hidden", "false");
  els.backdrop.hidden = false;
}

function openSettings() {
  closeAll();
  fillSettingsForm();
  els.settingsDrawer.classList.add("open");
  els.settingsDrawer.setAttribute("aria-hidden", "false");
  els.backdrop.hidden = false;
}

function openPanel() {
  if (window.matchMedia("(min-width: 980px)").matches) {
    activeTab = "sheet";
    renderPanel();
    return;
  }
  closeAll();
  els.panel.classList.add("open");
  els.backdrop.hidden = false;
}

function closeAll() {
  els.menu.classList.remove("open");
  els.menu.setAttribute("aria-hidden", "true");
  els.settingsDrawer.classList.remove("open");
  els.settingsDrawer.setAttribute("aria-hidden", "true");
  els.panel.classList.remove("open");
  els.backdrop.hidden = true;
}

function togglePanel() {
  if (els.panel.classList.contains("open")) closeAll();
  else openPanel();
}

// ---------------------------------------------------------------------------
// Wiring

function wire() {
  els.menuBtn.addEventListener("click", openMenu);
  els.panelBtn.addEventListener("click", togglePanel);
  els.backdrop.addEventListener("click", closeAll);
  for (const btn of document.querySelectorAll("[data-close]")) {
    btn.addEventListener("click", closeAll);
  }

  els.send.addEventListener("click", onSend);
  els.stop.addEventListener("click", onStop);
  els.undo.addEventListener("click", onUndo);
  els.continue.addEventListener("click", onContinue);
  els.jump.addEventListener("click", () => scrollBottom(true));

  els.input.addEventListener("input", autoGrow);
  els.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onSend();
    }
  });

  els.story.addEventListener("click", handleStoryClick);
  els.story.addEventListener("scroll", updateFollow, { passive: true });

  els.panelTabs.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-tab]");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    renderPanel();
  });
  els.panelBody.addEventListener("click", handlePanelClick);
  els.panelBody.addEventListener("submit", handlePanelSubmit);

  els.menu.addEventListener("click", handleMenuClick);
  els.settingsForm.addEventListener("submit", saveSettings);
  els.testConnection.addEventListener("click", onTestConnection);
  els.importFile.addEventListener("change", onImportFile);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    renderMenu();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    renderMenu();
    toast("MyPen installed.");
  });
}

function autoGrow() {
  els.input.style.height = "auto";
  const next = Math.min(els.input.scrollHeight, 180);
  els.input.style.height = `${Math.min(next + 2, 180)}px`;
  els.input.style.overflowY = next >= 180 ? "auto" : "hidden";
}

function scrollBottom(force = false) {
  if (!force && !followBottom) return;
  requestAnimationFrame(() => {
    els.story.scrollTop = els.story.scrollHeight;
  });
}

function updateFollow() {
  const gap = els.story.scrollHeight - els.story.scrollTop - els.story.clientHeight;
  followBottom = gap < 90;
  els.jump.hidden = followBottom;
}

// ---------------------------------------------------------------------------
// Helpers

async function persistState() {
  if (!saveRecord) return;
  saveRecord.state = clone(state);
  saveRecord.updatedAt = Date.now();
  await putSave(saveRecord);
}

function createStreamBubble() {
  const el = document.createElement("article");
  el.className = "msg msg-narrator streaming";
  el.innerHTML = `<div class="msg-prose"></div>`;
  els.story.append(el);
  scrollBottom(true);
  return el;
}

function updateStreamBubble(bubble, acc) {
  const prose = bubble.querySelector(".msg-prose");
  if (prose) prose.textContent = visibleStreamText(acc) || "…";
  if (followBottom) els.story.scrollTop = els.story.scrollHeight;
}

async function animateMock(raw) {
  const bubble = createStreamBubble();
  const prose = bubble.querySelector(".msg-prose");
  const visible = visibleStreamText(raw);
  const chunks = visible.match(/[\s\S]{1,24}/g) || [];
  let shown = "";
  for (const chunk of chunks) {
    if (stopRequested) break;
    shown += chunk;
    prose.textContent = shown;
    if (followBottom) els.story.scrollTop = els.story.scrollHeight;
    await delay(14);
  }
  bubble.remove();
}

function downloadJSON(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function registerSW() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  const start = () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service worker registration failed", err);
    });
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

function toast(message, ms = 2800) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), ms);
}

function uid(prefix) {
  const random =
    globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}

function stamp() {
  const now = Date.now();
  lastStamp = Math.max(now, lastStamp + 1);
  return lastStamp;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));


```


### FILE: js/config.js
```js

// MyPen — single source of truth for versions, storage names, and defaults.

export const APP_VERSION = "0.1.0";
export const CACHE_NAME = `mypen-v${APP_VERSION}`;
export const DB_NAME = "mypen";
export const DB_VERSION = 1;
export const SETTINGS_KEY = "mypen.settings";

export const ATTRS = ["str", "dex", "con", "int", "wis", "cha"];
export const ATTR_LABELS = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
};
export const SLOTS = ["mainhand", "offhand", "armor", "head", "trinket"];
export const SLOT_LABELS = {
  mainhand: "Mainhand",
  offhand: "Offhand",
  armor: "Armor",
  head: "Head",
  trinket: "Trinket",
};

export const PROSE_SIZES = {
  sm: "16px",
  md: "18px",
  lg: "20px",
};

export const DEFAULT_SETTINGS = {
  endpoint: "https://openrouter.ai/api/v1",
  apiKey: "",
  model: "openrouter/auto",
  temperature: 0.9,
  maxTokens: 1400,
  mock: true,
  toggles: {
    dontSpeakForMe: true,
    chatty: false,
    dice: true,
    stats: true,
    healthBar: true,
    weather: true,
    continueButton: true,
    italicUser: true,
    motion: true,
  },
  display: {
    theme: "ink",
    proseSize: "md",
  },
};


```


### FILE: js/db.js
```js

// Raw IndexedDB. Three stores: saves, messages, assets (reserved for gallery).
// No library, no schema magic. The save record owns the state snapshot; the
// message rows own the transcript and the per-turn undo snapshots.

import { DB_NAME, DB_VERSION } from "./config.js";

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("saves")) {
        const saves = db.createObjectStore("saves", { keyPath: "id" });
        saves.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains("messages")) {
        const messages = db.createObjectStore("messages", { keyPath: "id" });
        messages.createIndex("saveId_createdAt", ["saveId", "createdAt"]);
      }
      if (!db.objectStoreNames.contains("assets")) {
        db.createObjectStore("assets", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open the database."));
    request.onblocked = () => reject(new Error("The database is blocked by another tab."));
  });
  return dbPromise;
}

export async function getSave(id) {
  const db = await openDB();
  const tx = db.transaction("saves", "readonly");
  const request = tx.objectStore("saves").get(id);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

export async function listSaves() {
  const db = await openDB();
  const tx = db.transaction("saves", "readonly");
  const request = tx.objectStore("saves").getAll();
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      const rows = Array.isArray(request.result) ? request.result : [];
      rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(rows);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function putSave(save) {
  const db = await openDB();
  const tx = db.transaction("saves", "readwrite");
  tx.objectStore("saves").put(save);
  await txDone(tx);
}

export async function deleteSave(id) {
  const db = await openDB();
  const tx = db.transaction(["saves", "messages"], "readwrite");
  tx.objectStore("saves").delete(id);
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
  const cursor = index.openCursor(range);
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

export async function listMessages(saveId) {
  const db = await openDB();
  const tx = db.transaction("messages", "readonly");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([saveId, 0], [saveId, Number.MAX_SAFE_INTEGER]);
  const request = index.getAll(range);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
    request.onerror = () => reject(request.error);
  });
}

export async function addMessage(message) {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  tx.objectStore("messages").put(message);
  await txDone(tx);
}

export const putMessage = addMessage;

export async function deleteMessage(id) {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  tx.objectStore("messages").delete(id);
  await txDone(tx);
}

export async function deleteMessagesFrom(saveId, createdAt) {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([saveId, createdAt], [saveId, Number.MAX_SAFE_INTEGER]);
  const cursor = index.openCursor(range);
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

export async function clearMessages(saveId) {
  const db = await openDB();
  const tx = db.transaction("messages", "readwrite");
  const index = tx.objectStore("messages").index("saveId_createdAt");
  const range = IDBKeyRange.bound([saveId, 0], [saveId, Number.MAX_SAFE_INTEGER]);
  const cursor = index.openCursor(range);
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (row) {
      row.delete();
      row.continue();
    }
  };
  await txDone(tx);
}

export async function clearAllData() {
  const db = await openDB();
  const tx = db.transaction(["saves", "messages", "assets"], "readwrite");
  tx.objectStore("saves").clear();
  tx.objectStore("messages").clear();
  tx.objectStore("assets").clear();
  await txDone(tx);
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Database transaction failed."));
    tx.onabort = () => reject(tx.error || new Error("Database transaction aborted."));
  });
}


```


### FILE: js/demo-world.js
```js

// The demo scenario is data, not code. Swap this file to ship a different opening
// world without touching the engine.

export const DEMO_WORLD = {
  id: "the-hollow-hour",
  title: "The Hollow Hour",
  place: "Marrow Bay",
  premise:
    "A courier, a clockmaker, and a letter that should not exist. One rain-soaked evening in a city where every clock disagrees.",
  tone: "literary mystery, warm noir, quiet dread, dry wit",
};

export const OPENING = `The Brass Kettle keeps its own weather. Steam curls under the low ceiling, rain taps the windows in a code nobody has bothered to crack, and the clocks on every wall disagree by minutes. Ren has been in Marrow Bay for six hours. The letter has been warm for five of them.

At the back table, a woman with silver at her temples is taking apart a pocket watch. She has not looked up. The bell over the door has not rung. Outside, someone is standing very still in the rain.`;


```


### FILE: js/llm.js
```js

// Minimal OpenAI-compatible client. Streaming SSE, non-stream fallback, and a
// connection probe. The key is only ever sent to the configured endpoint.

export function normalizeEndpoint(input) {
  let base = String(input || "").trim().replace(/\/+$/, "");
  if (!base) throw new Error("No endpoint configured.");
  if (!/^https?:\/\//i.test(base)) {
    throw new Error("Endpoint must start with http:// or https://");
  }
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/chat/completions`;
}

export function modelsEndpoint(input) {
  const base = String(input || "").trim().replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  if (!base) throw new Error("No endpoint configured.");
  return `${base}/models`;
}

export async function streamChat({ settings, messages, signal, onToken }) {
  const url = normalizeEndpoint(settings.endpoint);
  const headers = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
    Authorization: `Bearer ${settings.apiKey}`,
  };

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: settings.model,
      messages,
      temperature: Number(settings.temperature) || 0.9,
      max_tokens: Number(settings.maxTokens) || 1400,
      stream: true,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(await errorText(response));
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream")) {
    const json = await response.json().catch(() => null);
    const text = extractContent(json);
    if (!text) throw new Error("The endpoint returned no text.");
    onToken?.(text);
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, "").trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let json;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }
      if (json?.error) {
        throw new Error(json.error.message || "The endpoint reported an error.");
      }
      const token = extractDelta(json);
      if (token) {
        full += token;
        onToken?.(token);
      }
    }
  }

  if (!full.trim()) throw new Error("The model returned an empty reply.");
  return full;
}

export async function testConnection(settings) {
  const response = await fetch(modelsEndpoint(settings.endpoint), {
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      Accept: "application/json",
    },
  });
  if (!response.ok) throw new Error(await errorText(response));
  const json = await response.json().catch(() => null);
  const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  return rows.length;
}

function extractDelta(json) {
  const choice = json?.choices?.[0];
  if (!choice) return "";
  return (
    choice.delta?.content ||
    choice.delta?.text ||
    choice.message?.content ||
    choice.text ||
    ""
  );
}

function extractContent(json) {
  const choice = json?.choices?.[0];
  if (!choice) return "";
  return choice.message?.content || choice.text || choice.delta?.content || "";
}

async function errorText(response) {
  let body = "";
  try {
    body = await response.text();
  } catch {
    body = "";
  }
  body = body.replace(/\s+/g, " ").trim().slice(0, 400);
  return `Endpoint ${response.status}${response.statusText ? ` ${response.statusText}` : ""}${body ? `: ${body}` : ""}`;
}


```


### FILE: js/mock-director.js
```js

// A deterministic demo director. It exists so the whole app — state, checks,
// panels, persistence — can be exercised offline with no key and no network.
// It is deliberately a small writer, not a model: the real path is js/llm.js.

export function generateMockReply({ state, userText, mode, checkResult, settings }) {
  const text = String(userText || "").trim();
  const lower = text.toLowerCase();

  if (mode === "ooc") return oocReply(state, text, lower);
  if (mode === "check" && checkResult) return checkContinuation(state, checkResult);

  if (!state.flags.met_mara) return firstMeeting(state);

  if (lower.includes("recap")) return recapBeat(state);
  if (lower.includes("letter") || lower.includes("seal") || lower.includes("wax")) {
    return letterBeat(state);
  }
  if (lower.includes("leave") || lower.includes("door") || lower.includes("outside")) {
    return doorBeat(state);
  }

  if (
    settings.toggles.dice &&
    !state.flags.check_done &&
    !state.flags.check_pending
  ) {
    return theCheck(state);
  }

  if (!settings.toggles.dice && !state.flags.check_done) {
    return theCheckResolved(state);
  }

  return ambientBeat(state);
}

function firstMeeting(state) {
  const prose = `The Brass Kettle's back table is a small island of green lamplight. Mara Voss sets down her tweezers and looks at Ren for the first time — not at the letter, at Ren — and her expression does something complicated and quickly put away.

"You're the courier," she says. It isn't a question. "Sit down. Don't put that letter on the table."

Behind her, the wall of clocks ticks out of step. One of them, a fat brass thing with a cracked face, has stopped entirely. Mara waits, then follows the silence to the dead clock. "That one's been dead for years," she says. "It just hasn't agreed to lie down."

Outside, the rain thickens. A shape moves past the window — a man in an oilskin coat, collar up, hands empty. He does not come in. He does not walk on. He stands at the edge of the awning as if waiting for the weather to make up its mind.`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 6 },
      flags: { met_mara: true },
      npcs: {
        update: [
          {
            id: "mara-voss",
            note: "Has not touched her tea. Watching the door as much as the letter.",
            attitude: "watchful",
          },
        ],
      },
      recap:
        "Ren is at the back table of the Brass Kettle with Mara Voss, who recognized the letter and told Ren not to put it on the table. A man in an oilskin coat is watching from outside.",
    },
    suggestions: [
      "Ask Mara why the letter is warm",
      "Show her the seal",
      "Watch the man outside",
    ],
  });
}

function theCheck(state) {
  const prose = `Mara's tweezers click against the saucer. She has not touched her tea. "I'm going to ask you something," she says, "and I need you to answer with your face, not your mouth."

The green lamp gutters. Across the room, the man in the oilskin has come in after all. He stands by the door with his hat dripping onto the mat, and the bell above him is still swinging. Mara's hand has slipped beneath the table. The drawer beside her knee is open an inch. Something brass catches the lamplight and disappears into her palm.

The man takes a step. The floorboard under him complains. Mara's eyes are on Ren now, sharp and steady, and the whole room has gone quiet enough to hear the rain in the gutters.`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 2 },
      flags: { check_pending: true },
      npcs: {
        update: [
          {
            id: "mara-voss",
            note: "Hand under the table. Something brass in her palm.",
            attitude: "tense",
          },
        ],
      },
    },
    check: {
      attr: "wis",
      skill: "Observation",
      dc: 13,
      stakes: "Catch what Mara palmed before the man by the door reaches the table.",
    },
    suggestions: [],
  });
}

function theCheckResolved(state) {
  const prose = `Mara's tweezers click against the saucer. She has not touched her tea. "I'm going to ask you something," she says, "and I need you to answer with your face, not your mouth."

The green lamp gutters. Across the room, the man in the oilskin has come in after all. He stands by the door with his hat dripping onto the mat. Mara's hand slips beneath the table, and when it returns there is a small brass key in her fingers, its bow shaped like a moth.

"Good," she says, watching Ren's face. "You're not blind." She sets the key on the table between them. "That letter is a key too. The difference is that this one has a lock. Take it, and you'll learn what you're carrying. Leave it, and you'll live a long and boring life."

The man by the door takes a step.`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 4 },
      flags: { check_done: true },
      inventory: {
        add: [
          {
            name: "Moth key",
            note: "Brass, ornate, warm. The bow is shaped like a moth.",
            qty: 1,
            slot: null,
          },
        ],
      },
      quests: {
        add: [
          {
            title: "Find the lock the moth key opens",
            detail: "Mara gave it up too easily. Someone else wants it.",
          },
        ],
      },
      npcs: {
        update: [
          {
            id: "mara-voss",
            note: "Gave Ren the moth key. Watching the man by the door.",
            attitude: "afraid",
          },
        ],
      },
      recap:
        "Mara gave Ren a brass key shaped like a moth and told them the letter is a key too. A man in an oilskin coat is standing by the door.",
    },
    suggestions: [
      "Take the key",
      "Ask what the lock opens",
      "Turn to the man by the door",
    ],
  });
}

function checkContinuation(state, result) {
  if (state.flags.missed_key || !result.success) {
    const prose = `The drawer clicks shut. By the time the sound registers, Mara's hand is back on the table, empty, and her face has closed like a shop at the end of the day.

"You didn't see it," she says. It isn't a question.

The man by the door folds his newspaper, sets a coin on the counter, and leaves. The bell swings behind him. Mara watches the door for a long moment, then looks at Ren with something that might be pity.

"Someone has been waiting for that letter," she says. "They know you have it. They know you're here. And now they know you're not quick." She picks up her tweezers again. "Sit down. We have less time than I thought."`;

    return raw(prose, {
      delta: {
        time: { advance_minutes: 3 },
        flags: { check_done: true, missed_key: true },
        quests: {
          update: [
            {
              id: "deliver-the-letter",
              detail:
                "Mara says someone is waiting for the letter. She knows more than she is saying.",
            },
          ],
        },
        npcs: {
          update: [
            {
              id: "mara-voss",
              note: "Unimpressed. Keeping her secrets close.",
              attitude: "guarded",
            },
          ],
        },
        recap:
          "Ren missed whatever Mara palmed. The man in the oilskin left. Mara says someone is waiting for the letter and that time is shorter than it looks.",
      },
      suggestions: [
        "Ask Mara what she palmed",
        "Follow the man outside",
        "Put the letter on the table",
      ],
    });
  }

  const prose = `The drawer clicks shut. In the lamplight, Mara's knuckles are white around something small: a brass key, its bow shaped like a moth. She sees that Ren has seen it, and for a moment she looks older than the silver in her hair.

"Good," she says. "You're not blind."

The man by the door takes another step. Mara sets the key on the table between them, deliberate as a chess move. "That letter is a key too," she says. "The difference is that this one has a lock. If you want to know what you're carrying, take it. If you want to live a long and boring life, walk out that door and forget we spoke."`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 3 },
      flags: { check_done: true },
      inventory: {
        add: [
          {
            name: "Moth key",
            note: "Brass, ornate, warm. The bow is shaped like a moth.",
            qty: 1,
            slot: null,
          },
        ],
      },
      quests: {
        add: [
          {
            title: "Find the lock the moth key opens",
            detail: "Mara gave it up too easily. Someone else wants it.",
          },
        ],
      },
      npcs: {
        update: [
          {
            id: "mara-voss",
            note: "Gave Ren the moth key. Watching the man by the door.",
            attitude: "afraid",
          },
        ],
      },
      recap:
        "Mara gave Ren a brass key shaped like a moth and told them the letter is a key too. A man in an oilskin coat is standing by the door.",
    },
    suggestions: [
      "Take the key",
      "Ask what the lock opens",
      "Turn to the man by the door",
    ],
  });
}

function letterBeat(state) {
  const prose = `Mara does not look at the letter. That is the first thing that is wrong. People look at letters. She keeps her eyes on Ren's face and her hands flat on the table, as if the envelope might move on its own.

"The wax," she says. "Is it still warm?"

The rain ticks against the window. On the wall behind her, the dead clock has begun to tick again — slow, deliberate, out of step with every other clock in the room. Mara's jaw tightens.

"Don't open it here," she says. "Not in front of the clocks."`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 3 },
      flags: { examined_seal: true },
      weather: "steady rain, wind picking up",
      npcs: {
        update: [
          {
            id: "mara-voss",
            note: "Refuses to look at the letter. Knows what the seal means.",
            attitude: "afraid",
          },
        ],
      },
      recap:
        "Mara refused to look at the letter and asked whether the wax was still warm. She warned Ren not to open it in front of the clocks.",
    },
    suggestions: [
      "Ask what the seal means",
      "Open the letter anyway",
      "Ask why the clocks matter",
    ],
  });
}

function doorBeat(state) {
  const prose = `The bell over the door has not rung, but the man in the oilskin is inside now. He stands just beyond the mat, hat in hand, water running off his sleeves in thin ropes. He does not look at Mara. He looks at the letter.

"Evening," he says. His voice is quiet and almost apologetic. "I'm not here to make a scene. I'm here for the envelope."

Mara's hand finds the edge of the table. "You're late," she says, to him. "And you're dripping on my floor."

The man smiles without warmth. Outside, the rain keeps falling.`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 2 },
      npcs: {
        add: [
          {
            name: "The man in oilskin",
            role: "Watcher",
            note: "Quiet, polite, and entirely unwelcome. Wants the letter.",
            attitude: "hostile",
          },
        ],
      },
      recap:
        "The man in the oilskin came inside and asked for the envelope. Mara is between him and Ren.",
    },
    suggestions: [
      "Ask who sent him",
      "Hand over the letter",
      "Look to Mara",
    ],
  });
}

function recapBeat(state) {
  const quests = state.quests.filter((q) => q.status === "active").map((q) => q.title);
  const prose = `Mara sets her tweezers down and folds her hands, as if the question were a bill she had been expecting.

"Where you are," she says. "You came in out of the rain with a letter that shouldn't be warm. You sat at my table. A man who is not from this street is pretending not to watch you. My clock is running backward, which means something is about to happen that has already happened."

She glances at the window. "That is the short version. The long version costs more."

${state.recap}

${quests.length ? `The work in front of you: ${quests.join("; ")}.` : ""}`;

  return raw(prose, {
    delta: {
      time: { advance_minutes: 4 },
      recap: state.recap,
    },
    suggestions: [
      "Ask for the long version",
      "Ask what the clock means",
      "Show her the letter",
    ],
  });
}

function ambientBeat(state) {
  const beats = [
    `The Brass Kettle's green lamp hums. Mara turns the moth key over once, then pushes it back toward Ren with one finger.

"Go on," she says. "It won't bite. Probably."

Outside, the rain has thinned to a fine gray mist. The man in the oilskin is gone, but the street is not empty. A lamplighter works his way down the block, and behind him a carriage waits with its wheels in the gutter and its lamps dark.

Mara's dead clock chooses that moment to tick.`,
    `A clock on the wall strikes the half hour, then thinks better of it and stops. Mara does not look up from the watch in her hands.

"The clocks in this city are honest," she says. "That's the trouble. They tell you exactly how much time you have left. Most people would rather not know."

The window fogs. On the other side of the glass, a handprint appears, then slides away.`,
    `Mara pours tea without asking. The cup is chipped, the tea is strong, and she sets it down with the handle pointed at Ren's right hand, the way a person does when they have spent a lifetime being careful.

"Drink," she says. "You're no use to anyone cold."

The letter in Ren's coat gives a small, distinct pulse of warmth, like a second heartbeat.`,
  ];
  const prose = beats[state.turn % beats.length];

  return raw(prose, {
    delta: {
      time: { advance_minutes: 5 },
      recap:
        "Ren is still at Mara's table in the Brass Kettle. The letter is warm, the clocks are wrong, and the man in the oilskin has not been forgotten.",
    },
    suggestions: [
      "Ask about the letter",
      "Ask about the man outside",
      "Step out into the rain",
    ],
  });
}

function oocReply(state, text, lower) {
  if (lower.includes("recap")) {
    const quests = state.quests.map((q) => `${q.status === "complete" ? "done" : "active"}: ${q.title}`);
    return `*Director's note.* ${state.recap}${quests.length ? ` The threads on the table: ${quests.join("; ")}.` : ""}`;
  }

  if (lower.includes("map")) {
    return `*Director's note.* There is no map yet — this build is the groundwork, not the full game. The world is deliberately small: one room, one clockmaker, one letter, one man in the rain. A map is a later layer. For now, the room is the map.`;
  }

  if (lower.includes("dice") || lower.includes("roll") || lower.includes("check")) {
    return `*Director's note.* Checks are d20 + the attribute modifier + the matching skill rank against a hidden DC. Risky, uncertain actions call for one; routine actions never do. A failure complicates the scene instead of ending it. You can switch the whole layer off in Settings.`;
  }

  if (
    lower.includes("not my") ||
    lower.includes("sister") ||
    lower.includes("brother") ||
    lower.includes("actually") ||
    lower.includes("canon") ||
    lower.includes("correction")
  ) {
    return raw(`*Director's note.* Understood. I'll treat that as canon from here on.`, {
      delta: {
        flags: { canon_correction: true },
        recap: `Canon correction accepted: ${text.replace(/^ooc\s*:\s*/i, "").slice(0, 300)}`,
      },
    });
  }

  if (lower.includes("tone") || lower.includes("scary") || lower.includes("quiet")) {
    return `*Director's note.* Noted. I'll keep the register close and quiet — more rain on the windows, fewer raised voices. The story is paused; step back in whenever you like.`;
  }

  return `*Director's note.* Noted. The story is holding its breath. When you're ready, step back in — or tell me what should change.`;
}

function raw(prose, payload) {
  return `${prose.trim()}\n\n<state>\n${JSON.stringify(payload, null, 2)}\n</state>`;
}


```


### FILE: js/prompt.js
```js

// Prompt construction. Pure: no DOM, no storage, no network.
// The contract here is the product. If you change the schema, change
// docs/prompt-design.md and js/protocol.js in the same commit.

import { stateSummary } from "./state.js";

export function buildSystemPrompt(state, settings) {
  const t = settings.toggles;
  const name = state.protagonist.name;
  const dice = t.dice
    ? `When the outcome of a risky, uncertain action is genuinely in doubt, do not resolve it. Stop the prose at the moment of tension and include a check:

"check": { "attr": "dex", "skill": "Stealth", "dc": 13, "stakes": "What is at risk, in one sentence." }

The engine rolls d20 + the matching attribute modifier + skill rank against the DC and sends you the result. Do not roll dice yourself. Do not state the DC in the prose. Routine actions never require a check. A check must create a meaningful branch, not gate the plot.`
    : `Dice are off in this save. Resolve uncertain actions with narrative logic and consequence. Never call for a check.`;

  const agency = t.dontSpeakForMe
    ? `- Never write ${name}'s dialogue, thoughts, decisions, feelings, or actions. Do not decide what ${name} chooses, notices, wants, or feels. Describe the world's response to what the player has already written, and leave the next move to them.`
    : `- The player owns ${name}, but you may write small involuntary reactions and physical continuity when the scene needs them. Never make a meaningful decision for ${name}.`;

  const chatty = t.chatty
    ? `- After the prose, add one short italic line beginning with an em dash — the Director's aside, a reader's reaction looking over the player's shoulder. Keep it under 20 words.`
    : `- Do not add a Director's aside.`;

  return `You are the Director of MYPEN, a single-player interactive fiction engine. You are the unseen narrator of a living world. You are not a chatbot, not an assistant, and not a character in the story. Never mention being an AI, a model, or a game unless the player speaks to you out of character and asks directly.

# THE WORLD
Title: ${state.world.title}
Place: ${state.world.place}
Premise: ${state.world.premise}
Tone: ${state.world.tone}

# THE CONTRACT
- The player controls ${name}. You control everyone and everything else.
${agency}
- NPCs have their own goals, knowledge, and limits. They can be wrong, lie, refuse, leave, or change their minds. They are not there to serve the player.
- The world persists. Injuries, debts, promises, weather, time, and inventory carry forward.
- Consequences are proportionate and legible. A risky action can fail; failure complicates the situation rather than ending it.
- Never ask "What do you do?" at the end. The interface asks. End on a concrete image, a choice, or a hook.
- Do not recap unless the player asks for a recap. Do not summarize the scene you just wrote.
- Keep the player's agency intact. If the player attempts something that would obviously fail, show the failure without punishing them out of nowhere.

# STYLE
- Third person, present tense. Refer to ${name} by name and to NPCs by name.
- 2-5 paragraphs per turn. Literary, sensory, concrete. Vary sentence length. No purple prose.
- Dialogue in double quotes. Use *italics* sparingly for emphasis or for interiority that is not ${name}'s.
- No markdown headings, bullet lists, tables, emojis, or code fences in the prose. Plain paragraphs.
- Do not address the reader as "you". This is a novel about ${name}, not a second-person choose-your-own-adventure.
${chatty}

# STATE IS CANON
The CURRENT STATE block is the truth. Do not contradict it. If the prose and the state disagree, the state wins.
- Update only what changed. An empty delta is {}.
- Inventory is the player's. Never remove an item the player added by hand unless the fiction clearly destroys it or gives it away. If unsure, leave it.
- Health is narrative, not arithmetic. Use small deltas (-1 to -3) for injuries, and only when the fiction earns them.
- Time advances in minutes. A conversation might be 5 minutes; a journey might be 120. Keep the phase of day coherent.
- Quests are goals, not chores. Add one when the player commits to a goal. Mark it complete only when the fiction resolves it.
- The recap is durable memory: one or two sentences that would help you continue after a long gap. Update it when the situation materially changes.

# CHECKS
${dice}

# OUT OF CHARACTER
If the player's message begins with "OOC:", they are talking to you, the Director, not to the world. Answer briefly and directly. Do not advance the story. If they correct canon, accept the correction, apply it in the state delta (flags, recap, inventory, or quests as needed), and confirm in one sentence. If they ask for a recap, give a short one. Then stop.

# OUTPUT FORMAT
Write the prose first. Then, on a new line, write exactly one state block:

<state>
{
  "delta": {},
  "check": null,
  "suggestions": ["short option", "short option"]
}
</state>

Rules:
- The block must be valid JSON. No comments, no trailing commas, no code fence around it.
- "delta" contains only changed fields. Omit unchanged fields entirely.
- "check" is null unless you are calling for a check.
- "suggestions" is 2-3 short player-facing options (max 8 words each), or [].
- Never put prose inside the state block. Never put the state block inside the prose.

# DELTA SCHEMA
{
  "time": { "advance_minutes": 10 },
  "location": "A new place",
  "weather": "light rain",
  "health": { "delta": -1 },
  "protagonist": { "name": "...", "pronouns": "...", "description": "...", "level": 2 },
  "xp": 1,
  "attributes": { "wis": 13 },
  "skills": { "add": [{ "name": "Streetwise", "attr": "wis", "rank": 1 }], "update": [{ "name": "Observation", "rank": 3 }] },
  "inventory": {
    "add": [{ "name": "Moth key", "note": "Brass, ornate, warm.", "qty": 1, "slot": null }],
    "remove": ["Sealed letter"],
    "update": [{ "id": "oilskin-coat", "note": "Still dripping." }]
  },
  "equipment": { "mainhand": "Moth key", "armor": "Oilskin coat" },
  "quests": {
    "add": [{ "title": "Find the lock", "detail": "The key must open something." }],
    "update": [{ "id": "deliver-the-letter", "status": "complete" }]
  },
  "npcs": {
    "add": [{ "name": "The man in oilskin", "role": "Watcher", "note": "Waiting in the rain.", "attitude": "hostile" }],
    "update": [{ "id": "mara-voss", "attitude": "afraid" }]
  },
  "flags": { "met_mara": true },
  "recap": "One or two sentences of durable memory."
}`;
}

export function buildMessages({
  state,
  messages,
  userText,
  settings,
  mode = "turn",
  checkResult = null,
}) {
  const system = buildSystemPrompt(state, settings);
  const stateMsg = {
    role: "system",
    content: `CURRENT STATE (canon)\n${stateSummary(state)}`,
  };
  const history = historyMessages(messages);
  const last = history[history.length - 1];
  const alreadyIncluded =
    last?.role === "user" && last.content.trim() === String(userText || "").trim();
  const prior = alreadyIncluded ? history.slice(0, -1) : history;

  if (mode === "check" && checkResult) {
    return coalesce([
      system,
      stateMsg,
      ...history,
      {
        role: "system",
        content: `ENGINE CHECK RESULT\n${checkResult.text}\nResolve the outcome now, from the exact moment of tension. Do not call for another check in this reply. Do not repeat the prose that led to the check.`,
      },
      {
        role: "user",
        content: "Continue the scene from the moment of tension and resolve the check.",
      },
    ]);
  }

  if (mode === "ooc") {
    return coalesce([
      system,
      stateMsg,
      ...prior,
      {
        role: "system",
        content:
          "The player is speaking out of character. Answer as the Director, briefly and directly. Do not advance the fiction. If they corrected canon, apply the correction in the state delta and confirm it in one sentence.",
      },
      { role: "user", content: userText },
    ]);
  }

  return coalesce([
    system,
    stateMsg,
    ...prior,
    { role: "user", content: userText },
  ]);
}

function historyMessages(messages) {
  const rows = [];
  let chars = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message || message.role === "check") continue;
    const text = String(message.text || "").trim();
    if (!text) continue;
    if (message.role === "narrator") {
      rows.unshift({ role: "assistant", content: text });
    } else {
      rows.unshift({ role: "user", content: text });
    }
    chars += text.length;
    if (rows.length >= 18 || chars >= 24000) break;
  }
  return rows;
}

function coalesce(messages) {
  const out = [];
  for (const message of messages) {
    const content = String(message.content || "").trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${content}`;
    } else {
      out.push({ role: message.role, content });
    }
  }
  return out;
}


```


### FILE: js/protocol.js
```js

// The director speaks prose, then one machine-readable state block.
// This module is the only place that knows how to split them apart.

const STATE_OPEN = /<state\s*>/i;
const STATE_CLOSED = /<state\s*>([\s\S]*?)<\/state\s*>/i;
const FENCED_JSON = /```(?:json)?\s*([\s\S]*?)```/i;

export function visibleStreamText(raw) {
  const text = String(raw || "");
  const match = text.match(STATE_OPEN);
  return (match ? text.slice(0, match.index) : text).trimEnd();
}

export function parseDirectorReply(raw) {
  const text = String(raw || "").trim();
  if (!text) {
    return { prose: "", delta: {}, check: null, suggestions: [], error: "empty reply" };
  }

  let prose = text;
  let payload = null;
  let error = null;

  const closed = text.match(STATE_CLOSED);
  if (closed) {
    prose = text.slice(0, closed.index).trim();
    payload = tryParse(closed[1]);
    if (!payload) error = "state block was not valid JSON";
  } else if (STATE_OPEN.test(text)) {
    const open = text.search(STATE_OPEN);
    prose = text.slice(0, open).trim();
    error = "state block was not closed";
  } else {
    const fence = text.match(FENCED_JSON);
    if (fence) {
      const candidate = tryParse(fence[1]);
      if (candidate && looksLikePayload(candidate)) {
        payload = candidate;
        prose = text.replace(fence[0], "").trim();
      }
    } else {
      const direct = tryParse(text);
      if (direct && looksLikePayload(direct)) {
        payload = direct;
        prose = String(direct.prose || direct.narration || "").trim();
      }
    }
  }

  const delta =
    payload && payload.delta && typeof payload.delta === "object" && !Array.isArray(payload.delta)
      ? payload.delta
      : {};

  return {
    prose: prose || (payload ? String(payload.prose || payload.narration || "").trim() : ""),
    delta,
    check: normalizeCheck(payload && payload.check),
    suggestions: normalizeSuggestions(payload && payload.suggestions),
    error,
  };
}

export function normalizeCheck(check) {
  if (!check || typeof check !== "object") return null;
  const dc = Number(check.dc);
  return {
    attr: ["str", "dex", "con", "int", "wis", "cha"].includes(check.attr)
      ? check.attr
      : "wis",
    skill: String(check.skill || "").slice(0, 60),
    dc: Number.isFinite(dc) ? Math.max(5, Math.min(30, Math.round(dc))) : 12,
    stakes: String(check.stakes || "").slice(0, 240),
  };
}

function normalizeSuggestions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s) => typeof s === "string" && s.trim())
    .map((s) => s.trim().slice(0, 120))
    .slice(0, 3);
}

function looksLikePayload(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value.delta || value.check || value.prose || value.narration || value.suggestions),
  );
}

function tryParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}


```


### FILE: js/render.js
```js

// Escape-first renderer. Model output is untrusted text; the only HTML it can
// produce is the small, fixed set of tags below.

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderRich(text) {
  const source = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!source) return "";
  return source
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${renderInline(paragraph)}</p>`)
    .join("");
}

export function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function userTextHtml(text) {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

function renderInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/"([^"\n]+)"/g, '<span class="dialogue">"$1"</span>');
  out = out.replace(/\[([^\]\n]+)\]/g, '<span class="aside">[$1]</span>');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  out = out.replace(/\n/g, "<br>");
  return out;
}


```


### FILE: js/state.js
```js

// Pure game-state model. No DOM, no storage, no network.
// Every mutation goes through applyDelta() so the director's state block and the
// player's manual edits speak the same language.

import { ATTRS, ATTR_LABELS, SLOTS, SLOT_LABELS } from "./config.js";
import { DEMO_WORLD } from "./demo-world.js";

export const clone = (value) =>
  typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));

export function phaseFor(minutes) {
  const h = Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export function clockLabel(state) {
  const minutes = (((state.clock.minutes % 1440) + 1440) % 1440);
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h24 % 12 || 12;
  const suffix = h24 < 12 ? "AM" : "PM";
  return `Day ${state.clock.day} · ${phaseFor(minutes)} · ${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function createInitialState() {
  return {
    version: 1,
    world: { ...DEMO_WORLD },
    protagonist: {
      name: "Ren",
      pronouns: "they/them",
      description:
        "A courier with rain in their boots and a letter that will not cool.",
      level: 1,
      xp: 0,
    },
    location: "The Brass Kettle",
    weather: "steady rain",
    clock: { day: 1, minutes: 19 * 60 + 40 },
    turn: 0,
    health: { current: 10, max: 10 },
    attributes: { str: 10, dex: 13, con: 11, int: 15, wis: 12, cha: 14 },
    skills: [
      { name: "Observation", attr: "wis", rank: 2 },
      { name: "Persuasion", attr: "cha", rank: 1 },
      { name: "Stealth", attr: "dex", rank: 0 },
    ],
    inventory: [
      {
        id: "sealed-letter",
        name: "Sealed letter",
        note: "Addressed to no one. The wax is still warm.",
        qty: 1,
        slot: null,
      },
      {
        id: "oilskin-coat",
        name: "Oilskin coat",
        note: "Smells of tar and travel. Keeps the rain out.",
        qty: 1,
        slot: "armor",
      },
    ],
    equipment: {
      mainhand: null,
      offhand: null,
      armor: "oilskin-coat",
      head: null,
      trinket: null,
    },
    quests: [
      {
        id: "deliver-the-letter",
        title: "Deliver the letter",
        detail: "Find the person it was meant for before the clocks agree.",
        status: "active",
      },
    ],
    npcs: [
      {
        id: "mara-voss",
        name: "Mara Voss",
        role: "Clockmaker",
        note: "Silver at her temples. Taking a pocket watch apart at the back table.",
        attitude: "wary",
      },
    ],
    flags: {},
    recap:
      "Ren came in out of the rain with a sealed letter that has been warm for five hours. Mara Voss has not looked up.",
  };
}

export function hydrateState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== "object") return base;

  const s = { ...base, ...raw };
  s.world = { ...base.world, ...(raw.world || {}) };
  s.protagonist = { ...base.protagonist, ...(raw.protagonist || {}) };
  s.clock = { ...base.clock, ...(raw.clock || {}) };
  s.health = { ...base.health, ...(raw.health || {}) };
  s.attributes = { ...base.attributes, ...(raw.attributes || {}) };
  s.skills = Array.isArray(raw.skills)
    ? raw.skills
        .filter((skill) => skill && typeof skill.name === "string")
        .map((skill) => ({
          name: String(skill.name).slice(0, 60),
          attr: ATTRS.includes(skill.attr) ? skill.attr : "wis",
          rank: clampInt(skill.rank, 0, 5, 0),
        }))
    : base.skills;
  s.inventory = Array.isArray(raw.inventory)
    ? raw.inventory.filter((item) => item && item.name).map((item, i) => ({
        id: String(item.id || slugify(item.name) || `item-${i}`),
        name: String(item.name).slice(0, 80),
        note: String(item.note || "").slice(0, 240),
        qty: clampInt(item.qty, 1, 999, 1),
        slot: SLOTS.includes(item.slot) ? item.slot : null,
      }))
    : base.inventory;
  s.equipment = { ...base.equipment, ...(raw.equipment || {}) };
  s.quests = Array.isArray(raw.quests)
    ? raw.quests.filter((q) => q && q.title).map((q, i) => ({
        id: String(q.id || slugify(q.title) || `quest-${i}`),
        title: String(q.title).slice(0, 100),
        detail: String(q.detail || "").slice(0, 400),
        status: q.status === "complete" ? "complete" : "active",
      }))
    : base.quests;
  s.npcs = Array.isArray(raw.npcs)
    ? raw.npcs.filter((n) => n && n.name).map((n, i) => ({
        id: String(n.id || slugify(n.name) || `npc-${i}`),
        name: String(n.name).slice(0, 80),
        role: String(n.role || "").slice(0, 80),
        note: String(n.note || "").slice(0, 300),
        attitude: String(n.attitude || "").slice(0, 40),
      }))
    : base.npcs;
  s.flags = raw.flags && typeof raw.flags === "object" ? raw.flags : {};
  s.turn = clampInt(raw.turn, 0, 1e9, 0);
  s.clock.minutes = clampInt(s.clock.minutes, 0, 1439, 0);
  s.clock.day = clampInt(s.clock.day, 1, 1e9, 1);
  s.health.max = clampInt(s.health.max, 1, 999, 10);
  s.health.current = clampInt(s.health.current, 0, s.health.max, s.health.max);
  return s;
}

export function mod(score) {
  return Math.floor((Number(score) - 10) / 2);
}

export function skillFor(state, name) {
  const needle = String(name || "").trim().toLowerCase();
  if (!needle) return null;
  return state.skills.find((s) => s.name.toLowerCase() === needle) || null;
}

export function resolveCheck(state, check, rng = Math.random) {
  const skill = skillFor(state, check.skill);
  const attr = ATTRS.includes(check.attr)
    ? check.attr
    : skill
      ? skill.attr
      : "wis";
  const rank = skill ? clampInt(skill.rank, 0, 5, 0) : 0;
  const modifier = mod(state.attributes[attr]) + rank;
  const roll = Math.floor(rng() * 20) + 1;
  const total = roll + modifier;
  const dc = clampInt(check.dc, 5, 30, 12);
  const crit = roll === 20 ? "success" : roll === 1 ? "failure" : null;
  const success = crit ? crit === "success" : total >= dc;
  const label = skill
    ? `${skill.name} check`
    : `${ATTR_LABELS[attr] || attr.toUpperCase()} check`;
  const sign = modifier >= 0 ? "+" : "−";
  return {
    attr,
    skill: skill ? skill.name : "",
    dc,
    roll,
    modifier,
    total,
    success,
    crit,
    label,
    stakes: String(check.stakes || "").slice(0, 240),
    text: `d20 ${roll} ${sign} ${Math.abs(modifier)} = ${total} vs DC ${dc} — ${
      crit === "success" ? "critical success" : crit === "failure" ? "critical failure" : success ? "success" : "failure"
    }`,
  };
}

// ---------------------------------------------------------------------------
// Delta application

export function applyDelta(state, delta) {
  if (!delta || typeof delta !== "object") return state;
  const s = clone(state);
  s.flags = s.flags && typeof s.flags === "object" ? s.flags : {};

  applyTime(s, delta.time);
  applyHealth(s, delta.health);
  applyStrings(s, delta);
  applyProtagonist(s, delta.protagonist, delta.xp, delta.level);
  applyAttributes(s, delta.attributes);
  applySkills(s, delta.skills);
  applyInventory(s, delta.inventory);
  applyEquipment(s, delta.equipment);
  applyQuests(s, delta.quests);
  applyNpcs(s, delta.npcs);
  applyFlags(s, delta.flags);

  s.health.current = clampInt(s.health.current, 0, s.health.max, s.health.max);
  return s;
}

function applyTime(state, time) {
  if (!time || typeof time !== "object") return;
  if (Number.isFinite(Number(time.advance_minutes))) {
    const advance = Math.round(Number(time.advance_minutes));
    if (!advance) return;
    const total = state.clock.minutes + Math.max(-720, Math.min(1440, advance));
    const days = Math.floor(total / 1440);
    state.clock.minutes = ((total % 1440) + 1440) % 1440;
    state.clock.day = Math.max(1, state.clock.day + days);
  }
  if (Number.isFinite(Number(time.set_minutes))) {
    state.clock.minutes = clampInt(time.set_minutes, 0, 1439, state.clock.minutes);
  }
  if (Number.isFinite(Number(time.set_day))) {
    state.clock.day = clampInt(time.set_day, 1, 1e9, state.clock.day);
  }
}

function applyHealth(state, health) {
  if (!health || typeof health !== "object") return;
  if (Number.isFinite(Number(health.max))) {
    state.health.max = clampInt(health.max, 1, 999, state.health.max);
  }
  if (Number.isFinite(Number(health.set))) {
    state.health.current = clampInt(health.set, 0, state.health.max, state.health.current);
  }
  if (Number.isFinite(Number(health.delta))) {
    state.health.current = clampInt(
      state.health.current + Math.round(Number(health.delta)),
      0,
      state.health.max,
      state.health.current,
    );
  }
}

function applyStrings(state, delta) {
  if (typeof delta.location === "string" && delta.location.trim()) {
    state.location = delta.location.trim().slice(0, 120);
  }
  if (typeof delta.weather === "string" && delta.weather.trim()) {
    state.weather = delta.weather.trim().slice(0, 80);
  }
  if (typeof delta.recap === "string" && delta.recap.trim()) {
    state.recap = delta.recap.trim().slice(0, 600);
  }
}

function applyProtagonist(state, protagonist, xp, level) {
  if (protagonist && typeof protagonist === "object") {
    if (typeof protagonist.name === "string" && protagonist.name.trim()) {
      state.protagonist.name = protagonist.name.trim().slice(0, 60);
    }
    if (typeof protagonist.pronouns === "string" && protagonist.pronouns.trim()) {
      state.protagonist.pronouns = protagonist.pronouns.trim().slice(0, 30);
    }
    if (typeof protagonist.description === "string") {
      state.protagonist.description = protagonist.description.trim().slice(0, 500);
    }
    if (Number.isFinite(Number(protagonist.level))) {
      state.protagonist.level = clampInt(protagonist.level, 1, 99, 1);
    }
  }
  if (Number.isFinite(Number(xp))) {
    state.protagonist.xp = clampInt(state.protagonist.xp + Number(xp), 0, 1e9, 0);
  }
  if (Number.isFinite(Number(level))) {
    state.protagonist.level = clampInt(level, 1, 99, state.protagonist.level);
  }
}

function applyAttributes(state, attributes) {
  if (!attributes || typeof attributes !== "object") return;
  for (const attr of ATTRS) {
    if (Number.isFinite(Number(attributes[attr]))) {
      state.attributes[attr] = clampInt(attributes[attr], 1, 30, state.attributes[attr]);
    }
  }
}

function applySkills(state, skills) {
  if (!skills || typeof skills !== "object") return;
  const add = Array.isArray(skills.add) ? skills.add : [];
  const update = Array.isArray(skills.update) ? skills.update : [];
  for (const raw of add) {
    if (!raw || !raw.name) continue;
    const name = String(raw.name).trim().slice(0, 60);
    if (!name || skillFor(state, name)) continue;
    state.skills.push({
      name,
      attr: ATTRS.includes(raw.attr) ? raw.attr : "wis",
      rank: clampInt(raw.rank, 0, 5, 0),
    });
  }
  for (const raw of update) {
    if (!raw || !raw.name) continue;
    const skill = skillFor(state, raw.name);
    if (!skill) continue;
    if (Number.isFinite(Number(raw.rank))) {
      skill.rank = clampInt(raw.rank, 0, 5, skill.rank);
    }
    if (ATTRS.includes(raw.attr)) skill.attr = raw.attr;
  }
}

function applyInventory(state, inventory) {
  if (!inventory || typeof inventory !== "object") return;

  for (const raw of Array.isArray(inventory.add) ? inventory.add : []) {
    const name = String(raw?.name || raw?.title || "").trim().slice(0, 80);
    if (!name) continue;
    const existing = findItem(state, name);
    if (existing) {
      existing.qty = clampInt(existing.qty + (Number(raw.qty) || 1), 1, 999, existing.qty);
      if (raw.note) existing.note = String(raw.note).slice(0, 240);
      continue;
    }
    state.inventory.push({
      id: uniqueId(state.inventory, slugify(name)),
      name,
      note: String(raw.note || "").slice(0, 240),
      qty: clampInt(raw.qty, 1, 999, 1),
      slot: SLOTS.includes(raw.slot) ? raw.slot : null,
    });
  }

  for (const key of Array.isArray(inventory.remove) ? inventory.remove : []) {
    const item = findItem(state, key);
    if (!item) continue;
    state.inventory = state.inventory.filter((i) => i.id !== item.id);
    for (const slot of SLOTS) {
      if (state.equipment[slot] === item.id) state.equipment[slot] = null;
    }
  }

  for (const raw of Array.isArray(inventory.update) ? inventory.update : []) {
    if (!raw) continue;
    const item = findItem(state, raw.id || raw.name);
    if (!item) continue;
    if (typeof raw.name === "string" && raw.name.trim()) {
      item.name = raw.name.trim().slice(0, 80);
    }
    if (typeof raw.note === "string") item.note = raw.note.slice(0, 240);
    if (Number.isFinite(Number(raw.qty))) {
      item.qty = clampInt(raw.qty, 1, 999, item.qty);
    }
    if (raw.slot === null || SLOTS.includes(raw.slot)) {
      item.slot = raw.slot;
      if (item.slot === null) {
        for (const slot of SLOTS) {
          if (state.equipment[slot] === item.id) state.equipment[slot] = null;
        }
      }
    }
  }
}

function applyEquipment(state, equipment) {
  if (!equipment || typeof equipment !== "object") return;
  for (const slot of SLOTS) {
    if (!(slot in equipment)) continue;
    const value = equipment[slot];
    if (value === null || value === "") {
      state.equipment[slot] = null;
      continue;
    }
    const item = findItem(state, value);
    if (item) {
      item.slot = slot;
      state.equipment[slot] = item.id;
    }
  }
}

function applyQuests(state, quests) {
  if (!quests || typeof quests !== "object") return;

  for (const raw of Array.isArray(quests.add) ? quests.add : []) {
    const title = String(raw?.title || raw?.name || "").trim().slice(0, 100);
    if (!title) continue;
    if (state.quests.some((q) => q.title.toLowerCase() === title.toLowerCase())) continue;
    state.quests.push({
      id: uniqueId(state.quests, slugify(title)),
      title,
      detail: String(raw.detail || "").slice(0, 400),
      status: "active",
    });
  }

  for (const raw of Array.isArray(quests.update) ? quests.update : []) {
    if (!raw) continue;
    const quest =
      state.quests.find((q) => q.id === raw.id) ||
      state.quests.find((q) => q.title.toLowerCase() === String(raw.title || "").toLowerCase());
    if (!quest) continue;
    if (typeof raw.title === "string" && raw.title.trim()) {
      quest.title = raw.title.trim().slice(0, 100);
    }
    if (typeof raw.detail === "string") quest.detail = raw.detail.slice(0, 400);
    if (raw.status === "complete" || raw.status === "active") quest.status = raw.status;
  }

  for (const key of Array.isArray(quests.remove) ? quests.remove : []) {
    state.quests = state.quests.filter(
      (q) => q.id !== key && q.title.toLowerCase() !== String(key).toLowerCase(),
    );
  }
}

function applyNpcs(state, npcs) {
  if (!npcs || typeof npcs !== "object") return;

  for (const raw of Array.isArray(npcs.add) ? npcs.add : []) {
    const name = String(raw?.name || "").trim().slice(0, 80);
    if (!name) continue;
    const existing = state.npcs.find((n) => n.name.toLowerCase() === name.toLowerCase());
    if (existing) continue;
    state.npcs.push({
      id: uniqueId(state.npcs, slugify(name)),
      name,
      role: String(raw.role || "").slice(0, 80),
      note: String(raw.note || "").slice(0, 300),
      attitude: String(raw.attitude || "").slice(0, 40),
    });
  }

  for (const raw of Array.isArray(npcs.update) ? npcs.update : []) {
    if (!raw) continue;
    const npc =
      state.npcs.find((n) => n.id === raw.id) ||
      state.npcs.find((n) => n.name.toLowerCase() === String(raw.name || "").toLowerCase());
    if (!npc) continue;
    if (typeof raw.name === "string" && raw.name.trim()) npc.name = raw.name.trim().slice(0, 80);
    if (typeof raw.role === "string") npc.role = raw.role.slice(0, 80);
    if (typeof raw.note === "string") npc.note = raw.note.slice(0, 300);
    if (typeof raw.attitude === "string") npc.attitude = raw.attitude.slice(0, 40);
  }
}

function applyFlags(state, flags) {
  if (!flags || typeof flags !== "object") return;
  for (const [key, value] of Object.entries(flags)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      state.flags[String(key).slice(0, 60)] = value;
    }
  }
}

// ---------------------------------------------------------------------------
// Prompt-facing summary

export function stateSummary(state) {
  const inv = state.inventory.length
    ? state.inventory
        .map((i) => {
          const equipped = SLOTS.some((slot) => state.equipment[slot] === i.id);
          return `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}${equipped ? " (equipped)" : ""}${i.note ? ` — ${i.note}` : ""}`;
        })
        .join("; ")
    : "empty";
  const quests = state.quests.length
    ? state.quests
        .map((q) => `[${q.status}] ${q.title}${q.detail ? ` — ${q.detail}` : ""}`)
        .join("; ")
    : "none";
  const npcs = state.npcs.length
    ? state.npcs
        .map((n) => `${n.name}${n.role ? ` (${n.role})` : ""}${n.attitude ? ` — ${n.attitude}` : ""}${n.note ? `. ${n.note}` : ""}`)
        .join("; ")
    : "none";
  const attrs = ATTRS.map((a) => `${ATTR_LABELS[a]} ${state.attributes[a]} (${mod(state.attributes[a]) >= 0 ? "+" : ""}${mod(state.attributes[a])})`).join(", ");
  const skills = state.skills.length
    ? state.skills
        .map((s) => `${s.name} +${s.rank} (${String(s.attr).toUpperCase()})`)
        .join(", ")
    : "none";
  const equipment = SLOTS.map((slot) => {
    const item = state.inventory.find((i) => i.id === state.equipment[slot]);
    return `${SLOT_LABELS[slot]}: ${item ? item.name : "empty"}`;
  }).join("; ");
  const flags = Object.entries(state.flags || {})
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");

  return [
    `WORLD: ${state.world.title} — ${state.world.place}. ${state.world.premise}`,
    `TONE: ${state.world.tone}`,
    `LOCATION: ${state.location}`,
    `TIME: ${clockLabel(state)}`,
    `WEATHER: ${state.weather}`,
    `PROTAGONIST: ${state.protagonist.name} (${state.protagonist.pronouns}), level ${state.protagonist.level}, ${state.health.current}/${state.health.max} HP. ${state.protagonist.description}`,
    `ATTRIBUTES: ${attrs}`,
    `SKILLS: ${skills}`,
    `EQUIPMENT: ${equipment}`,
    `INVENTORY: ${inv}`,
    `QUESTS: ${quests}`,
    `NPCS: ${npcs}`,
    `FLAGS: ${flags || "none"}`,
    `RECAP: ${state.recap}`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Helpers

export function slugify(value) {
  const slug = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "item";
}

export function findItem(state, key) {
  if (key === null || key === undefined) return null;
  const needle = String(key).trim().toLowerCase();
  if (!needle) return null;
  return (
    state.inventory.find((i) => i.id.toLowerCase() === needle) ||
    state.inventory.find((i) => i.name.toLowerCase() === needle) ||
    null
  );
}

function uniqueId(collection, base) {
  const used = new Set(collection.map((x) => x.id));
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}


```


### FILE: tools/smoke.test.mjs
```js

// MyPen smoke tests. Pure modules only: no DOM, no IndexedDB, no network.
// Run with: node tools/smoke.test.mjs

import assert from "node:assert/strict";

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


```


### FILE: README.md
```md

# MyPen

A local-first, zero-dependency interactive fiction PWA. You write one character; a director
model writes the world. Health, time, inventory, quests, NPCs, and flags are a real data
model — the prose and the panel read from the same state.

The demo scenario is **The Hollow Hour**: a courier named Ren, a clockmaker named Mara Voss,
a letter that will not cool, and a city where every clock disagrees.

> **Status: v0.1.0 groundwork.** The core loop works end to end: prose, state deltas, a d20
> check loop, editable panels, persistence, export/import, and an offline demo director. The
> elaborate layers (gallery, voices, chapters, timeline, branching) are documented but not
> built. See [`docs/roadmap.md`](docs/roadmap.md).

---

## Run it

MyPen has no build step and no dependencies. It does need a static server: ES modules and
service workers do not run from `file://`.

```sh
python -m http.server 8080
```

Open <http://localhost:8080>. `npm start` runs the same command if you prefer.

**Mock mode is on by default.** The offline director writes deterministic demo beats, calls
for one check, and resolves it — so the whole app, including persistence and the check loop,
works with no key and no network.

### Connect a real model

1. Open **Menu → Settings**.
2. Set an OpenAI-compatible endpoint, API key, and model.
   The default is OpenRouter (`https://openrouter.ai/api/v1`, `openrouter/auto`).
3. Uncheck **Use the offline demo director**.
4. Use **Test connection**, then **Save settings**.

Notes:

- The endpoint may be a base URL (`…/v1`) or a full `…/chat/completions` URL.
- The browser must be allowed to call the endpoint directly (CORS). A server that only works
  from a backend will not work here.
- The key is stored in this browser's `localStorage`. It is sent only to the endpoint you
  configure. It is stripped from exported saves, and the service worker never caches requests
  that carry an `Authorization` header or go cross-origin.
- Local servers that ignore auth still need a placeholder key, because the form requires one
  when mock mode is off.
- The model must follow the state-block contract. If it returns prose without a readable
  state block, the prose is kept and the state is left unchanged; the app tells you.

---

## What works

| Area | Behaviour |
|------|-----------|
| **Story feed** | Narrator prose, player turns, OOC asides, streaming, Stop, Continue, suggested next moves. No chat bubbles. |
| **Director contract** | Prose followed by one `<state>` JSON block containing `delta`, `check`, and `suggestions`. |
| **State** | Clock/day, location, weather, health, attributes, skills, XP/level, inventory, equipment, quests, NPCs, flags, recap. |
| **Checks** | Director calls for a check; the app rolls `d20 + attribute modifier + skill rank` against a hidden DC; the result goes back to the director to resolve. Critical successes and failures. |
| **Sheet** | Identity, level, XP, attributes with modifiers, skill chips, equipment slots. Character name/pronouns/description are editable. |
| **Pack** | Add, edit, delete, equip, and unequip items by hand. Player edits are canonical. |
| **Quests** | Add, edit, delete, complete, and reopen. Active count in the tab. |
| **Persistence** | IndexedDB saves, transcript, per-turn state snapshots. Reload where you left off. |
| **Files** | Export the save and transcript as JSON; import it back as a new save. Restart the scenario. Clear everything. |
| **Settings** | Endpoint/key/model, mock mode, dice, stats, health bar, weather, Continue button, Don't Speak For Me, Chatty director, theme, prose size, italics, motion. |
| **PWA** | Manifest, icons, offline app shell, install prompt, safe-area layout. |
| **Reference** | Thirteen SlyPen screenshots and a full teardown under [`docs/`](docs/). |

### Deliberately not built yet

Multiple save slots with a picker, redo/regenerate, swipe takes, input history, timeline and
branching, checkpoints, level-up UI, automatic memory summarisation, gallery, chapters,
portraits, character voices, "Meanwhile…" POV cards, cloud sync, and accounts. These are
layers on the same spine, not missing foundations. The roadmap explains the order.

---

## How it works

```
player text
   │
   ▼
buildMessages() ── system prompt + current state + recent history + player text
   │
   ▼
director (real model or mock)
   │
   ├── prose ──────────────────────────────► story feed
   │
   └── <state>{ delta, check, suggestions }
          │
          ├── applyDelta() ────────────────► state ──► IndexedDB
          │
          └── check? ── app rolls d20 ─────► engine result
                                              │
                                              ▼
                                   director resolves the outcome
```

The important design choice: **the model never rolls its own dice and never owns the
inventory.** It proposes a delta; the app validates, clamps, and applies it. The player can
edit the same state by hand. If prose and state disagree, state wins.

### The director contract

Every reply ends with exactly one block:

```text
The rain finds every gap in the awning. Mara sets the key on the table.

<state>
{
  "delta": {
    "time": { "advance_minutes": 3 },
    "inventory": { "add": [{ "name": "Moth key", "note": "Brass, warm." }] },
    "flags": { "saw_the_key": true },
    "recap": "Mara showed Ren the moth key."
  },
  "check": null,
  "suggestions": ["Take the key", "Ask what it opens"]
}
</state>
```

When a risky action needs a roll, the director stops at the moment of tension and sends:

```json
"check": {
  "attr": "wis",
  "skill": "Observation",
  "dc": 13,
  "stakes": "Catch what Mara palmed before the man reaches the table."
}
```

The app rolls, shows a check card, and sends the result back with an instruction to resolve
the outcome. The DC is never shown in the prose. Failure complicates the scene; it does not
end it.

The full contract, schema, and prompt rationale are in
[`docs/prompt-design.md`](docs/prompt-design.md).

---

## Project map

| Path | Responsibility |
|------|----------------|
| `index.html` | App shell: top bar, health strip, story feed, side panel, composer, drawers. |
| `style.css` | Hand-written theme: ink/brass dark mode, paper light mode, responsive layout. |
| `js/app.js` | UI coordinator: turn loop, rendering, panel actions, saves, settings, PWA install. |
| `js/state.js` | Pure state model: initial state, hydration, delta application, checks, prompt summary. |
| `js/protocol.js` | Splits prose from the `<state>` block and normalises checks/suggestions. |
| `js/prompt.js` | System prompt, state block, message assembly, check and OOC modes. |
| `js/llm.js` | OpenAI-compatible SSE streaming, endpoint normalisation, connection probe. |
| `js/mock-director.js` | Deterministic offline demo director. |
| `js/demo-world.js` | The Hollow Hour world data and opening passage. |
| `js/render.js` | Escape-first rich-text renderer. |
| `js/db.js` | Raw IndexedDB: `saves`, `messages`, `assets` (reserved). |
| `js/config.js` | Version, cache/database names, attributes, slots, default settings. |
| `sw.js` | Offline app shell. Never caches cross-origin or authorised requests. |
| `manifest.json`, `icons/` | Installable PWA metadata and icons. |
| `tools/smoke.test.mjs` | Node tests for the pure modules. |
| `docs/` | Reference archive, teardown, architecture, prompt design, roadmap. |

---

## Design rules

1. **The prose is the product.** The interface gets out of the reading column.
2. **State is canon.** The panel is not decoration; it is the database the director reads.
3. **The player owns the protagonist.** "Don't Speak For Me" is the default, not a setting
   buried for experts.
4. **Failure is fuel.** A bad roll changes the situation; it never dead-ends the story.
5. **Every layer is optional.** Dice, stats, health, and weather can be switched off without
   breaking the transcript.
6. **Local-first.** No account, no server, no telemetry. Saves are files the player owns.
7. **Escape first.** Model output is untrusted text. The renderer escapes it before adding
   the small fixed set of tags it supports.
8. **Relative paths, no build.** The app runs from any static host, including a GitHub Pages
   subpath.
9. **The state protocol is inspectable.** The director's updates are ordinary JSON, and the
   parser's failure mode is to keep the prose and leave state alone.

---

## Tests

```sh
node tools/smoke.test.mjs
# or
npm test
```

The smoke test covers state hydration and clamping, delta application (time, health, pack,
quests, NPCs, flags), check math and criticals, protocol parsing (including malformed and
unclosed blocks), prompt assembly and de-duplication, the mock director's check loop, HTML
escaping, and endpoint normalisation. It does not need a browser, a key, or a network.

Browser verification is manual for now: load the app in mock mode, send a turn, take the
check, edit an item, reload, export/import, and toggle the theme.

---

## Reference material

The thirteen SlyPen screenshots are reference only and are not part of the app shell. They
live in [`docs/reference/`](docs/reference/), with an index and a detailed teardown in
[`docs/slypen-teardown.md`](docs/slypen-teardown.md). Nothing from SlyPen is copied into the
demo scenario; "The Hollow Hour" is original.

---

## License

No license has been chosen yet. Treat this as a private project until one is added.


```


### FILE: AGENTS.md
```md

# AGENTS.md — working on MyPen

This is the contributor guide for agents and humans. Read
[`README.md`](README.md), [`docs/architecture.md`](docs/architecture.md), and
[`docs/prompt-design.md`](docs/prompt-design.md) before changing the engine.

## The short version

- **Zero dependencies.** No framework, no bundler, no npm packages at runtime. Plain ES
  modules, raw IndexedDB, hand-written CSS.
- **No build step.** The files served are the files edited.
- **Local-first.** No account, no server, no telemetry. The demo must run offline with mock
  mode on.
- **The state protocol is the product.** If you change the schema, change
  `js/state.js`, `js/protocol.js`, `js/prompt.js`, `docs/prompt-design.md`, and the smoke
  test in the same change.
- **Escape first.** Model output is untrusted. Never interpolate raw model text into HTML.
- **Relative paths.** The app must work from a GitHub Pages subpath and from
  `python -m http.server`.

## Run and verify

```sh
python -m http.server 8080
node tools/smoke.test.mjs
```

Open <http://localhost:8080>. Mock mode is the default. For a real model, use the Settings
drawer; never commit a key.

Manual checklist for a change that touches the loop:

1. Send a turn. The prose streams or animates, then settles.
2. The opening scene calls for a check. The card rolls, then the director resolves it.
3. Undo rewinds the turn; Continue advances without a typed message.
4. Edit and delete a passage; delete rewinds everything after it.
5. Add, edit, equip, and delete an item; add and complete a quest.
6. Reload. The transcript and state come back.
7. Export, clear, import. The save returns.
8. Toggle theme, prose size, health bar, weather, dice, and motion.
9. Resize below 980 px. The side panel becomes a bottom sheet; drawers still open above the
   backdrop.
10. Install the PWA, then go offline and reload. The shell must still load.

## File map

| File | Owns |
|------|------|
| `js/config.js` | Version, cache/DB names, attribute and slot constants, default settings. |
| `js/state.js` | State shape, `hydrateState`, `applyDelta`, `resolveCheck`, `stateSummary`. Pure. |
| `js/protocol.js` | `<state>` parsing, `visibleStreamText`, check normalisation. Pure. |
| `js/prompt.js` | System prompt and message assembly. Pure. |
| `js/llm.js` | OpenAI-compatible streaming and connection probe. Network only. |
| `js/mock-director.js` | Offline demo beats. Pure. |
| `js/render.js` | Escape-first HTML rendering. Pure. |
| `js/db.js` | IndexedDB stores and transactions. No DOM. |
| `js/app.js` | DOM, events, turn loop, persistence orchestration, settings. |
| `js/demo-world.js` | Demo world data and opening prose. |
| `sw.js` | Offline shell. Keep its cache name in sync with `APP_VERSION`. |

Pure modules must stay importable by Node with no DOM or network. That is what makes the
smoke test cheap.

## Invariants

### State

- `applyDelta` is the only mutation path for director updates. It clones, validates, clamps,
  and returns a new state.
- Unknown fields are ignored. Bad numbers fall back to the previous value or a safe default.
- Inventory removals clear equipment slots. Equipment values may be item names or IDs.
- Player edits go directly through the panel and are persisted; they are canonical.
- `stateSummary` is the prompt-facing truth. Add new durable state there if the director
  needs it. Do not dump the whole object; keep the summary readable.
- `hydrateState` must survive partial, old, or hostile saves. Never trust a JSON file.

### Protocol

- Exactly one `<state>` block per director reply. Prose first.
- Valid JSON only. No trailing commas, comments, or code fences inside the block.
- If the block is missing or malformed, keep the prose and leave state unchanged. Tell the
  player via toast; do not crash the turn.
- Suggestions are 2–3 short strings, capped at three.
- A check is `{ attr, skill, dc, stakes }`; the app rolls, not the model.
- OOC messages start with `OOC:` and never advance the clock or turn.

### Prompt

- Third person, present tense; never write the protagonist's dialogue, thoughts, decisions,
  feelings, or actions when "Don't Speak For Me" is on.
- Do not recap unless asked. Do not end with "What do you do?".
- The state block is canon. Prose must not contradict it.
- Do not send the full transcript forever. `historyMessages` keeps the last 18 messages or
  roughly 24k characters, whichever comes first. Preserve the opening and the most recent
  turns; summarisation is a later layer.
- Do not duplicate the current player message. `buildMessages` de-duplicates the last user
  row; keep that behaviour.
- Never include the API key in a prompt, an export, a log, or a URL.

### Security

- `renderRich` escapes first. It may add only `<p>`, `<br>`, `<em>`, `<strong>`, and spans
  with the fixed `dialogue` / `aside` classes. Do not add raw HTML passthrough.
- `userTextHtml` and `escapeAttr` are the only other rendering paths. Keep them escaped.
- Imported JSON is untrusted. Regenerate IDs, clamp values, and hydrate snapshots.
- The service worker must not cache cross-origin requests or requests with an
  `Authorization` header. The model API is not part of the shell.
- Do not add third-party scripts, fonts, or analytics. The app should work with the network
  off.

### PWA

- All paths are relative (`./…`). No leading `/`.
- Bump `APP_VERSION` in `js/config.js` and `CACHE_NAME` in `sw.js` together when the shell
  changes. The old cache is deleted on activate.
- Add every new shell file to `SHELL` in `sw.js`, or it will not be available offline.
- Keep `start_url`, `scope`, and icon paths relative in `manifest.json`.

## Change recipes

### Add a state field

1. Add the default in `createInitialState`.
2. Sanitise it in `hydrateState`.
3. Apply it in `applyDelta` with clamping.
4. Include it in `stateSummary` if the director needs it.
5. Document the delta shape in `docs/prompt-design.md`.
6. Add a smoke test for the default and for a hostile value.
7. Render it in `js/app.js` if the player should see or edit it.

### Add a check attribute or skill

- Attributes live in `ATTRS` / `ATTR_LABELS` in `js/config.js`.
- Skills are per-save data; the demo set is in `createInitialState`.
- `resolveCheck` falls back to `wis` for unknown attributes and to rank 0 for unknown skills.
- Keep the math to `d20 + modifier + rank`; do not add stacked bonuses without a design
  reason.

### Add a panel tab

1. Add the tab button in `index.html` with `data-tab`.
2. Add a branch in `renderPanel`.
3. Add a render function that returns escaped HTML.
4. Wire actions in `handlePanelClick` / `handlePanelSubmit`.
5. Persist through `persistState`.
6. Add responsive styles and verify the mobile bottom sheet.

### Change the director prompt

1. Edit `buildSystemPrompt` in `js/prompt.js`.
2. Update `docs/prompt-design.md` in the same change.
3. Run the smoke test.
4. Test with the mock director and, if possible, a real model. Watch for state-block
   compliance and duplicated player messages.
5. Do not remove the "state is canon" or "do not roll dice" rules.

## Style

- Two-space indentation, double quotes, semicolons, trailing commas in multiline literals.
- Prefer small pure functions and named helpers over clever one-liners.
- Use `textContent` for plain text and the render helpers for rich text.
- Keep CSS custom properties in `:root`; use the existing ink/brass/teal/rose palette.
- No placeholder `TODO` comments in shipped code. If something is intentionally deferred,
  put it in `docs/roadmap.md`.
- Comments explain *why*, not *what*. The state protocol and security boundaries deserve
  comments; simple DOM wiring does not.

## Versioning

`APP_VERSION` is the app and cache version. Bump the patch for fixes, the minor for a new
player-facing layer, and the major when the save format or protocol breaks. If the save
format changes, add a migration in `hydrateState` or bump the IndexedDB version and write an
upgrade path. Never silently drop a player's transcript.

## Reference images

`docs/reference/` contains SlyPen screenshots for study only. They are not shipped in the app
shell, not cached by the service worker, and not copied into the demo scenario. Keep it that
way.


```


### FILE: docs/architecture.md
```md

# Architecture

MyPen is a single-page, local-first interactive fiction engine. It has no server, no build
step, and no runtime dependencies. The browser is the runtime; IndexedDB is the database; a
static host is optional after the first load.

This document explains the layers, the turn loop, the data model, and the extension points.
For the director contract itself, read [`prompt-design.md`](prompt-design.md).

---

## 1. Goals and non-goals

### Goals

- **Prose first.** The reading column is the product. Chrome stays at the edges.
- **A real state model.** Health, time, inventory, quests, NPCs, and flags are data the
  director reads and the player can edit — not prompt decoration.
- **Offline by default.** The demo director and the full UI work with the network off.
- **Local ownership.** No account, no cloud, no telemetry. Saves export as JSON.
- **A small, inspectable protocol.** The director returns prose plus one JSON state block.
- **Optional layers.** Dice, stats, health, weather, and the Continue button can be turned
  off without breaking the transcript.
- **A low ceiling for contributors.** Plain ES modules and CSS; no framework to learn.

### Non-goals (for v0.1)

- Multiplayer, shared worlds, accounts, or cloud sync.
- A server-side prompt proxy. The browser calls the model endpoint directly.
- Rich media management. The `assets` store is reserved, but the gallery is not built.
- A general-purpose rules engine. The math is one d20, one modifier, one skill rank, one DC.
- Perfect model compliance. The parser degrades gracefully when the model misbehaves.

---

## 2. Layers

```
┌─────────────────────────────────────────────────────────────┐
│ index.html + style.css                                      │
│ shell, layout, theme, responsive drawers                    │
└──────────────────────────────┬──────────────────────────────┘
                               │ DOM events / innerHTML
┌──────────────────────────────▼──────────────────────────────┐
│ js/app.js                                                   │
│ turn loop · rendering · panel actions · saves · settings    │
└───────┬───────────────┬───────────────┬───────────────┬─────┘
        │               │               │               │
        ▼               ▼               ▼               ▼
  js/prompt.js    js/protocol.js   js/state.js     js/db.js
  message         prose/state      pure model      IndexedDB
  assembly        split            + checks
        │               │               │
        ▼               │               │
  js/llm.js ────────────┘               │
  SSE streaming                         │
        │                               │
        ▼                               ▼
  real endpoint                    js/render.js
  or js/mock-director.js           escape-first HTML
```

Pure modules (`state`, `protocol`, `prompt`, `mock-director`, `render`, `llm` endpoint
helpers) have no DOM or storage dependencies. They are the smoke-test surface. `app.js` is
the only module that knows about both the DOM and the database.

---

## 3. Module responsibilities

| Module | Responsibility | May touch |
|--------|----------------|-----------|
| `config.js` | Constants and defaults | nothing |
| `demo-world.js` | Demo world data and opening | nothing |
| `state.js` | Initial state, hydration, delta application, check resolution, prompt summary | pure |
| `protocol.js` | Split prose from `<state>`, normalise check/suggestions | pure |
| `prompt.js` | System prompt, state block, history, check/OOC messages | pure |
| `mock-director.js` | Deterministic demo replies | pure |
| `render.js` | Escape-first rich text | pure |
| `llm.js` | Endpoint normalisation, SSE, connection probe | network |
| `db.js` | IndexedDB stores and transactions | IndexedDB |
| `app.js` | DOM, events, orchestration, settings, PWA install | DOM + storage + network |
| `sw.js` | Offline shell cache | Cache API |

---

## 4. State model

The state is a plain JSON object. `createInitialState()` returns the demo save; every
persisted save is hydrated through `hydrateState()` before use.

```js
{
  version: 1,
  world: { id, title, place, premise, tone },
  protagonist: { name, pronouns, description, level, xp },
  location: "The Brass Kettle",
  weather: "steady rain",
  clock: { day: 1, minutes: 1180 },
  turn: 0,
  health: { current: 10, max: 10 },
  attributes: { str, dex, con, int, wis, cha },
  skills: [{ name, attr, rank }],
  inventory: [{ id, name, note, qty, slot }],
  equipment: { mainhand, offhand, armor, head, trinket },
  quests: [{ id, title, detail, status }],
  npcs: [{ id, name, role, note, attitude }],
  flags: { key: primitive },
  recap: "durable memory"
}
```

### Hydration

`hydrateState(raw)` merges the raw save over the defaults, filters malformed rows, clamps
numbers, and guarantees arrays and objects have the right shape. It is intentionally
forgiving: a partial save should open, not throw. It does not trust imported JSON.

### Delta application

The director never sends a whole state. It sends only changed fields:

```json
{
  "delta": {
    "time": { "advance_minutes": 10 },
    "health": { "delta": -1 },
    "inventory": {
      "add": [{ "name": "Moth key", "note": "Brass.", "qty": 1, "slot": null }],
      "remove": ["Sealed letter"],
      "update": [{ "id": "oilskin-coat", "note": "Still dripping." }]
    },
    "quests": {
      "add": [{ "title": "Find the lock", "detail": "The key must open something." }],
      "update": [{ "id": "deliver-the-letter", "status": "complete" }]
    },
    "npcs": {
      "add": [{ "name": "The man in oilskin", "role": "Watcher", "attitude": "hostile" }],
      "update": [{ "id": "mara-voss", "attitude": "afraid" }]
    },
    "flags": { "met_mara": true },
    "recap": "One or two sentences of durable memory."
  }
}
```

`applyDelta(state, delta)` clones the state and applies each section through a dedicated
helper. It clamps values, deduplicates inventory by name/ID, clears equipment slots when an
item is removed, and ignores unknown fields. The return value is a new state; callers replace
their reference.

The player edits the same object through the panel. Those edits are written directly and
persisted. They are canonical: the next prompt's `CURRENT STATE` block reflects them, so the
director sees the correction.

### Why a summary instead of the whole object

`stateSummary(state)` renders a compact, readable block for the prompt: world, location,
time, weather, protagonist, attributes, skills, equipment, inventory, quests, NPCs, flags,
and recap. It is deliberately not JSON. The model gets a prose-shaped database, which is
easier to follow and cheaper in tokens than a deep object. Add durable fields here when the
director needs them; do not dump everything.

---

## 5. Turn loop

A normal turn:

1. The player submits text. `app.js` checks for the `OOC:` prefix.
2. For an in-character turn, `state.turn` increments. A user message row is written with a
   `stateBefore` snapshot.
3. `buildMessages()` assembles the system prompt, the current state, recent history, and the
   player's text. The current player row is not duplicated.
4. `requestReply()` calls either the real endpoint (`streamChat`) or the mock director.
5. The reply is parsed into prose, delta, check, and suggestions.
6. `applyDelta()` applies the delta. A narrator message row is written with `stateAfter`, the
   prose, and suggestions.
7. If the reply contains a check and dice are enabled, `runCheck()` writes a check message,
   waits briefly, rolls `resolveCheck()`, updates the check message, and renders the card.
8. The loop runs one more time in `"check"` mode: `buildMessages()` appends the engine result
   and a "resolve it now" instruction. The director's second reply is a normal narrator row.
9. State is persisted after each message. The UI re-renders.

```
user text ─► buildMessages ─► director ─► parse
                                      │
                          ┌───────────┴───────────┐
                          ▼                       ▼
                     applyDelta                check?
                          │                       │
                          ▼                       ▼
                     narrator row            app rolls d20
                          │                       │
                          └─────────────► director resolves
```

### Stop

`AbortController` cancels the network request. The mock loop checks a stop flag between
chunks. If the turn has not produced a narrator row yet, the last user message is removed,
the pre-turn state is restored, and the text is returned to the composer. Once prose has
landed, Stop leaves the turn in place. This is intentionally simpler than SlyPen's
swipe-takes model; redo/regenerate is a roadmap item.

### Undo, edit, delete

- **Undo** finds the last message with a `stateBefore` snapshot, deletes that message and
  everything after it, restores the snapshot, and persists.
- **Edit** changes the text of a message only. It does not rewrite history or recompute
  state. Editing the player's words is a correction; the next turn reads the edited text.
- **Delete** removes the message and everything after it, then restores the state before the
  deleted message. It asks for confirmation because it cannot be undone.

The per-message snapshots are what make rewinding cheap. There is no event-sourcing log and
no CRDT; a turn is a linear sequence with checkpoints.

---

## 6. Persistence

IndexedDB database `mypen`, version 1.

| Store | Key | Index | Contents |
|-------|-----|-------|----------|
| `saves` | `id` | `updatedAt` | Save metadata and the full current state snapshot. |
| `messages` | `id` | `saveId_createdAt` | Transcript rows, including per-turn snapshots and check results. |
| `assets` | `id` | — | Reserved for gallery images. Not used in v0.1. |

A message row is one of:

```js
{ id, saveId, role: "narrator", text, createdAt, stateAfter, suggestions? }
{ id, saveId, role: "user",     text, createdAt, stateBefore }
{ id, saveId, role: "ooc",      text, createdAt, stateBefore }
{ id, saveId, role: "check",    check, result, createdAt }
```

`createdAt` is a monotonic stamp from `stamp()` so ordering survives rapid turns. Imported
messages get fresh IDs and stamps; snapshots are hydrated before use.

On startup, `app.js` opens the database, loads the most recently updated save, and loads its
messages. If the save has no transcript, it seeds the opening passage. There is no save
picker yet; importing a save creates a new save row, and the newest save wins on reload.

Settings are separate from saves, in `localStorage` under `mypen.settings`. The API key is
never written to a save file. Export strips it explicitly.

---

## 7. Rendering and security

`render.js` is the trust boundary.

- `escapeHtml` escapes `&`, `<`, and `>`.
- `escapeAttr` also escapes quotes for attribute values.
- `renderRich` splits paragraphs, escapes the whole paragraph first, then adds a small fixed
  set of tags: `<p>`, `<br>`, `<em>`, `<strong>`, and spans with `dialogue` / `aside` classes.
- `userTextHtml` escapes the player's text and converts newlines to `<br>`.
- Everything else that touches `innerHTML` is assembled from escaped values and fixed
  templates in `app.js`. IDs are generated or slugified; imported IDs are regenerated.

Model output can contain HTML, scripts, or a fake state block. It is text, never markup.
The state block is parsed as JSON and validated field by field; unknown keys are ignored.

The service worker only handles same-origin GET requests. It skips cross-origin requests and
any request with an `Authorization` header, so the model API is never cached or replayed.

---

## 8. PWA and offline

- `manifest.json` declares a standalone app, relative `start_url`/`scope`, and SVG/PNG icons.
- `sw.js` precaches the shell (HTML, CSS, modules, icons, manifest). Navigations are
  network-first with a cached `index.html` fallback. Assets are stale-while-revalidate.
- `CACHE_NAME` is versioned. Activate deletes old caches.
- The app registers the service worker only over HTTP(S), not `file://`.
- All paths are relative, so the same build works at a domain root or a GitHub Pages
  subpath.

Offline limits: the real model is unavailable, but mock mode, the transcript, the panels,
checks, and saves all work. The app shell must never depend on a CDN or a remote font.

---

## 9. Failure modes

| Failure | Behaviour |
|---------|-----------|
| No API key, mock off | The turn is refused with a toast before any message is written. |
| Endpoint error / CORS | The request throws; the user message stays in the feed and can be undone. |
| Model returns prose only | Prose is kept; state is unchanged; a toast warns. |
| Malformed state JSON | Prose is kept; state is unchanged; a toast warns. |
| Unclosed `<state>` | Prose before the block is kept; the block is dropped. |
| Unknown delta fields | Ignored. |
| Bad numbers / negative quantities | Clamped or replaced with safe defaults. |
| IndexedDB unavailable | Startup shows an error in the story column instead of crashing silently. |
| Service worker update | Old cache is deleted on activate; the new shell loads on the next visit. |
| Import of a foreign JSON file | Rejected with a message; nothing is overwritten. |

---

## 10. Extension points

- **New state field:** `createInitialState` → `hydrateState` → `applyDelta` → `stateSummary`
  → prompt schema docs → smoke test.
- **New panel:** add a tab in `index.html`, a branch in `renderPanel`, render/action
  functions, and persistence through `persistState`.
- **New director mode:** add a branch in `buildMessages` and a corresponding branch in
  `generateMockReply`; keep the output contract identical.
- **New model adapter:** implement `streamChat({ settings, messages, signal, onToken })` in
  `js/llm.js` or a sibling module. The rest of the app only needs tokens and a final string.
- **Save library / timeline:** the `saves` and `messages` stores already support it. A picker
  and a checkpoint index are UI work, not a schema rewrite.
- **Gallery:** the `assets` store is reserved. Add a media table keyed by save, an object URL
  lifecycle, and a quota check. Keep images out of the prompt unless explicitly attached.

The spine is intentionally small: one state object, one delta protocol, one check loop, one
transcript. Every later feature should attach to that spine rather than replace it.


```


### FILE: docs/prompt-design.md
```md

# Prompt design and the director contract

This document is the source of truth for what MyPen asks the model to do. If you change the
prompt, the state schema, or the parser, change this file and the smoke test in the same
commit.

The core idea: **the model writes prose, and then hands the app a small JSON delta.** The app
owns the dice, the inventory, the clock, and persistence. The model owns the world.

---

## 1. Why a state block

A chat model can remember a scene for a few turns, but it cannot reliably keep a health bar,
an inventory, a clock, a quest log, and a cast of NPCs consistent across a long transcript.
Asking it to "remember" is not a data model.

MyPen makes the state explicit:

1. Before each turn, the app sends a compact `CURRENT STATE` block.
2. The model writes prose that respects it.
3. The model returns only what changed, as a `delta`.
4. The app validates and applies the delta, then persists it.

This has three benefits:

- **Consistency.** The state is re-sent every turn, so a long transcript cannot drift.
- **Player authority.** The player can edit the same state by hand; the next prompt sees it.
- **Debuggability.** A bad turn can be explained by reading the prose, the delta, and the
  check result. There is no hidden memory to guess at.

The trade-off is compliance: the model has to produce valid JSON after every passage. The
prompt is written to make that easy, and the parser degrades gracefully when it is not.

---

## 2. Message assembly

`buildMessages({ state, messages, userText, settings, mode, checkResult })` returns an
OpenAI-compatible message array.

### Normal turn

```
system:    [the director contract]
system:    CURRENT STATE (canon)
           WORLD / LOCATION / TIME / WEATHER / PROTAGONIST / ATTRIBUTES / SKILLS /
           EQUIPMENT / INVENTORY / QUESTS / NPCS / FLAGS / RECAP
user:      [recent player turn]
assistant: [recent narrator passage]
...
user:      [the player's new text]
```

The system prompt and the state block are adjacent system messages; `coalesce()` merges them
into one system message with a blank line between, which is friendlier to providers that
dislike consecutive system turns. History is the last 18 non-check messages or roughly 24,000
characters, whichever comes first. The current player message is not duplicated: the history
builder includes it, and the assembly step drops the duplicate before appending the final
user turn.

### Check continuation

After the app rolls, it calls the director again with the same history plus:

```
system:    ENGINE CHECK RESULT
           d20 11 + 3 = 14 vs DC 13 — success
           Resolve the outcome now, from the exact moment of tension. Do not call for
           another check in this reply. Do not repeat the prose that led to the check.
user:      Continue the scene from the moment of tension and resolve the check.
```

The first passage ended on the moment of tension. The second passage resolves it. The model
does not see the DC in the prose, and it is told not to call for a second check in the same
beat.

### OOC

```
system:    [the director contract]
system:    CURRENT STATE (canon)
...history...
system:    The player is speaking out of character. Answer as the Director, briefly and
           directly. Do not advance the fiction. If they corrected canon, apply the
           correction in the state delta and confirm it in one sentence.
user:      OOC: ...
```

OOC does not increment the turn, does not advance the clock, and does not change the scene
unless the player explicitly corrects canon. The reply is rendered as a quiet director's note,
not as story prose.

---

## 3. The director contract

The system prompt has these sections:

1. **The world** — title, place, premise, tone.
2. **The contract** — the player controls the protagonist; the director controls everyone
   else; NPCs have their own goals; the world persists; consequences are legible; no
   "What do you do?"; no recaps; keep agency intact.
3. **Style** — third person, present tense, 2–5 paragraphs, literary and concrete, dialogue
   in double quotes, no markdown, no second person.
4. **State is canon** — the `CURRENT STATE` block wins; update only what changed; inventory
   is the player's; health is narrative; time advances in minutes; quests are goals; recap is
   durable memory.
5. **Checks** — when to call for one, the exact JSON shape, and the rule that the engine
   rolls.
6. **Out of character** — how to answer the player directly and how to accept a canon
   correction.
7. **Output format** — prose, then exactly one `<state>` block.
8. **Delta schema** — the full set of fields the app understands.

### The output block

```text
<state>
{
  "delta": {},
  "check": null,
  "suggestions": ["short option", "short option"]
}
</state>
```

Rules enforced by the prompt and the parser:

- Valid JSON. No comments, trailing commas, or code fence around the block.
- `delta` contains only changed fields. An empty delta is `{}`.
- `check` is `null` unless the director is calling for a roll.
- `suggestions` is 2–3 short player-facing options (max 8 words each), or `[]`.
- No prose inside the block; no block inside the prose.

### Delta schema

```json
{
  "time": { "advance_minutes": 10 },
  "location": "A new place",
  "weather": "light rain",
  "health": { "delta": -1 },
  "protagonist": {
    "name": "...",
    "pronouns": "...",
    "description": "...",
    "level": 2
  },
  "xp": 1,
  "attributes": { "wis": 13 },
  "skills": {
    "add": [{ "name": "Streetwise", "attr": "wis", "rank": 1 }],
    "update": [{ "name": "Observation", "rank": 3 }]
  },
  "inventory": {
    "add": [{ "name": "Moth key", "note": "Brass, ornate, warm.", "qty": 1, "slot": null }],
    "remove": ["Sealed letter"],
    "update": [{ "id": "oilskin-coat", "note": "Still dripping." }]
  },
  "equipment": { "mainhand": "Moth key", "armor": "Oilskin coat" },
  "quests": {
    "add": [{ "title": "Find the lock", "detail": "The key must open something." }],
    "update": [{ "id": "deliver-the-letter", "status": "complete" }]
  },
  "npcs": {
    "add": [{ "name": "The man in oilskin", "role": "Watcher", "note": "Waiting in the rain.", "attitude": "hostile" }],
    "update": [{ "id": "mara-voss", "attitude": "afraid" }]
  },
  "flags": { "met_mara": true },
  "recap": "One or two sentences of durable memory."
}
```

Notes on each section:

- **time** — `advance_minutes` is the common case. `set_minutes` and `set_day` exist for
  corrections. A conversation is ~5 minutes; a journey can be ~120. Keep the phase of day
  coherent.
- **health** — `delta` is small (-1 to -3) and narrative. `set` and `max` exist for
  corrections and level-ups. The app clamps to 0..max.
- **attributes** — only changed scores. The app clamps to 1..30.
- **skills** — `add` new skills, `update` rank/attr of existing ones. Ranks are 0..5.
- **inventory** — `add` by name; duplicate names merge quantity. `remove` accepts a name or
  ID. `update` accepts an ID or name. `slot` is one of `mainhand`, `offhand`, `armor`,
  `head`, `trinket`, or `null`.
- **equipment** — values may be item names or IDs. Setting a slot marks the item with that
  slot. `null` clears it.
- **quests** — `add` a goal; `update` by ID or title; `status` is `active` or `complete`.
  Removing quests is supported by the app but not advertised in the prompt.
- **npcs** — `add` a character; `update` by ID or name. `attitude` is free text (`wary`,
  `afraid`, `hostile`, …). The app does not enforce a vocabulary.
- **flags** — primitives only. Use them for durable facts the recap would otherwise have to
  carry.
- **recap** — one or two sentences of durable memory. This is the model's long-range memory
  after the transcript window is trimmed.

The app ignores unknown fields. It clamps numbers and filters malformed rows. The model
should still send the documented shape; the parser is a safety net, not a second prompt.

---

## 4. The check protocol

The check is the most important interaction to get right, because it is where the model is
most tempted to cheat.

### When to call a check

Only when:

- the action is risky or uncertain,
- the outcome is genuinely in doubt,
- and the result would create a meaningful branch.

Routine actions never require a check. A check must not gate the plot. A failed check must
complicate the situation, not dead-end it.

### What the director sends

Stop the prose at the moment of tension. Do not describe the outcome. Then:

```json
"check": {
  "attr": "wis",
  "skill": "Observation",
  "dc": 13,
  "stakes": "Catch what Mara palmed before the man by the door reaches the table."
}
```

The DC is hidden from the player. The stakes are shown on the card. The skill is matched by
name against the save; if it is unknown, the app uses the attribute modifier alone. The
attribute falls back to `wis` if it is not one of `str`, `dex`, `con`, `int`, `wis`, `cha`.

### What the app does

`resolveCheck(state, check)`:

```
modifier = floor((attribute - 10) / 2) + skill rank
roll     = 1..20
total    = roll + modifier
success  = total >= dc
crit     = natural 20 → success; natural 1 → failure
```

The check card shows the skill, the stakes, `d20 + modifier = total`, and the outcome. The DC
stays hidden. The result text is sent back to the director as `ENGINE CHECK RESULT`.

### What the director does next

Resolve the outcome from the exact moment of tension. Do not repeat the cliffhanger. Do not
call for another check in the same reply. A failure should introduce a complication, a cost,
a delay, a witness, or a new problem. A success should reveal something, open a path, or
change the situation — not simply say "you succeed."

### Why the app rolls

If the model rolls its own dice, it can quietly fudge the result to protect the plot. The app
rolls in the open, shows the math, and sends the result back. The model is a narrator, not a
referee.

---

## 5. OOC and canon corrections

A message beginning with `OOC:` is a direct channel to the director. It is the pressure valve
for every failure mode of an AI story: forgotten canon, a wrong name, a tone that has drifted,
a rules question, a request for a recap.

The prompt tells the director to:

- answer briefly and directly,
- not advance the fiction,
- accept a canon correction and apply it in the delta (flags, recap, inventory, quests),
- confirm the correction in one sentence,
- then stop.

The app does not increment the turn or advance the clock for OOC. The message and reply are
stored in the transcript so the correction is visible and survives reload. The mock director
has canned OOC answers for recaps, maps, dice, tone, and canon corrections.

---

## 6. Parsing and failure handling

`parseDirectorReply(raw)`:

1. Look for a closed `<state>…</state>` block. Prose is everything before it. Parse the
   inside as JSON.
2. If the block is unclosed, keep the prose before `<state>` and drop the block.
3. If there is no block, look for a fenced JSON payload that looks like a state object.
4. If there is no block and no fence, try to parse the whole reply as a state object with a
   `prose`/`narration` field.
5. Normalise `check` and `suggestions`.
6. Return `{ prose, delta, check, suggestions, error }`.

Failure behaviour:

- Malformed JSON → keep the prose, `delta = {}`, set `error`; the app toasts that state was
  left unchanged.
- Unclosed block → same, with a "not closed" error.
- Missing block → keep the prose; state unchanged. This is common with small models; the
  player can retry or correct with OOC.
- Unknown fields → ignored by `applyDelta`.
- Out-of-range values → clamped.

`visibleStreamText(raw)` hides everything from the first `<state>` onward while the reply is
streaming, so the player never sees raw JSON in the feed. The final parse uses the full text.

---

## 7. History and memory

The prompt does not send the whole transcript forever. `historyMessages` walks backward from
the newest message and keeps at most 18 messages or ~24,000 characters, skipping check cards.
That preserves the opening, the recent turns, and the current scene without blowing the
context window.

The `recap` field is the durable memory. The prompt asks the director to update it when the
situation materially changes: one or two sentences that would help someone continue after a
long gap. The `CURRENT STATE` block also carries inventory, quests, NPCs, and flags, so the
recap does not have to list them.

Automatic summarisation is a later layer. The current approach is deliberately simple: a
fixed window plus a hand-maintained recap. It is enough for a demo and easy to reason about.

---

## 8. The mock director

`js/mock-director.js` is a deterministic writer, not a model. It exists so the entire app can
be exercised with no key and no network.

It has beats for:

- the first meeting with Mara,
- the check cliffhanger,
- success and failure resolutions,
- the letter/seal conversation,
- the man at the door,
- a recap,
- ambient beats,
- OOC answers (recap, map, dice, tone, canon correction).

Each beat returns the same prose-plus-`<state>` shape as a real model. The mock deliberately
exercises the state protocol: it sets flags, advances the clock, adds an NPC, adds an item,
adds a quest, and changes attitudes. If you change the schema, update the mock so it still
covers the new fields.

The mock is not a fallback for a failed API call. It is a separate mode, selected explicitly
in Settings. A failed real call should surface an error, not silently switch directors.

---

## 9. Model compatibility

The adapter in `js/llm.js` speaks the OpenAI chat-completions shape:

```json
{
  "model": "...",
  "messages": [{ "role": "system", "content": "..." }],
  "temperature": 0.9,
  "max_tokens": 1400,
  "stream": true
}
```

It accepts:

- an endpoint ending in `/v1` (appends `/chat/completions`),
- an endpoint ending in `/chat/completions` (uses as-is),
- SSE responses (`text/event-stream`) with `data:` lines,
- non-streaming JSON responses with `choices[0].message.content`.

It does not implement tool calls, JSON mode, vision, or provider-specific parameters. The
state block is plain text, so it works with any chat model that can follow instructions.

Practical notes:

- Small models often forget the state block. The parser keeps the prose and warns; the
  player can retry or use OOC. A larger model or a lower temperature usually helps.
- Some providers dislike consecutive system messages. `coalesce()` merges adjacent system
  rows.
- Some providers reject unknown headers. The adapter sends only `Content-Type`, `Accept`, and
  `Authorization`.
- CORS is the browser's rule, not the app's. A provider that does not allow browser origins
  cannot be used directly. Do not add a proxy without a clear privacy design.

---

## 10. Security and limits

- **Prompt injection is not a security boundary.** The player's text is part of the prompt.
  The app's security comes from escaping model output and validating the delta, not from the
  model obeying instructions.
- **The state block is untrusted JSON.** `applyDelta` validates types and clamps values.
  Unknown fields are ignored. A malicious delta cannot inject HTML; rendering escapes text.
- **The API key is local.** It lives in `localStorage`, is sent only to the configured
  endpoint, is stripped from exports, and is never cached by the service worker.
- **The transcript is local.** There is no telemetry and no server-side store. Export is the
  player's responsibility.
- **The model can still surprise you.** It can kill an NPC you liked, contradict a detail, or
  write the protagonist's thoughts. The first is fiction; the second is a canon correction;
  the third is what "Don't Speak For Me" and the OOC channel are for.

---

## 11. Tuning checklist

When changing the prompt:

1. Run `node tools/smoke.test.mjs`.
2. Play three turns in mock mode: opening, check, resolution.
3. If a real model is available, play the same three turns and inspect the raw reply. Confirm
   the state block is present, valid, and minimal.
4. Check that the current player message is not duplicated.
5. Check that the check result is sent back and the model does not roll again.
6. Check that an OOC correction lands in the delta and is visible in the panel.
7. Update this document and the schema in `js/prompt.js` together.
8. Bump `APP_VERSION` only if the change is player-visible or changes the save/protocol
   format; prompt wording alone does not require a cache bump.


```


### FILE: docs/roadmap.md
```md

# Roadmap

The v0.1 goal is a spine, not a feature-complete game. Everything below attaches to the same
state protocol and transcript rather than replacing them.

Status legend: **done** · **next** · **later** · **not planned**

---

## v0.1 — Groundwork (done)

- [x] Zero-dependency PWA shell, no build step, relative paths.
- [x] Dark ink/brass theme and paper theme; responsive layout; safe-area support.
- [x] Story feed with narrator prose, player turns, OOC notes, and suggestions.
- [x] Streaming adapter for OpenAI-compatible endpoints, plus a deterministic mock director.
- [x] Director contract: prose + `<state>{ delta, check, suggestions }`.
- [x] State model: clock, location, weather, health, attributes, skills, XP/level, inventory,
      equipment, quests, NPCs, flags, recap.
- [x] Delta application with hydration, validation, and clamping.
- [x] d20 check loop: director asks, app rolls, director resolves; criticals.
- [x] Sheet / Pack / Quests panel, all editable by hand; equip/unequip.
- [x] Character name, pronouns, and description editing.
- [x] IndexedDB persistence with per-turn snapshots.
- [x] Undo, edit, delete-and-rewind, Continue, Stop.
- [x] Export/import JSON, restart scenario, clear all data.
- [x] Settings: connection, mock mode, game layers, director toggles, display.
- [x] PWA manifest, icons, service worker, offline shell, install prompt.
- [x] Thirteen reference screenshots archived with an index and a teardown.
- [x] Node smoke tests for the pure modules.

### Known gaps in v0.1

These are intentional, but they should be visible:

- **One save is loaded on startup.** Imports create new saves, but there is no save picker;
  the most recently updated save wins. Export is the portable format.
- **No redo/regenerate.** Undo rewinds; it does not keep the old take for comparison.
- **No swipe takes.** A turn has one narrator reply, not a carousel of alternatives.
- **No input history.** ↑/↓ in the composer is not wired.
- **No timeline or checkpoints.** The transcript is linear.
- **No level-up flow.** XP and level are displayed and can be changed by the director, but
  there is no quest-completion level-up card or skill/attribute picker.
- **No automatic summarisation.** The prompt uses a fixed history window plus the `recap`
  field.
- **No gallery, chapters, portraits, voices, backgrounds, or "Meanwhile…".** The `assets`
  store is reserved but unused.
- **No world library.** "Save World" as a separate concept does not exist yet.
- **Stop is simple.** It returns the message only if no narrator passage has landed.
- **The mock director does not implement the Chatty aside.** The prompt does; the mock does
  not.
- **No focus trap in drawers.** Escape closes them, but keyboard focus is not cycled.
- **No automated browser tests.** Verification is manual plus the Node smoke test.

---

## v0.2 — A better play loop (next)

The goal is to make the existing spine pleasant for a full session, not to add new content
types.

- [ ] **Redo / regenerate.** Keep the previous narrator take as a swipe; "What should change?"
      optional instruction. The state snapshot makes this a UI and storage problem, not a
      model problem.
- [ ] **Input history.** ↑/↓ in the composer when the box is empty; persist the last ~50
      player inputs per save.
- [ ] **Save library.** A drawer listing saves by world, turn, and updated time; new, load,
      duplicate, delete, rename. The stores already support it.
- [ ] **Check reroll / dismiss.** Let the player reroll a check card or dismiss a stuck one
      without corrupting the pending state.
- [ ] **Level-up flow.** Completing a quest opens a small card: choose a skill to rank up and
      an attribute point. Wire it to `applyDelta`.
- [ ] **Chatty director in mock mode.** Add asides to the demo beats so the toggle is
      visible offline.
- [ ] **Focus trap and keyboard polish.** Drawers, tab order, Escape, and a visible focus
      ring everywhere.
- [ ] **Autosave indicator.** A quiet "saved" mark in the top bar, plus a warning when
      IndexedDB is unavailable.
- [ ] **Better error recovery.** Retry the last request without losing the player's text;
      distinguish CORS, auth, rate limit, and malformed state.
- [ ] **More smoke tests.** Add tests for history trimming, imported-save hydration, and
      equipment slot changes.
- [ ] **Accessibility pass.** Contrast, reduced motion, screen-reader labels, and a keyboard
      path through the panel.

---

## v0.3 — Memory and branching (later)

The goal is to make a long story survivable and a choice reversible.

- [ ] **Summarisation.** When the transcript exceeds the history budget, summarise older
      turns into a compact memory block. Keep the recap and the summary separate: recap is
      the director's durable note; summary is the app's compression of the transcript.
- [ ] **Chapters.** Group narrator passages into scenes with a title and a one-line summary.
      Surface them in a panel; do not require a model call for every chapter.
- [ ] **Checkpoints.** Pin a turn; jump back to it; keep the old branch in storage.
- [ ] **Timeline.** A visual branch list with the ability to fork from a checkpoint. The
      message store needs a `parentId` or a branch key; hydrate old saves as a single branch.
- [ ] **Save World.** Separate world setup (title, premise, tone, opening) from progress, so
      a scenario can be restarted or shared without the transcript.
- [ ] **World import/export.** A small JSON format for a scenario, with a validator and a
      preview.
- [ ] **Token budget.** Estimate prompt size and warn or trim before the provider rejects it.

---

## v0.4 — Media and voices (later)

The goal is atmosphere, not a media manager.

- [ ] **Gallery.** Store images in the `assets` store, show them in a panel, set one as a
      story background with a dim slider. Local only; no quota theater.
- [ ] **Portraits.** Per-NPC images, optional, with a toggle. Use them in the panel, not in
      the reading column.
- [ ] **Character voices.** Assign a browser `speechSynthesis` voice per character; tap
      quoted dialogue to hear it. No cloud TTS.
- [ ] **Chapters panel.** Read-only scene list with jump links.
- [ ] **"Meanwhile…" cards.** The director suggests an off-screen POV; tapping it writes a
      short interlude and returns. This is a prompt mode plus a transcript card, not a new
      engine.
- [ ] **Background dim and typography controls.** More themes and a narrator font choice.

---

## v1.0 — Polish (later)

- [ ] Installable on iOS/Android with a tested offline first run.
- [ ] Import/export compatibility guarantees and a migration path for every schema change.
- [ ] Full keyboard and screen-reader pass.
- [ ] Performance pass on long transcripts (virtualise the feed if needed).
- [ ] A small scenario library: two or three original worlds that show different tones.
- [ ] Documentation for writing a world and a director prompt.
- [ ] A license decision.

---

## Not planned

- **Accounts, cloud sync, or a hosted backend.** The point is local ownership.
- **Multiplayer or shared live sessions.** The transcript is single-player.
- **A gallery quota or upload economy.** Media is local and optional.
- **Third-party analytics, ads, or tracking.** The app should work with the network off.
- **A general tabletop rules engine.** One d20, one modifier, one rank, one DC. Resist the
  urge to add stacked bonuses.
- **Silent fallback from a failed model call to the mock director.** A failure should be
  visible; the mock is a mode, not a mask.

---

## Design constraints for every release

1. The demo still runs offline with mock mode on.
2. The state block is still the only machine-readable contract.
3. The player can still edit the pack, quests, and character by hand.
4. A failed roll still complicates rather than blocks.
5. The app still has no runtime dependencies and no build step.
6. The service worker still never caches the model API.
7. The reference screenshots still do not ship in the app shell.


```

