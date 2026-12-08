/** A fallen building being rebuilt: generic wooden scaffolding over its
 * rubble, one design a footprint size shared by every kind, and a yellow
 * brick bar over it whose four bricks drop into place, like the loading
 * screen's wall, as the masons' work passes each quarter.
 *
 * Presentation only: what each rebuild remembers (when it started, the
 * bricks laid and when each began to fall) lives in a WeakMap per battle, on
 * the battle clock, so a paused battle holds still and the simulation never
 * changes. */
import { ART } from "./art-scale.ts";
import { angled } from "./angle-view.ts";
import { drawSprite, rgba, sprite } from "./damage-art.ts";
import { hash } from "./grid.ts";
import { BAR_H, BAR_W, barPixel } from "./healthbars.ts";
import { MORTAR } from "../ui/brick-wall.ts";
import type { Building } from "./citygen.ts";
import type { DefendSim } from "./sim.ts";
import type { Brush } from "./battle-art.ts";

/** How far a brick drops (bar pixels), how long it falls, and the least gap
 * between two bricks' falls. */
const DROP = 7, FALL = 0.22, STAGGER = 0.1;
/** After the last brick lands: seconds the full bar stays, then its fade. */
const HOLD = 0.6, FADE = 0.25;
/** How many art pixels the scaffolding stands above its lot in Angle view. */
export const SCAFFOLD_RISE = 8;
const BRICKS = 4, BRICK_W = 3, BRICK_H = 2, STEP = BRICK_W + 1;

/** Rebuild bricks: yellow, so they never read as health. */
export const REBUILD = { face: "#d8a42a", light: "#f6d55e", shade: "#8e6412", hole: "#5c4614" } as const;

/** Buildings that rebuild without scaffolding: walls are stones that rise
 * one by one, and the keep never falls to rubble. */
const NONE = new Set(["wall", "keep"]);

type Rebuild = {
  /** Bricks laid so far, and the battle time each began to fall. */
  laid: number; drops: Float64Array;
  /** Battle time the building stood again (∞: not yet). */
  done: number;
  seen: number;
};

class Tracker {
  readonly rebuilds = new Map<number, Rebuild>();
  frame = 0; time = -Infinity;
}
const trackers = new WeakMap<DefendSim, Tracker>();

/** Each building's share of a masons' work under way, for this frame. */
const work = new Map<number, number>();

function trackerFor(sim: DefendSim): Tracker {
  let t = trackers.get(sim);
  if (!t || sim.time < t.time - 0.5) { t = new Tracker(); trackers.set(sim, t); }
  return t;
}

/** How far rebuilding fallen `b` has got, 0–1: whole cells back plus the
 * work of masons at it now. */
export function rebuildProgress(sim: DefendSim, b: Building): number {
  const n = b.cells.length;
  if (!n) return 1;
  return Math.min(1, sim.built[b.id] / n + (work.get(b.id) ?? 0));
}

/** Notes this frame's rebuilds: starts one when a mason sets to work on a
 * fallen building, lays bricks as it passes each quarter, finishes it when
 * the building stands and forgets it once its bar has faded. Once a frame,
 * before `drawScaffolds` and `drawRebuildBars`. */
export function trackRebuilds(sim: DefendSim, reduceMotion = false) {
  const t = trackerFor(sim), now = sim.time;
  if (t.time === now && t.frame) return t;
  t.time = now; t.frame++;
  work.clear();
  for (const c of sim.civilians) {
    if (c.hp <= 0 || c.state !== "working" || c.jobKind === "sand" || c.job < 0) continue;
    const id = sim.map.owner[c.job];
    if (id >= 0) work.set(id, (work.get(id) ?? 0) + c.work);
  }
  for (const b of sim.map.buildings) {
    if (b.hidden || b.fence || NONE.has(b.kind)) continue;
    let r = t.rebuilds.get(b.id);
    if (sim.intact(b)) {
      if (!r) continue;
      if (r.done === Infinity) { r.done = now; lay(r, BRICKS, now, reduceMotion); }
      if (now >= finish(r) + HOLD + FADE) { t.rebuilds.delete(b.id); continue; }
    } else {
      if (r && r.done !== Infinity) { t.rebuilds.delete(b.id); r = undefined; }
      if (!r) {
        if (!sim.built[b.id] && !work.has(b.id)) continue;
        r = { laid: 0, drops: new Float64Array(BRICKS).fill(-Infinity), done: Infinity, seen: t.frame };
        t.rebuilds.set(b.id, r);
      }
      lay(r, Math.min(BRICKS - 1, Math.floor(rebuildProgress(sim, b) * BRICKS + 1e-9)), now, reduceMotion);
    }
    r.seen = t.frame;
  }
  if (t.frame % 120 === 0) for (const [id, r] of t.rebuilds) if (r.seen !== t.frame) t.rebuilds.delete(id);
  return t;
}

/** Lays bricks up to `target`, each falling a little after the one before. */
function lay(r: Rebuild, target: number, now: number, reduceMotion: boolean) {
  while (r.laid < target) {
    r.drops[r.laid] = reduceMotion ? -Infinity : r.laid ? Math.max(now, r.drops[r.laid - 1] + STAGGER) : now;
    r.laid++;
  }
}

/** When the last laid brick lands. */
const finish = (r: Rebuild) => (r.laid ? Math.max(r.drops[r.laid - 1], -1e9) : -1e9) + FALL;

/** Whether `id`'s rebuild bar shows now (its health bar waits until it has gone). */
export function rebuildShowing(sim: DefendSim, id: number): boolean {
  return trackers.get(sim)?.rebuilds.has(id) ?? false;
}

/** The scaffolding over every fallen building being rebuilt. */
export function drawScaffolds({ c, px }: Brush, sim: DefendSim) {
  const t = trackers.get(sim);
  if (!t?.rebuilds.size) return;
  const rise = angled() ? SCAFFOLD_RISE : 0, up = Math.round(rise * px / ART);
  for (const [id, r] of t.rebuilds) {
    if (r.done !== Infinity) continue;
    const b = sim.map.buildings[id], rect = b.rect;
    const x = Math.round(rect.x * px), y = Math.round(rect.y * px);
    const w = Math.round((rect.x + rect.w) * px) - x, h = Math.round((rect.y + rect.h) * px) - y;
    drawSprite(c, scaffoldSprite(rect.w, rect.h, rise), x, y - up, w, h + up);
  }
}

/** The scaffolding for a `w`×`h` lot, `rise` art pixels tall (0: seen from
 * above). No outline ring: its poles and planks are a pixel or two thick, and
 * a ring round each would bury the rubble under black. */
export const scaffoldSprite = (w: number, h: number, rise: number) => sprite(`scaffold2:${w}x${h}:${rise}`, w * ART, h * ART + rise, () => scaffoldPixels(w, h, rise), false);

/** Timber tones (light, face, shade, grain): fresh pine, weathered boards
 * gone silver-brown, and a reddish oak, mixed plank by plank. */
const WOODS = [
  [0xf0c987, 0xd49d55, 0x9a6531, 0xb47a3c],
  [0xd2b48a, 0xab8d63, 0x735c40, 0x8f7552],
  [0xe2a46a, 0xbd7a42, 0x83502a, 0x9e6234],
] as const;
/** Round poles: lit side, shaded side and bark; end grain ring and heart. */
const POLE_LIGHT = 0xa8743f, POLE_DARK = 0x4f3119, BARK = 0x5f3c20, END_RING = 0xe7c58d, END_HEART = 0xa7773f;
/** Rope lashings, nail heads, a brick stack and a mortar bucket. */
const ROPE = 0xeedba4, ROPE_DARK = 0xb39762, NAIL = 0x4a3d36;
const BRICK = 0xb24f33, BRICK_LIGHT = 0xd5704e, BRICK_DARK = 0x7a2f1d, BUCKET = 0x6c5a4a, BUCKET_RIM = 0x9d8b78, MORTAR_WET = 0xc9c1b2;
/** The deck's shadow on the rubble below. */
const SHADOW = 0x140b05, SHADOW_ALPHA = 110;

/** Where a run of `n` bays `size` art pixels long puts its poles (2 wide). */
function poles(size: number, n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k <= n; k++) out.push(Math.round(1 + (k * (size - 4)) / n));
  return out;
}

/** The scaffolding's art: round poles at each bay's corners lashed with
 * rope, two-tone ledgers between them, walkways of grained planks (fresh,
 * weathered and oak mixed, nailed at the ends) along the north and south
 * runs, a brace in every other bay between, and on larger lots a stack of
 * bricks and a mortar bucket waiting on a walkway; the whole deck casts a
 * soft shadow on the rubble. Seen at a slant (`rise` over 0), the deck
 * stands `rise` pixels up on its front poles, braced, with a ladder. */
export function scaffoldPixels(w: number, h: number, rise: number): Uint32Array {
  const W = w * ART, H = h * ART + rise, out = new Uint32Array(W * H);
  const put = (x: number, y: number, c: number, a = 255) => { if (x >= 0 && y >= 0 && x < W && y < H) out[y * W + x] = rgba(c, a); };
  const xs = poles(W, w), ys = poles(h * ART, h);
  const line = (x0: number, y0: number, x1: number, y1: number, c: number, dx = 0, dy = 0, shade = -1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / (n || 1)), y = Math.round(y0 + ((y1 - y0) * i) / (n || 1));
      if (shade >= 0) put(x + dx, y + dy, shade);
      put(x, y, c);
    }
  };
  const wood = (k: number) => WOODS[hash(w, h, k, 91) % WOODS.length];
  /** A plank from (x0, y) to (x1, y), `rows` tall, grained, knotted now and then. */
  const plank = (x0: number, x1: number, y: number, rows: number, k: number, edge = false) => {
    const [light, face, shade, grain] = wood(k);
    for (let x = x0; x <= x1; x++) for (let r = 0; r < rows; r++) {
      // Grain runs along the board in short streaks; sun catches its top.
      const n = hash(k, x >> 1, r, 7) % 6;
      const c = r === rows - 1 ? (edge ? shade : n < 2 ? shade : grain) : n === 0 ? grain : n === 1 && r === 0 ? light : face;
      put(x, y + r, c);
    }
    if (x1 - x0 >= 4 && rows >= 3 && hash(k, 13) % 3 === 0) put(x0 + 2 + (hash(k, 17) % (x1 - x0 - 3)), y + 1, shade);
    // Nailed down over the ledger at its west end, every other board.
    if (rows >= 2 && hash(k, 29) % 2) put(x0, y, NAIL);
  };
  const lash = (x: number, y: number) => { put(x, y, ROPE); put(x + 1, y, ROPE_DARK); };

  // The deck's shadow, a pixel down and right over the rubble.
  const shadowDeck = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0 + 1; y <= y1 + 1; y++) for (let x = x0 + 1; x <= x1 + 1; x++) put(x, y, SHADOW, SHADOW_ALPHA);
  };
  for (const y of ys) shadowDeck(xs[0], xs[xs.length - 1] + 1, y, y + 1);
  for (const x of xs) shadowDeck(x, x + 1, ys[0], ys[ys.length - 1] + 1);
  const walk = (j: number) => j === 0 || j === ys.length - 2;
  for (let j = 0; j + 1 < ys.length; j++) if (walk(j)) {
    const y0 = j === 0 ? ys[j] + 2 : ys[j + 1] - 4;
    shadowDeck(xs[0] + 2, xs[xs.length - 1] - 1, y0, y0 + 3);
  }

  // The front face, below the deck: poles down to the ground, a ledger
  // halfway, a brace across each bay and a ladder up the first.
  if (rise) {
    const top = h * ART - 2, bottom = H - 1, mid = top + Math.round((bottom - top) / 2);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i] + 2, b = xs[i + 1] - 1, [, face, shade] = wood(200 + i);
      if (i === 0 && b - a >= 2) {
        // A ladder: two rails, rungs every other row.
        for (let y = top + 1; y <= bottom; y++) { put(a, y, shade); put(a + 2, y, shade); if ((y - top) % 2 === 0) put(a + 1, y, face); }
        continue;
      }
      if (i % 2) line(a, top + 1, b, mid, face, 0, 1, shade); else line(a, mid, b, top + 1, face, 0, 1, shade);
      if (i % 2) line(a, mid, b, bottom, face, 0, 1, shade); else line(a, bottom, b, mid, face, 0, 1, shade);
    }
    plank(xs[0], xs[xs.length - 1] + 1, mid, 2, 300);
    for (const x of xs) {
      for (let y = top; y <= bottom; y++) { put(x, y, (y + x) % 4 === 0 ? BARK : POLE_LIGHT); put(x + 1, y, POLE_DARK); }
      lash(x, mid); lash(x, mid + 1);
    }
  }
  // The deck, seen from above: ledgers joining the poles, then the walkways and braces.
  for (let j = 0; j < ys.length; j++) plank(xs[0], xs[xs.length - 1] + 1, ys[j], 2, 400 + j);
  for (let i = 0; i < xs.length; i++) {
    const [light, , shade] = wood(500 + i);
    for (let y = ys[0]; y <= ys[ys.length - 1] + 1; y++) { put(xs[i], y, light); put(xs[i] + 1, y, shade); }
  }
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i] + 2, x1 = xs[i + 1] - 1, y0 = ys[j] + 2, y1 = ys[j + 1] - 1;
    if (walk(j)) {
      // A walkway of two boards along the north and south runs.
      const top = j === 0 ? y0 : y1 - 3;
      plank(x0 - 1, x1 + 1, top, 2, j * 97 + i * 2);
      plank(x0 - 1, x1 + 1, top + 2, 2, j * 97 + i * 2 + 1, true);
    } else if ((i + j) % 2 === 0) {
      const [, face, shade] = wood(600 + i + j * 31);
      line(x0, y0, x1, y1, face, 0, 1, shade);
    }
  }
  // On larger lots, bricks and a bucket of mortar wait on the south walkway.
  if (w >= 2 && h >= 2) {
    const by = ys[ys.length - 1] - 4, bx = xs[xs.length - 1] - 4;
    for (let r = 0; r < 2; r++) for (let x = 0; x < 3; x++) put(bx + x, by + r, r ? (x === 2 ? BRICK_DARK : BRICK) : BRICK_LIGHT);
    const ux = xs[0] + 3;
    put(ux, by, BUCKET_RIM); put(ux + 1, by, MORTAR_WET); put(ux + 2, by, BUCKET_RIM);
    put(ux, by + 1, BUCKET); put(ux + 1, by + 1, BUCKET); put(ux + 2, by + 1, BUCKET);
  }
  // Pole tops, end grain showing, lashed with rope where the ledgers meet.
  for (const y of ys) for (const x of xs) { put(x, y, END_RING); put(x + 1, y, END_HEART); put(x, y + 1, ROPE); put(x + 1, y + 1, ROPE_DARK); }
  return out;
}

/** The yellow brick bars over every rebuild under way or just finished. */
export function drawRebuildBars({ c, px }: Brush, sim: DefendSim, reduceMotion = false) {
  const t = trackers.get(sim);
  if (!t?.rebuilds.size) return;
  const now = sim.time, k = barPixel(px), alpha0 = c.globalAlpha, rise = angled() ? SCAFFOLD_RISE : 0;
  for (const [id, r] of t.rebuilds) {
    const b = sim.map.buildings[id], rect = b.rect;
    const fade = r.done === Infinity ? 1 : Math.max(0, Math.min(1, 1 - (now - finish(r) - HOLD) / FADE));
    if (fade <= 0) continue;
    const x = Math.round((rect.x + rect.w / 2) * px - (BAR_W * k) / 2);
    const y = Math.round(rect.y * px - (r.done === Infinity ? rise * px / ART : 0)) - (BAR_H + 1) * k;
    c.globalAlpha = alpha0 * fade;
    c.fillStyle = MORTAR; c.fillRect(x, y, BAR_W * k, BAR_H * k);
    for (let i = 0; i < BRICKS; i++) {
      const bx = x + (1 + i * STEP) * k, by = y + k;
      c.fillStyle = REBUILD.hole; c.fillRect(bx, by, BRICK_W * k, BRICK_H * k);
      if (i >= r.laid) continue;
      const f = reduceMotion ? 1 : Math.max(0, Math.min(1, (now - r.drops[i]) / FALL));
      if (now < r.drops[i]) continue;
      // Falling like the loading screen's bricks: slow from rest, quick to land.
      const dy = Math.round((1 - f * f) * DROP) * k;
      brick(c, bx, by - dy, k, f >= 1 && now - r.drops[i] < FALL + 0.08);
    }
  }
  c.globalAlpha = alpha0;
}

/** One yellow brick at (x, y), `k` canvas pixels a bar pixel; `fresh` a
 * bright flash as it lands. */
function brick(c: CanvasRenderingContext2D, x: number, y: number, k: number, fresh: boolean) {
  c.fillStyle = fresh ? REBUILD.light : REBUILD.face; c.fillRect(x, y, BRICK_W * k, BRICK_H * k);
  c.fillStyle = REBUILD.light; c.fillRect(x, y, (BRICK_W - 1) * k, k);
  c.fillStyle = REBUILD.shade; c.fillRect(x + (BRICK_W - 1) * k, y, k, BRICK_H * k);
}

/** The bricks laid on `id`'s rebuild bar, or −1 with none. For tests. */
export function rebuildBricks(sim: DefendSim, id: number): number {
  return trackers.get(sim)?.rebuilds.get(id)?.laid ?? -1;
}
