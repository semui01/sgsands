import * as THREE from 'three';
const Q = new URLSearchParams(location.search);
const W = +(Q.get('w')||1280), H = +(Q.get('h')||720);
const renderer = new THREE.WebGLRenderer({antialias:false, preserveDrawingBuffer:true});
renderer.setSize(W,H); renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext();
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x335577);
const cam = new THREE.PerspectiveCamera(40, W/H, 1, 5000); cam.position.set(120,60,160); cam.lookAt(0,40,0);
const sun = new THREE.DirectionalLight(0xffe0b0, 3); sun.position.set(200,300,100);
scene.add(sun); scene.add(new THREE.HemisphereLight(0x88aaff, 0x443322, 0.6));
const mat = new THREE.MeshStandardMaterial({color:0x99aabb, roughness:0.3, metalness:0.6});
const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), mat, 4000);
const m = new THREE.Matrix4();
for (let i=0;i<4000;i++){ const x=(Math.random()-.5)*500, z=(Math.random()-.5)*500, h=10+Math.random()*80; m.compose(new THREE.Vector3(x,h/2,z), new THREE.Quaternion(), new THREE.Vector3(8+Math.random()*10,h,8+Math.random()*10)); inst.setMatrixAt(i,m);} 
scene.add(inst);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000,2000), new THREE.MeshStandardMaterial({color:0x556655, roughness:.9})); ground.rotation.x=-Math.PI/2; scene.add(ground);
// full-screen heavy shader quad
const fsMat = new THREE.ShaderMaterial({ uniforms:{n:{value:1}}, vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:'uniform float n; void main(){ vec2 p=gl_FragCoord.xy*0.01; float a=0.; for(int i=0;i<64;i++){ a+=sin(p.x*float(i)+a)*cos(p.y+a*1.3);} gl_FragColor=vec4(vec3(a*0.01),1.);}', depthTest:false, depthWrite:false });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), fsMat); quad.frustumCulled=false;
const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
function mk(samples){ return new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType, samples}); }
function sync(rt){ const b=new Uint16Array(4); renderer.readRenderTargetPixels(rt,0,0,1,1,b); }
function bench(fn, rt, n=3){ fn(); sync(rt); const t0=performance.now(); for(let i=0;i<n;i++){ fn(); sync(rt);} return +((performance.now()-t0)/n).toFixed(0); }
window.__run = ()=>{
  const out = {};
  const rt0 = mk(0), rt4 = mk(4);
  renderer.shadowMap.enabled=false;
  out.sceneNoMSAA = bench(()=>{renderer.setRenderTarget(rt0); renderer.render(scene,cam);}, rt0);
  out.sceneMSAA4 = bench(()=>{renderer.setRenderTarget(rt4); renderer.render(scene,cam);}, rt4);
  out.fsQuad64 = bench(()=>{renderer.setRenderTarget(rt0); renderer.render(qs,qc);}, rt0);
  // shadow cost
  renderer.shadowMap.enabled=true; sun.castShadow=true; inst.castShadow=true; inst.receiveShadow=true; ground.receiveShadow=true;
  for (const sz of [1024,2048,4096]) { sun.shadow.mapSize.set(sz,sz); if(sun.shadow.map){sun.shadow.map.dispose(); sun.shadow.map=null;} const sc=sun.shadow.camera; sc.left=-300;sc.right=300;sc.top=300;sc.bottom=-300;sc.far=1000; sc.updateProjectionMatrix(); sun.shadow.needsUpdate=true;
    out['shadow'+sz+'_firstPlusMain'] = bench(()=>{sun.shadow.needsUpdate=true; renderer.setRenderTarget(rt0); renderer.render(scene,cam);}, rt0, 2);
    renderer.shadowMap.autoUpdate=false; out['mainWithShadowSampling'+sz] = bench(()=>{renderer.setRenderTarget(rt0); renderer.render(scene,cam);}, rt0, 2); renderer.shadowMap.autoUpdate=true; }
  return out;
};
window.__ready = true;
