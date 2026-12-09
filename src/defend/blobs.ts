/** Blight Blobs in the battle: living Blight tar, their own enemies
 * (`BLOB_KINDS`, and the Blight Core), apart from the Darklings, which
 * stay squares. A run turns these rules on (`DefendSim.blobs`) when its
 * first blob is made, so runs without blobs are untouched.
 *
 * - **Mass.** A blob's health is its mass, starting at its kind's health.
 *   It does not split when it dies. Its kind follows its mass
 *   (`kindForMass`), so speed, body size and outline grow and shrink with
 *   it, and its bite follows one curve (`blobDamage`). A Blight Core keeps
 *   its kind while it holds its eye.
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
 * Runs without blobs carry no `blob` on any enemy and run none of this. */
import { ENEMIES, enemySize, type EnemyKind } from "./catalog.ts";
import type { DefendSim, Enemy } from "./sim.ts";
import { blocked } from "./pathing.ts";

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
  /** The least mass a blob may hold: half a Lesser Blight Blob. Worn
   * below it, a blob evaporates (dies, blown away as black motes). */
  minMass: 5,
  /** Blight Cores: blobs with a burning eye, in three tiers (`CORES`).
   * Threads reel blobs in faster and faster (`pull` cells a second
   * squared, up to `maxPull`). */
  core: { pull: 3, maxPull: 4.5 },
  /** Seconds an absorbed blob is drawn flowing into its new body. */
  flow: 0.3,
  /** Share of its mass a blow must take to fling droplets, and the most
   * effects on the board for a new splash. Presentation only. */
  splashShare: 0.08,
  maxSplashes: 400,
} as const;

/** The Blight Blob kinds, smallest first: a blob's kind follows its mass
 * (`kindForMass`), so its speed, body and bite grow and shrink with it. */
export const BLOB_KINDS = ["lesserBlightBlob", "blightBlob", "greaterBlightBlob", "vastBlightBlob"] as const satisfies readonly EnemyKind[];
export type BlobKind = (typeof BLOB_KINDS)[number];
/** Every kind that is a blob in the battle: the blobs and the Blight Cores,
 * blobs with a burning eye in them. */
export const isBlobKind = (kind: EnemyKind): kind is BlobKind | CoreKind => (CORE_KINDS as readonly EnemyKind[]).includes(kind) || (BLOB_KINDS as readonly EnemyKind[]).includes(kind);

/** The Blight Core tiers, Lesser, plain and Greater (`Enemy.blob.core` 1–3).
 * Each is born with its catalog health as mass (`born`). It casts fiery
 * threads to the nearest free blobs within `reach` cells, `tethers` at a
 * time, and swallows each it reels in, growing up to `cap` mass. It takes
 * `guard` of every blow. Worn under `hold` mass, too little to hold its
 * eye, it gutters out in embers and the blob goes on without it. A Greater
 * Core also reels in Lesser Cores, and carries their eyes inside it
 * (`blob.inner`) until it dies, when it expels them as Lesser Cores. */
export const CORE_KINDS = ["lesserBlightCore", "blightCore", "greaterBlightCore"] as const satisfies readonly EnemyKind[];
export type CoreKind = (typeof CORE_KINDS)[number];
export type CoreTier = 1 | 2 | 3;
export const CORES: Readonly<Record<CoreTier, { kind: CoreKind; born: number; hold: number; tethers: number; reach: number; guard: number; cap: number }>> = {
  1: { kind: "lesserBlightCore", born: ENEMIES.lesserBlightCore.hp, hold: 225, tethers: 2, reach: 3.5, guard: 1 / 2, cap: 1000 },
  2: { kind: "blightCore", born: ENEMIES.blightCore.hp, hold: 450, tethers: 4, reach: 5, guard: 1 / 4, cap: 2500 },
  3: { kind: "greaterBlightCore", born: ENEMIES.greaterBlightCore.hp, hold: 900, tethers: 8, reach: 7, guard: 1 / 8, cap: 4000 },
};
export const coreTier = (kind: EnemyKind): CoreTier | 0 => (CORE_KINDS.indexOf(kind as CoreKind) + 1) as CoreTier | 0;

/** Each kind's mass: its health in the catalog (10, 38, 168, 498, and the
 * Cores' 250, 500 and 1000). */
export const BLOB_MASS: Readonly<Record<BlobKind | CoreKind, number>> = Object.fromEntries([...BLOB_KINDS, ...CORE_KINDS].map(k => [k, ENEMIES[k as EnemyKind].hp])) as Record<BlobKind | CoreKind, number>;
/** Masses at which a blob becomes the next kind up: halfway (geometrically)
 * between neighbouring kinds' masses. */
const THRESHOLDS = BLOB_KINDS.slice(1).map((k, i) => Math.sqrt(BLOB_MASS[k] * BLOB_MASS[BLOB_KINDS[i]]));

/** The blob kind a blob of `mass` moves, fights and collides as. */
export function kindForMass(mass: number): BlobKind {
  let i = 0;
  while (i < THRESHOLDS.length && mass >= THRESHOLDS[i]) i++;
  return BLOB_KINDS[i];
}

/** A blob's bite: 2 at a Lesser blob's 10 mass, 4 at 38, 8 at 168, by
 * the square root of its mass, never below 1. */
export const blobDamage = (mass: number) => Math.max(1, 2 * Math.sqrt(Math.max(0, mass) / 10));

/** Essence a blob pays when it dies: by all the mass it ever pooled (its
 * `maxHp`). */
export const BLOB_ESSENCE_PER_MASS = 0.13;
export const blobEssence = (pooled: number) => Math.max(1, Math.round(pooled * BLOB_ESSENCE_PER_MASS));

/** Makes a newly made blob of its kind's mass; a Blight Core is born
 * holding its eye. */
export function initBlob(e: Enemy, time: number) {
  const tier = coreTier(e.kind);
  e.hp = e.maxHp = Math.max(BLOB_SIM.minMass, BLOB_MASS[e.kind as BlobKind | CoreKind]);
  e.blob = tier ? { t: time, core: tier } : { t: time };
}

/** Sets a blob's kind from its mass; a core keeps its own. */
export function refit(e: Enemy) {
  if (e.hp > 0) e.kind = e.blob?.core ? CORES[e.blob.core].kind : kindForMass(e.hp);
}

/** A core's blob worn too thin for its eye, or killed: the Lesser Cores it
 * swallowed burst back out round it as Lesser Cores of their own (queued
 * on `blobPieces`, within the wave cap). */
export function expelCores(sim: DefendSim, e: Enemy) {
  const n = e.blob?.inner ?? 0;
  if (!n) return;
  delete e.blob!.inner;
  const r = blobRadius(e.hp > 0 ? e.hp : CORES[3].born) * 0.8;
  for (let i = 0; i < n; i++) {
    const a = (i / n + e.id * 0.618) * Math.PI * 2;
    sim.blobPieces.push({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, hp: CORES[1].born, maxHp: CORES[1].born, from: e, core: 1 });
  }
}

export type BlobPiece = { x: number; y: number; hp: number; maxHp: number; from: Enemy; /** An expelled Lesser Core: born whole, owing its blob nothing. */ core?: 1 };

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
        if (a.blob!.core && b.blob!.core || a.hp + b.hp > BLOB_SIM.maxMass || !touching(a, b) || !into(a, b) && (a.blob!.press ?? 0) + (b.blob!.press ?? 0) < BLOB_SIM.tension) continue;
        best = b;
      }
    }
    if (!best) continue;
    const [keep, lose] = a.hp > best.hp || (a.hp === best.hp && a.id < best.id) ? [a, best] : [best, a];
    keep.hp += lose.hp; keep.maxHp += lose.maxHp;
    keep.flash = Math.max(keep.flash, lose.flash);
    keep.blob!.t = sim.time; keep.blob!.press = 0;
    if (lose.blob!.core) { keep.blob!.core = lose.blob!.core; keep.blob!.inner = lose.blob!.inner; }
    refit(keep);
    used.add(a); used.add(best); gone.add(lose);
    lose.blob!.into = keep.id;
  }
  return gone;
}


// ── Blight Cores ───────────────────────────────────────────────────────

/** Whether a thread from `a` to `b` runs clear of walls and buildings (open
 * gates aside): cores can't reel blobs through them. */
function clearPath(sim: DefendSim, a: Enemy, b: Enemy) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.ceil(d / 0.2);
  for (let i = 1; i < steps; i++) if (blocked(sim.foeSolid, a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, 0.1)) return false;
  return true;
}

/** Every merge pass: each core casts threads to the nearest free blobs
 * within its reach until it holds its `tethers`, while it has room for
 * them under its `cap`; a Greater Core reels in Lesser Cores too. A blob
 * too heavy to fit, or behind a wall, is passed over for the next nearest. */
export function tetherBlobs(sim: DefendSim) {
  const cores = sim.enemies.filter(e => e.blob?.core && e.hp > 0);
  if (!cores.length) return;
  const held = new Map<number, number>(), pending = new Map<number, number>();
  for (const e of sim.enemies) if (e.hp > 0 && e.blob?.tether !== undefined) {
    held.set(e.blob.tether, (held.get(e.blob.tether) ?? 0) + 1);
    pending.set(e.blob.tether, (pending.get(e.blob.tether) ?? 0) + e.hp);
  }
  for (const core of cores) {
    if (core.blob!.tether !== undefined) continue; // itself being reeled in
    const C = CORES[core.blob!.core!];
    let n = held.get(core.id) ?? 0, mass = core.hp + (pending.get(core.id) ?? 0);
    if (n >= C.tethers) continue;
    const near = sim.enemies.filter(e => e !== core && e.hp > 0 && e.blob && (!e.blob.core || core.blob!.core === 3 && e.blob.core === 1) && e.blob.tether === undefined && !e.raidProxy && (e.x - core.x) ** 2 + (e.y - core.y) ** 2 <= C.reach * C.reach)
      .sort((a, b) => ((a.x - core.x) ** 2 + (a.y - core.y) ** 2) - ((b.x - core.x) ** 2 + (b.y - core.y) ** 2) || a.id - b.id);
    for (const e of near) {
      if (n >= C.tethers) break;
      if (mass + e.hp > C.cap || !clearPath(sim, core, e)) continue;
      e.blob!.tether = core.id; e.blob!.tetherT = sim.time;
      n++; mass += e.hp;
    }
  }
}

/** Reels a tethered blob toward its core instead of its own steps: true
 * while it is held (moved, or waiting to be swallowed at the next sweep). */
export function pullBlob(sim: DefendSim, e: Enemy, dt: number): boolean {
  const core = sim.livingEnemy(e.blob!.tether!);
  if (!core?.blob?.core || core.blob.tether !== undefined) { e.blob!.tether = undefined; return false; }
  const dx = core.x - e.x, dy = core.y - e.y, d = Math.hypot(dx, dy);
  const reach = blobRadius(core.hp) + blobRadius(e.hp);
  if (d <= reach) { sim.blobSwallowed.add(e); return true; }
  const C = BLOB_SIM.core, speed = Math.min(C.maxPull, C.pull * (sim.time - (e.blob!.tetherT ?? sim.time)));
  const step = Math.min(d - reach * 0.9, speed * dt);
  const x = e.x + dx / d * step, y = e.y + dy / d * step;
  // A wall or a shut gate between them snaps the thread: it walks on.
  if (blocked(sim.foeSolid, x, y, 0.1)) { e.blob!.tether = undefined; return false; }
  e.x = x; e.y = y;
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
    // A swallowed Lesser Core's eye floats on inside, with any it carried.
    if (e.blob!.core) core.blob!.inner = (core.blob!.inner ?? 0) + 1 + (e.blob!.inner ?? 0);
    refit(core);
    e.blob!.into = core.id;
    gone.add(e);
  }
  sim.blobSwallowed.clear();
  return gone;
}
