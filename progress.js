// Store only a return destination on this device. Normal entry always starts fresh.
(() => {
  const key = 'portfolio.progress.v1.';
  const destinations = {
    climb: ['climb.html', /^#(journey|gear|trail|hut|summit|phone|range)$/],
    sigil: ['magic/sigil.html', /^#[a-z0-9_-]+$/i],
    blockhead: ['bust.html', /^#arcade(-[a-z]+)?$/]
  };
  window.saveStop = (id, hash) => {
    if (!destinations[id][1].test(hash)) return;
    try { localStorage.setItem(key + id, hash); } catch {}
  };
  function show() {
    const list = document.getElementById('xplist');
    if (!list) return;
    const nav = document.createElement('nav');
    nav.id = 'continue-play';
    nav.setAttribute('aria-label','Continue exploring');
    for (const [id, [path, valid]] of Object.entries(destinations)) {
      let hash;
      try { hash = localStorage.getItem(key + id); } catch { return; }
      if (!hash || !valid.test(hash)) continue;
      const title = window.CONTENT.experiences.find(x => x.id === id && !x.soon)?.title;
      if (!title) continue;
      const a = document.createElement('a');
      a.className = 'btn'; a.href = path + hash;
      a.textContent = 'Resume ' + title + (id === 'blockhead' ? ' arcade' : ' · ' + hash.slice(1));
      nav.append(a);
    }
    document.getElementById(nav.id)?.remove();
    if (nav.childElementCount) list.before(nav);
  }
  addEventListener('pageshow', show);
  addEventListener('storage', show);
})();
