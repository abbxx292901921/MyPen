import { GENERATOR_VERSION } from "./config";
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
      coast: wantsArchipelago ? "archipelago" : "peninsula",
      main: "snow",
      secondary: "stone",
      accent: "grass",
      landmarkDefault: "igloo",
    };
  }
  if (wantsDesert) {
    return {
      coast: seedInfo.mapStyle === "coastal" ? "harbor-bay" : "inland",
      main: "sand",
      secondary: "dirt",
      accent: "stone",
      landmarkDefault: wantsArcane ? "crystals" : "castle",
    };
  }
  if (seedInfo.mapStyle === "stonework") {
    return {
      coast: wantsArchipelago ? "archipelago" : "peninsula",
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
  // coastal default
  return {
    coast: wantsArchipelago ? "archipelago" : "harbor-bay",
    main: wantsAutumn ? "grass" : "grass",
    secondary: "sand",
    accent: wantsAutumn ? "autumn" : "stone",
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
    },
    {
      fromPoiId: pois[0].id,
      toPoiId: pois[2].id,
      name: "Lowland Causeway",
      danger: "moderate",
    },
  ];

  if (pois[4]) {
    roads.push({
      fromPoiId: pois[1].id,
      toPoiId: pois[4].id,
      name: "Ridge Survey Track",
      danger: "moderate",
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

  // 1. Landmass mask + biome zone selection
  for (let y = 0; y < CONTINENT_HEIGHT; y += 1) {
    const ny = (y + 0.5) / CONTINENT_HEIGHT;
    for (let x = 0; x < CONTINENT_WIDTH; x += 1) {
      const nx = (x + 0.5) / CONTINENT_WIDTH;
      // Keep outer 1-cell sea border on coastal profiles so coastlines auto-tile crisply
      if (
        spec.coastlineProfile !== "inland" &&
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
        // crescent landmass sweeping from north/west/east around a southern harbor bay
        const bayDist = Math.hypot((nx - 0.34) / 0.24, (ny - 0.82) / 0.28);
        const edgeDist = Math.hypot((nx - 0.5) / 0.45, (ny - 0.48) / 0.44);
        isLand = edgeDist + nVal < 1.0 && bayDist > 0.72;
      } else if (spec.coastlineProfile === "peninsula") {
        const penDist = Math.hypot((nx - 0.52) / 0.42, (ny - 0.44) / 0.42);
        isLand = ny < 0.22 || penDist + nVal < 0.96;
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
        // continent
        const dist = Math.hypot((nx - 0.5) / 0.44, (ny - 0.5) / 0.44);
        isLand = dist + nVal < 1.02;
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

  // 2. Mountain ranges
  for (const range of spec.mountainRanges) {
    const x0 = clampInt(range.fromX * CONTINENT_WIDTH, 1, CONTINENT_WIDTH - 2, 6);
    const y0 = clampInt(range.fromY * CONTINENT_HEIGHT, 1, CONTINENT_HEIGHT - 2, 4);
    const x1 = clampInt(range.toX * CONTINENT_WIDTH, 1, CONTINENT_WIDTH - 2, 14);
    const y1 = clampInt(range.toY * CONTINENT_HEIGHT, 1, CONTINENT_HEIGHT - 2, 6);
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s += 1) {
      const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
      const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
      if (grid.terrain[cy]?.[cx] && grid.terrain[cy][cx] !== "water") {
        grid.terrain[cy][cx] = range.snowCapped && s % 2 === 0 ? "snow" : "stone";
      }
    }
  }

  // 3. Roads connecting POIs
  for (const r of spec.roads) {
    const from = poiGridCoords.get(r.fromPoiId);
    const to = poiGridCoords.get(r.toPoiId);
    if (!from || !to) continue;
    let cx = from.x;
    let cy = from.y;
    const safeLand = spec.biomeZones[0]?.biome || "grass";
    const markRoad = (rx: number, ry: number) => {
      if (ry < 0 || ry >= CONTINENT_HEIGHT || rx < 0 || rx >= CONTINENT_WIDTH) return;
      if (grid.terrain[ry][rx] === "water") {
        grid.terrain[ry][rx] = safeLand;
      }
      grid.roads[ry][rx] = true;
    };
    while (cx !== to.x) {
      markRoad(cx, cy);
      cx += cx < to.x ? 1 : -1;
    }
    while (cy !== to.y) {
      markRoad(cx, cy);
      cy += cy < to.y ? 1 : -1;
    }
    markRoad(to.x, to.y);
  }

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

  // Add subtle scatter of biome landmarks on non-road land cells
  for (let y = 2; y < CONTINENT_HEIGHT - 2; y += 2) {
    for (let x = 2; x < CONTINENT_WIDTH - 2; x += 3) {
      if (usedCells.has(`${x},${y}`)) continue;
      if (grid.roads[y][x]) continue;
      const t = grid.terrain[y][x];
      if (t === "water") continue;
      const roll = rng();
      if (t === "grass" && roll < 0.24) {
        landmarks.push({ x, y, kind: "trees", variant: Math.floor(rng() * 6) });
      } else if (t === "autumn" && roll < 0.22) {
        landmarks.push({ x, y, kind: roll < 0.12 ? "mushrooms" : "trees", variant: Math.floor(rng() * 6) });
      } else if (t === "snow" && roll < 0.18) {
        landmarks.push({ x, y, kind: roll < 0.08 ? "igloo" : "crystals", variant: 0 });
      } else if (t === "stone" && roll < 0.16) {
        landmarks.push({ x, y, kind: "crystals", variant: Math.floor(rng() * 3) });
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
}): {
  nodes: AtlasNode[];
  routes: RouteDefinition[];
  mapPlans: Record<string, MapPlan>;
  lore: LoreEntry[];
} {
  const { spec, grid, seedInfo, cast = [] } = args;
  const seedBase = resolveGeographySeedNumber(seedInfo);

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

  // Ensure all non-secret nodes form one connected graph
  const routes: RouteDefinition[] = [];
  const edgeSet = new Set<string>();
  const addRoutePair = (
    fromNode: AtlasNode,
    toNode: AtlasNode,
    name: string,
    danger: "low" | "moderate" | "high",
    idx: number,
  ) => {
    const pairKey = [fromNode.id, toNode.id].sort().join("::");
    if (edgeSet.has(pairKey) || fromNode.id === toNode.id) return;
    edgeSet.add(pairKey);
    const dist = Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y);
    const length = Math.max(3, Math.min(7, Math.round(dist / 120) + 2));
    const midGrid = atlasCoordsToGrid(
      (fromNode.x + toNode.x) / 2,
      (fromNode.y + toNode.y) / 2,
    );
    const midTerrain = grid.terrain[midGrid.y]?.[midGrid.x] || "grass";
    const routeId = slugify(`${fromNode.id}-to-${toNode.id}`);
    routes.push({
      id: routeId,
      name: cleanText(name, 80, `${fromNode.name} — ${toNode.name}`),
      fromId: fromNode.id,
      toId: toNode.id,
      biome: biomeForTerrain(midTerrain),
      length,
      seed: ((seedBase + idx * 173) % 90000) + 100,
      danger,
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
    if (f && t) addRoutePair(f, t, r.name, r.danger || "low", idx);
  });

  // Guarantee connectivity for all non-director-only nodes
  const publicNodes = nodes.filter((n) => n.visibility !== "director-only");
  if (publicNodes.length > 1) {
    const visited = new Set<string>([publicNodes[0].id]);
    const queue = [publicNodes[0].id];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const rt of routes) {
        const next = rt.fromId === cur ? rt.toId : rt.toId === cur ? rt.fromId : null;
        if (next && !visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    for (const n of publicNodes) {
      if (!visited.has(n.id)) {
        addRoutePair(publicNodes[0], n, `${publicNodes[0].name} — ${n.name} Track`, "low", routes.length);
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
    const w = isVault ? 14 : 20;
    const h = isVault ? 12 : 16;
    settlementDims.set(node.id, { w, h });
    settlementExitCounts.set(node.id, { north: 0, south: 0, east: 0, west: 0, door: 0 });

    const gc = atlasCoordsToGrid(node.x, node.y);
    const localTerrain = grid.terrain[gc.y]?.[gc.x] || "grass";
    const biome = isVault ? "interior-stone" : biomeForTerrain(localTerrain);

    const innId = `${node.id}-inn`;
    const castMember = cast[idx % Math.max(1, cast.length)];
    const buildInn = !isVault && (node.hydrated || idx === 0);

    mapPlans[extId] = {
      id: extId,
      name: isVault ? node.name : `${node.name} — Quarter`,
      parentId: null,
      atlasNodeId: node.id,
      kind: isVault ? "interior" : "settlement",
      biome,
      width: w,
      height: h,
      seed: ((seedBase + idx * 73) % 50000) + 10,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: Math.floor(w / 2), y: Math.floor(h / 2) },
      buildings: buildInn
        ? [
            {
              id: `${node.id}-inn-b`,
              name: node.services[0] || `${node.name} Hall`,
              x: 5,
              y: 3,
              w: 6,
              h: 4,
              targetMapId: innId,
              doorOffsetX: 3,
            },
          ]
        : undefined,
      pois: [
        {
          id: `${node.id}-marker`,
          name: `${node.name} Milestone`,
          kind: "examine",
          x: Math.min(w - 3, Math.floor(w / 2) + 3),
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
                x: 11,
                y: 6,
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
            targetSpawnX: 8,
            targetSpawnY: 8,
            label: `Step outside to ${node.name}`,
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
        });
      }
    }
  });

  // Wire EVERY route bidirectionally on compass-accurate edges
  routes.forEach((route) => {
    const fromNode = nodes.find((n) => n.id === route.fromId);
    const toNode = nodes.find((n) => n.id === route.toId);
    if (!fromNode || !toNode || !fromNode.mapId || !toNode.mapId) return;

    const fromPlan = mapPlans[fromNode.mapId];
    const toPlan = mapPlans[toNode.mapId];
    if (!fromPlan || !toPlan) return;

    const { fromSide, toSide, horizontal } = compassDirection(fromNode, toNode);
    const rw = horizontal ? 22 : 16;
    const rh = horizontal ? 14 : 20;

    const fromCounts = settlementExitCounts.get(fromNode.id)!;
    const toCounts = settlementExitCounts.get(toNode.id)!;
    const fCoord = exitCoordsForSide(fromSide, fromPlan.width, fromPlan.height, fromCounts[fromSide]);
    const tCoord = exitCoordsForSide(toSide, toPlan.width, toPlan.height, toCounts[toSide]);
    fromCounts[fromSide] += 1;
    toCounts[toSide] += 1;

    const rFromExit = exitCoordsForSide(toSide, rw, rh, 0); // entering route on opposite side
    const rToExit = exitCoordsForSide(fromSide, rw, rh, 0);

    fromPlan.exits = [
      ...(fromPlan.exits || []),
      {
        side: fromSide,
        x: fCoord.x,
        y: fCoord.y,
        targetMapId: route.mapPlanId,
        targetSpawnX: rFromExit.spawnX,
        targetSpawnY: rFromExit.spawnY,
        label: `To ${route.name}`,
      },
    ];

    toPlan.exits = [
      ...(toPlan.exits || []),
      {
        side: toSide,
        x: tCoord.x,
        y: tCoord.y,
        targetMapId: route.mapPlanId,
        targetSpawnX: rToExit.spawnX,
        targetSpawnY: rToExit.spawnY,
        label: `To ${route.name}`,
      },
    ];

    mapPlans[route.mapPlanId] = {
      id: route.mapPlanId,
      name: route.name,
      parentId: null,
      atlasNodeId: fromNode.id,
      kind: "route",
      biome: route.biome,
      width: rw,
      height: rh,
      seed: route.seed,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: rFromExit.spawnX, y: rFromExit.spawnY },
      pois: [
        {
          id: `${route.id}-milepost`,
          name: route.landmarks[0] || `${route.name} Marker`,
          kind: "examine",
          x: Math.floor(rw / 2),
          y: Math.floor(rh / 2),
          description: `Milepost along ${route.name} (${route.weatherExposure}).`,
        },
      ],
      npcs: [],
      exits: [
        {
          side: toSide,
          x: rFromExit.x,
          y: rFromExit.y,
          targetMapId: fromPlan.id,
          targetSpawnX: fCoord.spawnX,
          targetSpawnY: fCoord.spawnY,
          label: `Return to ${fromNode.name}`,
        },
        {
          side: fromSide,
          x: rToExit.x,
          y: rToExit.y,
          targetMapId: toPlan.id,
          targetSpawnX: tCoord.spawnX,
          targetSpawnY: tCoord.spawnY,
          label: `Enter ${toNode.name}`,
        },
      ],
    };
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
      nextPlans[extId] = {
        ...existingPlan,
        buildings: hasInn
          ? existingPlan.buildings
          : [
              ...(existingPlan.buildings || []),
              {
                id: `${node.id}-inn-b`,
                name: node.services[0] || `${node.name} Lodge`,
                x: 5,
                y: 3,
                w: 6,
                h: 4,
                targetMapId: innId,
                doorOffsetX: 3,
              },
            ],
      };
      nextPlans[innId] = {
        id: innId,
        name: node.services[0] || `${node.name} Lodge`,
        parentId: extId,
        atlasNodeId: node.id,
        kind: "interior",
        biome: "interior-tavern",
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
            targetSpawnX: 8,
            targetSpawnY: 8,
            label: `Step outside to ${node.name}`,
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
