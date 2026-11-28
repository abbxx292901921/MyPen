import React, { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Flame, Home, Loader2, MoonStar } from "lucide-react";
import { fetchJSON, monsterById } from "../engine/assetStore";
import type { MapTilesManifest, RpgTilesManifest } from "../engine/kenneyTiles";
import { rpgAutoTile, validateMapManifest, validateRpgManifest } from "../engine/kenneyTiles";
import { auditMapGuardrails, createTavernTown, type StampState } from "../engine/legoStamps";
import { generateRegionalAtlas, tileForRegionalCell } from "../engine/regionalAtlas";
import { CHARACTER_REGISTRY_URL, characterSheetUrl, loadCharacterRegistry, loadImage, paintPaperDoll } from "../engine/paperDollRender";
import { generateSelection, type PaperDollRegistry } from "../engine/paperDoll";
import { mulberry32 } from "../engine/tileMapGen";
import { advanceWorldSimulation, mutatePoiStatus, revealAtlas } from "../engine/worldSimulation";
import type { SaveProgress, TileKind, WorldDefinition } from "../engine/types";

interface MonsterFrame { x: number; y: number; width: number; height: number }
interface MonsterEntry { id: string; name: string; frame0: MonsterFrame; frame1: MonsterFrame | null }
interface MonsterIndex { monsters: MonsterEntry[] }
interface Assets {
  mapManifest: MapTilesManifest;
  rpgManifest: RpgTilesManifest;
  mapImages: Record<string, HTMLImageElement>;
  rpgImage: HTMLImageElement;
  registry: PaperDollRegistry;
  characterImage: HTMLImageElement;
  monsterIndex: MonsterIndex;
  monsterImage: HTMLImageElement;
}

const ATLAS_TILE = 16;
const WALK_TILE = 16;

async function loadAssets(): Promise<Assets> {
  const [mapManifest, rpgManifest, registry, monsterIndex] = await Promise.all([
    fetchJSON<MapTilesManifest>("./assets/kenney/map/map_tiles_manifest.json"),
    fetchJSON<RpgTilesManifest>("./assets/kenney/rpg/rpg_tiles_manifest.json"),
    loadCharacterRegistry(CHARACTER_REGISTRY_URL),
    fetchJSON<MonsterIndex>("./assets/dawnlike/monsters_index.json"),
  ]);
  validateMapManifest(mapManifest);
  validateRpgManifest(rpgManifest);
  const mapBase = new URL(mapManifest.directory, new URL("./assets/kenney/map/map_tiles_manifest.json", window.location.href)).href;
  const rpgSheetUrl = new URL(rpgManifest.sheet, new URL("./assets/kenney/rpg/rpg_tiles_manifest.json", window.location.href)).href;
  const filenames = new Set<string>([mapManifest.sea]);
  for (const biome of Object.values(mapManifest.biomes)) {
    for (const file of [...biome.threeByThree, ...biome.twoByTwo, biome.full]) filenames.add(file);
  }
  for (const file of mapManifest.connectors.yellowPath) filenames.add(file);
  for (const value of Object.values(mapManifest.landmarks)) {
    for (const file of Array.isArray(value) ? value : [value]) filenames.add(file);
  }
  const files = [...filenames];
  const loaded = await Promise.all([
    ...files.map((file) => loadImage(new URL(file, mapBase).href)),
    loadImage(rpgSheetUrl),
    loadImage(characterSheetUrl(registry, CHARACTER_REGISTRY_URL)),
    loadImage("./assets/dawnlike/Dawnlike.png"),
  ]);
  return {
    mapManifest,
    rpgManifest,
    mapImages: Object.fromEntries(files.map((file, index) => [file, loaded[index]])),
    rpgImage: loaded[files.length],
    registry,
    characterImage: loaded[files.length + 1],
    monsterIndex,
    monsterImage: loaded[files.length + 2],
  };
}

export const Phase2Preview: React.FC<{
  world: WorldDefinition;
  state: SaveProgress;
  reduceMotion?: boolean;
  onCommit?: (world: WorldDefinition, state: SaveProgress) => Promise<void>;
}> = ({ world, state, reduceMotion = false, onCommit }) => {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stampState, setStampState] = useState<StampState>("intact");
  const [playerPos, setPlayerPos] = useState({ x: 14, y: 12 });
  const [notice, setNotice] = useState("Only the starting tavern town is hydrated.");
  const atlasRef = useRef<HTMLCanvasElement>(null);
  const walkRef = useRef<HTMLCanvasElement>(null);
  const atlas = useMemo(() => generateRegionalAtlas(world, state), [world, state]);
  const town = useMemo(() => createTavernTown(world.seed, stampState), [world.seed, stampState]);
  const audit = useMemo(() => auditMapGuardrails(town.tiles, town.doors), [town]);

  useEffect(() => {
    let active = true;
    loadAssets().then((loaded) => { if (active) setAssets(loaded); }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Phase 2 assets failed to load.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const canvas = atlasRef.current;
    if (!canvas || !assets) return;
    canvas.width = atlas.width * ATLAS_TILE;
    canvas.height = atlas.height * ATLAS_TILE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const draw = (time: number) => {
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "#102b3c";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < atlas.height; y += 1) {
        for (let x = 0; x < atlas.width; x += 1) {
          const cell = atlas.cells[y][x];
          const file = tileForRegionalCell(assets.mapManifest, atlas, x, y);
          if (file && assets.mapImages[file]) ctx.drawImage(assets.mapImages[file], x * ATLAS_TILE, y * ATLAS_TILE, ATLAS_TILE, ATLAS_TILE);
          if (cell.fog === "rumored") {
            ctx.fillStyle = "rgba(18,24,32,.42)";
            ctx.fillRect(x * ATLAS_TILE, y * ATLAS_TILE, ATLAS_TILE, ATLAS_TILE);
          } else if (cell.fog === "charted") {
            ctx.fillStyle = "rgba(16,24,28,.12)";
            ctx.fillRect(x * ATLAS_TILE, y * ATLAS_TILE, ATLAS_TILE, ATLAS_TILE);
          }
        }
      }
      for (const pin of atlas.pins) {
        if (pin.level === "hidden") continue;
        const landmarkValue = assets.mapManifest.landmarks[pin.landmark];
        const file = Array.isArray(landmarkValue) ? landmarkValue[0] : landmarkValue;
        const image = file ? assets.mapImages[file] : null;
        if (image && pin.level !== "rumored") ctx.drawImage(image, pin.x * ATLAS_TILE - 8, pin.y * ATLAS_TILE - 12, 32, 32);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = pin.level === "rumored" ? "bold 13px ui-monospace, monospace" : "bold 9px Georgia, serif";
        const pulse = reduceMotion ? 0.82 : 0.68 + Math.sin(time / 330) * 0.2;
        ctx.globalAlpha = pin.level === "rumored" ? pulse : 1;
        ctx.fillStyle = pin.level === "rumored" ? "#f0cf9a" : "#fff1c9";
        ctx.strokeStyle = "rgba(5,8,12,.9)";
        ctx.lineWidth = 3;
        const labelY = pin.y * ATLAS_TILE + (pin.level === "rumored" ? 8 : 24);
        ctx.strokeText(pin.label, pin.x * ATLAS_TILE + 8, labelY);
        ctx.fillText(pin.label, pin.x * ATLAS_TILE + 8, labelY);
        ctx.globalAlpha = 1;
      }
      if (!reduceMotion) raf = requestAnimationFrame(draw);
    };
    draw(0);
    return () => { if (raf) cancelAnimationFrame(raf); };
  }, [assets, atlas, reduceMotion]);

  useEffect(() => {
    const canvas = walkRef.current;
    if (!canvas || !assets) return;
    canvas.width = town.tiles[0].length * WALK_TILE;
    canvas.height = town.tiles.length * WALK_TILE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const npc = generateSelection(assets.registry, "villager", mulberry32(world.seed + 91));
    const frog = monsterById(assets.monsterIndex, "frog");
    const playerSprite = document.createElement("canvas");
    const npcSprite = document.createElement("canvas");
    paintPaperDoll(playerSprite, state.protagonist.paperDoll, assets.characterImage, assets.registry, 1, assets.monsterImage);
    paintPaperDoll(npcSprite, npc, assets.characterImage, assets.registry, 1, assets.monsterImage);
    const draw = (time: number) => {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let y = 0; y < town.tiles.length; y += 1) {
        for (let x = 0; x < town.tiles[0].length; x += 1) {
          drawRpgTile(ctx, assets, town.tiles, x, y, stampState);
        }
      }
      // Warm amber tavern spill is deliberately subtle and localized.
      for (const door of town.doors.slice(0, 1)) {
        const gx = (door.x + 0.5) * WALK_TILE;
        const gy = (door.y + 1.4) * WALK_TILE;
        const glow = ctx.createRadialGradient(gx, gy, 2, gx, gy, 52);
        glow.addColorStop(0, stampState === "intact" ? "rgba(255,177,72,.38)" : "rgba(108,83,63,.12)");
        glow.addColorStop(1, "rgba(255,160,60,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(gx - 52, gy - 52, 104, 104);
      }
      if (stampState === "ruined") drawSmoke(ctx, time, reduceMotion);
      drawShadow(ctx, 11, 11);
      ctx.drawImage(npcSprite, 11 * WALK_TILE, 11 * WALK_TILE, WALK_TILE, WALK_TILE);
      if (frog) {
        const frame = !reduceMotion && Math.floor(time / 480) % 2 && frog.frame1 ? frog.frame1 : frog.frame0;
        drawShadow(ctx, 9, 13);
        ctx.drawImage(assets.monsterImage, frame.x, frame.y, frame.width, frame.height, 9 * WALK_TILE, 13 * WALK_TILE, WALK_TILE, WALK_TILE);
      }
      drawShadow(ctx, playerPos.x, playerPos.y);
      ctx.drawImage(playerSprite, playerPos.x * WALK_TILE, playerPos.y * WALK_TILE, WALK_TILE, WALK_TILE);
      if (!reduceMotion) raf = requestAnimationFrame(draw);
    };
    draw(0);
    return () => { if (raf) cancelAnimationFrame(raf); };
  }, [assets, town, playerPos, state.protagonist.paperDoll, stampState, reduceMotion, world.seed]);

  const moveFromClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * town.tiles[0].length);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * town.tiles.length);
    const tile = town.tiles[y]?.[x];
    if (tile && !["wall", "roof", "broken_wall", "rubble", "water", "tree", "bar_counter", "table", "stool", "barrel", "bed", "fireplace"].includes(tile)) {
      setPlayerPos({ x, y });
      const advanced = advanceWorldSimulation(world, state, 10, "walking discovery");
      setNotice(`Travel step · 10m · ${advanced.steps} effective world steps.`);
      if (onCommit) void onCommit(advanced.world, advanced.state);
    }
  };

  return (
    <section className="space-y-3" aria-label="Phase 2 generation preview" data-testid="phase2-preview">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-literary text-base text-[var(--ink)]"><span className="text-[var(--brass)] mr-2">04</span>Phase 2 · Living world preview</h2>
          <p className="text-[11px] text-[var(--ink-dim)]">Seeded continent · four-tier knowledge · lazy tavern hydration · sprite entities</p>
        </div>
        <span className="text-[9px] font-mono text-[var(--teal)]">{world.worldPace || "standard"} · {world.stepsPerHour || 6} steps/hour</span>
      </div>
      {error && <p role="alert" className="text-[11px] text-[var(--rose)]">{error}</p>}
      {!assets && !error && <p className="flex items-center gap-2 text-[11px] text-[var(--ink-faint)]"><Loader2 className="w-3.5 h-3.5 animate-spin" />Loading Phase 2 manifests…</p>}
      {assets && (
        <>
          <div className="grid gap-3 xl:grid-cols-2">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2"><strong className="text-xs text-[var(--ink)]">Regional Atlas</strong><span className="text-[9px] text-[var(--ink-faint)]">hidden · rumored · charted · explored</span></div>
              <canvas ref={atlasRef} data-testid="phase2-atlas-canvas" data-rumored-pins={atlas.pins.filter((pin) => pin.level === "rumored" && pin.label === "???").length} className="block w-full h-auto rounded border border-[var(--line)]" style={{ imageRendering: "pixelated" }} aria-label="Kenney regional atlas with rumored question mark pins" />
              <button type="button" className="inline-flex items-center gap-1.5 rounded border border-[var(--line)] px-2 py-1 text-[10px] text-[var(--brass)]" onClick={() => {
                const rumor = atlas.pins.find((pin) => pin.level === "rumored");
                if (!rumor) { setNotice("No unresolved rumor remains on this chart."); return; }
                const revealed = revealAtlas(world, state, { targetIdOrCoords: rumor.node.id, level: "charted", radiusTiles: 1, revealRoad: true, reason: "bought map" });
                setNotice(`Charted ${rumor.node.name} through revealAtlas; roads revealed: ${revealed.revealedRoads.length}.`);
                if (onCommit) void onCommit(revealed.world, revealed.state);
              }}><Eye className="w-3 h-3" />Chart rumored pin</button>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-xs text-[var(--ink)]">The Brass Kettle · Walkable Town</strong>
                <div className="flex gap-1">
                  <button type="button" aria-pressed={stampState === "intact"} onClick={() => setStampState("intact")} className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] ${stampState === "intact" ? "border-[var(--teal)] text-[var(--teal)]" : "border-[var(--line)] text-[var(--ink-dim)]"}`}><Home className="w-3 h-3" />Intact</button>
                  <button type="button" aria-pressed={stampState === "ruined"} onClick={() => {
                    setStampState("ruined");
                    const target = world.atlasNodes.find((node) => node.id !== world.startingLocationId && !node.hydrated) || world.atlasNodes[0];
                    if (!target) return;
                    const mutated = mutatePoiStatus(world, state, target.id, "ruined", { type: "dragon_raid", reason: "Phase 2 ruin preview" });
                    setNotice(`${target.name}: noncanonical ${mutated.status} stamp preview; the source POI remains ${target.hydrated ? "hydrated" : "unhydrated"}.`);
                  }} className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] ${stampState === "ruined" ? "border-[var(--rose)] text-[var(--rose)]" : "border-[var(--line)] text-[var(--ink-dim)]"}`}><Flame className="w-3 h-3" />Ruined</button>
                </div>
              </div>
              <canvas ref={walkRef} data-testid="phase2-walkable-canvas" data-poi-state={stampState} onClick={moveFromClick} className="block w-full h-auto rounded border border-[var(--line)] cursor-crosshair" style={{ imageRendering: "pixelated" }} aria-label={`${stampState} tavern town. Click a walkable tile to move.`} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono text-[var(--ink-faint)]">
                <span data-testid="phase2-map-audit" data-open-ratio={audit.openRatio.toFixed(3)} className={audit.ok ? "text-[var(--teal)]" : "text-[var(--rose)]"}>{audit.ok ? "PASS" : "FAIL"} · {(audit.openRatio * 100).toFixed(0)}% open · {town.doors.length} guarded doors</span>
                <button type="button" onClick={() => {
                  const advanced = advanceWorldSimulation(world, state, 60, "inn rest");
                  setNotice(`Rested 60m · ${advanced.steps} effective steps · ${advanced.events.length} major off-screen events.`);
                  if (onCommit) void onCommit(advanced.world, advanced.state);
                }} className="inline-flex items-center gap-1 text-[var(--brass)]"><MoonStar className="w-3 h-3" />Rest / world clock</button>
              </div>
            </div>
          </div>
          <p role="status" className="text-[10px] text-[var(--ink-dim)]">{notice} POI: {world.startingLocationId} · mapVersion 0 · {stampState}</p>
        </>
      )}
    </section>
  );
};

function drawRpgTile(ctx: CanvasRenderingContext2D, assets: Assets, tiles: TileKind[][], x: number, y: number, state: StampState): void {
  const tile = tiles[y][x];
  const terrain = tile === "cobble" || tile === "road" ? "cobble" : tile === "wood_floor" || tile === "floor" ? "wood_floor" : tile === "ash" || tile === "dirt" ? "dirt" : tile === "water" ? "water" : "grass";
  let mask = 0;
  const matches = (nx: number, ny: number) => {
    const other = tiles[ny]?.[nx];
    const otherTerrain = other === "cobble" || other === "road" ? "cobble" : other === "wood_floor" || other === "floor" ? "wood_floor" : other === "ash" || other === "dirt" ? "dirt" : other === "water" ? "water" : "grass";
    return otherTerrain === terrain;
  };
  if (matches(x, y - 1)) mask |= 1;
  if (matches(x + 1, y)) mask |= 2;
  if (matches(x, y + 1)) mask |= 4;
  if (matches(x - 1, y)) mask |= 8;
  const frame = rpgAutoTile(assets.rpgManifest, terrain, mask);
  const pitch = assets.rpgManifest.tileSize + assets.rpgManifest.spacing;
  ctx.drawImage(assets.rpgImage, frame.col * pitch, frame.row * pitch, 16, 16, x * WALK_TILE, y * WALK_TILE, WALK_TILE, WALK_TILE);
  const propId = tile === "counter" ? "bar_counter" : tile === "road" ? "" : tile;
  const prop = assets.rpgManifest.props[propId] || (tile === "broken_wall" ? assets.rpgManifest.ruins.brokenWall : tile === "rubble" ? assets.rpgManifest.ruins.rubble : null);
  const building = tile === "wall" || tile === "roof" || tile === "door" ? (x < 15 ? assets.rpgManifest.buildings.oak : assets.rpgManifest.buildings.stone) : null;
  const overlay = building?.[tile] || prop;
  if (overlay) {
    ctx.drawImage(assets.rpgImage, overlay.col * pitch, overlay.row * pitch, 16, 16, x * WALK_TILE, y * WALK_TILE, WALK_TILE, WALK_TILE);
  }
  if (state === "ruined" && (tile === "roof" || tile === "wall")) {
    ctx.fillStyle = "rgba(32,25,24,.34)";
    ctx.fillRect(x * WALK_TILE, y * WALK_TILE, WALK_TILE, WALK_TILE);
  }
}

function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.beginPath();
  ctx.ellipse(x * WALK_TILE + 8, y * WALK_TILE + 14, 6, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSmoke(ctx: CanvasRenderingContext2D, time: number, reduceMotion: boolean): void {
  for (let i = 0; i < 14; i += 1) {
    const phase = reduceMotion ? i / 14 : (time / 2400 + i / 14) % 1;
    const x = (8 + (i % 3) * 5 + Math.sin(i * 4.2) * 0.7) * WALK_TILE;
    const y = (5 - phase * 3 + (i % 2)) * WALK_TILE;
    ctx.fillStyle = `rgba(107,110,113,${(1 - phase) * 0.18})`;
    ctx.beginPath();
    ctx.arc(x, y, 3 + phase * 5, 0, Math.PI * 2);
    ctx.fill();
  }
}
