/** Tiny cows, sheep and goats seen from straight above (`livestock.ts`),
 * on a grid twice as fine as the world's art (`LIVESTOCK_PX` a cell), as
 * the ducks are. Each pose is drawn facing east and turned for the other
 * three ways; the sprites carry no outline, the ring is drawn in code. */
import { ART } from "./art-scale.ts";
import { ART_NAMES, artOverride } from "./art-overrides.ts";
import { OUTLINE, drawSprite, rgba, shade, sprite } from "./damage-art.ts";
import { hash01 } from "./grid.ts";
import type { Animal, Species } from "./livestock.ts";
import { LIVESTOCK } from "./livestock.ts";

/** Livestock pixels a cell: twice the world's art scale. */
export const LIVESTOCK_PX = ART * 2;
export type Pose = "stand" | "walk0" | "walk1" | "graze" | "rest" | "dead";
export const POSES: readonly Pose[] = ["stand", "walk0", "walk1", "graze", "rest", "dead"];
/** What each beast is called, grown and young. */
export const BEASTS = {
  cow: ["cow", "calf"], sheep: ["sheep", "lamb"], goat: ["goat", "kid"],
  camel: ["camel", "camel-calf"], gazelle: ["gazelle", "fawn"], ostrich: ["ostrich", "chick"],
} as const;
export const COATS: Record<Species, number> = { cow: 2, sheep: 2, goat: 2, camel: 2, gazelle: 2, ostrich: 2 };
type Beast = (typeof BEASTS)[Species][number];

/** Facing east, head on the right. Letters: body `b`/`w`/`g`, its patches or
 * markings `p`/`W`/`G`, head `h`, muzzle `m`, ears or horns `e`, a dark face
 * `k`, tail `t`, legs `l`. The rows above and below the body are kept clear
 * for the legs that show while walking. */
type Rows = readonly string[];
const SHAPES: Record<Beast, Record<Exclude<Pose, "walk0" | "walk1">, Rows>> = {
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
};
const BODY = new Set(["b", "p", "w", "W", "g", "G", "H", "f", "s", "r", "o", "O", "c", "C", "U"]);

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
  for (const a of [...animals].sort((p, q) => p.y - q.y)) {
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
