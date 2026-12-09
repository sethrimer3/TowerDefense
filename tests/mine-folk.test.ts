import test from "node:test";
import assert from "node:assert/strict";
import { minerAt, MINE_FOLK } from "../src/defend/mine-folk.ts";
import { MINE_PARTS, mineLevels, mineLook, minePartBox, type MineLevels } from "../src/defend/mine-yard.ts";

const inside = (levels: MineLevels, x: number, y: number) =>
  MINE_PARTS.some((p) => {
    const b = minePartBox(p, levels[p]);
    return x > b.x0 && x < b.x1 + 1 && y > b.y0 && y < b.y1 + 1;
  });

for (const look of ["m11111", "m33333", "m55555", "m15243"]) {
  test(`mine folk walk the yard between doors, never through a building (${look})`, () => {
    const levels = mineLevels(look);
    let seen = 0;
    for (let n = 0; n < MINE_FOLK.count; n++)
      for (let s = 0; s < 300; s += 0.25) {
        const at = minerAt(3, n, s, levels);
        if (!at) continue;
        seen++;
        assert.ok(!inside(levels, at.x, at.y), `walker ${n} at ${s}s stands in a building`);
        assert.ok(at.y >= 2 && at.y <= 47 && at.x >= 2 && at.x <= 46, "inside the fence");
      }
    assert.ok(seen > MINE_FOLK.count * 1200 * 0.25, "walkers are out a good share of the time");
  });
}

test("mine folk are a pure function of mine, walker and time", () => {
  assert.deepEqual(minerAt(9, 2, 41.5), minerAt(9, 2, 41.5));
});

test("each trip starts at the door the last one ended at", () => {
  for (let n = 0; n < MINE_FOLK.count; n++) {
    let last: { x: number; y: number } | null = null, prev: { x: number; y: number } | null = null;
    for (let s = 0; s < 200; s += 0.05) {
      const at = minerAt(5, n, s);
      if (at && !prev && last) assert.ok(Math.abs(at.x - last.x) + Math.abs(at.y - last.y) < 1.5, "reappears where it went in");
      if (!at && prev) last = prev;
      prev = at;
    }
  }
});

test("a Mine look spells each building's level and survives bad input", () => {
  assert.equal(mineLook({ shaft: 2, barracks: 5, warehouse: 1, forge: 3, smithy: 4 }), "m25134");
  assert.equal(mineLook(null), "m11111");
  assert.equal(mineLook({ shaft: 9, barracks: -2 }), "m51111");
  assert.deepEqual(mineLevels("m25134"), { shaft: 2, barracks: 5, warehouse: 1, forge: 3, smithy: 4 });
  // No look: every building at the showcase level.
  assert.deepEqual(new Set(Object.values(mineLevels(""))), new Set([3]));
});
