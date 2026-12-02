// Bundle src/main.js (+ three.js) into ONE self-contained HTML file.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
const entry = process.argv[2] || 'src/main.js';
const out   = process.argv[3] || 'dist/marina_bay_sands.html';
const minify = !process.argv.includes('--dev');
const res = await esbuild.build({
  entryPoints: [entry], bundle: true, write: false, format: 'iife', minify,
  target: 'es2020', legalComments: 'none', charset: 'ascii',
  define: { 'process.env.NODE_ENV': '"production"' },
});
let js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = fs.readFileSync('src/template.html', 'utf8');
const html = tpl.replace('/*__BUNDLE__*/', () => js);
fs.writeFileSync(out, html);
console.log(`built ${out}  ${(html.length/1024).toFixed(0)} KB (js ${(js.length/1024).toFixed(0)} KB)`);
