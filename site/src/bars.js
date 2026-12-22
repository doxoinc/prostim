/* The bars of a phone make room for what is read: scrolling down makes the bottom bar a little smaller and takes the
   top one away, the first move back up brings both to their full size. Here is only the decision, as the class
   `bars-fold` on the body; how it looks is in styles.css («The bottom bar of a phone»). */

const FOLD_AFTER = 14; // points down until the bars fold
const OPEN_AFTER = 8; // points up until they open: less, so that a small pull is enough
const BARS_TOP = 24; // so near the start of a page they are always open
const BARS_REST = 160; // a scroll without news for this long has come to rest

/* Follows one thing that scrolls. `snaps`: it lands on whole screens (the feed). There the page moves by itself after
   the finger is gone: a small pull up that falls back on the same post must not fold the bars it has just opened, so
   the way down is measured from where the pull began until everything is at rest. */
export function trackBars({ snaps = false } = {}) {
  let folded = false;
  let edge = null; // where the way to the next change is measured from
  let last = 0;
  return {
    get folded() { return folded; },
    set folded(value) { folded = value; edge = null; },
    move(position, end, screen) {
      const y = Math.max(0, Math.min(position, end)); // the rubber band past both ends is no way up or down
      if (edge === null) { edge = y; last = y; return folded; }
      const step = y - last;
      last = y;
      if (y <= BARS_TOP) { folded = false; edge = y; return folded; }
      // A list that was put elsewhere (a card above went away) is no scroll either.
      if (Math.abs(step) > screen * 0.6) { edge += step; return folded; }
      if (folded) {
        edge = Math.max(edge, y);
        if (y < edge - OPEN_AFTER) { folded = false; if (!snaps) edge = y; }
      } else {
        if (!snaps) edge = Math.min(edge, y);
        if (y > edge + FOLD_AFTER) { folded = true; edge = y; }
      }
      return folded;
    },
    rest() { if (edge !== null) edge = last; }
  };
}

/* allowed(): may the bars of the page on screen fold. Returns open(): both bars at their full size at once, for a
   new page. */
export function installBars({ allowed }) {
  if (typeof document.addEventListener !== 'function') return () => {};
  const tracks = new WeakMap();
  let current = null;
  let timer;
  let fingers = 0;
  let moving = false;
  const show = folded => document.body?.classList?.toggle?.('bars-fold', folded);
  const open = () => { if (current) current.folded = false; show(false); };
  const settle = () => { clearTimeout(timer); timer = setTimeout(() => { if (!fingers) { moving = false; current?.rest(); } }, BARS_REST); };

  // One listener for all: the page itself, the feed and its grid.
  document.addEventListener('scroll', event => {
    const page = event.target === document;
    const box = page ? document.scrollingElement : event.target;
    if (!box || !(page || box.id === 'feed' || box.id === 'feed-grid')) return;
    if (!allowed()) { open(); return; }
    let track = tracks.get(box);
    if (!track) { track = trackBars({ snaps: box.id === 'feed' }); tracks.set(box, track); }
    // The feed that became a grid goes on with the bars as they are.
    if (track !== current) { track.folded = document.body.classList.contains('bars-fold'); current = track; }
    const screen = page ? globalThis.innerHeight : box.clientHeight;
    show(track.move(page ? globalThis.scrollY : box.scrollTop, box.scrollHeight - screen, screen));
    moving = true;
    settle();
  }, { capture: true, passive: true });
  // A plain tap starts no timer: Safari waits for the timers of a tap before it lets the click through.
  for (const name of ['touchstart', 'touchend', 'touchcancel']) {
    document.addEventListener(name, event => { fingers = event.touches?.length || 0; if (!fingers && moving) settle(); }, { capture: true, passive: true });
  }
  // Someone who walks with the keyboard needs to see where they are.
  document.addEventListener('focusin', event => {
    if (event.target?.closest?.('#topbar, #dock') && event.target.matches(':focus-visible')) open();
  });
  return open;
}
