/* hack-map.js: the main page's Hackathons section, a map of the Northeast drawn in dots on the site's grid.
   Data: CONTENT.hackathons (content.js) for the pins, data/hack-map.js (made by scripts/hack-map.js) for the land.
   No map library: the land is one path of round dots, the pins are the same Mercator formula d3 would use.

   HackMap.mount(el, { items, projects }) fills el with the map on the left and a list on the right.
   - click a pin or a row to see what I built; the pin and the row stay in step
   - a hackathon with a card in Projects links to it (and clears the project filter first, so the card is showing)
   - the arrow keys move along the list; every pin is also a real button for keyboard and screen readers */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pos = (M, lon, lat) => [M.tx + M.k * lon * Math.PI / 180, M.ty - M.k * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];

  function mount(el, opts) {
    const M = window.HACK_MAP, items = (opts && opts.items) || [];
    if (!M || !items.length) { el.hidden = true; if (el.parentElement) el.parentElement.hidden = true; return; }
    const xy = items.map(h => pos(M, h.lon, h.lat));

    /* land dots, and a second brighter set close to a pin */
    let far = '', near = '';
    M.rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) {
      if (r[i] !== '1') continue;
      const x = M.off + i * M.step, y = M.off + j * M.step;
      const d = 'M' + x + ' ' + y + 'h0';
      if (xy.some(p => Math.hypot(p[0] - x, p[1] - y) < 46)) near += d; else far += d;
    } });

    /* pins that land within a few pixels of each other (three Cambridge-area weekends) form a cluster: they fan out a little so each
       can be clicked, and the cluster gets one label */
    const group = items.map((_, i) => i);
    const root = i => group[i] === i ? i : (group[i] = root(group[i]));
    items.forEach((_, i) => items.forEach((__, j) => { if (j < i && Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) < 16) group[root(i)] = root(j); }));
    const members = {}; items.forEach((_, i) => { (members[root(i)] = members[root(i)] || []).push(i); });
    const pins = items.map((h, i) => {
      const ms = members[root(i)], n = ms.length, m = ms.indexOf(i), first = m === 0;
      const ang = -Math.PI / 2 + m * 2 * Math.PI / n, off = n > 1 ? 8 : 0;
      const cities = [...new Set(ms.map(k => items[k].city))];
      const c = [xy[ms[0]][0], xy[ms[0]][1]];
      return { h, i, first, p: [c[0] + Math.cos(ang) * off, c[1] + Math.sin(ang) * off], c, label: cities.join(' / ') + (n > 1 ? ' ×' + n : ''), short: cities[cities.length - 1] + (n > 1 ? ' ×' + n : '') };
    });
    const heads = pins.filter(q => q.first);
    const svg = '<svg viewBox="0 0 ' + M.w + ' ' + M.h + '" role="img" aria-label="Map of the hackathons I have been to">' +
      '<path class="hm-far" d="' + far + '"/><path class="hm-near" d="' + near + '"/>' +
      pins.map(q => {
        const h = q.h;
        /* a wide invisible ring makes a lone pin easy to tap (fanned-out cluster pins keep theirs small so they don't cover each other) */
        /* labels sit above the pin, towards the middle of the map; one that would run into a pin to its left goes below instead */
        const anchor = q.c[0] > M.w * .55 ? 'end' : 'start', dx = anchor === 'end' ? -16 : 16;
        const crowd = heads.some(o => o !== q && o.c[0] < q.c[0] && q.c[0] - o.c[0] < 150 && Math.abs(o.c[1] - q.c[1]) < 34);
        return '<g class="hm-pin ' + esc(h.place || 'built') + '" data-i="' + q.i + '" transform="translate(' + q.p[0].toFixed(1) + ' ' + q.p[1].toFixed(1) + ')" tabindex="0" role="button" aria-label="' + esc(h.title + ', ' + h.event) + '">' +
          '<circle class="hit" r="' + (members[root(q.i)].length > 1 ? 9 : 30) + '"/><circle class="r" r="6"/><circle class="c" r="' + (h.place ? 7 : 5) + '"/>' +
          (q.first ? '<text x="' + dx + '" y="' + (crowd ? 26 : -10) + '" text-anchor="' + anchor + '">' + (q.short === q.label ? esc(q.label) : '<tspan class="lf">' + esc(q.label) + '</tspan><tspan class="ls">' + esc(q.short) + '</tspan>') + '</text>' : '') + '</g>';
      }).join('') + '</svg>';

    const row = (h, i) => '<button type="button" class="hm-row" data-i="' + i + '" aria-pressed="false">' +
      '<img src="' + esc(h.logo) + '" alt="" width="44" height="44" loading="lazy" decoding="async">' +
      '<span><b>' + esc(h.title) + '</b><small>' + esc(h.event) + ' · ' + esc(h.when) + '</small></span>' +
      (h.award ? '<span class="hm-res ' + esc(h.place) + '">' + esc(h.award) + '</span>' : '') + '</button>';

    const projects = new Map(opts.projects.map(p => [p.id, p]));
    const preview = (h, project) => {
      const shots = project?.shots || (project?.shot ? [project.shot] : []);
      const images = shots.filter(s => s.kind !== 'logo' && window.PROJECT_THUMBS?.[s.src]);
      const selected = images[0]?.kind === 'phone' ? images.filter(s => s.kind === 'phone').slice(0, 2) : images.slice(0, 1);
      if (!selected.length) return '<img alt="" src="' + esc(h.logo) + '">';
      return selected.map(s => '<img loading="lazy" decoding="async" src="' + esc(window.PROJECT_THUMBS[s.src]) + '" alt="' + esc(s.alt) + '">').join('');
    };
    el.innerHTML = '<div class="hm-main"><div class="hm-map">' + svg + '</div><div class="hm-det" aria-live="polite"></div></div>' +
      '<div class="hm-list">' + items.map((h, i) => row(h, i)).reverse().join('') + '</div>';

    const det = el.querySelector('.hm-det'), rows = [...el.querySelectorAll('.hm-row')], pinEls = [...el.querySelectorAll('.hm-pin')];
    let cur = -1;
    function select(i, reveal) {
      cur = i; const h = items[i];
      rows.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
      pinEls.forEach(g => g.classList.toggle('sel', +g.dataset.i === i));
      const project = projects.get(h.proj);
      det.innerHTML = '<div class="hm-shot">' + preview(h, project) + '</div><div><h3>' + esc(h.title) + '</h3><div class="hm-m">' + esc(h.event) + ' · ' + esc(h.city) + ', ' + esc(h.st) + ' · ' + esc(h.when) + '</div>' +
        (h.award ? '<div class="hm-aw">★ ' + esc(h.award) + (h.track ? ' · ' + esc(h.track) : '') + '</div>' : '') +
        '<p>' + esc(h.one) + '</p>' + ((h.stack || []).length ? '<div class="chips">' + h.stack.map(s => '<span>' + esc(s) + '</span>').join('') + '</div>' : '') +
        (project ? '<div class="lk"><a href="#p-' + esc(h.proj) + '" data-proj="' + esc(h.proj) + '">See the project →</a></div>' : '') + '</div>';
      if (reveal) {
        const bounds = det.getBoundingClientRect();
        if (bounds.top < 75 || bounds.bottom > innerHeight) det.scrollIntoView({block: 'center'});
      }
    }
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-proj]');
      if (a) { const all = document.querySelector('[data-f="all"]'); if (all && all.getAttribute('aria-pressed') !== 'true') all.click(); return; }
      const t = e.target.closest('[data-i]'); if (t) select(+t.dataset.i, true);
    });
    el.addEventListener('keydown', e => {
      const g = e.target.closest('.hm-pin');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(+g.dataset.i, true); return; }
      const r = e.target.closest('.hm-row');
      if (r && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault(); const at = rows.indexOf(r), nx = rows[at + (e.key === 'ArrowDown' ? 1 : -1)]; if (nx) { select(+nx.dataset.i); nx.focus(); }
      }
    });
    /* start on the newest win, or the newest one */
    const win = items.map((h, i) => [h, i]).filter(([h]) => h.place === 'win').pop();
    select(win ? win[1] : items.length - 1);
    /* the pins' pings are SVG animations, which run on the main thread: pause them while the map is off screen */
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { el.classList.toggle('hm-off', !es[es.length - 1].isIntersecting); }).observe(el);
  }

  window.HackMap = { mount };
})();
