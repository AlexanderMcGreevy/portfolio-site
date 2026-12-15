// The same lettering, colours and enamel stripes as the alley roller in the Basement.
import * as THREE from 'three';

function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

// Stagger the joints, then run the grain down each of the 39 boards.
function maple() {
  return paint(39 * 16, 4096, (g, w, h) => {
    let seed = 73;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    g.fillStyle = '#935231'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      for (let y = -rand() * 520; y < h;) {
        const length = 220 + rand() * 510;
        g.fillStyle = `hsl(${30 + rand() * 6}, 65%, ${52 + rand() * 13}%)`;
        g.fillRect(x, y, 15.6, length - 0.9);
        for (let k = 0; k < 16; k++) {
          g.strokeStyle = k % 3 ? '#8b3d141b' : '#fff5b62b';
          const u = x + rand() * 16, v = y + rand() * length;
          g.beginPath(); g.moveTo(u, v);
          g.quadraticCurveTo(u + 6 * rand() - 3, v + 40, u, Math.min(y + length, v + 180)); g.stroke();
        }
        y += length;
      }
    }
    // Soft pools of reflected light between the overhead fixtures.
    const wash = g.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i <= 8; i++) wash.addColorStop(i / 8, i % 2 ? '#fff3bc29' : '#4116352a');
    g.fillStyle = wash; g.fillRect(0, 0, w, h);
    for (const x of [0.21, 0.76]) {
      g.save(); g.scale(1, 12);
      const glint = g.createRadialGradient(w * x, 206, 0, w * x, 206, 76);
      glint.addColorStop(0, '#fff4be4a'); glint.addColorStop(1, '#ffeec700');
      g.fillStyle = glint; g.fillRect(0, 0, w, h / 12); g.restore();
    }
    const edge = g.createLinearGradient(0, 0, w, 0);
    for (const [x, color] of [[0, '#41130d88'], [.07, '#82361310'], [.46, '#fff5d028'], [.93, '#82361310'], [1, '#41130d88']]) edge.addColorStop(x, color);
    g.fillStyle = edge; g.fillRect(0, 0, w, h);
  });
}

export function buildAlley(scene, lane, side, back, deck, edgeMat, topMat) {
  const len = lane.z0 - lane.z1, zc = (lane.z0 + lane.z1) / 2;
  const floor = new THREE.MeshStandardMaterial({ map: maple(), roughness: 0.27, envMapIntensity: 0.38 });
  const adjacent = floor.clone(); adjacent.color.setHex(0x92777c);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0e1726, roughness: 0.76, envMapIntensity: 0.18 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x09646c, roughness: 0.28 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9c8ca, metalness: 0.7, roughness: 0.26 });
  const basic = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const amber = basic(new THREE.Color(2.8, 1.15, 0.18)), milk = basic(new THREE.Color(3.2, 2.72, 1.66));
  const loader = new THREE.TextureLoader();
  function art(name) {
    const map = loader.load(new URL(`../../../bust/art/${name}.svg`, import.meta.url).href);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map, toneMapped: false });
  }
  // Batch the repeated trim, side lanes and ceiling fixtures by finish.
  const batches = new Map(), o = new THREE.Object3D();
  function box(mat, w, h, d, x, y, z) {
    if (!batches.has(mat)) batches.set(mat, []);
    o.position.set(x, y, z); o.scale.set(w, h, d); o.updateMatrix();
    batches.get(mat).push(o.matrix.clone());
  }
  function panel(mat, w, h, x, y, z) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    p.position.set(x, y, z); scene.add(p); return p;
  }

  const width = 10, ceiling = 2.98, fascia = deck - 0.85;
  const roomFront = 6, roomBack = back - 0.1;
  const depth = roomFront - roomBack, roomZ = (roomFront + roomBack) / 2;
  const pitch = width / 5;
  const railLen = lane.z0 - deck, railZ = (deck + lane.z0) / 2;
  const carpet = paint(128, 128, g => {
    g.fillStyle = '#202235'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#312e42'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
  });
  carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping; carpet.repeat.set(14, depth / 0.8);
  box(new THREE.MeshStandardMaterial({ map: carpet }), width, 0.05, depth, 0, -0.025, roomZ);
  box(dark, width, 0.1, depth, 0, ceiling + 0.05, roomZ);
  for (const s of [-1, 1]) {
    const x = s * width / 2;
    box(dark, 0.1, ceiling, depth, x, ceiling / 2, roomZ);
    box(enamel, 0.12, 0.84, depth, x, 1.28, roomZ);
    for (const y of [0.84, 1.75, ceiling - 0.1]) box(amber, 0.15, 0.025, depth, x, y, roomZ);
    for (let i = roomFront - 2; i > fascia; i -= 2) {
      box(dark, 0.21, 2.9, 0.28, x, 1.45, i);
      box(milk, 0.23, 0.69, 0.08, x, 1.5, i);
    }
  }
  for (let z = roomFront - 1.5; z > fascia; z -= 2.5) {
    box(enamel, width, 0.075, 0.14, 0, ceiling - 0.04, z);
    for (let i = -2; i <= 2; i++) {
      box(dark, 0.46, 0.12, 1.7, i * pitch, ceiling - 0.08, z + 1.25);
      for (const s of [-1, 1]) box(milk, 0.115, 0.03, 1.55, i * pitch + 0.105 * s, ceiling - 0.15, z + 1.25);
    }
  }

  // A recessed pinsetter below the mural. The pit's face is exactly on the back plane.
  panel(art('alley-mural'), width, 2, 0, 2, fascia);
  box(dark, width, 0.34, 0.3, 0, 0.9, fascia - 0.08);
  box(amber, width, 0.023, 0.06, 0, 1.075, fascia + 0.04);
  box(metal, width, 0.04, 0.15, 0, 0.72, fascia + 0.025);
  const curtain = paint(512, 256, (g, w, h) => {
    const shade = g.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, '#0b0913'); shade.addColorStop(0.69, '#582137'); shade.addColorStop(1, '#130f21');
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = '#06071960'; g.fillRect(x, 0, 8, h);
      g.fillStyle = '#fa96531d'; g.fillRect(x + 8, 0, 3, h);
    }
  });
  curtain.wrapS = THREE.RepeatWrapping; curtain.repeat.x = 5;
  panel(new THREE.MeshBasicMaterial({ map: curtain }), width, 1.5, 0, 0.75, back);
  const marquee = { w: 2.38, h: 0.92, y: 1.64, z: fascia + 0.16 };
  box(dark, marquee.w + 0.17, marquee.h + 0.17, 0.18, 0, marquee.y, marquee.z - 0.1);
  panel(art('bowling'), marquee.w, marquee.h, 0, marquee.y, marquee.z);
  for (let i = -2; i <= 2; i++) {
    const x = i * pitch;
    if (i !== 0) {
      const map = paint(384, 80, (g, w, h) => {
        g.fillStyle = '#102432'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#f6bb64'; g.font = 'bold italic 68px sans-serif'; g.textAlign = 'center';
        g.fillText('0' + (i + 3), w / 2, 65);
        for (const s of [-1, 1]) for (const y of [34, 46]) g.fillRect(w / 2 + s * 115 - 48, y, 96, 4);
      });
      panel(new THREE.MeshBasicMaterial({ map }), 1.35, 0.28, x, 0.9, fascia + 0.08);
      for (const s of [-1, 1]) box(dark, pitch / 2 - lane.hw, 0.04, len, x + s * (pitch / 2 + lane.hw) / 2, 0.02, zc);
      box(adjacent, lane.hw * 2, lane.top, len, x, lane.top / 2, zc);
    }
    for (const s of [-1, 1]) {
      box(dark, 0.145, 0.73, 1.45, x + s * (side + 0.1525), 0.365, back + 0.725);
      if (i) box(enamel, 0.09, 0.105, railLen, x + s * (side + 0.045), 0.0525, railZ);
    }
  }

  // The low rails end where the kickbacks begin. No stacked, coplanar side faces.
  const kickLen = deck - back, kickZ = (deck + back) / 2;
  const gutter = new THREE.CylinderGeometry(lane.gutter / 2, lane.gutter / 2, len, 24, 1, true, -Math.PI / 2, Math.PI);
  gutter.rotateX(Math.PI / 2); gutter.scale(1, lane.top / (lane.gutter / 2), 1);
  const channel = new THREE.MeshStandardMaterial({ color: 0x243040, roughness: 0.27, metalness: 0.65, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const x = s * (side + 0.04);
    const gut = new THREE.Mesh(gutter, channel);
    gut.position.set(s * (lane.hw + lane.gutter / 2), lane.top, zc); gut.receiveShadow = true; scene.add(gut);
    box(edgeMat, 0.008, 0.004, len, s * (lane.hw + 0.004), lane.top + 0.001, zc);
    box(enamel, 0.08, 0.18, railLen, x, 0.09, railZ);
    box(metal, 0.083, 0.018, railLen, x, 0.189, railZ);
    box(topMat, 0.032, 0.006, railLen, x, 0.201, railZ);
    box(amber, 0.004, 0.009, railLen, s * (side - 0.002), 0.13, railZ);
    box(enamel, 0.08, 0.73, kickLen, x, 0.365, kickZ);
    box(metal, 0.08, 0.025, kickLen, x, 0.7425, kickZ);
    for (const [y, h, m] of [[0.57, 0.06, topMat], [0.63, 0.025, amber], [0.49, 0.012, milk]]) {
      box(m, 0.004, h, kickLen, s * (side - 0.002), y, kickZ);
    }
  }
  const cube = new THREE.BoxGeometry();
  for (const [mat, matrices] of batches) {
    const mesh = new THREE.InstancedMesh(cube, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    scene.add(mesh);
  }
  const light = milk.color.clone();
  function setCosmic(t) {
    milk.color.copy(light).multiplyScalar(1 - 0.85 * t);
    floor.color.setRGB(1 - 0.75 * t, 1 - 0.67 * t, 1);
  }
  return { floor, dark, enamel, metal, marquee, signZ: fascia + 0.081, setCosmic };
}
