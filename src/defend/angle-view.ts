/** Angle view's state and measures, shared by the city layer and what is
 * drawn over the buildings each frame (gates swinging, ballistas, the keep's
 * banner). Presentation only. */
import { ART } from "./art-scale.ts";
import type { Building } from "./citygen.ts";
import { angledDepth, angledHouseDepth, angledKeep, hasRecipe } from "./angle-recipes.ts";
import { mineDepth } from "./mine-yard.ts";
import { BASTION_DEPTH, BASTION_Z, GATE_DEPTH, GATE_HOUSE_Z, GATE_TOWER_Z, WALL_DEPTH } from "./angle-walls.ts";

let on = false;
/** Whether Angle view is on (`setAngleView` in `city-layer.ts` sets it). */
export const angled = () => on;
export function setAngled(value: boolean) {
  on = value;
}

/** How many art pixels building `b` rises above its lot in Angle view: a
 * placed structure, a house or the keep by its block model
 * (`angle-recipes.ts`), anything else by its hung face. */
export function faceDepth(b: Building): number {
  if (b.kind === "house") return angledHouseDepth(b.rect.w, b.rect.h);
  if (b.kind === "keep" && b.rect.w >= 3) return angledKeep().depth;
  // The Mine's buildings each rise on their own (`mine-yard.ts`): this is
  // the most any of them reaches north of the lot.
  if (b.kind === "mine") return mineDepth();
  if (hasRecipe(b.kind)) return angledDepth(b.kind, b.rect.w, b.rect.h);
  return kindFaceDepth(b.kind);
}

/** `faceDepth` by kind alone. */
export function kindFaceDepth(kind: string): number {
  if (kind === "house") return 5;
  if (kind === "keep") return 11;
  if (kind === "gate") return GATE_DEPTH;
  if (kind === "wallBallista") return BASTION_DEPTH;
  if (kind === "wall") return WALL_DEPTH;
  if (kind.endsWith("Tower")) return 9;
  return HALL_FACE;
}

/** How many art pixels a wooden fence's rail stands above the ground in
 * Angle view, and its posts and a wooden gate's: their tops drawn that much
 * higher, their south faces below. */
export const FENCE_RISE = 4, FENCE_POST_RISE = 6;

/** A wooden gate's rise in Angle view, in art pixels (0 with it off). */
export const woodGateRise = () => (on ? FENCE_POST_RISE : 0);

/** How many art pixels a hall's south face hangs (any structure not a tower). */
export const HALL_FACE = 7;

/** How far up (in cells) standing building `b`'s sprite is drawn in Angle
 * view, so the foot of its south face is where the foot of its lot is: by
 * its depth, wall stones, stone gates and bastions too (`angle-walls.ts`).
 * 0 with Angle view off, and for fences and wooden gates. */
export function liftOf(b: Building): number {
  if (!on || b.fence || b.woodGate) return 0;
  return faceDepth(b) / ART;
}

/** How far up (in cells) the top that a bastion's ballista or a gate's
 * (`twin`: on its towers, else on the gatehouse) stands on is in Angle view;
 * 0 with it off. */
export function deckLift(b: Building, twin = false): number {
  if (!on) return 0;
  if (b.kind === "wallBallista") return BASTION_Z / ART;
  if (b.kind === "gate" && !b.woodGate) return (twin ? GATE_TOWER_Z : GATE_HOUSE_Z) / ART;
  return liftOf(b);
}

/** `liftOf(b)` in whole canvas pixels at `px` a cell. */
export const liftPx = (b: Building, px: number) => Math.round(liftOf(b) * px);
