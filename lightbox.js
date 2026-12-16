/* lightbox.js: full-screen image viewer shared by index.html and the trail stop.
   Lightbox.open(items, index, { title, opener })
     items: [{ src, alt, kind: 'phone'|'browser'|'logo' }] with src already resolved for the page
   Arrows / swipe / ← → keys flip, thumbnails jump, Esc / ✕ / clicking the dark area close. */
(function () {
  const css = `
.lbx{border:0;padding:0;margin:0;background:transparent;width:100vw;height:100vh;height:100dvh;max-width:100vw;max-height:100vh;max-height:100dvh;color:#fff;overflow:hidden;
  --top:calc(12px + var(--nav-h,0px));font-family:Inter,system-ui,-apple-system,sans-serif}
.lbx::backdrop{background:rgba(8,10,9,.94);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
html.lbx-open{overflow:hidden}
.lbx-in{position:absolute;inset:0;display:flex;flex-direction:column}
.lbx-top{display:flex;align-items:center;gap:14px;padding:var(--top) 16px 8px 20px;flex:none}
.lbx-t{font:600 14px/1.2 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lbx-n{font:500 12px/1 'IBM Plex Mono',ui-monospace,monospace;color:#9aa39c;letter-spacing:.08em;white-space:nowrap}
.lbx-x{margin-left:auto;flex:none;width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.06);color:#fff;font-size:17px;cursor:pointer}
.lbx-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:6px 76px;touch-action:none;overflow:hidden;user-select:none;-webkit-user-select:none}
.lbx-fig{margin:0;display:flex;flex-direction:column;align-items:center;gap:12px;max-width:100%;max-height:100%;min-height:0}
.lbx-img{display:block;max-width:100%;max-height:calc(100vh - 230px - var(--nav-h,0px));max-height:calc(100dvh - 230px - var(--nav-h,0px));width:auto;height:auto;object-fit:contain;border-radius:14px;background:#0b0d0f;box-shadow:0 20px 60px rgba(0,0,0,.5);transition:opacity .18s;-webkit-user-drag:none}
.lbx-img.logo{width:min(420px,60vh,80vw);aspect-ratio:1;object-fit:cover;border-radius:22%}
.lbx-img.fade{opacity:0}
.lbx-retry{border:1px solid #7cf29a;border-radius:24px;background:#13271b;color:#fff;padding:14px;cursor:pointer}
.lbx-fig{overflow:hidden}
.lbx-img{transition:opacity .16s,transform .16s ease-out}
.lbx-img.dragging{transition:none}
.lbx-nav{z-index:2}
@media(prefers-reduced-motion:reduce){.lbx .lbx-img{transition:none}}
.lbx-cap{font-size:13.5px;line-height:1.45;color:#cfd3cf;text-align:center;max-width:560px;min-height:1.45em}
.lbx-nav{position:absolute;top:50%;width:52px;height:52px;margin-top:-26px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:#fff;font-size:28px;line-height:1;cursor:pointer;display:grid;place-items:center;padding:0 0 3px}
.lbx-prev{left:14px}.lbx-next{right:14px}
.lbx-x:hover,.lbx-nav:hover{background:rgba(255,255,255,.18)}
.lbx button:focus-visible{outline:3px solid #9fd0a8;outline-offset:2px}
.lbx-thumbs{flex:none;display:flex;gap:8px;justify-content:safe center;overflow-x:auto;padding:10px 16px 18px;scrollbar-width:none}
.lbx-thumbs::-webkit-scrollbar{display:none}
.lbx-th{flex:none;width:50px;height:50px;padding:0;border-radius:9px;overflow:hidden;border:2px solid rgba(255,255,255,.18);background:#0b0d0f;cursor:pointer;opacity:.55;transition:opacity .15s,border-color .15s}
.lbx-th img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
.lbx-th.lg img{object-position:center}
.lbx-th:hover,.lbx-th[aria-current=true]{opacity:1;border-color:#9fd0a8}
.lbx.one .lbx-nav,.lbx.one .lbx-thumbs,.lbx.one .lbx-n{display:none}
@media(max-width:700px){
  .lbx-stage{padding:4px 12px}
  .lbx-nav{top:auto;bottom:4px;margin:0;width:44px;height:44px;font-size:24px;background:rgba(0,0,0,.55)}
  .lbx-prev{left:12px}.lbx-next{right:12px}
  .lbx-img{max-height:calc(100vh - 250px - var(--nav-h,0px));max-height:calc(100dvh - 250px - var(--nav-h,0px))}
  .lbx-cap{padding:0 52px;font-size:13px}
  .lbx-th{width:42px;height:42px}
}`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let request = 0, resetView, dlg, items = [], idx = 0, opener = null;

  function build() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    dlg = document.createElement('dialog');
    dlg.className = 'lbx'; dlg.setAttribute('data-own-wheel', ''); dlg.setAttribute('aria-label', 'Project images');
    dlg.innerHTML = '<div class="lbx-in"><div class="lbx-top"><span class="lbx-t"></span><span class="lbx-n" aria-live="polite"></span>' +
      '<button type="button" class="lbx-x" aria-label="Close">✕</button></div>' +
      '<div class="lbx-stage"><button type="button" class="lbx-nav lbx-prev" aria-label="Previous image">‹</button>' +
      '<figure class="lbx-fig"><img class="lbx-img" alt=""><button hidden class="lbx-retry" type="button">Image unavailable · Retry</button><figcaption class="lbx-cap"></figcaption></figure>' +
      '<button type="button" class="lbx-nav lbx-next" aria-label="Next image">›</button></div>' +
      '<div class="lbx-thumbs" role="group" aria-label="All images"></div></div>';
    document.body.appendChild(dlg);
    const q = s => dlg.querySelector(s);
    q('.lbx-x').addEventListener('click', () => dlg.close());
    q('.lbx-prev').addEventListener('click', () => go(idx - 1));
    q('.lbx-next').addEventListener('click', () => go(idx + 1));
    q('.lbx-thumbs').addEventListener('click', e => { const t = e.target.closest('[data-i]'); if (t) go(+t.dataset.i); });
    /* clicking the dark area around the image closes it */
    dlg.addEventListener('click', e => { if (e.target === dlg || e.target.classList.contains('lbx-stage') || e.target.classList.contains('lbx-in') || e.target.classList.contains('lbx-fig')) dlg.close(); });
    /* keys stay inside the viewer, so the page underneath doesn't scroll or close its own panel */
    dlg.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
      else if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(items.length - 1); }
    });
    dlg.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    q('.lbx-retry').onclick = () => go(idx);
    const stage = q('.lbx-stage'), image = q('.lbx-img');
    const fingers = new Map();
    let zoom, x, y, gap, start;
    const limit = (v, max) => Math.max(-max, Math.min(max, v));
    function render(dx = 0) {
      x = limit(x, image.offsetWidth * (zoom - 1) / 2);
      y = limit(y, image.offsetHeight * (zoom - 1) / 2);
      image.style.transform = 'translate(' + (x + dx) + 'px,' + y + 'px) scale(' + zoom + ')';
    }
    resetView = () => {
      fingers.clear(); start = null; zoom = 1; x = y = 0;
      image.classList.remove('dragging');
      image.style.transform = '';
    };
    const distance = () => {
      const [a,b] = fingers.values();
      return Math.max(1, Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
    };
    stage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || e.target.closest('button') || fingers.size >= 2) return;
      fingers.set(e.pointerId,e);
      e.target.setPointerCapture(e.pointerId);
      image.classList.add('dragging');
      start = fingers.size === 1 && zoom === 1 ? e : null;
      if (fingers.size === 2) gap = distance() / zoom;
    });
    stage.addEventListener('pointermove', e => {
      const old = fingers.get(e.pointerId);
      if (!old) return;
      fingers.set(e.pointerId,e);
      if (fingers.size === 2) zoom = Math.min(4,Math.max(1,distance()/gap));
      else if (zoom > 1) { x += e.clientX-old.clientX; y += e.clientY-old.clientY; }
      render(start && items.length > 1 ? limit((e.clientX-start.clientX)*.55,90) : 0);
    });
    stage.addEventListener('pointerup', e => {
      if (!fingers.delete(e.pointerId) || fingers.size) return;
      image.classList.remove('dragging');
      render();
      if (!start || items.length < 2) return;
      const dx = e.clientX-start.clientX, dy = e.clientY-start.clientY;
      start = null;
      if (Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)*1.3) go(idx+(dx<0?1:-1));
    });
    stage.addEventListener('pointercancel',resetView);
    dlg.addEventListener('close', () => {
      if (dlg.open) return; // A new gallery may already be open by the time close fires.
      request++; resetView();
      document.documentElement.classList.remove('lbx-open');
      if (opener && opener.focus) try { opener.focus({ preventScroll: true }); } catch (_) {}
      opener = null;
    });
  }

  function go(i) {
    if (!items.length) return;
    idx = (i + items.length) % items.length;
    const s = items[idx], im = dlg.querySelector('.lbx-img');
    const token = ++request, retry = dlg.querySelector('.lbx-retry');
    resetView();
    if (!retry.hidden && document.activeElement === retry) dlg.querySelector('.lbx-x').focus();
    retry.hidden = true;
    im.classList.add('fade');
    im.removeAttribute('src');
    im.alt = '';
    const pre = new Image();
    pre.onload = () => {
      if (token !== request || !dlg.open) return;
      im.src = s.src; im.alt = s.alt || '';
      im.className = 'lbx-img' + (s.kind === 'logo' ? ' logo' : '');
    };
    pre.onerror = () => { if (token === request) retry.hidden = false; };
    pre.src = s.src;
    dlg.querySelector('.lbx-cap').textContent = s.alt || '';
    dlg.querySelector('.lbx-n').textContent = (idx + 1) + ' / ' + items.length;
    dlg.querySelectorAll('.lbx-th').forEach((b, j) => b.setAttribute('aria-current', String(j === idx)));
    const th = dlg.querySelectorAll('.lbx-th')[idx]; if (th) th.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (items.length > 1 && !navigator.connection?.saveData && !/2g|3g/.test(navigator.connection?.effectiveType)) [idx + 1, idx - 1].forEach(j => { const n = items[(j + items.length) % items.length]; if (n) new Image().src = n.src; });
  }

  function thumb(src) {
    const prefix = src.startsWith('../') ? '../' : '';
    const file = window.galleryThumbs?.[src.slice(prefix.length)];
    return file ? prefix + file : src;
  }

  function open(list, start, opts) {
    list = (list || []).filter(s => s && s.src); if (!list.length) return;
    if (!dlg) build();
    opts = opts || {}; items = list; opener = opts.opener || document.activeElement;
    dlg.classList.toggle('one', items.length < 2);
    dlg.querySelector('.lbx-t').textContent = opts.title || '';
    dlg.querySelector('.lbx-thumbs').innerHTML = items.map((s, i) =>
      '<button type="button" class="lbx-th' + (s.kind === 'logo' ? ' lg' : '') + '" data-i="' + i + '" aria-label="Image ' + (i + 1) + ' of ' + items.length + (s.alt ? ': ' + esc(s.alt) : '') + '"><img src="' + esc(thumb(s.src)) + '" alt="" decoding="async"></button>').join('');
    document.documentElement.classList.add('lbx-open');
    if (!dlg.open) dlg.showModal();
    go(start || 0);
    (items.length > 1 ? dlg.querySelector('.lbx-next') : dlg.querySelector('.lbx-x')).focus({ preventScroll: true });
  }

  window.Lightbox = { open, close: () => dlg && dlg.open && dlg.close(), get isOpen() { return !!(dlg && dlg.open); } };
})();
