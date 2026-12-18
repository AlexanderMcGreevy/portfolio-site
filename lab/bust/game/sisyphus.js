// Sisyphus: a guy pushes a boulder-sized marble version of my head up a narrow Greek ridge. Hold to push; steer to keep it
// balanced (it always wants to drift off one side, worse the faster you go). Reach the temple and the gods add more hill.
import { THREE, createApp, loadBust, makeHead, stoneMat, Particles, sfx, toast, card, hideCard, $, talker } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.9, env: 0.35, fov: 50, fog: ['#cfe3ee', 25, 85] });
const { scene, camera } = app;
app.key.color.set(0xfff0d6); app.key.intensity = 2.3;
{ // Aegean afternoon
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#5f9fd8'); sky.addColorStop(0.55, '#cfe3ee'); sky.addColorStop(0.56, '#2c6a9a'); sky.addColorStop(1, '#1e4f78');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 160; i++) g.fillRect(Math.random() * 1024, 290 + Math.random() * 220, 10 + Math.random() * 30, 1);
  g.fillStyle = '#8fa3a8'; for (const [x, w, h] of [[180, 160, 26], [620, 220, 34], [900, 120, 18]]) { g.beginPath(); g.ellipse(x, 287, w / 2, h, 0, Math.PI, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}

// ---------- the ridge: path distance s runs up the hill (world z = -s) ----------
let SMAX = 140, summits = 0;
const GRADE = []; // per metre
function extendGrades(to) { for (let s = GRADE.length; s <= to + 40; s++) GRADE.push(0.16 + 0.1 * Math.sin(s * 0.05) + 0.05 * Math.sin(s * 0.17 + 1) + Math.min(0.1, summits * 0.04)); }
extendGrades(SMAX);
const YS = [0]; const yAt = s => { while (YS.length <= Math.ceil(s) + 1) YS.push(YS[YS.length - 1] + GRADE[Math.min(GRADE.length - 1, YS.length - 1)]); const i = Math.max(0, Math.floor(s)), f = s - i; return YS[i] * (1 - f) + YS[i + 1] * f; };
const cxAt = s => 1.6 * Math.sin(s * 0.06) + 0.9 * Math.sin(s * 0.021 + 1.3);
const widthAt = s => Math.max(0.42, 1.25 - s * 0.0045 - summits * 0.12); // half-width of the ridge top
const gradeAt = s => GRADE[Math.min(GRADE.length - 1, Math.max(0, Math.floor(s)))];
// ground height anywhere: flat ridge top, steep falls either side
const groundY = (x, s) => { const d = Math.abs(x - cxAt(s)) - widthAt(s); return yAt(s) - (d > 0 ? d * 1.35 + d * d * 0.08 : 0); };
const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
let hill = null;
function buildHill() {
  if (hill) { scene.remove(hill); hill.geometry.dispose(); }
  const pos = [], col = [], idx = [], c = new THREE.Color();
  const S0 = -12, S1 = SMAX + 30, NX = 34, XS = 16;
  let rows = 0;
  for (let s = S0; s <= S1; s += 0.7) {
    const cx = cxAt(Math.max(0, s));
    for (let i = 0; i <= NX; i++) {
      const x = cx + (i / NX - 0.5) * 2 * XS, ss = Math.max(0, s), y = groundY(x, ss) + (Math.abs(x - cx) > widthAt(ss) + 0.2 ? (Math.sin(x * 2.1 + s) * 0.15) : 0);
      pos.push(x, y, -s);
      const onTop = Math.abs(x - cx) < widthAt(ss) + 0.05;
      if (onTop) c.setHSL(0.08, 0.32, 0.4 + Math.random() * 0.05); else c.setHSL(0.17 + Math.random() * 0.05, 0.3, 0.22 + Math.random() * 0.08);
      col.push(c.r, c.g, c.b);
    }
    rows++;
  }
  const n = NX + 1;
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < NX; i++) { const a = r * n + i, b = a + n; idx.push(a, a + 1, b, a + 1, b + 1, b); } // counter-clockwise from above, so the top faces up
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  hill = new THREE.Mesh(g, hillMat); hill.receiveShadow = true; scene.add(hill);
}
buildHill();
// cypresses and olives down the slopes
const cyp = new THREE.InstancedMesh(new THREE.ConeGeometry(0.4, 3.2, 7).translate(0, 1.6, 0), new THREE.MeshLambertMaterial({ color: 0x2f4a2a, flatShading: true }), 160);
const oli = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 1.7, 0), new THREE.MeshLambertMaterial({ color: 0x8a9a6a, flatShading: true }), 160);
function plant() {
  const o = new THREE.Object3D(); let a = 0, b = 0;
  for (let s = -8; s < SMAX + 25 && (a < 160 || b < 160); s += 1.6 + Math.random() * 2.5) {
    const side = Math.random() < 0.5 ? -1 : 1, x = cxAt(Math.max(0, s)) + side * (widthAt(Math.max(0, s)) + 2.5 + Math.random() * 9);
    o.position.set(x, groundY(x, Math.max(0, s)) - 0.1, -s); o.scale.setScalar(0.7 + Math.random() * 0.6); o.rotation.y = Math.random() * 6; o.updateMatrix();
    if (Math.random() < 0.5 && a < 160) cyp.setMatrixAt(a++, o.matrix); else if (b < 160) oli.setMatrixAt(b++, o.matrix);
  }
  cyp.count = a; oli.count = b; cyp.instanceMatrix.needsUpdate = oli.instanceMatrix.needsUpdate = true;
}
[cyp, oli].forEach(m => { m.castShadow = true; scene.add(m); }); plant();
// the temple at the top
const temple = new THREE.Group();
{
  const m = stoneMat('carrara');
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 2.6), m); base.position.y = 0.17; temple.add(base);
  for (let i = 0; i < 6; i++) for (const z of [-1.05, 1.05]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.2, 12), m); c.position.set(-1.45 + i * 0.58, 1.45, z); temple.add(c); }
  const ent = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.3, 2.7), m); ent.position.y = 2.7; temple.add(ent);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 1.95, 0.7, 3).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), m); roof.position.y = 3.15; temple.add(roof);
  temple.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); scene.add(temple);
}
const placeTemple = () => { temple.position.set(cxAt(SMAX + 3), yAt(SMAX + 3), -(SMAX + 3)); temple.rotation.y = Math.PI / 2; };
placeTemple();

// ---------- Sisyphus himself (primitives, a tunic, a beard, very committed) ----------
const guy = new THREE.Group();
const skin = new THREE.MeshStandardMaterial({ color: 0xc98d62, roughness: 0.7 }), tunic = new THREE.MeshStandardMaterial({ color: 0xb5562f, roughness: 0.85 }), beardM = new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.9 }), sandal = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 });
const part = (geo, mat, parent, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
const body = new THREE.Group(); guy.add(body); // leans forward when pushing
const hip = new THREE.Group(); hip.position.y = 0.95; body.add(hip);
const legs = [-1, 1].map(s => { const g = new THREE.Group(); g.position.x = s * 0.11; hip.add(g); part(new THREE.CylinderGeometry(0.065, 0.055, 0.9, 8), skin, g, 0, -0.45, 0); part(new THREE.BoxGeometry(0.12, 0.06, 0.26), sandal, g, 0, -0.92, -0.05); return g; });
part(new THREE.CylinderGeometry(0.2, 0.32, 0.55, 10), tunic, hip, 0, 0.0, 0); // skirt of the tunic
const torso = new THREE.Group(); torso.position.y = 0.2; hip.add(torso);
part(new THREE.CylinderGeometry(0.22, 0.2, 0.62, 10), tunic, torso, 0, 0.32, 0);
const strap = part(new THREE.BoxGeometry(0.06, 0.66, 0.42), tunic, torso, 0.1, 0.34, 0); strap.rotation.z = 0.5;
const headG = new THREE.Group(); headG.position.y = 0.8; torso.add(headG);
part(new THREE.SphereGeometry(0.13, 14, 10), skin, headG, 0, 0.06, 0);
const bd = part(new THREE.ConeGeometry(0.11, 0.22, 10), beardM, headG, 0, -0.06, -0.08); bd.rotation.x = Math.PI + 0.4;
part(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), beardM, headG, 0, 0.08, 0.01); // hair
const arms = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * 0.25, 0.55, 0); torso.add(g); part(new THREE.CylinderGeometry(0.05, 0.045, 0.62, 8), skin, g, 0, -0.31, 0); g.rotation.x = 1.35; return g; });
scene.add(guy);

// ---------- state ----------
let head, R, chat;
const S = { s: 2, v: 0, x: 0, vx: 0, push: false, steer: 0, phase: 'intro', best: 0, tries: 1, quip: 0, fallDir: 1, fall: null, gust: 0, gustT: 8 };
try { S.best = +localStorage.getItem('bust-sisyphus-best') || 0; } catch { }
$('best').textContent = S.best;
const dust = new Particles(app, 600, false), sweat = new Particles(app, 200, false);
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); S.push = true; if (S.phase === 'over') retry(); } });
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') S.push = false; });
let pointerSteer = null;
const el = app.renderer.domElement;
el.addEventListener('pointerdown', e => { S.push = true; pointerSteer = e.clientX; el.setPointerCapture(e.pointerId); if (S.phase === 'over') retry(); });
el.addEventListener('pointermove', e => { pointerSteer = e.clientX; });
const up = () => { S.push = false; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
// the wobble: a few sines with random phases
const PH = [Math.random() * 9, Math.random() * 9, Math.random() * 9];
const wobble = t => Math.sin(t * 0.9 + PH[0]) * 0.55 + Math.sin(t * 2.3 + PH[1]) * 0.35 + Math.sin(t * 5.1 + PH[2]) * 0.2;

function summit() {
  summits++; sfx('win'); toast('THE TOP!', 1400); chat.say('I made it! I am FREE', 1300, true);
  S.phase = 'summit';
  setTimeout(() => {
    chat.say(['...wait', 'is the hill getting longer?', 'oh come ON'], 1600, true); toast('the gods have added more hill', 1800);
    SMAX += 90; extendGrades(SMAX); buildHill(); plant(); placeTemple(); S.phase = 'play';
  }, 1700);
}
function rollOff() {
  S.phase = 'falling'; S.fallDir = Math.sign(S.x) || 1; S.fall = { t: 0, x: S.x, vx: S.fallDir * 1.5, y: 0, vy: 0 };
  sfx('fail'); chat.say(['NOOO', 'not again', 'catch it catch it catch it', 'I had ONE job'], 1500, true);
  const h = Math.floor(yAt(S.s)); const nb = h > S.best; if (nb) { S.best = h; try { localStorage.setItem('bust-sisyphus-best', h); } catch { } $('best').textContent = h; }
  setTimeout(() => { S.phase = 'over'; card(`<h2>${h} m up</h2><p>${nb ? 'new best!' : `best ${S.best} m`}${summits ? ` · ${summits} summit${summits > 1 ? 's' : ''}` : ''}</p><p>${['One must imagine him happy.', 'It rolled. It always rolls.', 'The boulder sends its regards.', 'Eternity is long. Try again.'][Math.floor(Math.random() * 4)]}</p>`, [['push again', retry], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]); }, 2200);
}
function retry() {
  hideCard(); S.tries++; $('tries').textContent = S.tries; document.querySelector('#tries + span').textContent = 'attempts';
  Object.assign(S, { s: 2, v: 0, x: 0, vx: 0, phase: 'play', fall: null }); summits = 0; SMAX = 140; GRADE.length = 0; YS.length = 1; extendGrades(SMAX); buildHill(); plant(); placeTemple();
  head.quaternion.identity();
  chat.say(['again.', 'from the bottom', 'one must imagine me happy'], 1300, true);
}

// ---------- loop ----------
const camPos = new THREE.Vector3(0, 3, 6), look = new THREE.Vector3(), tmp = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!head) return;
  const W = widthAt(S.s), gr = gradeAt(S.s);
  // steering: mouse position, or A/D
  let steer = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
  if (!steer && pointerSteer !== null) steer = Math.max(-1, Math.min(1, (pointerSteer / innerWidth - 0.5) * 2.6));
  S.steer += (steer - S.steer) * Math.min(1, dt * 8);
  if (S.phase === 'play') {
    // forward: pushing gains ground; letting go, the guy digs in and slowly gets pushed back
    if (S.push) S.v += (2.3 - gr * 4.0 - 0.55 * S.v) * dt; else S.v += (-gr * 3.0 - 1.6 * S.v) * dt;
    S.v = Math.max(-0.7, Math.min(2.6, S.v)); S.s = Math.max(0, S.s + S.v * dt);
    // sideways: an unstable balance (it wants to fall off), wobble from the ground and the wind, and your steering
    S.gustT -= dt; if (S.gustT < 0) { S.gustT = 6 + Math.random() * 8; S.gust = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.8); S.gustEnd = t + 1.3; if (S.s > 10) { sfx('wind'); chat.say(['wind!!', 'WHO ORDERED WIND', 'Zeus, please'], 1000); } }
    if (S.gustEnd && t > S.gustEnd) S.gust = 0;
    const k = 1.1 + Math.abs(S.v) * 0.7 + gr * 2.5;
    const ax = k * S.x + wobble(t) * (0.35 + Math.abs(S.v) * 0.25) + S.gust + S.steer * 3.2 - 1.6 * S.vx;
    S.vx += ax * dt; S.x += S.vx * dt;
    if (Math.abs(S.x) > W) rollOff();
    else if (S.s >= SMAX) summit();
    // chatter
    S.quip -= dt;
    if (S.push && S.quip < 0 && Math.random() < dt * 0.6) { S.quip = 4; chat.say(['hnngh', 'push...', 'every. single. day.', 'this is my cardio', 'why is it MY face'], 1000); }
    if (Math.abs(S.x) > W * 0.75 && S.quip < 1) { S.quip = 2; chat.say(['whoa whoa whoa', 'it\'s going!!', 'left! no, LEFT'], 800, true); }
    if (S.push && Math.random() < dt * 1.2) sweat.emit(tmp.copy(guy.position).add(new THREE.Vector3(0, 1.75, 0.1)), new THREE.Vector3((Math.random() - .5) * 0.8, 0.8, 0.5), new THREE.Color('#bfe3ff'), 0.03, 0.6, { grav: 5, alpha: 0.9 });
  }
  // place the head: on the ridge, or rolling off down the side
  const s = S.s, cx = cxAt(s);
  let hx = cx + S.x, hy = yAt(s) + R, hz = -s;
  if (S.fall) {
    const f = S.fall; f.t += dt; if (f.t < 3) { f.vx += S.fallDir * 4 * dt; f.x += f.vx * dt; }
    const gy = groundY(cx + f.x, s) + R; f.vy -= 14 * dt; f.y += f.vy * dt; if (yAt(s) + R + f.y < gy) { f.y = gy - yAt(s) - R; f.vy = 0; }
    hx = cx + f.x; hy = yAt(s) + R + f.y;
    if (Math.random() < dt * 20) dust.puff(new THREE.Vector3(hx, hy - R, hz), 3, '#c8b28a', { spread: 0.6, size: 0.12, life: 1.2 });
    head.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), -S.fallDir * dt * 4);
  }
  head.position.set(hx, hy, hz);
  if (!S.fall) head.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), -S.v * dt / R);
  // the guy: behind the head, leaning in, legs going, steering with his body
  const gs = Math.max(0, s - R - 0.55), gcx = cxAt(gs), gx = gcx + (S.fall ? S.x * 0.5 : S.x * 0.8);
  guy.position.set(gx, groundY(gx, gs), -gs);
  guy.rotation.y = -Math.atan2(cxAt(s) - gcx + S.x * 0.2, R + 0.55) * 0 - S.steer * 0.12; // faces up the hill (-z), turning a touch with the steer
  const lean = S.fall ? -0.1 : 0.42 + gr * 0.6;
  body.rotation.x = -lean * (1 - 0.3 * Math.max(0, -S.v));
  const stride = Math.sin(S.s * 5.5) * Math.min(1, Math.abs(S.v) * 0.8 + (S.push ? 0.2 : 0));
  legs[0].rotation.x = stride * 0.6; legs[1].rotation.x = -stride * 0.6;
  arms.forEach((a, i) => { a.rotation.x = S.fall ? 2.9 + Math.sin(t * 12 + i) * 0.3 : 1.35 + lean * 0.4; /* + swings the hanging arm forward, toward -z */ a.rotation.z = S.fall ? (i ? -0.4 : 0.4) : (i ? -0.12 : 0.12); });
  headG.rotation.x = S.fall ? -0.4 : 0.35;
  // camera: behind and above the guy, looking up the hill at the head
  camPos.lerp(tmp.set(gx * 0.6 + cx * 0.4 + 2.6, yAt(gs) + 4.2, -gs + 5.6), 1 - Math.exp(-dt * 3)); // high and a little to the side: over his shoulder
  camera.position.copy(camPos); look.lerp(tmp.set(hx * 0.7 + cx * 0.3, hy - 0.1, hz - 1.5), 1 - Math.exp(-dt * 4)); camera.lookAt(look);
  app.lightAt(tmp.set(hx, hy, hz));
  // HUD
  $('height').textContent = Math.floor(yAt(s));
  $('needle').style.left = (50 + 50 * Math.max(-1, Math.min(1, (S.fall ? S.fallDir : S.x / W)))) + '%';
});

loadBust().then(b => {
  let far = 0; const P = b.head.attributes.position.array; for (const i of b.head.index.array) far = Math.max(far, Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  R = 1.0; head = makeHead(b); /* bigger than he is, as boulders should be */ head.scale.setScalar(R / b.radius); scene.add(head); /* sized by its typical radius: about 2 m across */
  chat = talker(app, () => head.position.clone().add(new THREE.Vector3(0, R * 0.6, 0)));
  $('msg')?.remove();
  app.start();
  setTimeout(() => chat.say(['a hill. of course.', 'who is that guy?', 'please be gentle'], 1500, true), 500);
  setTimeout(() => { S.phase = 'play'; toast('push. but keep it balanced', 1500); }, 2000);
  window.GAME = { app, S, widthAt, yAt, get SMAX() { return SMAX; }, get summits() { return summits; } };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
