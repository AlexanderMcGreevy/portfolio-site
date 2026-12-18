// Head Golf: putt your own head around three museum holes. Drag back, let go.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, stoneMat, staticBox, staticCylinder,
  headBody, dropIn, Particles, sfx, toast, card, $, PLINTH, rnd, talker, OW } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.82, env: 0.3, fov: 45 });
const { scene, camera } = app;
const phys = createWorld();

const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), stoneMat('tiles', { space: 'world' }));
floor.rotation.x = -Math.PI / 2; floor.position.set(8, 0, -3); floor.receiveShadow = true; scene.add(floor);
const nero = stoneMat('nero', { space: 'world' }), plaster = stoneMat('plaster'), brass = stoneMat('brass'), velvet = stoneMat('velvet'), carrara = stoneMat('carrara', { space: 'world' });

// ---------- holes ----------
const HOLES = [
  { name: 'The Long Gallery', sub: 'no running in the museum', par: 2, x: 0, tee: [0, 0.2], cup: [0, -6.2],
    poly: [[-0.8, 0.8], [0.8, 0.8], [0.8, -6.8], [-0.8, -6.8]],
    plinths: [[-0.35, -2.2], [0.4, -4.1]] },
  { name: 'Around the Corner', sub: 'mind the priceless column', par: 3, x: 8, tee: [0, 0.2], cup: [4, -4],
    poly: [[-0.8, 0.8], [0.8, 0.8], [0.8, -3.2], [4.8, -3.2], [4.8, -4.8], [-0.8, -4.8]],
    columns: [[1.7, -4.0]] },
  { name: 'Speed Bump of Antiquity', sub: 'it is load-bearing. probably', par: 2, x: 16, tee: [0, 0.2], cup: [0, -6.9],
    poly: [[-0.8, 0.8], [0.8, 0.8], [0.8, -7.6], [-0.8, -7.6]],
    bump: { z0: -2.6, z1: -4.6, h: 0.14 }, plinths: [[0.45, -5.6]] },
];
const WALL_H = 0.12, WALL_T = 0.05;
function buildHole(h) {
  const P = h.poly;
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
    staticBox(phys, scene, { x: WALL_T, y: WALL_H / 2, z: len / 2 + WALL_T }, { x: h.x + (ax + bx) / 2, y: WALL_H / 2, z: (az + bz) / 2 }, nero, { rotY: ang });
  }
  // felt? no. it's a museum. the green is the marble floor, the rough is a felony
  for (const [px, pz] of h.plinths || []) {
    staticBox(phys, scene, { x: 0.16, y: 0.3, z: 0.16 }, { x: h.x + px, y: 0.3, z: pz }, carrara);
    loadMiniBust(0.22).then(g => { const m = new THREE.Mesh(g, plaster); m.position.set(h.x + px, 0.6, pz); m.rotation.y = rnd() * 6; m.castShadow = true; scene.add(m); });
  }
  for (const [px, pz] of h.columns || []) staticCylinder(phys, scene, 0.22, 2.6, { x: h.x + px, z: pz }, carrara);
  if (h.bump) {
    const { z0, z1, h: bh } = h.bump, run = 0.75, ang = Math.atan(bh / run), hl = Math.hypot(run, bh) / 2;
    staticBox(phys, scene, { x: 0.8, y: 0.03, z: hl }, { x: h.x, y: bh / 2 - 0.03, z: z0 - run / 2 }, nero, { rotX: ang, material: phys.M.floor });
    staticBox(phys, scene, { x: 0.8, y: bh / 2, z: (z0 - z1) / 2 - run }, { x: h.x, y: bh / 2, z: (z0 + z1) / 2 }, nero, { material: phys.M.floor });
    staticBox(phys, scene, { x: 0.8, y: 0.03, z: hl }, { x: h.x, y: bh / 2 - 0.03, z: z1 + run / 2 }, nero, { rotX: -ang, material: phys.M.floor });
  }
  // the cup: a dark hole with a brass rim and a little velvet flag
  const cx = h.x + h.cup[0], cz = h.cup[1];
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.15, 40), new THREE.MeshBasicMaterial({ color: 0x050403 }));
  hole.rotation.x = -Math.PI / 2; hole.position.set(cx, 0.002, cz); scene.add(hole);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.008, 8, 48), brass); rim.rotation.x = -Math.PI / 2; rim.position.set(cx, 0.004, cz); scene.add(rim);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.9, 8), brass); pole.position.set(cx + 0.1, 0.45, cz); pole.castShadow = true; scene.add(pole);
  const flagShape = new THREE.Shape(); flagShape.moveTo(0, 0); flagShape.lineTo(0.22, -0.06); flagShape.lineTo(0, -0.13);
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), velvet); flag.material.side = THREE.DoubleSide;
  flag.position.set(cx + 0.1, 0.9, cz); flag.castShadow = true; scene.add(flag);
  h.flag = flag;
}
HOLES.forEach(buildHole);
const inside = (h, x, z) => { // point in polygon
  const P = h.poly; let c = false; x -= h.x;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  }
  return c;
};

// ---------- aiming ----------
const arrow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.85, depthWrite: false }));
arrow.rotation.x = -Math.PI / 2; arrow.visible = false; scene.add(arrow);
const dots = new THREE.Group(); scene.add(dots);
for (let i = 0; i < 8; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12), arrow.material); d.rotation.x = -Math.PI / 2; dots.add(d); }
dots.visible = false;

const S = { hole: 0, strokes: 0, total: 0, phase: 'intro', yaw: 0, rest: 0, lastSafe: new THREE.Vector3(), cards: [] };
let head, body, R, chat;
const dust = new Particles(app, 1200, false), sparkle = new Particles(app, 500, true);
const raycaster = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2(), hit = new THREE.Vector3();
let drag = null;
const el = app.renderer.domElement;
function groundAt(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera); ground.constant = -head.position.y;
  return raycaster.ray.intersectPlane(ground, hit) ? hit.clone() : null;
}
el.addEventListener('pointerdown', e => {
  if (S.phase !== 'aim') return;
  const p = groundAt(e); if (!p) return;
  drag = { start: p, pull: new THREE.Vector3(), power: 0 }; el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', e => {
  if (!drag) return;
  const p = groundAt(e); if (!p) return;
  drag.pull.copy(drag.start).sub(p).setY(0); // drag back = shoot forward
  drag.power = Math.min(1, drag.pull.length() / 1.1);
});
el.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null; arrow.visible = dots.visible = false;
  if (d.power < 0.04) return;
  const dir = d.pull.clone().normalize(), speed = 0.6 + d.power * 5.2;
  body.velocity.set(dir.x * speed, 0, dir.z * speed);
  body.angularVelocity.set(dir.z * speed / R, 0, -dir.x * speed / R);
  S.lastSafe.copy(head.position); S.strokes++; S.phase = 'rolling'; S.rest = 0;
  $('strokes').textContent = S.strokes; sfx('knock', 0.5 + d.power);
  if (d.power > 0.95) chat.say(['FORE', 'WHEEEE', 'too hard too hard', 'I regret this'], 1400, true);
});
const keys = new Set();
addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code));

// ---------- loop ----------
const tmp = new THREE.Vector3(), camGoal = new THREE.Vector3(), look = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!body) return;
  phys.step(dt);
  const H = HOLES[S.hole];
  H.flag.rotation.y = Math.sin(t * 2.3) * 0.25;
  if (keys.has('KeyQ')) S.yaw += dt * 1.6;
  if (keys.has('KeyE')) S.yaw -= dt * 1.6;
  const v = body.velocity, sp = v.length();

  if (S.phase === 'aim' && drag && drag.power > 0.01) {
    const dir = drag.pull.clone().normalize(), len = 0.15 + drag.power * 0.9;
    arrow.visible = dots.visible = true;
    arrow.scale.set(0.035, len, 1);
    arrow.position.copy(head.position).addScaledVector(dir, R + len / 2).setY(0.01);
    arrow.rotation.z = Math.atan2(dir.x, dir.z) + Math.PI; // plane is xz after rotation.x
    arrow.material.color.setHSL(0.12 - drag.power * 0.12, 0.9, 0.7);
    dots.children.forEach((d, i) => d.position.copy(head.position).addScaledVector(dir, -(R + 0.08 + i * 0.07 * drag.power)).setY(0.01));
  }

  if (S.phase === 'rolling') {
    const cx = H.x + H.cup[0], cz = H.cup[1];
    const dx = head.position.x - cx, dz = head.position.z - cz;
    if (Math.hypot(dx, dz) < 0.13 && sp < 2.4) return sink();
    if (Math.hypot(dx, dz) < 0.2 && sp >= 2.4 && rnd() < 0.05) chat.say(['so close', 'lipped out!!', 'nooo'], 1200);
    if (sp < 0.05 && body.angularVelocity.length() < 0.5) S.rest += dt; else S.rest = 0;
    if (head.position.y < -0.5 || !inside(H, head.position.x, head.position.z)) { // over the wall: penalty
      S.strokes++; $('strokes').textContent = S.strokes;
      chat.say(['security!!', 'out of bounds. like my career', 'that was a donor\'s wing'], 1600, true);
      body.position.set(S.lastSafe.x, R + 0.02, S.lastSafe.z); body.velocity.setZero(); body.angularVelocity.setZero();
      S.phase = 'aim';
    } else if (S.rest > 0.35) { body.velocity.setZero(); body.angularVelocity.setZero(); S.phase = 'aim'; if (S.strokes >= 3 && rnd() < 0.5) chat.say(['this is fine', 'any day now', 'I am a statue. I can wait'], 1500, true); }
  }
  if (S.phase === 'sinking') {
    S.sinkT += dt;
    const k = Math.min(1, S.sinkT / 0.45);
    head.position.lerpVectors(S.sinkFrom, S.sinkTo, k * k); head.rotation.x += dt * 6;
  }

  // camera: behind the ball on the hole's line, a bit high
  const dist = S.phase === 'intro' ? 2.2 : 2.0, high = S.phase === 'intro' ? 1.2 : 1.35;
  const yaw = S.yaw;
  camGoal.copy(head.position).add(tmp.set(Math.sin(yaw) * dist, high, Math.cos(yaw) * dist));
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * 3));
  look.lerp(tmp.copy(head.position).add(new THREE.Vector3(-Math.sin(yaw) * 0.9, 0, -Math.cos(yaw) * 0.9)), 1 - Math.exp(-dt * 4));
  camera.lookAt(look);
  app.lightAt(head.position);
});

const SCORE = d => d <= -2 ? ['EAGLE', 'a head of its time'] : d === -1 ? ['BIRDIE', 'nice putt, nice face'] : d === 0 ? ['PAR', 'respectable. museum-grade.'] : d === 1 ? ['BOGEY', 'it\'s the nose. it pulls left'] : ['DOUBLE BOGEY+', 'art is subjective'];
function sink() {
  const H = HOLES[S.hole];
  S.phase = 'sinking'; S.sinkT = 0;
  phys.world.removeBody(body);
  S.sinkFrom = head.position.clone(); S.sinkTo = new THREE.Vector3(H.x + H.cup[0], -0.3, H.cup[1]);
  sfx('sink');
  for (let k = 0; k < 50; k++) sparkle.emit(S.sinkTo.clone().setY(0.05), new THREE.Vector3((rnd() - .5) * 1.6, 1 + rnd() * 1.5, (rnd() - .5) * 1.6), new THREE.Color('#ffe2a8').multiplyScalar(2), 0.012, 0.9, { grav: 3, drag: 1 });
  const d = S.strokes - H.par;
  const [title, quip] = S.strokes === 1 ? ['HEAD IN ONE', 'call the curator'] : SCORE(d);
  S.total += S.strokes; $('total').textContent = S.total;
  S.cards.push(`${H.name}: ${S.strokes} (par ${H.par})`);
  toast(title, 1800);
  setTimeout(() => chat.say(quip, 1800, true), 500);
  setTimeout(() => S.hole + 1 < HOLES.length ? startHole(S.hole + 1) : finish(), 2300);
}
function finish() {
  S.phase = 'done'; sfx('win');
  const par = HOLES.reduce((a, h) => a + h.par, 0), d = S.total - par;
  card(`<h2>${d < 0 ? 'Under par!' : d === 0 ? 'Even par' : `+${d}`}</h2><p>${S.cards.join('<br>')}</p><p>${d <= 0 ? 'The museum would like its head back.' : 'Gift shop sells better putters. And noses.'}</p>`,
    [['play again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}
function startHole(i) {
  const H = HOLES[i];
  S.hole = i; S.strokes = 0; $('strokes').textContent = 0;
  $('hole').textContent = `Hole ${i + 1} · ${H.name}`; $('par').textContent = H.par;
  S.yaw = Math.atan2(-(H.cup[0] - H.tee[0]), -(H.cup[1] - H.tee[1])); // look from tee toward cup
  if (i === 2) S.yaw = 0;
  head.rotation.set(0, 0, 0);
  if (!phys.world.bodies.includes(body)) phys.world.addBody(body);
  body.position.set(H.x + H.tee[0], 1.6, H.tee[1]); body.velocity.set(0, -1, 0); body.angularVelocity.set(rnd() * 4, 0, rnd() * 4);
  S.phase = 'intro';
  toast(`Hole ${i + 1}`, 1200);
  setTimeout(() => chat.say(H.sub, 1800, true), 900);
  waitForRest();
}
function waitForRest() {
  const iv = setInterval(() => {
    if (body.velocity.length() < 0.05 && head.position.y < R + 0.05) { clearInterval(iv); S.phase = 'aim'; S.lastSafe.copy(head.position); }
  }, 150);
}

loadBust().then(b => {
  R = b.radius * 0.92;
  const ped = makePedestal(b); ped.position.set(0, 0, 1.5); scene.add(ped);
  head = makeHead(b); scene.add(head);
  body = phys.link(head, headBody(phys, R, { x: 0, y: 0.6, z: 1.2 }));
  body.linearDamping = 0.35; body.angularDamping = 0.55;
  body.addEventListener('collide', e => {
    const iv = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body.material === phys.M.wall && iv > 0.5) { sfx('knock', iv / 3); if (iv > 1.2) chat.say(OW); }
  });
  chat = talker(app, () => head.position);
  dropIn(body, { x: -0.2, z: 0.25 }, v => { sfx('thud', v / 3); dust.puff(head.position.clone().setY(0.02), 60, '#efe9df'); });
  S.yaw = 0; camera.position.set(0.6, 1.4, 3.2); look.set(0, 0.1, -1);
  $('hole').textContent = `Hole 1 · ${HOLES[0].name}`;
  setTimeout(() => { toast('Hole 1', 1200); chat.say(HOLES[0].sub, 1800, true); }, 900);
  waitForRest();
  $('msg')?.remove();
  app.start();
  window.GAME = { app, S, body, head, sink, startHole };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
