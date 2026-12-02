import * as THREE from 'three';
import { TITLES } from './director.js';
import { clamp, smooth, lerp } from './util.js';

/** Draws film titles into a 2D canvas that the post composite blends on top (display space). */
export class Overlay {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.flipY = false; this.tex.colorSpace = THREE.NoColorSpace; this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
    this.font = '"Inter","Helvetica Neue","Segoe UI","Liberation Sans",Arial,sans-serif';
  }
  resize(w, h) { this.canvas.width = w; this.canvas.height = h; this.W = w; this.H = h; }
  /** returns true if anything is drawn */
  draw(t) {
    const { ctx, W, H } = this; ctx.clearRect(0, 0, W, H);
    let any = false;
    const s = H / 1080;
    for (const T of TITLES) {
      if (t < T.t0 || t > T.t1) continue;
      const a = smooth(0, 0.9, t - T.t0) * smooth(0, 0.8, T.t1 - t);
      if (a <= 0.001) continue;
      any = true;
      ctx.save(); ctx.textBaseline = 'alphabetic';
      { const gcy = T.kind === 'line' ? H * 0.855 : H * 0.5, g = ctx.createRadialGradient(W / 2, gcy, 0, W / 2, gcy, W * 0.45); g.addColorStop(0, `rgba(4,8,16,${0.38 * a})`); g.addColorStop(1, 'rgba(4,8,16,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
      ctx.globalAlpha = a;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18 * s;
      const rise = (1 - smooth(0, 1.4, t - T.t0)) * 14 * s;
      if (T.kind === 'kicker') {
        ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
        ctx.font = `300 ${Math.round(50 * s)}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(18 * s)}px`;
        ctx.fillText(T.text, W / 2, H * 0.465 + rise);
        ctx.font = `300 ${Math.round(20 * s)}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(8 * s)}px`; ctx.fillStyle = 'rgba(255,236,210,0.9)';
        ctx.fillText(T.sub, W / 2, H * 0.465 + 54 * s + rise);
        ctx.fillStyle = 'rgba(255,255,255,0.65)'; const lw = 160 * s * smooth(0, 1.6, t - T.t0); ctx.fillRect(W / 2 - lw / 2, H * 0.465 + 82 * s + rise, lw, Math.max(1, 1.5 * s));
      } else if (T.kind === 'line') {
        ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
        ctx.font = `300 ${Math.round(40 * s)}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(3 * s)}px`;
        ctx.fillText(T.text, W * 0.075, H * 0.855 + rise);
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(W * 0.075, H * 0.855 - 56 * s + rise, 64 * s * smooth(0, 1.2, t - T.t0), Math.max(1, 2 * s));
      } else if (T.kind === 'end') {
        ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
        ctx.font = `200 ${Math.round(74 * s)}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(22 * s)}px`;
        ctx.shadowBlur = 30 * s;
        ctx.fillText(T.text, W / 2, H * 0.50 + rise);
        ctx.font = `300 ${Math.round(26 * s)}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(9 * s)}px`; ctx.fillStyle = 'rgba(255,232,200,0.95)'; ctx.shadowBlur = 14 * s;
        const sa = smooth(0.8, 1.8, t - T.t0); ctx.globalAlpha = a * sa;
        ctx.fillText(T.sub, W / 2, H * 0.50 + 62 * s + rise);
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; const lw = 340 * s * smooth(0.2, 2.0, t - T.t0); ctx.fillRect(W / 2 - lw / 2, H * 0.50 + 96 * s + rise, lw, Math.max(1, 1.5 * s));
      }
      ctx.restore();
    }
    this.tex.needsUpdate = true;
    return any;
  }
}
