// Blight Spider and Blight Blobs art check: the spider skittering in four
// headings and its death burst, then one Darkling horde drawn as squares
// and as blobs (crawl frames, hurt blobs shrinking, merged masses), all
// through the battle's unit pass with contours. Writes
// test-results/blight-spider-blobs.png. Vite required.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE
  ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE }
  : { channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' }) });
mkdirSync('test-results', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('tests/performance.html', process.env.TEST_URL || 'http://127.0.0.1:5173/').href);
  const result = await page.evaluate(async () => {
    const { DefendSim } = await import('/src/defend/sim.ts');
    const { generateCity } = await import('/src/defend/citygen.ts');
    const { defaultLayout, fitLayout } = await import('/src/defend/layout.ts');
    const { UPGRADES, ENEMIES } = await import('/src/defend/catalog.ts');
    const { drawUnits } = await import('/src/defend/battle-art.ts');
    const { UnitOutline } = await import('/src/defend/unit-outline.ts');
    const { setPixelArt } = await import('/src/defend/pixel-sprites.ts');
    const { paintPortrait } = await import('/src/defend/journal-portrait.ts');
    document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;padding:16px;background:#211d26;color:#eacb96;font:14px monospace';
    const gallery = document.createElement('div'); gallery.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px'; document.body.append(gallery);
    const sim = new DefendSim(generateCity(fitLayout(defaultLayout()), 3), Object.fromEntries(UPGRADES.map(u => [u.id, 0])), 4);
    sim.breakT = 1e9; sim.soldiers = []; sim.civilians = [];
    setPixelArt(true);
    const outline = new UnitOutline();
    let drawn = 0;
    const draw = c => drawUnits({ c, px }, sim, null, false, undefined, { merged: true }, outline, undefined, {});
    const scratch = () => document.createElement('canvas').getContext('2d');
    let S = 240, px = 64;
    const card = (label, paint, size = S) => {
      const box = document.createElement('div'); box.style.cssText = 'background:#302b32;padding:6px';
      const cv = document.createElement('canvas'); cv.width = cv.height = size; cv.style.cssText = `width:${size / 2}px;height:${size / 2}px;background:#4a5a3a;image-rendering:pixelated`;
      const c = cv.getContext('2d'); paint(c);
      const d = c.getImageData(0, 0, size, size).data; for (let i = 3; i < d.length; i += 4) if (d[i]) { drawn++; break; }
      const t = document.createElement('div'); t.textContent = label; box.append(t, cv); gallery.append(box);
    };
    const enemy = (kind, id, x, y, hp = ENEMIES[kind].hp) => ({ id, kind, x, y, hp, maxHp: ENEMIES[kind].hp, cd: 0, jx: 0, jy: 0, distract: -1, distractT: 0, rollT: 0, marked: false, flash: 0 });
    const mid = S / px / 2;
    // The spider walking each way, a few frames into its stride.
    for (const [dx, dy, label] of [[1, 0, 'east'], [0, -1, 'north'], [-1, 1, 'south-west'], [0, 1, 'south']]) card(`spider ${label}`, c => {
      const s = enemy('blightSpider', 1, mid - dx * .6, mid - dy * .6); sim.enemies = [s];
      for (let k = 0; k <= 20; k++) { s.x += dx * .03; s.y += dy * .03; sim.time = 10 + k * .033; draw(k === 20 ? c : scratch()); }
    });
    for (const t of [.05, .25]) card(`spider burst ${t}s`, c => { sim.enemies = []; sim.effects = [{ kind: 'splat', x: mid, y: mid, t, r: 7 / 8 * 1.6 }]; draw(c); sim.effects = []; });
    // A mixed horde, as squares then blobs.
    S = 360; px = 40;
    const kinds = ['miniDarkling', 'darkling', 'largeDarkling', 'majorDarkling', 'significantDarkling'];
    const horde = () => Array.from({ length: 40 }, (_, i) => enemy(kinds[i % 5], 100 + i, .8 + (i % 8) * 1.05 + (i % 3) * .12, 1 + Math.floor(i / 8) * 1.6 + (i % 2) * .25));
    const march = (c, crowd, frames, hurt) => {
      sim.enemies = crowd;
      for (let k = 0; k <= frames; k++) { for (const e of crowd) e.x += ENEMIES[e.kind].speed * .033; sim.time = 50 + k * .033; draw(k === frames ? c : scratch()); }
    };
    card('Darkling squares', c => march(c, horde(), 30), S);
    const blobKinds = ['lesserBlightBlob', 'blightBlob', 'greaterBlightBlob', 'vastBlightBlob', 'blightBlob'];
    const blobby = crowd => crowd.map((e, i) => ({ ...e, kind: blobKinds[i % 5], hp: ENEMIES[blobKinds[i % 5]].hp * e.hp / e.maxHp, maxHp: ENEMIES[blobKinds[i % 5]].hp, blob: { t: 0 } }));
    sim.blobs = true;
    for (const f of [10, 20, 30]) card(`blobs, frame ${f}`, c => march(c, blobby(horde()), f), S);
    card('blobs hurt to 30–100%', c => march(c, blobby(horde().map((e, i) => ({ ...e, hp: e.maxHp * (.3 + (i % 4) * .23) }))), 30), S);
    card('blobs packed', c => {
      const crowd = Array.from({ length: 60 }, (_, i) => enemy(kinds[1 + i % 3], 300 + i, 2 + (i % 10) * .4, 2 + Math.floor(i / 10) * .45));
      march(c, blobby(crowd), 30);
    }, S);
    // In the battle: a packed horde pooling into bigger blobs, then a blast
    // breaking the biggest apart. Drawn around the horde.
    const live = new DefendSim(generateCity(fitLayout(defaultLayout()), 3), Object.fromEntries(UPGRADES.map(u => [u.id, 0])), 4);
    live.breakT = 1e9; live.soldiers = []; live.civilians = [];
    live.beginManualWave(12, 1000, 60);
    for (let i = 0; i < 60; i++) { const e = live.spawnAuxiliary(i % 7 ? 'lesserBlightBlob' : 'blightBlob', 20 + (i % 10) * .3, 10 + Math.floor(i / 10) * .3); e.freeze = 30; }
    const view = (c, focus) => { c.save(); c.translate(S / 2 - focus.x * px, S / 2 - focus.y * px); const was = sim; drawUnits({ c, px }, live, null, false, undefined, { merged: true }, outline, undefined, {}); c.restore(); };
    const centre = () => { const n = live.enemies.length || 1; return { x: live.enemies.reduce((s, e) => s + e.x, 0) / n, y: live.enemies.reduce((s, e) => s + e.y, 0) / n }; };
    const run = (seconds, c) => { for (let t = 0; t < seconds; t += 1 / 30) { live.step(1 / 30); view(scratch(), centre()); } view(c, centre()); };
    card(`horde: ${live.enemies.length} blobs`, c => view(c, centre()), S);
    let counts = [];
    for (const s of [2, 2, 3]) card(`pooling… ${(run(s, scratch()), live.enemies.length)} blobs`, c => { counts.push(live.enemies.length); view(c, centre()); }, S);
    card('a blast', c => {
      const big = live.enemies.reduce((a, b) => a.hp > b.hp ? a : b);
      live.explode(big.x, big.y, { r: .4, damage: big.hp * .25 / 5 });
      for (let t = 0; t < .2; t += 1 / 30) { live.step(1 / 30); view(scratch(), centre()); }
      view(c, centre());
    }, S);
    sim.blobs = false;
    for (const kind of ['blightSpider', 'blightCore']) {
      const p = document.createElement('canvas'); paintPortrait(p, kind); p.style.cssText = 'width:96px;height:96px;image-rendering:pixelated';
      const box = document.createElement('div'); box.style.cssText = 'background:#302b32;padding:6px'; box.append('journal', document.createElement('br'), p); gallery.append(box);
    }
    return { drawn };
  });
  assert.deepEqual(errors, []);
  assert.ok(result.drawn >= 12, `drawn ${result.drawn}`);
  await page.screenshot({ path: 'test-results/blight-spider-blobs.png', fullPage: true });
  console.log('blight-spider-blobs: ok, test-results/blight-spider-blobs.png');
} finally { await browser.close(); }
