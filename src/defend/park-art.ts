import { ART_NAMES } from "./art-overrides.ts";
import { LOOKS, PARK_LOOKS, parkClimate, parkLookKey, type ParkClimate, type TreeLook } from "./park-look.ts";
import { sourcePixels, type ArtPiece } from "./sprite-source.ts";
import { outlinePixels, spriteCanvas } from "./damage-art.ts";
import { onPixelArt } from "./pixel-sprites.ts";
import { padPixels, sceneryOutlinesOn } from "./scenery-looks.ts";
import { ART } from "./art-scale.ts";
/** The parks' ponds and trees as pixel art: painted pixel by pixel at `ART`
 * pixels a cell (as the park grass's blades are), then drawn into the city
 * layer scaled up with smoothing off, so they sit with the blocky roofs,
 * grass and flagstones instead of looking smooth and painterly beside them.
 *
 * - **Ponds:** the smooth union of each water cell's disc (`pondField`,
 *   over the discs `pondDisc` describes), so a pond is one rounded body of
 *   water, in bands by the distance in from its shore: a black outline, a
 *   muddy bank, reedy shallows, open water and a darker deep heart, the
 *   band edges broken with a checker dither; flat glints and lily pads,
 *   some in flower.
 * - **Trees:** lumpy round canopies with a one-pixel outline and four
 *   shades lit from the upper left, dithered where shades meet. They stand
 *   over the walkers, so each is baked as its own sprite (`trees`) the
 *   renderer draws after the units (`park-trees.ts`); their shadows are cast
 *   with the buildings' (`shadow-art.ts`).
 *
 * An Ambush river is painted here too, but as the forest's lakes are
 * (`river-art.ts`), and is no pond: no ducks, ripples or reflections.
 *
 * Baked once per city (`parkArt`), with the open-water mask the ripples,
 * reflections and ducks keep to. Presentation only. */
import { CELLS_H, CELLS_W, hash, hash01 } from "./grid.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { POND_BLEND, hasTree, pondDisc, pondField, treeCanopy } from "./park-geometry.ts";
import { paintRiver, riverBed, riverCanvas, riverCell, riverShape } from "./river-art.ts";

/** Art pixels a cell. */
export { ART } from "./art-scale.ts";
const W = CELLS_W * ART, H = CELLS_H * ART;

/** One tree's sprite: its art-pixel box and canopy, centre and radius in cells. */
export type TreeSprite = { x: number; y: number; w: number; h: number; canvas: HTMLCanvasElement | null; cx: number; cy: number; r: number };

export type ParkArt = {
  /** Art pixels across (rows are this long in `open`). */
  width: number;
  /** The ponds, transparent elsewhere, `W × H` art pixels. */
  canvas: HTMLCanvasElement | null;
  /** Every tree in one `W × H` canvas (the ponds mirror them). */
  canopies: HTMLCanvasElement | null;
  /** Each tree on its own, in reading order. */
  trees: TreeSprite[];
  /** 1 on art pixels of open water (where ripples and ducks may be). */
  open: Uint8Array;
  /** The open water as a white-on-clear canvas, for masking. */
  mask: HTMLCanvasElement | null;
};

const caches = new Map<string, WeakMap<CityMap, ParkArt>>();
let cache = new WeakMap<CityMap, ParkArt>();
/** Recent art by what it's painted from, oldest first (`parksKey`). */
let recent = new Map<string, ParkArt>();
onPixelArt(()=>{caches.clear();recent=new Map();});

/** What the parks' art is painted from, one letter a cell: park, pond and
 * bridged water, so a city regenerated after an edit that left its parks
 * alone shares their art (and its ducks and ripples carry on). Null with a
 * river, whose banks read every cell. */
function parksKey(map: CityMap): string | null {
  if (riverBed(map)) return null;
  const codes = new Uint8Array(map.type.length);
  for (let i = 0; i < codes.length; i++) codes[i] = map.type[i] === CellType.PARK ? 112 : map.type[i] === CellType.WATER ? 119 : map.bridges?.[i] === 2 ? 98 : 46;
  let key = "";
  for (let i = 0; i < codes.length; i += 4096) key += String.fromCharCode(...codes.subarray(i, i + 4096));
  return key;
}

/** Whether art pixel (x, y) is open water. */
export const openAt = (art: ParkArt, x: number, y: number) =>
  x >= 0 && y >= 0 && x < W && y < H && art.open[y * W + x] === 1;

/** `map`'s park art, baked on first use. */
export function parkArt(map: CityMap): ParkArt {
  const look = parkLookKey();
  cache = caches.get(look) ?? new WeakMap();
  caches.set(look, cache);
  let art = cache.get(map);
  if (art) return art;
  const plan = parksKey(map), key = plan === null ? null : look + plan;
  art = key === null ? undefined : recent.get(key);
  if (key !== null) recent.delete(key);
  art ??= bake(map);
  if (key !== null) {
    recent.set(key, art);
    if (recent.size > 4) recent.delete(recent.keys().next().value!);
  }
  cache.set(map, art);
  return art;
}

/** Pond bands, darkest edge first, each from its distance in from the
 * shore (art pixels; 1 on the shore's own pixels). */
const BANDS = [
  { from: 0, color: 0x354943 },
  { from: 1.5, color: 0x45665e },
  { from: 2.5, color: 0x397481 },
  { from: 3.5, color: 0x2b5d71 },
  { from: 6, color: 0x244f66 },
];
const GLINT = 0x9cc8d6, PAD = 0x4f7d3b, PAD_DARK = 0x3a5f2c, BLOSSOM = [0xe9d7e0, 0xf2eecb];
const TREE = { outline: 0x0b0907, dark: [0x223b1c, 0x284420], mid: [0x2f5224, 0x335a27], light: [0x45702f, 0x4a7a36], top: [0x679c4e, 0x6fa452] };

function bake(map: CityMap): ParkArt {
  const px = new Uint32Array(W * H), open = new Uint8Array(W * H), leaves = new Uint32Array(W * H);
  paintPonds(map, px, open);
  const trees = paintTrees(map, leaves, open);
  let canvas: HTMLCanvasElement | null = null, mask: HTMLCanvasElement | null = null, canopies: HTMLCanvasElement | null = null;
  if (typeof document !== "undefined") {
    canvas = toCanvas(px);
    canopies = toCanvas(leaves);
    const m = new Uint32Array(W * H);
    for (let i = 0; i < m.length; i++) if (open[i]) m[i] = 0xffffffff;
    mask = toCanvas(m);
  }
  return { width: W, canvas, canopies, trees, open, mask };
}

/** Opaque little-endian RGBA for 0xRRGGBB. */
const rgba = (c: number) => ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;

function toCanvas(px: Uint32Array, w = W, h = H) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  const img = c.createImageData(w, h);
  new Uint32Array(img.data.buffer).set(px);
  c.putImageData(img, 0, 0);
  return cv;
}

function paintPonds(map: CityMap, px: Uint32Array, open: Uint8Array) {
  // An Ambush river, as the forest's lakes are painted, its water running
  // on under the bridges; its live water is `RiverLife`'s, not the ponds'.
  const bed = riverBed(map);
  if (bed) paintRiver(px, riverShape(bed), riverCanvas(map, true), { x0: 0, y0: 0, x1: W, y1: H });
  const discs: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < map.type.length; i++) {
    // A bridge's water runs on under it; a river is painted as the lakes are.
    if ((map.type[i] !== CellType.WATER && map.bridges?.[i] !== 2) || riverCell(map, i)) continue;
    const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
    discs.push(pondDisc(cx, cy, 1));
  }
  if (!discs.length) return;
  // The ponds' shape: every art pixel inside the smooth union of the discs.
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  for (const d of discs) {
    bx0 = Math.min(bx0, Math.floor((d.x - d.r) * ART) - 2), by0 = Math.min(by0, Math.floor((d.y - d.r) * ART) - 2);
    bx1 = Math.max(bx1, Math.ceil((d.x + d.r) * ART) + 2), by1 = Math.max(by1, Math.ceil((d.y + d.r) * ART) + 2);
  }
  bx0 = Math.max(0, bx0), by0 = Math.max(0, by0), bx1 = Math.min(W - 1, bx1), by1 = Math.min(H - 1, by1);
  const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, inside = new Uint8Array(bw * bh);
  for (const d of discs) {
    const reach = d.r + POND_BLEND;
    const x0 = Math.max(bx0, Math.floor((d.x - reach) * ART)), x1 = Math.min(bx1, Math.ceil((d.x + reach) * ART));
    const y0 = Math.max(by0, Math.floor((d.y - reach) * ART)), y1 = Math.min(by1, Math.ceil((d.y + reach) * ART));
    const near = discs.filter((o) => Math.abs(o.x - d.x) < 2.5 && Math.abs(o.y - d.y) < 2.5);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = (y - by0) * bw + x - bx0;
        if (!inside[k] && pondField(near, (x + 0.5) / ART, (y + 0.5) / ART) > 0) inside[k] = 1;
      }
  }
  // Bands follow the distance in from the shore, so they run round the
  // whole pond as one: a black outline, the bank, the shallows, the open
  // water and the deep, each edge dithered on odd pixels.
  const depth = shoreDistance(inside, bw, bh);
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++) {
      const k = (y - by0) * bw + x - bx0;
      if (!inside[k]) continue;
      const v = depth[k] - ((x + y) & 1) * 0.4;
      let band = 0;
      while (band < BANDS.length - 1 && v >= BANDS[band + 1].from) band++;
      px[y * W + x] = rgba(BANDS[band].color);
      open[y * W + x] = band >= 3 ? 1 : 0;
    }
  // Nothing swims or ripples under a bridge.
  if (map.bridges)
    for (let i = 0; i < map.bridges.length; i++) {
      if (!map.bridges[i]) continue;
      const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
      for (let y = cy * ART; y < (cy + 1) * ART; y++) open.fill(0, y * W + cx * ART, y * W + (cx + 1) * ART);
    }
  // Glints and lily pads on the open water.
  for (let i = 0; i < map.type.length; i++) {
    if (map.type[i] !== CellType.WATER || riverCell(map, i)) continue;
    const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
    // Glints on about half the cells, anywhere in them, so they don't line
    // up into the cells' grid.
    const gx = cx * ART + Math.floor(hash01(cx, cy, 61) * 7), gy = cy * ART + Math.floor(hash01(cx, cy, 62) * 8);
    if (hash01(cx, cy, 72) < 0.55) for (let k = 0; k < 2 + (hash(cx, cy, 70) % 2); k++) put(px, open, gx + k, gy, GLINT);
    if (hash01(cx, cy, 63) >= 0.35) continue;
    const lx = cx * ART + 2 + Math.floor(hash01(cx, cy, 64) * 4), ly = cy * ART + 2 + Math.floor(hash01(cx, cy, 65) * 4);
    // A notched pad: three pixels wide, two tall, a darker underside.
    for (const [dx, dy, c] of [[0, 0, PAD], [1, 0, PAD], [-1, 1, PAD], [0, 1, PAD], [1, 1, PAD_DARK], [2, 1, PAD]] as const) put(px, open, lx + dx, ly + dy, c);
    if (hash01(cx, cy, 69) < 0.4) put(px, open, lx, ly, BLOSSOM[hash(cx, cy, 71) % 2]);
  }
}

/** Each pixel's distance in from the outside of `inside` (art pixels, 1 on
 * the shore's own pixels), by two chamfer passes. */
function shoreDistance(inside: Uint8Array, w: number, h: number) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = inside[i] ? 1e9 : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4);
    }
  return d;
}

/** Paints over open water only, keeping glints and pads off the bank. */
function put(px: Uint32Array, open: Uint8Array, x: number, y: number, c: number) {
  if (x < 0 || y < 0 || x >= W || y >= H || open[y * W + x] !== 1) return;
  px[y * W + x] = rgba(c);
}

/** One park canopy's unpadded source box. Seeded shapes share a named
 * artist variant by palette and dimensions, as seeded roofs do. */
export function parkTreeSource(cx: number, cy: number, look: ParkClimate = parkClimate()) {
  const tree = LOOKS[look].tree;
  if (tree.kind === "palm") return palmSource(cx, cy);
  if (tree.kind === "crystal") return crystalSource(cx, cy, look, tree);
  if (tree.kind === "pine") return pineSource(cx, cy);
  if (tree.kind === "toadstool") return toadstoolSource(cx, cy, look, tree);
  if (tree.kind === "thorn") return thornSource(cx, cy, tree);
  const pal = look === "meadow" ? TREE : tree;
  const dark = hash01(cx,cy,22)<.5 ? 0 : 1, own: [number,number,number][]=[];
  treePixels(cx,cy,(x,y,part,light)=>{
    if(part === "edge") return;
    const v=light+((x+y)&1)*.12-.06;
    // Some looks' trees bear fruit or blossom: a dot here and there.
    const fruit = tree.fruit && v > -0.5 && hash01(x, y, 23) < 0.07 ? tree.fruit[hash(x, y, 24) % tree.fruit.length] : 0;
    own.push([x,y,fruit || (v>.55?pal.top[dark]:v>.12?pal.light[dark]:v>-.35?pal.mid[dark]:pal.dark[dark])]);
  });
  const x0=Math.min(...own.map(p=>p[0])),y0=Math.min(...own.map(p=>p[1]));
  const w=Math.max(...own.map(p=>p[0]))-x0+1,h=Math.max(...own.map(p=>p[1]))-y0+1;
  const data=new Uint32Array(w*h);
  for(const [x,y,c] of own)data[(y-y0)*w+x-x0]=rgba(c);
  const name=ART_NAMES.scenery(look === "meadow" ? `park-tree-${dark}-${w}x${h}` : `park-${look}-tree-${dark}-${w}x${h}`);
  return {x:x0,y:y0,w,h,name,data:sourcePixels(name,w,h,()=>data)};
}

/** Pixels gathered by key `y * 4096 + x`, cropped to their box and named. */
function cropped(own: Map<number, [number, number, number]>, stem: string) {
  const pts = [...own.values()];
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const w = Math.max(...pts.map((p) => p[0])) - x0 + 1, h = Math.max(...pts.map((p) => p[1])) - y0 + 1;
  const data = new Uint32Array(w * h);
  for (const [x, y, c] of pts) data[(y - y0) * w + x - x0] = rgba(c);
  const name = ART_NAMES.scenery(`${stem}-${w}x${h}`);
  return { x: x0, y: y0, w, h, name, data: sourcePixels(name, w, h, () => data) };
}
const gather = () => {
  const own = new Map<number, [number, number, number]>();
  const put = (x: number, y: number, c: number, over = true) => {
    const X = Math.floor(x), Y = Math.floor(y);
    if (X < 0 || Y < 0 || X >= W || Y >= H) return;
    if (over || !own.has(Y * 4096 + X)) own.set(Y * 4096 + X, [X, Y, c]);
  };
  return { own, put };
};
/** How squarely a direction (ux, uy) faces the light from the upper left. */
const litBy = (ux: number, uy: number) => -ux * 0.6 - uy * 0.8;

/** A cluster of crystal spires seen from above, for a grotto or a geode:
 * four to six shards splaying from a dark root, each lit along the facet
 * that faces the light, shaded on the other, its point bright. */
function crystalSource(cx: number, cy: number, look: ParkClimate, tree: Extract<TreeLook, { kind: "crystal" }>) {
  const t = treeCanopy(cx, cy), ox = t.x * ART, oy = t.y * ART, R = Math.max(4, t.r * ART * 1.25);
  const [deep, mid, lit, tip] = tree.tones, n = 4 + (hash(cx, cy, 27) % 3), phase = hash01(cx, cy, 26) * 6.28;
  const { own, put } = gather();
  // Shorter shards first, so the long ones lie over them.
  const shards = Array.from({ length: n }, (_, k) => ({
    a: phase + (k / n) * Math.PI * 2 + (hash01(cx, cy, 28, k) - 0.5) * 0.7, len: R * (0.55 + hash01(cx, cy, 29, k) * 0.5),
  })).sort((p, q) => p.len - q.len);
  for (const { a, len } of shards) {
    const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, half = 1.3 + len * 0.12;
    for (let s = 0; s <= len; s += 0.4) {
      const hw = half * (1 - s / len) + 0.35;
      for (let o = -hw; o <= hw; o += 0.4) {
        const c = s > len - 1.3 ? tip : s < 1.2 ? deep : Math.abs(o) < 0.45 ? lit : litBy(nx, ny) * Math.sign(o) > 0 ? lit : mid;
        put(ox + ux * s + nx * o, oy + uy * s + ny * o, c);
      }
    }
  }
  for (let y = -1; y <= 0; y++) for (let x = -1; x <= 0; x++) put(ox + x, oy + y, deep);
  return cropped(own, `park-${look}-crystal`);
}

/** A snowy pine from above: a star of needled boughs, tier on tier, dark
 * green deepening to its rim, snow lying on the lit side of each tier. */
const PINE = { dark: 0x1a3122, mid: 0x234430, light: 0x2f5a3c, top: 0x3f6e4a, snow: 0xe6eef4, snowShade: 0xb8c8d6 };
function pineSource(cx: number, cy: number) {
  const t = treeCanopy(cx, cy), ox = t.x * ART, oy = t.y * ART, R = Math.max(3, t.r * ART * 1.05);
  const points = 7 + (hash(cx, cy, 27) % 3), phase = hash01(cx, cy, 26) * 6.28;
  const { own, put } = gather();
  for (let y = Math.floor(oy - R - 1); y <= oy + R + 1; y++)
    for (let x = Math.floor(ox - R - 1); x <= ox + R + 1; x++) {
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (d > R * (0.8 + 0.2 * Math.abs(Math.cos((a * points + phase) / 2)))) continue;
      const k = d / R, tier = (k * 3) % 1, light = litBy(dx / (d || 1), dy / (d || 1)) * k + (1 - k) * 0.5;
      const v = light + ((x + y) & 1) * 0.1 - tier * 0.35;
      const snow = v > 0.3 && hash01(x, y, 25) < 0.75 ? (v > 0.42 ? PINE.snow : PINE.snowShade) : 0;
      put(x, y, snow || (v > 0.25 ? PINE.top : v > -0.05 ? PINE.light : v > -0.4 ? PINE.mid : PINE.dark));
    }
  return cropped(own, "park-pine");
}

/** A giant toadstool from above: a round cap, its rim darker, lit toward
 * the upper left, with pale spots. */
function toadstoolSource(cx: number, cy: number, look: ParkClimate, tree: Extract<TreeLook, { kind: "toadstool" }>) {
  const t = treeCanopy(cx, cy), ox = t.x * ART, oy = t.y * ART, R = Math.max(3, t.r * ART);
  const { own, put } = gather();
  const spots = Array.from({ length: 3 + (hash(cx, cy, 27) % 4) }, (_, k) => {
    const a = hash01(cx, cy, 28, k) * 6.28, d = hash01(cx, cy, 29, k) * R * 0.7;
    return { x: ox + Math.cos(a) * d, y: oy + Math.sin(a) * d, r: 0.55 + hash01(cx, cy, 30, k) * 0.5 };
  });
  for (let y = Math.floor(oy - R - 1); y <= oy + R + 1; y++)
    for (let x = Math.floor(ox - R - 1); x <= ox + R + 1; x++) {
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy, d = Math.hypot(dx, dy);
      if (d > R) continue;
      const spot = spots.some((s) => Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) < s.r);
      const v = litBy(dx, dy) / R + ((x + y) & 1) * 0.08;
      put(x, y, spot && d < R - 1 ? tree.spot : d > R - 1.2 ? tree.cap[0] : v > 0.25 ? tree.cap[2] : tree.cap[1]);
    }
  return cropped(own, `park-${look}-toadstool`);
}

/** A dead thorn tree from above: bare branches wandering out from the
 * trunk and forking, lit along their upper sides, their tips red. */
function thornSource(cx: number, cy: number, tree: Extract<TreeLook, { kind: "thorn" }>) {
  const t = treeCanopy(cx, cy), ox = t.x * ART, oy = t.y * ART, R = Math.max(4, t.r * ART * 1.15);
  const n = 5 + (hash(cx, cy, 27) % 3), phase = hash01(cx, cy, 26) * 6.28;
  const { own, put } = gather();
  const branch = (x: number, y: number, a: number, len: number, seed: number, depth: number) => {
    for (let s = 0; s <= len; s += 0.5) {
      const bend = Math.sin(s * 0.6 + seed) * 0.25, ux = Math.cos(a + bend), uy = Math.sin(a + bend);
      x += ux * 0.5;
      y += uy * 0.5;
      put(x, y, s > len - 1 ? tree.tip : litBy(-uy, ux) > 0 ? tree.bark[1] : tree.bark[0]);
      if (depth < 1 && Math.abs(s - len * 0.5) < 0.25) branch(x, y, a + (hash01(cx, cy, 31, seed) < 0.5 ? -0.8 : 0.8), len * 0.45, seed + 1.7, depth + 1);
    }
  };
  for (let k = 0; k < n; k++) branch(ox, oy, phase + (k / n) * 6.28 + (hash01(cx, cy, 28, k) - 0.5) * 0.6, R * (0.6 + hash01(cx, cy, 29, k) * 0.4), k * 2.3, 0);
  for (let y = -1; y <= 0; y++) for (let x = -1; x <= 0; x++) put(ox + x, oy + y, tree.bark[0]);
  return cropped(own, "park-thorn");
}
function paintTrees(map: CityMap, px: Uint32Array, open: Uint8Array): TreeSprite[] {
  const out: TreeSprite[]=[];
  for(let cy=0;cy<CELLS_H;cy++)for(let cx=0;cx<CELLS_W;cx++){
    if(!hasTree(map,cx,cy))continue;
    const p=parkTreeSource(cx,cy), art=sceneryOutlinesOn()?outlinePixels(p.data,p.w,p.h):padPixels(p.data,p.w,p.h),t=treeCanopy(cx,cy);
    for(let y=0;y<art.h;y++)for(let x=0;x<art.w;x++){
      const X=p.x+x-1,Y=p.y+y-1,v=art.data[y*art.w+x];
      if(v&&X>=0&&Y>=0&&X<W&&Y<H){px[Y*W+X]=v;open[Y*W+X]=0;}
    }
    out.push({x:p.x,y:p.y,w:p.w,h:p.h,canvas:typeof document === "undefined" ? null : spriteCanvas(p.data,p.w,p.h),cx:t.x,cy:t.y,r:t.r});
  }
  return out;
}
export function parkTreePieces(): ArtPiece[] {
  const out: ArtPiece[]=[],seen=new Set<string>();
  for(const look of PARK_LOOKS)
  for(let cy=1;cy<CELLS_H-1;cy++)for(let cx=1;cx<CELLS_W-1;cx++){
    const p=parkTreeSource(cx,cy,look);if(seen.has(p.name))continue;seen.add(p.name);
    out.push({name:p.name,w:p.w,h:p.h,about:look==="meadow"?`Park canopy ${p.w} × ${p.h}`:`${look[0].toUpperCase()}${look.slice(1)} park tree (${LOOKS[look].tree.kind}) ${p.w} × ${p.h}`,pixels:()=>parkTreeSource(cx,cy,look).data});
  }
  return out;
}

/** A date palm seen from straight above, for an oasis park: six or seven
 * feathery fronds fanning out from a crown of brown stalks and dates, each
 * frond's leaflets jagged along its edges, a pale midrib down its middle,
 * lit from the upper left, a few with dry yellowed tips. Twice a canopy's
 * reach, so the palms spread wide over the sand. */
const PALM = { dark: 0x24401b, mid: 0x356024, light: 0x4f8232, top: 0x6f9f43, rib: 0x8fb45a, dry: 0xa8944e, crown: 0x5e3f22, date: 0xb3602a };
function palmSource(cx: number, cy: number) {
  const t = treeCanopy(cx, cy), ox = t.x * ART, oy = t.y * ART, R = Math.max(5, t.r * ART * 1.9);
  const n = 5 + (hash(cx, cy, 27) % 2), phase = hash01(cx, cy, 26) * 6.28;
  const own = new Map<number, [number, number, number]>();
  const put = (x: number, y: number, c: number, over = true) => {
    if (over || !own.has(y * 4096 + x)) own.set(y * 4096 + x, [x, y, c]);
  };
  for (let k = 0; k < n; k++) {
    const a = phase + (k / n) * Math.PI * 2 + (hash01(cx, cy, 28, k) - 0.5) * 0.5;
    const len = R * (0.8 + hash01(cx, cy, 29, k) * 0.35), dry = hash01(cx, cy, 30, k) < 0.2;
    const ux = Math.cos(a), uy = Math.sin(a), lit = -ux * 0.6 - uy * 0.8;
    const curl = (hash01(cx, cy, 33, k) < 0.5 ? -1 : 1) * 0.7;
    let step = 0;
    for (let s = 0.9; s <= len; s += 0.5, step++) {
      const at = s / len, bend = at * at * curl;
      const fx = ox + ux * s - uy * bend, fy = oy + uy * s + ux * bend;
      const tip = dry && at > 0.65;
      // The midrib, then a leaflet either side, longer midway along.
      put(Math.floor(fx), Math.floor(fy), tip ? PALM.dry : lit > 0.2 ? PALM.rib : PALM.light);
      const reach = at < 0.25 || at > 0.9 ? 0 : 1;
      for (const side of [-1, 1]) {
        // Leaflets either side in turn, so the frond reads feathered.
        if (!reach || (step + (side > 0 ? 1 : 0)) % 2) continue;
        // Leaflets sweep back toward the crown a little.
        const lx = fx - uy * side * reach - ux * 0.4, ly = fy + ux * side * reach - uy * 0.4;
        const face = lit + side * (uy * 0.6 - ux * 0.8) * 0.6;
        const c = tip ? PALM.dry : face > 0.4 ? PALM.top : face > 0 ? PALM.light : face > -0.4 ? PALM.mid : PALM.dark;
        put(Math.floor(lx), Math.floor(ly), c, false);
      }
    }
  }
  // The crown: stalks and a few clusters of dates where the fronds meet.
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++) {
      if (Math.abs(x) + Math.abs(y) > 1) continue;
      put(Math.floor(ox) + x, Math.floor(oy) + y, x === 0 && y === 0 ? PALM.crown : hash01(cx, cy, 31, x * 3 + y) < 0.5 ? PALM.date : PALM.crown);
    }
  const pts = [...own.values()];
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const w = Math.max(...pts.map((p) => p[0])) - x0 + 1, h = Math.max(...pts.map((p) => p[1])) - y0 + 1;
  const data = new Uint32Array(w * h);
  for (const [x, y, c] of pts) data[(y - y0) * w + x - x0] = rgba(c);
  const name = ART_NAMES.scenery(`park-palm-${w}x${h}`);
  return { x: x0, y: y0, w, h, name, data: sourcePixels(name, w, h, () => data) };
}

/** Visits the art pixels of the tree on cell (cx, cy): "body" inside its
 * lumpy canopy, with how squarely it faces the light (-1..1), and "edge"
 * on the one-pixel outline round it. */
export function treePixels(cx: number, cy: number, visit: (x: number, y: number, part: "body" | "edge", light: number) => void) {
  const t = treeCanopy(cx, cy);
  const ox = t.x * ART, oy = t.y * ART, R = Math.max(2, t.r * ART);
  const phase = hash01(cx, cy, 26) * 6.28, lumps = 3 + (hash(cx, cy, 27) % 3);
  // A canopy of leaf clumps: its radius rises and falls round the rim.
  const rim = (a: number) => R * (1 + 0.13 * Math.sin(a * lumps + phase));
  const x0 = Math.max(0, Math.floor(ox - R * 1.2 - 1)), x1 = Math.min(W - 1, Math.ceil(ox + R * 1.2 + 1));
  const y0 = Math.max(0, Math.floor(oy - R * 1.2 - 1)), y1 = Math.min(H - 1, Math.ceil(oy + R * 1.2 + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy, d = Math.sqrt(dx * dx + dy * dy), r = rim(Math.atan2(dy, dx));
      if (d <= r) visit(x, y, "body", (-dx * 0.6 - dy * 0.8) / R);
      else if (d <= r + 1) visit(x, y, "edge", 0);
    }
}
