import * as THREE from 'three';
import { makeFacade } from './facade.js';
import { applySet } from './textures.js';
import { Builder, boxM, cyl, ribbon, wallStrip, decal } from './geo.js';
import { rng, lerp, TAU, V3, smooth, clamp, loftRings } from './util.js';
import { U, patchMaterial } from './atmos.js';
import { lightBasic, nightMat } from './lights.js';
import { QY } from './ground.js';
import { makePoolWater } from './mbs.js';

/* orient a loft so that normals point away from ring centers */
function outwardLoft(rings, opts) {
  const g = loftRings(rings, opts);
  const nrm = g.attributes.normal, pos = g.attributes.position;
  const n = rings[0].length + (opts.closed === false ? 0 : 1), r = Math.floor(rings.length / 2);
  const c = new THREE.Vector3(); for (const p of rings[r]) c.add(p); c.multiplyScalar(1 / rings[r].length);
  const vi = r * n + 1;
  const d = new THREE.Vector3(pos.getX(vi) - c.x, pos.getY(vi) - c.y, pos.getZ(vi) - c.z);
  const nv = new THREE.Vector3(nrm.getX(vi), nrm.getY(vi), nrm.getZ(vi));
  if (d.dot(nv) < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}

/* ============================================================ ArtScience Museum */
export const MUSEUM = { x: 405, z: -165 };
export function buildMuseum(T, app) {
  const root = new THREE.Group(); root.name = 'museum'; root.position.set(MUSEUM.x, QY, MUSEUM.z);
  const rnd = rng(1010);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.26, metalness: 0.0, envMapIntensity: 1.15 });
  patchMaterial(mat, 'museum', (shader) => {
    shader.uniforms.uWin = U.uWin; shader.uniforms.uExpInv = U.uExpInv;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vMS; varying vec3 vMW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMS = uv.y; vMW = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMS; varying vec3 vMW; uniform float uWin, uExpInv;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.80, 0.58) * uWin * uExpInv * 1.3 * (0.055 + 0.8 * pow(max(1.0 - vMW.y / 52.0, 0.0), 2.2) * (0.5 + 0.5 * smoothstep(0.0, 0.2, normalize(vNormal).y * -1.0 + 0.6)));`);
  });
  const geos = [];
  const nFing = 10;
  for (let i = 0; i < nFing; i++) {
    const ph = i / nFing * TAU + 0.31, H = [58, 41, 54, 36, 60, 46, 52, 38, 57, 44][i], lean = 0.50 + 0.28 * rnd(), r0 = 11;
    const rings = [];
    const S = 34, SEG = 20;
    const Rd = V3(Math.cos(ph), 0, Math.sin(ph));
    const center = (s) => V3(Rd.x * (r0 + lean * H * Math.pow(s, 1.5)), H * s * (1 - 0.04 * s * s), Rd.z * (r0 + lean * H * Math.pow(s, 1.5)));
    for (let k = 0; k <= S; k++) {
      const s = k / S, c = center(s), c2 = center(Math.min(1, s + 0.01)), c0 = center(Math.max(0, s - 0.01));
      const Tg = c2.clone().sub(c0).normalize();
      let Rr = Rd.clone().sub(Tg.clone().multiplyScalar(Rd.dot(Tg))).normalize();
      const Bt = new THREE.Vector3().crossVectors(Tg, Rr).normalize();
      const wt = 5.8 * (1 - 0.86 * Math.pow(s, 1.1)) + 0.25, tr = 2.8 * Math.pow(1 - s, 0.7) + 0.22;
      const ring = [];
      for (let j = 0; j < SEG; j++) {
        const a = j / SEG * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const e = 2.5, px = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / e), py = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / e);
        ring.push(c.clone().addScaledVector(Rr, px * tr).addScaledVector(Bt, py * wt));
      }
      rings.push(ring);
    }
    const g = outwardLoft(rings, { closed: true, uvScale: [1, 1] });
    // uv.y = s
    const uv = g.attributes.uv, n = SEG + 1;
    for (let k = 0; k <= S; k++) for (let j = 0; j < n; j++) uv.setXY(k * n + j, j / SEG, k / S);
    geos.push(g);
  }
  const b = new Builder();
  for (const g of geos) b.add(mat, g);
  // lobby bowl + central funnel
  const lathe = new THREE.LatheGeometry([new THREE.Vector2(0.1, 0), new THREE.Vector2(30, 0), new THREE.Vector2(31.5, 1.6), new THREE.Vector2(29, 6.5), new THREE.Vector2(20, 9), new THREE.Vector2(15, 7.5), new THREE.Vector2(0.1, 7.5)], 48);
  b.add(mat, lathe);
  const funnel = new THREE.CylinderGeometry(11.5, 4, 22, 40, 1, true); funnel.translate(0, 18, 0);
  b.add(mat, funnel);
  const glassF = makeFacade({ mode: 2, bayW: 2.5, floorH: 4.0, glass: [0.07, 0.10, 0.12], mullion: [0.60, 0.61, 0.62], litProb: 0.9, emit: 1.3, mullionW: 0.06 });
  const gcyl = new THREE.CylinderGeometry(30.2, 30.2, 5.2, 72, 1, true); gcyl.translate(0, 3.2, 0);
  { const uv = gcyl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 190, uv.getY(i) * 5.2); }
  b.add(glassF, gcyl);
  root.add(b.build('museum-body'));
  // pond (ring) around the museum
  const pondG = new THREE.RingGeometry(31, 64, 72, 1); pondG.rotateX(-Math.PI / 2);
  const pondMat = makePoolWater(); pondMat.uniforms.uTint.value.set(0.014, 0.05, 0.06);
  const pond = new THREE.Mesh(pondG, pondMat); pond.position.y = -0.35; pond.layers.set(0); pond.renderOrder = 4; root.add(pond);
  if (app) app.poolMats.push(pondMat);
  const stoneM = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.stone, 3); stoneM.color.set(0xbfb8a8);
  const edge = new THREE.Mesh(new THREE.RingGeometry(64, 67, 72), stoneM); edge.geometry.rotateX(-Math.PI / 2); edge.position.y = 0.03; edge.receiveShadow = true; root.add(edge);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(64.2, 64.2, 0.9, 72, 1, true), stoneM); wall.position.y = -0.4; wall.material.side = THREE.DoubleSide; root.add(wall);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

/* ============================================================ Helix Bridge */
export const HELIX = { S: V3(300, QY, -226), N: V3(218, QY, -496) };
export function buildHelix(T) {
  const root = new THREE.Group(); root.name = 'helix';
  const { S, N } = HELIX;
  const dir = N.clone().sub(S).normalize(), side = V3(-dir.z, 0, dir.x);
  const ctrl = S.clone().lerp(N, 0.5).addScaledVector(side, 24);
  const axis = (t) => {
    const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    const p = V3(a * S.x + b * ctrl.x + c * N.x, 0, a * S.z + b * ctrl.z + c * N.z);
    p.y = QY + 0.25 + 4.6 * Math.pow(Math.sin(Math.PI * t), 0.75);
    return p;
  };
  const frame = (t) => { const e = 0.002, p0 = axis(Math.max(0, t - e)), p1 = axis(Math.min(1, t + e)); const T_ = p1.clone().sub(p0).normalize(); const Nh = V3(-T_.z, 0, T_.x).normalize(); const U_ = new THREE.Vector3().crossVectors(Nh, T_).normalize(); if (U_.y < 0) U_.negate(); return { T: T_, Nh, U: U_ }; };
  const len = S.distanceTo(N) * 1.04;
  const steel = new THREE.MeshStandardMaterial({ color: 0xa4aab2, metalness: 1.0, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 1.3 });
  nightMat(steel, [0.35, 0.58, 1.0], 0.14, 'lamp', { basic: false });
  const deckM = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.pavingDark, 4.8);
  const concrete = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.concrete, 4); concrete.color.set(0xa8a49c);
  const NS = 560;
  const strand = (R, turns, ph, hand, rad) => {
    const pts = [];
    for (let i = 0; i <= NS; i++) {
      const t = i / NS, c = axis(t), f = frame(t), th = hand * TAU * turns * t + ph;
      pts.push(c.clone().addScaledVector(f.Nh, Math.cos(th) * R).addScaledVector(f.U, 1.1 + Math.sin(th) * R * 0.92));
    }
    return { pts, geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), NS * 2, rad, 6, false) };
  };
  const turns = len / 21;
  const sA = strand(3.7, turns, 0, 1, 0.13), sB = strand(5.4, turns, 2.2, -1, 0.11), sC = strand(3.7, turns, Math.PI, 1, 0.13), sD = strand(5.4, turns, 2.2 + Math.PI, -1, 0.11);
  const b = new Builder();
  for (const s of [sA, sB, sC, sD]) b.add(steel, s.geo);
  // deck
  const dpts = []; for (let i = 0; i <= 80; i++) { const p = axis(i / 80); dpts.push([p.x, p.z]); }
  const ys = []; for (let i = 0; i <= 80; i++) ys.push(axis(i / 80).y);
  b.add(deckM, ribbon(dpts, 6.6, ys));
  // deck underside/edge beams
  b.add(concrete, wallStrip(dpts.map(p => p), (p, i) => ys[i] - 0.7, (p, i) => ys[i], { flip: false }));
  b.add(concrete, ribbon(dpts, 6.6, ys.map(y => y - 0.7)));
  // rungs (lattice): short cylinders between strands A-B and C-D
  const rungM = steel;
  const rg = new THREE.CylinderGeometry(0.07, 0.07, 1, 5); rg.rotateX(Math.PI / 2);
  const rungs = [];
  for (let i = 4; i < NS - 3; i += 2) { const j = i; rungs.push([sA.pts[j], sB.pts[j]]); rungs.push([sC.pts[j], sD.pts[j]]); }
  const im = new THREE.InstancedMesh(rg, rungM, rungs.length);
  const m4 = new THREE.Matrix4(), up = V3(0, 1, 0);
  rungs.forEach(([a, bb], i) => { const mid = a.clone().add(bb).multiplyScalar(0.5), d = bb.clone().sub(a), l = d.length(); m4.lookAt(a, bb, up); m4.scale(V3(1, 1, l)); m4.setPosition(mid); im.setMatrixAt(i, m4); });
  im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.computeBoundingSphere();
  root.add(im);
  // piers
  for (const t of [0.25, 0.5, 0.75]) { const p = axis(t); b.add(concrete, cyl(1.4, 1.8, p.y + 1, 10, { x: p.x, z: p.z, y: -1.5 })); }
  const g = b.build('helix-main'); root.add(g);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData.axis = axis;
  return root;
}
