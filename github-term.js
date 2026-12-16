/* github-term.js: the main page's GitHub section, a terminal that types out my stats.
   Data: stats.json, written daily by the scoreboard Action in the AlexanderMcGreevy repo (the same file the
   Climb's phone reads). Falls back to the snapshot in data/stats.json if GitHub can't be reached.

   GitHubTerm.mount(el) fills el with the terminal:
   - when it first scrolls into view it "types" five commands (year, weekly, streak, languages, all-time)
   - then it's live: the chips re-run a command, and visitors can type their own (help, year, weekly, streak,
     langs, all, whoami, clear, or the full "gh stats --…" form); whoami turns a text bust of me that you can drag
   - hovering the weekly chart names the week
   - reduced motion prints everything at once; the space it needs is reserved up front, so nothing below jumps */
(function () {
  const REMOTE = 'https://raw.githubusercontent.com/AlexanderMcGreevy/AlexanderMcGreevy/main/assets/stats.json';
  const SEED = 'data/stats.json';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  const date = s => new Date(s + 'T12:00:00Z');
  const day = d => MON[d.getUTCMonth()] + ' ' + d.getUTCDate();
  const yr = d => '’' + String(d.getUTCFullYear()).slice(2);
  /* whoami's frames: fetched the first time someone asks */
  let ME = null, meLoad = null, stopSpin = null;
  const loadMe = () => ME ? Promise.resolve(ME) : (meLoad = meLoad || fetch('data/whoami.json').then(r => r.ok ? r.json() : null).then(j => (ME = j && j.frames && j.frames.length ? j : null, meLoad = null, ME)).catch(() => (meLoad = null, null)));
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function load() {
    let s;
    try { const r = await fetch(REMOTE, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); s = await r.json(); }
    catch (_) { s = await (await fetch(SEED)).json(); s._seed = true; }
    /* week i starts on a Sunday; the last one is the week containing as_of */
    const end = date(s.as_of); end.setUTCDate(end.getUTCDate() - end.getUTCDay());
    s.weeks = (s.weekly || []).map((v, i, a) => { const d = new Date(end); d.setUTCDate(d.getUTCDate() - 7 * (a.length - 1 - i)); return { v, start: d }; });
    s.peak = s.weeks.reduce((a, b) => b.v > a.v ? b : a, s.weeks[0] || { v: 0, start: end });
    s.langs = (s.languages_all && s.languages_all.length ? s.languages_all : s.languages) || [];
    return s;
  }

  async function mount(el) {
    if (!el) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.innerHTML = '<div class="tbar" aria-hidden="true"><i></i><i></i><i></i><span>~/github — zsh</span></div>' +
      '<div class="chips" role="group" aria-label="Run a command"></div><div class="out" role="log" aria-label="GitHub stats terminal"></div>';
    const out = el.querySelector('.out'), chips = el.querySelector('.chips');
    let s;
    try { s = await load(); } catch (_) { out.innerHTML = '<div class="line">  <span class="a">couldn\'t reach GitHub just now.</span> <a href="https://github.com/AlexanderMcGreevy">see it there ↗</a> <button type="button" class="btn">Retry</button></div>';
      out.querySelector('button').onclick = () => mount(el);
      return; }
    const src = el.parentNode.querySelector('[data-gh-src]');
    if (src) src.innerHTML = 'Source: <a href="https://github.com/AlexanderMcGreevy">github.com/AlexanderMcGreevy</a> · updated ' + day(date(s.as_of)) + (s._seed ? ' (snapshot)' : '');

    /* how many characters fit across, so bars and the chart are sized to the terminal (a phone gets fewer weeks) */
    const probe = document.createElement('span'); probe.textContent = '0000000000'; probe.style.cssText = 'position:absolute;visibility:hidden';
    out.appendChild(probe);
    const cw = probe.getBoundingClientRect().width / 10 || 8, cs = getComputedStyle(out);
    const COLS = Math.max(36, Math.floor((out.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / cw));
    probe.remove();
    const narrow = COLS < 72, touch = matchMedia('(hover: none)').matches;
    const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
    const NAME = narrow ? 12 : 18, LBAR = clampN(COLS - 2 - NAME - 8, 8, 26), SBAR = clampN(COLS - 11 - 10, 8, 24);
    const weeks = s.weeks.slice(-Math.min(s.weeks.length, COLS - 3));
    const BL = '▁▂▃▄▅▆▇█', max = Math.max(1, ...weeks.map(w => w.v));
    const pad = (t, n) => (t + ' '.repeat(n)).slice(0, n);
    const bar = (u, n) => { const f = Math.max(0, Math.min(n, u * n)), full = Math.floor(f), half = f - full > .5 ? 1 : 0;
      return '█'.repeat(full) + (half ? '▌' : '') + '<span class="m">' + '░'.repeat(n - full - half) + '</span>'; };
    /* a block-character bar chart ROWS lines tall (8 steps per line), square-root scaled so quiet weeks still show */
    const ROWS = 5;
    const chart = () => { const lv = weeks.map(w => w.v ? Math.max(1, Math.round(Math.sqrt(w.v / max) * ROWS * 8)) : 0), rows = [];
      for (let r = ROWS - 1; r >= 0; r--) rows.push('  <span class="sp">' + weeks.map((w, i) => {
        const l = lv[i], ch = l >= (r + 1) * 8 ? '█' : l > r * 8 ? BL[l - r * 8 - 1] : (r === 0 ? '<span class="m">·</span>' : ' ');
        return '<span data-i="' + i + '" class="' + (w === s.peak ? 'a' : 'g') + '">' + ch + '</span>'; }).join('') + '</span>');
      return rows; };
    const busiest = s.busiest_day ? 'busiest day: <b>' + day(date(s.busiest_day.date)) + '</b> <span class="m">·</span> ' + fmt(s.busiest_day.count) : '';
    const lab = w => MON[w.start.getUTCMonth()] + ' ' + yr(w.start);

    const C = {
      year: { cmd: 'gh stats --year', run: () => [
        '  <b>' + fmt(s.year.total) + '</b> contributions in the last year',
        '  ' + fmt(s.year.work) + ' at work <span class="m">·</span> ' + fmt(s.year.personal) + ' personal'] },
      weekly: { cmd: 'gh stats --weekly', run: () => { if (!weeks.length) return ['  <span class="m">no weekly data yet</span>'];
        const a = lab(weeks[0]), b = lab(weeks[weeks.length - 1]), peakLine = '  peak: week of <b>' + day(s.peak.start) + '</b> <span class="m">·</span> ' + fmt(s.peak.v);
        return [...chart(), '  <span class="m">' + pad(a, weeks.length - b.length) + b + '</span>',
          '  <span class="tip" data-tip>' + (touch ? 'tap' : 'hover') + ' a bar for its week</span>']
          .concat(!busiest ? [peakLine] : narrow ? [peakLine, '  ' + busiest] : [peakLine + '   ' + busiest]); } },
      streak: { cmd: 'gh stats --streak', run: () => { const st = s.streak || {}, best = Math.max(1, st.best || 0), ad = s.active_days || {};
        return ['  current  ' + bar((st.current || 0) / best, SBAR) + '  ' + (st.current || 0) + ' days',
          '  best     ' + bar(1, SBAR) + '  ' + (st.best || 0) + ' days' + (st.best_end && !narrow ? ' <span class="m">· ended ' + day(date(st.best_end)) + '</span>' : ''),
          '  active   ' + fmt(ad.count) + (narrow ? ' days <span class="m">(' + ad.pct + '% of the year)</span>' : ' of the last 365 days <span class="m">(' + ad.pct + '%) · ' + s.avg_per_active_day + ' a day when active</span>')]; } },
      langs: { cmd: 'gh stats --languages', run: () => { const top = s.langs[0] ? +s.langs[0].pct : 1;
        return s.langs.slice(0, 9).map(l => '  ' + pad(esc(narrow ? l.name.replace(' Notebook', '') : l.name), NAME) + bar(+l.pct / top, LBAR) + '  ' + (+l.pct).toFixed(1).padStart(4) + '%'); } },
      all: { cmd: 'gh stats --all-time', run: () => [
        '  <b>' + fmt(s.all_time.commits.total) + '</b> commits <span class="m">·</span> <b>' + fmt(s.all_time.pull_requests.total) + '</b> pull requests',
        '  ' + fmt(s.stars) + ' stars <span class="m">·</span> ' + fmt(s.visitors) + ' profile visitors'] },
      /* a phone scan of me (Scaniverse), ray-cast into ~100-column text at 36 angles, sized to fit the terminal; it turns on
         its own and you can drag it (or use the arrow keys) to turn it. Frames load the first time it's asked for */
      whoami: { cmd: 'whoami', pre: loadMe, run: () => ME ? ['<span class="art spin" role="img" tabindex="0" aria-label="A turning text portrait of me. Drag, or use the arrow keys, to turn it.">' + ME.frames[0] + '</span>', '',
        '  <b>alexander mcgreevy</b>', ...(narrow ? ['  <span class="m">a phone scan of me, drawn in text.</span>', '  <span class="m">drag to turn me.</span>'] : ['  <span class="m">a phone scan of me, drawn in text. drag to turn me.</span>'])]
        : ['  <span class="a">couldn\'t reach the scan.</span> try again in a bit'] },
      help: { cmd: 'help', run: () => { const a = '  commands: <b>year</b>  <b>weekly</b>  <b>streak</b>  <b>langs</b>  <b>all</b>  <b>whoami</b>  <b>clear</b>', b = '<span class="m">(or the full gh stats --… form)</span>';
        return narrow ? [a, '  ' + b] : [a + '  ' + b]; } }
    };
    const ORDER = ['year', 'weekly', 'streak', 'langs', 'all'];
    function spin(el) {
      if (stopSpin) stopSpin();
      const F = ME.frames, n = F.length, step = 360 / n;
      let a = 0, shown = -1, drag = null, last = performance.now(), auto = !reduced, resumeT = 0, raf = 0, seen = true, alive = true;
      el.style.cursor = 'grab'; el.style.touchAction = 'pan-y'; el.style.userSelect = 'none'; el.style.display = 'block'; el.style.margin = '2px auto 0';
      /* fit the whole bust to the terminal: at most 9.5px type (about 420px tall), shrinking on narrow screens */
      const fit = () => { const cs = getComputedStyle(out), avail = out.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4,
        fs = Math.max(2.5, Math.min(9.5, avail / (ME.w * .6)));
        el.style.fontSize = fs.toFixed(2) + 'px'; el.style.lineHeight = (fs * 1.04).toFixed(2) + 'px'; el.style.width = (ME.w * .6 * fs).toFixed(1) + 'px'; };
      fit(); addEventListener('resize', fit);
      const draw = () => { const i = ((Math.round(a / step) % n) + n) % n; if (i !== shown) { shown = i; el.textContent = F[i]; } };
      const tick = now => {
        raf = 0; if (!alive || !el.isConnected) return stop();
        if (window.portfolioCovered) return;
        const dt = Math.min(.05, (now - last) / 1000); last = now;
        if (auto && !drag) a += 40 * dt;   /* a slow turntable: 9 s a turn */
        draw(); if (seen && (auto || drag)) raf = requestAnimationFrame(tick);
      };
      const kick = () => { if (!raf && seen) { last = performance.now(); raf = requestAnimationFrame(tick); } };
      const pause = () => { auto = false; clearTimeout(resumeT); if (!reduced) resumeT = setTimeout(() => { auto = true; kick(); }, 1600); };
      el.addEventListener('pointerdown', e => { drag = { x: e.clientX, a }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; pause(); kick(); e.preventDefault(); });
      el.addEventListener('pointermove', e => { if (!drag) return; a = drag.a + (e.clientX - drag.x) * 1.3; draw(); });
      const up = () => { if (!drag) return; drag = null; el.style.cursor = 'grab'; pause(); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('click', e => e.stopPropagation());   /* turning me isn't a click into the prompt */
      el.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); a += e.key === 'ArrowRight' ? step : -step; pause(); draw(); });
      const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { seen = es.some(x => x.isIntersecting); if (seen) kick(); }) : null;
      if (io) io.observe(el);
      document.addEventListener('portfolio-cover', kick);
      function stop() { document.removeEventListener('portfolio-cover', kick); alive = false; clearTimeout(resumeT); removeEventListener('resize', fit); if (raf) cancelAnimationFrame(raf); raf = 0; if (io) io.disconnect(); if (stopSpin === stop) stopSpin = null; }
      stopSpin = stop; draw(); kick();
    }
    chips.innerHTML = ORDER.map(k => '<button type="button" data-k="' + k + '">' + C[k].cmd.replace('gh stats ', '') + '</button>').join('') + '<button type="button" data-k="whoami">whoami</button><button type="button" data-k="clear">clear</button>';

    /* the prompt at the bottom is a real input */
    const prompt = document.createElement('div'); prompt.className = 'line in';
    prompt.innerHTML = '<span class="p" aria-hidden="true">❯</span><input aria-label="Type a command, for example help" spellcheck="false" autocomplete="off" autocapitalize="off" enterkeyhint="go">';
    const input = prompt.querySelector('input');
    out.appendChild(prompt);
    /* clicking the output focuses the prompt, but only with a mouse: on a phone that would pop the keyboard up */
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) out.addEventListener('click', e => { if (!getSelection().toString() && !e.target.closest('a')) input.focus({ preventScroll: true }); });

    const add = html => { const d = document.createElement('div'); d.className = 'line'; d.innerHTML = html; out.insertBefore(d, prompt); return d; };
    const printAll = k => { add('<span class="p">❯</span> <span class="c">' + C[k].cmd + '</span>'); C[k].run().forEach(add); add(''); };
    /* reserve the space the opening sequence will take, so the page below doesn't shift while it types */
    ORDER.forEach(printAll);
    out.style.minHeight = out.scrollHeight + 'px';
    out.querySelectorAll('.line:not(.in)').forEach(n => n.remove());

    let busy = Promise.resolve();
    const wait = ms => reduced ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
    async function type(cmd) {
      const d = add('<span class="p">❯</span> <span class="c"></span><span class="cur" aria-hidden="true">_</span>'), c = d.querySelector('.c');
      if (reduced) c.textContent = cmd; else for (const ch of cmd) { c.textContent += ch; await wait(22 + Math.random() * 30); }
      d.querySelector('.cur').remove();
    }
    function run(k, typed) {
      busy = busy.then(async () => {
        if (k === 'clear') { out.querySelectorAll('.line:not(.in)').forEach(n => n.remove()); return; }
        const c = C[k];
        if (typed === undefined) await type(c.cmd); else add('<span class="p">❯</span> <span class="c">' + esc(typed) + '</span>');
        if (!c) { add('  <span class="a">command not found.</span> try <b>help</b>'); add(''); return; }
        if (c.pre) await c.pre();
        await wait(160);
        for (const l of c.run()) { add(l); await wait(45); }
        add('');
        if (k === 'whoami' && ME) { const sp = out.querySelectorAll('.art.spin'); spin(sp[sp.length - 1]); }
        if (typed !== undefined) prompt.scrollIntoView({ block: 'nearest' });
      });
      return busy;
    }
    const alias = t => { t = t.trim().toLowerCase().replace(/^gh stats\s*/, '').replace(/^--/, '');
      return { languages: 'langs', lang: 'langs', 'all-time': 'all', alltime: 'all', week: 'weekly', weeks: 'weekly', '?': 'help', ls: 'help', 'who am i': 'whoami', me: 'whoami' }[t] || t; };
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const t = input.value; input.value = ''; if (!t.trim()) return;
      const k = alias(t); run(C[k] || k === 'clear' ? k : '', t);
    });
    chips.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) run(b.dataset.k); });
    const look = e => {
      const sp = e.target.closest('.sp [data-i]'); if (!sp) return;
      const w = weeks[+sp.dataset.i], tips = out.querySelectorAll('[data-tip]'), tip = tips[tips.length - 1];
      if (tip) tip.innerHTML = 'week of <b>' + day(w.start) + '</b>: ' + fmt(w.v) + (w.v === 1 ? ' contribution' : ' contributions');
    };
    out.addEventListener('mouseover', look); out.addEventListener('click', look);   /* click covers taps on phones */

    /* type the opening sequence once the terminal is on screen */
    const start = () => ORDER.forEach(k => run(k));
    if (reduced || !('IntersectionObserver' in window)) start();
    else { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); start(); } }, { threshold: .2 }); io.observe(el); }
  }

  window.GitHubTerm = { mount };
})();
