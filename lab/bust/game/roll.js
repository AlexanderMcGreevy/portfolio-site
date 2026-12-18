// Gallery Run: roll the head around the sculpture hall and pick up the 12 chips that came off it.
import { THREE, CANNON, createApp, createWorld, loadBust, loadMiniBust, makeHead, makePedestal, stoneMat, staticBox, staticCylinder,
  headBody, dropIn, Particles, sfx, toast, card, $, PLINTH, rnd, talker, OW } from '../../../bust/arcade/kit.js';

const app = createApp({ exposure: 0.8, env: 0.3, fov: 50 });
const { scene, camera } = app;
const phys = createWorld();
const HALL = { x0: -6, x1: 6, z0: -11, z1: 3, h: 3.2 };

// ---------- the hall ----------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x1 - HALL.x0, HALL.z1 - HALL.z0), stoneMat('tiles', { space: 'world' }));
floor.rotation.x = -Math.PI / 2; floor.position.set((HALL.x0 + HALL.x1) / 2, 0, (HALL.z0 + HALL.z1) / 2); floor.receiveShadow = true; scene.add(floor);
const wallMat = stoneMat('wall', { space: 'world' });
const T = 0.15, cx = (HALL.x0 + HALL.x1) / 2, cz = (HALL.z0 + HALL.z1) / 2, hw = (HALL.x1 - HALL.x0) / 2, hd = (HALL.z1 - HALL.z0) / 2;
staticBox(phys, scene, { x: hw + T, y: HALL.h / 2, z: T }, { x: cx, y: HALL.h / 2, z: HALL.z0 - T }, wallMat, { cast: false });
staticBox(phys, scene, { x: hw + T, y: HALL.h / 2, z: T }, { x: cx, y: HALL.h / 2, z: HALL.z1 + T }, null);
staticBox(phys, scene, { x: T, y: HALL.h / 2, z: hd }, { x: HALL.x0 - T, y: HALL.h / 2, z: cz }, wallMat, { cast: false });
staticBox(phys, scene, { x: T, y: HALL.h / 2, z: hd }, { x: HALL.x1 + T, y: HALL.h / 2, z: cz }, wallMat, { cast: false });

const carrara = stoneMat('carrara', { space: 'world' });
// two rows of columns
for (const x of [-3.6, 3.6]) for (const z of [-1.5, -5, -8.5]) {
  staticCylinder(phys, scene, 0.26, HALL.h, { x, z }, carrara);
  staticBox(phys, scene, { x: 0.34, y: 0.06, z: 0.34 }, { x, y: 0.06, z }, carrara); // base
}
// a raised dais with a ramp up the front, and a low velvet rope around the back
const dais = { x: 0, z: -6.2, hx: 1.4, hz: 1.2, h: 0.2 };
staticBox(phys, scene, { x: dais.hx, y: dais.h / 2, z: dais.hz }, { x: dais.x, y: dais.h / 2, z: dais.z }, stoneMat('nero', { space: 'world' }), { material: phys.M.floor });
{
  const len = 1.4, ang = Math.atan(dais.h / len), hl = Math.hypot(len, dais.h) / 2;
  staticBox(phys, scene, { x: 0.7, y: 0.03, z: hl }, { x: 0, y: dais.h / 2 - 0.03, z: dais.z + dais.hz + len / 2 }, stoneMat('nero', { space: 'world' }), { rotX: ang, material: phys.M.floor }); // low end at +z
}
// exhibit plinths with little plaster busts along the side walls
const exhibits = [[-5.2, -3.2], [-5.2, -6.8], [5.2, -3.2], [5.2, -6.8], [-2, -10], [2, -10]];
const plaster = stoneMat('plaster');
loadMiniBust(0.32).then(g => {
  for (const [x, z] of exhibits) {
    const m = new THREE.Mesh(g, plaster); m.position.set(x, 0.9, z); m.rotation.y = Math.atan2(-x, -z - 3) ; m.castShadow = true; scene.add(m);
  }
});
for (const [x, z] of exhibits) staticBox(phys, scene, { x: 0.28, y: 0.45, z: 0.28 }, { x, y: 0.45, z }, carrara);
// brass stanchions + velvet rope in front of the far exhibits
const brass = stoneMat('brass'), velvet = stoneMat('velvet');
for (const x of [-3, -1, 1, 3]) {
  staticCylinder(phys, scene, 0.03, 0.85, { x, z: -9.2 }, brass);
}
for (const [a, b] of [[-3, -1], [1, 3]]) {
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a, 0.8, -9.2), new THREE.Vector3((a + b) / 2, 0.5, -9.2), new THREE.Vector3(b, 0.8, -9.2));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.015, 8), velvet); m.castShadow = true; scene.add(m);
}

// ---------- chips to collect ----------
const SPOTS = [[1.6, -0.6], [-2.2, -1.2], [-4.8, -0.5], [4.6, -1.8], [-0.9, -3.4], [2.6, -4.4], [-0.6, -6.0, dais.h], [0.8, -6.6, dais.h],
  [-4.4, -8.6], [4.5, -9.6], [0, -10.2], [-2.6, -7.6]];
const chipGeo = new THREE.IcosahedronGeometry(0.035, 0);
const chipMat = stoneMat('carrara', { emissive: '#3a3020' });
const chips = SPOTS.map(([x, z, y = 0]) => {
  const m = new THREE.Mesh(chipGeo, chipMat); m.position.set(x, y + 0.12, z); m.castShadow = true;
  m.userData = { y0: y + 0.12, ph: rnd() * 6, got: false };
  scene.add(m); return m;
});
const glow = new Particles(app, 600, true), dust = new Particles(app, 1200, false);

// ---------- the head ----------
let bust, head, body, R, chat;
const state = { phase: 'intro', got: 0, t: 0, yaw: 0 };
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
let joy = null, look = null;
const el = app.renderer.domElement;
el.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') look = { x: e.clientX, yaw: state.yaw };
  else joy = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', e => {
  if (look) state.yaw = look.yaw - (e.clientX - look.x) * 0.006;
  if (joy) { joy.dx = (e.clientX - joy.x) / 60; joy.dy = (e.clientY - joy.y) / 60; }
});
const up = () => { look = null; joy = null; };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

const tmp = new THREE.Vector3(), camTarget = new THREE.Vector3(), ray = new CANNON.RaycastResult();
function grounded() {
  const from = body.position, to = new CANNON.Vec3(from.x, from.y - R - 0.05, from.z);
  ray.reset(); phys.world.raycastClosest(from, to, { skipBackfaces: true, collisionFilterMask: -1 }, ray);
  return ray.hasHit && ray.body !== body;
}

app.onFrame((dt, t) => {
  if (!body) return;
  if (state.phase === 'play') {
    state.t += dt; $('time').textContent = state.t.toFixed(1);
    let ix = 0, iz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyQ')) state.yaw += dt * 1.8;
    if (keys.has('KeyE')) state.yaw -= dt * 1.8;
    if (joy) { ix += Math.max(-1, Math.min(1, joy.dx)); iz -= Math.max(-1, Math.min(1, joy.dy)); }
    const f = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw)), r = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    const m = f.multiplyScalar(iz).add(r.multiplyScalar(ix));
    if (m.lengthSq() > 1) m.normalize();
    if (m.lengthSq() > 0.001) {
      const w = body.angularVelocity;
      w.x += m.z * 60 * dt; w.z -= m.x * 60 * dt;
      const wl = Math.hypot(w.x, w.y, w.z), max = 3.4 / R;
      if (wl > max) w.scale(max / wl, w);
      body.applyForce(new CANNON.Vec3(m.x * 14, 0, m.z * 14));
    }
    if (keys.has('Space') && grounded() && body.velocity.y < 0.5) { body.velocity.y = 3.1; sfx('whoosh', 0.6); keys.delete('Space'); }
    // camera swings round behind you when you roll
    const v = body.velocity, sp = Math.hypot(v.x, v.z);
    if (sp > 0.6 && !look && m.lengthSq() < 0.001) {
      const want = Math.atan2(-v.x, -v.z);
      let d = want - state.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      state.yaw += d * Math.min(1, dt * 0.9);
    }
    // pick-ups
    for (const c of chips) {
      if (c.userData.got) continue;
      if (c.position.distanceTo(head.position) < R + 0.07) {
        c.userData.got = true; c.visible = false; state.got++;
        $('chips').textContent = `${state.got}/${chips.length}`;
        sfx('ping');
        chat.say(['found a bit of eyebrow', 'that\'s my chin', 'ooh, nostril', 'is this my ear?', 'part of the nose, I think', 'cheekbone. nice.', 'a whole dimple'], 1300, true);
        for (let k = 0; k < 40; k++) glow.emit(c.position, new THREE.Vector3((rnd() - .5) * 1.2, rnd() * 1.4, (rnd() - .5) * 1.2), new THREE.Color('#ffe2a8').multiplyScalar(2), 0.01, 0.6 + rnd() * 0.4, { grav: 1.5, drag: 1.5 });
        if (state.got === chips.length) win();
        else if (state.got === 6) toast('halfway there');
        else if (state.got === 11) chat.say('one more. I can feel the breeze', 1500, true);
      }
    }
  }
  phys.step(dt);
  for (const c of chips) if (!c.userData.got) { c.rotation.y += dt * 1.5; c.rotation.x += dt * 0.7; c.position.y = c.userData.y0 + Math.sin(t * 2 + c.userData.ph) * 0.02; }
  if (rnd() < dt * 6) for (const c of chips) if (!c.userData.got && rnd() < 0.15) glow.emit(c.position, new THREE.Vector3(0, 0.1, 0), new THREE.Color('#ffe2a8'), 0.008, 0.8, { drag: 0.5 });
  // chase camera
  const D = state.phase === 'intro' ? 1.5 : 1.15, H = state.phase === 'intro' ? 0.75 : 0.55;
  camTarget.copy(head.position).add(tmp.set(Math.sin(state.yaw) * D, H, Math.cos(state.yaw) * D));
  camera.position.lerp(camTarget, 1 - Math.exp(-dt * 5));
  camera.lookAt(head.position.x, head.position.y + 0.08, head.position.z);
  app.lightAt(head.position);
});

function win() {
  state.phase = 'done'; sfx('win');
  chat.say('I feel... structurally questionable', 2200, true);
  card(`<h2>Whole again*</h2><p>All ${chips.length} bits of face in ${state.t.toFixed(1)} s.</p><p>*glue sold separately in the gift shop</p>`,
    [['run it again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
}

// ---------- go ----------
loadBust().then(b => {
  bust = b; R = b.radius * 0.92;
  const ped = makePedestal(b); ped.position.set(0, 0, 1.4); scene.add(ped);
  staticBox(phys, scene, { x: PLINTH.w / 2, y: PLINTH.h / 2, z: PLINTH.d / 2 }, { x: 0, y: PLINTH.h / 2, z: 1.4 }, null);
  head = makeHead(b); scene.add(head);
  body = phys.link(head, headBody(phys, R, { x: 0.3, y: 0.6, z: 1.6 }));
  chat = talker(app, () => head.position);
  body.addEventListener('collide', e => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body.material === phys.M.wall && v > 1) { sfx('knock', v / 3); chat.say(OW); }
  });
  dropIn(body, { x: 0.2, z: 1.2 }, v => {
    sfx('thud', v / 3); dust.puff(head.position.clone().setY(0.02), 70, '#efe9df');
    setTimeout(() => chat.say(['ow. my everything', 'that\'s coming out of my plinth deposit'], 1500, true), 300);
    setTimeout(() => { state.phase = 'play'; toast('12 bits of face went everywhere'); }, 1600);
  });
  state.yaw = 0;
  camera.position.set(0.8, 1.0, 3.4);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, state, body, chips, keys };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
