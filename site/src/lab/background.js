// What keeps running on a phone while dotop is not on screen (the Home Screen, another app, a locked screen)?
// Safari on an iPhone freezes a page it does not show; a playing sound or a video in a picture-in-picture window
// might keep it awake. This page measures it on the person's own phone: the page's timers (where the phone's
// dotop agent lives), a worker (where its Linux runs), the network, the sound and the window, while away.
// Open /lab/background.html on the phone; nothing here is part of dotop's page.

const STORE = 'dotop-lab-background';
const KEEP = 1800;
const $ = id => document.getElementById(id);

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
const state = { runs: [], pending: null, last: 0, ...load() };
function persist() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode: the runs stay on screen */ }
}

const ticks = [];
const workerTicks = [];
const pings = [];
const push = (list, at) => { list.push(at); if (list.length > KEEP) list.splice(0, list.length - KEEP); };

const iosVersion = (navigator.userAgent.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))? like Mac OS X/) || []).slice(1).filter(Boolean).join('.');
const standalone = Boolean(navigator.standalone) || matchMedia('(display-mode: standalone)').matches;
const where = standalone ? 'приложение с экрана «Домой»' : 'вкладка Safari';
const clock = at => new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/* The worker: like the phone's Linux. */

const worker = new Worker('/lab/background-worker.js');
worker.onmessage = ({ data }) => push(data.kind === 'tick' ? workerTicks : pings, data.at);

/* Sound: a five-minute WAV of silence or of a very quiet hiss, played in a loop. */

function wav(seconds, amplitude) {
  const rate = 8000;
  const count = rate * seconds;
  const view = new DataView(new ArrayBuffer(44 + count * 2));
  const text = (at, value) => { for (let i = 0; i < value.length; i += 1) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, count * 2, true);
  if (amplitude) for (let i = 0; i < count; i += 1) view.setInt16(44 + i * 2, Math.round((Math.random() * 2 - 1) * amplitude), true);
  return new Blob([view.buffer], { type: 'audio/wav' });
}

const SOUND_SECONDS = 300;
const audio = new Audio();
audio.loop = true;
audio.setAttribute('playsinline', '');
let sound = '';
let soundError = '';

function setSession(title) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function') return;
  if (!navigator.mediaSession.metadata) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'dotop · проверка фона', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  else navigator.mediaSession.metadata.title = title;
}

async function chooseSound(kind) {
  soundError = '';
  if (!kind) {
    audio.pause();
    sound = '';
    return render();
  }
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch { /* older Safari: no audio session */ }
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(wav(SOUND_SECONDS, kind === 'quiet' ? 6 : 0));
  sound = kind;
  render();
  try {
    await audio.play();
    setSession('dotop — задача идёт');
  } catch (error) {
    sound = '';
    soundError = `звук не включился: ${error.message}`;
  }
  render();
}
audio.addEventListener('pause', () => { if (sound && document.visibilityState === 'visible') { sound = ''; render(); } });

/* Picture in picture: a recorded clip in a loop, and a live picture the page draws. */

const clipVideo = $('clip');
const liveVideo = $('live');
const clipCanvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
const liveCanvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
const started = Date.now();

function draw(canvas, live) {
  const g = canvas.getContext('2d');
  const now = Date.now();
  g.fillStyle = '#0d1117';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = '#7c5cff';
  g.lineWidth = 10;
  g.lineCap = 'round';
  const turn = (now / 900) % (Math.PI * 2);
  g.beginPath();
  g.arc(70, 135, 34, turn, turn + Math.PI * 1.3);
  g.stroke();
  g.fillStyle = '#e6edf3';
  g.font = '600 34px -apple-system, sans-serif';
  g.fillText('dotop', 130, 112);
  g.font = '26px -apple-system, sans-serif';
  g.fillStyle = '#8b949e';
  g.fillText(live ? `${clock(now)} · ${Math.round((now - started) / 1000)} с` : 'задача идёт', 130, 160);
}

let clipReady = false;
async function recordClip() {
  if (typeof MediaRecorder !== 'function' || !clipCanvas.captureStream) return 'запись ролика не поддерживается';
  const stream = clipCanvas.captureStream(15);
  const type = ['video/mp4', 'video/webm'].find(kind => MediaRecorder.isTypeSupported?.(kind)) || '';
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const parts = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  const drawing = setInterval(() => draw(clipCanvas, false), 60);
  recorder.start();
  await new Promise(resolve => setTimeout(resolve, 2600));
  recorder.stop();
  await stopped;
  clearInterval(drawing);
  stream.getTracks().forEach(track => track.stop());
  clipVideo.src = URL.createObjectURL(new Blob(parts, { type: recorder.mimeType || type || 'video/mp4' }));
  await clipVideo.play().catch(() => {});
  clipReady = true;
  return '';
}

let liveReady = false;
function startLive() {
  if (liveReady || !liveCanvas.captureStream) return;
  draw(liveCanvas, true);
  liveVideo.srcObject = liveCanvas.captureStream(5);
  liveVideo.play().catch(() => {});
  liveReady = true;
}

const inPip = video => document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
let pipError = '';

// Called straight from the tap: Safari opens the window only inside the person's gesture.
function togglePip(video) {
  pipError = '';
  try {
    if (inPip(video)) {
      if (video.webkitSetPresentationMode) video.webkitSetPresentationMode('inline');
      else document.exitPictureInPicture?.();
      return;
    }
    video.play().catch(() => {});
    if (video.webkitSupportsPresentationMode?.('picture-in-picture')) video.webkitSetPresentationMode('picture-in-picture');
    else if (video.requestPictureInPicture) video.requestPictureInPicture().catch(error => { pipError = `мини-окно не открылось: ${error.message}`; render(); });
    else pipError = 'мини-окна для страниц здесь нет';
  } catch (error) {
    pipError = `мини-окно не открылось: ${error.message}`;
  }
  render();
}
for (const video of [clipVideo, liveVideo]) {
  for (const name of ['webkitpresentationmodechanged', 'enterpictureinpicture', 'leavepictureinpicture']) video.addEventListener(name, () => render());
}

/* Away and back. */

let away = null;
const active = () => [
  sound === 'silent' && 'беззвучный звук',
  sound === 'quiet' && 'тихий шум',
  inPip(clipVideo) && 'мини-окно: ролик',
  inPip(liveVideo) && 'мини-окно: живая картинка',
].filter(Boolean);

function leave() {
  if (away) return;
  away = { at: Date.now(), on: active(), sound, audioAt: audio.currentTime || 0, standalone, ios: iosVersion };
  state.pending = away;
  persist();
}

function measure(from, now) {
  const within = list => list.filter(at => at > from.at + 1500 && at < now - 1500);
  const until = list => (list.length ? Math.round((list[list.length - 1] - from.at) / 1000) : 0);
  const page = within(ticks);
  const behind = within(workerTicks);
  let played = null;
  if (from.sound) {
    played = audio.currentTime - from.audioAt;
    if (played < 0) played += SOUND_SECONDS;
    played = Math.round(played);
  }
  return { at: from.at, away: Math.round((now - from.at) / 1000), on: from.on, standalone: from.standalone, ios: from.ios, page: page.length, pageUntil: until(page), behind: behind.length, behindUntil: until(behind), net: within(pings).length, played };
}

function back() {
  if (!away) return;
  const run = measure(away, Date.now());
  away = null;
  state.pending = null;
  if (run.away >= 5) state.runs.unshift(run);
  persist();
  render();
}

document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? leave() : back()));
addEventListener('pagehide', leave);
addEventListener('pageshow', () => { if (document.visibilityState === 'visible') back(); });

// A page Safari closed while away comes back as a new page: the last second the old one counted is kept.
if (state.pending) {
  const from = state.pending;
  const lived = Math.max(0, Math.round(((state.last || from.at) - from.at) / 1000));
  // A reload is a page that left for a moment: only a page gone for a while is one Safari closed.
  if (Date.now() - from.at >= 5000) state.runs.unshift({ at: from.at, away: Math.round((Date.now() - from.at) / 1000), on: from.on, standalone: from.standalone, ios: from.ios, closed: true, pageUntil: lived });
  state.pending = null;
  persist();
}

/* The screen. */

function verdict(run) {
  if (run.closed) return ['bad', `Safari закрыл страницу, пока тебя не было. Она успела проработать ${run.pageUntil} с.`];
  const share = Math.min(run.page, run.behind) / Math.max(1, run.away - 3);
  if (share >= 0.85) return ['ok', 'Работало всё время.'];
  if (run.pageUntil || run.behindUntil) return ['warn', `Работало ${Math.max(run.pageUntil, run.behindUntil)} с, потом встало.`];
  return ['bad', 'Встало сразу.'];
}

function line(run) {
  const parts = [
    `${clock(run.at)} · не на экране ${run.away} с`,
    `способ: ${run.on.length ? run.on.join(' + ') : 'ничего'}`,
  ];
  if (!run.closed) {
    parts.push(`страница ${run.page} с (последний раз на ${run.pageUntil} с)`, `фон ${run.behind} с (до ${run.behindUntil} с)`, `сеть ${run.net} раз`);
    if (run.played !== null) parts.push(`звук играл ${run.played} с`);
  }
  parts.push(`${run.standalone ? 'приложение с экрана «Домой»' : 'вкладка Safari'}${run.ios ? ` · iOS ${run.ios}` : ''}`);
  return parts;
}

function render() {
  for (const button of document.querySelectorAll('[data-sound]')) button.setAttribute('aria-pressed', String(button.dataset.sound === sound));
  const clipButton = $('pip-clip');
  clipButton.disabled = !clipReady;
  clipButton.setAttribute('aria-pressed', String(inPip(clipVideo)));
  $('pip-live').setAttribute('aria-pressed', String(inPip(liveVideo)));
  $('pip-note').textContent = pipError || soundError || 'Ролик — короткая запись по кругу. Живая картинка рисуется страницей: если часы в окошке идут, когда ты на экране «Домой», — страница работает.';
  $('pip-note').className = `note${pipError || soundError ? ' bad' : ''}`;
  const runs = $('runs');
  runs.replaceChildren(...(state.runs.length ? state.runs : [null]).map(run => {
    const item = document.createElement('div');
    item.className = 'run';
    if (!run) {
      item.textContent = 'Пока пусто. Уйди со страницы хотя бы на 5 секунд и вернись.';
      return item;
    }
    const [tone, text] = verdict(run);
    const head = document.createElement('b');
    head.className = tone;
    head.textContent = text;
    item.append(head, document.createElement('br'), line(run).join(' · '));
    return item;
  }));
}

function now() {
  const at = Date.now();
  push(ticks, at);
  state.last = at;
  if (away) persist();
  $('now').textContent = `Страница работает: ${clock(at)} · фон ${workerTicks.length ? 'работает' : 'запускается'} · ${active().join(' + ') || 'способ не включён'}`;
  if (sound) setSession(`dotop — задача идёт · ${Math.round((at - started) / 1000)} с`);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

for (const button of document.querySelectorAll('[data-sound]')) button.addEventListener('click', () => chooseSound(button.dataset.sound));
$('pip-clip').addEventListener('click', () => togglePip(clipVideo));
$('pip-live').addEventListener('click', () => { startLive(); togglePip(liveVideo); });
$('copy').addEventListener('click', async () => {
  const text = ['dotop · проверка фона', `${where}${iosVersion ? ` · iOS ${iosVersion}` : ''}`, ...state.runs.map(run => `${verdict(run)[1]} ${line(run).join(' · ')}`)].join('\n');
  const button = $('copy');
  button.textContent = (await copyText(text)) ? 'Скопировано' : 'Не скопировалось';
  setTimeout(() => { button.textContent = 'Скопировать'; }, 1600);
});
$('clear').addEventListener('click', () => { state.runs = []; persist(); render(); });

$('device').textContent = `${where}${iosVersion ? ` · iOS ${iosVersion}` : ''}`;
setInterval(now, 1000);
setInterval(() => { if (liveReady) draw(liveCanvas, true); }, 200);
now();
render();
startLive();
recordClip().then(problem => { if (problem) pipError = problem; render(); }).catch(error => { pipError = `ролик не записался: ${error.message}`; render(); });
