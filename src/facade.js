import * as THREE from 'three';
import { U, patchMaterial } from './atmos.js';

/**
 * Procedural curtain-wall facade (glass / spandrel / mullions / interior lights) injected into a MeshStandardMaterial.
 * UV is in METERS: u along the face, v up the face.
 *  mode 0: glazed curtain wall (hotel / office)      mode 1: metal panel cladding      mode 2: dark glass atrium wall
 *  When opts.attr is true the per-vertex attributes aBld (seed, floorH, bayW, glassFrac) and aTint (rgb) drive the pattern.
 */
export function makeFacade(opts = {}) {
  const o = Object.assign({
    mode: 0, bayW: 4.5, floorH: 3.53, glassFrac: 0.70, seed: 1,
    glass: [0.115, 0.17, 0.19], spandrel: [0.74, 0.76, 0.78], mullion: [0.10, 0.11, 0.12],
    rough: 0.055, litProb: 0.42, tintVar: 0.35, warp: 0.020, emit: 1.0, attr: false, mullionW: 0.045, envIntensity: 1.0,
    frameRim: 0.0, grime: 1.0, roughSpand: 0.42,
  }, opts);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.0, envMapIntensity: o.envIntensity });
  if (o.attr) mat.defines = { USE_BLD: '' };
  const key = `fac${o.mode}${o.attr ? 'a' : ''}`;
  const uni = {
    uFac: { value: new THREE.Vector4(o.seed, o.floorH, o.bayW, o.glassFrac) },
    uGlassC: { value: new THREE.Color(...o.glass) }, uSpandC: { value: new THREE.Color(...o.spandrel) }, uMullC: { value: new THREE.Color(...o.mullion) },
    uFP: { value: new THREE.Vector4(o.litProb, o.tintVar, o.warp, o.emit) },
    uFQ: { value: new THREE.Vector4(o.rough, o.mullionW, o.grime, o.roughSpand) },
  };
  patchMaterial(mat, key, (shader) => {
    Object.assign(shader.uniforms, uni);
    shader.uniforms.uWin = U.uWin; shader.uniforms.uNoise = U.uNoise; shader.uniforms.uExpInv = U.uExpInv;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec2 vFUv; varying vec4 vBld; varying vec3 vTint; uniform vec4 uFac;
        #ifdef USE_BLD
          attribute vec4 aBld; attribute vec3 aTint;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFUv = uv;
        #ifdef USE_BLD
          vBld = aBld; vTint = aTint;
        #else
          vBld = uFac; vTint = vec3(1.0);
        #endif`);
    const MODE = o.mode;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vFUv; varying vec4 vBld; varying vec3 vTint;
        uniform vec3 uGlassC, uSpandC, uMullC; uniform vec4 uFP, uFQ; uniform float uWin, uExpInv; uniform sampler2D uNoise;
        float fh12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float rectCov(vec2 f, vec2 lo, vec2 hi, vec2 w){
          vec2 a = smoothstep(lo - w, lo + w, f) * (1.0 - smoothstep(hi - w, hi + w, f));
          return a.x * a.y;
        }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float facCov = 0.0, facLod = 0.0, facR1 = 0.5, facR2 = 0.5;
        {
          float seed = vBld.x; vec2 cellSize = max(vec2(vBld.z, vBld.y), vec2(0.2));
          vec2 cell = vFUv / cellSize; vec2 id = floor(cell); vec2 f = fract(cell);
          vec2 fw = max(fwidth(cell), vec2(1e-4));
          float lod = smoothstep(0.28, 0.80, max(fw.x, fw.y));
          facLod = lod;
          float r1 = fh12(id + seed * 13.1), r2 = fh12(id * 1.37 + seed * 3.1 + 7.0), r3 = fh12(id * 2.11 + seed * 7.7 + 3.0);
          facR1 = r1; facR2 = r2;
          float grimeN = texture2D(uNoise, vFUv * vec2(0.013, 0.0021) + seed).b;
          float grimeF = (grimeN - 0.5) * uFQ.z;
          ${MODE === 0 ? `
          float mx = uFQ.y / max(vBld.z, 0.2);   // mullion half width as fraction of the bay
          float lo = 1.0 - vBld.w;                  // glass starts above the slab edge
          float cov = rectCov(f, vec2(mx, lo), vec2(1.0 - mx, 0.965), fw);
          float avgCov = (1.0 - 2.0 * mx) * (0.965 - lo);
          cov = mix(cov, avgCov, lod);
          facCov = cov;
          vec3 g = uGlassC * vTint * (1.0 + (r2 - 0.5) * uFP.y);
          vec3 sp = uSpandC * (1.0 + 0.05 * (r1 - 0.5)) * (1.0 - 0.18 * max(grimeF, 0.0) * 2.0);
          // thin dark mullion rim inside glass edges
          float rim = rectCov(f, vec2(mx + 0.012, lo + 0.012), vec2(1.0 - mx - 0.012, 0.953), fw);
          rim = mix(rim, avgCov * 0.96, lod);
          vec3 glassCol = mix(uMullC, g, clamp(rim / max(cov, 1e-3), 0.0, 1.0));
          diffuseColor.rgb = mix(sp, glassCol, cov);
          metalnessFactor = mix(0.0, mix(0.35, 1.0, rim), cov);
          roughnessFactor = mix(uFQ.w + grimeF * 0.15, uFQ.x * (0.7 + 0.9 * r3) + 0.03 * max(grimeF, 0.0), cov);
          // interior light
          float on = smoothstep(r1 * 0.92, r1 * 0.92 + 0.07, uWin) * step(r3, uFP.x);
          vec3 lc = mix(vec3(1.0, 0.72, 0.44), vec3(0.80, 0.90, 1.0), smoothstep(0.72, 1.0, r2));
          float tv = step(0.965, fh12(id + 91.7)); lc = mix(lc, vec3(0.45, 0.65, 1.0), tv);
          float grad = mix(0.35, 1.0, smoothstep(0.35, 0.98, f.y)) * (0.55 + 0.9 * fh12(id + 5.5));
          float curtain = mix(1.0, 0.55, step(0.8, fh12(id + 17.0)) * smoothstep(0.1, 0.9, f.x));
          vec3 em = lc * on * grad * curtain * uFP.w * cov;
          float coarse = fh12(floor(cell * vec2(0.34, 0.22)) + seed * 3.3); float rowv = fh12(vec2(id.y, seed)); vec3 avgEm = vec3(1.0, 0.76, 0.5) * (uFP.x * 0.62 * uWin) * uFP.w * avgCov * mix(0.30, 1.55, coarse) * mix(0.6, 1.3, rowv);
          totalEmissiveRadiance += mix(em, avgEm, lod) * uExpInv;
          ` : MODE === 1 ? `
          // metal panel cladding: panel joints + floor reveal lines
          vec2 pj = abs(f - 0.5);
          float jx = 1.0 - smoothstep(0.0, fw.x * 1.2 + 0.012, 0.5 - pj.x);
          float jy = 1.0 - smoothstep(0.0, fw.y * 1.2 + 0.010, 0.5 - pj.y);
          float joint = clamp(jx + jy, 0.0, 1.0) * (1.0 - lod);
          vec3 base = uSpandC * vTint * (1.0 + 0.06 * (r1 - 0.5)) * (1.0 - 0.22 * max(grimeF, 0.0) * 2.0);
          diffuseColor.rgb = mix(base, uMullC, joint * 0.55);
          metalnessFactor = 0.55; roughnessFactor = uFQ.w + 0.12 * (r2 - 0.5) + grimeF * 0.2;
          facCov = 0.0;
          ` : `
          // dark atrium glass wall: tall mullions + floor lines
          float mx = uFQ.y / vBld.z;
          float vm = rectCov(f, vec2(mx, 0.03), vec2(1.0 - mx, 0.97), fw);
          vm = mix(vm, (1.0 - 2.0 * mx) * 0.94, lod);
          facCov = vm;
          diffuseColor.rgb = mix(uMullC, uGlassC * vTint * (1.0 + (r2 - 0.5) * uFP.y), vm);
          metalnessFactor = mix(0.3, 1.0, vm); roughnessFactor = mix(0.4, uFQ.x * (0.8 + 0.8 * r3), vm);
          float on = smoothstep(r1 * 0.92, r1 * 0.92 + 0.07, uWin) * step(r3, uFP.x);
          vec3 lc = mix(vec3(1.0, 0.70, 0.40), vec3(0.85, 0.92, 1.0), smoothstep(0.6, 1.0, r2));
          float grad = mix(0.3, 1.0, smoothstep(0.2, 1.0, f.y));
          totalEmissiveRadiance += mix(lc * on * grad * uFP.w * vm, vec3(1.0, 0.75, 0.48) * uFP.x * 0.6 * uWin * uFP.w * vm, lod) * uExpInv;
          `}
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + vec3(facR1 - 0.5, facR2 - 0.5, 0.0) * uFP.z * (1.0 - facLod) * facCov);`);
  });
  mat.userData.uniforms = uni;
  return mat;
}
