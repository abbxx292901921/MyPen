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
