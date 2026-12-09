/** Beasts grazing in the city's fenced parks (cows, sheep and goats in a
 * meadow, each zone its own: `HERDS`): a few mothers
 * to a park, each with her young. Presentation only, like the ducks: they
 * never enter `DefendSim`, its targeting, saves or random streams.
 *
 * One state at a time:
 * - **graze:** stand nibbling the grass, head down;
 * - **stand:** look about;
 * - **walk:** amble to a spot a little way off in the park;
 * - **follow:** the young keep close to their mother;
 * - **frolic:** now and then a young one skips off a short way and back;
 * - **rest:** at night they lie down, the young beside their mothers;
 * - **flee:** an enemy coming near sends them running from it. The park's
 *   fence holds them in while most of it stands; once a share of it is
 *   broken (rolled for each park, `LIVESTOCK.panic`) they bolt out through
 *   the gaps, enemy or no, and roam loose about the city;
 * - **dead:** any hit kills them outright: an enemy walking into one, or a
 *   blast reaching it. The body lies a while, then fades. */
import { parkClimate, type ParkClimate } from "./park-look.ts";
import { CellType, type CityMap } from "./citygen.ts";
import { CELLS_H, CELLS_W, cellInBounds, cellIndex, hash01 } from "./grid.ts";
import { segDist, type FenceSection } from "./fences.ts";
import { hasTree, pondDisc, pondField, treeCanopy } from "./park-geometry.ts";

/** Every beast. */
export const SPECIES = [
  "cow", "sheep", "goat", "camel", "gazelle", "ostrich", "salamander", "crab", "boar", "lizard", "yak", "reindeer",
  "deer", "frog", "tortoise", "beetle", "peacock", "rabbit", "rat", "crow", "unicorn",
] as const;
export type Species = (typeof SPECIES)[number];
/** The herds of each park look (`park-look.ts`). */
export const HERDS: Record<ParkClimate, readonly Species[]> = {
  meadow: ["cow", "sheep", "goat"], oasis: ["camel", "gazelle", "ostrich"], grotto: ["salamander", "crab"],
  ashland: ["boar", "lizard"], tundra: ["yak", "reindeer"], mire: ["deer", "frog"], geode: ["tortoise", "beetle"],
  garden: ["peacock", "rabbit"], starfield: ["deer", "rabbit"], blight: ["rat", "crow"], clover: ["rabbit", "unicorn"],
};
/** Coats a look keeps its beasts to (others wear any): the Mistwood's red
 * deer and the starfield's white stags, the garden's black rabbits and the
 * starfield's white ones, the crab of the grotto blue, unicorns lilac. */
const HERD_COATS: Partial<Record<ParkClimate, Partial<Record<Species, readonly number[]>>>> = {
  grotto: { crab: [0] }, mire: { deer: [0] }, starfield: { deer: [1], rabbit: [1] }, garden: { rabbit: [2] },
  clover: { rabbit: [0, 1], unicorn: [0] },
};
/** Beasts long enough to keep further off a fence. */
const LONG = new Set<Species>(["camel", "unicorn", "peacock"]);
export type LivestockState = "graze" | "stand" | "walk" | "follow" | "frolic" | "rest" | "flee" | "dead";
export type Animal = {
  id: number;
  species: Species;
  baby: boolean;
  /** Which coat it wears (`livestock-art.ts`). */
  coat: number;
  /** Position in cells, and velocity in cells a second. */
  x: number; y: number; vx: number; vy: number;
  /** Which way it faces: east, south, west, north. */
  dir: 0 | 1 | 2 | 3;
  state: LivestockState;
  /** Seconds left in the state. */
  left: number;
  /** Where it is heading. */
  tx: number; ty: number;
  /** A young one's mother (null for the grown and orphans). */
  mother: Animal | null;
  /** The park it belongs to (its first cell). */
  park: number;
  /** Out of its park, roaming the city. */
  loose: boolean;
  /** Cells walked, for the gait. */
  stride: number;
  /** Seconds since it died. */
  dead: number;
  phase: number;
};

/** Speeds in cells a second, how near an enemy may come before they run
 * (cells), how long a body lies and fades (s), and how many animals the
 * city keeps at most. */
export const LIVESTOCK = {
  walk: 0.16, follow: 0.32, frolic: 0.55, flee: 1.5, babyFlee: 1.3,
  shy: 2.6, corpse: 12, fade: 3, max: 64,
  /** The least and most share of a park's fence broken before its herd
   * bolts (each park rolls its own between them). */
  panic: [0.1, 0.6],
} as const;
/** How far from its centre an animal is touched, and keeps off a fence (cells). */
export const RADIUS = { adult: 0.17, baby: 0.1 } as const;
/** How far an animal's centre keeps from a standing fence: about half its length (cells). */
const CLEARANCE = { adult: 0.3, baby: 0.21, camel: 0.38 } as const;

/** Someone the animals fear: where, and how wide. */
export type Threat = { x: number; y: number; size: number; flying?: boolean };
/** A blast: anything within `r` of (x, y) dies. */
export type Blast = { x: number; y: number; r: number };
/** `enemies` are read as threats through `threat` (each as it is, without
 * it); only those near some animal are looked at. */
export type LivestockFrame<E extends { x: number; y: number } = Threat> = {
  night: number; enemies: readonly E[]; threat?: (e: E) => Threat | null; blasts: readonly Blast[]; still: boolean;
};

type Park = { id: number; cells: number[]; grass: number[]; sections: FenceSection[]; panic: number };

const radius = (a: Animal) => (a.baby ? RADIUS.baby : RADIUS.adult);

export class Livestock {
  animals: Animal[] = [];
  private map: CityMap | null = null;
  private fences: readonly FenceSection[] | null = null;
  private parks = new Map<number, Park>();
  private parkOf = new Int32Array(0);
  private discs: { x: number; y: number; r: number }[] = [];
  /** Fence sections by every cell of the 3 × 3 block round their middle. */
  private byCell = new Map<number, FenceSection[]>();
  private nextId = 1;
  private look: ParkClimate = "meadow";
  private rand: () => number;

  constructor(rand: () => number = Math.random) {
    this.rand = rand;
  }

  /** Herds for the fenced parks of `map` (`fences`: the park fences as the
   * renderer keeps them, broken or not). Parks an edit left alone keep
   * their animals where they are. */
  sync(map: CityMap, fences: readonly FenceSection[]) {
    if (map === this.map && fences === this.fences && this.look === parkClimate()) return;
    // Another look: other beasts.
    if (this.look !== parkClimate()) this.animals = [];
    this.look = parkClimate();
    this.map = map;
    this.fences = fences;
    this.parkOf = new Int32Array(map.type.length).fill(-1);
    this.discs = [];
    for (let i = 0; i < map.type.length; i++)
      if (map.type[i] === CellType.WATER) this.discs.push(pondDisc(i % CELLS_W, Math.floor(i / CELLS_W), 1));
    this.byCell.clear();
    for (const s of fences) {
      const mx = Math.floor((s.x1 + s.x2) / 2), my = Math.floor((s.y1 + s.y2) / 2);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!cellInBounds(mx + dx, my + dy)) continue;
          const k = cellIndex(mx + dx, my + dy), list = this.byCell.get(k);
          if (list) list.push(s);
          else this.byCell.set(k, [s]);
        }
    }
    const old = this.parks;
    this.parks = new Map();
    for (const park of findParks(map, this.parkOf, fences)) {
      park.panic = old.get(park.id)?.panic ?? this.panicShare();
      park.grass = park.cells.filter((c) => map.type[c] === CellType.PARK && this.dry((c % CELLS_W) + 0.5, Math.floor(c / CELLS_W) + 0.5, 0.05));
      this.parks.set(park.id, park);
    }
    // Herds whose park is just as it was stay; the rest go.
    const same = (id: number) => old.get(id)?.cells.length === this.parks.get(id)?.cells.length;
    this.animals = this.animals.filter((a) => same(a.park) && (a.loose ? this.fits(a, a.x, a.y, true) : this.fits(a, a.x, a.y, false)));
    for (const park of this.parks.values()) if (!this.animals.some((a) => a.park === park.id)) this.herd(park);
  }

  /** Back to full herds in their parks, for a new battle or after one: the
   * dead are gone and the loose brought home. */
  restock() {
    for (const park of this.parks.values()) park.panic = this.panicShare();
    const hurt = new Set(this.animals.filter((a) => a.state === "dead" || a.loose).map((a) => a.park));
    this.animals = this.animals.filter((a) => !hurt.has(a.park));
    for (const id of hurt) {
      const park = this.parks.get(id);
      if (park) this.herd(park);
    }
  }

  get living() {
    return this.animals.filter((a) => a.state !== "dead").length;
  }

  /** A park's herd: one kind of beast, a mother for every nine cells of
   * grass or so (one or two), most with a young one or two at foot. */
  private herd(park: Park) {
    if (park.grass.length < 6) return;
    const kinds = HERDS[this.look], species = kinds[Math.floor(hash01(park.id, 801) * kinds.length)];
    const mothers = Math.max(1, Math.min(2, Math.floor(park.grass.length / 9)));
    for (let m = 0; m < mothers; m++) {
      if (this.animals.length >= LIVESTOCK.max) return;
      const coat = coatOf(species, park.id, m, this.look);
      const mother = this.animal(species, false, coat, park, null);
      if (!mother) return;
      const young = m === 0 ? 1 + Math.floor(hash01(park.id, m, 803) * 2) : Math.floor(hash01(park.id, m, 803) * 3);
      for (let k = 0; k < young && this.animals.length < LIVESTOCK.max; k++) this.animal(species, true, coat, park, mother);
    }
  }

  private animal(species: Species, baby: boolean, coat: number, park: Park, mother: Animal | null): Animal | null {
    const a: Animal = {
      id: this.nextId++, species, baby, coat, x: 0, y: 0, vx: 0, vy: 0, dir: this.rand() < 0.5 ? 0 : 2,
      state: "graze", left: 1 + this.rand() * 4, tx: 0, ty: 0, mother, park: park.id, loose: false, stride: 0, dead: 0,
      phase: this.rand() * 6.28,
    };
    if (mother) [a.x, a.y] = [mother.x, mother.y];
    const at = mother ? this.near(a, mother.x, mother.y, 0.6, false) : this.anywhere(a, park);
    if (!at) return null;
    a.x = a.tx = at.x;
    a.y = a.ty = at.y;
    this.animals.push(a);
    return a;
  }

  /** A random spot of the park that the animal fits on. */
  private anywhere(a: Animal, park: Park) {
    for (let k = 0; k < 60; k++) {
      const c = park.grass[Math.floor(this.rand() * park.grass.length)];
      const x = (c % CELLS_W) + 0.15 + this.rand() * 0.7, y = Math.floor(c / CELLS_W) + 0.15 + this.rand() * 0.7;
      if (this.fits(a, x, y, false) && (k >= 30 || this.open(x, y))) return { x, y };
    }
    return null;
  }

  /** A spot within `reach` of (x, y) the animal fits on and can walk
   * straight to, or null. */
  private near(a: Animal, x: number, y: number, reach: number, loose: boolean) {
    for (let k = 0; k < 24; k++) {
      const ang = this.rand() * Math.PI * 2, d = reach * Math.sqrt(this.rand());
      const p = { x: x + Math.cos(ang) * d, y: y + Math.sin(ang) * d };
      if (this.fits(a, p.x, p.y, loose) && (k >= 16 || this.open(p.x, p.y)) && this.clear(a, p.x, p.y, loose)) return p;
    }
    return null;
  }

  /** Whether (x, y) is out from under the park trees' canopies, where
   * they would be hidden: they graze in the open when they can. */
  private open(x: number, y: number) {
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!hasTree(this.map!, cx + dx, cy + dy)) continue;
        const t = treeCanopy(cx + dx, cy + dy);
        if (Math.hypot(t.x - x, t.y - y) < t.r + 0.32) return false;
      }
    return true;
  }

  /** Whether (x, y) is clear of the ponds by `margin` cells. */
  private dry(x: number, y: number, margin: number) {
    return !this.discs.length || pondField(this.discs, x, y) < -margin;
  }

  /** Whether the animal may stand at (x, y): grass of its own park (or,
   * `loose`, any open ground), dry, and clear of every standing fence. */
  fits(a: Animal, x: number, y: number, loose: boolean) {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (!cellInBounds(cx, cy) || x < 0.2 || y < 0.2 || x > CELLS_W - 0.2 || y > CELLS_H - 0.2) return false;
    const i = cellIndex(cx, cy), t = this.map!.type[i];
    if (loose ? t !== CellType.PARK && t !== CellType.ROAD && t !== CellType.OUT : t !== CellType.PARK || this.parkOf[i] !== a.park) return false;
    if (!this.dry(x, y, 0.06)) return false;
    // Kept off a standing fence by half its length, so no part of it
    // stands over the rails.
    const r = a.baby ? CLEARANCE.baby : LONG.has(a.species) ? CLEARANCE.camel : CLEARANCE.adult;
    for (const s of this.byCell.get(i) ?? []) if (!s.broken && segDist(s, x, y) < r) return false;
    return true;
  }

  /** Whether the straight way from the animal to (x, y) is open. */
  private clear(a: Animal, x: number, y: number, loose: boolean) {
    const d = Math.hypot(x - a.x, y - a.y), n = Math.ceil(d / 0.1);
    for (let k = 1; k < n; k++) if (!this.fits(a, a.x + ((x - a.x) * k) / n, a.y + ((y - a.y) * k) / n, loose)) return false;
    return true;
  }

  /** A share of fence, between `LIVESTOCK.panic`'s, that a herd bolts at. */
  private panicShare() {
    const [lo, hi] = LIVESTOCK.panic;
    return lo + this.rand() * (hi - lo);
  }

  /** Whether enough of park `id`'s fence is down for its herd to bolt. */
  breached(id: number) {
    const park = this.parks.get(id);
    if (!park?.sections.length) return false;
    let broken = 0;
    for (const s of park.sections) if (s.broken) broken++;
    return broken > 0 && broken >= park.panic * park.sections.length;
  }

  /** May the animal leave its park now: loose already, or fleeing through a broken fence. */
  private free(a: Animal) {
    return a.loose || (a.state === "flee" && this.breached(a.park));
  }

  update<E extends { x: number; y: number }>(dt: number, f: LivestockFrame<E>) {
    if (!this.map || dt <= 0) return;
    dt = Math.min(dt, 0.25);
    for (const a of this.animals) if (a.state === "dead") a.dead += dt;
    this.animals = this.animals.filter((a) => a.state !== "dead" || a.dead < LIVESTOCK.corpse);
    const alive = this.animals.filter((a) => a.state !== "dead");
    if (!alive.length) return;
    const near = indexThreats(alive, f.enemies, f.threat);
    for (const a of alive) {
      if (this.hit(a, near, f.blasts)) continue;
      a.left -= dt;
      const threat = nearest(a, near);
      if (threat) this.flee(a, threat);
      else if (!a.loose && this.breached(a.park)) this.bolt(a);
      else if (a.state === "flee") this.settle(a);
      else if (f.night > 0.5) this.rest(a);
      else if (a.baby && a.mother && a.mother.state !== "dead") this.young(a);
      else if (a.state === "rest" || a.left <= 0) this.next(a);
      this.move(a, dt, f.still);
    }
  }

  /** Any hit kills: an enemy walking into it, or a blast reaching it. */
  private hit(a: Animal, near: Map<number, Threat[]>, blasts: readonly Blast[]) {
    let dead = blasts.some((b) => Math.hypot(b.x - a.x, b.y - a.y) < b.r);
    if (!dead)
      for (const e of around(near, a.x, a.y, 1))
        if (!e.flying && Math.hypot(e.x - a.x, e.y - a.y) < e.size / 2 + radius(a)) {
          dead = true;
          break;
        }
    if (dead) this.kill(a);
    return dead;
  }

  kill(a: Animal) {
    a.state = "dead";
    a.dead = 0;
    a.vx = a.vy = 0;
    for (const b of this.animals) if (b.mother === a) b.mother = null;
  }

  private begin(a: Animal, state: LivestockState, seconds: number) {
    a.state = state;
    a.left = seconds;
  }

  /** What a calm animal does next. */
  private next(a: Animal) {
    const r = this.rand();
    if (r < 0.5) return this.begin(a, "graze", 3 + this.rand() * 5);
    if (r < 0.8) {
      const to = this.near(a, a.x, a.y, 1.4, a.loose);
      if (to) {
        a.tx = to.x;
        a.ty = to.y;
        return this.begin(a, "walk", 12);
      }
    }
    this.begin(a, "stand", 1 + this.rand() * 2.5);
  }

  /** A young one stays at its mother's side, now and then skipping off. */
  private young(a: Animal) {
    const m = a.mother!, gap = Math.hypot(m.x - a.x, m.y - a.y);
    if (gap > 0.6 || (a.state === "follow" && gap > 0.3)) {
      a.tx = m.x - Math.cos(a.phase) * 0.25;
      a.ty = m.y - Math.sin(a.phase) * 0.18;
      a.state = "follow";
      a.left = 0.5;
      return;
    }
    if (a.state !== "follow" && a.state !== "rest" && a.left > 0) return;
    if (this.rand() < 0.25) {
      const to = this.near(a, m.x, m.y, 0.55, a.loose);
      if (to) {
        a.tx = to.x;
        a.ty = to.y;
        return this.begin(a, "frolic", 1.5);
      }
    }
    if (this.rand() < 0.5) this.begin(a, "graze", 2 + this.rand() * 3);
    else this.begin(a, "stand", 1 + this.rand() * 2);
  }

  /** At night: lie down, the young beside their mothers. */
  private rest(a: Animal) {
    const m = a.baby ? a.mother : null;
    if (m && m.state !== "dead" && Math.hypot(m.x - a.x, m.y - a.y) > 0.4) {
      a.tx = m.x - 0.22;
      a.ty = m.y + 0.12;
      a.state = "follow";
      return;
    }
    if (a.state !== "rest") this.begin(a, "rest", 1);
    a.tx = a.x;
    a.ty = a.y;
  }

  /** Away from `t`: the farthest of a few spots it can run straight to. */
  private flee(a: Animal, t: Threat) {
    const reached = Math.hypot(a.tx - a.x, a.ty - a.y) < 0.1;
    if (a.state === "flee" && a.left > 0 && !reached) return;
    a.state = "flee";
    a.left = 1.2;
    const loose = a.loose || this.breached(a.park);
    let best: { x: number; y: number } | null = null, far = Math.hypot(a.x - t.x, a.y - t.y);
    for (let k = 0; k < 14; k++) {
      const ang = this.rand() * Math.PI * 2, d = 0.6 + this.rand() * 2;
      const p = { x: a.x + Math.cos(ang) * d, y: a.y + Math.sin(ang) * d };
      const dist = Math.hypot(p.x - t.x, p.y - t.y);
      if (dist > far && this.fits(a, p.x, p.y, loose) && this.clear(a, p.x, p.y, loose)) [far, best] = [dist, p];
    }
    // Cornered: press away from it as far as the fence lets them.
    const away = Math.atan2(a.y - t.y, a.x - t.x);
    const to = best ?? { x: a.x + Math.cos(away) * 2, y: a.y + Math.sin(away) * 2 };
    a.tx = to.x;
    a.ty = to.y;
  }

  /** The fence down: out through the nearest gap it can run straight to,
   * or away from the middle of the park till one opens up. */
  private bolt(a: Animal) {
    const reached = Math.hypot(a.tx - a.x, a.ty - a.y) < 0.1;
    if (a.state === "flee" && a.left > 0 && !reached) return;
    const park = this.parks.get(a.park)!;
    const gaps = park.sections
      .filter((s) => s.broken && s.out !== undefined && s.out >= 0)
      .map((s) => ({ x: (s.out! % CELLS_W) + 0.5, y: Math.floor(s.out! / CELLS_W) + 0.5 }))
      .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
    for (const g of gaps)
      if (this.fits(a, g.x, g.y, true) && this.clear(a, g.x, g.y, true)) {
        a.state = "flee";
        a.left = 3;
        a.tx = g.x;
        a.ty = g.y;
        return;
      }
    let cx = 0, cy = 0;
    for (const c of park.cells) (cx += c % CELLS_W), (cy += Math.floor(c / CELLS_W));
    const n = park.cells.length;
    this.flee(a, { x: cx / n + 0.5 + (this.rand() - 0.5) * 0.2, y: cy / n + 0.5 + (this.rand() - 0.5) * 0.2, size: 0 });
  }

  /** The danger gone: catch breath, then graze again. */
  private settle(a: Animal) {
    a.tx = a.x;
    a.ty = a.y;
    this.begin(a, "stand", 1.5 + this.rand() * 2);
  }

  private move(a: Animal, dt: number, still: boolean) {
    const moving = a.state === "walk" || a.state === "follow" || a.state === "frolic" || a.state === "flee";
    const speed =
      a.state === "flee" ? (a.baby ? LIVESTOCK.babyFlee : LIVESTOCK.flee)
      : a.state === "frolic" ? LIVESTOCK.frolic
      : a.state === "follow" ? LIVESTOCK.follow
      : LIVESTOCK.walk;
    const dx = a.tx - a.x, dy = a.ty - a.y, dist = Math.hypot(dx, dy);
    const want = moving && dist > 0.04 ? { x: (dx / dist) * speed, y: (dy / dist) * speed } : { x: 0, y: 0 };
    const ease = 1 - Math.exp(-dt * (a.state === "flee" ? 8 : 4));
    a.vx += (want.x - a.vx) * ease;
    a.vy += (want.y - a.vy) * ease;
    if (still) a.vx = a.vy = 0;
    const free = this.free(a);
    const nx = a.x + a.vx * dt, ny = a.y + a.vy * dt;
    if (this.fits(a, nx, ny, free)) [a.x, a.y] = [nx, ny];
    else if (this.fits(a, nx, a.y, free)) [a.x, a.vy] = [nx, 0];
    else if (this.fits(a, a.x, ny, free)) [a.y, a.vx] = [ny, 0];
    else {
      // A fence or the bank: stop and think again.
      a.vx = a.vy = 0;
      a.tx = a.x;
      a.ty = a.y;
      if (a.state === "walk") a.left = 0;
    }
    const v = Math.hypot(a.vx, a.vy);
    a.stride += v * dt;
    if (v > 0.03) {
      if (Math.abs(a.vx) > Math.abs(a.vy) * 1.15) a.dir = a.vx > 0 ? 0 : 2;
      else if (Math.abs(a.vy) > Math.abs(a.vx) * 1.15) a.dir = a.vy > 0 ? 1 : 3;
    }
    if (a.state === "walk" && dist < 0.05) this.begin(a, "graze", 2 + this.rand() * 4);
    if (!a.loose && free) {
      const i = cellIndex(Math.floor(a.x), Math.floor(a.y));
      if (this.parkOf[i] !== a.park) a.loose = true;
    }
  }
}

/** Which coat an animal of `species` wears in park `id` (mother `m`): cows
 * black-and-white or brown, now and then a black sheep, brown or white goats;
 * tawny or pale camels and gazelles, ostrich hens grey-brown, a second
 * mother a black-and-white cock; elsewhere either coat, unless the look
 * keeps to some (`HERD_COATS`). */
function coatOf(species: Species, id: number, m: number, look: ParkClimate) {
  const r = hash01(id, m, 805), only = HERD_COATS[look]?.[species];
  if (only) return only[Math.floor(r * only.length)];
  return species === "sheep" ? (r < 0.15 ? 1 : 0) : species === "ostrich" ? (m === 0 ? 0 : 1) : r < 0.5 ? 0 : 1;
}

/** The city's parks (grass and ponds together) that are fenced, each
 * with its own fence sections; fills `parkOf` (cell → park, -1 elsewhere). */
function findParks(map: CityMap, parkOf: Int32Array, fences: readonly FenceSection[]): Park[] {
  const isPark = (i: number) => map.type[i] === CellType.PARK || map.type[i] === CellType.WATER;
  const out: Park[] = [];
  for (let start = 0; start < map.type.length; start++) {
    if (!isPark(start) || parkOf[start] !== -1) continue;
    const cells = [start];
    parkOf[start] = start;
    for (let h = 0; h < cells.length; h++) {
      const c = cells[h], x = c % CELLS_W, y = (c - x) / CELLS_W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!cellInBounds(x + dx, y + dy)) continue;
        const n = cellIndex(x + dx, y + dy);
        if (isPark(n) && parkOf[n] === -1) {
          parkOf[n] = start;
          cells.push(n);
        }
      }
    }
    out.push({ id: start, cells, grass: [], sections: [], panic: 1 });
  }
  const byId = new Map(out.map((p) => [p.id, p]));
  for (const s of fences) {
    const i = cellIndex(Math.floor((s.x1 + s.x2) / 2), Math.floor((s.y1 + s.y2) / 2));
    byId.get(parkOf[i])?.sections.push(s);
  }
  return out.filter((p) => p.sections.length);
}

/** The threats near any animal, by cell. */
function indexThreats<E extends { x: number; y: number }>(animals: readonly Animal[], enemies: readonly E[], threat?: (e: E) => Threat | null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of animals) [x0, y0, x1, y1] = [Math.min(x0, a.x), Math.min(y0, a.y), Math.max(x1, a.x), Math.max(y1, a.y)];
  const m = LIVESTOCK.shy + 1;
  const out = new Map<number, Threat[]>();
  for (const raw of enemies) {
    if (raw.x < x0 - m || raw.x > x1 + m || raw.y < y0 - m || raw.y > y1 + m) continue;
    const e = threat ? threat(raw) : (raw as unknown as Threat);
    if (!e) continue;
    const k = Math.floor(e.y) * 1000 + Math.floor(e.x), list = out.get(k);
    if (list) list.push(e);
    else out.set(k, [e]);
  }
  return out;
}

function* around(near: Map<number, Threat[]>, x: number, y: number, reach: number) {
  if (!near.size) return;
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) yield* near.get((cy + dy) * 1000 + cx + dx) ?? [];
}

/** The nearest threat within `LIVESTOCK.shy` of the animal. */
function nearest(a: Animal, near: Map<number, Threat[]>) {
  let best: Threat | null = null, d: number = LIVESTOCK.shy;
  for (const e of around(near, a.x, a.y, Math.ceil(LIVESTOCK.shy))) {
    const dist = Math.hypot(e.x - a.x, e.y - a.y);
    if (dist < d) [d, best] = [dist, e];
  }
  return best;
}
