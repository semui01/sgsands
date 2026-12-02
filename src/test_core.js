import * as THREE from 'three';
import { App } from './app.js';
const canvas = document.createElement('canvas'); document.body.appendChild(canvas);
const Q = new URLSearchParams(location.search);
const app = new App(canvas, { quality: Q.get('q') || 'medium', preserve: true });
const W = +(Q.get('w') || 960), H = +(Q.get('h') || 540);
app.resize(W, H);
// --- test world
const mat = new THREE.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.25, metalness: 0.8 });
const land = new THREE.Mesh(new THREE.BoxGeometry(1600, 4, 700), new THREE.MeshStandardMaterial({ color: 0x777770, roughness: 0.9 }));
land.position.set(0, -2 + 3, 350); land.castShadow = land.receiveShadow = true; app.scene.add(land);
for (const x of [-120, 0, 120]) for (const s of [-1, 1]) {
  const g = new THREE.BoxGeometry(21, 194, 36); g.translate(0, 97, 0);
  const m = new THREE.Mesh(g, mat); m.position.set(x + s * 24, 3, 40); m.rotation.z = -s * 0.15; m.castShadow = m.receiveShadow = true; app.scene.add(m);
}
const sp = new THREE.Mesh(new THREE.SphereGeometry(8, 48, 24), new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xff2010, emissiveIntensity: 0 }));
sp.position.set(-60, 12, -60); app.scene.add(sp);
const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(60, 40, 20) }));
lamp.position.set(30, 8, -40); app.scene.add(lamp);
app.sunTarget.set(0, 60, 40);
window.renderShot = (o) => {
  app.atm.az = THREE.MathUtils.degToRad(o.az ?? -64);
  app.setSunElevation(o.el, o.clouds ?? 0.5);
  app.setCamera({ pos: o.pos, look: o.look, fov: o.fov ?? 40, near: o.near ?? 1 });
  const ps = app.post.settings; ps.bloom = o.bloom ?? 0.06; ps.streak = o.streak ?? 0;
  app.render(o.time ?? 0);
  return renderer_dataurl();
};
function renderer_dataurl() { return canvas.toDataURL('image/png'); }
window.__ready = true;
