/** What clearing each of DEFEND's first twenty waves for the first time
 * brings, besides the settlers (population capacity +1, `population.ts`).
 * The catalog is plain data: change a wave's package here and nothing else.
 * Waves past the last entry bring settlers only.
 *
 * Packages favour buildings and room to grow early, and metal and Knowledge
 * later. Buildings given are basic ones (the guilds and the watch tower) or
 * the city's own works, never an attuned building or an ultimate, so no
 * upgrade tree is skipped. All quantities are provisional. */
import type { PaletteItem } from "./catalog.ts";
import type { Metal } from "../mine/sim.ts";

export type WaveReward = {
  /** Palette items added to what the player owns. */
  items?: Partial<Record<PaletteItem, number>>;
  /** The mine's metal (Smithy points). */
  metal?: Partial<Record<Metal, number>>;
  knowledge?: number;
  bombs?: number;
};

export const WAVE_REWARDS: Readonly<Record<number, WaveReward>> = {
  1: { items: { cityTile: 1, watchTower: 1 } },
  2: { items: { meleeGuild: 1, wallBlock: 4 } },
  3: { items: { cityTile: 1, rangedGuild: 1 } },
  4: { items: { cityGate: 1 }, metal: { copper: 5 } },
  5: { items: { repairShop: 1, cityTile: 1 } },
  6: { items: { watchTower: 1 }, metal: { copper: 5 } },
  7: { items: { cityTile: 1, wallSpikes: 1 } },
  8: { items: { meleeGuild: 1 }, knowledge: 5 },
  9: { items: { cityTile: 1, rangedGuild: 1 } },
  10: { items: { wallBallista: 1 }, metal: { copper: 10 }, bombs: 2 },
  11: { items: { cityTile: 1, watchTower: 1 }, metal: { silver: 1 } },
  12: { metal: { copper: 15 }, knowledge: 10 },
  13: { items: { cityTile: 1, meleeGuild: 1 } },
  14: { items: { cityGate: 1 }, metal: { silver: 2 } },
  15: { items: { repairShop: 1 }, metal: { copper: 20 }, knowledge: 10 },
  16: { items: { cityTile: 1, rangedGuild: 1 }, metal: { silver: 2 } },
  17: { metal: { copper: 25 }, knowledge: 15 },
  18: { items: { cityTile: 1, watchTower: 1 }, metal: { silver: 3 } },
  19: { metal: { copper: 30, silver: 3 }, knowledge: 20 },
  20: { items: { cityTile: 2 }, metal: { gold: 1 }, knowledge: 25 },
};

/** The last wave with a package of its own. */
export const LAST_REWARD_WAVE = Math.max(...Object.keys(WAVE_REWARDS).map(Number));

/** One line of what a wave brought, for the victory card: a palette item,
 * a metal, Knowledge or bombs, and how many. */
export type RewardLine = { kind: "item"; item: PaletteItem; count: number } | { kind: "metal"; metal: Metal; count: number } | { kind: "knowledge" | "bombs"; count: number };

/** A package as lines, in the catalog's order: items, metal, Knowledge, bombs. */
export function rewardLines(r: WaveReward | undefined): RewardLine[] {
  if (!r) return [];
  const out: RewardLine[] = [];
  for (const [item, n] of Object.entries(r.items ?? {})) if (n && n > 0) out.push({ kind: "item", item: item as PaletteItem, count: n });
  for (const metal of ["copper", "silver", "gold"] as const) { const n = r.metal?.[metal]; if (n && n > 0) out.push({ kind: "metal", metal, count: n }); }
  if (r.knowledge && r.knowledge > 0) out.push({ kind: "knowledge", count: r.knowledge });
  if (r.bombs && r.bombs > 0) out.push({ kind: "bombs", count: r.bombs });
  return out;
}

/** Lines of the same thing added together. */
export function mergeLines(lines: RewardLine[]): RewardLine[] {
  const out: RewardLine[] = [];
  for (const l of lines) {
    const same = out.find((o) => o.kind === l.kind && (o.kind !== "item" || l.kind !== "item" || o.item === l.item) && (o.kind !== "metal" || l.kind !== "metal" || o.metal === l.metal));
    if (same) same.count += l.count;
    else out.push({ ...l });
  }
  return out;
}
