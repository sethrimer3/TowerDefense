import { test } from "node:test";
import assert from "node:assert/strict";
import { ENEMIES } from "../src/defend/catalog.ts";
import type { Enemy } from "../src/defend/sim.ts";
import { BLOB, blobCrawl, blobMask, blobRadius, crawlPeriod, makeMask } from "../src/defend/blob-darklings.ts";
import { gaitPosition } from "../src/defend/blight-gait.ts";
import { ART } from "../src/defend/art-scale.ts";

const area = (r: number) => { const m = makeMask(r, 0, 0, 0); let a = 0; for (let i = 0; i < m.rows.length; i += 3) a += m.rows[i + 2] - m.rows[i + 1]; return a; };

test("a blob shrinks with its health, its area in proportion", () => {
  const full = { kind: "significantDarkling" as const, hp: 162, maxHp: 162 };
  assert.equal(blobRadius(full), 3);
  assert.ok(Math.abs(blobRadius({ ...full, hp: 81 }) - 3 * Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(blobRadius({ ...full, hp: 1 }) - 3 * Math.sqrt(BLOB.minArea)) < 1e-9, "never vanishes");
  assert.ok(area(3) > area(2) && area(2) > area(1));
});

test("masks: one run a row, cached, stretched along their heading", () => {
  assert.equal(blobMask(6, 0, 4, 0), blobMask(6, 0, 4, 0));
  const east = makeMask(3, 0, BLOB.maxLevel, 0), south = makeMask(3, 2, BLOB.maxLevel, 0);
  const span = (m: ReturnType<typeof makeMask>) => {
    let x0 = 99, x1 = -99, y0 = 99, y1 = -99;
    for (let i = 0; i < m.rows.length; i += 3) { y0 = Math.min(y0, m.rows[i]); y1 = Math.max(y1, m.rows[i] + 1); x0 = Math.min(x0, m.rows[i + 1]); x1 = Math.max(x1, m.rows[i + 2]); }
    return { w: x1 - x0, h: y1 - y0 };
  };
  assert.ok(span(east).w > span(east).h, "stretched east is wide");
  assert.ok(span(south).h > span(south).w, "stretched south is tall");
  const ys = new Set<number>(); for (let i = 0; i < east.rows.length; i += 3) ys.add(east.rows[i]);
  assert.equal(ys.size, east.rows.length / 3);
  assert.ok(east.sheen.length > 0);
});

test("a blob crawls: reaches out, snaps up, settles, on the art-pixel lattice", () => {
  {
    const e = { id: 9, kind: "lesserBlightBlob", x: 5, y: 5, hp: 10, maxHp: 10, blob: { t: 0 } } as Enemy;
    const period = crawlPeriod(e), speed = ENEMIES.lesserBlightBlob.speed;
    const levels = new Set<number>();
    for (let k = 0; k <= 120; k++) {
      e.x = 5 + speed * k / 60;
      const c = blobCrawl(e, k / 60);
      levels.add(c.level);
      assert.ok(Math.abs(c.x * ART - Math.round(c.x * ART)) < 1e-9);
      assert.ok(c.x <= e.x + 1e-9 && c.x > e.x - speed * period * 3, "follows its body");
    }
    assert.ok([...levels].some(l => l > 1) && [...levels].some(l => l < 0), `stretches and squashes: ${[...levels]}`);
    // Health bars and the rest follow the drawn blob.
    const at = gaitPosition(e, 2);
    assert.deepEqual({ x: at.x, y: at.y }, (({ x, y }) => ({ x, y }))(blobCrawl(e, 2)));
    // Worms keep their squares.
    const worm = { id: 1, kind: "blightWorm", x: 3, y: 3 } as Enemy;
    assert.equal(gaitPosition(worm, 2), worm);
  }
});

// ── In the battle (`blobs.ts`) ─────────────────────────────────────────
import { UPGRADES } from "../src/defend/catalog.ts";
import { DefendSim, type Levels } from "../src/defend/sim.ts";
import { generateCity } from "../src/defend/citygen.ts";
import { defaultLayout, fitLayout } from "../src/defend/layout.ts";
import { waveDifficulty } from "../src/defend/waves.ts";
import { BLOB_KINDS, BLOB_MASS, BLOB_SIM, CORES, blobDamage, kindForMass, mergeBlobs, tetherBlobs } from "../src/defend/blobs.ts";
import { enemyDamage } from "../src/defend/enemy-abilities.ts";

function battle() {
  const sim = new DefendSim(generateCity(fitLayout(defaultLayout()), 3), Object.fromEntries(UPGRADES.map(u => [u.id, 0])) as Levels, 4);
  sim.breakT = 1e9; sim.soldiers = []; sim.civilians = [];
  sim.beginManualWave(5, waveDifficulty(5), 1);
  return sim;
}
const mass = (sim: DefendSim) => sim.enemies.reduce((s, e) => s + e.hp, 0);

test("blob masses are their kinds' health and kinds follow the mass", () => {
  assert.deepEqual(BLOB_MASS, { lesserBlightBlob: 10, blightBlob: 38, greaterBlightBlob: 168, vastBlightBlob: 498, lesserBlightCore: 250, blightCore: 500, greaterBlightCore: 1000 });
  for (const kind of BLOB_KINDS) assert.equal(kindForMass(BLOB_MASS[kind]), kind);
  assert.equal(kindForMass(19), "lesserBlightBlob"); assert.equal(kindForMass(20), "blightBlob"); assert.equal(kindForMass(1000), "vastBlightBlob");
  assert.equal(blobDamage(10), 2); assert.ok(Math.abs(blobDamage(38) - 3.9) < .02); assert.equal(blobDamage(1), 1);
});

test("Darklings never turn into blobs; a blob dies whole, in a splat", () => {
  const dark = battle(), off = dark.spawnAuxiliary("darkling", 20, 10)!;
  assert.equal(off.hp, 6); assert.equal(off.blob, undefined); assert.equal(dark.blobs, false);
  const sim = battle();
  const e = sim.spawnAuxiliary("lesserBlightBlob", 20, 10)!;
  assert.equal(e.hp, 10); assert.ok(e.blob);
  assert.equal(enemyDamage(sim, e), 2);
  const big = sim.spawnAuxiliary("blightBlob", 22, 10)!;
  sim.hurtEnemy(big, 20);
  assert.equal(big.kind, "lesserBlightBlob", "it shrinks a kind as it wears away");
  sim.hurtEnemy(big, 100);
  sim.hurtEnemy(e, 4);
  assert.equal(e.kind, "lesserBlightBlob");
  assert.ok(e.hp > 0);
  assert.equal(sim.blobs, true, "the first blob turns the blob rules on");
  sim.step(1 / 30);
  assert.equal(sim.enemies.length, 1, "no brood");
  assert.equal(sim.slain.lesserBlightBlob, 1);
  assert.ok(sim.effects.some(fx => fx.kind === "splat"));
});

test("touching settled blobs pool into the heavier one, once per pass, within the cap", () => {
  const sim = battle();
  const a = sim.spawnAuxiliary("lesserBlightBlob", 20, 10)!, b = sim.spawnAuxiliary("blightBlob", 20.3, 10)!, far = sim.spawnAuxiliary("lesserBlightBlob", 26, 14)!;
  assert.equal(mergeBlobs(sim).size, 0, "too fresh to merge");
  sim.time += BLOB_SIM.settle;
  // Surface tension: side by side they hold out; heading in, they join.
  assert.equal(mergeBlobs(sim).size, 0); assert.equal(mergeBlobs(sim).size, 0);
  a.blob!.ax = 1; a.blob!.ay = 0;
  const gone = mergeBlobs(sim);
  assert.deepEqual([...gone], [a]);
  assert.equal(b.hp, 48); assert.equal(b.maxHp, 48); assert.equal(b.kind, "blightBlob");
  assert.equal(far.hp, 10);
  // Full blobs don't pool past the cap.
  const big = battle(), c = big.spawnAuxiliary("vastBlightBlob", 20, 10)!, d = big.spawnAuxiliary("vastBlightBlob", 20.6, 10)!, e = big.spawnAuxiliary("lesserBlightBlob", 19.6, 10)!;
  big.time += BLOB_SIM.settle;
  for (let i = 0; i < 4; i++) mergeBlobs(big);
  big.time += BLOB_SIM.settle;
  for (let i = 0; i < 4; i++) mergeBlobs(big);
  assert.equal(c.hp, 2 * BLOB_MASS.vastBlightBlob, "two Significants pool");
  assert.equal(e.hp, BLOB_MASS.lesserBlightBlob, "but nothing more joins past the cap");
  assert.ok(d);
  for (const x of [c, d, e]) assert.ok(x.hp <= BLOB_SIM.maxMass);
});

test("surface tension: blobs brushing past stay apart, blobs running in at an angle join", () => {
  const pair = (ax: number, ay: number) => {
    const sim = battle();
    const a = sim.spawnAuxiliary("lesserBlightBlob", 20, 10)!, b = sim.spawnAuxiliary("lesserBlightBlob", 20.25, 10)!;
    a.blob!.ax = ax; a.blob!.ay = ay; b.blob!.ax = 0; b.blob!.ay = 1;
    sim.time += BLOB_SIM.settle;
    let n = 1; while (!mergeBlobs(sim).size && n < 20) n++;
    return n;
  };
  assert.equal(pair(Math.SQRT1_2, Math.SQRT1_2), 1, "45° into it: at once");
  const brush = pair(0, 1);
  assert.ok(brush >= 4, `brushing past: ${brush} passes, only by lingering`);
});

test("the sweep removes absorbed blobs without a kill, and draws them flowing in", () => {
  const sim = battle();
  const a = sim.spawnAuxiliary("lesserBlightBlob", 20, 10)!, b = sim.spawnAuxiliary("lesserBlightBlob", 20.25, 10)!;
  a.freeze = b.freeze = 5; // held touching
  const before = mass(sim);
  for (let i = 0; i < 150 && sim.enemies.length > 1; i++) sim.step(1 / 30);
  assert.equal(sim.enemies.length, 1);
  assert.ok(Math.abs(mass(sim) - before) < 1e-9, "mass kept");
  assert.equal(Object.values(sim.slain).reduce((s, n) => s + n, 0), 0, "absorbed, not slain");
  assert.equal(sim.blobFlows.length, 1);
  assert.ok(a);
});

test("a big blast breaks a blob into equal pieces; a scratch doesn't", () => {
  const sim = battle();
  const e = sim.spawnAuxiliary("vastBlightBlob", 20, 10)!;
  sim.hurtEnemy(e, 20, true, "ranged", undefined, false, "explosion");
  sim.step(1 / 30);
  assert.equal(sim.enemies.length, 1, "a 4% blast only wears it away");
  sim.hurtEnemy(e, 300, true, "ranged", undefined, false, "explosion");
  const left = e.hp * 3;
  sim.step(1 / 30);
  assert.equal(sim.enemies.length, 3, "a blast of over a third breaks it in three");
  assert.ok(Math.abs(mass(sim) - left) < 1e-6);
  assert.ok(sim.enemies.every(x => x.blob && Math.abs(x.hp - left / 3) < 1e-6));
  const two = battle(), f = two.spawnAuxiliary("greaterBlightBlob", 20, 10)!;
  two.hurtEnemy(f, 40, true, "ranged", undefined, false, "explosion");
  two.step(1 / 30);
  assert.equal(two.enemies.length, 2);
  // Blades never break one.
  const cut = battle(), g = cut.spawnAuxiliary("greaterBlightBlob", 20, 10)!;
  cut.hurtEnemy(g, 100, true, "melee");
  cut.step(1 / 30);
  assert.equal(cut.enemies.length, 1);
});

// ── Liquid drawing (`blob-liquid.ts`) ──────────────────────────────────
import { liquidMass, liquidRadius, splatLiquid } from "../src/defend/blob-liquid.ts";
import { KERNEL_EDGE } from "../src/defend/blob-field.ts";
import { CELLS_H, CELLS_W } from "../src/defend/grid.ts";

test("liquid blobs: radius by the cube root of mass, three kernels each, droplets from splashes", () => {
  assert.ok(Math.abs((1 - KERNEL_EDGE ** 2) ** 2 - 0.5) < 1e-12, "a lone kernel crosses the threshold at its edge share");
  assert.ok(Math.abs(liquidRadius(1000) / liquidRadius(8) - 5) < 1e-9);
  assert.equal(liquidRadius(1), liquidRadius(BLOB_SIM.minMass), "never drawn under the least mass");
  assert.equal(liquidMass({ hp: 7 }), 7);
  const kernels: number[][] = [];
  const field = { add: (x: number, y: number, r: number, w = 1) => { kernels.push([x, y, r, w]); } } as never;
  const view = { a: 1, e: 0, d: 1, f: 0, px: 40 };
  const blob = { id: 4, kind: "blightBlob", x: 3, y: 3, hp: 38, maxHp: 38, blob: { t: 0 }, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 0, marked: false, flash: 0 } as Enemy;
  const worm = { ...blob, id: 5, kind: "blightWorm" } as Enemy;
  const sim = { blobFlows: [], livingEnemy: () => undefined, effects: [{ kind: "splat", x: 5, y: 5, t: .2, r: .3, blob: 100, seed: 9 }, { kind: "boom", x: 1, y: 1, t: 0, r: 1 }] } as never;
  splatLiquid(field, view, sim, [blob, worm], 1, false);
  const near = kernels.filter(k => Math.hypot(k[0] - 120, k[1] - 120) < 40);
  assert.equal(near.length, 3, "body and two lobes; worms stay squares");
  const drops = kernels.length - 3;
  assert.ok(drops >= 4 && drops <= 18, `${drops} droplets`);
});

test("every blow sprays a blob: back at a blade or shot, out from a blast; a burn's tick doesn't", () => {
  const sim = battle();
  const e = sim.spawnAuxiliary("greaterBlightBlob", 20, 10)!;
  sim.hurtEnemy(e, 0.5, false, "ranged", undefined, false, "fire");
  assert.equal(sim.effects.filter(fx => fx.blob).length, 0, "a burn's tick");
  sim.hurtEnemy(e, 2, true, "melee", { x: 22, y: 10 });
  const cut = sim.effects.filter(fx => fx.blob);
  assert.equal(cut.length, 1);
  assert.ok(Math.abs(cut[0].heading!) < 1e-9, "back towards the sword");
  sim.hurtEnemy(e, 5, true, "ranged", { x: 18, y: 10 }, false, "explosion");
  const blast = sim.effects.filter(fx => fx.blob)[1];
  assert.ok(Math.abs(blast.heading!) < 1e-9 && blast.spread! > cut[0].spread!, "out away from the blast, wider");
});

test("a blob held against a building spreads round it", () => {
  const owner = new Int32Array(CELLS_W * CELLS_H).fill(-1);
  for (const [cx, cy] of [[10, 10], [11, 10]]) owner[cy * CELLS_W + cx] = 0;
  const map = { owner, buildings: [{ id: 0 }] };
  const blob = { id: 8, kind: "lesserBlightBlob", x: 9.8, y: 10.5, hp: 40, maxHp: 40, blob: { t: 0 }, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 0, marked: false, flash: 0 } as Enemy;
  const sim = { blobFlows: [], livingEnemy: () => undefined, effects: [], map, intact: () => true } as never;
  const view = { a: 1, e: 0, d: 1, f: 0, px: 40 };
  const count = (time: number) => { let n = 0; splatLiquid({ add: () => { n++; }, ripple: () => {} } as never, view, sim, [blob], time, false); return n; };
  assert.equal(count(0), 3, "just touching");
  let n = 0;
  for (let t = 0.1; t <= 3; t += 0.1) n = count(t);
  assert.ok(n > 8, `${n} kernels once spread`);
});

test("a ring of big blobs pressing one target merges: their liquid touches though their bodies don't", () => {
  const sim = battle();
  const ring = Array.from({ length: 5 }, (_, i) => {
    const a = i / 5 * Math.PI * 2, e = sim.spawnAuxiliary("greaterBlightBlob", 20 + Math.cos(a) * 0.6, 10 + Math.sin(a) * 0.6)!;
    e.blob!.ax = -Math.cos(a); e.blob!.ay = -Math.sin(a);
    return e;
  });
  sim.time += BLOB_SIM.settle;
  assert.ok(mergeBlobs(sim).size >= 2, "neighbours pressing inward pool at once");
  assert.ok(ring.length);
});

test("a film round a fallen building is drawn back in, not dropped", () => {
  const owner = new Int32Array(CELLS_W * CELLS_H).fill(-1);
  for (const [cx, cy] of [[10, 10], [11, 10]]) owner[cy * CELLS_W + cx] = 0;
  const map = { owner, buildings: [{ id: 0 }] };
  const blob = { id: 9, kind: "lesserBlightBlob", x: 9.8, y: 10.5, hp: 40, maxHp: 40, blob: { t: 0 }, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 0, marked: false, flash: 0 } as Enemy;
  const sim = { blobFlows: [], livingEnemy: () => undefined, effects: [], map, intact: () => true } as never;
  const view = { a: 1, e: 0, d: 1, f: 0, px: 40 };
  const count = (time: number) => { let n = 0; splatLiquid({ add: () => { n++; }, ripple: () => {} } as never, view, sim, [blob], time, false); return n; };
  let t = 0;
  for (; t <= 5; t += 0.1) count(t);
  owner.fill(-1); // it falls
  const after = count(t += 0.1);
  assert.ok(after > 8, `${after} kernels just after it fell`);
  for (let i = 0; i < 30; i++) count(t += 0.1);
  assert.equal(count(t += 0.1), 3, "drawn back in");
});

test("a blob worn below the least mass evaporates", () => {
  const sim = battle();
  const e = sim.spawnAuxiliary("lesserBlightBlob", 20, 10)!;
  sim.hurtEnemy(e, 5.5);
  assert.equal(e.hp, 0, "4.5 left is under the least a blob may hold");
  assert.ok(sim.effects.some(fx => fx.evaporate), "black motes on the wind");
});

test("Blight Cores by tier: each reels in its own number of blobs, from its own reach, and takes its own share of each blow", () => {
  for (const tier of [1, 2, 3] as const) {
    const C = CORES[tier], sim = battle();
    const core = sim.spawnAuxiliary(C.kind, 20, 10)!;
    assert.equal(core.hp, C.born); assert.equal(core.blob!.core, tier);
    // A ring of blobs just inside its reach, and one just outside.
    const ring = Array.from({ length: 10 }, (_, i) => sim.spawnAuxiliary("lesserBlightBlob", 20 + Math.cos(i * 0.63) * (C.reach - 0.3), 10 + Math.sin(i * 0.63) * (C.reach - 0.3))!);
    const far = sim.spawnAuxiliary("lesserBlightBlob", 20 + C.reach + 0.5, 10)!;
    for (const e of [core, ...ring, far]) e.freeze = 60;
    tetherBlobs(sim);
    assert.equal(ring.filter(e => e.blob!.tether === core.id).length, C.tethers, `tier ${tier} holds ${C.tethers}`);
    assert.equal(far.blob!.tether, undefined, "out of reach");
    const m = core.hp;
    sim.hurtEnemy(core, 16);
    assert.ok(Math.abs(core.hp - (m - 16 * C.guard)) < 1e-9, `tier ${tier} takes ${C.guard} of a blow`);
  }
  assert.deepEqual([1, 2, 3].map(t => CORES[t as 1 | 2 | 3].guard), [1 / 2, 1 / 4, 1 / 8]);
});

test("a core swallows what it reels in, past the plain blobs' mass cap, and passes over blobs too heavy for its own", () => {
  const sim = battle();
  const core = sim.spawnAuxiliary("blightCore", 20, 10)!;
  const blobs = Array.from({ length: 10 }, (_, i) => sim.spawnAuxiliary("greaterBlightBlob", 20 + Math.cos(i * 0.63) * 2.5, 10 + Math.sin(i * 0.63) * 2.5)!);
  for (const e of [core, ...blobs]) e.freeze = 60;
  for (let i = 0; i < 30 * 8; i++) sim.step(1 / 30);
  assert.ok(core.hp > BLOB_SIM.maxMass, `grew to ${core.hp}`);
  assert.ok(core.hp <= CORES[2].cap);
  const small = battle(), lesser = small.spawnAuxiliary("lesserBlightCore", 20, 10)!;
  lesser.hp = lesser.maxHp = 900;
  const heavy = small.spawnAuxiliary("vastBlightBlob", 21.5, 10)!, light = small.spawnAuxiliary("blightBlob", 18.5, 10)!;
  for (const e of [lesser, heavy, light]) e.freeze = 60;
  tetherBlobs(small);
  assert.equal(heavy.blob!.tether, undefined, "too heavy for a Lesser Core's cap");
  assert.equal(light.blob!.tether, lesser.id, "the next nearest still fits");
});

test("a Greater Core swallows Lesser Cores, carries their eyes, and expels them when it dies", () => {
  const sim = battle();
  const great = sim.spawnAuxiliary("greaterBlightCore", 20, 10)!;
  const lessers = [sim.spawnAuxiliary("lesserBlightCore", 22, 10)!, sim.spawnAuxiliary("lesserBlightCore", 18, 10)!];
  const plain = sim.spawnAuxiliary("blightCore", 20, 12.5)!;
  for (const e of [great, ...lessers, plain]) e.freeze = 60;
  for (let i = 0; i < 30 * 4; i++) sim.step(1 / 30);
  assert.equal(great.blob!.inner, 2, "both Lesser Cores inside");
  assert.ok(plain.hp > 0 && plain.blob!.core === 2, "a plain Core is not swallowed");
  const m = great.hp;
  sim.hurtEnemy(great, 16);
  assert.ok(Math.abs(great.hp - (m - 2)) < 1e-9, "no extra guard from the eyes inside");
  sim.hurtEnemy(great, 1e6);
  sim.step(1 / 30);
  const out = sim.enemies.filter(e => e.kind === "lesserBlightCore" && e.hp > 0);
  assert.equal(out.length, 2, "both burst back out");
  assert.ok(out.every(e => e.hp === CORES[1].born && e.blob!.core === 1));
});

test("a Blight Core needs mass to hold its eye, and gutters out in embers into a plain blob when worn thin", () => {
  const sim = battle();
  const core = sim.spawnAuxiliary("blightCore", 20, 10)!;
  sim.hurtEnemy(core, 120);
  assert.ok(core.blob!.core, "a quarter of 120 leaves 470");
  sim.hurtEnemy(core, 120);
  assert.equal(core.blob!.core, undefined, "440 can't hold it");
  assert.ok(core.hp > 0, "the blob lives on");
  assert.ok(sim.effects.some(fx => fx.embers));
  assert.equal(core.kind, "vastBlightBlob");
});

test("a core's threads can't reach through a wall", () => {
  const sim = battle();
  // A solid cell with open ground two cells either side.
  let at = -1;
  for (let i = CELLS_W * 5; i < sim.foeSolid.length - CELLS_W * 5 && at < 0; i++)
    if (sim.foeSolid[i] && !sim.foeSolid[i - 2] && !sim.foeSolid[i + 2] && !sim.foeSolid[i - 1]) at = i;
  const x = at % CELLS_W, y = Math.floor(at / CELLS_W) + 0.5;
  const right = sim.foeSolid[at + 1] ? 2.5 : 1.5;
  const core = sim.spawnAuxiliary("blightCore", x - 1.5, y)!, behind = sim.spawnAuxiliary("blightBlob", x + right, y)!;
  for (const e of [core, behind]) e.freeze = 60;
  tetherBlobs(sim);
  assert.equal(behind.blob!.tether, undefined);
  // A thread already cast snaps at the wall instead of dragging it through.
  behind.blob!.tether = core.id; behind.blob!.tetherT = sim.time - 2;
  for (let i = 0; i < 60; i++) sim.step(1 / 30);
  assert.ok(behind.x > x + 0.9, `still on its own side: ${behind.x}`);
});
