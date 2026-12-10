/* Mockup B · AXE
   "Getting Over It" lineage. You're stuck in a chalk bag with an ice axe. The mouse moves the axe head
   around you; where the head touches anything solid it bites, and your body moves instead. Every clay
   sprite is solid at its real silhouette (signed distance fields from the alpha), including the side walls. */
(() => {
  'use strict';
  const { Prop, World, POOLS, clamp } = Lab;

  const tune = {
    gravity: { label: 'gravity', value: 1300, min: 400, max: 3000, step: 10 },
    reach: { label: 'axe length', value: 165, min: 90, max: 260, step: 1 },
    sens: { label: 'mouse sensitivity', value: 1, min: .3, max: 2.5, step: .05 },
    bite: { label: 'axe friction', value: .85, min: 0, max: 3, step: .05 },
    stick: { label: 'static grip (units)', value: .5, min: 0, max: 4, step: .1 },
    fling: { label: 'max fling speed', value: 1700, min: 400, max: 4000, step: 50 },
    bagFriction: { label: 'bag friction', value: 14, min: 0, max: 40, step: .5 },
    bounce: { label: 'bag bounce', value: .06, min: 0, max: .8, step: .01 }
  };

  const BAG_R = 28, PIVOT_Y = -36, HEAD_R = 5, MIN_REACH = 30;
  const body = { x: -120, y: -BAG_R, vx: 0, vy: 0, supported: false };
  const axe = { mx: 90, my: 20, hx: 0, hy: 0, contact: null };
  let chain = [], spawns = [], finishProp = null;

  const game = {
    title: 'Axe',
    view: { w: 960, h: 760 },
    pointerLock: true,
    tune,
    help: `<p><b>Move the mouse</b> to swing the ice axe around you. Where the head touches anything, it bites and <b>you</b> move instead.</p>
      <p>Hook a ledge and pull the mouse toward you to haul yourself up. Push down into the ground to vault. Fling and let go to launch.</p>
      <p>Everything is solid at its real silhouette, the side walls too. Nothing catches you on the way down.</p>`,
    assets: [...POOLS.volume, ...POOLS.jug, ...POOLS.rail, ...POOLS.sloper, 'climbing-chalk-bag', 'scooped-overhang', 'backpack-jug', 'treaded-boot', 'trail-cairn', 'summit-crag', 'canoe-launch-dock'],

    build(lab) {
      const rand = Lab.rng(7071);
      game.sections = Lab.layoutSections([620, 900, 900, 900, 900, 900, 760]);
      const top = game.sections.at(-1).y1;
      const world = new World({ left: -450, right: 450, top });
      const pick = list => list[(rand() * list.length) | 0];
      const fillers = [
        ['gray-faceted-volume', .75], ['gym-green-facet-volume', .8], ['gym-plum-trapezoid-volume', .8], ['gym-cream-triangle-volume', .8],
        ['blue-match-rail', 1.1], ['gym-green-match-rail', 1.3], ['gym-cream-stepped-rail', 1.3], ['gym-yellow-bar-jug', 1.5],
        ['gym-orange-bucket-jug', 1.7], ['gym-red-scoop-jug', 1.5], ['gym-teal-dome-sloper', 1.5], ['gym-gray-oval-sloper', 1.5],
        ['backpack-jug', .9], ['treaded-boot', .7], ['trail-cairn', 1.1], ['scooped-overhang', .6]
      ];

      // Build a chain of solid perches. Each one's top is a hook-able distance above the last.
      let prev = { box: { x0: -260, x1: 20, y0: 0, y1: 0 } };
      let side = 1;
      // A perch may not overlap another, and every top needs room above it for the bag.
      const overlaps = (bx) => chain.some(p => {
        const e = p.box();
        return bx.x0 < e.x1 + 24 && bx.x1 > e.x0 - 24 && bx.y0 < e.y1 + 12 && bx.y1 > e.y0 - 80;
      });
      const place = (id, scale, rise, gap, o = {}) => {
        const a = Lab.asset(id), b = Lab.field(a).box;
        let x = 0, y = 0, found = false;
        // Keep every step hookable (rise ≤ 185, gap ≤ 150). Shrink the piece if it can't fit.
        search: for (let shrink = 0; shrink < 4; shrink++, scale *= .82) {
          for (let lift = 0; rise + lift * 25 <= 185; lift++) {
            const topY = prev.box.y0 - rise - lift * 25;
            y = topY - b.y0 * scale;
            for (let attempt = 0; attempt < 8; attempt++) {
              const dir = attempt % 2 ? -side : side;
              const g = Math.min(150, gap + Math.floor(attempt / 2) * 40) - (attempt > 5 ? 120 : 0);
              x = dir > 0 ? prev.box.x1 + g - b.x0 * scale : prev.box.x0 - g - b.x1 * scale;
              if (x + b.x1 * scale > 440 || x + b.x0 * scale < -440) continue;
              const bx = { x0: x + b.x0 * scale, x1: x + b.x1 * scale, y0: y + b.y0 * scale, y1: y + b.y1 * scale };
              if (!overlaps(bx)) { side = dir; found = true; break search; }
            }
          }
        }
        if (!found) { scale /= .82 ** 4; y = prev.box.y0 - rise - b.y0 * scale; x = clamp(x, -440 - b.x0 * scale, 440 - b.x1 * scale); }
        const p = world.add(new Prop(id, x, y, { scale, solid: true, ...o }));
        chain.push(p);
        prev = { box: p.box(), prop: p };
        if (rand() < .6) side = -side;
        return p;
      };

      // Start: a low step off the mat.
      place('gym-plum-trapezoid-volume', .8, 75, 60);
      game.sections.forEach((s, si) => {
        const mid = (s.y0 + s.y1) / 2;
        let landmarkDone = !s.landmark, extras = [...(s.extra || [])];
        while (prev.box.y0 > s.y1 + 60) {
          const d = clamp(-prev.box.y0 / -top, 0, 1);
          const rise = 80 + rand() * (40 + 60 * d);
          const gap = 15 + rand() * (40 + 70 * d);
          if (!landmarkDone && prev.box.y0 < mid + 160) {
            const a = Lab.asset(s.landmark);
            const scale = Math.min(.8, 280 / a.worldSize[0], 260 / a.worldSize[1]);
            place(s.landmark, scale, Math.min(rise, 120), gap, { project: s.project, tag: s.key === 'summit' ? 'finish' : null });
            if (s.key === 'summit') finishProp = prev.prop;
            landmarkDone = true;
            continue;
          }
          if (extras.length && rand() < .3) {
            const [id, project] = extras.shift();
            const a = Lab.asset(id);
            place(id, Math.min(1.5, 130 / Math.max(...a.worldSize)), rise, gap, { project });
            continue;
          }
          if (s.key === 'summit' && landmarkDone) break;
          const [id, scale] = pick(fillers);
          place(id, scale * (.9 + rand() * .2), rise, gap);
        }
        // make sure every project object appears
        for (const [id, project] of extras) {
          const a = Lab.asset(id);
          place(id, Math.min(1.5, 130 / Math.max(...a.worldSize)), 90, 30, { project });
        }
      });
      if (!finishProp) { place('summit-crag', .5, 110, 40, { tag: 'finish' }); finishProp = prev.prop; }
      spawns = game.sections.map(s => chain.find(p => p.box().y0 < s.y0 - 20) || chain[0]);
      return world;
    },

    reset() {
      Object.assign(body, { x: -150, y: -BAG_R, vx: 0, vy: 0 });
      Object.assign(axe, { mx: 100, my: 10, contact: null });
      axe.hx = body.x + axe.mx; axe.hy = body.y + PIVOT_Y + axe.my;
    },

    teleport(lab, i) {
      const p = spawns[i], b = p.box();
      const x = (b.x0 + b.x1) / 2;
      const topY = p.topAt(x);
      Object.assign(body, { x, y: (isNaN(topY) ? b.y0 : topY) - BAG_R - 4, vx: 0, vy: 0 });
      Object.assign(axe, { mx: 60, my: -100, contact: null });
      axe.hx = body.x + axe.mx; axe.hy = body.y + PIVOT_Y + axe.my;
    },

    state: { body, axe, get chain() { return chain; } },
    focus: () => ({ x: body.x, y: body.y }),

    step(lab, dt) {
      const sub = 2, h = dt / sub;
      const t = k => tune[k].value;
      const world = lab.world;
      for (let n = 0; n < sub; n++) {
        // mouse moves the axe target around the pivot
        axe.mx += lab.mouse.stepDx * t('sens') / sub;
        axe.my += lab.mouse.stepDy * t('sens') / sub;
        const l = Math.hypot(axe.mx, axe.my), R = t('reach');
        if (l > R) { axe.mx *= R / l; axe.my *= R / l; }
        else if (l < MIN_REACH) { const k = MIN_REACH / (l || 1); axe.mx = (axe.mx || 1) * k; axe.my *= k; }

        // free body prediction
        body.vy += t('gravity') * h;
        body.vx *= Math.exp(-.1 * h);
        const px = body.x + body.vx * h, py = body.y + body.vy * h;
        const tx = px + axe.mx, ty = py + PIVOT_Y + axe.my;

        let carried = false;
        if (axe.contact) {
          const c = axe.contact;
          const [nx, ny] = world.normal(c.x, c.y);
          const dx = tx - c.x, dy = ty - c.y;
          const dn = dx * nx + dy * ny;
          if (dn > 1.2 || world.sdf(c.x, c.y) > HEAD_R + 4) {
            axe.contact = null;
          } else {
            // Coulomb friction: pressing harder into the surface lets the head hold against more sideways pull.
            const tX = dx - nx * dn, tY = dy - ny * dn, tl = Math.hypot(tX, tY);
            const slide = Math.max(0, tl - t('bite') * Math.max(0, -dn) - t('stick'));
            let cx = c.x, cy = c.y;
            if (tl > 0 && slide > 0) { cx += tX / tl * slide; cy += tY / tl * slide; }
            const d = world.sdf(cx, cy) - HEAD_R;
            const [mx2, my2] = world.normal(cx, cy);
            cx -= mx2 * d; cy -= my2 * d;
            c.x = cx; c.y = cy;
            axe.hx = cx; axe.hy = cy;
            // the body goes wherever keeps the axe where the mouse says
            const bx = cx - axe.mx, by = cy - axe.my - PIVOT_Y;
            let vx = (bx - body.x) / h, vy = (by - body.y) / h;
            const sp = Math.hypot(vx, vy), max = t('fling');
            if (sp > max) { vx *= max / sp; vy *= max / sp; }
            body.vx = vx; body.vy = vy;
            body.x += vx * h; body.y += vy * h;
            carried = true;
          }
        }
        if (!carried) {
          body.x = px; body.y = py;
          // sweep the head toward its target and bite on first contact
          const sx = axe.hx, sy = axe.hy, ex = body.x + axe.mx, ey = body.y + PIVOT_Y + axe.my;
          const dist = Math.hypot(ex - sx, ey - sy), steps = Math.max(1, Math.ceil(dist / 4));
          let hit = false;
          for (let k = 1; k <= steps; k++) {
            const x = sx + (ex - sx) * k / steps, y = sy + (ey - sy) * k / steps;
            const d = world.sdf(x, y);
            if (d < HEAD_R) {
              const [nx, ny] = world.normal(x, y);
              axe.hx = x + nx * (HEAD_R - d); axe.hy = y + ny * (HEAD_R - d);
              axe.contact = { x: axe.hx, y: axe.hy };
              hit = true;
              if (Math.hypot(body.vx, body.vy) > 500 || dist > 30) lab.puff(axe.hx, axe.hy);
              break;
            }
          }
          if (!hit) { axe.hx = ex; axe.hy = ey; }
        }

        // the bag collides with the world
        const pos = { x: body.x, y: body.y }, v = { x: body.vx, y: body.vy };
        const c = world.collide(pos, v, BAG_R, h, { friction: t('bagFriction'), bounce: t('bounce') });
        body.supported = !!(c && c.ny < -.45);
        if (c && c.vn < -900) lab.puff(pos.x, pos.y + BAG_R * .6, true);
        body.x = pos.x; body.y = pos.y; body.vx = v.x; body.vy = v.y;
        if (body.supported && !axe.contact) { body.vx *= Math.exp(-6 * h); }
      }
      if (finishProp && body.supported && body.y < finishProp.box().y0 + 30 && Math.abs(body.x - finishProp.x) < finishProp.w / 2) lab.finish();
      lab.report(body.y, body.supported || !!axe.contact);
    },

    render(ctx, lab) {
      const pivot = { x: body.x, y: body.y + PIVOT_Y };
      const dx = axe.hx - pivot.x, dy = axe.hy - pivot.y, l = Math.hypot(dx, dy) || 1;
      const ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
      // handle
      const butt = { x: pivot.x - ux * 22, y: pivot.y - uy * 22 };
      Lab.stroke(ctx, [butt, { x: axe.hx, y: axe.hy }], '#2c2724', 8);
      Lab.stroke(ctx, [butt, { x: axe.hx, y: axe.hy }], '#b07a45', 5);
      // head: pick on one side, adze on the other
      ctx.fillStyle = '#2c2724';
      ctx.beginPath();
      ctx.moveTo(axe.hx + nx * 15 - ux * 3, axe.hy + ny * 15 - uy * 3);
      ctx.lineTo(axe.hx + nx * 15 + ux * 6, axe.hy + ny * 15 + uy * 6);
      ctx.lineTo(axe.hx + ux * 6, axe.hy + uy * 6);
      ctx.quadraticCurveTo(axe.hx - nx * 18 + ux * 4, axe.hy - ny * 18 + uy * 4, axe.hx - nx * 30 - ux * 10, axe.hy - ny * 30 - uy * 10);
      ctx.quadraticCurveTo(axe.hx - nx * 14 - ux * 3, axe.hy - ny * 14 - uy * 3, axe.hx - ux * 5, axe.hy - uy * 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = axe.contact ? '#f1d27a' : '#9aa3a0';
      ctx.beginPath(); ctx.arc(axe.hx, axe.hy, 3.2, 0, 7); ctx.fill();
      // climber in the bag, both hands on the handle
      const hands = [{ x: pivot.x + ux * 14, y: pivot.y + uy * 14 }, { x: pivot.x + ux * 36, y: pivot.y + uy * 36 }];
      const lean = clamp(ux * 6, -6, 6);
      Lab.drawClimber(ctx, {
        hip: { x: body.x, y: body.y - 6 }, chest: { x: body.x + lean, y: body.y - 34 },
        hands, feet: [{ x: body.x - 6, y: body.y + 14 }, { x: body.x + 6, y: body.y + 14 }], active: -1, closed: [true, true]
      });
      const bag = Lab.asset('climbing-chalk-bag');
      const s = 1.05;
      ctx.drawImage(bag.img, body.x - bag.worldSize[0] * s / 2, body.y - bag.worldSize[1] * s * .42, bag.worldSize[0] * s, bag.worldSize[1] * s);
      // reach ring, faint
      ctx.save();
      ctx.setLineDash([2, 7]); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(pivot.x, pivot.y, tune.reach.value, 0, 7); ctx.stroke();
      ctx.restore();
    }
  };

  Lab.start(game).catch(err => { console.error(err); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${err.stack}</pre>`); });
})();
