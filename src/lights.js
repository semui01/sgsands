import * as THREE from 'three';
import { U } from './atmos.js';

/** Registry of materials whose emission follows the time of day. */
const REG = [];
/** ramp: 'win' (windows/interiors, turn on early), 'lamp' (street lamps), 'show' (late night only), 'always' */
export function nightMat(mat, color, intensity, ramp = 'lamp', { basic = true } = {}) {
  const c = Array.isArray(color) ? new THREE.Color(color[0], color[1], color[2]) : new THREE.Color(color);
  REG.push({ mat, c, intensity, ramp, basic });
  return mat;
}
export function lightBasic(color, intensity, ramp = 'lamp', opts = {}) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, ...opts });
  return nightMat(m, color, intensity, ramp);
}
export function updateNightLights(atm) {
  const win = U.uWin.value, lamp = U.uLamp.value;
  const show = Math.max(0, (win - 0.6) / 0.4);
  for (const r of REG) {
    const k = r.ramp === 'win' ? win : r.ramp === 'lamp' ? lamp : r.ramp === 'show' ? show : 1;
    const v = r.intensity * k * U.uExpInv.value;
    if (r.basic) r.mat.color.copy(r.c).multiplyScalar(v);
    else { r.mat.emissive.copy(r.c); r.mat.emissiveIntensity = v; }
  }
}
