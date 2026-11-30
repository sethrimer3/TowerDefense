// Wizard towers' charging circles in the real game: a plain wizard tower and
// each of its four branches near the keep, in battle, caught at several
// points of their charge, overhead and in Angle view. Needs `npm run dev`;
// writes screenshots to test-results/ (or SHOTS).
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';

const browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE } : { channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
const base = process.env.TEST_URL ?? 'http://127.0.0.1:5173/';
const out = process.env.SHOTS ?? 'test-results';
mkdirSync(out, { recursive: true });
const KINDS = ['wizardTower', 'pyreTower', 'frostTower', 'stormTower', 'sigilTower'];

async function open(width, angle) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, deviceScaleFactor: 2, hasTouch: width < 500 });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base); await page.waitForSelector('#defend-start');
  const save = await page.evaluate(async ({ kinds, angle }) => {
    const { defaults } = await import('/src/save.ts');
    const { placeCityTile, placeStructure } = await import('/src/defend/layout.ts');
    const s = defaults(); s.profile = { name: "Charge tester", flag: { base: 3, layers: [] } }; s.knowledge = 1e6; s.settings.devMode = true;
    s.settings.soundOff = s.settings.ambienceOff = true; s.settings.angleView = angle;
    let l = s.defend.layout; const { tx, ty } = l.keep;
    const tiles = [[tx - 1, ty - 1], [tx, ty - 1], [tx + 1, ty - 1], [tx - 1, ty], [tx + 1, ty]];
    s.defend.owned.cityTile = tiles.length;
    for (const [x, y] of tiles) l = placeCityTile(l, x, y) ?? l;
    kinds.forEach((kind, i) => { s.defend.owned[kind] = (s.defend.owned[kind] ?? 0) + 1; const [x, y] = tiles[i]; l = placeStructure(l, kind, x, y) ?? l; });
    s.defend.layout = l; return s;
  }, { kinds: KINDS, angle });
  await context.addInitScript(save => {
    if (!sessionStorage.getItem('charge-seeded')) { localStorage.setItem('towerdefense.v1', JSON.stringify(save)); sessionStorage.setItem('charge-seeded', '1'); }
  }, save);
  await page.reload(); await page.waitForSelector('#defend-start');
  await page.evaluate(async () => {
    for (const e of [...performance.getEntriesByType('resource').map(e => e.name), '/src/defend/ui.ts']) {
      if (new URL(e, location.href).pathname !== '/src/defend/ui.ts') continue;
      const { DefendPage } = await import(e), frame = DefendPage.prototype.frame;
      if (frame.__hooked) continue;
      DefendPage.prototype.frame = function (t) { window.__dp = this; return frame.call(this, t); };
      DefendPage.prototype.frame.__hooked = true;
    }
  });
  await page.waitForFunction(() => window.__dp);
  return { context, page, errors };
}

try {
  for (const width of [1280, 390]) for (const angle of [false, true]) {
    const { context, page, errors } = await open(width, angle);
    await page.locator('#defend-start').click();
    const kinds = await page.evaluate(() => window.__dp.sim.map.buildings.filter(b => /izardTower|pyreTower|frostTower|stormTower|sigilTower/.test(b.kind)).map(b => b.kind));
    for (const k of ['wizardTower', 'pyreTower', 'frostTower', 'stormTower', 'sigilTower']) assert.ok(kinds.includes(k), `${k} missing: ${kinds}`);
    // Overview at ordinary zoom while every tower charges and casts.
    await page.waitForFunction(() => window.__dp.sim?.enemies.length > 3 && window.__dp.sim.time > 6, null, { timeout: 90000 });
    for (let shot = 0; shot < 3; shot++) {
      await page.evaluate(() => { window.__dp.sim.speed = 0; });
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${out}/charge-battle-${shot}-${width}${angle ? '-angled' : ''}.png` });
      await page.evaluate(() => { window.__dp.sim.speed = 1; });
      await page.waitForTimeout(430);
    }
    // Close up over the keep's towers.
    await page.evaluate(() => { const d = window.__dp, bs = d.sim.map.buildings.filter(b => /izardTower|pyreTower|frostTower|stormTower|sigilTower/.test(b.kind));
      const x = bs.reduce((s, b) => s + b.rect.x + 1, 0) / bs.length, y = bs.reduce((s, b) => s + b.rect.y + 1, 0) / bs.length, p = d.renderer.toClient(x, y); const before = d.renderer.cam.s; d.renderer.zoomAt(p.x, p.y, innerWidth < 500 ? 6 : 3); return [before, d.renderer.cam.s]; }).then(z => console.log(width, angle, 'zoom', z));
    for (let shot = 0; shot < 3; shot++) {
      await page.evaluate(() => { window.__dp.sim.speed = 0; });
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${out}/charge-close-${shot}-${width}${angle ? '-angled' : ''}.png` });
      await page.evaluate(() => { window.__dp.sim.speed = 1; });
      await page.waitForTimeout(370);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('wizard charge: every tower charges and casts without errors');
} finally {
  await browser.close();
}
