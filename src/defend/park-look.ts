/** What the city's parks look like in the area being drawn. Each zone has
 * its own: Mossbound Ruins' green meadow with leafy trees; the Amber
 * Desert's oasis (sand, green only round the water, date palms); the
 * Crystal Caves' grotto (blue-grey silt, glowing moss by the water, blue
 * crystal spires); the Ember Forge's ashland (ash flecked with embers,
 * fire maples); the Highlands' tundra (snow, tundra grass by the water,
 * snowy pines); the Mistwood's mire (dark moss, giant toadstools); the
 * Violet Geode's geode (purple gravel, amethyst spires); the Obsidian
 * Palace's garden (black sand strewn with petals, crimson topiary); the
 * Astral Sanctuary's moonlit starfield (silver trees); the Nadir's blight
 * (black ash, dead thorn trees); and the Magic Forest's clover. Each look
 * has its own beasts (`HERDS` in `livestock.ts`). Presentation only.
 *
 * One look is drawn at a time (the renderer sets it from its area), so the
 * art caches that read it (`ground-art.ts`, `park-art.ts`) and the live
 * dressing (grass, trees, ponds, livestock) key on `parkLookKey`. */
import type { AreaId } from "./areas.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { cellInBounds, cellIndex, hash01 } from "./grid.ts";
import { pondDisc, pondField } from "./park-geometry.ts";

export const PARK_LOOKS = ["meadow", "oasis", "grotto", "ashland", "tundra", "mire", "geode", "garden", "starfield", "blight", "clover"] as const;
export type ParkClimate = (typeof PARK_LOOKS)[number];

/** Each zone's park look. */
const LOOK_OF: Record<AreaId, ParkClimate> = {
  moss: "meadow", desert: "oasis", drowned: "grotto", ember: "ashland", frozen: "tundra", fungal: "mire",
  crystal: "geode", obsidian: "garden", astral: "starfield", nadir: "blight", magic: "clover",
};
/** The parks' look in `area`. */
export const parkClimateOf = (area: AreaId | string | undefined): ParkClimate => LOOK_OF[area as AreaId] ?? "meadow";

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
const soil = (patch: [number, number], dark: number, light: number, worn: [number, number]): Soil => ({ patch, dark, light, worn });

/** A park's tree: a leafy canopy in its own colours (darkest first: dark,
 * mid, light, top, each in two variants), a date palm, a crystal spire
 * cluster, a snowy pine, a giant toadstool or a dead thorn tree. */
export type TreeLook =
  | { kind: "leafy"; dark: readonly [number, number]; mid: readonly [number, number]; light: readonly [number, number]; top: readonly [number, number]; fruit?: readonly number[] }
  | { kind: "palm" }
  | { kind: "crystal"; tones: readonly [number, number, number, number] }
  | { kind: "pine" }
  | { kind: "toadstool"; cap: readonly [number, number, number]; spot: number }
  | { kind: "thorn"; bark: readonly [number, number]; tip: number };

export type ParkLook = {
  /** The park's ground, and near the water (null: the same everywhere). */
  base: Soil; wet: Soil | null;
  /** How strongly wind ripples or drifts mark the ground (0: none). */
  ripple: number;
  /** Odd pixels on the ground: tufts, pebbles, embers, petals, star flowers. */
  specks: readonly string[];
  /** Grass blades, dark root to bright tip, on the ground and near the
   * water, and the share of clumps that grow on the ground away from it. */
  blades: readonly string[]; wetBlades: readonly string[]; density: number;
  tree: TreeLook;
};

const GREEN_BLADES = ["#2a4322", "#335226", "#3f652e", "#4d7837", "#5f8e46", "#76a85a"];
export const LOOKS: Record<ParkClimate, ParkLook> = {
  meadow: { base: MEADOW, wet: null, ripple: 0, specks: [], blades: GREEN_BLADES, wetBlades: GREEN_BLADES, density: 1, tree: { kind: "leafy", dark: [0x223b1c, 0x284420], mid: [0x2f5224, 0x335a27], light: [0x45702f, 0x4a7a36], top: [0x679c4e, 0x6fa452] } },
  oasis: {
    base: SAND, wet: MEADOW, ripple: 1, specks: ["#7f7c42", "#94875a", "#8a6f4c", "#6d7638"],
    blades: ["#6a5a32", "#7d6c3c", "#93814a", "#a8955a", "#bba66a", "#cdb97c"], wetBlades: GREEN_BLADES, density: 0.28, tree: { kind: "palm" },
  },
  grotto: {
    base: soil([0x3b4450, 0x39424e], 0x2a313b, 0x4d5866, [0x434a52, 0x4a525b]),
    wet: soil([0x2c5753, 0x2a5450], 0x1f403f, 0x4f9a8e, [0x3a4f50, 0x41575a]),
    ripple: 0, specks: ["#6fd3e6", "#9fe6f0", "#5d6878"],
    blades: ["#2b3640", "#34424e", "#425463", "#55697a", "#6d8597", "#8aa6b8"], wetBlades: ["#1d3f3d", "#245049", "#2f6a5f", "#3f8a78", "#5bb39b", "#86dcc0"], density: 0.35,
    tree: { kind: "crystal", tones: [0x2a5a7a, 0x4a9ac0, 0x8ad4ec, 0xe0f8ff] },
  },
  ashland: {
    base: soil([0x3e3835, 0x3b3532], 0x2a2523, 0x544b46, [0x4a3f38, 0x524539]),
    wet: soil([0x3b4a2c, 0x384629], 0x2a361f, 0x56693a, [0x4a4632, 0x524c36]),
    ripple: 0, specks: ["#e0632a", "#ff9a3c", "#6b5f58", "#c2401e"],
    blades: ["#3a2420", "#4c2c24", "#62362a", "#7c4430", "#9a5636", "#b86e40"], wetBlades: ["#26331c", "#2f4022", "#3a4f29", "#4a6232", "#5e7a3e", "#78944e"], density: 0.4,
    tree: { kind: "leafy", dark: [0x4a1a14, 0x521c16], mid: [0x6e2a1a, 0x7a2e1c], light: [0x9c4424, 0xa84a26], top: [0xd06a2e, 0xd8763a] },
  },
  tundra: {
    base: soil([0xdfe7ee, 0xdbe3ea], 0xb7c4d0, 0xf4f8fb, [0xa9b3ba, 0xb8c1c7]),
    wet: soil([0x5f6b4a, 0x5b6747], 0x454f36, 0x7c875e, [0x6a6e58, 0x747862]),
    ripple: 0.6, specks: ["#8a96a2", "#6e7a66", "#9a6a7a"],
    blades: ["#5a6650", "#6b775e", "#7f8a70", "#97a287", "#b3bda3", "#d3dbc8"], wetBlades: ["#3a4430", "#465238", "#535f42", "#636f4e", "#77835e", "#909c74"], density: 0.25,
    tree: { kind: "pine" },
  },
  mire: {
    base: soil([0x2f3d2c, 0x2c3a29], 0x1f2a1e, 0x46573d, [0x3a3e2e, 0x434636]),
    wet: soil([0x34503a, 0x314c37], 0x223a28, 0x5a7d56, [0x3a4a38, 0x44543f]),
    ripple: 0, specks: ["#c9d6b0", "#8fb07a", "#8a6a9a"],
    blades: ["#1f3a30", "#27463a", "#315546", "#3f6a57", "#558670", "#76a891"], wetBlades: ["#1f3a30", "#27463a", "#315546", "#3f6a57", "#558670", "#76a891"], density: 0.8,
    tree: { kind: "toadstool", cap: [0x5e4a6e, 0x86689a, 0xb08ec0], spot: 0xe8e0d0 },
  },
  geode: {
    base: soil([0x4a3a5c, 0x473858], 0x33284a, 0x66527c, [0x4a3e50, 0x524658]),
    wet: soil([0x4c3f6c, 0x493c68], 0x342a50, 0x7a68a6, [0x4c4258, 0x564a62]),
    ripple: 0, specks: ["#d4a2f5", "#f0d8ff", "#7a6a8a"],
    blades: ["#2f2342", "#3b2c52", "#4a3866", "#5d4880", "#7a62a0", "#9e86c4"], wetBlades: ["#2f2342", "#3b2c52", "#4a3866", "#5d4880", "#7a62a0", "#9e86c4"], density: 0.35,
    tree: { kind: "crystal", tones: [0x4a2a6a, 0x7a4aa8, 0xb48ae0, 0xf0dcff] },
  },
  garden: {
    base: soil([0x2c2628, 0x2a2426], 0x1c1819, 0x433a3d, [0x352c2c, 0x3c3232]),
    wet: soil([0x2a3a2c, 0x28372a], 0x1c281e, 0x41573f, [0x323632, 0x3a3e38]),
    ripple: 0, specks: ["#8a2030", "#b03040", "#d05060", "#5a4a50"],
    blades: ["#1e2a20", "#263428", "#2f4032", "#3c503e", "#4e664e", "#647e60"], wetBlades: ["#1e2a20", "#263428", "#2f4032", "#3c503e", "#4e664e", "#647e60"], density: 0.6,
    tree: { kind: "leafy", dark: [0x3a1018, 0x40121a], mid: [0x5e1a24, 0x66202a], light: [0x86283a, 0x902c3e], top: [0xb8445a, 0xc04c62], fruit: [0xe8a0b0, 0xf0c8d0] },
  },
  starfield: {
    base: soil([0x4e6a78, 0x4b6675], 0x3a5260, 0x7fa0b0, [0x52626a, 0x5a6a72]), wet: null,
    ripple: 0, specks: ["#f4f0c8", "#ffffff", "#c8d8ff", "#e4d299"],
    blades: ["#2e4656", "#38566a", "#47697e", "#5b8094", "#7aa0b2", "#a8c8d6"], wetBlades: ["#2e4656", "#38566a", "#47697e", "#5b8094", "#7aa0b2", "#a8c8d6"], density: 1,
    tree: { kind: "leafy", dark: [0x4a6278, 0x506a80], mid: [0x6e8aa0, 0x7690a6], light: [0xa6bccc, 0xaec4d2], top: [0xe4eef4, 0xf0f6fa], fruit: [0xf4e8a0, 0xffffff] },
  },
  blight: {
    base: soil([0x1e1416, 0x1c1214], 0x120a0c, 0x3a2226, [0x2a1c1c, 0x302020]),
    wet: soil([0x3a1416, 0x361214], 0x260a0c, 0x5a2226, [0x3a1c1c, 0x402020]),
    ripple: 0, specks: ["#c83c3c", "#6a1a1e", "#4a4044"],
    blades: ["#1a1012", "#24161a", "#301c20", "#40242a", "#563036", "#704048"], wetBlades: ["#1a1012", "#24161a", "#301c20", "#40242a", "#563036", "#704048"], density: 0.4,
    tree: { kind: "thorn", bark: [0x221a1c, 0x3e3034], tip: 0x9a2a2e },
  },
  clover: {
    base: soil([0x3f7a3a, 0x427e3c], 0x2e5e2c, 0x62a050, [0x4f6a3a, 0x587440]), wet: null,
    ripple: 0, specks: ["#f0f0a0", "#ffd0f0", "#c0f0ff", "#ffffff"],
    blades: ["#2c5a2a", "#357032", "#43883c", "#56a04a", "#72bc5e", "#98d87a"], wetBlades: ["#2c5a2a", "#357032", "#43883c", "#56a04a", "#72bc5e", "#98d87a"], density: 1,
    tree: { kind: "leafy", dark: [0x1f4a3a, 0x24503e], mid: [0x2e6a50, 0x337256], light: [0x4a9a70, 0x52a478], top: [0x8ad8a8, 0x96e0b2], fruit: [0xffd0f0, 0xfff4a0] },
  },
};
export const parkLook = () => LOOKS[climate];
/** Odd things on the oasis's sand (kept for the old name). */
export const SAND_SPECKS = LOOKS.oasis.specks;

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

/** Whether point (x, y), in cells, is near the water, where a look with a
 * `wet` soil grows it (an oasis's green ring), its edge wandering; true
 * everywhere for a look without one. */
export function wetAt(map: CityMap, x: number, y: number) {
  if (!LOOKS[climate].wet) return true;
  const discs = discsNear(map, Math.floor(x), Math.floor(y));
  if (!discs.length) return false;
  const wobble = (Math.sin(x * 2.3 + Math.cos(y * 1.7) * 1.4) * 0.6 + (hash01(Math.floor(x * 4), Math.floor(y * 4), 2207) - 0.5) * 0.5) * WET.wobble;
  return pondField(discs, x, y) > -(WET.reach + wobble);
}

/** The soil at point (x, y), in cells. */
export function soilAt(map: CityMap, x: number, y: number): Soil {
  const look = LOOKS[climate];
  return look.wet && wetAt(map, x, y) ? look.wet : look.base;
}

/** A key for caches that hold park art: changes with the look. */
export const parkLookKey = () => climate;

/** The meadow's park cell patch, by 2 × 2 cells. */
export const patchOf = (soil: Soil, cx: number, cy: number) => soil.patch[hash01(Math.floor(cx / 2), Math.floor(cy / 2), 50) < 0.5 ? 0 : 1];
