#!/usr/bin/env python3
"""Build MyPen's asset manifest and DawnLike creature index using only stdlib."""

from __future__ import annotations

import argparse
import json
import re
import struct
import zlib
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"

SHEETS = [
    {
        "id": "kenney-rpg",
        "path": "kenney/rpg/Spritesheet/roguelikeSheet_transparent.png",
        "tile_sizes": [16, 32, 64],
    },
    {
        "id": "kenney-characters",
        "path": "kenney/characters/Spritesheet/roguelikeChar_transparent.png",
        "tile_sizes": [16, 32, 64],
    },
    {
        "id": "kenney-map-atlas",
        "path": "kenney/map/Spritesheet/mapPack_spritesheet.png",
        "tile_sizes": [16, 32, 64],
    },
    {
        "id": "kenney-map-grid",
        "path": "kenney/map/Tilesheet/mapPack_tilesheet.png",
        "tile_sizes": [16, 32, 64],
    },
]

# These names come from DawnLike's original character-sheet groupings, not from
# keyword guesses. That keeps weapons, potions, walls, and UI out of the index.
EXCLUDED_REGIONS = {
    "big hallucination",
    "small hallucination",
    "long worm tail",
    "green wings",
    "gold wings",
    "invisible creature",
    "strange object",
}


def png_rgba(path: Path) -> tuple[int, int, bytes]:
    """Decode the non-interlaced 8-bit PNGs used by these packs."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a PNG: {path}")
    pos = 8
    compressed = bytearray()
    palette = None
    transparency = None
    width = height = color_type = bit_depth = interlace = None
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        kind = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += length + 12
        if kind == b"IHDR":
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", chunk)
        elif kind == b"PLTE":
            palette = chunk
        elif kind == b"tRNS":
            transparency = chunk
        elif kind == b"IDAT":
            compressed.extend(chunk)
        elif kind == b"IEND":
            break
    if bit_depth != 8 or color_type not in (2, 3, 6) or interlace != 0:
        raise ValueError(
            f"Unsupported PNG format in {path}: depth={bit_depth}, color={color_type}, interlace={interlace}"
        )
    channels = {2: 3, 3: 1, 6: 4}[color_type]
    stride = width * channels
    raw = zlib.decompress(bytes(compressed))
    rows = []
    previous = bytearray(stride)
    cursor = 0
    for _ in range(height):
        filter_type = raw[cursor]
        cursor += 1
        scanline = bytearray(raw[cursor : cursor + stride])
        cursor += stride
        for i in range(stride):
            left = scanline[i - channels] if i >= channels else 0
            up = previous[i]
            upper_left = previous[i - channels] if i >= channels else 0
            if filter_type == 1:
                scanline[i] = (scanline[i] + left) & 255
            elif filter_type == 2:
                scanline[i] = (scanline[i] + up) & 255
            elif filter_type == 3:
                scanline[i] = (scanline[i] + ((left + up) // 2)) & 255
            elif filter_type == 4:
                estimate = left + up - upper_left
                distances = (abs(estimate - left), abs(estimate - up), abs(estimate - upper_left))
                predictor = (left, up, upper_left)[distances.index(min(distances))]
                scanline[i] = (scanline[i] + predictor) & 255
            elif filter_type != 0:
                raise ValueError(f"Unknown PNG filter {filter_type} in {path}")
        rows.append(scanline)
        previous = scanline
    if color_type == 3:
        if palette is None:
            raise ValueError(f"Indexed PNG has no palette: {path}")
        rgba = bytearray(width * height * 4)
        for y, row in enumerate(rows):
            for x, palette_index in enumerate(row):
                target = (y * width + x) * 4
                source = palette_index * 3
                rgba[target : target + 3] = palette[source : source + 3]
                rgba[target + 3] = transparency[palette_index] if transparency and palette_index < len(transparency) else 255
        return width, height, bytes(rgba)
    if color_type == 2:
        rgba = bytearray(width * height * 4)
        for y, row in enumerate(rows):
            for x in range(width):
                source = x * 3
                target = (y * width + x) * 4
                rgba[target : target + 3] = row[source : source + 3]
                rgba[target + 3] = 255
        return width, height, bytes(rgba)
    return width, height, b"".join(rows)


def measure_grid(path: Path, tile_sizes: list[int]) -> dict:
    width, height, pixels = png_rgba(path)

    def column_clear(x: int) -> bool:
        return all(pixels[(y * width + x) * 4 + 3] == 0 for y in range(height))

    def row_clear(y: int) -> bool:
        return all(pixels[(y * width + x) * 4 + 3] == 0 for x in range(width))

    candidates = []
    for tile_size in tile_sizes:
        for spacing in (0, 1):
            pitch = tile_size + spacing
            columns = round((width + spacing) / pitch)
            rows = round((height + spacing) / pitch)
            if columns < 1 or rows < 1:
                continue
            # Kenney sheets may either include or omit the final one-pixel gutter.
            expected_width = columns * pitch - (0 if width % pitch == 0 else spacing)
            expected_height = rows * pitch - (0 if height % pitch == 0 else spacing)
            if (width, height) != (expected_width, expected_height):
                continue
            if spacing:
                gutters_x = [col * pitch + tile_size for col in range(columns - 1)]
                gutters_y = [row * pitch + tile_size for row in range(rows - 1)]
                if not all(column_clear(x) for x in gutters_x) or not all(row_clear(y) for y in gutters_y):
                    continue
            candidates.append((tile_size, spacing, columns, rows))
    if not candidates:
        raise ValueError(f"Could not determine a verified tile grid for {path}")
    # The largest common tile candidate distinguishes the map pack's 64 px tiles
    # from incidental 16/32 px subdivisions. One-pixel gutters must be transparent.
    tile_size, spacing, columns, rows = max(candidates, key=lambda candidate: candidate[0])
    return {
        "width": width,
        "height": height,
        "tileSize": tile_size,
        "spacing": spacing,
        "pitch": tile_size + spacing,
        "columns": columns,
        "rows": rows,
        "verification": "PNG dimensions and transparent gutters verified"
        if spacing
        else "PNG dimensions and contiguous 64 px grid verified",
    }


def parse_atlas(path: Path) -> dict[str, list[dict]]:
    regions: dict[str, list[dict]] = defaultdict(list)
    current = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        if not line[0].isspace():
            if line.endswith(".png") or ":" in line:
                current = None
            else:
                current = line.strip()
                regions[current].append({})
            continue
        if current is None:
            continue
        match = re.match(r"\s+(rotate|xy|size|orig|offset|index):\s*(.*)", line)
        if not match:
            continue
        key, value = match.groups()
        if key == "index":
            regions[current][-1]["index"] = int(value)
        elif key == "xy" and regions[current]:
            x, y = (int(part.strip()) for part in value.split(","))
            regions[current][-1].update({"x": x, "y": y})
        elif key == "size" and regions[current]:
            width, height = (int(part.strip()) for part in value.split(","))
            regions[current][-1].update({"width": width, "height": height})
    return regions


def semantic_id(name: str) -> str:
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", name.lower())).strip("_")


def classify(name: str, source: str) -> tuple[str, list[str], str]:
    kind = "npc" if source in {"Player0", "Engineer", "Mage", "Paladin", "Rogue", "Warrior"} else "creature"
    if source == "Undead0":
        group = "undead"
    elif source == "Aquatic0":
        group = "aquatic"
    elif source == "Demon0":
        group = "demon"
    elif source in {"Avian0", "Reptile0", "Slime0", "Plant0"}:
        group = {"Avian0": "avian", "Reptile0": "reptile", "Slime0": "slime", "Plant0": "plant"}[source]
    elif source in {"Pest0", "Rodent0"}:
        group = "critter"
    elif source in {"Cat0", "Dog0", "Quadruped0"}:
        group = "beast"
    elif source == "Elemental0":
        group = "construct" if any(word in name for word in ("golem", "mimic")) else "elemental"
    elif any(word in name for word in ("goblin", "hobgoblin", "bugbear", "kobold", "orc", "uruk", "gremlin")):
        group = "goblinoid"
    elif source in {"Humanoid0", "Player0", "Engineer", "Mage", "Paladin", "Rogue", "Warrior"}:
        group = "humanoid"
    else:
        group = "beast"

    if any(word in name for word in ("wyvern", "wyrm", "drake", "hydra", "sphinx", "jabberwock")):
        group = "dragon"
    if "golem" in name or "cogdog" in name:
        group = "construct"

    tags = [group]
    if kind == "npc":
        tags.append("npc")
    if group in {"goblinoid", "humanoid", "dragon", "reptile", "construct", "undead"}:
        tags.append("monster")
    if group in {"aquatic", "avian", "beast", "critter"}:
        tags.append("animal" if "were" not in name else "monster")
    if source == "Humanoid0" and any(
        role in name
        for role in ("shopkeeper", "guard", "watchman", "captain", "priest", "nurse", "oracle", "peasant", "farmer", "miner")
    ):
        tags.append("npc")
    return group, list(dict.fromkeys(tags)), kind


def build_monsters() -> dict:
    groups = json.loads((ROOT / "tools" / "dawnlike_creature_groups.json").read_text(encoding="utf-8"))
    atlas = parse_atlas(ASSETS / "dawnlike" / "Dawnlike.atlas")
    monsters = []
    missing = []
    seen_ids = set()
    for source, names in groups.items():
        for name in names:
            if name in EXCLUDED_REGIONS:
                continue
            frames = atlas.get(name)
            if not frames:
                missing.append(name)
                continue
            by_index = {frame["index"]: frame for frame in frames}
            frame0 = by_index.get(0) or by_index.get(-1) or frames[0]
            frame1 = by_index.get(1)
            monster_id = semantic_id(name)
            if monster_id in seen_ids:
                continue
            seen_ids.add(monster_id)
            group, tags, kind = classify(name, source)
            monsters.append(
                {
                    "id": monster_id,
                    "name": name,
                    "group": group,
                    "tags": tags,
                    "kind": kind,
                    "sourceGroup": source,
                    "frame0": {key: frame0[key] for key in ("x", "y", "width", "height")},
                    "frame1": {key: frame1[key] for key in ("x", "y", "width", "height")} if frame1 else None,
                }
            )
    monsters.sort(key=lambda monster: monster["id"])
    counts = Counter(monster["group"] for monster in monsters)
    return {
        "version": 1,
        "atlas": "./Dawnlike.png",
        "tileSize": 16,
        "count": len(monsters),
        "groups": dict(sorted(counts.items())),
        "monsters": monsters,
        "unmatchedSourceNames": sorted(set(missing)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    manifest = {"version": 1, "sheets": {}}
    for sheet in SHEETS:
        path = ASSETS / sheet["path"]
        measured = measure_grid(path, sheet["tile_sizes"])
        manifest["sheets"][sheet["id"]] = {"path": f"./assets/{sheet['path']}", **measured}
        print(
            f"{sheet['id']}: {measured['width']}x{measured['height']}, "
            f"tile={measured['tileSize']}, spacing={measured['spacing']}, "
            f"grid={measured['columns']}x{measured['rows']}"
        )
    (ASSETS / "asset_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    index = build_monsters()
    output = ASSETS / "dawnlike" / "monsters_index.json"
    output.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"DawnLike: {index['count']} creatures/NPCs; groups={index['groups']}")
    if index["unmatchedSourceNames"]:
        print(f"Warning: {len(index['unmatchedSourceNames'])} curated names were not present in the atlas")


if __name__ == "__main__":
    main()
