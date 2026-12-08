import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { defaultLayout, fitLayout, placeCityTile, placeStructure, type Layout } from "../src/defend/layout.ts";
import { generateCity } from "../src/defend/citygen.ts";
import { DefendSim, type Levels } from "../src/defend/sim.ts";
import { NO_BONUSES, UPGRADES, type EnemyKind, type PaletteItem } from "../src/defend/catalog.ts";
import { resumeSnapshot, takeSnapshot, type BattlePage } from "../src/defend/battle-snapshot.ts";
import { decodeGraph, encodeGraph, SnapshotError } from "../src/defend/snapshot-codec.ts";
import { musterWatch } from "../src/defend/city-watch.ts";
import { cityWatch } from "../src/keep-upgrades.ts";
import { resumableRng, rngPosition } from "../src/defend/grid.ts";

// A battle snapshot taken mid-fight and resumed must play on exactly as the
// battle it came from: same hashes of the whole state, 40 seconds on.

const maxLevels = () => Object.fromEntries(UPGRADES.map((u) => [u.id, u.maxLevel])) as Levels;
const SQUARE: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

function city(structures: [PaletteItem, number, number][]): Layout {
  let l = defaultLayout();
  const { tx, ty } = l.keep;
  for (const [dx, dy] of SQUARE) l = placeCityTile(l, tx + dx, ty + dy) ?? assert.fail(`tile ${dx},${dy}`);
  for (const [kind, dx, dy] of structures) l = placeStructure(l, kind as never, tx + dx, ty + dy) ?? assert.fail(`${kind} at ${dx},${dy}`);
  return l;
}

const digest = (sim: DefendSim) => {
  const s = sim as unknown as Record<string, unknown>;
  const state = [sim.time, sim.wave, sim.lost, sim.breakT, sim.spawnQueue, s.waveSpawned, sim.enemies, sim.soldiers, sim.civilians, sim.arrows, sim.shells,
    sim.flames, sim.frosts, sim.hp, sim.built, sim.field, sim.nearField, sim.meteors, sim.rime, sim.drops, sim.graves, sim.warBanner, sim.essence, sim.slain, sim.rand()];
  const seen = new WeakSet<object>();
  return createHash("sha256").update(JSON.stringify(state, (_, v) => {
    if (ArrayBuffer.isView(v)) return Array.from(v as Float32Array);
    if (v && typeof v === "object") { if (seen.has(v)) return "~"; seen.add(v); }
    return v;
  })).digest("hex").slice(0, 16);
};

type Battle = {
  structures: [PaletteItem, number, number][];
  wave: number;
  opening?: EnemyKind[];
  /** At which second to cast what. */
  casts?: [number, (sim: DefendSim) => void][];
};

const BATTLES: Record<string, Battle> = {
  troops: {
    structures: [["barracks", 1, 1], ["archerTower", -1, -1], ["wizardTower", 0, -2], ["repairShop", 1, -1]],
    wave: 10, opening: ["warlord", ...Array<EnemyKind>(20).fill("orc"), ...Array<EnemyKind>(8).fill("bat")],
    casts: [[12, (s) => s.plantBanner({ x: 40, y: 40 })], [16, (s) => s.castMeteor({ x: 44, y: 30 })], [18, (s) => s.castFrostNova({ x: 48, y: 30 })], [20, (s) => s.castReinforcements({ x: 48, y: 40 })], [25, (s) => s.castNecromancy({ x: 48, y: 40 })]],
  },
  blobs: {
    structures: [["mageGuild", 1, 1], ["cannonTower", 0, -2], ["archerTower", -1, -1]],
    wave: 3,
    opening: [...Array<EnemyKind>(8).fill("largeDarkling"), ...Array<EnemyKind>(10).fill("blightBlob"), ...Array<EnemyKind>(3).fill("greaterBlightBlob"), "blightCore", ...Array<EnemyKind>(4).fill("blightSlime"), ...Array<EnemyKind>(4).fill("blightSpider")],
  },
  boats: {
    structures: [["barracks", 1, 1], ["cannonTower", 0, -2]],
    wave: 81, opening: ["iceGolem", "iceCube", "iceCube", "boatDinghy", "boatSailboat", "rollingCannon"],
  },
};

function start(b: Battle) {
  const fit = fitLayout(city(b.structures));
  assert.ok(fit.ok);
  const sim = new DefendSim(generateCity(fit, 13), maxLevels(), 21, { ...NO_BONUSES, watch: cityWatch({ watch: 5 } as never) });
  sim.tally = () => {};
  sim.tallyHomes = new Map();
  musterWatch(sim);
  sim.startAt(b.wave);
  if (b.opening) sim.spawnQueue = [...b.opening];
  return sim;
}

const page: BattlePage = { weatherArea: "forest", weather: { rain: true }, night: 0.5, newRecord: 0, kills: [[3, 4]], essencePaid: 2 };

for (const [name, battle] of Object.entries(BATTLES)) {
  test(`a ${name} battle resumes from a snapshot exactly`, () => {
    const sim = start(battle);
    const step = (s: DefendSim, second: number) => {
      for (let f = 0; f < 4; f++) s.update(0.25);
      for (const [at, cast] of battle.casts ?? []) if (at === second) cast(s);
    };
    for (let t = 1; t <= 30; t++) step(sim, t);
    // Like the page, through a structured clone (IndexedDB) on the way.
    const snap = structuredClone(takeSnapshot(sim, page, "build", 0));
    const back = resumeSnapshot(snap, "build");
    assert.ok(back);
    assert.deepEqual(snap.page, page);
    for (let t = 31; t <= 70; t++) {
      step(sim, t);
      step(back, t);
      if (t % 10 === 0) assert.equal(digest(back), digest(sim), `diverged by ${t}s`);
    }
  });
}

test("a snapshot from another build or format is not resumed", () => {
  const sim = start(BATTLES.boats);
  const snap = takeSnapshot(sim, page, "a", 0);
  assert.equal(resumeSnapshot(snap, "b"), null);
  assert.equal(resumeSnapshot({ ...snap, format: -1 }, "a"), null);
});

test("the codec keeps shared references, cycles, maps, sets, typed arrays and streams", () => {
  class Box { constructor(public v: unknown) {} get twice() { return 2; } }
  const shared = { n: -0, nan: NaN, inf: -Infinity, u: undefined as unknown };
  const cyc: Record<string, unknown> = { shared };
  cyc.self = cyc;
  const r = resumableRng(5);
  r(); r();
  const weak = new WeakMap<object, number>([[shared, 7]]);
  const root = { a: [shared, shared], cyc, box: new Box(shared), m: new Map<unknown, unknown>([[shared, 1], ["k", cyc]]), s: new Set([shared]), t: new Float32Array([1.5, 2]), r, weak };
  const back = decodeGraph<typeof root>(structuredClone(encodeGraph(root, { Box })), { Box });
  assert.equal(back.a[0], back.a[1]);
  assert.equal(back.cyc.self, back.cyc);
  assert.equal(back.cyc.shared, back.a[0]);
  assert.ok(back.box instanceof Box);
  assert.equal(back.box.twice, 2);
  assert.equal(back.box.v, back.a[0]);
  assert.ok(Object.is(back.a[0].n, -0) && Number.isNaN(back.a[0].nan) && back.a[0].inf === -Infinity && "u" in back.a[0]);
  assert.equal(back.m.get(back.a[0]), 1);
  assert.equal(back.m.get("k"), back.cyc);
  assert.ok(back.s.has(back.a[0]));
  assert.deepEqual([...back.t], [1.5, 2]);
  assert.equal(back.weak.get(back.a[0]), 7);
  assert.equal(rngPosition(back.r), rngPosition(r));
  assert.equal(back.r(), r());
  assert.throws(() => encodeGraph({ x: new (class Stray {})() }, {}), SnapshotError);
});
