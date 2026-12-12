/* hero-orbit mockups: experience "worlds" orbiting each other in the homepage hero.
   Plain WebGL, no library. Each world is a group of parts: lit faceted solids (with the homepage's glowing edge
   lines), emissive strokes (additive) and drifting motes. */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  /* ---------- tiny mat4 (column-major) ---------- */
  const M4 = {
    id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; },
    look(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    T(x, y, z) { const o = M4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    S(s) { const o = M4.id(); o[0] = o[5] = o[10] = s; return o; },
    RX(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    RY(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
    RZ(a) { const c = Math.cos(a), s = Math.sin(a), o = M4.id(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
    chain(...ms) { return ms.reduce((a, b) => M4.mul(a, b)); },
    apply(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; }
  };
  const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

  /* ---------- geometry builders. Vertex: pos3 nrm3 uv2 col3 line1 = 12 floats.
     line >= 0: quad-uv edge lines of that strength; 2..3: triangle (barycentric) lines; < 0: emissive ---------- */
  class Geo {
    constructor() { this.v = []; }
    vert(p, n, u, c, l) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], u[0], u[1], c[0], c[1], c[2], l); }
    tri(a, b, c, col, l, uvs, n) {
      if (!n) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const L = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / L, n[1] / L, n[2] / L]; }
      uvs = uvs || [[1, 0], [0, 1], [0, 0]];
      this.vert(a, n, uvs[0], col, l); this.vert(b, n, uvs[1], col, l); this.vert(c, n, uvs[2], col, l);
    }
    quad(a, b, c, d, col, l, n) { this.tri(a, b, c, col, l, [[0, 0], [1, 0], [1, 1]], n); this.tri(a, c, d, col, l, [[0, 0], [1, 1], [0, 1]], n); }
    /* emissive tube along a 3D polyline: square section, radius r */
    tube(pts, r, col, closed) {
      const n = pts.length, P = closed ? pts.concat([pts[0], pts[1]]) : pts;
      const frames = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
        let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map(x => x / tl);
        let up = Math.abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
        let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const sl = Math.hypot(...s) || 1; s = s.map(x => x / sl);
        const u = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
        frames.push(k => { const a2 = k * TAU / 4 + TAU / 8, cx = Math.cos(a2) * r, cy = Math.sin(a2) * r; return [P[i][0] + s[0] * cx + u[0] * cy, P[i][1] + s[1] * cx + u[1] * cy, P[i][2] + s[2] * cx + u[2] * cy]; });
      }
      const m = closed ? n + 1 : n;
      for (let i = 0; i < m - 1; i++) for (let k = 0; k < 4; k++) {
        const a = frames[i](k), b = frames[i](k + 1), c = frames[i + 1](k + 1), d = frames[i + 1](k);
        this.quad(a, b, c, d, col, -1, [0, 1, 0]);
      }
    }
    /* extruded polygon (top + sides + bottom), flat shaded */
    prism(poly, y0, y1, colTop, colSide, lTop, lSide) {
      const n = poly.length, cx = poly.reduce((s, p) => s + p[0], 0) / n, cz = poly.reduce((s, p) => s + p[1], 0) / n;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        /* top fan: lines only along the rim */
        this.tri([cx, y1, cz], [b[0], y1, b[1]], [a[0], y1, a[1]], colTop, lTop, [[.5, .5], [1, 0], [0, 0]], [0, 1, 0]);
        this.tri([cx, y0, cz], [a[0], y0, a[1]], [b[0], y0, b[1]], colSide, 0, [[.5, .5], [0, 0], [1, 0]], [0, -1, 0]);
        const ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
        this.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], colSide, lSide, [ez / el, 0, -ex / el]);
      }
    }
    torus(R, r, seg, side, col, l) {
      const P = (i, j) => { const a = i / seg * TAU, b = j / side * TAU; return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]; };
      for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), col, l);
    }
    build(gl) { const a = new Float32Array(this.v), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return { buf: b, count: a.length / 12 }; }
  }
  /* glyph outlines (unit, on the x/z plane) */
  const ring = (r, n, y) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * r, y, Math.sin(i / n * TAU) * r]);
  const GLYPH = {
    circle: () => Array.from({ length: 25 }, (_, i) => [Math.cos(i / 24 * TAU), Math.sin(i / 24 * TAU)]),
    triangle: () => [[0, -1], [.9, .7], [-.9, .7], [0, -1]],
    bolt: () => [[.38, -1], [-.42, .08], [.42, -.08], [-.38, 1]],
    spiral: () => Array.from({ length: 40 }, (_, i) => { const t = i / 39, r = .12 + .88 * t, a = -t * 2.2 * TAU; return [r * Math.cos(a), r * Math.sin(a)]; }),
    check: () => [[-.7, .05], [-.2, .6], [.75, -.65]],
    square: () => [[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8], [-.8, -.8]],
    star: () => Array.from({ length: 6 }, (_, k) => { const a = -Math.PI / 2 + k * 2 * TAU / 5; return [Math.cos(a), Math.sin(a)]; })
  };
  const SIX = [['circle', '#ffd27a'], ['triangle', '#7fe9ff'], ['bolt', '#c49bff'], ['spiral', '#7dffc4'], ['check', '#ffa474'], ['square', '#ff9ad5']];
  /* place a 2D glyph flat (x/z) at centre c, size s, rotation rot */
  const flat = (g, c, s, y, rot) => g.map(([x, z]) => { const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0); return [c[0] + (x * cr - z * sr) * s, y, c[1] + (x * sr + z * cr) * s]; });
  /* a 2D glyph standing up, facing outward from the axis at angle a */
  const stand = (g, a, rad, y, s) => g.map(([x, yy]) => [Math.cos(a) * rad - Math.sin(a) * x * s, y - yy * s, Math.sin(a) * rad + Math.cos(a) * x * s]);

  /* ---------- worlds, all in the homepage's own language: forest-to-mint facets, green grid lines,
     cut diorama sides with two strata lines, and a monospace pin label ---------- */
  const RAMP = [[13, 46, 26], [28, 92, 52], [64, 160, 92], [150, 236, 172], [214, 255, 224]].map(c => c.map(v => v / 255));
  const ramp = h => { const f = Math.min(.999, Math.max(0, h)) * 4, i = Math.floor(f), u = f - i, A = RAMP[i], B = RAMP[i + 1]; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]; };
  const SIDE = [.075, .17, .1], ACC = hex('#7cf29a'), YB = -.16;
  /* a cut side under a run of top-edge points: one outline round the whole side, strata at a third and two thirds */
  function cutSide(g, pts, yb) {
    const n = pts.length - 1;
    for (let m = 0; m < n; m++) {
      const a = pts[m], b = pts[m + 1], u0 = m / n, u1 = (m + 1) / n;
      const ex = b[0] - a[0], ez = b[2] - a[2], el = Math.hypot(ex, ez) || 1, nn = [ez / el, 0, -ex / el];
      g.tri([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], yb, b[2]], SIDE, 4.35, [[u0, 1], [u1, 1], [u1, 0]], nn);
      g.tri([a[0], a[1], a[2]], [b[0], yb, b[2]], [a[0], yb, a[2]], SIDE, 4.35, [[u0, 1], [u1, 0], [u0, 0]], nn);
    }
  }
  /* a heightfield tile: tops shaded by the ramp with per-cell grid lines, then the four cut sides */
  function heightTile(g, NX, NZ, AR, hAt, YS) {
    const P = (i, j) => { const x = (i / (NX - 1) - .5) * 2, z = (j / (NZ - 1) - .5) * 2 * AR; return [x, hAt(x, z, i, j) * YS, z]; };
    const Hn = (i, j) => P(i, j)[1] / YS;
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const h = (Hn(i, j) + Hn(i + 1, j) + Hn(i, j + 1) + Hn(i + 1, j + 1)) / 4;
      g.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), ramp(h), .1 + .32 * h);
    }
    const e0 = [], e1 = [], e2 = [], e3 = [];
    for (let i = 0; i < NX; i++) { e0.push(P(NX - 1 - i, 0)); e1.push(P(i, NZ - 1)); }
    for (let j = 0; j < NZ; j++) { e2.push(P(0, j)); e3.push(P(NX - 1, NZ - 1 - j)); }
    for (const e of [e0, e1, e2, e3]) cutSide(g, e, YB);
    return P;
  }
  /* a flat plinth with a grid on top, for things that stand on a tile */
  function plinth(g, half, y1, cells) {
    const step = 2 * half / cells;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const x0 = -half + i * step, z0 = -half + j * step;
      g.quad([x0, y1, z0], [x0, y1, z0 + step], [x0 + step, y1, z0 + step], [x0 + step, y1, z0], ramp(.12), .28);
    }
    const c = [[-half, y1, -half], [half, y1, -half], [half, y1, half], [-half, y1, half]];
    const yb = y1 - .12; cutSide(g, [c[1], c[0]], yb); cutSide(g, [c[2], c[1]], yb); cutSide(g, [c[3], c[2]], yb); cutSide(g, [c[0], c[3]], yb);
  }
  const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
  const polyDist = (px, pz, pts) => { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])); return d; };

  function terrainWorld() {
    const T = window.HERO_TERRAIN, b = atob(T.h), NX = T.nx, NZ = T.nz;
    const H = new Float32Array(NX * NZ); for (let k = 0; k < H.length; k++) H[k] = b.charCodeAt(k) / 255;
    const g = new Geo(), P = heightTile(g, NX, NZ, T.d / T.w, (x, z, i, j) => H[j * NX + i], .46);
    return { id: 'climb', title: 'The Climb', sub: 'Hike Mt. Washington through my story', href: 'climb.html', accent: '#7cf29a', scale: .84, y: -.1,
      mark: P(T.peak[0], T.peak[1]), pin: 'Mt. Washington · 6,288 ft', parts: [{ solid: g, spin: t => M4.RY(t * .16) }], motes: null };
  }
  /* A: the Sigil as terrain. The same kind of diorama, but its relief is the glyph itself: a ring, a pentagram and an
     inner ring raised as ridges out of low dunes, with a plateau at the heart */
  function reliefWorld() {
    const star = GLYPH.star().map(([x, z]) => [x * .66, z * .66]), N = 76;
    const hAt = (x, z) => {
      const r = Math.hypot(x, z);
      const dune = .07 + .035 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(z * 4.2 - x * 1.7) + .02 * Math.sin(r * 14);
      const ridge = d => Math.exp(-(d / .034) * (d / .034));
      const d1 = Math.abs(r - .84), d2 = polyDist(x, z, star), d3 = Math.abs(r - .32);
      const plateau = r < .16 ? .42 + .2 * (1 - r / .16) : 0;
      return Math.min(1, Math.max(dune, .42 * ridge(d1) + dune * .5, .62 * ridge(d2) + dune * .4, .38 * ridge(d3) + dune * .5, plateau));
    };
    const g = new Geo(); heightTile(g, N, N, 1, hAt, .42);
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .74, y: -.08,
      mark: [0, .62 * .42 + .02, 0], pin: 'sigil.html · 6 glyphs', parts: [{ solid: g, spin: t => M4.RY(-t * .14) }], motes: { n: 40, r: .7, y0: .1, h: .8, cols: [ACC] } };
  }
  /* B: a faceted crystal hovering over a grid plinth with the glyph circle traced on it in terminal green */
  function crystalWorld() {
    const c = new Geo(), n = 7, R = .3, top = .58, bot = -.44;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, b2 = (i + 1) / n * TAU, A = [Math.cos(a) * R, 0, Math.sin(a) * R], B = [Math.cos(b2) * R, 0, Math.sin(b2) * R];
      c.tri([0, top, 0], B, A, ramp(i % 2 ? .78 : .92), 2.5);
      c.tri([0, bot, 0], A, B, ramp(i % 2 ? .32 : .45), 2.5);
    }
    const base = new Geo(); plinth(base, .72, -.62, 8);
    const ink = new Geo(), Y = -.615, gc = ACC.map(v => v * .85);
    ink.tube(ring(.62, 80, Y), .006, gc, true); ink.tube(ring(.52, 72, Y), .004, gc.map(v => v * .7), true);
    for (let k = 0; k < 32; k++) { const a = k / 32 * TAU, r0 = .52, r1 = k % 4 ? .56 : .6; ink.tube([[Math.cos(a) * r0, Y, Math.sin(a) * r0], [Math.cos(a) * r1, Y, Math.sin(a) * r1]], .003, gc.map(v => v * .6), false); }
    ink.tube(flat(GLYPH.star(), [0, 0], .45, Y, -Math.PI / 2), .005, gc, false);
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .76, y: .2,
      mark: [0, .7, 0], pin: 'sigil.html · 6 glyphs',
      parts: [
        { solid: c, spin: t => M4.chain(M4.T(0, Math.sin(t * 1.3) * .05, 0), M4.RY(t * .45)) },
        { solid: base, glow: ink, spin: t => M4.RY(-t * .12) }
      ],
      motes: { n: 36, r: .5, y0: -.6, h: 1.3, cols: [ACC] } };
  }
  /* C: a monolith on a plinth, glyphs cut into its faces and glowing */
  function monolithWorld() {
    const m = new Geo(), w0 = .2, w1 = .15, d0 = .09, d1 = .07, y0 = -.6, y1 = .5, yt = .62;
    const lo = [[-w0, y0, -d0], [w0, y0, -d0], [w0, y0, d0], [-w0, y0, d0]], hi = [[-w1, y1, -d1], [w1, y1, -d1], [w1, y1, d1], [-w1, y1, d1]];
    for (let k = 0; k < 4; k++) { const a = lo[k], b = lo[(k + 1) % 4], c2 = hi[(k + 1) % 4], d = hi[k]; m.quad(b, a, d, c2, ramp(.22), .3); }
    for (let k = 0; k < 4; k++) m.tri(hi[(k + 1) % 4], hi[k], [0, yt, 0], ramp(.55), 2.4);
    const base = new Geo(); plinth(base, .62, -.62, 6);
    const ink = new Geo(), gc = ACC, fz = d0 * .9 + .012;
    /* front: a triangle in a circle; back: the pentagram; a column of the six glyphs down one side */
    const face = (pts, z, sgn) => pts.map(([x, y]) => [x * sgn, y, z]);
    ink.tube(face(GLYPH.circle().map(([x, y]) => [x * .11, .22 + y * .11]), fz - .006, 1), .006, gc, true);
    ink.tube(face(GLYPH.triangle().map(([x, y]) => [x * .08, .23 + y * .08]), fz - .006, 1), .005, gc, false);
    ink.tube(face(GLYPH.star().map(([x, y]) => [x * .1, .22 + y * .1]), -fz + .006, -1), .005, gc, false);
    SIX.forEach(([nm], i) => { const s = .035, yy = .2 - i * .12, xs = w0 * .92 - i * .004 + .012; ink.tube(GLYPH[nm]().map(([a, b]) => [xs, yy - b * s, a * s]), .004, gc.map(v => v * .85), nm === 'circle'); });
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .8, y: .12,
      mark: [0, .7, 0], pin: 'sigil.html · 6 glyphs',
      parts: [{ solid: base, spin: t => M4.RY(-t * .1) }, { solid: m, glow: ink, spin: t => M4.RY(-t * .1 + Math.sin(t * .5) * .5) }],
      motes: { n: 30, r: .5, y0: -.6, h: 1.3, cols: [ACC] } };
  }

  /* box helper: axis-aligned box, faces lit and lined; per-unit seams up the sides when `units` is set */
  function box(g, x0, y0, z0, x1, y1, z1, col, l, sideCol, units) {
    const sc = sideCol || col, n = units || 1, dy = (y1 - y0) / n;
    g.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], col, l);
    for (let k = 0; k < n; k++) {
      const a = y0 + k * dy, b = a + dy;
      g.quad([x0, b, z1], [x1, b, z1], [x1, a, z1], [x0, a, z1], sc, l * .8);
      g.quad([x1, b, z0], [x0, b, z0], [x0, a, z0], [x1, a, z0], sc, l * .8);
      g.quad([x1, b, z1], [x1, b, z0], [x1, a, z0], [x1, a, z1], sc, l * .8);
      g.quad([x0, b, z0], [x0, b, z1], [x0, a, z1], [x0, a, z0], sc, l * .8);
    }
  }
  /* D: the glyph built out of voxels, stepped up towards the middle */
  function voxelWorld() {
    const g = new Geo(), N = 23, cell = 1.7 / N, star = GLYPH.star().map(([x, z]) => [x * .66, z * .66]), vh = .06;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + .5) / N * 2 - 1, z = (j + .5) / N * 2 - 1, r = Math.hypot(x, z);
      let h = 1;
      if (Math.abs(r - .84) < .07) h = 3;
      if (polyDist(x, z, star) < .06) h = Math.max(h, 4);
      if (Math.abs(r - .32) < .05) h = Math.max(h, 3);
      if (r < .16) h = 6;
      if (r > .97) h = 0;
      if (!h) continue;
      const x0 = -.85 + i * cell, z0 = -.85 + j * cell;
      box(g, x0, -.12, z0, x0 + cell * .98, -.12 + h * vh, z0 + cell * .98, ramp(.12 + h * .14), .32, ramp(.08 + h * .1), h);
    }
    const base = new Geo(); plinth(base, .9, -.12, 1);
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .76, y: -.04,
      mark: [0, -.12 + 6 * vh + .02, 0], pin: 'sigil.html · 6 glyphs', parts: [{ solid: g, spin: t => M4.RY(-t * .14) }, { solid: base, spin: t => M4.RY(-t * .14) }], motes: { n: 30, r: .7, y0: .1, h: .7, cols: [ACC] } };
  }
  /* E: a circuit board whose traces are the glyph: a ring bus, a pentagram, right-angled leads to the edge, and a chip
     at the heart with the Sigil's triangle on its lid */
  function circuitWorld() {
    const g = new Geo(), ink = new Geo(), Y = -.1, gc = ACC, dim = gc.map(v => v * .55);
    plinth(g, .88, Y, 10);
    const lift = Y + .004;
    ink.tube(ring(.78, 90, lift), .007, gc, true);
    ink.tube(flat(GLYPH.star(), [0, 0], .66, lift, -Math.PI / 2), .006, gc, false);
    /* leads: out from the star's points at right angles, to pads near the edge */
    GLYPH.star().slice(0, 5).forEach(([x, z], k) => {
      const a = -Math.PI / 2, px = (x * Math.cos(a) - z * Math.sin(a)) * .66, pz = (x * Math.sin(a) + z * Math.cos(a)) * .66;
      const ex = Math.sign(px || 1) * .8, ez = pz * 1.2;
      const lead = [[px, lift, pz], [px + (ex - px) * .5, lift, pz], [px + (ex - px) * .5, lift, Math.max(-.8, Math.min(.8, ez))], [ex, lift, Math.max(-.8, Math.min(.8, ez))]];
      ink.tube(lead, .004, dim, false);
      const e = lead[3]; box(g, e[0] - .035, Y, e[2] - .035, e[0] + .035, Y + .025, e[2] + .035, ramp(.8), .4);
    });
    /* the chip, with pins down two sides */
    box(g, -.2, Y, -.2, .2, Y + .09, .2, ramp(.18), .38);
    for (let k = 0; k < 6; k++) { const z = -.16 + k * .064; box(g, -.26, Y, z - .012, -.2, Y + .03, z + .012, ramp(.75), .3); box(g, .2, Y, z - .012, .26, Y + .03, z + .012, ramp(.75), .3); }
    ink.tube(flat(GLYPH.triangle(), [0, 0], .12, Y + .094, Math.PI), .006, gc, false);
    ink.tube(ring(.15, 36, Y + .094), .004, dim, true);
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .76, y: -.02,
      mark: [0, Y + .12, 0], pin: 'sigil.html · 6 glyphs', parts: [{ solid: g, glow: ink, spin: t => M4.RY(-t * .14) }], motes: { n: 26, r: .8, y0: -.08, h: .5, cols: [ACC] } };
  }
  /* F: a cube with one of the six glyphs on each face (six faces, six sections), and a smaller cube turning inside */
  function cubeWorld() {
    const s = .36, c = new Geo(), ink = new Geo(), inner = new Geo(), dark = ramp(.16), gc = ACC;
    box(c, -s, -s, -s, s, s, s, dark, .55);
    const faces = [
      p => [p[0], p[1], s + .004], p => [-p[0], p[1], -s - .004], p => [s + .004, p[1], -p[0]], p => [-s - .004, p[1], p[0]], p => [p[0], s + .004, -p[1]], p => [p[0], -s - .004, p[1]]
    ];
    SIX.forEach(([nm], k) => { const pts = GLYPH[nm]().map(([x, y]) => faces[k]([x * s * .55, -y * s * .55])); ink.tube(pts, .007, gc, nm === 'circle'); });
    const e = s * .42, E = [[-e, -e, -e], [e, -e, -e], [e, e, -e], [-e, e, -e], [-e, -e, e], [e, -e, e], [e, e, e], [-e, e, e]];
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => inner.tube([E[a], E[b]], .006, gc.map(v => v * .8), false));
    const base = new Geo(); base.tube(ring(.5, 72, -.62), .005, gc.map(v => v * .5), true); base.tube(ring(.38, 60, -.62), .003, gc.map(v => v * .35), true);
    const tumble = t => M4.chain(M4.T(0, Math.sin(t * 1.1) * .04, 0), M4.RY(t * .35), M4.RX(.62 + Math.sin(t * .3) * .25), M4.RZ(.42));
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .82, y: .2,
      mark: [0, .62, 0], pin: 'sigil.html · 6 glyphs',
      parts: [{ solid: c, glow: ink, spin: tumble, markFixed: true }, { glow: inner, spin: t => M4.chain(tumble(t), M4.RY(-t * 1.1), M4.RX(t * .7)) }, { glow: base, spin: t => M4.RY(t * .2) }],
      motes: { n: 24, r: .45, y0: -.6, h: 1.2, cols: [ACC] } };
  }

  /* ---------- the renderer ---------- */
  const VS = `attribute vec3 aP;attribute vec3 aN;attribute vec2 aU;attribute vec3 aC;attribute float aL;
uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec2 vU;varying vec3 vC;varying float vL;
void main(){vec4 w=uM*vec4(aP,1.);gl_Position=uVP*w;vN=mat3(uM)*aN;vU=aU;vC=aC;vL=aL;}`;
  const FS = `#extension GL_OES_standard_derivatives : enable
precision mediump float;uniform vec3 uG;uniform float uDim;uniform float uDpr;uniform vec3 uL;
varying vec3 vN;varying vec2 vU;varying vec3 vC;varying float vL;
float cov(float d,float hw){return clamp(hw+.5-d,0.,1.);}
void main(){
 if(vL<0.){vec3 e=vC*uDim;gl_FragColor=vec4(e,max(e.r,max(e.g,e.b)));return;}
 float lit=max(0.,dot(normalize(vN),uL));vec3 c=clamp(vC*(.36+.8*lit),0.,1.);
 vec2 fw=max(fwidth(vU),vec2(1e-5));float e,a;
 if(vL>=4.){vec2 d2=vec2(min(vU.x,1.-vU.x)/fw.x,min(vU.y,1.-vU.y)/fw.y);float o=min(d2.x,d2.y);float st=min(abs(vU.y-.33),abs(vU.y-.66))/fw.y;c=mix(c,uG,.09*cov(st,.5*uDpr));c=mix(c,uG,(vL-4.)*cov(o,.5*uDpr));gl_FragColor=vec4(c*uDim,1.);return;}
 if(vL>=2.){float w=1.-vU.x-vU.y;vec3 b=vec3(vU,w);vec3 f=max(fwidth(b),vec3(1e-5));vec3 d=b/f;e=min(d.x,min(d.y,d.z));a=(vL-2.)*cov(e,.45*uDpr);}
 else{vec2 d=min(vU,1.-vU)/fw;e=min(d.x,d.y);a=vL*cov(e,.35*uDpr);}
 gl_FragColor=vec4(mix(c,uG,a)*uDim,1.);}`;
  const PVS = `attribute vec3 aP;attribute vec3 aC;attribute float aS;uniform mat4 uM;uniform mat4 uVP;uniform float uT;uniform float uH;uniform float uPx;varying vec3 vC;varying float vA;
void main(){vec3 p=aP;float u=fract(aS*7.13+uT*.06*(.6+fract(aS*3.1)));p.y+=u*uH;p.x+=sin(uT*.7+aS*20.)*.03;vec4 w=uM*vec4(p,1.);gl_Position=uVP*w;
gl_PointSize=uPx*(1.+1.2*fract(aS*5.7))/gl_Position.w;vC=aC;vA=sin(u*3.14159);}`;
  const PFS = `precision mediump float;uniform float uDim;varying vec3 vC;varying float vA;void main(){vec2 d=abs(gl_PointCoord-.5);float a=step(max(d.x,d.y),.34)*vA*uDim*.75;gl_FragColor=vec4(vC*a,a);}`;

  function mount(canvas, opt) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl || !gl.getExtension('OES_standard_derivatives')) { canvas.insertAdjacentHTML('afterend', '<p style="color:#8c968b">WebGL unavailable</p>'); return null; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; };
    const P = prog(VS, FS), PP = prog(PVS, PFS);
    const loc = (p, n) => gl.getUniformLocation(p, n), att = (p, n) => gl.getAttribLocation(p, n);
    const L = { M: loc(P, 'uM'), VP: loc(P, 'uVP'), G: loc(P, 'uG'), Dim: loc(P, 'uDim'), Dpr: loc(P, 'uDpr'), Li: loc(P, 'uL') };
    const LP = { M: loc(PP, 'uM'), VP: loc(PP, 'uVP'), T: loc(PP, 'uT'), H: loc(PP, 'uH'), Px: loc(PP, 'uPx'), Dim: loc(PP, 'uDim') };
    const A = { P: att(P, 'aP'), N: att(P, 'aN'), U: att(P, 'aU'), C: att(P, 'aC'), L: att(P, 'aL') }, AP = { P: att(PP, 'aP'), C: att(PP, 'aC'), S: att(PP, 'aS') };
    let worlds = [], layout = opt.layout || 'flat', pathGeo = null;
    function load(list) {
      worlds = list.map(w => {
        const parts = w.parts.map(p => ({ spin: p.spin, solid: p.solid && p.solid.build(gl), glow: p.glow && p.glow.build(gl) }));
        let motes = null;
        if (w.motes) { const m = w.motes, a = []; for (let i = 0; i < m.n; i++) { const an = Math.random() * TAU, r = Math.sqrt(Math.random()) * m.r, c = m.cols[i % m.cols.length]; a.push(Math.cos(an) * r, m.y0, Math.sin(an) * r, c[0], c[1], c[2], Math.random()); } const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); motes = { buf: b, n: m.n, h: m.h }; }
        return Object.assign({}, w, { parts, motes, g: hex(w.accent) });
      });
    }
    load(opt.worlds);
    /* orbit state: angle th; a world is "front" when its orbit angle faces the camera */
    let W = 1, H = 1, dpr = 1, th = 0, vel = 0, drag = null, target = 0, dwell = 0, t0 = performance.now(), raf = 0, frontI = 0, hover = -1;
    const auto = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const slot = i => i * TAU / worlds.length;
    function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; }
    new ResizeObserver(resize).observe(canvas); resize();
    function camera() {
      const asp = W / H, Ro = layout === 'tilted' ? 1.4 : 1.3, dist = 5.5, pit = layout === 'tilted' ? .36 : .42;
      const eye = [0, Math.sin(pit) * dist + .2, Math.cos(pit) * dist], VP = M4.mul(M4.persp(.62, asp, .1, 50), M4.look(eye, [0, -.16, 0], [0, 1, 0]));
      return { VP, Ro, eye };
    }
    /* world matrix of world i at orbit angle th */
    function place(i, cam, t) {
      const a = slot(i) + th - .48, tilt = layout === 'tilted' ? .3 : 0, bob = Math.sin(t * .8 + i * 2) * (layout === 'tilted' ? .05 : .025);
      const ox = Math.sin(a) * cam.Ro, oz = Math.cos(a) * cam.Ro;
      return { x: ox, y: -oz * Math.sin(tilt) + bob, z: oz * Math.cos(tilt), front: (Math.cos(a + .48) + 1) / 2 };
    }
    const proj = (VP, x, y, z) => { const p = M4.apply(VP, x, y, z); return [(p[0] / p[3] * .5 + .5) * W, (1 - (p[1] / p[3] * .5 + .5)) * H, p[3]]; };
    function frame(now) {
      raf = 0; const t = (now - t0) / 1000, dt = Math.min(.05, (now - (frame.last || now)) / 1000); frame.last = now;
      /* auto: hold each world in front for a while, then glide to the next */
      if (!drag) {
        if (auto && hover < 0) { dwell += dt; if (dwell > 6.5) { dwell = 0; target -= TAU / worlds.length; } }
        if (Math.abs(vel) > .05) { th += vel * dt; vel *= Math.exp(-dt * 3); if (Math.abs(vel) <= .05) { target = Math.round(th / (TAU / worlds.length)) * (TAU / worlds.length); } }
        else th += (target - th) * Math.min(1, dt * 2.6);
      }
      const cam = camera();
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const L3 = [-.5, .75, .45], ll = Math.hypot(...L3);
      const placed = worlds.map((w, i) => ({ w, i, p: place(i, cam, t) })).sort((a, b) => a.p.z - b.p.z);
      frontI = placed[placed.length - 1].i;
      const mats = [];
      for (const { w, i, p } of placed) {
        const dim = .42 + .58 * Math.pow(p.front, 1.4), base = M4.chain(M4.T(p.x, p.y + w.y, p.z), M4.S(w.scale * (.82 + .18 * p.front)));
        mats.push({ w, i, p, dim, base });
      }
      /* solids */
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.useProgram(P);
      gl.uniformMatrix4fv(L.VP, false, cam.VP); gl.uniform1f(L.Dpr, dpr); gl.uniform3f(L.Li, L3[0] / ll, L3[1] / ll, L3[2] / ll);
      const bind = b => { gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); const s = 48; gl.enableVertexAttribArray(A.P); gl.vertexAttribPointer(A.P, 3, gl.FLOAT, false, s, 0); gl.enableVertexAttribArray(A.N); gl.vertexAttribPointer(A.N, 3, gl.FLOAT, false, s, 12); gl.enableVertexAttribArray(A.U); gl.vertexAttribPointer(A.U, 2, gl.FLOAT, false, s, 24); gl.enableVertexAttribArray(A.C); gl.vertexAttribPointer(A.C, 3, gl.FLOAT, false, s, 32); gl.enableVertexAttribArray(A.L); gl.vertexAttribPointer(A.L, 1, gl.FLOAT, false, s, 44); };
      for (const m of mats) { gl.uniform3fv(L.G, m.w.g); gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.15 : 1)); for (const part of m.w.parts) if (part.solid) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.solid); gl.drawArrays(gl.TRIANGLES, 0, part.solid.count); } }
      /* glows, additive, depth-tested but not written */
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      for (const m of mats) { gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.2 : 1)); for (const part of m.w.parts) if (part.glow) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.glow); gl.drawArrays(gl.TRIANGLES, 0, part.glow.count); } }
      if (layout === 'tilted') { if (!pathGeo) { const g = new Geo(); g.tube(ring(1, 120, 0), .0045, [.55, .62, .6], true); pathGeo = g.build(gl); }
        gl.uniform1f(L.Dim, .55); gl.uniformMatrix4fv(L.M, false, M4.chain(M4.RX(.3), M4.S(cam.Ro))); bind(pathGeo); gl.drawArrays(gl.TRIANGLES, 0, pathGeo.count); }
      for (let k = 0; k < 5; k++) gl.disableVertexAttribArray(k);
      gl.useProgram(PP); gl.uniformMatrix4fv(LP.VP, false, cam.VP); gl.uniform1f(LP.T, t); gl.uniform1f(LP.Px, 26 * dpr * (H / 500));
      for (const m of mats) if (m.w.motes) { const mo = m.w.motes; gl.uniformMatrix4fv(LP.M, false, m.base); gl.uniform1f(LP.H, mo.h); gl.uniform1f(LP.Dim, m.dim); gl.bindBuffer(gl.ARRAY_BUFFER, mo.buf); gl.enableVertexAttribArray(AP.P); gl.vertexAttribPointer(AP.P, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(AP.C); gl.vertexAttribPointer(AP.C, 3, gl.FLOAT, false, 28, 12); gl.enableVertexAttribArray(AP.S); gl.vertexAttribPointer(AP.S, 1, gl.FLOAT, false, 28, 24); gl.drawArrays(gl.POINTS, 0, mo.n); }
      for (let k = 0; k < 3; k++) gl.disableVertexAttribArray(k);
      gl.depthMask(true);
      /* screen positions for hit-testing and labels */
      frame.marks = mats.map(m => { if (!m.w.mark) return null; const M = m.w.parts[0].markFixed ? m.base : M4.mul(m.base, m.w.parts[0].spin(t)), q = M4.apply(M, m.w.mark[0], m.w.mark[1], m.w.mark[2]), c = proj(cam.VP, q[0], q[1], q[2]); return { i: m.i, x: c[0], y: c[1], front: m.p.front, pin: m.w.pin, z: m.p.z }; }).filter(Boolean);
      frame.hits = mats.map(m => { const c = proj(cam.VP, m.p.x, m.p.y + m.w.y, m.p.z); return { i: m.i, x: c[0], y: c[1], r: (H * .7) / c[2] * m.w.scale * 1.7 }; });
      if (opt.onFrame) opt.onFrame(worlds[frontI], frontI, worlds, frame.marks);
      raf = requestAnimationFrame(frame);
    }
    function hitAt(px, py) { const hs = (frame.hits || []).slice().reverse(); for (const h of hs) if (Math.hypot(px - h.x, py - h.y) < h.r) return h.i; return -1; }
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: 0, t: performance.now(), v: 0 }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      if (!drag) { hover = hitAt(e.clientX - r.left, e.clientY - r.top); canvas.style.cursor = hover >= 0 ? 'pointer' : 'grab'; return; }
      const d = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(d); const now = performance.now(), dtt = Math.max(1, now - drag.t) / 1000; drag.t = now; th += d * .006; drag.v = d * .006 / dtt; dwell = 0;
    });
    canvas.addEventListener('pointerleave', () => { hover = -1; });
    canvas.addEventListener('pointerup', e => {
      if (!drag) return; const d = drag; drag = null; dwell = 0;
      if (d.moved < 6) {
        const r = canvas.getBoundingClientRect(), i = hitAt(e.clientX - r.left, e.clientY - r.top);
        if (i < 0) { target = th; return; }
        if (i === frontI) { opt.onPick && opt.onPick(worlds[i]); }
        else { /* bring it round to the front */ const step = TAU / worlds.length; let k = Math.round(th / step); const want = -i; let best = want; for (let m = -3; m <= 3; m++) { const c = want + m * worlds.length; if (Math.abs(c - k) < Math.abs(best - k)) best = c; } target = best * step; vel = 0; }
      } else { vel = Math.max(-5, Math.min(5, d.v)); if (Math.abs(vel) <= .05) target = Math.round(th / (TAU / worlds.length)) * (TAU / worlds.length); }
    });
    raf = requestAnimationFrame(frame);
    return {
      setWorlds(list) { load(list); th = target = 0; },
      setLayout(l) { layout = l; },
      go(i) { const step = TAU / worlds.length; target = -i * step; dwell = 0; }
    };
  }
  window.HeroOrbit = { mount, worlds: { terrain: terrainWorld, relief: reliefWorld, crystal: crystalWorld, monolith: monolithWorld, voxel: voxelWorld, circuit: circuitWorld, cube: cubeWorld } };
})();
