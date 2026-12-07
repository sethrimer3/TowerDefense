// The streets' dirt (ground-art.ts): wheel ruts run down the streets proper,
// never across the house lots beside them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultLayout, fitLayout, placeCityTile } from "../src/defend/layout.ts";
import { CellType, generateCity } from "../src/defend/citygen.ts";
import { CELL_COUNT, CELLS_W } from "../src/defend/grid.ts";
import { ART } from "../src/defend/park-art.ts";
import { groundArt } from "../src/defend/ground-art.ts";

/** Little-endian RGBA of the ruts' colour (`ROAD.rut`). */
const RUT = (0xff << 24 | 0x3a << 16 | 0x49 << 8 | 0x58) >>> 0;

test("ruts wear into the streets and not the house lots", () => {
  let l = defaultLayout();
  const { tx, ty } = l.keep;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) l = placeCityTile(l, tx + dx, ty + dy) ?? l;
  const map = generateCity(fitLayout(l), 11), art = groundArt(map), W = CELLS_W * ART;
  let road = 0, house = 0;
  for (let i = 0; i < CELL_COUNT; i++) {
    const t = map.type[i];
    if (t !== CellType.ROAD && t !== CellType.HOUSE) continue;
    const cx = i % CELLS_W, cy = (i - cx) / CELLS_W;
    for (let y = 0; y < ART; y++)
      for (let x = 0; x < ART; x++)
        if (art.px[(cy * ART + y) * W + cx * ART + x] === RUT) t === CellType.ROAD ? road++ : house++;
  }
  assert.ok(road > 100, `ruts on the streets (${road})`);
  assert.equal(house, 0, "no ruts on the house lots");
});
