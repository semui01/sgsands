// usage: node tools/shot.mjs page.html out_prefix '[{...shot},{...}]' [w h q]
import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path'; import fs from 'node:fs';
const [,, page_, prefix, shotsJson, W = '960', H = '540', Qv = 'medium'] = process.argv;
const shots = JSON.parse(shotsJson);
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('console', m => { const t = m.text(); if (!/GPU stall|Performance/.test(t)) console.log('[page]', t.slice(0, 400)); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('file://' + path.resolve(page_) + `?w=${W}&h=${H}&q=${Qv}`);
await page.waitForFunction(() => window.__ready, null, { timeout: 600000 });
for (let i = 0; i < shots.length; i++) {
  const t0 = Date.now();
  const url = await page.evaluate((o) => window.renderShot(o), shots[i]);
  const out = `${prefix}_${shots[i].name || i}.png`;
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', out, Date.now() - t0, 'ms');
}
await browser.close();
