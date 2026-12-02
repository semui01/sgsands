import * as THREE from 'three';
import { applySet } from './textures.js';
import { Builder, flatPoly, ribbon, wallStrip, cyl, boxM, boxB, decal, bandX } from './geo.js';
import { clamp, lerp, rng, TAU, V3, canvasTexture, smooth } from './util.js';
import { U, patchMaterial } from './atmos.js';
import { lightBasic, nightMat } from './lights.js';
import { arcZ, arcRot, L } from './mbs.js';

export const QY = 3.2;     // quay / ground height above water

/* Water body outline (x,z). South shore west->east, channel east, NE land edge back west, north + west shores. */
export const BAY = [
  [-1500, -140], [-900, -150], [-500, -172], [-330, -184], [-220, -192], [-100, -197], [0, -199], [100, -198], [200, -206], [290, -222], [360, -228],
  [480, -205], [700, -140], [1000, -100], [1500, -80], [3400, -70],
  [3400, -235], [1500, -300], [950, -360], [650, -420], [470, -452], [330, -470], [220, -500], [150, -600], [120, -750], [100, -900], [20, -1050], [-80, -1200], [-180, -1330], [-350, -1430], [-600, -1480], [-850, -1430], [-1100, -1300], [-1350, -1050], [-1500, -750], [-1600, -450], [-1560, -250],
];
const SOUTH = BAY.slice(0, 11);
export function shoreZ(x) {
  const S = SOUTH;
  if (x <= S[0][0]) return S[0][1];
  for (let i = 0; i < S.length - 1; i++) if (x <= S[i + 1][0]) { const t = (x - S[i][0]) / (S[i + 1][0] - S[i][0]); return lerp(S[i][1], S[i + 1][1], t); }
  return S[S.length - 1][1];
}
/** Shoreline polyline (x,z) offset inland by `off` meters (approx.). */
export function shoreLine(x0, x1, off = 0, step = 8) { const p = []; for (let x = x0; x <= x1; x += step) p.push([x, shoreZ(x) + off]); return p; }

function roadTexture() {
  return canvasTexture(256, 512, (c, w, h) => {
    // u = along (x of canvas), v = across (y of canvas) : tile covers 12 m along, 24 m across
    c.fillStyle = '#3a3b3e'; c.fillRect(0, 0, w, h);
    const img = c.getImageData(0, 0, w, h); const d = img.data; const r = rng(4);
    for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n * 1.05; }
    c.putImageData(img, 0, 0);
    const mpx = h / 24;                                            // pixels per meter across
    const line = (yM, wM, dash) => { c.fillStyle = '#d9d9d2'; const y = yM * mpx, hh = wM * mpx;
      if (!dash) c.fillRect(0, y - hh / 2, w, hh); else c.fillRect(0, y - hh / 2, w * 0.5, hh); };
    line(0.45, 0.18, false); line(23.55, 0.18, false);
    line(12 - 0.2, 0.14, false); line(12 + 0.2, 0.14, false);
    for (const yy of [8.5, 5.0, 15.5, 19.0]) line(yy, 0.14, true);
  }, { repeat: true, srgb: true });
}

function lightPoolTexture() {
  return canvasTexture(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { repeat: false, srgb: false, mipmaps: true });
}

/** Large land slab with the bay cut out; macro colour variation via noise. */
export function buildLand(T) {
  const g = new THREE.Group(); g.name = 'land';
  const R = 9000;
  const shape = new THREE.Shape([new THREE.Vector2(-R, R), new THREE.Vector2(R, R), new THREE.Vector2(R, -R), new THREE.Vector2(-R, -R)]);
  shape.holes.push(new THREE.Path(BAY.map(p => new THREE.Vector2(p[0], -p[1]))));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: QY + 1.5, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, -1.5, 0);
  // metric UV: top uses (x,z); walls use (x+z, y)
  const pos = geo.attributes.position, uv = geo.attributes.uv, nrm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, pos.getX(i), pos.getZ(i)); else uv.setXY(i, pos.getX(i) + pos.getZ(i), pos.getY(i));
  }
  const top = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.concrete, 6);
  top.color.set(0xffffff);
  patchMaterial(top, 'landmacro', (shader) => {
    shader.uniforms.uNoise = U.uNoise;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLW = (modelMatrix * vec4(position,1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLW; uniform sampler2D uNoise;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float n1 = texture2D(uNoise, vLW.xz * 0.00045).r, n2 = texture2D(uNoise, vLW.xz * 0.0031 + 0.3).g;
          vec3 park = vec3(0.24, 0.50, 0.17); vec3 urban = vec3(1.0, 0.97, 0.92);
          float pm = smoothstep(0.40, 0.52, n1 + (n2 - 0.5) * 0.3);
          diffuseColor.rgb *= mix(urban, park, pm * 0.95) * (0.8 + 0.4 * n2); }`);
  });
  const wall = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.stone, 3.0); wall.color.set(0x8c887f);
  const mesh = new THREE.Mesh(geo, [top, wall]);
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'landSlab';
  g.add(mesh);
  return g;
}

/** Roads, plazas, promenade, lawns, lamps. Returns group + lamp positions (for night pools). */
export function buildGroundDetail(T, M, foliage) {
  const root = new THREE.Group(); root.name = 'groundDetail';
  const b = new Builder(); const rnd = rng(31);
  const y = QY;
  const asphalt = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.asphalt, 6); decal(asphalt, -1, -1);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.82, color: 0xffffff });
  roadMat.map.repeat.set(1 / 12, 1 / 24); decal(roadMat, -3, -3);
  const pave = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.paving, 4.8); pave.color.set(0xd2cdc4); decal(pave, -1, -1);
  const paveDark = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.pavingDark, 4.8); decal(paveDark, -2, -2);
  const wood = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.wood, 12, 1.12); decal(wood, -2, -2);
  const grass = applySet(new THREE.MeshStandardMaterial({ color: 0xffffff }), T.grass, 3); decal(grass, -1, -1);
  const rail = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.3 });
  const glassRail = new THREE.MeshStandardMaterial({ color: 0xa8c4d4, roughness: 0.05, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });

  const lamps = [];                       // [x, z, kind]
  const addLampLine = (pts, spacing, kind = 0, side = 0) => {
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], bb = pts[i], len = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
      let d = spacing - acc;
      while (d < len) { const t = d / len; lamps.push([lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), kind, Math.atan2(bb[1] - a[1], bb[0] - a[0])]); d += spacing; }
      acc = len - (d - spacing);
    }
  };

  // ---- Event plaza + promenade (between podium front and quay)
  {
    const x0 = -330, x1 = 330;
    const plazaN = (x) => shoreZ(x) + 7.5, plazaS = (x) => arcZ(x) - 108;
    // plaza paving north of podium
    b.add(pave, bandX(-300, 300, (x) => Math.min(plazaN(x), plazaS(x) - 1), (x) => plazaS(x), y + 0.01, 6));
    b.add(pave, bandX(-300, 300, plazaN, (x) => Math.max(plazaN(x) + 1, plazaS(x)), y + 0.012, 6));
    // wood boardwalk along the quay
    b.add(wood, bandX(x0, x1, (x) => shoreZ(x) + 0.6, (x) => shoreZ(x) + 8.2, y + 0.03, 4));
    // promenade railing (glass + steel)
    const rl = shoreLine(x0, x1, 0.55, 5);
    b.add(glassRail, wallStrip(rl, y + 0.03, y + 1.15), { cast: false });
    b.add(rail, wallStrip(rl, y + 1.15, y + 1.21), { cast: false });
    b.add(rail, wallStrip(rl, y + 1.21, y + 1.15, { flip: true }), { cast: false });
    addLampLine(shoreLine(x0, x1, 9.5, 5), 22, 1);
    // inner plaza lamps
    addLampLine(shoreLine(x0, x1, 40, 8), 28, 0);
    // trees along the promenade
    for (let x = -300; x < 300; x += 17) { foliage.tree('rain', x + rnd() * 5, y, shoreZ(x) + 12.5 + rnd() * 2, 8 + rnd() * 3, rnd() * TAU, 1.3); }
    for (let x = -310; x < 300; x += 9) { foliage.tree('shrub', x + rnd() * 3, y, shoreZ(x) + 15 + rnd(), 0.9 + rnd() * 0.4, rnd() * TAU, 1.6); }
  }

  // ---- roads: Bayfront Avenue behind the resort + Marina Boulevard (west) + loop
  const roads = [];
  const arcRoad = (x0, x1, dz, step = 12) => { const p = []; for (let x = x0; x <= x1; x += step) p.push([x, arcZ(x) + dz]); return p; };
  roads.push([arcRoad(-900, 900, 92), 26]);
  roads.push([arcRoad(-250, 250, -118, 10), 14]);     // plaza drop-off lane
  const mb = [[-420, -186], [-430, -100], [-445, 20], [-470, 140], [-520, 260], [-600, 400], [-700, 520]]; roads.push([mb, 26]);
  const mb2 = [[-700, 520], [-900, 700], [-1200, 900], [-1700, 1100]]; roads.push([mb2, 24]);
  const east = [[900, 92 + arcZ(900)], [1300, 40], [1800, -10], [2400, -20]]; roads.push([east, 24]);
  for (const [pts, w] of roads) {
    const sm = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], 0, p[1]))).getSpacedPoints(Math.max(8, Math.round(pts.length * 14))).map(v => [v.x, v.z]);
    b.add(roadMat, ribbon(sm, w, y + 0.02, { uvAcrossScale: 1 }), { cast: false });
    // sidewalks
    b.add(pave, ribbon(sm, w + 8, y + 0.015), { cast: false });
    addLampLine(sm, 30, 2);
  }
  // ---- lawns / parks
  const lawn = (poly) => b.add(grass, flatPoly(poly, y + 0.012), { cast: false });
  lawn([[-900, 120], [-480, 120], [-470, 400], [-900, 520]]);
  lawn([[-380, 150], [-60, 160], [-50, 330], [-380, 330]]);
  lawn([[60, 160], [400, 150], [420, 330], [60, 330]]);
  lawn([[480, 100], [1500, 40], [1600, 600], [500, 700]]);

  // ---- lamp posts (instanced) + light pools
  {
    const post = new THREE.Group();
    const pg = [];
    const g1 = cyl(0.08, 0.12, 8.2, 8, { y: 0 }), g2 = boxM(1.6, 0.1, 0.1, { y: 8.2, x: 0.8 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 0.5, metalness: 0.6 });
    const headMat = lightBasic([1.0, 0.76, 0.46], 24, 'lamp');
    const poles = [], heads = [], pools = [];
    const pm = new THREE.Matrix4();
    for (const l of lamps) {
      const [x, z, kind, a] = l;
      const h = kind === 1 ? 5.0 : kind === 2 ? 11.0 : 7.5;
      const m = new THREE.Matrix4().makeRotationY(-a + Math.PI / 2); m.setPosition(x, y, z);
      const sc = new THREE.Matrix4().makeScale(1, h / 8.2, 1);
      poles.push(m.clone().multiply(sc)); heads.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(1.45, h - 0.15, 0)));
      const pl = new THREE.Matrix4().makeTranslation(x, y + 0.045, z).multiply(new THREE.Matrix4().makeScale(h * 1.9, 1, h * 1.9)); pools.push(pl);
    }
    const mkI = (geo, mat, arr, cast = false) => { const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.castShadow = cast; im.computeBoundingSphere(); return im; };
    root.add(mkI(cyl(0.07, 0.11, 8.2, 8), poleMat, poles, false));
    const armGeo = boxM(1.7, 0.09, 0.09, { y: 8.1, x: 0.8 });
    root.add(mkI(armGeo, poleMat, poles));
    const headGeo = new THREE.SphereGeometry(0.28, 10, 6); headGeo.scale(1.6, 0.5, 1);
    root.add(mkI(headGeo, headMat, heads));
    const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({ map: lightPoolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff, fog: false });
    poolMat.polygonOffset = true; poolMat.polygonOffsetFactor = -4; poolMat.polygonOffsetUnits = -4;
    const pools_im = mkI(poolGeo, poolMat, pools); pools_im.renderOrder = 3; pools_im.layers.set(1); root.add(pools_im);
    // register light-pool colour with the lamp ramp
    nightMat(poolMat, [1.0, 0.66, 0.36], 0.16, 'lamp');
  }

  root.add(b.build('ground-detail'));
  return { root, lamps };
}
