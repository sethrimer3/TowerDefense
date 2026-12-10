/** The parts Angle view's buildings are built from (`angle-blocks.ts`):
 * material ramps and their surfaces (stone, brick, planks, plaster and
 * timber, tile, thatch, slate, shingle, metal, cloth, glow, earth), and
 * builders for walls, roofs, towers, battlements, fences and yard props,
 * all to the rules in `docs/design/angle-view-perspective.md`. Pure. */
import { type Face, Model, type Ramp, type Surface, mix, shade } from "./angle-blocks.ts";
import { hash } from "./grid.ts";

/** Material ramps, dark to light (tone 3 lit tops, 2 south faces, 1
 * joints and shaded slopes, 0 recesses). */
export const R = {
  stone: [0x4f4b44, 0x7a756b, 0x9a948a, 0xbdb7aa],
  pale: [0x66625b, 0x948f85, 0xb5b0a5, 0xd9d3c6],
  dark: [0x24232a, 0x38363f, 0x4c4a55, 0x666370],
  brick: [0x5a2a22, 0x7e3c2e, 0x9a4e3a, 0xb8674c],
  plank: [0x4a3220, 0x6b4a2c, 0x86603a, 0xa47a4c],
  timber: [0x2e2016, 0x463020, 0x5c412b, 0x76563a],
  plaster: [0x8f8370, 0xb8ab94, 0xd3c7ae, 0xe9dfc8],
  tile: [0x5e2a20, 0x86402e, 0xa6553a, 0xc4704c],
  thatch: [0x6a5428, 0x8e7236, 0xb0924a, 0xcdb064],
  slate: [0x2a2f38, 0x3e4552, 0x56606e, 0x76808e],
  shingle: [0x3a2c22, 0x54402e, 0x6e553c, 0x8c6e4e],
  lead: [0x3c4450, 0x56606e, 0x748090, 0x96a2b2],
  iron: [0x1c1c20, 0x2e2e34, 0x4a4a52, 0x74747e],
  gold: [0x7a5a22, 0xa8822e, 0xd8b04e, 0xf4dc8a],
  marble: [0x9a9aa4, 0xc2c2cc, 0xdedee6, 0xf6f6fa],
  dirt: [0x4a3c2c, 0x5e4c38, 0x725e44, 0x86704f],
  grass: [0x2e4a26, 0x3e6230, 0x4e7a3a, 0x64944a],
  canvas: [0x6e6450, 0x948a70, 0xb4aa8c, 0xd2c8a8],
  straw: [0x8a6a2c, 0xb08e40, 0xceac56, 0xe6c874],
  sand: [0x6e5e44, 0x8e7c5a, 0xa89470, 0xc4b08a],
} satisfies Record<string, Ramp>;

/** A ramp from one colour: its light, mid, shade and dark. */
export const ramp = (c: number): Ramp => [shade(c, 0.45), shade(c, 0.72), c, mix(c, 0xffffff, 0.28)];

/** A face's colour override at (x, z) on a south face (or (x, y) on a
 * top), -1 for none. */
export type Decor = (x: number, y: number, z: number, face: Face) => number;
const none: Decor = () => -1;

/** Coursed stone: courses 3 rows high, blocks staggered; flagged tops. */
export const stone = (r: Ramp, decor: Decor = none, seed = 0): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  if (d >= 0) return d;
  if (face === "top") return (x + y * 3) % 4 === 0 && hash(x, y, seed) % 3 === 0 ? r[2] : r[3];
  const course = Math.floor(z / 3);
  if (z % 3 === 2) return r[1];
  if ((x + course * 2 + (hash(course, seed) % 2)) % 5 === 0) return r[1];
  return hash(x, z, seed + 1) % 7 === 0 ? r[3] : r[2];
};

/** Brick: courses 2 rows high, bricks 4 wide, staggered. */
export const brick = (r: Ramp, decor: Decor = none): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  if (d >= 0) return d;
  if (face === "top") return r[3];
  if (z % 2 === 1) return r[1];
  return (x + (Math.floor(z / 2) % 2) * 2) % 4 === 0 ? r[1] : r[2];
};

/** Vertical boards, seams every 3 columns. */
export const planks = (r: Ramp, decor: Decor = none): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  if (d >= 0) return d;
  if (face === "top") return y % 3 === 0 ? r[2] : r[3];
  return x % 3 === 0 ? r[1] : hash(x, z, 5) % 9 === 0 ? r[3] : r[2];
};

/** Plaster between dark timbers: posts at the box's ends and every 6
 * columns, a sill and a plate, one brace in every other bay. */
export const timbered = (plaster: Ramp, wood: Ramp, x0: number, x1: number, z0: number, z1: number, decor: Decor = none): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  if (d >= 0) return d;
  if (face === "top") return wood[3];
  const u = x - x0;
  if (x === x0 || x === x1 || u % 6 === 0 || z === z0 || z === z1) return wood[2];
  if (Math.floor(u / 6) % 2 === 0 && u % 6 === z - z0 && z - z0 < 6) return wood[1];
  return hash(x, z, 9) % 11 === 0 ? plaster[1] : plaster[2];
};

/** One flat colour (tone by face). */
export const plain = (r: Ramp, decor: Decor = none): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  return d >= 0 ? d : face === "top" ? r[3] : r[2];
};

/** A glowing surface (fire, runes, a crystal), brightest on top. */
export const glow = (r: Ramp): Surface => (x, y, z, face) => (face === "top" ? r[3] : (x + z) % 2 ? r[2] : r[3]);

/** Earth, ground cover (`flat`: no south face): mottled. */
export const earth = (r: Ramp, seed = 0): Surface => (x, y) => {
  const h = hash(x, y, seed) % 9;
  return h === 0 ? r[1] : h < 3 ? r[3] : r[2];
};

/** Which way a roof block's slope faces. */
export type Slope = "S" | "N" | "W" | "E" | "top";

/** Roofing, shaded by which way each block's slope faces (`facing`), in
 * courses of separate pieces, each its own shade:
 * - tile: barrel tiles in columns, a lit crest and a shaded trough, their
 *   rounded lips over the course below;
 * - slate: staggered slates 4 wide with scalloped ends, blue-grey sheen;
 * - shingle: staggered wooden shingles 3 wide, weathered unevenly;
 * - thatch: straw in streaks, its layered edge ragged, bound every third
 *   course;
 * - lead: sheets between standing seams, each seam lit on its west side.
 * A south slope shows each course as two rows of its pieces' faces and the
 * row of their butt ends below; other slopes show the pieces' faces in
 * rows, lit on the west, shaded on the east and north. */
export const roofing = (r: Ramp, kind: "tile" | "slate" | "shingle" | "thatch" | "lead", facing: (x: number, y: number, z: number) => Slope, decor: Decor = none): Surface => {
  const W = kind === "slate" || kind === "lead" ? 4 : 3;
  const sheen = mix(r[3], 0xffffff, 0.15);
  // A piece's own shade, so the roof reads as laid by hand.
  const vary = (c: number, h: number) => (kind === "tile" ? (h % 4 === 0 ? shade(c, 0.9) : h % 5 === 0 ? mix(c, 0xd08040, 0.15) : c) : h % 3 === 0 ? shade(c, 0.9) : h % 7 === 0 ? mix(c, r[3], 0.35) : c);
  return (x, y, z, face) => {
    const d = decor(x, y, z, face);
    if (d >= 0) return d;
    const s = facing(x, y, z);
    if (s === "S") {
      const course = z;
      const stagger = kind === "tile" ? 0 : kind === "shingle" ? hash(course, 0x5e) % W : (course % 2) * (W >> 1);
      const p = mod(x + stagger, W), piece = hash(Math.floor((x + stagger) / W), course, 0x5f);
      if (kind === "thatch") {
        const streak = hash(x, Math.floor(course / 2), 0x60);
        if (face === "south") return course % 3 === 0 ? (x % 2 ? r[0] : mix(r[0], r[1], 0.5)) : streak % 2 ? r[1] : r[0];
        return y % 2 ? (streak % 4 === 0 ? r[3] : r[2]) : streak % 3 === 0 ? sheen : mix(r[2], r[3], 0.5);
      }
      if (face === "south") {
        // The butt ends: tiles' and slates' rounded lips, a shingle's square edge.
        if (kind === "tile") return p === 0 ? r[2] : p === 1 ? r[1] : r[0];
        if (kind === "slate") return p === 1 || p === 2 ? r[1] : r[0];
        if (kind === "lead") return p === 0 ? r[2] : r[1];
        return p === 0 ? r[0] : vary(r[1], piece);
      }
      if (kind === "tile") {
        const c = p === 0 ? (y % 2 ? r[3] : sheen) : p === 1 ? r[2] : r[1];
        return vary(c, piece);
      }
      if (kind === "lead") return p === 0 ? sheen : p === 1 ? r[1] : y % 2 ? r[2] : mix(r[2], r[3], 0.3);
      if (p === 0) return r[1];
      // The upper row of a course shines where the one above lets light in.
      const c = y % 2 === 0 && p === 1 ? mix(r[2], r[3], 0.6) : kind === "slate" && p === W - 1 ? mix(r[1], r[2], 0.5) : r[2];
      return vary(c, piece);
    }
    const lit = s === "W" || s === "top", tone = lit ? 3 : 1;
    const t = r[tone], dim = r[Math.max(0, tone - 1)];
    const across = s === "W" || s === "E" ? x : y, along = s === "W" || s === "E" ? y : x;
    const course = Math.floor(across / 2), stagger = kind === "tile" ? 0 : (course % 2) * (W >> 1);
    const p = mod(along + stagger, W), piece = hash(Math.floor((along + stagger) / W), course, 0x61);
    if (kind === "thatch") return hash(along, course, 0x62) % 3 === 0 ? dim : across % 2 ? t : mix(t, r[Math.min(3, tone + 1)], 0.4);
    if (kind === "lead") return p === 0 ? (lit ? sheen : r[2]) : across % 4 === 0 ? dim : t;
    if (across % 2 === 0) return dim;
    if (kind === "tile") return vary(p === 0 ? (lit ? sheen : r[2]) : p === 2 ? dim : t, piece);
    return p === 0 ? dim : vary(t, piece);
  };
};

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** A rounded body's colour: lit to the left of its axis `cx`, dark to the
 * right. */
export const rounded = (r: Ramp, cx: number, radius: number, courses = true, decor: Decor = none): Surface => (x, y, z, face) => {
  const d = decor(x, y, z, face);
  if (d >= 0) return d;
  if (face === "top") return r[3];
  const t = (x + 0.5 - cx) / Math.max(1, radius);
  let tone = t < -0.45 ? 3 : t < 0.3 ? 2 : t < 0.75 ? 1 : 0;
  if (courses && z % 3 === 2) tone = Math.max(0, tone - 1);
  return r[tone];
};

/** Rows of keys into `pal` ("." clear), the bottom row at height `z0`,
 * the left column at `x0`: an emblem, a door or a window on a south face. */
export function glyph(rows: readonly string[], pal: Record<string, number>, x0: number, z0: number): Decor {
  const top = z0 + rows.length - 1;
  return (x, _y, z, face) => {
    if (face !== "south") return -1;
    const row = rows[top - z], ch = row?.[x - x0];
    return ch && ch !== "." && pal[ch] !== undefined ? pal[ch] : -1;
  };
}

/** The first decor with a colour. */
export const decors = (...ds: Decor[]): Decor => (x, y, z, f) => {
  for (const d of ds) {
    const c = d(x, y, z, f);
    if (c >= 0) return c;
  }
  return -1;
};

/** Keeps decor `d` to the plane y = `y` (the face it was drawn for). */
export const onRow = (y: number, d: Decor): Decor => (x, yy, z, f) => (yy === y ? d(x, yy, z, f) : -1);

const DOOR = { d: 0x2a1c12, p: 0x5c3e24, q: 0x76522e, i: 0x1c1c20 };
/** A plank door `w` wide (3 or 5) and `h` high, centred on `cx`, its foot at `z0`. */
export function door(cx: number, z0: number, w = 3, h = 5): Decor {
  const x0 = Math.round(cx - w / 2);
  return (x, _y, z, face) => {
    if (face !== "south" || x < x0 || x >= x0 + w || z < z0 || z >= z0 + h) return -1;
    if (z === z0 + h - 1 && (x === x0 || x === x0 + w - 1)) return -1;
    if (x === x0 || x === x0 + w - 1 || z === z0 + h - 1) return DOOR.d;
    return x === Math.floor(cx) && z === z0 + 2 ? DOOR.i : (x - x0) % 2 ? DOOR.p : DOOR.q;
  };
}

/** A window 2 wide and 2 high (a lit sill below), its lower left at (x0, z0). */
export function window(x0: number, z0: number, glass = 0x1e1a1e, sill = 0xd8cfb8): Decor {
  return (x, _y, z, face) => {
    if (face !== "south" || x < x0 || x > x0 + 1) return -1;
    if (z === z0 - 1) return sill;
    return z >= z0 && z <= z0 + 1 ? (z === z0 + 1 && x === x0 ? shade(glass, 1.6) : glass) : -1;
  };
}

/** A narrow arrow loop 1 wide, 3 high. */
export const slit = (x0: number, z0: number): Decor => (x, _y, z, face) => (face === "south" && x === x0 && z >= z0 && z < z0 + 3 ? 0x141012 : -1);

// ---------- Volumes ----------

/** A box of walls from (x0, y0) to (x1, y1), `z0` to `z1` high. */
export function walls(m: Model, x0: number, y0: number, x1: number, y1: number, z1: number, s: number, z0 = 0) {
  m.box(x0, y0, z0, x1, y1, z1, s);
}

/** `r` greyed toward lead, for a flat roof's deck. */
export const deckRamp = (r: Ramp): Ramp => [mix(r[0], 0x5a5852, 0.4), mix(r[1], 0x6c6a64, 0.4), mix(r[2], 0x7e7a72, 0.4), mix(r[3], 0x928e86, 0.4)];

/** A flat roof over the box (x0, y0)–(x1, y1) on walls `zw` high (the
 * Flat top buildings setting): a deck of `deck` sheets in staggered
 * courses one block over the walls, its rows inside the north and west
 * parapet in the parapet's shadow, and round its edge a parapet of
 * `parapet` one block higher. Returns the parapet's top. */
export function flatRoof(m: Model, x0: number, y0: number, x1: number, y1: number, zw: number, deck: Ramp, parapet: number): number {
  return flatRoofDeck(m, x0, y0, x1, y1, zw, deck, parapet).top;
}
/** `flatRoof`, also giving the deck's surface (to find where it shows). */
export function flatRoofDeck(m: Model, x0: number, y0: number, x1: number, y1: number, zw: number, deck: Ramp, parapet: number): { top: number; deck: number } {
  const s = m.surface((x, y, _z, face) => {
    if (face !== "top") return deck[1];
    if (x === x0 + 1 || y === y0 + 1) return deck[1];
    const row = Math.floor((y - y0) / 4), u = x - x0 + (row % 2) * 3;
    if ((y - y0) % 4 === 0 || u % 6 === 0) return mix(deck[3], deck[2], 0.45);
    return hash(row, Math.floor(u / 6), 0x5f) % 7 === 0 ? shade(deck[3], 0.95) : deck[3];
  });
  m.box(x0 + 1, y0 + 1, zw + 1, x1 - 1, y1 - 1, zw + 1, s);
  for (const [a, b, c, d] of [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]]) m.box(a, b, zw + 1, c, d, zw + 2, parapet);
  return { top: zw + 2, deck: s };
}

/** A gable roof, rising one block for every two in (`ROOF_PITCH`), over the box (x0, y0)–(x1, y1) from height `zw`
 * (the walls' top), its ridge along the longer side (or `along` "x"/"y"),
 * one block of overhang to the south; a north–south ridge's south gable
 * end is filled with `gable` (the wall's surface). `roof` takes the
 * slope's facing. Returns the ridge height. */
export function gableRoof(m: Model, x0: number, y0: number, x1: number, y1: number, zw: number, roof: (f: (x: number, y: number, z: number) => Slope) => number, gable: number, along?: "x" | "y"): number {
  const alongX = along ? along === "x" : x1 - x0 >= y1 - y0;
  if (alongX) {
    const mid = (y0 + y1) / 2;
    const s = roof((_x, y) => (y > mid ? "S" : y < mid ? "N" : "top"));
    let top = zw;
    for (let y = y0; y <= y1 + 1; y++) {
      const up = y > y1 ? -1 : Math.floor(Math.min(y - y0, y1 - y) * ROOF_PITCH);
      top = Math.max(top, zw + up);
      for (let x = x0; x <= x1; x++) m.box(x, y, Math.max(0, zw + Math.min(up, 0)), x, y, zw + up, s);
    }
    // The gable ends east and west are never seen; fill under the roof.
    return top;
  }
  const mid = (x0 + x1) / 2;
  const s = roof((x) => (x < mid ? "W" : x > mid ? "E" : "top"));
  let top = zw;
  for (let x = x0; x <= x1; x++) {
    const up = Math.floor(Math.min(x - x0, x1 - x) * ROOF_PITCH);
    top = Math.max(top, zw + up);
    for (let y = y0; y <= y1; y++) {
      if (y === y1 && up > 0) m.box(x, y, zw, x, y, zw + up - 1, gable);
      m.set(x, y, zw + up, s);
      if (y < y1) m.box(x, y, zw, x, y, zw + up - 1, s);
    }
    // The roof runs a block past the gable.
    m.set(x, y1 + 1, zw + up, s);
  }
  return top;
}

/** The pitch of hall and house roofs: a block up for every two in. */
export const ROOF_PITCH = 0.5;

/** A hipped (pyramid) roof over the box from `zw`, a tower's cap at 45
 * degrees, overhanging a block all round; returns its peak height. */
export function hipRoof(m: Model, x0: number, y0: number, x1: number, y1: number, zw: number, roof: (f: (x: number, y: number, z: number) => Slope) => number): number {
  const X0 = x0 - 1, Y0 = y0 - 1, X1 = x1 + 1, Y1 = y1 + 1;
  const facing = (x: number, y: number) => {
    const d = [y - Y0, Y1 - y, x - X0, X1 - x];
    const k = d.indexOf(Math.min(...d));
    return (["N", "S", "W", "E"] as const)[k];
  };
  const s = roof((x, y) => facing(x, y));
  let top = zw;
  for (let y = Y0; y <= Y1; y++)
    for (let x = X0; x <= X1; x++) {
      const up = Math.min(y - Y0, Y1 - y, x - X0, X1 - x) - 1;
      top = Math.max(top, zw + up);
      m.box(x, y, Math.max(0, zw + Math.min(up, 0)), x, y, zw + up, s);
    }
  return top;
}

/** A lean-to roof falling to the south from `zHigh` at y0 to the walls'
 * top at y1 (one block of overhang). */
export function shedRoof(m: Model, x0: number, y0: number, x1: number, y1: number, zw: number, zHigh: number, s: number) {
  for (let y = y0; y <= y1 + 1; y++) {
    const t = (y - y0) / Math.max(1, y1 + 1 - y0), z = Math.round(zHigh + (zw - 1 - zHigh) * t);
    for (let x = x0; x <= x1; x++) m.box(x, y, y > y1 ? z : zw, x, y, z, s);
  }
}

/** A round body about (cx, cy) of radius `r`, `z0` to `z1` high. */
export function cylinder(m: Model, cx: number, cy: number, r: number, z0: number, z1: number, s: number) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) m.box(x, y, z0, x, y, z1, s);
}

/** A cone over (cx, cy) radius `r` from `z0`, rising `pitch` per block in;
 * returns its tip's height. */
export function cone(m: Model, cx: number, cy: number, r: number, z0: number, s: number, pitch = 2): number {
  let tip = z0;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r) continue;
      const z = z0 + Math.floor((r - d) * pitch);
      tip = Math.max(tip, z);
      m.box(x, y, z0, x, y, z, s);
    }
  return tip;
}

/** A dome over (cx, cy) radius `r` from `z0`, `rise` times as high as it is
 * wide (a half sphere at 1). */
export function dome(m: Model, cx: number, cy: number, r: number, z0: number, s: number, rise = 1): number {
  let tip = z0;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
      if (d2 > r * r) continue;
      const z = z0 + Math.floor(Math.sqrt(r * r - d2) * rise);
      tip = Math.max(tip, z);
      m.box(x, y, z0, x, y, z, s);
    }
  return tip;
}

/** Battlements round the top of a box at height `z`: a walk inside, a
 * parapet a block high, merlons a block more every other pair. */
export function battlements(m: Model, x0: number, y0: number, x1: number, y1: number, z: number, s: number) {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const rim = x === x0 || x === x1 || y === y0 || y === y1;
      if (!rim) continue;
      const along = y === y1 || y === y0 ? x - x0 : y - y0;
      m.set(x, y, z + 1, s);
      if (Math.floor(along / 2) % 2 === 0) m.set(x, y, z + 2, s);
    }
}

/** Battlements round a round top (radius `r` about (cx, cy)) at height `z`. */
export function roundBattlements(m: Model, cx: number, cy: number, r: number, z: number, s: number) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > r || d < r - 1.2) continue;
      m.set(x, y, z + 1, s);
      const a = Math.atan2(y + 0.5 - cy, x + 0.5 - cx);
      if (Math.floor(((a + Math.PI) / (2 * Math.PI)) * 12) % 2 === 0) m.set(x, y, z + 2, s);
    }
}

// ---------- Yards ----------

/** Ground over the box at z = 0 (a flat surface). */
export function ground(m: Model, x0: number, y0: number, x1: number, y1: number, s: number) {
  m.box(x0, y0, 0, x1, y1, 0, s);
}

/** A wooden fence along the box's west, north and east sides (down to
 * row `y1`), posts at the two back corners: rails `FENCE_RAIL` high,
 * posts `FENCE_POST`. */
export function yardFence(m: Model, x0: number, y0: number, x1: number, y1: number, rail: number, post: number) {
  for (let x = x0; x <= x1; x++) m.box(x, y0, 2, x, y0, 3, rail);
  for (let y = y0; y <= y1; y++) {
    m.box(x0, y, 2, x0, y, 3, rail);
    m.box(x1, y, 2, x1, y, 3, rail);
  }
  for (const x of [x0, x1]) {
    m.box(x, y0, 0, x, y0, 5, post);
    m.box(x, y1, 0, x, y1, 3, post);
  }
}
export const FENCE_RAIL = 4, FENCE_POST = 6;

/** A barrel standing at (x, y), 3 across, 4 high. */
export function barrel(m: Model, x: number, y: number, wood: number, hoop: number) {
  cylinder(m, x + 1.5, y + 1.5, 1.6, 1, 3, wood);
  m.box(x, y + 1, 0, x + 2, y + 1, 0, wood);
  for (const z of [1, 3]) for (let k = 0; k < 3; k++) if (m.at(x + k, y + 2, z)) m.set(x + k, y + 2, z, hoop);
}
/** A crate at (x, y), `s` across and high. */
export function crate(m: Model, x: number, y: number, wood: number, s = 3) {
  m.box(x, y, 0, x + s - 1, y + s - 1, s - 1, wood);
}
/** A haystack at (x, y), 5 across. */
export function haystack(m: Model, x: number, y: number, hay: number) {
  dome(m, x + 2.5, y + 2.5, 2.6, 0, hay);
}
/** A straw archery target on legs, its round face to the south, at (x, y). */
export function target(m: Model, x: number, y: number, face: number, legs: number) {
  m.box(x, y, 0, x, y, 1, legs);
  m.box(x + 4, y, 0, x + 4, y, 1, legs);
  for (let z = 0; z < 5; z++) for (let k = 0; k < 5; k++) if ((k - 2) ** 2 + (z - 2) ** 2 <= 5) m.set(x + k, y, z + 1, face);
}
/** A rack of upright weapons (`n` of them) along x from (x, y). */
export function rack(m: Model, x: number, y: number, n: number, wood: number, blade: number) {
  m.box(x, y, 0, x + n * 2, y, 0, wood);
  m.box(x, y, 3, x + n * 2, y, 3, wood);
  for (let k = 0; k < n; k++) m.box(x + 1 + k * 2, y, 1, x + 1 + k * 2, y, 5, blade);
}
/** A cart or bench: a plank top on legs. */
export function table(m: Model, x: number, y: number, w: number, d: number, top: number, legs: number, z = 2) {
  for (const [lx, ly] of [[x, y], [x + w - 1, y], [x, y + d - 1], [x + w - 1, y + d - 1]]) m.box(lx, ly, 0, lx, ly, z - 1, legs);
  m.box(x, y, z, x + w - 1, y + d - 1, z, top);
}
/** A ridge tent over the box, its ridge north–south so its door end faces
 * the viewer, its sides at 45 degrees; `cloth` takes the slope's facing,
 * `end` colours the south triangle. */
export function tent(m: Model, x0: number, y0: number, x1: number, y1: number, cloth: (f: (x: number, y: number, z: number) => Slope) => number, end: number) {
  const mid = (x0 + x1) / 2, s = cloth((x) => (x < mid ? "W" : x > mid ? "E" : "top"));
  for (let x = x0; x <= x1; x++) {
    const z = Math.floor(Math.min(x - x0, x1 - x));
    for (let y = y0; y <= y1; y++) m.box(x, y, 0, x, y, z, y === y1 ? end : s);
    m.set(x, y1, z, s);
  }
}
/** A flagpole at (x, y) with a pennant `h` high to the east. */
export function flag(m: Model, x: number, y: number, h: number, pole: number, cloth: number) {
  m.box(x, y, 0, x, y, h, pole);
  m.box(x + 1, y, h - 3, x + 3, y, h - 1, cloth);
  m.set(x + 4, y, h - 2, cloth);
}

/** The shared look of a recipe's accents per Knowledge path look. */
export const ACCENTS: Record<string, number> = {
  "": 0xb3372f,
  crusaders: 0xe8e2d0, berserkers: 0x9a2a22, halberdiers: 0x3f6aa8,
  rangers: 0x46703a, skirmishers: 0x8a6a3a,
  fireArrows: 0xe0722a, sharpshooters: 0x4f8a3a,
  gunnery: 0x7a6a5a, siegeShot: 0x5a4a3a, minelaying: 0x6a6a30,
  spotters: 0x3f6aa8, signalFires: 0xe0722a,
  pyromancy: 0xd0482a, rime: 0x7cc0e8, storm: 0xe8d040,
  pyroclasm: 0xd0482a, cinders: 0x7cc0e8, conduction: 0xe8d040,
  cloudborne: 0xe8f0ff, oilSoaked: 0x2a2430, fortified: 0x7a756b,
};
export const accent = (look: string) => ACCENTS[look] ?? hashAccent(look);
const hashAccent = (look: string) => [0xb3372f, 0x3f6aa8, 0x46703a, 0x8a5aa8, 0xc8902a][[...look].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 5];
