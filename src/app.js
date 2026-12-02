import * as THREE from 'three';
import { installAtmosphere, Atmosphere, U } from './atmos.js';
import { PlanarReflection, createBayWater } from './water.js';
import { Post } from './post.js';
import { clamp, lerp, smooth } from './util.js';
import { updateNightLights } from './lights.js';

export const QUALITY = {
  // reflection res scale, shadow map size, msaa, bloom levels
  low:    { refl: 0.35, shadow: 2048, msaa: 0, levels: 5, env: 64 },
  medium: { refl: 0.5,  shadow: 2048, msaa: 4, levels: 6, env: 128 },
  high:   { refl: 0.6,  shadow: 4096, msaa: 4, levels: 6, env: 128 },
  video:  { refl: 0.6,  shadow: 4096, msaa: 4, levels: 6, env: 128 },
};

export class App {
  constructor(canvas, { quality = 'medium', preserve = false } = {}) {
    installAtmosphere();
    this.q = QUALITY[quality] || QUALITY.medium;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: preserve, alpha: false });
    renderer.setPixelRatio(1);
    renderer.autoClear = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.00001);
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 40000);
    this.camera.layers.enable(1);
    // Portrait screens: widen the vertical FOV (through zoom) so the resort still fits the narrow width.
    { const cam = this.camera, proto = Object.getPrototypeOf(cam);
      cam.updateProjectionMatrix = function () { const a = this.aspect; this.zoom = a < 1 ? Math.max(0.45, Math.min(1, a / 1.2)) : 1; proto.updateProjectionMatrix.call(this); }; }
    this.atm = new Atmosphere(renderer, this.scene);
    this.atm.envSize = this.q.env;
    this.refl = new PlanarReflection({ scale: this.q.refl });
    const bay = this.bay = createBayWater(this.refl);
    this.scene.add(bay.mesh);
    this.post = new Post(renderer, { samples: this.q.msaa, levels: this.q.levels });
    this.time = 0;
    this.exposureAdj = 1;
    this.updaters = [];       // fn(time, app)
    this.poolMats = [];       // pool-like water materials (uLight/uGlow driven by mood)
    this.shadowDirty = true;
    this.width = 16; this.height = 16;
    this.setupSunShadow();
    this.sunTarget = new THREE.Vector3(0, 60, 0);
  }

  setupSunShadow() {
    const L = this.atm.sunLight, s = L.shadow;
    s.mapSize.set(this.q.shadow, this.q.shadow);
    const c = s.camera; const E = this.shadowExtent = 420;
    c.left = -E; c.right = E; c.top = E; c.bottom = -E; c.near = 1; c.far = 7000; c.updateProjectionMatrix();
    s.bias = -0.00002; s.normalBias = 0.5; s.radius = 1.5;
    L.castShadow = true;
  }

  resize(w, h) {
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
    this.refl.setSize(w, h);
  }

  /** Set time-of-day through sun elevation (deg). */
  setSunElevation(el, clouds) {
    const prev = this.atm.el;
    this.atm.setSun(el, clouds === undefined ? this.atm.cloudCover : clouds);
    this.atm.sunLight.target.position.copy(this.sunTarget);
    this.atm.sunLight.position.copy(this.sunTarget).addScaledVector(U.uSunDir.value, 3200);
    this.atm.sunLight.target.updateMatrixWorld(); this.atm.sunLight.updateMatrixWorld();
    if (this.shadowEl === undefined || Math.abs(this.shadowEl - el) > 0.12 || this.shadowDirty) { this.shadowDirty = true; this.shadowEl = el; }
    this.atm.captureEnv(false, this.envEps);
    this.applyMood();
    updateNightLights(this.atm);
  }

  applyMood() {
    const m = this.atm.mood, ps = this.post.settings;
    ps.exposure = m.exp * this.exposureAdj;
    const nt = this.atm.night; ps.bloom = (0.05 + 0.032 * nt) * (this.bloomAdj ?? 1); ps.streak = 0.11 * Math.pow(nt, 1.5) * (this.streakAdj ?? 1);
    const wl = this.bay.uniforms.uBodyLight.value;
    const sunTerm = Math.max(Math.sin(THREE.MathUtils.degToRad(this.atm.el)), 0) * m.sunI / Math.PI * 0.7;
    const inv = 1 / m.exp;
    U.uCaus.value = Math.max(Math.sin(THREE.MathUtils.degToRad(this.atm.el)), 0) * m.sunI / Math.PI * 0.45 * smooth(-1.5, 0.6, this.atm.el);
    U.uPoolGlow.value.setRGB(0.012, 0.16, 0.18).multiplyScalar(this.atm.lampOn);
    const skyAvg = [(m.zen[0] + m.mid[0] + m.hor[0]) / 3, (m.zen[1] + m.mid[1] + m.hor[1]) / 3, (m.zen[2] + m.mid[2] + m.hor[2]) / 3];
    wl.setRGB(sunTerm * m.sunColL[0] + skyAvg[0] * inv * 0.9, sunTerm * m.sunColL[1] + skyAvg[1] * inv * 0.9, sunTerm * m.sunColL[2] + skyAvg[2] * inv * 0.9);
    for (const pm of this.poolMats) { pm.uniforms.uLight.value.copy(wl); pm.uniforms.uGlow.value.copy(U.uPoolGlow.value); }
  }

  /** Render one frame with the current state. */
  render(time = this.time) {
    this.time = time;
    U.uTime.value = time;
    for (const f of this.updaters) f(time, this);
    const cam = this.camera;
    cam.updateMatrixWorld();
    const r = this.renderer;
    // shadows (re-rendered only when sun moved)
    if (this.shadowDirty) { r.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    // planar reflection
    if (this.refl.enabled) {
      this.bay.mesh.visible = false;
      this.refl.update(r, this.scene, cam);
      this.bay.mesh.visible = true;
    }
    this.post.render(this.scene, cam, time);
  }

  /** Configure camera from a shot description. */
  setCamera({ pos, look, fov = 40, roll = 0, near = 0.5, far = 40000 }) {
    const c = this.camera;
    c.position.set(...pos);
    c.up.set(0, 1, 0);
    c.lookAt(new THREE.Vector3(...look));
    if (roll) c.rotateZ(roll);
    c.fov = fov; c.near = near; c.far = far; c.aspect = this.width / this.height;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
