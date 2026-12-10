/** Every placed structure's Angle view art, built from blocks
 * (`angle-blocks.ts`, `angle-parts.ts`) to the rules in
 * `docs/design/angle-view-perspective.md`: each kind's recipe on its own
 * lot, `cw × ch` cells, in its path's look. `angledStructure` renders it
 * (cached) and `angledDepth` gives how far it rises above its lot. Pure. */
import { ART } from "./art-scale.ts";
import { Model, type Ramp, type Render, mix, render, shade } from "./angle-blocks.ts";
import {
  FENCE_POST, FENCE_RAIL, R, accent, deckRamp, flatRoofDeck, barrel, battlements, brick, cone, crate, cylinder, decors, dome, door, earth, flag, gableRoof, glow, glyph, ground, haystack, hipRoof,
  ROOF_PITCH, onRow, plain, planks, rack, ramp, roofing, rounded, roundBattlements, shedRoof, slit, stone, table, target, tent, timbered, walls, window, yardFence, type Decor, type Slope,
} from "./angle-parts.ts";
import { hash } from "./grid.ts";
import { structureCrest } from "./tower-art.ts";
import { LEGACY_CRESTS, badgeId } from "./badge-art.ts";
import { flatKey, flatKind } from "./flat-roofs.ts";

/** Heights, in art pixels (the perspective rules' scale table). */
export const H = { storey: 7, house: 7, hall: 9, tower: 18, keep: 10, keepTower: 22 } as const;

/** What a recipe draws on: the model, the lot's inner box (one pixel in),
 * its look and a per-lot seed. */
export type Lot = { m: Model; x0: number; y0: number; x1: number; y1: number; look: string; seed: number; cw: number; ch: number; crested?: boolean; flat?: boolean };
/** Where the hall being built wears its crest: a point on the screen, in
 * art pixels from the lot's top left before its depth is added, and on a
 * flat roof how wide the deck it is painted on is (`room`). */
let crestAt: { x: number; y: number; room?: number; deck?: number } | null = null;
/** A flat roof (`flatRoofDeck`) on walls `zw` high over the box, its crest
 * painted in the middle of what shows of its deck (`angledBase` finds it
 * in the render), the largest deck on the lot winning; returns the
 * parapet's top. */
function flatTop(lot: Lot, x0: number, y0: number, x1: number, y1: number, zw: number, roof: Ramp, parapet = R.stone) {
  const { m } = lot, { top, deck } = flatRoofDeck(m, x0, y0, x1, y1, zw, deckRamp(roof), m.surface(stone(parapet, () => -1, lot.seed + 7)));
  const room = Math.min(x1 - x0, y1 - y0) - 1;
  if (!crestAt?.room || room > crestAt.room) crestAt = { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2 - (zw + 2), room, deck };
  return top;
}

/** The middle of the pixels of `r` that surface `deck` drew (the part of
 * a flat roof's deck the parapet and anything standing on it leave
 * showing), in its pixels, and the shorter side of their box; null for none. */
function deckShown(r: Render, deck: number): { x: number; y: number; room: number } | null {
  if (!r.from) return null;
  let x0 = r.w, y0 = r.h, x1 = -1, y1 = -1;
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++)
      if (r.from[y * r.w + x] === deck) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, room: Math.min(x1 - x0, y1 - y0) + 1 };
}
type Recipe = (lot: Lot) => void;

const roofOf = (m: Model, r: Ramp, kind: Parameters<typeof roofing>[1], decor?: Decor) => (f: (x: number, y: number, z: number) => Slope) => m.surface(roofing(r, kind, f, decor));

// ---------- Archetypes ----------

type TowerOpts = {
  round?: boolean;
  body?: Ramp;
  base?: Ramp;
  height?: number;
  crown?: "battlements" | "cone" | "hip" | "platform" | "dome" | "open";
  roof?: Ramp;
  roofKind?: Parameters<typeof roofing>[1];
  inset?: number;
  emblem?: { rows: readonly string[]; pal: Record<string, number> };
  top?: (lot: Lot, z: number, cx: number, cy: number) => void;
  slits?: boolean;
};

/** A tower on the lot: a square or round shaft with a footing, slits and a
 * door, crowned by battlements, a cone, a hipped roof, an open platform or
 * a dome; `top` adds what stands on it. Returns the crown's height. */
function tower(lot: Lot, o: TowerOpts = {}) {
  const { m } = lot, i = o.inset ?? 1;
  const x0 = lot.x0 + i, y0 = lot.y0 + i, x1 = lot.x1 - i, y1 = lot.y1 - i;
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, r = (x1 - x0 + 1) / 2;
  const hgt = o.height ?? H.tower, body = o.body ?? R.stone;
  const decor = decors(onRow(y1, door(cx, 2, 3, 5)), ...(o.slits === false ? [] : [onRow(y1, slit(Math.floor(cx), 9)), onRow(y1, slit(Math.floor(cx), 14))]), o.emblem ? onRow(y1, glyph(o.emblem.rows, o.emblem.pal, Math.round(cx - o.emblem.rows[0].length / 2), hgt - o.emblem.rows.length - 1)) : () => -1);
  const roundDecor: typeof decor = (x, y, z, f) => (f === "south" && y >= Math.floor(cy) ? decor(x, y1, z, f) : -1);
  const s = o.round ? m.surface(rounded(body, cx, r, true, roundDecor)) : m.surface(stone(body, decor, lot.seed));
  const foot = m.surface(o.round ? rounded(o.base ?? shadeRamp(body, 0.85), cx, r + 1, false) : stone(o.base ?? shadeRamp(body, 0.85), () => -1, lot.seed + 3));
  // Footing: a course wider than the shaft.
  if (o.round) {
    cylinder(m, cx, cy, r + 0.6, 0, 1, foot);
    cylinder(m, cx, cy, r, 0, hgt, s);
  } else {
    m.box(x0 - 1 < lot.x0 ? x0 : x0 - 1, y0 - 1 < lot.y0 ? y0 : y0 - 1, 0, x1 + 1 > lot.x1 ? x1 : x1 + 1, y1 + 1 > lot.y1 ? y1 : y1 + 1, 1, foot);
    walls(m, x0, y0, x1, y1, hgt, s);
  }
  const crown = o.crown ?? "battlements", roofR = o.roof ?? R.slate, kind = o.roofKind ?? "slate";
  let z = hgt;
  if (crown === "battlements") {
    const walk = m.surface(stone(shadeRamp(body, 0.9), () => -1, lot.seed + 9));
    if (o.round) {
      cylinder(m, cx, cy, r + 0.7, hgt - 1, hgt, s);
      roundBattlements(m, cx, cy, r + 0.7, hgt, s);
      cylinder(m, cx, cy, r - 0.6, hgt, hgt, walk);
    } else {
      battlements(m, x0, y0, x1, y1, hgt, s);
    }
    z = hgt + 2;
  } else if (crown === "cone") {
    const cs = m.surface(roofing(roofR, kind, (x) => (x + 0.5 < cx - 0.5 ? "W" : x + 0.5 > cx + 0.5 ? "E" : "S")));
    z = cone(m, cx, cy, r + 1, hgt + 1, cs, 2);
  } else if (crown === "hip") {
    z = hipRoof(m, x0, y0, x1, y1, hgt + 1, roofOf(m, roofR, kind));
  } else if (crown === "dome") {
    const ds = m.surface(rounded(roofR, cx, r, false));
    z = dome(m, cx, cy, r + 0.5, hgt + 1, ds);
  } else if (crown === "open") {
    // Four corner posts holding up a hipped roof over an open platform.
    const post = m.surface(planks(R.timber));
    for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.box(px, py, hgt + 1, px, py, hgt + 5, post);
    const rail = m.surface(planks(R.plank));
    for (let x = x0; x <= x1; x++) m.set(x, y1, hgt + 1, rail);
    z = hipRoof(m, x0, y0, x1, y1, hgt + 6, roofOf(m, roofR, kind));
  } else {
    const deck = m.surface(planks(R.plank));
    m.box(x0, y0, hgt + 1, x1, y1, hgt + 1, deck);
    z = hgt + 1;
  }
  o.top?.(lot, z, cx, cy);
  return z;
}

/** A crow's nest's deck height above the ground and the art pixels of
 * its floor the archers pace in Angle view (`nest-archers.ts`): inside the
 * rail, short of the rows the south rail hides. */
export const NEST = { z: 14, floor: { x0: 4, y0: 3, x1: 11, y1: 10 } } as const;

/** An archer tower's crow's nest: four timber legs on stone pads, braced
 * round at two heights and crossed on the south, under an open square
 * plank deck with a rail on corner and middle posts and nothing over it;
 * `rail` colours the rail, `cap` tops the corner posts. */
function crowsNest(lot: Lot, o: { rail?: Ramp; cap?: number } = {}) {
  const { m } = lot, z = NEST.z;
  const x0 = lot.x0 + 1, y0 = lot.y0 + 1, x1 = lot.x1 - 1, y1 = lot.y1 - 1;
  const lx0 = lot.x0 + 3, ly0 = lot.y0 + 3, lx1 = lot.x1 - 4, ly1 = lot.y1 - 4;
  const wood = m.surface(planks(R.timber)), pad = m.surface(stone(R.stone, () => -1, lot.seed));
  const deck = m.surface(planks(R.plank)), rail = m.surface(planks(o.rail ?? R.plank));
  for (const [lx, ly] of [[lx0, ly0], [lx1, ly0], [lx0, ly1], [lx1, ly1]]) {
    m.box(lx - 1, ly - 1, 0, lx + 2, ly + 2, 1, pad);
    m.box(lx, ly, 2, lx + 1, ly + 1, z - 1, wood);
  }
  // Braces round the legs, and a cross on the south side.
  for (const bz of [6, 11]) {
    m.box(lx0, ly0, bz, lx1 + 1, ly0, bz, wood);
    m.box(lx0, ly1 + 1, bz, lx1 + 1, ly1 + 1, bz, wood);
    m.box(lx0, ly0, bz, lx0, ly1 + 1, bz, wood);
    m.box(lx1 + 1, ly0, bz, lx1 + 1, ly1 + 1, bz, wood);
  }
  for (let k = 0; k <= lx1 - lx0 - 2; k++) {
    const zk = 2 + Math.round((k * 3.6));
    m.set(lx0 + 2 + k, ly1 + 1, zk, wood);
    m.set(lx1 - 1 - k, ly1 + 1, zk, wood);
  }
  // Joists under the deck's edges, the deck, and its rail.
  m.box(x0, y0, z - 1, x1, y0, z - 1, wood);
  m.box(x0, y1, z - 1, x1, y1, z - 1, wood);
  m.box(x0, y0, z, x1, y1, z, deck);
  const mx = Math.floor((x0 + x1) / 2), my = Math.floor((y0 + y1) / 2);
  for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [mx, y0], [mx, y1], [x0, my], [x1, my]]) m.box(px, py, z + 1, px, py, z + 2, wood);
  for (let x = x0; x <= x1; x++) (m.set(x, y0, z + 2, rail), m.set(x, y1, z + 2, rail));
  for (let y = y0; y <= y1; y++) (m.set(x0, y, z + 2, rail), m.set(x1, y, z + 2, rail));
  if (o.cap !== undefined) for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.set(px, py, z + 3, o.cap);
  return z + 3;
}

const shadeRamp = (r: Ramp, f: number): Ramp => [shade(r[0], f), shade(r[1], f), shade(r[2], f), shade(r[3], f)];

type HallOpts = {
  wall?: "stone" | "brick" | "planks" | "timbered";
  wallRamp?: Ramp;
  roof?: Ramp;
  roofKind?: Parameters<typeof roofing>[1];
  height?: number;
  /** Fraction of the lot's depth the hall takes, from the south (1 = all). */
  share?: number;
  emblem?: { rows: readonly string[]; pal: Record<string, number> };
  along?: "x" | "y";
  doorWidth?: number;
  windows?: boolean;
  yard?: (lot: Lot, y0: number, y1: number) => void;
  chimney?: boolean;
};

/** A hall on the south of the lot under a 45-degree gable roof, its door
 * and windows on the south wall, an emblem over the door; north of it (with
 * `share` under 1) a fenced yard of packed earth for `yard` to furnish. */
function hall(lot: Lot, o: HallOpts = {}) {
  const { m } = lot, depth = lot.y1 - lot.y0 + 1, share = o.share ?? 1;
  const hy0 = share < 1 ? lot.y1 - Math.round(depth * share) + 1 : lot.y0;
  const x0 = lot.x0, x1 = lot.x1, y1 = lot.y1, hgt = o.height ?? H.hall, cx = (x0 + x1 + 1) / 2;
  const alongX = o.along ? o.along === "x" : x1 - x0 >= y1 - hy0;
  const dw = o.doorWidth ?? (x1 - x0 > 20 ? 5 : 3);
  const wins: Decor[] = [];
  if (o.windows !== false) for (let x = x0 + 3; x + 1 <= x1 - 3; x += 6) if (Math.abs(x + 1 - cx) > dw / 2 + 2) wins.push(window(x, 4));
  const emblemD: Decor[] = [];
  // A crested hall (`structureCrest`) wears its crest, a sprite of its own,
  // in the middle of its roof's south slope, or on its south gable, in
  // place of an emblem.
  if (lot.crested && !lot.flat) {
    const mid = (hy0 + y1) / 2, yc = (mid + y1) / 2;
    crestAt = alongX ? { x: cx, y: yc - hgt - 1 - (y1 - yc) * ROOF_PITCH } : { x: cx, y: y1 - hgt - 1 - ((x1 - x0) / 2) * ROOF_PITCH * 0.5 };
  } else if (o.emblem) {
    const er = o.emblem.rows, ew = er[0].length;
    // Over the door on the wall (east–west ridge) or in the gable.
    const ez = alongX ? hgt - er.length : hgt + 1;
    emblemD.push(glyph(er, o.emblem.pal, Math.round(cx - ew / 2), Math.max(dw > 3 ? 7 : 6, ez)));
  }
  const decor = onRow(y1, decors(door(cx, 1, dw, dw > 3 ? 6 : 5), ...emblemD, ...wins));
  const wr = o.wallRamp ?? (o.wall === "brick" ? R.brick : o.wall === "planks" ? R.plank : o.wall === "timbered" ? R.plaster : R.stone);
  const wall = o.wall === "brick" ? brick(wr, decor) : o.wall === "planks" ? planks(wr, decor) : o.wall === "timbered" ? timbered(wr, R.timber, x0, x1, 1, hgt - 1, decor) : stone(wr, decor, lot.seed);
  const ws = m.surface(wall);
  const plinth = m.surface(stone(shadeRamp(R.stone, 0.85), () => -1, lot.seed + 1));
  walls(m, x0, hy0, x1, y1, hgt, ws);
  m.box(x0, hy0, 0, x1, y1, 0, plinth);
  // The door's step stays wall-coloured; the plinth shows either side.
  const top = lot.flat ? flatTop(lot, x0, hy0, x1, y1, hgt, o.roof ?? R.tile, o.wallRamp === R.pale ? R.pale : R.stone) : gableRoof(m, x0, hy0, x1, y1, hgt + 1, roofOf(m, o.roof ?? R.tile, o.roofKind ?? "tile"), ws, o.along);
  if (o.chimney && !lot.flat) {
    const cxk = x1 - 4, cyk = hy0 + 2, ch = m.surface(brick(R.brick));
    m.box(cxk, cyk, hgt, cxk + 1, cyk + 1, top + 2, ch);
  }
  if (share < 1) {
    const dirt = m.surface(earth(R.dirt, lot.seed), true);
    ground(m, x0, lot.y0, x1, hy0 - 1, dirt);
    const rail = m.surface(planks(R.plank)), post = m.surface(planks(R.timber));
    yardFence(m, x0, lot.y0, x1, hy0 - 1, rail, post);
    o.yard?.(lot, lot.y0 + 1, hy0 - 1);
  }
  return { hy0, top };
}

// ---------- Emblems ----------

const E = {
  fist: [".##.", "####", "####", ".##."],
  bow: ["#..", ".#.", "..#", ".#.", "#.."],
  sword: [".#.", ".#.", ".#.", "###", ".#."],
  shield: ["###", "#o#", "###", ".#."],
  star: [".#.", "###", ".#."],
  skull: ["###", "#.#", "###", ".#."],
  drop: [".#.", "###", "###", ".#."],
  spear: [".#.", ".#.", ".#.", ".#.", "###"],
  flame: [".#.", "##.", "###", ".#."],
  gun: ["####", "..#.", "..#."],
  eye: [".###.", "#.#.#", ".###."],
  horse: ["##..", "####", "#..#"],
} as const;
const emblem = (rows: readonly string[], c: number, back?: number) => ({ rows, pal: { "#": c, o: back ?? shade(c, 0.6) } as Record<string, number> });

// ---------- Recipes ----------

const crest = (lot: Lot) => accent(lot.look);

/** Yard furniture by theme. */
const yards = {
  training: (lot: Lot, y0: number, y1: number) => {
    const { m } = lot, hay = m.surface(rounded(R.straw, 0, 99, false)), w = m.surface(planks(R.plank)), metal = m.surface(plain(R.iron));
    if (y1 - y0 >= 4) target(m, lot.x0 + 3, y0 + 1, m.surface(targetFace(lot.x0 + 3, y0 + 1)), w);
    rack(m, lot.x1 - 9, y0 + 1, 3, w, metal);
    if (y1 - y0 >= 6) haystack(m, lot.x1 - 7, y1 - 4, hay);
  },
  stores: (lot: Lot, y0: number, y1: number) => {
    const { m } = lot, w = m.surface(planks(R.plank)), hoop = m.surface(plain(R.iron));
    barrel(m, lot.x0 + 2, y0 + 1, w, hoop);
    barrel(m, lot.x0 + 6, y0 + 1, w, hoop);
    crate(m, lot.x1 - 5, y0 + 1, m.surface(planks(R.timber)));
    if (y1 - y0 >= 6) table(m, lot.x0 + 3, y1 - 3, 7, 3, w, m.surface(plain(R.timber)));
  },
  archery: (lot: Lot, y0: number, y1: number) => {
    const { m } = lot, w = m.surface(planks(R.plank));
    target(m, lot.x0 + 3, y0 + 1, m.surface(targetFace(lot.x0 + 3, y0 + 1)), w);
    target(m, lot.x1 - 8, y0 + 1, m.surface(targetFace(lot.x1 - 8, y0 + 1)), w);
  },
  dark: (lot: Lot, y0: number, y1: number) => {
    const { m } = lot, pool = m.surface(glow([0x1a0a1e, 0x3a1a4a, 0x5a2a6e, 0x8a4aa8]), true);
    m.box(lot.x0 + 4, y0 + 1, 0, lot.x1 - 4, Math.min(y1, y0 + 4), 0, pool);
  },
  stable: (lot: Lot, y0: number, y1: number) => {
    const { m } = lot, hay = m.surface(rounded(R.straw, 0, 99, false)), w = m.surface(planks(R.plank));
    haystack(m, lot.x0 + 3, y0 + 1, hay);
    table(m, lot.x1 - 9, y0 + 2, 6, 2, w, w, 2);
  },
};

const targetFace = (x0: number, _y: number) => (x: number, _yy: number, z: number) => {
  const d = Math.hypot(x - (x0 + 2), z - 3);
  return d < 0.8 ? 0xe9c46a : d < 1.8 ? 0xb3372f : 0xe8dcc0;
};

/** A hall with a yard behind it: the guilds, lodges, dens and camps. */
const yardHall = (o: HallOpts & { emblemRows?: readonly string[] }, yard: (lot: Lot, y0: number, y1: number) => void): Recipe => (lot) =>
  hall(lot, { share: 0.55, height: H.hall - 1, ...o, emblem: o.emblemRows ? emblem(o.emblemRows, crest(lot)) : o.emblem, yard });

/** A long hall filling its lot (barracks, the mage halls). */
const longHall = (o: HallOpts & { emblemRows?: readonly string[]; spire?: Ramp }): Recipe => (lot) => {
  const { top } = hall(lot, { ...o, emblem: o.emblemRows ? emblem(o.emblemRows, crest(lot)) : o.emblem, chimney: o.chimney ?? !o.spire });
  if (o.spire) {
    // A round stair tower at the hall's north-east corner.
    const { m } = lot, cx = lot.x1 - 3.5, cy = lot.y0 + 4.5, s = m.surface(rounded(R.stone, cx, 3.5));
    cylinder(m, cx, cy, 3.5, 0, top + 2, s);
    cone(m, cx, cy, 4.5, top + 3, m.surface(roofing(o.spire, "slate", (x) => (x + 0.5 < cx ? "W" : "E"))), 2);
  }
};

const fire = (m: Model) => m.surface(glow([0x8a2a10, 0xc8542a, 0xf0a040, 0xfff0b0]));
const brazier = (lot: Lot, z: number, cx: number, cy: number) => {
  const { m } = lot, bowl = m.surface(plain(R.iron)), f = fire(m);
  m.box(Math.floor(cx) - 1, Math.floor(cy) - 1, z + 1, Math.floor(cx) + 1, Math.floor(cy) + 1, z + 1, bowl);
  m.box(Math.floor(cx) - 1, Math.floor(cy) - 1, z + 2, Math.floor(cx), Math.floor(cy), z + 3, f);
};
const orb = (colours: Ramp) => (lot: Lot, z: number, cx: number, cy: number) => {
  const { m } = lot, s = m.surface(glow(colours));
  m.box(Math.floor(cx) - 1, Math.floor(cy) - 1, z + 1, Math.floor(cx), Math.floor(cy), z + 2, s);
};
const barrels = (n: number) => (lot: Lot, z: number, cx: number, cy: number) => {
  const { m } = lot, s = m.surface(plain(R.iron));
  for (let k = 0; k < n; k++) {
    const x = Math.floor(cx) - (n - 1) + k * 2;
    m.box(x, Math.floor(cy), z + 1, x, lot.y1, z + 1, s);
  }
};

const WIZARD: Record<string, Ramp> = { "": [0x2e1e4a, 0x48306e, 0x664894, 0x8a6cb8], pyromancy: R.tile, rime: [0x2c5878, 0x4f8cb8, 0x8cc8ea, 0xdcf4ff], storm: [0x262c46, 0x3a4466, 0x56628a, 0x7e8cb4] };
const wizard = (cap?: Ramp, orbC?: Ramp): Recipe => (lot) =>
  tower(lot, { round: true, crown: "cone", roof: cap ?? WIZARD[lot.look] ?? WIZARD[""], height: H.tower - 2, top: (l, z, cx, cy) => orb(orbC ?? [0x2a5a8a, 0x4f9ad8, 0x9fe3ff, 0xe8faff])(l, z - 1, cx, cy) });

const cannonTower = (n = 1): Recipe => (lot) => tower(lot, { round: true, crown: "battlements", top: barrels(n) });

/** Monster bait: a stake with a carcass in a ring of crates. */
const bait: Recipe = (lot) => {
  const { m } = lot, w = m.surface(planks(R.plank)), meat = m.surface(plain(ramp(0x8e2a24))), cx = (lot.x0 + lot.x1) >> 1;
  const oil = lot.look === "oilSoaked", ground0 = m.surface(earth(oil ? [0x0e0c10, 0x1e1a22, 0x2a2430, 0x3a3048] : R.dirt, lot.seed), true);
  ground(m, lot.x0, lot.y0, lot.x1, lot.y1, ground0);
  m.box(cx, cx - 1 + lot.y0 - lot.x0, 0, cx, cx - 1 + lot.y0 - lot.x0, 9, w);
  m.box(cx - 1, lot.y0 + 6, 4, cx + 1, lot.y0 + 7, 7, meat);
  crate(m, lot.x0, lot.y1 - 2, w);
  if (lot.look === "fortified") walls(m, lot.x0, lot.y1, lot.x1, lot.y1, 3, m.surface(stone(R.stone)));
  else crate(m, lot.x1 - 2, lot.y1 - 2, w);
};

/** An emplacement: a ring of sandbags round a gun (or rocket racks). */
const nest = (gun: "mg" | "gatling" | "rockets"): Recipe => (lot) => {
  const { m } = lot, bag = m.surface(stone(R.canvas, () => -1, 7)), metal = m.surface(plain(R.iron)), floor = m.surface(earth(R.dirt, lot.seed), true);
  ground(m, lot.x0, lot.y0, lot.x1, lot.y1, floor);
  const cx = (lot.x0 + lot.x1 + 1) / 2, cy = (lot.y0 + lot.y1 + 1) / 2, r = (lot.x1 - lot.x0) / 2;
  for (let y = lot.y0; y <= lot.y1; y++)
    for (let x = lot.x0; x <= lot.x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= r && d >= r - 3) m.box(x, y, 0, x, y, 3, bag);
    }
  if (gun === "rockets") {
    const rack0 = m.surface(planks(R.plank)), tip = m.surface(plain(ramp(0xb3372f)));
    for (let k = 0; k < 3; k++) {
      const x = Math.floor(cx) - 5 + k * 4;
      for (let s = 0; s < 6; s++) m.box(x, Math.floor(cy) - 2 + s, 2 + s, x + 2, Math.floor(cy) - 2 + s, 2 + s, rack0);
      m.box(x, Math.floor(cy) - 3, 8, x + 2, Math.floor(cy) - 3, 8, tip);
    }
    return;
  }
  const x = Math.floor(cx), y = Math.floor(cy);
  m.box(x - 1, y - 1, 0, x + 1, y + 1, 3, metal);
  m.box(x, y, 4, x, lot.y1 - 2, 4, metal);
  if (gun === "gatling") {
    m.box(x - 1, y, 4, x + 1, lot.y1 - 2, 5, metal);
    m.box(x - 3, y - 1, 4, x + 3, y - 1, 7, m.surface(plain(R.lead)));
  }
};

/** A camp: tents round a fire, a flag. */
const camp: Recipe = (lot) => {
  const { m } = lot, cloth = roofOf(m, ramp(mix(0xc4ba9c, crest(lot), 0.2)), "lead"), floor = m.surface(earth(R.dirt, lot.seed), true), pole = m.surface(plain(R.timber));
  ground(m, lot.x0, lot.y0, lot.x1, lot.y1, floor);
  const tx = (x0: number, x1: number) => (x0 + x1) / 2;
  const flap = (a: number, b: number, y: number) => m.surface(plain(ramp(mix(0xb4aa8c, crest(lot), 0.2)), onRow(y, (x, _y, z) => (Math.abs(x + 0.5 - tx(a, b + 1)) < 1.5 && z < 3 ? 0x2a2018 : -1))));
  tent(m, lot.x0 + 1, lot.y0 + 1, lot.x0 + 11, lot.y0 + 12, cloth, flap(lot.x0 + 1, lot.x0 + 11, lot.y0 + 12));
  tent(m, lot.x1 - 11, lot.y0 + 3, lot.x1 - 1, lot.y0 + 14, cloth, flap(lot.x1 - 11, lot.x1 - 1, lot.y0 + 14));
  tent(m, lot.x0 + 9, lot.y1 - 11, lot.x0 + 19, lot.y1, cloth, flap(lot.x0 + 9, lot.x0 + 19, lot.y1));
  const f = fire(m);
  m.box(lot.x0 + 3, lot.y1 - 5, 0, lot.x0 + 4, lot.y1 - 4, 1, f);
  flag(m, lot.x1 - 3, lot.y1 - 4, 14, pole, m.surface(plain(ramp(crest(lot)))));
};

/** A lodge: a timber hall with a lookout tower on its east end. */
const lodge = (roof: Ramp, lookout = true): Recipe => (lot) => {
  const { top } = hall(lot, { wall: "planks", roof, roofKind: "shingle", share: 0.65, emblem: emblem(E.bow, crest(lot)), yard: yards.archery });
  if (!lookout) return;
  const { m } = lot, x1 = lot.x1, x0 = x1 - 7, y1 = lot.y1, y0 = y1 - 7, post = m.surface(planks(R.timber)), deck = m.surface(planks(R.plank));
  for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.box(px, py, 0, px, py, top + 4, post);
  m.box(x0, y0, top + 5, x1, y1, top + 5, deck);
  hipRoof(m, x0 + 1, y0 + 1, x1 - 1, y1 - 1, top + 10, roofOf(m, roof, "shingle"));
  for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) m.box(px, py, top + 6, px, py, top + 9, post);
};

/** A dark den: a narrow tall house of black timber under a steep slate roof. */
const den = (glowC: number, yard = yards.dark): Recipe => (lot) => {
  const g = glowC;
  hall(lot, { wall: "timbered", wallRamp: R.dark, roof: R.slate, roofKind: "slate", share: 0.62, height: H.hall + 2, emblem: emblem(E.eye, g), windows: true, yard });
};

/** The palace: white marble, a domed great hall and four towers. */
const palace: Recipe = (lot) => {
  const { m } = lot, x0 = lot.x0, y0 = lot.y0, x1 = lot.x1, y1 = lot.y1, cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
  const marble = m.surface(stone(R.marble, onRow(y1 - 6, decors(door(cx, 1, 5, 7), window(x0 + 11, 5), window(x1 - 12, 5))), lot.seed));
  walls(m, x0 + 6, y0 + 6, x1 - 6, y1 - 6, 12, marble);
  if (lot.flat) flatTop(lot, x0 + 6, y0 + 6, x1 - 6, y1 - 6, 12, R.marble, R.marble);
  else {
    const gold = m.surface(rounded(R.gold, cx, 7, false));
    cylinder(m, cx, cy, 7, 12, 15, m.surface(rounded(R.marble, cx, 7)));
    dome(m, cx, cy, 7, 16, gold, 0.8);
  }
  for (const [tx, ty] of [[x0 + 3.5, y0 + 3.5], [x1 - 2.5, y0 + 3.5], [x0 + 3.5, y1 - 2.5], [x1 - 2.5, y1 - 2.5]]) {
    const ts = m.surface(rounded(R.marble, tx, 3.5));
    cylinder(m, tx, ty, 3.5, 0, 18, ts);
    cone(m, tx, ty, 4.4, 19, m.surface(roofing(R.gold, "lead", (x) => (x + 0.5 < tx ? "W" : "E"))), 2);
  }
};

/** The C4 nanobots works: a riveted steel drum under a dome of glass. */
const nano: Recipe = (lot) => {
  const { m } = lot, cx = (lot.x0 + lot.x1 + 1) / 2, cy = (lot.y0 + lot.y1 + 1) / 2, r = (lot.x1 - lot.x0) / 2 - 1;
  const steel = m.surface(rounded(R.lead, cx, r, true, (x, _y, z, f) => (f === "south" && z === 6 ? 0xe9c46a : -1)));
  cylinder(m, cx, cy, r, 0, 8, steel);
  cylinder(m, cx, cy, r - 1, 9, 9, m.surface(plain(R.lead, (x, y, _z, f) => (f === "top" && (x + y) % 6 === 0 ? 0x2e3440 : -1))));
  dome(m, cx, cy, 8, 10, m.surface(rounded([0x1a3a4a, 0x2a6a8a, 0x6ac8e8, 0xc8f4ff], cx, 8, false)), 0.8);
  for (const [vx, vy] of [[cx - 14, cy - 6], [cx + 11, cy - 8], [cx - 10, cy + 9], [cx + 9, cy + 8]]) m.box(Math.floor(vx), Math.floor(vy), 10, Math.floor(vx) + 2, Math.floor(vy) + 2, 12, m.surface(plain(R.iron)));
};

/** The dark wizard's keep: black stone curtain, four spired towers and a
 * tall central spire. */
const darkKeep: Recipe = (lot) => {
  const { m } = lot, x0 = lot.x0, y0 = lot.y0, x1 = lot.x1, y1 = lot.y1, cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
  const blk = m.surface(stone(R.dark, onRow(y1 - 8, door(cx, 1, 7, 9)), lot.seed));
  const court = m.surface(earth([0x1c1a20, 0x26232c, 0x302c38, 0x3a3644], lot.seed), true);
  ground(m, x0, y0, x1, y1, court);
  for (const [a, b, c, d] of [[x0 + 8, y0 + 4, x1 - 8, y0 + 7], [x0 + 8, y1 - 8, x1 - 8, y1 - 8 + 3], [x0 + 4, y0 + 8, x0 + 7, y1 - 8], [x1 - 7, y0 + 8, x1 - 4, y1 - 8]]) {
    walls(m, a, b, c, d, 12, blk);
    battlements(m, a, b, c, d, 12, blk);
  }
  const purple: Ramp = [0x1e1028, 0x341a46, 0x4e2a68, 0x6e3e8e];
  for (const [tx, ty] of [[x0 + 6, y0 + 6], [x1 - 5, y0 + 6], [x0 + 6, y1 - 5], [x1 - 5, y1 - 5]]) {
    cylinder(m, tx, ty, 6, 0, 18, m.surface(rounded(R.dark, tx, 6)));
    cone(m, tx, ty, 7, 19, m.surface(roofing(purple, "slate", (x) => (x + 0.5 < tx ? "W" : "E"))), 2.2);
  }
  // The great keep: a broad block under a hipped roof, a turret on each
  // corner, a glowing spire over all.
  const k0x = Math.floor(cx) - 20, k1x = Math.floor(cx) + 19, k0y = Math.floor(cy) - 18, k1y = Math.floor(cy) + 16;
  const keepWall = m.surface(stone(R.dark, onRow(k1y, decors(door(cx, 1, 5, 8), window(k0x + 6, 12, 0x8a3aaa), window(k1x - 7, 12, 0x8a3aaa), window(Math.floor(cx) - 1, 16, 0x8a3aaa))), lot.seed + 4));
  walls(m, k0x, k0y, k1x, k1y, 22, keepWall);
  battlements(m, k0x, k0y, k1x, k1y, 22, keepWall);
  if (lot.flat) flatTop(lot, k0x + 1, k0y + 1, k1x - 1, k1y - 1, 21, purple, R.dark);
  else hipRoof(m, k0x + 3, k0y + 3, k1x - 3, k1y - 3, 23, roofOf(m, purple, "slate"));
  for (const [tx, ty] of [[k0x + 2.5, k0y + 2.5], [k1x - 1.5, k0y + 2.5], [k0x + 2.5, k1y - 1.5], [k1x - 1.5, k1y - 1.5]]) {
    cylinder(m, tx, ty, 3.5, 0, 26, m.surface(rounded(R.dark, tx, 3.5)));
    cone(m, tx, ty, 4.4, 27, m.surface(roofing(purple, "slate", (x) => (x + 0.5 < tx ? "W" : "E"))), 2.2);
  }
  if (lot.flat) return;
  const spire = m.surface(glow([0x4a1a6a, 0x7a3aa8, 0xb07ae0, 0xe8c8ff]));
  m.box(Math.floor(cx) - 1, Math.floor(cy) - 2, 36, Math.floor(cx), Math.floor(cy) - 1, 44, spire);
};

/** The library: a tall stone nave (ridge north–south), a rose window in
 * its gable, a bell tower to the north-east. */
const library: Recipe = (lot) => {
  const { m } = lot, x0 = lot.x0 + 8, x1 = lot.x1 - 8, y0 = lot.y0, y1 = lot.y1, cx = (x0 + x1 + 1) / 2;
  const rose = (x: number, _y: number, z: number, f: string) => {
    if (f !== "south") return -1;
    const d = Math.hypot(x + 0.5 - cx, z - 22);
    return d < 1.2 ? 0xf0c050 : d < 4.2 ? ((Math.round(Math.atan2(z - 22, x + 0.5 - cx) * 3) & 1) ? 0x3f6aa8 : 0xb3372f) : d < 5 ? 0x5a5448 : -1;
  };
  const nave = m.surface(stone(R.pale, onRow(y1, decors(rose, door(cx, 1, 5, 9), window(x0 + 3, 6, 0x2a4a7a), window(x1 - 4, 6, 0x2a4a7a))), lot.seed));
  walls(m, x0, y0 + 4, x1, y1, 18, nave);
  if (lot.flat) flatTop(lot, x0, y0 + 4, x1, y1, 18, R.lead, R.pale);
  else gableRoof(m, x0, y0 + 4, x1, y1, 19, roofOf(m, R.slate, "slate"), nave, "y");
  // Aisles: lower lean-tos either side.
  for (const [a, b] of [[lot.x0, x0 - 1], [x1 + 1, lot.x1]]) {
    const ais = m.surface(stone(R.pale, onRow(y1 - 2, decors(window(a + 3, 4, 0x2a4a7a))), lot.seed + 2));
    walls(m, a, y0 + 8, b, y1 - 2, 10, ais);
    battlements(m, a, y0 + 8, b, y1 - 2, 10, ais);
  }
  const bt = m.surface(stone(R.pale, () => -1, lot.seed + 5)), bx = lot.x1 - 6, by = lot.y0 + 1;
  walls(m, bx - 5, by, bx + 4, by + 9, 30, bt);
  hipRoof(m, bx - 5, by, bx + 4, by + 9, 31, roofOf(m, R.slate, "slate"));
};

/** The repair shop: a lean-to workshop with an anvil and a forge glow. */
const repairShop: Recipe = (lot) => {
  const { m } = lot, x0 = lot.x0, y0 = lot.y0, x1 = lot.x1, y1 = lot.y1;
  const w = m.surface(planks(R.plank, onRow(y1, decors(door((x0 + x1 + 1) / 2 - 6, 1, 3, 5)))));
  walls(m, x0, y0, x1, y1, 7, w);
  if (lot.flat) flatTop(lot, x0, y0, x1, y1, 7, R.shingle);
  else shedRoof(m, x0, y0, x1, y1, 8, 12, m.surface(roofing(R.shingle, "shingle", () => "S")));
  const iron = m.surface(plain(R.iron)), f = fire(m);
  m.box(x1 - 9, y1, 1, x1 - 7, y1, 3, f);
  m.box(x1 - 4, y1, 0, x1 - 2, y1, 2, iron);
};

/** Shadow: a black obelisk over a pool of night. */
const shadowR: Recipe = (lot) => {
  const { m } = lot, cx = (lot.x0 + lot.x1 + 1) / 2, cy = (lot.y0 + lot.y1 + 1) / 2;
  ground(m, lot.x0, lot.y0, lot.x1, lot.y1, m.surface(earth([0x0e0c12, 0x16121c, 0x1e1826, 0x2a2232], lot.seed), true));
  const ob = m.surface(stone(R.dark, onRow(Math.floor(cy) + 3, glyph(["#", "#", ".", "#"], { "#": 0x8a4aa8 }, Math.floor(cx), 8)), lot.seed));
  for (let z = 0; z < 26; z++) {
    const r = z < 20 ? 3 : 3 - Math.ceil((z - 19) / 2);
    if (r < 0) break;
    m.box(Math.floor(cx) - r, Math.floor(cy) - r, z, Math.floor(cx) + r - 1, Math.floor(cy) + r, z, ob);
  }
};

/** The Revolutionary: a barricade of carts and crates round a flag. */
const revolutionary: Recipe = (lot) => {
  const { m } = lot, w = m.surface(planks(R.plank)), t = m.surface(planks(R.timber)), pole = m.surface(plain(R.timber));
  ground(m, lot.x0, lot.y0, lot.x1, lot.y1, m.surface(earth(R.dirt, lot.seed), true));
  for (let x = lot.x0; x <= lot.x1; x += 4) crate(m, x, lot.y1 - 3 - (hash(x, 3) % 2), (x / 4) % 2 ? w : t, 3 + (hash(x, 5) % 2));
  barrel(m, lot.x0 + 2, lot.y0 + 3, w, m.surface(plain(R.iron)));
  table(m, lot.x1 - 12, lot.y0 + 3, 9, 4, t, w, 3);
  flag(m, (lot.x0 + lot.x1) >> 1, lot.y0 + 10, 20, pole, m.surface(plain(ramp(0xb3372f))));
};

const RECIPES: Record<string, Recipe> = {
  archerTower: (lot) => crowsNest(lot, { rail: lot.look === "sharpshooters" ? ramp(0x46703a) : lot.look === "fireArrows" ? ramp(0x5a3a22) : undefined }),
  brazierTower: (lot) => crowsNest(lot, { rail: ramp(0x5a3a22), cap: fire(lot.m) }),
  hawkTower: (lot) => crowsNest(lot, { rail: ramp(0x46703a), cap: lot.m.surface(plain(ramp(0xb08a3e))) }),
  chronoTower: (lot) => tower(lot, { body: R.pale, crown: "cone", roof: R.gold, roofKind: "lead", height: H.tower + 4, emblem: emblem(["###", "#.#", "###"], 0xe9c46a, 0xe8e2d0) }),
  wispTower: (lot) => crowsNest(lot, { rail: R.pale, cap: lot.m.surface(glow([0x3a8a6a, 0x6ad8a8, 0xb0ffd8, 0xf0fff8])) }),
  watchTower: (lot) => tower(lot, { body: R.plank, base: R.stone, crown: "open", roof: R.tile, roofKind: "tile", height: H.tower + 4, inset: 2, top: lot.look === "signalFires" ? brazier : undefined }),
  cannonTower: cannonTower(1),
  batteryTower: cannonTower(2),
  mortarTower: (lot) => tower(lot, { round: true, crown: "battlements", height: H.tower - 6, top: (l, z, cx, cy) => { const s = l.m.surface(plain(R.iron)); cylinder(l.m, cx, cy, 2, z - 2, z + 1, s); } }),
  minelayerTower: (lot) => tower(lot, { crown: "battlements", height: 8, slits: false, body: R.stone }),
  wizardTower: wizard(),
  pyreTower: wizard(R.tile, [0x8a2a10, 0xc8542a, 0xf0a040, 0xfff0b0]),
  frostTower: wizard(WIZARD.rime, [0x2c5878, 0x8cc8ea, 0xdcf4ff, 0xffffff]),
  stormTower: wizard(WIZARD.storm, [0x8a7a20, 0xe8d040, 0xfff08a, 0xffffff]),
  sigilTower: (lot) => tower(lot, { body: [0x22183e, 0x36285e, 0x52408e, 0x7a68c4], crown: "hip", roof: R.slate, height: H.tower, emblem: emblem(["#.#", ".#.", "#.#"], 0xd8ccff) }),
  monsterBait: bait,
  meleeGuild: yardHall({ wall: "stone", roof: R.thatch, roofKind: "thatch", emblemRows: E.fist }, yards.training),
  rangedGuild: yardHall({ wall: "stone", roof: R.slate, roofKind: "slate", emblemRows: E.bow }, yards.archery),
  archerBarracks: yardHall({ wall: "timbered", roof: R.shingle, roofKind: "shingle", emblemRows: E.bow }, yards.archery),
  sniperLodge: lodge(R.shingle),
  rangerLodge: lodge(ramp(0x46703a)),
  skyrangerLodge: lodge(R.lead),
  musketHall: (lot) => hall(lot, { wall: "brick", roof: R.slate, roofKind: "slate", emblem: emblem(E.gun, crest(lot)), chimney: true }),
  gunHall: yardHall({ wall: "brick", roof: R.slate, roofKind: "slate", emblemRows: E.gun }, yards.stores),
  assassinDen: den(0xb3372f),
  bloodHall: den(0x9a1a1a),
  veilHouse: den(0x8a6ac8),
  poisonDen: den(0x6ac83a),
  gunNest: nest("mg"),
  gatlingNest: nest("gatling"),
  rocketBattery: nest("rockets"),
  revolutionary,
  spearHall: yardHall({ wall: "timbered", roof: R.tile, emblemRows: E.spear }, yards.training),
  phalanx: yardHall({ wall: "stone", roof: R.lead, roofKind: "lead", emblemRows: E.shield }, yards.training),
  javelinCamp: camp,
  skirmishCamp: camp,
  lancerStable: yardHall({ wall: "planks", roof: R.thatch, roofKind: "thatch", emblemRows: E.horse, share: 0.5 }, yards.stable),
  shadow: shadowR,
  barracks: longHall({ wall: "stone", roof: R.tile, emblemRows: E.sword }),
  chapterHouse: longHall({ wall: "stone", wallRamp: R.pale, roof: R.lead, roofKind: "lead", emblemRows: E.shield, spire: R.lead }),
  berserkerLodge: longHall({ wall: "planks", roof: R.thatch, roofKind: "thatch", emblemRows: E.skull }),
  halberdYard: longHall({ wall: "timbered", roof: R.slate, roofKind: "slate", emblemRows: E.spear }),
  heroHall: longHall({ wall: "stone", wallRamp: R.pale, roof: R.gold, roofKind: "lead", emblemRows: E.star, spire: R.gold }),
  mageGuild: longHall({ wall: "stone", roof: WIZARD[""], roofKind: "slate", emblemRows: E.star, spire: WIZARD[""] }),
  infernoHall: longHall({ wall: "stone", roof: R.tile, emblemRows: E.flame, spire: R.tile }),
  cinderHall: longHall({ wall: "stone", wallRamp: R.pale, roof: WIZARD.rime, roofKind: "slate", emblemRows: E.star, spire: WIZARD.rime }),
  stormHall: longHall({ wall: "stone", roof: WIZARD.storm, roofKind: "slate", emblemRows: E.star, spire: WIZARD.storm }),
  valkyriePalace: palace,
  nanoTower: nano,
  darkKeep,
  library,
  repairShop,
};

/** The most a recipe rises (art pixels), the model's height. */
const Z_MAX = 56;

const cache = new Map<string, Render>();

/** `kind`'s Angle view art on a `cw × ch` lot in `look`: its pixels (the
 * lot's rows at the bottom, its depth above) at damage `stage`. */
export function angledStructure(kind: string, cw: number, ch: number, look = "", stage = 0, seed = 0): Render {
  const key = `${kind}:${cw}x${ch}:${look}:${stage}:${seed}${flatKey(kind)}`;
  let r = cache.get(key);
  if (!r) {
    const base = angledBase(kind, cw, ch, look);
    r = stage ? damaged(base, stage, seed) : base;
    if (cache.size > 600) cache.clear();
    cache.set(key, r);
  }
  return r;
}

const bases = new Map<string, Render>();
function angledBase(kind: string, cw: number, ch: number, look: string): Render {
  const key = `${kind}:${cw}x${ch}:${look}${flatKey(kind)}`;
  let r = bases.get(key);
  if (!r) {
    const w = cw * ART, h = ch * ART, m = new Model(w, h, Z_MAX);
    const lot: Lot = { m, x0: 1, y0: 1, x1: w - 2, y1: h - 2, look, seed: hash(cw, ch, kind.length), cw, ch, crested: LEGACY_CRESTS ? !!structureCrest(kind, cw, ch, look) : !!badgeId(kind, look), flat: flatKind(kind) };
    crestAt = null;
    (RECIPES[kind] ?? ((l: Lot) => hall(l)))(lot);
    r = render(m);
    const at = crestAt as { x: number; y: number; room?: number; deck?: number } | null;
    const shown = at?.deck ? deckShown(r, at.deck) : null;
    if (shown) r.crest = shown;
    else if (at) r.crest = { x: at.x, y: at.y + r.depth, room: at.room };
    crestAt = null;
    bases.set(key, r);
  }
  return r;
}

/** How many art pixels `kind`'s Angle view art rises above its lot. */
export function angledDepth(kind: string, cw: number, ch: number, look = ""): number {
  return angledBase(kind, cw, ch, look).depth;
}

/** Whether `kind` has a recipe. */
export const hasRecipe = (kind: string) => kind in RECIPES;

/** `base` at damage `stage`: soot and cracks, then missing tiles, holes and
 * embers; only repaints, never clears. */
export function damaged(base: Render, stage: number, seed: number): Render {
  const px = base.pixels.slice(), { w, h } = base;
  const soot = 0x2e2925, hole = 0x15110e, ember = [0xc8542a, 0xf0a040];
  const put = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (px[i] >>> 24 < 128) return;
    px[i] = ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;
  };
  const cracks = stage * 3, holes = stage >= 3 ? stage - 1 : 0;
  for (let k = 0; k < cracks; k++) {
    let x = hash(seed, k, 1) % w, y = hash(seed, k, 2) % h;
    for (let s = 0; s < 6 + stage * 2; s++) {
      put(x, y, soot);
      x += (hash(seed, k, s) % 3) - 1;
      y += 1;
    }
  }
  for (let k = 0; k < holes; k++) {
    const x = hash(seed, k, 7) % w, y = hash(seed, k, 8) % h;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -2; dx <= 1; dx++) put(x + dx, y + dy, Math.abs(dx) + Math.abs(dy) > 2 ? soot : hole);
    if (stage >= 4) put(x, y + 1, ember[k % 2]);
  }
  return { ...base, pixels: px };
}

// ---------- Houses and the keep ----------

const HOUSE_ROOFS: { r: Ramp; kind: Parameters<typeof roofing>[1] }[] = [
  { r: R.tile, kind: "tile" }, { r: R.brick, kind: "tile" }, { r: R.shingle, kind: "shingle" },
  { r: R.thatch, kind: "thatch" }, { r: R.slate, kind: "slate" }, { r: R.straw, kind: "thatch" },
];

/** A house on a `cw × ch` lot: walls a storey high (timbered, stone or
 * boards by `seed`), a gable roof of its `variant`'s roofing, a door and
 * windows on its south wall, a chimney on some. */
function houseModel(cw: number, ch: number, variant: number, seed: number): Model {
  const w = cw * ART, h = ch * ART, m = new Model(w, h, Z_MAX);
  const x0 = 1, y0 = 1, x1 = w - 2, y1 = h - 2, hgt = H.house;
  const kind = hash(seed, 3) % 3, cx = x0 + 2 + (hash(seed, 5) % Math.max(1, x1 - x0 - 4));
  const wins: Decor[] = [];
  for (let x = x0 + 2; x + 1 <= x1 - 2; x += 5) if (Math.abs(x - cx) > 2 && Math.abs(x + 1 - cx) > 2) wins.push(window(x, 3));
  const decor = onRow(y1, decors(door(cx + 0.5, 0, 3, 5), ...wins));
  const wall = kind === 0 ? timbered(R.plaster, R.timber, x0, x1, 0, hgt - 1, decor) : kind === 1 ? stone(R.stone, decor, seed) : planks(R.plank, decor);
  const ws = m.surface(wall);
  walls(m, x0, y0, x1, y1, hgt - 1, ws);
  const roof = HOUSE_ROOFS[variant % HOUSE_ROOFS.length];
  const top = gableRoof(m, x0, y0, x1, y1, hgt, roofOf(m, roof.r, roof.kind), ws);
  if (hash(seed, 9) % 3 === 0 && x1 - x0 >= 8) {
    const kx = x0 + 2 + (hash(seed, 11) % (x1 - x0 - 5)), ky = y0 + 1, chim = m.surface(brick(R.brick));
    m.box(kx, ky, hgt, kx + 1, ky + 1, top + 2, chim);
  }
  return m;
}

/** How far a house on a `cw × ch` lot rises above it (the same for every
 * house that size, whatever its looks). */
export function angledHouseDepth(cw: number, ch: number): number {
  const key = `${cw}x${ch}`;
  let d = houseDepths.get(key);
  if (d === undefined) {
    let most = 0;
    for (let v = 0; v < HOUSE_ROOFS.length; v++) for (let s = 0; s < 6; s++) most = Math.max(most, render(houseModel(cw, ch, v, s * 7919)).depth);
    houseDepths.set(key, (d = most));
  }
  return d;
}
const houseDepths = new Map<string, number>();

/** A house's Angle view art: its pixels with `angledHouseDepth` rows above
 * the lot, at damage `stage`. */
export function angledHouse(cw: number, ch: number, variant: number, seed: number, stage = 0): Render {
  const key = `house:${cw}x${ch}:${variant}:${seed}:${stage}`;
  let r = cache.get(key);
  if (!r) {
    const base = render(houseModel(cw, ch, variant, seed), angledHouseDepth(cw, ch));
    r = stage ? damaged(base, stage, seed) : base;
    if (cache.size > 600) cache.clear();
    cache.set(key, r);
  }
  return r;
}

/** The keep on its three cells: a great tower under a hipped slate roof
 * with battlements, a low front curtain with the gate between two round
 * corner towers under cones, the courtyard between. */
function keepModel(): Model {
  const w = 3 * ART, m = new Model(w, w, Z_MAX), x0 = 1, x1 = w - 2, y0 = 1, y1 = w - 2, cx = w / 2;
  const tower = m.surface(stone(R.stone, onRow(13, decors(window(Math.floor(cx) - 1, 11, 0x1a1418), slit(5, 6), slit(w - 6, 6))), 31));
  walls(m, x0 + 2, y0, x1 - 2, 13, H.keepTower - 6, tower);
  battlements(m, x0 + 2, y0, x1 - 2, 13, H.keepTower - 6, tower);
  hipRoof(m, x0 + 4, y0 + 2, x1 - 4, 11, H.keepTower - 5, roofOf(m, R.slate, "slate"));
  ground(m, x0, 14, x1, y1, m.surface(earth(R.dirt, 3), true));
  const curtain = m.surface(stone(R.stone, onRow(y1, decors(door(cx, 0, 5, 6))), 37));
  walls(m, x0, y1 - 2, x1, y1, H.keep - 2, curtain);
  battlements(m, x0, y1 - 2, x1, y1, H.keep - 2, curtain);
  for (let z = 0; z <= H.keep - 2; z++) for (let x = x0 + 3; x <= x1 - 3; x++) if (z < 6 && Math.abs(x + 0.5 - cx) < 2.5) m.set(x, y1 - 2, z, 0), m.set(x, y1 - 1, z, 0);
  for (const tx of [x0 + 2.5, x1 - 1.5]) {
    const ts = m.surface(rounded(R.stone, tx, 3));
    cylinder(m, tx, y1 - 1.5, 3, 0, H.keep + 2, ts);
    cone(m, tx, y1 - 1.5, 3.8, H.keep + 3, m.surface(roofing(R.slate, "slate", (x) => (x + 0.5 < tx ? "W" : "E"))), 2);
  }
  return m;
}

/** The keep's Angle view art at damage `stage`. */
export function angledKeep(stage = 0): Render {
  const key = `keep:${stage}`;
  let r = cache.get(key);
  if (!r) {
    const base = (keepBase ??= render(keepModel()));
    r = stage ? damaged(base, stage, 77) : base;
    cache.set(key, r);
  }
  return r;
}
let keepBase: Render | null = null;
