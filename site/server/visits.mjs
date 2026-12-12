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
//
// Each person's first load of a day is a «visit». A visit notes where the person is (the country CloudFront tells,
// or server/geo.mjs), their device, browser, system and language, where they came from (the site that linked
// here, a utm_source tag, or nothing) and the section of the site they landed on. Nothing leaves the server for
// this. Days are kept for half a year and the last three days also hour by hour, so the admin page can show
// today, yesterday, the last 24 hours and 7, 30 or 90 days, each against the period before it.
import { createHash, randomBytes } from 'node:crypto';

// «bot» only where a crawler's name ends («Googlebot/2.1», «bingbot;», «Slackbot-…»), not inside a phone's model name.
const BOT_AGENT = /bot(?:[/;)_-]|\s*\(|\s*$)|\bbot\b|crawl|spider|slurp|scrap|headless|phantom|selenium|puppeteer|playwright|lighthouse|pagespeed|gtmetrix|preview|facebookexternalhit|whatsapp\/|vkshare|embedly|quora link|pinterest\/|bitly|ia_archiver|archive\.org|curl\/|wget\/|python|httpx|aiohttp|http[-_ ]?client|axios\/|node-fetch|undici|go-http|java\/|okhttp|libwww|perl|ruby|php\/|postman|insomnia|monitor|uptime|pingdom|statuscake|chatgpt|gptbot|claude|anthropic|openai|perplexity|bytespider|petalbot|ahrefs|semrush|mj12|dotbot|yandex(?!browser)|googleother|google-|bingpreview|duckduck|applebot|amazonbot/i;

export const BOT_REASONS = {
  agent: 'Боты, сервисы и скрипты по подписи браузера',
  robot: 'Браузеры под управлением программы',
  forged: 'Запросы не со страницы сайта',
  flood: 'Слишком много новых посетителей с одного адреса'
};

// The periods the admin page offers: hour by hour for the short ones, day by day for the rest.
export const VISIT_PERIODS = ['today', 'yesterday', '24h', '7d', '30d', '90d'];
const PERIOD_DAYS = { '7d': 7, '30d': 30, '90d': 90 };
export const visitPeriod = value => (VISIT_PERIODS.includes(value) ? value : '7d');

const KEEP_DAYS = 180;
const KEEP_HOURS = 75;
const WINDOW_DAYS = 90;
const NEW_PER_ADDRESS = 4;
const HITS_PER_ADDRESS = 120;
const MAP_KEYS = 60;
const HOUR = 36e5;

// The breakdowns a visit adds to, and the field each goes under in what the page gets.
const MAPS = { geo: 'regions', dev: 'devices', src: 'sources', site: 'sites', page: 'pages', br: 'browsers', os: 'systems', lang: 'languages' };
export const SOURCES = ['direct', 'search', 'social', 'link', 'campaign'];

const validZone = zone => { try { new Intl.DateTimeFormat('en-CA', { timeZone: zone }); return true; } catch { return false; } };
const finite = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
const add = (bag, key, by = 1) => { bag[key] = (bag[key] || 0) + by; };

export function isBotAgent(agent) {
  const text = String(agent || '').trim();
  return !text || text.length < 20 || !/mozilla|opera/i.test(text) || BOT_AGENT.test(text);
}

/* What a visit is */

const SEARCH = /(^|\.)(google\.[a-z.]+|yandex\.[a-z.]+|ya\.ru|bing\.com|duckduckgo\.com|search\.yahoo\.com|yahoo\.com|baidu\.com|ecosia\.org|search\.brave\.com|startpage\.com|go\.mail\.ru|rambler\.ru|naver\.com|qwant\.com)$/;
const SOCIAL = /(^|\.)(t\.me|telegram\.(org|me)|org\.telegram\.messenger|vk\.com|vk\.ru|vkvideo\.ru|ok\.ru|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|fb\.com|twitter\.com|x\.com|t\.co|reddit\.com|discord\.com|discord\.gg|linkedin\.com|lnkd\.in|pinterest\.[a-z.]+|threads\.(net|com)|dtf\.ru|pikabu\.ru|steamcommunity\.com|twitch\.tv|bsky\.app|whatsapp\.com|wa\.me|viber\.com|zen\.ru|dzen\.ru|habr\.com|vc\.ru)$/;

// A site that linked here: its host without «www.» and «m.»; '' for anything that is not a host.
export function cleanSite(value) {
  const host = String(value || '').trim().toLowerCase().replace(/^(www|m|mobile)\./, '').slice(0, 80);
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : '';
}

export const cleanTag = value => { const tag = String(value || '').trim().toLowerCase().slice(0, 40); return /^[\w.-]+$/.test(tag) ? tag : ''; };
export const cleanPage = value => { const page = String(value || '').trim().toLowerCase(); return /^[a-z][a-z0-9-]{0,23}$/.test(page) ? page : 'other'; };

// Where a visit came from: a utm_source tag, a search engine, a social network or messenger, another site, or
// nothing (typed, bookmarked, the app on the home screen, or a link from this site itself).
export function visitSource(site, tag, ownHosts = []) {
  if (tag) return 'campaign';
  if (!site || ownHosts.map(cleanSite).includes(site)) return 'direct';
  if (SEARCH.test(site)) return 'search';
  if (SOCIAL.test(site)) return 'social';
  return 'link';
}

export function browserOf(agent) {
  const text = String(agent || '');
  if (/YaBrowser|YaSearchBrowser/i.test(text)) return 'yandex';
  if (/Edg(e|A|iOS)?\//.test(text)) return 'edge';
  if (/OPR\/|Opera|OPT\//.test(text)) return 'opera';
  if (/SamsungBrowser/.test(text)) return 'samsung';
  if (/FBAN|FBAV|Instagram|Telegram|VKClient|; wv\)/.test(text)) return 'inapp';
  if (/Firefox|FxiOS/.test(text)) return 'firefox';
  if (/CriOS|Chrome|Chromium/.test(text)) return 'chrome';
  if (/Safari/.test(text)) return 'safari';
  return 'other';
}

export function systemOf(agent) {
  const text = String(agent || '');
  if (/iPhone|iPad|iPod/.test(text)) return 'ios';
  if (/Android/.test(text)) return 'android';
  if (/Windows/.test(text)) return 'windows';
  if (/CrOS/.test(text)) return 'chromeos';
  if (/Macintosh|Mac OS X/.test(text)) return 'macos';
  if (/Linux|X11/.test(text)) return 'linux';
  return 'other';
}

export const languageOf = header => { const tag = String(header || '').split(',')[0].trim().split(/[-_;]/)[0].toLowerCase(); return /^[a-z]{2,3}$/.test(tag) ? tag : ''; };

export function createVisits({ D, save, now = () => Date.now() }) {
  D.visits ||= {};
  const state = D.visits;
  state.salt ||= randomBytes(16).toString('hex');
  state.zone ||= 'UTC';
  state.days ||= {};
  state.hours ||= {};
  state.seen ||= {};
  const perAddress = new Map();

  const dayKey = (time = now()) => new Intl.DateTimeFormat('en-CA', { timeZone: state.zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time));
  const shift = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  const hash = value => createHash('sha256').update(`${state.salt}:${value}`).digest('hex').slice(0, 16);
  const dayOf = key => (state.days[key] ||= { people: 0, views: 0, fresh: 0, signed: 0, bots: 0, why: {} });
  const hourOf = number => (state.hours[number] ||= {});
  const hourNow = () => Math.floor(now() / HOUR);
  // How far the zone's clock is ahead of UTC at that moment.
  function offset(time) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: state.zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(time)).map(part => [part.type, part.value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second)) - Math.floor(time / 1000) * 1000;
  }
  // When a day of the zone begins.
  function midnight(key) {
    const guess = Date.parse(`${key}T00:00:00Z`);
    return guess - offset(guess - offset(guess));
  }
  const zoneHour = number => Number(new Intl.DateTimeFormat('en-US', { timeZone: state.zone, hourCycle: 'h23', hour: '2-digit' }).format(new Date(number * HOUR + 1000))) % 24;

  function prune(today) {
    const oldest = shift(today, -(KEEP_DAYS - 1));
    for (const key of Object.keys(state.days)) if (key < oldest) delete state.days[key];
    const firstHour = hourNow() - KEEP_HOURS;
    for (const key of Object.keys(state.hours)) if (Number(key) < firstHour) delete state.hours[key];
    const forget = shift(today, -(WINDOW_DAYS - 1));
    for (const [key, entry] of Object.entries(state.seen)) if (entry.last < forget) delete state.seen[key];
    for (const key of perAddress.keys()) if (!key.startsWith(today)) perAddress.delete(key);
  }

  function bot(reason) {
    const day = dayOf(dayKey());
    day.bots += 1;
    add(day.why ||= {}, reason);
    const hour = hourOf(hourNow());
    add(hour, 'b');
    add(hour.why ||= {}, reason);
    save();
    return { counted: false, reason };
  }

  // A visit's breakdowns go into its day and its hour; a site or page past the first MAP_KEYS of a bucket is «~».
  function note(bucket, visit) {
    for (const [name, value] of Object.entries(visit)) {
      const bag = bucket[name] ||= {};
      const key = (name === 'site' || name === 'page') && !(value in bag) && Object.keys(bag).length >= MAP_KEYS ? '~' : value;
      add(bag, key);
    }
  }

  // request: { ip, agent, languages (Accept-Language), site (Sec-Fetch-Site), origin, hosts (this site's own), admin,
  //   signedIn, country, device }
  // body: what the page sent — { id, moved, shown, langs, screen: [w, h], webdriver, ref (the host that linked
  //   here), utm (utm_source), entry (the section it opened on) }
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
    const time = now();
    const thisHour = hourNow();
    const day = dayOf(today);
    const hour = hourOf(thisHour);
    day.views += 1;
    add(hour, 'v');
    const entry = known || (state.seen[key] = { first: today, last: '' });
    entry.at = Math.floor(time / 60000);
    if (entry.hour !== thisHour) { add(hour, 'p'); entry.hour = thisHour; }
    if (entry.last !== today) {
      day.people += 1;
      add(hour, 'n');
      if (!known) { day.fresh += 1; add(hour, 'f'); }
      entry.last = today;
      entry.signed = '';
      const hosts = request.hosts || [];
      const site = cleanSite(body.ref);
      const tag = cleanTag(body.utm);
      const source = visitSource(site, tag, hosts);
      const visit = {
        geo: /^[A-Z]{2}$/.test(String(request.country || '')) ? request.country : '',
        dev: ['phone', 'tablet', 'desktop'].includes(request.device) ? request.device : 'desktop',
        src: source,
        site: tag ? `utm:${tag}` : source === 'direct' ? '' : site,
        page: cleanPage(body.entry || 'feed'),
        br: browserOf(request.agent),
        os: systemOf(request.agent),
        lang: languageOf(request.languages)
      };
      note(day, visit);
      note(hour, visit);
      add(day.hr ||= {}, new Date(time).getUTCHours());
    }
    if (request.signedIn && entry.signed !== today) { day.signed += 1; add(hour, 's'); entry.signed = today; }
    save();
    return { counted: true };
  }

  function setZone(zone) {
    if (typeof zone === 'string' && zone !== state.zone && validZone(zone)) { state.zone = zone; save(); }
  }

  /* The admin page */

  // A day or an hour in one shape. In a day «people» are its visits; in an hour, the people seen in that hour.
  const fromDay = day => ({ people: finite(day?.people), visits: finite(day?.people), fresh: finite(day?.fresh), signed: finite(day?.signed), views: finite(day?.views), bots: finite(day?.bots) });
  const fromHour = hour => ({ people: finite(hour?.p), visits: finite(hour?.n), fresh: finite(hour?.f), signed: finite(hour?.s), views: finite(hour?.v), bots: finite(hour?.b) });

  function sum(buckets, read) {
    const total = { visits: 0, fresh: 0, signed: 0, views: 0, bots: 0 };
    const maps = Object.fromEntries(Object.keys(MAPS).map(name => [name, {}]));
    const why = {};
    const hr = {};
    for (const bucket of buckets) {
      if (!bucket) continue;
      const row = read(bucket);
      for (const name of Object.keys(total)) total[name] += row[name];
      for (const name of Object.keys(MAPS)) for (const [key, count] of Object.entries(bucket[name] || {})) add(maps[name], key, finite(count));
      for (const [key, count] of Object.entries(bucket.why || {})) add(why, key, finite(count));
      for (const [key, count] of Object.entries(bucket.hr || {})) add(hr, key, finite(count));
    }
    return { total, maps, why, hr };
  }

  const ranked = bag => Object.entries(bag).map(([key, count]) => ({ key, count })).filter(item => item.count > 0).sort((left, right) => right.count - left.count);
  const uniqueSince = test => Object.values(state.seen).filter(test).length;

  // The hours of a day of the zone, in order (23 or 25 on the days the clock moves).
  function hoursOfDay(key) {
    const start = Math.floor(midnight(key) / HOUR);
    const end = Math.floor((midnight(shift(key, 1)) - 1) / HOUR);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }

  // One period: its totals, the period before it, a bar an hour or a day, and every breakdown.
  // extra.signups(from, to) counts the accounts made in that time; extra.online, who has the site open now.
  function view(period = '7d', extra = {}) {
    const chosen = visitPeriod(period);
    const today = dayKey();
    const current = hourNow();
    let total;
    let prev;
    let people;
    let series;
    let range;
    let prevRange;
    let unit = 'hour';
    if (chosen === 'today' || chosen === 'yesterday') {
      const key = chosen === 'today' ? today : shift(today, -1);
      const hours = hoursOfDay(key);
      total = sum([state.days[key]], fromDay);
      people = finite(state.days[key]?.people);
      range = [midnight(key), chosen === 'today' ? now() : midnight(shift(key, 1))];
      if (chosen === 'today') {
        // Today against yesterday up to this same hour.
        const elapsed = current - hours[0];
        prev = sum(hoursOfDay(shift(key, -1)).filter((_, index) => index <= elapsed).map(number => state.hours[number]), fromHour);
        prev.total.people = prev.total.visits;
        prevRange = [midnight(shift(key, -1)), now() - 864e5];
      } else {
        prev = sum([state.days[shift(key, -1)]], fromDay);
        prev.total.people = prev.total.visits;
        prevRange = [midnight(shift(key, -1)), midnight(key)];
      }
      series = hours.map(number => ({ at: number * HOUR, hour: zoneHour(number), ...fromHour(state.hours[number]), ...(number > current ? { future: true } : {}) }));
    } else if (chosen === '24h') {
      const hours = Array.from({ length: 24 }, (_, index) => current - 23 + index);
      total = sum(hours.map(number => state.hours[number]), fromHour);
      prev = sum(hours.map(number => state.hours[number - 24]), fromHour);
      const since = Math.floor(hours[0] * HOUR / 60000);
      people = uniqueSince(entry => (entry.at ? entry.at >= since : entry.last >= dayKey(hours[0] * HOUR)));
      range = [hours[0] * HOUR, now()];
      prevRange = [(hours[0] - 24) * HOUR, hours[0] * HOUR];
      series = hours.map(number => ({ at: number * HOUR, hour: zoneHour(number), ...fromHour(state.hours[number]) }));
    } else {
      unit = 'day';
      const days = PERIOD_DAYS[chosen];
      const keys = Array.from({ length: days }, (_, index) => shift(today, index - days + 1));
      const before = Array.from({ length: days }, (_, index) => shift(today, index - 2 * days + 1));
      total = sum(keys.map(key => state.days[key]), fromDay);
      prev = sum(before.map(key => state.days[key]), fromDay);
      people = uniqueSince(entry => entry.last >= keys[0]);
      range = [midnight(keys[0]), now()];
      prevRange = [midnight(before[0]), midnight(keys[0])];
      series = keys.map(key => ({ day: key, ...fromDay(state.days[key]) }));
    }
    const signups = typeof extra.signups === 'function' ? extra.signups : () => 0;
    const breakdown = Object.fromEntries(Object.entries(MAPS).map(([name, field]) => [field, ranked(total.maps[name])]));
    return {
      zone: state.zone,
      period: chosen,
      unit,
      total: { people, ...total.total, signups: finite(signups(...range)) },
      // People over several days or hours are counted once each; the period before is only comparable by visits then.
      prev: { people: prev.total.people ?? null, ...prev.total, signups: finite(signups(...prevRange)) },
      series,
      ...breakdown,
      hours: Array.from({ length: 24 }, (_, hour) => finite(total.hr[hour])),
      why: ranked(total.why).map(item => ({ id: item.key, label: BOT_REASONS[item.key] || item.key, count: item.count })),
      online: finite(extra.online),
      since: Object.keys(state.days).sort()[0] || ''
    };
  }

  return { hit, view, setZone };
}

export const visitLimits = { NEW_PER_ADDRESS, HITS_PER_ADDRESS, WINDOW_DAYS, KEEP_DAYS, KEEP_HOURS };
