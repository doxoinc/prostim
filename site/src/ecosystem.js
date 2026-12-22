// One project across the three parts of dotop: its post in the feed, its code and AI tasks in
// ИИ-мир, and its way to Steam. Shared by the browser and the server.
import { recorderTag } from './bugs.js';
import { payCents } from './money.js';

export const steamStatuses = [
  ['none', 'Без Steam'],
  ['preparing', 'Готовлюсь к Steam'],
  ['applied', 'Заявка у издателя'],
  ['coming', 'Скоро в Steam'],
  ['released', 'Вышла в Steam']
];

// A request to finance a project, sent from its post to the author's «Финансирование» folder.
export const fundingKinds = [['investment', 'Инвестиции'], ['sponsor', 'Спонсорство'], ['publisher', 'Издательство']];
export const fundingAmounts = [['small', 'до $1 000'], ['medium', '$1–10 тыс.'], ['large', '$10–50 тыс.'], ['huge', 'от $50 тыс.'], ['talk', 'обсудим']];

export function cleanSteam(value, current = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const status = steamStatuses.some(([key]) => key === source.status) ? source.status : current.status || 'none';
  const checklist = { ...(current.checklist || {}) };
  for (const item of manualSteamItems) if (typeof source.checklist?.[item.id] === 'boolean') checklist[item.id] = source.checklist[item.id];
  const releaseAt = Number(source.releaseAt) > 0 ? Math.round(Number(source.releaseAt)) : source.releaseAt === 0 ? 0 : current.releaseAt || 0;
  const price = source.price !== undefined ? cleanSteamPrice(source.price) : cleanSteamPrice(current.price);
  return { status, checklist, releaseAt, price };
}

// The price from the Steam store: cents, the currency, the sale percent and Steam's own text («$0.99»).
export function cleanSteamPrice(value) {
  if (!value || typeof value !== 'object') return null;
  const amount = Math.round(Number(value.amount));
  if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) return null;
  return {
    amount, initial: Math.max(amount, Math.round(Number(value.initial) || amount)),
    currency: /^[A-Z]{3}$/.test(value.currency) ? value.currency : 'USD',
    discount: Math.max(0, Math.min(99, Math.round(Number(value.discount) || 0))),
    text: String(value.text || '').trim().slice(0, 24)
  };
}

/* The way to Steam: what the author ticks, what the feed proves and what the repository shows */

export const manualSteamItems = [
  { id: 'build', icon: 'box', title: 'Рабочий билд' },
  { id: 'trailer', icon: 'film', title: 'Трейлер' },
  { id: 'shots', icon: 'image', title: 'Скриншоты' },
  { id: 'text', icon: 'text', title: 'Описание для Steam' },
  { id: 'art', icon: 'grid', title: 'Капсулы и обложки' },
  { id: 'price', icon: 'tag', title: 'Цена и регионы' }
];

// Signals from the feed that a publisher looks at: people who wait for updates, players of the demo,
// people who watch to the end, clicks to the Steam page.
export const feedSteamGoals = [
  { id: 'watchers', icon: 'bell', title: 'Следят за проектом', goal: 10 },
  { id: 'plays', icon: 'play', title: 'Сыграли в демо', goal: 20 },
  { id: 'retention', icon: 'clock', title: 'Досматривают пост', goal: 40, unit: '%' },
  { id: 'wishlists', icon: 'gamepad', title: 'Переходы в Steam', goal: 10 },
  { id: 'reports', icon: 'check', title: 'Отчёты тестеров', goal: 5 }
];

export const repoSteamItems = [
  { id: 'readme', icon: 'doc', title: 'README в репозитории' },
  { id: 'license', icon: 'shield', title: 'Лицензия' },
  { id: 'screens', icon: 'image', title: 'Папка со скриншотами' },
  { id: 'buildFiles', icon: 'download', title: 'Собранный билд' }
];

const buildPattern = /(^|\/)(build|builds|dist|export|exports|release|releases)(\/|$)|\.(exe|apk|aab|ipa|dmg|pck|x86_64|appimage|zip)$/i;

// What a file list of the project says about its readiness.
export function repoChecks(entries) {
  const files = (Array.isArray(entries) ? entries : []).filter(entry => entry && typeof entry.path === 'string');
  const top = files.filter(entry => !entry.path.includes('/') && !entry.dir).map(entry => entry.path.toLowerCase());
  const pictures = files.filter(entry => !entry.dir && /\.(png|jpe?g|webp|gif)$/i.test(entry.path) && /(screen|shot|скрин|media|press)/i.test(entry.path)).length;
  return {
    readme: top.some(name => name.startsWith('readme')),
    license: top.some(name => name.startsWith('license') || name.startsWith('licence') || name.startsWith('copying')),
    screens: pictures >= 3,
    buildFiles: files.some(entry => buildPattern.test(entry.path)),
    pictures,
    files: files.length
  };
}

export function steamReadiness(project, { watchers = 0, stats = {}, retention = 0, repo = null, reports = 0 } = {}) {
  const checklist = project?.steam?.checklist || {};
  const values = { watchers, plays: Number(stats.plays) || 0, retention: Math.round(retention * 100), wishlists: Number(stats.wishlists) || 0, reports: Number(reports) || 0 };
  const manual = manualSteamItems.map(item => ({ ...item, kind: 'manual', done: Boolean(checklist[item.id]) }));
  const feed = feedSteamGoals.map(item => ({ ...item, kind: 'feed', value: values[item.id], done: values[item.id] >= item.goal, share: Math.min(1, values[item.id] / item.goal) }));
  const code = repo ? repoSteamItems.map(item => ({ ...item, kind: 'repo', done: Boolean(repo[item.id]) })) : [];
  const all = [...manual, ...feed, ...code];
  const done = all.filter(item => item.done).length;
  return { items: all, done, total: all.length, percent: Math.round(done / Math.max(1, all.length) * 100) };
}

// A publisher notices a game that holds people: enough views, a good interest score and people who
// save it or wait for its updates.
export function publisherShouldNotice(project, quality, { watchers = 0, saves = 0 } = {}) {
  if (!project || project.category !== 'games' || project.publisherNoticed) return false;
  return quality.impressions >= 30 && quality.score >= 0.55 && watchers + saves >= 3;
}

/* Sparks: a reward for help that shipped */

// dotop makes new sparks for one thing only: a report or a review the author gave to the AI, fixed and published
// in an update. A pin, «Помогло» or «взяли в работу» cost the author nothing, so two accounts could trade them
// forever; an update can be traded too, so one author rewards one person at most SPARK_PAIR_LIMIT times a month
// (see the server). Everything else moves sparks that already exist: an author's own bounty, gifts.
export const sparkRules = {
  fixed: { amount: 50, label: 'Твой отзыв вышел в обновлении', hint: 'Автор отдал твой отчёт или отзыв ИИ и выпустил исправление' }
};
export const SPARK_PAIR_LIMIT = 3;
export const sparkPrices = { boostDay: 500, plusWeek: 300 };
// Sparks for money. A spark is worth about two cents: a day of promotion is 500 sparks or $9.99 ($7.99 with Plus);
// the bigger packs give a little more.
export const sparkPacks = [
  { sparks: 100, price: 1.99 },
  { sparks: 500, price: 8.99, best: true },
  { sparks: 1500, price: 24.99 }
];

/* Playtests: the author hands players a task, a build, a prompt and, if wanted, the project folder in
   ИИ-мир; the players send back a report step by step. One open playtest per project. */

export const playtestAccess = [
  ['none', 'Только билд', 'Тестер получает ссылку, шаги и промпт'],
  ['view', 'Смотреть папку', 'Видит задачи ИИ и файлы проекта в ИИ-мире'],
  ['run', 'Ставить задачи ИИ', 'Может сам запускать промпт в папке проекта'],
  ['repo', 'Код на GitHub', 'Приватная копия без истории, у каждого тестера своя ветка']
];
// The folder of the project in ИИ-мир is shared only for these two.
export const folderAccess = access => access === 'view' || access === 'run';

// What an author gives for one comment, and what they set aside for comments at once.
export const tipAmounts = [5, 10, 25, 50];
export const potAmounts = [0, 100, 300, 1000, 2500];
export const POT_MAX = 100000;
export const PLAYTEST_STEPS = 10;
export const PLAYTEST_SLOTS = 50;
// Places for testers: 10 without Plus, 50 with it.
export const playtestSlots = { free: 10, plus: PLAYTEST_SLOTS };
// Sparks the author adds from their own balance to each accepted report, on top of the usual reward.
export const playtestBounties = [0, 10, 25, 50];

const playtestLine = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const playtestBlock = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

// What the author writes; `link` makes a web address safe or empty (the server and the browser pass their own).
export function cleanPlaytest(value, current = {}, link = url => url) {
  const source = value && typeof value === 'object' ? value : {};
  const steps = (Array.isArray(source.steps) ? source.steps : String(source.steps ?? '').split('\n'))
    .map(step => playtestLine(step, 200).replace(/^(\d+[.)]|[-•*])\s*/, '')).filter(Boolean).slice(0, PLAYTEST_STEPS);
  const access = playtestAccess.some(([key]) => key === source.access) ? source.access : 'none';
  return {
    title: playtestLine(source.title, 100),
    steps,
    build: link(playtestLine(source.build, 500)) || '',
    platform: playtestLine(source.platform, 60),
    version: playtestLine(source.version, 24),
    notes: playtestBlock(source.notes, 1000),
    prompt: playtestBlock(source.prompt, 2000),
    access,
    // The author picks who tests: a request first, then the seat. Always so when the code is opened.
    approve: access === 'repo' || source.approve === true,
    slots: Math.max(1, Math.min(PLAYTEST_SLOTS, Math.round(Number(source.slots) || current.slots || 10))),
    // Sparks, or cents of real money: a round pays in one of them.
    bounty: source.money === true ? payCents(source.bounty) : playtestBounties.includes(Number(source.bounty)) ? Number(source.bounty) : 0,
    money: source.money === true
  };
}

// A tester's report: each step passed, failed or skipped, with a note.
export function cleanTestResults(value, steps) {
  const list = Array.isArray(value) ? value : [];
  return steps.map((step, index) => {
    const item = list[index] && typeof list[index] === 'object' ? list[index] : {};
    return { step, ok: item.ok === true ? true : item.ok === false ? false : null, note: playtestLine(item.note, 300) };
  });
}

export function testTally(results) {
  return { passed: results.filter(item => item.ok === true).length, failed: results.filter(item => item.ok === false).length, total: results.length };
}

// The report as a comment: readable for people and complete for an AI task made from it.
export function testReportText(playtest, results, text = '', env = {}) {
  const { passed, failed, total } = testTally(results);
  const head = `Тест-задание «${playtest.title}»: ${failed ? `не прошло ${failed} из ${total}` : passed === total ? `всё прошло (${total} из ${total})` : `прошло ${passed} из ${total}`}.`;
  const where = [env.platform || playtest.platform, playtest.version ? `версия ${playtest.version}` : ''].filter(Boolean).join(', ');
  const lines = results.map((item, index) => `${item.ok === true ? '✓' : item.ok === false ? '✗' : '–'} ${index + 1}. ${item.step}${item.note ? ` — ${item.note}` : ''}`);
  const report = [head, where ? `Где проверял: ${where}.` : '', lines.join('\n'), playtestBlock(text, 1200)].filter(Boolean).join('\n');
  return env.full ? report : report.slice(0, 2400);
}

// A first draft of the playtest from the post: what to check depends on what the project has.
export function playtestDraft(project) {
  const steps = project?.demo
    ? ['Открой демо и пройди обучение', 'Поиграй 5 минут и попробуй всё, что видишь на экране', 'Запиши, где застрял или что было непонятно', 'Проверь звук, управление и что игра не тормозит']
    : ['Скачай или открой билд по ссылке', 'Запусти и пройди первые 5 минут', 'Запиши, где застрял или что было непонятно', 'Проверь, что ничего не вылетает'];
  return { title: `Первые 5 минут в «${String(project?.title || 'игре').slice(0, 60)}»`, steps, build: project?.demo || '', platform: '', version: '', notes: '', prompt: '', access: 'none', slots: 10, bounty: 0 };
}

/* Drafts between the parts */

const clipText = (text, max) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

export function taskFromComment(project, comment) {
  const who = comment.handle ? `@${comment.handle}` : comment.name || 'Игрок';
  return `Игрок ${who} пишет в комментариях к «${project.title}»:\n«${String(comment.text || '').trim()}»\n\nРазберись, в чём причина, и исправь. Если данных мало — напиши, что уточнить у игрока.`;
}

// A plan of fixes from everything players wrote: the bare reactions the AI put aside stay out of it.
export function taskFromComments(project, comments) {
  const quotes = (comments || []).filter(comment => comment.text && !comment.ai?.noise).slice(-30).map(comment => `— ${clipText(comment.text, 240)}`).join('\n');
  return `Разбери отзывы игроков о «${project.title}» и составь план правок: сначала баги, потом просьбы.\n\nКомментарии:\n${quotes}`;
}

// A project update from a finished AI task: its request as the title, its answer and the latest commits as the text.
export function updateFromTask(task, commits = []) {
  const done = [...(task?.events || [])].reverse().find(event => event.kind === 'done');
  const title = clipText(String(task?.prompt || '').split(/[.\n!?]/)[0], 90) || 'Обновление';
  const answer = clipText(done?.text || '', 900);
  const log = (commits || []).slice(0, 6).map(commit => `• ${clipText(commit.subject, 120)}`).join('\n');
  return { title, text: [answer, log ? `Изменения:\n${log}` : ''].filter(Boolean).join('\n\n').slice(0, 2000) };
}

const kindTitles = { bug: 'Баги и проблемы', idea: 'Просьбы и идеи', question: 'Вопросы', solution: 'Решения от игроков', review: 'Отзывы и впечатления', other: 'Другое' };
const tagNames = { visuals: 'графика', controls: 'управление', sound: 'звук', idea: 'идея', mood: 'атмосфера', bugs: 'баги', hard: 'сложно', unclear: 'непонятно', slow: 'тормозит', short: 'мало контента' };

const aiTagTitles = { bug: 'Баги', perf: 'Производительность', ux: 'Удобство', balance: 'Баланс', idea: 'Рекомендации', improve: 'Улучшения', question: 'Вопросы', critique: 'Критика', praise: 'Похвала' };
const aiTagOrder = ['bug', 'perf', 'ux', 'balance', 'improve', 'idea', 'critique', 'question', 'praise'];
const aiPriorityRank = { high: 0, medium: 1, low: 2, '': 3 };
const aiPriorityMark = { high: '❗ важно', medium: '', low: 'мелочь' };

// Several pieces of feedback as one task: grouped by kind, bugs first, with the stars and marks of demo reviews.
// Comments the AI has read go by its tags instead: important first, each with its gist and the words as written.
export function taskFromFeedback(project, comments) {
  const read = (comments || []).filter(comment => comment.ai?.tags?.length);
  if (read.length && read.length === (comments || []).length) {
    const groups = aiTagOrder.map(tag => {
      const list = read.filter(comment => aiTagOrder.find(key => comment.ai.tags.includes(key)) === tag)
        .sort((left, right) => aiPriorityRank[left.ai.priority || ''] - aiPriorityRank[right.ai.priority || '']);
      if (!list.length) return '';
      const lines = list.map((comment, index) => {
        const who = comment.handle ? `@${comment.handle}` : comment.name || 'игрок';
        const mark = aiPriorityMark[comment.ai.priority || ''];
        return `${index + 1}. ${comment.ai.summary || clipText(comment.text, 160)}${mark ? ` (${mark})` : ''}\n   ${who}: «${clipText(comment.text || 'без текста', 400)}»`;
      }).join('\n');
      return `${aiTagTitles[tag]}:\n${lines}`;
    }).filter(Boolean).join('\n\n');
    return `Отзывы игроков о «${project.title}», разобранные ИИ: по темам, важное — первым.\n\n${groups}\n\nИсправь баги, оцени рекомендации и улучшения и сделай те, что подходят проекту. В конце ответа коротко перечисли, что сделано по каждому пункту, — это станет обновлением для игроков.`;
  }
  const order = ['bug', 'idea', 'question', 'solution', 'review', 'other'];
  const groups = order.map(kind => {
    const list = (comments || []).filter(comment => (comment.kind || 'other') === kind);
    if (!list.length) return '';
    const lines = list.map((comment, index) => {
      const who = comment.handle ? `@${comment.handle}` : comment.name || 'игрок';
      const review = comment.review ? ` (★${comment.review.stars}${comment.review.tags?.length ? `, ${comment.review.tags.map(tag => tagNames[tag] || tag).join(', ')}` : ''})` : '';
      return `${index + 1}. ${who}${review}: «${clipText(comment.text || 'без текста', 400)}»`;
    }).join('\n');
    return `${kindTitles[kind]}:\n${lines}`;
  }).filter(Boolean).join('\n\n');
  return `Отзывы игроков о «${project.title}» после демо и в комментариях.\n\n${groups}\n\nИсправь баги, оцени просьбы и сделай те, что подходят игре. В конце ответа коротко перечисли, что сделано по каждому пункту, — это станет обновлением для игроков.`;
}

export function demoTaskPrompt(project, origin = 'https://dotop.app') {
  const build = `Собери веб-версию «${project.title}» (HTML5 / WebGL), чтобы в неё можно было играть в браузере с телефона и компьютера, и опубликуй её туда, где проект уже настроен: GitHub Pages, itch.io (butler), Netlify, Vercel или Cloudflare Pages. Если ничего не настроено — опиши по шагам, что нужно сделать. В конце ответа напиши ссылку на играбельную версию отдельной строкой.`;
  return [build, 'Чтобы игроки могли прислать баг вместе с записью игры, добавь в head страницы, раньше других скриптов, эту строку:', recorderTag(origin)].join('\n');
}

const demoHosts = /https:\/\/(?:[\w-]+\.)*(?:github\.io|itch\.io|itch\.zone|netlify\.app|vercel\.app|pages\.dev|gitlab\.io|surge\.sh|glitch\.me)(?:\/[^\s)<>"'«»]*)?/giu;

// The last link to a known web host in the agent's answer is the new demo.
export function demoUrlFromText(text) {
  const found = String(text || '').match(demoHosts);
  return found ? found[found.length - 1].replace(/[.,;:!]+$/, '') : '';
}

const feedbackSteps = 'Что сделать:\n1. Найди в коде, к чему относится этот отзыв.\n2. Если это баг — найди причину; если просьба — придумай самое простое решение, которое подходит игре.\n3. Внеси правку и проверь, что остальное работает.\n4. В конце коротко опиши для игроков, что изменилось.\nЕсли из отзыва непонятно, что именно не так, — не гадай: перечисли, что уточнить у игрока.';

const kindWords = { bug: 'сообщение о баге', idea: 'идею', question: 'вопрос', solution: 'решение', review: 'отзыв', other: 'комментарий' };

// A comment as a task the agent can act on: the project, the player's words, the thread around them and
// where to start. Used when there is no AI to write the task, and as the material when there is.
export function promptFromComment(project, comment, { thread = [], files = [], readme = '' } = {}) {
  const who = comment.handle ? `@${comment.handle}` : comment.name || 'Игрок';
  const about = [project.summary, (project.tags || []).filter(tag => tag !== 'Новый проект').join(', '), (project.madeWith || []).length ? `сделано на ${project.madeWith.join(', ')}` : ''].filter(Boolean).join(' · ');
  const review = comment.review ? ` (★${comment.review.stars}${comment.review.tags?.length ? `, ${comment.review.tags.map(tag => tagNames[tag] || tag).join(', ')}` : ''})` : '';
  const replies = thread.filter(item => item.text && item.id !== comment.id).slice(-8).map(item => `— ${item.handle ? `@${item.handle}` : item.name || 'игрок'}${item.byAuthor ? ' (автор)' : ''}: «${clipText(item.text, 300)}»`).join('\n');
  const top = files.filter(Boolean).slice(0, 30).join(', ');
  const readmeLine = clipText(String(readme || '').replace(/^#.*$/m, ''), 400);
  return [
    `Проект «${project.title}»${about ? ` — ${about}` : ''}.`,
    readmeLine ? `Из README: ${readmeLine}` : '',
    `${who} оставил ${kindWords[comment.kind] || kindWords.other}${review}:\n«${String(comment.text || '').trim() || 'без текста'}»`,
    replies ? `Уточнения в обсуждении:\n${replies}` : '',
    top ? `Файлы в корне проекта: ${top}` : '',
    feedbackSteps
  ].filter(Boolean).join('\n\n');
}

// A direct message as a task, when someone wrote to the author in private rather than under the post.
export function promptFromMessage(project, message, { files = [], readme = '' } = {}) {
  const who = message.handle ? `@${message.handle}` : message.name || 'Игрок';
  const top = files.filter(Boolean).slice(0, 30).join(', ');
  const readmeLine = clipText(String(readme || '').replace(/^#.*$/m, ''), 400);
  return [
    `Проект «${project.title}»${project.summary ? ` — ${project.summary}` : ''}.`,
    readmeLine ? `Из README: ${readmeLine}` : '',
    `${who} написал автору в личные сообщения:\n«${String(message.text || '').trim() || 'без текста'}»`,
    top ? `Файлы в корне проекта: ${top}` : '',
    feedbackSteps
  ].filter(Boolean).join('\n\n');
}

/* Supporting a post: gifts in sparks that everyone sees, a goal, the author's own page for money and a
   door for investors. Sparks stay inside dotop; money for a project goes to the author's own page
   (Boosty, Patreon, PayPal…) and never passes through the site. */

export const postGifts = [
  { id: 'spark', icon: 'sparkle', label: 'Искра', price: 5, hint: 'Так держать' },
  { id: 'bug', icon: 'bug', label: 'На багфикс', price: 25, hint: 'Чтобы чинилось быстрее' },
  { id: 'build', icon: 'code', label: 'Ночной билд', price: 50, hint: 'За ещё одну сборку' },
  { id: 'flame', icon: 'flame', label: 'Огонь', price: 100, hint: 'Проект, который ждут' },
  { id: 'rocket', icon: 'rocket', label: 'На релиз', price: 300, hint: 'Довести до выхода' }
];
export const FUNDING_GOAL_MAX = 1000000;
export const GIFT_TEXT = 140;

// Support shows on a post once its author turned it on: by the switch, or — in posts saved before there was one —
// by filling in anything of the form. Gifts that came earlier do not turn it on.
export function supportOn(funding) {
  if (!funding) return false;
  if (typeof funding.on === 'boolean') return funding.on;
  return Boolean(Number(funding.goal) || funding.link || funding.text || funding.rewards?.length);
}

// The author's settings: is it on, a goal in sparks (0 — no goal), what the support is for, a page for money, investors.
export function cleanFunding(value) {
  const source = value && typeof value === 'object' ? value : {};
  const goal = Math.max(0, Math.min(FUNDING_GOAL_MAX, Math.round(Number(source.goal) || 0)));
  let link = '';
  try {
    const url = new URL(String(source.link || '').trim());
    if (url.protocol === 'https:' && url.hostname.includes('.') && url.href.length <= 300) link = url.href;
  } catch {}
  const funding = { goal, text: clipText(source.text, 200), link, investors: source.investors === true, rewards: cleanRewards(source.rewards) };
  return { on: supportOn({ ...funding, on: source.on }), ...funding };
}

/* Rewards for support, like on Kickstarter: from so many sparks a supporter gets a digital or a physical thing
   (a name in the credits, a Steam key, a poster). A limited one runs out; for a physical one the supporter
   writes where to send it, and only the author sees that. */
export const REWARD_MAX = 8;
export function cleanRewards(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, REWARD_MAX).map((item, index) => {
    const title = clipText(item?.title, 60);
    if (!title) return null;
    let id = String(item?.id || '').replace(/[^\w-]/g, '').slice(0, 16);
    if (!id || seen.has(id)) id = `r${index}${title.length}${Math.round(Number(item?.sparks) || 0)}`.slice(0, 16);
    seen.add(id);
    return {
      id, title, text: clipText(item?.text, 200),
      sparks: Math.max(5, Math.min(100000, Math.round(Number(item?.sparks) || 0) || 100)),
      kind: item?.kind === 'physical' ? 'physical' : 'digital',
      limit: Math.max(0, Math.min(100000, Math.round(Number(item?.limit) || 0)))
    };
  }).filter(Boolean);
}
export const GIFT_CUSTOM_MAX = 100000;

// One share per person. Rounding never silently awards an extra spark to the first responder.
export function releaseSplit(budget, people) {
  if (!Number.isSafeInteger(people) || people < 1 || people > 40 ||
      !Number.isSafeInteger(budget) || budget < people || budget > GIFT_CUSTOM_MAX) return null;
  const each = Math.floor(budget / people);
  return { people, each, spent: each * people, remainder: budget % people };
}

/* «Новый проект» in ИИ-мир: what the project is and what it is built with — they go into the new folder's README. */

export const guideKinds = [['games', 'Игра', 'gamepad'], ['apps', 'Приложение', 'phone'], ['tools', 'Инструмент', 'code']];
export const guideStacks = {
  games: ['HTML5 + JavaScript', 'Phaser', 'Godot', 'Unity'],
  apps: ['HTML + JavaScript', 'React', 'Vue', 'Flutter'],
  tools: ['Node.js', 'Python', 'Расширение браузера', 'Telegram-бот']
};

