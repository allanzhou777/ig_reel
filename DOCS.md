# IG Reels Controls — Developer Docs

## What it does
Chrome extension that adds persistent speed control, seeking, position jumping, and reel navigation to Instagram Reels. The overlay panel is always visible on `/reels/` and `/reel/` URLs and disappears on other Instagram pages.

## How to load locally
1. Go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select this `ig_reels/` folder
4. Hard-refresh any Instagram tab (`Cmd+Shift+R`) after reloading the extension

## File structure
```
ig_reels/
├── manifest.json     # Extension config, permissions, content script declarations
├── page-world.js     # Runs in MAIN world (same JS context as Instagram's player)
├── content.js        # Runs in ISOLATED world — UI, keyboard, chrome.storage
├── overlay.css       # Styles for the floating panel
├── popup.html        # Toolbar icon popup (settings)
├── popup.js          # Popup logic — reads/writes chrome.storage
└── icons/            # 16, 48, 128px PNGs (purple theme)
```

## Architecture — same pattern as yt_shorts, one key difference

Identical two-world design to `yt_shorts`:

```
manifest.json declares two content scripts:
  page-world.js  →  "world": "MAIN",      document_start  (Instagram's context)
  content.js     →  "world": "ISOLATED",  document_idle   (extension context)
```

**Key difference from YouTube:** Instagram's DOM uses **heavily obfuscated, randomly generated class names** that change on every deploy. You cannot reliably select the active reel by class name or element type. Instead, `page-world.js` finds the active video by picking whichever `<video>` element is most centered in the viewport:

```javascript
function activeVideo() {
  const videos = Array.from(document.querySelectorAll('video'));
  const cy = window.innerHeight / 2;
  return videos.reduce((best, v) => {
    const r = v.getBoundingClientRect();
    const dist = Math.abs(r.top + r.height / 2 - cy);
    const br = best.getBoundingClientRect();
    const bestDist = Math.abs(br.top + br.height / 2 - cy);
    return dist < bestDist ? v : best;
  });
}
```

This approach is resilient to Instagram's DOM churn.

## Cross-world communication
Same CustomEvent pattern as `yt_shorts`, with `__igr_` prefix to avoid collisions if both extensions are loaded simultaneously.

| Event dispatched by content.js | Handled by page-world.js |
|---|---|
| `__igr_rate__` `{ rate }` | Sets targetRate, applies to all videos |
| `__igr_seek__` `{ delta }` | Seeks active video by ±delta seconds |
| `__igr_seek_frac__` `{ frac }` | Seeks to frac × duration (0–1) |
| `__igr_navigate__` `{ dir }` | Dispatches ArrowDown/Up to window |

## Reel navigation
Instagram does not have stable, labelable next/previous buttons (unlike YouTube's `[aria-label="Next video"]`). Navigation is done by dispatching keyboard events to `window`:

```javascript
window.dispatchEvent(new KeyboardEvent('keydown', {
  key: dir > 0 ? 'ArrowDown' : 'ArrowUp',
  bubbles: true, cancelable: true,
}));
```

Instagram's Reels page handles ArrowDown/Up natively for scrolling between reels. This bypasses our own `stopPropagation()` in `content.js` because we dispatch to `window`, not `document`.

**If navigation stops working:** Instagram may have changed their keyboard handler. Try dispatching to `document` instead of `window`, or look for a scrollable container (e.g., `document.querySelector('[role="main"]')`) and call `.scrollBy(0, window.innerHeight)`.

## Keyboard shortcuts
| Key | Action |
|---|---|
| `k` / `j` | Speed ±0.5× |
| `l` / `h` | Seek ±5s |
| `n` / `p` | Next / previous Reel |
| `0`–`9` | Jump to n/10 of video duration |
| `r` | Reset speed to 1× |

## Progress bar
- Purple accent color (`#c13584`) to match Instagram's brand palette
- Updated every 250ms by `page-world.js` polling `activeVideo().currentTime / duration`
- Clickable via `content.js` → dispatches `__igr_seek_frac__`

## chrome.storage
All calls wrapped in try/catch (`safeStorageSet`) to handle the **"Extension context invalidated"** error when the extension is reloaded while an Instagram tab is open. On error, controls still work — only the rate won't be persisted to storage that session.

## Common things to change

**Change speed/seek defaults:** `state.rateStep` / `state.seekStep` in `content.js` init and `defaults` in `popup.js`

**Fix broken navigation:** Update the `__igr_navigate__` handler in `page-world.js`. Try `document` instead of `window`, or find Instagram's scroll container and call `.scrollBy()`.

**Fix broken video detection:** `activeVideo()` in `page-world.js` — the viewport-centering approach should be very stable, but if Instagram starts rendering off-screen videos with equal centering, filter by `v.readyState > 0` or `!v.paused`.

**Change overlay position:** Edit `top`, `right`, `transform` on `#igr-overlay` in `overlay.css`. Instagram's UI has controls on the right side of the reel — if the overlay collides, move it to `left: 16px` instead.

**Overlay not showing on a new Reels URL pattern:** Update `isReels()` in `content.js`:
```javascript
function isReels() {
  const p = location.pathname;
  return p.startsWith('/reels') || p.startsWith('/reel/');
}
```
Add any new patterns Instagram introduces here.
