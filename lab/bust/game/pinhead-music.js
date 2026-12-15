// PINHEAD's soundtrack: five looping sections and a stinger for every big moment, all synthesized on the shared
// music engine (music.js). Pinball picks the section from the game state every frame:
//   drift (waiting in the shooter lane) → play (ball in play) → frenzy / multi / pinhead for the big modes, off on TILT and game over.
// Semitones are relative to each section's key; null in a line is a rest.
const R = null;

// ---------- sections ----------
// waiting at the plunger: a slow dreamy pad, music-box notes, a soft heartbeat
const drift = { bpm: 84, key: 57, vol: 0.5, chords: [[0, 3, 7, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]],
  fn(V, { s, bar, st, t, sp, ch, K, v }) {
    if (s === 0) for (const [i, c] of ch.entries()) { V.tone(t, V.hz(K - 12 + c), sp * 17, 'sawtooth', 0.022 * v, { lp: 700 + i * 120, a: sp * 5, detune: i % 2 ? 8 : -8 }); V.tone(t, V.hz(K + c), sp * 16, 'sine', 0.02 * v, { a: sp * 6 }); }
    if (s === 0 || s === 9) V.tone(t, V.hz(K - 24 + ch[0]), sp * 6, 'sine', 0.3 * v, { a: 0.02 });
    if (s % 3 === 0 && ((st * 7919) % 11) < 7) { const n = ch[(st * 5 + bar) % ch.length] + 12 * (1 + (st % 2)); V.tone(t, V.hz(K + n), 1.4, 'sine', 0.05 * v); V.tone(t, V.hz(K + n + 19), 0.4, 'sine', 0.012 * v); }
    if (s % 4 === 2) V.noise(t, 0.03, 'highpass', 9000, 0.05 * v);
  } };

// ball in play: a twangy surf-carnival groove in E minor, the hook every other four bars
const PLAY_HOOK = [12, R, 10, R, 7, R, 10, 12, R, R, 15, R, 12, R, 10, R, 7, R, 5, R, 7, R, 3, R, 0, R, R, R, R, R, R, R,
  12, R, 10, R, 7, R, 10, 12, R, R, 15, R, 17, R, 15, R, 14, R, 12, R, 11, R, R, R, 11, R, R, R, R, R, R, R];
const play = { bpm: 132, key: 64, vol: 0.55, chords: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]],
  fn(V, { s, bar, st, t, sp, ch, K, v }) {
    if (s === 0 || s === 8 || (s === 10 && bar === 3)) V.kick(t, v * 0.9);
    if (s === 4 || s === 12) V.snare(t, v * 0.7);
    if (s % 2 === 0) V.hat(t, v * (s % 4 ? 0.55 : 0.3));
    if (s === 14 && bar % 2) V.hat(t, v * 0.5, true);
    if (s % 2 === 0) { const o = [0, 0, 12, 0, 7, 0, 12, 7][s / 2]; V.tone(t, V.hz(K - 24 + ch[0] + o), sp * 1.7, 'triangle', 0.45 * v, { lp: 1000 }); }
    if (s % 4 === 2) for (const c of ch) V.tone(t, V.hz(K + c), sp * 0.9, 'square', 0.022 * v, { lp: 1800 });
    if (st % 128 >= 64) { const n = PLAY_HOOK[st % 64]; if (n != null) { let len = 1; while (len < 6 && PLAY_HOOK[(st + len) % 64] == null) len++; V.tone(t, V.hz(K + n), sp * len * 0.92, 'square', 0.06 * v, { lp: 2600, q: 2, vib: true }); V.tone(t, V.hz(K + n - 12), sp * len * 0.92, 'triangle', 0.05 * v); } }
    else if (s === 6 && bar % 2 === 0) V.tone(t, V.hz(K + 24 + ch[2]), 0.5, 'sine', 0.03 * v);
  } };

// BUMPER FRENZY: electric, a pumping sixteenth bass and zappy arps
const frenzy = { bpm: 150, key: 54, vol: 0.62, chords: [[0, 3, 7], [0, 3, 7], [-2, 2, 5], [-4, 0, 3]],
  fn(V, { s, bar, st, t, sp, ch, K, v }) {
    if (s % 4 === 0) V.kick(t, v); if (s === 4 || s === 12) V.clap(t, v * 0.8); V.hat(t, v * (s % 2 ? 0.6 : 0.3), s % 4 === 2);
    V.tone(t, V.hz(K - 24 + ch[0] + (s % 4 === 3 ? 12 : 0)), sp * 0.9, 'sawtooth', 0.17 * v, { lp: 500 + ((st % 64) / 64) * 1800, q: 6 });
    if (s % 2 === 1) { const n = ch[(st >> 1) % 3] + 24 + (s % 8 === 7 ? 12 : 0); V.tone(t, V.hz(K + n), sp * 0.7, 'square', 0.035 * v, { lp: 4200, slide: s % 8 === 7 ? 0.6 : 1 }); }
    if (s === 0 && bar % 2 === 0) V.noise(t, sp * 8, 'bandpass', 600, 0.1 * v, 3, 6000);
  } };

// MULTIBALL: big and heroic, power chords on the eighths and a fanfare line
const MULTI_HOOK = [7, R, R, 7, 12, R, R, R, 11, R, 9, R, 7, R, R, R, 10, R, R, 10, 15, R, R, R, 14, R, 12, R, 10, R, R, R,
  12, R, R, 12, 17, R, R, R, 16, R, 14, R, 12, R, 14, R, 19, R, R, R, R, R, 18, R, 19, R, R, R, R, R, R, R];
const multi = { bpm: 144, key: 57, vol: 0.62, chords: [[0, 4, 7], [3, 7, 10], [5, 9, 12], [7, 11, 14]],
  fn(V, { s, bar, st, t, sp, ch, K, v }) {
    if (s === 0 || s === 6 || s === 8 || (s === 14 && bar % 2)) V.kick(t, v); if (s === 4 || s === 12) V.snare(t, v * 0.9);
    V.hat(t, v * (s % 2 ? 0.25 : 0.5), s === 14); if (s === 0 && bar === 0) V.noise(t, 1.2, 'highpass', 5000, 0.2 * v);
    if (s % 2 === 0) for (const o of [0, 7, 12]) V.tone(t, V.hz(K - 12 + ch[0] + o), sp * 1.5, 'sawtooth', 0.04 * v, { lp: 1600, detune: o === 7 ? 6 : -4 });
    if (s % 2 === 0) V.tone(t, V.hz(K - 24 + ch[0]), sp * 1.8, 'triangle', 0.4 * v, { lp: 800 });
    const n = MULTI_HOOK[st % 64]; if (n != null) { let len = 1; while (len < 6 && MULTI_HOOK[(st + len) % 64] == null) len++; V.tone(t, V.hz(K + 12 + n), sp * len * 0.95, 'square', 0.055 * v, { lp: 3600, vib: len > 2 }); V.tone(t, V.hz(K + n), sp * len * 0.95, 'sawtooth', 0.03 * v, { lp: 2000 }); }
  } };

// PINHEAD MODE: the disco ball drops, so it's disco: four on the floor, octave bass, strings, a chicken-scratch guitar
const DISCO_LINE = [12, R, R, R, 10, R, 12, R, 15, R, R, R, 12, R, R, R, 17, R, R, R, 15, R, 14, R, 12, R, R, R, R, R, R, R,
  12, R, R, R, 10, R, 12, R, 15, R, R, R, 17, R, 19, R, 22, R, R, R, R, R, 21, R, 19, R, R, R, R, R, R, R];
const pinhead = { bpm: 120, key: 62, vol: 0.6, chords: [[0, 3, 7, 10], [5, 9, 12, 15], [-4, 0, 3, 7], [-5, -1, 2, 5]],
  fn(V, { s, bar, st, t, sp, ch, K, v }) {
    if (s % 4 === 0) V.kick(t, v); if (s === 4 || s === 12) V.clap(t, v * 0.75); if (s % 4 === 2) V.hat(t, v * 0.6, true); else if (s % 2) V.hat(t, v * 0.3);
    if (s % 2 === 0 || s === 7 || s === 15) V.tone(t, V.hz(K - 24 + ch[0] + (s % 4 === 2 ? 12 : 0)), sp * 0.95, 'sawtooth', 0.16 * v, { lp: 900, q: 3 });
    if ([2, 3, 6, 10, 11, 14].includes(s)) for (const c of ch.slice(1)) V.tone(t, V.hz(K + c), sp * 0.4, 'square', 0.018 * v, { lp: 2400, q: 5 });
    if (s === 0) for (const c of ch) V.tone(t, V.hz(K + 12 + c), sp * 15, 'sawtooth', 0.018 * v, { lp: 3200, a: sp * 2, detune: c % 2 ? 10 : -10 });
    if (st % 128 >= 64) { const n = DISCO_LINE[st % 64]; if (n != null) { let len = 1; while (len < 8 && DISCO_LINE[(st + len) % 64] == null) len++; for (const d of [-9, 9]) V.tone(t, V.hz(K + 12 + n), sp * len * 0.95, 'sawtooth', 0.03 * v, { lp: 3800, detune: d, vib: true, a: 0.02 }); } }
    if (s % 2 === 1 && st % 128 < 64) V.tone(t, V.hz(K + 36 + ch[(st >> 1) % 4]), 0.2, 'sine', 0.018 * v);
  } };

export const SONGS = { drift, play, frenzy, multi, pinhead };

// ---------- stingers (V: tone/noise/hz/duck, routed past the duck; t: start time; a: optional argument) ----------
const arp = (V, t, root, notes, gap, len, vol, type = 'square', o = {}) => notes.forEach((n, i) => V.tone(t + i * gap, V.hz(root + n), i === notes.length - 1 ? len : gap * 1.6, type, vol, { lp: 4800, ...o, vib: o.vib && i === notes.length - 1 }));
const chord = (V, t, root, notes, len, vol, type = 'sawtooth') => notes.forEach((n, i) => V.tone(t, V.hz(root + n), len, type, vol, { lp: 3000, detune: i % 2 ? 8 : -8, a: 0.01 }));
const boom = (V, t, v = 1) => { V.tone(t, 140, 0.4, 'sine', 0.42 * v, { slide: 0.3 }); V.noise(t, 0.5, 'lowpass', 1200, 0.18 * v, 0.7, 200); };
const sparkle = (V, t, n = 8) => { for (let i = 0; i < n; i++) V.tone(t + i * 0.045, V.hz(84 + [0, 4, 7, 12, 16, 19, 24, 28][i % 8]), 0.25, 'sine', 0.04); };

export const STINGS = {
  // P-I-N-H-E-A-D: each letter climbs the scale (a = letters lit so far, 1..7)
  letter(V, t, a = 1) { const n = [0, 2, 4, 5, 7, 9, 11, 12][Math.min(7, a)]; V.tone(t, V.hz(72 + n), 0.5, 'square', 0.07, { lp: 3600, vib: true }); V.tone(t + 0.07, V.hz(84 + n), 0.4, 'sine', 0.05); },
  skill(V, t) { V.duck(t, 1.2); arp(V, t, 67, [0, 4, 7, 12, 16, 19, 24], 0.055, 0.8, 0.07, 'square', { vib: true }); boom(V, t + 0.38, 0.7); sparkle(V, t + 0.4); },
  launch(V, t) { V.tone(t, 300, 0.3, 'sine', 0.06, { slide: 2.6 }); },
  // ramp combos climb a half step per combo (a = combo)
  combo(V, t, a = 2) { const r = 60 + Math.min(a, 8) * 2; arp(V, t, r, [0, 4, 7, 12], 0.05, 0.35, 0.06, 'square'); V.noise(t, 0.5, 'bandpass', 1500, 0.15, 2, 5000); },
  lockLit(V, t) { V.duck(t, 1.2); [0, 0.18].forEach((d, i) => { V.tone(t + d, V.hz(76 + i * 5), 0.16, 'square', 0.08, { lp: 4000 }); }); chord(V, t + 0.36, 64, [0, 5, 10, 15], 0.9, 0.04); V.noise(t + 0.36, 0.9, 'highpass', 6000, 0.12); },
  locked(V, t, a = 1) { V.duck(t, 1); boom(V, t, 0.8); V.tone(t + 0.05, V.hz(43 + a * 2), 0.8, 'sawtooth', 0.09, { lp: 700, slide: 0.98 }); V.tone(t + 0.3, V.hz(79 + a * 2), 0.5, 'square', 0.05, { lp: 3000, vib: true }); },
  feed(V, t) { arp(V, t, 60, [0, 7, 3, 10, 7, 15], 0.07, 0.35, 0.06, 'square', { q: 4 }); },
  // the big head eats one: a gulp, a chew, a PTOOEY
  gulp(V, t) { V.duck(t, 2.2); V.tone(t, 500, 0.25, 'sine', 0.2, { slide: 0.3 }); for (let i = 0; i < 6; i++) V.tone(t + 0.45 + i * 0.22, 170 + (i % 2) * 40, 0.08, 'square', 0.07, { lp: 900, q: 6 }); },
  spit(V, t) { V.duck(t, 1); V.noise(t, 0.25, 'bandpass', 2200, 0.5, 1.5, 500); V.tone(t, 900, 0.3, 'sine', 0.15, { slide: 0.4 }); },
  frenzy(V, t) { V.duck(t, 0.9); for (let i = 0; i < 10; i++) V.tone(t + i * 0.03, 200 + Math.random() * 2400, 0.05, 'square', 0.04, { lp: 6000 }); V.tone(t + 0.3, V.hz(66), 0.6, 'sawtooth', 0.08, { lp: 2000, slide: 2, q: 8 }); },
  jumpLit(V, t) { arp(V, t, 69, [0, 5, 0, 5, 12], 0.08, 0.5, 0.06, 'square', { vib: true }); },
  // HEAD JUMP: a slide whistle up while it flies, then a crash when it lands
  jump(V, t) { V.tone(t, 380, 1.1, 'sine', 0.12, { slide: 3.2, vib: true, a: 0.05 }); },
  land(V, t) { V.duck(t, 1.3); boom(V, t, 1); V.noise(t, 1.2, 'highpass', 4500, 0.25, 0.7); chord(V, t + 0.05, 60, [0, 4, 7, 12], 1.1, 0.05); arp(V, t + 0.05, 72, [0, 4, 7, 12], 0.06, 0.8, 0.05, 'square', { vib: true }); },
  sneeze(V, t) { V.duck(t, 1.2); V.tone(t, 300, 0.5, 'triangle', 0.1, { slide: 1.8, a: 0.4 }); V.tone(t + 0.12, 450, 0.38, 'triangle', 0.08, { slide: 1.6, a: 0.3 }); V.noise(t + 0.55, 0.5, 'bandpass', 3000, 0.7, 0.8, 900); },
  multiball(V, t) { V.duck(t, 2.2); [[0, 0], [0, 0.14], [0, 0.28], [5, 0.42], [7, 0.7]].forEach(([n, d], i) => { for (const c of [0, 4, 7]) V.tone(t + d, V.hz(57 + n + c), i === 4 ? 1.4 : 0.12, 'sawtooth', 0.045, { lp: 3400, detune: c ? 7 : -7, vib: i === 4 }); }); boom(V, t + 0.7); V.noise(t + 0.7, 1.6, 'highpass', 5000, 0.22, 0.8); sparkle(V, t + 0.8, 12); },
  jackpot(V, t) { V.duck(t, 2); arp(V, t, 72, [0, 4, 7, 12, 7, 12, 16, 19, 24], 0.05, 0.9, 0.07, 'square', { vib: true }); for (let i = 0; i < 14; i++) V.tone(t + 0.45 + i * 0.06, 2600 + (i % 3) * 400, 0.12, 'sine', 0.05); boom(V, t + 0.45, 0.8); },
  extra(V, t) { V.duck(t, 1.8); [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36]].forEach(([m, d], i) => V.tone(t + d, V.hz(m), i === 3 ? 1.1 : 0.14, 'square', 0.08, { lp: 4400, vib: i === 3 })); chord(V, t + 0.36, 60, [0, 7, 12, 16], 1.1, 0.04); sparkle(V, t + 0.4, 10); },
  saved(V, t) { arp(V, t, 67, [0, 7, 12], 0.07, 0.5, 0.07, 'square'); },
  drain(V, t) { V.duck(t, 2); [[64, 0], [63, 0.28], [62, 0.56]].forEach(([m, d], i) => V.tone(t + d, V.hz(m), i === 2 ? 1 : 0.26, 'sawtooth', 0.09, { lp: 1100, q: 3, vib: i === 2, slide: i === 2 ? 0.94 : 1, a: 0.02 })); V.tone(t + 0.56, V.hz(38), 1, 'sine', 0.2, { slide: 0.9 }); },
  // TILT: the power dies, the record slows to a stop
  tilt(V, t) { V.tone(t, 440, 1.4, 'sawtooth', 0.1, { slide: 0.12, lp: 1500 }); V.tone(t, 220, 1.4, 'square', 0.06, { slide: 0.12, lp: 900 }); V.noise(t, 1.2, 'lowpass', 2000, 0.25, 0.7, 100); boom(V, t + 1.3, 0.6); },
  danger(V, t) { [0, 0.16].forEach(d => V.tone(t + d, 880, 0.1, 'square', 0.06, { lp: 3000 })); },
  modeStart(V, t) { V.duck(t, 2.6); V.noise(t, 1, 'bandpass', 400, 0.3, 2, 8000); chord(V, t + 1, 62, [0, 3, 7, 10, 14], 1.6, 0.04); arp(V, t + 1, 74, [0, 3, 7, 10, 12, 15, 19, 22, 24], 0.04, 1.2, 0.05, 'square', { vib: true }); boom(V, t + 1); sparkle(V, t + 1.1, 16); },
  modeEnd(V, t) { V.tone(t, V.hz(74), 1.2, 'sawtooth', 0.07, { slide: 0.5, lp: 2200 }); V.tone(t + 0.05, V.hz(69), 1.2, 'sawtooth', 0.05, { slide: 0.5, lp: 1800 }); },
  frenzyEnd(V, t) { V.tone(t, 1400, 0.5, 'square', 0.04, { slide: 0.2, lp: 3000 }); },
  highscore(V, t) { V.duck(t, 3); [[67, 0], [67, 0.15], [67, 0.3], [72, 0.45], [76, 0.75], [79, 1.05], [84, 1.35]].forEach(([m, d], i) => { V.tone(t + d, V.hz(m), i === 6 ? 1.4 : 0.22, 'square', 0.07, { lp: 4400, vib: i === 6 }); V.tone(t + d, V.hz(m - 12), i === 6 ? 1.4 : 0.22, 'triangle', 0.05); }); sparkle(V, t + 1.35, 16); },
};
