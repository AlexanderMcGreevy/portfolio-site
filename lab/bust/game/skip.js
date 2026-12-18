// Stone Skip: the head is technically a rock now. Skip it across a White Mountains lake. Five throws.
import { THREE, createApp, loadBust, makeHead, Particles, sfx, toast, card, $, talker } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.95, env: 0.45, fov: 50 });
const { scene, camera } = app;
const HORIZON = new THREE.Color('#e9c7a6');
{ // sunrise over the ridges
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#6f93c4'); sky.addColorStop(0.55, '#c9b7c9'); sky.addColorStop(0.8, '#f1c9a0'); sky.addColorStop(1, '#e9c7a6');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(255,236,200,.95)'; g.beginPath(); g.arc(380, 380, 30, 0, 7); g.fill();
  const ridge = (y0, amp, col, seed) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 512);
    for (let x = 0; x <= 1024; x += 8) g.lineTo(x, y0 - amp * (0.5 + 0.5 * Math.sin(x * 0.005 + seed)) * (0.7 + 0.3 * Math.sin(x * 0.019 + seed * 2)) - 40 * Math.max(0, Math.sin(x * 0.0035 + seed)));
    g.lineTo(1024, 512); g.fill(); };
  ridge(400, 110, '#8d93ab', 2); ridge(430, 80, '#6c7590', 5); ridge(460, 40, '#4d5a6c', 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}

// ---------- the lake ----------
const uTime = { value: 0 };
const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShaderMaterial({
  uniforms: { uTime, uDeep: { value: new THREE.Color('#123545') }, uSky: { value: new THREE.Color('#7f9fbd') }, uHorizon: { value: HORIZON },
    uSun: { value: new THREE.Vector3(-0.25, 0.25, -1).normalize() } },
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec3 uDeep, uSky, uHorizon, uSun;
    void main(){
      vec2 p = vW.xz; float t = uTime;
      vec3 n = normalize(vec3(0.035*sin(p.x*1.3+t*1.1)+0.025*sin(p.x*2.7-p.y*1.9+t*1.7)+0.015*sin(p.y*4.1+t*2.3), 1.0,
                              0.035*sin(p.y*1.1-t*0.9)+0.025*sin(p.y*3.1+p.x*1.7+t*1.4)+0.015*sin(p.x*5.3-t*2.1)));
      vec3 V = normalize(cameraPosition - vW);
      float fres = pow(1.0 - max(dot(n, V), 0.0), 5.0);
      vec3 col = mix(uDeep, uSky, 0.08 + 0.7*fres);
      col += vec3(1.0,0.85,0.62) * pow(max(dot(reflect(-V, n), uSun), 0.0), 900.0) * 4.0;
      col = mix(col, uHorizon, smoothstep(30.0, 170.0, length(cameraPosition.xz - vW.xz)));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
water.rotation.x = -Math.PI / 2; scene.add(water);
app.onFrame((dt, t) => { uTime.value = t; });

// dock
const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 }), woodDark = new THREE.MeshStandardMaterial({ color: 0x4e3826, roughness: 0.9 });
const DOCK_Y = 0.45;
for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.22), wood); p.position.set(0, DOCK_Y - 0.025, 0.6 + i * 0.25 - 0.5); p.rotation.y = (Math.random() - 0.5) * 0.02; p.receiveShadow = p.castShadow = true; scene.add(p); }
for (const x of [-0.62, 0.62]) for (const z of [0.05, 2.0]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 10), woodDark); post.position.set(x, DOCK_Y - 0.6, z); scene.add(post); }
// pines around the shore (one instanced mesh)
{
  const g = new THREE.ConeGeometry(1, 3, 6); g.translate(0, 1.5, 0);
  const m = new THREE.MeshLambertMaterial({ color: 0x24382c, flatShading: true });
  const pts = [];
  for (let i = 0; i < 220; i++) { const a = -Math.PI * 0.95 + Math.random() * Math.PI * 0.9 - Math.PI * 0.05; const r = 85 + Math.random() * 35; pts.push([Math.cos(a) * r * 1.3, Math.sin(a) * r]); }
  for (let i = 0; i < 60; i++) pts.push([(Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 14), 2 + Math.random() * 14]);
  const inst = new THREE.InstancedMesh(g, m, pts.length), o = new THREE.Object3D();
  pts.forEach(([x, z], i) => { const s = (z < -20 ? 1.1 : 1.6) + Math.random() * 1.2; o.position.set(x, 0, z); o.scale.set(s * 0.7, s, s * 0.7); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
  scene.add(inst);
}
// distance markers: little buoys with numbers
function label(text) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#fff6e6'; g.font = '700 40px "JetBrains Mono", Menlo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.2, 0.6, 1); return s;
}
const buoyMat = new THREE.MeshStandardMaterial({ color: 0xd8432e, roughness: 0.5 });
for (let d = 10; d <= 80; d += 10) {
  const side = (d / 10) % 2 ? -3.2 : 3.2;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), buoyMat); b.position.set(side, 0.05, -d); scene.add(b);
  const l = label(d + ' m'); l.position.set(side, 0.75, -d); scene.add(l);
}
// a loon, minding its own business
const loon = new THREE.Group();
{
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 }), white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), black); body.scale.set(0.16, 0.08, 0.34); loon.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.18, 10), black); neck.position.set(0, 0.1, -0.24); neck.rotation.x = 0.3; loon.add(neck);
  const headM = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), black); headM.position.set(0, 0.2, -0.29); loon.add(headM);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 16), white); ring.position.set(0, 0.12, -0.25); ring.rotation.x = Math.PI / 2 + 0.3; loon.add(ring);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.09, 6), black); beak.position.set(0, 0.2, -0.37); beak.rotation.x = -Math.PI / 2; loon.add(beak);
  loon.position.set(-1.6, 0.02, -26); scene.add(loon);
}
const LOON = { dive: 0, home: loon.position.clone(), call: 4 };

// ripples (a small pool of rings)
const rings = [];
const ringGeo = new THREE.RingGeometry(0.9, 1, 40); ringGeo.rotateX(-Math.PI / 2);
for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; scene.add(m); rings.push({ m, t: 9 }); }
let ri = 0;
function ripple(x, z, size = 1) { const r = rings[ri = (ri + 1) % rings.length]; r.t = 0; r.size = size; r.m.position.set(x, 0.01, z); r.m.visible = true; }
app.onFrame(dt => { for (const r of rings) { if (r.t > 1.6) { r.m.visible = false; continue; } r.t += dt; const k = r.t / 1.6; r.m.scale.setScalar(0.1 + k * 1.4 * r.size); r.m.material.opacity = 0.55 * (1 - k); } });
const spray = new Particles(app, 1500, false);
function splash(x, z, n, up = 2.2) {
  const c = new THREE.Color('#f4fbff'), p = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * 1.2; p.set(x, 0.03, z); v.set(Math.cos(a) * s, up * (0.4 + Math.random()), Math.sin(a) * s); spray.emit(p, v, c, 0.02 + Math.random() * 0.02, 0.6 + Math.random() * 0.4, { grav: 9.8, drag: 0.6, alpha: 0.85 }); }
}

// ---------- the throw ----------
const S = { phase: 'intro', throw: 0, skips: 0, results: [], yaw: 0, power: 0, charging: false, t: 0, best: 0 };
try { S.best = +localStorage.getItem('bust-skip-best') || 0; } catch { }
$('best').textContent = S.best;
const H = { p: new THREE.Vector3(0, 3, 0.4), v: new THREE.Vector3(), spin: 0 };
let head, R, chat;
const HOLD = new THREE.Vector3(0, DOCK_Y + 0.55, 0.35);
const aim = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1), new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.7, depthWrite: false }));
aim.geometry.translate(0, -0.5, 0); aim.geometry.rotateX(-Math.PI / 2); aim.visible = false; scene.add(aim);
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); startCharge(); } });
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') release(); });
const el = app.renderer.domElement;
el.addEventListener('pointermove', e => { if (S.phase === 'aim') S.yaw = Math.max(-0.45, Math.min(0.45, (e.clientX / innerWidth - 0.5) * 1.1)); });
el.addEventListener('pointerdown', e => { if (S.phase === 'aim') { S.yaw = Math.max(-0.45, Math.min(0.45, (e.clientX / innerWidth - 0.5) * 1.1)); startCharge(); } });
el.addEventListener('pointerup', () => release());
function startCharge() { if (S.phase !== 'aim' || S.charging) return; S.charging = true; S.chargeT = 0; $('meter').classList.add('on'); }
function release() {
  if (!S.charging) return; S.charging = false; $('meter').classList.remove('on');
  const speed = 4 + S.power * 16, pitch = 0.12;
  const dir = new THREE.Vector3(Math.sin(S.yaw), 0, -Math.cos(S.yaw));
  H.v.copy(dir).multiplyScalar(speed * Math.cos(pitch)); H.v.y = speed * Math.sin(pitch);
  H.spin = 25 + S.power * 25; S.skips = 0; S.phase = 'fly'; aim.visible = false;
  sfx('whoosh', 0.5 + S.power);
  if (S.power > 0.93) chat.say(['YEET', 'full send', 'goodbye, dock'], 1000, true);
  else if (S.power < 0.25) chat.say(['gentle...', 'is that it?'], 1000, true);
}
const SKIP_SAY = { 1: 'one!', 2: 'two!', 3: 'three!!', 5: 'I AM A ROCK', 7: 'the loons are watching', 9: 'is this a record', 12: 'I\'m basically a hovercraft' };
function skip() {
  S.skips++; $('skips').textContent = S.skips;
  const h = Math.hypot(H.v.x, H.v.z);
  H.v.y = -H.v.y * (0.62 + Math.random() * 0.08);
  const k = 0.72 + Math.random() * 0.1; H.v.x *= k; H.v.z *= k;
  H.p.y = R + 0.001;
  sfx('plip', 1 + S.skips * 0.08); splash(H.p.x, H.p.z, 18, 1.4); ripple(H.p.x, H.p.z, 1);
  if (SKIP_SAY[S.skips]) chat.say(SKIP_SAY[S.skips], 900, true);
  return h;
}
function sink(plop) {
  S.phase = 'sinking'; S.t = 0;
  sfx('plunk'); splash(H.p.x, H.p.z, 70, 3); ripple(H.p.x, H.p.z, 2.2); ripple(H.p.x, H.p.z, 1.3);
  H.v.multiplyScalar(0.08); H.v.y = -0.35;
  chat.say(plop ? ['that wasn\'t a skip, that was a plop', 'plop.', 'ah. the "drop it" technique'] : ['blub', 'blub blub', 'I can\'t swim. I\'m marble.', 'tell the fish I said hi'], 1400, true);
}
function nextThrow() {
  const dist = Math.max(0, -H.p.z);
  S.results.push({ skips: S.skips, dist });
  toast(`${S.skips} skip${S.skips === 1 ? '' : 's'} · ${dist.toFixed(0)} m`, 1600);
  if (S.skips > S.best) { S.best = S.skips; try { localStorage.setItem('bust-skip-best', S.best); } catch { } $('best').textContent = S.best; }
  S.throw++;
  if (S.throw >= 5) return setTimeout(finish, 1500);
  setTimeout(() => { // the head is magically back on the dock (don't ask)
    H.p.set(HOLD.x, HOLD.y + 2, HOLD.z); H.v.set(0, 0, 0); S.phase = 'return'; S.skips = 0; $('skips').textContent = 0; $('throw').textContent = `${S.throw + 1}/5`;
    chat.say(['I\'m back', 'how did I get back here', 'again??'], 1200, true);
  }, 1300);
}
function finish() {
  S.phase = 'done';
  const total = S.results.reduce((a, r) => a + r.skips, 0), top = Math.max(...S.results.map(r => r.skips)), far = Math.max(...S.results.map(r => r.dist));
  card(`<h2>${total} skips</h2><p>best throw ${top} · furthest ${far.toFixed(0)} m</p><p>${top >= 10 ? 'The loons would like your autograph.' : top >= 5 ? 'Respectable. For a head.' : 'The lake remains unimpressed.'}</p>`,
    [['throw again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

// ---------- loop ----------
const camGoal = new THREE.Vector3(), look = new THREE.Vector3(0, 0, -10), lookGoal = new THREE.Vector3(), tmp = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!head) return;
  // the loon bobs, wanders, and occasionally comments
  LOON.call -= dt; if (LOON.call < 0) { LOON.call = 9 + Math.random() * 10; sfx('loon'); }
  if (LOON.dive > 0) { LOON.dive -= dt; loon.position.y = LOON.dive > 1.5 ? -0.5 : 0.02; if (LOON.dive <= 0) { loon.position.x = -3 + Math.random() * 6; loon.position.z = -18 - Math.random() * 18; ripple(loon.position.x, loon.position.z, 0.6); } }
  else { loon.position.y = 0.02 + Math.sin(t * 1.7) * 0.01; loon.position.x += Math.sin(t * 0.3) * dt * 0.15; loon.rotation.y = Math.sin(t * 0.3) * 0.6; }

  if (S.phase === 'intro' || S.phase === 'return') { // dropping onto the dock
    H.v.y -= 9.8 * dt; H.p.addScaledVector(H.v, dt);
    if (H.p.y < DOCK_Y + R) { H.p.y = DOCK_Y + R; if (H.v.y < -2) { sfx('thud', 0.8); if (S.phase === 'intro') setTimeout(() => chat.say(['how did I get here', 'is that... a lake?', 'I\'m a rock. technically.'], 1500, true), 300); } H.v.y = Math.abs(H.v.y) * 0.25; if (H.v.y < 0.4) { S.phase = 'aim'; S.yaw = 0; if (S.throw === 0) toast('skip yourself', 1300); } }
  } else if (S.phase === 'aim') { // held up, ready
    H.p.lerp(tmp.copy(HOLD).add(new THREE.Vector3(0, Math.sin(t * 2) * 0.02, S.charging ? S.power * 0.25 : 0)), 1 - Math.exp(-dt * 10));
    if (keys.has('ArrowLeft') || keys.has('KeyA')) S.yaw = Math.max(-0.45, S.yaw - dt * 0.8);
    if (keys.has('ArrowRight') || keys.has('KeyD')) S.yaw = Math.min(0.45, S.yaw + dt * 0.8);
    if (S.charging) { S.chargeT += dt; S.power = (1 - Math.cos(S.chargeT * 3.2)) / 2; $('meter').firstElementChild.style.width = (S.power * 100) + '%'; }
    aim.visible = true; aim.position.set(H.p.x, 0.02, H.p.z - 0.3); aim.rotation.y = -S.yaw; aim.scale.set(1, 1, 2 + (S.charging ? S.power * 8 : 3));
  } else if (S.phase === 'fly') {
    H.v.y -= 9.8 * dt; H.p.addScaledVector(H.v, dt);
    // the loon: a surprisingly good trampoline
    if (LOON.dive <= 0 && H.p.y < 0.45 && Math.hypot(H.p.x - loon.position.x, H.p.z - loon.position.z) < 0.45) {
      LOON.dive = 2.5; H.v.y = 3.2; S.skips++; $('skips').textContent = S.skips; sfx('loon'); splash(loon.position.x, loon.position.z, 30);
      chat.say(['used the loon', 'sorry!!', 'LOON ASSIST'], 1200, true);
    }
    if (H.p.y - R <= 0 && H.v.y < 0) {
      const h = Math.hypot(H.v.x, H.v.z), angle = Math.atan2(-H.v.y, h);
      if (h > 2.6 && angle < 0.4 + Math.random() * 0.04) skip();
      else sink(S.skips === 0);
    }
  } else if (S.phase === 'sinking') {
    S.t += dt; H.p.addScaledVector(H.v, dt);
    if (S.t > 0.3 && Math.random() < dt * 8) spray.emit(new THREE.Vector3(H.p.x + (Math.random() - .5) * 0.1, 0.02, H.p.z), new THREE.Vector3(0, 0.3, 0), new THREE.Color('#ffffff'), 0.03, 0.5, { alpha: 0.7 });
    if (S.t > 1.4 && !S.done) { S.done = true; nextThrow(); }
    if (S.t > 1.4 && S.phase === 'sinking') S.t = -99; // wait for nextThrow
  }
  if (S.phase !== 'sinking') S.done = false;
  // head: spins flat like a good skipping stone while flying
  head.position.copy(H.p);
  if (S.phase === 'fly') head.rotateY(H.spin * dt);
  // camera
  const flying = S.phase === 'fly' || S.phase === 'sinking';
  if (flying) {
    const dir = tmp.set(H.v.x, 0, H.v.z); if (dir.lengthSq() < 0.01) dir.set(Math.sin(S.yaw), 0, -Math.cos(S.yaw)); dir.normalize();
    camGoal.set(H.p.x - dir.x * 2.6, Math.max(0.7, H.p.y + 1.0), H.p.z - dir.z * 2.6); lookGoal.set(H.p.x + dir.x * 3, 0.1, H.p.z + dir.z * 3);
  } else { camGoal.set(0.55, DOCK_Y + 1.35, 2.3); lookGoal.set(Math.sin(S.yaw) * 12, 0, -12); }
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * (flying ? 5 : 3)));
  look.lerp(lookGoal, 1 - Math.exp(-dt * 5)); camera.lookAt(look);
  app.lightAt(tmp.set(H.p.x, 0, H.p.z));
});

loadBust().then(b => {
  R = b.radius * 0.92;
  head = makeHead(b); scene.add(head);
  chat = talker(app, () => head.position);
  camera.position.set(0.55, DOCK_Y + 1.6, 2.6);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, S, H, release, startCharge };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
