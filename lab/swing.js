/* Mockup D · SWING
   Dyno and pendulum. You hang from one hand. Pump the swing, pull up to whip faster, let go and time the
   catch. Grabbing only works at the moment you press. Hold the button and miss, and your fist stays
   closed until you let go. Catch something too fast and it rips out of your hand. Some holds move:
   the Whoosh wheel turns, the Clast moon orbits, and the South Peak gondola sways. */
(() => {
  'use strict';
  const { Prop, World, POOLS, clamp } = Lab;

  const tune = {
    gravity: { label: 'gravity', value: 1400, min: 500, max: 3000, step: 10 },
    pump: { label: 'pump strength', value: 950, min: 100, max: 3000, step: 10 },
    rMax: { label: 'arm hang length', value: 82, min: 50, max: 140, step: 1 },
    rMin: { label: 'pulled-up length', value: 44, min: 20, max: 90, step: 1 },
    pullRate: { label: 'pull-up speed', value: 240, min: 40, max: 800, step: 5 },
    reach: { label: 'catch reach', value: 70, min: 30, max: 140, step: 1 },
    window: { label: 'catch window (s)', value: .1, min: 0, max: .5, step: .01 },
    rip: { label: 'rip-off speed', value: 1150, min: 300, max: 3000, step: 25 },
    damping: { label: 'swing damping', value: .12, min: 0, max: 2, step: .01 }
  };

  const BODY_R = 17, FEET_Y = 60, FEET_R = 10;
  const b = { x: 0, y: -76, vx: 0, vy: 0, r: 82, grip: null, closed: false, armed: 0, supported: false };
  let prevBtn = false, spawns = [], finishProp = null, other = { x: 0, y: 0 };

  function pivot() {
    const [x, y] = b.grip.prop.world(b.grip.lx, b.grip.ly);
    const [px, py] = b.grip.prop.world(b.grip.lx, b.grip.ly, true);
    return { x, y, px, py };
  }

  const game = {
    title: 'Swing',
    view: { w: 980, h: 760 },
    tune,
    touchHold: true,
    help: `<p><b>Hold <kbd>Space</kbd></b> (or left mouse) to hang on. Let go to fly. Press again to catch whatever is within reach.</p>
      <p><b>←/→</b> pump the swing. <b>↑</b> pulls up, which whips you faster. <b>↓</b> hangs long. You can only grab at the moment you press, and a fast catch rips out of your hand.</p>
      <p>Standing on something? ←/→ walk, ↑ hops.</p>`,
    touch: [{ code: 'ArrowLeft', label: '◀', side: 'left' }, { code: 'ArrowRight', label: '▶', side: 'left' }, { code: 'ArrowUp', label: '▲', side: 'right' }],
    assets: [...POOLS.jug, ...POOLS.rail, ...POOLS.pinch, ...POOLS.side, ...POOLS.pocket, ...POOLS.crimp, ...POOLS.sloper,
      'southpeak-gondola-car', 'pendulum-bob', 'marina-tide-buoy', 'trapeze', 'gym-yellow-bar-jug'],

    build(lab) {
      const rand = Lab.rng(99);
      game.sections = Lab.layoutSections([650, 1000, 1100, 1100, 1000, 1000, 900]);
      const top = game.sections.at(-1).y1;
      const world = new World({ left: -470, right: 470, top });
      const pick = list => list[(rand() * list.length) | 0];
      const holdAt = (id, x, y, o = {}) => {
        const a = Lab.asset(id), g = (a.grabs || [])[0] || { x: .5, y: .5 };
        const s = o.scale ?? 1;
        const [pvx, pvy] = a.pivot || [.5, .5];
        return world.add(new Prop(id, x - (g.x - pvx) * a.worldSize[0] * s, y - (g.y - pvy) * a.worldSize[1] * s, { grip: 'points', ...o }));
      };

      // Moving features, one per section
      const features = {
        clast(s) {
          const cy = (s.y0 + s.y1) / 2, cx = -150;
          world.add(new Prop('planet-lavender', cx, cy, { scale: .62, grip: 'points', solid: true, project: 'clast' }));
          world.add(new Prop('orbit-moon', cx, cy, {
            scale: .75, grip: 'points', motion: (p, t) => {
              const a = t * Math.PI * 2 / 7;
              p.x = cx + Math.cos(a) * 205; p.y = cy + Math.sin(a) * 175;
            }
          }));
          return { x: cx + 40, y: cy - 230 };
        },
        whoosh(s) {
          const cy = (s.y0 + s.y1) / 2, cx = 140;
          world.add(new Prop('whoosh-wheel', cx, cy, { scale: .7, grip: 'points', project: 'whoosh', motion: (p, t) => { p.rot = t * Math.PI * 2 / 6; } }));
          return { x: cx - 60, y: cy - 200 };
        },
        ecoprompt(s) {
          const cy = (s.y0 + s.y1) / 2 + 80, cx = -60;
          world.add(new Prop('pendulum-bob', cx, cy - 120, { scale: .8, grip: 'points', motion: (p, t) => { p.rot = Math.sin(t * 2.1) * .7; } }));
          world.add(new Prop('ecoprompt-greenhouse', 300, cy + 40, { scale: .45, solid: true, grip: 'points', project: 'ecoprompt' }));
          return { x: cx + 30, y: cy - 260 };
        },
        harbor(s) {
          const cy = (s.y0 + s.y1) / 2, cx = 160;
          world.add(new Prop('harbor-lighthouse', -330, cy + 60, { scale: .5, solid: true, grip: 'points', project: 'harborlights' }));
          world.add(new Prop('marina-tide-buoy', cx, cy, { scale: .7, grip: 'points', project: 'fbm', motion: (p, t) => { p.y = cy + Math.sin(t * 1.6) * 60; p.rot = Math.sin(t * 1.6 + 1) * .15; } }));
          return { x: cx - 40, y: cy - 190 };
        },
        summit(s) {
          const cy = s.y1 + 330, cx = 60;
          world.add(new Prop('southpeak-gondola-car', cx, cy, { scale: .6, grip: 'points', motion: (p, t) => { p.rot = Math.sin(t * 1.3) * .35; p.x = cx + Math.sin(t * .5) * 90; } }));
          finishProp = world.add(new Prop('south-peak-ridge', -40, s.y1 + 120, { scale: .7, solid: true, grip: 'points', project: 'southpeak', tag: 'finish' }));
          return null;
        },
        obscurafy(s) {
          const cy = (s.y0 + s.y1) / 2;
          world.add(new Prop('camera-body', 280, cy, { scale: .55, solid: true, grip: 'points', project: 'obscurafy' }));
          world.add(new Prop('trapeze', -120, cy - 60, { scale: .8, grip: 'points', motion: (p, t) => { p.rot = Math.sin(t * 1.8) * .5; } }));
          return { x: -90, y: cy - 230 };
        }
      };

      let x = 14, y = -172, side = 1;
      const route = [{ x, y, prop: holdAt('gym-orange-bucket-jug', x, y, { scale: .7 }) }];
      game.sections.forEach(s => {
        const mid = (s.y0 + s.y1) / 2;
        let featured = false;
        const extras = [...(s.extra || [])];
        while (y > s.y1 + 80) {
          if (!featured && features[s.key] && y < mid + 260) {
            const out = features[s.key](s);
            featured = true;
            if (!out) { y = s.y1; break; }
            x = out.x; y = out.y;
            route.push({ x, y, prop: holdAt('gym-yellow-bar-jug', x, y, { scale: .9 }) });
            continue;
          }
          const d = clamp(-y / -top, 0, 1);
          const dy = 75 + rand() * (55 + 50 * d);
          let dx = side * (90 + rand() * (60 + 80 * d));
          if (rand() < .5) side = -side;
          if (x + dx > 380 || x + dx < -380) { dx = -dx; side = -side; }
          x += dx; y -= dy;
          const extra = extras.length && rand() < .3 ? extras.shift() : null;
          let prop;
          if (extra) {
            const a = Lab.asset(extra[0]);
            prop = holdAt(extra[0], x, y, { scale: Math.min(1, 80 / Math.max(...a.worldSize)), project: extra[1] });
          } else {
            const pool = d < .25 ? pick([POOLS.jug, POOLS.rail]) : d < .6 ? pick([POOLS.jug, POOLS.rail, POOLS.pinch, POOLS.side, POOLS.pocket]) : pick([POOLS.pinch, POOLS.pocket, POOLS.crimp, POOLS.sloper, POOLS.side]);
            prop = holdAt(pick(pool), x, y, { scale: /crimp/.test(pool[0]) ? 1 : .7 });
          }
          route.push({ x, y, prop });
        }
        for (const [id, project] of extras) {
          const r = route.filter(q => q.y < s.y0 && q.y > s.y1).at(-1) || route.at(-1);
          const a = Lab.asset(id);
          holdAt(id, clamp(r.x + 130, -400, 400), r.y + 40, { scale: Math.min(1, 80 / Math.max(...a.worldSize)), project });
        }
        if (s.key !== 'base' && !features[s.key]) {
          // plain section landmark off to the side, just for looks and the reveal
          const a = Lab.asset(s.landmark);
          world.add(new Prop(s.landmark, 340, mid, { scale: Math.min(.5, 220 / a.worldSize[0]), solid: true, grip: 'points', project: s.project }));
        }
      });
      spawns = game.sections.map(s => route.find(q => q.y < s.y0 - 30) || route[0]);
      return world;
    },

    reset() {
      Object.assign(b, { x: 0, y: -76, vx: 0, vy: 0, r: tune.rMax.value, grip: null, closed: false, armed: 0 });
      Object.assign(other, { x: 20, y: -130 });
      prevBtn = false;
    },

    teleport(lab, i) {
      const s = spawns[i];
      const [lx, ly] = s.prop.local(s.x, s.y);
      Object.assign(b, { x: s.x, y: s.y + tune.rMax.value, vx: 0, vy: 0, r: tune.rMax.value, grip: { prop: s.prop, lx: lx, ly: ly }, closed: true });
      lab.keys.add('Space');
      prevBtn = true;
      lab.flash('Hanging. Tap Space to let go.', 'small');
    },

    state: { b },
    focus: () => ({ x: b.x, y: b.y }),

    step(lab, dt) {
      const t = k => tune[k].value;
      const btn = lab.down('Space') || lab.down('Mouse0') || lab.down('Touch') || lab.down('KeyJ');
      const left = lab.down('ArrowLeft') || lab.down('KeyA'), right = lab.down('ArrowRight') || lab.down('KeyD');
      const up = lab.down('ArrowUp') || lab.down('KeyW'), down = lab.down('ArrowDown') || lab.down('KeyS');
      const dir = (right ? 1 : 0) - (left ? 1 : 0);

      if (btn && !prevBtn) { b.closed = true; b.armed = t('window'); }
      if (!btn && prevBtn) {
        b.closed = false; b.armed = 0;
        if (b.grip) { lab.puff(other.x, other.y); b.grip = null; }
      }
      prevBtn = btn;
      const shoulder = { x: b.x, y: b.y - 4 };

      // try to catch during the short window after pressing
      if (b.closed && !b.grip && b.armed > 0) {
        b.armed -= dt;
        let best = null, bestD = t('reach');
        for (const p of lab.world.grips) {
          if (Math.abs(p.x - shoulder.x) > p.r + bestD || Math.abs(p.y - shoulder.y) > p.r + bestD) continue;
          for (const g of p.grabs()) {
            if (g.type === 'foot') continue;
            const d = Math.hypot(g.x - shoulder.x, g.y - shoulder.y);
            if (d < bestD) { bestD = d; best = { prop: p, g }; }
          }
        }
        if (best) {
          const g = best.g;
          // relative speed along the arm at the moment of the catch
          const [ppx, ppy] = best.prop.world(g.lx, g.ly, true);
          const pvx = (g.x - ppx) / dt, pvy = (g.y - ppy) / dt;
          const nx = (b.x - g.x) / (bestD || 1), ny = (b.y - g.y) / (bestD || 1);
          const radial = (b.vx - pvx) * nx + (b.vy - pvy) * ny;
          if (radial > t('rip')) {
            b.armed = 0;
            lab.flash('ripped off', 'small');
            lab.puff(g.x, g.y);
          } else {
            b.grip = { prop: best.prop, lx: g.lx, ly: g.ly };
            b.r = clamp(Math.max(bestD + 4, t('rMin')), t('rMin'), t('rMax'));
            b.armed = 0;
            lab.puff(g.x, g.y);
            if (best.prop.tag === 'finish') lab.finish();
          }
        }
      }

      b.vy += t('gravity') * dt;
      if (b.grip) {
        const P = pivot();
        const pvx = (P.x - P.px) / dt, pvy = (P.y - P.py) / dt;
        let dx = b.x - P.x, dy = b.y - P.y, l = Math.hypot(dx, dy) || 1;
        let nx = dx / l, ny = dy / l;
        const tx = -ny, ty = nx;  // tangent
        // pump: push along the tangent in the held direction (sign so → means swing right)
        const sgn = tx > 0 ? 1 : -1;
        b.vx += tx * sgn * dir * t('pump') * dt;
        b.vy += ty * sgn * dir * t('pump') * dt;
        // pull up / hang long; shortening the arm spins you up (angular momentum)
        const target = up ? t('rMin') : down ? t('rMax') : b.r;
        const nr = b.r + clamp(target - b.r, -t('pullRate') * dt, t('pullRate') * dt);
        if (nr !== b.r) {
          const vt = (b.vx - pvx) * tx + (b.vy - pvy) * ty;
          const boost = vt * (b.r / nr - 1);
          b.vx += tx * boost; b.vy += ty * boost;
          b.r = nr;
        }
        const damp = Math.exp(-t('damping') * dt);
        b.vx = pvx + (b.vx - pvx) * damp; b.vy = pvy + (b.vy - pvy) * damp;
        b.x += b.vx * dt; b.y += b.vy * dt;
        // rigid arm
        dx = b.x - P.x; dy = b.y - P.y; l = Math.hypot(dx, dy) || 1;
        nx = dx / l; ny = dy / l;
        b.x = P.x + nx * b.r; b.y = P.y + ny * b.r;
        const rvx = b.vx - pvx, rvy = b.vy - pvy, vn = rvx * nx + rvy * ny;
        b.vx -= nx * vn; b.vy -= ny * vn;
        // slopers spit you off when you swing too hard on them
        if (b.grip.prop.gripType === 'sloper' && Math.abs(Math.atan2(nx, ny)) > 1.15) {
          b.grip = null; lab.flash('slipped', 'small');
        }
      } else {
        if (b.supported) {
          b.vx += (dir * 130 - b.vx) * Math.min(1, dt * 14);
          if (up && !b.hopped) { b.vy = -520; b.hopped = true; }   // small standing hop to reach a hold
        }
        if (!up) b.hopped = false;
        b.vx *= Math.exp(-.05 * dt);
        b.x += b.vx * dt; b.y += b.vy * dt;
      }

      // collide chest and feet
      b.supported = false;
      const v = { x: b.vx, y: b.vy };
      const chest = { x: b.x, y: b.y };
      lab.world.collide(chest, v, BODY_R, dt, { friction: 3, bounce: .15 });
      const feet = { x: chest.x, y: chest.y + FEET_Y };
      const c = lab.world.collide(feet, v, FEET_R, dt, { friction: b.grip ? 2 : 16, bounce: .05 });
      if (c && c.ny < -.5) b.supported = true;
      b.x = feet.x; b.y = feet.y - FEET_Y; b.vx = v.x; b.vy = v.y;

      // the free hand reaches toward the nearest hold
      let near = null, nd = 160;
      for (const p of lab.world.grips) {
        if (Math.abs(p.y - b.y) > 220) continue;
        for (const g of p.grabs()) {
          if (b.grip && g.x === pivot().x && g.y === pivot().y) continue;
          const d = Math.hypot(g.x - b.x, g.y - b.y);
          if (d < nd && g.y < b.y) { nd = d; near = g; }
        }
      }
      const sh = { x: b.x + 15, y: b.y - 4 };
      const want = near ? { x: sh.x + (near.x - sh.x) * Math.min(1, 60 / nd), y: sh.y + (near.y - sh.y) * Math.min(1, 60 / nd) } : { x: sh.x + 20, y: sh.y - 50 };
      other.x += (want.x - other.x) * Math.min(1, dt * 12);
      other.y += (want.y - other.y) * Math.min(1, dt * 12);
      lab.report(b.y, !!b.grip || b.supported);
    },

    render(ctx, lab) {
      const hand = b.grip ? pivot() : null;
      let hip;
      if (b.grip) {
        const dx = b.x - hand.x, dy = b.y - hand.y, l = Math.hypot(dx, dy) || 1;
        hip = { x: b.x + dx / l * 30, y: b.y + dy / l * 30 };
      } else {
        hip = { x: b.x - b.vx * .012, y: b.y + 30 };
      }
      const hl = Math.hypot(hip.x - b.x, hip.y - b.y) || 1;
      hip = { x: b.x + (hip.x - b.x) / hl * 30, y: b.y + (hip.y - b.y) / hl * 30 };
      const trail = clamp(-b.vx * .02, -18, 18);
      const feet = b.supported && !b.grip
        ? [{ x: b.x - 9, y: b.y + FEET_Y + 8 }, { x: b.x + 9, y: b.y + FEET_Y + 8 }]
        : [{ x: hip.x - 8 + trail, y: hip.y + 44 }, { x: hip.x + 8 + trail * 1.3, y: hip.y + 42 }];
      const reachHand = hand || { x: b.x - 15 + clamp(b.vx * .03, -30, 30), y: b.y - 66 };
      Lab.drawClimber(ctx, {
        hip, chest: { x: b.x, y: b.y },
        hands: [reachHand, { x: other.x, y: other.y }], feet, active: b.grip ? -1 : 0, closed: [b.closed, false]
      });
      // catch reach ring flashes while armed
      if (!b.grip) {
        ctx.save();
        ctx.setLineDash([3, 6]);
        ctx.strokeStyle = b.armed > 0 ? 'rgba(224,246,138,.85)' : b.closed ? 'rgba(255,107,91,.45)' : 'rgba(255,255,255,.14)';
        ctx.lineWidth = b.armed > 0 ? 2.5 : 1.5;
        ctx.beginPath(); ctx.arc(b.x, b.y - 4, tune.reach.value, 0, 7); ctx.stroke();
        ctx.restore();
      }
      if (finishProp) {
        ctx.save();
        ctx.font = 'bold 13px "DM Mono", monospace'; ctx.textAlign = 'center';
        const g = finishProp.grabs()[0];
        ctx.fillStyle = '#f8ecbe'; ctx.fillRect(g.x - 22, g.y - 40, 44, 18);
        ctx.fillStyle = '#2a2525'; ctx.fillText('TOP', g.x, g.y - 26);
        ctx.restore();
      }
    }
  };

  Lab.start(game).catch(err => { console.error(err); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${err.stack}</pre>`); });
})();
