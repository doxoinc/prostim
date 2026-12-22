/* The bars of a phone make room for what is read: scrolling down makes the bottom bar a little smaller and takes the
   top one away, the first move back up brings both to their full size. Here is only the decision, as the class
   `bars-fold` on the body; how it looks is in styles.css («The bottom bar of a phone»). */

const FOLD_AFTER = 14; // points down until the bars fold
const OPEN_AFTER = 8; // points up until they open: less, so that a small pull is enough
const BARS_TOP = 24; // so near the start of a page they are always open

/* Follows one thing that scrolls. The way down is measured from the highest place since the bars opened, the way up
   from the lowest one since they folded: wherever one turns, the bars answer within a few points.
   `snaps`: it lands on whole posts (the feed). There the page also moves by itself: a small pull is taken back to the
   post it began on. Such a way back is no wish of the reader, so the bars change only on the way out of the
   post that is nearest, never on the way to it, unless a finger pulls that way too (`finger`: 1 down the page, -1 up,
   0 none). No timers and no «at rest»: someone who
   leafs quickly never rests. */
export function trackBars({ snaps = false } = {}) {
  let folded = false;
  let edge = null;
  let last = 0;
  let room = 0;
  return {
    get folded() { return folded; },
    set folded(value) { folded = value; edge = null; },
    move(position, end, screen, finger = 0) {
      const y = Math.max(0, Math.min(position, end)); // the rubber band past both ends is no way up or down
      const step = y - last;
      const grown = end - room;
      last = y;
      room = end;
      if (edge === null) { edge = y; return folded; }
      if (y <= BARS_TOP) { folded = false; edge = y; return folded; }
      // A card above went away or came: the list moved under the finger by as much as it changed.
      if (grown && Math.abs(grown - step) < FOLD_AFTER * 2) { edge += step; return folded; }
      edge = folded ? Math.max(edge, y) : Math.min(edge, y);
      // The post it may be falling back to: the nearest one, unless the way here began at another.
      const post = snaps && finger !== (folded ? -1 : 1) && screen > 0 && Math.round(y / screen) === Math.round(edge / screen) ? Math.round(y / screen) * screen : null;
      const turned = folded ? y < edge - OPEN_AFTER && (post === null || y < post - OPEN_AFTER)
        : y > edge + FOLD_AFTER && (post === null || y > post + FOLD_AFTER);
      if (turned) { folded = !folded; edge = y; }
      return folded;
    }
  };
}

/* allowed(): may the bars of the page on screen fold. Returns open(): both bars at their full size at once, for a
   new page. */
export function installBars({ allowed }) {
  if (typeof document.addEventListener !== 'function') return () => {};
  const tracks = new WeakMap();
  let current = null;
  let finger = 0;
  let fingerY = 0;
  const show = folded => document.body?.classList?.toggle?.('bars-fold', folded);
  const open = () => { if (current) current.folded = false; show(false); };

  // One listener for all: the page itself, the feed and its grid.
  document.addEventListener('scroll', event => {
    const page = event.target === document;
    const box = page ? document.scrollingElement : event.target;
    if (!box || !(page || box.id === 'feed' || box.id === 'feed-grid')) return;
    if (page) document.body?.classList?.toggle?.('page-moved', globalThis.scrollY > 4); // the glass of the top bar waits for it
    if (!allowed()) { open(); return; }
    let track = tracks.get(box);
    if (!track) { track = trackBars({ snaps: box.id === 'feed' }); tracks.set(box, track); }
    // The feed that became a grid goes on with the bars as they are.
    if (track !== current) { track.folded = document.body.classList.contains('bars-fold'); current = track; }
    const seen = page ? globalThis.innerHeight : box.clientHeight;
    const screen = parseFloat(box.style?.getPropertyValue('--item-h')) || seen; // the height of a post (sizeFeed)
    show(track.move(page ? globalThis.scrollY : box.scrollTop, box.scrollHeight - seen, screen, finger));
  }, { capture: true, passive: true });
  const quiet = { capture: true, passive: true };
  for (const name of ['touchstart', 'touchend', 'touchcancel']) {
    document.addEventListener(name, event => { finger = 0; fingerY = event.touches?.[0]?.clientY || 0; }, quiet);
  }
  document.addEventListener('touchmove', event => {
    const y = event.touches?.[0]?.clientY || 0;
    if (Math.abs(y - fingerY) < 2) return;
    finger = y < fingerY ? 1 : -1;
    fingerY = y;
  }, quiet);
  // Someone who walks with the keyboard needs to see where they are.
  document.addEventListener('focusin', event => {
    if (event.target?.closest?.('#topbar, #dock') && event.target.matches(':focus-visible')) open();
  });
  return open;
}
