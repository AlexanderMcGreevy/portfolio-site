// Sisyphus: push the head up a Greek hill. Let go and it rolls back. Reach the temple and the gods add more hill.
// Side-on; the head moves along x and sits on the hill profile y = H(x).
import { THREE, createApp, loadBust, makeHead, stoneMat, Particles, sfx, toast, card, $, talker } from './kit.js';

const app = createApp({ exposure: 0.85, env: 0.35, fov: 45, fog: ['#cfe3ee', 14, 50] });
const { scene, camera } = app;
app.key.color.set(0xfff0d6); app.key.intensity = 2.1;
{ // Aegean afternoon: sky, sea, islands
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#5f9fd8'); sky.addColorStop(0.62, '#cfe3ee'); sky.addColorStop(0.63, '#2c6a9a'); sky.addColorStop(1, '#1e4f78');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 160; i++) g.fillRect(Math.random() * 1024, 330 + Math.random() * 180, 10 + Math.random() * 30, 1);
  g.fillStyle = '#8fa3a8'; for (const [x, w, h] of [[180, 160, 26], [620, 220, 34], [900, 120, 18]]) { g.beginPath(); g.ellipse(x, 322, w / 2, h, 0, Math.PI, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}

// ---------- the hill: segments of grade, with flat ledges to rest on ----------
const NODES = [[-30, 0], [0, 0]]; // [x, y]
let ledges = [];
function extend(toX, harder) {
  let [x, y] = NODES[NODES.length - 1];
  while (x < toX) {
    const steep = 0.2 + Math.random() * 0.18 + harder;
    const len = 8 + Math.random() * 7;
    x += len; y += len * steep; NODES.push([x, y]);
    const l = 3; ledges.push([x, x + l]); x += l; y += l * 0.015; NODES.push([x, y]);
  }
}
extend(90, 0);
let summitX = NODES[NODES.length - 1][0];
const H = x => {
  if (x <= NODES[0][0]) return NODES[0][1];
  for (let i = 1; i < NODES.length; i++) if (x <= NODES[i][0]) { const [x0, y0] = NODES[i - 1], [x1, y1] = NODES[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return NODES[NODES.length - 1][1];
};
const grade = x => (H(x + 0.05) - H(x - 0.05)) / 0.1;
// mesh: a hillside ribbon (dry grass) with a dirt path along z = 0, rebuilt when the gods extend it
const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
let hill = null;
function buildHill() {
  if (hill) { scene.remove(hill); hill.geometry.dispose(); }
  const xs = []; for (let x = NODES[0][0]; x <= NODES[NODES.length - 1][0] + 30; x += 0.5) xs.push(x);
  const zs = [-8, -4, -2, -0.6, 0.6, 2, 4], pos = [], col = [], idx = [];
  const c = new THREE.Color();
  xs.forEach((x, i) => zs.forEach((z, j) => {
    const back = z < -1 ? (-z - 1) * 0.35 : 0; // the hill keeps rising behind the path
    pos.push(x, H(Math.min(x, NODES[NODES.length - 1][0])) + back + (Math.abs(z) > 1 ? (Math.sin(x * 1.7 + z) * 0.08) : 0), z);
    if (Math.abs(z) < 1) c.setHSL(0.07, 0.38, 0.36 + Math.random() * 0.04); else c.setHSL(0.16 + Math.random() * 0.05, 0.32, 0.24 + Math.random() * 0.07);
    col.push(c.r, c.g, c.b);
  }));
  const n = zs.length;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  hill = new THREE.Mesh(g, hillMat); hill.receiveShadow = true; scene.add(hill);
}
buildHill();
// trees: cypresses and olives, instanced
const cypress = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 3, 7).translate(0, 1.5, 0), new THREE.MeshLambertMaterial({ color: 0x2f4a2a, flatShading: true }), 120);
const olive = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.9, 0).translate(0, 1.6, 0), new THREE.MeshLambertMaterial({ color: 0x8a9a6a, flatShading: true }), 120);
const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 1.4, 6).translate(0, 0.7, 0), new THREE.MeshLambertMaterial({ color: 0x6b5a44 }), 120);
function plantTrees() {
  const o = new THREE.Object3D(); let ci = 0, oi = 0;
  for (let x = -10; x < NODES[NODES.length - 1][0] + 20 && (ci < 120 || oi < 120); x += 2 + Math.random() * 4) {
    const z = -(2.5 + Math.random() * 4), y = H(x) + (-z - 1) * 0.35;
    o.position.set(x, y - 0.1, z); o.scale.setScalar(0.7 + Math.random() * 0.6); o.rotation.y = Math.random() * 6; o.updateMatrix();
    if (Math.random() < 0.45 && ci < 120) cypress.setMatrixAt(ci++, o.matrix); else if (oi < 120) { olive.setMatrixAt(oi, o.matrix); trunk.setMatrixAt(oi++, o.matrix); }
  }
  cypress.count = ci; olive.count = trunk.count = oi;
  cypress.instanceMatrix.needsUpdate = olive.instanceMatrix.needsUpdate = trunk.instanceMatrix.needsUpdate = true;
}
[cypress, olive, trunk].forEach(m => { m.castShadow = true; scene.add(m); }); plantTrees();
// the temple at the top (just out of reach, spiritually)
const temple = new THREE.Group();
{
  const m = stoneMat('carrara');
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, 2.2), m); base.position.y = 0.15; temple.add(base);
  for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8, 12), m); c.position.set(-1.3 + i * 0.65, 1.2, 0.85); temple.add(c); const c2 = c.clone(); c2.position.z = -0.85; temple.add(c2); }
  const ent = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 2.2), m); ent.position.y = 2.22; temple.add(ent);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 1.85, 0.6, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), m); roof.scale.set(1, 1, 1); roof.position.y = 2.6; temple.add(roof);
  temple.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(temple);
}
const placeTemple = () => { temple.position.set(summitX + 1.8, H(summitX) - 0.05, -0.2); };
placeTemple();

// ---------- the boulder (you) ----------
let head, R, chat;
const P = { x: 1, v: 0, stamina: 1, max: 0, best: 0, tries: 1, phase: 'intro', pushing: false, quipT: 0, summits: 0 };
try { P.best = +localStorage.getItem('bust-sisyphus-best') || 0; } catch { }
$('best').textContent = P.best;
const sweat = new Particles(app, 300, false), dust = new Particles(app, 300, false);
const down = () => { if (P.phase === 'play') P.pushing = true; if (P.phase === 'over') again(); };
const upH = () => { P.pushing = false; };
const el = app.renderer.domElement;
el.addEventListener('pointerdown', down); el.addEventListener('pointerup', upH); el.addEventListener('pointercancel', upH);
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); down(); } });
addEventListener('keyup', e => { if (e.code === 'Space') upH(); });
const G = 9.8, PUSH = 4.6;
const onLedge = x => ledges.some(([a, b]) => x >= a - 0.2 && x <= b + 0.2);
function summit() {
  P.summits++; sfx('win'); toast('THE TOP!', 1400);
  chat.say('I did it! I am FREE', 1400, true);
  setTimeout(() => {
    chat.say(['...wait', 'is the hill getting longer?', 'oh come ON'], 1600, true);
    toast('the gods have added more hill', 1800);
    extend(summitX + 70, 0.06 * P.summits); summitX = NODES[NODES.length - 1][0]; buildHill(); plantTrees(); placeTemple();
  }, 1600);
}
function again() {
  P.phase = 'play'; P.tries++; $('tries').textContent = P.tries; document.querySelector('#tries + span').textContent = 'attempts';
  chat.say(['again.', 'one must imagine me happy', 'from the top. well. the bottom.', 'this is fine'], 1500, true);
}

app.onFrame((dt, t) => {
  if (!head) return;
  const gr = grade(P.x), sinT = gr / Math.hypot(1, gr);
  if (P.phase === 'intro') { P.v = 0; }
  else {
    let a = -G * sinT * 0.62; // rolling (and a little forgiving)
    const pushing = P.pushing && P.stamina > 0 && P.phase === 'play';
    if (pushing) { a += PUSH; P.stamina = Math.max(0, P.stamina - dt * (0.09 + sinT * 0.16)); if (P.stamina === 0) chat.say(['out of breath', 'I have no lungs and they still hurt', 'hnnngh... no'], 1200, true); }
    else P.stamina = Math.min(1, P.stamina + dt * (onLedge(P.x) ? 0.55 : 0.16));
    a -= P.v * (onLedge(P.x) && !pushing ? 2.6 : 0.35); // ledges catch you
    P.v += a * dt; P.x += P.v * dt;
    if (P.x < 0.5) { P.x = 0.5; if (P.v < -2) { sfx('thud', 0.7); dust.puff(new THREE.Vector3(P.x, 0.02, 0), 30, '#d8c39a'); if (P.max > 8) { P.phase = 'over'; chat.say(['and back to the start', 'every. single. time.', 'classic'], 1600, true); toast('tap to try again', 1500); } } P.v = Math.max(0, P.v); }
    if (P.x >= summitX - 0.2 && P.phase === 'play') { P.x = summitX - 0.2; P.v = 0; summit(); }
    // quips
    P.quipT -= dt;
    if (pushing && Math.random() < dt * 0.6) sweat.emit(head.position.clone().add(new THREE.Vector3(0, R, 0.1)), new THREE.Vector3(-0.3 - Math.random() * 0.5, 0.6, (Math.random() - .5) * 0.4), new THREE.Color('#bfe3ff'), 0.02, 0.6, { grav: 5, alpha: 0.9 });
    if (pushing && P.quipT < 0) { P.quipT = 3 + Math.random() * 3; chat.say(['hnngh', 'push...', 'legs. I need legs.', 'nearly there (lie)', 'whose idea was this'], 900); }
    if (P.v < -3 && P.quipT < 0) { P.quipT = 2.5; chat.say(['NOOO', 'here we go again', 'I was SO close', 'wheeee (sad)'], 900, true); }
  }
  const h = H(P.x); P.max = Math.max(P.max, h);
  $('height').textContent = Math.floor(h);
  if (h > P.best) { P.best = Math.floor(h); $('best').textContent = P.best; try { localStorage.setItem('bust-sisyphus-best', P.best); } catch { } }
  $('meter').firstElementChild.style.width = (P.stamina * 100) + '%';
  head.position.set(P.x, h + R, 0);
  head.rotation.z -= P.v * dt / R;
  if (P.pushing && P.phase === 'play') head.rotation.x = Math.sin(t * 30) * 0.03; // straining
  camera.position.set(P.x + 0.7, h + 1.0, 3.6); camera.lookAt(P.x + 1.1, h + 0.55, 0);
  app.lightAt(new THREE.Vector3(P.x, h, 0));
});

loadBust().then(b => {
  R = b.radius * 1.4;
  head = makeHead(b); head.scale.setScalar(1.45); scene.add(head);
  chat = talker(app, () => head.position);
  $('msg')?.remove();
  app.start();
  setTimeout(() => { chat.say(['a hill. of course.', 'I\'ve read about this'], 1500, true); }, 500);
  setTimeout(() => { P.phase = 'play'; toast('push', 1000); }, 2000);
  window.GAME = { app, P, H, get summitX() { return summitX; } };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
