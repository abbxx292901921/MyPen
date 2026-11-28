#!/usr/bin/env python3
"""Audit Kenney character cells without loading image data into model context."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

from build_assets import png_rgba

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_PATH = ROOT / "assets/kenney/characters/items_registry.json"
SHEET_PATH = ROOT / "assets/kenney/characters/Spritesheet/roguelikeChar_transparent.png"


def scan_cells() -> tuple[dict, dict[tuple[int, int], dict]]:
    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    width, height, pixels = png_rgba(SHEET_PATH)
    size = registry["tileSize"]
    pitch = size + registry["spacing"]
    cells: dict[tuple[int, int], dict] = {}
    for row in range(round((height + registry["spacing"]) / pitch)):
        for col in range(round((width + registry["spacing"]) / pitch)):
            opaque = []
            colors = Counter()
            for y in range(size):
                for x in range(size):
                    offset = ((row * pitch + y) * width + col * pitch + x) * 4
                    r, g, b, a = pixels[offset : offset + 4]
                    if a > 16:
                        opaque.append((x, y))
                        colors[(r, g, b)] += 1
            bounds = None
            if opaque:
                xs = [point[0] for point in opaque]
                ys = [point[1] for point in opaque]
                bounds = [min(xs), min(ys), max(xs), max(ys)]
            cells[(col, row)] = {
                "pixels": len(opaque),
                "coverage": round(len(opaque) / (size * size), 3),
                "bounds": bounds,
                "head": sum(1 for _, y in opaque if y <= 6),
                "torso": sum(1 for _, y in opaque if 6 <= y <= 12),
                "legs": sum(1 for _, y in opaque if y >= 11),
                "colors": [list(color) for color, _ in colors.most_common(3)],
            }
    return registry, cells


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ascii", help="Print a compact alpha mask for col,row")
    parser.add_argument("--nonempty", action="store_true", help="List only populated cells")
    args = parser.parse_args()
    registry, cells = scan_cells()

    if args.ascii:
        col, row = (int(value) for value in args.ascii.split(","))
        cell = cells[(col, row)]
        print(json.dumps({"cell": [col, row], **cell}))
        width, _, pixels = png_rgba(SHEET_PATH)
        pitch = registry["tileSize"] + registry["spacing"]
        for y in range(registry["tileSize"]):
            line = ""
            for x in range(registry["tileSize"]):
                alpha = pixels[((row * pitch + y) * width + col * pitch + x) * 4 + 3]
                line += "#" if alpha > 160 else "+" if alpha > 16 else "."
            print(line)
        return

    entries = [entry for entry in registry["items"] if entry["layer"] in ("armor", "head")]
    if args.nonempty:
        for (col, row), cell in cells.items():
            if cell["pixels"]:
                print(f"{col:2},{row:2} px={cell['pixels']:3} bounds={cell['bounds']} H/T/L={cell['head']}/{cell['torso']}/{cell['legs']} colors={cell['colors']}")
        return
    for entry in entries:
        sprite = entry["sprite"]
        cell = cells[(sprite["col"], sprite["row"])]
        print(f"{entry['id']:24} ({sprite['col']:2},{sprite['row']:2}) px={cell['pixels']:3} bounds={cell['bounds']} H/T/L={cell['head']}/{cell['torso']}/{cell['legs']} colors={cell['colors']}")


if __name__ == "__main__":
    main()
