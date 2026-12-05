/** Presentation only: the Blight Spider as pixel art, turned toward its
 * travel and stepping its legs (`blight-spider.ts`), and the burst of goo
 * its death throws out (the Blight Slime's splat, `blight-slime-art.ts`,
 * pushed larger by the sim). Outline-free: the portal contour rims it. */
import { ART } from "./art-scale.ts";
import { hasArtOverride } from "./art-overrides.ts";
import { basicName, basicUnitSprite } from "./basic-unit-art.ts";
import { drawSprite, sprite } from "./damage-art.ts";
import { blightDrawnPixels } from "./blight-size.ts";
import { spiderStride } from "./blight-spider.ts";
import { SPIDER_FACINGS, spiderBox, spiderPixels } from "./blight-spider-shapes.ts";
import type { Enemy } from "./sim.ts";

type Brush = { c: CanvasRenderingContext2D; px: number };
const TURN = Math.PI * 2 / SPIDER_FACINGS;
const facingStep = (angle: number) => ((Math.round(angle / TURN) % SPIDER_FACINGS) + SPIDER_FACINGS) % SPIDER_FACINGS;

function spiderSprite(w: number, step: number, frame: number) {
  const n = spiderBox(w);
  return sprite(`blightSpider:${w}:${step}:${frame}`, n, n, () => spiderPixels(w, step * TURN, frame), false);
}

/** The spider at battle time `seconds`. `simple`, Reduce Motion and
 * portraits (no time) hold its legs still. */
export function drawBlightSpider({ c, px }: Brush, e: Enemy, seconds: number | undefined, reduceMotion = false, simple = false) {
  const w = blightDrawnPixels(e.kind)!, cell = px / ART;
  const stride = spiderStride(e, seconds);
  const x = e.x * px, y = e.y * px;
  if (hasArtOverride(basicName(e.kind, true))) {
    const d = w * cell;
    c.save(); c.translate(x, y); c.rotate(facingStep(stride.angle) * TURN + Math.PI / 2);
    drawSprite(c, basicUnitSprite(e.kind, true), -d / 2, -d / 2, d, d);
    c.restore();
    return;
  }
  const frame = simple || reduceMotion ? 0 : stride.frame;
  const size = spiderBox(w) * cell;
  drawSprite(c, spiderSprite(w, facingStep(stride.angle), frame), Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}
