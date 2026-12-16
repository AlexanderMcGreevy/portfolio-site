// Warm only the document the visitor is considering. Its scripts and models
// stay unloaded until navigation.
(() => {
  const seen = new Set();
  let timer;
  function consider(event) {
    const el = event.target.closest('a.xp, #range');
    if (!el || event.pointerType === 'touch' || el.contains(event.relatedTarget)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const link = navigator.connection;
      if (document.hidden || link?.saveData || /2g|3g/.test(link?.effectiveType)) return;
      const href = el.getAttribute('href') || el.dataset.destination;
      if (!href || seen.has(href)) return;
      const url = new URL(href, document.baseURI);
      if (url.origin !== location.origin) return;
      seen.add(href);
      const hint = document.createElement('link');
      hint.rel = 'prefetch';
      hint.href = url.href;
      document.head.append(hint);
    }, 180);
  }
  for (const type of ['pointerover', 'focusin']) document.addEventListener(type, consider);
  for (const type of ['pointerout', 'focusout']) document.addEventListener(type, e => {
    const el = e.target.closest('a.xp, #range');
    if (el && !el.contains(e.relatedTarget)) clearTimeout(timer);
  });
})();
