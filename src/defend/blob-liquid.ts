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
 *   sway. Standing still it settles round and breathes. A struck blob
 *   flashes and bulges for a moment.
 * - **Merging.** Absorbed blobs (`DefendSim.blobFlows`) slide into the blob
 *   that took them in while draining; the field joins them with a neck.
 * - **Splashes.** Blob splashes (`Effect.blob`) fling droplets out from
 *   where the blow landed, more and farther for more mass; they slow,
 *   shrink and soak away within the effect's 0.6 seconds. Droplets are a
 *   hash of the effect's seed: no state, no random draws. */
import { ENEMIES } from "./catalog.ts";
import { BLOB_MASS, BLOB_SIM, type BlobKind } from "./blobs.ts";
import { KERNEL_EDGE, type BlobField } from "./blob-field.ts";
import { lurches } from "./blight-gait.ts";
import type { DefendSim, Enemy, Effect } from "./sim.ts";

export const LIQUID = {
  /** Radius in cells of a blob of mass m: `size` × ∛m. */
  size: 0.07,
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
} as const;

/** A blob's mass: its health in battle, or for a Darkling drawn without
 * battle blobs, its brood's mass scaled by the health it has left. */
export function liquidMass(e: Pick<Enemy, "kind" | "hp" | "maxHp" | "blob">) {
  if (e.blob) return Math.max(0, e.hp);
  const brood = BLOB_MASS[e.kind as BlobKind] ?? ENEMIES[e.kind].hp;
  return brood * Math.max(0, Math.min(1, e.hp / Math.max(1e-9, e.maxHp)));
}
/** Radius in cells. */
export const liquidRadius = (mass: number) => LIQUID.size * Math.cbrt(Math.max(0.5, mass));

type Creep = { x: number; y: number; angle: number; travelled: number; time: number; moved: number; hp: number; bulge: number };
const creeps = new WeakMap<Enemy, Creep>();

const hash = (a: number, b: number) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Screen mapping: cell `x, y` → pixels, and cells → pixels. */
export type View = { a: number; e: number; d: number; f: number; px: number };
const sx = (v: View, x: number) => v.a * x * v.px + v.e;
const sy = (v: View, y: number) => v.d * y * v.px + v.f;

/** The kernels of one blob at battle time `time`. */
function splatBlob(field: BlobField, v: View, e: Enemy, time: number | undefined, still: boolean) {
  const mass = liquidMass(e), r = liquidRadius(mass);
  let s = creeps.get(e);
  if (!s) creeps.set(e, (s = { x: e.x, y: e.y, angle: e.facing ? Math.atan2(e.facing.y, e.facing.x) : Math.PI / 2, travelled: hash(e.id, 7) * 10, time: time ?? 0, moved: -1e9, hp: e.hp, bulge: 0 }));
  if (time !== undefined && !still) {
    const dt = time - s.time;
    if (dt < 0 || dt > 1) { s.x = e.x; s.y = e.y; s.hp = e.hp; }
    else if (dt > 0) {
      const dx = e.x - s.x, dy = e.y - s.y, moved = Math.hypot(dx, dy);
      if (moved > 0.0015) {
        let turn = Math.atan2(dy, dx) - s.angle;
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
        s.angle += turn * Math.min(1, dt * 6);
        s.travelled += moved / Math.max(0.05, r * LIQUID.stride);
        s.moved = time;
      }
      if (e.hp < s.hp - 1e-9) s.bulge = 1;
      s.bulge = Math.max(0, s.bulge - dt * 5);
      s.x = e.x; s.y = e.y; s.hp = e.hp;
    }
    s.time = time;
  }
  const t = time ?? 0;
  const moving = still ? 0 : Math.min(1, Math.max(0, 1 - (t - s.moved) * 3));
  const phase = s.travelled * Math.PI * 2;
  const breath = still ? 0 : Math.sin(t * Math.PI * 2 / LIQUID.breath + e.id) * 0.06;
  const hx = Math.cos(s.angle), hy = Math.sin(s.angle);
  const sway = still ? 0 : Math.sin(t * 1.3 + e.id * 1.7) * 0.12 * r;
  const flash = e.flash > 0 ? Math.min(1, e.flash / 0.12) : 0;
  const k = v.a * v.px / KERNEL_EDGE, body = r * (1 + breath + s.bulge * 0.18);
  const cx = e.x - hy * sway, cy = e.y + hx * sway;
  field.add(sx(v, cx), sy(v, cy), body * k, 1, flash);
  // Front lobe reaching out, rear lobe hauled in half a cycle later.
  const reach = LIQUID.lobe + LIQUID.swing * Math.sin(phase) * moving;
  const haul = LIQUID.lobe + LIQUID.swing * Math.sin(phase + Math.PI) * moving;
  const lobe = 0.72 * r;
  field.add(sx(v, cx + hx * r * reach), sy(v, cy + hy * r * reach), lobe * k * (1 + 0.1 * Math.sin(phase + 1)), 0.75, flash);
  field.add(sx(v, cx - hx * r * haul), sy(v, cy - hy * r * haul), lobe * k * 0.92, 0.7, flash);
}

/** Every Darkling in `enemies` as liquid, absorbed blobs flowing in and
 * splashes, into `field`. */
export function splatLiquid(field: BlobField, v: View, sim: Pick<DefendSim, "blobFlows" | "livingEnemy" | "effects">, enemies: readonly Enemy[], time: number | undefined, still: boolean) {
  for (const e of enemies) if (lurches(e)) splatBlob(field, v, e, time, still);
  const k = v.a * v.px / KERNEL_EDGE;
  for (const f of sim.blobFlows) {
    const into = sim.livingEnemy(f.into);
    if (!into) continue;
    const u = Math.min(1, f.t / BLOB_SIM.flow), ease = u * u * (3 - 2 * u);
    const r = liquidRadius(f.mass) * (1 - ease * 0.85);
    field.add(sx(v, f.x + (into.x - f.x) * ease), sy(v, f.y + (into.y - f.y) * ease), r * k, 1);
  }
  for (const fx of sim.effects) if (fx.blob) splash(field, v, fx);
}

/** One splash's droplets. */
function splash(field: BlobField, v: View, fx: Effect) {
  const m = fx.blob!, seed = fx.seed ?? 0, u = Math.min(1, fx.t / LIQUID.splash);
  const n = Math.max(3, Math.min(16, Math.round(2 + Math.sqrt(m) * 0.9)));
  const drop = liquidRadius(m / n) * 0.9, k = v.a * v.px / KERNEL_EDGE;
  const reach = (liquidRadius(m) * 1.4 + 0.35) * (1 - (1 - u) * (1 - u) * (1 - u));
  const fade = Math.pow(1 - u, 0.8);
  for (let i = 0; i < n; i++) {
    const a = (i + hash(seed, i) * 0.8) / n * Math.PI * 2, far = reach * (0.45 + 0.75 * hash(i, seed + 3));
    const size = drop * (0.6 + 0.6 * hash(seed + 5, i)) * fade;
    field.add(sx(v, fx.x + Math.cos(a) * far), sy(v, fx.y + Math.sin(a) * far * 0.85), size * k, 1);
  }
}
