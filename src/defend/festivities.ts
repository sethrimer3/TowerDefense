/** The city's welcome for a new best wave, after its victory card is put
 * away: a horse-drawn carriage of settlers rolls in through a city gate and
 * unloads, the townsfolk cheer (more of them, with confetti and fireworks,
 * the bigger the city), some head for the tavern, and pennants go up on
 * roofs. The pennants stay up wave after wave until the fighting reaches
 * them or their building falls, and come down when the city falls.
 *
 * If a wave's enemies come near the carriage on its way in, the settlers
 * leap out and scatter and the horse bolts for the edge of the map.
 *
 * Presentation only, like the parks' livestock: nothing here is read by
 * the battle (no targeting, collisions, paths, gates, population, waves or
 * the battle's random streams); it only looks at the sim. Its own random
 * stream is seeded from the clock. A reload simply drops it (everything it
 * shows was granted and saved before it began). */
import { CellType, type Building, type CityMap } from "./citygen.ts";
import { CELLS_H, CELLS_W, CELL_COUNT, cellInBounds, hash, rng, sideCells } from "./grid.ts";
import { cellAt, cellCenter, findPath } from "./pathing.ts";

/** Every tunable of the welcome, in cells, seconds and counts (provisional). */
export const FESTIVITY = {
  carriage: {
    /** Cells a second on the road, and the most rolling in at once. */
    speed: 2.4, most: 2,
    /** Settlers aboard: this many, one more for each extra person, at most `crowd`. */
    riders: 3, crowd: 6,
    /** Seconds it stands while the settlers climb down, one after another. */
    unload: 1.6,
    /** How near (cells) an enemy comes before the settlers panic. */
    panic: 6,
    /** Cells beyond the board's edge it sets out from. */
    offBoard: 3,
  },
  horse: { bolt: 5.5, rear: 0.5 },
  settler: { walk: 1.1, run: 2.8, fade: 0.6, hop: 0.45 },
  wagon: { abandoned: 7, fade: 1.2 },
  cheer: {
    /** Seconds the cheering lasts; the last dancer's encore after it. */
    seconds: 8, encore: 6,
    /** Revellers: `min`, one more for every `per` standing buildings, at most `most`. */
    min: 2, per: 3, most: 24,
    /** Buildings standing from which there is confetti, and fireworks. */
    confetti: 10, fireworks: 30,
    /** The chance of the rare encore (one reveller dances on alone). */
    encoreChance: 0.12,
    /** Share of revellers who head for the tavern afterwards. */
    tavern: 0.4,
  },
  flags: {
    /** Pennants up at once: `min`, one more for every `per` buildings, at most `most`. */
    min: 2, per: 4, most: 16,
    /** Raised each welcome: one, and one more for every `per` buildings, at most `most`. */
    raise: { per: 10, most: 4 },
    /** How near (cells) the fighting comes to bring one down, and its fall (s). */
    hit: 1.4, fall: 0.9,
  },
} as const;

export type Point = { x: number; y: number };
export type Settler = {
  id: number; x: number; y: number;
  /** Waiting aboard; walking a route; running in panic; faded indoors. */
  mode: "aboard" | "hop" | "walk" | "flee" | "gone";
  path: Point[]; t: number; vx: number; vy: number;
  /** Shown over its head: a fright, or a cheer. */
  mark?: "!" | "note"; alpha: number;
};
export type Carriage = {
  id: number; route: Point[]; at: number; x: number; y: number; dir: number;
  mode: "rolling" | "unloading" | "empty" | "panic";
  t: number; settlers: Settler[];
  /** The horse once it has bolted, and the wagon left behind. */
  horse?: { x: number; y: number; vx: number; vy: number; t: number; alpha: number };
  alpha: number; gate: number;
};
export type Reveller = { id: number; x: number; y: number; t: number; until: number; watch: boolean; path: Point[]; mode: "cheer" | "tavern" | "gone"; alpha: number; encore?: boolean };
export type Pennant = { building: number; x: number; y: number; hue: number; phase: number; fall?: number; raised: number };
export type Spark = { x: number; y: number; vx: number; vy: number; t: number; life: number; hue: number; kind: "confetti" | "firework" };

/** What the welcome looks at in a battle (all read only). */
export type FestivitySim = {
  enemies: readonly { x: number; y: number; hp: number; raidProxy?: boolean }[];
  intact(b: Building): boolean;
  effects?: readonly { kind: string; x: number; y: number; r?: number }[];
  lost?: boolean;
};

const DIRS: Record<string, Point> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };

/** 0 east, 1 south, 2 west, 3 north: the way a step faces. */
export const facing = (dx: number, dy: number) => (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : dy >= 0 ? 1 : 3);

export class Festivities {
  readonly carriages: Carriage[] = [];
  readonly revellers: Reveller[] = [];
  readonly pennants: Pennant[] = [];
  readonly sparks: Spark[] = [];
  /** Settlers out of their carriage, walking into town or fleeing. */
  readonly settlers: Settler[] = [];
  private pending: { people: number; reduced: boolean }[] = [];
  private map: CityMap | null = null;
  private sim: FestivitySim | null = null;
  private solid: Uint8Array = new Uint8Array(CELL_COUNT);
  private roads: number[] = [];
  private next = 1;
  private clock = 0;
  private rand: () => number;
  private cheerUntil = 0;

  constructor(seed = Date.now()) {
    this.rand = rng(hash(Math.floor(seed) >>> 0, 0x5e771e));
  }

  /** Whether anything is showing (so the renderer can skip it). */
  get busy() {
    return this.pending.length > 0 || this.carriages.length > 0 || this.settlers.length > 0 || this.revellers.length > 0 || this.pennants.length > 0 || this.sparks.length > 0;
  }

  /** A new best wave brought `people` settlers: their carriage sets out and
   * the city celebrates. Under Reduce Motion nothing moves: the pennants go
   * up and the cheering is skipped. */
  welcome(people: number, _now = 0, reduced = false) {
    if (!(people > 0)) return;
    this.pending.push({ people, reduced });
  }

  /** Brings every pennant down at once (the city fell, or a new city). */
  clearPennants() {
    this.pennants.length = 0;
  }

  /** Forgets everything (a new battle or the build phase after a fall). */
  reset() {
    this.carriages.length = 0;
    this.revellers.length = 0;
    this.settlers.length = 0;
    this.sparks.length = 0;
    this.pending.length = 0;
    this.pennants.length = 0;
  }

  /** The city as it stands: the map, the battle (if one runs), and the
   * cells the townsfolk can't walk through (city life's, gates open). */
  sync(map: CityMap, sim: FestivitySim | null, solid: Uint8Array) {
    if (map !== this.map) {
      this.map = map;
      this.roads = [];
      for (let i = 0; i < CELL_COUNT; i++) if (map.city[i] && map.type[i] === CellType.ROAD) this.roads.push(i);
      // Pennants on buildings no longer there come down.
      for (let i = this.pennants.length - 1; i >= 0; i--) {
        const b = map.buildings[this.pennants[i].building];
        if (!b || b.kind === "wall" || b.kind === "gate") this.pennants.splice(i, 1);
      }
    }
    // A fallen city takes its pennants down with it.
    if (sim?.lost) this.clearPennants();
    this.sim = sim;
    this.solid = solid;
  }

  update(dt: number) {
    dt = Math.min(0.15, Math.max(0, dt));
    this.clock += dt;
    if (!this.map) return;
    while (this.pending.length) {
      const p = this.pending.shift()!;
      this.begin(p.people, p.reduced);
    }
    for (const c of this.carriages) this.stepCarriage(c, dt);
    for (let i = this.carriages.length - 1; i >= 0; i--) if (this.carriages[i].alpha <= 0) this.carriages.splice(i, 1);
    for (const s of this.settlers) this.stepSettler(s, dt);
    for (let i = this.settlers.length - 1; i >= 0; i--) if (this.settlers[i].mode === "gone") this.settlers.splice(i, 1);
    for (const r of this.revellers) this.stepReveller(r, dt);
    for (let i = this.revellers.length - 1; i >= 0; i--) if (this.revellers[i].mode === "gone") this.revellers.splice(i, 1);
    for (const s of this.sparks) {
      s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt;
      s.vy += (s.kind === "confetti" ? 2.2 : 1.2) * dt; s.vx *= 1 - 0.9 * dt;
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) if (this.sparks[i].t >= this.sparks[i].life) this.sparks.splice(i, 1);
    this.stepPennants(dt);
  }

  // ── The welcome ─────────────────────────────────────────────────────────
  private standing(): Building[] {
    const sim = this.sim;
    return this.map!.buildings.filter((b) => !b.hidden && b.kind !== "wall" && b.kind !== "gate" && b.kind !== "wallBallista" && (!sim || sim.intact(b)));
  }

  private begin(people: number, reduced: boolean) {
    const size = this.standing().length;
    this.raisePennants(size, reduced);
    if (reduced) return;
    this.cheer(size);
    if (this.carriages.length < FESTIVITY.carriage.most) this.sendCarriage(people);
  }

  /** The keep's middle, where the celebration gathers. */
  private keepAt(): Point {
    const k = this.map!.buildings.find((b) => b.kind === "keep");
    return k ? { x: k.rect.x + k.rect.w / 2, y: k.rect.y + k.rect.h / 2 } : { x: CELLS_W / 2, y: CELLS_H / 2 };
  }

  private sendCarriage(people: number) {
    const map = this.map!;
    const gates = map.buildings.filter((b) => b.kind === "gate" && b.gate && (!this.sim || this.sim.intact(b)));
    const riders = Math.min(FESTIVITY.carriage.crowd, FESTIVITY.carriage.riders + Math.max(0, people - 1));
    const route = gates.length ? this.routeIn(gates[Math.floor(this.rand() * gates.length)]) : null;
    const settlers = Array.from({ length: riders }, (_, i): Settler => ({ id: this.next++ * 10 + i, x: 0, y: 0, mode: "aboard", path: [], t: 0, vx: 0, vy: 0, alpha: 1 }));
    if (!route) {
      // No way in for a carriage: the settlers walk out of the keep instead.
      const at = this.keepAt();
      for (const s of settlers) { s.x = at.x; s.y = at.y + 2; this.disperse(s); this.settlers.push(s); }
      return;
    }
    const c: Carriage = { id: this.next++, route: route.points, at: 0, x: route.points[0].x, y: route.points[0].y, dir: 0, mode: "rolling", t: 0, settlers, alpha: 1, gate: route.gate };
    this.carriages.push(c);
  }

  /** The way in through gate `g`: from off the board, straight out from the
   * gate, along open ground to its outside, through it, and a few cells in.
   * Null when there is no such way. */
  routeIn(g: Building): { points: Point[]; gate: number } | null {
    const d = DIRS[g.gate!.side], mid = { x: g.rect.x + g.rect.w / 2, y: g.rect.y + g.rect.h / 2 };
    const outside = { x: mid.x + d.x * 3, y: mid.y + d.y * 3 };
    // As far in as the street allows (a lonely keep leaves little room).
    const inside = [4, 3, 2.5].map((k) => ({ x: mid.x - d.x * k, y: mid.y - d.y * k })).find((p) => !this.solid[cellAt(p.x, p.y)]);
    if (!inside || !cellInBounds(Math.floor(outside.x), Math.floor(outside.y)) || this.solid[cellAt(outside.x, outside.y)]) return null;
    // The board's edge straight out from the gate.
    const edge = { x: d.x ? (d.x > 0 ? CELLS_W - 0.5 : 0.5) : outside.x, y: d.y ? (d.y > 0 ? CELLS_H - 0.5 : 0.5) : outside.y };
    const off = { x: edge.x + d.x * FESTIVITY.carriage.offBoard, y: edge.y + d.y * FESTIVITY.carriage.offBoard };
    const road = findPath(this.solid, edge, outside, { maxCost: CELL_COUNT, maxNodes: 6000 });
    if (!road || this.solid[cellAt(edge.x, edge.y)]) return null;
    // Through the gate in a straight line, which its opening leaves clear.
    return { points: [off, edge, ...thin(road.map(cellCenter)), outside, mid, inside], gate: g.id };
  }

  private stepCarriage(c: Carriage, dt: number) {
    c.t += dt;
    const gate = this.map!.buildings[c.gate];
    if (c.mode === "rolling") {
      if (this.threat(c)) return this.panic(c);
      // A gate broken on the way: they climb down where they are.
      if (gate && this.sim && !this.sim.intact(gate)) { c.mode = "unloading"; c.t = 0; return; }
      const to = c.route[c.at + 1];
      if (!to) { c.mode = "unloading"; c.t = 0; return; }
      const dx = to.x - c.x, dy = to.y - c.y, dist = Math.hypot(dx, dy), step = FESTIVITY.carriage.speed * dt;
      if (dist > 0.01) c.dir = facing(dx, dy);
      if (dist <= step) { c.x = to.x; c.y = to.y; c.at++; }
      else { c.x += (dx / dist) * step; c.y += (dy / dist) * step; }
      return;
    }
    if (c.mode === "unloading") {
      const each = FESTIVITY.carriage.unload / Math.max(1, c.settlers.length);
      for (let i = 0; i < c.settlers.length; i++) {
        const s = c.settlers[i];
        if (s.mode !== "aboard" || c.t < i * each) continue;
        s.x = c.x + (i % 2 ? 0.6 : -0.6); s.y = c.y + 0.4;
        s.mark = "note";
        this.disperse(s);
        this.settlers.push(s);
      }
      if (c.settlers.every((s) => s.mode !== "aboard")) { c.mode = "empty"; c.t = 0; }
      return;
    }
    if (c.mode === "empty") {
      // The empty carriage stands a moment in the street, then is gone.
      if (c.t > 3) c.alpha = Math.max(0, c.alpha - dt / FESTIVITY.wagon.fade);
      return;
    }
    // Panic: the horse runs for the edge of the map; the wagon stays put.
    const h = c.horse!;
    h.t += dt;
    if (h.t > FESTIVITY.horse.rear) { h.x += h.vx * dt; h.y += h.vy * dt; }
    if (h.x < -4 || h.y < -4 || h.x > CELLS_W + 4 || h.y > CELLS_H + 4) h.alpha = 0;
    if (c.t > FESTIVITY.wagon.abandoned) c.alpha = Math.max(0, c.alpha - dt / FESTIVITY.wagon.fade);
  }

  /** The nearest enemy within the panic distance of `c`, if any. */
  private threat(p: Point): Point | null {
    const sim = this.sim;
    if (!sim) return null;
    let best: Point | null = null, bd: number = FESTIVITY.carriage.panic;
    for (const e of sim.enemies) {
      if (e.hp <= 0 || e.raidProxy) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** Enemies near: everyone out and away, and the horse breaks free. */
  private panic(c: Carriage) {
    const e = this.threat(c)!;
    c.mode = "panic"; c.t = 0;
    const ax = c.x - e.x, ay = c.y - e.y, ad = Math.hypot(ax, ay) || 1;
    // The horse bolts away from the enemy (and off the map).
    c.horse = { x: c.x + [1.6, 0, -1.6, 0][c.dir], y: c.y + [0, 1.6, 0, -1.6][c.dir], vx: (ax / ad) * FESTIVITY.horse.bolt, vy: (ay / ad) * FESTIVITY.horse.bolt, t: 0, alpha: 1 };
    c.settlers.forEach((s, i) => {
      if (s.mode !== "aboard") return;
      const a = Math.atan2(ay, ax) + (this.rand() - 0.5) * 2.4;
      s.x = c.x + (i % 2 ? 0.5 : -0.5); s.y = c.y;
      s.mode = "flee"; s.mark = "!"; s.t = 0;
      s.vx = Math.cos(a) * FESTIVITY.settler.run; s.vy = Math.sin(a) * FESTIVITY.settler.run;
      this.settlers.push(s);
    });
  }

  /** A settler sets off down a street to a home somewhere in the city. */
  private disperse(s: Settler) {
    s.mode = "hop"; s.t = 0;
    const roads = this.roads;
    for (let k = 0; k < 3 && roads.length; k++) {
      const to = cellCenter(roads[Math.floor(this.rand() * roads.length)]);
      const path = findPath(this.solid, s, to, { maxCost: CELL_COUNT, maxNodes: 3000 });
      if (path?.length) { s.path = path.map(cellCenter); return; }
    }
    s.path = [];
  }

  private stepSettler(s: Settler, dt: number) {
    s.t += dt;
    if (s.mode === "hop") { if (s.t >= FESTIVITY.settler.hop) { s.mode = "walk"; s.t = 0; } return; }
    if (s.mode === "flee") {
      s.x += s.vx * dt; s.y += s.vy * dt;
      // Once clear, they make their own way into town (or away).
      if (s.t > 2.5) { s.alpha -= dt / FESTIVITY.settler.fade; if (s.alpha <= 0) s.mode = "gone"; }
      return;
    }
    if (s.mode !== "walk") return;
    if (s.t > 1.2 && s.mark === "note") delete s.mark;
    const to = s.path[0];
    if (!to) { s.alpha -= dt / FESTIVITY.settler.fade; if (s.alpha <= 0) s.mode = "gone"; return; }
    const dx = to.x - s.x, dy = to.y - s.y, d = Math.hypot(dx, dy), step = FESTIVITY.settler.walk * dt;
    if (d <= step) { s.x = to.x; s.y = to.y; s.path.shift(); }
    else { s.x += (dx / d) * step; s.y += (dy / d) * step; }
  }

  // ── Cheering ────────────────────────────────────────────────────────────
  /** The townsfolk turn out round the keep: a few in a young city, a crowd
   * with confetti, and fireworks over the keep, in a great one. */
  private cheer(size: number) {
    const f = FESTIVITY.cheer, keep = this.keepAt();
    const count = Math.min(f.most, f.min + Math.floor(size / f.per));
    const near = this.roads.slice().sort((a, b) => dist2(cellCenter(a), keep) - dist2(cellCenter(b), keep));
    const spots = near.slice(0, Math.max(count * 4, 12));
    this.cheerUntil = this.clock + f.seconds;
    const encore = this.rand() < f.encoreChance ? Math.floor(this.rand() * count) : -1;
    for (let i = 0; i < count && spots.length; i++) {
      const at = cellCenter(spots.splice(Math.floor(this.rand() * spots.length), 1)[0]);
      this.revellers.push({
        id: 700000 + this.next++, x: at.x, y: at.y, t: -this.rand() * 0.6, until: f.seconds * (0.8 + this.rand() * 0.2) + (i === encore ? f.encore : 0),
        watch: i % 6 === 5, path: [], mode: "cheer", alpha: 1, ...(i === encore ? { encore: true } : {}),
      });
    }
    if (size >= f.confetti) for (let k = 0; k < Math.min(60, size * 2); k++) this.burst(keep, "confetti");
    if (size >= f.fireworks) for (let k = 0; k < 3; k++) this.firework({ x: keep.x + (this.rand() - 0.5) * 10, y: keep.y - 4 - this.rand() * 4 }, k * 0.6);
  }

  private burst(at: Point, kind: Spark["kind"], delay = 0) {
    const a = this.rand() * Math.PI * 2, v = kind === "confetti" ? 1 + this.rand() * 3 : 2 + this.rand() * 2.5;
    this.sparks.push({ x: at.x, y: at.y - 1, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === "confetti" ? 3 : 0), t: -delay, life: kind === "confetti" ? 2.2 + this.rand() : 1.2 + this.rand() * 0.4, hue: Math.floor(this.rand() * 6), kind });
  }
  private firework(at: Point, delay: number) {
    for (let k = 0; k < 18; k++) this.burst(at, "firework", delay);
  }

  private stepReveller(r: Reveller, dt: number) {
    r.t += dt;
    if (r.mode === "cheer") {
      if (r.t < r.until) return;
      // Afterwards some go on to the tavern; the rest go home.
      const tavern = this.tavern();
      if (tavern && this.rand() < FESTIVITY.cheer.tavern) {
        const door = sideCells(tavern.rect).find((i) => !this.solid[i]);
        const path = door !== undefined ? findPath(this.solid, r, cellCenter(door), { maxCost: CELL_COUNT, maxNodes: 3000 }) : null;
        if (path?.length) { r.mode = "tavern"; r.path = path.map(cellCenter); r.t = 0; return; }
      }
      r.mode = "tavern"; r.path = []; r.t = 0;
      return;
    }
    if (r.mode !== "tavern") return;
    const to = r.path[0];
    if (!to) { r.alpha -= dt / FESTIVITY.settler.fade; if (r.alpha <= 0) r.mode = "gone"; return; }
    const dx = to.x - r.x, dy = to.y - r.y, d = Math.hypot(dx, dy), step = FESTIVITY.settler.walk * dt;
    if (d <= step) { r.x = to.x; r.y = to.y; r.path.shift(); }
    else { r.x += (dx / d) * step; r.y += (dy / d) * step; }
  }

  /** The tavern: the city's biggest house still standing. */
  private tavern(): Building | null {
    let best: Building | null = null;
    for (const b of this.standing()) if (b.kind === "house" && (!best || b.cells.length > best.cells.length)) best = b;
    return best;
  }

  /** Whether the cheering is under way (for the guards' spears, say). */
  get cheering() { return this.clock < this.cheerUntil; }

  // ── Pennants ────────────────────────────────────────────────────────────
  private raisePennants(size: number, reduced: boolean) {
    const f = FESTIVITY.flags;
    const room = Math.min(f.most, f.min + Math.floor(size / f.per)) - this.pennants.filter((p) => p.fall === undefined).length;
    let raise = Math.min(room, 1 + Math.min(f.raise.most - 1, Math.floor(size / f.raise.per)));
    const free = this.standing().filter((b) => (b.kind === "house" || b.structureUid !== undefined || b.kind === "keep") && !this.pennants.some((p) => p.building === b.id));
    while (raise-- > 0 && free.length) {
      const b = free.splice(Math.floor(this.rand() * free.length), 1)[0];
      this.pennants.push({ building: b.id, x: b.rect.x + 0.5 + this.rand() * Math.max(0, b.rect.w - 1), y: b.rect.y + 0.4, hue: Math.floor(this.rand() * 4), phase: this.rand() * 6.28, raised: reduced ? 1 : 0 });
    }
  }

  private stepPennants(dt: number) {
    const sim = this.sim, map = this.map!;
    for (const p of this.pennants) {
      if (p.fall !== undefined) { p.fall += dt; continue; }
      p.raised = Math.min(1, p.raised + dt / 1.2);
      if (!sim) continue;
      const b = map.buildings[p.building];
      const hit = (b && !sim.intact(b))
        || sim.enemies.some((e) => e.hp > 0 && !e.raidProxy && Math.abs(e.x - p.x) < FESTIVITY.flags.hit && Math.abs(e.y - p.y) < FESTIVITY.flags.hit)
        || (sim.effects ?? []).some((e) => e.kind === "boom" && Math.hypot(e.x - p.x, e.y - p.y) < (e.r ?? 1) + FESTIVITY.flags.hit);
      if (hit) p.fall = 0;
    }
    for (let i = this.pennants.length - 1; i >= 0; i--) if ((this.pennants[i].fall ?? 0) > FESTIVITY.flags.fall) this.pennants.splice(i, 1);
  }
}

const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** A cell path's corners only (straight runs collapsed). */
function thin(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1], b = points[i], c = points[i + 1];
    if ((b.x - a.x) * (c.y - b.y) !== (b.y - a.y) * (c.x - b.x)) out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}
