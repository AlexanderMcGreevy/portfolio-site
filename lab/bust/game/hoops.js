// Head Hoops: flick your head at a basketball hoop. Ten shots. The hoop gets shifty.
import { THREE, createApp, loadBust, makeHead, Particles, sfx, toast, card, $, talker } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 1.0, env: 0.45, fov: 50 });
const { scene, camera } = app;
{ // noon over a park
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#4f8fd6'); sky.addColorStop(0.7, '#a9d1f0'); sky.addColorStop(1, '#d8ecf5');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#4c7a3a'; g.beginPath(); g.moveTo(0, 512);
  for (let x = 0; x <= 512; x += 6) g.lineTo(x, 400 - 30 * Math.abs(Math.sin(x * 0.05)) - 18 * Math.abs(Math.sin(x * 0.13 + 1))); g.lineTo(512, 512); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
// court: asphalt with painted lines
{
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#4a4d52'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) { const v = 60 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
  g.strokeStyle = '#f3efe4'; g.lineWidth = 6;
  // 1 px = 1 cm, hoop at (512, 100): key, free-throw circle, three-point arc
  g.strokeRect(512 - 245, 40, 490, 580); g.beginPath(); g.arc(512, 620, 180, 0, Math.PI); g.stroke();
  g.beginPath(); g.arc(512, 160, 675, 0.12, Math.PI - 0.12); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const court = new THREE.Mesh(new THREE.PlaneGeometry(10.24, 10.24), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
  court.rotation.x = -Math.PI / 2; court.position.set(0, 0, -4.12 + 5.12 - 1.0); court.receiveShadow = true; scene.add(court);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x5a8a3a, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.01; grass.receiveShadow = true; scene.add(grass);
}

// ---------- the hoop (moves around) ----------
const RIM = { r: 0.26, tube: 0.012, y: 3.05 };
const hoop = new THREE.Group(); scene.add(hoop);
const orange = new THREE.MeshStandardMaterial({ color: 0xe0601f, roughness: 0.45, metalness: 0.3 });
{
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RIM.r, RIM.tube, 8, 40), orange); rim.rotation.x = Math.PI / 2; rim.position.y = RIM.y; rim.castShadow = true; hoop.add(rim);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.04), new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.4 }));
  board.position.set(0, RIM.y + 0.42, -RIM.r - 0.16); board.castShadow = true; hoop.add(board);
  const sq = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.45), new THREE.MeshBasicMaterial({ color: 0xe0601f })); sq.position.set(0, RIM.y + 0.33, -RIM.r - 0.137); hoop.add(sq);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.39), new THREE.MeshBasicMaterial({ color: 0xf5f5f2 })); inner.position.set(0, RIM.y + 0.33, -RIM.r - 0.136); hoop.add(inner);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, RIM.y + 0.9, 12), new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.6, metalness: 0.4 }));
  pole.position.set(0, (RIM.y + 0.9) / 2, -RIM.r - 0.9); pole.castShadow = true; hoop.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.75), pole.material); arm.position.set(0, RIM.y + 0.42, -RIM.r - 0.53); hoop.add(arm);
}
// the net: a few strands that sway
const net = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.85 }));
hoop.add(net);
const NET = { sway: 0 };
function buildNet(t) {
  const pts = [], N = 12, rows = 4;
  const ringAt = (k, a) => { const r = RIM.r * (1 - k * 0.32), s = Math.sin(t * 9) * NET.sway * k; return [Math.cos(a) * r + s * 0.4, RIM.y - k * 0.42, Math.sin(a) * r + s * 0.3]; };
  for (let i = 0; i < N; i++) for (let k = 0; k < rows; k++) {
    const a = i / N * Math.PI * 2, b = (i + 0.5) / N * Math.PI * 2;
    pts.push(...ringAt(k / rows, a), ...ringAt((k + 1) / rows, b), ...ringAt(k / rows, (i + 1) / N * Math.PI * 2), ...ringAt((k + 1) / rows, b));
  }
  net.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
buildNet(0);
const SPOTS = [[0, -4.4], [-1.3, -4.8], [1.4, -5.2], [0, -6.0], [-0.9, -5.6]];

// ---------- shooting ----------
const G = 9.8, HOLD = new THREE.Vector3(0, 1.15, 0.4);
const B = { p: HOLD.clone(), v: new THREE.Vector3(), w: 0, phase: 'intro', touchedRim: false, made: false, t: 0 };
const S = { score: 0, shots: 10, best: 0, streak: 0, moving: false };
try { S.best = +localStorage.getItem('bust-hoops-best') || 0; } catch { }
$('best').textContent = S.best;
let head, R, chat;
const confetti = new Particles(app, 600, false), dust = new Particles(app, 300, false);
let swipe = null;
const el = app.renderer.domElement;
el.addEventListener('pointerdown', e => { if (B.phase === 'ready') { swipe = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); } });
el.addEventListener('pointerup', e => {
  if (!swipe) return; const dx = e.clientX - swipe.x, dy = swipe.y - e.clientY; swipe = null;
  if (dy < 25) return;
  shoot(Math.min(1.3, dy / (innerHeight * 0.4)), Math.atan2(dx, dy));
});
addEventListener('keydown', e => { if (e.code === 'Space' && B.phase === 'ready') { e.preventDefault(); shoot(0.75 + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.15); } });

function shoot(power, ang) {
  // the "right" speed to reach the rim at 55 degrees, scaled by how long your flick was (0.75 is spot on)
  const target = new THREE.Vector3(hoop.position.x, RIM.y, hoop.position.z);
  const d = Math.hypot(target.x - B.p.x, target.z - B.p.z), h = RIM.y + 0.05 - B.p.y, th = 55 * Math.PI / 180;
  const vNeed = Math.sqrt(G * d * d / (2 * Math.cos(th) ** 2 * (d * Math.tan(th) - h)));
  const v = vNeed * (0.72 + 0.28 * power / 0.75);
  const yaw = Math.atan2(target.x - B.p.x, -(target.z - B.p.z)) + ang * 0.45;
  B.v.set(Math.sin(yaw) * Math.cos(th) * v, Math.sin(th) * v, -Math.cos(yaw) * Math.cos(th) * v);
  B.w = -12; B.phase = 'fly'; B.t = 0; B.touchedRim = false; B.made = false;
  S.shots--; $('shots').textContent = S.shots;
  sfx('whoosh', 0.6);
  if (power > 1.15) chat.say(['too much sauce', 'FULL SEND'], 800, true);
}
function rimHit(cx, cz) {
  // closest point on the rim circle; bounce off it
  const dx = B.p.x - cx, dz = B.p.z - cz, l = Math.hypot(dx, dz) || 1e-4;
  const q = new THREE.Vector3(cx + dx / l * RIM.r, RIM.y, cz + dz / l * RIM.r);
  const n = B.p.clone().sub(q), d = n.length();
  if (d < R + RIM.tube) {
    n.divideScalar(d || 1);
    B.p.copy(q).addScaledVector(n, R + RIM.tube + 0.001);
    const vn = B.v.dot(n); if (vn < 0) { B.v.addScaledVector(n, -1.55 * vn); B.v.multiplyScalar(0.92); }
    if (!B.touchedRim || Math.abs(vn) > 1) { sfx('knock', 0.6); NET.sway = Math.max(NET.sway, 0.4); }
    B.touchedRim = true;
  }
}
const MAKE = ['SWISH', 'nothing but net', 'buckets', 'and one!', 'too easy', 'I\'m the ball AND the player'];
const MISS = ['brick', 'clank', 'the rim hates me', 'airball??', 'my face was in the way', 'I blame the wind'];
function scored() {
  B.made = true; S.score++; S.streak++; $('score').textContent = S.score;
  NET.sway = 1; sfx(B.touchedRim ? 'ping' : 'sink');
  toast(B.touchedRim ? 'bucket' : 'swish!', 900);
  chat.say(B.touchedRim ? ['rattled in', 'I\'ll take it', 'it counts!!'] : MAKE, 1000, true);
  const c = new THREE.Color(), p = new THREE.Vector3(hoop.position.x, RIM.y, hoop.position.z), v = new THREE.Vector3();
  for (let i = 0; i < 70; i++) { c.setHSL(Math.random(), 0.8, 0.6); v.set((Math.random() - .5) * 3, Math.random() * 3, (Math.random() - .5) * 3); confetti.emit(p, v, c, 0.035, 1.6, { grav: 4, drag: 1.2, alpha: 1 }); }
}
function endShot() {
  if (!B.made) { S.streak = 0; chat.say(MISS, 1000, true); }
  if (S.shots <= 0) return setTimeout(finish, 700);
  setTimeout(() => {
    // the hoop moves after a few makes, and starts sliding later
    if (S.score >= 3) { const s = SPOTS[(S.score + S.shots) % SPOTS.length]; hoop.position.set(s[0], 0, s[1]); }
    S.moving = S.score >= 6;
    B.p.copy(HOLD).add(new THREE.Vector3(0, 2, 0)); B.v.set(0, 0, 0); B.phase = 'return';
  }, 600);
}
function finish() {
  B.phase = 'done';
  const nb = S.score > S.best; if (nb) { S.best = S.score; try { localStorage.setItem('bust-hoops-best', S.best); } catch { } $('best').textContent = S.best; }
  card(`<h2>${S.score}/10</h2><p>${nb ? 'new best!' : `best ${S.best}`}</p><p>${S.score >= 8 ? 'Scouts are on the phone.' : S.score >= 5 ? 'Solid. For a head with no hands.' : 'The rim has filed a complaint.'}</p>`,
    [['shoot again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

// ---------- loop ----------
const look = new THREE.Vector3(0, 2.2, -4), tmp = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!head) return;
  if (S.moving) hoop.position.x = Math.sin(t * 0.9) * 1.2;
  NET.sway *= Math.exp(-dt * 2.5); if (NET.sway > 0.01) buildNet(t);
  if (B.phase === 'intro' || B.phase === 'return') {
    B.v.y -= G * dt; B.p.addScaledVector(B.v, dt);
    if (B.p.y < HOLD.y && B.v.y < 0) { B.p.copy(HOLD); B.v.set(0, 0, 0); if (B.phase === 'intro') { sfx('thud', 0.6); chat.say(['a court? sure', 'I\'m the ball. obviously.'], 1400, true); toast('flick up to shoot', 1300); } B.phase = 'ready'; }
  } else if (B.phase === 'ready') {
    B.p.y = HOLD.y + Math.sin(t * 3) * 0.03; // dribbling, kind of
  } else if (B.phase === 'fly') {
    B.t += dt;
    const prevY = B.p.y;
    const sub = 4, h = dt / sub; // substeps so the rim doesn't get skipped at speed
    for (let i = 0; i < sub; i++) {
      B.v.y -= G * h; B.p.addScaledVector(B.v, h);
      const cx = hoop.position.x, cz = hoop.position.z;
      rimHit(cx, cz);
      // backboard
      const bz = cz - RIM.r - 0.16 + 0.02;
      if (B.p.z - R < bz && B.v.z < 0 && Math.abs(B.p.x - cx) < 0.9 && B.p.y > RIM.y - 0.1 && B.p.y < RIM.y + 0.95 && B.p.z > bz - 0.2) { B.p.z = bz + R; B.v.z = -B.v.z * 0.55; sfx('knock', 0.8); }
      if (B.p.y < R) { B.p.y = R; if (B.v.y < -1) sfx('thud', -B.v.y / 6); B.v.y = -B.v.y * 0.55; B.v.x *= 0.8; B.v.z *= 0.8; }
    }
    const cx = hoop.position.x, cz = hoop.position.z;
    if (!B.made && prevY > RIM.y && B.p.y <= RIM.y && Math.hypot(B.p.x - cx, B.p.z - cz) < RIM.r - R * 0.35) scored();
    if (B.t > 3.2 || (B.p.y <= R + 0.01 && B.t > 1.2 && B.v.length() < 1)) { B.phase = 'done-shot'; endShot(); }
  } else if (B.phase === 'done-shot') { B.v.y -= G * dt; B.p.addScaledVector(B.v, dt); if (B.p.y < R) { B.p.y = R; B.v.multiplyScalar(0.5); B.v.y = Math.abs(B.v.y) * 0.4; } }
  head.position.copy(B.p);
  if (B.phase === 'fly' || B.phase === 'done-shot') head.rotateX(B.w * dt);
  // camera: behind the shooter, drifts toward the hoop while the shot is up
  const flying = B.phase === 'fly';
  tmp.set(hoop.position.x * 0.3, 1.75, 2.2);
  if (flying) tmp.lerp(new THREE.Vector3(B.p.x * 0.5, 2.1, Math.max(B.p.z + 2.8, hoop.position.z + 3.4)), 0.35);
  camera.position.lerp(tmp, 1 - Math.exp(-dt * 3));
  look.lerp(tmp.set(hoop.position.x * 0.6 + (flying ? B.p.x * 0.3 : 0), 2.3, hoop.position.z * 0.75), 1 - Math.exp(-dt * 3));
  camera.lookAt(look);
  app.lightAt(tmp.set(0, 0, -2.5));
});

loadBust().then(b => {
  R = b.radius * 1.05;
  head = makeHead(b); head.scale.setScalar(1.14); scene.add(head);
  chat = talker(app, () => head.position);
  hoop.position.set(...[SPOTS[0][0], 0, SPOTS[0][1]]);
  B.p.set(HOLD.x, HOLD.y + 2.5, HOLD.z); B.phase = 'intro';
  camera.position.set(0, 1.75, 2.2);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, B, S, shoot, hoop };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
