// Head Pinball: the head is the ball. The pop bumpers are tiny plaster busts. Light H-E-A-D for a bonus. Three heads.
// Hand-rolled 2D physics on the table plane (x across, y up the table); drawn flat in 3D with x = x, z = -y.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, stoneMat, Particles, sfx, toast, card, $, talker, OW } from './kit.js';

const app = createApp({ exposure: 1.0, env: 0.4, fov: 44, bg: ['#26203a', '#07060c'] });
const { scene, camera } = app;
app.key.intensity = 2.2;

const TW = 2.4, TL = 4.4, C = -0.14; // table width, length, playfield centre x (the shooter lane takes the right edge)
const LANE_X = 0.92, TOPR = 1.2, TOPY = TL - TOPR; // shooter lane wall, top arc radius & centre height
const W3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

// ---------- table art ----------
{
  const c = document.createElement('canvas'); c.width = 512; c.height = 940; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 940); gr.addColorStop(0, '#2b2050'); gr.addColorStop(1, '#120e22'); g.fillStyle = gr; g.fillRect(0, 0, 512, 940);
  g.strokeStyle = 'rgba(233,196,106,.25)'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(230, 300, 60 + i * 26, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = 'rgba(233,196,106,.9)'; g.textAlign = 'center'; g.font = '700 54px Georgia, serif'; g.fillText('HEAD', 230, 600); g.font = 'italic 34px Georgia, serif'; g.fillText('pinball', 230, 640);
  g.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(230 - 40 + i * 20, 760); g.lineTo(230 - 30 + i * 20, 720); g.lineTo(230 - 20 + i * 20, 760); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TW, TL + 0.2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.1 }));
  top.rotation.x = -Math.PI / 2; top.position.set(0, 0, -(TL + 0.2) / 2 + 0.2); top.receiveShadow = true; scene.add(top);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(TW + 0.3, 0.4, TL + 0.6), new THREE.MeshStandardMaterial({ color: 0x3a1d14, roughness: 0.6 }));
  cab.position.set(0, -0.21, -TL / 2 + 0.1); scene.add(cab);
}

// ---------- walls: segments [ax, ay, bx, by, kick] ----------
const SEG = [];
const wallMat = stoneMat('carrara'), rail = new THREE.MeshStandardMaterial({ color: 0xd8b25e, metalness: 0.8, roughness: 0.3 });
function wall(ax, ay, bx, by, { kick = 0, mat = wallMat, h = 0.09, show = true } = {}) {
  SEG.push({ ax, ay, bx, by, kick });
  if (!show) return;
  const len = Math.hypot(bx - ax, by - ay), m = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, len), mat);
  m.position.copy(W3((ax + bx) / 2, (ay + by) / 2, h / 2)); m.rotation.y = Math.atan2(bx - ax, -(by - ay)); /* box length (local z) along the segment */ m.castShadow = true; scene.add(m);
  return m;
}
wall(-TW / 2, -0.4, -TW / 2, TOPY); wall(TW / 2, -0.4, TW / 2, TOPY);
for (let i = 0; i < 16; i++) { const a0 = i / 16 * Math.PI, a1 = (i + 1) / 16 * Math.PI; wall(Math.cos(a0) * TOPR, TOPY + Math.sin(a0) * TOPR, Math.cos(a1) * TOPR, TOPY + Math.sin(a1) * TOPR, { mat: rail }); }
wall(LANE_X, -0.4, LANE_X, 2.95, { mat: rail });                                  // shooter lane (stops well short of the top rail, so nothing wedges)
// one-way gate at the top of the shooter lane: open going up, a ramp back into play coming down
const GATE = { ax: LANE_X, ay: 2.95, bx: TW / 2, by: 3.4 };
{ const g = wall(GATE.ax, GATE.ay, GATE.bx, GATE.by, { mat: rail, h: 0.05, show: true }); SEG.pop(); }
// guides down to the flippers, and slingshots (they kick)
const FL = { lx: C - 0.6, rx: C + 0.6, y: 0.62, len: 0.5, rest: -0.52, up: 0.5 };
wall(-TW / 2, 1.3, FL.lx - 0.02, FL.y + 0.04); wall(LANE_X, 1.3, FL.rx + 0.02, FL.y + 0.04);
const slings = [wall(C - 0.86, 1.32, C - 0.6, 0.95, { kick: 3.2, mat: new THREE.MeshStandardMaterial({ color: 0xe0601f, emissive: 0x401000 }) }),
  wall(C + 0.86, 1.32, C + 0.6, 0.95, { kick: 3.2, mat: new THREE.MeshStandardMaterial({ color: 0xe0601f, emissive: 0x401000 }) })];
wall(C - 0.86, 1.32, C - 0.86, 1.0, { show: false }); wall(C + 0.86, 1.32, C + 0.86, 1.0, { show: false });

// ---------- bumpers: tiny busts on red pop bumpers ----------
const BUMP = [[C - 0.42, 2.95], [C + 0.42, 2.95], [C, 2.4]].map(([x, y]) => ({ x, y, r: 0.15, flash: 0 }));
const bumpMat = BUMP.map(() => new THREE.MeshStandardMaterial({ color: 0xb0222c, roughness: 0.5, emissive: 0x000000 }));
BUMP.forEach((b, i) => {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.05, 0.08, 28), bumpMat[i]); base.position.copy(W3(b.x, b.y, 0.04)); base.castShadow = true; scene.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r, 0.012, 6, 28), rail); ring.rotation.x = Math.PI / 2; ring.position.copy(W3(b.x, b.y, 0.08)); scene.add(ring);
  b.base = base;
});
loadMiniBust(0.2).then(g => BUMP.forEach(b => { const m = new THREE.Mesh(g, stoneMat('plaster')); m.position.copy(W3(b.x, b.y, 0.08)); m.castShadow = true; scene.add(m); b.bust = m; }));
// H-E-A-D rollovers along the top
const LET = ['H', 'E', 'A', 'D'].map((ch, i) => {
  const x = C + (i - 1.5) * 0.3, y = 3.62;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 44px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), new THREE.MeshBasicMaterial({ map: t, color: 0x554a66, transparent: true })); m.rotation.x = -Math.PI / 2; m.position.copy(W3(x, y, 0.003)); scene.add(m);
  return { x, y, on: false, m };
});
// flippers
const flipMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.35 }), rubber = new THREE.MeshStandardMaterial({ color: 0xb0222c, roughness: 0.6 });
function flipper(side) {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(FL.len, 0.07, 0.075), flipMat); body.position.x = FL.len / 2; g.add(body);
  const r = new THREE.Mesh(new THREE.BoxGeometry(FL.len, 0.04, 0.085), rubber); r.position.set(FL.len / 2, 0.01, 0); g.add(r);
  g.position.copy(W3(side < 0 ? FL.lx : FL.rx, FL.y, 0.04)); g.traverse(o => { o.castShadow = true; }); scene.add(g);
  return { side, a: FL.rest, w: 0, on: false, g, px: side < 0 ? FL.lx : FL.rx, py: FL.y };
}
const flips = [flipper(-1), flipper(1)];
const flipDir = (f, a) => f.side < 0 ? [Math.cos(a), Math.sin(a)] : [-Math.cos(a), Math.sin(a)];
// plunger
const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 12), rail); plunger.rotation.x = Math.PI / 2; scene.add(plunger);

// ---------- ball ----------
let head, R, chat;
const B = { x: 1.06, y: 0.3, vx: 0, vy: 0, phase: 'intro', power: 0, charging: false, t: 0 };
const S = { balls: 3, score: 0, best: 0, mult: 1 };
try { S.best = +localStorage.getItem('bust-pinball-best') || 0; } catch { }
$('best').textContent = S.best;
const sparks = new Particles(app, 600, true);
const GY = 4.2, E = 0.35;
function add(n, why) { S.score += n * S.mult; $('score').textContent = S.score; }
function collideSeg(ax, ay, bx, by, rad, sx = 0, sy = 0, kick = 0, onHit) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
  let t = ((B.x - ax) * ex + (B.y - ay) * ey) / l2; t = Math.max(0, Math.min(1, t));
  const qx = ax + ex * t, qy = ay + ey * t, dx = B.x - qx, dy = B.y - qy, d = Math.hypot(dx, dy);
  if (d >= R + rad || d < 1e-6) return false;
  const nx = dx / d, ny = dy / d; B.x = qx + nx * (R + rad); B.y = qy + ny * (R + rad);
  const svx = sx ? -sx * (qy - sy) : 0, svy = sx ? sx * (qx - (onHit?.px ?? 0)) : 0; // flipper surface velocity (sx = omega)
  const rvx = B.vx - svx, rvy = B.vy - svy, vn = rvx * nx + rvy * ny;
  if (vn < 0) { B.vx -= (1 + E) * vn * nx; B.vy -= (1 + E) * vn * ny; if (kick) { B.vx += nx * kick; B.vy += ny * kick; } return -vn; }
  return 0.0001;
}
function step(h) {
  // flippers
  for (const f of flips) {
    const target = f.on ? FL.up : FL.rest, prev = f.a;
    f.a += Math.sign(target - f.a) * Math.min(Math.abs(target - f.a), (f.on ? 22 : 14) * h);
    f.w = (f.a - prev) / h * (f.side < 0 ? 1 : -1); // angular velocity in table space (ccw +)
  }
  B.vy -= GY * h; B.x += B.vx * h; B.y += B.vy * h;
  if (B.vy < 0) collideSeg(GATE.ax, GATE.ay, GATE.bx, GATE.by, 0.02);
  for (const s of SEG) { const hit = collideSeg(s.ax, s.ay, s.bx, s.by, 0.02, 0, 0, s.kick); if (hit > 0.6) { if (s.kick) { sfx('knock', 0.8); add(10); } else if (hit > 2) sfx('clack', hit / 6); } }
  for (const f of flips) {
    const [dx, dy] = flipDir(f, f.a), tx = f.px + dx * FL.len, ty = f.py + dy * FL.len;
    const hit = collideSeg(f.px, f.py, tx, ty, 0.035, f.w, f.py, 0, { px: f.px });
    if (hit > 1.5 && Math.abs(f.w) > 1) sfx('kick');
  }
  for (const b of BUMP) {
    const dx = B.x - b.x, dy = B.y - b.y, d = Math.hypot(dx, dy);
    if (d < R + b.r) {
      const nx = dx / d, ny = dy / d; B.x = b.x + nx * (R + b.r); B.y = b.y + ny * (R + b.r);
      const vn = B.vx * nx + B.vy * ny; B.vx -= 2 * vn * nx; B.vy -= 2 * vn * ny; B.vx += nx * 2.6; B.vy += ny * 2.6;
      b.flash = 1; add(100); sfx('clack', 1); if (Math.random() < 0.35) chat.say(['ow', 'hey that\'s me', 'sorry, small me', 'BONK', ...OW], 600);
      for (let k = 0; k < 10; k++) sparks.emit(W3(b.x + nx * b.r, b.y + ny * b.r, 0.1), new THREE.Vector3(nx * 2 + (Math.random() - .5), 1 + Math.random(), -ny * 2 + (Math.random() - .5)), new THREE.Color('#ffd58a').multiplyScalar(2), 0.012, 0.35, { grav: 4 });
    }
  }
  const sp = Math.hypot(B.vx, B.vy); if (sp > 9) { B.vx *= 9 / sp; B.vy *= 9 / sp; }
  for (const L of LET) if (!L.on && Math.hypot(B.x - L.x, B.y - L.y) < 0.1) { L.on = true; L.m.material.color.set(0xe9c46a); add(50); sfx('ping');
    if (LET.every(l => l.on)) { add(1000); S.mult = Math.min(5, S.mult + 1); toast(`H·E·A·D!  ×${S.mult}`, 1200); chat.say(['that\'s my name!', 'HEAD!!', 'spell it out'], 1200, true); setTimeout(() => LET.forEach(l => { l.on = false; l.m.material.color.set(0x554a66); }), 900); } }
}
function launch() { if (B.phase !== 'plunger') return; B.vy = 5.2 + B.power * 4.4; B.vx = 0; B.phase = 'play'; sfx('whoosh', 0.8); chat.say(['LAUNCH', 'wheee', 'here we go again'], 800); }
function drain() {
  B.phase = 'drain'; S.balls--; $('balls').textContent = S.balls; sfx('fail'); S.mult = 1;
  chat.say(['DRAIN', 'nooo the gutter', 'flippers?? hello??', 'I slipped'], 1300, true);
  setTimeout(() => { if (S.balls <= 0) return finish(); B.x = 1.06; B.y = 0.3; B.vx = B.vy = 0; B.phase = 'plunger'; toast(`head ${4 - S.balls} of 3`, 900); }, 1300);
}
function finish() {
  B.phase = 'done';
  const nb = S.score > S.best; if (nb) { S.best = S.score; try { localStorage.setItem('bust-pinball-best', S.best); } catch { } $('best').textContent = S.best; }
  card(`<h2>${S.score.toLocaleString()}</h2><p>${nb ? 'new high score!' : `best ${S.best.toLocaleString()}`}</p><p>${S.score > 8000 ? 'Pinball wizard. Pinball head.' : S.score > 3000 ? 'The tiny busts need a lie down.' : 'Tilt. (You didn\'t tilt. It just felt like a tilt.)'}</p>`,
    [['play again', () => location.reload()], ['other games', () => { location.href = './'; }]]);
}

// ---------- input: keys, or touch halves (right edge launches) ----------
const keys = new Set();
addEventListener('keydown', e => {
  if (keys.has(e.code)) return; keys.add(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') flips[0].on = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') flips[1].on = true;
  if (e.code === 'Space' || e.code === 'ArrowDown') { e.preventDefault(); if (B.phase === 'plunger') { B.charging = true; B.power = 0; } }
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') flips[0].on = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') flips[1].on = false;
  if ((e.code === 'Space' || e.code === 'ArrowDown') && B.charging) { B.charging = false; launch(); }
});
const pointers = new Map(), el = app.renderer.domElement;
el.addEventListener('pointerdown', e => {
  el.setPointerCapture(e.pointerId);
  if (B.phase === 'plunger' && e.clientX > innerWidth * 0.6) { B.charging = true; B.power = 0; pointers.set(e.pointerId, 'plunger'); return; }
  const f = e.clientX < innerWidth / 2 ? 0 : 1; flips[f].on = true; pointers.set(e.pointerId, f);
});
const up = e => { const w = pointers.get(e.pointerId); pointers.delete(e.pointerId); if (w === 'plunger') { B.charging = false; launch(); } else if (w !== undefined) flips[w].on = [...pointers.values()].includes(w); };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

// ---------- loop ----------
const axis = new THREE.Vector3(), q = new THREE.Quaternion();
app.onFrame((dt, t) => {
  if (!head) return;
  if (B.phase === 'intro') { B.t += dt; if (B.t > 0.8) { B.phase = 'plunger'; toast('hold space to launch', 1400); chat.say(['I\'m the ball again, aren\'t I', 'pinball? with my FACE?'], 1500, true); } }
  if (B.phase === 'plunger') { B.x = 1.06; B.y = 0.3; if (B.charging) B.power = Math.min(1, B.power + dt * 0.9); }
  const n = 10;
  if (B.phase === 'play') {
    for (let i = 0; i < n; i++) step(dt / n);
    // a ball resting mid-table gets a little nudge (the table 'tilts' itself)
    if (Math.hypot(B.vx, B.vy) < 0.08) { B.still = (B.still || 0) + dt; if (B.still > 0.6) { B.vx += (Math.random() - 0.5) * 1.5; B.vy -= 0.5; B.still = 0; chat.say('*nudge*', 600); } } else B.still = 0;
    if (B.x > LANE_X && B.y < 0.3) { B.phase = 'plunger'; B.vx = B.vy = 0; chat.say(['not enough oomph', 'try again, harder'], 900); } // fell back down the shooter lane
    else if (B.y < -0.3) drain();
  } else for (const f of flips) { const target = f.on ? FL.up : FL.rest; f.a += Math.sign(target - f.a) * Math.min(Math.abs(target - f.a), 20 * dt); }
  // draw
  for (const f of flips) f.g.rotation.y = f.side < 0 ? f.a : Math.PI - f.a;
  for (const [i, b] of BUMP.entries()) { b.flash = Math.max(0, b.flash - dt * 5); bumpMat[i].emissive.setRGB(b.flash * 0.9, b.flash * 0.3, 0); if (b.bust) b.bust.scale.setScalar(1 + b.flash * 0.15); }
  plunger.position.copy(W3(1.06, 0.3 - R - 0.14 - (B.charging ? B.power * 0.15 : 0), 0.06));
  const sp = Math.hypot(B.vx, B.vy);
  if (B.phase === 'play' && sp > 0.01) { axis.set(B.vy, 0, B.vx).normalize(); q.setFromAxisAngle(axis.set(-B.vy, 0, -B.vx).normalize(), sp * dt / R); head.quaternion.premultiply(q); }
  head.position.copy(W3(B.x, B.y, R));
  camera.position.set(C * 0.4, 3.35, 1.55); camera.lookAt(C * 0.5, -0.3, -2.0);
  app.lightAt(W3(C, 2, 0));
});

loadBust().then(b => {
  R = b.radius * 0.95;
  head = makeHead(b); head.scale.setScalar(0.98); scene.add(head);
  chat = talker(app, () => head.position);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, B, S, flips, launch, drain };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
