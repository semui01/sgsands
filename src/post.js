import * as THREE from 'three';

const triGeo = new THREE.BufferGeometry();
triGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
triGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

class FS {
  constructor(material) {
    this.material = material;
    this.mesh = new THREE.Mesh(triGeo, material); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  render(renderer, target, clear = false) {
    renderer.setRenderTarget(target);
    if (clear) renderer.clear();
    renderer.render(this.scene, this.cam);
  }
}
const mk = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, ...extra });

const DOWN_FS = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uKaris; varying vec2 vUv;
vec3 T(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main(){
  vec3 a=T(vec2(-2,2)), b=T(vec2(0,2)), c=T(vec2(2,2)), d=T(vec2(-2,0)), e=T(vec2(0,0)), f=T(vec2(2,0)), g=T(vec2(-2,-2)), h=T(vec2(0,-2)), i=T(vec2(2,-2));
  vec3 j=T(vec2(-1,1)), k=T(vec2(1,1)), l=T(vec2(-1,-1)), m=T(vec2(1,-1));
  vec3 g0=(a+b+d+e)*0.25, g1=(b+c+e+f)*0.25, g2=(d+e+g+h)*0.25, g3=(e+f+h+i)*0.25, g4=(j+k+l+m)*0.25;
  vec3 r;
  if (uKaris > 0.5){
    float w0 = 0.125/(1.0+lum(g0)), w1 = 0.125/(1.0+lum(g1)), w2 = 0.125/(1.0+lum(g2)), w3 = 0.125/(1.0+lum(g3)), w4 = 0.5/(1.0+lum(g4));
    r = (g0*w0 + g1*w1 + g2*w2 + g3*w3 + g4*w4) / (w0+w1+w2+w3+w4);
  } else r = 0.125*(g0+g1+g2+g3) + 0.5*g4;
  gl_FragColor = vec4(r, 1.0);
}`;
const UP_FS = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uRadius; uniform float uGain; varying vec2 vUv;
vec3 T(vec2 o){ return texture2D(tSrc, vUv + o * uTexel * uRadius).rgb; }
void main(){
  vec3 r = T(vec2(0,0))*4.0 + (T(vec2(-1,0))+T(vec2(1,0))+T(vec2(0,-1))+T(vec2(0,1)))*2.0 + (T(vec2(-1,-1))+T(vec2(1,-1))+T(vec2(-1,1))+T(vec2(1,1)));
  gl_FragColor = vec4(r / 16.0 * uGain, 1.0);
}`;
// anamorphic streak: horizontal wide blur of bright pixels
const STREAK_FS = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uStep; uniform float uThresh; uniform float uFirst; varying vec2 vUv;
vec3 T(float o){ vec3 c = texture2D(tSrc, vUv + vec2(o * uStep * uTexel.x, 0.0)).rgb; if (uFirst > 0.5) c = max(c - vec3(uThresh), vec3(0.0)); return c; }
void main(){
  vec3 r = T(0.0) * 0.20;
  r += (T(1.0) + T(-1.0)) * 0.17 + (T(2.0) + T(-2.0)) * 0.13 + (T(3.0) + T(-3.0)) * 0.08 + (T(4.0) + T(-4.0)) * 0.02;
  gl_FragColor = vec4(r, 1.0);
}`;

const COMPOSITE_FS = /* glsl */`
uniform sampler2D tHDR, tBloom, tStreak, tOverlay;
uniform float uExposure, uBloom, uStreak, uVignette, uGrain, uTime, uCA, uFade, uSat, uContrast, uOverlayOn, uSharp;
uniform vec3 uShadowTint, uHighTint;
uniform vec2 uRes;
varying vec2 vUv;
const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c){ c = ACESInputMat * c; c = RRTAndODTFit(c); c = ACESOutputMat * c; return clamp(c, 0.0, 1.0); }
vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
  vec2 cc = uv - 0.5;
  float r2 = dot(cc, cc);
  vec3 hdr;
  if (uCA > 0.0){
    vec2 o = cc * r2 * uCA;
    hdr = vec3(texture2D(tHDR, uv + o).r, texture2D(tHDR, uv).g, texture2D(tHDR, uv - o).b);
  } else hdr = texture2D(tHDR, uv).rgb;
  vec3 bl = texture2D(tBloom, uv).rgb;
  vec3 st = uStreak > 0.0 ? texture2D(tStreak, uv).rgb : vec3(0.0);
  vec3 col = hdr + bl * uBloom + st * uStreak * vec3(0.55, 0.75, 1.15);
  col *= uExposure / 0.6;
  col = aces(col);
  col = srgb(col);
  // grading in display space
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5) * uContrast + 0.5;
  col += uShadowTint * pow(1.0 - clamp(l, 0.0, 1.0), 2.0);
  col *= mix(vec3(1.0), uHighTint, smoothstep(0.35, 1.0, l));
  // vignette
  float vg = smoothstep(0.18, 0.95, r2 * 1.9);
  col *= 1.0 - uVignette * vg;
  // grain + dither
  float n = h12(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) + h12(gl_FragCoord.xy * 1.37 + fract(uTime * 3.17) * 71.0) - 1.0;
  col += n * uGrain * (0.55 + 0.9 * (1.0 - l)) + (h12(gl_FragCoord.xy + 0.5) - 0.5) / 255.0;
  col = max(col, 0.0);
  if (uOverlayOn > 0.5){ vec4 ov = texture2D(tOverlay, vec2(uv.x, 1.0 - uv.y)); col = mix(col, ov.rgb, ov.a); }
  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
}`;

export class Post {
  constructor(renderer, { samples = 4, levels = 6 } = {}) {
    this.renderer = renderer; this.samples = samples; this.levels = levels;
    this.w = 16; this.h = 16;
    this.hdr = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.hdr.texture.minFilter = THREE.LinearFilter; this.hdr.texture.generateMipmaps = false;
    this.mips = [];
    this.down = new FS(mk(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } }));
    this.up = new FS(mk(UP_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1 }, uGain: { value: 1 } },
      { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true }));
    this.streakFS = new FS(mk(STREAK_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uStep: { value: 1 }, uThresh: { value: 1 }, uFirst: { value: 0 } }));
    this.streakA = null; this.streakB = null;
    this.overlayTex = null;
    this.comp = new FS(mk(COMPOSITE_FS, {
      tHDR: { value: null }, tBloom: { value: null }, tStreak: { value: null }, tOverlay: { value: null },
      uExposure: { value: 1 }, uBloom: { value: 0.06 }, uStreak: { value: 0 }, uVignette: { value: 0.35 }, uGrain: { value: 0.012 },
      uTime: { value: 0 }, uCA: { value: 0.0 }, uFade: { value: 1 }, uSat: { value: 1.13 }, uContrast: { value: 1.10 }, uOverlayOn: { value: 0 }, uSharp: { value: 0 },
      uShadowTint: { value: new THREE.Vector3(-0.004, 0.004, 0.012) }, uHighTint: { value: new THREE.Vector3(1.03, 1.0, 0.96) },
      uRes: { value: new THREE.Vector2() },
    }));
    this.settings = { exposure: 1, bloom: 0.06, streak: 0, vignette: 0.38, grain: 0.012, ca: 0.0, fade: 1, sat: 1.13, contrast: 1.10 };
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.hdr.setSize(w, h);
    for (const m of this.mips) m.dispose();
    this.mips = [];
    let mw = w, mh = h;
    for (let i = 0; i < this.levels; i++) {
      mw = Math.max(2, Math.ceil(mw / 2)); mh = Math.max(2, Math.ceil(mh / 2));
      const rt = new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false });
      rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
      this.mips.push(rt);
    }
    if (this.streakA) { this.streakA.dispose(); this.streakB.dispose(); }
    const sw = Math.max(4, Math.ceil(w / 4)), sh = Math.max(4, Math.ceil(h / 4));
    const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.streakA = new THREE.WebGLRenderTarget(sw, sh, o); this.streakB = new THREE.WebGLRenderTarget(sw, sh, o);
    this.comp.material.uniforms.uRes.value.set(w, h);
  }

  bloomPass(radius = 1.0) {
    const r = this.renderer, mips = this.mips;
    // down
    let src = this.hdr.texture, sw = this.w, sh = this.h;
    const du = this.down.material.uniforms;
    for (let i = 0; i < mips.length; i++) {
      du.tSrc.value = src; du.uTexel.value.set(1 / sw, 1 / sh); du.uKaris.value = i === 0 ? 1 : 0;
      this.down.render(r, mips[i]);
      src = mips[i].texture; sw = mips[i].width; sh = mips[i].height;
    }
    // up
    const uu = this.up.material.uniforms;
    for (let i = mips.length - 2; i >= 0; i--) {
      const s = mips[i + 1];
      uu.tSrc.value = s.texture; uu.uTexel.value.set(1 / s.width, 1 / s.height); uu.uRadius.value = radius; uu.uGain.value = 1.0;
      this.up.render(r, mips[i]);
    }
    return mips[0].texture;
  }

  streakPass() {
    // threshold on half-res bloom base, then 3 horizontal passes of growing step
    const r = this.renderer, u = this.streakFS.material.uniforms;
    let src = this.mips[1] ? this.mips[1].texture : this.mips[0].texture;
    const passes = [[1, 1], [4, 0], [10, 0]];
    let a = this.streakA, b = this.streakB;
    for (let i = 0; i < passes.length; i++) {
      u.tSrc.value = src; u.uTexel.value.set(1 / a.width, 1 / a.height); u.uStep.value = passes[i][0]; u.uFirst.value = passes[i][1]; u.uThresh.value = 6.0;
      this.streakFS.render(r, a);
      src = a.texture; [a, b] = [b, a];
    }
    return src;
  }

  /** Render scene with camera into HDR target, then bloom + composite to the canvas. */
  render(scene, camera, time = 0) {
    const r = this.renderer, s = this.settings;
    r.setRenderTarget(this.hdr); r.clear();
    r.render(scene, camera);
    this.finish(time);
  }
  finish(time = 0) {
    const r = this.renderer, s = this.settings, cu = this.comp.material.uniforms;
    const bloomTex = s.bloom > 0 ? this.bloomPass(1.0) : this.hdr.texture;
    const streakTex = s.streak > 0 ? this.streakPass() : this.hdr.texture;
    cu.tHDR.value = this.hdr.texture; cu.tBloom.value = bloomTex; cu.tStreak.value = streakTex;
    cu.uExposure.value = s.exposure; cu.uBloom.value = s.bloom; cu.uStreak.value = s.streak; cu.uVignette.value = s.vignette;
    cu.uGrain.value = s.grain; cu.uTime.value = time; cu.uCA.value = s.ca; cu.uFade.value = s.fade; cu.uSat.value = s.sat; cu.uContrast.value = s.contrast;
    cu.tOverlay.value = this.overlayTex; cu.uOverlayOn.value = this.overlayTex ? 1 : 0;
    this.comp.render(r, null);
  }
}
