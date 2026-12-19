// The basement arcade: the room the head falls into. Three machines (bowling, the pinball table, the plinko cabinet)
// with attract-mode animations, chasing bulbs and coin doors, plus carpet, neon, a sign and a shaft of light from the
// hole above. Built once; update() animates, and the canvas screens redraw at 20 Hz only while you're down here.
import { top as topScores, GAMES } from './arcade/leaderboard.js';
export function* buildArcade(THREE, scene, Y, { games, sound = () => { } }) {
  const g = new THREE.Group(); g.position.y = Y; g.visible = false; scene.add(g);
  const tex = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; };
  const glow = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), toneMapped: false });
  const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
  const plane = (w, h, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); parent.add(o); return o; };
  const FONT = 'Impact, "Arial Black", sans-serif', INK = '#140a24';
  const label = (c, s, x, y, size, fill, stroke = INK, lw = size * 0.14, maxWidth = c.canvas.width * 0.92) => { c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(s, x, y, maxWidth); } c.fillStyle = fill; c.fillText(s, x, y, maxWidth); };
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
  yield;
  const signTex = tex(1024, 256, (c, w, h) => {
    c.shadowColor = '#ff3fa4'; c.shadowBlur = 24; label(c, 'THE BASEMENT', w / 2, h * 0.42, 150, '#ffe0f2', '#ff3fa4', 10);
    c.shadowColor = '#3fe0ff'; c.font = `700 46px ${FONT}`; c.fillStyle = '#d8fbff'; c.fillText('★ ARCADE ★ OPEN LATE ★', w / 2, h * 0.82, w * 0.9);
  });
  const sign = plane(3.07, 0.67, new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) }), 0, 2.46, -2.86);

  const glowTex = tex(128, 128, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
  const pool = (x, z, s, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(...col), toneMapped: false })); m.position.set(x, 0.005, z); g.add(m); return m; };

  const shade = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x090314, transparent: true, depthWrite: false });
  function footprint(grp, w, d, z) {
    const shadow = plane(w, d, shade, 0, 0.008, z, grp);
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 1; // darken the pool of light, too
  }

  yield;
  // ---- shared machine parts ----
  const body = std({ color: 0x1b1030, roughness: 0.4, metalness: 0.2 }), chrome = std({ color: 0xc8cfd8, metalness: 1, roughness: 0.25 }), red = std({ color: 0xd81e3a, roughness: 0.2, emissive: 0x400008 });
  // The printed panels include outlined lettering so that no system font or font load
  // timing can change a marquee. Only the game displays need a live canvas.
  const loader = new THREE.TextureLoader();
  function artwork(name, lit = false) {
    const map = loader.load(new URL(`./art/${name}.svg`, import.meta.url).href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return lit ? new THREE.MeshBasicMaterial({ map, toneMapped: false })
      : std({ map, roughness: 0.48, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.18 });
  }
  const coinTex = tex(192, 168, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, w, h);
    ['#36303d', '#b6bace', '#615569', '#d1bec0', '#3b3145'].forEach((s, i) => gr.addColorStop(i / 4, s));
    c.fillStyle = INK; c.fillRect(0, 0, w, h);
    c.fillStyle = gr; c.fillRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#251f30'; c.fillRect(13, 13, w - 26, h - 26);
    for (const x of [54, 138]) {
      c.fillStyle = gr; c.fillRect(x - 22, 22, 44, 73);
      c.fillStyle = '#120d22'; c.fillRect(x - 14, 25, 28, 66);
      c.fillStyle = '#fff0c8'; c.fillRect(x - 27, 105, 54, 26);
      c.fillStyle = INK; c.font = 'bold 20px monospace'; c.textAlign = 'center';
      c.fillText('25¢', x, 126); c.fillRect(x - 27, 134, 54, 11);
    }
  });
  const coinPlate = std({ map: coinTex, metalness: 0.28, roughness: 0.36 });
  const slotM = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.2), toneMapped: false });
  function coinDoor(grp, x, y, z, s = 1) {
    plane(0.24 * s, 0.21 * s, coinPlate, x, y, z, grp);
    return [-1, 1].map(k => plane(0.018 * s, 0.061 * s, slotM(), x + k * 0.0525 * s, y + 0.032 * s, z + 0.001, grp));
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

  yield;
  // ---- BUST BOWLING: an alley roller. Every few seconds a ball rolls up the lane and the pins go flying ----
  machine('bowl', -1.55, grp => {
    const col = [3, 0.9, 0.3];
    footprint(grp, 1.36, 1.08, 0.6);
    box(0.7, 0.8, 0.55, artwork('alley'), 0, 0.4, 0.55, grp);
    const tm = tmold(grp, 0.71, 0.8, 0, 0.83, col);
    box(0.62, 0.05, 0.42, chrome, 0, 0.82, 0.55, grp); // ball return trough
    const resin = tex(256, 128, (c, w, h) => {
      c.fillStyle = 'white'; c.fillRect(0, 0, w, h);
      for (const [x, y] of [[57, 45], [71, 45], [64, 57]]) {
        c.fillStyle = '#111323'; c.beginPath(); c.arc(x, y, 4.8, 0, 7); c.fill();
      }
    });
    const ballM = std({ color: 0xfff9df, map: resin, roughness: 0.18 });
    const ballGeo = new THREE.SphereGeometry(0.061, 24, 16);
    [0x008b99, 0xfff9df, 0xe42e26].forEach((color, i) => {
      const b = new THREE.Mesh(ballGeo, ballM.clone());
      b.material.color.setHex(color);
      b.rotation.z = (i - 1) * 0.44;
      b.position.set((i - 1) * 0.16, 0.906, 0.624); grp.add(b);
    });
    box(0.64, 0.032, 0.03, body, 0, 0.854, 0.734, grp);
    const slots = coinDoor(grp, 0, 0.365, 0.827);
    const laneTex = tex(256, 512, (c, w, h) => {
      c.fillStyle = '#b57033'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 19; i++) {
        const x = i * w / 19;
        for (let y = (i * 57) % 130 - 130; y < h; y += 130) {
          c.fillStyle = ['#ffcb83', '#ecab5d', '#efbd75'][(i + Math.floor(y / 130) + 3) % 3];
          c.fillRect(x, y, w / 19 - 0.8, 129);
        }
      }
      c.fillStyle = '#54232a'; c.fillRect(0, 407, w, 5);
      for (let i = -3; i <= 3; i++) {
        const x = w / 2 + i * 32, y = 250 + Math.abs(i) * 9;
        c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x + 10, y + 6); c.lineTo(x - 10, y + 6); c.fill();
        c.beginPath(); c.arc(x, 355, 3, 0, Math.PI * 2); c.fill();
      }
    });
    const slope = 0.17, deckY = z => 0.92 + 0.02 / Math.cos(slope) - Math.tan(slope) * (z + 0.35);
    const enamel = std({ color: 0x006372, roughness: 0.3 });
    const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.22, 0.28), toneMapped: false });
    box(0.56, 0.04, 1.6, std({ map: laneTex, roughness: 0.3 }), 0, 0.92, -0.35, grp).rotation.x = slope;
    for (const s of [-1, 1]) {
      box(0.06, 0.14, 1.6, enamel, s * 0.31, 0.98, -0.35, grp).rotation.x = slope;
      box(0.025, 0.008, 1.6, light, s * 0.31, 1.054, -0.35, grp).rotation.x = slope;
    }
    box(0.74, 0.55, 0.1, artwork('alley-back'), 0, 1.355, -1.16, grp);
    // A single turned profile and striped glaze, shared by the ten moving pins.
    const pinGeo = new THREE.LatheGeometry([
      [0, -53], [16, -53], [23, -30], [23, -20], [11, 7],
      [10, 17], [15, 32], [14, 40], [9, 48], [0, 51],
    ].map(([x, y]) => new THREE.Vector2(x / 1000, y / 1000)), 12);
    const pinM = std({ roughness: 0.25, map: tex(8, 128, (c, w, h) => {
      c.fillStyle = '#fff9e9'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#c6061e'; c.fillRect(0, 49, w, 8); c.fillRect(0, 61, w, 8);
    }) });
    const pins = [];
    for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) {
      const p = new THREE.Mesh(pinGeo, pinM), z = -0.895 - r * 0.055;
      p.home = new THREE.Vector3((i - r / 2) * 0.07, deckY(z) + 0.053, z); p.position.copy(p.home); grp.add(p); pins.push(p);
    }
    const roller = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 10), ballM); roller.visible = false; grp.add(roller);
    let lastScore = '';
    const score = screen(256, 80, (c, w, h, t) => { c.fillStyle = '#0a0300'; c.fillRect(0, 0, w, h); c.font = 'bold 34px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; const go = starting === 'bowl', flash = (go || lastScore === 'STRIKE!') && Math.floor(t * 8) % 2; c.fillStyle = flash ? '#fff2c0' : '#ff9a2a'; c.fillText(go ? 'PRESS START' : lastScore || 'ROLL A HEAD', w / 2, h / 2 + 2, w - 16); });
    plane(0.53, 0.165, new THREE.MeshBasicMaterial({ map: score, toneMapped: false }), 0, 1.397, -1.107, grp);
    const mq = artwork('bowling', true);
    box(0.91, 0.39, 0.1, body, 0, 1.81, -1.155, grp);
    plane(0.85, 0.33, mq, 0, 1.81, -1.101, grp);
    const blb = bulbs(grp, 0, 1.81, -1.095, 0.88, 0.36, 34);
    const hit = box(0.91, 2, 2.04, new THREE.MeshBasicMaterial(), 0, 1, -0.18, grp);
    // attract cycle: roll (1.1 s), pins fly, settle, then sweep back
    const A = { t: 2.5 * rnd(), phase: 'wait', fly: pins.map(() => ({ v: new THREE.Vector3(), w: new THREE.Vector3() })) };
    const along = u => {
      const z = -0.35 + Math.cos(slope) * (u - 0.5) * 1.6;
      return new THREE.Vector3(0, deckY(z) + 0.035, z);
    };
    const axis = new THREE.Vector3();
    const reach = v => 0.053 * Math.abs(v) + 0.023 * Math.sqrt(Math.max(0, 1 - v * v));
    function anim(dt, t, hot) {
      A.t += dt * (hot ? 1.6 : 1);
      if (A.phase === 'wait' && A.t > 3) { A.phase = 'roll'; A.t = 0; roller.visible = true; lastScore = ''; sound('roll', 0.35); }
      else if (A.phase === 'roll') { const u = 1 - Math.min(1, A.t / 1.1) * 0.82; roller.position.copy(along(u)); roller.rotation.x -= dt * 22; if (A.t >= 1.1) { A.phase = 'fly'; A.t = 0; roller.visible = false; sound('pins', 0.6); lastScore = rnd() < 0.7 ? 'STRIKE!' : `${6 + Math.floor(rnd() * 4)} PINS`; pins.forEach((p, i) => { const f = A.fly[i]; f.v.set(p.home.x * 6 + (rnd() - 0.5) * 0.8, 0.6 + rnd() * 0.9, -0.4 - rnd() * 0.6); f.w.set((rnd() - 0.5) * 18, (rnd() - 0.5) * 8, (rnd() - 0.5) * 18); }); } }
      else if (A.phase === 'fly') {
        pins.forEach((p, i) => {
          const { v, w } = A.fly[i], pos = p.position;
          v.y -= 6 * dt; pos.addScaledVector(v, dt);
          p.rotation.x += w.x * dt; p.rotation.z += w.z * dt;
          // Rebound at the inside faces of the model's rails and backboard.
          axis.set(0, 1, 0).applyQuaternion(p.quaternion);
          const wall = 0.28 - reach(axis.x), back = -1.11 + reach(axis.z);
          if (Math.abs(pos.x) > wall) {
            const side = Math.sign(pos.x);
            pos.x = side * wall; v.x = -side * Math.abs(v.x) * 0.48;
          }
          if (pos.z < back) { pos.z = back; v.z = Math.abs(v.z) * 0.4; }
          const floor = deckY(pos.z) + reach(axis.y);
          if (pos.y < floor) { pos.y = floor; v.multiplyScalar(0.32); v.y = Math.abs(v.y); w.multiplyScalar(0.5); }
        });
        if (A.t > 1.6) { A.phase = 'reset'; A.t = 0; }
      }
      else if (A.phase === 'reset') { const k = Math.min(1, A.t / 0.6); pins.forEach(p => { p.position.lerp(p.home, k); p.rotation.x *= 1 - k; p.rotation.z *= 1 - k; }); if (k >= 1) { A.phase = 'wait'; A.t = 0; } }
    }
    return { col, mq, hit, blb, slots, anim, tm, title: 'Bust Bowling', blurb: 'Roll your own head at ten pins.' };
  });

  yield;
  // ---- PINHEAD: the pinball table, with a ball running around its playfield and a display that cycles ----
  machine('pinball', 0, grp => {
    const col = [2.6, 0.5, 2.0];
    for (const [x, z] of [[-0.33, 0.45], [0.33, 0.45], [-0.33, -0.55], [0.33, -0.55]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.8, 8), chrome); l.position.set(x, 0.4, z); grp.add(l); const f = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), chrome); f.position.set(x, 0.01, z); grp.add(f); }
    const pf = screen(256, 480, (c, w, h, t) => {
      c.fillStyle = '#261441'; c.fillRect(0, 0, w, h);
      c.lineJoin = 'round'; c.lineCap = 'round';
      for (const side of [-1, 1]) {
        c.save(); c.translate(w / 2, 0); c.scale(side, 1);
        c.strokeStyle = '#f54367'; c.lineWidth = 17;
        c.beginPath(); c.moveTo(0, 40); c.quadraticCurveTo(107, 30, 107, 154);
        c.lineTo(107, 385); c.lineTo(24, 452); c.stroke();
        c.strokeStyle = '#ffdb85'; c.lineWidth = 5; c.stroke();
        c.fillStyle = '#00cad9'; c.beginPath();
        c.moveTo(82, 189); c.lineTo(30, 238); c.lineTo(91, 217); c.fill();
        c.fillStyle = '#ffb117'; c.beginPath();
        c.moveTo(82, 294); c.lineTo(41, 389); c.lineTo(86, 363); c.closePath(); c.fill();
        c.strokeStyle = '#fff0c6'; c.stroke(); c.restore();
      }
      for (const [x, y] of [[82, 114], [174, 114], [128, 188]]) {
        c.fillStyle = '#ff4383'; c.beginPath(); c.arc(x, y, 33, 0, 7); c.fill();
        c.strokeStyle = '#fff4c8'; c.lineWidth = 5; c.stroke();
        c.fillStyle = Math.floor(t * 4 + x) % 3 ? '#ffbd26' : '#fff';
        c.beginPath(); c.arc(x, y, 18, 0, 7); c.fill();
      }
      'PINHEAD'.split('').forEach((ch, i) => { const on = Math.floor(t * 6) % 9 > i; c.fillStyle = on ? ['#ff5a5a', '#ffb02e', '#ffe14a', '#6ef08a', '#5ab8ff', '#9a7cff', '#ff6ad5'][i] : '#5a4a3a'; c.beginPath(); c.arc(w * (0.2 + i * 0.1), h * 0.56, 9, 0, 7); c.fill(); });
      label(c, 'PINHEAD', w / 2, h * 0.64, 34, '#ffd23f', INK, 4, 144);
      // the ball: a white head running laps of the table
      const a = t * 2.2, bx = w * (0.5 + 0.3 * Math.sin(a) * Math.cos(a * 0.37)), by = h * (0.45 + 0.3 * Math.cos(a * 1.3));
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(bx + 3, by + 3, 10, 0, 7); c.fill(); c.fillStyle = '#f7f3ea'; c.beginPath(); c.arc(bx, by, 10, 0, 7); c.fill();
      c.fillStyle = '#f4f1ea'; c.save(); c.translate(w * 0.36, h * 0.88); c.rotate(0.45 - (Math.sin(t * 5) > 0.7 ? 0.6 : 0)); c.fillRect(0, -6, 52, 12); c.restore(); c.save(); c.translate(w * 0.64, h * 0.88); c.rotate(Math.PI - 0.45 + (Math.sin(t * 5 + 2) > 0.7 ? 0.6 : 0)); c.fillRect(0, -6, 52, 12); c.restore();
    });
    const top = new THREE.Group(); top.position.set(0, 0.92, -0.05); top.rotation.x = 0.1; grp.add(top);
    box(0.74, 0.26, 1.25, artwork('flashes'), 0, -0.1, 0, top);
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color(...col).multiplyScalar(0.45), toneMapped: false }); for (const sx of [-1, 1]) box(0.012, 0.012, 1.26, tm, sx * 0.375, -0.2, 0, top); box(0.75, 0.012, 0.012, tm, 0, -0.2, 0.632, top);
    const glass = plane(0.66, 1.17, new THREE.MeshStandardMaterial({ map: pf, emissive: 0xffffff, emissiveMap: pf, emissiveIntensity: 0.34, roughness: 0.33 }), 0, 0.031, 0, top); glass.rotation.x = -Math.PI / 2;
    for (const s of [-1, 1]) box(0.03, 0.04, 1.27, chrome, s * 0.37, 0.04, 0, top);
    box(0.78, 0.05, 0.06, chrome, 0, 0.05, 0.63, top);
    for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12).rotateZ(Math.PI / 2), red); b.position.set(s * 0.385, -0.05, 0.5); top.add(b); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), red); knob.position.set(0.25, -0.1, 0.69); top.add(knob);
    box(0.76, 0.009, 0.062, tm, 0, 0.078, 0.63, top);
    const slots = coinDoor(top, 0, -0.12, 0.626, 0.85);
    // The backbox sits on a neck fixed to the high end of the playfield.
    box(0.71, 0.16, 0.19, body, 0, 1.045, -0.63, grp);
    box(0.72, 0.02, 0.21, tm, 0, 1.06, -0.63, grp);
    box(0.9, 0.91, 0.24, body, 0, 1.56, -0.66, grp);
    const mq = artwork('pinhead', true);
    plane(0.84, 0.636, mq, 0, 1.667, -0.536, grp);
    const blb = bulbs(grp, 0, 1.667, -0.529, 0.87, 0.666, 42);
    const speaker = new THREE.MeshBasicMaterial({ map: tex(96, 96, (c, w, h) => {
      c.fillStyle = '#120b1d'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#987797'; c.lineWidth = 4;
      c.beginPath(); c.arc(48, 48, 42, 0, 7); c.stroke(); c.clip();
      c.fillStyle = '#624a70';
      for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) c.fillRect(x, y, 6, 6);
    }) });
    for (const x of [-0.37, 0.37]) plane(0.121, 0.121, speaker, x, 1.22, -0.536, grp);
    const msgs = ['INSERT HEAD', 'PINHEAD', 'HIGH SCORE', 'FREE PLAY'];
    const dmdT = screen(256, 52, (c, w, h, t) => { c.fillStyle = '#0a0300'; c.fillRect(0, 0, w, h); c.font = 'bold 30px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ff9a2a'; const m = starting === 'pinball' ? 'PRESS START' : msgs[Math.floor(t / 2.5) % msgs.length], k = (t % 2.5) / 2.5; c.globalAlpha = starting === 'pinball' ? (Math.floor(t * 8) % 2 ? 1 : 0.4) : Math.max(0.4, Math.min(1, k * 6, (1 - k) * 6)); c.fillText(m, w / 2, h / 2); c.globalAlpha = 1; c.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1); });
    plane(0.6, 0.12, new THREE.MeshBasicMaterial({ map: dmdT, toneMapped: false }), 0, 1.22, -0.536, grp);
    const hit = box(0.9, 2.1, 1.5, new THREE.MeshBasicMaterial(), 0, 1.05, -0.15, grp);
    return { col, mq, hit, blb, slots, tm, title: 'PINHEAD', blurb: 'Pinball where the ball is my head.' };
  });

  yield;
  // ---- HEAD·INKO: a tall pachinko cabinet; a little head keeps dropping through its pegs ----
  machine('plinko', 1.55, grp => {
    const col = [0.4, 2.2, 3];
    footprint(grp, 1.42, 1.19, -0.17);
    box(0.76, 1.75, 0.6, artwork('drops'), 0, 0.875, -0.3, grp);
    const tm = tmold(grp, 0.77, 1.75, 0, 0.003, col);
    const ROWS = 12, COLS = 9;
    const prizes = ['♛', '100', '×', '×', '50', '♛'];
    const colors = ['#ffdc39', '#5bffbe', '#ff6380', '#ff6380', '#7de9ff', '#ffdc39'];
    const board = document.createElement('canvas');
    board.width = 256; board.height = 400;
    const ctx = board.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 400);
    sky.addColorStop(0, '#0a2355'); sky.addColorStop(0.68, '#302074'); sky.addColorStop(1, '#0b0f33');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, 256, 400);
    for (let row = 0; row < ROWS; row++) {
      const odd = row % 2;
      for (let i = 0; i < COLS - odd; i++) {
        const x = 16 + i * 28 + odd * 14, y = 30 + row * 26;
        ctx.fillStyle = '#5983c7'; ctx.beginPath(); ctx.arc(x, y + 2, 5, 0, 7); ctx.fill();
        ctx.fillStyle = '#edffff'; ctx.beginPath(); ctx.arc(x, y, 3.7, 0, 7); ctx.fill();
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    prizes.forEach((prize, i) => {
      const x = 25 + i * 41;
      ctx.fillStyle = colors[i]; ctx.beginPath(); ctx.roundRect(x - 18, 343, 36, 52, 6); ctx.fill();
      ctx.fillStyle = '#1b1246'; ctx.font = prize.length > 1 ? '900 18px monospace' : 'bold 28px sans-serif';
      ctx.fillText(prize, x, 370, 32);
    });
    const drop = { row: 0, t: 0, from: 0.5, to: 0.5, slot: -1 };
    const face = screen(256, 400, (c, w, h, t) => {
      c.drawImage(board, 0, 0);
      if (drop.slot >= 0 && Math.floor(t * 10) % 2) {
        c.fillStyle = '#ffffffaa'; c.fillRect(7 + drop.slot * 41, 343, 36, 52);
      }
      // the falling head hops peg to peg
      const k = Math.min(1, drop.t), x = (drop.from + (drop.to - drop.from) * k) * w, y = Math.min(h - 40, 30 + (drop.row - 1 + k) * 26 - Math.sin(k * Math.PI) * 9);
      if (starting === 'plinko') { c.fillStyle = 'rgba(12,26,58,.75)'; c.fillRect(0, h / 2 - 40, w, 80); label(c, 'PRESS START', w / 2, h / 2, 36, Math.floor(t * 8) % 2 ? '#fff6c8' : '#3fe0ff'); }
      if (drop.row <= ROWS + 1) { c.fillStyle = '#f7f3ea'; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill(); c.fillStyle = '#111'; c.fillRect(x - 6, y - 3, 5, 2); c.fillRect(x + 1, y - 3, 5, 2); }
    });
    plane(0.6, 0.94, new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), 0, 1.05, 0.005, grp);
    box(0.72, 0.072, 0.23, chrome, 0, 0.522, 0.11, grp);
    box(0.715, 0.019, 0.022, tm, 0, 0.524, 0.227, grp);
    const slots = coinDoor(grp, 0, 0.31, 0.005);
    const launch = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 14), red);
    launch.position.set(-0.232, 0.568, 0.13); grp.add(launch);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), chrome); lever.position.set(0.25, 0.62, 0.15); lever.rotation.x = 0.6; grp.add(lever);
    const lk = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), red); lk.position.set(0.25, 0.67, 0.19); grp.add(lk);
    const mq = artwork('head-inko', true);
    plane(0.805, 0.255, mq, 0, 1.91, 0, grp);
    box(0.86, 0.31, 0.12, body, 0, 1.91, -0.07, grp);
    const blb = bulbs(grp, 0, 1.91, 0.006, 0.83, 0.28, 32);
    const hit = box(0.85, 2.1, 0.9, new THREE.MeshBasicMaterial(), 0, 1.05, -0.2, grp);
    function anim(dt, t, hot) {
      drop.t += dt * (hot ? 9 : 6);
      if (drop.t >= 1) { drop.t = 0; drop.row++; if (drop.row <= ROWS) sound('plink', 0.12); drop.from = drop.to; drop.to = Math.max(0.08, Math.min(0.92, drop.from + (rnd() < 0.5 ? -1 : 1) * 0.055));
        if (drop.row === ROWS + 1) drop.slot = Math.max(0, Math.min(5, Math.floor(drop.to * 6)));
        if (drop.row > ROWS + 8) { drop.row = 0; drop.from = drop.to = 0.3 + rnd() * 0.4; drop.slot = -1; } }
    }
    return { col, mq, hit, blb, slots, anim, tm, title: 'HEAD·INKO', blurb: 'Drop my head through the pins.' };
  });

  yield;
  // ---- room dressing ----
  // an out-of-order cabinet: dark marquee, a screen full of static, a taped-on sign
  { const grp = new THREE.Group(); grp.position.set(-2.79, 0, -2.22); grp.rotation.y = 0.45; g.add(grp);
    footprint(grp, 1.34, 1.08, 0.08);
    box(0.72, 1.7, 0.6, artwork('orbit'), 0, 0.85, 0, grp);
    let id = null; const stat = screen(96, 72, (c, w, h, t) => { if (!id || id.width !== w || id.height !== h) id = c.createImageData(w, h); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 120; id.data[i] = v * 0.8; id.data[i + 1] = v * 0.9; id.data[i + 2] = v; id.data[i + 3] = 255; } c.putImageData(id, 0, 0); if (Math.floor(t * 0.7) % 3 === 0) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, (t * 40) % h, w, 6); } });
    box(0.58, 0.46, 0.03, body, 0, 1.2, 0.31, grp); // bezel
    plane(0.5, 0.38, new THREE.MeshBasicMaterial({ map: stat, toneMapped: false, color: new THREE.Color(0.8, 0.8, 0.8) }), 0, 1.2, 0.327, grp);
    box(0.74, 0.26, 0.08, body, 0, 1.82, 0.27, grp); // marquee box
    dead = artwork('space-heads', true);
    plane(0.7, 0.22, dead, 0, 1.82, 0.314, grp);
    // The joystick still works. The tube, less so.
    box(0.715, 0.085, 0.215, body, 0, 0.85, 0.4, grp);
    box(0.712, 0.017, 0.015, std({ color: 0x9761c3 }), 0, 0.87, 0.51, grp);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.017, 0.096, 8), chrome);
    stick.position.set(-0.175, 0.94, 0.425); grp.add(stick);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.041, 14, 10), red);
    handle.position.set(-0.175, 0.997, 0.425); grp.add(handle);
    for (const x of [0.076, 0.155, 0.234]) {
      const button = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.035, 0.025, 10), x === 0.155 ? red : chrome);
      button.position.set(x, 0.901, 0.433); grp.add(button);
    }
    const paper = tex(256, 176, (c, w) => {
      c.fillStyle = '#f6e9c4'; c.fillRect(0, 16, w, 155);
      c.fillStyle = '#d9b064bf'; c.fillRect(70, 0, 116, 34);
      c.fillStyle = '#b4202e'; c.textAlign = 'center'; c.font = '900 43px sans-serif';
      c.fillText('OUT OF', w / 2, 82, 220); c.fillText('ORDER', w / 2, 125, 215);
      c.fillStyle = '#3c2a30'; c.font = 'bold 20px monospace'; c.fillText('(ate a head)', w / 2, 156);
    });
    const note = plane(0.318, 0.219, std({ map: paper, alphaTest: 0.4 }), 0.075, 1.14, 0.332, grp);
    note.rotation.z = -0.115;
    coinDoor(grp, -0.114, 0.489, 0.304); }
  let scoreBoard;
  yield;
  // the high score board: real scores (global when api/scores is live, else this browser's), cycling PINHEAD, HEAD·INKO
  // and Bust Bowling every HOLD seconds. It holds still while you point at it; a click opens the full lists (board-view.js).
  const scores = {}, HOLD = 7, FADE = 0.5; let boardT = 0, boardHot = false, boardGlow = 0, shown = 0;
  const loadScores = () => Promise.all(GAMES.map(({ id }) => topScores(id, 10).then(l => { scores[id] = l; }, () => { scores[id] ??= []; })));
  { const art = screen(512, 340, (c, w, h) => {
      const per = boardT / HOLD, k = (per % 1) * HOLD, a = Math.max(0, Math.min(1, k / FADE, (HOLD - k) / FADE)); shown = Math.floor(per) % GAMES.length;
      const { id, title, color } = GAMES[shown], list = scores[id];
      c.clearRect(0, 0, w, h); c.fillStyle = '#0c0718'; c.fillRect(0, 0, w, h);
      c.strokeStyle = boardGlow > 0.5 ? '#b8f6ff' : '#3fe0ff'; c.shadowColor = '#3fe0ff'; c.shadowBlur = 16 + 14 * boardGlow; c.lineWidth = 6; c.strokeRect(10, 10, w - 20, h - 20); c.shadowBlur = 0;
      label(c, 'HIGH SCORES', w / 2, 52, 46, '#fff6c8', '#ff3fa4', 6);
      // the game's name and its top 5 fade out and back in as the board turns over
      c.globalAlpha = a; const dy = (1 - a) * 6;
      c.font = 'bold 20px monospace'; c.fillStyle = color; c.textAlign = 'center'; c.fillText(title, w / 2, 90 + dy);
      const rows = !list ? [{ name: '···', score: -1 }] : list.length ? list.slice(0, 5) : [{ name: '???', score: 0 }]; c.font = 'bold 28px monospace';
      rows.forEach((e, i) => { const y = 132 + i * 37 + dy; c.fillStyle = i === 0 ? '#ffd23f' : '#d8fbff'; c.textAlign = 'left'; c.fillText(`${i + 1}. ${e.name}`, 70, y); c.textAlign = 'right'; c.fillText(e.score > 0 ? e.score.toLocaleString() : e.score < 0 ? '' : 'be the first', w - 70, y); });
      // which of the three boards this is
      c.globalAlpha = 1; GAMES.forEach((gm, i) => { c.fillStyle = i === shown ? gm.color : '#3a2f55'; c.beginPath(); c.arc(w / 2 + (i - 1) * 22, h - 30, i === shown ? 6 : 4.5, 0, 7); c.fill(); });
    });
    scoreBoard = plane(0.96, 0.63, new THREE.MeshBasicMaterial({ map: art, toneMapped: false }), -2.47, 2.34, -2.87);
    loadScores(); }
  yield;
  // a soda machine, glowing
  { const grp = new THREE.Group(); grp.position.set(3.005, 0, -2.5); grp.rotation.y = -0.35; g.add(grp);
    footprint(grp, 1.48, 1.16, 0.08);
    box(0.8, 1.85, 0.6, std({ color: 0xb0182e, roughness: 0.35, metalness: 0.3 }), 0, 0.925, 0, grp);
    plane(0.767, 1.73, artwork('marble-cola', true), 0, 0.967, 0.305, grp);
    box(0.79, 0.095, 0.61, body, 0, 0.05, 0, grp);
    box(0.435, 0.074, 0.06, chrome, -0.12, 0.075, 0.32, grp);
    plane(0.406, 0.046, body, -0.12, 0.077, 0.352, grp);
    pool(3.0, -2.0, 1.3, [2.6, 0.3, 0.5]).material.color.multiplyScalar(0.25); }
  yield;
  // tokens on the carpet
  { const n = 26, tok = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 14), std({ color: 0xe0b040, metalness: 1, roughness: 0.3 }), n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { let x, z; do { x = (rnd() - 0.5) * 6; z = -1.2 + rnd() * 2.4; } while (Math.abs(x) < 0.6 && Math.abs(z + 0.7) < 0.6); o.position.set(x, 0.003, z); o.rotation.set((rnd() - 0.5) * 0.2, rnd() * 6, 0); o.updateMatrix(); tok.setMatrixAt(i, o.matrix); }
    g.add(tok); }

  yield;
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
    camPos: new THREE.Vector3(0, Y + 1.75, 4.9), camLook: new THREE.Vector3(0, Y + 0.974, -1.4),
    shift(dx, dz) { g.position.x += dx; g.position.z += dz; for (const v of [this.camPos, this.camLook, dir.position, dir.target.position]) { v.x += dx; v.z += dz; } },
    setShaft(x, z) { shaft.position.x = x - g.position.x; shaft.position.z = z - g.position.z; },
    setLevel(k) { level = k; hemi.intensity = 0.9 * k; dir.intensity = 1.1 * k; },
    lightsOn(on = true) { hemi.visible = dir.visible = on; },
    // In the phone carousel each machine gets a narrow slice of the back wall.
    setPortrait(portrait) {
      sign.scale.setScalar(portrait ? 0.33 : 1);
      sign.position.y = portrait ? 2.33 : 2.46;
      scoreBoard.scale.setScalar(portrait ? 0.64 : 1);
      scoreBoard.position.x = portrait ? M[0].grp.position.x : -2.47;
    },
    setHover(id) { hover = id || null; },
    start(id) { starting = id; scrT = 0; },
    hitTest(ray) { const hits = ray.intersectObjects(M.map(m => m.hit), false); if (!hits.length) return null; return M.find(m => m.hit === hits[0].object) || null; },
    // the wall's high score board: hover lights it and pauses the cycle, a click opens the full lists on the board showing
    board: {
      hit: ray => ray.intersectObject(scoreBoard, false).length > 0,
      setHover(on) { boardHot = !!on; },
      get game() { return GAMES[shown].id; },
      reload: loadScores,
      screenPos(camera) { const p = scoreBoard.getWorldPosition(new THREE.Vector3()).project(camera); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight }; },
    },
    update(dt, t) {
      if (level <= 0) return;
      // the board turns over every HOLD s; pointed at, it finishes any turn in progress and then waits
      const bk = boardT % HOLD; if (!boardHot || bk < FADE || bk > HOLD - FADE) boardT += dt;
      boardGlow += ((boardHot ? 1 : 0) - boardGlow) * Math.min(1, dt * 10); scoreBoard.material.color.setScalar(1 + 0.22 * boardGlow);
      M.forEach((m, i) => {
        const on = hover === m.id, k = on ? 1.16 + 0.09 * Math.sin(t * 10) : 1 + 0.08 * Math.sin(t * 2 + i);
        m.mq.color.setScalar(k); m.pool.material.color.setRGB(...m.col).multiplyScalar((on ? 0.55 : 0.28) * level);
        m.anim?.(dt, t, on);
        m.tm.color.setRGB(...m.col).multiplyScalar(on ? 0.7 + 0.3 * Math.sin(t * 12) : 0.4);
        const n = m.blb.count, speed = on ? 22 : 8;
        const all = starting === m.id && Math.floor(t * 10) % 2;
        for (let j = 0; j < n; j++) { const lit = all || (j + Math.floor(t * speed)) % 4 === 0; tc.setRGB(...m.col).multiplyScalar(lit ? (all ? 0.6 : 0.9) : 0.12); if (lit) tc.addScalar(all ? 0.3 : 0.6); m.blb.setColorAt(j, tc); } // the start strobe (all) is a notch dimmer than the chase
        m.blb.instanceColor.needsUpdate = true;
        m.slots.forEach((s, j) => s.material.color.setRGB(Math.floor(t * 2 + j) % 2 ? 2.4 : 0.5, 0.15, 0.15));
      });
      neon.forEach((n, i) => n.color.setHSL((t * 0.05 + i * 0.33) % 1, 1, 0.55).multiplyScalar(2.2));
      sign.material.color.setScalar(Math.random() < 0.015 ? 0.35 : 1.25);
      if (dead) dead.color.setScalar(Math.random() < 0.06 ? 0.8 + Math.random() * 0.22 : 0.46); // a dying sign
      shaft.material.color.setRGB(0.13, 0.12, 0.09).multiplyScalar(level * (0.85 + 0.15 * Math.sin(t * 0.7)));
      moteD.forEach((d, i) => { d.y -= d.s * dt; if (d.y < 0) d.y = H; d.a += dt * 0.2; const sp = 0.5 + 0.5 * (1 - d.y / H); mo.position.set(shaft.position.x + Math.cos(d.a) * d.r * sp, d.y, shaft.position.z + Math.sin(d.a) * d.r * sp); mo.updateMatrix(); motes.setMatrixAt(i, mo.matrix); });
      motes.instanceMatrix.needsUpdate = true; motes.material.opacity = 0.7 * level;
      // the screens redraw at 20 Hz
      scrT -= dt; if (scrT <= 0) { scrT = 0.05; for (const s of screens) { s.draw(s.ctx, s.c.width, s.c.height, t); s.t.needsUpdate = true; } }
    },
  };
  return api;
}
