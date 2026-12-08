/** Blight Cores and evaporating blobs, drawn as pixel art on the board's
 * art-pixel lattice (`ART` art pixels a cell). Presentation only.
 *
 * - **Cores.** A burning eye in the middle of its blob (`EYE`): an almond of
 *   orange art pixels lit from the upper right, its lower left dithered
 *   into shade, with a black pupil that turns to watch the blobs it reels
 *   in (else the nearest blob), now and then glances off on its own and
 *   blinks.
 * - **Threads.** One art pixel wide, from each core to every blob it is
 *   reeling in (`Enemy.blob.tether`): a stepped line of flickering orange
 *   pixels, a few dark at any moment, so it crackles.
 * - **Evaporation.** A blob worn too small (`Effect.evaporate`) breaks into
 *   black and dusky motes that lift and blow away downwind (`windAt`),
 *   shrinking as they go. A core that guttered out (`Effect.embers`) goes
 *   up the same way in fiery embers that rise higher. */
import { ART } from "./art-scale.ts";
import { blobRadius } from "./blobs.ts";
import { windAt } from "./atmosphere.ts";
import type { DefendSim, Effect, Enemy } from "./sim.ts";

const hash = (a: number, b: number) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The eye's iris, lit to shaded, after Seth's sketch. */
const IRIS = ["#ffb21e", "#ff8f1f", "#f2661a"];
const EMBERS = ["#ffd35a", "#ffa62b", "#f2701a", "#c4400c"];

/** The eye, in art pixels: an almond `EYE.w` wide and `EYE.h` tall, the
 * pupil `EYE.pupil` across. Blobs under `BLOB_SIM.core.hold` can't hold
 * one this size. */
export const EYE = { w: 9, h: 6, pupil: 1.5 } as const;

/** Where each eye is looking (radians), turning toward its target, and
 * when it last chose one. */
const looks = new WeakMap<Enemy, { angle: number; time: number }>();

/** One core's eye: it watches the blob it is reeling in nearest, else
 * the nearest blob in reach, and now and then glances off somewhere of its
 * own, or blinks. */
function drawEye(dot: (i: number, j: number, color: string) => void, core: Enemy, sim: Pick<DefendSim, "enemies" | "livingEnemy">, seconds: number, at: (x: number, y: number) => number[]) {
  const look = looks.get(core) ?? { angle: hash(core.id, 1) * Math.PI * 2, time: seconds };
  looks.set(core, look);
  const beat = Math.floor((seconds + hash(core.id, 2) * 3) / 2.2);
  let target: number | null = null;
  if (hash(core.id, beat) < 0.3) target = hash(beat, core.id) * Math.PI * 2; // a glance of its own
  else {
    let best = Infinity;
    for (const e of sim.enemies) {
      if (e === core || e.hp <= 0 || !e.blob) continue;
      const d = (e.x - core.x) ** 2 + (e.y - core.y) ** 2 - (e.blob.tether === core.id ? 100 : 0);
      if (d < best && d < 16) { best = d; target = Math.atan2(e.y - core.y, e.x - core.x); }
    }
  }
  if (target !== null) {
    let turn = target - look.angle;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    look.angle += turn * Math.min(1, Math.max(0, seconds - look.time) * 7);
  }
  look.time = seconds;
  const blink = (seconds + hash(core.id, 3) * 5) % 5 < 0.14;
  const [cx, cy] = at(core.x, core.y), hw = EYE.w / 2, hh = EYE.h / 2;
  // Where the pupil sits: toward its gaze, inside the almond.
  const px = Math.cos(look.angle) * (hw - EYE.pupil - 1.6), py = Math.sin(look.angle) * Math.max(0, hh - EYE.pupil - 0.9);
  const flick = Math.floor(seconds * 6);
  for (let j = -Math.ceil(hh); j <= Math.ceil(hh); j++) for (let i = -Math.ceil(hw); i <= Math.ceil(hw); i++) {
    const x = (i + 0.5) / hw, y = (j + 0.5) / hh;
    // An almond: the lids are arcs meeting in points at either corner.
    const lid = (1 - x * x) * (blink ? 0.18 : 1);
    if (Math.abs(x) > 1 || Math.abs(y) > lid) continue;
    if (Math.hypot(i + 0.5 - px, j + 0.5 - py) <= EYE.pupil && !blink) { dot(cx + i, cy + j, "#000000"); continue; }
    // Lit from the upper right; the lower left falls into shade, dithered
    // between, the dither crawling a little like heat.
    const shade = (-x + y / Math.max(0.2, lid)) * 0.5;
    const edge = Math.abs(y) > lid - 0.35 / hh || Math.abs(x) > 0.82;
    let tone = shade > 0.45 || edge && shade > 0.1 ? 2 : shade > 0.05 ? 1 : 0;
    if (tone === 1 && (i + j + flick) % 2) tone = shade > 0.25 ? 2 : 0;
    dot(cx + i, cy + j, IRIS[tone]);
  }
}
const THREAD = ["#ffd35a", "#ffa62b", "#f2701a"];

/** Board transform: cell `x, y` → screen pixels. */
type Lattice = { a: number; e: number; f: number; px: number };

/** Every core and its threads onto `c` (any transform; drawn in screen
 * pixels on the art lattice), at `seconds` for the flicker. */
export function drawCores(c: CanvasRenderingContext2D, m: Lattice, sim: Pick<DefendSim, "enemies" | "livingEnemy" | "effects">, seconds: number) {
  // Guttering cores' embers rise over the liquid that is left.
  for (const fx of sim.effects) if (fx.embers) drawEvaporate(c, m.px, fx, fx.t / 0.6);
  const cores: Enemy[] = [];
  for (const e of sim.enemies) if (e.hp > 0 && e.blob?.core) cores.push(e);
  if (!cores.length) return;
  const s = Math.max(1, m.a * m.px / ART);
  // Art pixel `i, j` (cells × ART) starts at screen `ox + i·s`.
  const ox = m.e, oy = m.f, frame = Math.floor(seconds * 12);
  const at = (x: number, y: number) => [Math.floor(x * ART), Math.floor(y * ART)];
  const dot = (i: number, j: number, color: string) => { c.fillStyle = color; c.fillRect(Math.round(ox + i * s), Math.round(oy + j * s), Math.ceil(s), Math.ceil(s)); };
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  // Threads first, so the cores sit over their ends.
  for (const e of sim.enemies) {
    if (e.hp <= 0 || e.blob?.tether === undefined) continue;
    const core = sim.livingEnemy(e.blob.tether);
    if (!core) continue;
    // From the core's edge to the blob's.
    const ddx = e.x - core.x, ddy = e.y - core.y, dd = Math.hypot(ddx, ddy) || 1, ux = ddx / dd, uy = ddy / dd;
    const from = blobRadius(core.hp) * 0.5, to = Math.max(from, dd - blobRadius(e.hp) * 0.8);
    let [x0, y0] = at(core.x + ux * from, core.y + uy * from);
    const [x1, y1] = at(core.x + ux * to, core.y + uy * to);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0;
    for (let guard = 0; guard < 400; guard++, n++) {
      const h = hash(n * 31 + e.id, frame);
      if (h > 0.12) dot(x0, y0, THREAD[Math.floor(h * 3) % 3]);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  for (const core of cores) drawEye(dot, core, sim, seconds, at);
  c.restore();
}

/** An evaporating blob's motes, `k` of the way through the effect. */
export function drawEvaporate(c: CanvasRenderingContext2D, px: number, fx: Effect, k: number) {
  const wind = windAt(0), cell = px / ART, seed = fx.seed ?? 0;
  const wl = Math.hypot(wind.x, wind.y) || 1, wx = wind.x / wl, wy = wind.y / wl;
  for (let n = 0; n < (fx.embers ? 36 : 24); n++) {
    const a = hash(seed, n) * Math.PI * 2, start = Math.max(fx.r, 0.3) * 0.5 * Math.sqrt(hash(n, seed));
    const drift = (0.6 + 1.2 * hash(seed + 7, n)) * k, lift = (0.2 + 0.45 * hash(n, seed + 9)) * k * (fx.embers ? 2.2 : 1);
    const sway = Math.sin(k * 6 + n) * 0.06 * k;
    const x = fx.x + Math.cos(a) * start + wx * drift - wy * sway;
    const y = fx.y + Math.sin(a) * start + wy * drift + wx * sway - lift;
    const size = Math.max(1, Math.round((hash(seed + 3, n) < (fx.embers ? 0.5 : 0.3) ? 2 : 1) * (1 - k * 0.6))) * cell;
    c.globalAlpha = fx.embers ? Math.min(1, (1 - k) * 1.6) : (1 - k) * (0.6 + 0.4 * hash(n, seed + 5));
    c.fillStyle = fx.embers ? EMBERS[Math.floor(hash(seed + 11, n) * EMBERS.length)] : hash(seed + 11, n) < 0.25 ? "#3a2c44" : "#050307";
    c.fillRect(Math.round(x * px / cell) * cell, Math.round(y * px / cell) * cell, size, size);
  }
  c.globalAlpha = 1;
}
