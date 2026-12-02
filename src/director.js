import * as THREE from 'three';
import { clamp, lerp, smooth, easeInOut, V3 } from './util.js';
import { arcZ, Zf, L } from './mbs.js';

/* Promo film: ~44 s. Positions in world metres (x east, z south, bay to the north / -z). */
export const FPS = 24;
export const DURATION = 44;

const P = (x, y, z) => new THREE.Vector3(x, y, z);
function helixAxis(t) {
  const S = P(300, 3.2, -226), N = P(218, 3.2, -496), dir = N.clone().sub(S).normalize(), side = P(-dir.z, 0, dir.x);
  const c = S.clone().lerp(N, 0.5).addScaledVector(side, 24), a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
  return P(a * S.x + b * c.x + d * N.x, 3.2 + 0.25 + 4.6 * Math.pow(Math.sin(Math.PI * t), 0.75), a * S.z + b * c.z + d * N.z);
}
const hx = (t, dy = 1.75) => helixAxis(t).add(P(0, dy, 0));
// each shot: [t0, t1], camera path control points (pos & look), fov range, easing
export const SHOTS = [
  { name: 'approach', t0: 0.0, t1: 7.0, pos: [P(-1020, 175, -760), P(-760, 118, -600), P(-520, 78, -470)], look: [P(-10, 118, -20), P(-8, 122, -20), P(0, 128, -10)], fov: [38, 33], ease: 0.7 },
  { name: 'glide', t0: 7.0, t1: 13.0, pos: [P(-420, 7.5, -330), P(-300, 9.5, -305), P(-175, 12, -285)], look: [P(-40, 55, 0), P(-20, 100, 0), P(0, 150, 0)], fov: [46, 44], ease: 0.9 },
  { name: 'crane', t0: 13.0, t1: 19.0, pos: [P(62, 9, -214), P(14, 96, -156), P(-62, 197.5, -88)], look: [P(0, 70, 0), P(-4, 150, 0), P(-110, 203.5, -34)], fov: [48, 60], ease: 1.0 },
  { name: 'pool', t0: 19.0, t1: 26.0, pos: [P(-34, 202.5, -13.8), P(-78, 202.45, -17.2), P(-128, 202.4, -21.6)], look: [P(-400, 196, -280), P(-600, 188, -440), P(-760, 178, -560)], fov: [54, 50], ease: 0.9 },
  { name: 'pullback', t0: 26.0, t1: 33.0, pos: [P(-188, 206.5, -48), P(-330, 280, -250), P(-640, 330, -560)], look: [P(60, 190, 10), P(10, 140, 0), P(0, 100, -10)], fov: [56, 38], ease: 0.8 },
  { name: 'helix', t0: 33.0, t1: 39.0, pos: [P(308, 15, -486), P(318, 11, -456), P(332, 7.5, -426)], look: [P(125, 64, -150), P(85, 78, -85), P(45, 92, -20)], fov: [40, 41], ease: 1.0 },
  { name: 'finale', t0: 39.0, t1: 44.0, pos: [P(-150, 13, -900), P(-110, 24, -770), P(-75, 40, -640)], look: [P(0, 125, -10), P(0, 140, -10), P(0, 152, -10)], fov: [34, 40], ease: 0.8 },
];

/* sun elevation arc (degrees): golden hour -> sunset -> blue hour -> night */
const EL_KEYS = [[0, 9], [7, 7], [13, 5.2], [19, 3.2], [24, 0.0], [26, -1.6], [33, -8], [36, -12.5], [39, -15.5], [44, -17]];
export function sunAt(t) {
  for (let i = 0; i < EL_KEYS.length - 1; i++) {
    const a = EL_KEYS[i], b = EL_KEYS[i + 1];
    if (t <= b[0]) { const u = clamp((t - a[0]) / (b[0] - a[0])); const k = u * u * (3 - 2 * u); return lerp(a[1], b[1], k * 0.6 + u * 0.4); }
  }
  return EL_KEYS[EL_KEYS.length - 1][1];
}

function curveOf(pts) { return new THREE.CatmullRomCurve3(pts, false, 'centripetal'); }
for (const s of SHOTS) { s.cp = curveOf(s.pos); s.cl = curveOf(s.look); }

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const vnoise = (x) => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f)) * 2 - 1; };

export function shotIndexAt(t) { for (let i = 0; i < SHOTS.length; i++) if (t < SHOTS[i].t1) return i; return SHOTS.length - 1; }

/** Full state for film time t (seconds). */
export function sampleDirector(t) {
  t = clamp(t, 0, DURATION);
  const si = shotIndexAt(t), s = SHOTS[si];
  const u = clamp((t - s.t0) / (s.t1 - s.t0));
  // ease: blend between linear and smoothstep (keeps constant drone-like velocity with soft in/out)
  const e = lerp(u, easeInOutSoft(u), s.ease);
  const pos = s.cp.getPoint(e), look = s.cl.getPoint(e);
  // handheld / drone sway
  const sw = 0.5 + 0.5 * Math.min(1, pos.y / 30);
  pos.x += vnoise(t * 0.7 + si * 10) * 0.35 * sw; pos.y += vnoise(t * 0.9 + si * 20) * 0.22 * sw; pos.z += vnoise(t * 0.6 + si * 30) * 0.35 * sw;
  look.y += vnoise(t * 0.8 + si * 40) * 0.6;
  const fov = lerp(s.fov[0], s.fov[1], e);
  const roll = vnoise(t * 0.5 + si * 7) * 0.0035;
  const el = sunAt(t);
  // fades: dip to black at the very start / end and a quick dip at hard cuts on big time-of-day jumps
  const toEnd = DURATION - t;
  let fade = smooth(0, 0.9, t) * smooth(0, 1.2, toEnd);
  for (const s2 of SHOTS) { if (s2.t0 > 0) { const d = Math.abs(t - s2.t0); fade *= 1 - 0.0 * (1 - smooth(0, 0.12, d)); } }
  return { pos, look, fov, roll, el, fade, shot: s.name, shotIndex: si, u };
}
function easeInOutSoft(u) { return u * u * (3 - 2 * u); }

/* On-screen titles: [t0, t1, kind, text...] */
export const TITLES = [
  { t0: 1.1, t1: 5.6, kind: 'kicker', text: 'S I N G A P O R E', sub: '1°17′N  103°51′E' },
  { t0: 13.4, t1: 18.2, kind: 'line', text: 'Three towers. One sky.' },
  { t0: 19.6, t1: 24.6, kind: 'line', text: '57 floors above the city.' },
  { t0: 39.8, t1: 44.0, kind: 'end', text: 'MARINA BAY SANDS', sub: 'Where the city meets the sky' },
];
