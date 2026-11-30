import type { BuildingStyle } from "./types";

interface RoofPalette {
  base: string;
  alternate: string;
  seam: string;
  ridge: string;
  highlight: string;
  eave: string;
}

const ROOF_PALETTES: Record<BuildingStyle, RoofPalette> = {
  timber: {
    base: "#8f4f38",
    alternate: "#995940",
    seam: "rgba(52, 25, 18, 0.46)",
    ridge: "#543026",
    highlight: "#c9825b",
    eave: "#3c2922",
  },
  sandstone: {
    base: "#a96f42",
    alternate: "#b47b4b",
    seam: "rgba(73, 43, 23, 0.42)",
    ridge: "#6e4930",
    highlight: "#d7a06a",
    eave: "#4c3528",
  },
  light_stone: {
    base: "#566d78",
    alternate: "#607985",
    seam: "rgba(24, 39, 48, 0.48)",
    ridge: "#354953",
    highlight: "#94acb4",
    eave: "#27363e",
  },
  slate: {
    base: "#414c61",
    alternate: "#4a566c",
    seam: "rgba(17, 23, 35, 0.52)",
    ridge: "#272f40",
    highlight: "#7f8da7",
    eave: "#1e2632",
  },
};

export function drawProceduralRoofTile(
  ctx: CanvasRenderingContext2D,
  style: BuildingStyle,
  edges: { top: boolean; bottom: boolean; left: boolean; right: boolean },
  px: number,
  py: number,
  size: number,
  hash: number,
): void {
  const palette = ROOF_PALETTES[style] || ROOF_PALETTES.timber;
  const rowHeight = Math.max(3, Math.round(size / 7));
  ctx.fillStyle = (hash & 1) === 0 ? palette.base : palette.alternate;
  ctx.fillRect(px, py, size, size);

  // Offset shingle courses continue across tile boundaries, so the whole roof
  // reads as one assembly rather than a repeated 16px stamp.
  for (let y = rowHeight; y < size; y += rowHeight) {
    ctx.fillStyle = palette.seam;
    ctx.fillRect(px, py + y, size, 1);
    const course = Math.floor(y / rowHeight);
    const offset = course % 2 === 0 ? 0 : Math.floor(size / 4);
    for (let x = offset; x < size; x += Math.max(5, Math.floor(size / 2))) {
      ctx.fillRect(px + x, py + y - rowHeight, 1, rowHeight);
    }
  }

  if (edges.top) {
    ctx.fillStyle = palette.ridge;
    ctx.fillRect(px, py, size, Math.max(3, Math.floor(size / 7)));
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(px, py, size, 1);
  }
  if (edges.bottom) {
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(px, py + size - Math.max(4, Math.floor(size / 6)), size, 1);
    ctx.fillStyle = palette.eave;
    ctx.fillRect(px, py + size - Math.max(3, Math.floor(size / 8)), size, Math.max(3, Math.floor(size / 8)));
  }
  if (edges.left) {
    ctx.fillStyle = palette.ridge;
    ctx.fillRect(px, py, 2, size);
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(px + 2, py, 1, size);
  }
  if (edges.right) {
    ctx.fillStyle = palette.ridge;
    ctx.fillRect(px + size - 2, py, 2, size);
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(px + size - 3, py, 1, size);
  }
}
