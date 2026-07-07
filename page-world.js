// Runs in the page's MAIN world (document_start).
// Overrides HTMLMediaElement.prototype.playbackRate before Instagram loads,
// blocking its resets to 1×. Only enforced on Reels pages.
(() => {
  if (window.__igrInstalled) return;
  window.__igrInstalled = true;

  const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
  const nativeGet = desc.get;
  const nativeSet = desc.set;
  let targetRate = 1.0;

  function isOnReels() {
    const p = location.pathname;
    return p.startsWith('/reels') || p.startsWith('/reel/') || p.startsWith('/direct/');
  }

  Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
    get() { return nativeGet.call(this); },
    set(r) {
      if (isOnReels() && targetRate !== 1.0 && Math.abs(r - 1.0) < 0.001) return;
      nativeSet.call(this, r);
    },
    configurable: true,
    enumerable: true,
  });

  // Most-centered-in-viewport = active reel, resilient to Instagram's obfuscated class names.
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
    if (isOnReels()) applyRateToAll();
  });

  document.addEventListener('__igr_seek__', (e) => {
    const v = activeVideo();
    if (v) v.currentTime = Math.max(0, v.currentTime + e.detail.delta);
  });

  document.addEventListener('__igr_seek_frac__', (e) => {
    const v = activeVideo();
    if (v && v.duration) v.currentTime = v.duration * e.detail.frac;
  });

  // ── Reel navigation ───────────────────────────────────────────────────────────
  // Instagram's internal navigation is driven by scroll position — it snap-scrolls
  // the reel container when it detects a scroll event. We find that container and
  // drive it directly. isTrusted doesn't matter for scroll/wheel events.
  document.addEventListener('__igr_navigate__', (e) => {
    const dir = e.detail.dir; // +1 = next, -1 = prev

    // Strategy 1: click a labeled next/prev button (rare, but try first)
    const btnSel = dir > 0
      ? 'button[aria-label*="Next"], button[aria-label*="next"]'
      : 'button[aria-label*="Previous"], button[aria-label*="previous"]';
    const btn = document.querySelector(btnSel);
    if (btn) { btn.click(); return; }

    // Strategy 2: find the scroll container by walking up from the active video.
    // Instagram's reel containers use overflow: scroll or overflow: auto.
    // We scroll by the container's own clientHeight (one reel height) so CSS
    // scroll-snap snaps cleanly to the next reel.
    const v = activeVideo();
    if (v) {
      let el = v.parentElement;
      while (el && el !== document.body) {
        const style = getComputedStyle(el);
        const scrollable = style.overflowY === 'scroll' || style.overflowY === 'auto';
        const hasRoom = el.scrollHeight > el.clientHeight + 50;
        if (scrollable && hasRoom) {
          el.scrollBy({ top: dir * el.clientHeight, behavior: 'smooth' });
          return;
        }
        el = el.parentElement;
      }
    }

    // Strategy 3: dispatch a wheel event on the active video's container.
    // Instagram's React handlers listen to wheel events and drive reel switches.
    if (v) {
      const target = v.closest('div') || v;
      target.dispatchEvent(new WheelEvent('wheel', {
        deltaY: dir * window.innerHeight,
        deltaMode: 0,
        bubbles: true,
        cancelable: true,
      }));
      return;
    }

    // Strategy 4: scroll the window itself
    window.scrollBy({ top: dir * window.innerHeight, behavior: 'smooth' });
  });

  setInterval(() => {
    if (isOnReels()) applyRateToAll();

    const v = activeVideo();
    const fill = document.getElementById('igr-progress-fill');
    if (fill && v && v.duration) {
      fill.style.width = Math.min(100, (v.currentTime / v.duration) * 100) + '%';
    }
  }, 250);
})();
