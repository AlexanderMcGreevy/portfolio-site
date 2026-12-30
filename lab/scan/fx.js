// Scan FX: one scanned person, many looks.
// URL: ?fx=<look>&w=&h=&angle=<deg>&t=<sec>&cut=<m>&live&orbit&models=<dir>
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const Q = new URLSearchParams(location.search);
const FX = Q.get('fx') || 'stone-carrara';
const W = +Q.get('w') || 1200, H = +Q.get('h') || 1500;
const CUT = +(Q.get('cut') ?? 1.30);
const MODELS = Q.get('models') || document.documentElement.dataset.models || '../web/';
const U = W / 1200; // overlay scale
const msg = document.getElementById('msg');

// ---------- renderer / output canvas ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.debug.checkShaderErrors = false; // reading each shader's log makes the browser finish them one at a time
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Everything is composited onto this 2D canvas (WebGL frame + overlays); it is what is shown and saved.
const out = document.createElement('canvas');
out.width = W; out.height = H;
document.body.appendChild(out);
const o2d = out.getContext('2d');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 50);
const pivot = new THREE.Group(); // turntable rotation lives here
scene.add(pivot);

// ---------- shared GLSL ----------
const NOISE = /* glsl */`
float h3(vec3 p){p=fract(p*0.3183099+.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;

// ---------- helpers ----------
function canvasTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function bgGradient(inner, outer, cx = 0.5, cy = 0.42, extra) {
  const c = document.createElement('canvas'); c.width = 600; c.height = 750;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(c.width * cx, c.height * cy, 20, c.width * cx, c.height * cy, c.height * 0.78);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
  if (extra) extra(g, c.width, c.height);
  return canvasTex(c);
}
function frame(y0, y1, margin = 1.12, fov = 30, lift = 0.06) {
  if (Q.has('frame')) [y0, y1, margin] = Q.get('frame').split(',').map(Number); // ?frame=y0,y1,margin overrides a look's framing
  camera.fov = fov; camera.updateProjectionMatrix();
  const half = (y1 - y0) / 2 * margin;
  const d = half / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const ty = (y0 + y1) / 2;
  camera.position.set(0, ty + lift, d);
  camera.lookAt(0, ty, 0);
}
// project a point in pivot (model) space to output pixels
function toScreen(x, y, z) {
  const v = new THREE.Vector3(x, y, z).applyMatrix4(pivot.matrixWorld).project(camera);
  return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
}
let rs = 12345; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;

// Bust clipping: keep y > CUT, and slope the shoulders off so the arms go.
const SHOULDER = { a: 1.25, xr: 0.13, xl: -0.13 };
const clipBase = [
  new THREE.Plane(new THREE.Vector3(0, 1, 0), -CUT),
  new THREE.Plane(new THREE.Vector3(-SHOULDER.a, 1, 0), SHOULDER.a * SHOULDER.xr - CUT),
  new THREE.Plane(new THREE.Vector3(SHOULDER.a, 1, 0), -SHOULDER.a * SHOULDER.xl - CUT),
];
clipBase.forEach(p => { const l = p.normal.length(); p.normal.divideScalar(l); p.constant /= l; });
const clip = clipBase.map(p => p.clone());
function syncClip() { pivot.updateMatrixWorld(true); clip.forEach((p, i) => p.copy(clipBase[i]).applyMatrix4(pivot.matrixWorld)); }

// Stone/metal: physical material with object-space procedural colour; back faces shade as flat cut caps.
function stoneMat({ glsl, rough = 0.4, coat = 0.0, metal = 0, clipped = true, scale = 1, map = null, detail = 0.0, cap = 0.7 }) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.3,
    side: THREE.DoubleSide, clippingPlanes: clipped ? clip : null,
  });
  m.onBeforeCompile = sh => {
    sh.uniforms.uScale = { value: scale };
    sh.uniforms.uSh = { value: new THREE.Vector3(SHOULDER.a, SHOULDER.xr, SHOULDER.xl) };
    sh.uniforms.uPhoto = { value: map }; sh.uniforms.uDetail = { value: map ? detail : 0.0 }; sh.uniforms.uCap = { value: cap };
    if (map) sh.defines = { ...(sh.defines || {}), HAS_PUV: '' };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vO;\nvarying vec3 vCapN;\nuniform vec3 uSh;\nvarying vec2 vPUv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vO = position;
        #ifdef HAS_PUV
        vPUv = uv;
        #endif
        vec3 cn = vec3(0.,-1.,0.);
        if(position.x>uSh.y) cn = normalize(vec3(uSh.x,-1.,0.));
        else if(position.x<uSh.z) cn = normalize(vec3(-uSh.x,-1.,0.));
        vCapN = normalize(normalMatrix*cn);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vO; varying vec3 vCapN; uniform float uScale; float gRough;
        varying vec2 vPUv; uniform sampler2D uPhoto; uniform float uDetail; uniform float uCap;
        ${NOISE}
        ${glsl}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gRough = roughness; diffuseColor.rgb = stone(vO*uScale, gRough);
        if(uDetail>0.0 && gl_FrontFacing){
          // borrow the photo's baked shading (eyes, brows, folds) as carved-in darkening
          vec3 t = texture2D(uPhoto, vPUv).rgb; float l = dot(t, vec3(0.3,0.59,0.11));
          vec3 tb = texture2D(uPhoto, vPUv, 3.0).rgb; float lb = dot(tb, vec3(0.3,0.59,0.11));
          float hp = clamp((l - lb)*3.2 + 0.5, 0.0, 1.0);
          float lo = smoothstep(0.05, 0.5, lb);
          diffuseColor.rgb *= mix(1.0, (0.45 + 1.1*hp) * mix(0.82, 1.0, lo), uDetail);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(!gl_FrontFacing){ normal = normalize(vCapN); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if(!gl_FrontFacing){
          reflectedLight.directDiffuse = diffuseColor.rgb*uCap; reflectedLight.indirectDiffuse = vec3(0.);
          reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular = vec3(0.);
          #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect = vec3(0.); clearcoatSpecularIndirect = vec3(0.);
          #endif
        }`);
  };
  return m;
}

const STONES = {
  carrara: { rough: 0.32, coat: 0.5, bg: ['#3d3832', '#0e0c0a'], exp: 0.8, plaque: 'engraved', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){
      float n = fbm(p*3.0);
      float v = abs(sin((p.x*1.3+p.y*2.1+p.z*0.7)*9.0 + n*9.0));
      float fine = abs(sin((p.x*-0.8+p.y*1.4+p.z*1.9)*23.0 + fbm(p*7.0)*7.0));
      float vein = pow(1.0-v, 10.0)*0.75 + pow(1.0-fine, 22.0)*0.35;
      vec3 base = mix(vec3(0.93,0.92,0.89), vec3(0.97,0.96,0.94), fbm(p*11.0));
      return mix(base, vec3(0.42,0.43,0.45), clamp(vein,0.,1.));
    }` },
  nero: { rough: 0.22, coat: 0.9, bg: ['#2a2420', '#060504'], exp: 1.1, env: 0.55, rim: 3.0, plaque: 'brass', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){
      float n = fbm(p*2.6);
      float v = abs(sin((p.x*1.6-p.y*1.1+p.z*0.9)*7.0 + n*11.0));
      float fine = abs(sin((p.x*0.4+p.y*1.7-p.z*1.3)*19.0 + fbm(p*6.0)*8.0));
      float gold = pow(1.0-v, 14.0);
      float white = pow(1.0-fine, 26.0)*0.45;
      vec3 base = mix(vec3(0.018,0.017,0.02), vec3(0.05,0.045,0.05), fbm(p*9.0));
      vec3 c = mix(base, vec3(0.75,0.74,0.72), white);
      c = mix(c, vec3(0.85,0.62,0.28), clamp(gold*1.1,0.,1.));
      r = mix(0.22, 0.12, gold);
      return c;
    }` },
  granite: { rough: 0.78, bg: ['#c9d1c8', '#6f7a72'], exp: 0.95, plaque: 'engraved', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){
      // Presidential Range rock: grey speckle, mica glints, lichen.
      float g = vnoise(p*620.0), g2 = vnoise(p*380.0+7.0);
      vec3 c = vec3(0.47,0.46,0.44);
      c = mix(c, vec3(0.16,0.16,0.17), smoothstep(0.66,0.8,g)*0.85);
      c = mix(c, vec3(0.80,0.78,0.74), smoothstep(0.70,0.82,g2));
      c *= 0.85 + 0.3*fbm(p*6.0);
      float band = fbm(vec3(p.x*2.0, p.y*14.0, p.z*2.0));
      c *= 0.9 + 0.15*band;
      float lich = smoothstep(0.58,0.66,fbm(p*9.0+3.1)) * smoothstep(0.2,0.6,fbm(p*30.0));
      c = mix(c, vec3(0.58,0.62,0.38), lich*0.8);
      float lich2 = smoothstep(0.64,0.7,fbm(p*12.0+9.7));
      c = mix(c, vec3(0.80,0.55,0.20), lich2*0.6);
      r = 0.8 - 0.3*smoothstep(0.8,0.9,g2);
      return c;
    }` },
  sandstone: { rough: 0.9, detail: 0.5, bg: ['#efe2c9', '#a98e6a'], exp: 0.95, plaque: 'engraved', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){
      float warp = fbm(p*2.0)*0.06;
      float y = p.y + warp + p.x*0.04;
      float b = fbm(vec3(p.x*1.5, y*40.0, p.z*1.5));
      vec3 c1 = vec3(0.78,0.58,0.40), c2 = vec3(0.62,0.40,0.26), c3 = vec3(0.86,0.72,0.55);
      vec3 c = mix(c1, c2, smoothstep(0.25,0.75, sin(y*38.0+b*5.0)*0.5+0.5));
      c = mix(c, c3, smoothstep(0.6,0.8,b));
      c *= 0.88 + 0.2*vnoise(p*400.0);
      return c;
    }` },
  plaster: { rough: 0.95, bg: ['#575a5e', '#141516'], exp: 0.85, plaque: 'engraved', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){ return vec3(0.9,0.89,0.86)*(0.97+0.05*vnoise(p*300.0)); }` },
  gold: { rough: 0.25, metal: 1, coat: 0.4, detail: 0.6, bg: ['#3a1f1a', '#080404'], exp: 1.0, env: 1.1, rim: 2.2, plinth: 'onyx', plaque: 'brass', glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){
      float n = fbm(p*24.0);
      r = 0.2 + 0.14*n;
      return vec3(1.0,0.77,0.34)*(0.9+0.12*n);
    }` },
  onyx: { rough: 0.15, coat: 1.0, glsl: /* glsl */`
    vec3 stone(vec3 p, inout float r){ return vec3(0.02,0.02,0.022)*(0.8+0.4*fbm(p*5.0)); }` },
};

function plaqueTex(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  if (kind === 'brass') {
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#e9c46a'); gr.addColorStop(0.5, '#b8873a'); gr.addColorStop(1, '#8a6228');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#5b3d14'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112);
    g.fillStyle = '#3b260c';
  } else { g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 512, 128); g.fillStyle = 'rgba(40,36,32,0.75)'; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 46px Georgia, "Times New Roman", serif'; g.fillText('A · McGREEVY', 256, 56);
  g.font = 'italic 24px Georgia, serif'; g.fillText('MMXXVI', 256, 98);
  return canvasTex(c);
}
function plinth(mat, plaque) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.34), mat); top.position.y = CUT - 0.0225 + 0.004;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.012, 0.30), mat); lip.position.y = CUT - 0.051;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.13, 64), mat); neck.position.y = CUT - 0.057 - 0.065;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.07, 0.26), mat); base.position.y = CUT - 0.187 - 0.035;
  [top, lip, neck, base].forEach(m => { m.castShadow = m.receiveShadow = true; g.add(m); });
  if (plaque) {
    const brass = plaque === 'brass';
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), brass
      ? new THREE.MeshStandardMaterial({ map: plaqueTex('brass'), metalness: 0.85, roughness: 0.35 })
      : new THREE.MeshStandardMaterial({ map: plaqueTex('engraved'), transparent: true, roughness: 0.9 }));
    p.position.set(0, base.position.y, 0.1301); g.add(p);
  }
  return g;
}

// ---------- loading ----------
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = url => new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej));
function bakedGeo(root) {
  // quantized glTF: bake node transform and convert attributes to plain floats
  let mesh; root.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  root.updateMatrixWorld(true);
  const src = mesh.geometry, geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = src.attributes[name]; if (!a) continue;
    const f = new Float32Array(a.count * a.itemSize);
    const get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = get[k].call(a, i);
    geo.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  geo.setIndex(src.index ? Array.from(src.index.array) : null);
  geo.applyMatrix4(mesh.matrixWorld);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return { geo, map: mesh.material.map };
}
function imagePixels(map, w = 1024) {
  const img = map.image, c = document.createElement('canvas');
  c.width = w; c.height = Math.round(w * img.height / img.width);
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  return (u, v) => { // glTF uv: (0,0) top-left
    const x = Math.min(c.width - 1, Math.max(0, Math.floor(u * c.width)));
    const y = Math.min(c.height - 1, Math.max(0, Math.floor(v * c.height)));
    const k = (y * c.width + x) * 4; return [d[k] / 255, d[k + 1] / 255, d[k + 2] / 255];
  };
}
// area-weighted random surface samples with uv
function sampleSurface(geo, n) {
  const P = geo.attributes.position.array, UV = geo.attributes.uv.array, I = geo.index.array;
  const nt = I.length / 3, cum = new Float32Array(nt);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let tot = 0;
  for (let t = 0; t < nt; t++) {
    a.fromArray(P, I[t * 3] * 3); b.fromArray(P, I[t * 3 + 1] * 3); c.fromArray(P, I[t * 3 + 2] * 3);
    tot += b.sub(a).cross(c.sub(a)).length() / 2; cum[t] = tot;
  }
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nor = new Float32Array(n * 3);
  const N = geo.attributes.normal.array;
  for (let i = 0; i < n; i++) {
    const r = rnd() * tot; let lo = 0, hi = nt - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    const i0 = I[lo * 3], i1 = I[lo * 3 + 1], i2 = I[lo * 3 + 2];
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = P[i0 * 3 + k] * w + P[i1 * 3 + k] * u + P[i2 * 3 + k] * v;
      nor[i * 3 + k] = N[i0 * 3 + k] * w + N[i1 * 3 + k] * u + N[i2 * 3 + k] * v;
    }
    for (let k = 0; k < 2; k++) uv[i * 2 + k] = UV[i0 * 2 + k] * w + UV[i1 * 2 + k] * u + UV[i2 * 2 + k] * v;
  }
  return { pos, uv, nor, n };
}

// ---------- full-screen pass helpers ----------
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function fsPass(frag, uniforms) {
  const mat = new THREE.ShaderMaterial({
    uniforms, fragmentShader: frag,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  });
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  return { scene: s, mat };
}
function rt(depth = false) {
  const t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
  if (depth) t.depthTexture = new THREE.DepthTexture(W, H);
  return t;
}
function bloomComposer(strength = 0.7, radius = 0.5, threshold = 0.6) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }));
  composer.setPixelRatio(1); composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), strength, radius, threshold));
  composer.addPass(new OutputPass());
  return composer;
}

// Lambert whose albedo is a mix of white (form) and photo luminance (features)
function toneMat(map, k) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uK = { value: k };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uK;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float pl = dot(diffuseColor.rgb, vec3(0.3,0.59,0.11));
        diffuseColor.rgb = mix(vec3(1.0), vec3(clamp(pl*1.8,0.,1.)), uK);`);
  };
  return m;
}
// Lambert that repaints the photo with a flat illustration palette (skin, hair, plaid shirt, tee, khakis)
function paletteMat(map) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;')
      .replace('#include <map_fragment>', `
        vec3 c = pow(max(texture2D(map, vMapUv, 1.5).rgb, 0.), vec3(1.0/2.2));
        float L = dot(c, vec3(0.3,0.59,0.11));
        float mx = max(c.r,max(c.g,c.b)), mn = min(c.r,min(c.g,c.b)); float sat = (mx-mn)/max(mx,1e-3);
        float warm = smoothstep(0.03,0.12,c.r-c.b);
        vec3 SKIN=vec3(0.93,0.70,0.58), HAIR=vec3(0.48,0.32,0.22), NAVY=vec3(0.18,0.29,0.45), PINE=vec3(0.24,0.44,0.38),
             TEE=vec3(0.50,0.49,0.47), KHAKI=vec3(0.80,0.66,0.44);
        vec3 shirt = mix(NAVY, PINE, 0.35*smoothstep(-0.05,0.08,c.g-c.b));
        shirt = mix(shirt*0.75, shirt*1.15, smoothstep(0.1,0.35,L));
        float head = smoothstep(1.50,1.54,vO.y);
        float hands = warm*smoothstep(0.3,0.45,L)*smoothstep(0.15,0.2,abs(vO.x))*(1.0-smoothstep(1.12,1.18,vO.y));
        float tee = (1.0-smoothstep(0.12,0.22,sat))*(1.0-smoothstep(0.09,0.13,abs(vO.x)))*(1.0-head);
        float pants = 1.0-smoothstep(0.94,0.99,vO.y);
        vec3 col = mix(shirt, TEE, tee);
        col = mix(col, SKIN, hands);
        col = mix(col, KHAKI, pants*(1.0-hands));
        vec3 headc = mix(HAIR, SKIN, smoothstep(0.26,0.4,L));
        col = mix(col, headc, head);
        diffuseColor.rgb *= pow(col, vec3(2.2));`);
  };
  return m;
}

// ---------- effects ----------
let draw = () => renderer.render(scene, camera);
let post2d = null;
let tick = null;
let body;

const LOOKS = {}; // name -> async setup(ctx)

// --- stone & metal busts ---
for (const kind of ['carrara', 'nero', 'granite', 'sandstone', 'plaster', 'gold']) {
  LOOKS['stone-' + kind] = ({ geo, map }) => {
    const S = STONES[kind];
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = S.env ?? 0.22;
    scene.background = bgGradient(S.bg[0], S.bg[1]);
    renderer.toneMappingExposure = S.exp ?? 0.95;
    body(geo, stoneMat({ ...S, map, detail: S.detail ?? 0.85 }));
    const P = STONES[S.plinth || kind];
    pivot.add(plinth(stoneMat({ ...P, clipped: false, scale: 1.7 }), S.plaque));
    const key = new THREE.DirectionalLight(0xfff1e0, 3.0);
    key.position.set(-2.2, 2.6, 1.6); key.target.position.set(0, CUT + 0.25, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.5, far: 6 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xcfe0ff, S.rim ?? 1.6); rim.position.set(1.6, 2.0, -2.0); scene.add(rim);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x302a24, 0.35));
    frame(CUT - 0.27, 1.86, 1.04);
  };
}

// --- topo map ---
LOOKS.topo = ({ geo }) => {
  scene.background = bgGradient('#f4eedf', '#e6dcc3');
  renderer.toneMapping = THREE.NoToneMapping;
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide,
    clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0)] });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if(!gl_FrontFacing){ gl_FragColor = vec4(vec3(0.86,0.83,0.76),1.0); return; }
        float sp = 0.0065;
        float y = vO.z/sp; float fw = fwidth(y);
        float l = 1.0 - smoothstep(0.0, fw*1.2, abs(fract(y-0.5)-0.5));
        float yi = vO.z/(sp*5.0); float fwi = fwidth(yi);
        float li = 1.0 - smoothstep(0.0, fwi*1.6, abs(fract(yi-0.5)-0.5));
        vec3 paper = vec3(0.957,0.933,0.874);
        float shade = clamp(dot(gl_FragColor.rgb, vec3(0.333)), 0.0, 1.0);
        vec3 tint = mix(vec3(0.74,0.84,0.66), vec3(0.95,0.86,0.70), smoothstep(-0.05,0.2,vO.z));
        vec3 c = paper * mix(tint, vec3(1.0), 0.25) * mix(0.62, 1.06, shade);
        c = mix(c, vec3(0.62,0.40,0.20), l*0.75);
        c = mix(c, vec3(0.45,0.26,0.10), li);
        gl_FragColor = vec4(c, 1.0);`);
  };
  body(geo, mat);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-2, 3, 2); scene.add(key);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  frame(1.0, 1.86, 1.3, 30, 0.04);
  camera.position.y -= 0.05; camera.lookAt(0, 1.38, 0);
  post2d = () => { // USGS-style map collar
    const g = o2d, m = 46 * U;
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 2.2 * U; g.strokeRect(m, m, W - 2 * m, H - 2 * m);
    g.lineWidth = 0.8 * U; g.strokeRect(m + 8 * U, m + 8 * U, W - 2 * m - 16 * U, H - 2 * m - 16 * U);
    g.fillStyle = '#3a2a1a'; g.textBaseline = 'alphabetic';
    g.font = `700 ${30 * U}px Georgia, "Times New Roman", serif`; g.textAlign = 'right';
    g.fillText('GREEVY QUADRANGLE', W - m - 24 * U, m + 52 * U);
    g.font = `${17 * U}px Georgia, serif`;
    g.fillText('NEW HAMPSHIRE — COÖS CO.', W - m - 24 * U, m + 78 * U);
    g.fillText('7.5-MINUTE SERIES (TOPOGRAPHIC)', W - m - 24 * U, m + 100 * U);
    g.textAlign = 'center'; const cx = W / 2, by = H - m - 74 * U;
    g.font = `${15 * U}px Georgia, serif`; g.fillText('SCALE 1:6', cx, by - 18 * U);
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#f4eedf' : '#3a2a1a'; g.fillRect(cx - 150 * U + i * 60 * U, by, 60 * U, 8 * U); }
    g.strokeStyle = '#3a2a1a'; g.strokeRect(cx - 150 * U, by, 300 * U, 8 * U); g.fillStyle = '#3a2a1a';
    g.font = `${13 * U}px Georgia, serif`; ['0', '', '25', '', '', '50 cm'].forEach((s, i) => s && g.fillText(s, cx - 150 * U + i * 60 * U, by + 26 * U));
    g.font = `italic ${15 * U}px Georgia, serif`; g.fillText('CONTOUR INTERVAL 6.5 MM  ·  DATUM: TIP OF THE NOSE, MORE OR LESS', cx, H - m - 24 * U);
    // north arrow
    const nx = m + 60 * U, ny = m + 90 * U; g.beginPath(); g.moveTo(nx, ny - 40 * U); g.lineTo(nx - 12 * U, ny + 10 * U); g.lineTo(nx, ny); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(nx, ny - 40 * U); g.lineTo(nx + 12 * U, ny + 10 * U); g.lineTo(nx, ny); g.closePath(); g.stroke();
    g.font = `700 ${18 * U}px Georgia, serif`; g.fillText('N', nx, ny + 34 * U);
  };
};

// --- ink/paper post passes: sketch, watercolor, comic, riso, blueprint ---
const INK_MODES = { sketch: 0, watercolor: 1, comic: 2, riso: 3, blueprint: 4 };
for (const name of Object.keys(INK_MODES)) {
  LOOKS[name] = ({ geo, map }) => {
    const mode = INK_MODES[name];
    renderer.toneMapping = THREE.NoToneMapping;
    scene.background = null;
    const litMat = name === 'sketch' ? toneMat(map, 0.45)
      : name === 'blueprint' ? new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
      : paletteMat(map);
    const mesh = body(geo, litMat);
    const nMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    const wMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const key = new THREE.DirectionalLight(0xffffff, { sketch: 2.4, watercolor: 1.6, comic: 2.6, riso: 2.4, blueprint: 2.2 }[name]);
    key.position.set(-2, 3, 2.5); scene.add(key);
    scene.add(new THREE.AmbientLight(0xffffff, { sketch: 0.7, watercolor: 1.3, comic: 0.55, riso: 0.6, blueprint: 0.6 }[name]));
    const tLit = rt(true), tN = rt(), tW = rt();
    const pass = fsPass(/* glsl */`
      varying vec2 vUv; uniform sampler2D tLit,tN,tD,tW; uniform vec2 res; uniform float near,far,mode,fadeY,white;
      ${NOISE}
      float lin(float d){ float z=d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
      float hl(vec2 p, float ang, float sp, float w){
        vec2 dir=vec2(cos(ang),sin(ang)); vec2 nrm=vec2(-dir.y,dir.x);
        float v=dot(p,nrm) + 3.0*vnoise(vec3(p*0.015,ang));
        float f=abs(fract(v/sp)-0.5)*sp;
        float brk = smoothstep(0.25,0.45, vnoise(vec3(dot(p,dir)*0.03, floor(v/sp), ang)));
        return (1.-smoothstep(w*0.5, w*0.5+1.0, f))*brk;
      }
      float dots(vec2 p, float ang, float cell, float amt){
        float s=sin(ang), c=cos(ang); vec2 q=mat2(c,-s,s,c)*p/cell; vec2 f=fract(q)-0.5;
        float r=sqrt(clamp(amt,0.,1.))*0.7; float aa=0.9/cell;
        return 1.0-smoothstep(r-aa,r+aa,length(f));
      }
      vec3 g22(vec3 c){ return pow(max(c,0.),vec3(1.0/2.2)); }
      void main(){
        vec2 px=1./res; float sc=res.x/700.; vec2 fc=gl_FragCoord.xy/sc;
        vec2 wob = mode<1.5 ? (vec2(vnoise(vec3(fc*0.01,1.)), vnoise(vec3(fc*0.01,7.)))-0.5)*2.5*px*sc : vec2(0.);
        vec2 uv=vUv+wob;
        float fade = smoothstep(fadeY, fadeY+0.16, vUv.y + 0.06*(vnoise(vec3(fc.x*0.012,0.,4.))-0.5));
        float d0=texture2D(tD,uv).x; bool bg=d0>=0.9999; float z0=lin(d0);
        float ew = mode>1.5 && mode<2.5 ? 2.4 : 1.4;
        float e=0.;
        for(int i=0;i<8;i++){
          float a=float(i)*0.7854; vec2 o=vec2(cos(a),sin(a))*ew*sc*px;
          float z=lin(texture2D(tD,uv+o).x);
          e=max(e, smoothstep(0.012,0.04,abs(z-z0)));
          vec3 n0=texture2D(tN,uv).xyz, n1=texture2D(tN,uv+o).xyz;
          e=max(e, smoothstep(0.16,0.4,length(n0-n1)) * (bg?0.:1.));
        }
        vec3 lit = g22(texture2D(tLit,uv).rgb);
        float Lw = dot(g22(texture2D(tW,uv).rgb), vec3(0.333));       // light only
        float L = dot(lit,vec3(0.299,0.587,0.114));
        vec3 albedo = bg ? vec3(1.) : clamp(lit/max(Lw,0.08), 0., 1.);
        vec3 paper = vec3(0.957,0.941,0.902);
        paper *= 0.965 + 0.035*vnoise(vec3(fc*0.6,0.)) + 0.02*vnoise(vec3(fc*0.05,3.));
        if(white>0.5) paper = vec3(1.);   // ?paper=white: a clean sheet, for cutting the figure out
        vec3 ink = vec3(0.16,0.15,0.14);
        vec3 col = paper;
        if(mode<0.5){
          L = clamp(L*1.05,0.,1.);
          float dk = bg?0.:(1.-L)*fade;
          float h=0.;
          if(dk>0.24) h=max(h,hl(fc,0.785,5.5,1.0)*smoothstep(0.24,0.38,dk));
          if(dk>0.42) h=max(h,hl(fc,-0.785,5.5,0.9)*smoothstep(0.42,0.55,dk));
          if(dk>0.62) h=max(h,hl(fc,0.12,4.0,0.9)*smoothstep(0.62,0.75,dk));
          col = mix(col, ink, clamp(h*0.6 + e*0.9*fade, 0., 1.));
        } else if(mode<1.5){
          // watercolor: bled palette wash, pooled edges, granulation, pencil on top
          vec3 acc=vec3(0.); float wsum=0.;
          for(int i=0;i<24;i++){ float a=float(i)*0.2618+vnoise(vec3(fc*0.05,9.)); vec2 o=vec2(cos(a),sin(a))*(3.0+float(i/6)*4.0)*px*sc;
            float dd=texture2D(tD,uv+o).x; if(dd<0.9999){ acc+=g22(texture2D(tLit,uv+o).rgb); wsum+=1.; } }
          float cover = wsum/24.;
          vec3 wash = wsum>0.? acc/wsum : vec3(1.);
          wash = mix(wash, vec3(1.), 0.18);
          float bleed = smoothstep(0.12,0.55, cover + 0.4*(vnoise(vec3(fc*0.025,2.))-0.5)) * fade;
          float pig = 0.78 + 0.32*vnoise(vec3(fc*0.07,5.)) + 0.1*vnoise(vec3(fc*0.4,6.));
          col = paper * mix(vec3(1.), clamp(wash*1.08,0.,1.), bleed*pig*0.9);
          col *= 1.0 - 0.2*smoothstep(0.25,0.45,cover)*(1.0-smoothstep(0.45,0.8,cover))*fade;
          float dkw = bg?0.:(1.-Lw)*fade;
          float hw = hl(fc,0.785,6.0,0.9)*smoothstep(0.5,0.7,dkw);
          col = mix(col, ink, clamp(e*0.75*fade + hw*0.3,0.,1.));
        } else if(mode<2.5){
          // comic: flat palette, 3 light bands, Ben-Day dots, heavy ink, burst background
          vec2 c=(vUv-vec2(0.5,0.6))*vec2(res.x/res.y,1.); float a=atan(c.y,c.x);
          float ray=step(0.5,fract(a*16./6.2832 + 0.02*sin(length(c)*30.)));
          vec3 bgc = mix(vec3(1.0,0.80,0.18), vec3(1.0,0.90,0.42), ray);
          bgc = mix(bgc, vec3(0.98,0.42,0.26), dots(fc,0.785,8.0,0.18+0.5*smoothstep(0.2,0.75,length(c)))*0.85);
          if(bg) col=bgc;
          else {
            float band = Lw<0.38?0.: Lw<0.66?1.: 2.;
            vec3 base = albedo*(band==0.?0.55: band==1.?0.85:1.08);
            float ht = dots(fc,0.785,5.0,0.55)*(band==1.?1.:0.);
            float xh = hl(fc,-0.6,4.0,1.2)*(band==0.?1.:0.);
            base = mix(base, base*0.5, ht);
            base = mix(base, vec3(0.05), xh*0.6);
            col = clamp(base,0.,1.);
          }
          col = mix(col, vec3(0.04), clamp(e*1.2,0.,1.));
        } else if(mode<3.5){
          // risograph: fluorescent pink + blue halftones, misregistered, multiplied on paper
          vec3 PINK=vec3(1.0,0.28,0.69), BLUE=vec3(0.0,0.47,0.75);
          vec2 off = vec2(2.5,-1.6)*px*sc;
          float dP = texture2D(tD,uv+off).x; bool bgP = dP>=0.9999;
          float LwP = dot(g22(texture2D(tW,uv+off).rgb), vec3(0.333));
          float pinkAmt = bgP ? 0.0 : clamp((1.0-LwP)*1.25+0.08,0.,1.);
          float blueAmt = bg ? 0.0 : clamp(1.0-dot(albedo,vec3(0.333))*1.05,0.,1.)*0.95;
          // background: big pink sun + blue ground band
          vec2 sc2=(vUv-vec2(0.5,0.66))*vec2(res.x/res.y,1.);
          float sun = 1.0-smoothstep(0.30,0.302,length(sc2));
          if(bgP) pinkAmt = max(pinkAmt, sun*0.35);
          if(bg) blueAmt = max(blueAmt, (1.0-smoothstep(0.17,0.172,vUv.y))*0.45);
          float p = dots(fc+vec2(0.,0.), 0.26, 4.2, pinkAmt);
          float b = dots(fc, 1.31, 4.2, blueAmt);
          float grain = 0.9+0.1*vnoise(vec3(fc*1.3,8.));
          col = paper;
          col *= mix(vec3(1.), PINK, p*grain*0.92);
          col *= mix(vec3(1.), BLUE, b*grain*0.9);
          col *= mix(vec3(1.), BLUE*0.6, clamp(e*0.9,0.,1.));
        } else {
          // blueprint
          vec3 bp = vec3(0.12,0.31,0.56)*(0.95+0.06*vnoise(vec3(fc*0.02,1.)));
          vec2 gp = gl_FragCoord.xy/sc;
          float minor = max(step(fract(gp.x/14.),0.07), step(fract(gp.y/14.),0.07));
          float major = max(step(fract(gp.x/70.),0.025), step(fract(gp.y/70.),0.025));
          col = bp + vec3(0.12)*minor + vec3(0.22)*major;
          if(!bg){
            col = mix(col, bp*1.25, 0.85);
            float h = hl(fc,0.785,6.0,0.8)*smoothstep(0.35,0.6,1.0-Lw);
            col = mix(col, vec3(0.85,0.92,1.0), h*0.35);
          }
          col = mix(col, vec3(0.92,0.96,1.0), clamp(e,0.,1.));
        }
        gl_FragColor=vec4(col,1.);
      }`, {
      tLit: { value: tLit.texture }, tN: { value: tN.texture }, tW: { value: tW.texture }, tD: { value: tLit.depthTexture },
      res: { value: new THREE.Vector2(W, H) }, near: { value: camera.near }, far: { value: camera.far },
      mode: { value: mode }, fadeY: { value: +(Q.get('fade') ?? (mode <= 1 ? 0.08 : -1)) }, white: { value: Q.get('paper') === 'white' ? 1 : 0 },
    });
    draw = () => {
      renderer.setClearColor(0xffffff, 1);
      renderer.setRenderTarget(tLit); mesh.material = litMat; renderer.render(scene, camera);
      renderer.setRenderTarget(tN); mesh.material = nMat; renderer.render(scene, camera);
      renderer.setRenderTarget(tW); mesh.material = wMat; renderer.render(scene, camera);
      renderer.setRenderTarget(null); mesh.material = litMat;
      renderer.render(pass.scene, fsCam);
    };
    if (mode <= 1) frame(0.9, 1.86, 1.06);
    else if (name === 'blueprint') { frame(0.42, 1.84, 1.3); camera.position.y -= 0.05; }
    else frame(0.95, 1.86, 1.08);

    if (name === 'sketch' || name === 'watercolor') post2d = () => {
      const g = o2d; g.fillStyle = 'rgba(40,36,32,0.82)'; g.textAlign = 'left';
      g.font = `${30 * U}px Noteworthy, "Bradley Hand", "Segoe Print", cursive`;
      g.fillText(name === 'sketch' ? 'self-portrait, from a phone scan' : 'trail log — the hiker', 70 * U, H - 92 * U);
      g.font = `${22 * U}px Noteworthy, "Bradley Hand", "Segoe Print", cursive`;
      g.fillText('Mt. Washington · Dec 2026', 70 * U, H - 56 * U);
    };
    if (name === 'comic') post2d = () => {
      const g = o2d, x = W * 0.24, y = H * 0.11;
      g.save(); g.translate(x, y); g.rotate(-0.14);
      g.font = `${120 * U}px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 18 * U; g.strokeStyle = '#111'; g.strokeText('SCAN!', 0, 0);
      g.fillStyle = '#ff3b2f'; g.fillText('SCAN!', 0, 0); g.restore();
      // caption box
      g.fillStyle = '#fff8d6'; g.strokeStyle = '#111'; g.lineWidth = 4 * U;
      g.fillRect(40 * U, H - 140 * U, 520 * U, 90 * U); g.strokeRect(40 * U, H - 140 * U, 520 * U, 90 * U);
      g.fillStyle = '#111'; g.font = `${30 * U}px "Comic Sans MS", "Chalkboard SE", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillText('MEANWHILE, AT THE WALL...', 64 * U, H - 84 * U);
    };
    if (name === 'riso') post2d = () => {
      const g = o2d; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `900 ${150 * U}px "Arial Black", Impact, sans-serif`;
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = 'rgba(255,72,176,0.9)'; g.fillText('GREEVY', W / 2 + 5 * U, H - 54 * U);
      g.fillStyle = 'rgba(0,120,191,0.9)'; g.fillText('GREEVY', W / 2, H - 60 * U);
      g.globalCompositeOperation = 'source-over';
    };
    if (name === 'blueprint') post2d = () => {
      const g = o2d, ink = 'rgba(235,244,255,0.92)';
      g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1.6 * U;
      const arrow = (x1, y1, x2, y2, label, side = 1) => {
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        const a = Math.atan2(y2 - y1, x2 - x1), s = 12 * U;
        for (const [x, y, d] of [[x1, y1, 1], [x2, y2, -1]]) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + d * s * Math.cos(a - 0.3), y + d * s * Math.sin(a - 0.3));
          g.lineTo(x + d * s * Math.cos(a + 0.3), y + d * s * Math.sin(a + 0.3)); g.closePath(); g.fill();
        }
        g.save(); g.translate((x1 + x2) / 2, (y1 + y2) / 2); if (Math.abs(a) > 1) g.rotate(-Math.PI / 2);
        g.font = `${18 * U}px "Courier New", monospace`; g.textAlign = 'center';
        g.fillText(label, 0, -10 * U * side); g.restore();
      };
      const [, yTop] = toScreen(0, 1.813, 0), [, yBot] = toScreen(0, 0.424, 0);
      const [xR] = toScreen(0.36, 1.2, 0), [xS0, yS] = toScreen(-0.25, 1.52, 0), [xS1] = toScreen(0.25, 1.52, 0);
      arrow(xR, yTop, xR, yBot, 'SCANNED 1389', 1);
      g.setLineDash([6 * U, 6 * U]); g.beginPath(); g.moveTo(xR - 160 * U, yTop); g.lineTo(xR + 10 * U, yTop); g.stroke(); g.setLineDash([]);
      arrow(xS0, yBot + 50 * U, xS1, yBot + 50 * U, 'SHOULDERS ~500', -1.8);
      g.setLineDash([4 * U, 5 * U]); g.beginPath(); g.moveTo(xS0, yS); g.lineTo(xS0, yBot + 60 * U); g.moveTo(xS1, yS); g.lineTo(xS1, yBot + 60 * U); g.stroke(); g.setLineDash([]);
      // title block
      const bw = 380 * U, bh = 120 * U, bx = W - bw - 40 * U, by = H - bh - 40 * U;
      g.lineWidth = 2 * U; g.strokeRect(bx, by, bw, bh);
      g.beginPath(); g.moveTo(bx, by + 44 * U); g.lineTo(bx + bw, by + 44 * U); g.moveTo(bx + bw / 2, by + 44 * U); g.lineTo(bx + bw / 2, by + bh); g.stroke();
      g.textAlign = 'left'; g.font = `700 ${22 * U}px "Courier New", monospace`; g.fillText('HUMAN, ADULT — FRONT ELEV.', bx + 12 * U, by + 30 * U);
      g.font = `${15 * U}px "Courier New", monospace`;
      g.fillText('DWG  AM-001', bx + 12 * U, by + 72 * U); g.fillText('UNITS  mm', bx + 12 * U, by + 100 * U);
      g.fillText('SCALE  1:10', bx + bw / 2 + 12 * U, by + 72 * U); g.fillText('REV  B', bx + bw / 2 + 12 * U, by + 100 * U);
    };
  };
}

// --- plywood slices (laser-cut contour model) ---
LOOKS.slices = ({ geo }) => {
  scene.background = bgGradient('#ece7df', '#b9b1a5');
  renderer.toneMappingExposure = 1.0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;\nvarying vec3 vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position; vUpN=normalize(normalMatrix*vec3(0.,1.,0.));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; varying vec3 vUpN;\n${NOISE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float sp = 0.02; float f = fract(vO.y/sp);
        if(f > 0.8) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float layer = floor(vO.y/0.02);
        float grain = fbm(vec3(vO.x*60.0+layer*3.1, layer*0.7, vO.z*6.0));
        vec3 birch = mix(vec3(0.86,0.72,0.52), vec3(0.78,0.60,0.40), grain);
        birch *= 0.93 + 0.07*h3(vec3(layer,1.,2.));
        float ff = fract(vO.y/0.02)/0.8;
        // ply edge: thin dark veneer lines on the cut side
        float ply = step(0.3,fract(ff*3.0))*0.0 + (1.0-smoothstep(0.0,0.08,abs(fract(ff*3.0)-0.5)))*0.25;
        vec3 edge = mix(vec3(0.80,0.66,0.46), vec3(0.45,0.30,0.18), ply);
        // laser scorch on the outer edge
        edge *= mix(0.55, 1.0, smoothstep(0.0,0.25,ff)*smoothstep(1.0,0.75,ff));
        diffuseColor.rgb = gl_FrontFacing ? edge : birch;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(!gl_FrontFacing){ normal = normalize(vUpN); }`);
  };
  const m = body(geo, mat);
  const key = new THREE.DirectionalLight(0xfff4e6, 2.6); key.position.set(-1.8, 3.2, 2.2);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.8, right: 0.8, top: 1.2, bottom: -0.2, near: 0.5, far: 6 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01;
  scene.add(key); scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 0.5));
  // base board
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.6), new THREE.MeshStandardMaterial({ color: 0x3b3029, roughness: 0.6 }));
  board.position.y = 0.40; board.receiveShadow = true; pivot.add(board);
  frame(0.38, 1.86, 1.1, 30, 0.35);
  camera.lookAt(0, 1.08, 0);
};

// --- magic: dissolve into motes over a sigil ---
function sigilTexture() {
  const sig = document.createElement('canvas'); sig.width = sig.height = 1024;
  const g = sig.getContext('2d'); g.translate(512, 512); g.strokeStyle = '#ffd38a'; g.fillStyle = '#ffd38a';
  const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  ring(500, 6); ring(470, 2); ring(330, 4); ring(300, 1.5); ring(120, 3);
  g.lineWidth = 3; g.beginPath();
  for (let i = 0; i <= 7; i++) { const a = i * (Math.PI * 2 / 7) * 3 - Math.PI / 2; g.lineTo(Math.cos(a) * 330, Math.sin(a) * 330); } g.stroke();
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 36; i++) {
    g.save(); g.rotate(i * Math.PI * 2 / 36); g.translate(0, -400); g.lineWidth = 3.5; g.beginPath();
    g.moveTo(0, -30); g.lineTo(0, 30);
    for (let k = 0; k < 3; k++) { const y = -24 + r() * 48, dx = (r() < 0.5 ? -1 : 1) * (8 + r() * 12); g.moveTo(0, y); g.lineTo(dx, y + (r() - 0.5) * 30); }
    g.stroke(); g.restore();
  }
  for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7 - Math.PI / 2; g.beginPath(); g.arc(Math.cos(a) * 315, Math.sin(a) * 315, 16, 0, Math.PI * 2); g.fill(); }
  return canvasTex(sig);
}
const starBg = (inner, outer, n = 900) => bgGradient(inner, outer, 0.5, 0.5, (g, w, h) => {
  for (let i = 0; i < n; i++) { const a = rnd() ** 3; g.fillStyle = `rgba(255,${230 + 25 * rnd() | 0},${200 + 55 * rnd() | 0},${0.15 + 0.7 * a})`; g.fillRect(rnd() * w, rnd() * h, 0.6 + a * 1.6, 0.6 + a * 1.6); }
});
LOOKS.magic = ({ geo, map }) => {
  scene.background = starBg('#1d1530', '#05040a', 500);
  const uT = { value: +(Q.get('t') ?? 2.0) };
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { map: { value: map }, uT },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vO; varying vec3 vN; varying vec3 vV;
      void main(){ vUv=uv; vO=position; vec4 mv=modelViewMatrix*vec4(position,1.);
        vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map; uniform float uT; varying vec2 vUv; varying vec3 vO; varying vec3 vN; varying vec3 vV;
      ${NOISE}
      void main(){
        float n = fbm(vO*9.0 + vec3(0.,-uT*0.25,0.));
        float edge = 0.86 + 0.16*sin(uT*0.4) + (n-0.5)*0.22;
        float dy = vO.y - edge;
        if(dy < 0.0) discard;
        vec3 tex = texture2D(map, vUv).rgb;
        float g = dot(tex, vec3(0.3,0.59,0.11));
        vec3 base = mix(vec3(0.05,0.03,0.10), vec3(0.46,0.36,0.68), g) * 0.95;
        vec3 N = normalize(vN); if(!gl_FrontFacing) N=-N;
        float fr = pow(1.0 - abs(dot(N, normalize(vV))), 2.6);
        vec3 gold = vec3(1.0,0.74,0.36);
        vec3 c = base + gold*fr*1.5;
        float vein = pow(1.0-abs(sin(fbm(vO*14.0+vec3(0.,uT*0.15,0.))*18.0)), 18.0);
        c += vec3(0.55,0.35,1.0)*vein*0.8;
        float eg = 1.0 - smoothstep(0.0, 0.035, dy);
        c = mix(c, gold*2.4, eg);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = body(geo, mat); mesh.castShadow = false;
  const S = sampleSurface(geo, 30000), seeds = new Float32Array(S.n).map(() => rnd());
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(S.pos, 3));
  pg.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT, uPx: { value: H / 1500 } },
    vertexShader: /* glsl */`
      attribute float seed; uniform float uT; uniform float uPx; varying float vA; varying float vS;
      ${NOISE}
      void main(){
        float edge = 0.86 + 0.16*sin(uT*0.4);
        float life = fract(uT*0.12 + seed*7.31);
        vec3 p = position;
        float below = smoothstep(edge+0.08, edge-0.25, p.y);
        float rise = life*(0.15+0.9*below);
        p.y = mix(p.y, max(p.y, edge-0.02) + rise*0.9, below) + rise*0.12*(1.0-below);
        p.x += (vnoise(vec3(seed*40.,life*3.,0.))-0.5)*0.35*rise;
        p.z += (vnoise(vec3(seed*40.,life*3.,9.))-0.5)*0.35*rise;
        vA = (below*0.9+0.08) * smoothstep(0.0,0.1,life) * (1.0-smoothstep(0.6,1.0,life));
        vS = seed;
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_PointSize = (2.0 + 4.0*fract(seed*13.7)) * (2.6 / -mv.z) * uPx * 1.4;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying float vS;
      void main(){ float r=length(gl_PointCoord-0.5); if(r>0.5) discard;
        vec3 c = mix(vec3(1.0,0.75,0.35), vec3(0.65,0.45,1.0), step(0.6,fract(vS*5.3)));
        gl_FragColor = vec4(c*2.2, vA*(1.0-smoothstep(0.0,0.5,r))); }`,
  });
  pivot.add(new THREE.Points(pg, pm));
  const sigil = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({
    map: sigilTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.6, 1.2, 0.8) }));
  sigil.rotation.x = -Math.PI / 2; sigil.position.y = 0.62; scene.add(sigil);
  const composer = bloomComposer(0.7, 0.5, 0.6);
  draw = () => composer.render();
  tick = t => { uT.value = t; sigil.rotation.z = t * 0.05; };
  frame(0.55, 1.86, 1.12);
  camera.position.y += 0.25; camera.lookAt(0, 1.18, 0);
};

// --- constellation ---
LOOKS.constellation = ({ geo }) => {
  scene.background = starBg('#16203f', '#03040b', 1400);
  renderer.toneMapping = THREE.NoToneMapping;
  const S = sampleSurface(geo, 60000);
  // one star per 6.5 cm cell
  const cell = 0.065, seen = new Map(), stars = [];
  for (let i = 0; i < S.n; i++) {
    const x = S.pos[i * 3], y = S.pos[i * 3 + 1], z = S.pos[i * 3 + 2];
    if (y < 0.75) continue;
    const k = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    if (!seen.has(k)) { seen.set(k, 1); stars.push([x, y, z, rnd()]); }
  }
  const edges = new Set(), seg = [];
  stars.forEach((s, i) => {
    const near = stars.map((t, j) => [j, (t[0] - s[0]) ** 2 + (t[1] - s[1]) ** 2 + (t[2] - s[2]) ** 2]).filter(([j, d]) => j !== i && d < 0.11 ** 2).sort((a, b) => a[1] - b[1]).slice(0, 2);
    near.forEach(([j]) => { const key = i < j ? i + '-' + j : j + '-' + i; if (!edges.has(key) && rnd() < 0.8) { edges.add(key); seg.push(...s.slice(0, 3), ...stars[j].slice(0, 3)); } });
  });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  pivot.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: new THREE.Color(0.9, 0.75, 0.45), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
  const sp = new THREE.BufferGeometry();
  sp.setAttribute('position', new THREE.Float32BufferAttribute(stars.flatMap(s => s.slice(0, 3)), 3));
  sp.setAttribute('mag', new THREE.Float32BufferAttribute(stars.map(s => s[3]), 1));
  pivot.add(new THREE.Points(sp, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: H / 1500 } },
    vertexShader: `attribute float mag; uniform float uPx; varying float vM; void main(){ vM=mag; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=(4.0+14.0*pow(mag,3.0))*uPx; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vM; void main(){ vec2 p=gl_PointCoord-0.5; float r=length(p); float core=exp(-r*r*90.0); float spike=exp(-abs(p.x)*60.0)*exp(-abs(p.y)*6.0)+exp(-abs(p.y)*60.0)*exp(-abs(p.x)*6.0);
      vec3 c=mix(vec3(1.0,0.86,0.6), vec3(0.75,0.85,1.0), step(0.7,fract(vM*7.0))); gl_FragColor=vec4(c*1.6, clamp(core+spike*0.5*vM,0.,1.)); }`,
  })));
  // ghost of the figure
  pivot.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    vertexShader: `varying float vF; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec3 n=normalize(normalMatrix*normal); vF=pow(1.0-abs(n.z),3.0); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vF; void main(){ gl_FragColor=vec4(vec3(0.45,0.5,0.9)*vF*0.22, 1.0); }`,
  })));
  const composer = bloomComposer(0.6, 0.4, 0.35);
  draw = () => composer.render();
  frame(0.8, 1.86, 1.12);
  post2d = () => {
    const g = o2d; g.fillStyle = 'rgba(232,210,160,0.9)'; g.textAlign = 'center';
    g.font = `italic ${54 * U}px Georgia, "Times New Roman", serif`; g.fillText('Greevius', W / 2, H - 120 * U);
    g.font = `${16 * U}px Georgia, serif`; g.letterSpacing = `${6 * U}px`;
    g.fillText('THE CLIMBER  ·  VISIBLE IN DECEMBER', W / 2, H - 82 * U); g.letterSpacing = '0px';
  };
};

// --- code: ASCII ---
LOOKS.ascii = ({ geo, map }) => {
  renderer.toneMapping = THREE.NoToneMapping;
  body(geo, toneMat(map, 0.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-2, 2.5, 3); scene.add(key);
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const tLit = rt(true);
  const CH = ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$';
  const cw = 12, chh = 20;
  const atl = document.createElement('canvas'); atl.width = cw * CH.length; atl.height = chh;
  const ag = atl.getContext('2d'); ag.fillStyle = '#000'; ag.fillRect(0, 0, atl.width, atl.height);
  ag.fillStyle = '#fff'; ag.font = '17px Menlo, monospace'; ag.textBaseline = 'middle'; ag.textAlign = 'center';
  [...CH].forEach((c, i) => ag.fillText(c, i * cw + cw / 2, chh / 2 + 1));
  const at = new THREE.CanvasTexture(atl); at.minFilter = at.magFilter = THREE.NearestFilter;
  const pass = fsPass(/* glsl */`
    varying vec2 vUv; uniform sampler2D tLit,tD,atlas; uniform vec2 res,cell; uniform float n;
    ${NOISE}
    void main(){
      vec2 fc=gl_FragCoord.xy; vec2 ci=floor(fc/cell); vec2 cuv=(ci+0.5)*cell/res;
      float L=dot(pow(max(texture2D(tLit,cuv).rgb,0.),vec3(1.0/2.2)),vec3(0.299,0.587,0.114));
      float d=texture2D(tD,cuv).x; bool bg=d>=0.9999;
      vec2 f=fract(fc/cell);
      vec3 bgc=vec3(0.039,0.043,0.039); vec3 acc=vec3(0.486,0.949,0.604);
      float idx; float bright;
      if(bg){ float r=h3(vec3(ci,1.)); float col=h3(vec3(ci.x,0.,4.));
        idx=floor(h3(vec3(ci,9.))*(n-1.)); bright=step(0.86,r)*step(0.5,col)*0.10;
      } else { L=clamp(L*1.1,0.,1.); idx=floor(clamp(pow(L,0.9),0.,1.)*(n-1.)); bright=0.3+0.8*L; }
      float g=texture2D(atlas, vec2((idx+f.x)/n, f.y)).r;
      vec3 c=bgc+acc*g*bright;
      c*=0.93+0.07*step(0.5,fract(fc.y/3.0));
      gl_FragColor=vec4(c,1.);
    }`, {
    tLit: { value: tLit.texture }, tD: { value: tLit.depthTexture }, atlas: { value: at },
    res: { value: new THREE.Vector2(W, H) }, cell: { value: new THREE.Vector2(cw * 0.75 * Math.max(0.5, U), chh * 0.75 * Math.max(0.5, U)) }, n: { value: CH.length },
  });
  draw = () => {
    renderer.setRenderTarget(tLit); renderer.setClearColor(0x000000, 1); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(pass.scene, fsCam);
  };
  frame(0.4, 1.86, 1.1);
  post2d = codeHud('ascii');
};

// --- code: point cloud ---
LOOKS.points = ({ geo }) => {
  scene.background = new THREE.Color('#0a0b0a');
  renderer.toneMapping = THREE.NoToneMapping;
  const S = sampleSurface(geo, 160000);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(S.pos, 3));
  pg.setAttribute('normal', new THREE.BufferAttribute(S.nor, 3));
  pivot.add(new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: Math.max(1, W / 900) } },
    vertexShader: /* glsl */`uniform float uPx; varying float vA; varying float vH;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec3 n=normalize(normalMatrix*normal);
        vA = 0.2 + 0.8*pow(1.0-abs(n.z),1.5); vH=position.y; gl_PointSize = 1.5*uPx; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`varying float vA; varying float vH;
      void main(){ float band = 0.7+0.3*step(0.5,fract(vH*60.0)); gl_FragColor=vec4(vec3(0.486,0.949,0.604)*band, vA*0.5); }`,
  })));
  frame(0.4, 1.86, 1.26);
  post2d = codeHud('points', true);
};
function codeHud(fx, box) {
  return () => {
    const g = o2d, ACC = '#7cf29a';
    g.font = `${22 * U}px Menlo, monospace`; g.textBaseline = 'top'; g.textAlign = 'left';
    g.fillStyle = ACC; g.fillText('$ render --fx ' + fx + ' greevy.glb', 40 * U, 40 * U);
    g.fillStyle = 'rgba(124,242,154,0.55)'; g.font = `${16 * U}px Menlo, monospace`;
    const L = ['verts   41,518', 'tris    68,539', 'height  1.81 m (scan)', 'source  scaniverse'];
    L.forEach((s, i) => g.fillText(s, 40 * U, H - 40 * U - (L.length - i) * 24 * U));
    if (box) { // screen-space bounding brackets around the figure
      const xs = [], ys = [];
      for (const x of [-0.43, 0.27]) for (const y of [0.42, 1.82]) for (const z of [-0.2, 0.2]) { const [a, b] = toScreen(x, y, z); xs.push(a); ys.push(b); }
      const x0 = Math.min(...xs) - 10 * U, x1 = Math.max(...xs) + 10 * U, y0 = Math.min(...ys) - 10 * U, y1 = Math.max(...ys) + 10 * U, k = 28 * U;
      g.strokeStyle = 'rgba(124,242,154,0.8)'; g.lineWidth = 2 * U; g.beginPath();
      for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { g.moveTo(x + dx * k, y); g.lineTo(x, y); g.lineTo(x, y + dy * k); }
      g.stroke();
      g.fillStyle = ACC; g.font = `${15 * U}px Menlo, monospace`; g.fillText('person 0.98', x0, y0 - 24 * U);
    }
  };
}

// --- thermal camera ---
LOOKS.thermal = ({ geo, map }) => {
  scene.background = bgGradient('#141a3a', '#05060f');
  renderer.toneMapping = THREE.NoToneMapping;
  body(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { map: { value: map } },
    vertexShader: `varying vec3 vO; varying vec3 vN; varying vec2 vUv; void main(){ vO=position; vUv=uv; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`varying vec3 vO; varying vec3 vN; varying vec2 vUv; uniform sampler2D map;
      ${NOISE}
      vec3 iron(float t){ t=clamp(t,0.,1.);
        vec3 c0=vec3(0.02,0.0,0.08), c1=vec3(0.32,0.0,0.55), c2=vec3(0.80,0.08,0.35), c3=vec3(0.98,0.45,0.05), c4=vec3(1.0,0.86,0.25), c5=vec3(1.0,1.0,0.92);
        if(t<0.2) return mix(c0,c1,t/0.2); if(t<0.4) return mix(c1,c2,(t-0.2)/0.2); if(t<0.6) return mix(c2,c3,(t-0.4)/0.2);
        if(t<0.8) return mix(c3,c4,(t-0.6)/0.2); return mix(c4,c5,(t-0.8)/0.2); }
      void main(){
        vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
        float facing = abs(N.z);
        vec3 t = texture2D(map, vUv, 2.0).rgb; float L=dot(t,vec3(0.3,0.59,0.11));
        float skin = smoothstep(0.03,0.12,t.r-t.b)*smoothstep(0.25,0.45,L);
        float head = smoothstep(1.48,1.6,vO.y);
        float heat = 0.3 + 0.26*facing + 0.24*max(skin, head*0.75) + 0.08*smoothstep(1.2,1.5,vO.y);
        heat -= 0.25*smoothstep(1.0,0.6,vO.y);  // legs cooler
        heat += 0.06*(fbm(vO*18.0)-0.5);
        gl_FragColor=vec4(pow(iron(heat),vec3(2.2)),1.0);
        #include <colorspace_fragment>
      }`,
  }));
  frame(0.45, 1.86, 1.1);
  post2d = () => {
    const g = o2d, ink = 'rgba(255,255,255,0.9)';
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 2 * U;
    const [cx, cy] = toScreen(0, 1.66, 0.1), r = 26 * U;
    g.beginPath(); g.moveTo(cx - r * 2, cy); g.lineTo(cx - r * 0.6, cy); g.moveTo(cx + r * 0.6, cy); g.lineTo(cx + r * 2, cy);
    g.moveTo(cx, cy - r * 2); g.lineTo(cx, cy - r * 0.6); g.moveTo(cx, cy + r * 0.6); g.lineTo(cx, cy + r * 2); g.stroke();
    g.font = `${26 * U}px Menlo, monospace`; g.textAlign = 'left'; g.fillText('36.8°C', cx + r * 2.2, cy - 6 * U);
    g.font = `${18 * U}px Menlo, monospace`; g.fillText('IR 640×512   ε 0.98', 40 * U, 50 * U); g.fillText('● REC', W - 140 * U, 50 * U);
    const bx = W - 70 * U, by = 200 * U, bh = H - 400 * U, gr = g.createLinearGradient(0, by, 0, by + bh);
    ['#fffeeb', '#ffdb40', '#fa730d', '#cc1459', '#52008c', '#050014'].forEach((c, i) => gr.addColorStop(i / 5, c));
    g.fillStyle = gr; g.fillRect(bx, by, 22 * U, bh); g.strokeRect(bx, by, 22 * U, bh);
    g.fillStyle = ink; g.textAlign = 'right'; g.fillText('38.0', bx - 10 * U, by + 12 * U); g.fillText('18.0', bx - 10 * U, by + bh);
  };
};

// --- voxels ---
LOOKS.voxel = ({ geo, map }) => {
  scene.background = bgGradient('#cfe9ff', '#78aee0', 0.5, 0.3);
  renderer.toneMappingExposure = 1.05;
  const px = imagePixels(map, 1024), S = sampleSurface(geo, 260000), size = 0.02;
  const cells = new Map();
  for (let i = 0; i < S.n; i++) {
    const k = `${Math.round(S.pos[i * 3] / size)},${Math.round(S.pos[i * 3 + 1] / size)},${Math.round(S.pos[i * 3 + 2] / size)}`;
    const c = px(S.uv[i * 2], S.uv[i * 2 + 1]);
    const e = cells.get(k); if (e) { e[0] += c[0]; e[1] += c[1]; e[2] += c[2]; e[3]++; } else cells.set(k, [c[0], c[1], c[2], 1]);
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(size * 0.96, size * 0.96, size * 0.96), new THREE.MeshStandardMaterial({ roughness: 0.8 }), cells.size);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(); let i = 0;
  for (const [k, c] of cells) {
    const [x, y, z] = k.split(',').map(Number); m4.makeTranslation(x * size, y * size, z * size); im.setMatrixAt(i, m4);
    // quantise colours to a small palette-ish step for the blocky look
    const q = v => Math.round(Math.pow(v / c[3], 1.0) * 7) / 7;
    col.setRGB(q(c[0]), q(c[1]), q(c[2]), THREE.SRGBColorSpace); im.setColorAt(i++, col);
  }
  im.castShadow = im.receiveShadow = true; pivot.add(im);
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-1.6, 3, 2.2);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -0.8, right: 0.8, top: 1.2, bottom: -0.2, near: 0.5, far: 6 });
  scene.add(key); scene.add(new THREE.HemisphereLight(0xdff0ff, 0x6a7a5a, 1.0));
  const grass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.6), new THREE.MeshStandardMaterial({ color: 0x5aa532, roughness: 1 }));
  grass.position.y = 0.39; grass.receiveShadow = true; pivot.add(grass);
  frame(0.37, 1.86, 1.1, 30, 0.3);
  camera.lookAt(0, 1.1, 0);
};

// --- low-poly ---
LOOKS.lowpoly = async () => {
  const { geo: lg, map: lm } = bakedGeo(await load(MODELS + 'greevy-lowpoly.glb'));
  const g = lg.toNonIndexed(), px = imagePixels(lm, 512);
  const uv = g.attributes.uv.array, n = g.attributes.position.count, colors = new Float32Array(n * 3), c = new THREE.Color();
  for (let t = 0; t < n; t += 3) {
    const u = (uv[t * 2] + uv[t * 2 + 2] + uv[t * 2 + 4]) / 3, v = (uv[t * 2 + 1] + uv[t * 2 + 3] + uv[t * 2 + 5]) / 3;
    const p = px(u, v); c.setRGB(p[0], p[1], p[2], THREE.SRGBColorSpace);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (t + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  scene.background = bgGradient('#fde2d4', '#9fb8e8', 0.5, 0.25);
  body(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, side: THREE.DoubleSide }));
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 }));
  pivot.add(wire);
  renderer.toneMappingExposure = 1.35;
  const key = new THREE.DirectionalLight(0xfff0e6, 3.2); key.position.set(-2, 2.6, 2.4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd2ff, 2.0); rim.position.set(2, 1.5, -2); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6677aa, 1.6));
  frame(0.9, 1.86, 1.06);
};

LOOKS.raw = ({ geo, map }) => {
  scene.background = new THREE.Color(0x222222); renderer.toneMapping = THREE.NoToneMapping;
  body(geo, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  frame(0.4, 1.85);
};

async function setup() {
  const model = bakedGeo(await load(MODELS + 'greevy.glb'));
  body = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; pivot.add(m); return m; };
  const fn = LOOKS[FX];
  if (!fn) throw new Error('unknown fx ' + FX);
  await fn(model);
}

// ---------- frame loop & API ----------
let angle = (+(Q.get('angle') ?? 0)) * Math.PI / 180;
function render(t) {
  pivot.rotation.y = angle;
  syncClip();
  if (tick) tick(t);
  draw();
  o2d.clearRect(0, 0, W, H);
  o2d.drawImage(renderer.domElement, 0, 0);
  if (post2d && !Q.has('plain')) { o2d.save(); post2d(); o2d.restore(); }
}
window.FX = {
  looks: Object.keys(LOOKS), render, setAngle(deg) { angle = deg * Math.PI / 180; },
  async save(name, deg, t) {
    if (deg !== undefined) this.setAngle(deg);
    render(t ?? +(Q.get('t') ?? 2));
    const data = out.toDataURL('image/png');
    const r = await fetch('/save?name=' + encodeURIComponent(name), { method: 'POST', body: data });
    return r.status;
  },
};

setup().then(async () => {
  // compile in parallel in the background: the first draw would otherwise freeze the page until every shader is done
  // (bounded: a lost context never reports ready)
  await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise(done => setTimeout(done, 8000))]);
  msg?.remove();
  const live = Q.has('live'), orbit = Q.has('orbit');
  let drag = null, spin = +(Q.get('spin') ?? (live ? 8 : 0)); // deg/sec auto-turn when live
  if (orbit) { // drag to turn the figure (keeps framing; no camera orbit)
    out.style.cursor = 'grab';
    out.addEventListener('pointerdown', e => { drag = { x: e.clientX, a: angle }; out.setPointerCapture(e.pointerId); out.style.cursor = 'grabbing'; });
    out.addEventListener('pointermove', e => { if (drag) angle = drag.a + (e.clientX - drag.x) * 0.01; });
    out.addEventListener('pointerup', () => { drag = null; out.style.cursor = 'grab'; });
  }
  const t0 = performance.now(); let last = t0;
  const loop = now => {
    const dt = (now - last) / 1000; last = now;
    if (!drag && spin) angle += spin * dt * Math.PI / 180;
    render(live ? (now - t0) / 1000 + 2 : +(Q.get('t') ?? 2));
    if (live || orbit) requestAnimationFrame(loop);
  };
  if (live || orbit) requestAnimationFrame(loop); else render(+(Q.get('t') ?? 2));
  window.FX.ready = true;
}).catch(e => { if (msg) msg.textContent = 'error: ' + e.message; console.error(e); });
