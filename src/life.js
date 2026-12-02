import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U } from './atmos.js';
import { lightBasic, nightMat } from './lights.js';
import { MAX_BOATS } from './water.js';
import { rng, lerp, TAU, V3, smooth } from './util.js';
import { QY, shoreZ } from './ground.js';
import { arcZ, L, Zf } from './mbs.js';

/* ================================================================== boats */
function boatGeo() {
  // hull plan polygon (x forward), extruded up
  const sh = new THREE.Shape();
  sh.moveTo(-10, -3.0); sh.lineTo(6, -3.1); sh.quadraticCurveTo(12, -2.4, 14, 0); sh.quadraticCurveTo(12, 2.4, 6, 3.1); sh.lineTo(-10, 3.0); sh.closePath();
  const hull = new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.2, bevelSegments: 2, curveSegments: 10 });
  hull.rotateX(-Math.PI / 2); hull.translate(0, -0.35, 0);
  return hull;
}
export function buildBoats(app) {
  const root = new THREE.Group(); root.name = 'boats';
  const hullG = boatGeo();
  const white = new THREE.MeshStandardMaterial({ color: 0xe8ebee, roughness: 0.4 });
  const navy = new THREE.MeshStandardMaterial({ color: 0x1c2a3c, roughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: 0x9a2222, roughness: 0.5 });
  const win = lightBasic([1.0, 0.78, 0.5], 1.5, 'win');
  const navR = lightBasic([1, 0.05, 0.03], 18, 'lamp'), navG = lightBasic([0.05, 1, 0.2], 18, 'lamp'), navW = lightBasic([1, 0.95, 0.85], 26, 'lamp');
  const deck = lightBasic([1.0, 0.85, 0.6], 2.4, 'win');
  const specs = [
    { len: 26, kind: 0, cx: -520, cz: -620, rx: 330, rz: 190, sp: 0.020, ph: 0.4, hull: navy, decks: 2 },
    { len: 20, kind: 1, cx: -380, cz: -470, rx: 200, rz: 120, sp: -0.030, ph: 2.2, hull: white, decks: 1 },
    { len: 32, kind: 0, cx: -700, cz: -820, rx: 420, rz: 260, sp: 0.014, ph: 4.0, hull: red, decks: 2 },
    { len: 12, kind: 2, cx: -250, cz: -360, rx: 120, rz: 70, sp: 0.050, ph: 1.0, hull: white, decks: 0 },
    { len: 22, kind: 1, cx: -820, cz: -600, rx: 300, rz: 210, sp: -0.019, ph: 5.1, hull: navy, decks: 1 },
    { len: 16, kind: 2, cx: -560, cz: -330, rx: 260, rz: 80, sp: 0.036, ph: 3.3, hull: white, decks: 0 },
  ];
  const boats = [];
  specs.forEach((s, i) => {
    const g = new THREE.Group(); const k = s.len / 24;
    const inner = new THREE.Group(); inner.scale.set(k, k, k * 0.9); g.add(inner);
    const hull = new THREE.Mesh(hullG, s.hull); hull.castShadow = true; inner.add(hull);
    const b = (w, h, d, x, y, z, m) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.castShadow = true; inner.add(mesh); return mesh; };
    if (s.decks >= 1) { b(15, 2.0, 5.2, -2.5, 2.4, 0, white); b(15.2, 1.05, 5.4, -2.5, 2.5, 0, win); b(15.6, 0.25, 5.8, -2.5, 3.5, 0, white); }
    if (s.decks >= 2) { b(10, 1.8, 4.6, -4, 4.55, 0, white); b(10.2, 0.95, 4.8, -4, 4.6, 0, win); b(10.6, 0.25, 5.2, -4, 5.55, 0, white); }
    if (s.decks === 0) { b(4.5, 1.4, 2.8, -3, 1.9, 0, white); b(4.6, 0.7, 2.9, -3, 2.0, 0, win); }
    b(0.12, 3.4, 0.12, -1.5, 5.2 + (s.decks - 1) * 1.9, 0, white);
    const lt = (m, x, z) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 4), m); mesh.position.set(x, 1.7, z); inner.add(mesh); };
    lt(navR, 10, -1.6); lt(navG, 10, 1.6); const wl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 4), navW); wl.position.set(-1.5, 5.0 + s.decks * 0.9, 0); inner.add(wl);
    if (s.decks >= 1) b(14, 0.12, 5.4, -2.5, 3.65, 0, deck);
    root.add(g); boats.push({ g, s, i });
  });
  const upd = (time) => {
    const wb = app.bay.uniforms.uBoats.value, wp = app.bay.uniforms.uBoatP.value;
    for (const { g, s, i } of boats) {
      const a = s.ph + time * s.sp * Math.sign(s.sp || 1), dir = Math.sign(s.sp);
      const x = s.cx + Math.cos(a) * s.rx, z = s.cz + Math.sin(a) * s.rz;
      const dx = -Math.sin(a) * s.rx * dir, dz = Math.cos(a) * s.rz * dir; const l = Math.hypot(dx, dz);
      g.position.set(x, 0.3 + 0.05 * Math.sin(time * 0.9 + i), z); g.rotation.y = -Math.atan2(dz, dx);
      g.rotation.z = 0.01 * Math.sin(time * 0.7 + i * 2); g.rotation.x = 0.01 * Math.sin(time * 0.8 + i);
      if (i < MAX_BOATS) { wb[i].set(x, z, dx / l, dz / l); wp[i].set(s.len * 0.5, 1.0); }
    }
  };
  upd(0); app.updaters.push(upd);
  return root;
}

/* ================================================================== cars */
function carGeo() {
  const body = new THREE.BoxGeometry(4.4, 0.8, 1.8); body.translate(0, 0.75, 0);
  const cab = new THREE.BoxGeometry(2.4, 0.65, 1.6); cab.translate(-0.2, 1.4, 0);
  const g = mergeGeometries([body.toNonIndexed(), cab.toNonIndexed()], false);
  return g;
}
export function buildTraffic(app) {
  const root = new THREE.Group(); root.name = 'traffic';
  const rnd = rng(808);
  const roads = [];
  const mk = (pts, lanes) => { const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], 0, p[1])), false, 'centripetal'); const n = Math.max(40, Math.round(curve.getLength() / 5)); const sp = curve.getSpacedPoints(n); roads.push({ pts: sp, len: curve.getLength(), lanes }); };
  const arc = []; for (let x = -900; x <= 900; x += 30) arc.push([x, arcZ(x) + 92]);
  mk(arc, [-9.5, -6, -2.6, 2.6, 6, 9.5]);
  mk([[-420, -186], [-430, -100], [-445, 20], [-470, 140], [-520, 260], [-600, 400], [-700, 520], [-900, 700], [-1200, 900]], [-8.5, -5, -2, 2, 5, 8.5]);
  mk([[900, 92 + arcZ(900)], [1300, 40], [1800, -10], [2400, -20]], [-6, -3, 3, 6]);
  mk((() => { const p = []; for (let x = -250; x <= 250; x += 20) p.push([x, arcZ(x) - 118]); return p; })(), [-3, 3]);
  const cars = [];
  const palette = [0xf0f0f0, 0x1a1a1c, 0x8f9298, 0xa8a8aa, 0x3a4a60, 0x7a1d1d, 0xe8d8a8, 0x222a30, 0xdddddd];
  for (const r of roads) for (const lane of r.lanes) {
    const count = Math.round(r.len / (lane < 0 ? 52 : 46) * (r.lanes.length > 4 ? 1 : 0.8) * 0.9);
    for (let i = 0; i < count; i++) cars.push({ r, lane, s0: rnd() * r.len, v: (lane < 0 ? 1 : -1) * (9 + rnd() * 6) * (Math.abs(lane) < 4 ? 0.9 : 1.1), col: palette[Math.floor(rnd() * palette.length)] });
  }
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.6, envMapIntensity: 1.2 });
  const im = new THREE.InstancedMesh(carGeo(), bodyMat, cars.length); im.castShadow = false; im.frustumCulled = false;
  const headMat = lightBasic([1.0, 0.95, 0.85], 34, 'lamp'), tailMat = lightBasic([1.0, 0.06, 0.04], 22, 'lamp');
  const hl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.22, 1.35), headMat, cars.length); hl.frustumCulled = false;
  const tl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.2, 1.4), tailMat, cars.length); tl.frustumCulled = false;
  cars.forEach((c, i) => im.setColorAt(i, new THREE.Color(c.col)));
  root.add(im, hl, tl);
  const m4 = new THREE.Matrix4(), mh = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const tmp = new THREE.Vector3();
  const sampleAt = (r, s) => { const n = r.pts.length - 1, f = ((s % r.len) + r.len) % r.len / r.len * n, i = Math.min(n - 1, Math.floor(f)), t = f - i; return [r.pts[i], r.pts[i + 1], t]; };
  const upd = (time) => {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], [a, b, t] = sampleAt(c.r, c.s0 + c.v * time);
      p.set(lerp(a.x, b.x, t), QY + 0.03, lerp(a.z, b.z, t));
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, fx = dx / l * Math.sign(c.v), fz = dz / l * Math.sign(c.v);
      p.x += -fz * c.lane; p.z += fx * c.lane;       // lateral lane offset (right-hand traffic)
      const yaw = Math.atan2(-fz, fx);
      q.setFromAxisAngle(up, yaw); m4.compose(p, q, one); im.setMatrixAt(i, m4);
      tmp.set(2.15, 0.78, 0).applyQuaternion(q).add(p); mh.compose(tmp, q, one); hl.setMatrixAt(i, mh);
      tmp.set(-2.15, 0.78, 0).applyQuaternion(q).add(p); mh.compose(tmp, q, one); tl.setMatrixAt(i, mh);
    }
    im.instanceMatrix.needsUpdate = hl.instanceMatrix.needsUpdate = tl.instanceMatrix.needsUpdate = true;
  };
  upd(0); app.updaters.push(upd);
  return root;
}

/* ================================================================== fireworks */
export function buildFireworks(app, { origin = [-330, 0, -520], count = 9, period = 26, seed = 11, video = false } = {}) {
  const rnd = rng(seed), N = 640, K = 7;
  const O = [], V = [], P = [], C = [];
  const palette = [[1.0, 0.25, 0.1], [1.0, 0.75, 0.2], [0.2, 0.55, 1.0], [0.95, 0.2, 0.7], [0.3, 1.0, 0.5], [1.0, 0.95, 0.8], [0.7, 0.3, 1.0]];
  for (let b = 0; b < count; b++) {
    const t0 = video ? 46.0 + b * 0.54 + rnd() * 0.2 : 1.0 + b * (period - 4) / count + rnd() * 1.4, ox = video ? -60 + (rnd() - 0.5) * 520 : origin[0] + (rnd() - 0.5) * 300, oy = video ? 170 + rnd() * 100 : 180 + rnd() * 130, oz = video ? -120 + (rnd() - 0.5) * 160 : origin[2] + (rnd() - 0.5) * 240;
    const col = palette[Math.floor(rnd() * palette.length)], col2 = palette[Math.floor(rnd() * palette.length)];
    const speed = (video ? 88 : 62) + rnd() * 30, life = 2.5 + rnd() * 0.9, two = rnd() < 0.5;
    for (let i = 0; i < N; i++) {
      // fibonacci sphere
      const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), th = i * 2.399963, sp = speed * (0.82 + 0.18 * ((i * 7) % 10) / 10);
      const dx = Math.cos(th) * r, dz = Math.sin(th) * r;
      const c = two && (i % 2) ? col2 : col;
      for (let k = 0; k < K; k++) { O.push(ox, oy, oz); V.push(dx * sp, y * sp, dz * sp); P.push(t0, life, k, 2.0 + rnd() * 1.0); C.push(c[0], c[1], c[2]); }
    }
    for (let k = 0; k < 3; k++) { O.push(ox, oy, oz); V.push(0, 0, 0); P.push(t0, 0.3 + k * 0.08, 0, 11 + k * 8); C.push(col[0] * 0.8 + 0.3, col[1] * 0.8 + 0.3, col[2] * 0.8 + 0.3); }
    // rocket launch streak
    for (let k = 0; k < 14; k++) { O.push(ox, 30, oz); V.push(0, (oy - 30) / 0.9, 0); P.push(t0 - 0.9, 0.9, k * 0.5, 1.2); C.push(1, 0.85, 0.5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(O, 3)); g.setAttribute('aO', new THREE.Float32BufferAttribute(O, 3));
  g.setAttribute('aV', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(P, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3));
  const uniforms = { uTime: U.uTime, uPx: { value: 800 }, uShow: { value: 0 }, uExpInv: U.uExpInv, uPeriod: { value: video ? 4000 : period } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    vertexShader: `attribute vec3 aO, aV, aC; attribute vec4 aP; uniform float uTime, uPx, uPeriod; varying vec3 vC; varying float vA;
      void main(){
        float tt = mod(uTime - aP.x, uPeriod);
        float t = tt - aP.z * 0.024; float life = aP.y; float u = t / life;
        vec3 pos = aO; float a = 0.0;
        if (t > 0.0 && u < 1.0){
          float k = 1.7; bool rocket = aP.x < 0.0 ? false : false;
          pos = aO + aV * (1.0 - exp(-k * t)) / k; pos.y -= 9.8 * 0.5 * t * t * 0.32;
          a = pow(1.0 - u, 1.5) * (0.65 + 0.35 * sin(t * 37.0 + aP.w * 61.0)) * (1.0 - aP.z * 0.13);
        }
        vC = aC; vA = a;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = a > 0.001 ? clamp(aP.w * uPx / max(-mv.z, 1.0), 1.0, 40.0) : 0.0;
      }`,
    fragmentShader: `uniform float uShow, uExpInv; varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float m = smoothstep(0.5, 0.0, length(d)); m *= m; gl_FragColor = vec4(vC * vA * m * uShow * uExpInv * 16.0, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.name = 'fireworks'; pts.renderOrder = 8;
  pts.onBeforeRender = (r, s, cam) => { const rt = r.getRenderTarget(); const h = rt ? rt.height : r.domElement.height; uniforms.uPx.value = h * cam.projectionMatrix.elements[5] * 0.5; uniforms.uShow.value = Math.max(0, (U.uWin.value - 0.6) / 0.4); };
  return pts;
}

/* ================================================================== laser show */
export function buildLasers(app) {
  const root = new THREE.Group(); root.name = 'lasers';
  const cols = [[0.15, 1.0, 0.35], [0.1, 0.8, 1.0], [1.0, 0.15, 0.75], [0.6, 0.3, 1.0], [0.2, 1.0, 0.8], [1.0, 0.3, 0.2]];
  const geo = new THREE.CylinderGeometry(0.28, 0.28, 1400, 5, 1, true); geo.translate(0, 700, 0);
  const beams = [];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    nightMat(m, cols[i % cols.length], 14, 'show');
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.layers.set(1);
    const tower = (i % 3) - 1, x = tower * L.P, z = arcZ(x);
    mesh.position.set(x + (i % 2 ? 6 : -6), L.deckY + 1, z + (i < 3 ? -16 : i < 6 ? 0 : 10));
    root.add(mesh); beams.push({ mesh, ph: i * 1.7, i });
  }
  const upd = (time) => {
    for (const b of beams) {
      const az = (b.i % 2 ? 1 : -1) * (0.9 + 0.7 * Math.sin(time * 0.33 + b.ph)) + (b.i < 3 ? -2.2 : -1.6 + (b.i % 3) * 0.2);
      const el = 0.55 + 0.45 * Math.sin(time * 0.51 + b.ph * 1.3);       // elevation above horizon
      const dir = V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
      b.mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
    }
  };
  upd(0); app.updaters.push(upd);
  return root;
}

/* ================================================================== promenade people */
export function addPromenadePeople(fol, count = 160, seed = 3) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = lerp(-260, 330, r()), z = shoreZ(x) + 2 + r() * 70;
    const clustered = r() < 0.5;
    fol.tree('person', x, QY + 0.04, z, lerp(0.93, 1.06, r()), r() * TAU, lerp(0.9, 1.15, r()));
  }
}
