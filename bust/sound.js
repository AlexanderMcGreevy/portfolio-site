// Synthesize the chisel, stone and room reflections locally, with no sample downloads.
// A single shared room and dynamics stage keeps rapid hits from clipping.
export function createStoneSound(ctx, noise) {
  const gain = value => { const g = ctx.createGain(); g.gain.value = value; return g; };
  const output = gain(.91), limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 9;
  limiter.attack.value = .002;
  limiter.release.value = .125;
  limiter.connect(output).connect(ctx.destination);
  const room = ctx.createConvolver();
  const rate = ctx.sampleRate;
  const impulse = ctx.createBuffer(2, Math.floor(rate*1.18), rate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel);
    let prev = 0;
    for (let i = Math.floor(.024*rate); i < samples.length; i++) {
      const t = i/rate;
      prev = prev*.71 + (Math.random()-.5)*.29;
      samples[i] = prev*Math.exp(-6.1*t);
    }
    for (const [time, level] of [[.019,.82],[.037,-.54],[.068,.33],[.099,-.21]]) {
      samples[Math.round((time+channel*.003)*rate)] += level;
    }
  }
  room.buffer = impulse;
  room.connect(gain(.33)).connect(limiter);
  const dry = gain(.9);
  dry.connect(limiter);
  dry.connect(room);

  const between = (a,b) => a + (b-a)*Math.random();
  const last = { split: -1, land: -1 };
  function play(kind, power = 1, pan = 0, delay = 0) {
    const now = ctx.currentTime + .003 + delay;
    if (kind in last) {
      if (now - last[kind] < .04) return;
      last[kind] = now;
    }
    const voice = ctx.createStereoPanner();
    voice.pan.value = Math.max(-.78, Math.min(.78,pan));
    voice.connect(dry);
    const pitch = between(.92,1.07);
    function envelope(input, at, length, volume, rise) {
      const g = gain(0);
      g.gain.setValueAtTime(0,at);
      g.gain.linearRampToValueAtTime(volume*power,at+rise);
      g.gain.exponentialRampToValueAtTime(.000025,at+length);
      input.connect(g).connect(voice);
    }
    function ring(offset, freq, length, volume, end = 1, rise = .001) {
      const t = now + offset, osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(freq,t);
      osc.frequency.exponentialRampToValueAtTime(freq*end,t+length*.64);
      envelope(osc,t,length,volume,rise);
      osc.start(t); osc.stop(t+length);
    }
    function grit(offset, freq, length, volume, q = .85) {
      const t = now + offset, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq,t);
      filter.frequency.exponentialRampToValueAtTime(freq*.48,t+length);
      filter.Q.value = q;
      source.connect(filter);
      envelope(filter,t,length,volume,.0008);
      source.start(t,between(0,.55)); source.stop(t+length);
    }

    if (kind === 'stone') {
      // The steel tip rings briefly over the lower, inharmonic response of marble.
      grit(0,4290*pitch,.027,.65);
      grit(.001,1130*pitch,.082,.71);
      ring(0,138*pitch,.172,.33,.53);
      ring(.009,83*pitch,.21,.16,.78);
      ring(.002,493*pitch,.098,.16,.96);
      ring(.001,1731*pitch,.154,.09);
      ring(.001,3022*pitch,.096,.051);
      ring(.005,4487*pitch,.065,.021);
      grit(.022,3200,.12,.105);
    } else if (kind === 'split') {
      grit(0,690*pitch,.13,.47);
      ring(.002,116*pitch,.12,.15,.68);
      for (let i=0; i<4; i++) grit(i*.019+between(0,.012),between(850,3800),between(.02,.062),between(.12,.32));
    } else if (kind === 'land') {
      const size = between(.86,1.15);
      grit(0,560*size,.15,.59);
      ring(0,114*size,.18,.245,.63);
      ring(.004,68*size,.25,.19,.72);
      ring(.002,430*size,.072,.075);
      for (let i=1; i<=3; i++) {
        const t = between(.022,.045)*i;
        grit(t,between(1200,4600),.038,.22/i);
        ring(t,between(800,2220),.068,.047/i);
      }
    } else if (kind === 'crack') {
      grit(0,2800*pitch,.074,.68);
      grit(.012,610*pitch,.29,.75);
      ring(.002,132*pitch,.27,.32,.37);
      for (let i=0; i<8; i++) grit(i*.025+between(0,.018),between(560,2750),.1,.37);
    } else if (kind === 'thud') {
      ring(0,94*pitch,.49,.43,.48);
      ring(.008,52*pitch,.56,.21,.78);
      grit(.001,390,.2,.86);
      grit(.004,1680,.06,.425);
    } else if (kind === 'reveal') {
      // A low, gently beating fifth rings out as the last chips settle.
      ring(0,73.42,2.65,.115,.997,.12);
      ring(.04,110,2.46,.085,1,.14);
      ring(.11,220.7,2.8,.024,.998,.24);
      ring(.17,438.6,2.8,.013,1,.29);
      grit(.04,510,.42,.085);
    }
  }
  function mute(off) {
    output.gain.cancelScheduledValues(ctx.currentTime);
    output.gain.setTargetAtTime(off ? 0 : .91,ctx.currentTime,.008);
  }
  return { play, mute, arcade: limiter };
}
