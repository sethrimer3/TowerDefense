import test from "node:test";
import assert from "node:assert/strict";
import { NEST } from "../src/defend/angle-recipes.ts";
import { archersIn, pacingAt, railSpot } from "../src/defend/nest-archers.ts";

const FLAT = { x0: 4, y0: 4, x1: 10, y1: 10, up: 0 };
const ANGLED = { ...NEST.floor, up: NEST.z + 2 };

test("nest archers pace inside the crow's nest's floor and move over time", () => {
  for (const f of [FLAT, ANGLED])
    for (let n = 0; n < archersIn("hawkTower"); n++) {
      const seen = new Set<string>();
      for (let s = 0; s < 120; s += 0.1) {
        const at = pacingAt(7, n, s, f);
        assert.ok(at.x >= f.x0 && at.x <= f.x1 + 1 && at.y >= f.y0 && at.y <= f.y1 + 1, `archer ${n} at ${s}s off the floor`);
        seen.add(`${Math.floor(at.x)},${Math.floor(at.y)}`);
      }
      assert.ok(seen.size > 6, "archers walk about");
    }
  assert.equal(archersIn("archerTower"), 2);
});

test("an archer steps to the rail on the side its arrow flies", () => {
  for (const f of [FLAT, ANGLED]) {
    const east = railSpot(5, 0.2, f), north = railSpot(0, -3, f), sw = railSpot(-2, 2, f);
    assert.equal(Math.floor(east.x), f.x1);
    assert.equal(Math.floor(north.y), f.y0);
    assert.ok(Math.floor(sw.x) === f.x0 && Math.floor(sw.y) === f.y1);
  }
});

test("the two 2 × 2 archers never stand in each other while pacing", () => {
  for (const f of [FLAT, ANGLED]) {
    const b = { ...f, x1: f.x1 - 1, y1: f.y1 - 1 };
    for (let id = 0; id < 20; id++)
      for (let s = 0; s < 60; s += 0.1) {
        const p = pacingAt(id, 0, s, b), q = pacingAt(id, 1, s, b);
        assert.ok(Math.abs(p.x - q.x) >= 2 || Math.abs(p.y - q.y) >= 2, `tower ${id} at ${s}s`);
      }
  }
});
