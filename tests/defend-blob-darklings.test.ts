import { test } from "node:test";
import assert from "node:assert/strict";
import { ENEMIES } from "../src/defend/catalog.ts";
import type { Enemy } from "../src/defend/sim.ts";
import { BLOB, blobCrawl, blobDarklingsOn, blobMask, blobRadius, crawlPeriod, makeMask, setBlobDarklings } from "../src/defend/blob-darklings.ts";
import { gaitPosition } from "../src/defend/blight-gait.ts";
import { ART } from "../src/defend/art-scale.ts";
import { defaultSettings } from "../src/settings.ts";

const area = (r: number) => { const m = makeMask(r, 0, 0, 0); let a = 0; for (let i = 0; i < m.rows.length; i += 3) a += m.rows[i + 2] - m.rows[i + 1]; return a; };

test("Blob darklings is a setting, off by default", () => {
  assert.equal(defaultSettings().blobDarklings, false);
  assert.equal(blobDarklingsOn(), false);
});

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
  setBlobDarklings(true);
  try {
    const e = { id: 9, kind: "darkling", x: 5, y: 5, hp: 6, maxHp: 6 } as Enemy;
    const period = crawlPeriod(e), speed = ENEMIES.darkling.speed;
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
  } finally { setBlobDarklings(false); }
});
