import * as THREE from 'three';
import { clamp, fbmTile, valueNoiseTile, hash2i, dataTexture, normalFromHeight, TAU } from './util.js';

/** Build a PBR texture set from per-pixel callbacks on a tileable grid.
 *  fn(u, v, x, y) -> { h, c:[r,g,b] (linear 0..1), r: roughness }  */
function pbrSet(size, fn, { normalStrength = 3, srgbAlbedo = true } = {}) {
  const alb = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4), hf = new Float32Array(size * size);
  const lin2srgb = (c) => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn((x + 0.5) / size, (y + 0.5) / size, x, y);
    const i = (y * size + x) * 4;
    alb[i] = clamp(lin2srgb(o.c[0])) * 255; alb[i + 1] = clamp(lin2srgb(o.c[1])) * 255; alb[i + 2] = clamp(lin2srgb(o.c[2])) * 255; alb[i + 3] = 255;
    const r = clamp(o.r) * 255; rgh[i] = r; rgh[i + 1] = r; rgh[i + 2] = r; rgh[i + 3] = 255;
    hf[y * size + x] = o.h;
  }
  const map = dataTexture(size, size, alb, { repeat: true, srgb: true });
  const roughnessMap = dataTexture(size, size, rgh, { repeat: true, srgb: false });
  const normalMap = normalFromHeight(size, size, hf, normalStrength, { repeat: true });
  return { map, normalMap, roughnessMap };
}

const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export function concreteSet(size = 512, base = [0.34, 0.34, 0.33]) {
  return pbrSet(size, (u, v) => {
    const n1 = fbmTile(u, v, 3, 4, 3), n2 = fbmTile(u, v, 24, 3, 9), pores = valueNoiseTile(u, v, 96, 5);
    const stain = fbmTile(u, v, 2, 3, 21);
    let k = 0.82 + 0.35 * (n1 - 0.5) + 0.12 * (n2 - 0.5) - (pores > 0.86 ? 0.18 : 0) - 0.12 * Math.max(stain - 0.55, 0);
    return { h: n2 * 0.5 + n1 * 0.3 - (pores > 0.86 ? 0.4 : 0), c: mulc(base, k), r: 0.82 + 0.15 * (n2 - 0.5) };
  }, { normalStrength: 2.2 });
}

export function pavingSet(size = 512, base = [0.46, 0.45, 0.43], tiles = 8, grout = [0.12, 0.12, 0.12]) {
  return pbrSet(size, (u, v, x, y) => {
    const tx = u * tiles, ty = v * tiles;
    const fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
    const id = hash2i(Math.floor(tx), Math.floor(ty), 5);
    const e = Math.min(fx, 1 - fx, fy, 1 - fy);
    const gw = 0.028;
    const g = e < gw ? 1 : e < gw * 1.8 ? 1 - (e - gw) / (gw * 0.8) : 0;
    const speck = valueNoiseTile(u, v, 128, 11), n = fbmTile(u, v, 8, 4, 31);
    const tone = 0.82 + 0.3 * (id - 0.5) + 0.22 * (n - 0.5) + (speck > 0.8 ? 0.1 : 0) - (speck < 0.15 ? 0.08 : 0);
    const c = mixc(mulc(base, tone), grout, g);
    return { h: (1 - g) * 0.6 + n * 0.15, c, r: g > 0.5 ? 0.95 : 0.55 + 0.25 * n };
  }, { normalStrength: 3.5 });
}

export function asphaltSet(size = 512) {
  return pbrSet(size, (u, v) => {
    const n1 = fbmTile(u, v, 4, 4, 41), sp = valueNoiseTile(u, v, 160, 17), sp2 = valueNoiseTile(u, v, 90, 3);
    const k = 0.85 + 0.35 * (n1 - 0.5) + (sp > 0.82 ? 0.32 : 0) + (sp2 > 0.9 ? 0.4 : 0) - (sp < 0.12 ? 0.2 : 0);
    return { h: sp * 0.7 + sp2 * 0.3, c: mulc([0.05, 0.05, 0.052], k), r: 0.78 + 0.18 * (1 - sp) };
  }, { normalStrength: 2.6 });
}

export function grassSet(size = 512) {
  return pbrSet(size, (u, v) => {
    const a = fbmTile(u, v, 6, 5, 61), b = valueNoiseTile(u, v, 200, 71), c2 = fbmTile(u, v, 3, 3, 81);
    const blade = Math.pow(b, 2.0);
    const col = mixc([0.035, 0.11, 0.025], [0.12, 0.25, 0.045], clamp(a * 1.3 - 0.1));
    const k = 0.7 + 0.5 * blade + 0.25 * (c2 - 0.5);
    return { h: b * 0.6 + a * 0.4, c: mulc(col, k), r: 0.88 };
  }, { normalStrength: 3.0 });
}

export function woodSet(size = 1024, boardsAcross = 8, boardLen = 6) {
  return pbrSet(size, (u, v) => {
    // boards run along u; staggered joints
    const bi = Math.floor(v * boardsAcross), fy = v * boardsAcross - bi;
    const shift = hash2i(bi, 1, 7);
    const uu = (u * boardLen + shift * boardLen * 0.5);
    const seg = Math.floor(uu), fx = uu - seg;
    const id = hash2i(bi, seg, 19);
    const gap = Math.min(fy, 1 - fy) < 0.045 ? 1 : 0;
    const joint = fx < 0.006 || fx > 0.994 ? 1 : 0;
    const grain = fbmTile(u * 1.0, v * 1.0, 6, 3, 101 + bi) * 0.5 + valueNoiseTile((u * 4 + id) % 1, v * 80 % 1 + 0.001, 64, 5) * 0.5;
    const streak = valueNoiseTile((u + id) % 1, (v * 60) % 1, 40, 33 + Math.floor(id * 7));
    const tone = 0.75 + 0.5 * id + 0.3 * (grain - 0.5) + 0.15 * (streak - 0.5);
    let c = mulc([0.30, 0.17, 0.085], tone);
    c = mixc(c, [0.02, 0.012, 0.008], gap * 0.92 + joint * 0.6);
    return { h: 1 - gap * 0.9 - joint * 0.7 + (streak - 0.5) * 0.08, c, r: 0.50 + 0.25 * grain + gap * 0.3 };
  }, { normalStrength: 3.5 });
}

export function poolTileSet(size = 512, tiles = 24) {
  return pbrSet(size, (u, v) => {
    const tx = u * tiles, ty = v * tiles, fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
    const id = hash2i(Math.floor(tx), Math.floor(ty), 77);
    const e = Math.min(fx, 1 - fx, fy, 1 - fy), g = e < 0.06 ? 1 : 0;
    const base = mixc([0.55, 0.80, 0.82], [0.80, 0.92, 0.90], id);
    return { h: 1 - g * 0.8, c: mixc(base, [0.62, 0.66, 0.65], g), r: 0.28 + g * 0.5 };
  }, { normalStrength: 2.0 });
}

export function trackSet(size = 256) {
  return pbrSet(size, (u, v) => {
    const sp = valueNoiseTile(u, v, 100, 51), n = fbmTile(u, v, 6, 3, 13);
    const k = 0.85 + 0.35 * (n - 0.5) + (sp > 0.75 ? 0.25 : 0) - (sp < 0.2 ? 0.2 : 0);
    return { h: sp, c: mulc([0.30, 0.075, 0.045], k), r: 0.82 };
  }, { normalStrength: 2.0 });
}

export function soilSet(size = 256) {
  return pbrSet(size, (u, v) => {
    const sp = valueNoiseTile(u, v, 90, 52), n = fbmTile(u, v, 8, 4, 14);
    return { h: sp * 0.6 + n * 0.4, c: mulc([0.055, 0.04, 0.03], 0.7 + 0.8 * n + 0.3 * (sp > 0.8 ? 1 : 0)), r: 0.95 };
  }, { normalStrength: 3.0 });
}

export function stoneSet(size = 512, base = [0.55, 0.50, 0.42]) {
  return pbrSet(size, (u, v) => {
    const n1 = fbmTile(u, v, 4, 5, 91), vein = Math.abs(fbmTile(u, v, 6, 3, 93) - 0.5);
    const k = 0.85 + 0.3 * (n1 - 0.5) - (vein < 0.02 ? 0.12 : 0);
    return { h: n1 * 0.4, c: mulc(base, k), r: 0.62 + 0.2 * (n1 - 0.5) };
  }, { normalStrength: 1.4 });
}

/** Leaf-mass texture: dense small leaves; returns albedo + normal + roughness (opaque; used on foliage blobs). */
export function leafSet(size = 512, hue = 0) {
  const R = (s) => hash2i(s, 3, 9);
  return pbrSet(size, (u, v, x, y) => {
    // layered leaf cells
    let h = 0, shade = 0;
    for (let L = 0; L < 3; L++) {
      const n = 14 + L * 10, cx = Math.floor(u * n), cy = Math.floor(v * n);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx, iy = cy + dy;
        const px = (ix + 0.2 + 0.6 * hash2i(ix, iy, 100 + L)) / n, py = (iy + 0.2 + 0.6 * hash2i(ix, iy, 200 + L)) / n;
        const ang = hash2i(ix, iy, 300 + L) * TAU;
        let ddx = u - px, ddy = v - py; ddx -= Math.round(ddx); ddy -= Math.round(ddy);
        const lx = (ddx * Math.cos(ang) + ddy * Math.sin(ang)) * n, ly = (-ddx * Math.sin(ang) + ddy * Math.cos(ang)) * n;
        const d = (lx * lx) / 0.55 + (ly * ly) / 0.14;
        if (d < 1) { const hh = (1 - d) * (0.5 + L * 0.25) + L * 0.15; if (hh > h) { h = hh; shade = hash2i(ix, iy, 400 + L); } }
      }
    }
    const base = mixc([0.025, 0.09, 0.02], [0.09, 0.20, 0.035 + hue * 0.02], shade);
    const k = 0.35 + 1.1 * h;
    return { h, c: mulc(base, k), r: 0.62 };
  }, { normalStrength: 4.0 });
}

/** Frond/leaf card with alpha (palms). Returns DataTexture RGBA (albedo sRGB with alpha). */
export function frondTexture(w = 128, h = 512) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h;       // v: 0 = base, 1 = tip
    const rach = Math.abs(u - 0.5);
    // leaflets: diagonal stripes either side of the rachis
    const side = u < 0.5 ? -1 : 1;
    const leafletPhase = (v * 26 + side * rach * 6.0);
    const lf = leafletPhase - Math.floor(leafletPhase);
    const widthAtV = 0.46 * (Math.sin(Math.PI * Math.pow(clamp(v), 0.75)) * 0.9 + 0.1);
    const inside = rach < widthAtV;
    const leaflet = Math.abs(lf - 0.5) < (0.42 - rach * 0.25) ? 1 : 0;
    const mid = rach < 0.012 ? 1 : 0;
    const a = inside && (leaflet || mid) ? 1 : 0;
    const shade = 0.6 + 0.5 * hash2i(Math.floor(leafletPhase), side + 2, 5) + (mid ? 0.2 : 0);
    const i = (y * w + x) * 4;
    const g = clamp(0.30 * shade) , r = clamp(0.12 * shade), b = clamp(0.045 * shade);
    data[i] = Math.pow(r, 1 / 2.2) * 255; data[i + 1] = Math.pow(g, 1 / 2.2) * 255; data[i + 2] = Math.pow(b, 1 / 2.2) * 255; data[i + 3] = a ? 255 : 0;
  }
  const t = dataTexture(w, h, data, { repeat: false, srgb: true });
  return t;
}

export function makeTextures() {
  const T = {};
  T.concrete = concreteSet(512);
  T.concreteWhite = concreteSet(512, [0.62, 0.62, 0.61]);
  T.paving = pavingSet(512, [0.50, 0.48, 0.45], 8);
  T.pavingDark = pavingSet(512, [0.20, 0.20, 0.21], 8, [0.05, 0.05, 0.05]);
  T.asphalt = asphaltSet(512);
  T.grass = grassSet(512);
  T.wood = woodSet(1024, 8, 5);
  T.pool = poolTileSet(512, 24);
  T.track = trackSet(256);
  T.soil = soilSet(256);
  T.stone = stoneSet(512, [0.62, 0.57, 0.48]);
  T.leaf = leafSet(512);
  T.frond = frondTexture();
  return T;
}

/** Apply a texture set to a MeshStandardMaterial; 1 uv unit = meters (mu along u, mv along v). */
export function applySet(mat, set, mu = 4, mv = mu) {
  for (const k of ['map', 'normalMap', 'roughnessMap']) {
    const t = set[k].clone(); t.needsUpdate = true; t.repeat.set(1 / mu, 1 / mv);
    mat[k] = t;
  }
  mat.roughness = 1.0;
  return mat;
}
