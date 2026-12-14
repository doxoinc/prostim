// Turns the event stream of an agent task into a readable timeline, like a coding agent's own UI.
import { pluralFor, uiLang } from './i18n.js';
import { icon } from './icons.js';
import { escapeHtml } from './state.js';

export const modeNames = { read: 'Анализ', edit: 'Правки', full: 'Полный доступ' };
export const modeHints = { read: 'Читает файлы и предлагает план, ничего не меняет', edit: 'Меняет файлы в папке проекта, команды не запускает', full: 'Меняет файлы и запускает команды без подтверждений' };
export const statusNames = { waiting: 'Ждёт компьютер', sent: 'Отправлено на компьютер', queued: 'В очереди', running: 'Выполняется', done: 'Готово', error: 'Ошибка', cancelled: 'Остановлено', interrupted: 'Прервано' };
const engineNames = { claude: 'Claude Code', codex: 'Codex', demo: 'Демо' };
const fileStatus = { C: 'вернул как было', M: 'изменён', A: 'добавлен', D: 'удалён', R: 'переименован', '??': 'новый', '?': 'новый', AM: 'добавлен', MM: 'изменён' };

export function isActive(status) {
  return ['waiting', 'sent', 'queued', 'running'].includes(status);
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return seconds < 60 ? `${seconds} с` : `${Math.floor(seconds / 60)} мин ${seconds % 60} с`;
}

export function inlineMarkdown(text) {
  return escapeHtml(text)
    .replace(/```[a-z]*\n([\s\S]*?)```/g, (_, code) => `<pre class="md-code">${code}</pre>`)
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, '<b>$1</b>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,4} (.+)$/gm, '<b class="md-h">$1</b>')
    .replace(/^[-*] (.+)$/gm, '• $1');
}

// Tool results arrive as separate events; attach each to the tool call it answers.
export function buildSteps(events = []) {
  const steps = [];
  const byId = new Map();
  const asks = new Map();
  for (const event of events) {
    // The person's answer belongs to the question it answers.
    if (event.kind === 'answer') {
      const ask = asks.get(event.id);
      if (ask) ask.answer = event;
      continue;
    }
    if (event.kind === 'tool_result') {
      const tool = byId.get(event.id);
      if (tool) Object.assign(tool, { result: event.output, ok: event.ok !== false, finished: true });
      continue;
    }
    if (event.kind === 'tool' && event.id && byId.has(event.id) && event.tool === 'plan') {
      Object.assign(byId.get(event.id), event);
      continue;
    }
    const step = { ...event };
    if (event.kind === 'tool' && event.id) byId.set(event.id, step);
    if (event.kind === 'ask' && event.id) asks.set(event.id, step);
    // A subagent's step goes inside the call that started it.
    const parent = event.parent && byId.get(event.parent);
    if (parent) (parent.children ||= []).push(step);
    else steps.push(step);
  }
  return steps;
}

// Every tool call, subagents' included.
const allTools = steps => steps.flatMap(step => step.kind === 'tool' ? [step, ...allTools(step.children || [])] : []);

export function summarizeTask(events = []) {
  const steps = buildSteps(events);
  const files = new Set();
  let tools = 0;
  for (const step of allTools(steps)) {
    tools += 1;
    if (['edit', 'write', 'delete'].includes(step.tool) && step.path) files.add(step.path);
  }
  const done = steps.find(step => step.kind === 'done');
  const start = steps.find(step => step.kind === 'start');
  return { steps, tools, files: [...files], done, start };
}

export function diffHtml(lines = [], limit = 60) {
  if (!lines.length) return '';
  const shown = lines.slice(0, limit);
  const rows = shown.map(line => `<span class="dl ${line.type === '+' ? 'add' : line.type === '-' ? 'del' : line.type === '@' ? 'hunk' : ''}"><i>${line.type === '@' ? '' : escapeHtml(line.type)}</i>${escapeHtml(line.text)}</span>`).join('');
  return `<pre class="diff">${rows}${lines.length > limit ? `<span class="dl more">… ещё ${lines.length - limit} строк</span>` : ''}</pre>`;
}

export function unifiedDiffHtml(text, limit = 1500) {
  const blocks = [];
  let current = null;
  let count = 0;
  for (const line of String(text || '').split('\n')) {
    if (line.startsWith('diff --git')) {
      current = { file: line.replace(/^diff --git a\/(.+?) b\/.+$/, '$1'), lines: [] };
      blocks.push(current);
      continue;
    }
    if (!current || /^(index |--- |\+\+\+ |new file|deleted file|similarity|rename )/.test(line)) continue;
    if (count++ > limit) break;
    current.lines.push({ type: line.startsWith('@@') ? '@' : line[0] === '+' ? '+' : line[0] === '-' ? '-' : ' ', text: line.startsWith('@@') ? line : line.slice(1) });
  }
  return blocks.map(block => `<details class="diff-file" open><summary>${icon('file')}<span>${escapeHtml(block.file)}</span><small>+${block.lines.filter(line => line.type === '+').length} −${block.lines.filter(line => line.type === '-').length}</small></summary>${diffHtml(block.lines, 400)}</details>`).join('');
}

/* Steps the way Claude Code and Codex show them: a tool call is one line — what it did, with what, how it
   went — and its output, diff or failure opens under it with a tap. Three calls or more in a row fold into one
   line that counts them; pictures sit side by side as small previews. Every block carries a key (its place in
   the event stream), so the page can redraw only what changed and keep what the person opened. */

const stepPlural = (count, one, few, many) => pluralFor(uiLang(), count, one, few, many);
const keyed = (html, key) => key ? html.replace(/^<([a-z]+)/, `<$1 data-key="${key}"`) : html;
const outPre = (text, label = '') => text?.trim() ? `${label ? `<small class="tout-label">${label}</small>` : ''}<pre class="tout">${escapeHtml(text)}</pre>` : '';

function diffCounts(lines = []) {
  const added = lines.filter(line => line.type === '+').length;
  const removed = lines.filter(line => line.type === '-').length;
  return added || removed ? `<em class="tcount">${added ? `<b class="add">+${added}</b>` : ''}${removed ? `<b class="del">−${removed}</b>` : ''}</em>` : '';
}

// An MCP tool reads as its server and action: mcp__playwright__browser_take_screenshot → playwright · browser take screenshot.
// dotop's own tools (the MCP server «dotop» and the agent's own loop): what each call does, said simply.
const DOTOP_TOOLS = {
  dotop_post: ['doc', 'Смотрит пост проекта'],
  dotop_feedback: ['comment', 'Читает отзывы игроков'],
  dotop_publish_update: ['rocket', 'Публикует обновление'],
  dotop_edit_post: ['pen', 'Меняет пост'],
  dotop_github: ['code', 'Git и GitHub'],
  dotop_show_image: ['image', 'Показывает картинку'],
  dotop_ask: ['comment', 'Спрашивает тебя']
};

const toolName = name => String(name || 'Инструмент').replace(/^mcp__/, '').replace(/__/g, ' · ').replace(/_/g, ' ');

// What a subagent does right now, as one short line under its call.
function nowLine(step) {
  const path = step.path ? ` ${step.path}` : '';
  if (step.tool === 'read') return `Читает${path}`;
  if (step.tool === 'edit') return `Изменяет${path}`;
  if (step.tool === 'write') return `Создаёт${path}`;
  if (step.tool === 'search') return `Ищет ${step.text || ''}`;
  if (step.tool === 'bash') return step.text || step.command || '';
  if (step.tool === 'web') return `Интернет: ${step.text || ''}`;
  return toolName(step.name);
}

// A subagent's own steps inside its call: tool lines and what it said, then its report.
function helperBody(step, key, opened) {
  const kids = step.children || [];
  const rows = kids.map((kid, at) => kid.kind === 'tool' ? toolRow(kid, `${key}c${at}`, opened[`${key}c${at}`], opened) : kid.kind === 'text' && kid.text?.trim() !== String(step.result || '').trim() ? `<div class="tstep say small">${inlineMarkdown(kid.text)}</div>` : '').join('');
  return `${rows ? `<div class="tgroup-steps">${rows}</div>` : ''}${outPre(step.result, rows ? 'Итог' : '')}`;
}

function toolRow(step, key, open = false, opened = {}) {
  const state = step.finished ? (step.ok ? 'ok' : 'fail') : 'pending';
  const mark = `<span class="tool-state ${state}">${state === 'fail' ? icon('close') : state === 'ok' ? icon('check') : ''}</span>`;
  const path = step.path ? `<code>${escapeHtml(step.path)}</code>` : '';
  const failed = step.finished && !step.ok;
  const why = failed ? outPre(step.result, 'Почему не вышло') : '';
  let iconName = 'sparkle';
  let label = '';
  let counts = '';
  let body = '';
  let change = false;
  switch (step.tool) {
    case 'read': iconName = 'doc'; label = `Читает ${path}`; body = outPre(step.result); break;
    case 'edit': iconName = 'pen'; label = `Изменяет ${path}`; counts = diffCounts(step.diff); body = diffHtml(step.diff) + why; change = true; break;
    case 'write': iconName = 'file'; label = `Создаёт ${path}`; counts = diffCounts(step.diff); body = diffHtml(step.diff, 24) + why; change = true; break;
    case 'delete': iconName = 'close'; label = `Удаляет ${path}`; body = why; change = true; break;
    case 'bash': iconName = 'code'; label = step.text ? escapeHtml(step.text) : `<code>${escapeHtml(step.command || '')}</code>`; body = `<pre class="cmd">$ ${escapeHtml(step.command || '')}</pre>${outPre(step.result)}`; break;
    case 'search': iconName = 'search'; label = `Ищет <code>${escapeHtml(step.text || '')}</code>${step.path && step.path !== '.' ? ` в ${path}` : ''}`; body = outPre(step.result); break;
    case 'web': iconName = 'external'; label = `Интернет: ${escapeHtml(step.text || '')}`; body = outPre(step.result); break;
    case 'dotop': {
      const [glyph, said] = DOTOP_TOOLS[step.name] || ['sparkle', toolName(step.name)];
      iconName = glyph;
      label = `${escapeHtml(said)}${step.text ? `: ${escapeHtml(step.text)}` : ''}`;
      body = outPre(step.result);
      break;
    }
    case 'agent': {
      iconName = 'users';
      const kids = allTools(step.children || []);
      const current = !step.finished && kids.at(-1);
      label = `Подзадача: ${escapeHtml(step.text || '')}${current ? `<small class="tnow">${escapeHtml(nowLine(current))}</small>` : ''}`;
      counts = kids.length ? `<em class="tcount">${kids.length} ${stepPlural(kids.length, 'шаг', 'шага', 'шагов')}</em>` : '';
      body = helperBody(step, key, opened);
      break;
    }
    default: label = escapeHtml(toolName(step.name)); body = `${step.text ? `<pre class="cmd">${escapeHtml(step.text)}</pre>` : ''}${outPre(step.result)}`;
  }
  const kind = `tstep tool${change ? ' change' : ''}${failed ? ' fail' : ''}`;
  const head = `${icon(iconName)}<span class="tl">${label}</span>${counts}${mark}`;
  return body
    ? `<details class="${kind}" data-key="${key}"${open ? ' open' : ''}><summary>${head}${icon('chevronDown')}</summary><div class="tbody">${body}</div></details>`
    : `<div class="${kind}" data-key="${key}">${head}</div>`;
}

function planStep(step) {
  const todos = (step.todos || []).map(todo => `<li class="${escapeHtml(todo.status)}"><i>${todo.status === 'completed' ? icon('check') : ''}</i>${escapeHtml(todo.text)}</li>`).join('');
  return `<div class="tstep tool plan">${icon('check')}<div class="tstep-main"><p>План</p>${todos ? `<ul class="todos">${todos}</ul>` : ''}${step.text ? `<div class="say">${inlineMarkdown(step.text)}</div>` : ''}</div></div>`;
}

const groupKinds = [['read', 'чтение'], ['search', 'поиск'], ['edit', 'правки'], ['write', 'новые файлы'], ['delete', 'удаление'], ['bash', 'команды'], ['web', 'интернет'], ['agent', 'подзадачи']];

// Tool calls in a row as one line: how many and of what kind. Open while it is the live end of a running task.
function groupHtml(items, key, open, opened = {}, live = false) {
  const steps = items.map(item => item.step);
  const parts = groupKinds.map(([tool, label]) => [label, steps.filter(step => step.tool === tool).length]).filter(([, count]) => count);
  const other = steps.filter(step => !groupKinds.some(([tool]) => tool === step.tool)).length;
  if (other) parts.push(['другое', other]);
  const failed = steps.filter(step => step.finished && !step.ok).length;
  const state = live && steps.some(step => !step.finished) ? '<span class="tool-state pending"></span>' : failed ? `<span class="tgroup-fail">ошибок: ${failed}</span>` : '';
  const rows = items.map(item => toolRow(item.step, `s${item.index}`, opened[`s${item.index}`], opened)).join('');
  return `<details class="tstep tgroup" data-key="${key}"${open ? ' open' : ''}><summary>${icon('rows')}<span class="tl"><b>${steps.length} ${stepPlural(steps.length, 'шаг', 'шага', 'шагов')}</b>${parts.length ? ` · ${parts.map(([label, count]) => `${label} ${count}`).join(' · ')}` : ''}</span>${state}${icon('chevronDown')}</summary><div class="tgroup-steps">${rows}</div></details>`;
}

// Pictures the AI showed, side by side as small previews; a tap opens them full screen.
function shotsHtml(steps, taskId = '', key = '') {
  const items = steps.map(step => {
    if (step.removed || !/^s-[\w.-]+$/.test(String(step.id || ''))) return `<span class="shot gone">${icon('image')}<small>Картинка «${escapeHtml(step.name || '')}» больше не хранится</small></span>`;
    const url = `/api/shots/${encodeURIComponent(step.id)}`;
    return `<button type="button" class="shot" data-action="shot-open" data-task="${escapeHtml(taskId)}" data-shot="${escapeHtml(step.id)}" aria-label="Открыть картинку ${escapeHtml(step.name || '')}"><img src="${url}" alt="${escapeHtml(step.name || 'Картинка')}" loading="lazy" decoding="async" draggable="false"><small>${escapeHtml(step.name || 'Картинка')}</small></button>`;
  }).join('');
  return `<div class="tstep shots"${key ? ` data-key="${key}"` : ''}>${items}</div>`;
}

// An error that names its fix gets a button that leads there: a sign-in on the cloud computer, the cloud balance.
function fixButton(hint = '') {
  if (/Свои аккаунты/.test(hint)) return '<button type="button" class="fix-link" data-action="guide-fix" data-href="#/ai/connect/box" data-target=".box-accounts" data-say="Войди здесь">Войти</button>';
  if (/баланс|пополни/i.test(hint)) return '<button type="button" class="fix-link" data-action="cloud-topup">Пополнить</button>';
  return '';
}

// What the AI changed in the post from the chat: an update (with its kind) or the post itself, and the way there.
const postedKinds = { patch: 'Исправления', small: 'Небольшое обновление', regular: 'Обновление', major: 'Крупное обновление', news: 'Новости' };
function postedStep(step) {
  const head = step.post ? (step.created ? 'Пост выставлен в ленту' : 'Пост изменён') : step.edited ? 'Обновление исправлено' : 'Опубликовано обновление поста';
  const kind = !step.post && postedKinds[step.updateKind] ? `<small class="tstep-kind">${postedKinds[step.updateKind]}</small>` : '';
  const page = !step.post && step.updateKind === 'major' && step.id && step.projectId;
  const link = step.projectId ? `<button type="button" class="fix-link" data-action="${page ? 'open-update' : 'open-project'}" data-id="${escapeHtml(step.projectId)}"${page ? ` data-update="${escapeHtml(step.id)}"` : ''}>${page ? 'Открыть обновление' : 'Открыть пост'}</button>` : '';
  const linked = step.linked ? '<small class="tstep-kind">Папка теперь связана с этим постом</small>' : '';
  return `<div class="tstep posted">${icon(step.post ? 'pen' : 'send')}<div class="tstep-main"><p>${head}</p><b>${escapeHtml(step.title || '')}</b>${kind}${linked}${link}</div></div>`;
}

// What the AI did with git and GitHub from the chat (.prostim/github.json): a new repository, a saved version,
// the push, Pages and the post's web demo, with links to the repository and the site.
const githubLink = (url, label) => (/^https:\/\/(github\.com\/[\w.-]+\/[\w.-]+|[\w-]+\.github\.io\/[\w./-]*)\/?$/.test(url || '') ? `<a class="fix-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>` : '');
function githubStep(step) {
  const head = step.created ? `Создан ${step.private ? 'приватный' : 'публичный'} репозиторий на GitHub` : step.pushed ? 'Отправлено на GitHub' : step.pages ? 'GitHub Pages' : 'Версия сохранена';
  const lines = [
    step.created && step.pushed ? 'Проект отправлен' : '',
    !step.created && step.pushed && step.committed ? 'Новая версия сохранена и отправлена' : '',
    step.pages ? 'Сайт на GitHub Pages появится через минуту-две' : '',
    step.demo ? 'Адрес Pages стал веб-демо поста' : ''
  ].filter(Boolean);
  const links = [githubLink(step.url, 'Репозиторий'), githubLink(step.pages, 'Открыть сайт'), step.demo && step.projectId ? `<button type="button" class="fix-link" data-action="open-project" data-id="${escapeHtml(step.projectId)}">Открыть пост</button>` : ''].join('');
  return `<div class="tstep posted">${icon('branch')}<div class="tstep-main"><p>${head}</p>${step.fullName ? `<b>${escapeHtml(step.fullName)}</b>` : ''}${lines.map(line => `<small class="tstep-kind">${line}</small>`).join('')}${links}</div></div>`;
}

// A question of the AI to the person: may it run a command, or which way to go. While the task waits, the one who
// may answer gets the buttons; afterwards it is one line with the answer.
const toolAsks = { Bash: 'команду', run_command: 'команду', PowerShell: 'команду', WebFetch: 'открыть страницу', WebSearch: 'поиск в интернете', Write: 'создать файл', Edit: 'изменить файл', MultiEdit: 'изменить файл', NotebookEdit: 'изменить файл', Permissions: 'больше прав для команд' };
function askHtml(step, key, { active = false, answer = {} } = {}) {
  const taskId = escapeHtml(step.taskId || '');
  if (step.type === 'question') {
    const reply = step.answer ? Object.values(step.answer.answers || {}).join('; ') : '';
    if (step.answer || !active) return keyed(`<div class="tstep ask done">${icon('comment')}<div class="tstep-main"><p>${escapeHtml(step.questions?.[0]?.question || 'Вопрос')}</p>${reply ? `<small class="tstep-kind">Ответ: ${escapeHtml(reply)}</small>` : '<small class="tstep-kind">Без ответа</small>'}</div></div>`, key);
    const can = answer.question;
    // Each option is a row with its number — 1, 2, 3 pick it from the keyboard — and a tick when chosen; the
    // topic sits over the question as a small label.
    const questions = (step.questions || []).map((item, at) => `<fieldset class="ask-q" data-question="${escapeHtml(item.question)}"><legend>${item.header ? `<small class="ask-head">${escapeHtml(item.header)}</small>` : ''}<span>${escapeHtml(item.question)}</span></legend>${(item.options || []).map((option, index) => `<label class="ask-option"><input type="${item.multiSelect ? 'checkbox' : 'radio'}" name="q${at}" value="${escapeHtml(option.label)}"${can ? '' : ' disabled'}>${index < 9 ? `<kbd aria-hidden="true">${index + 1}</kbd>` : ''}<span><b>${escapeHtml(option.label)}</b>${option.description ? `<small>${escapeHtml(option.description)}</small>` : ''}</span><i class="ask-tick" aria-hidden="true">${icon('check')}</i></label>`).join('')}<input class="ask-own" type="text" name="q${at}-own" maxlength="1000" placeholder="Или напиши свой ответ"${can ? '' : ' disabled'}></fieldset>`).join('');
    return keyed(`<form class="tstep ask open" data-ask-form="${escapeHtml(step.id)}" data-task="${taskId}">${icon('comment')}<div class="tstep-main"><p class="ask-title">ИИ спрашивает</p>${questions}${can ? '<button class="btn btn-primary btn-sm" type="submit">Ответить</button>' : '<small class="tstep-kind">Ответит автор задачи или владелец</small>'}</div></form>`, key);
  }
  const what = toolAsks[step.tool] || (String(step.tool || '').startsWith('mcp__') ? `инструмент ${toolName(step.tool)}` : `инструмент ${step.tool || ''}`);
  const detail = `${step.text ? `<small class="tstep-kind">${escapeHtml(step.text)}</small>` : ''}${step.command ? `<pre class="cmd">$ ${escapeHtml(step.command)}</pre>` : step.path ? `<code>${escapeHtml(step.path)}</code>` : ''}`;
  if (step.answer || !active) {
    const allowed = step.answer?.allow === true;
    return keyed(`<div class="tstep ask done ${allowed ? 'allowed' : 'denied'}">${icon(allowed ? 'check' : 'lock')}<div class="tstep-main"><p>${step.answer ? allowed ? step.answer.always ? 'Разрешено до конца задачи' : 'Разрешено' : 'Запрещено' : 'Без ответа'}: ${escapeHtml(what)}</p>${detail}${step.answer?.text ? `<small class="tstep-kind">${escapeHtml(step.answer.text)}</small>` : ''}</div></div>`, key);
  }
  const buttons = answer.tool
    ? `<div class="ask-actions"><button class="btn btn-primary btn-sm" type="button" data-action="ask-allow" data-task="${taskId}" data-ask="${escapeHtml(step.id)}" data-allow="1">Разрешить</button><button class="btn btn-ghost btn-sm" type="button" data-action="ask-allow" data-task="${taskId}" data-ask="${escapeHtml(step.id)}" data-allow="1" data-always="1">Всегда в этой задаче</button><button class="btn btn-ghost btn-sm" type="button" data-action="ask-allow" data-task="${taskId}" data-ask="${escapeHtml(step.id)}" data-allow="0">Запретить</button></div>`
    : '<small class="tstep-kind">Разрешить может только владелец</small>';
  return keyed(`<div class="tstep ask open">${icon('lock')}<div class="tstep-main"><p class="ask-title">ИИ просит разрешения: ${escapeHtml(what)}</p>${detail}${buttons}</div></div>`, key);
}

function stepHtml(step, key = '', open = false, options = {}) {
  if (step.kind === 'ask') return askHtml(step, key, options);
  if (step.kind === 'user') return keyed(`<div class="tstep you">${icon('user')}<div class="tstep-main"><small class="tstep-kind">Добавлено во время работы${step.handle && options.me && step.handle !== options.me ? ` · @${escapeHtml(step.handle)}` : ''}</small><p>${escapeHtml(step.text || '')}</p></div></div>`, key);
  if (step.kind === 'start') return keyed(`<div class="tstep meta">${icon('sparkle')}<span>${escapeHtml(engineNames[step.engine] || step.engine || 'Агент')}${step.version ? ` ${escapeHtml(step.version)}` : ''}${step.model ? ` · ${escapeHtml(step.model)}` : ''}${step.mode ? ` · ${escapeHtml(modeNames[step.mode] || step.mode)}` : ''}</span></div>`, key);
  if (step.kind === 'thinking') return keyed(`<details class="tstep thinking"${open ? ' open' : ''}><summary>${icon('sparkle')}<span>Размышляет</span><em>${escapeHtml(step.text.split('\n')[0].slice(0, 90))}</em></summary><div class="say">${inlineMarkdown(step.text)}</div></details>`, key);
  if (step.kind === 'text') return keyed(`<div class="tstep say">${inlineMarkdown(step.text)}</div>`, key);
  if (step.kind === 'tool') return step.tool === 'plan' ? keyed(planStep(step), key) : toolRow(step, key, open);
  if (step.kind === 'preview') return keyed(`<div class="tstep preview">${icon('eye')}<div class="tstep-main"><p>Проект можно открыть в браузере${step.port ? ` · сервер на порту ${step.port}` : ' · файлы папки как сайт'}</p><button class="btn btn-primary btn-sm" type="button" data-action="open-preview" data-task="${escapeHtml(step.taskId || '')}" data-port="${Number(step.port) || ''}" data-path="${escapeHtml(step.path || '')}">${icon('external')} Открыть превью</button></div></div>`, key);
  if (step.kind === 'revert') return keyed(`<div class="tstep meta">${icon(step.undo ? 'refresh' : 'undo')}<span>${step.undo ? 'Изменения задачи вернулись в папку' : `Папка откачена к началу этой задачи · ${step.files} ${stepPlural(step.files, 'файл', 'файла', 'файлов')}`}</span></div>`, key);
  if (step.kind === 'notice') return keyed(`<div class="tstep meta">${icon('lock')}<span>${escapeHtml(step.text)}</span></div>`, key);
  if (step.kind === 'image') return shotsHtml([step], '', key);
  if (step.kind === 'update') return keyed(postedStep(step), key);
  if (step.kind === 'github') return keyed(githubStep(step), key);
  if (step.kind === 'changes') return keyed(`<div class="tstep changed">${icon('branch')}<div class="tstep-main"><p>Файлы, изменённые задачей · ${step.files.length}</p><ul class="file-list">${step.files.slice(0, 30).map(file => `<li><b class="fs fs-${escapeHtml(file.status.replace(/\?/g, 'n'))}">${escapeHtml(file.status)}</b>${escapeHtml(file.path)}<small>${escapeHtml(fileStatus[file.status] || '')}</small></li>`).join('')}</ul></div></div>`, key);
  if (step.kind === 'error') return keyed(`<div class="tstep failure">${icon('close')}<div class="tstep-main"><p>${inlineMarkdown(step.text || 'Ошибка')}</p>${step.hint ? `<p class="hint">${escapeHtml(step.hint)}</p>` : ''}${fixButton(step.hint)}</div></div>`, key);
  return '';
}

/* Where a run stands, the way run lists show it: a tone (work — working; ask — waits for the person;
   ok, fail, idle — a computer away or a stop), the status word and the clock, then the rest in grey. */
export function runState(task, now = Date.now()) {
  const { tools, files, done } = summarizeTask(task.events);
  const waiting = isActive(task.status) && buildSteps(task.events).some(step => step.kind === 'ask' && !step.answer);
  const tone = waiting ? 'ask' : task.status === 'done' ? 'ok' : ['error', 'interrupted'].includes(task.status) ? 'fail' : ['waiting', 'cancelled'].includes(task.status) ? 'idle' : 'work';
  const label = waiting ? 'Ждёт ответа' : statusNames[task.status] || task.status;
  const time = task.status === 'waiting' ? '' : formatDuration(done?.durationMs || (task.finishedAt || now) - task.createdAt);
  const rest = [];
  if (tools) rest.push(`${tools} ${stepPlural(tools, 'шаг', 'шага', 'шагов')}`);
  if (files.length) rest.push(`файлов: ${files.length}`);
  if (typeof task.costUsd === 'number' && task.costUsd > 0) rest.push(`$${task.costUsd.toFixed(task.costUsd < 0.1 ? 3 : 2)}`);
  return { tone, label, time, rest: rest.join(' · '), key: `${tone}:${task.status}` };
}

export function runMeta(task, now = Date.now()) {
  const { label, time, rest } = runState(task, now);
  return [label, time, rest].filter(Boolean).join(' · ');
}

// The status as a coloured pill with its clock; `data-run-pill` names the state, so a tick changes only the time.
export function runPillHtml(task, now = Date.now()) {
  const { tone, label, time, key } = runState(task, now);
  const mark = tone === 'work' ? '<i class="spin"></i>' : tone === 'ask' ? '<i class="pulse"></i>' : tone === 'ok' ? icon('check') : task.status === 'waiting' ? icon('clock') : icon('close');
  return `<span class="run-pill ${tone}" data-run-pill="${escapeHtml(key)}">${mark}<b>${escapeHtml(label)}</b>${time ? `<time>${escapeHtml(time)}</time>` : ''}</span>`;
}

const isRow = step => step.kind === 'tool' && step.tool !== 'plan';
// What the task left to open — the preview, the post in the feed or its update, GitHub — and a revert of its
// folder: under the answer once the task is over, as the cards under a message in a chat. While it works they
// come in the order the AI made them.
const isResult = step => ['preview', 'update', 'github', 'revert'].includes(step.kind);

// The run as keyed blocks: `opened` holds what the person opened or closed by hand (key → true/false).
export function runBlocks(task, opened = {}, options = {}) {
  const { steps, done } = summarizeTask(task.events);
  const active = isActive(task.status);
  const visible = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.kind !== 'done' && (active || !isResult(step)) && !(step.kind === 'text' && done?.text && step.text.trim() === done.text.trim()));
  const blocks = [];
  for (let at = 0; at < visible.length;) {
    const { step, index } = visible[at];
    const same = test => { let end = at; while (end < visible.length && test(visible[end].step)) end += 1; return end; };
    if (isRow(step)) {
      const end = same(isRow);
      const items = visible.slice(at, end);
      if (items.length >= 3) {
        const key = `g${index}`;
        const live = active && end === visible.length;
        blocks.push({ key, html: groupHtml(items, key, opened[key] ?? live, opened, live) });
      } else for (const item of items) blocks.push({ key: `s${item.index}`, html: toolRow(item.step, `s${item.index}`, opened[`s${item.index}`], opened) });
      at = end;
    } else if (step.kind === 'image') {
      const end = same(item => item.kind === 'image');
      blocks.push({ key: `i${index}`, html: shotsHtml(visible.slice(at, end).map(item => item.step), task.id, `i${index}`) });
      at = end;
    } else {
      const html = stepHtml(step.kind === 'ask' || step.kind === 'preview' ? { ...step, taskId: task.id } : step, `s${index}`, opened[`s${index}`], { ...options, active });
      if (html) blocks.push({ key: `s${index}`, html });
      at += 1;
    }
  }
  // The words the model is writing now, until the finished text takes their place.
  const draft = active && task.draft?.text?.trim() ? task.draft : null;
  if (draft?.of === 'thinking') blocks.push({ key: 'draft', html: `<div class="tstep thinking live" data-key="draft"><p>${icon('sparkle')}<span>Размышляет</span><em>${escapeHtml(draft.text.trim().split('\n').at(-1).slice(-120))}</em></p></div>` });
  else if (draft) blocks.push({ key: 'draft', html: `<div class="tstep say draft" data-key="draft">${inlineMarkdown(draft.text)}<i class="caret"></i></div>` });
  if (active) blocks.push({ key: 'live', html: `<div class="run-live" data-key="live"><span class="dots"><i></i><i></i><i></i></span>${task.status === 'waiting' ? 'Компьютер не в сети — задача начнётся, когда агент подключится' : task.status === 'running' ? 'Работает…' : 'Передаём задачу…'}</div>` });
  return blocks;
}

// mini: '' (no button), 'off' or 'on' — the mini window (src/mini.js) of a task that runs on this phone.
export function runHeadHtml(task, { canCancel = false, now = Date.now(), mini = '' } = {}) {
  const active = isActive(task.status);
  const miniButton = mini && active ? `<button type="button" class="run-mini has-tip" data-action="mini-window" data-id="${escapeHtml(task.id)}" aria-pressed="${mini === 'on'}" aria-label="Мини-окно — задача не остановится, даже если уйти из Safari">${icon('pip')}</button>` : '';
  return `<header class="run-head">${runPillHtml(task, now)}<span class="run-meta" data-run-meta>${escapeHtml(runState(task, now).rest)}</span>${miniButton}${canCancel && active ? `<button class="btn btn-ghost btn-xs" data-action="cancel-task" data-id="${escapeHtml(task.id)}">Остановить</button>` : ''}</header>`;
}

export function runTailHtml(task) {
  const { steps, done } = summarizeTask(task.events);
  const answer = done?.text ? `<div class="run-answer">${inlineMarkdown(done.text)}</div>` : '';
  const denied = done?.denied?.length ? `<p class="run-denied">${icon('lock')} Не разрешено в этом режиме: ${escapeHtml([...new Set(done.denied)].join(', '))}. Выбери режим выше, если нужно.</p>` : '';
  const results = isActive(task.status) ? '' : steps.filter(isResult).map(step => stepHtml(step.kind === 'preview' ? { ...step, taskId: task.id } : step)).join('');
  return `<div class="run-tail" data-run-tail>${answer}${denied}${results ? `<div class="run-results">${results}</div>` : ''}</div>`;
}

// The words of the answer, to copy: the last thing the AI said (a task that stopped has no final answer).
export function answerText(task) {
  const { steps, done } = summarizeTask(task.events);
  return String(done?.text || steps.filter(step => step.kind === 'text').at(-1)?.text || '').trim();
}

export function renderRun(task, { canCancel = false, now = Date.now(), opened = {}, remember = null, answer = {}, me = '', mini = '' } = {}) {
  const blocks = runBlocks(task, opened, { answer, me });
  remember?.(blocks);
  return `<article class="run ${escapeHtml(task.status)}" data-run="${escapeHtml(task.id)}">${runHeadHtml(task, { canCancel, now, mini })}<div class="run-steps">${blocks.map(block => block.html).join('')}</div>${runTailHtml(task)}</article>`;
}
