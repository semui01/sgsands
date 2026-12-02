import * as THREE from 'three';
import { makeFacade } from './facade.js';
import { Builder, flatPoly, cyl, setConst, boxM } from './geo.js';
import { rng, lerp, TAU, V3, smooth, clamp } from './util.js';
import { lightBasic, nightMat } from './lights.js';
import { QY, BAY } from './ground.js';

/* geometry for a (possibly tapered) prism with attribute aBld/aTint */
function polyOf(shape, cx, cz, w, d, rot) {
  const pts = [];
  const push = (x, z) => { const c = Math.cos(rot), s = Math.sin(rot); pts.push([cx + x * c - z * s, cz + x * s + z * c]); };
  if (shape === 'box') { push(-w / 2, -d / 2); push(w / 2, -d / 2); push(w / 2, d / 2); push(-w / 2, d / 2); }
  else if (shape === 'oct') { for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; push(Math.cos(a) * w * 0.54, Math.sin(a) * d * 0.54); } }
  else if (shape === 'tri') { for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Math.PI / 6; push(Math.cos(a) * w * 0.62, Math.sin(a) * d * 0.62); } }
  else if (shape === 'round') { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; push(Math.cos(a) * w * 0.5, Math.sin(a) * d * 0.5); } }
  else if (shape === 'lens') { for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; push(Math.cos(a) * w * 0.5, Math.sin(a) * d * 0.5 * (0.55 + 0.45 * Math.cos(a))); } }
  // ensure CCW seen from above (x right, z toward viewer = down in screen): signed area in (x,z)
  let A = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; A += p[0] * q[1] - q[0] * p[1]; }
  if (A < 0) pts.reverse();
  return pts;
}
function wallsGeo(poly, y0, h, topScale = 1) {
  const n = poly.length, pos = [], uv = [], idx = [];
  let cx = 0, cz = 0; for (const p of poly) { cx += p[0]; cz += p[1]; } cx /= n; cz /= n;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ta = [cx + (a[0] - cx) * topScale, cz + (a[1] - cz) * topScale], tb = [cx + (b[0] - cx) * topScale, cz + (b[1] - cz) * topScale];
    const base = pos.length / 3;
    pos.push(a[0], y0, a[1], b[0], y0, b[1], tb[0], y0 + h, tb[1], ta[0], y0 + h, ta[1]);
    uv.push(acc, 0, acc + len, 0, acc + len, h, acc, h);
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    acc += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // orient outward
  const nx = g.attributes.normal; const mx = (poly[0][0] + poly[1][0]) / 2 - cx, mz = (poly[0][1] + poly[1][1]) / 2 - cz;
  if (nx.getX(0) * mx + nx.getZ(0) * mz < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return { g, top: poly.map(p => [cx + (p[0] - cx) * topScale, cz + (p[1] - cz) * topScale]) };
}

export function buildCity(T, app) {
  const root = new THREE.Group(); root.name = 'city';
  const rnd = rng(4242);
  const facade = makeFacade({ mode: 0, attr: true, bayW: 2.6, floorH: 3.9, glassFrac: 0.62, seed: 1, glass: [0.085, 0.125, 0.15], spandrel: [0.30, 0.31, 0.33], mullion: [0.12, 0.13, 0.15], mullionW: 0.03, litProb: 0.5, tintVar: 0.45, warp: 0.014, emit: 0.9, rough: 0.07 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x55575a, roughness: 0.8 });
  const crownLit = lightBasic([1.0, 0.85, 0.6], 3.0, 'lamp');
  const crownCool = lightBasic([0.6, 0.8, 1.0], 3.5, 'lamp');
  const b = new Builder();
  const aviation = [];
  const TINTS = [[0.85, 1.0, 1.05], [0.75, 0.95, 0.85], [1.0, 0.95, 0.85], [0.9, 0.9, 0.95], [0.8, 0.88, 1.05], [1.4, 1.0, 0.65], [0.7, 0.85, 0.75], [1.6, 1.6, 1.6], [0.6, 0.8, 1.2]];
  let seedC = 1;
  function add(o) {
    const { cx, cz, w = 30, d = 30, h = 100, rot = 0, shape = 'box', taper = 1, y0 = QY, floorH = 3.9, bayW = 2.6 + rnd() * 1.2, glassFrac = 0.55 + rnd() * 0.25, tint, crown = 0, crownType = 0, litP } = o;
    const poly = polyOf(shape, cx, cz, w, d, rot);
    const { g, top } = wallsGeo(poly, y0, h, taper);
    const tn = tint || TINTS[Math.floor(rnd() * TINTS.length)];
    setConst(g, 'aBld', [seedC++ * 1.7 + rnd() * 50, floorH, bayW, glassFrac]); setConst(g, 'aTint', tn);
    b.add(facade, g);
    b.add(roofMat, flatPoly(top, y0 + h), { cast: false });
    if (crown) {
      const topPoly = top, cx2 = cx, cz2 = cz;
      if (crownType === 0) { const cp = polyOf('box', cx2, cz2, w * 0.55 * taper, d * 0.55 * taper, rot); const c = wallsGeo(cp, y0 + h, crown, 1); setConst(c.g, 'aBld', [seedC++, floorH, 3, 0.7]); setConst(c.g, 'aTint', tn); b.add(facade, c.g); b.add(roofMat, flatPoly(c.top, y0 + h + crown), { cast: false }); }
      else if (crownType === 1) { // pyramid
        const c = wallsGeo(poly.map(p => [cx + (p[0] - cx) * taper, cz + (p[1] - cz) * taper]), y0 + h, crown, 0.02);
        setConst(c.g, 'aBld', [seedC++, floorH * 1.5, 4, 0.75]); setConst(c.g, 'aTint', tn); b.add(facade, c.g);
      } else if (crownType === 2) { // lit lantern
        b.add(crownLit, cyl(w * 0.18, w * 0.22, crown, 10, { x: cx, z: cz, y: y0 + h }), { cast: false, receive: false });
      } else if (crownType === 3) { // glowing blue sail
        b.add(crownCool, cyl(w * 0.05, w * 0.16, crown, 8, { x: cx, z: cz, y: y0 + h }), { cast: false, receive: false });
      } else if (crownType === 4) { // notched slanted top
        const c = wallsGeo(poly.map(p => [cx + (p[0] - cx) * taper, cz + (p[1] - cz) * taper]), y0 + h, crown, 0.5);
        setConst(c.g, 'aBld', [seedC++, floorH, 3, 0.7]); setConst(c.g, 'aTint', tn); b.add(facade, c.g);
      }
    }
    if (h > 130) aviation.push([cx, y0 + h + (crown || 0) + 1.5, cz]);
  }

  /* -------- hero skyline (west / north-west shore) */
  const H = (cx, cz, o) => add({ cx, cz, ...o });
  // Raffles Place cluster
  H(-1535, -835, { w: 56, d: 56, h: 262, shape: 'oct', crown: 18, crownType: 0, tint: [0.85, 0.95, 1.0] });          // UOB Plaza One
  H(-1585, -800, { w: 44, d: 44, h: 224, shape: 'oct', crown: 12, crownType: 0, tint: [0.85, 0.95, 1.0] });          // UOB Plaza Two
  H(-1470, -770, { w: 48, d: 46, h: 270, shape: 'box', taper: 0.9, crown: 36, crownType: 1, tint: [0.7, 0.85, 0.8] });  // Republic Plaza (pyramid top)
  H(-1425, -880, { w: 50, d: 36, h: 228, shape: 'tri', crown: 8, crownType: 0, tint: [0.8, 0.9, 1.0] });             // One Raffles Place
  H(-1505, -935, { w: 42, d: 42, h: 255, shape: 'round', taper: 0.7, crown: 28, crownType: 3, tint: [0.7, 0.95, 0.85] }); // CapitaGreen
  H(-1610, -900, { w: 40, d: 40, h: 205, shape: 'box', crown: 10, crownType: 0 });
  H(-1370, -985, { w: 38, d: 46, h: 190, shape: 'box', crown: 0 });
  H(-1555, -705, { w: 50, d: 38, h: 180, shape: 'lens', crown: 0 });
  H(-1440, -690, { w: 44, d: 44, h: 165, shape: 'box', taper: 0.85, crown: 14, crownType: 4 });
  H(-1645, -995, { w: 46, d: 40, h: 172, shape: 'box', crown: 0 });
  // Marina Bay Financial Centre + Ocean Financial (north-west bay)
  H(-1225, -1130, { w: 46, d: 40, h: 222, shape: 'box', taper: 0.92, crown: 20, crownType: 3, tint: [0.75, 0.9, 1.05] });
  H(-1175, -1085, { w: 44, d: 38, h: 245, shape: 'lens', taper: 0.9, crown: 18, crownType: 3, tint: [0.75, 0.9, 1.05] });
  H(-1120, -1040, { w: 48, d: 40, h: 262, shape: 'box', taper: 0.88, crown: 30, crownType: 3, tint: [0.8, 0.92, 1.05] });
  H(-1270, -1225, { w: 42, d: 42, h: 184, shape: 'box', crown: 0 });
  H(-1080, -1160, { w: 50, d: 44, h: 150, shape: 'box', crown: 0 });
  H(-1020, -1210, { w: 48, d: 40, h: 205, shape: 'round', taper: 0.8, crown: 26, crownType: 2, tint: [1.0, 0.95, 0.85] });  // OUE Bayfront-like lantern
  H(-1340, -1175, { w: 40, d: 40, h: 128, shape: 'box', crown: 0 });
  // Shenton / Tanjong Pagar
  H(-1630, -470, { w: 44, d: 44, h: 238, shape: 'box', taper: 0.85, crown: 20, crownType: 4, tint: [0.75, 0.85, 0.95] });
  H(-1655, -540, { w: 40, d: 40, h: 205, shape: 'round', crown: 0 });
  H(-1700, -430, { w: 46, d: 46, h: 190, shape: 'box', crown: 10, crownType: 0 });
  H(-1615, -380, { w: 40, d: 40, h: 150, shape: 'box', crown: 0 });
  H(-1580, -300, { w: 42, d: 38, h: 120, shape: 'box', crown: 0 });

  /* -------- filler blocks: sample inland of the west + north-west + north shores */
  const shore = BAY.slice(26); // from (-1560,-250)... west/north shore points
  const wpts = [[-1560, -250], [-1600, -450], [-1500, -750], [-1350, -1050], [-1100, -1300], [-850, -1430], [-600, -1480], [-350, -1430], [-180, -1330], [-80, -1200], [20, -1050], [100, -900], [120, -750]];
  const sample = [];
  for (let i = 0; i < wpts.length - 1; i++) { const a = wpts[i], c = wpts[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.ceil(L / 48); for (let k = 0; k < n; k++) { const t = k / n; sample.push([lerp(a[0], c[0], t), lerp(a[1], c[1], t), Math.atan2(c[1] - a[1], c[0] - a[0])]); } }
  for (const [sx, sz, ang] of sample) {
    // inland normal: pointing away from bay centre (-300,-700)
    let nx = sx + 300, nz = sz + 700; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    for (let row = 0; row < 7; row++) {
      const dist = 60 + row * 85 + rnd() * 30; const px = sx + nx * dist + (rnd() - 0.5) * 24, pz = sz + nz * dist + (rnd() - 0.5) * 24;
      // skip overlap with hero positions
      let skip = false; for (const hb of [[-1535, -835, 220], [-1190, -1100, 190], [-1640, -470, 170]]) if (Math.hypot(px - hb[0], pz - hb[1]) < hb[2] * 0.55 && row < 4) skip = true;
      if (skip && rnd() < 0.85) continue;
      const near = Math.max(0, 1 - Math.hypot(px + 1500, pz + 850) / 900);
      const hh = (row < 2 ? 70 + rnd() * 110 * (0.4 + near) : row < 4 ? 40 + rnd() * 70 : 18 + rnd() * 45) * (rnd() < 0.08 ? 1.7 : 1);
      add({ cx: px, cz: pz, w: 24 + rnd() * 30, d: 24 + rnd() * 30, h: hh, rot: ang + (rnd() - 0.5) * 0.2, shape: rnd() < 0.15 ? 'round' : 'box', crown: rnd() < 0.2 ? 6 : 0 });
    }
  }
  // south-west urban fabric (Marina South / Bayfront residential)
  for (let x = -1480; x < -520; x += 62) for (let z = 190; z < 1000; z += 62) {
    if (rnd() < 0.18) continue;
    const dens = 1 - Math.min(1, (z - 150) / 900);
    add({ cx: x + (rnd() - 0.5) * 12, cz: z + (rnd() - 0.5) * 12, w: 22 + rnd() * 24, d: 22 + rnd() * 24, h: 12 + rnd() * rnd() * (50 + 110 * dens * (x < -1000 ? 1 : 0.4)), rot: 0.05 + (rnd() - 0.5) * 0.06, crown: 0 });
  }
  // Marina Centre / north-east peninsula + far east blocks
  for (let i = 0; i < 90; i++) {
    const px = lerp(160, 1300, rnd()), pz = lerp(-1250, -560, rnd());
    // keep on land: rough test (NE land lies east of x ~ 120 + (z+750)*0.2 and north of channel z<-470)
    if (px < 140 + Math.max(0, (pz + 750)) * 0.25) continue;
    add({ cx: px, cz: pz, w: 28 + rnd() * 30, d: 28 + rnd() * 30, h: 20 + rnd() * rnd() * 120, rot: 0.3 + rnd() * 0.1, crown: 0 });
  }
  // far ring (haze-faded): south, east, west beyond 2.5 km
  for (let i = 0; i < 160; i++) {
    const a = rnd() * TAU, r = 2400 + rnd() * 4200, px = Math.cos(a) * r - 300, pz = Math.sin(a) * r - 300;
    if (pz > 300 && pz < 4800 && Math.abs(px) < 3500) continue;                      // leave the south (gardens/sea) open
    add({ cx: px, cz: pz, w: 40 + rnd() * 60, d: 40 + rnd() * 60, h: 25 + rnd() * rnd() * 140, rot: rnd(), crown: 0 });
  }
  root.add(b.build('city-blocks'));
  // aviation lights
  const av = lightBasic([1.0, 0.1, 0.05], 12, 'lamp'); const am = new THREE.InstancedMesh(new THREE.SphereGeometry(1.6, 6, 4), av, aviation.length);
  const m4 = new THREE.Matrix4(); aviation.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); am.setMatrixAt(i, m4); }); am.computeBoundingSphere(); root.add(am);
  root.userData.aviationMat = av;
  return root;
}

/* ============================================================ Singapore Flyer */
export const FLYER = { x: 905, z: -470, R: 75 };
export function buildFlyer(app) {
  const root = new THREE.Group(); root.name = 'flyer'; root.position.set(FLYER.x, QY, FLYER.z); root.rotation.y = 0.35;
  const steel = new THREE.MeshStandardMaterial({ color: 0xcfd3d9, metalness: 0.9, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0 });
  nightMat(steel, [0.55, 0.75, 1.0], 0.9, 'lamp', { basic: false });
  const R = FLYER.R, hubY = R + 12;
  const wheel = new THREE.Group(); wheel.position.y = hubY; root.add(wheel);
  const b = new Builder();
  for (const zz of [-2.6, 2.6]) { const t = new THREE.TorusGeometry(R, 0.9, 6, 120); t.translate(0, 0, zz); b.add(steel, t); }
  // spokes (cables) and rim cross braces
  const spoke = new THREE.CylinderGeometry(0.07, 0.07, 1, 4);
  for (let i = 0; i < 112; i++) { const a = i / 112 * TAU, zz = (i % 2 ? 1 : -1) * 2.6; const g = spoke.clone(); g.scale(1, R, 1); g.translate(0, R / 2, 0); g.rotateZ(a - Math.PI / 2 + 0.0); g.translate(0, 0, 0.0); const g2 = g.clone(); g2.translate(0, 0, zz * 0.0); b.add(steel, g2); }
  for (let i = 0; i < 56; i++) { const a = i / 56 * TAU; const g = new THREE.CylinderGeometry(0.1, 0.1, 5.2, 4); g.rotateX(Math.PI / 2); g.translate(Math.cos(a) * R, Math.sin(a) * R, 0); b.add(steel, g); }
  wheel.add(b.build('flyer-wheel'));
  // capsules
  const capGeo = new THREE.CapsuleGeometry(2.2, 5.0, 6, 14); capGeo.rotateZ(Math.PI / 2); capGeo.rotateX(Math.PI / 2); capGeo.scale(1, 1, 1);
  const capMat = new THREE.MeshStandardMaterial({ color: 0x6f8ea3, metalness: 0.6, roughness: 0.12, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 1.4 });
  nightMat(capMat, [0.8, 0.9, 1.0], 0.9, 'lamp', { basic: false });
  const caps = new THREE.InstancedMesh(capGeo, capMat, 28); caps.castShadow = true; root.add(caps);
  // supports: A-frame legs + base
  const legM = new THREE.MeshStandardMaterial({ color: 0xe4e6ea, roughness: 0.4, metalness: 0.5 });
  for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, hubY + 6, 8), legM); l.position.set(sx * 0.0, hubY / 2 - 3, sx * 7.5); l.rotation.x = -sx * 0.17; l.castShadow = true; root.add(l); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 6, 16), legM); hub.rotation.x = Math.PI / 2; hub.position.y = hubY; root.add(hub);
  const base = new THREE.Mesh(new THREE.BoxGeometry(70, 6, 36), new THREE.MeshStandardMaterial({ color: 0xbdbdb8, roughness: 0.6 })); base.position.set(-40, 3, 0); root.add(base);
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  const upd = (time) => { const rot = time * 0.0035; wheel.rotation.z = rot; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU + rot; p.set(Math.cos(a) * (R + 3.2), Math.sin(a) * (R + 3.2) + hubY, 0); m4.compose(p, q, s); caps.setMatrixAt(i, m4); } caps.instanceMatrix.needsUpdate = true; };
  upd(0);
  if (app) app.updaters.push((t) => upd(t));
  caps.frustumCulled = false;
  return root;
}

/* ============================================================ Esplanade domes */
export function buildEsplanade(T) {
  const root = new THREE.Group(); root.name = 'esplanade';
  const m = new THREE.MeshStandardMaterial({ color: 0xb7ab8a, metalness: 0.85, roughness: 0.32, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 1.2 });
  nightMat(m, [1.0, 0.8, 0.5], 0.55, 'lamp', { basic: false });
  for (const [x, z, rx, rz, ry] of [[-240, -1405, 62, 48, 30], [-335, -1440, 52, 40, 26]]) {
    let g = new THREE.SphereGeometry(1, 26, 12, 0, TAU, 0, Math.PI / 2).toNonIndexed(); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m); mesh.scale.set(rx, ry, rz); mesh.position.set(x, QY, z); mesh.rotation.y = -0.45; mesh.castShadow = true; root.add(mesh);
  }
  return root;
}
