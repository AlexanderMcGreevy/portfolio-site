/* The Wall lab · shared engine.
   Hand-built polygon terrain with circle collision and raycasts, a fixed-step loop, camera with
   lookahead and shake, parallax sky, particles, synthesized sound, portfolio signposts, fall tracking,
   HUD, start and summit cards, and a live tuning panel.
   World units: 40 units = 1 metre. Ground is y = 0, up is negative y. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const UNITS_PER_M = 40;
  function rng(seed) {
    return () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
  }

  /* ------------------------------------------------------------ materials */
  const MATERIALS = {
    rock: { friction: .85, bounce: .08, grip: true },
    ice: { friction: .015, bounce: .12, grip: false },
    bounce: { friction: .4, bounce: 1.08, grip: false },
    wood: { friction: .7, bounce: .1, grip: true }
  };

  /* ----------------------------------------------------------- sections */
  const SECTIONS = [
    { name: 'Trailhead', rock: '#8c7f70', top: '#a9c46c', projects: [] },
    { name: 'Obscurafy', rock: '#6e6888', top: '#cdbdf5', projects: ['obscurafy', 'cardinal'] },
    { name: 'Clast', rock: '#7a68a3', top: '#eadcff', projects: ['clast', 'looksmith'] },
    { name: 'Whoosh', rock: '#9c624a', top: '#f6bc92', projects: ['whoosh', 'blescanner'] },
    { name: 'EcoPrompt', rock: '#5c7c58', top: '#bfe08f', projects: ['ecoprompt', 'petaid', 'gofundtree'] },
    { name: 'Harbor Lights', rock: '#55708c', top: '#c3e4f5', projects: ['harborlights', 'fbm', 'moovie'] },
    { name: 'South Peak', rock: '#949eaa', top: '#ffffff', projects: ['southpeak'] }
  ];

  /* -------------------------------------------------------------- shapes */
  const shapes = {
    rect(x, y, w, h, r = 10) {
      r = Math.min(r, w / 2, h / 2);
      const pts = [];
      const corner = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const a = a0 + i / 3 * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
      corner(x + w - r, y + r, -Math.PI / 2);
      corner(x + w - r, y + h - r, 0);
      corner(x + r, y + h - r, Math.PI / 2);
      corner(x + r, y + r, Math.PI);
      return pts;
    },
    // a hand-cut slab: a bevelled rectangle with slightly uneven sides (the top stays nearly flat)
    slab(x, y, w, h, seed = 1, bevel = 9) {
      const r = rng(seed * 104729 + 7), pts = [];
      const edge = (x0, y0, x1, y1, amp) => {
        const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / 26));
        const nx = (y1 - y0) / len, ny = -(x1 - x0) / len;
        for (let i = 0; i < n; i++) {
          const k = i / n, j = i === 0 ? 0 : (r() - .5) * 2 * amp;
          pts.push([x0 + (x1 - x0) * k + nx * j, y0 + (y1 - y0) * k + ny * j]);
        }
      };
      const b = Math.min(bevel, w / 3, h / 3);
      edge(x + b, y, x + w - b, y, 1.2);
      edge(x + w - b, y, x + w, y + b, 0);
      edge(x + w, y + b, x + w, y + h - b, 3.5);
      edge(x + w, y + h - b, x + w - b * 1.6, y + h, 0);
      edge(x + w - b * 1.6, y + h, x + b * 1.6, y + h, 4);
      edge(x + b * 1.6, y + h, x, y + h - b, 0);
      edge(x, y + h - b, x, y + b, 3.5);
      edge(x, y + b, x + b, y, 0);
      return pts;
    },
    blob(cx, cy, rx, ry, seed = 1, jag = .16, n = 13) {
      const r = rng(seed * 7919 + 13), pts = [];
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + (r() - .5) * .25;
        const k = 1 - jag / 2 + r() * jag;
        pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
      }
      return pts;
    },
    beam(x1, y1, x2, y2, t = 22) {
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * t / 2, ny = dx / l * t / 2;
      return [[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]];
    },
    // jagged cliff wall from y0 (bottom) up to y1 (top); side -1 = left wall, 1 = right wall
    cliff(side, x, y0, y1, seed = 3, amp = 26, step = 90) {
      const r = rng(seed), edge = [];
      for (let y = y0 + 400; y >= y1 - 400; y -= step) edge.push([x + side * -(r() * amp), y]);
      const outer = x + side * 900;
      return [...edge, [outer, y1 - 400], [outer, y0 + 400]];
    }
  };

  /* ------------------------------------------------------------- terrain */
  class Terrain {
    constructor() { this.polys = []; this.segs = []; this.grid = new Map(); this.cell = 140; this.stamp = 0; }
    add(pts, mat = 'rock', opts = {}) {
      const poly = { pts, mat, segs: [], ...opts };
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      poly.box = { x0, y0, x1, y1 };
      poly.cy = (y0 + y1) / 2;
      poly.path = new Path2D();
      pts.forEach(([x, y], i) => i ? poly.path.lineTo(x, y) : poly.path.moveTo(x, y));
      poly.path.closePath();
      this.polys.push(poly);
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        const l = Math.hypot(bx - ax, by - ay);
        if (l < .01) continue;
        let nx = (by - ay) / l, ny = -(bx - ax) / l;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (this.inside(poly, mx + nx * .5, my + ny * .5)) { nx = -nx; ny = -ny; }
        const seg = { ax, ay, bx, by, nx, ny, l, mat, poly, id: this.segs.length, mark: 0 };
        this.segs.push(seg); poly.segs.push(seg);
        const c = this.cell;
        for (let gx = Math.floor(Math.min(ax, bx) / c); gx <= Math.floor(Math.max(ax, bx) / c); gx++)
          for (let gy = Math.floor(Math.min(ay, by) / c); gy <= Math.floor(Math.max(ay, by) / c); gy++) {
            const k = gx + ',' + gy;
            if (!this.grid.has(k)) this.grid.set(k, []);
            this.grid.get(k).push(seg);
          }
      }
      return poly;
    }
    inside(poly, x, y) {
      const p = poly.pts; let c = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
      }
      return c;
    }
    solidAt(x, y) {
      for (const poly of this.polys) {
        const b = poly.box;
        if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
        if (this.inside(poly, x, y)) return poly;
      }
      return null;
    }
    near(x0, y0, x1, y1) {
      const c = this.cell, out = [];
      this.stamp++;
      for (let gx = Math.floor(x0 / c); gx <= Math.floor(x1 / c); gx++)
        for (let gy = Math.floor(y0 / c); gy <= Math.floor(y1 / c); gy++) {
          const list = this.grid.get(gx + ',' + gy);
          if (list) for (const s of list) if (s.mark !== this.stamp) { s.mark = this.stamp; out.push(s); }
        }
      return out;
    }
    // Closest surface point within r of (x, y). Returns { x, y, nx, ny, d, seg } or null.
    probe(x, y, r) {
      let best = null;
      for (const s of this.near(x - r, y - r, x + r, y + r)) {
        const dx = s.bx - s.ax, dy = s.by - s.ay;
        const t = clamp(((x - s.ax) * dx + (y - s.ay) * dy) / (s.l * s.l), 0, 1);
        const px = s.ax + dx * t, py = s.ay + dy * t;
        const ex = x - px, ey = y - py;
        let d = Math.hypot(ex, ey);
        // On the back side of this face: either the centre has just crossed into the solid (shallow,
        // and actually inside the polygon) or it's on the far side of a thin shape, which other faces handle.
        const sd = (x - s.ax) * s.nx + (y - s.ay) * s.ny;
        let behind = false;
        if (sd < 0) {
          if (sd > -r && t > 0 && t < 1 && this.inside(s.poly, x, y)) { behind = true; d = sd; }
          else continue;
        }
        if (d >= r) continue;
        if (!best || d < best.d) {
          let nx, ny;
          if (behind || Math.abs(d) < 1e-4) { nx = s.nx; ny = s.ny; } else { nx = ex / Math.abs(d); ny = ey / Math.abs(d); }
          best = { x: px, y: py, nx, ny, d, seg: s, mat: s.mat };
        }
      }
      return best;
    }
    // Push a circle out of the terrain and apply a material-aware bounce/friction response.
    collide(body, r, opt = {}) {
      let hit = null;
      for (let it = 0; it < 4; it++) {
        const c = this.probe(body.x, body.y, r);
        if (!c) break;
        const pen = r - c.d;
        body.x += c.nx * pen; body.y += c.ny * pen;
        const m = MATERIALS[c.mat];
        const vn = body.vx * c.nx + body.vy * c.ny;
        if (vn < 0) {
          const e = opt.bounce ?? m.bounce, mu = opt.friction ?? m.friction;
          const tx = body.vx - c.nx * vn, ty = body.vy - c.ny * vn, tl = Math.hypot(tx, ty);
          const drop = Math.min(tl, mu * -vn * (opt.frictionScale ?? 1));
          const k = tl > 0 ? (tl - drop) / tl : 0;
          body.vx = tx * k - c.nx * vn * e;
          body.vy = ty * k - c.ny * vn * e;
          c.impact = -vn;
        } else c.impact = 0;
        if (!hit || c.impact > hit.impact) hit = c;
      }
      return hit;
    }
    raycast(x0, y0, x1, y1) {
      let best = null;
      const dx = x1 - x0, dy = y1 - y0;
      for (const s of this.near(Math.min(x0, x1) - 2, Math.min(y0, y1) - 2, Math.max(x0, x1) + 2, Math.max(y0, y1) + 2)) {
        const ex = s.bx - s.ax, ey = s.by - s.ay;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((s.ax - x0) * ey - (s.ay - y0) * ex) / den;
        const u = ((s.ax - x0) * dy - (s.ay - y0) * dx) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        if (!best || t < best.t) best = { t, x: x0 + dx * t, y: y0 + dy * t, seg: s, nx: s.nx, ny: s.ny, mat: s.mat };
      }
      return best;
    }
  }

  /* --------------------------------------------------------------- audio */
  const Sfx = (() => {
    let ac = null, master = null, muted = false, noiseBuf = null;
    function ctx() {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ac = new AC();
        master = ac.createGain(); master.gain.value = muted ? 0 : .56;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .004;
        master.connect(comp).connect(ac.destination);
        noiseBuf = ac.createBuffer(1, 5 * ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }
    function tone(type, f0, f1, dur, vol, delay = 0) {
      const a = ctx(); if (!a || muted) return;
      const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
    }
    function noise(dur, vol, freq, q = 1, delay = 0, sweep = 0) {
      const a = ctx(); if (!a || muted) return;
      const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
      if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.016, dur*.08));
      g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 3); s.stop(t + dur + .02);
    }
    // a looping wind bed that rises with height and speed
    let wind = null;
    function windSet(level) {
      if (!ac || !noiseBuf) return;
      if (!wind) {
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), gn = ac.createGain();
        s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = .6; gn.gain.value = 0;
        const gust = ac.createOscillator(), depth = ac.createGain();
        gust.frequency.value = .16; depth.gain.value = 74;
        gust.connect(depth).connect(f.frequency); gust.start();
        s.connect(f); f.connect(gn); gn.connect(master); s.start();
        wind = { f, gn };
      }
      const t = ac.currentTime;
      wind.gn.gain.setTargetAtTime(level * .82, t, .32);
      wind.f.frequency.setTargetAtTime(260 + level * 5200, t, .25);
    }
    const vary = f => f * (.93 + Math.random() * .14);
    const lib = {
      jump: (k = 1) => {
        noise(.14, .31*k, 750, .75, 0, 1680);
        tone('sine', 231*k, 590*k, .21, .134, .016);
      },
      boing: (k = 1) => {
        tone('sine', 172*k, 502*k, .32, .248);
        tone('sine', 360*k, 985*k, .18, .067);
        tone('triangle', 92*k, 245*k, .28, .103, .025);
      },
      land: (k = .5) => {
        tone('sine', vary(144), 57, .16 + .16*k, .31*k);
        noise(.11 + k*.13, .23 + k*.51, vary(424), .8);
        noise(.095, .25*k, vary(1600), 1.1, .014, 690);
        noise(.07, .13*k, 2100, 1, .058);
      },
      stick: () => {
        tone('triangle', vary(225), 104, .108, .178);
        noise(.09, .3, vary(1410), 1.1);
        noise(.12, .136, 2060, .9, .018, 530);
      },
      clink: () => {
        const f = vary(1280);
        tone('sine', f, f*.99, .39, .106);
        tone('sine', f*2.18, f*2.16, .18, .045);
        noise(.044, .151, 3300, 1.22);
      },
      fire: () => { noise(.21, .26, 620, .87, 0, 2600); tone('sine', 213, 96, .118, .167); },
      attach: () => {
        tone('sine', 455, 420, .128, .175);
        tone('sine', 1322, 1320, .25, .069, .006);
        noise(.067, .27, 2250, 1.32);
        noise(.037, .157, 1250, 1, .032);
      },
      tick: () => { tone('sine', vary(920), 710, .038, .046); noise(.027, .065, 1850); },
      whoosh: (k = 1) => { noise(.3, .15 * k, 500, .7, 0, 1400); },
      bonk: (k = .6) => { tone('triangle', 330, 150, .1, .2 * k); noise(.06, .2 * k, 700, 1); },
      found: () => { [523, 659, 784, 1047].forEach((f, i) => tone('sine', f, f, .48, .132, i * .077)); },
      fall: () => { tone('triangle', 392, 370, .22, .16); tone('triangle', 330, 311, .26, .16, .22); tone('triangle', 262, 196, .7, .18, .48); },
      win: () => { [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone('sine', f, f, .72, .143, i * .097)); },
      start: () => { tone('sine', 440, 880, .18, .12); },
      whistle: () => { noise(1.1, .17, 1830, 3.1, 0, 485); tone('sine', 1240, 310, 1.2, .054); }
    };
    return {
      play(name, k) { try { lib[name]?.(k); } catch { /* audio is optional */ } },
      unlock() { ctx(); },
      wind(level) { try { windSet(level); } catch { /* audio is optional */ } },
      toggle() {
        muted = !muted;
        if (master) master.gain.setTargetAtTime(muted ? 0 : .56, ac.currentTime, .012);
        return muted;
      },
      get muted() { return muted; }
    };
  })();

  /* ---------------------------------------------------------------- boot */
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function start(game) {
    const g = {
      game, terrain: new Terrain(), shapes, MATERIALS, SECTIONS, clamp, lerp, rng, sfx: Sfx, TAU,
      time: 0, keys: new Set(), mouse: { x: 0, y: 0, wx: 0, wy: 0, wheel: 0 },
      cam: { x: 0, y: -300, shake: 0 }, scale: 1, W: 0, H: 0, dpr: 1,
      particles: [], signs: [], found: new Set(),
      stats: { best: 0, falls: 0, biggest: 0, t: 0, done: false },
      running: false, lastStable: null, decor: [], zoom: 1, trail: [], fallT: 0, whistled: false
    };
    window.__g = g;

    // ---------------------------------------------------------- storage
    // Your climb and your records live in this browser only. Every access is guarded: private windows
    // and blocked storage just mean nothing is remembered.
    const KEY = 'wall:' + game.title.toLowerCase() + ':';
    const store = {
      get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } },
      set(k, v) { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* not remembered */ } }
    };
    g.records = { best: 0, summits: 0, fastest: null, fewest: null, ...(store.get('records') || {}) };
    g.climbLog = [];

    // ------------------------------------------------------------- DOM
    document.title = game.title + ' · The Wall';
    document.documentElement.style.setProperty('--accent', game.accent);
    const root = el('div', 'stage');
    const canvas = el('canvas', 'stage-canvas');
    const hud = el('div', 'hud', `
      <div class="hud-l"><a class="hud-back" href="index.html" aria-label="Back to the lab">←</a><div><strong>${game.title}</strong><span class="hud-sec"></span></div></div>
      <div class="hud-r"><div class="hud-h"><b>0</b><small>m</small></div><div class="hud-sub"><span class="hud-best">best 0 m</span> · <span class="hud-falls">0 falls</span> · <span class="hud-time">0:00</span></div>
      <button class="hud-mute" type="button" aria-label="Mute">♪</button></div>`);
    const card = el('div', 'card');
    const toast = el('div', 'toast'); toast.hidden = true;
    const shout = el('div', 'shout');
    const tune = el('div', 'tune'); tune.hidden = true;
    const touch = el('div', 'touch');
    root.append(canvas, hud, shout, toast, tune, touch, card);
    document.body.append(root);
    const ctx = canvas.getContext('2d');
    const $ = s => root.querySelector(s);

    // ---------------------------------------------------------- level
    const level = {
      rock: (pts, o) => g.terrain.add(pts, 'rock', o),
      ice: (pts, o) => g.terrain.add(pts, 'ice', o),
      bounce: (pts, o) => g.terrain.add(pts, 'bounce', o),
      wood: (pts, o) => g.terrain.add(pts, 'wood', o),
      sign: (x, y, project, side = 1) => g.signs.push({ x, y, project, side, lit: 0 }),
      decor: d => g.decor.push(d),
      hint: (x, y, text) => (g.hints = g.hints || []).push({ x, y, text }),
      shapes
    };
    game.build(level, g);
    g.top = game.top;
    g.sectionStarts = game.sections;            // y where each section begins (0 first, decreasing)
    g.projects = new Map((window.CONTENT?.projects || []).map(p => [p.id, p]));
    g.projectTotal = new Set(g.signs.map(s => s.project)).size;
    // section colours per polygon
    for (const p of g.terrain.polys) {
      const s = sectionAt(Math.max(p.box.y0, game.top));   // a ledge takes the colour of the section it starts
      p.color = p.color || s.rock; p.edge = p.edge || s.top;
    }

    function sectionIndex(y) { let i = 0; g.sectionStarts.forEach((s, k) => { if (y <= s) i = k; }); return i; }
    function sectionAt(y) { return SECTIONS[sectionIndex(y)]; }
    g.sectionIndex = sectionIndex;

    // ---------------------------------------------------- background art
    const speck = document.createElement('canvas'); speck.width = speck.height = 160;
    { const c = speck.getContext('2d'), r = rng(9);
      for (let i = 0; i < 520; i++) { c.fillStyle = r() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)'; const s = 1 + r() * 3.5; c.beginPath(); c.arc(r() * 160, r() * 160, s, 0, TAU); c.fill(); }
      for (let i = 0; i < 26; i++) { c.strokeStyle = 'rgba(0,0,0,.07)'; c.lineWidth = 1.5; c.beginPath(); const x = r() * 160, y = r() * 160; c.moveTo(x, y); c.lineTo(x + (r() - .5) * 40, y + r() * 30); c.stroke(); } }
    const speckPat = ctx.createPattern(speck, 'repeat');
    const ranges = [0, 1, 2].map(layer => {
      const r = rng(31 + layer), pts = [];
      for (let x = -1400; x <= 1400; x += 60 + r() * 70) pts.push([x, -r() * (90 + layer * 70) - layer * 40]);
      return pts;
    });
    const stars = Array.from({ length: 140 }, (_, i) => { const r = rng(i + 400); return [r(), r(), .4 + r() * 1.4, r()]; });
    const clouds = Array.from({ length: 9 }, (_, i) => { const r = rng(i + 77); return { x: r() * 2400 - 1200, y: -r() * (game.top * -1 + 600), w: 120 + r() * 220, s: 6 + r() * 14 }; });

    // ---------------------------------------------------------- input
    const pressed = new Set();
    g.down = k => g.keys.has(k);
    g.hit = k => pressed.has(k);
    g.press = k => { g.keys.add(k); pressed.add(k); };   // test hook
    addEventListener('keydown', e => {
      if (e.target.closest?.('.tune')) return;
      if (e.metaKey || e.ctrlKey) return;
      if (e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
        const i = +e.code.slice(5) - 1;
        if (i < SECTIONS.length && game.teleport) { begin(); game.teleport(g, i); g.lastStable = null; g.shout('Skipped to ' + SECTIONS[i].name, 'small'); }
        e.preventDefault(); return;
      }
      if (e.code === 'KeyR') {
        // a long climb shouldn't vanish to one stray key
        if (g.running && g.stats.best > 3 * UNITS_PER_M && performance.now() - (g.rArm || -1e4) > 1800) { g.rArm = performance.now(); g.shout('Press R again to start over', 'small'); return; }
        g.rArm = -1e4; restart(); return;
      }
      if (e.code === 'KeyT') { tune.hidden = !tune.hidden; return; }
      if (e.code === 'KeyM') { toggleMute(); return; }
      if (e.code === 'KeyH' || (e.code === 'Escape' && g.running && !g.stats.done)) { showCard('help'); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!g.running && !card.hidden && card.dataset.kind !== 'done') { card.querySelector('.go')?.click(); return; }
      if (!e.repeat) pressed.add(e.code);
      g.keys.add(e.code);
    });
    addEventListener('keyup', e => g.keys.delete(e.code));
    addEventListener('blur', () => g.keys.clear());
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    const pointers = new Map();
    canvas.addEventListener('pointerdown', e => {
      Sfx.unlock();
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, e.pointerType);
      const k = e.pointerType === 'mouse' ? 'Mouse' + e.button : 'Mouse0';
      g.keys.add(k); pressed.add(k);
      setMouse(e);
    });
    const up = e => {
      const k = e.pointerType === 'mouse' ? 'Mouse' + e.button : 'Mouse0';
      pointers.delete(e.pointerId);
      g.keys.delete(k);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    addEventListener('pointermove', setMouse);
    canvas.addEventListener('wheel', e => { g.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    function setMouse(e) { g.mouse.x = e.clientX; g.mouse.y = e.clientY; }
    for (const b of game.touch || []) {
      const btn = el('button', 'tbtn ' + (b.side || ''), b.label);
      btn.type = 'button';
      btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); Sfx.unlock(); btn.setPointerCapture(e.pointerId); g.keys.add(b.code); pressed.add(b.code); });
      const rel = () => g.keys.delete(b.code);
      btn.addEventListener('pointerup', rel); btn.addEventListener('pointercancel', rel); btn.addEventListener('lostpointercapture', rel);
      touch.append(btn);
    }
    $('.hud-mute').addEventListener('click', toggleMute);
    function toggleMute() { const m = Sfx.toggle(); $('.hud-mute').classList.toggle('off', m); }

    // ---------------------------------------------------------- tuning
    for (const s of Object.values(game.tune || {})) s.def = s.value;
    function buildTune() {
      tune.replaceChildren(el('div', 'tune-head', '<strong>Tuning</strong><span>live, not saved</span>'));
      for (const [key, s] of Object.entries(game.tune || {})) {
        const row = el('label', 'tune-row'), input = el('input'), out = el('output', '', String(s.value));
        input.type = 'range'; input.min = s.min; input.max = s.max; input.step = s.step; input.value = s.value;
        input.addEventListener('input', () => { s.value = +input.value; out.textContent = s.value; });
        row.append(el('span', '', s.label || key), input, out);
        tune.append(row);
      }
      const reset = el('button', 'tune-reset', 'Defaults'); reset.type = 'button';
      reset.addEventListener('click', () => { for (const s of Object.values(game.tune)) s.value = s.def; buildTune(); });
      tune.append(reset);
    }
    buildTune();
    g.t = k => game.tune[k].value;

    // --------------------------------------------------------- feedback
    g.shake = a => { g.cam.shake = Math.min(26, g.cam.shake + a); };
    g.burst = (x, y, o = {}) => {
      const n = o.n ?? 10;
      for (let i = 0; i < n; i++) {
        const a = (o.angle ?? -Math.PI / 2) + (Math.random() - .5) * (o.spread ?? TAU);
        const sp = (o.speed ?? 160) * (.35 + Math.random() * .8);
        g.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: (o.life ?? .5) * (.6 + Math.random() * .6), t: 0,
          size: (o.size ?? 4) * (.6 + Math.random() * .8), color: o.color ?? '#f4ead7', grav: o.gravity ?? 600, drag: o.drag ?? 2 });
      }
    };
    g.dust = (x, y, nx = 0, ny = -1, k = 1) => g.burst(x, y, { n: Math.round(6 + 10 * k), angle: Math.atan2(ny, nx), spread: 2.2, speed: 90 + 160 * k, color: 'rgba(240,232,214,.9)', size: 3.5 + 2 * k, life: .45, gravity: 200 });
    let shoutTimer;
    g.shout = (text, cls = '') => {
      const n = el('div', 'shout-line ' + cls, text);
      shout.append(n);
      setTimeout(() => n.remove(), cls === 'small' ? 1600 : 2300);
    };
    let toastTimer;
    function reveal(s) {
      g.found.add(s.project);
      const p = g.projects.get(s.project);
      Sfx.play('found');
      if (!p) return;
      const logo = p.shots?.find(x => x.kind === 'logo');
      toast.innerHTML = `${logo ? `<img src="../${logo.src}" alt="">` : ''}<div><span class="toast-k">Project ${g.found.size} of ${g.projectTotal}</span>
        <strong>${p.title}</strong><p>${p.one || ''}</p><a href="../index.html#p-${p.id}" target="_blank" rel="noopener">Open project ↗</a></div>`;
      toast.hidden = false;
      toast.classList.remove('in'); void toast.offsetWidth; toast.classList.add('in');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 6000);
    }

    // Games call report() every step: y of the climber and whether it's resting/holding on.
    g.report = (y, stable) => {
      const h = -y;
      if (h > g.stats.best) g.stats.best = h;
      if (!stable) return;
      if (g.lastStable != null && h < g.lastStable - 4 * UNITS_PER_M) {
        const lost = (g.lastStable - h) / UNITS_PER_M;
        g.stats.falls++;
        g.stats.biggest = Math.max(g.stats.biggest, lost);
        g.shout('−' + lost.toFixed(1) + ' m', lost > 15 ? 'huge' : lost > 8 ? 'big' : '');
        if (lost > 8) { Sfx.play('fall'); g.shake(10); }
        // how long it took to climb what you just lost: the last time you stood this low
        let at = null;
        for (let i = g.climbLog.length - 1; i >= 0; i--) if (g.climbLog[i][0] <= h + 20) { at = g.climbLog[i][1]; break; }
        const gone = g.stats.t - (at ?? 0);
        if (lost > 6 && gone > 12) setTimeout(() => g.shout(fmt(gone) + ' of climbing, gone', 'small'), 350);
      }
      const last = g.climbLog.at(-1);
      if (!last || g.stats.t - last[1] > .25) { g.climbLog.push([h, g.stats.t]); if (g.climbLog.length > 9000) g.climbLog.splice(0, 1000); }
      g.lastStable = h;
    };
    function saveRun() {
      if (g.stats.best > g.records.best) { g.records.best = g.stats.best; store.set('records', g.records); }
      if (!g.started || g.stats.done) return;
      const s = game.save?.(g);
      if (s) store.set('run', { v: 1, s, h: -game.focus(g).y, stats: g.stats, found: [...g.found], lastStable: g.lastStable });
    }
    addEventListener('pagehide', saveRun);
    g.win = () => {
      if (g.stats.done) return;
      g.stats.done = true;
      const R0 = { ...g.records };
      Object.assign(g.records, {
        best: Math.max(g.records.best, g.stats.best), summits: g.records.summits + 1,
        fastest: Math.min(g.records.fastest ?? Infinity, g.stats.t), fewest: Math.min(g.records.fewest ?? Infinity, g.stats.falls)
      });
      g.newRecord = { fastest: R0.fastest == null || g.stats.t < R0.fastest, fewest: R0.fewest == null || g.stats.falls < R0.fewest, first: !R0.summits };
      store.set('records', g.records); store.set('run', null);
      Sfx.play('win');
      const f = game.focus(g);
      for (let i = 0; i < 4; i++) setTimeout(() => g.burst(f.x, f.y - 30, { n: 40, speed: 420, color: ['#ffd36b', '#ff7a6b', '#9fe3ff', game.accent][i], size: 5, life: 1.4, gravity: 300 }), i * 160);
      setTimeout(() => showCard('done'), 900);
    };

    // ------------------------------------------------------------ cards
    function controls() { return game.controls.map(([k, d]) => `<div class="ctl"><span>${k}</span><p>${d}</p></div>`).join(''); }
    function showCard(kind) {
      card.dataset.kind = kind;
      g.running = false;
      if (kind === 'done') {
        const s = g.stats, nr = g.newRecord || {}, rec = g.records;
        const badge = on => on ? '<em>record</em>' : '';
        card.innerHTML = `<div class="card-in"><span class="card-k">Summit · ${game.title}${nr.first ? ' · first time' : ''}</span><h1>You made it<i>.</i></h1>
          <div class="stats"><div><b>${fmt(s.t)}</b><span>time ${badge(nr.fastest && !nr.first)}</span></div><div><b>${s.falls}</b><span>falls ${badge(nr.fewest && !nr.first)}</span></div><div><b>${s.biggest.toFixed(1)} m</b><span>worst fall</span></div><div><b>${g.found.size}/${g.projectTotal}</b><span>projects</span></div></div>
          <p class="recs">Summits ${rec.summits} · fastest ${fmt(rec.fastest)} · fewest falls ${rec.fewest}</p>
          <div class="card-a"><button type="button" class="go">Climb again</button><a href="index.html">Other games</a> <a href="../index.html">Portfolio</a></div></div>`;
        card.querySelector('.go').addEventListener('click', () => { restart(); begin(); });
      } else {
        const resume = kind === 'help';
        const run = !resume && !g.started ? store.get('run') : null;
        const runH = run?.s && run.v === 1 ? (run.h || 0) / UNITS_PER_M : 0;
        const canContinue = runH > 1;
        const rec = g.records;
        const recLine = rec.best > 2 * UNITS_PER_M ? `<p class="recs">Your best ${(rec.best / UNITS_PER_M).toFixed(1)} m${rec.summits ? ` · ${rec.summits} summit${rec.summits > 1 ? 's' : ''} · fastest ${fmt(rec.fastest)}` : ''}</p>` : '';
        card.innerHTML = `<div class="card-in"><span class="card-k">The Wall · climb the portfolio</span><h1>${game.title}<i>.</i></h1><p class="pitch">${game.pitch}</p>
          <div class="ctls">${controls()}</div>${recLine}
          <div class="card-a"><button type="button" class="go">${resume ? 'Keep climbing' : canContinue ? `Continue · ${runH.toFixed(1)} m` : 'Start climbing'}</button>${canContinue ? '<button type="button" class="alt">Start over</button>' : ''}<span class="hint">R restart · M mute · T tuning · Esc pause</span></div></div>`;
        card.querySelector('.go').addEventListener('click', () => { if (canContinue) resumeRun(run); begin(); });
        card.querySelector('.alt')?.addEventListener('click', () => { store.set('run', null); begin(); });
      }
      card.hidden = false;
    }
    function begin() {
      Sfx.unlock();
      if (!card.hidden && !g.started) Sfx.play('start');
      g.started = true;
      card.hidden = true;
      g.running = true;
      last = performance.now();
    }
    function resumeRun(run) {
      game.load(g, run.s);
      Object.assign(g.stats, run.stats || {}, { done: false });
      g.found = new Set(run.found || []);
      g.signs.forEach(s => { s.lit = g.found.has(s.project) ? 1 : 0; });
      g.lastStable = run.lastStable ?? null;
      g.climbLog = [];
      const f = game.focus(g); g.cam.y = f.y - 80; g.cam.x = f.x;
    }
    function restart() {
      game.reset(g);
      store.set('run', null); g.climbLog = [];
      g.lastStable = null; g.found.clear();
      g.signs.forEach(s => s.lit = 0);
      Object.assign(g.stats, { best: 0, falls: 0, biggest: 0, t: 0, done: false });
      toast.hidden = true;
      const f = game.focus(g); g.cam.y = f.y - 80; g.cam.x = f.x;
      if (card.dataset.kind === 'done') begin();
    }
    g.restart = restart;

    // ---------------------------------------------------------- sizing
    function resize() {
      g.dpr = Math.min(2, devicePixelRatio || 1);
      g.W = innerWidth; g.H = innerHeight;
      canvas.width = Math.round(g.W * g.dpr); canvas.height = Math.round(g.H * g.dpr);
      // on a portrait phone show a narrower slice of the shaft (the camera follows sideways) so the climber stays big enough to read
      const vw = g.W < g.H ? Math.min(game.viewW || 900, 540) : (game.viewW || 900);
      g.scale = Math.max(.05, Math.min(g.H / (game.viewH || 760), g.W / vw));
    }
    addEventListener('resize', resize);
    resize();

    // ------------------------------------------------------------ loop
    const STEP = 1 / 240;
    let acc = 0, last = performance.now();
    function frame(now) {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      tick(dt);
      requestAnimationFrame(frame);
    }
    function tick(dt) {
      updateMouseWorld();
      if (g.running) {
        acc += dt;
        let n = 0;
        while (acc >= STEP && n < 24) {
          game.step(g, STEP);
          g.time += STEP; g.stats.t += STEP;
          acc -= STEP; n++;
          if (n === 1) { pressed.clear(); g.mouse.wheel = 0; }
        }
        if (acc > STEP * 4) acc = 0;
        g.saveT = (g.saveT || 0) + dt;
        if (g.saveT > 1) { g.saveT = 0; saveRun(); }
      }
      camera(dt);
      particles(dt);
      checkSigns(dt);
      render(dt);
      hudUpdate();
    }
    // Test hook: advance the simulation without waiting for frames.
    g.advance = sec => { const was = g.running; g.running = true; for (let t = 0; t < sec; t += 1 / 60) tick(1 / 60); g.running = was; };
    function updateMouseWorld() {
      g.mouse.wx = (g.mouse.x - g.W / 2) / (g.scale * g.zoom) + g.cam.x;
      g.mouse.wy = (g.mouse.y - g.H / 2) / (g.scale * g.zoom) + g.cam.y;
    }
    function camera(dt) {
      const f = game.focus(g);
      const look = game.lookahead ?? .14;
      const tx = clamp(f.x + clamp((f.vx || 0) * look, -140, 140), -(game.width / 2) + (g.W / g.scale) / 2 - 60, (game.width / 2) - (g.W / g.scale) / 2 + 60);
      const ty = f.y + clamp((f.vy || 0) * look, -160, 200) - (game.camLift ?? 40);
      const k = 1 - Math.exp(-dt * (game.camSpeed ?? 5));
      g.cam.x += ((g.W / g.scale > game.width ? 0 : tx) - g.cam.x) * k;
      g.cam.y += (ty - g.cam.y) * k;
      g.cam.shake *= Math.exp(-dt * 7);
      // ease out a little at speed so you can see where you're flying
      const sp = Math.hypot(f.vx || 0, f.vy || 0);
      const zt = 1 - clamp((sp - 500) / 2600, 0, .16);
      g.zoom += (zt - g.zoom) * (1 - Math.exp(-dt * (zt < g.zoom ? 3 : 1.2)));
      // comet trail
      g.trail.push({ x: f.x, y: f.y, sp });
      if (g.trail.length > 16) g.trail.shift();
      // a falling whistle on long drops
      if ((f.vy || 0) > 950 && g.running) { g.fallT += dt; if (g.fallT > .45 && !g.whistled) { Sfx.play('whistle'); g.whistled = true; } }
      else { g.fallT = 0; if ((f.vy || 0) < 200) g.whistled = false; }
      // wind gets louder the higher you are, and rushes when you're moving fast
      g.windT = (g.windT || 0) + dt;
      if (g.windT > .1) {
        g.windT = 0;
        const hk = clamp(-f.y / -game.top, 0, 1);
        Sfx.wind(g.running ? .012 + hk * .035 + clamp((sp - 450) / 1800, 0, 1) * .09 : .006);
      }
    }
    function particles(dt) {
      for (let i = g.particles.length - 1; i >= 0; i--) {
        const p = g.particles[i];
        p.t += dt;
        if (p.t > p.life) { g.particles.splice(i, 1); continue; }
        p.vy += p.grav * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
    }
    function checkSigns(dt) {
      const f = game.focus(g);
      for (const s of g.signs) {
        if (s.lit < 1 && g.found.has(s.project)) s.lit = Math.min(1, s.lit + dt * 3);
        if (!g.found.has(s.project) && Math.hypot(s.x - f.x, s.y - 40 - f.y) < 120) { reveal(s); s.lit = .01; }
      }
    }

    // ----------------------------------------------------------- render
    function skyColors(k) {
      const stops = [[0, '#f7c59f', '#a9c6e6'], [.35, '#f0a38a', '#6f8fc7'], [.7, '#6b5b95', '#2f3a72'], [1, '#2b2350', '#0d1030']];
      let a = stops[0], b = stops.at(-1);
      for (let i = 0; i < stops.length - 1; i++) if (k >= stops[i][0] && k <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
      const t = (k - a[0]) / (b[0] - a[0] || 1);
      return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
    }
    function mix(c1, c2, t) {
      const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
      const A = p(c1), B = p(c2);
      return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
    }
    g.mix = mix;

    function render(dt) {
      const { W, H, dpr, cam } = g;
      if (!W || !H) return;
      const scale = g.scale * g.zoom;
      const sx = (Math.random() - .5) * cam.shake, sy = (Math.random() - .5) * cam.shake;
      const k = clamp(-cam.y / -game.top, 0, 1);
      const [bottom, top] = skyColors(k);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = ctx.createLinearGradient(0, H, 0, 0);
      sky.addColorStop(0, bottom); sky.addColorStop(1, top);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      // stars
      const sa = clamp((k - .45) * 2.2, 0, 1);
      if (sa > 0) {
        for (const [x, y, s, tw] of stars) {
          ctx.globalAlpha = sa * (.5 + .5 * Math.sin(g.time * 2 + tw * 20));
          ctx.fillStyle = '#fff';
          ctx.fillRect(x * W, ((y * H * 1.4 + cam.y * .02) % H + H) % H, s, s);
        }
        ctx.globalAlpha = 1;
      }
      // far ranges (screen-space parallax)
      ranges.forEach((pts, i) => {
        const par = [.04, .08, .14][i];
        // ranges sink below the horizon as you climb
        const baseY = H * (.7 + i * .09) + k * H * (.45 + i * .1);
        ctx.fillStyle = mix(bottom, ['#4a4466', '#3a3550', '#2b283c'][i], .45 + i * .18);
        ctx.beginPath(); ctx.moveTo(-10, H + 10);
        for (const [x, y] of pts) ctx.lineTo(W / 2 + (x - cam.x * par) * scale * .8, baseY + y * scale * .8);
        ctx.lineTo(W + 10, H + 10); ctx.closePath(); ctx.fill();
      });

      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (W / 2 - (cam.x + sx) * scale), dpr * (H / 2 - (cam.y + sy) * scale));
      const vx0 = cam.x - W / 2 / scale - 50, vx1 = cam.x + W / 2 / scale + 50, vy0 = cam.y - H / 2 / scale - 80, vy1 = cam.y + H / 2 / scale + 80;
      // clouds (mid parallax, drawn in world space shifted)
      for (const c of clouds) {
        const cx = ((c.x + g.time * c.s + 1600) % 3200) - 1600, cy = c.y + cam.y * .35;
        if (cy < vy0 - 100 || cy > vy1 + 100) continue;
        ctx.fillStyle = 'rgba(255,255,255,' + (.14 + .1 * (1 - k)) + ')';
        ctx.beginPath(); ctx.ellipse(cx, cy, c.w, c.w * .22, 0, 0, TAU); ctx.ellipse(cx + c.w * .4, cy - c.w * .12, c.w * .45, c.w * .2, 0, 0, TAU); ctx.fill();
      }
      // back wall: soft darker rock face between the cliffs
      const bw = ctx.createLinearGradient(0, vy0, 0, vy1);
      bw.addColorStop(0, 'rgba(30,26,40,.16)'); bw.addColorStop(1, 'rgba(30,26,40,.08)');
      ctx.fillStyle = bw; ctx.fillRect(-game.width / 2, Math.max(vy0, game.top - 200), game.width, vy1 - Math.max(vy0, game.top - 200));
      // height ticks on the back wall
      ctx.font = '600 14px "DM Mono", monospace'; ctx.textAlign = 'left';
      for (let m = 10; m * UNITS_PER_M < -game.top; m += 10) {
        const y = -m * UNITS_PER_M; if (y < vy0 || y > vy1) continue;
        ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(-game.width / 2 + 28, y, 22, 2);
        ctx.fillText(m + ' m', -game.width / 2 + 56, y + 5);
      }
      // best line
      if (g.stats.best > 200) {
        const y = -g.stats.best;
        if (y > vy0 && y < vy1) {
          ctx.save(); ctx.setLineDash([10, 10]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-game.width / 2, y); ctx.lineTo(game.width / 2, y); ctx.stroke(); ctx.restore();
          ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.textAlign = 'right'; ctx.fillText('BEST ' + (g.stats.best / UNITS_PER_M).toFixed(1) + ' m', game.width / 2 - 34, y - 8);
        }
      }
      // chalked hints on the back wall near the start
      if (g.hints) {
        ctx.font = '500 17px "DM Mono", monospace'; ctx.textAlign = 'center';
        for (const h of g.hints) {
          if (h.y < vy0 - 40 || h.y > vy1 + 40) continue;
          h.text.split('\n').forEach((line, i) => {
            ctx.fillStyle = 'rgba(20,14,34,.28)'; ctx.fillText(line, h.x + 1, h.y + i * 24 + 2);
            ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText(line, h.x, h.y + i * 24);
          });
        }
      }
      game.drawBack?.(ctx, g);
      // terrain: shadow, body, lit top edges, outline
      const vis = g.terrain.polys.filter(p => p.box.x1 > vx0 && p.box.x0 < vx1 && p.box.y1 > vy0 && p.box.y0 < vy1);
      ctx.fillStyle = 'rgba(10,8,20,.28)';
      ctx.save(); ctx.translate(7, 10); for (const p of vis) ctx.fill(p.path); ctx.restore();
      for (const p of vis) drawPoly(p);
      // signs
      for (const s of g.signs) if (s.y > vy0 && s.y < vy1 + 60) drawSign(s);
      // comet trail behind fast movement
      if (g.trail.length > 2 && g.trail.at(-1).sp > 650) {
        ctx.lineCap = 'round';
        for (let i = 1; i < g.trail.length; i++) {
          const a = g.trail[i - 1], b = g.trail[i], k = i / g.trail.length;
          ctx.strokeStyle = 'rgba(255,255,255,' + (k * .28 * clamp((b.sp - 650) / 900, 0, 1)) + ')';
          ctx.lineWidth = 3 + k * 12;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      game.draw(ctx, g);
      // particles
      for (const p of g.particles) {
        const a = 1 - p.t / p.life;
        ctx.globalAlpha = a; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (.5 + a * .5), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      game.drawFront?.(ctx, g);
      drawRail();
    }

    // A slim height rail on the right edge: sections, your best, where you are, the summit.
    function drawRail() {
      const { W, H, dpr } = g;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const x = W - 20, y0 = Math.max(130, H * .22), y1 = H - Math.max(130, H * .2);
      if (y1 - y0 < 120) return;
      const total = -game.top - 200;
      const at = h => y1 - (y1 - y0) * clamp(h / total, 0, 1);
      ctx.fillStyle = 'rgba(10,8,20,.35)'; roundRect(x - 4, y0 - 8, 8, y1 - y0 + 16, 4); ctx.fill();
      g.sectionStarts.forEach((s, i) => {
        const a = at(-s), b = i + 1 < g.sectionStarts.length ? at(-g.sectionStarts[i + 1]) : y0;
        ctx.fillStyle = SECTIONS[i].top; ctx.globalAlpha = .55; ctx.fillRect(x - 2, b + 1, 4, a - b - 2); ctx.globalAlpha = 1;
      });
      // summit flag
      ctx.fillStyle = game.accent; ctx.beginPath(); ctx.moveTo(x - 1, y0 - 20); ctx.lineTo(x + 10, y0 - 15); ctx.lineTo(x - 1, y0 - 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 2, y0 - 20, 2, 14);
      // best so far
      if (g.stats.best > 40) { const b = at(g.stats.best); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(x - 9, b - 1, 18, 2); }
      // you
      const f = game.focus(g), y = at(-f.y);
      ctx.fillStyle = game.accent; ctx.strokeStyle = '#1f1b2b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.stroke();
    }

    function drawPoly(p) {
      if (p.mat === 'ice') {
        ctx.fillStyle = 'rgba(190,232,255,.92)'; ctx.fill(p.path);
        ctx.save(); ctx.clip(p.path);
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 7;
        for (let x = p.box.x0 - 200; x < p.box.x1; x += 70) { ctx.beginPath(); ctx.moveTo(x, p.box.y1); ctx.lineTo(x + 160, p.box.y0); ctx.stroke(); }
        ctx.restore();
        ctx.strokeStyle = '#5fa6d8'; ctx.lineWidth = 3; ctx.stroke(p.path);
        edges(p, '#ffffff', 4);
        return;
      }
      if (p.mat === 'bounce') {
        ctx.fillStyle = '#ff7a66'; ctx.fill(p.path);
        ctx.save(); ctx.clip(p.path); ctx.fillStyle = 'rgba(255,255,255,.25)';
        for (let x = p.box.x0; x < p.box.x1; x += 18) for (let y = p.box.y0; y < p.box.y1; y += 18) { ctx.beginPath(); ctx.arc(x + (y % 36 ? 9 : 0), y, 3, 0, TAU); ctx.fill(); }
        ctx.restore();
        ctx.strokeStyle = '#a63c31'; ctx.lineWidth = 3; ctx.stroke(p.path);
        edges(p, '#ffd1c4', 4);
        return;
      }
      const base = p.mat === 'wood' ? '#8a5a36' : p.color;
      const grad = ctx.createLinearGradient(0, p.box.y0, 0, p.box.y1);
      grad.addColorStop(0, mix(base, '#ffffff', .1)); grad.addColorStop(1, mix(base, '#000000', .22));
      ctx.fillStyle = grad; ctx.fill(p.path);
      ctx.fillStyle = speckPat; ctx.fill(p.path);
      ctx.strokeStyle = mix(base, '#000000', .55); ctx.lineWidth = 3; ctx.stroke(p.path);
      edges(p, p.mat === 'wood' ? '#c99464' : p.edge, 5);
    }
    function edges(p, color, w) {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const s of p.segs) {
        if (s.ny > -.55) continue;
        ctx.moveTo(s.ax - s.nx * 2.5, s.ay - s.ny * 2.5); ctx.lineTo(s.bx - s.nx * 2.5, s.by - s.ny * 2.5);
      }
      ctx.stroke();
    }
    function drawSign(s) {
      const p = g.projects.get(s.project);
      const label = (p?.short || p?.title || s.project).replace(' → cms-kit', '');
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.fillStyle = '#3b2a1f'; ctx.fillRect(-3, -46, 6, 46);
      ctx.font = '700 17px "Barlow Condensed", Impact, sans-serif';
      const w = Math.max(70, ctx.measureText(label.toUpperCase()).width + 22);
      ctx.rotate(s.side * -.03);
      const lit = s.lit;
      if (lit) { ctx.shadowColor = game.accent; ctx.shadowBlur = 22 * lit; }
      ctx.fillStyle = lit ? mix('#e9d3a8', '#fff6e0', lit) : '#c9a874';
      roundRect(-w / 2, -76, w, 32, 6); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#3b2a1f'; ctx.lineWidth = 2.5; roundRect(-w / 2, -76, w, 32, 6); ctx.stroke();
      ctx.fillStyle = '#2b1e16'; ctx.textAlign = 'center'; ctx.fillText(label.toUpperCase(), 0, -54);
      ctx.restore();
    }
    function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

    // The shared mascot: a round pebble with eyes. Used directly or as a rider.
    g.drawPebble = (c, x, y, r, o = {}) => {
      const sq = o.squash || 0, ang = o.angle || 0;
      c.save();
      c.translate(x, y);
      c.rotate(o.tilt || 0);
      c.scale(1 + sq * .5, 1 - sq);
      c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(1.5, 3, r, r * .96, 0, 0, TAU); c.fill();
      const body = c.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r * 1.1);
      body.addColorStop(0, o.light || '#fffaf0'); body.addColorStop(1, o.color || '#e7d9bf');
      c.fillStyle = body; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.strokeStyle = '#1f1b2b'; c.lineWidth = Math.max(2, r * .16); c.stroke();
      // cheeks
      c.fillStyle = 'rgba(255,130,120,.35)';
      c.beginPath(); c.ellipse(-r * .52, r * .28, r * .18, r * .11, 0, 0, TAU); c.ellipse(r * .52, r * .28, r * .18, r * .11, 0, 0, TAU); c.fill();
      // eyes look toward o.look
      const lx = Math.cos(ang) * r * .14, ly = Math.sin(ang) * r * .14;
      const blink = o.blink ? .15 : 1;
      for (const s of [-1, 1]) {
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(s * r * .3 + lx * .4, -r * .1 + ly * .4, r * .24, r * .27 * blink, 0, 0, TAU); c.fill();
        c.fillStyle = '#1f1b2b'; c.beginPath(); c.ellipse(s * r * .3 + lx, -r * .08 + ly, r * .12, r * .14 * blink, 0, 0, TAU); c.fill();
      }
      if (o.mouth === 'o') { c.fillStyle = '#1f1b2b'; c.beginPath(); c.ellipse(0, r * .42, r * .1, r * .13, 0, 0, TAU); c.fill(); }
      else if (o.mouth !== 'none') { c.strokeStyle = '#1f1b2b'; c.lineWidth = Math.max(1.5, r * .1); c.beginPath(); c.arc(0, r * .25, r * .2, .3, Math.PI - .3); c.stroke(); }
      c.restore();
    };

    // -------------------------------------------------------------- HUD
    function fmt(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }
    let lastSec = -1;
    function hudUpdate() {
      const f = game.focus(g);
      $('.hud-h b').textContent = Math.max(0, -f.y / UNITS_PER_M).toFixed(1);
      $('.hud-best').textContent = 'best ' + (g.stats.best / UNITS_PER_M).toFixed(1) + ' m';
      $('.hud-falls').textContent = g.stats.falls + (g.stats.falls === 1 ? ' fall' : ' falls');
      $('.hud-time').textContent = fmt(g.stats.t);
      const si = sectionIndex(f.y);
      if (si !== lastSec) {
        $('.hud-sec').textContent = String(si).padStart(2, '0') + ' · ' + SECTIONS[si].name;
        if (lastSec >= 0 && si > lastSec && g.running) g.shout(SECTIONS[si].name, 'section');
        lastSec = si;
      }
    }

    game.reset(g);
    { const f = game.focus(g); g.cam.y = f.y - 80; g.cam.x = f.x; }
    showCard('start');
    requestAnimationFrame(frame);
    return g;
  }

  window.Wall = { start, shapes, rng, clamp, lerp, MATERIALS, SECTIONS, UNITS_PER_M };
})();
