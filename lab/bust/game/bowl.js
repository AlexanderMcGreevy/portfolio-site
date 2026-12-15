// Bust Bowling: you are the ball. The pins are ten tiny plaster busts of you. Five frames.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, stoneMat, staticBox,
  headBody, dropIn, Particles, sfx, toast, card, $, rnd, talker, OW, mixer } from './kit.js';
import { createMusic } from './music.js';
import * as Board from './leaderboard.js';
const music = createMusic(mixer); music.mode('alley'); // a lounge-y alley groove once there's sound

const app = createApp({ exposure: 0.8, env: 0.3, fov: 42, bg: ['#2b2420', '#0b0908'] });
const { scene, camera } = app;
const phys = createWorld();
// livelier pin action: pins bounce off each other and slide more, so a pocket hit can take the whole rack
{ const W = phys.world, M = phys.M, cm = (a, b) => W.getContactMaterial(a, b);
  Object.assign(cm(M.pin, M.pin), { restitution: 0.55, friction: 0.12 }); Object.assign(cm(M.pin, M.floor), { restitution: 0.25, friction: 0.22 }); Object.assign(cm(M.pin, M.head), { restitution: 0.45, friction: 0.08 }); }
const LANE = { hw: 0.525, top: 0.06, z0: 1.2, z1: -9.6, gutter: 0.25 };
const HEADPIN = -8.4;

// ---------- the lane ----------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 20), stoneMat('tiles', { space: 'world' }));
floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -4); floor.receiveShadow = true; scene.add(floor);
const len = LANE.z0 - LANE.z1, zc = (LANE.z0 + LANE.z1) / 2;
const lane = staticBox(phys, scene, { x: LANE.hw, y: LANE.top / 2, z: len / 2 }, { x: 0, y: LANE.top / 2, z: zc }, stoneMat('lane', { space: 'world' }), { material: phys.M.floor, cast: false });
const nero = stoneMat('nero', { space: 'world' }), carrara = stoneMat('carrara', { space: 'world' }), velvet = stoneMat('velvet');
// the aiming arrows, inlaid in nero
{
  const tri = new THREE.Shape(); tri.moveTo(-0.022, 0); tri.lineTo(0.022, 0); tri.lineTo(0, -0.12);
  const ag = new THREE.ShapeGeometry(tri), am = new THREE.MeshStandardMaterial({ color: 0x0b0a0b, roughness: 0.25 });
  for (let i = -3; i <= 3; i++) { const m = new THREE.Mesh(ag, am); m.rotation.x = -Math.PI / 2; m.position.set(i * 0.13, LANE.top + 0.001, -4.5 - Math.abs(i) * 0.09); scene.add(m); }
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
  const gut = new THREE.Mesh(new THREE.PlaneGeometry(LANE.gutter, len), nero); gut.rotation.x = -Math.PI / 2; gut.position.set(gx, 0.001, zc); gut.receiveShadow = true; scene.add(gut);
  staticBox(phys, scene, { x: 0.04, y: 0.15, z: len / 2 }, { x: s * (LANE.hw + LANE.gutter + 0.04), y: 0.15, z: zc }, carrara);
  // kickbacks: taller side walls round the pin deck, so the head and pins stay in the pit
  staticBox(phys, scene, { x: 0.04, y: 0.36, z: 1.5 }, { x: s * (LANE.hw + LANE.gutter + 0.04), y: 0.36, z: HEADPIN - 0.9 }, nero);
}
// the pit: a velvet curtain and a back wall
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.6, z: 0.05 }, { x: 0, y: 0.6, z: LANE.z1 - 0.35 }, velvet);
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.03, z: 0.18 }, { x: 0, y: -0.02, z: LANE.z1 - 0.15 }, null, { material: phys.M.floor });
const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 160;
{ const g = sign.getContext('2d'); g.fillStyle = '#1b1510'; g.fillRect(0, 0, 1024, 160); g.strokeStyle = '#c9a25a'; g.lineWidth = 6; g.strokeRect(10, 10, 1004, 140);
  g.fillStyle = '#e9c46a'; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('THE McGREEVY COLLECTION', 512, 70);
  g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#b9ad97'; g.fillText('please do not bowl the exhibits', 512, 122); }
const st = new THREE.CanvasTexture(sign); st.colorSpace = THREE.SRGBColorSpace;
const SIGN = { mode: null, t: 0, last: 0 };
function drawSign(mode, t) {
  const g = sign.getContext('2d'), W = 1024, H = 160;
  if (!mode) { g.fillStyle = '#1b1510'; g.fillRect(0, 0, W, H); g.strokeStyle = '#c9a25a'; g.lineWidth = 6; g.strokeRect(10, 10, W - 20, H - 20);
    g.fillStyle = '#e9c46a'; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('THE McGREEVY COLLECTION', W / 2, 70);
    g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#b9ad97'; g.fillText('please do not bowl the exhibits', W / 2, 122); st.needsUpdate = true; return; }
  const col = { STRIKE: ['#ffd23f', '#ff3fa4'], SPARE: ['#7cf2c8', '#3fe0ff'], GUTTER: ['#9a8f86', '#5a5048'], 'TURKEY': ['#ffb02e', '#ff5a2e'] }[mode] || ['#fff', '#888'];
  g.fillStyle = '#0d0a14'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) { const on = (i + Math.floor(t * 14)) % 3 === 0; g.fillStyle = on ? col[0] : '#3a2e20'; const x = 16 + i * 21.9; g.beginPath(); g.arc(x, 12, 5, 0, 7); g.fill(); g.beginPath(); g.arc(x, H - 12, 5, 0, 7); g.fill(); }
  g.save(); g.translate(W / 2, H / 2 + 4); const k = 1 + 0.06 * Math.sin(t * 18); g.scale(k, k);
  g.font = '900 104px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = col[1]; g.strokeText(mode + (mode === 'GUTTER' ? '' : '!'), 0, 0);
  g.fillStyle = Math.floor(t * 8) % 2 ? '#fff8e0' : col[0]; g.fillText(mode + (mode === 'GUTTER' ? '' : '!'), 0, 0); g.restore(); st.needsUpdate = true;
}
const signM = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.234), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0 })); signM.position.set(0, 1.45, LANE.z1 - 0.29); scene.add(signM);

// ---------- pins: tiny plaster busts on red-striped bases ----------
const PIN = { r: 0.058, h: 0.37 };
const pins = [];
const plaster = stoneMat('plaster'), stripe = new THREE.MeshStandardMaterial({ color: 0xb0222c, roughness: 0.6 });
function pinSpots() {
  const s = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= k; i++) s.push([(i - k / 2) * 0.305, HEADPIN - k * 0.264]); return s;
}
async function makePins() {
  const g = await loadMiniBust(0.27);
  const base = new THREE.CylinderGeometry(0.05, PIN.r, 0.1, 24), band = new THREE.CylinderGeometry(0.0505, 0.0525, 0.018, 24);
  for (const [x, z] of pinSpots()) {
    const grp = new THREE.Group();
    const b = new THREE.Mesh(base, plaster); b.position.y = -PIN.h / 2 + 0.05;
    const r = new THREE.Mesh(band, stripe); r.position.y = -PIN.h / 2 + 0.075;
    const bust = new THREE.Mesh(g, plaster); bust.position.y = -PIN.h / 2 + 0.1; bust.rotation.y = (rnd() - 0.5) * 0.6;
    [b, r, bust].forEach(m => { m.castShadow = true; m.receiveShadow = true; grp.add(m); });
    scene.add(grp);
    const body = new CANNON.Body({ mass: 1.35, material: phys.M.pin, shape: new CANNON.Cylinder(0.05, PIN.r, PIN.h, 12), sleepSpeedLimit: 0.12, sleepTimeLimit: 0.4 });
    phys.world.addBody(body); phys.link(grp, body);
    body.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 0.7 && rnd() < 0.5) sfx('pin', v / 3, body.position.x); });
    pins.push({ grp, body, home: [x, z], down: false });
  }
  resetPins(true);
}
function resetPins(all) {
  for (const p of pins) {
    if (!all && p.down) continue;
    p.down = false; p.grp.visible = true;
    if (!phys.world.bodies.includes(p.body)) phys.world.addBody(p.body);
    p.body.position.set(p.home[0], LANE.top + PIN.h / 2 + 0.002, p.home[1]); p.body.quaternion.set(0, 0, 0, 1);
    p.body.velocity.setZero(); p.body.angularVelocity.setZero(); p.body.sleep();
  }
}
const isDown = p => {
  const up = new CANNON.Vec3(0, 1, 0); p.body.quaternion.vmult(up, up);
  return up.y < 0.8 || p.body.position.y < LANE.top + 0.1 || Math.hypot(p.body.position.x - p.home[0], p.body.position.z - p.home[1]) > 0.12;
};

// ---------- game state ----------
const G = { phase: 'intro', frame: 0, roll: 0, frames: [], x: 0, ang: 0, spin: 0, spinV: 0, aimT: 0, power: 0, charging: false, hitPins: false, t0: 0, ts: 1, slowUntil: 0, simT: 0, shake: 0, firstHit: false, strikes: 0 };
let head, body, R, chat;
const dust = new Particles(app, 1200, false), confetti = new Particles(app, 700, false);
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
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (G.phase === 'ready' && !G.charging) { G.charging = true; G.power = 0; } } });
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space' && G.charging) { G.charging = false; $('meter').classList.remove('on'); if (G.phase === 'ready') throwBall(2.5 + G.power * 6.5, G.ang, G.spin); }
});

function throwBall(speed, ang, spin = 0) {
  G.phase = 'rolling'; G.t0 = app.t; G.simT = 0; G.hooked = 0; G.hitPins = false; G.firstHit = false; G.spinV = spin; AIM.mesh.visible = false;
  const vx = Math.sin(ang) * speed, vz = -Math.cos(ang) * speed;
  body.velocity.set(vx, 0, vz); body.angularVelocity.set(vz / R, 0, -vx / R);
  sfx('whoosh', .32 + speed*.06, body.position.x);
  pins.forEach(p => p.body.wakeUp());
  if (Math.abs(spin) > 0.6) setTimeout(() => chat.say(['watch the hook', 'I am curving. on purpose.', 'spin doctor'], 1200, true), 500);
  else if (speed > 8.5) chat.say(['FULL SEND', 'I can see my house', 'too fast too fast'], 1200, true);
  else if (speed < 3.2) chat.say(['gentle...', 'is this... bowling?', 'I am rolling. slowly. with dignity'], 1500, true);
}
function readyBall() {
  G.phase = 'ready'; G.x = 0; AIM.mesh.visible = true; G.ts = 1;
  body.velocity.setZero(); body.angularVelocity.setZero();
  body.position.set(0, LANE.top + R + 0.01, 0.55); body.quaternion.setFromEuler(0, Math.PI, 0);
  drawBoard();
}
// the scoreboard: five frames, roll marks and running totals
function drawBoard() {
  const el = $('board'); if (!el) return;
  const all = G.frames.flat(); let run = 0, k = 0, html = '';
  for (let f = 0; f < 5; f++) {
    const fr = G.frames[f] || [], done = fr[0] === 10 || fr.length === 2;
    let tot = '';
    if (done) { const need = fr[0] === 10 ? 2 : fr[0] + fr[1] === 10 ? 1 : 0, nx = all.slice(k + fr.length, k + fr.length + need);
      if (nx.length === need) { run += fr[0] + (fr[1] ?? 0) + nx.reduce((a, b) => a + b, 0); tot = run; } k += fr.length; }
    const m = f < G.frames.length ? marks(fr).split(' ') : [];
    html += `<div class="fr${f === G.frame && G.phase !== 'done' ? ' cur' : ''}"><i>${f + 1}</i><b>${m[0] ?? ''}</b><b>${m[1] ?? ''}</b><u>${tot}</u></div>`;
  }
  el.innerHTML = html;
}
function confettiAt(z, n = 160) { const c = new THREE.Color(); for (let i = 0; i < n; i++) { c.setHSL(Math.random(), 0.9, 0.6); confetti.emit(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.3, z), new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 2), c.clone().multiplyScalar(1.6), 0.025, 2.4, { grav: 4, drag: 0.8, alpha: 1 }); } }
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
function marks(f) {
  return f.map((n, i) => (i === 0 && n === 10) ? 'X' : (i === 1 && f[0] + n === 10) ? '/' : n === 0 ? '–' : n).join(' ');
}
function score() {
  // proper ten-pin bonuses, five frames
  let s = 0; const all = G.frames.flat();
  let k = 0;
  for (let f = 0; f < G.frames.length; f++) {
    const fr = G.frames[f];
    if (fr[0] === 10) { s += 10 + (all[k + 1] ?? 0) + (all[k + 2] ?? 0); k += 1; }
    else if (fr.length === 2 && fr[0] + fr[1] === 10) { s += 10 + (all[k + 2] ?? 0); k += 2; }
    else { s += fr.reduce((a, b) => a + b, 0); k += fr.length; }
  }
  return s;
}
function settle() {
  G.phase = 'counting';
  const already = pins.filter(p => p.down).length;
  let now = 0;
  for (const p of pins) if (!p.down && isDown(p)) { p.down = true; now++; }
  const fr = (G.frames[G.frame] ||= []);
  fr.push(now);
  $('score').textContent = score(); drawBoard();
  const total = already + now;
  let say = null, big = null;
  if (G.roll === 0 && total === 10) { big = 'STRIKE'; say = ['ten tiny me\'s, down', 'sorry little guys', 'I contain multitudes. had.']; }
  else if (G.roll === 1 && total === 10) { big = 'SPARE'; say = ['cleaned up', 'tidy']; }
  else if (now === 0) { big = G.roll === 0 && body.position.x ** 2 > LANE.hw ** 2 ? 'GUTTER' : null; say = ['gutter. like my posture', 'that one\'s on the lane', 'the lane is crooked', 'nobody saw that']; }
  else if (now >= 7) say = ['they look like me. this is unsettling', 'whoa', 'carnage'];
  else say = ['ok, ok', 'respectable', 'they flinched'];
  if (big === 'STRIKE') { G.strikes++; if (G.strikes >= 3) big = 'TURKEY'; } else G.strikes = 0;
  if (big) { SIGN.mode = big; SIGN.t = 0; }
  setTimeout(() => chat.say(big === 'TURKEY' ? ['A TURKEY', 'three in a row. gobble.', 'I am the bowling'] : say, 1700, true), big ? 400 : 0);
  if (big === 'STRIKE' || big === 'TURKEY') { sfx('win'); music.sting('strike'); confettiAt(HEADPIN - 0.4); SHAKE(0.03); }
  else if (big === 'SPARE') { sfx('bell'); music.sting('spare'); confettiAt(HEADPIN - 0.4, 60); }
  else if (big === 'GUTTER') { sfx('fail', .61); music.sting('gutter'); }
  // remove the ones that went down
  setTimeout(() => {
    for (const p of pins) if (p.down) { phys.world.removeBody(p.body); p.grp.visible = false; }
    const frameDone = G.roll === 1 || total === 10;
    if (frameDone) {
      G.frame++; G.roll = 0;
      if (G.frame >= 5) return finish();
      resetPins(true);
      $('frame').textContent = `Frame ${G.frame + 1} of 5`;
    } else { G.roll = 1; resetPins(false); }
    readyBall();
  }, 1800);
}
function finish() {
  G.phase = 'done'; music.sting('gameover');
  const s = score();
  Board.endCard('bowl', s, card, { head: `<h2>${s}</h2><p>${G.frames.map(marks).join(' &nbsp;|&nbsp; ')}</p>`,
    note: `<p>${s >= 100 ? 'A perfect bust. Er. Best.' : s >= 50 ? 'Not bad for a head with no arms.' : 'The tiny busts are unionising.'}</p>`,
    buttons: [['bowl again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]] });
}

// ---------- loop ----------
const camGoal = new THREE.Vector3(), look = new THREE.Vector3(0, 0.15, -6), lookGoal = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!body) return;
  if (G.phase === 'ready') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) G.x = Math.max(-0.4, G.x - dt * 0.6);
    if (keys.has('ArrowRight') || keys.has('KeyD')) G.x = Math.min(0.4, G.x + dt * 0.6);
    if (keys.has('KeyQ')) G.ang = Math.max(-0.09, G.ang - dt * 0.12); if (keys.has('KeyE')) G.ang = Math.min(0.09, G.ang + dt * 0.12);
    if (keys.has('KeyZ')) G.spin = Math.max(-1, G.spin - dt * 1.2); if (keys.has('KeyC')) G.spin = Math.min(1, G.spin + dt * 1.2);
    body.position.x += (G.x - body.position.x) * Math.min(1, dt * 10); drawAim();
    body.velocity.setZero(); body.angularVelocity.setZero();
    if (G.charging) { G.power = (Math.sin(t * 3.2 - Math.PI / 2) + 1) / 2; $('meter').classList.add('on'); $('meter').firstElementChild.style.width = (G.power * 100) + '%'; }
  }
  G.ts += ((app.t < G.slowUntil ? 0.28 : 1) - G.ts) * Math.min(1, dt * 8); const sdt = dt * G.ts; G.simT += sdt;
  phys.step(sdt);
  if (G.phase === 'rolling') {
    const p = body.position;
    // the hook bites on the dry back end, only while the head is on the lane (not in the gutter), and only so much
    if (p.z < -3.2 && !G.hitPins && Math.abs(p.x) < LANE.hw && p.y > LANE.top + R - 0.03 && Math.abs(G.hooked) < 0.9) { const dv = G.spinV * 1.15 * sdt; body.velocity.x += dv; G.hooked += dv; }
    const speed = body.velocity.length();
    if (speed > .4 && p.y < LANE.top + R + .035 && p.z > LANE.z1) {
      sfx('lane', Math.min(.71,speed*.09), p.x, .81 + speed*.047);
    }
    if (p.z < HEADPIN + 0.5 && !G.hitPins) { G.hitPins = true; G.hitT = G.simT; }
    if ((G.hitPins && G.simT - G.hitT > 2.4) || G.simT > 7 || (body.velocity.length() < 0.15 && G.simT > 1.2)) settle();
  }
  // the sign flashes after a strike / spare / gutter, then goes back to being a museum sign
  if (SIGN.mode) { SIGN.t += dt; if (SIGN.t - SIGN.last > 0.06) { SIGN.last = SIGN.t; drawSign(SIGN.mode, SIGN.t); } signM.material.emissiveIntensity = 0.9; if (SIGN.t > 2.6) { SIGN.mode = null; SIGN.last = 0; drawSign(null); signM.material.emissiveIntensity = 0; } }
  confetti.update(dt);
  // camera
  const p = body.position;
  if (G.phase === 'rolling' && app.t < G.slowUntil + 0.3) { camGoal.set(0.7, 0.32, HEADPIN + 1.1); lookGoal.set(0, 0.16, HEADPIN - 0.3); } // the slow-mo angle
  else if (G.phase === 'rolling' && p.z < -5.8) { camGoal.set(0.25, 0.75, HEADPIN + 2.3); lookGoal.set(0, 0.15, HEADPIN - 0.4); }
  else if (G.phase === 'rolling' || G.phase === 'counting') { camGoal.set(p.x * 0.6, 0.5, Math.max(p.z, -5.8) + 1.25); lookGoal.set(p.x * 0.3, 0.12, p.z - 3); }
  else if (G.phase === 'intro') { camGoal.set(-0.2, 0.9, 2.4); lookGoal.copy(p); }
  else { camGoal.set(p.x * 0.5, 0.5, 1.6); lookGoal.set(0, 0.1, -5.5); }
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * 3.5));
  look.lerp(lookGoal, 1 - Math.exp(-dt * 4)); camera.lookAt(look);
  if (G.shake > 0.001) { camera.position.x += (Math.random() - 0.5) * G.shake; camera.position.y += (Math.random() - 0.5) * G.shake; G.shake *= Math.exp(-dt * 10); }
  app.lightAt(new THREE.Vector3(0, 0, Math.max(-7, Math.min(0, p.z))));
});

// ---------- go ----------
Promise.all([loadBust(), makePins()]).then(([b]) => {
  R = b.radius * 0.92;
  const ped = makePedestal(b); ped.position.set(-1.25, 0, 1.4); ped.rotation.y = 0.4; scene.add(ped);
  head = makeHead(b); scene.add(head);
  body = phys.link(head, headBody(phys, R, { x: -1, y: 0.6, z: 1.5 }));
  body.linearDamping = 0.04; body.angularDamping = 0.05; body.mass = 6.5; body.updateMassProperties();
  body.addEventListener('collide', e => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body.material === phys.M.pin && v > 1) {
      sfx('clack', v / 2, body.position.x);
      if (!G.firstHit && G.phase === 'rolling') { G.firstHit = true; SHAKE(Math.min(0.05, v * 0.006)); for (let i = 0; i < 6; i++) setTimeout(() => sfx('pins', 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6), i * 45 + Math.random() * 30);
        if (Math.abs(body.position.x) < 0.17 && v > 3.5) G.slowUntil = app.t + 0.8; } // in the pocket: slow motion
    }
    else if (e.body.material === phys.M.wall && v > 1.2) { sfx('knock', v / 3); chat.say(OW); }
  });
  chat = talker(app, () => head.position);
  dropIn(body, { x: -0.95, z: 1.2 }, v => {
    sfx('thud', v / 3); dust.puff(head.position.clone().setY(0.02), 60, '#efe9df');
    setTimeout(() => chat.say('wait. am I the ball?', 1600, true), 500);
    setTimeout(() => { toast('Bust Bowling', 1300); readyBall(); }, 2200);
  });
  $('msg')?.remove();
  app.start();
  drawBoard();
  window.GAME = { app, G, body, pins, throwBall, settle, music, mixer, resetPins, isDown };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
