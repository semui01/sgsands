// Bundle src/main.js (+ three.js) into ONE self-contained HTML file.
//   node build.mjs [entry] [out.html] [--dev] [--site]
// --site adds the hosted-web-app extras (manifest, icons, social tags, service worker, film link).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
const flags = process.argv.slice(2).filter(a => a.startsWith('--'));
const pos = process.argv.slice(2).filter(a => !a.startsWith('--'));
const entry = pos[0] || 'src/main.js';
const out = pos[1] || 'dist/marina_bay_sands.html';
const minify = !flags.includes('--dev');
const site = flags.includes('--site');
const SITE_URL = process.env.SITE_URL || 'https://semui01.github.io/sgsands/';
const res = await esbuild.build({
  entryPoints: [entry], bundle: true, write: false, format: 'iife', minify,
  target: 'es2020', legalComments: 'eof', charset: 'ascii',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const DESC = 'Interactive, fully procedural 3D recreation of Marina Bay Sands, Singapore. Orbit it, move the time of day from golden hour to night, or play the cinematic fly-through.';
const siteHead = site ? [
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="icons/icon-180.png">',
  '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="MBS 3D"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  `<link rel="canonical" href="${SITE_URL}">`,
  '<meta property="og:type" content="website"><meta property="og:title" content="Marina Bay Sands 3D">',
  `<meta property="og:description" content="${DESC}"><meta property="og:url" content="${SITE_URL}">`,
  `<meta property="og:image" content="${SITE_URL}marina_bay_sands_poster.jpg"><meta name="twitter:card" content="summary_large_image">`,
].join('\n') : '';
const filmLink = site ? '<a id="filmlink" href="marina_bay_sands_promo.mp4" target="_blank" rel="noopener">Watch the 44 s film &#8599;</a>' : '';
const siteBody = site ? "<script>if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)){addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){});});}</script>" : '';
const tpl = fs.readFileSync('src/template.html', 'utf8');
const html = tpl
  .replace('<!--__SITE_HEAD__-->', () => siteHead)
  .replace('<!--__FILM_LINK__-->', () => filmLink)
  .replace('<!--__SITE_BODY__-->', () => siteBody)
  .replace('/*__BUNDLE__*/', () => js);
fs.writeFileSync(out, html);
console.log(`built ${out}${site ? ' (site)' : ''}  ${(html.length / 1024).toFixed(0)} KB (js ${(js.length / 1024).toFixed(0)} KB)`);
