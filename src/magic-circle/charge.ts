/** Charging circles: the magic circle a wizard tower assembles over its roof
 * while it readies its next spell (drawn by `defend/charge-art.ts`).
 *
 * Pure visual mathematics, as `formation.ts` is: no game random streams, no
 * DOM, nothing saved. Every formation is built once per (element, radius,
 * squash) from a handful of primitives laid out in polar coordinates, so a
 * frame only rotates a few vertices and rasterises rings and lines onto the
 * art lattice. Every visual parameter lives in `CHARGE`.
 *
 * A formation's primitives each carry a window of the charge (`t0`..`t1`,
 * 0 to 1) in which they draw themselves:
 *
 * - 0–0.2: the outer ring traces itself while motes spiral in.
 * - 0.2–0.5: inner rings and outer marks appear and counter-rotate; glyphs
 *   draw themselves stroke by stroke round their band.
 * - 0.5–0.8: polygons, spokes, satellite circles and connecting lines;
 *   energy runs along them from junction to junction.
 * - 0.8–1: rotation quickens, glyphs light one after another, the inner
 *   geometry draws in and light gathers at the casting point.
 */
import { unit, hash } from "./formation.ts";

export type Element = "fire" | "frost" | "lightning" | "sigil";

/** One element's look: five tones from faint line to white-hot, how fast
 * and which way it turns, its glyph count, and its particles' manner. */
export type ElementStyle = {
  tones: readonly [string, string, string, string, string];
  /** Radians a second at rest (fully charged); layers turn at multiples. */
  spin: number;
  glyphs: number;
  /** How its free particles move while it charges. */
  motes: "embers" | "glitter" | "sparks" | "orbit";
  /** The colour it casts on the ground. */
  light: string;
};

export const CHARGE = {
  /** Outer ring radius, as a share of the tower's width in art pixels. */
  radius: 0.7,
  /** Vertical squash of the circle in Angle view, and how far it hovers
   * over the lifted roof there (art pixels). */
  angleSquash: 0.8,
  angleHover: 2,
  /** Where each stage ends, as a share of the charge. */
  phase: { trace: 0.2, rings: 0.5, forms: 0.8 },
  /** Extra turn (radians, times a layer's spin) gained across the last stage. */
  accel: 1.4,
  /** How far the inner geometry draws in by full charge (share of radius). */
  converge: 0.22,
  /** Fully charged: the formation's alpha, how fast the glyph light walks
   * round (glyphs a second), and the core's pulse (Hz). */
  hold: { alpha: 0.82, sweep: 5, pulse: 1.4 },
  /** Line alpha while charging, and for the faint backing layer. */
  alpha: 0.9,
  faint: 0.55,
  /** The rings' shadow a pixel below them, so they read over bright roofs. */
  shadow: { color: "#0e0a16", alpha: 0.32 },
  /** Discharge: how long (sim seconds), the white flash, how far it grows
   * (share of radius) and how many particles it breaks into. */
  discharge: { seconds: 0.42, flash: 0.07, grow: 0.75, bits: 14 },
  /** Motes spiralling in while the first ring traces: count (standard,
   * ultra), seconds each lives, and where they start (share of radius). */
  spiral: { count: [7, 11], life: 0.5, reach: 1.75 },
  /** Energy running along the formation's paths: count (standard, ultra)
   * and junctions crossed a second. */
  energy: { count: [3, 5], speed: 2.4 },
  /** Each element's free particles while charging (standard, ultra). */
  flavour: { count: [4, 7] },
  /** Streaks rushing into the casting point in the last stage. */
  streaks: { count: 6, speed: 2.2 },
  /** Lightning's jagged lines: how far they kink (art pixels) and how often
   * they re-strike (a second). */
  zap: { jag: 1.6, rate: 14 },
  /** Ground light: reach (cells) and brightness, growing with the charge,
   * and the extra at discharge. */
  light: { r: 1.3, grow: 1.4, k: 0.1, kGrow: 0.35, flash: 0.55 },
  styles: {
    fire: { tones: ["#5c1010", "#c2281c", "#f2751c", "#ffc63a", "#fff3c0"], spin: 1.1, glyphs: 6, motes: "embers", light: "#ff9a4a" },
    frost: { tones: ["#123a6a", "#2f7fc8", "#5cc8f0", "#bfeeff", "#ffffff"], spin: 0.45, glyphs: 6, motes: "glitter", light: "#8fd8ff" },
    lightning: { tones: ["#2a145e", "#6a3ad8", "#5a8cff", "#c8b8ff", "#ffffff"], spin: 0.8, glyphs: 5, motes: "sparks", light: "#a89cff" },
    sigil: { tones: ["#14245a", "#3a5cd0", "#78a8ff", "#cfe0ff", "#ffffff"], spin: 0.55, glyphs: 8, motes: "orbit", light: "#9cbcff" },
  } satisfies Record<Element, ElementStyle>,
} as const;

/** A ring's pixels on the lattice, in order round from angle 0, each with
 * the angle it stands at. */
export type RingPixels = { x: Int8Array; y: Int8Array; a: Float32Array };
/** A vertex: radius (art pixels), angle, which layer's turn it follows, and
 * whether it draws in toward the casting point at full charge. */
export type Vertex = { r: number; a: number; spin: number; converge: boolean };
/** A line between two vertices, drawn from `i` to `j` over [t0, t1]; `zap`
 * lines kink and re-strike like lightning; `route` lines carry energy. */
export type Edge = { i: number; j: number; t0: number; t1: number; tone: number; zap: boolean; route: boolean };
export type Ring = { r: number; t0: number; t1: number; spin: number; dir: 1 | -1; start: number; dash: number; tone: number; faint: boolean };
/** A small stamp riding a vertex: a satellite circle, a crystal or a spark. */
export type Stamp = { v: number; t0: number; t1: number; shape: "ring" | "crystal" | "plus"; tone: number };
export type Glyph = { r: number; a: number; spin: number; t0: number; t1: number; px: Int8Array };
export type Formation = {
  element: Element; R: number; squash: number;
  rings: Ring[]; verts: Vertex[]; edges: Edge[]; stamps: Stamp[]; glyphs: Glyph[];
  /** Junctions that flash in turn as energy reaches them (vertex indices). */
  junctions: number[];
  /** Edge indices energy may travel. */
  routes: number[];
  style: ElementStyle;
};

const TAU = Math.PI * 2;
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const fract = (x: number) => x - Math.floor(x);
export const wrap = (a: number) => a - Math.floor(a / TAU) * TAU;

/** How far the last stage has come, 0 to 1 (eased in, so turning quickens). */
export const rush = (p: number) => {
  const t = Math.max(0, (p - CHARGE.phase.forms) / (1 - CHARGE.phase.forms));
  return t * t;
};
/** A layer's turn: steady with time, plus the last stage's quickening. */
export const turnOf = (spin: number, style: ElementStyle, time: number, p: number) => spin * (style.spin * time + CHARGE.accel * rush(p));
/** How far a primitive over [t0, t1] has drawn itself at charge `p`. */
export const drawn = (t0: number, t1: number, p: number) => Math.max(0, Math.min(1, (p - t0) / (t1 - t0)));

const rings = new Map<string, RingPixels>();
/** The pixels of an ellipse of radius `r` (squashed vertically by `sq`),
 * one pixel thick with no doubled elbows, cached. */
export function ringPixels(r: number, sq: number): RingPixels {
  const key = `${r}:${sq}`;
  let ring = rings.get(key);
  if (ring) return ring;
  const xs: number[] = [], ys: number[] = [], as: number[] = [], seen = new Set<number>();
  const steps = Math.max(24, Math.ceil(TAU * r * 3));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU, x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r * sq), k = (y + 128) * 256 + x + 128;
    if (seen.has(k)) continue;
    seen.add(k); xs.push(x); ys.push(y); as.push(a);
  }
  // Drop elbows: a pixel whose neighbours already touch diagonally.
  for (let i = 0; i < xs.length; i++) {
    const p = (i + xs.length - 1) % xs.length, n = (i + 1) % xs.length;
    if (xs.length > 8 && Math.abs(xs[p] - xs[n]) === 1 && Math.abs(ys[p] - ys[n]) === 1) { xs.splice(i, 1); ys.splice(i, 1); as.splice(i, 1); i--; }
  }
  ring = { x: Int8Array.from(xs), y: Int8Array.from(ys), a: Float32Array.from(as) };
  if (rings.size > 96) rings.clear();
  rings.set(key, ring);
  return ring;
}

/** Strokes a 3 × 3 glyph is made from, cells numbered from the top left. */
const STROKES: readonly number[][] = [
  [0, 1, 2], [6, 7, 8], [0, 3, 6], [2, 5, 8], [1, 4, 7], [3, 4, 5],
  [0, 4, 8], [2, 4, 6], [0, 4, 2], [6, 4, 8], [0, 4, 6], [2, 4, 8], [4], [1, 3, 5, 7],
];
/** A procedural glyph: two or three strokes joined into a symbol of four to
 * seven pixels, as (dx, dy) pairs in the order they are drawn. */
export function glyphPixels(seed: number): Int8Array {
  for (let attempt = 0; ; attempt++) {
    const n = 2 + (unit(seed, attempt * 7) < 0.3 ? 1 : 0), cells: number[] = [];
    for (let s = 0; s < n; s++) for (const c of STROKES[Math.floor(unit(seed, attempt * 7 + s + 1) * STROKES.length)]) if (!cells.includes(c)) cells.push(c);
    if ((cells.length < 4 || cells.length > 7) && attempt < 40) continue;
    const out = new Int8Array(cells.length * 2);
    cells.forEach((c, i) => { out[i * 2] = (c % 3) - 1; out[i * 2 + 1] = Math.floor(c / 3) - 1; });
    return out;
  }
}

const built = new Map<string, Formation>();
/** The formation an element builds round a tower whose outer ring has radius
 * `R` art pixels, squashed vertically by `sq` (1 overhead), cached. */
export function formation(element: Element, R: number, sq: number): Formation {
  const key = `${element}:${R}:${sq}`;
  let f = built.get(key);
  if (f) return f;
  f = build(element, R, sq);
  if (built.size > 32) built.clear();
  built.set(key, f);
  return f;
}

function build(element: Element, R: number, squash: number): Formation {
  const style: ElementStyle = CHARGE.styles[element];
  const f: Formation = { element, R, squash, rings: [], verts: [], edges: [], stamps: [], glyphs: [], junctions: [], routes: [], style };
  const seed = hash(`charge:${element}`);
  const inner = Math.max(3, Math.round(R * 0.45)), band = Math.round((R + inner) / 2);
  const ring = (r: number, t0: number, t1: number, spin: number, dir: 1 | -1, dash = 0, tone = 1, faint = false, start = -Math.PI / 2) => f.rings.push({ r, t0, t1, spin, dir, start, dash, tone, faint });
  const vert = (r: number, a: number, spin: number, converge = false) => f.verts.push({ r, a, spin, converge }) - 1;
  const edge = (i: number, j: number, t0: number, t1: number, tone = 2, zap = false, route = true) => {
    f.edges.push({ i, j, t0, t1, tone, zap, route });
    if (route) f.routes.push(f.edges.length - 1);
  };
  /** A regular polygon of `n` corners at radius `r`, edges drawn one after another over [t0, t1]. */
  const polygon = (n: number, r: number, a0: number, spin: number, t0: number, t1: number, step = 1, tone = 2, zap = false) => {
    const v = Array.from({ length: n }, (_, k) => vert(r, a0 + (k * TAU) / n, spin, true));
    const d = (t1 - t0) / n;
    for (let k = 0; k < n; k++) edge(v[k], v[(k + step) % n], t0 + k * d, Math.min(t1, t0 + (k + 1.6) * d), tone, zap);
    return v;
  };
  const glyphs = (n: number, spin: number, t0: number, t1: number) => {
    const d = (t1 - t0) / n;
    for (let k = 0; k < n; k++) f.glyphs.push({ r: band, a: -Math.PI / 2 + ((k + 0.5) * TAU) / n, spin, t0: t0 + k * d * 0.7, t1: t0 + k * d * 0.7 + d * 1.5, px: glyphPixels(seed + k * 131) });
  };
  /** Satellites riding the outer ring, each tied by a line to an inner corner. */
  const satellites = (n: number, a0: number, spin: number, shape: Stamp["shape"], to: number[], zap = false) => {
    for (let k = 0; k < n; k++) {
      const v = vert(R, a0 + (k * TAU) / n, spin);
      f.stamps.push({ v, t0: 0.55 + (k / n) * 0.08, t1: 0.66 + (k / n) * 0.08, shape, tone: 2 });
      f.junctions.push(v);
      if (to.length) edge(v, to[k % to.length], 0.62 + (k / n) * 0.1, 0.72 + (k / n) * 0.08, 0, zap);
    }
  };

  // Stage one: the outer ring, traced round from the top.
  ring(R, 0, CHARGE.phase.trace, 1, 1, 0, 1);
  switch (element) {
    case "fire": {
      // A sunburst outside the ring, a dashed inner ring turning hard against it.
      ring(inner, 0.2, 0.32, -1.6, -1, 3, 1);
      for (let k = 0; k < 12; k++) {
        const a = (k * TAU) / 12, long = k % 2 === 0;
        edge(vert(R + 1, a, 1), vert(R + (long ? 3 : 2), a, 1), 0.24 + k * 0.012, 0.3 + k * 0.012, long ? 3 : 1, false, false);
      }
      glyphs(style.glyphs, -0.7, 0.3, 0.5);
      // Nested triangles: each inscribed in the last, turning opposite ways.
      const outer = polygon(3, inner, -Math.PI / 2, 1.8, 0.5, 0.64);
      const mid = polygon(3, inner * 0.5, Math.PI / 2, -2.4, 0.58, 0.7, 1, 3);
      f.junctions.push(...outer, ...mid);
      satellites(3, -Math.PI / 2, 1, "ring", outer);
      break;
    }
    case "frost": {
      ring(inner, 0.2, 0.34, -0.8, -1, 2, 1);
      ring(R + 2, 0.26, 0.44, 0.5, 1, 1, 0, true);
      glyphs(style.glyphs, -0.4, 0.3, 0.5);
      // A hexagon on the inner ring, and a snowflake inside it: six spokes,
      // each with a pair of branches.
      const hex = polygon(6, inner, -Math.PI / 2, -0.6, 0.5, 0.66);
      const mid = vert(0, 0, -0.6, true);
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k * TAU) / 6, t = 0.56 + k * 0.02;
        const tip = vert(inner * 0.95, a, -0.6, true), fork = vert(inner * 0.55, a, -0.6, true);
        edge(mid, tip, t, t + 0.1, 3);
        const s = inner * 0.3;
        for (const side of [-1, 1]) {
          const fx = Math.cos(a) * inner * 0.55 + Math.cos(a + side * Math.PI / 3) * s, fy = Math.sin(a) * inner * 0.55 + Math.sin(a + side * Math.PI / 3) * s;
          edge(fork, vert(Math.hypot(fx, fy), Math.atan2(fy, fx), -0.6, true), t + 0.06, t + 0.14, 2, false, false);
        }
      }
      f.junctions.push(...hex);
      satellites(6, -Math.PI / 2 + Math.PI / 6, 0.6, "crystal", hex);
      break;
    }
    case "lightning": {
      ring(inner, 0.2, 0.3, -1.4, -1, 1, 1);
      glyphs(style.glyphs, 0.9, 0.3, 0.5);
      // A pentagram of jagged strokes, its corners tied to sparks on the
      // outer ring by more of them.
      const star = polygon(5, Math.round(inner * 1.1), -Math.PI / 2, -1.2, 0.5, 0.68, 2, 3, true);
      f.junctions.push(...star);
      satellites(5, -Math.PI / 2 + Math.PI / 5, 1, "plus", star, true);
      break;
    }
    case "sigil": {
      ring(inner, 0.2, 0.32, -1, -1, 2, 1);
      ring(Math.max(2, Math.round(inner * 0.5)), 0.4, 0.5, 1.5, 1, 0, 2);
      ring(R + 2, 0.26, 0.44, -0.4, -1, 2, 0, true);
      glyphs(style.glyphs, -0.6, 0.3, 0.5);
      // Two squares crossing into an octagram, turning opposite ways, with
      // a small hexagram at their heart.
      const a = polygon(4, inner, -Math.PI / 2, 1, 0.5, 0.62);
      const b = polygon(4, inner, -Math.PI / 4, -1, 0.54, 0.66);
      f.junctions.push(...a, ...b);
      satellites(4, -Math.PI / 4, 1, "ring", b);
      for (let k = 0; k < 4; k++) edge(a[k], b[k], 0.68 + k * 0.02, 0.76 + k * 0.02, 0, false, true);
      break;
    }
  }
  return f;
}
