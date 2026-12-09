// Angle view: the walls' hung faces (`facePixels` in city-layer.ts), each
// sprite's lift, and the block models every building is drawn from
// (`angle-blocks.ts`, `angle-recipes.ts`; docs/design/angle-view-perspective.md).
import test from "node:test";
import assert from "node:assert/strict";
import { angled, facePixels, liftOf, setAngleView, wallFaces } from "../src/defend/city-layer.ts";
import { ART } from "../src/defend/art-scale.ts";
import { BASTION_DEPTH, BASTION_Z, GATE_DEPTH, WALL_DEPTH, WALL_Z, angledBastion, angledGate, angledWallCell, type WallCode } from "../src/defend/angle-walls.ts";
import type { Building } from "../src/defend/citygen.ts";
import { Model, modelDepth, render } from "../src/defend/angle-blocks.ts";
import { angledDepth, angledHouse, angledHouseDepth, angledStructure, hasRecipe } from "../src/defend/angle-recipes.ts";

/** RGBA art `w` × `h` with the given opaque pixels. */
function art(w: number, h: number, solid: (x: number, y: number) => boolean) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) a.set([150, 90, 60, 255], (y * w + x) * 4);
  return a;
}
const opaque = (out: Uint32Array, w: number, x: number, y: number) => out[y * w + x] >>> 24 === 255;

test("a face hangs below each column's lowest pixel", () => {
  // A cross: the arms end higher than the middle.
  const w = 12, h = 24, src = art(w, h, (x, y) => (x >= 4 && x < 8 && y >= 2 && y < 10) || (y >= 4 && y < 6 && x >= 1 && x < 11));
  for (const style of ["house", "keep", "tower", "hall", "wall"] as const) {
    const out = facePixels(src, w, h, 5, style, 7)!;
    // The middle hangs from row 9: row 10 is the roof's outline, 11..14 the face.
    assert.ok(!opaque(out, w, 5, 10) && opaque(out, w, 5, 11) && opaque(out, w, 5, 14) && !opaque(out, w, 5, 15), style);
    // An arm hangs from row 5.
    assert.ok(!opaque(out, w, 2, 6) && opaque(out, w, 2, 7) && opaque(out, w, 2, 10) && !opaque(out, w, 2, 11), style);
    // Nothing over the art itself, or where there is no art above.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (src[(y * w + x) * 4 + 3]) assert.ok(!opaque(out, w, x, y));
    for (let y = 0; y < h; y++) assert.ok(!opaque(out, w, 0, y) && !opaque(out, w, 11, y));
  }
});

test("only kept columns hang a face, and empty art has none", () => {
  const w = 10, h = 16, src = art(w, h, (_x, y) => y >= 2 && y < 6);
  const out = facePixels(src, w, h, 4, "wall", 1, (x) => x < 3)!;
  assert.ok(opaque(out, w, 1, 7) && !opaque(out, w, 5, 7));
  assert.equal(facePixels(art(w, h, () => false), w, h, 4, "hall", 1), null);
});

test("Angle view hangs the walls' faces too", () => {
  setAngleView(false);
  assert.equal(angled(), false);
  assert.equal(wallFaces(), false);
  setAngleView(true);
  assert.equal(wallFaces(), true);
  setAngleView(false);
});

test("Angle view lifts each standing sprite by its face, and nothing while off", () => {
  const b = (kind: string, extra: Partial<Building> = {}) => ({ id: 0, kind, cells: [], rect: { x: 0, y: 0, w: 2, h: 2 }, variant: 0, ...extra }) as Building;
  setAngleView(false);
  assert.equal(liftOf(b("archerTower")), 0);
  setAngleView(true);
  assert.equal(liftOf(b("archerTower")), angledDepth("archerTower", 2, 2) / ART);
  assert.equal(liftOf(b("house")), angledHouseDepth(2, 2) / ART);
  assert.equal(liftOf(b("wall")), WALL_DEPTH / ART);
  assert.equal(liftOf(b("gate")), GATE_DEPTH / ART);
  assert.equal(liftOf(b("wallBallista")), BASTION_DEPTH / ART);
  assert.equal(liftOf(b("wall", { fence: { x1: 0, y1: 0, x2: 1, y2: 0 } })), 0);
  assert.equal(liftOf(b("gate", { woodGate: true })), 0);
  setAngleView(false);
});

test("the slanted keep fills its art the same at every damage stage", async () => {
  const { ANGLED_KEEP_H, ANGLED_KEEP_W, angledKeepPixels } = await import("../src/defend/keep-angle-art.ts");
  const { angledKeep } = await import("../src/defend/angle-recipes.ts");
  assert.equal(ANGLED_KEEP_H, ANGLED_KEEP_W + angledKeep().depth);
  const whole = angledKeepPixels(0), solid = (px: Uint32Array) => px.map((v) => (v >>> 24 === 255 ? 1 : 0));
  assert.equal(whole.length, ANGLED_KEEP_W * ANGLED_KEEP_H);
  // Its foot reaches the bottom row, across the middle.
  assert.ok(whole.subarray((ANGLED_KEEP_H - 3) * ANGLED_KEEP_W).some((v) => v >>> 24 === 255));
  for (let s = 1; s <= 4; s++) {
    const hurt = angledKeepPixels(s);
    assert.deepEqual(solid(hurt), solid(whole), `stage ${s} only repaints`);
    assert.notDeepEqual(hurt, whole);
  }
});

test("houses' walls vary from lot to lot", async () => {
  const { houseLook } = await import("../src/defend/city-layer.ts");
  const looks = Array.from({ length: 200 }, (_, i) => houseLook(i * 7919));
  for (const material of ["plaster", "stone", "brick", "boards"]) assert.ok(looks.some((l) => l.material === material), material);
  assert.ok(new Set(looks.map((l) => `${l.material}:${l.wall}:${l.door}:${l.doorAt}:${l.windows}:${!!l.shutters}`)).size > 100);
  // Two faces of the same art differ when their seeds give different walls.
  const src = art(20, 16, (x, y) => x >= 1 && x < 19 && y >= 1 && y < 9);
  const a = facePixels(src, 20, 16, 5, "house", 1)!, faces = Array.from({ length: 12 }, (_, i) => facePixels(src, 20, 16, 5, "house", 1000 + i)!);
  assert.ok(faces.some((f) => f.some((v, i) => v !== a[i])));
});

test("a wooden gate seen at a slant hangs faces below its posts and leaves", async () => {
  const { woodGatePixels, WOOD_GATE } = await import("../src/defend/wood-gate-art.ts");
  const { FENCE_POST_RISE } = await import("../src/defend/angle-view.ts");
  const W = WOOD_GATE.long * ART, H = WOOD_GATE.deep * ART, R = FENCE_POST_RISE;
  const flat = woodGatePixels("n", 0), slant = woodGatePixels("n", 0, 0, 0, R);
  assert.equal(slant.length, W * (H + R));
  // Its tops stay where they were; below them, faces where it had none.
  const top = (a: Uint32Array) => a.findIndex((v) => v >>> 24 >= 128);
  assert.equal(top(slant), top(flat));
  const solid = (a: Uint32Array, y0: number, y1: number) => { let n = 0; for (let i = y0 * W; i < y1 * W; i++) if (a[i] >>> 24 >= 128) n++; return n; };
  assert.ok(solid(slant, 0, H + R) > solid(flat, 0, H));
});

test("blocks project obliquely: a south face at full height, a top at full depth", () => {
  // A 4 × 3 block, 5 high, standing at the foot of a 6 × 6 lot.
  const m = new Model(6, 6, 8), s = m.surface((_x, _y, _z, face) => (face === "top" ? 0xffffff : 0x808080));
  m.box(1, 2, 0, 4, 4, 4, s);
  const r = render(m);
  // Its top (y 2..4 at z 4) shows at rows y − z − 1 + depth.
  assert.equal(r.depth, modelDepth(m));
  assert.equal(r.depth, 5 - 2);
  const at = (x: number, row: number) => r.pixels[row * r.w + x];
  const white = 0xffffffff, grey = 0xff808080;
  for (let y = 2; y <= 4; y++) assert.equal(at(2, y - 5 + r.depth), white, `top row ${y}`);
  // Its south face: five rows, from the top's foot down to the ground's row.
  for (let z = 0; z <= 4; z++) assert.equal(at(2, 4 - z + r.depth), grey, `face z ${z}`);
  assert.equal(r.pixels[(4 + r.depth + 1) * r.w + 2], 0, "nothing below its foot");
  // Nothing east or west of its plan.
  for (let row = 0; row < r.h; row++) assert.ok(at(0, row) === 0 && at(5, row) === 0);
});

test("a nearer block covers a farther one, and edges it", () => {
  const m = new Model(5, 8, 10), far = m.surface(() => 0x4060a0), near = m.surface(() => 0xa06040);
  m.box(0, 0, 0, 4, 2, 8, far);
  m.box(1, 4, 0, 3, 6, 2, near);
  const r = render(m), at = (x: number, row: number) => r.pixels[row * r.w + x] & 0xffffff;
  const rgb = (c: number) => ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff);
  // Where both could show, the nearer wins.
  assert.equal(rgb(at(2, 6 - 2 + r.depth)), 0xa06040);
  // The farther part is darkened along the nearer one's edge.
  assert.notEqual(rgb(at(0, 6 - 3 + r.depth)), 0x4060a0);
});

test("every placed structure and house is built from blocks within its lot", async () => {
  const { KINDS } = await import("../src/defend/tower-art.ts");
  const { footprint } = await import("../src/defend/catalog.ts");
  for (const kind of KINDS) {
    // The Mine's buildings are block models each of their own (`mine-yard.test.ts`).
    if (kind === "mine") continue;
    assert.ok(hasRecipe(kind), kind);
    const f = footprint(kind, false), w = f.w * ART, h = f.h * ART;
    const r = angledStructure(kind, f.w, f.h, "", 0, 3);
    assert.equal(r.w, w, kind);
    assert.equal(r.h, h + r.depth, kind);
    assert.equal(r.depth, angledDepth(kind, f.w, f.h), kind);
    assert.ok(r.depth > 0, `${kind} stands up`);
    // It stands on its lot: something in the lot's last rows.
    assert.ok(r.pixels.subarray((r.h - 4) * w).some((v) => v >>> 24 === 255), `${kind} reaches its foot`);
    // Damage only repaints.
    const solid = (px: Uint32Array) => px.map((v) => (v >>> 24 === 255 ? 1 : 0));
    assert.deepEqual(solid(angledStructure(kind, f.w, f.h, "", 2, 3).pixels), solid(r.pixels), `${kind} keeps its silhouette`);
  }
  for (const [cw, ch] of [[2, 2], [3, 2], [2, 3], [4, 2]]) {
    const r = angledHouse(cw, ch, 1, 7);
    assert.equal(r.w, cw * ART);
    assert.equal(r.depth, angledHouseDepth(cw, ch));
  }
});

test("a wall stone stands WALL_Z high, battlemented only toward open ground", () => {
  // A straight wall two cells thick running east–west, the city to the
  // south, open ground to the north.
  const code = (row: number) => (_dx: number, dy: number): WallCode => (dy + row < 0 ? 0 : dy + row < 2 ? 1 : 3);
  const back = angledWallCell("moss", 10, 10, code(0)), front = angledWallCell("moss", 10, 11, code(1));
  for (const r of [back, front]) {
    assert.equal(r.w, ART);
    assert.equal(r.h, ART + WALL_DEPTH);
  }
  const solid = (r: typeof back, row: number) => Array.from({ length: r.w }, (_, x) => r.pixels[row * r.w + x] >>> 24 === 255);
  // The front stone's south face reaches its foot; nothing below the lot.
  assert.ok(solid(front, front.h - 1).every(Boolean));
  // Its own top shows WALL_Z rows above its foot, its face below it.
  assert.ok(solid(front, front.h - 1 - WALL_Z).some(Boolean));
  // The back stone's merlons rise above the walk (toward the open north),
  // alternating; the front stone (toward the city) has none.
  const merlonRow = back.h - ART - WALL_DEPTH;
  const m = solid(back, merlonRow);
  assert.ok(m.some(Boolean) && !m.every(Boolean), "merlons alternate");
  assert.ok(!solid(front, front.h - ART - WALL_DEPTH).some(Boolean), "no merlons toward the city");
  // Damage only repaints.
  const hurt = angledWallCell("moss", 10, 11, code(1), 2, 5);
  assert.deepEqual(hurt.pixels.map((v) => (v >>> 24 === 255 ? 1 : 0)), front.pixels.map((v) => (v >>> 24 === 255 ? 1 : 0)));
});

test("stone gates and bastions are block models, their doors swinging on the south", () => {
  for (const side of ["n", "s", "e", "w"] as const) {
    const g = angledGate(side, 0, 5, "moss");
    const across = side === "e" || side === "w";
    assert.equal(g.w, (across ? 2 : 4) * ART);
    assert.equal(g.h, (across ? 4 : 2) * ART + GATE_DEPTH);
  }
  // A gate whose outside is south shows its doors through the arch, and
  // they open.
  assert.notDeepEqual(angledGate("s", 0, 5, "moss").pixels, angledGate("s", 4, 5, "moss").pixels);
  const bastion = angledBastion("desert");
  assert.equal(bastion.w, 2 * ART);
  assert.equal(bastion.depth, BASTION_DEPTH);
  assert.ok(BASTION_Z > WALL_Z);
});
