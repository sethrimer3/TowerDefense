import { ordersOf, targetComparator } from "./building-orders.ts";
import { deployment, within } from "./deployment.ts";
import { inSquare } from "./square-range-art.ts";
import { groundMeleeTarget } from "./catalog.ts";
import { isMelee } from "./melee-facing.ts";
/** DEFEND's war banner: a consumable the player plants anywhere on the
 * board mid-defense to rally every mobile troop (swordsmen, archers, fire
 * mages, valkyries and the dark wizard). While it stands, a troop with
 * nothing in its own reach marches down the banner's walking field toward
 * it, as far as it can get (up to the wall when the banner stands beyond
 * it), and once there closes on the nearest enemy within `RALLY_REACH` of
 * it. Planting it again moves it; taking it down sends the troops back to
 * their usual ways. A rally flag (`flag`), planted free by a double tap, is
 * the same march with none of the banner's influence; either replaces the
 * other. It draws nothing from the run's random stream, and a
 * run without one plays exactly as before. */
import { dist, sq } from "../exact.ts";
import { CELL_COUNT, CELLS_W, cellInBounds, cellIndex } from "./grid.ts";
import { CellType } from "./citygen.ts";
import { cellAt, fillFlowField, findPath, nearest, type FieldTerrain, type Point } from "./pathing.ts";
import type { DefendSim, Enemy, Soldier } from "./sim.ts";

/** How far round the banner (in cells) rallied troops seek out enemies. */
export const RALLY_REACH = 5;
/** The price of walking out of a standing building's cell on the way: high,
 * so troops go round, but finite, so a walled-off banner still draws them up
 * to the nearest stretch of wall. */
const SOLID_COST = 40;
/** Seconds between refreshes of the walking field, as buildings fall and rise. */
const REFRESH = 1;
/** Cells of the field a troop walks before it looks again. */
const LEG = 8;
/** A troop sees enemies this near itself on the march (swordsmen). */
export const MARCH_SIGHT = 2.5;

export const bannerReach = (sim: DefendSim) => sim.bonuses.banner?.reach ?? RALLY_REACH;
export const bannerInfluence = (sim: DefendSim, at: Point) => !!sim.warBanner && !sim.warBanner.flag && inSquare({...sim.warBanner,r:bannerReach(sim)},at.x,at.y);
export const bannerDamage = (sim: DefendSim, s: Soldier) => s.damage * (sim.bonuses.banner && sim.bonuses.banner.damage !== 1 && bannerInfluence(sim, s) ? sim.bonuses.banner.damage : 1);
/** Preserve health percentage on both transitions; moving the banner cannot heal. */
export function stepBannerLife(sim: DefendSim, s: Soldier, dt: number) {
  if (s.hp <= 0) return;
  if (!s.bannerLife && (!sim.bonuses.banner || (sim.bonuses.banner.life === 1 && !sim.bonuses.banner.regen))) return;
  const inside = bannerInfluence(sim, s), old = s.bannerLife ?? 1;
  const next = inside ? sim.bonuses.banner?.life ?? 1 : 1;
  if (old !== next) { s.maxHp = s.maxHp / old * next; s.hp = s.hp / old * next; }
  if (next !== 1) s.bannerLife = next; else delete s.bannerLife;
  if (inside && sim.bonuses.banner?.regen) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * sim.bonuses.banner.regen * dt);
}

export class WarBanner {
  /** Each cell's walking cost to the banner. */
  readonly field = new Float64Array(CELL_COUNT);
  private due = -Infinity;

  /** `flag`: a rally flag, which lends its troops nothing. */
  constructor(readonly x: number, readonly y: number, readonly flag = false) {}

  /** How far round it rallied troops seek out enemies: the banner's
   * researched reach, or a rally flag's plain `RALLY_REACH`. */
  reach(sim: DefendSim) {
    return this.flag ? RALLY_REACH : bannerReach(sim);
  }

  /** Refreshes the walking field once a second of battle time. */
  refresh(sim: DefendSim) {
    if (sim.time < this.due) return;
    this.due = sim.time + REFRESH;
    const terrain: FieldTerrain = {
      solid: sim.ownSolid,
      impassable: (i) => sim.map.type[i] === CellType.WATER || sim.rocks[i] === 1,
      cost: (i) => (sim.ownSolid[i] ? SOLID_COST : 1),
    };
    fillFlowField(this.field, [cellAt(this.x, this.y)], terrain);
  }

  /** Whether `s` has reached the banner: troops stop on rings a cell or so
   * apart, so they gather round it rather than on one spot. */
  reached(s: Soldier) {
    return dist(s.x - this.x, s.y - this.y) <= 1 + (s.id % 4) * 0.6;
  }

  /** The next leg of the march toward the banner from where `s` stands,
   * stopping short of any standing building in the way. */
  route(sim: DefendSim, s: Soldier): number[] {
    const out: number[] = [];
    let at = cellAt(s.x, s.y);
    for (let k = 0; k < LEG; k++) {
      const next = this.downhill(sim.ownSolid, at);
      if (next < 0) break;
      out.push(next);
      at = next;
    }
    return out;
  }

  /** The open neighbour of cell `at` nearest the banner by the field, if
   * any is nearer than `at` itself; -1 where the way on is through a
   * standing building (or there is none). Diagonals may not cut a corner. */
  private downhill(solid: Uint8Array, at: number) {
    const x = at % CELLS_W, y = (at - x) / CELLS_W;
    let best = -1, bestV = this.field[at];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || !cellInBounds(x + dx, y + dy)) continue;
        const n = cellIndex(x + dx, y + dy);
        if (solid[n] || (dx && dy && (solid[cellIndex(x + dx, y)] || solid[cellIndex(x, y + dy)]))) continue;
        if (this.field[n] < bestV) {
          bestV = this.field[n];
          best = n;
        }
      }
    return best;
  }

  /** The enemy `s` should go for: the nearest within `sight` of it, or once
   * it has reached the banner's ground, the nearest within `RALLY_REACH` of
   * the banner. */
  foe(sim: DefendSim, s: Soldier, sight: number): Enemy | null {
    // Rally the realm: troops at a rally flag fight round it wherever it stands.
    const bounds = this.flag && sim.bonuses.rallyAnywhere ? null : deployment(sim,s);
    const eligible = (e: Enemy) => within(bounds,e) && (s.kind === "valkyrie" || !isMelee(s) || groundMeleeTarget(e));
    const close = sight > 0 ? sim.troopTarget(s,sight,eligible) : null;
    if (close) return close;
    const reach = this.reach(sim);
    if (!inSquare({...this,r:reach},s.x,s.y)) return null;
    const pool=sim.enemiesInSquare(this.x,this.y,reach).filter(eligible),mode=ordersOf(sim,sim.map.buildings[s.home]).targetMode;
    return mode?pool.sort(targetComparator(sim,mode,s,pool))[0]??null:nearest(pool,s,Infinity,true);
  }
}

/** One step of a troop answering the banner while nothing is within its own
 * reach: twice a second it picks the enemy to close on (see `foe`), routing
 * to it, or else the next leg toward the banner; between times it walks. */
export function answerBanner(sim: DefendSim, banner: WarBanner, s: Soldier, speed: number, dt: number, sight = 0) {
  let foe = sim.enemies.find((e) => !e.untargetable && (s.kind === "valkyrie" || !isMelee(s) || groundMeleeTarget(e)) && e.id === s.target && e.hp > 0) ?? null;
  if (s.thinkT <= 0) {
    s.thinkT = 0.5;
    foe = banner.foe(sim, s, sight);
    s.target = foe ? foe.id : -1;
    s.path = foe ? (findPath(sim.ownSolid, s, foe, { maxCost: banner.reach(sim) * 3, maxNodes: 600 }) ?? []) : banner.reached(s) ? [] : banner.route(sim, s);
  }
  sim.followPath(s, foe, speed * (!foe && !banner.flag && !banner.reached(s) ? sim.bonuses.banner?.march ?? 1 : 1), dt);
}

/** A double tap at (fx, fy) is on the rally flag when within its cloth and
 * pole, with a cell to spare round them for a finger. */
export function onFlag(flag: { x: number; y: number; flag: boolean } | null, fx: number, fy: number): boolean {
  return !!flag?.flag && fx >= flag.x - 1.5 && fx <= flag.x + 2.7 && fy >= flag.y - 2 && fy <= flag.y + 1.5;
}
