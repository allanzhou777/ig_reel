(() => {
  'use strict';

  const state = { rate: 1.0, seekStep: 5, rateStep: 0.25 };
  let overlay = null;

  function isReels() {
    const p = location.pathname;
    // Main reels pages and DMs
    if (p.startsWith('/reels') || p.startsWith('/reel/') || p.startsWith('/direct/')) return true;
    // Feed→reels modal and any other context: show whenever a video is large enough
    // to be a reel (> 20% of both viewport dimensions — avoids tiny feed thumbnails).
    const minH = window.innerHeight * 0.20;
    const minW = window.innerWidth  * 0.20;
    return Array.from(document.querySelectorAll('video')).some(v => {
      const r = v.getBoundingClientRect();
      return r.height > minH && r.width > minW;
    });
  }

  function dispatch(name, detail) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function safeStorageSet(data) {
    try { chrome.storage.local.set(data); } catch (_) {}
  }

  // ── Overlay ──────────────────────────────────────────────────────────────────
  function createOverlay() {
    if (document.getElementById('igr-overlay')) return;
    overlay = document.createElement('div');
    overlay.id = 'igr-overlay';
    overlay.innerHTML = `
      <div id="igr-titlebar">
        <span id="igr-drag-hint">IG Reels</span>
        <button id="igr-toggle" title="Minimize / expand (m)">−</button>
      </div>
      <div id="igr-body">
        <div id="igr-progress-bar" title="Click to seek">
          <div id="igr-progress-fill"></div>
        </div>
        <div id="igr-speed-row">
          <button id="igr-dec" title="Slow down (s)">−</button>
          <span id="igr-rate-display">${state.rate.toFixed(2)}×</span>
          <button id="igr-inc" title="Speed up (w)">+</button>
        </div>
        <div id="igr-seek-row">
          <button id="igr-rw" title="Rewind 5s (a)">⏪ 5s</button>
          <button id="igr-ff" title="Forward 5s (d)">5s ⏩</button>
        </div>
        <div id="igr-divider"></div>
        <div id="igr-hints">
          <div class="igr-hint-row">
            <span class="igr-hint-label">speed</span>
            <span class="igr-keys"><kbd>s</kbd><kbd>w</kbd></span>
          </div>
          <div class="igr-hint-row">
            <span class="igr-hint-label">seek</span>
            <span class="igr-keys"><kbd>a</kbd><kbd>d</kbd></span>
          </div>
          <div class="igr-hint-row">
            <span class="igr-hint-label">reel</span>
            <span class="igr-keys"><kbd>q</kbd><kbd>e</kbd></span>
          </div>
          <div class="igr-hint-row">
            <span class="igr-hint-label">jump</span>
            <span class="igr-keys"><kbd>0</kbd>–<kbd>9</kbd></span>
          </div>
          <div class="igr-hint-row">
            <span class="igr-hint-label">reset</span>
            <span class="igr-keys"><kbd>r</kbd><kbd>z</kbd></span>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    document.getElementById('igr-dec').addEventListener('click', () => changeRate(-state.rateStep));
    document.getElementById('igr-inc').addEventListener('click', () => changeRate(+state.rateStep));
    document.getElementById('igr-rw').addEventListener('click', () => seek(-state.seekStep));
    document.getElementById('igr-ff').addEventListener('click', () => seek(+state.seekStep));

    document.getElementById('igr-progress-bar').addEventListener('click', (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      dispatch('__igr_seek_frac__', { frac });
    });

    document.getElementById('igr-toggle').addEventListener('click', toggleMinimize);

    initDrag();
    restorePosition();
    restoreMinimized();
  }

  // ── Minimize / expand ────────────────────────────────────────────────────────
  function toggleMinimize() {
    const minimized = overlay.classList.toggle('igr-minimized');
    document.getElementById('igr-toggle').textContent = minimized ? '+' : '−';
    localStorage.setItem('igr-minimized', minimized ? '1' : '0');
  }

  function restoreMinimized() {
    if (localStorage.getItem('igr-minimized') === '1') {
      overlay.classList.add('igr-minimized');
      const btn = document.getElementById('igr-toggle');
      if (btn) btn.textContent = '+';
    }
  }

  // ── Drag to reposition ───────────────────────────────────────────────────────
  function initDrag() {
    const titlebar = document.getElementById('igr-titlebar');
    let dragging = false, ox = 0, oy = 0;

    titlebar.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = overlay.getBoundingClientRect();
      ox = e.clientX - rect.left;
      oy = e.clientY - rect.top;
      overlay.style.right = 'auto';
      overlay.style.transform = 'none';
      overlay.style.left = rect.left + 'px';
      overlay.style.top  = rect.top  + 'px';
      document.body.style.userSelect = 'none';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const x = Math.max(0, Math.min(window.innerWidth  - overlay.offsetWidth,  e.clientX - ox));
      const y = Math.max(0, Math.min(window.innerHeight - overlay.offsetHeight, e.clientY - oy));
      overlay.style.left = x + 'px';
      overlay.style.top  = y + 'px';
    });

    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      document.body.style.userSelect = '';
      localStorage.setItem('igr-pos', JSON.stringify({ left: overlay.style.left, top: overlay.style.top }));
    });
  }

  function restorePosition() {
    try {
      const pos = JSON.parse(localStorage.getItem('igr-pos'));
      if (pos?.left && pos?.top) {
        overlay.style.right     = 'auto';
        overlay.style.transform = 'none';
        overlay.style.left = pos.left;
        overlay.style.top  = pos.top;
      }
    } catch (_) {}
  }

  // ── Display ──────────────────────────────────────────────────────────────────
  function updateDisplay() {
    const el = document.getElementById('igr-rate-display');
    if (el) el.textContent = state.rate.toFixed(2) + '×';
  }

  function syncOverlayVisibility() {
    if (overlay) overlay.style.display = isReels() ? 'flex' : 'none';
  }

  // ── Controls ─────────────────────────────────────────────────────────────────
  function changeRate(delta) {
    state.rate = Math.min(4.0, Math.max(0.25, +(state.rate + delta).toFixed(2)));
    dispatch('__igr_rate__', { rate: state.rate });
    updateDisplay();
    safeStorageSet({ rate: state.rate });
  }

  function seek(delta) {
    dispatch('__igr_seek__', { delta });
  }

  function resetRate() {
    state.rate = 1.0;
    dispatch('__igr_rate__', { rate: 1.0 });
    updateDisplay();
    safeStorageSet({ rate: 1.0 });
  }

  // ── Keyboard shortcuts ────────────────────────────────────────────────────────
  function onKeyDown(e) {
    if (!isReels()) return;
    const tag = document.activeElement?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable) return;

    if (e.key >= '0' && e.key <= '9') {
      e.stopPropagation();
      dispatch('__igr_seek_frac__', { frac: parseInt(e.key, 10) / 10 });
      return;
    }

    switch (e.key) {
      case 'w': e.stopPropagation(); changeRate(+state.rateStep);               break;
      case 's': e.stopPropagation(); changeRate(-state.rateStep);               break;
      case 'd': e.stopPropagation(); seek(+state.seekStep);                     break;
      case 'a': e.stopPropagation(); seek(-state.seekStep);                     break;
      case 'e': e.stopPropagation(); dispatch('__igr_navigate__', { dir: +1 }); break;
      case 'q': e.stopPropagation(); dispatch('__igr_navigate__', { dir: -1 }); break;
      case 'z': e.stopPropagation(); resetRate();                               break;
      case 'r': e.stopPropagation(); resetRate();                               break;
      case 'm': e.stopPropagation(); toggleMinimize();                          break;
    }
  }

  // ── SPA observer ─────────────────────────────────────────────────────────────
  const observer = new MutationObserver(syncOverlayVisibility);

  // ── Init ─────────────────────────────────────────────────────────────────────
  function init() {
    function setup(data) {
      state.rate     = data.rate;
      state.seekStep = data.seekStep;
      state.rateStep = data.rateStep;
      dispatch('__igr_rate__', { rate: state.rate });
      createOverlay();
      updateDisplay();
      syncOverlayVisibility();
    }

    try {
      chrome.storage.local.get({ rate: 1.0, seekStep: 5, rateStep: 0.25 }, setup);
    } catch (_) {
      setup({ rate: 1.0, seekStep: 5, rateStep: 0.25 });
    }

    document.addEventListener('keydown', onKeyDown, true);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
