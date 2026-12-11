/* BOING — a pogo stick.
   It never stops bouncing. A/D tilt it, in the air and while the spring is loaded. Hold Space to sink
   into the spring for a bigger jump. You launch straight along the stick, so the angle at take-off is
   everything. Landing on your head just bonks. Ice only takes a straight landing. */
(() => {
  'use strict';
  const { clamp, rng, shapes } = Wall;

  const tune = {
    gravity: { label: 'gravity', value: 1650, min: 600, max: 3500, step: 10 },
    hop: { label: 'base hop', value: 560, min: 200, max: 1200, step: 10 },
    charged: { label: 'charged bonus', value: 600, min: 0, max: 1500, step: 10 },
    chargeTime: { label: 'full charge (s)', value: .42, min: .1, max: 1.5, step: .01 },
    rot: { label: 'tilt speed', value: 4.6, min: 1, max: 10, step: .1 },
    rotPlanted: { label: 'tilt while loaded', value: 3.2, min: 0, max: 10, step: .1 },
    padBoost: { label: 'bounce pad ×', value: 1.5, min: 1, max: 3, step: .05 },
    iceAngle: { label: 'ice max angle°', value: 14, min: 0, max: 60, step: 1 }
  };

  const BODY = 14, L = 58, LMIN = 34;
  const P = { x: 0, y: -L - 10, vx: 0, vy: 0, th: 0, spin: 0, phase: 'air', foot: null, len: L, charge: 0, held: 0, cool: 0, squash: 0 };
  let rests = [], flag = null;
  // th > 0 leans the top to the right, so you launch to the right
  const down = () => ({ x: -Math.sin(P.th), y: Math.cos(P.th) });

  const game = {
    title: 'Boing', accent: '#ff8f7a', width: 960, top: -6800, viewH: 620, viewW: 820, camLift: 80, lookahead: .12,
    pitch: 'A pebble on a pogo stick that never stops bouncing. Tilt to steer, sink into the spring for big jumps, and land straight or pay for it.',
    controls: [['A / D · ← →', 'tilt (also while the spring is loaded)'], ['Hold Space · W', 'sink into the spring, release to launch'], ['Ice', 'only takes a straight landing']],
    tune,
    touch: [{ code: 'KeyA', label: '↺', side: 'left' }, { code: 'KeyD', label: '↻', side: 'left' }, { code: 'Space', label: 'BOING', side: 'right' }],
    sections: [0, -900, -1900, -2900, -3800, -4800, -5800],

    build(Lv) {
      const r = rng(4040);
      Lv.rock(shapes.cliff(-1, -480, 0, this.top - 300, 25, 24), { color: '#6b6273', edge: '#b3a7bd' });
      Lv.rock(shapes.cliff(1, 480, 0, this.top - 300, 26, 24), { color: '#6b6273', edge: '#b3a7bd' });
      Lv.rock(shapes.rect(-900, 0, 1800, 400, 0));
      rests.push({ x: -200, y: 0 });
      Lv.hint(-300, -230, 'A / D tilt\nhold Space,\nlet go: big jump');

      const plan = [
        { y: -900, side: 1, rise: [80, 150], w: [150, 230], ice: 0, pads: 0, roof: 0, slope: 0 },
        { y: -1900, side: -1, rise: [110, 190], w: [110, 190], ice: 0, pads: .15, roof: .15, slope: .15 },
        { y: -2900, side: 1, rise: [130, 220], w: [90, 160], ice: .2, pads: .15, roof: .25, slope: .2 },
        { y: -3800, side: -1, rise: [140, 240], w: [70, 140], ice: .25, pads: .2, roof: .3, slope: .25 },
        { y: -4800, side: 1, rise: [150, 260], w: [60, 120], ice: .3, pads: .2, roof: .35, slope: .25 },
        { y: -5800, side: -1, rise: [160, 270], w: [50, 100], ice: .35, pads: .1, roof: .35, slope: .3 }
      ];
      const rr = ([a, b]) => a + r() * (b - a);
      let prevY = 0, x = -200, pw = 200, dir = 1, lastIce = false;
      const plats = [];
      // Every platform keeps clear headroom: nothing else may sit within 230 units above or below it
      // unless it's well off to the side.
      const boxes = [{ x0: -260, x1: -140, y0: -10, y1: 0 }];   // keep the start spot clear above
      const free = (x0, x1, y0, y1) => boxes.every(b => x1 + 50 < b.x0 || x0 - 50 > b.x1 || y1 + 230 < b.y0 || y0 - 230 > b.y1);
      plan.forEach((p, si) => {
        const lx = p.side * 230;
        boxes.push({ x0: lx - 160, x1: lx + 160, y0: p.y, y1: p.y + 40 });
        let y = prevY - rr(p.rise);
        while (y > p.y + 80) {
          const w = rr(p.w);
          // every free spot a reasonable hop away, preferring the current zig-zag direction
          const spots = [];
          for (let nx = -425 + w / 2; nx <= 425 - w / 2; nx += 15) {
            const gap = Math.abs(nx - x) - pw / 2 - w / 2;
            if (gap < 30 || Math.abs(nx - x) > 430) continue;
            if (!free(nx - w / 2, nx + w / 2, y, y + 34)) continue;
            spots.push({ nx, score: (Math.sign(nx - x) === dir ? 0 : 200) + Math.abs(gap - 90) + r() * 60 });
          }
          if (!spots.length) { y -= 30; continue; }
          spots.sort((a, b) => a.score - b.score);
          dir = Math.sign(spots[0].nx - x) || dir;
          x = spots[0].nx;
          boxes.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + 34 });
          pw = w;
          if (r() < .45) dir = -dir;
          const roll = r();
          if (roll < p.slope) {
            // a tilted slab; ice if unlucky
            const tilt = (r() < .5 ? -1 : 1) * (14 + r() * 14);
            const dx = Math.cos(tilt * Math.PI / 180) * w / 2, dy = Math.sin(tilt * Math.PI / 180) * w / 2;
            Lv.rock(shapes.beam(x - dx, y - dy, x + dx, y + dy, 30));
            lastIce = false;
          } else if (roll < p.slope + p.ice && !lastIce) {
            lastIce = true;
            Lv.ice(shapes.slab(x - w / 2, y, w, 30, y | 0));
          } else {
            lastIce = false;
            Lv.rock(shapes.slab(x - w / 2, y, w, 34, y | 0));
            if (r() < .35) Lv.rock(shapes.blob(x + (r() - .5) * w * .5, y + 46, w * .32, 26, si * 50 + y | 0, .25));
          }
          plats.push({ x, y, w, roof: r() < p.roof });
          if (r() < p.pads) {
            const px = x - dir * (w / 2 + 120);
            if (px > -390 && px < 390 && free(px - 40, px + 40, y + 70, y + 92)) {
              Lv.bounce(shapes.rect(px - 40, y + 70, 80, 22, 10));
              boxes.push({ x0: px - 40, x1: px + 40, y0: y + 70, y1: y + 92 });
            }
          }
          y -= rr(p.rise);
        }
        Lv.rock(shapes.slab(lx - 160, p.y, 320, 40, si + 9));
        plats.push({ x: lx, y: p.y, w: 320, roof: false });
        pw = 320;
        const projects = Wall.SECTIONS[si + 1].projects;
        projects.forEach((id, k) => Lv.sign(projects.length > 1 ? lx - 110 + k * 220 / (projects.length - 1) : lx + 80, p.y, id));
        rests.push({ x: lx, y: p.y });
        prevY = p.y; x = lx;
      });
      // Low roofs hang over some platforms on the side away from the next one, punishing a jump the wrong way.
      plats.forEach((q, i) => {
        const nx = plats[i + 1];
        if (!q.roof || !nx) return;
        const away = nx.x > q.x ? -1 : 1;
        const rx = clamp(q.x + away * (q.w / 2 + 10), -400, 400);
        Lv.rock(shapes.blob(rx, q.y - 175, 40, 18, i + 300, .3));
      });
      const top = this.top + 320;
      Lv.rock(shapes.rect(150, -6050, 70, 30, 12));
      Lv.rock(shapes.rect(-60, -6230, 60, 30, 12));
      Lv.rock(shapes.rect(170, -6360, 64, 30, 12));
      Lv.rock(shapes.rect(-180, top, 150, 36, 14));
      flag = { x: -100, y: top };
      rests.push({ x: -120, y: top });
    },

    reset() { this.place(-200, 0); },
    place(x, y) { Object.assign(P, { x, y: y - L - BODY, vx: 0, vy: 0, th: 0, spin: 0, phase: 'air', foot: null, len: L, charge: 0, held: 0, cool: 0 }); },
    teleport(g, i) { const s = rests[Math.min(i, rests.length - 1)]; this.place(s.x, s.y); },
    focus: () => ({ x: P.x, y: P.y, vx: P.vx, vy: P.vy }),
    state: { P },
    // the whole moving state, mid-air included, so closing the tab never saves you from a fall
    save: () => ({ ...P, foot: P.foot && { ...P.foot } }),
    load(g, s) { Object.assign(P, s, { charge: 0, held: 0 }); },

    step(g, dt) {
      const t = k => tune[k].value, T = g.terrain;
      const dir = ((g.down('KeyD') || g.down('ArrowRight')) ? 1 : 0) - ((g.down('KeyA') || g.down('ArrowLeft')) ? 1 : 0);
      const charging = g.down('Space') || g.down('KeyW') || g.down('ArrowUp') || g.down('Mouse0');
      P.spin *= Math.exp(-5 * dt);
      P.cool = Math.max(0, P.cool - dt);

      if (P.phase === 'loaded') {
        // pivot around the planted foot
        P.th += (dir * t('rotPlanted') + P.spin * .3) * dt;
        P.th = clamp(P.th, P.foot.n0 - 1.25, P.foot.n0 + 1.25);
        P.held += dt;
        if (charging) {
          P.charge = Math.min(1, P.charge + dt / t('chargeTime'));
          P.len = Math.max(LMIN, P.len - (L - LMIN) * dt / .12);
        } else {
          P.len = Math.max(L - 10, P.len - (L - LMIN) * dt / .05);
        }
        const d = down();
        P.x = P.foot.x - d.x * P.len; P.y = P.foot.y - d.y * P.len;
        // a bonk while loaded (e.g. tilting into a roof) knocks you off
        const c = T.probe(P.x, P.y, BODY);
        if (c) { P.phase = 'air'; P.vx = c.nx * 200; P.vy = c.ny * 200; P.cool = .12; g.sfx.play('bonk'); }
        const ready = P.held > .055 && (!charging || P.charge >= 1);
        if (P.phase === 'loaded' && ready) {
          let sp = t('hop') + t('charged') * P.charge;
          if (P.foot.mat === 'bounce') { sp *= t('padBoost'); g.sfx.play('boing', 1.3); g.burst(P.foot.x, P.foot.y, { n: 14, color: '#ffb3a6', speed: 260 }); }
          else g.sfx.play('boing', .7 + P.charge * .5);
          P.vx = -d.x * sp; P.vy = -d.y * sp;
          if (P.charge > .5) g.burst(P.foot.x, P.foot.y, { n: 10, angle: Math.atan2(-d.y, -d.x) + Math.PI, spread: 1.4, speed: 200, color: 'rgba(255,255,255,.8)', size: 3 });
          P.phase = 'air'; P.cool = .07; P.charge = 0; P.len = L; P.squash = -.25;
        }
        g.report(P.y, true);
        return;
      }

      // air
      P.th += (dir * t('rot') + P.spin) * dt;
      P.vy += t('gravity') * dt;
      P.vx *= Math.exp(-.06 * dt);
      P.x += P.vx * dt; P.y += P.vy * dt;
      if (charging) P.preCharge = true;

      // foot
      const d = down();
      const fx = P.x + d.x * L, fy = P.y + d.y * L;
      const fc = P.cool > 0 ? null : T.probe(fx, fy, 4);
      if (fc) {
        const fvx = P.vx - (P.spin + dir * t('rot')) * d.y * L, fvy = P.vy + (P.spin + dir * t('rot')) * d.x * L;
        const into = fvx * fc.nx + fvy * fc.ny;
        const facing = -(d.x * fc.nx + d.y * fc.ny);           // 1 = stick perpendicular to the surface
        const iceOk = fc.mat !== 'ice' || Math.acos(clamp(facing, -1, 1)) * 180 / Math.PI < t('iceAngle');
        if (into < 0 && facing > .35 && iceOk) {
          P.phase = 'loaded'; P.held = 0; P.charge = 0; P.len = L;
          P.foot = { x: fc.x, y: fc.y, mat: fc.mat, n0: P.th };   // tilt is limited around the landing angle
          const impact = -into;
          if (impact > 300) { const k = clamp(impact / 1500, .1, 1); g.sfx.play('land', k * .7); g.dust(fc.x, fc.y, fc.nx, fc.ny, k); if (impact > 1100) g.shake(3 + k * 8); }
          P.vx = P.vy = 0;
          return;
        }
        // glancing: slip off
        if (into < 0) {
          const e = fc.mat === 'ice' ? .2 : .35;
          const vn = P.vx * fc.nx + P.vy * fc.ny;
          if (vn < 0) { P.vx -= fc.nx * vn * (1 + e); P.vy -= fc.ny * vn * (1 + e); }
          P.spin += (d.x * fc.ny - d.y * fc.nx) * 5;
          P.x += fc.nx * (4 - fc.d); P.y += fc.ny * (4 - fc.d);
          g.sfx.play(fc.mat === 'ice' ? 'clink' : 'bonk', .4);
          if (fc.mat === 'ice') g.burst(fc.x, fc.y, { n: 6, color: '#e8f8ff', speed: 160, size: 2.5, life: .3 });
        }
      }
      // body and mid-stick bonks
      for (const [off, rad] of [[0, BODY], [L * .55, 5]]) {
        const b = { x: P.x + d.x * off, y: P.y + d.y * off, vx: P.vx, vy: P.vy };
        const c = T.collide(b, rad, { bounce: .35, friction: .3 });
        if (c) {
          P.x = b.x - d.x * off; P.y = b.y - d.y * off; P.vx = b.vx; P.vy = b.vy;
          if (c.impact > 120) {
            P.spin += (d.x * c.ny - d.y * c.nx) * (off ? -3 : 4);   // deterministic: same input, same result
            g.sfx.play('bonk', clamp(c.impact / 900, .2, 1));
            if (!off) { P.squash = .3; g.burst(c.x, c.y, { n: 5, color: '#fff', speed: 120, size: 2.5, life: .25 }); }
            if (c.impact > 1000) g.shake(6);
          }
        }
      }
      P.squash *= Math.exp(-dt * 10);
      if (flag && Math.hypot(P.x - flag.x, P.y + L - flag.y) < 80 && P.phase === 'loaded') g.win();
      g.report(P.y, false);
    },

    drawBack(ctx, g) {
      if (!flag) return;
      ctx.fillStyle = '#3b2a1f'; ctx.fillRect(flag.x - 2, flag.y - 90, 4, 90);
      const w = Math.sin(g.time * 5) * 6;
      ctx.fillStyle = '#ff8f7a';
      ctx.beginPath(); ctx.moveTo(flag.x + 2, flag.y - 90); ctx.quadraticCurveTo(flag.x + 30, flag.y - 84 + w, flag.x + 58, flag.y - 76 + w * .5); ctx.lineTo(flag.x + 2, flag.y - 60); ctx.closePath(); ctx.fill();
    },

    draw(ctx, g) {
      const d = down(), len = P.phase === 'loaded' ? P.len : L;
      const px = -d.y, py = d.x;
      const at = k => ({ x: P.x + d.x * k, y: P.y + d.y * k });
      ctx.lineCap = 'round';
      const line = (a, b, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
      const top = at(4), foot = at(len), springA = at(14), springB = at(len - 10);
      // shaft and rubber foot
      line(top, foot, 7, '#1f1b2b'); line(top, foot, 3.5, '#d7dbe4');
      ctx.fillStyle = '#1f1b2b'; ctx.beginPath(); ctx.arc(foot.x, foot.y, 5.5, 0, Math.PI * 2); ctx.fill();
      // spring sleeve: chunky coils that squash with the load
      const coils = 5, comp = P.phase === 'loaded' ? (L - P.len) / (L - LMIN) : 0;
      const tint = P.charge > .02 ? g.mix('#ff8f7a', '#ffe08a', P.charge) : '#ff8f7a';
      for (let i = 0; i < coils; i++) {
        const k = (i + .5) / coils, c = { x: springA.x + (springB.x - springA.x) * k, y: springA.y + (springB.y - springA.y) * k };
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.atan2(py, px));
        ctx.fillStyle = '#1f1b2b'; ctx.beginPath(); ctx.ellipse(0, 0, 10.5, 4.4 - comp * 1.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = tint; ctx.beginPath(); ctx.ellipse(0, -.6, 8.5, 2.6 - comp * .8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // foot pegs and handlebar
      const peg = at(len - 14);
      line({ x: peg.x - px * 12, y: peg.y - py * 12 }, { x: peg.x + px * 12, y: peg.y + py * 12 }, 6, '#1f1b2b');
      const bar = at(-2);
      line({ x: bar.x - px * 18, y: bar.y - py * 18 }, { x: bar.x + px * 18, y: bar.y + py * 18 }, 7, '#1f1b2b');
      line({ x: bar.x - px * 17, y: bar.y - py * 17 }, { x: bar.x + px * 17, y: bar.y + py * 17 }, 3.5, '#ff8f7a');
      // rider
      const sq = P.phase === 'loaded' ? comp * .25 : P.squash;
      g.drawPebble(ctx, P.x - d.x * 8, P.y - d.y * 8, BODY, {
        squash: sq, tilt: P.th, angle: Math.atan2(P.vy || 1, P.vx) - P.th,
        color: '#f0dcc4', blink: g.time % 3.3 < .12, mouth: P.vy > 900 ? 'o' : ''
      });
      if (P.phase === 'loaded' && P.charge > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(P.x - d.x * 8, P.y - d.y * 8, BODY + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * P.charge); ctx.stroke();
      }
    }
  };

  Wall.start(game);
})();
