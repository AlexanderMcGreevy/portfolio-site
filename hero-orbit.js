/* hero-orbit.js: the homepage's interactive experiences, each a small diorama, orbiting each other.
   Plain WebGL, no library, in the same language as the range: forest-to-mint facets lit from one side, glowing grid
   lines drawn in the shader, cut sides with two strata lines, and a monospace pin label per world.

   HeroOrbit.mount(canvas, { experiences, onPick }) -> controller, or null when WebGL isn't available (the caller
   falls back to Terrain3D). Each experience picks its model by id or `model` (MODELS below); add a model there to
   add a world.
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
  /* place a 2D glyph flat (x/z) at centre c, size s, rotation rot */
  const flat = (g, c, s, y, rot) => g.map(([x, z]) => { const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0); return [c[0] + (x * cr - z * sr) * s, y, c[1] + (x * sr + z * cr) * s]; });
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

  const MODELS = { terrain: terrainWorld, circuit: circuitWorld };
  const modelFor = x => MODELS[x.model] || (x.id === 'climb' ? MODELS.terrain : x.id === 'sigil' ? MODELS.circuit : null);

  let cssDone = false;
  function css() {
    if (cssDone) return; cssDone = true;
    const st = document.createElement('style');
    st.textContent = '.ho-pin{position:absolute;left:0;top:0;pointer-events:none;will-change:transform,opacity;transition:opacity .35s}' +
      '.ho-pin i{position:absolute;display:block}' +
      '.ho-pin .d{left:-3px;top:-3px;width:6px;height:6px;border-radius:50%;background:#7cf29a}' +
      '.ho-pin .r{left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;border:1px solid #7cf29a;animation:hop 1.6s linear infinite}' +
      '.ho-pin .s{left:-.5px;top:-34px;width:1px;height:34px;background:rgba(232,236,231,.7)}' +
      '.ho-pin span{position:absolute;bottom:33px;left:0;transform:translateX(-50%);white-space:nowrap;padding:4px 7px;font:500 11px/1 "JetBrains Mono",ui-monospace,monospace;color:#e8ece7;background:rgba(10,11,10,.85);border:1px solid rgba(124,242,154,.4)}' +
      '@keyframes hop{from{transform:scale(.18);opacity:1}to{transform:scale(1);opacity:0}}' +
      '.ho-cap{position:absolute;left:0;right:0;bottom:1%;text-align:center;font:500 12px/1.45 "JetBrains Mono",ui-monospace,monospace;color:#8c968b;pointer-events:none}' +
      '.ho-cap .t{display:block;font-weight:600;font-size:14px;color:#e8ece7}.ho-cap .t b{font-weight:500;color:#7cf29a;margin-left:8px}' +
      '.ho-dots{display:flex;gap:4px;justify-content:center;margin-top:4px;pointer-events:auto}' +
      '.ho-dots button{width:22px;height:18px;padding:0;border:0;background:none;cursor:pointer;display:grid;place-items:center}' +
      '@media (pointer:coarse){.ho-dots button{width:36px;height:32px}}' +
      '.ho-dots button::before{content:"";width:8px;height:8px;border-radius:50%;border:1px solid #8c968b;transition:background .25s,border-color .25s}' +
      '.ho-dots button[aria-current=true]::before{background:#7cf29a;border-color:#7cf29a;box-shadow:0 0 8px #7cf29a}' +
      '@media (prefers-reduced-motion:reduce){.ho-pin .r{display:none}}';
    document.head.appendChild(st);
  }

  function mount(canvas, opt) {
    opt = opt || {};
    const list = (opt.experiences || []).filter(x => !x.soon && modelFor(x));
    if (!list.length || !window.HERO_TERRAIN) return null;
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
      L = { M: loc(P, 'uM'), VP: loc(P, 'uVP'), G: loc(P, 'uG'), Dim: loc(P, 'uDim'), Dpr: loc(P, 'uDpr'), Li: loc(P, 'uL') };
      LP = { M: loc(PP, 'uM'), VP: loc(PP, 'uVP'), T: loc(PP, 'uT'), H: loc(PP, 'uH'), Px: loc(PP, 'uPx'), Dim: loc(PP, 'uDim') };
      A = { P: att(P, 'aP'), N: att(P, 'aN'), U: att(P, 'aU'), C: att(P, 'aC'), L: att(P, 'aL') }; AP = { P: att(PP, 'aP'), C: att(PP, 'aC'), S: att(PP, 'aS') };
      worlds = list.map(x => {
        const w = modelFor(x)();
        const parts = w.parts.map(p => ({ spin: p.spin, markFixed: p.markFixed, solid: p.solid && p.solid.build(gl), glow: p.glow && p.glow.build(gl) }));
        let motes = null;
        if (w.motes && !reduced) { const m = w.motes, a = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; for (let i = 0; i < m.n; i++) { const an = rnd() * TAU, r = Math.sqrt(rnd()) * m.r, c = m.cols[i % m.cols.length]; a.push(Math.cos(an) * r, m.y0, Math.sin(an) * r, c[0], c[1], c[2], rnd()); } const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); motes = { buf: b, n: m.n, h: m.h }; }
        return Object.assign({}, w, { title: x.title, href: x.href, sub: x.sub || w.sub, pin: x.pin || w.pin, parts, motes, g: hex(w.accent) });
      });
    }
    try { build(); } catch (e) { console.warn('hero-orbit:', e.message); return null; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { gl.getExtension('OES_standard_derivatives'); try { build(); lost = false; go(); } catch (_) {} });

    /* the DOM around it: one pin per world, and a caption with dots */
    css();
    const host = canvas.parentNode, n = worlds.length, step = TAU / n;
    const pins = worlds.map(w => { const el = document.createElement('div'); el.className = 'ho-pin'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<i class="r"></i><i class="s"></i><i class="d"></i><span></span>'; el.querySelector('span').textContent = w.pin; host.appendChild(el); return el; });
    const cap = document.createElement('div'); cap.className = 'ho-cap';
    cap.innerHTML = '<span class="t"></span><span class="s"></span>' + (n > 1 ? '<div class="ho-dots" role="group" aria-label="Experiences"></div>' : '');
    host.appendChild(cap);
    const capT = cap.querySelector('.t'), capS = cap.querySelector('.s'), dots = cap.querySelector('.ho-dots');
    if (dots) worlds.forEach((w, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Show ' + w.title); b.addEventListener('click', () => turnTo(i)); dots.appendChild(b); });

    let lift = .34, W = 1, H = 1, dpr = 1, th = 0, vel = 0, drag = null, target = 0, dwell = 0, raf = 0, last = 0, clock = 0, frontI = -1, hover = -1, visible = true, alive = true, hits = [];
    const camVP = { VP: null, Ro: n > 1 ? 1.22 : 0 };
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1); W = canvas.clientWidth || 1; H = canvas.clientHeight || 1; lift = W < 560 ? .5 : .34;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      const dist = 4.75, pit = .44, eye = [0, Math.sin(pit) * dist + .1, Math.cos(pit) * dist];
      camVP.VP = M4.mul(M4.persp(.62, W / H, .1, 50), M4.look(eye, [0, -.42, 0], [0, 1, 0]));
      if (!raf) draw();
    }
    /* the front world sits a little left of centre so the one behind stays visible, back right */
    const OFF = n > 1 ? .42 : 0;
    const place = (i, t) => { const a = i * step + th - OFF, bob = reduced ? 0 : Math.sin(t * .8 + i * 2) * .025; return { x: Math.sin(a) * camVP.Ro, y: bob + lift, z: Math.cos(a) * camVP.Ro, front: n > 1 ? (Math.cos(a + OFF) + 1) / 2 : 1 }; };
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
      const mats = worlds.map((w, i) => { const p = place(i, t); return { w, i, p, dim: .42 + .58 * Math.pow(p.front, 1.4), base: M4.chain(M4.T(p.x, p.y + w.y, p.z), M4.S(w.scale * (.82 + .18 * p.front))) }; }).sort((a, b) => a.p.z - b.p.z);
      /* solids */
      gl.useProgram(P); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      for (const k of [A.P, A.N, A.U, A.C, A.L]) gl.enableVertexAttribArray(k);
      gl.uniformMatrix4fv(L.VP, false, camVP.VP); gl.uniform1f(L.Dpr, dpr); gl.uniform3f(L.Li, LI[0], LI[1], LI[2]);
      for (const m of mats) { gl.uniform3fv(L.G, m.w.g); gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.12 : 1)); for (const part of m.w.parts) if (part.solid) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.solid); gl.drawArrays(gl.TRIANGLES, 0, part.solid.count); } }
      /* glowing strokes: additive, depth-tested, not written */
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      for (const m of mats) { gl.uniform1f(L.Dim, m.dim * (hover === m.i ? 1.15 : 1)); for (const part of m.w.parts) if (part.glow) { gl.uniformMatrix4fv(L.M, false, M4.mul(m.base, part.spin(t))); bind(part.glow); gl.drawArrays(gl.TRIANGLES, 0, part.glow.count); } }
      for (const k of [A.P, A.N, A.U, A.C, A.L]) gl.disableVertexAttribArray(k);
      /* rising bits */
      gl.useProgram(PP); gl.uniformMatrix4fv(LP.VP, false, camVP.VP); gl.uniform1f(LP.T, t); gl.uniform1f(LP.Px, 26 * dpr * (H / 500));
      for (const k of [AP.P, AP.C, AP.S]) gl.enableVertexAttribArray(k);
      for (const m of mats) if (m.w.motes) { const mo = m.w.motes; gl.uniformMatrix4fv(LP.M, false, m.base); gl.uniform1f(LP.H, mo.h); gl.uniform1f(LP.Dim, m.dim); gl.bindBuffer(gl.ARRAY_BUFFER, mo.buf); gl.vertexAttribPointer(AP.P, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(AP.C, 3, gl.FLOAT, false, 28, 12); gl.vertexAttribPointer(AP.S, 1, gl.FLOAT, false, 28, 24); gl.drawArrays(gl.POINTS, 0, mo.n); }
      for (const k of [AP.P, AP.C, AP.S]) gl.disableVertexAttribArray(k);
      gl.depthMask(true);
      /* pins, caption, hit circles */
      const ox = canvas.offsetLeft, oy = canvas.offsetTop;
      for (const m of mats) {
        const pin = pins[m.i], w = m.w;
        if (w.mark) { const M = w.parts[0].markFixed ? m.base : M4.mul(m.base, w.parts[0].spin(t)), q = M4.apply(M, w.mark[0], w.mark[1], w.mark[2]), c = proj(q[0], q[1], q[2]);
          pin.style.transform = 'translate3d(' + (ox + c[0]).toFixed(1) + 'px,' + (oy + c[1]).toFixed(1) + 'px,0)'; }
        const on = m.p.front > .6 ? '1' : '0'; if (pin.style.opacity !== on) pin.style.opacity = on;
      }
      hits = mats.map(m => { const c = proj(m.p.x, m.p.y + m.w.y, m.p.z); return { i: m.i, x: c[0], y: c[1], r: (H * .7) / c[2] * m.w.scale * 1.7 }; }).reverse();
      const f = mats[mats.length - 1].i;
      if (f !== frontI) {
        frontI = f; const w = worlds[f];
        capT.innerHTML = ''; capT.append(w.title); const b = document.createElement('b'); b.textContent = 'enter →'; capT.appendChild(b); capS.textContent = w.sub;
        if (dots) [...dots.children].forEach((d, k) => d.setAttribute('aria-current', k === f ? 'true' : 'false'));
        canvas.setAttribute('aria-label', 'My interactive experiences, in 3D. Showing ' + w.title + ': ' + w.sub + '. Press Enter to open it, arrow keys to turn to another, or drag to spin.');
      }
    }
    function tick(now) {
      raf = 0; if (!alive || !visible) return;
      const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; clock += dt;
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
    function turnTo(i) { const k = Math.round(th / step); let best = -i; for (let m = -3; m <= 3; m++) { const c = -i + m * n; if (Math.abs(c - k) < Math.abs(best - k)) best = c; } target = best * step; vel = 0; dwell = 0; go(); }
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
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && n > 1) { e.preventDefault(); turnTo(((frontI + (e.key === 'ArrowRight' ? 1 : -1)) % n + n) % n); }
    });
    const io = new IntersectionObserver(es => { visible = es[0].isIntersecting && !document.hidden; if (visible) go(); }); io.observe(canvas);
    const vis = () => { visible = !document.hidden; if (visible) go(); }; document.addEventListener('visibilitychange', vis);
    const ro = new ResizeObserver(resize); ro.observe(canvas);
    resize(); go();
    canvas.dataset.renderer = 'webgl-orbit';
    return { worlds, turnTo, destroy() { alive = false; io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis); cancelAnimationFrame(raf); pins.forEach(p => p.remove()); cap.remove(); } };
  }
  window.HeroOrbit = { mount, models: MODELS };
})();
