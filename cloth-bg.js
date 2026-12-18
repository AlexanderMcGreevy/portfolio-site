/* cloth-bg.js: the main page's background grid, drawn as a cloth that lifts under the mouse.
   A lattice of points, each with a height and a velocity: pulled toward a soft hill at the cursor
   (stiffness), coupled to its neighbours so movement spreads as small waves, and slowed by damping.
   Lifted points shift up the screen and their lines brighten to the accent green.

   ClothBG.mount() adds a fixed canvas behind the page and marks <html class="cloth"> so the page's
   static CSS grid steps aside. It does nothing on touch screens or with reduced motion, so those keep
   the plain CSS grid.

   Keeping it cheap:
   - the canvas is one grid row taller than the window and slides with a CSS transform as you scroll,
     so the flat grid never has to be redrawn for scrolling (the grid repeats every row)
   - each frame clears and redraws only the patch around the points that are lifted or moving
     (plus wherever they were last frame), not the whole canvas
   - the loop stops itself once the cloth is still */
(function () {
  // tuned in mockups/bg/cloth.html
  const CFG = { sp: 28, lift: 1.5, size: 180, K: 110, D: 13.5, T: 440 };
  const ACC = '124,242,154', BASE = '160,255,170', LIFT_PX = 24, PAR = .14;
  const PAD = 3;   // cells of margin around the active patch: covers how far a lifted line can be displaced

  function mount() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const cv = document.createElement('canvas');
    cv.className = 'clothbg'; cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    const ctx = cv.getContext('2d');
    document.documentElement.classList.add('cloth');

    let W = 0, H = 0, CH = 0, dpr = 1, par = scrollY * PAR, now = 0, last = 0, raf = 0, full = true, prev = null;
    const M = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: 0, ton: 0 };
    const ripples = [];
    const F = { box: null };

    function reset() {
      const sp = CFG.sp; F.C = Math.ceil(W / sp) + 3; F.R = Math.ceil(H / sp) + 4; const n = F.C * F.R;
      F.h = new Float32Array(n); F.v = new Float32Array(n); F.t = new Float32Array(n); F.X = new Float32Array(n); F.Y = new Float32Array(n);
      // line up with the CSS grid it replaces (background-position: center, top at -scroll*PAR)
      F.ox = ((W / 2 - sp / 2) % sp) - sp; F.row0 = null; full = true; prev = null;
    }
    function resize() {
      // clientWidth, not innerWidth: the canvas is 100% of the area beside any scrollbar
      dpr = Math.min(2, devicePixelRatio || 1); W = document.documentElement.clientWidth || innerWidth; H = innerHeight; CH = H + CFG.sp;
      cv.style.height = CH + 'px';
      cv.width = Math.round(W * dpr); cv.height = Math.round(CH * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      reset(); slide(); wake();
    }
    /* the scroll phase within one row: the canvas slides up by it, and the rows themselves step once per row */
    function phase() { const sp = CFG.sp; return par - Math.floor(par / sp) * sp; }
    function slide() { cv.style.transform = 'translate3d(0,' + (-phase()).toFixed(2) + 'px,0)'; }

    /* advance the springs; returns whether anything is still moving, and records the active patch in F.box */
    function step(dt) {
      const sp = CFG.sp, C = F.C, R = F.R, r0 = Math.floor(par / sp);
      // rows belong to the page, so when the parallax passes a whole row, shift the state with it
      if (F.row0 !== null && r0 !== F.row0) {
        const d = r0 - F.row0, h = new Float32Array(C * R), v = new Float32Array(C * R);
        for (let i = 0; i < R; i++) { const o = i + d; if (o < 0 || o >= R) continue; h.set(F.h.subarray(o * C, o * C + C), i * C); v.set(F.v.subarray(o * C, o * C + C), i * C); }
        F.h = h; F.v = v;
      }
      F.row0 = r0; F.oy = r0 * sp - par - sp;   // screen y of row 0
      const sig2 = (CFG.size * .55) ** 2, amp = M.on, t = F.t;
      for (let i = 0; i < R; i++) {
        const y = F.oy + i * sp;
        for (let j = 0; j < C; j++) {
          const x = F.ox + j * sp; let h = 0;
          if (amp > .002) { const dx = x - M.x, dy = y - M.y, d2 = dx * dx + dy * dy; if (d2 < 9 * sig2) h = amp * Math.exp(-d2 / (2 * sig2)); }
          for (let q = 0; q < ripples.length; q++) {
            const r = ripples[q], a = now - r.t, dx = x - r.x, dy = y - r.y;
            // a ring, or (band) two straight fronts running out sideways, fading above and below the band
            const d = (r.band ? Math.abs(dx) : Math.sqrt(dx * dx + dy * dy)) - a * 520;
            if (d > -140 && d < 140) h += .75 * r.s * Math.exp(-d * d / 3000) * Math.exp(-a * 1.5) * (r.band ? Math.exp(-dy * dy / (2 * r.band * r.band)) : 1);
          }
          t[i * C + j] = h * CFG.lift;
        }
      }
      const hh = F.h, vv = F.v, K = CFG.K, Dm = CFG.D, Tn = CFG.T, n = C * R, sub = 2, hd = dt / sub;
      let maxA = 0, maxV = 0;
      for (let s = 0; s < sub; s++) {
        for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
          const k = i * C + j, c = hh[k];
          const lap = (j > 0 ? hh[k - 1] : 0) + (j < C - 1 ? hh[k + 1] : 0) + (i > 0 ? hh[k - C] : 0) + (i < R - 1 ? hh[k + C] : 0) - 4 * c;
          const a = K * (t[k] - c) + Tn * lap - Dm * vv[k];
          vv[k] += a * hd;
          if (s === sub - 1) { const aa = a < 0 ? -a : a, av = vv[k] < 0 ? -vv[k] : vv[k]; if (aa > maxA) maxA = aa; if (av > maxV) maxV = av; }
        }
        for (let k = 0; k < n; k++) hh[k] += vv[k] * hd;
      }
      // the patch that isn't flat: anything lifted, moving, or about to be pulled up
      let i0 = R, i1 = -1, j0 = C, j1 = -1;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
        const k = i * C + j, h = hh[k], v = vv[k], tt = t[k];
        if (h > .0015 || h < -.0015 || v > .01 || v < -.01 || tt > .0015) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
      }
      F.box = i1 < 0 ? null : boxPx(i0, i1, j0, j1);
      // still moving if the cursor is, if the hill is fading in or out, if a ripple is out, or if any point is
      // moving or still being pushed (with the waves a point rests where its neighbours hold it, not at the target)
      return ripples.length > 0 || Math.abs(M.tx - M.x) + Math.abs(M.ty - M.y) > .2 || Math.abs(M.ton - M.on) > .002 || maxV > .01 || maxA > .05;
    }
    /* grid cells -> a rectangle in canvas pixels (canvas y has the scroll phase taken out), snapped to device pixels */
    function boxPx(i0, i1, j0, j1) {
      const sp = CFG.sp, m = PAD * sp, snap = v => Math.floor(v * dpr) / dpr;
      const x0 = Math.max(0, snap(F.ox + j0 * sp - m)), x1 = Math.min(W, snap(F.ox + j1 * sp + m) + 1 / dpr);
      const y0 = Math.max(0, snap((i0 - 1) * sp - m)), y1 = Math.min(CH, snap((i1 - 1) * sp + m) + 1 / dpr);
      return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
    }

    const union = (a, b) => a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : a || b;
    let touched = null;   // everything drawn since the cloth was last flat
    function draw(settled) {
      // redraw the union of where the active patch is now and where it was last frame. Points that leave the
      // patch can still be lifted by a hair, so once the cloth settles, repaint everything it touched, flat
      let r = full ? [0, 0, W, CH] : union(prev, F.box);
      touched = union(touched, r);
      if (settled) { r = touched; touched = null; }
      prev = F.box; full = false;
      if (!r) return;
      const sp = CFG.sp, C = F.C, R = F.R, h = F.h, X = F.X, Y = F.Y, cx = W / 2;
      // only the rows and columns that can reach the patch
      const ja = Math.max(0, Math.floor((r[0] - F.ox) / sp) - PAD), jb = Math.min(C - 1, Math.ceil((r[2] - F.ox) / sp) + PAD);
      const ia = Math.max(0, Math.floor(r[1] / sp) + 1 - PAD), ib = Math.min(R - 1, Math.ceil(r[3] / sp) + 1 + PAD);
      for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) {
        const k = i * C + j, x = F.ox + j * sp, hv = h[k];
        X[k] = x + (x - cx) * hv * .018; Y[k] = (i - 1) * sp - hv * LIFT_PX;
      }
      // lines bucketed by brightness, so the patch is a dozen strokes
      const NB = 12, paths = []; for (let b = 0; b < NB; b++) paths.push(new Path2D());
      const seg = (a, c) => { const v = (Math.abs(h[a]) + Math.abs(h[c])) * .375; const b = Math.min(NB - 1, Math.round(4 + v * NB)); paths[b].moveTo(X[a], Y[a]); paths[b].lineTo(X[c], Y[c]); };
      for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) { const k = i * C + j; if (j < jb) seg(k, k + 1); if (i < ib) seg(k, k + C); }
      ctx.save(); ctx.beginPath(); ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.clip();
      ctx.clearRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.lineWidth = .8;
      // bucket 4 is the resting grid, the same colour as the page's --line; above it the lines turn green
      for (let b = 4; b < NB; b++) { ctx.strokeStyle = b === 4 ? `rgba(${BASE},.1)` : `rgba(${ACC},${(.12 + (b - 4) / (NB - 5) * .62).toFixed(3)})`; ctx.stroke(paths[b]); }
      const dots = new Path2D(); let any = false;
      for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) { const k = i * C + j; if (Math.abs(h[k]) > .35) { dots.rect(X[k] - 1.25, Y[k] - 1.25, 2.5, 2.5); any = true; } }
      if (any) { ctx.fillStyle = `rgba(${ACC},.8)`; ctx.fill(dots); }
      ctx.restore();
    }

    function frame(t) {
      raf = 0;
      if (window.portfolioCovered) { last = 0; return; }
      const dt = Math.min(.033, last ? (t - last) / 1000 : .016); last = t; now = t / 1000;
      const fm = Math.min(1, dt * 11);
      M.x += (M.tx - M.x) * fm; M.y += (M.ty - M.y) * fm; M.on += (M.ton - M.on) * Math.min(1, dt * 4);
      if (Math.abs(M.ton - M.on) < .002) M.on = M.ton;
      while (ripples.length && now - ripples[0].t > 2.6) ripples.shift();
      const moving = step(dt); slide(); draw(!moving);
      if (moving) raf = requestAnimationFrame(frame); else last = 0;   // flat and idle: stop until something happens
    }
    document.addEventListener('portfolio-cover', wake);
    function wake() { if (!raf && !window.portfolioCovered) raf = requestAnimationFrame(frame); }

    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      M.tx = e.clientX; M.ty = e.clientY; M.ton = 1; if (M.x < -1e3) { M.x = M.tx; M.y = M.ty; } wake();
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { M.ton = 0; wake(); });
    addEventListener('blur', () => { M.ton = 0; wake(); });
    // a click on empty background sends a ripple out; clicks on anything interactive don't
    addEventListener('pointerdown', e => {
      const el = e.target;
      if (e.pointerType !== 'mouse' || (el instanceof Element && el.closest('a,button,input,select,textarea,label,summary,dialog,canvas,[tabindex]'))) return;
      ripple(e.clientX, e.clientY);
    });
    // a ring spreading out from x, y (viewport px); strength scales its height (1 = a background click).
    // band (px) makes it sideways instead: two vertical fronts moving left and right, about that tall
    function ripple(x, y, s = 1, band = 0) { ripples.push({ x, y, s, band, t: performance.now() / 1000 }); if (ripples.length > 6) ripples.shift(); wake(); }
    // scrolling slides the canvas straight away; the cloth only needs to run if something on it is lifted or
    // the cursor is over the page (the grid moving under a still cursor changes what it pushes up)
    addEventListener('scroll', () => { par = scrollY * PAR; slide(); if (M.on > 0 || F.box || ripples.length) wake(); }, { passive: true });
    addEventListener('resize', resize);
    resize();
    return { ripple, destroy() { cancelAnimationFrame(raf); cv.remove(); document.documentElement.classList.remove('cloth'); } };
  }

  window.ClothBG = { mount };
})();
