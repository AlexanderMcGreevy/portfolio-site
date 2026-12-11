/* CHALK — a sticky pebble you flick.
   Drag back and release to fling (slingshot). You stick to rock walls and floors, but not to ceilings,
   because you're too heavy to hang upside down. Ice won't hold you, and bounce pads are springy.
   There's no air control, and you only see the first instant of your flight path. */
(() => {
  'use strict';
  const { clamp, rng, shapes } = Wall;

  const tune = {
    gravity: { label: 'gravity', value: 1500, min: 600, max: 3000, step: 10 },
    minPower: { label: 'min fling', value: 180, min: 0, max: 600, step: 5 },
    maxPower: { label: 'max fling', value: 1150, min: 500, max: 2500, step: 10 },
    pull: { label: 'pull for full (px)', value: 170, min: 60, max: 400, step: 5 },
    preview: { label: 'preview (s)', value: .16, min: 0, max: 1, step: .01 },
    ceiling: { label: 'stick limit (ceiling)', value: .3, min: -1, max: 1, step: .05 }
  };

  const R = 15;
  const P = { x: 0, y: -R, vx: 0, vy: 0, stuck: null, squash: 0, spin: 0, rot: 0, aim: null, kbAngle: -Math.PI / 2, kbPower: 0 };
  let rests = [], flag = null;

  const game = {
    title: 'Chalk', accent: '#9fe3ff', width: 1000, top: -6900, viewH: 720, viewW: 880, camLift: 100, lookahead: .1,
    pitch: 'A chalky pebble that sticks to rock. Pull back, let go, and stick the landing. Ice and ceilings won\'t hold you.',
    controls: [['Drag & release', 'pull back like a slingshot to fling'], ['A / D + hold Space', 'keyboard aim, release to fling'], ['Right click', 'cancel the throw']],
    tune,
    sections: [0, -900, -1900, -2900, -3900, -4900, -5900],

    build(L) {
      const r = rng(77);
      L.ice(shapes.cliff(-1, -500, 0, this.top - 300, 15, 34));
      L.ice(shapes.cliff(1, 500, 0, this.top - 300, 16, 34));
      L.rock(shapes.rect(-900, 0, 1800, 400, 0));
      rests.push({ x: 0, y: -R - 1 });
      L.hint(-230, -90, 'drag back, let go\nsticks to rock, not ice');

      const plan = [
        { y: -900, side: -1, rise: 150, kinds: ['rock', 'ledge', 'rock', 'pillar'] },
        { y: -1900, side: 1, rise: 175, kinds: ['rock', 'icecap', 'pillar', 'ledge'] },
        { y: -2900, side: -1, rise: 195, kinds: ['icecap', 'pillar', 'rock', 'chip'] },
        { y: -3900, side: 1, rise: 210, kinds: ['icecap', 'chip', 'pillar', 'pad'] },
        { y: -4900, side: -1, rise: 225, kinds: ['chip', 'icecap', 'pillar', 'chip', 'pad'] },
        { y: -5900, side: 1, rise: 235, kinds: ['chip', 'chip', 'icecap', 'pillar'] }
      ];
      let prevY = 0, x = 0, dir = 1;
      plan.forEach((p, si) => {
        let y = prevY - p.rise;
        let k = 0, last = null;
        while (y > p.y + 150) {
          x = clamp(x + dir * (90 + r() * 190), -340, 340);
          if (Math.abs(x) > 300 || r() < .5) dir = -dir;
          const kind = p.kinds[k++ % p.kinds.length];
          const seed = (si + 1) * 1000 + k;
          if (kind === 'rock') L.rock(shapes.blob(x, y, 70 + r() * 30, 40 + r() * 16, seed, .2));
          else if (kind === 'ledge') L.rock(shapes.slab(x - 70, y - 14, 140, 28, seed));
          else if (kind === 'pillar') L.rock(shapes.slab(x - 20, y - 60, 40, 140, seed, 12));
          else if (kind === 'chip') L.rock(shapes.blob(x, y, 26, 20, seed, .25, 9));
          else if (kind === 'icecap') {
            L.rock(shapes.blob(x, y + 12, 64, 42, seed, .18));
            L.ice(shapes.blob(x, y - 22, 76, 26, seed + 3, .1, 12));
          } else if (kind === 'pad') {
            L.bounce(shapes.rect(x - 45, y + 40, 90, 20, 10));
            L.rock(shapes.blob(x + dir * 60, y - 180, 30, 22, seed, .2));
          }
          last = { x, y };
          y -= p.rise * (.8 + r() * .35);
        }
        const lx = p.side * 240;
        // If the last hold leaves a tall gap to the rest ledge, add a plain rock between them, so the
        // ledge never depends on flinging out from under an ice cap.
        if (last && last.y - p.y > 230) L.rock(shapes.blob((last.x + lx) / 2, (last.y + p.y) / 2 + 30, 58, 34, (si + 1) * 1000 + 99, .2));
        L.rock(shapes.slab(lx - 140, p.y, 280, 32, si + 5));
        L.ice(shapes.rect(lx - 140 - 8, p.y + 30, 296, 26, 10));
        const projects = Wall.SECTIONS[si + 1].projects;
        projects.forEach((id, k2) => L.sign(projects.length > 1 ? lx - 90 + k2 * 180 / (projects.length - 1) : lx, p.y, id));
        rests.push({ x: lx, y: p.y - R - 1 });
        prevY = p.y; x = lx;
      });
      // summit: a narrow spire with a flag
      L.rock(shapes.blob(-150, -6150, 30, 22, 501, .2));
      L.rock(shapes.blob(120, -6340, 28, 20, 502, .2));
      L.ice(shapes.blob(-40, -6480, 70, 24, 503, .1));
      const top = this.top + 300;
      L.rock(shapes.slab(10, top, 120, 30, 98));
      flag = { x: 70, y: top };
      rests.push({ x: 60, y: top - R - 1 });
    },

    reset() { Object.assign(P, { x: 0, y: -R - 1, vx: 0, vy: 0, stuck: { nx: 0, ny: -1, mat: 'rock' }, aim: null, kbPower: 0 }); },
    teleport(g, i) { const s = rests[Math.min(i, rests.length - 1)]; Object.assign(P, { x: s.x, y: s.y, vx: 0, vy: 0, stuck: { nx: 0, ny: -1, mat: 'rock' }, aim: null }); },
    focus: () => ({ x: P.x, y: P.y, vx: P.vx, vy: P.vy }),
    state: { P },
    save: () => ({ x: P.x, y: P.y, vx: P.vx, vy: P.vy, stuck: P.stuck, rest: P.rest || 0, spin: P.spin, rot: P.rot }),
    load(g, s) { Object.assign(P, s, { aim: null, kbAim: false, kbPower: 0, leftAt: -1 }); },

    canThrow() { return !!P.stuck || (P.rest > .25); },

    step(g, dt) {
      const t = k => tune[k].value, T = g.terrain;
      // ---- aiming (mouse/touch drag)
      // you can start lining up the next throw mid-air; it only fires if you've landed by the time you let go
      if (g.hit('Mouse0')) P.aim = { sx: g.mouse.x, sy: g.mouse.y };
      if (P.aim && g.hit('Mouse2')) { P.aim = null; g.sfx.play('tick'); }
      let launch = null;
      if (P.aim) {
        const dx = P.aim.sx - g.mouse.x, dy = P.aim.sy - g.mouse.y;
        const l = Math.hypot(dx, dy), k = clamp(l / t('pull'), 0, 1);
        P.aimVec = { x: dx / (l || 1), y: dy / (l || 1), k };
        if (!g.down('Mouse0')) {
          if (k > .06 && this.canThrow()) launch = P.aimVec;
          P.aim = null;
        }
      }
      // ---- keyboard aiming
      const left = g.down('KeyA') || g.down('ArrowLeft'), right = g.down('KeyD') || g.down('ArrowRight');
      P.kbAngle += ((right ? 1 : 0) - (left ? 1 : 0)) * 2.2 * dt;
      P.kbAngle = clamp(P.kbAngle, -Math.PI + .05, -.05);
      if (g.down('Space')) { P.kbPower = Math.min(1, P.kbPower + dt / .9); P.kbAim = true; }
      else if (P.kbAim) {
        if (P.kbPower > .06 && this.canThrow()) launch = { x: Math.cos(P.kbAngle), y: Math.sin(P.kbAngle), k: P.kbPower };
        P.kbAim = false; P.kbPower = 0;
      }
      if (launch) {
        const sp = t('minPower') + (t('maxPower') - t('minPower')) * launch.k;
        P.vx = launch.x * sp; P.vy = launch.y * sp;
        if (P.stuck) { P.x += P.stuck.nx * 2; P.y += P.stuck.ny * 2; }
        P.stuck = null; P.rest = 0; P.squash = -.3; P.spin = (launch.x) * 14;
        P.leftAt = g.time;
        g.sfx.play('jump', .8 + launch.k * .6);
        g.burst(P.x, P.y, { n: 8, color: 'rgba(255,255,255,.85)', speed: 120, size: 3, life: .4, gravity: 100 });
      }

      if (P.stuck) { P.vx = P.vy = 0; P.squash *= Math.exp(-dt * 10); g.report(P.y, true); return; }

      P.vy += t('gravity') * dt;
      P.vx *= Math.exp(-.05 * dt); P.vy *= Math.exp(-.05 * dt);
      P.x += P.vx * dt; P.y += P.vy * dt;
      P.rot += P.spin * dt; P.spin *= Math.exp(-dt * 1.5);
      const c = T.collide(P, R);
      if (c) {
        const m = Wall.MATERIALS[c.mat];
        const grabbable = m.grip && c.ny < t('ceiling') && g.time - (P.leftAt || 0) > .06;
        if (grabbable) {
          P.stuck = { nx: c.nx, ny: c.ny, mat: c.mat };
          P.vx = P.vy = 0; P.spin = 0;
          const k = clamp(c.impact / 1200, .1, 1);
          P.squash = .25 + k * .35;
          g.sfx.play('stick'); g.dust(c.x, c.y, c.nx, c.ny, k * .8);
          if (c.impact > 1000) g.shake(3 + k * 6);
        } else if (c.mat === 'bounce' && c.impact > 100) {
          g.sfx.play('boing'); P.squash = .35; g.burst(c.x, c.y, { n: 12, angle: Math.atan2(c.ny, c.nx), spread: 1.5, speed: 260, color: '#ffb3a6' });
        } else if (c.impact > 200) {
          g.sfx.play(c.mat === 'ice' ? 'clink' : 'bonk', clamp(c.impact / 1000, .3, 1));
          if (c.mat === 'ice') g.burst(c.x, c.y, { n: 6, angle: Math.atan2(c.ny, c.nx), spread: 1.4, speed: 180, color: '#e8f8ff', size: 2.5, life: .3 });
          P.spin += (P.vx > 0 ? 1 : -1) * 6;
        }
        // resting still on something it can't stick to (e.g. flat ice) still lets you throw
        if (!P.stuck && c.ny < -.6 && Math.hypot(P.vx, P.vy) < 25) P.rest = (P.rest || 0) + dt; else P.rest = 0;
        if (!P.stuck && c.ny < -.3 && c.mat !== 'ice') P.spin = P.vx / R;
      } else P.rest = 0;
      P.squash *= Math.exp(-dt * 10);
      if (flag && Math.hypot(P.x - flag.x, P.y - (flag.y - 25)) < 70) g.win();
      g.report(P.y, !!P.stuck || P.rest > .25);
    },

    drawBack(ctx, g) {
      if (!flag) return;
      ctx.fillStyle = '#3b2a1f'; ctx.fillRect(flag.x - 2, flag.y - 90, 4, 90);
      const w = Math.sin(g.time * 5) * 6;
      ctx.fillStyle = '#9fe3ff';
      ctx.beginPath(); ctx.moveTo(flag.x + 2, flag.y - 90); ctx.quadraticCurveTo(flag.x + 30, flag.y - 84 + w, flag.x + 58, flag.y - 76 + w * .5); ctx.lineTo(flag.x + 2, flag.y - 60); ctx.closePath(); ctx.fill();
    },

    draw(ctx, g) {
      const aiming = P.aim && P.aimVec || (P.kbAim && { x: Math.cos(P.kbAngle), y: Math.sin(P.kbAngle), k: P.kbPower });
      const kbIdle = !P.aim && !P.kbAim && this.canThrow() && (g.down('KeyA') || g.down('KeyD') || g.down('ArrowLeft') || g.down('ArrowRight'));
      if (aiming || kbIdle) {
        const a = aiming || { x: Math.cos(P.kbAngle), y: Math.sin(P.kbAngle), k: 0 };
        const t = k => tune[k].value;
        const sp = t('minPower') + (t('maxPower') - t('minPower')) * a.k;
        // power arrow
        const len = 26 + a.k * 70;
        ctx.globalAlpha = this.canThrow() ? 1 : .3;   // lined up mid-air: shown faint until you land
        ctx.strokeStyle = g.mix('#9fe3ff', '#ff7a66', a.k); ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(P.x + a.x * (R + 4), P.y + a.y * (R + 4)); ctx.lineTo(P.x + a.x * (R + len), P.y + a.y * (R + len)); ctx.stroke();
        // short preview of the arc
        let x = P.x, y = P.y, vx = a.x * sp, vy = a.y * sp;
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        for (let s = 0; s < t('preview'); s += 1 / 60) {
          vy += t('gravity') / 60; x += vx / 60; y += vy / 60;
          if (Math.round(s * 60) % 2 === 0) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
      const stuck = P.stuck;
      const look = aiming ? Math.atan2(aiming.y, aiming.x) : Math.atan2(P.vy || -1, P.vx || .01);
      ctx.save();
      if (stuck) {
        // flatten against the surface it's stuck to
        ctx.translate(P.x, P.y);
        const a = Math.atan2(stuck.ny, stuck.nx) + Math.PI / 2;
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.beginPath(); ctx.ellipse(0, R - 1, R * 1.25, 3.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(-a);
        ctx.translate(-P.x, -P.y);
      }
      const pull = aiming ? aiming.k * .18 : 0;
      g.drawPebble(ctx, P.x - (aiming ? aiming.x * pull * 20 : 0), P.y - (aiming ? aiming.y * pull * 20 : 0), R, {
        squash: P.squash + pull, angle: look, tilt: stuck ? 0 : P.rot * .15,
        color: '#e9e4f2', light: '#ffffff', blink: g.time % 3.7 < .12, mouth: Math.hypot(P.vx, P.vy) > 800 ? 'o' : ''
      });
      ctx.restore();
    }
  };

  Wall.start(game);
})();
