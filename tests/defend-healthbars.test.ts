import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR_PALETTES, barAlpha, buildingSide, collectHealthbars, soldierSide, edgeX, healthbarEnemies, HEALTHBAR_FADE, HEALTHBAR_HOLD } from '../src/defend/healthbars.ts';
import { ENEMIES, type EnemyKind } from '../src/defend/catalog.ts';
import { decodeSettings } from '../src/settings.ts';

const enemy = (kind: EnemyKind, id: number, hp = ENEMIES[kind].hp) => ({ kind, id, hp, maxHp: ENEMIES[kind].hp, cd: 0, x: 5, y: 5 });
const world = (enemies: any[], extra: any = {}) => ({
  time: 0, enemies, soldiers: [], civilians: [], map: { buildings: [] }, hp: [], maxHp: [],
  intact: () => true, ownsBuilding: () => true, towerCooldowns: new Map(), ...extra,
}) as any;

test('always shows every living enemy; never shows none', () => {
  const sim = world([enemy('orc', 1), enemy('roach', 2), { ...enemy('orc', 3), hp: 0 }, { ...enemy('orc', 4), leader: 1 }]);
  assert.deepEqual(healthbarEnemies(sim, 'always').map(e => e.id), [1, 2]);
  assert.deepEqual(healthbarEnemies(sim, 'never'), []);
});

test('attacking or taking damage shows a bar; healing alone does not', () => {
  const a = enemy('orc', 1), b = enemy('orc', 2), c = { ...enemy('orc', 3), hp: 10 };
  const sim = world([a, b, c]);
  assert.deepEqual(healthbarEnemies(sim, 'action'), [], 'nothing shows before a trigger');
  sim.time = 1; a.hp -= 5; b.cd = 1; c.hp = 20;
  assert.deepEqual(healthbarEnemies(sim, 'action').map(e => e.id), [1, 2]);
});

test('health changes show a bar, healing included; attacks alone do not', () => {
  const a = enemy('orc', 1), b = enemy('orc', 2), c = { ...enemy('orc', 3), hp: 10 };
  const sim = world([a, b, c]);
  healthbarEnemies(sim, 'change');
  sim.time = 1; a.hp -= 5; b.cd = 1; c.hp = 20;
  assert.deepEqual(healthbarEnemies(sim, 'change').map(e => e.id), [1, 3]);
});

test('a bar holds five seconds, fades over a quarter second, and pops back at once', () => {
  assert.equal(barAlpha(0, HEALTHBAR_HOLD - .01, 'action'), 1);
  assert.equal(barAlpha(0, HEALTHBAR_HOLD + HEALTHBAR_FADE / 2, 'action'), .5);
  assert.equal(barAlpha(0, HEALTHBAR_HOLD + HEALTHBAR_FADE, 'action'), 0);
  assert.equal(barAlpha(-Infinity, 0, 'always'), 1);
  const a = enemy('orc', 1), sim = world([a]);
  healthbarEnemies(sim, 'action');
  sim.time = 1; a.hp -= 1; assert.equal(healthbarEnemies(sim, 'action').length, 1);
  sim.time = 1 + HEALTHBAR_HOLD + HEALTHBAR_FADE + .01; assert.equal(healthbarEnemies(sim, 'action').length, 0);
  sim.time += .1; a.hp -= 1; assert.equal(healthbarEnemies(sim, 'action').length, 1);
});

test('units, troops and buildings all get bars; the keep, houses and walls do not', () => {
  const buildings = [{ id: 0, kind: 'keep' }, { id: 1, kind: 'house' }, { id: 2, kind: 'archerTower' }, { id: 3, kind: 'wall' }].map(b => ({ ...b, rect: { x: 2, y: 2, w: 1, h: 1 } }));
  const sim = world([], {
    soldiers: [{ id: 1, hp: 10, maxHp: 10, cd: 0, x: 3, y: 3 }], civilians: [{ id: 1, hp: 5, maxHp: 5, x: 4, y: 4 }],
    map: { buildings }, hp: [100, 100, 100, 100], maxHp: [100, 100, 100, 100],
  });
  assert.equal(collectHealthbars(sim, 'always', 32), 3);
  assert.equal(collectHealthbars(sim, 'action', 32), 0);
  sim.time = .5; sim.towerCooldowns.set(2, 1);
  assert.equal(collectHealthbars(sim, 'action', 32), 1, 'a tower that fires shows its bar');
});

test('the health edge walks brick by brick, skipping the mortar', () => {
  assert.equal(edgeX(0), 1);
  assert.equal(edgeX(.25), 5);
  assert.equal(edgeX(.125), 2.5);
  assert.equal(edgeX(1), 16);
});

test('the setting defaults to attacking or damage; the old toggle turned off becomes never', () => {
  assert.equal(decodeSettings({}).healthbars, 'action');
  assert.equal(decodeSettings({ showHealthbars: true }).healthbars, 'action');
  assert.equal(decodeSettings({ showHealthbars: false }).healthbars, 'never');
  assert.equal(decodeSettings({ showHealthbars: false, healthbars: 'always' }).healthbars, 'always');
  assert.equal(decodeSettings({ healthbars: 'sometimes' }).healthbars, 'action');
});

test('friendly bars are blue and enemy bars the keep red', () => {
  assert.equal(soldierSide({}), 'friend');
  assert.equal(soldierSide({ raidEnemy: true }), 'enemy');
  const b: any = { id: 7 };
  assert.equal(buildingSide({ ownsBuilding: () => true } as any, b), 'friend');
  assert.equal(buildingSide({ ownsBuilding: () => false } as any, b), 'enemy');
  assert.equal(BAR_PALETTES.enemy.face, '#a8452e');
  assert.notEqual(BAR_PALETTES.friend.face, BAR_PALETTES.enemy.face);
});
