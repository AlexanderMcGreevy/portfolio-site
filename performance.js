// Local diagnostics only. Read window.sitePerformance in DevTools.
// Use browser entries instead of starting another animation loop.
(() => {
  const metrics = window.sitePerformance = {
    loadMs: 0, largestPaintMs: 0, slowFrames: 0, worstFrameMs: 0, worstInteractionMs: 0
  };
  function track(type, update, options = {}) {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes(type)) return;
    const observer = new PerformanceObserver(list => list.getEntries().forEach(update));
    observer.observe({type, buffered: true, ...options});
  }
  track('navigation', e => metrics.loadMs = Math.round(e.loadEventEnd));
  track('largest-contentful-paint', e => metrics.largestPaintMs = Math.round(e.startTime));
  track('long-animation-frame', e => {
    metrics.slowFrames++;
    metrics.worstFrameMs = Math.max(metrics.worstFrameMs, Math.round(e.duration));
  });
  track('event', e => {
    if (e.interactionId) metrics.worstInteractionMs = Math.max(metrics.worstInteractionMs, e.duration);
  }, {durationThreshold:16});
})();
