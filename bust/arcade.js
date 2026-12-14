// The basement arcade: the room the head falls into. Three machines (bowling, the pinball table, the plinko cabinet),
// carpet, neon and a sign. Everything here is built once; update() only animates lights and screens.
export function buildArcade(THREE, scene, Y, { games }) {
  const g = new THREE.Group(); g.position.y = Y; scene.add(g);
  const tex = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; };
  const glow = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), toneMapped: false });
  const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
  const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };
  const plane = (w, h, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); parent.add(o); return o; };
  const FONT = 'Impact, "Arial Black", sans-serif', INK = '#140a24';
  const label = (c, s, x, y, size, fill, stroke = INK, lw = size * 0.14) => { c.font = `900 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeText(s, x, y); } c.fillStyle = fill; c.fillText(s, x, y); };

  // ---- the room ----
  const carpet = tex(512, 512, (c, w, h) => {
    c.fillStyle = '#120a26'; c.fillRect(0, 0, w, h);
    const cols = ['#ff3fa4', '#3fe0ff', '#ffd23f', '#7cf29a', '#9a6cff']; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) {
      c.save(); c.translate(r() * w, r() * h); c.rotate(r() * 6.28); c.strokeStyle = c.fillStyle = cols[i % cols.length]; c.lineWidth = 5; const k = i % 4;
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
  // neon strips along the bottom of the walls, and a big sign on the back wall
  const neon = [[0.2, 2.2, 3], [3, 0.3, 2.2], [2.6, 2.4, 0.3]].map(glow);
  box(9.6, 0.03, 0.03, neon[0], 0, 0.06, -2.88); box(0.03, 0.03, 8.6, neon[1], -4.58, 0.06, 0.3); box(0.03, 0.03, 8.6, neon[1], 4.58, 0.06, 0.3);
  const signTex = tex(1024, 256, (c, w, h) => {
    c.shadowColor = '#ff3fa4'; c.shadowBlur = 24; label(c, 'THE BASEMENT', w / 2, h * 0.42, 150, '#ffe0f2', '#ff3fa4', 10);
    c.shadowColor = '#3fe0ff'; c.font = `700 46px ${FONT}`; c.fillStyle = '#d8fbff'; c.fillText('★ ARCADE ★ OPEN LATE ★ NO ADULT SUPERVISION ★', w / 2, h * 0.84);
  });
  const sign = plane(3.5, 0.875, new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }), 0, 2.32, -2.86);

  // a pool of light under each machine and a soft glow texture for it
  const glowTex = tex(128, 128, (c, w) => { const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
  const pool = (x, z, s, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(...col), toneMapped: false })); m.position.set(x, 0.005, z); g.add(m); return m; };

  // ---- the machines ----
  const body = std({ color: 0x1b1030, roughness: 0.4, metalness: 0.2 }), chrome = std({ color: 0xc8cfd8, metalness: 1, roughness: 0.25 }), black = std({ color: 0x08060c, roughness: 0.5 });
  const sideArt = (a, b) => tex(256, 512, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 0.25; c.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(0, h * 0.2 + i * 40); c.lineTo(w, h * 0.05 + i * 40); c.lineTo(w, h * 0.05 + i * 40 + 14); c.lineTo(0, h * 0.2 + i * 40 + 14); c.fill(); } });
  const marqueeTex = (title, sub, a, b) => tex(512, 160, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, a); gr.addColorStop(1, b); c.fillStyle = gr; c.fillRect(0, 0, w, h); label(c, title, w / 2, h * 0.44, 86, '#fff6c8', INK, 12); c.font = `700 26px ${FONT}`; c.fillStyle = '#fff'; c.fillText(sub, w / 2, h * 0.84); });
  const M = [];
  function machine(id, x, build) { const grp = new THREE.Group(); grp.position.set(x, 0, -1.75); g.add(grp); const m = { id, grp, ...build(grp) }; m.pool = pool(x, -1.2, 1.5, m.col); m.hit.visible = false; M.push(m); return m; }

  // BUST BOWLING: an alley roller — a short lane that rises toward ten pins
  machine('bowl', -1.55, grp => {
    const col = [3, 0.9, 0.3];
    box(0.7, 0.8, 0.55, std({ map: sideArt('#ff7a2e', '#5a1030'), roughness: 0.5 }), 0, 0.4, 0.55, grp);
    const lane = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 1.6), std({ map: tex(128, 512, (c, w, h) => { c.fillStyle = '#d9a35a'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(120,70,20,.35)'; for (let x = 0; x < w; x += 12) c.fillRect(x, 0, 2, h); c.fillStyle = '#6b2a10'; for (let i = 0; i < 7; i++) { c.beginPath(); const ax = 14 + i * 17, ay = h * 0.55; c.moveTo(ax, ay - 14); c.lineTo(ax + 7, ay + 6); c.lineTo(ax - 7, ay + 6); c.fill(); } }), roughness: 0.3 }));
    lane.position.set(0, 0.92, -0.35); lane.rotation.x = 0.17; grp.add(lane);
    for (const s of [-1, 1]) { const rail = box(0.05, 0.14, 1.6, chrome, s * 0.31, 0.98, -0.35, grp); rail.rotation.x = 0.17; }
    box(0.7, 0.5, 0.1, body, 0, 1.3, -1.15, grp);
    const pinM = std({ color: 0xf4f1ea, roughness: 0.3 }); let k = 0;
    for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.09, 10), pinM); p.position.set((i - r / 2) * 0.07, 1.1, -0.92 - r * 0.055); grp.add(p); k++; }
    const mq = new THREE.MeshBasicMaterial({ map: marqueeTex('BUST BOWLING', 'roll your own head', '#ff7a2e', '#c8202e'), toneMapped: false });
    plane(0.72, 0.225, mq, 0, 1.68, -1.09, grp);
    const hit = box(0.8, 1.9, 1.9, new THREE.MeshBasicMaterial(), 0, 0.95, -0.3, grp);
    return { col, mq, hit, title: 'Bust Bowling', blurb: 'Roll your own head at ten pins.' };
  });

  // PINHEAD: the pinball table itself, legs and backbox and all
  machine('pinball', 0, grp => {
    const col = [2.6, 0.5, 2.0];
    for (const [x, z] of [[-0.33, 0.45], [0.33, 0.45], [-0.33, -0.55], [0.33, -0.55]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.8, 8), chrome); l.position.set(x, 0.4, z); grp.add(l); }
    const pf = tex(256, 480, (c, w, h) => {
      c.fillStyle = '#f3e2b3'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8452f'; c.fillRect(0, 0, w, h * 0.28); c.fillStyle = '#f2c230'; c.fillRect(0, h * 0.28, w, h * 0.42);
      c.fillStyle = '#2f8fb3'; for (let y = h * 0.7; y < h; y += 16) for (let x = (y / 16 % 2) * 16; x < w; x += 32) c.fillRect(x, y, 16, 16);
      for (const [x, y, cc] of [[0.35, 0.22, '#ffd23f'], [0.65, 0.22, '#e8402e'], [0.5, 0.36, '#ffd23f']]) { c.fillStyle = '#1d1838'; c.beginPath(); c.arc(x * w, y * h, 26, 0, 7); c.fill(); c.fillStyle = cc; c.beginPath(); c.arc(x * w, y * h, 18, 0, 7); c.fill(); }
      label(c, 'PINHEAD', w / 2, h * 0.6, 40, '#ffd23f'); c.fillStyle = '#f4f1ea'; c.save(); c.translate(w * 0.36, h * 0.88); c.rotate(0.45); c.fillRect(0, -6, 52, 12); c.restore(); c.save(); c.translate(w * 0.64, h * 0.88); c.rotate(Math.PI - 0.45); c.fillRect(0, -6, 52, 12); c.restore();
    });
    const top = new THREE.Group(); top.position.set(0, 0.92, -0.05); top.rotation.x = 0.1; grp.add(top);
    box(0.74, 0.26, 1.25, std({ map: sideArt('#c43a9a', '#1b0f30'), roughness: 0.5 }), 0, -0.1, 0, top);
    const glass = plane(0.66, 1.17, new THREE.MeshStandardMaterial({ map: pf, emissive: 0xffffff, emissiveMap: pf, emissiveIntensity: 0.45, roughness: 0.15 }), 0, 0.031, 0, top); glass.rotation.x = -Math.PI / 2;
    box(0.78, 0.05, 0.06, chrome, 0, 0.05, 0.63, top);
    box(0.78, 0.86, 0.22, body, 0, 1.62, -0.66, grp);
    const bg = tex(512, 420, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.7); gr.addColorStop(0, '#ffe08a'); gr.addColorStop(0.45, '#e8402e'); gr.addColorStop(1, '#3a0a3a'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.globalAlpha = 0.3; c.fillStyle = '#fff3b0'; for (let i = 0; i < 24; i += 2) { c.beginPath(); c.moveTo(w / 2, h * 0.6); c.arc(w / 2, h * 0.6, 600, i / 24 * 6.28, (i + 1) / 24 * 6.28); c.fill(); } c.globalAlpha = 1;
      c.fillStyle = '#f3efe6'; c.beginPath(); c.ellipse(w / 2, h * 0.6, 62, 78, 0, 0, 7); c.fill(); c.fillRect(w / 2 - 95, h * 0.78, 190, 60); c.fillStyle = '#111'; c.fillRect(w / 2 - 52, h * 0.53, 46, 20); c.fillRect(w / 2 + 6, h * 0.53, 46, 20); c.fillRect(w / 2 - 8, h * 0.55, 16, 5);
      label(c, 'PINHEAD', w / 2, h * 0.2, 96, '#ffd23f', INK, 12); });
    const mq = new THREE.MeshBasicMaterial({ map: bg, toneMapped: false });
    plane(0.7, 0.575, mq, 0, 1.72, -0.545, grp);
    const dmd = plane(0.6, 0.12, new THREE.MeshBasicMaterial({ map: tex(256, 52, (c, w, h) => { c.fillStyle = '#0a0300'; c.fillRect(0, 0, w, h); c.font = 'bold 30px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ff9a2a'; c.fillText('INSERT HEAD', w / 2, h / 2); }), toneMapped: false }), 0, 1.33, -0.545, grp);
    const hit = box(0.85, 2.1, 1.5, new THREE.MeshBasicMaterial(), 0, 1.05, -0.15, grp);
    return { col, mq, hit, dmd, title: 'PINHEAD', blurb: 'Pinball where the ball is my head.' };
  });

  // HEAD·INKO: a tall pachinko cabinet
  machine('plinko', 1.55, grp => {
    const col = [0.4, 2.2, 3];
    box(0.76, 1.75, 0.6, std({ map: sideArt('#2fb8e0', '#1b0f30'), roughness: 0.5 }), 0, 0.875, -0.3, grp);
    const face = tex(256, 400, (c, w, h) => { c.fillStyle = '#0c1a3a'; c.fillRect(0, 0, w, h); c.fillStyle = '#dfe9f5'; for (let r = 0; r < 12; r++) for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(16 + i * 28 + (r % 2) * 14, 30 + r * 26, 3.5, 0, 7); c.fill(); }
      const sl = ['#ff3fa4', '#ffd23f', '#7cf29a', '#3fe0ff', '#ffd23f', '#ff3fa4']; sl.forEach((cc, i) => { c.fillStyle = cc; c.fillRect(6 + i * 41, h - 58, 37, 52); }); c.fillStyle = '#f3efe6'; c.beginPath(); c.arc(w * 0.42, 150, 12, 0, 7); c.fill(); });
    const glass = plane(0.6, 0.94, new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), 0, 1.05, 0.005, grp);
    box(0.7, 0.32, 0.2, body, 0, 0.42, 0.12, grp);
    const mq = new THREE.MeshBasicMaterial({ map: marqueeTex('HEAD·INKO', 'drop your head, win nothing', '#2fb8e0', '#9a6cff'), toneMapped: false });
    plane(0.76, 0.24, mq, 0, 1.92, 0.0, grp); box(0.8, 0.3, 0.12, body, 0, 1.92, -0.07, grp);
    const hit = box(0.85, 2.1, 0.9, new THREE.MeshBasicMaterial(), 0, 1.05, -0.2, grp);
    return { col, mq, hit, glassM: glass.material, title: 'HEAD·INKO', blurb: 'Drop my head through the pins.' };
  });

  // lights for the room (their intensity is driven by setLevel, so the gallery above isn't lit purple)
  const hemi = new THREE.HemisphereLight(0x9a7cff, 0x1a0b2e, 0); const dir = new THREE.DirectionalLight(0xff9ad8, 0); dir.position.set(1.5, Y + 4, 3); dir.target.position.set(0, Y, -1.5);
  scene.add(hemi, dir, dir.target);
  let hover = null, level = 0;
  const api = {
    group: g, machines: M, games, sign,
    camPos: new THREE.Vector3(0, Y + 1.75, 4.9), camLook: new THREE.Vector3(0, Y + 0.92, -1.4),
    shift(dx, dz) { g.position.x += dx; g.position.z += dz; for (const v of [this.camPos, this.camLook, dir.position, dir.target.position]) { v.x += dx; v.z += dz; } },
    setLevel(k) { level = k; hemi.intensity = 0.9 * k; dir.intensity = 1.1 * k; },
    setHover(id) { hover = id; },
    hitTest(ray) { const hits = ray.intersectObjects(M.map(m => m.hit), false); if (!hits.length) return null; return M.find(m => m.hit === hits[0].object) || null; },
    update(dt, t) {
      if (level <= 0) return;
      M.forEach((m, i) => { const on = hover === m.id, k = on ? 1.6 + 0.3 * Math.sin(t * 10) : 1 + 0.08 * Math.sin(t * 2 + i); m.mq.color.setScalar(k); m.pool.material.color.setRGB(...m.col).multiplyScalar((on ? 0.55 : 0.28) * level); m.grp.position.y = on ? Math.abs(Math.sin(t * 6)) * 0.006 : 0; });
      neon.forEach((n, i) => n.color.setHSL((t * 0.05 + i * 0.33) % 1, 1, 0.55).multiplyScalar(2.2));
      sign.material.color.setScalar(Math.random() < 0.015 ? 0.35 : 1.25);
    },
  };
  return api;
}
