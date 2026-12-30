import { createSound } from '../sound.js';
// Shared kit for the BlockHead arcade games (and the lab's bust game mockups): the Carrara head (fresh off the plinth), museum materials,
// cannon-es physics helpers, dust, sound and a few HUD bits. Floor is y = 0, metres.
import * as THREE from 'three';
import { BUST, loadCarraraSatin } from '../carrara.js';
import * as CANNON from 'cannon-es';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
export { THREE, CANNON };

export const CUT = 1.30, NECK = 1.50;
export const PLINTH = { w: 0.58, d: 0.44, h: 0.261 }; // same plinth as the chisel page; h = top surface
const Q = new URLSearchParams(location.search);
const mixer = createSound(Q);
export { mixer };
let rs = 4242; export const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;

// ---------- materials ----------
const NOISE = /* glsl */`
float h3(vec3 p){p=fract(p*0.3183099+.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;
const STONES = {
  carrara: { rough: 0.32, coat: 0.5, glsl: `vec3 stone(vec3 p, inout float r){
      float n = fbm(p*3.0);
      float v = abs(sin((p.x*1.3+p.y*2.1+p.z*0.7)*9.0 + n*9.0));
      float fine = abs(sin((p.x*-0.8+p.y*1.4+p.z*1.9)*23.0 + fbm(p*7.0)*7.0));
      float vein = pow(1.0-v, 10.0)*0.75 + pow(1.0-fine, 22.0)*0.35;
      vec3 base = mix(vec3(0.93,0.92,0.89), vec3(0.97,0.96,0.94), fbm(p*11.0));
      return mix(base, vec3(0.42,0.43,0.45), clamp(vein,0.,1.)); }` },
  plaster: { rough: 0.95, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.9,0.89,0.86)*(0.97+0.05*vnoise(p*300.0)); }` },
  wall: { rough: 0.95, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.78,0.74,0.68)*(0.95+0.08*fbm(p*4.0)); }` }, // painted plaster
  nero: { rough: 0.2, coat: 0.9, glsl: `vec3 stone(vec3 p, inout float r){
      float v = abs(sin((p.x*1.6-p.y*1.1+p.z*0.9)*7.0 + fbm(p*2.6)*11.0));
      vec3 c = mix(vec3(0.02,0.02,0.022), vec3(0.05,0.045,0.05), fbm(p*9.0));
      return mix(c, vec3(0.85,0.62,0.28), pow(1.0-v,22.0)*0.7); }` },
  tiles: { rough: 0.2, coat: 0.8, glsl: `vec3 stone(vec3 p, inout float r){
      vec2 q = p.xz / 0.6; vec2 c = floor(q); vec2 f = fract(q);
      float checker = mod(c.x + c.y, 2.0);
      float n = fbm(p*2.5 + vec3(c.x*1.7, 0., c.y*2.3));
      float v = abs(sin((p.x*1.3+p.z*2.1)*7.0 + n*9.0));
      vec3 white = mix(mix(vec3(0.90,0.89,0.86), vec3(0.95,0.94,0.92), fbm(p*9.0)), vec3(0.5,0.5,0.52), pow(1.0-v,10.0)*0.6);
      vec3 black = mix(vec3(0.035,0.033,0.037), vec3(0.62,0.6,0.56), pow(1.0-v,16.0)*0.45);
      vec3 col = mix(white, black, checker);
      float e = min(min(f.x,1.-f.x), min(f.y,1.-f.y));
      float grout = smoothstep(0.004, 0.012, e);
      r = mix(0.7, 0.18, grout);
      return mix(vec3(0.3,0.28,0.25), col, grout); }` },
  lane: { rough: 0.15, glsl: `vec3 stone(vec3 p, inout float r){
      float board = floor(p.x / 0.105);
      float n = fbm(vec3(p.x*20.0, 0.0, p.z*0.6) + board*3.1);
      vec3 c = mix(vec3(0.92,0.9,0.86), vec3(0.84,0.82,0.78), n) * (0.97 + 0.05*h3(vec3(board)));
      return c * mix(0.86, 1.0, smoothstep(0.0015, 0.004, min(fract(p.x/0.105), 1.0-fract(p.x/0.105))*0.105)); }` },
  brass: { rough: 0.3, metal: 1, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.95,0.72,0.36)*(0.9+0.1*fbm(p*30.0)); }` },
  velvet: { rough: 0.9, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.42,0.04,0.07)*(0.85+0.2*fbm(p*40.0)); }` },
  felt: { rough: 1.0, glsl: `vec3 stone(vec3 p, inout float r){ return vec3(0.18,0.36,0.22)*(0.9+0.15*vnoise(p*500.0)); }` },
};
// Every stone pattern above is computed ONCE into a texture when first used, then drawn as a plain textured
// surface. (Running those noise functions per pixel per frame was what made the games crawl.)
let RENDERER = null;
const TEX = {};
const PLAIN = { plaster: { color: 0xe6e3dc, rough: 0.95 }, velvet: { color: 0x6b0a12, rough: 0.9 }, brass: { color: 0xe0a84e, rough: 0.3, metal: 1 }, felt: { color: 0x2e5c38, rough: 1 } };
const PATCH = 3; // metres of stone per texture repeat
const QSCENE = new THREE.Scene(), QCAM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const QUAD = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); QUAD.frustumCulled = false; QSCENE.add(QUAD);
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
function target(w, h, { mips = true, wrap = THREE.MirroredRepeatWrapping } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace, depthBuffer: false, generateMipmaps: mips,
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap });
  rt.texture.anisotropy = Math.min(8, RENDERER.capabilities.getMaxAnisotropy());
  return rt;
}
function draw(scene, cam, rt, clear = true) {
  const prev = RENDERER.getRenderTarget(), cc = RENDERER.getClearColor(new THREE.Color()), ca = RENDERER.getClearAlpha();
  RENDERER.setRenderTarget(rt); RENDERER.setClearColor(0x000000, 0); if (clear) RENDERER.clear();
  RENDERER.render(scene, cam);
  RENDERER.setRenderTarget(prev); RENDERER.setClearColor(cc, ca);
}
function fsMat(frag, uniforms = {}) { return new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }); }
const TILES_MAIN = `
  vec2 q = vUv*4.0; vec2 c = floor(q); vec2 f = fract(q);
  float checker = mod(c.x + c.y, 2.0);
  vec3 p = vec3(f.x*0.6, 0.0, f.y*0.6) + vec3(hh(c)*13.0, 0.0, hh(c+7.0)*17.0);   // each tile is its own slab
  float n = fbm(p*2.5);
  float v = abs(sin((p.x*1.3+p.z*2.1)*7.0 + n*9.0));
  vec3 white = mix(mix(vec3(0.90,0.89,0.86), vec3(0.95,0.94,0.92), fbm(p*9.0)), vec3(0.5,0.5,0.52), pow(1.0-v,10.0)*0.6);
  vec3 black = mix(vec3(0.035,0.033,0.037), vec3(0.62,0.6,0.56), pow(1.0-v,16.0)*0.45);
  col = mix(white, black, checker);
  float e = min(min(f.x,1.-f.x), min(f.y,1.-f.y));
  col = mix(vec3(0.3,0.28,0.25), col, smoothstep(0.004, 0.012, e));`;
function bakeStone(kind) {
  if (TEX[kind]) return TEX[kind];
  const S = STONES[kind], tiles = kind === 'tiles', size = tiles || kind === 'carrara' ? 2048 : 1024;
  const rt = target(size, size, { wrap: THREE.RepeatWrapping });
  const m = fsMat(`varying vec2 vUv; ${NOISE} ${S.glsl}
    float hh(vec2 c){ return fract(sin(dot(c, vec2(127.1,311.7)))*43758.5453); }
    void main(){ float r = 0.5; vec3 col;
      ${tiles ? TILES_MAIN : `// wrap the patch around a closed loop in 3D so the texture tiles with no seam and no mirroring
        vec2 a = vUv*6.2831853; float R = ${PATCH}.0/6.2831853*2.5;
        col = stone(R*vec3(cos(a.x), sin(a.x) + cos(a.y), sin(a.y)) + vec3(3.1, 0.0, 1.7), r);`}
      gl_FragColor = vec4(col, 1.0); }`);
  QUAD.material = m; draw(QSCENE, QCAM, rt); m.dispose();
  return (TEX[kind] = rt.texture);
}
// bake a stone onto a mesh's own UVs (the head), with the photo pressed in, then bleed the edges so seams don't show
function bakeUV(geo, kind, photo, detail, size = 2048) {
  const S = STONES[kind];
  const m = new THREE.ShaderMaterial({
    uniforms: { uPhoto: { value: photo }, uDetail: { value: photo ? detail : 0 } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vO; varying vec2 vUv; void main(){ vO = position; vUv = uv; gl_Position = vec4(uv*2.0-1.0, 0., 1.); }',
    fragmentShader: `varying vec3 vO; varying vec2 vUv; uniform sampler2D uPhoto; uniform float uDetail; ${NOISE} ${S.glsl}
      void main(){ float r = 0.5; vec3 c = stone(vO, r);
        if(uDetail > 0.0){
          float l = dot(texture2D(uPhoto, vUv, 1.0).rgb, vec3(0.3,0.59,0.11));
          float lb = dot(texture2D(uPhoto, vUv, 4.0).rgb, vec3(0.3,0.59,0.11));
          float hp = clamp((l - lb)*2.4 + 0.5, 0.0, 1.0);
          c *= mix(1.0, clamp(0.74 + 0.52*hp, 0.62, 1.12) * mix(0.9, 1.0, smoothstep(0.05, 0.45, lb)), uDetail);
        }
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sc = new THREE.Scene(), mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; sc.add(mesh);
  let a = target(size, size, { mips: false, wrap: THREE.ClampToEdgeWrapping }), b = target(size, size, { mips: false, wrap: THREE.ClampToEdgeWrapping });
  draw(sc, QCAM, a);
  const dil = fsMat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
    void main(){ vec4 c = texture2D(t, vUv); if(c.a > 0.5){ gl_FragColor = c; return; }
      vec4 s = vec4(0.);
      for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec4 n = texture2D(t, vUv + vec2(float(x),float(y))*px); if(n.a > 0.5) s += vec4(n.rgb, 1.); }
      gl_FragColor = s.a > 0. ? vec4(s.rgb/s.a, 1.) : vec4(0.); }`, { t: { value: null }, px: { value: new THREE.Vector2(1 / size, 1 / size) } });
  QUAD.material = dil;
  for (let i = 0; i < 6; i++) { dil.uniforms.t.value = a.texture; draw(QSCENE, QCAM, b); [a, b] = [b, a]; }
  const out = target(size, size, { wrap: THREE.ClampToEdgeWrapping });
  dil.uniforms.t.value = a.texture; draw(QSCENE, QCAM, out);
  a.dispose(); b.dispose(); m.dispose(); dil.dispose();
  return out.texture;
}
const CAPS = sh => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    if(!gl_FrontFacing){ // the broken neck: a flat cut face
      reflectedLight.directDiffuse = diffuseColor.rgb*0.62; reflectedLight.indirectDiffuse = vec3(0.);
      reflectedLight.directSpecular = vec3(0.); reflectedLight.indirectSpecular = vec3(0.);
    }`);
};
// space 'world': UVs are re-projected from world position when the app starts (static things),
// 'object': the geometry's own UVs. `map` (a texture already baked onto the mesh's UVs) skips the stone bake.
export function stoneMat(kind, { space = 'object', map = null, caps = false, emissive = null } = {}) {
  const S = STONES[kind] || {}, P = PLAIN[kind];
  const m = new THREE.MeshStandardMaterial({ color: P ? P.color : 0xffffff, roughness: P ? P.rough : (S.rough ?? 0.4), metalness: P ? (P.metal ?? 0) : (S.metal ?? 0), side: caps ? THREE.DoubleSide : THREE.FrontSide });
  if (!P) m.map = map || bakeStone(kind);
  if (map?.name === 'CarraraSatin') m.roughness = 0.36;
  if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 0.6; }
  if (caps) m.onBeforeCompile = CAPS;
  if (space === 'world' && !P) m.userData.patch = kind === 'tiles' ? 2.4 : PATCH;
  return m;
}
// box-project world position into UVs (metres / patch), so stone is the same scale on every wall and plinth
export function worldUV(mesh, patch) {
  const g = mesh.geometry; if (!g.attributes.uv || !g.attributes.normal) return;
  mesh.updateMatrixWorld(true);
  const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(nm);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ay >= ax && ay >= az) UV.setXY(i, v.x / patch, v.z / patch);
    else if (ax >= az) UV.setXY(i, v.z / patch, v.y / patch);
    else UV.setXY(i, v.x / patch, v.y / patch);
  }
  UV.needsUpdate = true;
}

// ---------- app (renderer, museum light, loop) ----------
export function createApp({ bg = ['#3d3832', '#0e0c0a'], exposure = 0.85, env = 0.28, fov = 45, fog = null, bloom = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  RENDERER = renderer;
  renderer.debug.checkShaderErrors = false; // reading each shader's log makes the browser finish them one at a time
  const MAX_DPR = Math.min(1.5, devicePixelRatio); let dpr = MAX_DPR;
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const c = document.createElement('canvas'); c.width = 600; c.height = 750;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(300, 315, 20, 300, 315, 585);
  gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); g.fillStyle = gr; g.fillRect(0, 0, 600, 750);
  scene.background = new THREE.CanvasTexture(c); scene.background.colorSpace = THREE.SRGBColorSpace;
  if (fog) scene.fog = new THREE.Fog(fog[0], fog[1], fog[2]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = env;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.03, 80);
  const key = new THREE.DirectionalLight(0xfff1e0, 3.0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 14 });
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xffe6cc, 0.4); fill.position.set(4, 3, 5); scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x2a2420, 0.35));
  const KEY_OFF = new THREE.Vector3(-2.2, 5, 2.6);
  const app = {
    renderer, scene, camera, key, frame: [], t: 0,
    // keep the shadow camera centred on the action
    lightAt(v) { key.position.copy(v).add(KEY_OFF); key.target.position.copy(v); },
    onFrame(fn) { this.frame.push(fn); },
  };
  app.lightAt(new THREE.Vector3());
  const resize = () => {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    app.pxScale = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    app.composer?.setSize(w, h);
    app.frame.forEach(f => f.resize?.());
  };
  addEventListener('resize', resize); resize();
  const clock = new THREE.Clock();
  // adaptive resolution: if frames are slow, render fewer pixels; creep back up when there's headroom
  // with hysteresis: if a step up is followed by a drop within a few seconds, that level becomes the ceiling, so the
  // resolution doesn't flip-flop (every change reallocates the render targets, which is itself a hitch)
  let ema = 1 / 60, since = 0, good = 0, cap = MAX_DPR, lastUp = -99, clockT = 0;
  const govern = dt => {
    ema += (dt - ema) * 0.1; since += dt; clockT += dt;
    if (since < 1) return; since = 0;
    if (ema > 1 / 48 && dpr > 0.6) { if (clockT - lastUp < 5) cap = Math.max(0.6, dpr - 0.1); dpr = Math.max(0.6, dpr - 0.2); good = 0; renderer.setPixelRatio(dpr); resize(); }
    else if (ema < 1 / 57 && dpr < cap - 1e-6 && ++good >= 4) { dpr = Math.min(cap, dpr + 0.1); good = 0; lastUp = clockT; renderer.setPixelRatio(dpr); resize(); }
  };
  // Warm up before the first frame. Left alone, three.js compiles every shader the moment it's first drawn, one at a
  // time on the main thread: 20+ programs at 0.1-0.9 s each on Metal with a cold shader cache, so the games froze or
  // stuttered right as they appeared. compileAsync hands them to the browser to compile in parallel in the background.
  // A shader's variant depends on where it draws: into a render target (no tone mapping, linear) or onto the canvas.
  const quad = new THREE.PlaneGeometry(), offscreen = new THREE.WebGLRenderTarget(1, 1);
  const holder = mats => { const s = new THREE.Scene(); for (const m of mats) s.add(new THREE.Mesh(quad, m)); return s; };
  // lit = compile against the scene's lights (anything drawn as part of the scene); unlit = a full-screen pass,
  // which three.js draws as a scene of its own with no lights
  const compileFor = (target, root, lit = true) => {
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(target);
    try { return renderer.compileAsync(root, camera, lit ? scene : root); } finally { renderer.setRenderTarget(prev); }
  };
  // Call again with anything added to the scene later (or { materials } not in it yet) to avoid a hitch then.
  app.warm = async ({ root = scene, materials = [] } = {}) => {
    const extra = holder(materials), textures = new Set();
    const grab = m => { for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture) textures.add(v); };
    for (const r of [root, extra]) r.traverse(o => { for (const m of [o.material].flat()) if (m) grab(m); });
    if (scene.background?.isTexture) textures.add(scene.background);
    for (const t of textures) renderer.initTexture(t); // upload now rather than mid-frame
    // with bloom the scene draws into the composer's buffer, otherwise straight onto the canvas
    const into = app.composer ? app.composer.readBuffer : null;
    await Promise.all([compileFor(into, root), materials.length && compileFor(into, extra)]);
  };
  // The parts of a frame that aren't materials in the scene: the shadow pass, the background and post-processing.
  // three.js shares one program between materials with identical settings, so compiling look-alikes here is enough.
  // Returns the stand-ins, which must outlive the first real frame (disposing them would drop the shared programs).
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const warmPipeline = () => {
    const temp = [], jobs = [], into = app.composer ? app.composer.readBuffer : null;
    // shadow pass: the depth shader takes the caster's side, map and instancing (as three's WebGLShadowMap does)
    if (renderer.shadowMap.enabled) {
      const casters = new THREE.Scene(), seen = new Set();
      scene.traverse(o => {
        if (!o.isMesh || !o.castShadow) return;
        for (const m of [o.material].flat()) {
          if (!m) continue;
          const side = m.shadowSide ?? SHADOW_SIDE[m.side];
          const key = [o.isInstancedMesh, side, !!m.map, !!m.alphaMap, m.alphaTest > 0, !!o.instanceColor, !!o.geometry.morphAttributes.position].join();
          if (seen.has(key)) continue; seen.add(key);
          const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side, map: m.map, alphaMap: m.alphaMap, alphaTest: m.alphaTest });
          const h = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, d, 1) : new THREE.Mesh(o.geometry, d);
          if (o.instanceColor) h.instanceColor = o.instanceColor;
          casters.add(h); temp.push(d);
        }
      });
      jobs.push(compileFor(offscreen, casters));
    }
    // a flat background texture is drawn by a quad three.js makes on first use
    const bg = scene.background;
    if (bg?.isTexture && !bg.isCubeTexture && bg.mapping === THREE.UVMapping) {
      const S = THREE.ShaderLib.background, m = new THREE.ShaderMaterial({ name: 'BackgroundMaterial', uniforms: THREE.UniformsUtils.clone(S.uniforms),
        vertexShader: S.vertexShader, fragmentShader: S.fragmentShader, side: THREE.FrontSide, depthTest: false, depthWrite: false, fog: false });
      m.uniforms.t2D.value = bg; Object.defineProperty(m, 'map', { get() { return this.uniforms.t2D.value; } });
      m.toneMapped = THREE.ColorManagement.getTransfer(bg.colorSpace) !== THREE.SRGBTransfer;
      jobs.push(compileFor(into, holder([m]))); temp.push(m);
    }
    // post-processing passes
    const passes = (app.composer?.passes ?? []).filter(p => p.enabled), last = passes[passes.length - 1], off = [];
    for (const pass of passes) {
      if (pass === last && pass.fsQuad && pass.material) { // the output pass picks its defines on its first render: let it, without drawing
        const draw = pass.fsQuad.render, prev = renderer.getRenderTarget();
        pass.fsQuad.render = () => { }; try { pass.render(renderer, offscreen, offscreen); } finally { pass.fsQuad.render = draw; renderer.setRenderTarget(prev); }
        jobs.push(compileFor(null, holder([pass.material]), false)); continue;
      }
      // (skipping plain basic materials: bloom keeps one only for when it is itself the last pass)
      for (const v of Object.values(pass)) for (const m of [v].flat()) if (m?.isMaterial && !m.isMeshBasicMaterial) off.push(m);
    }
    if (off.length) jobs.push(compileFor(offscreen, holder(off), false));
    return Promise.all(jobs).then(() => temp);
  };
  app.start = async () => {
    scene.traverse(o => { if (o.isMesh && o.material?.userData?.patch) worldUV(o, o.material.userData.patch); });
    let note = null, temp = [];
    if (!document.getElementById('msg')) { note = document.createElement('div'); note.id = 'msg'; note.textContent = 'warming up…'; document.body.appendChild(note); }
    try { [, temp] = await Promise.all([app.warm(), warmPipeline()]); } catch (e) { console.warn('shader warm-up skipped', e); }
    // one real frame before the clock starts: anything the stand-ins didn't cover is compiled here, not mid-game
    if (app.composer) app.composer.render(); else renderer.render(scene, camera);
    temp.forEach(m => m.dispose());
    note?.remove();
    const loop = () => {
      const raw = clock.getDelta(), dt = Math.min(0.05, raw); app.t += dt;
      for (const f of app.frame) f(dt, app.t);
      if (app.composer) app.composer.render(); else renderer.render(scene, camera);
      if (raw < 0.25) govern(raw);
      requestAnimationFrame(loop);
    };
    resize(); loop();
  };
  app.dpr = () => dpr;
  if (bloom) { // glow for lights: [strength, radius, threshold]
    app.composer = new EffectComposer(renderer);
    app.composer.addPass(new RenderPass(scene, camera));
    app.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), ...bloom); app.composer.addPass(app.bloom);
    app.composer.addPass(new OutputPass());
  }
  // fixed-step for tests when the tab is hidden
  app.sim = (sec, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) { app.t += dt; for (const f of app.frame) f(dt, app.t); } };
  return app;
}

// ---------- the bust ----------
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loadGltf = url => new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej));
function bake(root) {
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
  return { geo, map: mesh.material.map };
}
const SH = { a: 1.25, xr: 0.13, xl: -0.13 };
const inBust = (x, y) => y > CUT && y > CUT + SH.a * (x - SH.xr) && y > CUT - SH.a * (x - SH.xl);
// keep the triangles whose centre passes test(x,y,z)
function crop(geo, test) {
  const P = geo.attributes.position.array, I = geo.index.array, keep = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    if (test((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) keep.push(I[t], I[t + 1], I[t + 2]);
  }
  const g = geo.clone(); g.setIndex(keep); return g;
}
// head: geometry centred on its centre of mass; shoulders: in plinth space (plinth top at PLINTH.h)
export async function loadBust(url = BUST.href) {
  const [root, satin] = await Promise.all([loadGltf(url), loadCarraraSatin(url)]);
  const { geo, map } = bake(root);
  const tex = satin ?? bakeUV(geo, 'carrara', map, 0.7);
  const head = crop(geo, (x, y) => y > NECK);
  const shoulders = crop(geo, (x, y) => y <= NECK && inBust(x, y));
  // centre of mass of the head's vertices that are actually used
  const P = head.attributes.position.array, used = new Set(head.index.array);
  const com = new THREE.Vector3(); for (const i of used) com.add(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); com.divideScalar(used.size);
  head.translate(-com.x, -com.y, -com.z);
  const d = []; for (const i of used) d.push(Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); // already centred
  d.sort((a, b) => a - b);
  shoulders.translate(0, PLINTH.h - 0.004 - CUT, 0);
  return { head, shoulders, map, tex, com, radius: d[Math.floor(d.length * 0.55)] };
}
// little plaster busts (the low-poly scan) for pins and exhibits, scaled to `height` (base on y = 0)
const miniCache = {};
export function loadMiniBust(height = 0.3, url = new URL('../../lab/scan/model/greevy-lowpoly.glb', import.meta.url).href) {
  return (miniCache[height + url] ||= miniBust(height, url));
}
async function miniBust(height, url) {
  const { geo } = bake(await loadGltf(url));
  const g = crop(geo, (x, y) => inBust(x, y));
  g.computeBoundingBox(); const b = g.boundingBox;
  const s = height / (b.max.y - CUT);
  g.translate(-(b.min.x + b.max.x) / 2, -CUT, -(b.min.z + b.max.z) / 2); g.scale(s, s, s);
  g.computeVertexNormals();
  return g;
}

export function makeHead(bust) {
  const m = new THREE.Mesh(bust.head, stoneMat('carrara', { map: bust.tex, caps: true }));
  m.castShadow = m.receiveShadow = true;
  return m;
}
// the plinth with the shoulders still on it, where every game starts
export function makePedestal(bust) {
  const g = new THREE.Group();
  const mat = stoneMat('carrara');
  const sx = PLINTH.w / 0.44, sz = PLINTH.d / 0.34, top = PLINTH.h - 0.004;
  const parts = [
    [new THREE.BoxGeometry(0.44 * sx, 0.045, 0.34 * sz), top - 0.0225 + 0.004],
    [new THREE.BoxGeometry(0.40 * sx, 0.012, 0.30 * sz), top - 0.051],
    [new THREE.CylinderGeometry(0.085 * sx, 0.11 * sx, 0.13, 48), top - 0.122],
    [new THREE.BoxGeometry(0.30 * sx, 0.07, 0.26 * sz), 0.035],
  ];
  for (const [geo, y] of parts) { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); }
  const sh = new THREE.Mesh(bust.shoulders, stoneMat('carrara', { map: bust.tex, caps: true }));
  sh.castShadow = false; sh.receiveShadow = true; g.add(sh); // static: not worth 50k triangles in every shadow pass
  return g;
}

// ---------- physics ----------
export function createWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.defaultContactMaterial.friction = 0.3; world.defaultContactMaterial.restitution = 0.15;
  const M = { floor: new CANNON.Material('floor'), head: new CANNON.Material('head'), wall: new CANNON.Material('wall'), pin: new CANNON.Material('pin') };
  world.addContactMaterial(new CANNON.ContactMaterial(M.floor, M.head, { friction: 0.6, restitution: 0.18 }));
  world.addContactMaterial(new CANNON.ContactMaterial(M.wall, M.head, { friction: 0.1, restitution: 0.55 }));
  world.addContactMaterial(new CANNON.ContactMaterial(M.pin, M.head, { friction: 0.1, restitution: 0.35 }));
  world.addContactMaterial(new CANNON.ContactMaterial(M.pin, M.pin, { friction: 0.3, restitution: 0.4 }));
  world.addContactMaterial(new CANNON.ContactMaterial(M.pin, M.floor, { friction: 0.4, restitution: 0.2 }));
  const floor = new CANNON.Body({ mass: 0, material: M.floor, shape: new CANNON.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(floor);
  const pairs = [];
  return {
    world, M, pairs,
    link(mesh, body) { pairs.push([mesh, body]); return body; },
    step(dt) {
      world.step(1 / 120, dt, 8);
      for (const [m, b] of pairs) { m.position.copy(b.position); m.quaternion.copy(b.quaternion); }
    },
  };
}
// static box: half extents, centre, optional y rotation; adds a mesh with `mat` if given
export function staticBox(phys, scene, he, pos, mat, { rotY = 0, rotX = 0, material = phys.M.wall, cast = true } = {}) {
  const b = new CANNON.Body({ mass: 0, material, shape: new CANNON.Box(new CANNON.Vec3(he.x, he.y, he.z)) });
  b.position.set(pos.x, pos.y, pos.z); b.quaternion.setFromEuler(rotX, rotY, 0);
  phys.world.addBody(b);
  if (mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(he.x * 2, he.y * 2, he.z * 2), mat);
    m.position.copy(b.position); m.quaternion.copy(b.quaternion); m.castShadow = cast; m.receiveShadow = true; scene.add(m);
    b.mesh = m;
  }
  return b;
}
export function staticCylinder(phys, scene, r, h, pos, mat, material = phys.M.wall) {
  const b = new CANNON.Body({ mass: 0, material, shape: new CANNON.Cylinder(r, r, h, 20) });
  b.position.set(pos.x, pos.y ?? h / 2, pos.z); phys.world.addBody(b);
  if (mat) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 40), mat); m.position.copy(b.position); m.castShadow = m.receiveShadow = true; scene.add(m); }
  return b;
}
export function headBody(phys, radius, pos) {
  const b = new CANNON.Body({ mass: 5, material: phys.M.head, shape: new CANNON.Sphere(radius), linearDamping: 0.12, angularDamping: 0.3, allowSleep: false });
  b.position.set(pos.x, pos.y, pos.z);
  phys.world.addBody(b);
  return b;
}
// the opening beat: the head drops off the pedestal height onto the floor. calls onLand(impactSpeed) once
export function dropIn(body, at, onLand) {
  body.position.set(at.x, PLINTH.h + 0.32, at.z);
  body.velocity.set(0.25, 0, 0.35); body.angularVelocity.set(rnd() * 4 - 2, rnd() * 2 - 1, rnd() * 4 - 2);
  body.quaternion.setFromEuler(rnd() * 0.6, rnd() * 6, rnd() * 0.6);
  let landed = false;
  const h = e => {
    if (landed) return;
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 0.5) { landed = true; onLand(v); body.removeEventListener('collide', h); }
  };
  body.addEventListener('collide', h);
}

// ---------- dust & sparkles ----------
export class Particles {
  constructor(app, cap = 1500, additive = false) {
    this.app = app; this.cap = cap; this.i = 0;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap).fill(1);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap); this.grow = new Float32Array(cap); this.a0 = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('pcol', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.uScale = { value: 500 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 pcol; varying float vA; varying vec3 vC; uniform float uScale;
        void main(){ vA = alpha; vC = pcol;
          if(alpha <= 0.002){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; } // dead: skip entirely
          vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
          gl_PointSize = min(256.0, max(1.0, size*uScale/(-mv.z))); }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = pow(max(0.,1.0-d),1.5) * vA;
          if(a<0.004) discard; gl_FragColor = vec4(vC, a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false;
    app.scene.add(this.points);
    app.onFrame(dt => this.update(dt));
  }
  emit(p, v, color, size, life, { grav = 0, drag = 1, grow = 0, alpha = 1 } = {}) {
    const i = this.i; this.i = (this.i + 1) % this.cap;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.a0[i] = alpha;
  }
  puff(p, n, color, { spread = 0.6, size = 0.03, life = 1.6, up = 0.25, alpha = 0.45, grav = 0.02 } = {}) {
    const c = new THREE.Color(color), q = new THREE.Vector3(), v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, s = spread * (0.3 + rnd());
      q.set(p.x + (rnd() - .5) * 0.06, p.y + rnd() * 0.03, p.z + (rnd() - .5) * 0.06);
      v.set(Math.cos(a) * s, up * rnd(), Math.sin(a) * s);
      this.emit(q, v, c, size * (0.6 + rnd()), life * (0.6 + rnd() * 0.8), { grav, drag: 2.4, grow: size * 1.2, alpha });
    }
  }
  update(dt) {
    this.uScale.value = this.app.pxScale || 500;
    if (this.idle && this.i === this.lastI) return;
    this.lastI = this.i; let alive = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      for (let j = 0; j < 3; j++) this.pos[i * 3 + j] += this.vel[i * 3 + j] * dt;
      if (this.pos[i * 3 + 1] < 0) { this.pos[i * 3 + 1] = 0; this.vel[i * 3 + 1] *= -0.2; }
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.max[i];
      this.alpha[i] = this.a0[i] * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 12); alive++;
    }
    this.idle = alive === 0;
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = a.pcol.needsUpdate = true;
  }
}

// ---------- sound ----------
export function sfx(kind, power = 1, pan = 0, register = 1) {
  mixer.play(kind,power,pan,0,register);
}
const soundButton = document.createElement('button');
soundButton.id = 'game-sound';
soundButton.type = 'button';
document.body.appendChild(soundButton);
mixer.attach(soundButton);

// ---------- controls bar: a button to hide it, remembered across games and visits ----------
const helpBar = document.getElementById('help');
if (helpBar) {
  const KEY = 'arcade-help-hidden';
  const helpButton = document.createElement('button');
  helpButton.id = 'help-toggle';
  helpButton.type = 'button';
  let hidden = false;
  try { hidden = localStorage.getItem(KEY) === '1'; } catch {}
  const show = () => {
    helpBar.classList.toggle('off', hidden);
    helpButton.innerHTML = hidden ? '<span aria-hidden="true">?</span><span class="lbl">controls</span>' : '<span aria-hidden="true">×</span>';
    helpButton.setAttribute('aria-label', hidden ? 'Show controls' : 'Hide controls');
    helpButton.setAttribute('aria-expanded', String(!hidden));
    helpButton.title = hidden ? 'Show controls' : 'Hide controls';
  };
  helpButton.addEventListener('click', () => {
    hidden = !hidden;
    show();
    try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch {}
    helpButton.blur(); // so the next Space goes to the game, not back to this button
  });
  show();
  helpBar.appendChild(helpButton);
}

// ---------- HUD ----------
export function $(id) { return document.getElementById(id); }
export function toast(text, ms = 1600) {
  const el = $('toast'); if (!el) return;
  el.textContent = text; el.classList.add('on');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), ms);
}
export function card(html, buttons = []) {
  const el = $('card'); el.innerHTML = `<div class="in">${html}<div class="btns"></div></div>`;
  const row = el.querySelector('.btns');
  for (const [label, fn] of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label === 'other games' && FROM_ARCADE ? 'Back to arcade' : label;
    b.onclick = () => fn();
    row.appendChild(b);
  }
  el.hidden = false; requestAnimationFrame(() => el.classList.add('on'));
}
export function hideCard() { const el = $('card'); el.classList.remove('on'); setTimeout(() => { el.hidden = true; }, 300); }

// a speech bubble that follows something around (the head has opinions)
export function talker(app, getPos) {
  const el = document.createElement('div'); el.className = 'bubble'; document.body.appendChild(el);
  let until = 0, last = 0;
  const v = new THREE.Vector3();
  app.onFrame(() => {
    if (app.t > until) { el.classList.remove('on'); return; }
    v.copy(getPos()); v.y += 0.2; v.project(app.camera);
    el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  });
  return {
    say(text, ms = 1300, force = false) {
      if (!force && app.t - last < 1.4) return; // don't be chatty
      last = app.t; until = app.t + ms / 1000;
      el.textContent = Array.isArray(text) ? text[Math.floor(Math.random() * text.length)] : text;
      el.classList.add('on');
    },
  };
}
export const OW = ['ow', 'my nose!', 'OW.', 'that was marble', 'ow ow ow', 'not the face', 'I had a nose a minute ago', 'rude', 'bonk', 'ouch, sir'];

// the basement arcade's own games (bust/arcade/*.html, next to this file): the back link (and "other games") return to
// the arcade in bust.html. The lab mockups that borrow this kit keep their own back link to the lab index.
export const FROM_ARCADE = new URL('.', location.href).href === new URL('.', import.meta.url).href;
export const backHref = () => FROM_ARCADE ? `${new URL('../../bust.html', import.meta.url).pathname}${mixer.enabled ? '' : '?sound=0'}#arcade-${location.pathname.split('/').pop().replace('.html', '')}` : './';
if (FROM_ARCADE) {
  const back = $('back');
  if (back) {
    back.href = backHref();
    back.textContent = '← Back to arcade';
    soundButton.addEventListener('click', () => { back.href = backHref(); });
  }
}
