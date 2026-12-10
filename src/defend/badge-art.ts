/** Building badges: each placeable building's crest as a square badge drawn
 * at half the board's pixel scale (two fine pixels to an art pixel), a dark
 * field in the building's colours inside a gold border two fine pixels
 * thick, with the building's own symbol on it. The symbol is the building
 * kind's, or, on a building with several branches of its own (the Hero
 * hall, the Sniper lodge, the Gatling nest, monster bait, spikes), its
 * branch's: another branch is another symbol and field. The rank it has
 * climbed on that branch (I to III) sets rubies into the border's foot, and
 * at III gold corner studs, so the badge stays the same but plainly further
 * on. No outline in the pixels: the loader rings the badge in ink.
 * Pure; the symbols are drawn from shapes so they stay crisp at any size. */
import { rgba } from "./damage-art.ts";
import { ART_NAMES, artOverride } from "./art-overrides.ts";
import { ICON_ROWS } from "./icon-rows.ts";

/** Draw the older round crests (`tower-art.ts`'s `crestPixels`) on yarded
 * halls in place of badges: kept as a fallback. */
export const LEGACY_CRESTS = false;

/** A badge's side, in fine pixels (half an art pixel each): even, so it
 * sits centred on any lot, a whole number of art pixels (ten) too. */
export const BADGE_PX = 20;
/** A badge's side in art pixels. */
export const BADGE_ART = BADGE_PX / 2;
/** The gold border's width, in fine pixels. */
const RIM = 2;
/** The symbol's square, inside the border. */
const N = BADGE_PX - 2 * RIM;

/** A colour ramp: dark, mid, light. */
type Ramp = readonly [number, number, number];
const R = {
  steel: [0x6c7480, 0xaab2be, 0xeef2f6],
  iron: [0x34343a, 0x55555c, 0x8a8a92],
  gold: [0x9a6e22, 0xe0b040, 0xfff0a8],
  brass: [0x8a5a1e, 0xc89040, 0xf0c878],
  wood: [0x5a3a1e, 0x8e6238, 0xc49260],
  red: [0x8e2620, 0xd23c30, 0xff8070],
  blood: [0x5a0e12, 0xa01822, 0xe04048],
  fire: [0xc8401a, 0xf09030, 0xfff0a0],
  ember: [0x7a2a10, 0xd8602a, 0xffb060],
  ice: [0x4a8ac8, 0x9ad0f4, 0xf0fcff],
  green: [0x2e6a24, 0x58a83a, 0xb4ec78],
  venom: [0x3a7a1a, 0x8ad83a, 0xe0ff98],
  purple: [0x4e3478, 0x8a62d0, 0xd0b4ff],
  violet: [0x6a2a8e, 0xb060e0, 0xf0c0ff],
  bone: [0x9a907a, 0xd8d0b8, 0xfaf6e8],
  skin: [0xa8683e, 0xe0a878, 0xfcd8b0],
  white: [0xa8a8b4, 0xe4e4ec, 0xffffff],
  storm: [0xb09018, 0xf8e040, 0xffffd0],
  teal: [0x1e7a78, 0x3ac8c0, 0xb0fff4],
  cloth: [0x2a2438, 0x4a4060, 0x7a6e98],
  stone: [0x5c6066, 0x8e9298, 0xc4c8cc],
  brick: [0x6a2a1c, 0xa4442c, 0xd8744c],
  meat: [0x8a2a2a, 0xc85a4a, 0xf0a090],
  sky: [0x3a6ab8, 0x6aa0e8, 0xc0e0ff],
  black: [0x0a0a0c, 0x101014, 0x202024],
  void: [0x08060c, 0x0c0a12, 0x14101c],
} as const satisfies Record<string, Ramp>;

/** A shape over the symbol's square: whether the fine pixel whose centre is
 * (x, y) is in it (0 to `N` both ways). */
type Shape = (x: number, y: number) => boolean;
/** One layer of a symbol: a shape in a ramp; later layers cover earlier. */
type Layer = { s: Shape; r: Ramp; flat?: boolean };

const rect = (x0: number, y0: number, x1: number, y1: number): Shape => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const disc = (cx: number, cy: number, r: number): Shape => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const ring = (cx: number, cy: number, r0: number, r1: number): Shape => (x, y) => { const d = Math.hypot(x - cx, y - cy); return d >= r0 && d <= r1; };
/** A stroke from (x0, y0) to (x1, y1), `w` wide. */
const line = (x0: number, y0: number, x1: number, y1: number, w = 1.2): Shape => (x, y) => {
  const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) <= w / 2;
};
/** A filled polygon through `pts` ([x, y] pairs). */
const poly = (...pts: number[][]): Shape => (x, y) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const or = (...s: Shape[]): Shape => (x, y) => s.some((f) => f(x, y));
const minus = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && !b(x, y);
/** An arc of a ring from angle `a0` to `a1` (radians, 0 east, clockwise as y runs down). */
const arc = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): Shape => (x, y) => {
  if (!ring(cx, cy, r0, r1)(x, y)) return false;
  let a = Math.atan2(y - cy, x - cx);
  while (a < a0) a += Math.PI * 2;
  return a <= a1;
};
/** `s` mirrored about the symbol's centre column. */
const mirror = (s: Shape): Shape => (x, y) => s(N - x, y);
/** A five-pointed star centred at (cx, cy). */
const star = (cx: number, cy: number, r: number, inner = 0.45) =>
  poly(...Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * inner : r; return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; }));
/** A flame rising from (cx, base), `h` tall and `w` wide. */
const flame = (cx: number, base: number, w: number, h: number) =>
  poly([cx - w / 2, base - h * 0.35], [cx - w * 0.15, base - h * 0.75], [cx, base - h], [cx + w * 0.2, base - h * 0.6], [cx + w / 2, base - h * 0.4], [cx + w * 0.35, base], [cx - w * 0.35, base]);
/** A lightning bolt from the top right down to the bottom left. */
const bolt = (dx = 0, dy = 0, k = 1) => poly([9.5 * k + dx, 0.8 + dy], [3.5 * k + dx, 8.8 * k + dy], [7.6 * k + dx, 8.4 * k + dy], [5.2 * k + dx, 15.2 * k + dy], [12.6 * k + dx, 6.2 * k + dy], [8.6 * k + dx, 6.6 * k + dy]);
/** A sword pointing up, its blade from y0 to the guard at gy, centred at cx. */
const sword = (cx: number, y0: number, gy: number, y1: number, ramp: Ramp = R.steel): Layer[] => [
  { s: poly([cx, y0], [cx + 1.2, y0 + 1.6], [cx + 1.2, gy], [cx - 1.2, gy], [cx - 1.2, y0 + 1.6]), r: ramp },
  { s: rect(cx - 3.5, gy, cx + 3.5, gy + 1.6), r: R.gold },
  { s: rect(cx - 0.8, gy + 1.6, cx + 0.8, y1 - 1.4), r: R.wood },
  { s: disc(cx, y1 - 0.8, 1.2), r: R.gold },
];
/** A spear pointing up along cx with its head from y0. */
const spear = (cx: number, y0: number, y1: number, head: Ramp = R.steel): Layer[] => [
  { s: rect(cx - 0.6, y0 + 4, cx + 0.6, y1), r: R.wood },
  { s: poly([cx, y0], [cx + 2, y0 + 3], [cx, y0 + 5.4], [cx - 2, y0 + 3]), r: head },
];
/** An arrow from (x0, y0) to its head at (x1, y1). */
const arrow = (x0: number, y0: number, x1: number, y1: number, head: Ramp = R.steel, shaft: Ramp = R.wood): Layer[] => {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, px = -uy, py = ux;
  const bx = x1 - ux * 3, by = y1 - uy * 3;
  return [
    { s: line(x0 + ux * 2, y0 + uy * 2, bx, by, 1.1), r: shaft },
    { s: or(line(x0, y0, x0 + ux * 3 + px * 1.6, y0 + uy * 3 + py * 1.6, 1.2), line(x0, y0, x0 + ux * 3 - px * 1.6, y0 + uy * 3 - py * 1.6, 1.2)), r: R.white },
    { s: poly([x1, y1], [bx + px * 1.9, by + py * 1.9], [bx - px * 1.9, by - py * 1.9]), r: head },
  ];
};

/** A badge's design: its field and its symbol's layers. */
type Design = { field: number; layers: Layer[] };
const D = (field: number, ...layers: (Layer | Layer[])[]): Design => ({ field, layers: layers.flat() });
const L = (s: Shape, r: Ramp, flat = false): Layer => ({ s, r, flat });

// The fields: dark, each in its building's colours.
const F = {
  navy: 0x18234a, red: 0x4a1216, green: 0x15361c, purple: 0x2c1848, brown: 0x3a2414, coal: 0x1e2024,
  teal: 0x0f3a3a, night: 0x160e22, ochre: 0x46320e, slate: 0x22303c, crimson: 0x3c0812, ice: 0x12304e,
  forest: 0x1c2e12, sky: 0x1a3058, plum: 0x3a1230, rust: 0x40200c, moss: 0x26341a, ink: 0x101418,
};

/** Every badge: by kind, or `kind.path` for a branch of a building with
 * several. */
const DESIGNS: Record<string, Design> = {
  // ── The realm ──
  keep: D(F.navy, L(or(rect(3, 5, 13, 15), rect(2, 2, 4, 6), rect(7, 2, 9, 6), rect(12, 2, 14, 6)), R.stone), L(rect(6.5, 10, 9.5, 15), R.iron), L(rect(7.5, 0.5, 8.5, 3), R.wood), L(poly([8.5, 0.5], [12, 1.5], [8.5, 2.6]), R.red)),
  mine: D(F.brown, L(line(3, 14.5, 11.2, 4.8, 1.6), R.wood), L(arc(4, 13, 11, 12.6, -1.34, -0.33), R.steel), L(disc(12.5, 12.5, 2.3), R.gold), L(disc(11.8, 11.8, 0.7), R.white, true)),
  library: D(F.purple, L(poly([1.5, 4], [8, 6], [8, 14], [1.5, 12]), R.bone), L(poly([14.5, 4], [8, 6], [8, 14], [14.5, 12]), R.white), L(rect(7.6, 5.5, 8.4, 14), R.wood), L(or(rect(3, 7, 6.5, 7.6), rect(3, 9, 6.5, 9.6), rect(9.5, 7, 13, 7.6), rect(9.5, 9, 13, 9.6)), R.cloth, true), L(line(11, 1, 13, 5, 1), R.red)),
  repairShop: D(F.slate, L(or(rect(1, 10, 7, 14), rect(8, 10, 15, 14), rect(4, 6, 11, 9.6)), R.brick), L(line(5, 2, 12, 9, 1.4), R.wood), L(poly([9.5, 1], [14.5, 1], [14.5, 4.5], [12.5, 4.5], [9.5, 3.5]), R.iron)),
  wallBlock: D(F.slate, L(or(rect(1, 3, 7, 6.5), rect(8, 3, 15, 6.5), rect(1, 7.5, 3.5, 11), rect(4.5, 7.5, 11.5, 11), rect(12.5, 7.5, 15, 11), rect(1, 12, 7, 15), rect(8, 12, 15, 15)), R.stone)),
  cityGate: D(F.brown, L(minus(or(rect(1.5, 5, 14.5, 15), disc(8, 6, 6.5)), rect(-1, 15.1, 17, 20)), R.stone), L(minus(or(rect(4, 7, 12, 15), disc(8, 7, 4)), rect(-1, 15.1, 17, 20)), R.wood), L(or(rect(5.6, 3, 6.4, 15), rect(9.6, 3, 10.4, 15), rect(3.5, 9, 12.5, 9.8), rect(3.5, 12, 12.5, 12.8)), R.iron)),
  wallSpikes: D(F.rust, L(or(poly([2, 14], [4, 3], [6, 14]), poly([6, 14], [8, 1.5], [10, 14]), poly([10, 14], [12, 3], [14, 14])), R.wood), L(or(poly([3.2, 7], [4, 3], [4.8, 7]), poly([7.2, 5.5], [8, 1.5], [8.8, 5.5]), poly([11.2, 7], [12, 3], [12.8, 7])), R.steel), L(rect(1, 11.5, 15, 13), R.iron)),
  "wallSpikes.blastStakes": D(F.red, L(star(8, 6.5, 6.5, 0.5), R.fire), L(disc(8, 6.5, 2.4), R.storm), L(or(poly([3, 15], [5, 9], [7, 15]), poly([9, 15], [11, 9], [13, 15])), R.wood)),
  "wallSpikes.springStakes": D(F.moss, L(or(line(4, 14.5, 12, 12.5, 1.2), line(12, 12.5, 4, 10.5, 1.2), line(4, 10.5, 12, 8.5, 1.2), line(12, 8.5, 4, 6.5, 1.2), line(4, 6.5, 8, 5.5, 1.2)), R.steel), L(rect(6.8, 3.5, 9.2, 5.6), R.wood), L(poly([5.6, 3.8], [8, 0.3], [10.4, 3.8]), R.steel), L(rect(2, 14.5, 14, 15.8), R.iron)),
  "wallSpikes.rimeStakes": D(F.ice, L(or(poly([3, 15], [5, 4], [7, 15]), poly([9, 15], [11, 2], [13, 15])), R.ice), L(or(line(8, 1, 8, 7, 0.9), line(5, 4, 11, 4, 0.9), line(6, 2, 10, 6, 0.9), line(10, 2, 6, 6, 0.9)), R.white)),
  wallBallista: D(F.slate, L(arc(8, 12, 6, 7.4, Math.PI * 1.05, Math.PI * 1.95), R.wood), L(or(line(1.5, 11, 8, 13.5, 0.8), line(14.5, 11, 8, 13.5, 0.8)), R.bone), arrow(8, 15, 8, 1, R.steel, R.wood)),
  monsterBait: D(F.brown, L(line(4, 12, 11, 5, 2.2), R.bone), L(or(disc(3, 12, 1.4), disc(4.5, 13.5, 1.4)), R.bone), L(or(disc(10, 6, 4.2), disc(12, 4, 2.6)), R.meat), L(disc(11, 5, 1.4), R.bone)),
  "monsterBait.oilSoaked": D(F.ink, L(poly([8, 1], [12.5, 9], [12, 12.5], [8, 14.5], [4, 12.5], [3.5, 9]), R.iron), L(disc(6.5, 9.5, 1.3), R.stone), L(flame(12.5, 6, 4, 6), R.fire)),
  "monsterBait.fortified": D(F.slate, L(or(disc(8, 8.5, 4.4)), R.meat), L(or(rect(2, 2, 3, 15), rect(6, 2, 7, 15), rect(9.6, 2, 10.6, 15), rect(13.4, 2, 14.4, 15)), R.iron), L(or(rect(1.5, 1.5, 15, 3), rect(1.5, 13.5, 15, 15)), R.wood)),

  // ── The melee line ──
  meleeGuild: D(F.brown, L(or(rect(3, 4, 13, 11), disc(4.5, 4.5, 1.5), disc(7, 3.6, 1.5), disc(9.5, 3.6, 1.5), disc(12, 4.5, 1.5)), R.skin), L(or(rect(5.7, 3, 6.1, 7), rect(8.2, 2.6, 8.6, 7), rect(10.7, 3, 11.1, 7)), R.skin, true), L(poly([2.5, 7], [8, 7.5], [8, 9.4], [2.5, 9.6]), R.skin), L(rect(5, 11, 11.5, 15), R.red)),
  barracks: D(F.red, L(disc(8, 8, 6.8), R.sky), L(ring(8, 8, 5.6, 6.8), R.steel), L(disc(8, 8, 1.6), R.gold), L(or(line(2, 2, 14, 14, 1.4), line(14, 2, 2, 14, 1.4)), R.steel)),
  chapterHouse: D(F.navy, L(poly([2, 1.5], [14, 1.5], [14, 8], [8, 15], [2, 8]), R.white), L(or(rect(6.8, 3, 9.2, 13), rect(3.5, 5.5, 12.5, 7.6)), R.red)),
  berserkerLodge: D(F.crimson, L(rect(7.4, 1, 8.6, 15), R.wood), L(or(poly([7.4, 2.5], [2, 0.8], [1, 6], [2, 10.5], [7.4, 8]), poly([8.6, 2.5], [14, 0.8], [15, 6], [14, 10.5], [8.6, 8])), R.steel), L(or(line(2, 1, 2, 10, 0.8), line(14, 1, 14, 10, 0.8)), R.white, true), L(disc(8, 12.5, 0.9), R.blood)),
  halberdYard: D(F.green, L(rect(7.5, 3, 8.5, 15.5), R.wood), L(poly([8.5, 3.5], [14, 2.5], [14.5, 6], [13, 9], [8.5, 8]), R.steel), L(poly([7.5, 5], [4, 6], [7.5, 7.5]), R.steel), L(poly([8, 0.2], [9, 3.4], [7, 3.4]), R.steel)),
  heroHall: D(F.ochre, L(poly([3, 5], [5, 1.5], [6.5, 4], [8, 0.8], [9.5, 4], [11, 1.5], [13, 5], [13, 7], [3, 7]), R.gold), L(or(disc(5, 1.8, 0.8), disc(8, 1, 0.8), disc(11, 1.8, 0.8)), R.red), sword(8, 7.5, 12, 16)),
  "heroHall.whirlwind": D(F.sky, L(or(arc(8, 8, 4, 6.5, -Math.PI, -Math.PI * 0.35), arc(8, 8, 4, 6.5, -Math.PI * 0.35 + 0.4, Math.PI * 0.3), arc(8, 8, 4, 6.5, Math.PI * 0.3 + 0.4, Math.PI * 0.95)), R.steel), L(disc(8, 8, 2), R.gold), L(or(arc(8, 8, 6.8, 7.6, -Math.PI * 0.9, -Math.PI * 0.6), arc(8, 8, 6.8, 7.6, Math.PI * 0.1, Math.PI * 0.4)), R.white)),
  "heroHall.bladeDance": D(F.teal, L(or(arc(15, 15, 11.6, 13.2, -Math.PI * 0.93, -Math.PI * 0.56), mirror(arc(15, 15, 11.6, 13.2, -Math.PI * 0.93, -Math.PI * 0.56))), R.steel), L(or(line(1.5, 10.5, 4.5, 13, 1.2), line(14.5, 10.5, 11.5, 13, 1.2)), R.gold), L(or(line(2.5, 13, 1, 15, 1.2), line(13.5, 13, 15, 15, 1.2)), R.wood)),
  "heroHall.legend": D(F.navy, L(or(arc(8, 8, 5.6, 7.2, Math.PI * 0.6, Math.PI * 1.45), arc(8, 8, 5.6, 7.2, -Math.PI * 0.45, Math.PI * 0.4)), R.green), L(star(8, 8, 4.6), R.gold)),
  assassinDen: D(F.coal, L(poly([8, 0.5], [9.5, 3], [9.5, 10], [6.5, 10], [6.5, 3]), R.steel), L(rect(3.5, 10, 12.5, 11.6), R.gold), L(rect(7.2, 11.6, 8.8, 14), R.cloth), L(disc(8, 14.6, 1.2), R.gold)),
  bloodHall: D(F.crimson, L(poly([5, 0.5], [6.4, 3], [6.4, 9], [3.6, 9], [3.6, 3]), R.steel), L(or(rect(4.2, 2, 5.8, 8)), R.blood, true), L(rect(1.5, 9, 8.5, 10.4), R.gold), L(rect(4.3, 10.4, 5.7, 13.5), R.cloth), L(or(poly([11.5, 3], [13.5, 7], [12.8, 8.6], [11.5, 9], [10.2, 8.6], [9.5, 7]), poly([11, 10.5], [12.4, 13], [11, 14.5], [9.6, 13])), R.blood)),
  veilHouse: D(F.night, L(poly([8, 0.5], [13.5, 6], [14.5, 15.5], [1.5, 15.5], [2.5, 6]), R.cloth), L(or(disc(8, 8.5, 3.8), rect(4.2, 8.5, 11.8, 15.5)), R.void, true), L(or(rect(5.6, 8, 6.8, 9), rect(9.2, 8, 10.4, 9)), R.violet, true)),
  poisonDen: D(F.forest, L(or(disc(8, 10.5, 4.6), rect(6.6, 2.5, 9.4, 7)), R.white), L(rect(6, 0.8, 10, 2.6), R.wood), L(minus(disc(8, 10.5, 3.6), rect(0, 0, 16, 8.6)), R.venom), L(or(disc(6.5, 11, 0.6), disc(9.5, 12.5, 0.6)), R.white, true)),
  shadow: D(F.ink, L(minus(disc(8, 8, 6.6), disc(10.6, 6.4, 5.6)), R.purple), L(poly([8, 7], [13.5, 9.5], [8, 12], [2.5, 9.5]), R.white), L(disc(8, 9.5, 1.6), R.violet)),
  spearHall: D(F.teal, spear(8, 0.5, 15.5), L(or(poly([6.6, 6], [4.5, 9], [6.6, 8.5]), poly([9.4, 6], [11.5, 9], [9.4, 8.5])), R.red)),
  phalanx: D(F.slate, L(rect(3, 2, 13, 15), R.red), L(ring(8, 8.5, 2.2, 3.2), R.gold), L(or(rect(3, 2, 13, 3), rect(3, 14, 13, 15), rect(3, 2, 4, 15), rect(12, 2, 13, 15)), R.gold), spear(14.5, 0.2, 15.8)),
  javelinCamp: D(F.ochre, arrow(3, 15, 4, 2), arrow(8, 15.5, 8, 0.5), arrow(13, 15, 12, 2), L(rect(2.5, 10, 13.5, 11.4), R.red)),
  lancerStable: D(F.navy, L(poly([4, 15], [4.5, 8], [6, 4], [8.5, 1.5], [9.5, 0.6], [10, 2.4], [13.5, 6.5], [14, 9], [12, 9.5], [10, 8], [8.5, 15]), R.wood), L(or(poly([6, 4], [3.5, 5.5], [4.5, 8.5]), rect(5, 3, 6, 15)), R.cloth), L(disc(10, 4.5, 0.8), R.iron, true), L(line(8, 7, 12.6, 8.6, 0.8), R.iron)),
  valkyriePalace: D(F.sky, L(or(poly([8, 4.5], [1, 1], [0.5, 4], [2.5, 7], [7, 8.5]), poly([8, 4.5], [15, 1], [15.5, 4], [13.5, 7], [9, 8.5])), R.white), L(or(disc(8, 10, 4.5)), R.steel), L(minus(rect(3.5, 10, 12.5, 15), disc(8, 15, 2.8)), R.steel), L(rect(6.5, 10.8, 9.5, 11.8), R.iron, true)),

  // ── The ranged line ──
  rangedGuild: D(F.green, L(arc(3, 8, 7, 8.4, -Math.PI * 0.45, Math.PI * 0.45), R.wood), L(line(5.6, 1.4, 5.6, 14.6, 0.6), R.bone, true), arrow(4, 8, 15, 8)),
  archerBarracks: D(F.forest, L(poly([4, 6], [11, 6], [12.5, 15], [2.5, 15]), R.brick), L(rect(3.5, 5, 11.5, 7), R.wood), arrow(5, 6, 3, 0.5), arrow(7.5, 6, 7.5, 0.3), arrow(10, 6, 12, 0.5)),
  rangerLodge: D(F.forest, L(or(poly([8, 0.5], [13, 7], [3, 7]), poly([8, 4], [14.5, 12], [1.5, 12])), R.green), L(rect(7, 12, 9, 15.5), R.wood), arrow(1, 15, 14, 2, R.steel, R.wood)),
  skirmishCamp: D(F.ochre, arrow(2, 14, 13.5, 2.5), arrow(14, 14, 2.5, 2.5), L(disc(8, 8.3, 1.8), R.red)),
  skyrangerLodge: D(F.sky, L(poly([1, 10], [4, 4], [9, 1.5], [15, 1], [12, 4], [14.5, 5], [11, 7.5], [13, 9], [8, 10.5]), R.white), L(or(line(3, 10, 10, 4, 0.8)), R.bone, true), arrow(2, 15, 14, 11, R.gold)),
  sniperLodge: D(F.coal, L(ring(8, 8, 5.2, 6.4), R.steel), L(or(rect(7.5, 0.5, 8.5, 5), rect(7.5, 11, 8.5, 15.5), rect(0.5, 7.5, 5, 8.5), rect(11, 7.5, 15.5, 8.5)), R.steel), L(disc(8, 8, 1.2), R.red)),
  "sniperLodge.marksmen": D(F.green, L(disc(8, 8, 7), R.white), L(ring(8, 8, 3.6, 5.4), R.red), L(disc(8, 8, 2), R.red), arrow(16, 0.5, 8.8, 7.2, R.steel, R.wood)),
  "sniperLodge.ricochet": D(F.slate, L(or(line(1, 14, 5, 3, 1), line(5, 3, 10, 13, 1), line(10, 13, 13.5, 4, 1)), R.ice, true), L(or(rect(4, 2, 6, 4), rect(9, 12, 11, 14)), R.storm), L(poly([13.5, 1], [15.5, 5], [12, 5]), R.brass)),
  "sniperLodge.suppressors": D(F.night, L(rect(0.5, 6, 9, 10), R.iron), L(rect(9, 5, 15.5, 11), R.cloth), L(or(rect(10.5, 5, 11.2, 11), rect(12.8, 5, 13.5, 11)), R.iron, true), L(or(disc(3, 3, 0.8), disc(5.5, 2, 0.6), disc(4, 13.5, 0.7)), R.steel)),
  "sniperLodge.deadeye": D(F.plum, L(poly([0.5, 8], [5, 3.5], [11, 3.5], [15.5, 8], [11, 12.5], [5, 12.5]), R.white), L(disc(8, 8, 3.4), R.sky), L(disc(8, 8, 1.6), R.black, true), L(or(rect(7.6, 0, 8.4, 2.6), rect(7.6, 13.4, 8.4, 16)), R.red, true)),
  "sniperLodge.piercing": D(F.rust, L(rect(6, 1.5, 10, 14.5), R.iron), L(rect(6.8, 6.6, 9.2, 9.4), R.black, true), L(poly([0.5, 7], [12, 7], [15.5, 8], [12, 9], [0.5, 9]), R.brass)),
  gunHall: D(F.brown, L(or(rect(1, 4, 13, 6.8), rect(11.5, 3, 14, 7.5)), R.iron), L(poly([8, 6.8], [12.8, 6.8], [14, 14.5], [10.5, 14.5], [9.5, 9.5]), R.wood), L(line(9, 7, 8.5, 10, 0.7), R.brass, true), L(or(disc(3, 2, 0.8), disc(1.5, 3.4, 0.6)), R.stone)),
  musketHall: D(F.navy, L(or(line(2, 15, 13, 2, 1.5), line(14, 15, 3, 2, 1.5)), R.iron), L(or(line(2, 15, 6.5, 9.7, 2.6), line(14, 15, 9.5, 9.7, 2.6)), R.wood), L(or(disc(12.8, 2.2, 0.9), disc(3.2, 2.2, 0.9)), R.steel), L(rect(7, 5.5, 9, 11.5), R.red)),
  gunNest: D(F.slate, L(rect(1, 5, 12, 7.4), R.iron), L(rect(9, 4, 13, 9), R.iron), L(or(rect(2, 5, 2.5, 7.4), rect(4, 5, 4.5, 7.4), rect(6, 5, 6.5, 7.4)), R.steel, true), L(or(line(11, 9, 6, 15.5, 1), line(11, 9, 11, 15.5, 1), line(11, 9, 15.5, 15.5, 1)), R.wood), L(or(...[0, 1, 2, 3].map((i) => rect(13.5, 4 + i * 1.6, 15, 4.9 + i * 1.6))), R.brass)),
  gatlingNest: D(F.coal, L(disc(8, 8, 6.8), R.iron), ...[0, 1, 2, 3, 4, 5].map((i) => L(disc(8 + Math.cos((i * Math.PI) / 3) * 4, 8 + Math.sin((i * Math.PI) / 3) * 4, 1.7), R.steel)), L(disc(8, 8, 1.4), R.brass)),
  "gatlingNest.gunShield": D(F.slate, L(or(...[0, 1, 2].map((i) => rect(9, 3.5 + i * 2.5, 15.5, 4.8 + i * 2.5))), R.iron), L(poly([1.5, 1], [10, 1], [10, 15], [1.5, 15]), R.steel), L(or(disc(3.5, 3, 0.7), disc(8, 3, 0.7), disc(3.5, 13, 0.7), disc(8, 13, 0.7)), R.iron), L(rect(4.5, 6.5, 7, 9.5), R.iron)),
  "gatlingNest.overdrive": D(F.red, L(or(...[0, 1, 2].map((i) => rect(1, 4 + i * 3, 12, 5.8 + i * 3))), R.ember), L(rect(10, 3, 13, 12.5), R.iron), L(flame(13.5, 15, 4.5, 8), R.fire), L(or(...[0, 1, 2].map((i) => rect(0.5, 4.5 + i * 3, 2, 5.3 + i * 3))), R.storm)),
  "gatlingNest.stoppingPower": D(F.rust, L(or(rect(4.5, 6, 11.5, 15), disc(8, 6, 3.5)), R.brass), L(minus(disc(8, 5.5, 3.5), rect(0, 7, 16, 16)), R.steel), L(rect(4, 12.5, 12, 15), R.iron), L(or(line(1, 2, 3.5, 3.5, 0.8), line(15, 2, 12.5, 3.5, 0.8), line(1, 8, 3, 8, 0.8), line(15, 8, 13, 8, 0.8)), R.storm)),
  rocketBattery: D(F.red, L(poly([8, 0.5], [10.5, 4], [10.5, 10.5], [5.5, 10.5], [5.5, 4]), R.white), L(rect(5.5, 5.5, 10.5, 6.6), R.red), L(or(poly([5.5, 8], [3, 11.5], [5.5, 11]), poly([10.5, 8], [13, 11.5], [10.5, 11])), R.red), L(flame(8, 16, 5, 5.5), R.fire)),
  revolutionary: D(F.crimson, L(rect(2.5, 1, 3.6, 15.5), R.wood), L(poly([3.6, 1.5], [15, 2.5], [13, 6], [15, 9.5], [3.6, 9]), R.red), L(star(8.5, 5.4, 2.6), R.gold)),

  // ── The magic line ──
  mageGuild: D(F.purple, L(ring(8, 8, 6, 7.2), R.gold), L(star(8, 8, 5.2, 0.42), R.violet), L(disc(8, 8, 1.4), R.white)),
  infernoHall: D(F.red, L(flame(8, 15.5, 13, 15), R.fire), L(flame(8, 15.5, 6, 8), R.storm)),
  cinderHall: D(F.coal, L(or(poly([2, 15], [4, 10.5], [8, 9], [12, 10.5], [14, 15])), R.iron), L(or(disc(5.5, 12.5, 1.5), disc(9.5, 11.6, 1.6), disc(11.8, 13.6, 1.2)), R.ember), L(or(disc(4, 6, 1), disc(8, 3, 1.2), disc(11.5, 6.5, 0.9), disc(13.5, 2, 0.7), disc(2, 2, 0.7)), R.fire)),
  stormHall: D(F.navy, L(or(disc(5, 5, 3.2), disc(9, 4, 3.8), disc(12, 6, 2.8), rect(3, 5, 13, 8.5)), R.stone), L(bolt(1, 4, 0.75), R.storm)),
  // ── The towers ──
  watchTower: D(F.slate, L(poly([0.5, 8], [5, 3.5], [11, 3.5], [15.5, 8], [11, 12.5], [5, 12.5]), R.bone), L(disc(8, 8, 3.4), R.brass), L(disc(8, 8, 1.6), R.black, true), L(disc(7, 7, 0.7), R.white, true)),
  archerTower: D(F.green, arrow(2, 14, 14, 2)),
  brazierTower: D(F.red, arrow(1.5, 15, 12, 4.5, R.steel, R.wood), L(flame(12.5, 7.5, 6.5, 7.5), R.fire)),
  hawkTower: D(F.navy, L(poly([3, 15], [3, 7], [5, 3], [9, 1.5], [12.5, 3], [14.5, 6], [12, 6.5], [11, 8.5], [8, 10], [7.5, 15]), R.wood), L(poly([12.5, 3], [15, 5.5], [13.5, 8], [12, 6.5]), R.gold), L(disc(10, 4.5, 0.9), R.black, true), L(poly([5, 8], [9, 10], [7.5, 15], [3, 15]), R.bone)),
  wispTower: D(F.teal, L(poly([1, 15], [5, 9], [9, 8], [6, 11]), R.teal), L(disc(10, 6, 4.5), R.teal), L(disc(10, 6, 2.6), R.white), L(or(disc(3, 3, 0.7), disc(14, 13, 0.7), disc(5, 6, 0.5)), R.white)),
  chronoTower: D(F.navy, L(or(rect(3, 0.5, 13, 2), rect(3, 14, 13, 15.5)), R.wood), L(or(poly([4, 2], [12, 2], [8.8, 8], [12, 14], [4, 14], [7.2, 8])), R.ice), L(or(poly([5.5, 3.5], [10.5, 3.5], [8, 7]), poly([8, 10.5], [11, 13.5], [5, 13.5])), R.gold)),
  cannonTower: D(F.coal, L(or(disc(4.5, 12, 3), disc(11.5, 12, 3), disc(8, 6, 3)), R.iron), L(or(disc(3.5, 11, 0.8), disc(10.5, 11, 0.8), disc(7, 5, 0.8)), R.steel, true)),
  batteryTower: D(F.brown, L(or(...[0, 1, 2].map((i) => poly([2 + i * 4.6, 15], [1.2 + i * 4.6, 3], [4.8 + i * 4.6, 3], [4 + i * 4.6, 15]))), R.iron), L(or(...[0, 1, 2].map((i) => rect(1 + i * 4.6, 2, 5 + i * 4.6, 3.6))), R.brass), L(rect(0.5, 12, 15.5, 14), R.wood)),
  mortarTower: D(F.slate, L(poly([3, 15], [4.5, 9.5], [11.5, 9.5], [13, 15]), R.iron), L(rect(4, 8.6, 12, 10), R.brass), L(disc(8, 4.5, 3.2), R.iron), L(line(10, 2, 12.5, 0.4, 0.8), R.wood), L(disc(13, 0.6, 1), R.fire)),
  minelayerTower: D(F.ochre, L(minus(disc(8, 10, 5.6), rect(0, 11.5, 16, 16)), R.iron), L(rect(2, 11, 14, 13), R.iron), L(or(rect(7.5, 2, 8.5, 5), line(3, 6, 4.5, 7.5, 1), line(13, 6, 11.5, 7.5, 1)), R.steel), L(disc(8, 8.5, 1.3), R.red)),
  nanoTower: D(F.teal, L(minus(or(disc(8, 8, 5.6), ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => disc(8 + Math.cos((i * Math.PI) / 4) * 6.2, 8 + Math.sin((i * Math.PI) / 4) * 6.2, 1.4))), disc(8, 8, 2.4)), R.steel), L(or(line(8, 8, 8, 8, 0.1)), R.teal), L(disc(8, 8, 1.2), R.teal)),
  wizardTower: D(F.purple, L(poly([8, 0.5], [12, 11], [4, 11]), R.purple), L(poly([1, 13.5], [4, 11], [12, 11], [15, 13.5], [12, 14.5], [4, 14.5]), R.purple), L(star(8.3, 7.4, 2.2), R.gold), L(rect(4.6, 10.4, 11.4, 11.6), R.gold)),
  pyreTower: D(F.red, L(disc(9.5, 10, 4.6), R.fire), L(or(poly([6, 6.5], [0.5, 1.5], [9, 5.5]), poly([10, 5.5], [8.5, 0.5], [13, 5.8]), poly([5.5, 10], [1, 7], [5.8, 13])), R.ember), L(disc(10.5, 9, 2), R.storm)),
  frostTower: D(F.ice, L(or(line(8, 0.5, 8, 15.5, 1.3), line(1.5, 4.2, 14.5, 11.8, 1.3), line(1.5, 11.8, 14.5, 4.2, 1.3)), R.ice), L(or(line(6, 1.5, 8, 3.5, 0.9), line(10, 1.5, 8, 3.5, 0.9), line(6, 14.5, 8, 12.5, 0.9), line(10, 14.5, 8, 12.5, 0.9)), R.white), L(disc(8, 8, 1.4), R.white)),
  stormTower: D(F.night, L(bolt(0, 0, 1), R.storm)),
  sigilTower: D(F.plum, L(ring(8, 8, 6.4, 7.5), R.violet), L(or(...[0, 1, 2].map((i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3, b = a + (2 * Math.PI) / 3; return line(8 + Math.cos(a) * 6.4, 8 + Math.sin(a) * 6.4, 8 + Math.cos(b) * 6.4, 8 + Math.sin(b) * 6.4, 1); })), R.violet), L(ring(8, 8, 2, 3), R.gold)),
  darkKeep: D(F.night, L(or(poly([3, 10], [1.5, 2], [5.5, 7]), poly([13, 10], [14.5, 2], [10.5, 7])), R.bone), L(or(disc(8, 9, 5), rect(5, 9, 11, 15)), R.purple), L(or(poly([5, 8.5], [7.4, 9.5], [5.5, 11]), poly([11, 8.5], [8.6, 9.5], [10.5, 11])), R.violet), L(or(rect(6, 13, 6.8, 15), rect(7.7, 13, 8.5, 15), rect(9.3, 13, 10.1, 15)), R.bone, true)),
};

/** The badge id for `kind` wearing `look` (`PATH_LOOKS`): its branch's
 * own when it has one, else the kind's; null for a kind without one. */
export function badgeId(kind: string, look = ""): string | null {
  if (look && `${kind}.${look}` in DESIGNS) return `${kind}.${look}`;
  return kind in DESIGNS ? kind : null;
}
/** Every badge id. */
export const BADGE_IDS = Object.keys(DESIGNS);

/** The side of a badge's design (its field and symbol) inside the border. */
export const BADGE_DESIGN_PX = N;

/** Badge `id`'s design, `BADGE_DESIGN_PX` square RGBA pixels: its field and
 * symbol flat, like a flag's, each layer one colour with only a faint shade
 * along its lower and right edges; an artist's (`badges/<id>`) if there is
 * one. The border and rank are no part of it (`badgePixels`). */
export function badgeDesignPixels(id: string): Uint32Array {
  const art = artOverride(ART_NAMES.badge(id), N, N);
  if (art) return art;
  const d = DESIGNS[id], out = new Uint32Array(N * N).fill(rgba(d.field));
  const own = new Int16Array(N * N).fill(-1);
  d.layers.forEach((l, i) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (l.s(x + 0.5, y + 0.5)) own[y * N + x] = i; });
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? -1 : own[y * N + x]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = at(x, y);
      if (i < 0) continue;
      const l = d.layers[i], r = l.r;
      const shade = !l.flat && (at(x + 1, y) !== i || at(x, y + 1) !== i) && at(x - 1, y) === i && at(x, y - 1) === i;
      out[y * N + x] = rgba(shade ? mix(r[1], r[0], 0.35) : r[1]);
    }
  return out;
}

/** The badge `id` at `rank` (0 to 3) as `BADGE_PX` square RGBA pixels, no
 * outline: its design (`badgeDesignPixels`) inside a flat gold border two
 * pixels thick, a ruby set in the border's foot per rank climbed and at the
 * last gold studs at the corners. */
export function badgePixels(id: string, rank = 0): Uint32Array {
  const n = BADGE_PX, out = new Uint32Array(n * n), design = badgeDesignPixels(id);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[(y + RIM) * n + x + RIM] = design[y * N + x];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) if (Math.min(x, y, n - 1 - x, n - 1 - y) < RIM) out[y * n + x] = rgba(R.gold[1]);
  const gem = (cx: number, cy: number, c: number) => {
    for (let dy = -2; dy < 2; dy++)
      for (let dx = -2; dx < 2; dx++) {
        if (Math.abs(dx + 0.5) + Math.abs(dy + 0.5) > 2) continue;
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && y >= 0 && x < n && y < n) out[y * n + x] = rgba(c);
      }
  };
  for (let i = 0; i < rank; i++) gem(Math.round(n / 2 + (i - (rank - 1) / 2) * 6), n - 1, 0xd8203a);
  if (rank >= 3) for (const [cx, cy] of [[1, 1], [n - 1, 1], [1, n - 1], [n - 1, n - 1]]) gem(cx, cy, R.gold[2]);
  return out;
}

/** A board icon's side, in fine pixels: the badge's symbol alone, smaller
 * (six art pixels), even so it sits centred on any lot. */
export const ICON_PX = 12;
/** Ramps too dark to read on the board: a symbol drawn in them is cut out. */
const DARK: readonly Ramp[] = [R.black, R.void];

/** Badge `id`'s symbol as the board shows it: `ICON_PX` square RGBA pixels,
 * the symbol's silhouette in one colour (its largest layer's light tone)
 * with no field, border or rank, its dark details cut through, no outline
 * (the loader adds it); hand-drawn rows (`ICON_ROWS`) or an artist's
 * (`icons/<id>`) when there are. */
export function boardIconPixels(id: string): Uint32Array {
  const art = artOverride(ART_NAMES.icon(id), ICON_PX, ICON_PX);
  if (art) return art;
  const d = DESIGNS[id], n = ICON_PX, k = N / n, out = new Uint32Array(n * n);
  const drawn = ICON_ROWS[id];
  const area = d.layers.map(() => 0);
  const own = new Int16Array(n * n).fill(-1);
  d.layers.forEach((l, i) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (l.s((x + 0.5) * k, (y + 0.5) * k)) own[y * n + x] = i;
  });
  own.forEach((i) => { if (i >= 0) area[i]++; });
  let best = -1;
  area.forEach((a, i) => { if (!DARK.includes(d.layers[i].r) && (best < 0 || a > area[best])) best = i; });
  const colour = rgba(drawn?.colour ?? (best < 0 ? 0xe4e4ec : d.layers[best].r[2]));
  if (drawn) {
    drawn.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "#" && x < n && y < n) out[y * n + x] = colour; }));
    return out;
  }
  own.forEach((i, j) => { if (i >= 0 && !DARK.includes(d.layers[i].r)) out[j] = colour; });
  return out;
}

/** `a` and `b` (0xRRGGBB) mixed, `t` of the way to `b`. */
function mix(a: number, b: number, t: number) {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
}

// ── What the board shows ──
/** When buildings wear their icons on the board (the `buildingBadges`
 * setting): while the build menu is open, always, or never. */
export type BadgeMode = "build" | "always" | "never";
let building = false, mode: BadgeMode = "build";
/** Sets what the board's icons show: whether the build menu is open and the
 * player's `mode`. */
export function setBadgeScene(o: { build: boolean; mode?: BadgeMode }) {
  building = o.build;
  mode = o.mode ?? "build";
}
/** Whether buildings wear their icons on the board now. */
export const badgesOnBoard = () => mode === "always" || (mode === "build" && building);
/** How strongly the board's icons show at camera zoom `s` (1 the whole
 * field, zoomed out as far as it goes): faded to `ICON_FAR` there, whole
 * from `ICON_NEAR` in. */
export function iconFade(s: number) {
  return ICON_FAR + (1 - ICON_FAR) * Math.max(0, Math.min(1, (s - 1) / (ICON_NEAR - 1)));
}
/** The icons' strength zoomed out all the way, and the zoom they are whole from. */
export const ICON_FAR = 0.25, ICON_NEAR = 2;
