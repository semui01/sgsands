import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const deg = (d) => d * Math.PI / 180;
export const easeInOut = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/** Seeded PRNG (mulberry32). */
export function rng(seed = 1) {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.gauss = () => { let u = 0, v = 0; while (u === 0) u = f(); while (v === 0) v = f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
  return f;
}

export function hash2i(x, y, seed = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value-noise field, period p lattice cells over [0,1). */
export function valueNoiseTile(u, v, p, seed) {
  const x = u * p, y = v * p;
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const sx = xf * xf * xf * (xf * (xf * 6 - 15) + 10), sy = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p;
  const a = hash2i(x0, y0, seed), b = hash2i(x1, y0, seed), c = hash2i(x0, y1, seed), d = hash2i(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbmTile(u, v, basePeriod, oct, seed, gain = 0.5) {
  let s = 0, a = 1, n = 0, p = basePeriod;
  for (let i = 0; i < oct; i++) { s += a * valueNoiseTile(u, v, p, seed + i * 17); n += a; a *= gain; p *= 2; }
  return s / n;
}

/** 2D non-tileable gradient-ish value noise used for CPU texture painting. */
export function noise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const a = hash2i(xi, yi, seed), b = hash2i(xi + 1, yi, seed), c = hash2i(xi, yi + 1, seed), d = hash2i(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbm2(x, y, oct = 5, seed = 0, gain = .5, lac = 2) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y, seed + i * 31); n += a; a *= gain; x *= lac; y *= lac; }
  return s / n;
}

/** Create a DataTexture from a Uint8 RGBA array. */
export function dataTexture(w, h, data, { repeat = true, srgb = false, mipmaps = true, aniso = 8 } = {}) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mipmaps;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Paint a texture from a per-pixel function f(u,v,x,y) -> [r,g,b,a] (0..1 floats). */
export function paintTexture(w, h, f, opts = {}) {
  const data = new Uint8Array(w * h * 4);
  const out = [0, 0, 0, 1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = f((x + .5) / w, (y + .5) / h, x, y, out);
      const i = (y * w + x) * 4, o = r || out;
      data[i] = clamp(o[0]) * 255 + .5; data[i + 1] = clamp(o[1]) * 255 + .5; data[i + 2] = clamp(o[2]) * 255 + .5; data[i + 3] = clamp(o[3] === undefined ? 1 : o[3]) * 255 + .5;
    }
  }
  return dataTexture(w, h, data, opts);
}

/** Height field (Float32Array w*h, tileable) -> normal-map DataTexture (+ returns it). */
export function normalFromHeight(w, h, hf, strength = 2.0, opts = {}) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xl = hf[y * w + ((x - 1 + w) % w)], xr = hf[y * w + ((x + 1) % w)];
      const yu = hf[((y - 1 + h) % h) * w + x], yd = hf[((y + 1) % h) * w + x];
      let nx = (xl - xr) * strength, ny = (yu - yd) * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      data[i] = (nx * .5 + .5) * 255; data[i + 1] = (ny * .5 + .5) * 255; data[i + 2] = (nz * .5 + .5) * 255; data[i + 3] = 255;
    }
  }
  return dataTexture(w, h, data, opts);
}

export function canvasTexture(w, h, draw, { repeat = false, srgb = true, mipmaps = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso; t.generateMipmaps = mipmaps;
  t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Merge a list of geometries, ensuring only common attributes are kept. */
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export function merge(geos) {
  // keep attributes common to all geometries (position/normal/uv are always ensured)
  let common = null;
  for (const g of geos) { const names = new Set(Object.keys(g.attributes)); common = common ? new Set([...common].filter(n => names.has(n))) : names; }
  for (const n of ['position', 'normal', 'uv']) common.add(n);
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!common.has(k)) g.deleteAttribute(k);
  }
  const allIdx = geos.every(g => g.index);
  const list = allIdx ? geos : geos.map(g => g.index ? g.toNonIndexed() : g);
  return mergeGeometries(list, false);
}

/** Convenience: apply matrix to geometry copy. */
export function xform(geo, { pos, rotY = 0, rotX = 0, rotZ = 0, scale } = {}) {
  const g = geo.clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ'));
  m.compose(pos ? new THREE.Vector3(...pos) : new THREE.Vector3(), q, scale ? (typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale)) : new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/** Build indexed quad/triangle geometry from raw arrays. */
export function geoFromArrays(pos, idx, uv, normals) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (idx) g.setIndex(idx);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); else g.computeVertexNormals();
  return g;
}

/** Loft: sections is array of rings (each array of Vector3), closed rings; returns geometry with UV (u around, v along, in meters if scale given). */
export function loftRings(rings, { closed = true, capStart = false, capEnd = false, uvScale = [1, 1], flip = false } = {}) {
  const pos = [], uv = [], idx = [];
  const n = rings[0].length;
  let vAcc = 0;
  for (let r = 0; r < rings.length; r++) {
    if (r > 0) vAcc += rings[r][0].distanceTo(rings[r - 1][0]);
    let uAcc = 0;
    for (let i = 0; i <= n - (closed ? 0 : 1); i++) {
      const p = rings[r][i % n];
      if (i > 0) uAcc += p.distanceTo(rings[r][(i - 1) % n]);
      pos.push(p.x, p.y, p.z); uv.push(uAcc * uvScale[0], vAcc * uvScale[1]);
    }
  }
  const stride = n + (closed ? 1 : 0);
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < stride - 1; i++) {
    const a = r * stride + i, b = a + 1, c = a + stride, d = c + 1;
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = geoFromArrays(pos, idx, uv);
  return g;
}

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Catmull-Rom helper. */
export function curve(points, closed = false) { return new THREE.CatmullRomCurve3(points.map(p => Array.isArray(p) ? V3(...p) : p), closed, 'centripetal'); }
