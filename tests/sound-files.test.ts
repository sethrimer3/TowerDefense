import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { blendLoop, RECORDED_PATHS, recordingUrl } from "../src/sound-files.ts";
import { reviewPlaybackRate } from "../src/sound-review.ts";

import { battleSoundEvents, reportGroundHit } from "../src/defend/battle-sound-events.ts";
import { CellType, generateCity } from "../src/defend/citygen.ts";
import { defaultLayout, fitLayout, placeCityTile, placeGate } from "../src/defend/layout.ts";
import { cellAt } from "../src/defend/pathing.ts";
import { defaultDefendSave } from "../src/defend/progress.ts";
import { DefendSim } from "../src/defend/sim.ts";

const ROOT = fileURLToPath(new URL("../public/assets/sounds/", import.meta.url));

test("every listed sound has its file, and every file is listed", () => {
  const listed = new Set(RECORDED_PATHS.map((p) => `${p}.ogg`));
  assert.equal(listed.size, RECORDED_PATHS.length, "each recording appears once");
  for (const path of RECORDED_PATHS) assert.ok(recordingUrl(path).endsWith(`/assets/sounds/${path}.ogg`));
  for (const path of listed) assert.ok(existsSync(join(ROOT, path)), `missing ${path}`);
  const files = readdirSync(ROOT, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.(?:mp3|ogg|wav)$/i.test(d.name))
    .map((d) => relative(ROOT, join(d.parentPath, d.name)).split(sep).join("/"));
  for (const f of files) assert.ok(listed.has(f), `unused ${f}`);
});

test("review samples can be pitched down and up around their original rate", () => {
  assert.equal(reviewPlaybackRate(0), 0.94);
  assert.equal(reviewPlaybackRate(0.5), 1);
  assert.equal(reviewPlaybackRate(1), 1.06);
});

test("a cross-faded loop runs from its end into its start without a jump", () => {
  // A wave whose pitch drifts, so its end doesn't line up with its start.
  const n = 5000, f = 400, src = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) src[i] = Math.sin((phase += 0.05 + i * 1e-6));
  const len = n - f, dst = src.slice(0, len);
  blendLoop(dst, src, len, f);
  const step = (a: number, b: number) => Math.abs(a - b);
  let worst = 0;
  for (let i = 1; i < len; i++) worst = Math.max(worst, step(dst[i], dst[i - 1]));
  // The wrap from the last sample to the first is no bigger than any other step.
  assert.ok(step(dst[0], dst[len - 1]) <= worst + 1e-3, `seam ${step(dst[0], dst[len - 1])} vs ${worst}`);
  // Past the fade, the loop is the recording untouched.
  assert.equal(dst[f + 10], src[f + 10]);
  // Without the blend the cut would jump.
  assert.ok(step(src[0], src[len - 1]) > worst * 2);
});

test("desert ground reports impact and grit, while a real skid reports one scrape", () => {
  const sim = new DefendSim(generateCity(fitLayout(defaultLayout()), 11), defaultDefendSave().levels, 11);
  const events = battleSoundEvents(sim);
  sim.wave = 21;
  reportGroundHit(sim, 1.5, 1.5);
  assert.deepEqual([...events], [["sandHit", 1], ["sandGrit", 1]]);

  events.clear();
  sim.wave = 81;
  const unit = { x: 1.5, y: 1.5 };
  sim.map.type[cellAt(unit.x, unit.y)] = CellType.WATER;
  sim.iceMotion.move(sim, unit, .15, 0, .05, true);
  for (let n = 0; n < 2; n++) {
    const [x, y] = sim.iceMotion.move(sim, unit, -.15, 0, .05, true);
    sim.iceMotion.slide(sim, unit, x, y, true);
  }
  assert.deepEqual([...events], [["iceSkid", 1]]);
});

test("a standing gate and the keep are heard at each blow, with one distinct half-health warning", () => {
  const start = defaultLayout(), { tx, ty } = start.keep;
  const layout = placeGate(placeCityTile(start, tx, ty - 1)!, { tx, ty: ty - 1, side: "n" })!;
  const sim = new DefendSim(generateCity(fitLayout(layout), 11), defaultDefendSave().levels, 11);
  const gate = sim.map.buildings.find((b) => b.kind === "gate")!;
  const events = battleSoundEvents(sim);
  for (const { id } of [gate, sim.keep]) {
    sim.damageBuilding(id, sim.maxHp[id] * .6);
    sim.damageBuilding(id, sim.maxHp[id] * .1);
  }
  assert.deepEqual([...events], [["houseHit", 2], ["gateTimberSplit", 1], ["wallHit", 2], ["masonryCrack", 1]]);
  events.clear();
  sim.damageBuilding(gate.id, sim.maxHp[gate.id]);
  assert.equal(events.size, 0);
});

test("rebuilding is heard as scaffolding going up and a final thump", () => {
  const sim = new DefendSim(generateCity(fitLayout(defaultLayout()), 11), defaultDefendSave().levels, 11);
  const b = sim.map.buildings.find((o) => o.kind === "house" && o.cells.length > 1)!;
  sim.damageBuilding(b.id, sim.maxHp[b.id]);
  const events = battleSoundEvents(sim);
  for (const cell of b.cells) sim.rebuildCell(cell);
  assert.deepEqual([...events], [["scaffold", 1], ["rebuilt", 1]]);
});
