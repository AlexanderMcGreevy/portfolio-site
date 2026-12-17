/* hero-orbit.js: the homepage's interactive experiences, each a small diorama, orbiting each other.
   Plain WebGL, no library. Each world wears its own experience's style (a palette, grid-line colour, lighting, pin
   label and accent per world); the older green worlds keep the range's language: forest-to-mint facets lit from one
   side, glowing grid lines drawn in the shader, cut sides with two strata lines, and a monospace pin label.

   HeroOrbit.mount(canvas, { experiences, onPick }) -> controller, or null when WebGL isn't available (the caller
   falls back to Terrain3D). Each experience picks its model by id or `model` (MODELS below); add a model there to
   add a world.
   - the ring is tipped back a little, so the worlds behind ride higher and stay in view; the front one sits left of
     centre, larger and brighter
   - each world turns on its own; the ring holds one in front for a few seconds, then glides to the next
   - drag spins the ring (it settles on the nearest world); click the front world to enter it, a back one to bring
     it round; Enter opens the front one, arrow keys turn the ring
   - draws only while on screen and the tab is visible; reduced motion holds everything still
   - geometry is uploaded once; a frame sends a handful of matrices and six or so draw calls */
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
    tube(pts, r, col, closed, l) {
      l = l == null ? -1 : l;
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
        this.quad(a, b, c, d, col, l, [0, 1, 0]);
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
    build(gl) { const a = this.v instanceof Float32Array ? this.v : new Float32Array(this.v), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return { buf: b, count: a.length / 12 }; }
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
  /* place a 2D glyph flat (x/z) at centre c, size s, rotation rot */
  const flat = (g, c, s, y, rot) => g.map(([x, z]) => { const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0); return [c[0] + (x * cr - z * sr) * s, y, c[1] + (x * sr + z * cr) * s]; });
  /* ---------- worlds, all in the homepage's own language: forest-to-mint facets, green grid lines,
     cut diorama sides with two strata lines, and a monospace pin label ---------- */
  /* the palette is per world: usePal() sets it before a world is built (the builders run one at a time), and the shared
     helpers below (ramp, cutSide, heightTile, plinth) read it. HOME is the range's forest-to-mint. steps > 0 quantises
     the ramp into flat bands; lw, sideLine and floorLine scale the grid lines on tops, cut sides and plinths. */
  const HOME = { ramp: ['#0d2e1a', '#1c5c34', '#40a05c', '#96ecac', '#d6ffe0'], side: '#132b1a', lw: 1, steps: 0, sideLine: 1, floorLine: 1 };
  let PAL = null, RAMP = null, SIDE = null;
  function usePal(p) { PAL = Object.assign({}, HOME, p); RAMP = PAL.ramp.map(hex); SIDE = hex(PAL.side); }
  usePal({});
  const ramp = h => {
    h = Math.min(.999, Math.max(0, h));
    if (PAL.steps) { const k = Math.min(PAL.steps - 1, Math.floor(h * PAL.steps)); return RAMP[Math.round(k / (PAL.steps - 1) * (RAMP.length - 1))]; }
    const f = h * (RAMP.length - 1), i = Math.floor(f), u = f - i, A = RAMP[i], B = RAMP[i + 1] || A; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u]; };
  const ACC = hex('#7cf29a'), YB = -.16;
  /* a cut side under a run of top-edge points: one outline round the whole side, strata at a third and two thirds */
  function cutSide(g, pts, yb) {
    const n = pts.length - 1;
    for (let m = 0; m < n; m++) {
      const a = pts[m], b = pts[m + 1], u0 = m / n, u1 = (m + 1) / n;
      const ex = b[0] - a[0], ez = b[2] - a[2], el = Math.hypot(ex, ez) || 1, nn = [ez / el, 0, -ex / el];
      const sl = 4 + .35 * PAL.sideLine;
      g.tri([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], yb, b[2]], SIDE, sl, [[u0, 1], [u1, 1], [u1, 0]], nn);
      g.tri([a[0], a[1], a[2]], [b[0], yb, b[2]], [a[0], yb, a[2]], SIDE, sl, [[u0, 1], [u1, 0], [u0, 0]], nn);
    }
  }
  /* a heightfield tile: tops shaded by the ramp with per-cell grid lines, then the four cut sides */
  function heightTile(g, NX, NZ, AR, hAt, YS) {
    const P = (i, j) => { const x = (i / (NX - 1) - .5) * 2, z = (j / (NZ - 1) - .5) * 2 * AR; return [x, hAt(x, z, i, j) * YS, z]; };
    const Hn = (i, j) => P(i, j)[1] / YS;
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const h = (Hn(i, j) + Hn(i + 1, j) + Hn(i, j + 1) + Hn(i + 1, j + 1)) / 4;
      g.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), ramp(h), (.1 + .32 * h) * PAL.lw);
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
      g.quad([x0, y1, z0], [x0, y1, z0 + step], [x0 + step, y1, z0 + step], [x0 + step, y1, z0], ramp(.12), .28 * PAL.floorLine);
    }
    const c = [[-half, y1, -half], [half, y1, -half], [half, y1, half], [-half, y1, half]];
    const yb = y1 - .12; cutSide(g, [c[1], c[0]], yb); cutSide(g, [c[2], c[1]], yb); cutSide(g, [c[3], c[2]], yb); cutSide(g, [c[0], c[3]], yb);
  }
  const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
  const polyDist = (px, pz, pts) => { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])); return d; };

  function terrainWorld() {
    const T = self.HERO_TERRAIN, b = atob(T.h), NX = T.nx, NZ = T.nz;
    const H = new Float32Array(NX * NZ); for (let k = 0; k < H.length; k++) H[k] = b.charCodeAt(k) / 255;
    const g = new Geo(), P = heightTile(g, NX, NZ, T.d / T.w, (x, z, i, j) => H[j * NX + i], .46);
    return { id: 'climb', title: 'The Climb', sub: 'Hike Mt. Washington through my story', href: 'climb.html', accent: '#7cf29a', scale: .84, y: -.1,
      mark: P(T.peak[0], T.peak[1]), pin: 'Mt. Washington · 6,288 ft', parts: [{ solid: g, spin: t => M4.RY(t * .16) }], motes: null };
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
  /* E: a circuit board whose traces are the glyph: a ring bus, a pentagram, right-angled leads to the edge, and a chip
     at the heart with the Sigil's triangle on its lid */
  function circuitBoard(o) {
    o = o || {};
    const g = new Geo(), ink = new Geo(), Y = -.1, gc = o.trace || ACC, dim = o.lead || gc.map(v => v * .55);
    plinth(g, .88, Y, 10);
    const lift = Y + .004;
    ink.tube(ring(.78, 90, lift), .007, gc, true);
    ink.tube(flat(GLYPH.star(), [0, 0], .66, lift, -Math.PI / 2), .006, o.star || gc, false);
    /* leads: out from the star's points at right angles, to pads near the edge */
    GLYPH.star().slice(0, 5).forEach(([x, z], k) => {
      const a = -Math.PI / 2, px = (x * Math.cos(a) - z * Math.sin(a)) * .66, pz = (x * Math.sin(a) + z * Math.cos(a)) * .66;
      const ex = Math.sign(px || 1) * .8, ez = pz * 1.2;
      const lead = [[px, lift, pz], [px + (ex - px) * .5, lift, pz], [px + (ex - px) * .5, lift, Math.max(-.8, Math.min(.8, ez))], [ex, lift, Math.max(-.8, Math.min(.8, ez))]];
      ink.tube(lead, .004, o.leads ? o.leads[k % o.leads.length] : dim, false);
      const e = lead[3]; box(g, e[0] - .035, Y, e[2] - .035, e[0] + .035, Y + .025, e[2] + .035, o.pads ? o.pads[k % o.pads.length] : ramp(.8), .4);
    });
    /* the chip, with pins down two sides */
    box(g, -.2, Y, -.2, .2, Y + .09, .2, ramp(.18), .38);
    for (let k = 0; k < 6; k++) { const z = -.16 + k * .064; box(g, -.26, Y, z - .012, -.2, Y + .03, z + .012, o.pin || ramp(.75), .3); box(g, .2, Y, z - .012, .26, Y + .03, z + .012, o.pin || ramp(.75), .3); }
    ink.tube(flat(GLYPH.triangle(), [0, 0], .12, Y + .094, Math.PI), .006, o.chip || gc, false);
    ink.tube(ring(.15, 36, Y + .094), .004, o.chipRing || dim, true);
    return { g, ink, Y };
  }
  function circuitWorld() {
    const { g, ink, Y } = circuitBoard();
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', accent: '#7cf29a', scale: .76, y: -.02,
      mark: [0, Y + .12, 0], pin: 'sigil.html · 6 glyphs', parts: [{ solid: g, glow: ink, spin: t => M4.RY(-t * .14) }], motes: { n: 26, r: .8, y0: -.08, h: .5, cols: [ACC] } };
  }
  /* ---------- the renderer ---------- */
  const VS = `attribute vec3 aP;attribute vec3 aN;attribute vec2 aU;attribute vec3 aC;attribute float aL;
uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec2 vU;varying vec3 vC;varying float vL;
void main(){vec4 w=uM*vec4(aP,1.);gl_Position=uVP*w;vN=mat3(uM)*aN;vU=aU;vC=aC;vL=aL;}`;
  const FS = `#extension GL_OES_standard_derivatives : enable
precision mediump float;uniform vec3 uG;uniform float uDim;uniform float uDpr;uniform vec3 uL;uniform vec2 uK;
varying vec3 vN;varying vec2 vU;varying vec3 vC;varying float vL;
float cov(float d,float hw){return clamp(hw+.5-d,0.,1.);}
void main(){
 if(vL<0.){vec3 e=vC*uDim;gl_FragColor=vec4(e,max(e.r,max(e.g,e.b)));return;}
 float lit=max(0.,dot(normalize(vN),uL));vec3 c=clamp(vC*(uK.x+uK.y*lit),0.,1.);
 vec2 fw=max(fwidth(vU),vec2(1e-5));float e,a;
 if(vL>=4.){vec2 d2=vec2(min(vU.x,1.-vU.x)/fw.x,min(vU.y,1.-vU.y)/fw.y);float o=min(d2.x,d2.y);float st=min(abs(vU.y-.33),abs(vU.y-.66))/fw.y;c=mix(c,uG,.09*cov(st,.5*uDpr));c=mix(c,uG,(vL-4.)*cov(o,.5*uDpr));gl_FragColor=vec4(c*uDim,1.);return;}
 if(vL>=2.){float w=1.-vU.x-vU.y;vec3 b=vec3(vU,w);vec3 f=max(fwidth(b),vec3(1e-5));vec3 d=b/f;e=min(d.x,min(d.y,d.z));a=(vL-2.)*cov(e,.45*uDpr);}
 else{vec2 d=min(vU,1.-vU)/fw;e=min(d.x,d.y);a=vL*cov(e,.35*uDpr);}
 gl_FragColor=vec4(mix(c,uG,a)*uDim,1.);}`;
  const PVS = `attribute vec3 aP;attribute vec3 aC;attribute float aS;uniform mat4 uM;uniform mat4 uVP;uniform float uT;uniform float uH;uniform float uPx;varying vec3 vC;varying float vA;
void main(){vec3 p=aP;float u=fract(aS*7.13+uT*.06*(.6+fract(aS*3.1)));p.y+=u*uH;p.x+=sin(uT*.7+aS*20.)*.03;vec4 w=uM*vec4(p,1.);gl_Position=uVP*w;
gl_PointSize=uPx*(1.+1.2*fract(aS*5.7))/gl_Position.w;vC=aC;vA=sin(u*3.14159);}`;
  const PFS = `precision mediump float;uniform float uDim;varying vec3 vC;varying float vA;void main(){vec2 d=abs(gl_PointCoord-.5);float a=step(max(d.x,d.y),.34)*vA*uDim*.75;gl_FragColor=vec4(vC*a,a);}`;

  /* ---------- Head? (bust.html): my scanned head, cut down to ~900 faces and packed here (int16 positions, base 0, height 1,
     neck at HEAD_LP.neck; uint16 indices). Four takes on its world: the block, half carved, the bust, the drop ---------- */
  const HEAD_LP = {"neck": 0.3927, "pos": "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", "idx": "pgCtAKkAqQCCAKYAggCEAKYArACmAJsApgCEAJsAwQCpAK0AwQC1AKkAhACeAJsAggCpAHcA2wCbAJ4AfgB3AKkA1wCpALUAdwByAIIAggByAHwAfgCpAJkAhACIAIsAsAChAKkAmQCpAKEAfgByAHcAdAB+AHUAdQB+AHgAhACFALcAiwCFAIQAgQCFAIsAigCFAHEAYwBwAIEAaQBwAFwAVQBcAHAASwBcAFQAPwArADYAUwArAD8APwBXAFMAPwBkAFcAAAADAAEABAAFAAMABAADAAAABQAEAAcABQAHABAABAAAAAcADAAQAAcADAAHAAAADAAAAAYAwwHBAbwBuwG6AcEBvwHDAbwBwwG6Ac4BugG8AcEBvwG6AcMBugG/AbwBswG1AaoBbQG4AawBbQGsAaMBoAGjAawBowGhAW0BoAGOAaMBowGOAWoBqwGsAbcBoAGsAasByAHFAccBfgGgAasBzAHFAcgBgQGrAaYBzAAMARIB1ADMAGcAzABrAGcAXgBmAGcAawCYAIoA1ABnAAYBZgBtAGcAcQBrAIoAZwDRAAYBZwBtAHsAZgBKAFAABgHRABEBbQBmAFAAPQBfAHsAMQBQAEUA0QC7AHoA0QB6AM0A0QDNABEBzQBdAREBXQHNAEABXQFAAVYBTwCHAFkAUAAyAEkAewBtAFAASQA7ADwANwBJACkAPQBJADoASQA8ADoAMgBQADEANwA7AEkAOwA4ADwAOAA6ADwAewBQAD0AOwA3ADgAMgApAEkAKAApADIAUABJAD0AKAAhACkAKAAyACEAMgAiACEA1QDvAMkAbgCgAIYAgQCgAG4AZABhACcAUwBkAEMAZAAnAEMAcwAnAGEAZABTAFcAvgDuAN4AcwC+ALEAFAHeAO4AcwBvACcAFAFLAQgBJgAnACQAJAAnAC4AJAEIAUsBSwEmASQBTgHwAKoAqgC/AE4B8ACOAKoAlwCZAL8AvwCqAI8AJAFhASAB9wAkAegAAwEkAfcAJgFhASQBIAHoACQBJgGaAWEBJAEDAeoAFAEIASQBIwEgAX8BgAF/ASAB6gAUASQB6AAgARcBFwEgASMBFwEjASEBfwEhASMBJgFrAZoBFwEhAegA6gADAd4ASwFrASYB6ACaAPcA3gADAfcA3gAUAeoA6AAAAfgAmgDoAPgAxwD3AJoA6AAhAQAB3gD3AMIAwgD3AMcAWgGfAaoBqwDCAMcAnwDHAJoAwgDIAN4AvgDeAMgAwgC+AMgAnwCrAMcAmgCVAJ8AqwCxAMIAvgDCALEAnwCRAKsAkACVAJoAkACaAPgAlQCQAE8AsQCrAJEAkQCfAJUATwCQAIcA+ACHAJAAlQBPAJEAsQCRAHMAkQBPAFgAbwBzAJEAWABvAJEAPgBMAE8ATwBMAFgAPgBPAFkATABvAFgAOQA+AFkAPgA5ADUAbwBNACcATQBvAEwARgBNAEwATQBGACcAPgAbAEwArQGTAakBkwGkAZwBpQGTAa0BogGTAaUBpAGTAaIBkwGnAakBpQGtAaIBrwGxAa0BpAGiAa0BrQGxAaQBngGcAaQBnAGeAZkBsQG5AaQBpAHEAZ4BuQHEAaQBigGcAZkBqAGeAcQBsQHEAbkB0gGxAcoBxAGxAdIBngGKAZkBqAFkAZ4BZAFeAZ4BngGFAYoBgwGeAV4BgwGFAZ4BxAHSAcsB2AHKAdYB1wHWAcoBFwAWABMAEAATABYAEwAQAAwADAAUABMAFwATABQADAANABQALgFPAUwBLgFBAU8BTAF8AYkBjQGXAYkBfAGNAYkBYAFxAXwBcQF2AXwBQwFxAWABUQFfAWABQwFgAV8BHgEbAV8BFgEeAV8BQQEOAWABYAEOAVEBQQFgAU8BQQFIAQ4BMAFRAQ4BHQEOAQoBSAEKAQ4BDgEdATABMAEdARoBQQEuAUgBKgEwARoBSAEuASwBCgFIAfMAMAEqARYBHQEKAQIBUQEwARYBSAEsAfMAFgEqARoBUQEWAV8B+QAdAQIB6QAuAS8BwQDWAN8AwQDDANYAEAEaAR0BEAEWARoBFgEQAR4BEAELAR4BuwCMAHoAewCMALsAjABfAHoAXwCMAHsA0QB7ALsAZwB7ANEATgG/AGwBTgFsAVIBbAE3AVcBVwE3AS8BhwFsAXUBhwFSAWwBdQFsAVcBIgENATcBDQEvATcBLgFMAS8BhwF1AYkBiQGRAYcBiQF1AVcBlwGRAYkBLwFMAVQBLwFUAVcBTAGJAVQBiQFXAVQBEwG4APAAuACvAPAAnQDwAK8AjgDwAJ0AJQA0ACAAIAA0AC8AHgAgABwAJQAgAB4AMAAgAC8AHQAcACAAGQAgADAAGQAdACAAHAAOAAsAHgAcAB8AHQAZABwADwAfABwADwAcAAkAEgAfAA8ANgAZADAACQAcAAsAPwA2ADAAHAAZAA4AIQAiAB4AGQA2ACsACwACAAkAEgAeAB8AIQAeABIAQQA/ADAAQQBLAD8AAQACAAsADgABAAsA6QC1AMEA6QDBAN8A6QDXALUA1wChALAA0wDXANgA0wChANcA1wCwAKkA1AHOAc0BswHUAc0BzQHOAbMBswHSAdQBzgG6AbMB2AHUAdIBswG2AbABsAG2AaoBqgG2AbMBywHSAbMBxAGzAbAB2AHSAdUBywGzAcQB2AHVAcoBxAGwAagBygHVAdIBqAGwAWQBsAGbAWQBjQF8AXcBYgFZAU0BjQF3AW4BTQFvAWkBaQFvAXcBOwFiATkBTQFGAWIBdgF3AXwBTQFpAUYBBAE7ATkBaQF3AXYBuAATATsBRgE5AWIBuAA7AQQBRgFpAXYB2gC4AAQBRgE/ATQBBAE5AR8BcQFDAXYBBAEfAdoARgF2ASkBRgE0AR8BRgEfATkBdgFDASkBKQE/AUYBPgE/AS0BRQE/AT4B2gAfARgBNAE/AUUBNAHPAB8BLQE/AScBGQEfAc8AKQEnAT8BKQFDAe0AGQEYAR8BQwEbAe0AKQHtACcBLQEnAe0AXwEbAUMB7QAbAfoAAAABAA4AAAAOAAgACAAOABkADQAGABUADQAMAAYADQAVABEAFQAkABEAEQAkAA0AFAANACQAkwGWAVsBWwGWAUIBlgGPAUIBkwFbAXABkwGSAZYBWwFzAXABnAGSAZMBcAFzAZMBlgGcAY8BlgGSAZwBRQGPATQBQgExAVsBBwExAUIBOgE0AY8BcwFbATEBWAE6AZwBOgGPAZwBMQEHASgBWAGcAYoBcwExAXIBNgEtAe0ANgHtAAcBKAEHAe0A7AAoAe0A7ADkACgB7QD6AOwA8gAoAeQA5ADsAKcAowDLAOQAowDkAKcAEgHkAMwAigCjAKcAxgDMAOQAxgDkAMsAawDMAMYAawDGAMsAywCjAIoAmACiAMsAywCiAGsAogCYAGsAmADLAIoAMgE1ATEBNQFyATEBewFyATUBjAFyAXsBKAEyATEBcgGMAYIBcwFyAYIBMgEoAQUBKAHyAAUBMgEFARIBMgESATUBBQHyABIBNQESAQwBDAF7ATUBewFjAX4BEgHyAOQAYwF7ARUBDAEVAXsBfgGEAaABoAGEAWMBFQGgAWMBhAF+AWMBBgEVAfQAzADrABUBDAHMABUB9AAVAfwA/AAVAesA9AD8ANQAFQFqAY4BoAEVAY4BBgH0ANQA6wDZANQA6wDMANkA2QDMANQA6wDUAPwAagEVAV0BEQEVAQYBFQE9AV0BFQERAT0BPQERAV0BagFdAaMBowFdAZgBmAFdAaEBoQGjAZgBXQFtAaEBbQFdAVYBLwENAekA6QD9AP8ALgHpAP8ALgH/AP0A6QANAdgA8wAuAf0A8wAsAS4B8wD9AN8A1gDzAN8A/QDpAN8AOAH2AEoB9gDVAOEA3QDVAPYA3QD2AO8A9gA4Ae4A3QDvANUASgFeAVUBOAFKAUsBFAHuADgB0ADvAPYAVQFeAWQBSgFVAUsBwADQAPYAFAE4AUsBwAD2AL4AwADvANAA7gC+APYAwACzAO8AxADAAL4A7wCoAGQAUAFkAZsBqADvALMAcwDEAL4AcwDAAMQAcwCoALMAcwCzAMAAIgG/AKEAoQDTACIBvwAiAWwB2AAiAdMA2AANASIB8wDWAAoBAgEKAdYAygDWAMMA1gD5AAIB1gDiAPEA4gDWAMoAwwCtAMoArQDDAMEA0QHXAdMB0QHWAdcB0AHRAdMB0AHIAdEBzAHIAdAB0AHTAcwB0wHFAcwBxQHTAc8BxQHPAbQBtAHCAcUBxgHHAcUBuAHGAcUBxQG+AbgBrAG4Ab4BtwHCAbQBxQHAAb4BwgHAAcUBrAG+AcABrAHAAcIBrAHCAbcBKwElAUoB9gAlASsBKwFKAfYAJQH2AOEAUwFKASUBhQFTASUB4QDVACUBJQHVAOAAyQAlAeAA1QDJAOAAvAD1ACUByQC8ACUBSgFTAV4B5gD+APUANAH+AM8AgwFTAYUBgwFeAVMBvAC2AL0AvAC9APUAyQCgALwAvACgALYAZQBoAGIAYgBrAGUAZQBrAHEAcQBoAGUAZwBrAGIAXABiAGgASwBOAGAAYgBgAE4AYABiAFwASwBgAFwATgBRAGIAcQBcAGgAUQBKAGIAhQBcAHEAhQBpAFwAXQBeAGIAXQBKAGYAXgBnAGIAQABKAFEAhQB/AGkAXQBmAF4AQABHAEoAaQB/AHAAcAB/AIMAcACDAIEAgQCDAIUAiACEAHwAggB8AIQAeQCIAHwAfAByAHkAbAB5AHIAeQBsAIAAbAByAHQAgABsAIkAcgB+AHQAdACJAGwAjQCAAJMAiAB5AIAAlgCAAIkAgACWAJMAiACAAIsArwC4AJYAnQCWAIkAkwCWAI0AuACNAJYAlgCdAK8AiwCAAKUAjgCdAIkAiwClAK4AkgCLAK4AoACSAK4AiwCSAIEAgQCSAKAArgCcAKAAtwGtAacBtwGnAasBvQG3AbQBrQG3Aa8BqQGnAa0BtwGxAa8BvQGxAbcBvQG0Ac8B0wHXAc8BzwHXAcoBvQHPAbEBzwHJAbEBqwGnAaYBzwHKAckBsQHJAcoBkwGmAacBpgFzAYsBpgGTAXMBiwGCAaYBggGMAaYBjAGBAaYBcwGCAYsBjAGVAYEBlQGMAYEBfQGBAYwBgQF+AasBfQGMAXsBaAGBAX0BeQGBAWgBfgGBAXkBewFoAX0BaAF7AXkBewF+AXkBfwGAAZABsgGQAYABsgGAAbsBqgGAAZ0BgAGuAbUBuwGAAbUBzgDaALoAGAG6ANoAugAYAecArgDOALoAugDnABkB5wAYARkBugAZAc8AtgC6AM8AugCcAK4AtgDPAL0AnAC6ALYAnAC2AKAA5gC9AM8A5gDPAP4A5gD1AL0AzgCuAKUAuADaAM4AgACNAKUApQCNAM4AzgC0ALgAtADOAI0AjQC4ALQAlwFSAYcBdAFSAXoBdAFlAVIBZQFEAVIBegFSAZcBegGXAVkBdAF6AVkBlwGHAZEBdAFZAWUBOwFlAWIBYgFlAVkBOwETAWUBIwAWABcAGAAjABcAIwAYAD4AIwA+ADUALQA+ABgALQAYABsAPgAtABsAGwAYABcAGwBGAEwAGwAuAEYAJwBGAC4A2wAeAQsB2wDlAJsA0gD6AJ4A0gCeALcAhAC3AJ4A0gDsAPoA7ADSALcAtwCnAOwApwC3AIoAtwCFAIoAEAHcAOMAEAEdAdwAxQDcAOIAxQDlANwA3ADlAOMA5QDFAJsAygDFAOIACwEQAeMAsgCsAJsAsgCbAMUAsgDFAMoAsgC5AKYAsgDKALkArACyAKYA5QDbAOMACwHjANsAygCtALkArQCmALkADwETAQkBTgETAQ8B8AAJARMBRAFlARMBUgFEAUkBEwFOATMBCQHwAA8B8ABOAQ8BSQEzAVIBMwFOAVIBGgAZACsAUwAaACsABgAKABoAGQAaAAoACAAZAAAAUwAzABoABgAZAAoAGgAVAAYAGQAGAAAAFQAaADMAUwBDADMAJwAzAEMAFQAmACQAMwAnACYAFQAzACYAVQBaAD8AWgBVAHAAagA/AFoAPwBqAGQAWgBjAGoAagBjAG4AWgBwAGMAlABkAGoAgQBuAGMAbgCGAGoAlABqAIYAZACUAO8AhgDvAJQApACGAKAA7wCGAKQApACgAMkA7wCkAMkAWgGwAZ8BnwGwAaoBWgFrAUsBWgFHAXgBSwFHAVoBRwFQAZsBRwFLAVABUAFVAWQBVQFQAUsBWAFnAToBigGFAVgBhQFnAVgBNAE6ARwBOgFnARwBNAEcAf4AZwGFARwBLwBCAEAAUQAvAEAAMAAvAEEAUQBLAC8AQQAvAEsASwBRAE4AIgBHACUAJQAeACIAJQBHADQALAA0AEcARwBEACwARwBAAEQALABEADQAQgBEAEAANABEAC8ALwBEAEIAmQB4AH4AmQB1AHgAmQCXAHUAlwCPAHUAdQB2AHQAjwCXAL8AdAB2AIkAdQCPAKoAdgB1AIkAqgCOAHUAZgFcAXwBXAFmAUwBZgF8AUwBXAFgAXwBYAFcAU8BXAFMAU8BdQCOAIkALQEHAT4BPgEHATwBQgE+ATwBLQE2AQcBQgE8AQcBQgFFAT4BQgGPAUUBmgGdAWEBnQEgAWEBgAEgAZ0BhgGdAZoBWgGaAWsBhgGaAVoBnQGGAaoBhgFaAaoBNwFsASIBSgBIAFAARQBQAEgASABKAEUARQBHACIARQBKAEcAMgBFACoAIgAqAEUAMgAxAEUAKgAiADIAJAAuABsAJAAbABcAFwAUACQAiAFZAY0BlwGNAVkBWQGIAU0BiAGNAW4BiAFvAU0BbwGIAXcBiAFuAXcB1wDpANgAtQG6AbsBswG6AbUBrgGqAbUBrgGAAaoBXQBiAFsAYgBWAFsAWwBKAF0AYgBKAFYAWwBWAEoARwGbAXgBeAGbAZQBeAGUAVoBlAGbAbABsAFaAZQBGwEeAfsAHgHbAPsA+wD6ABsBYQBkAKgAqAB9AGEAYQB9AHMAqABzAH0A8QAdAfkA3AAdAfEA1gDxAPkA4gDcAPEAhQElARwBHAElAQEBHAEBAf4A9QABASUBAQH1AP4AEwFJAUQBEwEzAUkB2wCeAPoA+wDbAPoAPwBSAFUAVABSAD8AVQBSAFwAUgBUAFwAPwBLAFQAoQC/AJkAgwB/AIUA"};
  let headMesh = null;
  const headData = () => {
    if (headMesh) return headMesh;
    const b64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
    const q = new Int16Array(b64(HEAD_LP.pos)), f = new Uint16Array(b64(HEAD_LP.idx)), P = [];
    for (let i = 0; i < q.length; i += 3) P.push([q[i] / 32767 * 1.2, q[i + 1] / 32767 * 1.2, q[i + 2] / 32767 * 1.2]);
    return (headMesh = { P, f, neck: HEAD_LP.neck });
  };
  /* add the scan to g: place(p) maps a vertex, keep(cy) chooses faces by their height, faces shaded pale mint (marble here) */
  function addHead(g, place, keep, lines) {
    const { P, f } = headData();
    for (let i = 0; i < f.length; i += 3) {
      const a = P[f[i]], b = P[f[i + 1]], c = P[f[i + 2]], cy = (a[1] + b[1] + c[1]) / 3;
      if (keep && !keep(cy)) continue;
      g.tri(place(a), place(b), place(c), ramp(.78 + .2 * cy), lines == null ? 2.18 : lines);
    }
  }
  /* a quarried block: each face a jittered grid, so it reads as rough stone with the site's grid lines on it */
  function roughBlock(g, x0, y0, z0, x1, y1, z1, col, n, amp, seed) {
    let sd = seed || 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647 - .5;
    const J = {}; const jit = (x, y, z) => { const k = x.toFixed(3) + ',' + y.toFixed(3) + ',' + z.toFixed(3); return J[k] || (J[k] = [r() * amp, r() * amp, r() * amp]); };
    const face = (o, u, v, nrm) => {
      const pt = (i, j) => { const x = o[0] + u[0] * i / n + v[0] * j / n, y = o[1] + u[1] * i / n + v[1] * j / n, z = o[2] + u[2] * i / n + v[2] * j / n, e = (i === 0 || j === 0 || i === n || j === n) ? .35 : 1, J2 = jit(x, y, z); return [x + J2[0] * e, y + (y > y0 + 1e-6 ? J2[1] * e : 0), z + J2[2] * e]; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), col, .32);
    };
    const W = x1 - x0, H = y1 - y0, D = z1 - z0;
    face([x0, y1, z1], [W, 0, 0], [0, 0, -D]); face([x0, y0, z1], [W, 0, 0], [0, H, 0]); face([x1, y0, z0], [-W, 0, 0], [0, H, 0]);
    face([x1, y0, z1], [0, 0, -D], [0, H, 0]); face([x0, y0, z0], [0, 0, D], [0, H, 0]);
  }
  /* a question mark, as a 2D polyline (unit height, centred), plus its dot */
  const QMARK = () => { const arc = Array.from({ length: 14 }, (_, i) => { const a = Math.PI * 1.05 - i / 13 * Math.PI * 1.45; return [Math.cos(a) * .3, .28 + Math.sin(a) * .26]; }); return { line: arc.concat([[0, .02], [0, -.16]]), dot: [0, -.38] }; };
  const onFront = (pts, cx, cy, z, s) => pts.map(([x, y]) => [cx + x * s, cy + y * s, z]);
  function pedestal(g, Y, top) { box(g, -.3, Y, -.24, .3, Y + .07, .24, ramp(.86), .34); box(g, -.18, Y + .07, -.14, .18, top - .07, .14, ramp(.8), .3); box(g, -.32, top - .07, -.26, .32, top, .26, ramp(.88), .34); }
  const HEADW = (model, extra) => Object.assign({ id: 'head', title: 'BlockHead', sub: 'A block of marble. Please touch.', href: 'bust.html', accent: '#7cf29a', scale: .78, y: -.04, model }, extra);

  /* A: the block. A rough block on its pedestal, a glowing question mark cut into its face, chips drifting up */
  function headBlock() {
    const g = new Geo(), ink = new Geo(), Y = -.1, T = Y + .5; plinth(g, .88, Y, 10); pedestal(g, Y, T);
    roughBlock(g, -.3, T, -.24, .3, T + .62, .24, ramp(.9), 4, .028, 7);
    const q = QMARK(); ink.tube(onFront(q.line, 0, T + .31, .245, .5), .011, ACC, false); ink.tube(ring(.03, 10, 0).map(([x, , z]) => [x, T + .31 - .19 + z, .245]), .009, ACC, true);
    return HEADW('head-block', { mark: [0, T + .66, 0], pin: 'Carrara · unfinished', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .16) }], motes: { n: 22, r: .55, y0: T - .05, h: .55, cols: [ACC, ramp(.95)] } });
  }
  /* B: half carved. The top of the block is gone and my head is coming out of it */
  function headCarve() {
    const g = new Geo(), ink = new Geo(), Y = -.1, T = Y + .5, s = .86; plinth(g, .88, Y, 10); pedestal(g, Y, T);
    roughBlock(g, -.3, T, -.24, .3, T + .3, .24, ramp(.9), 3, .03, 5);
    addHead(g, p => [p[0] * s, T - .12 + p[1] * s, p[2] * s], cy => cy > .36);
    ink.tube(ring(.36, 40, T + .305), .006, ACC, true);   /* the chisel line round the cut */
    return HEADW('head-carve', { mark: [0, T + s + .02, 0], pin: 'Carrara · half carved', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .16) }], motes: { n: 26, r: .5, y0: T + .25, h: .55, cols: [ACC, ramp(.95)] } });
  }
  /* C: the bust. Finished, on its pedestal, with a hairline crack glowing round the neck */
  function headBust() {
    const g = new Geo(), ink = new Geo(), Y = -.1, T = Y + .5, s = .66; plinth(g, .88, Y, 10); pedestal(g, Y, T);
    addHead(g, p => [p[0] * s, T + p[1] * s, p[2] * s]);
    const ny = T + HEAD_LP.neck * s; ink.tube(Array.from({ length: 30 }, (_, i) => { const a = i / 30 * TAU; return [Math.cos(a) * .1 * s * 1.3, ny + Math.sin(a * 3) * .012, Math.sin(a) * .09 * s * 1.3 + .01]; }), .006, ACC, true);
    return HEADW('head-bust', { mark: [0, T + s + .02, 0], pin: 'Carrara · finished, for now', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .16) }], motes: { n: 18, r: .5, y0: T, h: .5, cols: [ACC] } });
  }
  /* D: the drop. A floor tile with a ragged hole in it, the head falling through, cracks glowing out from the hole */
  function headDrop() {
    const g = new Geo(), ink = new Geo(), Y = -.1, half = .88, n = 12, step = 2 * half / n;
    let sd = 3; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const hole = Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU, rr = .26 + r() * .1; return [Math.cos(a) * rr, Math.sin(a) * rr]; });
    const inHole = (x, z) => { let c = false; for (let i = 0, j = hole.length - 1; i < hole.length; j = i++) { const [xi, zi] = hole[i], [xj, zj] = hole[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x0 = -half + i * step, z0 = -half + j * step, cx = x0 + step / 2, cz = z0 + step / 2; if (inHole(cx, cz) || Math.hypot(cx, cz) < .3) continue; g.quad([x0, Y, z0], [x0, Y, z0 + step], [x0 + step, Y, z0 + step], [x0 + step, Y, z0], ramp(.14), .28); }
    const c = [[-half, Y, -half], [half, Y, -half], [half, Y, half], [-half, Y, half]], yb = Y - .12; cutSide(g, [c[1], c[0]], yb); cutSide(g, [c[2], c[1]], yb); cutSide(g, [c[3], c[2]], yb); cutSide(g, [c[0], c[3]], yb);
    /* the hole's ragged ring of floor between the grid cells and the hole edge, and its rim going down */
    for (let i = 0; i < hole.length; i++) { const a = hole[i], b = hole[(i + 1) % hole.length], A2 = [a[0] * 1.45, a[1] * 1.45], B2 = [b[0] * 1.45, b[1] * 1.45]; g.quad([a[0], Y, a[1]], [A2[0], Y, A2[1]], [B2[0], Y, B2[1]], [b[0], Y, b[1]], ramp(.16), .2); g.quad([a[0], Y, a[1]], [b[0], Y, b[1]], [b[0], Y - .12, b[1]], [a[0], Y - .12, a[1]], ramp(.3), 4.3); }
    hole.forEach(([x, z], k) => { if (k % 2) return; const pts = [[x, Y + .004, z]]; let px = x, pz = z, a = Math.atan2(z, x); for (let m = 0; m < 5; m++) { a += (r() - .5) * .8; px += Math.cos(a) * .09; pz += Math.sin(a) * .09; if (Math.abs(px) > half - .05 || Math.abs(pz) > half - .05) break; pts.push([px, Y + .004, pz]); } ink.tube(pts, .005, ACC, false); });
    const s = .5, head = new Geo(); addHead(head, p => [p[0] * s, p[1] * s - (HEAD_LP.neck + .05) * s, p[2] * s], cy => cy > HEAD_LP.neck - .02);
    return HEADW('head-drop', { scale: .8, mark: [0, .4, 0], pin: 'mind the gap', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .12) }, { solid: head, markFixed: true, spin: t => M4.chain(M4.T(0, .12 + Math.sin(t * 1.3) * .05, 0), M4.RY(t * .5), M4.RZ(Math.sin(t * .9) * .25), M4.RX(.2)) }], motes: { n: 20, r: .4, y0: Y - .1, h: .6, cols: [ACC, ramp(.95)] } });
  }
  /* E: the cabinet. A little arcade cabinet with my head in pixels on its glowing screen */
  function headCabinet() {
    const g = new Geo(), ink = new Geo(), Y = -.1; plinth(g, .88, Y, 10);
    const dk = ramp(.2), md = ramp(.34);
    box(g, -.26, Y, -.22, .26, Y + .5, .2, dk, .3); box(g, -.26, Y + .5, -.22, .26, Y + 1.02, .06, dk, .3);       /* body, upper body */
    box(g, -.28, Y + .48, -.04, .28, Y + .56, .3, md, .3);                                                          /* control panel */
    box(g, -.27, Y + 1.02, -.22, .27, Y + 1.14, .1, md, .3);                                                        /* marquee box */
    box(g, -.05, Y + .56, .12, -.03, Y + .64, .14, ramp(.6), .3); box(g, -.07, Y + .64, .1, -.01, Y + .68, .16, ramp(.9), .3); /* stick */
    for (const x of [.06, .14]) box(g, x - .025, Y + .56, .13, x + .025, Y + .58, .18, ramp(.95), .3);             /* buttons */
    const sz = .068, px = (x, y, c) => { const x0 = -.21 + x * .042, y0 = Y + .95 - y * .042; ink.quad([x0, y0, .065], [x0 + .036, y0, .065], [x0 + .036, y0 - .036, .065], [x0, y0 - .036, .065], c, -1, [0, 0, 1]); };
    /* a pixel bust: rows of a little sprite (#: bright, o: dim) */
    ['...####...', '..######..', '..#o##o#..', '..######..', '...#oo#...', '....##....', '..######..', '.########.'].forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') px(x, y, ch === '#' ? ACC : ACC.map(v => v * .45)); }));
    ink.quad([-.25, Y + 1.12, .105], [.25, Y + 1.12, .105], [.25, Y + 1.04, .105], [-.25, Y + 1.04, .105], ACC.map(v => v * .8), -1, [0, 0, 1]);
    return HEADW('head-cabinet', { mark: [0, Y + 1.16, 0], pin: 'insert head', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .16 + .4) }], motes: null });
  }
  /* F: shatter. The block bursts into fragments round the bust and pulls itself back together, over and over */
  function headShatter() {
    const g = new Geo(), Y = -.1, T = Y + .5, s = .62; plinth(g, .88, Y, 10); pedestal(g, Y, T);
    addHead(g, p => [p[0] * s, T + p[1] * s, p[2] * s]);
    const parts = [{ solid: g, spin: t => M4.RY(t * .16) }];
    const bx = [-.3, 0, .3], by = [T, T + .31, T + .62], bz = [-.24, 0, .24]; let k = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let l = 0; l < 2; l++) {
      const f = new Geo(); roughBlock(f, bx[i], by[j], bz[l], bx[i + 1], by[j + 1], bz[l + 1], ramp(.9), 2, .02, 3 + k);
      const d = [(i - .5) * 2, j * .8 + .2, (l - .5) * 2], ph = k++ * .13;
      parts.push({ solid: f, spin: t => { const u = Math.max(0, Math.sin(t * .7 + ph)), e = u * u * .34; return M4.chain(M4.RY(t * .16), M4.T(d[0] * e, d[1] * e * .8, d[2] * e), M4.RX(e * 2 * (j ? 1 : -1))); } });
    }
    return HEADW('head-shatter', { mark: [0, T + .7, 0], pin: 'Carrara · in pieces', parts, motes: { n: 20, r: .5, y0: T, h: .55, cols: [ACC, ramp(.95)] } });
  }
  /* G: blockhead. Literally a block of marble, with my face pushing out of its front */
  function headRelief() {
    const g = new Geo(), ink = new Geo(), Y = -.1, T = Y + .3, s = .95; plinth(g, .88, Y, 10);
    box(g, -.22, Y, -.2, .22, T, .2, ramp(.82), .3);
    roughBlock(g, -.32, T, -.28, .32, T + .62, .2, ramp(.9), 4, .022, 9);
    const { neck } = HEAD_LP;
    addHead(g, p => [p[0] * s, T + .02 + (p[1] - neck) * s, p[2] * s + .06], cy => cy > neck + .02, 2.12);
    ink.tube([[-.32, T + .002, .205], [.32, T + .002, .205]], .004, ACC, false);
    return HEADW('head-relief', { mark: [0, T + .66, 0], pin: 'BlockHead', parts: [{ solid: g, glow: ink, spin: t => M4.RY(Math.sin(t * .4) * .7) }], motes: { n: 14, r: .45, y0: T, h: .5, cols: [ramp(.95)] } });
  }
  /* H: the chisel. A chisel taps at the block; chips fly */
  function headChisel() {
    const g = new Geo(), ink = new Geo(), Y = -.1, T = Y + .5; plinth(g, .88, Y, 10); pedestal(g, Y, T);
    roughBlock(g, -.3, T, -.24, .3, T + .62, .24, ramp(.9), 4, .028, 13);
    const ch = new Geo(); box(ch, -.035, -.04, -.035, .035, .44, .035, ramp(.82), .3); box(ch, -.045, .44, -.045, .045, .66, .045, ramp(.5), .3);     /* blade shaft + handle */
    ch.tri([-.035, -.04, -.035], [.035, -.04, -.035], [0, -.14, 0], ramp(.95), 2.2); ch.tri([.035, -.04, .035], [-.035, -.04, .035], [0, -.14, 0], ramp(.95), 2.2);
    ch.tri([-.035, -.04, .035], [-.035, -.04, -.035], [0, -.14, 0], ramp(.9), 2.2); ch.tri([.035, -.04, -.035], [.035, -.04, .035], [0, -.14, 0], ramp(.9), 2.2);
    ink.tube([[.18, T + .5, .245], [.26, T + .44, .245], [.22, T + .38, .245]], .005, ACC, false); /* a fresh crack where it bites */
    const tap = t => { const u = (t * 1.4) % 1; return u < .12 ? -u / .12 * .03 : u < .3 ? -.03 + (u - .12) / .18 * .03 : 0; };
    return HEADW('head-chisel', { mark: [0, T + .66, 0], pin: 'Carrara · in progress', parts: [{ solid: g, glow: ink, spin: t => M4.RY(t * .16) }, { solid: ch, spin: t => M4.chain(M4.RY(t * .16), M4.T(.24, T + .52 + .13, .34), M4.RZ(.75), M4.RX(-.55), M4.T(0, tap(t) * 3, 0)) }], motes: { n: 26, r: .3, y0: T + .4, h: .45, cols: [ramp(.95), ACC] } });
  }
  /* ---------- each world in its own experience's style (the homepage's models) ---------- */
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function loadTerrain() {
    const T = self.HERO_TERRAIN, b = atob(T.h), NX = T.nx, NZ = T.nz, H = new Float32Array(NX * NZ);
    for (let k = 0; k < H.length; k++) H[k] = b.charCodeAt(k) / 255;
    const at = (fi, fj) => { fi = Math.max(0, Math.min(NX - 1.001, fi)); fj = Math.max(0, Math.min(NZ - 1.001, fj)); const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, h = (a, c) => H[c * NX + a];
      return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
    return { T, NX, NZ, H, at, AR: T.d / T.w };
  }

  /* The Climb, in climb.html's travel-poster look: flat stepped bands (pine, meadow, sage, lavender rock, snow), navy
     outlines, earth-cut sides, a scatter of pines on the lower slopes, flat poster lighting, a cream postcard pin */
  const POSTER = { cream: '#f4efe2', navy: '#2b2a4a', red: '#c8432f', gold: '#f2c14e', lav: '#8d7fc6', pine: '#1f3d2b', pine2: '#2c5236', earth: '#5a3d28' };
  /* a two-tier pine: two six-sided cones, outward normals so they light like the range */
  function pine(g, x, y, z, s, col) {
    const tier = (y0, r, h) => { for (let k = 0; k < 6; k++) {
      const a0 = k / 6 * TAU, a1 = (k + 1) / 6 * TAU, am = (a0 + a1) / 2, nl = Math.hypot(h, r), n = [Math.cos(am) * h / nl, r / nl, Math.sin(am) * h / nl];
      g.tri([x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r], [x, y0 + h, z], col, 0, null, n); } };
    tier(y, s * .55, s * 1.1); tier(y + s * .55, s * .38, s * .9);
  }
  const spins = [t => M4.RY(t * .16), t => M4.RY(-t * .14), t => M4.RY(Math.sin(t * .4) * .7)];
  function climbPoster() {
    usePal({ ramp: ['#3f7040', '#5f8f45', '#8fae5c', '#b9c27a', POSTER.lav, POSTER.cream], steps: 6, side: POSTER.earth, lw: .45 });
    const D = loadTerrain(), g = new Geo(), YS = .46, P = heightTile(g, D.NX, D.NZ, D.AR, (x, z, i, j) => D.H[j * D.NX + i], YS);
    seed = 11;
    for (let n = 0, tries = 0; n < 110 && tries < 4000; tries++) {
      const fi = 1 + rnd() * (D.NX - 3), fj = 1 + rnd() * (D.NZ - 3), h = D.at(fi, fj);
      if (h < .04 || h > .4) continue;
      const x = (fi / (D.NX - 1) - .5) * 2, z = (fj / (D.NZ - 1) - .5) * 2 * D.AR;
      pine(g, x, h * YS - .004, z, .028 + rnd() * .022, hex(rnd() < .5 ? POSTER.pine : POSTER.pine2)); n++;
    }
    return { id: 'climb', title: 'The Climb', sub: 'Hike Mt. Washington through my story', href: 'climb.html', scale: .84, y: -.1,
      accent: POSTER.gold, line: POSTER.navy, light: [.66, .46], glow: 'rgba(242,193,78,.13)', pin: 'Mt. Washington · 6,288 ft',
      pinStyle: { dot: POSTER.red, bg: POSTER.cream, ink: POSTER.navy, line: POSTER.navy, font: '600 11px/1 "IBM Plex Mono",ui-monospace,monospace' },
      mark: P(D.T.peak[0], D.T.peak[1]), parts: [{ solid: g, spin: spins[0] }], motes: null };
  }

  /* Sigil, in sigil.html's void and ink: the circuit board in indigo-black, cyan traces, a gold pentagram and chip
     glyph, each lead and pad in one glyph's colour, a gold Cinzel pin */
  const VOID = { ink: '#7fe9ff', gold: '#f3cf86', lav: '#c49bff' };
  const GLYPH_COLS = ['#ffd27a', '#7fe9ff', '#c49bff', '#7dffc4', '#ffa474', '#ff9ad5'];
  function sigilVoid() {
    usePal({ ramp: ['#07061a', '#120e2e', '#1d1746', '#3a2f6e', '#7a68c4', '#c49bff'], side: '#0a0818', lw: .8 });
    const cols = GLYPH_COLS.map(hex);
    const { g, ink, Y } = circuitBoard({ trace: hex(VOID.ink), star: hex(VOID.gold), chip: hex(VOID.gold), chipRing: hex(VOID.lav).map(v => v * .7), leads: cols.map(c => c.map(v => v * .7)), pads: cols, pin: hex('#2a2152') });
    return { id: 'sigil', title: 'Sigil', sub: 'Draw glyphs in the dark to summon my story', href: 'magic/sigil.html', scale: .76, y: -.02,
      accent: VOID.ink, line: '#5b4bb0', light: [.4, .75], glow: 'rgba(127,233,255,.12)', pin: 'Sigil · six glyphs',
      pinStyle: { dot: VOID.ink, bg: 'rgba(5,4,13,.88)', ink: VOID.gold, line: 'rgba(127,233,255,.45)', font: '600 11px/1 Cinzel,"Iowan Old Style",Georgia,serif', ls: '.12em' },
      mark: [0, Y + .12, 0], parts: [{ solid: g, glow: ink, spin: spins[1] }], motes: { n: 30, r: .8, y0: -.08, h: .5, cols } };
  }

  /* BlockHead, in bust.html's gallery: the block with my face pushing out of it, in white Carrara with grey veins, on a
     black slab and fluted bronze column, in a dark room, with an ivory italic serif pin */
  const GAL = { ink: '#efe8dc', gold: '#d8b46a', bronze: '#b08a4e', bronze2: '#7a5c32', slab: '#141313' };
  /* a surface of revolution round (cx, cz): prof is [[r, y], ...] bottom to top, colOf(k) colours band k */
  function lathe(g, prof, n, colOf, cx, cz) {
    cx = cx || 0; cz = cz || 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], col = colOf(k), dr = r0 - r1, dy = y1 - y0, L = Math.hypot(dr, dy) || 1;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, am = (a0 + a1) / 2, nn = [Math.cos(am) * dy / L, dr / L, Math.sin(am) * dy / L], c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        g.quad([cx + c0 * r0, y0, cz + s0 * r0], [cx + c1 * r0, y0, cz + s1 * r0], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1], col, 0, nn);
      }
    }
  }
  /* bust.html's stand: a black slab, a fluted bronze column (24 flutes), a black slab on top */
  function bronzeStand(g, Y, top, w, d) {
    box(g, -w - .03, Y, -d - .03, w + .03, Y + .05, d + .03, hex(GAL.slab), .15);
    const flutes = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * TAU, r = (i % 2 ? .155 : .178); return [Math.cos(a) * r, Math.sin(a) * r]; });
    g.prism(flutes, Y + .05, top - .05, hex(GAL.bronze), hex(GAL.bronze), 0, 0);
    lathe(g, [[.2, Y + .05], [.2, Y + .08], [.178, Y + .09]], 32, () => hex(GAL.bronze2));
    lathe(g, [[.178, top - .07], [.2, top - .06], [.2, top - .05]], 32, () => hex(GAL.bronze2));
    box(g, -w, top - .05, -d, w, top, d, hex(GAL.slab), .15);
  }
  /* grey veins wandering across a face: o is a corner, u and v span the face, nrm lifts them off it */
  function veins(g, o, u, v, nrm, n, seed0) {
    let sd = seed0; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < n; k++) {
      let a = r(), b = r(), ang = -.6 + r() * .5 + (r() < .5 ? 0 : Math.PI); const pts = [];
      for (let m = 0; m < 9; m++) {
        pts.push([o[0] + u[0] * a + v[0] * b + nrm[0], o[1] + u[1] * a + v[1] * b + nrm[1], o[2] + u[2] * a + v[2] * b + nrm[2]]);
        ang += (r() - .5) * .9; a += Math.cos(ang) * .09; b += Math.sin(ang) * .09; if (a < 0 || a > 1 || b < 0 || b > 1) break;
      }
      if (pts.length > 1) g.tube(pts, .0032 + r() * .002, hex(r() < .5 ? '#8c8a87' : '#a9a6a1'), false, 0);
    }
  }
  function headGallery() {
    usePal({ ramp: ['#0b0b0b', '#161514', '#2b2927', '#8f8a83', '#e6e2da', '#f8f6f1'], side: '#0d0c0c', lw: .55, sideLine: .3, floorLine: .3 });
    const g = new Geo(), vg = new Geo(), Y = -.1, T = Y + .36, s = .95; plinth(g, .88, Y, 10);
    bronzeStand(g, Y, T, .3, .26);
    roughBlock(g, -.32, T, -.28, .32, T + .62, .2, ramp(.93), 4, .02, 9);
    const { neck } = HEAD_LP;
    addHead(g, p => [p[0] * s, T + .02 + (p[1] - neck) * s, p[2] * s + .06], cy => cy > neck + .02, 2.08);
    veins(vg, [-.32, T + .62, .2], [.64, 0, 0], [0, 0, -.48], [0, .012, 0], 5, 3);
    veins(vg, [.32, T, .2], [0, 0, -.48], [0, .62, 0], [.012, 0, 0], 6, 7);
    veins(vg, [-.32, T, -.28], [0, 0, .48], [0, .62, 0], [-.012, 0, 0], 6, 17);
    veins(vg, [-.32, T + .3, .2], [.12, 0, 0], [0, .32, 0], [0, 0, .014], 2, 29);
    veins(vg, [.2, T + .3, .2], [.12, 0, 0], [0, .32, 0], [0, 0, .014], 2, 31);
    const spin = spins[2];
    return HEADW('head-gallery', { accent: GAL.gold, line: '#6e6a64', light: [.5, .62], glow: 'rgba(239,232,220,.09)', pin: 'BlockHead · Self-Portrait, 2026',
      pinStyle: { dot: GAL.gold, bg: 'rgba(7,7,7,.86)', ink: GAL.ink, line: 'rgba(216,180,106,.55)', font: 'italic 400 15px/1 "Instrument Serif",Georgia,serif' },
      mark: [0, T + .68, 0], parts: [{ solid: g, spin }, { solid: vg, spin }], motes: { n: 16, r: .45, y0: T, h: .55, cols: [hex('#f8f6f1'), hex(GAL.gold)] } });
  }
  const MODELS = { terrain: terrainWorld, circuit: circuitWorld, 'head-block': headBlock, 'head-carve': headCarve, 'head-bust': headBust, 'head-drop': headDrop, 'head-cabinet': headCabinet, 'head-shatter': headShatter, 'head-relief': headRelief, 'head-chisel': headChisel,
    'climb-poster': climbPoster, 'sigil-void': sigilVoid, 'head-gallery': headGallery };
  const modelFor = x => MODELS[x.model] || (x.id === 'climb' ? MODELS.terrain : x.id === 'sigil' ? MODELS.circuit : null);

  // Precompute once off the UI thread, transferring the packed vertex arrays
  // directly. Shipping expanded geometry would add 1.5 MB before compression.
  if (typeof document === 'undefined') {
    self.onmessage = ({data}) => {
      self.HERO_TERRAIN = data.terrain;
      const buffers = [], models = {};
      for (const id of data.ids) {
        if (!MODELS[id]) continue;
        usePal({});
        const world = MODELS[id]();
        if (world.parts.some(p => !spins.includes(p.spin))) continue;
        for (const part of world.parts) {
          part.spin = spins.indexOf(part.spin);
          for (const key of ['solid','glow']) if (part[key]) {
            part[key] = new Float32Array(part[key].v);
            buffers.push(part[key].buffer);
          }
        }
        models[id] = world;
      }
      self.postMessage(models, buffers);
    };
    return;
  }

  function prepare(experiences) {
    return new Promise(resolve => {
      let worker, timeout;
      function finish(models) {
        clearTimeout(timeout);
        worker?.terminate();
        resolve(models);
      }
      try {
        worker = new Worker('hero-orbit.js');
        worker.onmessage = ({data}) => {
          for (const world of Object.values(data)) for (const part of world.parts) {
            part.spin = spins[part.spin];
            for (const key of ['solid','glow']) if (part[key]) part[key] = Object.assign(new Geo(), {v:part[key]});
          }
          finish(data);
        };
        worker.onerror = () => finish(null);
        timeout = setTimeout(() => finish(null), 1200);
        worker.postMessage({ids: experiences.filter(x => !x.soon).map(x => x.model), terrain:self.HERO_TERRAIN});
      } catch { finish(null); }
    });
  }

  let cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true;
    const st = document.createElement('style');
    st.textContent = '.ho-pin{position:absolute;left:0;top:0;pointer-events:none;will-change:transform,opacity;transition:opacity .35s}' +
      '.ho-pin i{position:absolute;display:block}' +
      '.ho-pin .d{left:-3px;top:-3px;width:6px;height:6px;border-radius:50%;background:var(--pd,#7cf29a)}' +
      '.ho-pin .r{left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;border:1px solid var(--pd,#7cf29a);animation:hop 1.6s linear infinite}' +
      '.ho-pin .s{left:-.5px;top:-34px;width:1px;height:34px;background:rgba(232,236,231,.7)}' +
      '.ho-pin span{position:absolute;bottom:33px;left:0;transform:translateX(-50%);white-space:nowrap;padding:4px 7px;font:var(--pf,500 11px/1 "JetBrains Mono",ui-monospace,monospace);letter-spacing:var(--pls,0);color:var(--pt,#e8ece7);background:var(--pb,rgba(10,11,10,.85));border:1px solid var(--pl,rgba(124,242,154,.4))}' +
      '@keyframes hop{from{transform:scale(.18);opacity:1}to{transform:scale(1);opacity:0}}' +
      '.ho-cap{position:absolute;left:0;right:0;bottom:1%;text-align:center;font:500 12px/1.45 "JetBrains Mono",ui-monospace,monospace;color:#8c968b;pointer-events:none}' +
      '.ho-cap .t{display:block;font-weight:600;font-size:14px;color:#e8ece7}.ho-cap .t b{font-weight:500;color:var(--ca,#7cf29a);margin-left:8px;transition:color .3s}' +
      '.ho-dots{display:flex;gap:4px;justify-content:center;margin-top:4px;pointer-events:auto}' +
      '.ho-dots button{width:22px;height:18px;padding:0;border:0;background:none;cursor:pointer;display:grid;place-items:center}' +
      '@media (pointer:coarse){.ho-dots button{width:36px;height:32px}}' +
      '.ho-dots button::before{content:"";width:8px;height:8px;border-radius:50%;border:1px solid #8c968b;transition:background .25s,border-color .25s}' +
      '.ho-dots button[aria-current=true]::before{background:var(--ca,#7cf29a);border-color:var(--ca,#7cf29a);box-shadow:0 0 8px var(--ca,#7cf29a)}' +
      '@media (prefers-reduced-motion:reduce){.ho-pin .r{display:none}}';
    document.head.appendChild(st);
  }

  function mount(canvas, opt) {
    opt = opt || {};
    const list = (opt.experiences || []).filter(x => !x.soon && modelFor(x));
    if (!list.length || !self.HERO_TERRAIN) return null;
    let gl = null;
    try { gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch (_) {}
    if (!gl || !gl.getExtension('OES_standard_derivatives')) return null;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let P, PP, L, LP, A, AP, worlds = [], lost = false;
    function build() {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); return p; };
      P = prog(VS, FS); PP = prog(PVS, PFS);
      const loc = (p, n) => gl.getUniformLocation(p, n), att = (p, n) => gl.getAttribLocation(p, n);
      L = { M: loc(P, 'uM'), VP: loc(P, 'uVP'), G: loc(P, 'uG'), Dim: loc(P, 'uDim'), Dpr: loc(P, 'uDpr'), Li: loc(P, 'uL'), K: loc(P, 'uK') };
      LP = { M: loc(PP, 'uM'), VP: loc(PP, 'uVP'), T: loc(PP, 'uT'), H: loc(PP, 'uH'), Px: loc(PP, 'uPx'), Dim: loc(PP, 'uDim') };
      A = { P: att(P, 'aP'), N: att(P, 'aN'), U: att(P, 'aU'), C: att(P, 'aC'), L: att(P, 'aL') }; AP = { P: att(PP, 'aP'), C: att(PP, 'aC'), S: att(PP, 'aS') };
      worlds = list.map(x => {
        usePal({}); const w = opt.prepared?.[x.model] || modelFor(x)();
        const parts = w.parts.map(p => ({ spin: p.spin, markFixed: p.markFixed, solid: p.solid && p.solid.build(gl), glow: p.glow && p.glow.build(gl) }));
        let motes = null;
        if (w.motes && !reduced) { const m = w.motes, a = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < m.n; i++) { const an = rnd() * TAU, r = Math.sqrt(rnd()) * m.r, c = m.cols[i % m.cols.length]; a.push(Math.cos(an) * r, m.y0, Math.sin(an) * r, c[0], c[1], c[2], rnd()); } const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); motes = { buf: b, n: m.n, h: m.h }; }
        return Object.assign({}, w, { title: x.title, href: x.href, sub: x.sub || w.sub, pin: x.pin || w.pin, parts, motes, g: hex(w.line || w.accent) });
      });
    }
    try { build(); } catch (e) { console.warn('hero-orbit:', e.message); return null; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { gl.getExtension('OES_standard_derivatives'); try { build(); lost = false; go(); } catch (_) {} });

    /* the DOM around it: one pin per world, and a caption with dots */
    css();
    const host = canvas.parentNode, n = worlds.length, step = TAU / n;
    const pins = worlds.map(w => { const el = document.createElement('div'); el.className = 'ho-pin'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<i class="r"></i><i class="s"></i><i class="d"></i><span></span>'; el.querySelector('span').textContent = w.pin;
      const ps = w.pinStyle; if (ps) { el.style.setProperty('--pd', ps.dot); el.style.setProperty('--pb', ps.bg); el.style.setProperty('--pt', ps.ink); el.style.setProperty('--pl', ps.line); el.style.setProperty('--pf', ps.font); if (ps.ls) el.style.setProperty('--pls', ps.ls); }
      host.appendChild(el); return el; });
    const cap = document.createElement('div'); cap.className = 'ho-cap';
    cap.innerHTML = '<span class="t"></span><span class="s"></span>' + (n > 1 ? '<div class="ho-dots" role="group" aria-label="Experiences"></div>' : '');
    const label = document.createElement('span');
    if (host.classList.contains('model')) {
      label.className = 'ho-label';
      cap.prepend(label);
    }
    host.appendChild(cap);
    const capT = cap.querySelector('.t'), capS = cap.querySelector('.s'), dots = cap.querySelector('.ho-dots');
    if (dots) worlds.forEach((w, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Show ' + w.title); b.addEventListener('click', () => turnTo(i)); dots.appendChild(b); });

    let W = 1, H = 1, dpr = 1, th = 0, vel = 0, drag = null, target = 0, dwell = 0, raf = 0, last = 0, clock = 0, frontI = -1, hover = -1, visible = true, onScreen = true, alive = true, hits = [], ox = 0, oy = 0;
    const camVP = { VP: null, Ro: n > 1 ? 1.22 : 0 };
    let quality = 1, samples = 0, elapsed = 0;
    // Two different thresholds keep the buffer stable around 50 fps.
    function tune(dt) {
      if (reduced || drag || !dt) return;
      elapsed += dt; samples++;
      if (elapsed < 2) return;
      const fps = samples / elapsed;
      elapsed = samples = 0;
      const next = fps < 40 ? Math.max(.65,quality-.175) :
        fps > 56 ? Math.min(1,quality+.0875) : quality;
      if (next !== quality) { quality = next; resize(); }
    }
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1) * quality; W = canvas.clientWidth || 1; H = canvas.clientHeight || 1;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      /* the canvas's offset in its box, for the pins: read here, not every frame (a forced layout read per frame) */
      ox = canvas.offsetLeft; oy = canvas.offsetTop;
      const dist = 4.75, pit = .44, eye = [0, Math.sin(pit) * dist + .1, Math.cos(pit) * dist];
      camVP.VP = M4.mul(M4.persp(n > 1 ? .70 : .62, W / H, .1, 50), M4.look(eye, [0, -.42, 0], [0, 1, 0]));
      if (!raf) draw();
    }
    /* the front world sits a little left of centre so the one behind stays visible, back right */
    const OFF = n > 1 ? .42 : 0;
    /* Keep the same vertical framing across breakpoints. The wider field of view and
       shallow tilt leave room for the rear sculpture and the nearest spinning corners. */
    const TILT = .06, lift = n > 1 ? .24 : .34;
    const place = (i, t) => { const a = i * step + th - OFF, bob = reduced ? 0 : Math.sin(t * .8 + i * 2) * .025, z0 = Math.cos(a) * camVP.Ro;
      return { x: Math.sin(a) * camVP.Ro, y: bob + lift - z0 * TILT, z: z0 * Math.cos(TILT), front: n > 1 ? (Math.cos(a + OFF) + 1) / 2 : 1 }; };
    // Ease into each stop so the outgoing and incoming worlds trade focus smoothly.
    function depthContrast(p) {
      if (!opt.depthContrast || n < 2) return { ...p, factor: 1, shade: 1 };
      const t = Math.max(0, Math.min(1, (p.front - .58) / .42));
      const weight = (t * t * (3 - 2 * t)) ** 2;
      const back = (1 - weight) * Math.min(1, (1 - p.front) * 1.35);
      // Separate the rear silhouettes and leave room for the front tile's corners.
      const rear = Math.max(0, -p.z / camVP.Ro);
      return {
        ...p,
        x: (p.x + Math.tanh(4 * p.x) * rear * .86) * (1 - .12 * weight),
        y: p.y + rear * .095 + .15 * weight * .38,
        factor: 1 + .15 * weight - .12 * back,
        shade: 1 - .20 * back
      };
    }
    const proj = (x, y, z) => { const p = M4.apply(camVP.VP, x, y, z); return [(p[0] / p[3] * .5 + .5) * W, (1 - (p[1] / p[3] * .5 + .5)) * H, p[3]]; };
    const LI = (() => { const v = [-.5, .75, .45], l = Math.hypot(...v); return v.map(c => c / l); })();
    function bind(b) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); const s = 48;
      gl.vertexAttribPointer(A.P, 3, gl.FLOAT, false, s, 0); gl.vertexAttribPointer(A.N, 3, gl.FLOAT, false, s, 12); gl.vertexAttribPointer(A.U, 2, gl.FLOAT, false, s, 24);
      gl.vertexAttribPointer(A.C, 3, gl.FLOAT, false, s, 32); gl.vertexAttribPointer(A.L, 1, gl.FLOAT, false, s, 44);
    }
    function draw() {
      if (!alive || lost) return;
      const t = reduced ? 1.5 : clock;
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const mats = worlds.map((w, i) => {
        const p = depthContrast(place(i, t));
        // A wider, shallower orbit for the full-width desktop preview.
        if (n === 3 && W / H > 2.2) {
          const angle = i * step + th;
          const depth = Math.cos(angle);
          p.x = Math.sin(angle) * 1.36 * W / H;
          p.z = depth * .55;
          p.y = -.27 - .21 * depth + (reduced ? 0 : .025 * Math.sin(t * .8 + i * 2));
          p.factor = 1.39 + .03 * depth;
          p.shade = 1 + .65 * (1 - p.front);
          if (canvas.dataset.view === 'Gallery') {
            p.x = Math.sin(angle) * 1.34 * W / H;
            p.z = depth * .08;
            p.y = -.36;
            p.factor = 1.48 / (.82 + .18 * p.front);
            p.shade = (.85 + .15 * p.front) / (.42 + .58 * Math.pow(p.front, 1.4));
          }
        }
        // Optional orbit presets. Keep projection and hit testing in the same space.
        const preset = canvas.orbitPreview;
        if (preset && n === 3) {
          const a = i * step + th, d = Math.cos(a), side = Math.sin(a);
          const { radius, rise, tilt, near, far, depth, light } = preset;
          const scale = Math.min(1, W / H / 2.55);
          p.x = side * radius * W / H * (1 - .11 * side ** 8);
          p.z = depth * d;
          p.y = -.30 + scale * (tilt * side - rise * d) + (reduced ? 0 : .022 * Math.sin(t+i));
          p.factor = scale * (far + (near - far) * p.front ** 3);
          p.shade = (light + (1-light) * p.front) / (.42 + .58 * p.front ** 1.4);
        }
        const dim = p.shade * (.42 + .58 * Math.pow(p.front, 1.4));
        const scale = w.scale * p.factor * (.82 + .18 * p.front);
        const base = M4.chain(M4.T(p.x, p.y + w.y, p.z), M4.S(scale));
        return { w, i, p, dim, base };
      }).sort((a, b) => a.p.z - b.p.z);
      /* worlds are drawn one at a time, back to front, with the depth buffer cleared between them: the tiles are wider
         than the gaps on the ring, so with one shared depth buffer a spinning corner would slice into its neighbour.
         This way a nearer world always paints whole over the ones behind it. */
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(P); gl.uniformMatrix4fv(L.VP, false, camVP.VP); gl.uniform1f(L.Dpr, dpr); gl.uniform3f(L.Li, LI[0], LI[1], LI[2]);
      gl.useProgram(PP); gl.uniformMatrix4fv(LP.VP, false, camVP.VP); gl.uniform1f(LP.T, t); gl.uniform1f(LP.Px, 26 * dpr * (H / 500));
      for (const m of mats) {
        gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
        /* solids */
        gl.useProgram(P); gl.disable(gl.BLEND);
        for (const k of [A.P, A.N, A.U, A.C, A.L]) gl.enableVertexAttribArray(k);
        gl.uniform3fv(L.G, m.w.g); gl.uniform2fv(L.K, m.w.light || [.36, .8]); gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.12 : 1));
        for (const part of m.w.parts) if (part.solid) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.solid); gl.drawArrays(gl.TRIANGLES, 0, part.solid.count); }
        /* glowing strokes: additive, depth-tested, not written */
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.15 : 1));
        for (const part of m.w.parts) if (part.glow) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.glow); gl.drawArrays(gl.TRIANGLES, 0, part.glow.count); }
        for (const k of [A.P, A.N, A.U, A.C, A.L]) gl.disableVertexAttribArray(k);
        /* rising bits */
        if (m.w.motes) {
          const mo = m.w.motes; gl.useProgram(PP);
          for (const k of [AP.P, AP.C, AP.S]) gl.enableVertexAttribArray(k);
          gl.uniformMatrix4fv(LP.M, false, m.base); gl.uniform1f(LP.H, mo.h); gl.uniform1f(LP.Dim, m.dim); gl.bindBuffer(gl.ARRAY_BUFFER, mo.buf); gl.vertexAttribPointer(AP.P, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(AP.C, 3, gl.FLOAT, false, 28, 12); gl.vertexAttribPointer(AP.S, 1, gl.FLOAT, false, 28, 24); gl.drawArrays(gl.POINTS, 0, mo.n);
          for (const k of [AP.P, AP.C, AP.S]) gl.disableVertexAttribArray(k);
        }
      }
      gl.depthMask(true);
      /* pins, caption, hit circles */
      for (const m of mats) {
        const pin = pins[m.i], w = m.w;
        if (w.mark) { const M = w.parts[0].markFixed ? m.base : M4.mul(m.base, w.parts[0].spin(t)), q = M4.apply(M, w.mark[0], w.mark[1], w.mark[2]), c = proj(q[0], q[1], q[2]);
          pin.style.transform = 'translate3d(' + (ox + c[0]).toFixed(1) + 'px,' + (oy + c[1]).toFixed(1) + 'px,0)'; }
        const on = m === mats[mats.length - 1] ? '1' : '0'; if (pin.style.opacity !== on) pin.style.opacity = on;
      }
      hits = mats.map(m => { const c = proj(m.p.x, m.p.y + m.w.y, m.p.z); return { i: m.i, x: c[0], y: c[1], r: (H * .7) / c[2] * m.w.scale * m.p.factor * 1.7 }; }).reverse();
      const f = mats[mats.length - 1].i;
      if (f !== frontI) {
        frontI = f; const w = worlds[f];
        canvas.dataset.destination = w.href;
        label.textContent = w.pin || w.title;
        label.style.setProperty('--pd', w.pinStyle?.dot || w.accent);
        capT.innerHTML = ''; capT.append(w.title); const b = document.createElement('b'); b.textContent = 'enter →'; capT.appendChild(b); capS.textContent = w.sub; cap.style.setProperty('--ca', w.accent); opt.onFront && opt.onFront(w);
        if (dots) [...dots.children].forEach((d, k) => d.setAttribute('aria-current', k === f ? 'true' : 'false'));
        canvas.setAttribute('aria-label', 'My interactive experiences, in 3D. Showing ' + w.title + ': ' + w.sub + '. Press Enter to open it, arrow keys to turn to another, or drag to spin.');
      }
    }
    function tick(now) {
      raf = 0; if (!alive || !visible) return;
      const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; clock += dt;
      tune(dt);
      if (!drag) {
        if (n > 1 && !reduced && hover < 0) { dwell += dt; if (dwell > 6.5) { dwell = 0; target -= step; } }
        if (Math.abs(vel) > .05) { th += vel * dt; vel *= Math.exp(-dt * 3); if (Math.abs(vel) <= .05) target = Math.round(th / step) * step; }
        else th += (target - th) * Math.min(1, reduced ? 1 : dt * 2.6);
      }
      draw();
      if (!reduced || drag || Math.abs(target - th) > .001 || Math.abs(vel) > .05) raf = requestAnimationFrame(tick);
    }
    const go = () => { if (!raf && alive && visible) { last = 0; raf = requestAnimationFrame(tick); } };
    /* bring world i round to the front by the short way */
    function turnTo(i) {
      // Pick the nearest equivalent angle, even after many complete revolutions.
      target = Math.round((th + i * step) / TAU) * TAU - i * step;
      vel = 0; dwell = 0; go();
    }
    function advance(direction) {
      // Queue relative moves, including rapid presses across the last/first boundary.
      const origin = Math.abs(vel) > .05 ? th : target;
      target = (Math.round(origin / step) - direction) * step;
      vel = 0; dwell = 0; go();
    }
    const hitAt = (px, py) => { for (const h of hits) if (Math.hypot(px - h.x, py - h.y) < h.r) return h.i; return -1; };
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: 0, t: performance.now(), v: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} go(); });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      if (!drag) { if (e.pointerType === 'mouse') { const h = hitAt(e.clientX - r.left, e.clientY - r.top); if (h !== hover) { hover = h; canvas.style.cursor = h >= 0 ? 'pointer' : ''; go(); } } return; }
      const d = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(d);
      if (n < 2) return;
      const now = performance.now(), dtt = Math.max(1, now - drag.t) / 1000; drag.t = now; th += d * .006; drag.v = d * .006 / dtt; dwell = 0; go();
    });
    canvas.addEventListener('pointerleave', () => { if (hover >= 0) { hover = -1; canvas.style.cursor = ''; } });
    const up = e => {
      if (!drag) return; const d = drag; drag = null; dwell = 0;
      if (d.moved < 6 && e.type === 'pointerup') {
        const r = canvas.getBoundingClientRect(), i = hitAt(e.clientX - r.left, e.clientY - r.top);
        if (i >= 0 && i !== frontI) turnTo(i);
        else if (i >= 0 || n === 1) opt.onPick && opt.onPick(worlds[frontI]);
        else target = Math.round(th / step) * step;
      } else { vel = n > 1 ? Math.max(-5, Math.min(5, d.v)) : 0; if (Math.abs(vel) <= .05) target = Math.round(th / step) * step; }
      go();
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opt.onPick && opt.onPick(worlds[frontI]); }
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && n > 1) { e.preventDefault(); advance(e.key === 'ArrowRight' ? 1 : -1); }
    });
    /* on screen and the tab showing: coming back to the tab must not restart a loop that's scrolled out of view */
    const io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; visible = onScreen && !document.hidden && !window.portfolioCovered; if (visible) go(); }); io.observe(canvas);
    const vis = () => { visible = onScreen && !document.hidden && !window.portfolioCovered; if (visible) go(); }; document.addEventListener('visibilitychange', vis);
    document.addEventListener('portfolio-cover', vis);
    const ro = new ResizeObserver(resize); ro.observe(canvas);
    canvas.dataset.renderer = 'webgl-orbit';
    resize(); go();
    return { worlds, turnTo, destroy() { alive = false; io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis); document.removeEventListener('portfolio-cover', vis); cancelAnimationFrame(raf); pins.forEach(p => p.remove()); cap.remove(); } };
  }
  window.HeroOrbit = { prepare, mount, models: MODELS };
})();
