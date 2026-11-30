import { GENERATOR_VERSION } from "./config";
import type {
  BiomeId,
  BuildingPlan,
  BuildingPrefabKind,
  BuildingStyle,
  ContinentTerrain,
  InteriorTemplateKind,
  MapPlan,
  TileKind,
  WorldBiomeTheme,
} from "./types";

export interface BuildingPrefabSpec {
  kind: BuildingPrefabKind;
  w: number;
  h: number;
  doorOffsetX: number;
  windowColumns: number[];
  defaultNameSuffix: string;
  interiorTemplate: InteriorTemplateKind;
  interiorBiome: BiomeId;
}

export const BUILDING_PREFABS: Record<BuildingPrefabKind, BuildingPrefabSpec> = {
  tavern: {
    kind: "tavern",
    w: 7,
    h: 5,
    doorOffsetX: 3,
    windowColumns: [1, 5],
    defaultNameSuffix: "Tavern",
    interiorTemplate: "tavern_taproom",
    interiorBiome: "interior-tavern",
  },
  cottage: {
    kind: "cottage",
    w: 5,
    h: 4,
    doorOffsetX: 2,
    windowColumns: [1, 3],
    defaultNameSuffix: "Cottage",
    interiorTemplate: "herbalist_cottage",
    interiorBiome: "interior-shop",
  },
  smithy: {
    kind: "smithy",
    w: 6,
    h: 4,
    doorOffsetX: 2,
    windowColumns: [4],
    defaultNameSuffix: "Smithy",
    interiorTemplate: "smithy",
    interiorBiome: "interior-stone",
  },
  market: {
    kind: "market",
    w: 6,
    h: 4,
    doorOffsetX: 3,
    windowColumns: [1, 4],
    defaultNameSuffix: "Provisioner",
    interiorTemplate: "general_store",
    interiorBiome: "interior-shop",
  },
  guildhall: {
    kind: "guildhall",
    w: 7,
    h: 5,
    doorOffsetX: 3,
    windowColumns: [1, 2, 4, 5],
    defaultNameSuffix: "Guildhall",
    interiorTemplate: "inn_quarters",
    interiorBiome: "interior-tavern",
  },
  keep: {
    kind: "keep",
    w: 7,
    h: 5,
    doorOffsetX: 3,
    windowColumns: [1, 5],
    defaultNameSuffix: "Watchpost",
    interiorTemplate: "guardhouse",
    interiorBiome: "interior-stone",
  },
  ruin: {
    kind: "ruin",
    w: 5,
    h: 4,
    doorOffsetX: 2,
    windowColumns: [1],
    defaultNameSuffix: "Old Shell",
    interiorTemplate: "cellar",
    interiorBiome: "interior-stone",
  },
};

export function themeForBiome(
  biome: BiomeId,
  continentTerrain?: ContinentTerrain,
): WorldBiomeTheme {
  if (continentTerrain === "sand") return "desert-badlands";
  if (continentTerrain === "stone" || continentTerrain === "snow") return "highland-cliff";
  if (continentTerrain === "autumn") return "farmland-hamlet";
  if (biome === "harbor") return "capital-city";
  if (biome === "coastal-marsh" || biome === "river-ford") return "riverland";
  if (biome === "overlook") return "highland-cliff";
  return "forested-town";
}

export function buildingStyleForTheme(
  theme: WorldBiomeTheme,
  index: number,
): BuildingStyle {
  if (theme === "desert-badlands") {
    return index % 2 === 0 ? "sandstone" : "timber";
  }
  if (theme === "highland-cliff") {
    return index % 2 === 0 ? "light_stone" : "slate";
  }
  if (theme === "capital-city") {
    const cycle: BuildingStyle[] = ["slate", "light_stone", "timber", "sandstone"];
    return cycle[index % cycle.length];
  }
  if (theme === "riverland") {
    return index % 3 === 0 ? "slate" : "timber";
  }
  // forested-town / farmland-hamlet
  return index % 3 === 2 ? "sandstone" : "timber";
}

export function defaultWindowColumns(
  w: number,
  doorOffsetX: number,
  provided?: number[],
): number[] {
  if (Array.isArray(provided) && provided.length > 0) {
    return provided.filter((c) => c >= 1 && c <= w - 2 && c !== doorOffsetX);
  }
  const cols: number[] = [];
  for (let x = 1; x <= w - 2; x += 1) {
    if (x === doorOffsetX) continue;
    if (w >= 6 && (x === 1 || x === w - 2 || (w >= 7 && (x === 2 || x === w - 3)))) {
      cols.push(x);
    } else if (w < 6 && (x === 1 || x === w - 2)) {
      cols.push(x);
    }
  }
  return cols;
}

const DISTRICT_LABELS: ReadonlyArray<{
  prefab: BuildingPrefabKind;
  names: readonly string[];
}> = [
  { prefab: "smithy", names: ["Ironwork Smithy", "Anvil & Nail", "Bellows Yard"] },
  { prefab: "market", names: ["Quay Provisioner", "Spice & Twine", "Harbor Factor"] },
  { prefab: "cottage", names: ["Net-Mender's Cottage", "Baker's House", "Lantern Loft"] },
  { prefab: "guildhall", names: ["Wayfarer Guildhall", "Surveyor's Annex", "Charter Hall"] },
  { prefab: "cottage", names: ["Warden's Quarters", "Coopers' House", "Herbary Cottage"] },
  { prefab: "keep", names: ["Customs Watchhouse", "Gatehouse Guard", "Bailiff's Post"] },
];

export function planSettlementBuildings(opts: {
  extId: string;
  atlasNodeId: string;
  nodeName: string;
  width: number;
  height: number;
  seed: number;
  biome: BiomeId;
  biomeTheme: WorldBiomeTheme;
  existingBuildings: BuildingPlan[];
  spawn: { x: number; y: number };
  minBuildings?: number;
  idPrefix?: string;
}): { buildings: BuildingPlan[]; companionInteriors: Record<string, MapPlan> } {
  const minCount = opts.minBuildings ?? (opts.biomeTheme === "capital-city" ? 6 : 4);
  const maxY = opts.biome === "harbor" ? Math.max(8, opts.height - 6) : opts.height - 4;
  const buildings: BuildingPlan[] = opts.existingBuildings.map((b, idx) => {
    const doorOff = b.doorOffsetX ?? Math.floor(b.w / 2);
    return {
      ...b,
      style: b.style ?? buildingStyleForTheme(opts.biomeTheme, idx),
      prefabKind: b.prefabKind ?? (idx === 0 ? "tavern" : "cottage"),
      windowColumns: defaultWindowColumns(b.w, doorOff, b.windowColumns),
    };
  });

  const overlapsAny = (rx: number, ry: number, rw: number, rh: number): boolean => {
    if (rx < 2 || ry < 2 || rx + rw > opts.width - 2 || ry + rh > maxY) {
      return true;
    }
    // Leave 1 tile apron around buildings for walls, doors, fences, and paths
    for (const b of buildings) {
      const noGap =
        rx < b.x + b.w + 2 &&
        rx + rw + 2 > b.x &&
        ry < b.y + b.h + 2 &&
        ry + rh + 2 > b.y;
      if (noGap) return true;
    }
    // Avoid overwriting spawn square directly
    if (
      opts.spawn.x >= rx - 1 &&
      opts.spawn.x <= rx + rw &&
      opts.spawn.y >= ry - 1 &&
      opts.spawn.y <= ry + rh + 1
    ) {
      return true;
    }
    return false;
  };

  const companionInteriors: Record<string, MapPlan> = {};
  const candidateSlots: Array<{ x: number; y: number }> = [
    { x: 3, y: 2 },
    { x: 11, y: 2 },
    { x: 19, y: 2 },
    { x: 25, y: 2 },
    { x: 3, y: 9 },
    { x: 11, y: 10 },
    { x: 19, y: 10 },
    { x: 25, y: 10 },
    { x: 3, y: 15 },
    { x: 19, y: 15 },
  ];

  let slotCursor = 0;
  let labelCursor = 0;

  while (buildings.length < minCount && slotCursor < candidateSlots.length) {
    const slot = candidateSlots[slotCursor++];
    const preset = DISTRICT_LABELS[labelCursor % DISTRICT_LABELS.length];
    const spec = BUILDING_PREFABS[preset.prefab];
    labelCursor += 1;

    if (overlapsAny(slot.x, slot.y, spec.w, spec.h)) continue;

    const index = buildings.length;
    const subSlug = `${opts.idPrefix || opts.atlasNodeId}-${preset.prefab}-${index}`;
    const bName = preset.names[(opts.seed + index) % preset.names.length];
    const style = buildingStyleForTheme(opts.biomeTheme, index);
    const doorX = slot.x + spec.doorOffsetX;
    const doorY = slot.y + spec.h - 1;

    buildings.push({
      id: `b-${subSlug}`,
      name: bName,
      x: slot.x,
      y: slot.y,
      w: spec.w,
      h: spec.h,
      targetMapId: subSlug,
      doorOffsetX: spec.doorOffsetX,
      style,
      prefabKind: spec.kind,
      windowColumns: spec.windowColumns,
    });

    companionInteriors[subSlug] = {
      id: subSlug,
      name: bName,
      parentId: opts.extId,
      atlasNodeId: opts.atlasNodeId,
      kind: "interior",
      biome: spec.interiorBiome,
      buildingStyle: style,
      interiorTemplate: spec.interiorTemplate,
      width: 14,
      height: 11,
      seed: opts.seed + index * 131 + 17,
      generatorVersion: GENERATOR_VERSION,
      spawn: { x: 7, y: 8 },
      pois: [
        {
          id: `poi-${subSlug}`,
          name: `${bName} Counter`,
          kind: preset.prefab === "keep" ? "examine" : "service",
          x: 6,
          y: 4,
          description: `Working benches, ledgers, and tools inside ${bName} in ${opts.nodeName}.`,
        },
      ],
      npcs: [],
      exits: [
        {
          side: "door",
          x: 7,
          y: 10,
          targetMapId: opts.extId,
          targetSpawnX: doorX,
          targetSpawnY: Math.min(opts.height - 2, doorY + 1),
          label: `Step outside to ${opts.nodeName}`,
          portalKind: "door",
          gateStatus: "open",
        },
      ],
    };
  }

  return { buildings, companionInteriors };
}

export function pickInteriorTemplateKind(
  biome: BiomeId,
  nameOrId: string,
  seed: number,
): InteriorTemplateKind {
  const s = nameOrId.toLowerCase();
  if (/crypt|belfry|tomb|vault/.test(s)) return "crypt";
  if (/cistern|cellar|undercroft|basement/.test(s)) return "cellar";
  if (/watch|guard|garrison|bailiff|tower/.test(s)) return "guardhouse";
  if (/smithy|forge|anvil|clockwork|workshop|bellows/.test(s)) return "smithy";
  if (/store|exchange|market|provisioner|spice/.test(s)) return "general_store";
  if (/cottage|herb|house|loft|cooper/.test(s)) return "herbalist_cottage";
  if (/2f|upper|quarters|inn|guild/.test(s)) return "inn_quarters";
  if (biome === "interior-tavern") return seed % 3 === 2 ? "inn_quarters" : "tavern_taproom";
  if (biome === "interior-shop") return seed % 2 === 0 ? "general_store" : "smithy";
  if (biome === "interior-stone") return seed % 2 === 0 ? "guardhouse" : "cellar";
  return "tavern_taproom";
}

export function applyInteriorTemplate(
  tiles: TileKind[][],
  windowMask: boolean[][],
  w: number,
  h: number,
  template: InteriorTemplateKind,
  seed: number,
  rng: () => number,
): void {
  const variant = Math.abs(seed) % 3; // 3 variants per template role

  const setTile = (x: number, y: number, kind: TileKind) => {
    if (y > 0 && y < h - 1 && x > 0 && x < w - 1) {
      tiles[y][x] = kind;
    }
  };

  // Perimeter walls + north-wall windows ONLY (y === 0)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        tiles[y][x] = "wall";
      }
    }
  }

  // Strictly north wall (y === 0) windows — never on side/south walls or interior floors
  if (template !== "cellar" && template !== "crypt") {
    for (let x = 2; x < w - 2; x += 3) {
      if (tiles[0]?.[x] === "wall") {
        windowMask[0][x] = true;
      }
    }
  }

  // Shelves strictly along row y === 1 (immediately against north wall)
  const addNorthShelves = (xs: number[]) => {
    for (const sx of xs) {
      if (sx > 1 && sx < w - 2) {
        tiles[1][sx] = "shelf";
      }
    }
  };

  const paintRug = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(2, y0); y <= Math.min(h - 3, y1); y += 1) {
      for (let x = Math.max(2, x0); x <= Math.min(w - 3, x1); x += 1) {
        if (tiles[y][x] === "floor") tiles[y][x] = "rug";
      }
    }
  };

  if (template === "tavern_taproom") {
    paintRug(4, 5, Math.min(w - 4, 9), Math.min(h - 3, 7));
    addNorthShelves(variant === 0 ? [2, 3, w - 4, w - 3] : [3, 4, w - 3]);
    setTile(Math.floor(w / 2), 1, "hearth");
    for (let x = 2; x <= Math.min(w - 4, 6); x += 1) {
      setTile(x, 3, "counter");
      if (x % 2 === 0) setTile(x, 4, "stool");
    }
    if (variant === 0) {
      setTile(w - 4, 5, "table");
      setTile(w - 3, 5, "stool");
      setTile(3, 6, "table");
      setTile(2, 6, "stool");
    } else if (variant === 1) {
      setTile(w - 4, 4, "table");
      setTile(w - 4, 6, "table");
      setTile(3, 7, "table");
    } else {
      setTile(Math.floor(w / 2) + 2, 5, "table");
      setTile(Math.floor(w / 2) + 3, 5, "stool");
      setTile(3, 6, "table");
    }
    setTile(2, 2, "lamp");
    setTile(w - 3, 2, "lamp");
  } else if (template === "inn_quarters") {
    paintRug(3, 4, w - 4, h - 4);
    addNorthShelves([5, 6]);
    setTile(2, 2, "bed");
    setTile(2, 5, "bed");
    if (variant !== 2) setTile(w - 3, 2, "bed");
    setTile(w - 3, 6, "table");
    setTile(w - 4, 6, "stool");
    setTile(Math.floor(w / 2), 1, "hearth");
    setTile(3, 2, "lamp");
  } else if (template === "smithy") {
    setTile(3, 1, "hearth");
    setTile(4, 1, "hearth");
    addNorthShelves([6, 7, w - 3]);
    for (let x = 3; x <= Math.min(w - 4, 7); x += 2) {
      setTile(x, 3, "counter");
    }
    setTile(w - 4, 5, "table");
    if (variant === 1) setTile(3, 6, "counter");
    setTile(2, 2, "lamp");
    setTile(w - 3, 2, "lamp");
  } else if (template === "herbalist_cottage") {
    paintRug(4, 4, w - 5, h - 4);
    addNorthShelves([2, 3, 4, w - 3]);
    setTile(w - 3, 2, "bed");
    setTile(Math.floor(w / 2), 1, "hearth");
    setTile(3, 5, "table");
    setTile(4, 5, "stool");
    setTile(2, 2, "lamp");
  } else if (template === "general_store") {
    paintRug(5, 5, w - 5, h - 4);
    addNorthShelves([2, 3, 5, 6, w - 4, w - 3]);
    for (let x = 3; x < w - 3; x += 2) {
      setTile(x, 3, "counter");
    }
    if (variant === 1) {
      setTile(3, 6, "table");
      setTile(w - 4, 6, "table");
    } else {
      setTile(w - 4, 5, "table");
    }
    setTile(2, 2, "lamp");
    setTile(w - 3, 2, "lamp");
  } else if (template === "guardhouse" || template === "watchtower") {
    addNorthShelves([3, w - 4]);
    setTile(w - 3, 2, "bed");
    setTile(Math.floor(w / 2), 4, "table");
    setTile(Math.floor(w / 2) - 1, 4, "stool");
    setTile(Math.floor(w / 2) + 1, 4, "stool");
    setTile(2, 2, "lamp");
    setTile(w - 3, h - 3, "lamp");
  } else if (template === "cellar" || template === "crypt") {
    // Multi-chamber stone room layer (preserves increment3 >=8 interior wall assertion)
    const midX = Math.floor(w / 2);
    const midY = Math.floor(h / 2);
    for (let y = 1; y < h - 1; y += 1) {
      if (y !== midY && y !== midY - 1 && y !== 3) {
        tiles[y][midX] = "wall";
      }
    }
    for (let x = 1; x < w - 1; x += 1) {
      if (x !== 3 && x !== w - 4 && x !== midX) {
        tiles[midY - 2][x] = "wall";
      }
    }
    addNorthShelves(template === "crypt" ? [] : [2, 3]);
    setTile(2, 2, "lamp");
    setTile(w - 3, 2, "lamp");
    setTile(2, h - 3, "lamp");
    if (w >= 16) {
      setTile(midX - 2, 1, "water");
      setTile(midX + 2, 1, "water");
    }
    if (template === "crypt" && rng() >= 0) {
      setTile(midX + 2, midY, "shrine");
    }
  }
}
