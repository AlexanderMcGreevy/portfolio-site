// The moment the marble block settles on the plinth after the page opens.
// The default is ring-chips (the ring plus the chips). Compare: ?land=ring-chips|classic|dust|chips|ring|motes (adding ?land also shows a small picker that replays the drop).
// Each one stays under ~150 points (plus one ring mesh for "ring"), so it costs nothing extra on phones.
export const LANDINGS = {
  'ring-chips': 'the shockwave ring with chips skittering off the plinth (the default)',
  classic: 'the original skirt of dust',
  dust: 'a soft marble puff that spills off the plinth',
  chips: 'small chips skittering off the plinth',
  ring: 'a shockwave ring through the floor dust',
  motes: 'sparkling motes drifting up',
};
export function landingKind(query) {
  const k = query.get('land');
  return Object.hasOwn(LANDINGS, k) ? k : 'ring-chips'; /* the default everyone sees */
}

// world: { THREE, scene, dust, chips, sparks, rnd, box, plinth, floor, top, color }
export function createLanding(world) {
  const { THREE, scene, dust, chips, sparks, rnd, box, plinth, floor, color } = world;
  const p = new THREE.Vector3(), v = new THREE.Vector3();
  const MOTE = new THREE.Color('#ffe2ae');
  const rings = [];
  let twinkle = null;

  // A random point on the block's footprint edge, and the outward direction from the centre.
  function edge(y) {
    const side = Math.floor(rnd() * 4), u = rnd() * 2 - 1;
    const x = side < 2 ? box.cx + u * box.hx : box.cx + (side === 2 ? -1 : 1) * box.hx;
    const z = side < 2 ? box.cz + (side === 0 ? -1 : 1) * box.hz : box.cz + u * box.hz;
    p.set(x, y, z);
    return { dx: x - box.cx, dz: z - box.cz };
  }

  function classic(pw, top) {
    for (let i = 0; i < 90 * pw; i++) {
      const { dx, dz } = edge(top);
      v.set(dx * 3 + (rnd() - .5) * .3, .05 + rnd() * .25, dz * 3 + (rnd() - .5) * .3);
      dust.emit(p, v, color, .012 + rnd() * .02, 1.2 + rnd() * 1.4, { grav: .04, drag: 2.4, grow: .025, alpha: .45 });
    }
  }

  // Air squeezed out from under the block: a fast, flat billow that hangs and grows, with some spilling over the edge.
  function puff(pw, top) {
    for (let i = 0; i < 54 * pw; i++) {
      const { dx, dz } = edge(top + rnd() * .01);
      const n = Math.hypot(dx, dz) || 1, s = .75 + rnd() * .65;
      v.set(dx / n * s + (rnd() - .5) * .25, .02 + rnd() * .16, dz / n * s + (rnd() - .5) * .25);
      dust.emit(p, v, color, .022 + rnd() * .026, 1.3 + rnd() * 1.1, { grav: -.025, drag: 4.2, grow: .075, alpha: .27 });
    }
    for (let i = 0; i < 26 * pw; i++) {
      const { dx, dz } = edge(top);
      const n = Math.hypot(dx, dz) || 1;
      v.set(dx / n * (.35 + rnd() * .3), .04 + rnd() * .1, dz / n * (.35 + rnd() * .3));
      dust.emit(p, v, color, .01 + rnd() * .014, 1.6 + rnd(), { grav: .32, drag: 1.6, grow: .03, alpha: .3 });
    }
  }

  // Flecks knocked off the bottom corners skid across the plinth top and drop to the floor.
  function skitter(pw, top) {
    for (let i = 0; i < 22 * pw; i++) {
      const { dx, dz } = edge(top + .006);
      const n = Math.hypot(dx, dz) || 1, s = .45 + rnd() * .95;
      v.set(dx / n * s + (rnd() - .5) * .35, .25 + rnd() * .75, dz / n * s + (rnd() - .5) * .35);
      chips.emit(p, v, .003 + rnd() * rnd() * .007);
    }
    for (let i = 0; i < 18 * pw; i++) {
      const { dx, dz } = edge(top);
      v.set(dx * 2 + (rnd() - .5) * .2, .03 + rnd() * .1, dz * 2 + (rnd() - .5) * .2);
      dust.emit(p, v, color, .008 + rnd() * .012, .6 + rnd() * .5, { grav: .1, drag: 3, grow: .02, alpha: .3 });
    }
  }

  // The thump travels out through the dust lying on the floor: one flat ring and a band of particles riding it.
  const ringGeo = new THREE.RingGeometry(.9, 1, 72, 1).rotateX(-Math.PI / 2);
  function makeRing() {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    return new THREE.Mesh(ringGeo, mat);
  }
  const ready = [makeRing(), makeRing()];
  function shockwave(pw) {
    const y = floor + .004, r0 = Math.hypot(plinth.w, plinth.d) / 2 + .01;
    for (const [delay, reach, opacity] of [[0, 1.05, .38], [.09, .78, .2]]) {
      const mesh = ready.pop() ?? makeRing();
      mesh.position.set(box.cx, y, box.cz); mesh.scale.setScalar(r0); mesh.renderOrder = 2;
      scene.add(mesh);
      rings.push({ mesh, t: -delay, life: .85, r0, reach: reach * pw, opacity });
    }
    for (let i = 0, n = Math.round(84 * pw); i < n; i++) {
      const a = i / n * Math.PI * 2 + rnd() * .05, s = 1.5 + rnd() * .45;
      p.set(box.cx + Math.cos(a) * r0, y, box.cz + Math.sin(a) * r0);
      v.set(Math.cos(a) * s, .02 + rnd() * .07, Math.sin(a) * s);
      dust.emit(p, v, color, .012 + rnd() * .016, .9 + rnd() * .6, { grav: .05, drag: 2.6, grow: .05, alpha: .42 });
    }
  }

  // Glints of marble dust caught in the light, drifting up off the plinth and twinkling out.
  function motes(pw, top) {
    const first = sparks.i, n = Math.round(46 * pw);
    for (let i = 0; i < n; i++) {
      const { dx, dz } = edge(top + rnd() * .03);
      v.set(dx * 1.6 + (rnd() - .5) * .12, .1 + rnd() * .26, dz * 1.6 + (rnd() - .5) * .12);
      sparks.emit(p, v, MOTE, .006 + rnd() * .008, 1.8 + rnd() * 1.4, { grav: -.04, drag: 1.4, grow: 0, alpha: .75 + rnd() * .25 });
    }
    const slots = [];
    for (let i = 0; i < n; i++) slots.push((first + i) % sparks.cap);
    twinkle = { t: 0, slots, base: slots.map(i => sparks.a0[i]), phase: slots.map(() => rnd() * 6.28), rate: slots.map(() => 7 + rnd() * 12) };
    for (let i = 0; i < 24 * pw; i++) {
      const { dx, dz } = edge(top);
      v.set(dx * 2.2 + (rnd() - .5) * .2, .04 + rnd() * .12, dz * 2.2 + (rnd() - .5) * .2);
      dust.emit(p, v, color, .012 + rnd() * .016, 1 + rnd(), { grav: .02, drag: 2.6, grow: .03, alpha: .22 });
    }
  }

  function fire(kind, pw, top) {
    if (kind === 'ring-chips') { shockwave(pw); skitter(pw, top); }
    else if (kind === 'dust') puff(pw, top);
    else if (kind === 'chips') skitter(pw, top);
    else if (kind === 'ring') shockwave(pw);
    else if (kind === 'motes') motes(pw, top);
    else classic(pw, top);
  }

  // Call once per frame, before the particle systems update.
  function update(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.t += dt;
      const k = Math.max(0, r.t / r.life);
      if (k >= 1) {
        scene.remove(r.mesh); r.mesh.material.dispose(); rings.splice(i, 1);
        continue;
      }
      const ease = 1 - (1 - k) ** 3;
      r.mesh.scale.setScalar(r.r0 + r.reach * ease);
      r.mesh.material.opacity = r.t < 0 ? 0 : r.opacity * (1 - k) ** 1.6;
    }
    if (twinkle) {
      twinkle.t += dt;
      const { t, slots, base, phase, rate } = twinkle;
      for (let j = 0; j < slots.length; j++) sparks.a0[slots[j]] = base[j] * (.25 + .75 * Math.abs(Math.sin(t * rate[j] + phase[j])));
      if (t > 3.4) {
        slots.forEach((s, j) => { sparks.a0[s] = base[j]; });
        twinkle = null;
      }
    }
  }
  return { fire, update, ready };
}

// A small dev strip, only shown when ?land is in the URL: pick a landing and replay the drop.
export function mountPicker(current, onPick) {
  const bar = document.createElement('div');
  bar.id = 'landpick';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Landing effect');
  const style = document.createElement('style');
  style.textContent = `#landpick{position:fixed;left:16px;bottom:12px;z-index:6;display:flex;flex-wrap:wrap;gap:6px;align-items:center;max-width:calc(100vw - 120px);font:400 11px var(--mono,monospace);color:var(--mute,#9c9286)}
#landpick button{font:inherit;color:inherit;background:rgba(0,0,0,.35);border:1px solid rgba(239,232,220,.22);border-radius:999px;padding:5px 10px;cursor:pointer}
#landpick button[aria-pressed="true"]{color:#070707;background:var(--ink,#efe8dc);border-color:var(--ink,#efe8dc)}`;
  document.head.appendChild(style);
  const label = document.createElement('span');
  label.textContent = 'landing:';
  bar.appendChild(label);
  const buttons = [];
  for (const [kind, about] of Object.entries(LANDINGS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = kind; b.title = about; b.dataset.land = kind;
    b.setAttribute('aria-pressed', String(kind === current));
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      const url = new URL(location.href);
      url.searchParams.set('land', kind);
      try { history.replaceState(history.state, '', url); } catch { /* embedded preview */ }
      onPick(kind);
    });
    buttons.push(b); bar.appendChild(b);
  }
  document.body.appendChild(bar);
}
