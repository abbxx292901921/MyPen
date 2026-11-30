import React, { useMemo, useState } from "react";
import { deriveContinentFromWorld } from "../engine/continentGen";
import { planWorldChunks } from "../engine/chunkGen";
import type { ChunkAtlasNode, WorldDefinition } from "../engine/types";

interface DeveloperChunkMapProps {
  world: WorldDefinition;
  currentMapId: string;
  onOpenPlan: (mapPlanId: string) => void;
  onRebuildTerrain?: () => void;
}

const KIND_COLORS: Record<ChunkAtlasNode["kind"], string> = {
  route: "#4f9d69",
  poi: "#8a9099",
  city: "#b7a06c",
  cave: "#7a6a94",
  dungeon: "#91484b",
};

interface CellEntry {
  chunk: ChunkAtlasNode;
  anchor: boolean;
}

export const DeveloperChunkMap: React.FC<DeveloperChunkMapProps> = ({
  world,
  currentMapId,
  onOpenPlan,
  onRebuildTerrain,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const atlas = useMemo(() => {
    const grid = world.continentGrid ?? deriveContinentFromWorld(world);
    // The developer view is a live projection, not a stale serialized overlay.
    return planWorldChunks({ ...world, continentGrid: grid }).chunkAtlas!;
  }, [world]);

  const { byId, byCell, links } = useMemo(() => {
    const byId: Record<string, ChunkAtlasNode> = {};
    const byCell: Record<string, CellEntry[]> = {};
    for (const chunk of Object.values(atlas.chunks)) {
      byId[chunk.id] = chunk;
      const cells = chunk.cells?.length ? chunk.cells : [{ x: chunk.gridX, y: chunk.gridY }];
      for (const cell of cells) {
        const key = `${cell.x},${cell.y}`;
        (byCell[key] ||= []).push({
          chunk,
          anchor: cell.x === chunk.gridX && cell.y === chunk.gridY,
        });
      }
    }
    const links: Array<{ id: string; from: ChunkAtlasNode; to: ChunkAtlasNode }> = [];
    const seen = new Set<string>();
    for (const chunk of Object.values(atlas.chunks)) {
      for (const gate of chunk.gates) {
        const target = byId[gate.targetChunkId];
        if (!target || target.id === chunk.id) continue;
        const key = [chunk.id, target.id].sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ id: key, from: chunk, to: target });
      }
    }
    return { byId, byCell, links };
  }, [atlas]);

  const selected =
    (selectedId && byId[selectedId]) || byId[Object.keys(byId)[0] || ""] || null;

  const terrainAt = (x: number, y: number) =>
    world.continentGrid?.terrain[y]?.[x] ?? (world.continentGrid ? "grass" : "water");

  const entryPriority = (entry: CellEntry) => {
    if (entry.chunk.mapPlanId === currentMapId) return 0;
    if (entry.chunk.kind === "poi" || entry.chunk.kind === "city") return 1;
    if (entry.chunk.kind === "cave" || entry.chunk.kind === "dungeon") return 2;
    return entry.anchor ? 3 : 4;
  };

  return (
    <div
      data-testid="developer-chunk-map"
      className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-literary text-base text-[var(--ink)]">Chunk Map</h2>
          <p className="text-[11px] text-[var(--ink-faint)]">
            Continuous route segments link POI to POI. Lines show reciprocal gates; colored coverage shows each playable chunk.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <LegendItem label="Route" color="#4f9d69" />
            <LegendItem label="POI (gray)" color="#8a9099" />
            <LegendItem label="City" color="#b7a06c" />
            <LegendItem label="Cave" color="#7a6a94" />
            <LegendItem label="Dungeon" color="#91484b" />
            <LegendItem label="Water" color="#3f8ec4" />
            <LegendItem label="Mountain" color="#a3a83b" />
            <LegendItem label="Stone/snow" color="#575d68" />
          </div>
          {onRebuildTerrain && (
            <button
              type="button"
              onClick={onRebuildTerrain}
              className="px-2.5 py-1 rounded-md border border-[var(--brass)] text-[var(--brass)] text-[11px] font-medium"
            >
              Rebuild demo terrain
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[2fr,1fr] gap-3">
        <div className="flex flex-col gap-2">
          <div className="relative">
            <div
              className="grid gap-px rounded-lg bg-[var(--line)] p-px"
              style={{ gridTemplateColumns: `repeat(${atlas.width}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: atlas.height }).map((_, y) =>
                Array.from({ length: atlas.width }).map((__, x) => {
                  const candidates = [...(byCell[`${x},${y}`] || [])].sort(
                    (a, b) => entryPriority(a) - entryPriority(b),
                  );
                  const entry = candidates[0];
                  const chunk = entry?.chunk;
                  const terrain = terrainAt(x, y);
                  const emptyColor =
                    terrain === "water"
                      ? "#1d4d6c"
                      : terrain === "stone" || terrain === "snow"
                        ? "#575d68"
                        : "rgba(12, 18, 24, 0.45)";
                  const label = chunk
                    ? entry.anchor
                      ? chunk.orderIndex !== undefined && chunk.chainLength
                        ? `${chunk.orderIndex + 1}/${chunk.chainLength}`
                        : chunk.kind === "poi"
                          ? "POI"
                          : chunk.kind === "city"
                            ? "CITY"
                            : chunk.kind === "cave"
                              ? "CAVE"
                              : chunk.kind === "dungeon"
                                ? "DGN"
                                : "R"
                      : "·"
                    : terrain === "stone" || terrain === "snow"
                      ? "M"
                      : "";
                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      data-testid={chunk ? "chunk-cell" : undefined}
                      onClick={() => {
                        if (!chunk) return;
                        setSelectedId(chunk.id);
                        if (world.mapPlans[chunk.mapPlanId]) onOpenPlan(chunk.mapPlanId);
                      }}
                      className={`h-7 rounded-[2px] text-[7px] font-bold leading-none flex items-center justify-center overflow-visible ${
                        chunk ? "cursor-pointer" : "cursor-default"
                      } ${chunk?.mapPlanId === currentMapId ? "ring-2 ring-[var(--brass)]" : ""}`}
                      style={{
                        background: chunk
                          ? `linear-gradient(135deg, ${KIND_COLORS[chunk.kind]} 62%, ${
                              chunk.waterFeature !== "none"
                                ? "#3f8ec4"
                                : chunk.mountainInfluence >= 0.45
                                  ? "#a3a83b"
                                  : "transparent"
                            } 100%)`
                          : emptyColor,
                        color: chunk ? "#0d1117" : "#cbd5e1",
                        opacity: entry?.anchor || chunk?.kind !== "route" ? 1 : 0.76,
                      }}
                      title={
                        chunk
                          ? `${chunk.name} · ${chunk.kind}${
                              chunk.orderIndex !== undefined && chunk.chainLength
                                ? ` · chunk ${chunk.orderIndex + 1}/${chunk.chainLength}`
                                : ""
                            }${chunk.waterFeature !== "none" ? ` · water:${chunk.waterFeature}` : ""}${
                              chunk.mountainInfluence >= 0.45 ? " · mountain" : ""
                            }`
                          : terrain === "stone" || terrain === "snow"
                            ? "Unassigned mountain terrain"
                            : terrain
                      }
                      aria-label={chunk ? `Open ${chunk.name} chunk` : `Empty ${terrain} cell ${x},${y}`}
                    >
                      {label}
                    </button>
                  );
                }),
              )}
            </div>
            <svg
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              viewBox={`0 0 ${atlas.width} ${atlas.height}`}
              preserveAspectRatio="none"
              style={{ width: "100%", height: "100%" }}
            >
              {links.map((link) => (
                <line
                  key={link.id}
                  x1={link.from.gridX + 0.5}
                  y1={link.from.gridY + 0.5}
                  x2={link.to.gridX + 0.5}
                  y2={link.to.gridY + 0.5}
                  stroke="#f0d29a"
                  strokeWidth={0.07}
                  strokeOpacity={0.65}
                  strokeDasharray={link.from.kind === "route" && link.to.kind === "route" ? undefined : "0.16 0.12"}
                />
              ))}
            </svg>
          </div>
          <p className="text-[10px] text-[var(--ink-faint)]">
            Numbered cells are route chunks in travel order. Dots are the same chunk continuing across its atlas segment. Gray POI cells anchor each chain; dark gray M cells are unassigned stone/snow terrain.
          </p>
        </div>

        <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 flex flex-col gap-2 min-h-[220px]">
          {selected ? (
            <>
              <div className="text-sm text-[var(--ink)] font-semibold">{selected.name}</div>
              <div className="text-[11px] text-[var(--ink-faint)]">
                {selected.kind} · template {selected.template || "settlement"} · biome {selected.biomeTheme}
              </div>
              <div className="text-[11px] text-[var(--ink-dim)]">
                Anchor {selected.gridX},{selected.gridY} · coverage {selected.cells?.length || 1} cells · map {selected.mapPlanId}
              </div>
              {selected.orderIndex !== undefined && selected.chainLength && (
                <div className="text-[11px] text-[var(--brass)]">
                  Travel order: chunk {selected.orderIndex + 1} of {selected.chainLength}
                </div>
              )}
              <div className="text-[11px] text-[var(--ink-dim)]">
                Water: {selected.waterFeature} · mountain: {Math.round(selected.mountainInfluence * 100)}%
              </div>
              {selected.cityGroupId && (
                <div className="text-[11px] text-[var(--ink-dim)]">
                  City group: {selected.cityGroupId} · district {selected.district || "core"}
                </div>
              )}
              {selected.parentChunkId && (
                <div className="text-[11px] text-[var(--ink-dim)]">Parent chunk: {selected.parentChunkId}</div>
              )}
              <div className="text-[11px] text-[var(--ink-dim)]">
                Gates: {selected.gates.length} · purpose {selected.purpose || "route"}
              </div>
            </>
          ) : (
            <div className="text-xs text-[var(--ink-dim)]">No chunk selected.</div>
          )}
        </div>
      </div>
    </div>
  );
};

function LegendItem({ label, color }: { label: string; color: string }) {
  return (
    <span className="flex items-center gap-1 text-[var(--ink-dim)]">
      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
