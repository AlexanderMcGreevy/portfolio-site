// Bust Bowling: you are the ball. The pins are ten bowling pins with your head on top. Five frames.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, PLINTH, stoneMat, staticBox,
  headBody, Particles, sfx, toast, card, $, rnd, talker, OW, mixer } from './kit.js';
import { createMusic } from './music.js';
import { createReel } from './reel.js';
import * as Board from './leaderboard.js';
const music = createMusic(mixer); music.mode('alley'); // a lounge-y alley groove once there's sound

const app = createApp({ exposure: 0.8, env: 0.3, fov: 42, bg: ['#2b2420', '#0b0908'], bloom: [0.45, 0.4, 2.4] }); // a high threshold: only the neon glows, not the marble
// bloom at half resolution: it's a soft glow anyway, and it keeps the frame cheap
{ const bl = app.bloom, set = bl.setSize.bind(bl); bl.setSize = (w, h) => set(Math.max(1, w / 2), Math.max(1, h / 2)); bl.setSize(innerWidth * app.renderer.getPixelRatio(), innerHeight * app.renderer.getPixelRatio()); }
const { scene, camera } = app;
// the cartoons that barge across the screen between rolls (reel.js); their noises come from the music module or the kit
const CARTOON = new Set(['slide', 'slidedown', 'boing', 'gobble', 'harp', 'honk', 'tada', 'ufo', 'wind', 'crickets', 'pop', 'splat', 'laugh', 'ding', 'splash', 'conga', 'applause']);
const reel = createReel({ cue: k => CARTOON.has(k) ? music.sting(k) : sfx(k, 0.7) });
const phys = createWorld();
// livelier pin action: pins bounce off each other and slide more, so a pocket hit can take the whole rack
{ const W = phys.world, M = phys.M, cm = (a, b) => W.getContactMaterial(a, b);
  Object.assign(cm(M.pin, M.pin), { restitution: 0.55, friction: 0.12 }); Object.assign(cm(M.pin, M.floor), { restitution: 0.25, friction: 0.22 }); Object.assign(cm(M.pin, M.head), { restitution: 0.45, friction: 0.08 }); }
const LANE = { hw: 0.525, top: 0.06, z0: 1.2, z1: -9.6, gutter: 0.25 };
const HEADPIN = -8.4;
const WALLX = LANE.hw + LANE.gutter + 0.04;

// ---------- the lane ----------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 20), stoneMat('tiles', { space: 'world' }));
floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -4); floor.receiveShadow = true; scene.add(floor);
const len = LANE.z0 - LANE.z1, zc = (LANE.z0 + LANE.z1) / 2;
const laneMat = stoneMat('lane', { space: 'world' }); laneMat.roughness = 0.14; laneMat.envMapIntensity = 1.6; // freshly oiled: a sheen you can see the room in
staticBox(phys, scene, { x: LANE.hw, y: LANE.top / 2, z: len / 2 }, { x: 0, y: LANE.top / 2, z: zc }, laneMat, { material: phys.M.floor, cast: false });
// the boards: 39 of them, so 38 faint seams, plus a slightly darker approach before the foul line
{ const seams = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.0016, len).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a2118, transparent: true, opacity: 0.3, depthWrite: false }), 38), o = new THREE.Object3D();
  for (let i = 0; i < 38; i++) { o.position.set(-LANE.hw + (i + 1) * (2 * LANE.hw / 39), LANE.top + 0.0006, zc); o.updateMatrix(); seams.setMatrixAt(i, o.matrix); } scene.add(seams);
  const appr = new THREE.Mesh(new THREE.PlaneGeometry(LANE.hw * 2, LANE.z0 - 0.18), new THREE.MeshBasicMaterial({ color: 0x8a6a40, transparent: true, opacity: 0.08, depthWrite: false })); appr.rotation.x = -Math.PI / 2; appr.position.set(0, LANE.top + 0.0007, (LANE.z0 + 0.18) / 2); scene.add(appr); }
const nero = stoneMat('nero', { space: 'world' }), carrara = stoneMat('carrara', { space: 'world' }), velvet = stoneMat('velvet');
// the aiming arrows, inlaid in nero (they glow under the black light)
const arrowMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0b, roughness: 0.25, emissive: 0xff3fa4, emissiveIntensity: 0 });
{
  const tri = new THREE.Shape(); tri.moveTo(-0.022, 0); tri.lineTo(0.022, 0); tri.lineTo(0, -0.12);
  const ag = new THREE.ShapeGeometry(tri);
  for (let i = -3; i <= 3; i++) { const m = new THREE.Mesh(ag, arrowMat); m.rotation.x = -Math.PI / 2; m.position.set(i * 0.13, LANE.top + 0.001, -4.5 - Math.abs(i) * 0.09); scene.add(m); }
}
// the foul line and the approach dots
{ const foul = new THREE.Mesh(new THREE.PlaneGeometry(LANE.hw * 2, 0.022), new THREE.MeshStandardMaterial({ color: 0x8a1420, roughness: 0.4 })); foul.rotation.x = -Math.PI / 2; foul.position.set(0, LANE.top + 0.0012, 0.18); scene.add(foul);
  const dg = new THREE.CircleGeometry(0.012, 12), dm = new THREE.MeshStandardMaterial({ color: 0x0b0a0b, roughness: 0.3 });
  for (const z of [0.7, 1.0]) for (let i = -2; i <= 2; i++) { const d = new THREE.Mesh(dg, dm); d.rotation.x = -Math.PI / 2; d.position.set(i * 0.13, LANE.top + 0.0012, z); scene.add(d); } }
// the aim line: dashes along the path the head will take (with the hook), shown while you line up
const AIM = { n: 26, mesh: null, o: new THREE.Object3D() };
AIM.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.7), transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }), AIM.n);
AIM.mesh.frustumCulled = false; AIM.mesh.visible = false; scene.add(AIM.mesh);
// gutters are the floor; kickback walls outside them
for (const s of [-1, 1]) {
  const gx = s * (LANE.hw + LANE.gutter / 2);
  // the gutter: a proper rounded channel in nero (the physics floor under it stays flat)
  const gg = new THREE.CylinderGeometry(LANE.gutter / 2, LANE.gutter / 2, len, 24, 1, true, -Math.PI / 2, Math.PI); gg.rotateX(Math.PI / 2); gg.scale(1, LANE.top / (LANE.gutter / 2), 1);
  const gut = new THREE.Mesh(gg, nero); gut.position.set(gx, LANE.top, zc); gut.receiveShadow = true; gut.material.side = THREE.DoubleSide; scene.add(gut);
  staticBox(phys, scene, { x: 0.04, y: 0.15, z: len / 2 }, { x: s * WALLX, y: 0.15, z: zc }, carrara);
  // kickbacks: taller side walls round the pin deck, so the head and pins stay in the pit
  staticBox(phys, scene, { x: 0.04, y: 0.36, z: 1.5 }, { x: s * WALLX, y: 0.36, z: HEADPIN - 0.9 }, nero);
}
// the pit: a velvet curtain and a back wall
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.6, z: 0.05 }, { x: 0, y: 0.6, z: LANE.z1 - 0.35 }, velvet);
// invisible backstops so a fast head can't tunnel out of the pit or hop the side walls: thick, tall, physics only
staticBox(phys, scene, { x: 1.4, y: 1.2, z: 0.4 }, { x: 0, y: 1.2, z: LANE.z1 - 0.79 }, null);
{ const za = -0.5, zb = LANE.z1 - 1.2; for (const s of [-1, 1]) staticBox(phys, scene, { x: 0.25, y: 1.2, z: (za - zb) / 2 }, { x: s * (WALLX + 0.04 + 0.25), y: 1.2, z: (za + zb) / 2 }, null); } // clear of the approach and the ball return
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.03, z: 0.18 }, { x: 0, y: -0.02, z: LANE.z1 - 0.15 }, null, { material: phys.M.floor });

// ---------- neon: strips along the lane, bulbs round the sign, a black-light starfield. all of it brightens with your streak ----------
const NEON = { c: 0, goal: 0, until: 0 };
const neonMat = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false }); m.userData.base = new THREE.Color(r, g, b); return m; };
const edgeMat = neonMat(0.25, 0.9, 1.1), topMat = neonMat(1.1, 0.25, 0.65);
for (const s of [-1, 1]) {
  const e = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, len), edgeMat); e.position.set(s * (LANE.hw + 0.004), LANE.top + 0.001, zc); scene.add(e);
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, len), topMat); t.position.set(s * WALLX, 0.304, zc); scene.add(t);
}
const BULBS = []; // [x, y, z]
{ const y0 = 1.45, zS = LANE.z1 - 0.27; for (let i = 0; i < 18; i++) { const x = -0.8 + i * 1.6 / 17; BULBS.push([x, y0 + 0.16, zS], [x, y0 - 0.16, zS]); }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) BULBS.push([s * (WALLX + 0.02), 0.78 + i * 0.1, LANE.z1 - 0.27]); }
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS.length);
{ const o = new THREE.Object3D(); BULBS.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color(1, 0.8, 0.5)); }); scene.add(bulbs); }
const BULB = { mode: 'idle', t: 0, last: 0 };
const stars = (() => {
  const n = 420, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * LANE.hw * 1.9, LANE.top + 0.003, 0.3 - Math.random() * 9.6], i * 3); c.setHSL([0.92, 0.52, 0.14, 0.33][i % 4], 1, 0.6).multiplyScalar(2.4); col.set([c.r, c.g, c.b], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.018, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  p.visible = false; scene.add(p); return p;
})();
// two coloured lights in the pit, only on when the alley goes cosmic (added now so the shaders don't recompile later)
const pitL = [new THREE.PointLight(0xff3fa4, 0, 5, 1.6), new THREE.PointLight(0x3fe0ff, 0, 5, 1.6)];
pitL.forEach((l, i) => { l.position.set(i ? 0.7 : -0.7, 0.7, HEADPIN - 0.2); scene.add(l); });
const hemi = scene.children.find(o => o.isHemisphereLight), fillL = scene.children.find(o => o.isDirectionalLight && o !== app.key);
const LIT = { key: app.key.intensity, hemi: hemi?.intensity ?? 0, fill: fillL?.intensity ?? 0, env: scene.environmentIntensity };
// the sign over the pit
const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 160;
const st = new THREE.CanvasTexture(sign); st.colorSpace = THREE.SRGBColorSpace;
const SIGN = { mode: null, t: 0, last: 0 };
function drawSign(mode, t) {
  const g = sign.getContext('2d'), W = 1024, H = 160;
  if (!mode) { g.fillStyle = '#1b1510'; g.fillRect(0, 0, W, H); g.strokeStyle = '#c9a25a'; g.lineWidth = 6; g.strokeRect(10, 10, W - 20, H - 20);
    g.fillStyle = '#e9c46a'; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('THE McGREEVY COLLECTION', W / 2, 70);
    g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#b9ad97'; g.fillText('please do not bowl the exhibits', W / 2, 122); st.needsUpdate = true; return; }
  const col = { STRIKE: ['#ffd23f', '#ff3fa4'], SPARE: ['#7cf2c8', '#3fe0ff'], GUTTER: ['#9a8f86', '#5a5048'], TURKEY: ['#ffb02e', '#ff5a2e'], SPLIT: ['#ff8a2e', '#8b5cff'] }[mode] || ['#fff', '#888'];
  g.fillStyle = '#0d0a14'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) { const on = (i + Math.floor(t * 14)) % 3 === 0; g.fillStyle = on ? col[0] : '#3a2e20'; const x = 16 + i * 21.9; g.beginPath(); g.arc(x, 12, 5, 0, 7); g.fill(); g.beginPath(); g.arc(x, H - 12, 5, 0, 7); g.fill(); }
  g.save(); g.translate(W / 2, H / 2 + 4); const k = 1 + 0.06 * Math.sin(t * 18); g.scale(k, k);
  const word = mode + (mode === 'GUTTER' ? '' : '!');
  g.font = '900 104px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = col[1]; g.strokeText(word, 0, 0);
  g.fillStyle = Math.floor(t * 8) % 2 ? '#fff8e0' : col[0]; g.fillText(word, 0, 0); g.restore(); st.needsUpdate = true;
}
drawSign(null);
const signM = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.234), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0 })); signM.position.set(0, 1.45, LANE.z1 - 0.29); scene.add(signM);

// ---------- the pinsetter's sweep bar, and the ball return by the approach ----------
const sweepBar = new THREE.Group();
{ const bar = new THREE.Mesh(new THREE.BoxGeometry(2 * WALLX - 0.1, 0.12, 0.04), nero); bar.castShadow = true; sweepBar.add(bar);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2 * WALLX - 0.1, 0.012, 0.042), neonMat(1.6, 1.1, 0.35)); trim.position.y = -0.045; sweepBar.add(trim); }
sweepBar.visible = false; scene.add(sweepBar);
const RET = { x: 1.08, z: -0.25 };
{ const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.52), carrara); base.position.set(RET.x, 0.1, RET.z); base.castShadow = base.receiveShadow = true; scene.add(base);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 32), new THREE.MeshBasicMaterial({ color: 0x050405 })); hole.rotation.x = -Math.PI / 2; hole.position.set(RET.x, 0.201, RET.z); scene.add(hole);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.012, 8, 40), neonMat(1.4, 0.95, 0.35)); ring.rotation.x = -Math.PI / 2; ring.position.set(RET.x, 0.203, RET.z); scene.add(ring); }

// ---------- pins ----------
const PIN = { r: 0.058, h: 0.37 };
const pins = [];
const stripe = new THREE.MeshStandardMaterial({ color: 0xc0182a, roughness: 0.35, side: THREE.DoubleSide });
const REST_Y = LANE.top + PIN.h / 2 + 0.002;
function pinSpots() {
  const s = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= k; i++) s.push([(i - k / 2) * 0.305, HEADPIN - k * 0.264]); return s;
}
// a real pin's silhouette (turned on a lathe), lacquered white with two red neck stripes; the knob on top is your head,
// a touch oversized, its neck sunk into the pin's neck so there's no seam. The ball is the same head, scaled up
const lacquer = new THREE.MeshPhysicalMaterial({ color: 0xf6f2ea, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18 });
const PIN_PROFILE = [[0, 0], [0.027, 0], [0.036, 0.012], [0.048, 0.045], [0.057, 0.09], [0.0605, 0.13], [0.058, 0.165], [0.049, 0.2], [0.036, 0.232], [0.026, 0.256]];
const JOIN = 0.27, SINK = 0.014; // where the pin's neck meets the head, and how far the head's neck sits inside it
const HEAD_W = 0.084;
function pinHead(mini) { // just the head of the little scan, base at y = 0, HEAD_W wide
  const P = mini.attributes.position.array, I = mini.index.array, keep = [];
  let top = -1e9; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  // the head, plus a short tube of neck below the chin (cut out of the shoulders) for the pin's neck to swallow
  const cut = top * 0.42, chin = top * 0.52, NZ = -0.01 * top, NR = top * 0.13, m3 = (a1, b1, c1, o) => (P[a1 * 3 + o] + P[b1 * 3 + o] + P[c1 * 3 + o]) / 3;
  for (let t = 0; t < I.length; t += 3) { const [a1, b1, c1] = [I[t], I[t + 1], I[t + 2]], y = m3(a1, b1, c1, 1), x = m3(a1, b1, c1, 0), z = m3(a1, b1, c1, 2);
    if (y > cut && (y > chin ? Math.abs(x) < top * 0.22 : Math.hypot(x, z - NZ) < NR)) keep.push(a1, b1, c1); }
  const box = new THREE.Box3(); for (const i of keep) box.expandByPoint(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  // normals come from the whole scan before it's split, so the head and the torso shade as one surface where they meet
  const sz = box.getSize(new THREE.Vector3()), k = HEAD_W / Math.max(sz.x, sz.z), kept = new Set(), rest = [];
  for (let t = 0; t < keep.length; t += 3) kept.add(keep[t] + ',' + keep[t + 1] + ',' + keep[t + 2]);
  for (let t = 0; t < I.length; t += 3) if (!kept.has(I[t] + ',' + I[t + 1] + ',' + I[t + 2])) rest.push(I[t], I[t + 1], I[t + 2]);
  const full = mini.clone(); full.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2); full.scale(k, k, k); full.computeVertexNormals();
  const g = full.clone(); g.setIndex(keep); g.computeBoundingBox();
  const torso = full.clone(); torso.setIndex(rest);
  // the neck: how wide the head is just above the cut, and where its centre of mass is (for the ball)
  const Q = g.attributes.position.array, used = new Set(keep), H = g.boundingBox.max.y, com = new THREE.Vector3(); let nr = 0, nmax = 0, nn = 0;
  for (const i of used) { const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2]; com.x += x; com.y += y; com.z += z; if (y < H * 0.08) { const r = Math.hypot(x, z); nr += r; nmax = Math.max(nmax, r); nn++; } }
  com.divideScalar(used.size);
  const neckC = new THREE.Vector3(); let nc = 0; for (const i of used) if (Q[i * 3 + 1] < H * 0.08) { neckC.x += Q[i * 3]; neckC.z += Q[i * 3 + 2]; nc++; } if (nc) neckC.divideScalar(nc);
  return { g, torso, H, neckR: nn ? nr / nn : 0.02, neckMax: nmax || 0.025, com, used, neckC };
}
function pinShell(neckR) { // the lathe profile, flaring from the pin's narrowest point out to meet the head's neck
  // ends exactly as wide as the head's neck, capped inside it, so the two surfaces cross with no step
  const pts = PIN_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), r1 = Math.max(0.02, neckR);
  pts.push(new THREE.Vector2((0.026 + r1) / 2, 0.264), new THREE.Vector2(r1, JOIN), new THREE.Vector2(0, JOIN));
  return new THREE.LatheGeometry(pts, 40);
}
const stripe1 = new THREE.CylinderGeometry(0.0362, 0.0402, 0.014, 32, 1, true), stripe2 = new THREE.CylinderGeometry(0.0272, 0.0305, 0.012, 32, 1, true);
function pinBody(shell) { // the pin below the head, base at y = 0
  const grp = new THREE.Group();
  const b = new THREE.Mesh(shell, lacquer), s1 = new THREE.Mesh(stripe1, stripe), s2 = new THREE.Mesh(stripe2, stripe);
  s1.position.y = 0.225; s2.position.y = 0.25;
  for (const m of [b, s1, s2]) { m.castShadow = m.receiveShadow = true; grp.add(m); }
  return grp;
}
let HEAD = null;
// where each pin stands: a little dark spot on the deck
function pinSpotMarks() { const m = new THREE.InstancedMesh(new THREE.CircleGeometry(0.03, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a2a22, transparent: true, opacity: 0.35, depthWrite: false }), 10), o = new THREE.Object3D();
  pinSpots().forEach(([x, z], i) => { o.position.set(x, LANE.top + 0.0008, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); scene.add(m); }
pinSpotMarks();
async function makePins() {
  const mini = await loadMiniBust(0.27); HEAD = pinHead(mini); HEAD.shell = pinShell(HEAD.neckR);
  const y0 = -PIN.h / 2;
  for (const [x, z] of pinSpots()) {
    const grp = new THREE.Group();
    const pb = pinBody(HEAD.shell); pb.position.y = y0; grp.add(pb);
    const h = new THREE.Mesh(HEAD.g, lacquer); h.position.y = y0 + JOIN - SINK; h.rotation.y = (rnd() - 0.5) * 0.7; h.castShadow = h.receiveShadow = true; grp.add(h);
    scene.add(grp);
    const body = new CANNON.Body({ mass: 1.35, material: phys.M.pin, shape: new CANNON.Cylinder(0.05, PIN.r, PIN.h, 12), sleepSpeedLimit: 0.12, sleepTimeLimit: 0.4 });
    phys.world.addBody(body); phys.link(grp, body);
    body.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 0.7 && rnd() < 0.5) sfx('pin', v / 3, body.position.x);
      if (v > 2.2 && G.phase === 'rolling' && rnd() < 0.4) dust.puff(new THREE.Vector3(body.position.x, body.position.y, body.position.z), 6, '#f3eee4', { spread: 0.5, size: 0.02, life: 0.7, alpha: 0.35 }); });
    pins.push({ grp, body, home: [x, z], down: false });
  }
  resetPins(true);
}
// the ball: the same head, scaled up to bowling-ball size, centred on its centre of mass, with the neck capped
const BALL_R = 0.1158; // the collision radius the lane was tuned with
function makeBall() {
  const P = HEAD.g.attributes.position.array, d = []; for (const i of HEAD.used) d.push(Math.hypot(P[i * 3] - HEAD.com.x, P[i * 3 + 1] - HEAD.com.y, P[i * 3 + 2] - HEAD.com.z)); d.sort((a, b) => a - b);
  const k = BALL_R / 0.92 / d[Math.floor(d.length * 0.55)];
  const g = HEAD.g.clone(); g.translate(-HEAD.com.x, -HEAD.com.y, -HEAD.com.z); g.scale(k, k, k);
  const m = new THREE.Mesh(g, ballMarble); m.castShadow = m.receiveShadow = true;
  // the rest of the statue, in the ball's own frame: put it where the ball starts and the two line up exactly
  const tg = HEAD.torso.clone(); tg.translate(-HEAD.com.x, -HEAD.com.y, -HEAD.com.z); tg.scale(k, k, k);
  { const A = tg.attributes.position.array, bb = new THREE.Box3(); for (const i of tg.index.array) bb.expandByPoint(tmpV.set(A[i * 3], A[i * 3 + 1], A[i * 3 + 2])); tg.boundingBox = bb; } // only what's drawn
  const torso = new THREE.Mesh(tg, ballMarble); torso.castShadow = torso.receiveShadow = true;
  // three finger holes, drilled into the back of the head
  m.updateMatrixWorld(true); const ray = new THREE.Raycaster(), hole = new THREE.MeshBasicMaterial({ color: 0x050308 }), lip = new THREE.MeshStandardMaterial({ color: 0x2a2030, roughness: 0.4 });
  for (const [x, y, r] of [[-0.2, 0.28, 0.0135], [0.2, 0.28, 0.0135], [0, -0.22, 0.016]]) {
    const d = new THREE.Vector3(x, y, -1).normalize(); ray.set(d.clone().multiplyScalar(1), d.clone().negate());
    const hit = ray.intersectObject(m, false)[0]; if (!hit) continue;
    const n = hit.face.normal.clone().transformDirection(m.matrixWorld);
    for (const [geo, mat, off] of [[new THREE.RingGeometry(r, r * 1.3, 24), lip, 0.0025], [new THREE.CircleGeometry(r, 24), hole, 0.003]]) {
      const c = new THREE.Mesh(geo, mat); c.position.copy(hit.point).addScaledVector(n, off); c.lookAt(c.position.clone().add(n)); m.add(c); }
  }
  return { mesh: m, k, torso };
}
// the ball stays marble, like the statue it came off
const ballMarble = stoneMat('carrara', { caps: true }); ballMarble.roughness = 0.5; // shared by the ball and the torso it comes off; the back faces draw as the broken neck
const inWorld = b => phys.world.bodies.includes(b);
function resetPins(all) {
  for (const p of pins) {
    if (!all && p.down) continue;
    p.down = false; p.grp.visible = true;
    if (!inWorld(p.body)) phys.world.addBody(p.body);
    // a real pinsetter never spots them perfectly: a few millimetres either way, so no two racks fall quite the same
    p.body.position.set(p.home[0] + (Math.random() - 0.5) * 0.008, REST_Y, p.home[1] + (Math.random() - 0.5) * 0.008); p.body.quaternion.set(0, 0, 0, 1);
    p.body.velocity.setZero(); p.body.angularVelocity.setZero(); p.body.sleep();
  }
  drawRack();
}
const isDown = p => {
  const up = new CANNON.Vec3(0, 1, 0); p.body.quaternion.vmult(up, up);
  return up.y < 0.8 || p.body.position.y < LANE.top + 0.1 || Math.hypot(p.body.position.x - p.home[0], p.body.position.z - p.home[1]) > 0.12;
};
// a split: the headpin's down and what's left stands in two or more clumps with daylight between them
function isSplit(standing) {
  if (standing.length < 2 || standing.includes(pins[0])) return false;
  const seen = new Set([standing[0]]), todo = [standing[0]];
  while (todo.length) { const a = todo.pop(); for (const b of standing) if (!seen.has(b) && Math.hypot(a.home[0] - b.home[0], a.home[1] - b.home[1]) < 0.32) { seen.add(b); todo.push(b); } }
  return seen.size < standing.length;
}

// ---------- game state ----------
const G = { phase: 'intro', frame: 0, roll: 0, frames: [], x: 0, ang: 0, spin: 0, spinV: 0, power: 0, charging: false, hitPins: false, t0: 0, ts: 1, slowUntil: 0, simT: 0, shake: 0, firstHit: false, strikes: 0,
  standing: 10, mph: 0, idle: 0, sw: null, rt: null, next: null };
const LAST = 4; // the fifth frame gets the bonus balls
let head, body, R, chat;
const dust = new Particles(app, 1200, false), confetti = new Particles(app, 700, false), glow = new Particles(app, 900, true);
const el = app.renderer.domElement;
let swipe = null;
el.addEventListener('pointermove', e => {
  if (G.phase === 'ready' && !swipe) G.x = Math.max(-0.4, Math.min(0.4, (e.clientX / innerWidth - 0.5) * 1.1));
});
el.addEventListener('pointerdown', e => { if (G.phase === 'ready') { swipe = { x: e.clientX, y: e.clientY, t: performance.now(), pts: [[e.clientX, e.clientY]] }; el.setPointerCapture(e.pointerId); } });
el.addEventListener('pointermove', e => { if (swipe) swipe.pts.push([e.clientX, e.clientY]); });
el.addEventListener('pointerup', e => {
  if (!swipe || G.phase !== 'ready') { swipe = null; return; }
  const P = swipe.pts.concat([[e.clientX, e.clientY]]), dy = swipe.y - e.clientY, dt = Math.max(60, performance.now() - swipe.t); swipe = null;
  if (dy < 30) return; // a tap just lines up
  // the direction of the first half of the swipe is the aim; a bend in the second half is spin (a hook)
  const m = P[Math.floor(P.length / 2)], e1 = P[P.length - 1], a1 = Math.atan2(m[0] - P[0][0], P[0][1] - m[1] || 1), a2 = Math.atan2(e1[0] - m[0], m[1] - e1[1] || 1);
  const speed = Math.max(2.5, Math.min(9, dy / dt * 9)), spin = Math.max(-1, Math.min(1, (a2 - a1) * 1.6));
  throwBall(speed, Math.max(-0.1, Math.min(0.1, a1 * 0.3)), spin);
});
// the swipe leaves a glowing streak on the glass (it fades once you let go); its bend shows the hook you're putting on
const trail = (() => { const c = document.createElement('canvas'); Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '0' }); el.after(c); return { c, g: c.getContext('2d'), pts: [], fade: 0 }; })();
function drawTrail(dt) {
  const T = trail, d = Math.min(1.5, devicePixelRatio || 1);
  if (swipe) { T.pts = swipe.pts; T.fade = 1; } else if (T.fade > 0) T.fade = Math.max(0, T.fade - dt * 2.6); else { if (T.dirty) { T.g.clearRect(0, 0, T.c.width, T.c.height); T.dirty = false; } return; }
  if (T.c.width !== Math.round(innerWidth * d)) { T.c.width = Math.round(innerWidth * d); T.c.height = Math.round(innerHeight * d); }
  const g = T.g, P = T.pts; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight); T.dirty = true; if (P.length < 2) return;
  g.lineCap = g.lineJoin = 'round'; g.globalAlpha = T.fade;
  for (const [w, col] of [[18, 'rgba(255,63,164,.22)'], [9, 'rgba(255,210,120,.55)'], [3, 'rgba(255,250,235,.95)']]) { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
  g.globalAlpha = 1;
}
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (G.phase === 'ready' && !G.charging) { G.charging = true; G.power = 0; } } });
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space' && G.charging) { G.charging = false; $('meter').classList.remove('on'); if (G.phase === 'ready') throwBall(2.5 + G.power * 6.5, G.ang, G.spin); }
});

function throwBall(speed, ang, spin = 0) {
  G.phase = 'rolling'; G.t0 = app.t; G.simT = 0; REC.length = 0; G.hitT = null; G.hooked = 0; G.hitPins = false; G.firstHit = false; G.spinV = spin; AIM.mesh.visible = false; G.idle = 0;
  G.standing = pins.filter(p => !p.down).length; G.mph = speed * 2.237;
  ang += (Math.random() - 0.5) * 0.006; // and no release is perfect either
  const vx = Math.sin(ang) * speed, vz = -Math.cos(ang) * speed;
  body.velocity.set(vx, 0, vz); body.angularVelocity.set(vz / R, 0, -vx / R);
  sfx('whoosh', .32 + speed * .06, body.position.x);
  pins.forEach(p => p.body.wakeUp());
  BULB.mode = 'roll';
  const a = $('aim'); if (a) { a.classList.add('speed'); a.textContent = `${G.mph.toFixed(1)} mph${Math.abs(spin) > 0.15 ? ` · ${spin > 0 ? '→' : '←'} hook` : ''}`; }
  if (Math.abs(spin) > 0.6) setTimeout(() => chat.say(['watch the hook', 'I am curving. on purpose.', 'spin doctor'], 1200, true), 500);
  else if (speed > 8.5) chat.say(['FULL SEND', 'I can see my house', 'too fast too fast'], 1200, true);
  else if (speed < 3.2) chat.say(['gentle...', 'is this... bowling?', 'I am rolling. slowly. with dignity'], 1500, true);
}
function readyBall() {
  G.phase = 'ready'; G.x = 0; AIM.mesh.visible = true; G.ts = 1; G.idle = 0; BULB.mode = 'idle';
  if (!inWorld(body)) phys.world.addBody(body);
  body.velocity.setZero(); body.angularVelocity.setZero();
  body.position.set(0, LANE.top + R + 0.01, 0.55); body.quaternion.setFromEuler(0, Math.PI, 0);
  $('aim')?.classList.remove('speed');
  drawBoard(); drawRack();
}

// ---------- scoring: five frames, proper bonuses, and the fifth frame gets its bonus balls ----------
function marks(fr) { // X, / and – the way a scoreboard writes them; `rack` is pins already down in this rack
  const out = []; let rack = 0;
  for (const n of fr) { out.push(rack === 0 && n === 10 ? 'X' : rack > 0 && rack + n === 10 ? '/' : n === 0 ? '–' : String(n)); rack = rack === 0 && n < 10 ? n : 0; }
  return out;
}
const frameDone = (f, fr = G.frames[f] || []) => f < LAST ? fr[0] === 10 || fr.length === 2 : fr.length === 3 || (fr.length === 2 && fr[0] + fr[1] < 10);
function totals() { // running totals, null where a bonus isn't known yet
  const all = G.frames.flat(), out = []; let run = 0, k = 0;
  for (let f = 0; f <= LAST; f++) {
    const fr = G.frames[f] || [];
    if (!frameDone(f)) { out.push(null); continue; }
    if (f === LAST) { run += fr.reduce((a, b) => a + b, 0); out.push(run); continue; }
    const need = fr[0] === 10 ? 2 : fr[0] + fr[1] === 10 ? 1 : 0, nx = all.slice(k + fr.length, k + fr.length + need);
    if (nx.length < need) { out.push(null); k += fr.length; for (let r = f + 1; r <= LAST; r++) out.push(null); return out; }
    run += fr[0] + (fr[1] ?? 0) + nx.reduce((a, b) => a + b, 0); out.push(run); k += fr.length;
  }
  return out;
}
function score() { // what you'd have if the bonuses you're owed came up empty
  let s = 0; const all = G.frames.flat(); let k = 0;
  for (let f = 0; f < G.frames.length; f++) {
    const fr = G.frames[f];
    if (f === LAST) { s += fr.reduce((a, b) => a + b, 0); break; }
    if (fr[0] === 10) { s += 10 + (all[k + 1] ?? 0) + (all[k + 2] ?? 0); k += 1; }
    else if (fr.length === 2 && fr[0] + fr[1] === 10) { s += 10 + (all[k + 2] ?? 0); k += 2; }
    else { s += fr.reduce((a, b) => a + b, 0); k += fr.length; }
  }
  return s;
}
let boardWas = [];
function drawBoard() {
  const b = $('board'); if (!b) return;
  const tot = totals(); let html = ''; const now = [];
  for (let f = 0; f <= LAST; f++) {
    const m = marks(G.frames[f] || []), n = f === LAST ? 3 : 2;
    const key = m.join() + '|' + (tot[f] ?? ''); now.push(key);
    // a cell that just changed pops (a strike or spare pops harder)
    const pop = boardWas.length && boardWas[f] !== key ? (m.includes('X') || m.includes('/') ? ' pop big' : ' pop') : '';
    html += `<div class="fr${f === LAST ? ' last' : ''}${f === G.frame && G.phase !== 'done' ? ' cur' : ''}${pop}"><i>${f + 1}</i>${Array.from({ length: n }, (_, i) => `<b>${m[i] ?? ''}</b>`).join('')}<u>${tot[f] ?? ''}</u></div>`;
  }
  b.innerHTML = html; boardWas = now;
}
// the little rack diagram, like the one over every real lane
function drawRack() {
  const r = $('rack'); if (!r || !pins.length) return;
  if (!r.children.length) r.innerHTML = [[6, 7, 8, 9], [3, 4, 5], [1, 2], [0]].map(row => `<div>${row.map(i => `<i data-i="${i}"></i>`).join('')}</div>`).join('');
  for (const d of r.querySelectorAll('i')) d.classList.toggle('down', pins[+d.dataset.i].down);
}
function bumpScore() { const s = $('score'); s.textContent = score(); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }

function confettiAt(z, n = 160) { const c = new THREE.Color(); for (let i = 0; i < n; i++) { c.setHSL(Math.random(), 0.9, 0.6); confetti.emit(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.3, z), new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 2), c.clone().multiplyScalar(1.6), 0.025, 2.4, { grav: 4, drag: 0.8, alpha: 1 }); } }
function sparks(p, n = 60) { const c = new THREE.Color(), v = new THREE.Vector3(); for (let i = 0; i < n; i++) { c.setRGB(4, 2.6 + Math.random() * 0.8, 0.9 + Math.random() * 1.2); v.set((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4 - 1); glow.emit(p, v, c, 0.012 + Math.random() * 0.012, 0.35 + Math.random() * 0.4, { grav: 7, drag: 1.5 }); } }
const SHAKE = v => { G.shake = Math.max(G.shake, v); };
// where the head will go, with the hook on the dry back end of the lane
function drawAim() {
  let x = body.position.x, z = 0.55, vx = Math.sin(G.ang), vz = -Math.cos(G.ang);
  x += vx * 1.1; z += vz * 1.1; // start past the head, where you can see it
  for (let i = 0; i < AIM.n; i++) { const step = 0.32; if (z < -3.2) vx += G.spin * 0.045; x += vx * step; z += vz * step; x = Math.max(-LANE.hw, Math.min(LANE.hw, x));
    AIM.o.position.set(x, LANE.top + 0.003, z); AIM.o.rotation.y = -Math.atan2(vx, -vz); AIM.o.scale.setScalar(1 - i / AIM.n * 0.5); AIM.o.updateMatrix(); AIM.mesh.setMatrixAt(i, AIM.o.matrix); }
  AIM.mesh.instanceMatrix.needsUpdate = true; AIM.mesh.material.opacity = 0.55 + 0.25 * Math.sin(app.t * 4);
  const a = $('aim'); if (a) a.textContent = `aim ${G.ang >= 0 ? '+' : ''}${Math.round(G.ang * 180 / Math.PI)}° · hook ${G.spin === 0 ? 'none' : (G.spin > 0 ? '→ ' : '← ') + Math.round(Math.abs(G.spin) * 100) + '%'}`;
}

function settle() {
  G.phase = 'counting';
  let now = 0;
  for (const p of pins) if (!p.down && isDown(p)) { p.down = true; now++; }
  const fr = (G.frames[G.frame] ||= []);
  fr.push(now);
  bumpScore(); drawBoard(); drawRack();
  const left = pins.filter(p => !p.down), fresh = G.standing === 10;
  let big = null, say, show = null;
  if (fresh && now === 10) { big = 'STRIKE'; say = ['ten tiny me\'s, down', 'sorry little guys', 'I contain multitudes. had.']; }
  else if (!fresh && left.length === 0) { big = 'SPARE'; say = ['cleaned up', 'tidy', 'nobody left. just me.']; }
  else if (now === 0) { big = Math.abs(body.position.x) > LANE.hw ? 'GUTTER' : null; say = ['gutter. like my posture', 'that one\'s on the lane', 'the lane is crooked', 'nobody saw that']; show = big ? 'gutter' : 'meh'; }
  else if (fresh && isSplit(left)) { big = 'SPLIT'; say = left.length === 2 && left.includes(pins[6]) && left.includes(pins[9]) ? ['the bedposts. of course.', 'seven-ten. sure.'] : ['split. like my focus', 'they\'re social distancing', 'a split decision']; show = 'split'; }
  else if (now >= 7) say = ['they look like me. this is unsettling', 'whoa', 'carnage'];
  else say = ['ok, ok', 'respectable', 'they flinched'];
  if (big === 'STRIKE') { G.strikes++; if (G.strikes >= 3) big = 'TURKEY'; } else G.strikes = 0;
  if (big === 'STRIKE') show = 'strike'; else if (big === 'TURKEY') show = 'turkey'; else if (big === 'SPARE') show = 'spare';
  else if (!show && now > 0 && now <= 3 && Math.random() < 0.7) show = 'meh';
  const strikeReplay = (big === 'STRIKE' || big === 'TURKEY') && REC.length > 20 && G.hitT != null;
  if (strikeReplay) { /* the cartoon waits for the replay */ }
  else if (show === 'meh') reel.play('meh', { headline: now === 0 ? 'HEAD MISSES EVERYTHING, AGAIN' : `HEAD TOPPLES ${['NO', 'ONE', 'TWO', 'THREE'][now] ?? now} PIN${now === 1 ? '' : 'S'}` });
  else if (show) reel.play(show);
  if (big) { SIGN.mode = big; SIGN.t = 0; }
  setTimeout(() => chat.say(big === 'TURKEY' ? ['A TURKEY', 'three in a row. gobble.', 'I am the bowling'] : say, 1700, true), big ? 400 : 0);
  if (big === 'STRIKE' || big === 'TURKEY') { sfx('win'); music.sting('strike'); confettiAt(HEADPIN - 0.4); SHAKE(0.03); NEON.until = app.t + 4.5; BULB.mode = 'party'; }
  else if (big === 'SPARE') { sfx('bell'); music.sting('spare'); confettiAt(HEADPIN - 0.4, 60); BULB.mode = 'party'; NEON.until = app.t + 2.5; }
  else if (big === 'GUTTER') { sfx('fail', .61); music.sting('gutter'); BULB.mode = 'sad'; }
  else if (big === 'SPLIT') { sfx('bong', 0.6); BULB.mode = 'sad'; }
  else BULB.mode = 'idle';
  // what happens next: the pinsetter clears the deadwood (or the whole rack) and the ball return spits the head back out
  const r = G.roll, last = G.frame === LAST;
  let next;
  if (!last) next = r === 1 || now === 10 && fresh ? 'frame' : 'second';
  else if (r === 0) next = now === 10 ? 'rerack' : 'second';
  else if (r === 1) next = fr[0] === 10 ? (fr[1] === 10 ? 'rerack' : 'second') : fr[0] + fr[1] === 10 ? 'rerack' : 'end';
  else next = 'end';
  G.next = next;
  const after = () => { if (next === 'end') { G.frame++; return finish(); } startSweep(next === 'frame' || next === 'rerack'); };
  if (strikeReplay) setTimeout(() => startReplay(() => { reel.play(show); setTimeout(after, 900); }), 900);
  else setTimeout(after, show ? 1300 : 1000);
}
// ---------- the instant replay: every strike gets one, slowed down, from a low orbiting camera. tap or press a key to skip ----------
const REC = [], N_REC = 11 * 7; // head + ten pins, position and quaternion each
function record() {
  const d = new Float32Array(N_REC); let k = 0;
  for (const b of [body, ...pins.map(p => p.body)]) { d[k++] = b.position.x; d[k++] = b.position.y; d[k++] = b.position.z; d[k++] = b.quaternion.x; d[k++] = b.quaternion.y; d[k++] = b.quaternion.z; d[k++] = b.quaternion.w; }
  REC.push({ t: G.simT, d }); if (REC.length > 900) REC.shift();
}
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function startReplay(done) {
  G.phase = 'replay'; G.rp = { t: 0, t0: Math.max(REC[0].t, G.hitT - 0.55), t1: Math.min(REC[REC.length - 1].t, G.hitT + 1.35), speed: 0.62, done, i: 0, crashed: false, skip: false };
  document.body.classList.add('replay');
  sfx('whoosh', 0.5); music.sting('pop');
}
function stepReplay(dt) {
  const r = G.rp; r.t += dt * r.speed; const tt = r.t0 + r.t;
  while (r.i < REC.length - 2 && REC[r.i + 1].t < tt) r.i++;
  const A = REC[r.i], B = REC[Math.min(REC.length - 1, r.i + 1)], k = B.t > A.t ? Math.max(0, Math.min(1, (tt - A.t) / (B.t - A.t))) : 0;
  [head, ...pins.map(p => p.grp)].forEach((m, j) => { const o = j * 7, a = A.d, b = B.d;
    m.position.set(a[o] + (b[o] - a[o]) * k, a[o + 1] + (b[o + 1] - a[o + 1]) * k, a[o + 2] + (b[o + 2] - a[o + 2]) * k);
    qa.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]); qb.set(b[o + 3], b[o + 4], b[o + 5], b[o + 6]); m.quaternion.slerpQuaternions(qa, qb, k);
    if (j > 0) m.visible = true; });
  if (!r.crashed && tt >= G.hitT) { r.crashed = true; SHAKE(0.03); for (let i = 0; i < 5; i++) setTimeout(() => sfx('pins', 0.4 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6), i * 70); sparks(new THREE.Vector3(head.position.x, LANE.top + 0.12, head.position.z - R * 0.8), 50); }
  if (tt >= r.t1 || r.skip) {
    G.rp = null; document.body.classList.remove('replay');
    for (const p of pins) p.grp.visible = !p.down || inWorld(p.body); // as they were
    phys.step(0); // meshes back to where the bodies really are
    G.phase = 'counting'; r.done();
  }
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (G.rp && G.rp.t > 0.25) G.rp.skip = true; });
function advance() { // after the sweep: move the frame / roll along
  if (G.next === 'frame') { G.frame++; G.roll = 0; $('frame').textContent = `Frame ${G.frame + 1} of 5`; }
  else G.roll++;
}
function finish() {
  G.phase = 'done'; music.sting('gameover'); drawBoard(); const a = $('aim'); if (a) a.textContent = '';
  const s = score();
  reel.play('over', { score: s });
  setTimeout(() => endCard(s), 4300); // after the curtain call
}
// the end: your line, a verdict, and the arcade's initials board (this browser, or the world if a scores API is set)
async function endCard(s) {
  let best = 0; try { best = +localStorage.getItem('bust-bowl-best') || 0; } catch { }
  const nb = s > best; if (nb) try { localStorage.setItem('bust-bowl-best', s); } catch { }
  const line = `<p class="line">${G.frames.map(f => marks(f).join(' ')).join(' &nbsp;|&nbsp; ')}</p>`;
  const verdict = s >= 120 ? 'A perfect bust. Er. Best.' : s >= 70 ? 'Not bad for a head with no arms.' : s >= 35 ? 'The tiny busts respect you. Slightly.' : 'The tiny busts are unionising.';
  const again = [['bowl again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]];
  let ok = false; try { ok = await Board.qualifies('bowl', s); } catch { }
  const list = async () => (await Board.top('bowl')).map((e, i) => `<li><b>${String(i + 1).padStart(2, ' ')}.</b> ${e.name} <span>${e.score}</span></li>`).join('') || '<li>no scores yet</li>';
  const showBoard = async () => card(`<h2>${s}</h2>${line}<p>${nb ? 'new personal best!' : best ? `your best ${best}` : verdict}</p><ol class="board">${await list()}</ol><p style="opacity:.5">top 10 · ${Board.isGlobal() ? 'world' : 'this browser'}</p>`, again);
  if (!ok) return showBoard();
  music.sting('crown');
  card(`<h2>${s}</h2>${line}<p>${verdict}<br>high score! sign the lane:</p><input id="ini" maxlength="3" autocomplete="off" value="${Board.lastInitials()}">`,
    [['save', async () => { const v = $('ini').value; Board.rememberInitials(v); await Board.submit('bowl', v, s); showBoard(); }], ['skip', showBoard]]);
  setTimeout(() => $('ini')?.focus(), 100);
}

// ---------- the pinsetter: bar down, deadwood swept into the pit, standing pins lifted and set back (or a fresh rack lowered) ----------
const SW = { T: 1.45, barZ0: HEADPIN + 0.5, barZ1: LANE.z1 - 0.05 };
function startSweep(full) {
  G.phase = 'sweep'; G.ts = 1;
  G.sw = { t: 0, full, keep: full ? [] : pins.filter(p => !p.down), swept: pins.filter(p => p.grp.visible && (full || p.down)) };
  for (const p of pins) { if (inWorld(p.body)) phys.world.removeBody(p.body); p.s0 = { p: p.body.position.clone(), q: p.body.quaternion.clone() }; }
  if (inWorld(body)) phys.world.removeBody(body);
  sweepBar.visible = true; sweepBar.position.set(0, 0.95, SW.barZ0);
  sfx('creak', 0.4);
}
const qUp = new CANNON.Quaternion(0, 0, 0, 1);
function stepSweep(dt) {
  const w = G.sw; w.t += dt; const t = w.t, e = x => x * x * (3 - 2 * x), seg = (a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  // the bar: down, back to the pit, up
  const down = e(seg(0, 0.25)), back = e(seg(0.28, 0.85)), up = e(seg(0.9, 1.1));
  const bz = SW.barZ0 + (SW.barZ1 - SW.barZ0) * back; sweepBar.position.set(0, 0.95 - 0.86 * down + 0.86 * up, up > 0 ? SW.barZ0 : bz);
  if (up >= 1) sweepBar.visible = false;
  if (Math.abs(t - 0.25) < dt) sfx('knock', 0.5, 0);
  // standing pins get lifted out of the way and set back on their spots
  const lift = e(seg(0, 0.3)) - e(seg(0.95, 1.3));
  for (const p of w.keep) { const k = e(seg(0, 0.3)); p.body.position.set(p.s0.p.x + (p.home[0] - p.s0.p.x) * k, REST_Y + lift * 0.34, p.s0.p.z + (p.home[1] - p.s0.p.z) * k); p.s0.q.slerp(qUp, k, p.body.quaternion); }
  // the deadwood (and the head, if it's lying about) gets shoved back into the pit
  if (back > 0 && back < 1) for (const b of [...w.swept.map(p => p.body), body]) if (b.position.z > bz - 0.09 && b.position.z < SW.barZ0 + 0.6 && b.position.y < 0.6) { b.position.z = bz - 0.09; b.position.y = Math.max(PIN.r, b.position.y - dt * 0.4); }
  if (back >= 1) for (const p of w.swept) p.grp.visible = false;
  // a fresh rack comes down from above
  if (w.full && t > 0.95) { const k = e(seg(0.95, 1.35)); for (const p of pins) { p.grp.visible = true; p.body.position.set(p.home[0], REST_Y + (1 - k) * 0.5, p.home[1]); p.body.quaternion.set(0, 0, 0, 1); } }
  if (t >= SW.T) {
    G.sw = null; advance(); resetPins(w.full); startReturn();
  }
}
// ---------- the ball return: the head pops out of the machine by the approach and hops back to the line ----------
function startReturn() {
  G.phase = 'return'; G.rt = { t: 0, said: false };
  body.velocity.setZero(); body.angularVelocity.setZero(); body.position.set(RET.x, -0.2, RET.z);
}
function stepReturn(dt) {
  const r = G.rt; r.t += dt; const t = r.t;
  if (t < 0.35) { const k = t / 0.35; body.position.set(RET.x, -0.15 + k * (0.2 + R + 0.13), RET.z); body.quaternion.setFromEuler(0, Math.PI + Math.sin(t * 30) * 0.2, 0); if (!r.pop) { r.pop = true; sfx('plunk', 0.8, 0.6); } }
  else if (t < 0.95) { const k = (t - 0.35) / 0.6, f = r.from || { x: RET.x, y: 0.2 + R, z: RET.z }, x = f.x * (1 - k), z = f.z + (0.55 - f.z) * k, y = f.y * (1 - k) + (LANE.top + R + 0.01) * k + Math.sin(k * Math.PI) * (0.35 + Math.abs(f.x) * 0.15);
    body.position.set(x, y, z); body.quaternion.setFromEuler(k * Math.PI * 2, Math.PI, 0);
    if (r.from) { if (!r.hop) { r.hop = true; sfx('whoosh', 0.3); } }
    else if (!r.said && rnd() < 0.35) { r.said = true; chat.say(['again?', 'who keeps doing this', 'I\'m dizzy', 'round two', 'back in the machine. lovely.'], 1200, true); } r.said = true; }
  else { sfx('thud', 0.4); dust.puff(new THREE.Vector3(0, LANE.top, 0.55), 18, '#efe9df', { spread: 0.4 }); G.rt = null; readyBall(); }
}

// ---------- the head, as a cut-out photo for the cartoons ----------
function headSprite(src = head, opt = {}) {
  const N = 384, rt = new THREE.WebGLRenderTarget(N, N), r = app.renderer, flat = opt.flat ?? src === head;
  const sc = new THREE.Scene(); sc.environment = scene.environment; sc.environmentIntensity = flat ? 0.25 : 0.7;
  // the low-poly ball head gets flat shading and a side light so it reads at cartoon size; the marble bust is lit softly
  const mat = flat ? new THREE.MeshStandardMaterial({ color: 0xf1e9dc, roughness: 0.55, flatShading: true }) : null;
  const m = new THREE.Mesh(src.geometry, mat || src.material); m.rotation.set(...(opt.rot ?? [0.08, -0.32, 0])); sc.add(m);
  const l = new THREE.DirectionalLight(0xfff1e0, flat ? 3.4 : 2.8); l.position.set(...(flat ? [-1.6, 1.2, 1.6] : [-1.2, 1.4, 2.2])); sc.add(l, new THREE.AmbientLight(0xffffff, flat ? 0.25 : 0.45));
  if (flat) { const rim = new THREE.DirectionalLight(0xbfd8ff, 0.8); rim.position.set(1.5, 0.5, -1); sc.add(rim); }
  const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 20), dist = Math.max(size.x, size.y) * 0.58 / Math.tan(THREE.MathUtils.degToRad(12));
  cam.position.set(ctr.x, ctr.y, ctr.z + dist); cam.lookAt(ctr);
  const prev = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam);
  const buf = new Uint8Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
  r.setRenderTarget(prev); r.setClearColor(cc, ca); rt.dispose(); mat?.dispose();
  // linear light out of the render target: a gentle tone curve, then sRGB, and flip it right way up
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) { const v = i / 255, tm = 1 - Math.exp(-v * 1.9); lut[i] = Math.round(255 * (tm <= 0.0031308 ? tm * 12.92 : 1.055 * Math.pow(tm, 1 / 2.4) - 0.055)); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = ((N - 1 - y) * N + x) * 4, d = (y * N + x) * 4, a = buf[s + 3]; img.data[d] = lut[buf[s]]; img.data[d + 1] = lut[buf[s + 1]]; img.data[d + 2] = lut[buf[s + 2]]; img.data[d + 3] = a; }
  g.putImageData(img, 0, 0);
  // crop to the head itself (square, a hair of margin) so the cartoons can size it by its real width
  let x0 = N, y0 = N, x1 = 0, y1 = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (img.data[(y * N + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const side = Math.max(x1 - x0, y1 - y0) + 6, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const o = document.createElement('canvas'); o.width = o.height = 220; o.getContext('2d').drawImage(c, cx - side / 2, cy - side / 2, side, side, 0, 0, 220, 220);
  return o;
}

// ---------- loop ----------
const camGoal = new THREE.Vector3(), look = new THREE.Vector3(0, 0.15, -6), lookGoal = new THREE.Vector3();
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ0 = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpC = new THREE.Color(), cyan = new THREE.Color(0.4, 1.6, 2.2), pink = new THREE.Color(2.2, 0.5, 1.4);
app.onFrame((dt, t) => {
  if (!body) return;
  if (G.phase === 'intro' && G.introT != null) { // still on the statue's shoulders, wobbling, then off it goes
    G.introT += dt; const t2 = G.introT;
    if (t2 < TORSO.hold) { const w = Math.max(0, t2 - 0.6) * 0.14 * Math.sin(t2 * 14); body.velocity.setZero(); body.angularVelocity.setZero();
      // rock about the bottom of the neck, so it cracks open at the join rather than sliding about
      const q = tmpQ.setFromEuler(tmpE.set(w, TORSO.rot, w * 0.6)), q0 = tmpQ0.setFromEuler(tmpE.set(0, TORSO.rot, 0)), pv = tmpV.copy(TORSO.pivot).applyQuaternion(q0).add(TORSO.at), off = tmpV2.copy(TORSO.pivot).applyQuaternion(q);
      body.position.set(pv.x - off.x, pv.y - off.y, pv.z - off.z); body.quaternion.set(q.x, q.y, q.z, q.w);
      if (t2 > 0.6 && !G.wob) { G.wob = true; sfx('creak', 0.5, -0.5); } }
    else if (!G.fell) { G.fell = true; body.velocity.set(0.6, 0.45, 0.05); body.angularVelocity.set(1, 0.5, -4); body.angularDamping = 0.6; setTimeout(() => { body.angularDamping = 0.05; }, 2500); sfx('whoosh', 0.4, -0.4); }
  }
  if (G.phase === 'ready') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) G.x = Math.max(-0.4, G.x - dt * 0.6);
    if (keys.has('ArrowRight') || keys.has('KeyD')) G.x = Math.min(0.4, G.x + dt * 0.6);
    if (keys.has('KeyQ')) G.ang = Math.max(-0.09, G.ang - dt * 0.12); if (keys.has('KeyE')) G.ang = Math.min(0.09, G.ang + dt * 0.12);
    if (keys.has('KeyZ')) G.spin = Math.max(-1, G.spin - dt * 1.2); if (keys.has('KeyC')) G.spin = Math.min(1, G.spin + dt * 1.2);
    body.position.x += (G.x - body.position.x) * Math.min(1, dt * 10); drawAim();
    body.velocity.setZero(); body.angularVelocity.setZero();
    if (G.charging) { G.power = (Math.sin(t * 3.2 - Math.PI / 2) + 1) / 2; $('meter').classList.add('on'); $('meter').firstElementChild.style.width = (G.power * 100) + '%'; }
    // dawdle on the line and something wanders across the screen
    G.idle += dt; if (G.idle > 12 && !reel.busy) { reel.play('idle'); G.idle = -8; }
  }
  G.ts += ((app.t < G.slowUntil ? 0.28 : 1) - G.ts) * Math.min(1, dt * 8); const sdt = dt * G.ts; G.simT += sdt;
  if (G.phase === 'sweep') stepSweep(dt); else if (G.phase === 'return') stepReturn(dt);
  if (G.phase === 'replay') stepReplay(dt); else phys.step(sdt);
  if (G.phase === 'rolling') record();
  if (G.phase === 'rolling') {
    const p = body.position;
    // the hook bites on the dry back end, only while the head is on the lane (not in the gutter), and only so much
    if (p.z < -3.2 && !G.hitPins && Math.abs(p.x) < LANE.hw && p.y > LANE.top + R - 0.03 && Math.abs(G.hooked) < 0.9) { const dv = G.spinV * 1.15 * sdt; body.velocity.x += dv; G.hooked += dv; }
    const speed = body.velocity.length();
    if (speed > .4 && p.y < LANE.top + R + .035 && p.z > LANE.z1) {
      sfx('lane', Math.min(.71, speed * .09), p.x, .81 + speed * .047);
      // a light trail behind the head (pink when it's hooking), brighter when the alley's lit up
      tmpC.copy(cyan).lerp(pink, Math.min(1, Math.abs(G.spinV) * (p.z < -3.2 ? 1.4 : 0.5))).multiplyScalar(0.35 + NEON.c * 0.9);
      for (let i = 0; i < 2; i++) glow.emit(tmpV.set(p.x + (Math.random() - 0.5) * 0.08, LANE.top + 0.015, p.z + R * 0.6 + Math.random() * 0.05), new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.05, 0), tmpC, 0.035, 0.55, { drag: 2 });
    }
    if (p.z < HEADPIN + 0.5 && !G.hitPins) { G.hitPins = true; G.hitT = G.simT; }
    // failsafe: if the head ever escapes anyway, count what fell and let the ball return go and fetch it
    if (Math.abs(p.x) > WALLX + 0.6 || p.y < -0.6 || p.z < LANE.z1 - 1.4 || p.y > 3) { body.velocity.setZero(); body.angularVelocity.setZero(); body.position.set(0, LANE.top + R, LANE.z1 + 0.1); if (!G.hitPins) { G.hitPins = true; G.hitT = G.simT; } }
    if ((G.hitPins && G.simT - G.hitT > 2.4) || G.simT > 7 || (body.velocity.length() < 0.15 && G.simT > 1.2)) settle();
  }
  // the sign flashes after a strike / spare / gutter, then goes back to being a museum sign
  if (SIGN.mode) { SIGN.t += dt; if (SIGN.t - SIGN.last > 0.06) { SIGN.last = SIGN.t; drawSign(SIGN.mode, SIGN.t); } signM.material.emissiveIntensity = 0.9; if (SIGN.t > 2.6) { SIGN.mode = null; SIGN.last = 0; drawSign(null); signM.material.emissiveIntensity = 0; } }
  confetti.update(dt); reel.update(dt); drawTrail(dt);
  // the alley goes cosmic after a strike, and stays that way while the streak lasts
  NEON.goal = G.strikes >= 2 || app.t < NEON.until ? 1 : 0; NEON.c += (NEON.goal - NEON.c) * Math.min(1, dt * 2.2); const nc = NEON.c;
  app.key.intensity = LIT.key * (1 - 0.62 * nc); if (hemi) hemi.intensity = LIT.hemi * (1 - 0.6 * nc); if (fillL) fillL.intensity = LIT.fill * (1 - 0.5 * nc); scene.environmentIntensity = LIT.env * (1 - 0.6 * nc);
  pitL[0].intensity = pitL[1].intensity = nc * 2.4 * (1 + 0.3 * Math.sin(t * 6));
  for (const m of [edgeMat, topMat]) m.color.copy(m.userData.base).multiplyScalar(0.35 + nc * 2.6);
  arrowMat.emissiveIntensity = nc * 2.2; stars.visible = nc > 0.01; stars.material.opacity = nc;
  app.bloom.strength = 0.55 + nc * 0.45;
  // the bulbs: a lazy chase, a quick one while the head rolls, a party for strikes, a sad blink for gutters
  BULB.t += dt; if (BULB.t - BULB.last > 0.05) { BULB.last = BULB.t; const n = BULBS.length, m = BULB.mode;
    for (let i = 0; i < n; i++) { let on, col;
      if (m === 'party' || nc > 0.5) { tmpC.setHSL((i / n + t * 0.6) % 1, 1, 0.55); on = (i + Math.floor(t * 18)) % 2 === 0 ? 2.6 : 0.5; col = tmpC; }
      else if (m === 'sad') { on = Math.floor(t * 2) % 2 ? 0.25 : 0.06; col = tmpC.setRGB(0.5, 0.6, 1); }
      else { const sp = m === 'roll' ? 16 : 4; on = (i + Math.floor(t * sp)) % 4 === 0 ? 2.2 : 0.4; col = tmpC.setRGB(1.2, 0.85, 0.45); }
      bulbs.setColorAt(i, col.multiplyScalar(on)); }
    bulbs.instanceColor.needsUpdate = true; }
  // camera
  const p = body.position;
  if (G.phase === 'rolling' && app.t < G.slowUntil + 0.3) { camGoal.set(0.7, 0.32, HEADPIN + 1.1); lookGoal.set(0, 0.16, HEADPIN - 0.3); } // the slow-mo angle
  else if (G.phase === 'rolling' && p.z < -5.8) { camGoal.set(0.25, 0.75, HEADPIN + 2.3); lookGoal.set(0, 0.15, HEADPIN - 0.4); }
  else if (G.phase === 'rolling' || G.phase === 'counting') { camGoal.set(p.x * 0.6, 0.5, Math.max(p.z, -5.8) + 1.25); lookGoal.set(p.x * 0.3, 0.12, p.z - 3); }
  else if (G.phase === 'replay') { const a = -1.0 + G.rp.t * 0.55; camGoal.set(Math.sin(a) * 1.25, 0.3 + G.rp.t * 0.08, HEADPIN - 0.35 + Math.cos(a) * 1.25); lookGoal.set(0, 0.14, HEADPIN - 0.35); }
  else if (G.phase === 'sweep') { camGoal.set(0.3, 0.62, HEADPIN + 2.1); lookGoal.set(0, 0.2, HEADPIN - 0.3); }
  else if (G.phase === 'return') { camGoal.set(0.35, 0.62, 1.85); lookGoal.set(0.35, 0.1, -2.5); }
  else if (G.phase === 'intro') { camGoal.set(-0.2, 0.9, 2.4); lookGoal.copy(p); }
  else { const port = camera.aspect < 0.8 ? 1 : 0; camGoal.set(p.x * 0.5, 0.5 + port * 0.24, 1.6 + port * 0.75); lookGoal.set(0, 0.1 - port * 0.02, -5.5); } // a phone gets a step back, so the head doesn't fill it
  if (G.cam) { camGoal.set(...G.cam[0]); lookGoal.set(...G.cam[1]); } // a held camera, for looking at things
  const fast = G.phase === 'sweep' || (G.phase === 'counting' && p.z < -5.8) ? 2.2 : 3.5;
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * fast));
  look.lerp(lookGoal, 1 - Math.exp(-dt * 4)); camera.lookAt(look);
  if (G.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * G.shake; camera.position.y += (Math.random() - 0.5) * G.shake; G.shake *= Math.exp(-dt * 10); }
  app.lightAt(tmpV.set(0, 0, Math.max(-7, Math.min(0, G.phase === 'sweep' ? HEADPIN : p.z))));
});

// ---------- go ----------
// the opening: the statue on its plinth by the approach, head still on its shoulders. it wobbles, and the head falls off
const TORSO = { x: -1.25, z: 1.4, rot: 0.4, hold: 1.7, at: new CANNON.Vec3(), bodies: [] };
makePins().then(() => {
  R = BALL_R;
  const ball = makeBall(); head = ball.mesh; scene.add(head);
  // the plinth (without the detailed scan's shoulders: the torso is cut from the same low-poly scan as the head)
  const ped = makePedestal({ shoulders: new THREE.BufferGeometry() }); ped.remove(ped.children[ped.children.length - 1]);
  ped.position.set(TORSO.x, 0, TORSO.z); ped.rotation.y = TORSO.rot; scene.add(ped);
  const tb = ball.torso.geometry.boundingBox, seatY = PLINTH.h - 0.002 - tb.min.y;
  const ps = Math.max(1, (tb.max.x - tb.min.x) * 1.12 / PLINTH.w, (tb.max.z - tb.min.z) * 1.12 / PLINTH.d); ped.scale.set(ps, 1, ps); // a plinth wide enough for the shoulders
  // centre the statue on its plinth (the scan's middle isn't the ball's centre of mass)
  const off = new THREE.Vector3(-(tb.min.x + tb.max.x) / 2, 0, -(tb.min.z + tb.max.z) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), TORSO.rot);
  ball.torso.position.set(TORSO.x + off.x, seatY, TORSO.z + off.z); ball.torso.rotation.y = TORSO.rot; scene.add(ball.torso);
  TORSO.at.set(TORSO.x + off.x, seatY, TORSO.z + off.z);
  // the pivot for the wobble: the bottom of the neck, in the ball's frame
  TORSO.pivot = new THREE.Vector3((HEAD.neckC.x - HEAD.com.x) * ball.k, -HEAD.com.y * ball.k, (HEAD.neckC.z - HEAD.com.z) * ball.k);
  // the plinth and the shoulders are solid, so the head tumbles off them rather than through them
  const neckY = seatY + TORSO.pivot.y, sh = { x: (tb.max.x - tb.min.x) / 2 * 0.9, y: (neckY - 0.03 - (seatY + tb.min.y)) / 2, z: (tb.max.z - tb.min.z) / 2 * 0.7 };
  TORSO.bodies.push(staticBox(phys, scene, { x: PLINTH.w / 2 * ps, y: PLINTH.h / 2, z: PLINTH.d / 2 * ps }, { x: TORSO.x, y: PLINTH.h / 2, z: TORSO.z }, null, { rotY: TORSO.rot }),
    staticBox(phys, scene, sh, { x: TORSO.x, y: seatY + tb.min.y + sh.y, z: TORSO.z }, null, { rotY: TORSO.rot }));
  const seat = TORSO.at;
  try { reel.setHead(headSprite()); } catch (e) { console.warn('no cut-out head for the cartoons', e); }
  // the cartoons look better with the detailed marble bust: fetch it quietly once the game's going, and swap the cut-out
  setTimeout(() => loadBust().then(b => { try { reel.setHead(headSprite(makeHead(b))); } catch (e) { console.warn(e); } }).catch(() => {}), 2500);
  body = phys.link(head, headBody(phys, R, { x: seat.x, y: seat.y, z: seat.z }));
  body.linearDamping = 0.04; body.angularDamping = 0.05; body.mass = 6.5; body.updateMassProperties();
  body.addEventListener('collide', e => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body.material === phys.M.pin && v > 1) {
      sfx('clack', v / 2, body.position.x);
      if (!G.firstHit && G.phase === 'rolling') { G.firstHit = true; SHAKE(Math.min(0.05, v * 0.006)); for (let i = 0; i < 6; i++) setTimeout(() => sfx('pins', 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6), i * 45 + Math.random() * 30);
        sparks(new THREE.Vector3(body.position.x, LANE.top + 0.12, body.position.z - R * 0.8), Math.round(30 + v * 10));
        if (Math.abs(body.position.x) < 0.17 && v > 3.5) G.slowUntil = app.t + 0.8; } // in the pocket: slow motion
    }
    else if (e.body.material === phys.M.wall && v > 1.2) { sfx('knock', v / 3); chat.say(OW); }
  });
  chat = talker(app, () => head.position);
  G.introT = 0;
  const land = e => { // the first proper bump on the floor
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (G.introT < TORSO.hold || v < 0.5 || TORSO.bodies.includes(e.body)) return;
    body.removeEventListener('collide', land);
    sfx('thud', v / 3); dust.puff(head.position.clone().setY(0.02), 60, '#efe9df');
    setTimeout(() => chat.say('wait. am I the ball?', 1600, true), 500);
    setTimeout(() => { // hop over onto the approach
      toast('Bust Bowling', 1300); if (inWorld(body)) phys.world.removeBody(body);
      G.phase = 'return'; G.rt = { t: 0.35, from: { x: body.position.x, y: body.position.y, z: body.position.z } };
    }, 1900);
  };
  body.addEventListener('collide', land);
  $('msg')?.remove();
  app.start();
  drawBoard(); drawRack();
  window.GAME = { app, G, body, pins, throwBall, settle, music, mixer, resetPins, isDown, reel, NEON, marks, totals, score, headSprite };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
