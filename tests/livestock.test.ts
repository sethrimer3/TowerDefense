import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultLayout, fitLayout, placeCityTile } from "../src/defend/layout.ts";
import { CellType, generateCity } from "../src/defend/citygen.ts";
import { CELLS_W, cellIndex, rng } from "../src/defend/grid.ts";
import { Fences } from "../src/defend/fences.ts";
import { HERDS, LIVESTOCK, Livestock, SPECIES, type Animal } from "../src/defend/livestock.ts";
import { PARK_LOOKS, parkClimateOf, setParkClimate, wetAt } from "../src/defend/park-look.ts";
import { parkTreeSource } from "../src/defend/park-art.ts";
import { groundArt } from "../src/defend/ground-art.ts";
import { COATS, POSES, beastPixels, beastSize, poseOf, turned } from "../src/defend/livestock-art.ts";
import { artPieces } from "../src/defend/art-export.ts";

/** A big city with plenty of fenced parks, its fences and its herds. */
function farm() {
  let l = defaultLayout();
  for (let y = 4; y <= 12; y++) for (let x = 1; x <= 7; x++) l = placeCityTile(l, x, y) ?? l;
  const map = generateCity(fitLayout(l), 1);
  const fences = new Fences();
  fences.sync(map);
  const stock = new Livestock(rng(7));
  stock.sync(map, fences.sections);
  return { map, fences, stock };
}
const calm = { night: 0, enemies: [], blasts: [], still: false };
const cell = (a: Animal) => cellIndex(Math.floor(a.x), Math.floor(a.y));
/** Each park's id by cell, as the flood fill finds them. */
function parkIds(map: ReturnType<typeof farm>["map"]) {
  const out = new Int32Array(map.type.length).fill(-1);
  for (let s = 0; s < map.type.length; s++) {
    if (out[s] !== -1 || (map.type[s] !== CellType.PARK && map.type[s] !== CellType.WATER)) continue;
    const q = [s];
    out[s] = s;
    for (let h = 0; h < q.length; h++)
      for (const n of [q[h] + 1, q[h] - 1, q[h] + CELLS_W, q[h] - CELLS_W]) {
        if (n < 0 || n >= map.type.length || Math.abs((n % CELLS_W) - (q[h] % CELLS_W)) > 1) continue;
        if (out[n] === -1 && (map.type[n] === CellType.PARK || map.type[n] === CellType.WATER)) (out[n] = s), q.push(n);
      }
  }
  return out;
}

test("herds graze on the grass of fenced parks, the young beside their mothers", () => {
  const { map, fences, stock } = farm();
  assert.ok(stock.animals.length >= 6, `${stock.animals.length} animals`);
  assert.ok(stock.animals.length <= LIVESTOCK.max);
  assert.ok(stock.animals.some((a) => a.baby) && stock.animals.some((a) => !a.baby));
  const ids = parkIds(map);
  const fenced = new Set(fences.sections.map((s) => ids[cellIndex(Math.floor((s.x1 + s.x2) / 2), Math.floor((s.y1 + s.y2) / 2))]));
  for (const a of stock.animals) {
    assert.equal(map.type[cell(a)], CellType.PARK);
    assert.equal(ids[cell(a)], a.park);
    assert.ok(fenced.has(a.park), "only fenced parks have herds");
    if (a.mother) assert.equal(a.mother.species, a.species);
  }
  // A minute of a calm day: they wander but stay in their parks, the young
  // close to their mothers.
  for (let t = 0; t < 60 * 10; t++) stock.update(0.1, calm);
  for (const a of stock.animals) {
    assert.equal(ids[cell(a)], a.park, "the fence holds them");
    if (a.mother) assert.ok(Math.hypot(a.mother.x - a.x, a.mother.y - a.y) < 1, "the young keep near");
  }
  assert.ok(stock.animals.some((a) => a.stride > 0.5), "they walk about");
  // At night they lie down.
  for (let t = 0; t < 50; t++) stock.update(0.1, { ...calm, night: 1 });
  assert.ok(stock.animals.every((a) => a.state === "rest" || a.state === "follow"));
});

test("an enemy near scares them off; a standing fence holds them, a broken one lets them bolt", () => {
  const { map, fences, stock } = farm();
  const ids = parkIds(map);
  const a = stock.animals.find((x) => !x.baby)!;
  const park = a.park;
  const herd = stock.animals.filter((x) => x.park === park);
  const orc = { x: a.x + 0.8, y: a.y, size: 0.46 };
  for (let t = 0; t < 30; t++) stock.update(0.1, { ...calm, enemies: [orc] });
  assert.ok(herd.some((x) => x.state === "flee" || Math.hypot(x.x - orc.x, x.y - orc.y) > 1.2), "they run");
  assert.ok(herd.every((x) => ids[cell(x)] === park && !x.loose), "the standing fence holds them in");
  // Every section of this park's fence down: they get out.
  for (const s of fences.sections) if (ids[cellIndex(Math.floor((s.x1 + s.x2) / 2), Math.floor((s.y1 + s.y2) / 2))] === park) s.broken = true;
  for (let t = 0; t < 80; t++) {
    const near = herd.filter((x) => x.state !== "dead").sort((p, q) => Math.hypot(p.x - orc.x, p.y - orc.y) - Math.hypot(q.x - orc.x, q.y - orc.y))[0];
    if (near) (orc.x += Math.sign(near.x - orc.x) * 0.02), (orc.y += Math.sign(near.y - orc.y) * 0.02);
    stock.update(0.1, { ...calm, enemies: [{ ...orc, size: 0.01 }] });
  }
  assert.ok(herd.some((x) => x.loose && ids[cell(x)] !== park), "some bolt out of the park");
  // A new battle brings them home.
  stock.restock();
  assert.ok(stock.animals.filter((x) => x.park === park).every((x) => !x.loose && ids[cell(x)] === park));
});

test("any hit kills: an enemy walking into one, or a blast; the body fades away", () => {
  const { stock } = farm();
  const [a, b] = stock.animals.filter((x) => !x.baby);
  stock.update(0.1, { ...calm, enemies: [{ x: a.x, y: a.y, size: 0.46 }] });
  assert.equal(a.state, "dead");
  // A flier passing over harms nothing.
  stock.update(0.1, { ...calm, enemies: [{ x: b.x, y: b.y, size: 0.46, flying: true }] });
  assert.notEqual(b.state, "dead");
  stock.update(0.1, { ...calm, blasts: [{ x: b.x + 0.3, y: b.y, r: 0.5 }] });
  assert.equal(b.state, "dead");
  for (const x of stock.animals) if (x.mother === a || x.mother === b) assert.fail("orphans lose their mother");
  const living = stock.living;
  for (let t = 0; t < (LIVESTOCK.corpse + 1) * 10; t++) stock.update(0.1, calm);
  assert.equal(stock.animals.length, living, "the bodies are gone");
  stock.restock();
  assert.ok(stock.animals.every((x) => x.state !== "dead"));
});

test("tiny top-down sprites: every beast, coat and pose, turned four ways, legs moving", () => {
  for (const species of SPECIES)
    for (const baby of [false, true]) {
      const { w, h } = beastSize(species, baby);
      const stand = beastPixels(species, baby, 0, "stand");
      assert.equal(stand.length, w * h);
      const legs = (pose: "walk0" | "walk1") => beastPixels(species, baby, 0, pose).filter((v, i) => v && !stand[i]).length;
      assert.equal(legs("walk0"), 2, `${species} ${baby}: two legs show each step`);
      assert.equal(legs("walk1"), 2);
      assert.notDeepEqual(beastPixels(species, baby, 0, "walk0"), beastPixels(species, baby, 0, "walk1"));
      const south = turned(stand, w, h, 1), north = turned(stand, w, h, 3), west = turned(stand, w, h, 2);
      assert.deepEqual([south.w, south.h, west.w], [h, w, w]);
      assert.deepEqual(turned(south.px, south.w, south.h, 1).px, stand.slice().reverse(), "two quarter turns face about");
      assert.deepEqual(turned(north.px, north.w, north.h, 1).px, stand);
      for (const pose of POSES) assert.ok(beastPixels(species, baby, 1, pose).some((v) => v), `${species} coat 1 ${pose}`);
    }
  const names = artPieces().map((p) => p.name).filter((n) => n.startsWith("livestock/"));
  assert.equal(names.length, SPECIES.reduce((n, s) => n + COATS[s], 0) * 2 * POSES.length);
  assert.equal(new Set(names).size, names.length, "every beast has its own name");
  const a = { state: "walk", vx: 0.2, vy: 0, stride: 0, baby: false } as Animal;
  assert.equal(poseOf(a, 0), "walk0");
  a.stride = 0.1;
  assert.equal(poseOf(a, 0), "walk1");
});

test("in the Amber Desert the parks are oases: sand, green by the water, palms, and desert beasts", () => {
  assert.equal(parkClimateOf("desert"), "oasis");
  assert.equal(parkClimateOf("moss"), "meadow");
  const { map, fences, stock } = farm();
  const meadowGround = groundArt(map);
  assert.ok(stock.animals.every((a) => HERDS.meadow.includes(a.species)));
  try {
    setParkClimate("oasis");
    // Its own ground art, and the beasts change with the look.
    assert.notEqual(groundArt(map), meadowGround);
    stock.sync(map, fences.sections);
    assert.ok(stock.animals.length >= 6);
    assert.ok(stock.animals.every((a) => HERDS.oasis.includes(a.species)));
    assert.ok(new Set(stock.animals.map((a) => a.species)).size >= 2);
    for (let t = 0; t < 300; t++) stock.update(0.1, calm);
    // Green only near the water: right by a pond, not far from any.
    const water = map.type.findIndex((t) => t === CellType.WATER);
    const wx = (water % CELLS_W) + 0.5, wy = Math.floor(water / CELLS_W) + 0.5;
    const far = map.type.findIndex((t, i) => t === CellType.PARK && !map.type.some((u, j) => u === CellType.WATER && Math.abs((j % CELLS_W) - (i % CELLS_W)) < 5 && Math.abs(Math.floor(j / CELLS_W) - Math.floor(i / CELLS_W)) < 5));
    assert.ok(water >= 0 && far >= 0);
    assert.equal(wetAt(map, wx, wy), true);
    assert.equal(wetAt(map, (far % CELLS_W) + 0.5, Math.floor(far / CELLS_W) + 0.5), false);
    // Palms, not leafy canopies.
    assert.match(parkTreeSource(10, 10).name, /park-palm-/);
  } finally {
    setParkClimate("meadow");
  }
  assert.match(parkTreeSource(10, 10).name, /park-tree-/);
  assert.equal(wetAt(map, 1.5, 1.5), true, "a meadow is green all over");
});

test("every zone's parks have their own look, trees and beasts", () => {
  const { map, fences, stock } = farm();
  const areas = ["moss", "desert", "drowned", "ember", "frozen", "fungal", "crystal", "obsidian", "astral", "nadir", "magic"];
  assert.deepEqual(new Set(areas.map(parkClimateOf)), new Set(PARK_LOOKS), "each zone a look of its own");
  const grounds = new Set<unknown>(), trees = new Set<string>(), herds = new Set<string>();
  try {
    for (const look of PARK_LOOKS) {
      setParkClimate(look);
      grounds.add(groundArt(map));
      const tree = parkTreeSource(10, 10);
      assert.ok(tree.data.some((v) => v), `${look} tree`);
      trees.add(tree.name.replace(/-\d+x\d+$/, "").replace(/-[01]$/, ""));
      stock.sync(map, fences.sections);
      assert.ok(stock.animals.length >= 6, `${look} herds`);
      assert.ok(stock.animals.every((a) => HERDS[look].includes(a.species) && a.coat < COATS[a.species]));
      for (let t = 0; t < 100; t++) stock.update(0.1, calm);
      assert.ok(stock.living > 0);
      herds.add(HERDS[look].join());
    }
  } finally {
    setParkClimate("meadow");
  }
  assert.equal(grounds.size, PARK_LOOKS.length);
  assert.equal(herds.size, PARK_LOOKS.length);
  assert.ok(trees.size >= 9, [...trees].join());
});
