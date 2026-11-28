# Map generation, world clock, and reveal rules

This is the design contract for MyPen's persistent world. Phase 2 implements the deterministic
continent generator, save-specific reveal journal, lazy POI metadata, world-pace scheduler,
Kenney auto-tilers, and parametric stamps alongside the existing React/TypeScript map runtime.
The shapes, thresholds, and side effects below remain authoritative. This file lives beside
[`ARCHITECTURE.md`](ARCHITECTURE.md); the engine's state protocol remains in
[`prompt-design.md`](prompt-design.md).

The governing rule: **the world graph is cheap, the tilemap is lazy.** Nodes always exist;
tiles exist only where a scene needs them.

---

## 1. World shape

A world has three durable layers:

| Layer | Contents | Generated | Persisted |
|-------|----------|-----------|-----------|
| **World Bible** | Seed, tone, factions, cosmology, campaign constraints | Upfront | Yes |
| **Macro POI graph** | Locations, edges, travel times, status, significance | Upfront | Yes |
| **Tier 3 tilemaps** | 2D tile grids for a point of interest | On demand | Yes |

The World Bible is never rewritten by tile hydration. It is the player-facing contract: place
names, geography, factions, and world tone stay coherent even if no map has been hydrated yet.

### Macro POI graph

Each POI is a lightweight node, safe to hold in state and send in a compact prompt summary:

```json
{
  "id": "marrow-bay",
  "name": "Marrow Bay",
  "kind": "town",
  "region": "saltmarch",
  "position": { "x": 128, "y": 64 },
  "status": "intact",
  "significance": { "score": 82, "band": "major" },
  "access": ["road", "boat"],
  "discovery": "charted",
  "travelMinutes": { "brass-kettle": 45, "embertown": 190 },
  "edges": [
    { "to": "brass-kettle", "road": true, "quality": "mud", "minutes": 45 },
    { "to": "embertown", "road": false, "quality": "rugged", "minutes": 190 }
  ],
  "hydrated": false,
  "mapVersion": 0
}
```

Unknown fields are ignored by validation. Hostile values fall back: status falls back to
`intact`, `discovery` falls back to `unknown`, and numeric clocks or coordinates are clamped
to their declared ranges.

### POI status is durable

World events mutate the graph even when a POI is unhydrated:

```json
{ "id": "embertown", "status": "burned_ruins", "event": "dragon_raid_004" }
```

Only Tier 3 tilemaps are deferred. A POI can become `burned_ruins`, `plagued`, `occupied`,
`flooded`, or `abandoned` with no tiles generated. Later hydration renders that status into
walls, loot, smoke, and encounter clues; it does not invent a different history.

`hydrated` records whether tiles exist, not whether the player knows the POI. They are separate
states and must not be merged.

---

## 2. Two-phase lazy generation

### Phase A — upfront graph

World creation produces the Bible and the macro graph. The graph is generated once from the
world seed and then only appended to by explicit world events.

The graph is always available to the director. It supplies:

- current and nearby locations,
- reachable routes and travel costs,
- POI status and significance,
- faction and discovery hints,
- named destinations for suggestions and journey prose.

Hydration is deliberately **not** part of this phase.

### Phase B — lazy tile hydration

Call the hydration duty `hydratePoi(poiId)` conceptually. It is invoked only when eligibility
resolves true.

```js
hydratePoi(poiId, { reason, clock, worldSpeed })
```

Eligibility:

1. the POI is the current starting area for the scene;
2. `poi.significance.band` is `major` and its score is at least `significantHydrationScore`;
3. the POI is within `travelRadiusMinutes <= 60` of the party's active POI on the graph;
4. it is already hydrated, in which case hydration refreshes tiles but never reseeds them.

Once hydrated, the tilemap is stable. Revisits use the stored `mapVersion`. A world event may
append a mutation to that map, but ordinary discovery and re-entry do not regenerate it.

### Deterministic hydration

Tiles come from a deterministic digest:

```text
seed = worldSeed + ":" + poiId + ":" + mapVersion
```

Given the same world seed, POI ID, and `mapVersion`, hydration returns the same layout. This
keeps saves inspectable and lets tests reproduce a map without a saved tile grid.

### Event mutation without hydration

A global event is written to the graph first:

```json
{
  "id": "dragon_raid_004",
  "at": "day 4 · 14:20",
  "poiId": "embertown",
  "type": "dragon_raid",
  "status": "burned_ruins",
  "reveal": "smoke plume"
}
```

If `embertown` is later hydrated, the tilemap reads `status: "burned_ruins"` and generates the
consequences. If it is never hydrated, the status still appears in the prompt and in reveal
levels. A dragon raid cannot unwrite itself by deleting a map.

---

## 3. World clock settings

Settings are world-level and persist with the save:

```json
{
  "worldPace": "standard",
  "stepsPerHour": 6,
  "maxMajorEventsPerWeek": 2
}
```

| Setting | Allowed values | Meaning |
|---------|----------------|---------|
| `worldPace` | `slow`, `standard`, `chaotic` | Time and event pressure policy |
| `stepsPerHour` | `1`–`60` | How many discrete world steps happen per in-world hour |
| `maxMajorEventsPerWeek` | `0`–`10` | Hard cap on `major` events injected per seven days |

`slow`, `standard`, and `chaotic` only change rates and thresholds; they never change the
turn protocol, clock units, or event cap semantics.

| Pace | Step weight | Major-event pressure |
|------|-------------|----------------------|
| `slow` | `0.75` | `0.5`, cooldown floor of three days |
| `standard` | `1` | `1` |
| `chaotic` | `1.5` | `2`, cooldown floor of one day |

The world advances in `stepsPerHour * worldPaceWeight` effective steps. The cap is absolute:
the scheduler never queues another event above `maxMajorEventsPerWeek` for a seven-day window,
even if a chaos event or a POI raid would qualify. Major events are still capped after lazy
hydration and after a POI mutation.

The clock remains the app's existing time authority: turn time advances by minutes, days roll
at midnight, and OOC turns do not advance the clock. World events append to this clock; they do
not replace it.

---

## 4. Universal reveal API

All world knowledge funnels through one function. Discoveries do not write bespoke flag logic.

```js
revealAtlas({
  targetIdOrCoords,
  level,          // "rumored" | "charted" | "explored"
  labelOverride,  // optional short display label
  radiusTiles = 0,
  revealRoad = false,
  reason          // "dream" | "smoke plume" | "tavern rumor" | "bought map" | "walking discovery" | ...
})
```

It resolves the target, applies one of the three reveal levels, optionally reveals connected
roads, and returns the applied result.

### Target resolution

- If the target is a POI ID or NPC/entity ID with a known POI, the operation updates that POI.
- If the target is a coordinate, the operation updates the nearest known atlas cell, or creates
  a lightweight `landmark` record when no POI is known.
- Unknown coordinates for rumors remain allowed: the cell is created with the supplied label.

### Levels

`rumored` is weak knowledge: `"???"` hides identity. Smoke plumes, dreams, and rumors use it.
`charted` is map knowledge: a name and route shape exist, but no tiles. Bought maps and graph
travel use it. `explored` is direct knowledge: the POI or tile has been seen. Walking discovery,
a completed journey, or hydrated access uses it.

Upgrade only:

```text
rumored → charted → explored
```

A weaker reveal never downgrades a stronger one. `explored` is not erased by a later rumor.
`"???"` is never applied to something already `charted` or `explored`.

### Roads

`revealRoad` reveals roads on edges between the target and known connected POIs. Road quality
and terrain remain unknown until `explored`; reveals expose presence, not safety.

### Journal and return

The call is idempotent. Same target and same or lower level means no duplicate journal entry.
It returns at least:

```json
{
  "targetId": "embertown",
  "level": "charted",
  "previousLevel": "rumored",
  "changed": true,
  "radiusTiles": 0,
  "revealedRoads": ["embertown→brass-kettle"],
  "reason": "tavern rumor",
  "journaledAt": "day 2 · 19:40"
}
```

Every reason — dreams, smoke plumes, tavern rumors, bought maps, and walking discovery — uses
this API. Later UI renders one atlas legend from the journal; it does not interpret reasons
independently.

---

## 5. Director and state boundaries

The GM does not draw the map or invent coordinates. It may name a POI already present in the
macro graph, request a reveal, or mutate a POI status through an event. If the model supplies
an unknown target, the app creates a landmark from the supplied label and marks the reveal level
weakly, rather than trusting a coordinate as canon.

Any later delta supporting these features is documented in
[`prompt-design.md`](prompt-design.md) in the same change. Until then, these rules are the
architecture contract and no `revealAtlas` delta exists in the director protocol.