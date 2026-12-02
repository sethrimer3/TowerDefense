/** Angle view's city wall, stone gates and bastions as block models
 * (`angle-blocks.ts`), to the same rules as every building
 * (`docs/design/angle-view-perspective.md`): seen from due south, down at 45
 * degrees, one scale, lit from the upper left, in the area's own stone
 * (`wallStone`). The wall is two cells thick, `WALL_Z` high with a parapet
 * and merlons on every side open to the outside; gates are two towers and a
 * gatehouse over an arched passage whose doors swing inward; a bastion is a
 * battlemented tower the ballista stands on. Pure. */
import { Model, mix, render, type Render, shade } from "./angle-blocks.ts";
import { R, planks, slit, decors, type Decor } from "./angle-parts.ts";
import { damaged } from "./angle-recipes.ts";
import { wallStone } from "./area-wall-art.ts";
import type { AreaId } from "./areas.ts";
import { hash } from "./grid.ts";
import type { Side } from "./layout.ts";

const ART = 8;

/** Heights in art pixels: the wall's walk, its parapet and merlons above
 * (`WALL_DEPTH` in all), a gate's towers and gatehouse, a bastion's deck. */
export const WALL_Z = 8, WALL_DEPTH = WALL_Z + 2;
export const GATE_TOWER_Z = 16, GATE_HOUSE_Z = 12, GATE_DEPTH = GATE_TOWER_Z + 2;
export const BASTION_Z = 12, BASTION_DEPTH = BASTION_Z + 2;

/** What stands in a cell beside a wall stone: open ground (or a breach),
 * a standing wall stone, a gate or bastion the wall runs into, the city. */
export type WallCode = 0 | 1 | 2 | 3;

const OUTLINE = 0x0b0907;
const rgba = (c: number) => ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Darkens every filled pixel of `r` beside an empty one (within its rows;
 * past its sides counts as filled when `openSides` is false): the outline
 * drawn inside the silhouette, so joined pieces meet without one. */
function ring(r: Render, openSides: boolean) {
  const { pixels, w, h } = r, line: number[] = [];
  const empty = (x: number, y: number) => (y < 0 || y >= h ? true : x < 0 || x >= w ? openSides : pixels[y * w + x] >>> 24 < 128);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (pixels[y * w + x] >>> 24 >= 128 && (empty(x - 1, y) || empty(x + 1, y) || empty(x, y - 1) || empty(x, y + 1))) line.push(y * w + x);
  for (const i of line) pixels[i] = rgba(OUTLINE);
}

/** The area's dressed stone, keyed to the board (`ox`, `oy` added to the
 * model's own coordinates) so neighbouring pieces match, `top` high. South faces are
 * ashlar: courses 3 rows high of blocks 6 wide, staggered, each with a lit
 * chamfer along its top and left, a shaded right edge and a sunk joint
 * below; a darker plinth course at the foot and a lit coping course with a
 * shadow under it at the wall walk, merlons capped in the light. Tops are
 * staggered flagstones, each lit along its north and west edges, the
 * joints between them dark (mossy in Mossbound Ruins, where moss also
 * creeps up the foot and hangs from the coping). */
function wallSurface(area: AreaId, ox: number, oy: number, decor: Decor = () => -1, top = WALL_Z) {
  const { ramp, mortar } = wallStone(area);
  const [r0, r1, r2, r3] = ramp;
  const joint = mix(mortar, r0, 0.5), shine = mix(r3, 0xffffff, 0.18), chamfer = mix(r2, r3, 0.55);
  const mossy = area === "moss", moss = [0x3c4a26, 0x4e5e30, 0x627640] as const;
  const vary = (c: number, h: number) => (h % 5 === 0 ? shade(c, 0.92) : h % 7 === 0 ? shade(c, 1.05) : c);
  return (x: number, y: number, z: number, face: "top" | "south") => {
    const d = decor(x, y, z, face);
    if (d >= 0) return d;
    const wx = mod(x + ox, 64), wy = mod(y + oy, 64);
    if (face === "top") {
      if (z >= top) return shine;
      // Flagstones 5 by 3, each row staggered.
      const row = Math.floor(wy / 3), u = mod(wx + (row % 2) * 2 + (row % 3), 5), v = wy % 3;
      const flag = hash(Math.floor((wx + (row % 2) * 2 + (row % 3)) / 5), row, 0x51);
      if (u === 0 || v === 0) return mossy && hash(wx, wy, 7) % 4 === 0 ? moss[1] : joint;
      if (u === 1 || v === 1) return vary(shine, flag);
      return vary(flag % 3 === 0 ? chamfer : r3, flag);
    }
    // The coping at the wall walk, and the shadow it throws.
    if (z === top - 1) return mossy && hash(wx, 31) % 9 === 0 ? moss[2] : wx % 2 ? r3 : shine;
    if (z === top - 2) return mossy && hash(wx, 33) % 6 === 0 ? moss[0] : shade(r1, 0.85);
    // Merlons: plain blocks capped in the light.
    if (z >= top) return z === top + 1 ? chamfer : wx % 2 ? r2 : vary(r2, hash(wx, z));
    const course = Math.floor(z / 3), zr = z % 3;
    const b = wx + (course % 2) * 3, p = mod(b, 6), block = hash(Math.floor(b / 6), course, 0x52);
    // Moss creeping up from the ground.
    if (mossy && z <= 1 + (hash(wx, 35) % 3) && hash(Math.floor(wx / 3), 36) % 3 === 0) return moss[z % 3];
    if (zr === 0) return joint;
    if (p === 0) return joint;
    const plinth = course === 0;
    let c = zr === 2 ? chamfer : p === 1 ? mix(r2, r3, 0.3) : p === 5 ? r1 : r2;
    if (zr !== 2 && p !== 1 && p !== 5 && hash(wx, z, block) % 11 === 0) c = r1;
    c = vary(c, block);
    return plinth ? shade(c, 0.86) : c;
  };
}

/** Parapet and merlons along the edge of the box from (x0, y0) to (x1, y1)
 * on `side`, from height `z`, merlons keyed to the board (`ox`, `oy`). */
function parapet(m: Model, x0: number, y0: number, x1: number, y1: number, side: Side, z: number, s: number, ox = 0, oy = 0) {
  const ns = side === "n" || side === "s";
  const fixed = side === "n" ? y0 : side === "s" ? y1 : side === "w" ? x0 : x1;
  for (let a = ns ? x0 : y0; a <= (ns ? x1 : y1); a++) {
    const x = ns ? a : fixed, y = ns ? fixed : a;
    m.set(x, y, z, s);
    if (Math.floor(mod(a + (ns ? ox : oy), 64) / 2) % 2 === 0) m.set(x, y, z + 1, s);
  }
}

const SIDES: readonly [Side, number, number][] = [["n", 0, -1], ["s", 0, 1], ["w", -1, 0], ["e", 1, 0]];

const cells = new Map<string, Render>();

/** The wall stone in cell (cx, cy) in Angle view, whose neighbours are
 * `code(dx, dy)` (for dx −2…2, dy −2…3), at damage `stage`: 8 art pixels
 * wide and `8 + WALL_DEPTH` high, the cell's rows at the bottom. Only the
 * pixels this stone draws are kept, so the nearer stones south of it,
 * painted after, cover it as they would. */
export function angledWallCell(area: AreaId, cx: number, cy: number, code: (dx: number, dy: number) => WallCode, stage = 0, seed = 0): Render {
  let codes = "";
  for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 2; dx++) codes += code(dx, dy);
  const key = `${area}:${cx & 7}:${cy & 7}:${codes}:${stage}:${seed}`;
  let r = cells.get(key);
  if (r) return r;
  // Three cells across (the stone in the middle), four down: the stone,
  // the one behind it and the two in front.
  const m = new Model(3 * ART, 4 * ART, WALL_DEPTH);
  const ox = ((cx & 7) - 1) * ART, oy = ((cy & 7) - 1) * ART;
  const mine = m.surface(wallSurface(area, ox, oy)), other = m.surface(wallSurface(area, ox, oy));
  for (let dy = -1; dy <= 2; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (code(dx, dy) !== 1) continue;
      const s = dx === 0 && dy === 0 ? mine : other;
      const x0 = (dx + 1) * ART, y0 = (dy + 1) * ART, x1 = x0 + ART - 1, y1 = y0 + ART - 1;
      m.box(x0, y0, 0, x1, y1, WALL_Z - 1, s);
      for (const [side, sx, sy] of SIDES) if (code(dx + sx, dy + sy) === 0) parapet(m, x0, y0, x1, y1, side, WALL_Z, s, ox, oy);
    }
  const full = render(m, WALL_DEPTH);
  ring(full, false);
  // The middle column, from `WALL_DEPTH` rows above the stone's own rows
  // down to its foot, only what the stone itself drew.
  const W = ART, H = ART + WALL_DEPTH, out = new Uint32Array(W * H), top = full.depth + ART - WALL_DEPTH;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (top + y) * full.w + ART + x;
      if (full.from![i] === mine) out[y * W + x] = full.pixels[i];
    }
  r = { pixels: out, w: W, h: H, depth: WALL_DEPTH };
  if (stage) r = damaged(r, stage, hash(seed, cx, cy));
  if (cells.size > 3000) cells.clear();
  cells.set(key, r);
  return r;
}

const gates = new Map<string, Render>();

/** A stone gate on `side` in Angle view with its doors at `frame` (0 shut
 * to `frames - 1` wide open), at damage `stage`: its rect's art pixels
 * across and `GATE_DEPTH` more rows high. Two towers at its ends, a
 * gatehouse between over an arched passage; in a wall running east–west
 * the passage and its doors show through the arch in its south face,
 * otherwise the gatehouse roofs the passage. */
export function angledGate(side: Side, frame: number, frames: number, area: AreaId, stage = 0, seed = 0): Render {
  const key = `${side}:${frame}:${area}:${stage}:${seed}`;
  let r = gates.get(key);
  if (r) return r;
  const along = side === "n" || side === "s", L = 4 * ART, D = 2 * ART;
  const W = along ? L : D, Hh = along ? D : L, m = new Model(W, Hh, GATE_DEPTH);
  const { ramp, mortar } = wallStone(area);
  const T = ART; // A tower's width along the wall.
  const passage = { a0: T + 2, a1: L - T - 3 };
  const arch: Decor = (x, _y, z, face) => (face === "south" && along && z === 8 && (x === passage.a0 || x === passage.a1) ? ramp[0] : -1);
  const body = m.surface(wallSurface(area, 0, 0, decors(arch, slit(3, 9), slit(L - 4, 9)), GATE_TOWER_Z));
  const house = m.surface(wallSurface(area, 0, 0, arch, GATE_HOUSE_Z));
  const floor = m.surface(() => shade(mortar, 0.7), true);
  const wood = m.surface(planks(R.plank, (_x, _y, z) => (z === 3 || z === 6 ? R.iron[1] : -1)));
  if (along) {
    for (const [x0, x1] of [[0, T - 1], [L - T, L - 1]]) {
      m.box(x0, 0, 0, x1, D - 1, GATE_TOWER_Z - 1, body);
      for (const s of ["n", "s", "w", "e"] as const) parapet(m, x0, 0, x1, D - 1, s, GATE_TOWER_Z, body);
    }
    m.box(T, 0, 0, L - T - 1, D - 1, GATE_HOUSE_Z - 1, house);
    for (const s of ["n", "s"] as const) parapet(m, T, 0, L - T - 1, D - 1, s, GATE_HOUSE_Z, house);
    // The passage, its arch a pixel narrower at the top, paved.
    m.clear(passage.a0, 0, 0, passage.a1, D - 1, 7);
    m.clear(passage.a0 + 1, 0, 8, passage.a1 - 1, D - 1, 8);
    m.box(passage.a0, 0, 0, passage.a1, D - 1, 0, floor);
    // The doors, near the outer arch, swing inward about their hinges.
    const out = side === "n" ? 3 : D - 4, inward = side === "n" ? 1 : -1;
    const turn = (Math.PI / 2) * (frames > 1 ? frame / (frames - 1) : 0), leaf = (passage.a1 - passage.a0 + 1) / 2;
    for (const [hinge, dir] of [[passage.a0, 1], [passage.a1, -1]] as const)
      for (let t = 0; t < leaf; t += 0.5) {
        const x = Math.round(hinge + dir * t * Math.cos(turn)), y = Math.round(out + inward * t * Math.sin(turn));
        m.box(x, y, 1, x, y, 7, wood);
      }
  } else {
    for (const [y0, y1] of [[0, T - 1], [L - T, L - 1]]) {
      m.box(0, y0, 0, D - 1, y1, GATE_TOWER_Z - 1, body);
      for (const s of ["n", "s", "w", "e"] as const) parapet(m, 0, y0, D - 1, y1, s, GATE_TOWER_Z, body);
    }
    m.box(0, T, 0, D - 1, L - T - 1, GATE_HOUSE_Z - 1, house);
    for (const s of ["w", "e"] as const) parapet(m, 0, T, D - 1, L - T - 1, s, GATE_HOUSE_Z, house);
  }
  r = render(m, GATE_DEPTH);
  if (stage) r = damaged(r, stage, seed);
  if (gates.size > 400) gates.clear();
  gates.set(key, r);
  return r;
}

const bastions = new Map<string, Render>();

/** A wall ballista's bastion in Angle view at damage `stage`: a
 * battlemented stone tower on its 2 × 2 lot, `BASTION_Z` to its deck. */
export function angledBastion(area: AreaId, stage = 0, seed = 0): Render {
  const key = `${area}:${stage}:${seed}`;
  let r = bastions.get(key);
  if (r) return r;
  const N = 2 * ART, m = new Model(N, N, BASTION_DEPTH);
  const s = m.surface(wallSurface(area, 0, 0, decors(slit(4, 5), slit(N - 5, 5)), BASTION_Z));
  m.box(0, 0, 0, N - 1, N - 1, BASTION_Z - 1, s);
  for (const side of ["n", "s", "w", "e"] as const) parapet(m, 0, 0, N - 1, N - 1, side, BASTION_Z, s);
  r = render(m, BASTION_DEPTH);
  if (stage) r = damaged(r, stage, seed);
  if (bastions.size > 200) bastions.clear();
  bastions.set(key, r);
  return r;
}
