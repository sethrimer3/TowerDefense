/** Blight Cores and evaporating blobs, drawn as pixel art on the board's
 * art-pixel lattice (`ART` art pixels a cell). Presentation only.
 *
 * - **Cores.** A burning core in the middle of its blob: a flickering disc
 *   of art pixels, white-hot yellow at the heart through orange to a deep
 *   ember edge, about half the blob across.
 * - **Threads.** One art pixel wide, from each core to every blob it is
 *   reeling in (`Enemy.blob.tether`): a stepped line of flickering orange
 *   pixels, a few dark at any moment, so it crackles.
 * - **Evaporation.** A blob worn too small (`Effect.evaporate`) breaks into
 *   black and dusky motes that lift and blow away downwind (`windAt`),
 *   shrinking as they go. */
import { ART } from "./art-scale.ts";
import { blobRadius } from "./blobs.ts";
import { windAt } from "./atmosphere.ts";
import type { DefendSim, Effect, Enemy } from "./sim.ts";

const hash = (a: number, b: number) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const FIRE = ["#fff2a8", "#ffd35a", "#ffa62b", "#f2701a", "#c4400c"];
const THREAD = ["#ffd35a", "#ffa62b", "#f2701a"];

/** Board transform: cell `x, y` → screen pixels. */
type Lattice = { a: number; e: number; f: number; px: number };

/** Every core and its threads onto `c` (any transform; drawn in screen
 * pixels on the art lattice), at `seconds` for the flicker. */
export function drawCores(c: CanvasRenderingContext2D, m: Lattice, sim: Pick<DefendSim, "enemies" | "livingEnemy">, seconds: number) {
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
  for (const core of cores) {
    const R = Math.max(1, Math.round(blobRadius(core.hp) * ART * 0.5));
    const [cx, cy] = at(core.x, core.y);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j) / (R + 0.35);
      if (d > 1) continue;
      const flick = hash(i * 7 + j * 13 + core.id, frame) * 0.35;
      dot(cx + i, cy + j, FIRE[Math.min(FIRE.length - 1, Math.floor((d + flick) * FIRE.length * 0.8))]);
    }
  }
  c.restore();
}

/** An evaporating blob's motes, `k` of the way through the effect. */
export function drawEvaporate(c: CanvasRenderingContext2D, px: number, fx: Effect, k: number) {
  const wind = windAt(0), cell = px / ART, seed = fx.seed ?? 0;
  const wl = Math.hypot(wind.x, wind.y) || 1, wx = wind.x / wl, wy = wind.y / wl;
  for (let n = 0; n < 24; n++) {
    const a = hash(seed, n) * Math.PI * 2, start = Math.max(fx.r, 0.3) * 0.5 * Math.sqrt(hash(n, seed));
    const drift = (0.6 + 1.2 * hash(seed + 7, n)) * k, lift = (0.2 + 0.45 * hash(n, seed + 9)) * k;
    const sway = Math.sin(k * 6 + n) * 0.06 * k;
    const x = fx.x + Math.cos(a) * start + wx * drift - wy * sway;
    const y = fx.y + Math.sin(a) * start + wy * drift + wx * sway - lift;
    const size = Math.max(1, Math.round((hash(seed + 3, n) < 0.3 ? 2 : 1) * (1 - k * 0.6))) * cell;
    c.globalAlpha = (1 - k) * (0.6 + 0.4 * hash(n, seed + 5));
    c.fillStyle = hash(seed + 11, n) < 0.25 ? "#3a2c44" : "#050307";
    c.fillRect(Math.round(x * px / cell) * cell, Math.round(y * px / cell) * cell, size, size);
  }
  c.globalAlpha = 1;
}
