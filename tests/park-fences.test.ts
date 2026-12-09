import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultLayout, fitLayout, placeCityTile } from "../src/defend/layout.ts";
import { CellType, generateCity, type CityMap } from "../src/defend/citygen.ts";
import { CELLS_W, CELL_COUNT, ORTHO, cellInBounds, cellIndex, rng } from "../src/defend/grid.ts";
import { Fences, TRAMPLING, parkFences, type FenceSection } from "../src/defend/fences.ts";
import { CityLife } from "../src/defend/city-life.ts";
import { cellCenter, findPath } from "../src/defend/pathing.ts";
import { Livestock } from "../src/defend/livestock.ts";
import { TROOPS } from "../src/defend/unit-bodies.ts";

/** A big city with plenty of parks. */
function bigCity(seed = 1) {
  let l = defaultLayout();
  for (let y = 4; y <= 12; y++) for (let x = 1; x <= 7; x++) l = placeCityTile(l, x, y) ?? l;
  return generateCity(fitLayout(l), seed);
}
const isPark = (map: CityMap, i: number) => map.type[i] === CellType.PARK || map.type[i] === CellType.WATER;
const parkCell = (s: FenceSection) => cellIndex(Math.floor((s.x1 + s.x2) / 2), Math.floor((s.y1 + s.y2) / 2));
/** Each park's id (its first cell) by cell. */
function parkIds(map: CityMap) {
  const out = new Int32Array(CELL_COUNT).fill(-1);
  for (let s = 0; s < CELL_COUNT; s++) {
    if (out[s] !== -1 || !isPark(map, s)) continue;
    const q = [s];
    out[s] = s;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % CELLS_W, y = (q[h] - x) / CELLS_W;
      for (const [dx, dy] of ORTHO) {
        if (!cellInBounds(x + dx, y + dy)) continue;
        const n = cellIndex(x + dx, y + dy);
        if (out[n] === -1 && isPark(map, n)) (out[n] = s), q.push(n);
      }
    }
  }
  return out;
}

test("every fenced park leaves at least one section open, onto a street where it can", () => {
  let fenced = 0, onStreet = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const map = bigCity(seed), ids = parkIds(map), sections = parkFences(map);
    const edges = new Map<number, number>(), rails = new Map<number, number>();
    for (let i = 0; i < CELL_COUNT; i++) {
      if (!isPark(map, i)) continue;
      const x = i % CELLS_W, y = (i - x) / CELLS_W;
      for (const [dx, dy] of ORTHO) if (!cellInBounds(x + dx, y + dy) || !isPark(map, cellIndex(x + dx, y + dy))) edges.set(ids[i], (edges.get(ids[i]) ?? 0) + 1);
    }
    for (const s of sections) rails.set(ids[parkCell(s)], (rails.get(ids[parkCell(s)]) ?? 0) + 1);
    for (const [park, n] of rails) {
      fenced++;
      assert.ok(n < edges.get(park)!, `park ${park} of city ${seed} has an opening`);
      // Where the opening is: the one edge with no section.
      const used = new Set(sections.filter((s) => ids[parkCell(s)] === park).map((s) => `${parkCell(s)}>${s.out}`));
      for (let i = 0; i < CELL_COUNT; i++) {
        if (ids[i] !== park) continue;
        const x = i % CELLS_W, y = (i - x) / CELLS_W;
        for (const [dx, dy] of ORTHO) {
          const out = cellInBounds(x + dx, y + dy) ? cellIndex(x + dx, y + dy) : -1;
          if ((out < 0 || !isPark(map, out)) && !used.has(`${i}>${out}`) && out >= 0 && (map.type[out] === CellType.ROAD || map.type[out] === CellType.OUT)) onStreet++;
        }
      }
    }
  }
  assert.ok(fenced >= 10, `${fenced} fenced parks`);
  assert.ok(onStreet >= fenced * 0.8, `${onStreet} of ${fenced} open onto a street`);
});

test("the larger defenders snap the fences they walk through; the smaller step over them", () => {
  const fences = new Fences();
  fences.sync(bigCity());
  const [a, b] = fences.sections;
  const mid = (s: FenceSection) => ({ x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 });
  const small = Object.keys(TROOPS).find((k) => TROOPS[k as keyof typeof TROOPS].size < TRAMPLING)!;
  const sim: any = { time: 0, enemies: [], effects: [], soldiers: [{ kind: small, hp: 10, ...mid(a) }] };
  fences.update(sim);
  assert.equal(a.broken, false, `a ${small} steps over`);
  for (const kind of ["hero", "lancer", "hoplite"]) assert.ok(TROOPS[kind as "hero"].size >= TRAMPLING, kind);
  sim.soldiers = [{ kind: "hero", hp: 480, ...mid(a) }, { kind: "lancer", hp: 0, ...mid(b) }];
  sim.time = 0.1;
  fences.update(sim);
  assert.equal(a.broken, true, "the Hero snaps it");
  assert.equal(b.broken, false, "the fallen break nothing");
  assert.ok(fences.splinters.length >= 6);
});

test("residents go in and out of a fenced park only through its gate, or a break", () => {
  const map = bigCity(), ids = parkIds(map);
  const fences = new Fences();
  fences.sync(map);
  const life = new CityLife();
  life.sync(map, null, false);
  life.fenced(fences.sections);
  const step = (life as any).stepOk as (a: number, b: number) => boolean, inside = (life as any).inside as Uint8Array;
  // A fenced park's grass cell, and a street cell outside it.
  const park = ids[parkCell(fences.sections[0])];
  const ring = fences.sections.filter((s) => ids[parkCell(s)] === park);
  const lawn = [...ids.keys()].find((i) => ids[i] === park && map.type[i] === CellType.PARK && !inside[i])!;
  const street = ring.map((s) => s.out!).find((o) => o >= 0 && !inside[o])!;
  assert.ok(lawn !== undefined && street !== undefined);
  const path = findPath(inside, cellCenter(street), cellCenter(lawn), { maxCost: CELL_COUNT, step })!;
  assert.ok(path, "the park can be reached");
  const fencedEdge = new Set(ring.map((s) => `${parkCell(s)}>${s.out}`));
  let prev = street, crossed = 0;
  for (const c of path) {
    if ((ids[c] === park) !== (ids[prev] === park)) {
      crossed++;
      const [inner, outer] = ids[c] === park ? [c, prev] : [prev, c];
      assert.ok(!fencedEdge.has(`${inner}>${outer}`), "never through a standing section");
      assert.ok(Math.abs(c - prev) === 1 || Math.abs(c - prev) === CELLS_W, "straight through the gate");
    }
    prev = c;
  }
  assert.ok(crossed >= 1);
  // A standing section can't be crossed; once it's broken it can.
  const s = ring.find((r) => r.out! >= 0 && !inside[r.out!] && !inside[parkCell(r)])!;
  assert.equal(step(s.out!, parkCell(s)), false);
  s.broken = true;
  assert.equal(step(s.out!, parkCell(s)), true);
});

test("a herd bolts once its own share (10-60%) of its fence is down, enemy or no", () => {
  const map = bigCity(), ids = parkIds(map);
  const fences = new Fences();
  fences.sync(map);
  const stock = new Livestock(rng(3));
  stock.sync(map, fences.sections);
  const panics = [...(stock as any).parks.values()].map((p: any) => p.panic);
  assert.ok(panics.length >= 2 && panics.every((p: number) => p >= 0.1 && p <= 0.6), String(panics));
  const park = stock.animals[0].park, herd = stock.animals.filter((a) => a.park === park);
  const ring = fences.sections.filter((s) => ids[parkCell(s)] === park);
  const share = (stock as any).parks.get(park).panic as number;
  // Just short of its share: they stay.
  const short = Math.ceil(share * ring.length) - 1;
  for (let k = 0; k < short; k++) ring[k].broken = true;
  const calm = { night: 0, enemies: [], blasts: [], still: false };
  for (let t = 0; t < 100; t++) stock.update(0.1, calm);
  assert.equal(stock.breached(park), false);
  assert.ok(herd.every((a) => !a.loose && ids[cellIndex(Math.floor(a.x), Math.floor(a.y))] === park), "the herd stays");
  // One more down: they run out through the gaps.
  for (const s of ring) if (!s.broken) { s.broken = true; break; }
  assert.equal(stock.breached(park), true);
  for (let t = 0; t < 200; t++) stock.update(0.1, calm);
  assert.ok(herd.some((a) => a.loose), "they bolt");
  stock.restock();
  assert.ok(stock.animals.filter((a) => a.park === park).every((a) => !a.loose));
});
