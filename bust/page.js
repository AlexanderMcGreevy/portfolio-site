// Chisel: the scan of me is hidden in a block of stone. Each click carves some away; at the end the head breaks off.
import { mountPointer } from './tools/pointer.js';
import { createSound } from './sound.js';
import { framingFor, lightGallery, backdrop } from './intro.js';
import * as THREE from 'three';
import { BUST, loadCarraraSatin } from './carrara.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bronzePedestal } from './pedestal.js';
import { shoulderCaps } from './shoulders.js';
import { blend } from './blend.js';
import { fetchBlock, readBlock } from './block-data.js';
import { fractureBlock } from './fracture.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildArcade } from './arcade.js';
import { mountBoardView } from './arcade/board-view.js';
import { createLanding, landingKind, mountPicker } from './landing.js';

const Q = new URLSearchParams(location.search);
const MODEL = Q.get('model') || BUST.href; // bust-only crop of the full-res scan (body-scan/work/bust.py)
const CUT = 1.30;                       // bust cut height (same as the Scan FX lab)
const NECK = +(Q.get('neck') ?? 1.50);  // where the head breaks off
const profile=blend;
const STRIKES=Math.max(3,Math.min(60,Math.round(Number(Q.get("n"))||profile.hits)));
let view=0, destination=0;
const originalSeed = 9137;
const START_IN_ARCADE = location.hash.startsWith('#arcade'), FROM_GAME = location.hash.split('-')[1] || null; // #arcade-pinball: back from that machine
const mixer = createSound(Q);
const $ = id => document.getElementById(id);
const msg = $('msg');
let rs = originalSeed; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- variants ----------
const VARIANTS = {
  carrara:   { title: 'Carrara', block: 'carrara', head: 'carrara', plinth: 'bronze', bg: ['#3d3832', '#0e0c0a'], exp: 0.8, env: 0.22, dust: '#efe9df', dustN: 1.2, sound: 'stone', base: 1 },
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
renderer.debug.checkShaderErrors = false; // reading each shader's log makes the browser finish them one at a time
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
function stoneMat(kind, { space = 'object', clip = null, map = null, satin = null, detail = 0, caps = false, baseY = null, flat = false, scale = 1 } = {}) {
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
        ${baseY == null ? '' : `
        // Light reflected off the plinth, falling away in the contact crease.
        float gap = vO.y - ${baseY.toFixed(5)};
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.,.97,.93)
          * (.17 + .31 * smoothstep(0., .036, gap));`}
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
    this.active = 0;
    this.slots = new THREE.BufferAttribute(new Uint16Array(cap),1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.slots);
    g.setDrawRange(0,0);
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(p, v, color, size, life, { grav = 0, drag = 1, grow = 0, alpha = 1 } = {}) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.active = Math.max(this.active,i+1);
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.a0[i] = alpha;
  }
  update(dt) {
    if (!this.active) return;
    let end=0, count=0;
    for (let i=0; i<this.active; i++) {
      if (this.life[i]<=0) continue;
      this.life[i] -= dt;
      if (this.life[i]<=0) { this.alpha[i]=0; continue; }
      this.slots.array[count++]=i;
      end=i+1;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (!CR.hole && this.pos[i * 3 + 1] < FLOOR) { this.pos[i * 3 + 1] = FLOOR; this.vel[i * 3 + 1] *= -0.2; }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 12);
    }
    const g = this.points.geometry;
    g.setDrawRange(0,count);
    this.active=end;
    if (!end) { this.i=0; return; }
    this.slots.clearUpdateRanges();
    this.slots.addUpdateRange(0,count);
    this.slots.needsUpdate=true;
    for (const attr of Object.values(g.attributes)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,end*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
}

// ---------- chips (instanced rigid bits) ----------
class Chips {
  constructor(cap, geo, mat) {
    this.cap = cap; this.i = 0;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.flying = 0;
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
    this.mesh.count = Math.max(this.mesh.count,i+1);
    if (this.state[i]!==1) this.flying++;
    this.s[i] = s; this.state[i] = 1;
  }
  collapse() {
    for (let i = 0; i < this.mesh.count; i++) {
      if (this.state[i] === 2 && slabAt(this.p[3*i], this.p[3*i+2])) {
        this.state[i] = 1;
        this.flying++;
      }
    }
  }
  update(dt) {
    if (!this.flying) return;
    const o = this.o;
    let first=this.cap, last=0;
    for (let i=0; i<this.mesh.count; i++) {
      if (this.state[i]!==1) continue;
      first=Math.min(first,i); last=i;
      const j = i * 3, s = this.s[i];
      const previousY = this.p[j + 1];
      this.v[j + 1] -= 9.8 * dt;
      for (let k = 0; k < 3; k++) { this.p[j + k] += this.v[j + k] * dt; this.r[j + k] += this.w[j + k] * dt; }
      const x = this.p[j], z = this.p[j + 2];
      let ground = FLOOR;
      if (previousY >= PLINTH.top && Math.abs(x) < PLINTH.w / 2 && Math.abs(z) < PLINTH.d / 2) ground = PLINTH.top;
      if (BASE && previousY >= CUT + BASE_H && Math.abs(x - BOX.cx) < BOX.hx && Math.abs(z - BOX.cz) < BOX.hz) ground = CUT + BASE_H;
      if (CR.hole && ground === FLOOR && slabAt(x,z)) ground = -Infinity;
      if (this.p[j + 1] - s < ground && this.v[j + 1] < 0 && previousY >= ground) {
        this.p[j + 1] = ground + s * 0.6;
        this.v[j + 1] *= -0.13;
        if (ground === FLOOR) {
          this.v[j] *= 0.41; this.v[j + 2] *= 0.41;
          for (let k = 0; k < 3; k++) this.w[j + k] *= 0.5;
          if (this.v[j + 1] < 0.35) this.state[i] = 2;
        } else {
          // The little impact flecks also have to clear the pedestal.
          const edge = PLINTH.w / 2 - Math.abs(x) < PLINTH.d / 2 - Math.abs(z) ? j : j + 2;
          this.v[edge] += (Math.sign(this.p[edge]) || 1) * 2.4 * dt;
        }
      } else if (this.p[j + 1] < FLOOR - (CR.hole ? 1.8 : 0.06)) this.state[i] = 0;
      if (this.state[i]!==1) this.flying--;
      o.position.set(this.p[j], this.p[j + 1], this.p[j + 2]);
      o.rotation.set(this.r[j], this.r[j + 1], this.r[j + 2]);
      o.scale.setScalar(this.state[i] ? s : 0);
      o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    }
    const matrix=this.mesh.instanceMatrix;
    matrix.clearUpdateRanges();
    matrix.addUpdateRange(first*16,(last-first+1)*16);
    matrix.needsUpdate=true;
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

// ---------- sound ----------
const soundPosition = new THREE.Vector3();
function sfx(kind, power = 1, at = null, delay = 0, register = 1) {
  const pan = at ? soundPosition.copy(at).project(camera).x * .76 : 0;
  const pitch = at && kind !== 'reveal' ? register*profile.pitch : register;
  mixer.play(kind,power,pan,delay,pitch);
}

// ---------- globals filled in setup ----------
let FLOOR = CUT - 0.257;
const PLINTH = {
  w: 0.44, d: 0.34, top: CUT + 0.004,
  step: { w: .398, d: .334, h: .083 },
};
const BOX = { cx: 0, cz: 0, hx: 0.2, hz: 0.15, y0: CUT, y1: 1.85 };
const BASE_H = 0.07;
let landing, landKind = landingKind(Q);
let quarry, block, uncut, foot, shoulderFaces, chips, dust, sparks, bust, shoulders, headG, headMesh, controls;
let state = 'loading', strikes = 0, shake = 0, comHead, bustCenter;
const fall = {};
const wall = {value:null};
let BLOOM = null, beatT = 0, beatN = 0, floorMat, floorMesh, Y_ARC = -4, ARC = null; const GL = { list: [] };
const LAY = { k: 1 }; // 1: statue beside (or under) the title, 0: centred
const CR = { t: 0, c: null, lines: null, decal: null, prep: null, pending: null, tex: null, hole: null, shards: [] };

// ---------- setup ----------
// Build one hidden section per idle turn after landing. A direct return
// from a game and a skipped animation can finish the same iterator immediately.
let arcadeSteps;
function buildArc(immediate = false) {
  if (ARC) return;
  arcadeSteps ??= buildArcade(THREE, scene, Y_ARC, { games: ['bowl', 'pinball', 'plinko'], sound: (k, p) => { if (mixer.time != null && (state === 'arcade' || state === 'going')) sfx(k, p); } });
  do {
    const step = arcadeSteps.next();
    if (step.done) {
      ARC = step.value;
      arcadeSteps = null;
      ARC.setPortrait(isPortrait());
      if (!immediate) prepareDescent();
      return;
    }
  } while (immediate);
}
function scheduleArc() {
  const next = () => {
    if (ARC || state === 'cracking') return;
    if (!DROP.on) buildArc();
    if (!ARC) scheduleArc();
  };
  if (window.requestIdleCallback) requestIdleCallback(next, { timeout: 100 });
  else setTimeout(next, 32);
}
function sampleSurface(geometry) {
  const surface = [], positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 12) {
    const p = new THREE.Vector3().fromBufferAttribute(positions, i);
    if (inBust(p.x, p.y, p.z)) surface.push(p);
  }
  return surface;
}
async function prepBlock(buffer) {
  const bottom = CUT + (BASE ? BASE_H : 0);
  pickPortrait = portraitPicker(bust.geometry);
  const surface = sampleSurface(bust.geometry);
  const baked = readBlock(buffer, BOX, bottom);
  quarry = fractureBlock({
    bounds: BOX, bottom, plinth: PLINTH, floor: FLOOR, surface, baked,
    material: blockMat(), onBreak: splinter, onLand: clatter, onCrumble: crumble,
  });
  block = new THREE.Group();
  block.add(quarry.mesh);
  if (BASE) {
    foot = new THREE.Mesh(new THREE.BoxGeometry(2*BOX.hx, BASE_H, 2*BOX.hz), blockMat());
    foot.position.set(BOX.cx, CUT + BASE_H/2, BOX.cz);
    foot.castShadow = foot.receiveShadow = true;
    block.add(foot);
  }
  // The same stone faces stay on the torso when the head breaks away.
  const faces = baked?.caps ?? shoulderCaps(bust.geometry, bustPlanes.slice(1), bottom);
  shoulderFaces = new THREE.Mesh(faces, stoneMat(VAR.head, { baseY: bottom }));
  shoulderFaces.castShadow = shoulderFaces.receiveShadow = true;
  bust.add(shoulderFaces);
  shoulders.add(shoulderFaces.clone());
  // Before the first touch even subpixel joins between cells must be invisible.
  // Use six continuous faces for the idle block. The fracture mesh still picks
  // the exact piece underneath the cursor at the first impact.
  const height = BOX.y1 - CUT;
  const solid = new THREE.BoxGeometry(2*BOX.hx, height, 2*BOX.hz);
  solid.translate(BOX.cx, CUT + height/2, BOX.cz);
  uncut = new THREE.Mesh(solid, blockMat({ space: 'object' }));
  uncut.castShadow = uncut.receiveShadow = true;
  uncut.material.roughness = .49;
  block.add(uncut);
  quarry.mesh.visible = false;
  if (foot) foot.visible = false;
  scene.add(block);
  // Compile in parallel in the background, so the first draw below doesn't freeze the page.
  // (Bounded: a lost context never reports ready, and the opening mustn't wait on it.)
  await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), new Promise(done => setTimeout(done, 4000))]);
  // Prepare the cut surfaces during the opening instead of on the first tap.
  renderer.compile(quarry.mesh,camera,scene);
  renderer.compile(bust,camera,scene);
  // Render the real solid, shadow and transparent rings before the canvas
  // fades in. No physics time elapses while the GPU sees them for the first time.
  for (const ring of landing.ready) {
    ring.position.set(BOX.cx, FLOOR, BOX.cz);
    scene.add(ring);
  }
  // Prime the instanced chip and dust programs with a single zero-size item.
  chips.mesh.count = 1;
  dust.points.geometry.setDrawRange(0, 1);
  renderer.render(scene, camera);
  chips.mesh.count = 0;
  dust.points.geometry.setDrawRange(0, 0);
  scene.remove(...landing.ready);
}

// Upload the cabinet art and prepare the three lighting combinations in
// small jobs while carving. Never wait for this queue to finish on a tap.
function prepareDescent() {
  const jobs = [];
  // Three r160 only applies local clipping planes on a draw. Zero-area
  // stand-ins request the exact head, torso and shadow shaders cheaply.
  const plane = new THREE.PlaneGeometry(0, 0);
  const samples = [headMesh, shoulders, floorMesh].map(source => {
    const mesh = new THREE.Mesh(plane, source.material);
    mesh.frustumCulled = false;
    mesh.castShadow = source.castShadow;
    // Finish with an unclipped draw before compiling the next light setup.
    if (source === floorMesh) mesh.renderOrder = 1;
    scene.add(mesh);
    return mesh;
  });
  requestAnimationFrame(() => {
    for (const mesh of samples) mesh.layers.set(1);
  });
  const textures = new Set();
  ARC.group.traverse(o => {
    if (o.material?.map) textures.add(o.material.map);
  });
  for (const texture of textures) jobs.push(() => renderer.initTexture(texture));

  // The drop uses both sets of lights. Only the basement lights remain
  // after landing. The composer also changes the output to linear colour.
  const probe = camera.clone();
  probe.layers.set(1);
  // Compilation alone doesn't upload vertex buffers or create draw bindings.
  // Draw small batches into the existing linear target while carving.
  const preview = camera.clone();
  preview.layers.set(1);
  preview.position.copy(ARC.camPos);
  preview.lookAt(ARC.camLook);
  preview.clearViewOffset();
  function prepare(landed, batch = null) {
    jobs.push(() => {
      const target = renderer.getRenderTarget(), shadows = renderer.shadowMap;
      const { autoUpdate, needsUpdate } = shadows;
      const lights = [];
      ARC.lightsOn();
      if (landed) for (const [light] of GL.list) light.visible = false;
      scene.traverseVisible(o => { if (o.isLight) lights.push(o); });
      for (const light of lights) light.layers.enable(1);
      shadows.autoUpdate = shadows.needsUpdate = false;
      const buffer = composer.readBuffer;
      const viewport = batch && buffer.viewport.clone();
      const scissor = batch && buffer.scissor.clone();
      const scissorTest = buffer.scissorTest;
      if (batch) {
        ARC.group.visible = true;
        for (const mesh of batch) mesh.layers.enable(1);
        buffer.viewport.set(0, 0, 8, 8);
        // The viewport alone does not limit color and depth clears.
        buffer.scissor.copy(buffer.viewport);
        buffer.scissorTest = true;
      }
      renderer.setRenderTarget(buffer);
      try {
        if (batch) {
          renderer.render(scene, preview);
          return;
        }
        renderer.compile(landed ? ARC.group : scene, camera, scene);
        if (landed) renderer.compile(dust.points, camera, scene);
        renderer.render(scene, probe);
      } finally {
        if (batch) {
          buffer.viewport.copy(viewport);
          buffer.scissor.copy(scissor);
          buffer.scissorTest = scissorTest;
          for (const mesh of batch) mesh.layers.disable(1);
          ARC.group.visible = false;
        }
        renderer.setRenderTarget(target);
        shadows.autoUpdate = autoUpdate;
        shadows.needsUpdate = needsUpdate;
        for (const light of lights) light.layers.disable(1);
        ARC.lightsOn(false);
        for (const [light] of GL.list) light.visible = true;
      }
    });
  }
  prepare(false);
  prepare(true);
  jobs.push(() => {
    // Allocate bloom targets and run the post passes offscreen.
    const pass = composer.passes[0];
    pass.enabled = composer.renderToScreen = false;
    try { composer.render(0); }
    finally { pass.enabled = composer.renderToScreen = true; }
  });
  const meshes = [];
  ARC.group.traverse(o => { if (o.isMesh || o.isSprite || o.isLine || o.isPoints) meshes.push(o); });
  for (let i = 0; i < meshes.length; i += 64) prepare(false, meshes.slice(i, i + 64));
  function next() {
    if (!CR.hole) jobs.shift()();
    if (jobs.length && !CR.hole) return schedule();
    scene.remove(...samples);
    plane.dispose();
  }
  function schedule() {
    if (window.requestIdleCallback) requestIdleCallback(next, { timeout: 80 });
    else setTimeout(next, 32);
  }
  schedule();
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

  // scene
  scene.background = wall.value = canvasTex(backdrop());
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = VAR.env ?? 0.22;
  const key = new THREE.DirectionalLight(0xfff1e0, VAR.render === 'wire' ? 0.5 : 3.4);
  key.position.set(-2.0, CUT + 2.4, 1.0); key.target.position.set(0, CUT, 0);
  const shadowSize = innerWidth<700 ? 1024 : 1536;
  key.castShadow = true; key.shadow.mapSize.set(shadowSize, shadowSize); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
  Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 8 });
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4); rim.position.set(2, CUT + 1, -2.2); scene.add(rim);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.15); scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xffe6cc, 0.35); fill.position.set(2.2, CUT + 0.4, 1.8); scene.add(fill);
  lightGallery(key, rim, hemi, fill, scene, renderer);
  GL.list = [key, rim, hemi, fill].map(l => [l, l.intensity]);
  CR.rim = new THREE.Mesh(new THREE.BufferGeometry(), stoneMat('rock', { space: 'world', scale: 2, flat: true }));
  CR.under = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x0c0814, roughness: 1, side: THREE.DoubleSide }));
  CR.rim.visible = CR.under.visible = false;
  scene.add(CR.rim, CR.under);
  // the gallery floor: polished dark stone that fades into the dark (it cracks and gives way later)
  floorMat = stoneMat('onyx', { space: 'world', scale: 0.5 }); floorMat.color.setScalar(0.32);
  {
    const compile = floorMat.onBeforeCompile;
    // Blend the outer stone into the backdrop without exposing geometry
    // below the gallery. The entire floor writes opaque colour and depth.
    floorMat.transparent = false;
    floorMat.depthWrite = true;
    floorMat.onBeforeCompile = shader => {
      compile(shader);
      shader.uniforms.wall = wall;
      shader.vertexShader = 'varying vec4 floorClip;\n'+shader.vertexShader.replace(
        '#include <project_vertex>', '#include <project_vertex>\n floorClip = gl_Position;');
      shader.fragmentShader = 'varying vec4 floorClip; uniform sampler2D wall;\n'+
        shader.fragmentShader.replace('#include <opaque_fragment>', `
        float pool = length(vO.xz);
        outgoingLight *= .21 + .62*(1. - smoothstep(.19, .96, pool));
        #include <opaque_fragment>`).replace('#include <fog_fragment>', `
        #include <fog_fragment>
        vec2 uvWall = .5 + .5 * floorClip.xy / floorClip.w;
        vec3 backdropColor = linearToOutputTexel(texture2D(wall, uvWall)).rgb;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, backdropColor, smoothstep(.61,1.53,pool));`);
    };
  }
  floorMesh = new THREE.Mesh(floorGeo(null), floorMat); floorMesh.position.y = FLOOR; floorMesh.receiveShadow = true; scene.add(floorMesh);
  scene.fog = new THREE.Fog(0x0e0c0a, 1.9, 4.6);

  Y_ARC = FLOOR - 4.6;
  scene.add(bronzePedestal(PLINTH, FLOOR));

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
  landing = createLanding({ THREE, scene, dust, chips, sparks, rnd, box: BOX, plinth: PLINTH, floor: FLOOR, color: DUST });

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
  geo.setIndex(src.index ? new THREE.BufferAttribute(src.index.array.slice(), 1) : null);
  geo.applyMatrix4(mesh.matrixWorld);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return { geo, map: mesh.material.map };
}

// ---------- camera ----------
let homeTarget = new THREE.Vector3(), homeDist = 2;
const isWide = () => innerWidth / Math.max(1, innerHeight) > 1.1;
function applyOffset() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), k = LAY.k;
  const { x, y } = composition();
  camera.setViewOffset(w,h,-w*(x-.5)*k,-h*(y-.5)*k,w,h);
}
function composition() {
  const w=innerWidth,h=innerHeight;
  const f=framingFor(w,h), wide=isWide();
  if(document.documentElement.dataset.intro!=='close') return f;
  f.y=lerp(f.y,wide ? .463 : .64,view);
  f.scale=lerp(f.scale,wide ? 1.415 : 1.79,view);
  f.width=lerp(f.width,wide ? .385 : .455,view);
  return f;
}
function changeView(full,animate) {
  destination=full ? 1 : 0;
  if(!animate || reducedMotion) {
    view=destination;
    applyOffset();frameCamera();
  }
}
function frameCamera(keepDirection=false) {
  const y0 = FLOOR - 0.02, y1 = BOX.y1 + 0.06, wide = isWide();
  homeTarget.set(0, (y0 + y1) / 2, 0);
  const asp = Math.max(1, innerWidth) / Math.max(1, innerHeight);
  const { scale, width, yaw } = composition();
  const halfH = (y1-y0)/2 * scale, halfW = width;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  homeDist = Math.max(halfH / t, halfW / (t * (wide ? asp * 0.52 : asp)));
  // Portrait screens frame the marble from further away. Keep the fog
  // behind the sculpture at that distance as well.
  scene.fog.near = Math.max(1.9, homeDist+.34);
  scene.fog.far = scene.fog.near + 2.7;
  controls.maxDistance = Math.max(4,homeDist*1.35);
  controls.target.copy(homeTarget);
  if(keepDirection) {
    camera.position.sub(homeTarget).setLength(homeDist*Math.hypot(1,.12)).add(homeTarget);
  } else camera.position.set(homeDist * Math.sin(yaw), homeTarget.y + homeDist * .12, homeDist * Math.cos(yaw));
  controls.update();
}
function resize(e) {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  // setPixelRatio already resizes the drawing buffer.
  if (e!=='dpr') {
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); applyOffset();
    if (composer) composer.setSize(w, h);
    ARC?.setPortrait(isPortrait());
  }
  if (e?.type === 'resize' && !document.body.classList.contains('fallen')) {
    scene.background.dispose();
    scene.background = wall.value = canvasTex(backdrop());
  }
  const px = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  if (dust) { dust.uScale.value = px; sparks.uScale.value = px; }
  if (['carving','revealed','dropping-in'].includes(state) && e !== 'dpr') frameCamera(); // a resolution change keeps your view
}

// ---------- picking ----------
const ray = new THREE.Raycaster();
let pickPortrait;
// The scan is stationary until the head comes off. Group its original triangles
// by centre and keep the full bounds of each group, including crossing faces.
function portraitPicker(geometry) {
  const pos=geometry.attributes.position, idx=geometry.index;
  const groups=new Map();
  const a=new THREE.Vector3(), b=a.clone(), c=a.clone(), point=a.clone();
  function vertices(i) {
    a.fromBufferAttribute(pos,idx ? idx.getX(i) : i);
    b.fromBufferAttribute(pos,idx ? idx.getX(i+1) : i+1);
    c.fromBufferAttribute(pos,idx ? idx.getX(i+2) : i+2);
  }
  const count=idx ? idx.count : pos.count;
  for(let i=0;i<count;i+=3) {
    vertices(i);
    if(Math.max(a.y,b.y,c.y)<CUT) continue;
    const key=Math.floor((a.x+b.x+c.x)/.135)+64*Math.floor((a.y+b.y+c.y)/.135)
      +4096*Math.floor((a.z+b.z+c.z)/.135);
    let group=groups.get(key);
    if(!group) {
      group={box:new THREE.Box3(), faces:[]};
      groups.set(key,group);
    }
    group.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    group.faces.push(i);
  }
  return line=>{
    let nearest=null, best=Infinity;
    for(const {box,faces} of groups.values()) {
      if(!line.intersectsBox(box)) continue;
      for(const i of faces) {
        vertices(i);
        if(!line.intersectTriangle(a,b,c,false,point)) continue;
        const d=line.origin.distanceToSquared(point);
        if(d<best && inBust(point.x,point.y,point.z)) {
          best=d; nearest=point.clone();
        }
      }
    }
    return nearest && {point:nearest,distance:Math.sqrt(best),bust:true};
  };
}
function pick(ndc) {
  ray.setFromCamera(ndc, camera);
  const stone = quarry.pick(ray);
  let portrait = pickPortrait(ray.ray);
  const cap = ray.intersectObject(shoulderFaces, false)[0];
  if (cap && (!portrait || cap.distance < portrait.distance)) portrait = { ...cap, bust: true };
  if (stone && (!portrait || stone.distance < portrait.distance)) return stone;
  if (portrait) return portrait;
  return foot && ray.intersectObject(foot, false)[0];
}

// ---------- carving ----------
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const DUST = new THREE.Color(VAR.dust || '#ffffff'), SPARK = new THREE.Color(VAR.sparks || '#ffffff');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let revealDelay = 0;
let recoil = 0, recoilSpeed = 0;
function jolt(strength) {
  if (!reducedMotion) recoilSpeed = Math.max(-.28, recoilSpeed - strength);
}
function strike({ point, piece }) {
  if (uncut) {
    document.body.classList.add('carved');
    block.remove(uncut);
    uncut.geometry.dispose(); uncut.material.dispose(); uncut=null;
    if(document.documentElement.dataset.intro==='close') changeView(true,true);
    bust.visible = true;
    quarry.mesh.visible = true;
    if (foot) foot.visible = true;
  }
  const remaining = quarry.strike(point, piece, STRIKES - strikes);
  strikes++;
  sfx('stone', (remaining ? .91 : 1.15) / Math.sqrt(profile.pitch), point);
  shake = Math.max(shake, remaining ? .002 : .004);
  jolt((remaining ? .104 : .148)/profile.pitch);
  scatter(point, 17, .64);
  if (!remaining) {
    state = 'revealed';
    revealDelay = .65;
    sfx('reveal', 1, point, .41);
    setTimeout(() => {
      if (state !== 'revealed') return;
      if ($('touch')) $('touch').textContent = 'Tap the head.';
      else hint('tap the head');
    }, 1700);
  }
}

function scatter(point, count, force) {
  const outward = new THREE.Vector3().subVectors(point, bustCenter).normalize();
  for (let i = 0; i < count; i++) {
    tmp.copy(point);
    tmp.x += (rnd()-.5)*.018; tmp.y += (rnd()-.5)*.018; tmp.z += (rnd()-.5)*.018;
    tmp2.set(outward.x*.36 + (rnd()-.5)*.72, rnd()*.52, outward.z*.33 + (rnd()-.5)*.74);
    tmp2.multiplyScalar(force);
    dust.emit(tmp, tmp2, DUST, .008 + rnd()*.019, .42 + rnd()*.65,
      { grav: .38, drag: 2.6, grow: .034, alpha: .34 });
    if (i % 4 === 0) {
      tmp2.multiplyScalar(.18).setY(-.04-rnd()*.12);
      chips.emit(tmp, tmp2, .0016 + rnd()*rnd()*.0085);
    }
  }
}

function splinter(point, slip) {
  sfx('split', slip ? .13 : .44, point);
  scatter(point, slip ? 2 : 6, slip ? .19 : .43);
}
function crumble(point, speed) {
  // A second, shorter burst on contact. Keep grit close to the ground.
  for (let i = 0; i < 3; i++) {
    tmp.copy(point);
    tmp2.set((rnd()-.5)*.68, .08+rnd()*.48, (rnd()-.5)*.68);
    dust.emit(tmp, tmp2, DUST, .02 + rnd()*.048, .28 + rnd()*.32,
      { grav: 1, drag: 3.8, grow: .06, alpha: .36 });
    if (i === 0 && speed > 1.5) chips.emit(tmp, tmp2, .002 + rnd()*.005);
  }
}
function clatter(point, power, size, surface) {
  const kind = surface==='floor' ? 'land' : surface==='rubble' || surface==='fragment' ? 'rubble' : 'chip';
  const register = THREE.MathUtils.clamp(.035/size,.82,1.52);
  // Let the strike lead. Secondary contacts recede as the chips lose energy.
  const level = kind==='land' ? .25 : kind==='chip' ? .19 : .14;
  if (power > .115) {
    const force = Math.min(1.15,power/Math.sqrt(profile.pitch));
    sfx(kind, level*force, point, 0, register);
  }
  if (state === 'carving' || state === 'revealed') jolt(.014 * power);
  if (size>.033) scatter(point, 3, .17);
}

let shadowAge=0, shadowMoving=null;
function updateCarving(dt) {
  if (state==='carving'||state==='revealed') {
    if(view!==destination) {
      view=lerp(view,destination,1-Math.exp(-dt*6.8));
      if(Math.abs(view-destination)<.001) view=destination;
      applyOffset();frameCamera(true);
    }
  }
  revealDelay = Math.max(0, revealDelay - dt);
  // A short downward impulse with a damped return, independent of frame rate.
  const decay = Math.exp(-16*dt), sin = Math.sin(31*dt), cos = Math.cos(31*dt);
  const v = (recoilSpeed + 16*recoil)/31;
  recoilSpeed = decay * (recoilSpeed*cos - (31*recoil + 16*v)*sin);
  recoil = decay * (recoil*cos + v*sin);
  if (state==='arcade' || state==='going' || state==='dropping') return;
  const moving=quarry?.update(dt);
  if (state==='carving' || state==='revealed' || state==='cracking') {
    // Only moving stone changes the light's view. Keep a final settled map.
    renderer.shadowMap.autoUpdate=false;
    shadowAge+=dt;
    if (shadowMoving!==moving || (moving && shadowAge>=1/30-.001)) {
      renderer.shadowMap.needsUpdate=true;
      shadowAge=0;
    }
    shadowMoving=moving;
  } else {
    renderer.shadowMap.autoUpdate=true;
    shadowMoving=null;
  }
}

const DROP = { y: 0, v: 0, on: false };
function dropBlock() {
  state = 'dropping-in'; DROP.on = true; DROP.y = 1.5; DROP.v = 0; DROP.hits = 0; block.position.y = DROP.y;
}
function updateDropIn(dt) {
  if (!DROP.on) return;
  DROP.v -= 9.8 * dt; DROP.y += DROP.v * dt;
  if (DROP.y <= 0) {
    DROP.y = 0;
    if (DROP.v < -1) {
      const pw = Math.min(1.35, -DROP.v / 4);
      DROP.hits++;
      jolt(.25);
      if (DROP.hits === 1) sfx('plinth', .72 * pw, tmp.set(BOX.cx, CUT, BOX.cz));
      landing.fire(landKind, pw, CUT + 0.01);
      DROP.v *= -.035;
    }
    else {
      DROP.on = false; DROP.v = 0; state = 'carving';
      if (!ARC && !arcadeSteps) scheduleArc();
      const auto = Math.min(STRIKES, +(Q.get('auto') || 0));
      for (let i = 0; i < auto && state === 'carving'; i++) strike({ point: bustCenter.clone() });
      document.body.classList.add('loaded'); setTimeout(() => $('ph')?.remove(), 1000);
    }
  }
  block.position.y = DROP.y;
}
function knock() {
  if (state === 'falling' || state === 'down') return;
  pointer?.dispose(); pointer = null;
  state = 'falling'; hint('');
  document.body.classList.add('release');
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
    if (i % 6 === 0) chips.emit(tmp, tmp2.clone().multiplyScalar(.12).setY(-.06), .002 + rnd()*.004);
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
    // Move over the opening before crossing the floor. Pull back only
    // after clearing its underside, keeping the head in the shot.
    const above = 1 - smooth(FLOOR + .1, FLOOR - .85, p.y);
    const below = smooth(FLOOR - .22, FLOOR - 1.4, camera.position.y);
    camP.set(p.x + .15 * above, p.y + .9, p.z + .16 + 1.14 * above).lerp(ARC.camPos, k * below);
    const g = 1 - Math.exp(-dt * 3.2);
    // Hold focus through the first impact. Tilting up before the camera
    // has backed away would lose the head below the bottom of the frame.
    const reveal = smooth(2.5, 5.5, camera.position.z - p.z);
    camT.copy(p).lerp(ARC.camLook, reveal);
    controls.target.lerp(camT, 1 - Math.exp(-dt * 18));
    camera.position.x = lerp(camera.position.x, camP.x, 1 - Math.exp(-dt * 9));
    camera.position.y = lerp(camera.position.y, camP.y, g);
    camera.position.z = lerp(camera.position.z, camP.z, 1 - Math.exp(-dt * (below ? 3.2 : 13)));
    camera.lookAt(controls.target); return;
  }
  camT.copy(p); camT.y = Math.max(camT.y, FLOOR + 0.12);
  controls.target.lerp(camT, f);
  camP.copy(camT).add(new THREE.Vector3(0.35 * fall.dir.x, state === 'cracking' ? 0.75 : 0.32, state === 'cracking' ? 1.15 : 0.9));
  camera.position.lerp(camP, f * 0.8);
  camera.lookAt(controls.target);
}

// ---------- the floor gives way ----------
function floorGeo(hole) {
  const sh = new THREE.Shape([[-24, -24], [24, -24], [24, 24], [-24, 24]].map(([x, z]) => new THREE.Vector2(x, -z)));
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
function crackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}
function drawCracks(k, texture = CR.tex) {
  const c = texture.image.getContext('2d'), W = texture.image.width; c.clearRect(0, 0, W, W); c.lineCap = c.lineJoin = 'round';
  const P = ([x, z]) => [(x / DECAL + 0.5) * W, (z / DECAL + 0.5) * W];
  for (const pass of [0, 1]) for (const L of CR.lines) {
    const u = Math.max(0, Math.min(1, (k - L.delay) / 0.75)); if (u <= 0) continue;
    c.strokeStyle = pass ? 'rgba(4,3,3,.95)' : 'rgba(235,228,216,.22)'; c.lineWidth = pass ? L.w : L.w + 1.4;
    c.beginPath(); let d = 0; const lim = u * L.len;
    for (let i = 0; i < L.pts.length; i++) { const [px, py] = P(L.pts[i]); if (i) { const q = L.pts[i - 1]; d += Math.hypot(L.pts[i][0] - q[0], L.pts[i][1] - q[1]); } if (d > lim) break; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.stroke();
  }
  texture.needsUpdate = true;
}
function startCrack() {
  state = 'cracking'; CR.t = 0; CR.next = 0; document.body.classList.add('fallen');
  CR.c = new THREE.Vector3(headG.position.x, FLOOR, headG.position.z); CR.lines = genCracks();
  CR.tex = crackTexture();
  CR.prep = prepareBreak();
  CR.decal = new THREE.Mesh(new THREE.PlaneGeometry(DECAL, DECAL).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: CR.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  CR.decal.position.set(CR.c.x, FLOOR + 0.001, CR.c.z); scene.add(CR.decal);
}
function updateCrack(dt) {
  // If idle work was starved, finish one section per frame during the
  // 2.1-second crack instead of constructing the room at breakthrough.
  if (!ARC) buildArc();
  // One small job per frame, even on slow devices (dt is capped at 65 ms).
  CR.t += dt;
  while (CR.prep) {
    const step = CR.prep.next();
    if (step.done) { CR.pending = step.value; CR.prep = null; }
    if (CR.t <= 2.1) break; // drain only if a simulation skips ahead
  }
  if (CR.t > 2.1) return breakFloor();
  // Near the end of the camera move, partition settled rubble onto the
  // still-hidden shards. Moving pieces must stay in the simulation.
  const pending = CR.pending;
  if (CR.t >= 1.85 && pending && !pending.applyBed) {
    pending.applyBed = quarry.prepareBed(camera, (x, z) => slabAt(x, z, pending));
  }
  const k = CR.t / 1.9;
  // The crack grows in discrete segments. Avoid a full texture upload for identical frames.
  const step = Math.floor(k * 60);
  if (step !== CR.step) { CR.step = step; drawCracks(step / 60); }
  if (CR.t > CR.next) { CR.next = CR.t + 0.22 + rnd() * 0.25; sfx('creak', .45 + k*.48, CR.c); shake = Math.max(shake, 0.006 + k * 0.01); headG.position.y += 0.004; for (let i = 0; i < 10; i++) { const a = rnd() * 6.28, r = rnd() * 0.5 * k; tmp.set(CR.c.x + Math.cos(a) * r, FLOOR + 0.01, CR.c.z + Math.sin(a) * r); dust.emit(tmp, tmp2.set((rnd() - .5) * 0.2, 0.1 + rnd() * 0.2, (rnd() - .5) * 0.2), DUST, 0.01 + rnd() * 0.02, 1 + rnd(), { grav: 0.03, drag: 2.5, grow: 0.02, alpha: 0.4 }); } }
}
function breakFloor() {
  if (!ARC) buildArc(true);
  state = 'dropping'; fall.phase = 'drop'; fall.v.set(0, 0.4, 0); fall.wv.set((rnd() - .5) * 3, (rnd() - .5) * 2, (rnd() - .5) * 3); fall.hits = 0;
  sfx('collapse', 1.12); shake = 0.035; ARC.lightsOn();
  const c = CR.c;
  const { hole, geometry, shards, texture, applyBed } = CR.pending;
  CR.pending = null;
  CR.hole = hole;
  openHole(geometry);
  CR.shards = shards;
  for (const { m } of shards) scene.add(m);
  CR.tex.dispose();
  CR.decal.material.map = CR.tex = texture;
  quarry.collapse(camera, slabAt, applyBed);
  chips.collapse();
  ARC.shift(c.x - LAND.x, c.z - LAND.z); ARC.setShaft(c.x, c.z); // the arcade sits so the head lands in front of the pinball table
  for (let i = 0; i < 180; i++) { const a = rnd() * 6.28, r = rnd() * 0.45; tmp.set(c.x + Math.cos(a) * r, FLOOR, c.z + Math.sin(a) * r); dust.emit(tmp, tmp2.set(Math.cos(a) * 0.4, -0.2 - rnd() * 0.5, Math.sin(a) * 0.4), DUST, 0.015 + rnd() * 0.03, 1.5 + rnd(), { grav: 0.6, drag: 1.5, grow: 0.03, alpha: 0.45 }); if (i % 3 === 0) chips.emit(tmp, tmp2.multiplyScalar(1.5), 0.004 + rnd() * 0.01); }
}
// Keep the opening separate from the live collision surface until impact.
function prepareOpening(hole) {
  const T = 0.2, pos = [];
  for (let i = 0; i < hole.length; i++) { const [ax, az] = hole[i], [bx, bz] = hole[(i + 1) % hole.length]; pos.push(ax, FLOOR, az, bx, FLOOR, bz, bx, FLOOR - T, bz, ax, FLOOR, az, bx, FLOOR - T, bz, ax, FLOOR - T, az); }
  CR.rim.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  CR.rim.geometry.computeVertexNormals();
  const geometry = floorGeo(hole);
  CR.under.position.y = FLOOR - T;
  return geometry;
}
function openHole(geometry) {
  floorMesh.geometry.dispose();
  floorMesh.geometry = CR.under.geometry = geometry;
  ARC.group.visible = CR.rim.visible = CR.under.visible = true;
}
function* prepareBreak() {
  const n = 13, c = CR.c, hole = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + (rnd() - .5) * 0.3, r = 0.34 + rnd() * 0.16;
    hole.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]);
  }
  const geometry = prepareOpening(hole);
  const shards = [];
  yield;
  const texture = crackTexture();
  drawCracks(9, texture);
  const g = texture.image.getContext('2d'), W = texture.image.width;
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  for (const [x, z] of hole) g.lineTo(((x - c.x) / DECAL + 0.5) * W, ((z - c.z) / DECAL + 0.5) * W);
  g.closePath();
  g.fill();
  yield;
  renderer.initTexture(texture);
  yield;
  for (let i = 0; i < hole.length; i++) {
    const [ax, az] = hole[i], [bx, bz] = hole[(i + 1) % hole.length], mx = (c.x + ax + bx) / 3, mz = (c.z + az + bz) / 3;
    const shp = new THREE.Shape([[c.x, c.z], [ax, az], [bx, bz]].map(([x, z]) => new THREE.Vector2(x - mx, -(z - mz))));
    const geo = new THREE.ExtrudeGeometry(shp, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.05, 0);
    const m = new THREE.Mesh(geo, floorMat); m.position.set(mx, FLOOR, mz); m.castShadow = true;
    shards.push({ m, v: new THREE.Vector3((mx - c.x) * 0.8, -0.2 - rnd() * 0.6, (mz - c.z) * 0.8), w: new THREE.Vector3((rnd() - .5) * 6, (rnd() - .5) * 3, (rnd() - .5) * 6) });
    yield;
  }
  return { hole, geometry, shards, texture };
}
// The hole is a fan of triangles in the XZ plane, in the same order as the slabs.
function slabAt(x, z, opening = CR) {
  const { hole, shards } = opening, c = CR.c;
  x -= c.x; z -= c.z;
  if (x*x + z*z > .25) return null;
  for (let i = 0; i < shards.length; i++) {
    const a = hole[i], b = hole[(i + 1) % hole.length];
    const ax = a[0] - c.x, az = a[1] - c.z, bx = b[0] - c.x, bz = b[1] - c.z;
    const u = x*bz - z*bx, v = ax*z - az*x;
    if (u >= 0 && v >= 0 && u + v <= ax*bz - az*bx) return shards[i].m;
  }
  return null;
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
  if (!CR.shards.length) return;
  for (const { m, v, w } of CR.shards) {
    v.y -= 9.8 * dt;
    m.position.addScaledVector(v, dt);
    m.rotation.x += w.x * dt; m.rotation.y += w.y * dt; m.rotation.z += w.z * dt;
  }
  if (camera.position.y > FLOOR - .2 && state === 'dropping') return;
  // Once through the ceiling the gallery is out of shot for good.
  for (const { m } of CR.shards) {
    scene.remove(m);
    m.traverse(o => o.geometry.dispose());
  }
  CR.shards.length = 0;
  quarry.mesh.traverse(o => o.geometry?.dispose());
  block.visible = shoulders.visible = chips.mesh.visible = false;
  floorMesh.visible = CR.rim.visible = CR.under.visible = false;
  scene.remove(CR.decal);
  CR.decal.geometry.dispose(); CR.decal.material.dispose(); CR.tex.dispose();
  CR.decal = CR.tex = null;
}
// Bring in the arcade beat only as the floor gives way.
function hints() {
  const below = state === 'arcade' || state === 'going';
  const now = mixer.time;
  if (now == null || (!below && state !== 'dropping')) return;
  // Schedule on the audio clock. Skip missed beats after a pause.
  if (beatT < now) beatT = now;
  if (beatT > now + .09) return;
  const delay = beatT - now;
  sfx('beat', below ? .095 : .045, null, delay);
  if (below && beatN % 2) sfx('hat', .045, null, delay + .25);
  beatN++;
  beatT += .5;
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
  window.saveStop?.('blockhead', '#arcade' + (FROM_GAME ? '-' + FROM_GAME : ''));
  $('ph')?.remove();
  state = 'arcade'; setArcadeLevel(1); document.body.classList.add('fallen', 'arcade'); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  ARC.setPortrait(isPortrait());
  ARC.lightsOn(); for (const [l] of GL.list) l.visible = false; // the gallery lights are dark down here anyway: stop shading them
  controls.target.copy(ARC.camLook); camera.position.copy(camera.position);
}
const mPos = (m, v = new THREE.Vector3()) => m.grp.getWorldPosition(v);
function goTo(m) {
  if (state !== 'arcade') return; state = 'going'; window.saveStop?.('blockhead', '#arcade-' + m.id); sfx('coin', 1); hoverLabel(null); ARC.start(m.id); ARC.setHover(m.id);
  const w = mPos(m), from = camera.position.clone(), look0 = controls.target.clone(), to = new THREE.Vector3(w.x, Y_ARC + 1.3, w.z + 1.25), lookTo = new THREE.Vector3(w.x, Y_ARC + 1.2, w.z - 0.2); let t = -0.45; // a beat for PRESS START, then in
  const step = () => { t += 1 / 60 / 0.8; const e = smooth(0, 1, t); camera.position.lerpVectors(from, to, e); controls.target.lerpVectors(look0, lookTo, e); camera.lookAt(controls.target); document.body.style.setProperty('--fade', Math.max(0, (e - 0.35) / 0.65).toFixed(3));
    if (t < 1) requestAnimationFrame(step); else location.href = `bust/arcade/${m.id}.html${mixer.enabled ? '' : '?sound=0'}`; };
  document.body.classList.add('leaving'); step();
}
// the wall's high score board, full screen, starting on whichever game it was showing
function openBoard() {
  if (!boardView || boardView.isOpen) return; sfx('blip', 0.5);
  onBoard = false; ARC.board.setHover(false); hoverLabel(hovered || focusM); renderer.domElement.style.cursor = 'default';
  boardView.open(ARC.board.game, ARC.board.screenPos(camera));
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
  const hole = []; for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2, r = 0.34 + rnd() * 0.16; hole.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]); } openHole(prepareOpening(hole)); ARC.setShaft(c.x, c.z);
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
// ---------- input ----------
const ndc = new THREE.Vector2();
function toNdc(e) { const r = renderer.domElement.getBoundingClientRect(); return ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
let hovered = null, focusM = null, onBoard = false, boardView = null; const BOARD_PICK = { title: 'HIGH SCORES', blurb: 'Click for the full top 10s.' }; const MOUSE = { x: 0, y: 0 }, camGoalA = new THREE.Vector3(), lookGoalA = new THREE.Vector3(), tmpA = new THREE.Vector3();
let pointer;
function bindInput() {
  const el = renderer.domElement;
  let down = null;
  if (!START_IN_ARCADE) pointer = mountPointer(el, Q.get('tools'));
  boardView = mountBoardView();
  // a click is a strike unless it was the end of a drag (turning the statue)
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('click', e => {
    const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0; down = null;
    if (moved > 6) return;
    const { x, y } = toNdc(e);
    if (pointer && !reducedMotion && (state === 'carving' || state === 'revealed')) {
      const phase = state;
      pointer.swing(e, () => { if (phase === state) clickAt(x, y); });
    } else clickAt(x, y);
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { MOUSE.x = e.clientX / innerWidth * 2 - 1; MOUSE.y = -(e.clientY / innerHeight * 2 - 1); }
    if (state !== 'arcade') return;
    ray.setFromCamera(toNdc(e), camera); const b = ARC.board.hit(ray), m = b ? null : ARC.hitTest(ray); // board first: from low cameras a cabinet's hit box covers it
    if (m !== hovered || b !== onBoard) {
      if (m && m !== hovered) sfx('blip', 0.4); else if (b && !onBoard) sfx('blip', 0.25);
      hovered = m; onBoard = b; if (m) focusM = null; ARC.setHover(m ? m.id : focusM && focusM.id); ARC.board.setHover(b);
      hoverLabel(m || (b ? BOARD_PICK : focusM)); el.style.cursor = m || b ? 'pointer' : 'default';
    }
  });
  $('again')?.addEventListener('click', () => { location.hash = ''; location.reload(); });
  mixer.attach($('mute'));
  addEventListener('keydown', e => {
    if (state !== 'arcade') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepFocus(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); stepFocus(1); }
    else if ((e.key === 'Enter' || e.key === ' ') && (focusM || hovered) && !document.activeElement?.matches('button,a,input')) { e.preventDefault(); goTo(focusM || hovered); }
  });
  let sw = null; el.addEventListener('pointerdown', e => { if (state === 'arcade') sw = { x: e.clientX, t: performance.now() }; });
  el.addEventListener('pointerup', e => { if (!sw || state !== 'arcade') return; const dx = e.clientX - sw.x; if (Math.abs(dx) > 50 && performance.now() - sw.t < 600) stepFocus(dx < 0 ? 1 : -1); sw = null; });
  document.querySelectorAll('.nudge').forEach(b => b.addEventListener('click', () => { if (state === 'arcade') stepFocus(b.classList.contains('next') ? 1 : -1); }));
  document.querySelectorAll('[data-game]').forEach(b => b.addEventListener('click', () => { const m = ARC?.machines.find(m => m.id === b.dataset.game); if (m) goTo(m); }));
}
function clickAt(x, y) {
  ndc.set(x, y);
  if (state === 'carving') { const h = pick(ndc); if (h) strike(h); }
  else if (state === 'revealed') { const h = pick(ndc); if (!revealDelay && h && h.bust) knock(); }
  else if (state === 'arcade') {
    ray.setFromCamera(ndc, camera);
    if (ray.intersectObject(headG, true).length) return poke();
    if (ARC.board.hit(ray)) return openBoard(); // before the machines, whose hit boxes reach up in front of it on a phone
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
  if (raw > 1 || document.hidden) return;
  raw=Math.min(raw,.16);
  ema += (raw - ema) * 0.1; since += raw; clockT += raw; if (since < 1) return; since = 0;
  if (ema > 1 / 48 && dpr > 0.6) { if (clockT - lastUp < 5) cap = Math.max(0.6, dpr - 0.1); dpr = Math.max(0.6, dpr - 0.2); good = 0; renderer.setPixelRatio(dpr); resize('dpr'); }
  else if (ema < 1 / 57 && dpr < cap - 1e-6 && ++good >= 4) { dpr = Math.min(cap, dpr + 0.1); good = 0; lastUp = clockT; renderer.setPixelRatio(dpr); resize('dpr'); }
}
const shakeOffset=new THREE.Vector3();
let UTS = null, utN = 0;
function loop() {
  const raw = clock.getDelta(), t = clock.elapsedTime;
  const dt = Math.min(.065, raw);
  govern(raw);
  if (state === 'carving' || state === 'revealed' || state === 'loading' || state === 'dropping-in') controls.update(); else if (state !== 'arcade' && state !== 'going') updateFall(dt);
  updateDropIn(dt); updateCarving(dt);
  if (state === 'arcade') {
    // Keep the outside cabinets in view on laptop screens.
    let fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.497 / camera.aspect)), 30, 38);
    if (isPortrait()) {
      fov = 52; const m = focusM || ARC.machines[1], w = mPos(m, tmpA);
      // Leave room above the controls for the deepest cabinet (the bowling lane).
      camGoalA.set(w.x + Math.sin(t * 0.21) * 0.04, Y_ARC + 1.45, w.z + 3.55);
      lookGoalA.set(w.x, Y_ARC + 0.72, w.z - 0.2);
    } else {
      const sel = hovered || focusM, hx = sel ? (mPos(sel, tmpA).x - ARC.camLook.x) : 0;
      camGoalA.copy(ARC.camPos).add(tmpA.set(MOUSE.x * 0.32 + Math.sin(t * 0.21) * 0.06 + hx * 0.12, MOUSE.y * 0.12 + Math.sin(t * 0.17) * 0.03, 0));
      lookGoalA.copy(ARC.camLook).add(tmpA.set(MOUSE.x * 0.45 + hx * 0.35, MOUSE.y * 0.09, 0));
    }
    const f = 1 - Math.exp(-dt * 2.2); camera.position.lerp(camGoalA, f); controls.target.lerp(lookGoalA, f); camera.lookAt(controls.target);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * f; camera.updateProjectionMatrix(); applyOffset(); }
  }
  if (state === 'arcade' || state === 'going') headInArcade(dt, t);
  if (!['carving', 'revealed', 'loading', 'dropping-in'].includes(state) && LAY.k > 0) { LAY.k = Math.max(0, LAY.k - dt * 0.9); applyOffset(); }
  updateShards(dt); ARC?.update(dt, t); hints();
  landing.update(dt); chips.update(dt); dust.update(dt); sparks.update(dt);
  if (!UTS || ++utN % 90 === 0) { UTS = new Set(); scene.traverse(o => { const u = o.material?.userData?.uTime; if (u) UTS.add(u); }); }
  for (const u of UTS) u.value = t;
  shake = reducedMotion ? 0 : shake * Math.exp(-dt * 12);
  const sv = shakeOffset.set((rnd() - .5) * shake, (rnd() - .5) * shake, 0);
  sv.y += recoil;
  camera.position.add(sv);
  if (composer && (state === 'arcade' || state === 'going' || state === 'dropping')) composer.render();
  else renderer.render(scene, camera);
  camera.position.sub(sv);
  requestAnimationFrame(loop);
}

// A submitted draw can still be compiling on the GPU several frames later.
// Poll without blocking the page, and bound the wait on slow or lost contexts.
async function waitForOpening() {
  const gl = renderer.getContext();
  const fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return new Promise(requestAnimationFrame);
  gl.flush();
  const deadline = performance.now() + 1800;
  do {
    await new Promise(requestAnimationFrame);
  } while (performance.now() < deadline && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(fence);
}

async function start() {
  const controller = new AbortController();
  const data = BASE && !START_IN_ARCADE && !Q.has('model') ? fetchBlock(controller.signal) : null;
  await setup();
  if (START_IN_ARCADE) {
    buildArc(true);
    instantArcade();
  } else {
    // Never let an optional cache request stall the opening on a slow link.
    const timeout = setTimeout(() => controller.abort(), 250);
    const buffer = await data;
    clearTimeout(timeout);
    await prepBlock(buffer);
    await waitForOpening();
    dropBlock();
  }
  clock.start();
  setTimeout(() => document.body.classList.add('ready'), 60); // the empty gallery fades in; the block follows // after the first frame has drawn
  hint('');
  loop();
  /* ?land=...: show the landing picker; each pick drops the uncarved block again */
  if (Q.has('land') && !START_IN_ARCADE) mountPicker(landKind, kind => { landKind = kind; if (uncut && (state === 'carving' || state === 'dropping-in')) dropBlock(); });
  window.CHISEL = { ready: true, get study(){return profile.id;}, stats:()=>quarry?.stats(), renderer, scene, get composer() { return composer; }, BLOOM, fall, headG, camera, controls, get ARC() { return ARC; }, CR, LAY, prep: () => DROP, sim(sec, dt = 1 / 60) { for (let t = 0; t < sec; t += dt) { updateDropIn(dt); updateCarving(dt); if (!['carving', 'revealed', 'arcade', 'going', 'loading', 'dropping-in'].includes(state)) updateFall(dt); if (!['carving', 'revealed', 'loading', 'dropping-in'].includes(state) && LAY.k > 0) { LAY.k = Math.max(0, LAY.k - dt * 0.9); applyOffset(); } updateShards(dt); ARC?.update(dt, t); landing.update(dt); chips.update(dt); dust.update(dt); sparks.update(dt); } }, clickAt, knock, goTo, get state() { return state; }, get strikes() { return strikes; }, comHead, bustCenter, box: BOX };
}
start().catch(e => { if (msg) msg.textContent = 'error: ' + e.message; console.error(e); });
