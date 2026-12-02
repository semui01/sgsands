import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { App } from './app.js';
import { buildWorld } from './world.js';
import { sampleDirector, DURATION, FPS } from './director.js';
import { Overlay } from './overlay.js';
import { clamp, lerp } from './util.js';

const Q = new URLSearchParams(location.search);
const offline = Q.has('offline');
const $ = (id) => document.getElementById(id);
const canvas = $('c');

const VIEWS = [
  { name: 'Bay view', pos: [-150, 26, -830], look: [0, 112, -10], fov: 32, el: 6 },
  { name: 'Aerial', pos: [-640, 250, -700], look: [0, 120, 0], fov: 40, el: 6 },
  { name: 'SkyPark', pos: [-38, 203, -14.3], look: [-170, 203.8, -26], fov: 62, el: 4 },
  { name: 'Promenade', pos: [70, 6, -150], look: [0, 85, 0], fov: 58, el: 5 },
  { name: 'Helix', pos: [275, 9.5, -330], look: [360, 28, -175], fov: 58, el: -12 },
  { name: 'Gardens', pos: [470, 38, 70], look: [585, 34, 215], fov: 56, el: -12 },
];
const MOODS = [['Day', 45], ['Golden', 6], ['Sunset', -0.5], ['Blue hour', -6.5], ['Night', -16]];

function moodLabel(el) { return el > 20 ? 'Daylight' : el > 3 ? 'Golden hour' : el > -2 ? 'Sunset' : el > -9 ? 'Blue hour' : 'Night'; }

async function boot() {
  const quality = Q.get('q') || (offline ? 'video' : 'medium');
  let app;
  try {
    app = new App(canvas, { quality: quality === 'auto' ? 'medium' : quality, preserve: offline });
    const ex = app.renderer.extensions;
    if (!app.renderer.capabilities.isWebGL2 || !(ex.has('EXT_color_buffer_float') || ex.has('EXT_color_buffer_half_float'))) throw new Error('HDR render targets unavailable');
  } catch (e) {
    const m = $('lmsg'); if (m) m.textContent = 'This scene needs WebGL 2 with HDR render targets (' + e.message + ')'; document.querySelector('.ring')?.remove(); return;
  }
  app.offline = offline;
  app.envEps = offline ? 0.08 : 0.1;
  const overlay = new Overlay(); app.post.overlayTex = overlay.tex;
  const W0 = +(Q.get('w') || window.innerWidth), H0 = +(Q.get('h') || window.innerHeight);
  let scale = offline ? 1 : Math.min(window.devicePixelRatio || 1, 1.5) * (quality === 'low' ? 0.6 : 1);
  const setSize = (w, h) => { app.resize(Math.round(w), Math.round(h)); overlay.resize(Math.round(w), Math.round(h)); };
  setSize(W0 * scale, H0 * scale);
  const loaderMsg = $('lmsg');
  await new Promise(r => setTimeout(r, 30));
  buildWorld(app, (m) => { if (loaderMsg) loaderMsg.textContent = 'Building ' + m.split(' ')[0]; });
  app.setSunElevation(6, 0.5); app.atm.captureEnv(true);

  if (offline) {
    const apply = (t) => {
      const st = sampleDirector(t);
      app.setSunElevation(st.el);
      const near = (st.shot === 'pool' || st.shot === 'helix') ? 0.25 : 0.6;
      app.setCamera({ pos: [st.pos.x, st.pos.y, st.pos.z], look: [st.look.x, st.look.y, st.look.z], fov: st.fov, roll: st.roll, near, far: 40000 });
      app.post.settings.fade = st.fade;
      const on = overlay.draw(t); app.post.overlayTex = on ? overlay.tex : null;
    };
    window.MBS = {
      app, FPS, DURATION,
      setSize,
      renderFilm(frame) { const t = frame / FPS; apply(t); app.render(9 + t); },
      still(o) { app.atm.az = THREE.MathUtils.degToRad(o.az ?? -64); app.setSunElevation(o.el, o.clouds); app.setCamera({ pos: o.pos, look: o.look, fov: o.fov ?? 40, near: o.near ?? 0.6, far: 40000 }); app.post.settings.fade = 1; app.post.overlayTex = null; app.render(o.time ?? 9); },
      grab(type = 'image/jpeg', q = 0.96) { return canvas.toDataURL(type, q); },
    };
    window.__ready = true; return;
  }

  /* ---------------- interactive viewer ---------------- */
  const controls = new OrbitControls(app.camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.07; controls.maxPolarAngle = Math.PI * 0.497; controls.minDistance = 3; controls.maxDistance = 5000;
  controls.zoomSpeed = 0.9; controls.rotateSpeed = 0.55; controls.panSpeed = 0.8;
  let mode = 'orbit', filmT = 0, timeOffset = 0, anim = null;
  const setView = (i, instant = false) => {
    const v = VIEWS[i]; mode = 'orbit'; $('play').classList.remove('on'); $('play').innerHTML = '&#9654; Cinematic';
    const tp = new THREE.Vector3(...v.pos), tl = new THREE.Vector3(...v.look);
    if (instant) { app.camera.position.copy(tp); controls.target.copy(tl); app.camera.fov = v.fov; app.camera.updateProjectionMatrix(); }
    else anim = { t: 0, p0: app.camera.position.clone(), l0: controls.target.clone(), f0: app.camera.fov, p1: tp, l1: tl, f1: v.fov };
    setEl(v.el);
  };
  const setEl = (el) => { $('tod').value = el; app.setSunElevation(el); $('todl').textContent = moodLabel(el); };
  // UI
  VIEWS.forEach((v, i) => { const b = document.createElement('button'); b.textContent = (i + 1) + ' ' + v.name; b.onclick = () => setView(i); $('views').appendChild(b); });
  MOODS.forEach(([n, el]) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => setEl(el); $('moods').appendChild(b); });
  $('tod').oninput = (e) => setEl(+e.target.value);
  $('play').onclick = toggleFilm;
  $('hide').onclick = () => $('hud').classList.toggle('hidden');
  let wantShot = false; $('shot').onclick = () => { wantShot = true; };
  let qsel = quality === 'auto' || !Q.get('q') ? 'auto' : quality; $('qual').value = qsel;
  $('qual').onchange = (e) => { const v = e.target.value; scale = Math.min(window.devicePixelRatio || 1, 1.5) * (v === 'low' ? 0.6 : v === 'high' ? 1 : v === 'medium' ? 0.85 : scale); autoQ = v === 'auto'; resize(); };
  let autoQ = qsel === 'auto';
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key >= '1' && e.key <= '6') setView(+e.key - 1);
    else if (e.key === ' ') { e.preventDefault(); toggleFilm(); }
    else if (e.key === 'h' || e.key === 'H') $('hud').classList.toggle('hidden');
    else if (e.key === 'p' || e.key === 'P') wantShot = true;
    else if (e.key === 'f' || e.key === 'F') { Promise.resolve(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch(() => {}); }
    else if (e.key === '[') setEl(clamp(+$('tod').value - 1.5, -18, 60)); else if (e.key === ']') setEl(clamp(+$('tod').value + 1.5, -18, 60));
  });
  function toggleFilm() {
    if (mode === 'film') { mode = 'orbit'; app.post.overlayTex = null; app.post.settings.fade = 1; $('play').classList.remove('on'); $('play').innerHTML = '&#9654; Cinematic'; controls.target.copy(app.camera.position).addScaledVector(app.camera.getWorldDirection(new THREE.Vector3()), 120); return; }
    mode = 'film'; filmT = 0; $('play').classList.add('on'); $('play').innerHTML = '&#10074;&#10074; Stop film';
  }
  function resize() { const w = window.innerWidth, h = window.innerHeight; setSize(w * scale, h * scale); }
  addEventListener('resize', resize);
  setView(0, true); setEl(6);
  // adaptive quality
  let acc = 0, nF = 0, last = performance.now(), t0 = last;
  const fpsEl = $('fps');
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (anim) { anim.t = Math.min(1, anim.t + dt / 2.2); const k = anim.t * anim.t * (3 - 2 * anim.t); app.camera.position.lerpVectors(anim.p0, anim.p1, k); controls.target.lerpVectors(anim.l0, anim.l1, k); app.camera.fov = lerp(anim.f0, anim.f1, k); app.camera.updateProjectionMatrix(); if (anim.t >= 1) anim = null; }
    const time = (now - t0) / 1000 + 9;
    if (mode === 'film') {
      filmT += dt; if (filmT >= DURATION) { toggleFilm(); }
      else {
        const st = sampleDirector(filmT); app.setSunElevation(st.el); $('tod').value = st.el; $('todl').textContent = moodLabel(st.el);
        app.setCamera({ pos: [st.pos.x, st.pos.y, st.pos.z], look: [st.look.x, st.look.y, st.look.z], fov: st.fov, roll: st.roll, near: 0.5, far: 40000 });
        app.post.settings.fade = st.fade; const on = overlay.draw(filmT); app.post.overlayTex = on ? overlay.tex : null;
      }
    } else { controls.update(); app.post.settings.fade = 1; }
    app.render(time);
    if (wantShot) { wantShot = false; canvas.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'marina-bay-sands.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); }
    acc += dt; nF++;
    if (acc > 1.2) {
      const fps = nF / acc; fpsEl.textContent = Math.round(fps) + ' fps · ' + app.width + '×' + app.height;
      if (autoQ) { if (fps < 22 && scale > 0.45) { scale *= 0.86; resize(); } else if (fps > 52 && scale < Math.min(window.devicePixelRatio || 1, 1.5)) { scale = Math.min(scale * 1.08, Math.min(window.devicePixelRatio || 1, 1.5)); resize(); } }
      acc = 0; nF = 0;
    }
  }
  requestAnimationFrame(loop);
  $('loader').classList.add('done');
  window.MBS = { app, setView, setEl };
}
boot();
