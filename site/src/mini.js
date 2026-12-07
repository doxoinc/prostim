/* The mini window: a task running on this phone, as a small live picture over other apps (picture in picture).
   Safari freezes a page it does not show, and with it the phone's Linux and the AI working in it. A page whose
   video plays in a picture-in-picture window goes on running: measured on an iPhone with /lab/background.html,
   on the Home Screen, with the window pushed to a tab at the screen's edge and with the screen off.
   The picture is a canvas the page draws — the project, the task, what the AI does now, the time — streamed
   into a muted video. Safari opens the window only from the person's tap, on a video that already plays, so the
   video is made ready while a task of this phone runs (miniPrepare) and the tap opens it (miniToggle). Coming
   back to dotop closes the window, as an app's own player comes back into the app.
   Leaving Safari while a task of this phone works opens the window by itself (miniAuto) where Safari lets a page
   do that. Safari opens a window only for something the person did: inside a touch's own handler, or within 5 s
   of the last tap (WebKit's transient activation). And it pauses a silent video the moment the page is hidden,
   before the page hears of it, so «hidden» is the last chance, not the first. The window is asked for at the
   earliest moments of leaving, each in turn (miniLeave):
   - the system takes a touch that began at the bottom edge (touchcancel): the swipe home or to the app switcher
     has begun, Safari is still in front and the video still plays;
   - the page loses focus (window blur): WebKit says so before it hides the page and pauses the video;
   - the page is hidden (visibilitychange).
   Each try goes into the journal (clock.js) with what Safari had then. Where none of them may, the button in the
   task opens the window. */
import { translateText } from './i18n.js';
import { clockEvery, clockLater, clockCancel, clockNote } from './clock.js';

const MINI_WIDTH = 640;
const MINI_HEIGHT = 400;
// Two pictures a second: the time and the turning mark move, and a phone whose Linux works has its CPU for that.
const MINI_FRAME_MS = 500;
const miniState = { canvas: null, video: null, shown: '', run: null, timer: 0, listeners: new Set(), auto: null, opened: '', how: '', edge: new Map(), opens: 0 };
// A touch that begins this close to the bottom of the page may be the system's swipe home.
const MINI_EDGE = 72;
const miniT = text => translateText(text);

export function miniSupported() {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement !== 'function' || typeof HTMLVideoElement !== 'function') return false;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  return typeof HTMLVideoElement.prototype.webkitSetPresentationMode === 'function' || (document.pictureInPictureEnabled === true && typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function');
}

const miniInPip = () => Boolean(miniState.video && (document.pictureInPictureElement === miniState.video || miniState.video.webkitPresentationMode === 'picture-in-picture'));
// The task in the window, or '' when the window is closed.
export const miniShown = () => (miniInPip() ? miniState.shown : '');
export function onMiniChange(listener) {
  miniState.listeners.add(listener);
  return () => miniState.listeners.delete(listener);
}
const miniTell = () => { for (const listener of miniState.listeners) listener(miniShown()); };

// The video plays from the start, small and out of the way: Safari opens the window only on a video with frames.
export function miniPrepare() {
  if (miniState.video || !miniSupported()) return;
  const canvas = document.createElement('canvas');
  canvas.width = MINI_WIDTH;
  canvas.height = MINI_HEIGHT;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  video.className = 'mini-video';
  miniState.canvas = canvas;
  miniState.video = video;
  miniDraw();
  video.srcObject = canvas.captureStream(4);
  document.body.appendChild(video);
  video.play().catch(() => {});
  for (const name of ['webkitpresentationmodechanged', 'enterpictureinpicture', 'leavepictureinpicture']) {
    video.addEventListener(name, () => {
      if (!miniInPip()) miniStop();
      const shown = miniShown();
      if (shown !== miniState.opened) clockNote(shown ? `mini window open (${miniState.how})` : 'mini window closed');
      if (shown && !miniState.opened) miniState.opens += 1;
      miniState.opened = shown;
      miniTell();
    });
  }
}

// What the window shows: { name, prompt, status, line, asking, createdAt, finishedAt } of the task it was opened for.
export function miniUpdate(id, run) {
  if (id !== miniState.shown || !run) return;
  miniState.run = run;
  if (miniInPip()) miniDraw();
}

function miniStop() {
  clockCancel(miniState.timer);
  miniState.timer = 0;
}

export function miniClose() {
  const video = miniState.video;
  if (!miniInPip() || !video) return;
  if (video.webkitPresentationMode === 'picture-in-picture' && typeof video.webkitSetPresentationMode === 'function') video.webkitSetPresentationMode('inline');
  else document.exitPictureInPicture?.().catch(() => {});
  miniStop();
}

/* Opens the window for a task, or closes it when it shows that task. Called straight from the tap: no await
   before the window opens. Returns 'opened' or 'closed', or a promise of it where only the standard API exists. */
export function miniToggle(id, run, how = 'button') {
  if (miniInPip() && miniState.shown === id) {
    miniClose();
    return 'closed';
  }
  miniPrepare();
  const video = miniState.video;
  if (!video) throw new Error(miniT('Этот браузер не умеет мини-окно'));
  miniState.shown = id;
  miniState.run = run || null;
  miniState.how = how;
  miniDraw();
  clockCancel(miniState.timer);
  miniState.timer = clockEvery(miniDraw, MINI_FRAME_MS);
  video.play().catch(() => {});
  if (typeof video.webkitSupportsPresentationMode === 'function' && video.webkitSupportsPresentationMode('picture-in-picture')) {
    video.webkitSetPresentationMode('picture-in-picture');
    return 'opened';
  }
  return video.requestPictureInPicture().then(() => 'opened', error => { miniStop(); throw error; });
}

const miniPad = value => String(value).padStart(2, '0');
function miniElapsed(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  return hours ? `${hours}:${miniPad(Math.floor(seconds / 60) % 60)}:${miniPad(seconds % 60)}` : `${Math.floor(seconds / 60)}:${miniPad(seconds % 60)}`;
}

// Words that fit the width, cut into at most `lines` lines; the last one ends with «…» when the text goes on.
function miniWrap(g, text, width, lines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out = [];
  let line = '';
  for (let at = 0; at < words.length; at += 1) {
    const next = line ? `${line} ${words[at]}` : words[at];
    if (g.measureText(next).width <= width) { line = next; continue; }
    if (line) out.push(line);
    line = words[at];
    if (out.length === lines) { line = ''; break; }
  }
  if (line && out.length < lines) out.push(line);
  const cut = out.join(' ').split(' ').length < words.length;
  if (cut && out.length) {
    let last = out[out.length - 1];
    while (last && g.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    out[out.length - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

const MINI_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const miniActive = status => ['waiting', 'sent', 'queued', 'running'].includes(status);

function miniDraw() {
  const canvas = miniState.canvas;
  const g = canvas?.getContext('2d');
  if (!g) return;
  const run = miniState.run;
  const now = Date.now();
  const active = !run || miniActive(run.status);
  const failed = run && ['error', 'interrupted', 'cancelled'].includes(run.status);
  g.fillStyle = '#0d1117';
  g.fillRect(0, 0, MINI_WIDTH, MINI_HEIGHT);
  // The mark: a turning arc while the task works, a check when it is done, a cross when it stopped.
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = failed ? '#ff8f80' : active ? '#8b7bff' : '#3fb950';
  g.beginPath();
  if (active) {
    const turn = (now / 700) % (Math.PI * 2);
    g.arc(62, 62, 24, turn, turn + Math.PI * 1.4);
  } else if (failed) {
    g.moveTo(48, 48); g.lineTo(76, 76); g.moveTo(76, 48); g.lineTo(48, 76);
  } else {
    g.moveTo(46, 63); g.lineTo(57, 74); g.lineTo(79, 50);
  }
  g.stroke();
  g.textBaseline = 'middle';
  g.fillStyle = '#e6edf3';
  g.font = `700 34px ${MINI_FONT}`;
  const time = run?.createdAt ? miniElapsed((run.finishedAt || now) - run.createdAt) : '';
  g.textAlign = 'right';
  if (time) g.fillText(time, MINI_WIDTH - 32, 62);
  const timeWidth = time ? g.measureText(time).width + 24 : 0;
  g.textAlign = 'left';
  const title = run?.name ? `dotop · ${run.name}` : 'dotop';
  g.fillText(miniWrap(g, title, MINI_WIDTH - 140 - timeWidth, 1)[0] || 'dotop', 106, 62);
  g.textBaseline = 'alphabetic';
  g.font = `500 34px ${MINI_FONT}`;
  g.fillStyle = '#c9d1d9';
  const prompt = miniWrap(g, run?.prompt || '', MINI_WIDTH - 64, 2);
  prompt.forEach((text, at) => g.fillText(text, 32, 160 + at * 44));
  // What the AI does now: the line that changes, in the accent colour, at the bottom.
  g.font = `600 36px ${MINI_FONT}`;
  g.fillStyle = failed ? '#ff8f80' : active ? '#b4a9ff' : '#3fb950';
  const status = run ? (run.asking && active ? miniT('Ждёт твоего ответа') : run.line || '') : miniT('Задача идёт');
  const said = miniWrap(g, status, MINI_WIDTH - 64, 2);
  said.forEach((text, at) => g.fillText(text, 32, MINI_HEIGHT - 46 - (said.length - 1 - at) * 46));
}

/* The task the window opens for by itself when the person leaves Safari: `pick` gives { id, run } of a task that
   works on this phone now, or null (a Linux and an agent that only wait open nothing). */
export function miniAuto(pick) {
  miniState.auto = pick;
}

function miniLeave(trigger) {
  if (!miniState.auto || miniInPip() || !miniState.video) return;
  let chosen = null;
  try { chosen = miniState.auto(); } catch {}
  if (!chosen?.id) return;
  const video = miniState.video;
  // What Safari had at that moment: whether the last tap is recent enough, and whether it already paused the video.
  const before = `${trigger}; recent touch ${globalThis.navigator?.userActivation ? String(navigator.userActivation.isActive) : '?'}; video ${video.paused ? 'paused' : 'playing'}`;
  const opens = miniState.opens;
  clockNote(`mini window asked (${before})`);
  // A second ask while Safari still opens the window from the first is ignored by Safari, so each moment may ask.
  try {
    Promise.resolve(miniToggle(chosen.id, chosen.run, trigger)).catch(error => { miniStop(); clockNote(`mini window did not open by itself (${before}): ${error?.message || error}`); });
  } catch (error) { clockNote(`mini window did not open by itself (${before}): ${error?.message || error}`); return; }
  // Safari says nothing when it does not open it: the window is open in a moment, or it was not allowed.
  clockLater(() => {
    if (!miniInPip()) {
      if (miniState.shown === chosen.id) miniStop();
      if (miniState.opens === opens) clockNote(`mini window did not open by itself (${before})`);
      return;
    }
    // Open, but the person stayed (a long press at the bottom, the address bar and back): it goes again.
    if (trigger !== 'hidden' && miniState.how === trigger && document.visibilityState === 'visible' && document.hasFocus?.()) miniClose();
  }, 2500);
}

// The touches that began at the bottom edge, while they last.
function miniTouchStart(event) {
  const bottom = (globalThis.innerHeight || 0) - Math.max(MINI_EDGE, (globalThis.innerHeight || 0) * 0.12);
  for (const touch of event.changedTouches || []) if (touch.clientY >= bottom) miniState.edge.set(touch.identifier, Date.now());
}
function miniTouchEnd(event) {
  let edge = false;
  for (const touch of event.changedTouches || []) { edge ||= miniState.edge.has(touch.identifier); miniState.edge.delete(touch.identifier); }
  if (edge && event.type === 'touchcancel') miniLeave('swipe');
}

// Leaving: the window of a working task, where Safari allows it. Back in dotop: it is not needed on screen.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('touchstart', miniTouchStart, { capture: true, passive: true });
  document.addEventListener('touchend', miniTouchEnd, { capture: true, passive: true });
  document.addEventListener('touchcancel', miniTouchEnd, { capture: true, passive: true });
  globalThis.addEventListener?.('blur', () => {
    // Focus gone into a frame of the page (a preview) is not leaving.
    if (document.activeElement?.tagName === 'IFRAME') return;
    miniLeave('blur');
  });
  // Focus back without leaving (a share sheet, a system alert, the app switcher and back): the window it opened goes.
  globalThis.addEventListener?.('focus', () => {
    if (document.visibilityState === 'visible' && ['blur', 'swipe'].includes(miniState.how)) miniClose();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') miniClose();
    else miniLeave('hidden');
  });
}
