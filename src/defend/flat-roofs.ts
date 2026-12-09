/** The Flat top buildings setting: every placed building that isn't a
 * tower (halls, guilds, lodges, dens, the Library, the repair shop, the
 * Mine's buildings, the palace and the dark keep) wears a flat roof inside
 * a low stone parapet, its crest painted on the roof, in place of its
 * pitched one. Towers, the keep, houses and the walls keep their own.
 * Presentation only; `setFlatTops` in `city-layer.ts` sets it and repaints. */
import { ITEM_CATEGORY } from "./catalog.ts";

let on = false;
/** Whether Flat top buildings is on. */
export const flatTops = () => on;
export function setFlat(value: boolean) {
  on = value;
}
/** Whether a `kind` structure is drawn flat-topped now. */
export const flatKind = (kind: string) => on && kind in ITEM_CATEGORY && ITEM_CATEGORY[kind as keyof typeof ITEM_CATEGORY] !== "towers";
/** A cache key's suffix for art that differs with the setting. */
export const flatKey = (kind?: string) => ((kind === undefined ? on : flatKind(kind)) ? ":flat" : "");
