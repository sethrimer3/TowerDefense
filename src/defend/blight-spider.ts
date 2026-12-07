/** The Blight Spider: a black spider that skitters ahead of the Darkling
 * hordes of waves 3–19 and bursts into six Darklings when it dies (its
 * catalog `splits`; the sim throws them wider than other broods,
 * `BLIGHT_SPIDER.burst`).
 *
 * Its stride is presentation only: the simulation moves the body as it
 * moves every ground enemy; here a render-side record turns the spider
 * toward where it is going and steps its legs by the distance covered. */
import type { EnemyKind } from "./catalog.ts";
import type { Enemy } from "./sim.ts";
import { SPIDER_STEPS } from "./blight-spider-shapes.ts";
import { sideTable } from "./side-tables.ts";

export const BLIGHT_SPIDER = {
  /** Its brood is thrown this many of its half-sizes from where it fell. */
  burst: 2.4,
  /** Cells covered per leg frame. */
  stride: 0.07,
  /** How quickly the drawn heading turns toward its travel, per second. */
  turn: 10,
  /** Cells it must move between frames before its heading changes. */
  still: 0.002,
} as const;

export const isBlightSpider = (kind: EnemyKind) => kind === "blightSpider";

type Stride = { x: number; y: number; angle: number; travelled: number; time: number };
const strides = sideTable<Enemy, Stride>("blightSpider.strides");

/** The spider's drawn heading (screen radians, 0 east) and leg frame at
 * battle time `time`. Without a time (a portrait) it faces up, legs at rest. */
export function spiderStride(e: Enemy, time: number | undefined): { angle: number; frame: number } {
  if (time === undefined) return { angle: -Math.PI / 2, frame: 0 };
  let s = strides.get(e);
  if (!s) strides.set(e, (s = { x: e.x, y: e.y, angle: e.facing ? Math.atan2(e.facing.y, e.facing.x) : Math.PI / 2, travelled: 0, time }));
  const dx = e.x - s.x, dy = e.y - s.y, moved = Math.hypot(dx, dy), dt = time - s.time;
  if (dt < 0 || dt > 1) { s.time = time; s.x = e.x; s.y = e.y; }
  else if (dt > 0) {
    if (moved > BLIGHT_SPIDER.still) {
      const want = Math.atan2(dy, dx);
      let turn = want - s.angle;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      s.angle += turn * Math.min(1, dt * BLIGHT_SPIDER.turn);
      s.travelled += moved;
    }
    s.x = e.x; s.y = e.y; s.time = time;
  }
  return { angle: s.angle, frame: Math.floor(s.travelled / BLIGHT_SPIDER.stride) % SPIDER_STEPS };
}
