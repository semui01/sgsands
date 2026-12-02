import * as THREE from 'three';
import { makeFacade } from './facade.js';
import { applySet } from './textures.js';
import { Builder, boxM, boxB, quadGeo, flatPoly, bandX, wallStrip, cyl, decal, ribbon } from './geo.js';
import { clamp, lerp, smooth, rng, TAU, V3, loftRings } from './util.js';
import { U, patchMaterial, SKY_LIB } from './atmos.js';
import { lightBasic, nightMat } from './lights.js';
import { makeWaterNormalMap } from './water.js';

/* ---------------------------------------------------------------- layout constants (meters) */
export const L = { P: 118, H: 194, t: 21, s: 30, Wz: 38, g: 2, R: 900, y0: 3.2 };
L.top = L.y0 + L.H;           // top of the legs
L.deckY = L.top + 3.4;        // SkyPark deck level
export const arcZ = (x) => -x * x / (2 * L.R);
export const arcRot = (x) => Math.asin(clamp(x / L.R, -0.9, 0.9));
export const SP = { X0: -196, X1: 150, PX0: -178, PX1: -28 };

export function skyHW(x) {
  let w = 24 + 3 * Math.exp(-(((x + 45) / 90) ** 2));
  const c = clamp((-139 - x) / 57, 0, 1);
  w = lerp(w, 2.6, Math.pow(c, 1.55));
  const t = clamp((x - 134) / 16, 0, 1);
  w *= Math.sqrt(Math.max(0, 1 - t * t));
  const c2 = clamp((x - SP.X0) / 5, 0, 1);
  w *= Math.sqrt(Math.max(0, c2 * (2 - c2)));
  return w;
}
function skyDepth(x) {
  const a = smooth(-196, -118, x), b = 1 - smooth(112, 150, x);
  return lerp(1.8, 8.6, a) * lerp(0.5, 1, b);
}
/** pool fraction of half width (0 outside pool) */
export function pwF(x) {
  if (x <= SP.PX0 || x >= SP.PX1) return 0;
  const e = Math.min(x - SP.PX0, SP.PX1 - x);
  return 0.39 * Math.sin(Math.min(e / 7, 1) * Math.PI / 2);
}
/** world z at SkyPark x and half-width fraction f (-1 = bay-side edge, +1 = inland edge) */
export const Zf = (x, f) => arcZ(x) + f * skyHW(x);
const ang = (x) => arcRot(x);

/* ---------------------------------------------------------------- materials */
function std(opts) { return new THREE.MeshStandardMaterial(opts); }
export function makeMBSMaterials(T) {
  const m = {};
  m.hotel = makeFacade({ mode: 0, bayW: 4.5, floorH: 3.53, glassFrac: 0.70, seed: 3, glass: [0.105, 0.15, 0.165], spandrel: [0.46, 0.48, 0.50], mullion: [0.14, 0.16, 0.18], mullionW: 0.028, litProb: 0.46, emit: 1.0, rough: 0.10 });
  m.hotelIn = makeFacade({ mode: 0, bayW: 4.5, floorH: 3.53, glassFrac: 0.74, seed: 8, glass: [0.09, 0.13, 0.15], spandrel: [0.42, 0.43, 0.45], mullion: [0.13, 0.15, 0.17], mullionW: 0.028, litProb: 0.55, emit: 0.9, rough: 0.10 });
  m.legEnd = makeFacade({ mode: 1, bayW: 3.0, floorH: 3.53, spandrel: [0.74, 0.75, 0.77], mullion: [0.28, 0.29, 0.30], roughSpand: 0.36 });
  m.atrium = makeFacade({ mode: 2, bayW: 2.25, floorH: 3.53, glass: [0.06, 0.09, 0.11], mullion: [0.58, 0.59, 0.60], litProb: 0.52, mullionW: 0.07, emit: 0.8 });
  m.hull = makeFacade({ mode: 1, bayW: 3.0, floorH: 2.0, spandrel: [0.86, 0.87, 0.88], mullion: [0.52, 0.53, 0.55], roughSpand: 0.33, envIntensity: 1.1 });
  m.deck = applySet(std({ color: 0xffffff }), T.concreteWhite, 4); m.deck.color.set(0xbdb9b2);
  m.wood = applySet(std({ color: 0xffffff }), T.wood, 12, 1.12);
  m.paving = applySet(std({ color: 0xffffff }), T.paving, 4.8);
  m.grass = applySet(std({ color: 0xffffff }), T.grass, 3);
  m.soil = applySet(std({ color: 0xffffff }), T.soil, 2);
  m.track = applySet(std({ color: 0xffffff }), T.track, 3);
  m.poolTile = applySet(std({ color: 0xffffff }), T.pool, 2.5);
  m.stone = applySet(std({ color: 0xffffff }), T.stone, 3);
  for (const k of ['wood', 'paving', 'track', 'grass', 'soil']) decal(m[k], -2, -2);
  m.glass = std({ color: 0xa8c4d4, metalness: 0.0, roughness: 0.04, transparent: true, opacity: 0.20, side: THREE.DoubleSide, envMapIntensity: 1.6, depthWrite: false });
  m.rail = std({ color: 0xd0d4da, metalness: 0.9, roughness: 0.28 });
  m.white = std({ color: 0xe8e8e6, roughness: 0.42 });
  m.dark = std({ color: 0x1a1c20, roughness: 0.6, metalness: 0.3 });
  m.chrome = std({ color: 0xd8d8dc, metalness: 1, roughness: 0.15 });
  m.lounge = std({ color: 0xf4f4f0, roughness: 0.55 });
  m.umbrella = std({ color: 0xf2eadb, roughness: 0.8, side: THREE.DoubleSide });
  m.warmGlow = lightBasic([1.0, 0.62, 0.30], 1.6, 'win');
  m.coolGlow = lightBasic([0.45, 0.8, 1.0], 2.2, 'lamp');
  m.bollard = lightBasic([1.0, 0.72, 0.4], 14, 'lamp');
  m.edgeLED = lightBasic([0.55, 0.8, 1.0], 3.0, 'lamp');
  return m;
}

/* ---------------------------------------------------------------- towers */
function legFaces(sign) {
  const { t, s, Wz, g, H } = L;
  const Wb2 = t + s + g / 2;
  const xo0 = sign * Wb2, xi0 = sign * (Wb2 - t), xo1 = sign * (Wb2 - s), xi1 = sign * (Wb2 - s - t);
  const z0 = -Wz / 2, z1 = Wz / 2;
  const nOut = [sign * H, s, 0], nIn = [-sign * H, -s, 0];
  return {
    outer: quadGeo([xo0, 0, z0], [xo0, 0, z1], [xo1, H, z1], [xo1, H, z0], nOut, [0, 0, Wz, 0, Wz, H, 0, H]),
    inner: quadGeo([xi0, 0, z0], [xi0, 0, z1], [xi1, H, z1], [xi1, H, z0], nIn, [0, 0, Wz, 0, Wz, H, 0, H]),
    front: quadGeo([xo0, 0, z0], [xi0, 0, z0], [xi1, H, z0], [xo1, H, z0], [0, 0, -1], [0, 0, L.t, 0, L.t, H, 0, H]),
    back: quadGeo([xo0, 0, z1], [xi0, 0, z1], [xi1, H, z1], [xo1, H, z1], [0, 0, 1], [0, 0, L.t, 0, L.t, H, 0, H]),
    cap: quadGeo([xo1, H, z0], [xo1, H, z1], [xi1, H, z1], [xi1, H, z0], [0, 1, 0]),
  };
}
export function towerMatrix(k) {
  const cx = (k - 1) * L.P;
  const m = new THREE.Matrix4().makeRotationY(arcRot(cx));
  m.setPosition(cx, L.y0, arcZ(cx));
  return m;
}
export function buildTowers(M) {
  const b = new Builder();
  const rec = 2.5;
  for (let k = 0; k < 3; k++) {
    const mat = towerMatrix(k);
    for (const sign of [-1, 1]) {
      const f = legFaces(sign);
      for (const key of ['outer', 'inner', 'front', 'back', 'cap']) f[key].applyMatrix4(mat);
      b.add(M.hotel, f.outer); b.add(M.hotelIn, f.inner);
      b.add(M.legEnd, f.front); b.add(M.legEnd, f.back); b.add(M.white, f.cap);
    }
    // atrium glass walls (trapezoids) recessed from both ends
    const Wb2 = L.t + L.s + L.g / 2, xi0 = Wb2 - L.t, xi1 = L.g / 2, H = L.H;
    for (const zs of [-1, 1]) {
      const z = zs * (L.Wz / 2 - rec);
      const q = quadGeo([-xi0, 0, z], [xi0, 0, z], [xi1, H, z], [-xi1, H, z], [0, 0, zs], [0, 0, xi0 * 2, 0, xi1 * 2 + (xi0 - xi1) * 0, H, 0, H]);
      // use affine UV: u = x + xi0
      const uv = q.attributes.uv; const pos = q.attributes.position;
      for (let i = 0; i < 4; i++) uv.setXY(i, pos.getX(i) + xi0, pos.getY(i));
      q.applyMatrix4(mat);
      b.add(M.atrium, q);
    }
  }
  const g = b.build('towers');
  return g;
}

/* ---------------------------------------------------------------- pool water shader */
export function makePoolWater() {
  const wn = makeWaterNormalMap(256);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(uniforms, { uWN: { value: wn }, uLight: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: new THREE.Color(0, 0, 0) }, uTint: { value: new THREE.Color(0.02, 0.32, 0.36) } });
  for (const k of Object.keys(U)) uniforms[k] = U[k];
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vWP;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `${SKY_LIB}
      uniform sampler2D uWN; uniform vec3 uLight, uGlow, uTint; varying vec3 vWP;
      #include <fog_pars_fragment>
      void main(){
        vec3 V = normalize(cameraPosition - vWP);
        vec2 g = (texture2D(uWN, vWP.xz * 0.30 + vec2(uTime*0.018, uTime*0.011)).xy * 2.0 - 1.0 + texture2D(uWN, vWP.xz * 0.77 - vec2(uTime*0.028, -uTime*0.02)).xy * 2.0 - 1.0) * 0.055;
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float cosT = max(dot(N, V), 0.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.01;
        vec3 refl = skyRadiance(normalize(R), 1.0);
        vec3 body = uTint * uLight + uGlow;
        vec3 col = refl * F + body * (1.0 - F) * 0.85;
        float a = clamp(F + (1.0 - F) * 0.42, 0.0, 1.0);
        vec3 fT, fI;
        #ifdef USE_FOG
          atmosFog(vWP, fT, fI);
        #else
          fT = vec3(1.0); fI = vec3(0.0);
        #endif
        col = col * fT + fI * a;
        gl_FragColor = vec4(col, a);
      }`,
  });
  return mat;
}

/** Pool floor tile material with animated caustics (patched standard material). */
function makePoolFloor(M) {
  const mat = M.poolTile.clone();
  patchMaterial(mat, 'poolfloor', (shader) => {
    shader.uniforms.uTime = U.uTime; shader.uniforms.uCaus = U.uCaus; shader.uniforms.uGlowF = U.uPoolGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uCaus; uniform vec3 uGlowF; varying vec3 vPW;
        float caus(vec2 p, float t){
          vec2 q = p * 1.1; float c = 0.0;
          for (int i = 0; i < 3; i++){ float fi = float(i);
            q += vec2(sin(q.y * 1.7 + t * (0.7 + fi * 0.2) + fi * 2.0), cos(q.x * 1.5 - t * (0.6 + fi * 0.15) + fi)) * 0.33;
            float r = 1.0 - abs(sin(q.x * 2.6) * sin(q.y * 2.4 + fi));
            c += pow(r, 10.0 + fi * 3.0);
          }
          return c * 0.8;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (uCaus * caus(vPW.xz, uTime) + uGlowF * 2.5);`);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPW = (modelMatrix * vec4(position, 1.0)).xyz;');
  });
  return mat;
}

/* ---------------------------------------------------------------- furniture geometry */
function loungerGeo() {
  const parts = [];
  const add = (g) => { parts.push(g.index ? g.toNonIndexed() : g); };
  // base pad
  let g = new THREE.BoxGeometry(0.62, 0.07, 1.15); g.translate(0, 0.30, -0.28); add(g);
  // back rest
  g = new THREE.BoxGeometry(0.62, 0.07, 0.85); g.rotateX(0.95); g.translate(0, 0.52, 0.52); add(g);
  // legs frame
  for (const sx of [-0.28, 0.28]) for (const sz of [-0.72, 0.15]) { g = new THREE.BoxGeometry(0.04, 0.28, 0.04); g.translate(sx, 0.14, sz); add(g); }
  for (const p of parts) { for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv'].includes(k)) p.deleteAttribute(k); }
  return mergeG(parts);
}
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
function mergeG(parts) { return mergeGeometries(parts, false); }
function umbrellaGeo() {
  const parts = [];
  let g = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6); g.translate(0, 1.2, 0); parts.push(g.toNonIndexed());
  g = new THREE.ConeGeometry(1.75, 0.55, 16, 1, true); g.translate(0, 2.55, 0); parts.push(g.toNonIndexed());
  return mergeG(parts);
}
function instanced(geo, mat, matrices, { cast = true, receive = true, colors } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((mt, i) => m.setMatrixAt(i, mt));
  if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
  m.instanceMatrix.needsUpdate = true; m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere();
  return m;
}

/* ---------------------------------------------------------------- SkyPark */
export function buildSkyPark(M, foliage, T) {
  const root = new THREE.Group(); root.name = 'skypark';
  const b = new Builder();
  const { deckY } = L, { X0, X1, PX0, PX1 } = SP;
  const rnd = rng(2024);

  /* hull */
  {
    const N = 240, MM = 26, edgeT = 1.15, rings = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = X0 + (X1 - X0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
      const w = skyHW(x), d = skyDepth(x), zc = arcZ(x), ring = [];
      ring.push(V3(x, deckY, zc - w));
      for (let j = 0; j <= MM; j++) {
        const a = -1 + 2 * j / MM, s = Math.sin(a * Math.PI / 2);
        const yb = deckY - edgeT - (d - edgeT) * Math.pow(Math.max(1 - s * s, 0), 0.8);
        ring.push(V3(x, yb, zc + s * w));
      }
      ring.push(V3(x, deckY, zc + w));
      rings.push(ring);
    }
    let hg = loftRings(rings, { closed: false, uvScale: [1, 1] });
    // swap uv so u = along x (panel columns), v = across
    // orient normals outward: bottom vertex normal must point down
    const nrm = hg.attributes.normal, pos = hg.attributes.position;
    let lo = 0; for (let i = 0; i < pos.count; i++) if (pos.getY(i) < pos.getY(lo)) lo = i;
    if (nrm.getY(lo) > 0) { const ii = hg.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } hg.computeVertexNormals(); }
    b.add(M.hull, hg);
  }

  /* deck base */
  const north = [], south = [];
  for (let x = X0; x <= X1 + 0.01; x += 2) {
    const xx = Math.min(x, X1);
    north.push([xx, Zf(xx, -1 + pwF(xx))]); south.push([xx, Zf(xx, 1)]);
  }
  const dedupe = (pts) => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.02);
  const outline = dedupe([...north, ...south.reverse()]);
  b.add(M.deck, flatPoly(outline, deckY));

  /* zones: fractions of half width */
  const band = (x0, x1, fA, fB, y, mat, step = 2.5, flags = {}) => {
    const A = typeof fA === 'function' ? fA : () => fA, B = typeof fB === 'function' ? fB : () => fB;
    b.add(mat, bandX(x0, x1, (x) => Zf(x, A(x)), (x) => Zf(x, B(x)), y, step), flags);
  };
  const fN = (x) => -1 + pwF(x);
  band(X0 + 6, X1 - 10, (x) => fN(x) + 0.004, -0.27, deckY + 0.02, M.wood, 2.5);         // north wood deck
  band(X0 + 12, X1 - 12, 0.34, 0.72, deckY + 0.02, M.wood, 2.5);                          // south terrace
  band(X0 + 20, X1 - 14, 0.22, 0.335, deckY + 0.02, M.paving, 2.5);                        // path
  band(X0 + 24, X1 - 18, 0.76, 0.90, deckY + 0.025, M.track, 2.5);                         // jogging track
  // planting belt (raised)
  const beltY = deckY + 0.32;
  band(X0 + 22, X1 - 16, -0.24, 0.20, beltY, M.grass, 2.5);
  for (const f of [-0.24, 0.20]) {
    const pts = []; for (let x = X0 + 22; x <= X1 - 16; x += 2.5) pts.push([x, Zf(x, f)]);
    b.add(M.stone, wallStrip(pts, deckY, beltY, { flip: f > 0 }));
  }

  /* pool */
  const poolY = deckY - 0.07, floorY = deckY - 1.4;
  const poolMat = makePoolWater(); root.userData.poolMat = poolMat; const floorMat = makePoolFloor(M);
  {
    const wat = bandX(PX0, PX1, (x) => Zf(x, -1), (x) => Zf(x, -1 + pwF(x)), poolY, 1.0);
    const wm = new THREE.Mesh(wat, poolMat); wm.layers.set(0); wm.renderOrder = 5; wm.name = 'poolWater'; root.add(wm);
    b.add(floorMat, bandX(PX0, PX1, (x) => Zf(x, -1), (x) => Zf(x, -1 + pwF(x)), floorY, 1.0));
    const inner = []; for (let x = PX0; x <= PX1; x += 1.0) inner.push([x, Zf(x, -1 + pwF(x))]);
    b.add(floorMat, wallStrip(inner, floorY, deckY, { flip: false }));
    // coping stripe
    b.add(M.white, bandX(PX0 + 6, PX1 - 6, (x) => Zf(x, -1 + pwF(x)), (x) => Zf(x, -1 + pwF(x) + 0.012), deckY + 0.035, 2));
  }

  /* balustrade (glass + rail) around the deck except over the pool */
  {
    const loops = [];
    const south = []; for (let x = X0 + 1; x <= X1 - 0.2; x += 1.5) south.push([x, Zf(x, 0.975)]);
    loops.push(south);
    const nW = []; for (let x = X0 + 1; x <= PX0 - 3; x += 1.5) nW.push([x, Zf(x, -0.975)]); loops.push(nW);
    const nE = []; for (let x = PX1 + 3; x <= X1 - 0.2; x += 1.5) nE.push([x, Zf(x, -0.975)]); loops.push(nE);
    for (const pts of loops) {
      if (pts.length < 2) continue;
      b.add(M.glass, wallStrip(pts, deckY + 0.05, deckY + 1.15), { cast: false });
      b.add(M.rail, wallStrip(pts, deckY + 1.15, deckY + 1.21), { cast: false });
      b.add(M.rail, wallStrip(pts, deckY + 1.21, deckY + 1.15, { flip: true }), { cast: false });
    }
    // edge LED under-lip
    const lip = []; for (let x = X0 + 2; x <= X1 - 2; x += 2) lip.push([x, Zf(x, 1.0)]);
    const lip2 = []; for (let x = X0 + 2; x <= X1 - 2; x += 2) lip2.push([x, Zf(x, -1.0)]);
    for (const pts of [lip, lip2]) {
      b.add(M.edgeLED, wallStrip(pts, deckY - 0.55, deckY - 0.43), { cast: false, receive: false });
    }
  }

  /* bollard lights along the path */
  {
    const mats = [], g = cyl(0.07, 0.07, 0.55, 6);
    for (let x = X0 + 24; x < X1 - 16; x += 6) for (const f of [0.21, 0.345]) {
      const m = new THREE.Matrix4().makeRotationY(ang(x)); m.setPosition(x, deckY + 0.02, Zf(x, f)); mats.push(m);
    }
    const im = instanced(g, M.bollard, mats, { cast: false, receive: false }); root.add(im);
  }

  /* loungers + umbrellas */
  {
    const lg = loungerGeo(), mats = [], umb = [], rr = rng(5);
    for (let x = PX0 + 8; x < PX1 - 6; x += 2.35) {
      for (const f of [-0.45, -0.37]) {
        const m = new THREE.Matrix4().makeRotationY(ang(x) + (rr() - 0.5) * 0.06 + Math.PI);   // head toward the inland side
        m.setPosition(x + (rr() - 0.5) * 0.15, deckY + 0.025, Zf(x, f)); mats.push(m);
      }
      if (Math.round((x - PX0) / 2.35) % 5 === 0) { const m = new THREE.Matrix4().makeRotationY(rr() * 6); m.setPosition(x + 1.1, deckY + 0.025, Zf(x, -0.41)); umb.push(m); }
    }
    root.add(instanced(lg, M.lounge, mats));
    root.add(instanced(umbrellaGeo(), M.umbrella, umb));
    // terrace loungers on the south wood deck
    const mats2 = [];
    for (let x = X0 + 40; x < X1 - 20; x += 3.0) if (rr() < 0.55) { const m = new THREE.Matrix4().makeRotationY(ang(x) + (rr() < 0.5 ? 0 : Math.PI)); m.setPosition(x, deckY + 0.025, Zf(x, 0.52)); mats2.push(m); }
    root.add(instanced(lg, M.lounge, mats2));
  }

  /* trees, palms, shrubs on the belt; people */
  {
    const rr = rng(88);
    const yb = deckY + 0.30;
    for (let i = 0; i < 150; i++) {
      const x = lerp(-150, 128, rr()), f = lerp(-0.2, 0.16, rr());
      const k = rr(); const s = lerp(0.7, 1.15, rr());
      if (k < 0.36) foliage.tree('palm', x, yb, Zf(x, f), 6.5 * s + 3, rr() * TAU);
      else if (k < 0.62) foliage.tree('rain', x, yb, Zf(x, f), 7.0 * s + 1.5, rr() * TAU, lerp(1.0, 1.5, rr()));
      else foliage.tree('shrub', x, yb, Zf(x, f), 1.7 * s + 0.4, rr() * TAU, lerp(1.0, 1.7, rr()));
    }
    for (let x = X0 + 24; x < X1 - 18; x += 1.7) { foliage.tree('shrub', x, yb, Zf(x, -0.235 + rr() * 0.02), 0.8 + rr() * 0.4, rr() * TAU, 1.5); foliage.tree('shrub', x + 0.8, yb, Zf(x, 0.195 - rr() * 0.02), 0.8 + rr() * 0.4, rr() * TAU, 1.5); }
    // people
    const camNear = (x, z) => { for (let u = 0; u <= 1; u += 0.1) { const cx = lerp(-34, -128, u), cz = lerp(-13.8, -21.6, u); if (Math.abs(x - cx) < 10 && Math.abs(z - cz) < 6.5) return true; } return false; };
    for (let i = 0; i < 70; i++) {
      const x = lerp(PX0 + 6, PX1 - 6, rr()), f = lerp(-0.58, -0.30, rr());
      if (camNear(x, Zf(x, f))) continue;
      foliage.tree('person', x, deckY + 0.02, Zf(x, f), lerp(0.93, 1.06, rr()), rr() * TAU, lerp(0.9, 1.15, rr()));
    }
    for (let i = 0; i < 14; i++) {
      const x = lerp(PX0 + 10, PX1 - 10, rr()), f = lerp(-0.95, -0.7, rr());
      foliage.tree('person', x, deckY - 0.62, Zf(x, f), 0.98, rr() * TAU, 1);        // waist-deep in the pool
    }
    for (let i = 0; i < 40; i++) {
      const x = lerp(X0 + 30, X1 - 20, rr()), f = lerp(0.22, 0.9, rr());
      foliage.tree('person', x, deckY + 0.02, Zf(x, f), lerp(0.92, 1.05, rr()), rr() * TAU, 1);
    }
  }

  /* Cé La Vi pavilion + observation platform on the cantilever */
  {
    const cx = -158, cz = Zf(cx, 0.46), a = ang(cx);
    const grp = new THREE.Group(); grp.position.set(cx, deckY, cz); grp.rotation.y = a;
    const Wp = 24, Dp = 11, Hp = 4.2;
    const bb = new Builder();
    bb.add(M.wood, boxM(Wp + 6, 0.12, Dp + 5, { y: 0.07 }), { cast: false });
    // glass walls (3 sides), interior glow, roof
    bb.add(M.glass, boxM(Wp, Hp, Dp, { y: Hp / 2 + 0.1 }), { cast: false });
    bb.add(M.warmGlow, boxM(Wp - 0.6, Hp - 0.7, Dp - 0.6, { y: Hp / 2 + 0.1 }), { cast: false, receive: false });
    bb.add(M.white, boxM(Wp + 5, 0.28, Dp + 4.5, { y: Hp + 0.45 }));
    bb.add(M.white, boxM(Wp + 5, 0.55, 0.3, { y: Hp + 0.6, z: -(Dp + 4.5) / 2 }));
    for (let i = -4; i <= 4; i++) bb.add(M.rail, cyl(0.08, 0.08, Hp, 8, { x: i * (Wp / 8), z: Dp / 2 + 0.2, y: 0.1 }), {});
    // bar island + tables
    bb.add(M.dark, boxM(10, 1.1, 1.4, { y: 0.7, z: 1.5 }));
    for (let i = 0; i < 9; i++) { const tx = -Wp / 2 + 2 + i * 2.7; bb.add(M.white, cyl(0.45, 0.45, 0.04, 12, { x: tx, z: -Dp / 2 - 2.2 + (i % 2) * 1.8, y: 0.78 })); bb.add(M.rail, cyl(0.03, 0.03, 0.75, 6, { x: tx, z: -Dp / 2 - 2.2 + (i % 2) * 1.8, y: 0.05 })); }
    grp.add(bb.build('celavi')); root.add(grp);
  }

  root.add(b.build('skypark-main'));
  return root;
}
