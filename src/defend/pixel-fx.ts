import { drawSprite, spriteSize } from "./damage-art.ts";
/** Shared tools for the battle's effects drawn as pixel art at `ART` pixels
 * a cell, like the parks, the keep and the blazes: a pen that fills art
 * pixels snapped to whole screen pixels at any zoom, a blitter for baked
 * sprites, and the palettes the fire and ice draw from. */
import { ART } from "./art-scale.ts";
import { hash01 } from "./grid.ts";

type Ctx = CanvasRenderingContext2D;

/** The black outline round every sprite in the city. */
export const OUTLINE = "#140c0a";
/** Flame, coolest to hottest. */
export const FLAME = ["#7a1c10", "#c8452a", "#f08a34", "#f6c75a", "#fff4c8"];
/** Smoke, shaded to lit. */
export const SMOKE = ["#2a2420", "#3e3530", "#584c44", "#76685c"];

/** Fills art pixels (in `ART`ths of a cell) on the board's context, each
 * edge rounded to a whole screen pixel under the current transform, so the
 * art stays crisp at every zoom and no pixel vanishes. */
export function artPen(c: Ctx, px: number) {
  const m = c.getTransform(), s = m.a, ox = m.e, oy = m.f, u = (px / ART) * s;
  return (ax: number, ay: number, w = 1, h = 1) => {
    const x0 = Math.round(ax * u + ox), y0 = Math.round(ay * u + oy);
    const x1 = Math.max(x0 + 1, Math.round((ax + w) * u + ox)), y1 = Math.max(y0 + 1, Math.round((ay + h) * u + oy));
    c.fillRect((x0 - ox) / s, (y0 - oy) / s, (x1 - x0) / s, (y1 - y0) / s);
  };
}

/** A puff of fire or smoke `r` art pixels across from its middle: a square
 * with its corners cut, or a single pixel. */
export function puff(dot: ReturnType<typeof artPen>, x: number, y: number, r: number) {
  if (r <= 0) return dot(x, y);
  dot(x - r + 1, y - r, 2 * r - 1, 2 * r + 1);
  dot(x - r, y - r + 1, 2 * r + 1, 2 * r - 1);
}

/** A torch's fire, as the Obsidian Palace's torches burn: a bed of embers
 * `fire[3]` at art pixel (bx, by), and nine tongues rising off it and
 * shrinking, hottest (`fire[0]`) as they leave the bed, `tall` times their
 * height. `seed` keeps each torch's tongues its own; `t` is in seconds. */
export function fireTongues(c: Ctx, dot: ReturnType<typeof artPen>, fire: readonly string[], bx: number, by: number, seed: number, t: number, tall = 1) {
  c.fillStyle = fire[3];
  dot(bx - 2, by, 5, 2);
  for (let k = 0; k < 9; k++) {
    const u = (s: number) => hash01(seed, k, s);
    const age = (t * (1.1 + u(1840) * 0.8) + u(1841)) % 1;
    const x = bx + (u(1842) - 0.5) * 5 * (1 - age) + Math.sin(t * 5 + k) * 1.2 * age, y = by - age * (8 + u(1843) * 4) * tall;
    const r = Math.round((1 - age) * 2.2 - 0.3);
    c.fillStyle = age < 0.18 ? fire[0] : age < 0.42 ? fire[1] : age < 0.7 ? fire[2] : fire[3];
    puff(dot, Math.round(x), Math.round(y), Math.max(0, r));
  }
}

const TONGUE_A = new Float64Array(6);
const TONGUE_LEN = new Float64Array(6);
const polarCache = new Map<number, { side: number; dist: Float64Array; ang: Float64Array; up: Float64Array }>();

function polarGrid(R: number) {
  let g = polarCache.get(R);
  if (g) return g;
  const side = 2 * R + 1, dist = new Float64Array(side * side), ang = new Float64Array(side * side), up = new Float64Array(side * side);
  let i = 0;
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++, i++) {
      dist[i] = Math.hypot(x, y);
      ang[i] = Math.atan2(y, x);
      up[i] = dist[i] ? -y / dist[i] : 0;
    }
  }
  g = { side, dist, ang, up };
  if (polarCache.size >= 32) polarCache.clear();
  polarCache.set(R, g);
  return g;
}

/** A flame seen from straight above, centred on art pixel (bx, by), for
 * the top-down board (`fireTongues` is the same fire seen from the side):
 * a ragged blot of fire, white-hot at the heart through yellow and orange
 * to red at its edge, its tongues licking out and falling back each on its
 * own beat, sparks thrown outward. `fire` runs hottest first; `size`
 * scales the reach. `tilt` leans it up the screen, as if seen a little from
 * the south: the fire reaches `tilt` farther north and as much less south,
 * and its sparks drift up (0, the default, is straight above). Drawn in
 * runs along each row. */
export function fireFromAbove(c: Ctx, dot: ReturnType<typeof artPen>, fire: readonly string[], bx: number, by: number, seed: number, t: number, size = 1, tilt = 0) {
  const n = 6, reach = 5 * size, base = reach * 0.5, span = reach - base;
  let maxLen = 0;
  for (let k = 0; k < n; k++) {
    TONGUE_A[k] = ((k + hash01(seed, k, 1850) * 0.7) / n) * Math.PI * 2 + Math.sin(t * (0.6 + hash01(seed, k, 1851)) + k) * 0.4;
    const len = span * (0.5 + 0.5 * Math.sin(t * (4 + hash01(seed, k, 1852) * 3) + hash01(seed, k, 1853) * 6.3));
    TONGUE_LEN[k] = len;
    if (len > maxLen) maxLen = len;
  }
  const R = Math.ceil(reach * (1 + tilt)) + 1;
  const { side, dist, ang, up } = polarGrid(R);
  const maxReach = (base + maxLen) * (1 + tilt) + 1e-9;
  const maxReach2 = maxReach * maxReach;
  const coreReach = base * 0.22 - 1e-9;
  const yLim = Math.min(R, Math.ceil(maxReach));
  const a0 = TONGUE_A[0], a1 = TONGUE_A[1], a2 = TONGUE_A[2], a3 = TONGUE_A[3], a4 = TONGUE_A[4], a5 = TONGUE_A[5];
  const l0 = TONGUE_LEN[0], l1 = TONGUE_LEN[1], l2 = TONGUE_LEN[2], l3 = TONGUE_LEN[3], l4 = TONGUE_LEN[4], l5 = TONGUE_LEN[5];
  for (let y = -yLim; y <= yLim; y++) {
    const rem = maxReach2 - y * y;
    if (rem < 0) continue;
    const xLim = Math.min(R, Math.ceil(Math.sqrt(rem)));
    const rowBase = (y + R) * side + R;
    let run = -1, from = 0;
    for (let x = -xLim; x <= xLim + 1; x++) {
      let b = -1;
      if (x <= xLim) {
        const idx = rowBase + x;
        const d = dist[idx];
        if (d <= maxReach) {
          if (d < coreReach) {
            b = 0;
          } else {
            const a = ang[idx];
            let out = 0;
            if (l0 > out) { const cs = Math.cos(a - a0); if (cs > 0) { const v = l0 * cs ** 6; if (v > out) out = v; } }
            if (l1 > out) { const cs = Math.cos(a - a1); if (cs > 0) { const v = l1 * cs ** 6; if (v > out) out = v; } }
            if (l2 > out) { const cs = Math.cos(a - a2); if (cs > 0) { const v = l2 * cs ** 6; if (v > out) out = v; } }
            if (l3 > out) { const cs = Math.cos(a - a3); if (cs > 0) { const v = l3 * cs ** 6; if (v > out) out = v; } }
            if (l4 > out) { const cs = Math.cos(a - a4); if (cs > 0) { const v = l4 * cs ** 6; if (v > out) out = v; } }
            if (l5 > out) { const cs = Math.cos(a - a5); if (cs > 0) { const v = l5 * cs ** 6; if (v > out) out = v; } }
            const f = tilt ? d / ((base + out) * (1 + tilt * up[idx])) : d / (base + out);
            if (f <= 1) b = f < 0.22 ? 0 : f < 0.45 ? 1 : f < 0.72 ? 2 : 3;
          }
        }
      }
      if (b === run) continue;
      if (run >= 0) { c.fillStyle = fire[run]; dot(bx + from, by + y, x - from, 1); }
      run = b; from = x;
    }
  }
  // Sparks thrown out past the tongues, fading through the palette.
  for (let k = 0; k < 3; k++) {
    const age = (t * (0.6 + hash01(seed, k, 1854) * 0.5) + hash01(seed, k, 1855)) % 1;
    if (age > 0.7) continue;
    const a = hash01(seed, k, 1856) * Math.PI * 2 + age * 1.5, d = reach + 0.5 + age * 3 * size;
    c.fillStyle = age < 0.3 ? fire[1] : fire[2];
    dot(Math.round(bx + Math.cos(a) * d), Math.round(by + Math.sin(a) * d * (1 - tilt * Math.sin(a)) - age * tilt * 8 * size));
  }
}

/** Draws a baked sprite (one canvas pixel an art pixel) with its top left at
 * art pixel (ax, ay), without smoothing. */
export function blit(c: Ctx, px: number, img: HTMLCanvasElement, ax: number, ay: number) {
  const u = px / ART;
  const {w,h}=spriteSize(img);
  drawSprite(c,img,ax*u,ay*u,w*u,h*u);
}

/** A canvas `w` × `h` art pixels for baking a sprite into. */
export function bake(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, w);
  cv.height = Math.max(1, h);
  // Tiny sprites are built with pixel writes, then copied to the board. A
  // software backing avoids flushing a new GPU canvas for every ice shard.
  return { cv, c: cv.getContext("2d", { willReadFrequently: true })! };
}
