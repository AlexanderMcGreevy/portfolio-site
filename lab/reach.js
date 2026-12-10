/* Mockup A · REACH
   "A Difficult Game About Climbing" lineage. Each mouse button is a hand: hold it to close the hand,
   and it grabs whatever it touches. The mouse moves the most recently closed hand. If that hand is
   holding on, moving the mouse moves your body instead: drag down to pull up, flick and let go to dyno.
   A hand you're not moving locks off and slowly straightens. There's no stamina bar and no checkpoints. */
(() => {
  'use strict';
  const { Prop, World, POOLS, clamp } = Lab;

  const tune = {
    gravity: { label: 'gravity', value: 1500, min: 600, max: 3000, step: 10 },
    arm: { label: 'arm length', value: 62, min: 40, max: 90, step: 1 },
    pull: { label: 'pull stiffness', value: 320, min: 80, max: 900, step: 5 },
    maxPull: { label: 'max pull accel', value: 5200, min: 1500, max: 12000, step: 100 },
    damping: { label: 'hang damping', value: 6, min: 0, max: 20, step: .5 },
    sens: { label: 'mouse sensitivity', value: 1, min: .3, max: 2.5, step: .05 },
    lockoff: { label: 'lock-off lasts (s)', value: 1.6, min: .2, max: 6, step: .1 },
    sloper: { label: 'sloper slip (s)', value: 1.1, min: .2, max: 4, step: .1 },
    catchSpeed: { label: 'max catch speed', value: 950, min: 300, max: 3000, step: 25 }
  };

  const CHEST_R = 16, FEET_R = 10, FEET_Y = 66, SHOULDER_X = 15, SHOULDER_Y = -4;
  const body = { x: 0, y: -76, vx: 0, vy: 0, supported: false };
  const hands = [0, 1].map(i => ({ x: 0, y: 0, ox: i ? 20 : -20, oy: -40, grip: null, closed: false, slip: 0 }));
  const legs = { hip: { x: 0, y: 0, px: 0, py: 0 }, feet: [{ x: 0, y: 0, px: 0, py: 0 }, { x: 0, y: 0, px: 0, py: 0 }] };
  let lead = -1, prevBtn = [false, false], spawns = [], finishProp = null;

  const shoulder = i => ({ x: body.x + (i ? SHOULDER_X : -SHOULDER_X), y: body.y + SHOULDER_Y });
  function gripPos(h) {
    const [x, y] = h.grip.prop.world(h.grip.lx, h.grip.ly);
    return { x, y };
  }

  const game = {
    title: 'Reach',
    view: { w: 960, h: 720 },
    pointerLock: true,
    tune,
    help: `<p><b>Hold left / right mouse</b> (or <kbd>A</kbd> / <kbd>D</kbd>) to close a hand. A closed hand grabs whatever it touches.</p>
      <p><b>Move the mouse</b> to move the hand you closed last. If it's holding on, you move your body instead: <b>drag down to pull up</b>, then flick and let go to dyno.</p>
      <p>Your other hand locks off for a moment, then straightens. Slopers slip if you hang on one hand. Grab both hands on the top jug to finish.</p>`,
    touch: [{ code: 'TouchL', label: 'L', side: 'left' }, { code: 'TouchR', label: 'R', side: 'right' }],
    assets: [...Object.values(POOLS).flat(), 'gym-yellow-bar-jug'],

    build(lab) {
      const rand = Lab.rng(20251210);
      const heights = [700, 950, 950, 950, 950, 950, 800];
      game.sections = Lab.layoutSections(heights);
      const top = game.sections.at(-1).y1;
      const world = new World({ left: -450, right: 450, top });
      const landmarks = [];

      // Landmarks sit beside the route and are solid. Their manifest grab points are holds too.
      game.sections.forEach((s, i) => {
        if (!s.landmark) return;
        const side = i % 2 ? 1 : -1;
        const a = Lab.asset(s.landmark);
        const scale = Math.min(.8, 300 / Math.max(...a.worldSize));
        const w = a.worldSize[0] * scale;
        const y = (s.y0 + s.y1) / 2;
        landmarks.push(world.add(new Prop(s.landmark, side * (450 - w / 2 - 14), y, { scale, solid: true, grip: 'points', project: s.project })));
        (s.props || []).forEach((id, k) => {
          const b = Lab.asset(id);
          const sc = Math.min(.8, 150 / Math.max(...b.worldSize));
          const bw = b.worldSize[0] * sc;
          landmarks.push(world.add(new Prop(id, -side * (450 - bw / 2 - 18), s.y0 - 230 - k * 330, { scale: sc, solid: true, grip: 'points' })));
        });
      });

      const clear = (x, y, margin) => landmarks.every(p => p.sdf(x, y) > margin);
      const difficultyAt = y => clamp(-y / -top, 0, 1);
      const pick = list => list[(rand() * list.length) | 0];
      function poolFor(d) {
        if (d < .2) return pick([POOLS.jug, POOLS.jug, POOLS.rail]);
        if (d < .45) return pick([POOLS.jug, POOLS.rail, POOLS.pinch, POOLS.side, POOLS.pocket]);
        if (d < .7) return pick([POOLS.pinch, POOLS.side, POOLS.pocket, POOLS.crimp, POOLS.sloper, POOLS.rail]);
        return pick([POOLS.crimp, POOLS.sloper, POOLS.pocket, POOLS.pinch, POOLS.side]);
      }

      // Route: a chain of handholds. Spacing grows with height; occasional cruxes need a dyno.
      let x = 20, y = -128, side = 1;
      const route = [];
      while (y > top + 110) {
        route.push({ x, y });
        const d = difficultyAt(y);
        let dy = 62 + rand() * (40 + 45 * d);
        if (rand() < .05 + .1 * d) dy = 135 + rand() * 30;
        let dx = (rand() * 2 - 1) * (45 + 50 * d) + side * 35;
        if (rand() < .55) side = -side;
        if (x + dx > 330) dx = -Math.abs(dx); if (x + dx < -330) dx = Math.abs(dx);
        let nx = x + dx, ny = y - dy;
        for (let k = 0; k < 14 && !clear(nx, ny, 26); k++) nx += nx > 0 ? -22 : 22;
        x = clamp(nx, -380, 380); y = ny;
      }

      // Project holds: each section's small project objects replace a hold on the route.
      const projectSlots = [];
      game.sections.forEach(s => (s.extra || []).forEach(([id, project], k) => {
        const inSection = route.filter(p => p.y < s.y0 - 120 && p.y > s.y1 + 120 && !p.used);
        const slot = inSection[Math.floor(inSection.length * (k + 1) / ((s.extra.length) + 1))];
        if (slot) { slot.used = true; projectSlots.push({ slot, id, project }); }
      }));

      route.forEach((p, i) => {
        if (p.used) return;
        const d = difficultyAt(p.y);
        const id = i < 3 ? 'gym-orange-bucket-jug' : pick(poolFor(d));
        const type = Lab.asset(id).gripType || '';
        const scale = type === 'crimp' ? .95 : .62 + rand() * .16;
        const rot = /rail|crimp/.test(id) ? (rand() - .5) * .3 : (rand() - .5) * .9;
        const solid = /volume/.test(id);
        world.add(new Prop(id, p.x, p.y, { scale, rot, grip: 'surface', solid }));
        // Footholds give somewhere to rest.
        if (rand() < .55) {
          const fx = p.x + (rand() - .5) * 70, fy = p.y + 95 + rand() * 25;
          if (fy < -20 && clear(fx, fy, 20)) world.add(new Prop(pick(POOLS.foot), fx, fy, { scale: 1.6, solid: true }));
        }
      });
      for (const { slot, id, project } of projectSlots) {
        const a = Lab.asset(id);
        const scale = Math.min(1, 58 / Math.max(...a.worldSize));
        world.add(new Prop(id, slot.x, slot.y, { scale, grip: 'surface', project }));
      }
      const last = route.at(-1);
      finishProp = world.add(new Prop('gym-yellow-bar-jug', clamp(last.x + 40, -300, 300), last.y - 95, { scale: 1.5, grip: 'surface', tag: 'finish' }));

      // Section spawns for testing: hang from the first hold in each section.
      spawns = game.sections.map(s => route.find(p => p.y < s.y0 - 40) || route[0]);
      return world;
    },

    reset(lab) {
      Object.assign(body, { x: 0, y: -76, vx: 0, vy: 0 });
      hands.forEach((h, i) => Object.assign(h, { ox: i ? 22 : -22, oy: -30, grip: null, closed: false, slip: 0 }));
      lead = -1;
      settleLegs();
    },

    teleport(lab, i) {
      const s = spawns[i];
      Object.assign(body, { x: s.x + 10, y: s.y + 60, vx: 0, vy: 0 });
      hands.forEach(h => { h.grip = null; h.closed = false; });
      const g = lab.world.gripAt(s.x, s.y, 30, 30);
      if (g) {
        const [lx, ly] = g.prop.local(s.x, s.y);
        hands[1].grip = { prop: g.prop, lx: lx * 1, ly: ly * 1 };
        hands[1].closed = true;
        hands[1].x = s.x; hands[1].y = s.y;
        lab.keys.add('Mouse2');
        lead = 1;
        const sh = shoulder(1);
        hands[1].ox = s.x - sh.x; hands[1].oy = s.y - sh.y;
        lab.flash('Right hand is holding. Click right to let go.', 'small');
      }
      settleLegs();
    },

    state: { body, hands, get lead() { return lead; } },
    focus: () => ({ x: body.x, y: body.y }),

    step(lab, dt) {
      const t = k => tune[k].value;
      const ARM = t('arm'), G = t('gravity');
      const btn = [
        lab.down('Mouse0') || lab.down('KeyA') || lab.down('TouchL'),
        lab.down('Mouse2') || lab.down('KeyD') || lab.down('TouchR') || lab.down('Mouse1')
      ];
      for (let i = 0; i < 2; i++) {
        if (btn[i] && !prevBtn[i]) { lead = i; hands[i].closed = true; }
        if (!btn[i] && prevBtn[i]) {
          hands[i].closed = false;
          if (hands[i].grip) { hands[i].grip = null; lab.puff(hands[i].x, hands[i].y); }
          if (lead === i) lead = btn[1 - i] ? 1 - i : -1;
        }
      }
      prevBtn = btn;

      // Mouse moves the lead hand (or both hands when nothing is closed).
      const mx = lab.mouse.stepDx * t('sens'), my = lab.mouse.stepDy * t('sens');
      const movers = lead < 0 ? [0, 1] : [lead];
      for (const i of movers) { hands[i].ox += mx; hands[i].oy += my; }
      for (const h of hands) {
        const l = Math.hypot(h.ox, h.oy);
        if (l > ARM) { h.ox *= ARM / l; h.oy *= ARM / l; }
      }

      // Forces
      let fx = 0, fy = G;
      const leadGrip = lead >= 0 && hands[lead].grip;
      let gripping = false;
      hands.forEach((h, i) => {
        if (!h.grip) return;
        gripping = true;
        const g = gripPos(h), s = shoulder(i);
        if (i === lead) {
          let ax = (g.x - h.ox - s.x) * t('pull'), ay = (g.y - h.oy - s.y) * t('pull');
          const a = Math.hypot(ax, ay), max = t('maxPull');
          if (a > max) { ax *= max / a; ay *= max / a; }
          fx += ax; fy += ay;
        } else if (leadGrip) {
          // rope: the constraint below handles it; keep the offset in sync for a smooth hand-over
          h.ox = g.x - s.x; h.oy = g.y - s.y;
        } else {
          fx += (g.x - h.ox - s.x) * t('pull') * .8;
          fy += (g.y - h.oy - s.y) * t('pull') * .8;
          // lock-off fatigue: the arm straightens toward full length
          const l = Math.hypot(h.ox, h.oy) || 1;
          const k = Math.min(1, dt / t('lockoff'));
          h.ox += (h.ox / l * ARM - h.ox) * k;
          h.oy += (h.oy / l * ARM - h.oy) * k;
        }
        // slopers and volumes slip when you hang off one hand with nothing under your feet
        const type = h.grip.prop.gripType;
        const alone = !hands[1 - i].grip && !body.supported;
        if ((type === 'sloper' || type === 'volume') && alone) {
          h.slip += dt;
          if (h.slip > t('sloper')) { h.grip = null; lab.flash('slipped', 'small'); lab.puff(h.x, h.y); }
        } else h.slip = Math.max(0, h.slip - dt * 2);
      });
      if (gripping) {
        const damp = Math.exp(-t('damping') * dt);
        body.vx *= damp; body.vy *= damp;
      } else {
        body.vx *= Math.exp(-.15 * dt);
      }
      body.vx += fx * dt; body.vy += fy * dt;
      body.x += body.vx * dt; body.y += body.vy * dt;

      // Arms can't stretch: hard constraint per gripping hand.
      for (let pass = 0; pass < 2; pass++) hands.forEach((h, i) => {
        if (!h.grip) return;
        const g = gripPos(h), s = shoulder(i);
        const dx = s.x - g.x, dy = s.y - g.y, l = Math.hypot(dx, dy), max = ARM * 1.03;
        if (l > max) {
          const k = (l - max) / l;
          body.x -= dx * k; body.y -= dy * k;
          const nx = dx / l, ny = dy / l, vn = body.vx * nx + body.vy * ny;
          if (vn > 0) { body.vx -= nx * vn; body.vy -= ny * vn; }
        }
      });

      // Collisions: chest and feet.
      body.supported = false;
      const chest = { x: body.x, y: body.y }, v = { x: body.vx, y: body.vy };
      lab.world.collide(chest, v, CHEST_R, dt, { friction: 4 });
      const feet = { x: chest.x, y: chest.y + FEET_Y };
      const c = lab.world.collide(feet, v, FEET_R, dt, { friction: 18 });
      if (c && c.ny < -.5) body.supported = true;
      body.x = feet.x; body.y = feet.y - FEET_Y;
      body.vx = v.x; body.vy = v.y;
      if (body.supported && !gripping) { body.vx *= Math.exp(-10 * dt); }

      // Hands: held ones stay put, free ones follow the shoulder + offset and grab on contact.
      hands.forEach((h, i) => {
        if (h.grip) {
          const g = gripPos(h); h.x = g.x; h.y = g.y;
          return;
        }
        const s = shoulder(i);
        const tx = s.x + h.ox, ty = s.y + h.oy;
        const k = 1 - Math.exp(-dt * 40);
        h.x += (tx - h.x) * k; h.y += (ty - h.y) * k;
        if (h.closed) {
          const hit = lab.world.gripAt(h.x, h.y, 3, 14);
          if (hit) {
            const speed = Math.hypot(body.vx, body.vy);
            if (speed > t('catchSpeed')) {
              h.closed = false; // ripped open: let go and re-press
              lab.flash('too fast to catch', 'small');
              return;
            }
            const [lx, ly] = hit.prop.local(hit.x, hit.y);
            h.grip = { prop: hit.prop, lx, ly };
            h.slip = 0;
            h.ox = hit.x - s.x; h.oy = hit.y - s.y;
            lab.puff(hit.x, hit.y);
            if (hit.prop.tag === 'finish' && hands[1 - i].grip?.prop === hit.prop) lab.finish();
          }
        }
      });

      stepLegs(dt, lab);
      lab.report(body.y, body.supported || hands.some(h => h.grip));
    },

    render(ctx, lab) {
      const ARM = tune.arm.value;
      if (lead >= 0) {
        const s = shoulder(lead);
        ctx.save();
        ctx.setLineDash([3, 6]);
        ctx.strokeStyle = hands[lead].grip ? 'rgba(255,165,123,.35)' : 'rgba(224,246,138,.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(s.x, s.y, ARM, 0, 7); ctx.stroke();
        ctx.restore();
      }
      Lab.drawClimber(ctx, {
        hip: legs.hip, chest: { x: body.x, y: body.y },
        hands, feet: legs.feet, active: lead, closed: hands.map(h => h.closed)
      });
      hands.forEach(h => {
        if (h.slip > 0) {
          ctx.strokeStyle = '#ffad7e'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(h.x, h.y, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - h.slip / tune.sloper.value)); ctx.stroke();
        }
      });
      if (finishProp) {
        ctx.save();
        ctx.font = 'bold 13px "DM Mono", monospace'; ctx.textAlign = 'center';
        ctx.fillStyle = '#f8ecbe'; ctx.fillRect(finishProp.x - 22, finishProp.y - 52, 44, 18);
        ctx.fillStyle = '#2a2525'; ctx.fillText('TOP', finishProp.x, finishProp.y - 38);
        ctx.restore();
      }
    }
  };

  // Cosmetic hips and legs: verlet points hanging from the chest, colliding with solids.
  function settleLegs() {
    Object.assign(legs.hip, { x: body.x, y: body.y + 28, px: body.x, py: body.y + 28 });
    legs.feet.forEach((f, i) => Object.assign(f, { x: body.x + (i ? 9 : -9), y: body.y + 74, px: body.x + (i ? 9 : -9), py: body.y + 74 }));
  }
  function verlet(p, g, dt, drag = .985) {
    const vx = (p.x - p.px) * drag, vy = (p.y - p.py) * drag;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + g * dt * dt;
  }
  function tether(p, a, len, k = 1) {
    const dx = p.x - a.x, dy = p.y - a.y, l = Math.hypot(dx, dy) || 1;
    const d = (l - len) / l * k;
    p.x -= dx * d; p.y -= dy * d;
  }
  function stepLegs(dt, lab) {
    const G = tune.gravity.value;
    verlet(legs.hip, G * .6, dt, .9);
    tether(legs.hip, body, 28);
    // keep the hip roughly below the chest
    legs.hip.x += (body.x - legs.hip.x) * .08;
    legs.feet.forEach((f, i) => {
      verlet(f, G, dt, .97);
      tether(f, legs.hip, 46);
      f.x += (legs.hip.x + (i ? 8 : -8) - f.x) * .02;
      const d = lab.world.sdf(f.x, f.y);
      if (d < 5) {
        const [nx, ny] = lab.world.normal(f.x, f.y);
        f.x += nx * (5 - d); f.y += ny * (5 - d);
        f.px = f.x - (f.x - f.px) * .3; f.py = f.y - (f.y - f.py) * .3;
      }
    });
  }

  Lab.start(game).catch(err => { console.error(err); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${err.stack}</pre>`); });
})();
