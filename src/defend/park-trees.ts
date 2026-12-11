import type { Sprite } from "./forest-art.ts";
import { witheredTreeSprite } from "./blight-art.ts";
import type { BlightTrail } from "./blight-trail.ts";
import { drawSprite, spriteCanvas } from "./damage-art.ts";
/** The parks' trees, standing over everyone below them: drawn after the
 * units from the sprites `park-art.ts` bakes, each fading to half opacity
 * while anyone (an enemy, soldier or civilian) is under its canopy, so
 * nobody is lost from sight, and filling back in once they have passed.
 * Their shadows lie in the city layer (`shadow-art.ts`). Presentation only. */
import { drawPixel, pixelKey } from "./pixel-sprites.ts";
import { parkClimate, parkLookKey } from "./park-look.ts";
import { hash01 } from "./grid.ts";
import type { CityMap } from "./citygen.ts";
import { ART, parkArt, parkTreeSource, type TreeSprite } from "./park-art.ts";
import type { Fall } from "./arrival.ts";
import { cellPieces, type Box } from "./paint-box.ts";

/** A tree's opacity while someone is under it. */
export const UNDER_ALPHA = 0.5;
/** How fast a tree fades, in opacity a second. */
const FADE = 3;
const TREE_CELL = 32;

/** Someone who can stand under a tree: position and size in cells. */
export type Under = { x: number; y: number; size: number };

/** Whether `u` stands under tree `t`'s canopy. */
export const under = (t: TreeSprite, u: Under) => {
  const dx = u.x - t.cx, dy = u.y - t.cy, r = t.r + u.size / 2;
  return dx * dx + dy * dy < r * r;
};

export class ParkTrees {
  private map: CityMap | null = null;
  private artKey = "";
  private trees: TreeSprite[] = [];
  private sources: Sprite[] = [];
  private deadCanvases = new WeakMap<Sprite, HTMLCanvasElement>();
  /** Each tree's opacity, easing toward 1 or `UNDER_ALPHA`. */
  readonly alpha: number[] = [];
  private off: HTMLCanvasElement | null = null;
  private piecesCache: { key: string; trees: TreeSprite[]; pieces: Box[] } | null = null;
  /** While a park just placed fills in (`arrival.ts`): how each tree, by
   * its canopy's middle, is falling into place. */
  fall: ((cx: number, cy: number) => Fall) | null = null;

  sync(map: CityMap) {
    const key = `${pixelKey()}:${parkLookKey()}`;
    if (map === this.map && key === this.artKey) return;
    // A city regenerated after an edit that left the parks alone shares
    // their art (`parkArt`): the trees stand and fade on as they were.
    if (key === this.artKey && this.map && parkArt(map).trees === this.trees) { this.map = map; return; }
    this.artKey = key;
    this.map = map;
    this.trees = parkArt(map).trees;
    this.piecesCache = null;
    this.sources = this.trees.map(t => {
      const p = parkTreeSource(Math.floor(t.cx), Math.floor(t.cy));
      return { px: p.data, w: p.w, h: p.h, ox: Math.round(t.cx * ART) - p.x, oy: Math.round(t.cy * ART) - p.y };
    });
    this.deadCanvases = new WeakMap();
    this.alpha.length = 0;
    for (let k = 0; k < this.trees.length; k++) this.alpha.push(1);
  }

  /** Eases each tree toward half opacity while anyone is under it, `dt`
   * seconds on (at once under reduced motion). */
  update(units: readonly Under[], dt: number, reduceMotion: boolean) {
    const step = reduceMotion ? 1 : Math.min(1, dt * FADE);
    this.trees.forEach((t, k) => {
      let covered = false;
      for (const u of units) if (under(t, u)) {
        covered = true;
        break;
      }
      const goal = covered ? UNDER_ALPHA : 1, a = this.alpha[k];
      this.alpha[k] = a < goal ? Math.min(goal, a + step) : Math.max(goal, a - step);
    });
  }

  /** Draws the trees onto `c` (the camera applied), `px` canvas pixels a
   * cell. With `shade`, they are drawn apart first and `shade` darkens them
   * (drawing source-atop) as the battle's light darkens the city below. */
  draw(c: CanvasRenderingContext2D, px: number, shade?: (o: CanvasRenderingContext2D) => void, blight?: BlightTrail) {
    if (!this.trees.length) return;
    const k = px / ART;
    let target = c;
    // With `shade`, only the occupied tree pieces (in canvas pixels) are
    // cleared, shaded and copied back: nothing else is drawn there.
    let pieces: Box[] | null = null;
    if (shade) {
      pieces = this.screenPieces(c, px, k);
      if (!pieces.length) return;
      this.off ??= document.createElement("canvas");
      if (this.off.width !== c.canvas.width || this.off.height !== c.canvas.height) {
        this.off.width = c.canvas.width;
        this.off.height = c.canvas.height;
      }
      target = this.off.getContext("2d")!;
      target.setTransform(1, 0, 0, 1, 0, 0);
      for (const p of pieces) target.clearRect(p.x, p.y, p.w, p.h);
      target.setTransform(c.getTransform());
    }
    target.save();
    target.imageSmoothingEnabled = false;
    // Trees wholly off the canvas (a cell to spare for outlines) are skipped.
    const m = target.getTransform(), W = target.canvas.width, H = target.canvas.height, pad = px * m.a;
    this.trees.forEach((t, i) => {
      if (!t.canvas) return;
      if (!this.fall) {
        const x0 = t.x * k * m.a + m.e, y0 = t.y * k * m.d + m.f, x1 = x0 + t.w * k * m.a, y1 = y0 + t.h * k * m.d;
        if (x1 < -pad || y1 < -pad || x0 > W + pad || y0 > H + pad) return;
      }
      const f = this.fall?.(t.cx, t.cy) ?? null;
      if (f === false) return;
      if (f) {
        target.save();
        target.translate(t.cx * px, (t.cy + f.dy) * px);
        target.scale(f.scale, f.scale);
        target.translate(-t.cx * px, -t.cy * px);
      }
      target.globalAlpha = this.alpha[i] * (f ? f.alpha : 1);
      this.paintTree(target, t, i, px, k, blight);
      if (f) target.restore();
    });
    target.restore();
    this.finishShade(c, target, shade, pieces);
  }

  private paintTree(target: CanvasRenderingContext2D, t: TreeSprite, i: number, px: number, k: number, blight?: BlightTrail) {
    {
      // Pixel Art's oak or pine over the canopy's disc (the pine where the canopy is dark).
      const pine = hash01(Math.floor(t.cx), Math.floor(t.cy), 22) < 0.5;
      const stage = blight?.treeStage(t.cx, t.cy, t.r) ?? 0;
      if (stage) {
        const sprite = witheredTreeSprite(this.sources[i], stage, t.r, Math.floor(t.cx + t.cy));
        let canvas = this.deadCanvases.get(sprite);
        if (!canvas) { canvas = spriteCanvas(sprite.px, sprite.w, sprite.h); this.deadCanvases.set(sprite, canvas); }
        drawSprite(target, canvas, t.x * k, t.y * k, t.w * k, t.h * k);
        return;
      }
      if (parkClimate() === "meadow" && drawPixel(target, pine ? "city-pine" : "city-oak", (t.cx - t.r) * px, (t.cy - t.r) * px, t.r * 2 * px)) return;
      drawSprite(target, t.canvas, t.x * k, t.y * k, t.w * k, t.h * k);
    }
  }

  private finishShade(c: CanvasRenderingContext2D, target: CanvasRenderingContext2D, shade: ((o: CanvasRenderingContext2D) => void) | undefined, pieces: Box[] | null) {
    if (!shade || !pieces || !pieces.length) return;
    const m = c.getTransform();
    for (const p of pieces) {
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.beginPath();
      target.rect(p.x, p.y, p.w, p.h);
      target.clip();
      target.setTransform(m);
      target.globalCompositeOperation = "source-atop";
      shade(target);
      target.restore();
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (const p of pieces) c.drawImage(this.off!, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
    c.restore();
  }

  /** Disjoint whole-pixel screen rectangles holding every tree, cached until
   * trees, board scale, viewport, or camera change. Falls back to `screenBox`
   * during arrival animations or rotated/skewed transforms. */
  private screenPieces(c: CanvasRenderingContext2D, px: number, k: number): Box[] {
    const m = c.getTransform();
    if (this.fall || m.b !== 0 || m.c !== 0) {
      const box = this.screenBox(c, k);
      return box ? [box] : [];
    }
    const w = c.canvas.width, h = c.canvas.height;
    if (!w || !h) return [];
    const key = `${px}:${w}x${h}:${m.a},${m.d},${m.e},${m.f}`;
    if (this.piecesCache && this.piecesCache.trees === this.trees && this.piecesCache.key === key) {
      return this.piecesCache.pieces;
    }
    const cols = Math.ceil(w / TREE_CELL), rows = Math.ceil(h / TREE_CELL);
    const on = new Uint8Array(cols * rows);
    let any = false;
    for (const t of this.trees) {
      if (!t.canvas) continue;
      const ux0 = Math.min((t.x - 1) * k, (t.cx - t.r) * px - k);
      const uy0 = Math.min((t.y - 1) * k, (t.cy - t.r) * px - k);
      const ux1 = Math.max((t.x + t.w + 1) * k, (t.cx + t.r) * px + k);
      const uy1 = Math.max((t.y + t.h + 1) * k, (t.cy + t.r) * px + k);
      const sx0 = m.a * ux0 + m.e, sx1 = m.a * ux1 + m.e;
      const sy0 = m.d * uy0 + m.f, sy1 = m.d * uy1 + m.f;
      const a = Math.max(0, Math.floor((Math.floor(Math.min(sx0, sx1)) - 2) / TREE_CELL));
      const b = Math.min(cols - 1, Math.floor((Math.ceil(Math.max(sx0, sx1)) + 2) / TREE_CELL));
      const r0 = Math.max(0, Math.floor((Math.floor(Math.min(sy0, sy1)) - 2) / TREE_CELL));
      const r1 = Math.min(rows - 1, Math.floor((Math.ceil(Math.max(sy0, sy1)) + 2) / TREE_CELL));
      if (a <= b && r0 <= r1) {
        any = true;
        for (let r = r0; r <= r1; r++) on.fill(1, r * cols + a, r * cols + b + 1);
      }
    }
    const pieces = any ? cellPieces(on, cols, rows, TREE_CELL, { x: 0, y: 0, w, h }) : [];
    this.piecesCache = { key, trees: this.trees, pieces };
    return pieces;
  }

  /** The canvas pixels the trees cover through `c`'s camera (whole
   * pixels, on the canvas), or null when none shows. */
  private screenBox(c: CanvasRenderingContext2D, k: number) {
    const m = c.getTransform();
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const t of this.trees) {
      if (!t.canvas) continue;
      x0 = Math.min(x0, (t.x - 1) * k);
      y0 = Math.min(y0, (t.y - 1) * k);
      x1 = Math.max(x1, (t.x + t.w + 1) * k);
      y1 = Math.max(y1, (t.y + t.h + 1) * k);
    }
    // The camera only scales and moves.
    const left = Math.max(0, Math.floor(m.a * x0 + m.e) - 1),
      top = Math.max(0, Math.floor(m.d * y0 + m.f) - 1);
    const right = Math.min(c.canvas.width, Math.ceil(m.a * x1 + m.e) + 1),
      bottom = Math.min(c.canvas.height, Math.ceil(m.d * y1 + m.f) + 1);
    return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
  }
}
