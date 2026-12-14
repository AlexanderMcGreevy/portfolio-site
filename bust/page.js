// Chisel: the scan of me is hidden in a block of stone. Each click carves some away; at the end the head breaks off.
// URL: ?v=<variant>&n=<strikes>&end=last|click&base=0|1&sound=0|1&neck=<m>&res=<grid>&auto=<strikes>&model=<glb>&bare
import * as THREE from 'three';
import { loadCarraraSatin } from '../lab/bust/carrara.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildArcade } from './arcade.js';

const Q = new URLSearchParams(location.search);
const MODEL = Q.get('model') || 'lab/bust/model/bust.glb'; // bust-only crop of the full-res scan (body-scan/work/bust.py)
const CUT = 1.30;                       // bust cut height (same as the Scan FX lab)
const NECK = +(Q.get('neck') ?? 1.50);  // where the head breaks off
const RES = +(Q.get('res') ?? 88);      // carving grid resolution (cells per side)
const STRIKES = Math.max(3, +(Q.get('n') ?? 9));
const END = 'click'; // the last strike finishes the statue; one more click knocks the head off
const START_IN_ARCADE = location.hash.startsWith('#arcade'), FROM_GAME = location.hash.split('-')[1] || null; // #arcade-pinball: back from that machine
let soundOn = Q.get('sound') !== '0';
const $ = id => document.getElementById(id);
const msg = $('msg');
let rs = 9137; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- variants ----------
const VARIANTS = {
  carrara:   { title: 'Carrara', block: 'carrara', head: 'carrara', plinth: 'carrara', bg: ['#3d3832', '#0e0c0a'], exp: 0.8, env: 0.22, dust: '#efe9df', dustN: 1.2, sound: 'stone', base: 1 },
  nero:      { title: 'Nero Marquina', block: 'nero', head: 'nero', plinth: 'onyx', bg: ['#2a2420', '#060504'], exp: 1.1, env: 0.55, dust: '#5d564f', sparks: '#ffc46a', sparkN: 1, sound: 'stone', base: 1 },
  granite:   { title: 'Granite', block: 'granite', head: 'granite', plinth: 'granite', bg: ['#c9d1c8', '#6f7a72'], exp: 0.95, flat: true, dust: '#b9b7b0', sparks: '#ffb35c', sparkN: 0.6, sound: 'stone', base: 1 },
  sandstone: { title: 'Sandstone', block: 'sandstone', head: 'sandstone', plinth: 'sandstone', bg: ['#efe2c9', '#a98e6a'], exp: 0.95, dust: '#d9b88f', dustN: 2.2, chipN: 0.35, grains: true, sound: 'sand', base: 1 },
  plaster:   { title: 'Plaster', block: 'plaster', head: 'plaster', plinth: 'plaster', bg: ['#575a5e', '#141516'], exp: 0.85, dust: '#f2f0ea', dustN: 3, sound: 'plaster', base: 0 },
  ice:       { title: 'Ice', block: 'ice', head: 'carrara', plinth: 'onyx', bg: ['#22394a', '#05090d'], exp: 1.0, env: 0.6, flat: true, dust: '#e6f6ff', dustN: 0.7, sparks: '#e8f8ff', sparkN: 0.8, sound: 'ice', base: 0 },
  gold:      { title: 'Gold in rock', block: 'rock', head: 'gold', plinth: 'onyx', bg: ['#3a1f1a', '#080404'], exp: 1.0, env: 1.0, flat: true, dust: '#7a6a58', sparks: '#ffd27a', sparkN: 0.8, bloom: [0.55, 0.4, 0.86], sound: 'stone', base: 1 },
  magic:     { title: 'Obsidian (magic)', block: 'obsidian', head: 'gold', plinth: 'onyx', bg: ['#1d1530', '#07060c'], exp: 0.8, env: 0.2, flat: true, dust: '#8a6cff', dustN: 0.8, sparks: '#ffcf7a', sparkN: 1.6, bloom: [0.7, 0.45, 0.7], sound: 'magic', base: 1 },
  voxel:     { title: 'Voxels', block: 'voxel', head: 'plaster', plinth: 'plaster', bg: ['#a8d0ee', '#4a6f93'], exp: 0.8, env: 0.15, render: 'voxel', dust: '#ffffff', dustN: 0.6, sound: 'blip', base: 1 },
  blueprint: { title: 'Blueprint', block: 'wire', head: 'holo', plinth: 'wire', bg: ['#174576', '#061a33'], exp: 1.0, render: 'wire', dust: '#9fe3ff', dustN: 0.5, sparks: '#9fe3ff', sparkN: 1.2, bloom: [0.6, 0.4, 0.5], sound: 'blip', base: 0 },
};
const VN = 'carrara';
const VAR = VARIANTS[VN];
const BASE = Q.has('base') ? Q.get('base') === '1' : !!VAR.base;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = VAR.exp ?? 0.95;
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 40);
let composer = null;

// ---------- GLSL ----------
const NOISE = /* glsl */`
float h3(vec3 p){p=fract(p*0.3183099+.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;
// stone(p, roughness) -> albedo, in model-space metres. Marble/granite/sandstone/plaster/gold/onyx match the Scan FX lab.
const STONES = {
  carrara: { rough: 0.32, coat: 0.5, glsl: `vec3 stone(vec3 p, inout float r){
      float n = fbm(p*3.0);
      float v = abs(sin((p.x*1.3+p.y*2.1+p.z*0.7)*9.0 + n*9.0));
      float fine = abs(sin((p.x*-0.8+p.y*1.4+p.z*1.9)*23.0 + fbm(p*7.0)*7.0));
      float vein = pow(1.0-v, 10.0)*0.75 + pow(1.0-fine, 22.0)*0.35;
      vec3 base = mix(vec3(0.93,0.92,0.89), vec3(0.97,0.96,0.94), fbm(p*11.0));
      return mix(base, vec3(0.42,0.43,0.45), clamp(vein,0.,1.)); }` },
  nero: { rough: 0.22, coat: 0.9, glsl: `vec3 stone(vec3 p, inout float r){
      float n = fbm(p*2.6);
      float v = abs(sin((p.x*1.6-p.y*1.1+p.z*0.9)*7.0 + n*11.0));
      float fine = abs(sin((p.x*0.4+p.y*1.7-p.z*1.3)*19.0 + fbm(p*6.0)*8.0));
      float gold = pow(1.0-v, 14.0); float white = pow(1.0-fine, 26.0)*0.45;
      vec3 base = mix(vec3(0.018,0.017,0.02), vec3(0.05,0.045,0.05), fbm(p*9.0));
      vec3 c = mix(base, vec3(0.75,0.74,0.72), white);
      c = mix(c, vec3(0.85,0.62,0.28), clamp(gold*1.1,0.,1.));
      r = mix(0.22, 0.12, gold); return c; }` },
  granite: { rough: 0.78, glsl: `vec3 stone(vec3 p, inout float r){
      float g = vnoise(p*620.0), g2 = vnoise(p*380.0+7.0);
      vec3 c = vec3(0.47,0.46,0.44);
      c = mix(c, vec3(0.16,0.16,0.17), smoothstep(0.66,0.8,g)*0.85);
      c = mix(c, vec3(0.80,0.78,0.74), smoothstep(0.70,0.82,g2));
      c *= 0.85 + 0.3*fbm(p*6.0);
      c *= 0.9 + 0.15*fbm(vec3(p.x*2.0, p.y*14.0, p.z*2.0));
      float lich = smoothstep(0.58,0.66,fbm(p*9.0+3.1)) * smoothstep(0.2,0.6,fbm(p*30.0));
      c = mix(c, vec3(0.58,0.62,0.38), lich*0.8);
      c = mix(c, vec3(0.80,0.55,0.20), smoothstep(0.64,0.7,fbm(p*12.0+9.7))*0.6);
      r = 0.8 - 0.3*smoothstep(0.8,0.9,g2); return c; }` },
  sandstone: { rough: 0.9, glsl: `vec3 stone(vec3 p, inout float r){
      float y = p.y + fbm(p*2.0)*0.06 + p.x*0.04;
      float b = fbm(vec3(p.x*1.5, y*40.0, p.z*1.5));
      vec3 c = mix(vec3(0.78,0.58,0.40), vec3(0.62,0.40,0.26), smoothstep(0.25,0.75, sin(y*38.0+b*5.0)*0.5+0.5));
      c = mix(c, vec3(0.86,0.72,0.55), smoothstep(0.6,0.8,b));
      return c * (0.88 + 0.2*vnoise(p*400.0)); }` },
  plaster: { rough: 0.95, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.9,0.89,0.86)*(0.97+0.05*vnoise(p*300.0)); }` },
  gold: { rough: 0.25, metal: 1, coat: 0.4, glsl: `vec3 stone(vec3 p, inout float r){
      float n = fbm(p*24.0); r = 0.2 + 0.14*n; return vec3(1.0,0.77,0.34)*(0.9+0.12*n); }` },
  onyx: { rough: 0.15, coat: 1.0, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.02,0.02,0.022)*(0.8+0.4*fbm(p*5.0)); }` },
  // new for the block
  rock: { rough: 0.95, glsl: `vec3 stone(vec3 p, inout float r){
      float n = fbm(p*8.0); float g = vnoise(p*300.0);
      vec3 c = mix(vec3(0.045,0.04,0.038), vec3(0.13,0.115,0.10), n) * (0.75+0.4*g);
      float q = smoothstep(0.88,0.92,vnoise(p*90.0+4.0));
      c = mix(c, vec3(0.95,0.72,0.32), q*0.9); r = mix(0.85, 0.25, q); return c; }` },
  obsidian: { rough: 0.3, coat: 0.5, glsl: `vec3 stone(vec3 p, inout float r){
      return mix(vec3(0.025,0.02,0.04), vec3(0.08,0.055,0.13), fbm(p*4.0)); }`,
    glow: `{ float v = abs(sin((vO.x*1.7+vO.y*2.3-vO.z*1.1)*7.0 + fbm(vO*4.0)*9.0));
      float line = pow(1.0-v, 60.0);
      float pulse = 0.55 + 0.45*sin(uTime*1.7 + fbm(vO*3.0)*7.0);
      totalEmissiveRadiance += mix(vec3(0.55,0.22,1.0), vec3(1.0,0.72,0.32), fbm(vO*2.0+1.0))*line*1.6*pulse; }` },
  voxel: { rough: 0.8, glsl: `vec3 stone(vec3 p, inout float r){
      float h = h3(floor(p*79.0+0.5)); vec3 c = mix(vec3(0.62,0.60,0.56), vec3(0.36,0.35,0.34), h*h);
      c = mix(c, vec3(0.40,0.52,0.30), step(0.93, h3(floor(p*79.0+0.5)+7.0))*0.8); return c; }` },
  holo: { rough: 1.0, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.02,0.06,0.12); }`,
    glow: `{ float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
      float scan = smoothstep(0.35,0.5, fract(vO.y*140.0 - uTime*0.6))*0.35;
      totalEmissiveRadiance += vec3(0.45,0.85,1.0)*(fr*1.5 + scan*0.25 + 0.05); }` },
};

let matSeq = 0;
// space: 'object' (pattern rides with the mesh), 'world' (block: continuous with the bust at rest), 'voxel' (one colour per instance)
function stoneMat(kind, { space = 'object', clip = null, map = null, satin = null, detail = 0, caps = false, flat = false, scale = 1 } = {}) {
  const S = STONES[kind];
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: S.rough ?? 0.4, metalness: S.metal ?? 0, clearcoat: S.coat ?? 0, clearcoatRoughness: 0.3,
    side: THREE.DoubleSide, clippingPlanes: clip, clipShadows: !!clip, flatShading: flat,
  });
  // Satin already contains the veins and shading. Keep the original clipping and cut faces.
  if (satin) { m.map = satin; m.roughness = 0.36; m.clearcoat = 0.12; }
  const key = 'chisel-' + kind + '-' + (matSeq++);
  m.customProgramCacheKey = () => key;
  m.userData.uTime = { value: 0 };
  m.onBeforeCompile = sh => {
    sh.uniforms.uScale = { value: scale }; sh.uniforms.uPhoto = { value: map }; sh.uniforms.uDetail = { value: map ? detail : 0 };
    sh.uniforms.uTime = m.userData.uTime;
    const defs = `#define SPACE_${space.toUpperCase()}\n${map ? '#define HAS_PUV\n' : ''}${caps ? '#define CAPS\n' : ''}`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${defs}varying vec3 vO; varying vec2 vPUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #if defined(SPACE_WORLD)
          vec4 wq = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          wq = instanceMatrix * wq;
          #endif
          vO = (modelMatrix * wq).xyz;
        #elif defined(SPACE_VOXEL)
          vO = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
        #else
          vO = position;
        #endif
        #ifdef HAS_PUV
          vPUv = uv;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${defs}
        varying vec3 vO; varying vec2 vPUv; uniform float uScale; uniform float uTime; float gRough;
        uniform sampler2D uPhoto; uniform float uDetail;
        ${NOISE}
        ${S.glsl}`)
      .replace('#include <color_fragment>', satin ? `#include <color_fragment>
        gRough = roughness;` : `#include <color_fragment>
        gRough = roughness; diffuseColor.rgb = stone(vO*uScale, gRough);
        #ifdef HAS_PUV
        if(uDetail>0.0 && gl_FrontFacing){
          vec3 t = texture2D(uPhoto, vPUv, 1.0).rgb; float l = dot(t, vec3(0.3,0.59,0.11));
          vec3 tb = texture2D(uPhoto, vPUv, 4.0).rgb; float lb = dot(tb, vec3(0.3,0.59,0.11));
          float hp = clamp((l - lb)*2.4 + 0.5, 0.0, 1.0);
          float k = clamp(0.74 + 0.52*hp, 0.62, 1.12) * mix(0.9, 1.0, smoothstep(0.05, 0.45, lb));
          diffuseColor.rgb *= mix(1.0, k, uDetail);
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = gRough;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifdef CAPS
        if(!gl_FrontFacing){ // looking into a clipped mesh: shade it as a flat cut face
          reflectedLight.directDiffuse = diffuseColor.rgb*0.7; reflectedLight.indirectDiffuse = vec3(0.);
          reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular = vec3(0.);
          #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect = vec3(0.); clearcoatSpecularIndirect = vec3(0.);
          #endif
        }
        #endif
        ${S.glow || ''}`);
  };
  return m;
}
function iceMat(flat) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xe6f6ff, roughness: 0.1, metalness: 0, transmission: 1, thickness: 0.12, ior: 1.31,
    attenuationColor: new THREE.Color('#9fd4f0'), attenuationDistance: 0.35, clearcoat: 1, clearcoatRoughness: 0.15,
    side: THREE.DoubleSide, flatShading: flat, specularIntensity: 1,
  });
}
function wireMat(op = 0.5) { return new THREE.MeshBasicMaterial({ color: 0x8fdcff, wireframe: true, transparent: true, opacity: op, depthWrite: false }); }
function blockMat(opts = {}) {
  if (VAR.block === 'ice') return iceMat(true);
  if (VAR.block === 'wire') return wireMat(0.4);
  return stoneMat(VAR.block, { space: VAR.render === 'voxel' ? 'voxel' : 'world', flat: VAR.flat, ...opts });
}

// ---------- helpers ----------
function canvasTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function bgGradient(inner, outer) {
  const c = document.createElement('canvas'); c.width = 600; c.height = 750;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(300, 315, 20, 300, 315, 585);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 600, 750);
  if (VAR.render === 'wire') { // blueprint grid
    g.strokeStyle = 'rgba(160,220,255,0.12)'; g.lineWidth = 1;
    for (let x = 0; x <= 600; x += 25) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, 750); g.stroke(); }
    for (let y = 0; y <= 750; y += 25) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(600, y + .5); g.stroke(); }
  }
  return canvasTex(c);
}
function plaqueTex(brass) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  if (brass) {
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#e9c46a'); gr.addColorStop(0.5, '#b8873a'); gr.addColorStop(1, '#8a6228');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#5b3d14'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112);
    g.fillStyle = '#3b260c';
  } else g.fillStyle = 'rgba(40,36,32,0.75)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 46px Georgia, "Times New Roman", serif'; g.fillText('A · McGREEVY', 256, 56);
  g.font = 'italic 24px Georgia, serif'; g.fillText('MMXXVI', 256, 98);
  return canvasTex(c);
}

// value noise for the carving field (JS side)
// integer hash on the lattice (much cheaper than a sin hash; this runs millions of times while the block is built)
function hh(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const a = lerp(hh(xi, yi, zi), hh(xi + 1, yi, zi), xf), b = lerp(hh(xi, yi + 1, zi), hh(xi + 1, yi + 1, zi), xf);
  const c = lerp(hh(xi, yi, zi + 1), hh(xi + 1, yi, zi + 1), xf), d = lerp(hh(xi, yi + 1, zi + 1), hh(xi + 1, yi + 1, zi + 1), xf);
  return lerp(lerp(a, b, yf), lerp(c, d, yf), zf);
}

// ---------- bust clipping (same planes as Scan FX) ----------
const SHOULDER = { a: 1.25, xr: 0.13, xl: -0.13 };
function plane(nx, ny, nz, c) { const p = new THREE.Plane(new THREE.Vector3(nx, ny, nz), c); const l = p.normal.length(); p.normal.divideScalar(l); p.constant /= l; return p; }
const bustPlanes = [
  plane(0, 1, 0, -CUT),
  plane(-SHOULDER.a, 1, 0, SHOULDER.a * SHOULDER.xr - CUT),
  plane(SHOULDER.a, 1, 0, -SHOULDER.a * SHOULDER.xl - CUT),
];
const inBust = (x, y, z) => bustPlanes.every(p => p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant >= 0);
const shoulderPlanes = [...bustPlanes, plane(0, -1, 0, NECK)];
const headBase = plane(0, 1, 0, -NECK);
const headPlane = headBase.clone();

// ---------- particles (dust, sparks, grains) ----------
class Particles {
  constructor(cap, additive) {
    this.cap = cap; this.i = 0;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap).fill(1);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap); this.grow = new Float32Array(cap); this.a0 = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.uScale = { value: 500 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale, uHard: { value: additive ? 0.0 : 1.0 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 pcol; varying float vA; varying vec3 vC; uniform float uScale;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
          gl_PointSize = max(1.0, size*uScale/(-mv.z)); vA = alpha; vC = pcol; }`,
      fragmentShader: `varying float vA; varying vec3 vC; uniform float uHard;
        void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = mix(pow(max(0.,1.0-d),1.5), 1.0-smoothstep(0.6,1.0,d), 0.0) * vA;
          if(a<0.004) discard; gl_FragColor = vec4(vC, a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, v, color, size, life, { grav = 0, drag = 1, grow = 0, alpha = 1 } = {}) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.a0[i] = alpha;
  }
  update(dt) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < FLOOR) { this.pos[i * 3 + 1] = FLOOR; this.vel[i * 3 + 1] *= -0.2; }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 12);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = a.pcol.needsUpdate = true;
  }
}

// ---------- chips (instanced rigid bits) ----------
class Chips {
  constructor(cap, geo, mat) {
    this.cap = cap; this.i = 0;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    this.p = new Float32Array(cap * 3); this.v = new Float32Array(cap * 3); this.r = new Float32Array(cap * 3); this.w = new Float32Array(cap * 3);
    this.s = new Float32Array(cap); this.state = new Uint8Array(cap); // 0 dead, 1 flying, 2 resting
    this.o = new THREE.Object3D();
    for (let i = 0; i < cap; i++) { this.o.scale.setScalar(0); this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix); }
    scene.add(this.mesh);
  }
  emit(p, v, s) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.p.set([p.x, p.y, p.z], i * 3); this.v.set([v.x, v.y, v.z], i * 3);
    this.r.set([rnd() * 6, rnd() * 6, rnd() * 6], i * 3); this.w.set([(rnd() - .5) * 30, (rnd() - .5) * 30, (rnd() - .5) * 30], i * 3);
    this.s[i] = s; this.state[i] = 1;
  }
  update(dt) {
    const o = this.o;
    for (let i = 0; i < this.cap; i++) {
      if (!this.state[i]) continue;
      const j = i * 3, s = this.s[i];
      if (this.state[i] === 1) {
        this.v[j + 1] -= 9.8 * dt;
        for (let k = 0; k < 3; k++) { this.p[j + k] += this.v[j + k] * dt; this.r[j + k] += this.w[j + k] * dt; }
        const x = this.p[j], z = this.p[j + 2];
        let ground = FLOOR;
        if (Math.abs(x) < PLINTH.w / 2 && Math.abs(z) < PLINTH.d / 2) ground = PLINTH.top;
        if (BASE && Math.abs(x - BOX.cx) < BOX.hx && Math.abs(z - BOX.cz) < BOX.hz) ground = Math.max(ground, CUT + BASE_H);
        if (this.p[j + 1] - s < ground && this.v[j + 1] < 0 && this.p[j + 1] > ground - 0.06) {
          this.p[j + 1] = ground + s * 0.6;
          this.v[j + 1] *= -0.28; this.v[j] *= 0.55; this.v[j + 2] *= 0.55;
          for (let k = 0; k < 3; k++) this.w[j + k] *= 0.5;
          if (Math.abs(this.v[j + 1]) < 0.35) this.state[i] = 2;
        } else if (this.p[j + 1] < FLOOR - 0.06) this.state[i] = 0;
      }
      o.position.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      o.rotation.set(this.r[j], this.r[j + 1], this.r[j + 2]);
      o.scale.setScalar(this.state[i] ? s : 0);
      o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
function chipGeo() {
  if (VAR.render === 'voxel') return new THREE.BoxGeometry(1.6, 1.6, 1.6);
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) { // jitter shared corners the same way so chips stay closed
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join();
    if (!seen.has(k)) seen.set(k, 0.55 + rnd() * 0.75);
    const f = seen.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- sound (tiny WebAudio synth) ----------
let ac = null, noiseBuf = null;
function audio() {
  if (!soundOn) return null;
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { soundOn = false; return null; }
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function noise(a, t, dur, type, freq, q, gain) {
  const s = a.createBufferSource(); s.buffer = noiseBuf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tone(a, t, dur, type, freq, gain, glide = 1) {
  const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
function sfx(kind, power = 1) {
  const a = audio(); if (!a) return; const t = a.currentTime + 0.005, j = 0.9 + Math.random() * 0.2;
  const P = power;
  switch (kind) {
    case 'stone': noise(a, t, 0.12, 'bandpass', 2600 * j, 1.1, 0.5 * P); tone(a, t, 0.16, 'triangle', 1850 * j, 0.12 * P, 0.97); tone(a, t, 0.08, 'sine', 140, 0.35 * P, 0.6); break;
    case 'sand': noise(a, t, 0.35, 'lowpass', 900 * j, 0.7, 0.45 * P); noise(a, t + 0.05, 0.5, 'bandpass', 3000, 0.6, 0.06 * P); break;
    case 'plaster': noise(a, t, 0.1, 'bandpass', 1300 * j, 0.9, 0.55 * P); tone(a, t, 0.07, 'sine', 180, 0.3 * P, 0.6); noise(a, t + 0.02, 0.4, 'lowpass', 600, 0.5, 0.12 * P); break;
    case 'ice': noise(a, t, 0.09, 'highpass', 4200 * j, 0.7, 0.35 * P); tone(a, t, 0.35, 'sine', 3150 * j, 0.08 * P, 1.01); tone(a, t + 0.02, 0.28, 'sine', 4720 * j, 0.05 * P); break;
    case 'magic': noise(a, t, 0.1, 'bandpass', 2400 * j, 1, 0.3 * P); tone(a, t, 0.8, 'sine', 660 * j, 0.08 * P, 1.5); tone(a, t + 0.03, 0.9, 'sine', 990 * j, 0.05 * P, 1.5); break;
    case 'coin': tone(a, t, 0.09, 'square', 1320, 0.08 * P); tone(a, t + 0.09, 0.35, 'square', 1760, 0.07 * P); break;
    case 'hop': tone(a, t, 0.12, 'sine', 300, 0.25 * P, 1.8); break;
    case 'blip': tone(a, t, 0.07, 'square', 520 * j, 0.06 * P, 1.6); tone(a, t + 0.05, 0.06, 'square', 780 * j, 0.04 * P, 1.4); break;
    case 'crack': noise(a, t, 0.5, 'highpass', 1800, 0.5, 0.5); noise(a, t, 0.25, 'bandpass', 700, 1.2, 0.5); tone(a, t, 0.2, 'sine', 95, 0.5, 0.5); break;
    case 'thud': tone(a, t, 0.35, 'sine', 90 * j, 0.6 * P, 0.45); noise(a, t, 0.18, 'lowpass', 700, 0.7, 0.4 * P); break;
    case 'beat': tone(a, t, 0.2, 'sine', 64, 0.9 * P, 0.5); noise(a, t, 0.06, 'lowpass', 260, 0.7, 0.5 * P); break;
    case 'pins': for (let i = 0; i < 7; i++) { noise(a, t + i * 0.025 + Math.random() * 0.02, 0.07, 'bandpass', 1800 + Math.random() * 1600, 2, 0.35 * P); tone(a, t + i * 0.03, 0.05, 'triangle', 900 + Math.random() * 600, 0.08 * P); } break;
    case 'roll': noise(a, t, 1.0, 'lowpass', 220, 0.8, 0.5 * P); break;
    case 'plink': tone(a, t, 0.09, 'sine', 1500 + Math.random() * 900, 0.5 * P, 0.98); break;
    case 'hat': noise(a, t, 0.035, 'highpass', 7000, 0.7, P); break;
    case 'reveal': tone(a, t, 1.6, 'sine', 523, 0.06, 1); tone(a, t + 0.08, 1.6, 'sine', 659, 0.05, 1); tone(a, t + 0.16, 1.8, 'sine', 784, 0.05, 1); break;
  }
}

// ---------- globals filled in setup ----------
let FLOOR = CUT - 0.257;
const PLINTH = { w: 0.44, d: 0.34, top: CUT + 0.004 };
const BOX = { cx: 0, cz: 0, hx: 0.2, hz: 0.15, y0: CUT, y1: 1.85 };
const BASE_H = 0.07;
let N, N2, N3, half, S, C, gx, gy, gz, cell;
let D, BOXF, T, F, PREV, NZ, BASEF, Dmax = 0.3;
let mc = null, vox = null, chips, dust, sparks, bust, shoulders, headG, headMesh, controls;
let state = 'loading', strikes = 0, shake = 0, comHead, bustCenter;
const fall = {};
let BLOOM = null, beatT = 0, beatN = 0, floorMat, floorMesh, Y_ARC = -4, ARC = null; const GL = { list: [] };
const LAY = { k: 1 }; // 1: statue beside (or under) the title, 0: centred
const CR = { t: 0, c: null, lines: null, decal: null, ctx: null, tex: null, hole: null, shards: [] };

// ---------- setup ----------
const step = t => new Promise(r => { if (msg) msg.textContent = t; setTimeout(r, 30); }); // a beat for the caption to paint (setTimeout, so a background tab doesn't stall)
let GEO = null;
// yield to the browser between slices: a MessageChannel task (timers get throttled to ~1/s in background tabs, which would stall the prep)
const YC = new MessageChannel(), yq = []; YC.port1.onmessage = () => yq.shift()?.();
const pause = () => new Promise(r => { yq.push(r); YC.port2.postMessage(0); });
let lastYield = 0; async function breathe() { if (performance.now() - lastYield > 12) { await pause(); lastYield = performance.now(); } } // let a frame through
function buildArc() { if (!ARC) ARC = buildArcade(THREE, scene, Y_ARC, { games: ['bowl', 'pinball', 'plinko'], sound: (k, p) => { if (ac && (state === 'arcade' || state === 'going')) sfx(k, p); } }); }
// the heavy part: measure the face and rough out the block, in slices so the gallery keeps running; then drop the block in
async function prepBlock() {
  if (msg) msg.textContent = 'quarrying the marble…';
  await buildDistance(GEO); await pause();
  buildArc(); await pause();
  await buildFields();
  // the block (made once the fields exist)
  if (VAR.render === 'voxel') {
    const cap = Math.ceil(N / 2) ** 3;
    vox = new THREE.InstancedMesh(new THREE.BoxGeometry(cell * 2 * 0.985, cell * 2 * 0.985, cell * 2 * 0.985), blockMat(), cap);
    vox.castShadow = vox.receiveShadow = true; vox.frustumCulled = false;
    scene.add(vox);
  } else {
    mc = new MarchingCubes(N, blockMat(), false, false, 400000);
    mc.isolation = 0; mc.position.copy(C); mc.scale.setScalar(S / 2);
    mc.castShadow = VAR.render !== 'wire'; mc.receiveShadow = true; mc.frustumCulled = false;
    if (VAR.render === 'wire') mc.add(new THREE.Mesh(mc.geometry, new THREE.MeshBasicMaterial({ color: 0x2b7fd0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })));
    scene.add(mc);
  }
  remesh();

  dropBlock();
}
async function setup() {
  const [gltf, satin] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL),
    VN === 'carrara' ? loadCarraraSatin(MODEL) : null,
  ]);
  const { geo, map } = bakedGeo(gltf.scene);

  // bust bounds and head centre
  const P = geo.attributes.position.array;
  const bb = new THREE.Box3(); const hc = new THREE.Vector3(); let hn = 0; const bc = new THREE.Vector3(); let bn = 0;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (!inBust(x, y, z)) continue;
    bb.expandByPoint(new THREE.Vector3(x, y, z)); bc.x += x; bc.y += y; bc.z += z; bn++;
    if (y > NECK) { hc.x += x; hc.y += y; hc.z += z; hn++; }
  }
  comHead = hc.divideScalar(hn); bustCenter = bc.divideScalar(bn);
  const m = 0.03;
  BOX.cx = (bb.min.x + bb.max.x) / 2; BOX.cz = (bb.min.z + bb.max.z) / 2;
  BOX.hx = (bb.max.x - bb.min.x) / 2 + m; BOX.hz = (bb.max.z - bb.min.z) / 2 + m;
  BOX.y0 = CUT; BOX.y1 = bb.max.y + 0.035;
  PLINTH.w = Math.max(0.44, BOX.hx * 2 + 0.05); PLINTH.d = Math.max(0.34, BOX.hz * 2 + 0.05);

  // carving grid: a cube of N^3 cells around the block
  N = RES; N2 = N * N; N3 = N2 * N; half = N / 2;
  S = Math.max(BOX.hx * 2, BOX.y1 - BOX.y0, BOX.hz * 2) * (N / (N - 7));
  C = new THREE.Vector3(BOX.cx, (BOX.y0 + BOX.y1) / 2, BOX.cz);
  cell = S / N;
  gx = new Float32Array(N); gy = new Float32Array(N); gz = new Float32Array(N);
  for (let i = 0; i < N; i++) { const f = (i - half) / half * S / 2; gx[i] = C.x + f; gy[i] = C.y + f; gz[i] = C.z + f; }

  GEO = geo;

  // scene
  scene.background = bgGradient(VAR.bg[0], VAR.bg[1]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = VAR.env ?? 0.22;
  const key = new THREE.DirectionalLight(0xfff1e0, VAR.render === 'wire' ? 0.5 : 3.4);
  key.position.set(-2.0, CUT + 2.4, 1.0); key.target.position.set(0, CUT, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
  Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 8 });
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4); rim.position.set(2, CUT + 1, -2.2); scene.add(rim);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.15); scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xffe6cc, 0.35); fill.position.set(2.2, CUT + 0.4, 1.8); scene.add(fill);
  GL.list = [[key, 3.4], [rim, 1.4], [hemi, 0.15], [fill, 0.35]];
  // the gallery floor: polished dark stone that fades into the dark (it cracks and gives way later)
  floorMat = stoneMat('onyx', { space: 'world', scale: 0.5 }); floorMat.color.setScalar(0.32);
  floorMesh = new THREE.Mesh(floorGeo(null), floorMat); floorMesh.position.y = FLOOR; floorMesh.receiveShadow = true; scene.add(floorMesh);
  scene.fog = new THREE.Fog(0x0e0c0a, 1.9, 4.6);

  Y_ARC = FLOOR - 4.6;
  scene.add(makePlinth());

  // the bust (whole until it breaks), plus the two halves it breaks into
  const DETAIL = +(Q.get('detail') ?? 0.7);
  const headMatOpts = { satin, map: satin ? null : map, detail: VAR.head === 'holo' ? 0 : VAR.head === 'gold' ? DETAIL * 0.7 : DETAIL, caps: true };
  bust = new THREE.Mesh(geo, stoneMat(VAR.head, { ...headMatOpts, clip: bustPlanes }));
  shoulders = new THREE.Mesh(geo, stoneMat(VAR.head, { ...headMatOpts, clip: shoulderPlanes }));
  headMesh = new THREE.Mesh(geo, stoneMat(VAR.head, { ...headMatOpts, clip: [headPlane] }));
  headMesh.position.copy(comHead).multiplyScalar(-1);
  headG = new THREE.Group(); headG.position.copy(comHead); headG.add(headMesh);
  for (const o of [bust, shoulders, headMesh]) { o.castShadow = o.receiveShadow = true; }
  shoulders.visible = headG.visible = bust.visible = false; // the statue appears with the block
  scene.add(bust, shoulders, headG);

  // debris
  const cm = VAR.block === 'ice' ? iceMat(true) : VAR.block === 'wire' ? wireMat(0.8) : stoneMat(VAR.block, { space: 'object', flat: true, scale: 3 });
  chips = new Chips(VAR.render === 'voxel' ? 900 : 500, chipGeo(), cm);
  if (VAR.render === 'voxel') chips.mesh.material = stoneMat('voxel', { space: 'voxel' });
  dust = new Particles(2600, false);
  sparks = new Particles(900, true);

  {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    BLOOM = new UnrealBloomPass(new THREE.Vector2(512, 512), 0, 0.5, 1.75); composer.addPass(BLOOM);
    { const set = BLOOM.setSize.bind(BLOOM); BLOOM.setSize = (w, h) => set(Math.max(1, w / 2), Math.max(1, h / 2)); } // half-res glow
    composer.addPass(new OutputPass());
  }

  // camera + drag-to-turn
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.55; controls.maxPolarAngle = 1.75; controls.minDistance = 0.8; controls.maxDistance = 4;
  controls.rotateSpeed = 0.6;
  frameCamera();
  addEventListener('resize', resize); resize();
  bindInput();
}

function bakedGeo(root) {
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

// unsigned distance from every grid cell to the bust surface (sampled), via a two-pass vector propagation
async function buildDistance(geo) {
  const P = geo.attributes.position.array, I = geo.index.array;
  const nt = I.length / 3;
  const tris = [], area = [];
  let tot = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < nt; t++) {
    a.fromArray(P, I[t * 3] * 3); b.fromArray(P, I[t * 3 + 1] * 3); c.fromArray(P, I[t * 3 + 2] * 3);
    const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
    if (!inBust(cx, cy, cz)) continue;
    tot += b.sub(a).cross(c.sub(a)).length() / 2; tris.push(t); area.push(tot);
  }
  const ns = 90000, seeds = new Float32Array(ns * 3);
  for (let i = 0; i < ns; i++) {
    const r = rnd() * tot; let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mI = (lo + hi) >> 1; if (area[mI] < r) lo = mI + 1; else hi = mI; }
    const t = tris[lo]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    for (let k = 0; k < 3; k++) seeds[i * 3 + k] = P[I[t * 3] * 3 + k] * w + P[I[t * 3 + 1] * 3 + k] * u + P[I[t * 3 + 2] * 3 + k] * v;
  }
  const near = new Int32Array(N3).fill(-1), d2 = new Float32Array(N3).fill(1e9);
  const toI = (v, o) => Math.round((v - o) / (S / 2) * half + half);
  for (let s = 0; s < ns; s++) {
    const x = seeds[s * 3], y = seeds[s * 3 + 1], z = seeds[s * 3 + 2];
    const ix = toI(x, C.x), iy = toI(y, C.y), iz = toI(z, C.z);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= N || iy >= N || iz >= N) continue;
    const q = ix + iy * N + iz * N2;
    const dd = (gx[ix] - x) ** 2 + (gy[iy] - y) ** 2 + (gz[iz] - z) ** 2;
    if (dd < d2[q]) { d2[q] = dd; near[q] = s; }
  }
  const fwd = [[-1, 0, 0], [0, -1, 0], [0, 0, -1], [-1, -1, 0], [1, -1, 0], [-1, 0, -1], [1, 0, -1], [0, -1, -1], [0, 1, -1], [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1]];
  const SX = new Float32Array(ns), SY = new Float32Array(ns), SZ = new Float32Array(ns); for (let i = 0; i < ns; i++) { SX[i] = seeds[i * 3]; SY[i] = seeds[i * 3 + 1]; SZ[i] = seeds[i * 3 + 2]; }
  const pass = async sign => {
    const OX = new Int32Array(13), OY = new Int32Array(13), OZ = new Int32Array(13), OD = new Int32Array(13);
    fwd.forEach(([dx, dy, dz], k) => { OX[k] = dx * sign; OY[k] = dy * sign; OZ[k] = dz * sign; OD[k] = OX[k] + OY[k] * N + OZ[k] * N2; });
    for (let zz = 0; zz < N; zz++) {
      await breathe();
      const z = sign > 0 ? zz : N - 1 - zz, pz = gz[z];
      for (let yy = 0; yy < N; yy++) {
        const y = sign > 0 ? yy : N - 1 - yy, py = gy[y];
        for (let xx = 0; xx < N; xx++) {
          const x = sign > 0 ? xx : N - 1 - xx, px = gx[x], q = x + y * N + z * N2;
          let best = d2[q], bs = near[q];
          for (let k = 0; k < 13; k++) {
            const nx = x + OX[k], ny = y + OY[k], nz = z + OZ[k];
            if (nx < 0 || ny < 0 || nz < 0 || nx >= N || ny >= N || nz >= N) continue;
            const s = near[q + OD[k]];
            if (s < 0 || s === bs) continue;
            const ex = px - SX[s], ey = py - SY[s], ez = pz - SZ[s], dd = ex * ex + ey * ey + ez * ez;
            if (dd < best) { best = dd; bs = s; }
          }
          d2[q] = best; near[q] = bs;
        }
      }
    }
  };
  await pass(1); await pass(-1);
  D = new Float32Array(N3);
  for (let q = 0; q < N3; q++) D[q] = Math.sqrt(d2[q]);
}

async function buildFields() {
  BOXF = new Float32Array(N3); T = new Float32Array(N3).fill(10); F = new Float32Array(N3); PREV = new Float32Array(N3);
  NZ = new Float32Array(N3); BASEF = new Float32Array(N3).fill(-1);
  const baseN = new Float32Array(N2); if (BASE) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) baseN[x + z * N] = CUT + BASE_H + (vnoise(gx[x] * 18, 3, gz[z] * 18) - 0.5) * 0.03;
  for (let z = 0; z < N; z++) { await breathe(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = x + y * N + z * N2, px = gx[x], py = gy[y], pz = gz[z];
    let sides = Math.min(BOX.hx - Math.abs(px - BOX.cx), BOX.hz - Math.abs(pz - BOX.cz), BOX.y1 - py);
    if (Math.abs(sides) < 0.006) sides += (vnoise(px * 70, py * 70, pz * 70) - 0.5) * 0.003 + (vnoise(px * 9, py * 9, pz * 9) - 0.5) * 0.004; // quarried faces, not machined
    BOXF[q] = Math.min(sides, py - BOX.y0);
    NZ[q] = vnoise(px * 22 + 5, py * 22, pz * 22);
    if (BASE) BASEF[q] = Math.min(BOXF[q], baseN[x + z * N] - py);
    if (BOXF[q] > 0 && D[q] > Dmax) Dmax = D[q];
  } }
  recompute();
}
function recompute() {
  for (let q = 0; q < N3; q++) F[q] = Math.max(Math.min(BOXF[q], T[q] - D[q]), BASEF[q]);
}
function remesh() {
  if (mc) {
    mc.field.set(F); mc.normal_cache.fill(0); mc.update();
  } else if (vox) {
    const o = new THREE.Object3D(); let n = 0;
    const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < N && y < N && z < N && F[x + y * N + z * N2] > 0;
    for (let z = 1; z < N - 1; z += 2) for (let y = 1; y < N - 1; y += 2) for (let x = 1; x < N - 1; x += 2) {
      if (!solid(x, y, z)) continue;
      if (solid(x + 2, y, z) && solid(x - 2, y, z) && solid(x, y + 2, z) && solid(x, y - 2, z) && solid(x, y, z + 2) && solid(x, y, z - 2)) continue;
      o.position.set(gx[x] + cell / 2, gy[y] + cell / 2, gz[z] + cell / 2); o.updateMatrix();
      vox.setMatrixAt(n++, o.matrix);
    }
    vox.count = n; vox.instanceMatrix.needsUpdate = true;
  }
}

function makePlinth() {
  const g = new THREE.Group();
  const wire = VAR.plinth === 'wire';
  const mat = wire ? null : stoneMat(VAR.plinth, { space: 'object', scale: 1.7 });
  const sx = PLINTH.w / 0.44, sz = PLINTH.d / 0.34;
  const parts = [
    [new THREE.BoxGeometry(0.44 * sx, 0.045, 0.34 * sz), CUT - 0.0225 + 0.004],
    [new THREE.BoxGeometry(0.40 * sx, 0.012, 0.30 * sz), CUT - 0.051],
    [new THREE.CylinderGeometry(0.085 * sx, 0.11 * sx, 0.13, 64), CUT - 0.057 - 0.065],
    [new THREE.BoxGeometry(0.30 * sx, 0.07, 0.26 * sz), CUT - 0.187 - 0.035],
  ];
  for (const [geo, y] of parts) {
    const m = wire ? new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), new THREE.LineBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.7 }))
      : new THREE.Mesh(geo, mat);
    m.position.set(BOX.cx * 0, y, 0); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  if (!wire) {
    const brass = ['nero', 'gold', 'magic', 'ice'].includes(VN);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), brass
      ? new THREE.MeshStandardMaterial({ map: plaqueTex(true), metalness: 0.85, roughness: 0.35 })
      : new THREE.MeshStandardMaterial({ map: plaqueTex(false), transparent: true, roughness: 0.9 }));
    p.position.set(0, CUT - 0.222, 0.13 * sz + 0.0005); g.add(p);
  }
  return g;
}

// ---------- camera ----------
let homeTarget = new THREE.Vector3(), homeDist = 2;
const isWide = () => innerWidth / Math.max(1, innerHeight) > 1.1;
function applyOffset() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), k = LAY.k;
  if (isWide()) camera.setViewOffset(w, h, -w * 0.21 * k, 0, w, h); else camera.setViewOffset(w, h, 0, -h * 0.15 * k, w, h);
}
function frameCamera() {
  const y0 = FLOOR - 0.02, y1 = BOX.y1 + 0.06, wide = isWide();
  homeTarget.set(0, (y0 + y1) / 2, 0);
  const asp = Math.max(1, innerWidth) / Math.max(1, innerHeight);
  const halfH = (y1 - y0) / 2 * (wide ? 1.32 : 1.6), halfW = 0.42;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  homeDist = Math.max(halfH / t, halfW / (t * (wide ? asp * 0.52 : asp)));
  controls.target.copy(homeTarget);
  camera.position.set(0, homeTarget.y + homeDist * 0.12, homeDist);
  controls.update();
}
function resize(e) {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); applyOffset();
  if (composer) composer.setSize(w, h);
  const px = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  if (dust) { dust.uScale.value = px; sparks.uScale.value = px; }
  if (state === 'carving' && e !== 'dpr') frameCamera(); // a resolution change keeps your view
}

// ---------- picking ----------
const ray = new THREE.Raycaster();
function sampleF(p) {
  const ix = Math.round((p.x - C.x) / (S / 2) * half + half), iy = Math.round((p.y - C.y) / (S / 2) * half + half), iz = Math.round((p.z - C.z) / (S / 2) * half + half);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= N || iy >= N || iz >= N) return -1;
  return F[ix + iy * N + iz * N2];
}
function sampleD(p) {
  const ix = Math.round((p.x - C.x) / (S / 2) * half + half), iy = Math.round((p.y - C.y) / (S / 2) * half + half), iz = Math.round((p.z - C.z) / (S / 2) * half + half);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= N || iy >= N || iz >= N) return 0;
  return D[ix + iy * N + iz * N2];
}
function pick(ndc) {
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  // march the carving field
  let blockT = Infinity;
  const box = new THREE.Box3(new THREE.Vector3(C.x - S / 2, C.y - S / 2, C.z - S / 2), new THREE.Vector3(C.x + S / 2, C.y + S / 2, C.z + S / 2));
  const enter = new THREE.Vector3();
  if (ray.ray.intersectBox(box, enter)) {
    const t0 = enter.distanceTo(o), step = cell * 0.5, p = new THREE.Vector3();
    for (let t = t0; t < t0 + S * 1.8; t += step) {
      p.copy(d).multiplyScalar(t).add(o);
      if (sampleF(p) > 0) { blockT = t; break; }
    }
  }
  // the carved figure itself
  const hit = ray.intersectObject(bust, false).find(h => inBust(h.point.x, h.point.y, h.point.z));
  const bustT = hit ? hit.distance : Infinity;
  if (blockT === Infinity && bustT === Infinity) return null;
  if (blockT <= bustT) return { p: d.clone().multiplyScalar(blockT).add(o), block: true };
  return { p: hit.point.clone(), block: false, bust: true };
}

// ---------- carving ----------
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const DUST = new THREE.Color(VAR.dust || '#ffffff'), SPARK = new THREE.Color(VAR.sparks || '#ffffff');
function strike(hit) {
  strikes++;
  const k = strikes / STRIKES, last = strikes >= STRIKES;
  PREV.set(F);
  if (last) T.fill(-1);
  else {
    const rho = lerp(0.12, 0.05, k), keep = lerp(0.5, 0.3, k), dh = sampleD(hit);
    const seed = rnd() * 50;
    const r = Math.ceil(rho * 1.5 / cell);
    const cx = Math.round((hit.x - C.x) / (S / 2) * half + half), cy = Math.round((hit.y - C.y) / (S / 2) * half + half), cz = Math.round((hit.z - C.z) / (S / 2) * half + half);
    for (let z = Math.max(0, cz - r); z < Math.min(N, cz + r + 1); z++)
      for (let y = Math.max(0, cy - r); y < Math.min(N, cy + r + 1); y++)
        for (let x = Math.max(0, cx - r); x < Math.min(N, cx + r + 1); x++) {
          const r2 = (gx[x] - hit.x) ** 2 + (gy[y] - hit.y) ** 2 + (gz[z] - hit.z) ** 2;
          if (r2 > (rho * 1.5) ** 2) continue;
          const jag = (vnoise(gx[x] * 55 + seed, gy[y] * 55, gz[z] * 55) - 0.5) * 0.35 * rho;
          const tc = dh * keep + r2 / rho * 1.1 + jag;
          const q = x + y * N + z * N2;
          if (tc < T[q]) T[q] = tc;
        }
    // roughing out: the whole block creeps in toward the figure, so it is finished in STRIKES clicks wherever you hit
    const skin = 0.008;
    const tg = skin + (Dmax - skin) * (1 - smooth(0.12, 1, strikes / (STRIKES - 1)));
    if (tg < Dmax) for (let q = 0; q < N3; q++) { const v = tg * (0.8 + 0.4 * NZ[q]); if (v < T[q]) T[q] = v; }
  }
  recompute();
  // where did stone go? sample removed cells near the hit (chips) and elsewhere (a few)
  const nearR2 = (0.06 + 0.1 * (1 - k)) ** 2;
  const nearRes = [], farRes = [], NK = last ? 220 : Math.round(55 * (VAR.chipN ?? 1)), FK = last ? 0 : 14;
  let nn = 0, fn = 0;
  for (let z = 1; z < N - 1; z++) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const q = x + y * N + z * N2;
    if (!(PREV[q] > 0 && F[q] <= 0)) continue;
    const r2 = last ? 0 : (gx[x] - hit.x) ** 2 + (gy[y] - hit.y) ** 2 + (gz[z] - hit.z) ** 2;
    if (r2 < nearR2) { nn++; if (nearRes.length < NK) nearRes.push(q); else { const j = Math.floor(rnd() * nn); if (j < NK) nearRes[j] = q; } }
    else { fn++; if (farRes.length < FK) farRes.push(q); else { const j = Math.floor(rnd() * fn); if (j < FK) farRes[j] = q; } }
  }
  remesh();
  effects(hit, nearRes, farRes, last, k);
  updateHud();
  if (last) {
    state = 'revealed'; hint('');
    setTimeout(() => sfx('reveal'), 250);
    if (END === 'last') setTimeout(knock, 1100);
    else { const n = strikes; setTimeout(() => { if (state === 'revealed' && strikes === n) hint('tap the head'); }, 3200); }
  }
}
const DROP = { y: 0, v: 0, on: false };
function dropBlock() {
  state = 'dropping-in'; DROP.on = true; DROP.y = 1.5; DROP.v = 0; DROP.hits = 0; if (mc) mc.position.y = C.y + DROP.y;
}
function updateDropIn(dt) {
  if (!DROP.on) return;
  DROP.v -= 9.8 * dt; DROP.y += DROP.v * dt;
  if (DROP.y <= 0) {
    DROP.y = 0;
    if (DROP.v < -1) { const pw = Math.min(1.4, -DROP.v / 4); DROP.hits++; shake = Math.max(shake, 0.02 * pw); sfx('thud', pw); landDust(pw); DROP.v = -DROP.v * 0.18; }
    else { DROP.on = false; DROP.v = 0; state = 'carving'; bust.visible = true; document.body.classList.add('loaded'); setTimeout(() => $('ph')?.remove(), 1000); }
  }
  if (mc) mc.position.y = C.y + DROP.y;
}
function landDust(pw) {
  const y = CUT + 0.01;
  for (let i = 0; i < 90 * pw; i++) {
    const side = Math.floor(rnd() * 4), u = rnd() * 2 - 1, x = side < 2 ? BOX.cx + u * BOX.hx : BOX.cx + (side === 2 ? -1 : 1) * BOX.hx, z = side < 2 ? BOX.cz + (side === 0 ? -1 : 1) * BOX.hz : BOX.cz + u * BOX.hz;
    tmp.set(x, y, z); tmp2.set((x - BOX.cx) * 3 + (rnd() - .5) * 0.3, 0.05 + rnd() * 0.25, (z - BOX.cz) * 3 + (rnd() - .5) * 0.3);
    dust.emit(tmp, tmp2, DUST, 0.012 + rnd() * 0.02, 1.2 + rnd() * 1.4, { grav: 0.04, drag: 2.4, grow: 0.025, alpha: 0.45 });
    if (i % 6 === 0) chips.emit(tmp, tmp2.clone().multiplyScalar(1.6).setY(0.5 + rnd() * 0.6), 0.003 + rnd() * 0.006);
  }
}
function cellPos(q, out) { const x = q % N, y = Math.floor(q / N) % N, z = Math.floor(q / N2); return out.set(gx[x], gy[y], gz[z]); }
function effects(hit, nearRes, farRes, last, k) {
  sfx(VAR.sound, last ? 1.3 : 1);
  shake = Math.max(shake, last ? 0.012 : 0.005);
  const out = new THREE.Vector3();
  const chipS = VAR.render === 'voxel' ? cell * 0.62 : 0;
  for (const q of nearRes.concat(farRes)) {
    cellPos(q, tmp);
    out.copy(tmp).sub(bustCenter); out.y *= 0.4; out.normalize();
    const sp = (0.6 + rnd() * 1.4) * (last ? 0.8 : 1);
    tmp2.set(out.x * sp + (rnd() - .5) * 0.6, 0.8 + rnd() * 1.4, out.z * sp + (rnd() - .5) * 0.6 + 0.2);
    const s = chipS || (VAR.grains ? 0.002 + rnd() * 0.004 : (0.003 + rnd() * rnd() * 0.016) * lerp(1.3, 0.7, k));
    chips.emit(tmp, tmp2, s);
  }
  const nd = Math.round((last ? 140 : 50) * (VAR.dustN ?? 1));
  for (let i = 0; i < nd; i++) {
    if (last && nearRes.length) cellPos(nearRes[Math.floor(rnd() * nearRes.length)], tmp); else tmp.copy(hit);
    tmp.x += (rnd() - .5) * 0.02; tmp.y += (rnd() - .5) * 0.02; tmp.z += (rnd() - .5) * 0.02;
    out.copy(tmp).sub(bustCenter).normalize();
    tmp2.set(out.x * 0.4 + (rnd() - .5) * 0.5, 0.15 + rnd() * 0.4, out.z * 0.4 + (rnd() - .5) * 0.5);
    const c = DUST.clone().multiplyScalar(0.85 + rnd() * 0.3);
    dust.emit(tmp, tmp2, c, 0.006 + rnd() * 0.014, 0.9 + rnd() * 1.6, { grav: VAR.grains ? 1.2 : 0.06, drag: 2.2, grow: 0.018, alpha: last ? 0.28 : 0.4 });
  }
  if (VAR.grains) for (let i = 0; i < (last ? 400 : 120); i++) { // sand pours
    tmp.copy(hit); tmp.x += (rnd() - .5) * 0.05; tmp.z += (rnd() - .5) * 0.05;
    tmp2.set((rnd() - .5) * 0.3, rnd() * 0.3, (rnd() - .5) * 0.3 + 0.1);
    dust.emit(tmp, tmp2, DUST.clone().multiplyScalar(0.7 + rnd() * 0.4), 0.0035, 1.2 + rnd(), { grav: 6, drag: 0.4, alpha: 0.9 });
  }
  if (VAR.sparks) {
    const ns = Math.round((last ? 140 : 36) * (VAR.sparkN ?? 1));
    for (let i = 0; i < ns; i++) {
      tmp.copy(hit); out.copy(hit).sub(bustCenter).normalize();
      tmp2.set(out.x * 1.5 + (rnd() - .5) * 2.2, 0.6 + rnd() * 2.0, out.z * 1.5 + (rnd() - .5) * 2.2);
      sparks.emit(tmp, tmp2, SPARK.clone().multiplyScalar(1.5 + rnd() * 2), 0.003 + rnd() * 0.004, 0.25 + rnd() * 0.7, { grav: VN === 'magic' ? -0.3 : 5, drag: VN === 'magic' ? 1.5 : 0.6, alpha: 1 });
    }
  }
}

// ---------- the break ----------
function knock() {
  if (state === 'falling' || state === 'down') return;
  state = 'falling'; hint('');
  sfx('crack'); shake = 0.02;
  bust.visible = false; shoulders.visible = headG.visible = true;
  controls.enabled = false;
  const side = rnd() < 0.5 ? -1 : 1; // topple off to one side, a little toward you
  fall.dir = new THREE.Vector3(side * (0.8 + rnd() * 0.2), 0, 0.45 + rnd() * 0.2).normalize();
  fall.axis = new THREE.Vector3(0, 1, 0).cross(fall.dir).normalize();
  fall.pivot = new THREE.Vector3(comHead.x, NECK, comHead.z).addScaledVector(fall.dir, 0.05);
  fall.th = 0; fall.w = 1.5; fall.phase = 'tip'; fall.v = new THREE.Vector3(); fall.wv = new THREE.Vector3(); fall.hits = 0; fall.rest = 0;
  // crack ring at the neck
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    tmp.set(comHead.x + Math.cos(a) * 0.055, NECK, comHead.z + Math.sin(a) * 0.05);
    tmp2.set(Math.cos(a) * 0.4, 0.1 + rnd() * 0.3, Math.sin(a) * 0.4);
    dust.emit(tmp, tmp2, DUST, 0.01 + rnd() * 0.015, 1 + rnd() * 1.5, { grav: 0.05, drag: 2, grow: 0.02, alpha: 0.55 });
    if (i % 4 === 0) chips.emit(tmp, tmp2.clone().multiplyScalar(2.2).setY(0.6 + rnd()), 0.003 + rnd() * 0.006);
    if (VAR.sparks && i % 2 === 0) sparks.emit(tmp, tmp2.clone().multiplyScalar(3), SPARK.clone().multiplyScalar(2.5), 0.004, 0.5, { grav: 3, drag: 0.8 });
  }
}
const RH = 0.11, qtmp = new THREE.Quaternion();
function updateFall(dt) {
  if (fall.phase === 'tip') {
    fall.w += 16 * dt; fall.th += fall.w * dt; fall.t = (fall.t || 0) + dt;
    headG.quaternion.setFromAxisAngle(fall.axis, fall.th);
    headG.position.copy(comHead).sub(fall.pivot).applyQuaternion(headG.quaternion).add(fall.pivot);
    if (fall.th > 0.5) {
      fall.phase = 'free';
      fall.wv.copy(fall.axis).multiplyScalar(fall.w);
      fall.v.copy(fall.wv).cross(tmp.copy(headG.position).sub(fall.pivot)).addScaledVector(fall.dir, 0.55);
    }
  } else if (fall.phase === 'free') {
    fall.v.y -= 9.8 * dt;
    headG.position.addScaledVector(fall.v, dt);
    const wl = fall.wv.length();
    if (wl > 1e-4) { qtmp.setFromAxisAngle(tmp.copy(fall.wv).divideScalar(wl), wl * dt); headG.quaternion.premultiply(qtmp); }
    const p = headG.position;
    let ground = FLOOR;
    if (Math.abs(p.x) < PLINTH.w / 2 && Math.abs(p.z) < PLINTH.d / 2 && p.y > PLINTH.top) ground = PLINTH.top;
    if (p.y - RH < ground) {
      p.y = ground + RH;
      if (fall.v.y < -0.4) {
        const pw = Math.min(1.5, -fall.v.y / 3);
        if (ground === FLOOR && fall.hits === 0) impact(p, pw);
        else sfx('thud', pw * 0.6);
        fall.hits++;
      }
      fall.v.y = Math.abs(fall.v.y) * 0.3; fall.v.x *= 0.5; fall.v.z *= 0.5; fall.wv.multiplyScalar(0.65);
      if (ground === PLINTH.top) fall.v.addScaledVector(fall.dir, 0.6); // roll off the edge
      if (fall.v.length() < 0.3 || fall.hits > 8) { fall.phase = 'rest'; fall.rest = 0; }
    }
  } else if (fall.phase === 'rest') {
    fall.rest += dt;
    if (fall.rest > 0.9 && state === 'falling') startCrack();
    if (state === 'cracking') updateCrack(dt);
  } else if (fall.phase === 'drop') updateDrop(dt);
  headG.updateMatrixWorld(true);
  headPlane.copy(headBase).applyMatrix4(headMesh.matrixWorld);
  followCamera(dt);
}
const camT = new THREE.Vector3(), camP = new THREE.Vector3();
function followCamera(dt) {
  const f = 1 - Math.exp(-dt * 2.2), p = headG.position;
  if (state === 'arcade' || state === 'going') return;
  if (fall.phase === 'drop' || fall.phase === 'land') {
    // through the hole: follow the head down, then settle into the arcade view
    const k = smooth(FLOOR - 0.5, Y_ARC + 0.4, p.y);
    camT.copy(p).lerp(ARC.camLook, k);
    camP.copy(p).add(new THREE.Vector3(0.15, 0.9, 1.3)).lerp(ARC.camPos, k);
    const g = 1 - Math.exp(-dt * 3.2); controls.target.lerp(camT, g); camera.position.lerp(camP, g); camera.lookAt(controls.target); return;
  }
  camT.copy(p); camT.y = Math.max(camT.y, FLOOR + 0.12);
  controls.target.lerp(camT, f);
  camP.copy(camT).add(new THREE.Vector3(0.35 * fall.dir.x, state === 'cracking' ? 0.75 : 0.32, state === 'cracking' ? 1.15 : 0.9));
  camera.position.lerp(camP, f * 0.8);
  camera.lookAt(controls.target);
}

// ---------- the floor gives way ----------
function floorGeo(hole) {
  const sh = new THREE.Shape([[-5, -5], [5, -5], [5, 5], [-5, 5]].map(([x, z]) => new THREE.Vector2(x, -z)));
  if (hole) sh.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  return new THREE.ShapeGeometry(sh, 4).rotateX(-Math.PI / 2);
}
function genCracks() {
  const lines = [];
  const walk = (x, z, a, len, depth, delay) => {
    const pts = [[x, z]]; let L = 0;
    while (L < len) { a += (rnd() - 0.5) * 0.9; const st = 0.03 + rnd() * 0.04; x += Math.cos(a) * st; z += Math.sin(a) * st; L += st; pts.push([x, z]);
      if (depth < 2 && rnd() < 0.12) walk(x, z, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * (0.3 + rnd() * 0.3), depth + 1, delay + L / len * 0.5); }
    lines.push({ pts, len: L, delay, w: depth === 0 ? 2.6 : depth === 1 ? 1.6 : 1 });
  };
  const n = 9; for (let i = 0; i < n; i++) walk(0, 0, i / n * Math.PI * 2 + rnd() * 0.5, 0.45 + rnd() * 0.45, 0, rnd() * 0.25);
  return lines;
}
const DECAL = 1.9;
function drawCracks(k) {
  const c = CR.ctx, W = 1024; c.clearRect(0, 0, W, W); c.lineCap = c.lineJoin = 'round';
  const P = ([x, z]) => [(x / DECAL + 0.5) * W, (z / DECAL + 0.5) * W];
  for (const pass of [0, 1]) for (const L of CR.lines) {
    const u = Math.max(0, Math.min(1, (k - L.delay) / 0.75)); if (u <= 0) continue;
    c.strokeStyle = pass ? 'rgba(4,3,3,.95)' : 'rgba(235,228,216,.22)'; c.lineWidth = pass ? L.w : L.w + 1.4;
    c.beginPath(); let d = 0; const lim = u * L.len;
    for (let i = 0; i < L.pts.length; i++) { const [px, py] = P(L.pts[i]); if (i) { const q = L.pts[i - 1]; d += Math.hypot(L.pts[i][0] - q[0], L.pts[i][1] - q[1]); } if (d > lim) break; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.stroke();
  }
  CR.tex.needsUpdate = true;
}
function startCrack() {
  state = 'cracking'; CR.t = 0; CR.next = 0; document.body.classList.add('fallen');
  CR.c = new THREE.Vector3(headG.position.x, FLOOR, headG.position.z); CR.lines = genCracks();
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; CR.ctx = cv.getContext('2d'); CR.tex = new THREE.CanvasTexture(cv);
  CR.decal = new THREE.Mesh(new THREE.PlaneGeometry(DECAL, DECAL).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: CR.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  CR.decal.position.set(CR.c.x, FLOOR + 0.001, CR.c.z); scene.add(CR.decal);
}
function updateCrack(dt) {
  CR.t += dt; const k = CR.t / 1.9; drawCracks(k);
  if (CR.t > CR.next) { CR.next = CR.t + 0.22 + rnd() * 0.25; sfx('crack', 0.6); shake = Math.max(shake, 0.006 + k * 0.01); headG.position.y += 0.004; for (let i = 0; i < 10; i++) { const a = rnd() * 6.28, r = rnd() * 0.5 * k; tmp.set(CR.c.x + Math.cos(a) * r, FLOOR + 0.01, CR.c.z + Math.sin(a) * r); dust.emit(tmp, tmp2.set((rnd() - .5) * 0.2, 0.1 + rnd() * 0.2, (rnd() - .5) * 0.2), DUST, 0.01 + rnd() * 0.02, 1 + rnd(), { grav: 0.03, drag: 2.5, grow: 0.02, alpha: 0.4 }); } }
  if (CR.t > 2.1) breakFloor();
}
function breakFloor() {
  state = 'dropping'; fall.phase = 'drop'; fall.v.set(0, 0.4, 0); fall.wv.set((rnd() - .5) * 3, (rnd() - .5) * 2, (rnd() - .5) * 3); fall.hits = 0;
  sfx('crack', 1.3); sfx('thud', 1.2); shake = 0.035; ARC.lightsOn(); // (a shader rebuild hides under the shake)
  const n = 13, c = CR.c, hole = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + (rnd() - .5) * 0.3, r = 0.34 + rnd() * 0.16; hole.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]); }
  CR.hole = hole; openHole(hole, true);
  drawCracks(9); { const g = CR.ctx, W = 1024; g.globalCompositeOperation = 'destination-out'; g.beginPath(); hole.forEach(([x, z], i) => { const px = ((x - c.x) / DECAL + 0.5) * W, py = ((z - c.z) / DECAL + 0.5) * W; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over'; CR.tex.needsUpdate = true; }
  ARC.shift(c.x - LAND.x, c.z - LAND.z); ARC.setShaft(c.x, c.z); // the arcade sits so the head lands in front of the pinball table
  for (let i = 0; i < 180; i++) { const a = rnd() * 6.28, r = rnd() * 0.45; tmp.set(c.x + Math.cos(a) * r, FLOOR, c.z + Math.sin(a) * r); dust.emit(tmp, tmp2.set(Math.cos(a) * 0.4, -0.2 - rnd() * 0.5, Math.sin(a) * 0.4), DUST, 0.015 + rnd() * 0.03, 1.5 + rnd(), { grav: 0.6, drag: 1.5, grow: 0.03, alpha: 0.45 }); if (i % 3 === 0) chips.emit(tmp, tmp2.clone().multiplyScalar(1.5), 0.004 + rnd() * 0.01); }
}
// cut the hole: the floor gets a ragged gap, a rim and an underside; the pieces that were there fall as shards
function openHole(hole, shards) {
  floorMesh.geometry.dispose(); floorMesh.geometry = floorGeo(hole);
  const rimM = stoneMat('rock', { space: 'world', scale: 2, flat: true }), T = 0.2, pos = [];
  for (let i = 0; i < hole.length; i++) { const [ax, az] = hole[i], [bx, bz] = hole[(i + 1) % hole.length]; pos.push(ax, FLOOR, az, bx, FLOOR, bz, bx, FLOOR - T, bz, ax, FLOOR, az, bx, FLOOR - T, bz, ax, FLOOR - T, az); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.computeVertexNormals(); scene.add(new THREE.Mesh(rg, rimM));
  const under = new THREE.Mesh(floorGeo(hole), new THREE.MeshStandardMaterial({ color: 0x0c0814, roughness: 1, side: THREE.DoubleSide })); under.position.y = FLOOR - T; scene.add(under);
  if (!shards) return;
  const c = CR.c;
  for (let i = 0; i < hole.length; i++) {
    const [ax, az] = hole[i], [bx, bz] = hole[(i + 1) % hole.length], mx = (c.x + ax + bx) / 3, mz = (c.z + az + bz) / 3;
    const shp = new THREE.Shape([[c.x, c.z], [ax, az], [bx, bz]].map(([x, z]) => new THREE.Vector2(x - mx, -(z - mz))));
    const geo = new THREE.ExtrudeGeometry(shp, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.05, 0);
    const m = new THREE.Mesh(geo, floorMat); m.position.set(mx, FLOOR, mz); m.castShadow = true; scene.add(m);
    CR.shards.push({ m, v: new THREE.Vector3((mx - c.x) * 0.8, -0.2 - rnd() * 0.6, (mz - c.z) * 0.8), w: new THREE.Vector3((rnd() - .5) * 6, (rnd() - .5) * 3, (rnd() - .5) * 6), done: false });
  }
}
function updateDrop(dt) {
  const p = headG.position;
  fall.v.y -= 9.8 * dt; p.addScaledVector(fall.v, dt);
  const wl = fall.wv.length(); if (wl > 1e-4) { qtmp.setFromAxisAngle(tmp.copy(fall.wv).divideScalar(wl), wl * dt); headG.quaternion.premultiply(qtmp); }
  if (p.y - RH < Y_ARC) {
    p.y = Y_ARC + RH;
    if (fall.v.y < -0.5) { const pw = Math.min(1.6, -fall.v.y / 4); sfx('thud', pw); shake = Math.max(shake, 0.03 * pw); fall.hits++; for (let i = 0; i < 40 * pw; i++) { const a = rnd() * 6.28; tmp.set(p.x + Math.cos(a) * 0.08, Y_ARC + 0.01, p.z + Math.sin(a) * 0.08); dust.emit(tmp, tmp2.set(Math.cos(a) * 0.6, 0.1 + rnd() * 0.3, Math.sin(a) * 0.6), ARC_DUST, 0.015 + rnd() * 0.02, 1 + rnd(), { grav: 0.02, drag: 2.5, grow: 0.03, alpha: 0.4 }); } }
    fall.v.y = Math.abs(fall.v.y) * 0.32; fall.v.x *= 0.5; fall.v.z *= 0.5; fall.wv.multiplyScalar(0.6);
    if (fall.hits >= 3 || fall.v.y < 0.35) { fall.phase = 'land'; enterArcade(); }
  }
  // arcade lights come up as the head comes down
  const k = smooth(FLOOR - 0.3, Y_ARC + 1.2, p.y); setArcadeLevel(k);
}
const ARC_DUST = new THREE.Color('#b8a8ff'), LAND = { x: 0.0, z: -0.7 };
function setArcadeLevel(k) {
  ARC.setLevel(k); if (BLOOM) BLOOM.strength = 0.6 * k; for (const [l, i] of GL.list) l.intensity = i * (1 - k);
  scene.fog.color.setRGB(0.055 * (1 - k) + 0.07 * k, 0.047 * (1 - k) + 0.04 * k, 0.04 * (1 - k) + 0.12 * k); scene.fog.near = 1.9 + k * 7; scene.fog.far = 4.6 + k * 12;
  renderer.toneMappingExposure = (VAR.exp ?? 0.95) * (1 - k) + 1.05 * k;
}
function updateShards(dt) {
  for (const s of CR.shards) { if (s.done) continue; s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
    if (s.m.position.y < Y_ARC + 0.03) { s.m.position.y = Y_ARC + 0.03; if (s.v.y < -1) { s.v.y *= -0.25; s.v.x *= 0.4; s.v.z *= 0.4; s.w.multiplyScalar(0.3); } else { s.done = true; s.m.rotation.x = Math.round(s.m.rotation.x / Math.PI) * Math.PI; s.m.rotation.z = Math.round(s.m.rotation.z / Math.PI) * Math.PI; } } }
}
// ---------- hints from below: light through a hairline crack, and a muffled beat once there's sound ----------
function hints(dt, t) {
  const below = state === 'arcade' || state === 'going', loud = { carving: 0.03, revealed: 0.045, falling: 0.05, cracking: 0.09, dropping: 0.14 }[state] ?? (below ? 0.12 : 0.03);
  if (!ac || !soundOn) return;
  beatT -= dt; if (beatT <= 0) { beatT += 0.5; beatN++; sfx('beat', loud); if (below && beatN % 2) setTimeout(() => sfx('hat', 0.05), 250); }
}
// ---------- the arcade ----------
const HEAD = { upright: 0, yaw: 0, hop: 0, base: new THREE.Quaternion(), q: new THREE.Quaternion(), bubbleT: 0 };
const LINES = ['hi', 'down here', 'pick one', 'pinball. obviously.', 'ow', 'I have no body', 'that one', 'careful, I chip', 'not the face'];
function headInArcade(dt, t) {
  if (!headG.visible) return;
  if (!HEAD.ready) { HEAD.ready = true; HEAD.base.copy(headG.quaternion); HEAD.y0 = headG.position.y; }
  HEAD.upright = Math.min(1, HEAD.upright + dt * 1.6); const u = smooth(0, 1, HEAD.upright);
  const sel = hovered || focusM, target = sel ? (() => { const w = mPos(sel); return Math.atan2(w.x - headG.position.x, w.z - headG.position.z); })() : Math.atan2(camera.position.x - headG.position.x, camera.position.z - headG.position.z);
  let d = target - HEAD.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); HEAD.yaw += d * Math.min(1, dt * 4);
  HEAD.q.setFromAxisAngle(UP, HEAD.yaw); headG.quaternion.copy(HEAD.base).slerp(HEAD.q, u);
  HEAD.hop = Math.max(0, HEAD.hop - dt * 2.4); const hop = Math.sin(HEAD.hop * Math.PI) * 0.12;
  headG.position.y = HEAD.y0 + ((comHead.y - NECK) + 0.004 - HEAD.y0 + Y_ARC) * u + hop;
  headG.updateMatrixWorld(true); headPlane.copy(headBase).applyMatrix4(headMesh.matrixWorld);
  // speech bubble over the head
  const b = $('bubble'); if (b) { HEAD.bubbleT -= dt; b.classList.toggle('on', HEAD.bubbleT > 0); if (HEAD.bubbleT > 0) { const p = headG.position.clone(); p.y += 0.17; p.project(camera); b.style.transform = `translate(${(p.x * 0.5 + 0.5) * innerWidth}px,${(-p.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`; } }
}
function poke() { HEAD.hop = 1; sfx('hop', 1); const b = $('bubble'); if (b) { b.textContent = LINES[Math.floor(rnd() * LINES.length)]; HEAD.bubbleT = 1.8; } }
const UP = new THREE.Vector3(0, 1, 0);
function enterArcade() {
  $('ph')?.remove();
  state = 'arcade'; setArcadeLevel(1); document.body.classList.add('fallen', 'arcade'); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  ARC.lightsOn(); for (const [l] of GL.list) l.visible = false; // the gallery lights are dark down here anyway: stop shading them
  controls.target.copy(ARC.camLook); camera.position.copy(camera.position);
}
const mPos = (m, v = new THREE.Vector3()) => m.grp.getWorldPosition(v);
function goTo(m) {
  if (state !== 'arcade') return; state = 'going'; sfx('coin', 1); hoverLabel(null); ARC.start(m.id); ARC.setHover(m.id);
  const w = mPos(m), from = camera.position.clone(), look0 = controls.target.clone(), to = new THREE.Vector3(w.x, Y_ARC + 1.3, w.z + 1.25), lookTo = new THREE.Vector3(w.x, Y_ARC + 1.2, w.z - 0.2); let t = -0.45; // a beat for PRESS START, then in
  const step = () => { t += 1 / 60 / 0.8; const e = smooth(0, 1, t); camera.position.lerpVectors(from, to, e); controls.target.lerpVectors(look0, lookTo, e); camera.lookAt(controls.target); document.body.style.setProperty('--fade', Math.max(0, (e - 0.35) / 0.65).toFixed(3));
    if (t < 1) requestAnimationFrame(step); else location.href = `lab/bust/game/${m.id}.html?from=arcade`; };
  document.body.classList.add('leaving'); step();
}
const isPortrait = () => innerHeight > innerWidth * 1.05;
function setFocus(m) { focusM = m; ARC.setHover(m && m.id); hoverLabel(m); sfx('blip', 0.4); }
function stepFocus(d) { const L = ARC.machines, i = L.indexOf(focusM || hovered || L[1]); setFocus(L[(i + d + L.length) % L.length]); }
function hoverLabel(m) {
  const el = $('pick'); if (!el) return;
  if (!m) { el.classList.remove('on'); return; }
  el.querySelector('b').textContent = m.title; el.querySelector('span').textContent = m.blurb; el.classList.add('on');
}
function instantArcade() {
  // coming back from a game: skip the carving, open the hole and drop straight into the room
  bust.visible = false; shoulders.visible = headG.visible = true; controls.enabled = false; LAY.k = 0; applyOffset();
  const c = new THREE.Vector3(LAND.x, FLOOR, LAND.z); CR.c = c; CR.lines = genCracks();
  const hole = []; for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2, r = 0.34 + rnd() * 0.16; hole.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]); } openHole(hole, false); ARC.setShaft(c.x, c.z);
  headG.position.set(LAND.x, Y_ARC + RH, LAND.z); headG.quaternion.setFromEuler(new THREE.Euler(0.3, 0.8, 0.2)); headG.updateMatrixWorld(true); headPlane.copy(headBase).applyMatrix4(headMesh.matrixWorld);
  fall.phase = 'land'; enterArcade(); camera.position.copy(ARC.camPos); controls.target.copy(ARC.camLook);
  const back = ARC.machines.find(m => m.id === FROM_GAME);
  if (back) { const w = mPos(back); camera.position.set(w.x, Y_ARC + 1.3, w.z + 1.2); controls.target.set(w.x, Y_ARC + 1.2, w.z - 0.2); document.body.style.setProperty('--fade', '1'); let f = 1; const un = () => { f = Math.max(0, f - 1 / 60 / 0.6); document.body.style.setProperty('--fade', f.toFixed(3)); if (f > 0) requestAnimationFrame(un); }; requestAnimationFrame(un); }
  camera.lookAt(controls.target);
}
function impact(p, pw) {
  sfx('thud', pw); shake = 0.025;
  for (let i = 0; i < 160; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * 0.08;
    tmp.set(p.x + Math.cos(a) * r, FLOOR + 0.01, p.z + Math.sin(a) * r);
    tmp2.set(Math.cos(a) * (0.5 + rnd()), 0.1 + rnd() * 0.5, Math.sin(a) * (0.5 + rnd()));
    dust.emit(tmp, tmp2, DUST, 0.015 + rnd() * 0.03, 1.5 + rnd() * 2, { grav: 0.02, drag: 2.5, grow: 0.03, alpha: 0.5 });
    if (i % 5 === 0) chips.emit(tmp, tmp2.clone().multiplyScalar(1.4).setY(0.8 + rnd()), 0.004 + rnd() * 0.008);
  }
}

// ---------- HUD ----------
function hint(t) { const h = $('hint'); if (h) { h.textContent = t; h.style.opacity = t ? 1 : 0; } }
function updateHud() {
  const el = $('tally'); if (!el) return;
  el.innerHTML = Array.from({ length: STRIKES }, (_, i) => `<i class="${i < strikes ? 'on' : ''}"></i>`).join('');
  if (strikes === Math.floor(STRIKES * 0.6)) hint('someone in there');
  else if (strikes === STRIKES - 1) hint('one more');
  else hint('');
}
// ---------- input ----------
const ndc = new THREE.Vector2();
function toNdc(e) { const r = renderer.domElement.getBoundingClientRect(); return ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
let hovered = null, focusM = null; const MOUSE = { x: 0, y: 0 }, camGoalA = new THREE.Vector3(), lookGoalA = new THREE.Vector3(), tmpA = new THREE.Vector3();
function bindInput() {
  const el = renderer.domElement;
  let down = null;
  // a click is a strike unless it was the end of a drag (turning the statue)
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('click', e => {
    const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0; down = null;
    if (moved > 6) return;
    toNdc(e); clickAt(ndc.x, ndc.y);
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { MOUSE.x = e.clientX / innerWidth * 2 - 1; MOUSE.y = -(e.clientY / innerHeight * 2 - 1); }
    if (state !== 'arcade') return;
    ray.setFromCamera(toNdc(e), camera); const m = ARC.hitTest(ray);
    if (m !== hovered) { hovered = m; if (m) focusM = null; ARC.setHover(m ? m.id : focusM && focusM.id); hoverLabel(m || focusM); el.style.cursor = m ? 'pointer' : 'default'; if (m) sfx('blip', 0.4); }
  });
  $('again')?.addEventListener('click', () => { location.hash = ''; location.reload(); });
  $('mute')?.addEventListener('click', () => { soundOn = !soundOn; $('mute').textContent = soundOn ? 'sound on' : 'sound off'; });
  if ($('mute')) $('mute').textContent = soundOn ? 'sound on' : 'sound off';
  addEventListener('keydown', e => {
    if (state !== 'arcade') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepFocus(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); stepFocus(1); }
    else if ((e.key === 'Enter' || e.key === ' ') && (focusM || hovered) && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); goTo(focusM || hovered); }
  });
  let sw = null; el.addEventListener('pointerdown', e => { if (state === 'arcade') sw = { x: e.clientX, t: performance.now() }; });
  el.addEventListener('pointerup', e => { if (!sw || state !== 'arcade') return; const dx = e.clientX - sw.x; if (Math.abs(dx) > 50 && performance.now() - sw.t < 600) stepFocus(dx < 0 ? 1 : -1); sw = null; });
  document.querySelectorAll('[data-game]').forEach(b => b.addEventListener('click', () => { const m = ARC.machines.find(m => m.id === b.dataset.game); if (m) goTo(m); }));
}
function clickAt(x, y) {
  ndc.set(x, y);
  if (state === 'carving') { const h = pick(ndc); if (h) strike(h.p); }
  else if (state === 'revealed') { const h = pick(ndc); if (h && h.bust) knock(); }
  else if (state === 'arcade') {
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObject(headG, true).length) return poke();
    const m = ARC.hitTest(ray); if (!m) return;
    if (isPortrait() && m !== (focusM || ARC.machines[1])) return setFocus(m); // on a phone, the first tap brings it into view
    goTo(m);
  }
}

// ---------- loop ----------
const clock = new THREE.Clock();
// adaptive resolution: drop pixels when frames are slow, creep back up when there's headroom
// (with hysteresis: a step up that's followed by a drop within a few seconds becomes the ceiling, so it doesn't flip-flop)
const MAX_DPR = Math.min(1.5, devicePixelRatio); let dpr = MAX_DPR, ema = 1 / 60, since = 0, good = 0, cap = MAX_DPR, lastUp = -99, clockT = 0;
function govern(raw) {
  if (raw > 0.25) return;
  ema += (raw - ema) * 0.1; since += raw; clockT += raw; if (since < 1) return; since = 0;
  if (ema > 1 / 48 && dpr > 0.6) { if (clockT - lastUp < 5) cap = Math.max(0.6, dpr - 0.1); dpr = Math.max(0.6, dpr - 0.2); good = 0; renderer.setPixelRatio(dpr); resize('dpr'); }
  else if (ema < 1 / 57 && dpr < cap - 1e-6 && ++good >= 4) { dpr = Math.min(cap, dpr + 0.1); good = 0; lastUp = clockT; renderer.setPixelRatio(dpr); resize('dpr'); }
}
let UTS = null, utN = 0;
function loop() {
  const raw = clock.getDelta(), dt = Math.min(0.05, raw), t = clock.elapsedTime;
  govern(raw);
  if (state === 'carving' || state === 'revealed' || state === 'loading' || state === 'dropping-in') controls.update(); else if (state !== 'arcade' && state !== 'going') updateFall(dt);
  updateDropIn(dt);
  if (state === 'arcade') {
    let fov = 30;
    if (isPortrait()) {
      fov = 52; const m = focusM || ARC.machines[1], w = mPos(m, tmpA);
      camGoalA.set(w.x + Math.sin(t * 0.21) * 0.04, Y_ARC + 1.45, w.z + 2.7); lookGoalA.set(w.x, Y_ARC + 1.0, w.z - 0.2);
    } else {
      const sel = hovered || focusM, hx = sel ? (mPos(sel, tmpA).x - ARC.camLook.x) : 0;
      camGoalA.copy(ARC.camPos).add(tmpA.set(MOUSE.x * 0.32 + Math.sin(t * 0.21) * 0.06 + hx * 0.12, MOUSE.y * 0.12 + Math.sin(t * 0.17) * 0.03, 0));
      lookGoalA.copy(ARC.camLook).add(tmpA.set(MOUSE.x * 0.45 + hx * 0.35, MOUSE.y * 0.25, 0));
    }
    const f = 1 - Math.exp(-dt * 2.2); camera.position.lerp(camGoalA, f); controls.target.lerp(lookGoalA, f); camera.lookAt(controls.target);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * f; camera.updateProjectionMatrix(); applyOffset(); }
  }
  if (state === 'arcade' || state === 'going') headInArcade(dt, t);
  if (!['carving', 'revealed', 'loading', 'dropping-in'].includes(state) && LAY.k > 0) { LAY.k = Math.max(0, LAY.k - dt * 0.9); applyOffset(); }
  updateShards(dt); ARC?.update(dt, t); hints(dt, t);
  chips.update(dt); dust.update(dt); sparks.update(dt);
  if (!UTS || ++utN % 90 === 0) { UTS = new Set(); scene.traverse(o => { const u = o.material?.userData?.uTime; if (u) UTS.add(u); }); }
  for (const u of UTS) u.value = t;
  shake *= Math.exp(-dt * 9);
  const sv = new THREE.Vector3((rnd() - .5) * shake, (rnd() - .5) * shake, 0);
  camera.position.add(sv);
  if (composer) composer.render(); else renderer.render(scene, camera);
  camera.position.sub(sv);
  requestAnimationFrame(loop);
}

setup().then(() => {
  setTimeout(() => document.body.classList.add('ready'), 60); // the empty gallery fades in; the block follows // after the first frame has drawn
  updateHud(); hint('');
  if (START_IN_ARCADE) { buildArc(); instantArcade(); }
  loop();
  if (!START_IN_ARCADE) prepBlock().catch(e => { console.error(e); if (msg) msg.textContent = 'error: ' + e.message; });
  const auto = +(Q.get('auto') ?? 0);
  for (let i = 0; i < Math.min(auto, STRIKES); i++) { const h = pick(new THREE.Vector2((rnd() - .5) * 0.5, (rnd() - .3) * 0.6)) || { p: bustCenter.clone() }; strike(h.p); }
  window.CHISEL = { ready: true, renderer, scene, get composer() { return composer; }, BLOOM, fall, headG, camera, controls, get ARC() { return ARC; }, CR, LAY, prep: () => DROP, sim(sec, dt = 1 / 60) { for (let t = 0; t < sec; t += dt) { updateDropIn(dt); if (!['carving', 'revealed', 'arcade', 'going', 'loading', 'dropping-in'].includes(state)) updateFall(dt); if (state !== 'carving' && state !== 'revealed' && LAY.k > 0) { LAY.k = Math.max(0, LAY.k - dt * 0.9); applyOffset(); } updateShards(dt); ARC?.update(dt, t); chips.update(dt); dust.update(dt); sparks.update(dt); } }, clickAt, knock, goTo, get state() { return state; }, get strikes() { return strikes; }, comHead, bustCenter, box: BOX, Dmax };
}).catch(e => { if (msg) msg.textContent = 'error: ' + e.message; console.error(e); });
