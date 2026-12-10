/* The Wall · mechanics lab — shared engine.
   Sprite-accurate collision (signed distance fields built from each clay sprite's alpha),
   a portfolio route skeleton, camera, HUD, project reveals, fall tracking and a live tuning panel.
   World units: the standing climber is 100 units tall (manifest worldSize uses the same scale).
   Ground is y = 0 and up is negative y. */
(() => {
  'use strict';

  const ROOT = '../assets/wall-clay/';
  const METERS_PER_UNIT = 1.75 / 100;
  const INF = 1e20;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function rng(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  /* ---------------------------------------------------------------- assets */
  let manifest = null;
  const assets = new Map();
  const images = new Map();

  function image(src) {
    if (!images.has(src)) {
      images.set(src, new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not load ' + src));
        img.src = src;
      }));
    }
    return images.get(src);
  }

  async function loadManifest() {
    if (manifest) return manifest;
    manifest = await (await fetch(ROOT + 'manifest.json')).json();
    manifest.assets.forEach(a => assets.set(a.id, a));
    manifest.wallTiles.forEach(t => assets.set('tile:' + t.id, t));
    manifest.backgrounds.forEach(b => assets.set('bg:' + b.id, b));
    return manifest;
  }

  async function loadAssets(ids) {
    await loadManifest();
    await Promise.all([...new Set(ids)].map(async id => {
      const a = assets.get(id);
      if (!a) throw new Error('Unknown asset ' + id);
      if (!a.img) a.img = await image(ROOT + a.file);
    }));
  }

  function asset(id) {
    const a = assets.get(id);
    if (!a) throw new Error('Unknown asset ' + id);
    return a;
  }

  /* ------------------------------------------------- signed distance fields */
  function edt1d(f, n, d, v, z) {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const dq = q - v[k];
      d[q] = dq * dq + f[v[k]];
    }
  }

  function edt2d(grid, w, h) {
    const n = Math.max(w, h);
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
      edt1d(f, h, d, v, z);
      for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
      edt1d(f, w, d, v, z);
      for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
    }
  }

  // One field per asset, in asset world units (scale 1). Cells are 2 units.
  function field(a) {
    if (a.field) return a.field;
    const cell = 2, pad = 8;
    const [ww, wh] = a.worldSize;
    const w = Math.ceil(ww / cell) + pad * 2, h = Math.ceil(wh / cell) + pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.drawImage(a.img, pad, pad, ww / cell, wh / cell);
    const px = c.getImageData(0, 0, w, h).data;
    const outside = new Float64Array(w * h), inside = new Float64Array(w * h);
    let minX = w, minY = h, maxX = 0, maxY = 0;
    for (let i = 0; i < w * h; i++) {
      const solid = px[i * 4 + 3] > 120;
      outside[i] = solid ? 0 : INF;
      inside[i] = solid ? INF : 0;
      if (solid) {
        const x = i % w, y = (i / w) | 0;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    edt2d(outside, w, h);
    edt2d(inside, w, h);
    const data = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) data[i] = (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) * cell;
    const [pvx, pvy] = a.pivot || [.5, .5];
    const toLocalX = gx => (gx - pad) * cell - pvx * ww;
    const toLocalY = gy => (gy - pad) * cell - pvy * wh;
    // Opaque bounding box in pivot-relative asset units.
    const box = { x0: toLocalX(minX), y0: toLocalY(minY), x1: toLocalX(maxX + 1), y1: toLocalY(maxY + 1) };
    // Topmost opaque y for each column, used by level generators to stand things on tops.
    const tops = new Float32Array(w).fill(NaN);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) if (data[y * w + x] < 0) { tops[x] = toLocalY(y); break; }
    }
    a.field = { w, h, cell, pad, data, box, tops, pvx, pvy, ww, wh };
    return a.field;
  }

  function sampleField(f, gx, gy) {
    const u = gx - .5, v = gy - .5;
    if (u < 0 || v < 0 || u >= f.w - 1 || v >= f.h - 1) {
      const ox = Math.max(0 - u, u - (f.w - 1), 0), oy = Math.max(0 - v, v - (f.h - 1), 0);
      return (Math.hypot(ox, oy) + f.pad * .9) * f.cell;
    }
    const x0 = u | 0, y0 = v | 0, tx = u - x0, ty = v - y0, i = y0 * f.w + x0, d = f.data;
    const a = d[i] + (d[i + 1] - d[i]) * tx;
    const b = d[i + f.w] + (d[i + f.w + 1] - d[i + f.w]) * tx;
    return a + (b - a) * ty;
  }

  /* ------------------------------------------------------------------ props */
  class Prop {
    constructor(id, x, y, o = {}) {
      this.a = asset(id);
      this.id = id;
      this.x = x; this.y = y;
      this.s = o.scale ?? 1;
      this.rot = o.rot ?? 0;
      this.flip = !!o.flip;
      this.solid = !!o.solid;
      this.grip = o.grip ?? null;       // 'surface' (anywhere on the sprite), 'points' (manifest grabs) or null
      this.gripType = o.gripType || this.a.gripType || guessGripType(id);
      this.project = o.project || null;
      this.layer = o.layer ?? 0;        // 0 = behind the climber, 1 = in front
      this.alpha = o.alpha ?? 1;
      this.motion = o.motion || null;   // (prop, time) => mutate x, y, rot
      this.tag = o.tag || null;
      this.home = { x, y, rot: this.rot };
      const [ww, wh] = this.a.worldSize;
      this.w = ww * this.s; this.h = wh * this.s;
      const [pvx, pvy] = this.a.pivot || [.5, .5];
      this.pvx = pvx; this.pvy = pvy;
      this.r = Math.hypot(Math.max(pvx, 1 - pvx) * this.w, Math.max(pvy, 1 - pvy) * this.h);
      this.prev = { x, y, rot: this.rot };
    }
    update(t) {
      if (!this.motion) return;
      this.prev.x = this.x; this.prev.y = this.y; this.prev.rot = this.rot;
      this.motion(this, t);
    }
    local(x, y) {
      let dx = (x - this.x) / this.s, dy = (y - this.y) / this.s;
      if (this.rot) {
        const c = Math.cos(-this.rot), s = Math.sin(-this.rot);
        const rx = dx * c - dy * s; dy = dx * s + dy * c; dx = rx;
      }
      if (this.flip) dx = -dx;
      return [dx, dy];
    }
    world(lx, ly, prev = false) {
      const rot = prev ? this.prev.rot : this.rot, ox = prev ? this.prev.x : this.x, oy = prev ? this.prev.y : this.y;
      if (this.flip) lx = -lx;
      lx *= this.s; ly *= this.s;
      const c = Math.cos(rot), s = Math.sin(rot);
      return [ox + lx * c - ly * s, oy + lx * s + ly * c];
    }
    sdf(x, y) {
      const dx = x - this.x, dy = y - this.y;
      const far = Math.hypot(dx, dy) - this.r;
      if (far > 40) return far;
      const f = field(this.a);
      const [lx, ly] = this.local(x, y);
      return sampleField(f, (lx + f.pvx * f.ww) / f.cell + f.pad, (ly + f.pvy * f.wh) / f.cell + f.pad) * this.s;
    }
    grabs() {
      const [ww, wh] = this.a.worldSize;
      return (this.a.grabs || []).map(g => {
        const [x, y] = this.world((g.x - this.pvx) * ww, (g.y - this.pvy) * wh);
        return { id: g.id, type: g.type, x, y, lx: (g.x - this.pvx) * ww, ly: (g.y - this.pvy) * wh };
      });
    }
    // Opaque box in world space (unrotated props only; rotated props use the bounding circle).
    box() {
      const b = field(this.a).box;
      if (this.rot) return { x0: this.x - this.r, x1: this.x + this.r, y0: this.y - this.r, y1: this.y + this.r };
      const xs = this.flip ? [-b.x1, -b.x0] : [b.x0, b.x1];
      return { x0: this.x + xs[0] * this.s, x1: this.x + xs[1] * this.s, y0: this.y + b.y0 * this.s, y1: this.y + b.y1 * this.s };
    }
    // Topmost opaque y at world x (unrotated props). NaN if the column is empty.
    topAt(x) {
      const f = field(this.a);
      let lx = (x - this.x) / this.s;
      if (this.flip) lx = -lx;
      const gx = Math.round((lx + f.pvx * f.ww) / f.cell + f.pad);
      if (gx < 0 || gx >= f.w) return NaN;
      return this.y + f.tops[gx] * this.s;
    }
    draw(ctx) {
      const [ww, wh] = this.a.worldSize;
      ctx.save();
      ctx.translate(this.x, this.y);
      if (this.rot) ctx.rotate(this.rot);
      ctx.scale(this.flip ? -this.s : this.s, this.s);
      if (this.alpha !== 1) ctx.globalAlpha = this.alpha;
      ctx.drawImage(this.a.img, -this.pvx * ww, -this.pvy * wh, ww, wh);
      ctx.restore();
    }
  }

  function guessGripType(id) {
    for (const t of ['jug', 'rail', 'crimp', 'pinch', 'sidepull', 'undercling', 'sloper', 'pocket', 'volume', 'foothold']) {
      if (id.includes(t)) return t;
    }
    return null;
  }

  /* ------------------------------------------------------------------ world */
  const BUCKET = 300;
  class World {
    constructor({ left = -450, right = 450, floor = 0, top = -6000 } = {}) {
      this.left = left; this.right = right; this.floor = floor; this.top = top;
      this.props = [];
      this.solids = [];
      this.grips = [];
      this.moving = [];
      this.buckets = new Map();
      this.hit = null;
    }
    add(p) {
      this.props.push(p);
      if (p.solid) {
        this.solids.push(p);
        if (!p.motion) {
          const y0 = Math.floor((p.y - p.r) / BUCKET), y1 = Math.floor((p.y + p.r) / BUCKET);
          for (let b = y0; b <= y1; b++) {
            if (!this.buckets.has(b)) this.buckets.set(b, []);
            this.buckets.get(b).push(p);
          }
        }
      }
      if (p.grip) this.grips.push(p);
      if (p.motion) this.moving.push(p);
      return p;
    }
    update(t) { for (const p of this.moving) p.update(t); }
    // Union SDF of everything solid, including the side walls and the floor.
    sdf(x, y) {
      let d = this.floor - y, hit = 'floor';
      const l = x - this.left; if (l < d) { d = l; hit = 'wall'; }
      const r = this.right - x; if (r < d) { d = r; hit = 'wall'; }
      const list = this.buckets.get(Math.floor(y / BUCKET));
      if (list) for (const p of list) {
        if (Math.abs(p.x - x) - p.r > d || Math.abs(p.y - y) - p.r > d) continue;
        const v = p.sdf(x, y);
        if (v < d) { d = v; hit = p; }
      }
      for (const p of this.moving) {
        if (!p.solid || Math.abs(p.x - x) - p.r > d || Math.abs(p.y - y) - p.r > d) continue;
        const v = p.sdf(x, y);
        if (v < d) { d = v; hit = p; }
      }
      this.hit = hit;
      return d;
    }
    normal(x, y) {
      const e = 1.5;
      const nx = this.sdf(x + e, y) - this.sdf(x - e, y);
      const ny = this.sdf(x, y + e) - this.sdf(x, y - e);
      const l = Math.hypot(nx, ny) || 1;
      return [nx / l, ny / l];
    }
    // Push a circle out of the world. Returns contact info or null.
    collide(pos, vel, r, dt, { bounce = 0, friction = 8 } = {}) {
      const d = this.sdf(pos.x, pos.y);
      if (d >= r) return null;
      const hit = this.hit;
      const [nx, ny] = this.normal(pos.x, pos.y);
      const pen = r - d;
      pos.x += nx * pen; pos.y += ny * pen;
      const vn = vel.x * nx + vel.y * ny;
      if (vn < 0) {
        const tx = vel.x - nx * vn, ty = vel.y - ny * vn;
        const keep = Math.exp(-friction * dt);
        vel.x = tx * keep - nx * vn * bounce;
        vel.y = ty * keep - ny * vn * bounce;
      }
      return { nx, ny, pen, vn, hit };
    }
    // Grippable prop under a point (sprite surface) or near a manifest grab point.
    gripAt(x, y, radius = 4, pointRadius = 18) {
      let best = null, bestD = Infinity;
      for (const p of this.grips) {
        if (Math.abs(p.x - x) > p.r + pointRadius || Math.abs(p.y - y) > p.r + pointRadius) continue;
        if (p.grip === 'surface') {
          const d = p.sdf(x, y);
          if (d < radius && d < bestD) { bestD = d; best = { prop: p, x, y }; }
        } else if (p.grip === 'points') {
          for (const g of p.grabs()) {
            if (g.type === 'foot') continue;
            const d = Math.hypot(g.x - x, g.y - y) - pointRadius;
            if (d < 0 && d < bestD) { bestD = d; best = { prop: p, x: g.x, y: g.y }; }
          }
        }
      }
      return best;
    }
  }

  /* -------------------------------------------------------- portfolio route */
  // Bottom to top. Each game lays these out with its own heights.
  const SECTIONS = [
    { key: 'base', name: 'Base camp', tile: 'pale-plywood', project: null },
    { key: 'obscurafy', name: 'Obscurafy', tile: 'sage-gym-panel', project: 'obscurafy',
      landmark: 'camera-body', props: ['camera-lens', 'obscurafy-film-canister'], extra: [['cardinal-card-stack', 'cardinal']] },
    { key: 'clast', name: 'Clast', tile: 'blue-slate', project: 'clast',
      landmark: 'planet-lavender', props: ['orbit-moon', 'clast-moon-timer'], extra: [['looksmith-volume', 'looksmith']] },
    { key: 'whoosh', name: 'Whoosh', tile: 'terracotta-concrete', project: 'whoosh',
      landmark: 'whoosh-wheel', props: ['whoosh-radar-light', 'brake-lever'], extra: [['bluetooth-beacon', 'blescanner']] },
    { key: 'ecoprompt', name: 'EcoPrompt', tile: 'layered-sandstone', project: 'ecoprompt',
      landmark: 'ecoprompt-greenhouse', props: ['spring-vine', 'ecoprompt-carbon-gauge'], extra: [['petaid-paw', 'petaid'], ['gofundtree-branch', 'gofundtree']] },
    { key: 'harbor', name: 'Harbor Lights', tile: 'harbor-planks', project: 'harborlights',
      landmark: 'harbor-lighthouse', props: ['marina-cleat'], extra: [['moovie-clapperboard', 'moovie'], ['marina-tide-buoy', 'fbm']] },
    { key: 'summit', name: 'South Peak', tile: 'chalked-granite', project: 'southpeak',
      landmark: 'south-peak-ridge', props: ['summit-windsock'], extra: [] }
  ];

  const POOLS = {
    jug: ['gym-orange-bucket-jug', 'gym-cyan-crescent-jug', 'gym-red-scoop-jug', 'gym-yellow-bar-jug', 'gym-lavender-horn-jug', 'orange-crescent-jug'],
    rail: ['gym-green-match-rail', 'gym-navy-rounded-rail', 'gym-cream-stepped-rail', 'gym-coral-ledge-rail', 'blue-match-rail'],
    pinch: ['gym-blue-vertical-pinch', 'gym-olive-block-pinch', 'gym-salmon-flare-pinch', 'coral-flange-pinch', 'lime-split-pinch'],
    side: ['gym-purple-offset-sidepull', 'gym-orange-hook-sidepull', 'plum-sidepull', 'gym-green-shell-undercling'],
    pocket: ['gym-coral-one-pocket', 'gym-yellow-two-pocket', 'gym-blue-three-pocket', 'blue-double-pocket'],
    crimp: ['gym-pink-flat-crimp', 'gym-violet-rib-crimp', 'gym-ochre-angle-crimp', 'mauve-shelf-crimp'],
    sloper: ['gym-teal-dome-sloper', 'gym-gray-oval-sloper', 'gym-lilac-blob-sloper', 'moss-dome-sloper'],
    volume: ['gym-cream-triangle-volume', 'gym-plum-trapezoid-volume', 'gym-green-facet-volume', 'gray-faceted-volume'],
    foot: ['gym-orange-screw-foothold', 'gym-pink-wedge-foothold', 'gym-red-nub-foothold', 'gym-white-ledge-foothold',
      'gym-blue-triangle-foothold', 'gym-yellow-step-foothold', 'gym-purple-dish-foothold', 'gym-teal-rail-foothold', 'gym-gray-ramp-foothold']
  };

  function sectionAssets() {
    const ids = [];
    for (const s of SECTIONS) {
      if (s.landmark) ids.push(s.landmark);
      ids.push(...(s.props || []), ...(s.extra || []).map(e => e[0]));
    }
    return ids;
  }

  /* ---------------------------------------------------------------- climber */
  function bend(base, end, sign, seg) {
    const dx = end.x - base.x, dy = end.y - base.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    const off = Math.sqrt(Math.max(0, seg * seg - (d / 2) * (d / 2)));
    return { x: (base.x + end.x) / 2 - dy / d * off * sign, y: (base.y + end.y) / 2 + dx / d * off * sign };
  }

  function stroke(ctx, pts, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.stroke();
  }

  // rig: { hip, chest, hands: [l, r], feet: [l, r], active: index|-1, closed: [bool,bool] }
  function drawClimber(ctx, rig) {
    const { hip, chest } = rig;
    let ux = chest.x - hip.x, uy = chest.y - hip.y;
    const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    const px = -uy, py = ux;             // body's right
    const sh = [{ x: chest.x - px * 15 + ux * 4, y: chest.y - py * 15 + uy * 4 }, { x: chest.x + px * 15 + ux * 4, y: chest.y + py * 15 + uy * 4 }];
    const hp = [{ x: hip.x - px * 8, y: hip.y - py * 8 }, { x: hip.x + px * 8, y: hip.y + py * 8 }];
    const outline = '#2c2724';
    // legs
    // Elbows and knees always point away from the body's centre line.
    const outward = (base, end, side, seg) => {
      const a = bend(base, end, 1, seg), b = bend(base, end, -1, seg);
      const da = ((a.x - chest.x) * px + (a.y - chest.y) * py) * side, db = ((b.x - chest.x) * px + (b.y - chest.y) * py) * side;
      return da >= db ? a : b;
    };
    for (let i = 0; i < 2; i++) {
      const f = rig.feet[i];
      const knee = outward(hp[i], f, i ? 1 : -1, 25);
      stroke(ctx, [hp[i], knee, f], outline, 15);
      stroke(ctx, [hp[i], knee, f], '#414b4a', 10);
      stroke(ctx, [f, { x: f.x + (i ? 7 : -7), y: f.y + 1 }], '#272923', 9);
    }
    // torso
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.moveTo(sh[0].x - px * 3, sh[0].y - py * 3); ctx.lineTo(sh[1].x + px * 3, sh[1].y + py * 3);
    ctx.lineTo(hp[1].x + px * 5, hp[1].y + py * 5); ctx.lineTo(hp[0].x - px * 5, hp[0].y - py * 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rig.shirt || '#e8e1bb';
    ctx.beginPath();
    ctx.moveTo(sh[0].x, sh[0].y); ctx.lineTo(sh[1].x, sh[1].y);
    ctx.lineTo(hp[1].x + px * 3, hp[1].y + py * 3); ctx.lineTo(hp[0].x - px * 3, hp[0].y - py * 3); ctx.closePath(); ctx.fill();
    stroke(ctx, [{ x: hip.x - px * 9 + ux * 10, y: hip.y - py * 9 + uy * 10 }, { x: hip.x + px * 9 + ux * 10, y: hip.y + py * 9 + uy * 10 }], '#66857c', 3);
    // head (seen from behind)
    const head = { x: chest.x + ux * 22, y: chest.y + uy * 22 };
    ctx.fillStyle = '#cf9c7a';
    ctx.beginPath(); ctx.arc(head.x - px * 11, head.y - py * 11, 3.5, 0, 7); ctx.arc(head.x + px * 11, head.y + py * 11, 3.5, 0, 7); ctx.fill();
    ctx.fillStyle = outline; ctx.beginPath(); ctx.arc(head.x, head.y, 12.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#94704c'; ctx.beginPath(); ctx.arc(head.x, head.y, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#bb9565'; ctx.beginPath(); ctx.arc(head.x + ux * 3 - px * 2, head.y + uy * 3 - py * 2, 6, 0, 7); ctx.fill();
    // arms
    for (let i = 0; i < 2; i++) {
      const h = rig.hands[i];
      const elbow = outward(sh[i], h, i ? 1 : -1, 31);
      stroke(ctx, [sh[i], elbow, h], outline, 12);
      stroke(ctx, [sh[i], elbow, h], '#cf9c7a', 7.5);
      ctx.fillStyle = rig.closed?.[i] ? '#b98262' : '#e2b08d';
      ctx.beginPath(); ctx.arc(h.x, h.y, rig.closed?.[i] ? 5.5 : 6.5, 0, 7); ctx.fill();
      if (rig.active === i) {
        ctx.strokeStyle = '#e0f68a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(h.x, h.y, 11, 0, 7); ctx.stroke();
      }
    }
    return { shoulders: sh, head };
  }

  /* ------------------------------------------------------------------- boot */
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  async function start(game) {
    const lab = {
      game, time: 0, keys: new Set(), clamp, lerp, rng, asset, Prop, World, POOLS, SECTIONS,
      mouse: { x: 0, y: 0, dx: 0, dy: 0, stepDx: 0, stepDy: 0, locked: false },
      cam: { x: 0, y: -300 }, scale: 1, W: 0, H: 0, dpr: 1,
      fx: [], found: new Set(), stats: { best: 0, falls: 0, biggest: 0, start: performance.now(), done: false },
      lastStable: null, world: null, sections: []
    };

    document.title = game.title + ' · The Wall lab';
    const root = el('div', 'lab');
    const canvas = el('canvas', 'lab-canvas');
    canvas.setAttribute('aria-label', game.title + ' climbing mockup');
    const hud = el('div', 'hud', `
      <a class="hud-back" href="index.html">← Lab</a>
      <div class="hud-title"><strong>${game.title}</strong><span class="hud-section">Loading…</span></div>
      <div class="hud-stats">
        <span><b class="hud-h">0.0</b> m</span><span>best <b class="hud-best">0.0</b></span>
        <span>falls <b class="hud-falls">0</b></span><span class="hud-time">0:00</span>
      </div>`);
    const help = el('div', 'help', `<div class="help-body">${game.help}</div>
      <div class="help-keys"><kbd>R</kbd> restart · <kbd>T</kbd> tuning · <kbd>H</kbd> hide help · <kbd>⇧1</kbd>–<kbd>⇧7</kbd> skip to a section (testing)</div>`);
    const toast = el('div', 'toast'); toast.hidden = true;
    const rage = el('div', 'rage');
    const tune = el('div', 'tune'); tune.hidden = true;
    const hint = el('div', 'hint'); hint.hidden = true;
    const done = el('div', 'done'); done.hidden = true;
    const touch = el('div', 'touch');
    root.append(canvas, hud, help, toast, rage, tune, hint, done, touch);
    document.body.append(root);
    const ctx = canvas.getContext('2d');
    const $ = s => root.querySelector(s);

    // assets
    const tileIds = SECTIONS.map(s => 'tile:' + s.tile);
    await loadAssets([...(game.assets || []), ...sectionAssets(), ...tileIds, 'bg:white-mountains-dawn', 'chalk-puff', 'clay-impact-burst']);
    const patterns = new Map();
    for (const id of tileIds) patterns.set(id, ctx.createPattern(asset(id).img, 'repeat'));
    const backdrop = asset('bg:white-mountains-dawn').img;

    lab.world = await game.build(lab);
    lab.sections = game.sections;
    lab.projects = new Map((window.CONTENT?.projects || []).map(p => [p.id, p]));
    lab.projectProps = lab.world.props.filter(p => p.project);
    lab.projectTotal = new Set(lab.projectProps.map(p => p.project)).size;
    game.reset(lab);
    lab.cam.x = 0;
    const f0 = game.focus(lab); lab.cam.y = f0.y - 120;

    /* input */
    const pressed = new Set();
    lab.down = code => lab.keys.has(code);
    lab.tapped = code => pressed.has(code);
    addEventListener('keydown', e => {
      if (e.target.closest?.('.tune')) return;
      if (e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
        const i = +e.code.slice(5) - 1;
        if (i < lab.sections.length) { game.teleport(lab, i); lab.lastStable = null; flash('Skipped to ' + lab.sections[i].name + ' (testing)'); }
        e.preventDefault(); return;
      }
      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) { restart(); return; }
      if (e.code === 'KeyT') { tune.hidden = !tune.hidden; return; }
      if (e.code === 'KeyH') { help.hidden = !help.hidden; return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) pressed.add(e.code);
      lab.keys.add(e.code);
    });
    addEventListener('keyup', e => lab.keys.delete(e.code));
    addEventListener('blur', () => lab.keys.clear());
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') {
        if (game.pointerLock && !lab.mouse.locked && canvas.requestPointerLock) {
          try { const r = canvas.requestPointerLock({ unadjustedMovement: true }); r?.catch?.(() => canvas.requestPointerLock()); } catch { canvas.requestPointerLock(); }
        }
        lab.keys.add('Mouse' + e.button); pressed.add('Mouse' + e.button);
      } else {
        canvas.setPointerCapture(e.pointerId);
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (game.touchHold) { lab.keys.add('Touch'); pressed.add('Touch'); }
      }
      lab.mouse.x = e.clientX; lab.mouse.y = e.clientY;
    });
    const touches = new Map();
    addEventListener('pointerup', e => {
      if (e.pointerType === 'mouse') lab.keys.delete('Mouse' + e.button);
      else { touches.delete(e.pointerId); if (!touches.size) lab.keys.delete('Touch'); }
    });
    addEventListener('pointercancel', e => { touches.delete(e.pointerId); if (!touches.size) lab.keys.delete('Touch'); });
    addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        lab.mouse.dx += e.movementX; lab.mouse.dy += e.movementY;
        lab.mouse.x = e.clientX; lab.mouse.y = e.clientY;
      } else if (touches.has(e.pointerId)) {
        const t = touches.get(e.pointerId);
        lab.mouse.dx += (e.clientX - t.x) * 1.4; lab.mouse.dy += (e.clientY - t.y) * 1.4;
        t.x = e.clientX; t.y = e.clientY;
        lab.mouse.x = e.clientX; lab.mouse.y = e.clientY;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      lab.mouse.locked = document.pointerLockElement === canvas;
      updateHint();
    });
    function updateHint() {
      hint.hidden = !game.pointerLock || lab.mouse.locked || matchMedia('(pointer: coarse)').matches;
      hint.textContent = 'Click the wall to capture the mouse · Esc releases it';
    }
    updateHint();
    // Help folds away after a while; H brings it back.
    setTimeout(() => { help.hidden = true; }, 14000);
    for (const b of game.touch || []) {
      const button = el('button', 'touch-btn ' + (b.side || ''), b.label);
      button.type = 'button';
      button.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); button.setPointerCapture(e.pointerId); lab.keys.add(b.code); pressed.add(b.code); });
      const up = () => lab.keys.delete(b.code);
      button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up); button.addEventListener('lostpointercapture', up);
      touch.append(button);
    }
    lab.worldPointer = () => ({ x: (lab.mouse.x - lab.W / 2) / lab.scale + lab.cam.x, y: (lab.mouse.y - lab.H / 2) / lab.scale + lab.cam.y });

    /* tuning panel */
    function buildTune() {
      const t = game.tune || {};
      tune.replaceChildren(el('div', 'tune-head', '<strong>Tuning</strong><span>live · not saved</span>'));
      for (const [key, spec] of Object.entries(t)) {
        const row = el('label', 'tune-row');
        const name = el('span', '', spec.label || key);
        const input = el('input');
        input.type = 'range'; input.min = spec.min; input.max = spec.max; input.step = spec.step || (spec.max - spec.min) / 100; input.value = spec.value;
        const out = el('output', '', String(spec.value));
        input.addEventListener('input', () => { spec.value = +input.value; out.textContent = (+input.value).toFixed(spec.step < 1 ? 2 : 0); });
        row.append(name, input, out);
        tune.append(row);
      }
      const reset = el('button', 'tune-reset', 'Defaults');
      reset.type = 'button';
      reset.addEventListener('click', () => { for (const s of Object.values(t)) s.value = s.def; buildTune(); });
      tune.append(reset);
    }
    for (const s of Object.values(game.tune || {})) s.def = s.value;
    buildTune();
    lab.t = key => game.tune[key].value;

    /* feedback */
    let toastTimer = 0;
    function reveal(prop) {
      const p = lab.projects.get(prop.project);
      lab.found.add(prop.project);
      if (!p) return;
      const shot = p.shots?.find(s => s.kind === 'logo');
      toast.innerHTML = `${shot ? `<img src="../${shot.src}" alt="">` : ''}<div><span class="toast-kicker">Project found · ${lab.found.size}/${lab.projectTotal}</span>
        <strong>${p.title}</strong><p>${p.one || ''}</p><a href="../index.html#p-${p.id}" target="_blank" rel="noopener">View project ↗</a></div>`;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 5200);
    }
    function flash(text, cls = '') {
      const n = el('div', 'rage-line ' + cls, text);
      rage.append(n);
      setTimeout(() => n.remove(), 2200);
    }
    lab.flash = flash;
    lab.puff = (x, y, big = false) => lab.fx.push({ id: big ? 'clay-impact-burst' : 'chalk-puff', x, y, t: 0, life: big ? .45 : .5, s: big ? .5 : 1 });

    // Games call this every step with the climber's height and whether they are resting/holding.
    lab.report = (y, stable) => {
      const h = -y;
      if (h > lab.stats.best) lab.stats.best = h;
      if (!stable) return;
      if (lab.lastStable != null && h < lab.lastStable - 160) {
        const lost = (lab.lastStable - h) * METERS_PER_UNIT;
        lab.stats.falls++;
        lab.stats.biggest = Math.max(lab.stats.biggest, lost);
        flash('−' + lost.toFixed(1) + ' m', lost > 8 ? 'big' : '');
      }
      lab.lastStable = h;
    };
    lab.finish = () => {
      if (lab.stats.done) return;
      lab.stats.done = true;
      const t = (performance.now() - lab.stats.start) / 1000;
      done.innerHTML = `<div><span class="toast-kicker">Topped out</span><h2>${game.title}</h2>
        <p>${fmtTime(t)} · ${lab.stats.falls} falls · biggest fall ${lab.stats.biggest.toFixed(1)} m · ${lab.found.size}/${lab.projectTotal} projects</p>
        <button type="button">Climb again</button> <a href="index.html">Back to the lab</a></div>`;
      done.hidden = false;
      done.querySelector('button').addEventListener('click', restart);
    };
    function restart() {
      game.reset(lab);
      lab.lastStable = null;
      lab.found.clear();
      Object.assign(lab.stats, { best: 0, falls: 0, biggest: 0, start: performance.now(), done: false });
      done.hidden = true;
      toast.hidden = true;
    }

    /* sizing */
    function resize() {
      lab.dpr = Math.min(2, devicePixelRatio || 1);
      lab.W = innerWidth; lab.H = innerHeight;
      canvas.width = Math.round(lab.W * lab.dpr); canvas.height = Math.round(lab.H * lab.dpr);
      const view = game.view;
      lab.scale = Math.min(lab.H / view.h, lab.W / view.w);
    }
    addEventListener('resize', resize);
    resize();

    /* loop */
    const STEP = 1 / 120;
    let acc = 0, last = performance.now();
    function frame(now) {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      simulate(dt);
      requestAnimationFrame(frame);
    }
    // Test hook: run the simulation for `seconds` in 1/60 s frames without waiting on the display.
    lab.advance = seconds => { for (let t = 0; t < seconds; t += 1 / 60) simulate(1 / 60); };
    function simulate(dt) {
      acc += dt;
      let n = Math.min(6, Math.floor(acc / STEP));
      if (n) {
        lab.mouse.stepDx = lab.mouse.dx / n / lab.scale;
        lab.mouse.stepDy = lab.mouse.dy / n / lab.scale;
        lab.mouse.dx = lab.mouse.dy = 0;
      }
      for (let i = 0; i < n; i++) {
        lab.world.update(lab.time);
        game.step(lab, STEP);
        lab.time += STEP;
        if (i === 0) pressed.clear();
      }
      acc -= n * STEP;
      if (acc > STEP * 6) acc = 0;
      camera(dt);
      checkProjects();
      render(dt);
      updateHud();
    }

    function camera(dt) {
      const f = game.focus(lab);
      if (game.screens) {
        const { h } = game.screens;
        const idx = Math.floor(-f.y / h);
        lab.cam.x = 0;
        lab.cam.y = -(idx + .5) * h;
      } else {
        const k = 1 - Math.exp(-dt * 5);
        lab.cam.x = 0;
        lab.cam.y += (f.y - 60 - lab.cam.y) * k;
      }
    }

    function checkProjects() {
      const f = game.focus(lab);
      for (const p of lab.projectProps) {
        if (lab.found.has(p.project)) continue;
        if (Math.hypot(p.x - f.x, p.y - f.y) < p.r + 70) reveal(p);
      }
    }

    function sectionAt(y) {
      let cur = lab.sections[0];
      for (const s of lab.sections) if (y <= s.y0) cur = s;
      return cur;
    }

    function render(dt) {
      const { W, H, dpr, scale, cam } = lab;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // backdrop beyond the wall, slow parallax
      const bw = backdrop.width, bh = backdrop.height;
      const cover = Math.max(W / bw, H / bh) * 1.25;
      const by = (H - bh * cover) / 2 + clamp(-cam.y * .02, -60, 160) - 60;
      ctx.drawImage(backdrop, (W - bw * cover) / 2, by, bw * cover, bh * cover);
      ctx.fillStyle = 'rgba(14,16,15,.55)'; ctx.fillRect(0, 0, W, H);

      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (W / 2 - cam.x * scale), dpr * (H / 2 - cam.y * scale));
      const vy0 = cam.y - H / 2 / scale - 10, vy1 = cam.y + H / 2 / scale + 10;
      const { left, right } = lab.world;
      // wall panels
      for (const s of lab.sections) {
        const y0 = Math.max(s.y1, vy0), y1 = Math.min(s.y0, vy1, 0);
        if (y1 <= y0) continue;
        const pat = patterns.get('tile:' + s.tile);
        pat.setTransform(new DOMMatrix().scale(300 / 512));
        ctx.fillStyle = pat;
        ctx.fillRect(left, y0, right - left, y1 - y0);
        ctx.fillStyle = 'rgba(30,24,20,.16)'; ctx.fillRect(left, y0, right - left, y1 - y0);
        if (s.y0 < 0 && s.y0 > vy0 && s.y0 < vy1) {
          ctx.fillStyle = '#2a211b'; ctx.fillRect(left, s.y0 - 3, right - left, 6);
        }
        // painted section name
        const ty = s.y0 - 70;
        if (ty > vy0 - 100 && ty < vy1 + 100 && s.index > 0) {
          ctx.save();
          ctx.font = '800 92px "Barlow Condensed", Impact, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(255,248,226,.13)';
          ctx.fillText(String(s.index).padStart(2, '0') + ' · ' + s.name.toUpperCase(), (left + right) / 2, ty);
          ctx.restore();
        }
      }
      // edge shading
      const g1 = ctx.createLinearGradient(left, 0, left + 70, 0);
      g1.addColorStop(0, 'rgba(0,0,0,.45)'); g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1; ctx.fillRect(left, vy0, 70, vy1 - vy0);
      const g2 = ctx.createLinearGradient(right, 0, right - 70, 0);
      g2.addColorStop(0, 'rgba(0,0,0,.45)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2; ctx.fillRect(right - 70, vy0, 70, vy1 - vy0);
      ctx.fillStyle = '#1d1a17'; ctx.fillRect(left - 14, vy0, 14, vy1 - vy0); ctx.fillRect(right, vy0, 14, vy1 - vy0);
      // crash mat
      if (vy1 > -20) {
        ctx.fillStyle = '#353d39'; ctx.fillRect(left - 14, 0, right - left + 28, 60);
        ctx.fillStyle = '#74776a'; ctx.fillRect(left - 14, 0, right - left + 28, 3);
        ctx.fillStyle = '#232a27';
        for (let x = left + 120; x < right; x += 220) ctx.fillRect(x, 4, 3, 56);
      }
      game.renderBack?.(ctx, lab);
      for (const p of lab.world.props) if (p.layer === 0 && p.y + p.r > vy0 && p.y - p.r < vy1) p.draw(ctx);
      game.render(ctx, lab);
      for (const p of lab.world.props) if (p.layer === 1 && p.y + p.r > vy0 && p.y - p.r < vy1) p.draw(ctx);
      // effects
      for (let i = lab.fx.length - 1; i >= 0; i--) {
        const f = lab.fx[i];
        f.t += dt;
        if (f.t > f.life) { lab.fx.splice(i, 1); continue; }
        const a = asset(f.id), k = f.t / f.life;
        const s = f.s * (.7 + k * .6);
        ctx.globalAlpha = 1 - k;
        ctx.drawImage(a.img, f.x - a.worldSize[0] * s / 2, f.y - a.worldSize[1] * s / 2, a.worldSize[0] * s, a.worldSize[1] * s);
        ctx.globalAlpha = 1;
      }
      game.renderFront?.(ctx, lab);
      if (game.screens) {
        // letterbox outside the fixed screen
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const sw = game.screens.w * scale, sh = game.screens.h * scale;
        ctx.fillStyle = '#0f110f';
        ctx.fillRect(0, 0, (W - sw) / 2, H); ctx.fillRect(W - (W - sw) / 2, 0, (W - sw) / 2, H);
        ctx.fillRect(0, 0, W, (H - sh) / 2); ctx.fillRect(0, H - (H - sh) / 2, W, (H - sh) / 2);
      }
    }

    function fmtTime(t) {
      const m = Math.floor(t / 60), s = Math.floor(t % 60);
      return m + ':' + String(s).padStart(2, '0');
    }
    let lastSection = null;
    function updateHud() {
      const f = game.focus(lab);
      $('.hud-h').textContent = Math.max(0, -f.y * METERS_PER_UNIT).toFixed(1);
      $('.hud-best').textContent = (lab.stats.best * METERS_PER_UNIT).toFixed(1);
      $('.hud-falls').textContent = lab.stats.falls;
      if (!lab.stats.done) $('.hud-time').textContent = fmtTime((performance.now() - lab.stats.start) / 1000);
      const s = sectionAt(f.y);
      if (s !== lastSection) { $('.hud-section').textContent = String(s.index).padStart(2, '0') + ' · ' + s.name; lastSection = s; }
    }

    window.__lab = lab;   // handy for console poking while tuning
    requestAnimationFrame(frame);
    return lab;
  }

  // Assign y ranges to the sections given each section's height. Returns the array with y0 (bottom) and y1 (top).
  function layoutSections(heights) {
    let y = 0;
    return SECTIONS.map((s, index) => {
      const h = heights[index] ?? heights[heights.length - 1];
      const out = { ...s, index, y0: y, y1: y - h };
      y -= h;
      return out;
    });
  }

  window.Lab = { start, rng, clamp, lerp, asset, loadAssets, Prop, World, SECTIONS, POOLS, layoutSections, drawClimber, bend, stroke, field, METERS_PER_UNIT };
})();
