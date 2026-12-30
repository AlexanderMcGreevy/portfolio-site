// Synthesize the chisel, stone and room reflections locally, with no sample downloads.
// A single shared room and dynamics stage keeps rapid hits from clipping.
export function createVoices(ctx) {
  const noise = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i=0; i<data.length; i++) data[i] = Math.random()*2-1;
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
  // music (game/music.js) has its own bus into the same limiter, so the sound button mutes it too; a little room on it
  const music = gain(.5); music.connect(limiter); const musicRoom = gain(.12); music.connect(musicRoom).connect(room);

  const between = (a,b) => a + (b-a)*Math.random();
  // Coalesce simultaneous contacts within a physics step.
  const intervals = { split:.04, land:.04, chip:.04, rubble:.04, pin:.024, clack:.023,
    peg:.027, kick:.025, bumper:.038, lane:.088, thud:.042, plinth:.25, blip:.073, knock:.03, ping:.048 };
  const last = new Map();
  function play(kind, power = 1, pan = 0, delay = 0, register = 1) {
    const now = ctx.currentTime + .003 + delay;
    if (!Number.isFinite(power) || power<=0) return;
    if (kind in intervals) {
      if (now - (last.get(kind) ?? -1) < intervals[kind]) return;
      last.set(kind, now);
    }
    power = Math.min(1.32,power);
    const voice = ctx.createStereoPanner?.() || gain(1);
    if (voice.pan) voice.pan.value = Math.max(-.78,Math.min(.78,pan || 0));
    voice.connect(dry);
    const pitch = between(.936,1.062)*register;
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
    function grit(offset, freq, length, volume, q = .85, rise = .0008) {
      const t = now + offset, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq,t);
      filter.frequency.exponentialRampToValueAtTime(freq*.48,t+length);
      filter.Q.value = q;
      source.connect(filter);
      envelope(filter,t,length,volume,rise);
      source.start(t,between(0,.55)); source.stop(t+length);
    }

    // A short attack with a second, less harmonic mode, like a struck tine.
    function chime(offset, freq, volume, length = .55) {
      ring(offset,freq,length,volume,1,.003);
      ring(offset,freq*2.012,length*.46,volume*.28,.999,.002);
      ring(offset,freq*3.87,length*.19,volume*.11);
    }
    function phrase(notes, spacing, volume) {
      notes.forEach((freq,i) => chime(i*spacing,freq,volume*(1-i*.05),i===notes.length-1 ? .98 : .52));
    }
    switch (kind) {
      case 'stone': {
        // A sharp steel attack, a much lower block resonance, then a little debris.
        grit(0,3950*pitch,.024,.48);
        grit(.001,970*pitch,.105,.63);
        ring(0,165*pitch,.176,.33,.60);
        ring(.008,93*pitch,.27,.19,.79);
        ring(.002,458*pitch,.126,.14,.96);
        ring(.001,1640*pitch,.19,.068);
        ring(.001,2879*pitch,.114,.038);
        ring(.003,4462*pitch,.084,.018);
        grit(between(.018,.044),2580,.15,.129);
        break;
      }
      case 'split':
        grit(0,690*pitch,.13,.45);
        ring(.002,116*pitch,.14,.15,.68);
        for (let i=0; i<4; i++) grit(i*.019+between(0,.012),between(850,3800),between(.02,.062),between(.12,.32));
        break;
      case 'land': case 'chip': case 'rubble': {
        const hard = kind==='chip', soft = kind==='rubble';
        const f = pitch * (hard ? 1.58 : 1) * (1.21-.32*power);
        grit(0,(soft ? 920 : 1490)*f,.085,.41);
        ring(0,150*f,.23,hard ? .14 : .28,.59);
        if (!hard) ring(.006,85*f,.3,soft ? .10 : .19,.71);
        ring(.002,511*f,soft ? .052 : .122,hard ? .115 : .074,.98);
        // Loose marble chatters, the plinth rings, a solid floor takes the weight.
        const count = soft ? 4 : (power>.56 ? 2 : 1);
        for (let i=1; i<=count; i++) {
          const t = between(.025,.046)*i;
          grit(t,between(1150,3500),.056,.24/i);
          ring(t,between(760,1650)*f,.086,.043/i);
        }
        break;
      }
      case 'creak':
        ring(0,235*pitch,.25,.105,1.4,.024);
        grit(.014,440,.24,.38,1.9);
        for (let i=0;i<3;i++) grit(.07+i*between(.018,.031),between(760,2600),.055,.38);
        break;
      case 'crack':
        grit(0,2680*pitch,.074,.59);
        grit(.012,610*pitch,.29,.68);
        ring(.002,132*pitch,.27,.32,.37);
        for (let i=0; i<7; i++) grit(i*.025+between(0,.018),between(560,2750),.1,.34);
        break;
      case 'collapse':
        ring(.04,112,.91,.43,.34,.009);
        grit(0,690,.54,.78);
        grit(.045,275,1.19,.56,.62,.18);
        for (let i=0;i<12;i++) {
          const t = i*between(.036,.057);
          grit(t,between(335,2300),.16,.37-i*.018);
          if (i%3===0) ring(t,between(100,190),.24,.18,.48);
        }
        break;
      case 'thud':
        ring(0,101*pitch,.49,.4,.48);
        ring(.008,59*pitch,.56,.19,.78);
        ring(.002,212*pitch,.23,.113,.65);
        grit(.001,390,.2,.74);
        grit(.004,1680,.06,.34);
        break;
      case 'plinth':
        // The whole block set down on its pedestal: the weight arrives as a low, falling thump, stone knocks on stone,
        // the hollow bronze answers faintly, then a little grit settles.
        ring(0,92*pitch,.66,.5,.58,.002);
        ring(.004,52*pitch,.82,.34,.82,.004);
        ring(0,176*pitch,.31,.3,.64);
        ring(.001,402*pitch,.15,.13,.92);
        grit(0,640,.17,.8,.72);
        grit(0,240,.32,.5,.6,.004);
        grit(.001,2650,.04,.36);
        ring(.006,1046,.52,.02,.998,.002);
        ring(.006,1712,.33,.011);
        for (let i=0; i<5; i++) grit(.055+i*between(.028,.06),between(1500,4300),.048,.15/(1+i*.45));
        grit(.07,820,.55,.12,.6,.14);
        break;
      case 'reveal':
        ring(0,73.42,2.65,.115,.997,.12);
        ring(.04,110,2.46,.085,1,.14);
        ring(.11,220.7,2.8,.024,.998,.24);
        ring(.17,438.6,2.8,.013,1,.29);
        grit(.04,510,.42,.085);
        break;
      case 'sand': case 'plaster':
        grit(0,kind==='sand' ? 1150 : 2120,.17,.58);
        grit(.023,680,.38,.29);
        ring(0,240*pitch,.12,.18,.49);
        break;
      case 'glass': case 'ice':
        grit(0,3620,.25,.37);
        for (let i=0;i<6;i++) chime(i*between(.022,.041),between(1400,2820),.043,.31);
        break;
      case 'magic': phrase([440,659.25,880],.067,.09); break;

      // The mechanisms of the three cabinets. Pitch and position follow the ball.
      case 'lane': case 'roll': {
        const length = kind==='roll' ? 1.1 : .245;
        grit(0,185*pitch,length,.39,.78,length*.25);
        grit(0,455*pitch,length,.122,.6,length*.28);
        ring(.01,89*pitch,length,.04,.9,length*.23);
        break;
      }
      case 'pins': case 'pin':
        for (let i=0;i<(kind==='pins' ? 6 : 1);i++) {
          const t = i*.039, f = between(290,397);
          grit(t,1870,.061,.34);
          ring(t,f,.144,.193,.97);
          ring(t,f*2.63,.099,.083);
          grit(t+.023,750,.092,.175);
        }
        break;
      case 'flipper':
        ring(0,228*pitch,.098,.24,.48);
        grit(0,1850,.041,.395);
        grit(.019,2920,.026,.202);
        ring(.019,651*pitch,.063,.08);
        break;
      case 'spring':
        grit(0,430,.26,.55);
        ring(.005,286,.31,.16,2.45);
        ring(.008,560,.23,.056,1.89);
        grit(.056,2300,.156,.22);
        break;
      case 'bumper':
        ring(0,185,.168,.265,.55);
        grit(0,1750,.065,.249);
        chime(.009,pan<-.1 ? 587.33 : pan>.1 ? 880 : 739.99,.101,.34);
        break;
      case 'peg': case 'plink':
        grit(0,3220,.032,.23);
        ring(0,325*pitch,.072,.16,.86);
        chime(.002,740*register,.158,.23);
        break;
      case 'clack': case 'knock': case 'kick': {
        const f = (kind==='clack' ? 520 : kind==='knock' ? 250 : 160)*pitch;
        grit(0,1280+f,.071,.32);
        ring(0,f,.14,.194,.58);
        ring(.003,f*2.36,.074,.06);
        break;
      }
      case 'wind': case 'whoosh':
        grit(0,930,kind==='wind' ? 1.37 : .33,.29,.55,kind==='wind' ? .35 : .06);
        break;
      case 'bong': chime(0,146.83,.24,2.35); chime(.033,219.5,.081,1.69); break;
      case 'bell': phrase([987.77,1479.98],.10,.081); break;
      case 'cash': phrase([1174.66,1479.98,1760],.063,.069); grit(0,3150,.08,.15); break;
      case 'ping': phrase([880,1318.51],.065,.093); break;
      case 'coin': grit(0,2250,.065,.28); phrase([1174.66,1760],.093,.109); break;
      case 'sink': ring(0,442,.18,.14,.48); chime(.12,659,.112); chime(.21,880,.094); break;
      case 'win': phrase([293.66,440,587.33,739.99,880],.094,.125); break;
      case 'fail': ring(0,329.63,.57,.136,.69); ring(.158,246.94,.76,.13,.53); break;
      case 'plip': case 'hop':
        ring(0,(kind==='hop' ? 290 : 575)*pitch,.17,.159,1.83);
        grit(.002,1170,.095,.15); break;
      case 'plunk': ring(0,276*pitch,.31,.23,.43); grit(.008,865,.44,.33); break;
      case 'loon': ring(0,620,.61,.064,1.5,.09); ring(.43,930,1.09,.06,.81,.085); break;
      case 'blip': ring(0,587,.10,.121,1.26); ring(.027,880,.108,.069); break;
      case 'beat': ring(0,91,.36,.68,.51); grit(0,340,.079,.31); break;
      case 'hat': grit(0,5900,.067,.54); break;
    }
  }
  function mute(off) {
    output.gain.cancelScheduledValues(ctx.currentTime);
    output.gain.setTargetAtTime(off ? 0 : .91,ctx.currentTime,.008);
  }
  return { play, mute, music, noise };
}

// Each document owns one graph. No context is created until a user gesture.
export function createSound(query) {
  const key = 'blockhead.sound';
  let pref = query.get('sound');
  if (pref == null) {
    try { pref = localStorage.getItem(key); } catch { /* private browsing */ }
  }
  let enabled = pref !== '0', ctx, voices, button;
  function sync() {
    voices?.mute(!enabled || document.hidden);
    if (!button) return;
    button.textContent = enabled ? 'sound on' : 'sound off';
    button.setAttribute('aria-pressed',String(enabled));
    button.setAttribute('aria-label','Sound');
  }
  function unlock() {
    if (!enabled || document.hidden) return;
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        voices = createVoices(ctx);
      } catch {
        enabled = false;
        sync();
        return;
      }
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(()=>{});
  }
  for (const event of ['pointerdown','pointerup','keydown']) window.addEventListener(event,unlock,true);
  document.addEventListener('visibilitychange',sync);
  // Sound is on by default, so try to start right away: when the browser allows it (for example after a click on
  // another page of this site), the opening drop is heard. Otherwise the context waits, suspended, for the first gesture.
  // The first AudioContext in a browser waits for the audio service to start, which froze the page for ~0.7 s while it
  // loaded. Asking for the device list starts the same service in the background (no permission prompt); then it's ~20 ms.
  const woken = navigator.mediaDevices?.enumerateDevices?.().catch(()=>{});
  Promise.race([woken, new Promise(done => setTimeout(done,2500))]).then(() => { if (!ctx) unlock(); });
  function attach(el) {
    if (!el) return;
    button = el;
    sync();
    for (const type of ['keydown','keyup']) button.addEventListener(type, e => {
      if (e.code==='Enter' || e.code==='Space') e.stopPropagation();
    });
    button.addEventListener('click',() => {
      enabled = !enabled;
      try { localStorage.setItem(key,enabled ? '1' : '0'); } catch { /* session only */ }
      if (query.has('sound')) {
        const url = new URL(location.href);
        url.searchParams.set('sound',enabled ? '1' : '0');
        try { history.replaceState(history.state,'',url); } catch { /* embedded preview */ }
      }
      if (button.matches(':focus:not(:focus-visible)')) button.blur();
      unlock();
      sync();
      if (enabled) voices.play('blip',.5);
    });
  }
  function play(...args) {
    if (enabled && !document.hidden) voices?.play(...args);
  }
  return { play, unlock, attach, get enabled(){return enabled;}, get ctx(){return ctx;}, get musicBus(){return voices?.music;}, get noise(){return voices?.noise;},
    get time(){return enabled && !document.hidden && ctx?.state==='running' ? ctx.currentTime : null;} };
}
