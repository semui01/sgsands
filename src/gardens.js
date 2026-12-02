import * as THREE from 'three';
import { makeFacade } from './facade.js';
import { applySet } from './textures.js';
import { Builder, cyl, boxM, decal } from './geo.js';
import { rng, lerp, TAU, V3, smooth, clamp, canvasTexture } from './util.js';
import { U, patchMaterial } from './atmos.js';
import { lightBasic, nightMat } from './lights.js';
import { QY } from './ground.js';

export const GROVE = { x: 585, z: 215 };
const POS = [
  // x, z (relative to grove centre), height, canopy radius, colour index
  [0, 0, 50, 17, 0], [-34, 18, 46, 15, 1], [30, -22, 42, 14, 2], [-12, -40, 38, 13, 3], [42, 26, 36, 13, 1], [-62, -8, 33, 12, 2],
  [60, -2, 30, 12, 3], [-40, 52, 30, 11, 0], [18, 56, 28, 11, 2], [-82, 34, 26, 10, 1], [82, 40, 26, 10, 0], [-24, -78, 25, 10, 3],
  [30, -70, 25, 10, 1], [96, -30, 22, 9, 2], [-100, -22, 22, 9, 3], [8, 88, 22, 9, 1], [-60, 80, 20, 8, 0], [70, 82, 20, 8, 3],
];
const COLS = [[1.0, 0.12, 0.62], [0.5, 0.15, 1.0], [0.1, 0.55, 1.0], [0.15, 0.95, 0.5]];

function trunkMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  patchMaterial(m, 'supertrunk', (shader) => {
    shader.uniforms.uNoise = U.uNoise; shader.uniforms.uLamp = U.uLamp;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTU = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vTU; uniform sampler2D uNoise; uniform float uLamp;
      float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float n = texture2D(uNoise, vTU * vec2(0.09, 0.05)).r, n2 = texture2D(uNoise, vTU * vec2(0.42, 0.25)).g;
          vec3 leaf = mix(vec3(0.012, 0.05, 0.012), vec3(0.06, 0.16, 0.035), n * 0.8 + n2 * 0.5);
          // flower specks
          vec2 cell = floor(vTU * vec2(1.2, 0.9)); float r = hh(cell); vec2 f = fract(vTU * vec2(1.2, 0.9)) - 0.5;
          float fl = smoothstep(0.30, 0.0, length(f)) * step(0.80, r);
          vec3 fc = mix(vec3(0.7, 0.07, 0.25), vec3(0.9, 0.35, 0.05), hh(cell + 3.7));
          leaf = mix(leaf, fc, fl * 0.85);
          // concrete rings
          float ring = smoothstep(0.0, 0.04, abs(fract(vTU.y / 5.5) - 0.5) - 0.46) ;
          diffuseColor.rgb = mix(leaf, vec3(0.22, 0.22, 0.21), clamp(ring * 2.0, 0.0, 1.0) * 0.8);
        }`);
  });
  return m;
}

export function buildSupertrees(T) {
  const root = new THREE.Group(); root.name = 'supertrees';
  root.position.set(GROVE.x, QY, GROVE.z);
  const trunkM = trunkMaterial();
  const steel = new THREE.MeshStandardMaterial({ color: 0x8e9298, metalness: 0.85, roughness: 0.4 });
  const canopyM = trunkMaterial(); canopyM.side = THREE.DoubleSide;
  const b = new Builder();
  const rnd = rng(66);
  const lights = COLS.map(c => { const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); nightMat(m, c, 1.1, 'show'); return m; });
  const skinTex = canvasTexture(64, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0.9)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, { srgb: false, mipmaps: false });
  const skins = COLS.map(c => { const m = new THREE.MeshBasicMaterial({ map: skinTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: 0xffffff, toneMapped: false }); nightMat(m, c, 0.34, 'show'); return m; });
  for (const [px, pz, H, Rc, ci] of POS) {
    const g = new THREE.Group(); g.position.set(px, 0, pz);
    // trunk (hyperboloid-like, thicker)
    const prof = [[0.090, 0], [0.066, 0.1], [0.043, 0.45], [0.038, 0.7], [0.054, 0.92], [0.072, 1.0]].map(p => new THREE.Vector2(Math.max(1.3, p[0] * H), p[1] * H));
    const lathe = new THREE.LatheGeometry(prof, 24); { const uv = lathe.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * H); }
    const tm = new THREE.Mesh(lathe, trunkM); tm.castShadow = tm.receiveShadow = true; g.add(tm);
    // canopy: bowl shell (planted underside) + steel ribs
    const bowlPts = []; for (let k = 0; k <= 10; k++) { const s2 = k / 10, r = 2.6 + (Rc - 2.6) * s2, y = H + Rc * 0.42 * Math.pow(s2, 1.6) - 1.2 * (1 - s2); bowlPts.push(new THREE.Vector2(r, y)); }
    const bowl = new THREE.LatheGeometry(bowlPts, 40); { const uv = bowl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 40, uv.getY(i) * 14 + H); }
    const bm = new THREE.Mesh(bowl, canopyM); bm.castShadow = true; bm.receiveShadow = true; g.add(bm);
    const N = 16, ribGeos = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU, pts = [];
      for (let k = 0; k <= 12; k++) { const s = k / 12; const r = 2.6 + (Rc - 2.6) * Math.pow(s, 0.85); const y = H + Rc * 0.42 * Math.pow(s, 1.6) - 1.2 * (1 - s) + 0.25; pts.push(V3(Math.cos(a) * r, y, Math.sin(a) * r)); }
      ribGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.16 + Rc * 0.007, 4, false));
    }
    const bb = new Builder(); for (const rg of ribGeos) bb.add(steel, rg);
    g.add(bb.build('canopy'));
    // glowing rim ring + skin
    const rim = new THREE.TorusGeometry(Rc, 0.22 + Rc * 0.008, 5, 56); rim.rotateX(Math.PI / 2); rim.translate(0, H + Rc * 0.42, 0);
    const rm = new THREE.Mesh(rim, lights[ci]); g.add(rm);
    const cone = new THREE.ConeGeometry(Rc, Rc * 0.55, 40, 1, true); cone.rotateX(Math.PI); cone.translate(0, H + Rc * 0.20, 0);
    const sk = new THREE.Mesh(cone, skins[ci]); sk.renderOrder = 6; sk.layers.set(0); g.add(sk);
    // ground uplight
    root.add(g);
  }
  // OCBC skyway between three tallest
  const sw = new THREE.CatmullRomCurve3([V3(-34, 22, 18), V3(-14, 23, 6), V3(0, 22.5, 0), V3(16, 23, -9), V3(30, 22, -22)]);
  const swG = new THREE.TubeGeometry(sw, 40, 1.3, 4, false);
  const swm = new THREE.Mesh(swG, steel); swm.castShadow = true; root.add(swm);
  root.traverse(o => { if (o.isMesh && !o.material.transparent) { o.castShadow = true; } });
  return root;
}

export function buildDomes(T) {
  const root = new THREE.Group(); root.name = 'domes';
  const glass = makeFacade({ mode: 0, bayW: 4.0, floorH: 4.0, glassFrac: 0.92, seed: 21, glass: [0.12, 0.17, 0.17], spandrel: [0.55, 0.56, 0.58], mullion: [0.5, 0.52, 0.54], litProb: 1.0, emit: 0.85, mullionW: 0.09, tintVar: 0.15, warp: 0.0 });
  const specs = [{ x: 830, z: -8, rx: 82, ry: 36, rz: 58, rot: 0.1 }, { x: 990, z: 12, rx: 68, ry: 42, rz: 54, rot: -0.1 }];
  for (const s of specs) {
    const geo = new THREE.SphereGeometry(1, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * (s.rx + s.rz) * 0.5, uv.getY(i) * Math.PI * 0.5 * s.ry * 1.8);
    geo.scale(s.rx, s.ry, s.rz);
    const m = new THREE.Mesh(geo, glass); m.position.set(s.x, QY, s.z); m.rotation.y = s.rot; m.castShadow = true; m.receiveShadow = true; root.add(m);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(s.rx * 1.001, s.rx * 1.02, 2.2, 48), new THREE.MeshStandardMaterial({ color: 0xb8b4aa, roughness: 0.7 })); base.scale.z = s.rz / s.rx; base.position.set(s.x, QY + 1.1, s.z); base.rotation.y = s.rot; root.add(base);
  }
  return root;
}
