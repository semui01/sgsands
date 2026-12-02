import * as THREE from 'three';
import { makeTextures } from './textures.js';
import { Foliage } from './trees.js';
import { makeMBSMaterials, buildTowers, buildSkyPark, L } from './mbs.js';
import { buildLand, buildGroundDetail, BAY, QY, shoreZ } from './ground.js';
import { buildPodium } from './podium.js';
import { buildMuseum, buildHelix } from './landmarks.js';
import { buildSupertrees, buildDomes, GROVE } from './gardens.js';
import { buildCity, buildFlyer, buildEsplanade } from './city.js';
import { rng, lerp, TAU } from './util.js';
import { buildBoats, buildTraffic, buildFireworks, buildLasers, addPromenadePeople } from './life.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applySet as applySetLocal } from './textures.js';

export function buildWorld(app, log = () => {}) {
  const t0 = performance.now(); const lap = (n) => log(`${n} ${Math.round(performance.now() - t0)}ms`);
  const scene = app.scene;
  const T = makeTextures(); lap('textures');
  const M = makeMBSMaterials(T);
  const fol = new Foliage(T);
  scene.add(buildLand(T)); lap('land');
  const gd = buildGroundDetail(T, M, fol); scene.add(gd.root); lap('ground');
  scene.add(buildTowers(M)); lap('towers');
  const sp = buildSkyPark(M, fol, T); scene.add(sp); app.poolMats.push(sp.userData.poolMat); lap('skypark');
  scene.add(buildPodium(T, M)); lap('podium');
  scene.add(buildMuseum(T, app)); scene.add(buildHelix(T)); lap('landmarks');
  scene.add(buildSupertrees(T)); scene.add(buildDomes(T)); lap('gardens');
  scene.add(buildCity(T, app)); scene.add(buildFlyer(app)); scene.add(buildEsplanade(T)); lap('city');
  // park trees around gardens + along roads
  const r = rng(555);
  for (let i = 0; i < 260; i++) { const a = r() * TAU, d = 40 + r() * 190; fol.tree(r() < 0.6 ? 'rain' : 'palm', GROVE.x + Math.cos(a) * d * 1.5, QY, GROVE.z + Math.sin(a) * d, 7 + r() * 5, r() * TAU, 1.2); }
  for (let i = 0; i < 300; i++) { const x = lerp(-900, 1500, r()), z = lerp(130, 420, r()); fol.tree(r() < 0.5 ? 'rain' : 'shrub', x, QY, z, r() < 0.5 ? 6 + r() * 5 : 1.5 + r() * 1.5, r() * TAU, 1.3); }
  // dense forest masses (big instanced canopies) for gardens / park belts
  { let lobe = new THREE.IcosahedronGeometry(1, 3); lobe.deleteAttribute('normal'); lobe.deleteAttribute('uv'); lobe = mergeVertices(lobe, 1e-4); const pos = lobe.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const k = 1 + 0.16 * Math.sin(x * 4.1 + z * 3.3) * Math.cos(y * 3.7 + x * 2.1); pos.setXYZ(i, x * k, y * k * 0.55, z * k); } lobe.computeVertexNormals();
    const uv = new Float32Array(pos.count * 2); for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + 0.4 * pos.getZ(i)) * 18 + 3; uv[i * 2 + 1] = (pos.getZ(i) * 0.8 + pos.getY(i) * 1.2) * 18; } lobe.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const col = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const v = 0.45 + 0.7 * Math.max(0, y + 0.3); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v; } lobe.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); applySetLocal(lm, T.leaf, 1, 1); lm.color.set(0xffffff);
    const items = [];
    const spots = [];
    for (let i = 0; i < 70; i++) { const a = r() * TAU, d = 60 + r() * 380; spots.push([GROVE.x + Math.cos(a) * d * 1.7, GROVE.z + Math.sin(a) * d * 1.1, 10 + r() * 16]); }
    for (let i = 0; i < 90; i++) spots.push([lerp(-1000, 1700, r()), lerp(120, 520, r()), 7 + r() * 12]);
    for (let i = 0; i < 40; i++) spots.push([lerp(450, 1200, r()), lerp(-60, 40, r()) , 8 + r() * 8]);
    const im = new THREE.InstancedMesh(lobe, lm, spots.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    spots.forEach((sp, i) => { const rr = sp[2]; p.set(sp[0], QY + rr * 0.35, sp[1]); sc.set(rr * (1.1 + r() * 0.6), rr * (0.7 + r() * 0.5), rr * (1.1 + r() * 0.6)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * TAU); m4.compose(p, q, sc); im.setMatrixAt(i, m4); c.setRGB(0.7 + 0.5 * r(), 0.85 + 0.3 * r(), 0.6 + 0.3 * r()); im.setColorAt(i, c); });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'forestMass'; scene.add(im); }
  addPromenadePeople(fol, 190);
  scene.add(fol.build()); lap('foliage');
  scene.add(buildBoats(app)); scene.add(buildTraffic(app)); scene.add(buildFireworks(app, { count: app.offline ? 12 : 9, video: !!app.offline })); scene.add(buildLasers(app)); lap('life');
  app.sunTarget.set(0, 90, -10);
  return { T, M };
}
