/** The welcome's pixel art (`festivities.ts`): the settlers' horse and
 * covered wagon seen from straight above at the world's art scale (`ART` a
 * cell, as the townsfolk riding it), drawn facing east and turned the
 * other three ways; the pennants raised on roofs;
 * settlers and revellers as townsfolk (`city-life-art.ts`) with a fright or
 * a cheer over their heads; confetti and fireworks. No sprite carries an
 * outline: the ring is drawn in code. Each sprite can be replaced by an
 * artist's (`festivities/<name>`, listed in the export and the Sprite Codex). */
import { ART } from "./art-scale.ts";
import { ART_NAMES, artOverride } from "./art-overrides.ts";
import { OUTLINE, drawSprite, rgba, shade, sprite } from "./damage-art.ts";
import { turned } from "./livestock-art.ts";
import { drawTownsfolk, drawWatchman } from "./city-life-art.ts";
import type { Carriage, Festivities, Pennant } from "./festivities.ts";

type Rows = readonly string[];
/** The horse, facing east: tail `t`, body `b`, mane `m`, head `h`, muzzle `n`, legs `l`. */
export const HORSE: Record<"stand" | "walk0" | "walk1" | "rear", Rows> = {
  stand: [".............", "t.bbbbbbbmhh.", "ttbbbbbbbmhhn", "t.bbbbbbbmhh.", "............."],
  walk0: ["...l....l....", "t.bbbbbbbmhh.", "ttbbbbbbbmhhn", "t.bbbbbbbmhh.", ".....l....l.."],
  walk1: [".....l....l..", "t.bbbbbbbmhh.", "ttbbbbbbbmhhn", "t.bbbbbbbmhh.", "...l....l...."],
  rear: ["..l.l...l.l..", "t.bbbbbbbmhhn", "ttbbbbbbbmhhn", "t.bbbbbbbmhhn", "..l.l...l.l.."],
};
/** The covered wagon, facing east: wheels `k`, frame `f`, canvas `C` with
 * its hoops `c`, the shafts `s` reaching forward to the horse. */
export const WAGON: Rows = [
  ".kk.....kk....",
  "ffffffffffsss.",
  "fCCCCCCCCf....",
  "fCcCCcCCcf....",
  "fCCCCCCCCf....",
  "ffffffffffsss.",
  ".kk.....kk....",
];
const KEY: Record<string, number> = {
  t: 0x3b2618, b: 0x8a5a36, m: 0x3b2618, h: 0x7a4e2e, n: 0x2f1f16, l: 0x2b2118,
  k: 0x2b2118, f: 0x7a5232, C: 0xeee0bf, c: 0xc9b48c, s: 0x5e3e24,
};
/** The pennants' cloths: red, gold, blue and green, each with its shade. */
export const PENNANT_HUES = [[0xc8463a, 0x8e2a22], [0xe8b840, 0xa87a1c], [0x4f78c0, 0x2e4c86], [0x5e9a48, 0x3a6a2c]] as const;
/** A pennant's frames as it waves: a pole `p` with a cloth `a`/`d` beside it. */
export const PENNANT_FRAMES = 3;
export const PENNANT: readonly Rows[] = [
  ["pa...", "paaa.", "padd.", "p....", "p....", "p....", "p...."],
  ["paa..", "pada.", "pdd..", "p....", "p....", "p....", "p...."],
  ["pa...", "pdaa.", "pdda.", "p....", "p....", "p....", "p...."],
];
const POLE = 0x5a3c22;
/** Confetti and firework colours. */
const SPARKS = ["#f2d24a", "#e25a4a", "#5a9ae2", "#6ac45a", "#e27ad0", "#ffffff"];

/** The pixels of rows of letters, lit along the north and shaded along the south. */
function paint(rows: Rows, key: Record<string, number>): Uint32Array {
  const w = rows[0].length, h = rows.length, out = new Uint32Array(w * h);
  const clear = (x: number, y: number) => (rows[y]?.[x] ?? ".") === ".";
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const c = key[row[x]];
      if (c === undefined) continue;
      const lit = clear(x, y - 1) ? 1.12 : clear(x, y + 1) ? 0.82 : 1;
      out[y * w + x] = rgba(lit === 1 ? c : shade(c, lit));
    }
  });
  return out;
}
const own = (name: string, w: number, h: number, make: () => Uint32Array) => artOverride(name, w, h) ?? make();

/** The horse's pose, facing east, outline-free. */
export const horsePixels = (pose: keyof typeof HORSE) =>
  own(ART_NAMES.festivity("horse", pose), HORSE.stand[0].length, HORSE.stand.length, () => paint(HORSE[pose], KEY));
/** The wagon facing east; `loose`, its shafts dropped (the horse bolted). */
export const wagonPixels = (loose: boolean) =>
  own(ART_NAMES.festivity("wagon", loose ? "loose" : "hitched"), WAGON[0].length, WAGON.length, () => paint(loose ? WAGON.map((r) => r.replaceAll("s", ".")) : WAGON, KEY));
/** A pennant's frame in hue `hue`, outline-free. */
export const pennantPixels = (hue: number, frame: number) =>
  own(ART_NAMES.festivity("pennant", `${hue}-${frame}`), PENNANT[0][0].length, PENNANT[0].length, () => {
    const [a, d] = PENNANT_HUES[hue % PENNANT_HUES.length];
    return paint(PENNANT[frame % PENNANT_FRAMES], { p: POLE, a, d });
  });

/** Every welcome sprite, for the artist export. */
export function festivityPieces(add: (name: string, w: number, h: number, about: string, make: () => Uint32Array) => void) {
  for (const pose of Object.keys(HORSE) as (keyof typeof HORSE)[])
    add(ART_NAMES.festivity("horse", pose), HORSE.stand[0].length, HORSE.stand.length, `The settlers' horse, ${pose}, facing east (16 pixels a cell)`, () => horsePixels(pose));
  for (const loose of [false, true])
    add(ART_NAMES.festivity("wagon", loose ? "loose" : "hitched"), WAGON[0].length, WAGON.length, `The settlers' covered wagon${loose ? ", its horse bolted" : ""}, facing east (16 pixels a cell)`, () => wagonPixels(loose));
  for (let hue = 0; hue < PENNANT_HUES.length; hue++)
    for (let frame = 0; frame < PENNANT_FRAMES; frame++)
      add(ART_NAMES.festivity("pennant", `${hue}-${frame}`), PENNANT[0][0].length, PENNANT[0].length, `A celebration pennant on a roof, cloth ${hue}, frame ${frame}`, () => pennantPixels(hue, frame));
}

const FIXED = { ink: OUTLINE, width: 1 };
/** Draws sprite `key` (w × h facing east, turned to `dir`) centred on (x, y) cells at scale `s` canvas pixels an art pixel. */
function blit(c: CanvasRenderingContext2D, key: string, make: () => Uint32Array, w: number, h: number, dir: number, x: number, y: number, px: number, s: number) {
  const t = dir & 1 ? { w: h, h: w } : { w, h };
  const cv = sprite(`festivity:${key}:${dir}`, t.w, t.h, () => turned(make(), w, h, dir).px, FIXED);
  drawSprite(c, cv, Math.round(x * px - (t.w * s) / 2), Math.round(y * px - (t.h * s) / 2), t.w * s, t.h * s);
}

const ALONG = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

/** The whole welcome, at `px` canvas pixels a cell. */
export function drawFestivities(c: CanvasRenderingContext2D, px: number, f: Festivities, now: number, reduced: boolean) {
  if (!f.busy) return;
  const dot = px / ART, s = dot, secs = now / 1000;
  c.save();
  c.imageSmoothingEnabled = false;
  for (const p of f.pennants) drawPennant(c, px, dot, p, secs, reduced);
  for (const r of f.revellers) {
    c.globalAlpha = Math.max(0, r.alpha);
    // Cheering: little hops on the spot (and the guards' spears go up).
    const hop = r.mode === "cheer" && r.t > 0 && !reduced ? Math.abs(Math.sin((r.t + (r.id % 7) * 0.13) * (r.encore && r.t > r.until - 6 ? 14 : 9))) * 0.35 : 0;
    const x = Math.round(r.x * px), y = Math.round((r.y - hop) * px);
    if (r.watch) drawWatchman(c, x, y, dot, { ring: true });
    else drawTownsfolk(c, x, y, dot, r.id);
    if (r.mode === "cheer" && r.t > 0 && Math.floor(r.t * 2 + r.id) % 5 === 0) drawMark(c, x, y - dot * 3, dot, "note");
  }
  c.globalAlpha = 1;
  for (const k of f.carriages) drawCarriage(c, px, s, dot, k, secs);
  for (const t of f.settlers) {
    c.globalAlpha = Math.max(0, t.alpha);
    const hop = t.mode === "hop" ? Math.sin(Math.min(1, t.t / 0.45) * Math.PI) * 0.6 : t.mode === "flee" ? Math.abs(Math.sin(t.t * 16)) * 0.3 : 0;
    const x = Math.round(t.x * px), y = Math.round((t.y - hop) * px);
    drawTownsfolk(c, x, y, dot, t.id);
    if (t.mark) drawMark(c, x, y - dot * 3, dot, t.mark);
  }
  c.globalAlpha = 1;
  for (const k of f.sparks) {
    if (k.t < 0) continue;
    c.globalAlpha = Math.max(0, 1 - k.t / k.life);
    c.fillStyle = SPARKS[k.hue % SPARKS.length];
    const size = k.kind === "confetti" ? dot : dot * 0.75;
    c.fillRect(Math.round(k.x * px), Math.round(k.y * px), Math.ceil(size), Math.ceil(size));
  }
  c.restore();
}

function drawCarriage(c: CanvasRenderingContext2D, px: number, s: number, dot: number, k: Carriage, secs: number) {
  c.globalAlpha = Math.max(0, k.alpha);
  const ww = WAGON[0].length, wh = WAGON.length, hw = HORSE.stand[0].length, hh = HORSE.stand.length;
  const loose = !!k.horse, along = ALONG[k.dir];
  // The wagon sways as it rolls; empty or abandoned it stands still.
  const sway = k.mode === "rolling" ? Math.round(Math.sin(secs * 9) * 0.5) * (s / px) : 0;
  blit(c, `wagon:${loose}`, () => wagonPixels(loose), ww, wh, k.dir, k.x + (along.y ? sway : 0), k.y + (along.x ? sway : 0), px, s);
  // The horse pulls in front of the shafts (till it bolts).
  const lead = (ww / 2 + hw / 2 - 2) / ART;
  if (!loose) {
    const pose = k.mode === "rolling" ? (Math.floor(secs * 6) % 2 ? "walk1" : "walk0") : "stand";
    blit(c, `horse:${pose}`, () => horsePixels(pose), hw, hh, k.dir, k.x + along.x * lead, k.y + along.y * lead, px, s);
    if (k.mode === "rolling" || k.mode === "unloading") {
      // A few settlers peek out of the canvas while aboard.
      const aboard = k.settlers.filter((t) => t.mode === "aboard").length;
      for (let i = 0; i < Math.min(2, aboard); i++) drawTownsfolk(c, Math.round((k.x - along.x * (0.25 + i * 0.4)) * px), Math.round((k.y - along.y * (0.25 + i * 0.4) - 0.05) * px), dot, k.settlers[i].id);
    }
  } else if (k.horse!.alpha > 0) {
    const h = k.horse!, dir = Math.abs(h.vx) >= Math.abs(h.vy) ? (h.vx >= 0 ? 0 : 2) : h.vy >= 0 ? 1 : 3;
    const pose = h.t < 0.5 ? "rear" : Math.floor(secs * 12) % 2 ? "walk1" : "walk0";
    const bounce = h.t < 0.5 ? Math.abs(Math.sin(h.t * 12)) * 0.25 : 0;
    blit(c, `horse:${pose}`, () => horsePixels(pose), hw, hh, dir, h.x, h.y - bounce, px, s);
    if (h.t < 2.5) drawMark(c, Math.round(h.x * px), Math.round((h.y - 0.6) * px), dot, "!");
  }
  c.globalAlpha = 1;
}

/** A pennant on its roof: raised up its pole, waving (still under Reduce
 * Motion), and toppling as it falls. */
function drawPennant(c: CanvasRenderingContext2D, px: number, dot: number, p: Pennant, secs: number, reduced: boolean) {
  const w = PENNANT[0][0].length, h = PENNANT[0].length;
  const frame = reduced ? 0 : Math.floor(secs * 4 + p.phase) % PENNANT_FRAMES;
  const cv = sprite(`festivity:pennant:${p.hue}:${frame}`, w, h, () => pennantPixels(p.hue, frame), FIXED);
  const fall = p.fall === undefined ? 0 : Math.min(1, p.fall / 0.9);
  c.save();
  c.globalAlpha = 1 - fall;
  const x = Math.round(p.x * px), base = Math.round(p.y * px);
  c.translate(x, base);
  if (fall) c.rotate(fall * 1.4);
  // Raising: the pennant climbs out of the roof.
  const rise = p.raised;
  c.beginPath();
  c.rect(-dot * 2, -h * dot * 1.5, w * dot * 3, h * dot * 1.5);
  c.clip();
  drawSprite(c, cv, 0, Math.round(-h * dot * rise), w * dot, h * dot);
  c.restore();
}

/** A fright ("!") or a cheer (a note) over a head, in white with an ink ring. */
function drawMark(c: CanvasRenderingContext2D, x: number, y: number, dot: number, mark: "!" | "note") {
  const d = Math.max(1, dot * 0.5), rects = mark === "!" ? [[0, 0, 1, 3], [0, 4, 1, 1]] : [[1, 0, 2, 1], [2, 1, 1, 2], [0, 2, 2, 2]];
  c.fillStyle = "#0b0907";
  for (const [rx, ry, rw, rh] of rects) c.fillRect(x + (rx - 0.5) * d - d * 0.5, y + ry * d - d * 0.5 - 4 * d, (rw + 1) * d, (rh + 1) * d);
  c.fillStyle = mark === "!" ? "#ff6a4a" : "#fff4c8";
  for (const [rx, ry, rw, rh] of rects) c.fillRect(x + (rx - 0.5) * d, y + ry * d - 4 * d, rw * d, rh * d);
}
