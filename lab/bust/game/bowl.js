// Bust Bowling: you are the ball. The pins are ten tiny plaster busts of you. Five frames.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, stoneMat, staticBox,
  headBody, dropIn, Particles, sfx, toast, card, $, rnd, talker, OW } from './kit.js';

const app = createApp({ exposure: 0.8, env: 0.3, fov: 42, bg: ['#2b2420', '#0b0908'] });
const { scene, camera } = app;
const phys = createWorld();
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
// gutters are the floor; kickback walls outside them
for (const s of [-1, 1]) {
  const gx = s * (LANE.hw + LANE.gutter / 2);
  const gut = new THREE.Mesh(new THREE.PlaneGeometry(LANE.gutter, len), nero); gut.rotation.x = -Math.PI / 2; gut.position.set(gx, 0.001, zc); gut.receiveShadow = true; scene.add(gut);
  staticBox(phys, scene, { x: 0.04, y: 0.15, z: len / 2 }, { x: s * (LANE.hw + LANE.gutter + 0.04), y: 0.15, z: zc }, carrara);
}
// the pit: a velvet curtain and a back wall
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.6, z: 0.05 }, { x: 0, y: 0.6, z: LANE.z1 - 0.35 }, velvet);
staticBox(phys, scene, { x: LANE.hw + LANE.gutter + 0.08, y: 0.03, z: 0.18 }, { x: 0, y: -0.02, z: LANE.z1 - 0.15 }, null, { material: phys.M.floor });
const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 160;
{ const g = sign.getContext('2d'); g.fillStyle = '#1b1510'; g.fillRect(0, 0, 1024, 160); g.strokeStyle = '#c9a25a'; g.lineWidth = 6; g.strokeRect(10, 10, 1004, 140);
  g.fillStyle = '#e9c46a'; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('THE McGREEVY COLLECTION', 512, 70);
  g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#b9ad97'; g.fillText('please do not bowl the exhibits', 512, 122); }
const st = new THREE.CanvasTexture(sign); st.colorSpace = THREE.SRGBColorSpace;
const signM = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.234), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6 })); signM.position.set(0, 1.45, LANE.z1 - 0.29); scene.add(signM);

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
    const body = new CANNON.Body({ mass: 1.6, material: phys.M.pin, shape: new CANNON.Cylinder(0.05, PIN.r, PIN.h, 12), sleepSpeedLimit: 0.12, sleepTimeLimit: 0.4 });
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
const G = { phase: 'intro', frame: 0, roll: 0, frames: [], x: 0, aimT: 0, power: 0, charging: false, hitPins: false, t0: 0 };
let head, body, R, chat;
const dust = new Particles(app, 1200, false);
const el = app.renderer.domElement;
let swipe = null;
el.addEventListener('pointermove', e => {
  if (G.phase === 'ready' && !swipe) G.x = Math.max(-0.4, Math.min(0.4, (e.clientX / innerWidth - 0.5) * 1.1));
});
el.addEventListener('pointerdown', e => { if (G.phase === 'ready') { swipe = { x: e.clientX, y: e.clientY, t: performance.now() }; el.setPointerCapture(e.pointerId); } });
el.addEventListener('pointerup', e => {
  if (!swipe || G.phase !== 'ready') { swipe = null; return; }
  const dy = swipe.y - e.clientY, dx = e.clientX - swipe.x, dt = Math.max(60, performance.now() - swipe.t); swipe = null;
  if (dy < 30) return; // a tap just lines up
  const speed = Math.max(2.5, Math.min(9, dy / dt * 9));
  throwBall(speed, Math.max(-0.1, Math.min(0.1, dx / dy * 0.25)));
});
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); if (G.phase === 'ready' && !G.charging) { G.charging = true; G.power = 0; } } });
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'Space' && G.charging) { G.charging = false; $('meter').classList.remove('on'); if (G.phase === 'ready') throwBall(2.5 + G.power * 6.5, 0); }
});

function throwBall(speed, ang) {
  G.phase = 'rolling'; G.t0 = app.t; G.hitPins = false;
  const vx = Math.sin(ang) * speed, vz = -Math.cos(ang) * speed;
  body.velocity.set(vx, 0, vz); body.angularVelocity.set(vz / R, 0, -vx / R);
  sfx('whoosh', .32 + speed*.06, body.position.x);
  pins.forEach(p => p.body.wakeUp());
  if (speed > 8.5) chat.say(['FULL SEND', 'I can see my house', 'too fast too fast'], 1200, true);
  else if (speed < 3.2) chat.say(['gentle...', 'is this... bowling?', 'I am rolling. slowly. with dignity'], 1500, true);
}
function readyBall() {
  G.phase = 'ready'; G.x = 0;
  body.velocity.setZero(); body.angularVelocity.setZero();
  body.position.set(0, LANE.top + R + 0.01, 0.55); body.quaternion.setFromEuler(0, Math.PI, 0);
  $('rolls').textContent = G.roll === 0 ? '–' : marks(G.frames[G.frame] || []);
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
  $('score').textContent = score();
  const total = already + now;
  let say = null, big = null;
  if (G.roll === 0 && total === 10) { big = 'STRIKE'; say = ['ten tiny me\'s, down', 'sorry little guys', 'I contain multitudes. had.']; }
  else if (G.roll === 1 && total === 10) { big = 'SPARE'; say = ['cleaned up', 'tidy']; }
  else if (now === 0) { big = G.roll === 0 && body.position.x ** 2 > LANE.hw ** 2 ? 'GUTTER' : null; say = ['gutter. like my posture', 'that one\'s on the lane', 'the lane is crooked', 'nobody saw that']; }
  else if (now >= 7) say = ['they look like me. this is unsettling', 'whoa', 'carnage'];
  else say = ['ok, ok', 'respectable', 'they flinched'];
  if (big) toast(big, 1500);
  setTimeout(() => chat.say(say, 1700, true), big ? 400 : 0);
  if (big === 'STRIKE') sfx('win');
  else if (big === 'SPARE') sfx('bell');
  else if (big === 'GUTTER') sfx('fail',.61);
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
  G.phase = 'done';
  const s = score();
  card(`<h2>${s}</h2><p>${G.frames.map(marks).join(' &nbsp;|&nbsp; ')}</p><p>${s >= 100 ? 'A perfect bust. Er. Best.' : s >= 50 ? 'Not bad for a head with no arms.' : 'The tiny busts are unionising.'}</p>`,
    [['bowl again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

// ---------- loop ----------
const camGoal = new THREE.Vector3(), look = new THREE.Vector3(0, 0.15, -6), lookGoal = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!body) return;
  if (G.phase === 'ready') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) G.x = Math.max(-0.4, G.x - dt * 0.6);
    if (keys.has('ArrowRight') || keys.has('KeyD')) G.x = Math.min(0.4, G.x + dt * 0.6);
    body.position.x += (G.x - body.position.x) * Math.min(1, dt * 10);
    body.velocity.setZero(); body.angularVelocity.setZero();
    if (G.charging) { G.power = (Math.sin(t * 3.2 - Math.PI / 2) + 1) / 2; $('meter').classList.add('on'); $('meter').firstElementChild.style.width = (G.power * 100) + '%'; }
  }
  phys.step(dt);
  if (G.phase === 'rolling') {
    const p = body.position;
    const speed = body.velocity.length();
    if (speed > .4 && p.y < LANE.top + R + .035 && p.z > LANE.z1) {
      sfx('lane', Math.min(.71,speed*.09), p.x, .81 + speed*.047);
    }
    if (p.z < HEADPIN + 0.5 && !G.hitPins) { G.hitPins = true; G.hitT = app.t; }
    if ((G.hitPins && app.t - G.hitT > 2.4) || app.t - G.t0 > 7 || (body.velocity.length() < 0.15 && app.t - G.t0 > 1.2)) settle();
  }
  // camera
  const p = body.position;
  if (G.phase === 'rolling' && p.z < -5.8) { camGoal.set(0.25, 0.75, HEADPIN + 2.3); lookGoal.set(0, 0.15, HEADPIN - 0.4); }
  else if (G.phase === 'rolling' || G.phase === 'counting') { camGoal.set(p.x * 0.6, 0.5, Math.max(p.z, -5.8) + 1.25); lookGoal.set(p.x * 0.3, 0.12, p.z - 3); }
  else if (G.phase === 'intro') { camGoal.set(-0.2, 0.9, 2.4); lookGoal.copy(p); }
  else { camGoal.set(p.x * 0.5, 0.5, 1.6); lookGoal.set(0, 0.1, -5.5); }
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * 3.5));
  look.lerp(lookGoal, 1 - Math.exp(-dt * 4)); camera.lookAt(look);
  app.lightAt(new THREE.Vector3(0, 0, Math.max(-7, Math.min(0, p.z))));
});

// ---------- go ----------
Promise.all([loadBust(), makePins()]).then(([b]) => {
  R = b.radius * 0.92;
  const ped = makePedestal(b); ped.position.set(-1.25, 0, 1.4); ped.rotation.y = 0.4; scene.add(ped);
  head = makeHead(b); scene.add(head);
  body = phys.link(head, headBody(phys, R, { x: -1, y: 0.6, z: 1.5 }));
  body.linearDamping = 0.04; body.angularDamping = 0.05;
  body.addEventListener('collide', e => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body.material === phys.M.pin && v > 1) sfx('clack', v / 2, body.position.x);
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
  window.GAME = { app, G, body, pins, throwBall, settle };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
