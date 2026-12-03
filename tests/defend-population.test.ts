// DEFEND's population (src/defend/population.ts), the wave reward catalog
// (src/defend/wave-rewards.ts, payWave), the lonely keep's start, the gate a
// defense needs, the keep's move unlock, the save migration, and the
// welcome's presentation (victory card markup and festivities.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, defaults, SAVE_VERSION } from "../src/save.ts";
import { payWave } from "../src/progression.ts";
import {
  POPULATION, cityDensity, gateReady, keepMovable, keepPopulation, population, populationAllows, populationCapacity, populationCost, populationFits, populationUsed, settlement,
} from "../src/defend/population.ts";
import { LAST_REWARD_WAVE, WAVE_REWARDS, rewardLines } from "../src/defend/wave-rewards.ts";
import { KEEP_QUARTERS, NEW_GAME_OWNED } from "../src/defend/catalog.ts";
import { defaultDefendSave, placeStartingGate, setLayout, startingLayout } from "../src/defend/progress.ts";
import { cloneLayout, defaultLayout, fitLayout, placeCityTile, placeGate, placeStructure, removeStructure, type Layout } from "../src/defend/layout.ts";
import { EditSession, KEEP_LOCKED } from "../src/defend/edit-session.ts";
import { generateCity, CellType } from "../src/defend/citygen.ts";
import { CityLife } from "../src/defend/city-life.ts";
import { FESTIVITY, Festivities, type FestivitySim } from "../src/defend/festivities.ts";
import { victoryHTML } from "../src/defend/victory.ts";
import { SUB } from "../src/defend/grid.ts";
import { forgeOffer, startForge, settleForge } from "../src/forge-jobs.ts";

/** A city with `n` watch towers on tiles round the keep. */
function city(n: number): Layout {
  let l = startingLayout();
  const { tx, ty } = l.keep;
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]]) l = placeCityTile(l, tx + dx, ty + dy) ?? l;
  for (let i = 0; i < n; i++) {
    const next = [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [0, 0]].map(([dx, dy]) => placeStructure(l, "watchTower", tx + dx, ty + dy)).find(Boolean);
    assert.ok(next, `room for watch tower ${i + 1}`);
    l = next!;
  }
  return l;
}

test("a new game: a lonely keep in the same place for everyone, its gate in its wall, 5 of 20 housed", () => {
  const a = defaults(), b = defaults();
  assert.deepEqual(a.defend.layout.keep, b.defend.layout.keep, "the same founding spot");
  assert.deepEqual(a.defend.layout.keep, defaultLayout().keep);
  assert.equal(a.defend.layout.structures.length, 0, "no buildings placed");
  assert.equal(a.defend.layout.cityTiles.length, 0, "no city tiles placed");
  assert.equal(a.defend.layout.gates.length, 1, "the starting gate stands in the wall");
  assert.ok(gateReady(a.defend.layout));
  assert.deepEqual(population(a.defend), { used: 5, capacity: 20, free: 15 });
  assert.equal(populationCapacity({ bestWave: 0 }), POPULATION.start);
  assert.deepEqual(a.defend.owned, NEW_GAME_OWNED);
  assert.ok(NEW_GAME_OWNED.mine >= 1 && NEW_GAME_OWNED.library >= 1, "the Mine and the Library to found the economy with");
  assert.ok(NEW_GAME_OWNED.meleeGuild + NEW_GAME_OWNED.rangedGuild + NEW_GAME_OWNED.watchTower >= 3, "enough to hold the first wave");
  assert.ok(fitLayout(a.defend.layout).ok);
});

test("each placed building houses its cost; the palette, moves and take-ups cost nothing", () => {
  const d = defaultDefendSave();
  const three = city(3);
  assert.equal(populationUsed(three), keepPopulation(0) + 3 * populationCost("watchTower"));
  assert.equal(populationCost("watchTower"), 1, "ordinary buildings house one");
  assert.equal(populationCost("monsterBait"), 0);
  d.owned.watchTower = 10;
  setLayout(d, three);
  assert.equal(population(d).used, 8);
  // A move houses no more.
  const tower = three.structures[0];
  const moved = cloneLayout(three); moved.structures[0] = { ...tower, qx: tower.qx + 1 };
  assert.equal(populationUsed(moved), populationUsed(three));
  // Taking one up frees its share at once.
  const fewer = removeStructure(three, tower.uid);
  assert.equal(populationUsed(fewer), populationUsed(three) - 1);
  assert.ok(populationAllows(d, fewer));
});

test("placements past the room are refused; an older city over its room may stay and shrink", () => {
  const d = defaultDefendSave();
  d.owned.watchTower = 10;
  setLayout(d, city(4));
  // Room for 9 of the 20: no room left past 20.
  (POPULATION as { start: number }).start = 9;
  try {
    assert.equal(population(d).free, 0);
    assert.equal(populationFits(d, 1), false);
    assert.equal(populationAllows(d, city(5)), false, "a fifth tower would house 10 in room for 9");
    (POPULATION as { start: number }).start = 6;
    assert.equal(population(d).free, -3, "an old city over its room stands");
    assert.ok(populationAllows(d, city(3)), "and may shrink");
    assert.ok(populationAllows(d, d.layout), "or stay as it is");
    assert.equal(populationAllows(d, city(5)), false, "but never grow");
  } finally {
    (POPULATION as { start: number }).start = 20;
  }
});

test("Keep quarters: five Smithy ranks, one fewer housed a rank, never below none", () => {
  assert.equal(KEEP_QUARTERS.ranks, 5);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(keepPopulation), [5, 4, 3, 2, 1, 0]);
  assert.equal(keepPopulation(9), 0);
  assert.equal(keepPopulation(-3), 5);
  assert.equal(KEEP_QUARTERS.describe(5), "The keep houses 0 people");
  // Worked at the Smithy's forge like any Armory level: paid now, counted once done.
  const s = defaults();
  s.smithy.copper = 1000; s.smithy.silver = 100; s.smithy.gold = 100;
  const offer = forgeOffer(s, { kind: "quarters", id: "keepQuarters" });
  assert.deepEqual(offer.price, KEEP_QUARTERS.price(0));
  assert.ok(startForge(s, { kind: "quarters", id: "keepQuarters" }, "Ada", 1000));
  assert.equal(s.defend.keepQuarters ?? 0, 0);
  assert.equal(population(s.defend).used, 5);
  settleForge(s, 1000 + offer.seconds * 1000 + 1, new Set(["Ada"]));
  assert.equal(s.defend.keepQuarters, 1);
  assert.equal(population(s.defend).used, 4);
  assert.equal(decode(JSON.stringify(s)).defend.keepQuarters, 1, "saved");
});

test("every new best wave brings one more room, World 1 and beyond, never twice", () => {
  const s = defaults();
  for (let w = 1; w <= 25; w++) assert.equal(payWave(s, w).population, 1, `wave ${w}`);
  assert.equal(population(s.defend).capacity, 45);
  for (let w = 1; w <= 25; w++) assert.equal(payWave(s, w).population, 0, `replaying wave ${w}`);
  assert.equal(population(s.defend).capacity, 45);
});

test("the reward catalog: twenty packages, granted once, saved at once, nothing past wave 20", () => {
  assert.equal(LAST_REWARD_WAVE, 20);
  for (let w = 1; w <= 20; w++) assert.ok(rewardLines(WAVE_REWARDS[w]).length > 0, `wave ${w} has a package`);
  assert.equal(WAVE_REWARDS[21], undefined);
  const s = defaults(), before = { ...s.defend.owned };
  const one = payWave(s, 1);
  assert.deepEqual(one.rewards, rewardLines(WAVE_REWARDS[1]));
  for (const [item, n] of Object.entries(WAVE_REWARDS[1].items ?? {})) assert.equal(s.defend.owned[item as keyof typeof before], before[item as keyof typeof before] + n!);
  // A reload (the save round-tripped) and the same event again pay nothing.
  const reloaded = decode(JSON.stringify(s));
  assert.deepEqual(reloaded.defend.owned, s.defend.owned);
  assert.deepEqual(payWave(reloaded, 1).rewards, []);
  assert.deepEqual(payWave(s, 1).rewards, []);
  assert.deepEqual(reloaded.defend.owned, s.defend.owned);
  // Waves past 20 bring settlers only.
  for (let w = 2; w <= 20; w++) payWave(s, w);
  const knowledge = s.knowledge, owned = JSON.stringify(s.defend.owned);
  const late = payWave(s, 21);
  assert.equal(late.population, 1);
  assert.deepEqual(late.rewards, []);
  assert.equal(s.knowledge, knowledge);
  assert.equal(JSON.stringify(s.defend.owned), owned);
});

test("early packages favour buildings and tiles, later ones metal and Knowledge; only basic buildings", () => {
  const items = (from: number, to: number) => { let n = 0; for (let w = from; w <= to; w++) n += Object.values(WAVE_REWARDS[w].items ?? {}).reduce((a, b) => a + (b ?? 0), 0); return n; };
  const wealth = (from: number, to: number) => { let n = 0; for (let w = from; w <= to; w++) n += (WAVE_REWARDS[w].knowledge ?? 0) + Object.values(WAVE_REWARDS[w].metal ?? {}).reduce((a, b) => a + (b ?? 0), 0); return n; };
  assert.ok(items(1, 10) > items(11, 20));
  assert.ok(wealth(11, 20) > wealth(1, 10));
  const basic = new Set(["cityTile", "cityGate", "wallBlock", "wallSpikes", "wallBallista", "repairShop", "meleeGuild", "rangedGuild", "watchTower", "monsterBait"]);
  for (let w = 1; w <= 20; w++) for (const item of Object.keys(WAVE_REWARDS[w].items ?? {})) assert.ok(basic.has(item), `wave ${w} gives ${item}, which skips no upgrade tree`);
});

test("a defense needs a gate in the keep's settlement", () => {
  const l = defaultLayout();
  assert.equal(gateReady(l), false, "no gate");
  const gated = placeGate(l, { tx: l.keep.tx, ty: l.keep.ty, side: "s" })!;
  assert.ok(gateReady(gated));
  // A gate on a city tile apart from the keep's doesn't count.
  const apart = placeCityTile(l, l.keep.tx - 3, l.keep.ty)!;
  const far = placeGate(apart, { tx: l.keep.tx - 3, ty: l.keep.ty, side: "w" })!;
  assert.ok(far);
  assert.equal(settlement(far).size, 1);
  assert.equal(gateReady(far), false);
});

test("the keep stays put through World 1, then moves for good (World 1 again included)", () => {
  const d = defaultDefendSave();
  assert.equal(keepMovable(d), false);
  d.bestWave = 19;
  assert.equal(keepMovable(d), false);
  d.bestWave = 20;
  assert.ok(keepMovable(d), "World 1 cleared");
  d.startWave = 3;
  assert.ok(keepMovable(d), "back in World 1, still free");
  assert.ok(keepMovable({ bestWave: 5, furthestWave: 21 }), "World 2 reached");
  // A locked keep takes no tile and says why.
  const l = startingLayout(), map = generateCity(fitLayout(l) as never, 3);
  const k = map.buildings.find((b) => b.kind === "keep")!;
  const at = (x: number, y: number) => ({ cellX: x, cellY: y, overBoard: true, overPalette: false });
  const locked = EditSession.lift(map, l, k.rect.x + 1, k.rect.y + 1, true)!;
  assert.equal(locked.legal.size, 0);
  locked.hover(at(k.rect.x + 1, k.rect.y + 1));
  const drop = locked.release(at(k.rect.x + 1 - 2 * SUB, k.rect.y + 1));
  assert.deepEqual(drop, { kind: "build", layout: l, message: KEEP_LOCKED });
  const free = EditSession.lift(map, l, k.rect.x + 1, k.rect.y + 1, false)!;
  assert.ok(free.legal.size > 0);
});

test("an old save keeps its city, progress and inventory, and gets a gate; upgrade points are gone", () => {
  const s = defaults();
  s.defend.bestWave = 7;
  s.defend.furthestWave = 8;
  s.defend.owned.watchTower = 6;
  s.defend.layout = city(6);
  s.defend.layout.gates = [];
  s.defend.owned.cityGate = 0;
  s.defend.owned.cityTile = 8;
  const raw = { ...JSON.parse(JSON.stringify(s)), version: 9, upgradePoints: 7 };
  const back = decode(JSON.stringify(raw));
  assert.equal(back.version, SAVE_VERSION);
  assert.equal("upgradePoints" in back, false);
  assert.equal(back.defend.bestWave, 7);
  assert.equal(back.defend.layout.structures.length, 6, "no building taken down");
  assert.equal(back.defend.owned.cityTile, 8, "an older, larger inventory kept");
  assert.equal(back.defend.owned.watchTower, 6);
  assert.equal(back.defend.owned.cityGate, 1, "a gate given");
  assert.ok(gateReady(back.defend.layout), "and set in the keep's wall");
  assert.equal(population(back.defend).capacity, 27);
  // A city over its room loads as it stood.
  const crowded = { ...raw, defend: { ...raw.defend, bestWave: 0, furthestWave: 0 } };
  const loaded = decode(JSON.stringify(crowded));
  assert.equal(loaded.defend.layout.structures.length, 6);
  assert.equal(population(loaded.defend).used, 11);
  // placeStartingGate leaves a city with a gate alone.
  const gated = defaultDefendSave();
  assert.equal(placeStartingGate(gated), false);
});

test("filler houses grow in with the realm; a young city is mostly gardens", () => {
  const young = cityDensity({ bestWave: 0, layout: startingLayout() });
  const grown = cityDensity({ bestWave: 60, layout: startingLayout() });
  assert.ok(young < 0.5 && grown === 1);
  let l = startingLayout();
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [0, 1]]) l = placeCityTile(l, l.keep.tx + dx, l.keep.ty + dy) ?? l;
  const fit = fitLayout(l); assert.ok(fit.ok);
  const houses = (density: number) => generateCity(fit, 5, density).buildings.filter((b) => b.kind === "house").length;
  assert.ok(houses(0.2) < houses(1));
  assert.ok(houses(0.6) <= houses(1));
  assert.deepEqual(generateCity(fit, 5).type, generateCity(fit, 5, 1).type, "full density is the city as before");
});

test("the victory card names the wave, the settlers and every reward", () => {
  const html = victoryHTML({ wave: 3, population: 1, rewards: rewardLines(WAVE_REWARDS[3]) });
  assert.match(html, /Wave<\/small> 3/);
  assert.match(html, /\+1<\/b><span>Population/);
  assert.match(html, /data-icon="cityTile"/);
  assert.match(html, /City tile/);
  assert.match(html, /data-icon="rangedGuild"/);
  const rich = victoryHTML({ wave: 19, population: 1, rewards: rewardLines(WAVE_REWARDS[19]) });
  assert.match(rich, /data-currency-icon="copper"/);
  assert.match(rich, /data-currency-icon="knowledge"/);
});

/** A city with a gate, its map, and city life's walking mask. */
function town() {
  let l = startingLayout();
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]]) l = placeCityTile(l, l.keep.tx + dx, l.keep.ty + dy) ?? l;
  const fit = fitLayout(l); assert.ok(fit.ok);
  const map = generateCity(fit, 7);
  const life = new CityLife(); life.sync(map, null, false);
  return { map, solid: life.solid };
}
const run = (f: Festivities, seconds: number) => { for (let t = 0; t < seconds; t += 0.1) f.update(0.1); };

test("the settlers' carriage rolls in through a gate and unloads; presentation only", () => {
  const { map, solid } = town();
  const gate = map.buildings.find((b) => b.kind === "gate")!;
  const f = new Festivities(1);
  f.sync(map, null, solid);
  assert.ok(f.routeIn(gate), "a way in through the gate");
  f.welcome(1);
  f.update(0.1);
  assert.equal(f.carriages.length, 1);
  const c = f.carriages[0];
  assert.equal(c.settlers.length, FESTIVITY.carriage.riders);
  assert.ok(f.revellers.length >= FESTIVITY.cheer.min, "the townsfolk turn out");
  assert.ok(f.pennants.length >= 1, "a pennant goes up");
  run(f, 60);
  assert.equal(f.carriages.length, 0, "the carriage came, unloaded and went");
  assert.ok(f.pennants.length >= 1, "the pennants stay up");
});

test("enemies near the carriage: the settlers scatter, the horse bolts, and nothing in the battle changes", () => {
  const { map, solid } = town();
  const f = new Festivities(2);
  const enemies: { x: number; y: number; hp: number }[] = [];
  const sim: FestivitySim = Object.freeze({ enemies, intact: () => true, effects: [] });
  f.sync(map, sim, solid);
  f.welcome(2);
  f.update(0.1);
  const c = f.carriages[0];
  assert.equal(c.settlers.length, FESTIVITY.carriage.riders + 1);
  enemies.push(Object.freeze({ x: c.x + 2, y: c.y, hp: 10 }));
  f.update(0.1);
  assert.equal(c.mode, "panic");
  assert.ok(c.horse, "the horse breaks free");
  assert.ok(c.horse!.vx < 0, "and gallops away from the enemy");
  assert.ok(f.settlers.every((s) => s.mode === "flee" && s.mark === "!"));
  const before = JSON.stringify(enemies);
  run(f, 20);
  assert.equal(JSON.stringify(enemies), before, "the enemies untouched");
  assert.equal(f.carriages.length, 0);
});

test("pennants fall with their building or to nearby fighting, are capped, and come down with the city", () => {
  const { map, solid } = town();
  const f = new Festivities(3);
  const fallen = new Set<number>();
  const enemies: { x: number; y: number; hp: number }[] = [];
  const sim = { enemies, intact: (b: { id: number }) => !fallen.has(b.id), effects: [] as { kind: string; x: number; y: number; r: number }[], lost: false };
  f.sync(map, sim, solid);
  for (let i = 0; i < 40; i++) { f.welcome(1, 0, true); f.update(0.1); }
  const standing = map.buildings.filter((b) => b.kind !== "wall" && b.kind !== "gate").length;
  const cap = Math.min(FESTIVITY.flags.most, FESTIVITY.flags.min + Math.floor(standing / FESTIVITY.flags.per));
  assert.ok(f.pennants.length > 0 && f.pennants.length <= cap, `${f.pennants.length} of at most ${cap}`);
  assert.equal(new Set(f.pennants.map((p) => p.building)).size, f.pennants.length, "one a building");
  assert.equal(f.carriages.length, 0, "no carriage under Reduce Motion");
  const [a, b] = f.pennants;
  fallen.add(a.building);
  enemies.push({ x: b.x, y: b.y, hp: 5 });
  run(f, 2);
  assert.ok(!f.pennants.some((p) => p.building === a.building || p.building === b.building));
  assert.ok(f.pennants.length > 0, "the rest stay up");
  sim.lost = true;
  f.sync(map, sim, solid);
  assert.equal(f.pennants.length, 0);
});

test("a city with no way in for a carriage still welcomes its settlers on foot", () => {
  const { map, solid } = town();
  const f = new Festivities(4);
  const shut = new Uint8Array(solid.length).fill(1);
  for (let i = 0; i < map.type.length; i++) if (map.type[i] === CellType.ROAD && map.city[i]) shut[i] = 0;
  f.sync(map, null, shut);
  f.welcome(1);
  f.update(0.1);
  assert.equal(f.carriages.length, 0);
  assert.equal(f.settlers.length, FESTIVITY.carriage.riders);
});
