import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELLS_W, CELL_COUNT, ORTHO, SUB, cellIndex, cellX, cellY, tileKey } from '../src/defend/grid.ts';
import {
  defaultLayout,
  fitLayout,
  moveCityTile,
  moveKeep,
  moveStructure,
  placeCityTile,
  placeGate,
  placeStructure,
  placeStructureAt,
  moveStructureTo,
  arrange,
  QUARTER,
  QC,
  removeCityTile,
  type Layout,
} from '../src/defend/layout.ts';
import { CellType, generateCity } from '../src/defend/citygen.ts';
import { buildDifficultyWave, waveDifficulty, MAX_WAVE_ENEMIES } from '../src/defend/waves.ts';
import { ENEMIES, NO_BONUSES } from '../src/defend/catalog.ts';
/** Deployment ranges wide enough to leave the whole board open. */
const BOUNDLESS = { ...NO_BONUSES, deployRange: 100 };
import { DefendSim, buildWave } from '../src/defend/sim.ts';
import { RALLY_REACH } from '../src/defend/war-banner.ts';
import { stepArcher, stepSwordsman } from '../src/defend/troops.ts';
import { stepArrows } from '../src/defend/towers.ts';
import { stepBlazes, stepFireballs, stepMage } from '../src/defend/mages.ts';
import { charge, stepValkyrie } from '../src/defend/valkyries.ts';
import { chainBolt, stepDarkWizard } from '../src/defend/dark-wizards.ts';
import { BoltBuffer } from '../src/defend/dark-art.ts';
import { EditSession } from '../src/defend/edit-session.ts';
import { UPGRADES, purchasePrice, NEW_GAME_OWNED, STRUCTURES, footprint, stabLength, chainJump, wizardChain, turretChain, turretSpots, DARK_WIZARD } from '../src/defend/catalog.ts';
import { available, buyItem, buyUpgrade, decodeDefendSave, defaultDefendSave, startingLayout, startingWave, unlockWaves, waveReach } from '../src/defend/progress.ts';
import { difficultyLabel, wavePickerHTML } from '../src/defend/wave-picker.ts';

const zeroLevels = () => Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as any;

/** The keep plus a 3×3 block of city tiles around it. */
function squareCity(): Layout {
  let l = defaultLayout();
  const { tx, ty } = l.keep;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const next = placeCityTile(l, tx + dx, ty + dy);
    assert.ok(next, `city tile ${tx + dx},${ty + dy} should be placeable`);
    l = next;
  }
  return l;
}

function mapOf(l: Layout, seed = 3) {
  const fit = fitLayout(l);
  assert.ok(fit.ok);
  return generateCity(fit, seed);
}

test('city tiles may stand anywhere off the spawn row, apart from the city or not', () => {
  const l = defaultLayout();
  const { tx, ty } = l.keep;
  assert.ok(placeCityTile(l, tx + 1, ty));
  assert.ok(placeCityTile(l, tx + 1, ty + 1), 'diagonal');
  assert.ok(placeCityTile(l, tx + 3, ty), 'apart');
  assert.equal(placeCityTile(l, tx, ty), null, 'already city');
  assert.equal(placeCityTile(l, tx, 0), null, 'spawn row');
});

test('removing a city tile may split the city into districts', () => {
  let l = defaultLayout();
  const { tx, ty } = l.keep;
  l = placeCityTile(l, tx, ty - 1)!;
  l = placeCityTile(l, tx, ty - 2)!;
  assert.ok(removeCityTile(l, tx, ty - 1));
  assert.ok(removeCityTile(l, tx, ty - 2));
});

test('a city tile moves with everything on it, keeping uids, spots and gates', () => {
  let l = defaultLayout();
  const { tx, ty } = l.keep;
  l = placeCityTile(l, tx, ty - 1)!;
  l = placeGate(l, { tx, ty: ty - 1, side: 'n' })!;
  l = placeStructure(l, 'barracks', tx, ty - 1)!;
  l = placeStructure(l, 'archerTower', tx, ty - 1)!;
  assert.ok(l);
  const moved = moveCityTile(l, { tx, ty: ty - 1 }, { tx: tx - 3, ty: ty - 2 });
  assert.ok(moved, 'moves apart from the keep with its buildings');
  assert.deepEqual(moved!.cityTiles, [tileKey(tx - 3, ty - 2)]);
  assert.deepEqual(moved!.structures.map((s) => [s.uid, s.kind, s.tx, s.ty]), l.structures.map((s) => [s.uid, s.kind, tx - 3, ty - 2]));
  assert.deepEqual(moved!.gates, [{ tx: tx - 3, ty: ty - 2, side: 'n' }]);
  assert.ok(fitLayout(moved!).ok);
  assert.equal(moveCityTile(l, { tx, ty: ty - 1 }, { tx, ty }), null, 'not onto the keep');
  assert.equal(moveCityTile(l, { tx, ty: ty - 1 }, { tx, ty: 0 }), null, 'not onto the spawn row');
  assert.equal(moveCityTile(l, l.keep, { tx: tx - 3, ty }), null, "the keep's tile moves with the keep");
});

test('barracks need the city; towers may stand outside', () => {
  const l = squareCity();
  const { tx, ty } = l.keep;
  assert.equal(placeStructure(l, 'barracks', tx, ty - 3), null);
  assert.ok(placeStructure(l, 'archerTower', tx, ty - 3));
  assert.ok(placeStructure(l, 'watchTower', tx + 3, ty));
  assert.ok(placeStructure(l, 'barracks', tx - 1, ty - 1));
});

test('several structures can share a tile until it is full', () => {
  let l = squareCity();
  const { tx, ty } = l.keep;
  l = placeStructure(l, 'barracks', tx - 1, ty - 1)!;
  const withTower = placeStructure(l, 'archerTower', tx - 1, ty - 1);
  assert.ok(withTower, 'a 3×4 barracks and a 2×2 tower share a 7×7 tile');
  const fit = fitLayout(withTower!);
  assert.ok(fit.ok);
  // Structures never touch, so a street always fits between them.
  const [a, b] = fit.structures.filter((s) => s.tx === tx - 1 && s.ty === ty - 1).map((s) => s.rect);
  const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
  const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
  assert.ok(Math.max(gapX, gapY) >= 1);
  let full: Layout | null = withTower;
  let placed = 0;
  while (full && placed < 10) {
    const next = placeStructure(full, 'barracks', tx - 1, ty - 1);
    if (!next) break;
    full = next;
    placed++;
  }
  assert.ok(placed < 10, 'a tile eventually fills up');
});

test('the keep swaps with another city tile, or carries its own onto open ground', () => {
  const l = squareCity();
  const { tx, ty } = l.keep;
  const moved = moveKeep(l, tx + 1, ty);
  assert.ok(moved);
  assert.deepEqual(moved!.keep, { tx: tx + 1, ty });
  assert.ok(moved!.cityTiles.includes(tileKey(tx, ty)));
  const carried = moveKeep(l, tx + 3, ty);
  assert.deepEqual(carried?.keep, { tx: tx + 3, ty }, 'onto open ground it carries its tile');
  assert.ok(!carried!.cityTiles.includes(tileKey(tx, ty)), 'leaving no city tile behind');
});

test('the wall rings the city just outside its tiles', () => {
  const map = mapOf(squareCity());
  for (let i = 0; i < CELL_COUNT; i++) {
    if (map.wall[i]) assert.equal(map.city[i], 0, 'walls never sit inside a city tile');
  }
  // Every city cell on the boundary is sealed off from open ground by wall.
  const { tx, ty } = squareCity().keep;
  const x0 = (tx - 1) * SUB;
  const y0 = (ty - 1) * SUB;
  assert.equal(map.type[cellIndex(x0 - 1, y0 + 5)], CellType.WALL);
  assert.equal(map.type[cellIndex(x0 - 2, y0 + 5)], CellType.WALL);
  assert.equal(map.type[cellIndex(x0 - 3, y0 + 5)], CellType.OUT);
});

test('every house touches a street and every street reaches the keep', () => {
  let l = squareCity();
  const { tx, ty } = l.keep;
  l = placeStructure(l, 'barracks', tx - 1, ty - 1)!;
  l = placeStructure(l, 'archerTower', tx + 1, ty - 1)!;
  for (const seed of [1, 2, 3, 4, 5]) {
    const map = mapOf(l, seed);
    const road = (i: number) => map.type[i] === CellType.ROAD;
    const neighbours = (i: number) => {
      const x = i % CELLS_W, y = Math.floor(i / CELLS_W);
      return ORTHO.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < CELLS_W && ny < CELL_COUNT / CELLS_W).map(([nx, ny]) => cellIndex(nx, ny));
    };
    for (const b of map.buildings) {
      if (b.kind === 'wall') continue;
      assert.ok(b.cells.some((c) => neighbours(c).some(road)), `${b.kind} at ${b.rect.x},${b.rect.y} touches a road (seed ${seed})`);
    }
    const keep = map.buildings.find((b) => b.kind === 'keep')!;
    const seen = new Set<number>();
    const stack = keep.cells.flatMap(neighbours).filter(road);
    for (const s of stack) seen.add(s);
    while (stack.length) for (const n of neighbours(stack.pop()!)) if (road(n) && !seen.has(n)) (seen.add(n), stack.push(n));
    for (let i = 0; i < CELL_COUNT; i++) if (road(i)) assert.ok(seen.has(i), `road cell ${i} connects to the keep (seed ${seed})`);
  }
});

test('the same layout and seed always generate the same city', () => {
  const a = mapOf(squareCity(), 9);
  const b = mapOf(squareCity(), 9);
  assert.deepEqual([...a.type], [...b.type]);
});

test('area waves stay within their difficulty budget and keep fixed enemy HP', () => {
  let seed = 1;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let wave = 1; wave <= 180; wave++) {
    const enemies = buildWave(wave, rand);
    const spent = enemies.reduce((sum, k) => sum + ENEMIES[k].cost, 0);
    assert.ok(enemies.length > 0 && spent <= waveDifficulty(wave));
    assert.ok(enemies.reduce((sum, k) => sum + (ENEMIES[k].fortress ? 1 + ENEMIES[k].fortress!.turrets + ENEMIES[k].fortress!.legs + ENEMIES[k].fortress!.armor : (ENEMIES[k].chainLength ?? (1 + (ENEMIES[k].splits?.count ?? 0)))), 0) <= MAX_WAVE_ENEMIES);
  }
  const sim = new DefendSim(mapOf(defaultLayout()), zeroLevels(), 5);
  sim.wave = 1000;
  assert.equal((sim as any).newEnemy('roach', 5, 5).hp, ENEMIES.roach.hp);
});

test('waves terminate safely with impossible budgets and invalid inputs', () => {
  assert.equal(buildDifficultyWave(1e12, () => 0).length, MAX_WAVE_ENEMIES);
  assert.ok(buildDifficultyWave(1e12, () => 0).every(k => k === 'voidSparrow'));
  for (const wave of [0, -1, NaN, Infinity]) assert.deepEqual(buildWave(wave, () => 0), []);
  assert.equal(waveDifficulty(1e100), Number.MAX_SAFE_INTEGER);
  for (const roll of [NaN, Infinity, -1, 2]) {
    const enemies = buildDifficultyWave(53, () => roll);
    assert.equal(enemies.reduce((sum, k) => sum + ENEMIES[k].cost, 0), 53);
  }
  assert.deepEqual(buildDifficultyWave(Infinity, () => 0), []);
});

test('offspring cannot push a wave past its lifetime enemy cap', () => {
  const sim = new DefendSim(mapOf(defaultLayout()), zeroLevels(), 5);
  const mother = (sim as any).newEnemy('mother', 10.5, 2.5);
  mother.hp = 0;
  sim.enemies.push(mother);
  (sim as any).waveSpawned = MAX_WAVE_ENEMIES - 1;
  (sim as any).sweepAway();
  assert.equal(sim.enemies.length, 1);
  assert.equal((sim as any).waveSpawned, MAX_WAVE_ENEMIES);
  (sim as any).spawnEnemy('roach');
  assert.equal(sim.enemies.length, 1);
});

test('unspendable remainders and invalid costs safely stop spawning', () => {
  const costs = Object.values(ENEMIES).map(d => d.cost);
  try {
    for (const d of Object.values(ENEMIES)) d.cost = 4;
    assert.equal(buildDifficultyWave(53, () => 0).length, 13);
    for (const d of Object.values(ENEMIES)) d.cost = 0;
    assert.deepEqual(buildDifficultyWave(53, () => 0), []);
  } finally {
    Object.values(ENEMIES).forEach((d, i) => d.cost = costs[i]);
  }
});

test('waves release their randomized count within five seconds', () => {
  for (const wave of [1, 10, 100]) {
    const sim = new DefendSim(mapOf(defaultLayout()), zeroLevels(), 5);
    sim.wave = wave;
    sim.spawnQueue = buildWave(wave, sim.rand);
    const count = sim.spawnQueue.reduce((sum, k) => sum + (ENEMIES[k].fortress ? 1 + ENEMIES[k].fortress!.turrets + ENEMIES[k].fortress!.legs + ENEMIES[k].fortress!.armor : (ENEMIES[k].chainLength ?? 1)), 0);
    for (let i = 0; i < 151; i++) (sim as any).runWaves(1 / 30);
    assert.equal(sim.spawnQueue.length, 0);
    assert.equal(sim.enemies.length, count);
  }
});

test('dense crowd separation is deterministic, bounded and ignores dead enemies', () => {
  const make = () => {
    const sim = new DefendSim(mapOf(defaultLayout()), zeroLevels(), 9);
    for (let i = 0; i < 10000; i++) sim.enemies.push((sim as any).newEnemy('roach', 5 + i % 10 * .01, 5));
    (sim as any).indexEnemies();
    return sim;
  };
  const a = make(), b = make();
  const push = (a as any).separation(a.enemies[0]);
  assert.deepEqual(push, (b as any).separation(b.enemies[0]));
  assert.ok(push.every(Number.isFinite));
  assert.ok(Math.abs(push[0]) <= 8 * .45);
  for (const e of a.enemies) e.hp = 0;
  assert.deepEqual((a as any).separation(a.enemies[0]), [0, 0]);
});

test('an undefended city eventually falls, and enemies breach the wall to do it', () => {
  const sim = new DefendSim(mapOf(squareCity()), zeroLevels(), 5);
  let breached = false;
  while (!sim.lost && sim.time < 600) {
    sim.step(1 / 30);
    if (!breached) breached = sim.map.buildings.some((b) => b.kind === 'wall' && !sim.intact(b));
  }
  assert.ok(sim.lost, 'keep falls');
  assert.ok(breached, 'walls were breached');
});

test('barracks keep their garrison topped up', () => {
  let l = squareCity();
  l = placeStructure(l, 'barracks', l.keep.tx - 1, l.keep.ty - 1)!;
  const sim = new DefendSim(mapOf(l), zeroLevels(), 1);
  for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
  assert.equal(sim.soldiers.length, 2, 'two swordsmen at level 0');
  sim.soldiers[0].hp = 0;
  sim.step(1 / 30);
  assert.equal(sim.soldiers.length, 1);
  for (let i = 0; i < 30 * 6; i++) sim.step(1 / 30);
  assert.equal(sim.soldiers.length, 2, 'the fallen swordsman is replaced after the training time');
});

test('the war banner rallies every troop to it, and taken down lets them go', () => {
  let l = squareCity();
  const { tx, ty } = l.keep;
  l = placeStructure(l, 'barracks', tx - 1, ty - 1)!;
  l = placeStructure(l, 'archerBarracks', tx + 1, ty - 1)!;
  const sim = new DefendSim(mapOf(l), zeroLevels(), 1, BOUNDLESS);
  for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
  assert.ok(sim.soldiers.some((s) => s.kind === 'sword') && sim.soldiers.some((s) => s.kind === 'archer'));
  // The street farthest from the troops, across the city.
  const home = sim.soldiers[0];
  const far = sim.streets.reduce((a, b) => (dist2(b, home) > dist2(a, home) ? b : a));
  const at = { x: cellX(far) + 0.5, y: cellY(far) + 0.5 };
  const away = (s: { x: number; y: number }) => Math.hypot(s.x - at.x, s.y - at.y);
  assert.ok(sim.soldiers.every((s) => away(s) > 8), 'the banner starts well away from them');
  sim.plantBanner(at);
  for (let i = 0; i < 30 * 20; i++) sim.step(1 / 30);
  assert.ok(sim.soldiers.every((s) => away(s) < 3.5), `all gather round the banner: ${sim.soldiers.map((s) => away(s).toFixed(1))}`);
  // An enemy on the banner's ground is set upon.
  sim.enemies.push({ ...(sim as any).newEnemy('ogre', at.x + 3, at.y), });
  const foe = sim.enemies[sim.enemies.length - 1];
  for (let i = 0; i < 30 * 4 && foe.hp > 0; i++) sim.step(1 / 30);
  assert.ok(foe.hp < foe.maxHp, 'they fight what comes to the banner');
  sim.enemies.length = 0;
  sim.plantBanner(null);
  for (let i = 0; i < 30 * 15; i++) sim.step(1 / 30);
  const sword = sim.soldiers.find((s) => s.kind === 'sword')!;
  assert.ok(away(sword) > 5, 'with the banner down, swordsmen go home');
});

function dist2(i: number, p: { x: number; y: number }) {
  return (cellX(i) + 0.5 - p.x) ** 2 + (cellY(i) + 0.5 - p.y) ** 2;
}

test('civilians rebuild ruins one section at a time', () => {
  const layout = squareCity();
  const shop = placeStructure(layout, 'repairShop', layout.keep.tx + 1, layout.keep.ty)!;
  const sim = new DefendSim(mapOf(shop), zeroLevels(), 1);
  sim.breakT = 1e9;
  // The multi-cell house nearest the keep, where the civilians live.
  const centre = (b: { cells: number[] }) => [0, 1].map((k) => b.cells.reduce((s, c) => s + (k ? cellY(c) : cellX(c)), 0) / b.cells.length);
  const [kx, ky] = centre(sim.map.buildings.find((b) => b.kind === 'keep')!);
  const away = (b: { cells: number[] }) => { const [x, y] = centre(b); return (x - kx) * (x - kx) + (y - ky) * (y - ky); };
  const house = sim.map.buildings.filter((b) => b.kind === 'house' && b.cells.length >= 2).sort((a, b) => away(a) - away(b) || a.id - b.id)[0];
  sim.damageBuilding(house.id, 1e6);
  assert.equal(sim.intact(house), false);
  assert.ok(house.cells.every((c) => !sim.solid[c]), 'rubble is walkable');
  let partial = false;
  for (let i = 0; i < 30 * 60 && !sim.intact(house); i++) {
    sim.step(1 / 30);
    const built = house.cells.filter((c) => sim.solid[c]).length;
    if (built > 0 && built < house.cells.length) partial = true;
  }
  assert.ok(sim.intact(house), 'house fully rebuilt');
  assert.ok(partial, 'it came back piece by piece');
});

test('bombs and watch-tower marks hurt enemies', () => {
  const sim = new DefendSim(mapOf(squareCity()), zeroLevels(), 1);
  while (!sim.enemies.length) sim.step(1 / 30);
  const e = sim.enemies[0];
  const hp = e.hp;
  e.marked = true;
  sim.hurtEnemy(e, 1);
  assert.equal(e.hp, hp - 2, 'marked enemies take double damage');
  sim.dropBomb(e.x, e.y);
  assert.ok(e.hp <= 0);
});

test('shop: palette counts, purchases and upgrades use the wallet of mine metal', () => {
  const save = defaultDefendSave();
  assert.equal(available(save, 'cityTile'), NEW_GAME_OWNED.cityTile);
  const wallet = { copper: 100, silver: 100, gold: 100 };
  const price = purchasePrice('watchTower', save.owned.watchTower);
  assert.ok(buyItem(save, wallet, 'watchTower'));
  assert.equal(available(save, 'watchTower'), NEW_GAME_OWNED.watchTower + 1);
  assert.equal(wallet.copper, 100 - price.copper!);
  assert.ok(purchasePrice('watchTower', save.owned.watchTower).copper! > price.copper!, 'each extra costs more');
  assert.ok(buyUpgrade(save, wallet, 'barracksCapacity'));
  assert.equal(save.levels.barracksCapacity, 1);
  const broke = { copper: 0, silver: 0, gold: 0 };
  assert.equal(buyItem(save, broke, 'barracks'), false);
});

test('saves round-trip and reject tampered layouts', () => {
  const save = defaultDefendSave();
  save.layout = squareCity();
  save.owned.cityTile = 8;
  save.bestWave = 7;
  const back = decodeDefendSave(JSON.parse(JSON.stringify(save)));
  assert.deepEqual(back.layout, save.layout);
  assert.equal(back.bestWave, 7);
  const cheat = JSON.parse(JSON.stringify(save));
  cheat.layout.structures.push({ uid: 99, kind: 'barracks', tx: 1, ty: 1 });
  cheat.layout.nextUid = 100;
  assert.equal(decodeDefendSave(cheat).layout.structures.length, 0, 'unowned / illegal structures reset the layout');
  // Saves from the old tile-grid DEFEND fall back to a fresh city.
  assert.deepEqual(decodeDefendSave({ tiles: [], keep: { x: 4, y: 6 } }).layout, startingLayout());
});

test('city lights: a crow\'s nest lantern outside its tower, lanterns hung on houses', async () => {
  const { cityLights, roadStones } = await import('../src/defend/lighting.ts');
  let l = squareCity();
  l = placeStructure(l, 'archerTower', l.keep.tx, l.keep.ty - 3)!;
  const map = mapOf(l);
  const lights = cityLights(map);
  const archer = lights.find((x) => x.kind === 'archerTower')!;
  const tower = map.buildings[archer.owner].rect;
  // Hung outside the nest's south rail, so its glow never washes the nest's own outline.
  assert.ok(!archer.inside, 'the lantern is outside its tower');
  assert.ok(archer.y > tower.y + tower.h && archer.y < tower.y + tower.h + 0.2);
  assert.ok(archer.x > tower.x && archer.x < tower.x + tower.w);
  const lanterns = lights.filter((x) => x.kind === 'lantern' && map.buildings[x.owner].kind === 'house');
  assert.ok(lanterns.length >= 4);
  for (const a of lanterns) {
    assert.equal(map.buildings[a.owner].kind, 'house');
    for (const b of lanterns) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 5.5, 'lanterns are spread out');
  }
  assert.ok(roadStones(map).every((s) => map.type[cellIndex(Math.floor(s.x), Math.floor(s.y))] === CellType.ROAD));
});

test('weather: 30% rainy runs; night falls on every 10th (boss) wave', async () => {
  const { rollWeather, isBossWave, ambientFor, skyLabel } = await import('../src/defend/weather.ts');
  let rain = 0;
  const r = (await import('../src/defend/grid.ts')).rng(42);
  for (let i = 0; i < 20000; i++) rain += +rollWeather(r).rain;
  assert.ok(Math.abs(rain / 20000 - 0.3) < 0.02);
  assert.deepEqual([1, 9, 10, 11, 20, 30].map(isBossWave), [false, false, true, false, true, true]);
  // Night deepens the darkness smoothly.
  const day = ambientFor({ rain: false }, 0), dusk = ambientFor({ rain: false }, 0.5), night = ambientFor({ rain: false }, 1);
  assert.ok(day.alpha < dusk.alpha && dusk.alpha < night.alpha);
  assert.equal(skyLabel({ rain: true }, 1), 'Storm');
  assert.equal(skyLabel({ rain: false }, 0), 'Cloudy');
});

test('warlords appear by affordability rather than scheduled waves', () => {
  assert.ok(!buildDifficultyWave(99, () => .999).includes('warlord'));
  assert.ok(Array.from({ length: 200 }).some(() => buildDifficultyWave(100, Math.random).includes('warlord')));
});

test('struck buildings flash', () => {
  const sim = new DefendSim(mapOf(squareCity()), zeroLevels(), 1);
  const wall = sim.map.buildings.find((b) => b.kind === 'wall')!;
  sim.damageBuilding(wall.id, 1);
  assert.ok(sim.flash[wall.id] > 0);
  for (let i = 0; i < 10; i++) sim.step(1 / 30);
  assert.equal(sim.flash[wall.id], 0);
});

test('patrol routes: max level sends swordsmen after enemies anywhere in the city', () => {
  let l = squareCity();
  // Stretch the city so its far end is well beyond the base leash.
  for (let y = l.keep.ty + 2; y <= 12; y++) l = placeCityTile(l, l.keep.tx - 1, y) ?? l;
  l = placeStructure(l, 'barracks', l.keep.tx + 1, l.keep.ty - 1)!;
  const map = mapOf(l);
  const far = (lv: number) => {
    const levels = { ...zeroLevels(), soldierReach: lv };
    const sim = new DefendSim(map, levels, 1, BOUNDLESS);
    for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
    sim.enemies = [];
    sim.spawnQueue = [];
    // An enemy on a street at the far end of the city.
    let cell = -1;
    for (let i = CELL_COUNT - 1; i >= 0 && cell < 0; i--) if (map.city[i] && map.type[i] === CellType.ROAD) cell = i;
    const x = (cell % CELLS_W) + 0.5, y = Math.floor(cell / CELLS_W) + 0.5;
    sim.enemies.push({ id: 9999, kind: 'ogre', x, y, hp: 1e9, maxHp: 1e9, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 } as any);
    for (let i = 0; i < 30; i++) {
      (sim as any).indexEnemies();
      for (const s of sim.soldiers) stepSwordsman(sim, s, 1 / 30);
    }
    return sim.soldiers.some((s) => s.target === 9999);
  };
  assert.equal(far(0), false, 'base patrols stay near the barracks');
  assert.equal(far(4), true, 'citywide patrols hunt it down');
});

test('3× speed unlock is bought once and saved', async () => {
  const { buySpeed3 } = await import('../src/defend/progress.ts');
  const save = defaultDefendSave();
  const wallet = { gold: 0, copper: 100, silver: 0 };
  assert.ok(buySpeed3(save, wallet));
  assert.equal(buySpeed3(save, wallet), false);
  assert.equal(decodeDefendSave(JSON.parse(JSON.stringify(save))).speed3, true);
});

test('cannon towers lob shells that burst with splash damage', () => {
  let l = squareCity();
  l = placeStructure(l, 'cannonTower', l.keep.tx, l.keep.ty - 2)!;
  assert.ok(l, 'cannon towers can stand outside the walls');
  const sim = new DefendSim(mapOf(l), zeroLevels(), 1);
  const gun = sim.map.buildings.find((b) => b.kind === 'cannonTower')!;
  const gx = gun.rect.x + 1, gy = gun.rect.y + 1;
  const mk = (id: number, dx: number) => ({ id, kind: 'orc', x: gx + dx, y: gy - 5, hp: 1000, maxHp: 1000, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 }) as any;
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  sim.enemies = [mk(1, 0), mk(2, 0.8)];
  let shells = 0, scorched = false;
  for (let i = 0; i < 30 * 6; i++) {
    sim.step(1 / 30);
    shells = Math.max(shells, sim.shells.length);
    scorched ||= sim.scorches.length > 0;
    for (const e of sim.enemies) { e.x = gx + (e.id === 1 ? 0 : 0.8); e.y = gy - 5; }
  }
  assert.ok(shells > 0, 'a shell was fired');
  assert.ok(sim.enemies.every((e) => e.hp < 1000), 'both enemies caught in the splash');
  assert.ok(scorched, 'the blast leaves glowing cracks');
});

test('friendly fire: blasts hurt your own people until the Armory upgrade', () => {
  const blast = (levels: any) => {
    const sim = new DefendSim(mapOf(squareCity()), levels, 1);
    const civ = { id: 1, x: 10.5, y: 10.5, hp: 10, maxHp: 10, job: -1, state: 'toJob', work: 0, path: [], home: 0, thinkT: 0, flash: 0 } as any;
    sim.civilians = [civ];
    sim.dropBomb(10.5, 11);
    return civ.hp;
  };
  assert.ok(blast(zeroLevels()) < 10, 'bombs hurt civilians by default');
  assert.equal(blast({ ...zeroLevels(), bombSafe: 1 }), 10, 'Shaped charges spare them');
});

test('archer barracks: archers roam the streets and shoot what comes near', () => {
  let l = squareCity();
  l = placeStructure(l, 'archerBarracks', l.keep.tx - 1, l.keep.ty - 1)!;
  assert.ok(l, 'archer barracks fit in a city tile');
  assert.equal(placeStructure(l, 'archerBarracks', l.keep.tx, l.keep.ty - 3), null, 'but not outside the walls');
  const map = mapOf(l);
  const sim = new DefendSim(map, zeroLevels(), 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
  const archers = sim.soldiers.filter((s) => s.kind === 'archer');
  assert.equal(archers.length, 2, 'a full garrison of archers');
  const home = map.buildings.find((b) => b.kind === 'archerBarracks')!;
  const hc = { x: home.rect.x + 1.5, y: home.rect.y + 1.5 };
  assert.ok(archers.some((a) => Math.hypot(a.x - hc.x, a.y - hc.y) > 3), 'they wander off into the streets');
  // An enemy right beside an archer gets shot.
  const a = archers[0];
  const foe = { id: 777, kind: 'orc', x: a.x + 1, y: a.y, hp: 100, maxHp: 100, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 } as any;
  sim.enemies = [foe];
  for (let i = 0; i < 30 * 2; i++) {
    (sim as any).indexEnemies();
    stepArcher(sim, a, 1 / 30);
    stepArrows(sim, 1 / 30);
    foe.x = a.x + 1;
    foe.y = a.y;
  }
  assert.ok(foe.hp < 100, 'arrows land');
});

test('Mage Guild: fire mages hurl fireballs that burst and leave the ground burning', () => {
  let l = squareCity();
  l = placeStructure(l, 'mageGuild', l.keep.tx - 1, l.keep.ty - 1)!;
  assert.ok(l, 'a Mage Guild fits in a city tile');
  assert.equal(placeStructure(l, 'mageGuild', l.keep.tx, l.keep.ty - 3), null, 'but not outside the walls');
  const map = mapOf(l);
  const sim = new DefendSim(map, zeroLevels(), 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
  const mages = sim.soldiers.filter((s) => s.kind === 'mage');
  assert.equal(mages.length, 2, 'a full garrison of mages');
  const m = mages[0];
  const foe = (id: number, x: number, y: number, kind = 'ogre') =>
    ({ id, kind, x, y, hp: 1000, maxHp: 1000, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 }) as any;
  // Two enemies side by side: the fireball's burst hurts both, and a bat
  // overhead too; a civilian beside them is spared.
  const a = foe(1, m.x + 2, m.y), b = foe(2, m.x + 2.6, m.y), bat = foe(3, m.x + 2.3, m.y + 0.3, 'bat');
  sim.enemies = [a, b, bat];
  sim.civilians = [{ id: 9, x: m.x + 2.2, y: m.y, hp: 10, maxHp: 10, job: -1, state: 'home', work: 0, path: [], home: 0, thinkT: 99, flash: 0 }];
  m.cd = 0;
  (sim as any).indexEnemies();
  stepMage(sim, m, 1 / 30);
  assert.equal(sim.fireballs.length, 1, 'a fireball is thrown at the nearest');
  for (let i = 0; i < 30 && sim.fireballs.length; i++) stepFireballs(sim, 1 / 30);
  assert.equal(sim.fireballs.length, 0, 'it lands');
  assert.ok(a.hp < 1000 && b.hp < 1000 && bat.hp < 1000, 'the burst splashes everyone near');
  assert.equal(sim.civilians[0].hp, 10, 'and spares your own people');
  assert.equal(sim.blazes.length, 1, 'the ground is left burning');
  // The fire burns ground enemies standing in it, over time, but not fliers.
  const [ha, hBat] = [a.hp, bat.hp];
  a.flash = 0;
  for (let i = 0; i < 30; i++) {
    (sim as any).indexEnemies();
    stepBlazes(sim, 1 / 30);
  }
  assert.ok(ha - a.hp > 5, 'the flames burn what stands in them');
  assert.equal(bat.hp, hBat, 'fliers pass over the flames');
  assert.equal(a.flash, 0, 'a burn does not flash like a blow');
  for (let i = 0; i < 30 * 10; i++) stepBlazes(sim, 1 / 30);
  assert.equal(sim.blazes.length, 0, 'and the fire dies down');
});

test("Hunter's instinct sends archers toward enemies they can't see yet", () => {
  let l = squareCity();
  l = placeStructure(l, 'archerBarracks', l.keep.tx - 1, l.keep.ty - 1)!;
  const map = mapOf(l);
  const run = (hunt: number) => {
    const sim = new DefendSim(map, { ...zeroLevels(), archerHunt: hunt }, 3, BOUNDLESS);
    sim.spawnQueue = [];
    sim.breakT = 1e9;
    for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
    let cell = -1;
    for (let i = CELL_COUNT - 1; i >= 0 && cell < 0; i--) if (map.city[i] && map.type[i] === CellType.ROAD) cell = i;
    const foe = { id: 555, kind: 'ogre', x: (cell % CELLS_W) + 0.5, y: Math.floor(cell / CELLS_W) + 0.5, hp: 1e9, maxHp: 1e9, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 } as any;
    sim.enemies = [foe];
    const a = sim.soldiers.find((s) => s.kind === 'archer')!;
    a.thinkT = 0;
    a.path = [];
    (sim as any).indexEnemies();
    stepArcher(sim, a, 1 / 30);
    return a.target === 555;
  };
  assert.equal(run(0), false);
  assert.equal(run(1), true);
});

test('park fences: ringing each park, with a gate; trampled or blasted into fading splinters', async () => {
  const { parkFences, Fences } = await import('../src/defend/fences.ts');
  // A big city so there are plenty of parks.
  let l = defaultLayout();
  for (let y = 4; y <= 12; y++) for (let x = 1; x <= 7; x++) l = placeCityTile(l, x, y) ?? l;
  let map = mapOf(l, 1), sections = parkFences(map);
  for (let seed = 2; !sections.length && seed < 20; seed++) sections = parkFences((map = mapOf(l, seed)));
  assert.ok(sections.length > 0, 'some parks are fenced');
  for (const s of sections) {
    // Every section runs along a park cell on the park's edge.
    const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
    assert.ok([CellType.PARK, CellType.WATER].includes(map.type[cellIndex(Math.floor(mx), Math.floor(my))]));
  }
  // The rings close: sides meet end to end at every corner, and the only
  // loose ends are the two sides of a gate, one cell apart.
  const ends = new Map<string, number>();
  const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  for (const s of sections) for (const k of [key(s.x1, s.y1), key(s.x2, s.y2)]) ends.set(k, (ends.get(k) ?? 0) + 1);
  const loose = [...ends].filter(([, n]) => n === 1).map(([k]) => k.split(',').map((v) => Number(v) / 1000));
  assert.ok([...ends.values()].every((n) => n <= 2), 'no side overlaps another');
  for (const [x, y] of loose)
    assert.ok(loose.some(([u, v]) => Math.abs(Math.abs(u - x) + Math.abs(v - y) - 1) < 1e-6), 'a loose end faces its gate post');
  const fences = new Fences();
  fences.sync(map);
  const s = fences.sections[0];
  const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
  const fake: any = { time: 0, enemies: [{ kind: 'orc', x: mx, y: my }], soldiers: [], effects: [] };
  fences.update(fake);
  assert.equal(s.broken, true, 'an enemy walking across snaps it');
  assert.ok(fences.splinters.length >= 6, 'into splinters');
  // A blast breaks every section in reach.
  const t = fences.sections.find((x) => !x.broken)!;
  fake.enemies = [];
  fake.effects = [{ kind: 'boom', x: t.x1, y: t.y1, t: 0, r: 1.5, seed: 42 }];
  fake.time = 0.1;
  fences.update(fake);
  assert.equal(t.broken, true, 'blasts break fences too');
  // Splinters fade away within 10 seconds.
  fake.effects = [];
  for (let i = 1; i <= 120; i++) {
    fake.time = 0.1 + i * 0.1;
    fences.update(fake);
  }
  assert.equal(fences.splinters.length, 0);
});

test('a Mother splits into three broodlings when she dies, and they do not split again', () => {
  const sim = new DefendSim(mapOf(squareCity()), zeroLevels(), 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  // On open ground in the spawn lane, so all three land around her.
  const mother = { id: 1, kind: 'mother', x: 10.5, y: 2.5, hp: 1, maxHp: 1, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 } as any;
  sim.enemies = [mother];
  sim.hurtEnemy(mother, 5);
  sim.step(1 / 30);
  assert.equal(sim.slain.mother, 1);
  const brood = sim.enemies.filter((e) => e.kind === 'broodling');
  assert.equal(brood.length, 3, 'three broodlings hatch');
  assert.equal(sim.enemies.length, 3, 'and the Mother is gone');
  assert.equal(new Set(brood.map((e) => e.id)).size, 3);
  for (const e of brood) assert.ok(Math.hypot(e.x - 10.5, e.y - 2.5) < 1, 'close to where she fell');
  for (const e of brood) sim.hurtEnemy(e, 1e9);
  sim.step(1 / 30);
  assert.equal(sim.slain.broodling, 3);
  assert.equal(sim.enemies.length, 0, 'broodlings leave nothing behind');
});

test('Mothers appear by affordability; broodlings only hatch', () => {
  assert.ok(!buildDifficultyWave(9, () => .999).includes('mother'));
  const affordable = Object.values(ENEMIES).filter(d => !d.hatched && !d.scriptedOnly && d.cost <= 10);
  const motherRoll = (affordable.findIndex(d => d.kind === 'mother') + .5) / affordable.length;
  assert.deepEqual(buildDifficultyWave(10, () => motherRoll), ['mother']);
  assert.ok(!buildWave(100, () => .5).includes('broodling'));
});

test('every structure has a footprint of whole quarter tiles, which upgrades may change', () => {
  for (const kind of Object.keys(STRUCTURES) as (keyof typeof STRUCTURES)[])
    for (const compact of [false, true]) {
      const f = footprint(kind, compact);
      assert.ok(f.w % 2 === 0 && f.h % 2 === 0, `${kind} is whole quarters`);
      assert.ok(f.w <= 8 * f.span && f.h <= 8 * f.span, `${kind} fits its tile`);
    }
  assert.deepEqual([footprint('meleeGuild', false).w, footprint('meleeGuild', false).h], [4, 4], 'the guilds are 2 × 2 quarters');
  assert.deepEqual([footprint('rangedGuild', false).w, footprint('rangedGuild', false).h], [4, 4]);
  assert.deepEqual([footprint('musketHall', false).w, footprint('musketHall', false).h], [6, 4], 'the musket hall is 3 × 2');
  assert.deepEqual([footprint('mageGuild', false).w, footprint('mageGuild', false).h], [4, 6], 'the mage guild 2 × 3');
  assert.deepEqual([footprint('watchTower', false).w, footprint('watchTower', false).h], [2, 2], 'a tower one quarter');
  let l = squareCity();
  const { tx, ty } = l.keep;
  l = placeStructure(l, 'valkyriePalace', tx - 1, ty - 1)!;
  assert.ok(l, 'a palace fits a city tile');
  assert.equal(placeStructure(l, 'archerTower', tx - 1, ty - 1), null, 'and no other building fits beside it');
  assert.ok(placeStructure(l, 'monsterBait', tx - 1, ty - 1), 'though bait huddles right up to it');
  assert.equal(placeStructure(l, 'valkyriePalace', tx, ty - 3), null, 'it must be inside the city');
  const small = { ...l, compact: ['valkyriePalace' as const] };
  const fit = fitLayout(small);
  assert.ok(fit.ok);
  const palace = fit.structures.find((s) => s.kind === 'valkyriePalace')!;
  assert.equal(palace.rect.w * palace.rect.h, 24, 'folded, it stands on 2 × 3 quarters');
});

test('the player sets each structure on the quarter grid, a clear quarter between buildings', () => {
  let l = squareCity();
  const { tx, ty } = l.keep;
  const q0 = { qx: (tx + 1) * QUARTER, qy: (ty + 1) * QUARTER };
  l = placeStructureAt(l, 'meleeGuild', q0)!;
  assert.ok(l, 'a guild in the top left of its tile');
  const guild = l.structures[0];
  assert.deepEqual([guild.tx, guild.ty, guild.qx, guild.qy], [tx + 1, ty + 1, q0.qx, q0.qy], 'exactly where it was set');
  const rect = (fitLayout(l) as any).structures.find((s: any) => s.uid === guild.uid).rect;
  assert.deepEqual(rect, { x: q0.qx * QC, y: q0.qy * QC, w: 4, h: 4 });
  assert.equal(placeStructureAt(l, 'watchTower', { qx: q0.qx + 2, qy: q0.qy }), null, 'not right beside it');
  assert.equal(placeStructureAt(l, 'watchTower', { qx: q0.qx + 2, qy: q0.qy + 2 }), null, 'nor corner to corner');
  assert.equal(placeStructureAt(l, 'watchTower', { qx: q0.qx + 1, qy: q0.qy + 1 }), null, 'nor on it');
  assert.ok(placeStructureAt(l, 'watchTower', { qx: q0.qx + 3, qy: q0.qy + 3 }), 'a clear quarter between them is enough');
  assert.ok(placeStructureAt(l, 'monsterBait', { qx: q0.qx + 2, qy: q0.qy }), 'bait may stand right beside it');
  assert.equal(placeStructureAt(l, 'musketHall', { qx: q0.qx + 2, qy: q0.qy + 2 }), null, 'a footprint stays inside its tile');
  // Moving keeps its uid and goes exactly where it is set.
  const moved = moveStructureTo(l, guild.uid, { qx: q0.qx + 2, qy: q0.qy + 2 })!;
  assert.ok(moved);
  assert.deepEqual(moved.structures.map((s) => [s.uid, s.qx, s.qy]), [[guild.uid, q0.qx + 2, q0.qy + 2]]);
  assert.equal(moveStructureTo(l, guild.uid, { qx: q0.qx + 3, qy: q0.qy }), null, 'not hanging off its tile');
});

test('a tile takes a structure whenever any arrangement of what is there lets it', () => {
  // Four towers fill an open tile's corners only if set out just so;
  // placing them one by one on the tile always finds that arrangement.
  for (let start = 1; start < 30; start++) {
    let l = squareCity();
    l.nextUid = start;
    const { tx, ty } = l.keep;
    for (let n = 0; n < 4; n++) {
      const next = placeStructure(l, 'archerTower', tx, ty - 3);
      assert.ok(next, `tower ${n + 1} fits (from uid ${start})`);
      l = next!;
    }
    assert.equal(placeStructure(l, 'archerTower', tx, ty - 3), null, 'a fifth never does');
    const set = arrange(l, l.structures.map((s) => s.uid));
    assert.ok(set && fitLayout(set).ok, 'and setting them out afresh finds an arrangement');
  }
});

test('old saves load with their buildings set out on their tiles, returning what no longer fits', () => {
  const save = defaultDefendSave();
  let l = squareCity();
  const { tx, ty } = l.keep;
  l = placeStructure(l, 'barracks', tx - 1, ty - 1)!;
  l = placeStructure(l, 'archerTower', tx + 1, ty - 1)!;
  save.layout = l;
  save.owned.cityTile = 8;
  save.owned.barracks = 1;
  save.owned.archerTower = 1;
  save.owned.valkyriePalace = 1;
  // A save from before quarter spots: a random spot, and a palace sharing a
  // tile with the barracks (now too full).
  const old = JSON.parse(JSON.stringify(save));
  for (const s of old.layout.structures) { delete s.qx; delete s.qy; s.spot = 12345; }
  old.layout.rolls = 3;
  delete old.layout.compact;
  old.layout.structures.push({ uid: old.layout.nextUid++, kind: 'valkyriePalace', tx: tx - 1, ty: ty - 1, spot: 1 });
  const back = decodeDefendSave(old);
  assert.equal(back.layout.cityTiles.length, 8, 'the city is kept');
  assert.deepEqual(back.layout.structures.map((s) => s.kind), ['barracks', 'archerTower'], 'what no longer fits goes back to the palette');
  assert.ok(fitLayout(back.layout).ok, 'and the rest fits');
  assert.ok(back.layout.structures.every((s) => Math.floor(s.qx / QUARTER) === s.tx && Math.floor(s.qy / QUARTER) === s.ty), 'each on its own tile');
  assert.equal(available(back, 'valkyriePalace'), 1);
  // Buying Folded halls shrinks the palaces: those on the board change size,
  // so they go back to the palette to be placed again.
  const s2 = decodeDefendSave(JSON.parse(JSON.stringify(save)));
  s2.owned.valkyriePalace = 1;
  s2.layout = placeStructure(s2.layout, 'valkyriePalace', tx - 1, ty)!;
  assert.ok(buyUpgrade(s2, { gold: 0, copper: 0, silver: 0, free: true }, 'palaceCompact'));
  assert.deepEqual(s2.layout.compact, ['valkyriePalace']);
  assert.ok(!s2.layout.structures.some((s) => s.kind === 'valkyriePalace'), 'the palace waits in the palette');
  assert.equal(decodeDefendSave(JSON.parse(JSON.stringify(s2))).layout.compact[0], 'valkyriePalace', 'and stays so on loading');
});

test('Valkyrie palace: valkyries charge-stab every enemy in a line, stop at walls, and are untouchable after', () => {
  let l = squareCity();
  l = placeStructure(l, 'valkyriePalace', l.keep.tx - 1, l.keep.ty - 1)!;
  const sim = new DefendSim(mapOf(l), zeroLevels(), 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  for (let i = 0; i < 30 * 12; i++) sim.step(1 / 30);
  const valks = sim.soldiers.filter((s) => s.kind === 'valkyrie');
  assert.equal(valks.length, 2, 'a full garrison of valkyries');
  const v = valks[0];
  const foe = (id: number, x: number, y: number, kind = 'ogre') =>
    ({ id, kind, x, y, hp: 1000, maxHp: 1000, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 }) as any;
  // Put her on an open street with room to her east.
  const reach = stabLength(0);
  const open = sim.streets.find((i) => {
    for (let d = 0; d <= reach + 1; d += 0.25) if (sim.solid[cellIndex(Math.floor(cellX(i) + 0.5 + d), cellY(i))]) return false;
    return true;
  });
  assert.ok(open !== undefined, 'a straight street to charge down');
  v.x = cellX(open!) + 0.5;
  v.y = cellY(open!) + 0.5;
  const near = foe(1, v.x + 1, v.y), far = foe(2, v.x + 2.2, v.y + 0.1), aside = foe(3, v.x + 1.5, v.y + 2);
  sim.enemies = [near, far, aside];
  v.cd = 0;
  (sim as any).indexEnemies();
  const x0 = v.x;
  stepValkyrie(sim, v, 1 / 30);
  assert.ok(near.hp < 1000 && far.hp < 1000, 'the stab runs through everything in the line');
  assert.equal(aside.hp, 1000, 'but nothing beside it');
  assert.ok(Math.abs(v.x - x0 - reach) < 1e-9, 'she charges her whole reach down the line');
  assert.equal(sim.stabs.length, 1, 'leaving a streak');
  assert.equal(v.guard, 1, 'and nothing can hurt her for a second');
  // An ogre beside her can't hurt her while she is guarded, then can.
  const ogre = foe(4, v.x + 0.3, v.y);
  sim.enemies = [ogre];
  sim.soldiers = [v];
  const hp = v.hp;
  for (let i = 0; i < 15; i++) sim.step(1 / 30);
  assert.equal(v.hp, hp, 'untouchable just after a charge');
  for (let i = 0; i < 45; i++) sim.step(1 / 30);
  assert.ok(v.hp < hp, 'then she can be hurt again');
  // Toward the wall she stops at the last open spot before it.
  const west = sim.map.city.findIndex((c, i) => c === 1 && sim.map.wall[i - 1] === 1 && !sim.solid[i]);
  v.x = cellX(west) + 0.5;
  v.y = cellY(west) + 0.5;
  v.cd = 0;
  charge(sim, v, foe(5, v.x - 3, v.y), reach);
  assert.ok(v.x > cellX(west) - 0.5 && v.x <= cellX(west) + 0.5, 'the wall stops her charge');
});

/** The keep in a 3 × 3 square, with a 2 × 2 block of city tiles above and
 * left of it (the square's top left tile and the three above and beside). */
function darkCity(): Layout {
  let l = squareCity();
  const { tx, ty } = l.keep;
  for (const [dx, dy] of [[-1, -2], [-2, -2], [-2, -1]]) l = placeCityTile(l, tx + dx, ty + dy)!;
  return l;
}

test('the dark wizard keep fills a 2 × 2 block of city tiles, or one tile folded', () => {
  let l = darkCity();
  const { tx, ty } = l.keep;
  assert.equal(footprint('darkKeep', false).span, 2);
  assert.equal(placeStructure(l, 'darkKeep', tx - 1, ty - 1), null, 'not over the keep');
  assert.equal(placeStructure(l, 'darkKeep', tx - 1, ty - 3), null, 'not half outside the city');
  const placed = placeStructure(l, 'darkKeep', tx - 2, ty - 2);
  assert.ok(placed, 'on a block of four city tiles');
  l = placed;
  const fit = fitLayout(l);
  assert.ok(fit.ok);
  const keep = fit.structures.find((s) => s.kind === 'darkKeep')!;
  assert.deepEqual([keep.rect.w, keep.rect.h], [12, 12], 'a vast 12 × 12 keep');
  assert.ok(keep.rect.x >= (tx - 2) * SUB && keep.rect.x + 12 <= tx * SUB && keep.rect.y >= (ty - 2) * SUB && keep.rect.y + 12 <= ty * SUB, 'inside its block');
  const kq = l.structures.find((s) => s.kind === 'darkKeep')!;
  for (let qy = (ty - 2) * QUARTER; qy < ty * QUARTER; qy++)
    for (let qx = (tx - 2) * QUARTER; qx < tx * QUARTER; qx++) {
      const near = qx >= kq.qx - 1 && qx <= kq.qx + 6 && qy >= kq.qy - 1 && qy <= kq.qy + 6;
      if (near) assert.equal(placeStructureAt(l, 'archerTower', { qx, qy }), null, `nothing stands on it or right beside it (${qx},${qy})`);
    }
  assert.equal(moveKeep(l, tx - 1, ty - 1), null, 'the keep can\'t move under it');
  assert.deepEqual(removeCityTile(l, tx - 2, ty - 2)?.returned, ['darkKeep'], 'taking away any tile it stands on returns it');
  // Two blocks that overlap on a tile neither stands on still clash.
  let wide = darkCity();
  for (const [dx, dy] of [[-3, -2], [-3, -3], [-2, -3], [-1, -3]]) wide = placeCityTile(wide, tx + dx, ty + dy)!;
  wide = placeStructure(wide, 'darkKeep', tx - 2, ty - 2)!;
  assert.equal(placeStructure(wide, 'darkKeep', tx - 3, ty - 3), null, 'two dark keeps can\'t share a tile');
  const city = generateCity(fit, 3);
  const b = city.buildings.find((b) => b.kind === 'darkKeep')!;
  assert.ok(city.city[b.cells[0]], 'it stands in the city');
  // Folded, it fits a single tile.
  const folded = placeStructure({ ...darkCity(), compact: ['darkKeep'] }, 'darkKeep', tx + 1, ty + 1);
  assert.ok(folded, 'folded, a single tile takes it');
  const f2 = fitLayout(folded);
  assert.ok(f2.ok && f2.structures.find((s) => s.kind === 'darkKeep')!.rect.w === 6);
});

test('dragging the dark keep shows its footprint centred under the pointer, inside a 2 × 2 block', () => {
  const l = darkCity();
  const { tx, ty } = l.keep;
  const edit = new EditSession({ from: 'palette', item: 'darkKeep' }, l);
  assert.equal(edit.span, 2);
  // The pointer at the corner where the block's four tiles meet centres it there.
  edit.hover({ cellX: (tx - 1) * SUB, cellY: (ty - 1) * SUB, overBoard: true, overPalette: false });
  const o = edit.overlay()!;
  assert.deepEqual(o.quarters, { rect: { x: (tx - 1) * SUB - 6, y: (ty - 1) * SUB - 6, w: 12, h: 12 }, fits: true, clear: true }, 'its 6 × 6 quarters');
  assert.ok(o.ghost && o.ghost.rect.w === 12, 'with the keep\'s outline in it');
  edit.hover({ cellX: (tx + 1) * SUB, cellY: (ty + 1) * SUB, overBoard: true, overPalette: false });
  assert.equal(edit.overlay()!.ghost, null, 'a spot that won\'t take it shows no ghost');
  assert.match(edit.release({ cellX: (tx + 1) * SUB, cellY: (ty + 1) * SUB, overBoard: true, overPalette: false }).message as string, /2 × 2 block|standing|clear|wall/);
  const folded = new EditSession({ from: 'palette', item: 'darkKeep' }, { ...l, compact: ['darkKeep'] });
  assert.equal(folded.span, 1, 'folded, it is carried like any one-tile building');
});

/** An enemy for the lightning tests. */
const foeAt = (id: number, x: number, y: number) =>
  ({ id, kind: 'orc', x, y, hp: 1000, maxHp: 1000, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 }) as any;

function darkSim(levels = zeroLevels()) {
  let l = darkCity();
  l = placeStructure(l, 'darkKeep', l.keep.tx - 2, l.keep.ty - 2)!;
  const sim = new DefendSim(mapOf(l), levels, 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  return sim;
}

test('black lightning leaps between enemies packed close, up to its chain\'s length', () => {
  const sim = darkSim();
  const jump = chainJump(0);
  // A line of enemies just within a leap of each other, then a gap.
  const line = Array.from({ length: 8 }, (_, i) => foeAt(i + 1, 30 + i * (jump - 0.05), 4));
  const beyond = foeAt(99, 30 + 7 * (jump - 0.05) + jump + 0.2, 4);
  sim.enemies = [...line, beyond];
  (sim as any).indexEnemies();
  const bolt = chainBolt(sim, { x: 29, y: 4 }, line[0], 10, 50, jump);
  assert.ok(line.every((e) => e.hp === 990), 'every enemy in the packed line is struck');
  assert.equal(beyond.hp, 1000, 'one too far away is not');
  assert.equal(bolt.pts.length, 2 + line.length * 2, 'the bolt runs through each');
  sim.enemies.forEach((e: any) => (e.hp = 1000));
  chainBolt(sim, { x: 29, y: 4 }, line[0], 10, 3, jump);
  assert.equal(line.filter((e) => e.hp < 1000).length, 3, 'a short chain stops at its length');
  assert.equal(wizardChain(0), 50);
  assert.equal(wizardChain(20), 250, 'Conduit of night takes the wizard\'s chain to 250');
  assert.equal(turretChain(0), 5);
  assert.ok(chainJump(5) > chainJump(0), 'Arc span lengthens the leaps');
});

test('the dark keep\'s corner turrets fire, and it summons one dark wizard who chains through a crowd', () => {
  const sim = darkSim();
  const keep = sim.map.buildings.find((b) => b.kind === 'darkKeep')!;
  const spots = turretSpots(keep.rect);
  assert.equal(spots.length, 4);
  // A crowd beside one turret, outside the keep, on open ground where the
  // crowd can spread its packed bodies within a leap of each other.
  const s = spots[0];
  sim.enemies = Array.from({ length: 12 }, (_, i) => foeAt(i + 1, s.x - 2 - (i % 4) * 0.4, s.y - 5 - (i >> 2) * 0.4));
  sim.step(1 / 30);
  // (The keep may already have trained its wizard, whose bolts chain
  // further; a turret's bolt leaves from half a cell over its spot.)
  const fromTurret = sim.bolts.filter((b) => spots.some((t) => Math.abs(t.x - b.pts[0]) < 0.01 && Math.abs(t.y - 0.5 - b.pts[1]) < 0.01));
  assert.ok(fromTurret.length >= 1, 'a turret looses a bolt');
  assert.ok(fromTurret.every((b) => b.pts.length / 2 - 1 <= turretChain(0)), 'chaining at most five');
  assert.ok(sim.enemies.filter((e) => e.hp < 1000).length >= 2, 'through more than one enemy');
  // Clear the board and let the keep summon its wizard: only ever one.
  sim.enemies = [];
  for (let i = 0; i < 30 * 60; i++) sim.step(1 / 30);
  const wizards = sim.soldiers.filter((u) => u.kind === 'darkWizard');
  assert.equal(wizards.length, 1, 'one dark wizard');
  const w = wizards[0];
  // A packed crowd of 80 within his reach: his bolt chains through 50.
  const open = sim.streets.find((i) => !sim.solid[i] && Math.abs(cellX(i) + 0.5 - (keep.rect.x + 6)) > 8)!;
  w.x = cellX(open) + 0.5;
  w.y = cellY(open) + 0.5;
  sim.enemies = Array.from({ length: 80 }, (_, i) => foeAt(100 + i, w.x + 2 + (i % 10) * 0.3, w.y + Math.floor(i / 10) * 0.3));
  sim.bolts = [];
  w.cd = 0;
  (sim as any).indexEnemies();
  stepDarkWizard(sim, w, 1 / 30);
  assert.equal(sim.bolts.length, 1);
  assert.equal(sim.enemies.filter((e) => e.hp < 1000).length, wizardChain(0), 'his bolt strikes fifty');
  assert.equal(w.cd, DARK_WIZARD.cooldown);
});

test('the bolt buffer draws a black core in a crimson glow, and clears it after', () => {
  const buf = new BoltBuffer();
  const bolt = { pts: [10, 10, 11, 10.5, 12, 10], from: [0, 1], t: 0.1, life: 0.32, seed: 7 };
  const box = buf.raster([bolt]);
  assert.ok(box, 'something drew');
  const drawn = [...buf.rgba].filter((v) => v);
  const core = 0xff070205; // 0x050207 as little-endian RGBA
  assert.ok(drawn.includes(core), 'a black core');
  assert.ok(drawn.filter((v) => (v & 0xff) > 0x50 && ((v >> 8) & 0xff) < 0x40).length > drawn.length / 3, 'mostly crimson glow round it');
  assert.ok(box!.x0 >= 10 * 8 - 8 && box!.x1 <= 12 * 8 + 8, 'only round the bolt');
  // A long chain of hundreds of links draws without fuss.
  const pts = [5, 5];
  for (let i = 0; i < 250; i++) pts.push(5 + (i % 25) * 0.6, 5 + Math.floor(i / 25) * 0.6);
  assert.ok(buf.raster([{ pts, from: Array.from({ length: 250 }, (_, i) => i), t: 0.02, life: 0.32, seed: 3 }]));
  assert.equal(buf.raster([]) !== null, true, 'clearing reports the box it cleared');
  assert.ok(buf.rgba.every((v) => v === 0), 'and leaves nothing behind');
  assert.equal(buf.raster([]), null, 'then nothing changes');
});

test('monster bait: every enemy goes for the nearest stack before the keep', () => {
  let l = squareCity();
  const { tx, ty } = l.keep;
  assert.deepEqual([STRUCTURES.monsterBait.w, STRUCTURES.monsterBait.h], [2, 2], 'a quarter of a tile, like the watch tower');
  l = placeStructure(l, 'monsterBait', tx - 3, ty - 3)!;
  assert.ok(l, 'bait may stand outside the walls');
  l = placeStructure(l, 'monsterBait', tx + 3, ty - 3)!;
  const map = mapOf(l);
  const sim = new DefendSim(map, zeroLevels(), 1);
  sim.spawnQueue = [];
  sim.breakT = 1e9;
  sim.computeField();
  const [west, east] = sim.baits.sort((a, b) => a.rect.x - b.rect.x);
  for (const b of sim.baits) for (const c of b.cells) assert.equal(sim.baitField[c], 0, 'the bait field leads to every stack');
  const foe = (id: number, x: number, y: number, kind = 'orc') =>
    ({ id, kind, x, y, hp: 1e6, maxHp: 1e6, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 }) as any;
  const wc = { x: west.rect.x + 1, y: west.rect.y + 1 }, ec = { x: east.rect.x + 1, y: east.rect.y + 1 };
  // Each walks to the stack nearer it, and a bat flies to one too.
  sim.enemies = [foe(1, wc.x - 2, wc.y - 8), foe(2, ec.x + 2, ec.y - 8), foe(3, wc.x + 1, wc.y - 9, 'bat')];
  const keepHp = sim.keepHp();
  for (let i = 0; i < 30 * 20; i++) sim.step(1 / 30);
  assert.ok(sim.hp[west.id] < sim.maxHp[west.id], 'the west stack is set upon');
  assert.ok(sim.hp[east.id] < sim.maxHp[east.id], 'and so is the east one');
  assert.equal(sim.keepHp(), keepHp, 'the keep is left alone meanwhile');
  // Once both are down, they go on to the keep.
  sim.damageBuilding(west.id, 1e9);
  sim.damageBuilding(east.id, 1e9);
  assert.equal(sim.marchField(), sim.field);
  for (let i = 0; i < 30 * 60 && sim.keepHp() === keepHp; i++) sim.step(1 / 30);
  assert.ok(sim.keepHp() < keepHp, 'with the bait gone the keep is next');
});

test('monster bait: Restocking lets civilians rebuild a stack so many times; Powder kegs burst and burn', () => {
  let l = squareCity();
  l = placeStructure(l, 'monsterBait', l.keep.tx - 1, l.keep.ty - 1)!;
  l = placeStructure(l, 'repairShop', l.keep.tx + 1, l.keep.ty)!;
  const map = mapOf(l);
  const run = (levels: Record<string, number>) => {
    const sim = new DefendSim(map, { ...zeroLevels(), ...levels }, 1);
    sim.spawnQueue = [];
    sim.breakT = 1e9;
    return sim;
  };
  const rebuildAll = (sim: DefendSim) => {
    for (let i = 0; i < 30 * 120 && !sim.intact(sim.baits[0]); i++) sim.step(1 / 30);
    return sim.intact(sim.baits[0]);
  };
  const plain = run({});
  plain.damageBuilding(plain.baits[0].id, 1e9);
  assert.equal(rebuildAll(plain), false, 'without Restocking a fallen stack stays fallen');
  assert.equal(plain.blazes.length, 0, 'and without Powder kegs it just falls');

  const stocked = run({ baitRestock: 1 });
  stocked.damageBuilding(stocked.baits[0].id, 1e9);
  assert.equal(rebuildAll(stocked), true, 'one level of Restocking: civilians rebuild it once');
  stocked.damageBuilding(stocked.baits[0].id, 1e9);
  assert.equal(rebuildAll(stocked), false, 'but not twice');

  const kegs = run({ baitBlast: 2 });
  const b = kegs.baits[0], c = { x: b.rect.x + 1, y: b.rect.y + 1 };
  const near = { id: 1, kind: 'ogre', x: c.x + 1.2, y: c.y, hp: 1000, maxHp: 1000, cd: 99, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 99, marked: false, flash: 0 } as any;
  kegs.enemies = [near];
  kegs.civilians = [{ id: 9, x: c.x - 1.2, y: c.y, hp: 10, maxHp: 10, job: -1, state: 'home', work: 0, path: [], home: 0, thinkT: 99, flash: 0 }];
  kegs.damageBuilding(b.id, 1e9);
  assert.ok(near.hp < 1000, 'the kegs burst and hurt what is near');
  assert.equal(kegs.civilians[0].hp, 10, 'sparing your own people');
  assert.equal(kegs.blazes.length, 1, 'and the ground round it burns');
  const hp = near.hp;
  for (let i = 0; i < 30; i++) {
    (kegs as any).indexEnemies();
    stepBlazes(kegs, 1 / 30);
  }
  assert.ok(near.hp < hp, 'burning what stands in it');
});

test('the starting wave: within reach, opened 100 at a time by the dev option, saved, and started on', () => {
  const save = defaultDefendSave();
  assert.equal(waveReach(save), 1);
  save.startWave = 40;
  assert.equal(startingWave(save), 1, 'a wave out of reach starts on the furthest in reach');
  save.bestWave = 12;
  save.furthestWave = 13;
  assert.equal(startingWave(save), 12);
  assert.equal(unlockWaves(save), 112, '100 waves past the best');
  assert.equal(unlockWaves(save), 212, 'and 100 more past those');
  assert.equal(startingWave(save), 40);
  const back = decodeDefendSave(JSON.parse(JSON.stringify(save)));
  assert.equal(back.unlockedWave, 212);
  assert.equal(back.startWave, 40);
  assert.equal(decodeDefendSave({ ...save, startWave: 0, unlockedWave: -3 }).startWave, 12);
  assert.equal(decodeDefendSave({ startWave: 'x' }).unlockedWave, 0);

  const html = wavePickerHTML(save);
  assert.equal(html.match(/data-wave="/g)!.length, 212, 'a row for every wave in reach');
  assert.match(html, /data-wave="40" aria-pressed="true"/);
  assert.match(html, new RegExp(`Difficulty</small>${difficultyLabel(waveDifficulty(212))}`));
  assert.equal(difficultyLabel(950), '950');
  assert.equal(difficultyLabel(12_480), '12.4k');
  assert.equal(difficultyLabel(1_234_567), '1.2M');

  const sim = new DefendSim(mapOf(defaultLayout()), zeroLevels(), 5);
  sim.startAt(40);
  const events: { type: string; wave: number }[] = [];
  for (let i = 0; i < 90 && !events.some((e) => e.type === 'waveStart'); i++) { sim.update(1 / 30); events.push(...sim.events); sim.events.length = 0; }
  assert.deepEqual(events, [{ type: 'waveStart', wave: 40 }], 'the first wave is the chosen one, and the one before is not counted as cleared');
  assert.equal(sim.spawnQueue.length > 0, true);
});
