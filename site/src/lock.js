// The lock screen of dotop on a phone. After the quiet time chosen in the settings the page goes black (on an
// OLED screen, as good as off) and a panel over the whole site takes every touch: a phone in a pocket or on a
// table presses nothing while the AI works. It locks by itself only while an AI task runs: reading the feed with
// nothing at work, the page never locks (the person can still lock it at once from the settings). A tap shows the clock, what the AI is doing and the way in — a
// slide or a four-digit code. The screen itself may stay awake (Screen Wake Lock), so the page keeps its
// connection and the tasks go on; a page the system put to sleep pauses until it is opened again.
//
// The code guards against stray touches and other people's eyes; it lives only on this device, as a salted
// hash. Whoever forgets it signs out of the account on this device, which wipes it, and signs in again.
import { icon, logoMark } from './icons.js';
import { escapeHtml } from './state.js';
import { uiLocale } from './i18n.js';

export const LOCK_KEY = 'dotop-lock';
const LOCKED_KEY = 'dotop-locked';
export const LOCK_TIMES = [0, 30, 60, 120, 300];
const LOCK_LOOK = 15000;           // the lit screen goes black again after this long without a touch
const LOCK_TRIES = 5;              // wrong codes in a row before a pause
const LOCK_PAUSE = 30000;
const lockDefaults = { after: 0, way: 'swipe', pin: '', salt: '', awake: false };

let lockOptions = { ...lockDefaults };
let lockStage = 'off';             // off · dim (black) · lit (clock and the way in) · setup (a new code)
let lockRoot = null;
let lockQuiet = null;
let lockDarken = null;
let lockClock = null;
let lockSentinel = null;
let lockSince = 0;
let lockEntered = '';
let lockTries = 0;
let lockPausedUntil = 0;
let lockForgot = false;
let lockSetup = null;              // { first, done(saved) } while a new code is chosen
let lockThemeColor = '';
let lockLitAt = 0;
let lockHiddenAt = 0;
let lockReturnAt = 0;              // when the page came back and locked on what it knew before it slept
let lockHooks = { tasks: () => [], haptic: () => {}, signOut: () => {}, store: null };

const lockStore = () => lockHooks.store || globalThis.localStorage;

export function lockSettings() {
  return { ...lockOptions };
}

function readLockOptions() {
  try {
    const saved = JSON.parse(lockStore()?.getItem(LOCK_KEY) || '{}') || {};
    return {
      after: LOCK_TIMES.includes(Number(saved.after)) ? Number(saved.after) : 0,
      way: saved.way === 'pin' && /^[0-9a-f]{64}$/.test(saved.pin || '') ? 'pin' : 'swipe',
      pin: /^[0-9a-f]{64}$/.test(saved.pin || '') ? saved.pin : '',
      salt: typeof saved.salt === 'string' ? saved.salt.slice(0, 64) : '',
      awake: saved.awake === true
    };
  } catch { return { ...lockDefaults }; }
}

export function saveLockSettings(patch) {
  lockOptions = { ...lockOptions, ...patch };
  if (lockOptions.way === 'pin' && !lockOptions.pin) lockOptions.way = 'swipe';
  try { lockStore()?.setItem(LOCK_KEY, JSON.stringify(lockOptions)); } catch {}
  lockKeepAwake();
  lockRestart();
  return lockSettings();
}

// Signing out of the account wipes the code with it.
export function forgetLockCode() {
  saveLockSettings({ way: 'swipe', pin: '', salt: '' });
  try { globalThis.sessionStorage?.removeItem(LOCKED_KEY); } catch {}
}

export const wakeLockSupported = () => typeof globalThis.navigator?.wakeLock?.request === 'function';

async function lockHash(code, salt) {
  const text = `${salt}:${code}`;
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  // Without WebCrypto (an http page): a plain 64-hex mix, enough for a guard against stray touches.
  let hash = '';
  for (let round = 0; round < 8; round += 1) {
    let value = 2166136261 ^ round;
    for (const char of text + round) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
    hash += value.toString(16).padStart(8, '0');
  }
  return hash;
}

/* Keeping the screen on: while the page is open and visible, if the person asked for it. The system drops
   the lock when the page hides; it is taken again when the page comes back. */
async function lockKeepAwake() {
  const want = lockOptions.awake && globalThis.document?.visibilityState === 'visible';
  if (!want) { const sentinel = lockSentinel; lockSentinel = null; await sentinel?.release?.().catch?.(() => {}); return; }
  if (lockSentinel || !wakeLockSupported()) return;
  try {
    lockSentinel = await navigator.wakeLock.request('screen');
    lockSentinel.addEventListener?.('release', () => { lockSentinel = null; });
  } catch { lockSentinel = null; }
}

/* The quiet time: every touch, key or scroll starts it again. A video playing with sound counts as watching.
   With no AI task running the quiet time that ran out waits: the lock comes only once a task starts and the
   page stays quiet for the chosen time from then on (lockTasksChanged). */
function lockRestart() {
  clearTimeout(lockQuiet);
  lockQuiet = null;
  if (lockStage !== 'off' || !lockOptions.after || globalThis.document?.visibilityState !== 'visible') return;
  lockQuiet = setTimeout(lockIfQuiet, lockOptions.after * 1000);
}

function lockIfQuiet() {
  const watching = [...document.querySelectorAll('video, audio')].some(media => !media.paused && !media.muted && !media.ended);
  if (watching) { lockRestart(); return; }
  if (!lockBusy()) { lockQuiet = null; return; }
  lockNow();
}

function lockActivity(event) {
  if (lockStage === 'off') { lockRestart(); return; }
  // While locked nothing reaches the site: keys go only to the code.
  if (event.type === 'keydown') {
    event.preventDefault();
    event.stopPropagation();
    if (lockStage === 'dim') lockLight();
    else if (/^[0-9]$/.test(event.key)) lockDigit(event.key);
    else if (event.key === 'Backspace') lockBack();
    lockSoon();
  }
}

export function lockNow() {
  if (!lockRoot || lockStage !== 'off') return;
  clearTimeout(lockQuiet);
  lockSince = Date.now();
  lockEntered = '';
  lockForgot = false;
  document.activeElement?.blur?.();
  for (const media of document.querySelectorAll('video, audio')) if (!media.paused && !media.muted) media.pause();
  if (lockOptions.way === 'pin') { try { globalThis.sessionStorage?.setItem(LOCKED_KEY, '1'); } catch {} }
  const meta = document.querySelector('meta[name="theme-color"]');
  lockThemeColor = meta?.getAttribute('content') || '';
  meta?.setAttribute('content', '#000000');
  document.documentElement.classList.add('locked');
  lockStage = 'dim';
  lockDraw();
  lockClock = setInterval(lockTick, 15000);
}

function lockLight() {
  if (lockStage !== 'dim') return;
  lockStage = 'lit';
  lockLitAt = Date.now();
  lockHooks.haptic('soft');
  lockDraw();
  lockSoon();
}

function lockDim() {
  if (lockStage !== 'lit' || lockSetup) return;
  lockStage = 'dim';
  lockEntered = '';
  lockForgot = false;
  lockDraw();
}

function lockSoon() {
  clearTimeout(lockDarken);
  if (lockStage === 'lit' && !lockSetup) lockDarken = setTimeout(lockDim, LOCK_LOOK);
}

function lockOpen() {
  lockReturnAt = 0;
  clearTimeout(lockDarken);
  clearInterval(lockClock);
  lockStage = 'off';
  lockEntered = '';
  lockTries = 0;
  lockForgot = false;
  try { globalThis.sessionStorage?.removeItem(LOCKED_KEY); } catch {}
  document.documentElement.classList.remove('locked');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && lockThemeColor) meta.setAttribute('content', lockThemeColor);
  lockRoot.classList.add('leaving');
  setTimeout(() => { if (lockStage === 'off') { lockRoot.hidden = true; lockRoot.className = 'lock'; lockRoot.innerHTML = ''; } }, 260);
  lockHooks.haptic('success');
  lockRestart();
}

/* What the lock shows. */
function lockTime() {
  const now = new Date();
  return {
    time: now.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }),
    date: now.toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' })
  };
}

function lockWork() {
  const tasks = (lockHooks.tasks() || []).filter(Boolean);
  const running = tasks.filter(task => ['waiting', 'sent', 'queued', 'running'].includes(task.status));
  const finished = tasks.filter(task => ['done', 'error', 'cancelled'].includes(task.status) && (task.finishedAt || 0) >= lockSince);
  return { running, finished, asking: running.filter(task => task.asking) };
}

// Locking is for the time the AI works. A task that waits for a computer which is off does nothing yet: it may wait
// for hours, and the feed stays open meanwhile (the lock screen still lists it).
function lockBusy() {
  return lockWork().running.some(task => task.status !== 'waiting');
}

// How long after coming back the page still trusts news that its tasks ended while it slept.
const LOCK_STALE = 15000;

function lockTaskLine(task, mark) {
  return `<li class="lock-task ${mark}"><i class="lock-dot" aria-hidden="true"></i><span><b>${escapeHtml(task.name || 'Проект')}</b><small>${escapeHtml(String(task.prompt || '').slice(0, 90))}</small></span>${mark === 'asking' ? '<em>Ждёт ответа</em>' : mark === 'done' ? '<em>Готово</em>' : mark === 'error' ? '<em>Ошибка</em>' : ''}</li>`;
}

function lockWorkHtml() {
  const { running, finished, asking } = lockWork();
  if (!running.length && !finished.length) return '';
  const head = asking.length ? 'ИИ ждёт твоего ответа' : running.length ? 'ИИ работает' : 'ИИ закончил';
  const lines = [
    ...running.slice(0, 3).map(task => lockTaskLine(task, task.asking ? 'asking' : 'running')),
    ...finished.slice(0, Math.max(0, 3 - Math.min(3, running.length))).map(task => lockTaskLine(task, task.status === 'done' ? 'done' : 'error'))
  ];
  return `<section class="lock-work${asking.length ? ' asking' : running.length ? ' busy' : ''}"><h2>${icon('sparkle')}<span>${head}</span></h2><ul>${lines.join('')}</ul></section>`;
}

function lockDots(count) {
  return `<div class="lock-dots" aria-hidden="true">${[0, 1, 2, 3].map(index => `<i class="${index < count ? 'on' : ''}"></i>`).join('')}</div>`;
}

function lockPadHtml() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
  return `<div class="lock-pad">${keys.map(key => key === '' ? '<span></span>' : key === 'back'
    ? `<button type="button" class="lock-key ghost" data-lock="back" aria-label="Стереть цифру">${icon('chevronLeft')}</button>`
    : `<button type="button" class="lock-key" data-lock="digit" data-digit="${key}">${key}</button>`).join('')}</div>`;
}

function lockWayHtml() {
  if (lockSetup) {
    return `<div class="lock-way code"><p class="lock-ask">${lockSetup.first ? 'Повтори код' : 'Придумай код из 4 цифр'}</p>${lockDots(lockEntered.length)}${lockPadHtml()}<button type="button" class="lock-link" data-lock="cancel-setup">Отмена</button></div>`;
  }
  if (lockOptions.way === 'pin') {
    const wait = Math.ceil((lockPausedUntil - Date.now()) / 1000);
    if (lockForgot) return `<div class="lock-way forgot"><p class="lock-ask">Код хранится только на этом устройстве. Выйди из аккаунта здесь — код сотрётся, а войдёшь снова своим паролем.</p><button type="button" class="lock-out" data-lock="sign-out">Выйти из аккаунта</button><button type="button" class="lock-link" data-lock="back-to-code">Назад</button></div>`;
    return `<div class="lock-way code"><p class="lock-ask">${wait > 0 ? `Подожди ${wait} с` : 'Введи код'}</p>${lockDots(lockEntered.length)}${lockPadHtml()}<button type="button" class="lock-link" data-lock="forgot">Забыл код?</button></div>`;
  }
  return `<div class="lock-way slide"><div class="lock-track" data-lock-track><button type="button" class="lock-knob" data-lock="knob" aria-label="Сдвинь, чтобы открыть">${icon('chevronRight')}</button><span class="lock-hint">Сдвинь, чтобы открыть</span></div></div>`;
}

function lockDraw() {
  if (!lockRoot) return;
  lockRoot.hidden = false;
  lockRoot.className = `lock ${lockStage}`;
  const { time, date } = lockTime();
  if (lockStage === 'dim') {
    // A small clock that moves a little each minute, so nothing burns into an OLED screen.
    const minute = Math.floor(Date.now() / 60000);
    const shift = `--lock-x:${(minute * 37) % 41 - 20}px;--lock-y:${(minute * 53) % 61 - 30}px`;
    const { running, asking } = lockWork();
    lockRoot.innerHTML = `<div class="lock-night" style="${shift}"><b>${escapeHtml(time)}</b>${running.length ? `<small>${asking.length ? 'ИИ ждёт ответа' : 'ИИ работает'}</small>` : ''}</div><p class="sr-only">Экран заблокирован. Коснись, чтобы открыть.</p>`;
    return;
  }
  lockRoot.innerHTML = `<div class="lock-glow" aria-hidden="true"></div><header class="lock-top"><span class="lock-logo">${logoMark}</span><span>dotop</span></header><div class="lock-clock"><b>${escapeHtml(time)}</b><small>${escapeHtml(date)}</small></div>${lockSetup ? '' : lockWorkHtml()}${lockWayHtml()}`;
  if (lockOptions.way === 'swipe' && !lockSetup) lockSlideBind();
}

function lockTick() {
  if (lockStage === 'off') return;
  if (lockStage === 'dim') { lockDraw(); return; }
  const clock = lockRoot.querySelector('.lock-clock b');
  if (clock) clock.textContent = lockTime().time;
  if (lockPausedUntil && lockOptions.way === 'pin' && !lockSetup) lockDraw();
}

// The AI's tasks changed: the lock shows it at once.
export function lockTasksChanged() {
  // Unlocked: a task that started after the quiet time ran out starts the quiet time again.
  if (lockStage === 'off') { if (!lockQuiet && lockBusy()) lockRestart(); return; }
  if (lockSetup) return;
  // Back from sleep it locked on tasks it last knew running; the fresh list says they ended meanwhile: it opens.
  // Later on a lock stays: a task that ends while the phone lies in a pocket opens nothing.
  if (lockReturnAt && Date.now() - lockReturnAt < LOCK_STALE && !lockBusy()) { lockOpen(); return; }
  if (lockStage === 'dim') { lockDraw(); return; }
  const old = lockRoot.querySelector('.lock-work');
  const html = lockWorkHtml();
  if (old) old.outerHTML = html || '';
  else if (html) lockRoot.querySelector('.lock-clock')?.insertAdjacentHTML('afterend', html);
}

/* The slide: the knob follows the finger; past most of the way it opens, short of it it springs back. */
function lockSlideBind() {
  const track = lockRoot.querySelector('[data-lock-track]');
  const knob = track?.querySelector('.lock-knob');
  if (!track || !knob) return;
  let start = null;
  let shift = 0;
  const room = () => Math.max(1, track.clientWidth - knob.offsetWidth - 8);
  const place = value => { shift = value; knob.style.transform = `translateX(${value}px)`; track.style.setProperty('--lock-fade', String(Math.max(0, 1 - value / (room() * 0.6)))); };
  knob.addEventListener('pointerdown', event => {
    event.preventDefault();
    start = event.clientX - shift;
    knob.setPointerCapture?.(event.pointerId);
    knob.classList.add('held');
    clearTimeout(lockDarken);
  });
  knob.addEventListener('pointermove', event => {
    if (start === null) return;
    place(Math.min(room(), Math.max(0, event.clientX - start)));
  });
  const release = () => {
    if (start === null) return;
    start = null;
    knob.classList.remove('held');
    if (shift >= room() * 0.86) { place(room()); lockOpen(); return; }
    knob.classList.add('back');
    place(0);
    setTimeout(() => knob.classList.remove('back'), 320);
    lockSoon();
  };
  knob.addEventListener('pointerup', release);
  knob.addEventListener('pointercancel', release);
  // Keys open it too: Enter or Space on the knob.
  knob.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); lockOpen(); } });
}

/* The code. */
function lockShake() {
  lockHooks.haptic('error');
  const dots = lockRoot.querySelector('.lock-dots');
  dots?.classList.remove('shake');
  void dots?.offsetWidth;
  dots?.classList.add('shake');
}

function lockRedrawCode() {
  const dots = lockRoot.querySelector('.lock-dots');
  if (dots) dots.outerHTML = lockDots(lockEntered.length);
}

async function lockDigit(digit) {
  if (lockStage !== 'lit' || lockForgot) return;
  if (!lockSetup && lockOptions.way !== 'pin') return;
  if (!lockSetup && Date.now() < lockPausedUntil) { lockShake(); return; }
  if (lockEntered.length >= 4) return;
  lockEntered += digit;
  lockHooks.haptic('select');
  lockRedrawCode();
  if (lockEntered.length < 4) return;
  const code = lockEntered;
  if (lockSetup) {
    if (!lockSetup.first) { lockSetup.first = code; lockEntered = ''; setTimeout(lockDraw, 120); return; }
    if (lockSetup.first !== code) { lockSetup.first = ''; lockEntered = ''; lockShake(); setTimeout(lockDraw, 420); return; }
    const salt = [...(globalThis.crypto?.getRandomValues?.(new Uint8Array(16)) || Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    saveLockSettings({ way: 'pin', pin: await lockHash(code, salt), salt });
    const done = lockSetup.done;
    lockSetup = null;
    lockOpen();
    done?.(true);
    return;
  }
  if (await lockHash(code, lockOptions.salt) === lockOptions.pin) { lockOpen(); return; }
  lockTries += 1;
  lockEntered = '';
  if (lockTries >= LOCK_TRIES) { lockTries = 0; lockPausedUntil = Date.now() + LOCK_PAUSE; }
  lockShake();
  setTimeout(() => { if (lockStage === 'lit') { lockRedrawCode(); const ask = lockRoot.querySelector('.lock-ask'); if (ask && Date.now() < lockPausedUntil) ask.textContent = `Подожди ${Math.ceil((lockPausedUntil - Date.now()) / 1000)} с`; } }, 420);
}

function lockBack() {
  if (!lockEntered) return;
  lockEntered = lockEntered.slice(0, -1);
  lockRedrawCode();
}

// A new code: asked twice on the lock's own keypad. Resolves true when it is saved.
export function chooseLockCode() {
  return new Promise(resolve => {
    if (!lockRoot) { resolve(false); return; }
    if (lockSetup) { resolve(false); return; }
    lockSetup = { first: '', done: resolve };
    lockEntered = '';
    lockSince = Date.now();
    document.activeElement?.blur?.();
    document.documentElement.classList.add('locked');
    lockStage = 'lit';
    lockDraw();
  });
}

function lockTap(event) {
  if (lockStage === 'dim') { event.preventDefault(); lockLight(); return; }
  // The touch that lit the screen ends on whatever is under it now: that is not a press.
  if (Date.now() - lockLitAt < 400) return;
  const button = event.target.closest?.('[data-lock]');
  lockSoon();
  if (!button) return;
  const what = button.dataset.lock;
  if (what === 'digit') lockDigit(button.dataset.digit);
  else if (what === 'back') lockBack();
  else if (what === 'forgot') { lockForgot = true; lockDraw(); }
  else if (what === 'back-to-code') { lockForgot = false; lockDraw(); }
  else if (what === 'sign-out') { forgetLockCode(); lockOpen(); lockHooks.signOut(); }
  else if (what === 'cancel-setup') { const done = lockSetup?.done; lockSetup = null; lockOpen(); done?.(false); }
}

export function initLock(hooks = {}) {
  if (lockRoot || typeof document?.createElement !== 'function') return;
  lockHooks = { ...lockHooks, ...hooks };
  lockOptions = readLockOptions();
  lockRoot = document.createElement('div');
  lockRoot.className = 'lock';
  lockRoot.hidden = true;
  lockRoot.setAttribute('role', 'dialog');
  lockRoot.setAttribute('aria-modal', 'true');
  lockRoot.setAttribute('aria-label', 'Экран заблокирован');
  document.body.appendChild(lockRoot);
  // The panel takes every touch: nothing under it scrolls, zooms or opens.
  lockRoot.addEventListener('click', lockTap);
  for (const type of ['touchmove', 'wheel', 'gesturestart', 'contextmenu']) lockRoot.addEventListener(type, event => event.preventDefault(), { passive: false });
  lockRoot.addEventListener('pointerdown', event => { if (lockStage === 'dim') { event.preventDefault(); lockLight(); } }, { passive: false });
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) window.addEventListener(type, lockActivity, { capture: true, passive: type !== 'keydown' });
  // Back after longer than the quiet time away (the phone slept, another app): it opens locked.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') lockHiddenAt = Date.now();
    else if (lockOptions.after && lockHiddenAt && Date.now() - lockHiddenAt >= lockOptions.after * 1000 && lockBusy() && lockStage === 'off') { lockNow(); lockReturnAt = Date.now(); }
    lockKeepAwake();
    lockRestart();
  });
  lockKeepAwake();
  // A page reloaded while it was locked with a code comes back locked.
  let wasLocked = false;
  try { wasLocked = globalThis.sessionStorage?.getItem(LOCKED_KEY) === '1'; } catch {}
  if (wasLocked && lockOptions.way === 'pin') lockNow();
  else lockRestart();
}
