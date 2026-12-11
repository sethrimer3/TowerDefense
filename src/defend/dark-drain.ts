/** Presentation-only crowd estimate. Fixed board buckets and a small reusable
 * alpha field; no pairwise enemy queries, scene copies, filters or readbacks. */
import { ENEMIES } from "./catalog.ts";
import { CELLS_W, CELLS_H } from "./grid.ts";
import { cellPieces } from "./paint-box.ts";
import type { DefendSim, Enemy } from "./sim.ts";

export const DARK_DRAIN = { bucket: 4, samples: 2, threshold: 10, full: 60, radius: 7, interval: 100, onset: .22 } as const;
export const DARK_GLOW = { rgb: [212, 58, 6], opacity: .32, radius: 2.5 } as const;
const COLS = Math.ceil(CELLS_W / DARK_DRAIN.bucket), ROWS = Math.ceil(CELLS_H / DARK_DRAIN.bucket);
export const DRAIN_W = CELLS_W * DARK_DRAIN.samples, DRAIN_H = CELLS_H * DARK_DRAIN.samples;
const SCREEN_CELL = 32;
const FIELD_BLOCK = 4;
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Stable radial falloff, including an exactly transparent outer edge. */
export function drainFalloff(distance: number, radius: number) {
  return smooth(Math.max(0, Math.min(1, (1 - distance / radius) / .92)));
}

// Lookup by normalized squared distance: no square roots in the field loop.
const FALLOFF = Float32Array.from({ length: 1025 }, (_, i) => drainFalloff(Math.sqrt(i / 1024), 1));

type Bounds = { x: number; y: number; w: number; h: number };

type LayerCache = {
  up: HTMLCanvasElement;
  upHeld: Bounds | null;
  upBuild: number;
  upVer: number;
  upPx: number;
  upW: number;
  upH: number;
  ma: number; mb: number; mc: number; md: number; me: number; mf: number;
  pieces: readonly Bounds[];
  mask: HTMLCanvasElement;
  maskHeld: readonly Bounds[];
  maskBuild: number;
  maskActors: HTMLCanvasElement | null;
  maskActorsVer: number;
};

function makeLayerCache(): LayerCache {
  return {
    up: document.createElement("canvas"),
    upHeld: null,
    upBuild: 0,
    upVer: -1,
    upPx: 0,
    upW: 0,
    upH: 0,
    ma: 0, mb: 0, mc: 0, md: 0, me: 0, mf: 0,
    pieces: [],
    mask: document.createElement("canvas"),
    maskHeld: [],
    maskBuild: -1,
    maskActors: null,
    maskActorsVer: -1,
  };
}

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

/** Saturation blending drains chroma while preserving luminosity and tonal
 * contrast. A separate dim orange halo is gated by the renderer's night.
 * UI/inspection overlays are painted afterward. */
export class DarkDrain {
  readonly density = new DarkDensity();
  private canvas: HTMLCanvasElement | null = null;
  private glowCanvas: HTMLCanvasElement | null = null;
  private drainLayer: LayerCache | null = null;
  private glowLayer: LayerCache | null = null;
  private screenGrid = new Uint8Array(0);
  private pixels: ImageData | null = null;
  private sim: DefendSim | null = null;
  private sampled = -Infinity;
  private time = -Infinity;
  private version = 0;

  /** Called before combat is painted, so the renderer knows whether to keep
   * its unit/shot alpha. Paused frames reuse both density and raster storage. */
  prepare(sim: DefendSim | null, now: number, night = 0) {
    if (!sim) { this.sim = null; this.density.active = this.density.glowing = false; return false; }
    if (sim !== this.sim || now < this.sampled || now - this.sampled >= DARK_DRAIN.interval && sim.time !== this.time) {
      this.sim = sim; this.sampled = now; this.time = sim.time;
      this.density.update(sim.enemies);
      if (this.density.active) this.canvas = this.raster(this.canvas, this.density.field, [128, 128, 128]);
      if (this.density.glowing) this.glowCanvas = this.raster(this.glowCanvas, this.density.glow, DARK_GLOW.rgb);
      this.version++;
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

  private screenBox(m: DOMMatrixReadOnly, px: number, bounds: Bounds, cw: number, ch: number): Bounds | null {
    const x0 = bounds.x * px, y0 = bounds.y * px, x1 = (bounds.x + bounds.w) * px, y1 = (bounds.y + bounds.h) * px;
    const p0x = m.a * x0 + m.c * y0 + m.e, p0y = m.b * x0 + m.d * y0 + m.f;
    const p1x = m.a * x1 + m.c * y0 + m.e, p1y = m.b * x1 + m.d * y0 + m.f;
    const p2x = m.a * x0 + m.c * y1 + m.e, p2y = m.b * x0 + m.d * y1 + m.f;
    const p3x = m.a * x1 + m.c * y1 + m.e, p3y = m.b * x1 + m.d * y1 + m.f;
    const hx = Math.max(0, Math.floor(Math.min(p0x, p1x, p2x, p3x)) - 2);
    const hy = Math.max(0, Math.floor(Math.min(p0y, p1y, p2y, p3y)) - 2);
    const hw = Math.min(cw, Math.ceil(Math.max(p0x, p1x, p2x, p3x)) + 2) - hx;
    const hh = Math.min(ch, Math.ceil(Math.max(p0y, p1y, p2y, p3y)) + 2) - hy;
    return hw > 0 && hh > 0 ? { x: hx, y: hy, w: hw, h: hh } : null;
  }

  /** Disjoint 32-screen-px pieces covering every non-zero texel of `field`
   * (padded by 2 field texels for smooth upscaling support) clamped to `h`. */
  private fieldPieces(field: Float32Array, bounds: Bounds, m: DOMMatrixReadOnly, px: number, h: Bounds, cw: number, ch: number): readonly Bounds[] {
    if (m.b !== 0 || m.c !== 0 || !m.a || !m.d) return [h];
    const sCols = Math.ceil(cw / SCREEN_CELL), sRows = Math.ceil(ch / SCREEN_CELL);
    if (this.screenGrid.length < sCols * sRows) this.screenGrid = new Uint8Array(sCols * sRows);
    const sg = this.screenGrid;
    sg.fill(0, 0, sCols * sRows);
    const sx = (m.a * px) / DARK_DRAIN.samples, sy = (m.d * px) / DARK_DRAIN.samples;
    const bx0 = Math.max(0, Math.floor(bounds.x * DARK_DRAIN.samples / FIELD_BLOCK) * FIELD_BLOCK);
    const by0 = Math.max(0, Math.floor(bounds.y * DARK_DRAIN.samples / FIELD_BLOCK) * FIELD_BLOCK);
    const bx1 = Math.min(DRAIN_W, Math.ceil((bounds.x + bounds.w) * DARK_DRAIN.samples));
    const by1 = Math.min(DRAIN_H, Math.ceil((bounds.y + bounds.h) * DARK_DRAIN.samples));
    const hx1 = h.x + h.w, hy1 = h.y + h.h;
    let any = false;
    for (let fy = by0; fy < by1; fy += FIELD_BLOCK) {
      const fyEnd = Math.min(DRAIN_H, fy + FIELD_BLOCK);
      const q0 = (fy - 2) * sy + m.f, q1 = (fyEnd + 2) * sy + m.f;
      const y0 = Math.max(h.y, Math.floor(q0 < q1 ? q0 : q1) - 2);
      const y1 = Math.min(hy1, Math.ceil(q0 > q1 ? q0 : q1) + 2);
      if (y1 <= y0) continue;
      const r0 = Math.floor(y0 / SCREEN_CELL), r1 = Math.floor((y1 - 1) / SCREEN_CELL);
      for (let fx = bx0; fx < bx1; fx += FIELD_BLOCK) {
        const fxEnd = Math.min(DRAIN_W, fx + FIELD_BLOCK);
        let on = false;
        for (let y = fy; y < fyEnd && !on; y++) {
          const row = y * DRAIN_W;
          for (let x = fx; x < fxEnd; x++) if (field[row + x] > 0) { on = true; break; }
        }
        if (!on) continue;
        const p0 = (fx - 2) * sx + m.e, p1 = (fxEnd + 2) * sx + m.e;
        const x0 = Math.max(h.x, Math.floor(p0 < p1 ? p0 : p1) - 2);
        const x1 = Math.min(hx1, Math.ceil(p0 > p1 ? p0 : p1) + 2);
        if (x1 <= x0) continue;
        any = true;
        const c0 = Math.floor(x0 / SCREEN_CELL), c1 = Math.floor((x1 - 1) / SCREEN_CELL);
        for (let r = r0; r <= r1; r++) sg.fill(1, r * sCols + c0, r * sCols + c1 + 1);
      }
    }
    return any ? cellPieces(sg, sCols, sRows, SCREEN_CELL, h) : [];
  }

  /** Keep the existing canopy/structure draw order. Remove actual combat
   * sprite alpha from the effect mask, never from the scenery itself. No
   * scene snapshot, pixel readback, filter or per-enemy light is involved. */
  private protectedLayer(
    layer: LayerCache, c: CanvasRenderingContext2D, px: number, source: HTMLCanvasElement,
    field: Float32Array, bounds: Bounds, actors: HTMLCanvasElement,
    actorsVersion?: number, actorsBounds?: Bounds | null,
  ): readonly Bounds[] {
    const cw = c.canvas.width, ch = c.canvas.height, m = c.getTransform();
    const h = this.screenBox(m, px, bounds, cw, ch);
    if (!h) return [];

    // 1. Cached smooth upscale of the 192x192 field (rebuilt only when density
    //    or camera transform changes — 1 in 3 frames at 30 Hz, 1 in 6 at 60 Hz).
    const upHit = layer.upVer === this.version && layer.upPx === px && layer.upW === cw && layer.upH === ch
      && layer.ma === m.a && layer.mb === m.b && layer.mc === m.c && layer.md === m.d && layer.me === m.e && layer.mf === m.f;
    if (!upHit) {
      const uCtx = layer.up.getContext("2d")!;
      uCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (layer.up.width !== cw || layer.up.height !== ch) {
        layer.up.width = cw; layer.up.height = ch;
      } else if (layer.upHeld) {
        uCtx.clearRect(layer.upHeld.x, layer.upHeld.y, layer.upHeld.w, layer.upHeld.h);
      }
      uCtx.globalCompositeOperation = "source-over"; uCtx.imageSmoothingEnabled = true;
      uCtx.save(); uCtx.setTransform(m); this.clip(uCtx, px, bounds);
      uCtx.drawImage(source, 0, 0, CELLS_W * px, CELLS_H * px);
      uCtx.restore();
      layer.upHeld = h;
      layer.upVer = this.version; layer.upPx = px; layer.upW = cw; layer.upH = ch;
      layer.ma = m.a; layer.mb = m.b; layer.mc = m.c; layer.md = m.d; layer.me = m.e; layer.mf = m.f;
      layer.pieces = this.fieldPieces(field, bounds, m, px, h, cw, ch);
      layer.upBuild++;
    }

    const pieces = layer.pieces;
    if (!pieces.length) return pieces;

    // 2. Cached actors-subtracted mask (reused completely on paused / 60 Hz odd
    //    frames where combatLayer hits and actors did not change).
    const maskHit = actorsVersion !== undefined && layer.maskBuild === layer.upBuild
      && layer.maskActors === actors && layer.maskActorsVer === actorsVersion
      && layer.mask.width === cw && layer.mask.height === ch;
    if (!maskHit) {
      const mCtx = layer.mask.getContext("2d")!;
      mCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (layer.mask.width !== cw || layer.mask.height !== ch) {
        layer.mask.width = cw; layer.mask.height = ch;
      } else {
        for (let i = 0; i < layer.maskHeld.length; i++) {
          const b = layer.maskHeld[i];
          mCtx.clearRect(b.x, b.y, b.w, b.h);
        }
      }
      mCtx.globalCompositeOperation = "source-over"; mCtx.imageSmoothingEnabled = false;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        mCtx.drawImage(layer.up, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      }
      if (actorsBounds !== null) {
        mCtx.globalCompositeOperation = "destination-out";
        if (actorsBounds) {
          const ax0 = actorsBounds.x, ay0 = actorsBounds.y, ax1 = ax0 + actorsBounds.w, ay1 = ay0 + actorsBounds.h;
          for (let i = 0; i < pieces.length; i++) {
            const p = pieces[i];
            const ix0 = p.x > ax0 ? p.x : ax0, iy0 = p.y > ay0 ? p.y : ay0;
            const ix1 = p.x + p.w < ax1 ? p.x + p.w : ax1, iy1 = p.y + p.h < ay1 ? p.y + p.h : ay1;
            if (ix1 > ix0 && iy1 > iy0) mCtx.drawImage(actors, ix0, iy0, ix1 - ix0, iy1 - iy0, ix0, iy0, ix1 - ix0, iy1 - iy0);
          }
        } else {
          for (let i = 0; i < pieces.length; i++) {
            const p = pieces[i];
            mCtx.drawImage(actors, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
          }
        }
        mCtx.globalCompositeOperation = "source-over";
      }
      layer.maskHeld = pieces;
      layer.maskBuild = layer.upBuild;
      layer.maskActors = actors;
      layer.maskActorsVer = actorsVersion ?? -1;
    }
    return pieces;
  }

  private clip(c: CanvasRenderingContext2D, px: number, b: Bounds) {
    c.beginPath(); c.rect(b.x * px, b.y * px, b.w * px, b.h * px); c.clip();
  }

  draw(
    c: CanvasRenderingContext2D, px: number, sim: DefendSim | null, now: number, night = 0,
    actors?: HTMLCanvasElement | null, actorsVersion?: number, actorsBounds?: Bounds | null,
  ) {
    if (!this.prepare(sim, now, night)) return;
    const paint = (
      source: HTMLCanvasElement, field: Float32Array, operation: GlobalCompositeOperation,
      bounds: Bounds, alpha: number, getLayer: () => LayerCache,
    ) => {
      if (!actors) {
        c.save(); this.clip(c, px, bounds);
        c.imageSmoothingEnabled = true; c.globalCompositeOperation = operation; c.globalAlpha *= alpha;
        c.drawImage(source, 0, 0, CELLS_W * px, CELLS_H * px);
        c.restore();
        return;
      }
      const layer = getLayer();
      const pieces = this.protectedLayer(layer, c, px, source, field, bounds, actors, actorsVersion, actorsBounds);
      if (!pieces.length) return;
      c.save(); this.clip(c, px, bounds);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.imageSmoothingEnabled = true; c.globalCompositeOperation = operation; c.globalAlpha *= alpha;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        c.drawImage(layer.mask, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      }
      c.restore();
    };
    if (this.density.active && this.canvas && this.density.bounds) {
      paint(this.canvas, this.density.field, "saturation", this.density.bounds, 1, () => (this.drainLayer ??= makeLayerCache()));
    }
    if (night > 0 && this.density.glowing && this.glowCanvas && this.density.glowBounds) {
      paint(this.glowCanvas, this.density.glow, "source-over", this.density.glowBounds, Math.min(1, night) * DARK_GLOW.opacity, () => (this.glowLayer ??= makeLayerCache()));
    }
  }
}

