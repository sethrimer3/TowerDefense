import { rangeScale } from "./building-orders.ts";
import { isBlightWorm } from "./blight-worm-tuning.ts";
import { fortressAreaTargets } from "./fortress.ts";
import {chargeIdle} from "./chrono.ts";
import { mageChillSpeed } from "./mage-attunements.ts";
import { buildingPaths } from "../specializations.ts";
/** The wizard tower: it alternates between a flamethrower and an ice wave,
 * resting a moment after each.
 *
 * - **Flamethrower:** a cone of fire aimed at the nearest enemy in reach,
 *   swinging after it as it moves, burning everything inside for a burst of
 *   `FLAME_SECONDS`, flying enemies too.
 * - **Ice wave:** a front of ice shards spreading out in a fan toward the
 *   nearest enemy; everything it crosses takes one hit and is chilled
 *   (slowed) for a while.
 *
 * Neither draws from the run's random stream: what they look like is
 * decided by the renderer, so a battle with a wizard tower still replays
 * exactly from its seed. Aim is a unit vector, not an angle, and cones are
 * tested by slope, so every engine plays them alike (no trigonometry). */
import { sheltered, meltIceCone } from "./boats.ts";
import { ENEMIES,
  CHILL_SPEED,
  FLAME_SECONDS,
  FLAME_SPREAD,
  ICE_SPREAD,
  ICE_RANGE,
  ICE_SPEED,
  WIZARD_REST,
  flameDps,
  flameRange,
  iceChill,
  iceDamage,
  isWizardTower,
} from "./catalog.ts";
import type { Building } from "./citygen.ts";
import { center, nearest } from "./pathing.ts";
import type { DefendSim, Enemy } from "./sim.ts";
import { dist } from "../exact.ts";
import { PYRO, RIME, STORM, pathRank } from "../knowledge-paths.ts";
import { chainBolt } from "./dark-wizards.ts";
import { iceFireSpeed } from "./sigils.ts";

/** A wizard tower's path ranks (`knowledge-paths.ts`, each 0 unless worn)
 * and what it casts: the Pyre tower only flames (`fire`), the Frost tower
 * only ice (`ice`), the Storm tower bolts for flames (`bolt`). A plain
 * wizard tower wearing a path (old fixtures' `Bonuses.paths`) casts as the
 * tower that path belongs to. */
const paths = (sim: Armed, b?: Building) => {
  const p = buildingPaths(sim, b), k = b?.kind;
  const pyro = pathRank(p, "pyreTower", "pyromancy"), rime = pathRank(p, "frostTower", "rime"), storm = pathRank(p, "stormTower", "storm");
  return { pyro, rime, storm, fire: k === "pyreTower" || pyro > 0, ice: k === "frostTower" || rime > 0, bolt: k === "stormTower" || storm > 0 };
};
/** What a tower's reach depends on: the levels and the Study's paths. */
type Armed = Pick<DefendSim, "levels" | "bonuses">;
/** How far a tower's flame (or bolt) reaches. */
export const fireReach = (sim: Armed, b?: Building) => (flameRange(sim.levels.wizardFlame ?? 0) + (paths(sim, b).pyro >= 2 ? PYRO.reach : 0)) * rangeScale(sim,b);
/** How far its ice runs. */
export const iceReach = (sim: Armed, b?: Building) => (ICE_RANGE + (paths(sim, b).rime >= 2 ? RIME.reach : 0)) * rangeScale(sim,b);
/** How far a wizard tower reaches with what it casts: the Frost tower
 * casts only ice, the Pyre tower only flames, otherwise it alternates. */
export const wizardReach = (sim: Armed, b?: Building) => {
  const { fire, ice } = paths(sim, b);
  return ice ? iceReach(sim, b) : fire ? fireReach(sim, b) : Math.max(fireReach(sim, b), iceReach(sim, b));
};

/** A burst of fire from a wizard tower: where it leaves the tower, which
 * way it points (`dx`, `dy`, a unit vector turning after its target), how
 * long it has burned and will burn, and its reach. */
export type Flame = { tower: number; x: number; y: number; dx: number; dy: number; t: number; dur: number; range: number; target: number };
/** An ice wave: its origin, the middle of its fan (a unit vector) and its
 * spread (half-width as a slope), how far the front has come (`r`, cells)
 * and where it stops, its age, a seed for how its shards look, and who it
 * has hit. */
export type Frost = { tower?: number; x: number; y: number; dx: number; dy: number; spread: number; r: number; range: number; t: number; seed: number; hit: number[] };

/** The unit vector from (x, y) toward (tx, ty), pointing up when they meet. */
function toward(x: number, y: number, tx: number, ty: number) {
  const d = dist(tx - x, ty - y);
  return d > 1e-9 ? { dx: (tx - x) / d, dy: (ty - y) / d } : { dx: 0, dy: -1 };
}

/** How fast a flame swings after its target (radians a second). */
const FLAME_TURN = 3.2;
/** How long the shards stand after the front has passed, for the renderer. */
export const FROST_LINGER = 1.6;

/** What a wizard tower is building in its magic circle (`charge-art.ts`). */
export type Spell = "fire" | "frost" | "lightning" | "sigil";

/** Each wizard tower's next attack and rest. */
export class Wizards {
  readonly next = new Map<number, "flame" | "ice">();
  readonly rest = new Map<number, number>();
  /** How long each tower's current rest was when it began, and when (on
   * the sim's clock) and what it last cast. Bookkeeping for the renderer's
   * charging circles only: nothing in the battle reads them. */
  readonly span = new Map<number, number>();
  readonly cast = new Map<number, { at: number; spell: Spell }>();
  private waves = 0;

  /** Starts tower `id` resting `seconds`. */
  private rested(id: number, seconds: number) {
    this.rest.set(id, seconds);
    this.span.set(id, seconds);
  }

  private casting(sim: DefendSim, id: number, spell: Spell) {
    this.cast.set(id, { at: sim.time, spell });
  }

  forget(id: number) {
    this.next.delete(id); this.rest.delete(id); this.span.delete(id); this.cast.delete(id);
  }

  step(sim: DefendSim, dt: number) {
    for (const b of sim.map.buildings) {
      if (!isWizardTower(b.kind) || b.kind === "sigilTower" || !sim.intact(b)) continue;
      const rest = (this.rest.get(b.id) ?? 0) - dt;
      this.rest.set(b.id, Math.max(0, rest));
      if (rest > 0 || sim.flames.some((f) => f.tower === b.id)) continue;
      // The Pyre tower gives up the ice, the Frost tower the flames; the Storm tower casts a bolt for each flame.
      const { fire, ice, bolt, storm } = paths(sim, b);
      const turn = fire ? "flame" : ice ? "ice" : (this.next.get(b.id) ?? "flame");
      if (turn === "ice") this.ice(sim, b);
      else if (bolt) this.bolt(sim, b, storm);
      else this.flame(sim, b);
    }
  }

  private flame(sim: DefendSim, b: Building) {
    const c = center(b.rect), range = fireReach(sim, b);
    const target = sim.buildingTarget(b,range);
    if (!target) {
      const duration=FLAME_SECONDS*(paths(sim,b).pyro>=3?PYRO.burn:1),damage=flameDps(sim.levels.wizardFlame??0)*sim.bonuses.towerDamage*PYRO.damage[paths(sim,b).pyro]*duration;
      chargeIdle(sim,c,range,damage,()=>true,()=>{this.rested(b.id,WIZARD_REST+duration);this.casting(sim,b.id,"fire");this.next.set(b.id,"ice");});return;
    }
    const dur = paths(sim, b).pyro >= 3 ? FLAME_SECONDS * PYRO.burn : FLAME_SECONDS;
    sim.flames.push({ tower: b.id, x: c.x, y: c.y - 0.4, ...toward(c.x, c.y - 0.4, target.x, target.y), t: 0, dur, range, target: target.id });
    this.casting(sim, b.id, "fire");
    this.next.set(b.id, "ice");
  }

  /** Stormcalling: a chain bolt from the tower's top where a flame would be. */
  private bolt(sim: DefendSim, b: Building, rank: number) {
    const c = center(b.rect), range = fireReach(sim, b);
    const target = sim.buildingTarget(b,range);
    if (!target) {const damage=flameDps(sim.levels.wizardFlame??0)*STORM.damage*(rank>=3?STORM.surge:1)*sim.bonuses.towerDamage;
      chargeIdle(sim,c,range,damage,()=>true,()=>{this.rested(b.id,WIZARD_REST);this.casting(sim,b.id,"lightning");this.next.set(b.id,"ice");});return;}
    const surge = rank >= 3 ? STORM.surge : 1;
    const damage = flameDps(sim.levels.wizardFlame ?? 0) * STORM.damage * surge * sim.bonuses.towerDamage;
    chainBolt(sim, { x: c.x, y: c.y - 0.9 }, target, damage, STORM.links[rank], STORM.jump[rank]);
    this.casting(sim, b.id, "lightning");
    this.next.set(b.id, "ice");
    this.rested(b.id, WIZARD_REST);
  }

  private ice(sim: DefendSim, b: Building) {
    const c = center(b.rect);
    const range = iceReach(sim, b);
    const target = sim.buildingTarget(b,range);
    if (!target) {const rest=paths(sim,b).ice?WIZARD_REST/2:WIZARD_REST;
      chargeIdle(sim,c,range,iceDamage(sim.levels.wizardIce??0)*sim.bonuses.towerDamage*(paths(sim,b).rime>=2?RIME.damage:1),()=>true,()=>{this.rested(b.id,rest);this.casting(sim,b.id,"frost");this.next.set(b.id,"flame");});return;}
    sim.frosts.push({
      ...(sim.bonuses.structurePaths ? { tower: b.id } : {}), x: c.x, y: c.y, ...toward(c.x, c.y, target.x, target.y), spread: ICE_SPREAD,
      r: 0.6, range, t: 0, seed: b.id * 7919 + this.waves++ * 104729, hit: [],
    });
    this.casting(sim, b.id, "frost");
    this.next.set(b.id, "flame");
    // The Frost tower's ice comes twice as often, with no flames between.
    this.rested(b.id, paths(sim, b).ice ? WIZARD_REST / 2 : WIZARD_REST);
  }

  /** A flame that has burned out leaves its tower resting. */
  ended(tower: number) {
    this.rested(tower, WIZARD_REST);
  }

  /** Where tower `b` stands in building its next spell, for the renderer:
   * how far along (0 to 1, 1 holding fully charged), what it is building,
   * whether a flame is pouring from it now, and its last cast. */
  charge(sim: DefendSim, b: Building) {
    const { fire, ice, bolt } = paths(sim, b);
    const turn = fire ? "flame" : ice ? "ice" : (this.next.get(b.id) ?? "flame");
    const spell: Spell = turn === "ice" ? "frost" : bolt ? "lightning" : "fire";
    const rest = this.rest.get(b.id) ?? 0, span = this.span.get(b.id) ?? 0;
    return { p: span > 0 ? Math.min(1, Math.max(0, 1 - rest / span)) : 1, spell, span, pouring: sim.flames.some((f) => f.tower === b.id), cast: this.cast.get(b.id) };
  }
}

/** Whether `e` stands in the fan from (x, y) along (dx, dy), widening by
 * `spread` a cell, within `reach`, with a little leeway for its bulk. */
function inFan(e: Pick<Enemy, "x" | "y">, x: number, y: number, dx: number, dy: number, spread: number, reach: number) {
  const ox = e.x - x, oy = e.y - y;
  if (ox * ox + oy * oy > reach * reach) return false;
  const along = ox * dx + oy * dy, across = Math.abs(ox * dy - oy * dx);
  return along > -0.3 && across <= Math.max(0, along) * spread + 0.3;
}

/** Turns unit vector (dx, dy) toward (tx, ty) by at most `step` radians,
 * with the small-angle series in place of trigonometry. */
function turnToward(dx: number, dy: number, tx: number, ty: number, step: number) {
  const cross = dx * ty - dy * tx, dot = dx * tx + dy * ty;
  // cos(step), from its series: close enough for a few degrees a step.
  if (dot >= 1 - (step * step) / 2 + (step * step * step * step) / 24) return { dx: tx, dy: ty };
  const t = step + (step * step * step) / 3, side = cross >= 0 ? 1 : -1;
  const nx = dx - dy * t * side, ny = dy + dx * t * side, len = dist(nx, ny);
  return { dx: nx / len, dy: ny / len };
}

/** Flames swing after their target and burn everything in their cone. */
export function stepFlames(sim: DefendSim, wizards: Wizards, dt: number) {
  for (const f of sim.flames) {
    f.t += dt;
    if (!sim.intact(sim.map.buildings[f.tower])) f.t = f.dur;
    const building=sim.map.buildings[f.tower];
    f.range=fireReach(sim,building);
    const target = sim.buildingTarget(building,f.range);
    if (target) {
      f.target = target.id;
      const aim = toward(f.x, f.y, target.x, target.y);
      Object.assign(f, turnToward(f.dx, f.dy, aim.dx, aim.dy, FLAME_TURN * dt));
    }
    // The fire takes a moment to reach full length.
    const reach = f.range * Math.min(1, f.t / 0.25);
    meltIceCone(sim, f.x, f.y, f.dx, f.dy, reach, FLAME_SPREAD);
    const dps = flameDps(sim.levels.wizardFlame ?? 0) * sim.bonuses.towerDamage * PYRO.damage[paths(sim, sim.map.buildings[f.tower]).pyro];
    for (const e of fortressAreaTargets(sim.enemiesNear(f.x, f.y, reach))) if (inFan(e, f.x, f.y, f.dx, f.dy, FLAME_SPREAD, reach) && !sheltered(sim, e.x, e.y)) sim.hurtEnemy(e, dps * dt, true, "ranged", f, false, "fire");
    if (f.t >= f.dur) wizards.ended(f.tower);
  }
  sim.flames = sim.flames.filter((f) => f.t < f.dur);
}

/** Ice fronts spread, hitting and chilling each enemy once as they pass. */
export function stepFrosts(sim: DefendSim, dt: number) {
  for (const w of sim.frosts) {
    const rime = paths(sim, w.tower === undefined ? undefined : sim.map.buildings[w.tower]).rime;
    const damage = iceDamage(sim.levels.wizardIce ?? 0) * sim.bonuses.towerDamage * (rime >= 2 ? RIME.damage : 1);
    const chill = iceChill(sim.levels.wizardIce ?? 0) * (rime ? RIME.chill : 1);
    w.t += dt;
    if (w.r >= w.range) continue;
    w.r = Math.min(w.range, w.r + ICE_SPEED * dt);
    for (const e of fortressAreaTargets(sim.enemiesNear(w.x, w.y, w.r))) {
      if (w.hit.includes(e.id) || !inFan(e, w.x, w.y, w.dx, w.dy, w.spread, w.r)) continue;
      w.hit.push(e.id);
      if (sim.hurtEnemy(e, damage, true, "ranged", w) && (!ENEMIES[e.kind].unyielding || isBlightWorm(e.kind))) {
        e.chill = Math.max(e.chill ?? 0, chill);
        if (rime >= 3) e.freeze = Math.max(e.freeze ?? 0, RIME.freeze);
      }
    }
  }
  sim.frosts = sim.frosts.filter((w) => w.r < w.range || w.t < w.range / ICE_SPEED + FROST_LINGER);
}

/** How fast a chilled (or frozen, or signal-slowed) enemy moves, as a share of its pace. */
export const chilled = (e: Enemy) => (ENEMIES[e.kind].unyielding ? 1 : e.freeze || e.stagger ? 0 : Math.min(e.chill ? CHILL_SPEED : 1, mageChillSpeed(e), iceFireSpeed(e)) * (e.slowed ?? 1));
