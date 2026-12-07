/** Wind-blown grass for the city's parks, after the forest grass outside the
 * old Tower: each park cell carries a few clumps of pixel blades that sway in
 * the wind, bow under gusts rolling across the city (harder in the rain),
 * part around anyone walking through them, and wobble back after they pass.
 *
 * Blades are planned per cell from its position (presentation only: they
 * never change the city), kept clear of tree canopies, pond shores and the
 * park edges worn to bare dirt (`ground-art.ts`), and grow on the turf the
 * parks spread over the streets beside them too, so they don't stop short
 * at the park's cell edge; they are
 * written into one pixel buffer at `ART` pixels per cell covering the parks,
 * then drawn scaled up with smoothing off, so thousands of blades cost one
 * image copy. The buffer is rebuilt at most 30 times a second. */
import type { BlightTrail } from "./blight-trail.ts";
import { BLIGHT_TRAIL } from "./blight-trail.ts";
import { witherColor } from "./blight-art.ts";
import { CELLS_H, CELLS_W, cellInBounds, cellIndex, hash01 } from "./grid.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { hasTree, pondDisc, pondField, treeCanopy } from "./park-geometry.ts";
import { bareAt, groundArt, turfAt, type GroundArt } from "./ground-art.ts";
import { editedFrom, grow } from "./map-change.ts";
import { parkClimate, parkLook, parkLookKey, wetAt } from "./park-look.ts";
import { windInCell } from "./scenery-looks.ts";
import { mergeRects, type Rect } from "./clip-rects.ts";

/** Blade pixels per cell. */
const ART = 8;
export type Blade = { i: number; j: number; h: number; color: number; phase: number; flower: number; splay: number; dry?: boolean };
/** Dark root to bright tip, matched to the painted park grass. */
const COLORS = ["#2a4322", "#335226", "#3f652e", "#4d7837", "#5f8e46", "#76a85a"];
const FLOWERS = ["#e8d57a", "#e6e1d6", "#c96a5a", "#b7a3d6"];
const PALETTE = [...COLORS, ...FLOWERS];
/** The palette as little-endian RGBA words for the pixel buffer, then
 * again in shadow (`SHADOW` on). */
export const SHADOW = PALETTE.length;
export const PALETTE32 = Uint32Array.from([...PALETTE.map((hex) => [hex, 1] as const), ...PALETTE.map((hex) => [hex, 0.6] as const)], ([hex, k]) => {
  const v = parseInt(hex.slice(1), 16), r = Math.round((v >> 16) * k), g = Math.round(((v >> 8) & 0xff) * k), b = Math.round((v & 0xff) * k);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
});
export const DEAD_PALETTE32 = PALETTE32.map(witherColor);
/** A look's blades (`park-look.ts`) with the flowers, in the same layout
 * as `PALETTE32`: the oasis's dry sand grass, the tundra's frosted tufts,
 * the ashland's scorched stalks... */
const LOOK_PALETTES = new Map<readonly string[], Uint32Array>();
export function bladePalette(blades: readonly string[]) {
  let out = LOOK_PALETTES.get(blades);
  if (!out)
    LOOK_PALETTES.set(blades, (out = Uint32Array.from([...[...blades, ...FLOWERS].map((hex) => [hex, 1] as const), ...[...blades, ...FLOWERS].map((hex) => [hex, 0.6] as const)], ([hex, k]) => {
      const v = parseInt(hex.slice(1), 16), r = Math.round((v >> 16) * k), g = Math.round(((v >> 8) & 0xff) * k), b = Math.round((v & 0xff) * k);
      return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    })));
  return out;
}
/** Blade bend by height: CURVE[h][k] = (k / h)^1.5. */
export const CURVE = Array.from({ length: 8 }, (_, h) => Float32Array.from({ length: h + 1 }, (_, k) => (h ? Math.pow(k / h, 1.5) : 0)));
/** How hard the wind blows, in pixels of lean at a blade's tip. */
export const WIND = { calm: 0.8, cloud: 1.1, rain: 1.7 };

/** Someone standing or walking in the parks: position and size in cells. */
export type Walker = { x: number; y: number; size: number; id?: number };

export type GrassFrame = {
  c: CanvasRenderingContext2D;
  blight?: BlightTrail;
  /** Canvas pixels per cell (the camera is already applied). */
  px: number;
  now: number;
  dt: number;
  wind: keyof typeof WIND;
  walkers: readonly Walker[];
  reduceMotion: boolean;
};

export class ParkGrass {
  private map: CityMap | null = null;
  private look = "";
  private plans: (Blade[] | null)[] = [];
  private area: { x0: number; x1: number; y0: number; y1: number } | null = null;
  /** Recent disturbance per cell (0..1), for the wobble after someone passes. */
  private stir = new Map<number, number>();
  private buffer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; px: Uint32Array } | null = null;
  private builtAt = -Infinity;
  private blight: BlightTrail | undefined;
  private blightVersion = -1;
  /** The boxes round the parks' blades in the buffer (art pixels), and
   * which of its cells they cover: only they are copied into its canvas,
   * unless a blade leaned out of them. */
  private rects: Rect[] = [];
  private covered: Uint8Array = new Uint8Array(0);
  private coveredW = 0;
  /** Whether the next copy must be whole: the boxes are new, or a blade
   * leaned out of them last time and must be cleared. */
  private wide = true;

  /** Plans the blades for `map` (once per city). */
  sync(map: CityMap) {
    if (map === this.map && this.look === parkLookKey()) return;
    if (this.look !== parkLookKey()) this.plans = [];
    this.look = parkLookKey();
    // A city regenerated after an edit: a cell's blades read the cells two
    // round it and the street art (itself redone two round the change), so
    // only the cells within four of a change are planned again.
    const edit = editedFrom(map), redo = edit && edit.from === this.map && this.plans.length ? grow(edit.changed, 4) : null;
    this.map = map;
    this.stir.clear();
    this.builtAt = -Infinity;
    this.plans = redo ? this.plans.map((b, i) => (redo[i] ? plan(map, i % CELLS_W, Math.floor(i / CELLS_W)) : b)) : Array.from({ length: CELLS_W * CELLS_H }, (_, i) => plan(map, i % CELLS_W, Math.floor(i / CELLS_W)));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    this.plans.forEach((b, i) => {
      if (!b?.length) return;
      const x = i % CELLS_W, y = Math.floor(i / CELLS_W);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    this.area = x0 === Infinity ? null : { x0, x1, y0, y1 };
    this.planRects();
  }

  /** Blocks of `BLOCK` cells holding blades, a cell round each, merged. */
  private planRects() {
    this.rects = [];
    this.wide = true;
    const area = this.area;
    if (!area) return;
    const cw = area.x1 - area.x0 + 3, ch = area.y1 - area.y0 + 2, BLOCK = 4;
    const marked = new Set<number>(), blocks: Rect[] = [];
    this.plans.forEach((b, i) => {
      if (!b?.length) return;
      const bx = Math.floor((i % CELLS_W - area.x0 + 1) / BLOCK), by = Math.floor((Math.floor(i / CELLS_W) - area.y0 + 1) / BLOCK);
      const k = by * 1024 + bx;
      if (marked.has(k)) return;
      marked.add(k);
      const x0 = Math.max(0, bx * BLOCK - 1), y0 = Math.max(0, by * BLOCK - 1);
      const x1 = Math.min(cw, bx * BLOCK + BLOCK + 1), y1 = Math.min(ch, by * BLOCK + BLOCK + 1);
      blocks.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    });
    const cells = mergeRects(blocks, 1);
    this.coveredW = cw;
    this.covered = new Uint8Array(cw * ch);
    for (const r of cells) for (let y = r.y; y < r.y + r.h; y++) this.covered.fill(1, y * cw + r.x, y * cw + r.x + r.w);
    this.rects = cells.map((r) => ({ x: r.x * ART, y: r.y * ART, w: r.w * ART, h: r.h * ART }));
  }

  /** How many blades the parks hold (tests, tuning). */
  get bladeCount() {
    return this.plans.reduce((n, b) => n + (b?.length ?? 0), 0);
  }

  draw(f: GrassFrame) {
    const area = this.area;
    if (!area) return;
    this.settle(f);
    const buf = this.pixelBuffer((area.x1 - area.x0 + 3) * ART, (area.y1 - area.y0 + 2) * ART);
    if (!buf) return;
    const ox = (area.x0 - 1) * ART, oy = (area.y0 - 1) * ART;
    const changed = f.blight !== this.blight || (f.blight?.version ?? -1) !== this.blightVersion;
    if (changed || (f.reduceMotion ? this.builtAt === -Infinity : f.now - this.builtAt >= 1000 / 30)) {
      this.blight = f.blight; this.blightVersion = f.blight?.version ?? -1;
      this.builtAt = f.now;
      const spilled = this.paint(buf, ox, oy, f);
      // Outside the boxes the buffer is empty: only the boxes change, unless
      // a blade leaned out of them now or before.
      if (spilled || this.wide) buf.ctx.putImageData(buf.img, 0, 0);
      else for (const r of this.rects) buf.ctx.putImageData(buf.img, 0, 0, r.x, r.y, r.w, r.h);
      this.wide = spilled;
    }
    const c = f.c;
    c.save();
    c.scale(f.px / ART, f.px / ART);
    c.imageSmoothingEnabled = false;
    c.drawImage(buf.canvas, ox, oy);
    c.restore();
  }

  /** Walking through grass stirs it; it settles over a second or two. */
  private settle(f: GrassFrame) {
    for (const [k, e] of this.stir) {
      const next = e * Math.exp(-f.dt * 1.8);
      if (next < 0.01) this.stir.delete(k);
      else this.stir.set(k, next);
    }
    if (f.reduceMotion) return;
    for (const w of f.walkers) {
      const i = cellIndex(Math.floor(w.x), Math.floor(w.y));
      if (this.plans[i]?.length) this.stir.set(i, Math.min(1, (this.stir.get(i) ?? 0) + f.dt * 4));
    }
  }

  /** Paints the blades into the buffer; true if any pixel fell outside the boxes. */
  private paint(buf: NonNullable<ParkGrass["buffer"]>, ox: number, oy: number, f: GrassFrame) {
    const { px, img } = buf, W = img.width, H = img.height, covered = this.covered, cw = this.coveredW;
    px.fill(0);
    const look = parkLook(), meadow = parkClimate() === "meadow";
    const onBase = meadow ? PALETTE32 : bladePalette(look.blades), onWet = meadow ? PALETTE32 : bladePalette(look.wetBlades);
    let palette: Uint32Array = PALETTE32, spilled = false;
    const put = (color: number, x: number, y: number, h: number) => {
      const bx = x - ox;
      if (bx < 0 || bx >= W) return;
      const cx = Math.floor(bx / ART);
      for (let yy = Math.max(0, y - oy), end = Math.min(H, y - oy + h); yy < end; yy++) {
        px[yy * W + bx] = palette[color];
        if (!covered[Math.floor(yy / ART) * cw + cx]) spilled = true;
      }
    };
    const near = nearbyWalkers(f.walkers, this.plans);
    const t = f.now / 1000, wind = WIND[f.wind];
    for (let i = 0; i < this.plans.length; i++) {
      const list = this.plans[i];
      if (!list?.length) continue;
      const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
      const stir = this.stir.get(i) ?? 0, walkers = near.get(i), blow = wind * windInCell(i);
      for (const b of list) {
        const gx = cx * ART + b.i, gy = cy * ART + b.j;
        palette = (f.blight?.at(gx / ART, gy / ART) ?? 0) >= BLIGHT_TRAIL.grass ? DEAD_PALETTE32 : b.dry ? onBase : onWet;
        paintBlade(put, b, gx, gy, t, blow, stir, walkers, f.reduceMotion, 0);
      }
    }
    return spilled;
  }

  private pixelBuffer(w: number, h: number) {
    if (typeof document === "undefined") return null;
    if (!this.buffer || this.buffer.img.width !== w || this.buffer.img.height !== h) {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const img = ctx.createImageData(w, h);
      this.buffer = { canvas, ctx, img, px: new Uint32Array(img.data.buffer) };
      this.builtAt = -Infinity;
      this.wide = true;
    }
    return this.buffer;
  }
}

/** Draws blade `b` rooted at art pixel (gx, gy) at `t` seconds through
 * `put` (palette index, column, top row, run length): its steady lean, a
 * slow sway, gusts sweeping across in bands and the wobble of a recent
 * `stir`, parted and pressed down round `walkers`. `shade` is 0, or
 * `SHADOW` for a blade in shadow. */
export function paintBlade(put: (color: number, x: number, y: number, h: number) => void, b: Blade, gx: number, gy: number, t: number, wind: number, stir: number, walkers: readonly Walker[] | undefined, reduceMotion: boolean, shade: number) {
  let lean: number;
  if (reduceMotion) lean = b.splay + wind * 0.35;
  else {
    // Steady lean, a slow sway, and gusts that sweep across in bands.
    const sway = Math.sin(t * 2.1 + b.phase + gx * 0.06) * 0.5 + Math.sin(t * 3.7 + b.phase * 2) * 0.2;
    const band = Math.sin(gx * 0.021 + gy * 0.009 - t * 1.6);
    const gust = Math.pow(Math.max(0, band), 3) * 1.6;
    lean = b.splay + wind * (0.35 + sway * 0.45 + gust) + stir * Math.sin(t * 12 + b.phase) * 1.6;
  }
  // Parted and pressed down around whoever walks through.
  let press = 0;
  for (const w of walkers ?? []) {
    const dx = gx - w.x * ART, dy = gy - w.y * ART, reach = w.size * ART + 3;
    const k = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy * 2.25) / reach);
    if (k > press) press = k;
    lean += k * 3 * (dx >= 0 ? 1 : -1);
  }
  const height = Math.max(1, Math.round(b.h * (1 - press * 0.5)));
  // Runs of pixels that share a column, shaded dark at the root and
  // light at the tip.
  const curve = CURVE[b.h];
  let lastX = gx, start = 0;
  for (let k = 0; k <= height; k++) {
    const bx = k === height ? NaN : gx + Math.round(lean * curve[k]);
    if (bx === lastX && k !== height) continue;
    if (k > start) put(shade + (start === 0 ? b.color % 2 : k >= height - 1 ? b.color + 2 : b.color + 1), lastX, gy - k + 1, k - start);
    start = k;
    lastX = bx;
  }
  if (b.flower) put(shade + COLORS.length + b.flower - 1, gx + Math.round(lean * curve[height - 1]), gy - height, 1);
}

/** Walkers by the cells they can bend blades in: their own and the eight around. */
function nearbyWalkers(walkers: readonly Walker[], plans: readonly (Blade[] | null)[]) {
  const out = new Map<number, Walker[]>();
  for (const w of walkers)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = Math.floor(w.x) + dx, y = Math.floor(w.y) + dy;
        if (!cellInBounds(x, y)) continue;
        const i = cellIndex(x, y);
        if (!plans[i]?.length) continue;
        const list = out.get(i);
        if (list) list.push(w);
        else out.set(i, [w]);
      }
  return out;
}

/** Whether art pixel (x, y) is grass: park not worn bare, or turf over a street. */
function grassy(map: CityMap, ground: GroundArt, x: number, y: number) {
  const cx = Math.floor(x / ART), cy = Math.floor(y / ART);
  if (!cellInBounds(cx, cy)) return false;
  const t = map.type[cellIndex(cx, cy)];
  return t === CellType.PARK ? !bareAt(ground, x, y) : t === CellType.ROAD && turfAt(ground, x, y);
}

/** Whether any of the eight cells round (cx, cy) is park or pond. */
function besidePark(map: CityMap, cx: number, cy: number) {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const t = cellInBounds(cx + dx, cy + dy) ? map.type[cellIndex(cx + dx, cy + dy)] : -1;
      if (t === CellType.PARK || t === CellType.WATER) return true;
    }
  return false;
}

/** Park cell (cx, cy)'s blades: clumps of two to four fanning out from one
 * root, none under a tree's canopy, on a pond's shore or on bare dirt, none reaching out
 * of the cell's top unless the cell above is park too. A street cell's
 * blades are the clumps that root and reach their tips on its turf. */
function plan(map: CityMap, cx: number, cy: number): Blade[] | null {
  const type = map.type[cellIndex(cx, cy)];
  if (type !== CellType.PARK && type !== CellType.ROAD) return null;
  const street = type === CellType.ROAD;
  const r = (k: number) => hash01(cx, cy, 300 + k);
  const openAbove = cellInBounds(cx, cy - 1) && map.type[cellIndex(cx, cy - 1)] === CellType.PARK;
  const ground = groundArt(map);
  if (street && !besidePark(map, cx, cy)) return null;
  const blocked = covers(map, cx, cy);
  const out: Blade[] = [];
  const clumps = 2 + Math.floor(r(0) * 3), look = parkLook(), meadow = parkClimate() === "meadow";
  for (let k = 1; k <= clumps; k++) {
    const i = 1 + Math.floor(r(k) * 6), j = 3 + Math.floor(r(k + 20) * 5);
    // Away from the water (or anywhere, in a look with no wet ground) the
    // look's own blades grow, as thickly as it has them: on an oasis's sand
    // only one clump in four or so takes, dry and pale.
    const dry = !meadow && (!look.wet || !wetAt(map, cx + (i + 0.5) / ART, cy + (j + 0.5) / ART));
    if (dry && r(k + 160) > look.density) continue;
    const tall = 2 + Math.floor(r(k + 40) * 3), color = Math.floor(r(k + 60) * 4), phase = r(k + 80) * Math.PI * 2;
    const n = 2 + Math.floor(r(k + 100) * 3);
    for (let q = 0; q < n; q++) {
      const side = q - (n - 1) / 2, bi = i + Math.round(side);
      let h = Math.max(2, tall - Math.abs(Math.round(side * 2)));
      if (!openAbove && !street) h = Math.min(h, j);
      if (bi < 0 || bi >= ART) continue;
      const x = cx * ART + bi, y = cy * ART + j;
      if (street ? !grassy(map, ground, x, y) || !grassy(map, ground, x, y - h) : bareAt(ground, x, y)) continue;
      if (blocked(cx + bi / ART, cy + j / ART) || blocked(cx + bi / ART, cy + (j - h) / ART)) continue;
      out.push({
        i: bi, j, h, color: Math.max(0, color - (q % 2)), phase: phase + q * 0.35, splay: side * 0.9,
        flower: (!dry || look.density >= 1) && q === 0 && r(k + 120) < 0.12 ? 1 + Math.floor(r(k + 140) * FLOWERS.length) : 0,
        ...(dry ? { dry } : {}),
      });
    }
  }
  return out.sort((a, b) => a.j - b.j);
}

/** Whether a point (in cells) near (cx, cy) lies under a tree's canopy or
 * on a pond's outlined shore. */
function covers(map: CityMap, cx: number, cy: number) {
  const discs: { x: number; y: number; r: number }[] = [], water: { x: number; y: number; r: number }[] = [];
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx, y = cy + dy;
      if (cellInBounds(x, y) && map.type[cellIndex(x, y)] === CellType.WATER) water.push(pondDisc(x, y, 1));
    }
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (!cellInBounds(x, y)) continue;
      if (hasTree(map, x, y)) {
        const t = treeCanopy(x, y);
        discs.push({ x: t.x, y: t.y, r: t.r + 0.1 });
      }
    }
  return (x: number, y: number) =>
    discs.some((d) => (x - d.x) ** 2 + (y - d.y) ** 2 < d.r * d.r) || (water.length > 0 && pondField(water, x, y) > -0.04);
}
