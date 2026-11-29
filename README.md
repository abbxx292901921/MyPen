# MyPen × Aurora

A local-first literary interactive fiction PWA featuring **Aurora** (the World Director), D&D 5e-accurate rules & d20 resolution, layered regional cartography, walkable Canvas 2D tile maps with building interiors, sub-floor dungeon chambers, and deterministic off-road pocket maps, editable linked lore with separate Director secrets, a multi-slot Save Library, narrative & optional tactical encounters, and a resumable 7-stage World Architect.

## Run, Test & Build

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
- **Regional Atlas (`Map` / `Split`)**: Renders a native `1600×1024` smoothed Kenney `mapPack_spritesheet.png` auto-tiled continent canvas (with multi-biome inner/outer transitions, roguelite tree stamps, ocean ripples, mythic deep-water sea creatures, and Kenney map pins) underneath a clean SVG overlay (routes, static non-draggable pins with de-overlapped labels, compass rose, league scale bar, and drifting atmospheric particles). Use **Focus Pin / Fit Chart** to zoom on mobile/small panes, toggle **Map Key** for the legend, **Director Secrets** to inspect hidden lore/nodes, **Atlas Skin** for optional local artwork, or **Sandbox Editor** to paint terrain/roads/landmarks/POIs, export/import `mypen-custom-map` JSON, and click **Start Campaign on This Map**.
- **Walkable Tile Map**: Uses Kenney `roguelikeSheet_transparent.png` terrain/building/ruin auto-tiles and layered `roguelikeChar_transparent.png` paper-doll sprites reflecting your customized protagonist & equipped gear (with viewport culling and a compact route minimap for 100:1 inter-city roads with secret off-road spurs). Move with **WASD / Arrow keys**, the on-screen touch **D-pad**, or click/tap tiles. Walk onto or stand beside doors (`E` or the context button) to enter interiors and sub-floor layers such as `Seawall Cistern — Sub-Floor`.
- **Nearby POIs & Lore**: Walking beside a point of interest or hidden spur reveals its description, persists secret discoveries, and surfaces any linked **Public Lore** (Director secrets remain hidden unless **Director Secrets** is enabled).
- **Route Journeys & Fast Travel**: Choose **Walk Route Map**, **Journey on Atlas**, or **Fast Travel**. Significant road events surface real **Active Encounters** mid-route—including on Fast Travel—rather than silently teleporting past danger. Use **Look around**, **Step off the road** (deterministic seeded pocket map), and **Make camp** (`+2 HP`, `+60m`).

### Narrative & Optional Tactical Encounters
- Route hazards and Aurora `<state>` `delta.encounter` updates create structured `EncounterRecord` entries (`title`, `participants`, `locationId`, `stakes`, `initialState`, `outcome`, `notes`).
- Resolve encounters narratively (**Resolve**, **Avoid**, **Make Camp**, or **Ask Aurora**), or enable **Tactical Grid Encounters** in **Settings** to open the Pokémon-inspired 7×5 tactical resolver using the same `EncounterRecord` and 5e d20 math. Returning to narrative keeps the encounter canon intact.

### Sheet, Pack, Quests, Editable Lore & Save Library
- **Sheet**: Customize your protagonist's layered Kenney `roguelikeChar_transparent.png` paper doll (body, pants, armor, head, weapon, shield with **Randomize** / **Reset**), edit 5e attributes, skills, and gear slots, or upload an optional local portrait; create, edit, or remove **Cast NPCs** rendered with deterministic Kenney paper dolls.
- **Lore**: Create, edit, and delete lore entries, link/unlink Atlas map pins and related lore, and maintain separate `publicText` vs. `directorSecret` fields.
- **Save Library (`Menu`)**: Switch slots, start fresh runs per world, duplicate branches, rename atomically, and delete inactive slots (active slot deletion is blocked).
- **7-Stage World Architect (`Menu`)**: Supports three clean New World map modes on the shared auto-tiler and World Graph:
  1. **AI-Designed World (Default)**: No seed required — Aurora authors high-level `WorldGeographySpec` (`coastlineProfile`, `biomeZones`, `mountainRanges`, `roads`, `pois`) which the deterministic rasterizer converts to a continent grid and lazily hydrated settlement maps.
  2. **Seeded Procedural**: Reproducible geography generated from an optional `worldSeed` (blank by default).
  3. **Custom Map**: Paint terrain, roads, landmarks, and POIs on the 25×16 Kenney continent grid, export/import `mypen-custom-map` JSON, and launch immediately or generate story/quests on top of your locked terrain (`terrainLocked: true`).

## Export & Import Formats

All JSON imports are schema-validated, HTML-escaped on render, stripped of credentials, clamped to safe bounds, and committed atomically to IndexedDB (`mypen` v2). Custom painted continents can also be exported/imported directly via **Sandbox Editor** or the **World Architect** Custom Map painter using `"format": "mypen-custom-map"`.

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
