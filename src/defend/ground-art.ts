/** The streets as pixel art at `ART` pixels a cell, like the parks and
 * roofs: packed dirt in soft blotches of brown, darker along the kerbs and
 * worn lighter down the middle, flecked with grit and pebbles. Where a
 * street meets a park the grass grows out over it unevenly, a ragged edge
 * of turf, then a dithered band of worn grass, then the odd stray tuft;
 * and here and there the dirt bites back into the park's edge instead, so
 * the two blend instead of meeting at a ruled line. One wavering line
 * (`edge`) divides grass from dirt on both sides of the cells' boundary,
 * so the turf over a street and the bare patches in a park never meet
 * along the cell edge itself.
 *
 * Baked once per city (`groundArt`), transparent off the streets and the
 * bare patches, with `bare` marking the park pixels gone to dirt (the
 * live grass keeps off them) and `turf` the street pixels grassed over
 * (the live grass grows on them too). Presentation only. */
import { MEADOW, parkLookKey, patchOf, soilAt, type Soil } from "./park-look.ts";
import { CELL_COUNT, CELLS_H, CELLS_W, cellInBounds, cellIndex, hash, hash01 } from "./grid.ts";
import { editedFrom, grow } from "./map-change.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { ART } from "./park-art.ts";

const W = CELLS_W * ART, H = CELLS_H * ART;

/** The park grass's two patch greens, its dark and light tufts. */
export const GRASS = { patch: ["#3d5e30", "#446834"], dark: "#2f4b26", light: "#56803f" };
/** The park grass patch colour of cell (cx, cy): patches are 2 × 2 cells. */
export const grassPatch = (cx: number, cy: number) => GRASS.patch[hash01(Math.floor(cx / 2), Math.floor(cy / 2), 50) < 0.5 ? 0 : 1];

/** Dirt, darkest first: pebble, kerb shade, the two blotch browns, worn. */
const DIRT = [0x463a2e, 0x55483a, 0x62523f, 0x6a5944, 0x786650];

export type GroundArt = {
  /** The art's pixels, kept to patch the next city's from (`patch`). */
  px: Uint32Array;
  /** The street dirt, grass edges and bare patches, `W × H` art pixels. */
  canvas: HTMLCanvasElement | null;
  /** 1 on park art pixels worn to bare dirt. */
  bare: Uint8Array;
  /** 1 on street art pixels the park's grass grows over. */
  turf: Uint8Array;
};

/** Baked art by look (`park-look.ts`) and grassiness. */
const caches = new Map<string, WeakMap<CityMap, GroundArt>>();

/** `map`'s street art, baked on first use. `grassy` where the open ground
 * outside the walls is grass (the forest's), so the grass there, and under
 * an outpost's wooden fence, creeps out over the roads beside it as a
 * park's does. */
export function groundArt(map: CityMap, grassy = false): GroundArt {
  const key = `${grassy}:${parkLookKey()}`;
  let store = caches.get(key);
  if (!store) caches.set(key, (store = new WeakMap()));
  let art = store.get(map);
  if (art) return art;
  // A city regenerated after an edit: patched round the change.
  const edit = editedFrom(map), prior = edit && store.get(edit.from);
  store.set(map, (art = prior ? patch(prior, map, grassy, edit.changed) : bake(map, grassy)));
  return art;
}

/** Whether art pixel (x, y) is park worn to bare dirt. */
export const bareAt = (art: GroundArt, x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && art.bare[y * W + x] === 1;
/** Whether art pixel (x, y) is street grassed over by a park beside it. */
export const turfAt = (art: GroundArt, x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && art.turf[y * W + x] === 1;

/** Opaque little-endian RGBA for 0xRRGGBB. */
const rgba = (c: number) => ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;

/** Smooth value noise in [0, 1) at `scale` art pixels a lattice step. */
function noise(x: number, y: number, scale: number, salt: number) {
  const fx = x / scale, fy = y / scale, ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = hash01(ix, iy, salt), b = hash01(ix + 1, iy, salt), c = hash01(ix, iy + 1, salt), d = hash01(ix + 1, iy + 1, salt);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** What a bake reads a cell as: grass, street dirt, or neither (a kerb). */
type Ground = {
  grass: (i: number) => boolean;
  dirt: (i: number) => boolean;
  /** Dirt the forest's open ground meets (`roadside`). */
  road: (i: number) => boolean;
  /** Where grass gives way to dirt at art pixel (x, y), against grass cell `i`. */
  edge: (i: number, x: number, y: number) => number;
  /** The park's soil at art pixel (x, y) (`park-look.ts`). */
  soil: (x: number, y: number) => Soil;
};

/** Grass: the parks and their ponds, and with `grassy` the open ground and
 * the wooden fences standing on it. Street dirt: the streets, and the lots
 * of the player's structures, the houses and the wooden gates, so a sprite
 * smaller than its lot stands on the street around it rather than on a
 * square of its own. */
/** Whether cell `i` is a road's dirt as the forest's open ground meets it:
 * a street, a house or structure lot in a city, or a wooden gate (not a
 * structure standing out on the open ground, which has no lot). */
function roadside(map: CityMap, i: number) {
  const t = map.type[i];
  return t === CellType.ROAD || t === CellType.HOUSE || (t === CellType.STRUCT && !!map.city[i]) || (t === CellType.WALL && !!map.buildings[map.owner[i]]?.woodGate);
}

function ground(map: CityMap, grassy: boolean): Ground {
  const fence = (i: number) => map.type[i] === CellType.WALL && !!map.buildings[map.owner[i]]?.fence;
  return {
    grass: (i) => {
      const t = map.type[i];
      return t === CellType.PARK || t === CellType.WATER || (grassy && (t === CellType.OUT || fence(i)));
    },
    dirt: (i) => {
      const t = map.type[i];
      return t === CellType.ROAD || t === CellType.STRUCT || t === CellType.HOUSE || (t === CellType.WALL && !!map.buildings[map.owner[i]]?.woodGate);
    },
    road: (i) => roadside(map, i),
    edge: (i, x, y) => (grassy && map.type[i] === CellType.OUT ? wildEdge(x, y) : edge(x, y)),
    soil: (x, y) => (grassy ? MEADOW : soilAt(map, (x + 0.5) / ART, (y + 0.5) / ART)),
  };
}

/** The nearest cell (of the eight round (cx, cy)) passing `want`, from art
 * pixel centre (x, y): its distance in art pixels, and which cell. */
function nearest(cx: number, cy: number, x: number, y: number, want: (i: number) => boolean) {
  let best = Infinity, bx = 0, by = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if ((!dx && !dy) || !cellInBounds(nx, ny) || !want(cellIndex(nx, ny))) continue;
      const ex = Math.max(nx * ART - x, 0, x - (nx + 1) * ART), ey = Math.max(ny * ART - y, 0, y - (ny + 1) * ART);
      const d = Math.sqrt(ex * ex + ey * ey);
      if (d < best) (best = d), (bx = nx), (by = ny);
    }
  return { d: best, cx: bx, cy: by };
}

function bake(map: CityMap, grassy: boolean): GroundArt {
  const px = new Uint32Array(W * H), bare = new Uint8Array(W * H), turf = new Uint8Array(W * H);
  paintCells(map, grassy, px, bare, turf, null);
  let canvas: HTMLCanvasElement | null = null;
  if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext("2d")!;
    const img = c.createImageData(W, H);
    new Uint32Array(img.data.buffer).set(px);
    c.putImageData(img, 0, 0);
  }
  return { px, canvas, bare, turf };
}

/** `prior`'s art made over for `map`, which looks different only on the
 * `changed` cells: a cell's art reads its eight neighbours and the last
 * pass a pixel's four, so the cells within two of a change are painted
 * again, exactly as a whole bake paints them, and the rest copied. */
function patch(prior: GroundArt, map: CityMap, grassy: boolean, changed: Uint8Array): GroundArt {
  const px = prior.px.slice(), bare = prior.bare.slice(), turf = prior.turf.slice();
  const redo = grow(changed, 2);
  let x0 = CELLS_W, y0 = CELLS_H, x1 = -1, y1 = -1;
  for (let i = 0; i < CELL_COUNT; i++) {
    if (!redo[i]) continue;
    const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
    x0 = Math.min(x0, cx), y0 = Math.min(y0, cy), x1 = Math.max(x1, cx), y1 = Math.max(y1, cy);
    for (let j = 0; j < ART; j++) {
      const k = (cy * ART + j) * W + cx * ART;
      px.fill(0, k, k + ART), bare.fill(0, k, k + ART), turf.fill(0, k, k + ART);
    }
  }
  paintCells(map, grassy, px, bare, turf, redo);
  let canvas: HTMLCanvasElement | null = null;
  if (typeof document !== "undefined" && prior.canvas) {
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext("2d")!;
    c.drawImage(prior.canvas, 0, 0);
    if (x1 >= 0) {
      const w = (x1 - x0 + 1) * ART, h = (y1 - y0 + 1) * ART, img = c.createImageData(w, h), out = new Uint32Array(img.data.buffer);
      for (let y = 0; y < h; y++) out.set(px.subarray((y0 * ART + y) * W + x0 * ART, (y0 * ART + y) * W + x0 * ART + w), y * w);
      c.clearRect(x0 * ART, y0 * ART, w, h);
      c.putImageData(img, x0 * ART, y0 * ART);
    }
  }
  return { px, canvas, bare, turf };
}

/** Paints the streets and bare patches of every cell (or only those `only`
 * marks, cleared first), then gives turf back its grass. */
function paintCells(map: CityMap, grassy: boolean, px: Uint32Array, bare: Uint8Array, turf: Uint8Array, only: Uint8Array | null) {
  const g = ground(map, grassy);
  for (let cy = 0; cy < CELLS_H; cy++)
    for (let cx = 0; cx < CELLS_W; cx++) {
      const i = cellIndex(cx, cy), t = map.type[i];
      if (only && !only[i]) continue;
      // Outside the city a structure stands on the open floor, not a lot of dirt.
      if (t === CellType.STRUCT && !map.city[i]) continue;
      if (g.dirt(i)) paintStreet(g, px, turf, cx, cy);
      else if (t === CellType.PARK) paintBare(g, px, bare, cx, cy);
      // The forest's open ground beside a road: the dirt bites into it as
      // into a park (the forest floor leaves those pixels clear, `bare`),
      // and the rest is laid with turf under the floor's edge, so a pixel
      // of misregistration between the two shows grass, not the dark
      // flagstones beneath.
      else if (grassy && t === CellType.OUT && nextToRoad(g, cx, cy)) paintBare(g, px, bare, cx, cy, true);
    }
  // Where the edge turns steeply, a bare park pixel can still touch turf
  // across the cells' boundary: the park keeps its grass there.
  for (let k = 0; k < W * H; k++) {
    if (!bare[k]) continue;
    const x = k % W;
    if (only && !only[cellIndex(Math.floor(x / ART), Math.floor(k / W / ART))]) continue;
    if ((x > 0 && turf[k - 1]) || (x < W - 1 && turf[k + 1]) || (k >= W && turf[k - W]) || (k + W < W * H && turf[k + W]))
      (bare[k] = 0), (px[k] = 0);
  }
}

/** Where grass gives way to dirt near art pixel (x, y), in art pixels from
 * the boundary between park and street cells: out over the street where
 * positive (a slow swell along the edge with a quicker ragged one on top),
 * into the park where the dirt bites back. Smooth, so the line it draws
 * runs on unbroken across the cells' boundary. */
const edge = (x: number, y: number) =>
  0.4 + noise(x, y, 7, 401) * 3.2 + noise(x, y, 2.5, 402) * 1.4 - Math.max(0, noise(x, y, 5, 430) - 0.5) * 11 - noise(x, y, 2, 431) * 0.8;

/** As `edge`, where a road meets the forest's open ground: a wider
 * meander either way across the cells' boundary (the grass over the dirt
 * where positive, the dirt into the grass where negative), long swells
 * with a ragged fringe on top, so a country road never runs ruler straight. */
const wildEdge = (x: number, y: number) =>
  0.6 + (noise(x, y, 13, 440) - 0.5) * 7 + (noise(x, y, 5, 441) - 0.5) * 3.4 + (noise(x, y, 1.8, 442) - 0.5) * 1.6;

/** Worn grass is dithered over this many art pixels on the dirt side of
 * the edge. */
const WORN_BAND = 1.3;

/** One street cell's dirt, with the grass of any park beside it creeping in. */
function paintStreet(g: Ground, px: Uint32Array, turf: Uint8Array, cx: number, cy: number) {
  for (let j = 0; j < ART; j++)
    for (let i = 0; i < ART; i++) {
      const x = cx * ART + i, y = cy * ART + j, mx = x + 0.5, my = y + 0.5;
      const park = nearest(cx, cy, mx, my, g.grass);
      const e = park.d - g.edge(cellIndex(park.cx, park.cy), x, y);
      const k = y * W + x;
      const soil = g.soil(x, y);
      if (e < 0) {
        // Turf: the park's own patch green (or sand), flecked dark and light.
        const h = hash01(x, y, 410);
        px[k] = rgba(h < 0.12 ? soil.dark : h > 0.92 ? soil.light : patchOf(soil, park.cx, park.cy));
        turf[k] = 1;
        continue;
      }
      if (e < WORN_BAND && ((x + y) & 1) === 0) {
        px[k] = rgba(soil.worn[hash(x, y, 411) & 1]);
        continue;
      }
      // A stray tuft or two further out, thinning with distance.
      if (park.d < 9 && hash01(x, y, 412) < 0.05 * (1 - park.d / 9)) {
        px[k] = rgba(soil.light);
        if (j + 1 < ART) px[k + W] = rgba(soil.dark);
        continue;
      }
      if (px[k]) continue; // The foot of a tuft above.
      px[k] = rgba(dirt(g, cx, cy, mx, my, x, y));
    }
}

/** The dirt colour at art pixel (x, y) of street cell (cx, cy). */
function dirt(g: Ground, cx: number, cy: number, mx: number, my: number, x: number, y: number) {
  const h = hash01(x, y, 420);
  if (h < 0.025) return DIRT[0];
  // Blotches of two browns, their edges dithered.
  const blot = noise(x, y, 6, 421) + (((x + y) & 1) - 0.5) * 0.08;
  let shade = blot > 0.55 ? 3 : 2;
  // Darker against the kerbs (walls), worn lighter down the middle of the way.
  const kerb = nearest(cx, cy, mx, my, (i) => !g.dirt(i) && !g.grass(i)).d;
  if (kerb < 1.2 || (kerb < 2.2 && h < 0.5)) shade = 1;
  else if (kerb > 9 && noise(x, y, 4, 422) > 0.62) shade = 4;
  if (h > 0.94) shade = Math.min(4, shade + 1);
  else if (h < 0.1) shade = Math.max(1, shade - 1);
  return DIRT[shade];
}

/** Whether any of the eight cells round (cx, cy) is a road's dirt. */
function nextToRoad(g: Ground, cx: number, cy: number) {
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      if ((dx || dy) && cellInBounds(cx + dx, cy + dy) && g.road(cellIndex(cx + dx, cy + dy))) return true;
  return false;
}

/** How far turf is laid under the forest floor past a road's cells, in art
 * pixels (`paintBare`'s `under`). */
const UNDERLAY = 3;

/** Bare patches where the dirt of a street beside park cell (cx, cy) bites
 * into its edge: wherever `edge` falls inside the park. With `under` (the
 * forest's open ground), the unbitten pixels next to the road are laid with
 * turf too, neither bare nor turf in the masks: only the forest floor's
 * edge covers them. */
function paintBare(g: Ground, px: Uint32Array, bare: Uint8Array, cx: number, cy: number, under = false) {
  for (let j = 0; j < ART; j++)
    for (let i = 0; i < ART; i++) {
      const x = cx * ART + i, y = cy * ART + j;
      const road = nearest(cx, cy, x + 0.5, y + 0.5, under ? g.road : g.dirt).d;
      if (road > ART) continue;
      // How far past the edge, on its dirt side (negative: still grass).
      const e = -g.edge(cellIndex(cx, cy), x, y) - road;
      const soil = g.soil(x, y);
      if (e < 0) {
        if (under && road < UNDERLAY) {
          const h = hash01(x, y, 410);
          px[y * W + x] = rgba(h < 0.12 ? soil.dark : h > 0.92 ? soil.light : patchOf(soil, cx, cy));
        }
        continue;
      }
      const k = y * W + x;
      bare[k] = 1;
      px[k] = rgba(e < WORN_BAND && ((x + y) & 1) === 0 ? soil.worn[hash(x, y, 432) & 1] : DIRT[hash01(x, y, 433) < 0.15 ? 1 : 2]);
    }
}
