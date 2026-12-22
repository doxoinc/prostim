// Reputation shared by the server and the browser: trust from ratings, level from activity.

const PRIOR_SCORE = 3.5;
const PRIOR_WEIGHT = 3;

export const trustLevels = {
  new: { label: 'Новый', hint: 'Пока нет оценок от других людей' },
  member: { label: 'Участник', hint: 'Есть первые оценки' },
  reliable: { label: 'Надёжный', hint: 'Средняя оценка от 4 и минимум 3 отзыва' },
  verified: { label: 'Проверенный', hint: 'Средняя оценка от 4,5 и минимум 8 отзывов' },
  caution: { label: 'Осторожно', hint: 'Низкие оценки от нескольких людей' }
};

const levelNames = ['Новичок', 'Исследователь', 'Создатель', 'Мастер', 'Легенда'];

// Avatar ring colour by level: one ramp from white through ever deeper water to gold, then an animated rainbow.
// From level 5 the ring glows, from level 14 it also shimmers, the last tier is a spinning rainbow.
export const levelTiers = [
  { from: 1, color: '#eef1e8', name: 'Белое' },
  { from: 2, color: '#dcf8f3', name: 'Пенное' },
  { from: 3, color: '#b2f2e4', name: 'Мятное' },
  { from: 5, color: '#78e6da', name: 'Ледяное' },
  { from: 7, color: '#2bd0cf', name: 'Аквамариновое' },
  { from: 10, color: '#22bfdf', name: 'Бирюзовое' },
  { from: 14, color: '#1fa2dc', name: 'Лазурное' },
  { from: 19, color: '#2f84d2', name: 'Морское' },
  { from: 25, color: '#f7c65a', name: 'Золотое' },
  { from: 35, color: '#ffffff', name: 'Радужное' }
];

export function levelTier(level) {
  const value = Math.max(1, Number(level) || 1);
  const index = levelTiers.reduce((found, tier, position) => value >= tier.from ? position : found, 0);
  const next = levelTiers[index + 1];
  return { ...levelTiers[index], tier: index + 1, to: next ? next.from - 1 : 50, aura: index >= 3, strong: index >= 6, legend: index === levelTiers.length - 1 };
}

export function trustSummary({ scores = [], projects = 0, votesReceived = 0, followers = 0, comments = 0 } = {}) {
  const valid = scores.filter(score => Number.isInteger(score) && score >= 1 && score <= 5);
  const count = valid.length;
  const sum = valid.reduce((total, score) => total + score, 0);
  const average = count ? sum / count : 0;
  const weighted = count ? (PRIOR_SCORE * PRIOR_WEIGHT + sum) / (PRIOR_WEIGHT + count) : 0;
  let trust = 'new';
  if (count >= 3 && weighted < 2.8) trust = 'caution';
  else if (count >= 8 && weighted >= 4.3) trust = 'verified';
  else if (count >= 3 && weighted >= 3.9) trust = 'reliable';
  else if (count > 0) trust = 'member';
  const xp = projects * 30 + votesReceived * 3 + followers * 10 + comments * 2 + count * 5;
  const level = Math.min(50, Math.floor(Math.sqrt(xp / 20)) + 1);
  const floor = (level - 1) ** 2 * 20;
  const next = level ** 2 * 20;
  return {
    ratingAverage: Math.round(average * 10) / 10,
    ratingCount: count,
    trust,
    trustScore: count ? Math.round(weighted / 5 * 100) : null,
    xp,
    level,
    levelName: levelNames[Math.min(levelNames.length - 1, Math.floor((level - 1) / 3))],
    levelProgress: level >= 50 ? 1 : Math.max(0, Math.min(1, (xp - floor) / (next - floor)))
  };
}

/* Help: what a person did for other people's projects, apart from how much people trust them */

// Whether a person's handle or name is part of a game's developer or publisher name on Steam: @warkuda or
// «Warkuda» in «Warkuda Games». Only letters and digits count, case aside, and a part needs 3 of them.
// Anyone can pick a name, so this only sorts the admin's check list; it proves nothing.
export function makerMatch(person = {}, makers = []) {
  const clean = value => String(value || '').toLocaleLowerCase('ru').replace(/[^\p{L}\p{N}]+/gu, '');
  const own = [person.handle, person.name].map(clean).filter(value => value.length >= 3);
  return makers.map(clean).filter(Boolean).some(maker => own.some(value => maker === value || maker.includes(value)));
}

export const helpLevels = [
  { from: 0, name: 'Зритель' },
  { from: 10, name: 'Помощник' },
  { from: 40, name: 'Тестер' },
  { from: 100, name: 'Следопыт' },
  { from: 250, name: 'Наставник' },
  { from: 600, name: 'Соавтор' },
  { from: 1500, name: 'Опора сообщества' }
];
export const helpPoints = { review: 2, like: 1, pinned: 5, accepted: 10, tasked: 15, fixed: 25 };
export const helpAreas = { bug: 'баги', idea: 'идеи', solution: 'решения', review: 'отзывы', question: 'вопросы' };

// One comment on someone else's project: likes count a little (at most five), the author's reactions a lot.
export function commentHelp(comment) {
  const likes = Math.min(5, Array.isArray(comment?.likes) ? comment.likes.filter(id => id !== comment.userId).length : Number(comment?.likes) || 0);
  const tasked = Boolean(comment?.taskId || comment?.tasked);
  const points = likes * helpPoints.like + (comment?.pinned ? helpPoints.pinned : 0) + (comment?.accepted ? helpPoints.accepted : 0) + (tasked ? helpPoints.tasked : 0) + (comment?.resolved ? helpPoints.fixed : 0);
  return { points, helpful: Boolean(comment?.accepted || tasked || comment?.resolved || comment?.pinned) };
}

export function emptyHelp() {
  return { points: 0, helped: 0, projects: new Set(), reviewed: new Set(), kinds: {} };
}

// Adds a comment to a person's help; a demo review counts once per project.
export function addHelp(entry, comment, kind, projectId) {
  const { points, helpful } = commentHelp(comment);
  entry.points += points;
  if (comment.review && !entry.reviewed.has(projectId)) {
    entry.reviewed.add(projectId);
    entry.points += helpPoints.review;
  }
  if (helpful) {
    entry.helped += 1;
    entry.projects.add(projectId);
    entry.kinds[kind] = (entry.kinds[kind] || 0) + 1;
  }
  return entry;
}

export function helpSummary(entry) {
  const points = Math.max(0, Math.round(Number(entry?.points) || 0));
  const index = helpLevels.reduce((found, level, position) => points >= level.from ? position : found, 0);
  const next = helpLevels[index + 1];
  const kinds = Object.fromEntries(Object.entries(entry?.kinds || {}).filter(([key, value]) => helpAreas[key] && value > 0));
  const top = Object.entries(kinds).sort((left, right) => right[1] - left[1])[0];
  return {
    points,
    level: index + 1,
    title: helpLevels[index].name,
    next: next ? next.from : null,
    progress: next ? Math.max(0, Math.min(1, (points - helpLevels[index].from) / (next.from - helpLevels[index].from))) : 1,
    helped: Number(entry?.helped) || 0,
    projects: entry?.projects instanceof Set ? entry.projects.size : Number(entry?.projects) || 0,
    reviews: entry?.reviewed instanceof Set ? entry.reviewed.size : Number(entry?.reviews) || 0,
    kinds,
    area: top && top[1] >= 2 ? top[0] : ''
  };
}

/* Contribution: the full record of a person's help, for the «Вклад» tab of a profile. The server sends the raw
   record (contribItems in server/index.mjs): every comment of theirs on someone else's post that helped, with the
   dated events on it; this sorts it by period and works out the totals, the chart and the awards. */

export const contribPeriods = [['month', 'Этот месяц'], ['year', 'Этот год'], ['all', 'За всё время']];
const DAY = 864e5;

// Where a period starts, in the viewer's own calendar: the 1st of this month, the 1st of January, or never.
export function contribPeriodStart(period, now = Date.now()) {
  const date = new Date(now);
  if (period === 'month') return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  if (period === 'year') return new Date(date.getFullYear(), 0, 1).getTime();
  return 0;
}

// How long someone has been on the site, in its biggest whole unit: { count: 5, unit: 'year' }.
export function accountAge(createdAt, now = Date.now()) {
  const start = new Date(Number(createdAt) || now);
  const end = new Date(now);
  let months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
  if (end.getDate() < start.getDate()) months -= 1;
  if (months >= 12) return { count: Math.floor(months / 12), unit: 'year' };
  if (months >= 1) return { count: months, unit: 'month' };
  return { count: Math.max(0, Math.floor((end - start) / DAY)), unit: 'day' };
}

// Awards: each has three grades (bronze, silver, gold) and counts something from the whole record.
export const contribAwards = [
  { id: 'first', title: 'Первый вклад', hint: 'Автор отметил твою помощь', steps: [1] },
  { id: 'bugs', title: 'Охотник на баги', hint: 'Баги из твоих отчётов исправлены в обновлениях', steps: [1, 10, 50] },
  { id: 'ideas', title: 'Генератор идей', hint: 'Твои идеи приняли или выпустили', steps: [1, 5, 25] },
  { id: 'tests', title: 'Тестировщик', hint: 'Отчёты о тестах, которые автор принял', steps: [1, 5, 20] },
  { id: 'fixes', title: 'В релизе', hint: 'Обновления, в которые вошла твоя помощь', steps: [5, 25, 100] },
  { id: 'projects', title: 'Командный игрок', hint: 'Разные проекты, которым ты помог', steps: [3, 10, 30] },
  { id: 'streak', title: 'Без перерыва', hint: 'Месяцы подряд с помощью другим', steps: [3, 6, 12] },
  { id: 'sparks', title: 'Искромёт', hint: 'Искры, заработанные помощью', steps: [50, 500, 2500] },
  { id: 'veteran', title: 'Старожил', hint: 'Лет на dotop', steps: [1, 3, 5] }
];
export const awardGrades = ['', 'Бронза', 'Серебро', 'Золото'];

const monthKey = time => { const date = new Date(time); return date.getFullYear() * 12 + date.getMonth(); };

// The longest run of calendar months in a row with help in each, and the run that reaches this month.
function monthStreaks(times, now) {
  const months = [...new Set(times.map(monthKey))].sort((left, right) => left - right);
  let best = 0;
  let run = 0;
  let bestEnd = 0;
  months.forEach((month, index) => {
    run = index && month === months[index - 1] + 1 ? run + 1 : 1;
    if (run > best) { best = run; bestEnd = month; }
  });
  const set = new Set(months);
  let current = 0;
  for (let month = monthKey(now); set.has(month) || (month === monthKey(now) && set.has(month - 1)); month -= 1) if (set.has(month)) current += 1;
  return { best, current, bestEnd };
}

// When a count first reached a number: the date of the n-th event, or null.
const reachedAt = (times, count) => (times.length >= count ? [...times].sort((left, right) => left - right)[count - 1] : null);

export function contribReport(record = {}, { period = 'all', now = Date.now() } = {}) {
  const from = contribPeriodStart(period, now);
  const inPeriod = time => Number(time) >= from && Number(time) <= now + DAY;
  const items = Array.isArray(record.items) ? record.items : [];
  const totals = { points: 0, helped: 0, fixed: 0, accepted: 0, tasked: 0, pinned: 0, sparks: 0, kinds: {} };
  const projects = new Map();
  const history = [];
  const chartBuckets = new Map();
  const bucketOf = time => (period === 'month' ? new Date(time).getDate() : monthKey(time));
  const addPoints = (time, points) => {
    if (!points) return;
    totals.points += points;
    chartBuckets.set(bucketOf(time), (chartBuckets.get(bucketOf(time)) || 0) + points);
  };
  for (const item of items) {
    const events = (item.events || []).filter(event => inPeriod(event.at));
    if (!events.length) continue;
    const points = events.reduce((sum, event) => sum + (Number(event.points) || 0), 0);
    const sparks = events.reduce((sum, event) => sum + (Number(event.sparks) || 0), 0);
    const helpedNow = events.some(event => ['accepted', 'tasked', 'fixed', 'pinned', 'bounty', 'release-bonus'].includes(event.type));
    for (const event of events) {
      addPoints(event.at, Number(event.points) || 0);
      if (event.type in totals && event.type !== 'points') totals[event.type] += 1;
    }
    totals.sparks += sparks;
    if (helpedNow) {
      totals.helped += 1;
      totals.kinds[item.kind] = (totals.kinds[item.kind] || 0) + 1;
    }
    const project = projects.get(item.project?.id) || { id: item.project?.id || '', title: item.project?.title || '', points: 0, helped: 0, fixed: 0, sparks: 0, lastAt: 0 };
    project.points += points;
    project.sparks += sparks;
    project.helped += helpedNow ? 1 : 0;
    project.fixed += events.some(event => event.type === 'fixed') ? 1 : 0;
    project.lastAt = Math.max(project.lastAt, ...events.map(event => event.at));
    projects.set(project.id, project);
    history.push({ ...item, events, points, sparks, lastAt: Math.max(...events.map(event => event.at)) });
  }
  // Likes and reviews on the rest of their comments count toward points, as on the profile.
  let comments = 0;
  for (const [time, points] of Array.isArray(record.comments) ? record.comments : []) {
    if (!inPeriod(time)) continue;
    comments += 1;
    addPoints(time, Number(points) || 0);
  }
  comments += history.filter(item => inPeriod(item.createdAt)).length;
  const helpedWritten = history.filter(item => inPeriod(item.createdAt) && item.events.some(event => event.type !== 'posted')).length;

  // The chart: days of this month, months of this year, or the last twelve months.
  const date = new Date(now);
  let chart;
  if (period === 'month') chart = Array.from({ length: date.getDate() }, (_, index) => ({ key: index + 1, label: String(index + 1), points: chartBuckets.get(index + 1) || 0 }));
  else {
    const last = monthKey(now);
    const first = period === 'year' ? date.getFullYear() * 12 : last - 11;
    chart = Array.from({ length: last - first + 1 }, (_, index) => ({ key: first + index, month: (first + index) % 12, year: Math.floor((first + index) / 12), points: chartBuckets.get(first + index) || 0 }));
  }

  // Awards always look at the whole record.
  const all = items.flatMap(item => (item.events || []).map(event => ({ ...event, item })));
  const timesOf = test => all.filter(test).map(event => event.at);
  const helpTimes = timesOf(event => ['accepted', 'tasked', 'fixed', 'pinned', 'bounty', 'release-bonus'].includes(event.type));
  const firstOnProject = new Map();
  for (const event of all) {
    if (!['accepted', 'tasked', 'fixed', 'pinned', 'bounty', 'release-bonus'].includes(event.type)) continue;
    const id = event.item.project?.id;
    if (!firstOnProject.has(id) || event.at < firstOnProject.get(id)) firstOnProject.set(id, event.at);
  }
  const sparkEvents = all.filter(event => event.sparks > 0).sort((left, right) => left.at - right.at);
  let running = 0;
  const sparkReached = step => { running = 0; for (const event of sparkEvents) { running += event.sparks; if (running >= step) return event.at; } return null; };
  const streak = monthStreaks(helpTimes, now);
  const age = Number(record.since) || 0;
  const counts = {
    first: [helpTimes.length, step => reachedAt(helpTimes, step)],
    bugs: (times => [times.length, step => reachedAt(times, step)])(timesOf(event => event.type === 'fixed' && event.item.kind === 'bug')),
    ideas: (times => [times.length, step => reachedAt(times, step)])(timesOf(event => (event.type === 'accepted' || event.type === 'fixed') && event.item.kind === 'idea')),
    tests: (times => [times.length, step => reachedAt(times, step)])(timesOf(event => (event.type === 'accepted' || event.type === 'bounty') && event.item.test)),
    fixes: (times => [times.length, step => reachedAt(times, step)])(timesOf(event => event.type === 'fixed')),
    projects: [firstOnProject.size, step => reachedAt([...firstOnProject.values()], step)],
    streak: [streak.best, () => null],
    sparks: [sparkEvents.reduce((sum, event) => sum + event.sparks, 0), sparkReached],
    veteran: [age ? accountAge(age, now).unit === 'year' ? accountAge(age, now).count : 0 : 0, step => (age ? new Date(new Date(age).setFullYear(new Date(age).getFullYear() + step)).getTime() : null)]
  };
  const awards = contribAwards.map(award => {
    const [value, when] = counts[award.id];
    const grade = award.steps.filter(step => value >= step).length;
    const reached = award.steps.length === 1 ? (grade ? 3 : 0) : grade;
    return { id: award.id, title: award.title, hint: award.hint, value, grade: reached, next: award.steps[grade] ?? null, earnedAt: grade ? when(award.steps[grade - 1]) : null, steps: award.steps };
  });

  const byProject = [...projects.values()].sort((left, right) => right.points - left.points || right.lastAt - left.lastAt);
  return {
    period,
    ...totals,
    comments,
    rate: comments ? Math.round(helpedWritten / comments * 100) : 0,
    projects: byProject,
    best: byProject[0] || null,
    streak: streak.current,
    bestStreak: streak.best,
    chart,
    history: history.sort((left, right) => right.lastAt - left.lastAt),
    awards
  };
}
