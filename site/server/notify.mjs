import { randomUUID } from 'node:crypto';
import { pushEndpointAllowed, sendPush } from './push.mjs';
import { translateFor } from '../src/i18n.js';

// What happened around a person: follows, support, comments, replies, reposts, project updates and
// messages. Every event lands in the in-app list (messages have their own inbox) and, if the person
// allowed it, goes out as a push to each browser they subscribed.

export const noticeGroups = {
  messages: { label: 'Сообщения', hint: 'Новые сообщения в чатах', types: ['message'] },
  comments: { label: 'Комментарии', hint: 'Комментарии, ответы, лайки и закрепы', types: ['comment', 'reply', 'comment-like', 'pin', 'accepted', 'tasked', 'fixed', 'retest', 'check-fix', 'note', 'note-shown', 'review', 'bug', 'bug-replay', 'tester', 'test-report', 'tester-invite', 'bounty', 'release-bonus', 'tip', 'tester-request', 'tester-accepted', 'test-declined', 'case-status'] },
  likes: { label: 'Поддержка и подарки', hint: 'Кто поддержал, подарил искры, поделился или сделал свою версию', types: ['like', 'gift', 'repost', 'fork'] },
  follows: { label: 'Подписчики', hint: 'Новые подписчики', types: ['follow'] },
  updates: { label: 'Обновления проектов', hint: 'Новые проекты и обновления тех, за кем следишь', types: ['update', 'post', 'publisher', 'steam', 'task-done', 'task-ask', 'update-posted', 'demo-ready', 'check'] },
  stats: { label: 'Статистика', hint: 'Когда пост набирает просмотры, а у тебя становится больше подписчиков', types: ['views', 'followers'] },
  account: { label: 'Плюс и приглашения', hint: 'Когда Плюс скоро закончится, кто пришёл по твоей ссылке, кто тебе заплатил', types: ['plus-ending', 'plus-ended', 'referral', 'grant', 'money'] }
};
const groupOf = type => Object.keys(noticeGroups).find(key => noticeGroups[key].types.includes(type)) || 'updates';
const LIST_LIMIT = 150;
const SUB_LIMIT = 10;
const GROUP_MS = 24 * 3600 * 1000;

export function notifyPrefs(user) {
  const saved = user?.notify || {};
  return { ...Object.fromEntries(Object.keys(noticeGroups).map(key => [key, saved[key] !== false])), quiet: saved.quiet === true };
}

export function cleanNotifyPrefs(body, current) {
  const next = { ...current };
  for (const key of [...Object.keys(noticeGroups), 'quiet']) if (typeof body?.[key] === 'boolean') next[key] = body[key];
  return next;
}

// Quiet hours: 23:00–08:00 in the subscriber's own time zone.
export function isQuietHour(timeZone, now = Date.now()) {
  let hour;
  try { hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: timeZone || 'UTC' }).format(now)); } catch { hour = new Date(now).getUTCHours(); }
  return hour >= 23 || hour < 8;
}

// 1000 → «1 000», as the page writes numbers.
const bigNumber = value => String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const clipText = (text, max) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

export function noticeText(item, nameOf, projectTitle) {
  const who = nameOf(item.actors?.[0]);
  const more = Math.max(0, (item.count || 1) - 1);
  const title = projectTitle(item.projectId);
  const quote = item.snippet ? `: «${clipText(item.snippet, 90)}»` : '';
  switch (item.type) {
    case 'follow': return more ? `${who} и ещё ${more} — новые подписчики` : `Новый подписчик: ${who}`;
    case 'like': return more ? `${who} и ещё ${more} поддерживают «${title}»` : `${who} поддерживает «${title}»`;
    case 'gift': return `${who} дарит «${title}»${quote}`;
    case 'repost': return more ? `${who} и ещё ${more} делятся «${title}»` : `${who} делится «${title}» со своими подписчиками`;
    case 'comment': return `${who} комментирует «${title}»${quote}`;
    case 'reply': return `${who} отвечает на твой комментарий${quote}`;
    case 'comment-like': return more ? `${who} и ещё ${more} ставят ♥ твоему комментарию${quote}` : `${who} ставит ♥ твоему комментарию${quote}`;
    case 'pin': return `Автор «${title}» закрепляет твой комментарий${quote}`;
    case 'update': return `Новое в «${title}»${quote}`;
    case 'post': return `${who} публикует новый проект «${title}»`;
    case 'fork': return `${who} делает свою версию «${title}»`;
    case 'message': return `${who}${quote || ': новое сообщение'}`;
    case 'accepted': return `Автор «${title}» отметил твой отчёт: помогло${quote}`;
    case 'note': return `Читатели добавили контекст к «${title}»${quote}`;
    case 'note-shown': return `Твою пометку к «${title}» сочли полезной — теперь её видят все${quote}`;
    case 'tasked': return `Автор «${title}» передал твой отзыв ИИ. После выпуска исправления возможен бонус${quote}`;
    case 'publisher': return `Издатель заметил «${title}»: людям интересно. Подай заявку в Steam — её посмотрят первой`;
    case 'views': return `«${title}» набрал ${bigNumber(item.snippet)} просмотров — посмотри статистику поста`;
    case 'followers': return `У тебя уже ${bigNumber(item.snippet)} подписчиков — посмотри статистику аккаунта`;
    case 'steam': return item.snippet ? `«${title}»: ${item.snippet}` : `«${title}» в Steam`;
    case 'retest': return `${who} проверяет исправление в «${title}»${quote}`;
    case 'check-fix': return `Проверь исправление по своему отзыву в «${title}»${quote}`;
    case 'fixed': return `«${title}»: твой отзыв вышел в обновлении — +50 искр${quote}`;
    case 'review': return more ? `${who} и ещё ${more} оценили демо «${title}»` : `${who} оценивает демо «${title}»${quote}`;
    case 'bug': return more ? `${who} и ещё ${more} нашли баги в «${title}»` : `${who} находит баг в «${title}»${quote}`;
    case 'bug-replay': return more ? `${who} и ещё ${more} прислали баги с записью игры «${title}»` : `${who} присылает баг с записью игры «${title}»${quote}`;
    case 'tester': return more ? `${who} и ещё ${more} взяли тест-задание «${title}»` : `${who} берёт тест-задание «${title}»${quote}`;
    case 'test-report': return `${who} прислал отчёт по тесту «${title}»${quote}`;
    case 'bounty': return `Автор «${title}» добавил тебе +${item.snippet || ''} искр от себя за отчёт`;
    case 'case-status': case 'money': return item.snippet;
    case 'test-declined': return `Автор «${title}» отклонил отчёт. Причина — ${item.snippet}`;
    case 'release-bonus': return `Бонус автора «${title}» за вклад в обновление · +${item.snippet} искр`;
    case 'tip': return `Автор «${title}» наградил твой комментарий · +${item.snippet} искр`;
    case 'tester-request': return more ? `${who} и ещё ${more} хотят тестировать «${title}»` : `${who} хочет тестировать «${title}»${quote}`;
    case 'tester-accepted': return `Автор «${title}» взял тебя в тестеры. Задание уже открыто`;
    case 'tester-invite': return `${who} зовёт тебя тестером «${title}»${quote}. Условия награды указаны в задании`;
    case 'task-ask': return `ИИ ждёт твоего ответа${quote}`;
    case 'task-done': return `ИИ закончил задачу по «${title}» — можно опубликовать обновление${quote}`;
    case 'update-posted': return `ИИ закончил задачу — обновление «${title}» опубликовано, подписчики узнали${quote}`;
    case 'demo-ready': return `Новая веб-версия «${title}» собрана — поставь её в пост`;
    case 'plus-ending': return `Плюс закончится ${item.snippet || 'скоро'}. Продли, чтобы не потерять оформление, ленту без рекламы и облако ИИ-мира — сам он не продлевается и денег не списывает`;
    case 'plus-ended': return 'Плюс закончился: оформление профиля, лента без рекламы и облако Плюса выключены. Продлить можно в любой момент';
    case 'grant': return `dotop начисляет тебе ${item.snippet || 'подарок'}`;
    case 'check': return item.snippet === 'hold' ? `«${title}» на проверке: эту игру в Steam раньше опубликовал другой автор. Пока проверяем, пост видишь только ты`
      : item.snippet === 'removed' ? `«${title}» снят после проверки и виден только тебе. Если это ошибка — напиши в чат dotop`
        : `«${title}» прошёл проверку и снова в ленте`;
    case 'referral': return item.snippet ? `${who} оплатил dotop — тебе за приглашение ${item.snippet}` : `${who} зарегистрировался по твоей ссылке`;
    default: return item.snippet || 'Новое событие';
  }
}

// Types that pile up into one row ("Аня и ещё 3 поддерживают…") while unread.
const groupable = ['like', 'repost', 'comment-like', 'follow', 'review', 'tester', 'tester-request'];

export function createNotifier(options) {
  const { D, save, live, env, keys, nameOf, projectTitle, cardOf } = options;
  const subject = () => options.subject;
  D.notifications ||= {};
  D.pushSubs ||= {};

  const blocked = (userId, actorId) => Boolean(actorId) && (D.blocks?.[userId] || []).includes(actorId);

  function unread(userId) {
    return (D.notifications[userId] || []).filter(item => !item.read).length;
  }

  function view(item) {
    return { id: item.id, type: item.type, text: noticeText(item, nameOf, projectTitle), url: item.url || '', at: item.at, read: Boolean(item.read), actor: item.actors?.[0] || '', who: (item.actors?.[0] && cardOf?.(item.actors[0])) || null, projectId: item.projectId || '', count: item.count || 1 };
  }

  function list(userId, limit = 60) {
    return (D.notifications[userId] || []).slice(0, limit).map(view);
  }

  function markRead(userId) {
    for (const item of D.notifications[userId] || []) item.read = true;
    save();
  }

  async function deliver(user, item) {
    const prefs = notifyPrefs(user);
    if (!prefs[groupOf(item.type)]) return;
    const subs = D.pushSubs[user.id] || [];
    if (!subs.length) return;
    const text = noticeText(item, nameOf, projectTitle);
    // In the person's language; a message's own text stays as it was written.
    const say = line => translateFor(user.lang, line);
    const message = item.type === 'message'
      ? { title: nameOf(item.actors?.[0]), body: item.snippet ? clipText(item.snippet, 140) : say('Новое сообщение'), url: item.url, tag: `dm-${item.actors?.[0] || ''}` }
      : { title: 'dotop', body: clipText(say(text), 160), url: item.url, tag: item.id };
    message.badge = unread(user.id) + (item.type === 'message' ? 1 : 0);
    let changed = false;
    await Promise.all(subs.map(async sub => {
      if (prefs.quiet && isQuietHour(sub.tz)) return;
      try {
        const status = await sendPush(sub, message, keys(), { subject: subject(), urgency: item.type === 'message' ? 'high' : 'normal', topic: message.tag });
        if (status === 404 || status === 410) { sub.gone = true; changed = true; }
      } catch {}
    }));
    if (changed) {
      D.pushSubs[user.id] = subs.filter(sub => !sub.gone);
      save();
    }
  }

  // event: { type, actorId, projectId, snippet, url }
  function notify(userId, event) {
    const user = D.users[userId];
    if (!user || userId === event.actorId || blocked(userId, event.actorId)) return null;
    const now = Date.now();
    let item = null;
    if (event.type !== 'message') {
      const items = D.notifications[userId] ||= [];
      if (groupable.includes(event.type)) {
        item = items.find(entry => !entry.read && entry.type === event.type && (entry.projectId || '') === (event.projectId || '') && (entry.snippet || '') === (event.snippet || '') && now - entry.at < GROUP_MS);
      }
      if (item) {
        if (item.actors.includes(event.actorId)) return item;
        item.actors = [event.actorId, ...item.actors].slice(0, 5);
        item.count = (item.count || 1) + 1;
        item.at = now;
        items.splice(items.indexOf(item), 1);
        items.unshift(item);
      } else {
        item = { id: randomUUID(), type: event.type, actors: event.actorId ? [event.actorId] : [], count: 1, projectId: event.projectId || '', snippet: clipText(event.snippet, 200), url: event.url || '', at: now, read: false };
        items.unshift(item);
        if (items.length > LIST_LIMIT) items.length = LIST_LIMIT;
      }
      save();
      live([userId], 'notify', { unread: unread(userId), type: event.type, projectId: event.projectId || '' });
    } else {
      item = { id: randomUUID(), type: 'message', actors: [event.actorId], snippet: event.snippet || '', url: event.url || '', at: now };
    }
    deliver(user, item).catch(() => {});
    return item;
  }

  function subscribe(user, body) {
    const endpoint = String(body?.endpoint || '');
    const p256dh = String(body?.keys?.p256dh || '');
    const auth = String(body?.keys?.auth || '');
    if (!pushEndpointAllowed(endpoint, env)) return { error: 'Этот браузер не поддерживает уведомления dotop' };
    if (!/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) return { error: 'Браузер прислал неверные ключи' };
    // One browser belongs to one account: signing in as someone else moves the subscription.
    for (const [id, subs] of Object.entries(D.pushSubs)) D.pushSubs[id] = subs.filter(sub => sub.endpoint !== endpoint);
    const subs = D.pushSubs[user.id] ||= [];
    subs.unshift({ endpoint, keys: { p256dh, auth }, tz: String(body?.tz || '').slice(0, 60), at: Date.now() });
    if (subs.length > SUB_LIMIT) subs.length = SUB_LIMIT;
    save();
    return { ok: true, devices: subs.length };
  }

  function unsubscribe(user, endpoint) {
    D.pushSubs[user.id] = (D.pushSubs[user.id] || []).filter(sub => sub.endpoint !== endpoint);
    save();
    return { ok: true, devices: D.pushSubs[user.id].length };
  }

  async function test(user) {
    const subs = D.pushSubs[user.id] || [];
    let delivered = 0;
    for (const sub of subs) {
      try {
        const status = await sendPush(sub, { title: 'dotop', body: translateFor(user.lang, 'Уведомления работают. Так будут приходить ответы, подписчики и обновления'), url: '/#/activity', tag: 'test' }, keys(), { subject: subject() });
        if (status >= 200 && status < 300) delivered += 1;
        if (status === 404 || status === 410) sub.gone = true;
      } catch {}
    }
    D.pushSubs[user.id] = subs.filter(sub => !sub.gone);
    save();
    return { devices: D.pushSubs[user.id].length, delivered };
  }

  return { notify, list, unread, markRead, subscribe, unsubscribe, test, devices: userId => (D.pushSubs[userId] || []).length };
}
