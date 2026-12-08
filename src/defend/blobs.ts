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
 * - **Merging.** Surface tension is slight: every `BLOB_SIM.mergePeriod`
 *   seconds two touching blobs that have settled for `settle` seconds pool
 *   into the heavier one (up to `maxMass`) if either is moving into the
 *   other (its heading within `into` of the line between them, even at an
 *   angle), so blobs that brush past each other stay apart and blobs that
 *   run into each other join. Blobs left pressed side by side build
 *   `press` (for every settled blob they touch, losing it when they touch
 *   none) and pool anyway once it adds up to `tension`. In id order
 *   through a cell grid: no random draws.
 * - **Wandering.** Each blob walks its own wandering line across a trail
 *   (`blobLane`) at its own pace (`blobPace`), so a horde spreads out
 *   instead of queueing nose to tail.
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
  settle: 1,
  /** Gap in cells across which two blobs count as touching. */
  touch: 0.06,
  /** How square-on a blob must head into a touching one to merge: the
   * cosine of the widest angle off the line between them (about 65°). */
  into: 0.42,
  /** Press two blobs left touching side by side need between them to pool
   * anyway: a lone pair 2 seconds. */
  tension: 4,
  /** Its own pace: its kind's speed times this, spread over its id. */
  pace: [0.82, 1.18],
  /** How far it strays across its path (cells) beyond its kind's own
   * offset, and how many times its kind's offset it keeps. */
  wander: 0.3,
  spread: 1.6,
  /** The most mass one blob can pool: two Significant Darklings' broods. */
  maxMass: 1000,
  /** Share of its mass one blast must take to break a blob. */
  splitShare: 0.12,
  /** Share past which it breaks into three instead of two. */
  splitThree: 0.35,
  /** The least mass a piece may have. */
  minPiece: 5,
  /** The least mass a blob may hold: a little under a Darkling's brood.
   * Worn below it, a blob evaporates (dies, blown away as black motes); a
   * Mini Darkling from a roster is born this size. */
  minMass: 5,
  /** Blight Cores: a Major or Significant blob in waves from `wave` on, by
   * its id, one in `1 / chance`, carries a burning eye of a core and is
   * born with at least `born` mass. It reels in the nearest `tethers`
   * blobs within `reach` cells on fiery threads, faster and faster (`pull`
   * cells a second squared, up to `maxPull`), swallowing each it reaches,
   * up to `maxMass`, and takes `guard` of every blow. Worn under `hold`
   * mass, too little to hold the eye, the core gutters out in embers and
   * the blob goes on without it. */
  core: { wave: 5, chance: 0.06, born: 500, hold: 450, tethers: 5, reach: 3.5, pull: 2.5, maxPull: 3.5, guard: 0.5 },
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
export function initBlob(e: Enemy, time: number, core = false) {
  const mass = Math.max(core ? BLOB_SIM.core.born : BLOB_SIM.minMass, BLOB_MASS[e.kind as BlobKind]);
  e.hp = e.maxHp = mass;
  e.blob = core ? { t: time, core: true } : { t: time };
  refit(e);
}

/** Whether a blob of `kind` made in `wave` with id `id` carries a Blight
 * Core: Majors and Significants only, by its id, no random draw. */
export const coreBorn = (wave: number, id: number, kind: EnemyKind) =>
  wave >= BLOB_SIM.core.wave && (kind === "majorDarkling" || kind === "significantDarkling") && idHash(id, 17) < BLOB_SIM.core.chance;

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

/** Either blob heading into the other. */
function into(a: Enemy, b: Enemy) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d < 1e-9) return true;
  const ux = dx / d, uy = dy / d;
  return (a.blob!.ax ?? 0) * ux + (a.blob!.ay ?? 0) * uy >= BLOB_SIM.into || -((b.blob!.ax ?? 0) * ux + (b.blob!.ay ?? 0) * uy) >= BLOB_SIM.into;
}

const idHash = (id: number, salt: number) => {
  let h = Math.imul(id | 0, 374761393) ^ Math.imul(salt, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** A blob's pace, a multiple of its kind's speed fixed by its id. */
export const blobPace = (id: number) => BLOB_SIM.pace[0] + (BLOB_SIM.pace[1] - BLOB_SIM.pace[0]) * idHash(id, 3);
/** A blob's offset across its path on `axis` (0 x, 1 y) at battle time
 * `time`: its own offset widened, plus a slow wander of its own. */
export function blobLane(time: number, e: Pick<Enemy, "id" | "jx" | "jy">, axis: 0 | 1) {
  const own = axis ? e.jy : e.jx, rate = 0.35 + 0.3 * idHash(e.id, 5 + axis);
  return own * BLOB_SIM.spread + BLOB_SIM.wander * Math.sin(time * rate + idHash(e.id, 9 + axis) * Math.PI * 2);
}

/** A blob's drawn radius in cells for its mass, as a drop of liquid's:
 * `BLOB_RADIUS` × ∛mass (`blob-liquid.ts` draws it). Bigger than its body
 * in the crowd, which keeps its kind's square size. */
export const BLOB_RADIUS = 0.07;
export const blobRadius = (mass: number) => BLOB_RADIUS * Math.cbrt(Math.max(BLOB_SIM.minMass, mass));

/** Touching, in cells, with a little slack: their liquid meets, or their
 * bodies do. The crowd keeps bodies apart at their kinds' sizes, so liquid
 * pressed together must count, or a ring of big blobs pressing on one
 * target never merges. */
function touching(a: Enemy, b: Enemy) {
  const r = Math.max((enemySize(a) + enemySize(b)) / 2, blobRadius(a.hp) + blobRadius(b.hp)) + BLOB_SIM.touch;
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= r * r;
}

/** One merge pass: each settled blob pools with at most one touching
 * settled neighbour (the lowest id that fits), the lighter into the
 * heavier. Returns the blobs absorbed, which the caller removes. */
export function mergeBlobs(sim: DefendSim): Set<Enemy> {
  const gone = new Set<Enemy>();
  const ready = sim.enemies.filter(e => e.blob && e.hp > 0 && e.blob.tether === undefined && sim.time - e.blob.t >= BLOB_SIM.settle && !e.raidProxy).sort((a, b) => a.id - b.id);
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
        if (a.hp + b.hp > BLOB_SIM.maxMass || !touching(a, b) || !into(a, b) && (a.blob!.press ?? 0) + (b.blob!.press ?? 0) < BLOB_SIM.tension) continue;
        best = b;
      }
    }
    if (!best) continue;
    const [keep, lose] = a.hp > best.hp || (a.hp === best.hp && a.id < best.id) ? [a, best] : [best, a];
    keep.hp += lose.hp; keep.maxHp += lose.maxHp;
    keep.flash = Math.max(keep.flash, lose.flash);
    keep.blob!.t = sim.time; keep.blob!.press = 0;
    if (lose.blob!.core) keep.blob!.core = true;
    refit(keep);
    used.add(a); used.add(best); gone.add(lose);
    lose.blob!.into = keep.id;
  }
  return gone;
}


// ── Blight Cores ───────────────────────────────────────────────────────

/** Every merge pass: each core casts threads to the nearest free blobs
 * within reach until it holds `tethers`, while it has room for them. */
export function tetherBlobs(sim: DefendSim) {
  const C = BLOB_SIM.core;
  const cores = sim.enemies.filter(e => e.blob?.core && e.hp > 0);
  if (!cores.length) return;
  const held = new Map<number, number>(), pending = new Map<number, number>();
  for (const e of sim.enemies) if (e.hp > 0 && e.blob?.tether !== undefined) {
    held.set(e.blob.tether, (held.get(e.blob.tether) ?? 0) + 1);
    pending.set(e.blob.tether, (pending.get(e.blob.tether) ?? 0) + e.hp);
  }
  for (const core of cores) {
    let n = held.get(core.id) ?? 0, mass = core.hp + (pending.get(core.id) ?? 0);
    if (n >= C.tethers) continue;
    const near = sim.enemies.filter(e => e !== core && e.hp > 0 && e.blob && !e.blob.core && e.blob.tether === undefined && !e.raidProxy && (e.x - core.x) ** 2 + (e.y - core.y) ** 2 <= C.reach * C.reach)
      .sort((a, b) => ((a.x - core.x) ** 2 + (a.y - core.y) ** 2) - ((b.x - core.x) ** 2 + (b.y - core.y) ** 2) || a.id - b.id);
    for (const e of near) {
      if (n >= C.tethers || mass + e.hp > BLOB_SIM.maxMass) break;
      e.blob!.tether = core.id; e.blob!.tetherT = sim.time;
      n++; mass += e.hp;
    }
  }
}

/** Reels a tethered blob toward its core instead of its own steps: true
 * while it is held (moved, or waiting to be swallowed at the next sweep). */
export function pullBlob(sim: DefendSim, e: Enemy, dt: number): boolean {
  const core = sim.livingEnemy(e.blob!.tether!);
  if (!core?.blob?.core) { e.blob!.tether = undefined; return false; }
  const dx = core.x - e.x, dy = core.y - e.y, d = Math.hypot(dx, dy);
  const reach = blobRadius(core.hp) + blobRadius(e.hp);
  if (d <= reach) { sim.blobSwallowed.add(e); return true; }
  const C = BLOB_SIM.core, speed = Math.min(C.maxPull, C.pull * (sim.time - (e.blob!.tetherT ?? sim.time)));
  const step = Math.min(d - reach * 0.9, speed * dt);
  e.x += dx / d * step; e.y += dy / d * step;
  e.facing = { x: dx / d, y: dy / d };
  return true;
}

/** Cores swallow the blobs their threads brought in. Returns the blobs
 * swallowed, which the caller removes like merged ones. */
export function swallowBlobs(sim: DefendSim): Set<Enemy> {
  const gone = new Set<Enemy>();
  for (const e of sim.blobSwallowed) {
    const core = e.hp > 0 ? sim.livingEnemy(e.blob!.tether!) : undefined;
    if (!core) continue;
    core.hp += e.hp; core.maxHp += e.maxHp;
    refit(core);
    e.blob!.into = core.id;
    gone.add(e);
  }
  sim.blobSwallowed.clear();
  return gone;
}
