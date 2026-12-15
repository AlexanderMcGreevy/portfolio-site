// Last call at the Spare Lounge. Coordinates are relative to the back edge of the bar.
const ink = '#190f23', cream = '#fff1cd', gold = '#ffba45', pink = '#ff4379', aqua = '#57f9e3';
const turn = Math.PI * 2;
const mix = (a, b, k) => a + (b - a) * k;
function beat(t, a, b) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
function oval(g, x, y, rx, ry, fill, outline = 0) {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, turn); g.fillStyle = fill; g.fill();
  if (outline) { g.strokeStyle = ink; g.lineWidth = outline; g.stroke(); }
}
function line(g, color, weight, x, y, x2, y2) {
  g.strokeStyle = color; g.lineWidth = weight;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
}
function gradient(g, y, end, colors) {
  const ramp = g.createLinearGradient(0, y, 0, end);
  colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c));
  return ramp;
}

// Cache the neon at its final size so the lettering stays sharp as the camera moves in.
function neon(resolution) {
  const sign = document.createElement('canvas');
  sign.width = Math.ceil(380 * resolution); sign.height = Math.ceil(200 * resolution);
  const g = sign.getContext('2d');
  g.translate(sign.width / 2, sign.height / 2); g.scale(resolution, resolution);
  g.fillStyle = '#17192e'; g.strokeStyle = '#070c1d'; g.lineWidth = 8;
  g.beginPath(); g.roundRect(-159, -68, 318, 135, 54); g.fill(); g.stroke();
  g.shadowColor = aqua; g.shadowBlur = 10 * resolution; g.strokeStyle = aqua; g.lineWidth = 3;
  g.beginPath(); g.roundRect(-149, -58, 298, 115, 45); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = 'italic 900 73px "Arial Black", sans-serif';
  g.shadowColor = pink; g.shadowBlur = 14 * resolution; g.lineWidth = 6; g.strokeStyle = pink;
  g.strokeText('SPARE', 0, -10, 248); g.fillStyle = '#ffe8d2'; g.fillText('SPARE', 0, -10, 248);
  g.shadowColor = aqua; g.shadowBlur = 7 * resolution; g.fillStyle = aqua; g.font = 'bold 20px monospace';
  g.fillText('L O U N G E', 0, 34);
  for (const side of [-1, 1]) line(g, aqua, 2, side * 85, 33, side * 114, 33);
  return sign;
}

// Paint the room once per showing, at the reel's actual pixel density.
function lounge(g, half, top, bottom, x, portrait) {
  const w = 2 * half, lamp = portrait ? -372 : -340;
  g.fillStyle = gradient(g, -520, 0, ['#120f29', '#44223b', '#7c3743', '#291631']);
  g.fillRect(-half, -top, w, top + bottom);
  for (let i = -Math.ceil(half / 52); i <= half / 52; i++) {
    line(g, '#180e2444', 4, i * 52, -top, i * 52, 0);
    line(g, '#ef955217', 1, i * 52 + 3, -top, i * 52 + 3, 0);
  }
  // Backlit bottles. Their silhouettes stay subdued behind the action.
  for (const y of [-134, -36]) {
    g.fillStyle = gradient(g, y - 92, y, ['#140e26', '#351433', '#ed6257']);
    g.fillRect(-half, y - 92, w, 92);
    for (let i = -Math.ceil(half / 42); i < half / 42; i++) {
      const j = Math.abs(i * 7 + y), bx = i * 42 + 10, h = [48, 75, 58, 68, 62][j % 5], r = 11 + j % 6;
      const col = ['#21334b', '#541d38', '#1e4856', '#321530'][j % 4];
      g.fillStyle = col;
      g.beginPath(); g.roundRect(bx - r, y - h * 0.68, r * 2, h * 0.68, [9, 9, 2, 2]); g.fill();
      g.fillRect(bx - 5, y - h, 10, h * 0.44);
      g.fillStyle = '#ce8559'; g.fillRect(bx - 6, y - h, 12, 4);
      g.fillStyle = '#f7b46447'; g.fillRect(bx - r, y - 29, 2 * r, 18);
      g.fillStyle = '#ffe5985e'; g.fillRect(bx - r + 3, y - h * 0.54, 2, 9);
    }
    g.fillStyle = '#150f25'; g.fillRect(-half, y, w, 11);
    g.fillStyle = '#cb6544'; g.fillRect(-half, y + 3, w, 2);
  }
  // Two in the morning. Leave the clock out of the tighter compositions.
  if (half > 436) {
    const cx = -Math.min(half * 0.77, 458), cy = -310;
    oval(g, cx, cy, 56, 56, '#cf7045', 7); oval(g, cx, cy, 48, 48, '#f4c476', 4);
    for (let i = 0; i < 12; i++) {
      const a = i * turn / 12, dx = Math.cos(a), dy = Math.sin(a);
      line(g, ink, 3, cx + dx * 37, cy + dy * 37, cx + dx * 43, cy + dy * 43);
    }
    line(g, ink, 6, cx, cy, cx + 22, cy - 13); line(g, ink, 4, cx, cy, cx, cy - 33);
    oval(g, cx, cy, 5, 5, '#ad283c');
  }
  line(g, ink, 6, x, -top, x, lamp);

  // Brass pendant, its pool of light, and the lacquered counter.
  g.fillStyle = gradient(g, lamp, 0, ['#ffe88989', '#ffa04813']);
  g.beginPath(); g.moveTo(x - 74, lamp); g.lineTo(x - 260, 25); g.lineTo(x + 260, 25); g.lineTo(x + 74, lamp); g.fill();
  g.fillStyle = '#31727b'; g.strokeStyle = ink; g.lineWidth = 6;
  g.beginPath(); g.moveTo(x - 83, lamp); g.quadraticCurveTo(x, lamp - 113, x + 83, lamp); g.closePath(); g.fill(); g.stroke();
  line(g, gold, 8, x - 80, lamp - 4, x + 80, lamp - 4);
  g.save(); g.shadowBlur = 24; g.shadowColor = '#ffcb5c'; oval(g, x, lamp, 75, 7, '#fff7c0'); g.restore();
  g.fillStyle = '#291327'; g.fillRect(-half, 0, w, bottom);
  g.fillStyle = gradient(g, 0, 88, ['#9d4332', '#ed9250', '#cf6237', '#833135']); g.fillRect(-half, 0, w, 88);
  for (let i = -half; i < half; i += 68) {
    line(g, '#43182c', 8, i, 110, i, bottom);
    line(g, '#70303c', 3, i + 6, 110, i + 6, bottom);
  }
  for (const [y, size, color] of [[0, 5, ink], [32, 2, '#ffefa33b'], [78, 6, '#ffc560'], [87, 9, ink], [102, 5, '#cd674a'], [114, 3, '#e69756']]) {
    line(g, color, size, -half, y, half, y);
  }
  for (const side of [-1, 1]) {
    const sx = side * Math.min(half * 0.83, 390), sy = portrait ? 193 : 163;
    g.fillStyle = '#56667a'; g.fillRect(sx - 17, sy, 34, bottom);
    g.fillStyle = '#acc2c6'; g.fillRect(sx - 11, sy, 6, bottom);
    oval(g, sx, sy + 17, 79, 25, '#98a7ab', 7);
    oval(g, sx, sy, 85, 32, '#83213a', 7);
    oval(g, sx, sy - 10, 80, 24, '#d44350', 4);
    oval(g, sx - 20, sy - 17, 38, 4, '#ff906f');
  }
}

function glove(g, x, y, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  oval(g, 0, 0, 24, 20, cream, 5);
  oval(g, -13, -11, 10, 8, cream, 4);
  for (const offset of [-5, 4]) line(g, '#975d58', 2, 11, offset, 20, offset + 1);
  g.restore();
}

// The glass turns about its drinking edge. Keep the surface of the beer level
// in the room as the pin tips it up, then let it spill during the throw.
function pint(g, x, y, angle, sip, flight) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.strokeStyle = ink; g.lineWidth = 15; g.beginPath(); g.roundRect(50, 20, 44, 55, 16); g.stroke();
  g.strokeStyle = '#addbd5'; g.lineWidth = 7; g.stroke();
  g.beginPath(); g.moveTo(0, 0); g.lineTo(6, 96); g.lineTo(62, 96); g.lineTo(68, 0); g.closePath();
  g.fillStyle = '#cffffbbf'; g.fill(); g.strokeStyle = ink; g.lineWidth = 5; g.stroke();
  g.save(); g.clip();
  const surface = mix(11, 43, sip) + flight * 60;
  g.translate(34, 0); g.rotate(-angle);
  const level = Math.max(surface + 34 * Math.sin(angle), 0);
  g.fillStyle = gradient(g, level, level + 82, ['#ffce33', '#fc8b14', '#bc430f']);
  g.fillRect(-120, level, 240, 160);
  g.fillStyle = '#fff5cb'; g.fillRect(-120, level - 12, 240, 13);
  for (let i = 0; i < 7; i++) oval(g, (i * 23) % 49 - 25, level + 9 + i * 5, 2, 3, '#ffe483');
  g.restore();
  line(g, '#ffffffd0', 5, 10, 11, 15, 74);
  line(g, '#c0eceb', 6, 10, 90, 58, 90);
  if (sip < 0.6) {
    g.scale(1, 1 - sip / 0.6);
    for (let j = 0; j < 5; j++) oval(g, 7 + j * 13, 0, 12, j % 2 ? 15 : 10, '#fff6d7');
    oval(g, 53, 11, 7, 16, '#fff6d7');
  }
  g.restore();
}

function expression(g, t, sip, wind, hit) {
  const blink = (t > 0.72 && t < 1.05) || (t > 1.36 && t < 1.48) || (t > 2.46 && t < 2.61);
  const angry = beat(t, 1.53, 1.72) - beat(t, 2.2, 2.43);
  for (const s of [-1, 1]) {
    const x = s * 16, y = -195;
    oval(g, s * 28, y + 17, 11, 6, '#f58170');
    if (hit || blink) {
      line(g, ink, 5, x - 8, y - 4, x + 7, y + 4);
      if (hit) line(g, ink, 5, x - 8, y + 4, x + 7, y - 4);
    } else {
      oval(g, x, y, 14, 18, '#fff', 4);
      oval(g, x + 5 + wind * 2, y + (t < 1.64 ? 6 : 0), 6, 9, ink);
      oval(g, x + 6, y + (t < 1.64 ? 2 : -4), 1.8, 2, '#fff');
      const brow = mix(7, -8, angry);
      line(g, ink, 6, x - s * 11, y - 19 - brow, x + s * 12, y - 19 + brow);
    }
  }
  if (sip > 0.1) oval(g, 12, -163, 9, 7, ink);
  else if (angry > 0.6) oval(g, 5, -164, 14, 9, ink);
  else {
    g.beginPath(); g.moveTo(-9, -161); g.quadraticCurveTo(4, -174, 18, -163);
    g.strokeStyle = ink; g.lineWidth = 5; g.stroke();
  }
}

const release = 1.93, crash = 2.36, slam = 2.76;
const zoomStart = slam + 1, zoomEnd = zoomStart + 2.2;
export const lastCall = {
  d: zoomEnd + 0.6,
  cues: [[0.76, 'plunk'], [1.03, 'plunk'], [release - 0.08, 'whoosh'], [crash, 'glass'], [slam, 'thud'], [slam + 0.19, 'knock'], [slam + 0.27, 'ding']],
  draw(g, st, W, H, t, pinPath, star) {
    const scale = Math.min(W / 540, H / 610), half = W / scale / 2, portrait = H > W * 1.65;
    const base = portrait ? Math.max(H * 0.64, 610 * scale) : H * 0.71, px = -Math.min(half * 0.31, 158);
    const since = t - slam, hit = since >= 0;
    const jolt = hit ? Math.exp(-since * 14) * Math.sin(since * 86) : 0;
    // The neon hangs above the lamp on phones and to its right on wider screens.
    const signX = portrait ? 0 : Math.min(half * 0.44, 205);
    const signY = portrait ? -Math.min(565, base / scale - 110) : -313;
    const size = portrait ? 1.08 : Math.min(1, (half - signX - 19) / 165);
    const closeUp = Math.min(W * 0.88 / 318, H * 0.65 / 135) / size;
    if (!st.room || st.w !== W || st.h !== H) {
      st.w = W; st.h = H;
      const dpr = g.canvas.width / W;
      st.sign = neon(closeUp * size * dpr);
      // Include the extra wall above the opening shot that the final framing reveals.
      st.top = Math.max(base / scale, -signY + H / (2 * closeUp));
      const room = st.room = document.createElement('canvas');
      room.width = g.canvas.width; room.height = Math.ceil((st.top * scale + H - base) * dpr);
      const bg = room.getContext('2d');
      bg.scale(dpr, dpr); bg.translate(W / 2, st.top * scale); bg.scale(scale, scale);
      lounge(bg, half, st.top, (H - base) / scale, px, portrait);
    }
    g.save(); g.lineCap = g.lineJoin = 'round';
    g.globalAlpha = beat(t, 0, 0.14) * (1 - beat(t, lastCall.d - 0.25, lastCall.d));
    const push = beat(t, zoomStart, zoomEnd);
    const zoom = 1 + 0.045 * (beat(t, 0.15, 1.6) - beat(t, 1.72, release)) + 0.08 * Math.abs(jolt);
    const camera = mix(scale * zoom, closeUp, push);
    g.translate(W / 2 - push * signX * closeUp, mix(base + jolt * 7 * scale, H / 2 - signY * closeUp, push));
    g.scale(camera, camera);
    g.drawImage(st.room, -half, -st.top, 2 * half, st.top + (H - base) / scale);
    g.save(); g.imageSmoothingQuality = 'high'; g.translate(signX, signY); g.rotate(-0.065); g.scale(size, size);
    g.drawImage(st.sign, -190, -100, 380, 200); g.restore();

    // Slump, take two gulps, wind up, pitch, then plant the forehead on the bar.
    const sip = beat(t, 0.26, 0.71) - beat(t, 1.1, 1.44);
    const gulp = sip * Math.sin((t - 0.7) * 24);
    const wind = beat(t, 1.5, 1.78) - beat(t, 1.78, release);
    const pitch = beat(t, 1.78, release) - beat(t, release + 0.08, 2.36);
    const drop = beat(t, 2.34, 2.56), fall = beat(t, 2.56, slam) ** 2;
    const bounce = hit ? 0.24 * Math.abs(Math.sin(since * 16.5)) * Math.exp(-since * 7) : 0;
    const angle = mix(0.09 + 0.014 * Math.sin(t * 9) - 0.27 * sip - 0.32 * wind + 0.38 * pitch - 0.22 * drop, 1.61, fall) - bounce;
    const py = -39 - gulp * 4 - drop * 11 * (1 - fall);
    const point = (a, b) => [px + a * Math.cos(angle) - b * Math.sin(angle), py + a * Math.sin(angle) + b * Math.cos(angle)];
    const [mouthX, mouthY] = point(18, -163);
    const [hx, hy] = point(0, -194);
    const coaster = px + 145;
    oval(g, coaster, 16, 50, 10, '#542036', 3); oval(g, coaster, 13, 46, 8, '#fbc66c');
    oval(g, px + 22, 8, 121, 12, '#36122c73');
    if (fall) oval(g, hx, 16, 62 * fall, 10, '#40122cab');

    // Keep the belly behind the counter while the pin pivots over its edge.
    g.save(); g.beginPath(); g.rect(-half, -340, 2 * half, 343);
    if (fall > 0.5) g.rect(px + 94, 0, 200, 40);
    g.clip();
    g.translate(px, py); g.rotate(angle);
    g.save(); g.translate(0, 177);
    pinPath(g, 426); g.fillStyle = '#fff6d9'; g.fill();
    g.save(); g.clip();
    g.fillStyle = '#e43748';
    for (const y of [-285, -261]) g.fillRect(-70, y, 140, 16);
    g.translate(-15, -1); pinPath(g, 426); g.translate(15, 1);
    g.rect(-95, -430, 190, 450); g.fillStyle = '#67385942'; g.fill('evenodd');
    g.restore();
    pinPath(g, 426); g.strokeStyle = ink; g.lineWidth = 7; g.stroke(); g.restore();
    expression(g, t, sip, wind, hit); g.restore();

    // One elbow stays planted. The throwing hand tracks a point on the rotating handle until release.
    const [lx, ly] = point(-62, -4);
    g.lineWidth = 15; g.strokeStyle = ink; g.beginPath(); g.moveTo(lx, ly);
    g.quadraticCurveTo(px - 130, -53, px - 94, 11); g.stroke();
    glove(g, px - 94, 10, -0.12);
    const flight = Math.max(0, (t - release) / (crash - release));
    const raised = beat(t, 0.26, 0.71);
    const readyX = mix(coaster - 34, px + 80, raised);
    const lift = mix(-85, -112, raised);
    const reach = Math.min(88, half * 0.145);
    let gx = mix(readyX, mouthX, sip) - 104 * wind + reach * pitch;
    let gy = mix(lift, mouthY, sip) - 97 * wind - 70 * pitch;
    let tilt = -(1.04 + gulp * 0.08) * sip - 0.45 * wind + 0.22 * pitch;
    let fistX = gx + 81 * Math.cos(tilt) - 46 * Math.sin(tilt);
    let fistY = gy + 81 * Math.sin(tilt) + 46 * Math.cos(tilt);
    if (flight > 0) {
      // A ballistic arc across the whole room, spinning about the middle of the mug.
      tilt = 0.22 + flight * turn * 1.28;
      gx = mix(px + 103 + reach, half + 36, flight) - 34 * Math.cos(tilt) + 48 * Math.sin(tilt);
      gy = -128 - flight * 425 + flight ** 2 * 458 - 34 * Math.sin(tilt) - 48 * Math.cos(tilt);
      const follow = beat(t, release, release + 0.12), sink = beat(t, 2.05, 2.53);
      fistX = mix(px + 149 + reach + follow * 18, px + 71, sink);
      fistY = -119 - follow * 23 + sink * 151;
    }
    const [rx, ry] = point(58, 2);
    g.beginPath(); g.moveTo(rx, ry);
    g.quadraticCurveTo(mix(rx, fistX, 0.63) + 42 * sip, Math.min(15, fistY + 92), fistX, fistY);
    g.strokeStyle = ink; g.lineWidth = 16; g.stroke();
    if (flight < 1) pint(g, gx, gy, tilt, beat(t, 0.69, 1.1), flight);
    glove(g, fistX, fistY, -0.42 * sip + pitch * 0.31);
    if (flight > 0) {
      for (let i = 0; i < 13; i++) {
        const f = flight - (i % 5) * 0.035;
        if (f <= 0 || f > 1) continue;
        const x = mix(px + 98 + reach, half + 40, f) - (i % 4) * 10;
        const y = -138 - f * (305 + (i * 31) % 240) + f * f * 470;
        oval(g, x, y, 6, 3 + i % 3, i % 3 ? gold : cream);
      }
    }
    if (t >= crash && t < crash + 0.23) {
      const flash = 1 - beat(t, crash, crash + 0.23);
      star(g, half - 10, -113, 85 * flash, 11, t, gold);
      star(g, half - 10, -113, 51 * flash, 9, -t, cream);
    }
    if (t >= crash && t < slam) {
      const f = (t - crash) / (slam - crash);
      for (let i = 0; i < 8; i++) {
        const x = half - f * (63 + i * 19), y = -113 - f * (95 + (57 * i) % 230) + f * f * 645;
        const size = (1 - f) * 16;
        line(g, i % 2 ? '#ddfafe' : aqua, 1 + size / 4, x, y, x + size * Math.cos(f * 13 + i), y + size * Math.sin(f * 13 + i));
      }
    }
    if (hit) {
      const rays = 1 - beat(since, 0.04, 0.24);
      if (rays) for (let i = 0; i < 7; i++) {
        const a = -0.26 - i * 0.44, dx = Math.cos(a), dy = Math.sin(a);
        line(g, gold, rays * 9, hx + dx * 66, hy + dy * 66, hx + dx * 111, hy + dy * 111);
      }
      for (let i = 0; i < 3; i++) {
        const a = since * 7 + i * turn / 3;
        star(g, hx + Math.cos(a) * 69, hy - 83 + Math.sin(a) * 14, 16 + 4 * Math.sin(a), 5, t * 5, i === 0 ? aqua : gold);
      }
    }
    g.restore();
  }
};
