import { enemyFlying } from "./catalog.ts";
import { enemySize } from "./catalog.ts";
/** Wooden fences ringing some parks, drawn as stout as an outpost's. The
 * battle walks through them (the city's residents and the herds keep to
 * them, `city-life.ts`, `livestock.ts`): enemies, and the larger defenders
 * (`TRAMPLING`), that walk across a section (or a blast next to it) snap it: it splinters into pieces that
 * scatter, settle on the ground and fade away after 5–10 seconds. Fences
 * live only in the renderer and are rebuilt fresh for every city/run. */
import { CELL_COUNT, CELLS_W, ORTHO, cellInBounds, cellIndex, defendRandom, hash01 } from "./grid.ts";

const fx = defendRandom("effects");
import { CellType, type CityMap } from "./citygen.ts";
import { TROOPS } from "./unit-bodies.ts";
import type { DefendSim, Effect } from "./sim.ts";
import type { Drop, Fall } from "./arrival.ts";
import { FENCE_POST_RISE, FENCE_RISE, angled } from "./angle-view.ts";

/** One cell-long section of fence, in cell coordinates; a park's also
 * names the cell beyond it (`out`, -1 off the board). */
export type FenceSection = { x1: number; y1: number; x2: number; y2: number; broken: boolean; out?: number };
type Splinter = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; len: number; age: number; life: number; shade: number };

/** How far inside the park edge the fence runs (cells). */
const INSET = 0.125;
/** Share of parks that are fenced. */
const FENCED = 0.6;
/** Blasts remembered so each breaks fences once; forgotten past this many. */
const BLAST_MEMORY = 200;
/** Defenders this big (`TROOPS` size) or bigger snap the fences they walk
 * through, as every enemy on foot does. */
export const TRAMPLING = 0.42;
/** Fences are edged in dark brown, not the black of buildings. */
const OUTLINE = "#3a2312";

const isPark = (map: CityMap, i: number) => map.type[i] === CellType.PARK || map.type[i] === CellType.WATER;

/** The in-bounds orthogonal neighbours of cell `c`, with their direction. */
function* neighbours(c: number): Generator<[number, number, number]> {
  const x = c % CELLS_W,
    y = (c - x) / CELLS_W;
  for (const [dx, dy] of ORTHO) if (cellInBounds(x + dx, y + dy)) yield [cellIndex(x + dx, y + dy), dx, dy];
}

export function parkFences(map: CityMap): FenceSection[] {
  const out: FenceSection[] = [];
  const flooded = new Uint8Array(CELL_COUNT);
  for (let start = 0; start < CELL_COUNT; start++) {
    if (!isPark(map, start) || flooded[start]) continue;
    const cells = floodPark(map, start, flooded);
    if (cells.length < 4 || hash01(start, 91) > FENCED) continue;
    const sections = cells.flatMap((c) => perimeterEdges(map, c));
    // Every park leaves one section open as a gate: onto a street or open
    // ground where it can (where people come in), and a straight one where
    // it can, never a corner, so the corners all keep their posts.
    const straight = (s: FenceSection) => (s.x1 === s.x2 ? Math.abs(s.y2 - s.y1) : Math.abs(s.x2 - s.x1)) === 1;
    const street = (s: FenceSection) => s.out! >= 0 && (map.type[s.out!] === CellType.ROAD || map.type[s.out!] === CellType.OUT);
    const gates = [sections.filter((s) => straight(s) && street(s)), sections.filter(straight), sections.filter(street), sections].find((g) => g.length)!;
    sections.splice(sections.indexOf(gates[Math.floor(hash01(start, 92) * gates.length)]), 1);
    out.push(...sections);
  }
  return out;
}

/** Every cell of the park holding `start`, grass and pond together. */
function floodPark(map: CityMap, start: number, flooded: Uint8Array): number[] {
  const cells = [start];
  flooded[start] = 1;
  for (let h = 0; h < cells.length; h++)
    for (const [n] of neighbours(cells[h]))
      if (isPark(map, n) && !flooded[n]) {
        flooded[n] = 1;
        cells.push(n);
      }
  return cells;
}

/** Whether (x, y) is a park cell (off the board is not). */
const parkAt = (map: CityMap, x: number, y: number) => cellInBounds(x, y) && isPark(map, cellIndex(x, y));

/** A fence section on each edge of park cell `c` that is the park's outer
 * edge, so each fenced park is ringed all round. Sections run `INSET` in
 * from the edge, and at each end are trimmed (a convex corner) or carried
 * on (a concave one) by `INSET` so the ring's sides meet exactly. */
function perimeterEdges(map: CityMap, c: number): FenceSection[] {
  const x = c % CELLS_W,
    y = (c - x) / CELLS_W;
  const out: FenceSection[] = [];
  for (const [dx, dy] of ORTHO) if (!parkAt(map, x + dx, y + dy)) out.push(edgeSection(map, x, y, dx, dy));
  return out;
}

/** How far the fence along cell (x, y)'s edge facing (dx, dy) carries past
 * the edge's end toward (sx, sy): -INSET where the ring turns outward
 * (convex), +INSET where it turns inward (concave), 0 running straight. */
function endShift(map: CityMap, x: number, y: number, dx: number, dy: number, sx: number, sy: number) {
  if (!parkAt(map, x + sx, y + sy)) return -INSET;
  return parkAt(map, x + sx + dx, y + sy + dy) ? INSET : 0;
}

/** The fence just inside cell (x, y)'s edge facing (dx, dy). */
function edgeSection(map: CityMap, x: number, y: number, dx: number, dy: number): FenceSection {
  const out = cellInBounds(x + dx, y + dy) ? cellIndex(x + dx, y + dy) : -1;
  if (dy !== 0) {
    const fy = dy < 0 ? y + INSET : y + 1 - INSET;
    return { x1: x - endShift(map, x, y, dx, dy, -1, 0), y1: fy, x2: x + 1 + endShift(map, x, y, dx, dy, 1, 0), y2: fy, broken: false, out };
  }
  const fx = dx < 0 ? x + INSET : x + 1 - INSET;
  return { x1: fx, y1: y - endShift(map, x, y, dx, dy, 0, -1), x2: fx, y2: y + 1 + endShift(map, x, y, dx, dy, 0, 1), broken: false, out };
}

/** The in-bounds cells of the 3×3 block around a section's midpoint. */
function cellsAround(s: FenceSection): number[] {
  const mx = Math.floor((s.x1 + s.x2) / 2),
    my = Math.floor((s.y1 + s.y2) / 2);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if (cellInBounds(mx + dx, my + dy)) out.push(cellIndex(mx + dx, my + dy));
  return out;
}

export class Fences {
  sections: FenceSection[] = [];
  splinters: Splinter[] = [];
  private map: CityMap | null = null;
  /** Sections indexed by every cell they touch, for cheap trampling checks. */
  private byCell = new Map<number, FenceSection[]>();
  private lastTime = -1;
  private seenBlasts = new Set<number>();

  sync(map: CityMap) {
    if (map === this.map) return;
    this.map = map;
    this.sections = parkFences(map);
    this.splinters = [];
    this.seenBlasts.clear();
    this.lastTime = -1;
    this.byCell.clear();
    for (const s of this.sections)
      for (const k of cellsAround(s)) {
        const list = this.byCell.get(k);
        if (list) list.push(s);
        else this.byCell.set(k, [s]);
      }
  }

  /** Trample and blast fences, and move the splinters along in sim time. */
  update(sim: DefendSim) {
    const dt = this.lastTime < 0 ? 0 : Math.max(0, Math.min(0.5, sim.time - this.lastTime));
    this.lastTime = sim.time;
    this.trample(sim);
    this.blast(sim);
    this.drift(dt);
  }

  /** Walking enemies, and the larger defenders out of their towers, snap
   * the sections they touch. */
  private trample(sim: DefendSim) {
    for (const e of sim.enemies) if (!enemyFlying(e)) this.tread(e.x, e.y, enemySize(e));
    for (const u of sim.soldiers) {
      const size = TROOPS[u.kind].size;
      if (size >= TRAMPLING && u.hp > 0 && !u.perch?.up) this.tread(u.x, u.y, size);
    }
  }

  /** Snaps the sections something `size` across at (x, y) touches. */
  private tread(x: number, y: number, size: number) {
    const near = this.byCell.get(cellIndex(Math.floor(x), Math.floor(y)));
    if (near) for (const s of near) if (!s.broken && segDist(s, x, y) < size / 2 + 0.06) this.snap(s, x, y);
  }

  /** Each new blast snaps every section within its radius, once. */
  private blast(sim: DefendSim) {
    for (const fx of sim.effects) {
      if (!this.firstSight(fx)) continue;
      for (const s of this.sections) if (!s.broken && segDist(s, fx.x, fx.y) < fx.r) this.snap(s, fx.x, fx.y, 2.2);
    }
    if (this.seenBlasts.size > BLAST_MEMORY) this.seenBlasts.clear();
  }

  /** True the first time a blast is seen, remembering it. */
  private firstSight(fx: Effect) {
    if (fx.kind !== "boom" || fx.seed === undefined || this.seenBlasts.has(fx.seed)) return false;
    this.seenBlasts.add(fx.seed);
    return true;
  }

  /** Splinters slide, spin and slow, and are gone at the end of their life. */
  private drift(dt: number) {
    const drag = Math.exp(-5 * dt);
    for (const p of this.splinters) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.rot += p.vr * dt;
      p.vr *= drag;
    }
    this.splinters = this.splinters.filter((p) => p.age < p.life);
  }

  /** Break a section: it bursts into splinters flung away from the cause. */
  snap(s: FenceSection, fromX: number, fromY: number, force = 1) {
    s.broken = true;
    const n = 6 + Math.floor(fx() * 4);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = s.x1 + (s.x2 - s.x1) * t,
        y = s.y1 + (s.y2 - s.y1) * t;
      const d = Math.hypot(x - fromX, y - fromY) || 1;
      const speed = (0.8 + fx() * 1.6) * force;
      this.splinters.push({
        x,
        y,
        vx: ((x - fromX) / d) * speed + (fx() - 0.5) * 1.2,
        vy: ((y - fromY) / d) * speed + (fx() - 0.5) * 1.2,
        rot: fx() * Math.PI,
        vr: (fx() - 0.5) * 18,
        len: 0.12 + fx() * 0.22,
        age: 0,
        life: 5 + fx() * 5,
        shade: fx(),
      });
    }
  }

  /** With `fall`, the fences of a park just placed go up a piece at a
   * time (`arrival.ts`): what hasn't started is left out, what is falling
   * is drawn raised and faint, and the rest as usual. */
  draw(c: CanvasRenderingContext2D, px: number, fall?: FenceFall) {
    c.save();
    if (fall) drawFenceSections(c, px, this.sections, true, fall, angled(), undefined, PARK);
    else {
      // Standing fences change only when one breaks: their fills are worked
      // out once and replayed, the same calls in the same order.
      const slant = angled();
      let broken = 0;
      for (const sec of this.sections) if (sec.broken) broken++;
      const key = `${px}|${slant}|${broken}`;
      if (this.recordedFor !== this.sections || this.recordedKey !== key) {
        this.recordedFor = this.sections;
        this.recordedKey = key;
        this.recorded = recordFills((r) => drawFenceSections(r, px, this.sections, true, undefined, slant, undefined, PARK));
      }
      replayFills(c, this.recorded);
    }
    for (const p of this.splinters) drawSplinter(c, px, p);
    c.restore();
  }
  private recorded: Fills = { styles: [], rects: new Float64Array(0) };
  private recordedFor: FenceSection[] | null = null;
  private recordedKey = "";
}

/** Which pieces of a fence are falling into place, and how (`arrival.ts`). */
export type FenceFall = { post: (x: number, y: number) => Fall; rail: (x1: number, y1: number, x2: number, y2: number) => Fall };

/** Runs `paint` raised, scaled and faded as `f` says, about cell point (x, y). */
function dropped(c: CanvasRenderingContext2D, px: number, x: number, y: number, f: Drop, paint: () => void) {
  c.save();
  c.globalAlpha *= f.alpha;
  c.translate(x * px, (y + f.dy) * px);
  c.scale(f.scale, f.scale);
  c.translate(-x * px, -y * px);
  paint();
  c.restore();
}

/** A park's fence sections drawn whole (what an edit replaced, dissolving). */
export function drawParkFences(c: CanvasRenderingContext2D, px: number, sections: FenceSection[]) {
  drawFenceSections(c, px, sections, false, undefined, angled(), undefined, PARK);
}

/** A wooden fence's build: how many art pixels across its rail and its
 * posts are, and its wood. */
export type FenceStyle = { rail: number; post: number; tones: { rail: readonly string[]; post: readonly string[]; cap: string } };
const TONES = { rail: ["#6e4a2a", "#8a6038", "#a37446"], post: ["#4a2f19", "#5e3d22", "#76502e"], cap: "#87613a" };
/** A building's fence (a yard's, an outpost's, a scenario's): a rail three
 * art pixels across (one of wood between its dark edges) and posts four
 * across. */
export const STOUT: FenceStyle = { rail: 3, post: 4, tones: TONES };
/** A park's lighter fence, a pixel thinner still: a rail of two (its lit
 * top and a dark edge below) and posts three across. */
export const PARK: FenceStyle = { rail: 2, post: 3, tones: TONES };
/** The art rows a rail or post `n` across spans about its line. */
const span = (n: number) => { const lo = -Math.floor(n / 2); return { lo, hi: lo + n }; };

/** Standing fence sections (an Ambush outpost's fence cells, a park's
 * ring), all of them at once so the posts know where the fence stops; with
 * `fall`, pieces going up as `Fences.draw` says; with `at`, posts there
 * only (a yard's corners); in `style` (`STOUT` or a park's `PARK`). */
export function drawFenceSections(c: CanvasRenderingContext2D, px: number, sections: FenceSection[], shadow = false, fall?: FenceFall, slant = angled(), at?: { x: number; y: number }[], style: FenceStyle = STOUT) {
  const intact = sections.filter((s) => !s.broken);
  const a = px / 8, snap = (v: number) => Math.round(v * a);
  // Fills art pixels [u0, u1) × [v0, v1), measured from cell point (x, y).
  const fill: Fill = (x, y, u0, v0, u1, v1, colour) => {
    if (u1 <= u0 || v1 <= v0) return;
    const X0 = snap(x * 8 + u0), Y0 = snap(y * 8 + v0);
    c.fillStyle = colour;
    c.fillRect(X0, Y0, snap(x * 8 + u1) - X0, snap(y * 8 + v1) - Y0);
  };
  const { lo, hi } = span(style.rail);
  c.save();
  // With `shadow`, a shadow cast to the lower right first (where nothing
  // else casts the fence's).
  if (shadow)
    for (const s of intact) {
      if (fall && fall.rail(s.x1, s.y1, s.x2, s.y2) !== null) continue;
      const flat = s.y1 === s.y2, x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), len = (flat ? Math.abs(s.x2 - s.x1) : Math.abs(s.y2 - s.y1)) * 8;
      if (flat) fill(x, y, lo + 2, hi, len + hi + 2, hi + 2, "rgba(6,10,5,0.36)");
      else fill(x, y, hi, lo + 2, hi + 2, len + hi + 2, "rgba(6,10,5,0.36)");
    }
  // Seen at a slant (`slant`, Angle view) they stand up, drawn from the
  // back forward so nearer pieces cover farther ones.
  const rails = slant ? [...intact].sort((p, q) => Math.max(p.y1, p.y2) - Math.max(q.y1, q.y2)) : intact;
  for (const s of rails) {
    const f = fall ? fall.rail(s.x1, s.y1, s.x2, s.y2) : null;
    if (f === false) continue;
    const one = () => (slant ? angledRail : flatRail)(s, fill, style);
    if (f) dropped(c, px, (s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, f, one);
    else one();
  }
  const posts = at ? [...at] : postPoints(intact);
  if (slant) posts.sort((p, q) => p.y - q.y);
  for (const { x, y } of posts) {
    const f = fall ? fall.post(x, y) : null;
    if (f === false) continue;
    const one = () => (slant ? angledPost : flatPost)(x, y, fill, style);
    if (f) dropped(c, px, x, y, f, one);
    else one();
  }
  c.restore();
}

/** A rail seen from above: edged in dark brown, its wood lit along the top
 * (or the left) with a knot every few pixels; a two-pixel rail is its lit
 * top over a dark edge. */
function flatRail(s: FenceSection, fill: Fill, { rail, tones }: FenceStyle) {
  const { lo, hi } = span(rail);
  const flat = s.y1 === s.y2, x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), len = (flat ? Math.abs(s.x2 - s.x1) : Math.abs(s.y2 - s.y1)) * 8;
  const box = (o0: number, o1: number, l0: number, l1: number, colour: string) =>
    flat ? fill(x, y, l0, o0, l1, o1, colour) : fill(x, y, o0, l0, o1, l1, colour);
  box(lo, hi, lo, len + hi, OUTLINE);
  const wood0 = rail > 2 ? lo + 1 : lo, wood1 = hi - 1;
  box(wood0, wood1, lo + 1, len + hi - 1, rail > 3 ? tones.rail[1] : tones.rail[2]);
  if (rail > 3) box(wood0, wood0 + 1, lo + 1, len + hi - 1, tones.rail[2]);
  for (let l = 3; l < len; l += 4) box(rail > 3 ? wood0 + 1 : wood0, wood1, l, l + 1, rail > 2 ? tones.rail[0] : tones.rail[1]);
}

/** A post seen from above, capped and lit to the upper left. */
function flatPost(x: number, y: number, fill: Fill, { post, tones }: FenceStyle) {
  const { lo: p0, hi: p1 } = span(post);
  fill(x, y, p0, p0, p1, p1, OUTLINE);
  fill(x, y, p0 + 1, p0 + 1, p1 - 1, p1 - 1, post > 3 ? tones.post[1] : tones.cap);
  if (post < 4) return;
  fill(x, y, p0 + 1, p0 + 1, p1 - 1, p0 + 2, tones.cap);
  fill(x, y, p0 + 1, p0 + 1, p0 + 2, p1 - 1, tones.post[2]);
  fill(x, y, p1 - 2, p0 + 2, p1 - 1, p1 - 1, tones.post[0]);
}

/** Where a stout fence's posts stand: at every corner, at every other
 * cell and wherever the fence stops. */
function postPoints(intact: FenceSection[]) {
  const ends = new Map<string, { x: number; y: number; n: number }>();
  for (const s of intact)
    for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) {
      const k = `${x * 2},${y * 2}`, e = ends.get(k);
      if (e) e.n++;
      else ends.set(k, { x, y, n: 1 });
    }
  return [...ends.values()].filter(({ x, y, n }) => (x % 1 !== 0 && y % 1 !== 0) || n === 1 || (x % 1 === 0 ? x : y) % 2 === 0);
}

type Fill = (x: number, y: number, u0: number, v0: number, u1: number, v1: number, colour: string) => void;

/** Rectangle fills taken down in order: each one's colour and box. */
type Fills = { styles: string[]; rects: Float64Array };

/** The fills `paint` makes (it may only save, restore, set `fillStyle`
 * and `fillRect`). */
function recordFills(paint: (c: CanvasRenderingContext2D) => void): Fills {
  const styles: string[] = [], rects: number[] = [];
  const recorder = {
    fillStyle: "" as string,
    save() {},
    restore() {},
    fillRect(x: number, y: number, w: number, h: number) { styles.push(this.fillStyle); rects.push(x, y, w, h); },
  };
  paint(recorder as unknown as CanvasRenderingContext2D);
  return { styles, rects: Float64Array.from(rects) };
}

/** Makes recorded fills again on `c`, as `drawFenceSections` would. */
function replayFills(c: CanvasRenderingContext2D, f: Fills) {
  c.save();
  for (let i = 0; i < f.styles.length; i++) {
    c.fillStyle = f.styles[i];
    c.fillRect(f.rects[i * 4], f.rects[i * 4 + 1], f.rects[i * 4 + 2], f.rects[i * 4 + 3]);
  }
  c.restore();
}

/** A rail seen at a slant (Angle view), raised `FENCE_RISE` art pixels: an
 * east–west one showing its lit top above its boarded south face, a
 * north–south one its top run north and its south end. */
function angledRail(s: FenceSection, fill: Fill, { rail, tones }: FenceStyle) {
  const { lo, hi } = span(rail), H = FENCE_RISE, top = Math.max(1, rail - 2);
  const flat = s.y1 === s.y2, x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), len = (flat ? Math.abs(s.x2 - s.x1) : Math.abs(s.y2 - s.y1)) * 8;
  if (flat) {
    // Top edge `T`: the rail's top, then its face, boarded.
    const T = lo - H;
    fill(x, y, lo, T, len + hi, hi, OUTLINE);
    fill(x, y, lo + 1, T + 1, len + hi - 1, T + 1 + top, tones.rail[2]);
    fill(x, y, lo + 1, T + 1 + top, len + hi - 1, hi - 1, tones.post[1]);
    fill(x, y, lo + 1, T + 1 + top, len + hi - 1, T + 2 + top, tones.post[0]);
    for (let l = 2; l < len; l += 3) fill(x, y, l, T + 2 + top, l + 1, hi - 1, tones.post[0]);
    return;
  }
  // Its top runs from `H` north of its north end; its south end's face
  // shows below it.
  const l0 = lo - H, l1 = len + hi, face = l1 - H - 1, w1 = rail > 2 ? hi - 1 : hi;
  fill(x, y, lo, l0, w1 === hi ? hi + 1 : hi, l1, OUTLINE);
  fill(x, y, lo + (rail > 2 ? 1 : 0), l0 + 1, w1, face, tones.rail[2]);
  if (rail > 3) fill(x, y, lo + 2, l0 + 1, w1, face, tones.rail[1]);
  for (let l = l0 + 4; l < face; l += 4) fill(x, y, lo + (rail > 2 ? 1 : 0), l, w1, l + 1, tones.rail[0]);
  fill(x, y, lo + (rail > 2 ? 1 : 0), face, w1, l1 - 1, tones.post[1]);
  fill(x, y, lo + (rail > 2 ? 1 : 0), face, w1, face + 1, tones.post[0]);
}

/** A post seen at a slant, raised `FENCE_POST_RISE`: its cap lit to the
 * upper left, its face below in shade. */
function angledPost(x: number, y: number, fill: Fill, { post, tones }: FenceStyle) {
  const P = FENCE_POST_RISE, { lo: p0, hi: p1 } = span(post), T = p0 - P;
  fill(x, y, p0, T, p1, p1, OUTLINE);
  fill(x, y, p0 + 1, T + 1, p1 - 1, T + post - 1, tones.cap);
  fill(x, y, p0 + 1, T + 1, p1 - 1, T + 2, tones.post[2]);
  fill(x, y, p0 + 1, T + post - 1, p1 - 1, p1 - 1, tones.post[1]);
  if (post > 3) {
    fill(x, y, p0 + 1, T + post - 1, p0 + 2, p1 - 1, tones.post[2]);
    fill(x, y, p1 - 2, T + post - 1, p1 - 1, p1 - 1, tones.post[0]);
  }
  fill(x, y, p0 + 1, T + post - 1, p1 - 1, T + post, OUTLINE);
}

/** A splinter, fading out over its last couple of seconds. */
function drawSplinter(c: CanvasRenderingContext2D, px: number, p: Splinter) {
  c.globalAlpha = Math.min(1, (p.life - p.age) / 2);
  c.save();
  c.translate(p.x * px, p.y * px);
  c.rotate(p.rot);
  const L = p.len * px,
    W = Math.max(1, px * 0.06);
  c.fillStyle = OUTLINE;
  c.fillRect(-L / 2 - 0.5, -W / 2 - 0.5, L + 1, W + 1);
  c.fillStyle = p.shade < 0.5 ? "#9a7648" : "#b8925c";
  c.fillRect(-L / 2, -W / 2, L, W);
  c.restore();
}

/** How far (x, y) lies from section `s` (cells). */
export function segDist(s: FenceSection, x: number, y: number) {
  const dx = s.x2 - s.x1,
    dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(s.x1 + dx * t - x, s.y1 + dy * t - y);
}
