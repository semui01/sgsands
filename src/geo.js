import * as THREE from 'three';
import { merge, clamp, lerp, V3 } from './util.js';

/** Batches geometries by material (+flags), merging into few meshes. */
export class Builder {
  constructor() { this.buckets = new Map(); }
  add(mat, geo, flags = {}) {
    const key = mat.uuid + '|' + (flags.cast === false ? 0 : 1) + (flags.receive === false ? 0 : 1) + (flags.layer || 0) + (flags.order || 0);
    let b = this.buckets.get(key);
    if (!b) { b = { mat, geos: [], flags }; this.buckets.set(key, b); }
    b.geos.push(geo);
    return this;
  }
  build(name = 'group') {
    const g = new THREE.Group(); g.name = name;
    for (const { mat, geos, flags } of this.buckets.values()) {
      const merged = geos.length === 1 ? geos[0] : merge(geos);
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = flags.cast !== false; m.receiveShadow = flags.receive !== false;
      if (flags.layer === 1) m.layers.set(1);
      if (flags.order) m.renderOrder = flags.order;
      m.matrixAutoUpdate = false; m.updateMatrix();
      g.add(m);
    }
    return g;
  }
}

/** Box with metric UVs (u,v in meters on each face). Origin at center; returns geometry. */
export function boxM(w, h, d, { x = 0, y = 0, z = 0, ry = 0, rz = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
  }
  if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}
/** Box sitting on y (base at y). */
export const boxB = (w, h, d, x, y, z, ry = 0) => boxM(w, h, d, { x, y: y + h / 2, z, ry });

/** One quad from 4 points (any winding); normal made to agree with `outward`. UVs given or metric from edge lengths. */
export function quadGeo(p0, p1, p2, p3, outward, uvs) {
  const pos = [...p0, ...p1, ...p2, ...p3];
  const a = V3(...p0), b = V3(...p1), c = V3(...p2);
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  const flip = outward && n.dot(V3(...outward)) < 0;
  const w = V3(...p1).distanceTo(V3(...p0)), h = V3(...p3).distanceTo(V3(...p0));
  const uv = uvs || [0, 0, w, 0, w, h, 0, h];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** Extrude a footprint polygon (array of [x,z], CCW seen from above) to a prism of given height from y0.
 *  Walls UV = (perimeter meters, height meters); roof UV = (x,z). Returns {walls, roof}. */
export function prism(poly, y0, h, { roof = true } = {}) {
  const n = poly.length, pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const base = pos.length / 3;
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y0 + h, b[1], a[0], y0 + h, a[1]);
    uv.push(acc, 0, acc + len, 0, acc + len, h, acc, h);
    // outward for CCW polygon viewed from above (x right, z down): outward normal = (dz, -dx)
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    acc += len;
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  walls.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  walls.setIndex(idx); walls.computeVertexNormals();
  // ensure outward: test first wall
  const nx = walls.attributes.normal;
  const a = poly[0], b = poly[1]; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  let cx = 0, cz = 0; for (const p of poly) { cx += p[0]; cz += p[1]; } cx /= n; cz /= n;
  const dot = nx.getX(0) * (mx - cx) + nx.getZ(0) * (mz - cz);
  if (dot < 0) { const ii = walls.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } walls.computeVertexNormals(); }
  let roofG = null;
  if (roof) {
    const shape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], -p[1])));
    roofG = new THREE.ShapeGeometry(shape); roofG.rotateX(-Math.PI / 2); roofG.translate(0, y0 + h, 0);
    // ShapeGeometry uv = shape coords (x, -z) -> fine for tiling
  }
  return { walls, roof: roofG };
}

/** Flat polygon (array [x,z]) at height y, normal up, UV = (x,z) meters. holes: array of polygons. */
export function flatPoly(poly, y = 0, holes = []) {
  const shape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], -p[1])));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], -p[1]))));
  const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  // fix uv: shape coords (x,-z) -> (x,z)
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
  return g;
}

/** Ribbon along a polyline of [x,z] points with constant width (or width fn), at y. UV = (along m, across m). */
export function ribbon(pts, width, y = 0, { uvAcrossScale = 1, closed = false } = {}) {
  const n = pts.length, pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz, nz = tx;
    const w = (typeof width === 'function' ? width(i / (n - 1), p) : width) / 2;
    if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const yy = Array.isArray(y) ? y[i] : (typeof y === 'function' ? y(p, i) : y);
    pos.push(p[0] - nx * w, yy, p[1] - nz * w, p[0] + nx * w, yy, p[1] + nz * w);
    uv.push(acc, 0, acc, w * 2 * uvAcrossScale);
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // make normals face up
  const ny = g.attributes.normal;
  if (ny.getY(0) < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}

/** Band between two edge functions along x (z = zA(x) .. zB(x)), UV = world meters (x,z). */
export function bandX(x0, x1, zA, zB, y, step = 2) {
  const pts = [];
  const n = Math.max(2, Math.ceil((x1 - x0) / step));
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n), a = zA(x), b = zB(x);
    const yy = typeof y === 'function' ? y(x) : y;
    pos.push(x, yy, a, x, yy, b); uv.push(x, a, x, b);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}

/** Vertical wall strip following a polyline from y0 to y1 (normals computed; flip = reverse facing). UV = (along m, height m). */
export function wallStrip(pts, y0, y1, { flip = false } = {}) {
  const pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const a = typeof y0 === 'function' ? y0(p, i) : y0, b = typeof y1 === 'function' ? y1(p, i) : y1;
    pos.push(p[0], a, p[1], p[0], b, p[1]); uv.push(acc, 0, acc, b - a);
    if (i < pts.length - 1) { const k = i * 2; if (flip) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); else idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Lathe/cone helpers with metric-ish UV. */
export function cyl(rTop, rBot, h, seg = 12, { x = 0, y = 0, z = 0, open = false } = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open); g.translate(x, y + h / 2, z); return g;
}

/** Random-ish helpers */
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Apply a Matrix4 to a geometry copy */
export function transformed(geo, m) { const g = geo.clone(); g.applyMatrix4(m); return g; }

/** Set a constant vertex attribute */
export function setConst(geo, name, vals) {
  const n = geo.attributes.position.count, k = vals.length, arr = new Float32Array(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) arr[i * k + j] = vals[j];
  geo.setAttribute(name, new THREE.BufferAttribute(arr, k));
  return geo;
}

/** Polygon offset helper for decal materials */
export function decal(mat, f = -2, u = -2) { mat.polygonOffset = true; mat.polygonOffsetFactor = f; mat.polygonOffsetUnits = u; return mat; }
