/* What just happened, in the middle of the screen, the way a phone shows a payment or Face ID: a ring turns while
   the work goes on, closes, and a tick is drawn in it with a word under it, «Опубликовано». It takes about a
   second, lets every tap through and never asks for one. Longer words and errors with something to read go to the
   line at the top instead (toast in app.js).

   hudWait(text)  the ring; { progress: () => 0…1 } makes it a filling one
   hudDone(text)  the ring closes into a tick, a coin (sparks) or a bin (something deleted)
   hudFail(text)  the ring turns into a cross and shakes its head
   hudAside()     the work takes long: the ring flies up to the bar that goes on showing it

   The card is a popover: it stands over any open window. Where there is none, and in the tests' small page, every
   function says false and the caller uses the line at the top. */

const HUD_ROUND = 188.5; // the length of the ring, 2π·30
const HUD_MIN = 320; // a ring that came is seen turning at least this long
const HUD_HOLD = { done: 1080, fail: 1500 }; // from the mark's first frame to the way out
const HUD_LEAVE = 220;
let hudCard = null;
let hudState = '';
let hudSince = 0;
let hudTimers = [];
let hudProgress = null;

const HUD_MARKS = {
  check: '<path class="hud-draw" pathLength="1" d="M23.5 37.2l8.4 8.3 17-18.6"/>',
  cross: '<path class="hud-draw" pathLength="1" d="M27 27l18 18"/><path class="hud-draw two" pathLength="1" d="M45 27L27 45"/>',
  bin: '<path class="hud-draw" pathLength="1" d="M27.5 31.5l1.6 16.6a2.6 2.6 0 0 0 2.6 2.4h8.6a2.6 2.6 0 0 0 2.6-2.4l1.6-16.6"/><path class="hud-lid" d="M24.5 29.5h23M32.5 29.5v-2.4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2.4"/>',
  coin: '<path class="hud-star" d="M36 21.5c1.5 8.9 4.6 12 13.5 13.7v1.6c-8.9 1.7-12 4.8-13.5 13.7-1.5-8.9-4.6-12-13.5-13.7v-1.6C31.4 33.5 34.5 30.4 36 21.5z"/>'
};

const hudWorks = () => typeof document.createElement === 'function' && Boolean(document.body?.appendChild) && typeof document.body.animate === 'function';

function hudElement() {
  if (hudCard?.isConnected) return hudCard;
  hudCard = document.createElement('div');
  hudCard.id = 'hud';
  hudCard.setAttribute('role', 'status');
  hudCard.setAttribute('aria-live', 'polite');
  if ('popover' in hudCard) hudCard.popover = 'manual';
  hudCard.innerHTML = '<div class="hud-card"><span class="hud-mark"><i class="hud-wave"></i><svg viewBox="0 0 72 72" aria-hidden="true"><defs><linearGradient id="hud-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2e63"/><stop offset=".55" stop-color="#ff5f3d"/><stop offset="1" stop-color="#ffb03b"/></linearGradient></defs><circle class="hud-track" cx="36" cy="36" r="30"/><g class="hud-turn"><circle class="hud-arc" cx="36" cy="36" r="30"/></g><circle class="hud-disc" cx="36" cy="36" r="32.5"/><g class="hud-sign"></g></svg></span><b class="hud-text"></b></div>';
  document.body.appendChild(hudCard);
  return hudCard;
}

function hudClock(work, time) {
  hudTimers.push(setTimeout(work, time));
}
function hudStop() {
  hudTimers.forEach(clearTimeout);
  hudTimers = [];
  clearInterval(hudProgress);
  hudProgress = null;
}

// The card comes, or changes what it shows where it stands.
function hudShow(state, text) {
  const card = hudElement();
  const fresh = !hudState;
  if (fresh || state !== 'wait') {
    // Over a window that opened since: a popover shown last stands on top.
    try { if (fresh || !card.matches(':popover-open')) { if (card.matches(':popover-open')) card.hidePopover(); card.showPopover?.(); } } catch {}
  }
  if (fresh) { hudSince = Date.now(); card.classList.remove('shown'); void card.offsetWidth; }
  hudState = state;
  card.dataset.state = state;
  card.classList.remove('leaving', 'aside');
  card.classList.add('shown');
  const words = card.querySelector('.hud-text');
  if (words.textContent !== text) {
    words.textContent = text;
    words.hidden = !text;
    if (text && !fresh) words.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
  return card;
}

export const hudBusy = () => hudState === 'wait';

export function hudWait(text = '', { progress = null } = {}) {
  if (!hudWorks()) return false;
  hudStop();
  const card = hudShow('wait', text);
  const arc = card.querySelector('.hud-arc');
  card.classList.toggle('filling', Boolean(progress));
  card.querySelector('.hud-sign').innerHTML = '';
  card.removeAttribute('data-mark');
  if (progress) {
    const draw = () => { arc.style.strokeDashoffset = String(HUD_ROUND * (1 - Math.min(0.97, Math.max(0.06, progress())))); };
    draw();
    hudProgress = setInterval(draw, 120);
  } else arc.style.strokeDashoffset = '';
  // Nothing is waited for longer than this in silence: the page has its own signs by then.
  hudClock(() => hudClear(), 20000);
  return true;
}

function hudMark(state, text, mark) {
  if (!hudWorks()) return false;
  const waited = hudState === 'wait' ? Date.now() - hudSince : 0;
  const finish = () => {
    hudStop();
    const card = hudShow(state, text);
    card.classList.remove('filling');
    card.dataset.mark = mark;
    card.querySelector('.hud-sign').innerHTML = HUD_MARKS[mark] || HUD_MARKS.check;
    card.querySelector('.hud-arc').style.strokeDashoffset = '0';
    hudClock(() => hudClear(), HUD_HOLD[state] + Math.max(0, text.length - 24) * 16);
  };
  // A ring that has only just come turns a moment before it closes.
  if (waited && waited < HUD_MIN) { hudStop(); hudClock(finish, HUD_MIN - waited); } else finish();
  return true;
}

export const hudDone = (text = '', mark = 'check') => hudMark('done', text, mark);
export const hudFail = (text = '') => hudMark('fail', text, 'cross');

export function hudClear(way = 'leaving') {
  hudStop();
  if (!hudState || !hudCard) return;
  hudState = '';
  hudCard.classList.add(way);
  hudCard.classList.remove('shown');
  hudClock(() => {
    try { hudCard.hidePopover?.(); } catch {}
    hudCard.classList.remove('leaving', 'aside', 'filling');
    hudCard.removeAttribute('data-state');
    hudCard.removeAttribute('data-mark');
    hudCard.querySelector('.hud-text').textContent = '';
    hudCard.querySelector('.hud-arc').style.strokeDashoffset = '';
  }, way === 'aside' ? 360 : HUD_LEAVE);
}
export const hudAside = () => { if (hudState === 'wait') hudClear('aside'); };
