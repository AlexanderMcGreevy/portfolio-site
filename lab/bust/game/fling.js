// Fling It: a head in a china shop. Grab it, throw it, watch the bill climb. The owner is back in 45 seconds.
import { THREE, CANNON, createApp, createWorld, loadBust, makeHead, staticBox, headBody, Particles, sfx, toast, card, $, talker, OW } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.95, env: 0.5, fov: 50, bg: ['#2a1f18', '#0d0907'] });
const { scene, camera } = app;
const phys = createWorld();
const ROOM = { w: 6, d: 4.2, h: 3, back: -2.2 };
app.key.color.set(0xffe2b8);

// ---------- the shop ----------
function canvasTex(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } t.anisotropy = 4; return t; }
const planks = canvasTex(256, 256, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(25, 40%, ${26 + Math.random() * 10}%)`; g.fillRect(0, i * 32, 256, 31); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(((i * 97) % 256), i * 32, 2, 32); } }, [4, 4]);
const paper = canvasTex(128, 128, (g) => { g.fillStyle = '#3f5a4a'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(233,210,160,.18)'; for (let x = 0; x < 128; x += 32) { g.fillRect(x, 0, 12, 128); } g.fillStyle = 'rgba(233,210,160,.25)'; for (let y = 16; y < 128; y += 32) for (let x = 22; x < 128; x += 32) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } }, [10, 5]);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d + 2), new THREE.MeshStandardMaterial({ map: planks, roughness: 0.7 }));
floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, ROOM.back + (ROOM.d + 2) / 2); floor.receiveShadow = true; scene.add(floor);
const wallM = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.9 });
// walls are thick (0.6 m) so a hard throw can't tunnel through them
const TH = 0.6;
staticBox(phys, scene, { x: ROOM.w / 2 + TH, y: ROOM.h / 2, z: TH }, { x: 0, y: ROOM.h / 2, z: ROOM.back - TH }, wallM, { cast: false });
for (const s of [-1, 1]) staticBox(phys, scene, { x: TH, y: ROOM.h / 2 + TH, z: ROOM.d / 2 + 1 + TH }, { x: s * (ROOM.w / 2 + TH), y: ROOM.h / 2, z: ROOM.back + ROOM.d / 2 + 1 }, wallM, { cast: false });
staticBox(phys, scene, { x: ROOM.w / 2 + TH, y: TH, z: ROOM.d / 2 + 1 + TH }, { x: 0, y: ROOM.h + TH, z: ROOM.back + ROOM.d / 2 + 1 }, null); // ceiling
staticBox(phys, scene, { x: ROOM.w / 2 + TH, y: ROOM.h / 2 + TH, z: TH }, { x: 0, y: ROOM.h / 2, z: 2.4 + TH }, null);      // invisible front wall
const wood = new THREE.MeshStandardMaterial({ color: 0x5a3622, roughness: 0.6 });
// shelves along the back wall
const SHELVES = [0.75, 1.35, 1.95];
for (const y of SHELVES) staticBox(phys, scene, { x: 2.5, y: 0.025, z: 0.2 }, { x: 0, y, z: ROOM.back + 0.2 }, wood);
for (const x of [-2.5, 0, 2.5]) staticBox(phys, scene, { x: 0.03, y: 1.0, z: 0.2 }, { x, y: 1.0, z: ROOM.back + 0.2 }, wood);
// a display table in the middle, and a sign
staticBox(phys, scene, { x: 0.7, y: 0.03, z: 0.4 }, { x: 0, y: 0.72, z: -0.6 }, wood);
for (const [x, z] of [[-0.62, -0.92], [0.62, -0.92], [-0.62, -0.28], [0.62, -0.28]]) staticBox(phys, scene, { x: 0.03, y: 0.35, z: 0.03 }, { x, y: 0.35, z }, wood);
{
  const t = canvasTex(512, 160, (g) => { g.fillStyle = '#f3ead7'; g.fillRect(0, 0, 512, 160); g.strokeStyle = '#5a3622'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 148); g.fillStyle = '#3a2214'; g.textAlign = 'center'; g.font = '700 38px Georgia'; g.fillText('YE OLDE CHINA SHOPPE', 256, 70); g.font = 'italic 30px Georgia'; g.fillText('you break it, you buy it', 256, 120); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.56), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })); m.position.set(0, 2.6, ROOM.back + 0.01); scene.add(m);
  const t2 = canvasTex(256, 128, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#b0222c'; g.textAlign = 'center'; g.font = '700 30px Georgia'; g.fillText('BACK IN', 128, 50); g.fillText('45 MIN', 128, 92); });
  const m2 = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshStandardMaterial({ map: t2 })); m2.position.set(-2.88, 1.5, 0.4); m2.rotation.y = Math.PI / 2; scene.add(m2);
}

// ---------- the merchandise ----------
const blueWhite = canvasTex(256, 128, (g) => { g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#2c4f9a'; g.lineWidth = 5;
  for (let y = 18; y < 128; y += 36) { g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x * 0.12) * 6); g.stroke(); }
  g.fillStyle = '#2c4f9a'; for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(Math.random() * 256, Math.random() * 128, 5 + Math.random() * 6, 0, 7); g.fill(); } });
const GLAZES = ['#2c4f9a', '#7aa38a', '#9b2f2a', '#e8c25a', '#f4f2ec', '#3a6f7a'];
const items = [];
const glazeMat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.18, metalness: 0.05 });
const porcelain = new THREE.MeshStandardMaterial({ map: blueWhite, roughness: 0.2 });
function lathe(profile, mat) { const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); return m; }
function add(kind, x, y, z) {
  let mesh, shape, h, price, mass, thresh, color;
  const glaze = GLAZES[Math.floor(Math.random() * GLAZES.length)];
  if (kind === 'vase') {
    const s = 0.8 + Math.random() * 0.5; h = 0.32 * s;
    mesh = lathe([[0.001, 0], [0.07 * s, 0], [0.1 * s, 0.08 * s], [0.08 * s, 0.2 * s], [0.04 * s, 0.27 * s], [0.055 * s, 0.32 * s]], Math.random() < 0.5 ? porcelain : glazeMat(glaze));
    mesh.position.y = -h / 2; shape = new CANNON.Cylinder(0.06 * s, 0.09 * s, h, 10); price = Math.round(120 + Math.random() * 900); mass = 0.8; thresh = 1.3; color = Math.random() < 0.5 ? '#f4f2ec' : glaze;
  } else if (kind === 'urn') {
    h = 0.55; mesh = lathe([[0.001, 0], [0.12, 0], [0.18, 0.15], [0.17, 0.38], [0.1, 0.5], [0.13, 0.55]], porcelain); mesh.position.y = -h / 2;
    shape = new CANNON.Cylinder(0.13, 0.15, h, 12); price = 4800; mass = 3; thresh = 1.8; color = '#f4f2ec';
  } else if (kind === 'plate') {
    h = 0.025; mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, h, 24), porcelain);
    shape = new CANNON.Cylinder(0.12, 0.09, h, 12); price = 35 + Math.round(Math.random() * 60); mass = 0.3; thresh = 1.0; color = '#f4f2ec';
  } else if (kind === 'teapot') {
    h = 0.18; mesh = new THREE.Group(); const m = glazeMat(glaze);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), m); b.scale.y = 0.8; mesh.add(b);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.12, 8), m); sp.position.set(0.1, 0.02, 0); sp.rotation.z = -0.9; mesh.add(sp);
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 6, 12, Math.PI * 1.3), m); hd.position.set(-0.09, 0.01, 0); hd.rotation.z = Math.PI / 2; mesh.add(hd);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), m); lid.position.y = 0.08; mesh.add(lid);
    shape = new CANNON.Sphere(0.085); price = 260 + Math.round(Math.random() * 300); mass = 0.7; thresh = 1.4; color = glaze;
  } else { // cup
    h = 0.08; mesh = lathe([[0.001, 0], [0.035, 0], [0.05, 0.08]], glazeMat(glaze)); mesh.position.y = -h / 2;
    shape = new CANNON.Cylinder(0.05, 0.035, h, 8); price = 18 + Math.round(Math.random() * 30); mass = 0.15; thresh = 1.1; color = glaze;
  }
  const g = new THREE.Group(); g.add(mesh); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
  const body = new CANNON.Body({ mass, material: phys.M.pin, shape, sleepSpeedLimit: 0.15, sleepTimeLimit: 0.5, linearDamping: 0.05, angularDamping: 0.1 });
  body.position.set(x, y + (kind === 'teapot' ? 0.085 : h / 2) + 0.005, z); body.allowSleep = true;
  phys.world.addBody(body); phys.link(g, body); body.sleep();
  const it = { kind, g, body, price, thresh, color, broken: false, born: 0 };
  body.addEventListener('collide', e => { if (!it.broken && app.t > 1.5 && Math.abs(e.contact.getImpactVelocityAlongNormal()) > it.thresh) it.toBreak = true; });
  items.push(it);
}
// stock the shelves
const KINDS = ['vase', 'plate', 'teapot', 'cup', 'vase', 'plate', 'cup'];
for (const y of SHELVES) for (let x = -2.3; x <= 2.3; x += 0.33 + Math.random() * 0.12) {
  if (Math.abs(x) < 0.08 || Math.abs(Math.abs(x) - 2.5) < 0.1) continue;
  const k = KINDS[Math.floor(Math.random() * KINDS.length)];
  if (k === 'plate') { for (let i = 0; i < 3; i++) add('plate', x, y + 0.025 + i * 0.027, ROOM.back + 0.33); }
  else add(k, x, y + 0.025, ROOM.back + 0.33);
}
add('urn', 0, 0.75, -0.6); add('teapot', -0.4, 0.75, -0.55); for (const x of [-0.18, 0.25, 0.42]) add('cup', x, 0.75, -0.4 - Math.random() * 0.2);
for (const [x, z] of [[-2.5, 0.6], [2.5, 0.6], [-2.5, -1.2], [2.5, -1.2]]) add('urn', x, 0, z);

// grandfather clock: doesn't break, but it topples (and it's priceless)
const clock = (() => {
  const g = new THREE.Group(); const case_ = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.0, 0.3), wood); g.add(case_);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.15, 24), new THREE.MeshStandardMaterial({ color: 0xf3ead7 })); face.position.set(0, 0.7, 0.151); g.add(face);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
  const body = new CANNON.Body({ mass: 40, material: phys.M.wall, shape: new CANNON.Box(new CANNON.Vec3(0.225, 1.0, 0.15)), sleepSpeedLimit: 0.1 });
  body.position.set(1.9, 1.0, -1.8); phys.world.addBody(body); phys.link(g, body); body.sleep();
  let bonged = false;
  body.addEventListener('collide', e => { if (!bonged && app.t > 1.5 && Math.abs(e.contact.getImpactVelocityAlongNormal()) > 2.5 && body.quaternion.y !== 0) { } });
  return { body, bonged: () => bonged, setBonged: v => { bonged = v; } };
})();

// ---------- breaking things ----------
const shards = new Particles(app, 2500, false), sparkle = new Particles(app, 400, true);
const tags = []; // floating "$price" labels
function priceTag(text, p) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
  g.font = '700 54px "JetBrains Mono", Menlo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#1b1510'; g.strokeText(text, 128, 48); g.fillStyle = '#ffd56a'; g.fillText(text, 128, 48);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); s.scale.set(0.5, 0.19, 1); s.position.copy(p); s.renderOrder = 10; scene.add(s);
  tags.push({ s, t: 0 });
}
let bill = 0, combo = 0, comboT = 0;
function breakIt(it) {
  it.broken = true; phys.world.removeBody(it.body); scene.remove(it.g);
  const p = new THREE.Vector3().copy(it.body.position), c = new THREE.Color(it.color), v = new THREE.Vector3();
  for (let i = 0; i < (it.kind === 'urn' ? 120 : 45); i++) { v.set((Math.random() - .5) * 3, Math.random() * 2.5, (Math.random() - .5) * 3); shards.emit(p, v, c.clone().multiplyScalar(0.8 + Math.random() * 0.3), 0.015 + Math.random() * 0.02, 1.5 + Math.random(), { grav: 9.8, drag: 0.3, alpha: 1 }); }
  sfx('glass'); bill += it.price; combo++; comboT = 1.2;
  $('bill').textContent = '$' + bill.toLocaleString();
  priceTag('$' + it.price.toLocaleString(), p.clone().setY(p.y + 0.2));
  if (it.kind === 'urn') { toast('the Ming(ish) urn', 1200); chat.say(['THAT ONE WAS EXPENSIVE', 'was that... the good one?', 'oh no, the urn'], 1400, true); }
  else if (Math.random() < 0.25) chat.say(['oops', 'my bad', 'I\'ll pay for that. with exposure', 'that was already broken', ...OW], 900);
}

// ---------- the head: grab anywhere, drag, let go ----------
let head, body, R, chat;
const G = { phase: 'intro', time: 45, grab: false, best: 0 };
try { G.best = +localStorage.getItem('bust-fling-best') || 0; } catch { }
$('best').textContent = '$' + G.best.toLocaleString();
const target = new THREE.Vector3(), raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane();
const el = app.renderer.domElement;
function aimAt(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera);
  const n = new THREE.Vector3(); camera.getWorldDirection(n); plane.setFromNormalAndCoplanarPoint(n, new THREE.Vector3(0, 1.2, -1.6)); // just in front of the shelf boards; the china sits at their front edge
  raycaster.ray.intersectPlane(plane, target);
  target.x = Math.max(-ROOM.w / 2 + R, Math.min(ROOM.w / 2 - R, target.x)); target.y = Math.max(R, Math.min(ROOM.h - R, target.y)); target.z = Math.max(ROOM.back + R, Math.min(2.0, target.z));
}
el.addEventListener('pointerdown', e => { if (G.phase !== 'play') return; G.grab = true; aimAt(e); el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; if (Math.random() < 0.3) chat.say(['whoa', 'gently!!', 'put me down', 'not the shelves not the shelves'], 800); });
el.addEventListener('pointermove', e => { if (G.grab) aimAt(e); });
const release = () => { if (!G.grab) return; G.grab = false; el.style.cursor = 'grab'; body.velocity.z -= 0.3 * body.velocity.length(); /* throws carry into the room */ sfx('whoosh', Math.min(1.2, body.velocity.length() / 6)); if (body.velocity.length() > 7) chat.say(['YEET', 'WHEEE', 'here I gooo'], 800); };
el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release);
el.style.cursor = 'grab';

// ---------- loop ----------
const look = new THREE.Vector3(0, 1.15, -1.1);
app.onFrame((dt, t) => {
  if (!body) return;
  if (G.grab) { // pull the head toward the pointer; it still smashes things on the way
    const v = target.clone().sub(body.position).multiplyScalar(14); const l = v.length(); if (l > 13) v.multiplyScalar(13 / l);
    body.velocity.set(v.x, v.y, v.z); body.angularVelocity.set(v.z * 2, 0, -v.x * 2); body.wakeUp();
  }
  phys.step(dt);
  // safety net: if the head ever escapes the shop, it's back in the middle
  const P = body.position; if (Math.abs(P.x) > ROOM.w / 2 || P.z < ROOM.back || P.z > 2.4 || P.y > ROOM.h || P.y < -0.5) { P.set(0, 1.4, 0.6); body.velocity.set(0, 0, 0); chat.say('how did I get outside', 1000, true); }
  for (const it of items) if (it.toBreak && !it.broken) breakIt(it);
  // the clock: a bong when it hits the floor
  const up = new CANNON.Vec3(0, 1, 0); clock.body.quaternion.vmult(up, up);
  if (!clock.bonged() && up.y < 0.4) { clock.setBonged(true); sfx('bong'); bill += 12000; $('bill').textContent = '$' + bill.toLocaleString(); priceTag('$12,000', new THREE.Vector3(1.9, 0.6, -1.2)); toast('the grandfather clock', 1400); chat.say(['BONG', 'that was a family heirloom', 'whose grandfather??'], 1500, true); }
  comboT -= dt; if (comboT <= 0 && combo >= 4) { toast(`${combo}-piece combo`, 1000); sfx('cash'); } if (comboT <= 0) combo = 0;
  for (const g of tags) { g.t += dt; g.s.position.y += dt * 0.5; g.s.material.opacity = Math.max(0, 1 - g.t / 1.6); if (g.t > 1.6 && g.s.parent) scene.remove(g.s); }
  if (G.phase === 'play') { G.time -= dt; $('time').textContent = Math.max(0, Math.ceil(G.time)); if (G.time <= 0) finish(); }
  camera.position.set(head.position.x * 0.12, 1.75, 3.3); look.set(head.position.x * 0.25, 1.1, -1.1); camera.lookAt(look);
  app.lightAt(new THREE.Vector3(0, 0, -0.8));
});
function finish() {
  G.phase = 'done'; G.grab = false; sfx('bell');
  const nb = bill > G.best; if (nb) { G.best = bill; try { localStorage.setItem('bust-fling-best', bill); } catch { } $('best').textContent = '$' + bill.toLocaleString(); }
  const broken = items.filter(i => i.broken).length;
  chat.say(['act natural', 'it was like this when I got here', 'I\'m just a decorative bust'], 2000, true);
  card(`<h2>$${bill.toLocaleString()}</h2><p>${broken} pieces broken${nb ? ' · new record!' : ''}</p><p>${bill > 30000 ? 'The owner has fainted.' : bill > 10000 ? 'The owner would like a word.' : bill > 2000 ? 'The owner is choosing to believe it was the cat.' : 'Barely a scratch. Suspiciously well-behaved.'}</p>`,
    [['smash again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

loadBust().then(b => {
  R = b.radius * 1.45;
  head = makeHead(b); head.scale.setScalar(1.5); scene.add(head);
  body = phys.link(head, headBody(phys, R, { x: 0.6, y: 2.6, z: 0.6 }));
  body.mass = 6; body.updateMassProperties(); body.linearDamping = 0.08; body.angularDamping = 0.2;
  body.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 2.5 && e.body.mass === 0) { sfx('knock', v / 6); if (v > 5) chat.say(OW, 700); } });
  chat = talker(app, () => head.position);
  sfx('bell');
  setTimeout(() => chat.say(['oh no. a china shop.', 'nobody\'s here...', 'I should NOT be in here'], 1800, true), 900);
  setTimeout(() => { G.phase = 'play'; toast('the owner is at lunch', 1400); }, 2200);
  camera.position.set(0, 1.75, 3.3); camera.lookAt(look);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, G, body, items, target, get bill() { return bill; } };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
