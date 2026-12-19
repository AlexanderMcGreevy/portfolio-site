// PINHEAD: pinball where the head is the ball. A painted, vintage-style playfield (a museum: brick wall, checkered floor,
// sunburst), comic plastics of the face (rendered from the scan and posterized), a giant bust toy at the back that watches
// the ball, star-cap pop bumpers with tiny busts, a spinner orbit, a ramp, N-O-S-E drop targets, a lock scoop, MULTIBALL,
// P-I-N-H-E-A-D letters for PINHEAD MODE, light shows, GI, a dot-matrix display, a backglass and a cabinet.
// Hand-rolled 2D physics on the table plane (x across, y up); drawn with z = -y.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, stoneMat, Particles, sfx, toast, card, $, talker, OW, CUT, PLINTH, mixer } from './kit.js';
import { createMusic } from './music.js';
import { SONGS, STINGS } from './pinhead-music.js';
import * as Board from './leaderboard.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const app = createApp({ exposure: 0.92, env: 0.32, fov: 44, bg: ['#2a1d40', '#07050c'], bloom: [0.48, 0.4, 1.6] });
const { scene, camera } = app;
{ const bl = app.bloom, set = bl.setSize.bind(bl); bl.setSize = (w, h) => set(Math.max(1, w / 2), Math.max(1, h / 2)); bl.setSize(innerWidth * app.renderer.getPixelRatio(), innerHeight * app.renderer.getPixelRatio()); }
app.key.intensity = 1.5;

const TW = 2.4, TL = 4.4, C = -0.14, LANE_X = 0.92, TOPR = 1.2, TOPY = TL - TOPR;
const W3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const BR = 0.095; // ball radius (the head is scaled so its widest point fits)

// ======================= PLAYFIELD GEOMETRY (physics) =======================
const SEG = [];
const seg = (ax, ay, bx, by, o = {}) => { const s = { ax, ay, bx, by, kick: 0, on: true, ...o }; SEG.push(s); return s; };
seg(-TW / 2, -0.4, -TW / 2, TOPY, { look: 'rail' }); seg(TW / 2, -0.4, TW / 2, TOPY, { look: 'rail' });
for (let i = 0; i < 20; i++) { const a0 = i / 20 * Math.PI, a1 = (i + 1) / 20 * Math.PI; seg(Math.cos(a0) * TOPR, TOPY + Math.sin(a0) * TOPR, Math.cos(a1) * TOPR, TOPY + Math.sin(a1) * TOPR, { look: 'rail' }); }
seg(LANE_X, -0.4, LANE_X, 2.95, { look: 'rail' });                       // shooter lane
const GATE = { ax: LANE_X, ay: 2.95, bx: TW / 2, by: 3.4 };             // one-way gate (solid only when falling)
seg(-0.9, 1.78, -0.9, 2.95, { look: 'rail' });                           // left orbit lane guide
const FL = { lx: C - 0.6, rx: C + 0.6, y: 0.62, len: 0.5, rest: -0.52, up: 0.5 };
seg(-TW / 2, 1.3, FL.lx - 0.02, FL.y + 0.04, { look: 'guide' }); seg(LANE_X, 1.3, FL.rx + 0.02, FL.y + 0.04, { look: 'guide' });
// slingshots: triangles set back from each inlane guide, so the inlane always has a head's width (and a bit) to roll through
function sling(gx0, gy0, gx1, gy1, side) {
  const dx = gx1 - gx0, dy = gy1 - gy0, L = Math.hypot(dx, dy);
  const nX = side < 0 ? Math.abs(dy) / L : -Math.abs(dy) / L, nY = Math.abs(dx) / L; // inward normal (toward the centre)
  const P1 = [gx0 + dx * 0.3, gy0 + dy * 0.3], P2 = [gx0 + dx * 0.85, gy0 + dy * 0.85], off = 0.3;
  const B1 = [P1[0] + nX * off, P1[1] + nY * off], B2 = [P2[0] + nX * off, P2[1] + nY * off];
  const A = [(B1[0] + B2[0]) / 2 + nX * 0.17, (B1[1] + B2[1]) / 2 + nY * 0.17];
  const k1 = seg(B1[0], B1[1], A[0], A[1], { kick: 3.0, look: 'sling', side }), k2 = seg(A[0], A[1], B2[0], B2[1], { kick: 3.0, look: 'sling', side });
  seg(B1[0], B1[1], B2[0], B2[1], { look: 'guide' });
  return { kick: [k1, k2], tri: [B1, A, B2], n: [nX, nY] };
}
const SL = sling(-TW / 2, 1.3, FL.lx - 0.02, FL.y + 0.04, -1), SR = sling(LANE_X, 1.3, FL.rx + 0.02, FL.y + 0.04, 1);
const slingL = SL.kick, slingR = SR.kick;
for (const dx of [-0.3, 0, 0.3]) seg(C + dx, 3.5, C + dx, 3.78, { look: 'post' }); // H-E-A-D lane posts
// N-O-S-E drop targets along a diagonal on the right
const TARGETS = ['N', 'O', 'S', 'E'].map((ch, i) => { const t = i / 4, ax = 0.42 + t * 0.32, ay = 1.66 + t * 0.72; return { ch, s: seg(ax, ay, ax + 0.07, ay + 0.16, { look: 'target' }), down: false, cx: ax + 0.035, cy: ay + 0.08 }; });
// sensors
const RAMP_IN = { x0: 0.4, x1: 0.84, y0: 2.5, y1: 2.72 };
const SCOOP = { x: -0.56, y: 2.08, r: 0.105 };
const SPIN = { x0: -1.2, x1: -0.9, y: 2.3, a: 0, w: 0 };
const BUMP = [[C - 0.32, 2.85], [C + 0.32, 2.85], [C, 2.38]].map(([x, y], i) => ({ x, y, r: 0.14, flash: 0, col: ['#ffd23f', '#e8402e', '#ffd23f'][i] }));
const LET = ['H', 'E', 'A', 'D'].map((ch, i) => ({ ch, x: C + (i - 1.5) * 0.3, y: 3.62, on: false }));
const PH = 'PINHEAD'.split('').map((ch, i) => { const k = (i - 3) / 3; return { ch, x: C + (i - 3) * 0.125, y: 1.13 + 0.09 * (1 - k * k), on: false }; });

// ======================= MATERIALS + HELPERS =======================
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const wood = new THREE.MeshStandardMaterial({ color: 0x2a1640, roughness: 0.45, metalness: 0.2 }), chrome = new THREE.MeshStandardMaterial({ color: 0xb8c0ca, metalness: 1, roughness: 0.32 });
const black = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.5 }), gold = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 1, roughness: 0.3 });
const whitePlastic = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 }), rubber = new THREE.MeshStandardMaterial({ color: 0xd81e3a, roughness: 0.6 });
function box(w, h, d, x, y, z, m, parent = scene) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.receiveShadow = true; parent.add(o); return o; }
const INK = '#1d1838', FONT = 'Impact, "Arial Black", sans-serif';

// ======================= COMIC FACES =======================
// The scan is rendered once from a few angles in plain white, then posterized into 4 inks with a halftone and an outline,
// like the painted faces on old playfields and plastics.
const PAL = {
  skin: [['#fff3dc', '#ffc99a', '#e0814a', '#7a2e14'], '#2a1208'], marble: [['#fbf7ee', '#e4dccb', '#b3a690', '#5b5246'], '#231c2e'],
  pink: [['#fff0fa', '#ff9ad5', '#c43a9a', '#4a0a5a'], '#1a0030'], cyan: [['#effcff', '#9fe6ff', '#2f8fb3', '#0b3550'], '#06182a'],
  gold: [['#fff8d0', '#ffd23f', '#d08a10', '#5a3000'], '#2a1400'], red: [['#fff0e8', '#ff8a7a', '#d8352a', '#5a0a10'], '#2a0508'],
  green: [['#f0fff0', '#9fe39a', '#2e8b57', '#0a3a20'], '#061a0e'],
};
function faceMaker(bust) {
  const r = app.renderer, sc = new THREE.Scene(), N = 256;
  sc.add(new THREE.Mesh(bust.head, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })));
  const kl = new THREE.DirectionalLight(0xffffff, 2.6); sc.add(kl); sc.add(new THREE.AmbientLight(0xffffff, 0.5));
  let far = 0; const Pp = bust.head.attributes.position.array; for (const i of bust.head.index.array) far = Math.max(far, Math.hypot(Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]));
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10), rt = new THREE.WebGLRenderTarget(N, N), buf = new Uint8Array(N * N * 4), shots = {}, faces = {};
  function shot(yaw) {
    const d = far / Math.sin(15 * Math.PI / 180) * 0.98, pitch = 0.05;
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(0, 0, 0);
    kl.position.copy(cam.position).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.55).add(new THREE.Vector3(0, d * 0.7, 0));
    const pc = new THREE.Color(); r.getClearColor(pc); const pa = r.getClearAlpha();
    r.setClearColor(0, 0); r.setRenderTarget(rt); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, N, N, buf); r.setRenderTarget(null); r.setClearColor(pc, pa);
    const L = new Float32Array(N * N), A = new Uint8Array(N * N), vals = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = ((N - 1 - y) * N + x) * 4, i = y * N + x; A[i] = buf[s + 3] > 128 ? 1 : 0; L[i] = (buf[s] * 0.3 + buf[s + 1] * 0.59 + buf[s + 2] * 0.11) / 255; if (A[i]) vals.push(L[i]); }
    vals.sort((a, b) => a - b); return { L, A, lo: vals[vals.length * 0.04 | 0], hi: vals[vals.length * 0.97 | 0] };
  }
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function comic(s, pal, ink) {
    const { L, A, lo, hi } = s, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), id = g.createImageData(N, N), PC = pal.map(hex), IK = hex(ink);
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
      const i = y * N + x, o = i * 4;
      if (!A[i]) { let near = false; for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (A[i + dy * N + dx]) { near = true; break; } if (near) { id.data[o] = IK[0]; id.data[o + 1] = IK[1]; id.data[o + 2] = IK[2]; id.data[o + 3] = 255; } continue; }
      const v = (L[i] - lo) / (hi - lo), e = Math.hypot(L[i + 1] - L[i - 1], L[i + N] - L[i - N]) / (hi - lo);
      let k = v < 0.22 ? 3 : v < 0.45 ? 2 : v < 0.72 ? 1 : 0; if (k === 2) { const dx = (x % 5) - 2, dy = (y % 5) - 2; if (dx * dx + dy * dy <= 2) k = 3; }
      const col = e > 0.42 ? IK : PC[k]; id.data[o] = col[0]; id.data[o + 1] = col[1]; id.data[o + 2] = col[2]; id.data[o + 3] = 255;
    }
    g.putImageData(id, 0, 0); return c;
  }
  const make = (yaw = 0, pal = 'skin') => { const k = yaw + pal; if (!faces[k]) { shots[yaw] ||= shot(yaw); faces[k] = comic(shots[yaw], ...PAL[pal]); } return faces[k]; };
  make.done = () => rt.dispose();
  return make;
}
// draw a face (canvas from faceMaker) centred at px, py with height sz; flip mirrors it
function face(g, F, yaw, pal, px, py, sz, flip = false, rot = 0) {
  g.save(); g.translate(px, py); g.rotate(rot); if (flip) g.scale(-1, 1); g.drawImage(F(yaw, pal), -sz / 2, -sz / 2, sz, sz); g.restore();
}
function sunburst(g, cx, cy, n, a, b, R = 3000) { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, i / n * Math.PI * 2, (i + 1) / n * Math.PI * 2); g.fill(); } }
function label(g, s, x, y, size, fill, stroke = INK, rot = 0, font = FONT, lw = size * 0.16) {
  g.save(); g.translate(x, y); g.rotate(rot); g.font = `900 ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (stroke) { g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = stroke; g.strokeText(s, 0, 0); } g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
}
function star(g, x, y, r, fill, stroke) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.sin(a) * rr, y - Math.cos(a) * rr); } g.closePath(); g.fillStyle = fill; g.fill(); if (stroke) { g.lineWidth = 3; g.strokeStyle = stroke; g.stroke(); } }

// ======================= PLAYFIELD ART =======================
const TEXW = 1280, TEXH = 2560, PXM = TEXW / TW;
const P = (x, y) => [(x + TW / 2) * PXM, TEXH - (y + 0.4) * PXM];
function path(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => { const [px, py] = P(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); }
const INSERTS = [
  { x: -1.05, y: 1.95, rot: 0, c: [3, 0.6, 1.8], id: 'spin', shape: 'arrow', paint: '#ff5ad0', text: 'SPIN' },
  { x: 0.5, y: 2.4, rot: -0.25, c: [0.4, 2.6, 3], id: 'ramp', shape: 'arrow', paint: '#2fb8e0', text: 'RAMP' },
  { x: -0.47, y: 1.84, rot: 0.35, c: [3, 2.4, 0.3], id: 'lock', shape: 'arrow', paint: '#ffd23f', text: 'LOCK' },
  { x: 0.36, y: 1.5, rot: -0.42, c: [3, 0.5, 0.3], id: 'nose', shape: 'arrow', paint: '#e8402e', text: 'NOSE' },
  { x: C, y: 0.26, rot: 0, c: [0.4, 3, 0.8], id: 'save', shape: 'circle', r: 0.07, text: 'SAVE', paint: '#2e8b57' },
  { x: C, y: 1.98, rot: 0, c: [3, 3, 3], id: 'jackpot', shape: 'star', paint: '#ffffff' },
  { x: 0.3, y: 2.52, rot: 0, c: [3, 0.4, 2.4], id: 'feed', shape: 'circle', r: 0.05, text: 'EAT', paint: '#c43a9a' },
  { x: SCOOP.x - 0.02, y: SCOOP.y + 0.24, rot: 0, c: [0.4, 3, 1.2], id: 'extra', shape: 'circle', r: 0.05, text: 'XTRA', paint: '#2e8b57' },
  ...[2, 3, 4, 5, 6].map((m, i) => ({ x: C, y: 1.43 + i * 0.09, rot: 0, c: [3, 1.4, 0.2], id: 'x' + m, shape: 'circle', r: 0.04, text: m + 'X', paint: '#ff8a1a' })),
  ...PH.map((L, i) => ({ x: L.x, y: L.y, rot: 0, c: [[3, 0.4, 0.4], [3, 1.6, 0.2], [3, 2.6, 0.3], [0.4, 3, 0.6], [0.4, 1.8, 3], [1.4, 0.6, 3], [3, 0.5, 2]][i], id: 'ph' + i, shape: 'circle', r: 0.052, text: L.ch, paint: '#ffffff', L })),
];
const insert = id => INSERTS.find(i => i.id === id);
function paintTable(g, F) {
  // base + sunburst from the jackpot
  g.fillStyle = '#f3e2b3'; g.fillRect(0, 0, TEXW, TEXH);
  { const [cx, cy] = P(C, 2.05); sunburst(g, cx, cy, 44, '#f2c230', '#f8d867'); }
  // the museum wall: red brick behind the arch, with a teal dado rail
  const [, wallY] = P(0, 2.95);
  g.fillStyle = '#c8452f'; g.fillRect(0, 0, TEXW, wallY);
  { g.strokeStyle = '#efcf9c'; g.lineWidth = 4; const bh = 0.075 * PXM, bw = 0.2 * PXM; for (let r = 0, y = wallY; y > 0; r++, y -= bh) { g.beginPath(); g.moveTo(0, y); g.lineTo(TEXW, y); g.stroke(); for (let x = (r % 2) * bw / 2; x < TEXW; x += bw) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - bh); g.stroke(); } } }
  g.fillStyle = '#f3e2b3'; g.fillRect(0, wallY - 34, TEXW, 14); g.fillStyle = '#2f8fb3'; g.fillRect(0, wallY - 20, TEXW, 26); g.fillStyle = INK; g.fillRect(0, wallY + 4, TEXW, 4);
  // gallery portraits on the wall
  for (const [x, y, yaw, pal, s] of [[-0.68, 3.32, 0.6, 'cyan', 0.32], [0.6, 3.28, -0.6, 'pink', 0.32], [C, 4.08, 0, 'gold', 0.3], [-0.62, 3.95, 1.45, 'green', 0.22], [0.42, 3.95, -1.45, 'red', 0.22]]) {
    const [px, py] = P(x, y), w = s * PXM * 0.82, h = s * PXM;
    g.fillStyle = '#7a4a12'; g.fillRect(px - w / 2 - 16, py - h / 2 - 16, w + 32, h + 32); g.fillStyle = '#e8b13a'; g.fillRect(px - w / 2 - 10, py - h / 2 - 10, w + 20, h + 20);
    g.fillStyle = '#20183a'; g.fillRect(px - w / 2, py - h / 2, w, h); face(g, F, yaw, pal, px, py + h * 0.06, h * 1.05);
    g.fillStyle = '#e8b13a'; g.fillRect(px - 30, py + h / 2 + 18, 60, 12);
  }
  // the floor: checkered marble diamonds below the sunburst, with a scalloped edge
  const [, floorY] = P(0, 1.42);
  g.save(); g.beginPath(); g.rect(0, floorY, TEXW, TEXH - floorY); g.clip();
  { const s = 0.15 * PXM; for (let j = -2; j * s / 2 < TEXH - floorY + s; j++) for (let i = -2; i * s < TEXW + s; i++) { const x = i * s + (j % 2 ? s / 2 : 0), y = floorY + j * s / 2; g.fillStyle = j % 2 ? '#2f8fb3' : '#eaf1e6'; g.beginPath(); g.moveTo(x, y - s / 2); g.lineTo(x + s / 2, y); g.lineTo(x, y + s / 2); g.lineTo(x - s / 2, y); g.closePath(); g.fill(); } }
  g.restore();
  g.fillStyle = '#eaf1e6'; for (let x = 0; x < TEXW; x += 40) { g.beginPath(); g.arc(x + 20, floorY, 20, Math.PI, 0); g.fill(); }
  g.fillStyle = INK; g.fillRect(0, floorY - 2, TEXW, 5);
  // the big face under the jackpot (the bumper sits on its forehead, the jackpot star on its chin)
  { const [px, py] = P(C, 2.1); g.fillStyle = '#e8402e'; g.beginPath(); g.arc(px, py, 0.33 * PXM, 0, 7); g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); face(g, F, 0, 'skin', px, py + 6, 0.62 * PXM); }
  // bumper discs
  for (const b of BUMP) { const [px, py] = P(b.x, b.y); g.fillStyle = INK; g.beginPath(); g.arc(px, py, 0.24 * PXM, 0, 7); g.fill(); star(g, px, py, 0.23 * PXM, b.col); g.fillStyle = '#f3e2b3'; g.beginPath(); g.arc(px, py, 0.16 * PXM, 0, 7); g.fill(); }
  // inlane stripes along each guide (red, yellow, green), and the dead space under the guides
  for (const [ax, ay, bx, by, side] of [[-TW / 2, 1.3, FL.lx, FL.y, -1], [LANE_X, 1.3, FL.rx, FL.y, 1]]) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), nX = side < 0 ? Math.abs(dy) / L : -Math.abs(dy) / L, nY = Math.abs(dx) / L;
    ['#e8402e', '#ffd23f', '#2e8b57'].forEach((c, k) => { const o = 0.035 + k * 0.04; g.strokeStyle = c; g.lineWidth = 0.032 * PXM; g.beginPath(); g.moveTo(...P(ax + nX * o, ay + nY * o)); g.lineTo(...P(bx + nX * o, by + nY * o)); g.stroke(); });
    path(g, side < 0 ? [[-TW / 2, -0.4], [-TW / 2, 1.3], [FL.lx, FL.y], [FL.lx, -0.4]] : [[LANE_X, -0.4], [LANE_X, 1.3], [FL.rx, FL.y], [FL.rx, -0.4]]); g.fillStyle = '#1d2a5a'; g.fill();
  }
  // shooter lane: green and cream stripes, with instructions
  { const [lx] = P(LANE_X, 0), [, top] = P(0, 2.95); for (let y = top, k = 0; y < TEXH; y += 36, k++) { g.fillStyle = k % 2 ? '#2e8b57' : '#f3e2b3'; g.fillRect(lx, y, TEXW - lx, 36); } const [sx, sy] = P(1.06, 1.6); label(g, 'PULL ME', sx, sy, 48, '#ffd23f', INK, -Math.PI / 2); }
  // left orbit lane: magenta with chevrons
  { path(g, [[-TW / 2, 1.78], [-0.9, 1.78], [-0.9, 2.95], [-TW / 2, 2.95]]); g.fillStyle = '#c43a9a'; g.fill(); for (let y = 1.85; y < 2.9; y += 0.13) { const [x0, y0] = P(-1.15, y), [x1, y1] = P(-1.05, y + 0.07), [x2, y2] = P(-0.95, y); g.strokeStyle = '#ffd6f0'; g.lineWidth = 10; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.stroke(); } }
  // the arch: a painted border just inside the rail
  { const [cx, cy] = P(0, TOPY); for (const [r, c, w] of [[TOPR - 0.035, '#ffd23f', 0.03], [TOPR - 0.075, INK, 0.012]]) { g.strokeStyle = c; g.lineWidth = w * PXM; g.beginPath(); g.arc(cx, cy, r * PXM, Math.PI, 0); g.stroke(); } }
  // painted arrows under the inserts, with their names
  for (const ins of INSERTS) {
    const [px, py] = P(ins.x, ins.y);
    g.save(); g.translate(px, py); g.rotate(-ins.rot);
    if (ins.shape === 'arrow') { const w = 0.2 * PXM, h = 0.3 * PXM; g.beginPath(); g.moveTo(0, -h * 0.62); g.lineTo(w / 2, h * 0.05); g.lineTo(w * 0.25, h * 0.05); g.lineTo(w * 0.25, h * 0.45); g.lineTo(-w * 0.25, h * 0.45); g.lineTo(-w * 0.25, h * 0.05); g.lineTo(-w / 2, h * 0.05); g.closePath(); g.fillStyle = ins.paint; g.fill(); g.lineWidth = 7; g.strokeStyle = INK; g.stroke(); label(g, ins.text, 0, h * 0.62, 34, '#fff8e0', INK); }
    else if (ins.shape === 'circle') { g.fillStyle = INK; g.beginPath(); g.arc(0, 0, (ins.r + 0.018) * PXM, 0, 7); g.fill(); }
    else if (ins.shape === 'star') { star(g, 0, 0, 0.16 * PXM, INK); label(g, 'JACKPOT', 0, 0.2 * PXM, 30, '#fff8e0', INK); }
    g.restore();
  }
  { const [px, py] = P(C + 0.12, 1.6); label(g, 'BONUS X', px + 18, py, 26, '#ff8a1a', INK, -Math.PI / 2); }
  // the scoop: a ring of text
  { const [px, py] = P(SCOOP.x, SCOOP.y); g.fillStyle = INK; g.beginPath(); g.arc(px, py, 0.2 * PXM, 0, 7); g.fill(); g.fillStyle = '#ffd23f'; g.font = `900 22px ${FONT}`; g.textAlign = 'center'; const s = '★ LOCK ★ JACKPOT WHEN LIT '; for (let i = 0; i < s.length; i++) { const a = i / s.length * Math.PI * 2; g.save(); g.translate(px + Math.sin(a) * 0.165 * PXM, py - Math.cos(a) * 0.165 * PXM); g.rotate(a); g.fillText(s[i], 0, 8); g.restore(); } }
  // H-E-A-D lanes: a banner above them
  { const [px, py] = P(C, 3.42); label(g, 'LANES ADVANCE BONUS X', px, py, 30, '#fff8e0', INK); }
  // the title banner above the flippers, and the maker's mark
  { const [px, py] = P(C, 0.9); g.save(); g.translate(px, py); g.rotate(-0.04); g.fillStyle = '#e8402e'; g.beginPath(); g.moveTo(-250, -46); g.lineTo(250, -58); g.lineTo(270, 4); g.lineTo(250, 52); g.lineTo(-250, 42); g.lineTo(-232, -2); g.closePath(); g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); label(g, 'PINHEAD', 0, 0, 84, '#ffd23f', INK, 0, FONT, 14); g.restore(); }
  { const [px, py] = P(C, 0.72); label(g, 'MFD. BY CHISEL & CO.', px, py, 24, '#fff8e0', INK); }
  // stars scattered on the dead space
  for (const [x, y] of [[-1.1, 0.2], [-0.95, 0.75], [1.0, 0.85], [0.75, 0.1], [-1.05, -0.2]]) { const [px, py] = P(x, y); star(g, px, py, 26, '#ffd23f', INK); }
}

// ======================= CABINET, BACKBOX, BACKGLASS, DMD =======================
box(TW + 0.34, 0.55, TL + 0.9, 0, -0.3, -TL / 2 + 0.1, wood);
for (const s of [-1, 1]) { box(0.1, 0.12, TL + 0.9, s * (TW / 2 + 0.12), 0.06, -TL / 2 + 0.1, chrome); box(0.04, 0.02, TL + 0.7, s * (TW / 2 + 0.12), 0.13, -TL / 2 + 0.1, gold); }
box(TW + 0.34, 0.1, 0.22, 0, 0.05, 0.6, chrome);
for (const [x, z] of [[-1, 0.4], [1, 0.4], [-1, -TL + 0.1], [1, -TL + 0.1]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 1.6, 10), chrome); l.position.set(x * (TW / 2 + 0.05), -1.35, z); scene.add(l); }
// the coin door: brushed steel with two coin slots (they blink), a price plate and a little window
{ const t = canvasTex(512, 400, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#9aa3ad'); gr.addColorStop(0.5, '#d9dee4'); gr.addColorStop(1, '#7d8690'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.08; g.fillStyle = '#000'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); g.globalAlpha = 1;
    g.lineWidth = 10; g.strokeStyle = '#5a636d'; g.strokeRect(8, 8, w - 16, h - 16);
    for (const x of [130, 382]) { g.fillStyle = '#1a1a20'; g.fillRect(x - 58, 70, 116, 170); g.fillStyle = '#e8e2d0'; g.fillRect(x - 46, 250, 92, 40); g.fillStyle = INK; g.font = `900 30px ${FONT}`; g.textAlign = 'center'; g.fillText('25¢', x, 282); }
    g.fillStyle = '#1a1a20'; g.fillRect(196, 316, 120, 50); label(g, 'INSERT HEAD', w / 2, 341, 22, '#ffd23f', INK);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), new THREE.MeshStandardMaterial({ map: t, metalness: 0.6, roughness: 0.35 })); m.position.set(0, -0.3, 0.553); scene.add(m); }
const coin = [-0.157, 0.152].map(x => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.155), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.2, 0.2), toneMapped: false })); m.position.set(x, -0.3 + 0.42 * (0.5 - 155 / 400), 0.556); scene.add(m); return m; });
const startBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.2, 0.4), toneMapped: false })); startBtn.rotation.x = Math.PI / 2; startBtn.position.set(-0.55, -0.1, 0.62); scene.add(startBtn);
// the backbox stands on the back of the cabinet; the giant bust sits in front of its lower panel
const BB = { z: -TL - 0.55, y0: 0.72, h: 2.78 };
box(TW + 0.4, BB.y0 + BB.h + 0.3, 0.5, 0, (BB.y0 + BB.h + 0.3) / 2 - 0.15, BB.z - 0.15, wood);
const BGW = TW + 0.1, BGH = BGW * 760 / 1024;
const bgMat = new THREE.MeshBasicMaterial({ toneMapped: false, color: 0xd0d0d0 });
const bg = new THREE.Mesh(new THREE.PlaneGeometry(BGW, BGH), bgMat); bg.position.set(0, BB.y0 + BB.h - BGH / 2 - 0.05, BB.z + 0.11); scene.add(bg);
// light zones behind the backglass: the title, the big face and each head in the crowd light up on their own
const zoneTex = canvasTex(128, 128, (g, w) => { g.filter = 'blur(14px)'; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(22, 22, w - 44, w - 44, 30); g.fill(); });
const BGZ = [['title', 512, 118, 960, 175], ['face', 512, 440, 420, 400], ...[0.06, 0.18, 0.3, 0.7, 0.82, 0.94].map((fx, i) => ['crowd' + i, fx * 1024, 631, 200, 200])].map(([id, u, v, w, h]) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w / 1024 * BGW * 1.15, h / 760 * BGH * 1.15), new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.position.set((u / 1024 - 0.5) * BGW, bg.position.y + (0.5 - v / 760) * BGH, BB.z + 0.115); scene.add(m); return { id, m };
});
function paintBackglass(g, w, h, F) {
  const gr = g.createRadialGradient(w / 2, h * 0.55, 20, w / 2, h * 0.55, w * 0.75); gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.4, '#e8402e'); gr.addColorStop(1, '#3a0a3a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.28; sunburst(g, w / 2, h * 0.58, 36, '#fff3b0', '#e8402e', 1200); g.globalAlpha = 1;
  // the crowd: little comic busts cheering along the bottom
  const crowd = [[0.06, 1.45, 'cyan', true], [0.18, 0.6, 'green'], [0.3, -0.6, 'pink'], [0.7, 0.6, 'gold'], [0.82, -0.6, 'cyan'], [0.94, 1.45, 'red']];
  for (const [fx, yaw, pal, flip] of crowd) face(g, F, yaw, pal, fx * w, h * 0.83, 230, flip);
  // the star: the face, huge, in shades, with flipper arms
  g.save(); g.translate(w / 2, h * 0.6);
  g.fillStyle = '#ffd23f'; for (const s of [-1, 1]) { g.save(); g.rotate(s * 0.5); g.beginPath(); g.roundRect(s > 0 ? 150 : -330, 110, 180, 40, 20); g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); g.restore(); }
  face(g, F, 0, 'pink', 0, 0, 470);
  g.fillStyle = '#111'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  for (const s of [-1, 1]) { g.beginPath(); g.roundRect(s * 8 + (s < 0 ? -96 : 0) + 8, -78, 88, 44, [4, 4, 22, 22]); g.fill(); g.stroke(); }
  g.fillRect(-14, -72, 44, 9); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(-70, -70, 26, 6); g.fillRect(34, -70, 26, 6);
  g.restore();
  // the title, chunky and extruded
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `900 170px ${FONT}`;
  for (let i = 12; i > 0; i--) { g.fillStyle = i > 10 ? INK : '#7a1030'; g.fillText('PINHEAD', w / 2 + i * 1.2, 175 + i * 1.5); }
  const tg = g.createLinearGradient(0, 40, 0, 180); tg.addColorStop(0, '#fff6a0'); tg.addColorStop(0.55, '#ffb000'); tg.addColorStop(1, '#ff5a2e');
  g.lineWidth = 10; g.strokeStyle = INK; g.strokeText('PINHEAD', w / 2, 175); g.fillStyle = tg; g.fillText('PINHEAD', w / 2, 175);
  label(g, 'CHISEL & CO.', 120, 40, 22, '#fff8e0', INK); label(g, 'NOT A REAL COMPANY', w - 150, 40, 18, '#fff8e0', INK);
}
// toppers: rotating beacons on the backbox, and neon light towers down its sides
const SHAKE = { v: 0 };
const toppers = [-1, 0, 1].map(k => {
  const g = new THREE.Group(); g.position.set(k * 0.95, BB.y0 + BB.h + 0.33, BB.z);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: [0xff3040, 0xffc020, 0x30a0ff][k + 1], transparent: true, opacity: 0.5, roughness: 0.1 })); g.add(dome);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(...[[3, 0.3, 0.4], [3, 2.2, 0.3], [0.4, 1.5, 3]][k + 1]), toneMapped: false, side: THREE.DoubleSide })); beam.rotation.z = -Math.PI / 2; beam.position.set(0.08, 0.08, 0); g.add(beam);
  box(0.4, 0.06, 0.4, 0, -0.03, 0, chrome, g); scene.add(g); return g;
});
const towers = [-1, 1].map(sx => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, BB.h + 0.2, 0.06), new THREE.MeshBasicMaterial({ toneMapped: false })); m.position.set(sx * (TW / 2 + 0.24), BB.y0 + BB.h / 2, BB.z + 0.12); scene.add(m); return m; });
// searchlights: two beams from the top of the backbox that sweep the table in the big modes
const beamTex = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
const searchlights = [-1, 1].map(s => {
  const piv = new THREE.Group(); piv.position.set(s * (TW / 2 + 0.24), BB.y0 + BB.h + 0.1, BB.z + 0.2);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 4.2, 20, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, color: new THREE.Color(s < 0 ? 0x60c0ff : 0xff60c0), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  cone.position.y = -2.1; piv.add(cone); scene.add(piv); return { piv, cone, s };
});
// DMD (dot matrix) — 128x32 logical, drawn as glowing orange dots
const DMD = { W: 128, H: 32 }, dmdLogic = document.createElement('canvas'); dmdLogic.width = DMD.W; dmdLogic.height = DMD.H;
dmdLogic.getContext('2d', { willReadFrequently: true }); // CPU-side canvas: reading it back each frame is cheap
// the dots are written straight into a pixel buffer (uploading a GPU canvas every frame forces a slow readback)
const dmdData = new Uint8Array(512 * 128 * 4), dmdTex = new THREE.DataTexture(dmdData, 512, 128); dmdTex.colorSpace = THREE.SRGBColorSpace; dmdTex.magFilter = dmdTex.minFilter = THREE.LinearFilter; dmdTex.needsUpdate = true;
const DOT = [[0, 1, 1, 0], [1, 1, 1, 1], [1, 1, 1, 1], [0, 1, 1, 0]], DCOL = [[42, 16, 0], [154, 66, 8], [255, 154, 42]];
const dmd = new THREE.Mesh(new THREE.PlaneGeometry(TW - 0.3, (TW - 0.3) / 4), new THREE.MeshBasicMaterial({ map: dmdTex, toneMapped: false })); dmd.position.set(0, BB.y0 + 0.4, BB.z + 0.12); scene.add(dmd);
box(TW - 0.18, (TW - 0.3) / 4 + 0.12, 0.04, 0, BB.y0 + 0.4, BB.z + 0.09, black);
// the stage under the DMD, where the giant bust performs: a red curtain
{
  const t = canvasTex(512, 160, (g, w, h) => { for (let x = 0; x < w; x += 32) { const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#5a0812'); gr.addColorStop(0.5, '#c8202e'); gr.addColorStop(1, '#5a0812'); g.fillStyle = gr; g.fillRect(x, 0, 32, h); } g.fillStyle = '#e8b13a'; g.fillRect(0, 0, w, 14); for (let x = 6; x < w; x += 12) { g.beginPath(); g.arc(x, 16, 5, 0, 7); g.fill(); } });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(TW + 0.1, BB.y0 - 0.06), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })); m.position.set(0, (BB.y0 - 0.06) / 2 + 0.02, BB.z + 0.105); scene.add(m);
}
// bulbs: around the backglass, along the side rails, around the top arc
const BULBS = [];
{ const by = bg.position.y; for (let i = 0; i <= 18; i++) { BULBS.push([-BGW / 2 + i * BGW / 18, by + BGH / 2 + 0.06, BB.z + 0.16]); BULBS.push([-BGW / 2 + i * BGW / 18, by - BGH / 2 - 0.06, BB.z + 0.16]); } for (let i = 1; i < 12; i++) { BULBS.push([-BGW / 2 - 0.06, by - BGH / 2 + i * BGH / 12, BB.z + 0.16]); BULBS.push([BGW / 2 + 0.06, by - BGH / 2 + i * BGH / 12, BB.z + 0.16]); } }
for (let y = 0.2; y < TOPY; y += 0.3) { BULBS.push([-TW / 2 + 0.05, 0.07, -y]); BULBS.push([TW / 2 - 0.05, 0.07, -y]); }
for (let i = 1; i < 14; i++) { const a = i / 14 * Math.PI; BULBS.push([Math.cos(a) * (TOPR - 0.06), 0.07, -(TOPY + Math.sin(a) * (TOPR - 0.06))]); }
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS.length);
{ const o = new THREE.Object3D(); BULBS.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color()); }); scene.add(bulbs); }

// ======================= INSERTS, GLOWS, FLASHERS =======================
function insertTex(ins) {
  return canvasTex(128, ins.shape === 'arrow' ? 176 : 128, (g, w, h) => {
    g.fillStyle = '#fff';
    if (ins.shape === 'arrow') { g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w - 8, h * 0.62); g.lineTo(8, h * 0.62); g.closePath(); g.fill(); }
    else if (ins.shape === 'star') star(g, w / 2, h / 2, w / 2 - 4, '#fff');
    else { g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 3, 0, 7); g.fill(); }
    if (ins.shape === 'circle' && ins.text) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.75; g.font = `900 ${ins.text.length > 2 ? 34 : 70}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ins.text, w / 2, h / 2 + 4); }
  });
}
INSERTS.forEach(ins => {
  const sz = ins.shape === 'arrow' ? [0.13, 0.18] : ins.shape === 'star' ? [0.27, 0.27] : [ins.r * 2, ins.r * 2];
  ins.size = Math.max(...sz);
  ins.mesh = new THREE.Mesh(new THREE.PlaneGeometry(...sz).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: insertTex(ins), transparent: true, toneMapped: false, depthWrite: false }));
  ins.mesh.position.copy(W3(ins.x, ins.y, 0.004)); ins.mesh.rotation.y = ins.rot; scene.add(ins.mesh); ins.state = 'off'; ins.cur = new THREE.Color();
});
// flasher domes
const FLASH = [[-1.02, 3.6, [3, 0.4, 0.4]], [0.8, 3.55, [0.4, 1.2, 3]], [C - 0.95, 1.45, [3, 2.2, 0.3]], [C + 0.95, 1.45, [3, 2.2, 0.3]]].map(([x, y, c]) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), toneMapped: false, transparent: true, opacity: 0.9 }));
  m.position.copy(W3(x, y, 0.02)); scene.add(m); return { m, c, v: 0, x, y };
});
const flash = (i, v = 1) => { if (FLASH[i]) FLASH[i].v = Math.max(FLASH[i].v, v); };
// glows: soft additive light pools on the playfield (insert halos, GI under the rails and plastics, bumpers, flashers)
const GLOW = [];
INSERTS.forEach(ins => GLOW.push({ x: ins.x, y: ins.y, s: ins.size * 2.6, kind: 'ins', ins }));
for (let y = 0.9; y < TOPY; y += 0.42) for (const s of [-1, 1]) GLOW.push({ x: s * (TW / 2 - 0.1), y, s: 0.7, kind: 'gi' });
for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI; GLOW.push({ x: Math.cos(a) * (TOPR - 0.14), y: TOPY + Math.sin(a) * (TOPR - 0.14), s: 0.6, kind: 'gi' }); }
for (const T of [SL.tri, SR.tri]) GLOW.push({ x: (T[0][0] + T[1][0] + T[2][0]) / 3, y: (T[0][1] + T[1][1] + T[2][1]) / 3, s: 0.8, kind: 'gi' });
BUMP.forEach(b => GLOW.push({ x: b.x, y: b.y, s: 0.75, kind: 'bump', b }));
FLASH.forEach(f => GLOW.push({ x: f.x, y: f.y, s: 1.1, kind: 'flash', f }));
const glowTex = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), GLOW.length);
{ const o = new THREE.Object3D(); GLOW.forEach((G, i) => { o.position.copy(W3(G.x, G.y, 0.006)); o.scale.setScalar(G.s); o.updateMatrix(); glows.setMatrixAt(i, o.matrix); glows.setColorAt(i, new THREE.Color(0, 0, 0)); }); glows.renderOrder = 2; scene.add(glows); }

// the disco ball: drops out of the dark in PINHEAD MODE and throws coloured spots across the table
const DISCO = { g: new THREE.Group(), n: 48 };
{
  DISCO.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06, flatShading: true, envMapIntensity: 1.4 })); DISCO.g.add(DISCO.ball);
  DISCO.g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 3, 4).translate(0, 1.67, 0), chrome));
  DISCO.g.position.copy(W3(C, 3.25, 4.5)); scene.add(DISCO.g);
  DISCO.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.17).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), DISCO.n);
  DISCO.spots.renderOrder = 3; DISCO.spots.visible = false; scene.add(DISCO.spots);
  DISCO.data = Array.from({ length: DISCO.n }, (_, i) => ({ r: 0.25 + Math.random() * 1.3, a: Math.random() * Math.PI * 2, h: Math.random() }));
  DISCO.data.forEach((d, i) => DISCO.spots.setColorAt(i, new THREE.Color()));
}

// ======================= PLAYFIELD TOYS (visual) =======================
const table = new THREE.Mesh(new THREE.PlaneGeometry(TW, TL + 0.4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.3 }));
table.rotation.x = -Math.PI / 2; table.position.set(0, 0, -(TL + 0.4) / 2 + 0.4); table.receiveShadow = true; scene.add(table);
const slingMat = [-1, 1].map(() => new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5, emissive: new THREE.Color(1, 0.3, 0.1), emissiveIntensity: 0 }));
const LOOK = { rail: chrome, guide: chrome, post: gold, target: new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.25, emissive: 0x402a00 }) };
for (const s of SEG) {
  if (s.look === 'hidden' || s.look === 'sling') continue;
  const len = Math.hypot(s.bx - s.ax, s.by - s.ay), h = s.look === 'target' ? 0.14 : 0.08, wdt = s.look === 'target' ? 0.045 : 0.03;
  const m = new THREE.Mesh(new RoundedBoxGeometry(wdt, h, len + (s.look === 'target' ? 0 : 0.01), 2, Math.min(wdt, h) * 0.45), s.look === 'sling' ? slingMat[s.side < 0 ? 0 : 1] : LOOK[s.look] || chrome);
  m.position.copy(W3((s.ax + s.bx) / 2, (s.ay + s.by) / 2, h / 2)); m.rotation.y = Math.atan2(s.bx - s.ax, -(s.by - s.ay)); m.castShadow = true; scene.add(m); s.mesh = m;
}
{ const g = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, Math.hypot(GATE.bx - GATE.ax, GATE.by - GATE.ay)), gold); g.position.copy(W3((GATE.ax + GATE.bx) / 2, (GATE.ay + GATE.by) / 2, 0.06)); g.rotation.y = Math.atan2(GATE.bx - GATE.ax, -(GATE.by - GATE.ay)); scene.add(g); }
// white posts with red rubber rings (instanced): at the sling corners and under every plastic corner
const POSTS = [];
for (const dx of [-0.3, 0, 0.3]) POSTS.push([C + dx, 3.5, 0.1], [C + dx, 3.78, 0.1]);
// vertex clustering: merge every vertex in the same grid cell, drop collapsed triangles. The heads are tiny on screen,
// so a few thousand triangles look the same as fifty thousand.
function decimate(geo, cells = 44) {
  const P = geo.attributes.position, UV = geo.attributes.uv; geo.computeBoundingBox(); const bb = geo.boundingBox, size = bb.getSize(new THREE.Vector3()), cs = Math.max(size.x, size.y, size.z) / cells;
  const map = new Map(), remap = new Int32Array(P.count), pos = [], uv = [], cnt = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), key = Math.floor((x - bb.min.x) / cs) + Math.floor((y - bb.min.y) / cs) * 4096 + Math.floor((z - bb.min.z) / cs) * 16777216;
    let k = map.get(key); if (k === undefined) { k = cnt.length; map.set(key, k); pos.push(0, 0, 0); cnt.push(0); if (UV) uv.push(UV.getX(i), UV.getY(i)); }
    pos[k * 3] += x; pos[k * 3 + 1] += y; pos[k * 3 + 2] += z; cnt[k]++; remap[i] = k;
  }
  for (let k = 0; k < cnt.length; k++) { pos[k * 3] /= cnt[k]; pos[k * 3 + 1] /= cnt[k]; pos[k * 3 + 2] /= cnt[k]; }
  const src = geo.index.array, idx = [];
  for (let t = 0; t < src.length; t += 3) { const a = remap[src[t]], b = remap[src[t + 1]], c = remap[src[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (UV) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx); out.computeVertexNormals(); return out;
}
// merge every static mesh that shares a plain material (chrome, gold, wood, plastic, rubber) into one mesh per
// material: ~80 fewer draw calls per pass, which is most of the per-frame cost
function mergeStatic(exclude) {
  const plain = [chrome, gold, wood, black, whitePlastic, rubber], groups = new Map();
  for (const o of [...scene.children]) {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || exclude.has(o) || !plain.includes(o.material)) continue;
    o.updateMatrixWorld(true); let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals(); g.applyMatrix4(o.matrixWorld);
    const key = o.material.uuid + (o.castShadow ? 's' : ''); if (!groups.has(key)) groups.set(key, { m: o.material, cast: o.castShadow, list: [] }); groups.get(key).list.push(g); scene.remove(o);
  }
  for (const { m, cast, list } of groups.values()) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = cast; mesh.receiveShadow = true; scene.add(mesh); }
  return groups.size;
}
function letterTex(ch, fg = '#fff') { return canvasTex(64, 64, g => { g.fillStyle = fg; g.font = `900 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 35); }); }
// drop targets: chunky yellow blocks with the letter printed on both faces
TARGETS.forEach(t => { const face = new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.12, map: canvasTex(128, 104, (g, w, h) => { g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, h); g.lineWidth = 8; g.strokeStyle = INK; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = INK; g.font = `900 78px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.ch, w / 2, h / 2 + 5); }) }); t.face = face; t.s.mesh.material = [face, face, LOOK.target, LOOK.target, LOOK.target, LOOK.target]; });
TARGETS.forEach(t => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: letterTex(t.ch, '#1a0a00'), transparent: true })); m.position.copy(W3(t.cx - 0.05, t.cy, 0.13)); m.rotation.x = -Math.PI / 2; scene.add(m); t.label = m; m.position.y = 0.143; });
LET.forEach(L => { L.m = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), new THREE.MeshBasicMaterial({ map: letterTex(L.ch), color: 0x4a3a66, transparent: true, toneMapped: false })); L.m.rotation.x = -Math.PI / 2; L.m.position.copy(W3(L.x, L.y, 0.004)); scene.add(L.m); });
// pop bumpers: white base, translucent coloured skirt, a starburst cap, and a tiny plaster bust standing on it
const capTex = BUMP.map(b => canvasTex(256, 256, (g, w) => {
  g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.fill();
  for (let i = 0; i < 24; i++) { const a0 = i / 24 * Math.PI * 2, a1 = (i + 0.5) / 24 * Math.PI * 2; g.fillStyle = b.col; g.beginPath(); g.moveTo(w / 2 + Math.cos(a0) * 70, w / 2 + Math.sin(a0) * 70); g.lineTo(w / 2 + Math.cos((a0 + a1) / 2) * 124, w / 2 + Math.sin((a0 + a1) / 2) * 124); g.lineTo(w / 2 + Math.cos(a1) * 70, w / 2 + Math.sin(a1) * 70); g.fill(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, w / 2, 72, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.fillStyle = INK; g.textAlign = 'center'; g.font = `700 22px Georgia, serif`; g.fillText('POINTS', w / 2, w / 2 - 30); g.fillText('WHEN LIT', w / 2, w / 2 + 50); g.font = `900 56px Georgia, serif`; g.fillStyle = '#1a3a8a'; g.fillText('100', w / 2, w / 2 + 20);
}));
const bumpParts = BUMP.map((b, i) => {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 1.05, b.r * 1.1, 0.03, 28), whitePlastic); base.position.copy(W3(b.x, b.y, 0.015)); scene.add(base);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.82, b.r * 0.9, 0.07, 28, 1, true), new THREE.MeshStandardMaterial({ color: b.col, transparent: true, opacity: 0.8, roughness: 0.2, emissive: b.col, emissiveIntensity: 0.3, side: THREE.DoubleSide })); skirt.position.copy(W3(b.x, b.y, 0.065)); scene.add(skirt);
  const capM = new THREE.MeshBasicMaterial({ map: capTex[i], toneMapped: false });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r, 0.025, 32), [whitePlastic, capM, whitePlastic]); cap.position.copy(W3(b.x, b.y, 0.112)); cap.castShadow = true; scene.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r * 0.97, 0.01, 8, 32), chrome); ring.rotation.x = Math.PI / 2; ring.position.copy(W3(b.x, b.y, 0.09)); scene.add(ring);
  return { skirt, capM, ring };
});
loadMiniBust(0.12).then(g => BUMP.forEach(b => { const m = new THREE.Mesh(g, stoneMat('plaster')); m.position.copy(W3(b.x, b.y, 0.125)); m.castShadow = true; scene.add(m); b.bust = m; }));
// spinner (a flat plate on a wire across the orbit lane)
const spinner = new THREE.Group(); { const edge = new THREE.MeshStandardMaterial({ color: 0xff5ad0, metalness: 0.6, roughness: 0.2, emissive: 0x401030 }); spinner.faceMat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.2 }); const p = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.012), [edge, edge, edge, edge, spinner.faceMat, spinner.faceMat]); spinner.add(p); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6), chrome); w.rotation.z = Math.PI / 2; w.position.y = 0.05; spinner.add(w); }
spinner.position.copy(W3(-1.05, SPIN.y, 0.09)); scene.add(spinner);
for (const x of [-1.2, -0.9]) POSTS.push([x, SPIN.y, 0.14]);
// the scoop (the lock)
{ const s = new THREE.Mesh(new THREE.CircleGeometry(SCOOP.r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050307 })); s.position.copy(W3(SCOOP.x, SCOOP.y, 0.003)); scene.add(s); const r = new THREE.Mesh(new THREE.TorusGeometry(SCOOP.r, 0.014, 8, 28), gold); r.rotation.x = Math.PI / 2; r.position.copy(W3(SCOOP.x, SCOOP.y, 0.01)); scene.add(r); }
// the ramp: a clear plastic channel that lifts off the right side, loops over the top and drops into the left inlane
const RAMP = new THREE.CatmullRomCurve3([W3(0.62, 2.55, 0.02), W3(0.66, 3.0, 0.22), W3(0.5, 3.55, 0.42), W3(0.0, 3.85, 0.5), W3(-0.55, 3.7, 0.46), W3(-0.9, 3.2, 0.36), W3(-1.05, 2.4, 0.28), W3(-1.08, 1.7, 0.16), W3(-1.0, 1.32, 0.05)]);
let rampNeon;
{
  // a wireform: two rails under the head and two up the sides, held by hoops
  for (const [off, up] of [[-0.62, 0.2], [0.62, 0.2], [-1.08, 1.1], [1.08, 1.1]]) { const pts = RAMP.getPoints(120).map((p, i) => { const t = RAMP.getTangent(i / 120); const side = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(off * BR); return p.clone().add(side).add(new THREE.Vector3(0, up * BR, 0)); }); scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.009, 6), chrome)); }
  for (let i = 1; i < 14; i++) { const t = i / 14, p = RAMP.getPoint(t), tg = RAMP.getTangent(t); const hoop = new THREE.Mesh(new THREE.TorusGeometry(BR * 1.0, 0.006, 4, 16, Math.PI * 1.1), chrome); hoop.position.copy(p).add(new THREE.Vector3(0, BR, 0)); hoop.lookAt(p.clone().add(tg)); hoop.rotateZ(Math.PI * 0.95); scene.add(hoop); }
  rampNeon = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(RAMP.getPoints(80).map(p => p.clone().add(new THREE.Vector3(0, -0.04, 0)))), 80, 0.01, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.4, 2.8), toneMapped: false })); scene.add(rampNeon);
  for (const t of [0.12, 0.3, 0.5, 0.7, 0.85]) { const p = RAMP.getPoint(t); if (p.y < 0.12) continue; const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, p.y), chrome); post.position.set(p.x, p.y / 2, p.z); scene.add(post); }
}
const flashEl = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;pointer-events:none;z-index:4;mix-blend-mode:screen;opacity:0' }); document.body.append(flashEl);
let flashA = 0; const flashScreen = (col, a = 0.35) => { flashEl.style.background = col; flashA = Math.max(flashA, a); };

// the apron: a metal plate over the drain with the price card and the instructions
{
  const ap = new THREE.Mesh(new THREE.BoxGeometry(LANE_X + TW / 2, 0.2, 0.47), new THREE.MeshStandardMaterial({ color: 0x1b2450, metalness: 0.5, roughness: 0.35 })); ap.position.set((LANE_X - TW / 2) / 2, 0.1, 0.4 - 0.47 / 2); ap.castShadow = ap.receiveShadow = true; scene.add(ap);
  const t = canvasTex(1024, 220, (g, w, h) => {
    g.fillStyle = '#1b2450'; g.fillRect(0, 0, w, h);
    for (const [x0, lines, col] of [[20, ['FOR AMUSEMENT ONLY', '1 PLAY ........ 25¢', '3 PLAYS ... YOUR DIGNITY'], '#fff8e0'], [w - 380, ['HOW TO PLAY', 'N·O·S·E lights the LOCK', '2 LOCKS = MULTIBALL', 'P·I·N·H·E·A·D = PINHEAD MODE'], '#ffe9a8']]) {
      g.fillStyle = col; g.fillRect(x0, 22, 360, h - 44); g.strokeStyle = '#e8402e'; g.lineWidth = 6; g.strokeRect(x0 + 8, 30, 344, h - 60);
      g.fillStyle = INK; g.textAlign = 'center'; lines.forEach((s, i) => { g.font = i ? '700 24px "Courier New", monospace' : `900 30px ${FONT}`; g.fillText(s, x0 + 180, 72 + i * 36); });
    }
    label(g, 'PINHEAD', w / 2 - 40, h / 2, 60, '#ffd23f', INK);
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(LANE_X + TW / 2, 0.47).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 })); top.position.set(ap.position.x, 0.201, ap.position.z); scene.add(top);
}
// flippers and the plunger
const flipMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 });
// a real flipper bat: a tapered, bevelled white body, a red rubber ring around it, a gold pivot cap and a printed decal
function batOutline(sh, len, r1, r2, hole = false) {
  const cb = (r1 - r2) / len, b = Math.acos(Math.max(-1, Math.min(1, cb)));
  if (!hole) { sh.moveTo(len + r2 * Math.cos(-b), r2 * Math.sin(-b)); sh.absarc(len, 0, r2, -b, b, false); sh.lineTo(r1 * Math.cos(b), r1 * Math.sin(b)); sh.absarc(0, 0, r1, b, Math.PI * 2 - b, false); sh.closePath(); }
  else { sh.moveTo(len + r2 * Math.cos(b), r2 * Math.sin(b)); sh.absarc(len, 0, r2, b, -b, true); sh.lineTo(r1 * Math.cos(-b), r1 * Math.sin(-b)); sh.absarc(0, 0, r1, -b, -Math.PI * 2 + b, true); sh.closePath(); }
  return sh;
}
const batDecal = canvasTex(256, 48, (g, w, h) => { g.font = `900 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#fff'; g.strokeText('PINHEAD', w / 2, h / 2 + 2); g.fillStyle = '#d81e3a'; g.fillText('PINHEAD', w / 2, h / 2 + 2); });
function flipper(side, px = side < 0 ? FL.lx : FL.rx, py = FL.y, len = FL.len) {
  const g = new THREE.Group(), r1 = 0.04, r2 = 0.021, H = 0.05;
  const mat = flipMat.clone(); mat.emissive = new THREE.Color(1, 0.55, 0.25); mat.emissiveIntensity = 0;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(batOutline(new THREE.Shape(), len, r1, r2), { depth: H, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3, curveSegments: 16 }).rotateX(-Math.PI / 2), mat);
  body.position.y = -0.02; g.add(body);
  const rs = batOutline(new THREE.Shape(), len, r1 + 0.013, r2 + 0.013); rs.holes.push(batOutline(new THREE.Path(), len, r1 + 0.002, r2 + 0.002, true));
  const ring = new THREE.Mesh(new THREE.ExtrudeGeometry(rs, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 18 }).rotateX(-Math.PI / 2), rubber); ring.position.y = -0.005; g.add(ring);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.012, 20), gold); cap.position.y = H + 0.002; g.add(cap);
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 6), chrome); bolt.position.y = H + 0.01; g.add(bolt);
  const dec = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.62, len * 0.62 * 48 / 256).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: batDecal, transparent: true })); dec.position.set(len * 0.52, H - 0.008 + 0.001, 0); if (side > 0) dec.rotation.y = Math.PI; g.add(dec);
  g.position.copy(W3(px, py, 0.03)); body.castShadow = ring.castShadow = true; scene.add(g);
  return { side, a: FL.rest, w: 0, on: false, g, px, py, len, mat, glow: 0 };
}
// the two main flippers, plus two staggered upper ones like a real machine: one under the orbit exit (left button),
// one by the shooter-lane gate that catches heads coming off the top (right button)
const flips = [flipper(-1), flipper(1), flipper(-1, -0.88, 1.62, 0.34), flipper(1, 0.8, 3.42, 0.3)];
const setFlip = (side, on) => { if (G.tilted) on = false; let any = false; for (const f of flips) if (f.side === side && f.on !== on) { f.on = on; any = true; if (on) f.glow = 1; } if (any) sfx('flipper', on ? .72 : .29, side*.61, on ? 1 : .78); };
const flipDir = (f, a) => f.side < 0 ? [Math.cos(a), Math.sin(a)] : [-Math.cos(a), Math.sin(a)];
const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 12), chrome); plunger.rotation.x = Math.PI / 2; scene.add(plunger);
// out front: the plunger rod, its spring and a red knob; flipper buttons on the cabinet sides
const knob = new THREE.Group(); {
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 10).rotateX(Math.PI / 2), chrome); rod.position.z = -0.12; knob.add(rod);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), new THREE.MeshStandardMaterial({ color: 0xd81e3a, roughness: 0.15, transparent: true, opacity: 0.92, emissive: 0x400008 })); ball.scale.z = 0.8; ball.position.z = 0.1; knob.add(ball);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 24).rotateX(Math.PI / 2), chrome); plate.position.z = -0.005; scene.add(plate); plate.position.set(1.06, -0.12, 0.556);
  knob.position.set(1.06, -0.12, 0.74); scene.add(knob);
}
const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 90 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.62) * 0.026, Math.sin(i * 0.62) * 0.026, i / 89))), 180, 0.004, 5), chrome);
spring.position.set(1.06, -0.12, 0.56); scene.add(spring);
const buttons = [-1, 1].map(s => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd81e3a, roughness: 0.2, emissive: 0xff2040, emissiveIntensity: 0.2 })); b.position.set(s * (TW / 2 + 0.19), -0.14, 0.3); scene.add(b); return b; });
// cabinet side art: flames and a comic head on each side
const sideArt = canvasTex(1024, 256, (g, w, h) => {
  g.fillStyle = '#1b0f30'; g.fillRect(0, 0, w, h);
  for (let x = -40; x < w; x += 60) { const fl = g.createLinearGradient(0, h, 0, h * 0.2); fl.addColorStop(0, '#ffd23f'); fl.addColorStop(0.5, '#e8402e'); fl.addColorStop(1, 'rgba(196,58,154,0)'); g.fillStyle = fl; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 20, h * 0.5, x + 50 + Math.sin(x) * 20, h * (0.15 + 0.15 * Math.abs(Math.sin(x * 0.3)))); g.quadraticCurveTo(x + 50, h * 0.6, x + 90, h); g.fill(); }
  label(g, 'PINHEAD', w * 0.5, h * 0.42, 120, '#ffd23f', INK, -0.04, FONT, 16);
});
{ const m = new THREE.Mesh(new THREE.PlaneGeometry(TW + 0.34, 0.5), new THREE.MeshStandardMaterial({ map: sideArt, roughness: 0.4, emissive: 0xffffff, emissiveMap: sideArt, emissiveIntensity: 0.25 })); m.position.set(0, -0.3, 0.551); scene.add(m); }
for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(TL + 0.85, 0.5), new THREE.MeshStandardMaterial({ map: sideArt, roughness: 0.4, emissive: 0xffffff, emissiveMap: sideArt, emissiveIntensity: 0.25 })); m.rotation.y = sx * Math.PI / 2; m.position.set(sx * ((TW + 0.34) / 2 + 0.002), -0.3, -TL / 2 + 0.1); scene.add(m); }
// plastics: printed, translucent, standing on posts over the slingshots and in the top corners
const plastics = [];
function plasticPiece(pts, h, paint) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), K = 700;
  const tex = canvasTex(Math.ceil((x1 - x0) * K), Math.ceil((y1 - y0) * K), (g, w, hh) => {
    const to = ([x, y]) => [(x - x0) * K, (y1 - y) * K];
    g.save(); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...to(p)) : g.moveTo(...to(p))); g.closePath(); g.clip(); paint(g, w, hh, to); g.restore();
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...to(p)) : g.moveTo(...to(p))); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  });
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), geo = new THREE.ShapeGeometry(shape);
  const uv = geo.attributes.uv, pos = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - x0) / (x1 - x0), (pos.getY(i) - y0) / (y1 - y0));
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.93, roughness: 0.15, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  m.position.y = h; m.renderOrder = 3; scene.add(m); plastics.push(m);
  pts.forEach(([x, y]) => POSTS.push([x, y, h]));
}
function triExpand(T, k) { const cx = (T[0][0] + T[1][0] + T[2][0]) / 3, cy = (T[0][1] + T[1][1] + T[2][1]) / 3; return T.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy); return [x + (x - cx) / d * k, y + (y - cy) / d * k]; }); }
function buildPlastics(F) {
  const sl = (T, flip, pal1, pal2, bgc) => plasticPiece(triExpand(T, 0.035), 0.13, (g, w, h) => {
    g.fillStyle = bgc; g.fillRect(0, 0, w, h); g.globalAlpha = 0.35; sunburst(g, w / 2, h * 0.7, 20, '#fff3b0', bgc, 900); g.globalAlpha = 1;
    face(g, F, flip ? -0.6 : 0.6, pal1, w * (flip ? 0.62 : 0.38), h * 0.58, h * 0.8, false);
    face(g, F, flip ? 0.6 : -0.6, pal2, w * (flip ? 0.38 : 0.62), h * 0.42, h * 0.62, false);
  });
  sl(SL.tri, false, 'skin', 'cyan', '#e8402e'); sl(SR.tri, true, 'skin', 'pink', '#2f8fb3');
  const corner = (pts, yaw, pal, bgc, txt) => plasticPiece(pts, 0.14, (g, w, h) => {
    g.fillStyle = bgc; g.fillRect(0, 0, w, h); g.globalAlpha = 0.3; sunburst(g, w / 2, h / 2, 16, '#fff3b0', bgc, 900); g.globalAlpha = 1;
    face(g, F, yaw, pal, w * (yaw > 0 ? 0.34 : 0.66), h * 0.42, h * 0.72); label(g, txt, w * (yaw > 0 ? 0.3 : 0.7), h * 0.86, 40, '#ffd23f', INK);
  });
  corner([[-TW / 2 + 0.02, 3.72], [-TW / 2 + 0.02, 4.38], [-0.5, 4.38]], 0.6, 'gold', '#c43a9a', 'BONK!');
  corner([[TW / 2 - 0.02, 3.72], [TW / 2 - 0.02, 4.38], [0.5, 4.38]], -0.6, 'red', '#2e8b57', 'OW!');
  // posts (instanced)
  const postM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.02, 1, 10), whitePlastic, POSTS.length), ringM = new THREE.InstancedMesh(new THREE.TorusGeometry(0.026, 0.011, 6, 14), rubber, POSTS.length), o = new THREE.Object3D();
  POSTS.forEach(([x, y, h], i) => { o.position.copy(W3(x, y, h / 2)); o.rotation.set(0, 0, 0); o.scale.set(1, h, 1); o.updateMatrix(); postM.setMatrixAt(i, o.matrix); o.position.copy(W3(x, y, 0.05)); o.rotation.set(Math.PI / 2, 0, 0); o.scale.setScalar(1); o.updateMatrix(); ringM.setMatrixAt(i, o.matrix); });
  postM.castShadow = true; scene.add(postM, ringM);
}
for (const T of [SL.tri, SR.tri]) T.forEach(([x, y]) => POSTS.push([x, y, 0.1]));
const slingRubber = [SL, SR].map((S, i) => {
  const T = S.tri, cx = (T[0][0] + T[1][0] + T[2][0]) / 3, cy = (T[0][1] + T[1][1] + T[2][1]) / 3, pts = [];
  T.forEach(([x, y], k) => { const a0 = Math.atan2(y - cy, x - cx); for (let j = -2; j <= 2; j++) { const a = a0 + j * 0.45; pts.push(W3(x + Math.cos(a) * 0.028, y + Math.sin(a) * 0.028, 0.05)); } });
  const g = new THREE.Group(); g.position.copy(W3(cx, cy, 0)); scene.add(g);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.sub(W3(cx, cy, 0))), true, 'centripetal'), 90, 0.011, 8, true), slingMat[i]); tube.castShadow = true; g.add(tube);
  return { g, n: S.n };
});
// the giant bust toy at the back: it watches the ball, spins on a jackpot and shakes its head when you drain
const BIG = { g: new THREE.Group(), head: null, s: 1.5, spin: 0, shake: 0, scale: 1 };
function buildBigBust(b) {
  const s = BIG.s, plinth = box(0.62, 0.1, 0.34, 0, 0.05, 0, stoneMat('carrara'), BIG.g);
  const sh = new THREE.Mesh(b.shoulders, stoneMat('carrara', { map: b.tex, caps: true })); sh.scale.setScalar(s); sh.position.y = 0.1 - (PLINTH.h - 0.004 - CUT) * s - CUT * s; BIG.g.add(sh);
  BIG.head = makeHead(b); BIG.head.material.color.setScalar(0.72); sh.material.color.setScalar(0.72); plinth.material.color.setScalar(0.72); BIG.head.scale.setScalar(s); BIG.head.rotation.order = 'YXZ'; BIG.head.position.set(b.com.x * s, 0.1 - CUT * s + b.com.y * s, b.com.z * s); BIG.g.add(BIG.head);
  BIG.headY = BIG.head.position.y; BIG.head.castShadow = false;
  // find the nose tip on the scan (frontmost point on the midline), and place the mouth and eyes from it
  { const P = b.head.attributes.position.array; let nose = null; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (Math.abs(x) < 0.03 && y > -0.08 && y < 0.06 && (!nose || z > nose.z)) nose = new THREE.Vector3(x, y, z); }
    BIG.mouth = nose.clone().add(new THREE.Vector3(0, -0.048, -0.012)); BIG.eyes = [-1, 1].map(s => nose.clone().add(new THREE.Vector3(s * 0.033, 0.038, -0.028))); }
  // eye lasers (for the big modes): beams, glowing eyes, and a scorch spot where they land
  const red = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.05, 0.1), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  BIG.lasers = BIG.eyes.map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 6, 1, true).translate(0, 0.5, 0), red()); m.visible = false; scene.add(m); return m; });
  BIG.eyeGlow = BIG.eyes.map(e => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), red()); m.position.copy(e); m.visible = false; BIG.head.add(m); return m; });
  BIG.scorch = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(3, 0.5, 0.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); BIG.scorch.visible = false; scene.add(BIG.scorch);
  BIG.g.position.copy(W3(0, 4.62, -0.02)); scene.add(BIG.g);
  plinth.castShadow = false;
  // a spotlight halo on the curtain behind it
  BIG.halo = new THREE.Mesh(new THREE.CircleGeometry(0.6, 40), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1.6, 1.2, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  BIG.halo.position.set(0, 0.36, BB.z + 0.107); scene.add(BIG.halo); // in front of the curtain, behind the display (same depth as the display made them z-fight)
}

// lightning for BUMPER FRENZY: jagged arcs between the bumper busts, and onto heads that hit them
const BOLT = { n: 160, used: 0, t: 0, zaps: [] };
BOLT.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.016, 0.016, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 2.6, 3.6), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), BOLT.n);
BOLT.mesh.count = 0; BOLT.mesh.frustumCulled = false; scene.add(BOLT.mesh);
function boltPath(a, b, segs, jit) {
  const o = BOLT.o ||= new THREE.Object3D(); let prev = a.clone();
  for (let i = 1; i <= segs && BOLT.used < BOLT.n; i++) {
    const k = i / segs, p = a.clone().lerp(b, k); if (i < segs) p.add(new THREE.Vector3((Math.random() - 0.5) * jit, (Math.random() - 0.3) * jit, (Math.random() - 0.5) * jit));
    o.position.copy(prev).lerp(p, 0.5); o.lookAt(p); o.scale.set(1 + Math.random(), 1 + Math.random(), prev.distanceTo(p)); o.updateMatrix(); BOLT.mesh.setMatrixAt(BOLT.used++, o.matrix); prev = p;
  }
}
const zapTo = (bp, b) => { BOLT.zaps.push({ bp, b, until: app.t + 0.18 }); sfx('ping', 0.4); };

// ======================= GAME STATE =======================
let headProto = null, chat = null, VARIANTS = [];
const balls = [];
const G = { phase: 'intro', score: 0, ballNo: 1, balls: 3, mult: 1, lockLit: false, locked: 0, multiball: false, saveUntil: 0, combo: 0, comboT: 0, best: 0, plunger: null, power: 0, charging: false, msgs: [], spinCount: 0, bumpCount: 0, nose: 0, mode: 0, modeOn: false, frenzy: 0, gi: 1, giT: 1, feedLit: false, tilt: 0, tilted: false, skill: -1, skillUntil: 0, extraLit: false };
try { G.best = +localStorage.getItem('bust-pinball-best') || 0; } catch { }
// the soundtrack follows the table: drift in the shooter lane, a groove in play, its own song for each big mode, silence on TILT
const music = createMusic(mixer, SONGS, STINGS), MUS = { frenzy: false };
function musicTick() {
  const fr = app.t < G.frenzy; if (MUS.frenzy && !fr && !G.modeOn && !G.multiball) music.sting('frenzyEnd'); MUS.frenzy = fr;
  music.mode(G.phase === 'over' || G.tilted ? 'off' : G.modeOn ? 'pinhead' : G.multiball ? 'multi' : fr ? 'frenzy' : G.phase === 'intro' || balls.length === 0 || (G.phase === 'plunger' && balls.length <= 1) ? 'drift' : 'play');
}
$('best').textContent = G.best;
// a soft dark contact shadow under every head, so it never melts into the playfield
const blobGeo = new THREE.PlaneGeometry(BR * 3.4, BR * 3.4).rotateX(-Math.PI / 2), blobMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(10,6,24,.75)'); gr.addColorStop(0.45, 'rgba(10,6,24,.45)'); gr.addColorStop(1, 'rgba(10,6,24,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }), transparent: true, depthWrite: false });
const sparks = new Particles(app, 1200, true), confetti = new Particles(app, 1200, false);
function newBall(x, y, vx = 0, vy = 0) {
  const mesh = headProto.clone(); scene.add(mesh);
  const blob = new THREE.Mesh(blobGeo, blobMat); blob.renderOrder = 1; scene.add(blob);
  const b = { x, y, vx, vy, mesh, blob, alive: true, inLane: false, inRamp: null, still: 0, spinY: 0 };
  balls.push(b); return b;
}
function removeBall(b) { b.alive = false; scene.remove(b.mesh, b.blob); balls.splice(balls.indexOf(b), 1); }
const add = n => { G.score += n * G.mult * (G.multiball ? 2 : 1) * (G.modeOn ? 3 : 1); $('score').textContent = G.score.toLocaleString(); };
function say(msg, t = 1.6, big = false) { G.msgs.push({ msg, t, big, born: app.t }); }
function burst(x, y, n, col, speed = 2, h = 0.1) { const c = new THREE.Color(col).multiplyScalar(2.4); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; sparks.emit(W3(x, y, h), new THREE.Vector3(Math.cos(a) * speed * Math.random(), 0.6 + Math.random(), Math.sin(a) * speed * Math.random()), c, 0.018, 0.4 + Math.random() * 0.3, { grav: 4, drag: 2 }); } }
// light shows: short sequences that take over the inserts (sweep, strobe, rainbow, blackout)
const SHOW = { kind: null, t0: 0, dur: 0 };
const show = (kind, dur = 1.2) => Object.assign(SHOW, { kind, t0: app.t, dur });

// ======================= PHYSICS =======================
const GY = 4.4, E = 0.35;
function collideSeg(b, ax, ay, bx, by, rad, omega = 0, px = 0, py = 0) {
  const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey; let t = ((b.x - ax) * ex + (b.y - ay) * ey) / l2; t = Math.max(0, Math.min(1, t));
  const qx = ax + ex * t, qy = ay + ey * t, dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy);
  if (d >= BR + rad || d < 1e-6) return 0;
  const nx = dx / d, ny = dy / d; b.x = qx + nx * (BR + rad); b.y = qy + ny * (BR + rad);
  const svx = -omega * (qy - py), svy = omega * (qx - px), rvx = b.vx - svx, rvy = b.vy - svy, vn = rvx * nx + rvy * ny;
  if (vn < 0) { b.vx -= (1 + E) * vn * nx; b.vy -= (1 + E) * vn * ny; return { v: -vn, nx, ny }; }
  return { v: 0.0001, nx, ny };
}
const slingFlash = [0, 0];
function stepBall(b, h) {
  if (b.inRamp || b.eaten || b.jump) return;
  b.vy -= GY * h; b.x += b.vx * h; b.y += b.vy * h;
  if (b.vy < 0) collideSeg(b, GATE.ax, GATE.ay, GATE.bx, GATE.by, 0.02);
  for (const s of SEG) {
    if (!s.on) continue;
    const r = collideSeg(b, s.ax, s.ay, s.bx, s.by, 0.02); if (!r) continue;
    if (s.kick && r.v > 0.3) { b.vx += r.nx * s.kick; b.vy += r.ny * s.kick; sfx('knock', 0.8); add(10); SHAKE.v = Math.max(SHAKE.v, 0.012); flash(s.side < 0 ? 2 : 3, 1); slingFlash[s.side < 0 ? 0 : 1] = 1; }
    else if (s.look === 'target' && r.v > 0.8) hitTarget(s);
    else if (r.v > 2.2) sfx('clack', r.v / 8);
  }
  for (const f of flips) {
    const [dx, dy] = flipDir(f, f.a), tx = f.px + dx * f.len, ty = f.py + dy * f.len;
    const r = collideSeg(b, f.px, f.py, tx, ty, 0.035, f.w, f.px, f.py);
    if (r && r.v > 1.5 && Math.abs(f.w) > 1) sfx('kick');
  }
  for (const bp of BUMP) {
    const dx = b.x - bp.x, dy = b.y - bp.y, d = Math.hypot(dx, dy);
    if (d < BR + bp.r) {
      const nx = dx / d, ny = dy / d; b.x = bp.x + nx * (BR + bp.r); b.y = bp.y + ny * (BR + bp.r);
      const vn = b.vx * nx + b.vy * ny; b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; b.vx += nx * 2.4; b.vy += ny * 2.4;
      bp.flash = 1; bp.spin = 22; litBumper(bp); add(app.t < G.frenzy ? 1000 : 100); if (app.t < G.frenzy) zapTo(bp, b); sfx('bumper', 1, bp.x); SHAKE.v = Math.max(SHAKE.v, 0.018); burst(bp.x + nx * bp.r, bp.y + ny * bp.r, 10, bp.col);
      if (++G.bumpCount % 12 === 0) award('BUMPERS');
      if (Math.random() < 0.3) chat.say(['ow', 'hey that\'s me', 'sorry, small me', 'BONK', ...OW], 600);
    }
  }
  // other balls
  for (const o of balls) {
    if (o === b || o.inRamp || o.eaten || o.jump) continue;
    const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
    if (d < 2 * BR && d > 1e-6) { const nx = dx / d, ny = dy / d, push = (2 * BR - d) / 2; b.x += nx * push; b.y += ny * push; o.x -= nx * push; o.y -= ny * push; const rv = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny; if (rv < 0) { b.vx -= rv * nx; b.vy -= rv * ny; o.vx += rv * nx; o.vy += rv * ny; sfx('clack', 0.6); } }
  }
  const sp = Math.hypot(b.vx, b.vy); if (sp > 9) { b.vx *= 9 / sp; b.vy *= 9 / sp; }
  // sensors: H-E-A-D lanes, spinner, ramp, scoop
  for (const L of LET) if (!L.on && Math.hypot(b.x - L.x, b.y - L.y) < 0.09) { if (G.skill >= 0) { if (LET.indexOf(L) === G.skill && app.t < G.skillUntil) skillShot(); G.skill = -1; } L.on = true; add(50); sfx('ping'); if (LET.every(l => l.on)) { add(1000); G.mult = Math.min(6, G.mult + 1); say(`H·E·A·D  X${G.mult}`, 2, true); flash(0); flash(1); show('sweep', 1); chat.say(['that\'s my name!', 'HEAD!!', 'spell it out'], 1200, true); award('LANES'); setTimeout(() => LET.forEach(l => { l.on = false; }), 900); } }
  if (b.x > SPIN.x0 && b.x < SPIN.x1 && Math.abs(b.y - SPIN.y) < 0.05 && Math.abs(b.vy) > 0.5) { SPIN.w = Math.max(SPIN.w, Math.abs(b.vy) * 14); }
  if (b.x > RAMP_IN.x0 && b.x < RAMP_IN.x1 && b.y > RAMP_IN.y0 && b.y < RAMP_IN.y1 && b.vy > 1.8) enterRamp(b, Math.hypot(b.vx, b.vy));
  if (Math.hypot(b.x - SCOOP.x, b.y - SCOOP.y) < SCOOP.r * 0.7 && sp < 3.3 && !b.scooped && !(b.scoopCool > 0)) scoop(b);
}
function stepFlippers(h) { for (const f of flips) { const target = f.on ? FL.up : FL.rest, prev = f.a; f.a += Math.sign(target - f.a) * Math.min(Math.abs(target - f.a), (f.on ? 22 : 14) * h); f.w = (f.a - prev) / h * (f.side < 0 ? 1 : -1); } }

// ======================= RULES =======================
function award(why) { // light the next P-I-N-H-E-A-D letter
  if (G.modeOn) { add(2000); say('PINHEAD +2000', 1.2); return; }
  const L = PH.find(l => !l.on); if (!L) return;
  L.on = true; add(500); show('sweep', 0.9); sfx('bell', 0.7);
  if (PH.every(l => l.on)) return pinheadMode();
  music.sting('letter', PH.filter(l => l.on).length);
  say(PH.map(l => l.on ? l.ch : '·').join(' '), 1.6, true);
}
function pinheadMode() {
  G.modeOn = true; G.mode = app.t + 25; flashScreen('#ff5ad0', 0.5); music.sting('modeStart');
  sfx('win'); setTimeout(() => sfx('cash'), 300); say('PINHEAD MODE', 3, true); toast('PINHEAD MODE · everything x3', 1800); show('rainbow', 2.5);
  chat.say(['why is my big head so small', 'PINHEAD MODE', 'everything x3!!', 'I\'m GOLD now'], 1800, true); confettiCannon(); fireworks(4); flash(0); flash(1); flash(2); flash(3);
}
function hitTarget(s) {
  const t = TARGETS.find(t => t.s === s); if (!t || t.down) return;
  t.down = true; s.on = false; t.s.mesh.visible = false; t.label.visible = false; add(250); sfx('knock', 1); burst(t.cx, t.cy, 14, '#ffd23f');
  G.nose = TARGETS.filter(t => t.down).length;
  if (TARGETS.every(t => t.down)) {
    add(1500); G.lockLit = true; music.sting('lockLit'); setTimeout(sneeze, 700); say('N·O·S·E  LOCK IS LIT', 2.2, true); chat.say(['I can smell victory', 'NOSE!!', 'lock is lit!'], 1300, true); flash(1); flash(0); show('strobe', 0.8); award('NOSE');
    setTimeout(() => TARGETS.forEach(t => { t.down = false; t.s.on = true; t.s.mesh.visible = true; t.label.visible = true; }), 2500);
  } else say(['N', 'NO', 'NOS', 'NOSE'][G.nose - 1] + '...', 1);
}
function litBumper(bp) {
  if (bp.lit || G.feedLit) return; bp.lit = true;
  if (BUMP.every(q => q.lit)) { G.feedLit = true; music.sting('feed'); BUMP.forEach(q => { q.lit = false; }); say('FEED THE HEAD', 2, true); show('sweep', 0.8); chat.say(['I\'m hungry', 'feed me the ramp', 'snack time'], 1300, true); }
}
function skillShot() { flashScreen('#5ae8ff', 0.35); music.sting('skill'); fireworks(2); add(5000); say('SKILL SHOT  +5000', 2, true); show('rainbow', 1); sfx('win'); BIG.spin += Math.PI * 2; chat.say(['nailed it', 'SKILL SHOT', 'that was on purpose'], 1100, true); }
// the giant bust eats a head off the ramp, chews it, and spits it back onto the table
const mouthPos = () => BIG.head.localToWorld(BIG.mouth.clone());
function spit(b) {
  b.eaten = null; b.mesh.visible = b.blob.visible = true; b.mesh.scale.copy(headProto.scale);
  b.x = C + (Math.random() - 0.5) * 0.4; b.y = 3.3; b.vx = (Math.random() - 0.5) * 2; b.vy = -2.5;
  add(5000); sfx('kick'); sfx('thud', 0.7); burst(b.x, b.y, 40, '#ffffff', 3, 0.3); SHAKE.v = 0.05; BIG.chew = 0;
  G.frenzy = app.t + 15; music.sting('spit'); setTimeout(() => { say('BUMPER FRENZY', 2, true); music.sting('frenzy'); }, 2300);
  say('TASTES LIKE MARBLE', 2.2, true); chat.say(['PTOOEY', 'tastes like me', 'needs salt', 'spat out. again.'], 1200, true); award('EAT');
}
const JUMP_TO = [[C, 1.95], [0.15, 1.7], [-0.42, 1.95]];
function land(b) {
  const to = b.jump.to; b.jump = null; b.x = to.x; b.y = -to.z; b.vx = (Math.random() - 0.5) * 1.6; b.vy = -1.2;
  SHAKE.v = 0.1; music.sting('land'); flashScreen('#ffffff', 0.3); burst(b.x, b.y, 40, '#ffd23f', 3, 0.05); sfx('thud', 1); sfx('clack', 1); add(7500); fireworks(2); BIG.spin += Math.PI * 2;
  say('STUCK THE LANDING', 2, true); chat.say(['10/10', 'nailed it. face first.', 'I believe I can fly'], 1200, true); award('JUMP');
}
function fireworks(n = 3) {
  for (let k = 0; k < n; k++) setTimeout(() => {
    const p = W3((Math.random() - 0.5) * 2, 1.4 + Math.random() * 2.6, 1.1 + Math.random() * 0.9), c = new THREE.Color().setHSL(Math.random(), 1, 0.6).multiplyScalar(2.5);
    for (let i = 0; i < 70; i++) sparks.emit(p.clone(), new THREE.Vector3().randomDirection().multiplyScalar(1.1 + Math.random() * 0.4), c, 0.02, 0.9 + Math.random() * 0.4, { grav: 1.5, drag: 1.2 });
    sfx('plip', 0.7);
  }, k * 260);
}
// the giant bust sneezes: a big head-jerk, a mist off its nose, and every head on the table gets blown up the playfield
function sneeze() {
  if (!BIG.head) return; BIG.sneeze = 1; music.sting('sneeze'); SHAKE.v = 0.12; flashScreen('#ffffff', 0.3); sfx('thud', 1); sfx('whoosh', 1);
  say('ACHOO!', 1.6, true); chat.say(['bless me', 'excuse me', 'sorry. marble dust.', 'gesundheit (to me)'], 1200, true);
  const m = mouthPos(); for (let i = 0; i < 90; i++) sparks.emit(m.clone(), new THREE.Vector3((Math.random() - 0.5) * 2.2, -0.3 + Math.random() * 0.5, 1 + Math.random() * 2.5), mistC, 0.025, 0.8, { grav: 1, drag: 1.5 });
  for (const b of balls) if (!b.inRamp && !b.eaten && !b.jump && !b.hold && b !== G.plunger) { b.vy += 2.6 + Math.random(); b.vx += (Math.random() - 0.5) * 1.5; }
}
function nudge() {
  if (G.tilted || G.phase !== 'play') return;
  G.tilt += 1; SHAKE.v = 0.07; sfx('thud', 0.8);
  const dx = (Math.random() - 0.5) * 1.4; for (const b of balls) if (!b.inRamp && !b.eaten && !b.jump && !b.hold && b !== G.plunger) { b.vx += dx; b.vy += 0.7; }
  if (G.tilt > 3.2) { G.tilted = true; flips.forEach(f => { f.on = false; }); say('T I L T', 99, true); music.sting('tilt'); show('out', 99); flashScreen('#ff2020', 0.5); sfx('fail'); chat.say(['you TILTED me', 'rude.', 'my face!! my dignity!!'], 1500, true); }
  else if (G.tilt > 2.1) { say('DANGER', 1.2, true); music.sting('danger'); chat.say(['careful...', 'stop shaking me', 'easy!!'], 900, true); }
}
function enterRamp(b, speed) {
  b.inRamp = { t: 0, speed: Math.max(1.6, speed * 0.55) };
  if (G.feedLit) { b.inRamp.eat = true; G.feedLit = false; } else if (G.jumpLit) { b.inRamp.jump = true; G.jumpLit = false; }
  G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3.5;
  const pts = 500 * G.combo; add(pts); sfx('whoosh', 1); flash(1, 1); BIG.spin += Math.PI * 2;
  say(G.combo > 1 ? `RAMP COMBO X${G.combo}` : 'RAMP!', 1.5, G.combo > 1); if (G.combo > 1) music.sting('combo', G.combo); if (G.combo >= 3) chat.say(['I\'m flying', 'COMBO!!', 'again! again!'], 900, true);
  if (G.combo >= 3 && !G.jumpLit && !b.inRamp.jump) { G.jumpLit = true; setTimeout(() => { say('HEAD JUMP IS LIT', 1.8, true); music.sting('jumpLit'); }, 1600); }
  award('RAMP');
}
function scoop(b) {
  b.scooped = true;
  if (G.lockLit && !G.multiball) {
    G.locked++; G.lockLit = false; removeBall(b); sfx('sink'); flash(2); flash(3); show('sweep', 1.2);
    if (G.locked >= 2) { startMultiball(); }
    else { say(`HEAD ${G.locked} LOCKED`, 2, true); music.sting('locked', G.locked); chat.say(['wait, where did I go', 'locked in. cosy.', 'save me a seat'], 1300, true); setTimeout(() => serve(), 900); }
  } else {
    if (G.extraLit) { G.extraLit = false; G.balls++; $('balls').textContent = G.balls; say('EXTRA HEAD', 2.5, true); music.sting('extra'); sfx('cash'); show('rainbow', 1.2); chat.say(['another me!', 'EXTRA HEAD', 'I\'m multiplying'], 1300, true); }
    add(G.multiball ? 5000 : 300); sfx('ping'); if (G.multiball) { say('JACKPOT!!', 2, true); jackpot(); } else award('SCOOP');
    b.x = SCOOP.x; b.y = SCOOP.y; b.vx = 0; b.vy = 0; b.hold = 0.6;
  }
}
function startMultiball() {
  G.multiball = true; G.locked = 0; flashScreen('#7cf2c8', 0.4); music.sting('multiball'); sfx('win'); setTimeout(() => sfx('cash'), 350);
  say('M U L T I B A L L', 3, true); toast('MULTIBALL', 1600); show('rainbow', 3);
  chat.say(['THERE ARE THREE OF ME', 'oh no. oh YES.', 'so many of me', 'why is one of me jade'], 2000, true);
  for (let i = 0; i < 3; i++) setTimeout(() => { const nb = newBall(SCOOP.x, SCOOP.y, 1.8 + Math.random(), -0.5 - Math.random()), v = VARIANTS[1 + Math.floor(Math.random() * (VARIANTS.length - 1))]; nb.mat = v.m; if (i === 0) say(`${v.name} ME`, 1.4, true); burst(SCOOP.x, SCOOP.y, 30, '#ffd23f', 3); sfx('kick'); }, 300 + i * 650);
  G.saveUntil = app.t + 6;
  confettiCannon();
}
function jackpot() { flashScreen('#ffd23f', 0.45); music.sting('jackpot'); flash(0); flash(1); flash(2); flash(3); show('strobe', 1.2); BIG.spin += Math.PI * 4; confettiCannon(); fireworks(3); chat.say(['JACKPOT', 'I\'M RICH (in points)', 'the lights!!'], 1200, true); }
function confettiCannon() { const c = new THREE.Color(); for (const sx of [-1, 1]) for (let i = 0; i < 80; i++) { c.setHSL(Math.random(), 0.9, 0.6); confetti.emit(W3(sx * 1.1, 0.4, 0.3), new THREE.Vector3(-sx * (0.5 + Math.random() * 1.5), 2 + Math.random() * 3, -(1 + Math.random() * 3)), c.clone(), 0.03, 2.2, { grav: 4, drag: 0.7, alpha: 1 }); } }
function serve() { // a fresh head waits in the shooter lane
  const b = newBall(1.06, 0.3); G.plunger = b; G.phase = 'plunger'; G.saveUntil = 0;
  const open = LET.map((l, i) => l.on ? -1 : i).filter(i => i >= 0); G.skill = open.length ? open[Math.floor(Math.random() * open.length)] : -1;
}
function drained(b) {
  removeBall(b);
  if (G.tilted && balls.length === 0 && !G.plunger) { G.tilted = false; G.tilt = 0; SHOW.kind = null; G.msgs.length = 0; G.saveUntil = 0; G.saveArmed = false; }
  if (balls.length > 0 || G.plunger) { if (G.multiball && balls.length === 1) { G.multiball = false; say('multiball over', 1.5); } return; }
  if (app.t < G.saveUntil && !G.saveUsed) { G.saveUsed = true; G.saveUntil = 0; say('HEAD SAVED', 1.8, true); music.sting('saved'); show('strobe', 0.6); chat.say(['saved!', 'second chance', 'phew'], 1000, true); return serve(); }
  G.multiball = false; G.mult = 1; G.saveUsed = false; G.balls--; $('balls').textContent = G.balls; sfx('fail'); music.sting('drain'); show('out', 1.3); BIG.shake = 1.2;
  chat.say(['DRAIN', 'nooo the gutter', 'flippers?? hello??', 'I slipped'], 1300, true);
  say(G.balls > 0 ? `HEAD ${4 - G.balls} OF 3` : 'GAME OVER', 2.2, true);
  if (G.balls <= 0) return setTimeout(gameOver, 1500);
  G.ballNo++; setTimeout(serve, 1400);
}
function launch() {
  const b = G.plunger; if (!b) return;
  b.vy = 5.4 + G.power * 4.3; b.vx = 0; G.plunger = null; G.phase = 'play'; G.skillUntil = app.t + 4; if (!G.saveUsed) G.saveUntil = Math.max(G.saveUntil, app.t + 3); G.saveArmed = false;
  sfx('spring', .86, .62); music.sting('launch'); chat.say(['LAUNCH', 'wheee', 'here we go again'], 800);
}

// ======================= LEADERBOARD (arcade names, up to 8 characters) =======================
async function gameOver() {
  G.phase = 'over';
  const s = G.score, nb = s > G.best; if (nb) { G.best = s; try { localStorage.setItem('bust-pinball-best', s); } catch { } $('best').textContent = s.toLocaleString(); }
  const ok = await Board.qualifies('pinball', s); music.sting(ok || nb ? 'highscore' : 'gameover');
  const list = async () => (await Board.top('pinball')).map((e, i) => `<li><b>${String(i + 1).padStart(2, ' ')}.</b> ${e.name} <span>${e.score.toLocaleString()}</span></li>`).join('') || '<li>no scores yet</li>';
  const scope = Board.isGlobal() ? 'world' : 'this browser';
  if (ok) {
    say('ENTER NAME', 99, true);
    card(`<h2>${s.toLocaleString()}</h2><p>high score! enter your name</p><input id="ini" maxlength="${Board.NAME_MAX}" autocomplete="off" value="${Board.lastInitials()}" style="font:700 34px Impact,monospace;width:8em;max-width:100%;text-align:center;text-transform:uppercase;letter-spacing:.1em;background:#111;color:#ff8a1a;border:2px solid #ff8a1a;border-radius:8px;padding:4px 0;margin:6px 0">`,
      [['save', async () => { const v = document.getElementById('ini').value; Board.rememberInitials(v); await Board.submit('pinball', v, s); showBoard(); }], ['skip', showBoard]]);
    setTimeout(() => document.getElementById('ini')?.focus(), 100);
  } else showBoard();
  async function showBoard() {
    say('GAME OVER', 99, true);
    card(`<h2>${s.toLocaleString()}</h2><p>${nb ? 'new personal best!' : `your best ${G.best.toLocaleString()}`}</p><ol class="board">${await list()}</ol><p style="opacity:.5">top 10 · ${scope}</p>`,
      [['play again', () => location.reload()], ['other games', () => { location.href = document.getElementById('back')?.href || './'; }]]);
  }
}

// ======================= INPUT =======================
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (keys.has(e.code)) return; keys.add(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ShiftLeft') setFlip(-1, true);
  if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ShiftRight') setFlip(1, true);
  if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyN') { e.preventDefault(); nudge(); }
  if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') { e.preventDefault(); if (G.plunger) { G.charging = true; G.power = 0; } }
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ShiftLeft') setFlip(-1, false);
  if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ShiftRight') setFlip(1, false);
  if ((e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') && G.charging) { G.charging = false; launch(); }
});
const pointers = new Map(), el = app.renderer.domElement;
el.addEventListener('pointerdown', e => {
  el.setPointerCapture(e.pointerId);
  if (G.plunger && e.clientX > innerWidth * 0.62) { G.charging = true; G.power = 0; pointers.set(e.pointerId, 'plunger'); return; }
  const f = e.clientX < innerWidth / 2 ? -1 : 1; setFlip(f, true); pointers.set(e.pointerId, f);
});
// look up / look down: move the mouse toward the top of the screen and the view tilts up to the backbox (backglass,
// display, bust); toward the bottom and it tilts down to the front of the cabinet (apron, plunger, coin door)
const LOOKUP = { want: 0, k: 0, downWant: 0, down: 0 };
const CAM_DOWN = { pos: [0.2, 1.05, 2.05], look: [0.25, -0.2, 0.1] };
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  LOOKUP.want = Math.max(0, Math.min(1, (innerHeight * 0.24 - e.clientY) / (innerHeight * 0.16)));
  LOOKUP.downWant = Math.max(0, Math.min(1, (e.clientY - innerHeight * 0.76) / (innerHeight * 0.16)));
});
document.documentElement.addEventListener('mouseleave', () => { LOOKUP.want = LOOKUP.downWant = 0; });
addEventListener('blur', () => { LOOKUP.want = LOOKUP.downWant = 0; });
const up = e => { const w = pointers.get(e.pointerId); pointers.delete(e.pointerId); if (w === 'plunger') { G.charging = false; launch(); } else if (w !== undefined) setFlip(w, [...pointers.values()].includes(w)); };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

// ======================= DMD DRAWING =======================
const DMDFACE = { n: 24, px: null };
function dmdSprite(g, x, y, flip = false) { const F = DMDFACE; if (!F.px) return; for (let j = 0; j < F.n; j++) for (let i = 0; i < F.n; i++) { const v = F.px[j * F.n + (flip ? F.n - 1 - i : i)]; if (v) { g.fillStyle = v > 1 ? '#fff' : '#777'; g.fillRect(x + i, y + j, 1, 1); } } g.fillStyle = '#fff'; }
function drawDMD(t) {
  const g = dmdLogic.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, DMD.W, DMD.H);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  while (G.msgs.length && app.t - G.msgs[0].born > G.msgs[0].t) G.msgs.shift();
  const m = G.msgs[G.msgs.length - 1], attract = G.phase === 'plunger' && G.score === 0;
  if (m) {
    if (m.big && Math.floor(t * 8) % 2) { g.fillRect(0, 0, DMD.W, 2); g.fillRect(0, DMD.H - 2, DMD.W, 2); }
    g.font = `bold ${m.big ? 15 : 12}px monospace`; const w = g.measureText(m.msg).width, faces = m.big && w < DMD.W - 54;
    if (faces) { const bob = Math.abs(Math.sin(t * 9)) * 3; dmdSprite(g, 1, 5 - bob); dmdSprite(g, DMD.W - 25, 5 - Math.abs(Math.sin(t * 9 + 1.5)) * 3, true); }
    g.fillText(m.msg, DMD.W / 2 + (m.big ? Math.sin(t * 30) * 0.6 : 0), DMD.H / 2 + 1);
  } else if (attract) {
    const page = Math.floor(t / 3) % 4;
    if (page === 0) { dmdSprite(g, 2 + Math.sin(t * 2) * 2, 4); dmdSprite(g, DMD.W - 26 - Math.sin(t * 2) * 2, 4, true); g.font = 'bold 17px monospace'; g.fillText('PINHEAD', DMD.W / 2, 13); g.font = '8px monospace'; g.fillText('CHISEL & CO.', DMD.W / 2, 27); }
    else if (page === 1) { g.font = 'bold 8px monospace'; g.fillText('HIGH SCORES', DMD.W / 2, 5); g.font = '8px monospace'; (G.board || []).slice(0, 3).forEach((e, i) => { g.textAlign = 'left'; g.fillText(`${i + 1} ${e.name}`, 14, 14 + i * 8); g.textAlign = 'right'; g.fillText(e.score.toLocaleString(), DMD.W - 14, 14 + i * 8); }); if (!(G.board || []).length) g.fillText('BE THE FIRST', DMD.W / 2, 19); g.textAlign = 'center'; }
    else if (page === 2) { g.font = 'bold 14px monospace'; g.fillText('PRESS SPACE', DMD.W / 2, 10); g.font = '9px monospace'; g.fillText('TO LAUNCH YOUR HEAD', DMD.W / 2, 24); }
    else { const k = (t % 3) / 3; dmdSprite(g, -24 + k * (DMD.W + 24), 4 + Math.abs(Math.sin(t * 6)) * -3); g.font = 'bold 9px monospace'; g.fillText('FREE PLAY', DMD.W / 2, 27); }
  } else if (app.t < G.frenzy && !attract) {
    g.font = 'bold 12px monospace'; g.fillText('BUMPER FRENZY', DMD.W / 2, 8); g.font = 'bold 13px monospace'; g.fillText(G.score.toLocaleString(), DMD.W / 2, 20); g.fillRect(4, 28, (DMD.W - 8) * Math.max(0, (G.frenzy - app.t) / 15), 3);
  } else if (G.modeOn) {
    g.font = 'bold 11px monospace'; g.fillText('PINHEAD MODE  X3', DMD.W / 2, 8); g.font = 'bold 14px monospace'; g.fillText(G.score.toLocaleString(), DMD.W / 2, 20);
    g.fillRect(4, 28, (DMD.W - 8) * Math.max(0, (G.mode - app.t) / 25), 3);
  } else {
    g.font = 'bold 16px monospace'; g.fillText(G.score.toLocaleString(), DMD.W / 2, 13);
    g.font = '8px monospace'; g.textAlign = 'left'; g.fillText(`HEAD ${Math.min(3, 4 - G.balls)}`, 2, 27); g.textAlign = 'right'; g.fillText(G.mult > 1 ? `X${G.mult}` : (G.lockLit ? 'LOCK LIT' : `LOCKED ${G.locked}`), DMD.W - 2, 27);
    g.textAlign = 'center'; g.fillText(PH.map(l => l.on ? l.ch : '.').join(''), DMD.W / 2, 27);
  }
  if ((G.multiball || G.modeOn) && !(m && m.big)) { // little busts bouncing along the bottom
    for (let k = 0; k < 3; k++) { const bx = 20 + k * 44 + Math.sin(t * 2 + k) * 6, by = 26 - Math.abs(Math.sin(t * 7 + k * 1.3)) * 8, hs = G.modeOn ? 1 : 3; g.fillRect(bx - hs, by - 4 - hs * 1.5, hs * 2, hs * 2); g.fillRect(bx - 6, by - 1, 12, 4); }
  }
  if (m && m.big && /JACKPOT|M U L T I|PINHEAD MODE|LANDING|MARBLE/.test(m.msg)) { const k = (t * 3) % 1; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = 4 + k * 70; g.fillRect(DMD.W / 2 + Math.cos(a) * r, DMD.H / 2 + Math.sin(a) * r * 0.4, 2, 2); } }
  // logical pixels -> round dots in three brightness levels
  const px = g.getImageData(0, 0, DMD.W, DMD.H).data;
  for (let y = 0; y < DMD.H; y++) for (let x = 0; x < DMD.W; x++) {
    const v = px[(y * DMD.W + x) * 4], c = DCOL[v > 170 ? 2 : v > 70 ? 1 : 0];
    for (let j = 0; j < 4; j++) { let o = ((127 - (y * 4 + j)) * 512 + x * 4) * 4; for (let i = 0; i < 4; i++, o += 4) { if (DOT[j][i]) { dmdData[o] = c[0]; dmdData[o + 1] = c[1]; dmdData[o + 2] = c[2]; } else { dmdData[o] = 10; dmdData[o + 1] = 3; dmdData[o + 2] = 0; } dmdData[o + 3] = 255; } }
  }
  dmdTex.needsUpdate = true;
}

// ======================= LIGHTS =======================
const tc = new THREE.Color(), WARM = new THREE.Color(1.0, 0.62, 0.28);
function lights(t, dt) {
  const mb = G.multiball, mode = G.modeOn, wild = mb || mode;
  const sp = SHOW.kind && app.t - SHOW.t0 < SHOW.dur ? (app.t - SHOW.t0) / SHOW.dur : -1, kind = sp >= 0 ? SHOW.kind : null;
  G.giT = kind === 'out' ? 0.12 : 1; G.gi += (G.giT - G.gi) * Math.min(1, dt * (kind === 'out' ? 12 : 3));
  const gi = G.gi * (kind === 'strobe' ? (Math.floor(t * 16) % 2 ? 1.5 : 0.4) : 1);
  // bulbs
  for (let i = 0; i < BULBS.length; i++) {
    if (wild) tc.setHSL((i * 0.05 + t * 1.2) % 1, 1, 0.55).multiplyScalar(1.5 * (0.5 + 0.5 * Math.sin(t * 18 + i)));
    else { const chase = ((i + Math.floor(t * 10)) % 5) === 0; tc.setRGB(chase ? 2.1 : 0.95, chase ? 1.6 : 0.62, chase ? 0.6 : 0.24); }
    bulbs.setColorAt(i, tc.multiplyScalar(gi));
  }
  bulbs.instanceColor.needsUpdate = true;
  // inserts: what the rules say, unless a light show has the table
  const blink = Math.floor(t * 5) % 2 === 0, fast = Math.floor(t * 12) % 2 === 0;
  insert('spin').state = 'blink'; insert('ramp').state = G.comboT > 0 ? 'fast' : 'blink'; insert('lock').state = G.lockLit ? 'fast' : 'off'; insert('nose').state = G.lockLit ? 'on' : 'blink';
  insert('save').state = app.t < G.saveUntil ? 'fast' : 'off'; insert('jackpot').state = mb ? 'fast' : 'off';
  insert('feed').state = G.feedLit ? 'fast' : 'off'; insert('ramp').state = G.jumpLit ? 'fast' : insert('ramp').state; insert('extra').state = G.extraLit ? 'fast' : 'off';
  for (let m = 2; m <= 6; m++) insert('x' + m).state = G.mult >= m ? 'on' : G.mult + 1 === m ? 'blink' : 'off';
  const nextPH = PH.findIndex(l => !l.on);
  PH.forEach((L, i) => { insert('ph' + i).state = mode ? 'chase' : L.on ? 'on' : i === nextPH ? 'blink' : 'off'; });
  const attract = G.phase === 'plunger' && G.score === 0;
  for (const ins of INSERTS) {
    let on = ins.state === 'on' || (ins.state === 'blink' && blink) || (ins.state === 'fast' && fast) || (ins.state === 'chase' && Math.floor(t * 14 - ins.x * 10) % 3 === 0);
    if (attract) on = Math.sin(t * 4 - ins.y * 3) > 0.3;
    let k = on ? 1 : 0.1; ins.cur.setRGB(...ins.c);
    if (kind === 'sweep') k = Math.abs(ins.y - sp * 4.6) < 0.45 ? 1.3 : 0.06;
    else if (kind === 'strobe') k = fast ? 1.3 : 0.05;
    else if (kind === 'rainbow' || (mode && ins.id.startsWith('ph'))) { ins.cur.setHSL((ins.y * 0.3 + ins.x * 0.2 + t * 1.5) % 1, 1, 0.5).multiplyScalar(3); k = kind === 'rainbow' ? 1 : k; }
    else if (kind === 'out') k = 0.03;
    ins.cur.multiplyScalar(k); ins.mesh.material.color.copy(ins.cur);
  }
  FLASH.forEach(f => { f.v = Math.max(0, f.v - dt * 3); f.m.material.color.setRGB(...f.c.map(v => 0.12 + v * f.v)); });
  BUMP.forEach((b, i) => { b.flash = Math.max(0, b.flash - dt * 3.6); const P = bumpParts[i]; P.ring.position.y = 0.09 - Math.min(1, b.flash * 1.6) * 0.06; P.capM.color.setScalar(0.85 * gi + b.flash * 1.6); P.skirt.material.emissiveIntensity = 0.25 * gi + b.flash * 2.5; if (b.bust) { b.bust.scale.setScalar(1 + b.flash * 0.25); b.spin = (b.spin || 0) * Math.exp(-dt * 2.5); b.bust.rotation.y += b.spin * dt; } if (b.lit) P.capM.color.setRGB(1.6, 1.3, 0.7); });
  slingFlash.forEach((v, i) => { slingFlash[i] = Math.max(0, v - dt * 5); slingMat[i].emissiveIntensity = slingFlash[i] * 3; const R = slingRubber[i], k = Math.sin(Math.min(1, slingFlash[i]) * Math.PI) * 0.03; R.g.position.copy(W3((SL.tri[0][0] + SL.tri[1][0] + SL.tri[2][0]) / 3 * (i ? 0 : 1) + (SR.tri[0][0] + SR.tri[1][0] + SR.tri[2][0]) / 3 * (i ? 1 : 0) + R.n[0] * k, (i ? (SR.tri[0][1] + SR.tri[1][1] + SR.tri[2][1]) : (SL.tri[0][1] + SL.tri[1][1] + SL.tri[2][1])) / 3 + R.n[1] * k, 0)); });
  LET.forEach((L, i) => { const sk = i === G.skill && (G.phase === 'plunger' || app.t < G.skillUntil); if (sk) L.m.material.color.setRGB(fast ? 0.4 : 0.1, fast ? 3 : 0.6, fast ? 3 : 0.6); else L.m.material.color.setRGB(L.on ? 3 : 0.3, L.on ? 2.4 : 0.23, L.on ? 0.4 : 0.4); });
  // glow pools
  GLOW.forEach((Gw, i) => {
    if (Gw.kind === 'ins') tc.copy(Gw.ins.cur).multiplyScalar(0.22);
    else if (Gw.kind === 'gi') { if (wild) tc.setHSL((t * 0.6 + Gw.y * 0.2) % 1, 1, 0.5).multiplyScalar(0.4); else tc.copy(WARM).multiplyScalar(0.3); tc.multiplyScalar(gi); }
    else if (Gw.kind === 'bump') tc.set(Gw.b.col).multiplyScalar(0.08 * gi + Gw.b.flash * 0.7);
    else tc.setRGB(...Gw.f.c).multiplyScalar(Gw.f.v * 0.3);
    glows.setColorAt(i, tc);
  });
  glows.instanceColor.needsUpdate = true;
  table.material.emissiveIntensity = 0.18 * gi; if (wild) table.material.emissive.setHSL((t * 0.25) % 1, 0.5, 0.75); else table.material.emissive.setRGB(1, 0.93, 0.82);
  plastics.forEach(p => { p.material.emissiveIntensity = 0.28 * gi; });
  rampNeon.material.color.setRGB(0.3, 2.4, 2.8).multiplyScalar(G.comboT > 0 ? 1.4 + Math.sin(t * 20) * 0.6 : gi);
  bgMat.color.setScalar(wild ? 0.66 + 0.1 * Math.sin(t * 14) : 0.72 + 0.04 * Math.sin(t * 2));
  coin.forEach((c, i) => c.material.color.setRGB(Math.floor(t * 2 + i) % 2 ? 2.6 : 0.6, 0.2, 0.2));
  startBtn.material.color.setRGB(G.phase === 'over' ? 3 : 1.2, G.phase === 'over' ? 2.6 : 1, 0.3);
  app.bloom.strength = wild ? 0.6 + 0.1 * Math.sin(t * 10) : 0.48;
  toppers.forEach((g, k) => { g.rotation.y = t * (wild ? 9 : 3) * (k % 2 ? -1 : 1); });
  towers.forEach((m, k) => m.material.color.setHSL((t * (wild ? 1.5 : 0.2) + k * 0.5) % 1, 1, 0.5).multiplyScalar(wild ? 2 : 1.25));
  searchlights.forEach(L => { const o = L.cone.material; o.opacity += ((wild ? 0.13 : 0) - o.opacity) * Math.min(1, dt * 3); L.piv.rotation.set(-0.95 + Math.sin(t * 1.3 + L.s) * 0.25, 0, L.s * (0.25 + Math.sin(t * 1.7 * L.s) * 0.45)); if (wild) o.color.setHSL((t * 0.5 + (L.s > 0 ? 0.5 : 0)) % 1, 1, 0.6); });
  { const want = G.modeOn ? 0.95 : 4.5, gp = DISCO.g.position; gp.y += (want - gp.y) * Math.min(1, dt * 1.5); DISCO.ball.rotation.y = t * 1.4;
    DISCO.spots.visible = gp.y < 2.4;
    if (DISCO.spots.visible) { const o = DISCO.o ||= new THREE.Object3D(), k = Math.max(0, Math.min(1, (2.4 - gp.y) / 1.2));
      DISCO.data.forEach((d, i) => { const a = d.a + t * 0.9, x = Math.max(-TW / 2 + 0.06, Math.min(LANE_X - 0.06, C + Math.cos(a) * d.r)), y = Math.max(0.3, Math.min(4.2, 2.0 + Math.sin(a) * d.r * 1.6)); o.position.copy(W3(x, y, 0.009)); o.scale.setScalar(0.8 + 0.4 * Math.sin(t * 9 + i)); o.updateMatrix(); DISCO.spots.setMatrixAt(i, o.matrix); tc.setHSL((d.h + t * 0.3) % 1, 1, 0.6).multiplyScalar(2.6 * k); DISCO.spots.setColorAt(i, tc); });
      DISCO.spots.instanceMatrix.needsUpdate = true; DISCO.spots.instanceColor.needsUpdate = true; } }
  BGZ.forEach((z, i) => {
    let k; if (z.id === 'title') { tc.setRGB(1, 0.75, 0.3); k = 0.18 + 0.22 * Math.max(0, Math.sin(t * 2.5)); }
    else if (z.id === 'face') { tc.setRGB(1, 0.45, 0.8); k = 0.12 + 0.1 * Math.sin(t * 1.3) + FLASH[0].v * 0.6; }
    else { tc.setRGB(0.9, 0.85, 1); k = Math.floor(t * 5) % 6 === i - 2 ? 0.45 : 0.06; }
    if (wild) { tc.setHSL((t * 0.8 + i * 0.13) % 1, 1, 0.55); k = 0.25 + 0.25 * Math.sin(t * 14 + i); }
    if (kind === 'out') k *= 0.1; z.m.material.color.copy(tc).multiplyScalar(k);
  });
  flashA *= Math.exp(-dt * 7); flashEl.style.opacity = flashA.toFixed(3);
  if (BIG.halo) BIG.halo.material.color.setRGB(0.4, 0.3, 0.15).multiplyScalar(wild ? 1.4 + Math.sin(t * 12) * 0.4 : gi);
}

// ======================= LOOP =======================
const upCam = new THREE.Vector3(), upLook = new THREE.Vector3(), mistC = new THREE.Color(1.6, 1.6, 1.7), fireC = new THREE.Color(), UPV = new THREE.Vector3(0, 1, 0), crumbC = new THREE.Color(1.6, 1.55, 1.45), laserC = new THREE.Color(3, 0.5, 0.2), trailC = new THREE.Color(), axis = new THREE.Vector3(), q = new THREE.Quaternion(), look = new THREE.Vector3(), camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3();
const CAM = { y: 1.85, z: 1.7, ly: 0.1, lz: -2.25, fov: 50 };
function cameraGoal(fx, fy) {
  const portrait = innerHeight > innerWidth * 1.05, k = portrait ? 1.45 : 1;
  camGoal.set(C * 0.3 + fx * 0.25, CAM.y * k, CAM.z + (k - 1) * 2.2);
  lookGoal.set(C * 0.3 + fx * 0.55, CAM.ly, CAM.lz - fy * 0.12);
  if (camera.fov !== CAM.fov) { camera.fov = CAM.fov; camera.updateProjectionMatrix(); }
}
app.onFrame((dt, t) => {
  if (!headProto) return;
  if (G.phase === 'intro') { G.introT = (G.introT || 0) + dt; if (G.introT > 0.8) { serve(); say('PRESS SPACE TO LAUNCH', 2.5, true); chat.say(['pinball? with my FACE?', 'I\'m the ball again, aren\'t I'], 1500, true); } }
  if (G.plunger) { G.plunger.x = 1.06; G.plunger.y = 0.3; G.plunger.vx = G.plunger.vy = 0; if (G.charging) G.power = Math.min(1, G.power + dt * 0.9); }
  const n = 10, h = dt / n;
  for (let i = 0; i < n; i++) { stepFlippers(h); for (const b of [...balls]) if (b !== G.plunger && !b.hold) stepBall(b, h); }
  for (const b of [...balls]) {
    if (b.scoopCool > 0) b.scoopCool -= dt;
    if (b.hold) { b.hold -= dt; if (b.hold <= 0) { b.hold = 0; b.vx = 2.4; b.vy = -1.2; b.scooped = false; b.scoopCool = 0.5; sfx('kick'); burst(SCOOP.x, SCOOP.y, 16, '#ffd23f', 2.5); } }
    if (b.inRamp && b.inRamp.eat && b.inRamp.t >= 0.33) { b.eaten = { t: 0, from: RAMP.getPoint(b.inRamp.t).add(new THREE.Vector3(0, BR, 0)) }; b.inRamp = null; music.sting('gulp'); say('NOM NOM NOM', 1.8, true); chat.say(['wait no', 'am I... food?', 'not the mouth'], 900, true); }
    if (b.inRamp && b.inRamp.jump && b.inRamp.t >= 0.3) { const to = JUMP_TO[Math.floor(Math.random() * JUMP_TO.length)]; b.jump = { t: 0, dur: 1.3, from: RAMP.getPoint(b.inRamp.t).add(new THREE.Vector3(0, BR, 0)), to: W3(to[0], to[1], BR) }; b.inRamp = null; sfx('whoosh', 1); music.sting('jump'); say('HEAD JUMP!', 1.4, true); chat.say(['I CAN FLY', 'AAAAAAAA', 'look ma, no body'], 1000, true); }
    if (b.jump) { b.jump.t += dt; if (b.jump.t >= b.jump.dur) land(b); continue; }
    if (b.eaten) { b.eaten.t += dt; if (b.eaten.t > 2.1) spit(b); continue; }
    if (b.inRamp) { const r = b.inRamp; r.t += dt * r.speed / RAMP.getLength(); if (r.t >= 1) { const end = RAMP.getPoint(1); b.x = end.x; b.y = -end.z; b.vx = 0.8; b.vy = -1.6; b.inRamp = null; sfx('clack', 0.8); } }
    if (b.x > LANE_X && b.y < 0.3 && b !== G.plunger && !b.inRamp && b.vy < 0) { b.x = 1.06; b.y = 0.3; b.vx = b.vy = 0; if (!G.plunger) { G.plunger = b; G.phase = 'plunger'; } chat.say(['not enough oomph', 'harder!'], 800); }
    // a ball resting mid-table gets nudged
    if (!b.inRamp && !b.hold && b !== G.plunger && Math.hypot(b.vx, b.vy) < 0.08) { b.still += dt; if (b.still > 0.8) { b.vx += (Math.random() - 0.5) * 1.5; b.vy -= 0.5; b.still = 0; } } else b.still = 0;
    if (b.y < -0.3 && !b.inRamp) drained(b);
  }
  G.comboT -= dt; G.tilt = Math.max(0, G.tilt - dt * 0.8); musicTick();
  // lightning during BUMPER FRENZY (re-jagged ~16 times a second)
  BOLT.t -= dt;
  if (app.t < G.frenzy || BOLT.zaps.length) {
    if (BOLT.t <= 0) {
      BOLT.t = 0.06; BOLT.used = 0; BOLT.zaps = BOLT.zaps.filter(z => z.until > app.t && z.b.alive);
      if (app.t < G.frenzy) for (let i = 0; i < 3; i++) { const a = BUMP[i], c = BUMP[(i + 1) % 3]; if (Math.random() < 0.8) boltPath(W3(a.x, a.y, 0.2), W3(c.x, c.y, 0.2), 9, 0.07); }
      for (const z of BOLT.zaps) boltPath(W3(z.bp.x, z.bp.y, 0.2), z.b.mesh.position.clone(), 7, 0.06);
      BOLT.mesh.count = BOLT.used; BOLT.mesh.instanceMatrix.needsUpdate = true;
    }
  } else BOLT.mesh.count = 0;
  // the ramp catches fire during a ramp combo
  if (G.comboT > 0 && G.combo >= 2) for (let i = 0; i < 4; i++) { const p = RAMP.getPoint(Math.random()); fireC.setHSL(0.02 + Math.random() * 0.09, 1, 0.55).multiplyScalar(2.4); sparks.emit(p.add(new THREE.Vector3((Math.random() - 0.5) * 0.08, BR * 0.4, (Math.random() - 0.5) * 0.08)), new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.2), fireC, 0.02, 0.45, { grav: -0.6, drag: 1.5 }); }
  if (G.modeOn && app.t > G.mode) { G.modeOn = false; G.extraLit = true; PH.forEach(l => { l.on = false; }); say('PINHEAD MODE OVER', 2, true); music.sting('modeEnd'); chat.say(['my head came back', 'normal size. boo.'], 1200, true); }
  SPIN.a += SPIN.w * dt; if (SPIN.w > 0.5) { const before = Math.floor((SPIN.a - SPIN.w * dt) / Math.PI), after = Math.floor(SPIN.a / Math.PI); if (after > before) { add(25); sfx('clack', 0.3); if (++G.spinCount % 20 === 0) award('SPINNER'); } } SPIN.w *= Math.exp(-dt * 1.6);
  spinner.rotation.x = SPIN.a;
  // draw balls
  for (const b of balls) {
    { const want = G.modeOn ? VARIANTS[0].m : (b.mat || headProto.material); if (b.mesh.material !== want) b.mesh.material = want; }
    if (b.jump) { const j = b.jump, k = j.t / j.dur, hgt = Math.sin(k * Math.PI) * 1.3; b.mesh.position.lerpVectors(j.from, j.to, k); b.mesh.position.y += hgt; b.mesh.rotateX(dt * 16); b.mesh.rotateZ(dt * 7); b.blob.position.set(b.mesh.position.x, 0.007, b.mesh.position.z); b.blob.scale.setScalar(1 + hgt * 1.5); if (Math.random() < 0.8) { trailC.setHSL((app.t * 2) % 1, 1, 0.6).multiplyScalar(2.2); sparks.emit(b.mesh.position.clone(), new THREE.Vector3(0, 0.1, 0), trailC, 0.016, 0.5, { grav: 0, drag: 2 }); } continue; }
    if (b.eaten) { const e = b.eaten, k = Math.min(1, e.t / 0.5); b.mesh.position.lerpVectors(e.from, mouthPos(), k * k); b.mesh.position.y += Math.sin(k * Math.PI) * 0.3; b.mesh.scale.copy(headProto.scale).multiplyScalar(1 - k * 0.85); b.mesh.visible = k < 1; b.blob.visible = false; b.mesh.rotateY(dt * 20); continue; }
    const sp0 = Math.hypot(b.vx, b.vy); if ((sp0 > 4.5 || G.modeOn || G.multiball || b.inRamp) && Math.random() < 0.7) { if (G.modeOn || G.multiball) trailC.setHSL((app.t * 2 + Math.random() * 0.2) % 1, 1, 0.6).multiplyScalar(2.2); else trailC.setRGB(2.6, 1.8, 0.6); sparks.emit(b.mesh.position.clone(), new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.15, (Math.random() - 0.5) * 0.3), trailC, 0.013, 0.35, { grav: 0, drag: 3 }); }
    if (b.inRamp) { const p = RAMP.getPoint(Math.min(1, b.inRamp.t)); b.mesh.position.set(p.x, p.y + BR, p.z); b.mesh.rotateX(-dt * 14); b.blob.position.set(p.x, 0.007, p.z); b.blob.scale.setScalar(1 + p.y * 2); continue; }
    b.mesh.position.set(b.x, BR, -b.y); b.blob.position.set(b.x, 0.007, -b.y); b.blob.scale.setScalar(1);
    const sp = Math.hypot(b.vx, b.vy); if (sp > 0.01) { q.setFromAxisAngle(axis.set(-b.vy, 0, -b.vx).normalize(), sp * dt / BR); b.mesh.quaternion.premultiply(q); }
  }
  for (const f of flips) { f.g.rotation.y = f.side < 0 ? f.a : Math.PI - f.a; f.glow = Math.max(0, f.glow - dt * 4); f.mat.emissiveIntensity = f.glow * 0.9 + (G.modeOn ? 0.25 + 0.2 * Math.sin(app.t * 12) : 0); }
  plunger.position.copy(W3(1.06, 0.3 - BR - 0.14 - (G.charging ? G.power * 0.15 : 0), 0.06));
  { const pull = G.charging ? G.power * 0.12 : 0; G.pullV = (G.pullV || 0) + ((pull - (G.pullShown || 0)) * 260 - (G.pullV || 0) * 14) * dt; G.pullShown = (G.pullShown || 0) + G.pullV * dt; if (G.charging) { G.pullShown = pull; G.pullV = 0; }
    knob.position.z = 0.74 + G.pullShown; spring.scale.z = 0.18 + G.pullShown; }
  buttons.forEach((b, i) => { const on = flips.some(f => f.on && f.side === (i ? 1 : -1)); b.position.x = (i ? 1 : -1) * (TW / 2 + 0.19 - (on ? 0.018 : 0)); b.material.emissiveIntensity = on ? 1.2 : 0.2; });
  // the giant bust: looks at the lead ball, spins on big shots, shakes its head on a drain, shrinks to a pin in PINHEAD MODE
  let lead = null; for (const b of balls) if (!lead || b.y > lead.y) lead = b;
  if (BIG.head) {
    const H = BIG.head, tx = lead ? lead.x : 0, ty = lead ? lead.y : 1.5;
    const yaw = Math.atan2(tx, 4.62 - ty) * 0.9, pitch = 0.3 - Math.min(0.15, (4.62 - ty) * 0.02);
    BIG.shake = Math.max(0, BIG.shake - dt);
    const step = Math.min(BIG.spin, dt * 12); BIG.spin -= step; BIG.extra = (BIG.extra || 0) + step;
    if (BIG.spin <= 0 && BIG.extra >= Math.PI * 2) { const k = Math.floor(BIG.extra / (Math.PI * 2)) * Math.PI * 2; BIG.extra -= k; H.rotation.y -= k; }
    H.rotation.y += ((yaw + BIG.extra + Math.sin(t * 40) * 0.25 * Math.min(1, BIG.shake)) - H.rotation.y) * Math.min(1, dt * (BIG.spin > 0 ? 30 : 6));
    const eating = balls.some(b => b.eaten && b.eaten.t > 0.45); BIG.chew = eating ? (BIG.chew || 0) + dt : 0;
    BIG.sneeze = Math.max(0, (BIG.sneeze || 0) - dt * 2.2); const sn = BIG.sneeze > 0.6 ? -(1 - BIG.sneeze) * 1.2 : BIG.sneeze > 0 ? BIG.sneeze * 0.9 : 0;
    H.rotation.x += (pitch + sn + (eating ? Math.sin(BIG.chew * 22) * 0.14 : 0) - H.rotation.x) * Math.min(1, dt * (eating ? 20 : 4));
    if (eating && Math.random() < 0.25) { const m = mouthPos(); sparks.emit(m, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.6, 0.6 + Math.random()), crumbC, 0.02, 0.6, { grav: 5, drag: 1 }); }
    BIG.scale += ((G.modeOn ? 0.32 : 1) - BIG.scale) * Math.min(1, dt * 3);
    H.scale.setScalar(BIG.s * BIG.scale * (eating ? 1 + Math.abs(Math.sin(BIG.chew * 22)) * 0.06 : 1)); H.position.y = BIG.headY - (1 - BIG.scale) * 0.16 + (G.multiball ? Math.abs(Math.sin(t * 6)) * 0.05 : 0);
    // eye lasers sweep the table in multiball and PINHEAD MODE
    const pew = (G.multiball || G.modeOn) && !G.tilted;
    BIG.scorch.visible = pew; BIG.eyeGlow.forEach(m => { m.visible = pew; });
    if (pew) {
      const tgt = W3(Math.sin(t * 1.3) * 0.75 + C * 0.5, 1.9 + Math.sin(t * 0.77) * 1.1, 0.01);
      if (lead && !lead.inRamp && !lead.eaten && !lead.jump) { tgt.x += (lead.x - tgt.x) * 0.4; tgt.z += (-lead.y - tgt.z) * 0.4; }
      G.zapT = (G.zapT || 0) - dt;
      if (G.zapT <= 0) for (const b of balls) { if (b.inRamp || b.eaten || b.jump || b.hold || b === G.plunger) continue; if (Math.hypot(b.x - tgt.x, b.y + tgt.z) < 0.12) { b.vx += (Math.random() - 0.5) * 2; b.vy += 1.8; add(1000); burst(b.x, b.y, 24, '#ff4020', 2.5); sfx('knock', 0.9); say('ZAPPED +1000', 1); chat.say(['OW HOT', 'my own lasers!?', 'zapped myself'], 900, true); G.zapT = 0.8; break; } }
      BIG.lasers.forEach((m, i) => { const p = H.localToWorld(BIG.eyes[i].clone()), d = tgt.clone().sub(p), L = d.length(); m.visible = true; m.position.copy(p); m.quaternion.setFromUnitVectors(UPV, d.normalize()); m.scale.set(1 + Math.sin(t * 50 + i) * 0.3, L, 1 + Math.sin(t * 50 + i) * 0.3); });
      BIG.scorch.position.copy(tgt); BIG.scorch.scale.setScalar(0.8 + Math.random() * 0.5);
      if (Math.random() < 0.5) { const a = Math.random() * 6.28; sparks.emit(tgt.clone(), new THREE.Vector3(Math.cos(a) * 0.8, 0.8 + Math.random(), Math.sin(a) * 0.8), laserC, 0.014, 0.3, { grav: 4, drag: 2 }); }
    } else BIG.lasers.forEach(m => { m.visible = false; });
  }
  G.dmdT = (G.dmdT || 0) - dt; if (G.dmdT <= 0) { G.dmdT = 1 / 30; drawDMD(t); } lights(t, dt);
  // camera: the player's view from behind the lockdown bar, leaning toward the action
  const fx = lead ? lead.x * 0.25 : 0, fy = lead ? Math.min(3, Math.max(0.8, lead.y)) : 1.6;
  cameraGoal(fx, fy); const flyer = balls.find(b => b.jump);
  if (flyer) { camGoal.copy(flyer.mesh.position).add(new THREE.Vector3(0.15, 0.5, 1.15)); lookGoal.copy(flyer.mesh.position); }
  else { LOOKUP.k += (LOOKUP.want - LOOKUP.k) * Math.min(1, dt * 5); const e = LOOKUP.k * LOOKUP.k * (3 - 2 * LOOKUP.k);
    if (e > 0.001) { camGoal.lerp(upCam.set(C * 0.2, 1.75, 0.55), e); lookGoal.lerp(upLook.set(0, BB.y0 + BB.h * 0.5, BB.z), e); }
    LOOKUP.down += (LOOKUP.downWant - LOOKUP.down) * Math.min(1, dt * 5); const d = LOOKUP.down * LOOKUP.down * (3 - 2 * LOOKUP.down);
    if (d > 0.001) { camGoal.lerp(upCam.set(...CAM_DOWN.pos), d); lookGoal.lerp(upLook.set(...CAM_DOWN.look), d); } }
  camera.position.lerp(camGoal, 1 - Math.exp(-dt * (flyer ? 4 : 2 + 2 * Math.max(LOOKUP.k, LOOKUP.down))));
  look.lerp(lookGoal, 1 - Math.exp(-dt * (flyer ? 6 : 2.5 + 3 * Math.max(LOOKUP.k, LOOKUP.down)))); camera.lookAt(look);
  if (SHAKE.v > 0.001) { camera.position.x += (Math.random() - 0.5) * SHAKE.v; camera.position.y += (Math.random() - 0.5) * SHAKE.v; SHAKE.v *= Math.exp(-dt * 12); }
  app.lightAt(W3(C, 2, 0));
});

loadBust().then(b => {
  let far = 0; const Pp = b.head.attributes.position.array; for (const i of b.head.index.array) far = Math.max(far, Math.hypot(Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]));
  headProto = makeHead(b); headProto.geometry = decimate(b.head); headProto.scale.setScalar(BR / far * 1.04);
  // other stones for multiball heads (and gold for PINHEAD MODE): the same carved head, re-dressed
  VARIANTS = [['GOLD', 0xffc94a, 1, 0.28], ['NERO', 0x46414e, 0, 0.22], ['JADE', 0x6fdba6, 0, 0.3], ['ROSE QUARTZ', 0xff9ac8, 0, 0.25], ['ICE', 0xc4ecff, 0.1, 0.05], ['CHROME', 0xe6ecf2, 1, 0.12]].map(([name, col, metal, rough]) => {
    const m = headProto.material.clone(); m.onBeforeCompile = headProto.material.onBeforeCompile; m.color = new THREE.Color(col); m.metalness = metal; m.roughness = rough; if (name === 'ICE') { m.transparent = true; m.opacity = 0.82; } return { name, m };
  });
  // a dark ink outline, so the white head reads against the bright table (same ink as the comic art)
  { const m = new THREE.MeshBasicMaterial({ color: 0x14102a, side: THREE.BackSide });
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(normal) * 0.016;'); };
    const ol = new THREE.Mesh(headProto.geometry, m); ol.castShadow = false; headProto.add(ol); }
  // paint everything that uses the comic faces
  const F = faceMaker(b);
  const art = canvasTex(TEXW, TEXH, g => paintTable(g, F)); table.material.map = art; table.material.emissiveMap = art; table.material.needsUpdate = true;
  bgMat.map = canvasTex(1024, 760, (g, w, h) => paintBackglass(g, w, h, F)); bgMat.needsUpdate = true;
  { const c = document.createElement('canvas'), n = DMDFACE.n; c.width = c.height = n; const g = c.getContext('2d'); g.drawImage(F(0, 'marble'), 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data; DMDFACE.px = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) { if (d[i * 4 + 3] < 100) continue; const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765; DMDFACE.px[i] = l > 0.62 ? 2 : l > 0.3 ? 1 : 0; } }
  Board.top('pinball', 3).then(l => { G.board = l; }).catch(() => { });
  buildPlastics(F); F.done();
  buildBigBust(b);
  mergeStatic(new Set([plunger, spring, ...bumpParts.map(p => p.ring)]));
  chat = talker(app, () => (balls[0]?.mesh.position || W3(0, 1)).clone());
  cameraGoal(0, 1.6); camera.position.copy(camGoal); look.copy(lookGoal);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, G, music, mixer, musicTick, balls, flips, launch, serve, startMultiball, hitTarget, TARGETS, SCOOP, gameOver, award, pinheadMode, show, BIG, CAM, LOOKUP, CAM_DOWN, table, searchlights, sneeze, BOLT, nudge, BUMP, LET, insert, fireworks, DISCO, get VARIANTS() { return VARIANTS; } };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
