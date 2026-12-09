/** Angle view's block models and their one renderer
 * (`docs/design/angle-view-perspective.md`): a building is built from unit
 * blocks (art pixels, 8 a cell) in a `Model`, each block naming a `Surface`
 * that colours its faces, and `render` draws it seen from due south, down at
 * 45 degrees: screen x = x, screen y = y − z, nearer faces over farther ones
 * (by y + z), only tops and south faces ever showing. The art comes out
 * outline-free at its edge (the sprite loader rings it); inside, a farther
 * part takes a dark line where a nearer part stands in front of it. Pure. */

/** Which face of a block is being coloured. */
export type Face = "top" | "south";
/** A face's colour (0xRRGGBB) at block (x, y, z), or -1 for none. */
export type Surface = (x: number, y: number, z: number, face: Face) => number;

/** A four-tone ramp, dark to light. */
export type Ramp = readonly [number, number, number, number];

/** A block model `w` × `h` art pixels on the ground, up to `zMax` high. */
export class Model {
  readonly vox: Uint8Array;
  readonly surfaces: Surface[] = [];
  /** Surfaces whose blocks show no south face (ground, rugs, water). */
  readonly flat = new Set<number>();
  constructor(readonly w: number, readonly h: number, readonly zMax: number) {
    this.vox = new Uint8Array(w * h * zMax);
  }
  /** Registers `fn`, returning its id for `set` (at most 255). */
  surface(fn: Surface, flat = false): number {
    this.surfaces.push(fn);
    const id = this.surfaces.length;
    if (flat) this.flat.add(id);
    return id;
  }
  inside(x: number, y: number, z: number) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.zMax;
  }
  at(x: number, y: number, z: number) {
    return this.inside(x, y, z) ? this.vox[(z * this.h + y) * this.w + x] : 0;
  }
  set(x: number, y: number, z: number, s: number) {
    if (this.inside(x, y, z)) this.vox[(z * this.h + y) * this.w + x] = s;
  }
  /** Fills the box from (x0, y0, z0) to (x1, y1, z1), inclusive. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: number) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, s);
  }
  /** Clears the box (0 = empty). */
  clear(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.box(x0, y0, z0, x1, y1, z1, 0);
  }
}

/** A rendered model: `w` × `h` RGBA pixels, the lot's rows at the bottom,
 * `depth` rows of height above them; `from` names the surface that drew
 * each pixel (0 for none). */
export type Render = { pixels: Uint32Array; w: number; h: number; depth: number; from?: Uint8Array; /** Where its crest is centred, in its pixels (`structure-art.ts`'s `paintCrest`). */ crest?: { x: number; y: number; room?: number } };

const rgba = (c: number) => ((255 << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;
export const shade = (c: number, f: number) => {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 0xff) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
export const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 0xff) * (1 - t) + ((b >> s) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** How deep (rows above the lot) `m` renders: its tallest top's height
 * over its own row. */
export function modelDepth(m: Model): number {
  let depth = 0;
  for (let z = 0; z < m.zMax; z++) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.vox[(z * m.h + y) * m.w + x]) depth = Math.max(depth, z + 1 - y);
  return depth;
}

/** Draws `m` (see the module comment), at least `minDepth` rows of height. */
export function render(m: Model, minDepth = 0): Render {
  const depth = Math.max(minDepth, modelDepth(m)), W = m.w, H = m.h + depth;
  const pixels = new Uint32Array(W * H);
  // Each pixel's nearness (y + z of the face drawn there, -1 for none),
  // and which surface drew it.
  const near = new Int32Array(W * H).fill(-1), from = new Uint8Array(W * H);
  const put = (x: number, row: number, key: number, s: number, c: number) => {
    if (c < 0 || row < 0 || row >= H) return;
    const i = row * W + x;
    if (key < near[i]) return;
    near[i] = key;
    from[i] = s;
    pixels[i] = rgba(c);
  };
  // Painter's order: farther (smaller y + z) first.
  for (let k = 0; k <= m.h + m.zMax; k++)
    for (let z = Math.max(0, k - m.h + 1); z <= Math.min(m.zMax - 1, k); z++) {
      const y = k - z;
      for (let x = 0; x < W; x++) {
        const s = m.vox[(z * m.h + y) * W + x];
        if (!s) continue;
        const fn = m.surfaces[s - 1];
        if (!m.at(x, y, z + 1)) put(x, y - z - 1 + depth, 2 * k + 1, s, fn(x, y, z, "top"));
        if (!m.flat.has(s) && !m.at(x, y + 1, z)) put(x, y - z + depth, 2 * k + 1, s, fn(x, y, z, "south"));
      }
    }
  // Inner edges: a farther pixel right beside a much nearer one takes a dark
  // line, as if the nearer part had its own outline.
  const edge = new Uint8Array(W * H);
  for (let row = 0; row < H; row++)
    for (let x = 0; x < W; x++) {
      const i = row * W + x;
      if (near[i] < 0) continue;
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) {
        const nx = x + dx, ny = row + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const j = ny * W + nx;
        if (near[j] >= 0 && near[i] - near[j] >= EDGE && from[i] !== from[j]) edge[j] = 1;
      }
    }
  for (let i = 0; i < W * H; i++) if (edge[i]) pixels[i] = darken(pixels[i]);
  return { pixels, w: W, h: H, depth, from };
}

/** How much nearer (twice y + z) a part must stand to edge what is behind it. */
const EDGE = 4;

/** An RGBA pixel's colour at 45 per cent, its alpha kept. */
function darken(p: number) {
  const r = (p & 0xff) * 0.45, g = ((p >> 8) & 0xff) * 0.45, b = ((p >> 16) & 0xff) * 0.45;
  return ((p & 0xff000000) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
}
