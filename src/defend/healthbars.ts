/** Brick health bars over units and buildings: four bricks side by side in
 * the keep's health-bar colours (`ui/brick-wall.ts`), chipped away as health
 * falls. When they show is the player's `healthbars` setting; a bar that
 * shows stays five seconds after its last trigger, then fades out over a
 * quarter second, and a new trigger brings it straight back.
 *
 * Presentation only: what each bar remembers (last health, last cooldown,
 * its fade, its chips) lives in a WeakMap per battle, on the battle clock,
 * so a paused battle holds its bars and the simulation never changes. */
import { gaitPosition } from "./blight-gait.ts";
import { isBlightWorm } from "./blight-worm-tuning.ts";
import { enemySize } from "./catalog.ts";
import { garrisoned } from "./garrison-icons.ts";
import { CRACK, FACE, HOLE, LIGHT, MORTAR, SHADE } from "../ui/brick-wall.ts";
import { rebuildShowing } from "./rebuild-art.ts";
import type { Building } from "./citygen.ts";
import type { DefendSim, Enemy } from "./sim.ts";
import type { Brush } from "./battle-art.ts";

/** Always; while attacking or taking damage; on any change of health; never. */
export type HealthbarMode = "always" | "action" | "change" | "never";

/** Seconds a bar stays after its last trigger, then seconds it takes to fade. */
export const HEALTHBAR_HOLD = 5, HEALTHBAR_FADE = 0.25;
/** The bar in bar pixels (a bar pixel is about half an art pixel on screen):
 * four 3×2 bricks in a mortar bed one pixel thick. */
export const BAR_W = 17, BAR_H = 4;
const BRICKS = 4, BRICK_W = 3, BRICK_H = 2, STEP = BRICK_W + 1;
/** A broken-off chip's life, how fast it falls, and chip slots a bar keeps. */
const CHIP_LIFE = 0.5, GRAVITY = 80, CHIPS = 4;
/** How long the freshly lost stretch of brick crumbles: bright, then cracked. */
const CRUMBLE = 0.3, CRUMBLE_BRIGHT = 0.12;
/** Buildings that show their hurt otherwise: the keep has its own bar, houses
 * and walls their damage stages. */
const NO_BAR = new Set(["keep", "house", "wall", "gate"]);

type Bar = {
  /** Health share and cooldown when last drawn, to spot hits and attacks. */
  frac: number; cd: number;
  /** Battle time of the last trigger (−∞: none yet). */
  last: number;
  /** The frame it was last seen, to forget the gone. */
  seen: number;
  /** The share lost in the current crumble, from `frac` up to `ghost`, and when it began. */
  ghost: number; ghostT: number;
  /** Per chip: start time, x (bar pixels), x speed, y speed. */
  chips: Float32Array; next: number;
};

/** A bar's brick colours: its face, lit top, shaded end, the hole a lost
 * brick leaves and the crack it shows while crumbling. */
export type BrickPalette = { face: string; light: string; shade: string; hole: string; crack: string };
/** Enemies' bricks are the keep's red; the player's (troops, Masons, their
 * buildings) a lighter blue than their navy outlines. Add a palette here and
 * pick it in `paletteOf*` for a new kind of bar. */
export const BAR_PALETTES = {
  enemy: { face: FACE, light: LIGHT, shade: SHADE, hole: HOLE, crack: CRACK },
  friend: { face: "#3d6cb4", light: "#6b98da", shade: "#233f78", hole: "#0c1224", crack: "#0a1636" },
} as const satisfies Record<string, BrickPalette>;
export type BarSide = keyof typeof BAR_PALETTES;
const SIDES = Object.keys(BAR_PALETTES) as BarSide[];

/** Whose a soldier is: the opposing native army in a raid is the enemy's. */
export const soldierSide = (u: { raidEnemy?: boolean }): BarSide => u.raidEnemy ? "enemy" : "friend";
/** Whose a building is: the player's own unless the battle says it is not (a raid's native castle). */
export const buildingSide = (sim: DefendSim, b: Building): BarSide => sim.ownsBuilding(b) ? "friend" : "enemy";

class Tracker {
  readonly enemies = new Map<number, Bar>();
  readonly soldiers = new Map<number, Bar>();
  readonly civilians = new Map<number, Bar>();
  readonly buildings = new Map<number, Bar>();
  frame = 0; time = -Infinity;
}
const trackers = new WeakMap<DefendSim, Tracker>();

/** One bar to draw this frame: reused objects, so a frame allocates nothing. */
type Shown = { bar: Bar; x: number; y: number; alpha: number; side: BarSide };
const shown: Shown[] = [];
let count = 0;
const wormSeen = new Set<string>();

function newBar(frac: number, cd: number, frame: number): Bar {
  const chips = new Float32Array(CHIPS * 4);
  for (let i = 0; i < CHIPS; i++) chips[i * 4] = -Infinity;
  return { frac, cd, last: -Infinity, seen: frame, ghost: frac, ghostT: -Infinity, chips, next: 0 };
}

/** Where a health share's edge falls along the bar, in bar pixels. */
export function edgeX(frac: number): number {
  const f = Math.max(0, Math.min(1, frac)) * BRICKS, i = Math.min(BRICKS - 1, Math.floor(f));
  return 1 + i * STEP + BRICK_W * (f - i);
}

/** Small deterministic noise for chip flight, 0–1. */
const noise = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Notes this frame's health and cooldown, returning true when the bar is triggered. */
function note(bar: Bar, id: number, frac: number, cd: number, now: number, mode: HealthbarMode): boolean {
  const was = bar.frac;
  let trigger = false;
  if (frac < was - 1e-9) {
    trigger = mode !== "never";
    if (now - bar.ghostT >= CRUMBLE) bar.ghost = was;
    bar.ghostT = now;
    // A chip from the new edge, and another as a whole brick breaks.
    const broke = Math.floor(was * BRICKS - 1e-9) !== Math.floor(frac * BRICKS - 1e-9);
    for (let n = broke ? 2 : 1; n > 0; n--) {
      const slot = bar.next++ % CHIPS, k = slot * 4, r = noise(id, bar.next);
      bar.chips[k] = now; bar.chips[k + 1] = edgeX(frac) + (n - 1) * 0.5;
      bar.chips[k + 2] = (r - 0.3) * 24; bar.chips[k + 3] = -(14 + noise(bar.next, id) * 10);
    }
  } else if (frac > was + 1e-9) {
    trigger = mode === "change";
    if (frac >= bar.ghost) bar.ghostT = -Infinity;
  }
  if (mode === "action" && cd > bar.cd + 1e-6) trigger = true;
  bar.frac = frac; bar.cd = cd;
  if (trigger) bar.last = now;
  return trigger;
}

/** How opaque a bar is: whole for `HEALTHBAR_HOLD` seconds after its trigger, then fading. */
export function barAlpha(last: number, now: number, mode: HealthbarMode): number {
  if (mode === "always") return 1;
  if (mode === "never") return 0;
  const age = now - last;
  if (age < HEALTHBAR_HOLD) return 1;
  return Math.max(0, 1 - (age - HEALTHBAR_HOLD) / HEALTHBAR_FADE);
}

function track(map: Map<number, Bar>, t: Tracker, id: number, frac: number, cd: number, now: number, mode: HealthbarMode): Bar {
  let bar = map.get(id);
  if (!bar) { bar = newBar(frac, cd, t.frame); map.set(id, bar); }
  else note(bar, id, frac, cd, now, mode);
  bar.seen = t.frame;
  return bar;
}

function queue(bar: Bar, x: number, y: number, alpha: number, side: BarSide) {
  const s = shown[count] ??= { bar, x: 0, y: 0, alpha: 0, side };
  s.bar = bar; s.x = x; s.y = y; s.alpha = alpha; s.side = side; count++;
}

/** The bars' tracker for `sim`, started afresh when its clock runs backwards (a replay or a resume). */
function trackerFor(sim: DefendSim): Tracker {
  let t = trackers.get(sim);
  if (!t || sim.time < t.time - 0.5) { t = new Tracker(); trackers.set(sim, t); }
  t.time = sim.time; t.frame++;
  return t;
}

/** Every bar that shows now, tracked and queued; returns how many. Exported for tests. */
export function collectHealthbars(sim: DefendSim, mode: HealthbarMode, px: number): number {
  count = 0;
  if (mode === "never") return 0;
  const t = trackerFor(sim), now = sim.time, k = barPixel(px), half = BAR_W * k / 2, lift = (BAR_H + 1) * k;
  wormSeen.clear();
  for (const e of sim.enemies) {
    if (e.raidProxy || e.fortressPart || e.hp <= 0 || isBlightWorm(e.kind) && e.untargetable || (e.burrow && e.burrow > 0) || e.leader !== undefined) continue;
    let hp = e.hp, max = e.maxHp;
    // A Blight Worm shows one bar a kind, for all its living segments.
    if (isBlightWorm(e.kind)) {
      if (wormSeen.has(e.kind)) continue;
      wormSeen.add(e.kind); hp = 0; max = 0;
      for (const o of sim.enemies) if (o.kind === e.kind && o.hp > 0) { hp += o.hp; max += o.maxHp; }
    }
    const bar = track(t.enemies, t, e.id, max > 0 ? hp / max : 0, e.cd, now, mode);
    const alpha = barAlpha(bar.last, now, mode);
    if (alpha <= 0) continue;
    const at = gaitPosition(e, now);
    queue(bar, Math.round(at.x * px - half), Math.round((at.y - enemySize(e) / 2) * px) - lift, alpha, "enemy");
  }
  for (const u of sim.soldiers) {
    if (u.hp <= 0 || garrisoned(u)) continue;
    const bar = track(t.soldiers, t, u.id, u.maxHp > 0 ? u.hp / u.maxHp : 0, u.cd, now, mode);
    const alpha = barAlpha(bar.last, now, mode);
    if (alpha > 0) queue(bar, Math.round(u.x * px - half), Math.round((u.y - 0.45) * px) - lift, alpha, soldierSide(u));
  }
  for (const u of sim.civilians) {
    if (u.hp <= 0) continue;
    const bar = track(t.civilians, t, u.id, u.maxHp > 0 ? u.hp / u.maxHp : 0, u.bowCd ?? 0, now, mode);
    const alpha = barAlpha(bar.last, now, mode);
    if (alpha > 0) queue(bar, Math.round(u.x * px - half), Math.round((u.y - 0.35) * px) - lift, alpha, "friend");
  }
  const cooldowns = sim.towerCooldowns;
  for (const b of sim.map.buildings) {
    if (b.hidden || NO_BAR.has(b.kind) || !sim.intact(b) || rebuildShowing(sim, b.id)) continue;
    const max = sim.maxHp[b.id];
    if (!(max > 0)) continue;
    const bar = track(t.buildings, t, b.id, sim.hp[b.id] / max, cooldowns.get(b.id) ?? 0, now, mode);
    const alpha = barAlpha(bar.last, now, mode);
    if (alpha > 0) queue(bar, Math.round((b.rect.x + b.rect.w / 2) * px - half), Math.round(b.rect.y * px) - lift, alpha, buildingSide(sim, b));
  }
  if (t.frame % 120 === 0) for (const map of [t.enemies, t.soldiers, t.civilians, t.buildings]) for (const [id, bar] of map) if (bar.seen !== t.frame) map.delete(id);
  return count;
}

/** A bar pixel in canvas units: half an art pixel, so a bar is about a cell
 * wide at every zoom. */
export const barPixel = (px: number) => px / 16;

/** Fills the stretch of bricks from share `from` to share `to` (mortar left
 * between), onto the current path. */
function bricks(c: CanvasRenderingContext2D, x: number, y: number, k: number, from: number, to: number) {
  for (let i = 0; i < BRICKS; i++) {
    const a = Math.max(0, Math.min(1, from * BRICKS - i)), b = Math.max(0, Math.min(1, to * BRICKS - i));
    if (b <= a) continue;
    const x0 = Math.ceil(a * BRICK_W - 1e-9) * k, x1 = Math.ceil(b * BRICK_W - 1e-9) * k;
    if (x1 > x0) c.rect(x + (1 + i * STEP) * k + x0, y + k, x1 - x0, BRICK_H * k);
  }
}

/** Each palette's whole bar, every brick standing, one pixel a bar pixel; drawn scaled. */
const wholes = new Map<BarSide, HTMLCanvasElement>();
function sprite(side: BarSide): HTMLCanvasElement {
  let s = wholes.get(side);
  if (s) return s;
  const k = 1, p: BrickPalette = BAR_PALETTES[side];
  s = document.createElement("canvas"); wholes.set(side, s);
  s.width = BAR_W * k; s.height = BAR_H * k;
  const c = s.getContext("2d")!;
  c.fillStyle = MORTAR; c.fillRect(0, 0, s.width, s.height);
  for (let i = 0; i < BRICKS; i++) {
    const x = (1 + i * STEP) * k, y = k;
    c.fillStyle = p.face; c.fillRect(x, y, BRICK_W * k, BRICK_H * k);
    c.fillStyle = p.light; c.fillRect(x, y, (BRICK_W - 1) * k, k);
    c.fillStyle = p.shade; c.fillRect(x + (BRICK_W - 1) * k, y, k, BRICK_H * k);
  }
  return s;
}

/** Draws every bar that shows (`collectHealthbars` first), a few passes over
 * them all: whole bars stamped from one sprite, the holes of lost brick, the
 * crumbling stretch and the falling chips. */
function paintHealthbars(c: CanvasRenderingContext2D, px: number, now: number, reduceMotion: boolean) {
  if (!count) return;
  const k = barPixel(px), w = BAR_W * k, h = BAR_H * k, alpha0 = c.globalAlpha;
  const smooth = c.imageSmoothingEnabled; c.imageSmoothingEnabled = false;
  let alpha = alpha0;
  const set = (a: number) => { if (a * alpha0 !== alpha) c.globalAlpha = alpha = a * alpha0; };
  for (let i = 0; i < count; i++) { const s = shown[i]; set(s.alpha); c.drawImage(sprite(s.side), s.x, s.y, w, h); }
  // Lost brick: a path a palette, refilled whenever the alpha changes.
  for (const side of SIDES) {
    c.fillStyle = BAR_PALETTES[side].hole; c.beginPath();
    for (let i = 0; i < count; i++) {
      const s = shown[i];
      if (s.side !== side || s.bar.frac >= 1) continue;
      if (s.alpha * alpha0 !== alpha) { c.fill(); c.beginPath(); set(s.alpha); }
      bricks(c, s.x, s.y, k, s.bar.frac, 1);
    }
    c.fill();
  }
  if (!reduceMotion) for (let i = 0; i < count; i++) {
    const s = shown[i], bar = s.bar, age = now - bar.ghostT, p: BrickPalette = BAR_PALETTES[s.side];
    if (age >= 0 && age < CRUMBLE && bar.ghost > bar.frac) {
      set(s.alpha); c.fillStyle = age < CRUMBLE_BRIGHT ? p.light : p.crack;
      c.beginPath(); bricks(c, s.x, s.y, k, bar.frac, bar.ghost); c.fill();
    }
    for (let n = 0; n < CHIPS; n++) {
      const j = n * 4, t = now - bar.chips[j];
      if (!(t >= 0 && t < CHIP_LIFE)) continue;
      const cx = bar.chips[j + 1] + bar.chips[j + 2] * t, cy = 1 + bar.chips[j + 3] * t + GRAVITY * t * t / 2;
      set(s.alpha * (1 - t / CHIP_LIFE * 0.5)); c.fillStyle = n % 2 ? p.light : p.face;
      c.fillRect(s.x + Math.round(cx) * k, s.y + Math.round(cy) * k, k, k);
    }
  }
  if (alpha !== alpha0) c.globalAlpha = alpha0;
  c.imageSmoothingEnabled = smooth;
}

/** Brick health bars for every unit and building that shows one under `mode`. */
export function drawHealthbars({ c, px }: Brush, sim: DefendSim, mode: HealthbarMode, reduceMotion = false) {
  if (collectHealthbars(sim, mode, px)) paintHealthbars(c, px, sim.time, reduceMotion);
}

/** The enemies whose bars show now, in drawing order. For tests. */
export function healthbarEnemies(sim: DefendSim, mode: HealthbarMode = "always"): Enemy[] {
  collectHealthbars(sim, mode, 32);
  const t = trackers.get(sim)!, out: Enemy[] = [];
  for (let i = 0; i < count; i++) for (const e of sim.enemies) if (t.enemies.get(e.id) === shown[i].bar) out.push(e);
  return out;
}
