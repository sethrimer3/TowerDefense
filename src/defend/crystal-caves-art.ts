/** Draws the Crystal Caves (`crystal-caves.ts`) at `ART` pixels a cell: the
 * cavern floor (`cavePixels`: dark gravel, slick black and grey rock
 * formations with their shadows, the ponds, crystals and mushrooms, under the
 * units and the battle's darkness), then over the darkness (`drawGlow`) what
 * glows: the crystals', ponds' and mushrooms' own light (`glowPixels`) with
 * soft halos, the ponds' glints, spores puffed off the mushrooms, and the
 * daylight falling through the ceiling's holes in soft shafts full of dust
 * onto bright patches of floor, pale moonlight by night. Presentation only;
 * still under Reduce Motion. */
import { ART } from "./art-scale.ts";
import { CELLS_H, CELLS_W, hash, hash01 } from "./grid.ts";
import type { CityMap } from "./citygen.ts";
import {
  CAVE_OPENING, crystalCavesPlan, CRYSTAL_CAVES, dustAt, openingDustAt, openingEdge, shaftLight, sporeAt, type ShaftLight,
  type CrystalCavesPlan, type CrystalCluster, type LightShaft, type MushroomCluster,
} from "./crystal-caves.ts";
import { artPen } from "./pixel-fx.ts";
import { cellPieces, type Box as PieceBox } from "./paint-box.ts";
import { caveTrailPixel, trailField } from "./trail-art.ts";

const W = CELLS_W * ART, H = CELLS_H * ART;
const ART_CELL = 32;
const SCREEN_CELL = 32;

const rgba = (hex: number, a = 255) => ((a << 24) | ((hex & 0xff) << 16) | (hex & 0xff00) | ((hex >> 16) & 0xff)) >>> 0;
/** Gravel tones, darkest to lightest, picked by a slow wash plus grain. */
const GRAVEL = [0x101114, 0x131418, 0x16171c, 0x191b20, 0x1d1f25, 0x212329];
const PEBBLE = { lit: 0x30333c, mid: 0x25272e, dark: 0x0b0c0e };
/** Smooth value noise, 0..1, with features `scale` pixels apart. */
function wash(x: number, y: number, scale: number, salt: number) {
  const fx = x / scale, fy = y / scale, ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash01(ix, iy, salt), b = hash01(ix + 1, iy, salt), c = hash01(ix, iy + 1, salt), d = hash01(ix + 1, iy + 1, salt);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/** Rock from its foot to its top, then its glossy highlights. */
const ROCK = [0x0b0c0f, 0x121419, 0x191c22, 0x22262e, 0x2d323c, 0x3a404c];
const GLOSS = [0x4c5464, 0x7e8a9e, 0xc4cede];
/** Pond water from its edge to its middle, and its wet stone bank. */
const POND = [0x2a78a8, 0x3c9ccc, 0x56b8e2, 0x78ccee, 0xa6e2f8];
const BANK = [0x0a0c0f, 0x1d2a33, 0x2c4250];
/** Crystal faces: outline, shade, body, lit, edge. */
const VIOLET = [0x0d0614, 0x3c1670, 0x6a2fb4, 0xa66ae8, 0xe4cbff];
const ICE = [0x060d16, 0x1d4f84, 0x3f8fd0, 0x86d0f6, 0xdcf6ff];
/** Mushroom caps: rim, cap, lit, spot; and their stems. */
const CAPS = [[0x10403e, 0x2fa894, 0x7aeccf, 0xd8fff2], [0x3a1858, 0x9a62d8, 0xcfa2f6, 0xf6e8ff]];
const STEM = [0x6c7a78, 0xa8b8b2];
/** The halos' and spores' colours, by what glows. */
const HALO = { violet: "180,110,255", ice: "140,210,255", pond: "130,215,255", teal: "110,240,210", lilac: "200,160,255" } as const;

type Img = { px: Uint32Array; w: number; h: number };
const set = (img: Img, x: number, y: number, c: number) => {
  x = Math.floor(x); y = Math.floor(y);
  if (x >= 0 && y >= 0 && x < img.w && y < img.h) img.px[y * img.w + x] = rgba(c);
};
const darken = (v: number, k: number) =>
  (v & 0xff000000) | (Math.round(((v >> 16) & 0xff) * k) << 16) | (Math.round(((v >> 8) & 0xff) * k) << 8) | Math.round((v & 0xff) * k);

/** A pond's wobbling edge, in pixels from its middle, at angle `a`. */
const pondEdge = (r: number, seed: number, a: number) =>
  r * ART * (1 + 0.1 * Math.sin(3 * a + (seed % 7)) + 0.06 * Math.sin(5 * a + (seed % 11)));

/** Every pixel the rocks rise over: their height, 0 at the foot to 1 at the top. */
function rockHeights(plan: CrystalCavesPlan) {
  const h = new Float32Array(W * H);
  for (const r of plan.rocks)
    for (const l of r.lobes) {
      const R = l.r * ART, lx = l.x * ART, ly = l.y * ART;
      for (let y = Math.max(0, Math.floor(ly - R)); y < Math.min(H, Math.ceil(ly + R)); y++)
        for (let x = Math.max(0, Math.floor(lx - R)); x < Math.min(W, Math.ceil(lx + R)); x++) {
          const n = (hash01(x >> 1, y >> 1, r.seed) - 0.5) * 0.12;
          const d = Math.sqrt((x + 0.5 - lx) ** 2 + (y + 0.5 - ly) ** 2) / R + n;
          if (d >= 1) continue;
          const v = Math.sqrt(1 - d * d);
          if (v > h[y * W + x]) h[y * W + x] = v;
        }
    }
  return h;
}

/** The cavern floor's gravel and pebbles at any art pixel (board
 * coordinates, past the board too), as `cavePixels` lays them on the open
 * ground, for the wilds to carry on with no seam. RGBA. */
export function caveGravelPixel(x: number, y: number) {
  const v = wash(x, y, 40, 860) * 0.65 + wash(x, y, 9, 861) * 0.35 + (hash01(x, y, 862) - 0.5) * 0.45;
  let c = GRAVEL[Math.max(0, Math.min(GRAVEL.length - 1, Math.floor(v * GRAVEL.length)))];
  // The pebbles of this cell and those up and to the left, which may reach here.
  for (const [ox, oy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]])
    for (let k = 0; k < 3; k++) {
      const cx = Math.floor((x + ox) / ART), cy = Math.floor((y + oy) / ART);
      const px = cx * ART + (hash(cx, cy, k, 863) % ART), py = cy * ART + (hash(cx, cy, k, 864) % ART), big = hash(cx, cy, k, 865) % 3 === 0;
      if (px === x && py === y) c = big ? PEBBLE.lit : PEBBLE.mid;
      else if (big && ((px + 1 === x && py === y) || (px === x && py + 1 === y))) c = PEBBLE.mid;
      else if (px + 1 === x && py + 1 === y) c = PEBBLE.dark;
    }
  return rgba(c);
}

/** `wash(x, y, scale, salt)` along a row of `w` pixels from `x0`: each
 * column's lattice cell and eased offset, and the lattice's hashes along
 * the two rows a pixel row reads, worked out once a row (`row`, then `at`). */
function washer(w: number, x0: number, scale: number, salt: number) {
  const ixs = new Int32Array(w), sxs = new Float64Array(w);
  for (let X = 0; X < w; X++) {
    const fx = (X + x0) / scale, ix = Math.floor(fx), tx = fx - ix;
    ixs[X] = ix; sxs[X] = tx * tx * (3 - 2 * tx);
  }
  const lo = ixs[0], n = ixs[w - 1] - lo + 2;
  const top = new Float64Array(n), bottom = new Float64Array(n);
  let rowAt = NaN, sy = 0;
  return {
    row(y: number) {
      const fy = y / scale, iy = Math.floor(fy), ty = fy - iy;
      sy = ty * ty * (3 - 2 * ty);
      if (iy !== rowAt) {
        rowAt = iy;
        for (let k = 0; k < n; k++) (top[k] = hash01(lo + k, iy, salt)), (bottom[k] = hash01(lo + k, iy + 1, salt));
      }
    },
    at(X: number) {
      const k = ixs[X] - lo, sx = sxs[X];
      const a = top[k], b = top[k + 1], c = bottom[k], d = bottom[k + 1];
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    },
  };
}

/** `caveGravelPixel` over a `w` by `h` buffer (yielding every `slice` rows) whose (`ox`, `oy`) is the
 * board's corner, but for the box `skip` (the board itself): the same
 * pixels, with each wash's lattice hashes and each cell's pebbles worked out
 * once rather than at every pixel. */
export function* fillCaveGravel(out: Uint32Array, w: number, h: number, ox: number, oy: number, skip: { x0: number; y0: number; x1: number; y1: number }, slice = Infinity): Generator<void, void, void> {
  const x0 = -ox, x1 = w - 1 - ox, y0 = -oy, y1 = h - 1 - oy;
  const broad = washer(w, x0, 40, 860), fine = washer(w, x0, 9, 861);
  // Each cell's three pebbles: where (art pixels) and whether big.
  const cx0 = Math.floor((x0 - 1) / ART), cy0 = Math.floor((y0 - 1) / ART), cw = Math.floor(x1 / ART) - cx0 + 1, chh = Math.floor(y1 / ART) - cy0 + 1;
  const pxs = new Int32Array(cw * chh * 3), pys = new Int32Array(cw * chh * 3), bigs = new Uint8Array(cw * chh * 3);
  for (let j = 0; j < chh; j++)
    for (let i = 0; i < cw; i++)
      for (let k = 0; k < 3; k++) {
        const cx = cx0 + i, cy = cy0 + j, q = (j * cw + i) * 3 + k;
        pxs[q] = cx * ART + (hash(cx, cy, k, 863) % ART); pys[q] = cy * ART + (hash(cx, cy, k, 864) % ART); bigs[q] = hash(cx, cy, k, 865) % 3 === 0 ? 1 : 0;
      }
  const OFFSETS = [0, 0, -1, 0, 0, -1, -1, -1];
  for (let Y = 0; Y < h; Y++, Y % slice || (yield)) {
    const y = Y + y0;
    broad.row(y); fine.row(y);
    for (let X = 0; X < w; X++) {
      if (X >= skip.x0 && Y >= skip.y0 && X < skip.x1 && Y < skip.y1) continue;
      const x = X + x0;
      const v = broad.at(X) * 0.65 + fine.at(X) * 0.35 + (hash01(x, y, 862) - 0.5) * 0.45;
      let c = GRAVEL[Math.max(0, Math.min(GRAVEL.length - 1, Math.floor(v * GRAVEL.length)))];
      for (let o = 0; o < 8; o += 2) {
        const cx = Math.floor((x + OFFSETS[o]) / ART), cy = Math.floor((y + OFFSETS[o + 1]) / ART), base = ((cy - cy0) * cw + cx - cx0) * 3;
        for (let k = 0; k < 3; k++) {
          const px = pxs[base + k], py = pys[base + k], big = bigs[base + k] === 1;
          if (px === x && py === y) c = big ? PEBBLE.lit : PEBBLE.mid;
          else if (big && ((px + 1 === x && py === y) || (px === x && py + 1 === y))) c = PEBBLE.mid;
          else if (px + 1 === x && py + 1 === y) c = PEBBLE.dark;
        }
      }
      out[Y * w + X] = rgba(c);
    }
  }
}

/** RGBA pixel `v` lit warm by the full daylight through the great opening
 * (as `drawFloor` lights the floor under it), for the wilds. */
export const sunlitPixel = (v: number) => sunlit(v, 1);

/** The cavern floor over every open cell, as RGBA. */
export const cavePixels = (plan: CrystalCavesPlan): Uint32Array => drain(cavePixelSteps(plan));
/** Rows a `cavePixelSteps` step paints. */
const SLICE = 16;
function drain<T>(steps: Generator<void, T, void>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** `cavePixels` a slice of rows (or a stage) a step. */
export function* cavePixelSteps(plan: CrystalCavesPlan): Generator<void, Uint32Array, void> {
  const img: Img = { px: new Uint32Array(W * H), w: W, h: H };
  const out = img.px;
  const openAt = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && plan.open[Math.floor(y / ART) * CELLS_W + Math.floor(x / ART)] === 1;
  // Gravel, in clumps of tone, with pebbles lit from the upper left.
  const broad = washer(W, 0, 40, 860), fine = washer(W, 0, 9, 861);
  for (let y = 0; y < H; y++, y % SLICE || (yield)) {
    broad.row(y); fine.row(y);
    for (let x = 0; x < W; x++)
      if (openAt(x, y)) {
        const v = broad.at(x) * 0.65 + fine.at(x) * 0.35 + (hash01(x, y, 862) - 0.5) * 0.45;
        out[y * W + x] = rgba(GRAVEL[Math.max(0, Math.min(GRAVEL.length - 1, Math.floor(v * GRAVEL.length)))]);
      }
  }
  for (let cy = 0; cy < CELLS_H; cy++)
    for (let cx = 0; cx < CELLS_W; cx++) {
      if (!plan.open[cy * CELLS_W + cx]) continue;
      for (let k = 0; k < 3; k++) {
        const x = cx * ART + (hash(cx, cy, k, 863) % ART), y = cy * ART + (hash(cx, cy, k, 864) % ART);
        const big = hash(cx, cy, k, 865) % 3 === 0;
        if (!openAt(x, y)) continue;
        set(img, x, y, big ? PEBBLE.lit : PEBBLE.mid);
        if (big && openAt(x + 1, y)) set(img, x + 1, y, PEBBLE.mid);
        if (big && openAt(x, y + 1)) set(img, x, y + 1, PEBBLE.mid);
        if (openAt(x + 1, y + 1)) set(img, x + 1, y + 1, PEBBLE.dark);
      }
    }
  // The worn trails: packed dust through the gravel, pebbles kicked to their sides.
  if (plan.trails) {
    const { t } = trailField(plan.trails);
    yield;
    for (let y = 0; y < H; y++, y % SLICE || (yield))
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (t[i] > 1.3 || !openAt(x, y)) continue;
        const c = caveTrailPixel(t[i], x, y);
        if (c) out[i] = c;
      }
  }
  // The rocks: shaded by their slope toward the upper left, glossy where it
  // faces the light, outlined at their foot, casting a shadow down and right.
  const h = rockHeights(plan);
  yield;
  const hAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? h[y * W + x] : 0);
  for (let y = 0; y < H; y++, y % SLICE || (yield))
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!openAt(x, y)) continue;
      if (h[i] <= 0) {
        if (hAt(x - 2, y - 3) > 0 || hAt(x - 1, y - 2) > 0) out[i] = darken(out[i], (x + y) & 1 ? 0.55 : 0.62);
        continue;
      }
      const edge = hAt(x - 1, y) <= 0 || hAt(x + 1, y) <= 0 || hAt(x, y - 1) <= 0 || hAt(x, y + 1) <= 0;
      if (edge) { out[i] = rgba(0x050608); continue; }
      const gx = hAt(x + 1, y) - hAt(x - 1, y), gy = hAt(x, y + 1) - hAt(x, y - 1);
      const lit = -(gx * -0.6 + gy * -0.8) * 3.2 + h[i] * 0.6;
      const tone = Math.max(0, Math.min(ROCK.length - 1, Math.round(1 + lit * 2.4 + (hash(x, y, 866) % 3 === 0 ? 0.4 : 0))));
      out[i] = rgba(ROCK[tone]);
      // Slick: a glossy streak where the rock turns to the light.
      if (lit > 0.95 && h[i] > 0.45) out[i] = rgba(GLOSS[lit > 1.45 ? 2 : lit > 1.2 ? 1 : 0]);
    }
  yield;
  for (const p of plan.ponds) paintPond(img, p.x * ART, p.y * ART, p.r, p.seed, false);
  for (const c of plan.crystals) paintCrystals(img, c, false);
  for (const m of plan.mushrooms) paintMushrooms(img, m, false);
  return out;
}

/** What glows of the floor, as RGBA: the ponds' water, the crystals and the
 * mushroom caps, drawn again over the battle's darkness. */
export function glowPixels(plan: CrystalCavesPlan): Uint32Array {
  const img: Img = { px: new Uint32Array(W * H), w: W, h: H };
  for (const p of plan.ponds) paintPond(img, p.x * ART, p.y * ART, p.r, p.seed, true);
  for (const c of plan.crystals) paintCrystals(img, c, true);
  for (const m of plan.mushrooms) paintMushrooms(img, m, true);
  return img.px;
}

function paintPond(img: Img, px: number, py: number, r: number, seed: number, glow: boolean) {
  const R = r * ART * 1.2;
  for (let y = Math.floor(py - R); y < Math.ceil(py + R); y++)
    for (let x = Math.floor(px - R); x < Math.ceil(px + R); x++) {
      const dx = x + 0.5 - px, dy = y + 0.5 - py, d = Math.sqrt(dx * dx + dy * dy);
      const e = pondEdge(r, seed, Math.atan2(dy, dx));
      if (d >= e + 2) continue;
      if (d >= e) {
        if (!glow) set(img, x, y, d >= e + 1 ? BANK[0] : BANK[dx + dy < 0 ? 1 : 2]);
        continue;
      }
      const k = 1 - d / e, dither = (x + y) & 1 ? 0.06 : 0;
      const tone = Math.min(POND.length - 1, Math.floor((k + dither) * POND.length * 0.95));
      // The bank's shadow over the water's upper left edge.
      const shade = k < 0.18 && dx + dy < -e * 0.4;
      // Ripples: short pale dashes across the water, here and there.
      const ripple = k > 0.2 && k < 0.85 && hash(Math.floor(x / 4), y, seed) % 23 === 0;
      const tone2 = ripple ? Math.min(POND.length - 1, tone + 1) : tone;
      set(img, x, y, shade ? (glow ? POND[0] : 0x1f5e86) : glow ? POND[Math.max(0, tone2 - 2)] : POND[tone2]);
    }
}

/** A cluster's shards, back to front: thin pointed prisms leaning out from
 * its foot, each lit down its left face, dark down its right, outlined. */
function paintCrystals(img: Img, c: CrystalCluster, glow: boolean) {
  const pal = c.blue ? ICE : VIOLET;
  const shards = [];
  for (let k = 0; k < c.shards; k++) {
    const u = (salt: number) => hash01(c.seed, k, salt);
    const a = (u(871) - 0.5) * c.r * ART * 1.2, b = (u(872) - 0.5) * c.r * ART * 0.6;
    shards.push({
      bx: c.x * ART + a, by: c.y * ART + b + 2,
      tall: (k === 0 ? 1 : 0.55 + u(873) * 0.35) * c.r * ART * 1.5,
      lean: (a / (c.r * ART)) * 0.5 + (u(874) - 0.5) * 0.3,
      w: 1.6 + u(875) * 1.6,
    });
  }
  shards.sort((s, t) => s.by - t.by);
  for (const s of shards) {
    const pts: [number, number, boolean, number][] = [];
    for (let j = 0; j <= Math.ceil(s.tall); j++) {
      const f = j / s.tall, y = Math.round(s.by - j), cx = s.bx + s.lean * j;
      const half = s.w * Math.min(1, (1 - f) * 2.2);
      for (let x = Math.floor(cx - half - 1); x <= Math.ceil(cx + half + 1); x++) {
        const off = x + 0.5 - cx;
        if (Math.abs(off) > half + 1) continue;
        pts.push([x, y, Math.abs(off) > half, off]);
      }
    }
    for (const [x, y, rim] of pts) if (rim && !glow) set(img, x, y, pal[0]);
    for (const [x, y, rim, off] of pts) {
      if (rim) continue;
      const tone = off < -0.6 ? 3 : off > 0.6 ? 1 : 2;
      set(img, x, y, tone === 3 && hash(x, y, 876) % 4 === 0 ? pal[4] : pal[tone]);
    }
    // A bright glint near the tip.
    set(img, s.bx + s.lean * s.tall * 0.75 - 0.5, s.by - s.tall * 0.75, pal[4]);
  }
  // Grit heaped round the foot.
  if (!glow)
    for (let k = 0; k < 6; k++) {
      const x = c.x * ART + (hash01(c.seed, k, 877) - 0.5) * c.r * ART * 1.6, y = c.y * ART + 2 + hash01(c.seed, k, 878) * 3;
      set(img, x, y, k % 2 ? pal[1] : 0x2a2c34);
    }
}

/** A cluster's mushrooms, back to front: a short pale stem under a round
 * glowing cap, lit on its upper left, a spot or two on top. */
function paintMushrooms(img: Img, m: MushroomCluster, glow: boolean) {
  const pal = CAPS[m.hue];
  for (const [k, cap] of m.caps.entries()) {
    const cx = cap.x * ART, cy = cap.y * ART, R = Math.max(1.3, cap.r * ART);
    if (!glow) {
      set(img, cx, cy + R * 0.5 + 1, STEM[1]);
      set(img, cx, cy + R * 0.5 + 2, STEM[0]);
      set(img, cx + 1, cy + R * 0.5 + 2, 0x0c0d10);
    }
    for (let y = Math.floor(cy - R - 1); y <= Math.ceil(cy + R * 0.6 + 1); y++)
      for (let x = Math.floor(cx - R - 1); x <= Math.ceil(cx + R + 1); x++) {
        const dx = (x + 0.5 - cx) / R, dy = (y + 0.5 - cy) / (R * 0.75), d = dx * dx + dy * dy;
        if (d >= 1.45) continue;
        if (d >= 1) { if (!glow) set(img, x, y, 0x06080a); continue; }
        const lit = -dx * 0.6 - dy * 0.8;
        set(img, x, y, d > 0.7 ? pal[0] : lit > 0.35 ? pal[2] : pal[1]);
      }
    if (R > 2) set(img, cx + (hash(m.seed, k, 879) % 2), cy - 1, pal[3]);
  }
}

/** How much of shaft `s`'s daylight falls on pixel (x, y), 0..1, in steps,
 * dithered at the patch's ragged edge. */
export function sunAt(s: LightShaft, x: number, y: number) {
  const dx = (x + 0.5 - s.x * ART) / 1.12, dy = y + 0.5 - s.y * ART, a = Math.atan2(dy, dx);
  const e = s.r * ART * (1 + 0.07 * Math.sin(3 * a + (s.seed % 9)) + 0.05 * Math.sin(7 * a + (s.seed % 13)));
  const d = Math.sqrt(dx * dx + dy * dy) / e;
  const d2 = (x + y) & 1;
  return d < 0.55 ? 1 : d < 0.8 ? 0.8 : d < 0.95 ? 0.6 : d < 1.08 ? (d2 ? 0.4 : 0) : d < 1.2 && (x + 2 * y) % 4 === 0 ? 0.25 : 0;
}

/** How much of the sky's light falls through the great opening onto pixel
 * (x, y) (art pixels, any x and y; above the board all of it), 0..1 in
 * steps, dithered along its ragged edge. */
export function openingLight(x: number, y: number) {
  const d = openingEdge((x + 0.5) / ART) * ART - (y + 0.5);
  return d > 14 ? 1 : d > 9 ? 0.85 : d > 5 ? 0.7 : d > 2 ? 0.55 : d > 0 ? 0.4 : d > -3 ? ((x + y) & 1 ? 0.25 : 0) : d > -6 && (x + 2 * y) % 4 === 0 ? 0.15 : 0;
}

/** Padding (art pixels) round the opening's light mask, so it still covers
 * the board's top and sides when the sun slides it. */
const OPEN_PAD = 64;

/** The opening's light as a white mask (alpha the light), `OPEN_PAD` wider
 * each side and taller above than the board, down to its deepest edge. */
function* openingPixels(): Generator<void, { pixels: Uint32Array; w: number; h: number }, void> {
  const w = W + 2 * OPEN_PAD, h = OPEN_PAD + Math.ceil((CELLS_H * CAVE_OPENING.depth + CAVE_OPENING.wobble + 1) * ART);
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++, y % SLICE || (yield))
    for (let x = 0; x < w; x++) {
      const k = openingLight(x - OPEN_PAD, y - OPEN_PAD);
      if (k > 0) out[y * w + x] = rgba(0xfff4dc, Math.round(255 * k));
    }
  return { pixels: out, w, h };
}

/** The whole floor as a shaft's daylight would light it: what each patch
 * shows through its shape, wherever it has slid to (empty off the floor). */
export function sunlitFloor(floor: Uint32Array): Uint32Array {
  return floor.map((v) => (v ? sunlit(v, 1) : 0));
}

/** Pixel `v` (RGBA) lit warm by `s` of a shaft's daylight. */
function sunlit(v: number, s: number) {
  const ch = (c: number, warm: number) => Math.min(255, Math.round(c * (1 + 1.5 * s) + warm * s));
  // Packed ABGR: blue in the high byte, red in the low.
  return (v & 0xff000000) | (ch((v >> 16) & 0xff, 14) << 16) | (ch((v >> 8) & 0xff, 46) << 8) | ch(v & 0xff, 72);
}

/** A daylight patch's sprite: the same shape `sunAt` lights the floor in,
 * pale, `size` pixels square, for moonlight (or a little extra) over the
 * battle's darkness. */
function patchPixels(s: LightShaft) {
  const size = Math.ceil(2 * s.r * ART * 1.3 + 2), x0 = Math.floor(s.x * ART - size / 2), y0 = Math.floor(s.y * ART - size / 2);
  const out = new Uint32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = sunAt(s, x0 + x, y0 + y);
      if (k > 0) out[y * size + x] = rgba(0xfff4dc, Math.round(255 * k));
    }
  return { pixels: out, size, x0, y0 };
}

/** The shaft's soft column of light, baked once: `along` its length from the
 * floor (canvas top) to the ceiling (bottom), `across` its halo. */
export function columnField(along: number, across: number) {
  if (along < 0 || along > 1 || across <= -1 || across >= 1) return 0;
  const sigma = 0.32 + along * 0.12;
  const foot = Math.min(1, along / 0.05 + 0.35), top = Math.min(1, (1 - along) / 0.45);
  return Math.exp(-(across * across) / (2 * sigma * sigma)) * foot * top * top * (0.55 + 0.45 * (1 - along));
}

function canvasOf(pixels: Uint32Array, w: number, h: number) {
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = cv.getContext("2d")!, img = ctx.createImageData(w, h);
  new Uint32Array(img.data.buffer).set(pixels);
  ctx.putImageData(img, 0, 0);
  return cv;
}

function haloSprite(rgb: string) {
  const cv = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
  const ctx = cv.getContext("2d")!, g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},0.55)`);
  g.addColorStop(0.4, `rgba(${rgb},0.22)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return cv;
}

function columnSprite() {
  const w = 48, h = 160, cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = cv.getContext("2d")!, img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const f = columnField((y + 0.5) / h, (x + 0.5) / (w / 2) - 1), o = (y * w + x) * 4;
      img.data[o] = 255; img.data[o + 1] = 236; img.data[o + 2] = 196;
      img.data[o + 3] = Math.round(255 * f);
    }
  ctx.putImageData(img, 0, 0);
  return cv;
}

type ArtCells = { cols: number; rows: number; w: number; h: number; on: Uint8Array; any: boolean };
type ScreenPieceCache = {
  tag: unknown; ox: number; oy: number;
  ma: number; mb: number; mc: number; md: number; me: number; mf: number;
  px: number; cw: number; ch: number;
  pieces: readonly PieceBox[];
};

function scanArtCells(pixels: Uint32Array, w: number, h: number): ArtCells {
  const cols = Math.ceil(w / ART_CELL), rows = Math.ceil(h / ART_CELL);
  const on = new Uint8Array(cols * rows);
  let any = false;
  for (let y = 0, i = 0; y < h; y++) {
    const gr = (y >> 5) * cols;
    for (let x = 0; x < w; x++, i++) {
      if (pixels[i] !== 0) { on[gr + (x >> 5)] = 1; any = true; }
    }
  }
  return { cols, rows, w, h, on, any };
}

export type CaveGlowOptions = { now: number; alpha: number; still: boolean; night: number; effects: boolean; light?: ShaftLight };

export class CrystalCavesArt {
  private map: CityMap | null = null;
  plan: CrystalCavesPlan | null = null;
  private floor: HTMLCanvasElement | null = null;
  private glow: HTMLCanvasElement | null = null;
  private glowCells: ArtCells | null = null;
  private glowPiecesCache: ScreenPieceCache | null = null;
  private glowScreen: HTMLCanvasElement | null = null;
  private halos = new Map<string, HTMLCanvasElement>();
  private patches: { cv: HTMLCanvasElement; x0: number; y0: number }[] = [];
  private column: HTMLCanvasElement | null = null;
  private lit: HTMLCanvasElement | null = null;
  private sunPatches: { cv: HTMLCanvasElement; key: string }[] = [];
  private openMask: HTMLCanvasElement | null = null;
  private openCells: ArtCells | null = null;
  private openBandsCache: ScreenPieceCache | null = null;
  private screenGrid = new Uint8Array(0);
  private opening: { cv: HTMLCanvasElement; key: string } | null = null;

  /** Plans `map`'s caves (and repaints their floor) when the map changes. */
  sync(map: CityMap) {
    if (map === this.map) return;
    this.map = map;
    this.plan = crystalCavesPlan(map);
    this.floor = this.glow = this.lit = null;
    this.glowCells = null;
    this.glowPiecesCache = null;
    this.patches = [];
    this.sunPatches = [];
    this.opening = null;
  }

  private setMask(m: { pixels: Uint32Array; w: number; h: number }) {
    this.openMask = canvasOf(m.pixels, m.w, m.h);
    this.openCells = scanArtCells(m.pixels, m.w, m.h);
    this.openBandsCache = null;
  }

  private mask() {
    if (!this.openMask) this.setMask(drain(this.masking ??= openingPixels()));
    return this.openMask!;
  }
  /** The floor and the opening's mask, half made ahead (`prepare`). */
  private painting: { plan: CrystalCavesPlan; steps: Generator<void, Uint32Array, void> } | null = null;
  private masking: Generator<void, { pixels: Uint32Array; w: number; h: number }, void> | null = null;

  /** Plans `map`'s caves and makes, for about `ms`, what their first frame
   * would (the floor, its daylit copy, the opening's mask and the daylight
   * patches), ahead of a battle crossing into them; whether any is left. */
  prepare(map: CityMap, ms: number) {
    if (typeof document === "undefined") return false;
    this.sync(map);
    const end = performance.now() + ms, plan = this.plan!;
    if (!this.floor) {
      if (this.painting?.plan !== plan) this.painting = { plan, steps: cavePixelSteps(plan) };
      for (;;) {
        const r = this.painting.steps.next();
        if (r.done) { this.setFloor(r.value); break; }
        if (performance.now() >= end) return true;
      }
    }
    if (!this.openMask) {
      this.masking ??= openingPixels();
      for (;;) {
        const r = this.masking.next();
        if (r.done) { this.setMask(r.value); break; }
        if (performance.now() >= end) return true;
      }
    }
    this.patchSprites();
    return false;
  }

  private setFloor(floor: Uint32Array) {
    this.floor = canvasOf(floor, W, H);
    this.lit = canvasOf(sunlitFloor(floor), W, H);
    this.painting = null;
  }

  private patchSprites() {
    if (!this.patches.length && this.plan)
      this.patches = this.plan.shafts.map((s) => { const p = patchPixels(s); return { cv: canvasOf(p.pixels, p.size, p.size), x0: p.x0, y0: p.y0 }; });
    return this.patches;
  }

  /** Disjoint integer screen-pixel pieces covering non-zero art cells of `grid`
   * shifted by `(ox, oy)` art pixels and clamped to board `[0, W] x [0, H]`. */
  private screenPiecesFor(
    grid: ArtCells | null, cache: ScreenPieceCache | null, tag: unknown,
    ox: number, oy: number, m: DOMMatrixReadOnly, px: number, cw: number, ch: number,
  ): { cache: ScreenPieceCache | null; pieces: readonly PieceBox[] | null; hit: boolean } {
    if (!grid) return { cache, pieces: null, hit: false };
    if (!grid.any || !cw || !ch) return { cache, pieces: [], hit: true };
    if (cache && cache.tag === tag && cache.ox === ox && cache.oy === oy && cache.px === px && cache.cw === cw && cache.ch === ch
      && cache.ma === m.a && cache.mb === m.b && cache.mc === m.c && cache.md === m.d && cache.me === m.e && cache.mf === m.f) {
      return { cache, pieces: cache.pieces, hit: true };
    }
    if (m.b !== 0 || m.c !== 0 || !m.a || !m.d) return { cache, pieces: null, hit: false };
    const sCols = Math.ceil(cw / SCREEN_CELL), sRows = Math.ceil(ch / SCREEN_CELL);
    if (this.screenGrid.length < sCols * sRows) this.screenGrid = new Uint8Array(sCols * sRows);
    const sg = this.screenGrid;
    sg.fill(0, 0, sCols * sRows);
    const sx = (m.a * px) / ART, sy = (m.d * px) / ART;
    let any = false;
    for (let gy = 0; gy < grid.rows; gy++) {
      const row = gy * grid.cols;
      const ay0 = Math.max(0, gy * ART_CELL + oy - 1);
      const ay1 = Math.min(H, Math.min(grid.h, (gy + 1) * ART_CELL) + oy + 1);
      if (ay1 <= ay0) continue;
      const q0 = ay0 * sy + m.f, q1 = ay1 * sy + m.f;
      const y0 = Math.max(0, Math.floor(q0 < q1 ? q0 : q1) - 2);
      const y1 = Math.min(ch, Math.ceil(q0 > q1 ? q0 : q1) + 2);
      if (y1 <= y0) continue;
      const r0 = Math.floor(y0 / SCREEN_CELL), r1 = Math.floor((y1 - 1) / SCREEN_CELL);
      for (let gx = 0; gx < grid.cols; gx++) {
        if (!grid.on[row + gx]) continue;
        const ax0 = Math.max(0, gx * ART_CELL + ox - 1);
        const ax1 = Math.min(W, Math.min(grid.w, (gx + 1) * ART_CELL) + ox + 1);
        if (ax1 <= ax0) continue;
        const p0 = ax0 * sx + m.e, p1 = ax1 * sx + m.e;
        const x0 = Math.max(0, Math.floor(p0 < p1 ? p0 : p1) - 2);
        const x1 = Math.min(cw, Math.ceil(p0 > p1 ? p0 : p1) + 2);
        if (x1 <= x0) continue;
        any = true;
        const c0 = Math.floor(x0 / SCREEN_CELL), c1 = Math.floor((x1 - 1) / SCREEN_CELL);
        for (let r = r0; r <= r1; r++) sg.fill(1, r * sCols + c0, r * sCols + c1 + 1);
      }
    }
    const pieces = any ? cellPieces(sg, sCols, sRows, SCREEN_CELL, { x: 0, y: 0, w: cw, h: ch }) : [];
    const next: ScreenPieceCache = { tag, ox, oy, ma: m.a, mb: m.b, mc: m.c, md: m.d, me: m.e, mf: m.f, px, cw, ch, pieces };
    return { cache: next, pieces, hit: false };
  }

  /** Horizontal screen bands starting at x=0 (never clipping the left edge,
   * preserving Skia's exact nearest-neighbor scanline phase across all scales
   * while skipping empty rows and empty right margin). */
  private screenBandsFor(
    grid: ArtCells | null, cache: ScreenPieceCache | null, tag: unknown,
    ox: number, oy: number, m: DOMMatrixReadOnly, px: number, cw: number, ch: number,
  ): { cache: ScreenPieceCache | null; pieces: readonly PieceBox[] | null } {
    if (!grid) return { cache, pieces: null };
    if (!grid.any || !cw || !ch) return { cache, pieces: [] };
    if (cache && cache.tag === tag && cache.ox === ox && cache.oy === oy && cache.px === px && cache.cw === cw && cache.ch === ch
      && cache.ma === m.a && cache.mb === m.b && cache.mc === m.c && cache.md === m.d && cache.me === m.e && cache.mf === m.f) {
      return { cache, pieces: cache.pieces };
    }
    if (m.b !== 0 || m.c !== 0 || !m.a || !m.d) return { cache, pieces: null };
    const sRows = Math.ceil(ch / SCREEN_CELL);
    const rowRight = new Int32Array(sRows);
    const sx = (m.a * px) / ART, sy = (m.d * px) / ART;
    for (let gy = 0; gy < grid.rows; gy++) {
      const row = gy * grid.cols;
      const ay0 = Math.max(0, gy * ART_CELL + oy - 1);
      const ay1 = Math.min(H, Math.min(grid.h, (gy + 1) * ART_CELL) + oy + 1);
      if (ay1 <= ay0) continue;
      const q0 = ay0 * sy + m.f, q1 = ay1 * sy + m.f;
      const y0 = Math.max(0, Math.floor(q0 < q1 ? q0 : q1) - 2);
      const y1 = Math.min(ch, Math.ceil(q0 > q1 ? q0 : q1) + 2);
      if (y1 <= y0) continue;
      let maxRight = 0;
      for (let gx = 0; gx < grid.cols; gx++) {
        if (!grid.on[row + gx]) continue;
        const ax0 = Math.max(0, gx * ART_CELL + ox - 1);
        const ax1 = Math.min(W, Math.min(grid.w, (gx + 1) * ART_CELL) + ox + 1);
        if (ax1 <= ax0) continue;
        const p0 = ax0 * sx + m.e, p1 = ax1 * sx + m.e;
        const x0 = Math.max(0, Math.floor(p0 < p1 ? p0 : p1) - 2);
        const x1 = Math.min(cw, Math.ceil(p0 > p1 ? p0 : p1) + 2);
        if (x1 > x0 && x1 > maxRight) maxRight = x1;
      }
      if (!maxRight) continue;
      const r0 = Math.floor(y0 / SCREEN_CELL), r1 = Math.floor((y1 - 1) / SCREEN_CELL);
      const snappedRight = Math.min(cw, Math.ceil(maxRight / SCREEN_CELL) * SCREEN_CELL);
      for (let r = r0; r <= r1; r++) if (snappedRight > rowRight[r]) rowRight[r] = snappedRight;
    }
    const pieces: PieceBox[] = [];
    for (let r = 0; r < sRows; ) {
      const w = rowRight[r];
      if (!w) { r++; continue; }
      let r1 = r + 1;
      while (r1 < sRows && rowRight[r1] === w) r1++;
      const y = r * SCREEN_CELL;
      pieces.push({ x: 0, y, w, h: Math.min(ch, r1 * SCREEN_CELL) - y });
      r = r1;
    }
    const next: ScreenPieceCache = { tag, ox, oy, ma: m.a, mb: m.b, mc: m.c, md: m.d, me: m.e, mf: m.f, px, cw, ch, pieces };
    return { cache: next, pieces };
  }

  /** The cavern floor over the open ground, and the patches of daylight lit
   * into it where `light` has them now (slid away from under their holes as
   * the sun crosses the sky; only floor shows them). */
  drawFloor(c: CanvasRenderingContext2D, px: number, alpha: number, light: ShaftLight = shaftLight()) {
    if (!this.plan || alpha <= 0 || typeof document === "undefined") return;
    if (!this.floor) this.setFloor(drain(this.painting?.plan === this.plan ? this.painting.steps : cavePixelSteps(this.plan)));
    const m = c.getTransform(), cw = c.canvas.width, ch = c.canvas.height;
    let wx0 = -Infinity, wy0 = -Infinity, wx1 = Infinity, wy1 = Infinity;
    if (m.b === 0 && m.c === 0 && m.a && m.d && cw && ch) {
      const a0 = -m.e / (m.a * px), a1 = (cw - m.e) / (m.a * px);
      const b0 = -m.f / (m.d * px), b1 = (ch - m.f) / (m.d * px);
      wx0 = (a0 < a1 ? a0 : a1) - 0.5; wx1 = (a0 > a1 ? a0 : a1) + 0.5;
      wy0 = (b0 < b1 ? b0 : b1) - 0.5; wy1 = (b0 > b1 ? b0 : b1) + 0.5;
    }
    c.save();
    c.imageSmoothingEnabled = false;
    c.globalAlpha *= alpha;
    c.drawImage(this.floor!, 0, 0, CELLS_W * px, CELLS_H * px);
    const ox = Math.round(light.shift.x * ART), oy = Math.round(light.shift.y * ART), key = `${ox}:${oy}`;
    c.globalAlpha *= 0.3 + 0.7 * light.day;
    // The sky through the great opening, its edge's shadow sliding with the
    // sun like the patches.
    const openMask = this.mask();
    if (!this.opening) this.opening = { cv: Object.assign(document.createElement("canvas"), { width: W, height: H }), key: "" };
    if (this.opening.key !== key) {
      const sc = this.opening.cv.getContext("2d")!;
      sc.globalCompositeOperation = "copy";
      sc.drawImage(openMask, ox - OPEN_PAD, oy - OPEN_PAD);
      sc.globalCompositeOperation = "source-in";
      sc.drawImage(this.lit!, 0, 0);
      this.opening.key = key;
    }
    const openRes = this.screenBandsFor(this.openCells, this.openBandsCache, this.openMask, ox - OPEN_PAD, oy - OPEN_PAD, m, px, cw, ch);
    this.openBandsCache = openRes.cache;
    if (openRes.pieces === null) {
      c.save();
      c.globalAlpha *= 0.55;
      c.drawImage(this.opening.cv, 0, 0, CELLS_W * px, CELLS_H * px);
      c.restore();
    } else if (openRes.pieces.length) {
      const bw = CELLS_W * px, bh = CELLS_H * px;
      c.save();
      c.globalAlpha *= 0.55;
      for (let i = 0; i < openRes.pieces.length; i++) {
        const p = openRes.pieces[i];
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.beginPath(); c.rect(p.x, p.y, p.w, p.h); c.clip();
        c.setTransform(m);
        c.drawImage(this.opening.cv, 0, 0, bw, bh);
        c.restore();
      }
      c.restore();
    }
    const patches = this.patchSprites();
    for (let i = 0; i < patches.length; i++) {
      const patch = patches[i];
      const size = patch.cv.width, x0 = patch.x0 + ox, y0 = patch.y0 + oy;
      if ((x0 + size) / ART < wx0 || x0 / ART > wx1 || (y0 + size) / ART < wy0 || y0 / ART > wy1) continue;
      let sp = this.sunPatches[i];
      if (!sp) sp = this.sunPatches[i] = { cv: Object.assign(document.createElement("canvas"), { width: size, height: size }), key: "" };
      if (sp.key !== key) {
        // The patch's shape, filled with the lit floor under where it lies.
        const sc = sp.cv.getContext("2d")!;
        sc.globalCompositeOperation = "copy";
        sc.drawImage(patch.cv, 0, 0);
        sc.globalCompositeOperation = "source-in";
        sc.drawImage(this.lit!, -x0, -y0);
        sp.key = key;
      }
      c.drawImage(sp.cv, (x0 / ART) * px, (y0 / ART) * px, (size / ART) * px, (size / ART) * px);
    }
    c.restore();
  }

  private halo(rgb: string) {
    let h = this.halos.get(rgb);
    if (!h) this.halos.set(rgb, (h = haloSprite(rgb)));
    return h;
  }

  /** Everything that glows, over the battle's darkness: the crystals', ponds'
   * and mushrooms' own light and halos, the ponds' glints, the spores, and
   * the shafts of daylight (moonlight by `night`) with their dust. */
  drawGlow(c: CanvasRenderingContext2D, px: number, o: CaveGlowOptions) {
    const plan = this.plan;
    if (!plan || o.alpha <= 0 || typeof document === "undefined") return;
    if (!this.glow) {
      const gp = glowPixels(plan);
      this.glow = canvasOf(gp, W, H);
      this.glowCells = scanArtCells(gp, W, H);
      this.glowPiecesCache = null;
    }
    this.column ??= columnSprite();
    const light = o.light ?? shaftLight(), ox = Math.round(light.shift.x * ART), oy = Math.round(light.shift.y * ART);
    this.patchSprites();
    const t = o.still ? 0 : o.now / 1000, base = c.globalAlpha * o.alpha;
    const night = Math.max(0, Math.min(1, o.night));
    const mat = c.getTransform(), cw = c.canvas.width, ch = c.canvas.height;
    let wx0 = -Infinity, wy0 = -Infinity, wx1 = Infinity, wy1 = Infinity;
    if (mat.b === 0 && mat.c === 0 && mat.a && mat.d && cw && ch) {
      const a0 = -mat.e / (mat.a * px), a1 = (cw - mat.e) / (mat.a * px);
      const b0 = -mat.f / (mat.d * px), b1 = (ch - mat.f) / (mat.d * px);
      wx0 = (a0 < a1 ? a0 : a1) - 0.5; wx1 = (a0 > a1 ? a0 : a1) + 0.5;
      wy0 = (b0 < b1 ? b0 : b1) - 0.5; wy1 = (b0 > b1 ? b0 : b1) + 0.5;
    }
    c.save();
    c.globalCompositeOperation = "lighter";
    // The glowing pixels themselves, brighter the darker it is.
    c.imageSmoothingEnabled = false;
    c.globalAlpha = base * (0.15 + 0.6 * night);
    const glowRes = this.screenPiecesFor(this.glowCells, this.glowPiecesCache, plan, 0, 0, mat, px, cw, ch);
    this.glowPiecesCache = glowRes.cache;
    if (glowRes.pieces === null) {
      c.drawImage(this.glow, 0, 0, CELLS_W * px, CELLS_H * px);
    } else if (glowRes.pieces.length) {
      let gs = this.glowScreen;
      if (!gs) gs = this.glowScreen = document.createElement("canvas");
      const resized = gs.width !== cw || gs.height !== ch;
      if (resized) { gs.width = cw; gs.height = ch; }
      if (!glowRes.hit || resized) {
        const uc = gs.getContext("2d")!;
        uc.setTransform(1, 0, 0, 1, 0, 0);
        if (!resized) uc.clearRect(0, 0, cw, ch);
        uc.globalCompositeOperation = "lighter";
        uc.imageSmoothingEnabled = false;
        uc.setTransform(mat);
        uc.drawImage(this.glow, 0, 0, CELLS_W * px, CELLS_H * px);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < glowRes.pieces.length; i++) {
        const p = glowRes.pieces[i];
        c.drawImage(gs, p.x, p.y, p.w, p.h, p.x, p.y, p.w, p.h);
      }
      c.setTransform(mat);
    }
    // Soft halos, each breathing slowly.
    c.imageSmoothingEnabled = true;
    const halo = (x: number, y: number, r: number, rgb: string, k: number, phase: number) => {
      if (x + r < wx0 || x - r > wx1 || y + r < wy0 || y - r > wy1) return;
      const breathe = o.still ? 1 : 0.82 + 0.18 * Math.sin(t * 0.7 + phase * 6.28);
      c.globalAlpha = Math.min(1, base * k * breathe * (0.55 + 0.45 * night));
      const s = r * px * 2;
      c.drawImage(this.halo(rgb), x * px - s / 2, y * px - s / 2, s, s);
    };
    for (const p of plan.ponds) halo(p.x, p.y, p.r * 2.6, HALO.pond, 0.4, hash01(p.seed, 880));
    for (const cr of plan.crystals) halo(cr.x, cr.y - cr.r * 0.6, cr.r * 3.4, cr.blue ? HALO.ice : HALO.violet, 0.9, hash01(cr.seed, 881));
    for (const m of plan.mushrooms) halo(m.x, m.y, m.r * 2.8, m.hue ? HALO.lilac : HALO.teal, 0.75, hash01(m.seed, 882));
    // The daylight: a bright patch on the floor and a soft column of light
    // rising from it toward its hole, warm by day, pale and dim by night.
    const sway = (s: LightShaft) => (o.still ? 1 : 0.9 + 0.1 * Math.sin(t * 0.21 + hash01(s.seed, 883) * 6.28));
    const theta = Math.atan2(-light.up.x, light.up.y);
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    for (let i = 0; i < plan.shafts.length; i++) {
      const s = plan.shafts[i];
      const k = sway(s) * (1 - 0.72 * night), fx = s.x + ox / ART, fy = s.y + oy / ART;
      // Bounding box of the rotated column rect [-w, -s.r*0.3] .. [+w, light.length - s.r*0.3] in world cells.
      const hw = s.r * 1.9, yTop = -s.r * 0.3, yBot = light.length - s.r * 0.3;
      const c0x = fx + (-hw * cosT - yTop * sinT), c0y = fy + (-hw * sinT + yTop * cosT);
      const c1x = fx + (hw * cosT - yTop * sinT), c1y = fy + (hw * sinT + yTop * cosT);
      const c2x = fx + (-hw * cosT - yBot * sinT), c2y = fy + (-hw * sinT + yBot * cosT);
      const c3x = fx + (hw * cosT - yBot * sinT), c3y = fy + (hw * sinT + yBot * cosT);
      if (Math.max(c0x, c1x, c2x, c3x) >= wx0 && Math.min(c0x, c1x, c2x, c3x) <= wx1
        && Math.max(c0y, c1y, c2y, c3y) >= wy0 && Math.min(c0y, c1y, c2y, c3y) <= wy1) {
        c.globalCompositeOperation = "screen";
        c.globalAlpha = Math.min(1, base * 0.46 * k);
        c.save();
        c.translate(fx * px, fy * px);
        c.rotate(theta);
        const w = s.r * px * 1.9;
        c.drawImage(this.column, -w, -s.r * px * 0.3, 2 * w, light.length * px);
        c.restore();
      }
      c.globalCompositeOperation = "lighter";
      // The patch itself is lit in the floor; over the darkness it shows a
      // little, and by night as pale moonlight.
      const patch = this.patches[i], pw = patch.cv.width / ART;
      const px0 = (patch.x0 + ox) / ART, py0 = (patch.y0 + oy) / ART;
      if (px0 + pw >= wx0 && px0 <= wx1 && py0 + pw >= wy0 && py0 <= wy1) {
        const size = (patch.cv.width / ART) * px;
        c.imageSmoothingEnabled = false;
        c.globalAlpha = Math.min(1, base * (0.06 + 0.16 * night) * sway(s));
        c.drawImage(patch.cv, ((patch.x0 + ox) / ART) * px, ((patch.y0 + oy) / ART) * px, size, size);
      }
      c.imageSmoothingEnabled = true;
      halo(fx, fy, s.r * 2.4, night > 0.5 ? "200,220,255" : "255,236,190", 0.45 * k, hash01(s.seed, 884));
    }
    // The opening by night: pale moonlight, a little by day.
    c.globalCompositeOperation = "lighter";
    c.imageSmoothingEnabled = false;
    c.globalAlpha = Math.min(1, base * (0.04 + 0.13 * night));
    const m = this.mask();
    const openRes = this.screenBandsFor(this.openCells, this.openBandsCache, this.openMask, ox - OPEN_PAD, oy - OPEN_PAD, mat, px, cw, ch);
    this.openBandsCache = openRes.cache;
    // Only over the field: the wilds light their own floor (`wilds.ts`).
    if (openRes.pieces === null) {
      c.save();
      c.beginPath();
      c.rect(0, 0, CELLS_W * px, CELLS_H * px);
      c.clip();
      c.drawImage(m, ((ox - OPEN_PAD) / ART) * px, ((oy - OPEN_PAD) / ART) * px, (m.width / ART) * px, (m.height / ART) * px);
      c.restore();
    } else if (openRes.pieces.length) {
      const mx = ((ox - OPEN_PAD) / ART) * px, my = ((oy - OPEN_PAD) / ART) * px;
      const mw = (m.width / ART) * px, mh = (m.height / ART) * px;
      c.save();
      c.beginPath();
      c.rect(0, 0, CELLS_W * px, CELLS_H * px);
      c.clip();
      for (let i = 0; i < openRes.pieces.length; i++) {
        const p = openRes.pieces[i];
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.beginPath(); c.rect(p.x, p.y, p.w, p.h); c.clip();
        c.setTransform(mat);
        c.drawImage(m, mx, my, mw, mh);
        c.restore();
      }
      c.restore();
    }
    // Pixel details: pond glints, spores and dust, on the art grid.
    c.globalCompositeOperation = "lighter";
    c.imageSmoothingEnabled = false;
    const dot = artPen(c, px);
    if (o.effects) {
      for (const p of plan.ponds) {
        if (p.x + p.r < wx0 || p.x - p.r > wx1 || p.y + p.r < wy0 || p.y - p.r > wy1) continue;
        for (let k = 0; k < 6; k++) {
          const u = (salt: number) => hash01(p.seed, k, salt);
          const a = u(885) * 6.28, d = Math.sqrt(u(886)) * p.r * 0.75;
          const on = o.still ? (k % 2 ? 0 : 0.6) : Math.max(0, Math.sin(t * (0.8 + u(887)) + u(888) * 6.28)) ** 3;
          if (on <= 0.05) continue;
          const gx = p.x + Math.cos(a) * d, gy = p.y + Math.sin(a) * d;
          if (gx < wx0 || gx > wx1 || gy < wy0 || gy > wy1) continue;
          c.globalAlpha = base * on;
          c.fillStyle = "#e8fbff";
          dot(Math.floor(gx * ART), Math.floor(gy * ART));
        }
      }
      for (const m of plan.mushrooms) {
        for (let k = 0; k < CRYSTAL_CAVES.spores; k++) {
          const s = sporeAt(m, k, t);
          if (s.show <= 0.04 || s.x < wx0 || s.x > wx1 || s.y < wy0 || s.y > wy1) continue;
          c.globalAlpha = Math.min(1, base * s.show * (0.6 + 0.4 * night));
          c.fillStyle = m.hue ? "#e2c8ff" : "#b8ffe8";
          dot(Math.floor(s.x * ART), Math.floor(s.y * ART));
        }
      }
      if (!o.still)
        for (let j = 0; j < CAVE_OPENING.dust; j++) {
          const d = openingDustAt(j, t);
          if (d.x < wx0 || d.x > wx1 || d.y < wy0 || d.y > wy1) continue;
          const x = Math.floor(d.x * ART), y = Math.floor(d.y * ART);
          const lit = openingLight(x - ox, y - oy);
          if (lit < 0.5 || y < 0) continue;
          c.globalAlpha = Math.min(1, base * d.twinkle * 0.55 * (1 - 0.72 * night));
          c.fillStyle = night > 0.5 ? "#dfe8ff" : "#fff2d0";
          dot(x, y);
        }
      if (!o.still)
        for (const s of plan.shafts) {
          const k = 1 - 0.72 * night;
          for (let j = 0; j < CRYSTAL_CAVES.dust; j++) {
            const d = dustAt(s, j, t, light);
            if (d.show <= 0.04 || d.x < wx0 || d.x > wx1 || d.y < wy0 || d.y > wy1) continue;
            c.globalAlpha = Math.min(1, base * d.show * 0.7 * k);
            c.fillStyle = night > 0.5 ? "#dfe8ff" : "#fff2d0";
            dot(Math.floor(d.x * ART), Math.floor(d.y * ART));
          }
        }
    }
    c.restore();
  }
}
