/** The Mine's tile on the board: a fenced grass yard, always the same six
 * cells square, and in it the Mine's five buildings (the shaft house, the
 * barracks, the warehouse, the forge and the smithy), each at the level the
 * player has raised it to in the Mine (`MineSim.buildingLevels`), growing
 * from a windlass, tents, a lean-to, an open hearth and an anvil under an
 * awning to stone halls.
 *
 * Each building is its own block model (`angle-blocks.ts`) on the whole
 * lot, built once for each view: seen from above for the top-down board
 * (its roof slopes lit from the upper left) and at Angle view's slant, so
 * the two always agree. Each is its own sprite, ringed by its own outline,
 * casting its own shadow (`mineRelief`) and, in Angle view, rising by its
 * own height. The yard's grass and paths lie flat under them, the fence
 * round it is drawn like the yards' (`fences.ts`).
 *
 * The board passes the levels as the Mine's look (`mineLook`, "m" and one
 * digit a building); with no look (the palette's icon, the art export) the
 * yard shows every building at `SHOWCASE`. An artist's sprite (`minePart`,
 * `mineGround` in `art-overrides.ts`) stands in for a drawn one. No canvas. */
import { ART } from "./art-scale.ts";
import { Model, type Ramp, type Render, render, shade } from "./angle-blocks.ts";
import {
  R, barrel, brick, crate, deckRamp, flatRoof, cylinder, decors, door, dome, gableRoof, glow, onRow, plain, planks, rack, roofing, shedRoof, stone, table, tent, timbered, walls, window, type Decor, type Slope,
} from "./angle-parts.ts";
import { hash } from "./grid.ts";
import { flatKey, flatTops } from "./flat-roofs.ts";
import { ART_NAMES, artOverride } from "./art-overrides.ts";

/** The Mine's buildings, in the order a look spells their levels. */
export const MINE_PARTS = ["shaft", "barracks", "warehouse", "forge", "smithy"] as const;
export type MinePart = (typeof MINE_PARTS)[number];
export type MineLevels = Record<MinePart, number>;
/** Levels each building has (the Mine's `MAX_LEVEL`). */
export const MINE_TOP_LEVEL = 5;
/** The level every building shows at with no look (icons, the export). */
export const SHOWCASE = 3;
/** The yard's side in cells (the Mine's lot), and in art pixels. */
export const MINE_CELLS = 6;
const S = MINE_CELLS * ART;

const level = (v: unknown) => Math.max(1, Math.min(MINE_TOP_LEVEL, Math.floor(Number(v)) || 1));

/** The look that shows `levels` on the board (missing levels are 1). */
export const mineLook = (levels?: Partial<Record<string, number>> | null) => "m" + MINE_PARTS.map((p) => level(levels?.[p])).join("");
/** Whether `look` is a Mine look (`mineLook`). */
export const isMineLook = (look: string | undefined): look is string => !!look && /^m[1-5]{5}$/.test(look);
/** The levels `look` shows: its own, or `SHOWCASE` for every building. */
export function mineLevels(look?: string): MineLevels {
  const out = {} as MineLevels;
  MINE_PARTS.forEach((p, i) => (out[p] = isMineLook(look) ? Number(look[i + 1]) : SHOWCASE));
  return out;
}

// ---------- The yard ----------

/** The yard's paths, in art pixels of the lot: a lane along the fronts of
 * the north row, one along the fronts of the south row, and the way in from
 * the gate up the middle to the shaft. */
export const MINE_PATHS = {
  north: { y0: 25, y1: 28 },
  south: { y0: 42, y1: 44 },
  middle: { x0: 21, x1: 26 },
  /** Lanes run between these columns. */
  x0: 3, x1: 44,
} as const;
/** The fence's line, art pixels in from the lot's edge, and the gate's
 * opening in the south fence (art pixel columns). */
export const MINE_FENCE = { inset: 1.5, gate: { x0: 21, x1: 27 } } as const;

const onPath = (x: number, y: number) => {
  const P = MINE_PATHS;
  if (x < P.x0 || x > P.x1) return y >= P.south.y0 && x >= P.middle.x0 && x <= P.middle.x1;
  return (y >= P.north.y0 && y <= P.north.y1) || (y >= P.south.y0 && y <= P.south.y1) || (y >= P.north.y0 && x >= P.middle.x0 && x <= P.middle.x1);
};

/** The cart track, three art pixels wide (a rail either side of the
 * sleepers): from the shaft's mouth south down the middle path, then west
 * along the south lane to the forge. Its corners, in art pixels of the lot,
 * the cart riding the middle of it. */
export const MINE_TRACK = { x0: 22, y0: 13, y1: 43, west: 5 } as const;
/** The cart's way along the track (its middle): from the shaft to the forge. */
export const MINE_CART_PATH: readonly { x: number; y: number }[] = [
  { x: MINE_TRACK.x0 + 1.5, y: MINE_TRACK.y0 + 1.5 },
  { x: MINE_TRACK.x0 + 1.5, y: MINE_TRACK.y1 + 1.5 },
  { x: MINE_TRACK.west + 1.5, y: MINE_TRACK.y1 + 1.5 },
];
const RAIL = 0x5a5a62, RAIL_LIT = 0x8a8a94, SLEEPER = 0x4a3220;
/** The track's colour at (x, y), or -1 off it. */
function trackAt(x: number, y: number): number {
  const T = MINE_TRACK, down = x >= T.x0 && x <= T.x0 + 2 && y >= T.y0 && y <= T.y1 + 2, along = y >= T.y1 && y <= T.y1 + 2 && x >= T.west && x <= T.x0 + 2;
  if (!down && !along) return -1;
  // Where the two runs meet, the rails curve round the outside.
  if (down && along) return x === T.x0 + 2 || y === T.y1 + 2 ? RAIL : (x + y) % 2 ? SLEEPER : -1;
  const edge = down ? x === T.x0 || x === T.x0 + 2 : y === T.y1 || y === T.y1 + 2;
  if (edge) return (down ? y : x) % 4 === 0 ? RAIL_LIT : RAIL;
  return (down ? y : x) % 2 === 0 ? SLEEPER : -1;
}

const GRASS = [0x2e4a26, 0x3a5a2e, 0x46693a, 0x557a44] as const;
const DIRT = [0x5a4632, 0x6e5840, 0x82694c, 0x96805e] as const;
const FLOWERS = [0xe8d24a, 0xd8d0c0, 0xb86ac8] as const;

/** The yard's ground, `S × S` RGBA pixels: mown grass with tufts and a
 * few flowers, and the trodden dirt paths, their edges ragged. */
export function mineGroundPixels(): Uint32Array {
  const own = artOverride(ART_NAMES.mineGround, S, S);
  if (own) return own.slice();
  const out = new Uint32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const h = hash(x, y, 0x31e);
      // The paths' edges fray into the grass.
      const path = onPath(x, y) || ((h % 5 === 0) && (onPath(x - 1, y) || onPath(x + 1, y) || onPath(x, y - 1) || onPath(x, y + 1)));
      let c: number;
      if (path) c = h % 7 === 0 ? DIRT[0] : h % 3 === 0 ? DIRT[2] : h % 11 === 1 ? DIRT[3] : DIRT[1];
      else {
        c = h % 9 === 0 ? GRASS[0] : h % 4 === 0 ? GRASS[3] : h % 3 === 0 ? GRASS[1] : GRASS[2];
        if (h % 97 === 3) c = FLOWERS[hash(x, y, 0x31f) % FLOWERS.length];
      }
      const t = trackAt(x, y);
      out[y * S + x] = rgba(t >= 0 ? t : c);
    }
  return out;
}

/** Whether the yard still has its fence: only until every building has
 * reached level 2, or any one level 3. */
export const mineFenced = (levels: MineLevels) => MINE_PARTS.some((p) => levels[p] < 2) && MINE_PARTS.every((p) => levels[p] < 3);

/** The fence round the yard, in cells from the lot's corner: its sections
 * (the south one broken by the gate) and its posts, at the corners and
 * either side of the gate. */
export function mineFence() {
  const a = MINE_FENCE.inset / ART, b = MINE_CELLS - a, g0 = MINE_FENCE.gate.x0 / ART, g1 = MINE_FENCE.gate.x1 / ART;
  const sections = [
    { x1: a, y1: a, x2: b, y2: a },
    { x1: a, y1: a, x2: a, y2: b },
    { x1: b, y1: a, x2: b, y2: b },
    { x1: a, y1: b, x2: g0, y2: b },
    { x1: g1, y1: b, x2: b, y2: b },
  ];
  const posts = [{ x: a, y: a }, { x: b, y: a }, { x: a, y: b }, { x: b, y: b }, { x: g0, y: b }, { x: g1, y: b }];
  return { sections, posts };
}

// ---------- The buildings ----------

/** Which view a model is built for: seen from straight above, or Angle
 * view's slant. */
type View = "top" | "angle";

/** A building's box on the lot (inclusive art pixels) and where its door
 * opens onto the lane, in the middle of its south wall, past the roof's
 * overhang. */
export type PartBox = { x0: number; y0: number; x1: number; y1: number; door: { x: number; y: number } };

/** Where each building's south wall (or front) stands, and the columns it
 * may fill when grown; it grows north (and out sideways) from there. */
const SLOT: Record<MinePart, { x0: number; x1: number; south: number }> = {
  barracks: { x0: 3, x1: 14, south: 23 },
  shaft: { x0: 16, x1: 31, south: 22 },
  warehouse: { x0: 33, x1: 44, south: 23 },
  forge: { x0: 3, x1: 19, south: 40 },
  smithy: { x0: 28, x1: 44, south: 40 },
};

/** Each building's box at each level, `[x0, y0, x1]` (its south row is
 * its slot's): small and in the open at the first, filling the slot at
 * the fifth. */
const BOXES: Record<MinePart, readonly (readonly [number, number, number])[]> = {
  shaft: [[19, 6, 28], [18, 6, 29], [18, 6, 29], [17, 5, 30], [16, 4, 31]],
  barracks: [[4, 15, 13], [4, 15, 12], [4, 12, 13], [3, 9, 14], [3, 5, 14]],
  warehouse: [[35, 17, 42], [35, 16, 43], [34, 13, 44], [33, 10, 44], [33, 6, 44]],
  forge: [[5, 34, 14], [5, 34, 12], [4, 33, 14], [3, 32, 16], [3, 31, 19]],
  smithy: [[31, 35, 39], [31, 34, 38], [30, 33, 40], [29, 32, 42], [28, 31, 44]],
};

/** Building `part`'s box at `lv` (1 to 5) on the lot. */
export function minePartBox(part: MinePart, lv: number): PartBox {
  const [x0, y0, x1] = BOXES[part][level(lv) - 1], y1 = SLOT[part].south;
  return { x0, y0, x1, y1, door: { x: Math.floor((x0 + x1 + 1) / 2), y: y1 + 2 } };
}

/** The most any building rises above the lot. */
const Z_MAX = 40;

/** Roofing for `view`: seen from above, the north slope takes the light
 * (and the courses) and the south slope the shade, the light being in the
 * upper left; at a slant, as Angle view's rules have it. */
const roofOf = (m: Model, r: Ramp, kind: Parameters<typeof roofing>[1], view: View, decor?: Decor) => (f: (x: number, y: number, z: number) => Slope) =>
  m.surface(roofing(r, kind, view === "top" ? (x, y, z) => flip(f(x, y, z)) : f, decor));
const flip = (s: Slope): Slope => (s === "N" ? "S" : s === "S" ? "N" : s);

const shadeRamp = (r: Ramp, f: number): Ramp => [shade(r[0], f), shade(r[1], f), shade(r[2], f), shade(r[3], f)];
const EMBER: Ramp = [0x8a2a10, 0xc8542a, 0xf0a040, 0xfff0b0];
const CANVAS: Ramp = R.canvas;

type HallOpts = {
  wall: "planks" | "timbered" | "stone" | "brick";
  hgt: number;
  roof: Ramp;
  roofKind: Parameters<typeof roofing>[1];
  /** Chimneys: their columns and rows (2 × 2 each) and how far over the ridge. */
  chimneys?: { x: number; y: number; over: number; brick?: boolean }[];
  /** The door's look (a forge's glowing mouth). */
  door?: Decor;
  windows?: boolean;
  plinth?: boolean;
};

/** A hall in box `b`: walls `hgt` high of its material, a door in the
 * middle of the south wall with windows either side, a gable roof (the
 * ridge along its longer side) and any chimneys. Returns the ridge's height. */
function hall(m: Model, b: PartBox, o: HallOpts, view: View, seed: number) {
  const { x0, y0, x1, y1 } = b, cx = (x0 + x1 + 1) / 2, hgt = o.hgt;
  const wins: Decor[] = [];
  if (o.windows !== false) for (let x = x0 + 2; x + 1 <= x1 - 2; x += 5) if (Math.abs(x + 1 - cx) > 3) wins.push(window(x, Math.min(4, hgt - 3)));
  const decor = onRow(y1, decors(o.door ?? door(cx, o.plinth ? 1 : 0, 3, Math.min(5, hgt - 1)), ...wins));
  const wr = o.wall === "brick" ? R.brick : o.wall === "planks" ? R.plank : o.wall === "timbered" ? R.plaster : R.stone;
  const wall = o.wall === "brick" ? brick(wr, decor) : o.wall === "planks" ? planks(wr, decor) : o.wall === "timbered" ? timbered(wr, R.timber, x0, x1, 0, hgt - 1, decor) : stone(wr, decor, seed);
  const ws = m.surface(wall);
  walls(m, x0, y0, x1, y1, hgt - 1, ws);
  if (o.plinth) m.box(x0, y0, 0, x1, y1, 0, m.surface(stone(shadeRamp(R.stone, 0.85), () => -1, seed + 1)));
  // Flat top buildings: a flat roof inside a low stone parapet, no chimneys.
  if (flatTops()) return flatRoof(m, x0, y0, x1, y1, hgt - 1, deckRamp(o.roof), m.surface(stone(R.stone, () => -1, seed + 7)));
  const top = gableRoof(m, x0, y0, x1, y1, hgt, roofOf(m, o.roof, o.roofKind, view), ws);
  for (const k of o.chimneys ?? []) {
    const s = m.surface(k.brick === false ? stone(R.stone, () => -1, seed + 2) : brick(R.brick));
    m.box(k.x, k.y, hgt, k.x + 1, k.y + 1, top + k.over, s);
    // A glowing flue for a forge's chimney.
    if (k.over >= 4) m.set(k.x, k.y, top + k.over, m.surface(glow(EMBER)));
  }
  return top;
}

/** A forge's door: its fire glowing through the opening. */
const forgeDoor = (cx: number, h: number): Decor => {
  const x0 = Math.round(cx - 1.5);
  return (x, _y, z, face) => {
    if (face !== "south" || x < x0 || x > x0 + 2 || z > h - 1) return -1;
    if (z === h - 1) return x === x0 + 1 ? 0x2a1c12 : -1;
    return z === 0 ? EMBER[3] : (x + z) % 2 ? EMBER[2] : EMBER[1];
  };
};

/** A timber headframe over the shaft at (cx, from y0 to y1), its legs
 * leaning in as they climb to `hgt`, braced, with its sheave wheel of radius
 * `wheel` on the south face at the head; `twin` hangs a second wheel behind. */
function headframe(m: Model, cx: number, y0: number, y1: number, hgt: number, wheel: number, spread: number, twin = false) {
  const t = m.surface(planks(R.timber)), p = m.surface(planks(R.plank)), iron = m.surface(plain(R.iron));
  for (let z = 0; z <= hgt; z++) {
    const lean = Math.floor((z * (spread - 1)) / Math.max(1, hgt));
    for (const x of [Math.floor(cx) - spread + lean, Math.floor(cx) + spread - 1 - lean]) {
      m.set(x, y0, z, t);
      m.set(x, y1, z, t);
    }
    // Braces across, every so often.
    if (z % 6 === 4 && z < hgt - 2)
      for (let x = Math.floor(cx) - spread + lean; x <= Math.floor(cx) + spread - 1 - lean; x++) {
        m.set(x, y1, z, p);
        m.set(x, y0, z, p);
      }
  }
  // The head: a beam across the top, front to back.
  const lean = Math.floor((hgt * (spread - 1)) / Math.max(1, hgt)), hx0 = Math.floor(cx) - spread + lean, hx1 = Math.floor(cx) + spread - 1 - lean;
  m.box(hx0, y0, hgt, hx1, y1, hgt, p);
  const ring = (y: number) => {
    for (let a = 0; a < 64; a++) {
      const ang = (a / 64) * Math.PI * 2;
      m.set(Math.round(cx - 0.5 + Math.cos(ang) * wheel), y, Math.round(hgt + 1 + Math.sin(ang) * wheel), iron);
    }
    m.box(Math.floor(cx) - 1, y, hgt + 1, Math.floor(cx), y, hgt + 1, iron);
    for (let k = 1; k < wheel; k++) m.set(Math.floor(cx), y, hgt + 1 + k, iron);
  };
  ring(y1 + 1);
  if (twin) ring(y0 - 1);
}

/** The shaft's mouth: a dark hole with a plank collar round it, at
 * (x0, y0)–(x1, y1). */
function shaftMouth(m: Model, x0: number, y0: number, x1: number, y1: number) {
  const hole = m.surface(plain([0x0a0806, 0x0e0b08, 0x14100c, 0x1a140f]), true), collar = m.surface(planks(R.plank));
  m.box(x0, y0, 0, x1, y1, 0, collar);
  m.box(x0 + 1, y0 + 1, 0, x1 - 1, y1 - 1, 0, hole);
}

/** Building `part` at level `lv` as a block model on the whole lot, for
 * `view`. */
function partModel(part: MinePart, lv: number, view: View): Model {
  const m = new Model(S, S, Z_MAX), b = minePartBox(part, lv), seed = hash(MINE_PARTS.indexOf(part), lv, 0x3e1);
  const { x0, y0, x1, y1 } = b, cx = (x0 + x1 + 1) / 2;
  const wood = m.surface(planks(R.plank)), timber = m.surface(planks(R.timber)), iron = m.surface(plain(R.iron));
  if (part === "shaft") {
    // The shaft stays where it was sunk; what stands over it grows.
    const sx = 24, sy0 = 7, sy1 = 12;
    shaftMouth(m, sx - 3, sy0, sx + 2, sy1);
    if (lv === 1) {
      // A windlass: two posts and a drum across the mouth, a heap of spoil.
      m.box(sx - 4, 9, 0, sx - 4, 10, 4, timber);
      m.box(sx + 3, 9, 0, sx + 3, 10, 4, timber);
      m.box(sx - 4, 9, 4, sx + 3, 10, 4, wood);
      m.box(sx - 1, 10, 1, sx - 1, 10, 3, m.surface(plain(R.canvas)));
      dome(m, 20.5, 20, 2.6, 0, m.surface(plain(R.dirt)), 0.6);
      barrel(m, 26, 18, wood, iron);
      return m;
    }
    const hgt = [0, 0, 12, 17, 21, 25][lv], spread = lv >= 4 ? 5 : 4;
    headframe(m, sx, sy0 - 1, sy1 + 1, hgt, lv >= 4 ? 4 : 3, spread, lv === 5);
    // The winding house in front of it, its engine turning the wheel.
    const house: PartBox = { x0, y0: Math.max(sy1 + 3, y1 - (lv >= 4 ? 5 : 4)), x1, y1, door: b.door };
    if (lv === 2) {
      // A winch under a lean-to.
      for (const px of [house.x0 + 1, house.x1 - 1]) m.box(px, house.y1, 0, px, house.y1, 4, timber);
      shedRoof(m, house.x0 + 1, house.y0, house.x1 - 1, house.y1, 5, 6, m.surface(planks(R.shingle)));
      m.box(Math.floor(cx) - 1, house.y0 + 1, 0, Math.floor(cx) + 1, house.y0 + 2, 2, iron);
      return m;
    }
    hall(m, house, {
      wall: lv === 3 ? "planks" : "stone", hgt: lv === 3 ? 6 : 7, roof: lv === 3 ? R.shingle : lv === 4 ? R.tile : R.slate, roofKind: lv === 3 ? "shingle" : lv === 4 ? "tile" : "slate",
      chimneys: lv >= 4 ? [{ x: house.x1 - 3, y: house.y0 + 1, over: lv === 5 ? 9 : 4 }] : [], windows: lv >= 4, plinth: lv >= 4,
    }, view, seed);
    return m;
  }
  if (part === "barracks") {
    if (lv === 1) {
      // Tents round a campfire.
      const cloth = (f: (x: number, y: number, z: number) => Slope) => m.surface(roofing(CANVAS, "thatch", view === "top" ? (x, y, z) => flip(f(x, y, z)) : f));
      tent(m, x0, y0 + 1, x0 + 4, y1 - 1, cloth, m.surface(plain(shadeRamp(CANVAS, 0.8))));
      tent(m, x1 - 4, y0, x1, y1 - 2, cloth, m.surface(plain(shadeRamp(CANVAS, 0.8))));
      m.box(Math.floor(cx), y1, 0, Math.floor(cx), y1, 0, m.surface(glow(EMBER)));
      return m;
    }
    hall(m, b, [
      { wall: "planks", hgt: 6, roof: R.thatch, roofKind: "thatch" },
      { wall: "planks", hgt: 7, roof: R.shingle, roofKind: "shingle" },
      { wall: "timbered", hgt: 8, roof: R.shingle, roofKind: "shingle", chimneys: [{ x: x0 + 2, y: y0 + 3, over: 2 }], plinth: true },
      { wall: "stone", hgt: 9, roof: R.slate, roofKind: "slate", chimneys: [{ x: x0 + 2, y: y0 + 3, over: 2, brick: false }, { x: x0 + 2, y: y1 - 6, over: 2, brick: false }], plinth: true },
    ][lv - 2] as HallOpts, view, seed);
    return m;
  }
  if (part === "warehouse") {
    if (lv === 1) {
      // Stores under a lean-to on four posts.
      for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.box(px, py, 0, px, py, 4, timber);
      shedRoof(m, x0, y0, x1, y1 - 1, 5, 6, m.surface(planks(R.shingle)));
      crate(m, x0 + 1, y0 + 1, wood, 3);
      crate(m, x0 + 4, y0 + 2, m.surface(planks(shadeRamp(R.plank, 1.15))), 2);
      barrel(m, x1 - 3, y0 + 2, wood, iron);
      return m;
    }
    hall(m, b, [
      { wall: "planks", hgt: 6, roof: R.shingle, roofKind: "shingle", windows: false },
      { wall: "planks", hgt: 7, roof: R.thatch, roofKind: "thatch", windows: false },
      { wall: "stone", hgt: 8, roof: R.tile, roofKind: "tile", plinth: true },
      { wall: "stone", hgt: 9, roof: R.slate, roofKind: "slate", plinth: true },
    ][lv - 2] as HallOpts, view, seed);
    if (lv >= 3) {
      // Stores stacked by the door.
      crate(m, x1 - 3, y1 - 2 - (lv >= 4 ? 0 : 0), wood, 2);
    }
    return m;
  }
  if (part === "forge") {
    if (lv === 1) {
      // An open hearth of stones round glowing coals, the anvil by it.
      const hearth = m.surface(stone(R.stone, () => -1, seed));
      cylinder(m, x0 + 3.5, y1 - 2.5, 2.6, 0, 1, hearth);
      cylinder(m, x0 + 3.5, y1 - 2.5, 1.5, 1, 1, m.surface(glow(EMBER)));
      m.box(x1 - 3, y1 - 2, 0, x1 - 2, y1 - 1, 1, wood);
      m.box(x1 - 4, y1 - 2, 2, x1 - 1, y1 - 2, 2, iron);
      table(m, x0 + 1, y0, 5, 2, wood, timber, 2);
      return m;
    }
    const o: HallOpts = [
      { wall: "stone", hgt: 6, roof: R.thatch, roofKind: "thatch", chimneys: [{ x: x1 - 2, y: y0 + 1, over: 4 }], windows: false },
      { wall: "stone", hgt: 7, roof: R.tile, roofKind: "tile", chimneys: [{ x: x1 - 3, y: y0 + 1, over: 5 }] },
      { wall: "brick", hgt: 8, roof: R.tile, roofKind: "tile", chimneys: [{ x: x1 - 3, y: y0 + 1, over: 6 }], plinth: true },
      { wall: "stone", hgt: 9, roof: R.slate, roofKind: "slate", chimneys: [{ x: x0 + 2, y: y0 + 1, over: 6 }, { x: x1 - 3, y: y0 + 1, over: 7 }], plinth: true },
    ][lv - 2] as HallOpts;
    hall(m, b, { ...o, door: forgeDoor(cx, Math.min(5, o.hgt - 1)) }, view, seed);
    return m;
  }
  // The smithy.
  if (lv === 1) {
    // An anvil on its stump and a bench under an awning on four posts.
    for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.box(px, py, 0, px, py, 4, timber);
    const awning = m.surface(plain(shadeRamp(CANVAS, 0.95)));
    m.box(x0, y0, 5, x1, y1, 5, awning);
    table(m, x0 + 1, y0 + 1, x1 - x0 - 1, 2, wood, timber, 2);
    m.box(Math.floor(cx), y1 - 1, 0, Math.floor(cx) + 1, y1 - 1, 1, wood);
    m.box(Math.floor(cx) - 1, y1 - 1, 2, Math.floor(cx) + 2, y1 - 1, 2, iron);
    return m;
  }
  hall(m, b, [
    { wall: "planks", hgt: 6, roof: R.shingle, roofKind: "shingle", windows: false },
    { wall: "timbered", hgt: 7, roof: R.shingle, roofKind: "shingle", chimneys: [{ x: x1 - 3, y: y0 + 1, over: 2 }] },
    { wall: "timbered", hgt: 8, roof: R.tile, roofKind: "tile", chimneys: [{ x: x1 - 3, y: y0 + 1, over: 3 }], plinth: true },
    { wall: "stone", hgt: 9, roof: R.slate, roofKind: "slate", chimneys: [{ x: x1 - 3, y: y0 + 1, over: 3, brick: false }], plinth: true },
  ][lv - 2] as HallOpts, view, seed);
  // Finished blades racked out front.
  if (lv === 5) rack(m, x0 + 1, y1 + 1, 3, wood, m.surface(plain(R.iron)));
  return m;
}

// ---------- Drawing them ----------

const rgba = (c: number) => ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;

/** A model seen from straight above: each pixel its highest block's top,
 * with a dark line where it stands well below a neighbour (a chimney's
 * foot, a wheel over its frame), and each pixel's height. */
function topRender(m: Model): { pixels: Uint32Array; heights: Float32Array } {
  const pixels = new Uint32Array(S * S), heights = new Float32Array(S * S), top = new Int16Array(S * S).fill(-1);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++)
      for (let z = m.zMax - 1; z >= 0; z--) {
        const s = m.at(x, y, z);
        if (!s) continue;
        const c = m.surfaces[s - 1](x, y, z, "top");
        if (c < 0) continue;
        top[y * S + x] = z;
        pixels[y * S + x] = rgba(c);
        heights[y * S + x] = z + 1;
        break;
      }
  const out = pixels.slice();
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (top[i] < 0) continue;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        if (top[ny * S + nx] - top[i] >= 3) { out[i] = darken(pixels[i]); break; }
      }
    }
  return { pixels: out, heights };
}

function darken(p: number) {
  const r = (p & 0xff) * 0.45, g = ((p >> 8) & 0xff) * 0.45, b = ((p >> 16) & 0xff) * 0.45;
  return ((p & 0xff000000) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
}

const tops = new Map<string, { pixels: Uint32Array; heights: Float32Array }>();
const slants = new Map<string, Render>();

/** Building `part` at `lv` seen from above: `S × S` RGBA pixels on the
 * whole lot, bare of its outline. */
export function minePartPixels(part: MinePart, lv: number): Uint32Array {
  // An artist's sprite stands in for the drawn one (`art-overrides.ts`).
  return artOverride(ART_NAMES.minePart(part, level(lv)), S, S) ?? topOf(part, lv).pixels;
}
function topOf(part: MinePart, lv: number) {
  const key = `${part}:${level(lv)}${flatKey()}`;
  let t = tops.get(key);
  if (!t) tops.set(key, (t = topRender(partModel(part, level(lv), "top"))));
  return t;
}

/** Building `part` at `lv` in Angle view: the lot's rows at the bottom,
 * its height (`depth` rows) above. */
export function minePartAngled(part: MinePart, lv: number): Render {
  const key = `${part}:${level(lv)}${flatKey()}`;
  let r = slants.get(key);
  if (!r) slants.set(key, (r = render(partModel(part, level(lv), "angle"))));
  return r;
}

/** How far the tallest building at any level rises above the lot in
 * Angle view (art pixels): what the Mine reaches north of its lot. */
export function mineDepth(): number {
  let most = 0;
  for (const p of MINE_PARTS) for (let lv = 1; lv <= MINE_TOP_LEVEL; lv++) most = Math.max(most, minePartAngled(p, lv).depth);
  return most;
}

/** How much of a block's height a shadow is cast from (the sun's scale,
 * `shadow-art.ts`: a hall stands 4.5). */
const SHADOW_SCALE = 0.45;
/** A fence's rail and post, as `shadow-art.ts`'s `HEIGHT.fence`. */
const FENCE_SHADOW = { rail: 1.5, post: 2.5 };

const reliefs = new Map<string, Float32Array>();
/** The yard at `levels`, each art pixel as high as what stands there casts
 * its shadow from (`S × S`, row by row): each building on its own, the
 * fence, the grass and paths at 0. `skip` leaves out buildings an artist's
 * sprite replaces (their own shapes stand in, at `flat`). */
export function mineRelief(levels: MineLevels): Float32Array {
  const key = MINE_PARTS.map((p) => levels[p]).join("") + flatKey();
  let r = reliefs.get(key);
  if (r) return r;
  r = new Float32Array(S * S);
  const raise = (x: number, y: number, v: number) => {
    if (x >= 0 && y >= 0 && x < S && y < S && v > r![y * S + x]) r![y * S + x] = v;
  };
  for (const p of MINE_PARTS) {
    const h = topOf(p, levels[p]).heights;
    for (let i = 0; i < h.length; i++) if (h[i]) raise(i % S, Math.floor(i / S), h[i] * SHADOW_SCALE);
  }
  const { sections, posts } = mineFenced(levels) ? mineFence() : { sections: [], posts: [] };
  for (const f of sections) {
    const n = Math.round(Math.max(Math.abs(f.x2 - f.x1), Math.abs(f.y2 - f.y1)) * ART);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      raise(Math.floor((f.x1 + (f.x2 - f.x1) * t) * ART - 0.5), Math.floor((f.y1 + (f.y2 - f.y1) * t) * ART - 0.5), FENCE_SHADOW.rail);
    }
  }
  for (const q of posts) for (let j = -1; j <= 0; j++) for (let i = -1; i <= 0; i++) raise(Math.floor(q.x * ART) + i, Math.floor(q.y * ART) + j, FENCE_SHADOW.post);
  reliefs.set(key, r);
  return r;
}

/** The whole yard at `levels` in one picture, seen from above: the ground
 * and every building over it (the palette's icon, and what stands in for the
 * Mine where its parts aren't drawn one by one). */
export function mineYardPixels(levels: MineLevels): Uint32Array {
  const out = mineGroundPixels();
  for (const p of MINE_PARTS) {
    const px = minePartPixels(p, levels[p]);
    for (let i = 0; i < px.length; i++) if (px[i] >>> 24) out[i] = px[i];
  }
  return out;
}

/** The order the buildings are drawn in, back row first (Angle view's
 * nearer buildings cover farther ones). */
export const MINE_DRAW_ORDER: readonly MinePart[] = [...MINE_PARTS].sort((a, b) => SLOT[a].south - SLOT[b].south || SLOT[a].x0 - SLOT[b].x0);

const covers = new Map<string, Uint8Array>();
/** Angle view: which of the yard's ground pixels (`S × S`) a building
 * nearer the viewer covers with its raised art (or its outline), so what
 * walks there is out of sight. */
export function mineCover(levels: MineLevels): Uint8Array {
  const key = MINE_PARTS.map((p) => levels[p]).join("") + flatKey();
  let c = covers.get(key);
  if (c) return c;
  c = new Uint8Array(S * S);
  for (const p of MINE_PARTS) {
    const r = minePartAngled(p, levels[p]), y1 = minePartBox(p, levels[p]).y1;
    const solid = (x: number, row: number) => x >= 0 && x < r.w && row >= 0 && row < r.h && r.pixels[row * r.w + x] >>> 24 >= 128;
    for (let y = 0; y <= y1; y++)
      for (let x = 0; x < S; x++) {
        const row = y + r.depth;
        if (solid(x, row) || solid(x - 1, row) || solid(x + 1, row) || solid(x, row - 1) || solid(x, row + 1)) c[y * S + x] = 1;
      }
  }
  covers.set(key, c);
  return c;
}

const roofs = new Map<string, Uint8Array>();
/** Seen from above: which of the yard's pixels a building's roof covers
 * (`S × S`), so a cart running under it is out of sight. */
export function mineRoofs(levels: MineLevels): Uint8Array {
  const key = MINE_PARTS.map((p) => levels[p]).join("") + flatKey();
  let c = roofs.get(key);
  if (c) return c;
  c = new Uint8Array(S * S);
  for (const p of MINE_PARTS) {
    const px = minePartPixels(p, levels[p]);
    for (let i = 0; i < px.length; i++) if (px[i] >>> 24 >= 128) c[i] = 1;
  }
  roofs.set(key, c);
  return c;
}

/** Where the mine folk come and go: each building's door, a pixel out from
 * its south wall, and the gate. */
export function mineStops(levels: MineLevels): { x: number; y: number }[] {
  return [
    ...MINE_PARTS.map((p) => {
      const d = minePartBox(p, levels[p]).door;
      return { x: d.x + 0.5, y: d.y + 0.5 };
    }),
    { x: (MINE_FENCE.gate.x0 + MINE_FENCE.gate.x1) / 2, y: S - 1.5 },
  ];
}
