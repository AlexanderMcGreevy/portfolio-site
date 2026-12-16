// The Reel: absurd little cartoons that barge across the screen between rolls, like the ones on an old bowling
// alley's TVs, but worse. Drawn live on a 2D canvas (no assets) with a paper cut-out of the head pasted in.
//   const reel = createReel({ cue: kind => ... });  reel.setHead(canvas);  reel.play('strike');  reel.update(dt) each frame
import { familySplit } from './family-split.js';
import { hallwayMiss } from './hallway-miss.js';
import { lastCall } from './last-call.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (u, a, b) => clamp((u - a) / (b - a)); // where u is inside [a, b], 0..1
const eOut = t => 1 - (1 - t) ** 3, eIn = t => t * t * t, eIO = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const back = t => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const C = { ink: '#140c1c', paper: '#fff8ec', red: '#e8344e', pink: '#ff3fa4', cyan: '#3fe0ff', yellow: '#ffd23f', orange: '#ff8a2e', green: '#5fe08a', purple: '#8b5cff', blue: '#3a7bff', gold: '#e9c46a' };
const RAINBOW = [C.pink, C.yellow, C.cyan, C.green, C.orange, C.purple];

// ---------------------------------------------------------------- drawing kit
// a classic pin, base at (0,0), h tall, pointing up
function pinPath(g, h) {
  g.beginPath(); g.moveTo(-0.12 * h, 0);
  g.bezierCurveTo(-0.23 * h, -0.18 * h, -0.23 * h, -0.43 * h, -0.12 * h, -0.58 * h);
  g.bezierCurveTo(-0.06 * h, -0.66 * h, -0.06 * h, -0.7 * h, -0.085 * h, -0.76 * h);
  g.bezierCurveTo(-0.14 * h, -0.86 * h, -0.09 * h, -1.0 * h, 0, -1.0 * h);
  g.bezierCurveTo(0.09 * h, -1.0 * h, 0.14 * h, -0.86 * h, 0.085 * h, -0.76 * h);
  g.bezierCurveTo(0.06 * h, -0.7 * h, 0.06 * h, -0.66 * h, 0.12 * h, -0.58 * h);
  g.bezierCurveTo(0.23 * h, -0.43 * h, 0.23 * h, -0.18 * h, 0.12 * h, 0);
  g.closePath();
}
function eyes(g, x, y, r, look = 0, mode = 'open') {
  for (const s of [-1, 1]) {
    const ex = x + s * r * 1.15;
    if (mode === 'closed') { g.beginPath(); g.arc(ex, y + r * 0.2, r * 0.75, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); continue; }
    if (mode === 'x') { g.beginPath(); g.moveTo(ex - r * .6, y - r * .6); g.lineTo(ex + r * .6, y + r * .6); g.moveTo(ex + r * .6, y - r * .6); g.lineTo(ex - r * .6, y + r * .6); g.stroke(); continue; }
    const k = mode === 'wide' ? 1.35 : 1;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, y, r * k, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = C.ink; g.beginPath(); g.arc(ex + Math.cos(look) * r * 0.45 * k, y + Math.sin(look) * r * 0.45 * k, r * 0.48 * k, 0, TAU); g.fill();
  }
}
function mouth(g, x, y, w, kind) {
  g.beginPath();
  if (kind === 'smile') g.arc(x, y - w * 0.4, w * 0.8, 0.2 * Math.PI, 0.8 * Math.PI);
  else if (kind === 'frown') g.arc(x, y + w * 0.7, w * 0.7, 1.2 * Math.PI, 1.8 * Math.PI);
  else if (kind === 'o' || kind === 'scream' || kind === 'laugh') {
    g.save(); g.fillStyle = kind === 'laugh' ? '#7a1424' : C.ink; g.beginPath();
    if (kind === 'laugh') g.arc(x, y - w * 0.1, w * 0.75, 0, Math.PI); else g.ellipse(x, y, w * (kind === 'scream' ? 0.45 : 0.3), w * (kind === 'scream' ? 0.75 : 0.35), 0, 0, TAU);
    g.closePath(); g.fill(); g.restore(); return;
  } else { g.moveTo(x - w * 0.5, y); g.lineTo(x + w * 0.5, y); }
  g.stroke();
}
// a pin with optional face, limbs, halo, wings. o: rot sx sy look face mouth legs arms halo wings tint lift
function pin(g, x, y, h, o = {}) {
  const lw = Math.max(1.6, h * 0.03);
  g.save(); g.translate(x, y); g.rotate(o.rot || 0); g.scale(o.sx || 1, o.sy || 1);
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = lw;
  if (o.legs != null) { // little legs and big shoes; the body stands on them
    const L = h * 0.24, p = o.legs;
    for (const s of [-1, 1]) {
      // the hip is at (±0.05h, -L); a is the leg's swing from straight down (or how far into the splits)
      const a = o.split != null ? s * o.split * 1.5 : Math.sin(p + (s > 0 ? Math.PI : 0)) * 0.55, fx = s * h * 0.05 + Math.sin(a) * L, fy = Math.cos(a) * L - L;
      g.lineWidth = lw * 1.5; g.beginPath(); g.moveTo(s * h * 0.05, -L); g.lineTo(fx, fy); g.stroke();
      g.fillStyle = C.ink; g.beginPath(); g.ellipse(fx + s * h * 0.035, fy, h * 0.06, h * 0.03, 0, 0, TAU); g.fill();
    }
    g.translate(0, -L); g.lineWidth = lw;
  }
  if (o.wings) for (const s of [-1, 1]) {
    g.save(); g.translate(s * h * 0.12, -h * 0.55); g.rotate(s * (0.5 + Math.sin(o.wings) * 0.5)); g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(s * h * 0.14, 0, h * 0.16, h * 0.07, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(s * h * 0.1, h * 0.05, h * 0.1, h * 0.045, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
  }
  if (o.arms) for (const [i, s] of [-1, 1].entries()) { // arms: [angleL, angleR] from straight down, white gloves
    const a = o.arms[i], L = h * 0.26, sx = s * h * 0.17, sy = -h * 0.42, hx = sx + Math.sin(a) * L * s, hy = sy + Math.cos(a) * L;
    g.lineWidth = lw * 1.3; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + s * L * 0.3, sy + L * 0.2, hx, hy); g.stroke();
    g.lineWidth = lw; g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, hy, h * 0.045, 0, TAU); g.fill(); g.stroke();
  }
  pinPath(g, h); g.fillStyle = o.tint || C.paper; g.fill();
  g.save(); g.clip(); g.fillStyle = C.red; g.fillRect(-h, -0.655 * h, 2 * h, 0.035 * h); g.fillRect(-h, -0.605 * h, 2 * h, 0.035 * h);
  g.fillStyle = 'rgba(0,0,0,.1)'; g.beginPath(); g.ellipse(h * 0.09, -0.35 * h, h * 0.09, h * 0.3, 0, 0, TAU); g.fill(); g.restore(); // a little shading
  pinPath(g, h); g.stroke();
  if (o.face !== false) { g.lineWidth = lw * 0.8; eyes(g, 0, -0.87 * h, h * 0.034, o.look ?? 0, o.face || 'open'); if (o.mouth) mouth(g, 0, -0.79 * h, h * 0.05, o.mouth); }
  if (o.halo) { g.strokeStyle = C.yellow; g.lineWidth = lw * 1.6; g.beginPath(); g.ellipse(0, -1.1 * h, h * 0.13, h * 0.035, 0, 0, TAU); g.stroke(); }
  g.restore();
}
function star(g, x, y, r, n = 5, rot = 0, fill = C.yellow) {
  g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = C.ink; g.lineWidth = Math.max(1.5, r * 0.08); g.stroke();
}
function burst(g, x, y, r, rot, cols = [C.yellow, C.orange], n = 18, alpha = 1) {
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(rot);
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, i * TAU / n, (i + 0.5) * TAU / n); g.closePath(); g.fill(); }
  g.restore();
}
// big chunky letters that pop in one by one and wobble; u = this text's own 0..1 clock
function bigText(g, str, x, y, size, u, t, o = {}) {
  g.save(); g.font = `${o.weight || 900} ${size}px ${o.font || 'Impact, "Arial Black", sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = [...str], w = ch.map(c => g.measureText(c).width), sp = size * (o.track ?? 0.03), tot = w.reduce((a, b) => a + b, 0) + sp * (ch.length - 1);
  let cx = x - tot / 2;
  ch.forEach((c, i) => {
    const k = back(seg(u, i * (o.stagger ?? 0.04), i * (o.stagger ?? 0.04) + 0.22)), cxx = cx + w[i] / 2;
    cx += w[i] + sp; if (k <= 0.001) return;
    const dy = o.droop ? i * size * 0.04 * o.droop : Math.sin(t * 9 + i * 0.8) * size * 0.04;
    g.save(); g.translate(cxx, y + dy); g.rotate((o.droop ? 0.18 * o.droop * (i % 2 ? 1 : -0.4) : Math.sin(t * 7 + i * 1.7) * 0.06)); g.scale(k, k);
    g.lineJoin = 'round'; g.lineWidth = size * 0.16; g.strokeStyle = C.ink; g.fillStyle = C.ink; g.fillText(c, size * 0.05, size * 0.07); g.strokeText(c, 0, 0);
    const cols = o.cols || [C.yellow, C.pink]; g.fillStyle = typeof cols === 'string' ? cols : cols[(i + Math.floor(t * 6)) % cols.length]; g.fillText(c, 0, 0);
    g.restore();
  });
  g.restore();
}
function caption(g, str, x, y, size, alpha = 1, o = {}) {
  g.save(); g.globalAlpha *= alpha; g.font = `${o.italic === false ? '' : 'italic '}600 ${size}px Georgia, "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(str).width + size * 1.2;
  if (o.box !== false) { g.fillStyle = o.bg || 'rgba(20,12,28,.82)'; g.beginPath(); g.roundRect(x - w / 2, y - size * 0.95, w, size * 1.9, size * 0.4); g.fill(); }
  g.fillStyle = o.color || C.paper; g.fillText(str, x, y + size * 0.05); g.restore();
}
function cloud(g, x, y, r, col = 'rgba(255,248,236,.9)') { g.fillStyle = col; g.beginPath(); for (const [a, b, k] of [[-0.8, 0.1, 0.6], [-0.3, -0.25, 0.8], [0.35, -0.15, 0.7], [0.8, 0.12, 0.55], [0, 0.15, 0.7]]) { g.moveTo(x + a * r + k * r, y + b * r); g.arc(x + a * r, y + b * r, k * r, 0, TAU); } g.fill(); }
function speedLines(g, x, y, len, h, n = 4, alpha = 0.7) { g.save(); g.globalAlpha *= alpha; g.strokeStyle = C.paper; g.lineCap = 'round'; for (let i = 0; i < n; i++) { g.lineWidth = Math.max(2, h * 0.04); const yy = y + (i - (n - 1) / 2) * h * 0.28, l = len * (0.6 + 0.4 * Math.sin(i * 2.3)); g.beginPath(); g.moveTo(x, yy); g.lineTo(x - l, yy); g.stroke(); } g.restore(); }

// ---------------------------------------------------------------- the reel
export function createReel({ cue = () => {}, z = 0 } = {}) {
  const cv = document.createElement('canvas');
  cv.id = 'reel'; cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: String(z) });
  const first = document.body.querySelector('canvas'); first ? first.after(cv) : document.body.prepend(cv);
  const g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, cur = null, queue = [], head = null, dirty = false, last = {};
  const resize = () => { dpr = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); };
  addEventListener('resize', resize); resize();

  // the head, as a paper cut-out: an ink line, a white border, then the photo
  function face(x, y, d, rot = 0, o = {}) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(o.flip ? -d : d, d * (o.sy || 1));
    if (head) g.drawImage(head, -0.5, -0.5 * head.height / head.width, 1, head.height / head.width);
    else { g.fillStyle = '#e8e2d6'; g.beginPath(); g.arc(0, 0, 0.45, 0, TAU); g.fill(); g.lineWidth = 0.03; g.strokeStyle = C.ink; g.stroke(); }
    g.restore();
  }
  function setHead(src) {
    if (!src) return;
    const b = Math.round(src.width * 0.035), c = document.createElement('canvas'); c.width = src.width + b * 4; c.height = src.height + b * 4;
    const x = c.getContext('2d'), sil = document.createElement('canvas'); sil.width = c.width; sil.height = c.height; const s = sil.getContext('2d');
    const ring = (col, r) => { s.clearRect(0, 0, sil.width, sil.height); for (let i = 0; i < 16; i++) { const a = i * TAU / 16; s.drawImage(src, b * 2 + Math.cos(a) * r, b * 2 + Math.sin(a) * r); } s.globalCompositeOperation = 'source-in'; s.fillStyle = col; s.fillRect(0, 0, sil.width, sil.height); s.globalCompositeOperation = 'source-over'; x.drawImage(sil, 0, 0); };
    ring(C.ink, b * 1.9); ring('#fffdf6', b * 1.2); x.drawImage(src, b * 2, b * 2);
    head = c;
  }

  // ---------------------------------------------------------------- the shows
  // each: d (seconds), wipe (a colour swipe on the way in), cues [[seconds, sound]], init(st) and draw(st, u, t)
  // ground line and a pin height that suit the screen
  const tall = () => W < H * 0.8, GL = () => H * (tall() ? 0.64 : 0.8), PH = () => clamp(Math.min(H * 0.2, W * (tall() ? 0.21 : 0.13)), 56, 150);
  function short(scene) {
    return { ...scene, draw(st, u, t) { scene.draw(g, W, H, t); } };
  }
  const S = {
    familySplit: short(familySplit),
    hallwayMiss: short(hallwayMiss),
    // STRIKE: the head mows down a row of ten pins, which leave the screen in various directions
    mow: { d: 3.0, wipe: true, cues: [[0.25, 'whoosh'], [0.55, 'slide'], [1.0, 'boing']],
      init(st) { st.p = Array.from({ length: 10 }, (_, i) => ({ x: 0.2 + i * 0.075, hit: -1, vx: 0, vy: 0, w: 0 })); st.cols = RAINBOW.slice().sort(() => Math.random() - 0.5); },
      draw(st, u, t) {
        const L = GL(), P = PH(), D = P * 1.35, hx = lerp(-D, W + D, seg(u, 0.12, 0.72));
        for (const p of st.p) {
          const px = p.x * W;
          if (p.hit < 0 && hx > px - D * 0.35) { p.hit = t; p.vx = 300 + Math.random() * 700; p.vy = -(900 + Math.random() * 700); p.w = (Math.random() - 0.3) * 16; if (Math.random() < 0.35) cue('pop'); }
          if (p.hit < 0) { pin(g, px, L, P, { rot: Math.sin(t * 20 + px) * 0.04 * seg(hx, px - W * 0.4, px), look: Math.PI, face: hx > px - W * 0.25 ? 'wide' : 'open', mouth: hx > px - W * 0.25 ? 'o' : null }); continue; }
          const tt = t - p.hit, x = px + p.vx * tt, y = L + p.vy * tt + 1400 * tt * tt;
          if (tt < 0.18) star(g, px, L - P * 0.6, P * 0.35 * (1 - tt / 0.18) + 4, 6, tt * 6, C.paper);
          pin(g, x, y, P, { rot: p.w * tt, face: 'x', mouth: 'scream' });
        }
        speedLines(g, hx - D * 0.55, L - D * 0.45, D * 1.1, D, 4, 0.8); face(hx, L - D * 0.48, D, hx / (D * 0.5));
        if (u > 0.42) { const k = seg(u, 0.42, 1); burst(g, W / 2, H * 0.36, Math.min(W, H) * 0.42 * eOut(seg(u, 0.42, 0.6)), t * 0.8, [st.cols[0], st.cols[1]], 20, 0.55 * (1 - seg(u, 0.88, 1)));
          bigText(g, 'STRIKE!', W / 2, H * 0.36, Math.min(W * 0.16, 150), k * 1.6, t, { cols: [C.yellow, C.paper, C.pink] }); }
      } },
    // STRIKE: the pins go to pin heaven
    ascend: { d: 3.4, cues: [[0, 'harp'], [1.3, 'harp']],
      init(st) { st.p = Array.from({ length: 7 }, (_, i) => ({ x: 0.5 + (i - 3) * 0.075 + (Math.random() - 0.5) * 0.03, d: i * 0.06 + Math.random() * 0.05, s: 0.6 + Math.random() * 0.35 })); st.cap = pick(['rest in pins', 'they\'re in a better place now', 'gone to a farm upstate', 'ten tiny souls, set free']); },
      draw(st, u, t) {
        const P = PH(), a = seg(u, 0, 0.15) * (1 - seg(u, 0.85, 1));
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,240,190,.55)'); gr.addColorStop(1, 'rgba(255,240,190,0)');
        g.save(); g.globalAlpha *= a; g.fillStyle = gr; g.beginPath(); g.moveTo(W * 0.42, 0); g.lineTo(W * 0.58, 0); g.lineTo(W * 0.78, H); g.lineTo(W * 0.22, H); g.fill();
        for (let i = 0; i < 24; i++) { const sx = (i * 137.5 % 100) / 100, sy = ((i * 61.3 + t * 40) % 100) / 100; g.fillStyle = '#fff6d0'; g.fillRect(W * (0.3 + sx * 0.4), H * (1 - sy), 3, 3); }
        g.restore();
        for (const p of st.p) { const k = seg(u, p.d, p.d + 0.7), y = lerp(H + P * 1.2, -P * 0.4, eIO(k)); if (k <= 0 || k >= 1) continue;
          pin(g, W * p.x + Math.sin(t * 2 + p.x * 20) * P * 0.25, y, P * p.s, { wings: t * 22 + p.x * 9, halo: true, face: 'closed', mouth: 'smile', rot: Math.sin(t * 2.4 + p.d * 30) * 0.12 }); }
        bigText(g, 'STRIKE', W / 2, H * 0.2, Math.min(W * 0.1, 96), seg(u, 0.1, 0.6) * 1.4, t * 0.3, { font: 'Georgia, serif', weight: 700, cols: [C.gold, '#fff4c9'], stagger: 0.06, track: 0.14 });
        caption(g, st.cap, W / 2, H * 0.86, Math.min(26, W * 0.045), seg(u, 0.3, 0.42) * (1 - seg(u, 0.9, 1)));
      } },
    // STRIKE: the pin-etarium. the head is the sun now
    orbit: { d: 3.2, wipe: true, cues: [[0, 'ufo'], [1.0, 'tada']],
      init(st) { st.p = Array.from({ length: 10 }, (_, i) => ({ r: 1.25 + i * 0.16, s: 2.4 - i * 0.12, a0: i * 2.4, tint: RAINBOW[i % 6] })); },
      draw(st, u, t) {
        const cx = W / 2, cy = H * 0.5, P = PH() * 0.75, R = Math.min(W, H) * 0.62 * eOut(seg(u, 0, 0.2)) * (1 - eIn(seg(u, 0.85, 1)));
        if (R > 1) { g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
          for (let i = 12; i >= 0; i--) { const rr = ((i + (t * 1.5) % 1) / 12) * R * 1.2; g.fillStyle = i % 2 ? '#1d0f33' : '#2c1850'; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.fill(); }
          g.restore(); g.strokeStyle = C.pink; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke(); }
        const fly = eIn(seg(u, 0.72, 1)) * 6, draw = back => { for (const p of st.p) { const a = p.a0 + t * p.s, sn = Math.sin(a); if ((sn < 0) !== back) continue;
          const rr = P * p.r * (1 + fly), x = cx + Math.cos(a) * rr, y = cy + sn * rr * 0.36, sc = 0.75 + sn * 0.25;
          pin(g, x, y + P * sc * 0.5, P * sc, { rot: a * 0.6, tint: p.tint, face: 'wide', mouth: 'o', look: a }); } };
        draw(true);
        if (R > 1) { burst(g, cx, cy, P * 1.5, -t * 1.2, [C.yellow, C.orange], 16, 0.9 * seg(u, 0.05, 0.2) * (1 - seg(u, 0.85, 1))); face(cx, cy, P * 1.7 * (1 - seg(u, 0.88, 1)), Math.sin(t * 3) * 0.15); }
        draw(false);
        bigText(g, 'STRIKE!', cx, H * 0.15, Math.min(W * 0.12, 110), seg(u, 0.25, 1) * 1.5, t, { cols: [C.cyan, C.pink, C.yellow] });
      } },
    // STRIKE: conga line out of the building, led by the head on little legs
    conga: { d: 3.6, cues: [[0.1, 'conga']],
      init(st) { st.cap = pick(['THE PINS HAVE LEFT THE BUILDING', 'PIN UNION: WALKOUT', 'ALL TEN, GONE DANCING']); },
      draw(st, u, t) {
        const L = GL(), P = PH() * 0.85, gap = P * 0.42, lead = lerp(-P, W + gap * 11 + P, seg(u, 0.02, 0.98)), beat = t * 6.4;
        for (let i = 9; i >= 0; i--) { const x = lead - P * 0.9 - i * gap; if (x < -P || x > W + P) continue;
          const kick = Math.floor(beat / 4 + i * 0) % 2 === 1 && (beat % 4) > 3 ? 1 : 0;
          pin(g, x, L, P, { legs: beat * 2 + i, arms: [2.2, 2.2], rot: Math.sin(beat * Math.PI / 2 + i * 0.4) * 0.14 - kick * 0.2, mouth: 'smile', look: 0, tint: i % 2 ? C.paper : '#ffe9f3' }); }
        // the leader
        const by = Math.abs(Math.sin(beat * Math.PI / 2)) * P * 0.12;
        g.save(); g.strokeStyle = C.ink; g.lineWidth = 4; g.lineCap = 'round'; for (const s of [-1, 1]) { const a = Math.sin(beat * 2 + (s > 0 ? Math.PI : 0)) * 0.5; g.beginPath(); g.moveTo(lead + s * P * 0.12, L - P * 0.3); g.lineTo(lead + s * P * 0.12 + Math.sin(a) * P * 0.3, L); g.stroke(); g.fillStyle = C.ink; g.beginPath(); g.ellipse(lead + s * P * 0.12 + Math.sin(a) * P * 0.3 + P * 0.05, L, P * 0.07, P * 0.035, 0, 0, TAU); g.fill(); } g.restore();
        face(lead, L - P * 0.62 - by, P * 0.85, Math.sin(beat * Math.PI / 2) * 0.2);
        // maracas
        for (const s of [-1, 1]) { const mx = lead + s * P * 0.48, my = L - P * 0.85 + Math.sin(t * 30 + s) * P * 0.06; g.fillStyle = s > 0 ? C.orange : C.green; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.ellipse(mx, my, P * 0.09, P * 0.12, s * 0.5, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.moveTo(mx, my + P * 0.1); g.lineTo(mx - s * P * 0.05, my + P * 0.25); g.stroke(); }
        caption(g, st.cap, W / 2, H * 0.18, Math.min(30, W * 0.045), seg(u, 0.15, 0.25) * (1 - seg(u, 0.9, 1)), { italic: false });
      } },
    // SPARE: the last pin in the lounge.
    lastCall: { ...lastCall, fullscreen: true, draw(st, u, t) { lastCall.draw(g, st, W, H, t, pinPath, star); } },
    // SPARE: a spare tyre (get it)
    tire: { d: 3.0, cues: [[0.2, 'honk'], [1.4, 'honk'], [0.9, 'boing']],
      draw(st, u, t) {
        const L = GL(), R = PH() * 0.85, x = lerp(-R * 1.4, W + R * 1.4, (seg(u, 0.02, 0.96) + eIO(seg(u, 0.02, 0.96))) / 2), hop = Math.abs(Math.sin(u * Math.PI * 3)) * R * 0.5 * (1 - u), y = L - R - hop, rot = x / R;
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, L + 4, R * (0.9 - hop / R * 0.4), R * 0.12, 0, 0, TAU); g.fill();
        for (let i = 0; i < 5; i++) cloud(g, x - R * (1.2 + i * 0.5), L - R * 0.25 - i * 2, R * 0.25 * (1 - i * 0.15), `rgba(230,220,200,${0.5 - i * 0.09})`);
        g.save(); g.translate(x, y); g.rotate(rot);
        g.fillStyle = '#1c1820'; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
        g.strokeStyle = '#3a3440'; g.lineWidth = R * 0.08; for (let i = 0; i < 24; i++) { const a = i * TAU / 24; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); g.lineTo(Math.cos(a + 0.1) * R * 0.98, Math.sin(a + 0.1) * R * 0.98); g.stroke(); }
        g.fillStyle = '#f4efe6'; g.font = `900 ${R * 0.2}px Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        [...'SPARE • SPARE • '].forEach((c, i, a) => { g.save(); g.rotate(i * TAU / a.length); g.fillText(c, 0, -R * 0.7); g.restore(); });
        g.fillStyle = '#8a8f99'; g.beginPath(); g.arc(0, 0, R * 0.5, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 3; g.stroke(); g.restore();
        face(x, y - R * 0.05, R * 0.95, Math.sin(t * 8) * 0.15);
        bigText(g, 'SPARE!', W / 2, H * 0.24, Math.min(W * 0.13, 120), seg(u, 0.3, 1) * 1.4, t, { cols: [C.cyan, C.green, C.paper] });
        caption(g, '(get it)', W / 2, H * 0.24 + Math.min(W * 0.13, 120) * 0.75, 18, seg(u, 0.55, 0.62) * (1 - seg(u, 0.92, 1)));
      } },
    // SPARE: the last pin parachutes to safety, briefly
    parachute: { d: 3.2, cues: [[0.05, 'slidedown'], [2.05, 'splat'], [2.2, 'boing']],
      draw(st, u, t) {
        const L = GL(), P = PH(), land = 0.6, k = seg(u, 0, land), sway = Math.sin(t * 2.6) * W * 0.06 * (1 - seg(u, land - 0.1, land)), x = W / 2 + sway, y = lerp(-P * 1.6, L, eOut(k) * 0.6 + k * 0.4), squash = u > 0.64 ? 1 - 0.65 * eOut(seg(u, 0.64, 0.68)) : 1;
        if (u < 0.66) { const cw = P * 1.3, cy = y - P * 1.8; g.save(); g.translate(x, cy); g.rotate(Math.sin(t * 2.6) * 0.12 * (1 - seg(u, land - 0.1, land)));
          for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? C.paper : C.red; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, cw, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); g.closePath(); g.fill(); }
          g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, cw, Math.PI, TAU); g.stroke();
          g.lineWidth = 1.5; for (const s of [-1, -0.4, 0.4, 1]) { g.beginPath(); g.moveTo(s * cw, 0); g.lineTo(s * P * 0.12, P * 1.0); g.stroke(); } g.restore(); }
        pin(g, x, y, P, { sy: squash, sx: 1 / Math.sqrt(squash), arms: u < land ? [2.8, 2.8] : [0.6, 0.6], face: u > 0.66 ? 'x' : u > land ? 'open' : 'wide', mouth: u > 0.66 ? 'frown' : u > land ? 'smile' : 'o', look: -Math.PI / 2 });
        if (u > land + 0.01 && u < 0.66) { const hy = lerp(-P, L - P * squash - P * 0.4, eIn(seg(u, land + 0.01, 0.645))); face(x, hy, P * 0.8, t * 6); }
        if (u > 0.64) { face(x + P * 0.1, L - P * squash - P * 0.35, P * 0.8, 0.3); for (let i = 0; i < 4; i++) { const a = t * 4 + i * TAU / 4; star(g, x + Math.cos(a) * P * 0.55, L - P * 1.15 + Math.sin(a) * P * 0.12, 8, 5, t * 5); } }
        if (u > land && u < 0.64) caption(g, 'phew', x + P * 0.7, L - P * 1.2, 18, 1, { italic: false });
        bigText(g, 'SPARE.', W / 2, H * 0.2, Math.min(W * 0.12, 110), seg(u, 0.66, 1) * 1.6, t, { cols: [C.cyan, C.paper] });
      } },
    // SPARE: the janitor
    broom: { d: 3.0, cues: [[0.9, 'whoosh'], [1.1, 'slide']],
      draw(st, u, t) {
        const L = GL(), P = PH() * 0.9, jx = lerp(-P, W * 0.62, eIO(seg(u, 0, 0.5))) + (u > 0.5 ? lerp(0, W * 0.5 + P * 2, eIn(seg(u, 0.75, 1))) : 0), push = seg(u, 0.34, 0.5), vx = W * 0.5 + eIn(push) * W * 0.7;
        const sweep = Math.sin(t * 14) * 0.35;
        if (vx < W + P) pin(g, vx, L, P, { face: push > 0 ? 'wide' : 'open', mouth: push > 0 ? 'scream' : null, look: Math.PI, rot: push > 0 ? 0.35 : Math.sin(t * 30) * 0.03, arms: push > 0 ? [2.6, 2.6] : [0.3, 0.3] });
        if (push > 0 && push < 1) for (let i = 0; i < 4; i++) cloud(g, vx - P * (0.4 + i * 0.3), L - P * 0.1, P * 0.18, 'rgba(225,215,190,.7)');
        // the broom
        g.save(); g.translate(jx + P * 0.25, L - P * 0.45); g.rotate(-0.7 + sweep); g.strokeStyle = '#7a4a22'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -P * 0.2); g.lineTo(0, P * 0.75); g.stroke();
        g.fillStyle = '#d8a945'; g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-P * 0.16, P * 0.72); g.lineTo(P * 0.16, P * 0.72); g.lineTo(P * 0.26, P * 1.0); g.lineTo(-P * 0.26, P * 1.0); g.closePath(); g.fill(); g.stroke(); g.restore();
        pin(g, jx, L, P, { legs: t * 14, arms: [1.6 + sweep, 1.2 + sweep], tint: '#cfe7ff', mouth: 'smile', look: 0 });
        g.fillStyle = C.blue; g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.ellipse(jx, L - P * 1.24, P * 0.16, P * 0.06, 0, Math.PI, TAU); g.fill(); g.stroke(); // a little cap
        caption(g, 'clean-up on lane 1', W / 2, H * 0.3, Math.min(24, W * 0.045), seg(u, 0.1, 0.2) * (1 - seg(u, 0.9, 1)));
        bigText(g, 'SPARE!', W / 2, H * 0.17, Math.min(W * 0.12, 110), seg(u, 0.45, 1) * 1.5, t, { cols: [C.green, C.cyan, C.paper] });
      } },
    // GUTTER: lost at sea
    boat: { d: 3.6, cues: [[0.3, 'splash'], [2.0, 'splash']],
      init(st) { st.cap = pick(['gutter cruise, day 3', 'lost at sea', 'the gutter is lovely this time of year', 'no lane in sight']); },
      draw(st, u, t) {
        const top = H * 0.74, a = seg(u, 0, 0.1) * (1 - seg(u, 0.9, 1));
        g.save(); g.globalAlpha *= a;
        for (let k = 0; k < 3; k++) { g.fillStyle = ['#1d5fa8', '#2a7fd0', '#3c9be6'][k]; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, top + k * H * 0.06 + Math.sin(x * 0.02 + t * (2 + k) + k) * 8); g.lineTo(W, H); g.fill(); }
        const P = PH(), bx = lerp(-P * 1.5, W + P * 1.5, seg(u, 0, 1)), by = top + Math.sin(bx * 0.02 + t * 2) * 8, tilt = Math.cos(bx * 0.02 + t * 2) * 0.15;
        g.save(); g.translate(bx, by); g.rotate(tilt);
        face(0, -P * 0.45, P * 0.9, Math.sin(t * 1.5) * 0.2);
        g.strokeStyle = '#6b4320'; g.lineWidth = 5; g.lineCap = 'round'; const oa = Math.sin(t * 4) * 0.6; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * P * 0.25, -P * 0.1); g.lineTo(s * P * (0.25 + Math.cos(oa) * 0.6), P * 0.15 + Math.sin(oa) * P * 0.2); g.stroke(); }
        g.fillStyle = '#9b5b2e'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(-P * 0.75, -P * 0.12); g.lineTo(P * 0.75, -P * 0.12); g.lineTo(P * 0.5, P * 0.22); g.lineTo(-P * 0.5, P * 0.22); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = C.paper; g.font = `700 ${P * 0.12}px Georgia, serif`; g.textAlign = 'center'; g.fillText('S.S. NOGGIN', 0, P * 0.08); g.restore();
        // a seagull with opinions
        const gx = bx + Math.sin(t * 1.3) * P * 0.6 + P * 0.2, gy = by - P * 1.5 + Math.sin(t * 3) * 10, fl = Math.sin(t * 10) * 0.5;
        g.strokeStyle = C.paper; g.lineWidth = 4; g.beginPath(); g.moveTo(gx - P * 0.3, gy - fl * 20); g.quadraticCurveTo(gx - P * 0.12, gy - P * 0.12, gx, gy); g.quadraticCurveTo(gx + P * 0.12, gy - P * 0.12, gx + P * 0.3, gy - fl * 20); g.stroke();
        g.restore();
        bigText(g, 'GUTTER', W / 2, H * 0.22, Math.min(W * 0.12, 110), seg(u, 0.05, 0.8) * 1.3, t, { cols: ['#9aa6b8', '#c8d0da'], droop: seg(u, 0.4, 0.9) });
        caption(g, st.cap, W / 2, H * 0.36, Math.min(22, W * 0.04), seg(u, 0.35, 0.45) * (1 - seg(u, 0.9, 1)));
      } },
    // GUTTER: a snail, wearing the head as a shell
    snail: { d: 3.6, cues: [[0.2, 'crickets']],
      init(st) { st.mph = 0.11 + Math.random() * 0.02; },
      draw(st, u, t) {
        const L = GL(), P = PH(), x = lerp(W + P, W * 0.35, seg(u, 0, 1)), sq = 1 + Math.sin(t * 5) * 0.04, a = (1 - seg(u, 0.9, 1)) * seg(u, 0, 0.05);
        g.save(); g.globalAlpha *= a;
        const gr = g.createLinearGradient(x, 0, W, 0); gr.addColorStop(0, 'rgba(190,255,220,.5)'); gr.addColorStop(1, 'rgba(190,255,220,0)'); g.fillStyle = gr; g.fillRect(x, L - 6, W - x, 10);
        g.fillStyle = '#9fc68a'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(x - P * 0.7 * sq, L); g.quadraticCurveTo(x - P * 0.85, L - P * 0.5, x - P * 0.55, L - P * 0.55); g.lineTo(x + P * 0.8 * sq, L - P * 0.1); g.lineTo(x + P * 0.85 * sq, L); g.closePath(); g.fill(); g.stroke();
        for (const s of [0, 1]) { const ex = x - P * 0.62 - s * P * 0.12, ey = L - P * 0.95 + Math.sin(t * 3 + s) * 4; g.beginPath(); g.moveTo(x - P * 0.6, L - P * 0.5); g.lineTo(ex, ey); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, P * 0.07, 0, TAU); g.fill(); g.stroke(); g.fillStyle = C.ink; g.beginPath(); g.arc(ex - P * 0.025, ey, P * 0.03, 0, TAU); g.fill(); }
        face(x + P * 0.1, L - P * 0.55, P * 0.95, -0.25 + Math.sin(t * 5) * 0.03);
        g.restore();
        caption(g, `gutter speed: ${(st.mph * (1 - u * 0.6)).toFixed(3)} mph`, W / 2, H * 0.3, Math.min(22, W * 0.04), seg(u, 0.1, 0.2) * (1 - seg(u, 0.9, 1)), { italic: false });
        bigText(g, 'GUTTER', W / 2, H * 0.18, Math.min(W * 0.1, 90), seg(u, 0, 0.6) * 1.3, t * 0.4, { cols: ['#8fa08a', '#c9d8c0'], droop: 0.6 });
      } },
    // GUTTER: the pins, laughing
    laugh: { d: 2.8, cues: [[0.1, 'laugh'], [0.8, 'laugh'], [1.5, 'laugh']],
      init(st) { st.ha = Array.from({ length: 14 }, (_, i) => ({ x: 0.1 + Math.random() * 0.8, y: 0.15 + Math.random() * 0.4, t: 0.05 + i * 0.055, c: RAINBOW[i % 6], w: pick(['HA', 'HA!', 'HAHA', 'hee', 'HA HA']) })); },
      draw(st, u, t) {
        const L = GL(), P = PH(), a = seg(u, 0, 0.06) * (1 - seg(u, 0.9, 1)); g.save(); g.globalAlpha *= a;
        for (let i = 0; i < 6; i++) { const x = W * (0.16 + i * 0.136), rofl = i === 4 && u > 0.35, k = seg(u, 0.35, 0.5);
          if (rofl) pin(g, x + k * P * 0.6, L - P * 0.18 * k, P, { rot: -Math.PI / 2 * eOut(k) + Math.sin(t * 30) * 0.08, face: 'closed', mouth: 'laugh' });
          else pin(g, x, L, P, { rot: Math.sin(t * 34 + i) * 0.07, sy: 1 + Math.sin(t * 28 + i * 2) * 0.04, face: 'closed', mouth: 'laugh', arms: [2.2 + Math.sin(t * 20 + i) * 0.4, i % 2 ? 0.4 : 2.4] }); }
        for (const h of st.ha) { const k = seg(u, h.t, h.t + 0.25); if (k <= 0 || k >= 1) continue; g.save(); g.globalAlpha *= 1 - k; g.font = `900 ${28 + 20 * k}px Impact, sans-serif`; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = C.ink; g.fillStyle = h.c; const y = H * h.y - k * 40; g.strokeText(h.w, W * h.x, y); g.fillText(h.w, W * h.x, y); g.restore(); }
        g.restore();
      } },
    // SPLIT: a banana split. you're welcome
    banana: { d: 3.2, cues: [[0.2, 'whoosh'], [1.05, 'boing']],
      draw(st, u, t) {
        const P = PH(), cx = W / 2, by = lerp(H + P, H * 0.68, back(seg(u, 0, 0.22))) + (1 - seg(u, 0.88, 1)) * 0 + eIn(seg(u, 0.88, 1)) * H * 0.6, bw = Math.min(W * 0.7, P * 5);
        // the dish
        g.fillStyle = 'rgba(200,230,255,.55)'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.ellipse(cx, by, bw / 2, P * 0.32, 0, 0, Math.PI); g.lineTo(cx - bw / 2, by); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(cx, by, bw / 2, P * 0.1, 0, 0, TAU); g.stroke();
        // banana halves
        for (const s of [-1, 1]) { g.fillStyle = C.yellow; g.beginPath(); g.ellipse(cx + s * bw * 0.28, by - P * 0.05, bw * 0.24, P * 0.1, s * 0.12, 0, TAU); g.fill(); g.stroke(); }
        // the scoops are pins, as far apart as possible
        const sp = bw * 0.36 * eOut(seg(u, 0.15, 0.4));
        for (const [s, tint] of [[-1, '#ffd9e8'], [1, '#d9f6ff']]) pin(g, cx + s * sp, by - P * 0.08, P, { tint, face: 'wide', look: s > 0 ? Math.PI : 0, mouth: 'o', rot: Math.sin(t * 6 + s) * 0.05 });
        cloud(g, cx, by - P * 0.12, P * 0.3, '#fffdf6');
        const cy = lerp(-P, by - P * 0.5, eIn(seg(u, 0.25, 0.33))); g.fillStyle = '#d0142c'; g.beginPath(); g.arc(cx, cy, P * 0.14, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.moveTo(cx, cy - P * 0.12); g.quadraticCurveTo(cx + P * 0.1, cy - P * 0.4, cx + P * 0.25, cy - P * 0.45); g.stroke();
        bigText(g, 'SPLIT!', W / 2, H * 0.2, Math.min(W * 0.13, 120), seg(u, 0.32, 1) * 1.5, t, { cols: [C.yellow, C.pink, C.paper] });
        caption(g, 'a banana split. you\'re welcome', W / 2, H * 0.34, Math.min(20, W * 0.04), seg(u, 0.45, 0.55) * (1 - seg(u, 0.9, 1)));
      } },
    // SPLIT: a pin does the splits. it hurts
    splits: { d: 2.8, cues: [[0.4, 'slidedown'], [1.3, 'pop']],
      draw(st, u, t) {
        const L = GL(), P = PH() * 1.25, x = W / 2, k = eOut(seg(u, 0.15, 0.45)), a = seg(u, 0, 0.08) * (1 - seg(u, 0.9, 1));
        g.save(); g.globalAlpha *= a;
        // a recital spotlight, so it reads as a routine and not a pin standing around
        const cone = g.createLinearGradient(0, 0, 0, L); cone.addColorStop(0, 'rgba(255,240,200,0)'); cone.addColorStop(1, 'rgba(255,240,200,.22)');
        g.fillStyle = cone; g.beginPath(); g.moveTo(x - P * 0.15, 0); g.lineTo(x + P * 0.15, 0); g.lineTo(x + P * 0.95, L); g.lineTo(x - P * 0.95, L); g.fill();
        g.fillStyle = 'rgba(255,240,200,.3)'; g.beginPath(); g.ellipse(x, L, P * 0.95, P * 0.14, 0, 0, TAU); g.fill();
        pin(g, x, L + P * 0.24 * k * 0.95, P, { legs: 0, split: k, face: k > 0.8 ? 'wide' : 'open', mouth: k > 0.8 ? 'scream' : 'smile', arms: [2.9 - k * 0.6, 2.9 - k * 0.6], rot: Math.sin(t * 40) * 0.015 * k });
        // the moment it bottoms out
        const pop = seg(u, 0.44, 0.56); if (pop > 0 && pop < 1) star(g, x, L - P * 0.02, P * 0.28 * (1 - pop) + 6, 7, pop * 3, C.yellow);
        g.restore();
        if (u > 0.47 && u < 0.85) caption(g, 'ow', x + P * 0.45, L - P * 1.25, 22, 1, { italic: false, bg: C.paper, color: C.ink });
        bigText(g, 'SPLIT', W / 2, H * 0.2, Math.min(W * 0.13, 120), seg(u, 0.3, 1) * 1.5, t, { cols: [C.pink, C.yellow] });
      } },
    // TURKEY: three strikes. the turkey is you
    turkey: { d: 3.8, wipe: true, cues: [[0.2, 'gobble'], [1.6, 'gobble'], [0.9, 'tada']],
      init(st) { st.fw = Array.from({ length: 7 }, (_, i) => ({ x: 0.15 + Math.random() * 0.7, y: 0.12 + Math.random() * 0.3, t: 0.1 + i * 0.11, c: RAINBOW[i % 6] })); },
      draw(st, u, t) {
        for (const f of st.fw) { const k = seg(u, f.t, f.t + 0.25); if (k <= 0 || k >= 1) continue; g.save(); g.fillStyle = f.c; g.globalAlpha *= 1 - k; for (let i = 0; i < 16; i++) { const a = i * TAU / 16, r = eOut(k) * Math.min(W, H) * 0.12; g.beginPath(); g.arc(W * f.x + Math.cos(a) * r, H * f.y + Math.sin(a) * r + k * k * 30, 4, 0, TAU); g.fill(); } g.restore(); }
        const L = GL(), P = PH() * 0.95, x = lerp(-P * 2, W + P * 2, seg(u, 0, 1)), step = t * 9, bob = Math.abs(Math.sin(step)) * P * 0.05;
        // tail: a fan of pins
        g.save(); g.translate(x - P * 0.2, L - P * 0.75 - bob); for (let i = 0; i < 7; i++) { const a = -1.25 + i * (2.5 / 6) + Math.sin(t * 3) * 0.05; g.save(); g.rotate(a); pin(g, 0, 0, P * 1.05, { tint: RAINBOW[i % 6], face: false }); g.restore(); } g.restore();
        // legs
        g.strokeStyle = '#e09a2a'; g.lineWidth = 5; g.lineCap = 'round'; for (const s of [-1, 1]) { const a = Math.sin(step + (s > 0 ? Math.PI : 0)) * 0.45; g.beginPath(); g.moveTo(x + s * P * 0.12, L - P * 0.35); g.lineTo(x + s * P * 0.12 + Math.sin(a) * P * 0.3, L); g.lineTo(x + s * P * 0.12 + Math.sin(a) * P * 0.3 + P * 0.12, L); g.stroke(); }
        // body
        g.fillStyle = '#7a4a24'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.ellipse(x, L - P * 0.62 - bob, P * 0.48, P * 0.38, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#5d371a'; g.beginPath(); g.ellipse(x - P * 0.05, L - P * 0.58 - bob, P * 0.3, P * 0.2, -0.3, 0, TAU); g.fill(); g.stroke();
        // neck, head, wattle
        const hx = x + P * 0.45 + Math.sin(step) * P * 0.08, hy = L - P * 1.15 - bob;
        g.strokeStyle = '#7a4a24'; g.lineWidth = P * 0.14; g.beginPath(); g.moveTo(x + P * 0.3, L - P * 0.75 - bob); g.lineTo(hx, hy + P * 0.25); g.stroke();
        face(hx, hy, P * 0.75, Math.sin(step) * 0.15);
        g.fillStyle = C.red; g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.ellipse(hx + P * 0.12, hy + P * 0.38, P * 0.07, P * 0.14, 0.2, 0, TAU); g.fill(); g.stroke();
        bigText(g, 'TURKEY!', W / 2, H * 0.2, Math.min(W * 0.14, 130), seg(u, 0.2, 1) * 1.5, t, { cols: [C.orange, C.yellow, C.red] });
        caption(g, 'three in a row. gobble.', W / 2, H * 0.34, Math.min(22, W * 0.04), seg(u, 0.4, 0.5) * (1 - seg(u, 0.9, 1)));
      } },
    // meh: the spinning newspaper
    news: { d: 3.0, cues: [[0, 'whoosh'], [0.62, 'ding']],
      init(st, arg) { st.hl = arg?.headline || pick(['LOCAL HEAD BOWLS SELF', 'PINS: "WE BARELY FELT IT"', 'EXPERTS: THAT WAS BOWLING, TECHNICALLY', 'HEAD STILL ROLLING, SOURCES SAY', 'MARBLE MAN MISSES MOSTLY']); st.sub = arg?.sub || pick(['Witnesses describe the throw as "a choice"', 'Busts unharmed, emotionally', 'More at eleven', 'The lane has declined to comment']); },
      draw(st, u, t) {
        const k = eOut(seg(u, 0, 0.2)), out = eIn(seg(u, 0.86, 1)), sc = k * (1 - out) * Math.min(1, Math.min(W * 0.84 / 520, H * 0.7 / 360)), rot = (1 - k) * TAU * 3 - 0.06 + out * TAU;
        if (sc < 0.01) return;
        g.save(); g.translate(W / 2, H * 0.47); g.rotate(rot); g.scale(sc, sc);
        g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-252, -172, 520, 360);
        g.fillStyle = '#f2ecdc'; g.fillRect(-260, -180, 520, 360); g.strokeStyle = '#2a2420'; g.lineWidth = 2; g.strokeRect(-260, -180, 520, 360);
        g.fillStyle = '#1b1510'; g.textAlign = 'center'; g.font = '700 34px "Old English Text MT", Georgia, serif'; g.fillText('The Daily Pin', 0, -140);
        g.fillRect(-240, -126, 480, 2); g.font = '10px Georgia, serif'; g.fillText('VOL. X · LANE ONE · ONE CENT · WEATHER: INDOORS', 0, -112); g.fillRect(-240, -106, 480, 1);
        g.font = '900 34px Impact, "Arial Narrow", sans-serif'; const words = st.hl.split(' '); let line = '', y = -70, lines = [];
        for (const w of words) { if (g.measureText(line + ' ' + w).width > 460) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; } lines.push(line);
        for (const l of lines.slice(0, 2)) { g.fillText(l, 0, y); y += 38; }
        g.font = 'italic 14px Georgia, serif'; g.fillText(st.sub, 0, y - 6);
        g.fillStyle = '#cfc6b2'; g.fillRect(-240, y + 8, 170, 150 - (y + 8 - (-70 + 38)) * 0); g.save(); g.beginPath(); g.rect(-240, y + 8, 170, 170 - y); g.clip(); face(-155, y + 70, 150, 0.05); g.restore();
        g.fillStyle = '#8f8676'; for (let c = 0; c < 2; c++) for (let r = 0; r < 9; r++) g.fillRect(-55 + c * 150, y + 12 + r * 13, 135 - (r === 8 ? 50 : (r * 17) % 30), 5);
        g.restore();
      } },
    // meh: tumbleweed
    tumble: { d: 3.0, cues: [[0, 'wind'], [0.6, 'crickets']],
      draw(st, u, t) {
        const L = GL(), R = PH() * 0.62, xAt = v => lerp(-R * 2, W + R * 2, v), x = xAt(u), y = L - R - Math.abs(Math.sin(u * Math.PI * 4)) * R * 1.2, rot = x / R;
        // gusts across the lane, then a puff of dust wherever it lands
        g.save(); g.strokeStyle = 'rgba(236,214,170,.35)'; g.lineCap = 'round'; g.lineWidth = 2;
        for (let i = 0; i < 9; i++) { const yy = L - R * (0.2 + (i * 0.37 % 1) * 2.6), len = W * (0.08 + (i * 0.23 % 1) * 0.1), xx = ((i * 0.31 + t * (0.45 + (i % 3) * 0.12)) % 1.4 - 0.2) * W;
          g.beginPath(); g.moveTo(xx, yy); g.quadraticCurveTo(xx + len * 0.5, yy - 6, xx + len, yy); g.stroke(); }
        g.restore();
        for (const hit of [0.25, 0.5, 0.75]) { const k = seg(u, hit, hit + 0.14); if (k <= 0 || k >= 1) continue;
          for (let i = 0; i < 3; i++) cloud(g, xAt(hit) - R * (0.3 + i * 0.45) * (0.4 + k), L - R * 0.12 - k * R * 0.25, R * (0.22 + k * 0.2) * (1 - i * 0.2), `rgba(222,196,150,${0.55 * (1 - k)})`); }
        const sq = Math.abs(Math.sin(u * Math.PI * 4)) < 0.12 ? 0.86 : 1;
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x, L, R * 0.9, R * 0.12, 0, 0, TAU); g.fill();
        g.save(); g.translate(x, y + R * (1 - sq)); g.scale(1 / sq, sq); g.rotate(rot); g.lineCap = 'round';
        for (const [col, lw] of [['#6d5230', 3.2], ['#c39a5c', 1.8]]) { g.strokeStyle = col; g.lineWidth = lw; for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse(0, 0, R * (0.6 + (i * 37 % 10) / 25), R * (0.3 + (i * 53 % 10) / 22), i * 0.7, 0, TAU); g.stroke(); } }
        g.strokeStyle = '#8a6a3c'; g.lineWidth = 1.5; for (let i = 0; i < 10; i++) { const a = i * 2.4; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85); g.lineTo(Math.cos(a) * R * 1.05, Math.sin(a) * R * 1.05); g.stroke(); }
        g.restore();
        caption(g, '. . .', W / 2, H * 0.3, 26, seg(u, 0.2, 0.3) * (1 - seg(u, 0.85, 1)), { italic: false });
        caption(g, 'chirp', W * 0.72, H * 0.42, 15, seg(u, 0.3, 0.34) * (1 - seg(u, 0.44, 0.5)), { box: false, color: 'rgba(255,248,236,.7)' });
        caption(g, 'chirp', W * 0.28, H * 0.47, 15, seg(u, 0.52, 0.56) * (1 - seg(u, 0.66, 0.72)), { box: false, color: 'rgba(255,248,236,.7)' });
      } },
    // idle: abduction
    ufo: { d: 3.8, cues: [[0.15, 'ufo'], [1.6, 'slide']],
      draw(st, u, t) {
        const L = GL(), P = PH() * 0.8, px = lerp(-P, W * 0.55, seg(u, 0, 0.35)), ux = lerp(W + P * 2, W * 0.55, eOut(seg(u, 0.1, 0.35))) + eIn(seg(u, 0.78, 1)) * -W * 1.4, uy = H * 0.22 + Math.sin(t * 3) * 8 - eIn(seg(u, 0.78, 1)) * H * 0.2;
        const beam = seg(u, 0.36, 0.42) * (1 - seg(u, 0.72, 0.76)), lift = eIO(seg(u, 0.42, 0.72));
        if (beam > 0) { g.save(); g.globalAlpha *= beam * 0.5; const gr = g.createLinearGradient(0, uy, 0, L); gr.addColorStop(0, '#9dffb4'); gr.addColorStop(1, 'rgba(157,255,180,.1)'); g.fillStyle = gr; g.beginPath(); g.moveTo(ux - P * 0.3, uy); g.lineTo(ux + P * 0.3, uy); g.lineTo(ux + P * 0.9, L + 6); g.lineTo(ux - P * 0.9, L + 6); g.fill(); g.restore(); }
        if (u < 0.72) pin(g, u > 0.36 ? ux : px, lerp(L, uy + P * 0.4, lift), P * (1 - lift * 0.6), { legs: u < 0.35 ? t * 14 : 0, rot: lift * 6 + (u > 0.36 && u < 0.42 ? Math.sin(t * 40) * 0.1 : 0), face: u > 0.36 ? 'wide' : 'open', mouth: u > 0.36 ? 'scream' : 'smile', look: u > 0.36 ? -Math.PI / 2 : 0, arms: u > 0.36 ? [2.8, 2.8] : [0.4, 0.4] });
        g.save(); g.translate(ux, uy); g.rotate(Math.sin(t * 2) * 0.08);
        g.fillStyle = 'rgba(180,240,255,.5)'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.arc(0, -P * 0.12, P * 0.42, Math.PI, TAU); g.fill();
        face(0, -P * 0.22, P * 0.55, Math.sin(t * 4) * 0.2); g.beginPath(); g.arc(0, -P * 0.12, P * 0.42, Math.PI, TAU); g.stroke();
        g.fillStyle = '#9aa3b5'; g.beginPath(); g.ellipse(0, 0, P * 1.1, P * 0.22, 0, 0, TAU); g.fill(); g.stroke();
        for (let i = 0; i < 7; i++) { g.fillStyle = Math.floor(t * 8 + i) % 2 ? C.yellow : C.pink; g.beginPath(); g.arc((i - 3) * P * 0.28, P * 0.04, P * 0.05, 0, TAU); g.fill(); }
        g.restore();
      } },
    // idle: a pin on a unicycle juggling heads
    unicycle: { d: 3.6, cues: [[0.3, 'boing'], [1.2, 'boing'], [2.1, 'boing']],
      draw(st, u, t) {
        const L = GL(), P = PH() * 0.8, x = lerp(-P * 2, W + P * 2, seg(u, 0, 1)), wr = P * 0.32, wob = Math.sin(t * 5) * 0.12;
        g.save(); g.translate(x, L - wr); g.strokeStyle = C.ink; g.lineWidth = 3; g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, wr, 0, TAU); g.stroke();
        for (let i = 0; i < 6; i++) { const a = x / wr + i * TAU / 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * wr, Math.sin(a) * wr); g.stroke(); }
        g.rotate(wob); g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -P * 0.5); g.stroke(); pin(g, 0, -P * 0.5, P, { arms: [2.6 + Math.sin(t * 9) * 0.3, 2.6 - Math.sin(t * 9) * 0.3], mouth: 'smile', look: -Math.PI / 2 });
        for (let i = 0; i < 3; i++) { const ph = (t * 1.4 + i / 3) % 1, jx = lerp(-P * 0.35, P * 0.35, i % 2 ? ph : 1 - ph), jy = -P * 1.75 - Math.sin(ph * Math.PI) * P * 0.9; face(jx, jy, P * 0.32, t * 6 + i); }
        g.restore();
      } },
    // idle: an eyeball rolls by and stares at you
    eye: { d: 3.2, cues: [[0.5, 'pop'], [1.8, 'pop']],
      draw(st, u, t) {
        const L = GL(), R = PH() * 0.75, x = lerp(-R * 1.5, W + R * 1.5, eIO(seg(u, 0, 1))), y = L - R, blink = (Math.abs(((t * 0.8) % 1) - 0.5) < 0.04 || (u > 0.45 && u < 0.5)) ? 1 : 0;
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, L + 3, R * 0.95, R * 0.15, 0, 0, TAU); g.fill();
        g.fillStyle = '#fbf7ee'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.stroke();
        g.strokeStyle = '#e04a5a'; g.lineWidth = 1.5; for (let i = 0; i < 7; i++) { const a = i * 0.9 + x * 0.003; g.beginPath(); g.moveTo(x + Math.cos(a) * R * 0.95, y + Math.sin(a) * R * 0.95); g.quadraticCurveTo(x + Math.cos(a + 0.2) * R * 0.75, y + Math.sin(a + 0.2) * R * 0.75, x + Math.cos(a - 0.1) * R * 0.6, y + Math.sin(a - 0.1) * R * 0.6); g.stroke(); }
        // the iris is a bowling ball, finger holes and all, and it keeps looking at you
        const ix = x + R * 0.12 * Math.sin(t), iy = y + R * 0.08; g.fillStyle = '#1e2a6e'; g.beginPath(); g.arc(ix, iy, R * 0.5, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.stroke();
        g.fillStyle = '#05060c'; for (const [dx, dy] of [[-0.14, -0.12], [0.14, -0.12], [0, 0.12]]) { g.beginPath(); g.arc(ix + dx * R, iy + dy * R, R * 0.07, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(ix - R * 0.2, iy - R * 0.22, R * 0.08, 0, TAU); g.fill();
        if (blink) { g.fillStyle = '#d9b8a0'; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.strokeStyle = C.ink; g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(x - R, y); g.quadraticCurveTo(x, y + R * 0.3, x + R, y); g.stroke(); }
      } },
    // meh: the persistence of bowling. a pin melts over a branch, like a clock in a painting
    melt: { d: 3.6, cues: [[0.3, 'slidedown']],
      draw(st, u, t) {
        const P = PH() * 1.5, a = seg(u, 0, 0.1) * (1 - seg(u, 0.9, 1)), bx = W * 0.46, by = H * 0.5, k = eIO(seg(u, 0.1, 0.75));
        g.save(); g.globalAlpha *= a;
        // a desert, more or less
        const gr = g.createLinearGradient(0, H * 0.55, 0, H); gr.addColorStop(0, 'rgba(232,180,110,.0)'); gr.addColorStop(0.3, 'rgba(232,180,110,.55)'); gr.addColorStop(1, 'rgba(190,120,70,.7)'); g.fillStyle = gr; g.fillRect(0, H * 0.55, W, H * 0.45);
        g.lineCap = 'round'; for (const [col, lw] of [[C.ink, 13], ['#8a5a34', 8]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(-10, by + 40); g.quadraticCurveTo(bx * 0.6, by + 10, bx + P * 0.02, by); g.stroke();
          g.lineWidth = lw * 0.6; g.beginPath(); g.moveTo(bx * 0.55, by + 18); g.lineTo(bx * 0.45, by - 40); g.stroke(); }
        // the pin lies along the branch; past the end of it, it sags like soft cheese (drawn lying down off-screen, then
        // copied back a sliver at a time, each sliver dropped by how far past the branch it is)
        const pw = Math.ceil(P * 1.05), ph = Math.ceil(P * 0.5);
        if (!st.c || st.c.width !== pw) { st.c = document.createElement('canvas'); st.c.width = pw; st.c.height = ph; const q = st.c.getContext('2d'); pin(q, 4, ph / 2, P * 0.98, { rot: Math.PI / 2, face: 'closed', mouth: 'o' }); }
        const x0 = bx - P * 0.5, tip = bx - P * 0.02, top = by - ph * 0.82;
        for (let c = 0; c < pw; c += 2) { const x = x0 + c, over = Math.max(0, x - tip), dy = k * over * over / (P * 0.5), st2 = 1 + k * over / P * 0.9;
          g.drawImage(st.c, c, 0, 2, ph, x - over * k * 0.18, top + dy, 2.6, ph * st2); }
        for (let i = 0; i < 3; i++) { const dk = seg(u, 0.5 + i * 0.12, 0.8 + i * 0.12); if (dk <= 0 || dk >= 1) continue; const over = P * (0.5 - i * 0.1), dx = tip + over * (1 - k * 0.18), dy = top + k * over * over / (P * 0.5) + ph * 1.2 + eIn(dk) * H * 0.4; g.fillStyle = C.paper; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.ellipse(dx, dy, 6, 9 + dk * 6, 0, 0, TAU); g.fill(); g.stroke(); }
        g.restore();
        caption(g, 'the persistence of bowling', W / 2, H * 0.2, Math.min(24, W * 0.045), seg(u, 0.2, 0.3) * (1 - seg(u, 0.9, 1)));
      } },
    // idle: a cubist portrait of the head, assembled from the wrong angles, then framed
    cubist: { d: 3.8, cues: [[0.1, 'whoosh'], [1.6, 'ding']],
      init(st) { st.bits = Array.from({ length: 9 }, (_, i) => ({ c: RAINBOW[i % 6], a: Math.random() * TAU, r: 0.6 + Math.random() * 0.6, rot: (Math.random() - 0.5) * 1.2, n: 3 + (i % 3) })); st.off = [[-0.06, 0.05, -0.12], [0.04, -0.08, 0.08], [0.02, 0.1, -0.05]]; },
      draw(st, u, t) {
        const S = Math.min(W, H) * 0.42, cx = W / 2, cy = H * 0.45, a = seg(u, 0, 0.08) * (1 - seg(u, 0.9, 1)), k = eOut(seg(u, 0.05, 0.4));
        g.save(); g.globalAlpha *= a;
        for (const b of st.bits) { const d = S * (1 - k) * 2.5; g.save(); g.translate(cx + Math.cos(b.a) * (S * 0.45 * b.r + d), cy + Math.sin(b.a) * (S * 0.4 * b.r + d)); g.rotate(b.rot + t * 0.2); g.fillStyle = b.c; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath();
          for (let i = 0; i < b.n; i++) { const q = i * TAU / b.n; g.lineTo(Math.cos(q) * S * 0.16, Math.sin(q) * S * 0.16); } g.closePath(); g.fill(); g.stroke(); g.restore(); }
        // three vertical slices of the head, each a little off
        for (let i = 0; i < 3; i++) { const o = st.off[i], from = [[-W, 0], [0, -H], [W, 0]][i], x = cx + (from[0] * (1 - k)) + o[0] * S, y = cy + (from[1] * (1 - k)) + o[1] * S;
          g.save(); g.translate(x, y); g.rotate(o[2] * k);
          if (head) { const sw = head.width / 3; g.drawImage(head, i * sw, 0, sw, head.height, -S / 2 + i * S / 3, -S / 2, S / 3, S); }
          else { g.fillStyle = '#e8e2d6'; g.fillRect(-S / 2 + i * S / 3, -S / 2, S / 3, S); }
          g.restore(); }
        // the frame drops over it
        const fk = back(seg(u, 0.4, 0.55)), fy = lerp(-H, cy, fk), fw = S * 1.35, fh = S * 1.3;
        if (fk > 0) { g.strokeStyle = C.gold; g.lineWidth = S * 0.07; g.strokeRect(cx - fw / 2, fy - fh / 2, fw, fh); g.strokeStyle = '#8a6a2a'; g.lineWidth = 2; g.strokeRect(cx - fw / 2 - S * 0.035, fy - fh / 2 - S * 0.035, fw + S * 0.07, fh + S * 0.07); g.strokeRect(cx - fw / 2 + S * 0.035, fy - fh / 2 + S * 0.035, fw - S * 0.07, fh - S * 0.07); }
        g.restore();
        caption(g, 'Portrait of the Bowler as a Young Head (oil on lane)', W / 2, Math.min(H * 0.88, cy + S * 0.85), Math.min(18, W * 0.034), seg(u, 0.5, 0.6) * (1 - seg(u, 0.9, 1)));
      } },
    // game over: curtain call
    bow: { d: 5.0, cues: [[0.55, 'tada'], [1.5, 'applause'], [2.6, 'applause']],
      init(st, arg) { st.score = arg?.score ?? ''; st.roses = Array.from({ length: 7 }, (_, i) => ({ x: 0.12 + i * 0.126 + (Math.random() - 0.5) * 0.04, t: 0.36 + i * 0.035 + Math.random() * 0.03, spin: 5 + Math.random() * 5 })); },
      draw(st, u, t) {
        const P = PH() * 0.8, L = GL();
        // shut over the alley, part for the curtain call, shut again for THE END, then pull away for the end card
        const cover = eOut(seg(u, 0, 0.1)), part = eIO(seg(u, 0.12, 0.26)) * (1 - eIO(seg(u, 0.7, 0.82))), gone = eIn(seg(u, 0.93, 1));
        const cw = W * 0.5 * (cover - part * 0.8 - gone * (1 - part * 0.8)), shown = cover * (1 - gone);
        // the stage behind them: a dark backdrop, boards and one warm spotlight
        if (part > 0.01) {
          g.save(); g.globalAlpha *= Math.min(1, part * 1.5);
          const bg = g.createLinearGradient(0, 0, 0, L); bg.addColorStop(0, '#120a18'); bg.addColorStop(1, '#2a1626'); g.fillStyle = bg; g.fillRect(0, 0, W, L);
          g.fillStyle = '#5b3a24'; g.fillRect(0, L, W, H - L); g.strokeStyle = 'rgba(20,12,28,.35)'; g.lineWidth = 2;
          for (let i = 1; i < 5; i++) { const y = L + (H - L) * (i / 5) ** 1.4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
          const sp = g.createRadialGradient(W / 2, L, 0, W / 2, L, Math.min(W * 0.45, P * 4.5)); sp.addColorStop(0, 'rgba(255,236,180,.55)'); sp.addColorStop(1, 'rgba(255,236,180,0)');
          g.fillStyle = sp; g.beginPath(); g.ellipse(W / 2, L, Math.min(W * 0.45, P * 4.5), P * 0.5, 0, 0, TAU); g.fill();
          const cone = g.createLinearGradient(0, 0, 0, L); cone.addColorStop(0, 'rgba(255,240,200,.02)'); cone.addColorStop(1, 'rgba(255,240,200,.16)');
          g.fillStyle = cone; g.beginPath(); g.moveTo(W / 2 - P * 0.4, 0); g.lineTo(W / 2 + P * 0.4, 0); g.lineTo(W / 2 + Math.min(W * 0.42, P * 4.2), L); g.lineTo(W / 2 - Math.min(W * 0.42, P * 4.2), L); g.fill();
          g.restore();
        }
        // the line-up takes two bows, the head in the middle of it
        if (part > 0.3) { const n = 6, gap = Math.min(W * 0.7 / n, P * 0.8), x0 = W / 2 - gap * (n - 1) / 2;
          const bowAt = (a, i) => Math.max(0, Math.sin(clamp((u - a - i * 0.025) / 0.13) * Math.PI));
          for (let i = 0; i < n; i++) { const b = Math.max(bowAt(0.3, i), bowAt(0.5, i)) * 0.9, x = x0 + i * gap;
            // a bow reads as a dip towards us (a squash) with a lean in towards the head
            if (i === 2) { g.save(); g.translate(x, L); g.scale(1, 1 - b * 0.22); face(0, -P * 0.45, P * 0.85, Math.sin(t * 3) * 0.04, { sy: 1 - b * 0.12 }); g.restore(); }
            else pin(g, x, L, P, { rot: (i < 2 ? 0.28 : -0.28) * b, sy: 1 - b * 0.3, sx: 1 + b * 0.08, mouth: 'smile', face: b > 0.3 ? 'closed' : 'open', arms: b > 0.3 ? [0.9, 0.9] : [0.3, 0.3] }); } }
        // roses land at their feet and stay there
        for (const r of st.roses) { const k = seg(u, r.t, r.t + 0.12); if (k <= 0 || part < 0.3) continue; const x = W * r.x, y = lerp(-20, L - 4, k) - Math.sin(k * Math.PI) * H * 0.12;
          g.save(); g.translate(x, y); g.rotate(k < 1 ? k * r.spin : r.spin % TAU > Math.PI ? 1.4 : -1.4); g.strokeStyle = '#2f8a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 26); g.stroke();
          g.fillStyle = C.red; g.strokeStyle = C.ink; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill(); g.stroke(); g.restore(); }
        // the curtains, with a little sway as they move
        if (cw > 0.5) for (const s of [-1, 1]) { const x0 = s < 0 ? 0 : W - cw, gr = g.createLinearGradient(x0, 0, x0 + cw, 0); for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, i % 2 ? '#7a0f1f' : '#b0182e'); g.fillStyle = gr;
          const edge = s < 0 ? cw : W - cw, bulge = Math.sin(t * 5) * 6 * (part > 0 && part < 1 ? 1 : 0.2);
          g.beginPath(); g.moveTo(s < 0 ? 0 : W, 0); g.lineTo(edge, 0); g.quadraticCurveTo(edge + s * -bulge, H * 0.6, edge + s * 8 * part, H); g.lineTo(s < 0 ? 0 : W, H); g.closePath(); g.fill();
          g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(s < 0 ? edge - 6 : edge, 0, 6, H); }
        const vh = H * 0.09 * shown; g.fillStyle = '#5a0a16'; g.fillRect(0, 0, W, vh); g.fillStyle = C.gold; for (let i = 0; i < 24; i++) { g.beginPath(); g.arc((i + 0.5) * W / 24, vh, 6, 0, Math.PI); g.fill(); }
        // THE END, on the closed curtains
        const e = seg(u, 0.8, 0.93);
        if (e > 0 && gone < 1) { g.save(); g.globalAlpha *= 1 - gone; bigText(g, 'THE END', W / 2, H * 0.4, Math.min(W * 0.12, 110), e * 1.3, t * 0.3, { font: 'Georgia, serif', weight: 700, cols: [C.gold, '#fff1c1'], track: 0.12 });
          if (st.score !== '') caption(g, `final score: ${st.score}`, W / 2, H * 0.4 + Math.min(W * 0.12, 110) * 0.9, Math.min(24, W * 0.045), seg(u, 0.85, 0.9), { italic: false }); g.restore(); }
      } },
  };
  const POOLS = { strike: ['mow', 'ascend', 'orbit', 'conga'], spare: ['lastCall', 'lastCall', 'tire', 'parachute', 'broom'], gutter: ['boat', 'snail', 'laugh'], split: ['banana', 'splits', 'familySplit'], meh: ['news', 'tumble', 'melt'], idle: ['ufo', 'unicycle', 'eye', 'cubist'], turkey: ['turkey'], over: ['bow'] };

  // the colour swipe on the way in: three fat diagonal bands
  function wipe(e) {
    if (e <= 0 || e >= 1) return; const cols = [C.pink, C.yellow, C.cyan];
    g.save(); for (let i = 0; i < 3; i++) { const k = eIO(clamp(e * 1.4 - i * 0.12)), x = lerp(-W * 0.6, W * 1.6, k), w = W * 0.22; g.fillStyle = cols[i]; g.beginPath(); g.moveTo(x - w, H); g.lineTo(x, H); g.lineTo(x + H * 0.4, 0); g.lineTo(x + H * 0.4 - w, 0); g.fill(); } g.restore();
  }

  return {
    get busy() { return !!cur; },
    get fullscreen() { return !!cur?.show.fullscreen; },
    get canvas() { return cv; },
    setHead,
    shows: Object.keys(S),
    // play a show by pool name ('strike') or show name ('orbit'); a show already running isn't interrupted (one is queued)
    play(what, arg) {
      const pool = POOLS[what];
      // Give Last Call two tickets, including on the first spare. Skip all tickets for the last show.
      const name = !pool ? what : pool.length === 1 ? pool[0] : pick(pool.filter(n => n !== last[what]));
      if (!S[name]) return null;
      if (pool) last[what] = name;
      const item = { name, show: S[name], st: {}, t: 0, fired: 0, arg };
      if (cur) { if (queue.length < 1) queue.push(item); return name; }
      start(item); return name;
    },
    stop() { cv.style.zIndex = String(z); cur = null; queue = []; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); },
    update(dt) {
      if (!cur) { if (dirty) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); dirty = false; } return; }
      cur.t += dt; const sh = cur.show, u = cur.t / sh.d;
      while (sh.cues && cur.fired < sh.cues.length && sh.cues[cur.fired][0] <= cur.t) cue(sh.cues[cur.fired++][1]);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); dirty = true;
      // overlays ease out over their last quarter second instead of vanishing mid-pose; the shorts fade themselves
      g.globalAlpha = sh.fullscreen ? 1 : clamp((sh.d - cur.t) / 0.25);
      try { sh.draw(cur.st, Math.min(1, u), cur.t); } catch (e) { console.error(e); cur.t = sh.d; }
      g.globalAlpha = 1; if (sh.wipe) wipe(cur.t / 0.55);
      if (u >= 1) { cv.style.zIndex = String(z); cur = null; const n = queue.shift(); if (n) start(n); }
    },
  };
  function start(item) {
    if (item.show.fullscreen) cv.style.zIndex = String(z + 2);
    item.show.cues?.sort((a, b) => a[0] - b[0]);
    item.show.init?.(item.st, item.arg); cur = item;
  }
}
