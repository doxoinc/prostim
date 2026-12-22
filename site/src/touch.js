/* What a finger sees at once when it taps: the small show of a button that was switched on (an arrow that takes off,
   a bookmark that lands), a drawing that draws itself, a number that counts.

   Nothing here may be put under the finger. Safari looks up what was tapped twice, when the finger lifts and again
   before the click, and drops the tap when it finds another element the second time. A see-through switch that ticked
   the iPhone from there (iOS 26.5 lets only a finger turn one) cost people every second tap: it is gone. */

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
