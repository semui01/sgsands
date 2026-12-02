import * as THREE from 'three';
import { U } from './atmos.js';
import { fbmTile, normalFromHeight } from './util.js';

/** Planar reflection helper (Reflector-style virtual camera at y = planeY). */
export class PlanarReflection {
  constructor({ scale = 0.5, planeY = 0 } = {}) {
    this.scale = scale; this.planeY = planeY;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 });
    this.rt.texture.minFilter = THREE.LinearFilter; this.rt.texture.magFilter = THREE.LinearFilter; this.rt.texture.generateMipmaps = false;
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(0);
    this.texMat = new THREE.Matrix4();
    this.enabled = true;
  }
  setSize(w, h) { this.rt.setSize(Math.max(8, Math.round(w * this.scale)), Math.max(8, Math.round(h * this.scale))); }

  update(renderer, scene, camera) {
    const n = new THREE.Vector3(0, 1, 0), p0 = new THREE.Vector3(0, this.planeY, 0);
    const camPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    // virtual camera position
    const view = new THREE.Vector3().subVectors(p0, camPos); view.reflect(n).negate().add(p0);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(camPos);
    const target = new THREE.Vector3().subVectors(p0, look); target.reflect(n).negate().add(p0);
    const vc = this.cam;
    vc.position.copy(view);
    vc.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
    vc.lookAt(target);
    vc.near = camera.near; vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);
    vc.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    // texture matrix (before oblique clipping)
    this.texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.texMat.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    // oblique near plane clipping to the water plane
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p0).applyMatrix4(vc.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = vc.projectionMatrix;
    const q = new THREE.Vector4(
      (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0],
      (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5], -1.0,
      (1.0 + pm.elements[10]) / pm.elements[14]);
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm.elements[2] = clip.x; pm.elements[6] = clip.y; pm.elements[10] = clip.z + 1.0 - 0.003; pm.elements[14] = clip.w;

    const prevRT = renderer.getRenderTarget();
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.setRenderTarget(prevRT);
  }
}

export function makeWaterNormalMap(size = 256) {
  const hf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    hf[y * size + x] = fbmTile(u, v, 4, 5, 101, 0.55) * 1.0 + fbmTile(u, v, 16, 3, 7, 0.5) * 0.35;
  }
  return normalFromHeight(size, size, hf, 4.0, { repeat: true });
}

export const MAX_BOATS = 8;
export function createBayWater(refl) {
  const wn = makeWaterNormalMap();
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(uniforms, {
    uRefl: { value: refl.rt.texture }, uTexMat: { value: refl.texMat }, uWN: { value: wn },
    uBodyAlbedo: { value: new THREE.Color(0.012, 0.030, 0.034) }, uBodyLight: { value: new THREE.Color(1, 1, 1) },
    uWave: { value: 1.0 }, uSmear: { value: 1.0 }, uReflGain: { value: 1.0 },
    uBoats: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uBoatP: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector2(0, 0)) },
    uLampTint: { value: new THREE.Color(0, 0, 0) },
  });
  for (const k of ['uTime', 'uSunDir', 'uSunCol']) uniforms[k] = U[k];
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true,
    vertexShader: /* glsl */`
      uniform mat4 uTexMat; varying vec3 vWP; varying vec4 vTC;
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vTC = uTexMat * wp;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uRefl, uWN; uniform vec3 uBodyAlbedo, uBodyLight, uSunCol, uLampTint; uniform float uTime, uWave, uSmear, uReflGain;
      uniform vec4 uBoats[${MAX_BOATS}]; uniform vec2 uBoatP[${MAX_BOATS}];
      varying vec3 vWP; varying vec4 vTC;
      #include <fog_pars_fragment>
      float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      vec2 waveSlope(vec2 p, float fp){
        vec2 g = vec2(0.0);
        for (int i = 0; i < 7; i++){
          float fi = float(i);
          vec2 dir = normalize(vec2(cos(fi*2.399 + 0.4), sin(fi*2.399 + 0.4)));
          float k = 0.42 * pow(1.52, fi);
          float w = sqrt(9.81 * k) * 0.9;
          float a = 0.045 / pow(1.55, fi);
          float att = 1.0 / (1.0 + pow(k * fp * 0.9, 2.0));
          g += dir * (a * k * cos(dot(dir, p) * k + w * uTime + fi * 2.1) * att);
        }
        return g * uWave;
      }
      void main(){
        vec3 toCam = cameraPosition - vWP; float dist = length(toCam); vec3 V = toCam / dist;
        float fp = dist * 0.0011 / max(V.y, 0.035);
        vec2 g = waveSlope(vWP.xz, fp);
        // fine ripples from tileable normal map (distance-faded)
        float fade = 1.0 / (1.0 + fp * 0.9);
        vec2 n1 = texture2D(uWN, vWP.xz * 0.09 + vec2(uTime*0.010, uTime*0.006)).xy * 2.0 - 1.0;
        vec2 n2 = texture2D(uWN, vWP.xz * 0.31 - vec2(uTime*0.017, -uTime*0.012)).xy * 2.0 - 1.0;
        g += (n1 * 0.55 + n2 * 0.45) * 0.085 * fade * uWave;
        // boat wakes
        float foam = 0.0;
        for (int i = 0; i < ${MAX_BOATS}; i++){
          vec4 b = uBoats[i]; vec2 bp = uBoatP[i];
          if (bp.x > 0.5){
            vec2 d = vWP.xz - b.xy; vec2 dir = b.zw;
            float along = -dot(d, dir); vec2 perp = d + dir * along;
            float across = length(perp);
            float L = bp.x;
            if (along > -0.4 * L && along < 20.0 * L){
              float spread = 0.32 * max(along, 0.0) + 0.45 * L;
              float vwake = exp(-pow((across - spread) / (0.07 * max(along, 0.0) + 0.18 * L), 2.0)) * exp(-along / (7.0 * L));
              float center = exp(-pow(across / (0.35 * L + 0.04 * max(along, 0.0)), 2.0)) * exp(-along / (5.0 * L)) * smoothstep(-0.4*L, 0.4*L, along);
              float nz = texture2D(uWN, vWP.xz * 0.2 + float(i)).z;
              float f = (vwake * 0.8 + center * 1.1) * smoothstep(0.3, 0.7, nz + 0.25);
              foam += f * bp.y;
              g += normalize(perp + 1e-4) * (vwake * 0.06 * cos(along * 2.2 + float(i))) * bp.y * fade;
            }
          }
        }
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float cosT = clamp(dot(N, V), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
        F = clamp(F, 0.0, 1.0);
        // planar reflection with vertical smear
        vec2 uv = vTC.xy / vTC.w;
        vec2 off = N.xz * (0.020 + 0.008 * (1.0 - V.y));
        float sm = (0.0022 + length(g) * 0.075) * uSmear * (1.0 + 2.2 * (1.0 - V.y));
        vec3 R = vec3(0.0); float wsum = 0.0;
        float jit = h21(gl_FragCoord.xy + fract(uTime) * 17.0);
        for (int i = 0; i < 9; i++){
          float fi = (float(i) + jit) / 9.0 - 0.5;
          float w = 1.0 - abs(fi) * 1.25;
          vec2 o = vec2((h21(vec2(float(i), 3.0) + floor(gl_FragCoord.xy*0.5)) - 0.5) * sm * 0.6, fi * sm * 3.2);
          vec3 s = texture2D(uRefl, uv + off + o).rgb;
          s = min(s, vec3(260.0));
          R += s * w; wsum += w;
        }
        R = R / wsum * uReflGain;
        // body color
        vec3 body = uBodyAlbedo * uBodyLight * (0.55 + 0.45 * smoothstep(0.0, 0.7, V.y)) + uLampTint;
        float foamA = clamp(foam, 0.0, 1.0);
        vec3 foamCol = vec3(0.82, 0.88, 0.9) * uBodyLight * 0.7;
        vec3 fT, fI;
        #ifdef USE_FOG
          atmosFog(vWP, fT, fI);
        #else
          fT = vec3(1.0); fI = vec3(0.0);
        #endif
        vec3 seen = body * fT + fI;
        vec3 col = mix(seen, R, F);
        col = mix(col, foamCol * fT + fI * (1.0 - F), foamA * 0.8);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geo = new THREE.PlaneGeometry(80000, 80000, 1, 1); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.name = 'bayWater';
  mesh.layers.set(1);              // main camera only (not in the planar reflection)
  mesh.renderOrder = -5;
  return { mesh, mat, uniforms };
}
