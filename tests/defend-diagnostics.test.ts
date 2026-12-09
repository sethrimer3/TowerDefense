import { test } from "node:test";
import assert from "node:assert/strict";
import { entityCounts, frameStats, FrameHistory } from "../src/defend/diagnostics.ts";

const row = (frameMs: number) => ({ frameMs, updateMs: 1, entityMs: 2, effectsMs: 3, terrainMs: 4, lightingMs: 5, uiMs: 6 });

test("frameStats reports FPS, spread and drops", () => {
  const s = frameStats([...Array(99).fill(10), 100]);
  assert.equal(s.frames, 100);
  assert.equal(s.maxFps, 100);
  assert.equal(s.minFps, 10);
  assert.equal(s.onePercentLowFps, 10);
  assert.equal(s.frameMs!.p50, 10);
  assert.equal(s.over!["50ms"], 1);
  assert.deepEqual(frameStats([]), { frames: 0 });
});

test("FrameHistory keeps a bounded window per phase, skips pauses, lists long frames", () => {
  const h = new FrameHistory();
  for (let i = 0; i < 1500; i++) h.sample(row(16), i < 1000 ? "build" : "sim", 3, 7);
  h.sample(row(80), "sim", 3, 7);
  h.sample(row(5000), "sim", 3, 7);
  const r = h.report();
  assert.equal(r.window.frames, 1200);
  assert.equal((r.byPhase.sim as { frames: number }).frames, 501);
  assert.equal(r.pausesSkipped, 1);
  assert.equal(r.longFrames.length, 1);
  assert.equal(r.longFrames[0].ms, 80);
  assert.equal(r.recentFrameMs.length, 240);
  assert.equal(r.window.passesMs.lightingMs.mean, 5);
});

test("entityCounts counts collections and what stands in view", () => {
  const sim = { enemies: [{ x: 1, y: 1 }, { x: 50, y: 1 }], soldiers: [], orders: new Map([[1, {}]]), grid: [1, 2], wave: 4 };
  const c = entityCounts(sim, { x0: 0, y0: 0, x1: 10, y1: 10 })!;
  assert.deepEqual(c.total, { enemies: 2, orders: 1 });
  assert.deepEqual(c.onScreen, { enemies: 1 });
  assert.equal(entityCounts(null, null), null);
});
