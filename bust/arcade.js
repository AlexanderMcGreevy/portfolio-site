// The basement arcade: the room the head falls into. Three machines (bowling, the pinball table, the plinko cabinet)
// with attract-mode animations, chasing bulbs and coin doors, plus carpet, neon, a sign and a shaft of light from the
// hole above. Built once; update() animates, and the canvas screens redraw at 20 Hz only while you're down here.
import { top as topScores } from '../lab/bust/game/leaderboard.js';
export function buildArcade(THREE, scene, Y, { games, sound = () => { } }) {
  const g = new THREE.Group(); g.position.y = Y; scene.add(g);
  const tex = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; };
  const glow = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), toneMapped: false });
  const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
  const plane = (w, h, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); parent.add(o); return o; };
  const FONT = 'Impact, "Arial Black", sans-serif', INK = '#140a24';
  const label = (c, s, x, y, size, fill, stroke = INK, lw = size * 0.14) => { c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(s, x, y); } c.fillStyle = fill; c.fillText(s, x, y); };
  // a screen that redraws itself: draw(ctx, w, h, t) is called at 20 Hz while the room is lit
  const screens = [];
  const screen = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = { c, ctx: c.getContext('2d'), t, draw }; draw(s.ctx, w, h, 0); t.needsUpdate = true; screens.push(s); return t; };
  let starting = null, dead = null; // the machine you just put a coin in
  let s0 = 7; const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;

  // ---- the room ----
  const carpet = tex(512, 512, (c, w, h) => {
    c.fillStyle = '#120a26'; c.fillRect(0, 0, w, h);
    const cols = ['#ff3fa4', '#3fe0ff', '#ffd23f', '#7cf29a', '#9a6cff'];
    for (let i = 0; i < 70; i++) {
      c.save(); c.translate(rnd() * w, rnd() * h); c.rotate(rnd() * 6.28); c.strokeStyle = c.fillStyle = cols[i % cols.length]; c.lineWidth = 5; const k = i % 4;
      if (k === 0) { c.beginPath(); c.moveTo(-14, 10); c.lineTo(0, -14); c.lineTo(14, 10); c.closePath(); c.stroke(); }
      else if (k === 1) { c.beginPath(); for (let x = -22; x <= 22; x += 2) c.lineTo(x, Math.sin(x * 0.35) * 6); c.stroke(); }
      else if (k === 2) { c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill(); }
      else { c.fillRect(-3, -14, 6, 28); c.fillRect(-14, -3, 28, 6); }
      c.restore();
    }
  }, [6, 6]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 9), std({ map: carpet, roughness: 0.95 })); floor.rotation.x = -Math.PI / 2; floor.position.z = 0.3; floor.receiveShadow = true; g.add(floor);
  const wallTex = tex(256, 256, (c, w, h) => { c.fillStyle = '#1a0f30'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.035)'; for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 14, h); }, [8, 2]);
  const wallM = std({ map: wallTex, roughness: 0.85 }), H = 4.6;
  plane(10, H, wallM, 0, H / 2, -2.9); const L = plane(9, H, wallM, -4.6, H / 2, 0.3); L.rotation.y = Math.PI / 2; const R = plane(9, H, wallM, 4.6, H / 2, 0.3); R.rotation.y = -Math.PI / 2;
  const F = plane(10, H, wallM, 0, H / 2, 4.6); F.rotation.y = Math.PI;
  const neon = [[0.2, 2.2, 3], [3, 0.3, 2.2], [2.6, 2.4, 0.3]].map(glow);
  box(9.6, 0.03, 0.03, neon[0], 0, 0.06, -2.88); box(0.03, 0.03, 8.6, neon[1], -4.58, 0.06, 0.3); box(0.03, 0.03, 8.6, neon[1], 4.58, 0.06, 0.3);
  const signTex = tex(1024, 256, (c, w, h) => {
    c.shadowColor = '#ff3fa4'; c.shadowBlur = 24; label(c, 'THE BASEMENT', w / 2, h * 0.42, 150, '#ffe0f2', '#ff3fa4', 10);
    c.shadowColor = '#3fe0ff'; c.font = `700 46px ${FONT}`; c.fillStyle = '#d8fbff'; c.fillText('★ ARCADE ★ OPEN LATE ★ NO ADULT SUPERVISION ★', w / 2, h * 0.84);
  });
  const sign = plane(3.5, 0.875, new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) }), 0, 2.32, -2.86);

  const glowTex = tex(128, 128, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
  const pool = (x, z, s, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(...col), toneMapped: false })); m.position.set(x, 0.005, z); g.add(m); return m; };

  // ---- shared machine parts ----
  const body = std({ color: 0x1b1030, roughness: 0.4, metalness: 0.2 }), chrome = std({ color: 0xc8cfd8, metalness: 1, roughness: 0.25 }), red = std({ color: 0xd81e3a, roughness: 0.2, emissive: 0x400008 });
  const sideArt = (a, b) => tex(256, 512, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 0.25; c.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, h * 0.2 + i * 40); c.lineTo(w, h * 0.05 + i * 40); c.lineTo(w, h * 0.05 + i * 40 + 14); c.lineTo(0, h * 0.2 + i * 40 + 14); c.fill(); } c.globalAlpha = 1; c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); });
  const marqueeTex = (title, sub, a, b) => tex(512, 160, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, a); gr.addColorStop(1, b); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 0.18; c.fillStyle = '#fff'; for (let i = 0; i < 12; i++) c.fillRect(i * 48 - 20, 0, 18, h); c.globalAlpha = 1; label(c, title, w / 2, h * 0.44, 86, '#fff6c8', INK, 12); c.font = `700 26px ${FONT}`; c.fillStyle = '#fff'; c.fillText(sub, w / 2, h * 0.84); });
  const coinTex = tex(128, 112, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#9aa3ad'); gr.addColorStop(1, '#5d6670'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a4048'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6); c.fillStyle = '#e8e2d0'; c.fillRect(18, 74, 36, 18); c.fillRect(74, 74, 36, 18); c.fillStyle = INK; c.font = '700 13px monospace'; c.textAlign = 'center'; c.fillText('25¢', 36, 88); c.fillText('25¢', 92, 88); });
  const slotM = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.2), toneMapped: false });
  function coinDoor(grp, x, y, z, s = 1) {
    plane(0.24 * s, 0.21 * s, std({ map: coinTex, metalness: 0.6, roughness: 0.35 }), x, y, z, grp);
    return [-1, 1].map(k => plane(0.03 * s, 0.06 * s, slotM(), x + k * 0.053 * s, y + 0.035 * s, z + 0.001, grp));
  }
  // bulbs that chase around a rectangle (instanced)
  function bulbs(grp, cx, cy, z, w, h, n) {
    const pts = []; const per = 2 * (w + h);
    for (let i = 0; i < n; i++) { let d = i / n * per, x, y; if (d < w) { x = -w / 2 + d; y = h / 2; } else if ((d -= w) < h) { x = w / 2; y = h / 2 - d; } else if ((d -= h) < w) { x = w / 2 - d; y = -h / 2; } else { d -= w; x = -w / 2; y = -h / 2 + d; } pts.push([cx + x, cy + y]); }
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), n), o = new THREE.Object3D();
    pts.forEach(([x, y], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color(1, 0.8, 0.4)); }); grp.add(m); return m;
  }
  // T-molding: thin glowing strips down a cabinet's front edges and across its top (driven by the machine colour)
  function tmold(grp, w, h, y0, z, col) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(0.45), toneMapped: false }); for (const sx of [-1, 1]) box(0.014, h, 0.014, m, sx * w / 2, y0 + h / 2, z, grp); box(w, 0.014, 0.014, m, 0, y0 + h, z, grp); return m; }
  const M = [];
  function machine(id, x, build) { const grp = new THREE.Group(); grp.position.set(x, 0, -1.75); g.add(grp); const m = { id, grp, ...build(grp) }; m.pool = pool(x, -1.2, 1.5, m.col); m.hit.visible = false; M.push(m); return m; }

  // ---- BUST BOWLING: an alley roller. Every few seconds a ball rolls up the lane and the pins go flying ----
  machine('bowl', -1.55, grp => {
    const col = [3, 0.9, 0.3];
    box(0.7, 0.8, 0.55, std({ map: sideArt('#ff7a2e', '#5a1030'), roughness: 0.5 }), 0, 0.4, 0.55, grp);
    const tm = tmold(grp, 0.71, 0.8, 0, 0.83, col);
    box(0.62, 0.05, 0.42, chrome, 0, 0.82, 0.55, grp); // ball return trough
    const ballM = std({ color: 0xf1ece2, roughness: 0.35 });
    for (const dx of [-0.16, 0, 0.16]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 12), ballM); b.position.set(dx, 0.9, 0.6); grp.add(b); }
    const slots = coinDoor(grp, 0, 0.36, 0.826);
    const laneTex = tex(128, 512, (c, w, h) => { c.fillStyle = '#d9a35a'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(120,70,20,.35)'; for (let x = 0; x < w; x += 12) c.fillRect(x, 0, 2, h); c.fillStyle = '#6b2a10'; for (let i = 0; i < 7; i++) { c.beginPath(); const ax = 14 + i * 17, ay = h * 0.55; c.moveTo(ax, ay - 14); c.lineTo(ax + 7, ay + 6); c.lineTo(ax - 7, ay + 6); c.fill(); } });
    const lane = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 1.6), std({ map: laneTex, roughness: 0.3 })); lane.position.set(0, 0.92, -0.35); lane.rotation.x = 0.17; grp.add(lane);
    for (const s of [-1, 1]) { const rail = box(0.05, 0.14, 1.6, chrome, s * 0.31, 0.98, -0.35, grp); rail.rotation.x = 0.17; }
    box(0.7, 0.62, 0.1, body, 0, 1.36, -1.17, grp);
    const pinM = std({ color: 0xf4f1ea, roughness: 0.3 }), stripe = std({ color: 0xd81e3a, roughness: 0.3 }), pins = [];
    for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
      const p = new THREE.Group(), b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.09, 10), pinM), b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.012, 10), stripe); b2.position.y = 0.02; p.add(b1, b2);
      p.home = new THREE.Vector3((i - r / 2) * 0.07, 1.1, -0.92 - r * 0.055); p.position.copy(p.home); grp.add(p); pins.push(p);
    }
    const roller = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 10), ballM); roller.visible = false; grp.add(roller);
    let lastScore = '';
    const score = screen(256, 80, (c, w, h, t) => { c.fillStyle = '#0a0300'; c.fillRect(0, 0, w, h); c.font = 'bold 34px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; const go = starting === 'bowl', flash = (go || lastScore === 'STRIKE!') && Math.floor(t * 8) % 2; c.fillStyle = flash ? '#fff2c0' : '#ff9a2a'; c.fillText(go ? 'PRESS START' : lastScore || 'ROLL A HEAD', w / 2, h / 2 + 2); });
    plane(0.5, 0.156, new THREE.MeshBasicMaterial({ map: score, toneMapped: false }), 0, 1.3, -1.115, grp);
    const mq = new THREE.MeshBasicMaterial({ map: marqueeTex('BUST BOWLING', 'roll your own head', '#ff7a2e', '#c8202e'), toneMapped: false });
    plane(0.72, 0.225, mq, 0, 1.78, -1.11, grp); box(0.76, 0.27, 0.06, body, 0, 1.78, -1.15, grp);
    const blb = bulbs(grp, 0, 1.78, -1.105, 0.74, 0.245, 30);
    const hit = box(0.8, 1.95, 1.9, new THREE.MeshBasicMaterial(), 0, 0.97, -0.3, grp);
    // attract cycle: roll (1.1 s), pins fly, settle, then sweep back
    const A = { t: 2.5 * rnd(), phase: 'wait', fly: pins.map(() => ({ v: new THREE.Vector3(), w: new THREE.Vector3() })) };
    const along = u => new THREE.Vector3(0, 0.92 + 0.02 + 0.035 - Math.sin(0.17) * (u - 0.5) * 1.6, -0.35 + Math.cos(0.17) * (u - 0.5) * 1.6);
    function anim(dt, t, hot) {
      A.t += dt * (hot ? 1.6 : 1);
      if (A.phase === 'wait' && A.t > 3) { A.phase = 'roll'; A.t = 0; roller.visible = true; lastScore = ''; sound('roll', 0.35); }
      else if (A.phase === 'roll') { const u = 1 - Math.min(1, A.t / 1.1) * 0.82; roller.position.copy(along(u)); roller.rotation.x -= dt * 22; if (A.t >= 1.1) { A.phase = 'fly'; A.t = 0; roller.visible = false; sound('pins', 0.6); lastScore = rnd() < 0.7 ? 'STRIKE!' : `${6 + Math.floor(rnd() * 4)} PINS`; pins.forEach((p, i) => { const f = A.fly[i]; f.v.set(p.home.x * 6 + (rnd() - 0.5) * 0.8, 0.6 + rnd() * 0.9, -0.4 - rnd() * 0.6); f.w.set((rnd() - 0.5) * 18, (rnd() - 0.5) * 8, (rnd() - 0.5) * 18); }); } }
      else if (A.phase === 'fly') { pins.forEach((p, i) => { const f = A.fly[i]; f.v.y -= 6 * dt; p.position.addScaledVector(f.v, dt); if (p.position.y < 1.06) { p.position.y = 1.06; f.v.multiplyScalar(0.3); f.w.multiplyScalar(0.5); } p.rotation.x += f.w.x * dt; p.rotation.z += f.w.z * dt; p.position.x = Math.max(-0.26, Math.min(0.26, p.position.x)); p.position.z = Math.max(-1.12, p.position.z); }); if (A.t > 1.6) { A.phase = 'reset'; A.t = 0; } }
      else if (A.phase === 'reset') { const k = Math.min(1, A.t / 0.6); pins.forEach(p => { p.position.lerp(p.home, k); p.rotation.x *= 1 - k; p.rotation.z *= 1 - k; }); if (k >= 1) { A.phase = 'wait'; A.t = 0; } }
    }
    return { col, mq, hit, blb, slots, anim, tm, title: 'Bust Bowling', blurb: 'Roll your own head at ten pins.' };
  });

  // ---- PINHEAD: the pinball table, with a ball running around its playfield and a display that cycles ----
  machine('pinball', 0, grp => {
    const col = [2.6, 0.5, 2.0];
    for (const [x, z] of [[-0.33, 0.45], [0.33, 0.45], [-0.33, -0.55], [0.33, -0.55]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.8, 8), chrome); l.position.set(x, 0.4, z); grp.add(l); const f = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), chrome); f.position.set(x, 0.01, z); grp.add(f); }
    const pf = screen(256, 480, (c, w, h, t) => {
      c.fillStyle = '#f3e2b3'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8452f'; c.fillRect(0, 0, w, h * 0.28); c.fillStyle = '#f2c230'; c.fillRect(0, h * 0.28, w, h * 0.42);
      c.fillStyle = '#2f8fb3'; for (let y = h * 0.7; y < h; y += 16) for (let x = (y / 16 % 2) * 16; x < w; x += 32) c.fillRect(x, y, 16, 16);
      [[0.35, 0.22, '#ffd23f'], [0.65, 0.22, '#e8402e'], [0.5, 0.36, '#ffd23f']].forEach(([x, y, cc], i) => { c.fillStyle = '#1d1838'; c.beginPath(); c.arc(x * w, y * h, 26, 0, 7); c.fill(); c.fillStyle = Math.floor(t * 4 + i) % 3 === 0 ? '#ffffff' : cc; c.beginPath(); c.arc(x * w, y * h, 18, 0, 7); c.fill(); });
      'PINHEAD'.split('').forEach((ch, i) => { const on = Math.floor(t * 6) % 9 > i; c.fillStyle = on ? ['#ff5a5a', '#ffb02e', '#ffe14a', '#6ef08a', '#5ab8ff', '#9a7cff', '#ff6ad5'][i] : '#5a4a3a'; c.beginPath(); c.arc(w * (0.2 + i * 0.1), h * 0.56, 9, 0, 7); c.fill(); });
      label(c, 'PINHEAD', w / 2, h * 0.64, 34, '#ffd23f');
      // the ball: a white head running laps of the table
      const a = t * 2.2, bx = w * (0.5 + 0.3 * Math.sin(a) * Math.cos(a * 0.37)), by = h * (0.45 + 0.3 * Math.cos(a * 1.3));
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(bx + 3, by + 3, 10, 0, 7); c.fill(); c.fillStyle = '#f7f3ea'; c.beginPath(); c.arc(bx, by, 10, 0, 7); c.fill();
      c.fillStyle = '#f4f1ea'; c.save(); c.translate(w * 0.36, h * 0.88); c.rotate(0.45 - (Math.sin(t * 5) > 0.7 ? 0.6 : 0)); c.fillRect(0, -6, 52, 12); c.restore(); c.save(); c.translate(w * 0.64, h * 0.88); c.rotate(Math.PI - 0.45 + (Math.sin(t * 5 + 2) > 0.7 ? 0.6 : 0)); c.fillRect(0, -6, 52, 12); c.restore();
    });
    const top = new THREE.Group(); top.position.set(0, 0.92, -0.05); top.rotation.x = 0.1; grp.add(top);
    box(0.74, 0.26, 1.25, std({ map: sideArt('#c43a9a', '#1b0f30'), roughness: 0.5 }), 0, -0.1, 0, top);
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(0.45), toneMapped: false }); for (const sx of [-1, 1]) box(0.012, 0.012, 1.26, tm, sx * 0.375, -0.2, 0, top); box(0.75, 0.012, 0.012, tm, 0, -0.2, 0.632, top);
    const glass = plane(0.66, 1.17, new THREE.MeshStandardMaterial({ map: pf, emissive: 0xffffff, emissiveMap: pf, emissiveIntensity: 0.5, roughness: 0.15 }), 0, 0.031, 0, top); glass.rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) box(0.03, 0.04, 1.27, chrome, s * 0.37, 0.04, 0, top);
    box(0.78, 0.05, 0.06, chrome, 0, 0.05, 0.63, top);
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12).rotateZ(Math.PI / 2), red); b.position.set(s * 0.385, -0.05, 0.5); top.add(b); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), red); knob.position.set(0.25, -0.1, 0.69); top.add(knob);
    const slots = coinDoor(top, 0, -0.12, 0.626, 0.85);
    box(0.78, 0.86, 0.22, body, 0, 1.62, -0.66, grp);
    const bg = tex(512, 420, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.7); gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.45, '#e8402e'); gr.addColorStop(1, '#3a0a3a'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 0.3; c.fillStyle = '#fff3b0'; for (let i = 0; i < 24; i += 2) { c.beginPath(); c.moveTo(w / 2, h * 0.6); c.arc(w / 2, h * 0.6, 600, i / 24 * 6.28, (i + 1) / 24 * 6.28); c.fill(); } c.globalAlpha = 1;
      c.fillStyle = '#f3efe6'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 62, 78, 0, 0, 7); c.fill(); c.fillRect(w / 2 - 95, h * 0.78, 190, 60); c.fillStyle = '#111'; c.fillRect(w / 2 - 52, h * 0.53, 46, 20); c.fillRect(w / 2 + 6, h * 0.53, 46, 20); c.fillRect(w / 2 - 8, h * 0.55, 16, 5);
      label(c, 'PINHEAD', w / 2, h * 0.2, 96, '#ffd23f', INK, 12); });
    const mq = new THREE.MeshBasicMaterial({ map: bg, toneMapped: false });
    plane(0.7, 0.575, mq, 0, 1.72, -0.545, grp);
    const blb = bulbs(grp, 0, 1.72, -0.54, 0.72, 0.6, 34);
    const msgs = ['INSERT HEAD', 'PINHEAD', 'HIGH SCORE', 'FREE PLAY'];
    const dmdT = screen(256, 52, (c, w, h, t) => { c.fillStyle = '#0a0300'; c.fillRect(0, 0, w, h); c.font = 'bold 30px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ff9a2a'; const m = starting === 'pinball' ? 'PRESS START' : msgs[Math.floor(t / 2.5) % msgs.length], k = (t % 2.5) / 2.5; c.globalAlpha = starting === 'pinball' ? (Math.floor(t * 8) % 2 ? 1 : 0.4) : Math.min(1, k * 6, (1 - k) * 6); c.fillText(m, w / 2, h / 2); c.globalAlpha = 1; c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1); });
    plane(0.6, 0.12, new THREE.MeshBasicMaterial({ map: dmdT, toneMapped: false }), 0, 1.33, -0.545, grp);
    const hit = box(0.85, 2.1, 1.5, new THREE.MeshBasicMaterial(), 0, 1.05, -0.15, grp);
    return { col, mq, hit, blb, slots, tm, title: 'PINHEAD', blurb: 'Pinball where the ball is my head.' };
  });

  // ---- HEAD·INKO: a tall pachinko cabinet; a little head keeps dropping through its pegs ----
  machine('plinko', 1.55, grp => {
    const col = [0.4, 2.2, 3];
    box(0.76, 1.75, 0.6, std({ map: sideArt('#2fb8e0', '#1b0f30'), roughness: 0.5 }), 0, 0.875, -0.3, grp);
    const tm = tmold(grp, 0.77, 1.75, 0, 0.003, col);
    const ROWS = 12, COLS = 9, SL = ['#ff3fa4', '#ffd23f', '#7cf29a', '#3fe0ff', '#ffd23f', '#ff3fa4'];
    const drop = { row: 0, t: 0, from: 0.5, to: 0.5, slot: -1 };
    const face = screen(256, 400, (c, w, h, t) => {
      c.fillStyle = '#0c1a3a'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#dfe9f5'; for (let r = 0; r < ROWS; r++) for (let i = 0; i < COLS; i++) { c.beginPath(); c.arc(16 + i * 28 + (r % 2) * 14, 30 + r * 26, 3.5, 0, 7); c.fill(); }
      SL.forEach((cc, i) => { c.fillStyle = cc; c.globalAlpha = drop.slot === i && Math.floor(t * 10) % 2 ? 1 : 0.55; c.fillRect(6 + i * 41, h - 58, 37, 52); }); c.globalAlpha = 1;
      // the falling head hops peg to peg
      const k = Math.min(1, drop.t), x = (drop.from + (drop.to - drop.from) * k) * w, y = Math.min(h - 40, 30 + (drop.row - 1 + k) * 26 - Math.sin(k * Math.PI) * 9);
      if (starting === 'plinko') { c.fillStyle = 'rgba(12,26,58,.75)'; c.fillRect(0, h / 2 - 40, w, 80); label(c, 'PRESS START', w / 2, h / 2, 36, Math.floor(t * 8) % 2 ? '#fff6c8' : '#3fe0ff'); }
      if (drop.row <= ROWS + 1) { c.fillStyle = '#f7f3ea'; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.fillStyle = '#111'; c.fillRect(x - 6, y - 3, 5, 2); c.fillRect(x + 1, y - 3, 5, 2); }
    });
    plane(0.6, 0.94, new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), 0, 1.05, 0.005, grp);
    box(0.7, 0.32, 0.2, body, 0, 0.42, 0.12, grp);
    const slots = coinDoor(grp, 0, 0.42, 0.222);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), chrome); lever.position.set(0.25, 0.62, 0.15); lever.rotation.x = 0.6; grp.add(lever);
    const lk = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), red); lk.position.set(0.25, 0.67, 0.19); grp.add(lk);
    const mq = new THREE.MeshBasicMaterial({ map: marqueeTex('HEAD·INKO', 'drop your head, win nothing', '#2fb8e0', '#9a6cff'), toneMapped: false });
    plane(0.76, 0.24, mq, 0, 1.92, 0.0, grp); box(0.8, 0.3, 0.12, body, 0, 1.92, -0.07, grp);
    const blb = bulbs(grp, 0, 1.92, 0.006, 0.78, 0.26, 30);
    const hit = box(0.85, 2.1, 0.9, new THREE.MeshBasicMaterial(), 0, 1.05, -0.2, grp);
    function anim(dt, t, hot) {
      drop.t += dt * (hot ? 9 : 6);
      if (drop.t >= 1) { drop.t = 0; drop.row++; if (drop.row <= ROWS) sound('plink', 0.12); drop.from = drop.to; drop.to = Math.max(0.08, Math.min(0.92, drop.from + (rnd() < 0.5 ? -1 : 1) * 0.055));
        if (drop.row === ROWS + 1) drop.slot = Math.max(0, Math.min(5, Math.floor(drop.to * 6)));
        if (drop.row > ROWS + 8) { drop.row = 0; drop.from = drop.to = 0.3 + rnd() * 0.4; drop.slot = -1; } }
    }
    return { col, mq, hit, blb, slots, anim, tm, title: 'HEAD·INKO', blurb: 'Drop my head through the pins.' };
  });

  // ---- room dressing ----
  // an out-of-order cabinet: dark marquee, a screen full of static, a taped-on sign
  { const grp = new THREE.Group(); grp.position.set(-2.75, 0, -2.2); grp.rotation.y = 0.45; g.add(grp);
    box(0.72, 1.7, 0.6, std({ map: sideArt('#5a5470', '#1b1530'), roughness: 0.6 }), 0, 0.85, 0, grp);
    const stat = screen(96, 72, (c, w, h, t) => { const id = c.createImageData(w, h); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 120; id.data[i] = v * 0.8; id.data[i + 1] = v * 0.9; id.data[i + 2] = v; id.data[i + 3] = 255; } c.putImageData(id, 0, 0); if (Math.floor(t * 0.7) % 3 === 0) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, (t * 40) % h, w, 6); } });
    box(0.58, 0.46, 0.03, body, 0, 1.2, 0.31, grp); // bezel
    plane(0.5, 0.38, new THREE.MeshBasicMaterial({ map: stat, toneMapped: false, color: new THREE.Color(0.8, 0.8, 0.8) }), 0, 1.2, 0.327, grp);
    box(0.74, 0.26, 0.08, body, 0, 1.82, 0.27, grp); // marquee box
    dead = new THREE.MeshBasicMaterial({ map: marqueeTex('SPACE HEADS', 'insert coin', '#5a4a8a', '#2a1f4a'), toneMapped: false, color: new THREE.Color(0.3, 0.3, 0.3) });
    plane(0.7, 0.22, dead, 0, 1.82, 0.311, grp);
    const note = plane(0.3, 0.17, std({ map: tex(256, 144, (c, w, h) => { c.fillStyle = '#f4efe0'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,230,120,.6)'; c.fillRect(w / 2 - 40, -6, 80, 22); c.fillStyle = '#c8202e'; c.font = `900 40px ${FONT}`; c.textAlign = 'center'; c.fillText('OUT OF', w / 2, 66); c.fillText('ORDER', w / 2, 112); c.fillStyle = '#555'; c.font = '16px monospace'; c.fillText('(ate a head)', w / 2, 136); }), roughness: 0.9 }), 0.08, 1.12, 0.33, grp); note.rotation.z = -0.12;
    coinDoor(grp, 0, 0.4, 0.302); }
  // the high score board: real PINHEAD scores (global when api/scores is live, else this browser's), redrawn when they arrive
  { const drawBoard = list => (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#0c0718'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3fe0ff'; c.shadowColor = '#3fe0ff'; c.shadowBlur = 16; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20); c.shadowBlur = 0;
      label(c, 'HIGH SCORES', w / 2, 54, 46, '#fff6c8', '#ff3fa4', 6); c.font = 'bold 20px monospace'; c.fillStyle = '#ff9ad8'; c.textAlign = 'center'; c.fillText('PINHEAD', w / 2, 92);
      const rows = list.length ? list.slice(0, 5) : [{ name: '???', score: 0 }]; c.font = 'bold 28px monospace';
      rows.forEach((e, i) => { const y = 136 + i * 40; c.fillStyle = i === 0 ? '#ffd23f' : '#d8fbff'; c.textAlign = 'left'; c.fillText(`${i + 1}. ${e.name}`, 70, y); c.textAlign = 'right'; c.fillText(e.score ? e.score.toLocaleString() : 'be the first', w - 70, y); }); };
    const board = tex(512, 340, drawBoard([]));
    plane(1.05, 0.7, new THREE.MeshBasicMaterial({ map: board, toneMapped: false }), -2.45, 2.3, -2.87);
    topScores('pinball', 5).then(list => { drawBoard(list)(board.image.getContext('2d'), 512, 340); board.needsUpdate = true; }).catch(() => { }); }
  // a soda machine, glowing
  { const grp = new THREE.Group(); grp.position.set(3.15, 0, -2.5); grp.rotation.y = -0.35; g.add(grp);
    box(0.8, 1.85, 0.6, std({ color: 0xb0182e, roughness: 0.35, metalness: 0.3 }), 0, 0.925, 0, grp);
    const front = tex(256, 512, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff4a5e'); gr.addColorStop(1, '#a8102a'); c.fillStyle = gr; c.fillRect(0, 0, w * 0.68, h); c.save(); c.translate(w * 0.34, h * 0.45); c.rotate(-Math.PI / 2); label(c, 'MARBLE COLA', 0, 0, 58, '#fff', '#5a0010', 8); c.restore();
      c.fillStyle = '#1a1a20'; c.fillRect(w * 0.7, 0, w * 0.3, h); for (let i = 0; i < 6; i++) { c.fillStyle = ['#ffd23f', '#3fe0ff', '#7cf29a', '#ff9ad8', '#fff', '#ffb02e'][i]; c.fillRect(w * 0.76, 40 + i * 52, w * 0.18, 34); } c.fillStyle = '#000'; c.fillRect(w * 0.74, h - 120, w * 0.22, 60); });
    plane(0.74, 1.7, new THREE.MeshBasicMaterial({ map: front, toneMapped: false, color: new THREE.Color(1.1, 1.1, 1.1) }), 0, 0.95, 0.302, grp);
    pool(3.0, -2.0, 1.3, [2.6, 0.3, 0.5]).material.color.multiplyScalar(0.25); }
  // tokens on the carpet
  { const n = 26, tok = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 14), std({ color: 0xe0b040, metalness: 1, roughness: 0.3 }), n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { let x, z; do { x = (rnd() - 0.5) * 6; z = -1.2 + rnd() * 2.4; } while (Math.abs(x) < 0.6 && Math.abs(z + 0.7) < 0.6); o.position.set(x, 0.003, z); o.rotation.set((rnd() - 0.5) * 0.2, rnd() * 6, 0); o.updateMatrix(); tok.setMatrixAt(i, o.matrix); }
    g.add(tok); }

  // a shaft of light down from the hole in the ceiling, with dust drifting in it
  const shaftTex = tex(16, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.9, H, 24, 1, true), new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, color: new THREE.Color(0, 0, 0) }));
  shaft.position.set(0, H / 2, -0.7); g.add(shaft);
  const NM = 60, motes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.008, 0.008), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.3, 1.1), toneMapped: false, transparent: true, opacity: 0, depthWrite: false }), NM); motes.frustumCulled = false; g.add(motes);
  const moteD = Array.from({ length: NM }, () => ({ a: rnd() * 6.28, r: rnd() * 0.6, y: rnd() * H, s: 0.03 + rnd() * 0.06 }));

  // lights for the room (their intensity is driven by setLevel, so the gallery above isn't lit purple)
  const hemi = new THREE.HemisphereLight(0x9a7cff, 0x1a0b2e, 0); const dir = new THREE.DirectionalLight(0xff9ad8, 0); dir.position.set(1.5, Y + 4, 3); dir.target.position.set(0, Y, -1.5);
  hemi.visible = dir.visible = false; scene.add(hemi, dir, dir.target); // switched on when the floor gives way (fewer lights to shade up in the gallery)
  let hover = null, level = 0, scrT = 0; const tc = new THREE.Color(), mo = new THREE.Object3D();
  const api = {
    group: g, machines: M, games, sign,
    camPos: new THREE.Vector3(0, Y + 1.75, 4.9), camLook: new THREE.Vector3(0, Y + 0.92, -1.4),
    shift(dx, dz) { g.position.x += dx; g.position.z += dz; for (const v of [this.camPos, this.camLook, dir.position, dir.target.position]) { v.x += dx; v.z += dz; } },
    setShaft(x, z) { shaft.position.x = x - g.position.x; shaft.position.z = z - g.position.z; },
    setLevel(k) { level = k; hemi.intensity = 0.9 * k; dir.intensity = 1.1 * k; },
    lightsOn() { hemi.visible = dir.visible = true; },
    setHover(id) { hover = id || null; },
    start(id) { starting = id; scrT = 0; },
    hitTest(ray) { const hits = ray.intersectObjects(M.map(m => m.hit), false); if (!hits.length) return null; return M.find(m => m.hit === hits[0].object) || null; },
    update(dt, t) {
      if (level <= 0) return;
      M.forEach((m, i) => {
        const on = hover === m.id, k = on ? 1.6 + 0.3 * Math.sin(t * 10) : 1 + 0.08 * Math.sin(t * 2 + i);
        m.mq.color.setScalar(k); m.pool.material.color.setRGB(...m.col).multiplyScalar((on ? 0.55 : 0.28) * level);
        m.anim?.(dt, t, on);
        m.tm.color.setRGB(...m.col).multiplyScalar(on ? 0.7 + 0.3 * Math.sin(t * 12) : 0.4);
        const n = m.blb.count, speed = on ? 22 : 8;
        const all = starting === m.id && Math.floor(t * 10) % 2;
        for (let j = 0; j < n; j++) { const lit = all || (j + Math.floor(t * speed)) % 4 === 0; tc.setRGB(...m.col).multiplyScalar(lit ? 0.9 : 0.12); if (lit) tc.addScalar(0.6); m.blb.setColorAt(j, tc); }
        m.blb.instanceColor.needsUpdate = true;
        m.slots.forEach((s, j) => s.material.color.setRGB(Math.floor(t * 2 + j) % 2 ? 2.4 : 0.5, 0.15, 0.15));
      });
      neon.forEach((n, i) => n.color.setHSL((t * 0.05 + i * 0.33) % 1, 1, 0.55).multiplyScalar(2.2));
      sign.material.color.setScalar(Math.random() < 0.015 ? 0.35 : 1.25);
      if (dead) dead.color.setScalar(Math.random() < 0.06 ? 0.9 + Math.random() * 0.5 : 0.28); // a dying sign
      shaft.material.color.setRGB(0.36, 0.33, 0.28).multiplyScalar(level * (0.85 + 0.15 * Math.sin(t * 0.7)));
      moteD.forEach((d, i) => { d.y -= d.s * dt; if (d.y < 0) d.y = H; d.a += dt * 0.2; const sp = 0.5 + 0.5 * (1 - d.y / H); mo.position.set(shaft.position.x + Math.cos(d.a) * d.r * sp, d.y, shaft.position.z + Math.sin(d.a) * d.r * sp); mo.updateMatrix(); motes.setMatrixAt(i, mo.matrix); });
      motes.instanceMatrix.needsUpdate = true; motes.material.opacity = 0.7 * level;
      // the screens redraw at 20 Hz
      scrT -= dt; if (scrT <= 0) { scrT = 0.05; for (const s of screens) { s.draw(s.ctx, s.c.width, s.c.height, t); s.t.needsUpdate = true; } }
    },
  };
  return api;
}
