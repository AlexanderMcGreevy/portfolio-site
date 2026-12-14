// HEAD PINBALL: the head is the ball. Tiny plaster busts are the pop bumpers. Spinner orbit, N-O-S-E drop targets,
// a ramp over the table, a lock scoop and MULTIBALL (several of your heads at once), a dot-matrix display, flashers,
// inserts, a backglass and a cabinet. Hand-rolled 2D physics on the table plane (x across, y up); drawn with z = -y.
import { THREE, createApp, loadBust, loadMiniBust, makeHead, stoneMat, Particles, sfx, toast, card, hideCard, $, talker, OW } from './kit.js';
import * as Board from './leaderboard.js';

const app = createApp({ exposure: 1.0, env: 0.25, fov: 46, bg: ['#1c1530', '#050408'], bloom: [0.85, 0.45, 0.9] });
const { scene, camera } = app;
app.key.intensity = 1.6;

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
  const dx = gx1 - gx0, dy = gy1 - gy0, L = Math.hypot(dx, dy), nx = -side * dy / L * -1, ny = side * dx / L * -1; // inward normal (toward the centre)
  const nX = side < 0 ? Math.abs(dy) / L : -Math.abs(dy) / L, nY = Math.abs(dx) / L;
  const P1 = [gx0 + dx * 0.3, gy0 + dy * 0.3], P2 = [gx0 + dx * 0.85, gy0 + dy * 0.85], off = 0.3;
  const B1 = [P1[0] + nX * off, P1[1] + nY * off], B2 = [P2[0] + nX * off, P2[1] + nY * off];
  const A = [(B1[0] + B2[0]) / 2 + nX * 0.17, (B1[1] + B2[1]) / 2 + nY * 0.17];
  const k1 = seg(B1[0], B1[1], A[0], A[1], { kick: 3.0, look: 'sling' }), k2 = seg(A[0], A[1], B2[0], B2[1], { kick: 3.0, look: 'sling' });
  seg(B1[0], B1[1], B2[0], B2[1], { look: 'guide' });
  return [k1, k2];
}
const slingL = sling(-TW / 2, 1.3, FL.lx - 0.02, FL.y + 0.04, -1), slingR = sling(LANE_X, 1.3, FL.rx + 0.02, FL.y + 0.04, 1);
const slings = [...slingL, ...slingR];
for (const dx of [-0.3, 0, 0.3]) seg(C + dx, 3.5, C + dx, 3.78, { look: 'post' }); // H-E-A-D lane posts
// N-O-S-E drop targets along a diagonal on the right
const TARGETS = ['N', 'O', 'S', 'E'].map((ch, i) => { const t = i / 4, ax = 0.42 + t * 0.32, ay = 1.66 + t * 0.72; return { ch, s: seg(ax, ay, ax + 0.07, ay + 0.16, { look: 'target' }), down: false, cx: ax + 0.035, cy: ay + 0.08 }; });
// sensors
const RAMP_IN = { x0: 0.4, x1: 0.84, y0: 2.5, y1: 2.72 };
const SCOOP = { x: -0.56, y: 2.08, r: 0.13 };
const SPIN = { x0: -1.2, x1: -0.9, y: 2.3, a: 0, w: 0 };
const BUMP = [[C - 0.32, 2.85], [C + 0.32, 2.85], [C, 2.38]].map(([x, y]) => ({ x, y, r: 0.14, flash: 0 }));
const LET = ['H', 'E', 'A', 'D'].map((ch, i) => ({ ch, x: C + (i - 1.5) * 0.3, y: 3.62, on: false }));

// ======================= TABLE ART + CABINET =======================
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const P = (x, y, w, h) => [(x + TW / 2) / TW * w, h - (y + 0.4) / (TL + 0.4) * h]; // table -> canvas px
const art = canvasTex(1024, 1900, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2b1660'); gr.addColorStop(0.5, '#160c38'); gr.addColorStop(1, '#0b0620'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const [cx, cy] = P(C, 2.6, w, h);
  for (let i = 0; i < 24; i++) { g.fillStyle = `hsla(${280 + i * 6}, 80%, ${i % 2 ? 22 : 14}%, .7)`; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 1600, i / 24 * Math.PI * 2, (i + 1) / 24 * Math.PI * 2); g.fill(); }
  g.strokeStyle = 'rgba(233,196,106,.18)'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(cx, cy, 80 + i * 70, 0, Math.PI * 2); g.stroke(); }
  // a giant faint bust in the middle of the playfield
  g.fillStyle = 'rgba(244,241,234,.09)'; g.beginPath(); g.ellipse(cx, cy + 40, 150, 190, 0, 0, 7); g.fill(); g.fillRect(cx - 260, cy + 210, 520, 200);
  g.textAlign = 'center'; g.font = '900 84px Impact, "Arial Black", sans-serif'; const [tx, ty] = P(C, 1.55, w, h);
  g.lineWidth = 10; g.strokeStyle = '#140826'; g.strokeText('HEAD', tx, ty); g.fillStyle = '#e9c46a'; g.fillText('HEAD', tx, ty);
  g.font = 'italic 700 40px Georgia, serif'; g.fillStyle = '#ff7ac0'; g.fillText('pinball', tx, ty + 50);
  // lane guides
  const [lx] = P(LANE_X, 0, w, h); g.fillStyle = 'rgba(124,242,200,.12)'; for (let y = 0; y < h; y += 60) g.fillRect(lx, y, w - lx, 26);
  const [ox] = P(-0.9, 0, w, h); g.fillStyle = 'rgba(255,122,192,.12)'; const [, oy0] = P(0, 2.95, w, h), [, oy1] = P(0, 1.78, w, h); g.fillRect(0, oy0, ox, oy1 - oy0);
});
const table = new THREE.Mesh(new THREE.PlaneGeometry(TW, TL + 0.4), new THREE.MeshStandardMaterial({ map: art, roughness: 0.3, metalness: 0.15, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.12 }));
table.rotation.x = -Math.PI / 2; table.position.set(0, 0, -(TL + 0.4) / 2 + 0.4); table.receiveShadow = true; scene.add(table);
const wood = new THREE.MeshStandardMaterial({ color: 0x1d0f2e, roughness: 0.45, metalness: 0.2 }), chrome = new THREE.MeshStandardMaterial({ color: 0xaab2bd, metalness: 1, roughness: 0.38 }); // satin, so it doesn't mirror the lights into the glow
const black = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.5 }), gold = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 1, roughness: 0.3 });
function box(w, h, d, x, y, z, m, parent = scene) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }
// cabinet: body, side rails, lockdown bar, legs, coin door, start button
box(TW + 0.34, 0.55, TL + 0.9, 0, -0.3, -TL / 2 + 0.1, wood);
for (const s of [-1, 1]) { box(0.1, 0.12, TL + 0.9, s * (TW / 2 + 0.12), 0.06, -TL / 2 + 0.1, chrome); box(0.04, 0.02, TL + 0.7, s * (TW / 2 + 0.12), 0.13, -TL / 2 + 0.1, gold); }
box(TW + 0.34, 0.1, 0.22, 0, 0.05, 0.6, chrome);
for (const [x, z] of [[-1, 0.4], [1, 0.4], [-1, -TL + 0.1], [1, -TL + 0.1]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 1.6, 10), chrome); l.position.set(x * (TW / 2 + 0.05), -1.35, z); scene.add(l); }
box(0.9, 0.5, 0.04, 0, -0.42, 0.57, black);
const coin = [-0.18, 0.18].map(x => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.2, 0.2), toneMapped: false })); m.position.set(x, -0.38, 0.6); scene.add(m); return m; });
const startBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.2, 0.4), toneMapped: false })); startBtn.rotation.x = Math.PI / 2; startBtn.position.set(-0.55, -0.1, 0.62); scene.add(startBtn);
// backbox: backglass art + dot-matrix display, with a bulb chase around the glass
const BB = { z: -TL - 0.5, y0: 0.15, h: 2.5 };
box(TW + 0.4, BB.h + 0.3, 0.5, 0, BB.y0 + BB.h / 2, BB.z - 0.15, wood);
const backglass = canvasTex(1024, 760, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h * 0.45, 20, w / 2, h * 0.45, w * 0.7); gr.addColorStop(0, '#ff9ad0'); gr.addColorStop(0.35, '#6a1fa8'); gr.addColorStop(1, '#12052a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(255,${200 + Math.random() * 55},120,.15)`; g.beginPath(); g.moveTo(w / 2, h * 0.5); g.arc(w / 2, h * 0.5, 900, i / 30 * Math.PI * 2, (i + 0.5) / 30 * Math.PI * 2); g.fill(); }
  // the star: a marble bust in shades, with flippers for arms
  g.save(); g.translate(w / 2, h * 0.52);
  g.fillStyle = '#efeae0'; g.beginPath(); g.ellipse(0, -40, 120, 150, 0, 0, 7); g.fill(); g.fillRect(-190, 90, 380, 130); g.beginPath(); g.ellipse(0, 90, 190, 40, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#121212'; g.fillRect(-100, -80, 90, 40); g.fillRect(10, -80, 90, 40); g.fillRect(-12, -70, 24, 10); // sunglasses
  g.strokeStyle = '#8a7f72'; g.lineWidth = 6; g.beginPath(); g.arc(0, 20, 40, 0.2, Math.PI - 0.2); g.stroke(); // grin
  g.fillStyle = '#ffd23f'; g.save(); g.rotate(-0.5); g.fillRect(-330, 120, 150, 34); g.restore(); g.save(); g.rotate(0.5); g.fillRect(180, 120, 150, 34); g.restore();
  g.restore();
  g.textAlign = 'center'; g.font = '900 120px Impact, "Arial Black", sans-serif';
  const tg = g.createLinearGradient(0, 40, 0, 160); tg.addColorStop(0, '#fff6a0'); tg.addColorStop(0.5, '#ffb000'); tg.addColorStop(1, '#ff3d6e');
  g.lineWidth = 14; g.strokeStyle = '#1a0030'; g.strokeText('HEAD PINBALL', w / 2, 140); g.fillStyle = tg; g.fillText('HEAD PINBALL', w / 2, 140);
  g.font = '900 44px "Arial Black", sans-serif'; g.fillStyle = '#7cf2c8'; g.strokeText('★ MULTIBALL OF MY FACE ★', w / 2, h - 40); g.fillText('★ MULTIBALL OF MY FACE ★', w / 2, h - 40);
});
const bgMat = new THREE.MeshBasicMaterial({ map: backglass, toneMapped: false, color: 0xd0d0d0 });
const bg = new THREE.Mesh(new THREE.PlaneGeometry(TW + 0.1, (TW + 0.1) * 760 / 1024), bgMat); bg.position.set(0, BB.y0 + BB.h - (TW + 0.1) * 760 / 1024 / 2 - 0.05, BB.z + 0.11); scene.add(bg);
// toppers: rotating beacons on the backbox, and neon light towers down its sides
const SHAKE = { v: 0 };
const toppers = [-1, 0, 1].map(k => {
  const g = new THREE.Group(); g.position.set(k * 0.95, BB.y0 + BB.h + 0.33, BB.z);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: [0xff3040, 0xffc020, 0x30a0ff][k + 1], transparent: true, opacity: 0.5, roughness: 0.1 })); g.add(dome);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(...[[3, 0.3, 0.4], [3, 2.2, 0.3], [0.4, 1.5, 3]][k + 1]), toneMapped: false, side: THREE.DoubleSide })); beam.rotation.z = -Math.PI / 2; beam.position.set(0.08, 0.08, 0); g.add(beam);
  box(0.4, 0.06, 0.4, 0, -0.03, 0, chrome, g); scene.add(g); return g;
});
const towers = [-1, 1].map(sx => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, BB.h + 0.2, 0.06), new THREE.MeshBasicMaterial({ toneMapped: false })); m.position.set(sx * (TW / 2 + 0.24), BB.y0 + BB.h / 2, BB.z + 0.12); scene.add(m); return m; });
// DMD (dot matrix) — 128x32 logical, drawn as glowing orange dots
const DMD = { W: 128, H: 32 }, dmdLogic = document.createElement('canvas'); dmdLogic.width = DMD.W; dmdLogic.height = DMD.H;
const dmdCanvas = document.createElement('canvas'); dmdCanvas.width = 512; dmdCanvas.height = 128;
const dmdTex = new THREE.CanvasTexture(dmdCanvas); dmdTex.colorSpace = THREE.SRGBColorSpace;
const dmd = new THREE.Mesh(new THREE.PlaneGeometry(TW - 0.3, (TW - 0.3) / 4), new THREE.MeshBasicMaterial({ map: dmdTex, toneMapped: false })); dmd.position.set(0, BB.y0 + 0.42, BB.z + 0.12); scene.add(dmd);
box(TW - 0.18, (TW - 0.3) / 4 + 0.12, 0.04, 0, BB.y0 + 0.42, BB.z + 0.09, black);
// bulbs: around the backglass, along the side rails, around the top arc (GI)
const BULBS = [];
{ const bw = TW + 0.1, bh = (TW + 0.1) * 760 / 1024, by = bg.position.y; for (let i = 0; i <= 18; i++) { BULBS.push([-bw / 2 + i * bw / 18, by + bh / 2 + 0.06, BB.z + 0.16]); BULBS.push([-bw / 2 + i * bw / 18, by - bh / 2 - 0.06, BB.z + 0.16]); } for (let i = 1; i < 12; i++) { BULBS.push([-bw / 2 - 0.06, by - bh / 2 + i * bh / 12, BB.z + 0.16]); BULBS.push([bw / 2 + 0.06, by - bh / 2 + i * bh / 12, BB.z + 0.16]); } }
for (let y = 0.2; y < TOPY; y += 0.3) { BULBS.push([-TW / 2 + 0.05, 0.07, -y]); BULBS.push([TW / 2 - 0.05, 0.07, -y]); }
for (let i = 1; i < 14; i++) { const a = i / 14 * Math.PI; BULBS.push([Math.cos(a) * (TOPR - 0.06), 0.07, -(TOPY + Math.sin(a) * (TOPR - 0.06))]); }
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS.length);
{ const o = new THREE.Object3D(); BULBS.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color()); }); scene.add(bulbs); }
// inserts: arrow lights in the playfield, pointing at each shot
const INSERTS = [
  { x: -1.05, y: 1.95, rot: 0, c: [3, 0.6, 1.8], id: 'spin' }, { x: 0.58, y: 2.32, rot: 0, c: [0.4, 2.6, 3], id: 'ramp' },
  { x: SCOOP.x + 0.02, y: SCOOP.y - 0.28, rot: 0, c: [3, 2.4, 0.3], id: 'lock' }, { x: 0.43, y: 1.48, rot: -0.4, c: [3, 0.5, 0.3], id: 'nose' },
  { x: C, y: 0.25, rot: Math.PI, c: [0.4, 3, 0.8], id: 'save', shape: 'circle' }, { x: C, y: 1.98, rot: 0, c: [3, 3, 3], id: 'jackpot', shape: 'star' },
];
const triGeo = (() => { const s = new THREE.Shape(); s.moveTo(-0.07, 0); s.lineTo(0.07, 0); s.lineTo(0, 0.17); s.lineTo(-0.07, 0); const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g; })();
const starGeo = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.05 : 0.12; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(Math.sin(a) * r, Math.cos(a) * r); } const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g; })();
const circGeo = new THREE.CircleGeometry(0.08, 20).rotateX(-Math.PI / 2);
INSERTS.forEach(ins => { ins.mesh = new THREE.Mesh(ins.shape === 'circle' ? circGeo : ins.shape === 'star' ? starGeo : triGeo, new THREE.MeshBasicMaterial({ toneMapped: false })); ins.mesh.position.copy(W3(ins.x, ins.y, 0.004)); ins.mesh.rotation.y = ins.rot; scene.add(ins.mesh); ins.state = 'off'; });
const insert = id => INSERTS.find(i => i.id === id);
// flasher domes
const FLASH = [[-1.02, 3.6, [3, 0.4, 0.4]], [0.8, 3.55, [0.4, 1.2, 3]], [C - 0.95, 1.45, [3, 2.2, 0.3]], [C + 0.95, 1.45, [3, 2.2, 0.3]]].map(([x, y, c]) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), toneMapped: false, transparent: true, opacity: 0.9 }));
  m.position.copy(W3(x, y, 0.02)); scene.add(m); return { m, c, v: 0 };
});
const flash = (i, v = 1) => { if (FLASH[i]) FLASH[i].v = Math.max(FLASH[i].v, v); };

// ======================= PLAYFIELD TOYS (visual) =======================
const plastic = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85 });
const LOOK = { rail: chrome, guide: chrome, post: gold, sling: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.6, 0.15), toneMapped: false }), target: plastic(0xffd23f) };
for (const s of SEG) {
  if (s.look === 'hidden') continue;
  const len = Math.hypot(s.bx - s.ax, s.by - s.ay), h = s.look === 'target' ? 0.12 : 0.08;
  const m = new THREE.Mesh(new THREE.BoxGeometry(s.look === 'target' ? 0.035 : 0.03, h, len), LOOK[s.look] || chrome);
  m.position.copy(W3((s.ax + s.bx) / 2, (s.ay + s.by) / 2, h / 2)); m.rotation.y = Math.atan2(s.bx - s.ax, -(s.by - s.ay)); m.castShadow = true; scene.add(m); s.mesh = m;
}
{ const g = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, Math.hypot(GATE.bx - GATE.ax, GATE.by - GATE.ay)), gold); g.position.copy(W3((GATE.ax + GATE.bx) / 2, (GATE.ay + GATE.by) / 2, 0.06)); g.rotation.y = Math.atan2(GATE.bx - GATE.ax, -(GATE.by - GATE.ay)); scene.add(g); }
// letters for the targets and rollovers
function letterTex(ch, fg = '#fff') { return canvasTex(64, 64, g => { g.fillStyle = fg; g.font = '900 46px Impact, Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 32, 35); }); }
TARGETS.forEach(t => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: letterTex(t.ch, '#1a0a00'), transparent: true })); m.position.copy(W3(t.cx - 0.05, t.cy, 0.13)); m.rotation.x = -Math.PI / 2; scene.add(m); t.label = m; });
LET.forEach(L => { L.m = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), new THREE.MeshBasicMaterial({ map: letterTex(L.ch), color: 0x4a3a66, transparent: true, toneMapped: false })); L.m.rotation.x = -Math.PI / 2; L.m.position.copy(W3(L.x, L.y, 0.004)); scene.add(L.m); });
// pop bumpers: red bases, glowing caps, tiny plaster busts on top
const bumpCap = BUMP.map(b => {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.08, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0xb0222c, roughness: 0.5 })); base.position.copy(W3(b.x, b.y, 0.04)); base.castShadow = true; scene.add(base);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.95, b.r * 0.95, 0.03, 28), new THREE.MeshBasicMaterial({ color: 0x401030, toneMapped: false, transparent: true, opacity: 0.85 })); cap.position.copy(W3(b.x, b.y, 0.095)); scene.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r, 0.012, 6, 28), gold); ring.rotation.x = Math.PI / 2; ring.position.copy(W3(b.x, b.y, 0.08)); scene.add(ring);
  return cap;
});
loadMiniBust(0.17).then(g => BUMP.forEach(b => { const m = new THREE.Mesh(g, stoneMat('plaster')); m.position.copy(W3(b.x, b.y, 0.11)); m.castShadow = true; scene.add(m); b.bust = m; }));
// spinner (a flat plate on a wire across the orbit lane)
const spinner = new THREE.Group(); { const p = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.012), new THREE.MeshStandardMaterial({ color: 0xff5ad0, metalness: 0.6, roughness: 0.2, emissive: 0x401030 })); spinner.add(p); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 6), chrome); w.rotation.z = Math.PI / 2; w.position.y = 0.05; spinner.add(w); }
spinner.position.copy(W3(-1.05, SPIN.y, 0.09)); scene.add(spinner);
// the scoop (the lock): a dark saucer with a gold rim, and a big plaster mouth above it
{ const s = new THREE.Mesh(new THREE.CircleGeometry(SCOOP.r, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050307 })); s.position.copy(W3(SCOOP.x, SCOOP.y, 0.003)); scene.add(s); const r = new THREE.Mesh(new THREE.TorusGeometry(SCOOP.r, 0.014, 8, 28), gold); r.rotation.x = Math.PI / 2; r.position.copy(W3(SCOOP.x, SCOOP.y, 0.01)); scene.add(r); }
// the ramp: a clear plastic channel that lifts off the right side, loops over the top and drops into the left inlane
const RAMP = new THREE.CatmullRomCurve3([W3(0.62, 2.55, 0.02), W3(0.66, 3.0, 0.22), W3(0.5, 3.55, 0.42), W3(0.0, 3.85, 0.5), W3(-0.55, 3.7, 0.46), W3(-0.9, 3.2, 0.36), W3(-1.05, 2.4, 0.28), W3(-1.08, 1.7, 0.16), W3(-1.0, 1.32, 0.05)]);
{
  const tube = new THREE.Mesh(new THREE.TubeGeometry(RAMP, 120, BR + 0.035, 12, false), new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false }));
  scene.add(tube);
  for (const off of [-1, 1]) { const pts = RAMP.getPoints(120).map((p, i, a) => { const t = RAMP.getTangent(i / 120); const side = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(off * (BR + 0.04)); return p.clone().add(side).add(new THREE.Vector3(0, -0.02, 0)); }); const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.008, 6), chrome); scene.add(rail); }
  const neon = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(RAMP.getPoints(80).map(p => p.clone().add(new THREE.Vector3(0, -BR - 0.03, 0)))), 80, 0.01, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.4, 2.8), toneMapped: false })); scene.add(neon);
}
// flippers and the plunger
const flipMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 }), rubber = new THREE.MeshStandardMaterial({ color: 0xff2d55, roughness: 0.6 });
function flipper(side) {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(FL.len, 0.07, 0.075), flipMat); body.position.x = FL.len / 2; g.add(body);
  const r = new THREE.Mesh(new THREE.BoxGeometry(FL.len, 0.035, 0.088), rubber); r.position.set(FL.len / 2, 0.01, 0); g.add(r);
  g.position.copy(W3(side < 0 ? FL.lx : FL.rx, FL.y, 0.04)); g.traverse(o => { o.castShadow = true; }); scene.add(g);
  return { side, a: FL.rest, w: 0, on: false, g, px: side < 0 ? FL.lx : FL.rx, py: FL.y };
}
const flips = [flipper(-1), flipper(1)];
const flipDir = (f, a) => f.side < 0 ? [Math.cos(a), Math.sin(a)] : [-Math.cos(a), Math.sin(a)];
const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 12), chrome); plunger.rotation.x = Math.PI / 2; scene.add(plunger);

// ======================= GAME STATE =======================
let headProto = null, chat = null;
const balls = [];
const G = { phase: 'intro', score: 0, ballNo: 1, balls: 3, mult: 1, lockLit: false, locked: 0, multiball: false, saveUntil: 0, combo: 0, comboT: 0, best: 0, plunger: null, power: 0, charging: false, msgs: [], spinCount: 0, nose: 0 };
try { G.best = +localStorage.getItem('bust-pinball-best') || 0; } catch { }
$('best').textContent = G.best;
const sparks = new Particles(app, 1200, true), confetti = new Particles(app, 1200, false);
function newBall(x, y, vx = 0, vy = 0) {
  const mesh = headProto.clone(); scene.add(mesh);
  const b = { x, y, vx, vy, mesh, alive: true, inLane: false, inRamp: null, still: 0, spinY: 0 };
  balls.push(b); return b;
}
function removeBall(b) { b.alive = false; scene.remove(b.mesh); balls.splice(balls.indexOf(b), 1); }
const add = (n, why) => { G.score += n * G.mult * (G.multiball ? 2 : 1); $('score').textContent = G.score.toLocaleString(); };
function say(msg, t = 1.6, big = false) { G.msgs.push({ msg, t, big, born: app.t }); }
function burst(x, y, n, col, speed = 2, h = 0.1) { const c = new THREE.Color(col).multiplyScalar(2.4); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; sparks.emit(W3(x, y, h), new THREE.Vector3(Math.cos(a) * speed * Math.random(), 0.6 + Math.random(), Math.sin(a) * speed * Math.random()), c, 0.018, 0.4 + Math.random() * 0.3, { grav: 4, drag: 2 }); } }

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
function stepBall(b, h) {
  if (b.inRamp) return;
  b.vy -= GY * h; b.x += b.vx * h; b.y += b.vy * h;
  if (b.vy < 0) collideSeg(b, GATE.ax, GATE.ay, GATE.bx, GATE.by, 0.02);
  for (const s of SEG) {
    if (!s.on) continue;
    const r = collideSeg(b, s.ax, s.ay, s.bx, s.by, 0.02); if (!r) continue;
    if (s.kick && r.v > 0.3) { b.vx += r.nx * s.kick; b.vy += r.ny * s.kick; sfx('knock', 0.8); add(10); SHAKE.v = Math.max(SHAKE.v, 0.012); flash(slingL.includes(s) ? 2 : 3, 1); }
    else if (s.look === 'target' && r.v > 0.8) hitTarget(s);
    else if (r.v > 2.2) sfx('clack', r.v / 8);
  }
  for (const f of flips) {
    const [dx, dy] = flipDir(f, f.a), tx = f.px + dx * FL.len, ty = f.py + dy * FL.len;
    const r = collideSeg(b, f.px, f.py, tx, ty, 0.035, f.w, f.px, f.py);
    if (r && r.v > 1.5 && Math.abs(f.w) > 1) sfx('kick');
  }
  for (const bp of BUMP) {
    const dx = b.x - bp.x, dy = b.y - bp.y, d = Math.hypot(dx, dy);
    if (d < BR + bp.r) {
      const nx = dx / d, ny = dy / d; b.x = bp.x + nx * (BR + bp.r); b.y = bp.y + ny * (BR + bp.r);
      const vn = b.vx * nx + b.vy * ny; b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; b.vx += nx * 2.4; b.vy += ny * 2.4;
      bp.flash = 1; add(100); sfx('clack', 1); SHAKE.v = Math.max(SHAKE.v, 0.018); burst(bp.x + nx * bp.r, bp.y + ny * bp.r, 10, '#ffb0e0');
      if (Math.random() < 0.3) chat.say(['ow', 'hey that\'s me', 'sorry, small me', 'BONK', ...OW], 600);
    }
  }
  // other balls
  for (const o of balls) {
    if (o === b || o.inRamp) continue;
    const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
    if (d < 2 * BR && d > 1e-6) { const nx = dx / d, ny = dy / d, push = (2 * BR - d) / 2; b.x += nx * push; b.y += ny * push; o.x -= nx * push; o.y -= ny * push; const rv = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny; if (rv < 0) { b.vx -= rv * nx; b.vy -= rv * ny; o.vx += rv * nx; o.vy += rv * ny; sfx('clack', 0.6); } }
  }
  const sp = Math.hypot(b.vx, b.vy); if (sp > 9) { b.vx *= 9 / sp; b.vy *= 9 / sp; }
  // sensors: H-E-A-D lanes, spinner, ramp, scoop
  for (const L of LET) if (!L.on && Math.hypot(b.x - L.x, b.y - L.y) < 0.09) { L.on = true; add(50); sfx('ping'); if (LET.every(l => l.on)) { add(1000); G.mult = Math.min(6, G.mult + 1); say(`H·E·A·D  X${G.mult}`, 2, true); flash(0); flash(1); chat.say(['that\'s my name!', 'HEAD!!', 'spell it out'], 1200, true); setTimeout(() => LET.forEach(l => { l.on = false; }), 900); } }
  if (b.x > SPIN.x0 && b.x < SPIN.x1 && Math.abs(b.y - SPIN.y) < 0.05 && Math.abs(b.vy) > 0.5) { SPIN.w = Math.max(SPIN.w, Math.abs(b.vy) * 14); }
  if (b.x > RAMP_IN.x0 && b.x < RAMP_IN.x1 && b.y > RAMP_IN.y0 && b.y < RAMP_IN.y1 && b.vy > 1.8) enterRamp(b, Math.hypot(b.vx, b.vy));
  if (Math.hypot(b.x - SCOOP.x, b.y - SCOOP.y) < SCOOP.r * 0.8 && sp < 4.5 && !b.scooped) scoop(b);
}
function stepFlippers(h) { for (const f of flips) { const target = f.on ? FL.up : FL.rest, prev = f.a; f.a += Math.sign(target - f.a) * Math.min(Math.abs(target - f.a), (f.on ? 22 : 14) * h); f.w = (f.a - prev) / h * (f.side < 0 ? 1 : -1); } }

// ======================= RULES =======================
function hitTarget(s) {
  const t = TARGETS.find(t => t.s === s); if (!t || t.down) return;
  t.down = true; s.on = false; t.s.mesh.visible = false; t.label.visible = false; add(250); sfx('knock', 1); burst(t.cx, t.cy, 14, '#ffd23f');
  G.nose = TARGETS.filter(t => t.down).length;
  if (TARGETS.every(t => t.down)) {
    add(1500); G.lockLit = true; say('N·O·S·E  LOCK IS LIT', 2.2, true); chat.say(['I can smell victory', 'NOSE!!', 'lock is lit!'], 1300, true); flash(1); flash(0);
    setTimeout(() => TARGETS.forEach(t => { t.down = false; t.s.on = true; t.s.mesh.visible = true; t.label.visible = true; }), 2500);
  } else say(['N', 'NO', 'NOS', 'NOSE'][G.nose - 1] + '...', 1);
}
function enterRamp(b, speed) {
  b.inRamp = { t: 0, speed: Math.max(1.6, speed * 0.55) };
  G.combo = G.comboT > 0 ? G.combo + 1 : 1; G.comboT = 3.5;
  const pts = 500 * G.combo; add(pts); sfx('whoosh', 1); flash(1, 1);
  say(G.combo > 1 ? `RAMP COMBO X${G.combo}` : 'RAMP!', 1.5, G.combo > 1); if (G.combo >= 3) chat.say(['I\'m flying', 'COMBO!!', 'again! again!'], 900, true);
}
function scoop(b) {
  b.scooped = true;
  if (G.lockLit && !G.multiball) {
    G.locked++; G.lockLit = false; removeBall(b); sfx('sink'); flash(2); flash(3);
    if (G.locked >= 2) { startMultiball(); }
    else { say(`HEAD ${G.locked} LOCKED`, 2, true); chat.say(['wait, where did I go', 'locked in. cosy.', 'save me a seat'], 1300, true); setTimeout(() => serve(), 900); }
  } else {
    add(G.multiball ? 5000 : 300); sfx('ping'); if (G.multiball) { say('JACKPOT!!', 2, true); jackpot(); }
    b.x = SCOOP.x; b.y = SCOOP.y; b.vx = 0; b.vy = 0; b.hold = 0.6;
  }
}
function startMultiball() {
  G.multiball = true; G.locked = 0; sfx('win'); setTimeout(() => sfx('cash'), 350);
  say('M U L T I B A L L', 3, true); toast('MULTIBALL', 1600);
  chat.say(['THERE ARE THREE OF ME', 'multiball of my FACE', 'oh no. oh YES.'], 2000, true);
  for (let i = 0; i < 3; i++) setTimeout(() => { const nb = newBall(SCOOP.x, SCOOP.y, 1.8 + Math.random(), -0.5 - Math.random()); burst(SCOOP.x, SCOOP.y, 30, '#ffd23f', 3); sfx('kick'); }, 300 + i * 650);
  G.saveUntil = app.t + 10;
  confettiCannon();
}
function jackpot() { flash(0); flash(1); flash(2); flash(3); confettiCannon(); chat.say(['JACKPOT', 'I\'M RICH (in points)', 'the lights!!'], 1200, true); }
function confettiCannon() { const c = new THREE.Color(); for (const sx of [-1, 1]) for (let i = 0; i < 80; i++) { c.setHSL(Math.random(), 0.9, 0.6); confetti.emit(W3(sx * 1.1, 0.4, 0.3), new THREE.Vector3(-sx * (0.5 + Math.random() * 1.5), 2 + Math.random() * 3, -(1 + Math.random() * 3)), c.clone(), 0.03, 2.2, { grav: 4, drag: 0.7, alpha: 1 }); } }
function serve() { // a fresh head waits in the shooter lane
  const b = newBall(1.06, 0.3); G.plunger = b; G.phase = 'plunger'; G.saveUntil = 0;
}
function drained(b) {
  removeBall(b);
  if (balls.length > 0 || G.plunger) { if (G.multiball && balls.length === 1) { G.multiball = false; say('multiball over', 1.5); } return; }
  if (app.t < G.saveUntil || G.saveArmed) { G.saveArmed = false; say('HEAD SAVED', 1.8, true); chat.say(['saved!', 'second chance', 'phew'], 1000, true); return serve(); }
  G.multiball = false; G.mult = 1; G.balls--; $('balls').textContent = G.balls; sfx('fail');
  chat.say(['DRAIN', 'nooo the gutter', 'flippers?? hello??', 'I slipped'], 1300, true);
  say(G.balls > 0 ? `HEAD ${4 - G.balls} OF 3` : 'GAME OVER', 2.2, true);
  if (G.balls <= 0) return setTimeout(gameOver, 1500);
  G.ballNo++; setTimeout(serve, 1400);
}
function launch() {
  const b = G.plunger; if (!b) return;
  b.vy = 5.4 + G.power * 4.3; b.vx = 0; G.plunger = null; G.phase = 'play'; G.saveUntil = app.t + 8; G.saveArmed = false;
  sfx('whoosh', 0.8); chat.say(['LAUNCH', 'wheee', 'here we go again'], 800);
}

// ======================= LEADERBOARD (arcade initials) =======================
async function gameOver() {
  G.phase = 'over';
  const s = G.score, nb = s > G.best; if (nb) { G.best = s; try { localStorage.setItem('bust-pinball-best', s); } catch { } $('best').textContent = s.toLocaleString(); }
  const ok = await Board.qualifies('pinball', s);
  const list = async () => (await Board.top('pinball')).map((e, i) => `<li><b>${String(i + 1).padStart(2, ' ')}.</b> ${e.name} <span>${e.score.toLocaleString()}</span></li>`).join('') || '<li>no scores yet</li>';
  const scope = Board.isGlobal() ? 'world' : 'this browser';
  if (ok) {
    say('ENTER INITIALS', 99, true);
    card(`<h2>${s.toLocaleString()}</h2><p>high score! enter your initials</p><input id="ini" maxlength="3" autocomplete="off" value="${Board.lastInitials()}" style="font:700 34px Impact,monospace;width:4.2em;text-align:center;text-transform:uppercase;letter-spacing:.2em;background:#111;color:#ff8a1a;border:2px solid #ff8a1a;border-radius:8px;padding:4px 0;margin:6px 0">`,
      [['save', async () => { const v = document.getElementById('ini').value; Board.rememberInitials(v); await Board.submit('pinball', v, s); showBoard(); }], ['skip', showBoard]]);
    setTimeout(() => document.getElementById('ini')?.focus(), 100);
  } else showBoard();
  async function showBoard() {
    say('GAME OVER', 99, true);
    card(`<h2>${s.toLocaleString()}</h2><p>${nb ? 'new personal best!' : `your best ${G.best.toLocaleString()}`}</p><ol class="board">${await list()}</ol><p style="opacity:.5">top 10 · ${scope}</p>`,
      [['play again', () => location.reload()], ['other games', () => { location.href = './'; }]]);
  }
}

// ======================= INPUT =======================
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (keys.has(e.code)) return; keys.add(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ShiftLeft') flips[0].on = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ShiftRight') flips[1].on = true;
  if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') { e.preventDefault(); if (G.plunger) { G.charging = true; G.power = 0; } }
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ShiftLeft') flips[0].on = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'ShiftRight') flips[1].on = false;
  if ((e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') && G.charging) { G.charging = false; launch(); }
});
const pointers = new Map(), el = app.renderer.domElement;
el.addEventListener('pointerdown', e => {
  el.setPointerCapture(e.pointerId);
  if (G.plunger && e.clientX > innerWidth * 0.62) { G.charging = true; G.power = 0; pointers.set(e.pointerId, 'plunger'); return; }
  const f = e.clientX < innerWidth / 2 ? 0 : 1; flips[f].on = true; pointers.set(e.pointerId, f);
});
const up = e => { const w = pointers.get(e.pointerId); pointers.delete(e.pointerId); if (w === 'plunger') { G.charging = false; launch(); } else if (w !== undefined) flips[w].on = [...pointers.values()].includes(w); };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

// ======================= DMD DRAWING =======================
function drawDMD(t) {
  const g = dmdLogic.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, DMD.W, DMD.H);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  while (G.msgs.length && app.t - G.msgs[0].born > G.msgs[0].t) G.msgs.shift();
  const m = G.msgs[G.msgs.length - 1];
  if (m) {
    if (m.big && Math.floor(t * 8) % 2) { g.fillRect(0, 0, DMD.W, 2); g.fillRect(0, DMD.H - 2, DMD.W, 2); }
    g.font = `bold ${m.big ? 15 : 12}px monospace`; g.fillText(m.msg, DMD.W / 2 + (m.big ? Math.sin(t * 30) * 0.6 : 0), DMD.H / 2 + 1);
  } else {
    g.font = 'bold 16px monospace'; g.fillText(G.score.toLocaleString(), DMD.W / 2, 13);
    g.font = '8px monospace'; g.textAlign = 'left'; g.fillText(`HEAD ${Math.min(3, 4 - G.balls)}`, 2, 27); g.textAlign = 'right'; g.fillText(G.mult > 1 ? `X${G.mult}` : (G.lockLit ? 'LOCK LIT' : `LOCKED ${G.locked}`), DMD.W - 2, 27);
  }
  if (G.multiball && !(m && m.big)) { // three little busts bouncing along the bottom
    for (let k = 0; k < 3; k++) { const bx = 20 + k * 44 + Math.sin(t * 2 + k) * 6, by = 26 - Math.abs(Math.sin(t * 7 + k * 1.3)) * 8; g.fillRect(bx - 3, by - 7, 6, 6); g.fillRect(bx - 6, by - 1, 12, 4); }
  }
  if (m && m.big && (m.msg.includes('JACKPOT') || m.msg.includes('M U L T I'))) { const k = (t * 3) % 1; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = 4 + k * 70; g.fillRect(DMD.W / 2 + Math.cos(a) * r, DMD.H / 2 + Math.sin(a) * r * 0.4, 2, 2); } }
  // logical pixels -> dots
  const px = g.getImageData(0, 0, DMD.W, DMD.H).data, o = dmdCanvas.getContext('2d');
  o.fillStyle = '#0a0300'; o.fillRect(0, 0, 512, 128);
  for (let y = 0; y < DMD.H; y++) for (let x = 0; x < DMD.W; x++) { const v = px[(y * DMD.W + x) * 4]; o.fillStyle = v > 100 ? '#ff8a1a' : '#2a1000'; o.fillRect(x * 4 + 0.5, y * 4 + 0.5, 3, 3); }
  dmdTex.needsUpdate = true;
}

// ======================= LIGHTS =======================
const tc = new THREE.Color();
function lights(t) {
  const mb = G.multiball;
  for (let i = 0; i < BULBS.length; i++) {
    if (mb) tc.setHSL((i * 0.05 + t * 1.2) % 1, 1, 0.55).multiplyScalar(1.9 * (0.5 + 0.5 * Math.sin(t * 18 + i)));
    else { const chase = ((i + Math.floor(t * 10)) % 5) === 0; tc.setRGB(chase ? 2.6 : 1.1, chase ? 2.0 : 0.75, chase ? 0.8 : 0.3); }
    bulbs.setColorAt(i, tc);
  }
  bulbs.instanceColor.needsUpdate = true;
  const blink = Math.floor(t * 5) % 2 === 0;
  insert('spin').state = 'blink'; insert('ramp').state = G.comboT > 0 ? 'fast' : 'blink'; insert('lock').state = G.lockLit ? 'fast' : 'off'; insert('nose').state = G.lockLit ? 'on' : 'blink';
  insert('save').state = app.t < G.saveUntil ? 'fast' : 'off'; insert('jackpot').state = mb ? 'fast' : 'off';
  for (const ins of INSERTS) { const on = ins.state === 'on' || (ins.state === 'blink' && blink) || (ins.state === 'fast' && Math.floor(t * 12) % 2 === 0); ins.mesh.material.color.setRGB(...ins.c.map(v => on ? v : v * 0.08)); }
  FLASH.forEach(f => { f.v = Math.max(0, f.v - 1 / 30 * 3); f.m.material.color.setRGB(...f.c.map(v => 0.15 + v * f.v * 1.6)); });
  BUMP.forEach((b, i) => { b.flash = Math.max(0, b.flash - 0.12); bumpCap[i].material.color.setRGB(0.5 + b.flash * 3, 0.15 + b.flash * 2, 0.4 + b.flash * 2.6); if (b.bust) b.bust.scale.setScalar(1 + b.flash * 0.2); });
  LET.forEach(L => L.m.material.color.setRGB(L.on ? 3 : 0.3, L.on ? 2.4 : 0.23, L.on ? 0.4 : 0.4));
  bgMat.color.setScalar(mb ? 0.72 + 0.14 * Math.sin(t * 14) : 0.8 + 0.06 * Math.sin(t * 2));
  coin.forEach((c, i) => c.material.color.setRGB(Math.floor(t * 2 + i) % 2 ? 2.6 : 0.6, 0.2, 0.2));
  startBtn.material.color.setRGB(G.phase === 'over' ? 3 : 1.2, G.phase === 'over' ? 2.6 : 1, 0.3);
  app.bloom.strength = mb ? 0.95 + 0.15 * Math.sin(t * 10) : 0.85;
  toppers.forEach((g, k) => { g.rotation.y = t * (mb ? 9 : 3) * (k % 2 ? -1 : 1); });
  towers.forEach((m, k) => m.material.color.setHSL((t * (mb ? 1.5 : 0.2) + k * 0.5 + (mb ? 0 : 0)) % 1, 1, 0.5).multiplyScalar(mb ? 2.6 : 1.6));
}

// ======================= LOOP =======================
const axis = new THREE.Vector3(), q = new THREE.Quaternion(), look = new THREE.Vector3(), camGoal = new THREE.Vector3();
app.onFrame((dt, t) => {
  if (!headProto) return;
  if (G.phase === 'intro') { G.introT = (G.introT || 0) + dt; if (G.introT > 0.8) { serve(); say('PRESS SPACE TO LAUNCH', 2.5, true); chat.say(['pinball? with my FACE?', 'I\'m the ball again, aren\'t I'], 1500, true); } }
  if (G.plunger) { G.plunger.x = 1.06; G.plunger.y = 0.3; G.plunger.vx = G.plunger.vy = 0; if (G.charging) G.power = Math.min(1, G.power + dt * 0.9); }
  const n = 10, h = dt / n;
  for (let i = 0; i < n; i++) { stepFlippers(h); for (const b of [...balls]) if (b !== G.plunger && !b.hold) stepBall(b, h); }
  for (const b of [...balls]) {
    if (b.hold) { b.hold -= dt; if (b.hold <= 0) { b.hold = 0; b.vx = 2.4; b.vy = -1.2; b.scooped = false; sfx('kick'); burst(SCOOP.x, SCOOP.y, 16, '#ffd23f', 2.5); } }
    if (b.inRamp) { const r = b.inRamp; r.t += dt * r.speed / RAMP.getLength(); if (r.t >= 1) { const end = RAMP.getPoint(1); b.x = end.x; b.y = -end.z; b.vx = 0.8; b.vy = -1.6; b.inRamp = null; sfx('clack', 0.8); } }
    if (b.x > LANE_X && b.y < 0.3 && b !== G.plunger && !b.inRamp && b.vy < 0) { b.x = 1.06; b.y = 0.3; b.vx = b.vy = 0; if (!G.plunger) { G.plunger = b; G.phase = 'plunger'; } chat.say(['not enough oomph', 'harder!'], 800); }
    // a ball resting mid-table gets nudged
    if (!b.inRamp && !b.hold && b !== G.plunger && Math.hypot(b.vx, b.vy) < 0.08) { b.still += dt; if (b.still > 0.8) { b.vx += (Math.random() - 0.5) * 1.5; b.vy -= 0.5; b.still = 0; } } else b.still = 0;
    if (b.y < -0.3 && !b.inRamp) drained(b);
  }
  G.comboT -= dt;
  SPIN.a += SPIN.w * dt; if (SPIN.w > 0.5) { const before = Math.floor((SPIN.a - SPIN.w * dt) / Math.PI), after = Math.floor(SPIN.a / Math.PI); if (after > before) { add(25); sfx('clack', 0.3); } } SPIN.w *= Math.exp(-dt * 1.6);
  spinner.rotation.x = SPIN.a;
  // draw balls
  for (const b of balls) {
    if (b.inRamp) { const p = RAMP.getPoint(Math.min(1, b.inRamp.t)); b.mesh.position.set(p.x, p.y + BR, p.z); b.mesh.rotateX(-dt * 14); continue; }
    b.mesh.position.copy(W3(b.x, b.y, BR));
    const sp = Math.hypot(b.vx, b.vy); if (sp > 0.01) { q.setFromAxisAngle(axis.set(-b.vy, 0, -b.vx).normalize(), sp * dt / BR); b.mesh.quaternion.premultiply(q); }
  }
  for (const f of flips) f.g.rotation.y = f.side < 0 ? f.a : Math.PI - f.a;
  plunger.position.copy(W3(1.06, 0.3 - BR - 0.14 - (G.charging ? G.power * 0.15 : 0), 0.06));
  drawDMD(t); lights(t);
  // camera: player's view, leaning toward the action a little
  let fx = 0, fy = 1.6; if (balls.length) { const lead = balls.reduce((a, b) => (b.y > a.y ? b : a)); fx = lead.x * 0.25; fy = Math.min(3, Math.max(0.8, lead.y)) ; }
  camGoal.set(C * 0.3 + fx * 0.5, 4.3, 3.1); camera.position.lerp(camGoal, 1 - Math.exp(-dt * 2));
  look.lerp(new THREE.Vector3(C * 0.4 + fx, 0.75, -1.95 - fy * 0.15), 1 - Math.exp(-dt * 2.5)); camera.lookAt(look);
  if (SHAKE.v > 0.001) { camera.position.x += (Math.random() - 0.5) * SHAKE.v; camera.position.y += (Math.random() - 0.5) * SHAKE.v; SHAKE.v *= Math.exp(-dt * 12); }
  app.lightAt(W3(C, 2, 0));
});

loadBust().then(b => {
  let far = 0; const Pp = b.head.attributes.position.array; for (const i of b.head.index.array) far = Math.max(far, Math.hypot(Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]));
  headProto = makeHead(b); headProto.scale.setScalar(BR / far * 1.04);
  chat = talker(app, () => (balls[0]?.mesh.position || W3(0, 1)).clone());
  camera.position.set(C * 0.3, 4.3, 3.1); look.set(C * 0.4, 0.75, -2.1);
  $('msg')?.remove();
  app.start();
  window.GAME = { app, G, balls, flips, launch, serve, startMultiball, hitTarget, TARGETS, SCOOP, gameOver };
}).catch(e => { $('msg').textContent = 'error: ' + e.message; console.error(e); });
