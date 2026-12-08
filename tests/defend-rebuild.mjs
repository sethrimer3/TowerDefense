// Rebuilding fallen buildings: wooden scaffolding over the rubble and the
// yellow rebuild bar whose bricks drop into place, top-down and in Angle
// view, on desktop and phones. Isolated browser contexts only. Needs
// `npm run dev`. Screenshots go to test-results/rebuild (or SHOTS).
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE
  ? { headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE }
  : { headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
const base = process.env.TEST_URL || 'http://127.0.0.1:5173/';
const out = process.env.SHOTS || 'test-results/rebuild';
mkdirSync(out, { recursive: true });
try {
  for (const [width, angle] of [[1280, false], [1280, true], [390, false], [390, true]]) {
    const phone = width < 500;
    const context = await browser.newContext({ viewport: { width, height: phone ? 780 : 900 }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2 });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base); await page.waitForSelector('#defend-start');
    const fixture = await page.evaluate(async (angle) => {
      const { defaults } = await import('/src/save.ts');
      const { placeCityTile, placeStructure, placeGate } = await import('/src/defend/layout.ts');
      const s = defaults(); s.profile = { name: 'Rebuild tester', flag: { base: 3, layers: [] } };
      s.settings.soundOff = true; s.settings.ambienceOff = true; s.settings.angleView = angle;
      let l = s.defend.layout;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y) l = placeCityTile(l, l.keep.tx + x, l.keep.ty + y) ?? l;
      const { tx, ty } = l.keep;
      for (const [kind, dx, dy] of [['repairShop', 1, 0], ['archerTower', -1, 0], ['cannonTower', 0, -1], ['meleeGuild', -1, -1], ['rangedGuild', 1, -1]]) {
        l = placeStructure(l, kind, tx + dx, ty + dy) ?? l; s.defend.owned[kind] = (s.defend.owned[kind] ?? 0) + 1;
      }
      l = placeGate(l, { tx, ty: ty + 1, side: 's' }) ?? l; s.defend.owned.cityTile = 8;
      s.defend.layout = l;
      return s;
    }, angle);
    await context.addInitScript(fixture => {
      if (!sessionStorage.getItem('rebuild-seeded')) { localStorage.setItem('towerdefense.v1', JSON.stringify(fixture)); sessionStorage.setItem('rebuild-seeded', 'yes'); }
    }, fixture);
    await page.reload(); await page.waitForSelector('#defend-start');
    await page.evaluate(async () => {
      const urls = new Set(['/src/defend/ui.ts']);
      for (const e of performance.getEntriesByType('resource')) if (new URL(e.name).pathname === '/src/defend/ui.ts') urls.add(e.name);
      for (const url of urls) {
        const { DefendPage } = await import(url), real = DefendPage.prototype.frame;
        if (real.__hooked) continue;
        DefendPage.prototype.frame = function (t) { window.__dp = this; return real.call(this, t); };
        DefendPage.prototype.frame.__hooked = true;
      }
    });
    await page.waitForFunction(() => window.__dp);
    if (phone && await page.locator('#defend-side-toggle[aria-pressed="true"]').count()) await page.locator('#defend-side-toggle').click();
    await page.locator('#defend-start').click();
    await page.waitForFunction(() => window.__dp?.sim);
    // Fell every tower and hall, then let the masons get to work.
    const felled = await page.evaluate(() => {
      const sim = window.__dp.sim, out = [];
      sim.breakT = 1e9; sim.enemies = []; sim.indexEnemies?.();
      for (const b of sim.map.buildings) if (/Tower|Guild/.test(b.kind)) { sim.collapse(b); out.push(`${b.kind} ${b.rect.w}x${b.rect.h}`); }
      return out;
    });
    assert.ok(felled.length >= 3, `felled ${felled}`);
    const status = await page.evaluate(async () => {
      const { rebuildShowing } = await import('/src/defend/rebuild-art.ts');
      const sim = window.__dp.sim;
      const fallen = () => sim.map.buildings.filter(b => /Tower|Guild/.test(b.kind));
      for (let i = 0; i < 4000 && !fallen().some(b => rebuildShowing(sim, b.id) && sim.built[b.id] > 0); i++) {
        sim.step(1 / 30);
        if (i % 30 === 0) await new Promise(r => requestAnimationFrame(r));
      }
      return fallen().map(b => ({ kind: b.kind, built: sim.built[b.id], cells: b.cells.length, showing: rebuildShowing(sim, b.id) }));
    });
    assert.ok(status.some(s => s.showing), JSON.stringify(status));
    // Zoomed in on the keep, where the fallen buildings stand.
    await page.evaluate(() => {
      const dp = window.__dp, k = dp.sim.keep.rect, at = dp.renderer.toClient(k.x + k.w / 2, k.y + k.h / 2);
      for (let i = 0; i < 3; i++) dp.renderer.zoomAt(at.x, at.y, 1.5);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/rebuild-${width}-${angle ? 'angle' : 'flat'}.png` });
    // A brick falling: work up to the next quarter, then a few frames as it drops.
    await page.evaluate(async () => {
      const { rebuildBricks } = await import('/src/defend/rebuild-art.ts');
      const sim = window.__dp.sim, b = sim.map.buildings.find(b => /rangedGuild/.test(b.kind)), was = rebuildBricks(sim, b.id);
      for (let i = 0; i < 4000 && rebuildBricks(sim, b.id) === was; i++) { sim.step(1 / 30); if (i % 30 === 0) await new Promise(r => requestAnimationFrame(r)); }
      window.__dp.paused = true;
    });
    for (let f = 0; f < 3; f++) {
      await page.screenshot({ path: `${out}/rebuild-${width}-${angle ? 'angle' : 'flat'}-drop${f}.png` });
      await page.evaluate(() => window.__dp.sim.step(1 / 15));
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`rebuild ${width} ${angle ? 'angle' : 'flat'}: ok`, JSON.stringify(status));
  }
} finally { await browser.close(); }

// Art check: the rebuild bar at moments through a brick's fall, and the
// scaffolding for each footprint, top-down and angled, drawn large.
{
  const browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE
    ? { headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE }
    : { headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    await page.goto(new URL('tests/performance.html', base).href);
    await page.evaluate(async () => {
      const { trackRebuilds, drawRebuildBars, drawScaffolds } = await import('/src/defend/rebuild-art.ts');
      const { setAngled } = await import('/src/defend/angle-view.ts');
      document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;padding:12px;background:#211d26;color:#eacb96;font:13px monospace';
      const gallery = document.createElement('div'); gallery.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px'; document.body.append(gallery);
      const card = (label, w, h, paint) => {
        const box = document.createElement('div'); box.style.cssText = 'background:#302b32;padding:6px';
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.style.cssText = `width:${w}px;height:${h}px;background:#6b5a48;image-rendering:pixelated`;
        paint(cv.getContext('2d')); const t = document.createElement('div'); t.textContent = label; box.append(t, cv); gallery.append(box);
      };
      const fake = (w, h, built, work) => {
        const cells = Array.from({ length: w * h }, (_, i) => i), owner = new Int32Array(400).fill(-1); for (const c of cells) owner[c] = 0;
        const sim = { time: 0, civilians: [{ hp: 1, state: 'working', job: 0, work }], built: new Int32Array([built]), map: { owner, buildings: [{ id: 0, kind: 'archerTower', cells, rect: { x: .5, y: 1, w, h } }] } };
        sim.intact = () => sim.built[0] === cells.length; return sim;
      };
      // A brick falling: the second brick laid at 0.5 s, drawn as it drops.
      for (const dt of [0, .06, .12, .18, .3]) card(`brick +${dt}s`, 200, 150, c => {
        const sim = fake(2, 2, 0, .2); setAngled(false); trackRebuilds(sim); sim.time = .5; sim.civilians[0].work = .55; trackRebuilds(sim); sim.time = .5 + dt; trackRebuilds(sim);
        drawScaffolds({ c, px: 64 }, sim); drawRebuildBars({ c, px: 64 }, sim);
      });
      for (const angle of [false, true]) for (const [w, h] of [[1, 1], [2, 2], [2, 3], [4, 4]]) card(`${w}x${h}${angle ? ' angle' : ''}`, (w + 1) * 48, (h + 2) * 48, c => {
        const sim = fake(w, h, w * h > 1 ? 1 : 0, 0); setAngled(angle); sim.map.buildings[0].rect.y = 1.2; trackRebuilds(sim); drawScaffolds({ c, px: 48 }, sim); drawRebuildBars({ c, px: 48 }, sim);
      });
      // Close up, as on a zoomed-in phone.
      for (const angle of [false, true]) card(`4x4 close${angle ? ' angle' : ''}`, 5 * 96, 6.5 * 96, c => {
        const sim = fake(4, 4, 1, 0); setAngled(angle); sim.map.buildings[0].rect.y = 1.2; trackRebuilds(sim); drawScaffolds({ c, px: 96 }, sim); drawRebuildBars({ c, px: 96 }, sim);
      });
      setAngled(false);
    });
    await page.screenshot({ path: `${out}/rebuild-art.png`, fullPage: true });
    console.log('rebuild art: ok');
  } finally { await browser.close(); }
}
