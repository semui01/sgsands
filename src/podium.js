import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { makeFacade } from './facade.js';
import { applySet } from './textures.js';
import { Builder, boxM, boxB, quadGeo, flatPoly, wallStrip, prism, cyl, decal } from './geo.js';
import { rng, lerp, TAU, V3, smooth } from './util.js';
import { lightBasic, nightMat } from './lights.js';
import { arcZ, arcRot, L } from './mbs.js';
import { QY, shoreZ } from './ground.js';

const dd = (pts) => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.02);

export function buildPodium(T, M) {
  const root = new THREE.Group(); root.name = 'podium';
  const b = new Builder(); const rnd = rng(901);
  const y0 = QY, Hp = 22;
  const glassF = makeFacade({ mode: 2, bayW: 3.0, floorH: 7.0, glass: [0.07, 0.10, 0.12], mullion: [0.62, 0.63, 0.65], litProb: 0.9, mullionW: 0.06, emit: 1.6 });
  const stoneF = makeFacade({ mode: 1, bayW: 3.0, floorH: 3.5, spandrel: [0.55, 0.52, 0.46], mullion: [0.30, 0.28, 0.25], roughSpand: 0.55 });
  const whiteM = new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: 0.4 });
  const roofM = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.concrete, 5); roofM.color.set(0x8a8a86);
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7, metalness: 0.3 });
  const glassTop = new THREE.MeshStandardMaterial({ color: 0x2a3d4a, metalness: 0.9, roughness: 0.1, envMapIntensity: 1.3 });
  const skyGlow = lightBasic([1.0, 0.82, 0.55], 1.6, 'win');

  /* ---------- main podium outline */
  const xa = -225, xb = 225;
  const front = [], back = [];
  for (let x = xa; x <= xb; x += 6) front.push([x, arcZ(x) - 98 - 7 * Math.sin(x / 41)]);
  for (let x = xb; x >= xa; x -= 6) back.push([x, arcZ(x) + 62 + 5 * Math.cos(x / 53)]);
  const outline = dd([...front, ...back]);
  b.add(glassF, wallStrip(front, y0, y0 + Hp, { flip: true }));
  b.add(stoneF, wallStrip(back, y0, y0 + Hp, { flip: false }));
  b.add(stoneF, wallStrip([back[back.length - 1], front[0]], y0, y0 + Hp, { flip: false }));
  b.add(stoneF, wallStrip([front[front.length - 1], back[0]], y0, y0 + Hp, { flip: false }));
  b.add(roofM, flatPoly(outline, y0 + Hp));
  // parapet / fascia
  b.add(whiteM, wallStrip(front, y0 + Hp, y0 + Hp + 1.2, { flip: true }));
  b.add(whiteM, wallStrip(front, y0 + Hp + 1.2, y0 + Hp, { flip: false }));
  // canopy slabs along the front
  {
    const cp = front.map(p => [p[0], p[1] - 9]);
    const cp2 = front.map(p => [p[0], p[1]]);
    const pos = [], idx = [];
    const thick = 0.5, yC = y0 + 7.6;
    const g = new THREE.BufferGeometry(); const P = [];
    for (let i = 0; i < front.length; i++) { P.push(cp[i][0], yC, cp[i][1], cp2[i][0], yC, cp2[i][1], cp[i][0], yC + thick, cp[i][1], cp2[i][0], yC + thick, cp2[i][1]); }
    for (let i = 0; i < front.length - 1; i++) {
      const k = i * 4, n = k + 4;
      // top
      idx.push(k + 2, k + 3, n + 2, k + 3, n + 3, n + 2);
      // bottom
      idx.push(k, n, k + 1, k + 1, n, n + 1);
      // outer edge
      idx.push(k, k + 2, n, k + 2, n + 2, n);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals();
    const uv = new Float32Array(g.attributes.position.count * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = P[i * 3]; uv[i * 2 + 1] = P[i * 3 + 2]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    b.add(whiteM, g);
    for (let i = 0; i < front.length; i += 3) { const p = front[i], q = cp[i]; b.add(whiteM, cyl(0.28, 0.28, 7.6, 10, { x: q[0], z: q[1] + 0.4, y: y0 })); }
  }
  // skylight crystals + roof clutter
  for (let x = -180; x <= 180; x += 45) {
    const cz = arcZ(x) - 30 + 10 * Math.sin(x * 0.07), w = 22, d = 34, h = 7;
    const g = new THREE.BufferGeometry();
    const v = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2], [-w / 5, h, -d / 2 + 2], [w / 5, h, -d / 2 + 2], [w / 5, h, d / 2 - 2], [-w / 5, h, d / 2 - 2]];
    const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];
    const pos = []; for (const f of faces) { const tri = [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]; for (const t of tri) for (const i of t) pos.push(...v[i]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const uv = new Float32Array(pos.length / 3 * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.translate(x, y0 + Hp, cz);
    b.add(glassTop, g.clone()); const g2 = g.clone(); g2.scale(0.985, 0.985, 0.985); g2.translate(-x * 0.015, 0, -cz * 0.015); b.add(skyGlow, g2, { cast: false, receive: false });
  }
  for (let i = 0; i < 70; i++) { const x = lerp(-210, 210, rnd()), z = arcZ(x) + lerp(-70, 50, rnd()); if (Math.abs(x % 45) < 14 && z < arcZ(x) - 10 && z > arcZ(x) - 48) continue; if (Math.abs(z - arcZ(x)) < 22) continue; b.add(dark, boxB(lerp(3, 9, rnd()), lerp(1.5, 4, rnd()), lerp(3, 8, rnd()), x, y0 + Hp, z, rnd())); }

  /* ---------- convention hall (west/south-west) */
  {
    const poly = [[-440, arcZ(-440) + 15], [-235, arcZ(-235) + 20], [-235, arcZ(-235) + 150], [-440, arcZ(-440) + 175]];
    const cf = makeFacade({ mode: 1, bayW: 6.0, floorH: 5.5, spandrel: [0.82, 0.83, 0.84], mullion: [0.50, 0.51, 0.52], roughSpand: 0.38 });
    const pr = prism(poly, y0, 20);
    b.add(cf, pr.walls); b.add(roofM, pr.roof);
  }
  /* ---------- hotel services block behind towers (low) */
  {
    const pr = prism([[-150, arcZ(-150) + 62], [150, arcZ(150) + 62], [150, arcZ(150) + 110], [-150, arcZ(-150) + 110]], y0, 12);
    b.add(stoneF, pr.walls); b.add(roofM, pr.roof);
  }
  root.add(b.build('podium-main'));

  /* ---------- Crystal Pavilions */
  const cb = new Builder();
  const crystal = new THREE.MeshStandardMaterial({ color: 0x5f8296, metalness: 0.9, roughness: 0.07, envMapIntensity: 1.5, emissive: 0xffffff, emissiveIntensity: 0, flatShading: true });
  nightMat(crystal, [0.55, 0.78, 1.0], 0.85, 'win', { basic: false });
  const frameDay = new THREE.LineBasicMaterial({ color: 0x9aa4ae });
  const frameNight = new THREE.LineBasicMaterial({ color: 0xffffff }); nightMat(frameNight, [0.8, 0.92, 1.0], 6.0, 'lamp');
  const plinthM = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.stone, 3); plinthM.color.set(0xb4ab9a);
  function pavilion(cx, cz, pts, plinth, rot = 0) {
    const g = new THREE.Group(); g.position.set(cx, y0, cz); g.rotation.y = rot;
    let geo = new ConvexGeometry(pts.map(p => new THREE.Vector3(...p))); geo = geo.toNonIndexed(); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, crystal); m.castShadow = true; m.receiveShadow = true; g.add(m);
    const eg = new THREE.EdgesGeometry(geo, 4);
    g.add(new THREE.LineSegments(eg, frameDay)); const ln = new THREE.LineSegments(eg, frameNight); ln.scale.setScalar(1.002); g.add(ln);
    // plinth into the water
    const pb = new THREE.Mesh(boxM(plinth[0], 6, plinth[1], { y: -2.5 }), plinthM); pb.castShadow = pb.receiveShadow = true; g.add(pb);
    return g;
  }
  const nz = shoreZ(-62) - 30;
  root.add(pavilion(-62, nz, [[-16, 0, -11], [16, 0, -11], [16, 0, 11], [-16, 0, 11], [-13, 8, -9], [14, 10, -10], [13, 9, 10], [-14, 7, 9], [-6, 20, -3], [9, 24, 2], [0, 17, 6], [-10, 14, 0]], [40, 34], 0.05));
  const sz = shoreZ(72) - 10;
  root.add(pavilion(72, sz, [[-19, 0, -10], [19, 0, -10], [19, 0, 10], [-19, 0, 10], [-17, 12, -8], [17, 23, -7], [11, 21, 8], [-13, 11, 9], [0, 17, 0]], [46, 30], -0.08));
  // walkway slab to the north pavilion
  root.add((() => { const m = new THREE.Mesh(boxM(12, 1.0, 34, { x: -62, y: QY - 0.5, z: shoreZ(-62) - 12 }), plinthM); m.castShadow = m.receiveShadow = true; return m; })());
  return root;
}
