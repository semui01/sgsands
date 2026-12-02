import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, noise2, fbm2, clamp, lerp } from './util.js';
import { applySet } from './textures.js';

function icoLobe(cx, cy, cz, r, detail, seed, bump = 0.22, uvScale = 3, sy = 0.8) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nn = fbm2(x * 2.2 + seed, y * 2.2 + z * 1.3, 3, seed) - 0.5;
    const n2 = fbm2(x * 7.5 + seed * 2.1, y * 7.5 + z * 6.0, 3, seed + 9) - 0.5;
    const k = 1 + nn * bump * 2.0 + n2 * bump * 0.9;
    const ux = x, uy = y, uz = z;
    x *= k; y *= k * sy; z *= k;
    const ao = clamp(0.40 + 0.60 * (y * 0.5 + 0.55) + 0.30 * nn + 0.35 * n2);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
    pos.setXYZ(i, cx + x * r, cy + y * r, cz + z * r);
    uv[i * 2] = (ux + 0.37 * uz) * uvScale * 1.6 + seed; uv[i * 2 + 1] = (uy * 0.9 + 0.6 * uz - 0.25 * ux) * uvScale * 1.6;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function trunkGeo(h, r0, r1, bend, seg = 8, lenSeg = 10, seedX = 0) {
  const pts = []; for (let i = 0; i <= lenSeg; i++) { const t = i / lenSeg; pts.push(new THREE.Vector3(Math.sin(t * 2.2 + seedX) * bend * t, t * h, Math.cos(t * 1.7 + seedX) * bend * t * 0.6)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, lenSeg * 2, 1, seg, false);
  // taper radius
  const pos = g.attributes.position, tmp = new THREE.Vector3();
  const rings = lenSeg * 2 + 1;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), r = lerp(r0, r1, t) * (1 + 0.6 * Math.exp(-t * 18));
    const c = curve.getPointAt(t);
    for (let j = 0; j <= seg; j++) {
      const k = i * (seg + 1) + j; tmp.set(pos.getX(k) - c.x, pos.getY(k) - c.y, pos.getZ(k) - c.z).multiplyScalar(r);
      pos.setXYZ(k, c.x + tmp.x, c.y + tmp.y, c.z + tmp.z);
    }
  }
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * h * 0.6);
  g.computeVertexNormals();
  return g;
}

function frondGeo(len, width, droop, rot, tilt, y0, segs = 6) {
  const pos = [], uv = [], idx = [], nrm = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // arc: rises then droops
    const r = t * len, h = Math.sin(t * 1.3 + tilt) * len * 0.35 - droop * t * t * len;
    const w = width * 0.5 * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15 + 0.1) * Math.PI * 0.62));
    const cx = Math.cos(rot) * r, cz = Math.sin(rot) * r;
    const px = -Math.sin(rot) * w, pz = Math.cos(rot) * w;
    pos.push(cx - px, y0 + h, cz - pz, cx + px, y0 + h, cz + pz);
    uv.push(0, t, 1, t);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const col = new Float32Array(g.attributes.position.count * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function personGeos() {
  const bodyParts = [], skinParts = [];
  const cap = (r, len, x, y, z, rx = 0, rz = 0, sx = 1, sz = 1) => { const g = new THREE.CapsuleGeometry(r, len, 3, 8); g.scale(sx, 1, sz); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return g; };
  // clothing: torso + shorts
  bodyParts.push(cap(0.165, 0.34, 0, 1.22, 0, 0, 0, 1.12, 0.66));
  { const g = new THREE.CapsuleGeometry(0.15, 0.06, 3, 8); g.scale(1.16, 1, 0.78); g.translate(0, 0.93, 0); bodyParts.push(g); }
  // skin: head, neck, arms, legs
  { const g = new THREE.SphereGeometry(0.105, 10, 8); g.scale(0.92, 1.08, 1); g.translate(0, 1.64, 0); skinParts.push(g); }
  { const g = new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8); g.translate(0, 1.52, 0); skinParts.push(g); }
  skinParts.push(cap(0.043, 0.50, -0.235, 1.18, 0, 0, 0.09), cap(0.043, 0.50, 0.235, 1.18, 0, 0, -0.09));
  skinParts.push(cap(0.074, 0.62, -0.095, 0.47, 0.0, 0.0, 0.015), cap(0.074, 0.62, 0.095, 0.47, 0.03, 0.0, -0.015));
  const merge = (arr) => mergeGeometries(arr.map(g => g.index ? g.toNonIndexed() : g), false);
  return { body: merge(bodyParts), skin: merge(skinParts) };
}

/** Collects foliage / people instances, then builds InstancedMeshes. */
export class Foliage {
  constructor(T) {
    this.T = T;
    this.list = { rain: [], palm: [], shrub: [], person: [], bush2: [] };
    this.matLeaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: 0xffffff });
    applySet(this.matLeaf, T.leaf, 1, 1);
    this.matLeaf.normalScale.set(2.2, 2.2);
    this.matBark = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.95 });
    applySet(this.matBark, T.soil, 1.2); this.matBark.color.set(0x8a7058);
    this.matFrond = new THREE.MeshStandardMaterial({ map: T.frond, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.55 });
    this.matPersonBody = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    this.matPersonSkin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    this.rnd = rng(77);
  }
  tree(kind, x, y, z, s = 1, ry = 0, sx = 1) { this.list[kind].push([x, y, z, s, ry, sx]); }

  build({ detail = 2, receive = true } = {}) {
    const g = new THREE.Group(); g.name = 'foliage';
    const rnd = this.rnd;
    const mkInst = (geo, mat, items, { castShadow = true, colorFn, scaleFn } = {}) => {
      if (!items.length) return null;
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
      items.forEach((it, i) => {
        const [x, y, z, s, ry, sx] = it;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry); p.set(x, y, z);
        if (scaleFn) scaleFn(sc, s, sx); else sc.set(s * sx, s, s * sx);
        mat4.compose(p, q, sc); m.setMatrixAt(i, mat4);
        if (colorFn) { colorFn(c, i, it); m.setColorAt(i, c); }
      });
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = castShadow; m.receiveShadow = receive; m.computeBoundingSphere();
      g.add(m); return m;
    };
    const green = (c, i) => { const k = rnd(); c.setRGB(0.82 + 0.35 * k, 0.88 + 0.25 * rnd(), 0.75 + 0.3 * rnd()); };

    // --- rain tree (broad crown)
    const lobes = [[0, 0.80, 0, 0.34], [0.30, 0.70, 0.06, 0.26], [-0.28, 0.72, -0.10, 0.27], [0.06, 0.68, 0.30, 0.25], [-0.08, 0.66, -0.32, 0.25], [0.34, 0.74, -0.26, 0.22], [-0.34, 0.68, 0.24, 0.22], [0.0, 0.95, 0.05, 0.22]];
    const crown = mergeGeometries(lobes.map((l, i) => icoLobe(l[0] * 1.5, l[1], l[2] * 1.5, l[3] * 1.22, detail, 5 + i * 3, 0.20, 4.0, 0.78)), false);
    const trunk = mergeGeometries([trunkGeo(0.60, 0.060, 0.034, 0.03, 8, 6, 1.0)], false);
    mkInst(crown, this.matLeaf, this.list.rain, { colorFn: green });
    mkInst(trunk, this.matBark, this.list.rain, { scaleFn: (sc, s) => sc.set(s, s, s) });
    // --- shrubs
    const shrub = mergeGeometries([icoLobe(0, 0.32, 0, 0.5, 1, 3, 0.25, 3.5, 0.7), icoLobe(0.28, 0.24, 0.1, 0.34, 1, 9, 0.25, 3.5, 0.7), icoLobe(-0.25, 0.25, -0.12, 0.34, 1, 14, 0.25, 3.5, 0.7)], false);
    mkInst(shrub, this.matLeaf, this.list.shrub, { colorFn: (c) => c.setRGB(0.7 + 0.5 * rnd(), 0.9 + 0.3 * rnd(), 0.6 + 0.3 * rnd()), scaleFn: (sc, s, sx) => sc.set(s * sx, s, s * sx) });
    // --- palms
    const palmTrunk = trunkGeo(0.80, 0.036, 0.024, 0.05, 7, 8, 0.4);
    const fr = [];
    for (let i = 0; i < 15; i++) { const a = i / 15 * Math.PI * 2 + (i % 2) * 0.15; fr.push(frondGeo(0.36 + 0.05 * (i % 3), 0.14, 0.55 + 0.35 * ((i * 7) % 5) / 5, a, 0.35 + 0.25 * (i % 3), 0.80, 6)); }
    const fronds = mergeGeometries(fr.map(f => f.index ? f.toNonIndexed() : f), false);
    mkInst(palmTrunk, this.matBark, this.list.palm, { scaleFn: (sc, s) => sc.set(s, s, s) });
    mkInst(fronds, this.matFrond, this.list.palm, { scaleFn: (sc, s) => sc.set(s, s, s), colorFn: (c) => c.setRGB(0.8 + 0.4 * rnd(), 0.9 + 0.2 * rnd(), 0.8 + 0.3 * rnd()) });
    // --- people
    const pg = personGeos();
    const clothes = [[0.8, 0.8, 0.82], [0.1, 0.1, 0.12], [0.75, 0.12, 0.1], [0.12, 0.3, 0.6], [0.9, 0.7, 0.2], [0.15, 0.5, 0.3], [0.85, 0.85, 0.7], [0.5, 0.15, 0.4], [0.95, 0.95, 0.95], [0.2, 0.2, 0.25]];
    const skins = [[0.64, 0.42, 0.30], [0.50, 0.32, 0.22], [0.30, 0.18, 0.12], [0.78, 0.58, 0.45], [0.85, 0.66, 0.52]];
    mkInst(pg.body, this.matPersonBody, this.list.person, { castShadow: true, scaleFn: (sc, s, sx) => sc.set(s * sx, s, s * sx), colorFn: (c) => { const k = rnd.pick ? rnd.pick(clothes) : clothes[0]; c.setRGB(k[0], k[1], k[2]); } });
    mkInst(pg.skin, this.matPersonSkin, this.list.person, { castShadow: true, scaleFn: (sc, s, sx) => sc.set(s * sx, s, s * sx), colorFn: (c) => { const k = rnd.pick(skins); c.setRGB(k[0], k[1], k[2]); } });
    return g;
  }
}
