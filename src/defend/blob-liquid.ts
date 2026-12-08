/** How liquid Blob Darklings move and splash, as kernels for the GPU field
 * (`blob-field.ts`). Presentation only: the battle (`blobs.ts`) decides
 * where blobs are and how much they hold; this decides how they wobble.
 *
 * - **Size.** A blob's radius follows the cube root of its mass, as a drop
 *   of liquid would: a Darkling's brood of 10 about a third of a cell
 *   across, two pooled Significants (1000) about one and a half cells.
 *   Every hit shrinks it.
 * - **Creep.** Each blob is three kernels on its heading: a body, a front
 *   lobe that reaches out and a rear lobe that is hauled in after it, in a
 *   slug's rhythm paced by the distance it covers, with a slow sideways
 *   sway. Standing still it settles round and breathes.
 * - **Wrapping.** A blob held against a building or wall spreads round it
 *   over four seconds, easing in and out: a film of small kernels along the
 *   faces of the building's cells nearest it (kept once found, so it
 *   outlives the building), as far as its mass reaches, thinning towards
 *   the tip, while its body sinks into the film. When the building falls or
 *   the blob moves on, the film shrinks back and is drawn into the blob
 *   over 1.8 seconds.
 * - **Blight Cores.** A blob reeled in by a core (`Enemy.blob.tether`) is a
 *   teardrop: its round head leads toward the core and a tail of shrinking
 *   kernels trails behind, longer as it speeds up. The core and its
 *   threads are drawn over the liquid (`blight-core-art.ts`).
 * - **Merging.** Surface tension (the seams in `blob-field.ts`) holds
 *   pressing blobs apart until the battle merges them. Absorbed blobs
 *   (`DefendSim.blobFlows`) then slide into the blob that took them in, and
 *   an elastic ripple rings out across it from where they met.
 * - **Splashes.** Every blow sprays droplets (`Effect.blob`): back towards
 *   a sword or shot from where it landed, out from a blast, all round when
 *   a blob dies. They arc up and fall, then soak away, all within the
 *   effect's 0.6 seconds, and a small ripple runs from the wound. Droplets
 *   are a hash of the effect's seed: no state, no random draws. */
import { ENEMIES } from "./catalog.ts";
import { BLOB_MASS, BLOB_RADIUS, BLOB_SIM, type BlobKind } from "./blobs.ts";
import { BODY, KERNEL_EDGE, SPRAY, type BlobField } from "./blob-field.ts";
import { lurches } from "./blight-gait.ts";
import { ART } from "./art-scale.ts";
import { CELLS_H, CELLS_W, cellIndex } from "./grid.ts";
import type { DefendSim, Enemy, Effect } from "./sim.ts";
import { sideTable } from "./side-tables.ts";

type LiquidSim = Pick<DefendSim, "blobFlows" | "livingEnemy" | "effects"> & Partial<Pick<DefendSim, "map" | "intact">>;

export const LIQUID = {
  /** Radius in cells of a blob of mass m: `size` × ∛m. */
  size: BLOB_RADIUS,
  /** Cells covered per creep cycle, per cell of radius. */
  stride: 2.6,
  /** Seconds per breath when still. */
  breath: 1.7,
  /** How far the lobes sit from the body, in radii, and how far the creep
   * swings them. */
  lobe: 0.5,
  swing: 0.35,
  /** The seconds a splash lasts (the sim's effects all last 0.6). */
  splash: 0.6,
  /** Seconds to spread fully round a building, and to draw back in off it. */
  wrap: 4,
  unwrap: 1.8,
  /** Droplets' fall, in cells a second squared. */
  gravity: 9,
} as const;

/** A blob's mass: its health in battle, or for a Darkling drawn without
 * battle blobs, its brood's mass scaled by the health it has left. */
export function liquidMass(e: Pick<Enemy, "kind" | "hp" | "maxHp" | "blob">) {
  if (e.blob) return Math.max(0, e.hp);
  const brood = BLOB_MASS[e.kind as BlobKind] ?? ENEMIES[e.kind].hp;
  return brood * Math.max(0, Math.min(1, e.hp / Math.max(1e-9, e.maxHp)));
}
/** Radius in cells. */
export const liquidRadius = (mass: number) => LIQUID.size * Math.cbrt(Math.max(BLOB_SIM.minMass, mass));

type Creep = { x: number; y: number; angle: number; travelled: number; time: number; moved: number; wrap: number; wall: number; qx: number; qy: number; film: Float32Array | null; held: number; clinging: boolean };
const creeps = sideTable<Enemy, Creep>("blobLiquid.creeps");

const hash = (a: number, b: number) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Screen mapping: cell `x, y` → pixels, and cells → pixels. */
export type View = { a: number; e: number; d: number; f: number; px: number };
const sx = (v: View, x: number) => v.a * x * v.px + v.e;
const sy = (v: View, y: number) => v.d * y * v.px + v.f;

/** The nearest point on an intact building's cells within `reach` of
 * `x, y`, and the building, or null. */
function wallNear(sim: LiquidSim, x: number, y: number, reach: number) {
  const map = sim.map, intact = sim.intact;
  if (!map || !intact) return null;
  let best: { id: number; x: number; y: number; d: number } | null = null;
  for (let cy = Math.floor(y - reach); cy <= Math.floor(y + reach); cy++) for (let cx = Math.floor(x - reach); cx <= Math.floor(x + reach); cx++) {
    if (cx < 0 || cy < 0 || cx >= CELLS_W || cy >= CELLS_H) continue;
    const id = map.owner[cellIndex(cx, cy)];
    if (id === undefined || id < 0) continue;
    const qx = Math.max(cx, Math.min(cx + 1, x)), qy = Math.max(cy, Math.min(cy + 1, y)), d = Math.hypot(qx - x, qy - y);
    if (d > reach || (best && d >= best.d) || !intact.call(sim, map.buildings[id])) continue;
    best = { id, x: qx, y: qy, d };
  }
  return best;
}

/** The open faces of building `id`'s cells within `reach` of `qx, qy`,
 * sampled every `step` cells: x, y, outward normal and distance from the
 * contact point, five numbers a point, nearest first. Faces against its
 * own cells or a neighbour's are closed. */
function filmPoints(sim: LiquidSim, id: number, qx: number, qy: number, reach: number, step: number) {
  const map = sim.map!, out: number[][] = [];
  const owns = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < CELLS_W && cy < CELLS_H && map.owner[cellIndex(cx, cy)] === id;
  // Each face: start corner, direction along it, outward normal.
  const faces = [[0, 0, 1, 0, 0, -1], [1, 0, 0, 1, 1, 0], [1, 1, -1, 0, 0, 1], [0, 1, 0, -1, -1, 0]] as const;
  const n = Math.max(1, Math.round(1 / step));
  for (let cy = Math.floor(qy - reach) - 1; cy <= Math.floor(qy + reach); cy++) for (let cx = Math.floor(qx - reach) - 1; cx <= Math.floor(qx + reach); cx++) {
    if (!owns(cx, cy)) continue;
    for (const [fx, fy, dx, dy, nx, ny] of faces) {
      const ncx = cx + nx, ncy = cy + ny;
      if (ncx < 0 || ncy < 0 || ncx >= CELLS_W || ncy >= CELLS_H || map.owner[cellIndex(ncx, ncy)] >= 0) continue;
      for (let i = 0; i < n; i++) {
        const along = (i + 0.5) / n, px = cx + fx + dx * along, py = cy + fy + dy * along, d = Math.hypot(px - qx, py - qy);
        if (d <= reach) out.push([px, py, nx, ny, d]);
      }
    }
  }
  return Float32Array.from(out.sort((a, b) => a[4] - b[4]).flat());
}

/** The film round a building: `points` (`filmPoints`) out to `spread` of
 * the blob's reach, each `pull` of the way drawn back into the blob at
 * `bx, by` (0 while it clings, 1 once it has let go). */
function film(field: BlobField, v: View, points: Float32Array, r: number, spread: number, bx: number, by: number, pull: number) {
  const k = v.a * v.px / KERNEL_EDGE, thick = Math.max(0.09, 0.4 * r);
  const reach = spread * filmReach(r);
  if (reach < 0.05) return;
  for (let i = 0; i < points.length; i += 5) {
    const d = points[i + 4];
    if (d > reach) break;
    const t = thick * (1 - 0.5 * d / reach) * (1 - 0.4 * pull);
    const px = points[i] + points[i + 2] * t * 0.3, py = points[i + 1] + points[i + 3] * t * 0.3;
    field.add(sx(v, px + (bx - px) * pull), sy(v, py + (by - py) * pull), t * k, 0.85);
  }
}
/** How far a blob of radius `r` can spread round a building, in cells. */
const filmReach = (r: number) => Math.min(4, Math.PI * r * r * 0.7 / Math.max(0.09, 0.4 * r) + r);

/** The kernels of one blob at battle time `time`. */
function splatBlob(field: BlobField, v: View, sim: LiquidSim, e: Enemy, time: number | undefined, still: boolean) {
  const mass = liquidMass(e), r = liquidRadius(mass);
  let s = creeps.get(e);
  if (!s) creeps.set(e, (s = { x: e.x, y: e.y, angle: e.facing ? Math.atan2(e.facing.y, e.facing.x) : Math.PI / 2, travelled: hash(e.id, 7) * 10, time: time ?? 0, moved: -1e9, wrap: 0, wall: -1, qx: 0, qy: 0, film: null, held: 0, clinging: false }));
  let dt = 0;
  if (time !== undefined && !still) {
    dt = time - s.time;
    if (dt < 0 || dt > 1) { s.x = e.x; s.y = e.y; dt = 0; }
    else if (dt > 0) {
      const dx = e.x - s.x, dy = e.y - s.y, moved = Math.hypot(dx, dy);
      if (moved > 0.0015) {
        let turn = Math.atan2(dy, dx) - s.angle;
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
        s.angle += turn * Math.min(1, dt * 6);
        s.travelled += moved / Math.max(0.05, r * LIQUID.stride);
        s.moved = time;
      }
      s.x = e.x; s.y = e.y;
    }
    s.time = time;
  }
  const t = time ?? 0;
  const moving = still ? 0 : Math.min(1, Math.max(0, 1 - (t - s.moved) * 3));
  // Held against a building, it spreads round it, slowly, and when the
  // building falls or it moves on, the film lets go and is drawn back in.
  const wall = wallNear(sim, e.x, e.y, r + 0.1);
  if (wall && wall.id !== s.wall && s.wrap <= 0.02) { s.wall = wall.id; s.film = null; }
  const clinging = !!wall && wall.id === s.wall && moving < 0.5;
  if (clinging && (!s.film || Math.hypot(wall!.x - s.qx, wall!.y - s.qy) > 0.25)) {
    s.qx = wall!.x; s.qy = wall!.y;
    s.film = filmPoints(sim, s.wall, s.qx, s.qy, filmReach(r), Math.max(0.09, 0.4 * r) * 1.1);
  }
  if (clinging !== s.clinging) { s.clinging = clinging; s.held = s.wrap; }
  s.wrap = still ? (clinging ? 1 : 0) : Math.max(0, Math.min(1, s.wrap + (clinging ? dt / LIQUID.wrap : -dt / LIQUID.unwrap)));
  if (s.wrap > 0.02 && s.film) {
    const ease = (u: number) => u * u * (3 - 2 * u);
    // Letting go, it is drawn in along its length as it shrinks back.
    const pull = clinging || s.held <= 0 ? 0 : 1 - ease(s.wrap / s.held);
    film(field, v, s.film, r, ease(s.wrap), e.x, e.y, pull);
  } else if (!clinging) s.film = null;
  const sink = 1 - 0.3 * s.wrap;
  const phase = s.travelled * Math.PI * 2;
  const breath = still ? 0 : Math.sin(t * Math.PI * 2 / LIQUID.breath + e.id) * 0.06;
  const hx = Math.cos(s.angle), hy = Math.sin(s.angle);
  const sway = still ? 0 : Math.sin(t * 1.3 + e.id * 1.7) * 0.12 * r;
  const k = v.a * v.px / KERNEL_EDGE, body = r * (1 + breath) * sink;
  const cx = e.x - hy * sway, cy = e.y + hx * sway;
  // Reeled in by a Blight Core: a teardrop, round head first, its tail
  // drawn out behind it the faster it flies.
  const core = e.blob?.tether !== undefined ? sim.livingEnemy(e.blob.tether) : undefined;
  if (core) {
    const dx = core.x - e.x, dy = core.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const C = BLOB_SIM.core, speed = Math.min(C.maxPull, C.pull * Math.max(0, t - (e.blob!.tetherT ?? t)));
    const stretch = 0.4 + 0.6 * speed / C.maxPull;
    field.add(sx(v, e.x), sy(v, e.y), r * 0.95 * k, 1, BODY);
    for (const [back, size] of [[0.85, 0.68], [1.55, 0.46], [2.2, 0.28]] as const)
      field.add(sx(v, e.x - ux * r * back * (0.6 + stretch)), sy(v, e.y - uy * r * back * (0.6 + stretch)), r * size * k, 0.8);
    return;
  }
  field.add(sx(v, cx), sy(v, cy), body * k, 1, BODY);
  // Front lobe reaching out, rear lobe hauled in half a cycle later.
  const reach = LIQUID.lobe + LIQUID.swing * Math.sin(phase) * moving;
  const haul = LIQUID.lobe + LIQUID.swing * Math.sin(phase + Math.PI) * moving;
  const lobe = 0.72 * r * sink;
  field.add(sx(v, cx + hx * r * reach), sy(v, cy + hy * r * reach), lobe * k * (1 + 0.1 * Math.sin(phase + 1)), 0.75);
  field.add(sx(v, cx - hx * r * haul), sy(v, cy - hy * r * haul), lobe * k * 0.92, 0.7);
}

/** Rings running out across the liquid, in cells and battle seconds. */
type Ripple = { x: number; y: number; t0: number; amp: number; speed: number; band: number; life: number };
let ripples: Ripple[] = [];
const rippled = new WeakSet<object>();

/** Every Darkling in `enemies` as liquid, absorbed blobs flowing in,
 * splashes and ripples, into `field`. */
export function splatLiquid(field: BlobField, v: View, sim: LiquidSim, enemies: readonly Enemy[], time: number | undefined, still: boolean) {
  for (const e of enemies) if (lurches(e)) splatBlob(field, v, sim, e, time, still);
  const k = v.a * v.px / KERNEL_EDGE, art = 1 / ART;
  const live = time !== undefined && !still;
  for (const f of sim.blobFlows) {
    const into = sim.livingEnemy(f.into);
    if (!into) continue;
    const u = Math.min(1, f.t / BLOB_SIM.flow), ease = u * u * (3 - 2 * u);
    const r = liquidRadius(f.mass) * (1 - ease * 0.85);
    field.add(sx(v, f.x + (into.x - f.x) * ease), sy(v, f.y + (into.y - f.y) * ease), r * k, 1);
    if (live && !rippled.has(f)) {
      // Surface tension gives way: a ring from where they met.
      rippled.add(f);
      const R = liquidRadius(liquidMass(into)), dx = f.x - into.x, dy = f.y - into.y, d = Math.hypot(dx, dy) || 1;
      ripples.push({ x: into.x + dx / d * R, y: into.y + dy / d * R, t0: time - f.t, amp: Math.max(1.2 * art, Math.min(3 * art, 0.45 * R)), speed: Math.max(0.5, R * 3.2), band: Math.max(1.2 * art, 0.3 * R), life: 0.8 });
    }
  }
  for (const fx of sim.effects) if (fx.blob) {
    splash(field, v, fx);
    if (live && fx.heading !== undefined && !rippled.has(fx)) {
      rippled.add(fx);
      const reach = fx.r * 0.45;
      ripples.push({ x: fx.x + Math.cos(fx.heading) * reach, y: fx.y + Math.sin(fx.heading) * reach, t0: time - fx.t, amp: art * (fx.blob > 20 ? 1.6 : 1), speed: Math.max(0.6, fx.r * 2.5), band: art, life: 0.4 });
    }
  }
  if (!live) return;
  const px = v.a * v.px;
  ripples = ripples.filter(w => time >= w.t0 && time - w.t0 < w.life);
  for (const w of ripples) {
    const age = time - w.t0, left = 1 - age / w.life;
    field.ripple(sx(v, w.x), sy(v, w.y), w.speed * age * px, w.amp * px, w.band * px, left * left);
  }
}

/** One splash's droplets: flung up in an arc, landing and soaking away. */
function splash(field: BlobField, v: View, fx: Effect) {
  const m = fx.blob!, seed = fx.seed ?? 0, age = Math.min(fx.t, LIQUID.splash);
  const aimed = fx.heading !== undefined, spread = fx.spread ?? Math.PI;
  const n = Math.max(4, Math.min(aimed ? 14 : 18, Math.round(4 + Math.sqrt(m) * 1.5)));
  const k = v.a * v.px / KERNEL_EDGE, art = 1 / ART;
  const ox = aimed ? fx.x + Math.cos(fx.heading!) * fx.r * 0.45 : fx.x, oy = aimed ? fx.y + Math.sin(fx.heading!) * fx.r * 0.45 : fx.y;
  const drop = Math.max(art, liquidRadius(m / n) * 0.55), far = 0.45 + 0.15 * Math.log2(1 + m);
  for (let i = 0; i < n; i++) {
    const a = aimed ? fx.heading! + (2 * hash(seed, i) - 1) * spread : (i + hash(seed, i) * 0.8) / n * Math.PI * 2;
    const reach = far * (0.5 + 0.8 * hash(i, seed + 3));
    const up = 1 + hash(seed + 11, i), flight = 2 * up / LIQUID.gravity;
    const tt = Math.min(age, flight), height = up * tt - 0.5 * LIQUID.gravity * tt * tt;
    const soak = age > flight ? Math.max(0, 1 - (age - flight) / Math.max(0.05, LIQUID.splash - flight)) : 1 - 0.2 * tt / flight;
    const size = drop * (0.7 + 0.5 * hash(seed + 5, i)) * soak;
    const dist = art * 1.5 + reach * tt / flight;
    field.add(sx(v, ox + Math.cos(a) * dist), sy(v, oy + Math.sin(a) * dist * 0.85 - height), size * k, 1, SPRAY);
  }
}
