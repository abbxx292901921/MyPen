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

export const DeveloperChunkMap: React.FC<DeveloperChunkMapProps> = ({
  world,
  currentMapId,
  onOpenPlan,
  onRebuildTerrain,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const atlas = useMemo(() => {
    if (world.chunkAtlas) return world.chunkAtlas;
    const grid = world.continentGrid ?? deriveContinentFromWorld(world);
    return planWorldChunks({ ...world, continentGrid: grid }).chunkAtlas!;
  }, [world]);

  const chunksById = useMemo(() => {
    const byId: Record<string, ChunkAtlasNode> = {};
    const byCell: Record<string, ChunkAtlasNode> = {};
    for (const chunk of Object.values(atlas.chunks)) {
      byId[chunk.id] = chunk;
      byCell[`${chunk.gridX},${chunk.gridY}`] = chunk;
    }
    return { byId, byCell };
  }, [atlas]);

  const selected =
    (selectedId && chunksById.byId[selectedId]) ||
    chunksById.byId[Object.keys(chunksById.byId)[0] || ""] ||
    null;

  const terrainAt = (x: number, y: number) =>
    world.continentGrid?.terrain[y]?.[x] ?? (world.continentGrid ? "grass" : "water");

  return (
    <div
      data-testid="developer-chunk-map"
      className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-literary text-base text-[var(--ink)]">Chunk Map</h2>
          <p className="text-[11px] text-[var(--ink-faint)]">
            Biome-planning source for route, POI, city, cave, dungeon, water, and mountain chunks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <LegendItem label="Route" color="#4f9d69" />
            <LegendItem label="POI" color="#8a9099" />
            <LegendItem label="City" color="#b7a06c" />
            <LegendItem label="Cave" color="#7a6a94" />
            <LegendItem label="Dungeon" color="#91484b" />
            <LegendItem label="Water influence" color="#3f8ec4" />
            <LegendItem label="Mountain influence" color="#a3a83b" />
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
          <div
            className="grid gap-px rounded-lg bg-[var(--line)] p-px"
            style={{ gridTemplateColumns: `repeat(${atlas.width}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: atlas.height }).map((_, y) =>
              Array.from({ length: atlas.width }).map((__, x) => {
                const chunk = chunksById.byCell[`${x},${y}`];
                const terrain = terrainAt(x, y);
                const emptyColor =
                  terrain === "water"
                    ? "#1d4d6c"
                    : terrain === "stone" || terrain === "snow"
                      ? "#575d68"
                      : "rgba(12, 18, 24, 0.45)";
                return (
                  <button
                    key={`${x}-${y}`}
                    type="button"
                    data-testid={chunk ? "chunk-cell" : undefined}
                    onClick={() => {
                      if (!chunk) return;
                      setSelectedId(chunk.id);
                      if (chunk.mapPlanId && world.mapPlans[chunk.mapPlanId]) {
                        onOpenPlan(chunk.mapPlanId);
                      }
                    }}
                    className={`h-7 rounded-[2px] text-[8px] font-bold leading-none flex items-center justify-center overflow-hidden ${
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
                    }}
                    title={
                      chunk
                        ? `${chunk.name} · ${chunk.kind}${
                            chunk.waterFeature !== "none" ? ` · water:${chunk.waterFeature}` : ""
                          }${chunk.mountainInfluence >= 0.45 ? " · mountain" : ""}`
                        : terrain
                    }
                    aria-label={
                      chunk
                        ? `Open ${chunk.name} chunk`
                        : `Empty ${terrain} cell ${x},${y}`
                    }
                  >
                    {chunk ? chunk.kind.slice(0, 2).toUpperCase() : ""}
                  </button>
                );
              }),
            )}
          </div>
          <p className="text-[10px] text-[var(--ink-faint)]">
            Cells are continent-scale planning cells. Colored cells have a playable
            chunk map behind them; clicking opens that generated chunk.
          </p>
        </div>

        <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 flex flex-col gap-2 min-h-[220px]">
          {selected ? (
            <>
              <div className="text-sm text-[var(--ink)] font-semibold">{selected.name}</div>
              <div className="text-[11px] text-[var(--ink-faint)]">
                {selected.kind} · template {selected.template || "settlement"} · biome{" "}
                {selected.biomeTheme}
              </div>
              <div className="text-[11px] text-[var(--ink-dim)]">
                Position {selected.gridX},{selected.gridY} · map {selected.mapPlanId}
              </div>
              <div className="text-[11px] text-[var(--ink-dim)]">
                Water: {selected.waterFeature} · mountain:{" "}
                {Math.round(selected.mountainInfluence * 100)}%
              </div>
              {selected.cityGroupId && (
                <div className="text-[11px] text-[var(--ink-dim)]">
                  City group: {selected.cityGroupId} · district {selected.district || "core"}
                </div>
              )}
              {selected.parentChunkId && (
                <div className="text-[11px] text-[var(--ink-dim)]">
                  Parent chunk: {selected.parentChunkId}
                </div>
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