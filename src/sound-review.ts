/** Recordings awaiting review, grouped by their folders in assets/sounds/review. */
export const REVIEW_GROUPS = {
  projectiles: [
    "bow-release-01",
    "bow-release-02",
    "arrow-flight-01",
    "arrow-flight-02",
    "arrow-release-and-hit",
    "cannon-launch-01",
    "cannon-launch-02",
    "ballista-launch-01",
    "ballista-launch-02",
    "ballista-launch-03",
  ],
  impacts: [
    "earth-hit-01",
    "earth-hit-02",
    "gravel-hit-01",
    "gravel-hit-02",
    "wooden-shield-hit-01",
    "wooden-shield-hit-02",
    "metal-shield-hit-01",
    "metal-shield-hit-02",
    "ballista-hit-01",
    "ballista-hit-02",
    "sword-hit-01",
    "sword-hit-02",
    "armor-hit-01",
    "armor-hit-02",
    "spear-thrust-01",
    "spear-thrust-02",
    "stone-hit-01",
    "stone-hit-02",
  ],
  battle: [
    "war-horn-01",
    "war-horn-02",
    "siege-horn-01",
    "siege-horn-02",
    "siege-battle-01",
    "siege-battle-02",
  ],
  gates: [
    "gate-open-01",
    "gate-open-02",
    "gate-close-01",
    "gate-close-02",
  ],
  magic: [
    "plasma-charge-01",
    "plasma-charge-02",
    "plasma-discharge-01",
    "plasma-discharge-02",
    "fireball-launch-01",
    "fireball-launch-02",
    "frost-impact-01",
    "frost-impact-02",
    "meteor-approach",
    "spell-ready-01",
    "spell-ready-02",
  ],
  biomes: [
    "leaf-rustle-01",
    "leaf-rustle-02",
    "leaf-rustle-03",
    "ice-crack-01",
    "ice-crack-02",
    "crystal-rock-hit",
    "crystal-ring-01",
    "crystal-ring-02",
  ],
  city: [
    "pickaxe-hit-01",
    "pickaxe-hit-02",
    "anvil-hit-01",
    "anvil-hit-02",
    "book-page-turn-01",
    "book-page-turn-02",
    "book-slide-01",
    "book-slide-02",
    "bucket-splash-01",
    "bucket-splash-02",
    "steam-hiss-01",
    "steam-hiss-02",
    "flag-flap-01",
    "flag-flap-02",
    "coin-spend-01",
    "coin-spend-02",
    "repair-hammer-01",
    "repair-hammer-02",
  ],
  ambience: [
    "steady-rain-01",
    "steady-rain-02",
    "downpour-01",
    "downpour-02",
    "thunderstorm",
    "cave-drips",
    "forest-wildlife-01",
    "forest-wildlife-02",
    "owl-call-01",
    "owl-call-02",
  ],
} as const;

export const REVIEW_PATHS = Object.entries(REVIEW_GROUPS).flatMap(([group, clips]) =>
  clips.map((clip) => `review/${group}/${clip}`));

/** A six-percent range in either direction for newly recorded effects. */
export function reviewPlaybackRate(fraction: number): number {
  return 0.94 + 0.12 * fraction;
}

/** A review group can share a name prefix across several takes. */
export function reviewTakes(...prefixes: string[]): string[] {
  return REVIEW_PATHS.filter((path) => prefixes.some((prefix) =>
    path === `review/${prefix}` || path.startsWith(`review/${prefix}-`)));
}
