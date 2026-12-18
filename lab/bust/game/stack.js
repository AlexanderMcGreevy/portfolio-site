// Plinth Stack: build a plinth tall enough for your head. Slabs slide in; click to drop. Overhang gets sliced off.
// The head rides on top the whole time, hopping up onto each new slab.
import { THREE, createApp, loadBust, makeHead, stoneMat, Particles, sfx, toast, card, hideCard, $, talker } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.95, env: 0.45, fov: 38 });
const { scene, camera } = app;
const SKY = [[0, '#8ec5ef'], [12, '#f2b483'], [24, '#6a4f8a'], [40, '#141634']]; // sky darkens as you climb
const skyCol = new THREE.Color('#8ec5ef'); scene.background = skyCol;
scene.fog = new THREE.Fog(skyCol, 9, 26);
// a lumpy granite outcrop to build on, plus some clouds to climb past
{
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 1), new THREE.MeshStandardMaterial({ color: 0x7d7f82, roughness: 0.9, flatShading: true })); rock.scale.set(1.3, 0.75, 1.3); rock.position.y = -0.95; rock.receiveShadow = true; scene.add(rock);
  const cm = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + Math.random() * 0.3, 0), cm); m.position.set(k * 0.4 - 0.6, Math.random() * 0.15, Math.random() * 0.2); m.scale.y = 0.6; c.add(m); }
    const a = Math.PI * (0.45 + Math.random() * 1.3) + Math.PI / 4, r = 7 + Math.random() * 5; // behind the tower, away from the camera
    c.position.set(Math.cos(a) * r, 2 + i * 0.9 + Math.random(), Math.sin(a) * r); scene.add(c);
  }
}

// ---------- slabs ----------
const H = 0.16;
const marble = stoneMat('carrara'), nero = stoneMat('nero'), gold = new THREE.MeshStandardMaterial({ color: 0xe0a84e, metalness: 1, roughness: 0.3 });
const stack = []; // { x, z, w, d, y, mesh }
const chunks = [];
function slabMesh(w, d, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat); m.castShadow = m.receiveShadow = true; scene.add(m); return m; }
function place(x, z, w, d, y, mat) { const m = slabMesh(w, d, mat); m.position.set(x, y + H / 2, z); const s = { x, z, w, d, y, mesh: m }; stack.push(s); return s; }
const matFor = n => n % 10 === 0 ? gold : n % 5 === 0 ? nero : marble;

// the moving slab
const M = { mesh: null, axis: 'x', t: 0, speed: 1.6, w: 1, d: 1, y: 0 };
function nextSlab() {
  const top = stack[stack.length - 1], n = stack.length;
  M.axis = n % 2 ? 'x' : 'z'; M.w = top.w; M.d = top.d; M.y = top.y + H; M.t = Math.random() * 2;
  M.speed = Math.min(3.4, 1.5 + n * 0.06);
  M.mesh = slabMesh(M.w, M.d, matFor(n));
  M.base = { x: top.x, z: top.z };
}
function movingPos() { const s = Math.sin(M.t) * 1.35; return M.axis === 'x' ? { x: M.base.x + s, z: M.base.z } : { x: M.base.x, z: M.base.z + s }; }

// ---------- game ----------
const G = { phase: 'intro', score: 0, best: 0, perfect: 0, camY: 0 };
try { G.best = +localStorage.getItem('bust-stack-best') || 0; } catch { }
$('best').textContent = G.best;
let head, R, chat;
const HEAD = { p: new THREE.Vector3(0, 4, 0), v: new THREE.Vector3(), hop: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), falling: false };
const dust = new Particles(app, 500, false), sparkle = new Particles(app, 300, true);
const SAY = { 3: 'higher', 6: 'this is load-bearing', 10: 'gold! fancy', 14: 'I can see my house', 20: 'is this a plinth or a tower', 25: 'it\'s getting dark up here', 35: 'hello, space', 50: 'I am the monument now' };

function drop() {
  if (G.phase !== 'play') return;
  const top = stack[stack.length - 1], p = movingPos();
  const along = M.axis === 'x' ? 'x' : 'z', size = M.axis === 'x' ? 'w' : 'd';
  let delta = p[along] - top[along];
  if (Math.abs(delta) < 0.025) { delta = 0; p[along] = top[along]; G.perfect++; } else G.perfect = 0;
  const overlap = top[size] - Math.abs(delta);
  scene.remove(M.mesh);
  if (overlap <= 0) return miss(p);
  // the part that stays
  const keepC = (p[along] + top[along]) / 2;
  const nx = along === 'x' ? keepC : p.x, nz = along === 'z' ? keepC : p.z;
  let nw = along === 'x' ? overlap : M.w, nd = along === 'z' ? overlap : M.d;
  if (G.perfect >= 3) { nw = Math.min(1, nw + 0.04); nd = Math.min(1, nd + 0.04); } // a streak of perfects grows it back a bit
  place(nx, nz, nw, nd, M.y, matFor(stack.length));
  // the part that falls off
  if (delta !== 0) {
    const cut = Math.abs(delta), sgn = Math.sign(delta);
    const cx = along === 'x' ? keepC + sgn * (overlap / 2 + cut / 2) : p.x, cz = along === 'z' ? keepC + sgn * (overlap / 2 + cut / 2) : p.z;
    const m = slabMesh(along === 'x' ? cut : M.w, along === 'z' ? cut : M.d, matFor(stack.length - 1)); m.position.set(cx, M.y + H / 2, cz);
    chunks.push({ m, v: new THREE.Vector3(along === 'x' ? sgn * 0.6 : 0, 0, along === 'z' ? sgn * 0.6 : 0), w: new THREE.Vector3(along === 'z' ? sgn * 3 : 0, 0, along === 'x' ? -sgn * 3 : 0), t: 0 });
    sfx('knock', 0.7);
  } else {
    sfx('ping'); toast(G.perfect >= 3 ? 'perfect ×' + G.perfect : 'perfect', 600);
    const c = new THREE.Color('#fff1c8');
    for (let i = 0; i < 24; i++) sparkle.emit(new THREE.Vector3(nx + (Math.random() - .5) * nw, M.y + H, nz + (Math.random() - .5) * nd), new THREE.Vector3(0, 0.6 + Math.random(), 0), c.clone().multiplyScalar(2), 0.015, 0.6, { drag: 1 });
  }
  G.score = stack.length - 1; $('score').textContent = G.score;
  if (SAY[G.score]) chat.say(SAY[G.score], 1400, true);
  else if (delta !== 0 && overlap < 0.25) chat.say(['getting narrow', 'careful!!', 'this is a pole now'], 900);
  hopUp();
  nextSlab();
}
function hopUp() {
  const top = stack[stack.length - 1];
  HEAD.from.copy(HEAD.p); HEAD.to.set(top.x, top.y + H + R * 0.95, top.z); HEAD.hop = 0.001;
}
function miss(p) {
  G.phase = 'over';
  const m = slabMesh(M.w, M.d, matFor(stack.length)); m.position.set(p.x, M.y + H / 2, p.z);
  chunks.push({ m, v: new THREE.Vector3(0, 0, 0), w: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(4), t: 0 });
  sfx('fail'); chat.say(['oh no', 'that\'s not how plinths work', 'I trusted you'], 1400, true);
  // the head loses its nerve and jumps off after the slab
  setTimeout(() => { HEAD.falling = true; HEAD.v.set((Math.random() - 0.5) * 1.5, 2.5, 1.2); chat.say(['NOOOO', 'goodbye, world', 'tell the gnome'], 1500, true); }, 600);
  const nb = G.score > G.best; if (nb) { G.best = G.score; try { localStorage.setItem('bust-stack-best', G.best); } catch { } $('best').textContent = G.best; }
  setTimeout(() => card(`<h2>${G.score} slab${G.score === 1 ? '' : 's'}</h2><p>${nb ? 'new best!' : `best ${G.best}`}</p><p>${G.score >= 30 ? 'A plinth fit for a god. Or at least a head.' : G.score >= 15 ? 'Museum-grade plinth.' : G.score >= 5 ? 'A modest plinth. Like a footstool.' : 'That\'s a coaster.'}</p>`,
    [['build again', restart], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]), 1800);
}
function restart() {
  hideCard();
  for (const s of stack) scene.remove(s.mesh); stack.length = 0;
  for (const c of chunks) scene.remove(c.m); chunks.length = 0;
  place(0, 0, 1, 1, 0, marble);
  HEAD.falling = false; HEAD.p.set(0, H + R * 0.95 + 1.5, 0); HEAD.v.set(0, 0, 0); HEAD.hop = 0; head.rotation.set(0, 0, 0);
  G.score = 0; G.perfect = 0; $('score').textContent = 0; G.phase = 'play'; nextSlab();
  toast('stack', 700);
}
const el = app.renderer.domElement;
el.addEventListener('pointerdown', drop);
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); drop(); } });

// ---------- loop ----------
const look = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!head) return;
  if (G.phase === 'play' && M.mesh) { M.t += dt * M.speed; const p = movingPos(); M.mesh.position.set(p.x, M.y + H / 2, p.z); }
  for (const c of chunks) { if (c.t > 4) continue; c.t += dt; c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.z += c.w.z * dt; if (c.t > 4) scene.remove(c.m); }
  // the head: drops in at the start, hops up after each drop, falls off at the end
  if (HEAD.falling) { HEAD.v.y -= 9.8 * dt; HEAD.p.addScaledVector(HEAD.v, dt); head.rotation.x += dt * 5; head.rotation.z += dt * 3; }
  else if (HEAD.hop > 0) {
    HEAD.hop = Math.min(1, HEAD.hop + dt / 0.22);
    HEAD.p.lerpVectors(HEAD.from, HEAD.to, HEAD.hop); HEAD.p.y += Math.sin(HEAD.hop * Math.PI) * 0.18;
    if (HEAD.hop >= 1) HEAD.hop = 0;
  } else if (G.phase === 'intro' || G.phase === 'play') {
    const top = stack[stack.length - 1], rest = top.y + H + R * 0.95;
    if (HEAD.p.y > rest) { HEAD.v.y -= 9.8 * dt; HEAD.p.y += HEAD.v.y * dt; if (HEAD.p.y <= rest) { HEAD.p.y = rest; if (HEAD.v.y < -2) { sfx('thud', 0.7); dust.puff(new THREE.Vector3(top.x, rest - R, top.z), 20, '#efe9df', { spread: 0.5 }); } HEAD.v.y = 0; if (G.phase === 'intro') { G.phase = 'play'; nextSlab(); chat.say(['I need a new plinth', 'build me something nice'], 1500, true); toast('stack slabs for your head', 1400); } } }
    else HEAD.p.y = rest + Math.sin(t * 2) * 0.004;
  }
  head.position.copy(HEAD.p);
  // camera rises with the stack; sky fades toward night
  const topY = stack.length ? stack[stack.length - 1].y : 0;
  G.camY += (topY - G.camY) * Math.min(1, dt * 3);
  camera.position.set(3.1, G.camY + 2.3, 3.6); look.set(0, G.camY + 0.25, 0); camera.lookAt(look);
  app.lightAt(new THREE.Vector3(0, G.camY, 0));
  const h = G.camY / H; let c0 = SKY[0], c1 = SKY[SKY.length - 1];
  for (let i = 0; i < SKY.length - 1; i++) if (h >= SKY[i][0] && h < SKY[i + 1][0]) { c0 = SKY[i]; c1 = SKY[i + 1]; }
  skyCol.set(c0[1]).lerp(new THREE.Color(c1[1]), Math.min(1, Math.max(0, (h - c0[0]) / Math.max(1, c1[0] - c0[0]))));
  scene.fog.color.copy(skyCol);
});

loadBust().then(b => {
  R = b.radius;
  head = makeHead(b); scene.add(head);
  chat = talker(app, () => head.position);
  place(0, 0, 1, 1, 0, marble);
  HEAD.p.set(0, H + R + 2.5, 0);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, G, M, stack, drop, movingPos, restart };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
