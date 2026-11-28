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
