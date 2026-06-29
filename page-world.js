// Runs in the page's MAIN world (document_start).
// Overrides HTMLMediaElement.prototype.playbackRate before Instagram loads,
// blocking its resets to 1×.
(() => {
  if (window.__igrInstalled) return;
  window.__igrInstalled = true;

  const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
  const nativeGet = desc.get;
  const nativeSet = desc.set;
  let targetRate = 1.0;

  Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
    get() { return nativeGet.call(this); },
    set(r) {
      if (targetRate !== 1.0 && Math.abs(r - 1.0) < 0.001) return;
      nativeSet.call(this, r);
    },
    configurable: true,
    enumerable: true,
  });

  // Instagram's DOM uses obfuscated class names that change on every deploy.
  // Most-centered-in-viewport is the most resilient way to find the active reel.
  function activeVideo() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (!videos.length) return null;
    if (videos.length === 1) return videos[0];

    const cy = window.innerHeight / 2;
    return videos.reduce((best, v) => {
      const r = v.getBoundingClientRect();
      const dist = Math.abs(r.top + r.height / 2 - cy);
      const br = best.getBoundingClientRect();
      const bestDist = Math.abs(br.top + br.height / 2 - cy);
      return dist < bestDist ? v : best;
    });
  }

  function applyRateToAll() {
    document.querySelectorAll('video').forEach(v => nativeSet.call(v, targetRate));
  }

  document.addEventListener('__igr_rate__', (e) => {
    targetRate = e.detail.rate;
    applyRateToAll();
  });

  document.addEventListener('__igr_seek__', (e) => {
    const v = activeVideo();
    if (v) v.currentTime = Math.max(0, v.currentTime + e.detail.delta);
  });

  document.addEventListener('__igr_seek_frac__', (e) => {
    const v = activeVideo();
    if (v && v.duration) v.currentTime = v.duration * e.detail.frac;
  });

  // Instagram Reels responds to ArrowDown/Up on window for reel navigation.
  document.addEventListener('__igr_navigate__', (e) => {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: e.detail.dir > 0 ? 'ArrowDown' : 'ArrowUp',
      bubbles: true,
      cancelable: true,
    }));
  });

  // Re-apply rate and update progress bar every 250ms
  setInterval(() => {
    applyRateToAll();

    const v = activeVideo();
    const fill = document.getElementById('igr-progress-fill');
    if (fill && v && v.duration) {
      fill.style.width = Math.min(100, (v.currentTime / v.duration) * 100) + '%';
    }
  }, 250);
})();
