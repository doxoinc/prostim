/* What a finger feels and sees at once when it taps: the tick of an iPhone under a button, and the small show of a
   button that was switched on (an arrow that takes off, a bookmark that lands).

   The tick. A page has no way to ask an iPhone for one; the only thing that ticks is a switch
   (<input type="checkbox" switch>) that is turned. Up to iOS 26.4 a script could turn a hidden one whenever it
   liked (iosTick in app.js). Since iOS 26.5 only a finger can: the tap itself has to land on the switch. So when a
   finger lifts from a button that should tick, a see-through label of such a switch is put under it, inside that
   button: the click the phone sends a moment later lands on the label, goes up through the button as it always did,
   and turns the switch on the way. The rest of the page sees an ordinary tap on the button. */

const TICK_SIZE = 26;
const TICK_LIFE = 700; // an iPhone sends the click up to 350 ms after the finger is up
const TICK_SLIP = 12; // a finger that moved further than this was not tapping

/* wants(target): the button (or the #-link) under this target that should tick, or null.
   felt(): the tick has just been given, the page need not ask for one more. */
export function installTapTicks({ wants, felt }) {
  if (typeof document.createElement !== 'function' || typeof globalThis.PointerEvent !== 'function') return;
  const label = document.createElement('label');
  label.className = 'tap-tick';
  label.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.tabIndex = -1;
  input.setAttribute('switch', '');
  input.style.display = 'none';
  label.appendChild(input);
  let touch = null;
  let timer;
  const away = () => { clearTimeout(timer); label.remove(); };
  const listen = (name, work, passive = true) => globalThis.addEventListener(name, work, { capture: true, passive });

  listen('pointerdown', event => {
    if (event.target === label) return; // a quick second tap, on the label still waiting for the first one's click
    away();
    const host = event.pointerType !== 'mouse' && event.isPrimary ? wants(event.target) : null;
    touch = host ? { host, target: event.target, x: event.clientX, y: event.clientY } : null;
  });
  listen('pointercancel', () => { touch = null; });
  listen('pointerup', event => {
    if (!touch || event.pointerType === 'mouse' || !touch.host.isConnected || event.target === label) return;
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > TICK_SLIP) { touch = null; return; }
    place(label, touch.host, touch.x, touch.y);
    clearTimeout(timer);
    timer = setTimeout(away, TICK_LIFE);
  });
  listen('click', event => {
    // The switch being turned: the page has nothing to do with it.
    if (event.target === input) { event.stopImmediatePropagation(); return; }
    if (event.target !== label || !touch) return;
    const { host, target } = touch;
    let stopped = false;
    // The page sees the tap where the finger was. Its «do nothing else» is kept here: said to the browser, it would
    // stop the switch too.
    Object.defineProperties(event, {
      target: { configurable: true, get: () => target },
      preventDefault: { configurable: true, value: () => { stopped = true; } },
      defaultPrevented: { configurable: true, get: () => stopped }
    });
    felt();
    setTimeout(() => {
      away();
      // A label with a switch in it keeps the click from its link: the page follows it itself.
      if (!stopped && host.localName === 'a' && host.hash) location.hash = host.hash;
    }, 0);
  }, false);
  // The button may have been drawn anew by its own click: the switch must be on the page to tick.
  globalThis.addEventListener('click', () => { if (touch && timer && !label.isConnected) document.body.appendChild(label); });
  for (const name of ['input', 'change']) listen(name, event => { if (event.target === input) event.stopImmediatePropagation(); });
}

function place(label, host, x, y) {
  const box = host.getBoundingClientRect();
  const style = label.style;
  style.cssText = 'position:fixed;left:0;top:0;width:100px;height:100px;display:block;margin:0;padding:0;border:0;opacity:0;z-index:2147483647;transform:none;pointer-events:auto;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none';
  host.appendChild(label);
  // «Fixed» counts from an ancestor that is moved or scaled: where 0,0 landed is measured and put right. The label
  // never reaches past its button, or it would take a tap meant for the one next to it.
  const zero = label.getBoundingClientRect();
  const scale = zero.width / 100 || 1;
  const left = Math.max(box.left, x - TICK_SIZE / 2);
  const top = Math.max(box.top, y - TICK_SIZE / 2);
  style.left = `${(left - zero.left) / scale}px`;
  style.top = `${(top - zero.top) / scale}px`;
  style.width = `${Math.max(2, Math.min(box.right, x + TICK_SIZE / 2) - left) / scale}px`;
  style.height = `${Math.max(2, Math.min(box.bottom, y + TICK_SIZE / 2) - top) / scale}px`;
}

/* The show of a button that was switched. `kind`:
     up      the arrow takes off, a new one comes from below, sparks fly, the count rolls up («Продвинуть»)
     down    it sinks a little and comes back, the count rolls down
     drop    a bookmark, a heart: falls into its place, a ring goes out from it
     out     it lets go: gets smaller for a moment
   Drawn over the button by Web Animations and a short-lived element (.fx in styles.css). */
const FX_SPRING = 'cubic-bezier(.3, 1.6, .45, 1)';
export function tapFx(button, kind, countBefore = '') {
  const mark = button?.querySelector?.('.rail-icon, .pact-ico, .fx-host') || button;
  const drawing = mark?.querySelector?.('svg');
  if (!drawing || typeof drawing.animate !== 'function' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  if (kind === 'up' || kind === 'drop') {
    mark.querySelector(':scope > .fx')?.remove();
    const show = document.createElement('span');
    show.className = `fx fx-${kind}`;
    show.setAttribute('aria-hidden', 'true');
    const rays = kind === 'up' ? 10 : 7;
    show.innerHTML = `<i class="fx-ring"></i>${Array.from({ length: rays }, (_, index) => `<i class="fx-ray" style="--a:${Math.round(index * 360 / rays + (index % 2 ? 9 : -5))}deg;--d:${index % 2 ? 34 : 46}px;--s:${index % 3 ? 6 : 9}px"></i>`).join('')}`;
    if (kind === 'up') { const ghost = drawing.cloneNode(true); ghost.classList.add('fx-ghost'); show.appendChild(ghost); }
    mark.appendChild(show);
    setTimeout(() => show.remove(), 900);
  }
  const moves = {
    up: [[{ transform: 'translateY(90%) scale(.3)', opacity: 0 }, { transform: 'translateY(-24%) scale(1.42)', opacity: 1, offset: 0.46 }, { transform: 'translateY(5%) scale(.9)', offset: 0.74 }, { transform: 'none' }], 620],
    down: [[{ transform: 'none' }, { transform: 'translateY(26%) scale(.82)', offset: 0.35 }, { transform: 'none' }], 340],
    drop: [[{ transform: 'translateY(-70%) scale(1.4)', opacity: 0.2 }, { transform: 'translateY(6%) scale(1.12, .84)', opacity: 1, offset: 0.45 }, { transform: 'scale(.95, 1.08)', offset: 0.7 }, { transform: 'none' }], 480],
    out: [[{ transform: 'none' }, { transform: 'scale(.72)', offset: 0.4 }, { transform: 'none' }], 300]
  }[kind];
  if (moves) drawing.animate(moves[0], { duration: moves[1], easing: 'cubic-bezier(.2, .8, .2, 1)' });
  // The count: the old number leaves the way the arrow went, the new one follows it.
  const count = [...button.children].find(child => child.localName === 'b');
  if (count && countBefore && count.textContent !== countBefore && (kind === 'up' || kind === 'down')) {
    const way = kind === 'up' ? -1 : 1;
    const old = document.createElement('b');
    old.className = 'fx-old';
    old.setAttribute('aria-hidden', 'true');
    old.textContent = countBefore;
    count.style.position = 'relative';
    count.appendChild(old);
    old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${way * 90}%)`, opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    const text = count.firstChild;
    if (text?.nodeType === 3) {
      const now = document.createElement('span');
      now.className = 'fx-new';
      text.replaceWith(now);
      now.appendChild(text);
      now.animate([{ transform: `translateY(${way * -90}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: FX_SPRING, delay: 60, fill: 'backwards' });
      setTimeout(() => { old.remove(); if (now.isConnected) now.replaceWith(text); }, 480);
    }
  }
}

/* A drawing that draws itself: the icon at the head of a window or of an empty page appears line by line, as if by
   a pen. Shapes without a line (filled ones) just come up. */
export function drawIn(root, selector = '.hero-icon svg, .boost-mark svg, .end-icon svg, .empty > svg') {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  for (const drawing of root?.querySelectorAll?.(selector) || []) {
    [...drawing.querySelectorAll('path, circle, rect, line, polyline')].slice(0, 12).forEach((shape, index) => {
      if (typeof shape.animate !== 'function') return;
      const timing = { duration: 620, delay: 90 + index * 70, easing: 'cubic-bezier(.45, 0, .15, 1)', fill: 'backwards' };
      const length = getComputedStyle(shape).stroke === 'none' ? 0 : shape.getTotalLength?.() || 0;
      if (length > 1) shape.animate([{ strokeDasharray: `${length} ${length}`, strokeDashoffset: length }, { strokeDasharray: `${length} ${length}`, strokeDashoffset: 0 }], timing);
      else shape.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    });
  }
}

// A number that changed counts up (or down) to what it is now, in the place where it stands.
export function rollNumber(element, from, to, time = 700) {
  if (!element || from === to || !Number.isFinite(from) || !Number.isFinite(to) || typeof requestAnimationFrame !== 'function') return;
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
  const start = performance.now();
  const step = now => {
    const share = Math.min(1, (now - start) / time);
    if (!element.isConnected) return;
    element.textContent = String(Math.round(from + (to - from) * (1 - (1 - share) ** 3)));
    if (share < 1) requestAnimationFrame(step);
  };
  element.textContent = String(from);
  requestAnimationFrame(step);
}
