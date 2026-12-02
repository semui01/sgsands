import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path'; import fs from 'node:fs';
const [,, file, out, query = '', W = '1280', H = '720', waitMs = '6000', actions = ''] = process.argv;
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
const errs = [];
page.on('console', m => { const t = m.text(); if (/error|Error|warn/i.test(m.type()) || /Shader|THREE.WebGL/.test(t)) if (!/GPU stall|toNonIndexed/.test(t)) errs.push(t.slice(0, 300)); });
page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
const t0 = Date.now();
await page.goto('file://' + path.resolve(file) + query);
await page.waitForSelector('#loader.done', { timeout: 240000 });
console.log('loaded in', Date.now() - t0, 'ms');
if (actions) { await page.evaluate(actions); }
await page.waitForTimeout(+waitMs);
await page.screenshot({ path: out });
const fps = await page.evaluate(() => document.getElementById('fps')?.textContent);
console.log('fps label:', fps, '| errors:', errs.length); errs.slice(0, 8).forEach(e => console.log(' !', e));
await browser.close();
