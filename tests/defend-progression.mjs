// Browser check for the Population start and the wave victory
// (src/defend/population.ts, victory.ts, festivities.ts): a new game shows
// the lonely keep with its gate and the population pill; a city whose wall
// lost every gate greys the Start button; a victory card holds the battle,
// lists the population and rewards, closes on one tap, and the settlers'
// carriage then rolls in through a gate while the city celebrates.
// Phone and desktop. Screenshots go to test-results/defend-progression-*.png.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE } : { channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
const base = process.env.TEST_URL ?? 'http://127.0.0.1:5173/';
const out = process.env.OUT ?? 'test-results'; mkdirSync(out, { recursive: true });
async function open(width, height, setup) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 500, deviceScaleFactor: Number(process.env.SCALE ?? 1) }), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base); await page.waitForSelector('#defend-start');
  const save = await page.evaluate(async (setup) => {
    const { defaults } = await import('/src/save.ts'); const s = defaults();
    s.profile = { name: 'Progression tester', flag: { base: 3, layers: [] } }; s.settings.soundOff = s.settings.ambienceOff = true;
    s.defend.storiesSeen = Array.from({ length: 20 }, (_, i) => i);
    if (setup === 'no-gate') s.defend.layout.gates = [];
    if (setup === 'grown') { s.defend.bestWave = 30; s.defend.furthestWave = 31; }
    return s;
  }, setup);
  await context.addInitScript((save) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('towerdefense.v1', JSON.stringify(save)); sessionStorage.setItem('seeded', '1'); } }, save);
  await page.reload(); await page.waitForSelector('#defend-start');
  await page.evaluate(async () => {
    const urls = new Set(['/src/defend/ui.ts']); for (const e of performance.getEntriesByType('resource')) if (new URL(e.name).pathname === '/src/defend/ui.ts') urls.add(e.name);
    for (const url of urls) { const { DefendPage } = await import(url), frame = DefendPage.prototype.frame; if (frame.__hooked) continue; DefendPage.prototype.frame = function (t) { window.__dp = this; return frame.call(this, t); }; DefendPage.prototype.frame.__hooked = true; }
  }); await page.waitForFunction(() => window.__dp);
  return { context, page, errors };
}
try {
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const tag = `${width}`;
    // A new game: the lonely keep, its gate, 5 of 20 people.
    {
      const { context, page, errors } = await open(width, height, 'new');
      assert.match(await page.locator('.defend-pop').textContent(), /5\s*\/\s*20/);
      assert.match(await page.locator('#population').textContent(), /5\s*\/\s*20/);
      assert.equal(await page.locator('#defend-start.needs-gate').count(), 0);
      await page.screenshot({ path: `${out}/defend-progression-${tag}-new.png` });
      // Start, then a new best wave's victory card holds the battle.
      await page.locator('#defend-start').evaluate((b) => b.click());
      await page.waitForSelector('#defend-abandon');
      await page.waitForTimeout(500);
      await page.evaluate(() => window.__dp.showVictory({ wave: 3, population: 1, unlocked: [], rewards: [
        { kind: 'item', item: 'cityTile', count: 1 }, { kind: 'item', item: 'cityGate', count: 1 },
        { kind: 'metal', metal: 'copper', count: 6 }, { kind: 'knowledge', count: 5 }] }));
      await page.waitForSelector('.victory-card');
      await page.waitForTimeout(1200);
      const t0 = await page.evaluate(() => window.__dp.sim.time);
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => window.__dp.sim.time), t0, 'the battle holds');
      assert.equal(await page.locator('.victory-rewards li').count(), 4);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `${out}/defend-progression-${tag}-victory.png` });
      await page.locator('.defend-victory').click({ position: { x: 5, y: 5 } });
      assert.equal(await page.locator('.defend-victory').count(), 0);
      await page.waitForFunction(() => window.__dp.renderer.festivities.carriages.length > 0, null, { timeout: 5000 });
      await page.waitForTimeout(7000);
      await page.screenshot({ path: `${out}/defend-progression-${tag}-carriage.png` });
      assert.deepEqual(errors, []);
      await context.close();
    }
    // A wall with no gate cannot start.
    {
      const { context, page, errors } = await open(width, height, 'no-gate');
      await page.waitForSelector('#defend-start.needs-gate');
      assert.equal(await page.locator('#defend-start').getAttribute('aria-disabled'), 'true');
      await page.locator('#defend-start').evaluate((b) => b.click());
      await page.waitForTimeout(300);
      assert.equal(await page.locator('#defend-abandon').count(), 0, 'no run started');
      await page.screenshot({ path: `${out}/defend-progression-${tag}-no-gate.png` });
      assert.deepEqual(errors, []);
      await context.close();
    }
    // A grown city celebrates: cheering townsfolk and pennants.
    {
      const { context, page, errors } = await open(width, height, 'grown');
      assert.match(await page.locator('.defend-pop').textContent(), /\/\s*50/);
      await page.locator('#defend-start').evaluate((b) => b.click());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.__dp.renderer.festivities.welcome(3, performance.now(), false));
      await page.waitForTimeout(3000);
      const f = await page.evaluate(() => { const f = window.__dp.renderer.festivities; return { carriages: f.carriages.length, revellers: f.revellers.length, pennants: f.pennants.length }; });
      assert.ok(f.carriages > 0, 'the carriage rolls');
      await page.screenshot({ path: `${out}/defend-progression-${tag}-celebration.png` });
      console.log(tag, f);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log('defend-progression: ok');
} finally { await browser.close(); }
