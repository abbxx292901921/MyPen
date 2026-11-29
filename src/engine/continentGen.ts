import { GENERATOR_VERSION } from "./config";
import { planSettlementBuildings, themeForBiome } from "./prefabs";
import { cleanText, clampInt, clampNum, slugify } from "./security";
import { hashString, mulberry32 } from "./tileMapGen";
import type {
  AtlasNode,
  AtlasNodeKind,
  AtlasNodeVisibility,
  BiomeId,
  ContinentGridData,
  ContinentLandmark,
  ContinentTerrain,
  EdgeExit,
  LandmarkStampKind,
  LoreEntry,
  MapPlan,
  NpcRecord,
  RouteDefinition,
  RouteEventSpec,
  WorldDefinition,
  WorldGeographyBiomeZone,
  WorldGeographyMountainRange,
  WorldGeographyPoiSpec,
  WorldGeographyRoadSpec,
  WorldGeographySpec,
} from "./types";

export const CONTINENT_WIDTH = 25;
export const CONTINENT_HEIGHT = 16;
export const CONTINENT_CELL_W = 40;
export const CONTINENT_CELL_H = 40;

export const VALID_CONTINENT_TERRAINS: readonly ContinentTerrain[] = [
  "water",
  "grass",
  "sand",
  "stone",
  "snow",
  "dirt",
  "autumn",
];

export const VALID_LANDMARK_STAMPS: readonly LandmarkStampKind[] = [
  "castle",
  "igloo",
  "trees",
  "crystals",
  "mushrooms",
];

const VALID_COAST_PROFILES: readonly WorldGeographySpec["coastlineProfile"][] = [
  "harbor-bay",
  "continent",
  "archipelago",
  "peninsula",
  "inland",
];

export function gridToAtlasCoords(gx: number, gy: number): { x: number; y: number } {
  const cx = Math.max(0, Math.min(CONTINENT_WIDTH - 1, Math.round(gx)));
  const cy = Math.max(0, Math.min(CONTINENT_HEIGHT - 1, Math.round(gy)));
  return {
    x: cx * CONTINENT_CELL_W + CONTINENT_CELL_W / 2,
    y: cy * CONTINENT_CELL_H + CONTINENT_CELL_H / 2,
  };
}

export function atlasCoordsToGrid(ax: number, ay: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(CONTINENT_WIDTH - 1, Math.floor(ax / CONTINENT_CELL_W))),
    y: Math.max(0, Math.min(CONTINENT_HEIGHT - 1, Math.floor(ay / CONTINENT_CELL_H))),
  };
}

export function computeMeanderingRoadCells(
  from: { x: number; y: number },
  to: { x: number; y: number },
  roadSeed: number,
  width = CONTINENT_WIDTH,
  height = CONTINENT_HEIGHT,
): Array<{ x: number; y: number }> {
  const sx = Math.max(0, Math.min(width - 1, Math.round(from.x)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(from.y)));
  const tx = Math.max(0, Math.min(width - 1, Math.round(to.x)));
  const ty = Math.max(0, Math.min(height - 1, Math.round(to.y)));

  if (sx === tx && sy === ty) {
    return [{ x: sx, y: sy }];
  }

  const rng = mulberry32((roadSeed >>> 0) || 1337);
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);

  const waypoints: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  const numAnchors = dist >= 7 ? 2 : dist >= 3.5 ? 1 : 0;
  const nx = -dy / Math.max(1, dist);
  const ny = dx / Math.max(1, dist);

  for (let i = 0; i < numAnchors; i += 1) {
    const t = (i + 1) / (numAnchors + 1);
    const maxAmp = Math.max(1.4, Math.min(3.4, dist * 0.28));
    const sign = i % 2 === 0 ? (rng() < 0.5 ? 1 : -1) : rng() < 0.5 ? -1 : 1;
    const amp = sign * (0.65 + rng() * 0.85) * maxAmp;
    const wx = clampInt(Math.round(sx + dx * t + nx * amp), 1, width - 2, Math.round(sx + dx * t));
    const wy = clampInt(Math.round(sy + dy * t + ny * amp), 1, height - 2, Math.round(sy + dy * t));
    waypoints.push({ x: wx, y: wy });
  }
  waypoints.push({ x: tx, y: ty });

  const cells: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  let cx = sx;
  let cy = sy;

  for (let wIdx = 1; wIdx < waypoints.length; wIdx += 1) {
    const goal = waypoints[wIdx];
    let guard = 0;
    while ((cx !== goal.x || cy !== goal.y) && guard < width * height) {
      guard += 1;
      const remX = goal.x - cx;
      const remY = goal.y - cy;
      let moveX = false;
      if (remX !== 0 && remY !== 0) {
        const probX = Math.abs(remX) / (Math.abs(remX) + Math.abs(remY));
        const jitter = (rng() - 0.5) * 0.25;
        moveX = rng() < Math.max(0.15, Math.min(0.85, probX + jitter));
      } else {
        moveX = remX !== 0;
      }

      if (moveX) {
        cx += remX > 0 ? 1 : -1;
      } else if (remY !== 0) {
        cy += remY > 0 ? 1 : -1;
      }

      const prev = cells[cells.length - 1];
      if (!prev || prev.x !== cx || prev.y !== cy) {
        cells.push({ x: cx, y: cy });
      }
    }
  }

  return cells;
}

export function createBlankContinentGrid(
  fill: ContinentTerrain = "water",
  terrainLocked = false,
): ContinentGridData {
  const terrain: ContinentTerrain[][] = [];
  const roads: boolean[][] = [];
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    terrain.push(Array.from({ length: CONTINENT_WIDTH }, () => fill));
    roads.push(Array.from({ length: CONTINENT_WIDTH }, () => false));
  }
  return {
    width: CONTINENT_WIDTH,
    height: CONTINENT_HEIGHT,
    terrain,
    roads,
    landmarks: [],
    terrainLocked,
  };
}

export function cloneContinentGrid(grid: ContinentGridData): ContinentGridData {
  return {
    width: grid.width,
    height: grid.height,
    terrain: grid.terrain.map((row) => [...row]),
    roads: grid.roads.map((row) => [...row]),
    landmarks: grid.landmarks.map((l) => ({ ...l })),
    terrainLocked: Boolean(grid.terrainLocked),
  };
}

export interface GeographySeedInput {
  title: string;
  place: string;
  premise: string;
  tone: string;
  scale: "compact" | "regional" | "expansive";
  themes: string;
  mapStyle: "coastal" | "woodland" | "stonework";
  worldSeed?: string;
}

function resolveGeographySeedNumber(seedInfo: GeographySeedInput): number {
  const explicit = String(seedInfo.worldSeed || "").trim();
  if (explicit) {
    return hashString(`seed:${explicit}:${seedInfo.scale}:${seedInfo.mapStyle}`);
  }
  return hashString(
    `${seedInfo.title}:${seedInfo.place}:${seedInfo.premise}:${seedInfo.themes}:${seedInfo.scale}:${seedInfo.mapStyle}`,
  );
}

function inferPrimaryBiomes(seedInfo: GeographySeedInput): {
  coast: WorldGeographySpec["coastlineProfile"];
  main: Exclude<ContinentTerrain, "water">;
  secondary: Exclude<ContinentTerrain, "water">;
  accent: Exclude<ContinentTerrain, "water">;
  landmarkDefault: LandmarkStampKind;
} {
  const text = `${seedInfo.title} ${seedInfo.place} ${seedInfo.premise} ${seedInfo.themes} ${seedInfo.tone}`.toLowerCase();

  const wantsSnow = /snow|ice|frost|glacier|winter|tundra|arctic|north|frozen|igloo/.test(text);
  const wantsDesert = /sand|dune|desert|sun|oasis|canyon|mesa|arid|salt|amber/.test(text);
  const wantsAutumn = /autumn|ember|rust|ash|ochre|harvest|bog|fen|moor|lantern/.test(text);
  const wantsArcane = /crystal|arcane|spire|star|glass|astral|prism|shard/.test(text);
  const wantsArchipelago = /island|isle|archipelago|reef|atoll|shoal/.test(text);

  if (wantsSnow) {
    return {
      coast: wantsArchipelago ? "archipelago" : "continent",
      main: "snow",
      secondary: "stone",
      accent: "grass",
      landmarkDefault: "igloo",
    };
  }
  if (wantsDesert) {
    return {
      coast: seedInfo.mapStyle === "coastal" ? "continent" : "inland",
      main: "sand",
      secondary: "dirt",
      accent: "stone",
      landmarkDefault: wantsArcane ? "crystals" : "castle",
    };
  }
  if (seedInfo.mapStyle === "stonework") {
    return {
      coast: wantsArchipelago ? "archipelago" : "continent",
      main: "stone",
      secondary: wantsAutumn ? "autumn" : "dirt",
      accent: "grass",
      landmarkDefault: wantsArcane ? "crystals" : "castle",
    };
  }
  if (seedInfo.mapStyle === "woodland") {
    return {
      coast: wantsArchipelago ? "archipelago" : "continent",
      main: wantsAutumn ? "autumn" : "grass",
      secondary: wantsAutumn ? "grass" : "autumn",
      accent: "dirt",
      landmarkDefault: "trees",
    };
  }
  // continent section default (coastline on 2-3 sides, landmass extending off 1-2 map edges)
  return {
    coast: wantsArchipelago ? "archipelago" : "continent",
    main: wantsAutumn ? "autumn" : "grass",
    secondary: "sand",
    accent: wantsAutumn ? "grass" : "stone",
    landmarkDefault: wantsArcane ? "crystals" : "trees",
  };
}

export function generateGeographySpecOffline(
  seedInfo: GeographySeedInput,
): WorldGeographySpec {
  const seedNum = resolveGeographySeedNumber(seedInfo);
  const rng = mulberry32(seedNum);
  const profile = inferPrimaryBiomes(seedInfo);
  const hubSlug = slugify(seedInfo.place || seedInfo.title || "haven");
  const targetPoiCount =
    seedInfo.scale === "compact" ? 3 : seedInfo.scale === "expansive" ? 5 : 4;

  const jitter = (base: number, span: number, min = 0.14, max = 0.86) =>
    Math.max(min, Math.min(max, Number((base + (rng() - 0.5) * span).toFixed(3))));

  const biomeZones: WorldGeographyBiomeZone[] = [
    {
      id: "zone-core",
      biome: profile.main,
      centerX: jitter(0.32, 0.12),
      centerY: jitter(0.5, 0.14),
      radiusX: 0.42,
      radiusY: 0.38,
      weight: 1.2,
    },
    {
      id: "zone-east",
      biome: profile.secondary,
      centerX: jitter(0.68, 0.12),
      centerY: jitter(0.34, 0.14),
      radiusX: 0.34,
      radiusY: 0.32,
      weight: 1.0,
    },
    {
      id: "zone-south",
      biome: profile.accent,
      centerX: jitter(0.66, 0.12),
      centerY: jitter(0.72, 0.12),
      radiusX: 0.32,
      radiusY: 0.28,
      weight: 0.95,
    },
  ];

  const mountainRanges: WorldGeographyMountainRange[] = [
    {
      name: `${seedInfo.place} Ridge`,
      fromX: jitter(0.38, 0.1, 0.2, 0.8),
      fromY: jitter(0.22, 0.08, 0.14, 0.45),
      toX: jitter(0.58, 0.1, 0.25, 0.85),
      toY: jitter(0.36, 0.1, 0.2, 0.6),
      width: 1,
      snowCapped: profile.main === "snow" || rng() > 0.6,
    },
  ];

  const candidateTitles = [
    `${seedInfo.place} Northwatch`,
    "Emberford Crossing",
    "Mossgate Hollow",
    "Greywater Wharf",
    "Highstone Spire",
  ];
  const candidateSummaries = [
    "Trade docks, storehouses, and watchtowers overlooking the approaches.",
    "A crossroads outpost bridged with timber and worn milestone markers.",
    "An old frontier sanctuary sheltered between ridge stone and deep woods.",
    "A windswept outer anchorage where rumor travels faster than ink.",
  ];

  const pois: WorldGeographyPoiSpec[] = [
    {
      id: hubSlug,
      name: seedInfo.place || "Haven",
      kind: "town",
      visibility: "discovered",
      x: jitter(0.26, 0.08, 0.16, 0.4),
      y: jitter(0.5, 0.12, 0.3, 0.72),
      summary: `The main settlement of ${seedInfo.title}, where travelers gather and rumors converge.`,
      services: ["Inn & Hearth", "Provisioner", "Watchpost"],
      landmark: profile.main === "snow" ? "igloo" : "castle",
      isStartingHub: true,
    },
    {
      id: `${hubSlug}-outpost`,
      name: candidateTitles[Math.floor(rng() * candidateTitles.length)],
      kind: "settlement",
      visibility: "discovered",
      x: jitter(0.62, 0.08, 0.46, 0.78),
      y: jitter(0.3, 0.1, 0.18, 0.44),
      summary: candidateSummaries[0],
      services: ["Waystation", "Courier Post"],
      landmark: profile.landmarkDefault,
    },
    {
      id: `${hubSlug}-crossing`,
      name: "Briar & Stone Weir",
      kind: "settlement",
      visibility: "rumored",
      x: jitter(0.7, 0.08, 0.54, 0.86),
      y: jitter(0.68, 0.1, 0.54, 0.82),
      summary: candidateSummaries[1],
      services: ["Tollhouse"],
      landmark: profile.accent === "autumn" ? "mushrooms" : "trees",
    },
  ];

  if (targetPoiCount >= 4) {
    pois.push({
      id: `${hubSlug}-vault`,
      name: `Old ${seedInfo.place} Undercroft`,
      kind: "dungeon",
      visibility: "director-only",
      x: jitter(0.18, 0.06, 0.12, 0.28),
      y: jitter(0.74, 0.08, 0.62, 0.86),
      summary: "A sealed subterranean chamber omitted from public harbor charts.",
      services: [],
      landmark: "crystals",
    });
  }

  if (targetPoiCount >= 5) {
    pois.push({
      id: `${hubSlug}-spire`,
      name: "Windward Survey Cairn",
      kind: "landmark",
      visibility: "rumored",
      x: jitter(0.46, 0.08, 0.36, 0.58),
      y: jitter(0.22, 0.06, 0.14, 0.32),
      summary: "An ancient survey beacon standing above the high pass.",
      services: ["Lookout"],
      landmark: "crystals",
    });
  }

  const roads: WorldGeographyRoadSpec[] = [
    {
      fromPoiId: pois[0].id,
      toPoiId: pois[1].id,
      name: `${seedInfo.place} High Road`,
      danger: "low",
      isSecret: false,
    },
    {
      fromPoiId: pois[0].id,
      toPoiId: pois[2].id,
      name: "Lowland Causeway",
      danger: "moderate",
      isSecret: false,
    },
  ];

  // Secondary non-essential random route between outer settlements (1/6 chance secret non-displayed route)
  roads.push({
    fromPoiId: pois[1].id,
    toPoiId: pois[2].id,
    name: "Smuggler's Cut",
    danger: "moderate",
    isSecret: Math.floor(rng() * 6) === 0,
  });

  if (pois[4]) {
    roads.push({
      fromPoiId: pois[1].id,
      toPoiId: pois[4].id,
      name: "Ridge Survey Track",
      danger: "moderate",
      isSecret: false,
    });
    roads.push({
      fromPoiId: pois[2].id,
      toPoiId: pois[4].id,
      name: "Old Cairn Shortcut",
      danger: "high",
      isSecret: Math.floor(rng() * 6) === 0,
    });
  }

  return {
    coastlineProfile: profile.coast,
    biomeZones,
    mountainRanges,
    roads,
    pois,
  };
}

export function validateAndSanitizeGeographySpec(
  raw: unknown,
  fallbackContext: GeographySeedInput,
): WorldGeographySpec {
  const fallback = generateGeographySpecOffline(fallbackContext);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fallback;
  }
  const obj = raw as Record<string, unknown>;
  // Explicitly discard any raw per-tile fields if an AI tries to invent them
  // (AI must never specify per-tile sprite indices or grid matrices).

  const coastlineProfile = VALID_COAST_PROFILES.includes(
    obj.coastlineProfile as WorldGeographySpec["coastlineProfile"],
  )
    ? (obj.coastlineProfile as WorldGeographySpec["coastlineProfile"])
    : fallback.coastlineProfile;

  const validLandBiomes = VALID_CONTINENT_TERRAINS.filter(
    (t): t is Exclude<ContinentTerrain, "water"> => t !== "water",
  );

  const biomeZonesRaw = Array.isArray(obj.biomeZones) ? obj.biomeZones : [];
  const biomeZones: WorldGeographyBiomeZone[] = biomeZonesRaw
    .slice(0, 8)
    .filter((z): z is Record<string, unknown> => Boolean(z && typeof z === "object"))
    .map((z, idx) => ({
      id: slugify(z.id || `zone-${idx}`),
      biome: validLandBiomes.includes(z.biome as Exclude<ContinentTerrain, "water">)
        ? (z.biome as Exclude<ContinentTerrain, "water">)
        : fallback.biomeZones[idx % fallback.biomeZones.length].biome,
      centerX: clampNum(z.centerX, 0.08, 0.92, 0.5),
      centerY: clampNum(z.centerY, 0.08, 0.92, 0.5),
      radiusX: clampNum(z.radiusX, 0.12, 0.7, 0.35),
      radiusY: clampNum(z.radiusY, 0.12, 0.7, 0.32),
      weight: clampNum(z.weight, 0.4, 2.5, 1),
    }));

  const mountainRaw = Array.isArray(obj.mountainRanges) ? obj.mountainRanges : [];
  const mountainRanges: WorldGeographyMountainRange[] = mountainRaw
    .slice(0, 5)
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
    .map((m, idx) => ({
      name: cleanText(m.name, 60, `Ridge ${idx + 1}`),
      fromX: clampNum(m.fromX, 0.1, 0.9, 0.3),
      fromY: clampNum(m.fromY, 0.1, 0.9, 0.25),
      toX: clampNum(m.toX, 0.1, 0.9, 0.6),
      toY: clampNum(m.toY, 0.1, 0.9, 0.45),
      width: clampInt(m.width, 1, 2, 1),
      snowCapped: Boolean(m.snowCapped),
    }));

  const poisRaw = Array.isArray(obj.pois) ? obj.pois : [];
  const seenPoiIds = new Set<string>();
  const pois: WorldGeographyPoiSpec[] = [];
  for (let i = 0; i < Math.min(poisRaw.length, 10); i += 1) {
    const p = poisRaw[i];
    if (!p || typeof p !== "object") continue;
    const pr = p as Record<string, unknown>;
    const name = cleanText(pr.name, 80);
    if (!name) continue;
    let id = slugify(pr.id || name);
    if (seenPoiIds.has(id)) id = `${id}-${i}`;
    seenPoiIds.add(id);
    const kind = (
      ["city", "town", "settlement", "dungeon", "landmark", "interior"] as const
    ).includes(pr.kind as AtlasNodeKind)
      ? (pr.kind as AtlasNodeKind)
      : i === 0
        ? "town"
        : "settlement";
    const vis = (
      ["discovered", "rumored", "locked", "hidden", "director-only"] as const
    ).includes(pr.visibility as AtlasNodeVisibility)
      ? (pr.visibility as AtlasNodeVisibility)
      : i <= 1
        ? "discovered"
        : "rumored";
    const landmark = VALID_LANDMARK_STAMPS.includes(pr.landmark as LandmarkStampKind)
      ? (pr.landmark as LandmarkStampKind)
      : undefined;
    pois.push({
      id,
      name,
      kind,
      visibility: vis,
      x: clampNum(pr.x, 0.1, 0.9, 0.25 + (i % 3) * 0.24),
      y: clampNum(pr.y, 0.12, 0.88, 0.32 + Math.floor(i / 3) * 0.34),
      summary: cleanText(pr.summary, 360, `A charted location near ${fallbackContext.place}.`),
      services: Array.isArray(pr.services)
        ? pr.services.slice(0, 6).map((s) => cleanText(s, 40)).filter(Boolean)
        : [],
      landmark,
      isStartingHub: Boolean(pr.isStartingHub) || i === 0,
    });
  }

  const finalPois = pois.length >= 2 ? pois : fallback.pois;
  const poiIds = new Set(finalPois.map((p) => p.id));

  const roadsRaw = Array.isArray(obj.roads) ? obj.roads : [];
  const roads: WorldGeographyRoadSpec[] = roadsRaw
    .slice(0, 14)
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .map((r, idx) => {
      const fromPoiId = poiIds.has(slugify(r.fromPoiId))
        ? slugify(r.fromPoiId)
        : finalPois[0].id;
      const toPoiId =
        poiIds.has(slugify(r.toPoiId)) && slugify(r.toPoiId) !== fromPoiId
          ? slugify(r.toPoiId)
          : finalPois[Math.min(1, finalPois.length - 1)].id;
      return {
        fromPoiId,
        toPoiId,
        name: cleanText(r.name, 80, `Road ${idx + 1}`),
        danger: (r.danger === "high" || r.danger === "moderate" ? r.danger : "low") as
          | "low"
          | "moderate"
          | "high",
        isSecret: Boolean(r.isSecret),
      };
    })
    .filter((r) => r.fromPoiId !== r.toPoiId);

  return {
    coastlineProfile,
    biomeZones: biomeZones.length > 0 ? biomeZones : fallback.biomeZones,
    mountainRanges:
      mountainRanges.length > 0 ? mountainRanges : fallback.mountainRanges,
    roads: roads.length > 0 ? roads : fallback.roads,
    pois: finalPois,
  };
}

export function rasterizeGeographyToContinent(
  spec: WorldGeographySpec,
  seedNum: number,
  existingLockedGrid?: ContinentGridData | null,
): ContinentGridData {
  // Terrain lock guarantee: never overwrite custom painted terrain/roads/landmarks
  if (existingLockedGrid && existingLockedGrid.terrainLocked) {
    return cloneContinentGrid(existingLockedGrid);
  }

  const grid = createBlankContinentGrid("water", false);
  const rng = mulberry32(seedNum || 1847);

  // Build deterministic noise offset per cell for organic coastline
  const noise: number[][] = [];
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    const row: number[] = [];
    for (let x = 0; x < CONTINENT_WIDTH; x += 1) {
      row.push((rng() - 0.5) * 0.18);
    }
    noise.push(row);
  }

  // Pick which 1-2 map edges carry continuous continental landmass (when not archipelago)
  const shelfMode = Math.abs(seedNum) % 4;
  // 0: west + north edges; 1: east + north; 2: west + south; 3: west edge shelf
  const shelfNorth = shelfMode === 0 || shelfMode === 1;
  const shelfSouth = shelfMode === 2;
  const shelfWest = shelfMode === 0 || shelfMode === 2 || shelfMode === 3;
  const shelfEast = shelfMode === 1;

  // 1. Landmass mask + biome zone selection
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    const ny = (y + 0.5) / CONTINENT_HEIGHT;
    for (let x = 0; x < CONTINENT_WIDTH; x += 1) {
      const nx = (x + 0.5) / CONTINENT_WIDTH;
      // Only enforce a 4-edge ocean ring on island/archipelago profiles
      if (
        spec.coastlineProfile === "archipelago" &&
        (x === 0 || y === 0 || x === CONTINENT_WIDTH - 1 || y === CONTINENT_HEIGHT - 1)
      ) {
        grid.terrain[y][x] = "water";
        continue;
      }

      let isLand = false;
      const nVal = noise[y][x];
      if (spec.coastlineProfile === "inland") {
        isLand = true;
      } else if (spec.coastlineProfile === "harbor-bay") {
        // Continental coast off the north & west edges curving around a southeastern harbor bay
        const onNorthWestShelf = nx < 0.22 || ny < 0.2;
        const bayDist = Math.hypot((nx - 0.52) / 0.3, (ny - 0.88) / 0.34);
        const coreDist = Math.hypot((nx - 0.36) / 0.62, (ny - 0.34) / 0.58);
        isLand = (onNorthWestShelf || coreDist + nVal < 0.96) && bayDist > 0.72;
      } else if (spec.coastlineProfile === "peninsula") {
        const penDist = Math.hypot((nx - 0.52) / 0.42, (ny - 0.44) / 0.44);
        isLand = ny < 0.24 || penDist + nVal < 0.96;
      } else if (spec.coastlineProfile === "archipelago") {
        // Cluster islands around biomeZone centers & POIs
        let maxPull = 0;
        for (const z of spec.biomeZones) {
          const d = Math.hypot((nx - z.centerX) / 0.22, (ny - z.centerY) / 0.26);
          maxPull = Math.max(maxPull, 1 - d);
        }
        for (const p of spec.pois) {
          const d = Math.hypot((nx - p.x) / 0.16, (ny - p.y) / 0.2);
          maxPull = Math.max(maxPull, 1 - d);
        }
        isLand = maxPull + nVal > 0.14;
      } else {
        // "continent" section: continuous landmass bleeding off 1-2 borders, organic coast on others
        const anchorX = shelfWest ? 0.18 : shelfEast ? 0.82 : 0.36;
        const anchorY = shelfNorth ? 0.22 : shelfSouth ? 0.78 : 0.46;
        const shoreField =
          Math.hypot((nx - anchorX) / 0.76, (ny - anchorY) / 0.72) + nVal;
        const edgeExtend =
          (shelfWest && nx < 0.16) ||
          (shelfEast && nx > 0.84) ||
          (shelfNorth && ny < 0.16) ||
          (shelfSouth && ny > 0.84);
        isLand = edgeExtend || shoreField < 0.95;
      }

      if (!isLand) {
        grid.terrain[y][x] = "water";
        continue;
      }

      // Pick dominant biomeZone
      let bestScore = -1;
      let bestBiome: Exclude<ContinentTerrain, "water"> = "grass";
      for (const z of spec.biomeZones) {
        const dx = (nx - z.centerX) / Math.max(0.1, z.radiusX);
        const dy = (ny - z.centerY) / Math.max(0.1, z.radiusY);
        const score = (z.weight ?? 1) / (0.25 + dx * dx + dy * dy);
        if (score > bestScore) {
          bestScore = score;
          bestBiome = z.biome;
        }
      }
      grid.terrain[y][x] = bestBiome;
    }
  }

  // Ensure every POI sits on a solid 2x2 land pad so pins never float isolated in deep sea
  const poiGridCoords = new Map<string, { x: number; y: number }>();
  for (const poi of spec.pois) {
    const gx = clampInt(poi.x * CONTINENT_WIDTH, 2, CONTINENT_WIDTH - 3, 5);
    const gy = clampInt(poi.y * CONTINENT_HEIGHT, 2, CONTINENT_HEIGHT - 3, 5);
    poiGridCoords.set(poi.id, { x: gx, y: gy });

    const fallbackLand = spec.biomeZones[0]?.biome || "grass";
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const tx = gx + dx;
        const ty = gy + dy;
        if (tx >= 1 && tx < CONTINENT_WIDTH - 1 && ty >= 1 && ty < CONTINENT_HEIGHT - 1) {
          if (grid.terrain[ty][tx] === "water") {
            grid.terrain[ty][tx] = fallbackLand;
          }
        }
      }
    }
  }

  // 2. Mountain ranges (2-cell cohesive width so stone ridges never render as 1-cell thin lines)
  for (const range of spec.mountainRanges) {
    const x0 = clampInt(range.fromX * CONTINENT_WIDTH, 1, CONTINENT_WIDTH - 2, 6);
    const y0 = clampInt(range.fromY * CONTINENT_HEIGHT, 1, CONTINENT_HEIGHT - 2, 4);
    const x1 = clampInt(range.toX * CONTINENT_WIDTH, 1, CONTINENT_WIDTH - 2, 14);
    const y1 = clampInt(range.toY * CONTINENT_HEIGHT, 1, CONTINENT_HEIGHT - 2, 6);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    const stampMountain = (mx: number, my: number, snow: boolean) => {
      if (mx < 1 || mx >= CONTINENT_WIDTH - 1 || my < 1 || my >= CONTINENT_HEIGHT - 1) return;
      if (grid.terrain[my]?.[mx] && grid.terrain[my][mx] !== "water") {
        grid.terrain[my][mx] = snow ? "snow" : "stone";
      }
    };
    for (let s = 0; s <= steps; s += 1) {
      const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
      const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
      const snow = Boolean(range.snowCapped && s % 2 === 0);
      stampMountain(cx, cy, snow);
      stampMountain(cx + 1, cy, false);
      stampMountain(cx, cy + 1, false);
    }
  }

  // 3. Randomized meandering autotiler roads connecting POIs (skip 1/6th secret non-displayed routes)
  const safeLand = spec.biomeZones[0]?.biome || "grass";
  const effectiveSeedNum = seedNum || 1847;
  spec.roads.forEach((r, idx) => {
    if (r.isSecret) return;
    const from = poiGridCoords.get(r.fromPoiId);
    const to = poiGridCoords.get(r.toPoiId);
    if (!from || !to) return;
    const roadCells = computeMeanderingRoadCells(
      from,
      to,
      effectiveSeedNum ^ (idx * 7919),
      CONTINENT_WIDTH,
      CONTINENT_HEIGHT,
    );
    for (const pt of roadCells) {
      if (pt.y < 0 || pt.y >= CONTINENT_HEIGHT || pt.x < 0 || pt.x >= CONTINENT_WIDTH) continue;
      if (grid.terrain[pt.y][pt.x] === "water") {
        grid.terrain[pt.y][pt.x] = safeLand;
      }
      grid.roads[pt.y][pt.x] = true;
    }
  });

  // 4. Landmark stamps from POIs + biome decoration
  const landmarks: ContinentLandmark[] = [];
  const usedCells = new Set<string>();
  for (let i = 0; i < spec.pois.length; i += 1) {
    const poi = spec.pois[i];
    const gc = poiGridCoords.get(poi.id);
    if (!gc) continue;
    const stampKind: LandmarkStampKind =
      poi.landmark ||
      (poi.kind === "town" || poi.kind === "city"
        ? "castle"
        : poi.kind === "dungeon"
          ? "crystals"
          : "trees");
    landmarks.push({ x: gc.x, y: gc.y, kind: stampKind, variant: i });
    usedCells.add(`${gc.x},${gc.y}`);
  }

  // Add scatter of biome landmarks (including roguelite trees on grassy/autumn terrain)
  for (let y = 1; y < CONTINENT_HEIGHT - 1; y += 1) {
    for (let x = 1; x < CONTINENT_WIDTH - 1; x += 2) {
      if (usedCells.has(`${x},${y}`)) continue;
      if (grid.roads[y][x]) continue;
      const t = grid.terrain[y][x];
      if (t === "water") continue;
      const roll = rng();
      if (t === "grass" && roll < 0.28) {
        landmarks.push({ x, y, kind: "trees", variant: Math.floor(rng() * 7) });
        usedCells.add(`${x},${y}`);
      } else if (t === "autumn" && roll < 0.22) {
        landmarks.push({
          x,
          y,
          kind: roll < 0.09 ? "mushrooms" : "trees",
          variant: Math.floor(rng() * 7),
        });
        usedCells.add(`${x},${y}`);
      } else if (t === "snow" && roll < 0.16) {
        landmarks.push({ x, y, kind: roll < 0.06 ? "igloo" : "crystals", variant: 0 });
        usedCells.add(`${x},${y}`);
      } else if (t === "stone" && roll < 0.14) {
        landmarks.push({ x, y, kind: "crystals", variant: Math.floor(rng() * 3) });
        usedCells.add(`${x},${y}`);
      }
    }
  }

  grid.landmarks = landmarks;
  return grid;
}

function compassDirection(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { fromSide: EdgeExit["side"]; toSide: EdgeExit["side"]; horizontal: boolean } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromSide: "east", toSide: "west", horizontal: true }
      : { fromSide: "west", toSide: "east", horizontal: true };
  }
  return dy >= 0
    ? { fromSide: "south", toSide: "north", horizontal: false }
    : { fromSide: "north", toSide: "south", horizontal: false };
}

function exitCoordsForSide(
  side: EdgeExit["side"],
  w: number,
  h: number,
  offsetIndex = 0,
): { x: number; y: number; spawnX: number; spawnY: number } {
  const shift = (offsetIndex % 3) - 1; // -1, 0, +1 so multiple exits on same edge never collide
  if (side === "west") {
    const ey = clampInt(Math.floor(h / 2) + shift * 2, 2, h - 3, Math.floor(h / 2));
    return { x: 0, y: ey, spawnX: 2, spawnY: ey };
  }
  if (side === "east") {
    const ey = clampInt(Math.floor(h / 2) + shift * 2, 2, h - 3, Math.floor(h / 2));
    return { x: w - 1, y: ey, spawnX: w - 3, spawnY: ey };
  }
  if (side === "north") {
    const ex = clampInt(Math.floor(w / 2) + shift * 3, 3, w - 4, Math.floor(w / 2));
    return { x: ex, y: 0, spawnX: ex, spawnY: 2 };
  }
  // south
  const ex = clampInt(Math.floor(w / 2) + shift * 3, 3, w - 4, Math.floor(w / 2));
  return { x: ex, y: h - 1, spawnX: ex, spawnY: h - 3 };
}

function biomeForTerrain(terrain: ContinentTerrain): BiomeId {
  if (terrain === "water" || terrain === "sand") return "harbor";
  if (terrain === "autumn" || terrain === "dirt") return "coastal-marsh";
  if (terrain === "stone" || terrain === "snow") return "overlook";
  return "wooded-causeway";
}

function defaultRouteEvents(routeName: string, danger: "low" | "moderate" | "high"): RouteEventSpec[] {
  return [
    {
      id: slugify(`${routeName}-beat`),
      kind: "quiet-rest",
      title: `Milestone on ${routeName}`,
      description: `The road winds past weathered boundary stones and clear ditch-water along ${routeName}.`,
      stakes: "Catch your breath or press onward.",
      peaceful: true,
    },
    {
      id: slugify(`${routeName}-encounter`),
      kind: danger === "high" ? "danger" : "trader",
      title: danger === "high" ? `Ambush Watch on ${routeName}` : `Wayfarer Cart on ${routeName}`,
      description:
        danger === "high"
          ? "Dark figures block the culvert lantern-post, watching who approaches."
          : "A packed mule cart slows beside the roadbed, its driver checking axle grease.",
      stakes:
        danger === "high"
          ? "Scout a flanking path, confront them, or slip around."
          : "Trade news of the road ahead or pass quietly.",
      peaceful: danger !== "high",
    },
  ];
}

export function buildAtlasFromContinentAndSpec(args: {
  spec: WorldGeographySpec;
  grid: ContinentGridData;
  seedInfo: GeographySeedInput;
  cast?: NpcRecord[];
  gridSeed?: number;
}): {
  nodes: AtlasNode[];
  routes: RouteDefinition[];
  mapPlans: Record<string, MapPlan>;
  lore: LoreEntry[];
} {
  const { spec, grid, seedInfo, cast = [], gridSeed } = args;
  const seedBase = resolveGeographySeedNumber(seedInfo);
  const effectiveGridSeed = (gridSeed ?? seedBase) || 1847;

  const nodes: AtlasNode[] = spec.pois.map((poi, idx) => {
    const gx = clampInt(poi.x * grid.width, 1, grid.width - 2, 4);
    const gy = clampInt(poi.y * grid.height, 1, grid.height - 2, 4);
    const coords = gridToAtlasCoords(gx, gy);
    const vis = poi.visibility || (idx <= 1 ? "discovered" : "rumored");
    const hydrated = vis === "discovered";
    return {
      id: poi.id,
      name: poi.name,
      kind: poi.kind,
      parentId: idx > 0 && vis === "director-only" ? spec.pois[0].id : null,
      mapId: `${poi.id}-ext`,
      x: coords.x,
      y: coords.y,
      visibility: vis,
      summary: poi.summary,
      services: poi.services ? [...poi.services] : [],
      loreIds: [`lore-${poi.id}`],
      hydrated,
    };
  });

  // Order starting hub first
  const startHubIdx = spec.pois.findIndex((p) => p.isStartingHub);
  if (startHubIdx > 0) {
    const [hub] = nodes.splice(startHubIdx, 1);
    nodes.unshift(hub);
  }

  // Ensure all non-secret nodes form one connected graph via non-secret roads
  const routes: RouteDefinition[] = [];
  const edgeSet = new Set<string>();
  const addRoutePair = (
    fromNode: AtlasNode,
    toNode: AtlasNode,
    name: string,
    danger: "low" | "moderate" | "high",
    idx: number,
    isSecret = false,
  ) => {
    const pairKey = [fromNode.id, toNode.id].sort().join("::");
    if (edgeSet.has(pairKey) || fromNode.id === toNode.id) return;
    edgeSet.add(pairKey);
    const dist = Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y);
    const length = Math.max(3, Math.min(7, Math.round(dist / 120) + 2));
    const fromGrid = atlasCoordsToGrid(fromNode.x, fromNode.y);
    const toGrid = atlasCoordsToGrid(toNode.x, toNode.y);
    const midGrid = atlasCoordsToGrid(
      (fromNode.x + toNode.x) / 2,
      (fromNode.y + toNode.y) / 2,
    );
    const midTerrain = grid.terrain[midGrid.y]?.[midGrid.x] || "grass";
    const routeId = slugify(`${fromNode.id}-to-${toNode.id}`);
    const gridPath =
      !isSecret && !grid.terrainLocked
        ? computeMeanderingRoadCells(
            fromGrid,
            toGrid,
            effectiveGridSeed ^ (idx * 7919),
            grid.width,
            grid.height,
          )
        : undefined;
    routes.push({
      id: routeId,
      name: cleanText(name, 80, `${fromNode.name} — ${toNode.name}`),
      fromId: fromNode.id,
      toId: toNode.id,
      biome: biomeForTerrain(midTerrain),
      length,
      seed: ((seedBase + idx * 173) % 90000) + 100,
      danger,
      isSecret: isSecret || undefined,
      gridPath,
      weatherExposure:
        midTerrain === "snow"
          ? "biting ridge wind and frost"
          : midTerrain === "sand"
            ? "dry salt glare and gusts"
            : "shifting mist and open track",
      landmarks: [`${fromNode.name} Milepost`, `${toNode.name} Gate`],
      mapPlanId: `${routeId}-map`,
      eventTable: defaultRouteEvents(name, danger),
    });
  };

  spec.roads.forEach((r, idx) => {
    const f = nodes.find((n) => n.id === r.fromPoiId);
    const t = nodes.find((n) => n.id === r.toPoiId);
    if (f && t) addRoutePair(f, t, r.name, r.danger || "low", idx, Boolean(r.isSecret));
  });

  // Guarantee connectivity for all non-director-only nodes using public (non-secret) routes
  const publicNodes = nodes.filter((n) => n.visibility !== "director-only");
  if (publicNodes.length > 1) {
    const visited = new Set<string>([publicNodes[0].id]);
    const queue = [publicNodes[0].id];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const rt of routes) {
        if (rt.isSecret) continue;
        const next = rt.fromId === cur ? rt.toId : rt.toId === cur ? rt.fromId : null;
        if (next && !visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    for (const n of publicNodes) {
      if (!visited.has(n.id)) {
        const roadIdx = spec.roads.length + routes.length;
        addRoutePair(
          publicNodes[0],
          n,
          `${publicNodes[0].name} — ${n.name} Track`,
          "low",
          roadIdx,
          false,
        );
        if (!grid.terrainLocked) {
          const fromGrid = atlasCoordsToGrid(publicNodes[0].x, publicNodes[0].y);
          const toGrid = atlasCoordsToGrid(n.x, n.y);
          const safeLand = spec.biomeZones[0]?.biome || "grass";
          for (const pt of computeMeanderingRoadCells(
            fromGrid,
            toGrid,
            effectiveGridSeed ^ (roadIdx * 7919),
            grid.width,
            grid.height,
          )) {
            if (grid.terrain[pt.y]?.[pt.x] === "water") {
              grid.terrain[pt.y][pt.x] = safeLand;
            }
            if (grid.roads[pt.y]) grid.roads[pt.y][pt.x] = true;
          }
        }
        visited.add(n.id);
      }
    }
  }

  const mapPlans: Record<string, MapPlan> = {};

  // Build settlement/interior plans with exact bidirectional warps
  const settlementDims = new Map<string, { w: number; h: number }>();
  const settlementExitCounts = new Map<string, Record<EdgeExit["side"], number>>();

  nodes.forEach((node, idx) => {
    const extId = node.mapId || `${node.id}-ext`;
    node.mapId = extId;
    const isVault = node.visibility === "director-only" || node.kind === "dungeon";
    const isMajorHub = node.kind === "town" || node.kind === "city" || idx === 0;
    const w = isVault ? 14 : isMajorHub ? 30 : 26;
    const h = isVault ? 12 : isMajorHub ? 22 : 18;
    settlementDims.set(node.id, { w, h });
    settlementExitCounts.set(node.id, { north: 0, south: 0, east: 0, west: 0, door: 0 });

    const gc = atlasCoordsToGrid(node.x, node.y);
    const localTerrain = grid.terrain[gc.y]?.[gc.x] || "grass";
    const biome = isVault ? "interior-stone" : biomeForTerrain(localTerrain);
    const biomeTheme = themeForBiome(biome, localTerrain);

    const innId = `${node.id}-inn`;
    const inn2fId = `${innId}-2f`;
    const castMember = cast[idx % Math.max(1, cast.length)];
    const buildInn = !isVault && (node.hydrated || idx === 0);
    const spawn = { x: Math.floor(w / 2), y: Math.floor(h / 2) };
    const planSeed = ((seedBase + idx * 73) % 50000) + 10;

    let settlementBuildings: MapPlan["buildings"] = undefined;
    if (buildInn) {
      const planned = planSettlementBuildings({
        extId,
        atlasNodeId: node.id,
        nodeName: node.name,
        width: w,
        height: h,
        seed: planSeed,
        biome,
        biomeTheme,
        spawn,
        minBuildings: isMajorHub ? 5 : 4,
        existingBuildings: [
          {
            id: `${node.id}-inn-b`,
            name: node.services[0] || `${node.name} Hall`,
            x: 4,
            y: 3,
            w: 6,
            h: 4,
            targetMapId: innId,
            doorOffsetX: 3,
            prefabKind: "tavern",
            windowColumns: [1, 4],
          },
        ],
      });
      settlementBuildings = planned.buildings;
      Object.assign(mapPlans, planned.companionInteriors);
    }

    mapPlans[extId] = {
      id: extId,
      name: isVault ? node.name : `${node.name} — Quarter`,
      parentId: null,
      atlasNodeId: node.id,
      kind: isVault ? "interior" : "settlement",
      biome,
      biomeTheme,
      interiorTemplate: isVault ? "crypt" : undefined,
      width: w,
      height: h,
      seed: planSeed,
      generatorVersion: GENERATOR_VERSION,
      spawn,
      buildings: settlementBuildings,
      pois: [
        {
          id: `${node.id}-marker`,
          name: `${node.name} Milestone`,
          kind: "examine",
          x: Math.min(w - 3, Math.floor(w / 2) + 2),
          y: Math.floor(h / 2),
          description: node.summary,
          loreId: `lore-${node.id}`,
        },
      ],
      npcs:
        castMember && idx === 0
          ? [
              {
                npcId: castMember.id,
                name: castMember.name,
                role: castMember.role,
                x: Math.floor(w / 2) - 2,
                y: Math.floor(h / 2) + 1,
                spriteHue: "#d9a65c",
              },
            ]
          : [],
      exits: [],
    };

    if (buildInn) {
      mapPlans[innId] = {
        id: innId,
        name: node.services[0] || `${node.name} Hall`,
        parentId: extId,
        atlasNodeId: node.id,
        kind: "interior",
        biome: idx % 2 === 0 ? "interior-tavern" : "interior-shop",
        interiorTemplate: idx % 2 === 0 ? "tavern_taproom" : "general_store",
        floorLevel: 1,
        width: 14,
        height: 11,
        seed: ((seedBase + idx * 97) % 50000) + 21,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 7, y: 8 },
        pois: [
          {
            id: `${node.id}-hearth`,
            name: "Warm Hearth & Ledger",
            kind: "rest",
            x: 4,
            y: 3,
            description: `Dry shelter and local notices in ${node.name}.`,
          },
        ],
        npcs: castMember
          ? [
              {
                npcId: castMember.id,
                name: castMember.name,
                role: castMember.role,
                x: 5,
                y: 4,
                spriteHue: "#67c3a4",
              },
            ]
          : [],
        exits: [
          {
            side: "door",
            x: 7,
            y: 10,
            targetMapId: extId,
            targetSpawnX: 7,
            targetSpawnY: 7,
            label: `Step outside to ${node.name}`,
            portalKind: "door",
            gateStatus: "open",
          },
          {
            side: "door",
            x: 11,
            y: 2,
            targetMapId: inn2fId,
            targetSpawnX: 11,
            targetSpawnY: 3,
            label: `Climb upstairs to ${node.name} Loft (2F)`,
            portalKind: "stair_up",
            gateStatus: "open",
          },
        ],
      };

      mapPlans[inn2fId] = {
        id: inn2fId,
        name: `${node.services[0] || node.name} — Upper Quarters (2F)`,
        parentId: innId,
        subFloorParentId: innId,
        floorLevel: 2,
        atlasNodeId: node.id,
        kind: "interior",
        biome: "interior-tavern",
        interiorTemplate: "inn_quarters",
        width: 14,
        height: 11,
        seed: ((seedBase + idx * 97) % 50000) + 59,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 11, y: 3 },
        pois: [
          {
            id: `${node.id}-upper-desk`,
            name: "Window Lookout",
            kind: "examine",
            x: 4,
            y: 4,
            description: `An upper casement looking out across the roofs of ${node.name}.`,
          },
        ],
        npcs: [],
        exits: [
          {
            side: "door",
            x: 11,
            y: 2,
            targetMapId: innId,
            targetSpawnX: 11,
            targetSpawnY: 3,
            label: "Descend stairs",
            portalKind: "stair_down",
            gateStatus: "open",
          },
        ],
      };
    }

    // Secret vaults connect bidirectionally back to the starting hub
    if (isVault && nodes[0] && nodes[0].id !== node.id) {
      const hubPlan = mapPlans[nodes[0].mapId!];
      if (hubPlan) {
        mapPlans[extId].exits!.push({
          side: "door",
          x: Math.floor(w / 2),
          y: h - 1,
          targetMapId: hubPlan.id,
          targetSpawnX: hubPlan.spawn.x,
          targetSpawnY: hubPlan.spawn.y,
          label: `Climb back to ${nodes[0].name}`,
          portalKind: "ladder_up",
          gateStatus: "open",
        });
      }
    }
  });

  // Wire EVERY route bidirectionally on compass-accurate edges using compact 50:1 chained RouteChunks (<= 200 longest axis)
  routes.forEach((route, routeIdx) => {
    const fromNode = nodes.find((n) => n.id === route.fromId);
    const toNode = nodes.find((n) => n.id === route.toId);
    if (!fromNode || !toNode || !fromNode.mapId || !toNode.mapId) return;

    const fromPlan = mapPlans[fromNode.mapId];
    const toPlan = mapPlans[toNode.mapId];
    if (!fromPlan || !toPlan) return;

    const { fromSide, toSide, horizontal } = compassDirection(fromNode, toNode);
    const dxCells = Math.max(
      2,
      Math.round(Math.abs(toNode.x - fromNode.x) / CONTINENT_CELL_W),
    );
    const dyCells = Math.max(
      2,
      Math.round(Math.abs(toNode.y - fromNode.y) / CONTINENT_CELL_H),
    );
    const primarySpan = (horizontal ? dxCells : dyCells) * 50;
    const chunkCount = Math.max(1, Math.min(4, Math.ceil(primarySpan / 180)));
    const chunkPrimary = clampInt(Math.round(primarySpan / chunkCount), 80, 196, 140);
    const chunkCross = clampInt(
      Math.round(Math.max(2, horizontal ? dyCells : dxCells) * 24),
      44,
      96,
      56,
    );
    const rw = horizontal ? chunkPrimary : chunkCross;
    const rh = horizontal ? chunkCross : chunkPrimary;

    const fromCounts = settlementExitCounts.get(fromNode.id)!;
    const toCounts = settlementExitCounts.get(toNode.id)!;
    const fCoord = exitCoordsForSide(fromSide, fromPlan.width, fromPlan.height, fromCounts[fromSide]);
    const tCoord = exitCoordsForSide(toSide, toPlan.width, toPlan.height, toCounts[toSide]);
    fromCounts[fromSide] += 1;
    toCounts[toSide] += 1;

    const chunkIds = Array.from({ length: chunkCount }, (_, ci) =>
      ci === 0 ? route.mapPlanId : `${route.mapPlanId}-${ci + 1}`,
    );
    const entryOnChunk = exitCoordsForSide(toSide, rw, rh, 0);
    const exitOnChunk = exitCoordsForSide(fromSide, rw, rh, 0);

    fromPlan.exits = [
      ...(fromPlan.exits || []),
      {
        side: fromSide,
        x: fCoord.x,
        y: fCoord.y,
        targetMapId: chunkIds[0],
        targetSpawnX: entryOnChunk.spawnX,
        targetSpawnY: entryOnChunk.spawnY,
        label: `To ${route.name}`,
        portalKind: "exit",
        gateStatus: "open",
      },
    ];

    toPlan.exits = [
      ...(toPlan.exits || []),
      {
        side: toSide,
        x: tCoord.x,
        y: tCoord.y,
        targetMapId: chunkIds[chunkCount - 1],
        targetSpawnX: exitOnChunk.spawnX,
        targetSpawnY: exitOnChunk.spawnY,
        label: `To ${route.name}`,
        portalKind: "exit",
        gateStatus: "open",
      },
    ];

    chunkIds.forEach((chunkId, ci) => {
      const prevMapId = ci === 0 ? fromPlan.id : chunkIds[ci - 1];
      const nextMapId = ci === chunkCount - 1 ? toPlan.id : chunkIds[ci + 1];
      const prevSpawn = ci === 0 ? fCoord : exitOnChunk;
      const nextSpawn = ci === chunkCount - 1 ? tCoord : entryOnChunk;

      const routePois: MapPlan["pois"] = [
        {
          id: `${route.id}-milepost-${ci}`,
          name:
            ci === 0
              ? route.landmarks[0] || `${route.name} Marker`
              : `${route.name} Stage ${ci + 1}`,
          kind: "examine",
          x: Math.floor(rw / 2),
          y: Math.floor(rh / 2),
          description: `Milepost along ${route.name} (${route.weatherExposure}).`,
        },
      ];

      if (ci === 0 && (route.seed % 8 === 0 || routeIdx % 8 === 7)) {
        routePois.push({
          id: `${route.id}-secret`,
          name: `Hidden Stone Niche (${route.name})`,
          kind: "secret",
          x: clampInt(Math.round(rw * 0.64), 10, rw - 10, Math.floor(rw / 2)),
          y: clampInt(Math.round(rh * 0.24), 10, rh - 10, Math.floor(rh / 4)),
          description:
            "A mossy, half-buried surveyor's box tucked off the main road behind bramble and split stone.",
          secretKey: `secret-${route.id}`,
        });
      }

      mapPlans[chunkId] = {
        id: chunkId,
        name: chunkCount > 1 ? `${route.name} (${ci + 1}/${chunkCount})` : route.name,
        parentId: null,
        atlasNodeId: fromNode.id,
        kind: "route",
        biome: route.biome,
        biomeTheme: themeForBiome(route.biome),
        width: rw,
        height: rh,
        seed: route.seed + ci * 13,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: entryOnChunk.spawnX, y: entryOnChunk.spawnY },
        pois: routePois,
        npcs: [],
        exits: [
          {
            side: toSide,
            x: entryOnChunk.x,
            y: entryOnChunk.y,
            targetMapId: prevMapId,
            targetSpawnX: prevSpawn.spawnX,
            targetSpawnY: prevSpawn.spawnY,
            label: ci === 0 ? `Return to ${fromNode.name}` : `Back along ${route.name}`,
            portalKind: "exit",
            gateStatus: "open",
          },
          {
            side: fromSide,
            x: exitOnChunk.x,
            y: exitOnChunk.y,
            targetMapId: nextMapId,
            targetSpawnX: nextSpawn.spawnX,
            targetSpawnY: nextSpawn.spawnY,
            label: ci === chunkCount - 1 ? `Enter ${toNode.name}` : `Continue along ${route.name}`,
            portalKind: "exit",
            gateStatus: "open",
          },
        ],
      };
    });
  });

  const lore: LoreEntry[] = nodes.map((n, idx) => ({
    id: `lore-${n.id}`,
    title: n.name,
    category: "location",
    publicText: n.summary,
    directorSecret:
      idx === 0
        ? `Director secret: ${n.name} stands atop older masonry tied to ${seedInfo.title}.`
        : `Director secret: Watchers at ${n.name} report unlogged arrivals to a hidden patron.`,
    linkedNodeIds: [n.id],
    linkedLoreIds: idx > 0 ? [`lore-${nodes[0].id}`] : [],
    tags: [n.kind, seedInfo.mapStyle],
  }));

  return { nodes, routes, mapPlans, lore };
}

// ---------------------------------------------------------------------------
// Custom Map World Builder (terrainLocked: true)

export function buildWorldGraphFromCustomMap(args: {
  grid: ContinentGridData;
  pois: AtlasNode[];
  seedInfo: GeographySeedInput;
  cast?: NpcRecord[];
  existingLore?: LoreEntry[];
}): {
  grid: ContinentGridData;
  nodes: AtlasNode[];
  routes: RouteDefinition[];
  mapPlans: Record<string, MapPlan>;
  lore: LoreEntry[];
} {
  const lockedGrid = cloneContinentGrid(args.grid);
  lockedGrid.terrainLocked = true;

  const poisInput: WorldGeographyPoiSpec[] =
    args.pois.length > 0
      ? args.pois.map((n, idx) => ({
          id: n.id,
          name: n.name,
          kind: n.kind,
          visibility: n.visibility,
          x: Math.max(0.06, Math.min(0.94, n.x / (CONTINENT_WIDTH * CONTINENT_CELL_W))),
          y: Math.max(0.08, Math.min(0.92, n.y / (CONTINENT_HEIGHT * CONTINENT_CELL_H))),
          summary: n.summary || `Custom charted landmark: ${n.name}.`,
          services: n.services,
          isStartingHub: idx === 0,
        }))
      : [
          {
            id: slugify(args.seedInfo.place || "haven"),
            name: args.seedInfo.place || "Custom Haven",
            kind: "town",
            visibility: "discovered",
            x: 0.28,
            y: 0.5,
            summary: args.seedInfo.premise || "Starter settlement on a custom continent.",
            services: ["Inn & Hearth", "Provisioner"],
            isStartingHub: true,
          },
          {
            id: "custom-watch",
            name: "Eastern Watch",
            kind: "settlement",
            visibility: "discovered",
            x: 0.68,
            y: 0.45,
            summary: "A fortified frontier outpost.",
            services: ["Watchpost"],
          },
        ];

  const publicPois = poisInput.filter((p) => p.visibility !== "director-only");
  const roads: WorldGeographyRoadSpec[] = [];
  for (let i = 1; i < publicPois.length; i += 1) {
    roads.push({
      fromPoiId: publicPois[i - 1].id,
      toPoiId: publicPois[i].id,
      name: `${publicPois[i - 1].name} — ${publicPois[i].name} Road`,
      danger: i % 2 === 0 ? "moderate" : "low",
    });
  }

  const spec: WorldGeographySpec = {
    coastlineProfile: "inland",
    biomeZones: [{ id: "custom", biome: "grass", centerX: 0.5, centerY: 0.5, radiusX: 0.5, radiusY: 0.5 }],
    mountainRanges: [],
    roads,
    pois: poisInput,
  };

  const built = buildAtlasFromContinentAndSpec({
    spec,
    grid: lockedGrid,
    seedInfo: args.seedInfo,
    cast: args.cast,
  });

  // Preserve exact pixel coordinates of user-placed POIs rather than snapping to cell centers
  const finalNodes = built.nodes.map((node) => {
    const orig = args.pois.find((p) => p.id === node.id);
    return orig ? { ...node, x: orig.x, y: orig.y } : node;
  });

  return {
    grid: lockedGrid,
    nodes: finalNodes,
    routes: built.routes,
    mapPlans: built.mapPlans,
    lore: args.existingLore && args.existingLore.length > 0 ? args.existingLore : built.lore,
  };
}

// ---------------------------------------------------------------------------
// Lazy POI Hydration & Reveal (preserves locked terrain!)

export function ensureNodeMapHydrated(
  world: WorldDefinition,
  nodeId: string,
): { world: WorldDefinition; changed: boolean } {
  const node = world.atlasNodes.find((n) => n.id === nodeId);
  if (!node || node.hydrated) {
    return { world, changed: false };
  }

  const nextNodes = world.atlasNodes.map((n) =>
    n.id === nodeId ? { ...n, hydrated: true } : n,
  );
  const nextPlans = { ...world.mapPlans };
  const extId = node.mapId || `${node.id}-ext`;
  const existingPlan = nextPlans[extId];
  if (existingPlan && existingPlan.kind === "settlement") {
    const innId = `${node.id}-inn`;
    if (!nextPlans[innId]) {
      const hasInn = (existingPlan.buildings || []).some((b) => b.targetMapId === innId);
      const baseBuildings = hasInn
        ? existingPlan.buildings || []
        : [
            ...(existingPlan.buildings || []),
            {
              id: `${node.id}-inn-b`,
              name: node.services[0] || `${node.name} Lodge`,
              x: 4,
              y: 3,
              w: 6,
              h: 4,
              targetMapId: innId,
              doorOffsetX: 3,
              prefabKind: "tavern" as const,
            },
          ];
      const planned = planSettlementBuildings({
        extId,
        atlasNodeId: node.id,
        nodeName: node.name,
        width: existingPlan.width,
        height: existingPlan.height,
        seed: existingPlan.seed,
        biome: existingPlan.biome,
        biomeTheme: existingPlan.biomeTheme || themeForBiome(existingPlan.biome),
        spawn: existingPlan.spawn,
        existingBuildings: baseBuildings,
        minBuildings: 4,
      });
      nextPlans[extId] = {
        ...existingPlan,
        buildings: planned.buildings,
      };
      Object.assign(nextPlans, planned.companionInteriors);
      nextPlans[innId] = {
        id: innId,
        name: node.services[0] || `${node.name} Lodge`,
        parentId: extId,
        atlasNodeId: node.id,
        kind: "interior",
        biome: "interior-tavern",
        interiorTemplate: "tavern_taproom",
        width: 14,
        height: 11,
        seed: (existingPlan.seed % 10000) + 77,
        generatorVersion: GENERATOR_VERSION,
        spawn: { x: 7, y: 8 },
        pois: [
          {
            id: `${node.id}-hearth`,
            name: "Traveler's Hearth",
            kind: "rest",
            x: 4,
            y: 3,
            description: `A quiet shelter inside ${node.name}.`,
          },
        ],
        npcs: [],
        exits: [
          {
            side: "door",
            x: 7,
            y: 10,
            targetMapId: extId,
            targetSpawnX: 7,
            targetSpawnY: 7,
            label: `Step outside to ${node.name}`,
            portalKind: "door",
            gateStatus: "open",
          },
        ],
      };
    }
  }

  return {
    changed: true,
    world: {
      ...world,
      atlasNodes: nextNodes,
      mapPlans: nextPlans,
      // Explicitly keep world.continentGrid untouched!
    },
  };
}

// ---------------------------------------------------------------------------
// Legacy / Hollow Hour Continent Derivation

export function deriveContinentFromWorld(world: WorldDefinition): ContinentGridData {
  if (world.continentGrid && world.continentGrid.terrain?.length === CONTINENT_HEIGHT) {
    return world.continentGrid;
  }

  // Hollow Hour or legacy world -> derive faithful landmass around existing nodes
  const isHollow = world.id === "the-hollow-hour";
  const seedNum = world.seed || hashString(world.title);
  const spec: WorldGeographySpec = {
    coastlineProfile: isHollow ? "harbor-bay" : "continent",
    biomeZones: isHollow
      ? [
          { id: "marrow", biome: "stone", centerX: 0.25, centerY: 0.55, radiusX: 0.26, radiusY: 0.34, weight: 1.2 },
          { id: "saltwatch", biome: "sand", centerX: 0.62, centerY: 0.3, radiusX: 0.32, radiusY: 0.3, weight: 1.15 },
          { id: "glassfen", biome: "autumn", centerX: 0.74, centerY: 0.72, radiusX: 0.3, radiusY: 0.3, weight: 1.1 },
          { id: "causeway", biome: "grass", centerX: 0.5, centerY: 0.5, radiusX: 0.35, radiusY: 0.35, weight: 1.0 },
        ]
      : [
          { id: "core", biome: "grass", centerX: 0.45, centerY: 0.5, radiusX: 0.45, radiusY: 0.42, weight: 1.1 },
          { id: "east", biome: "autumn", centerX: 0.72, centerY: 0.4, radiusX: 0.32, radiusY: 0.32, weight: 1.0 },
        ],
    mountainRanges: [
      {
        name: "Coastal Ridge",
        fromX: 0.36,
        fromY: 0.24,
        toX: 0.5,
        toY: 0.34,
        width: 1,
        snowCapped: false,
      },
    ],
    roads: world.routes.map((r) => ({
      fromPoiId: r.fromId,
      toPoiId: r.toId,
      name: r.name,
      danger: r.danger,
      isSecret: r.isSecret,
    })),
    pois: world.atlasNodes.map((n, idx) => ({
      id: n.id,
      name: n.name,
      kind: n.kind,
      visibility: n.visibility,
      x: Math.max(0.08, Math.min(0.92, n.x / (CONTINENT_WIDTH * CONTINENT_CELL_W))),
      y: Math.max(0.1, Math.min(0.9, n.y / (CONTINENT_HEIGHT * CONTINENT_CELL_H))),
      summary: n.summary,
      services: n.services,
      landmark:
        n.kind === "town" || n.kind === "city"
          ? "castle"
          : n.kind === "dungeon"
            ? "crystals"
            : idx % 2 === 0
              ? "trees"
              : "mushrooms",
    })),
  };

  return rasterizeGeographyToContinent(spec, seedNum);
}

// ---------------------------------------------------------------------------
// Custom Map Export / Import Validation

export interface CustomMapExportPayload {
  format: "mypen-custom-map";
  version: 1;
  title: string;
  place: string;
  grid: ContinentGridData;
  pois: AtlasNode[];
}

export function serializeCustomMapExport(args: {
  title: string;
  place: string;
  grid: ContinentGridData;
  pois: AtlasNode[];
}): CustomMapExportPayload {
  return {
    format: "mypen-custom-map",
    version: 1,
    title: cleanText(args.title, 100, "Custom Continent"),
    place: cleanText(args.place, 100, "Custom Haven"),
    grid: cloneContinentGrid({ ...args.grid, terrainLocked: true }),
    pois: args.pois.map((p) => ({ ...p })),
  };
}

export function validateCustomMapImport(raw: unknown): CustomMapExportPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Custom map file must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== "mypen-custom-map") {
    throw new Error("Invalid custom map format (expected 'mypen-custom-map').");
  }
  const gridObj = obj.grid as Record<string, unknown> | undefined;
  if (!gridObj || !Array.isArray(gridObj.terrain) || gridObj.terrain.length !== CONTINENT_HEIGHT) {
    throw new Error(`Custom map terrain must have ${CONTINENT_HEIGHT} rows.`);
  }

  const terrain: ContinentTerrain[][] = [];
  const roads: boolean[][] = [];
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    const rawRow = gridObj.terrain[y];
    if (!Array.isArray(rawRow) || rawRow.length !== CONTINENT_WIDTH) {
      throw new Error(`Custom map row ${y} must have ${CONTINENT_WIDTH} columns.`);
    }
    terrain.push(
      rawRow.map((cell) =>
        VALID_CONTINENT_TERRAINS.includes(cell as ContinentTerrain)
          ? (cell as ContinentTerrain)
          : "water",
      ),
    );
    const rawRoadRow = Array.isArray(gridObj.roads) ? gridObj.roads[y] : undefined;
    roads.push(
      Array.isArray(rawRoadRow) && rawRoadRow.length === CONTINENT_WIDTH
        ? rawRoadRow.map((r) => Boolean(r))
        : Array.from({ length: CONTINENT_WIDTH }, () => false),
    );
  }

  const rawLandmarks = Array.isArray(gridObj.landmarks) ? gridObj.landmarks : [];
  const landmarks: ContinentLandmark[] = rawLandmarks
    .slice(0, 120)
    .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
    .map((l) => ({
      x: clampInt(l.x, 0, CONTINENT_WIDTH - 1, 0),
      y: clampInt(l.y, 0, CONTINENT_HEIGHT - 1, 0),
      kind: VALID_LANDMARK_STAMPS.includes(l.kind as LandmarkStampKind)
        ? (l.kind as LandmarkStampKind)
        : "trees",
      variant: Number.isFinite(Number(l.variant)) ? Math.round(Number(l.variant)) : 0,
    }));

  const rawPois = Array.isArray(obj.pois) ? obj.pois : [];
  const pois: AtlasNode[] = rawPois
    .slice(0, 24)
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
    .map((p, idx) => {
      const id = slugify(p.id || p.name || `poi-${idx}`);
      const kind = (
        ["city", "town", "settlement", "dungeon", "landmark", "interior"] as const
      ).includes(p.kind as AtlasNodeKind)
        ? (p.kind as AtlasNodeKind)
        : "settlement";
      const visibility = (
        ["discovered", "rumored", "locked", "hidden", "director-only"] as const
      ).includes(p.visibility as AtlasNodeVisibility)
        ? (p.visibility as AtlasNodeVisibility)
        : "discovered";
      return {
        id,
        name: cleanText(p.name, 80, `Point ${idx + 1}`),
        kind,
        parentId: null,
        mapId: `${id}-ext`,
        x: clampNum(p.x, 20, 980, 240 + idx * 140),
        y: clampNum(p.y, 20, 620, 320),
        visibility,
        summary: cleanText(p.summary, 360, "Custom charted landmark."),
        services: Array.isArray(p.services)
          ? p.services.slice(0, 8).map((s) => cleanText(s, 40)).filter(Boolean)
          : [],
        loreIds: [],
        hydrated: visibility === "discovered",
      };
    });

  return {
    format: "mypen-custom-map",
    version: 1,
    title: cleanText(obj.title, 100, "Imported Custom World"),
    place: cleanText(obj.place, 100, "Custom Haven"),
    grid: {
      width: CONTINENT_WIDTH,
      height: CONTINENT_HEIGHT,
      terrain,
      roads,
      landmarks,
      terrainLocked: true,
    },
    pois,
  };
}
