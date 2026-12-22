// A bug with a recording («Сломалось» in the player): the words shared by the page, the server and the tasks for the
// AI. The recorder itself is src/replay.js, the program that repeats a recording in a browser is src/replay-run.mjs.

export const bugKinds = [['stuck', 'Зависло'], ['tap', 'Не нажимается'], ['gone', 'Что-то пропало'], ['crash', 'Вылетело'], ['look', 'Криво выглядит'], ['slow', 'Тормозит'], ['sound', 'Звук']];
export const bugKindNames = Object.fromEntries(bugKinds);

const shortText = (value, max) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max - 1)}…` : text; };

export function clockText(ms) {
  const seconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// «iPhone · Safari 18» from the browser's own line. An iPad with a desktop page calls itself a Mac: touch tells.
export function deviceName(ua, touch = 0) {
  const text = String(ua || '');
  const android = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build|[;)])/.exec(text)?.[1] || '';
  const device = /iPhone/.test(text) ? 'iPhone'
    : /iPad/.test(text) || (/Macintosh/.test(text) && touch > 1) ? 'iPad'
      : /Android/.test(text) ? (android && !/^K$|^wv$/.test(android.trim()) ? shortText(android, 30) : 'Android')
        : /Windows/.test(text) ? 'Windows' : /Macintosh/.test(text) ? 'Mac' : /CrOS/.test(text) ? 'Chromebook' : /Linux/.test(text) ? 'Linux' : '';
  const browser = [['Edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Яндекс', /YaBrowser\/(\d+)/], ['Samsung', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+)[\d.]* .*Safari/]]
    .map(([name, regex]) => [name, regex.exec(text)?.[1]]).find(([, version]) => version);
  return [device, browser ? `${browser[0]} ${browser[1]}` : ''].filter(Boolean).join(' · ');
}

// Where a reported bug is on its way. Each step is a fact kept on the comment, not a mark somebody puts by hand.
export const bugSteps = [['found', 'Найдено'], ['work', 'В работе'], ['fixed', 'Исправлено'], ['checked', 'Проверено'], ['paid', 'Награда']];
export function bugPath(comment) {
  const again = comment.retest === 'repeated';
  return {
    found: true, work: Boolean(comment.tasked || comment.resolved), fixed: Boolean(comment.resolved) && !again,
    checked: comment.retest === 'verified', paid: Boolean(comment.tip || comment.bountyPaid || comment.fixSparks || comment.cash), again
  };
}

// The recording as text, in English as the console it quotes: what an AI reads when it cannot open a browser.
export function replayText(about, tape) {
  const lines = [
    `Game recording: ${clockText(about.ms)}. ${[about.device, (about.size || []).slice(0, 2).join('x'), about.version ? `version ${about.version}` : ''].filter(Boolean).join(', ')}.`,
    `Address: ${about.url}`,
    about.fps ? `Frames per second: ${about.fps}${about.worst > 100 ? `, the longest pause ${about.worst} ms` : ''}.` : '',
    tape.cut ? 'The run was too long to repeat exactly: below are the last steps and the errors.' : '',
    '', 'Last steps of the player:',
    ...(tape.trail || []).map(step => `${clockText(step.at)}  ${step.kind}${step.x !== undefined ? ` ${step.x},${step.y}` : ''}${step.key ? ` ${step.key}` : ''}${step.on ? ` on "${step.on}"` : ''}`),
    '', tape.errors?.length ? 'Errors in the game:' : 'No errors in the console.',
    ...(tape.errors || []).map(error => `${clockText(error.at)}  ${error.text}${error.times ? ` (x${error.times})` : ''}${error.where ? `\n      ${error.where}` : ''}`)
  ];
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

// What a task for the AI gets with a bug that has a recording: how to see the bug, and how to prove it is gone.
export function replayTask(replays, origin) {
  const list = (replays || []).filter(Boolean);
  if (!list.length) return '';
  // No words of a language in these lines: the task is translated line by line for an English-speaking author.
  const about = list.map(item => `• ${[item.handle ? `@${item.handle}` : '', clockText(item.ms), item.device, item.version ? `v${item.version.replace(/^v/i, '')}` : '', item.exact ? item.key : `${item.key} (steps only)`].filter(Boolean).join(' · ')}`);
  return [
    list.length > 1 ? 'К этим багам приложены записи партий.' : 'К этому багу приложена запись партии.',
    ...about,
    'В конце строки — ключ записи (KEY).',
    '',
    'По записи игра повторяется точно: те же нажатия, то же время, те же случайные числа.',
    `Шаги игрока и ошибки текстом: curl -fsSL "${origin}/api/replays/KEY?text"`,
    `Повтор в браузере без окна: curl -fsSL ${origin}/replay-run.mjs -o "\${TMPDIR:-/tmp}/dotop-replay.mjs" && node "\${TMPDIR:-/tmp}/dotop-replay.mjs" KEY GAME_URL`,
    'GAME_URL — локальный сервер этой папки, например http://localhost:8080/. Команда напишет ошибки и сохранит снимок последнего кадра.',
    '',
    'Порядок работы:',
    '1. Повтори баг по записи до правки и убедись, что видишь его.',
    '2. Найди причину и исправь.',
    '3. Прогони ту же запись ещё раз. После правки партия может пойти иначе — это нормально, важно, что бага больше нет.',
    '4. В ответе напиши, удалось ли повторить баг и что показал прогон после правки. Если проверить не вышло, так и скажи.'
  ].join('\n');
}

export const recorderTag = origin => `<script src="${origin}/replay.js"></script>`;

// The one line that turns recordings on, as a task: the AI knows where the page of this game is built from.
export function recorderTask(project, origin) {
  return [
    `Включи запись багов dotop в веб-версии «${project.title}».`,
    '',
    'Добавь эту строку в head страницы игры, раньше всех остальных скриптов:',
    recorderTag(origin),
    '',
    'Если страница собирается из шаблона (Vite, Unity, Godot, Construct), правь шаблон, а не готовую сборку.',
    'Скрипт работает только внутри плеера dotop: он запоминает нажатия и ошибки и отдаёт их, лишь когда игрок сам нажмёт «Сломалось». Вне dotop он ничего не делает.',
    'Проверь, что игра запускается как раньше, и опубликуй новую версию туда же, где лежит нынешняя.'
  ].join('\n');
}

export const hasRecorder = html => /<script[^>]+src=["'][^"']*\/replay\.js["'?]/i.test(String(html || ''));
