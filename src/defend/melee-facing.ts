/** Presentation-only facing. Movement uses observed world positions, not
 * the chase target, so paths around corners face the way the unit walks. */
import { HALBERD, pathRank } from "../knowledge-paths.ts";
import { buildingPaths } from "../specializations.ts";
import { ASSASSIN_UNIT, BRAWLER, HERO, SOLDIER, enemySize, stabLength } from "./catalog.ts";
import { CELLS_W } from "./grid.ts";
import { NECRO } from "./necromancy.ts";
import { REINFORCE } from "./reinforcements.ts";
import { isSpear, spearReach, type Spear } from "./spears.ts";
import type { DefendSim, Enemy, Soldier } from "./sim.ts";
import { sideTable } from "./side-tables.ts";

type EnemyIndex = {
  time: number;
  arr: readonly Enemy[];
  len: number;
  first: Enemy | undefined;
  last: Enemy | undefined;
  map: Map<number, Enemy>;
};
const enemyIndices = new WeakMap<DefendSim, EnemyIndex>();

/** O(1) enemy lookup by id for rendering helpers, rebuilt once per tick or
 * enemy-list change instead of scanning `sim.enemies` per soldier. */
export function enemyById(sim: DefendSim, id: number): Enemy | undefined {
  if (id < 0) return undefined;
  const enemies = sim.enemies, len = enemies.length;
  if (!len) return undefined;
  let idx = enemyIndices.get(sim);
  const first = enemies[0], last = enemies[len - 1];
  if (!idx || idx.time !== sim.time || idx.arr !== enemies || idx.len !== len || idx.first !== first || idx.last !== last) {
    const map = idx ? idx.map : new Map<number, Enemy>();
    map.clear();
    // Preserve Array.prototype.find() semantics if duplicate ids ever exist (first wins).
    for (let i = 0; i < len; i++) {
      const e = enemies[i];
      if (!map.has(e.id)) map.set(e.id, e);
    }
    if (idx) {
      idx.time = sim.time; idx.arr = enemies; idx.len = len; idx.first = first; idx.last = last;
    } else {
      idx = { time: sim.time, arr: enemies, len, first, last, map };
      enemyIndices.set(sim, idx);
    }
  }
  const hit = idx.map.get(id);
  return hit && hit.id === id ? hit : undefined;
}

export type Facing = "south" | "west" | "north" | "east";
export const FACINGS: readonly Facing[] = ["south", "west", "north", "east"];
type Heading = { x: number; y: number; time: number; angle: number; direction: Facing; moving: boolean };
const headings = sideTable<Soldier, Heading>("meleeFacing.headings");
const TAU = Math.PI * 2;
const angles: Record<Facing, number> = { east: 0, south: Math.PI/2, west: Math.PI, north: -Math.PI/2 };
const distance = (a: number, b: number) => Math.abs(((a-b+Math.PI) % TAU + TAU) % TAU - Math.PI);

/** Eight degrees of hysteresis keep near-diagonal paths from chattering. */
export function facingOf(angle: number, previous?: Facing): Facing {
  if (previous && distance(angle, angles[previous]) < Math.PI/4 + 0.14) return previous;
  return FACINGS[((Math.round((angle-Math.PI/2)/(Math.PI/2)) % 4) + 4) % 4];
}

export function isMelee(u: Soldier) {
  if (u.risen) return u.risen.range === 0;
  if (u.called) return u.called.range === 0;
  return u.kind === "hero" || u.kind === "valkyrie" || u.kind === "sword" || u.kind === "brawler" || u.kind === "assassin" || isSpear(u.kind);
}

/** Explicit attack aim wins; otherwise walking wins and idle retains it.
 * A path heading only seeds the first paint, never turns a stopped unit. */
export function updateFacing(u: Soldier, time: number, attackAngle?: number) {
  let h = headings.get(u);
  if (!h || time < h.time) {
    let angle = Math.PI/2;
    const cell = u.path[0];
    if (cell !== undefined) {
      const dx = cell % CELLS_W + 0.5 - u.x, dy = Math.floor(cell / CELLS_W) + 0.5 - u.y;
      if (dx*dx + dy*dy > 1e-6) angle = Math.atan2(dy, dx);
    }
    h = { x: u.x, y: u.y, time, angle, direction: facingOf(angle), moving: false };
    headings.set(u, h);
  }
  const dx = u.x-h.x, dy = u.y-h.y, moved = dx*dx+dy*dy > 1e-8;
  if (moved) h.angle = Math.atan2(dy, dx);
  if (attackAngle !== undefined && Number.isFinite(attackAngle)) h.angle = attackAngle;
  if (time !== h.time || moved) h.moving = moved;
  h.x = u.x; h.y = u.y; h.time = time; h.direction = facingOf(h.angle, h.direction);
  return h;
}

function reach(sim: DefendSim, u: Soldier) {
  if (u.risen) return NECRO.reach;
  if (u.called) return REINFORCE.reach;
  if (u.kind === "hero") return HERO.reach;
  if (u.kind === "valkyrie") return stabLength(sim.levels.valkyrieReach ?? 0);
  if (u.kind === "assassin") return ASSASSIN_UNIT.reach;
  if (u.kind === "brawler") return BRAWLER.reach;
  if (isSpear(u.kind)) return spearReach(sim, u as Soldier & { kind: Spear });
  const home = sim.map.buildings[u.home], halberd = pathRank(buildingPaths(sim, home), "halberdYard", "halberdiers");
  return SOLDIER.reach + (halberd ? HALBERD.reach : home?.kind === "halberdYard" ? HALBERD.drill : 0);
}

export function meleeFacing(sim: DefendSim, u: Soldier, attackAngle?: number) {
  const old = headings.get(u);
  // More than one painter may ask in the same tick (body and sword).
  const moved = old && ((u.x-old.x)**2+(u.y-old.y)**2 > 1e-8 || (old.time === sim.time && old.moving));
  if (attackAngle === undefined && !moved) {
    const hit = enemyById(sim, u.target);
    const e = hit && hit.hp > 0 ? hit : undefined;
    if (e && (e.x-u.x)**2+(e.y-u.y)**2 <= (reach(sim,u)+enemySize(e)/2)**2)
      attackAngle = Math.atan2(e.y-u.y, e.x-u.x);
    else if(u.target < -1){
      const b=sim.map.buildings[-u.target-2];
      if(b?.kind==="chronoTower")attackAngle=Math.atan2(b.rect.y+b.rect.h/2-u.y,b.rect.x+b.rect.w/2-u.x);
    }
  }
  return updateFacing(u, sim.time, attackAngle);
}
