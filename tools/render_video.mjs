// usage: node tools/render_video.mjs --out DIR [--w 1280 --h 720 --workers 2 --from 0 --to N --frames a,b,c --fmt png|jpeg --page dist/marina_bay_sands.html]
import { createRequire } from 'node:module'; const { chromium } = (() => { for (const base of [import.meta.url, '/opt/node22/lib/node_modules/']) { try { return createRequire(base)('playwright'); } catch {} } throw new Error('playwright not found: npm i -D playwright && npx playwright install chromium'); })();
import path from 'node:path'; import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', '/tmp/frames'), W = +arg('w', 1280), H = +arg('h', 720), workers = +arg('workers', 2), fmt = arg('fmt', 'png');
const page_ = path.resolve(arg('page', 'dist/marina_bay_sands.html')); const FPS = 24, DUR = 44;
fs.mkdirSync(out, { recursive: true });
let list;
if (arg('frames')) list = arg('frames').split(',').map(Number);
else { const a = +arg('from', 0), b = +arg('to', FPS * DUR); list = []; for (let i = a; i < b; i++) list.push(i); }
const todo = list.filter(i => !fs.existsSync(path.join(out, `f${String(i).padStart(5, '0')}.${fmt === 'png' ? 'png' : 'jpg'}`)) || arg('force'));
console.log(`frames to render: ${todo.length} @ ${W}x${H}, workers ${workers}`);
const t0 = Date.now(); let done = 0;
async function worker(k) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { const t = m.text(); if (/Shader|error/i.test(t) && !/GPU stall/.test(t)) console.log('[page]', t.slice(0, 300)); });
  await page.goto('file://' + page_ + `?offline=1&w=${W}&h=${H}&q=video`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 600000 });
  for (let n = k; n < todo.length; n += workers) {
    const i = todo[n];
    await page.evaluate((f) => window.MBS.renderFilm(f), i);
    const url = await page.evaluate((t) => window.MBS.grab(t, 0.97), fmt === 'png' ? 'image/png' : 'image/jpeg');
    fs.writeFileSync(path.join(out, `f${String(i).padStart(5, '0')}.${fmt === 'png' ? 'png' : 'jpg'}`), Buffer.from(url.split(',')[1], 'base64'));
    done++;
    if (done % 4 === 0 || done === todo.length) { const el = (Date.now() - t0) / 1000, eta = el / done * (todo.length - done); console.log(`${done}/${todo.length}  ${(el / done).toFixed(1)} s/frame  ETA ${(eta / 60).toFixed(1)} min`); }
  }
  await browser.close();
}
await Promise.all(Array.from({ length: workers }, (_, k) => worker(k)));
console.log('done in', ((Date.now() - t0) / 60000).toFixed(1), 'min');
