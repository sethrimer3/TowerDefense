/** Blob Darklings in the battle (with the Blob darklings setting on,
 * `DefendSim.blobs`): Darklings are slime that pools, wears away and
 * breaks apart, instead of squares that split when killed.
 *
 * - **Mass.** A blob's health is its mass. It is born with its whole
 *   brood's health (a Darkling's 6 plus its two Minis' 2 each: 10), so
 *   the work to clear a wave is about the same, and it does not split
 *   when it dies. Its kind follows its mass (`kindForMass`), so speed,
 *   body size and outline grow and shrink with it, and its bite follows
 *   the Darklings' own curve (`blobDamage`).
 * - **Merging.** Surface tension holds touching blobs apart: every
 *   `BLOB_SIM.mergePeriod` seconds each settled blob gains `press` for
 *   every settled blob it touches (and loses it when it touches none), and
 *   two touching blobs pool into the heavier one (up to `maxMass`) only
 *   once their press adds up to `tension`, so a pair holds out for a while
 *   and a crowd squeezed together joins at once. In id order through a
 *   cell grid: no random draws.
 * - **Splitting.** A blast that takes `splitShare` of a blob's mass in one
 *   hit breaks what is left into two or three equal blobs (three past
 *   `splitThree`), thrown out round it. Pieces are released at the next
 *   sweep, within the wave's cap; a piece that can't be released goes back
 *   into the blob.
 *
 * Off (every replay and fixture), nothing here runs and no enemy carries
 * `blob`. */
import { ENEMIES, enemySize, type EnemyKind } from "./catalog.ts";
import type { DefendSim, Enemy } from "./sim.ts";

export const BLOB_SIM = {
  mergePeriod: 0.5,
  /** Seconds a blob must go without merging or splitting before it merges. */
  settle: 1.5,
  /** Gap in cells across which two blobs count as touching. */
  touch: 0.06,
  /** Press two touching blobs need between them to break their surface
   * tension and merge: a lone pair takes 1.5 seconds, a blob squeezed by
   * three others a third of that. */
  tension: 3,
  /** The most mass one blob can pool: two Significant Darklings' broods. */
  maxMass: 1000,
  /** Share of its mass one blast must take to break a blob. */
  splitShare: 0.12,
  /** Share past which it breaks into three instead of two. */
  splitThree: 0.35,
  /** The least mass a piece may have. */
  minPiece: 2,
  /** Seconds an absorbed blob is drawn flowing into its new body. */
  flow: 0.3,
  /** Share of its mass a blow must take to fling droplets, and the most
   * effects on the board for a new splash. Presentation only. */
  splashShare: 0.08,
  maxSplashes: 400,
} as const;

/** The Darkling kinds, smallest first, that become blobs. */
export const BLOB_KINDS = ["miniDarkling", "darkling", "largeDarkling", "majorDarkling", "significantDarkling"] as const satisfies readonly EnemyKind[];
export type BlobKind = (typeof BLOB_KINDS)[number];
export const isBlobKind = (kind: EnemyKind): kind is BlobKind => (BLOB_KINDS as readonly EnemyKind[]).includes(kind);

/** A kind's whole brood's health: itself and every descendant. */
export function broodMass(kind: EnemyKind): number {
  const def = ENEMIES[kind];
  return def.hp + (def.splits ? def.splits.count * broodMass(def.splits.into) : 0);
}
/** 2, 10, 38, 168 and 498. */
export const BLOB_MASS: Readonly<Record<BlobKind, number>> = Object.fromEntries(BLOB_KINDS.map(k => [k, broodMass(k)])) as Record<BlobKind, number>;
/** Masses at which a blob becomes the next kind up: halfway (geometrically)
 * between neighbouring kinds' brood masses. */
const THRESHOLDS = BLOB_KINDS.slice(1).map((k, i) => Math.sqrt(BLOB_MASS[k] * BLOB_MASS[BLOB_KINDS[i]]));

/** The Darkling kind a blob of `mass` moves, fights and collides as. */
export function kindForMass(mass: number): BlobKind {
  let i = 0;
  while (i < THRESHOLDS.length && mass >= THRESHOLDS[i]) i++;
  return BLOB_KINDS[i];
}

/** A blob's bite: the Darklings' own curve (2 for a Darkling's brood of 10,
 * 4 for a Large's 38, 8 for a Major's 168), never below a Mini's 1. */
export const blobDamage = (mass: number) => Math.max(1, 2 * Math.sqrt(Math.max(0, mass) / 10));

/** Essence a blob pays when it dies: by all the mass it ever pooled (its
 * `maxHp`), so merged blobs pay about what their broods would have. */
export const BLOB_ESSENCE_PER_MASS = 0.13;
export const blobEssence = (pooled: number) => Math.max(1, Math.round(pooled * BLOB_ESSENCE_PER_MASS));

/** Makes a newly made Darkling a blob carrying its brood's mass. */
export function initBlob(e: Enemy, time: number) {
  const mass = BLOB_MASS[e.kind as BlobKind];
  e.hp = e.maxHp = mass;
  e.blob = { t: time };
}

/** Sets a blob's kind from its mass. */
export function refit(e: Enemy) {
  if (e.hp > 0) e.kind = kindForMass(e.hp);
}

export type BlobPiece = { x: number; y: number; hp: number; maxHp: number; from: Enemy };

/** After `hit` landed on blob `e` from a blast: breaks what is left into
 * equal pieces if the blast took enough, queuing all but one on
 * `sim.blobPieces`. */
export function blastBlob(sim: DefendSim, e: Enemy, hit: number) {
  if (!e.blob || e.hp <= 0) return;
  const share = hit / (hit + e.hp);
  if (share < BLOB_SIM.splitShare) { refit(e); return; }
  const n = Math.min(share >= BLOB_SIM.splitThree ? 3 : 2, Math.floor(e.hp / BLOB_SIM.minPiece));
  if (n < 2) { refit(e); return; }
  const piece = e.hp / n, cap = e.maxHp / n;
  const reach = enemySize(e) * .5 + ENEMIES[kindForMass(piece)].size * .5 + .05;
  // Fixed angles turned by the blob's id, so pieces fly apart without a
  // random draw.
  const turn = (e.id % 12) / 12 * Math.PI * 2;
  e.hp = piece; e.maxHp = cap; e.blob.t = sim.time;
  refit(e);
  for (let i = 1; i < n; i++) {
    const a = turn + i / n * Math.PI * 2;
    sim.blobPieces.push({ x: e.x + Math.cos(a) * reach, y: e.y + Math.sin(a) * reach, hp: piece, maxHp: cap, from: e });
  }
}

/** Touching, in cells, with a little slack. */
function touching(a: Enemy, b: Enemy) {
  const r = (enemySize(a) + enemySize(b)) / 2 + BLOB_SIM.touch;
  return Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r;
}

/** One merge pass: each settled blob pools with at most one touching
 * settled neighbour (the lowest id that fits), the lighter into the
 * heavier. Returns the blobs absorbed, which the caller removes. */
export function mergeBlobs(sim: DefendSim): Set<Enemy> {
  const gone = new Set<Enemy>();
  const ready = sim.enemies.filter(e => e.blob && e.hp > 0 && sim.time - e.blob.t >= BLOB_SIM.settle && !e.raidProxy).sort((a, b) => a.id - b.id);
  if (ready.length < 2) return gone;
  const grid = new Map<number, Enemy[]>();
  const key = (x: number, y: number) => (y + 1) * 4096 + x + 1;
  for (const e of ready) {
    const k = key(Math.floor(e.x), Math.floor(e.y));
    const list = grid.get(k);
    if (list) list.push(e); else grid.set(k, [e]);
  }
  const near = (a: Enemy, each: (b: Enemy) => void) => {
    const cx = Math.floor(a.x), cy = Math.floor(a.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      for (const b of grid.get(key(cx + dx, cy + dy)) ?? []) if (b !== a && touching(a, b)) each(b);
  };
  for (const a of ready) {
    let n = 0;
    near(a, () => n++);
    a.blob!.press = n ? (a.blob!.press ?? 0) + BLOB_SIM.mergePeriod * n : Math.max(0, (a.blob!.press ?? 0) - BLOB_SIM.mergePeriod);
  }
  const used = new Set<Enemy>();
  for (const a of ready) {
    if (used.has(a)) continue;
    const cx = Math.floor(a.x), cy = Math.floor(a.y);
    let best: Enemy | undefined;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const b of grid.get(key(cx + dx, cy + dy)) ?? []) {
        if (b === a || used.has(b) || (best && b.id >= best.id)) continue;
        if (a.hp + b.hp > BLOB_SIM.maxMass || (a.blob!.press ?? 0) + (b.blob!.press ?? 0) < BLOB_SIM.tension || !touching(a, b)) continue;
        best = b;
      }
    }
    if (!best) continue;
    const [keep, lose] = a.hp > best.hp || (a.hp === best.hp && a.id < best.id) ? [a, best] : [best, a];
    keep.hp += lose.hp; keep.maxHp += lose.maxHp;
    keep.flash = Math.max(keep.flash, lose.flash);
    keep.blob!.t = sim.time; keep.blob!.press = 0;
    refit(keep);
    used.add(a); used.add(best); gone.add(lose);
    lose.blob!.into = keep.id;
  }
  return gone;
}
