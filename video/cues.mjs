// Reproduces the firework schedule (same RNG call order as src/life.js) and exports film cue times.
import fs from 'node:fs';
import { rng } from '../src/util.js';
const rnd = rng(11), N = 640, K = 7, count = 12, bursts = [];
const palette = 7;
for (let b = 0; b < count; b++) {
  const t0 = 46.0 + b * 0.54 + rnd() * 0.2, ox = -60 + (rnd() - 0.5) * 520, oy = 170 + rnd() * 100, oz = -120 + (rnd() - 0.5) * 160;
  rnd(); rnd();            // two palette picks
  rnd(); rnd(); rnd();     // speed, life, two
  for (let i = 0; i < N * K; i++) rnd();
  bursts.push({ t: t0 - 9, x: ox, y: oy, z: oz });          // film time = app time - 9
}
const cues = {
  dur: 44, fps: 24,
  cuts: [7, 13, 19, 26, 33, 39],
  titles: [1.1, 13.4, 19.6, 39.8],
  bursts,
  lasersOn: 28.4, windows: [24.5, 31],
};
fs.writeFileSync('cues.json', JSON.stringify(cues, null, 1));
console.log(bursts.map(b => b.t.toFixed(2)).join(' '));
