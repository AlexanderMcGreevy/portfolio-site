// Procedural music for the bust games: no audio files, just oscillators and noise scheduled on the shared mixer's
// music bus (so the sound button mutes it). A 16th-note step sequencer with three looping sections, plus stingers.
//   const music = createMusic(mixer); music.mode('idle' | 'reach' | 'fever' | 'off'); music.sting('fever' | 'crown' | ...)
// Nothing plays until the mixer has an unlocked AudioContext (the first click or key).
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

// the pachinko parlour: a bouncy loop, a tense REACH build, and a faster FEVER in a brighter key with a hook
const SONG = {
  idle:  { bpm: 124, key: 60, vol: 0.5, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]], drums: 'groove', arp: 'up', bass: 'skip', lead: null },
  reach: { bpm: 146, key: 67, vol: 0.62, chords: [[0, 4, 7], [0, 4, 7], [1, 5, 8], [2, 6, 9]], drums: 'roll', arp: 'climb', bass: 'pedal', lead: null },
  fever: { bpm: 156, key: 62, vol: 0.7, chords: [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [7, 11, 14]], drums: 'four', arp: 'up', bass: 'pump',
    // the hook: 64 sixteenths, semitones above the key (null = rest)
    lead: [12, null, 14, null, 16, null, 19, 16, 14, null, 12, null, 7, null, 12, null, 9, null, 9, 12, 14, null, 16, null, 14, 12, 9, null, 7, null, null, null,
           12, null, 14, null, 16, null, 19, 21, 19, null, 16, null, 14, null, 12, null, 14, null, 16, 14, 12, null, 11, null, 12, null, null, null, 24, null, null, null] },
  // the bowling alley: a lounge-y swung groove with a walking bass, brushes and organ comping (ii-V-I-VI in C)
  alley: { bpm: 108, key: 60, vol: 0.55, swing: 0.32, chords: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 13, 16, 19]], drums: 'brush', arp: 'comp', bass: 'walk', lead: null },
};

export function createMusic(mixer, songs = {}, stings = {}) {
  const SONGS = { ...SONG, ...songs };
  let want = 'idle', cur = null, step = 0, next = 0, out = null, stingOut = null, ctx = null;
  function setup() {
    if (out || !mixer.ctx || !mixer.musicBus) return !!out;
    ctx = mixer.ctx; out = ctx.createGain(); out.gain.value = 0; out.connect(mixer.musicBus);
    stingOut = ctx.createGain(); stingOut.gain.value = 1.6; stingOut.connect(mixer.musicBus); // stingers skip the duck
    return true;
  }
  // ---- voices ----
  function tone(t, f, dur, type, vol, o = {}) {
    const osc = ctx.createOscillator(), g = ctx.createGain(); osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(f * o.slide, t + dur);
    if (o.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vibHz || 6; lg.gain.value = f * (o.vibD || 0.012); l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05); }
    if (o.detune) osc.detune.value = o.detune;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.a ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc; if (o.lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = o.lp; f2.Q.value = o.q ?? 0.7; node = osc.connect(f2); }
    node.connect(g).connect(o.dest || out); osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(t, dur, type, f, vol, q = 0.8, sweep = 0, dest = out) {
    const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = mixer.noise;
    fl.type = type; fl.frequency.setValueAtTime(f, t); if (sweep) fl.frequency.exponentialRampToValueAtTime(sweep, t + dur); fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(dest); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  const kick = (t, v) => { tone(t, 150, 0.24, 'sine', 0.9 * v, { slide: 0.3 }); noise(t, 0.02, 'lowpass', 900, 0.25 * v); };
  const snare = (t, v) => { noise(t, 0.13, 'bandpass', 1900, 0.5 * v, 0.9); tone(t, 200, 0.08, 'triangle', 0.25 * v, { slide: 0.7 }); };
  const hat = (t, v, open) => noise(t, open ? 0.16 : 0.035, 'highpass', 7400, 0.22 * v);
  const clap = (t, v) => { for (let i = 0; i < 3; i++) noise(t + i * 0.011, 0.09, 'bandpass', 1250, 0.32 * v, 1.4); };
  // a game can bring its own sections (a song with fn(V, at) writes its own parts) and its own stingers (stings[kind](V, t, arg), voices routed past the duck)
  const V = { tone, noise, kick, snare, hat, clap, hz };
  const SV = { hz, tone: (t, f, d, ty, vol, o = {}) => tone(t, f, d, ty, vol, { ...o, dest: stingOut }), noise: (t, d, ty, f, vol, q, sw) => noise(t, d, ty, f, vol, q, sw, stingOut), duck: (t, l) => duck(t, l) };
  // ---- one 16th note of the current section ----
  function play(S, st, t, sp) {
    const s = st % 16, bar = Math.floor(st / 16) % 4, ch = S.chords[bar], K = S.key, v = S.vol;
    // drums
    if (S.drums === 'groove') { if (s === 0 || s === 8 || (s === 10 && bar % 2)) kick(t, v); if (s === 4 || s === 12) snare(t, v * 0.8); if (s % 2) hat(t, v * 0.6); if (s === 14) hat(t, v * 0.5, true); }
    else if (S.drums === 'four') { if (s % 4 === 0) kick(t, v); if (s === 4 || s === 12) clap(t, v); hat(t, v * (s % 2 ? 0.75 : 0.35), s % 4 === 2); }
    else if (S.drums === 'roll') { if (s === 0 || s === 8) kick(t, v); const k = (bar * 16 + s) / 64; snare(t, v * (0.15 + k * 0.8)); if (bar === 3) snare(t + sp / 2, v * (0.2 + k * 0.8)); }
    // bass
    const root = K - 24 + ch[0];
    if (S.bass === 'skip' && [0, 3, 6, 8, 11, 14].includes(s)) tone(t, hz(root + (s === 14 ? 12 : 0)), sp * 1.6, 'triangle', 0.5 * v, { lp: 900 });
    if (S.bass === 'pump' && s % 2 === 0) tone(t, hz(root + (s % 4 ? 12 : 0)), sp * 1.4, 'sawtooth', 0.22 * v, { lp: 700 });
    if (S.bass === 'pedal' && s % 2 === 0) tone(t, hz(K - 24), sp * 1.5, 'sawtooth', 0.2 * v, { lp: 500 + bar * 250 });
    if (S.drums === 'brush') { if (s === 0 || s === 10) kick(t, v * 0.6); if (s === 4 || s === 12) { noise(t, 0.03, 'highpass', 2500, 0.45 * v, 1.2); tone(t, 1600, 0.03, 'square', 0.05 * v); } if (s % 2 === 0) noise(t, 0.09, 'bandpass', 3400, 0.08 * v, 0.6); }
    if (S.bass === 'walk' && s % 4 === 0) { const q = s / 4, n = q < 3 ? ch[q] : ch[0] + 11; tone(t, hz(K - 24 + n), sp * 3.6, 'triangle', 0.5 * v, { lp: 700 }); }
    if (S.arp === 'comp' && (s === 2 || s === 10 || (s === 14 && bar % 2))) for (const c of ch) { tone(t, hz(K + c), sp * 1.2, 'triangle', 0.045 * v); tone(t, hz(K + c + 12), sp * 1.2, 'sine', 0.025 * v); }
    // arpeggio
    if (S.arp === 'up') { const pat = [0, 1, 2, 1, 0, 1, 2, 3], i = pat[s % 8], n = K + ch[i % 3] + (i === 3 ? 12 : 0) + 12; tone(t, hz(n), sp * 0.9, 'square', 0.045 * v, { lp: 3200 }); }
    if (S.arp === 'climb') tone(t, hz(K + 12 + (bar * 16 + s) / 2), sp * 0.8, 'square', (0.03 + bar * 0.012) * v, { lp: 2600 });
    // chord stabs in the fever, a riser in the reach
    if (S.drums === 'four' && (s === 0 || s === 6 || s === 10)) for (const c of ch) tone(t, hz(K + c), sp * 1.6, 'sawtooth', 0.05 * v, { lp: 2400, detune: (c % 2 ? 7 : -7) });
    if (S.drums === 'roll' && s === 0 && bar === 0) noise(t, sp * 64, 'bandpass', 300, 0.16 * v, 2, 5000);
    // lead
    if (S.lead) { const n = S.lead[st % S.lead.length]; if (n != null) { let len = 1; while (len < 4 && S.lead[(st + len) % S.lead.length] == null) len++; tone(t, hz(K + 12 + n), sp * len * 0.95, 'square', 0.07 * v, { vib: true, lp: 4200 }); tone(t, hz(K + n), sp * len * 0.95, 'triangle', 0.05 * v); } }
    // a twinkle now and then over the idle loop
    if (S.arp === 'up' && S.drums === 'groove' && s === 15 && bar === 3) tone(t, hz(K + 31), 0.6, 'sine', 0.05 * v);
    if (S.fn) S.fn(V, { s, bar, st, t, sp, ch, K, v });
  }
  // ---- the scheduler: a little ahead of the audio clock ----
  setInterval(() => {
    if (!setup() || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (want !== cur) { cur = want; step = 0; next = Math.max(next, now + 0.03); out.gain.setTargetAtTime(cur === 'off' ? 0 : 1, now, 0.15); }
    if (cur === 'off') return;
    const S = SONGS[cur], sp = 60 / S.bpm / 4;
    if (next < now - 0.25) next = now + 0.03; // after a stall, don't try to catch up
    while (next < now + 0.12) { play(S, step, next + (S.swing && step % 2 ? sp * S.swing : 0), sp); next += sp; step++; }
  }, 25);
  // ---- stingers, over the top (the loop ducks under them) ----
  function duck(t, len) { out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0.25, t, 0.04); out.gain.setTargetAtTime(1, t + len, 0.3); }
  function sting(kind, arg) {
    if (!setup() || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.02;
    if (stings[kind]) return stings[kind](SV, t, arg);
    if (kind === 'fever') { duck(t, 1.3); [0, 4, 7, 12, 16, 19, 24, 28].forEach((n, i) => tone(t + i * 0.05, hz(62 + n), 0.5, 'square', 0.09, { lp: 5000, dest: stingOut })); for (const n of [0, 4, 7, 12]) tone(t + 0.4, hz(62 + n), 1.2, 'sawtooth', 0.07, { lp: 3000, detune: n % 2 ? 9 : -9, dest: stingOut }); noise(t + 0.4, 1.4, 'highpass', 5000, 0.25, 0.8, 0, stingOut); tone(t + 0.4, 150, 0.3, 'sine', 0.9, { slide: 0.3, dest: stingOut }); }
    else if (kind === 'crown') { duck(t, 1.6); [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36], [84, 0.5]].forEach(([m, d], i) => tone(t + d, hz(m), i === 4 ? 1.1 : 0.16, 'square', 0.1, { vib: i === 4, lp: 5000, dest: stingOut })); for (const m of [60, 64, 67, 72]) tone(t + 0.5, hz(m), 1.1, 'sawtooth', 0.05, { lp: 2600, dest: stingOut }); noise(t + 0.5, 1.2, 'highpass', 6000, 0.2, 0.8, 0, stingOut); }
    else if (kind === 'prize') { tone(t, hz(79), 0.12, 'square', 0.08, { lp: 5000, dest: stingOut }); tone(t + 0.09, hz(84), 0.3, 'square', 0.08, { lp: 5000, dest: stingOut }); }
    else if (kind === 'reach') { duck(t, 0.9); tone(t, 600, 0.45, 'sawtooth', 0.06, { slide: 2, lp: 3000, dest: stingOut }); tone(t + 0.45, 1200, 0.45, 'sawtooth', 0.06, { slide: 0.5, lp: 3000, dest: stingOut }); }
    else if (kind === 'miss') { tone(t, 330, 0.55, 'sawtooth', 0.07, { slide: 0.5, lp: 1400, dest: stingOut }); }
    else if (kind === 'feverEnd') { [24, 19, 16, 12, 7, 4, 0].forEach((n, i) => tone(t + i * 0.07, hz(62 + n), 0.3, 'square', 0.06, { lp: 3000, dest: stingOut })); }
    else if (kind === 'strike') { duck(t, 2); noise(t, 1.6, 'bandpass', 1100, 0.45, 0.5, 0, stingOut); noise(t + 0.15, 1.4, 'bandpass', 2400, 0.25, 0.5, 0, stingOut); [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(t + i * 0.07, hz(60 + n), i === 6 ? 0.9 : 0.2, 'square', 0.09, { lp: 5000, vib: i === 6, dest: stingOut })); }
    else if (kind === 'spare') { tone(t, hz(84), 0.5, 'sine', 0.18, { dest: stingOut }); tone(t + 0.14, hz(88), 0.7, 'sine', 0.16, { dest: stingOut }); noise(t, 0.6, 'bandpass', 1500, 0.15, 0.6, 0, stingOut); }
    else if (kind === 'gutter') { duck(t, 1.8); [[58, 0, 0.32], [57, 0.34, 0.32], [56, 0.68, 0.32], [55, 1.02, 0.95]].forEach(([m, d, l], i) => tone(t + d, hz(m), l, 'sawtooth', 0.17, { lp: 1300, vib: i === 3, slide: i === 3 ? 0.97 : 1, a: 0.03, dest: stingOut })); }
    // ---- cartoon noises for the bowling interludes (reel.js) ----
    else if (kind === 'slide') tone(t, 420, 0.55, 'sine', 0.2, { slide: 3.4, vib: true, vibHz: 7, vibD: 0.02, a: 0.03, dest: stingOut });
    else if (kind === 'slidedown') tone(t, 1500, 0.8, 'sine', 0.18, { slide: 0.28, vib: true, vibHz: 7, vibD: 0.02, a: 0.03, dest: stingOut });
    else if (kind === 'boing') { tone(t, 150, 0.5, 'triangle', 0.34, { vib: true, vibHz: 16, vibD: 0.22, slide: 1.6, dest: stingOut }); tone(t, 300, 0.3, 'sine', 0.1, { vib: true, vibHz: 16, vibD: 0.2, dest: stingOut }); }
    else if (kind === 'gobble') for (let k = 0; k < 2; k++) for (let i = 0; i < 7; i++) tone(t + k * 0.42 + i * 0.042, 260 + (i % 2) * 150 + k * 30, 0.05, 'square', 0.12, { lp: 1600, q: 4, dest: stingOut });
    else if (kind === 'harp') [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31].forEach((n, i) => { tone(t + i * 0.035, hz(67 + n), 1.1, 'triangle', 0.07, { dest: stingOut }); tone(t + i * 0.035, hz(79 + n), 0.5, 'sine', 0.025, { dest: stingOut }); });
    else if (kind === 'honk') for (const d of [0, 0.2]) { tone(t + d, 410, 0.16, 'square', 0.11, { lp: 1900, q: 3, slide: 0.96, dest: stingOut }); tone(t + d, 417, 0.16, 'sawtooth', 0.06, { lp: 1500, dest: stingOut }); }
    else if (kind === 'tada') { duck(t, 1.2); [[60, 0], [60, 0.11], [67, 0.22]].forEach(([m, d], i) => { for (const n of [0, 4, 7]) tone(t + d, hz(m + n), i === 2 ? 1.1 : 0.09, 'sawtooth', 0.05, { lp: 3400, detune: n ? 6 : -6, vib: i === 2, dest: stingOut }); }); }
    else if (kind === 'ufo') { tone(t, 620, 1.6, 'sine', 0.13, { vib: true, vibHz: 9, vibD: 0.14, slide: 1.5, a: 0.1, dest: stingOut }); tone(t + 0.8, 900, 0.9, 'sine', 0.08, { vib: true, vibHz: 11, vibD: 0.12, slide: 0.5, dest: stingOut }); }
    else if (kind === 'wind') { noise(t, 2.2, 'bandpass', 500, 0.3, 3, 1400, stingOut); noise(t + 0.6, 1.6, 'bandpass', 900, 0.18, 4, 400, stingOut); }
    else if (kind === 'crickets') for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) tone(t + i * 0.34 + j * 0.045, 4400, 0.03, 'sine', 0.05, { dest: stingOut });
    else if (kind === 'pop') tone(t, 900, 0.09, 'sine', 0.22, { slide: 0.25, dest: stingOut });
    else if (kind === 'splat') { noise(t, 0.3, 'lowpass', 700, 0.6, 1, 200, stingOut); tone(t, 140, 0.25, 'sine', 0.3, { slide: 0.4, dest: stingOut }); }
    else if (kind === 'laugh') [0, 1, 2, 3, 4].forEach(i => { tone(t + i * 0.13, 330 - i * 18, 0.09, 'sawtooth', 0.1, { lp: 1100, q: 5, a: 0.01, dest: stingOut }); noise(t + i * 0.13, 0.05, 'bandpass', 1800, 0.12, 2, 0, stingOut); });
    else if (kind === 'ding') { tone(t, 1760, 1, 'sine', 0.16, { dest: stingOut }); tone(t, 3520, 0.4, 'sine', 0.04, { dest: stingOut }); }
    else if (kind === 'splash') { noise(t, 0.5, 'bandpass', 1200, 0.5, 0.7, 300, stingOut); noise(t + 0.05, 0.7, 'highpass', 4000, 0.18, 0.7, 0, stingOut); }
    else if (kind === 'conga') { // a kazoo line over bongos, then HEY (an original little figure, not anyone's song)
      duck(t, 2.4); const b = 0.15;
      [[0, 67], [1, 67], [2, 67], [3, 69], [4, 71], [6, 69], [7, 67], [8, 64], [9, 64], [10, 64], [11, 65], [12, 67]].forEach(([s, m]) => tone(t + s * b, hz(m), b * 0.9, 'sawtooth', 0.07, { lp: 1800, q: 3, vib: true, vibHz: 7, vibD: 0.01, dest: stingOut }));
      for (let s = 0; s < 14; s++) if (s % 4 !== 2) tone(t + s * b, s % 2 ? 330 : 220, 0.12, 'sine', 0.18, { slide: 0.75, dest: stingOut });
      noise(t + 13 * b, 0.25, 'bandpass', 1100, 0.5, 1.2, 0, stingOut); tone(t + 13 * b, 520, 0.25, 'sawtooth', 0.1, { lp: 2000, slide: 1.3, dest: stingOut }); }
    else if (kind === 'applause') for (let i = 0; i < 70; i++) noise(t + Math.random() * 2.2 * Math.sqrt(Math.random()), 0.04, 'bandpass', 1000 + Math.random() * 1600, 0.12 * (1 - i / 90), 1.3, 0, stingOut);
    else if (kind === 'gameover') { duck(t, 2); [[72, 0], [67, 0.25], [64, 0.5], [60, 0.75]].forEach(([m, d]) => tone(t + d, hz(m), 0.5, 'triangle', 0.12, { dest: stingOut })); }
  }
  return { mode(m) { want = m; }, sting, get playing() { return cur; } };
}
