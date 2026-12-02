import * as THREE from 'three';
import { App } from './app.js';
import { buildWorld } from './world.js';
import { U } from './atmos.js';
const canvas = document.createElement('canvas'); document.body.appendChild(canvas);
const Q = new URLSearchParams(location.search);
const app = new App(canvas, { quality: Q.get('q') || 'medium', preserve: true });
const W = +(Q.get('w') || 960), H = +(Q.get('h') || 540);
app.resize(W, H);
buildWorld(app, (m) => console.log('build:', m));
window.renderShot = (o) => {
  app.atm.az = THREE.MathUtils.degToRad(o.az ?? -64);
  app.setSunElevation(o.el, o.clouds ?? 0.5);
  if (o.moon === 0) U.uMoonI.value = 0;
  app.setCamera({ pos: o.pos, look: o.look, fov: o.fov ?? 40, near: o.near ?? 1, far: 40000 });
  const ps = app.post.settings; ps.bloom = o.bloom ?? 0.06; ps.streak = o.streak ?? 0; if (o.exp) ps.exposure *= o.exp;
  for (const n of (o.hide || [])) { const ob = app.scene.getObjectByName(n); if (ob) ob.visible = false; }
  app.render(o.time ?? 0);
  for (const n of (o.hide || [])) { const ob = app.scene.getObjectByName(n); if (ob) ob.visible = true; }
  return canvas.toDataURL('image/png');
};
window.__ready = true;
