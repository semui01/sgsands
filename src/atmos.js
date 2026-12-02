import * as THREE from 'three';
import { clamp, lerp, smooth, deg, fbmTile, dataTexture, hash2i } from './util.js';

/* ------------------------------------------------------------------ shared uniforms */
const c3 = (r = 0, g = 0, b = 0) => new THREE.Color(r, g, b);
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: c3(1, 1, 1) },
  uSkyZen: { value: c3() }, uSkyMid: { value: c3() }, uSkyHor: { value: c3() },
  uSkyGlow: { value: c3() }, uSkyTwi: { value: c3() }, uSkyGround: { value: c3() },
  uSkyP: { value: new THREE.Vector4(1, 6, 1, 0) },
  uSunDisk: { value: 1 }, uStarI: { value: 0 }, uMoonI: { value: 0 },
  uCloudP: { value: new THREE.Vector4(0.5, 0.25, 0.02, 1) },
  uCloudLit: { value: c3() }, uCloudShade: { value: c3() }, uCloudUnder: { value: c3() },
  uTime: { value: 0 }, uWin: { value: 0 }, uLamp: { value: 0 }, uCaus: { value: 0 }, uExpInv: { value: 1 }, uPoolGlow: { value: c3() },
  uNoise: { value: null },
  uFogA: { value: new THREE.Vector4(2.4e-4, 1 / 1500, 0, 0) },
  uFogHaze: { value: c3() }, uFogHazeSun: { value: c3() }, uFogGlow: { value: c3() },
  uFogGlowDir: { value: new THREE.Vector3(0, 0, -1) },
};

/* ------------------------------------------------------------------ GLSL: atmosphere library */
export const SKY_LIB = /* glsl */`
#ifndef ATM_SUNDIR
#define ATM_SUNDIR
uniform vec3 uSunDir;
#endif
uniform vec3 uMoonDir, uSunCol, uSkyZen, uSkyMid, uSkyHor, uSkyGlow, uSkyTwi, uSkyGround;
uniform vec4 uSkyP, uCloudP;
uniform float uSunDisk, uStarI, uMoonI, uTime;
uniform vec3 uCloudLit, uCloudShade, uCloudUnder;
uniform sampler2D uNoise;

float atmHash(vec3 p){ p = fract(p*0.3183099 + vec3(.1,.2,.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }

vec3 skyGradient(vec3 V){
  float hp = max(V.y, 0.0);
  vec3 c = mix(uSkyHor, uSkyMid, smoothstep(0.0, 0.20, hp));
  c = mix(c, uSkyZen, smoothstep(0.10, 0.90, hp));
  float mu = dot(V, uSunDir);
  float band = exp(-hp * uSkyP.y);
  float g1 = pow(max(mu, 0.0), 5.0);
  float g2 = pow(max(mu, 0.0), 48.0);
  c += uSkyGlow * (g1 * (0.25 + 0.75 * band) * 0.55 + g2 * 1.1);
  c += uSkyTwi * band * (0.45 + 0.55 * mu);
  return c;
}

float cloudFbm(vec2 p, float lod){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++){ s += a * textureLod(uNoise, p, lod + float(i)*0.0).r; p = p * 2.07 + vec2(0.31, 0.17); a *= 0.5; }
  return s;
}

// returns rgb (display-referred radiance) and alpha
vec4 skyClouds(vec3 V){
  if (V.y < 0.004) return vec4(0.0);
  float inv = 1.0 / (V.y + 0.075);
  vec2 uv = V.xz * inv * uCloudP.y + vec2(uTime * 0.0020, uTime * 0.0007);
  float lod = clamp(log2(inv * 0.35), 0.0, 3.0);
  float d0 = cloudFbm(uv, lod);
  float cover = uCloudP.x;
  float dens = smoothstep(1.0 - cover - 0.02, 1.0 - cover + 0.24, d0 + 0.05);
  // light: sample toward the sun
  vec2 sunOff = normalize(uSunDir.xz + 1e-4) * 0.018 * (1.0 + 0.5*(1.0-uSunDir.y));
  float d1 = cloudFbm(uv + sunOff, lod);
  float lit = clamp(0.5 + (d0 - d1) * 5.0, 0.0, 1.0);
  float thick = clamp(dens * 1.4, 0.0, 1.0);
  float edge = clamp(dens * (1.0 - dens) * 4.0, 0.0, 1.0);
  vec3 col = mix(uCloudShade, uCloudLit, lit * (1.0 - 0.55 * thick) + 0.1);
  col += uCloudLit * edge * 0.35 * pow(max(dot(V, uSunDir), 0.0), 3.0);
  col += uCloudUnder * (1.0 - lit) * (0.4 + 0.6 * dens);
  float fade = smoothstep(0.004, 0.22, V.y);
  // cirrus: stretched high layer
  vec2 cu = vec2(V.x * 0.6 + V.z * 0.25, V.z) * inv * 0.12 + vec2(uTime * 0.0006, 0.0);
  float ci = textureLod(uNoise, cu * vec2(1.0, 3.5), 1.0).g;
  float cir = smoothstep(0.55, 0.95, ci) * 0.35 * fade;
  vec4 outc = vec4(col * dens, dens * fade * 0.96);
  outc.rgb *= fade;
  // blend cirrus beneath
  vec3 ccol = mix(uCloudShade, uCloudLit, 0.8) * 0.9 + uCloudUnder * 0.5;
  outc.rgb = outc.rgb + ccol * cir * (1.0 - outc.a);
  outc.a = outc.a + cir * (1.0 - outc.a);
  return outc;
}

vec3 skyRadiance(vec3 V, float diskOn){
  vec3 col = skyGradient(V);
  // stars
  if (uStarI > 0.001 && V.y > 0.0 && diskOn > 0.5){
    vec3 sp = V * 140.0; vec3 id = floor(sp); float h = atmHash(id);
    if (h > 0.985){
      vec3 f = fract(sp) - 0.5 - (vec3(atmHash(id+1.7), atmHash(id+3.1), atmHash(id+5.3)) - 0.5) * 0.5;
      float s = smoothstep(0.22, 0.0, length(f)) * (h - 0.985) * 66.0;
      col += vec3(0.8, 0.88, 1.0) * s * uStarI * smoothstep(0.0, 0.25, V.y) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 90.0));
    }
  }
  vec4 cl = skyClouds(V);
  // sun & moon (hidden behind clouds)
  float mu = dot(V, uSunDir);
  float sdisk = smoothstep(0.999987, 0.99999, mu) ;           // ~0.26 deg radius
  float limb = 0.55 + 0.45 * sqrt(max(0.0, 1.0 - (1.0 - mu) / 0.0000108));
  vec3 sun = uSunCol * sdisk * limb * 2200.0 * uSunDisk * smoothstep(-0.01, 0.02, V.y);
  float mm = dot(V, uMoonDir);
  vec3 moon = vec3(0.0);
  if (uMoonI > 0.001 && mm > 0.9995){
    float md = smoothstep(0.999955, 0.99997, mm);
    vec3 up = abs(uMoonDir.y) > 0.99 ? vec3(1,0,0) : vec3(0,1,0);
    vec3 tx = normalize(cross(up, uMoonDir)); vec3 ty = cross(uMoonDir, tx);
    vec2 q = vec2(dot(V, tx), dot(V, ty)) * 90.0;
    float mare = textureLod(uNoise, q * 0.35 + 0.2, 0.0).g;
    float crat = textureLod(uNoise, q * 1.7, 0.0).b;
    float shade = 0.62 + 0.30 * mare + 0.2 * (crat - 0.5);
    float terminator = smoothstep(-0.2, 0.5, dot(normalize(vec3(q, sqrt(max(0.0, 1.0 - dot(q,q) * 0.011)))), normalize(vec3(0.7, 0.3, 0.65))));
    moon = vec3(0.95, 0.96, 1.0) * md * shade * (0.12 + 0.88 * terminator) * uMoonI;
  }
  col += (sun + moon) * (1.0 - cl.a);
  col = col * (1.0 - cl.a) + cl.rgb;
  // below horizon
  col = mix(col, uSkyGround, smoothstep(0.0, -0.06, V.y));
  return col;
}
`;

const FOG_PARS_FRAG = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWP;
  varying float vFogDepth;
  uniform vec4 uFogA;
  #ifndef ATM_SUNDIR
  #define ATM_SUNDIR
  uniform vec3 uSunDir;
  #endif
  uniform vec3 uFogHaze, uFogHazeSun, uFogGlow, uFogGlowDir;
  void atmosFog(vec3 wp, out vec3 T, out vec3 I){
    vec3 rd = wp - cameraPosition; float d = length(rd); vec3 V = rd / max(d, 1e-4);
    float k = uFogA.y;
    float y0 = abs(cameraPosition.y), y1 = max(wp.y, 0.0);
    float dy = (y1 - y0) * k;
    float ey = abs(dy) < 0.02 ? exp(-y0 * k) : (exp(-y0 * k) - exp(-y1 * k)) / dy;
    float tau = uFogA.x * d * max(ey, 0.0);
    T = exp(-tau * vec3(1.0, 1.045, 1.12));
    float mu = dot(V, uSunDir);
    vec3 haze = mix(uFogHaze, uFogHazeSun, pow(max(mu, 0.0), 3.0));
    vec3 hd = normalize(vec3(V.x, 0.0, V.z) + vec3(1e-5));
    haze += uFogGlow * pow(max(dot(hd, uFogGlowDir), 0.0), 2.5);
    I = haze * (vec3(1.0) - T);
  }
#endif
`;
const FOG_APPLY = /* glsl */`
#ifdef USE_FOG
  { vec3 fT, fI; atmosFog(vFogWP, fT, fI); gl_FragColor.rgb = gl_FragColor.rgb * fT + fI; }
#endif
`;

/** Replace three's fog chunks and give every material the shared atmosphere uniforms. */
export function installAtmosphere() {
  const SC = THREE.ShaderChunk;
  SC.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogWP; varying float vFogDepth;\n#endif\n';
  SC.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length(mvPosition.xyz); vFogWP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif\n';
  SC.fog_pars_fragment = FOG_PARS_FRAG;
  SC.fog_fragment = FOG_APPLY;
  THREE.Material.prototype.onBeforeCompile = function (shader) { injectAtmUniforms(shader); };
  THREE.Material.prototype.customProgramCacheKey = function () { return 'atm|' + (this._patchKey || ''); };
}
const FOG_KEYS = ['uFogA', 'uFogHaze', 'uFogHazeSun', 'uFogGlow', 'uFogGlowDir', 'uSunDir'];
export function injectAtmUniforms(shader) { for (const k of FOG_KEYS) shader.uniforms[k] = U[k]; }
/** Patch a built-in material: fn(shader) edits the shader; key distinguishes program variants. */
export function patchMaterial(mat, key, fn) {
  mat._patchKey = key;
  mat.onBeforeCompile = (shader, r) => { injectAtmUniforms(shader); fn(shader, r); };
  return mat;
}
export const FOG_UNIFORMS = () => THREE.UniformsLib.fog;

/* ------------------------------------------------------------------ mood keyframes (display-referred sky colors) */
// sky colors are *display-referred* (after exposure); scene value = value / exposure.
const hexLin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const KF = [
  // el   sunI  sunCol       exp   zen                  mid                  hor                  glow                 twi                  haze                 hazeSun              fogD    cLit                 cShade               cUnder               stars  bloom
  { el: -20, sunI: 0, sunCol: '#ffffff', exp: 52, zen: [0.0035, 0.0058, 0.016], mid: [0.0065, 0.0095, 0.024], hor: [0.026, 0.026, 0.045], glow: [0, 0, 0], twi: [0.01, 0.006, 0.01], haze: [0.045, 0.050, 0.085], hazeSun: [0.05, 0.05, 0.09], fogD: 1.9e-4, cLit: [0.07, 0.075, 0.10], cShade: [0.03, 0.035, 0.055], cUnder: [0.03, 0.02, 0.02], stars: 1.0, bloom: 1.0 },
  { el: -12, sunI: 0, sunCol: '#ffffff', exp: 34, zen: [0.006, 0.014, 0.046], mid: [0.014, 0.026, 0.074], hor: [0.075, 0.07, 0.115], glow: [0.04, 0.02, 0.02], twi: [0.05, 0.025, 0.04], haze: [0.07, 0.075, 0.13], hazeSun: [0.09, 0.08, 0.14], fogD: 1.9e-4, cLit: [0.10, 0.11, 0.17], cShade: [0.04, 0.05, 0.08], cUnder: [0.07, 0.04, 0.05], stars: 0.7, bloom: 1.0 },
  { el: -7, sunI: 0, sunCol: '#ffffff', exp: 17, zen: [0.020, 0.050, 0.165], mid: [0.060, 0.098, 0.255], hor: [0.30, 0.22, 0.30], glow: [0.18, 0.07, 0.05], twi: [0.20, 0.09, 0.13], haze: [0.14, 0.16, 0.26], hazeSun: [0.22, 0.17, 0.24], fogD: 1.9e-4, cLit: [0.30, 0.25, 0.36], cShade: [0.08, 0.10, 0.17], cUnder: [0.28, 0.12, 0.12], stars: 0.2, bloom: 1.0 },
  { el: -3.5, sunI: 0, sunCol: '#ff5a20', exp: 5.2, zen: [0.034, 0.075, 0.24], mid: [0.12, 0.17, 0.38], hor: [0.62, 0.34, 0.30], glow: [0.55, 0.20, 0.10], twi: [0.34, 0.14, 0.17], haze: [0.30, 0.26, 0.33], hazeSun: [0.50, 0.28, 0.24], fogD: 2.1e-4, cLit: [0.75, 0.42, 0.40], cShade: [0.14, 0.16, 0.28], cUnder: [0.60, 0.20, 0.14], stars: 0, bloom: 1.0 },
  { el: -0.5, sunI: 1.4, sunCol: '#ff5c1e', exp: 1.15, zen: [0.045, 0.100, 0.31], mid: [0.20, 0.27, 0.49], hor: [0.50, 0.30, 0.28], glow: [1.1, 0.40, 0.12], twi: [0.34, 0.12, 0.16], haze: [0.30, 0.26, 0.36], hazeSun: [1.0, 0.45, 0.22], fogD: 2.4e-4, cLit: [1.4, 0.65, 0.40], cShade: [0.20, 0.22, 0.36], cUnder: [1.0, 0.30, 0.16], stars: 0, bloom: 1.0 },
  { el: 3, sunI: 5.0, sunCol: '#ff8e3e', exp: 0.62, zen: [0.052, 0.118, 0.34], mid: [0.20, 0.30, 0.54], hor: [0.60, 0.46, 0.46], glow: [1.0, 0.50, 0.18], twi: [0.20, 0.08, 0.08], haze: [0.36, 0.38, 0.50], hazeSun: [1.0, 0.58, 0.30], fogD: 2.3e-4, cLit: [1.6, 0.95, 0.60], cShade: [0.22, 0.27, 0.44], cUnder: [0.9, 0.38, 0.20], stars: 0, bloom: 1.0 },
  { el: 8, sunI: 8.2, sunCol: '#ffb673', exp: 0.42, zen: [0.058, 0.14, 0.40], mid: [0.22, 0.34, 0.60], hor: [0.58, 0.60, 0.68], glow: [0.95, 0.55, 0.25], twi: [0.05, 0.02, 0.02], haze: [0.38, 0.45, 0.58], hazeSun: [0.95, 0.68, 0.42], fogD: 2.2e-4, cLit: [1.7, 1.2, 0.85], cShade: [0.28, 0.33, 0.50], cUnder: [0.7, 0.35, 0.2], stars: 0, bloom: 1.0 },
  { el: 22, sunI: 11.0, sunCol: '#ffe6c4', exp: 0.38, zen: [0.075, 0.18, 0.52], mid: [0.22, 0.38, 0.72], hor: [0.60, 0.70, 0.84], glow: [0.7, 0.5, 0.3], twi: [0, 0, 0], haze: [0.46, 0.57, 0.74], hazeSun: [0.84, 0.76, 0.60], fogD: 1.9e-4, cLit: [1.6, 1.5, 1.4], cShade: [0.34, 0.42, 0.60], cUnder: [0.3, 0.25, 0.22], stars: 0, bloom: 1.0 },
  { el: 60, sunI: 13.0, sunCol: '#fff3e0', exp: 0.34, zen: [0.082, 0.20, 0.58], mid: [0.24, 0.42, 0.78], hor: [0.60, 0.74, 0.88], glow: [0.55, 0.45, 0.30], twi: [0, 0, 0], haze: [0.52, 0.64, 0.80], hazeSun: [0.78, 0.76, 0.68], fogD: 1.7e-4, cLit: [1.6, 1.58, 1.52], cShade: [0.40, 0.48, 0.66], cUnder: [0.3, 0.3, 0.3], stars: 0, bloom: 1.0 },
];
for (const k of KF) { k.sunColL = hexLin(k.sunCol); }

function lerpArr(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
export function moodAt(el) {
  let i = 0;
  while (i < KF.length - 2 && el > KF[i + 1].el) i++;
  const a = KF[i], b = KF[i + 1];
  const t0 = clamp((el - a.el) / (b.el - a.el));
  const t = t0 * t0 * (3 - 2 * t0);
  const m = { el };
  for (const k of ['zen', 'mid', 'hor', 'glow', 'twi', 'haze', 'hazeSun', 'cLit', 'cShade', 'cUnder']) m[k] = lerpArr(a[k], b[k], t);
  m.sunColL = lerpArr(a.sunColL, b.sunColL, t);
  m.sunI = lerp(a.sunI, b.sunI, t);
  m.fogD = lerp(a.fogD, b.fogD, t);
  m.stars = lerp(a.stars, b.stars, t);
  // exposure interpolated in log space
  m.exp = Math.exp(lerp(Math.log(a.exp), Math.log(b.exp), t));
  return m;
}

/* ------------------------------------------------------------------ Atmosphere controller */
export class Atmosphere {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.az = deg(-64);           // sun azimuth: angle from -Z toward -X (radians)
    this.el = 10;
    this.mood = moodAt(10);
    this.night = 0; this.lampOn = 0;
    this.cloudCover = 0.52; this.fogScale = 0.62;
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1);
    this.moonLight = new THREE.DirectionalLight(0x8fa8ff, 0);
    this.sunLight.castShadow = true;
    scene.add(this.sunLight, this.sunLight.target, this.moonLight, this.moonLight.target);
    this.noiseTex = makeNoiseTexture();
    U.uNoise.value = this.noiseTex;

    // sky dome
    const mat = new THREE.ShaderMaterial({
      uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }`,
      fragmentShader: `${SKY_LIB}\nvarying vec3 vDir; void main(){ gl_FragColor = vec4(skyRadiance(normalize(vDir), uSunDisk), 1.0); }`,
    });
    mat.depthFunc = THREE.LessEqualDepth;
    this.skyGeo = new THREE.IcosahedronGeometry(1, 4);
    this.sky = new THREE.Mesh(this.skyGeo, mat);
    this.sky.frustumCulled = false; this.sky.renderOrder = 9999; this.sky.name = 'sky';
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    this.envMesh = new THREE.Mesh(this.skyGeo, mat); this.envMesh.frustumCulled = false;
    this.envScene.add(this.envMesh);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.lastEnvEl = 1e9;
    this.envSize = 128;
    this.setSun(this.el);
  }

  sunDirection(el = this.el) {
    const e = deg(el);
    return new THREE.Vector3(-Math.sin(this.az) * Math.cos(e), Math.sin(e), -Math.cos(this.az) * Math.cos(e)).normalize();
  }

  /** Set sun elevation (degrees). Updates all shared uniforms & lights. */
  setSun(el, cloudCover = this.cloudCover) {
    this.el = el; this.cloudCover = cloudCover;
    const m = this.mood = moodAt(el);
    const sd = this.sunDirection(el);
    const ex = m.exp, inv = 1 / ex;
    U.uSunDir.value.copy(sd);
    // night factors (artificial lights)
    this.night = 1 - smooth(-7.5, 2.5, el);
    this.lampOn = 1 - smooth(-4.5, 0.5, el);
    U.uWin.value = this.night; U.uLamp.value = this.lampOn; U.uExpInv.value = 1 / ex;
    const md = new THREE.Vector3(0.62, 0.55, -0.55).normalize();
    U.uMoonDir.value.copy(md);
    U.uMoonI.value = 40 * (1 - smooth(-14, -4, el)) * inv * 0.6;
    this.moonLight.position.copy(md.clone().multiplyScalar(1000));
    this.moonLight.intensity = 0.010 * (1 - smooth(-6, 0, el));
    U.uSunCol.value.setRGB(...m.sunColL);
    const sc = (a, k = 1) => [a[0] * inv * k, a[1] * inv * k, a[2] * inv * k];
    U.uSkyZen.value.setRGB(...sc(m.zen)); U.uSkyMid.value.setRGB(...sc(m.mid)); U.uSkyHor.value.setRGB(...sc(m.hor));
    U.uSkyGlow.value.setRGB(...sc(m.glow)); U.uSkyTwi.value.setRGB(...sc(m.twi));
    const skyAvg = (m.zen[0] + m.mid[0] + m.hor[0] + m.zen[1] + m.mid[1] + m.hor[1] + m.zen[2] + m.mid[2] + m.hor[2]) / 9 * inv;
    const gk = 0.20 * (m.sunI * Math.max(Math.sin(deg(el)), 0) / Math.PI * 0.8 + skyAvg * 0.9);
    const city = this.night * 0.0016;
    U.uSkyGround.value.setRGB(gk * 1.04 + city * 1.0, gk * 0.98 + city * 0.62, gk * 0.88 + city * 0.32);
    U.uSkyP.value.set(1, lerp(5.0, 11.0, smooth(-6, 6, el)), 1, 0);
    U.uStarI.value = m.stars * 2.4 * inv * 1.0;
    U.uCloudP.value.set(cloudCover, 0.28, 0.02, 1);
    U.uCloudLit.value.setRGB(...sc(m.cLit)); U.uCloudShade.value.setRGB(...sc(m.cShade)); U.uCloudUnder.value.setRGB(...sc(m.cUnder));
    U.uFogA.value.x = m.fogD * (this.fogScale || 1);
    U.uFogHaze.value.setRGB(...sc(m.haze)); U.uFogHazeSun.value.setRGB(...sc(m.hazeSun));
    const gl = this.night * 0.07 * inv;
    U.uFogGlow.value.setRGB(gl * 1.0, gl * 0.55, gl * 0.26);
    // lights
    const dist = 900;
    this.sunLight.color.setRGB(...m.sunColL);
    this.sunLight.intensity = m.sunI * smooth(-1.5, 0.6, el);
    this.sunLight.position.copy(this.sunLight.target.position).addScaledVector(sd, dist);
    this.sunLight.visible = this.sunLight.intensity > 0.01;
    this.scene.environmentIntensity = 1.0;
    this.exposure = ex;
  }

  /** Re-capture environment map for IBL (call after setSun when mood changed). */
  captureEnv(force = false, eps = 0.08) {
    if (!force && Math.abs(this.el - this.lastEnvEl) < eps) return;
    this.lastEnvEl = this.el;
    const prev = U.uSunDisk.value; U.uSunDisk.value = 0;
    const st = U.uStarI.value; U.uStarI.value = 0;
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: this.envSize });
    U.uSunDisk.value = prev; U.uStarI.value = st;
    if (old) old.dispose();
    this.scene.environment = this.envRT.texture;
  }

  update(time) { U.uTime.value = time; }
}

/* ------------------------------------------------------------------ noise texture (tileable, RGBA) */
export function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    // R: soft cloud fbm, G: second fbm (cirrus/moon), B: finer fbm, A: white-ish value
    const r = fbmTile(u, v, 4, 6, 11, 0.52), g = fbmTile(u, v, 6, 6, 29, 0.55), b = fbmTile(u, v, 8, 5, 53, 0.6);
    data[i] = clamp((r - 0.5) * 1.9 + 0.5) * 255; data[i + 1] = clamp((g - 0.5) * 1.9 + 0.5) * 255; data[i + 2] = clamp((b - 0.5) * 1.8 + 0.5) * 255;
    data[i + 3] = hash2i(x, y, 7) * 255;
  }
  return dataTexture(size, size, data, { repeat: true, mipmaps: true });
}
