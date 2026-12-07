/** Blob Darklings (the `blobDarklings` setting, off by default): every
 * Darkling drawn as a creeping glob of dark slime, the Blight Essence's
 * look (`currency-icons.ts`), instead of a black square.
 *
 * Each blob crawls like a slug: its front reaches out along its heading
 * while it barely moves, then its rear snaps up behind it, it squashes
 * and wobbles back round. Its edge ripples with looping Perlin noise and
 * it shrinks as it is hurt, its area in proportion to the health it has
 * left. Touching blobs flow together in the shared black union and
 * contour (`mergePixelGaps`), so a horde reads as one mass of slime.
 *
 * Cheap to draw: shapes are row masks cached by radius, heading, squash
 * and ripple frame, so a frame costs one rectangle per art-pixel row of
 * each blob, all batched into a single black fill, plus a handful of
 * sheen pixels. Presentation only: the simulation, contact, packing and
 * replays are unchanged. The Blight Worms keep their joined squares.
 *
 * In the battle (`blobs.ts`) a blob's health is its mass: `blobRadius`
 * sizes it by mass, so merged blobs draw larger and blasted ones smaller,
 * and `drawBlobFlows` draws an absorbed blob flowing into its new body. */
import { ENEMIES } from "./catalog.ts";
import { ART } from "./art-scale.ts";
import { blightDrawnPixels } from "./blight-size.ts";
import { perlin } from "../ui/currency-icons.ts";
import { BLOB_SIM, kindForMass } from "./blobs.ts";
import type { DefendSim, Enemy } from "./sim.ts";
import { sideTable } from "./side-tables.ts";

let on = false;
/** Whether Darklings are drawn as blobs. */
export const blobDarklingsOn = () => on;
export function setBlobDarklings(value: boolean) { on = value; }

export const BLOB = {
  /** Art pixels covered by one crawl at catalog speed, per art pixel of body. */
  stride: 0.55,
  /** Seconds per crawl, clamped. */
  minPeriod: 0.3,
  maxPeriod: 0.8,
  /** Shares of the crawl: the front reaching out, then the rear pulling in;
   * the rest is the wobble settling. */
  reach: 0.45,
  pull: 0.15,
  /** Share of the crawl's distance covered while the front reaches. */
  reachTravel: 0.3,
  /** Squash levels, from squashed round (negative) to stretched long. */
  minLevel: -3,
  maxLevel: 4,
  /** Headings and ripple frames drawn. */
  headings: 8,
  ripples: 6,
  /** Ripple frames a second. */
  rippleRate: 5,
  /** The smallest share of its full area a hurt blob shrinks to. */
  minArea: 0.3,
  /** Cells moved in one crawl below which it only breathes in place. */
  still: 0.03,
} as const;

/** A blob's radius in art pixels. A battle blob (`blob` set) is sized by
 * its mass, a Mini's brood of 2 two art pixels across, a Darkling's 10
 * three, a Significant's 498 eight, so merged blobs grow; any other
 * Darkling by its drawn half-width, shrunk so its area follows the health
 * it has left. */
export function blobRadius(e: Pick<Enemy, "kind" | "hp" | "maxHp" | "blob">) {
  if (e.blob) return Math.max(1, Math.pow(Math.max(0, e.hp) / 2, 0.25));
  const full = blightDrawnPixels(e.kind)! / 2;
  const share = e.maxHp > 0 ? Math.max(BLOB.minArea, Math.min(1, e.hp / e.maxHp)) : 1;
  return full * Math.sqrt(share);
}

/** Seconds per crawl for this blob. */
export function crawlPeriod(e: Enemy) {
  const def = ENEMIES[e.kind];
  const stride = blightDrawnPixels(e.kind)! * BLOB.stride / ART;
  return Math.min(BLOB.maxPeriod, Math.max(BLOB.minPeriod, stride / Math.max(0.05, def.speed)));
}

export type Crawl = {
  /** Centre to draw at, in cells, on the art-pixel lattice. */
  x: number; y: number;
  /** Heading step, 0..`BLOB.headings`-1 (0 east, clockwise). */
  heading: number;
  /** Squash level, `BLOB.minLevel`..`BLOB.maxLevel`. */
  level: number;
};
type State = { tick: number; fromX: number; fromY: number; toX: number; toY: number; moved: boolean; angle: number; crawl: Crawl };
const states = sideTable<Enemy, State>("blobDarklings.states");

/** A fixed per-enemy offset in [0, 1), so a horde doesn't crawl in step. */
const phase = (id: number) => ((Math.imul((id | 0) + 0x2b1d, 0x9e3779b1) >>> 0) / 4294967296);
const snap = (v: number) => Math.round(v * ART) / ART;
const headingStep = (angle: number) => ((Math.round(angle / (Math.PI * 2 / BLOB.headings)) % BLOB.headings) + BLOB.headings) % BLOB.headings;

/** Where and how a blob is drawn at battle time `time`. Without a time
 * (a portrait) it rests round on its body. The returned object is reused
 * per enemy: read it before the next call. */
export function blobCrawl(e: Enemy, time: number | undefined): Crawl {
  if (time === undefined) return { x: snap(e.x), y: snap(e.y), heading: 0, level: 0 };
  const t = time / crawlPeriod(e) + phase(e.id), tick = Math.floor(t);
  let s = states.get(e);
  if (!s) {
    s = { tick, fromX: e.x, fromY: e.y, toX: e.x, toY: e.y, moved: false, angle: e.facing ? Math.atan2(e.facing.y, e.facing.x) : Math.PI / 2, crawl: { x: snap(e.x), y: snap(e.y), heading: 0, level: 0 } };
    states.set(e, s);
  }
  if (tick !== s.tick) {
    // Crawl from where it lies toward where its body is now. A rewind or
    // a long gap (a new run, dropped frames) just lands.
    const jump = tick < s.tick || tick - s.tick > 2;
    s.fromX = jump ? e.x : s.toX; s.fromY = jump ? e.y : s.toY;
    s.toX = e.x; s.toY = e.y; s.tick = tick;
    const dx = s.toX - s.fromX, dy = s.toY - s.fromY;
    s.moved = Math.hypot(dx, dy) > BLOB.still;
    if (s.moved) s.angle = Math.atan2(dy, dx);
  }
  const u = t - tick, c = s.crawl, R = BLOB.reach, P = BLOB.pull;
  let travel: number, stretch: number;
  if (u < R) {
    // The front reaches out; the body hardly moves.
    const k = u / R;
    travel = BLOB.reachTravel * k * k;
    stretch = k * (2 - k);
  } else if (u < R + P) {
    // The rear snaps up behind it, squashing it round.
    const k = (u - R) / P;
    travel = BLOB.reachTravel + (1 - BLOB.reachTravel) * k * (2 - k);
    stretch = 1 - 1.8 * k;
  } else {
    // A damped wobble back to rest.
    const k = (u - R - P) / (1 - R - P);
    travel = 1;
    stretch = -0.8 * Math.cos(k * Math.PI * 2.5) * (1 - k) * (1 - k);
  }
  if (!s.moved) { travel = 1; stretch = 0.25 * Math.sin(u * Math.PI * 2); }
  c.x = snap(s.fromX + (s.toX - s.fromX) * travel);
  c.y = snap(s.fromY + (s.toY - s.fromY) * travel);
  c.heading = headingStep(s.angle);
  c.level = Math.max(BLOB.minLevel, Math.min(BLOB.maxLevel, Math.round(stretch * BLOB.maxLevel)));
  return c;
}

/** A blob's shape on the art-pixel lattice, relative to its centre: `rows`
 * as y, x0, x1 runs (the body, one run a row), `sheen` and `glint` as x, y
 * pairs. */
export type BlobMask = { rows: Int8Array; sheen: Int8Array; glint: Int8Array };
const masks = new Map<number, BlobMask>();

/** The cached mask for a radius in half art pixels, heading, squash level
 * and ripple frame. */
export function blobMask(halves: number, heading: number, level: number, ripple: number): BlobMask {
  const key = ((halves * BLOB.headings + heading) * 16 + level - BLOB.minLevel) * BLOB.ripples + ripple;
  let mask = masks.get(key);
  if (!mask) masks.set(key, (mask = makeMask(halves / 2, heading, level, ripple)));
  return mask;
}

/** Rasterises a blob of radius `r` art pixels: an ellipse stretched along
 * its heading by `level` (its front bulging as it reaches), its edge
 * rippling with Perlin noise, lit along its upper left like Essence. */
export function makeMask(r: number, heading: number, level: number, ripple: number): BlobMask {
  const a = heading / BLOB.headings * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
  const st = level / BLOB.maxLevel;
  const along = r * (1 + 0.25 * st), across = r * (1 - 0.15 * st);
  const loop = ripple / BLOB.ripples * Math.PI * 2, ox = Math.cos(loop) * 0.6, oy = Math.sin(loop) * 0.6;
  const n = Math.ceil(r * 1.6) + 1;
  const rows: number[] = [], sheen: number[] = [], glint: number[] = [];
  const inside = (x: number, y: number) => {
    const px = x + 0.5, py = y + 0.5;
    const u = px * cos + py * sin, v = -px * sin + py * cos;
    // Bulge forward while reaching: the leading half is fuller.
    const bulge = u > 0 ? 1 + 0.12 * Math.max(0, st) : 1 - 0.08 * Math.max(0, st);
    const d = Math.hypot(u / (along * bulge), v / across);
    const angle = Math.atan2(py, px);
    const edge = 1 + 0.14 * perlin(Math.cos(angle) * 1.3 + ox + 4.7, Math.sin(angle) * 1.3 + oy + 9.2, 0);
    return d <= edge;
  };
  for (let y = -n; y < n; y++) {
    let x0 = n, x1 = -n;
    for (let x = -n; x < n; x++) if (inside(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); }
    if (x0 >= x1) continue;
    rows.push(y, x0, x1);
    if (r < 1.25) continue;
    // Sheen along the upper-left rim, a glint at its brightest.
    for (let x = x0; x < x1; x++) {
      if (inside(x - 1, y) && inside(x, y - 1)) continue;
      const lit = (-(x + 0.5) - (y + 0.5)) / (Math.SQRT2 * r);
      if (lit > 0.75 && r >= 2) glint.push(x, y);
      else if (lit > 0.35) sheen.push(x, y);
    }
  }
  if (!rows.length) rows.push(-1, -1, 1, 0, -1, 1);
  return { rows: Int8Array.from(rows), sheen: Int8Array.from(sheen), glint: Int8Array.from(glint) };
}

/** Stand-in blobs for absorbed blobs still flowing into the blob that took
 * them in: sliding over and draining away as it swells. Drawn in the same
 * batch, so they join it in one outline. */
export function blobFlows(sim: Pick<DefendSim, "blobFlows" | "livingEnemy">): Enemy[] {
  const out: Enemy[] = [];
  for (const f of sim.blobFlows) {
    const into = sim.livingEnemy(f.into);
    if (!into) continue;
    const k = Math.min(1, f.t / BLOB_SIM.flow), ease = k * k * (3 - 2 * k);
    const mass = f.mass * (1 - ease) + 0.5;
    out.push({ id: -1 - out.length, kind: kindForMass(mass), x: f.x + (into.x - f.x) * ease, y: f.y + (into.y - f.y) * ease, hp: mass, maxHp: mass, blob: { t: 0 }, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 0, marked: false, flash: 0 });
  }
  return out;
}

const SHEEN = "#2c2238", GLINT = "#7a6a8c";
const sheenQueue: number[] = [], glintQueue: number[] = [];

/** Queues `e`'s blob as row rectangles on the open path of `c` (one fill
 * for the whole horde), and its sheen for `drawBlobSheen`. `bodyPixels`
 * tells the contour how wide the whole blob is, so each row is rimmed as
 * the blob rather than as a one-pixel strip. */
export function queueBlob(c: CanvasRenderingContext2D, px: number, e: Enemy, time: number | undefined, still: boolean, bodyPixels?: (n: number) => void) {
  const crawl = blobCrawl(e, still ? undefined : time);
  const r = blobRadius(e), halves = Math.max(2, Math.round(r * 2));
  const ripple = still || time === undefined ? 0 : Math.floor(time * BLOB.rippleRate + e.id * 0.37) % BLOB.ripples;
  const mask = blobMask(halves, crawl.heading, crawl.level, ripple);
  const cell = px / ART, cx = crawl.x * px, cy = crawl.y * px;
  bodyPixels?.(halves);
  const rows = mask.rows;
  for (let i = 0; i < rows.length; i += 3) c.rect(cx + rows[i + 1] * cell, cy + rows[i] * cell, (rows[i + 2] - rows[i + 1]) * cell, cell);
  for (let i = 0; i < mask.sheen.length; i += 2) sheenQueue.push(cx + mask.sheen[i] * cell, cy + mask.sheen[i + 1] * cell);
  for (let i = 0; i < mask.glint.length; i += 2) glintQueue.push(cx + mask.glint[i] * cell, cy + mask.glint[i + 1] * cell);
}

/** Fills the queued sheen and glints over the blobs, then clears them. */
export function drawBlobSheen(c: CanvasRenderingContext2D, px: number) {
  const cell = px / ART;
  for (const [queue, color] of [[sheenQueue, SHEEN], [glintQueue, GLINT]] as const) {
    if (!queue.length) continue;
    c.fillStyle = color; c.beginPath();
    for (let i = 0; i < queue.length; i += 2) c.rect(queue[i], queue[i + 1], cell, cell);
    c.fill();
    queue.length = 0;
  }
}
