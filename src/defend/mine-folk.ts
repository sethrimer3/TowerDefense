import type { Building } from "./citygen.ts";
import { ART } from "./art-scale.ts";
import { hash01 } from "./grid.ts";
import { MINE_CELLS, MINE_PATHS, mineCover, mineLevels, mineStops, type MineLevels } from "./mine-yard.ts";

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
