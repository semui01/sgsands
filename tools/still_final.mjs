// usage: node tools/still_final.mjs out_prefix '[{name,el,pos,look,fov,time}]' [w h]
import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path'; import fs from 'node:fs';
const [,, prefix, json, W = '960', H = '540'] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('file://' + path.resolve('dist/final.html') + `?offline=1&w=${W}&h=${H}&q=video`);
await page.waitForFunction(() => window.__ready, null, { timeout: 600000 });
for (const o of JSON.parse(json)) {
  await page.evaluate((o) => window.MBS.still(o), o);
  const url = await page.evaluate(() => window.MBS.grab('image/png'));
  fs.writeFileSync(`${prefix}_${o.name}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log('wrote', o.name);
}
await browser.close();
