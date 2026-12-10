/* Mockup C · CHARGE
   "Jump King" lineage. Hold to charge, release to jump. No control in the air at all. Walls bounce you
   back, sloped clay sends you sliding, and the camera cuts between fixed screens, so a missed jump can
   drop you through screens you already cleared. Every surface is the sprite's real silhouette. */
(() => {
  'use strict';
  const { Prop, World, POOLS, clamp } = Lab;

  const tune = {
    gravity: { label: 'gravity', value: 1900, min: 800, max: 3500, step: 10 },
    jumpMin: { label: 'min jump speed', value: 320, min: 100, max: 800, step: 10 },
    jumpMax: { label: 'max jump speed', value: 980, min: 500, max: 1600, step: 10 },
    chargeTime: { label: 'full charge (s)', value: .6, min: .2, max: 1.5, step: .02 },
    jumpX: { label: 'jump sideways speed', value: 230, min: 80, max: 500, step: 5 },
    walk: { label: 'walk speed', value: 150, min: 40, max: 400, step: 5 },
    wallBounce: { label: 'wall bounce', value: .55, min: 0, max: 1, step: .01 },
    splat: { label: 'splat fall (units)', value: 420, min: 150, max: 1500, step: 10 }
  };

  const SCREEN = { w: 720, h: 540 };
  const SIZE = .6;                     // climber drawn at 60% so a screen holds a real puzzle
  const R = 10, C1 = 10, C2 = 32;      // collision circles above the feet
  const p = { x: 0, y: 0, vx: 0, vy: 0, grounded: true, charge: -1, face: 1, stun: 0, peak: 0, sliding: false, squash: 0 };
  let spawns = [], finishProp = null;

  const game = {
    title: 'Charge',
    view: SCREEN,
    screens: SCREEN,
    tune,
    touchHold: false,
    help: `<p><b>←/→</b> or <kbd>A</kbd>/<kbd>D</kbd> walk. <b>Hold <kbd>Space</kbd></b> to charge and let go to jump. The arrow you're holding when you let go sets the direction.</p>
      <p>You can't steer in the air. Walls bounce you back and slopes slide. The camera cuts between screens, and a bad fall can lose several of them.</p>`,
    touch: [{ code: 'ArrowLeft', label: '◀', side: 'left' }, { code: 'ArrowRight', label: '▶', side: 'left' }, { code: 'Space', label: 'JUMP', side: 'right' }],
    assets: [...POOLS.rail, ...POOLS.jug, ...POOLS.volume, ...POOLS.sloper, 'summit-crag', 'trail-cairn', 'backpack-jug', 'canoe-launch-dock'],

    build(lab) {
      const rand = Lab.rng(4242);
      game.sections = Lab.layoutSections([540, 1080, 1080, 1080, 1080, 1080, 1080]);
      const top = game.sections.at(-1).y1;
      const world = new World({ left: -SCREEN.w / 2, right: SCREEN.w / 2, top });
      const pick = list => list[(rand() * list.length) | 0];
      const ledges = [
        ['gym-green-match-rail', 1], ['gym-navy-rounded-rail', 1.1], ['gym-coral-ledge-rail', 1.2], ['gym-cream-stepped-rail', 1],
        ['blue-match-rail', .8], ['gym-yellow-bar-jug', 1.1], ['gym-orange-bucket-jug', 1.2], ['gym-plum-trapezoid-volume', .6],
        ['gym-cream-triangle-volume', .55], ['gym-gray-oval-sloper', 1], ['trail-cairn', .9], ['backpack-jug', .7]
      ];
      const g = () => tune.gravity.value, vmax = tune.jumpMax.value * .93, V = tune.jumpX.value;
      // Horizontal distance range that a jump can cover while landing `dy` higher (descending onto it).
      function dxRange(dy) {
        const G = g();
        const disc = vmax * vmax - 2 * G * dy;
        if (disc < 0) return null;
        const tMin = Math.sqrt(Math.max(0, 2 * dy / G)), tMax = (vmax + Math.sqrt(disc)) / G;
        return [V * tMin, V * tMax];
      }

      let cur = { x: -120, top: 0, half: 140 };
      const placed = [];
      let side = 1;
      const add = (id, scale, x, topY, o = {}) => {
        const a = Lab.asset(id), b = Lab.field(a).box;
        const y = topY - b.y0 * scale;
        const prop = world.add(new Prop(id, x, y, { scale, solid: true, ...o }));
        placed.push(prop);
        const bx = prop.box();
        cur = { x: (bx.x0 + bx.x1) / 2, top: bx.y0, half: (bx.x1 - bx.x0) / 2, prop };
        return prop;
      };
      const next = (id, scale, o = {}) => {
        const a = Lab.asset(id), b = Lab.field(a).box;
        let half = (b.x1 - b.x0) * scale / 2;
        for (let attempt = 0; attempt < 32; attempt++) {
          if (attempt && attempt % 8 === 0) { scale *= .85; half = (b.x1 - b.x0) * scale / 2; }   // big pieces shrink until they fit
          const d = clamp(-cur.top / -top, 0, 1);
          const dy = 70 + rand() * (70 + 60 * d);
          const range = dxRange(dy);
          if (!range) continue;
          // centre-to-centre distance: take-off from the near edge, land past the target's near edge
          const reach = range[0] + rand() * (range[1] - range[0]) * (.55 + .3 * d);
          let dx = side * (reach + Math.min(cur.half, half) * .5);
          let x = cur.x + dx;
          if (x - half < world.left + 8 || x + half > world.right - 8) { side = -side; dx = side * (reach + Math.min(cur.half, half) * .5); x = cur.x + dx; }
          if (x - half < world.left + 4 || x + half > world.right - 4) continue;
          // no overlaps, and room to stand (70 units) above every top
          const topY = cur.top - dy;
          const cx = (b.x0 + b.x1) / 2 * scale;   // pivot isn't always the box centre
          const bx = { x0: x - half, x1: x + half, y0: topY, y1: topY + (b.y1 - b.y0) * scale };
          x -= cx;
          if (placed.some(q => { const e = q.box(); return bx.x0 < e.x1 + 16 && bx.x1 > e.x0 - 16 && bx.y0 < e.y1 + 8 && bx.y1 > e.y0 - 72; })) { side = -side; continue; }
          if (rand() < .55) side = -side;
          return add(id, scale, x, cur.top - dy, o);
        }
        // fallback: a short hop straight up and across
        side = -side;
        return add(id, scale, clamp(cur.x + side * 150, world.left + half + 6, world.right - half - 6), cur.top - 90, o);
      };

      add('canoe-launch-dock', .5, -150, -40);
      game.sections.forEach(s => {
        const extras = [...(s.extra || [])];
        let landmark = s.landmark;
        while (cur.top > s.y1 + 90) {
          if (landmark && cur.top < (s.y0 + s.y1) / 2 + 120) {
            const a = Lab.asset(landmark);
            const scale = Math.min(.55, 260 / a.worldSize[0], 240 / a.worldSize[1]);
            next(landmark, scale, { project: s.project, tag: s.key === 'summit' ? 'finish' : null });
            landmark = null;
            if (s.key === 'summit') { finishProp = cur.prop; break; }
            continue;
          }
          if (extras.length && rand() < .35) {
            const [id, project] = extras.shift();
            const a = Lab.asset(id);
            next(id, Math.min(1.2, 100 / Math.max(...a.worldSize)), { project });
            continue;
          }
          const [id, scale] = pick(ledges);
          next(id, scale * (.9 + rand() * .25));
        }
        for (const [id, project] of extras) next(id, Math.min(1.2, 100 / Math.max(...Lab.asset(id).worldSize)), { project });
        if (landmark) {
          next(landmark, Math.min(.55, 260 / Lab.asset(landmark).worldSize[0]), { project: s.project, tag: s.key === 'summit' ? 'finish' : null });
          if (s.key === 'summit') finishProp = cur.prop;
        }
      });
      if (!finishProp) finishProp = cur.prop;
      spawns = game.sections.map(s => placed.find(q => q.box().y0 < s.y0 - 10) || placed[0]);
      return world;
    },

    reset() {
      Object.assign(p, { x: -170, y: -60, vx: 0, vy: 0, grounded: false, charge: -1, face: 1, stun: 0, peak: -60, sliding: false });
    },

    teleport(lab, i) {
      const q = spawns[i], b = q.box();
      const x = (b.x0 + b.x1) / 2, t = q.topAt(x);
      Object.assign(p, { x, y: (isNaN(t) ? b.y0 : t) - 4, vx: 0, vy: 0, grounded: false, charge: -1, stun: 0 });
      p.peak = p.y;
    },

    state: { p },
    focus: () => ({ x: p.x, y: p.y - 20 }),

    step(lab, dt) {
      const t = k => tune[k].value;
      const left = lab.down('ArrowLeft') || lab.down('KeyA');
      const right = lab.down('ArrowRight') || lab.down('KeyD');
      const jump = lab.down('Space') || lab.down('ArrowUp') || lab.down('KeyW') || lab.down('Mouse0');
      const dir = (right ? 1 : 0) - (left ? 1 : 0);
      if (p.stun > 0) p.stun -= dt;

      if (p.grounded && p.stun <= 0) {
        if (jump) {
          if (p.charge < 0) p.charge = 0;
          p.charge = Math.min(t('chargeTime'), p.charge + dt);
          p.vx = 0;
          if (dir) p.face = dir;
          if (p.charge >= t('chargeTime')) release(dir);   // Jump King auto-jumps at full charge
        } else if (p.charge >= 0) {
          release(dir);
        } else {
          p.vx = dir * t('walk');
          if (dir) p.face = dir;
        }
      } else if (p.grounded) p.vx = 0;

      function release(d) {
        const k = p.charge / t('chargeTime');
        p.vy = -(t('jumpMin') + (t('jumpMax') - t('jumpMin')) * k);
        p.vx = d * t('jumpX');
        p.grounded = false;
        p.charge = -1;
        p.peak = p.y;
        p.squash = -.25;
      }

      p.vy += t('gravity') * dt;
      const preVx = p.vx, preVy = p.vy;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (!p.grounded) p.peak = Math.min(p.peak, p.y);

      let ground = null, wall = null, ceiling = null, slope = null;
      for (const off of [C1, C2]) {
        const pos = { x: p.x, y: p.y - off }, v = { x: p.vx, y: p.vy };
        const c = lab.world.collide(pos, v, R, dt, { friction: 0 });
        if (!c) continue;
        p.x = pos.x; p.y = pos.y + off;
        if (c.ny < -.72) ground = c;
        else if (c.ny > .6) ceiling = c;
        else if (Math.abs(c.nx) > .8) wall = c;
        else if (c.ny < 0) slope = c;
        else wall = c;
        p.vx = v.x; p.vy = v.y;
      }
      const wasGrounded = p.grounded;
      p.sliding = false;
      if (ground && p.vy >= -1) {
        if (!wasGrounded) {
          const fell = p.y - p.peak;
          if (fell > t('splat')) { p.stun = .55; lab.puff(p.x, p.y - 4, true); lab.flash('splat', 'small'); }
          else lab.puff(p.x, p.y - 2);
          p.squash = .3;
        }
        p.grounded = true;
        p.vy = 0;
        if (p.charge < 0 && p.stun <= 0) p.vx = dir * t('walk'); else p.vx = 0;
      } else {
        // walked off an edge?
        if (wasGrounded && !ground) {
          const d = lab.world.sdf(p.x, p.y + 3 - C1);
          if (d > R + 1.5) { p.grounded = false; p.peak = p.y; p.charge = -1; }
          else { p.vy = 0; p.y += 0; }
        }
        if (!p.grounded) {
          if (wall) {
            const nx = wall.nx;
            if (Math.sign(preVx) === -Math.sign(nx) && Math.abs(preVx) > 1) {
              p.vx = -preVx * t('wallBounce');
              p.vy = preVy * .95;
            }
          }
          if (ceiling && preVy < 0) p.vy = Math.max(p.vy, 40);
          if (slope) {
            // slide down the slope, keeping the tangential speed and adding gravity along it
            p.sliding = true;
            const tx = -slope.ny, ty = slope.nx;  // tangent
            const along = p.vx * tx + p.vy * ty;
            p.vx = tx * along; p.vy = ty * along;
          }
        }
      }
      p.squash *= Math.exp(-10 * dt);
      if (finishProp && p.grounded && Math.abs(p.x - finishProp.x) < finishProp.w / 2 && p.y < finishProp.box().y0 + 40) lab.finish();
      lab.report(p.y, p.grounded);
    },

    render(ctx) {
      const crouch = p.charge >= 0 ? .2 + .25 * (p.charge / tune.chargeTime.value) : 0;
      const sy = (1 - crouch + (p.squash < 0 ? -p.squash : -p.squash * .5)) * SIZE;
      const sx = (1 + crouch * .4 + p.squash * .3) * SIZE;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(sx, sy);
      const air = !p.grounded;
      const flat = p.stun > 0;
      if (flat) {
        // splat: lying face-down on the ledge
        ctx.rotate(p.face * Math.PI / 2 * .95);
        ctx.translate(0, -14);
      }
      const reach = air ? -1 : 0;
      Lab.drawClimber(ctx, {
        hip: { x: 0, y: -46 + crouch * 30 }, chest: { x: p.face * (air ? 3 : 1), y: -72 + crouch * 36 },
        hands: air
          ? [{ x: -30, y: -112 + reach }, { x: 30, y: -112 }]
          : [{ x: -26 - crouch * 8, y: -42 + crouch * 20 }, { x: 26 + crouch * 8, y: -42 + crouch * 20 }],
        feet: air ? [{ x: -14, y: -6 }, { x: 14, y: -10 }] : [{ x: -12, y: 0 }, { x: 12, y: 0 }],
        active: -1, closed: [false, false]
      });
      ctx.restore();
      if (p.charge >= 0) {
        const k = p.charge / tune.chargeTime.value;
        ctx.fillStyle = '#20242099'; ctx.fillRect(p.x - 18, p.y - 80, 36, 6);
        ctx.fillStyle = k > .98 ? '#ff6b5b' : '#e0f68a'; ctx.fillRect(p.x - 18, p.y - 80, 36 * k, 6);
      }
    }
  };

  Lab.start(game).catch(err => { console.error(err); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${err.stack}</pre>`); });
})();
