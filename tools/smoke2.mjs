import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path';
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('file://' + path.resolve('dist/smoke.html') + '?w=1280&h=720');
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
console.log(JSON.stringify(await page.evaluate(() => window.__run()), null, 1));
await browser.close();
