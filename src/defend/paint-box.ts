/** The screen box a scratch canvas's paint may cover since it was last
 * cleared, so a frame can clear and copy that box only, never the whole
 * screen. It watches the context's own drawing calls: images and rectangles
 * by their corners, paths by every point added (arcs and ellipses by their
 * square), strokes padded by their widest join. Anything it cannot bound,
 * such as text, pixel writes, a shadow, a filter or a `Path2D`, marks the
 * whole canvas. Every bound is generous: a larger box costs time, never
 * pixels. */
type Ctx = CanvasRenderingContext2D;
export type Box = { x: number; y: number; w: number; h: number };

/** Each watched context's box, for calls that bypass its watched methods. */
const watched = new WeakMap<Ctx, PaintBox>();

/** Records paint drawn on `c` around its watched methods (such as through
 * `CanvasRenderingContext2D.prototype`): the user-space box from (`x0`, `y0`)
 * to (`x1`, `y1`), widened by `pad` user units. No-op on an unwatched `c`. */
export function painted(c: Ctx, x0: number, y0: number, x1: number, y1: number, pad = 0) {
  watched.get(c)?.user(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), pad);
}

/** `box` (or everything) split into the rectangles of the marked cells of a
 * `cols` x `rows` grid of `cell`-pixel squares: runs along each row, merged
 * down while they repeat. The rectangles never overlap. */
export function cellPieces(on: Uint8Array, cols: number, rows: number, cell: number, box: Box): Box[] {
  const out: Box[] = [];
  let open = new Map<string, Box>(), runs = new Map<string, Box>();
  const r0 = Math.max(0, Math.floor(box.y / cell)), r1 = Math.min(rows - 1, Math.floor((box.y + box.h - 1) / cell));
  const c0 = Math.max(0, Math.floor(box.x / cell)), c1 = Math.min(cols - 1, Math.floor((box.x + box.w - 1) / cell));
  for (let r = r0; r <= r1 + 1; r++) {
    runs.clear();
    if (r <= r1) {
      const y = Math.max(box.y, r * cell), y1 = Math.min(box.y + box.h, (r + 1) * cell);
      for (let c = c0; c <= c1; c++) {
        if (!on[r * cols + c]) continue;
        let e = c; while (e < c1 && on[r * cols + e + 1]) e++;
        const x = Math.max(box.x, c * cell), x1 = Math.min(box.x + box.w, (e + 1) * cell), key = `${x}:${x1}`;
        const prior = open.get(key);
        if (prior) { prior.h = y1 - prior.y; runs.set(key, prior); }
        else runs.set(key, { x, y, w: x1 - x, h: y1 - y });
        c = e;
      }
    }
    for (const [key, b] of open) if (runs.get(key) !== b) out.push(b);
    const t = open; open = runs; runs = t;
  }
  return out;
}

/** Cells of a `PaintBox`'s grid, in screen pixels. */
const CELL = 32;

function findDescriptor(obj: object, prop: string): PropertyDescriptor | undefined {
  let cur: object | null = obj;
  while (cur) {
    const d = Object.getOwnPropertyDescriptor(cur, prop);
    if (d) return d;
    cur = Object.getPrototypeOf(cur);
  }
  return undefined;
}

export class PaintBox {
  private cells = new Uint8Array(0); private cols = 0; private rows = 0; private any = false;
  private x0 = Infinity; private y0 = Infinity; private x1 = -Infinity; private y1 = -Infinity;
  private px0 = Infinity; private py0 = Infinity; private px1 = -Infinity; private py1 = -Infinity;
  private all = false;
  private ma = 1; private mb = 0; private mc = 0; private md = 1; private me = 0; private mf = 0;
  private mValid = false;
  private mStack = new Float64Array(64 * 6);
  private mValidStack = new Uint8Array(64);
  private saveDepth = 0;
  private trackFancy = false;
  private fancy = true;
  private extraPad = 0;

  /** Extra screen-pixel padding added to each recorded draw before cell
   * quantization (used when a downstream pass dilates the layer). */
  setPad(pad: number) { this.extraPad = pad > 0 ? Math.ceil(pad) : 0; }

  constructor(private readonly c: Ctx) {
    watched.set(c, this);
    this.syncGrid();
    this.installFancyWatch();
    const owner = this;
    const patch = c as unknown as Record<string, (...a: any[]) => unknown>;

    const origSave = patch.save;
    patch.save = function save() {
      const d = owner.saveDepth;
      if (d >= owner.mValidStack.length) {
        const nextLen = owner.mValidStack.length * 2;
        const nv = new Uint8Array(nextLen); nv.set(owner.mValidStack); owner.mValidStack = nv;
        const nm = new Float64Array(nextLen * 6); nm.set(owner.mStack); owner.mStack = nm;
      }
      if (owner.mValid) {
        owner.mValidStack[d] = 1;
        const i = d * 6, st = owner.mStack;
        st[i] = owner.ma; st[i + 1] = owner.mb; st[i + 2] = owner.mc;
        st[i + 3] = owner.md; st[i + 4] = owner.me; st[i + 5] = owner.mf;
      } else {
        owner.mValidStack[d] = 0;
      }
      owner.saveDepth = d + 1;
      return origSave.call(c);
    };
    const origRestore = patch.restore;
    patch.restore = function restore() {
      if (owner.saveDepth > 0) {
        const d = --owner.saveDepth;
        if (owner.mValidStack[d]) {
          const i = d * 6, st = owner.mStack;
          owner.ma = st[i]; owner.mb = st[i + 1]; owner.mc = st[i + 2];
          owner.md = st[i + 3]; owner.me = st[i + 4]; owner.mf = st[i + 5];
          owner.mValid = true;
        } else {
          owner.mValid = false;
        }
      } else {
        owner.mValid = false;
      }
      return origRestore.call(c);
    };
    const origSetTransform = patch.setTransform;
    patch.setTransform = function setTransform(a?: number | DOMMatrix2DInit, b?: number, cc?: number, d?: number, e?: number, f?: number) {
      const n = arguments.length;
      if (n === 0) {
        owner.ma = 1; owner.mb = 0; owner.mc = 0; owner.md = 1; owner.me = 0; owner.mf = 0; owner.mValid = true;
        return origSetTransform.call(c);
      }
      if (n === 1) {
        const m = a as DOMMatrix2DInit | undefined;
        if (m && typeof m === "object" && (m as DOMMatrix).is2D !== false) {
          const ma = m.a ?? m.m11 ?? 1, mb = m.b ?? m.m12 ?? 0, mc = m.c ?? m.m21 ?? 0;
          const md = m.d ?? m.m22 ?? 1, me = m.e ?? m.m41 ?? 0, mf = m.f ?? m.m42 ?? 0;
          if (Number.isFinite(ma + mb + mc + md + me + mf)) {
            owner.ma = ma; owner.mb = mb; owner.mc = mc; owner.md = md; owner.me = me; owner.mf = mf; owner.mValid = true;
          } else owner.mValid = false;
        } else owner.mValid = false;
        return origSetTransform.call(c, a);
      }
      if (n === 6 && Number.isFinite((a as number) + b! + cc! + d! + e! + f!)) {
        owner.ma = a as number; owner.mb = b!; owner.mc = cc!; owner.md = d!; owner.me = e!; owner.mf = f!; owner.mValid = true;
      } else {
        owner.mValid = false;
      }
      return origSetTransform.call(c, a, b, cc, d, e, f);
    };
    const origResetTransform = patch.resetTransform;
    if (origResetTransform) {
      patch.resetTransform = function resetTransform() {
        owner.ma = 1; owner.mb = 0; owner.mc = 0; owner.md = 1; owner.me = 0; owner.mf = 0; owner.mValid = true;
        return origResetTransform.call(c);
      };
    }
    const origTransform = patch.transform;
    patch.transform = function transform(a: number, b: number, cc: number, d: number, e: number, f: number) {
      if (owner.mValid) {
        const pa = owner.ma, pb = owner.mb, pc = owner.mc, pd = owner.md;
        owner.ma = pa * a + pc * b; owner.mb = pb * a + pd * b;
        owner.mc = pa * cc + pc * d; owner.md = pb * cc + pd * d;
        owner.me += pa * e + pc * f; owner.mf += pb * e + pd * f;
      }
      return origTransform.call(c, a, b, cc, d, e, f);
    };
    const origTranslate = patch.translate;
    patch.translate = function translate(x: number, y: number) {
      if (owner.mValid) {
        owner.me += owner.ma * x + owner.mc * y;
        owner.mf += owner.mb * x + owner.md * y;
      }
      return origTranslate.call(c, x, y);
    };
    const origScale = patch.scale;
    patch.scale = function scale(x: number, y: number) {
      if (owner.mValid) {
        owner.ma *= x; owner.mb *= x; owner.mc *= y; owner.md *= y;
      }
      return origScale.call(c, x, y);
    };
    const origRotate = patch.rotate;
    patch.rotate = function rotate(angle: number) {
      if (owner.mValid) {
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const a = owner.ma, b = owner.mb, cc = owner.mc, d = owner.md;
        owner.ma = a * cos + cc * sin; owner.mb = b * cos + d * sin;
        owner.mc = cc * cos - a * sin; owner.md = d * cos - b * sin;
      }
      return origRotate.call(c, angle);
    };

    const origBeginPath = patch.beginPath;
    patch.beginPath = function beginPath() {
      owner.px0 = owner.py0 = Infinity; owner.px1 = owner.py1 = -Infinity;
      return origBeginPath.call(c);
    };
    const origMoveTo = patch.moveTo;
    patch.moveTo = function moveTo(x: number, y: number) { owner.pen(x, y); return origMoveTo.call(c, x, y); };
    const origLineTo = patch.lineTo;
    patch.lineTo = function lineTo(x: number, y: number) { owner.pen(x, y); return origLineTo.call(c, x, y); };
    const origRect = patch.rect;
    patch.rect = function rect(x: number, y: number, w: number, h: number) { owner.penBox(x, y, x + w, y + h); return origRect.call(c, x, y, w, h); };
    const origRoundRect = patch.roundRect;
    if (origRoundRect) {
      patch.roundRect = function roundRect(x: number, y: number, w: number, h: number, radii?: unknown) {
        owner.penBox(x, y, x + w, y + h);
        return arguments.length > 4 ? origRoundRect.call(c, x, y, w, h, radii) : origRoundRect.call(c, x, y, w, h);
      };
    }
    const origArc = patch.arc;
    patch.arc = function arc(x: number, y: number, r: number, s: number, e: number, ccw?: boolean) {
      owner.penBox(x - r, y - r, x + r, y + r);
      return arguments.length > 5 ? origArc.call(c, x, y, r, s, e, ccw) : origArc.call(c, x, y, r, s, e);
    };
    const origEllipse = patch.ellipse;
    patch.ellipse = function ellipse(x: number, y: number, rx: number, ry: number, rot: number, s: number, e: number, ccw?: boolean) {
      const r = rx > ry ? rx : ry;
      owner.penBox(x - r, y - r, x + r, y + r);
      return arguments.length > 7 ? origEllipse.call(c, x, y, rx, ry, rot, s, e, ccw) : origEllipse.call(c, x, y, rx, ry, rot, s, e);
    };
    const origArcTo = patch.arcTo;
    patch.arcTo = function arcTo(x1: number, y1: number, x2: number, y2: number, r: number) {
      owner.pen(x1, y1); owner.pen(x2, y2);
      return origArcTo.call(c, x1, y1, x2, y2, r);
    };
    const origQuad = patch.quadraticCurveTo;
    patch.quadraticCurveTo = function quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      owner.pen(cpx, cpy); owner.pen(x, y);
      return origQuad.call(c, cpx, cpy, x, y);
    };
    const origBezier = patch.bezierCurveTo;
    patch.bezierCurveTo = function bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) {
      owner.pen(cp1x, cp1y); owner.pen(cp2x, cp2y); owner.pen(x, y);
      return origBezier.call(c, cp1x, cp1y, cp2x, cp2y, x, y);
    };
    const origFillRect = patch.fillRect;
    patch.fillRect = function fillRect(x: number, y: number, w: number, h: number) {
      if (owner.plain()) owner.rect(x, y, x + w, y + h, 0);
      return origFillRect.call(c, x, y, w, h);
    };
    const origStrokeRect = patch.strokeRect;
    patch.strokeRect = function strokeRect(x: number, y: number, w: number, h: number) {
      if (owner.plain()) owner.rect(x, y, x + w, y + h, owner.reach());
      return origStrokeRect.call(c, x, y, w, h);
    };
    const origFill = patch.fill;
    patch.fill = function fill(a?: unknown, b?: unknown) {
      if (owner.plain() && !(a instanceof Path2D)) owner.addPen(0); else owner.all = true;
      const n = arguments.length;
      if (n === 0) return origFill.call(c);
      if (n === 1) return origFill.call(c, a);
      return origFill.call(c, a, b);
    };
    const origStroke = patch.stroke;
    patch.stroke = function stroke(a?: unknown) {
      if (owner.plain() && !(a instanceof Path2D)) owner.addPen(owner.reach()); else owner.all = true;
      return arguments.length === 0 ? origStroke.call(c) : origStroke.call(c, a);
    };
    for (const name of ["fillText", "strokeText", "putImageData", "drawFocusIfNeeded"]) {
      const orig = patch[name];
      if (orig) patch[name] = function (...args: unknown[]) { owner.all = true; return orig.apply(c, args); };
    }
    const draw = patch.drawImage;
    patch.drawImage = function drawImage(img: CanvasImageSource, a: number, b: number, w?: number, h?: number, dx?: number, dy?: number, dw?: number, dh?: number) {
      const n = arguments.length;
      if (owner.plain()) {
        if (n > 5) owner.rect(dx!, dy!, dx! + dw!, dy! + dh!, 0);
        else if (n > 3) owner.rect(a, b, a + w!, b + h!, 0);
        else {
          const s = img as { naturalWidth?: number; width?: unknown; height?: unknown; naturalHeight?: number };
          const iw = s.naturalWidth ?? s.width, ih = s.naturalHeight ?? s.height;
          if (typeof iw === "number" && typeof ih === "number") owner.rect(a, b, a + iw, b + ih, 0);
          else owner.all = true;
        }
      }
      if (n <= 3) return draw.call(c, img, a, b);
      if (n <= 5) return draw.call(c, img, a, b, w, h);
      return draw.call(c, img, a, b, w, h, dx, dy, dw, dh);
    } as unknown as (...a: unknown[]) => unknown;
  }

  private liveFancy() {
    const c = this.c;
    return Boolean((c.filter && c.filter !== "none") || c.shadowBlur > 0 || c.shadowOffsetX || c.shadowOffsetY);
  }

  private installFancyWatch() {
    const c = this.c, owner = this;
    const props = ["filter", "shadowBlur", "shadowOffsetX", "shadowOffsetY"] as const;
    const descs = props.map((p) => findDescriptor(c, p));
    if (descs.some((d) => !d || !d.get || !d.set || d.configurable === false)) {
      this.trackFancy = false;
      this.fancy = true;
      return;
    }
    try {
      for (let i = 0; i < props.length; i++) {
        const p = props[i], get = descs[i]!.get!, set = descs[i]!.set!;
        Object.defineProperty(c, p, {
          configurable: true,
          enumerable: descs[i]!.enumerable ?? true,
          get() { return get.call(this); },
          set(v: unknown) {
            if (p === "filter" ? (v && v !== "none") : (p === "shadowBlur" ? (v as number) > 0 : Boolean(v))) owner.fancy = true;
            set.call(this, v);
          },
        });
      }
      this.trackFancy = true;
      this.fancy = this.liveFancy();
    } catch {
      this.trackFancy = false;
      this.fancy = true;
    }
  }

  private syncGrid() {
    const { width, height } = this.c.canvas;
    const cols = Math.ceil(width / CELL), rows = Math.ceil(height / CELL);
    if (cols !== this.cols || rows !== this.rows) {
      this.cols = cols; this.rows = rows;
      this.cells = new Uint8Array(cols * rows);
      this.any = false;
    }
  }

  /** Paint that stays inside its geometry: no shadow or filter. */
  private plain() {
    if (this.all) return false;
    if (!this.fancy) return true;
    if (this.liveFancy()) {
      this.all = true;
      return false;
    }
    return true;
  }
  private syncMatrix() {
    const m = this.c.getTransform();
    this.ma = m.a; this.mb = m.b; this.mc = m.c; this.md = m.d; this.me = m.e; this.mf = m.f;
    this.mValid = true;
  }
  /** Half a stroke's widest reach past its path, in user units. */
  private reach() {
    const c = this.c;
    return c.lineWidth / 2 * Math.max(c.lineCap === "square" ? Math.SQRT2 : 1, c.lineJoin === "miter" ? c.miterLimit : 1) + 1;
  }
  private pen(x: number, y: number) {
    if (!this.mValid) this.syncMatrix();
    const sx = this.ma * x + this.mc * y + this.me, sy = this.mb * x + this.md * y + this.mf;
    if (sx < this.px0) this.px0 = sx; if (sx > this.px1) this.px1 = sx;
    if (sy < this.py0) this.py0 = sy; if (sy > this.py1) this.py1 = sy;
    if (Number.isNaN(sx) || Number.isNaN(sy)) this.all = true;
  }
  private penBox(x0: number, y0: number, x1: number, y1: number) {
    this.pen(x0, y0); this.pen(x1, y0); this.pen(x0, y1); this.pen(x1, y1);
  }
  private addPen(pad: number) {
    if (this.px1 < this.px0) return;
    if (!this.mValid) this.syncMatrix();
    const s = pad ? (Math.abs(this.ma) + Math.abs(this.mb) + Math.abs(this.mc) + Math.abs(this.md)) * pad : 0;
    this.screen(this.px0 - s, this.py0 - s, this.px1 + s, this.py1 + s);
  }
  /** Adds a user-space box under the current transform. */
  user(x0: number, y0: number, x1: number, y1: number, pad: number) { if (this.plain()) this.rect(x0, y0, x1, y1, pad); }
  private rect(x0: number, y0: number, x1: number, y1: number, pad: number) {
    if (!this.mValid) this.syncMatrix();
    const a = this.ma, b = this.mb, cc = this.mc, d = this.md, e = this.me, f = this.mf;
    if (b === 0 && cc === 0) {
      const s = pad ? (Math.abs(a) + Math.abs(d)) * pad : 0;
      let sx0 = a * x0 + e, sx1 = a * x1 + e;
      if (sx0 > sx1) { const t = sx0; sx0 = sx1; sx1 = t; }
      let sy0 = d * y0 + f, sy1 = d * y1 + f;
      if (sy0 > sy1) { const t = sy0; sy0 = sy1; sy1 = t; }
      this.screen(sx0 - s, sy0 - s, sx1 + s, sy1 + s);
      return;
    }
    const s = pad ? (Math.abs(a) + Math.abs(b) + Math.abs(cc) + Math.abs(d)) * pad : 0;
    const ax = a * x0, bx = a * x1, cy = cc * y0, dy = cc * y1;
    const ex = b * x0, fx = b * x1, gy = d * y0, hy = d * y1;
    this.screen(
      Math.min(ax, bx) + Math.min(cy, dy) + e - s, Math.min(ex, fx) + Math.min(gy, hy) + f - s,
      Math.max(ax, bx) + Math.max(cy, dy) + e + s, Math.max(ex, fx) + Math.max(gy, hy) + f + s);
  }
  /** Adds a screen-space box that was painted outside the watched calls. */
  screen(x0: number, y0: number, x1: number, y1: number) {
    if (this.all) return;
    if (!(x0 <= x1 && y0 <= y1)) { if (Number.isNaN(x0 + y0 + x1 + y1)) this.all = true; return; }
    if (x0 < this.x0) this.x0 = x0; if (y0 < this.y0) this.y0 = y0;
    if (x1 > this.x1) this.x1 = x1; if (y1 > this.y1) this.y1 = y1;
    const cols = this.cols, rows = this.rows;
    if (cols === 0 || rows === 0) return;
    const pad = 2 + this.extraPad;
    const a = Math.max(0, Math.floor((Math.floor(x0) - pad) / CELL)), b = Math.min(cols - 1, Math.floor((Math.ceil(x1) + pad) / CELL));
    const t = Math.max(0, Math.floor((Math.floor(y0) - pad) / CELL)), u = Math.min(rows - 1, Math.floor((Math.ceil(y1) + pad) / CELL));
    if (a > b || t > u) return;
    const cells = this.cells;
    if (a === b && t === u) {
      cells[t * cols + a] = 1;
    } else if (b - a <= 4) {
      for (let r = t; r <= u; r++) {
        const base = r * cols;
        for (let k = base + a, end = base + b; k <= end; k++) cells[k] = 1;
      }
    } else {
      for (let r = t; r <= u; r++) cells.fill(1, r * cols + a, r * cols + b + 1);
    }
    this.any = true;
  }
  add(box: Box | null) { if (box) this.screen(box.x, box.y, box.x + box.w, box.y + box.h); }
  /** Marks the whole canvas, such as after a resize. */
  everything() { this.all = true; }

  /** The box in whole pixels, padded for anti-aliasing and clipped to the
   * canvas; null when nothing has been painted. */
  held(): Box | null {
    const { width, height } = this.c.canvas;
    if (this.all) return width && height ? { x: 0, y: 0, w: width, h: height } : null;
    if (this.x1 < this.x0) return null;
    const pad = 2 + this.extraPad;
    const x = Math.max(0, Math.floor(this.x0) - pad), y = Math.max(0, Math.floor(this.y0) - pad);
    const w = Math.min(width, Math.ceil(this.x1) + pad) - x, h = Math.min(height, Math.ceil(this.y1) + pad) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }
  /** `held` split into the rectangles of the cells painted, which never
   * overlap: what to clear or copy when the paint is scattered. */
  pieces(): Box[] {
    const b = this.held();
    if (!b) return [];
    const { width, height } = this.c.canvas;
    if (this.all || this.cols !== Math.ceil(width / CELL) || this.rows !== Math.ceil(height / CELL)) return [b];
    return cellPieces(this.cells, this.cols, this.rows, CELL, b);
  }
  /** Clears what was painted (the context's transform is kept) and starts over. */
  clear() {
    const pieces = this.pieces();
    if (pieces.length) { const c = this.c; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); for (const b of pieces) c.clearRect(b.x, b.y, b.w, b.h); c.restore(); }
    this.reset();
  }
  /** Starts over. The open path's points stay: they are already on screen,
   * and a later fill of that path is still bounded by them. */
  reset() {
    this.x0 = this.y0 = Infinity; this.x1 = this.y1 = -Infinity;
    this.all = false; this.mValid = false;
    if (this.trackFancy && this.saveDepth === 0) this.fancy = this.liveFancy();
    this.syncGrid();
    if (this.any) { this.cells.fill(0); this.any = false; }
  }
}
