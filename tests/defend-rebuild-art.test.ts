import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rebuildBricks, rebuildProgress, rebuildShowing, scaffoldPixels, trackRebuilds } from '../src/defend/rebuild-art.ts';
import { collectHealthbars } from '../src/defend/healthbars.ts';
import { ART } from '../src/defend/art-scale.ts';

/** A fallen 2×2 tower on cells 0, 1, 10, 11 and one mason. */
function world() {
  const tower = { id: 0, kind: 'archerTower', cells: [0, 1, 10, 11], rect: { x: 0, y: 0, w: 2, h: 2 } };
  const owner = new Int32Array(100).fill(-1);
  for (const c of tower.cells) owner[c] = 0;
  const mason = { id: 1, hp: 5, maxHp: 5, x: 0, y: 0, state: 'toJob', job: 0, work: 0 };
  const sim: any = {
    time: 0, enemies: [], soldiers: [], civilians: [mason], hp: [0], maxHp: [100], built: new Int32Array([0]),
    map: { buildings: [tower], owner }, towerCooldowns: new Map(),
    intact: () => sim.built[0] === tower.cells.length, ownsBuilding: () => true,
  };
  return { sim, tower, mason };
}

test('a rebuild starts when a mason sets to work, not before', () => {
  const { sim, mason } = world();
  trackRebuilds(sim);
  assert.equal(rebuildShowing(sim, 0), false);
  sim.time = .1; mason.state = 'working';
  trackRebuilds(sim);
  assert.equal(rebuildShowing(sim, 0), true);
  assert.equal(rebuildBricks(sim, 0), 0);
});

test('a brick is laid as the work passes each quarter, the last as the building stands', () => {
  const { sim, tower, mason } = world();
  mason.state = 'working';
  const at = (t: number, built: number, work: number) => { sim.time = t; sim.built[0] = built; mason.work = work; trackRebuilds(sim); };
  at(.1, 0, .2); assert.equal(rebuildBricks(sim, 0), 0);
  at(.2, 1, .05); assert.equal(rebuildProgress(sim, tower as any), .3); assert.equal(rebuildBricks(sim, 0), 1);
  at(.3, 3, .2); assert.equal(rebuildBricks(sim, 0), 3, 'the last brick waits for the building');
  at(.4, 4, 0); assert.equal(rebuildBricks(sim, 0), 4);
  assert.equal(collectHealthbars(sim, 'always', 32), 1, 'only the mason: the yellow bar stands in for the health bar');
  at(3, 4, 0);
  assert.equal(rebuildShowing(sim, 0), false, 'the finished bar fades away');
  assert.equal(collectHealthbars(sim, 'always', 32), 2);
});

test('walls and the keep have no scaffolding', () => {
  const { sim, mason } = world();
  sim.map.buildings[0].kind = 'wall'; mason.state = 'working';
  sim.time = .1; trackRebuilds(sim);
  assert.equal(rebuildShowing(sim, 0), false);
});

test('scaffolding fits its lot, rising above it in Angle view, without baked outlines', () => {
  for (const [w, h] of [[1, 1], [2, 2], [2, 3], [4, 2]]) for (const rise of [0, 8]) {
    const px = scaffoldPixels(w, h, rise);
    assert.equal(px.length, w * ART * (h * ART + rise));
    assert.ok(px.some(v => v), `${w}x${h} draws something`);
    assert.ok(px.some(v => !v), `${w}x${h} leaves gaps for the rubble`);
    assert.ok(px.every(v => !v || (v & 0xffffff) !== 0), 'no black pixels');
  }
});
