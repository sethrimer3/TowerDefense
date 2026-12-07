/** Drawing a large, mostly empty image only where it holds pixels: the
 * image is drawn whole, exactly as before, under a clip to each of a few
 * boxes, each rounded out to whole canvas pixels, so the pixels it lands on
 * are the same and the empty rest is skipped. Presentation only. */

export type Rect = { x: number; y: number; w: number; h: number };

/** `rects` merged until no two overlap or come within `gap` of each other
 * (so their clips, rounded out to whole pixels, never share a pixel). */
export function mergeRects(rects: readonly Rect[], gap: number): Rect[] {
  const out = rects.map((r) => ({ ...r }));
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i], b = out[j];
        if (a.x >= b.x + b.w + gap || b.x >= a.x + a.w + gap || a.y >= b.y + b.h + gap || b.y >= a.y + a.h + gap) continue;
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
        out[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
        out.splice(j, 1);
        merged = true;
        break;
      }
  }
  return out;
}

/** Runs `draw` once for each of `rects` (in `c`'s current space, which may
 * only scale and move), clipped to that box rounded out to whole canvas
 * pixels. */
export function drawInRects(c: CanvasRenderingContext2D, rects: readonly Rect[], draw: () => void) {
  const m = c.getTransform();
  for (const r of rects) {
    const x0 = m.a * r.x + m.e, x1 = m.a * (r.x + r.w) + m.e;
    const y0 = m.d * r.y + m.f, y1 = m.d * (r.y + r.h) + m.f;
    const left = Math.floor(Math.min(x0, x1)), top = Math.floor(Math.min(y0, y1));
    const right = Math.ceil(Math.max(x0, x1)), bottom = Math.ceil(Math.max(y0, y1));
    if (right <= 0 || bottom <= 0 || left >= c.canvas.width || top >= c.canvas.height) continue;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.beginPath();
    c.rect(left, top, right - left, bottom - top);
    c.clip();
    c.setTransform(m);
    draw();
    c.restore();
  }
}
