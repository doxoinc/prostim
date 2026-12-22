// «Сломалось» on the page: the button in the player, the sheet that sends the bug, the card of a bug under the post
// and the player of its recording. The recorder lives in the game's own page (src/replay.js) and talks to this one
// with messages; the page of dotop cannot look into the game.
import { bugKinds, bugPath, bugSteps, clockText, deviceName } from './bugs.js';

const ASK_MS = 1200;
const WAITING_KEY = 'dotop-bug';
const WAITING_MS = 30 * 60 * 1000;

export function createBugs(app) {
  const { icon, escapeHtml, ownText, openLayer, closeLayer, showDialog, apiCall, replaceProject, projectById, isMine, toast, showDone, haptic, translateText } = app;
  let live = null;
  let ask = null;
  let show = null;
  let waiting = null;

  /* The game in the player */

  const gameFrame = () => document.querySelector('#modal .player-frame iframe');
  const originOf = frame => { try { return new URL(frame.src).origin; } catch { return '*'; } };

  // Every message to this page comes through here (src/app.js); only the game in the player is heard.
  function hear(event) {
    const frame = gameFrame();
    const data = event.data;
    if (!frame || event.source !== frame.contentWindow || !data || typeof data.type !== 'string') return;
    if (data.type === 'dotop:ready') { live = frame; app.onRecorder(); }
    else if (data.type === 'dotop:record' && ask) { ask(data.record); ask = null; }
    else if (show && show.frame === frame) show.hear(data);
  }

  // The recording so far, or null: the page of the game has no recorder, or does not answer.
  function takeRecord(frame) {
    if (!frame || live !== frame) return Promise.resolve(null);
    return new Promise(resolve => {
      const timer = setTimeout(() => { ask = null; resolve(null); }, ASK_MS);
      ask = record => { clearTimeout(timer); resolve(record && typeof record === 'object' ? record : null); };
      try { frame.contentWindow.postMessage({ type: 'dotop:report' }, originOf(frame)); } catch { clearTimeout(timer); ask = null; resolve(null); }
    });
  }

  const here = () => ({ ua: navigator.userAgent, touch: navigator.maxTouchPoints || 0, width: innerWidth, height: innerHeight });
  const button = id => `<button class="btn btn-ghost btn-sm bug-btn" data-action="bug-open" data-id="${escapeHtml(id)}">${icon('bug')}<span>Сломалось</span></button>`;

  /* The sheet: what broke, one tap; words only if there is something to add */

  async function open(projectId, saved = null) {
    const project = projectById(projectId);
    if (!project) return;
    const record = saved ? saved.record : await takeRecord(gameFrame());
    if (!saved && app.needLogin('Войди — и баг уйдёт автору вместе с записью')) { keepWaiting({ projectId, record, at: Date.now() }); return; }
    const own = isMine(project.handle);
    const toAi = own && Boolean(project.workspaceId);
    const errors = (record?.errors || []).filter(item => item.kind !== 'warning').length;
    const device = deviceName(record?.ua || navigator.userAgent, record?.touch ?? navigator.maxTouchPoints);
    const shot = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(record?.shot || '') ? record.shot : '';
    const facts = [device, errors ? `ошибок: ${errors}` : ''].filter(Boolean).map(escapeHtml).join(' · ');
    const exact = record && !record.cut;
    const attached = record
      ? `<label class="bug-record">${shot ? `<img src="${shot}" alt="">` : `<span class="bug-record-mark">${icon('play')}</span>`}<span><b>${exact ? `Запись игры ${clockText(record.ms)}` : 'Последние шаги и ошибки'}</b><small>${facts}</small></span><input type="checkbox" name="attach" checked><i class="toggle" aria-hidden="true"></i></label>`
      : `<p class="bug-record none"><span class="bug-record-mark">${icon('monitor')}</span><span><b>${escapeHtml(device)}</b><small>В этой игре запись ещё не включена — опиши словами</small></span></p>`;
    const sheet = openLayer(`<form class="crop bug-sheet"><div class="crop-head"><button type="button" class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">Что сломалось?</b><span></span></div>${attached}<div class="bug-kinds" role="radiogroup" aria-label="Что сломалось">${bugKinds.map(([key, label]) => `<button type="button" role="radio" aria-checked="false" data-kind="${key}">${label}</button>`).join('')}</div><textarea class="field" name="text" rows="2" maxlength="1000" placeholder="Что было и что должно было быть" aria-label="Подробности"></textarea><button class="btn btn-grad btn-block" type="submit" data-to="${toAi ? 'ai' : 'author'}">${icon(toAi ? 'sparkle' : 'send')} ${toAi ? 'Отдать ИИ' : 'Отправить автору'}</button>${toAi ? '<button class="btn btn-ghost btn-block" type="submit" data-to="author">Записать в отзывы</button>' : ''}${record ? `<p class="bug-note">${icon('shield')} В записи только игра: нажатия, экран и ошибки</p>` : ''}</form>`, 'bug');
    let kind = saved?.kind || '';
    const form = sheet.querySelector('.bug-sheet');
    if (saved?.text) form.elements.text.value = saved.text;
    form.querySelector('.bug-kinds').addEventListener('click', event => {
      const chip = event.target.closest('[data-kind]');
      if (!chip) return;
      kind = chip.dataset.kind === kind ? '' : chip.dataset.kind;
      haptic('select');
      form.querySelectorAll('[data-kind]').forEach(item => { const on = item.dataset.kind === kind; item.classList.toggle('on', on); item.setAttribute('aria-checked', String(on)); });
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = form.elements.text.value.trim();
      const attach = Boolean(record) && form.elements.attach.checked;
      if (!kind && !text && !attach) { toast('Выбери, что сломалось, или опиши словами'); return; }
      const buttons = form.querySelectorAll('[type="submit"]');
      const toTask = event.submitter?.dataset.to === 'ai';
      buttons.forEach(item => { item.disabled = true; });
      try {
        const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/bugs`, { kind, text, task: toTask, ...(attach ? { record } : { device: here() }) });
        forget();
        replaceProject(result.project);
        closeLayer();
        haptic('success');
        app.changed(projectId);
        showDone(toTask ? 'Баг у ИИ — придёт уведомление' : own ? 'Баг записан в отзывы' : 'Баг у автора');
      } catch (error) {
        buttons.forEach(item => { item.disabled = false; });
        toast(error.message, 'error');
      }
    });
  }

  /* Signing in takes the player away, and with some services the whole page: the bug waits */

  function keepWaiting(bug) {
    waiting = bug;
    try { sessionStorage.setItem(WAITING_KEY, JSON.stringify(bug)); } catch {}
  }
  function forget() {
    waiting = null;
    try { sessionStorage.removeItem(WAITING_KEY); } catch {}
  }
  function resume() {
    let bug = waiting;
    if (!bug) { try { bug = JSON.parse(sessionStorage.getItem(WAITING_KEY) || 'null'); } catch {} }
    if (!bug) return false;
    forget();
    if (Date.now() - bug.at > WAITING_MS || !projectById(bug.projectId)) return false;
    open(bug.projectId, bug);
    return true;
  }

  /* A bug under the post */

  // Five steps as a row of dots; the step it is on is said in a word.
  function pathHtml(comment) {
    const done = bugPath(comment);
    const last = bugSteps.reduce((at, [key], index) => (done[key] ? index : at), 0);
    const word = done.again ? 'Повторяется' : bugSteps[last][1];
    return `<span class="bug-path ${done.again ? 'again' : ''}" role="img" aria-label="Путь бага: ${word}">${bugSteps.map(([key]) => `<i class="${done[key] ? 'on' : ''}"></i>`).join('')}<b>${word}</b></span>`;
  }

  // Where it broke, in the same line as the words.
  function factsHtml(comment) {
    const replay = comment.replay;
    if (!replay) return '';
    const facts = [replay.device, replay.version ? `версия ${replay.version}` : '', replay.errorCount ? `ошибок: ${replay.errorCount}` : '', replay.fps && replay.fps < 40 ? `${replay.fps} кадров в секунду` : '', !replay.key && replay.ms ? `с записью ${clockText(replay.ms)}` : ''].filter(Boolean);
    return facts.length ? ` <small class="bug-facts">${facts.map(escapeHtml).join(' · ')}</small>` : '';
  }

  // The author and the one who sent it: the recording and the way of the bug, side by side.
  function cardHtml(project, comment) {
    const replay = comment.replay;
    if (!replay?.key) return '';
    const shot = app.uploadUrl(replay.shot);
    const inner = `<span class="bug-shot">${shot ? `<img src="${shot}" alt="" loading="lazy">` : ''}${icon(replay.exact ? 'play' : 'doc')}</span><b>${replay.exact ? `Запись ${clockText(replay.ms)}` : 'Шаги и ошибки'}</b>`;
    return `<div class="bug-line">${replay.exact ? `<button class="bug-chip" data-action="bug-replay" data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}">${inner}</button>` : `<span class="bug-chip">${inner}</span>`}${pathHtml(comment)}</div>`;
  }

  /* The player of a recording: the game opens as it was on the player's phone, and the taps are shown */

  function replay(projectId, commentId) {
    const project = projectById(projectId);
    const comment = project && app.projectComments(project).find(item => item.id === commentId);
    const about = comment?.replay;
    if (!about?.key) return;
    let url;
    try { url = new URL(about.url); } catch { return; }
    // The game may have moved since; what is in the post now is what gets checked.
    if (project.demo) try { const now = new URL(project.demo); if (now.origin !== url.origin || now.pathname !== url.pathname) url = now; } catch {}
    url.searchParams.set('dotop-replay', about.key);
    const mine = comment.mine;
    const actions = [
      comment.mine && comment.resolved && !comment.retest ? `<button class="btn btn-ghost btn-sm" data-action="retest" data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}" data-update="${escapeHtml(comment.resolved)}" data-state="repeated">Повторяется</button><button class="btn btn-primary btn-sm" data-action="retest" data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}" data-update="${escapeHtml(comment.resolved)}" data-state="verified">${icon('check')} Исправлено</button>` : '',
      isMine(project.handle) && project.workspaceId && !comment.resolved ? `<button class="btn btn-grad btn-sm" data-action="comment-task" data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}">${icon('sparkle')} Отдать ИИ</button>` : ''
    ].join('');
    showDialog(`<div class="player replay"><div class="player-bar"><span class="player-title"><b id="modal-title">${mine ? 'Моя запись' : `Запись @${escapeHtml(comment.handle || '')}`}</b><small translate="no">${[about.device, about.errors?.[0]].filter(Boolean).map(escapeHtml).join(' · ')}</small></span><button class="icon-btn" data-replay="again" aria-label="Сначала">${icon('refresh')}</button></div><div class="player-frame"><div class="replay-stage"><iframe title="Запись игры: ${escapeHtml(project.title)}" allow="autoplay" sandbox="allow-scripts allow-same-origin allow-pointer-lock" referrerpolicy="origin"></iframe><div class="replay-taps" aria-hidden="true"></div></div></div><div class="player-foot replay-foot"><div class="replay-line"><time>0:00</time><i><i></i></i><time>${clockText(about.ms)}</time></div><span class="replay-word" aria-live="polite">Открываю игру…</span><button class="btn btn-ghost btn-sm" data-replay="live" hidden>${icon('gamepad')} Играть отсюда</button>${actions}</div></div>`, { kind: 'replay', id: project.id, comment: comment.id });
    const root = document.querySelector('#modal .player.replay');
    const frame = root.querySelector('iframe');
    const stage = root.querySelector('.replay-stage');
    const box = root.querySelector('.player-frame');
    const word = root.querySelector('.replay-word');
    const fill = root.querySelector('.replay-line i i');
    const time = root.querySelector('time');
    const goOn = root.querySelector('[data-replay="live"]');
    let size = about.size;
    let silent = 0;
    const say = text => { word.textContent = translateText(text); };
    const fit = () => {
      const scale = Math.min(box.clientWidth / size[0], box.clientHeight / size[1]);
      stage.style.width = `${size[0]}px`;
      stage.style.height = `${size[1]}px`;
      stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
      stage.style.setProperty('--tap', String(1 / scale));
    };
    const start = () => {
      goOn.hidden = true;
      fill.style.transform = 'scaleX(0)';
      time.textContent = '0:00';
      say('Открываю игру…');
      frame.src = url.href;
      clearTimeout(silent);
      silent = setTimeout(() => say('Игра не отвечает: в её странице сейчас нет скрипта записи'), 15000);
    };
    show = {
      frame,
      hear(data) {
        if (data.type === 'dotop:replay-ready') { clearTimeout(silent); size = data.size || size; fit(); say('Повторяю нажатия игрока'); }
        else if (data.type === 'dotop:replay-size') { size = [data.width, data.height]; fit(); }
        else if (data.type === 'dotop:replay-progress') { fill.style.transform = `scaleX(${Math.min(1, data.ms / Math.max(1, data.total))})`; time.textContent = clockText(data.ms); }
        else if (data.type === 'dotop:replay-tap') tap(data.x, data.y);
        else if (data.type === 'dotop:replay-end') {
          clearTimeout(silent);
          if (data.failed) { say('Запись уже удалена'); return; }
          fill.style.transform = 'scaleX(1)';
          time.textContent = clockText(about.ms);
          const errors = (data.errors || []).filter(item => item.kind !== 'warning').length;
          say(`${data.matched ? 'Всё прошло так же, как у игрока' : `С ${clockText(data.at)} игра пошла иначе: код уже другой`}${errors ? ` · ошибок: ${errors}` : ''}`);
          goOn.hidden = false;
          haptic('tap');
        }
      }
    };
    function tap(x, y) {
      const spot = document.createElement('i');
      spot.style.left = `${Number(x) || 0}px`;
      spot.style.top = `${Number(y) || 0}px`;
      spot.addEventListener('animationend', () => spot.remove());
      root.querySelector('.replay-taps').append(spot);
    }
    root.addEventListener('click', event => {
      const what = event.target.closest('[data-replay]')?.dataset.replay;
      if (what === 'again') start();
      else if (what === 'live') {
        frame.contentWindow?.postMessage({ type: 'dotop:replay-live' }, url.origin);
        root.classList.add('live');
        goOn.hidden = true;
        say('Теперь играешь ты');
        frame.focus({ preventScroll: true });
      }
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (box.isConnected) fit(); }).observe(box);
    fit();
    start();
  }

  return { hear, button, open, resume, cardHtml, factsHtml, replay };
}
