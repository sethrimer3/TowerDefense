import { test } from "node:test";
import assert from "node:assert/strict";
import { ENEMIES, UPGRADES } from "../src/defend/catalog.ts";
import { DefendSim, type Levels, type Enemy } from "../src/defend/sim.ts";
import { generateCity } from "../src/defend/citygen.ts";
import { defaultLayout, fitLayout } from "../src/defend/layout.ts";
import { buildWave, SPIDER_WAVES, slots, waveDifficulty } from "../src/defend/waves.ts";
import { spiderStride } from "../src/defend/blight-spider.ts";
import { SPIDER_STEPS, spiderBodyPixels, spiderBox, spiderPixels } from "../src/defend/blight-spider-shapes.ts";
import { blightDrawnPixels } from "../src/defend/blight-size.ts";
import { journalHTML } from "../src/defend/journal.ts";

function fixture() {
  const sim = new DefendSim(generateCity(fitLayout(defaultLayout()), 3), Object.fromEntries(UPGRADES.map(u => [u.id, 0])) as Levels, 4);
  sim.breakT = 1e9; sim.soldiers = []; sim.civilians = [];
  return sim;
}

test("a dying spider bursts into six Darklings in a ring and splats", () => {
  const sim = fixture();
  sim.beginManualWave(3, waveDifficulty(3), 1);
  const spider = sim.spawnAuxiliary("blightSpider", 20, 10)!;
  sim.hurtEnemy(spider, 1000);
  sim.step(1 / 30);
  const brood = sim.enemies.filter(e => e.kind === "darkling");
  assert.equal(brood.length, 6);
  assert.equal(sim.slain.blightSpider, 1);
  assert.ok(sim.effects.some(fx => fx.kind === "splat"));
  // Thrown wider than a Mother's triangle, all round it.
  const far = brood.filter(e => Math.hypot(e.x - 20, e.y - 10) > ENEMIES.blightSpider.size * .5 * 1.5);
  assert.ok(far.length >= 4, `${far.length} thrown clear`);
  assert.equal(slots(ENEMIES.blightSpider), 1 + 6 * 3);
});

test("odd waves 3 to 19 bring a few spiders, released through the horde", () => {
  for (let wave = 1; wave <= 40; wave++) {
    const q = buildWave(wave, () => 0), n = q.filter(k => k === "blightSpider").length;
    assert.equal(n, SPIDER_WAVES[wave] ?? 0, `wave ${wave}`);
    if (n) {
      const first = q.indexOf("blightSpider");
      assert.ok(first > 0 && first < q.length - 1, `wave ${wave} spider not at an end`);
    }
  }
  assert.deepEqual(Object.keys(SPIDER_WAVES).map(Number).filter(w => w < 3 || w > 19), []);
  for (let wave = 3; wave <= 19; wave++) assert.ok(buildWave(wave, () => 0).reduce((s, k) => s + slots(ENEMIES[k]), 0) <= 5000, `wave ${wave} fits the cap`);
  assert.ok(ENEMIES.blightSpider.scriptedOnly && ENEMIES.blightSpider.faction === "darkOne");
  assert.match(journalHTML(["blightSpider"]), /Blight Spider/);
});

test("spider art: outline-free, turned and stepping", () => {
  const w = blightDrawnPixels("blightSpider")!;
  assert.equal(w, 8);
  const n = spiderBox(w);
  const east = spiderPixels(w, 0, 0), north = spiderPixels(w, -Math.PI / 2, 0);
  assert.equal(east.length, n * n);
  assert.notDeepEqual(east, north);
  const frames = Array.from({ length: SPIDER_STEPS }, (_, f) => spiderPixels(w, 0, f));
  assert.notDeepEqual(frames[0], frames[1]);
  // No baked black outline: no pixel is the outline ink.
  for (const px of [...east, ...spiderBodyPixels(w)]) assert.notEqual(px, 0xff000000);
  // Its stride turns it toward its travel and steps its legs as it moves.
  const e = { id: 3, kind: "blightSpider", x: 5, y: 5 } as Enemy;
  spiderStride(e, 0);
  let frame = 0, seen = new Set<number>();
  for (let k = 1; k <= 30; k++) { e.x += .02; ({ frame } = spiderStride(e, k / 30)); seen.add(frame); }
  assert.ok(Math.abs(spiderStride(e, 1).angle) < .2, "faces east");
  assert.ok(seen.size >= 3, "legs step");
});
