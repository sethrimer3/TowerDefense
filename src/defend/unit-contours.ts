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
type PixelRow = { y: number; h: number; radius: number; spans: [number, number][]; sorted: boolean };
type Box = { x: number; y: number; w: number; h: number };
/** The part of a scratch canvas that may hold paint: null when clear. */
type Held = Box | null;
/** Which `CELL`-pixel squares of the screen a channel's paint may reach. */
type Cells = { on: Uint8Array; cols: number; rows: number; any: boolean };
const CELL = 64;
/** `ortho`: the contour reaches out edge to edge only, no corners (`outline-corners.ts`). */
type Channel = { ortho: boolean; held: Held; cells?: Cells; pixels: Path2D[]; pixelRows: Map<string, PixelRow>; pixelBounds: Bounds | null; radius: number; unbounded: boolean; mergePixels: boolean; bounds: Bounds | null; faded: boolean; rectangles: Path2D; expanded: Path2D; path: Path2D; strokes: Map<string, Stroke>; canvas: HTMLCanvasElement; c: Ctx };
export class UnitContours {
  private channels = new Map<string, Channel>();
  private ink: string | undefined;
  private matrix = new DOMMatrix();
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

  begin(c: Ctx, width: number) {
    this.screenWidth = c.canvas.width; this.screenHeight = c.canvas.height;
    this.matrix = c.getTransform(); this.scale = Math.hypot(this.matrix.a, this.matrix.b);
    this.innerChannel = null; this.pixelMode = false; this.radius = width * this.scale; this.ink = undefined; this.pen = new Path2D(); this.penBounds = null; this.penUnbounded = false; this.penRects.length = 0; this.rectOnly = true; this.bodyPixels = 0;
    for (const [ink, channel] of this.channels) {
      channel.pixels = [new Path2D(), new Path2D(), new Path2D()]; channel.pixelRows.clear(); channel.pixelBounds = null; channel.radius = this.radiusOf(ink); channel.ortho = orthogonal(inkPart(ink)); channel.unbounded = false; channel.path = new Path2D(); channel.rectangles = new Path2D(); channel.expanded = new Path2D(); channel.strokes.clear(); channel.faded = false; channel.mergePixels = false; channel.bounds = null;
      if (channel.cells?.any) { channel.cells.on.fill(0); channel.cells.any = false; }
      if (channel.canvas.width !== c.canvas.width || channel.canvas.height !== c.canvas.height) {
        channel.canvas.width = c.canvas.width; channel.canvas.height = c.canvas.height; channel.held = null;
      }
      channel.held = wipe(channel.c, channel.held);
    }
  }
  select(ink?: string) { this.ink = ink; this.pixelMode = false; }
  private radiusOf(ink: string) { return ink === PORTAL_UNIT_INK ? this.radius * PORTAL_CONTOUR_WIDTH : this.radius; }
  transform(c: Ctx) { this.matrix = c.getTransform(); }
  private channel() {
    if (!this.ink) return;
    let channel = this.channels.get(this.ink);
    if (!channel) {
      const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
      this.channels.set(this.ink, (channel = { ortho: orthogonal(inkPart(this.ink)), held: null, pixels: [new Path2D(), new Path2D(), new Path2D()], pixelRows: new Map(), pixelBounds: null, radius: this.radiusOf(this.ink), unbounded: false, mergePixels: false, bounds: null, faded: false, rectangles: new Path2D(), expanded: new Path2D(), path: new Path2D(), strokes: new Map(), canvas, c }));
    }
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
  private bound(channel: Channel, b: Bounds | null, matrix = this.matrix, pad = 0) {
    if (!b) return;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, hw = (b.x1 - b.x0) / 2, hh = (b.y1 - b.y0) / 2;
    const x = matrix.a * cx + matrix.c * cy + matrix.e, y = matrix.b * cx + matrix.d * cy + matrix.f;
    const rx = Math.abs(matrix.a) * hw + Math.abs(matrix.c) * hh + pad, ry = Math.abs(matrix.b) * hw + Math.abs(matrix.d) * hh + pad;
    const x0 = x - rx, y0 = y - ry, x1 = x + rx, y1 = y + ry;
    this.mark(channel, x0, y0, x1, y1);
    const old = channel.bounds;
    if (old) { old.x0 = Math.min(old.x0, x0); old.y0 = Math.min(old.y0, y0); old.x1 = Math.max(old.x1, x1); old.y1 = Math.max(old.y1, y1); }
    else channel.bounds = { x0, y0, x1, y1 };
  }
  /** Marks the cells a box of paint reaches, padded like `box`. */
  private mark(channel: Channel, x0: number, y0: number, x1: number, y1: number) {
    const cols = Math.ceil(this.screenWidth / CELL), rows = Math.ceil(this.screenHeight / CELL);
    let cells = channel.cells;
    if (!cells || cells.cols !== cols || cells.rows !== rows) cells = channel.cells = { on: new Uint8Array(cols * rows), cols, rows, any: false };
    const pad = channel.radius * 2 + 2;
    if (!(x0 - pad <= x1 + pad && y0 - pad <= y1 + pad)) { cells.on.fill(1); cells.any = true; return; }
    const c0 = Math.max(0, Math.floor((x0 - pad) / CELL)), c1 = Math.min(cols - 1, Math.floor((x1 + pad) / CELL));
    const r0 = Math.max(0, Math.floor((y0 - pad) / CELL)), r1 = Math.min(rows - 1, Math.floor((y1 + pad) / CELL));
    for (let r = r0; r <= r1; r++) cells.on.fill(1, r * cols + c0, r * cols + c1 + 1);
    if (c0 <= c1 && r0 <= r1) cells.any = true;
  }
  /** `box` split into the rectangles of marked cells, runs merged across
   * rows; the whole box if the channel is unbounded or has no cells. */
  private pieces(channel: Channel, box: Box): Box[] {
    const cells = channel.cells;
    if (channel.unbounded || !cells || cells.cols !== Math.ceil(this.screenWidth / CELL) || cells.rows !== Math.ceil(this.screenHeight / CELL)) return [box];
    return cellPieces(cells.on, cells.cols, cells.rows, CELL, box);
  }
  rect(x: number, y: number, w: number, h: number) {
    if (!w || !h) return;
    const channel = this.channel(); if (!channel) return;
    const m = this.matrix;
    if (m.b === 0 && m.c === 0) {
      const x0 = x * m.a + m.e, y0 = y * m.d + m.f, x1 = (x + w) * m.a + m.e, y1 = (y + h) * m.d + m.f;
      const left = Math.min(x0, x1), top = Math.min(y0, y1), width = Math.abs(x1 - x0), height = Math.abs(y1 - y0);
      // Pixel crowds need only a batched union of expanded rectangles, avoiding
      // the stroker's extra geometry for thousands of tiny square bodies.
      const r = this.pixelRadius(channel, width, height);
      const margin = channel.radius * 2 + 2;
      if (left + width + margin < 0 || top + height + margin < 0 || left - margin > this.screenWidth || top - margin > this.screenHeight) return;
      if (this.pixelMode) {
        // Merge overlapping intervals before giving the four expanded paths
        // to Canvas. Packed ranks otherwise rasterize thousands of redundant
        // intersections in every band. Exact rows preserve fractional edges.
        const key = `${top}:${height}:${r}`;
        let row = channel.pixelRows.get(key);
        if (!row) channel.pixelRows.set(key, row = { y: top, h: height, radius: r, spans: [], sorted: true });
        if (row.spans.length && left < row.spans[row.spans.length - 1][0]) row.sorted = false;
        row.spans.push([left, left + width]);
        const b = channel.pixelBounds;
        if (b) { b.x0 = Math.min(b.x0, left); b.y0 = Math.min(b.y0, top); b.x1 = Math.max(b.x1, left + width); b.y1 = Math.max(b.y1, top + height); }
        else channel.pixelBounds = { x0: left, y0: top, x1: left + width, y1: top + height };
      } else if (channel.ortho) { channel.expanded.rect(left - r, top, width + 2 * r, height); channel.expanded.rect(left, top - r, width, height + 2 * r); }
      else channel.expanded.rect(left - r, top - r, width + 2 * r, height + 2 * r);
      this.mark(channel, left, top, left + width, top + height);
      const box = channel.bounds;
      if (box) { box.x0 = Math.min(box.x0, left); box.y0 = Math.min(box.y0, top); box.x1 = Math.max(box.x1, left + width); box.y1 = Math.max(box.y1, top + height); }
      else channel.bounds = { x0: left, y0: top, x1: left + width, y1: top + height };
      if (channel.faded) channel.rectangles.rect(left, top, width, height);
    } else {
      const path = new Path2D(); path.rect(x, y, w, h);
      this.bound(channel, { x0: Math.min(x, x + w), y0: Math.min(y, y + h), x1: Math.max(x, x + w), y1: Math.max(y, y + h) });
      this.bodyPath(channel, path, m, w, h);
    }
  }
  /** Artist replacements and rotated pixel bodies use the same widths. */
  private bodyPath(channel: Channel, path: Path2D, matrix: DOMMatrix, w: number, h: number) {
    if (this.pixelMode) {
      const scale = Math.hypot(this.matrix.a, this.matrix.b), radius = this.pixelRadius(channel, Math.abs(w) * scale, Math.abs(h) * scale), key = `body:${radius}`;
      let stroke = channel.strokes.get(key);
      if (!stroke) channel.strokes.set(key, (stroke = { path: new Path2D(), width: 0, cap: 'butt', join: 'miter', miter: 10, radius, filled: true }));
      stroke.path.addPath(path, matrix);
    } else channel.path.addPath(path, matrix);
  }
  image(path: Path2D, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) {
    const channel = this.channel(); if (!channel || !sw || !sh) return;
    this.bound(channel, { x0: Math.min(x, x + w), y0: Math.min(y, y + h), x1: Math.max(x, x + w), y1: Math.max(y, y + h) }, this.matrix, channel.radius * 10);
    this.bodyPath(channel, path, this.matrix.translate(x, y).scale(w / sw, h / sh).translate(-sx, -sy), w, h);
  }
  path(name: string, args: unknown[]) {
    if (name === 'beginPath') { this.pen = new Path2D(); this.penRects.length = 0; this.rectOnly = true; this.penBounds = null; this.penUnbounded = false; }
    else {
      (this.pen as unknown as Record<string, (...args: unknown[]) => void>)[name](...args);
      if (name === 'rect' && this.rectOnly) { const a = args as number[]; this.penRects.push(a[0], a[1], a[2], a[3], this.bodyPixels); }
      else this.rectOnly = false;
      const a = args as number[];
      const point = (x: number, y: number) => {
        const b = this.penBounds;
        if (b) { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); }
        else this.penBounds = { x0: x, y0: y, x1: x, y1: y };
      };
      if (name === 'rect' || name === 'roundRect') { point(a[0], a[1]); point(a[0] + a[2], a[1] + a[3]); }
      else if (name === 'arc' || name === 'ellipse') {
        const r = name === 'arc' ? a[2] : Math.max(a[2], a[3]);
        point(a[0] - r, a[1] - r); point(a[0] + r, a[1] + r);
      } else if (name === 'moveTo' || name === 'lineTo' || name === 'bezierCurveTo' || name === 'quadraticCurveTo') {
        for (let i = 0; i < a.length; i += 2) point(a[i], a[i + 1]);
      } else if (name !== 'closePath') this.penUnbounded = true;
    }
  }
  fill(path?: Path2D) {
    if (!path && this.rectOnly && this.penRects.length) {
      const body = this.bodyPixels;
      for (let i = 0; i < this.penRects.length; i += 5) { this.bodyPixels = this.penRects[i + 4]; this.rect(this.penRects[i], this.penRects[i + 1], this.penRects[i + 2], this.penRects[i + 3]); }
      this.bodyPixels = body;
    } else { const channel = this.channel(); if (channel) {
      channel.path.addPath(path ?? this.pen, this.matrix);
      if (path || this.penUnbounded) channel.unbounded = true;
      else this.bound(channel, this.penBounds, this.matrix, channel.radius * 10);
    } }
  }
  stroke(c: Ctx, path?: Path2D) {
    const channel = this.channel(); if (!channel) return;
    const width = c.lineWidth * Math.hypot(this.matrix.a, this.matrix.b);
    const key = `${width}:${c.lineCap}:${c.lineJoin}:${c.miterLimit}`;
    let stroke = channel.strokes.get(key);
    if (!stroke) channel.strokes.set(key, (stroke = { path: new Path2D(), width, cap: c.lineCap, join: c.lineJoin, miter: c.miterLimit }));
    stroke.path.addPath(path ?? this.pen, this.matrix);
    if (path || this.penUnbounded) channel.unbounded = true;
    else this.bound(channel, this.penBounds, this.matrix, (width / 2 + channel.radius) * Math.max(c.lineCap === 'square' ? Math.SQRT2 : 1, c.lineJoin === 'miter' ? c.miterLimit : 1));
  }
  /** Rebuilt only with the existing combat cache. Subtract the union of every
   * unit body, including opposing/neutral units, to suppress all overlap seams.
   * Returns the rectangles of what it added to `bodies` (the soft joins). */
  finish(bodies: HTMLCanvasElement): Box[] {
    for (const [ink, channel] of this.channels) {
      for (const row of channel.pixelRows.values()) {
        if (!row.sorted) row.spans.sort((a, b) => a[0] - b[0]);
        for (let band = 0; band < 3; band++) {
          const pad = row.radius * (1 - band * .25), path = channel.pixels[band];
          let left = Infinity, right = -Infinity;
          const emit = () => {
            path.rect(left, row.y - pad, right - left, row.h + 2 * pad);
            if (band === 0) channel.expanded.rect(left, row.y - (channel.ortho ? 0 : pad), right - left, row.h + (channel.ortho ? 0 : 2 * pad));
          };
          // Orthogonal: each span reaches up and down only over its own width.
          if (band === 0 && channel.ortho) for (const [x0, x1] of row.spans) channel.expanded.rect(x0, row.y - pad, x1 - x0, row.h + 2 * pad);
          for (const [x0, x1] of row.spans) {
            if (x0 - pad > right) { if (right > left) emit(); left = x0 - pad; }
            right = Math.max(right, x1 + pad);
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
    const source = canvas.getContext('2d')!;
    source.setTransform(1, 0, 0, 1, 0, 0); this.portalHeld = wipe(source, this.portalHeld);
    source.globalCompositeOperation = "source-over"; source.fillStyle = "#000";
    source.globalAlpha = .35; source.fill(pixels[0]);
    source.globalAlpha = .65; source.fill(pixels[1]);
    source.globalAlpha = 1; source.fill(pixels[2]);
    this.inner ??= document.createElement("canvas");
    if (this.inner.width !== canvas.width || this.inner.height !== canvas.height) { this.inner.width = canvas.width; this.inner.height = canvas.height; this.innerHeld = null; }
    const c = this.inner.getContext("2d")!;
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
    const body = bodies.getContext("2d")!;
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
    const s = scratch.getContext('2d')!;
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
      // destination-in reaches the whole surface: clip once to all pieces.
      s.save(); s.beginPath();
      for (const p of pieces) s.rect(p.x - box.x, p.y - box.y, p.w, p.h);
      s.clip();
      s.globalCompositeOperation = 'destination-in';
      s.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      s.restore();
    }
    s.globalCompositeOperation = 'source-over';
    for (const p of pieces) c.drawImage(scratch, p.x - box.x, p.y - box.y, p.w, p.h, p.x, p.y, p.w, p.h);
  }
  /** The same dimension and cut, painted at one pixel per half art pixel
   * (the contour's own width, `radius`) on the board's lattice and scaled
   * up nearest-neighbour, so the fire reads as pixel art finer than the
   * board's. The cut samples the contour once a pixel, so it is hard-edged. */
  private drawPixelPortal(c: Ctx, channel: Channel, box: { x: number; y: number; w: number; h: number }) {
    const k = Math.max(1, this.radius), { canvas } = channel, m = this.matrix;
    const ox = m.e - Math.floor(m.e / k) * k, oy = m.f - Math.floor(m.f / k) * k;
    const gx = Math.floor((box.x - ox) / k), gy = Math.floor((box.y - oy) / k);
    const gw = Math.ceil((box.x + box.w - ox) / k) - gx, gh = Math.ceil((box.y + box.h - oy) / k) - gy;
    if (gw <= 0 || gh <= 0) return;
    const x0 = ox + gx * k, y0 = oy + gy * k;
    this.portalPixels ??= document.createElement('canvas');
    const low = this.portalPixels;
    if (low.width < gw || low.width > gw * 2 + 64) low.width = Math.ceil(gw / 32) * 32;
    if (low.height < gh || low.height > gh * 2 + 64) low.height = Math.ceil(gh / 32) * 32;
    const l = low.getContext('2d')!;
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

/** Cached body geometry from the same small sprite readback used to remove
 * baked rims. Cropping is intersected before scaling, so cape crops stay bounded. */
export function bodyPath(data: Uint8ClampedArray, w: number, h: number, sx = 0, sy = 0, sw = w, sh = h) {
  const path = new Path2D();
  for (let y = Math.max(0, Math.floor(sy)); y < Math.min(h, Math.ceil(sy + sh)); y++) {
    let x = Math.max(0, Math.floor(sx));
    const end = Math.min(w, Math.ceil(sx + sw));
    while (x < end) {
      if (data[(y * w + x) * 4 + 3] < 128) { x++; continue; }
      const start = x++;
      while (x < end && data[(y * w + x) * 4 + 3] >= 128) x++;
      const left = Math.max(start, sx), top = Math.max(y, sy);
      path.rect(left, top, Math.min(x, sx + sw) - left, Math.min(y + 1, sy + sh) - top);
    }
  }
  return path;
}
