/** Vector unions of opaque body pixels. Stroke once per ink, then remove all
 * bodies: overlapping/touching shapes have no interior contour. No frame reads,
 * per-unit canvases, image filters, or pairwise overlap tests. */
import { UNIT_CONTOUR_ART_PIXELS, PORTAL_CONTOUR_WIDTH, PORTAL_UNIT_INK } from "./art-scale.ts";
import { paintPortal } from "./portal-noise.ts";
import { cellPieces } from "./paint-box.ts";
import { inkPart, orthogonal } from "./outline-corners.ts";

type Ctx = CanvasRenderingContext2D;
type Stroke = { path: Path2D; width: number; cap: CanvasLineCap; join: CanvasLineJoin; miter: number; radius?: number; filled?: boolean };
type Bounds = { x0: number; y0: number; x1: number; y1: number };
type PixelRow = { y: number; h: number; radius: number; spans: number[]; sorted: boolean };
type Box = { x: number; y: number; w: number; h: number };
/** The part of a scratch canvas that may hold paint: null when clear. */
type Held = Box | null;
/** Which `size`-pixel squares of the screen a channel's paint may reach. */
type Cells = { on: Uint8Array; cols: number; rows: number; size: number; any: boolean };
const CELL = 64;
/** Finer grid for the portal channel: `paintPortal` runs 7 blended passes over
 * every marked piece, so tighter cells cut empty fill around scattered Dark Ones. */
const PORTAL_CELL = 16;
/** `ortho`: the contour reaches out edge to edge only, no corners (`outline-corners.ts`). */
type Channel = { ortho: boolean; cellSize: number; held: Held; cells?: Cells; pixels: Path2D[]; pixelRows: Map<string, PixelRow>; lastRow: PixelRow | null; pixelBounds: Bounds | null; radius: number; unbounded: boolean; mergePixels: boolean; bounds: Bounds | null; faded: boolean; rectangles: Path2D; expanded: Path2D; path: Path2D; strokes: Map<string, Stroke>; canvas: HTMLCanvasElement; c: Ctx };
const ctxCache = new WeakMap<HTMLCanvasElement, Ctx>();
function ctxOf(cv: HTMLCanvasElement): Ctx {
  let c = ctxCache.get(cv);
  if (!c) { c = cv.getContext('2d')!; ctxCache.set(cv, c); }
  return c;
}
/** In-place sort of flat `[x0, x1, ...]` pairs by `x0` ascending. */
function sortSpans(spans: number[]) {
  const n = spans.length >> 1;
  if (n <= 1) return;
  if (n <= 32) {
    for (let i = 2; i < spans.length; i += 2) {
      const k0 = spans[i], k1 = spans[i + 1];
      let j = i - 2;
      while (j >= 0 && spans[j] > k0) {
        spans[j + 2] = spans[j]; spans[j + 3] = spans[j + 1];
        j -= 2;
      }
      spans[j + 2] = k0; spans[j + 3] = k1;
    }
    return;
  }
  const sort = (lo: number, hi: number) => {
    while (lo < hi) {
      if (hi - lo <= 16) {
        for (let i = lo + 1; i <= hi; i++) {
          const k0 = spans[i * 2], k1 = spans[i * 2 + 1];
          let j = i - 1;
          while (j >= lo && spans[j * 2] > k0) {
            spans[(j + 1) * 2] = spans[j * 2]; spans[(j + 1) * 2 + 1] = spans[j * 2 + 1];
            j--;
          }
          spans[(j + 1) * 2] = k0; spans[(j + 1) * 2 + 1] = k1;
        }
        return;
      }
      const mid = (lo + hi) >> 1;
      const p = spans[mid * 2];
      let i = lo, j = hi;
      while (i <= j) {
        while (spans[i * 2] < p) i++;
        while (spans[j * 2] > p) j--;
        if (i <= j) {
          const a0 = spans[i * 2], a1 = spans[i * 2 + 1];
          spans[i * 2] = spans[j * 2]; spans[i * 2 + 1] = spans[j * 2 + 1];
          spans[j * 2] = a0; spans[j * 2 + 1] = a1;
          i++; j--;
        }
      }
      if (j - lo < hi - i) { if (lo < j) sort(lo, j); lo = i; }
      else { if (i < hi) sort(i, hi); hi = j; }
    }
  };
  sort(0, n - 1);
}
export class UnitContours {
  private channels = new Map<string, Channel>();
  private ink: string | undefined;
  private activeChannel: Channel | undefined;
  private ma = 1; private mb = 0; private mc = 0; private md = 1; private me = 0; private mf = 0;
  private matrixScale = 1;
  private curMat: DOMMatrix2DInit = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  private imgMat: DOMMatrix2DInit = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  private pen = new Path2D();
  private penBounds: Bounds | null = null;
  private penUnbounded = false;
  private rectOnly = true;
  /** Rectangles of a rect-only pen, as x, y, w, h and the `bodyPixels` each was queued with. */
  private penRects: number[] = [];
  /** Art pixels across the body the next pixel rectangles belong to, or 0
   * to size each rectangle's rim by its own sides. A Blight Blob is drawn
   * as rows of rectangles, each rimmed as the whole blob (`blob-darklings.ts`). */
  bodyPixels = 0;
  private radius = 0;
  private pixelMode = false;
  private inner: HTMLCanvasElement | null = null;
  private innerChannel: Channel | null = null;
  private portal: HTMLCanvasElement | null = null;
  private portalFire: HTMLCanvasElement | null = null;
  private portalPixels: HTMLCanvasElement | null = null;
  private portalHeld: Held = null;
  private innerHeld: Held = null;
  /** Wall-clock seconds the portal dimension has scrolled to. */
  seconds = 0;
  /** Portal contours as pixel art: the dimension and its cut both on a
   * lattice of half art pixels, anchored to the board. */
  pixelPortals = false;
  /** How far the contour reaches out from the bodies, in screen pixels. */
  get width() { return this.radius; }
  private scale = 1;
  private screenWidth = 0;
  private screenHeight = 0;

  private syncMatrix(m: DOMMatrix) {
    const a = m.a, b = m.b, c = m.c, d = m.d, e = m.e, f = m.f;
    this.ma = a; this.mb = b; this.mc = c; this.md = d; this.me = e; this.mf = f;
    this.matrixScale = Math.hypot(a, b);
    const cm = this.curMat;
    cm.a = a; cm.b = b; cm.c = c; cm.d = d; cm.e = e; cm.f = f;
  }

  private ensureCells(channel: Channel) {
    const size = channel.cellSize;
    const cols = Math.ceil(this.screenWidth / size), rows = Math.ceil(this.screenHeight / size);
    let cells = channel.cells;
    if (!cells || cells.cols !== cols || cells.rows !== rows || cells.size !== size) {
      cells = channel.cells = { on: new Uint8Array(cols * rows), cols, rows, size, any: false };
    }
    return cells;
  }

  begin(c: Ctx, width: number) {
    this.screenWidth = c.canvas.width; this.screenHeight = c.canvas.height;
    this.syncMatrix(c.getTransform()); this.scale = this.matrixScale;
    this.innerChannel = null; this.pixelMode = false; this.radius = width * this.scale; this.ink = undefined; this.activeChannel = undefined; this.pen = new Path2D(); this.penBounds = null; this.penUnbounded = false; this.penRects.length = 0; this.rectOnly = true; this.bodyPixels = 0;
    for (const [ink, channel] of this.channels) {
      channel.pixels = [new Path2D(), new Path2D(), new Path2D()]; channel.pixelRows.clear(); channel.lastRow = null; channel.pixelBounds = null; channel.radius = this.radiusOf(ink); channel.ortho = orthogonal(inkPart(ink)); channel.unbounded = false; channel.path = new Path2D(); channel.rectangles = new Path2D(); channel.expanded = new Path2D(); channel.strokes.clear(); channel.faded = false; channel.mergePixels = false; channel.bounds = null;
      if (channel.cells) {
        const size = channel.cellSize;
        const cols = Math.ceil(this.screenWidth / size), rows = Math.ceil(this.screenHeight / size);
        if (channel.cells.cols !== cols || channel.cells.rows !== rows || channel.cells.size !== size) {
          channel.cells = { on: new Uint8Array(cols * rows), cols, rows, size, any: false };
        } else if (channel.cells.any) {
          channel.cells.on.fill(0); channel.cells.any = false;
        }
      }
      if (channel.canvas.width !== c.canvas.width || channel.canvas.height !== c.canvas.height) {
        channel.canvas.width = c.canvas.width; channel.canvas.height = c.canvas.height; channel.held = null;
      }
      channel.held = wipe(channel.c, channel.held);
    }
  }
  select(ink?: string) {
    this.ink = ink;
    this.activeChannel = ink ? this.channels.get(ink) : undefined;
    this.pixelMode = false;
  }
  private radiusOf(ink: string) { return ink === PORTAL_UNIT_INK ? this.radius * PORTAL_CONTOUR_WIDTH : this.radius; }
  transform(c: Ctx) { this.syncMatrix(c.getTransform()); }
  private channel() {
    if (this.activeChannel) return this.activeChannel;
    if (!this.ink) return;
    const canvas = document.createElement('canvas'), c = ctxOf(canvas);
    const cellSize = this.ink === PORTAL_UNIT_INK ? PORTAL_CELL : CELL;
    const cols = Math.ceil(this.screenWidth / cellSize), rows = Math.ceil(this.screenHeight / cellSize);
    const channel: Channel = { ortho: orthogonal(inkPart(this.ink)), cellSize, held: null, cells: { on: new Uint8Array(cols * rows), cols, rows, size: cellSize, any: false }, pixels: [new Path2D(), new Path2D(), new Path2D()], pixelRows: new Map(), lastRow: null, pixelBounds: null, radius: this.radiusOf(this.ink), unbounded: false, mergePixels: false, bounds: null, faded: false, rectangles: new Path2D(), expanded: new Path2D(), path: new Path2D(), strokes: new Map(), canvas, c };
    this.channels.set(this.ink, channel);
    this.activeChannel = channel;
    return channel;
  }
  mergePixelGaps(active = true) { this.pixelMode = active; const channel = this.channel(); if (channel && active) channel.mergePixels = true; }
  private pixelRadius(channel: Channel, w: number, h: number) {
    if (!this.pixelMode || this.ink !== PORTAL_UNIT_INK) return channel.radius;
    const artPixel = this.radius / UNIT_CONTOUR_ART_PIXELS;
    // 1/2/3+ art-pixel bodies get 0.5/0.75/1 art-pixel rims. Keep one
    // faction union, with fractional coverage at every camera scale.
    return Math.min(channel.radius, ((this.bodyPixels ? this.bodyPixels * artPixel : Math.min(w, h)) + artPixel) / 4);
  }
  faded() { const channel = this.channel(); if (channel) channel.faded = true; }
  /** Conservative screen bounds, including rotations/reflections and stroke
   * joins. Opaque Path2D inputs retain the full-canvas fallback. */
  private boundRect(channel: Channel, bx0: number, by0: number, bx1: number, by1: number, pad = 0) {
    const cx = (bx0 + bx1) * 0.5, cy = (by0 + by1) * 0.5, hw = (bx1 - bx0) * 0.5, hh = (by1 - by0) * 0.5;
    const x = this.ma * cx + this.mc * cy + this.me, y = this.mb * cx + this.md * cy + this.mf;
    const rx = Math.abs(this.ma) * hw + Math.abs(this.mc) * hh + pad, ry = Math.abs(this.mb) * hw + Math.abs(this.md) * hh + pad;
    const x0 = x - rx, y0 = y - ry, x1 = x + rx, y1 = y + ry;
    this.mark(channel, x0, y0, x1, y1);
    this.expandBounds(channel, x0, y0, x1, y1);
  }
  private bound(channel: Channel, b: Bounds | null, pad = 0) {
    if (!b) return;
    this.boundRect(channel, b.x0, b.y0, b.x1, b.y1, pad);
  }
  /** Marks the cells a box of paint reaches, padded like `box`. */
  private mark(channel: Channel, x0: number, y0: number, x1: number, y1: number, pad = channel.radius * 2 + 2) {
    const cells = channel.cells ?? this.ensureCells(channel);
    const cols = cells.cols, rows = cells.rows, on = cells.on, size = cells.size;
    const lx = x0 - pad, ly = y0 - pad, rx = x1 + pad, ry = y1 + pad;
    if (!(lx <= rx && ly <= ry)) { on.fill(1); cells.any = true; return; }
    let c0 = Math.floor(lx / size); if (c0 < 0) c0 = 0;
    let c1 = Math.floor(rx / size); if (c1 >= cols) c1 = cols - 1;
    let r0 = Math.floor(ly / size); if (r0 < 0) r0 = 0;
    let r1 = Math.floor(ry / size); if (r1 >= rows) r1 = rows - 1;
    if (c0 > c1 || r0 > r1) return;
    cells.any = true;
    if (c0 === c1 && r0 === r1) {
      on[r0 * cols + c0] = 1;
      return;
    }
    for (let r = r0; r <= r1; r++) {
      const base = r * cols;
      for (let col = c0; col <= c1; col++) on[base + col] = 1;
    }
  }
  /** `box` split into the rectangles of marked cells, runs merged across
   * rows; the whole box if the channel is unbounded or has no cells. */
  private pieces(channel: Channel, box: Box): Box[] {
    const cells = channel.cells;
    if (channel.unbounded || !cells) return [box];
    return cellPieces(cells.on, cells.cols, cells.rows, cells.size, box);
  }
  rect(x: number, y: number, w: number, h: number) {
    if (!w || !h) return;
    const channel = this.activeChannel ?? this.channel(); if (!channel) return;
    if (this.mb === 0 && this.mc === 0) {
      const x0 = x * this.ma + this.me, y0 = y * this.md + this.mf, x1 = (x + w) * this.ma + this.me, y1 = (y + h) * this.md + this.mf;
      const left = x0 < x1 ? x0 : x1, top = y0 < y1 ? y0 : y1;
      const width = x0 < x1 ? x1 - x0 : x0 - x1, height = y0 < y1 ? y1 - y0 : y0 - y1;
      const right = left + width, bottom = top + height;
      // Pixel crowds need only a batched union of expanded rectangles, avoiding
      // the stroker's extra geometry for thousands of tiny square bodies.
      const r = this.pixelMode ? this.pixelRadius(channel, width, height) : channel.radius;
      const margin = channel.radius * 2 + 2;
      if (right + margin < 0 || bottom + margin < 0 || left - margin > this.screenWidth || top - margin > this.screenHeight) return;
      if (this.pixelMode) {
        // Merge overlapping intervals before giving the four expanded paths
        // to Canvas. Packed ranks otherwise rasterize thousands of redundant
        // intersections in every band. Exact rows preserve fractional edges.
        let row = channel.lastRow;
        if (!row || row.y !== top || row.h !== height || row.radius !== r) {
          const key = `${top}:${height}:${r}`;
          row = channel.pixelRows.get(key) ?? null;
          if (!row) {
            row = { y: top, h: height, radius: r, spans: [], sorted: true };
            channel.pixelRows.set(key, row);
          }
          channel.lastRow = row;
        }
        const spans = row.spans, len = spans.length;
        if (len && left < spans[len - 2]) row.sorted = false;
        spans.push(left, right);
        const b = channel.pixelBounds;
        if (b) {
          if (left < b.x0) b.x0 = left;
          if (top < b.y0) b.y0 = top;
          if (right > b.x1) b.x1 = right;
          if (bottom > b.y1) b.y1 = bottom;
        } else channel.pixelBounds = { x0: left, y0: top, x1: right, y1: bottom };
      } else if (channel.ortho) { channel.expanded.rect(left - r, top, width + 2 * r, height); channel.expanded.rect(left, top - r, width, height + 2 * r); }
      else channel.expanded.rect(left - r, top - r, width + 2 * r, height + 2 * r);
      this.mark(channel, left, top, right, bottom, r + 2);
      const box = channel.bounds;
      if (box) {
        if (left < box.x0) box.x0 = left;
        if (top < box.y0) box.y0 = top;
        if (right > box.x1) box.x1 = right;
        if (bottom > box.y1) box.y1 = bottom;
      } else channel.bounds = { x0: left, y0: top, x1: right, y1: bottom };
      if (channel.faded) channel.rectangles.rect(left, top, width, height);
    } else {
      const path = new Path2D(); path.rect(x, y, w, h);
      this.boundRect(channel, Math.min(x, x + w), Math.min(y, y + h), Math.max(x, x + w), Math.max(y, y + h));
      this.bodyPath(channel, path, this.curMat, w, h);
    }
  }
  /** Artist replacements and rotated pixel bodies use the same widths. */
  private bodyPath(channel: Channel, path: Path2D, matrix: DOMMatrix2DInit, w: number, h: number) {
    if (this.pixelMode) {
      const radius = this.pixelRadius(channel, Math.abs(w) * this.matrixScale, Math.abs(h) * this.matrixScale), key = `body:${radius}`;
      let stroke = channel.strokes.get(key);
      if (!stroke) channel.strokes.set(key, (stroke = { path: new Path2D(), width: 0, cap: 'butt', join: 'miter', miter: 10, radius, filled: true }));
      stroke.path.addPath(path, matrix);
    } else channel.path.addPath(path, matrix);
  }
  private expandBounds(channel: Channel, x0: number, y0: number, x1: number, y1: number) {
    const old = channel.bounds;
    if (old) {
      if (x0 < old.x0) old.x0 = x0;
      if (y0 < old.y0) old.y0 = y0;
      if (x1 > old.x1) old.x1 = x1;
      if (y1 > old.y1) old.y1 = y1;
    } else channel.bounds = { x0, y0, x1, y1 };
  }
  image(
    path: Path2D,
    sx: number, sy: number, sw: number, sh: number,
    x: number, y: number, w: number, h: number,
    bounds?: { x0: number; y0: number; x1: number; y1: number },
  ) {
    const channel = this.activeChannel ?? this.channel(); if (!channel || !sw || !sh) return;
    // Keep channel.bounds identical to the full sprite + 10*radius so drawPortal's
    // scratch origin (-box.x, -box.y) stays invariant for pattern sampling, while
    // marking channel.cells tightly around actual solid pixels and 90-degree miters.
    const fx0 = w >= 0 ? x : x + w, fx1 = w >= 0 ? x + w : x;
    const fy0 = h >= 0 ? y : y + h, fy1 = h >= 0 ? y + h : y;
    const fcx = (fx0 + fx1) * 0.5, fcy = (fy0 + fy1) * 0.5, fhw = (fx1 - fx0) * 0.5, fhh = (fy1 - fy0) * 0.5;
    const fpx = this.ma * fcx + this.mc * fcy + this.me, fpy = this.mb * fcx + this.md * fcy + this.mf;
    const frx = Math.abs(this.ma) * fhw + Math.abs(this.mc) * fhh + channel.radius * 10;
    const fry = Math.abs(this.mb) * fhw + Math.abs(this.md) * fhh + channel.radius * 10;
    this.expandBounds(channel, fpx - frx, fpy - fry, fpx + frx, fpy + fry);
    if (!bounds || (bounds.x1 > bounds.x0 && bounds.y1 > bounds.y0)) {
      const ux0 = bounds ? x + ((bounds.x0 - sx) / sw) * w : x;
      const ux1 = bounds ? x + ((bounds.x1 - sx) / sw) * w : x + w;
      const uy0 = bounds ? y + ((bounds.y0 - sy) / sh) * h : y;
      const uy1 = bounds ? y + ((bounds.y1 - sy) / sh) * h : y + h;
      const bx0 = ux0 < ux1 ? ux0 : ux1, bx1 = ux0 < ux1 ? ux1 : ux0;
      const by0 = uy0 < uy1 ? uy0 : uy1, by1 = uy0 < uy1 ? uy1 : uy0;
      let pad: number;
      if (channel.ortho || (this.mb === 0 && this.mc === 0)) {
        pad = channel.radius + 1;
      } else {
        const dot = this.ma * this.mc + this.mb * this.md;
        const lenX2 = this.ma * this.ma + this.mb * this.mb;
        const lenY2 = this.mc * this.mc + this.md * this.md;
        if (Math.abs(dot) <= 1e-5 * Math.sqrt(lenX2 * lenY2) && Math.abs(lenX2 - lenY2) <= 1e-5 * (lenX2 + lenY2 + 1)) {
          pad = channel.radius * Math.SQRT2 + 1;
        } else {
          pad = channel.radius * 10;
        }
      }
      const cx = (bx0 + bx1) * 0.5, cy = (by0 + by1) * 0.5, hw = (bx1 - bx0) * 0.5, hh = (by1 - by0) * 0.5;
      const px = this.ma * cx + this.mc * cy + this.me, py = this.mb * cx + this.md * cy + this.mf;
      const rx = Math.abs(this.ma) * hw + Math.abs(this.mc) * hh + pad;
      const ry = Math.abs(this.mb) * hw + Math.abs(this.md) * hh + pad;
      this.mark(channel, px - rx, py - ry, px + rx, py + ry, 2);
    }
    // Bit-for-bit equivalent of `matrix.translate(x, y).scale(w/sw, h/sh).translate(-sx, -sy)`
    // (DOMMatrix rounds translate/scale args via float32) without allocating three DOMMatrix objects.
    const fx = Math.fround(x), fy = Math.fround(y);
    const kx = Math.fround(w / sw), ky = Math.fround(h / sh);
    const a = this.ma * kx, b = this.mb * kx, c = this.mc * ky, d = this.md * ky;
    let e = this.me + (this.ma * fx + this.mc * fy);
    let f = this.mf + (this.mb * fx + this.md * fy);
    if (sx !== 0 || sy !== 0) {
      const nsx = Math.fround(-sx), nsy = Math.fround(-sy);
      e += a * nsx + c * nsy;
      f += b * nsx + d * nsy;
    }
    const im = this.imgMat;
    im.a = a; im.b = b; im.c = c; im.d = d; im.e = e; im.f = f;
    this.bodyPath(channel, path, im, w, h);
  }
  private addPenPoint(x: number, y: number) {
    const b = this.penBounds;
    if (b) {
      if (x < b.x0) b.x0 = x;
      if (y < b.y0) b.y0 = y;
      if (x > b.x1) b.x1 = x;
      if (y > b.y1) b.y1 = y;
    } else this.penBounds = { x0: x, y0: y, x1: x, y1: y };
  }
  path(name: string, args: unknown[]) {
    if (name === 'beginPath') { this.pen = new Path2D(); this.penRects.length = 0; this.rectOnly = true; this.penBounds = null; this.penUnbounded = false; }
    else {
      (this.pen as unknown as Record<string, (...args: unknown[]) => void>)[name](...args);
      if (name === 'rect' && this.rectOnly) { const a = args as number[]; this.penRects.push(a[0], a[1], a[2], a[3], this.bodyPixels); }
      else this.rectOnly = false;
      const a = args as number[];
      if (name === 'rect' || name === 'roundRect') { this.addPenPoint(a[0], a[1]); this.addPenPoint(a[0] + a[2], a[1] + a[3]); }
      else if (name === 'arc' || name === 'ellipse') {
        const r = name === 'arc' ? a[2] : Math.max(a[2], a[3]);
        this.addPenPoint(a[0] - r, a[1] - r); this.addPenPoint(a[0] + r, a[1] + r);
      } else if (name === 'moveTo' || name === 'lineTo' || name === 'bezierCurveTo' || name === 'quadraticCurveTo') {
        for (let i = 0; i < a.length; i += 2) this.addPenPoint(a[i], a[i + 1]);
      } else if (name !== 'closePath') this.penUnbounded = true;
    }
  }
  fill(path?: Path2D) {
    if (!path && this.rectOnly && this.penRects.length) {
      const body = this.bodyPixels;
      for (let i = 0; i < this.penRects.length; i += 5) { this.bodyPixels = this.penRects[i + 4]; this.rect(this.penRects[i], this.penRects[i + 1], this.penRects[i + 2], this.penRects[i + 3]); }
      this.bodyPixels = body;
    } else { const channel = this.activeChannel ?? this.channel(); if (channel) {
      channel.path.addPath(path ?? this.pen, this.curMat);
      if (path || this.penUnbounded) channel.unbounded = true;
      else this.bound(channel, this.penBounds, channel.radius * 10);
    } }
  }
  stroke(c: Ctx, path?: Path2D) {
    const channel = this.activeChannel ?? this.channel(); if (!channel) return;
    const width = c.lineWidth * this.matrixScale;
    const key = `${width}:${c.lineCap}:${c.lineJoin}:${c.miterLimit}`;
    let stroke = channel.strokes.get(key);
    if (!stroke) channel.strokes.set(key, (stroke = { path: new Path2D(), width, cap: c.lineCap, join: c.lineJoin, miter: c.miterLimit }));
    stroke.path.addPath(path ?? this.pen, this.curMat);
    if (path || this.penUnbounded) channel.unbounded = true;
    else this.bound(channel, this.penBounds, (width / 2 + channel.radius) * Math.max(c.lineCap === 'square' ? Math.SQRT2 : 1, c.lineJoin === 'miter' ? c.miterLimit : 1));
  }
  /** Rebuilt only with the existing combat cache. Subtract the union of every
   * unit body, including opposing/neutral units, to suppress all overlap seams.
   * Returns the rectangles of what it added to `bodies` (the soft joins). */
  finish(bodies: HTMLCanvasElement): Box[] {
    for (const [ink, channel] of this.channels) {
      for (const row of channel.pixelRows.values()) {
        const spans = row.spans;
        if (!row.sorted) sortSpans(spans);
        for (let band = 0; band < 3; band++) {
          const pad = row.radius * (1 - band * .25), path = channel.pixels[band];
          let left = Infinity, right = -Infinity;
          const emit = () => {
            path.rect(left, row.y - pad, right - left, row.h + 2 * pad);
            if (band === 0) channel.expanded.rect(left, row.y - (channel.ortho ? 0 : pad), right - left, row.h + (channel.ortho ? 0 : 2 * pad));
          };
          // Orthogonal: each span reaches up and down only over its own width.
          if (band === 0 && channel.ortho) {
            for (let i = 0; i < spans.length; i += 2) channel.expanded.rect(spans[i], row.y - pad, spans[i + 1] - spans[i], row.h + 2 * pad);
          }
          for (let i = 0; i < spans.length; i += 2) {
            const x0 = spans[i], x1 = spans[i + 1];
            if (x0 - pad > right) { if (right > left) emit(); left = x0 - pad; }
            if (x1 + pad > right) right = x1 + pad;
          }
          if (right > left) emit();
        }
      }
      const { c, canvas, path, strokes } = channel;
      if (canvas.width !== bodies.width || canvas.height !== bodies.height) { canvas.width = bodies.width; canvas.height = bodies.height; channel.held = null; }
      c.setTransform(1, 0, 0, 1, 0, 0);
      channel.held = wipe(c, channel.held);
      // Everything a channel draws lies within its bounds (`box`): clip to
      // them, so its buffers are cleared, cut and copied there only.
      const box = this.box(channel, canvas);
      if (!box) continue;
      channel.held = box;
      c.save(); c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip();
      c.globalCompositeOperation = 'source-over'; c.strokeStyle = ink; c.fillStyle = ink;
      c.fill(channel.expanded);
      if (channel.ortho) {
        // Four copies of the bodies, each moved out by the contour's width
        // along one axis: a ring with no corners.
        const shifted = (r: number, paint: () => void) => { for (const [dx, dy] of [[-r, 0], [r, 0], [0, -r], [0, r]]) { c.setTransform(1, 0, 0, 1, dx, dy); paint(); } c.setTransform(1, 0, 0, 1, 0, 0); };
        shifted(channel.radius, () => c.fill(path));
        for (const stroke of strokes.values()) {
          const r = stroke.radius ?? channel.radius;
          if (stroke.filled) { shifted(r, () => c.fill(stroke.path)); continue; }
          c.lineWidth = stroke.width; c.lineCap = stroke.cap; c.lineJoin = stroke.join; c.miterLimit = stroke.miter;
          shifted(r, () => c.stroke(stroke.path));
        }
      } else {
        c.lineWidth = 2 * channel.radius; c.lineJoin = 'miter'; c.lineCap = 'butt'; c.miterLimit = 10;
        c.stroke(path);
        for (const stroke of strokes.values()) {
          c.lineWidth = stroke.width + 2 * (stroke.radius ?? channel.radius); c.lineCap = stroke.cap; c.lineJoin = stroke.join; c.miterLimit = stroke.miter;
          c.stroke(stroke.path);
        }
      }
      c.globalCompositeOperation = 'destination-out';
      // Geometry is opaque even when a cloak fades: its own interior and
      // overlaps must not reveal the strokes between sprite pixel rows.
      for (const body of this.channels.values()) {
        if (!body.faded) continue; // Opaque bodies are already removed by the shared body canvas.
        c.fill(body.path); c.fill(body.rectangles);
        for (const stroke of body.strokes.values()) {
          if (stroke.filled) { c.fill(stroke.path); continue; }
          c.lineWidth = stroke.width; c.lineCap = stroke.cap; c.lineJoin = stroke.join; c.miterLimit = stroke.miter;
          c.stroke(stroke.path);
        }
      }
      c.drawImage(bodies, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h);
      c.globalCompositeOperation = 'source-over';
      c.restore();
    }
    // Keep actual bodies out of the rings before inserting soft joins. The
    // portal mixes those joins into its opaque fire, rather than punching
    // translucent holes through both body and rim to expose scenery.
    const joined: Box[] = [];
    for (const channel of this.channels.values()) {
      if (channel.mergePixels && channel.pixelBounds && channel.radius > 0) joined.push(...this.closePixelBodies(channel, bodies));
    }
    return joined;
  }
  /** A soft morphological closing of pixel bodies only. Intersect the
   * feathered expanded union at its center and four corners, then insert its
   * black interior behind the real bodies. Narrow cracks become solid; wider
   * necks retain some fire until they close. No filters or scene readbacks. */
  private closePixelBodies(channel: Channel, bodies: HTMLCanvasElement): Box[] {
    const { pixelBounds: b, pixels } = channel, r = channel.radius;
    this.portal ??= document.createElement('canvas');
    const canvas = this.portal;
    if (canvas.width !== bodies.width || canvas.height !== bodies.height) { canvas.width = bodies.width; canvas.height = bodies.height; this.portalHeld = null; }
    const source = ctxOf(canvas);
    source.setTransform(1, 0, 0, 1, 0, 0); this.portalHeld = wipe(source, this.portalHeld);
    source.globalCompositeOperation = "source-over"; source.fillStyle = "#000";
    source.globalAlpha = .35; source.fill(pixels[0]);
    source.globalAlpha = .65; source.fill(pixels[1]);
    source.globalAlpha = 1; source.fill(pixels[2]);
    this.inner ??= document.createElement("canvas");
    if (this.inner.width !== canvas.width || this.inner.height !== canvas.height) { this.inner.width = canvas.width; this.inner.height = canvas.height; this.innerHeld = null; }
    const c = ctxOf(this.inner);
    c.setTransform(1, 0, 0, 1, 0, 0); this.innerHeld = wipe(c, this.innerHeld);
    const x = Math.max(0, Math.floor(b!.x0 - r * 2 - 2)), y = Math.max(0, Math.floor(b!.y0 - r * 2 - 2));
    const w = Math.min(canvas.width, Math.ceil(b!.x1 + r * 2 + 2)) - x, h = Math.min(canvas.height, Math.ceil(b!.y1 + r * 2 + 2)) - y;
    // The bands reach `r` past the bodies at most: all inside the box.
    if (w > 0 && h > 0) this.portalHeld = { x, y, w, h };
    if (w <= 0 || h <= 0) return [];
    this.innerHeld = { x, y, w, h };
    this.innerChannel = channel;
    // The bands lie in the channel's marked cells: close only those.
    const pieces = this.pieces(channel, { x, y, w, h });
    for (const p of pieces) {
      c.save(); c.beginPath(); c.rect(p.x, p.y, p.w, p.h); c.clip();
      c.globalCompositeOperation = "source-over"; c.drawImage(canvas, 0, 0);
      c.globalCompositeOperation = "destination-in";
      c.drawImage(canvas, -r, -r); c.drawImage(canvas, r, -r); c.drawImage(canvas, -r, r); c.drawImage(canvas, r, r);
      c.restore();
    }
    c.globalCompositeOperation = "source-over";
    const body = ctxOf(bodies);
    body.save(); body.setTransform(1, 0, 0, 1, 0, 0); body.globalAlpha = 1; body.globalCompositeOperation = "destination-over";
    // Bypass UnitOutline's sprite interception: this transient mask is not a
    // source sprite and must never be copied/read back or cached as one.
    for (const p of pieces) CanvasRenderingContext2D.prototype.drawImage.call(body, this.inner, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
    body.restore();
    return pieces;
  }

  /** A channel's paint's box on `canvas`, in whole pixels: its bounds and
   * the contour's reach (the whole canvas for unbounded paths), null if empty. */
  private box(channel: Channel, canvas: HTMLCanvasElement): Box | null {
    if (channel.unbounded) return { x: 0, y: 0, w: canvas.width, h: canvas.height };
    const b = channel.bounds, pad = channel.radius * 2 + 2;
    if (!b) return null;
    const x = Math.max(0, Math.floor(b.x0 - pad)), y = Math.max(0, Math.floor(b.y0 - pad));
    const w = Math.min(canvas.width, Math.ceil(b.x1 + pad)) - x, h = Math.min(canvas.height, Math.ceil(b.y1 + pad)) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }

  /** Every channel onto `c`; the portal's shows the burning dimension
   * through it unless `plain` (a mask for the torchlight's shine). */
  draw(c: Ctx, plain = false) {
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    for (const [ink, channel] of this.channels) {
      if (ink === PORTAL_UNIT_INK) this.drawPortal(c, channel, plain);
      else if (channel.held) { const b = channel.held; c.drawImage(channel.canvas, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h); }
    }
    c.restore();
  }
  /** The dimension painted only over the contour's box, then cut to it. */
  private drawPortal(c: Ctx, channel: Channel, plain = false) {
    const { canvas } = channel;
    let box = { x: 0, y: 0, w: canvas.width, h: canvas.height };
    if (!channel.unbounded) {
      const b = channel.bounds, pad = channel.radius * 2 + 2;
      if (!b) return;
      const x0 = Math.max(0, Math.floor(b.x0 - pad)), y0 = Math.max(0, Math.floor(b.y0 - pad));
      box = { x: x0, y: y0, w: Math.min(canvas.width, Math.ceil(b.x1 + pad)) - x0, h: Math.min(canvas.height, Math.ceil(b.y1 + pad)) - y0 };
      if (box.w <= 0 || box.h <= 0) return;
    }
    if (this.pixelPortals && !plain) { this.drawPixelPortal(c, channel, box); return; }
    const join = this.innerChannel === channel ? this.inner : null;
    // Only the cells the contour can reach: scattered Dark Ones need not
    // pay for the burning dimension over the empty screen between them.
    const pieces = this.pieces(channel, box);
    if (!pieces.length) return;
    if (plain && !join) {
      for (const p of pieces) c.drawImage(canvas, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      return;
    }
    // destination-in affects the whole destination, even for a cropped
    // drawImage. Keep fire in a local reusable surface so a lone dart cannot
    // pay for a full-DPR viewport mask. Chunked growth avoids resize churn.
    this.portalFire ??= document.createElement('canvas');
    const scratch = this.portalFire;
    const w = Math.min(canvas.width, Math.ceil(box.w / 64) * 64), h = Math.min(canvas.height, Math.ceil(box.h / 64) * 64);
    if (scratch.width < box.w || scratch.width > w * 2 || scratch.width > canvas.width) scratch.width = w;
    if (scratch.height < box.h || scratch.height > h * 2 || scratch.height > canvas.height) scratch.height = h;
    const s = ctxOf(scratch);
    s.setTransform(1, 0, 0, 1, 0, 0);
    if (plain) {
      s.globalCompositeOperation = 'source-over';
      for (const p of pieces) {
        const x = p.x - box.x, y = p.y - box.y;
        s.clearRect(x, y, p.w, p.h);
        s.drawImage(canvas, p.x, p.y, p.w, p.h, x, y, p.w, p.h);
      }
      // Torch shine belongs to the outer fire, never the black necks.
      s.globalCompositeOperation = 'destination-out';
      for (const p of pieces) s.drawImage(join!, p.x, p.y, p.w, p.h, p.x - box.x, p.y - box.y, p.w, p.h);
    } else {
      s.translate(-box.x, -box.y);
      paintPortal(s, pieces, this.seconds, globalThis.devicePixelRatio || 1);
      s.setTransform(1, 0, 0, 1, 0, 0);
      if (join) {
        s.globalCompositeOperation = 'source-atop';
        for (const p of pieces) s.drawImage(join, p.x, p.y, p.w, p.h, p.x - box.x, p.y - box.y, p.w, p.h);
      }
      // destination-in reaches the whole surface: scissor-clip per piece so Skia
      // stays on its fast axis-aligned clip path instead of building a compound clip mask.
      s.globalCompositeOperation = 'destination-in';
      for (const p of pieces) {
        const x = p.x - box.x, y = p.y - box.y;
        s.save(); s.beginPath(); s.rect(x, y, p.w, p.h); s.clip();
        s.drawImage(canvas, p.x, p.y, p.w, p.h, x, y, p.w, p.h);
        s.restore();
      }
    }
    s.globalCompositeOperation = 'source-over';
    for (const p of pieces) c.drawImage(scratch, p.x - box.x, p.y - box.y, p.w, p.h, p.x, p.y, p.w, p.h);
  }
  /** The same dimension and cut, painted at one pixel per half art pixel
   * (the contour's own width, `radius`) on the board's lattice and scaled
   * up nearest-neighbour, so the fire reads as pixel art finer than the
   * board's. The cut samples the contour once a pixel, so it is hard-edged. */
  private drawPixelPortal(c: Ctx, channel: Channel, box: { x: number; y: number; w: number; h: number }) {
    const k = Math.max(1, this.radius), { canvas } = channel;
    const ox = this.me - Math.floor(this.me / k) * k, oy = this.mf - Math.floor(this.mf / k) * k;
    const gx = Math.floor((box.x - ox) / k), gy = Math.floor((box.y - oy) / k);
    const gw = Math.ceil((box.x + box.w - ox) / k) - gx, gh = Math.ceil((box.y + box.h - oy) / k) - gy;
    if (gw <= 0 || gh <= 0) return;
    const x0 = ox + gx * k, y0 = oy + gy * k;
    this.portalPixels ??= document.createElement('canvas');
    const low = this.portalPixels;
    if (low.width < gw || low.width > gw * 2 + 64) low.width = Math.ceil(gw / 32) * 32;
    if (low.height < gh || low.height > gh * 2 + 64) low.height = Math.ceil(gh / 32) * 32;
    const l = ctxOf(low);
    l.setTransform(1 / k, 0, 0, 1 / k, -x0 / k, -y0 / k);
    paintPortal(l, { x: x0, y: y0, w: gw * k, h: gh * k }, this.seconds, globalThis.devicePixelRatio || 1);
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.imageSmoothingEnabled = false;
    // Nearest-neighbour downscaling samples each pixel's middle.
    const sample = (from: HTMLCanvasElement) => l.drawImage(from, x0, y0, gw * k, gh * k, 0, 0, gw, gh);
    const join = this.innerChannel === channel ? this.inner : null;
    if (join) { l.globalCompositeOperation = 'source-atop'; sample(join); }
    l.globalCompositeOperation = 'destination-in'; sample(canvas);
    l.globalCompositeOperation = 'source-over';
    const smooth = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = false;
    c.drawImage(low, 0, 0, gw, gh, x0, y0, gw * k, gh * k);
    c.imageSmoothingEnabled = smooth;
  }
}

/** Clears what `c` (identity transform) holds; it then holds nothing. */
function wipe(c: Ctx, held: Held): Held {
  if (held) c.clearRect(held.x, held.y, held.w, held.h);
  return null;
}

export type BodyShape = { path: Path2D; x0: number; y0: number; x1: number; y1: number };

/** Cached body geometry and tight solid-pixel bounds from the same small sprite
 * readback used to remove baked rims. Cropping is intersected before scaling,
 * so cape crops stay bounded. */
export function bodyShape(data: Uint8ClampedArray, w: number, h: number, sx = 0, sy = 0, sw = w, sh = h): BodyShape {
  const path = new Path2D();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = Math.max(0, Math.floor(sy)); y < Math.min(h, Math.ceil(sy + sh)); y++) {
    let x = Math.max(0, Math.floor(sx));
    const end = Math.min(w, Math.ceil(sx + sw));
    while (x < end) {
      if (data[(y * w + x) * 4 + 3] < 128) { x++; continue; }
      const start = x++;
      while (x < end && data[(y * w + x) * 4 + 3] >= 128) x++;
      const left = Math.max(start, sx), top = Math.max(y, sy);
      const right = Math.min(x, sx + sw), bottom = Math.min(y + 1, sy + sh);
      path.rect(left, top, right - left, bottom - top);
      if (left < x0) x0 = left;
      if (top < y0) y0 = top;
      if (right > x1) x1 = right;
      if (bottom > y1) y1 = bottom;
    }
  }
  return x1 > x0 ? { path, x0, y0, x1, y1 } : { path, x0: 0, y0: 0, x1: 0, y1: 0 };
}

/** Cached body geometry from the same small sprite readback used to remove
 * baked rims. Cropping is intersected before scaling, so cape crops stay bounded. */
export function bodyPath(data: Uint8ClampedArray, w: number, h: number, sx = 0, sy = 0, sw = w, sh = h) {
  return bodyShape(data, w, h, sx, sy, sw, sh).path;
}
