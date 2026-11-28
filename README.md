# MyPen × Aurora

A local-first literary interactive fiction PWA featuring **Aurora** (the World Director), D&D 5e-accurate rules & d20 resolution, layered regional cartography, walkable Canvas 2D tile maps with building interiors, sub-floor dungeon chambers, and deterministic off-road pocket maps, editable linked lore with separate Director secrets, a multi-slot Save Library, narrative & optional tactical encounters, and a resumable 7-stage World Architect.

## Run, Test & Build

The canonical repository is `abbxx292901921/MyPen`. Pushes to `main` run tests, type-check, build with the `/MyPen/` base path, and deploy `dist/` to GitHub Pages at `https://abbxx292901921.github.io/MyPen/`.

```bash
npm install
npm run dev      # Starts Vite dev server on http://localhost:3000
npm test         # Runs pure engine unit tests via tsx --test
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production bundle in dist/ + dist/sw-assets.json
npm run preview  # Serves production dist/ locally
```

## Provider Setup

Open **Settings** (or click the active provider badge in the header) to configure **Aurora**:

1. **Offline Demo (Default)** — Deterministic local Aurora director with zero network calls or API keys.
2. **NVIDIA NIM** (`https://integrate.api.nvidia.com/v1`) — OpenAI-compatible inference; enter your Bearer API key, click **Fetch Models** or enter a model ID, and run **Test Connection**.
3. **OpenRouter** (`https://openrouter.ai/api/v1`) — OpenAI-compatible multi-model gateway with browser CORS support.
4. **Custom OpenAI-Compatible** (`http://localhost:11434/v1` default) — Any local or remote OpenAI-compatible server (Ollama, LM Studio, vLLM); API key is optional.

- Live turns and Live **World Architect** stages report exact HTTP/CORS/auth/model errors and **never silently fall back** to offline generation. Switch explicitly to **Offline Demo** or **Offline Deterministic** when you want offline mode.
- API keys stay in browser `localStorage` (`mypen.settings`) on your device and are automatically stripped from exported JSON bundles and endpoint URLs.

## Controls & Features

### Story & Checks
- **Story Composer**: Write actions or dialogue; press **Enter** to send (**Shift+Enter** for a newline).
- **OOC Directives**: Prefix a message with `OOC:` to ask Aurora questions or request state clarifications without advancing the in-world clock.
- **d20 Checks & Undo**: When Aurora requests a 5e ability/skill check, click the d20 roll button on the check card. Use **Stop** to cancel an in-flight response or **Undo Last Turn** to restore the snapshot prior to the last beat.

### Atlas, Walkable Tile Maps & Dungeon Layers
- **Phase 2 Generation Preview (`Menu → Asset Debug`)**: Seeded Kenney regional continent with hidden/rumored/charted/explored fog and pulsing `???` pins, plus an intact/ruined tavern-town toggle, auto-tiled RPG terrain, sprite-based characters/creatures, and a live door/open-space audit. World Architect Stage 1 includes persistent **World Pace**, **Steps per Hour**, and **Major Events per Week** controls.
- **Regional Atlas (`Map` / `Split`)**: Hand-charted coastline, bathymetry, terrain motifs, settlement tier icons (`town`, `settlement`, `dungeon`), distinct route lines (known roads, rumored dashed tracks, active teal/brass journey paths), fog/uncharted treatments, compass rose, and league scale bar. Use **Focus Pin / Fit Chart** to zoom into the active pin on mobile/small panes, toggle **Map Key** for the legend, or use the quick-select strip below the chart. Toggle **Director Secrets** to inspect hidden/director-only lore and nodes, **Move Pins** to reposition pins, or **Atlas Skin** to attach a local PNG/JPEG/WebP map background (edits increment `world.version`).
- **Walkable Tile Map**: Move with **WASD / Arrow keys**, the on-screen touch **D-pad**, or click/tap tiles. Walk onto or stand beside doors (`E` or the context button) to enter interiors and sub-floor layers such as `Seawall Cistern — Sub-Floor` (`interior-stone` chamber layout).
- **Nearby POIs & Lore**: Walking beside a point of interest displays its description and any linked **Public Lore** (Director secrets remain hidden unless **Director Secrets** is enabled).
- **Route Journeys & Fast Travel**: Choose **Walk Route Map**, **Journey on Atlas**, or **Fast Travel**. Significant road events surface real **Active Encounters** mid-route—including on Fast Travel—rather than silently teleporting past danger. Use **Look around**, **Step off the road** (deterministic seeded pocket map), and **Make camp** (`+2 HP`, `+60m`).

### Narrative & Optional Tactical Encounters
- Route hazards and Aurora `<state>` `delta.encounter` updates create structured `EncounterRecord` entries (`title`, `participants`, `locationId`, `stakes`, `initialState`, `outcome`, `notes`).
- Resolve encounters narratively (**Resolve**, **Avoid**, **Make Camp**, or **Ask Aurora**), or enable **Tactical Grid Encounters** in **Settings** to open the Pokémon-inspired 7×5 tactical resolver using the same `EncounterRecord` and 5e d20 math. Returning to narrative keeps the encounter canon intact.

### Sheet, Pack, Quests, Editable Lore & Save Library
- **Sheet**: Edit protagonist 5e attributes, skills, gear slots, and upload an optional local portrait; create, edit, or remove **Cast NPCs** with optional portraits.
- **Lore**: Create, edit, and delete lore entries, link/unlink Atlas map pins and related lore, and maintain separate `publicText` vs. `directorSecret` fields.
- **Save Library (`Menu`)**: Switch slots, start fresh runs per world, duplicate branches, rename atomically, and delete inactive slots (active slot deletion is blocked).
- **7-Stage World Architect (`Menu`)**: Build custom worlds step-by-step in Live or explicit Offline mode, review and inline-edit generated seed/bible/atlas/routes/quests/lore in **Stage 5**, optionally record art direction or attach local cartographic artwork in **Stage 6**, edit opening prose in **Stage 7**, and canonize.

## Export & Import Formats

All JSON imports are schema-validated, HTML-escaped on render, stripped of credentials, clamped to safe bounds, and committed atomically to IndexedDB (`mypen` v2).

### 1. Save Bundle (`"format": "mypen-bundle"` or `"mypen-save"`)
Exported via **Menu → Export Save JSON**.
```json
{
  "format": "mypen-bundle",
  "exportedAt": "2026-11-26T00:00:00.000Z",
  "world": { "...canonical WorldDefinition..." },
  "save": { "...SaveProgress with quests, inventory, npcs, activeEncounter..." },
  "messages": [{ "id": "...", "role": "narrator", "text": "...", "createdAt": 1 }],
  "settingsSnapshot": { "preset": "offline", "apiKey": "" }
}
```

### 2. Canonical World (`"format": "mypen-world"`)
Exported via **Menu → Export World JSON**. Preserves `version`, `atlasNodes`, `routes` (including `eventTable[].kind` and `peaceful`), `mapPlans` (including `pois[].kind` and all `BiomeId`s), `lore`, `npcTemplates`, and `questTemplates`.
```json
{
  "format": "mypen-world",
  "exportedAt": "2026-11-26T00:00:00.000Z",
  "world": {
    "id": "the-hollow-hour",
    "version": 1,
    "title": "The Hollow Hour",
    "atlasNodes": [],
    "routes": [],
    "mapPlans": {},
    "lore": [],
    "npcTemplates": [],
    "questTemplates": []
  }
}
```

### 3. Character / NPC JSON (with Import Field Mapping & Optional Portrait)
Any JSON object with a non-empty `name` (or `protagonist.name`) opens the **Field Mapping** preview before confirming, letting you target **Protagonist Sheet** or **Cast NPC**, adjust `name`, `role`/`archetype`, `pronouns`, `race`, `background`, `level`, `attitude`, and `description`/`note`, and attach an optional PNG/JPEG/WebP portrait (`<= 4 MB`).

```json
{
  "kind": "npc",
  "name": "Captain Orin",
  "role": "Harbor Pilot",
  "attitude": "guarded",
  "note": "Knows which sluice gates flood at high tide.",
  "attributes": { "str": 12, "dex": 14, "con": 13, "int": 11, "wis": 15, "cha": 10 },
  "skills": [{ "name": "Perception", "attr": "wis", "rank": 2 }],
  "inventory": [{ "name": "Brass Spyglass", "slot": null, "qty": 1 }]
}
```

## Honest Scope Notes

- All persistence lives in browser IndexedDB (`mypen` v2) and `localStorage` (`mypen.settings`). Export backups regularly or grant **Persistent Storage** to protect against browser eviction.
- Live LLM streaming runs directly from the browser to the configured OpenAI-compatible endpoint (`CORS` support required by the endpoint).
- Stage 6 Cartographic Frame is an honest local adapter (art direction note + optional local image upload); it does not perform synthetic AI image generation.
