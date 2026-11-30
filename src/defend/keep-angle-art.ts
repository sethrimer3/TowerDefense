/** The keep seen at a slant from the south, for Angle view (`angle-view.ts`):
 * `ANGLED_KEEP_W × ANGLED_KEEP_H` RGBA pixels at `ART` a cell, as tall as the
 * keep's lot plus how far it rises above it, drawn lifted so its foot is the
 * lot's foot. Built from blocks to the perspective rules
 * (`angle-recipes.ts`' `angledKeep`). Pure. */
import { ART } from "./art-scale.ts";
import { angledKeep } from "./angle-recipes.ts";

export const ANGLED_KEEP_W = 3 * ART;
/** The lot's three cells and the height above them. */
export const ANGLED_KEEP_H = 3 * ART + angledKeep().depth;

export function angledKeepPixels(stage = 0): Uint32Array {
  return angledKeep(stage).pixels;
}
