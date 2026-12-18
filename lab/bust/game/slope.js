// Out the Window: the head rolls through the gallery window and down an endless marble slide.
// Steer, don't fall off, don't hit the exhibits. No physics engine: the head is maths against flat slabs, so it's cheap.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, makePedestal, stoneMat, worldUV, Particles, sfx, toast, card, $, PLINTH, talker, OW } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.9, env: 0.35, fov: 58, fog: ['#c98a6b', 14, 70] });
const { scene, camera } = app;
// dusk over the White Mountains (background is a canvas; fog colour matches the horizon)
{
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#2b2a4a'); sky.addColorStop(0.45, '#8a5a78'); sky.addColorStop(0.7, '#e09a6e'); sky.addColorStop(1, '#c98a6b');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  const ridge = (y0, amp, col, seed) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 512);
    for (let x = 0; x <= 1024; x += 8) g.lineTo(x, y0 - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + seed)) * (0.6 + 0.4 * Math.sin(x * 0.021 + seed * 3)) - 30 * Math.max(0, Math.sin(x * 0.004 + seed)));
    g.lineTo(1024, 512); g.fill(); };
  ridge(330, 90, '#6d4a5e', 1); ridge(370, 70, '#573b4d', 4); ridge(410, 50, '#43303d', 7);
  g.fillStyle = 'rgba(255,240,200,.9)'; g.beginPath(); g.arc(700, 300, 26, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}

// ---------- materials & shared bits ----------
const marble = stoneMat('carrara'), tiles = stoneMat('tiles'), wall = stoneMat('wall'), plaster = stoneMat('plaster'), brass = stoneMat('brass'), velvet = stoneMat('velvet');
const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, fog: false });
const R_OBS = { bust: { w: 0.24, d: 0.24, h: 0.62 }, column: { r: 0.17, h: 2.6 } };
let miniBust = null;
loadMiniBust(0.26).then(g => { miniBust = g; });

// ---------- the track ----------
const T = { slabs: [], obstacles: [], nextZ: 0, nextY: 0, nextX: 0, count: 0 };
const THICK = 0.28;
function slab(z0, len, y0, k, x, w, { floor = false } = {}) {
  const ang = Math.atan(k), hyp = Math.hypot(len, len * k);
  const g = new THREE.BoxGeometry(w, THICK, hyp);
  const m = new THREE.Mesh(g, floor ? tiles : marble);
  m.position.set(x, y0 - len * k / 2, z0 - len / 2); m.rotation.x = -ang; // +z end high
  m.translateY(-THICK / 2);
  m.receiveShadow = true; m.castShadow = !floor;
  if (!floor) for (const s of [-1, 1]) { // glowing gold edges, so you can read the track at speed
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, hyp), edgeMat); e.position.set(s * w / 2, THICK / 2, 0); m.add(e);
  }
  scene.add(m); worldUV(m, 3);
  const S = { z0, z1: z0 - len, y0, k, x, w, mesh: m };
  T.slabs.push(S); return S;
}
const groundY = (S, z) => S.y0 - (S.z0 - z) * S.k;
function slabAt(x, z) {
  for (const S of T.slabs) if (z <= S.z0 && z >= S.z1 && Math.abs(x - S.x) <= S.w / 2) return S;
  return null;
}
function addObstacle(S, z, x, kind) {
  const y = groundY(S, z), grp = new THREE.Group(); grp.position.set(x, y, z);
  let box;
  if (kind === 'bust') {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), marble); p.position.y = 0.17; p.castShadow = true; grp.add(p);
    if (miniBust) { const b = new THREE.Mesh(miniBust, plaster); b.position.y = 0.34; b.rotation.y = Math.PI + (Math.random() - 0.5) * 0.8; b.castShadow = true; grp.add(b); }
    box = { hx: 0.12, hz: 0.12, h: 0.62 };
  } else if (kind === 'rope') {
    const span = 0.55 + Math.random() * 0.35;
    for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.8, 10), brass); st.position.set(s * span / 2, 0.4, 0); st.castShadow = true; grp.add(st); }
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-span / 2, 0.74, 0), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(span / 2, 0.74, 0));
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.014, 6), velvet); grp.add(rope);
    box = { hx: span / 2 + 0.03, hz: 0.04, h: 0.8 };
  } else {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 2.6, 20), marble); c.position.y = 1.3; c.castShadow = true; grp.add(c); worldUV(c, 3);
    box = { hx: 0.17, hz: 0.17, h: 2.6 };
  }
  scene.add(grp);
  T.obstacles.push({ grp, x, z, y, ...box });
}
function nextSlab() {
  const dist = -T.nextZ, diff = Math.min(1, Math.max(0, (dist - 15) / 700));
  let gap = 0;
  if (T.count > 1 && Math.random() < 0.16 + 0.2 * diff) gap = 0.9 + Math.random() * (0.7 + 1.6 * diff);
  const len = 7 + Math.random() * 8, k = 0.14 + Math.random() * 0.14 + diff * 0.12;
  const w = (1.8 - 0.8 * diff) * (0.85 + Math.random() * 0.3);
  const x = Math.max(-3, Math.min(3, T.nextX + (Math.random() - 0.5) * (gap ? 1.4 : 0.9)));
  const z0 = T.nextZ - gap, y0 = T.nextY - (gap ? gap * 0.45 + 0.3 : 0);
  const S = slab(z0, len, y0, k, x, w);
  // obstacles: spaced further apart the faster you're going, and always leaving a lane at least 0.6 m wide
  const v = 5.5 + dist * 0.012, gapZ = 1.6 + v * 0.28;
  if (T.count > 0) for (let z = z0 - gapZ * 1.2; z > S.z1 + 0.8; z -= gapZ + Math.random() * 2.2) {
    if (Math.random() > 0.3 + 0.45 * diff) continue;
    const kind = Math.random() < 0.5 ? 'bust' : Math.random() < 0.6 ? 'rope' : 'column';
    const hw = kind === 'rope' ? 0.48 : kind === 'bust' ? 0.12 : 0.17, lane = 0.6;
    if (w < 2 * hw + lane) continue;
    // centre range that keeps one side clear: hug the left or right edge with some slack
    const side = Math.random() < 0.5 ? -1 : 1, maxOff = w / 2 - hw - 0.02, minOff = Math.max(0, hw + lane - w / 2);
    const off = minOff + Math.random() * Math.max(0, maxOff - minOff);
    addObstacle(S, z, x + side * Math.min(maxOff, off), kind);
  }
  T.nextZ = S.z1; T.nextY = groundY(S, S.z1); T.nextX = x; T.count++;
}
function cull(z) {
  T.slabs = T.slabs.filter(S => { if (S.z1 > z + 12) { scene.remove(S.mesh); S.mesh.traverse(o => o.geometry?.dispose()); return false; } return true; });
  T.obstacles = T.obstacles.filter(o => { if (o.z > z + 12) { scene.remove(o.grp); o.grp.traverse(m => { if (m.geometry && m.geometry !== miniBust) m.geometry.dispose(); }); return false; } return true; });
}

// ---------- the gallery you start in ----------
const ROOM = { y: 0, z0: 1.8, z1: -1.6 };
function buildRoom() {
  const floor = slab(ROOM.z0, ROOM.z0 - ROOM.z1, ROOM.y, 0, 0, 3.2, { floor: true });
  floor.room = true;
  const box = (w, h, d, x, y, z, mat = wall) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); worldUV(m, 3); return m; };
  box(3.4, 3, 0.15, 0, 1.5, ROOM.z0 + 0.08);              // back wall
  box(0.15, 3, 3.6, -1.68, 1.5, 0.1); box(0.15, 3, 3.6, 1.68, 1.5, 0.1); // sides
  // front wall with a tall window in it
  const wz = ROOM.z1 - 0.05;
  box(1.1, 3, 0.15, -1.15, 1.5, wz); box(1.1, 3, 0.15, 1.15, 1.5, wz); box(1.2, 1.2, 0.15, 0, 2.4, wz); box(1.2, 0.04, 0.15, 0, 0.02, wz);
  box(0.05, 1.8, 0.05, 0, 0.9, wz, marble); box(1.2, 0.05, 0.05, 0, 0.95, wz, marble); // mullions
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.8), new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, depthWrite: false }));
  glass.position.set(0, 0.9, wz); scene.add(glass);
  // a painting, for the comedy of leaving it behind
  const c = document.createElement('canvas'); c.width = 256; c.height = 320; const g = c.getContext('2d');
  g.fillStyle = '#2a2018'; g.fillRect(0, 0, 256, 320); g.fillStyle = '#d9c49a'; g.beginPath(); g.ellipse(128, 150, 60, 80, 0, 0, 7); g.fill();
  g.fillStyle = '#1b130d'; g.font = '600 22px Georgia'; g.textAlign = 'center'; g.fillText('Self-portrait', 128, 280); g.font = 'italic 16px Georgia'; g.fillText('(before the incident)', 128, 302);
  const pt = new THREE.CanvasTexture(c); pt.colorSpace = THREE.SRGBColorSpace;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.76, 0.04), brass); frame.position.set(-1.58, 1.55, 0.3); frame.rotation.y = Math.PI / 2; scene.add(frame);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.68), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.8 })); pic.position.set(-1.555, 1.55, 0.3); pic.rotation.y = Math.PI / 2; scene.add(pic);
  return glass;
}

// ---------- player ----------
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, speed: 0, mode: 'intro', grounded: false, airT: 0, startZ: 0, quip: 0 };
let head, R, chat, glass, best = 0;
try { best = +localStorage.getItem('bust-slope-best') || 0; } catch { }
$('best').textContent = best;
const dust = new Particles(app, 900, false), sparks = new Particles(app, 500, true);
const shards = [];
function shatter() {
  glass.visible = false; sfx('glass');
  const gm = new THREE.MeshPhysicalMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.5, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 36; i++) {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.05 + Math.random() * 0.12, Math.random() * 0.05); s.lineTo(Math.random() * 0.08, 0.06 + Math.random() * 0.12);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), gm);
    m.position.set((Math.random() - 0.5) * 1.1, 0.1 + Math.random() * 1.6, ROOM.z1 - 0.05); scene.add(m);
    shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, -1.5 - Math.random() * 3), w: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9), t: 0 });
  }
}

const keys = new Set();
addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code));
let touch = null;
const el = app.renderer.domElement;
el.addEventListener('pointerdown', e => { touch = e.clientX; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointermove', e => { if (touch !== null) touch = e.clientX; });
const lift = () => { touch = null; }; el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift);

const QUIPS = [[50, 'this is fine'], [120, 'I\'ve lost sight of the museum'], [220, 'is this... skiing?'], [350, 'do I get a gift shop discount for this'], [500, 'I can see Mt. Washington'], [700, 'my plinth misses me'], [1000, 'I am the sculpture now']];
const axis = new THREE.Vector3(), q = new THREE.Quaternion(), camGoal = new THREE.Vector3(), look = new THREE.Vector3();
let introT = 0;
app.onFrame((dt, t) => {
  if (!head) return;
  // ---- intro: drop, roll to the window, smash ----
  if (P.mode === 'intro') {
    introT += dt;
    if (introT < 0.9) { // bonk onto the gallery floor
      P.vy -= 14 * dt; P.y += P.vy * dt;
      if (P.y < ROOM.y + R) { P.y = ROOM.y + R; if (P.vy < -1.5) { sfx('thud', 0.9); dust.puff(new THREE.Vector3(P.x, 0.02, P.z), 50, '#efe9df'); chat.say(['ow. my everything', 'not again'], 1100, true); } P.vy = Math.abs(P.vy) * 0.3; }
    } else { // ...and roll, faster and faster, toward the window
      P.speed = Math.min(5, P.speed + dt * 4.2);
      if (introT > 1.4 && !P.saidWindow) { P.saidWindow = true; chat.say(['wait', 'is that a window', 'oh no'], 900, true); }
      P.y = ROOM.y + R;
    }
    P.z -= P.speed * dt;
    if (P.z < ROOM.z1 + R) { shatter(); P.mode = 'air'; P.vy = 0.6; chat.say(['I\'M FREE', 'WHEEEEE', 'see you never, plinth'], 1500, true); toast('out the window', 1500); P.startZ = P.z; }
  } else if (P.mode === 'air' || P.mode === 'run') {
    // ---- steering ----
    let steer = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
    if (touch !== null) steer += touch < innerWidth / 2 ? -1 : 1;
    const dist = Math.max(0, P.startZ - P.z);
    P.speed = Math.min(15, 5.5 + dist * 0.012);
    const maxV = 2.4 + P.speed * 0.12;
    P.vx += (steer * maxV - P.vx) * Math.min(1, dt * (P.grounded ? 9 : 3));
    P.x += P.vx * dt; P.z -= P.speed * dt;
    // ---- ground ----
    const S = slabAt(P.x, P.z);
    const gy = S ? groundY(S, P.z) + R : -Infinity;
    if (S && P.y <= gy + 0.02 && P.y > gy - 0.25) {
      if (!P.grounded) { // landing
        const hit = Math.min(1.5, (-P.vy - P.speed * S.k) / 4);
        if (P.airT > 0.35) { sfx('land', 0.5 + hit); dust.puff(new THREE.Vector3(P.x, gy - R + 0.02, P.z), 30, '#efe9df', { spread: 0.8 }); if (P.airT > 0.8) chat.say(['oof', 'stuck it', 'nailed it (with my face)'], 1100); }
        if (P.mode === 'air' && !S.room) { P.mode = 'run'; }
      }
      P.grounded = true; P.airT = 0; P.y = gy; P.vy = -P.speed * S.k;
    } else {
      if (P.grounded && P.mode === 'run' && Math.random() < 0.5) chat.say(['WHEEE', 'airborne!', 'oh no oh no'], 900);
      P.grounded = false; P.airT += dt; P.vy -= 16 * dt; P.y += P.vy * dt;
    }
    // ---- obstacles ----
    for (const o of T.obstacles) {
      if (Math.abs(P.z - o.z) > o.hz + R || Math.abs(P.x - o.x) > o.hx + R) continue;
      if (P.y - R > o.y + o.h || P.y + R < o.y) continue;
      return crash(o);
    }
    if (P.mode === 'run') {
      $('dist').textContent = Math.floor(dist);
      for (const [m, line] of QUIPS) if (dist > m && P.quip < m) { P.quip = m; chat.say(line, 1800, true); }
      // nearly off the edge?
      if (S && P.grounded && Math.abs(P.x - S.x) > S.w / 2 - 0.08) chat.say(['whoa whoa whoa', 'edge. EDGE.', 'too close'], 900);
    }
    const lowest = Math.min(...T.slabs.filter(s => s.z1 < P.z + 4).slice(0, 3).map(s => groundY(s, Math.max(s.z1, Math.min(s.z0, P.z)))));
    if (P.y < lowest - 4) return fell();
    while (T.nextZ > P.z - 90) nextSlab();
    cull(P.z);
  } else if (P.mode === 'dead') {
    P.vy -= 16 * dt; P.y += P.vy * dt; P.x += P.vx * dt; P.z -= P.speed * dt; P.speed *= Math.exp(-dt * 2);
  }
  // ---- roll the head ----
  const dz = P.speed * dt, dx = P.vx * dt;
  if (P.grounded || P.mode === 'intro') {
    axis.set(-dz, 0, -dx); const a = axis.length() / R;
    if (a > 0) { axis.normalize(); q.setFromAxisAngle(axis.set(-1, 0, 0).multiplyScalar(dz).add(new THREE.Vector3(0, 0, -dx)).normalize(), a); head.quaternion.premultiply(q); }
  } else head.rotateX(-dt * 6);
  head.position.set(P.x, P.y, P.z);
  // ---- shards ----
  for (const s of shards) { if (s.t > 2.5) continue; s.t += dt; s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; if (s.t > 2.5) s.m.visible = false; }
  // ---- camera ----
  const fast = Math.min(1, Math.max(0, (P.speed - 5) / 10));
  if (P.mode === 'intro') { camGoal.set(0.5, ROOM.y + 0.75, P.z + 1.6); look.set(P.x, P.y, P.z - 1.5); }
  else {
    // high enough to see over the edge you just rolled off, and never down in the track behind you
    const cz = P.z + 1.7 + fast * 0.6, under = slabAt(P.x * 0.7, cz);
    const floorY = under ? groundY(under, cz) + 0.85 : -Infinity;
    camGoal.set(P.x * 0.7, Math.max(P.y + 0.9 + fast * 0.3, floorY), cz);
    look.set(P.x * 0.85, P.y - 0.25, P.z - 3);
  }
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * (P.mode === 'dead' ? 1 : 7)));
  camera.lookAt(look);
  const fov = 58 + fast * 14; if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix(); }
  app.lightAt(head.position);
});

function end(title, lines) {
  P.mode = 'dead'; sfx('fail');
  const d = Math.floor(Math.max(0, P.startZ - P.z));
  const newBest = d > best; if (newBest) { best = d; try { localStorage.setItem('bust-slope-best', d); } catch { } $('best').textContent = best; }
  setTimeout(() => card(`<h2>${title}</h2><p>${d} m${newBest ? ' · new best!' : ` · best ${best} m`}</p><p>${lines[Math.floor(Math.random() * lines.length)]}</p>`,
    [['again', restart], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]), 900);
}
function crash(o) {
  sfx('thud', 1.2); sparks.puff(head.position, 40, '#fff2c8', { spread: 1.4, size: 0.01, life: 0.5, alpha: 1 });
  chat.say(OW, 1400, true); P.vx = -P.vx * 0.5 + (Math.random() - 0.5); P.vy = 3; P.speed = -1.5;
  end('Bonk.', ['You hit an exhibit. The exhibit hit back.', 'That bust was on loan.', 'Two heads were not better than one.']);
}
function fell() {
  chat.say(['bye', 'tell the plinth I loved it', 'AAAAAAA'], 1500, true);
  end('You fell.', ['The museum has been notified.', 'Gravity: 1. Head: 0.', 'Somewhere, a plinth weeps.']);
}
function restart() {
  document.getElementById('card').hidden = true; document.getElementById('card').classList.remove('on');
  for (const S of T.slabs) { scene.remove(S.mesh); } for (const o of T.obstacles) scene.remove(o.grp);
  T.slabs = []; T.obstacles = []; T.count = 0;
  // start straight on the slide this time (no window)
  T.nextZ = -3; T.nextY = -2; T.nextX = 0;
  slab(T.nextZ, 8, T.nextY, 0.15, 0, 1.8); T.nextZ = -11; T.nextY = -2 - 8 * 0.15; T.count = 1;
  Object.assign(P, { x: 0, y: -1.2, z: -3.5, vx: 0, vy: 0, speed: 5.5, mode: 'air', grounded: false, airT: 0, startZ: -3.5, quip: 0 });
  head.quaternion.identity(); $('dist').textContent = 0;
  toast('again!', 900);
}

// ---------- go ----------
loadBust().then(b => {
  R = b.radius * 0.92;
  glass = buildRoom();
  const ped = makePedestal(b); ped.position.set(-0.55, ROOM.y, 1.05); scene.add(ped);
  head = makeHead(b); scene.add(head);
  chat = talker(app, () => head.position);
  // the track starts just below the window
  T.nextZ = ROOM.z1 - 0.7; T.nextY = ROOM.y - 2.2; T.nextX = 0;
  slab(T.nextZ, 9, T.nextY, 0.16, 0, 2.0); T.nextZ -= 9; T.nextY -= 9 * 0.16; T.count = 1;
  while (T.nextZ > -90) nextSlab();
  Object.assign(P, { x: 0.05, y: ROOM.y + PLINTH.h + 0.35, z: 1.0, vy: 0, speed: 0 });
  camera.position.set(0.6, 1, 3); look.set(0, 0.4, -1);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, P, T, restart };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
