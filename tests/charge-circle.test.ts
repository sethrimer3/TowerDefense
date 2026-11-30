// Charging circles' geometry (src/magic-circle/charge.ts): pure, cached and
// within the bounds the renderer relies on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARGE, formation, glyphPixels, ringPixels, rush, drawn, type Element } from "../src/magic-circle/charge.ts";

const ELEMENTS: Element[] = ["fire", "frost", "lightning", "sigil"];

test("rings are one pixel thick, with no repeated pixels or doubled elbows", () => {
  for (const sq of [1, CHARGE.angleSquash]) for (const r of [2, 5, 8, 11, 14]) {
    const ring = ringPixels(r, sq), seen = new Set<string>();
    for (let i = 0; i < ring.x.length; i++) {
      const k = `${ring.x[i]},${ring.y[i]}`;
      assert.ok(!seen.has(k), `r=${r} repeats ${k}`);
      seen.add(k);
      if (i) assert.ok(ring.a[i] >= ring.a[i - 1], "ordered round");
    }
    assert.equal(ringPixels(r, sq), ring, "cached");
  }
});

test("glyphs are procedural symbols of four to seven pixels in a 3 × 3 cell", () => {
  for (let s = 0; s < 200; s++) {
    const g = glyphPixels(s);
    assert.ok(g.length / 2 >= 4 && g.length / 2 <= 7, `${s}: ${g.length / 2}`);
    for (const v of g) assert.ok(v >= -1 && v <= 1);
  }
});

test("every element builds a formation in stages that fit round the roof", () => {
  for (const el of ELEMENTS) {
    const f = formation(el, 11, 1);
    assert.equal(formation(el, 11, 1), f, "cached");
    assert.ok(f.rings.some((r) => r.t0 === 0 && r.t1 <= CHARGE.phase.trace), `${el}: the first ring traces first`);
    assert.equal(f.glyphs.length, CHARGE.styles[el].glyphs);
    for (const g of f.glyphs) assert.ok(g.t0 >= CHARGE.phase.trace && g.t1 <= CHARGE.phase.rings + 0.05, `${el}: glyphs in stage two`);
    for (const e of f.edges) {
      assert.ok(e.t1 <= 1 && e.t0 < e.t1);
      assert.ok(f.verts[e.i] && f.verts[e.j]);
    }
    for (const v of f.verts) assert.ok(v.r <= 11 + 3, `${el}: vertex at ${v.r}`);
    assert.ok(f.routes.length > 0 && f.junctions.length > 0, `${el}: energy has somewhere to go`);
  }
});

test("the stage curves are continuous and bounded", () => {
  assert.equal(rush(0.5), 0);
  assert.equal(rush(1), 1);
  assert.equal(drawn(0.2, 0.4, 0.1), 0);
  assert.ok(Math.abs(drawn(0.2, 0.4, 0.3) - 0.5) < 1e-9);
  assert.equal(drawn(0.2, 0.4, 0.9), 1);
});
