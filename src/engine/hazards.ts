import type { AttrKey, HazardPlan, SaveProgress, TileMapData } from "./types";
import { mod } from "./state";

export function hazardAt(
  map: Pick<TileMapData, "hazards">,
  x: number,
  y: number,
): HazardPlan | null {
  return map.hazards?.find((hazard) => hazard.x === x && hazard.y === y) || null;
}

export interface HazardRollResult {
  hazard: HazardPlan;
  roll: number;
  modifier: number;
  total: number;
  success: boolean;
  label: string;
}

// Deterministic 5e-style check so tests and replays never diverge. Different
// save turns and hazard IDs produce distinct rolls without hidden global state.
export function rollHazardCheck(
  hazard: HazardPlan,
  save: Pick<SaveProgress, "turn" | "attributes">,
): HazardRollResult {
  const score = save.attributes[hazard.attr] ?? 10;
  const modifier = mod(score);
  const localSeed = hazard.id
    .split("")
    .reduce((sum, ch, idx) => sum + ch.charCodeAt(idx) * (idx + 3), 0);
  const roll = (localSeed + save.turn * 29) % 20 + 1;
  const total = roll + modifier;
  return {
    hazard,
    roll,
    modifier,
    total,
    success: total >= hazard.dc,
    label: `${hazard.attr.toUpperCase()} save`,
  };
}

export function applyHazardStep(
  save: SaveProgress,
  hazard: HazardPlan,
  triggered: boolean,
): SaveProgress {
  const damage = triggered ? hazard.damage : 0;
  const flags = { ...save.flags };
  flags[`hazard:${hazard.id}:seen`] = true;
  if (triggered) flags[`hazard:${hazard.id}:triggered`] = (save.turn as number) || true;

  return {
    ...save,
    health: {
      ...save.health,
      current: Math.max(0, save.health.current - damage),
    },
    flags,
  };
}

export function hazardMessage(result: HazardRollResult): string {
  const damage = result.success ? 0 : result.hazard.damage;
  return result.success
    ? `You beat the ${result.hazard.kind.replace(/_/g, " ")} (${result.roll} + ${result.modifier} = ${result.total} vs DC ${result.hazard.dc}).`
    : `The ${result.hazard.kind.replace(/_/g, " ")} catches you for ${damage} damage (${result.roll} + ${result.modifier} = ${result.total} vs DC ${result.hazard.dc}).`;
}