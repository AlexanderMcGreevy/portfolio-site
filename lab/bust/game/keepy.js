// Keepy-Uppy: click the head to keep it off the lawn. Gravity gets meaner, the wind picks up, the gnome judges.
import { THREE, createApp, loadBust, makeHead, Particles, sfx, toast, card, hideCard, $, talker, OW } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.95, env: 0.4, fov: 42 });
const { scene, camera } = app;
{ // golden hour
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#5d86c2'); sky.addColorStop(0.55, '#e9b98a'); sky.addColorStop(1, '#f6d7a8');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 512);
  g.fillStyle = 'rgba(255,245,220,.6)'; for (const [x, y, w] of [[90, 120, 80], [300, 90, 110], [420, 170, 70]]) { g.beginPath(); g.ellipse(x, y, w, w * 0.25, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
app.key.color.set(0xffd9a8); app.key.intensity = 2.6;

// ---------- the backyard ----------
{
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#4f7a32' : '#5a8a3a'; g.fillRect(i * 32, 0, 32, 256); } // mowing stripes
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${30 + Math.random() * 60},${70 + Math.random() * 60},20,.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 1, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
  t.anisotropy = 4;
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; scene.add(lawn);
}
const wood = new THREE.MeshStandardMaterial({ color: 0xe8dcc6, roughness: 0.8 });
for (let x = -4; x <= 4; x += 0.16) { // white picket fence
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 0.03), wood); p.position.set(x, 0.5, -1.6); p.castShadow = true; scene.add(p);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.1, 4), wood); tip.position.set(x, 1.05, -1.6); tip.rotation.y = Math.PI / 4; scene.add(tip);
}
for (const y of [0.25, 0.75]) { const r = new THREE.Mesh(new THREE.BoxGeometry(8, 0.07, 0.03), wood); r.position.set(0, y, -1.63); scene.add(r); }
{ // a tree
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.4, 10), new THREE.MeshStandardMaterial({ color: 0x5b4130, roughness: 1 }));
  trunk.position.set(-3.1, 1.2, -3.2); trunk.castShadow = true; scene.add(trunk);
  const leaf = new THREE.MeshLambertMaterial({ color: 0x3f6b2e, flatShading: true });
  for (const [x, y, z, s] of [[-3.1, 2.7, -3.2, 1.1], [-2.5, 2.3, -3.0, 0.8], [-3.6, 2.3, -2.9, 0.8], [-3.0, 3.3, -3.4, 0.7]]) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), leaf); m.position.set(x, y, z); m.castShadow = true; scene.add(m);
  }
}
// the garden gnome (judging)
const gnome = new THREE.Group();
{
  const red = new THREE.MeshStandardMaterial({ color: 0xc23a2b, roughness: 0.6 }), blue = new THREE.MeshStandardMaterial({ color: 0x2f5aa8, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.7 }), beardM = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.2, 12), blue); body.position.y = 0.1; gnome.add(body);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), skin); face.position.y = 0.25; gnome.add(face);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 10), beardM); beard.position.set(0, 0.2, 0.04); beard.rotation.x = Math.PI; gnome.add(beard);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 12), red); hat.position.y = 0.38; hat.rotation.z = 0.15; gnome.add(hat);
  gnome.traverse(o => { if (o.isMesh) o.castShadow = true; });
  gnome.position.set(1.95, 0, -0.6); gnome.rotation.y = -0.5; scene.add(gnome);
}

// ---------- the head ----------
const SCALE = 2.0, WALL = 1.75;
const K = { p: new THREE.Vector3(0, 4, 0), v: new THREE.Vector3(), g: 9, streak: 0, best: 0, phase: 'intro', wind: 0, windT: 0, spin: new THREE.Vector3() };
try { K.best = +localStorage.getItem('bust-keepy-best') || 0; } catch { }
$('best').textContent = K.best;
let head, R, chat;
const dust = new Particles(app, 800, false), leaves = new Particles(app, 400, false);
const SAY = { 3: 'okay okay', 5: 'nice', 10: 'my neck hurts. I don\'t have a neck', 15: 'the gnome is impressed', 20: 'call the World Cup', 30: 'this is my whole personality now', 50: 'I live up here now' };

const ndc = new THREE.Vector3(), top = new THREE.Vector3();
function kickAt(cx, cy) {
  if (K.phase !== 'play' && K.phase !== 'ready') return;
  ndc.copy(K.p).project(camera); top.copy(K.p).addScaledVector(camera.up, R).project(camera);
  const hx = (ndc.x + 1) / 2 * innerWidth, hy = (1 - ndc.y) / 2 * innerHeight, rpx = Math.abs((1 - top.y) / 2 * innerHeight - hy);
  const d = Math.hypot(cx - hx, cy - hy);
  if (d > rpx * 1.35) { if (Math.random() < 0.3) chat.say(['missed!', 'over here', 'my face is RIGHT HERE'], 700); return; }
  if (K.phase === 'ready') { K.phase = 'play'; hideCard(); }
  const off = (hx - cx) / rpx; // hit it on the left, it goes right
  K.v.y = Math.max(K.v.y * 0.15, 0) + 5.0 + Math.random() * 0.5;
  K.v.x = K.v.x * 0.35 + off * 2.2 + (Math.random() - 0.5) * 0.3;
  K.spin.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, -K.v.x * 3);
  K.streak++; $('streak').textContent = K.streak;
  K.g = Math.min(15, 9 + K.streak * 0.15);
  sfx('kick');
  dust.puff(K.p.clone().setY(K.p.y - R), 8, '#fff3dd', { spread: 0.4, size: 0.02, life: 0.4, alpha: 0.5 });
  if (SAY[K.streak]) chat.say(SAY[K.streak], 1400, true);
  else if (Math.random() < 0.3) chat.say(['hup!', 'boing', 'again??', 'gently!!', ...OW], 700);
  if (K.streak >= 8 && K.streak % 7 === 1) gust();
}
function gust() {
  K.wind = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.min(3, K.streak * 0.05)); K.windT = 1.6;
  sfx('wind'); chat.say(['wind!!', 'WHO ORDERED WIND', 'oh come ON'], 1100, true);
  const c = new THREE.Color('#a8c060'), p = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < 40; i++) { p.set(-K.wind > 0 ? 3 : -3, 0.3 + Math.random() * 2.2, -0.5 + Math.random()); v.set(K.wind * (1.2 + Math.random()), (Math.random() - 0.3) * 0.5, 0); leaves.emit(p, v, c, 0.03, 2 + Math.random(), { drag: 0.2, alpha: 0.9 }); }
}
const el = app.renderer.domElement;
el.addEventListener('pointerdown', e => kickAt(e.clientX, e.clientY));
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); ndc.copy(K.p).project(camera); kickAt((ndc.x + 1) / 2 * innerWidth, (1 - ndc.y) / 2 * innerHeight + 2); } });

function over() {
  K.phase = 'down'; sfx('thud'); dust.puff(K.p.clone().setY(0.02), 50, '#e8dcc0', { spread: 0.7 });
  const s = K.streak, newBest = s > K.best;
  if (newBest) { K.best = s; try { localStorage.setItem('bust-keepy-best', s); } catch { } $('best').textContent = s; }
  chat.say(s === 0 ? 'you didn\'t even try' : ['thud.', 'grass. tastes like grass.', 'the gnome saw that', 'I regret everything'], 1600, true);
  setTimeout(() => card(`<h2>${s} kick${s === 1 ? '' : 's'}</h2><p>${newBest ? 'new best!' : `best ${K.best}`}</p><p>${s >= 30 ? 'Scouts have been notified.' : s >= 15 ? 'The gnome nods, slowly.' : s >= 5 ? 'Not bad for a head with no feet.' : 'The lawn wins this round.'}</p>`,
    [['again', again], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]), 900);
}
function again() {
  hideCard(); K.streak = 0; $('streak').textContent = 0; K.g = 9; K.wind = 0; K.windT = 0;
  K.p.set(0, R + 0.01, 0); K.v.set(0, 5.2, 0); K.phase = 'ready';
  toast('keep it up', 900);
}

// ---------- loop ----------
app.onFrame((dt, t) => {
  if (!head) return;
  gnome.rotation.y = -0.5 + Math.sin(t * 0.7) * 0.1 + (K.phase === 'down' ? Math.sin(t * 8) * 0.05 : 0); // head shake of disapproval
  if (K.windT > 0) { K.windT -= dt; K.v.x += K.wind * dt; }
  if (K.phase !== 'down') {
    K.v.y -= (K.phase === 'intro' ? 9 : K.g) * dt;
    K.p.addScaledVector(K.v, dt);
    if (Math.abs(K.p.x) > WALL - R) { K.p.x = Math.sign(K.p.x) * (WALL - R); K.v.x = -K.v.x * 0.6; sfx('knock', 0.6); chat.say(['fence!', 'ow, fence', 'boundary'], 800); }
    if (K.p.y < R) {
      K.p.y = R;
      if (K.phase === 'play') return over();
      if (K.phase === 'intro') {
        if (K.v.y < -2) { sfx('thud', 0.8); dust.puff(K.p.clone().setY(0.02), 40, '#e8dcc0'); }
        K.v.y = Math.abs(K.v.y) * 0.35; K.v.x *= 0.5;
        if (K.v.y < 0.6) { K.v.set(0, 0, 0); K.phase = 'ready'; chat.say(['where am I', 'a lawn. great.', 'kick me. I dare you'], 1500, true); toast('click the head', 1400); }
      }
      if (K.phase === 'ready') { K.v.y = 0; K.v.x = 0; }
    }
  }
  head.position.copy(K.p);
  head.rotation.x += K.spin.x * dt; head.rotation.y += K.spin.y * dt; head.rotation.z += K.spin.z * dt;
  if (K.p.y <= R + 0.001) K.spin.multiplyScalar(Math.exp(-dt * 4));
  camera.position.set(K.p.x * 0.15, 1.15 + Math.max(0, K.p.y - 2.2) * 0.5, 3.7);
  camera.lookAt(K.p.x * 0.25, 1.0 + Math.max(0, K.p.y - 2.2) * 0.5, 0);
  app.lightAt(new THREE.Vector3(K.p.x, 0, 0));
});

loadBust().then(b => {
  R = b.radius * SCALE;
  head = makeHead(b); head.scale.setScalar(SCALE); scene.add(head);
  chat = talker(app, () => head.position.clone().add(new THREE.Vector3(0, R * 0.6, 0)));
  K.p.set(0.3, 3.5, 0); K.v.set(-0.3, 0, 0);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, K, kickAt, again };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
