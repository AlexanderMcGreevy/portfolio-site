/* =====================================================================
   THE CLIMB · phone.js  (include in the Summit stop after bridge.js; needs phone.css)
   The last beat of the summit: you pull a phone out of your jacket pocket, a thumb opens three
   apps (Summit / Year / Live), taps "Aerial", and the shell's pull-back lifts you to the diorama.

   Everything is a pure function of scroll progress, so it scrubs forwards and backwards.
     Phone.update(p)     summit progress 0..1; the phone takes over p >= START
     Phone.cover         0..1, how much the phone fills the view (the stop dims its own UI by this)
     Phone.setOut(t)     0..1 while the shell blends away to the Range
   Data:
     - Summit + Year apps read stats.json written daily by the scoreboard Action (counts only).
       Tries the repo's raw file first, falls back to data/stats.json (a snapshot of the real board).
     - Live app asks GitHub's public API (public repos only, no token, cached 10 min per tab).
   ===================================================================== */
(function () {
  'use strict';
  const START = typeof window.PHONE_START === 'number' ? window.PHONE_START : 0;   /* stop progress where the phone begins (0: the phone is its own stop) */
  const PW = 290, PH = 610, F = 8;         /* phone size and screen inset, in phone px */
  const USER = 'AlexanderMcGreevy';
  const REMOTE = 'https://raw.githubusercontent.com/AlexanderMcGreevy/AlexanderMcGreevy/main/assets/stats.json';
  const SEED = '../data/stats.json';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dShort = iso => { if (!iso) return ''; const d = new Date(iso + 'T12:00:00'); return MON[d.getMonth()] + ' ' + d.getDate(); };
  const dMonYr = iso => { if (!iso) return ''; const d = new Date(iso + 'T12:00:00'); return MON[d.getMonth()].toUpperCase() + ' ' + d.getFullYear(); };
  function ago(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago'; if (s < 86400 * 60) return Math.round(s / 86400) + 'd ago';
    return Math.round(s / 86400 / 30) + 'mo ago';
  }

  /* ---------------- timeline (q = 0..1 across the phone part of the stop) ---------------- */
  const ICONS = [[88, 300], [202, 300], [88, 430], [202, 430]];            /* home-screen icon centres, phone px */
  const BLOCK = [0.16, 0.38, 0.60];                                         /* each app: tap, open, hold, swipe home */
  const MAP_AT = 0.82;                                                      /* the Aerial tap */
  const REST = [250, 690], BOT = [150, 660], UP = [150, 430];   /* fingertip parked below the phone / swipe start / swipe end */
  const WP = [[0, 340, 860], [0.12, 340, 790], [0.14, REST[0], REST[1]]];  /* fingertip waypoints [q, x, y] */
  const PRESS = [];                                                         /* [q0, q1] intervals where the thumb presses */
  BLOCK.forEach((a, k) => {
    const [ix, iy] = ICONS[k];
    WP.push([a + 0.04, ix + 4, iy + 14], [a + 0.062, ix + 4, iy + 14], [a + 0.10, REST[0], REST[1]],
            [a + 0.17, BOT[0], BOT[1]], [a + 0.195, UP[0], UP[1]], [a + 0.22, REST[0], REST[1]]);   /* swipe home, then park below the phone */
    PRESS.push([a + 0.04, a + 0.062]);
  });
  { const [ix, iy] = ICONS[3];
    WP.push([MAP_AT + 0.04, ix + 4, iy + 14], [MAP_AT + 0.062, ix + 4, iy + 14], [MAP_AT + 0.11, REST[0], REST[1]],
            [0.92, REST[0], REST[1]], [0.98, 340, 800]);
    PRESS.push([MAP_AT + 0.04, MAP_AT + 0.062]); }
  function thumbAt(q) {
    if (q <= WP[0][0]) return [WP[0][1], WP[0][2]];
    for (let i = 0; i < WP.length - 1; i++) {
      const a = WP[i], b = WP[i + 1];
      if (q <= b[0]) { const t = sstep(a[0], b[0], q); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
    }
    const l = WP[WP.length - 1]; return [l[1], l[2]];
  }
  function pressAt(q) {
    for (const [a, b] of PRESS) if (q >= a && q <= b) return Math.sin(Math.PI * (q - a) / (b - a));
    return 0;
  }

  /* ---------------- DOM ---------------- */
  let root, rig, thumbEls, fingerEl, tapEl, home, glare, veil, pocket, pocketBack, apps = [], curApp = -1, uiState = '';
  let data = null, live = null, liveState = 'idle', built = false;
  const state = { cover: 0, q: -1, S: 1, out: 0, last: '' };

  const GLYPH = {
    sum: '<svg viewBox="0 0 34 34"><path d="M3 28 13 9l5 9 3-5 10 15z" fill="#fff"/><path d="m13 9 2.4 4.4-2 1.2-2-2.2z" fill="#9fd8ff"/></svg>',
    year: '<svg viewBox="0 0 34 34"><path d="M2 26c4-1 5-9 9-9s4 5 8 5 5-12 9-12 4 8 4 8v12H2z" fill="#fff"/></svg>',
    live: '<svg viewBox="0 0 34 34"><path d="M2 18h7l4-10 6 20 4-10h9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    map: '<svg viewBox="0 0 34 34"><path d="M17 4 31 11 17 18 3 11z" fill="#fff"/><path d="m3 17 14 7 14-7M3 23l14 7 14-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" opacity=".85"/></svg>'
  };
  const APPS = [
    { name: 'Summit', g: 'sum', bg: 'linear-gradient(135deg,#35d07f,#127a4a)' },
    { name: 'Year', g: 'year', bg: 'linear-gradient(135deg,#ffb454,#e0553d)' },
    { name: 'Live', g: 'live', bg: 'linear-gradient(135deg,#5db6ff,#3a49d9)' },
    { name: 'Aerial', g: 'map', bg: 'linear-gradient(135deg,#9bd7c8,#3b8a9c)' }
  ];

  /* one index finger, seen from behind as it reaches up to the glass (a tapered ribbon with joints and a nail) */
  function fingerSvg() {
    return `<svg class="ph-thumb" viewBox="-90 -90 470 850" aria-hidden="true">
      <defs>
        <filter id="phBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>
        <filter id="phSoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
        <filter id="phSoft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4.5"/></filter>
        <linearGradient id="phNail" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe4dc"/><stop offset="1" stop-color="#eec0b2"/></linearGradient>
      </defs>
      <path class="th-sh" fill="#000" opacity=".4" filter="url(#phBlur)" transform="translate(10 16)"/>
      <path class="th-rim" fill="#8f5a3b"/>
      <path class="th-base" fill="#d39874"/>
      <path class="th-mid" fill="#e6b08d" filter="url(#phSoft)"/>
      <path class="th-hi" fill="#f6d6be" opacity=".8" filter="url(#phSoft2)"/>
      <path class="th-cr" fill="none" stroke="#9a5f40" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>
      <g class="th-nail">
        <path d="M-17 -12.5C-17 -15 -6 -15.5 8 -14.5C16 -14 19.5 -9 19.5 0C19.5 9 16 14 8 14.5C-6 15.5 -17 15 -17 12.5Z" fill="url(#phNail)" stroke="#c99683" stroke-width="1.5"/>
        <path d="M-16 -8Q-8.5 0 -16 8Z" fill="#fdf1ec" opacity=".95"/>
        <path d="M-2 -9q9-3 18 1" fill="none" stroke="#fff" stroke-width="2.2" opacity=".7" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  function build() {
    if (built) return; built = true;
    const clock = new Date(), hh = clock.getHours() % 12 || 12, mm = String(clock.getMinutes()).padStart(2, '0');
    const dayStr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][clock.getDay()] + ' ' + MON[clock.getMonth()] + ' ' + clock.getDate();
    root = document.createElement('div'); root.id = 'phone'; root.hidden = true;
    root.innerHTML = `
      <div class="ph-veil"></div>
      <div class="ph-pocket-back"></div>
      <div class="ph-rig">
        <div class="ph-phone"><div class="ph-screen">
          <div class="ph-island"></div>
          <div class="ph-status"><span>${hh}:${mm}</span><i>▂▄▆ ▮▮▮</i></div>
          <div class="ph-home" id="phHome">
            <div class="ph-clock"><b>${hh}:${mm}</b><span>${dayStr} · 6,288 ft</span></div>
            ${APPS.map((a, i) => `<button type="button" class="ph-ic" data-app="${i}" tabindex="-1" aria-label="Open ${a.name}" style="left:${ICONS[i][0] - F}px;top:${ICONS[i][1] - F}px"><i style="background:${a.bg}">${GLYPH[a.g]}</i>${a.name}</button>`).join('')}
          </div>
          <div class="ph-app" data-app="0" aria-hidden="true"></div>
          <div class="ph-app" data-app="1" aria-hidden="true"></div>
          <div class="ph-app" data-app="2" aria-hidden="true"></div>
          <div class="ph-app ph-map" data-app="3" aria-hidden="true">${mapSvg()}<h3>Aerial</h3><div class="ph-foot">lifting off the summit…</div></div>
          <div class="ph-tap"></div>
          <div class="ph-bar"></div>
          <button type="button" class="ph-hit" tabindex="-1" aria-label="Back to the home screen"></button>
          <div class="ph-glare"></div>
          <div class="ph-shade" data-own-wheel aria-hidden="true" inert></div>
          <button type="button" class="ph-pull" data-own-wheel tabindex="-1" aria-label="Pull down the notification shade"></button>
        </div></div>
        ${fingerSvg()}
      </div>
      <div class="ph-pocket"></div>`;
    document.body.appendChild(root);
    /* belt and braces for browsers without overflow:clip: focusing a button must never scroll the phone */
    for (const el of [root, root.querySelector('.ph-screen'), ...root.querySelectorAll('.ph-app')]) el.addEventListener('scroll', () => { el.scrollTop = 0; el.scrollLeft = 0; });
    rig = root.querySelector('.ph-rig'); veil = root.querySelector('.ph-veil');
    pocket = root.querySelector('.ph-pocket'); pocketBack = root.querySelector('.ph-pocket-back');
    home = root.querySelector('#phHome'); glare = root.querySelector('.ph-glare'); tapEl = root.querySelector('.ph-tap');
    fingerEl = root.querySelector('.ph-thumb');
    root.querySelectorAll('.ph-ic').forEach(b => b.addEventListener('click', () => openApp(+b.dataset.app)));
    root.querySelector('.ph-hit').addEventListener('click', goHome);
    setupShade();
    thumbEls = { sh: root.querySelector('.th-sh'), rim: root.querySelector('.th-rim'), base: root.querySelector('.th-base'), mid: root.querySelector('.th-mid'), hi: root.querySelector('.th-hi'), cr: root.querySelector('.th-cr'), nail: root.querySelector('.th-nail') };
    apps = [...root.querySelectorAll('.ph-app')];
    renderApps();
    window.addEventListener('resize', () => { fit(); if (state.q >= 0) apply(state.q); });
    fit();
  }

  function mapSvg() {
    return `<svg viewBox="0 0 274 594" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="phSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe9ec"/><stop offset="1" stop-color="#b7cbc9"/></linearGradient></defs>
      <rect width="274" height="594" fill="url(#phSky)"/>
      <path d="M-10 230 90 150 150 205 215 120 290 220V620H-10z" fill="#8ba49c"/>
      <path d="M-10 310 70 235 140 300 210 215 290 305V620H-10z" fill="#6f8f81"/>
      <path d="M-10 400 60 330 130 395 200 320 290 400V620H-10z" fill="#4f7a64"/>
      <path d="M40 500c40-60 60-40 90-100s50-70 90-110" fill="none" stroke="#ffe29a" stroke-width="4" stroke-dasharray="2 7" stroke-linecap="round"/>
      <circle cx="220" cy="290" r="6" fill="#ff5d8f" stroke="#fff" stroke-width="2"/>
      <rect y="440" width="274" height="160" fill="#2d5944" opacity=".35"/></svg>`;
  }

  /* ---------------- data ---------------- */
  async function getJSON(url, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('http'); return await r.json(); }
    finally { clearTimeout(t); }
  }
  const okStats = d => d && d.v === 1 && d.year && typeof d.year.total === 'number' && d.all_time && Array.isArray(d.weekly);
  async function loadStats() {
    let d = null;
    try { d = await getJSON(REMOTE, 5000); } catch (_) { d = null; }
    if (!okStats(d)) { try { d = await getJSON(SEED, 4000); } catch (_) { d = null; } }
    data = okStats(d) ? d : null;
    renderApps();
  }
  async function loadLive() {
    const KEY = 'climb-phone-live-v1';
    try { const c = JSON.parse(sessionStorage.getItem(KEY)); if (c && Date.now() - c.t < 600000) { live = c.d; liveState = 'ok'; renderApps(); return; } } catch (_) { }
    liveState = 'loading'; renderApps();
    try {
      const [u, e] = await Promise.all([
        getJSON('https://api.github.com/users/' + USER, 6000),
        getJSON('https://api.github.com/users/' + USER + '/events/public?per_page=30', 6000)]);
      live = { repos: u.public_repos, followers: u.followers, events: summarize(e) };
      liveState = 'ok';
      try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d: live })); } catch (_) { }
    } catch (_) { liveState = 'off'; }
    renderApps();
  }
  function summarize(events) {
    const short = r => String(r || '').split('/').pop();
    const out = [];
    for (const ev of events || []) {
      const p = ev.payload || {}, repo = short(ev.repo && ev.repo.name);
      let ic = '•', text = '', msg = '';
      if (ev.type === 'PushEvent') {
        const n = p.size != null ? p.size : (p.commits ? p.commits.length : 0);
        ic = '▲'; text = n ? `pushed ${n} commit${n > 1 ? 's' : ''} to ${repo}` : `pushed to ${repo}`;
        msg = p.commits && p.commits.length ? String(p.commits[p.commits.length - 1].message || '').split('\n')[0] : '';
      } else if (ev.type === 'PullRequestEvent') { ic = '⇄'; text = `${p.action === 'closed' && p.pull_request && p.pull_request.merged ? 'merged' : p.action} a PR in ${repo}`; }
      else if (ev.type === 'CreateEvent') { ic = '+'; text = `created ${p.ref_type === 'repository' ? 'repo' : p.ref_type} ${p.ref_type === 'repository' ? repo : repo}`; }
      else if (ev.type === 'IssuesEvent') { ic = '!'; text = `${p.action} an issue in ${repo}`; }
      else if (ev.type === 'WatchEvent') { ic = '★'; text = `starred ${repo}`; }
      else if (ev.type === 'ForkEvent') { ic = '⑂'; text = `forked ${repo}`; }
      else continue;
      const prev = out[out.length - 1];
      if (prev && prev.push && ev.type === 'PushEvent' && prev.repo === repo) {   /* fold runs of pushes to one repo */
        prev.n += 1; prev.text = `pushed ${prev.n}× to ${repo}`; continue;
      }
      out.push({ ic, text, msg, repo, push: ev.type === 'PushEvent', at: ev.created_at, n: 1 });
      if (out.length >= 12) break;
    }
    return out;
  }

  /* ---------------- app screens ---------------- */
  const LANG_COL = { Swift: '#F05138', HTML: '#e34c26', Python: '#4b8bbe', 'Jupyter Notebook': '#DA5B0B', Java: '#e0a030', TypeScript: '#3178c6', JavaScript: '#f1e05a', Shell: '#89e051', CSS: '#7b5cff', Kotlin: '#a97bff', Go: '#00add8' };
  const split = (a, b, c1, c2) => { const t = (a || 0) + (b || 0) || 1; return `<div class="ph-split"><i style="width:${(100 * (a || 0) / t).toFixed(1)}%;background:${c1}"></i><i style="width:${(100 * (b || 0) / t).toFixed(1)}%;background:${c2}"></i></div>`; };
  const cnt = v => fmt(v);
  const NA = '<div class="ph-foot" style="margin:auto">Couldn\'t load the numbers.<br>Try the scoreboard on my GitHub profile.</div>';

  function appSummit(d) {
    if (!d) return `<h3>Summit<small>combined</small></h3>${NA}`;
    const y = d.year, A = d.all_time, w = d.work_available && y.work != null;
    const row = (label, s) => {
      const hasW = s.work != null;
      return `<div class="ph-row"><span>${label}</span><b>${cnt(s.total)}</b>${hasW ? split(s.personal, s.work, 'var(--g)', 'var(--b)') + `<div class="pw"><u>${fmt(s.personal)} P</u> · <s>${fmt(s.work)} W</s></div>` : ''}</div>`;
    };
    return `<h3>Summit<small>${d.seed ? 'snapshot' : 'daily'}</small></h3>
      <div class="ph-k">This year · 2 accounts</div>
      <div class="ph-big">${cnt(y.total)}<em>CONTRIBUTIONS</em></div>
      ${w ? split(y.personal, y.work, 'var(--g)', 'var(--b)') + `<div class="ph-leg"><span style="color:var(--g)">${fmt(y.personal)} personal</span><span style="color:var(--b)">${fmt(y.work)} work</span></div>` : '<div class="ph-leg"><span style="color:var(--g)">personal only</span></div>'}
      <div class="ph-tiles">
        <div class="ph-tile"><b style="color:var(--y)">${cnt(d.streak.current)}<small style="display:inline;font-size:11px;color:#aab6cf"> days</small></b><span>Streak</span></div>
        <div class="ph-tile"><b style="color:var(--p)">${cnt(d.streak.best)}<small style="display:inline;font-size:11px;color:#aab6cf"> days</small></b><span>Best</span>${d.streak.best_end ? `<small>ended ${dMonYr(d.streak.best_end)}</small>` : ''}</div>
      </div>
      <div class="ph-k">All time</div>
      <div class="ph-rows">${row('Commits', A.commits)}${row('Pull requests', A.pull_requests)}${row('Code reviews', A.reviews)}</div>
      <div class="ph-tiles">
        <div class="ph-tile"><b>★ ${cnt(d.stars == null ? 0 : d.stars)}</b><span>Stars earned</span></div>
        <div class="ph-tile"><b>${d.visitors == null ? '—' : cnt(d.visitors)}</b><span>Visitors</span></div>
      </div>
      <div class="ph-foot">work account = counts only · as of ${dShort(d.as_of)}</div>`;
  }

  function ridge(d) {
    const W = 242, H = 130, n = d.weekly.length, max = Math.max(1, ...d.weekly);
    const xs = i => (i * W / (n - 1)), ys = v => H - 22 - (v / max) * (H - 54);
    const pts = d.weekly.map((v, i) => [xs(i), ys(v)]);
    const sm = d.weekly.map((_, i) => { const a = d.weekly[Math.max(0, i - 2)], b = d.weekly[Math.min(n - 1, i + 2)]; return (a + d.weekly[i] * 2 + b) / 4; }).map((v, i) => [xs(i), ys(v * .7) + 6]);
    const path = P => { let s = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`; for (let i = 0; i < P.length - 1; i++) { const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2; s += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; } return s; };
    const top = path(pts), back = path(sm);
    const pk = d.weekly.indexOf(max), [px, py] = pts[pk];
    const asof = new Date(d.as_of + 'T12:00:00'), lastSun = new Date(asof); lastSun.setDate(asof.getDate() - asof.getDay());
    let ticks = '', prev = -1;
    for (let i = 0; i < n; i++) { const dt = new Date(lastSun); dt.setDate(lastSun.getDate() - (n - 1 - i) * 7); const m = dt.getMonth(); if (m !== prev) { if (prev !== -1 && i > 1 && i < n - 2) ticks += `<text x="${xs(i).toFixed(1)}" y="${H - 5}" text-anchor="middle">${MON[m].toUpperCase()}</text>`; prev = m; } }
    return `<svg class="ph-ridge" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="phR1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4dff91" stop-opacity=".85"/><stop offset="1" stop-color="#0c3a2a" stop-opacity=".2"/></linearGradient>
        <linearGradient id="phR2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5db6ff" stop-opacity=".4"/><stop offset="1" stop-color="#0c1830" stop-opacity=".1"/></linearGradient>
        <clipPath id="phRC"><rect class="ridge-clip" x="0" y="0" width="${W}" height="${H}"/></clipPath></defs>
      <g clip-path="url(#phRC)">
        <path d="${back}L${W} ${H - 18}L0 ${H - 18}Z" fill="url(#phR2)"/>
        <path d="${top}L${W} ${H - 18}L0 ${H - 18}Z" fill="url(#phR1)"/>
        <path d="${top}" fill="none" stroke="#b9ffd5" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M${px.toFixed(1)} ${(py - 2).toFixed(1)}v-17" stroke="#ffd24d" stroke-width="1.5"/><path d="M${px.toFixed(1)} ${(py - 19).toFixed(1)}l11 4-11 4z" fill="#ffd24d"/>
      </g>
      <g fill="#7d8aa5" font-family="'Space Mono',monospace" font-size="7.5" letter-spacing=".5">${ticks}</g></svg>`;
  }

  function appYear(d) {
    if (!d) return `<h3>Year<small>ridge</small></h3>${NA}`;
    const wk = d.weekly, peak = Math.max(...wk), approx = d.weekly_approx ? '~' : '';
    const tiles = [];
    tiles.push(['Active days', `${d.active_days.pct}%`, `${d.active_days.count} days this year`]);
    tiles.push(['Per active day', fmt(d.avg_per_active_day), 'on days I show up']);
    if (d.busiest_day) tiles.push(['Busiest day', fmt(d.busiest_day.count), dShort(d.busiest_day.date)]);
    tiles.push(['Peak week', approx + fmt(d.busiest_week ? d.busiest_week.count : peak), d.busiest_week ? 'week of ' + dShort(d.busiest_week.start) : 'best of 53 weeks']);
    tiles.push(['Weeks active', `${wk.filter(v => v > 0).length}/${wk.length}`, 'with a contribution']);
    const ALL = (d.languages_all && d.languages_all.length ? d.languages_all : d.languages) || [];
    // the screen fits 16 cells; past that the last one says how many more there are
    const L = ALL.length > 16 ? ALL.slice(0, 15) : ALL;
    const more = ALL.length - L.length;
    const top = Math.max(1, ...L.map(l => l.pct));
    const pc = p => p < 1 ? '<1' : p < 10 && p % 1 ? p.toFixed(1) : Math.round(p);
    return `<h3>Year<small>${d.languages_scope === 'combined' ? 'all repos' : 'ridge'}</small></h3>
      <div class="ph-k">Last 12 months, as a ridgeline</div>
      ${ridge(d)}
      <div class="ph-tiles">${tiles.slice(0, 4).map(t => `<div class="ph-tile"><b>${t[1]}</b><span>${t[0]}</span><small>${t[2]}</small></div>`).join('')}</div>
      <div class="ph-k">Languages · ${d.languages_scope === 'combined' ? 'all repos' : 'public repos'}</div>
      <div class="ph-lang${L.length > 5 ? ' many' : ''}">${L.map(l => `<div><span>${esc(l.name.replace('Jupyter Notebook', 'Jupyter'))}</span><em>${pc(l.pct)}%</em><i><b class="lb" style="width:${Math.max(4, 100 * l.pct / top).toFixed(1)}%;background:${LANG_COL[l.name] || '#8a96b0'}"></b></i></div>`).join('')}${more ? `<div><span>+${more} more</span><em>${ALL[15].pct < 1 ? '' : '≤'}${pc(ALL[15].pct)}%</em></div>` : ''}</div>
      <div class="ph-foot">${d.seed ? 'snapshot' : 'updated daily'} · as of ${dShort(d.as_of)}</div>`;
  }

  function appLive() {
    const head = `<h3>Live<small>${USER.toLowerCase()}</small></h3>`;
    if (liveState === 'loading' || liveState === 'idle') return head + `<div class="ph-live">CONNECTING</div><div class="ph-skel" style="height:62px"></div><div class="ph-skel"></div><div class="ph-skel"></div><div class="ph-skel"></div>`;
    if (liveState === 'off' || !live) return head + `<div class="ph-live off">OFFLINE</div><div class="ph-foot" style="margin:auto 0">GitHub's public API didn't answer from here.<br>The Summit and Year apps still show the daily board.</div>`;
    const lastPush = live.events.find(e => e.push);
    return head + `<div class="ph-live">LIVE · GITHUB API</div>
      <div class="ph-tiles"><div class="ph-tile"><b>${cnt(live.repos)}</b><span>Public repos</span></div><div class="ph-tile"><b>${cnt(live.followers)}</b><span>Followers</span></div></div>
      ${lastPush ? `<div class="ph-last"><span>Last push · ${ago(lastPush.at)}</span><b>${esc(lastPush.repo)}</b>${lastPush.msg ? `<p>${esc(lastPush.msg)}</p>` : ''}</div>` : ''}
      <div class="ph-k">Recent public activity</div>
      <ul class="ph-feed">${live.events.slice(0, 6).map(e => `<li><i>${esc(e.ic)}</i><span>${esc(e.text)}</span><em>${ago(e.at)}</em></li>`).join('')}</ul>
      <div class="ph-foot">fetched just now · work activity never appears here</div>`;
  }

  function renderApps() {
    if (!built) return;
    const fills = [appSummit(data), appYear(data), appLive()];
    fills.forEach((h, i) => { apps[i].innerHTML = h; });
    renderShade();
    srUpdate();
    state.last = ''; if (state.q >= 0) apply(state.q);
  }
  function srUpdate() {
    let sr = document.getElementById('phoneSr');
    if (!sr) { sr = document.createElement('section'); sr.id = 'phoneSr'; sr.className = 'sr'; sr.setAttribute('aria-label', 'GitHub stats shown on the phone'); document.body.appendChild(sr); }
    if (!data) { sr.textContent = ''; return; }
    const y = data.year, A = data.all_time;
    sr.textContent = `GitHub, both accounts combined: ${fmt(y.total)} contributions in the last 12 months. Current streak ${data.streak.current} days, best ${data.streak.best}. All time: ${fmt(A.commits.total)} commits, ${fmt(A.pull_requests.total)} pull requests, ${fmt(A.reviews.total)} code reviews.${data.stars != null ? ' ' + data.stars + ' stars earned.' : ''} Work activity is counts only.`;
  }

  /* ---------------- layout + per-frame apply ---------------- */
  function fit() {
    const vw = innerWidth, vh = innerHeight;
    state.S = Math.min(vh * 0.84 / PH, (vw - 20) / (PW + 40));
  }
  /* a tapered ribbon along points P (widths W), offset sideways by shift*W, with a round tip */
  function ribbon(P, W, shift) {
    const n = P.length, Ls = [], Rs = []; let tx = 0, ty = 0, nx = 0, ny = 0, cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      tx = b[0] - a[0]; ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; nx = -ty; ny = tx;
      cx = P[i][0] + nx * shift * W[i]; cy = P[i][1] + ny * shift * W[i];
      Ls.push([cx + nx * W[i] / 2, cy + ny * W[i] / 2]); Rs.push([cx - nx * W[i] / 2, cy - ny * W[i] / 2]);
    }
    const r = W[n - 1] / 2, cap = [];
    for (let k = 1; k < 9; k++) { const g = k / 9 * Math.PI; cap.push([cx + nx * r * Math.cos(g) + tx * r * Math.sin(g), cy + ny * r * Math.cos(g) + ty * r * Math.sin(g)]); }
    const pts = Ls.concat(cap, Rs.reverse());
    return 'M' + pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + 'Z';
  }
  function setThumb(x, y, press) {
    const B = [330, 900], N = 32;
    const dx = x - B[0], dy = y - B[1], Ld = Math.hypot(dx, dy) || 1;
    const bend = 0.05 * Ld, cqx = (B[0] + x) / 2 + (-dy / Ld) * bend, cqy = (B[1] + y) / 2 + (dx / Ld) * bend;
    const P = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t; P.push([u * u * B[0] + 2 * u * t * cqx + t * t * x, u * u * B[1] + 2 * u * t * cqy + t * t * y]); }
    const S = new Array(N + 1); S[N] = 0;                       /* arclength measured from the tip */
    for (let i = N - 1; i >= 0; i--) S[i] = S[i + 1] + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    const g = (s, c, w) => Math.exp(-(((s - c) / w) ** 2));
    /* fingertip pad -> distal joint -> middle phalanx -> knuckle -> proximal phalanx */
    const W = S.map(s => (41 + 3 * sstep(30, 120, s) + 11 * sstep(130, 420, s) + 3.5 * g(s, 92, 13) + 5 * g(s, 205, 22)) * (1 + press * 0.05 * (1 - sstep(0, 90, s))));
    const at = s => { for (let i = N; i > 0; i--) if (S[i - 1] >= s) { const t = (s - S[i]) / ((S[i - 1] - S[i]) || 1); return [lerp(P[i][0], P[i - 1][0], t), lerp(P[i][1], P[i - 1][1], t), i]; } return [P[0][0], P[0][1], 0]; };
    const rim = ribbon(P, W.map(w => w + 4.5), 0);
    thumbEls.sh.setAttribute('d', rim); thumbEls.rim.setAttribute('d', rim);
    thumbEls.base.setAttribute('d', ribbon(P, W, 0));
    thumbEls.mid.setAttribute('d', ribbon(P, W.map(w => w * 0.8), 0.06));
    thumbEls.hi.setAttribute('d', ribbon(P, W.map(w => w * 0.26), 0.2));
    /* wrinkles over the two joints */
    let cr = '';
    for (const [sj, offs] of [[92, [-6, 0, 6]], [205, [-9, -3, 3, 9]]]) for (const off of offs) {
      const [cx, cy, i] = at(sj + off), a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const hw = W[i] * (sj > 150 ? 0.32 : 0.27), nx = -ty, ny = tx;
      cr += `M${(cx - nx * hw).toFixed(1)} ${(cy - ny * hw).toFixed(1)}Q${(cx + tx * 4).toFixed(1)} ${(cy + ty * 4).toFixed(1)} ${(cx + nx * hw).toFixed(1)} ${(cy + ny * hw).toFixed(1)}`;
    }
    thumbEls.cr.setAttribute('d', cr);
    const [nxp, nyp, ni] = at(8), a0 = P[Math.max(0, ni - 1)], b0 = P[Math.min(N, ni + 1)];
    const ang = Math.atan2(b0[1] - a0[1], b0[0] - a0[0]) * 180 / Math.PI;
    thumbEls.nail.setAttribute('transform', `translate(${nxp.toFixed(1)} ${nyp.toFixed(1)}) rotate(${ang.toFixed(1)})`);
  }
  /* the fingertip eases toward wherever the timeline says it should be, so jumps (a click) glide instead of cutting */
  const fin = { x: 0, y: 0, tx: 0, ty: 0, press: 0, raf: 0, t: 0, init: false };
  function fingerTick(now) {
    const dt = Math.min(0.05, (now - fin.t) / 1000 || 0.016); fin.t = now;
    const k = 1 - Math.exp(-dt / 0.055);
    fin.x += (fin.tx - fin.x) * k; fin.y += (fin.ty - fin.y) * k;
    const near = Math.hypot(fin.tx - fin.x, fin.ty - fin.y) < 0.4;
    if (near) { fin.x = fin.tx; fin.y = fin.ty; }
    setThumb(fin.x, fin.y, fin.press);
    fin.raf = near ? 0 : requestAnimationFrame(fingerTick);
  }
  function fingerTo(x, y, press) {
    fin.tx = x; fin.ty = y; fin.press = press;
    if (!fin.init || RM) { fin.init = true; fin.x = x; fin.y = y; setThumb(x, y, press); return; }
    if (!fin.raf) { fin.t = performance.now(); fin.raf = requestAnimationFrame(fingerTick); }
  }
  function apply(q) {
    const S = state.S, vh = innerHeight;
    const rise = sstep(0, 0.12, q), close = sstep(0.12, 0.2, q), drop = sstep(0.92, 1, q);
    const cover = rise * (1 - drop);
    state.cover = cover;
    /* a custom property on :root restyles the whole document, so write it only when it changes (it sits at 1 for most of
       the timeline) */
    const cv = cover.toFixed(3); if (cv !== state.coverS) { state.coverS = cv; document.documentElement.style.setProperty('--phone-cover', cv); }
    const sc = S * lerp(0.74, 1, close) * lerp(1, 0.8, drop);
    const ty0 = vh / 2 - 235 + PH * S * 0.74 / 2;                /* start: just the top of the phone peeks above the pocket */
    const ty = (1 - rise) * ty0 + drop * vh * 0.95;
    const rz = (1 - rise) * -9 + drop * 10, rx = (1 - rise) * 22;
    rig.style.transform = `translate(0px,${ty.toFixed(1)}px) perspective(1500px) rotateX(${rx.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg) scale(${sc.toFixed(4)})`;
    veil.style.opacity = (cover * (1 - state.out)).toFixed(3);
    const pk = sstep(0.06, 0.15, q);
    pocket.style.transform = pocketBack.style.transform = `translateY(${(pk * 300).toFixed(1)}px)`;
    pocket.style.opacity = pocketBack.style.opacity = (1 - state.out).toFixed(2);
    rig.style.opacity = (1 - clamp(state.out * 2.2)).toFixed(3);
    glare.style.transform = `translateX(${((q - 0.3) * -170).toFixed(1)}px)`;

    /* thumb + tap ripple */
    const [tx, ty2] = thumbAt(q), press = pressAt(q);
    fingerTo(tx, ty2, press);
    fingerEl.style.opacity = sstep(0.08, 0.12, q).toFixed(2);
    tapEl.style.opacity = (press * 0.9).toFixed(2);
    tapEl.style.transform = `translate(${(tx - F).toFixed(1)}px,${(ty2 - F).toFixed(1)}px) scale(${(0.5 + press * 0.9).toFixed(2)})`;
    tapEl.style.left = '0'; tapEl.style.top = '0';

    /* apps: open from the icon, hold, close with a swipe */
    let anyOpen = 0;
    const openOf = [];
    BLOCK.forEach((a, k) => { openOf[k] = sstep(a + 0.05, a + 0.09, q) * (1 - sstep(a + 0.19, a + 0.22, q)) });
    openOf[3] = sstep(MAP_AT + 0.05, MAP_AT + 0.09, q);
    openOf.forEach((o, k) => {
      anyOpen = Math.max(anyOpen, o);
      const el = apps[k], ic = ICONS[k];
      el.style.visibility = o > 0.001 ? 'visible' : 'hidden';
      el.style.opacity = clamp(o * 2.4).toFixed(3);
      el.style.transformOrigin = `${ic[0] - F}px ${ic[1] - F}px`;
      el.style.transform = `scale(${lerp(0.2, 1, o).toFixed(4)})`;
      el.style.borderRadius = `${lerp(30, 0, o).toFixed(1)}px`;
    });
    curApp = -1; openOf.forEach((o, k) => { if (o > 0.5) curApp = k; });
    const ui = (anyOpen < 0.05 && cover > 0.9 && state.out === 0 ? 'i' : '') + (curApp >= 0 && curApp < 3 && state.out === 0 ? 'h' : '') + (cover > 0.9 && state.out === 0 ? 'p' : '');
    if (ui !== uiState) {
      uiState = ui;
      root.classList.toggle('can-icons', ui.includes('i')); root.classList.toggle('can-home', ui.includes('h'));
      root.querySelectorAll('.ph-ic').forEach(b => { b.tabIndex = ui.includes('i') ? 0 : -1; });
      root.querySelector('.ph-hit').tabIndex = ui.includes('h') ? 0 : -1;
      root.classList.toggle('can-pull', ui.includes('p')); pull.tabIndex = ui.includes('p') ? 0 : -1;
      if (ui.includes('i')) armHint();
    }
    if (shadeV > 0 && !drag && Math.abs(q - shadeQ) > 0.02) shadeTo(0);   /* scrolling puts the shade away */
    home.style.transform = `scale(${(1 - anyOpen * 0.1).toFixed(3)})`;
    home.style.filter = anyOpen > 0.01 ? `blur(${(anyOpen * 5).toFixed(1)}px) brightness(${(1 - anyOpen * 0.3).toFixed(2)})` : '';

    /* hide the whole thing when it is not on screen; tell the stop its dim amount */
    const vis = q >= 0 && !(drop >= 1) && state.out < 1;
    root.hidden = !vis;
    document.body.classList.toggle('phone-on', cover > 0.02);
    window.Phone.cover = cover;
  }
  /* ---------------- the secret: pull the top of the screen down ----------------
     An iPhone-style shade with the control tiles and a few notifications. Opening it earns this stop's patch. */
  let shade, pull, shadeV = 0, shadeQ = 0, drag = null, found = false, hinted = false, hintT = 0;
  const SH = {
    air: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
    wifi: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1.5" fill="currentColor"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>',
    torch: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 2h8l-1.5 6h-5zM9.5 9.5h5V12l-1 1v9h-3v-9l-1-1z"/></svg>'
  };
  const tile = (k, label, on) => `<div class="sh-tl"><button type="button" class="sh-tile" data-k="${k}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${label}">${SH[k]}</button><em>${label}</em></div>`;
  const note = (bg, glyph, app, when, title, body, extra) => `<div class="sh-n"><i style="background:${bg}">${glyph}</i><div><span>${esc(app)} · ${esc(when)}</span><b>${esc(title)}</b>${body ? `<p>${esc(body)}</p>` : ''}${extra || ''}</div></div>`;
  function shadeHtml() {
    const C = window.CONTENT || {}, P = C.phone || {}, notes = P.notes || [];
    const now = new Date(), hh = now.getHours() % 12 || 12, mm = String(now.getMinutes()).padStart(2, '0');
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()] + ' ' + MON[now.getMonth()] + ' ' + now.getDate();
    const list = [];
    if (data) list.push(note('linear-gradient(135deg,#35d07f,#127a4a)', GLYPH.sum, 'GitHub', 'now', `${fmt(data.year.total)} contributions`, `this year · ${fmt(data.all_time.commits.total)} commits all time`));
    if (notes[1]) list.push(note('linear-gradient(135deg,#ffb454,#e0553d)', GLYPH.year, notes[1].app, notes[1].when, (C.person && C.person.hackathons) || notes[1].title || '', notes[1].body));
    if (notes[0]) list.push(note('linear-gradient(135deg,#9bd7c8,#3b8a9c)', GLYPH.map, notes[0].app, notes[0].when, notes[0].title, notes[0].body));
    list.push(note('linear-gradient(135deg,#5db6ff,#3a49d9)', GLYPH.live, 'Open to work', 'now', P.openTitle || 'Open to work', (C.summit && C.summit.lookingFor) || '', `<button type="button" class="sh-cta">${esc(P.openButton || 'Say hi →')}</button>`));
    return `<div class="sh-time"><b>${hh}:${mm}</b><span>${day}</span></div>
      <div class="sh-cc">${tile('air', 'Airplane', false)}${tile('wifi', 'Wi-Fi', true)}${tile('moon', 'Focus', false)}${tile('torch', 'Torch', false)}</div>
      <div class="sh-list">${list.join('')}</div>
      <button type="button" class="sh-grab" aria-label="Close the notification shade"></button>`;
  }
  function renderShade() { if (shade) shade.innerHTML = shadeHtml(); }
  function shadeSet(v) {
    shadeV = clamp(v);
    shade.style.transform = `translateY(${((shadeV - 1) * 100).toFixed(2)}%)`;
    shade.style.visibility = shadeV > 0.002 ? 'visible' : 'hidden';
    const open = shadeV > 0.5;
    shade.inert = !open; shade.setAttribute('aria-hidden', open ? 'false' : 'true');
    root.classList.toggle('shade-open', open);
    if (shadeV > 0.9 && !found) discover();
  }
  function shadeTo(v) { shade.style.transition = RM ? 'none' : 'transform .3s cubic-bezier(.2,.8,.2,1)'; shadeSet(v); }
  function discover() { found = true; if (window.Climb && Climb.patch) Climb.patch('phone'); }
  function clearHint() { clearTimeout(hintT); hinted = true; }
  /* a quiet nudge, once: after the home screen has sat there a moment, the shade peeks down and goes back */
  function armHint() {
    if (hinted || found || RM || hintT) return;
    hintT = setTimeout(() => {
      hintT = 0; if (hinted || found || shadeV > 0 || drag || !uiState.includes('i')) return;
      hinted = true; shade.style.transition = 'transform .4s ease'; shadeSet(0.06);
      setTimeout(() => { if (!drag && shadeV < 0.2) shadeTo(0); }, 650);
    }, 3200);
  }
  function sayHi() {
    shadeTo(0);
    const go = () => { if (window.Climb) Climb.goto('range', 'contact'); };
    if (window.Climb && Climb.awaitStop) Climb.awaitStop('range', go); else go();
  }
  function setupShade() {
    shade = root.querySelector('.ph-shade'); pull = root.querySelector('.ph-pull');
    const down = e => {
      if (e.button > 0 || (e.currentTarget === shade && e.target.closest('button'))) return;
      clearHint(); shadeQ = state.q;
      drag = { y: e.clientY, v: shadeV, moved: false, el: e.currentTarget };
      shade.style.transition = 'none';
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { }
    };
    const move = e => {
      if (!drag) return; const dy = e.clientY - drag.y; if (Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) shadeSet(drag.v + dy / ((shade.getBoundingClientRect().height || 1) * 0.9));
    };
    const up = () => {
      if (!drag) return; const d = drag; drag = null;
      if (!d.moved) { if (d.el === pull) { shadeQ = state.q; shadeTo(shadeV > 0.5 ? 0 : 1); } return; }
      shadeTo(shadeV > (d.v < 0.5 ? 0.3 : 0.7) ? 1 : 0);
    };
    for (const el of [pull, shade]) { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
    shade.addEventListener('click', e => {
      const t = e.target.closest('.sh-tile');
      if (t) { const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', on); t.classList.toggle('on', on);
        if (t.dataset.k === 'torch') root.querySelector('.ph-screen').classList.toggle('torch', on);
        if (t.dataset.k === 'air') root.querySelector('.ph-status i').textContent = on ? '✈' : '▂▄▆ ▮▮▮'; return; }
      if (e.target.closest('.sh-cta')) { sayHi(); return; }
      if (e.target.closest('.sh-grab')) shadeTo(0);
    });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && shadeV > 0.5) { shadeTo(0); pull.focus(); } });
    shadeSet(0);
  }

  /* ---------------- clicking: jump straight to an app, or back home ---------------- */
  const P_OF = q => START + (1 - START) * q;
  const HOME_Q = [0.15, 0.38, 0.60, 0.82];       /* home screen with the fingertip parked, before app 0 / 1 / 2 / Aerial */
  const APP_Q = [0.29, 0.51, 0.73];              /* each app fully open */
  const ANCHORS = { 'ph-aerial': P_OF(0.95) };
  HOME_Q.forEach((q, i) => { ANCHORS['ph-home' + i] = P_OF(q); });
  APP_Q.forEach((q, i) => { ANCHORS['ph-app' + i] = P_OF(q); });
  let anim = null;
  function runAnim(from, to, dur, done) {
    anim = { from, to, t0: performance.now(), dur: RM ? 1 : dur, done };
    requestAnimationFrame(animStep);
  }
  function animStep(now) {
    if (!anim) return;
    const t = clamp((now - anim.t0) / anim.dur), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    state.q = lerp(anim.from, anim.to, e); apply(state.q);
    if (t < 1) { requestAnimationFrame(animStep); return; }
    const d = anim.done; anim = null; if (d) { try { d(); } catch (e) { console.error(e); anim = null; } }
  }
  const jump = name => { if (!window.Climb) return; if (Climb.jump) Climb.jump(name); else if (Climb.embedded) Climb.goto('summit', name); };   /* older cached bridge.js: smooth goto */
  function openApp(k) {
    if (anim || !built || state.q < 0 || !uiState.includes('i')) return;
    if (k === 3) {                                  /* Aerial: tap, then let the climb lift off to the Range */
      /* open the Aerial app, hold there until the Range has finished building (so the lift-off never lands on a blank, half-built
         scene), then drop the phone and let the shell's pull-back carry us up */
      runAnim(MAP_AT, 0.89, 650, () => {
        anim = { hold: true };                         /* freeze scroll updates while we wait */
        const go = () => runAnim(0.89, 0.95, 380, () => { jump('ph-aerial'); setTimeout(() => { if (window.Climb) Climb.goto('range'); }, 80); });
        if (window.Climb && Climb.awaitStop) Climb.awaitStop('range', go); else go();
      });
      return;
    }
    runAnim(BLOCK[k], APP_Q[k], 520, () => jump('ph-app' + k));
  }
  function goHome() {
    if (anim || !built || curApp < 0 || curApp > 2) return;
    const k = curApp;
    runAnim(state.q, HOME_Q[k + 1], 460, () => jump('ph-home' + (k + 1)));
  }

  window.Phone = {
    cover: 0, START, anchors: ANCHORS,
    update(p) {
      if (anim) return;                               /* a click is animating; the scroll catches up when it ends */
      const q = (p - START) / (1 - START);
      if (q < 0) { if (state.q >= 0 && root) { root.hidden = true; document.body.classList.remove('phone-on'); } state.q = q; fin.init = false; this.cover = 0; return; }
      if (!built) { build(); loadStats(); loadLive(); if (window.Climb && Climb.preload) Climb.preload('range'); }
      state.q = q; apply(q);
    },
    setOut(t) { state.out = t || 0; if (built && state.q >= 0) apply(state.q); }
  };
})();
