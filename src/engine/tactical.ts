import { cleanText, regenerateId } from "./security";
import { clone, resolveCheck } from "./state";
import type {
  EncounterRecord,
  SaveProgress,
  TacticalEncounterState,
  TacticalTileKind,
  WorldDefinition,
} from "./types";

export type TacticalAction = "strike" | "guard" | "parley" | "disengage";

export function buildTacticalGrid(): TacticalTileKind[][] {
  const w = 7;
  const h = 5;
  const grid: TacticalTileKind[][] = [];
  for (let y = 0; y < h; y += 1) {
    const row: TacticalTileKind[] = [];
    for (let x = 0; x < w; x += 1) {
      if ((x === 2 && y === 1) || (x === 4 && y === 3)) {
        row.push("cover");
      } else if (x === 3 && y === 2) {
        row.push("hazard");
      } else if (x === 0 && y === 2) {
        row.push("exit");
      } else {
        row.push("open");
      }
    }
    grid.push(row);
  }
  return grid;
}

export function createTacticalEncounter(
  state: SaveProgress,
  _world?: WorldDefinition,
  options?: {
    title?: string;
    enemyName?: string;
    enemyRole?: string;
    stakes?: string;
  },
): EncounterRecord {
  const existing =
    state.activeEncounter && state.activeEncounter.outcome === "pending"
      ? state.activeEncounter
      : null;

  const existingOpponent = existing?.participants.find(
    (p) => p.toLowerCase() !== (state.protagonist.name || "").toLowerCase(),
  );

  const hostiles = state.npcs.filter(
    (n) =>
      n.attitude.toLowerCase().includes("hostile") ||
      n.attitude.toLowerCase().includes("watcher") ||
      n.role.toLowerCase().includes("watcher"),
  );
  const enemy = hostiles[0] || state.npcs[state.npcs.length - 1];
  const enemyName = cleanText(
    options?.enemyName || existingOpponent || enemy?.name,
    80,
    "Harbor Watcher",
  );
  const enemyRole = cleanText(
    options?.enemyRole ||
      (existingOpponent ? existing?.notes || "Road Confrontation" : enemy?.role),
    60,
    "Saltwatch Scout",
  );
  const title = cleanText(
    options?.title || existing?.title,
    100,
    `Tactical Skirmish: ${enemyName}`,
  );
  const stakes = cleanText(
    options?.stakes || existing?.stakes,
    240,
    `Keep control of ${state.location} without losing the sealed dispatch.`,
  );

  const tactical: TacticalEncounterState = {
    width: 7,
    height: 5,
    tiles: buildTacticalGrid(),
    playerPos: { x: 1, y: 2 },
    enemyPos: { x: 5, y: 2 },
    enemyName,
    enemyRole,
    enemyHp: 12,
    enemyMaxHp: 12,
    playerStance: "neutral",
    round: 1,
    log: [
      `${state.protagonist.name} faces ${enemyName} (${title}) at ${state.location}.`,
    ],
  };

  if (existing) {
    return {
      ...existing,
      title,
      stakes,
      participants:
        existing.participants.length > 0
          ? existing.participants
          : [state.protagonist.name, enemyName],
      tactical,
    };
  }

  return {
    id: regenerateId("enc"),
    title,
    participants: [state.protagonist.name, enemyName],
    locationId: state.currentNodeId,
    stakes,
    initialState: "Close quarters tactical stance.",
    outcome: "pending",
    tactical,
  };
}

export function detachTacticalView(state: SaveProgress): SaveProgress {
  if (!state.activeEncounter) return state;
  const s = clone(state);
  if (!s.activeEncounter) return s;
  if (s.activeEncounter.outcome !== "pending") {
    // Keep concluded encounter metadata visible without modal overlay, or clear only tactical grid
    s.activeEncounter = {
      ...s.activeEncounter,
      tactical: undefined,
    };
  } else {
    s.activeEncounter = {
      ...s.activeEncounter,
      tactical: undefined,
    };
  }
  s.updatedAt = Date.now();
  return s;
}

export function manhattanDist(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function advanceEnemyTurn(
  state: SaveProgress,
  tac: TacticalEncounterState,
  rng: () => number,
): void {
  if (tac.enemyHp <= 0) return;
  const dist = manhattanDist(tac.playerPos, tac.enemyPos);

  if (dist > 1) {
    // Move one step closer toward player along axis with larger delta
    const dx = tac.playerPos.x - tac.enemyPos.x;
    const dy = tac.playerPos.y - tac.enemyPos.y;
    const candidates: Array<{ x: number; y: number }> =
      Math.abs(dx) >= Math.abs(dy)
        ? [
            { x: tac.enemyPos.x + Math.sign(dx), y: tac.enemyPos.y },
            { x: tac.enemyPos.x, y: tac.enemyPos.y + Math.sign(dy || 1) },
          ]
        : [
            { x: tac.enemyPos.x, y: tac.enemyPos.y + Math.sign(dy) },
            { x: tac.enemyPos.x + Math.sign(dx || 1), y: tac.enemyPos.y },
          ];

    for (const c of candidates) {
      if (
        c.x >= 0 &&
        c.x < tac.width &&
        c.y >= 0 &&
        c.y < tac.height &&
        !(c.x === tac.playerPos.x && c.y === tac.playerPos.y) &&
        tac.tiles[c.y]?.[c.x] !== "hazard"
      ) {
        tac.enemyPos = c;
        tac.log.push(`${tac.enemyName} shifts to (${c.x}, ${c.y}).`);
        break;
      }
    }
    return;
  }

  // Adjacent: enemy attempts a strike mitigated by cover & Guarded stance
  const playerTile = tac.tiles[tac.playerPos.y]?.[tac.playerPos.x];
  const dcBonus =
    (tac.playerStance === "guarded" ? 3 : 0) +
    (playerTile === "cover" ? 2 : 0);
  const attackRoll = Math.floor(rng() * 20) + 1 + 2;
  const targetAc = 11 + dcBonus;

  if (attackRoll >= targetAc) {
    const dmg = tac.playerStance === "guarded" ? 1 : 2;
    state.health.current = Math.max(0, state.health.current - dmg);
    tac.log.push(
      `${tac.enemyName} presses in (roll ${attackRoll} vs ${targetAc}) — ${state.protagonist.name} loses ${dmg} HP.`,
    );
  } else {
    tac.log.push(
      `${tac.enemyName} swings wide (roll ${attackRoll} vs ${targetAc}) and misses.`,
    );
  }
}

export function stepTacticalMove(
  state: SaveProgress,
  dx: number,
  dy: number,
  rng: () => number = Math.random,
): SaveProgress {
  if (!state.activeEncounter?.tactical || state.activeEncounter.outcome !== "pending") {
    return state;
  }
  const s = clone(state);
  const enc = s.activeEncounter!;
  const tac = enc.tactical!;

  const nx = Math.max(0, Math.min(tac.width - 1, tac.playerPos.x + dx));
  const ny = Math.max(0, Math.min(tac.height - 1, tac.playerPos.y + dy));
  if (nx === tac.playerPos.x && ny === tac.playerPos.y) return state;
  if (nx === tac.enemyPos.x && ny === tac.enemyPos.y) return state;

  const tile = tac.tiles[ny]?.[nx];
  if (tile === "hazard") {
    tac.log.push(`${s.protagonist.name} avoids the slick hazard tile at (${nx}, ${ny}).`);
    return s;
  }

  tac.playerPos = { x: nx, y: ny };
  if (tile === "exit") {
    enc.outcome = "avoided";
    enc.notes = `${s.protagonist.name} slipped cleanly through the exit.`;
    tac.log.push(`${s.protagonist.name} reaches the exit and disengages cleanly.`);
    return s;
  }

  tac.playerStance = tile === "cover" ? "positioned" : "neutral";
  tac.log.push(
    `${s.protagonist.name} moves to (${nx}, ${ny})${tile === "cover" ? " behind cover" : ""}.`,
  );
  advanceEnemyTurn(s, tac, rng);
  tac.round += 1;
  tac.log = tac.log.slice(-10);
  s.updatedAt = Date.now();
  return s;
}

export function executeTacticalAction(
  state: SaveProgress,
  action: TacticalAction,
  rng: () => number = Math.random,
): SaveProgress {
  if (!state.activeEncounter?.tactical || state.activeEncounter.outcome !== "pending") {
    return state;
  }
  const s = clone(state);
  const enc = s.activeEncounter!;
  const tac = enc.tactical!;

  if (action === "disengage") {
    enc.outcome = "avoided";
    enc.notes = `Returned to narrative from ${enc.title}.`;
    tac.log.push(`${s.protagonist.name} disengages back into the narrative scene.`);
    s.updatedAt = Date.now();
    return s;
  }

  if (action === "guard") {
    tac.playerStance = "guarded";
    tac.log.push(`${s.protagonist.name} raises a guarded stance (+3 defense).`);
    advanceEnemyTurn(s, tac, rng);
    tac.round += 1;
    tac.log = tac.log.slice(-10);
    s.updatedAt = Date.now();
    return s;
  }

  if (action === "parley") {
    const check = resolveCheck(
      s,
      {
        attr: "cha",
        skill: "Persuasion",
        dc: 12,
        stakes: `De-escalate ${tac.enemyName} without bloodshed.`,
      },
      rng,
    );
    if (check.success) {
      const resolveDrop = check.crit === "success" ? 12 : 6;
      tac.enemyHp = Math.max(0, tac.enemyHp - resolveDrop);
      tac.log.push(`Parley (${check.text}): ${tac.enemyName} hesitates.`);
      if (tac.enemyHp <= 0) {
        enc.outcome = "resolved";
        enc.notes = `${tac.enemyName} backed down after sharp negotiation.`;
        tac.log.push(`${tac.enemyName} lowers their weapon and yields the lane.`);
        s.updatedAt = Date.now();
        return s;
      }
    } else {
      tac.log.push(`Parley (${check.text}): ${tac.enemyName} refuses to listen.`);
    }
    advanceEnemyTurn(s, tac, rng);
    tac.round += 1;
    tac.log = tac.log.slice(-10);
    s.updatedAt = Date.now();
    return s;
  }

  // action === "strike"
  const dist = manhattanDist(tac.playerPos, tac.enemyPos);
  if (dist > 2) {
    tac.log.push(`Too far to strike (${dist} tiles away) — move closer first.`);
    return s;
  }

  const useDex = s.attributes.dex >= s.attributes.str;
  const check = resolveCheck(
    s,
    {
      attr: useDex ? "dex" : "str",
      skill: useDex ? "Stealth" : "Athletics",
      dc: 11,
      stakes: `Strike or disarm ${tac.enemyName}.`,
    },
    rng,
  );
  if (check.success) {
    const dmg =
      (check.crit === "success" ? 6 : 4) +
      (tac.playerStance === "positioned" ? 2 : 0);
    tac.enemyHp = Math.max(0, tac.enemyHp - dmg);
    tac.log.push(`Strike (${check.text}) — deals ${dmg} resolve damage!`);
    if (tac.enemyHp <= 0) {
      enc.outcome = "resolved";
      enc.notes = `${s.protagonist.name} prevailed over ${tac.enemyName}.`;
      tac.log.push(`${tac.enemyName} is outmatched and retreats!`);
      s.updatedAt = Date.now();
      return s;
    }
  } else {
    tac.log.push(`Strike (${check.text}) — glances off!`);
  }

  advanceEnemyTurn(s, tac, rng);
  tac.round += 1;
  tac.log = tac.log.slice(-10);
  s.updatedAt = Date.now();
  return s;
}
