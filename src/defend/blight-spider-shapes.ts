/** The Blight Spider's pixels: a pitch-black abdomen with the Essence's
 * glossy sheen and a crimson hourglass, a small head with two ember eyes,
 * and eight thin legs that step in two alternating sets of four. Drawn
 * turned toward any of `SPIDER_FACINGS` headings, outline-free (the portal
 * contour rims it). Presentation only. */
import { rgba } from "./damage-art.ts";

const BODY = rgba(0x050407), LEG = rgba(0x0a070d), SHEEN = rgba(0x2c2238), GLINT = rgba(0x7a6a8c);
const MARK = rgba(0x9c1235), EYE = rgba(0xd8661c);

/** Headings drawn, and leg frames in one stride. */
export const SPIDER_FACINGS = 16;
export const SPIDER_STEPS = 4;

/** The sprite box: room for the legs round a `w`-pixel body. */
export const spiderBox = (w: number) => w * 2;

const DEG = Math.PI / 180;
/** Each leg's angle from straight ahead, front to back. */
const LEG_ANGLES = [38 * DEG, 72 * DEG, 108 * DEG, 146 * DEG];
const SWING = 15 * DEG;

/** Distance from point `p` to segment `a`–`b` (all u, v pairs). */
function segment(pu: number, pv: number, au: number, av: number, bu: number, bv: number) {
  const du = bu - au, dv = bv - av, len = du * du + dv * dv;
  const t = len ? Math.max(0, Math.min(1, ((pu - au) * du + (pv - av) * dv) / len)) : 0;
  return Math.hypot(pu - au - du * t, pv - av - dv * t);
}

/** The legs as segments in body space (u ahead, v to the right), at leg
 * frame `frame`: hip, knee and foot of each. */
function legs(w: number, frame: number) {
  const out: number[] = [];
  const phase = frame / SPIDER_STEPS * Math.PI * 2;
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    // Two sets of four: front-left, second-right, third-left, back-right
    // swing together, against the other four.
    const set = (i + (side > 0 ? 1 : 0)) % 2;
    const a = LEG_ANGLES[i] + SWING * Math.sin(phase + set * Math.PI);
    const hu = w * (.24 - i * .06), hv = side * w * .1;
    const ku = hu + Math.cos(a) * w * .34, kv = hv + side * Math.sin(a) * w * .34;
    // The lower leg bends back toward the front for the front pair and
    // toward the rear for the back pair.
    const bend = a + (i < 2 ? -40 : 40) * DEG * (i === 0 || i === 3 ? 1 : .5);
    const fu = ku + Math.cos(bend) * w * .34, fv = kv + side * Math.sin(bend) * w * .34;
    out.push(hu, hv, ku, kv, fu, fv);
  }
  return out;
}

/** The spider facing screen angle `angle` (0 east, clockwise) at leg frame
 * `frame`, in an `n`-square box centred on its body. */
export function spiderPixels(w: number, angle: number, frame = 0, n = spiderBox(w)): Uint32Array {
  const out = new Uint32Array(n * n);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const leg = legs(w, frame);
  const abU = -w * .2, abR = w * .3, abV = w * .25;
  const hdU = w * .22, hdR = w * .18;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x + .5 - n / 2, dy = y + .5 - n / 2;
    const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
    const ab = Math.hypot((u - abU) / abR, v / abV);
    const hd = Math.hypot(u - hdU, v) / hdR;
    if (ab <= 1) {
      const lit = (-dx - dy) / (Math.SQRT2 * w * .3);
      const rim = ab > 1 - 1.3 / (w * .27);
      const ou = u - abU;
      const hourglass = Math.abs(v) < .55 && Math.abs(ou) < w * .12 && Math.abs(v) <= Math.abs(ou) * .9 + .3;
      out[y * n + x] = lit > .85 && rim ? GLINT : lit > .4 && rim ? SHEEN : hourglass ? MARK : BODY;
      continue;
    }
    if (hd <= 1) {
      const eye = u > hdU + hdR * .35 && Math.abs(v) > .15 && Math.abs(v) < hdR * .85;
      out[y * n + x] = eye ? EYE : BODY;
      continue;
    }
    for (let i = 0; i < leg.length; i += 6) {
      if (segment(u, v, leg[i], leg[i + 1], leg[i + 2], leg[i + 3]) < .5 || segment(u, v, leg[i + 2], leg[i + 3], leg[i + 4], leg[i + 5]) < .5) { out[y * n + x] = LEG; break; }
    }
  }
  return out;
}

/** The spider facing up, legs at rest, in a `w`-square box: the
 * replaceable body source. */
export const spiderBodyPixels = (w: number) => spiderPixels(w, -Math.PI / 2, 0, w);
