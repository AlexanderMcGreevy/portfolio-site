/* cloth-bg.js: the main page's background grid, drawn as a cloth that lifts under the mouse.
   A lattice of points, each with a height and a velocity: pulled toward a soft hill at the cursor
   (stiffness), coupled to its neighbours so movement spreads as small waves, and slowed by damping.
   Lifted points shift up the screen and their lines brighten to the accent green.

   ClothBG.mount() adds a fixed canvas behind the page and marks <html class="cloth"> so the page's
   static CSS grid steps aside. It does nothing on touch screens, with reduced motion or without WebGL2,
   so those keep the plain CSS grid.

   Keeping it cheap:
   - the lines are drawn with WebGL: each segment is one instance of a small quad, and the whole grid is a
     single draw call. (A 2D canvas stroking the same few thousand anti-aliased segments cost the GPU ~30 ms
     a frame at 2x, which held the page near 20 fps whenever the mouse moved.)
   - the canvas is one grid row taller than the window and slides with a CSS transform as you scroll,
     so the flat grid never has to be redrawn for scrolling (the grid repeats every row)
   - the loop stops itself once the cloth is still, and the last frame stays on screen */
(function () {
  // tuned in mockups/bg/cloth.html
  const CFG = { sp: 28, lift: 1.5, size: 180, K: 110, D: 13.5, T: 440 };
  const ACC = '124,242,154', BASE = '160,255,170', LIFT_PX = 24, PAR = .14;
  const LW = .8;   // line width in CSS px
  const NB = 12;   // brightness steps; step 4 is the resting grid (the page's --line colour), above it the lines turn green
  const COL = [];  // premultiplied rgba per step
  for (let b = 0; b < NB; b++) {
    const [rgb, a] = b <= 4 ? [BASE, .1] : [ACC, .12 + (b - 4) / (NB - 5) * .62];
    COL.push(rgb.split(',').map(c => c / 255 * a).concat(a));
  }
  const DOT = ACC.split(',').map(c => c / 255 * .8).concat(.8);

  /* one quad per segment, from a to b, half-width w (CSS px), with a soft edge one device pixel wide */
  const VS = `#version 300 es
  in vec2 q; in vec4 ab; in float w; in vec4 col;
  uniform vec2 res; uniform float dpr;
  out float d; out float hw; out vec4 c;
  void main() {
    vec2 a = ab.xy, b = ab.zw, t = b - a; float L = length(t); t = L > 0. ? t / L : vec2(1., 0.);
    vec2 n = vec2(-t.y, t.x);
    float wd = w * dpr; float k = wd < .5 ? wd / .5 : 1.;   // thinner than a device pixel: draw one, fainter
    hw = max(wd, .5); float e = (hw + 1.) / dpr;          // reach of the quad across the line, CSS px
    vec2 p = mix(a, b, q.x) + n * q.y * e;
    d = q.y * (hw + 1.); c = col * k;
    gl_Position = vec4(p / res * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  }`;
  const FS = `#version 300 es
  precision mediump float;
  in float d; in float hw; in vec4 c; out vec4 o;
  void main() { o = c * clamp(hw + .5 - abs(d), 0., 1.); }`;

  function mount() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const cv = document.createElement('canvas');
    cv.className = 'clothbg'; cv.setAttribute('aria-hidden', 'true');
    const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'default' });
    if (!gl) return null;
    let G = null;   // the program, buffers and uniform locations; rebuilt after a lost context
    function setup() {
      const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
      const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg);
      if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) return null;
      gl.useProgram(pg);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const at = n => gl.getAttribLocation(pg, n);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at('q')); gl.vertexAttribPointer(at('q'), 2, gl.FLOAT, false, 0, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      // per instance: a.xy b.xy, half-width, premultiplied rgba = 9 floats
      [['ab', 4, 0], ['w', 1, 16], ['col', 4, 20]].forEach(([n, size, off]) => {
        const l = at(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 36, off); gl.vertexAttribDivisor(l, 1);
      });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      return { ib, cap: 0, res: gl.getUniformLocation(pg, 'res'), dpr: gl.getUniformLocation(pg, 'dpr') };
    }
    G = setup();
    if (!G) return null;
    document.body.prepend(cv);
    document.documentElement.classList.add('cloth');

    let W = 0, H = 0, CH = 0, dpr = 1, par = scrollY * PAR, now = 0, last = 0, raf = 0;
    const M = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: 0, ton: 0 };
    const ripples = [];
    const F = { active: false };
    let inst = new Float32Array(0);   // instance data, grown as needed

    function reset() {
      const sp = CFG.sp; F.C = Math.ceil(W / sp) + 3; F.R = Math.ceil(H / sp) + 4; const n = F.C * F.R;
      F.h = new Float32Array(n); F.v = new Float32Array(n); F.t = new Float32Array(n); F.X = new Float32Array(n); F.Y = new Float32Array(n);
      // line up with the CSS grid it replaces (background-position: center, top at -scroll*PAR)
      F.ox = ((W / 2 - sp / 2) % sp) - sp; F.row0 = null;
      const need = (2 * n + n) * 9; if (inst.length < need) inst = new Float32Array(need);   // two segments and a dot per point at most
    }
    function resize() {
      // clientWidth, not innerWidth: the canvas is 100% of the area beside any scrollbar
      dpr = Math.min(2, devicePixelRatio || 1); W = document.documentElement.clientWidth || innerWidth; H = innerHeight; CH = H + CFG.sp;
      cv.style.height = CH + 'px';
      cv.width = Math.round(W * dpr); cv.height = Math.round(CH * dpr);
      reset(); slide(); wake();
    }
    /* the scroll phase within one row: the canvas slides up by it, and the rows themselves step once per row */
    function phase() { const sp = CFG.sp; return par - Math.floor(par / sp) * sp; }
    function slide() { cv.style.transform = 'translate3d(0,' + (-phase()).toFixed(2) + 'px,0)'; }

    /* advance the springs; returns whether anything is still moving, and records in F.active whether any point isn't flat */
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
            const r = ripples[q], a = now - r.t, dx = x - r.x, dy = y - r.y, d = Math.sqrt(dx * dx + dy * dy) - a * 520;
            if (d > -140 && d < 140) h += .75 * Math.exp(-d * d / 3000) * Math.exp(-a * 1.5);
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
      // anything lifted, moving, or about to be pulled up
      let act = false;
      for (let k = 0; k < n; k++) { const h = hh[k], v = vv[k]; if (h > .0015 || h < -.0015 || v > .01 || v < -.01 || t[k] > .0015) { act = true; break; } }
      F.active = act;
      // still moving if the cursor is, if the hill is fading in or out, if a ripple is out, or if any point is
      // moving or still being pushed (with the waves a point rests where its neighbours hold it, not at the target)
      return ripples.length > 0 || Math.abs(M.tx - M.x) + Math.abs(M.ty - M.y) > .2 || Math.abs(M.ton - M.on) > .002 || maxV > .01 || maxA > .05;
    }
    /* the whole grid, every frame it runs: the GPU makes light work of a few thousand quads */
    function draw() {
      if (!G) return;
      const sp = CFG.sp, C = F.C, R = F.R, h = F.h, X = F.X, Y = F.Y, cx = W / 2, D = inst, hw = LW / 2;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
        const k = i * C + j, x = F.ox + j * sp, hv = h[k];
        X[k] = x + (x - cx) * hv * .018; Y[k] = (i - 1) * sp - hv * LIFT_PX;
      }
      let o = 0;
      const put = (ax, ay, bx, by, w, c) => { D[o] = ax; D[o + 1] = ay; D[o + 2] = bx; D[o + 3] = by; D[o + 4] = w; D[o + 5] = c[0]; D[o + 6] = c[1]; D[o + 7] = c[2]; D[o + 8] = c[3]; o += 9; };
      const seg = (a, c) => { const v = (Math.abs(h[a]) + Math.abs(h[c])) * .375; put(X[a], Y[a], X[c], Y[c], hw, COL[Math.min(NB - 1, Math.round(4 + v * NB))]); };
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const k = i * C + j; if (j < C - 1) seg(k, k + 1); if (i < R - 1) seg(k, k + C); }
      for (let k = 0; k < C * R; k++) if (Math.abs(h[k]) > .35) put(X[k] - 1.25, Y[k], X[k] + 1.25, Y[k], 1.25, DOT);   // a 2.5px square
      gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(G.res, W, CH); gl.uniform1f(G.dpr, dpr);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.ib);
      if (o > G.cap) { G.cap = D.length; gl.bufferData(gl.ARRAY_BUFFER, D.byteLength, gl.DYNAMIC_DRAW); }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, o);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o / 9);
    }

    function frame(t) {
      raf = 0;
      if (window.portfolioCovered) { last = 0; return; }
      const dt = Math.min(.033, last ? (t - last) / 1000 : .016); last = t; now = t / 1000;
      const fm = Math.min(1, dt * 11);
      M.x += (M.tx - M.x) * fm; M.y += (M.ty - M.y) * fm; M.on += (M.ton - M.on) * Math.min(1, dt * 4);
      if (Math.abs(M.ton - M.on) < .002) M.on = M.ton;
      while (ripples.length && now - ripples[0].t > 2.6) ripples.shift();
      const moving = step(dt); slide(); draw();
      if (moving) raf = requestAnimationFrame(frame); else last = 0;   // flat and idle: stop until something happens
    }
    document.addEventListener('portfolio-cover', wake);
    // a lost context (GPU reset, too many contexts) comes back blank: rebuild and draw again
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); G = null; });
    cv.addEventListener('webglcontextrestored', () => { G = setup(); wake(); });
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
      ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() / 1000 }); if (ripples.length > 6) ripples.shift(); wake();
    });
    // scrolling slides the canvas straight away; the cloth only needs to run if something on it is lifted or
    // the cursor is over the page (the grid moving under a still cursor changes what it pushes up)
    addEventListener('scroll', () => { par = scrollY * PAR; slide(); if (M.on > 0 || F.active || ripples.length) wake(); }, { passive: true });
    addEventListener('resize', resize);
    resize();
    return { destroy() { cancelAnimationFrame(raf); cv.remove(); document.documentElement.classList.remove('cloth'); } };
  }

  window.ClothBG = { mount };
})();
