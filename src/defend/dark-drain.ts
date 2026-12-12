/** Presentation-only crowd estimate. Fixed board buckets and a small reusable
 * alpha field; no pairwise enemy queries, scene copies, filters or readbacks. */
import { ENEMIES } from "./catalog.ts";
import { CELLS_W, CELLS_H } from "./grid.ts";
import type { DefendSim, Enemy } from "./sim.ts";
import { cellPieces } from "./paint-box.ts";

export const DARK_DRAIN = { bucket: 4, samples: 2, threshold: 10, full: 60, radius: 7, interval: 100, onset: .22 } as const;
export const DARK_GLOW = { rgb: [212, 58, 6], opacity: .32, radius: 2.5 } as const;
const COLS = Math.ceil(CELLS_W / DARK_DRAIN.bucket), ROWS = Math.ceil(CELLS_H / DARK_DRAIN.bucket);
export const DRAIN_W = CELLS_W * DARK_DRAIN.samples, DRAIN_H = CELLS_H * DARK_DRAIN.samples;
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Stable radial falloff, including an exactly transparent outer edge. */
export function drainFalloff(distance: number, radius: number) {
  return smooth(Math.max(0, Math.min(1, (1 - distance / radius) / .92)));
}

// Lookup by normalized squared distance: no square roots in the field loop.
const FALLOFF = Float32Array.from({ length: 1025 }, (_, i) => drainFalloff(Math.sqrt(i / 1024), 1));

type Bounds = { x: number; y: number; w: number; h: number };

export class DarkDensity {
  readonly field = new Float32Array(DRAIN_W * DRAIN_H);
  readonly glow = new Float32Array(DRAIN_W * DRAIN_H);
  private counts = new Uint32Array(COLS * ROWS);
  private xs = new Float64Array(COLS * ROWS);
  private ys = new Float64Array(COLS * ROWS);
  bounds: Bounds | null = null;
  glowBounds: Bounds | null = null;
  active = false;
  glowing = false;

  update(enemies: readonly Enemy[]) {
    const { counts, xs, ys, field, glow } = this;
    counts.fill(0); xs.fill(0); ys.fill(0); field.fill(0); glow.fill(0); this.bounds = this.glowBounds = null; this.active = this.glowing = false;
    for (const e of enemies) {
      if (e.hp <= 0 || e.raidProxy || e.fortressPart || ENEMIES[e.kind].faction !== "darkOne") continue;
      if (!(e.x >= 0 && e.x < CELLS_W && e.y >= 0 && e.y < CELLS_H)) continue;
      const i = Math.floor(e.y / DARK_DRAIN.bucket) * COLS + Math.floor(e.x / DARK_DRAIN.bucket);
      counts[i]++; xs[i] += e.x; ys[i] += e.y;
    }
    for (let by = 0; by < ROWS; by++) for (let bx = 0; bx < COLS; bx++) {
      if (!counts[by * COLS + bx]) continue;
      // A local 3 x 3 neighborhood crosses bucket boundaries. Each occupied
      // bucket emits once at its own centroid; max blending prevents seams and
      // overlapping weak groups from unexpectedly becoming fully gray.
      let count = 0;
      for (let y = Math.max(0, by - 1); y <= Math.min(ROWS - 1, by + 1); y++)
        for (let x = Math.max(0, bx - 1); x <= Math.min(COLS - 1, bx + 1); x++) count += counts[y * COLS + x];
      const i = by * COLS + bx, cx = xs[i] / counts[i], cy = ys[i] / counts[i];
      // A visible onset, then a gently easing rise; the previous 1/51 onset
      // was almost imperceptible in the opening wave's already muted forest.
      const progress = Math.min(1, Math.max(0, (count - DARK_DRAIN.threshold) / (DARK_DRAIN.full - DARK_DRAIN.threshold)));
      if (count >= DARK_DRAIN.threshold) {
        const strength = DARK_DRAIN.onset + (1 - DARK_DRAIN.onset) * Math.sqrt(progress);
        this.emit(field, cx, cy, DARK_DRAIN.radius + 3 * strength, strength);
        this.active = true;
      }
      // Even one dark enemy has a quiet night halo. Crowds merge through the
      // same bounded max-blended field, rather than stacking per-unit lights.
      const heat = Math.min(1, Math.sqrt(count / DARK_DRAIN.full));
      this.emit(glow, cx, cy, DARK_GLOW.radius + 3 * heat, .12 + .88 * heat);
      this.glowing = true;
    }
    return this.active;
  }

  private emit(field: Float32Array, cx: number, cy: number, radius: number, strength: number) {
    const left = Math.max(0, Math.floor((cx - radius) * DARK_DRAIN.samples));
    const right = Math.min(DRAIN_W - 1, Math.ceil((cx + radius) * DARK_DRAIN.samples));
    const top = Math.max(0, Math.floor((cy - radius) * DARK_DRAIN.samples));
    const bottom = Math.min(DRAIN_H - 1, Math.ceil((cy + radius) * DARK_DRAIN.samples));
    // Include interpolation's edge texel. Clip compositing to the affected
    // world region so a small group does not require a full-viewport blend.
    const x = Math.max(0, left - 1) / DARK_DRAIN.samples, y = Math.max(0, top - 1) / DARK_DRAIN.samples;
    const rightEdge = Math.min(DRAIN_W, right + 2) / DARK_DRAIN.samples;
    const bottomEdge = Math.min(DRAIN_H, bottom + 2) / DARK_DRAIN.samples;
    const key = field === this.glow ? "glowBounds" : "bounds", old = this[key];
    if (old) {
      const r = Math.max(rightEdge, old.x + old.w), b = Math.max(bottomEdge, old.y + old.h);
      old.x = Math.min(x, old.x); old.y = Math.min(y, old.y); old.w = r - old.x; old.h = b - old.y;
    } else this[key] = { x, y, w: rightEdge - x, h: bottomEdge - y };
    const scale = 1024 / (radius * radius);
    for (let y = top; y <= bottom; y++) {
      const dy = (y + .5) / DARK_DRAIN.samples - cy, row = y * DRAIN_W;
      for (let x = left; x <= right; x++) {
        const dx = (x + .5) / DARK_DRAIN.samples - cx;
        const lookup = Math.floor((dx * dx + dy * dy) * scale);
        if (lookup >= FALLOFF.length) continue;
        const value = strength * FALLOFF[lookup], index = row + x;
        if (value > field[index]) field[index] = value;
      }
    }
  }
}

/** One drain layer's smoothed upscale, drawn under its clip exactly as the
 * mask used to receive it but only out to its screen box's far corner, and the 32 px
 * cells of that box the upscale can reach. Both are made again when the field,
 * the view or the canvas size changes; each frame copies the pieces 1:1. */
type PieceCache = { canvas: HTMLCanvasElement | null; key: string; version: number; x: number; y: number; w: number; h: number; pieces: Bounds[] };

/** Screen cells for the drain's pieces; field blocks of `BLOCK` texels. */
const CELL = 32, BLOCK = 4;

/** Saturation blending drains chroma while preserving luminosity and tonal
 * contrast. A separate dim orange halo is gated by the renderer's night.
 * UI/inspection overlays are painted afterward. */
export class DarkDrain {
  readonly density = new DarkDensity();
  private canvas: HTMLCanvasElement | null = null;
  private glowCanvas: HTMLCanvasElement | null = null;
  private drainCells: PieceCache = { canvas: null, key: "", version: 0, x: 0, y: 0, w: 0, h: 0, pieces: [] };
  private glowCells: PieceCache = { canvas: null, key: "", version: 0, x: 0, y: 0, w: 0, h: 0, pieces: [] };
  /** Shared by both layers, sized to the largest screen box seen (grow only). */
  private mask: HTMLCanvasElement | null = null;
  /** The mask's place on screen: its top-left (0, 0) is screen (`x`, `y`). */
  private maskHeld: Bounds | null = null;
  /** The mask's painted pieces, in its own pixels: only they are cleared next time. */
  private maskPieces: Bounds[] = [];
  private cells: Uint8Array = new Uint8Array(0);
  private pixels: ImageData | null = null;
  private sim: DefendSim | null = null;
  private sampled = -Infinity;
  private time = -Infinity;

  /** Called before combat is painted, so the renderer knows whether to keep
   * its unit/shot alpha. Paused frames reuse both density and raster storage. */
  prepare(sim: DefendSim | null, now: number, night = 0) {
    if (!sim) { this.sim = null; this.density.active = this.density.glowing = false; return false; }
    if (sim !== this.sim || now < this.sampled || now - this.sampled >= DARK_DRAIN.interval && sim.time !== this.time) {
      this.sim = sim; this.sampled = now; this.time = sim.time;
      this.density.update(sim.enemies);
      if (this.density.active) { this.canvas = this.raster(this.canvas, this.density.field, [128, 128, 128]); this.drainCells.version++; }
      if (this.density.glowing) { this.glowCanvas = this.raster(this.glowCanvas, this.density.glow, DARK_GLOW.rgb); this.glowCells.version++; }
    }
    return this.density.active || night > 0 && this.density.glowing;
  }

  private raster(canvas: HTMLCanvasElement | null, field: Float32Array, rgb: readonly number[]) {
    canvas ??= Object.assign(document.createElement("canvas"), { width: DRAIN_W, height: DRAIN_H });
    const off = canvas.getContext("2d")!;
    this.pixels ??= off.createImageData(DRAIN_W, DRAIN_H);
    const d = this.pixels.data;
    for (let i = 0; i < field.length; i++) {
      d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2];
      d[i * 4 + 3] = Math.round(field[i] * 255);
    }
    off.putImageData(this.pixels, 0, 0);
    return canvas;
  }

  /** Keep the existing canopy/structure draw order. Remove actual combat
   * sprite alpha from the effect mask, never from the scenery itself. No
   * scene snapshot, pixel readback, filter or per-enemy light is involved. */
  private protectedMask(c: CanvasRenderingContext2D, px: number, source: HTMLCanvasElement, field: Float32Array, cells: PieceCache, bounds: Bounds, actors: HTMLCanvasElement) {
    const W = c.canvas.width, H = c.canvas.height;
    // Everything below is clipped to `bounds`: its screen box, padded.
    const m = c.getTransform(), xs: number[] = [], ys: number[] = [];
    for (const [u, v] of [[bounds.x, bounds.y], [bounds.x + bounds.w, bounds.y], [bounds.x, bounds.y + bounds.h], [bounds.x + bounds.w, bounds.y + bounds.h]]) {
      xs.push(m.a * u * px + m.c * v * px + m.e); ys.push(m.b * u * px + m.d * v * px + m.f);
    }
    const hx = Math.max(0, Math.floor(Math.min(...xs)) - 2), hy = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    let h: Bounds = { x: hx, y: hy, w: Math.min(W, Math.ceil(Math.max(...xs)) + 2) - hx, h: Math.min(H, Math.ceil(Math.max(...ys)) + 2) - hy };
    if (!(h.w > 0 && h.h > 0)) h = { x: 0, y: 0, w: W, h: H };
    const key = `${cells.version}|${m.a},${m.b},${m.c},${m.d},${m.e},${m.f}|${px}|${W}x${H}`;
    if (key !== cells.key || !cells.canvas) {
      cells.key = key;
      // The canvas keeps screen coordinates up to the box's far corner: a
      // shifted draw rounds its sample positions differently (seen at zoom 1).
      const cw = h.x + h.w, ch = h.y + h.h;
      if (!cells.canvas || cells.canvas.width < cw || cells.canvas.height < ch) {
        cells.canvas ??= document.createElement("canvas");
        cells.canvas.width = Math.max(cells.canvas.width, cw); cells.canvas.height = Math.max(cells.canvas.height, ch);
      } else cells.canvas.getContext("2d")!.clearRect(cells.x, cells.y, cells.w, cells.h);
      // The same clipped, smoothed draw the full-screen mask used to get.
      // Never clip this draw further, or cache it without its clip: either
      // changes how the upscale is sampled (seen at zoom 1 and 2.47).
      const u = cells.canvas.getContext("2d")!;
      u.save(); u.globalCompositeOperation = "source-over"; u.imageSmoothingEnabled = true;
      u.setTransform(m); this.clip(u, px, bounds);
      u.drawImage(source, 0, 0, CELLS_W * px, CELLS_H * px); u.restore();
      cells.x = h.x; cells.y = h.y; cells.w = h.w; cells.h = h.h;
      cells.pieces = this.fieldPieces(m, px, field, h, W, H);
    }
    this.mask ??= document.createElement("canvas");
    const off = this.mask.getContext("2d")!;
    off.setTransform(1, 0, 0, 1, 0, 0);
    if (this.mask.width < h.w || this.mask.height < h.h) {
      this.mask.width = Math.max(this.mask.width, h.w); this.mask.height = Math.max(this.mask.height, h.h);
    } else for (const p of this.maskPieces) off.clearRect(p.x, p.y, p.w, p.h);
    this.maskHeld = h;
    // Outside the pieces the upscale is exactly transparent: every field
    // texel its filter reaches there is zero.
    const pieces: Bounds[] = this.maskPieces = [];
    for (const p of cells.pieces) pieces.push({ x: p.x - h.x, y: p.y - h.y, w: p.w, h: p.h });
    off.globalCompositeOperation = "source-over"; off.imageSmoothingEnabled = true;
    for (const p of pieces) off.drawImage(cells.canvas, p.x + h.x, p.y + h.y, p.w, p.h, p.x, p.y, p.w, p.h);
    off.globalCompositeOperation = "destination-out";
    for (const p of pieces) off.drawImage(actors, p.x + h.x, p.y + h.y, p.w, p.h, p.x, p.y, p.w, p.h);
    off.globalCompositeOperation = "source-over";
    return this.mask;
  }

  /** Screen pieces (32 px cells) inside `h` that the upscaled `field` can
   * reach: each block with any texel `raster` keeps (alpha 1 or more), padded by two texels for the
   * filter and two pixels for rounding. */
  private fieldPieces(m: DOMMatrix, px: number, field: Float32Array, h: Bounds, W: number, H: number) {
    const cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL);
    if (this.cells.length < cols * rows) this.cells = new Uint8Array(cols * rows); else this.cells.fill(0, 0, cols * rows);
    const on = this.cells, t = px / DARK_DRAIN.samples;
    for (let by = 0; by < DRAIN_H; by += BLOCK) for (let bx = 0; bx < DRAIN_W; bx += BLOCK) {
      let any = false;
      for (let y = by; y < by + BLOCK && y < DRAIN_H && !any; y++)
        for (let x = bx, row = y * DRAIN_W; x < bx + BLOCK && x < DRAIN_W; x++) if (field[row + x] * 255 >= .5) { any = true; break; }
      if (!any) continue;
      const u0 = (bx - 2) * t, v0 = (by - 2) * t, u1 = (bx + BLOCK + 2) * t, v1 = (by + BLOCK + 2) * t;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
        const sx = m.a * u + m.c * v + m.e, sy = m.b * u + m.d * v + m.f;
        if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
      }
      const c0 = Math.max(0, Math.floor((x0 - 2) / CELL)), c1 = Math.min(cols - 1, Math.floor((x1 + 2) / CELL));
      const r0 = Math.max(0, Math.floor((y0 - 2) / CELL)), r1 = Math.min(rows - 1, Math.floor((y1 + 2) / CELL));
      for (let r = r0; r <= r1; r++) on.fill(1, r * cols + c0, r * cols + c1 + 1);
    }
    return cellPieces(on, cols, rows, CELL, h);
  }

  private clip(c: CanvasRenderingContext2D, px: number, b: Bounds) {
    c.beginPath(); c.rect(b.x * px, b.y * px, b.w * px, b.h * px); c.clip();
  }

  draw(c: CanvasRenderingContext2D, px: number, sim: DefendSim | null, now: number, night = 0, actors?: HTMLCanvasElement | null) {
    if (!this.prepare(sim, now, night)) return;
    const paint = (source: HTMLCanvasElement, field: Float32Array, cells: PieceCache, operation: GlobalCompositeOperation, bounds: Bounds, alpha = 1) => {
      const mask = actors ? this.protectedMask(c, px, source, field, cells, bounds, actors) : null;
      c.save(); this.clip(c, px, bounds);
      if (mask) c.setTransform(1, 0, 0, 1, 0, 0);
      c.imageSmoothingEnabled = true; c.globalCompositeOperation = operation; c.globalAlpha *= alpha;
      if (mask) { const h = this.maskHeld!; for (const p of this.maskPieces) c.drawImage(mask, p.x, p.y, p.w, p.h, p.x + h.x, p.y + h.y, p.w, p.h); }
      else c.drawImage(source, 0, 0, CELLS_W * px, CELLS_H * px);
      c.restore();
    };
    if (this.density.active && this.canvas && this.density.bounds)
      paint(this.canvas, this.density.field, this.drainCells, "saturation", this.density.bounds);
    // By day the night halo's upscale is let go, so it holds no memory.
    if (!(night > 0) && this.glowCells.canvas) { this.glowCells.canvas.width = this.glowCells.canvas.height = 0; this.glowCells.canvas = null; this.glowCells.key = ""; }
    if (night > 0 && this.density.glowing && this.glowCanvas && this.density.glowBounds)
      paint(this.glowCanvas, this.density.glow, this.glowCells, "source-over", this.density.glowBounds, Math.min(1, night) * DARK_GLOW.opacity);
  }
}
