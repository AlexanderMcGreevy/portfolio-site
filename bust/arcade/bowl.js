// Bust Bowling: you are the ball. The pins are ten bowling pins with your head on top. Five frames.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, PLINTH, stoneMat, staticBox,
  headBody, Particles, sfx, toast, card, $, rnd, talker, OW, mixer } from './kit.js';
import { buildAlley } from './alley.js';
import { createMusic } from './music.js';
import { cartoonSounds } from './cartoon-sounds.js';
import { createReel } from './reel.js';
import * as Board from './leaderboard.js';
const music = createMusic(mixer, {}, cartoonSounds); music.mode('alley'); // a lounge-y alley groove once there's sound

const app = createApp({ exposure: 0.8, env: 0.3, fov: 42, bg: ['#2b2420', '#0b0908'], bloom: [0.45, 0.4, 2.4] }); // a high threshold: only the neon glows, not the marble
// bloom at half resolution: it's a soft glow anyway, and it keeps the frame cheap
{ const bl = app.bloom, set = bl.setSize.bind(bl); bl.setSize = (w, h) => set(Math.max(1, w / 2), Math.max(1, h / 2)); bl.setSize(innerWidth * app.renderer.getPixelRatio(), innerHeight * app.renderer.getPixelRatio()); }
const { scene, camera } = app;
// the cartoons that barge across the screen between rolls (reel.js); their noises come from the music module or the kit
const CARTOON = new Set([...Object.keys(cartoonSounds), 'slide', 'slidedown', 'boing', 'gobble', 'harp', 'honk', 'tada', 'ufo', 'wind', 'crickets', 'pop', 'splat', 'laugh', 'ding', 'splash', 'conga', 'applause']);
const reel = createReel({ cue: k => CARTOON.has(k) ? music.sting(k) : sfx(k, 0.7) });
const phys = createWorld();
// Keep the pins sliding, but damp the rebounds that clear distant pins.
{ const W = phys.world, M = phys.M, cm = (a, b) => W.getContactMaterial(a, b);
  Object.assign(cm(M.pin, M.pin), { restitution: 0.40, friction: 0.12 });
  Object.assign(cm(M.pin, M.floor), { restitution: 0.16, friction: 0.22 });
  Object.assign(cm(M.pin, M.head), { restitution: 0.36, friction: 0.08 }); }
// Scale the roll from release to the front pin, keeping the approach and pin deck fixed in size.
const RELEASE_Z = 0.55, LANE_SCALE = 1.3;
const ROLL_DISTANCE = 8.95 * LANE_SCALE;
const HEADPIN = RELEASE_Z - ROLL_DISTANCE;
const HOOK_Z = HEADPIN + 5.2, PIT_CAMERA_Z = HEADPIN + 2.6;
const LANE = { hw: 0.525, top: 0.06, z0: 1.2, z1: HEADPIN - 1.2, gutter: 0.25 };
const SIDE = LANE.hw + LANE.gutter, BACK = LANE.z1 - 0.3;

// ---------- the lane ----------
const neonMat = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false }); m.userData.base = m.color.clone(); return m; };
const edgeMat = neonMat(0.08, 1.5, 1.5), topMat = neonMat(2.4, 0.34, 0.12);
const alley = buildAlley(scene, LANE, SIDE, BACK, HEADPIN + 0.6, edgeMat, topMat);
const len = LANE.z0 - LANE.z1, zc = (LANE.z0 + LANE.z1) / 2;
staticBox(phys, scene, { x: LANE.hw, y: LANE.top / 2, z: len / 2 }, { x: 0, y: LANE.top / 2, z: zc }, alley.floor, { material: phys.M.floor, cast: false });
// the aiming arrows, inlaid in the maple (they glow under the black light)
const arrowMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0b, roughness: 0.25, emissive: 0xff3fa4, emissiveIntensity: 0 });
{
  const tri = new THREE.Shape(); tri.moveTo(-0.022, 0); tri.lineTo(0.022, 0); tri.lineTo(0, -0.12);
  const ag = new THREE.ShapeGeometry(tri);
  for (let i = -3; i <= 3; i++) { const m = new THREE.Mesh(ag, arrowMat); m.rotation.x = -Math.PI / 2; m.position.set(i * 0.13, LANE.top + 0.001, -4.5 - Math.abs(i) * 0.09); scene.add(m); }
}
// the foul line and the approach dots
{ const foul = new THREE.Mesh(new THREE.PlaneGeometry(LANE.hw * 2, 0.022), new THREE.MeshStandardMaterial({ color: 0x492123, roughness: 0.4 })); foul.rotation.x = -Math.PI / 2; foul.position.set(0, LANE.top + 0.0012, 0.18); scene.add(foul);
  const dg = new THREE.CircleGeometry(0.012, 12), dm = new THREE.MeshStandardMaterial({ color: 0x0b0a0b, roughness: 0.3 });
  for (const z of [0.7, 1.0]) for (let i = -2; i <= 2; i++) { const d = new THREE.Mesh(dg, dm); d.rotation.x = -Math.PI / 2; d.position.set(i * 0.13, LANE.top + 0.0012, z); scene.add(d); } }
// The guide ends halfway down the lane, before the hook starts.
const AIM_LEAD = 1.1, AIM_LENGTH = ROLL_DISTANCE / 2 - AIM_LEAD;
const AIM = { n: Math.ceil(AIM_LENGTH / 0.32), mesh: null, o: new THREE.Object3D() };
AIM.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.085, 0.15), transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }), AIM.n);
AIM.mesh.frustumCulled = false; AIM.mesh.visible = false; scene.add(AIM.mesh);
// Continuous inward-facing surfaces meet at both pit corners. Even a pin crossing
// a wall in one time step still contacts the plane on the next step.
function boundary(x, z, yaw) {
  const wall = new CANNON.Body({ mass: 0, material: phys.M.wall, shape: new CANNON.Plane() });
  wall.position.set(x, 0, z);
  wall.quaternion.setFromEuler(0, yaw, 0);
  return wall;
}
const walls = [boundary(-SIDE, 0, Math.PI / 2), boundary(SIDE, 0, -Math.PI / 2), boundary(0, BACK, 0)];

// ---------- neon: strips along the lane, bulbs round the sign, a black-light starfield. all of it brightens with your streak ----------
const NEON = { c: 0, goal: 0, until: 0 };
const BULBS = [];
{
  const { w, h, y, z } = alley.marquee;
  for (const side of [-1, 1]) {
    for (let i = -12; i <= 12; i++) BULBS.push([i * (w + 0.08) / 24, y + side * (h + 0.08) / 2, z]);
    for (let i = -4; i <= 4; i++) BULBS.push([side * (w + 0.08) / 2, y + i * (h + 0.08) / 10, z]);
  }
}
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS.length);
{ const o = new THREE.Object3D(); BULBS.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color(1, 0.8, 0.5)); }); scene.add(bulbs); }
const BULB = { mode: 'idle', t: 0, last: 0 };
const stars = (() => {
  const n = Math.round(420 * LANE_SCALE), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * LANE.hw * 1.9, LANE.top + 0.003, 0.3 + Math.random() * LANE.z1], i * 3); c.setHSL([0.92, 0.52, 0.14, 0.33][i % 4], 1, 0.6).multiplyScalar(2.4); col.set([c.r, c.g, c.b], i * 3); }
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
  if (!mode) {
    g.fillStyle = '#0a1b2a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff4cc'; g.font = 'bold italic 110px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('LANE 03', W / 2, 86);
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = W / 2 + side * (300 + i * 67);
      g.strokeStyle = ['#ffe18e', '#ff7735', '#ed4030'][i]; g.lineWidth = 24;
      g.beginPath(); g.moveTo(x, 31); g.lineTo(x - side * 38, 80); g.lineTo(x, 129); g.stroke();
    }
    st.needsUpdate = true; return;
  }
  const col = { STRIKE: ['#ffd23f', '#ff3fa4'], SPARE: ['#7cf2c8', '#3fe0ff'], GUTTER: ['#9a8f86', '#5a5048'], TURKEY: ['#ffb02e', '#ff5a2e'], SPLIT: ['#ff8a2e', '#8b5cff'] }[mode] || ['#fff', '#888'];
  g.fillStyle = '#0d0a14'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) { const on = (i + Math.floor(t * 14)) % 3 === 0; g.fillStyle = on ? col[0] : '#3a2e20'; const x = 16 + i * 21.9; g.beginPath(); g.arc(x, 12, 5, 0, 7); g.fill(); g.beginPath(); g.arc(x, H - 12, 5, 0, 7); g.fill(); }
  g.save(); g.translate(W / 2, H / 2 + 4); const k = 1 + 0.06 * Math.sin(t * 18); g.scale(k, k);
  const word = mode + (mode === 'GUTTER' ? '' : '!');
  g.font = '900 104px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = col[1]; g.strokeText(word, 0, 0);
  g.fillStyle = Math.floor(t * 8) % 2 ? '#fff8e0' : col[0]; g.fillText(word, 0, 0); g.restore(); st.needsUpdate = true;
}
drawSign(null);
const signM = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.234), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0 })); signM.position.set(0, 0.9, alley.signZ); scene.add(signM);

// ---------- the pinsetter's sweep bar, and the ball return by the approach ----------
const sweepBar = new THREE.Group();
{ const bar = new THREE.Mesh(new THREE.BoxGeometry(2 * SIDE - 0.02, 0.12, 0.04), alley.dark); bar.castShadow = true; sweepBar.add(bar);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2 * SIDE - 0.02, 0.012, 0.042), neonMat(1.6, 1.1, 0.35)); trim.position.y = -0.045; sweepBar.add(trim); }
sweepBar.visible = false; scene.add(sweepBar);
const RET = { x: 1.08, z: -0.25 };
{
  // A flared enamel hood and a recessed throat for the returning head.
  const profile = [[0.18, 0], [0.18, 0.145], [0.175, 0.175], [0.16, 0.195], [0.14, 0.2], [0.13, 0.19], [0.13, 0.12]];
  const hood = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 40), alley.enamel);
  hood.position.set(RET.x, 0, RET.z); hood.castShadow = hood.receiveShadow = true; scene.add(hood);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 40), new THREE.MeshBasicMaterial({ color: 0x050405 }));
  hole.rotation.x = -Math.PI / 2; hole.position.y = 0.12; hood.add(hole);
  for (const [r, y, mat] of [[0.143, 0.2, alley.metal], [0.18, 0.135, topMat], [0.18, 0.11, alley.metal]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 8, 40), mat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = y; hood.add(ring);
  }
}

// ---------- pins ----------
const PIN = { r: 0.058, h: 0.37 };
const pins = [];
const REST_Y = LANE.top + PIN.h / 2 + 0.002;
// Cannon resolves contacts at the start of the next step. Limit travel into the
// wall between steps, leaving 1 mm of contact for the solver to rebound from.
// Use the rotated collider's actual bounds, especially for a tumbling pin.
function limitPenetration(b) {
  if (!b.world || b.sleepState === CANNON.Body.SLEEPING) return;
  const r = b.boundingRadius;
  if (Math.abs(b.position.x) + r < SIDE && b.position.z - r > BACK) return;
  b.updateAABB();
  const { lowerBound: lo, upperBound: hi } = b.aabb, margin = 0.001;
  const dx = Math.max(0, -SIDE - margin - lo.x) - Math.max(0, hi.x - SIDE - margin);
  const dz = Math.max(0, BACK - margin - lo.z);
  if (dx || dz) {
    b.position.x += dx; b.position.z += dz; b.aabbNeedsUpdate = true;
  }
}
phys.world.addEventListener('postStep', () => {
  if (!walls[0].world) return;
  limitPenetration(body);
  for (const p of pins) limitPenetration(p.body);
});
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
  const shell = new THREE.LatheGeometry(pts, 40);
  const { position, uv } = shell.attributes;
  for (let i = 0; i < uv.count; i++) uv.setY(i, position.getY(i) / JOIN);
  return shell;
}
// Paint the rings directly onto the curved neck so they can't intersect the shell.
const striped = lacquer.clone();
{
  const c = document.createElement('canvas'); c.width = 8; c.height = 270;
  const g = c.getContext('2d'); g.fillStyle = 'white'; g.fillRect(0, 0, 8, 270);
  g.fillStyle = '#bc0c21'; g.fillRect(0, 17, 8, 13); g.fillRect(0, 38, 8, 15);
  striped.map = new THREE.CanvasTexture(c); striped.map.colorSpace = THREE.SRGBColorSpace;
}
let HEAD = null;
// Small contact shadows stay under the pins even when the moving key light
// is following the head down the other end of the lane.
const contact = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), shade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  shade.addColorStop(0, '#220b04cb'); shade.addColorStop(0.32, '#220b0488'); shade.addColorStop(1, '#220b0400');
  g.fillStyle = shade; g.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, 11);
  marks.frustumCulled = false; scene.add(marks);
  const o = new THREE.Object3D(), up = new THREE.Vector3();
  return (m, i) => {
    const { x, y, z } = m.position;
    const size = i === 0 ? 0.36 : 0.2;
    const visible = m.visible && Math.abs(x) < LANE.hw && z > LANE.z1 && z < LANE.z0;
    const scale = visible ? THREE.MathUtils.clamp(1.6 - y * 2.4, 0, 1) : 0;
    up.set(0, 1, 0).applyQuaternion(m.quaternion);
    o.position.set(x, LANE.top + 0.0008, z);
    o.rotation.y = Math.atan2(up.x, up.z);
    o.scale.set(size * scale, 1, (size + (i ? 0.28 * (1 - Math.abs(up.y)) : 0)) * scale);
    o.updateMatrix(); marks.setMatrixAt(i, o.matrix);
    if (!i) marks.instanceMatrix.needsUpdate = true;
  };
})();
async function makePins() {
  const mini = await loadMiniBust(0.27); HEAD = pinHead(mini); HEAD.shell = pinShell(HEAD.neckR);
  const y0 = -PIN.h / 2;
  for (const [x, z] of pinSpots()) {
    const grp = new THREE.Group();
    const pb = new THREE.Mesh(HEAD.shell, striped); pb.castShadow = pb.receiveShadow = true; pb.position.y = y0; grp.add(pb);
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
    p.body.aabbNeedsUpdate = true; p.body.velocity.setZero(); p.body.angularVelocity.setZero(); p.body.sleep();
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
const MIN_SPEED = 2.5, MAX_SPEED = 9, SPEED_RANGE = MAX_SPEED - MIN_SPEED;
const aim = $('aim');
let swipe = null, handledControl = null;
function landing() {
  return G.phase === 'return' && G.rt.t >= 0.8 && !reel.fullscreen && !G.rt.roll;
}
// Only the start must be below the top quarter. Follow the swipe through to release.
document.addEventListener('pointerdown', e => {
  handledControl = null;
  if (e.clientY < innerHeight / 4) return;
  if ((G.phase !== 'ready' && !landing()) || G.charging || swipe || e.button !== 0) return;
  flick = null;
  swipe = { id: e.pointerId, control: e.target.closest('#game-sound, #back, #help-toggle'), pts: [[e.clientX, e.clientY, e.timeStamp]] };
  e.target.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', e => {
  if (swipe) {
    if (swipe.id === e.pointerId) swipe.pts.push([e.clientX, e.clientY, e.timeStamp]);
  } else if (!e.buttons && e.target === el && G.phase === 'ready') G.x = Math.max(-0.4, Math.min(0.4, (e.clientX / innerWidth - 0.5) * 1.1));
});
function cancelSwipe(e) { if (e.pointerId === swipe?.id) swipe = null; }
document.addEventListener('pointercancel', cancelSwipe);
document.addEventListener('pointerup', e => endSwipe(e, true));
// Chrome sometimes takes the capture away mid-drag (seen on a Mac trackpad drag) and then never sends the
// pointerup, so bowl with the stroke so far instead of dropping it. After a normal release this finds no swipe.
document.addEventListener('lostpointercapture', e => endSwipe(e, false));
function endSwipe(e, up) {
  if (swipe?.id !== e.pointerId) return;
  const { pts: points, control } = swipe;
  swipe = null;
  if (up) points.push([e.clientX, e.clientY, e.timeStamp]);
  if (control) {
    const [x0, y0] = points[0];
    const dragged = points.some(([x, y]) => Math.hypot(x - x0, y - y0) > 9);
    if (dragged) {
      handledControl = control;
      control.blur();
    } else if (up && e.pointerType === 'touch') {
      // A fast flick can suppress the browser's next tap. Handle it on release.
      handledControl = control;
      control.click();
      return;
    }
  }
  releaseSwipe(points);
}

function releaseSwipe(points) {
  const roll = readSwipe(points);
  if (!roll) return;
  if (G.phase === 'ready') throwBall(roll.speed, roll.angle, roll.spin);
  else if (landing()) G.rt.roll = roll; // finish the last 150 ms of the hop first
}

// Two-finger trackpad flicks arrive as wheel events. Scroll direction depends
// on OS settings, so accept either vertical direction, ignoring isolated ticks.
let flick = null;
document.addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey || e.deltaMode !== 0 || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.target !== el ||
      G.charging || swipe || (G.phase !== 'ready' && !landing())) {
    flick = null;
    return;
  }
  const t = e.timeStamp;
  if (!flick || t - flick.last > 100 || t - flick.start > 250 || flick.y * e.deltaY < 0) {
    flick = { start: t, y: 0, count: 0, fine: false };
  }
  // A conventional mouse wheel often sends repeated 100 or 120 px steps.
  if (Math.abs(e.deltaY) > 0 && Math.abs(e.deltaY) < 80) flick.fine = true;
  flick.last = t;
  flick.y += e.deltaY;
  flick.count++;
  if (flick.fine && flick.count >= 3 && Math.abs(flick.y) >= 100) {
    releaseSwipe([[0, 0, flick.start], [0, -Math.abs(flick.y), t]]);
    flick = null;
  }
}, { passive: true });

// Suppress the follow-up pointer click, preserving keyboard and scripted clicks.
document.addEventListener('click', e => {
  if (e.detail && handledControl?.contains(e.target)) {
    e.preventDefault();
    e.stopPropagation();
    handledControl = null;
  }
}, true);

function readSwipe(points) {
  // Start at the bottom of the backswing. Ignore a pause before moving or lifting.
  const start = points.reduce((low, p) => p[1] >= low[1] ? p : low);
  const end = points[points.length - 1], dy = start[1] - end[1];
  if (dy < 20) return null; // keep taps and small adjustments off the scorecard
  const first = points.indexOf(start) + 1;
  let last = points.length - 1;
  while (last > first && points[last - 1][1] <= end[1] + 2) last--;
  const begin = Math.max(start[2], points[first][2] - 50);
  const ms = Math.max(60, points[last][2] - begin);
  const speed = THREE.MathUtils.clamp(dy / ms * MAX_SPEED, MIN_SPEED, MAX_SPEED);

  // Split by distance so sparse or uneven pointer events don't turn a straight flick into a hook.
  const half = dy / 2, midY = start[1] - half;
  let i = first;
  while (points[i][1] > midY) i++;
  const a = points[i - 1], b = points[i];
  const sampleX = THREE.MathUtils.lerp(a[0], b[0], (a[1] - midY) / (a[1] - b[1]));
  const straightX = (start[0] + end[0]) / 2;
  const midX = Math.abs(sampleX - straightX) <= Math.max(3, dy * 0.015) ? straightX : sampleX;
  const dx = midX - start[0];
  const bend = Math.atan2(end[0] - midX, half) - Math.atan2(dx, half);
  // Allow 2% sideways drift (at least 2px over the swipe) without changing the hook.
  const slack = Math.max(1, half * 0.02);
  const aimX = Math.sign(dx) * Math.max(0, Math.abs(dx) - slack);
  const angle = THREE.MathUtils.clamp(Math.atan2(aimX, half) * 0.3, -0.1, 0.1);
  return { speed, angle, spin: THREE.MathUtils.clamp(bend * 1.6, -1, 1) };
}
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
addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.code !== 'Space' || e.target.tagName === 'BUTTON') return;
  e.preventDefault();
  if (G.phase === 'ready' && !G.charging && !swipe && !e.repeat) {
    flick = null;
    G.charging = true; G.chargeStart = app.t; G.power = 0;
  }
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space' && G.charging) {
    G.charging = false;
    if (G.phase === 'ready') throwBall(MIN_SPEED + G.power * SPEED_RANGE, G.ang, G.spin);
  }
});
addEventListener('blur', () => { keys.clear(); G.charging = false; swipe = flick = null; if (G.rt) G.rt.roll = null; });

function throwBall(speed, ang, spin = 0) {
  G.phase = 'rolling'; G.t0 = app.t; G.simT = 0; REC.length = 0; G.hitT = null; G.hooked = 0; G.hitPins = false; G.firstHit = false; G.spinV = spin; AIM.mesh.visible = false; G.idle = 0;
  G.standing = pins.filter(p => !p.down).length; G.mph = speed * 2.237;
  ang += (Math.random() - 0.5) * 0.006; // Same small release variation at every speed.
  const vx = Math.sin(ang) * speed, vz = -Math.cos(ang) * speed;
  body.velocity.set(vx, 0, vz); body.angularVelocity.set(vz / R, 0, -vx / R);
  sfx('whoosh', .32 + speed * .06, body.position.x);
  pins.forEach(p => p.body.wakeUp());
  BULB.mode = 'roll';
  aim.classList.add('speed');
  const hook = Math.abs(spin) > 0.15 ? ` · ${spin > 0 ? '→' : '←'} hook` : '';
  aim.textContent = `${G.mph.toFixed(1)} mph${hook}`;
  if (Math.abs(spin) > 0.6) setTimeout(() => chat.say(['watch the hook', 'I am curving. on purpose.', 'spin doctor'], 1200, true), 500);
  else if (speed > 8.5) chat.say(['FULL SEND', 'I can see my house', 'too fast too fast'], 1200, true);
  else if (speed < 3.2) chat.say(['gentle...', 'is this... bowling?', 'I am rolling. slowly. with dignity'], 1500, true);
}
function readyBall() {
  // The opening statue stands outside the lane, so enable the planes after the intro.
  for (const wall of walls) if (!inWorld(wall)) phys.world.addBody(wall);
  G.phase = 'ready'; G.x = 0; AIM.mesh.visible = true; G.ts = 1; G.idle = 0; BULB.mode = 'idle';
  if (!inWorld(body)) phys.world.addBody(body);
  body.velocity.setZero(); body.angularVelocity.setZero();
  body.position.set(0, LANE.top + R + 0.01, RELEASE_Z); body.quaternion.setFromEuler(0, Math.PI, 0); body.aabbNeedsUpdate = true;
  aim.classList.remove('speed');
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
function drawAim() {
  const vx = Math.sin(G.ang), vz = -Math.cos(G.ang);
  for (let i = 0; i < AIM.n; i++) {
    const d = AIM_LEAD + (i + 1) * AIM_LENGTH / AIM.n;
    const x = THREE.MathUtils.clamp(body.position.x + vx * d, -LANE.hw, LANE.hw);
    AIM.o.position.set(x, LANE.top + 0.003, RELEASE_Z + vz * d);
    AIM.o.rotation.y = -G.ang; AIM.o.scale.setScalar(1 - i / AIM.n * 0.5);
    AIM.o.updateMatrix(); AIM.mesh.setMatrixAt(i, AIM.o.matrix);
  }
  AIM.mesh.instanceMatrix.needsUpdate = true; AIM.mesh.material.opacity = 0.83 + 0.14 * Math.sin(app.t * 4);
  aim.textContent = `aim ${G.ang >= 0 ? '+' : ''}${Math.round(G.ang * 180 / Math.PI)}° · hook ${G.spin === 0 ? 'none' : (G.spin > 0 ? '→ ' : '← ') + Math.round(Math.abs(G.spin) * 100) + '%'}`;
  if (G.charging) aim.textContent += ` · ${Math.round(G.power * 100)}%`;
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
  else if (now === 0) { big = Math.abs(body.position.x) > LANE.hw ? 'GUTTER' : null; say = ['gutter. like my posture', 'that one\'s on the lane', 'the lane is crooked', 'nobody saw that']; show = big ? 'gutter' : 'hallwayMiss'; }
  else if (fresh && isSplit(left)) { big = 'SPLIT'; say = left.length === 2 && left.includes(pins[6]) && left.includes(pins[9]) ? ['the bedposts. of course.', 'seven-ten. sure.'] : ['split. like my focus', 'they\'re social distancing', 'a split decision']; show = 'split'; }
  else if (now >= 7) say = ['they look like me. this is unsettling', 'whoa', 'carnage'];
  else say = ['ok, ok', 'respectable', 'they flinched'];
  if (big === 'STRIKE') { G.strikes++; if (G.strikes >= 3) big = 'TURKEY'; } else G.strikes = 0;
  if (big === 'STRIKE') show = 'strike'; else if (big === 'TURKEY') show = 'turkey'; else if (big === 'SPARE') show = 'spare';
  else if (!show && now > 0 && now <= 3 && Math.random() < 0.7) show = 'meh';
  const strikeReplay = (big === 'STRIKE' || big === 'TURKEY') && REC.length > 20 && G.hitT != null;
  if (strikeReplay) { /* the cartoon waits for the replay */ }
  else if (show === 'meh') reel.play('meh', { headline: `HEAD TOPPLES ${['NO', 'ONE', 'TWO', 'THREE'][now] ?? now} PIN${now === 1 ? '' : 'S'}` });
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
  // A fullscreen short on the last bonus ball can run past the usual end-card timer.
  if (next === 'end' && reel.fullscreen) G.afterReel = after;
  else if (strikeReplay) setTimeout(() => startReplay(() => { reel.play(show); setTimeout(after, 900); }), 900);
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
  // after the curtain call, even if another short was still on when the game ended
  const showCard = () => reel.busy ? setTimeout(showCard, 150) : endCard(s);
  setTimeout(showCard, 4600);
}
// the end: the shared arcade card (initials when you make the top 10, then the board), with your line and a personal best on top
function endCard(s) {
  let best = 0; try { best = +localStorage.getItem('bust-bowl-best') || 0; } catch { }
  const nb = s > best; if (nb) try { localStorage.setItem('bust-bowl-best', s); } catch { }
  const verdict = s >= 120 ? 'A perfect bust. Er. Best.' : s >= 70 ? 'Not bad for a head with no arms.' : s >= 35 ? 'The tiny busts respect you. Slightly.' : 'The tiny busts are unionising.';
  if (nb && s > 0) music.sting('crown');
  Board.endCard('bowl', s, card, { head: `<h2>${s}</h2><p class="line">${G.frames.map(f => marks(f).join(' ')).join(' &nbsp;|&nbsp; ')}</p>`,
    note: `<p>${verdict}${nb && s > 0 ? '<br>new personal best!' : best ? `<br>your best ${best}` : ''}</p>`,
    buttons: [['bowl again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]] });
}

// ---------- the pinsetter: bar down, deadwood swept into the pit, standing pins lifted and set back (or a fresh rack lowered) ----------
const SW = { T: 1.45, barZ0: HEADPIN + 0.5, barZ1: BACK + 0.3 };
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
  else if (t < 0.95) { const k = (t - 0.35) / 0.6, f = r.from || { x: RET.x, y: 0.2 + R, z: RET.z }, x = f.x * (1 - k), z = f.z + (RELEASE_Z - f.z) * k, y = f.y * (1 - k) + (LANE.top + R + 0.01) * k + Math.sin(k * Math.PI) * (0.35 + Math.abs(f.x) * 0.15);
    body.position.set(x, y, z); body.quaternion.setFromEuler(k * Math.PI * 2, Math.PI, 0);
    if (r.from) { if (!r.hop) { r.hop = true; sfx('whoosh', 0.3); } }
    else if (!r.said && rnd() < 0.35) { r.said = true; chat.say(['again?', 'who keeps doing this', 'I\'m dizzy', 'round two', 'back in the machine. lovely.'], 1200, true); } r.said = true; }
  // At low frame rates the wall-clock sweep timer can outrun a full-screen cartoon.
  else if (!reel.fullscreen) {
    sfx('thud', 0.4); dust.puff(new THREE.Vector3(0, LANE.top, RELEASE_Z), 18, '#efe9df', { spread: 0.4 });
    G.rt = null; readyBall();
    if (r.roll) throwBall(r.roll.speed, r.roll.angle, r.roll.spin);
  }
}

// ---------- the head, as a cut-out photo for the cartoons ----------
// mid-game (the marble bust arrives after play has started): decode its texture and compile its shader in the
// background first, so taking the photo doesn't freeze the lane for half a second
async function headSpriteSoon(src, opt = {}) {
  const st = spriteStage(src, opt), r = app.renderer, map = src.material.map;
  await map?.image?.decode?.().catch(() => {});
  if (map) r.initTexture(map);
  const probe = new THREE.WebGLRenderTarget(1, 1), prev = r.getRenderTarget();
  r.setRenderTarget(probe); const ready = r.compileAsync(st.sc, st.cam); r.setRenderTarget(prev); // same variant as the render target pass
  await ready; probe.dispose();
  return headSprite(src, opt, st);
}
function headSprite(src = head, opt = {}, st = spriteStage(src, opt)) {
  const N = 384, rt = new THREE.WebGLRenderTarget(N, N), r = app.renderer, { sc, cam, mat } = st;
  const prev = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
  r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam);
  const buf = new Uint8Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, buf);
  r.setRenderTarget(prev); r.setClearColor(cc, ca); rt.dispose(); mat?.dispose();
  return spriteCanvas(buf, N);
}
function spriteStage(src, opt) {
  const flat = opt.flat ?? src === head;
  const sc = new THREE.Scene(); sc.environment = scene.environment; sc.environmentIntensity = flat ? 0.25 : 0.7;
  // the low-poly ball head gets flat shading and a side light so it reads at cartoon size; the marble bust is lit softly
  const mat = flat ? new THREE.MeshStandardMaterial({ color: 0xf1e9dc, roughness: 0.55, flatShading: true }) : null;
  const m = new THREE.Mesh(src.geometry, mat || src.material); m.rotation.set(...(opt.rot ?? [0.08, -0.32, 0])); sc.add(m);
  const l = new THREE.DirectionalLight(0xfff1e0, flat ? 3.4 : 2.8); l.position.set(...(flat ? [-1.6, 1.2, 1.6] : [-1.2, 1.4, 2.2])); sc.add(l, new THREE.AmbientLight(0xffffff, flat ? 0.25 : 0.45));
  if (flat) { const rim = new THREE.DirectionalLight(0xbfd8ff, 0.8); rim.position.set(1.5, 0.5, -1); sc.add(rim); }
  const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 20), dist = Math.max(size.x, size.y) * 0.58 / Math.tan(THREE.MathUtils.degToRad(12));
  cam.position.set(ctr.x, ctr.y, ctr.z + dist); cam.lookAt(ctr);
  return { sc, cam, mat };
}
function spriteCanvas(buf, N) {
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
    body.position.x += (G.x - body.position.x) * Math.min(1, dt * 10);
    body.velocity.setZero(); body.angularVelocity.setZero();
    if (G.charging) G.power = (1 - Math.cos((t - G.chargeStart) * 3.2)) / 2;
    drawAim();
    // dawdle on the line and something wanders across the screen
    G.idle += dt; if (G.idle > 12 && !reel.busy) { reel.play('idle'); G.idle = -8; }
  }
  G.ts += ((app.t < G.slowUntil ? 0.28 : 1) - G.ts) * Math.min(1, dt * 8); const sdt = dt * G.ts; G.simT += sdt;
  if (G.phase === 'sweep') stepSweep(dt); else if (G.phase === 'return') stepReturn(dt);
  if (G.phase === 'replay') stepReplay(dt); else phys.step(sdt);
  if (G.phase === 'rolling') record();
  contact(head, 0);
  pins.forEach((p, i) => contact(p.grp, i + 1));
  if (G.phase === 'rolling') {
    const p = body.position;
    // the hook bites on the dry back end, only while the head is on the lane (not in the gutter), and only so much
    if (p.z < HOOK_Z && !G.hitPins && Math.abs(p.x) < LANE.hw && p.y > LANE.top + R - 0.03 && Math.abs(G.hooked) < 0.9) { const dv = G.spinV * 1.15 * sdt; body.velocity.x += dv; G.hooked += dv; }
    const speed = body.velocity.length();
    if (speed > .4 && p.y < LANE.top + R + .035 && p.z > LANE.z1) {
      sfx('lane', Math.min(.71, speed * .09), p.x, .81 + speed * .047);
      // a light trail behind the head (pink when it's hooking), brighter when the alley's lit up
      tmpC.copy(cyan).lerp(pink, Math.min(1, Math.abs(G.spinV) * (p.z < HOOK_Z ? 1.4 : 0.5))).multiplyScalar(0.35 + NEON.c * 0.9);
      for (let i = 0; i < 2; i++) glow.emit(tmpV.set(p.x + (Math.random() - 0.5) * 0.08, LANE.top + 0.015, p.z + R * 0.6 + Math.random() * 0.05), new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.05, 0), tmpC, 0.035, 0.55, { drag: 2 });
    }
    if (p.z < HEADPIN + 0.5 && !G.hitPins) { G.hitPins = true; G.hitT = G.simT; }
    // failsafe: if the head ever escapes anyway, count what fell and let the ball return go and fetch it
    if (Math.abs(p.x) > SIDE + 0.64 || p.y < -0.6 || p.z < LANE.z1 - 1.4 || p.y > 3) { body.velocity.setZero(); body.angularVelocity.setZero(); body.position.set(0, LANE.top + R, LANE.z1 + 0.1); if (!G.hitPins) { G.hitPins = true; G.hitT = G.simT; } }
    if ((G.hitPins && G.simT - G.hitT > 2.4) || G.simT > 7 * LANE_SCALE || (body.velocity.length() < 0.15 && G.simT > 1.2)) settle();
  }
  // the sign flashes after a strike / spare / gutter, then shows the lane number
  if (SIGN.mode) { SIGN.t += dt; if (SIGN.t - SIGN.last > 0.06) { SIGN.last = SIGN.t; drawSign(SIGN.mode, SIGN.t); } signM.material.emissiveIntensity = 0.9; if (SIGN.t > 2.6) { SIGN.mode = null; SIGN.last = 0; drawSign(null); signM.material.emissiveIntensity = 0; } }
  confetti.update(dt); reel.update(dt); drawTrail(dt);
  if (G.afterReel && !reel.fullscreen) {
    const after = G.afterReel; G.afterReel = null; after();
  }
  // the alley goes cosmic after a strike, and stays that way while the streak lasts
  NEON.goal = G.strikes >= 2 || app.t < NEON.until ? 1 : 0; NEON.c += (NEON.goal - NEON.c) * Math.min(1, dt * 2.2); const nc = NEON.c;
  app.key.intensity = LIT.key * (1 - 0.62 * nc); if (hemi) hemi.intensity = LIT.hemi * (1 - 0.6 * nc); if (fillL) fillL.intensity = LIT.fill * (1 - 0.5 * nc); scene.environmentIntensity = LIT.env * (1 - 0.6 * nc);
  pitL[0].intensity = pitL[1].intensity = nc * 0.48 * (1 + 0.3 * Math.sin(t * 6));
  alley.setCosmic(nc);
  AIM.mesh.material.color.setRGB(0.012 + nc * 0.9, 0.085 + nc, 0.15 + nc);
  edgeMat.color.copy(edgeMat.userData.base).multiplyScalar(0.85 + nc * 1.4);
  topMat.color.copy(topMat.userData.base).lerp(pink, nc).multiplyScalar(0.85 + nc * 1.5);
  arrowMat.emissiveIntensity = nc * 2.2; stars.visible = nc > 0.01; stars.material.opacity = nc;
  app.bloom.strength = 0.28 + nc * 0.08;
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
  else if (G.phase === 'rolling' && p.z < PIT_CAMERA_Z) { camGoal.set(0.25, 0.75, HEADPIN + 2.3); lookGoal.set(0, 0.15, HEADPIN - 0.4); }
  else if (G.phase === 'rolling' || G.phase === 'counting') { camGoal.set(p.x * 0.6, 0.5, Math.max(p.z, PIT_CAMERA_Z) + 1.25); lookGoal.set(p.x * 0.3, 0.12, p.z - 3); }
  else if (G.phase === 'replay') { const a = (G.rp.t - 1) * 0.55; camGoal.set(Math.sin(a) * 1.25, 0.3 + G.rp.t * 0.08, HEADPIN - 0.35 + Math.cos(a) * 1.25); lookGoal.set(0, 0.14, HEADPIN - 0.35); }
  else if (G.phase === 'sweep') { camGoal.set(0.3, 0.62, HEADPIN + 2.1); lookGoal.set(0, 0.2, HEADPIN - 0.3); }
  else if (G.phase === 'return') { camGoal.set(0.35, 0.62, 1.85); lookGoal.set(0.35, 0.1, -2.5); }
  else if (G.phase === 'intro') { camGoal.set(-0.2, 0.9, 2.4); lookGoal.copy(p); }
  else { const port = camera.aspect < 0.8 ? 1 : 0; camGoal.set(p.x * 0.5, 0.55 + port * 0.16, 2.11 + port * 0.46); lookGoal.set(0, -0.05 + port * 0.1, -5.5); } // a phone gets a step back, so the head doesn't fill it
  // Pull back enough to include the corner pins on narrow screens, keeping
  // the replay orbit between the two side walls.
  if (camGoal.z < -5 && camera.aspect < 1) {
    const distance = 0.61 / (camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camGoal.z = Math.max(camGoal.z, HEADPIN - 0.35 + distance);
  }
  if (G.cam) { camGoal.set(...G.cam[0]); lookGoal.set(...G.cam[1]); } // a held camera, for looking at things
  const fast = G.phase === 'sweep' || (G.phase === 'counting' && p.z < PIT_CAMERA_Z) ? 2.2 : 3.5;
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * fast));
  look.lerp(lookGoal, 1 - Math.exp(-dt * 4)); camera.lookAt(look);
  if (G.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * G.shake; camera.position.y += (Math.random() - 0.5) * G.shake; G.shake *= Math.exp(-dt * 10); }
  app.lightAt(tmpV.set(0, 0, Math.max(HEADPIN + 1.4, Math.min(0, G.phase === 'sweep' ? HEADPIN : p.z))));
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
  setTimeout(() => loadBust().then(b => headSpriteSoon(makeHead(b))).then(s => reel.setHead(s)).catch(e => console.warn(e)), 2500);
  body = phys.link(head, headBody(phys, R, { x: seat.x, y: seat.y, z: seat.z }));
  body.linearDamping = 0.04; body.angularDamping = 0.05; body.mass = 7; body.updateMassProperties();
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
