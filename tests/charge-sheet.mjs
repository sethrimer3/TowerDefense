// The wizard towers' charging circles, every element at each stage, drawn
// large on a plain ground for inspection (no battle needed). Needs
// `npm run dev`; writes test-results/charge-sheet[-angled].png.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const browser = await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE } : { channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });
const base = process.env.TEST_URL ?? 'http://127.0.0.1:5173/';
mkdirSync('test-results', { recursive: true });
try {
  for (const angle of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1180, height: 640 }, deviceScaleFactor: 1 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + 'favicon.ico').catch(() => {});
    await page.goto(base);
    await page.evaluate(async (angle) => {
      const { drawCharges } = await import('/src/defend/charge-art.ts');
      const { setAngled } = await import('/src/defend/angle-view.ts');
      setAngled(angle);
      document.body.innerHTML = ''; const cv = document.createElement('canvas'); cv.width = 1180; cv.height = 640; cv.style.cssText = 'width:1180px;height:640px;position:fixed;left:0;top:0;max-width:none;max-height:none'; document.body.append(cv);
      const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
      const stages = [0.1, 0.3, 0.45, 0.6, 0.75, 0.9, 1, 'disc'], els = ['fire', 'frost', 'lightning', 'sigil'];
      const px = 40, cell = 3.6;
      c.fillStyle = '#4b5a3a'; c.fillRect(0, 0, 1180, 640);
      els.forEach((el, row) => stages.forEach((st, col) => {
        const b = { id: row * 10 + col + 1, kind: el === 'sigil' ? 'sigilTower' : 'wizardTower', rect: { x: 0.9 + col * cell, y: 1.0 + row * cell, w: 2, h: 2 } };
        c.fillStyle = '#7a6e62'; c.fillRect(b.rect.x * px, b.rect.y * px, 2 * px, 2 * px);
        const disc = st === 'disc', p = disc ? 0 : st;
        const sim = { time: 3.37 + col * 0.13, map: { buildings: [b] }, intact: () => true,
          wizards: { charge: () => ({ p, spell: el, span: 1.3, pouring: false, cast: disc ? { at: 3.37 + col * 0.13 - 0.12, spell: el } : undefined }) },
          sigilTowers: { charged: () => p, castAt: new Map(disc ? [[b.id, 3.37 + col * 0.13 - 0.12]] : []) } };
        c.setTransform(1, 0, 0, 1, 0, 0);
        drawCharges(c, px, sim, { reduceMotion: false, ultra: true });
      }));
    }, angle);
    await page.screenshot({ path: `test-results/charge-sheet${angle ? '-angled' : ''}.png` });
    if (errors.length) console.log(errors);
    await page.close();
  }
} finally { await browser.close(); }
