/** Tiny cows, sheep and goats seen from straight above (`livestock.ts`),
 * on a grid twice as fine as the world's art (`LIVESTOCK_PX` a cell), as
 * the ducks are. Each pose is drawn facing east and turned for the other
 * three ways; the sprites carry no outline, the ring is drawn in code. */
import { ART } from "./art-scale.ts";
import { ART_NAMES, artOverride } from "./art-overrides.ts";
import { OUTLINE, drawSprite, rgba, shade, sprite } from "./damage-art.ts";
import { hash01 } from "./grid.ts";
import type { Animal, Species } from "./livestock.ts";
import { LIVESTOCK, SPECIES } from "./livestock.ts";

/** Livestock pixels a cell: twice the world's art scale. */
export const LIVESTOCK_PX = ART * 2;
export type Pose = "stand" | "walk0" | "walk1" | "graze" | "rest" | "dead";
export const POSES: readonly Pose[] = ["stand", "walk0", "walk1", "graze", "rest", "dead"];
/** What each beast is called, grown and young. */
export const BEASTS = {
  cow: ["cow", "calf"], sheep: ["sheep", "lamb"], goat: ["goat", "kid"],
  camel: ["camel", "camel-calf"], gazelle: ["gazelle", "fawn"], ostrich: ["ostrich", "chick"],
  salamander: ["salamander", "eft"], crab: ["crab", "crablet"], boar: ["boar", "boarlet"], lizard: ["lizard", "hatchling"],
  yak: ["yak", "yak-calf"], reindeer: ["reindeer", "reindeer-calf"], deer: ["deer", "deer-fawn"], frog: ["frog", "froglet"],
  tortoise: ["tortoise", "tortoise-hatchling"], beetle: ["beetle", "grub"], peacock: ["peacock", "peachick"],
  rabbit: ["rabbit", "kit"], rat: ["rat", "rat-pup"], crow: ["crow", "crow-chick"], unicorn: ["unicorn", "foal"],
} as const satisfies Record<Species, readonly [string, string]>;
/** How many coats each beast comes in. */
export const COATS = Object.fromEntries(SPECIES.map((s) => [s, s === "rabbit" ? 3 : 2])) as Record<Species, number>;
type Beast = (typeof BEASTS)[Species][number];

/** Facing east, head on the right. Letters: body `b`/`w`/`g`, its patches or
 * markings `p`/`W`/`G`, head `h`, muzzle `m`, ears or horns `e`, a dark face
 * `k`, tail `t`, legs `l`. The rows above and below the body are kept clear
 * for the legs that show while walking. */
type Rows = readonly string[];
type Shapes = Record<Exclude<Pose, "walk0" | "walk1">, Rows>;
const DRAWN: Partial<Record<Beast, Shapes>> = {
  cow: {
    stand: ["...........", ".bbppbbbe..", "tbpppbbphhm", ".bbpbbpphhm", ".bbbbbppe..", "..........."],
    graze: ["...........", ".bbppbbbe..", "tbpppbbphm.", ".bbpbbpphm.", ".bbbbbppe..", "..........."],
    rest: [".....hhm...", ".bbppbbb...", "tbpppbbpb..", ".bbpbbppb..", ".bbbbbpp...", "..........."],
    dead: ["...........", ".bbppbbb...", "tbpppbbphhm", ".bbpbbpphh.", ".bbbbbpp...", "..l.l..l.l."],
  },
  calf: {
    stand: ["........", ".bbppbe.", "tbpbbbhm", ".bbbppe.", "........"],
    graze: ["........", ".bbppbe.", "tbpbbbm.", ".bbbppe.", "........"],
    rest: ["....hm..", ".bbppb..", "tbpbbb..", ".bbbpp..", "........"],
    dead: ["........", ".bbppbe.", "tbpbbbhm", ".bbbpp..", "..l.l..."],
  },
  sheep: {
    stand: [".........", ".wwWwwwe.", "wwwwwWwkk", "wWwwwwwkk", ".wwwWwwe.", "........."],
    graze: [".........", ".wwWwwwe.", "wwwwwWwk.", "wWwwwwwk.", ".wwwWwwe.", "........."],
    rest: [".........", ".wwWwww..", "wwwwwWwk.", "wWwwwwww.", ".wwwWww..", "........."],
    dead: [".........", ".wwWwwwe.", "wwwwwWwkk", "wWwwwwwk.", ".wwwWww..", "..l..l.l."],
  },
  lamb: {
    stand: [".......", ".wwWwe.", "wwwwwkk", ".wWwwe.", "......."],
    graze: [".......", ".wwWwe.", "wwwwwk.", ".wWwwe.", "......."],
    rest: [".......", ".wwWw..", "wwwwwk.", ".wWww..", "......."],
    dead: [".......", ".wwWwe.", "wwwwwkk", ".wWww..", "..l.l.."],
  },
  goat: {
    stand: ["...........", ".ggggg.ee..", "tgGGGGgghhm", ".gGGGGgghhm", ".ggggg.ee..", "..........."],
    graze: ["...........", ".ggggg.e...", "tgGGGGgghm.", ".gGGGGgghm.", ".ggggg.e...", "..........."],
    rest: ["......hm...", ".ggggge....", "tgGGGGgg...", ".gGGGGgg...", ".ggggg.....", "..........."],
    dead: ["...........", ".ggggg.ee..", "tgGGGGgghhm", ".gGGGGgghh.", ".ggggg.....", "..l.l.l.l.."],
  },
  kid: {
    stand: ["........", ".gggg.e.", "tgGGgghm", ".gggg.e.", "........"],
    graze: ["........", ".gggge..", "tgGGgm..", ".gggge..", "........"],
    rest: ["....hm..", ".gggg...", "tgGGgg..", ".gggg...", "........"],
    dead: ["........", ".gggg.e.", "tgGGgghm", ".gggg...", "..l.l..."],
  },
  // The oasis's beasts: a camel's hump `H` and long neck `n`; a gazelle's
  // fawn back `f`, dark flank stripes `s`, white rump `r` and swept-back
  // horns `e`, its fawn dappled `W`; an ostrich's plumage `o`, white wing
  // plumes `O` and tail `T`, its chick striped `c`/`C`.
  camel: {
    stand: ["............", "..bbHbb.....", "tbbHUUHbnnhe", ".bbHUUHb..hm", "..bbHbb.....", "............"],
    graze: ["............", "..bbHbb.....", "tbbHUUHbn...", ".bbHUUHbnnhe", "..bbHbb...hm", "............"],
    rest: ["............", "..bbHbb.....", "tbbHUUHbn...", ".bbHUUHbnhe.", "..bbHbb.hm..", "............"],
    dead: ["............", "..bbHbb.....", "tbbHUUHbnnhe", ".bbHUUHb..hm", "..bbHbb.....", "..l.l..l.l.."],
  },
  "camel-calf": {
    stand: [".........", "..bHbb...", "tbHUbbnhe", ".bbHbb.hm", "........."],
    graze: [".........", "..bHbb...", "tbHUbbnn.", ".bbHbb.hm", "........."],
    rest: [".........", "..bHbbhe.", "tbHUbbbm.", ".bbHbb...", "........."],
    dead: [".........", "..bHbb...", "tbHUbbnhe", ".bbHbb.hm", "..l.l.l.."],
  },
  gazelle: {
    stand: ["..........", ".rsssss.e.", "tfffffffhm", ".rsssss.e.", ".........."],
    graze: ["..........", ".rsssss...", "tffffffe..", ".rsssssfhm", ".........."],
    rest: ["......hm..", ".rssssse..", "tffffff...", ".rsssss...", ".........."],
    dead: ["..........", ".rsssss.e.", "tfffffffhm", ".rsssss...", "..l.l.l.l."],
  },
  fawn: {
    stand: ["........", ".sfWff..", "tfffffhm", ".sffWf..", "........"],
    graze: ["........", ".sfWff..", "tfffff..", ".sffWfhm", "........"],
    rest: ["....hm..", ".sfWff..", "tfffff..", ".sffWf..", "........"],
    dead: ["........", ".sfWff..", "tfffffhm", ".sffWf..", "..l.l..."],
  },
  ostrich: {
    stand: ["..........", ".oOooo....", "TooooOnnhm", ".oOooo....", ".........."],
    graze: ["..........", ".oOooo....", "TooooOn...", ".oOooo.nhm", ".........."],
    rest: ["..........", ".oOooonhm.", "TooooO....", ".oOooo....", ".........."],
    dead: ["..........", ".oOooo....", "TooooOnnhm", ".oOooo....", "..l..l...."],
  },
  chick: {
    stand: ["......", ".cCc..", "cCcCch", ".cCc..", "......"],
    graze: ["......", ".cCc..", "cCcCc.", ".cCch.", "......"],
    rest: ["......", ".cCch.", "cCcCc.", ".cCc..", "......"],
    dead: ["......", ".cCc..", "cCcCch", ".cCc..", "..l.l."],
  },
};

/** The other zones' beasts, standing; their other poses follow from it
 * (`derived`). Extra letters: feet or eyes `k`, a crab's claws `c` and
 * shell `B`, a boar's bristles `B` and its young's stripes `S`, antlers
 * `e`, a deer's spots `F`, a tortoise's shell plates `S`, a grub `g`/`G`,
 * a peacock's train `T` and its eyes `E`, a mane `n`, a horn `x`. */
const STANDING: Partial<Record<Beast, Rows>> = {
  salamander: ["...........", "....k...k..", "ttbbpbbpbhh", "....k...k..", "..........."],
  eft: [".......", "..k..k.", "ttbpbbh", "..k..k.", "......."],
  crab: ["........", "......cc", "..bbbb.c", ".bbBBbbe", ".bbBBbbe", "..bbbb.c", "......cc", "........"],
  crablet: ["......", "....c.", ".bbb.c", ".bBbbe", ".bbb.c", "....c.", "......"],
  boar: ["...........", ".bbbbbbe...", "tbBBBBBbhhm", ".bbBBBBbhhm", ".bbbbbbe...", "..........."],
  boarlet: ["........", ".bSbSbe.", "tSbSbShm", ".bSbSbe.", "........"],
  yak: ["...........", ".wwwwwwe...", "twWWWWwwhhm", "twWWWWwwhhm", ".wwwwwwe...", "..........."],
  "yak-calf": ["........", ".wwwwe..", "twWWwwhm", ".wwwwe..", "........"],
  reindeer: ["........ee.", ".rffffff.e.", "tfFFFFfffhm", ".rffffff.e.", "........ee."],
  "reindeer-calf": ["........", ".rfff.e.", "tfFFffhm", ".rfff.e.", "........"],
  deer: ["........e.", ".ffffff.e.", "tfFfFfffhm", ".ffFfFf.e.", "........e."],
  "deer-fawn": ["........", ".fFff...", "tfFfFfhm", ".ffFf...", "........"],
  frog: [".......", "l.bbb.k", ".bBBBbb", ".bBBBbb", "l.bbb.k", "......."],
  froglet: [".....", ".bbk.", "bBbbb", ".bbk.", "....."],
  tortoise: [".........", "..ssss...", ".sSSSSs..", "tsSSSSshh", ".sSSSSs..", "..ssss...", "........."],
  "tortoise-hatchling": [".......", "..ss...", ".sSSshh", "..ss...", "......."],
  beetle: ["........", ".bbbbb..", ".bBBBBhk", ".bkkkkhk", ".bBBBBhk", ".bbbbb..", "........"],
  grub: [".......", ".gGgGh.", "gGgGghk", "......."],
  peacock: ["............", "TET.ooo.....", "TTTTooooonnh", "TET.ooo.....", "............"],
  peachick: [".......", ".cCc...", "cCcCcch", ".cCc...", "......."],
  rabbit: ["........", "..bbb.e.", "tbbbbbhh", "..bbb.e.", "........"],
  kit: ["......", ".bbbe.", "tbbbbh", ".bbbe.", "......"],
  rat: ["..........", "..bbbb.e..", "tttbbbbbhm", "..bbbb.e..", ".........."],
  "rat-pup": ["......", ".bbb..", "ttbbbh", ".bbb..", "......"],
  crow: ["........", "..bbb...", "tbbbbbhm", "..bbb...", "........"],
  "crow-chick": [".....", ".bbb.", "bbbbm", ".bbb.", "....."],
  unicorn: ["............", ".wwwwww.n...", "twwwwwwwnnhx", ".wwwwww.n...", "............"],
  foal: ["........", ".wwww...", "twwwwnhm", ".wwww...", "........"],
};
STANDING.lizard = STANDING.salamander;
STANDING.hatchling = STANDING.eft;

/** A beast's poses from its standing shape: grazing drops its head (the
 * front column goes, a head pixel beside it becomes muzzle), resting
 * tucks it in and curls the tail away, dead lies with legs stuck out. */
function derived(stand: Rows): Shapes {
  const w = stand[0].length;
  let front = 0;
  for (const row of stand) for (let x = 0; x < w; x++) if (row[x] !== ".") front = Math.max(front, x);
  const cut = (row: string) => row.slice(0, front) + "." + row.slice(front + 1);
  const graze = stand.map((row) => {
    const r = cut(row);
    return r[front - 1] === "h" ? r.slice(0, front - 1) + "m" + r.slice(front) : r;
  });
  const rest = stand.map((row) => cut(row).replace(/t/g, "."));
  const last = stand.length - 1;
  let legs = 0;
  const bottom = [...stand[last]].map((ch, x) => (ch === "." && x % 2 === 0 && BODY.has(stand[last - 1][x]) && legs++ < 4 ? "l" : ch)).join("");
  return { stand, graze, rest, dead: [...stand.slice(0, last), bottom] };
}

const LEG = 0x2b2118;
/** Each coat's colours, by letter. */
const PALETTES: Record<Species, readonly Record<string, number>[]> = {
  cow: [
    { b: 0x3a3431, p: 0xe9e3d6, h: 0x3a3431, m: 0xd79c8a, e: 0xe2d6bd, t: 0x2d2826, l: LEG },
    { b: 0x8b5a35, p: 0xe6d8bd, h: 0x744a2b, m: 0xd29a84, e: 0xe2d6bd, t: 0x6a4228, l: LEG },
  ],
  sheep: [
    { w: 0xe6dfcc, W: 0xc9bea4, k: 0x2f2925, e: 0x4a3f37, l: LEG },
    { w: 0x4a4444, W: 0x363131, k: 0x231f1d, e: 0x2e2826, l: LEG },
  ],
  goat: [
    { g: 0xa08668, G: 0x6e5843, h: 0x8f7659, m: 0x3a2e26, e: 0xd8cbb0, t: 0x6e5843, l: LEG },
    { g: 0xdcd5c6, G: 0xb8ad98, h: 0xcfc7b6, m: 0x8a6f63, e: 0x9b8f7c, t: 0xb8ad98, l: LEG },
  ],
  camel: [
    { b: 0x8f5f35, H: 0xae7745, U: 0xd09a5e, n: 0x8f6036, h: 0x8f6036, e: 0x6a482a, m: 0x4e3420, t: 0x5e3f26, l: LEG },
    { b: 0xc4ab82, H: 0xd9c49c, U: 0xf2e6c8, n: 0xd5c6a6, h: 0xd5c6a6, e: 0xa38c66, m: 0x7a6450, t: 0xa38c66, l: LEG },
  ],
  gazelle: [
    { f: 0xb3743c, s: 0x4a2e1a, r: 0xeee6d6, W: 0xf0e8d8, h: 0xb07c44, m: 0x2e2420, e: 0x7d6a54, t: 0x2a221c, l: LEG },
    { f: 0xc58c4e, s: 0x5a3820, r: 0xf2ecdf, W: 0xf4eee2, h: 0xc4965a, m: 0x34281f, e: 0x8a765e, t: 0x30261e, l: LEG },
  ],
  ostrich: [
    { o: 0x7b6f63, O: 0xb3a898, T: 0xc9c0b2, n: 0xc9a8a0, h: 0xc9a8a0, m: 0xe0c080, l: 0xb59a8e, c: 0xb59a6c, C: 0x6e5a3e },
    { o: 0x262322, O: 0xeeeae4, T: 0xf2efe9, n: 0xd99a8c, h: 0xd99a8c, m: 0xe0c080, l: 0xd99a8c, c: 0xb59a6c, C: 0x6e5a3e },
  ],
  // Grotto: a black-and-gold cave salamander or a pale axolotl; blue or red crabs.
  salamander: [
    { b: 0x2c2834, p: 0xe8c040, h: 0x2c2834, k: 0x1c1820, t: 0x2c2834, l: 0x1c1820 },
    { b: 0xe4b0bc, p: 0xd08ea2, h: 0xecbcc8, k: 0xc07a90, t: 0xd8a4b2, l: 0xc07a90 },
  ],
  crab: [
    { b: 0x3a6a8a, B: 0x6aa8c8, c: 0x2a5070, e: 0x101820, l: 0x2a5070 },
    { b: 0xb04a2a, B: 0xd87a4a, c: 0x8a3420, e: 0x1a1010, l: 0x8a3420 },
  ],
  // Ashland: dark or ember-red boars, their young striped; fire lizards.
  boar: [
    { b: 0x4a3a30, B: 0x2e241e, S: 0x8a6e52, h: 0x43352b, m: 0x8a6a5a, e: 0x2e241e, t: 0x2e241e, l: LEG },
    { b: 0x6a2e22, B: 0x3e1812, S: 0xb06a40, h: 0x5e281e, m: 0x9a6050, e: 0x3e1812, t: 0x3e1812, l: LEG },
  ],
  lizard: [
    { b: 0x8a3a1c, p: 0xf08a2a, h: 0x8a3a1c, k: 0x3a1a10, t: 0x6a2a14, l: 0x3a1a10 },
    { b: 0x2e2828, p: 0xe8562a, h: 0x2e2828, k: 0x1a1414, t: 0x2a2222, l: 0x1a1414 },
  ],
  // Tundra: shaggy dark or white yaks; reindeer.
  yak: [
    { w: 0x3e3028, W: 0x2a1f1a, e: 0xd8ccb0, h: 0x30241e, m: 0x5a4a40, t: 0x2a1f1a, l: LEG },
    { w: 0xe0dcd4, W: 0xc4beb2, e: 0x5a4a3e, h: 0xd4cec4, m: 0x8a7a6e, t: 0xc4beb2, l: LEG },
  ],
  reindeer: [
    { r: 0xe8e0d0, f: 0x7a5e44, F: 0x5e4632, e: 0xb8a07c, h: 0x6a503a, m: 0x2a201a, t: 0xe8e0d0, l: LEG },
    { r: 0xf4f0e8, f: 0xb8a890, F: 0x9a8a72, e: 0x8a7458, h: 0xa8987e, m: 0x3a302a, t: 0xf4f0e8, l: LEG },
  ],
  // Mire: red deer and frogs; the starfield's deer are white stags with gold antlers.
  deer: [
    { f: 0x9a6234, F: 0xd8c4a0, e: 0x6a5038, h: 0x8e5a30, m: 0x2a201a, t: 0xf0e8dc, l: LEG },
    { f: 0xe8ecf0, F: 0xc8d4e2, e: 0xf0d878, h: 0xe4e8ee, m: 0x7a7a8a, t: 0xffffff, l: 0xa8b0c0 },
  ],
  frog: [
    { b: 0x4a7a3a, B: 0x6e9e4a, k: 0xd8c840, l: 0x3a6a2c },
    { b: 0x6a5a3e, B: 0x8e7e52, k: 0xe8a020, l: 0x5a4a30 },
  ],
  // Geode: tortoises with amethyst or teal crystal shells; jewel beetles and pale grubs.
  tortoise: [
    { s: 0x4a3a2a, S: 0xa070d8, h: 0x7a6a50, t: 0x6a5a40, l: 0x5a4a38 },
    { s: 0x3a3a2e, S: 0x5ac0d0, h: 0x6a6a50, t: 0x5a5a40, l: 0x4a4a38 },
  ],
  beetle: [
    { b: 0x3a2a5a, B: 0x9060c8, k: 0x1a1424, h: 0x2a2040, g: 0xe8dcc0, G: 0xc8b89a, l: 0x1a1424 },
    { b: 0x1f4a3a, B: 0x4ab08a, k: 0x101c18, h: 0x183a2e, g: 0xe8e4c8, G: 0xc4c0a0, l: 0x101c18 },
  ],
  // Garden: blue or white peacocks, rabbits.
  peacock: [
    { o: 0x2a5ab0, T: 0x2a7a5a, E: 0xd8b840, n: 0x2a6ac8, h: 0x3a7ad8, c: 0xa08060, C: 0x6a5038, l: 0x8a7a6a },
    { o: 0xeeeef2, T: 0xdcdce6, E: 0xc4c4d2, n: 0xf4f4f8, h: 0xffffff, c: 0xe8e4dc, C: 0xc8c0b4, l: 0xb8b0a8 },
  ],
  rabbit: [
    { b: 0x8a6a4a, e: 0x6a4e36, h: 0x7a5c40, t: 0xf0ece4, l: 0x5a4632 },
    { b: 0xf0ece8, e: 0xe4c4c8, h: 0xe8e4e0, t: 0xffffff, l: 0xc0b8b0 },
    { b: 0x2c2828, e: 0x3e3434, h: 0x262222, t: 0xe8e4e0, l: 0x1a1616 },
  ],
  // Blight: grey or sickly red rats, and crows.
  rat: [
    { b: 0x4a4242, h: 0x403838, m: 0xc08a90, e: 0xb07a80, t: 0xb08088, l: 0xa07a80 },
    { b: 0x5a3434, h: 0x4e2c2c, m: 0xc87a7a, e: 0xa86060, t: 0xa87070, l: 0x986060 },
  ],
  crow: [
    { b: 0x1e1c24, h: 0x24222c, m: 0x4a4650, t: 0x16141a, l: 0x3a3a40 },
    { b: 0x2a1a1e, h: 0x301e22, m: 0x9a2a2e, t: 0x1e1214, l: 0x3a2a2e },
  ],
  // Clover: unicorns with a lilac or sky-blue mane and a golden horn.
  unicorn: [
    { w: 0xf4f2f8, n: 0xd0a0e8, h: 0xf0eef6, x: 0xf0d070, m: 0xd8c8d8, t: 0xd0a0e8, l: 0xb8b0c8 },
    { w: 0xf2f4f8, n: 0x88c8f0, h: 0xeef0f6, x: 0xf0d070, m: 0xc8d0d8, t: 0x88c8f0, l: 0xb0b8c8 },
  ],
};
const BODY = new Set(["b", "p", "w", "W", "g", "G", "H", "f", "s", "r", "o", "O", "c", "C", "U", "B", "S", "F"]);
const SHAPES = Object.fromEntries(
  Object.values(BEASTS).flat().map((name) => [name, DRAWN[name] ?? derived(STANDING[name]!)]),
) as Record<Beast, Shapes>;

/** The east-facing rows of a pose, with walking legs added: a hind and a
 * fore leg on opposite sides, swapping each step. */
function rowsOf(name: keyof typeof SHAPES, pose: Pose): string[] {
  const shapes = SHAPES[name];
  const rows = [...(pose === "walk0" || pose === "walk1" ? shapes.stand : shapes[pose])];
  if (pose !== "walk0" && pose !== "walk1") return rows;
  let top = rows.length, bottom = -1, left = Infinity, right = -1;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!BODY.has(ch)) return;
      [top, bottom, left, right] = [Math.min(top, y), Math.max(bottom, y), Math.min(left, x), Math.max(right, x)];
    }),
  );
  const hind = left + 1, fore = right - 1;
  const put = (x: number, y: number) => {
    if (y >= 0 && y < rows.length && rows[y][x] === ".") rows[y] = rows[y].slice(0, x) + "l" + rows[y].slice(x + 1);
  };
  put(pose === "walk0" ? hind : fore, top - 1);
  put(pose === "walk0" ? fore : hind, bottom + 1);
  return rows;
}

/** The name of a beast: its kind, grown or young. */
export const beastName = (species: Species, baby: boolean) => BEASTS[species][baby ? 1 : 0];

/** The east-facing size of a beast's sprites. */
export function beastSize(species: Species, baby: boolean) {
  const rows = SHAPES[beastName(species, baby)].stand;
  return { w: rows[0].length, h: rows.length };
}

/** A beast's pose facing east, outline-free (an artist's sprite
 * `livestock/<beast>-<coat>-<pose>` replaces it). */
export function beastPixels(species: Species, baby: boolean, coat: number, pose: Pose): Uint32Array {
  const name = beastName(species, baby), { w, h } = beastSize(species, baby);
  const own = artOverride(ART_NAMES.livestock(name, coat, pose), w, h);
  if (own) return own;
  const pal = PALETTES[species][coat] ?? PALETTES[species][0], out = new Uint32Array(w * h);
  const rows = rowsOf(name, pose), clear = (x: number, y: number) => (rows[y]?.[x] ?? ".") === ".";
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (pal[ch] === undefined) continue;
      // Lit along its northern edge, shaded along its southern one.
      const lit = ch !== "l" && ch !== "t" ? (clear(x, y - 1) ? 1.12 : clear(x, y + 1) ? 0.8 : 1) : 1;
      out[y * w + x] = rgba(lit === 1 ? pal[ch] : shade(pal[ch], lit));
    }
  });
  return out;
}

/** `px` (w × h, facing east) turned to face `dir` (0 east, 1 south, 2 west, 3 north). */
export function turned(px: Uint32Array, w: number, h: number, dir: number) {
  if (dir === 0) return { px, w, h };
  if (dir === 2) {
    const out = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = px[y * w + w - 1 - x];
    return { px: out, w, h };
  }
  // A quarter turn: clockwise for south, the other way for north.
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nx = dir === 1 ? h - 1 - y : y, ny = dir === 1 ? x : w - 1 - x;
      out[ny * h + nx] = px[y * w + x];
    }
  return { px: out, w: h, h: w };
}

/** Which pose an animal shows now. */
export function poseOf(a: Animal, now: number): Pose {
  if (a.state === "dead") return "dead";
  if (a.state === "rest") return "rest";
  if (Math.hypot(a.vx, a.vy) > 0.04) return Math.floor(a.stride / (a.baby ? 0.07 : 0.09)) % 2 ? "walk1" : "walk0";
  // Grazing: head down, lifting it now and then to chew.
  if (a.state === "graze") return Math.sin(now / 1000 * 1.3 + a.phase) > -0.6 ? "graze" : "stand";
  return "stand";
}

/** Dark red pool spreading under a body, by animal. */
const BLOOD = [0x5e1313, 0x7a1a17, 0x4a0f0f];

/** Every animal, back to front, at `px` canvas pixels a cell. */
export function drawLivestock(c: CanvasRenderingContext2D, px: number, animals: readonly Animal[], now: number) {
  if (!animals.length) return;
  const s = px / LIVESTOCK_PX;
  c.save();
  c.imageSmoothingEnabled = false;
  // Beasts (and their blood) wholly off the canvas, two cells to spare, are skipped.
  const m = c.getTransform(), W = c.canvas.width, H = c.canvas.height, pad = 2 * px * m.a;
  for (const a of [...animals].sort((p, q) => p.y - q.y)) {
    const X = a.x * px * m.a + m.e, Y = a.y * px * m.d + m.f;
    if (X < -pad || Y < -pad || X > W + pad || Y > H + pad) continue;
    const pose = poseOf(a, now), { w, h } = beastSize(a.species, a.baby);
    const turn = a.dir & 1 ? { w: h, h: w } : { w, h };
    const cv = sprite(`livestock:${a.species}:${a.baby ? 1 : 0}:${a.coat}:${pose}:${a.dir}`, turn.w, turn.h, () => turned(beastPixels(a.species, a.baby, a.coat, pose), w, h, a.dir).px, { ink: OUTLINE, width: 1 });
    const x = Math.round(a.x * px - (turn.w * s) / 2), y = Math.round(a.y * px - (turn.h * s) / 2);
    c.globalAlpha = a.state === "dead" ? Math.max(0, Math.min(1, (LIVESTOCK.corpse - a.dead) / LIVESTOCK.fade)) : 1;
    if (a.state === "dead") drawBlood(c, a, x + (turn.w * s) / 2, y + (turn.h * s) / 2, s);
    drawSprite(c, cv, x, y, turn.w * s, turn.h * s);
  }
  c.restore();
}

/** A pool of blood under a body, spreading over its first second. */
function drawBlood(c: CanvasRenderingContext2D, a: Animal, cx: number, cy: number, s: number) {
  const grow = Math.min(1, a.dead / 1.2), n = a.baby ? 6 : 10;
  for (let k = 0; k < n; k++) {
    const ang = hash01(a.id, k, 1) * Math.PI * 2, d = (0.6 + hash01(a.id, k, 2) * (a.baby ? 2 : 3.2)) * grow;
    c.fillStyle = `#${BLOOD[k % BLOOD.length].toString(16).padStart(6, "0")}`;
    c.fillRect(Math.round(cx + Math.cos(ang) * d * s - s), Math.round(cy + Math.sin(ang) * d * s * 0.7), Math.ceil(s * 2), Math.ceil(s));
  }
}
