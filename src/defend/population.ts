/** Population: how many people a DEFEND city has room for. Every new best
 * wave brings settlers (capacity +1, forever); each building placed in the
 * city houses some of them (its population cost), the keep included. It is
 * a limit on placing, never a currency: buildings waiting in the palette
 * cost nothing, taking one up frees its share at once, and nothing in a
 * battle (troops, deaths, summons, ruins) changes it.
 *
 * Every number here is provisional and kept in one place for balancing. */
import { WAVES_PER_AREA } from "./areas.ts";
import { KEEP_QUARTERS, STRUCTURES, type PaletteItem } from "./catalog.ts";
import { tileKey } from "./grid.ts";
import type { Layout, PlacedKind } from "./layout.ts";

export const POPULATION = {
  /** Capacity before any wave is cleared. */
  start: 20,
  /** Capacity each new best wave adds (every wave, World 1 and beyond). */
  perWave: 1,
  /** What the keep houses before the Smithy's Keep quarters ranks
   * (`KEEP_QUARTERS` in `catalog.ts`, one fewer a rank). */
  keep: KEEP_QUARTERS.base,
  /** What an ordinary building houses. */
  building: 1,
  /** Buildings that house a different number than `building`. City tiles,
   * walls, gates, spikes and ballistas are not buildings and house none. */
  costs: { monsterBait: 0 } as Partial<Record<PlacedKind, number>>,
} as const;

/** The DEFEND save as population reads it. */
export type PopulationSource = { bestWave: number; furthestWave?: number; layout: Layout; keepQuarters?: number };

/** Whether a palette item is a building (it houses people once placed). */
export const isPlacedKind = (item: PaletteItem): item is PlacedKind => item in STRUCTURES;
/** What one placed building of `kind` houses. */
export const populationCost = (kind: PlacedKind) => Math.max(0, POPULATION.costs[kind] ?? POPULATION.building);
/** What the keep houses after `ranks` of the Smithy's Keep quarters (never below 0). */
export const keepPopulation = (ranks = 0) => Math.max(0, POPULATION.keep - Math.max(0, Math.floor(ranks)));
/** Room for this many people: the start, and one for every wave of the best. */
export const populationCapacity = (d: Pick<PopulationSource, "bestWave">) => POPULATION.start + POPULATION.perWave * Math.max(0, Math.floor(d.bestWave));

/** The people the city in `layout` houses: the keep's, and every placed building's. */
export function populationUsed(layout: Layout, keepRanks = 0): number {
  let used = keepPopulation(keepRanks);
  for (const s of layout.structures) used += populationCost(s.kind);
  return used;
}

/** Where the save stands: housed, room, and room left (negative while an
 * older city houses more than its room, which is left standing). */
export function population(d: PopulationSource) {
  const used = populationUsed(d.layout, d.keepQuarters), capacity = populationCapacity(d);
  return { used, capacity, free: capacity - used };
}

/** Whether the city may change from `d.layout` to `next`: always while it
 * fits the room, and otherwise only if it houses no more than before (a
 * move, a take-up, or an older city over its room shrinking). */
export function populationAllows(d: PopulationSource, next: Layout): boolean {
  const after = populationUsed(next, d.keepQuarters);
  return after <= populationCapacity(d) || after <= populationUsed(d.layout, d.keepQuarters);
}

/** What a refused placement or upgrade says. */
export const POPULATION_FULL = "Not enough population.";

/** Whether a building that houses `extra` more people fits the room left. */
export const populationFits = (d: PopulationSource, extra: number) => extra <= 0 || population(d).free >= extra;

// ── The keep's place ─────────────────────────────────────────────────────
/** The keep stays where the city was founded until World 1 is cleared;
 * from then on (World 2 reached, and back in World 1 too) it can move. */
export const KEEP_MOVES_AFTER_WAVE = WAVES_PER_AREA;
export const keepMovable = (d: Pick<PopulationSource, "bestWave" | "furthestWave">) =>
  d.bestWave >= KEEP_MOVES_AFTER_WAVE || (d.furthestWave ?? 0) > KEEP_MOVES_AFTER_WAVE;

// ── The gate a defense needs ─────────────────────────────────────────────
/** The keep's tile and every city tile joined to it, side by side. */
export function settlement(layout: Layout): Set<string> {
  const tiles = new Set(layout.cityTiles), out = new Set<string>();
  const queue = [layout.keep];
  out.add(tileKey(layout.keep.tx, layout.keep.ty));
  while (queue.length) {
    const t = queue.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = tileKey(t.tx + dx, t.ty + dy);
      if (tiles.has(k) && !out.has(k)) { out.add(k); queue.push({ tx: t.tx + dx, ty: t.ty + dy }); }
    }
  }
  return out;
}
/** A defense starts only with a city gate in the wall of the keep's
 * settlement (a gate falling in battle doesn't stop one under way). */
export const gateReady = (layout: Layout) => {
  if (!layout.gates.length) return false;
  const joined = settlement(layout);
  return layout.gates.some((g) => joined.has(tileKey(g.tx, g.ty)));
};

// ── How built up the city looks ──────────────────────────────────────────
/** Filler houses grow in as the realm does: a share `min` of the free lots
 * at first, all of them once `full` waves and buildings have come. */
export const CITY_DENSITY = { min: 0.2, full: 40 } as const;
export function cityDensity(d: Pick<PopulationSource, "bestWave" | "layout">): number {
  const grown = Math.max(0, d.bestWave) + d.layout.structures.length;
  return Math.min(1, CITY_DENSITY.min + (1 - CITY_DENSITY.min) * grown / CITY_DENSITY.full);
}
