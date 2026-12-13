// Head Plinko: drop the head down a board of brass pegs. The slots pay out in prestige (and nonsense). Five drops.
import { THREE, createApp, loadBust, makeHead, stoneMat, Particles, sfx, toast, card, $, talker, OW } from './kit.js';

const app = createApp({ exposure: 0.95, env: 0.5, fov: 38, bg: ['#3a2a52', '#0d0a14'] });
const { scene, camera } = app;
app.key.position.set(-2, 6, 6); app.key.intensity = 2.6;

// ---------- the board (x across, y up, the head moves in z = 0) ----------
const W = 3.6, TOP = 5.0, SLOT_H = 0.75, NS = 8, SW = W / NS;
const PRIZES = [
  { t: 'A BODY', v: 1000, c: '#e9c46a' }, { t: 'a nose', v: 100, c: '#ece4d2' }, { t: 'a hat', v: 50, c: '#ece4d2' }, { t: 'nothing', v: 0, c: '#8c968b' },
  { t: 'a gnome', v: -25, c: '#e07a5f' }, { t: 'gift shop voucher', v: 50, c: '#ece4d2' }, { t: 'new plinth', v: 100, c: '#ece4d2' }, { t: 'A BODY', v: 1000, c: '#e9c46a' },
];
const backing = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, TOP + 1.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x1e2238, roughness: 0.85 }));
backing.position.set(0, TOP / 2 + 0.1, -0.25); backing.receiveShadow = true; scene.add(backing);
const frameM = stoneMat('carrara');
for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.12, TOP + 1.2, 0.5), frameM); f.position.set(s * (W / 2 + 0.06), TOP / 2 + 0.1, 0); f.castShadow = f.receiveShadow = true; scene.add(f); }
const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.15, 0.5), frameM); base.position.set(0, -0.075, 0); scene.add(base);
// pegs
const PR = 0.035, PEGS = [];
for (let row = 0; row < 10; row++) {
  const y = TOP - 0.85 - row * 0.42, off = row % 2 ? SW / 2 : 0;
  for (let x = -W / 2 + SW / 2 + off - SW / 2; x <= W / 2 - 0.1; x += SW) if (x > -W / 2 + 0.12) PEGS.push([x, y]);
}
{
  const g = new THREE.CylinderGeometry(PR * 1.15, PR * 1.15, 0.4, 12); g.rotateX(Math.PI / 2);
  const inst = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xf0c060, metalness: 0.6, roughness: 0.3, emissive: 0x3a2a08 }), PEGS.length), o = new THREE.Object3D();
  PEGS.forEach(([x, y], i) => { o.position.set(x, y, -0.05); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
  inst.castShadow = true; scene.add(inst);
}
// slot dividers and prize labels
const DIV = [];
for (let i = 0; i <= NS; i++) { const x = -W / 2 + i * SW; DIV.push(x); const d = new THREE.Mesh(new THREE.BoxGeometry(0.04, SLOT_H, 0.4), frameM); d.position.set(x, SLOT_H / 2, -0.05); d.castShadow = true; scene.add(d); }
const slotLit = [];
PRIZES.forEach((p, i) => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = p.c; g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = p.t.split(' '); g.font = `700 ${p.v >= 1000 ? 40 : 30}px "JetBrains Mono", Menlo, monospace`;
  if (words.length > 2) { g.fillText(words.slice(0, 2).join(' '), 128, 44); g.fillText(words.slice(2).join(' '), 128, 82); } else g.fillText(p.t, 128, 60);
  g.font = '500 22px "JetBrains Mono", Menlo, monospace'; g.globalAlpha = 0.7; g.fillText((p.v > 0 ? '+' : '') + p.v, 128, 112);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.96, SW * 0.48), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
  m.position.set(-W / 2 + SW * (i + 0.5), 0.2, 0.22); scene.add(m);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.05, SLOT_H), new THREE.MeshBasicMaterial({ color: p.c, transparent: true, opacity: 0, depthWrite: false }));
  glow.position.set(m.position.x, SLOT_H / 2, -0.14); scene.add(glow); slotLit.push(glow);
});

// ---------- the drop ----------
let head, R, chat;
const B = { x: 0, y: TOP + 0.35, vx: 0, vy: 0, phase: 'intro', spin: 0, aimX: 0, t: 0, hits: 0 };
const S = { drops: 5, score: 0, best: 0, results: [] };
try { S.best = +localStorage.getItem('bust-plinko-best') || 0; } catch { }
$('best').textContent = S.best;
const sparks = new Particles(app, 500, true), dust = new Particles(app, 300, false);
const el = app.renderer.domElement;
const toBoardX = cx => { // screen x -> board x at z = 0
  const v = new THREE.Vector3((cx / innerWidth) * 2 - 1, 0, 0.5).unproject(camera).sub(camera.position).normalize();
  const t = -camera.position.z / v.z; return camera.position.x + v.x * t;
};
el.addEventListener('pointermove', e => { B.aimX = Math.max(-W / 2 + R + 0.05, Math.min(W / 2 - R - 0.05, toBoardX(e.clientX))); });
el.addEventListener('pointerdown', e => { B.aimX = Math.max(-W / 2 + R + 0.05, Math.min(W / 2 - R - 0.05, toBoardX(e.clientX))); drop(); });
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); drop(); } });
addEventListener('keyup', e => keys.delete(e.code));
function drop() {
  if (B.phase !== 'aim') return;
  B.phase = 'fall'; B.vx = (Math.random() - 0.5) * 0.2; B.vy = 0; B.t = 0; B.hits = 0;
  sfx('whoosh', 0.4); S.drops--; $('drops').textContent = S.drops;
  chat.say(['wheee', 'here I go', 'not again', 'come on, body'], 900, true);
}
const G = 7.5;
function step(h) {
  B.vy -= G * h; B.x += B.vx * h; B.y += B.vy * h;
  for (const [px, py] of PEGS) {
    const dx = B.x - px, dy = B.y - py, d = Math.hypot(dx, dy), min = R + PR;
    if (d < min && d > 1e-5) {
      const nx = dx / d, ny = dy / d; B.x = px + nx * min; B.y = py + ny * min;
      const vn = B.vx * nx + B.vy * ny;
      if (vn < 0) {
        B.vx -= 1.45 * vn * nx; B.vy -= 1.45 * vn * ny;
        B.vx += (Math.random() - 0.5) * 0.35; // a little chaos, it's plinko
        if (-vn > 0.8) { sfx('clack', Math.min(1, -vn / 4)); B.hits++; if (B.hits % 6 === 0) chat.say(OW, 600); sparks.emit(new THREE.Vector3(px, py, 0.1), new THREE.Vector3(nx, ny, 0.5), new THREE.Color('#ffe1a0').multiplyScalar(2), 0.012, 0.25, { drag: 3 }); }
      }
    }
  }
  if (B.x < -W / 2 + R) { B.x = -W / 2 + R; B.vx = Math.abs(B.vx) * 0.5; }
  if (B.x > W / 2 - R) { B.x = W / 2 - R; B.vx = -Math.abs(B.vx) * 0.5; }
  if (B.y < SLOT_H + R) for (const dx of DIV) { if (Math.abs(B.x - dx) < R + 0.02) { B.x = dx + Math.sign(B.x - dx || 1) * (R + 0.02); B.vx = -B.vx * 0.4; } }
  if (B.y < R) { B.y = R; if (B.vy < -1) sfx('thud', 0.5); B.vy = -B.vy * 0.25; B.vx *= 0.6; }
}
function land() {
  const i = Math.max(0, Math.min(NS - 1, Math.floor((B.x + W / 2) / SW))), p = PRIZES[i];
  B.phase = 'landed'; S.score += p.v; S.results.push(p.t); $('score').textContent = S.score;
  slotLit[i].material.opacity = 0.35;
  toast(p.v >= 1000 ? 'A BODY!!' : p.t, 1400);
  const lines = { 'A BODY': ['A BODY!!! finally', 'arms! legs! wait, it\'s plaster', 'I can WALK'], 'a nose': ['a spare nose. useful'], 'a hat': ['a hat. but no body to wear it with'],
    nothing: ['nothing. classic'], 'a gnome': ['a gnome?? he\'s judging me'], 'gift shop voucher': ['valid for one (1) eraser'], 'new plinth': ['a plinth! I\'m home'] };
  setTimeout(() => chat.say(lines[p.t] || p.t, 1600, true), 300);
  if (p.v >= 1000) { sfx('win'); const c = new THREE.Color(); for (let k = 0; k < 120; k++) { c.setHSL(Math.random(), 0.8, 0.6); sparks.emit(new THREE.Vector3(B.x, 0.6, 0.2), new THREE.Vector3((Math.random() - .5) * 4, 2 + Math.random() * 4, Math.random()), c.clone().multiplyScalar(1.6), 0.03, 1.4, { grav: 5, drag: 0.8 }); } }
  else sfx(p.v > 0 ? 'ping' : 'fail');
  setTimeout(() => {
    slotLit[i].material.opacity = 0;
    if (S.drops <= 0) return finish();
    B.x = B.aimX; B.y = TOP + 0.35; B.vx = B.vy = 0; B.phase = 'aim';
  }, 2000);
}
function finish() {
  B.phase = 'done';
  const nb = S.score > S.best; if (nb) { S.best = S.score; try { localStorage.setItem('bust-plinko-best', S.best); } catch { } $('best').textContent = S.best; }
  card(`<h2>${S.score} prestige</h2><p>${S.results.join(' · ')}</p><p>${S.results.includes('A BODY') ? 'You won a body. It\'s plaster, but it\'s a start.' : 'Still no body. The search continues.'}</p>`,
    [['drop again', () => location.reload()], ['other games', () => { location.href = './'; }]]);
}

// ---------- loop ----------
app.onFrame((dt, t) => {
  if (!head) return;
  if (B.phase === 'intro') { B.y = Math.max(TOP + 0.35, B.y - dt * 4); if (B.y <= TOP + 0.35) { B.phase = 'aim'; toast('drop the head', 1100); chat.say(['plinko? with my FACE?', 'there\'s a body down there. I can feel it'], 1500, true); } }
  else if (B.phase === 'aim') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) B.aimX = Math.max(-W / 2 + R + 0.05, B.aimX - dt * 1.6);
    if (keys.has('ArrowRight') || keys.has('KeyD')) B.aimX = Math.min(W / 2 - R - 0.05, B.aimX + dt * 1.6);
    B.x += (B.aimX - B.x) * Math.min(1, dt * 10); B.y = TOP + 0.35 + Math.sin(t * 3) * 0.03;
  } else if (B.phase === 'fall') {
    B.t += dt; const n = 6; for (let i = 0; i < n; i++) step(dt / n);
    if (B.y < SLOT_H * 0.6 && Math.abs(B.vy) < 0.3 && Math.abs(B.vx) < 0.3) land();
    else if (B.t > 15) land();
  }
  head.position.set(B.x, B.y, 0);
  if (B.phase === 'fall') head.rotation.z -= B.vx * dt / R;
  app.lightAt(new THREE.Vector3(0, TOP / 2, 0));
});

loadBust().then(b => {
  R = b.radius * 1.55;
  head = makeHead(b); head.scale.setScalar(1.6); scene.add(head);
  chat = talker(app, () => head.position);
  B.y = TOP + 2;
  // fit the whole board on screen, whatever the shape of the window
  const fit = () => { const asp = innerWidth / innerHeight, h = TOP + 1.4, t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); const d = Math.max(h / 2 / t, (W + 0.8) / 2 / (t * asp)); camera.position.set(0, TOP / 2 + 0.15, d + 0.3); camera.lookAt(0, TOP / 2 + 0.15, 0); };
  fit(); addEventListener('resize', fit);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, B, S, drop };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
