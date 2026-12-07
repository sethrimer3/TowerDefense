/** The archers in an archer tower's crow's nest: a 2 × 2 art pixel body
 * each, like the town guards, in a half art pixel navy ring (player units'
 * contour),
 * pacing the nest's plank floor. In a battle, when the tower looses an
 * arrow the archer whose turn it is steps to the rail facing its mark,
 * raises a bow, and the arrow is drawn leaving from there. Presentation
 * only: pacing is a pure function of the tower's id, the archer and the
 * wall clock, and the shots are read off the simulation's arrows, so
 * nothing is stepped or saved and no random stream is drawn. */
import { ART } from "./art-scale.ts";
import { ARCHER_TOWERS, isArcherTower } from "./catalog.ts";
import type { Building } from "./citygen.ts";
import { hash01 } from "./grid.ts";
import { NEST } from "./angle-recipes.ts";
import type { Arrow, DefendSim } from "./sim.ts";

export const NEST_ARCHERS = {
  /** Walking speed, art pixels a second. */
  speed: 3,
  /** Seconds from one spot to the next, walking then standing. */
  stroll: 3.5,
  /** Seconds an archer stays at the rail after its last arrow. */
  hold: 1.6,
  /** Seconds to step to the rail, and back to pacing. */
  step: 0.2,
  back: 0.45,
} as const;

/** The floor the archers walk, in art pixels in from the tower's box: top
 * down (`paintArcherTower`'s plank floor) and in Angle view (the nest's
 * deck, `NEST`), with how far up the deck is drawn (art pixels). */
const FLAT = { x0: 4, y0: 4, x1: 10, y1: 10, up: 0 };
const ANGLED = { ...NEST.floor, up: NEST.z + 2 };
type Floor = typeof FLAT;

/** Each nest's archers' tunics, by kind. */
const TUNIC: Record<string, string> = { archerTower: "#86b84e", brazierTower: "#f07a3e", hawkTower: "#c4dc6a", wispTower: "#8cc8ea" };
const RING = "#152539", BOW = "#8a5a2a", TIP = "#e8e0d0";

/** How many archers a nest holds. */
export const archersIn = (_kind: string) => 2;

type Point = { x: number; y: number };

/** Where archer `n` of tower `id` stands at `seconds` while pacing, in art
 * pixels in from the tower's box (a pixel's centre). Each stroll walks
 * across then along to a spot hashed from its number, then stands; the
 * first archer keeps to the north side, the second to the south. */
export function pacingAt(id: number, n: number, seconds: number, f: Floor = FLAT): Point {
  const shifted = seconds + hash01(id, n, 6101) * NEST_ARCHERS.stroll;
  const k = Math.floor(shifted / NEST_ARCHERS.stroll), t = shifted - k * NEST_ARCHERS.stroll;
  // The two keep to the floor's north and south sides, so they never stand
  // in each other.
  const span = Math.max(1, Math.floor((f.y1 - f.y0 - 1) / 2));
  const spot = (j: number) => ({
    x: f.x0 + Math.floor(hash01(id, n, j, 6102) * (f.x1 - f.x0 + 1)) + 0.5,
    y: (n % 2 ? f.y1 - span + 1 : f.y0) + Math.floor(hash01(id, n, j, 6103) * span) + 0.5,
  });
  const a = spot(k - 1), b = spot(k);
  let d = t * NEST_ARCHERS.speed;
  const across = Math.abs(b.x - a.x);
  if (d <= across) return { x: a.x + Math.sign(b.x - a.x) * d, y: a.y };
  d -= across;
  return { x: b.x, y: a.y + Math.sign(b.y - a.y) * Math.min(d, Math.abs(b.y - a.y)) };
}

/** The spot on the rail facing (`dx`, `dy`): from the floor's middle out to
 * its edge along that heading. */
export function railSpot(dx: number, dy: number, f: Floor = FLAT): Point {
  const cx = (f.x0 + f.x1 + 1) / 2, cy = (f.y0 + f.y1 + 1) / 2;
  const hx = (f.x1 - f.x0) / 2, hy = (f.y1 - f.y0) / 2, m = Math.max(Math.abs(dx) / hx, Math.abs(dy) / hy) || 1;
  return { x: Math.floor(cx + dx / m) + 0.5, y: Math.floor(cy + dy / m) + 0.5 };
}

/** An archer's latest shots: when it first stepped up, its last arrow, and
 * where that flew. */
type Aim = { first: number; last: number; dx: number; dy: number };
type Nest = { aims: (Aim | null)[]; turn: number };
let nests = new Map<number, Nest>();
let seen = new WeakSet<Arrow>();
let lastSim: DefendSim | null = null;

/** Whether `a` is an ordinary arrow loosed by an archer tower `b`. */
const towerArrow = (a: Arrow) => !a.shot && !a.sky && !a.bowJavelin && !a.release && !a.chronoReleased && a.origin?.building !== undefined;

/** Reads the arrows loosed since the last frame and gives each to an
 * archer of its tower, in turn. */
function noteShots(sim: DefendSim, byId: Map<number, Building>, now: number) {
  if (sim !== lastSim) { lastSim = sim; nests = new Map(); seen = new WeakSet(); }
  const fresh = new Map<number, number>();
  for (const a of sim.arrows) {
    if (seen.has(a) || !towerArrow(a)) continue;
    seen.add(a);
    const b = byId.get(a.origin!.building!);
    if (!b) continue;
    let nest = nests.get(b.id);
    if (!nest) nests.set(b.id, (nest = { aims: [], turn: Math.floor(hash01(b.id, 6104) * 3) }));
    const count = archersIn(b.kind), k = fresh.get(b.id) ?? 0;
    fresh.set(b.id, k + 1);
    // A volley's arrows go to the next archers along; a lone arrow to
    // whoever already stands at the rail, else the next in turn.
    let n = (nest.turn + k) % count;
    if (k === 0) {
      const up = nest.aims.findIndex((m) => m && now - m.last < NEST_ARCHERS.hold * 1000);
      if (up >= 0) n = up;
      else nest.turn = n = (nest.turn + 1) % count;
    }
    const old = nest.aims[n];
    const live = old && now - old.last < NEST_ARCHERS.hold * 1000;
    nest.aims[n] = { first: live ? old.first : now, last: now, dx: a.tx - a.origin!.x, dy: a.ty - a.origin!.y };
  }
}

/** How far archer `aim` has stepped from pacing to the rail, 0 to 1. */
function stepped(aim: Aim | null | undefined, now: number) {
  if (!aim) return 0;
  const into = Math.min(1, (now - aim.first) / (NEST_ARCHERS.step * 1000));
  const out = 1 - Math.min(1, Math.max(0, (now - aim.last - NEST_ARCHERS.hold * 1000) / (NEST_ARCHERS.back * 1000)));
  return Math.max(0, Math.min(into, out));
}

/** One nest's archers on `c`: the tower's box starts at (`ox`, `oy`), `dot`
 * canvas pixels an art pixel. */
export function drawNest(c: CanvasRenderingContext2D, ox: number, oy: number, dot: number, kind: string, id: number, seconds: number, angle = false, nest?: Nest, now = 0) {
  const f = body(angle ? ANGLED : FLAT), o = dot / 2, s = 2 * dot;
  for (let n = 0; n < archersIn(kind); n++) {
    let at = pacingAt(id, n, seconds, f);
    const aim = nest?.aims[n], w = stepped(aim, now);
    if (aim && w > 0) {
      const r = railSpot(aim.dx, aim.dy, f);
      at = { x: at.x + (r.x - at.x) * w, y: at.y + (r.y - at.y) * w };
    }
    // `at` is the body's top-left pixel.
    const x = Math.round(ox + (at.x - 0.5) * dot), y = Math.round(oy + (at.y - 0.5 - f.up) * dot);
    let bow: { x: number; y: number; w: number; h: number } | null = null, tip: { x: number; y: number } | null = null;
    if (aim && w >= 0.5) {
      // The bow held out toward the mark along the body's side, half an art
      // pixel thick and two long; between shots the next arrow's head nocked
      // past it.
      const side = Math.abs(aim.dx) >= Math.abs(aim.dy), sx = Math.sign(aim.dx) || 1, sy = Math.sign(aim.dy) || 1;
      bow = side ? { x: sx > 0 ? x + s : x - o, y, w: o, h: s } : { x, y: sy > 0 ? y + s : y - o, w: s, h: o };
      if (now - aim.last > 250) tip = side ? { x: sx > 0 ? bow.x + o : bow.x - o, y: y + dot - o / 2 } : { x: x + dot - o / 2, y: sy > 0 ? bow.y + o : bow.y - o };
    }
    // One navy ring round body, bow and arrowhead, under the fills.
    c.fillStyle = RING;
    c.fillRect(x - o, y - o, s + 2 * o, s + 2 * o);
    if (bow) c.fillRect(bow.x - o, bow.y - o, bow.w + 2 * o, bow.h + 2 * o);
    if (tip) c.fillRect(tip.x - o, tip.y - o, o + 2 * o, o + 2 * o);
    c.fillStyle = TUNIC[kind] ?? TUNIC.archerTower;
    c.fillRect(x, y, s, s);
    c.fillStyle = "rgba(255,255,255,0.22)";
    c.fillRect(x, y, dot, dot);
    if (bow) { c.fillStyle = BOW; c.fillRect(bow.x, bow.y, bow.w, bow.h); }
    if (tip) { c.fillStyle = TIP; c.fillRect(tip.x, tip.y, o, o); }
  }
}

/** The spots a 2 × 2 archer's top-left pixel may take on floor `f`. */
const body = (f: Floor): Floor => ({ ...f, x1: f.x1 - 1, y1: f.y1 - 1 });

let byIdOf: { sim: DefendSim | null; version: number; map: Map<number, Building> } = { sim: null, version: -1, map: new Map() };
function towersById(sim: DefendSim) {
  if (byIdOf.sim !== sim || byIdOf.version !== sim.mapVersion) {
    const map = new Map<number, Building>();
    for (const b of sim.map.buildings) if (isArcherTower(b.kind)) map.set(b.id, b);
    byIdOf = { sim, version: sim.mapVersion, map };
  }
  return byIdOf.map;
}

/** Draws every standing archer tower's archers; `px` is canvas pixels a
 * cell, `lift(b)` how many canvas pixels Angle view raises it. Under Reduce
 * Motion they hold still where they stood at time 0, and step up to shoot
 * without walking. */
export function drawNestArchers(
  c: CanvasRenderingContext2D, px: number, buildings: readonly Building[], standing: (b: Building) => boolean,
  sim: DefendSim | null, now: number, reduced: boolean, angle: boolean,
) {
  const dot = px / ART, seconds = reduced ? 0 : now / 1000;
  if (sim) noteShots(sim, towersById(sim), now);
  let any = false;
  for (const b of buildings) {
    if (!(ARCHER_TOWERS as readonly string[]).includes(b.kind) || !standing(b)) continue;
    if (!any) { c.save(); c.imageSmoothingEnabled = false; any = true; }
    drawNest(c, b.rect.x * px, b.rect.y * px, dot, b.kind, b.id, seconds, angle, sim ? nests.get(b.id) : undefined, now);
  }
  if (any) c.restore();
}

/** Where an archer tower's arrow `a` is drawn leaving from (cells): the
 * rail spot facing its mark, up on the deck in Angle view; null for any
 * other shot. `drawArrows` eases each arrow from there onto its flight. */
export function nestLaunch(sim: DefendSim, a: Arrow, angle: boolean): Point | null {
  if (!towerArrow(a)) return null;
  const b = towersById(sim).get(a.origin!.building!);
  if (!b) return null;
  const f = body(angle ? ANGLED : FLAT), r = railSpot(a.tx - a.origin!.x, a.ty - a.origin!.y, f);
  // From the archer's middle, a pixel in from its top-left one.
  return { x: b.rect.x + (r.x + 0.5) / ART, y: b.rect.y + (r.y + 0.5 - f.up) / ART };
}
