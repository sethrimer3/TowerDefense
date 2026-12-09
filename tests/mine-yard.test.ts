import test from "node:test";
import assert from "node:assert/strict";
import { MINE_CELLS, MINE_PARTS, MINE_PATHS, MINE_TOP_LEVEL, mineDepth, mineLevels, minePartAngled, minePartBox, minePartPixels, mineRelief, mineYardPixels } from "../src/defend/mine-yard.ts";
import { ART } from "../src/defend/art-scale.ts";

const S = MINE_CELLS * ART;
const solid = (px: Uint32Array, i: number) => px[i] >>> 24 >= 128;

test("each building stays inside the fence and off the paths at every level, and none overlap", () => {
  for (let lv = 1; lv <= MINE_TOP_LEVEL; lv++) {
    const seen = new Uint8Array(S * S);
    for (const p of MINE_PARTS) {
      const px = minePartPixels(p, lv);
      let any = 0;
      for (let i = 0; i < S * S; i++) {
        if (!solid(px, i)) continue;
        any++;
        const x = i % S, y = Math.floor(i / S);
        assert.ok(x >= 3 && x <= S - 4 && y >= 3 && y <= S - 4, `${p} ${lv} reaches the fence at ${x},${y}`);
        assert.ok(!(y >= MINE_PATHS.north.y0 && y <= MINE_PATHS.north.y1), `${p} ${lv} stands on the north lane at ${x},${y}`);
        assert.ok(!seen[i], `${p} ${lv} overlaps another building at ${x},${y}`);
        seen[i] = 1;
      }
      assert.ok(any > 0, `${p} ${lv} is drawn`);
    }
  }
});

test("buildings grow as they are upgraded", () => {
  for (const p of MINE_PARTS) {
    const area = (lv: number) => { const b = minePartBox(p, lv); return (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1); };
    assert.ok(area(MINE_TOP_LEVEL) > area(1), `${p} grows`);
    assert.ok(minePartAngled(p, MINE_TOP_LEVEL).depth >= minePartAngled(p, 1).depth, `${p} rises`);
  }
  assert.ok(mineDepth() >= minePartAngled("shaft", MINE_TOP_LEVEL).depth);
});

test("each building casts its own shadow and the yard between them none", () => {
  const levels = mineLevels("m55555"), r = mineRelief(levels), yard = mineYardPixels(levels);
  assert.equal(r.length, S * S);
  // The middle path between the rows is open ground.
  for (let x = MINE_PATHS.x0; x <= MINE_PATHS.x1; x++) assert.equal(r[MINE_PATHS.north.y0 * S + x], 0);
  for (const p of MINE_PARTS) {
    const b = minePartBox(p, 5), i = Math.floor((b.y0 + b.y1) / 2) * S + Math.floor((b.x0 + b.x1) / 2);
    assert.ok(r[i] > 0, `${p} stands`);
    assert.ok(solid(yard, i));
  }
});

test("the fence stands until every building reaches level 2 or any reaches level 3", async () => {
  const { mineFenced } = await import("../src/defend/mine-yard.ts");
  assert.equal(mineFenced(mineLevels("m11111")), true);
  assert.equal(mineFenced(mineLevels("m21212")), true);
  assert.equal(mineFenced(mineLevels("m22222")), false);
  assert.equal(mineFenced(mineLevels("m11311")), false);
  // Without the fence nothing casts a shadow at the yard's edge.
  const r = mineRelief(mineLevels("m22222"));
  for (let x = 0; x < S; x++) assert.equal(r[1 * S + x], 0);
});

test("the ore cart rides the track from the shaft to the forge and back", async () => {
  const { cartAt, MINE_CART } = await import("../src/defend/mine-folk.ts");
  const { MINE_TRACK, mineGroundPixels } = await import("../src/defend/mine-yard.ts");
  const ground = mineGroundPixels();
  let ends = { shaft: 0, forge: 0 }, loaded = new Set<boolean>();
  for (let t = 0; t < 200; t += 0.25) {
    const c = cartAt(4, t);
    const onDown = Math.abs(c.x - (MINE_TRACK.x0 + 1.5)) < 1e-6 && c.y >= MINE_TRACK.y0 && c.y <= MINE_TRACK.y1 + 2;
    const onLane = Math.abs(c.y - (MINE_TRACK.y1 + 1.5)) < 1e-6 && c.x >= MINE_TRACK.west && c.x <= MINE_TRACK.x0 + 2;
    assert.ok(onDown || onLane, `on the track at ${t}s`);
    loaded.add(c.loaded);
    if (c.y < MINE_TRACK.y0 + 2) ends.shaft++;
    if (c.x < MINE_TRACK.west + 2) ends.forge++;
  }
  assert.ok(ends.shaft > 0 && ends.forge > 0 && MINE_CART.wait > 0);
  assert.equal(loaded.size, 2, "out loaded, back empty");
  // The track is laid in the ground art.
  assert.notEqual(ground[(MINE_TRACK.y0 + 4) * S + MINE_TRACK.x0], ground[(MINE_TRACK.y0 + 4) * S + MINE_TRACK.x0 - 3]);
});
