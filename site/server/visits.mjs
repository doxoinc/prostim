// Who comes to the site, for the admin page: people, not bots.
//
// The page sends one note per load (POST /api/visit), and only after a person has done something on it — a real tap,
// key, wheel or mouse move and at least 1.5 s in front of them, or 10 s with the page in front (src/app.js,
// countVisit). Crawlers that never run the page's script never get here. What does get here is checked again:
// the browser's own name (bots, crawlers, link previews, scripts, headless browsers), navigator.webdriver, no
// languages or no screen, a request that did not come from a page of this site, too many new visitors from one
// address in a day. Whatever fails is counted as a bot with its reason and left out of the numbers.
//
// A visitor is a random id the page keeps in localStorage; only a salted hash of it is stored, never the address.
// The admins' own visits are not counted. Days follow the time zone of the admin who last opened the page.
import { createHash, randomBytes } from 'node:crypto';

// «bot» only where a crawler's name ends («Googlebot/2.1», «bingbot;», «Slackbot-…»), not inside a phone's model name.
const BOT_AGENT = /bot(?:[/;)_-]|\s*\(|\s*$)|\bbot\b|crawl|spider|slurp|scrap|headless|phantom|selenium|puppeteer|playwright|lighthouse|pagespeed|gtmetrix|preview|facebookexternalhit|whatsapp\/|vkshare|embedly|quora link|pinterest\/|bitly|ia_archiver|archive\.org|curl\/|wget\/|python|httpx|aiohttp|http[-_ ]?client|axios\/|node-fetch|undici|go-http|java\/|okhttp|libwww|perl|ruby|php\/|postman|insomnia|monitor|uptime|pingdom|statuscake|chatgpt|gptbot|claude|anthropic|openai|perplexity|bytespider|petalbot|ahrefs|semrush|mj12|dotbot|yandex(?!browser)|googleother|google-|bingpreview|duckduck|applebot|amazonbot/i;

export const BOT_REASONS = {
  agent: 'Боты, сервисы и скрипты по подписи браузера',
  robot: 'Браузеры под управлением программы',
  forged: 'Запросы не со страницы сайта',
  flood: 'Слишком много новых посетителей с одного адреса'
};

const KEEP_DAYS = 90;
const WINDOW_DAYS = 30;
const NEW_PER_ADDRESS = 4;
const HITS_PER_ADDRESS = 120;

const validZone = zone => { try { new Intl.DateTimeFormat('en-CA', { timeZone: zone }); return true; } catch { return false; } };

export function isBotAgent(agent) {
  const text = String(agent || '').trim();
  return !text || text.length < 20 || !/mozilla|opera/i.test(text) || BOT_AGENT.test(text);
}

export function createVisits({ D, save, now = () => Date.now() }) {
  D.visits ||= {};
  const state = D.visits;
  state.salt ||= randomBytes(16).toString('hex');
  state.zone ||= 'UTC';
  state.days ||= {};
  state.seen ||= {};
  const perAddress = new Map();

  const dayKey = (time = now()) => new Intl.DateTimeFormat('en-CA', { timeZone: state.zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time));
  const shift = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  const hash = value => createHash('sha256').update(`${state.salt}:${value}`).digest('hex').slice(0, 16);
  const dayOf = key => (state.days[key] ||= { people: 0, views: 0, fresh: 0, signed: 0, bots: 0, why: {} });

  function prune(today) {
    const oldest = shift(today, -(KEEP_DAYS - 1));
    for (const key of Object.keys(state.days)) if (key < oldest) delete state.days[key];
    const forget = shift(today, -(WINDOW_DAYS - 1));
    for (const [key, entry] of Object.entries(state.seen)) if (entry.last < forget) delete state.seen[key];
    for (const key of perAddress.keys()) if (!key.startsWith(today)) perAddress.delete(key);
  }

  function bot(reason) {
    const day = dayOf(dayKey());
    day.bots += 1;
    day.why[reason] = (day.why[reason] || 0) + 1;
    save();
    return { counted: false, reason };
  }

  // request: { ip, agent, languages (Accept-Language), site (Sec-Fetch-Site), origin, hosts (this site's own), admin, signedIn }
  // body: what the page sent — { id, moved, shown, langs, screen: [w, h], webdriver }
  function hit(request, body = {}) {
    if (request.admin) return { counted: false, reason: 'admin' };
    if (isBotAgent(request.agent) || !String(request.languages || '').trim()) return bot('agent');
    if (body.webdriver === true || !(Number(body.langs) > 0) || !Array.isArray(body.screen) || !(Number(body.screen[0]) > 0) || !(Number(body.screen[1]) > 0)) return bot('robot');
    if (!(body.moved === true && Number(body.shown) >= 1500) && !(Number(body.shown) >= 10000)) return bot('robot');
    if (request.site && request.site !== 'same-origin') return bot('forged');
    if (request.origin) { try { if (!(request.hosts || []).includes(new URL(request.origin).host)) return bot('forged'); } catch { return bot('forged'); } }
    const id = String(body.id || '');
    if (!/^[\w-]{16,64}$/.test(id)) return bot('forged');

    const today = dayKey();
    if (state.today !== today) { state.today = today; prune(today); }
    const address = `${today}:${hash(`ip:${request.ip}`)}`;
    const used = perAddress.get(address) || { hits: 0, fresh: 0 };
    used.hits += 1;
    perAddress.set(address, used);
    if (used.hits > HITS_PER_ADDRESS) return bot('flood');

    const key = hash(`id:${id}`);
    const known = state.seen[key];
    if (!known) {
      if (used.fresh >= NEW_PER_ADDRESS) return bot('flood');
      used.fresh += 1;
    }
    const day = dayOf(today);
    day.views += 1;
    const entry = known || (state.seen[key] = { first: today, last: '' });
    if (entry.last !== today) {
      day.people += 1;
      if (!known) day.fresh += 1;
      entry.last = today;
      entry.signed = '';
    }
    if (request.signedIn && entry.signed !== today) { day.signed += 1; entry.signed = today; }
    save();
    return { counted: true };
  }

  function setZone(zone) {
    if (typeof zone === 'string' && zone !== state.zone && validZone(zone)) { state.zone = zone; save(); }
  }

  // For the admin page: today, the last 7 and 30 days (each person once), the last 30 days one by one, and
  // why the filtered ones were left out.
  function view() {
    const today = dayKey();
    const since = days => shift(today, -(days - 1));
    const unique = days => Object.values(state.seen).filter(entry => entry.last >= since(days)).length;
    const series = Array.from({ length: WINDOW_DAYS }, (_, index) => {
      const key = shift(today, index - (WINDOW_DAYS - 1));
      const day = state.days[key] || {};
      return { day: key, people: day.people || 0, views: day.views || 0, fresh: day.fresh || 0, bots: day.bots || 0 };
    });
    const why = {};
    let bots = 0;
    for (const key of Object.keys(state.days)) {
      if (key < since(WINDOW_DAYS)) continue;
      const day = state.days[key];
      bots += day.bots || 0;
      for (const [reason, count] of Object.entries(day.why || {})) why[reason] = (why[reason] || 0) + count;
    }
    const current = state.days[today] || {};
    return {
      zone: state.zone,
      today: { people: current.people || 0, views: current.views || 0, fresh: current.fresh || 0, signed: current.signed || 0, bots: current.bots || 0 },
      week: unique(7),
      month: unique(WINDOW_DAYS),
      bots,
      why: Object.entries(why).sort((left, right) => right[1] - left[1]).map(([id, count]) => ({ id, label: BOT_REASONS[id] || id, count })),
      days: series
    };
  }

  return { hit, view, setZone };
}

export const visitLimits = { NEW_PER_ADDRESS, HITS_PER_ADDRESS, WINDOW_DAYS };
