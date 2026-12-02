import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path';
const file = path.resolve(process.argv[2] || 'dist/smoke.html');
const flagsets = {
  swiftshader: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-gpu-vsync'],
};
const name = process.argv[3] || 'swiftshader';
const browser = await chromium.launch({ args: flagsets[name] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', m => console.log('[page]', m.text()));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('file://' + file + '?w=1280&h=720');
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
console.log(JSON.stringify(await page.evaluate(() => window.__info)));
const t0 = Date.now();
const ms = await page.evaluate(() => window.__bench(1));
console.log('first frame ms', ms.toFixed(0), 'wall', Date.now() - t0);
const ms2 = await page.evaluate(() => window.__bench(3));
console.log('avg ms/frame', ms2.toFixed(0));
await page.screenshot({ path: '/tmp/smoke.png' });
await browser.close();
