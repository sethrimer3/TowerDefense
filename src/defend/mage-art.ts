import { drawSmall } from "./small-art.ts";
import { ART_NAMES } from "./art-overrides.ts";
import { sourcePixels, hexColor, type ArtPiece } from "./sprite-source.ts";
import { pixels, spriteCanvas } from "./damage-art.ts";
import { onPixelArt } from "./pixel-sprites.ts";
import { mageAttunement, type MageFamily } from "./mage-attunements.ts";
import { artPen } from "./pixel-fx.ts";
/** The fire mages and their attack as they are drawn, in the pixel art of
 * the city (`ART` pixels a cell, snapped to whole screen pixels):
 *
 * - **Mages:** little red-robed figures in a pointed hat inside a black
 *   outline, lit from the upper left, a flame flickering in hand while the
 *   next fireball is ready.
 * - **Fireballs:** a ball of fire inside a dark rim, white-hot at its heart,
 *   arcing low over the street, trailing sparks that cool from yellow
 *   through orange and red to smoke, its shadow on the ground below. The
 *   burst is the battle's usual blast (`battle-art.ts`).
 * - **Burning ground:** where a fireball lands the ground is scorched in a
 *   dithered patch strewn with glowing embers, and tongues of pixel flame
 *   dance over it, rising and dying back in new spots, thinning out as the
 *   fire dies down. Each blaze lights the streets round it (`mageLights`).
 *
 * Presentation only: it reads the sim and draws from hashes of the battle's
 * time and each blaze's seed, never from a random stream. */
import { FIRE_MAGE } from "./catalog.ts";
import { hash01 } from "./grid.ts";
import { ART } from "./park-art.ts";
import type { CarriedLight } from "./lighting.ts";
import type { ReliefLight } from "./ground-relief.ts";
import type { Blaze, Fireball } from "./mages.ts";
import type { DefendSim, Soldier } from "./sim.ts";

type Ctx = CanvasRenderingContext2D;

const OUTLINE = "#140c0a";
/** Flame, coolest to hottest. */
const FLAME = ["#7a1c10", "#c8452a", "#f08a34", "#f6c75a", "#fff4c8"];
/** Smoke over the fire. */
const SMOKE = "rgba(48,40,36,0.55)";

// ── Mages ──────────────────────────────────────────────────────────────────

/** The mage, 7 × 8 sprite pixels: outline, hat (lit, dark), face, robe
 * (lit, mid, shaded), a gold belt, and in the outstretched hand (the last
 * column) a flame: `f` its foot, `F` its body and `T` the hot tip. */
const MAGE = [
  ".......",
  "..Hh...",
  ".HHhh.T",
  "..ss..F",
  ".RRrd.f",
  ".Rggd..",
  ".RRrd..",
  ".......",
];
const MAGE_COLORS: Record<string, string> = {
  "0": OUTLINE, H: "#a8282a", h: "#6e1818", s: "#e8c49a", R: "#e8573f", r: "#c8372d", d: "#8e2620", g: "#e9c46a",
};
/** Sprites: plain, struck (white), and holding a flame low and high. */
export type MageLook = "plain" | "struck" | "flame" | "blaze";
const mageSprites = new Map<string, HTMLCanvasElement>();
const ELEMENT_COLORS: Record<MageFamily, Record<string,string>> = {
  plain: MAGE_COLORS,
  fire: {...MAGE_COLORS,H:"#d34c24",h:"#81251a",R:"#f18a3e",r:"#d45a29",d:"#92351d"},
  frost: {...MAGE_COLORS,H:"#b5e3f2",h:"#456f92",R:"#d7f2fa",r:"#7ab3d0",d:"#416b8b",g:"#edf9ff"},
  storm: {...MAGE_COLORS,H:"#668ab5",h:"#303f6d",R:"#9ebfd6",r:"#526a9a",d:"#303e67",g:"#e8d58d"},
};
const FROST_FLAME = ["#294966","#4e7fa2","#88c6e2","#c5ebf8","#f4fcff"];

function mageSprite(look: MageLook, family: MageFamily) {
  const key = `${family}:${look}`;
  let cv = mageSprites.get(key);
  if (!cv) { cv=paintMage(look,family);mageSprites.set(key,cv); }
  return cv;
}

export function magePixels(look: MageLook, family: MageFamily) {
  const colors = ELEMENT_COLORS[family], flame = family === "frost" ? FROST_FLAME : family === "storm" ? ["#486e9b","#7eacd0","#badceb","#f1df9f","#fffbed"] : FLAME;
  const data = new Uint32Array(7 * MAGE.length), p = pixels(data, 7, MAGE.length);
  MAGE.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === ".") return;
      let color = colors[ch];
      if ("fFT".includes(ch)) {
        if (look === "plain" || look === "struck" || (ch === "T" && look === "flame")) return;
        color = ch === "f" ? flame[1] : ch === "F" ? flame[look === "blaze" ? 3 : 2] : flame[4];
      } else if (look === "struck" && ch !== "0") color = "#fff";
      p.set(i, j, hexColor(color));
    }),
  );
  if (family !== "plain") {
    for (let y=4;y<7;y++) p.set(6,y,0x414651);
    p.set(6,4,family === "frost" ? 0xd7f2fa : family === "storm" ? 0xe8d58d : 0xf4b359);
  }
  return sourcePixels(ART_NAMES.unit(`mage-${family}-${look}`),7,MAGE.length,()=>data);
}
function paintMage(look: MageLook, family: MageFamily) {
  return spriteCanvas(magePixels(look,family),7,MAGE.length,undefined,false);
}
export function magePieces(): ArtPiece[] {
  return (["plain","fire","frost","storm"] as MageFamily[]).flatMap(family => (["plain","struck","flame","blaze"] as MageLook[]).map(look => ({ name:ART_NAMES.unit(`mage-${family}-${look}`),w:7,h:MAGE.length,about:`${family} mage, ${look}`,pixels:()=>magePixels(look,family) })));
}
onPixelArt(()=>mageSprites.clear());

/** A fire mage at its spot, `now` seconds into the battle: the sprite drawn
 * up crisp (the board draws with smoothing off). */
export function drawMage(c: Ctx, px: number, u: Soldier, now: number, sim?: DefendSim, reduced = false) {
  const family = sim ? mageAttunement(sim,u.home).family : "plain";
  const k = (px * FIRE_MAGE.size * 1.5) / 6;
  const ready = u.cd <= 0.4;
  const look: MageLook = u.flash > 0 ? "struck" : ready ? ((reduced && family !== "plain" ? .5 : flicker(now, u.id)) > 0.5 ? "blaze" : "flame") : "plain";
  c.drawImage(mageSprite(look,family), u.x * px - 3 * k, u.y * px - 5 * k, 7 * k, MAGE.length * k);
}

/** 0 to 1, a quick unsteady flicker for flame `id`. */
function flicker(now: number, id: number) {
  return 0.5 + 0.3 * Math.sin(now * 19 + id * 2.3) + 0.2 * Math.sin(now * 31 + id * 5.1);
}

// ── Fireballs ──────────────────────────────────────────────────────────────

/** Where a fireball is `t` seconds into its flight: along the ground, and
 * how high it has risen (cells) in its low arc. */
function fireballAt(f: Fireball, t: number) {
  const k = Math.max(0, Math.min(1, t / f.dur));
  const gx = f.x0 + (f.x1 - f.x0) * k, gy = f.y0 + (f.y1 - f.y0) * k;
  return { gx, gy, lift: Math.sin(Math.PI * k) * (0.3 + f.dur * 0.6) };
}

/** Every fireball in flight: its shadow, its trail, then the ball. */
export function drawFireballs(c: Ctx, px: number, sim: DefendSim, reduced = false) {
  const g = Math.max(1, Math.round(px / ART));
  const snap = (v: number) => Math.round((v * px) / g) * g;
  for (const f of sim.fireballs) {
    const flame = f.frost ? FROST_FLAME : FLAME;
    const id = Math.floor(f.x0 * 97 + f.y0 * 31 + f.x1 * 13);
    const { gx, gy, lift } = fireballAt(f, f.t);
    c.fillStyle = "rgba(0,0,0,0.3)";
    c.fillRect(snap(gx) - g, snap(gy) - g / 2, g * 3, g * 2);
    // The trail: sparks shed along the flight, cooling as they fall behind.
    for (let i = 1; i <= 8; i++) {
      const back = f.t - i * 0.025;
      if (back < 0) break;
      const p = fireballAt(f, back);
      const tick = reduced && f.frost ? 0 : Math.floor((sim.time - back) * 40);
      const jx = (hash01(id, i, tick) - 0.5) * 0.25, jy = (hash01(id, i, tick, 1) - 0.5) * 0.25 - i * 0.02;
      c.fillStyle = i > 6 ? SMOKE : flame[Math.max(0, 3 - Math.floor(i / 2))];
      const s = i < 3 ? 2 * g : g;
      c.fillRect(snap(p.gx + jx), snap(p.gy - p.lift + jy), s, s);
    }
    // The ball: a dark rim (corners cut), orange body, a hot heart and a
    // glint at its upper left.
    const bx = snap(gx) - 2 * g, by = snap(gy - lift) - 2 * g;
    drawSmall(c,px,f.frost?"frostball":"fireball",0,(bx+2.5*g)/px,(by+2.5*g)/px,g*ART/px);

  }
}

// ── Burning ground ─────────────────────────────────────────────────────────

/** How strongly blaze `b` burns: catching over its first moments and dying
 * down over its last second. */
const strength = (b: Blaze) => Math.min(1, b.t / 0.2) * Math.min(1, (b.life - b.t) / 1.2);

/** Reusable visible-blaze list so zoomed-in culling allocates nothing per frame. */
const visibleBlazes: Blaze[] = [];

/** Every patch of burning ground: the scorch and embers, then the flames. */
export function drawBlazes(c: Ctx, px: number, sim: DefendSim) {
  const blazes = sim.blazes;
  if (!blazes.length) return;
  const m = c.getTransform?.();
  const cw = c.canvas?.width ?? 0, ch = c.canvas?.height ?? 0;
  let list: readonly Blaze[] = blazes;
  if (m && m.b === 0 && m.c === 0 && cw > 0 && ch > 0 && (m.a !== 1 || m.d !== 1 || m.e !== 0 || m.f !== 0)) {
    visibleBlazes.length = 0;
    const invA = Math.abs(m.a) || 1, invD = Math.abs(m.d) || 1;
    const padX = 4 / invA, padY = 4 / invD;
    const minX = (m.a > 0 ? -m.e / m.a : (cw - m.e) / m.a) - padX;
    const maxX = (m.a > 0 ? (cw - m.e) / m.a : -m.e / m.a) + padX;
    const minY = (m.d > 0 ? -m.f / m.d : (ch - m.f) / m.d) - padY;
    const maxY = (m.d > 0 ? (ch - m.f) / m.d : -m.f / m.d) + padY;
    for (let i = 0; i < blazes.length; i++) {
      const b = blazes[i];
      const padH = (b.r + 1.5) * px;
      const bx = b.x * px, by = b.y * px;
      if (bx + padH < minX || bx - padH > maxX || by + padH < minY || by - (b.r + 3) * px > maxY) continue;
      visibleBlazes.push(b);
    }
    list = visibleBlazes;
  }
  const now = sim.time;
  for (let i = 0; i < list.length; i++) drawCachedScorch(c, px, list[i], now);
  for (let i = 0; i < list.length; i++) drawTongues(c, px, list[i], now);
  visibleBlazes.length = 0;
}

type ScorchCache = {
  layoutKey: string;
  canvas: HTMLCanvasElement;
  off: Ctx;
  x: number;
  y: number;
  w: number;
  h: number;
  darkAsh: Int32Array;
  lightAsh: Int32Array;
  embers: Int32Array; // [ax, ay, rx, ry, rw, rh, ...]
  lastPulse: number;
  lastK: number;
  lastAshAlpha: number;
};

/** Scorch pixels change at eight Hz, with full brightness for most of a
 * blaze's life. Bake at the actual screen scale to preserve every rounded
 * pixel edge, including fractional scales. One recyclable sprite per blaze,
 * with static ash/ember layout cached so 8 Hz updates repaint only embers. */
const scorchSprites = new WeakMap<Blaze, ScorchCache>();
function drawCachedScorch(c: Ctx, px: number, b: Blaze, now: number) {
  const cx = Math.round(b.x * ART), cy = Math.round(b.y * ART), r = Math.ceil(b.r * ART);
  const layoutKey = `${px}:${cx}:${cy}:${b.r}:${b.seed}`;
  const pulse = Math.floor(now * 8);
  const k = strength(b);
  let sprite = scorchSprites.get(b);
  if (!sprite || sprite.layoutKey !== layoutKey) {
    const x = Math.round(((cx - r) * px) / ART), y = Math.round(((cy - r) * px) / ART);
    const w = Math.max(1, Math.round(((cx + r + 1) * px) / ART) - x);
    const h = Math.max(1, Math.round(((cy + r + 1) * px) / ART) - y);
    const canvas = sprite?.canvas ?? document.createElement('canvas');
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const off = sprite?.off ?? canvas.getContext('2d')!;
    const R = b.r * ART;
    const darkAsh: number[] = [], lightAsh: number[] = [], embers: number[] = [];
    for (let ay = -r; ay <= r; ay++) {
      const py0 = Math.round(((cy + ay) * px) / ART);
      const ph = Math.round(((cy + ay + 1) * px) / ART) - py0;
      const ry = py0 - y;
      const ay2 = ay * ay * 1.2;
      for (let ax = -r; ax <= r; ax++) {
        const d = Math.sqrt(ax * ax + ay2) / R;
        const edge = d + (hash01(b.seed, ax, ay, 1) - 0.5) * 0.35;
        if (edge > 1) continue;
        const hval = hash01(b.seed, ax, ay);
        const px0 = Math.round(((cx + ax) * px) / ART);
        const pw = Math.round(((cx + ax + 1) * px) / ART) - px0;
        const rx = px0 - x;
        if (hval < 0.08 * (1 - d) + 0.03 && edge < 0.8) {
          embers.push(ax, ay, rx, ry, pw, ph);
        } else if (hval < 0.75 - edge * 0.45) {
          if (edge < 0.55) darkAsh.push(rx, ry, pw, ph);
          else lightAsh.push(rx, ry, pw, ph);
        }
      }
    }
    sprite = {
      layoutKey,
      canvas,
      off,
      x,
      y,
      w,
      h,
      darkAsh: Int32Array.from(darkAsh),
      lightAsh: Int32Array.from(lightAsh),
      embers: Int32Array.from(embers),
      lastPulse: -1,
      lastK: -1,
      lastAshAlpha: -1,
    };
    scorchSprites.set(b, sprite);
  }
  if (sprite.lastPulse !== pulse || sprite.lastK !== k) {
    paintScorchCache(sprite, b.seed, pulse, k);
  }
  c.drawImage(sprite.canvas, sprite.x, sprite.y);
}

/** Paints `sprite.canvas` from its precomputed pairwise-disjoint integer rects.
 * When ash opacity is unchanged (steady burn), only the few ember rects are
 * cleared and repainted in place. */
function paintScorchCache(s: ScorchCache, seed: number, pulse: number, k: number) {
  const { off, darkAsh, lightAsh, embers } = s;
  const ashAlpha = 0.65 * Math.max(0.3, k);
  const emberAlpha = Math.max(0.35, k);
  off.setTransform(1, 0, 0, 1, 0, 0);
  if (ashAlpha !== s.lastAshAlpha) {
    off.clearRect(0, 0, s.w, s.h);
    off.globalAlpha = ashAlpha;
    if (darkAsh.length) {
      off.fillStyle = "#1a0f0a";
      for (let i = 0; i < darkAsh.length; i += 4) off.fillRect(darkAsh[i], darkAsh[i + 1], darkAsh[i + 2], darkAsh[i + 3]);
    }
    if (lightAsh.length) {
      off.fillStyle = "#2e2018";
      for (let i = 0; i < lightAsh.length; i += 4) off.fillRect(lightAsh[i], lightAsh[i + 1], lightAsh[i + 2], lightAsh[i + 3]);
    }
    s.lastAshAlpha = ashAlpha;
  } else {
    for (let i = 0; i < embers.length; i += 6) off.clearRect(embers[i + 2], embers[i + 3], embers[i + 4], embers[i + 5]);
  }
  if (embers.length) {
    const dimColor = k > 0.5 ? FLAME[2] : FLAME[1];
    const brightColor = k > 0.5 ? FLAME[3] : FLAME[2];
    off.globalAlpha = emberAlpha;
    let last = "";
    for (let i = 0; i < embers.length; i += 6) {
      const color = hash01(seed, embers[i], embers[i + 1], pulse) < 0.3 ? brightColor : dimColor;
      if (color !== last) { off.fillStyle = color; last = color; }
      off.fillRect(embers[i + 2], embers[i + 3], embers[i + 4], embers[i + 5]);
    }
  }
  off.globalAlpha = 1;
  s.lastPulse = pulse;
  s.lastK = k;
}

/** One art pixel at (ax, ay) (in `ART`ths of a cell), snapped to the screen. */
function dot(c: Ctx, px: number, ax: number, ay: number, w = 1, h = 1) {
  const x = Math.round((ax * px) / ART), y = Math.round((ay * px) / ART);
  c.fillRect(x, y, Math.round(((ax + w) * px) / ART) - x, Math.round(((ay + h) * px) / ART) - y);
}

type TongueCache = {
  key: string;
  rates: Float64Array;
  offsets: Float64Array;
  cycles: Int32Array;
  axs: Int32Array;
  ays: Int32Array;
  baseTalls: Float64Array;
  smokeDxs: Int8Array;
};

const tongueCaches = new WeakMap<Blaze, TongueCache>();

/** Tongues of flame over the patch, each rising and dying back over its
 * own short cycle and springing up somewhere new for the next, with a puff
 * of smoke over the tallest. Fewer burn as the fire dies down. */
function drawTongues(c: Ctx, px: number, b: Blaze, now: number) {
  const k = strength(b);
  const n = Math.round((8 + b.r * 10) * k);
  if (n <= 0) return;
  const R = b.r * ART * 0.8;
  const key = `${b.x}:${b.y}:${b.r}:${b.seed}`;
  let tc = tongueCaches.get(b);
  if (!tc || tc.key !== key || tc.rates.length < n) {
    const cap = Math.max(n, Math.round(8 + b.r * 10));
    const rates = new Float64Array(cap), offsets = new Float64Array(cap);
    const cycles = new Int32Array(cap);
    cycles.fill(-2147483648);
    for (let i = 0; i < cap; i++) {
      rates[i] = 1.6 + hash01(b.seed, i, 7) * 1.4;
      offsets[i] = hash01(b.seed, i, 8);
    }
    tc = {
      key,
      rates,
      offsets,
      cycles,
      axs: new Int32Array(cap),
      ays: new Int32Array(cap),
      baseTalls: new Float64Array(cap),
      smokeDxs: new Int8Array(cap),
    };
    tongueCaches.set(b, tc);
  }
  const bxArt = b.x * ART, byArt = b.y * ART;
  const { rates, offsets, cycles, axs, ays, baseTalls, smokeDxs } = tc;
  let lastFill = "";
  const setFill = (f: string) => { if (f !== lastFill) { c.fillStyle = f; lastFill = f; } };
  const kScale = 0.5 + 0.5 * k;
  for (let i = 0; i < n; i++) {
    const phase = now * rates[i] + offsets[i];
    const cycle = Math.floor(phase), u = phase - cycle;
    if (cycles[i] !== cycle) {
      cycles[i] = cycle;
      const a = hash01(b.seed, i, cycle, 9) * Math.PI * 2, rr = Math.sqrt(hash01(b.seed, i, cycle, 10)) * R;
      axs[i] = Math.round(bxArt + Math.cos(a) * rr);
      ays[i] = Math.round(byArt + Math.sin(a) * rr * 0.85);
      baseTalls[i] = 3 + hash01(b.seed, i, cycle, 11) * 5 * (1 - (rr / (R + 1)) * 0.5);
      smokeDxs[i] = hash01(b.seed, i, cycle, 12) < 0.5 ? -1 : 1;
    }
    const ax = axs[i], ay = ays[i];
    // It shoots up, holds, then sinks back.
    const grow = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7;
    const tall = Math.round(baseTalls[i] * grow * kScale);
    if (tall < 1) continue;
    const wide = tall >= 4 ? 2 : 1;
    // A dark foot, then the flame cooling toward its tip.
    setFill(FLAME[0]);
    dot(c, px, ax - (wide === 2 ? 1 : 0), ay, wide + 1, 1);
    for (let h = 1; h <= tall; h++) {
      const heat = 1 - h / (tall + 1);
      setFill(FLAME[h === 1 ? 1 : heat > 0.6 ? 3 : heat > 0.3 ? 2 : 1]);
      const w = h > tall - 1 ? 1 : wide;
      // The tip licks to one side as it sways.
      const sway = h === tall && tall > 2 ? (Math.sin(now * 9 + i) > 0 ? 1 : 0) : 0;
      dot(c, px, ax + sway - (w === 2 ? 1 : 0), ay - h, w, 1);
    }
    if (tall >= 4) {
      setFill(FLAME[4]);
      dot(c, px, ax, ay - 2);
    }
    if (tall >= 3 && u > 0.5) {
      setFill(SMOKE);
      dot(c, px, ax + smokeDxs[i], ay - tall - 1 - Math.round((u - 0.5) * 6));
    }
  }
}

// ── Light ──────────────────────────────────────────────────────────────────

/** The light the fireballs and the burning ground throw: carried through the
 * battle's lighting, and on the flagstones' relief. */
export function mageLights(sim: DefendSim): { carried: CarriedLight[]; relief: ReliefLight[] } {
  const carried: CarriedLight[] = [], relief: ReliefLight[] = [];
  for (const b of sim.blazes) {
    const k = strength(b);
    if (k <= 0) continue;
    carried.push({ x: b.x, y: b.y, id: b.seed % 100000, r: 1.4 + b.r * 2, k: 1.1 * k });
    relief.push({ x: b.x, y: b.y, r: 1.6 + b.r * 2.2, k: 0.9 * k, color: "#ff9a4a" });
  }
  for (const f of sim.fireballs) {
    const { gx, gy } = fireballAt(f, f.t);
    carried.push({ x: gx, y: gy, id: Math.floor(f.x0 * 97 + f.y0 * 31), r: 2.2, k: 1 });
    relief.push({ x: gx, y: gy, r: 2.6, k: 0.9, color: f.frost ? "#a5def5" : "#ffb36b" });
  }
  return { carried, relief };
}


/** Pale-blue, gold-tipped chain lightning, drawn on the native art lattice. */
export function drawMageBolts(c: Ctx, px: number, sim: DefendSim, reduced = false) {
  if (!sim.mageBolts.length) return;
  const dot = artPen(c,px);
  c.save();
  for (const b of sim.mageBolts) {
    c.globalAlpha = Math.max(0,1-b.t/b.life);
    for (let i=1;i<b.pts.length;i++) {
      const a=b.pts[i-1],z=b.pts[i],dx=(z.x-a.x)*ART,dy=(z.y-a.y)*ART,n=Math.max(1,Math.ceil(Math.sqrt(dx*dx+dy*dy))),critical=b.critical[i-1];
      for(let j=0;j<=n;j++) {
        const t=j/n,jitter=reduced?0:(hash01(b.seed,i,Math.floor(j/3))-.5)*3*Math.sin(t*Math.PI);
        const x=Math.round(a.x*ART+dx*t+(Math.abs(dy)>Math.abs(dx)?jitter:0)),y=Math.round(a.y*ART+dy*t+(Math.abs(dx)>=Math.abs(dy)?jitter:0));
        c.fillStyle=critical?"#e7d693":"#395c83";dot(x-1,y-1,3,3);
        c.fillStyle=critical?"#fffbe1":"#d1f0ff";dot(x,y);
      }
      if(critical){const x=Math.round(z.x*ART),y=Math.round(z.y*ART);c.fillStyle="#fffbe1";dot(x-2,y,5,1);dot(x,y-2,1,5);}
    }
  }
  c.restore();
}
