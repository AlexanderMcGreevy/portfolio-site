/* Level solvers for the lab games. Each one plays the real game physics with simple input policies
   and does a best-first search upward, to prove a level can be finished after it changes.
   Usage in the console on a game page: await fetch('dev/solvers.js').then(r => r.text()).then(eval); solve();
   Returns the highest point reached in metres, the number of moves, and whether the summit was reached. */
(() => {
  const dt = 1 / 120;
  function search(start, expand, key, opts = {}) {
    const g = __g, game = g.game, t0 = performance.now();
    window.__trace = [];
    const seen = new Set([key(start)]), open = [start];
    let best = start, expanded = 0;
    while (open.length && expanded < (opts.max || 500)) {
      open.sort((a, b) => a.y - b.y);
      const n = open.shift(); expanded++;
      if (n.y < best.y) best = n;
      if (n.y < (opts.goal ?? game.top + 420)) break;
      const kids = expand(n);
      (window.__trace = window.__trace || []).push([n.x | 0, n.y | 0, +(n.phi ?? 0).toFixed(2), kids.length, kids.map(k => [k.x | 0, k.y | 0])]);
      for (const r of kids) {
        const k = key(r); if (seen.has(k)) continue; seen.add(k);
        if (r.y < n.y + (opts.drop || 350)) open.push({ ...r, d: n.d + 1, from: n });
      }
    }
    g.keys.clear(); g.restart();
    return { metres: +(-best.y / 40).toFixed(1), moves: best.d, expanded, summit: best.y < (opts.goal ?? game.top + 420), ms: Math.round(performance.now() - t0), best };
  }

  const solvers = {
    Boing() {
      const g = __g, game = g.game, P = game.state.P;
      const sim = (node, th, charge) => {
        Object.assign(P, { phase: 'loaded', foot: { x: node.x, y: node.y, mat: node.mat, n0: th }, th, held: 0, charge: 0, len: 58, spin: 0, cool: 0, vx: 0, vy: 0 });
        g.keys.clear(); if (charge > 0) g.keys.add('Space');
        let launched = false;
        for (let i = 0; i < 420; i++) {
          if (P.phase === 'loaded') { if (!launched && charge > 0 && P.charge >= charge) g.keys.delete('Space'); }
          else { launched = true; g.keys.delete('Space'); g.keys.delete('KeyA'); g.keys.delete('KeyD'); if (P.th > .06) g.keys.add('KeyA'); else if (P.th < -.06) g.keys.add('KeyD'); }
          game.step(g, dt);
          if (launched && P.phase === 'loaded') { g.keys.clear(); return { x: P.foot.x, y: P.foot.y, mat: P.foot.mat }; }
        }
        g.keys.clear(); return null;
      };
      game.reset(g); let start = null;
      for (let i = 0; i < 400 && !start; i++) { game.step(g, dt); if (P.phase === 'loaded') start = { x: P.foot.x, y: P.foot.y, mat: P.foot.mat, d: 0 }; }
      return search(start, n => {
        const out = [];
        for (let th = -.9; th <= .91; th += .15) for (const c of [0, .35, .7, 1]) { const r = sim(n, th, c); if (r) out.push(r); }
        return out;
      }, n => Math.round(n.x / 20) + ',' + Math.round(n.y / 20), { goal: game.top + 380 });
    },
    Chalk() {
      const g = __g, game = g.game, P = game.state.P, T = game.tune;
      const sim = (n, ang, k) => {
        Object.assign(P, { x: n.x, y: n.y, stuck: n.st, rest: 0, vx: 0, vy: 0, aim: null, kbAim: false });
        const sp = T.minPower.value + (T.maxPower.value - T.minPower.value) * k;
        P.vx = Math.cos(ang) * sp; P.vy = Math.sin(ang) * sp;
        if (P.stuck) { P.x += P.stuck.nx * 2; P.y += P.stuck.ny * 2; }
        P.stuck = null; P.leftAt = g.time;
        for (let i = 0; i < 300; i++) {
          game.step(g, dt); g.time += dt;
          if (P.stuck || P.rest > .25) return { x: P.x, y: P.y, st: P.stuck ? { ...P.stuck } : { nx: 0, ny: -1, mat: 'ice' } };
        }
        return null;
      };
      game.reset(g);
      return search({ x: P.x, y: P.y, st: P.stuck, d: 0 }, n => {
        const out = [];
        for (let a = 0; a < 24; a++) for (const k of [.25, .45, .65, .85, 1]) { const r = sim(n, -Math.PI + .06 + a / 23 * (Math.PI - .12), k); if (r) out.push(r); }
        return out;
      }, n => Math.round(n.x / 12) + ',' + Math.round(n.y / 12));
    }
  };
  // Tether: from a spot in the air, fire at a rock above, hold, reel all the way in and let it settle.
  // That proves the slow hook-and-reel route exists; swinging is only ever a shortcut.
  solvers.Tether = () => {
    const g = __g, game = g.game, P = game.state.P, H = game.state.hook, T = g.terrain, rope = game.tune.rope.value;
    const sim = (n, tx, ty) => {
      Object.assign(P, { x: n.x, y: n.y, vx: 0, vy: 0 }); H.state = 'none'; H.anchors = [];
      g.keys.clear(); game.step(g, dt);
      g.mouse.wx = tx; g.mouse.wy = ty; g.keys.add('Mouse0');
      for (let i = 0; i < 40 && H.state !== 'attached'; i++) game.step(g, dt);
      if (H.state !== 'attached') { g.keys.clear(); return null; }
      g.keys.add('KeyW'); for (let i = 0; i < 150; i++) game.step(g, dt);
      g.keys.delete('KeyW'); for (let i = 0; i < 70; i++) game.step(g, dt);
      const out = H.state === 'attached' ? { x: P.x, y: P.y } : null;
      g.keys.clear();
      return out;
    };
    game.reset(g);
    return search({ x: P.x, y: P.y - 2, d: 0 }, n => {
      const cands = [];
      for (const p of T.polys) {
        if (p.mat !== 'rock' || p.box.x1 - p.box.x0 > 900 || p.box.y1 > n.y + 20 || p.box.y0 < n.y - rope) continue;
        for (const s of p.segs) {
          const mx = (s.ax + s.bx) / 2, my = (s.ay + s.by) / 2, d = Math.hypot(mx - n.x, my - n.y);
          if (d > rope - 10 || my > n.y - 30) continue;
          cands.push({ x: mx - s.nx, y: my - s.ny, k: my + d * .1 });
        }
      }
      cands.sort((a, b) => a.k - b.k);
      const out = [];
      for (const c of cands.slice(0, 18)) { const r = sim(n, c.x, c.y); if (r) out.push(r); }
      return out;
    }, n => Math.round(n.x / 25) + ',' + Math.round(n.y / 25), { goal: game.top + 330, max: 400 });
  };
  solvers.Twig = () => {
    const g = __g, game = g.game, S = game.state.S;
    const load = n => { Object.assign(S, { anchored: true, end: 0, ax: n.x, ay: n.y, phi: n.phi, w: 0, vx: 0, vy: 0, mat: 'rock' }); g.keys.clear(); game.step(g, dt); };
    const tapSwap = () => { g.keys.add('Space'); game.step(g, dt); g.keys.delete('Space'); game.step(g, dt); };
    const node = () => ({ x: S.ax, y: S.ay, phi: S.phi });
    const expand = n => {
      const out = [];
      for (const dir of ['KeyA', 'KeyD']) {
        // sweep: note every distinct grippable spot the free hand passes, then replay and grab at each
        load(n); g.keys.add(dir);
        const marks = [];
        for (let i = 0; i < 300; i++) {
          game.step(g, dt);
          const tc = S.touch;
          if (tc && Wall.MATERIALS[tc.mat].grip && Math.hypot(tc.x - n.x, tc.y - n.y) > 30 && marks.every(m => Math.hypot(m.x - tc.x, m.y - tc.y) > 25)) marks.push({ x: tc.x, y: tc.y, i });
        }
        g.keys.clear();
        for (const m of marks.slice(0, 10)) {
          load(n); g.keys.add(dir);
          for (let i = 0; i <= m.i; i++) game.step(g, dt);
          g.keys.delete(dir); tapSwap(); g.keys.clear();
          if (S.anchored && Math.hypot(S.ax - n.x, S.ay - n.y) > 30) out.push(node());
        }
        // flings: spin up, let go, hold Space to grab
        for (const spin of [.25, .45, .65, .85, 1.1, 1.4]) {
          load(n); g.keys.add(dir);
          for (let i = 0; i < spin / dt; i++) game.step(g, dt);
          g.keys.delete(dir); g.keys.add('KeyS'); game.step(g, dt); g.keys.delete('KeyS');
          if (S.anchored) { g.keys.clear(); continue; }
          g.keys.add('Space');
          for (let i = 0; i < 300 && !S.anchored; i++) game.step(g, dt);
          g.keys.clear(); game.step(g, dt);
          if (S.anchored) out.push(node());
        }
      }
      return out;
    };
    game.reset(g);
    return search({ x: S.ax, y: S.ay, phi: S.phi, d: 0 }, expand, n => Math.round(n.x / 18) + ',' + Math.round(n.y / 18), { max: 700, goal: game.top + 420 });
  };
  window.solve =() => solvers[__g.game.title]?.() ?? 'no solver for ' + __g.game.title;
})();
