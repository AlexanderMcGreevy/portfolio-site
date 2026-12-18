// Whack-a-Head: little plaster heads pop out of the lawn. Bonk them. Do not bonk the gnome. 30 seconds.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, stoneMat, Particles, sfx, toast, card, hideCard, $, talker } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 1.0, env: 0.45, fov: 40 });
const { scene, camera } = app;
{
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#78a9de'); sky.addColorStop(1, '#d9ecf6');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
// lawn (mowing stripes) with a 3x3 grid of holes
{
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#4f7a32' : '#5a8a3a'; g.fillRect(i * 32, 0, 32, 256); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${30 + Math.random() * 60},${70 + Math.random() * 60},20,.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 1, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.anisotropy = 4;
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; scene.add(lawn);
}
const HOLES = [];
const dirt = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 }), dark = new THREE.MeshBasicMaterial({ color: 0x120c07 });
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
  const x = (c - 1) * 0.85, z = (r - 1) * 0.75;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.25, 28), dirt); ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.004, z); scene.add(ring);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.17, 28), dark); hole.rotation.x = -Math.PI / 2; hole.position.set(x, 0.005, z); scene.add(hole);
  HOLES.push({ x, z, who: null, t: 0, up: 0, state: 'empty' });
}

// ---------- who pops up ----------
let mini, gnomeProto, bigHead, R;
const plaster = stoneMat('plaster');
function makeGnome() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xc23a2b, roughness: 0.6 }), blue = new THREE.MeshStandardMaterial({ color: 0x2f5aa8, roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, roughness: 0.7 }), beardM = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.22, 12), blue); body.position.y = 0.11; g.add(body);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), skin); face.position.y = 0.28; g.add(face);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 10), beardM); beard.position.set(0, 0.22, 0.05); beard.rotation.x = Math.PI; g.add(beard);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.25, 12), red); hat.position.y = 0.43; g.add(hat);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function spawn(h, kind) {
  let obj;
  if (kind === 'gnome') obj = makeGnome();
  else if (kind === 'gold') { obj = new THREE.Group(); const m = bigHead.clone(); m.position.y = 0.2; obj.add(m); }
  else { obj = new THREE.Group(); const m = new THREE.Mesh(mini, plaster); m.castShadow = true; m.rotation.y = (Math.random() - 0.5) * 0.8; obj.add(m); }
  obj.position.set(h.x, -0.62, h.z); scene.add(obj);
  h.who = obj; h.kind = kind; h.state = 'rising'; h.t = 0; h.stay = Math.max(0.55, 1.15 - G.t0 * 0.02) * (kind === 'gold' ? 0.7 : 1);
}

// ---------- the mallet ----------
const mallet = new THREE.Group();
{
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.7 }));
  handle.position.set(0.3, 0, 0); handle.rotation.z = Math.PI / 2; mallet.add(handle);
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 16), new THREE.MeshStandardMaterial({ color: 0xc23a2b, roughness: 0.5 }));
  hd.rotation.x = Math.PI / 2; mallet.add(hd);
  mallet.traverse(o => { if (o.isMesh) o.castShadow = true; });
  mallet.visible = false; scene.add(mallet);
}
const swing = { t: 1, x: 0, z: 0 };

// ---------- state ----------
const G = { phase: 'intro', score: 0, time: 30, t0: 0, next: 0.6, combo: 0, best: 0 };
try { G.best = +localStorage.getItem('bust-whack-best') || 0; } catch { }
$('best').textContent = G.best;
const dust = new Particles(app, 800, false), stars = new Particles(app, 400, true);
let chat, talkAt = new THREE.Vector3();
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
const el = app.renderer.domElement;
el.style.cursor = 'crosshair';
el.addEventListener('pointerdown', e => {
  if (G.phase !== 'play') return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const p = new THREE.Vector3(); raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p);
  // hit whatever is up in the nearest hole to where you clicked (generous: it's a party game)
  let best = null, bd = 0.34;
  for (const h of HOLES) { if (!h.who || h.state === 'bonked' || h.state === 'empty' || h.up < 0.35) continue; const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; best = h; } }
  swing.t = 0; swing.x = best ? best.x : p.x; swing.z = best ? best.z : p.z;
  if (!best) { G.combo = 0; sfx('whoosh', 0.4); return; }
  bonk(best);
});
const OWS = ['ow', 'hey!', 'my nose', 'rude', 'ow ow', 'I was just looking', 'bonk', 'that\'s me!!', 'why'];
function bonk(h) {
  h.state = 'bonked'; h.t = 0;
  const top = new THREE.Vector3(h.x, 0.35, h.z);
  if (h.kind === 'gnome') {
    G.score = Math.max(0, G.score - 3); G.combo = 0; sfx('fail'); shake = 0.04;
    talkAt.copy(top); chat.say(['HEY', 'not the gnome!!', 'the gnome will remember this'], 1200, true); toast('−3', 700);
  } else {
    const pts = h.kind === 'gold' ? 5 : 1; G.combo++;
    G.score += pts + (G.combo >= 5 ? 1 : 0);
    sfx('kick'); talkAt.copy(top); chat.say(h.kind === 'gold' ? ['THE ORIGINAL', 'that one\'s marble!', 'ow, in Carrara'] : OWS, 700, h.kind === 'gold');
    if (h.kind === 'gold') toast('+5 · the real one', 900);
    else if (G.combo === 5) toast('combo!', 700);
    const c = new THREE.Color('#fff1a8');
    for (let i = 0; i < 14; i++) stars.emit(top, new THREE.Vector3((Math.random() - .5) * 1.5, 1 + Math.random(), (Math.random() - .5) * 1.5), c.clone().multiplyScalar(2), 0.02, 0.5, { grav: 3, drag: 1 });
    dust.puff(new THREE.Vector3(h.x, 0.02, h.z), 10, '#c9b89a', { spread: 0.4, size: 0.03, life: 0.6 });
  }
  $('score').textContent = G.score;
}
let shake = 0;

// ---------- loop ----------
const base = new THREE.Vector3(0, 1.55, 2.5), look = new THREE.Vector3(0, 0.12, -0.25);
app.onFrame((dt, t) => {
  if (!mini) return;
  if (G.phase === 'play') {
    G.time -= dt; G.t0 += dt; $('time').textContent = Math.max(0, Math.ceil(G.time));
    G.next -= dt;
    if (G.next <= 0) {
      const free = HOLES.filter(h => h.state === 'empty');
      if (free.length) {
        const h = free[Math.floor(Math.random() * free.length)];
        const r = Math.random();
        spawn(h, G.t0 > 4 && r < 0.16 ? 'gnome' : r > 0.96 ? 'gold' : 'head');
      }
      G.next = Math.max(0.28, 0.75 - G.t0 * 0.014) * (0.6 + Math.random() * 0.8);
    }
    if (G.time <= 0) finish();
  }
  for (const h of HOLES) {
    if (!h.who) continue;
    h.t += dt;
    if (h.state === 'rising') { h.up = Math.min(1, h.t / 0.12); if (h.up >= 1) { h.state = 'up'; h.t = 0; if (h.kind === 'head' && Math.random() < 0.15) { talkAt.set(h.x, 0.4, h.z); chat.say(['hi', 'peekaboo', 'is it safe?', 'hello?'], 600); } } }
    else if (h.state === 'up') { if (h.t > h.stay) { h.state = 'sinking'; h.t = 0; if (h.kind !== 'gnome') G.combo = 0; } }
    else if (h.state === 'sinking') { h.up = Math.max(0, 1 - h.t / 0.12); if (h.up <= 0) { scene.remove(h.who); h.who = null; h.state = 'empty'; } }
    else if (h.state === 'bonked') { // squash, wobble, sink
      const k = h.t / 0.45; h.who.scale.set(1 + 0.25 * (1 - k), Math.max(0.55, 1 - 0.5 * Math.sin(Math.min(1, k * 3) * Math.PI / 2)), 1 + 0.25 * (1 - k));
      h.who.rotation.z = Math.sin(h.t * 30) * 0.15 * (1 - k);
      if (h.t > 0.3) h.up = Math.max(0, 1 - (h.t - 0.3) / 0.15);
      if (h.t > 0.45) { scene.remove(h.who); h.who = null; h.state = 'empty'; }
    }
    if (h.who) h.who.position.y = -0.62 + 0.62 * h.up;
  }
  // mallet swing: up high, then slam down on the spot
  swing.t += dt; mallet.visible = swing.t < 0.35;
  if (mallet.visible) { const k = Math.min(1, swing.t / 0.08), a = 1.3 * (1 - k) * (1 - k); mallet.position.set(swing.x - 0.05, 0.32 + Math.sin(a) * 0.4, swing.z + 0.15); mallet.rotation.set(0, 0, 0); mallet.rotateX(-a); }
  shake *= Math.exp(-dt * 10);
  camera.position.copy(base).add(new THREE.Vector3((Math.random() - .5) * shake, (Math.random() - .5) * shake, 0));
  camera.lookAt(look);
});

function start() {
  hideCard();
  G.phase = 'play'; G.score = 0; G.time = 30; G.t0 = 0; G.next = 0.4; G.combo = 0; $('score').textContent = 0;
  for (const h of HOLES) { if (h.who) scene.remove(h.who); h.who = null; h.state = 'empty'; h.up = 0; }
  toast('bonk the heads', 1000);
}
function finish() {
  G.phase = 'done';
  for (const h of HOLES) if (h.who && h.state !== 'bonked') { h.state = 'sinking'; h.t = 0; }
  const nb = G.score > G.best; if (nb) { G.best = G.score; try { localStorage.setItem('bust-whack-best', G.best); } catch { } $('best').textContent = G.best; }
  card(`<h2>${G.score} bonks</h2><p>${nb ? 'new best!' : `best ${G.best}`}</p><p>${G.score >= 40 ? 'Every head in the county has been bonked.' : G.score >= 20 ? 'The heads have formed a support group.' : 'The heads are mostly fine.'}</p>`,
    [['bonk again', start], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

Promise.all([loadBust(), loadMiniBust(0.44)]).then(([b, g]) => {
  mini = g; R = b.radius;
  bigHead = makeHead(b); bigHead.scale.setScalar(1.5);
  chat = talker(app, () => talkAt);
  camera.position.copy(base); camera.lookAt(look);
  $('msg')?.remove();
  app.start();
  talkAt.set(0, 0.4, 0); setTimeout(() => chat.say('please don\'t', 1200, true), 400);
  setTimeout(start, 1200);
  window.GAME = { app, G, HOLES, bonk };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
