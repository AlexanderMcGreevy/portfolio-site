// HEAD-INKO: a pachinko-style plinko machine where the ball is your head.
// Launch the head up the left rail (hold to set power); it rides the top arc and drops into the field: pins, windmills,
// bumpers, tulip catchers, and a start pocket under the screen that spins the reels. Three of a kind = FEVER.
// 2D physics in the board plane (x across, y up); the board is drawn at z = 0.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, Particles, sfx, toast, card, $, talker, OW, mixer } from './kit.js';
import { createMusic } from './music.js';
import * as Board from './leaderboard.js';
const music = createMusic(mixer); // the parlour loop; REACH and FEVER get their own sections

const app = createApp({ exposure: 1.0, env: 0.6, fov: 34, bg: ['#1a0f2e', '#050308'], bloom: [0.75, 0.45, 0.82] });
const { scene, camera } = app;
app.key.intensity = 1.8; app.key.position.set(0, 8, 10);

// ---------- dimensions ----------
const FW = 3.6, FH = 5.6, ARC_C = new THREE.Vector2(0, FH - 1.8), ARC_R = 1.8; // field width/height, top rail arc
const LANE = -1.52; // inner wall of the launch lane
const BR = 0.1;     // ball radius (the head is scaled so its widest point fits this)
const P2 = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// ---------- physics primitives ----------
const SEGS = [];   // static walls [ax, ay, bx, by, opts]
const PINS = [];   // [x, y]
const BUMPERS = [];
const MILLS = [];
const wall = (ax, ay, bx, by, o = {}) => { SEGS.push({ ax, ay, bx, by, ...o }); };
const poly = (pts, o) => { for (let i = 0; i < pts.length - 1; i++) wall(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o); };
// outer frame: left & right walls, the top arc, the launch lane
wall(-FW / 2, 0, -FW / 2, ARC_C.y); wall(FW / 2, 0, FW / 2, ARC_C.y); wall(LANE, 0.02, FW / 2, 0.02, { floor: true });
const arcPts = []; for (let i = 0; i <= 40; i++) { const a = Math.PI - i / 40 * Math.PI; arcPts.push([ARC_C.x + Math.cos(a) * ARC_R, ARC_C.y + Math.sin(a) * ARC_R]); }
poly(arcPts, { rail: true });
wall(LANE, 0.25, LANE, 3.55, { rail: true });
// a one-way flap over the top of the launch lane: heads go up through it, but one that falls back gets tipped into the field
const FLAP = { ax: -FW / 2, ay: 3.86, bx: LANE + 0.02, by: 3.6 };
wall(FW / 2, 2.05, FW / 2 - 0.32, 1.72, { rail: true }); wall(FW / 2, 3.05, FW / 2 - 0.28, 2.78, { rail: true }); // deflectors: no sliding down the right wall
// the centre screen, with a pointed roof so heads slide off it
const SCREEN = { x0: -0.62, x1: 0.62, y0: 2.32, y1: 3.28 };
poly([[-0.72, 3.3], [0, 3.6], [0.72, 3.3], [0.64, 2.3], [-0.64, 2.3], [-0.72, 3.3]], { frame: true });
// start pocket under the screen (pass-through cup)
const POCKET = { x: 0, y0: 1.6, y1: 1.98, hw: 0.14 };
wall(-0.2, 2.0, -0.15, 1.62, { cup: true }); wall(0.2, 2.0, 0.15, 1.62, { cup: true });
// tulips (side catchers) and bottom prize slots
const TULIPS = [{ x: -1.18, y: 0.98, open: 0 }, { x: 1.28, y: 0.98, open: 0 }];
for (const t of TULIPS) { wall(t.x - 0.22, t.y + 0.2, t.x - 0.14, t.y - 0.14, { cup: true }); wall(t.x + 0.22, t.y + 0.2, t.x + 0.14, t.y - 0.14, { cup: true }); }
const SLOTX = [LANE, -1.2, -0.5, 0.2, 0.86, 1.52, FW / 2]; // the jackpot slots on the edges are the narrow ones
const PRIZES = [{ t: 'A CROWN', v: 1000, c: '#ffd23f' }, { t: 'a nose', v: 100, c: '#7cf2c8' }, { t: 'OUT', v: 0, c: '#ff5470' }, { t: 'OUT', v: 0, c: '#ff5470' }, { t: 'a hat', v: 50, c: '#8ad3ff' }, { t: 'A CROWN', v: 1000, c: '#ffd23f' }];
for (const x of SLOTX.slice(1, -1)) wall(x, 0, x, 0.46, { divider: true });
// windmills and bumpers
for (const [x, y, w] of [[-0.98, 2.15, 3.2], [1.02, 2.15, -3.2]]) MILLS.push({ x, y, a: 0, w, len: 0.27 });
// a windmill at the very top of the arc: heads that make it all the way round get batted left or right, so a full-power
// launch doesn't always end up down the right-hand side
MILLS.push({ x: 0.05, y: ARC_C.y + ARC_R - 0.5, a: 0.4, w: -1.5, len: 0.4 });
for (const [x, y] of [[-0.55, 1.22], [0.62, 1.22], [0.05, 0.78]]) BUMPERS.push({ x, y, r: 0.1, flash: 0 });
// pins: a staggered field, kept clear of everything above (and of the lane)
const segDist = (x, y, s) => { const ex = s.bx - s.ax, ey = s.by - s.ay, l2 = ex * ex + ey * ey; let t = ((x - s.ax) * ex + (y - s.ay) * ey) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - s.ax - ex * t, y - s.ay - ey * t); };
const clear = (x, y) => {
  if (y < 0.62) return false;
  for (const s of SEGS) if (segDist(x, y, s) < 2 * BR + 0.08) return false; // always a head's width (plus some) from any wall
  if (Math.hypot(x - ARC_C.x, y - ARC_C.y) > ARC_R - 0.3 && y > ARC_C.y) return false;
  if (x > SCREEN.x0 - 0.3 && x < SCREEN.x1 + 0.3 && y > 2.05 && y < 3.85) return false;
  if (Math.abs(x) < 0.42 && y > 1.45 && y < 2.15) return false;
  for (const m of MILLS) if (Math.hypot(x - m.x, y - m.y) < m.len + 0.3) return false;
  for (const b of BUMPERS) if (Math.hypot(x - b.x, y - b.y) < b.r + 0.32) return false;
  for (const t of TULIPS) if (Math.abs(x - t.x) < 0.42 && y > t.y - 0.4 && y < t.y + 0.46) return false;
  return true;
};
for (let row = 0; row < 20; row++) { // 0.3 apart, rows 0.25: gaps of 0.24 for a 0.2 head
  const y = 0.68 + row * 0.25, off = row % 2 ? 0.15 : 0;
  for (let x = LANE + 0.2 + off; x < FW / 2; x += 0.3) if (clear(x, y)) PINS.push([x, y]);
}
// a few "gate" pins funnelling toward the start pocket
for (const [x, y] of [[-0.34, 2.02], [0.34, 2.02], [-0.5, 1.72], [0.5, 1.72]]) PINS.push([x, y]);

// ---------- the cabinet ----------
const chrome = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, metalness: 1, roughness: 0.18 });
const lacquer = new THREE.MeshStandardMaterial({ color: 0x7a0a1e, metalness: 0.3, roughness: 0.25 });
const black = new THREE.MeshStandardMaterial({ color: 0x0b0b10, metalness: 0.4, roughness: 0.4 });
function box(w, h, d, x, y, z, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; }
// playfield art
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const fieldArt = canvasTex(1024, 1600, (g, w, h) => {
  const px = (x, y) => [(x + FW / 2) / FW * w, h - y / FH * h];
  g.fillStyle = '#1a0a3a'; g.fillRect(0, 0, w, h);
  const [cx, cy] = px(0, 2.8);
  for (let i = 0; i < 36; i++) { g.fillStyle = `hsla(${(i * 10 + 260) % 360}, 85%, ${i % 2 ? 30 : 16}%, .6)`; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 1400, i / 36 * Math.PI * 2, (i + 1) / 36 * Math.PI * 2); g.fill(); }
  const rg = g.createRadialGradient(cx, cy, 30, cx, cy, 700); rg.addColorStop(0, 'rgba(255,200,120,.35)'); rg.addColorStop(1, 'rgba(26,10,58,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 160; i++) { const x = Math.random() * w, y = Math.random() * h, s = Math.random() * 3; g.fillRect(x, y, s, s); }
  // stars
  const star = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); };
  for (let i = 0; i < 24; i++) star(Math.random() * w, Math.random() * h, 10 + Math.random() * 26, `hsla(${40 + Math.random() * 30}, 100%, 60%, .8)`);
  // jackpot banners
  g.textAlign = 'center'; g.font = '900 64px Impact, "Arial Black", sans-serif';
  const [jx, jy] = px(0, 0.62); g.lineWidth = 10; g.strokeStyle = '#3a0010'; g.strokeText('★ JACKPOT ★', jx, jy); g.fillStyle = '#ffd23f'; g.fillText('★ JACKPOT ★', jx, jy);
  // lane stripes
  const [lx] = px(LANE, 0); g.fillStyle = 'rgba(255,210,63,.25)'; for (let y = 0; y < h; y += 40) g.fillRect(0, y, lx, 18);
});
const board = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), new THREE.MeshStandardMaterial({ map: fieldArt, roughness: 0.5, metalness: 0.1, emissive: 0xffffff, emissiveMap: fieldArt, emissiveIntensity: 0.07 }));
board.position.set(0, FH / 2, -0.08); board.receiveShadow = true; scene.add(board);
// cabinet body around the field
box(FW + 1.0, FH + 3.35, 0.7, 0, FH / 2 + 0.37, -0.5, lacquer);
box(FW + 0.5, 0.18, 0.5, 0, -0.09, 0.05, chrome);
box(FW + 1.1, 1.7, 1.2, 0, -1.0, 0.2, lacquer);                   // lower body / tray
box(FW + 0.4, 0.22, 0.5, 0, -0.4, 0.62, chrome);                   // ball tray lip
box(FW + 1.2, 0.12, 1.3, 0, -1.86, 0.2, black);
for (const s of [-1, 1]) { box(0.16, FH + 0.3, 0.4, s * (FW / 2 + 0.12), FH / 2, 0.02, chrome); }
// marquee
const marquee = canvasTex(1024, 360, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2a0050'); gr.addColorStop(1, '#0a0018'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 170px Impact, "Arial Black", sans-serif';
  const tg = g.createLinearGradient(0, 90, 0, 260); tg.addColorStop(0, '#fff6a0'); tg.addColorStop(0.5, '#ffb000'); tg.addColorStop(1, '#ff3d6e');
  g.lineWidth = 18; g.strokeStyle = '#1a0030'; g.strokeText('HEAD·INKO', w / 2, 170); g.fillStyle = tg; g.fillText('HEAD·INKO', w / 2, 170);
  g.font = '700 40px "Arial Black", sans-serif'; g.fillStyle = '#7cf2c8'; g.fillText('★ WIN A CROWN ★ WIN A CROWN ★', w / 2, 300);
});
const marq = new THREE.Mesh(new THREE.PlaneGeometry(FW + 0.6, (FW + 0.6) * 360 / 1024), new THREE.MeshBasicMaterial({ map: marquee, toneMapped: false }));
marq.position.set(0, FH + 0.95, -0.12); scene.add(marq);
box(FW + 1.0, 0.12, 0.6, 0, FH + 0.3, -0.1, chrome); box(FW + 1.0, 0.12, 0.6, 0, FH + 1.62, -0.1, chrome);
// side light bars (colour cycling, glow)
const bars = [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, FH + 1.6, 0.12), new THREE.MeshBasicMaterial({ color: 0xff00aa, toneMapped: false })); m.position.set(s * (FW / 2 + 0.44), FH / 2 + 0.6, 0.0); scene.add(m); return m; });
// launch dial + big button
const dial = new THREE.Group(); { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.14, 32), chrome); d.rotation.x = Math.PI / 2; dial.add(d); const k = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.05), new THREE.MeshBasicMaterial({ color: 0xff3d6e, toneMapped: false })); k.position.set(0, 0.12, 0.08); dial.add(k); dial.position.set(1.35, -0.95, 0.82); scene.add(dial); }
const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 24), new THREE.MeshBasicMaterial({ color: 0xff2040, toneMapped: false })); btn.rotation.x = Math.PI / 2; btn.position.set(-1.3, -0.95, 0.82); scene.add(btn);
// glass
const glass = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.05, metalness: 0.9, depthWrite: false }));
glass.position.set(0, FH / 2, 0.22); scene.add(glass);

// ---------- field furniture ----------
const brass = new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.25 });
{ // pins (instanced)
  const g = new THREE.CylinderGeometry(0.028, 0.028, 0.28, 10); g.rotateX(Math.PI / 2);
  const inst = new THREE.InstancedMesh(g, brass, PINS.length), o = new THREE.Object3D();
  PINS.forEach(([x, y], i) => { o.position.set(x, y, 0.06); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); }); inst.castShadow = true; scene.add(inst);
  const cap = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 10, 8), brass, PINS.length);
  PINS.forEach(([x, y], i) => { o.position.set(x, y, 0.2); o.updateMatrix(); cap.setMatrixAt(i, o.matrix); }); scene.add(cap);
}
// walls as chrome rails / colourful plastic
const plastic = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85 });
for (const s of SEGS) {
  const len = Math.hypot(s.bx - s.ax, s.by - s.ay); if (len < 0.01) continue;
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.035, 0.24), s.rail ? chrome : s.cup ? plastic(0xff3d6e) : s.divider ? plastic(0x8ad3ff) : chrome);
  m.position.set((s.ax + s.bx) / 2, (s.ay + s.by) / 2, 0.06); m.rotation.z = Math.atan2(s.by - s.ay, s.bx - s.ax); m.castShadow = true; scene.add(m);
}
{ const len = Math.hypot(FLAP.bx - FLAP.ax, FLAP.by - FLAP.ay), m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.2), new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.8, roughness: 0.3 })); m.position.set((FLAP.ax + FLAP.bx) / 2, (FLAP.ay + FLAP.by) / 2, 0.06); m.rotation.z = Math.atan2(FLAP.by - FLAP.ay, FLAP.bx - FLAP.ax); scene.add(m); }
// screen with reels
const reelCanvas = document.createElement('canvas'); reelCanvas.width = 512; reelCanvas.height = 384;
const reelTex = new THREE.CanvasTexture(reelCanvas); reelTex.colorSpace = THREE.SRGBColorSpace;
const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.x1 - SCREEN.x0, SCREEN.y1 - SCREEN.y0), new THREE.MeshBasicMaterial({ map: reelTex, color: 0xb8b8b8, toneMapped: false }));
screen.position.set(0, (SCREEN.y0 + SCREEN.y1) / 2, 0.1); scene.add(screen);
const SYMS = ['7', 'BUST', '★', 'NOSE', 'GNOME'];
const REELS = [0, 1, 2].map(i => ({ pos: i * 1.3, v: 0, stopAt: 0, target: 0, done: true }));
const R2 = { spinning: false, fever: 0, msg: 'insert head', msgT: 0, pending: 0 };
function drawSymbol(g, s, cx, cy, sz) {
  g.save(); g.translate(cx, cy); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (s === '7') { g.font = `900 ${sz}px Impact, sans-serif`; g.fillStyle = '#ff2d55'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeText('7', 0, 4); g.fillText('7', 0, 4); }
  else if (s === '★') { g.fillStyle = '#ffd23f'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? sz * 0.2 : sz * 0.45; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
  else if (s === 'BUST') { g.fillStyle = '#f4f1ea'; g.beginPath(); g.ellipse(0, -sz * 0.12, sz * 0.2, sz * 0.25, 0, 0, 7); g.fill(); g.fillRect(-sz * 0.32, sz * 0.12, sz * 0.64, sz * 0.25); g.fillStyle = '#8a7f72'; g.fillRect(-sz * 0.38, sz * 0.36, sz * 0.76, sz * 0.06); }
  else if (s === 'NOSE') { g.font = `900 ${sz * 0.42}px "Arial Black", sans-serif`; g.fillStyle = '#7cf2c8'; g.fillText('NOSE', 0, 2); }
  else { g.fillStyle = '#c23a2b'; g.beginPath(); g.moveTo(0, -sz * 0.42); g.lineTo(sz * 0.2, 0); g.lineTo(-sz * 0.2, 0); g.fill(); g.fillStyle = '#f0c8a0'; g.beginPath(); g.arc(0, sz * 0.05, sz * 0.13, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-sz * 0.12, sz * 0.1); g.lineTo(sz * 0.12, sz * 0.1); g.lineTo(0, sz * 0.38); g.fill(); }
  g.restore();
}
function drawScreen(t) {
  const g = reelCanvas.getContext('2d'), W = 512, H = 384;
  const fever = R2.fever > 0;
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, fever ? `hsl(${t * 300 % 360},80%,25%)` : '#0b1030'); bg.addColorStop(1, '#000'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 3; i++) {
    const x0 = 22 + i * 160, w = 148; const rg2 = g.createLinearGradient(0, 70, 0, 290); rg2.addColorStop(0, '#1a1030'); rg2.addColorStop(0.5, '#3a2a60'); rg2.addColorStop(1, '#1a1030'); g.fillStyle = rg2; g.fillRect(x0, 70, w, 220);
    g.save(); g.beginPath(); g.rect(x0, 70, w, 220); g.clip();
    const r = REELS[i], base = Math.floor(r.pos), frac = r.pos - base;
    for (let k = -1; k <= 2; k++) { const idx = ((base + k) % SYMS.length + SYMS.length) % SYMS.length; drawSymbol(g, SYMS[idx], x0 + w / 2, 180 + (k - frac) * 110, 100); }
    g.restore();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 4; g.strokeRect(x0, 70, w, 220);
  }
  g.fillStyle = 'rgba(255,61,110,.85)'; g.fillRect(16, 176, 480, 6);
  if (fever || R2.msg === 'R E A C H !') { // the mascot: a bouncing bust, cheering
    for (let k = 0; k < 3; k++) { const bx = 96 + k * 160, by = 330 - Math.abs(Math.sin(t * 8 + k)) * 40; g.save(); g.translate(bx, by); g.rotate(Math.sin(t * 6 + k) * 0.3); drawSymbol(g, 'BUST', 0, 0, 70); g.restore(); }
  }
  g.textAlign = 'center'; g.font = '900 46px Impact, sans-serif';
  if (fever) { g.fillStyle = `hsl(${t * 600 % 360},100%,65%)`; g.fillText('F E V E R ! !', W / 2, 46); g.fillText(`× 3   ${Math.ceil(R2.fever)}s`, W / 2, 340); }
  else { g.fillStyle = '#7cf2c8'; g.font = '700 34px "Arial Black", sans-serif'; g.fillText(R2.msg === 'insert head' ? '★ WIN A CROWN ★ WIN A CROWN ★ WIN A CROWN ★'.slice(Math.floor(t * 8) % 14, Math.floor(t * 8) % 14 + 22) : R2.msg, W / 2, 46); g.fillStyle = '#8a8fb0'; g.font = '600 24px "Arial Black", sans-serif'; g.fillText(R2.pending ? `next spin: ${R2.pending}` : 'hit the pocket under me', W / 2, 340); }
  reelTex.needsUpdate = true;
}
// tulips and bumpers (visuals)
const tulipWings = TULIPS.map(t => {
  const g = new THREE.Group(); g.position.set(t.x, t.y + 0.05, 0.1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xff7ac0, toneMapped: false });
  const l = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 3), mat); l.position.set(-0.22, 0.17, 0); l.rotation.z = 0.5;
  const r = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 3), mat); r.position.set(0.22, 0.17, 0); r.rotation.z = -0.5;
  g.add(l, r); scene.add(g); return { g, l, r, mat };
});
const bumpMeshes = BUMPERS.map(b => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0x00c2ff, emissive: 0x003040, roughness: 0.3 })); m.rotation.x = Math.PI / 2; m.position.set(b.x, b.y, 0.08); scene.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r + 0.02, 0.02, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); ring.position.set(b.x, b.y, 0.18); scene.add(ring);
  return { m, ring };
});
const millMeshes = MILLS.map(m => {
  const g = new THREE.Group(); g.position.set(m.x, m.y, 0.1);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x402800, roughness: 0.3, metalness: 0.4 });
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(m.len, 0.05, 0.12), mat); b.position.x = m.len / 2; const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2; arm.add(b); g.add(arm); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 16), chrome); hub.rotation.x = Math.PI / 2; g.add(hub);
  scene.add(g); return g;
});
// prize slot labels + glow plates
const slotGlow = PRIZES.map((p, i) => {
  const x0 = SLOTX[i], x1 = SLOTX[i + 1], cx = (x0 + x1) / 2, w = x1 - x0;
  const t = canvasTex(256, 128, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${p.v >= 1000 ? 44 : 38}px Impact, "Arial Black", sans-serif`; g.lineWidth = 8; g.strokeStyle = '#000'; g.strokeText(p.t, 128, 54); g.fillStyle = p.c; g.fillText(p.t, 128, 54); g.font = '700 26px "Arial Black", sans-serif'; g.fillStyle = '#fff'; g.fillText(p.v ? '+' + p.v : '—', 128, 100); });
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w, 0.6) * 0.95, Math.min(w, 0.6) * 0.48), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); lab.position.set(cx, 0.22, 0.12); scene.add(lab);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, 0.46), new THREE.MeshBasicMaterial({ color: p.c, transparent: true, opacity: 0.12, toneMapped: false, depthWrite: false })); glow.position.set(cx, 0.23, -0.05); scene.add(glow);
  return glow;
});

// ---------- bulbs everywhere ----------
const BULBS = [];
for (let i = 0; i <= 46; i++) { const a = Math.PI - i / 46 * Math.PI; BULBS.push([ARC_C.x + Math.cos(a) * (ARC_R + 0.16), ARC_C.y + Math.sin(a) * (ARC_R + 0.16), 0.15]); }
for (let y = ARC_C.y - 0.22; y > 0.1; y -= 0.24) { BULBS.push([-FW / 2 - 0.18, y, 0.15]); BULBS.push([FW / 2 + 0.18, y, 0.15]); }
for (let x = -FW / 2 - 0.25; x <= FW / 2 + 0.25; x += 0.22) { BULBS.push([x, FH + 0.3, 0.25]); BULBS.push([x, FH + 1.62, 0.25]); }
for (let x = -FW / 2 + 0.1; x <= FW / 2 - 0.1; x += 0.2) BULBS.push([x, -0.38, 0.9]);
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS.length);
{ const o = new THREE.Object3D(); BULBS.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color(1, 1, 1)); }); scene.add(bulbs); }
const LIGHT = { flash: 0, mode: 'idle' };
const tmpC = new THREE.Color();
function lights(t) {
  const fever = R2.fever > 0;
  for (let i = 0; i < BULBS.length; i++) {
    if (fever) tmpC.setHSL((i * 0.07 + t * 1.5) % 1, 1, 0.55).multiplyScalar(2.6 * (0.5 + 0.5 * Math.sin(t * 20 + i)));
    else if (LIGHT.flash > 0) tmpC.setRGB(3, 3, 3).multiplyScalar(LIGHT.flash);
    else { const on = ((i + Math.floor(t * 12)) % 4) === 0; tmpC.setRGB(on ? 2.2 : 0.35, on ? 1.5 : 0.22, on ? 0.45 : 0.08); }
    bulbs.setColorAt(i, tmpC);
  }
  bulbs.instanceColor.needsUpdate = true;
  bars.forEach((b, k) => b.material.color.setHSL((t * (fever ? 1.2 : 0.15) + k * 0.5) % 1, 1, 0.5).multiplyScalar(fever ? 2.2 : 1.05));
  app.bloom.strength = fever ? 1.2 + Math.sin(t * 12) * 0.25 : 0.75;
  beacons.forEach((b, k) => { b.rotation.z = t * (fever ? 9 : 3) * (k ? -1 : 1); b.children[1].material.color.setRGB(fever ? 3 : 2.2, fever ? 0.4 : 0.15, 0.1); });
  lamps.forEach((l, k) => l.material.color.setHSL((k / lamps.length + t * 0.6) % 1, 1, 0.55).multiplyScalar(fever ? 2.4 : 1.4 * (0.6 + 0.4 * Math.sin(t * 6 + k))));
  drawLED();
  stars3.forEach((st, k) => { st.rotation.z = Math.sin(t * 1.5 + k) * 0.25; st.material.emissiveIntensity = fever ? 1.2 : 0.35 + 0.2 * Math.sin(t * 3 + k); });
  beams.forEach((b, k) => { const sw = Math.sin(t * (fever ? 2.2 : 0.5) + k * 2) * (fever ? 0.7 : 0.35); b.rotation.z = (k ? 0.35 : -0.35) + sw; b.material.opacity.value = fever ? 0.22 : 0.09; if (fever) b.material.color.value.setHSL((t * 0.8 + k * 0.5) % 1, 0.9, 0.7); else b.material.color.value.set(0xfff2c0); });
  board.material.emissiveIntensity = fever ? 0.12 + 0.12 * (0.5 + 0.5 * Math.sin(t * 14)) : 0.07;
  marq.material.color.setScalar(fever ? 1 + 0.12 * Math.sin(t * 16) : 1);
}

// ---------- more cabinet: crest with beacons, chrome wings, speaker grilles, a score readout, lamp rings ----------
const CAM = { k: 0, fx: 0, fy: 0 };
const lamps = [], stars3 = []; // declared early: the screen dressing adds to them
const goldTrim = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 1, roughness: 0.3 });
const beacons = [-1, 1].map(sx => {
  const g = new THREE.Group(); g.position.set(sx * (FW / 2 + 0.25), FH + 2.05, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff3030, transparent: true, opacity: 0.55, roughness: 0.1 })); dome.rotation.x = Math.PI / 2; g.add(dome);
  const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2000, toneMapped: false, side: THREE.DoubleSide })); lamp.position.set(0.1, 0, 0.12); lamp.rotation.z = -Math.PI / 2; g.add(lamp);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.1, 20), chrome); base.rotation.x = Math.PI / 2; base.position.z = -0.05; g.add(base);
  scene.add(g); return g;
});
{ // crest: a chrome fan behind the marquee
  const crest = new THREE.Mesh(new THREE.CylinderGeometry(FW / 2 + 0.6, FW / 2 + 0.6, 0.12, 48, 1, false, -Math.PI / 2, Math.PI), chrome);
  crest.rotation.x = Math.PI / 2; crest.position.set(0, FH + 1.62, -0.3); crest.scale.set(1, 1, 0.55); scene.add(crest);
  for (const sx of [-1, 1]) { // wings
    const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.quadraticCurveTo(sx * 0.9, 1.2, sx * 0.35, 3.4); shape.lineTo(0, 3.0); shape.lineTo(0, 0);
    const w = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02 }), goldTrim); w.scale.set(0.55, 0.75, 1); w.position.set(sx * (FW / 2 + 0.62), 1.1, -0.45); scene.add(w);
  }
  const grille = canvasTex(256, 256, g => { g.fillStyle = '#111'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#2a2a33'; for (let y = 8; y < 256; y += 16) for (let x = 8 + (y / 16 % 2) * 8; x < 256; x += 16) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); } });
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshStandardMaterial({ map: grille, roughness: 0.8 })); m.position.set(sx * 1.05, -1.25, 0.81); scene.add(m); const r = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.04, 8, 32), chrome); r.position.copy(m.position); scene.add(r); }
}
const ledCanvas = document.createElement('canvas'); ledCanvas.width = 512; ledCanvas.height = 96; const ledTex = new THREE.CanvasTexture(ledCanvas); ledTex.colorSpace = THREE.SRGBColorSpace;
{ const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.32), new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false })); m.position.set(0, -0.68, 0.82); scene.add(m); box(1.8, 0.42, 0.05, 0, -0.68, 0.79, black); }
let ledLast = -1;
function drawLED() {
  const v = S.score; if (v === ledLast && R2.fever <= 0) return; ledLast = v;
  const g = ledCanvas.getContext('2d'); g.fillStyle = '#060300'; g.fillRect(0, 0, 512, 96);
  g.font = '700 72px "Courier New", monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,90,20,.12)'; g.fillText('88888888', 500, 50);
  g.fillStyle = R2.fever > 0 ? `hsl(${app.t * 400 % 360},100%,60%)` : '#ff6a1a'; g.fillText(String(v).padStart(8, ' '), 500, 50);
  g.textAlign = 'left'; g.font = '700 22px "Arial Black", sans-serif'; g.fillText('HEADS ' + S.heads, 14, 22);
  ledTex.needsUpdate = true;
}
// neon tube along the top rail (pink), and along the lane
{
  const pts = arcPts.map(([x, y]) => P2(x, y, 0.2));
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.025, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 1.4), toneMapped: false }));
  scene.add(tube);
  const lane = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.3, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 2.4), toneMapped: false })); lane.position.set(LANE + 0.04, 1.9, 0.2); scene.add(lane);
}
// searchlight beams sweeping up from the base
const beams = [-1, 1].map(sx => {
  const g = new THREE.ConeGeometry(1.1, 14, 24, 1, true); g.translate(0, -7, 0); g.rotateX(Math.PI); // apex at the origin, opening upward
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0xfff2c0) }, opacity: { value: 0.06 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vH; void main(){ vH = uv.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 color; uniform float opacity; varying float vH; void main(){ gl_FragColor = vec4(color * opacity * pow(1.0 - vH, 1.6), 1.0); }',
  }));
  m.position.set(sx * 1.5, FH + 1.5, -1.4); scene.add(m); m.material.opacity = m.material.uniforms.opacity; m.material.color = m.material.uniforms.color; return m;
});
// a soft spotlight that follows the head, so you can always find yourself
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 10, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,230,.9)'); r.addColorStop(0.4, 'rgba(255,230,160,.35)'); r.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; })(), transparent: true, depthWrite: false, toneMapped: false }));
halo.scale.set(0.75, 0.75, 1); scene.add(halo);
// the ball tray, full of tiny plaster heads
loadMiniBust(0.16).then(g => {
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xeeeae2, roughness: 0.6 }), 26), o = new THREE.Object3D();
  for (let i = 0; i < 26; i++) { o.position.set(-1.5 + (i % 13) * 0.25 + (Math.random() - .5) * 0.05, -0.36 + Math.floor(i / 13) * 0.04, 0.55 + Math.floor(i / 13) * 0.12); o.rotation.set((Math.random() - .5) * 0.6, Math.random() * 6, (Math.random() - .5) * 0.6); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
  m.castShadow = true; scene.add(m);
});
// screen dressing: a gold crown with gems over the screen, gold fans either side, plastic stars up top
{
  const crown = new THREE.Shape(); crown.moveTo(-0.85, 0); [[-0.85, 0.32], [-0.55, 0.14], [-0.3, 0.42], [0, 0.18], [0.3, 0.42], [0.55, 0.14], [0.85, 0.32], [0.85, 0]].forEach(([x, y]) => crown.lineTo(x, y));
  const cm = new THREE.Mesh(new THREE.ExtrudeGeometry(crown, { depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 }), goldTrim); cm.position.set(0, 3.52, 0.12); scene.add(cm);
  const gemCols = [[3, 0.3, 0.6], [0.3, 2.6, 3], [3, 2.4, 0.3], [0.5, 3, 0.8], [2.4, 0.4, 3]];
  [[-0.85, 0.32], [-0.3, 0.42], [0.3, 0.42], [0.85, 0.32], [0, 0.18], [-0.55, 0.14], [0.55, 0.14]].forEach(([x, y], i) => { const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), new THREE.MeshBasicMaterial({ color: new THREE.Color(...gemCols[i % gemCols.length]), toneMapped: false })); gm.position.set(x, 3.52 + y, 0.22); scene.add(gm); lamps.push(gm); });
  for (const sx of [-1, 1]) {
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.42, 7, sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.05, Math.PI * 0.55), goldTrim); fan.position.set(sx * 0.66, 2.55, 0.11); scene.add(fan);
  }
  const starShape = (r) => { const s2 = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? r * 0.45 : r; i ? s2.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s2.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } return s2; };
  [[-0.95, 4.6, 0x44e0ff], [0.95, 4.6, 0xff5ad0], [0, 5.05, 0xffd23f]].forEach(([x, y, c]) => { const st = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.22)), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, transparent: true, opacity: 0.7, roughness: 0.2 })); st.position.set(x, y, 0.16); scene.add(st); stars3.push(st); });
}
// little lamps ringing the screen and the pocket

{
  const geo = new THREE.SphereGeometry(0.03, 8, 6);
  const ring = (cx, cy, rx, ry, n) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false })); m.position.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0.12); scene.add(m); lamps.push(m); } };
  ring(0, 2.8, 0.8, 0.7, 28); ring(0, 1.8, 0.28, 0.24, 10); ring(TULIPS[0].x, TULIPS[0].y, 0.3, 0.3, 8); ring(TULIPS[1].x, TULIPS[1].y, 0.3, 0.3, 8);
}

// ---------- the ball (your head) ----------
let head, chat;
const B = { x: -1.66, y: 0.38, vx: 0, vy: 0, phase: 'intro', power: 0, charging: false, inPocket: false, inTulip: [false, false], hits: 0, t: 0 };
const S = { heads: 10, score: 0, best: 0, mult: 1 };
try { S.best = +localStorage.getItem('bust-plinko-best') || 0; } catch { }
$('best').textContent = S.best;
const sparks = new Particles(app, 1200, true), confetti = new Particles(app, 1500, false);
const GRAV = 6.2, E = 0.45;
function add(n) { S.score += n * (R2.fever > 0 ? 3 : 1); $('score').textContent = S.score; }
function seg(ax, ay, bx, by, rad, omega = 0, px = 0, py = 0) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey; let t = ((B.x - ax) * ex + (B.y - ay) * ey) / l2; t = Math.max(0, Math.min(1, t));
  const qx = ax + ex * t, qy = ay + ey * t, dx = B.x - qx, dy = B.y - qy, d = Math.hypot(dx, dy);
  if (d >= BR + rad || d < 1e-6) return 0;
  const nx = dx / d, ny = dy / d; B.x = qx + nx * (BR + rad); B.y = qy + ny * (BR + rad);
  const svx = -omega * (qy - py), svy = omega * (qx - px), rvx = B.vx - svx, rvy = B.vy - svy, vn = rvx * nx + rvy * ny;
  if (vn < 0) { B.vx -= (1 + E) * vn * nx; B.vy -= (1 + E) * vn * ny; return -vn; }
  return 0.001;
}
function step(h) {
  B.vy -= GRAV * h; B.x += B.vx * h; B.y += B.vy * h;
  for (const s of SEGS) { const v = seg(s.ax, s.ay, s.bx, s.by, 0.018); if (v > 1.2) sfx('clack', v / 8); }
  if (B.vy < 0) seg(FLAP.ax, FLAP.ay, FLAP.bx, FLAP.by, 0.018);
  for (const [px, py] of PINS) {
    const dx = B.x - px, dy = B.y - py; if (dx * dx + dy * dy > 0.04) continue;
    const d = Math.hypot(dx, dy), min = BR + 0.03; if (d >= min) continue;
    const nx = dx / d, ny = dy / d; B.x = px + nx * min; B.y = py + ny * min;
    const vn = B.vx * nx + B.vy * ny;
    if (vn < 0) {
      B.vx -= (1 + E) * vn * nx; B.vy -= (1 + E) * vn * ny;
      B.vx += (Math.random() - 0.5) * 0.25;
      if (-vn > 0.7) {
        const note = [1,1.125,1.25,1.5,1.667,2][Math.round(5*Math.max(0,Math.min(1,py/FH)))];
        sfx('peg', .18 - vn / 7, px/(FW/2), note);
        add(1); B.hits++;
        if (B.hits % 9 === 0) chat.say(['ow', 'pins!', 'ping ping ping', ...OW], 600);
      }
    }
  }
  for (const m of MILLS) for (let k = 0; k < 4; k++) {
    const a = m.a + k * Math.PI / 2, tx = m.x + Math.cos(a) * m.len, ty = m.y + Math.sin(a) * m.len;
    const v = seg(m.x, m.y, tx, ty, 0.03, m.w, m.x, m.y); if (v > 0.5) { sfx('knock', 0.5); add(5); }
  }
  for (const b of BUMPERS) {
    const dx = B.x - b.x, dy = B.y - b.y, d = Math.hypot(dx, dy);
    if (d < BR + b.r) { const nx = dx / d, ny = dy / d; B.x = b.x + nx * (BR + b.r); B.y = b.y + ny * (BR + b.r); const vn = B.vx * nx + B.vy * ny; B.vx -= 2 * vn * nx; B.vy -= 2 * vn * ny; B.vx += nx * 1.6; B.vy += ny * 1.6; b.flash = 1; add(50); sfx('kick'); LIGHT.flash = Math.max(LIGHT.flash, 0.5); burst(b.x + nx * b.r, b.y + ny * b.r, 12, '#7fe8ff'); }
  }
  // the top rail: keep the head inside the arc
  if (B.y > ARC_C.y) { const dx = B.x - ARC_C.x, dy = B.y - ARC_C.y, d = Math.hypot(dx, dy), max = ARC_R - BR - 0.02; if (d > max) { const nx = dx / d, ny = dy / d; B.x = ARC_C.x + nx * max; B.y = ARC_C.y + ny * max; const vn = B.vx * nx + B.vy * ny; if (vn > 0) { B.vx -= vn * nx; B.vy -= vn * ny; } } }
  const sp = Math.hypot(B.vx, B.vy); if (sp > 11) { B.vx *= 11 / sp; B.vy *= 11 / sp; }
  // pockets
  const inP = Math.abs(B.x - POCKET.x) < POCKET.hw && B.y > POCKET.y0 && B.y < POCKET.y1;
  if (inP && !B.inPocket) startPocket(); B.inPocket = inP;
  TULIPS.forEach((t, i) => { const inT = Math.abs(B.x - t.x) < 0.13 && B.y > t.y - 0.14 && B.y < t.y + 0.16; if (inT && !B.inTulip[i]) tulip(i); B.inTulip[i] = inT; });
}
function burst(x, y, n, col, speed = 2) { const c = new THREE.Color(col).multiplyScalar(2.5); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; sparks.emit(P2(x, y, 0.2), P2(Math.cos(a) * speed * Math.random(), Math.sin(a) * speed * Math.random(), 0.5), c, 0.02, 0.4 + Math.random() * 0.3, { grav: 3, drag: 2 }); } }
function startPocket() {
  add(100); sfx('ping'); LIGHT.flash = 1; burst(0, 1.8, 30, '#ffd23f', 3);
  if (R2.spinning) { R2.pending = Math.min(4, R2.pending + 1); return; }
  spin();
}
function spin() {
  R2.spinning = true; R2.msg = 'S P I N';
  const win = Math.random() < (R2.fever > 0 ? 0.35 : 0.2), sym = Math.floor(Math.random() * SYMS.length);
  const now = app.t;
  REELS.forEach((r, i) => {
    let target = win ? sym : Math.floor(Math.random() * SYMS.length);
    if (!win && i === 2 && REELS[0].target === REELS[1].target && target === REELS[0].target) target = (target + 1) % SYMS.length; // near miss, not a win
    r.target = target; r.v = 14 + i * 2; r.stopAt = now + 1.0 + i * 0.55 + (i === 2 && REELS[0].target === REELS[1].target ? 1.2 : 0); r.done = false;
  });
  // reach! (two match, the third keeps spinning longer)
  setTimeout(() => { if (REELS[0].target === REELS[1].target) { R2.msg = 'R E A C H !'; music.mode('reach'); music.sting('reach'); chat.say(['come on come on', 'REACH!!', 'one more!!'], 1200, true); } }, 1150);
}
function reelsDone() {
  R2.spinning = false;
  const [a, b, c] = REELS.map(r => r.target);
  if (a === b && b === c) { fever(SYMS[a]); }
  else { R2.msg = ['so close', 'try again', 'almost!', 'nope'][Math.floor(Math.random() * 4)]; if (R2.fever <= 0) music.mode('idle'); if (a === b) music.sting('miss'); }
  if (R2.pending > 0) { R2.pending--; setTimeout(spin, 600); }
}
function fever(sym) {
  R2.fever = 12; R2.msg = 'FEVER'; music.sting('fever'); music.mode('fever'); add(sym === '7' ? 3000 : 1000); sfx('win'); setTimeout(() => sfx('cash'), 400);
  toast(sym === '7' ? 'TRIPLE SEVEN — FEVER!!' : 'FEVER!!', 1800);
  chat.say(['FEVER!!!', 'I\'M RICH', 'the lights!! THE LIGHTS!!', 'I\'M ROYALTY'], 1800, true);
  for (let k = 0; k < 3; k++) setTimeout(() => confettiCannon(), k * 350);
}
function confettiCannon() { const c = new THREE.Color(); for (const sx of [-1, 1]) for (let i = 0; i < 90; i++) { c.setHSL(Math.random(), 0.9, 0.6); confetti.emit(P2(sx * (FW / 2 + 0.3), 0.3, 0.6), P2(-sx * (1 + Math.random() * 3), 3 + Math.random() * 5, Math.random()), c.clone(), 0.035, 2.5, { grav: 4, drag: 0.7, alpha: 1 }); } }
function tulip(i) { TULIPS[i].open = 1; add(300); sfx('ping'); burst(TULIPS[i].x, TULIPS[i].y, 20, '#ff7ac0', 2.5); chat.say(['tulip!', 'caught!', 'petals!'], 700); }
function land() {
  const i = SLOTX.findIndex((x, k) => k < SLOTX.length - 1 && B.x >= x && B.x < SLOTX[k + 1]);
  const p = PRIZES[Math.max(0, i)];
  B.phase = 'landed'; add(p.v); slotGlow[Math.max(0, i)].material.opacity = 0.9;
  if (p.v >= 1000) { toast('A CROWN!!', 1600); sfx('win'); music.sting('crown'); confettiCannon(); chat.say(['A CROWN!!!', 'king of the basement', 'heavy is the head'], 1600, true); }
  else if (p.v > 0) { toast(p.t, 1000); sfx('ping'); music.sting('prize'); chat.say(p.t === 'a nose' ? 'a spare nose. useful' : 'a hat. I have exactly the head for it', 1300, true); }
  else { sfx('fail'); chat.say(['out.', 'down the drain', 'the machine ate me'], 1000, true); }
  setTimeout(() => {
    slotGlow[Math.max(0, i)].material.opacity = 0.12;
    if (S.heads <= 0) return finish();
    B.x = -1.66; B.y = 0.38; B.vx = B.vy = 0; B.phase = 'ready';
  }, 1300);
}
function launch() {
  if (B.phase !== 'ready') return;
  B.vy = 7.0 + B.power * 3.2; /* even the gentlest launch reaches the rail */ B.vx = 0; B.phase = 'play'; B.t = 0; S.heads--; $('drops').textContent = S.heads;
  sfx('spring', .38 + B.power*.52, -.57); if (B.power > 0.95) chat.say(['FULL POWER', 'WHEEE'], 800);
}
function finish() {
  B.phase = 'done'; music.sting('gameover'); music.mode('off'); setTimeout(() => music.mode('idle'), 3500);
  const nb = S.score > S.best; if (nb) { S.best = S.score; try { localStorage.setItem('bust-plinko-best', S.best); } catch { } $('best').textContent = S.best; }
  Board.endCard('plinko', S.score, card, { head: `<h2>${S.score.toLocaleString()}</h2>`,
    note: `<p>${nb ? 'new personal best!' : `your best ${S.best.toLocaleString()}`}</p><p>${S.score > 6000 ? 'The machine is legally required to crown you.' : S.score > 2500 ? 'Big winner. The lights agree.' : 'The house always wins. The house is a pachinko machine.'}</p>`,
    buttons: [['play again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]] });
}

// ---------- input: hold to set power, release to launch ----------
const startCharge = () => { if (B.phase === 'ready' && !B.charging) { B.charging = true; B.power = 0; B.chargeT = 0; } };
const release = () => { if (B.charging) { B.charging = false; launch(); } };
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); startCharge(); } });
addEventListener('keyup', e => { if (e.code === 'Space') release(); });
app.renderer.domElement.addEventListener('pointerdown', startCharge);
addEventListener('pointerup', release);

// ---------- loop ----------
app.onFrame((dt, t) => {
  if (!head) return;
  for (const m of MILLS) m.a += m.w * dt;
  millMeshes.forEach((g, i) => { g.rotation.z = MILLS[i].a; });
  if (B.phase === 'intro') { B.t += dt; if (B.t > 0.8) { B.phase = 'ready'; toast('hold to launch', 1300); chat.say(['pachinko? with my FACE?', 'there\'s a crown in there somewhere'], 1500, true); } }
  if (B.phase === 'ready' && B.charging) { B.chargeT += dt; B.power = (1 - Math.cos(B.chargeT * 2.6)) / 2; }
  if (B.phase === 'play') {
    B.t += dt; const n = 8; for (let i = 0; i < n; i++) step(dt / n);
    // anything that stalls gets the machine-shake treatment
    if (Math.hypot(B.vx, B.vy) < 0.08) { B.still = (B.still || 0) + dt; if (B.still > 0.8) { B.vx = (Math.random() - 0.5) * 2; B.vy = 1; B.still = 0; chat.say('*the machine shakes*', 800); } } else B.still = 0;
    if (B.x < LANE && B.y < 0.38 && B.vy <= 0) { B.x = -1.66; B.y = 0.38; B.vx = B.vy = 0; B.phase = 'ready'; S.heads++; $('drops').textContent = S.heads; chat.say(['not enough oomph', 'harder!'], 800); }
    else if (B.y < 0.32 && B.x > LANE) land();
    else if (B.t > 25) land();
  }
  // visuals
  head.position.set(B.x, B.y, 0.09);
  if (B.phase === 'play' && Math.random() < 0.7) sparks.emit(P2(B.x + (Math.random() - .5) * 0.1, B.y + (Math.random() - .5) * 0.1, 0.15), P2(0, 0, 0), new THREE.Color(R2.fever > 0 ? `hsl(${(t * 300) % 360},100%,60%)` : '#ffe6a0').multiplyScalar(1.6), 0.025, 0.45, { drag: 2, grow: -0.03 });
  if (B.phase === 'play') { head.rotation.z -= B.vx * dt / BR; head.rotation.x += B.vy * dt / BR * 0.3; }
  dial.rotation.z = -B.power * Math.PI * 1.5;
  btn.material.color.setRGB(B.phase === 'ready' ? 2 + Math.sin(t * 8) : 0.6, 0.1, 0.2);
  BUMPERS.forEach((b, i) => { b.flash = Math.max(0, b.flash - dt * 4); bumpMeshes[i].m.material.emissive.setRGB(b.flash * 0.6, b.flash * 1.6, b.flash * 2); bumpMeshes[i].ring.material.color.setScalar(1 + b.flash * 3); });
  TULIPS.forEach((tu, i) => { tu.open = Math.max(0, tu.open - dt * 1.5); const w = tulipWings[i]; w.l.rotation.z = 0.5 + tu.open * 0.9; w.r.rotation.z = -0.5 - tu.open * 0.9; w.mat.color.setRGB(1 + tu.open * 2, 0.48, 0.75 + tu.open); });
  REELS.forEach(r => { if (r.done) return; if (app.t < r.stopAt) r.pos += r.v * dt; else { const goal = Math.ceil(r.pos / SYMS.length) * SYMS.length + r.target; r.pos += Math.min(goal - r.pos, Math.max(0.5, (goal - r.pos) * 8) * dt); if (goal - r.pos < 0.01) { r.pos = goal; r.done = true; sfx('flipper', .54, (REELS.indexOf(r)-1)*.38, .82); if (REELS.every(x => x.done)) reelsDone(); } } });
  if (R2.fever > 0) { R2.fever -= dt; if (R2.fever <= 0) { R2.msg = 'insert head'; chat.say('the fever has broken', 1200, true); music.sting('feverEnd'); music.mode('idle'); } if (Math.random() < dt * 2) confettiCannon(); }
  LIGHT.flash = Math.max(0, LIGHT.flash - dt * 3);
  drawScreen(t); lights(t);
  // camera: the whole cabinet, a slight lean, a gentle sway
  const asp = innerWidth / innerHeight, tn = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const d = Math.max((FH + 4.9) / 2 / tn, (FW + 2.0) / 2 / (tn * asp)) * 1.02, CY = FH / 2 + 0.25;
  const follow = B.phase === 'play' ? 1 : 0; CAM.k += (follow - CAM.k) * Math.min(1, dt * 1.5);
  CAM.fx += (B.x * 0.35 - CAM.fx) * Math.min(1, dt * 3); CAM.fy += ((B.y - FH / 2) * 0.35 - CAM.fy) * Math.min(1, dt * 3);
  camera.position.set(Math.sin(t * 0.25) * 0.4 + CAM.fx * CAM.k, CY + 0.45 + CAM.fy * CAM.k, d * (1 - 0.22 * CAM.k)); camera.lookAt(CAM.fx * CAM.k, CY + CAM.fy * CAM.k, 0);
  halo.position.set(B.x, B.y, 0.02); halo.material.opacity = 0.55 + Math.sin(t * 6) * 0.15;
  app.lightAt(P2(0, FH / 2, 0));
});

loadBust().then(b => {
  head = makeHead(b);
  // scale the head so its widest point matches the physics ball (it has to visibly fit between the pins)
  let far = 0; const P = b.head.attributes.position.array; for (const i of b.head.index.array) far = Math.max(far, Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  head.scale.setScalar(BR / far * 1.04);
  scene.add(head);
  chat = talker(app, () => head.position);
  $('msg')?.remove();
  drawScreen(0);
  app.start();
  window.GAME = { app, B, S, R2, launch, startPocket, fever, PINS, spin, MILLS, music, mixer };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
