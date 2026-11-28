# SlyPen teardown — what the reference actually does

This is the working notebook for MyPen's design. It is based on thirteen screenshots of
SlyPen.ai (see [`reference/`](reference/)) plus the product's own in-app documentation,
which is unusually explicit about its rules. The goal is not to clone SlyPen; it is to
understand which mechanics make an AI story feel like a *game* rather than a chat, and
which ones are product-specific polish we can ignore.

---

## 1. Product shape

SlyPen is a single-player, AI-directed interactive fiction app that runs as a mobile web
app. One "director" model (Aurora) narrates; the player controls one character. Around
the prose sits a lightweight tabletop RPG: attributes, skills, health, inventory,
quests, dice checks, levels, saves, and branching history.

The important structural decision: **the story is the main surface, and the game state
is a side panel.** You can play it as pure prose with every game layer switched off, or
turn on dice, stats, health, weather, trackers, and voices. The game systems are
optional lenses on the same transcript, not a separate mode.

Three surfaces:

1. **Story** — a single vertical feed of narrator passages, player turns, OOC asides,
   "Meanwhile…" cards, and check/level-up cards.
2. **Side panel** — Sheet / Pack / Quests on mobile-width screens, plus Gallery,
   Chapters, and Portraits. On desktop it is a persistent right column.
3. **Menu** — a full-height drawer for saves, world management, character, toggles,
   display settings, and the main menu.

---

## 2. The turn loop

A turn is:

1. Player writes an action, line of dialogue, or OOC note in the composer.
2. Send becomes Stop while the director writes.
3. The director streams a passage.
4. A quiet "bookkeeping" step updates the Pack and other trackers from the fiction.
5. The passage settles into the feed with per-message actions (edit, delete, pin,
   checkpoint, swipe between takes).
6. The composer shows the new time-of-day and turn number.

Notable details:

- **Stop is not cancel.** It throws away the half-written reply and hands the player's
  message back to the composer, ready to edit and resend. The turn is still spent.
- **Undo takes back the whole last turn**, not just the reply.
- **Redo/Regenerate** rerolls the same turn, optionally with a "What should change?"
  instruction.
- **Continue** nudges the story forward without typing. It is a toggle because some
  players find it cluttering.
- **Input history** with ↑/↓ when the box is empty.
- **OOC:** a message beginning with `OOC:` steps out of the story. The director answers
  directly, pauses the fiction, and then resumes. It is the escape hatch for canon
  corrections, recaps, tone changes, and rules questions.
- **Edits are canon.** Rewriting a passage by hand is free and instant; the story
  continues from the player's version. Editing the latest player message and pressing
  Refresh rerolls the reply and keeps the old one as a swipe; Send replaces it.
- **Delete rewinds.** Deleting a message removes it and everything after it, and cannot
  be undone.
- **Swipe takes.** A turn can have multiple saved versions; arrows cycle them.
- **Checkpoint / branch.** Bookmark a moment, jump back later, or fork a new path from
  the Timeline.

The feed is deliberately **not** a chat UI. There are no bubbles around narrator prose.
Player turns are set apart with a brass rule, a small `YOU` label, and italics. OOC
replies are bracketed and dim. This is the single biggest visual lesson: prose should
read like a book with marginalia, not like iMessage.

---

## 3. The story header

- Location breadcrumb: pin icon + "The Weathered Page café" + a truncated scene line.
- Time-of-day + turn counter: "Afternoon · Turn 1".
- Health bar: heart icon, `105/105`, and a segmented green bar.
- The panel repeats the location and time at its top.

The header is compact and stays out of the prose's way. Time and turn are always
visible, which makes the world feel like it is ticking.

---

## 4. The side panel

### Sheet

- **Identity card:** name, "Protagonist · Level 1", a short character description, and a
  "Describe your character" affordance.
- **Attributes:** STR / DEX / CON / INT / WIS / CHA, each with a score and a modifier
  (`14 +2`, `16 +3`, …). Editable.
- **Skills:** chips such as `Survival (WIS+3)`, `Perception (WIS+3)`,
  `Ranged Combat (DEX+2)`, `Aurora Reading (WIS+2)`. Skills rank 0–5; each rank adds +1.
- **Equipment:** mainhand, offhand, armor, head, trinket. Empty slots say `empty`.
- **XP** is shown as a number but explicitly *not* a progress bar. It is a pacing signal,
  not a currency. Levels come from completing quests, not from XP thresholds.

The sheet is readable at a glance and uses the same visual language as the prose: small
caps labels, brass accents, thin rules, no heavy cards.

### Pack

- Grouped items with a name, a one-line description, edit and delete affordances.
- `+ ADD ITEM` at the bottom.
- Items can be equipped by hand.
- The Pack is **the truth the director reads each turn**. If the prose and the Pack
  disagree, the Pack wins. The player can correct it by hand or with an OOC note.
- After every turn, a quiet bookkeeping step adds loot and removes used items. It is
  good but imperfect; manual edits always win.
- **Player removals stick.** Delete an item and the director is barred from sneaking it
  back for a stretch of turns, even if the prose mentions it. Re-adding it by hand lifts
  the bar instantly.
- An edit made while the director is mid-reply lands when the turn finishes.

This is the most interesting mechanic in the product. It treats the inventory as a
shared database with conflict resolution, not as prompt decoration.

### Quests

- Active and completed goals.
- The player can tick a quest off by hand; it is free and does not spend a turn.
- Completing a quest triggers a level-up card in the story feed: pick a new skill and
  place an attribute point.
- Empty state: "No quests yet. Explore the world."

### Gallery / Chapters / Portraits

- **Gallery:** upload images (10 MB quota in the reference), click to open a movable
  viewer, set one as the story background with a dim slider.
- **Chapters:** automatically gathered story beats; empty until the tale is old enough.
- **Portraits:** per-character images; toggle on/off. Used for character voices and
  visual identity.
- The gallery is mood-setting, not a game system. It is also the only place the product
  accepts user media.

---

## 5. Progression and dice

### The check

- `d20 + attribute modifier + skill rank` against a **hidden** difficulty.
- Only risky or audacious actions trigger a check; routine actions never do.
- Natural 20 always triumphs; natural 1 always goes memorably wrong.
- **Failure is fuel.** A failed check complicates the story; it never dead-ends it. The
  fun is in letting the dice bend the tale, not in passing every check.

### Growth

- Skills rank 0–5, +1 per rank to matching rolls.
- Skills used during a quest may rank up when the player levels.
- Attributes can rarely rise on their own after heavy use under pressure.
- Every 2 points in an attribute = +1 to its rolls.
- Growth is deliberately slow so the dice stay tense.
- Levels come from quests; XP is flavor.

The design keeps the math small enough to hold in your head: one d20, one modifier, one
rank, one hidden DC. That is the right level of crunch for a prose game.

---

## 6. Director controls ("Tune how Aurora plays")

These are the product's most valuable UX ideas, because they let the player shape the
AI's behavior without writing prompt engineering:

| Toggle | What it does |
|--------|--------------|
| **Don't Speak For Me** | Locks the director out of speaking, acting, or deciding for the player's character. Those moments wait for the player. |
| **Chatty Aurora** | Adds a brief aside at the end of a turn — the director reacting like a reader over your shoulder. |
| **Aurora Enhanced** | Deeper memory and finer detail; takes effect next turn. |
| **Continue Button** | Puts a Continue button beside the text box. |
| **Meanwhile** | Suggests other characters' points of view; tap one to cut away for a turn. |
| **Dice Rolls** | Optional chance layer; off for pure storytelling. |
| **Stats** | Show/hide attribute scores. Display only; stats keep working. |
| **Character Voices** | Assign a voice per character; tap quoted dialogue to hear it. |
| **Display** | Light mode, narrator font, text size and color, page color, and whether player replies sit apart in italics or blend into the prose. |
| **Background** | A gallery image behind the story with a dim slider. |
| **Trackers / Health Bar / Weather** | Optional HUD layers. |

The pattern: **every game layer is a toggle, and every toggle is explained in one
sentence of plain language.** The settings screen is a design document the player can
read.

---

## 7. Menu and saves

- **Save Game** — snapshot current progress.
- **Save World** — save the world setup (not progress) to a library, so you can start
  fresh any time.
- **Load Save** — reopen any saved game.
- **Restart scenario** — new playthrough from the saved opening; keeps the current one.
- **Timeline** — branching history.
- **Your Tale** — a collapsible recap of the story so far.
- **Your Character / Profile / Invite Friends.**
- **Game toggles:** Dice Rolls, Trackers, Stats, Health Bar, Weather.
- **Aurora toggles:** Don't Speak For Me, Chatty Aurora, Meanwhile, Character Voices.
- **Settings:** Display, Continue Button, Undo/Redo Confirmations, Report a Problem,
  Main Menu.

The separation of **Save Game** (progress) from **Save World** (setup) is smart: it lets
a player restart a scenario without losing the world they built, and share a world
without sharing a transcript.

---

## 8. What is genuinely good

1. **The prose is the product.** The UI gets out of the way; no chat bubbles, no avatars
   in the reading column.
2. **Game state is a side panel, not a modal.** You can glance at your sheet without
   leaving the story.
3. **The Pack is canonical and editable.** The AI proposes; the player disposes.
4. **Failure complicates instead of blocking.** The dice serve the story, not the other
   way around.
5. **OOC is a first-class channel.** It is the pressure valve for every AI-story failure
   mode: forgotten canon, wrong tone, a detail the model could not know.
6. **Every layer is optional.** Pure prose and full tabletop are the same app.
7. **Settings explain themselves.** Each toggle has a one-sentence rationale.
8. **Stop returns your message.** A small detail that respects the player's time.

## 9. What to change in MyPen

- **No quota theater.** The reference's 10 MB gallery quota is a hosting constraint, not
  a design goal. MyPen is local-first; media stays on-device.
- **No account, no invites, no profile gravity.** The core loop should work with zero
  network and zero sign-in.
- **A real save model from day one.** Saves should be files the player owns, not opaque
  rows behind a menu.
- **A visible state protocol.** The director's state updates should be inspectable and
  debuggable, not a black box. This is both a quality and a trust feature.
- **Checks should be explicit.** When the director calls for a roll, the app should show
  the check, roll it, and feed the result back. The model should never quietly roll its
  own dice.
- **Mobile first, desktop second.** The reference is a phone app that happens to work on
  desktop; MyPen should be the same.

---

## 10. Implications for the groundwork

The smallest honest slice that proves the concept:

1. A story feed with narrator prose, player turns, and OOC styling.
2. A director contract that returns **prose + a structured state delta**.
3. Persistent state: character, health, clock, inventory, quests, flags, recap.
4. A side panel with Sheet / Pack / Quests, all editable by hand.
5. A d20 check loop: director asks, app rolls, director resolves.
6. IndexedDB persistence, save export/import, and a restart.
7. A mock director so the whole thing runs offline with no key.
8. PWA shell: installable, offline, safe-area aware.

Everything else — gallery, voices, chapters, portraits, timeline, meanwhile, branching
swipes — is a later layer on the same spine. The spine is the state protocol.
