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
