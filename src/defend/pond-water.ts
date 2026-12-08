/** Life on the city's ponds, after the dungeon's pools. When it rains,
 * drops fall all over the open water, each a faint pixel ring that spreads
 * and fades; when it doesn't, ducks paddle about (`pond-ducks.ts`), now
 * and then leaving a ring of their own. The bank and the trees right by it
 * are mirrored into the water, wavering with a faint idle
 * shimmer and pushed about by every ring that passes.
 *
 * Everything keeps to the open water of the pixel-art ponds (`park-art.ts`)
 * and is drawn on their pixel grid. The mirror image is cut from the cached
 * city layer, flipped about each column's shoreline (only `REFLECTION.reach`
 * cells of it, fading out, so nothing further off shows), then copied back in
 * thin strips shifted by the ripples, tinted by the water and masked to
 * it: plain image copies, no pixel readback. Presentation only. */
import { CELLS_W, cellInBounds, cellIndex, defendRandom } from "./grid.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { POND, POND_WATER } from "./park-geometry.ts";
import { ART, openAt, parkArt, type ParkArt } from "./park-art.ts";
import { Ducks, type Walker } from "./pond-ducks.ts";
import { drawInRects, mergeRects, type Rect } from "./clip-rects.ts";

/** Rain rings: how long one spreads (s), how fast (cells a second), how
 * many fall a second on each cell of water, and how strongly they show. */
const RAIN = { life: 0.85, speed: 0.6, rate: 2.6, alpha: 0.5 };
/** A duck's ring: slower, wider and a little stronger, but rare. */
const WAKE = { life: 1.6, speed: 0.42, alpha: 0.34 };
/** Reflection tuning: opacity, how far the water tints it, how far (in
 * cells) the shimmer and the ripples push its strips around, and how far
 * up the bank it reaches (cells), fading out over the last `fade` of it. */
const REFLECTION = { alpha: 0.55, tint: 0.4, shimmer: 0.03, rippleShift: 0.05, rippleWidth: 0.2, reach: 1.5, fade: 0.5 };

/** A ring spreading from (x, y) since `t0` (s): rain's or a duck's. */
type Ring = { x: number; y: number; t0: number; kind: "rain" | "wake"; k: number };
type Wave = { x: number; y: number; r: number; fade: number };
/** One pond: its water cells, its bounding box in cells, and for each
 * column the row its open water starts (the mirror line). */
export type Pond = { cells: [number, number][]; x0: number; x1: number; y0: number; y1: number; shore: Map<number, number> };

export type WaterFrame = {
  c: CanvasRenderingContext2D;
  /** Canvas pixels per cell (the camera is already applied). */
  px: number;
  now: number;
  /** Rain falling on the city. */
  rain: boolean;
  cold?: boolean;
  thawedPonds?: ReadonlySet<number>;
  /** How far night has fallen (0..1): ducks sleep at night. */
  night: number;
  /** People and enemies on foot, whom the ducks keep away from. */
  walkers: readonly Walker[];
  reduceMotion: boolean;
  /** The cached city layer, at `layerScale` times the canvas resolution. */
  layer: HTMLCanvasElement;
  layerScale: number;
};

export class PondWater {
  private map: CityMap | null = null;
  private art: ParkArt | null = null;
  private ponds: Pond[] = [];
  private rings: Ring[] = [];
  readonly ducks = new Ducks();
  private rainDue = 0;
  private lastNow = 0;
  private rand = defendRandom("effects");
  private mask: HTMLCanvasElement | null = null;
  private mirror: HTMLCanvasElement | null = null;
  private out: HTMLCanvasElement | null = null;
  private maskKey = "";
  private builtAt = -Infinity;
  private builtKey = "";
  private tracks = new Map<number, { x: number; y: number; t: number }>();
  private frozen: HTMLCanvasElement | null = null;
  private thawCount = 0;
  /** Each pond's own box (merged where they meet) within the box round them all. */
  private rects: Rect[] = [];
  private rectsKey = "";

  sync(map: CityMap) {
    if (map === this.map && parkArt(map) === this.art) return;
    // Parks left alone by an edit share their art: the ducks swim on.
    if (this.map && this.art && parkArt(map) === this.art) { this.map = map; return; }
    this.map = map;
    this.art = parkArt(map);
    this.ponds = findPonds(map);
    this.ducks.sync(this.ponds, this.art, this.rand);
    this.rings = [];
    this.maskKey = "";
    this.builtKey = "";
    this.tracks.clear();
    this.frozen = null;
  }

  get pondCount() {
    return this.ponds.length;
  }

  draw(f: WaterFrame) {
    if (!this.ponds.length || !this.art || typeof document === "undefined") return;
    const t = f.now / 1000;
    const dt = this.lastNow ? Math.min(0.1, Math.max(0, t - this.lastNow)) : 0;
    this.lastNow = t;
    if (f.cold) {
      this.rings = []; this.tracks.clear();
      this.drawFrozen(f);
      return;
    }
    this.footsteps(f, t);
    this.rings = this.rings.filter((r) => t >= r.t0 && t - r.t0 < (r.kind === "rain" ? RAIN.life : WAKE.life));
    if (f.rain) this.rainOn(f, t);
    else this.rainDue = 0;
    // Ducks shelter from the rain; out in the dry they paddle about.
    if (!f.rain) this.ducks.update(dt, f, (x, y, k) => this.rings.push({ x, y, t0: t, kind: "wake", k }));
    const waves = f.reduceMotion ? [] : this.waves(t);
    this.drawReflections(f, t, waves);
    if (!f.reduceMotion) this.drawRings(f, t);
    if (!f.rain) this.ducks.draw(f.c, f.px, f.now, this.art);
  }

  private footsteps(f: WaterFrame, t: number) {
    const live = new Set<number>();
    for (const u of f.walkers) {
      if (u.id === undefined) continue;
      live.add(u.id);
      const old = this.tracks.get(u.id);
      if (old && t - old.t < .25) continue;
      if (!f.reduceMotion && old && Math.abs(u.x - old.x) + Math.abs(u.y - old.y) > .04 && openAt(this.art!, Math.floor(u.x * ART), Math.floor(u.y * ART)))
        this.rings.push({ x: u.x, y: u.y, t0: t, kind: "wake", k: 1 });
      this.tracks.set(u.id, { x: u.x, y: u.y, t });
    }
    for (const id of this.tracks.keys()) if (!live.has(id)) this.tracks.delete(id);
    if (this.rings.length > 220) this.rings.splice(0, this.rings.length - 220);
  }

  private drawFrozen(f: WaterFrame) {
    const count = f.thawedPonds?.size ?? 0;
    if (count !== this.thawCount) { this.thawCount = count; this.frozen = null; }
    if (!this.frozen) {
      const art = this.art!;
      this.frozen = document.createElement("canvas");
      this.frozen.width = art.width; this.frozen.height = art.open.length / art.width;
      const c = this.frozen.getContext("2d")!;
      for (let i = 0; i < art.open.length; i++) if (art.open[i]) {
        const x = i % art.width, y = Math.floor(i / art.width);
        if (f.thawedPonds?.has(cellIndex(Math.floor(x / ART), Math.floor(y / ART)))) continue;
        const edge = !openAt(art, x - 1, y) || !openAt(art, x, y - 1);
        c.fillStyle = edge || (x + Math.floor(y / 3)) % 37 === 0 ? "#d7eef3" : (Math.floor(x / 17) + Math.floor(y / 13)) % 3 ? "#86b9ce" : "#72a5bf";
        c.fillRect(x, y, 1, 1);
      }
    }
    f.c.save(); f.c.imageSmoothingEnabled = false;
    f.c.drawImage(this.frozen, 0, 0, this.frozen.width * f.px / ART, this.frozen.height * f.px / ART);
    f.c.restore();
  }

  // ── Rings ─────────────────────────────────────────────────────────────
  /** Rain all over the open water: a few drops a second on every cell. */
  private rainOn(f: WaterFrame, t: number) {
    if (f.reduceMotion) return;
    // Catch up at most a second (a hidden tab or a pause never floods the ponds).
    if (this.rainDue === 0 || this.rainDue > t + 1 || this.rainDue < t - 1) this.rainDue = t;
    const cells = this.ponds.reduce((n, p) => n + p.cells.length, 0);
    while (this.rainDue <= t) {
      this.rainDue += 1 / (cells * RAIN.rate);
      const pond = this.ponds[Math.floor(this.rand() * this.ponds.length)];
      const [cx, cy] = pond.cells[Math.floor(this.rand() * pond.cells.length)];
      const x = cx + this.rand(), y = cy + this.rand();
      if (!openAt(this.art!, Math.floor(x * ART), Math.floor(y * ART))) continue;
      this.rings.push({ x, y, t0: this.rainDue, kind: "rain", k: 0.6 + this.rand() * 0.4 });
      if (this.rings.length > 220) this.rings.shift();
    }
  }

  /** Every ring spreading right now: centre, radius and strength. */
  private waves(t: number): Wave[] {
    const out: Wave[] = [];
    for (const r of this.rings) {
      const kind = r.kind === "rain" ? RAIN : WAKE, age = t - r.t0;
      out.push({ x: r.x, y: r.y, r: age * kind.speed, fade: (1 - age / kind.life) * r.k * (r.kind === "rain" ? 0.5 : 1) });
    }
    return out.filter((w) => w.fade > 0);
  }

  /** Each ring as a flattened ring of art pixels, only on open water. */
  private drawRings(f: WaterFrame, t: number) {
    const { c, px } = f, s = px / ART;
    c.save();
    for (const r of this.rings) {
      const kind = r.kind === "rain" ? RAIN : WAKE, age = t - r.t0, fade = 1 - age / kind.life;
      const R = age * kind.speed * ART;
      c.fillStyle = `rgba(196,228,240,${(kind.alpha * fade * r.k).toFixed(3)})`;
      ringPixels(r.x * ART, r.y * ART, R, (x, y) => {
        if (openAt(this.art!, x, y)) c.fillRect(x * s, y * s, s, s);
      });
    }
    c.restore();
  }

  // ── Reflections ──────────────────────────────────────────────────────
  private drawReflections(f: WaterFrame, t: number, waves: Wave[]) {
    const { px } = f;
    const box = this.box(px);
    if (!box) return;
    const mask = this.ensureMask(f, box);
    // Redrawn at most 30 times a second while rings pass, ten times a second
    // for the idle shimmer, and not at all while nothing moves.
    const tick = f.reduceMotion ? 0 : Math.floor(t * 10);
    const key = `${box.key}|${f.layer.width}|${tick}`;
    if (key !== this.builtKey || (waves.length && f.now - this.builtAt >= 1000 / 30)) {
      this.builtKey = key;
      this.builtAt = f.now;
      this.paintMirror(f, box);
      this.compose(f, box, mask, f.reduceMotion ? 0 : tick / 10, waves);
    }
    // Only the ponds' own boxes hold any pixels: copy those, not the
    // whole span of the city between them.
    // Only the ponds' own boxes hold any pixels: the image is drawn whole,
    // as before, but clipped to them, skipping the city between.
    const c = f.c, out = this.out!;
    c.save();
    c.globalAlpha = REFLECTION.alpha;
    drawInRects(c, box.rects.map((r) => ({ x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h })), () => c.drawImage(out, box.x, box.y, box.w, box.h));
    c.restore();
  }

  /** The canvas-pixel box around every pond, whole pixels. */
  private box(px: number) {
    if (!this.ponds.length) return null;
    const x0 = Math.min(...this.ponds.map((p) => p.x0)) - 1, x1 = Math.max(...this.ponds.map((p) => p.x1)) + 2;
    const y0 = Math.min(...this.ponds.map((p) => p.y0)) - 1, y1 = Math.max(...this.ponds.map((p) => p.y1)) + 2;
    const x = Math.floor(x0 * px), y = Math.floor(y0 * px);
    const w = Math.ceil(x1 * px) - x, h = Math.ceil(y1 * px) - y;
    const key = `${x},${y},${w},${h}`;
    if (this.rectsKey !== `${key}|${px}`) {
      this.rectsKey = `${key}|${px}`;
      this.rects = pondRects(this.ponds, px, x, y);
      // Fresh rects: nothing outside them may linger in the buffers.
      this.mirror?.getContext("2d")!.clearRect(0, 0, this.mirror.width, this.mirror.height);
      this.out?.getContext("2d")!.clearRect(0, 0, this.out.width, this.out.height);
    }
    return { x, y, w, h, key, rects: this.rects };
  }

  /** Opaque where there is open water: the pixel art's own mask, cut to the box. */
  private ensureMask(f: WaterFrame, box: { x: number; y: number; w: number; h: number; key: string }) {
    if (!this.mask) this.mask = document.createElement("canvas");
    if (this.maskKey === box.key) return this.mask;
    this.maskKey = box.key;
    this.mask.width = box.w;
    this.mask.height = box.h;
    const m = this.mask.getContext("2d")!;
    m.imageSmoothingEnabled = false;
    const k = ART / f.px;
    if (this.art?.mask) m.drawImage(this.art.mask, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, box.w, box.h);
    return this.mask;
  }

  /** What stands above each column's shoreline, flipped down into the water. */
  private paintMirror(f: WaterFrame, box: { x: number; y: number; w: number; h: number; rects: Rect[] }) {
    const mirror = (this.mirror ??= document.createElement("canvas"));
    if (mirror.width !== box.w || mirror.height !== box.h) {
      mirror.width = box.w;
      mirror.height = box.h;
    }
    const m = mirror.getContext("2d")!, { px, layer, layerScale: k } = f;
    m.setTransform(1, 0, 0, 1, 0, 0);
    for (const r of box.rects) m.clearRect(r.x, r.y, r.w, r.h);
    m.imageSmoothingEnabled = false;
    const reach = REFLECTION.reach * px, fade = reachFade(m, reach, REFLECTION.fade);
    for (const pond of this.ponds)
      for (const [cx, top] of pond.shore) {
        // Mirror about the top of the open water in this column.
        const line = (top + 0.5 - POND.open * 0.9) * px;
        // Only what stands right by the water: the bank and its trees,
        // never the houses across the street.
        const depth = Math.min((pond.y1 + 1) * px - line, reach);
        const sx = Math.floor(cx * px), sw = Math.ceil((cx + 1) * px) - sx;
        const sy = Math.max(0, line - depth);
        const sh = line - sy;
        if (sh <= 0) continue;
        m.setTransform(1, 0, 0, -1, -box.x, 2 * line - box.y);
        m.drawImage(layer, sx * k, sy * k, sw * k, sh * k, sx, sy, sw, sh);
        // The trees stand apart from the city layer, over the walkers.
        const a = ART / px, trees = this.art?.canopies;
        if (trees) m.drawImage(trees, sx * a, sy * a, sw * a, sh * a, sx, sy, sw, sh);
        m.translate(0, line);
        m.globalCompositeOperation = "destination-out";
        m.fillStyle = fade;
        m.fillRect(sx, -sh, sw, sh);
        m.globalCompositeOperation = "source-over";
      }
    m.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The mirror copied back in thin rows, each shifted by the shimmer and
   * the rings passing through it, then tinted and masked to the water. */
  private compose(f: WaterFrame, box: { x: number; y: number; w: number; h: number; rects: Rect[] }, mask: HTMLCanvasElement, time: number, waves: Wave[]) {
    const out = (this.out ??= document.createElement("canvas"));
    if (out.width !== box.w || out.height !== box.h) {
      out.width = box.w;
      out.height = box.h;
    }
    const o = out.getContext("2d")!, { px } = f;
    o.globalCompositeOperation = "source-over";
    o.imageSmoothingEnabled = false;
    const strip = Math.max(1, Math.round(px / 8));
    // Each row's shift, on the strips of the whole box.
    const shifts = new Map<number, number>();
    const shiftAt = (y: number) => {
      let shift = shifts.get(y);
      if (shift !== undefined) return shift;
      const cy = (box.y + y + strip / 2) / px;
      shift = time ? Math.sin(time * 2.3 + cy * 5.1) * REFLECTION.shimmer + Math.sin(time * 3.7 + cy * 9.3) * REFLECTION.shimmer * 0.5 : 0;
      for (const w of waves) {
        const dy = Math.abs(cy - w.y);
        if (dy > w.r + REFLECTION.rippleWidth) continue;
        // A ring crosses this row where its circle does; push the row
        // sideways there, more the stronger the ring.
        const half = Math.sqrt(Math.max(0, w.r * w.r - dy * dy));
        const k = Math.max(0, 1 - Math.abs(dy - w.r) / REFLECTION.rippleWidth) + (half > 0 ? 0.3 : 0);
        shift += Math.sin((w.r - dy) * 18) * REFLECTION.rippleShift * w.fade * Math.min(1, k);
      }
      shifts.set(y, shift);
      return shift;
    };
    // Only the ponds' boxes, which never overlap: outside them the mirror
    // and the mask are empty.
    for (const r of box.rects) {
      o.save();
      o.beginPath();
      o.rect(r.x, r.y, r.w, r.h);
      o.clip();
      o.clearRect(r.x, r.y, r.w, r.h);
      // Rows shifted alike are copied together: the same 1:1 copies, fewer calls.
      let from = Math.floor(r.y / strip) * strip, dx = Math.round(shiftAt(from) * px);
      for (let y = from + strip; ; y += strip) {
        const next = y < r.y + r.h ? Math.round(shiftAt(y) * px) : NaN;
        if (next === dx) continue;
        o.drawImage(this.mirror!, 0, from, box.w, y - from, dx, from, box.w, y - from);
        if (Number.isNaN(next)) break;
        from = y;
        dx = next;
      }
      o.globalCompositeOperation = "source-atop";
      o.globalAlpha = REFLECTION.tint;
      o.fillStyle = POND_WATER;
      o.fillRect(r.x, r.y, r.w, r.h);
      o.globalAlpha = 1;
      o.globalCompositeOperation = "destination-in";
      o.drawImage(mask, 0, 0);
      o.restore();
    }
    o.globalCompositeOperation = "source-over";
  }

}

/** Each pond's box in canvas pixels (a cell round its water, as the box
 * round them all), relative to that box at (`ox`, `oy`), merged until none
 * overlap or come within a cell of another. */
export function pondRects(ponds: readonly Pond[], px: number, ox: number, oy: number): Rect[] {
  return mergeRects(ponds.map((p) => {
    const x = Math.floor((p.x0 - 1) * px), y = Math.floor((p.y0 - 1) * px);
    return { x: x - ox, y: y - oy, w: Math.ceil((p.x1 + 2) * px) - x, h: Math.ceil((p.y1 + 2) * px) - y };
  }), Math.ceil(px));
}

/** The city's ponds: each connected group of water cells. */
function findPonds(map: CityMap): Pond[] {
  const seen = new Set<number>(), ponds: Pond[] = [];
  for (let i = 0; i < map.type.length; i++) {
    if (map.type[i] !== CellType.WATER || seen.has(i)) continue;
    const cells: [number, number][] = [], queue = [i];
    seen.add(i);
    while (queue.length) {
      const j = queue.pop()!, x = j % CELLS_W, y = (j - x) / CELLS_W;
      cells.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!cellInBounds(nx, ny)) continue;
        const k = cellIndex(nx, ny);
        if (map.type[k] === CellType.WATER && !seen.has(k)) {
          seen.add(k);
          queue.push(k);
        }
      }
    }
    const shore = new Map<number, number>();
    for (const [x, y] of cells) shore.set(x, Math.min(shore.get(x) ?? Infinity, y));
    ponds.push({
      cells, shore,
      x0: Math.min(...cells.map((c) => c[0])), x1: Math.max(...cells.map((c) => c[0])),
      y0: Math.min(...cells.map((c) => c[1])), y1: Math.max(...cells.map((c) => c[1])),
    });
  }
  return ponds;
}

/** The art pixels of a ring centred (x, y) of radius `r` (art pixels),
 * flattened for the top-down view; a fresh one is a single pixel. */
function ringPixels(x: number, y: number, r: number, put: (x: number, y: number) => void) {
  if (r < 0.75) return put(Math.floor(x), Math.floor(y));
  const steps = Math.max(8, Math.ceil(r * 6));
  let lx = NaN, ly = NaN;
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * Math.PI * 2;
    const px = Math.floor(x + Math.cos(a) * r), py = Math.floor(y + Math.sin(a) * r * 0.62);
    if (px === lx && py === ly) continue;
    lx = px;
    ly = py;
    put(px, py);
  }
}

/** Erases a reflection toward the far end of its reach, in a few hard steps
 * so it stays pixel-crisp: drawn with the shoreline at 0 and the far end at
 * -`reach`, it leaves the near `1 - fade` of it whole. */
export function reachFade(c: CanvasRenderingContext2D, reach: number, fade: number) {
  const g = c.createLinearGradient(0, -reach, 0, 0), steps = 3;
  for (let i = 0; i < steps; i++) {
    const a = 1 - i / steps, from = (i * fade) / steps, to = ((i + 1) * fade) / steps;
    g.addColorStop(from, `rgba(0,0,0,${a})`);
    g.addColorStop(to, `rgba(0,0,0,${a})`);
  }
  g.addColorStop(fade, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  return g;
}
