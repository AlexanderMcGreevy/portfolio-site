/* TETHER — grappling rope.
   Click to fire a hook at the cursor. It bites rock and clinks off ice. Hold the button to stay on.
   W/S or the wheel reel the rope in and out, A/D pump the swing. Let go at the top of the arc to fly.
   The rope wraps around corners. The cliffs are ice, so the only way up is boulder to boulder. */
(() => {
  'use strict';
  const { clamp, rng, shapes } = Wall;

  const tune = {
    gravity: { label: 'gravity', value: 1500, min: 600, max: 3000, step: 10 },
    hookSpeed: { label: 'hook speed', value: 2800, min: 800, max: 6000, step: 50 },
    rope: { label: 'max rope', value: 400, min: 150, max: 800, step: 5 },
    reel: { label: 'reel speed', value: 360, min: 80, max: 900, step: 5 },
    swing: { label: 'swing force', value: 950, min: 0, max: 3000, step: 10 },
    air: { label: 'air control', value: 260, min: 0, max: 1500, step: 10 },
    roll: { label: 'roll accel', value: 900, min: 0, max: 3000, step: 10 }
  };

  const R = 15;
  const P = { x: 0, y: -R, vx: 0, vy: 0, squash: 0, ground: null };
  const hook = { state: 'none', x: 0, y: 0, vx: 0, vy: 0, anchors: [], len: 0 };
  let rests = [], flag = null, prevFire = false, blink = 0;

  const game = {
    title: 'Tether', accent: '#ffd36b', width: 1000, top: -7000, viewH: 700, viewW: 860, camLift: 110,
    pitch: 'A pebble with a grappling hook. Fire at boulders, swing, let go at the top of the arc. Ice won\'t take a hook, and nothing stops a fall.',
    controls: [['Click / Space', 'fire the hook at the cursor, hold to stay on'], ['Release', 'let go'], ['W / S · wheel', 'reel in and out'], ['A / D', 'pump the swing · roll on the ground']],
    tune,
    touch: [{ code: 'KeyA', label: '◀', side: 'left' }, { code: 'KeyD', label: '▶', side: 'left' }, { code: 'KeyW', label: '▲', side: 'right' }, { code: 'KeyS', label: '▼', side: 'right' }],
    sections: [0, -900, -1900, -2900, -3900, -4900, -5950],

    build(L) {
      const r = rng(2026);
      // ice cliffs on both sides
      L.ice(shapes.cliff(-1, -500, 0, this.top - 300, 5, 30));
      L.ice(shapes.cliff(1, 500, 0, this.top - 300, 6, 30));
      L.rock(shapes.rect(-900, 0, 1800, 400, 0));
      L.rock(shapes.blob(-300, -8, 120, 40, 3));
      rests.push({ x: -120, y: -R });
      L.hint(-200, -110, 'click a boulder and hold\nW reels you up');

      // Boulders zig-zag up the shaft. Each one is within hook range of the spot under the last, so
      // hook-and-reel always works; swinging and letting go is the fast (and risky) way up.
      // Later sections add ice-capped boulders (hook the rock underneath, but you can't stand on top),
      // icy decoys off the route, and bounce pads.
      const plan = [
        { y: -900, side: 1, rise: [150, 210], size: 58, cap: 0, decoy: 0, pads: 0 },
        { y: -1900, side: -1, rise: [170, 230], size: 50, cap: .2, decoy: .25, pads: 0 },
        { y: -2900, side: 1, rise: [185, 245], size: 44, cap: .3, decoy: .3, pads: .2 },
        { y: -3900, side: -1, rise: [195, 255], size: 38, cap: .35, decoy: .35, pads: .2 },
        { y: -4900, side: 1, rise: [205, 265], size: 33, cap: .45, decoy: .4, pads: .2 },
        { y: -5950, side: -1, rise: [215, 275], size: 29, cap: .5, decoy: .45, pads: .1 }
      ];
      const rr = ([lo, hi]) => lo + r() * (hi - lo);
      let px = -120, py = -20, dir = 1, fresh = false;
      const route = [];          // the hanging spot under the last hold
      plan.forEach((p, si) => {
        while (py - p.rise[1] > p.y + 60) {
          const rise = rr(p.rise), size = p.size * (.85 + r() * .4);
          if (py - p.y < 650) dir = Math.sign(p.side * 20 - px) || p.side;   // drift toward the open end of the next rest ledge
          let dx = dir * (70 + r() * 170);
          if (px + dx > 350 || px + dx < -350) { dir = -dir; dx = -dx; }
          if (r() < .5 && py - p.y >= 650 && !fresh) dir = -dir;
          fresh = false;
          const x = clamp(px + dx, -360, 360), y = py - rise;
          const seed = si * 1000 + (y | 0);
          L.rock(shapes.blob(x, y, size * 1.2, size * .8, seed, .22));
          if (r() < p.cap) L.ice(shapes.blob(x, y - size * .55, size * 1.35, size * .42, seed + 1, .12));
          route.push({ x, y, size, hx: px, hy: py, decoy: r() < p.decoy, seed });
          if (r() < p.pads) L.bounce(shapes.rect(x - 40 + dir * 140, y + 120, 80, 18, 9));
          px = x; py = y + size * .8 + 28;
        }
        // the rest ledge, jutting out from a cliff, within reach of the last boulder
        const lx = p.side * 250;
        L.rock(shapes.slab(lx - 150, p.y, 300, 34, si + 3));
        L.rock(shapes.blob(lx + p.side * 120, p.y + 40, 70, 50, si + 40));
        const projects = Wall.SECTIONS[si + 1].projects;
        projects.forEach((id, k) => L.sign(projects.length > 1 ? lx - 95 + k * 190 / (projects.length - 1) : lx, p.y, id));
        rests.push({ x: lx, y: p.y - R - 2 });
        px = p.side * 60; py = p.y - 20;
        dir = -p.side; fresh = true;   // the first boulder after a ledge sits out in the open, not behind it
      });
      // Icy decoys go in afterwards, wherever they don't block the line from one hold to the next.
      const segDist = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); };
      route.forEach((b, i) => {
        if (!b.decoy) return;
        for (let k = 0; k < 8; k++) {
          const ix = clamp(b.x + (r() < .5 ? -1 : 1) * (150 + r() * 140), -380, 380), iy = b.y - 40 - r() * 120;
          const lines = route.slice(Math.max(0, i - 1), i + 3).map(n => [{ x: n.hx, y: n.hy }, n]);
          if (lines.some(([a, c]) => segDist(ix, iy, a, c) < b.size * 1.4 + 30)) continue;
          if (route.some(n => Math.hypot(n.x - ix, n.y - iy) < n.size * 2.4)) continue;
          L.ice(shapes.blob(ix, iy, b.size * 1.1, b.size * .75, b.seed + 2, .2));
          break;
        }
      });
      // summit: three small holds and the flag ledge
      const top = this.top + 260;
      [[180, -6180], [-60, -6390], [120, -6580]].forEach(([x, y], k) => L.rock(shapes.blob(x, y, 38, 26, 900 + k, .2)));
      L.rock(shapes.slab(-140, top, 260, 40, 99));
      L.rock(shapes.blob(-10, top + 70, 90, 60, 77));
      flag = { x: 40, y: top };
      rests.push({ x: -40, y: top - R - 2 });
    },

    reset() {
      Object.assign(P, { x: -120, y: -R - 1, vx: 0, vy: 0, squash: 0 });
      hook.state = 'none'; hook.anchors = [];
    },
    teleport(g, i) {
      const s = rests[Math.min(i, rests.length - 1)];
      Object.assign(P, { x: s.x, y: s.y, vx: 0, vy: 0 });
      hook.state = 'none'; hook.anchors = [];
    },
    focus: () => ({ x: P.x, y: P.y, vx: P.vx, vy: P.vy }),
    state: { P, hook },
    // The whole moving state is saved, mid-air included, so closing the tab never saves you from a fall.
    save: () => ({ P: { x: P.x, y: P.y, vx: P.vx, vy: P.vy }, hook: { ...hook, anchors: hook.anchors.map(a => ({ ...a })) } }),
    load(g, s) { Object.assign(P, s.P); Object.assign(hook, s.hook); prevFire = hook.state !== 'none'; },

    step(g, dt) {
      const t = k => tune[k].value, T = g.terrain;
      const fire = g.down('Mouse0') || g.down('Space');
      const left = g.down('KeyA') || g.down('ArrowLeft'), right = g.down('KeyD') || g.down('ArrowRight');
      const reelIn = g.down('KeyW') || g.down('ArrowUp') || g.mouse.wheel < 0, reelOut = g.down('KeyS') || g.down('ArrowDown') || g.mouse.wheel > 0;
      const dir = (right ? 1 : 0) - (left ? 1 : 0);

      // fire / release
      if (fire && !prevFire && hook.state === 'none') {
        const dx = g.mouse.wx - P.x, dy = g.mouse.wy - P.y, l = Math.hypot(dx, dy) || 1;
        Object.assign(hook, { state: 'flying', x: P.x, y: P.y, vx: dx / l * t('hookSpeed'), vy: dy / l * t('hookSpeed'), anchors: [] });
        g.sfx.play('fire');
      }
      if (!fire && hook.state !== 'none') {
        if (hook.state === 'attached') g.sfx.play('whoosh', Math.min(1, Math.hypot(P.vx, P.vy) / 900));
        hook.state = 'none'; hook.anchors = [];
      }
      prevFire = fire;

      if (hook.state === 'flying') {
        const nx = hook.x + hook.vx * dt, ny = hook.y + hook.vy * dt;
        const hit = T.raycast(hook.x, hook.y, nx, ny);
        if (hit) {
          if (Wall.MATERIALS[hit.mat].grip) {
            hook.state = 'attached';
            hook.anchors = [{ x: hit.x + hit.nx * 1.5, y: hit.y + hit.ny * 1.5 }];
            hook.len = Math.min(t('rope'), Math.hypot(P.x - hit.x, P.y - hit.y));
            g.sfx.play('attach');
            g.burst(hit.x, hit.y, { n: 6, angle: Math.atan2(hit.ny, hit.nx), spread: 1.6, speed: 140, color: '#e9dcc4', size: 2.5, life: .3 });
          } else {
            hook.state = 'retract';
            g.sfx.play(hit.mat === 'bounce' ? 'bonk' : 'clink');
            g.burst(hit.x, hit.y, { n: 8, angle: Math.atan2(hit.ny, hit.nx), spread: 1.4, speed: 260, color: '#e8f8ff', size: 2, life: .25 });
            hook.x = hit.x; hook.y = hit.y;
          }
        } else {
          hook.x = nx; hook.y = ny;
          if (Math.hypot(hook.x - P.x, hook.y - P.y) > t('rope')) hook.state = 'retract';
        }
      }
      if (hook.state === 'retract') {
        const dx = P.x - hook.x, dy = P.y - hook.y, l = Math.hypot(dx, dy);
        const sp = t('hookSpeed') * 1.4 * dt;
        if (l < sp + 4) { hook.state = fire ? 'spent' : 'none'; }
        else { hook.x += dx / l * sp; hook.y += dy / l * sp; }
      }
      if (hook.state === 'spent' && !fire) hook.state = 'none';

      // forces
      P.vy += t('gravity') * dt;
      const attached = hook.state === 'attached';
      if (attached) {
        const a = hook.anchors.at(-1);
        const dx = P.x - a.x, dy = P.y - a.y, l = Math.hypot(dx, dy) || 1;
        const tx = -dy / l, ty = dx / l;
        // A/D pushes along the tangent toward that side
        const s = tx > 0 ? 1 : -1;
        P.vx += tx * s * dir * t('swing') * dt; P.vy += ty * s * dir * t('swing') * dt;
        if (reelIn) hook.len = Math.max(this.fixedLen() + 24, hook.len - t('reel') * dt * (g.mouse.wheel ? 6 : 1));
        if (reelOut) hook.len = Math.min(t('rope') * 1.25, hook.len + t('reel') * dt * (g.mouse.wheel ? 6 : 1));
        if ((reelIn || reelOut) && Math.random() < dt * 25) g.sfx.play('tick');
      } else if (!P.ground) {
        P.vx += dir * t('air') * dt;
      }
      P.vx *= Math.exp(-.08 * dt); P.vy *= Math.exp(-.08 * dt);
      const sp = Math.hypot(P.vx, P.vy);
      if (sp > 2200) { P.vx *= 2200 / sp; P.vy *= 2200 / sp; }
      P.x += P.vx * dt; P.y += P.vy * dt;

      if (attached) {
        // wrap the rope around corners
        const a = hook.anchors.at(-1);
        const hit = T.raycast(P.x, P.y, a.x + (P.x - a.x) * .004, a.y + (P.y - a.y) * .004);
        if (hit && Math.hypot(hit.x - a.x, hit.y - a.y) > 3 && hook.anchors.length < 12) {
          const fixed = this.fixedLen();
          hook.anchors.push({ x: hit.x + hit.nx * 2, y: hit.y + hit.ny * 2 });
          if (fixed + 1 > hook.len) hook.len = fixed + 1;
        } else if (hook.anchors.length > 1) {
          const b = hook.anchors.at(-2);
          if (!T.raycast(P.x, P.y, b.x + (P.x - b.x) * .01, b.y + (P.y - b.y) * .01)) hook.anchors.pop();
        }
        // inelastic rope
        const p = hook.anchors.at(-1), rem = Math.max(6, hook.len - this.fixedLen());
        const dx = P.x - p.x, dy = P.y - p.y, l = Math.hypot(dx, dy);
        if (l > rem) {
          const nx = dx / l, ny = dy / l;
          P.x = p.x + nx * rem; P.y = p.y + ny * rem;
          const vn = P.vx * nx + P.vy * ny;
          if (vn > 0) { P.vx -= nx * vn; P.vy -= ny * vn; }
        }
      }

      // terrain
      const pre = Math.hypot(P.vx, P.vy);
      const c = T.collide(P, R);
      P.ground = c && c.ny < -.55 ? c : null;
      if (c) {
        if (c.mat === 'bounce' && c.impact > 120) { g.sfx.play('boing', 1); g.burst(c.x, c.y, { n: 12, angle: Math.atan2(c.ny, c.nx), spread: 1.6, speed: 260, color: '#ffb3a6' }); P.squash = .35; }
        else if (c.impact > 260) {
          const k = clamp(c.impact / 1400, .15, 1);
          g.sfx.play('land', k); g.dust(c.x, c.y, c.nx, c.ny, k); P.squash = .12 + k * .3;
          if (c.impact > 900) g.shake(4 + k * 8);
        }
      }
      if (P.ground) {
        const m = Wall.MATERIALS[P.ground.mat];
        if (dir) P.vx += dir * t('roll') * dt * (m.grip ? 1 : .15);
        else if (m.grip) P.vx *= Math.exp(-4 * dt);
      }
      P.squash *= Math.exp(-dt * 12);
      blink = (g.time % 4 < .12);
      if (flag && Math.hypot(P.x - flag.x, P.y - (flag.y - 30)) < 70) g.win();
      g.report(P.y, !!P.ground || attached);
      void pre;
    },
    fixedLen() {
      let s = 0;
      for (let i = 1; i < hook.anchors.length; i++) s += Math.hypot(hook.anchors[i].x - hook.anchors[i - 1].x, hook.anchors[i].y - hook.anchors[i - 1].y);
      return s;
    },

    drawBack(ctx, g) {
      if (!flag) return;
      ctx.fillStyle = '#3b2a1f'; ctx.fillRect(flag.x - 2, flag.y - 90, 4, 90);
      const w = Math.sin(g.time * 5) * 6;
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath(); ctx.moveTo(flag.x + 2, flag.y - 90); ctx.quadraticCurveTo(flag.x + 30, flag.y - 84 + w, flag.x + 58, flag.y - 76 + w * .5); ctx.lineTo(flag.x + 2, flag.y - 60); ctx.closePath(); ctx.fill();
    },

    draw(ctx, g) {
      // rope
      if (hook.state !== 'none' && hook.state !== 'spent') {
        const pts = hook.state === 'attached' ? [...hook.anchors.map(a => [a.x, a.y]).reverse()] : [[hook.x, hook.y]];
        // draw from the hook down through the wrap points to the pebble
        const chain = hook.state === 'attached' ? [...hook.anchors].map(a => [a.x, a.y]) : pts;
        chain.push([P.x, P.y]);
        const slack = hook.state === 'attached' ? Math.max(0, hook.len - this.fixedLen() - Math.hypot(P.x - hook.anchors.at(-1).x, P.y - hook.anchors.at(-1).y)) : 0;
        ctx.lineCap = 'round';
        for (const [w, col] of [[5, '#2a1f17'], [2.6, '#e6c27a']]) {
          ctx.strokeStyle = col; ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(chain[0][0], chain[0][1]);
          for (let i = 1; i < chain.length; i++) {
            const [ax, ay] = chain[i - 1], [bx, by] = chain[i];
            if (i === chain.length - 1 && slack > 2) ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + Math.min(80, slack * .6), bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.stroke();
        }
        const hx = hook.state === 'attached' ? hook.anchors[0].x : hook.x, hy = hook.state === 'attached' ? hook.anchors[0].y : hook.y;
        ctx.fillStyle = '#d9dde3'; ctx.strokeStyle = '#2a1f17'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(hx, hy, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      const look = Math.atan2(g.mouse.wy - P.y, g.mouse.wx - P.x);
      const tilt = clamp(P.vx * .0007, -.35, .35);
      g.drawPebble(ctx, P.x, P.y, R, { squash: P.squash, angle: look, tilt, blink, mouth: Math.hypot(P.vx, P.vy) > 900 ? 'o' : '' });
    },

    drawFront(ctx, g) {
      // reticle
      const mx = g.mouse.wx, my = g.mouse.wy;
      const far = Math.hypot(mx - P.x, my - P.y) > tune.rope.value;
      // where a shot would land right now: a gold dot on rock, a blue cross on ice
      if (hook.state === 'none') {
        const l = Math.hypot(mx - P.x, my - P.y) || 1, reach = tune.rope.value;
        const hit = g.terrain.raycast(P.x, P.y, P.x + (mx - P.x) / l * reach, P.y + (my - P.y) / l * reach);
        ctx.save(); ctx.setLineDash([3, 9]); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(hit ? hit.x : P.x + (mx - P.x) / l * reach, hit ? hit.y : P.y + (my - P.y) / l * reach); ctx.stroke(); ctx.restore();
        if (hit && Wall.MATERIALS[hit.mat].grip) {
          ctx.fillStyle = '#ffd36b'; ctx.strokeStyle = '#2a1f17'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(hit.x, hit.y, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else if (hit) {
          ctx.strokeStyle = '#d8f2ff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(hit.x - 6, hit.y - 6); ctx.lineTo(hit.x + 6, hit.y + 6); ctx.moveTo(hit.x + 6, hit.y - 6); ctx.lineTo(hit.x - 6, hit.y + 6); ctx.stroke();
        }
      }
      ctx.strokeStyle = far ? 'rgba(255,255,255,.35)' : 'rgba(255,211,107,.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx - 14, my); ctx.lineTo(mx - 5, my); ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 14, my);
      ctx.moveTo(mx, my - 14); ctx.lineTo(mx, my - 5); ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 14); ctx.stroke();
    }
  };

  Wall.start(game);
})();
