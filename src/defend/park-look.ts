/** What the city's parks look like in the area being drawn: a green meadow
 * with leafy trees and cows, sheep and goats, or in the Amber Desert an
 * oasis: sand, green only in a ring round the water, date palms, and
 * camels, gazelles and ostriches. Presentation only.
 *
 * One look is drawn at a time (the renderer sets it from its area), so the
 * art caches that read it (`ground-art.ts`, `park-art.ts`) and the live
 * dressing (grass, trees, ponds, livestock) key on `parkLookKey`. */
import type { AreaId } from "./areas.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { cellInBounds, cellIndex, hash01 } from "./grid.ts";
import { pondDisc, pondField } from "./park-geometry.ts";

export type ParkClimate = "meadow" | "oasis";

/** The parks' look in `area`. */
export const parkClimateOf = (area: AreaId | string | undefined): ParkClimate => (area === "desert" ? "oasis" : "meadow");

let climate: ParkClimate = "meadow";
export const parkClimate = () => climate;
/** Sets the look the parks are drawn in; true if it changed. */
export function setParkClimate(next: ParkClimate) {
  if (next === climate) return false;
  climate = next;
  return true;
}

/** A park's ground: its two patch colours, flecks dark and light, and the
 * worn edge where the street's dirt meets it (0xRRGGBB). */
export type Soil = { patch: readonly [number, number]; dark: number; light: number; worn: readonly [number, number] };
export const MEADOW: Soil = { patch: [0x3d5e30, 0x446834], dark: 0x2f4b26, light: 0x56803f, worn: [0x4f5434, 0x58603a] };
export const SAND: Soil = { patch: [0xc4a265, 0xc19f62], dark: 0x9f7f4c, light: 0xd8bd86, worn: [0x8d7350, 0x9a7f58] };
/** Odd things on the sand: dry tufts, a pebble. */
export const SAND_SPECKS = ["#7f7c42", "#94875a", "#8a6f4c", "#6d7638"] as const;

/** How far round an oasis's water the ground is green (cells from the shore). */
const WET = { reach: 1.15, wobble: 0.45 };
const wetDiscs = new WeakMap<CityMap, Map<number, { x: number; y: number; r: number }[]>>();

/** The water discs within three cells of cell (cx, cy). */
function discsNear(map: CityMap, cx: number, cy: number) {
  let byCell = wetDiscs.get(map);
  if (!byCell) wetDiscs.set(map, (byCell = new Map()));
  const key = cellIndex(cx, cy);
  let out = byCell.get(key);
  if (out) return out;
  out = [];
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++)
      if (cellInBounds(cx + dx, cy + dy) && map.type[cellIndex(cx + dx, cy + dy)] === CellType.WATER) out.push(pondDisc(cx + dx, cy + dy, 1));
  byCell.set(key, out);
  return out;
}

/** Whether point (x, y), in cells, is green: everywhere in a meadow, and
 * in an oasis only near the water, its edge wandering. */
export function wetAt(map: CityMap, x: number, y: number) {
  if (climate === "meadow") return true;
  const discs = discsNear(map, Math.floor(x), Math.floor(y));
  if (!discs.length) return false;
  const wobble = (Math.sin(x * 2.3 + Math.cos(y * 1.7) * 1.4) * 0.6 + (hash01(Math.floor(x * 4), Math.floor(y * 4), 2207) - 0.5) * 0.5) * WET.wobble;
  return pondField(discs, x, y) > -(WET.reach + wobble);
}

/** The soil at point (x, y), in cells. */
export const soilAt = (map: CityMap, x: number, y: number): Soil => (wetAt(map, x, y) ? MEADOW : SAND);

/** A key for caches that hold park art: changes with the look. */
export const parkLookKey = () => climate;

/** The meadow's park cell patch, by 2 × 2 cells. */
export const patchOf = (soil: Soil, cx: number, cy: number) => soil.patch[hash01(Math.floor(cx / 2), Math.floor(cy / 2), 50) < 0.5 ? 0 : 1];
