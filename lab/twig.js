/* TWIG — a stick that cartwheels.
   One end is stuck to the rock and the twig swings around it in front of the wall. A/D swing it,
   fighting gravity. Press Space as the free hand passes over rock to swap grip to that end, so you
   cartwheel up the wall end over end. Ice won't hold. S lets go entirely; hold Space in the air to
   grab the first rock either end hits. Gaps longer than the twig need a fling. */
(() => {
  'use strict';
  const { clamp, rng, shapes } = Wall;

  const tune = {
    gravity: { label: 'gravity', value: 1400, min: 400, max: 3000, step: 10 },
    torque: { label: 'swing strength', value: 36, min: 5, max: 90, step: 1 },
    maxSpin: { label: 'max spin', value: 9, min: 2, max: 20, step: .5 },
    damping: { label: 'damping', value: 1.1, min: 0, max: 6, step: .05 },
    reach: { label: 'grab tolerance', value: 5, min: 0, max: 20, step: .5 },
    airSpin: { label: 'air spin control', value: 10, min: 0, max: 40, step: 1 },
    bounce: { label: 'bounciness', value: .25, min: 0, max: .9, step: .01 }
  };

  const LEN = 104, END = 7, MID = 5;
  const S = { anchored: true, end: 0, ax: 0, ay: 0, phi: -Math.PI / 2, w: 0, x: 0, y: 0, vx: 0, vy: 0, mat: 'rock', squash: 0, grabbing: false, lastSwap: 0 };
  let rests = [], flag = null, prevSwap = false, prevDrop = false;

  // positions of the two ends
  function ends() {
    if (S.anchored) {
      const fx = S.ax + Math.cos(S.phi) * LEN, fy = S.ay + Math.sin(S.phi) * LEN;
      return S.end === 0 ? [[S.ax, S.ay], [fx, fy]] : [[fx, fy], [S.ax, S.ay]];
    }
    const hx = Math.cos(S.phi) * LEN / 2, hy = Math.sin(S.phi) * LEN / 2;
    return [[S.x - hx, S.y - hy], [S.x + hx, S.y + hy]];
  }
  function center() {
    if (!S.anchored) return { x: S.x, y: S.y };
    return { x: S.ax + Math.cos(S.phi) * LEN / 2, y: S.ay + Math.sin(S.phi) * LEN / 2 };
  }

  const game = {
    title: 'Twig', accent: '#b7e07a', width: 980, top: -6300, viewH: 620, viewW: 820, camLift: 130, lookahead: .1,
    pitch: 'A stubborn little twig. One end holds on while the other swings around. Time your grab as it passes rock, cartwheel up the wall, fling across gaps, and never trust ice.',
    controls: [['A / D · ← →', 'swing around the stuck end'], ['Space · click', 'grab with the free hand as it passes over rock'], ['S · ↓', 'let go (hold Space in the air to grab)']],
    tune,
    touch: [{ code: 'KeyA', label: '↺', side: 'left' }, { code: 'KeyD', label: '↻', side: 'left' }, { code: 'KeyS', label: 'DROP', side: 'right' }, { code: 'Space', label: 'SWAP', side: 'right' }],
    sections: [0, -850, -1800, -2750, -3700, -4650, -5650],

    build(Lv) {
      const r = rng(1212);
      Lv.ice(shapes.cliff(-1, -490, 0, this.top - 300, 35, 26));
      Lv.ice(shapes.cliff(1, 490, 0, this.top - 300, 36, 26));
      Lv.rock(shapes.rect(-900, 0, 1800, 400, 0), { color: '#7d7166', edge: '#a9c46c' });
      rests.push({ x: -150, y: 0 });
      Lv.hint(-300, -150, 'A / D swing\nSpace grabs when\nthe hand glows');

      // Every normal step puts the next top within one twig-length of the previous top's near corner.
      // Fling steps are wider than the twig, so you have to spin up and let go.
      const plan = [
        { y: -850, side: 1, rise: [25, 55], fling: 0, decoy: 0 },
        { y: -1800, side: -1, rise: [30, 62], fling: .08, decoy: .25 },
        { y: -2750, side: 1, rise: [35, 66], fling: .12, decoy: .35 },
        { y: -3700, side: -1, rise: [40, 68], fling: .16, decoy: .4 },
        { y: -4650, side: 1, rise: [45, 70], fling: .2, decoy: .45 },
        { y: -5650, side: -1, rise: [48, 70], fling: .24, decoy: .5 }
      ];
      const rr = ([a, b]) => a + r() * (b - a);
      let prev = { x0: -260, x1: -40, y0: -6, y1: 0 }, dir = 1;
      const blocks = [];
      const clear = (b, m = 55) => blocks.every(o => b.x1 + m < o.x0 || b.x0 - m > o.x1 || b.y1 + m < o.y0 || b.y0 - m > o.y1);
      const block = (b, mat = 'rock') => { Lv[mat](shapes.slab(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, (b.x0 * 7 + b.y0) | 0)); blocks.push(b); };
      const step = (p, rest) => {
        for (let a = 0; a < 40; a++) {
          const w = 60 + r() * 120, h = 40 + r() * 140;
          const fling = r() < p.fling;
          const rise = fling ? -10 + r() * 40 : rr(p.rise);
          const gap = fling ? 118 + r() * 30 : 56 + r() * Math.max(0, Math.sqrt(92 * 92 - rise * rise) - 56);
          const d2 = a % 2 ? -dir : dir;
          const x0 = d2 > 0 ? prev.x1 + gap : prev.x0 - gap - w;
          const b = { x0, x1: x0 + w, y0: prev.y0 - rise, y1: prev.y0 - rise + h };
          if (b.x0 < -465 || b.x1 > 465 || !clear(b) || !(b.x1 + 55 < rest.x0 || b.x0 - 55 > rest.x1 || b.y1 + 55 < rest.y0 || b.y0 - 55 > rest.y1)) continue;
          block(b); dir = d2; if (r() < .35) dir = -dir;
          // an icy decoy nearby: looks like a shortcut, holds nothing
          if (r() < p.decoy) {
            const dx = (r() < .5 ? -1 : 1) * (90 + r() * 80);
            const ice = { x0: b.x0 + dx, x1: b.x0 + dx + 70, y0: b.y0 - 120 - r() * 60, y1: 0 };
            ice.y1 = ice.y0 + 40;
            if (ice.x0 > -465 && ice.x1 < 465 && clear(ice, 40)) block(ice, 'ice');
          }
          return b;
        }
        return null;
      };
      plan.forEach((p, si) => {
        const lx = p.side * 250;
        const rest = { x0: lx - 140, x1: lx + 140, y0: p.y, y1: p.y + 44 };
        let guard = 0;
        while (prev.y0 > p.y + 90 && guard++ < 200) {
          const b = step(p, rest);
          if (b) prev = b; else dir = -dir;
        }
        // bridge to the rest ledge with easy steps if it's out of reach
        const reach = (a, b) => Math.hypot(Math.max(0, b.x0 - a.x1, a.x0 - b.x1), a.y0 - b.y0);
        for (let n = 0; n < 40 && reach(prev, rest) > 92; n++) {
          const toward = (rest.x0 + rest.x1) / 2 > (prev.x0 + prev.x1) / 2 ? 1 : -1;
          const rise = clamp(prev.y0 - rest.y0, -40, 50);
          const w = 56 + r() * 40, x0 = toward > 0 ? prev.x1 + 56 + r() * 8 : prev.x0 - 56 - r() * 8 - w;
          const b = { x0, x1: x0 + w, y0: prev.y0 - rise, y1: prev.y0 - rise + 36 + r() * 40 };
          block(b);
          prev = b;
        }
        block(rest);
        const projects = Wall.SECTIONS[si + 1].projects;
        projects.forEach((id, k) => Lv.sign(projects.length > 1 ? lx - 90 + k * 180 / (projects.length - 1) : lx, p.y, id));
        rests.push({ x: lx, y: p.y });
        prev = rest;
      });
      // summit: a short zig-zag staircase to the flag
      const steps = [[-50, -5705, 70, 46], [80, -5760, 70, 46], [-30, -5815, 70, 46], [100, -5870, 70, 46], [-10, -5925, 70, 46]];
      steps.forEach(([x0, y0, w, h], i) => Lv.rock(shapes.slab(x0, y0, w, h, 70 + i)));
      Lv.rock(shapes.slab(90, -5980, 250, 44, 80));
      Lv.rock(shapes.blob(250, -5930, 90, 50, 61));
      flag = { x: 230, y: -5980 };
      rests.push({ x: 150, y: -5980 });
    },

    reset() { this.anchorAt(-150, 0, -Math.PI / 2 + .25); },
    anchorAt(x, y, phi) { Object.assign(S, { anchored: true, end: 0, ax: x, ay: y - END, phi, w: 0, vx: 0, vy: 0, mat: 'rock', grabbing: false }); },
    teleport(g, i) { const s = rests[Math.min(i, rests.length - 1)]; this.anchorAt(s.x, s.y, -Math.PI / 2 + .25); },
    focus: () => { const c = center(); return { x: c.x, y: c.y, vx: S.anchored ? 0 : S.vx, vy: S.anchored ? 0 : S.vy }; },
    state: { S, ends },
    save: () => ({ anchored: S.anchored, end: S.end, ax: S.ax, ay: S.ay, phi: S.phi, w: S.w, x: S.x, y: S.y, vx: S.vx, vy: S.vy, mat: S.mat }),
    load(g, s) { Object.assign(S, s, { touch: null, lastTouch: null }); },

    step(g, dt) {
      const t = k => tune[k].value, T = g.terrain;
      const dir = ((g.down('KeyD') || g.down('ArrowRight')) ? 1 : 0) - ((g.down('KeyA') || g.down('ArrowLeft')) ? 1 : 0);
      const swapKey = g.down('Space') || g.down('Mouse0') || g.down('KeyW') || g.down('ArrowUp');
      const dropKey = g.down('KeyS') || g.down('ArrowDown') || g.down('Mouse2');
      const swapHit = swapKey && !prevSwap, dropHit = dropKey && !prevDrop;
      prevSwap = swapKey; prevDrop = dropKey;
      S.squash *= Math.exp(-dt * 10);

      if (S.anchored) {
        const G = t('gravity');
        let alpha = dir * t('torque') + (3 * G / (2 * LEN)) * Math.cos(S.phi);
        S.w += alpha * dt;
        S.w *= Math.exp(-t('damping') * dt);
        S.w = clamp(S.w, -t('maxSpin'), t('maxSpin'));
        const prevPhi = S.phi;
        S.phi += S.w * dt;
        // The free hand passes in front of the sides of rocks, but it lands on tops and floors and rests
        // there instead of sinking into them, and that's when you can press to grab.
        {
          const [, fe0] = this.freeEnd();
          const hc = T.probe(fe0[0], fe0[1], END - 1);
          if (hc && hc.d > 0 && hc.ny < -.5) {
            const into = (-Math.sin(S.phi) * hc.nx + Math.cos(S.phi) * hc.ny) * S.w * LEN;
            if (into < 0) {
              S.phi = prevPhi;
              if (-into > 220) {
                g.sfx.play(hc.mat === 'ice' ? 'clink' : hc.mat === 'bounce' ? 'boing' : 'bonk', clamp(-into / 1000, .15, .6));
                if (hc.mat === 'ice') g.burst(hc.x, hc.y, { n: 5, color: '#e8f8ff', speed: 140, size: 2.5, life: .25 });
              }
              S.w = -S.w * (hc.mat === 'bounce' ? .85 : .2);
            }
          }
        }
        const [, fe] = this.freeEnd();
        let touch = T.probe(fe[0], fe[1], END + t('reach'));
        S.touch = touch;
        // a short grace window: a press just after the hand bounced off still counts
        if (touch) S.lastTouch = { c: touch, t: g.time, phi: S.phi };
        else if (swapHit && S.lastTouch && g.time - S.lastTouch.t < .12) touch = S.lastTouch.c;
        if (swapHit) {
          if (touch && Wall.MATERIALS[touch.mat].grip) {
            const nx = touch.x + touch.nx * END, ny = touch.y + touch.ny * END;
            const oldA = { x: S.ax, y: S.ay };
            S.ax = nx; S.ay = ny; S.end = 1 - S.end;
            S.phi = Math.atan2(oldA.y - ny, oldA.x - nx);
            S.mat = touch.mat; S.squash = .3; S.lastSwap = g.time;
            g.sfx.play('stick'); g.dust(touch.x, touch.y, touch.nx, touch.ny, .4);
          } else if (touch) { g.sfx.play('clink'); g.burst(touch.x, touch.y, { n: 6, color: '#e8f8ff', speed: 150, size: 2.5, life: .3 }); }
          else g.sfx.play('tick');
        }
        if (dropHit) this.release(g);
        if (S.anchored) {
          if (flag && Math.hypot(S.ax - flag.x, S.ay - flag.y) < 120 && S.ay < flag.y + 10) g.win();
          g.report(S.ay, true);
          return;
        }
      }

      // free flight: a rigid rod with two sticky ends while Space is held
      S.vy += t('gravity') * dt;
      S.w += dir * t('airSpin') * dt;
      S.w = clamp(S.w, -t('maxSpin') * 1.4, t('maxSpin') * 1.4);
      S.x += S.vx * dt; S.y += S.vy * dt; S.phi += S.w * dt;
      const I = LEN * LEN / 12;
      const c = Math.cos(S.phi), s = Math.sin(S.phi);
      const samples = [[-.5, END, 0], [.5, END, 1], [0, MID, -1], [-.25, MID, -1], [.25, MID, -1]];
      for (const [k, rad, endIdx] of samples) {
        const px = S.x + c * LEN * k, py = S.y + s * LEN * k;
        const hit = T.probe(px, py, rad);
        if (!hit) continue;
        if (endIdx >= 0 && swapKey && Wall.MATERIALS[hit.mat].grip) {
          // grab with this end; keep the spin, lose the rest
          const ax = hit.x + hit.nx * END, ay = hit.y + hit.ny * END;
          const ox = S.x - c * LEN * k, oy = S.y - s * LEN * k;   // the other end
          Object.assign(S, { anchored: true, end: endIdx, ax, ay, phi: Math.atan2(oy - ay, ox - ax), mat: hit.mat, squash: .35 });
          const impact = Math.hypot(S.vx, S.vy);
          g.sfx.play('stick'); g.dust(hit.x, hit.y, hit.nx, hit.ny, clamp(impact / 1200, .2, 1));
          if (impact > 900) g.shake(5);
          return;
        }
        const pen = rad - hit.d;
        S.x += hit.nx * pen; S.y += hit.ny * pen;
        const rx = px - S.x, ry = py - S.y;
        const vpx = S.vx - S.w * ry, vpy = S.vy + S.w * rx;
        const vn = vpx * hit.nx + vpy * hit.ny;
        if (vn < 0) {
          const m = Wall.MATERIALS[hit.mat];
          const rn = rx * hit.ny - ry * hit.nx;
          const j = -(1 + t('bounce') * (hit.mat === 'bounce' ? 4 : 1)) * vn / (1 + rn * rn / I);
          S.vx += j * hit.nx; S.vy += j * hit.ny; S.w += rn * j / I;
          // friction
          const tx = -hit.ny, ty = hit.nx, vt = vpx * tx + vpy * ty, rt = rx * ty - ry * tx;
          const jt = clamp(-vt / (1 + rt * rt / I), -m.friction * j, m.friction * j);
          S.vx += jt * tx; S.vy += jt * ty; S.w += rt * jt / I;
          if (-vn > 250) { g.sfx.play(hit.mat === 'ice' ? 'clink' : hit.mat === 'bounce' ? 'boing' : 'land', clamp(-vn / 1200, .2, 1)); if (-vn > 1000) g.shake(5); }
        }
      }
      S.w *= Math.exp(-.3 * dt);
      const resting = Math.hypot(S.vx, S.vy) < 30 && Math.abs(S.w) < .5;
      g.report(S.y, resting);
    },

    freeEnd() { const e = ends(); return S.end === 0 ? [e[0], e[1]] : [e[1], e[0]]; },
    release(g) {
      // convert the rotation about the anchor into a free rigid body
      const c = center();
      const rx = c.x - S.ax, ry = c.y - S.ay;
      Object.assign(S, { anchored: false, x: c.x, y: c.y, vx: -S.w * ry, vy: S.w * rx });
      g.sfx.play('whoosh', clamp(Math.abs(S.w) / 9, .2, 1));
    },

    drawBack(ctx, g) {
      if (!flag) return;
      ctx.fillStyle = '#3b2a1f'; ctx.fillRect(flag.x - 2, flag.y - 90, 4, 90);
      const w = Math.sin(g.time * 5) * 6;
      ctx.fillStyle = '#b7e07a';
      ctx.beginPath(); ctx.moveTo(flag.x + 2, flag.y - 90); ctx.quadraticCurveTo(flag.x + 30, flag.y - 84 + w, flag.x + 58, flag.y - 76 + w * .5); ctx.lineTo(flag.x + 2, flag.y - 60); ctx.closePath(); ctx.fill();
    },

    draw(ctx, g) {
      const [a, b] = ends();
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      // px/py is the side of the twig facing up, so the sprout never pokes into the rock
      const ux = dx / l, uy = dy / l, up = ux >= 0 ? 1 : -1, px = uy * up, py = -ux * up;
      // body: a tapered stick with a slight bend, bark lines and a sprout
      const mid = { x: (a[0] + b[0]) / 2 + px * 3, y: (a[1] + b[1]) / 2 + py * 3 };
      ctx.lineCap = 'round';
      for (const [w, col] of [[15, '#2a1d14'], [10.5, '#8b5e3c']]) {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(mid.x, mid.y, b[0], b[1]); ctx.stroke();
      }
      ctx.strokeStyle = '#b07d52'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(a[0] + ux * 10 - px * 2, a[1] + uy * 10 - py * 2); ctx.quadraticCurveTo(mid.x - px * 2, mid.y - py * 2, b[0] - ux * 10 - px * 2, b[1] - uy * 10 - py * 2); ctx.stroke();
      ctx.strokeStyle = '#5f3f27'; ctx.lineWidth = 2;
      for (const k of [.22, .7]) { const x = a[0] + dx * k + px * 2, y = a[1] + dy * k + py * 2; ctx.beginPath(); ctx.moveTo(x - ux * 4 - px * 3, y - uy * 4 - py * 3); ctx.lineTo(x + ux * 4 + px * 3, y + uy * 4 + py * 3); ctx.stroke(); }
      // sprout
      const sx = a[0] + dx * .8 + px * 5, sy = a[1] + dy * .8 + py * 5;
      const sway = Math.sin(g.time * 3) * .2;
      ctx.fillStyle = '#7fc85a'; ctx.strokeStyle = '#2a1d14'; ctx.lineWidth = 2;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.atan2(py, px) + sway - Math.PI / 2 * 0);
      ctx.beginPath(); ctx.ellipse(10, 0, 10, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
      // hands (sticky pads) at both ends; the stuck one splats flat
      for (let i = 0; i < 2; i++) {
        const e = i ? b : a, stuck = S.anchored && S.end === i;
        ctx.fillStyle = stuck ? '#b7e07a' : '#d7f0a8'; ctx.strokeStyle = '#2a1d14'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(e[0], e[1], stuck ? END + 1.5 + S.squash * 4 : END, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      // face in the middle, looking where it's going
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      const look = S.anchored ? Math.atan2(Math.sin(S.phi) * S.w || -1, Math.cos(S.phi) * S.w || .01) : Math.atan2(S.vy, S.vx);
      for (const s2 of [-1, 1]) {
        const ex = cx + ux * s2 * 7 + px * 3, ey = cy + uy * s2 * 7 + py * 3;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#2a1d14'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#1f1b2b'; ctx.beginPath(); ctx.arc(ex + Math.cos(look) * 2, ey + Math.sin(look) * 2, 2.4, 0, Math.PI * 2); ctx.fill();
      }
      // free-end hint: a ring when it's touching something grippable
      if (S.anchored && S.touch) {
        const [, f] = this.freeEnd();
        const ok = Wall.MATERIALS[S.touch.mat].grip;
        ctx.strokeStyle = ok ? 'rgba(183,224,122,.95)' : 'rgba(255,255,255,.4)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(f[0], f[1], END + 6 + Math.sin(g.time * 12) * 1.5, 0, Math.PI * 2); ctx.stroke();
      }
    }
  };

  Wall.start(game);
})();
