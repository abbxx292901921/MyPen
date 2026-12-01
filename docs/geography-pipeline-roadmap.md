# Geography-First World Generation: Agent Implementation Roadmap

**Status:** active implementation handoff  
**Updated:** 2026-12-01  
**Audience:** coding agents starting without prior chat context

This is the authoritative execution plan for replacing MyPen's route-first map planner with a
canonical, geography-first pipeline. Read the repository root `AGENTS.md` first. The older
`docs/roadmap.md`, `docs/architecture.md`, and `docs/mapgenerationrules.md` contain useful general
contracts, but they do **not** describe this implementation sequence.

---

## 1. Current repository state

- Repository: `https://github.com/abbxx292901921/MyPen.git`
- Branch: `main`
- Last committed/pushed checkpoint at the time of writing: **`fad0bcd`**
  (`Separate chunk inspection from travel and test hazard repetition`)
- Dev server commonly runs at `http://localhost:3000/`; do not assume it is running.
- `src/engine/geography.ts`: **not created yet**
- `src/engine/geography.test.ts`: **not created yet**
- `src/engine/types.ts`: **has uncommitted preliminary geography types**. Inspect and preserve this
  work; do not restore or overwrite the file blindly.

The preliminary types add:

- `GeoSide`, `GeoCell`, `GeoWaypoint`, `GeoBoundaryProfile`, and `GeoRouteCrossing`
- `GeographicalPoi`, `GeographicalRoute`, and `GeographicalData`
- `WorldDefinition.geographicalData`
- `ChunkMetadata.boundaries`, `boundaryProfiles`, `localSpline`, and `crossings`
- `EdgeExit.boundaryId` and `IOGate.boundaryId`

These types are a starting point, not evidence that the generator exists.

### Already completed and committed

Do not redo or regress these changes:

- Procedural roofs and three-tile-wide main paths.
- Deliberate settlement waterways and terrain-aware route obstacles.
- Unified bridge rendering rather than path/water tile meshing.
- Cave water contained by rock banks.
- Player-centered cave/dungeon vignette.
- Traps retrigger on tile entry; health clamps at zero with no death loop yet.
- Read-only devmap chunk previews; **Travel here** is the explicit warp action.
- City districts, cave/dungeon greybox content, ordered route chunks, and compatibility graphs.

### Verification baseline

The full suite previously passed 50/50 before the added hazard regression; the targeted increment 7
suite subsequently passed 8/8, including repeated hazard damage. TypeScript and production builds
passed at commit `fad0bcd`. Re-run the baseline before making claims about the current uncommitted
state.

---

## 2. Canonical architecture

The generation hierarchy is:

```text
optional LLM/high-level directive
        ↓
canonical GeographicalData
        ↓
geographic POI placement
        ↓
MST + loops macro topology
        ↓
terrain-weighted A* route geometry and crossings
        ↓
ordered playable chunks + exact shared boundary contracts
        ↓
local tile maps and structures
        ↓
existing city/cave/dungeon content and optional narrative population
```

### Source-of-truth rules

- **`GeographicalData` is authoritative** for physical geography, POI cells, macro routes, route
  waypoints, crossings, and canonical chunk assignments.
- `WorldGeographySpec` is an optional high-level directive/compatibility input, not the canonical
  physical model.
- `continentGrid` is the **25×16 player-atlas projection** of the full geography.
- `chunkAtlas`, `chunkGraph`, and `regionBiomeGrid` are compatibility/inspection projections.
- Individual route `MapPlan`s consume canonical geometry and contracts; they must not independently
  invent conflicting macro geography.
- Existing settlement/interior plans and narrative IDs remain stable unless replacement is strictly
  necessary.

### Topology versus geometry

These are separate decisions:

1. **Topology:** MST selects guaranteed POI connections; a small number of loop edges adds route
   choice; meaningful dead ends add destinations.
2. **Geometry:** terrain-weighted A* determines the actual contiguous road path, elevations, and
   bridge/ford crossings.

Do not replace one with straight-line versions of the other.

---

## 3. Non-negotiable requirements

- Full geography is exactly **100×80 cells**.
- Player atlas frame is exactly **25×16 cells**, covering **1/20 of the full geographic area**.
- Generation is deterministic for the same world seed and inputs.
- Offline generation is complete without an LLM.
- Physical geography exists **before** POI placement and route topology.
- Mountains form continuous ranges; waterways follow valleys/downhill flow; lakes occupy basins.
- POIs use geographic placement rules and record placement reasons.
- All public POIs are connected by an MST; add 1–2 sensible loop routes where the graph permits.
- Route paths record contiguous waypoints, elevations, costs, and exact water crossings.
- Shared chunk edges carry identical boundary contracts on both sides.
- Contracts include road center/width, water center/width/flow, elevation, biome, and crossing kind.
- Multiple contracted gates may share a compass side; use boundary IDs rather than overwriting by
  side alone.
- Roads remain three tiles wide and bridges remain unified structures.
- Devmap has separate **Geography** and **Route Graph** views.
- Inspecting a devmap location never moves the player.
- Hollow Hour can be rebuilt in place while preserving save progress.
- Terrain-locked custom worlds remain unchanged unless the user explicitly requests migration.
- Preserve campaign IDs, `startingMapId`, saves, PWA behavior, assets, and existing demo identity.
- Wild skeleton hostility/allied-guild mechanics remain deferred.

---

## 4. Agent execution protocol

Work in small, durable vertical slices:

1. Inspect only the files needed for the current step.
2. Write the implementation and its focused tests.
3. Run the focused tests and TypeScript.
4. Fix failures before expanding scope.
5. Report exact files changed and test results.
6. Commit only a verified, coherent checkpoint when repository workflow permits.

Do not:

- substitute planning narration for file edits;
- launch a broad background agent for the entire roadmap;
- rewrite unrelated systems;
- weaken existing tests to make a redesign pass;
- claim a file or test exists without a tool result proving it;
- silently regenerate terrain-locked custom maps or existing saves.

Keep this document's checkboxes and current-state section updated after each verified checkpoint.

---

## 5. Step-by-step implementation

### Step 0 — Establish a clean baseline

**Files:** working tree only

- Run `git status --short` and inspect `git diff -- src/engine/types.ts`.
- Preserve the preliminary types unless a focused correction is needed.
- Run the current tests and TypeScript before integration.

**Done when:** the baseline result is known and unrelated failures are distinguished from geography
regressions.

### Step 1 — Physical geography foundation

**Create:** `src/engine/geography.ts`, `src/engine/geography.test.ts`

Export at minimum:

```ts
export const GEOGRAPHY_WIDTH = 100;
export const GEOGRAPHY_HEIGHT = 80;
export function buildGeographicalWorld(world: WorldDefinition): WorldDefinition;
```

Implement the physical stage with small pure helpers:

- seeded low-frequency/value noise;
- explicit continuous mountain ridges and valleys;
- height and moisture fields;
- biome and atlas-terrain fields;
- lowest-neighbor flow direction and flow accumulation;
- continuous rivers/tributaries;
- lakes only in local depressions/basins;
- deterministic atlas-frame scoring and selection.

A bounded materialized 100×80 grid is acceptable; a virtual infinite field is not required.

**Focused tests:**

- same input produces deeply equal output;
- dimensions and 1/20 atlas-frame area are exact;
- recorded river steps have non-increasing elevation;
- lakes are local basins rather than arbitrary isolated water rolls.

**Done when:** the new focused tests pass and `npm run lint` is clean.

### Step 2 — Geographic POI placement and atlas projection

- Place all existing atlas nodes at unique suitable cells inside the selected frame.
- Cities/towns prefer gentle land near significant water.
- Dungeons/caves/landmarks prefer high elevations, cliffs, or mountain interiors.
- Preserve IDs, names, kinds, visibility, map IDs, lore, services, and narrative roles.
- Record `placementReason` and related `waterId` where applicable.
- Update `AtlasNode.x/y` using `gridToAtlasCoords(localX, localY)`.
- Build the cropped `continentGrid` from canonical fields.

**Coordinate warning:** `AtlasNode.x/y` use logical **0..1000 / 0..640** coordinates. The atlas canvas
is 1600×1024, but canvas pixels are not the logical SVG/grid coordinates. Use existing continent
helpers instead of inventing a conversion.

**Done when:** POI tests prove valid unique placement, stable identity, and correct atlas projection.

### Step 3 — MST + loop macro topology

- Consider public POIs; do not require director-only interior/vault nodes to join the public MST.
- Score candidate edges with distance plus sampled slope and water-crossing cost.
- Build an MST, then add 1–2 cheap non-tree loop edges where possible.
- Preserve matching existing route definitions by unordered endpoint pair, including IDs, names,
  event tables, biome, secret status, and `mapPlanId` where practical.
- Create compatible `RouteDefinition`s for new selected connections.

**Done when:** every public POI is connected, loop count is bounded, and preserved route metadata is
covered by tests.

### Step 4 — Terrain-weighted A* and crossing detection

- Run deterministic A* for every selected macro connection.
- Four-direction movement is acceptable and simplifies contiguous rasterization.
- Constrain routes to the atlas frame so the player-atlas road projection remains continuous.
- Penalize slope/mountain terrain and heavily penalize lakes; permit narrow river crossings.
- Record full-grid `GeoWaypoint`s with elevation and total path cost.
- Group contiguous water cells into exact crossing records.
- Assign stable crossing and water IDs; classify `bridge` versus `ford` deterministically.
- Convert the path to frame-local `RouteDefinition.gridPath` and stamp atlas roads from that path.

**Done when:** every route is contiguous, reaches its endpoints, and every traversed water cell is
covered by a crossing marker.

### Step 5 — Ordered playable chunks and reciprocal maps

- Slice each full route path into contiguous inclusive segments sharing boundary cells.
- First segment includes the source POI cell; last includes the destination POI cell.
- Choose a sensible chunk count from path length without duplicating zero-length segments.
- Set `orderIndex`, `chainLength`, `routeId`, and frame-local `cells` consistently.
- Keep route map width/height at or below 200 tiles.
- Preserve non-route `MapPlan`s and `startingMapId`.
- Remove obsolete old route plans/exits only after their replacements are ready.
- Wire settlement → route chunks → settlement with reciprocal exits and valid inward spawn points.
- Preserve compatible old route POIs/secrets and add mileposts/rest landmarks where useful.

**Done when:** route coverage tests pass and every generated local route map passes
`verifyMapReachability`.

### Step 6 — Exact shared boundary contracts

For every route-to-route shared edge:

- Create one stable `GeoBoundaryProfile` ID.
- Attach deeply equal profile data to both chunks.
- Use `EdgeExit.boundaryId` and `ChunkMetadata.boundaryProfiles` for unambiguous lookup.
- Populate primary `boundaries[side]` where useful, but do not let multiple gates on one side erase
  each other.
- Store normalized road center and width `3` on the shared profile.
- Derive both maps' gate positions from that same normalized center with sensible map-dimension
  clamps.
- Include optional water center/width/flow, elevation, biome theme, and crossing kind.
- Attach endpoint contracts where practical.
- Record tile-space `localSpline` and chunk-owned crossing centers for local generation.

**Done when:** tests match contracts by `boundaryId`, prove deep equality across adjacent chunks,
and validate reciprocal exits/spawns and gate-center consistency.

### Step 7 — Demo and architect integration

**Files:** `src/engine/demoWorld.ts`, `src/engine/architect.ts`

- Run `buildGeographicalWorld` **before** `expandWorldChunkContent` for Hollow Hour.
- Apply the same ordering to seeded and AI-designed architect worlds.
- Preserve the existing subsequent `buildWorldChunkGraphAndRegionBiomeGrid` projection step.
- Do not apply canonical regeneration to terrain-locked custom worlds.
- `buildGeographicalWorld` should return the original object unchanged for locked custom terrain.
- Preserve Hollow Hour's in-place rebuild behavior in `useMyPenWorkspace.ts`; do not reset unrelated
  save progress.

**Done when:** Hollow Hour, staged architect, seeded generation, and custom-lock tests pass.

### Step 8 — Compatibility with chunk/content expansion

**Files:** `src/engine/chunkGen.ts`, `src/engine/worldExpansion.ts`, `src/engine/worldGraph.ts`

- Clone and retain `boundaries`, `boundaryProfiles`, `localSpline`, `crossings`, and `boundaryId`.
- Do not run legacy random gate variation on canonical contracted exits.
- Do not replace canonical route cells/water profiles with legacy random derivations.
- Continue including newly added city districts, cliff spurs, caves, and dungeons in the atlas.
- Preserve meaningful dead-end content and parent-chunk relationships.
- Keep compatibility graph gates reciprocal.

**Existing regression expectations:** Hollow Hour must retain a multi-chunk waterfront city, cave,
child dungeon, multiple route templates, water and mountain route influences, and a `dead_end`
chunk.

**Done when:** `src/engine/increment7.test.ts` passes without weakened assertions.

### Step 9 — Local tile-map contract consumption

**File:** `src/engine/tileMapGen.ts`

- Use `chunk.localSpline` when present rather than discarding it for an unrelated local route.
- Resolve each exit's contract with `boundaryId`.
- Stamp exact three-wide gate approaches from the shared road center.
- Apply shared water center/width/flow and elevation data where present.
- Preserve continuous bridge decks and dry abutments.
- Keep obstacles, roofs, caves, hazards, and local POIs reachable.
- Legacy plans without canonical metadata retain their fallback behavior.

**Done when:** generated tile maps satisfy contract measurements and all route/interior reachability
tests pass.

### Step 10 — Import/export sanitation and persistence

**File:** `src/engine/security.ts`

- Sanitize and preserve `WorldDefinition.geographicalData`.
- Preserve new chunk metadata and exit/gate boundary IDs.
- Validate full-geography dimensions as 100×80 and atlas-frame dimensions as 25×16.
- Bound arrays, strings, route counts, and numeric values; do not blindly cast imported JSON.
- Keep route `gridPath` in frame-local 25×16 coordinates and geography waypoints in full 100×80
  coordinates.
- Preserve older worlds that have no `geographicalData` using legacy fallbacks.
- Add world export/import round-trip tests for canonical data and malformed-input handling.

**Done when:** round trips retain contracts/splines/crossings and hostile or malformed values are
clamped or rejected safely.

### Step 11 — Separate Geography and Route Graph devmap views

**File:** `src/components/DeveloperChunkMap.tsx`

- Add explicit **Geography** and **Route Graph** tabs/views.
- Geography reads canonical full-field terrain/height/water, displays the atlas frame, and shows
  geographic POIs.
- Route Graph displays playable chunk nodes, reciprocal gates, ordered routes, and secrets clearly.
- Selected details expose elevation, crossing, route order, and boundary-contract information.
- Clicking a location calls `onOpenPlan` only; `MapStudio.tsx` already owns read-only preview and
  explicit travel.
- Fall back to `planWorldChunks` for legacy worlds without `geographicalData`.
- Preserve `data-testid="developer-chunk-map"` and provide `data-testid="chunk-cell"` on clickable
  chunk/POI entries for existing DOM checks.

**Done when:** DOM checks confirm both views render, preview opens, player save position does not
change, and explicit travel still works.

### Step 12 — Full verification and checkpoint

Run:

```bash
npx tsx --test src/engine/geography.test.ts
npm test
npm run lint
npm run build
```

Then, if a dev server is available:

- Use browser JavaScript/DOM measurements to inspect the two devmap views.
- Check console errors.
- Measure canvas tile/gate/bridge behavior where useful.
- Confirm preview versus travel behavior.
- Follow root `AGENTS.md`: no screenshots or raw PNG reads; use Brave through `browse` for web
  automation and do not use in-app browser tools without explicit user authorization.

**Done when:** all checks pass, the working diff is reviewed, and a coherent commit can be made and
pushed according to the user's workflow.

---

## 6. Key file map

| File | Responsibility in this work |
|---|---|
| `src/engine/geography.ts` | New canonical physical geography, POI, macro route, chunk, and contract engine |
| `src/engine/geography.test.ts` | Focused determinism/topology/geometry/contract tests |
| `src/engine/types.ts` | Canonical and compatibility data types; preliminary uncommitted changes exist |
| `src/engine/demoWorld.ts` | Hollow Hour integration while preserving campaign identity |
| `src/engine/architect.ts` | AI-designed/seeded integration; custom locked maps remain legacy |
| `src/engine/tileMapGen.ts` | Local spline and boundary-contract consumption |
| `src/engine/chunkGen.ts` | Legacy fallback and canonical-metadata-safe atlas projection |
| `src/engine/continentGen.ts` | Atlas dimensions, coordinate helpers, high-level directive compatibility |
| `src/engine/worldExpansion.ts` | Existing city districts and cave/dungeon/dead-end content |
| `src/engine/worldGraph.ts` | Derived compatibility graph and region biome grid |
| `src/components/DeveloperChunkMap.tsx` | Geography and Route Graph inspection views |
| `src/components/MapStudio.tsx` | Existing read-only preview and explicit travel behavior |
| `src/components/TileMapCanvas.tsx` | Existing bridge/water/roof/cave rendering; preserve behavior |
| `src/engine/security.ts` | World import/export sanitation and canonical persistence |
| `src/hooks/useMyPenWorkspace.ts` | In-place Hollow Hour rebuild with progress preservation |
| `src/engine/increment7.test.ts` | Existing terrain/path/water/hazard/chunk regression coverage |

---

## 7. Fresh-session handoff prompt

A new coding session can start with:

> Read `AGENTS.md` and `docs/geography-pipeline-roadmap.md`. Inspect the current git state and the
> roadmap's checked-off steps. Continue at the first incomplete step using the document's
> edit-test-checkpoint protocol. Preserve uncommitted work and terrain-locked custom worlds. Do not
> return another high-level plan; implement the next vertical slice and report exact files and test
> results.

---

## 8. Completion log

- [ ] Step 0 — Baseline established
- [ ] Step 1 — Physical geography foundation
- [ ] Step 2 — Geographic POI placement and atlas projection
- [ ] Step 3 — MST + loop macro topology
- [ ] Step 4 — Terrain-weighted A* and crossings
- [ ] Step 5 — Ordered playable chunks and reciprocal maps
- [ ] Step 6 — Exact shared boundary contracts
- [ ] Step 7 — Demo and architect integration
- [ ] Step 8 — Chunk/content compatibility
- [ ] Step 9 — Local tile-map contract consumption
- [ ] Step 10 — Import/export persistence
- [ ] Step 11 — Separate devmap views
- [ ] Step 12 — Full verification and checkpoint
