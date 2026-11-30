import type { TileKind } from "./types";

export const GREYBOX_TILES = new Set<TileKind>([
  "cave_floor",
  "cave_wall",
  "lava",
  "trap_spikes",
  "trap_darts",
  "collapse",
]);

export function isGreyboxTile(tile: TileKind): boolean {
  return GREYBOX_TILES.has(tile);
}

// Deliberately isolated procedural artwork. Replacing these functions with a
// sprite catalog later does not affect cave generation or hazard behavior.
export function drawGreyboxTile(
  ctx: CanvasRenderingContext2D,
  tile: TileKind,
  px: number,
  py: number,
  size: number,
  phase: number,
  hash: number,
): void {
  const unit = size / 16;
  if (tile === "cave_floor") {
    ctx.fillStyle = (hash & 1) === 0 ? "#302f35" : "#343239";
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = "rgba(176, 165, 151, 0.10)";
    ctx.fillRect(px + ((hash % 9) + 2) * unit, py + (((hash >> 3) % 9) + 2) * unit, 3 * unit, unit);
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.fillRect(px, py + size - unit, size, unit);
    return;
  }
  if (tile === "cave_wall") {
    ctx.fillStyle = "#17191f";
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = (hash & 1) === 0 ? "#3d3b42" : "#454149";
    ctx.beginPath();
    ctx.moveTo(px, py + 4 * unit);
    ctx.lineTo(px + 5 * unit, py + unit);
    ctx.lineTo(px + 12 * unit, py + 3 * unit);
    ctx.lineTo(px + size, py + 2 * unit);
    ctx.lineTo(px + size, py + 12 * unit);
    ctx.lineTo(px + 10 * unit, py + 15 * unit);
    ctx.lineTo(px + 3 * unit, py + 13 * unit);
    ctx.lineTo(px, py + 15 * unit);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(196,186,170,0.16)";
    ctx.lineWidth = Math.max(1, unit);
    ctx.beginPath();
    ctx.moveTo(px + 3 * unit, py + 5 * unit);
    ctx.lineTo(px + 8 * unit, py + 3 * unit);
    ctx.lineTo(px + 12 * unit, py + 5 * unit);
    ctx.stroke();
    return;
  }
  if (tile === "lava") {
    ctx.fillStyle = phase === 0 ? "#8f2816" : "#a63217";
    ctx.fillRect(px, py, size, size);
    ctx.fillStyle = phase === 0 ? "#f06b22" : "#ff812d";
    ctx.fillRect(px, py + 3 * unit, size, 4 * unit);
    ctx.fillRect(px + ((phase * 3 + hash) % 8) * unit, py + 10 * unit, 9 * unit, 3 * unit);
    ctx.fillStyle = "#ffd36a";
    ctx.fillRect(px + ((hash + phase * 2) % 10) * unit, py + 4 * unit, 4 * unit, unit);
    ctx.fillRect(px + (((hash >> 2) + phase * 3) % 11) * unit, py + 11 * unit, 3 * unit, unit);
    return;
  }
  // Traps sit on the same greybox floor and remain visible in this demo. Runtime
  // flags can later hide them until revealed without changing the tile layout.
  drawGreyboxTile(ctx, "cave_floor", px, py, size, phase, hash);
  if (tile === "trap_spikes") {
    ctx.fillStyle = "#aeb4bd";
    for (let i = 0; i < 4; i += 1) {
      const x = px + (2 + i * 4) * unit;
      ctx.beginPath();
      ctx.moveTo(x, py + 13 * unit);
      ctx.lineTo(x + 2 * unit, py + 4 * unit);
      ctx.lineTo(x + 4 * unit, py + 13 * unit);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  if (tile === "trap_darts") {
    ctx.fillStyle = "#17191f";
    ctx.fillRect(px + 2 * unit, py + 2 * unit, 4 * unit, 12 * unit);
    ctx.fillStyle = "#d0b071";
    for (let i = 0; i < 3; i += 1) {
      ctx.fillRect(px + 3 * unit, py + (4 + i * 4) * unit, 2 * unit, 2 * unit);
    }
    ctx.strokeStyle = "#aeb4bd";
    ctx.beginPath();
    ctx.moveTo(px + 8 * unit, py + 8 * unit);
    ctx.lineTo(px + 14 * unit, py + 8 * unit);
    ctx.stroke();
    return;
  }
  if (tile === "collapse") {
    ctx.strokeStyle = "#13151a";
    ctx.lineWidth = Math.max(1, unit);
    ctx.beginPath();
    ctx.moveTo(px + 2 * unit, py + 2 * unit);
    ctx.lineTo(px + 8 * unit, py + 7 * unit);
    ctx.lineTo(px + 5 * unit, py + 14 * unit);
    ctx.moveTo(px + 8 * unit, py + 7 * unit);
    ctx.lineTo(px + 14 * unit, py + 4 * unit);
    ctx.moveTo(px + 8 * unit, py + 7 * unit);
    ctx.lineTo(px + 13 * unit, py + 13 * unit);
    ctx.stroke();
  }
}
