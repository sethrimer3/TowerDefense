import type { Building } from "./citygen.ts";
import { ART } from "./art-scale.ts";
import { hash01 } from "./grid.ts";
import { MINE_CART_PATH, MINE_CELLS, MINE_PATHS, mineCover, mineLevels, mineRoofs, mineStops, type MineLevels } from "./mine-yard.ts";

/** The mine folk: little workers, one art pixel each in a quarter art pixel
 * black ring, walking the Mine's yard from door to door (the shaft house,
 * barracks, warehouse, forge and smithy, wherever each stands at its level)
 * and out of the gate, along the yard's paths. Presentation only: each
 * one's place is a pure function of its mine, its levels, its number and
 * the wall clock, so nothing is stepped or saved and no random stream is
 * drawn. */
export const MINE_FOLK = {
  /** Walkers on each Mine tile. */
  count: 8,
  /** Walking speed, art pixels a second. */
  speed: 5,
  /** Seconds a trip takes, walking and then out of sight indoors. */
  trip: 14,
} as const;

/** The ore cart on the Mine's track (`MINE_TRACK`): now and then it rolls
 * from the shaft to the forge loaded, stands while it is emptied, and rolls
 * back. */
export const MINE_CART = {
  /** Art pixels a second. */
  speed: 4,
  /** Seconds it stands at each end. */
  wait: 9,
} as const;

const CART_LENGTH = MINE_CART_PATH.slice(1).reduce((n, q, i) => n + Math.abs(q.x - MINE_CART_PATH[i].x) + Math.abs(q.y - MINE_CART_PATH[i].y), 0);

/** Where mine `id`'s cart is at `seconds` (art pixels in from the lot's
 * corner, its middle), whether it carries ore, and whether it runs along
 * the lane (east–west) rather than down the middle. */
export function cartAt(id: number, seconds: number): { x: number; y: number; loaded: boolean; across: boolean } {
  const run = CART_LENGTH / MINE_CART.speed, period = 2 * (run + MINE_CART.wait);
  let t = (seconds + hash01(id, 4113) * period) % period;
  let d: number, loaded: boolean;
  if (t < MINE_CART.wait) { d = 0; loaded = true; }
  else if ((t -= MINE_CART.wait) < run) { d = t * MINE_CART.speed; loaded = true; }
  else if ((t -= run) < MINE_CART.wait) { d = CART_LENGTH; loaded = false; }
  else { d = CART_LENGTH - (t - MINE_CART.wait) * MINE_CART.speed; loaded = false; }
  const at = along(MINE_CART_PATH as { x: number; y: number }[], d);
  return { ...at, loaded, across: at.y > MINE_CART_PATH[1].y - 1 && d > MINE_CART_PATH[1].y - MINE_CART_PATH[0].y };
}

const ORE = ["#b06a34", "#a6a6b0", "#e9c46a", "#6a5a4a"] as const;

/** Tunics, one per walker. */
const TUNICS = ["#c98a3a", "#6f8f4e", "#5f7f9f", "#b5523b", "#d8c9a0", "#8a6a9c"] as const;

/** The lane a stop opens onto: the north row's, or the south row's (the
 * gate's too). */
const laneOf = (y: number) => (y < (MINE_PATHS.north.y1 + MINE_PATHS.south.y0) / 2 ? (MINE_PATHS.north.y0 + MINE_PATHS.north.y1 + 1) / 2 : (MINE_PATHS.south.y0 + MINE_PATHS.south.y1 + 1) / 2);
const MIDDLE = (MINE_PATHS.middle.x0 + MINE_PATHS.middle.x1 + 1) / 2;

/** A trip from `p` to `q`: out to its lane, along it to the middle path,
 * up or down that to the other's lane, along it and in. */
function route(p: { x: number; y: number }, q: { x: number; y: number }) {
  const a = laneOf(p.y), b = laneOf(q.y);
  return a === b ? [p, { x: p.x, y: a }, { x: q.x, y: a }, q] : [p, { x: p.x, y: a }, { x: MIDDLE, y: a }, { x: MIDDLE, y: b }, { x: q.x, y: b }, q];
}

function along(points: { x: number; y: number }[], d: number) {
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    const len = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    if (d <= len) {
      const t = len ? d / len : 0;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    }
    d -= len;
  }
  return points[points.length - 1];
}

/** Where walker `n` of mine `id`, its buildings at `levels`, stands at
 * `seconds` (art pixels in from the lot's corner), or null while indoors. */
export function minerAt(id: number, n: number, seconds: number, levels: MineLevels = mineLevels("")): { x: number; y: number } | null {
  const STOPS = mineStops(levels);
  const shifted = seconds + hash01(id, n, 4111) * MINE_FOLK.trip;
  const k = Math.floor(shifted / MINE_FOLK.trip), t = shifted - k * MINE_FOLK.trip;
  // Each trip starts where the last one ended (one that would end where it
  // began is a spell indoors).
  const stop = (j: number) => Math.floor(hash01(id, n, j, 4112) * STOPS.length);
  const from = stop(k - 1), to = stop(k);
  if (from === to) return null;
  const path = route(STOPS[from], STOPS[to]);
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
  // A moment indoors at the start, then the walk, then indoors at the end.
  const d = (t - 0.5) * MINE_FOLK.speed;
  if (d < 0 || d > length) return null;
  return along(path, d);
}

/** Draws every standing Mine's walkers; `px` is canvas pixels a cell,
 * `looks` gives each Mine's levels (`mineLook`). `standing` says whether a
 * building is up (fallen mines are empty). In Angle view (`slant`) a walker
 * behind a building, where its raised art covers the ground, isn't drawn.
 * Under Reduce Motion they hold still where they stood at time 0. */
export function drawMineFolk(c: CanvasRenderingContext2D, px: number, buildings: readonly Building[], standing: (b: Building) => boolean, now: number, reduced: boolean, looks?: Readonly<Record<number, string>>, slant = false) {
  const dot = px / ART, o = dot / 4, seconds = reduced ? 0 : now / 1000;
  let any = false;
  for (const b of buildings) {
    if (b.kind !== "mine" || !standing(b)) continue;
    if (!any) { c.save(); c.imageSmoothingEnabled = false; any = true; }
    const levels = mineLevels(b.structureUid !== undefined ? looks?.[b.structureUid] : undefined), cover = slant ? mineCover(levels) : null;
    const ox = b.rect.x * ART * dot, oy = b.rect.y * ART * dot, n0 = MINE_CELLS * ART;
    // The cart: three art pixels across the track, two along it, in a
    // quarter-pixel black ring; out of sight under a roof, or behind a
    // building in Angle view.
    const cart = cartAt(b.id, seconds), hide = cover ?? mineRoofs(levels);
    if (!hide[Math.floor(cart.y) * n0 + Math.floor(cart.x)]) {
      const w = cart.across ? 2 : 3, h = cart.across ? 3 : 2;
      const x0 = Math.round(ox + (cart.x - w / 2) * dot), y0 = Math.round(oy + (cart.y - h / 2) * dot);
      const x1 = Math.round(ox + (cart.x + w / 2) * dot), y1 = Math.round(oy + (cart.y + h / 2) * dot);
      c.fillStyle = "#000";
      c.fillRect(x0 - o, y0 - o, x1 - x0 + 2 * o, y1 - y0 + 2 * o);
      c.fillStyle = "#4a4a52";
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      c.fillStyle = "#2a2a30";
      c.fillRect(x0, y1 - Math.round(dot), x1 - x0, Math.round(dot));
      if (cart.loaded) {
        const k = Math.round(dot);
        for (let i = 0; i < (cart.across ? 2 : 3); i++) {
          c.fillStyle = ORE[(b.id + i) % ORE.length];
          c.fillRect(x0 + (cart.across ? 0 : i * k), y0 + (cart.across ? i * k : 0), k, k);
        }
      }
    }
    for (let n = 0; n < MINE_FOLK.count; n++) {
      const at = minerAt(b.id, n, seconds, levels);
      if (!at) continue;
      if (cover?.[Math.floor(at.y) * n0 + Math.floor(at.x)]) continue;
      const x = Math.round(ox + (at.x - 0.5) * dot), y = Math.round(oy + (at.y - 0.5) * dot);
      c.fillStyle = "#000";
      c.fillRect(x - o, y - o, dot + 2 * o, dot + 2 * o);
      c.fillStyle = TUNICS[n % TUNICS.length];
      c.fillRect(x, y, dot, dot);
    }
  }
  if (any) c.restore();
}
