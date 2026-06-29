// Runs in the ISOLATED world (document_idle).
// Handles UI, keyboard shortcuts, and chrome.storage.
// Communicates with page-world.js via CustomEvents on document.
(() => {
  'use strict';

  const state = { rate: 1.0, seekStep: 5, rateStep: 0.5 };
  let overlay = null;

  function isReels() {
    const p = location.pathname;
    return p.startsWith('/reels') || p.startsWith('/reel/');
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
      <div id="igr-progress-bar" title="Click to seek">
        <div id="igr-progress-fill"></div>
      </div>
      <div id="igr-speed-row">
        <button id="igr-dec" title="Slow down (j)">−</button>
        <span id="igr-rate-display">${state.rate.toFixed(2)}×</span>
        <button id="igr-inc" title="Speed up (k)">+</button>
      </div>
      <div id="igr-seek-row">
        <button id="igr-rw" title="Rewind 5s (h)">⏪ 5s</button>
        <button id="igr-ff" title="Forward 5s (l)">5s ⏩</button>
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
          <span class="igr-keys"><kbd>z</kbd></span>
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
  }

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

  // ── Keyboard shortcuts (left-hand, Vimium-safe) ──────────────────────────────
  // w/s → speed up/down   d/a → seek fwd/back   e/q → next/prev reel
  // z   → reset to 1×     0–9 → jump to n/10 of duration
  //
  // Intentionally avoids all default Vimium bindings (j,k,h,l,r,n,p,f,etc.)
  // so both extensions coexist. f remains free for Vimium link hints.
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
      chrome.storage.local.get({ rate: 1.0, seekStep: 5, rateStep: 0.5 }, setup);
    } catch (_) {
      setup({ rate: 1.0, seekStep: 5, rateStep: 0.5 });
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
