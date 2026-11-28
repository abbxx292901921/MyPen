import test from "node:test";
import assert from "node:assert/strict";
import { auditMapGuardrails, createTavernTown, stampClearing, stampRoomInterior } from "./legoStamps";
import type { TileKind } from "./types";

test("parametric intact and ruined tavern towns obey doors and negative space", () => {
  for (const state of ["intact", "ruined"] as const) {
    const a = createTavernTown(1847, state);
    const b = createTavernTown(1847, state);
    assert.deepEqual(a, b);
    const audit = auditMapGuardrails(a.tiles, a.doors);
    assert.ok(audit.ok, audit.issues.join("; "));
    assert.ok(audit.openRatio >= 0.35);
    assert.ok(a.tiles.flat().includes("door"));
    if (state === "ruined") {
      assert.ok(a.tiles.flat().includes("ash"));
      assert.ok(a.tiles.flat().includes("broken_wall"));
      assert.ok(a.tiles.flat().includes("rubble"));
    }
  }
});

test("room and clearing stamps clip safely and retain door approaches", () => {
  const tiles = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => "grass" as TileKind));
  stampClearing(tiles, { x: 0, y: 0, radius: 4, state: "ruined" });
  const door = stampRoomInterior(tiles, { x: 1, y: 1, w: 9, h: 8, state: "intact", tavern: true });
  tiles[door.y + 1][door.x] = "cobble";
  tiles[door.y + 2][door.x] = "cobble";
  const audit = auditMapGuardrails(tiles, [door]);
  assert.ok(audit.ok, audit.issues.join("; "));
  assert.ok(tiles.flat().includes("bar_counter"));
  assert.ok(tiles.flat().includes("fireplace"));
});
