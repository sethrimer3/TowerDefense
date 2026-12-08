import type { Cue } from "../sound.ts";
import { areaForWave } from "./areas.ts";
import { iceAt, wetAt } from "./boats.ts";
import { CellType } from "./citygen.ts";
import { cellAt } from "./pathing.ts";
import type { Arrow, DefendSim } from "./sim.ts";

/** Presentation counts, consumed each frame and kept out of replay state. */
const pending = new WeakMap<DefendSim, Map<Cue, number>>();
export const resolvedArrows = new WeakSet<Arrow>();

export function reportBattleSound(sim: DefendSim, cue: Cue) {
  const counts = pending.get(sim);
  if (counts) counts.set(cue, (counts.get(cue) ?? 0) + 1);
}

export function battleSoundEvents(sim: DefendSim): Map<Cue, number> {
  let counts = pending.get(sim);
  if (!counts) pending.set(sim, counts = new Map());
  return counts;
}

export function reportGroundHit(sim: DefendSim, x: number, y: number) {
  if (!pending.has(sim)) return;
  const cell = cellAt(x, y);
  const area = areaForWave(sim.wave).id;
  let cue: Cue;
  if (iceAt(sim, x, y)) cue = "iceHit";
  else if (wetAt(sim, x, y) || sim.map.type[cell] === CellType.WATER) cue = "splash";
  else if (sim.solid[cell]) cue = "stoneHit";
  else if (area === "desert") {
    reportBattleSound(sim, "sandHit");
    reportBattleSound(sim, "sandGrit");
    return;
  } else if (area === "drowned" || area === "crystal") cue = "crystalHit";
  else if (area === "moss" || area === "fungal" || area === "magic") cue = "forestHit";
  else cue = "earthHit";
  reportBattleSound(sim, cue);
}
