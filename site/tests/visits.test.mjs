import test from 'node:test';
import assert from 'node:assert/strict';
import { browserOf, cleanSite, createVisits, isBotAgent, languageOf, systemOf, visitLimits, visitSource } from '../server/visits.mjs';

// Visitors for the admin page (server/visits.mjs): people counted once a day, bots left out with their reason.
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CUBOT = 'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DAY = 864e5;

function setup(start = Date.UTC(2026, 11, 4, 12)) {
  const clock = { time: start };
  const D = {};
  const visits = createVisits({ D, save: () => {}, now: () => clock.time });
  return { D, visits, clock };
}

const page = (overrides = {}) => ({ ip: '203.0.113.7', agent: CHROME, languages: 'ru-RU,ru;q=0.9', site: 'same-origin', origin: 'https://dotop.app', hosts: ['dotop.app'], ...overrides });
const proof = (id, overrides = {}) => ({ id, moved: true, shown: 2400, langs: 2, screen: [1512, 982], webdriver: false, ...overrides });
const ID = n => `visitor-${String(n).padStart(12, '0')}`;

test('browsers, phones and in-app browsers pass; crawlers, previews, scripts and headless browsers do not', () => {
  for (const agent of [CHROME, IPHONE, CUBOT, 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 YaBrowser/24.12 Mobile Safari/537.36']) assert.equal(isBotAgent(agent), false, agent);
  for (const agent of [
    '', 'curl/8.4.0', 'python-requests/2.31', 'Go-http-client/1.1', 'node-fetch/1.0',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'TelegramBot (like TwitterBot)', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding 1.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)'
  ]) assert.equal(isBotAgent(agent), true, agent);
});

test('a person counts once a day however many times the page loads; the admins are not counted', () => {
  const { visits } = setup();
  assert.equal(visits.hit(page(), proof(ID(1))).counted, true);
  assert.equal(visits.hit(page(), proof(ID(1))).counted, true);
  assert.equal(visits.hit(page({ ip: '198.51.100.2' }), proof(ID(2))).counted, true);
  assert.equal(visits.hit(page({ admin: true }), proof(ID(3))).counted, false);
  const today = visits.view('today').total;
  assert.deepEqual([today.people, today.visits, today.views, today.fresh, today.signed, today.bots], [2, 2, 3, 2, 0, 0]);
  const week = visits.view('7d');
  assert.equal(week.total.people, 2);
  assert.equal(week.series.length, 7);
  assert.equal(week.series.at(-1).people, 2);
  assert.equal(visits.view('30d').series.length, 30);
  assert.equal(visits.view('90d').series.length, 90);
});

test('bots are left out with their reason: name, no languages, a driven browser, idle, another site, a forged id', () => {
  const { visits } = setup();
  const reasons = [
    visits.hit(page({ agent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), proof(ID(1))),
    visits.hit(page({ languages: '' }), proof(ID(2))),
    visits.hit(page(), proof(ID(3), { webdriver: true })),
    visits.hit(page(), proof(ID(4), { langs: 0 })),
    visits.hit(page(), proof(ID(5), { screen: [0, 0] })),
    visits.hit(page(), proof(ID(6), { moved: false, shown: 3000 })),
    visits.hit(page({ site: 'cross-site' }), proof(ID(7))),
    visits.hit(page({ origin: 'https://evil.example' }), proof(ID(8))),
    visits.hit(page(), proof('short'))
  ].map(result => result.reason);
  assert.deepEqual(reasons, ['agent', 'agent', 'robot', 'robot', 'robot', 'robot', 'forged', 'forged', 'forged']);
  // Ten seconds in front of the page count without a touch: someone reading.
  assert.equal(visits.hit(page(), proof(ID(9), { moved: false, shown: 10500 })).counted, true);
  const view = visits.view('today');
  assert.equal(view.total.people, 1);
  assert.equal(view.total.bots, 9);
  assert.deepEqual(view.why.map(item => [item.id, item.count]), [['robot', 4], ['forged', 3], ['agent', 2]]);
  assert.ok(view.why.every(item => item.label));
});

test('one address cannot make up crowds: a few new visitors a day, then they are bots', () => {
  const { visits } = setup();
  const results = Array.from({ length: visitLimits.NEW_PER_ADDRESS + 3 }, (_, index) => visits.hit(page(), proof(ID(index))));
  assert.equal(results.filter(result => result.counted).length, visitLimits.NEW_PER_ADDRESS);
  assert.equal(results.at(-1).reason, 'flood');
  // Someone already known still comes back from that address.
  assert.equal(visits.hit(page(), proof(ID(0))).counted, true);
  // Another address is not affected.
  assert.equal(visits.hit(page({ ip: '198.51.100.9' }), proof(ID(99))).counted, true);
});

test('days follow the admin\'s time zone; 7 and 30 days count each person once; old days are let go', () => {
  const { visits, clock, D } = setup(Date.UTC(2026, 11, 4, 22, 30));
  visits.setZone('Not/AZone');
  assert.equal(D.visits.zone, 'UTC');
  visits.setZone('Europe/Kyiv');
  assert.equal(D.visits.zone, 'Europe/Kyiv');
  // 22:30 UTC is already 5 December in Kyiv.
  visits.hit(page(), proof(ID(1)));
  assert.equal(visits.view('7d').series.at(-1).day, '2026-12-05');
  clock.time += DAY;
  visits.hit(page(), proof(ID(1)));
  visits.hit(page({ ip: '198.51.100.3' }), proof(ID(2)));
  const people = () => ['today', '7d', '30d', '90d'].map(period => visits.view(period).total.people);
  assert.deepEqual(people(), [2, 2, 2, 2]);
  assert.equal(visits.view('today').total.fresh, 1);
  clock.time += 10 * DAY;
  visits.hit(page(), proof(ID(3)));
  assert.deepEqual(people(), [1, 1, 3, 3]);
  clock.time += 40 * DAY;
  visits.hit(page(), proof(ID(4)));
  assert.deepEqual(people(), [1, 1, 1, 4]);
  clock.time += 60 * DAY;
  visits.hit(page(), proof(ID(5)));
  assert.deepEqual(people(), [1, 1, 1, 2]);
  assert.equal(Object.keys(D.visits.seen).length, 2);
  // Only salted hashes are kept: neither the id nor the address.
  assert.ok(!JSON.stringify(D.visits).includes('visitor-') && !JSON.stringify(D.visits).includes('203.0.113.7'));
});

test('a signed-in visitor is counted among those who signed in, once a day', () => {
  const { visits } = setup();
  visits.hit(page(), proof(ID(1)));
  visits.hit(page({ signedIn: true }), proof(ID(1)));
  visits.hit(page({ signedIn: true }), proof(ID(1)));
  const today = visits.view('today').total;
  assert.deepEqual([today.people, today.views, today.fresh, today.signed, today.bots], [1, 3, 1, 1, 0]);
});

test('a visit notes its country, device, browser, system, language, where it came from and where it landed', () => {
  const { visits } = setup();
  visits.hit(page({ country: 'MD', device: 'desktop' }), proof(ID(1), { ref: 'www.google.com', entry: 'feed' }));
  visits.hit(page({ country: 'MD', device: 'desktop' }), proof(ID(1), { ref: 't.me', entry: 'ai' }));
  visits.hit(page({ ip: '198.51.100.2', agent: IPHONE, languages: 'en-US,en;q=0.9', country: 'RO', device: 'phone' }), proof(ID(2), { ref: 't.me', entry: 'project' }));
  visits.hit(page({ ip: '198.51.100.3', agent: CUBOT, country: 'zz', device: 'phone' }), proof(ID(3), { utm: 'TikTok_Ad', ref: 'evil.example' }));
  visits.hit(page({ ip: '198.51.100.4', country: 'MD', device: 'desktop' }), proof(ID(4), { ref: 'dotop.app', entry: '../../etc' }));
  const view = visits.view('today');
  const map = list => Object.fromEntries(list.map(item => [item.key, item.count]));
  // A person's second load of the day is a view, not another visit: it adds to no breakdown.
  assert.equal(view.total.visits, 4);
  assert.equal(view.total.views, 5);
  assert.deepEqual(map(view.regions), { MD: 2, RO: 1, '': 1 });
  assert.deepEqual(map(view.devices), { desktop: 2, phone: 2 });
  assert.deepEqual(map(view.sources), { search: 1, social: 1, campaign: 1, direct: 1 });
  assert.deepEqual(map(view.sites), { 'google.com': 1, 't.me': 1, 'utm:tiktok_ad': 1, '': 1 });
  assert.deepEqual(map(view.pages), { feed: 2, project: 1, other: 1 });
  assert.deepEqual(map(view.browsers), { chrome: 3, safari: 1 });
  assert.deepEqual(map(view.systems), { macos: 2, ios: 1, android: 1 });
  assert.deepEqual(map(view.languages), { ru: 3, en: 1 });
  assert.equal(view.hours.reduce((sum, count) => sum + count, 0), 4);
  // The 24 hours hold the same visits, an hour at a time.
  const day = visits.view('24h');
  assert.equal(day.unit, 'hour');
  assert.equal(day.series.length, 24);
  assert.equal(day.total.people, 4);
  assert.deepEqual(map(day.regions), { MD: 2, RO: 1, '': 1 });
});

test('today, yesterday and 24 hours go hour by hour in the admin\'s zone, each against the period before', () => {
  // 12:00 in Chisinau (UTC+2) on 5 December.
  const { visits, clock } = setup(Date.UTC(2026, 11, 5, 10));
  visits.setZone('Europe/Chisinau');
  visits.hit(page(), proof(ID(1)));
  visits.hit(page({ ip: '198.51.100.2' }), proof(ID(2)));
  clock.time += 3 * 36e5;
  visits.hit(page({ ip: '198.51.100.3' }), proof(ID(3)));
  let today = visits.view('today');
  assert.equal(today.series.length, 24);
  assert.equal(today.series[0].hour, 0);
  assert.equal(today.series[12].people, 2);
  assert.equal(today.series[15].people, 1);
  assert.ok(today.series[16].future);
  assert.equal(today.total.people, 3);
  assert.equal(today.prev.people, 0);
  // Next day at 13:00: today has one so far, against yesterday's two by 13:00.
  clock.time += 21 * 36e5 + 864e5 - 864e5;
  visits.hit(page({ ip: '198.51.100.9' }), proof(ID(1)));
  today = visits.view('today');
  assert.equal(today.series.findIndex(item => item.people), 12);
  assert.equal(today.total.people, 1);
  assert.equal(today.total.fresh, 0);
  assert.equal(today.prev.people, 2);
  const yesterday = visits.view('yesterday');
  assert.equal(yesterday.total.people, 3);
  assert.equal(yesterday.series.length, 24);
  const day = visits.view('24h');
  assert.equal(day.total.people, 2);
  assert.equal(day.series.at(-1).hour, 12);
  assert.equal(day.prev.visits, 2);
  // Several days count each person once, and say so: there is no comparable number for the days before.
  const week = visits.view('7d');
  assert.equal(week.total.people, 3);
  assert.equal(week.total.visits, 4);
  assert.equal(week.prev.people, null);
  assert.equal(visits.view('nonsense').period, '7d');
});

test('signups and who is online come from the server around it', () => {
  const { visits, clock } = setup();
  const made = [clock.time - 2 * 36e5, clock.time - 3 * 864e5, clock.time - 10 * 864e5];
  const signups = (from, to) => made.filter(time => time >= from && time < to).length;
  assert.equal(visits.view('today', { signups }).total.signups, 1);
  const week = visits.view('7d', { signups, online: 3 });
  assert.deepEqual([week.total.signups, week.prev.signups, week.online], [2, 1, 3]);
});

test('the hour buckets are let go after three days', () => {
  const { visits, clock, D } = setup();
  visits.hit(page(), proof(ID(1)));
  clock.time += 4 * 864e5;
  visits.hit(page(), proof(ID(1)));
  assert.equal(Object.keys(D.visits.hours).length, 1);
  assert.ok(Object.keys(D.visits.hours)[0] >= Math.floor(clock.time / 36e5) - visitLimits.KEEP_HOURS);
});

test('sites, sources, browsers, systems and languages are read the plain way', () => {
  assert.equal(cleanSite('WWW.Google.COM'), 'google.com');
  assert.equal(cleanSite('m.vk.com'), 'vk.com');
  assert.equal(cleanSite('javascript:alert(1)'), '');
  assert.equal(cleanSite('localhost'), '');
  assert.equal(visitSource('', '', ['dotop.app']), 'direct');
  assert.equal(visitSource('dotop.app', '', ['www.dotop.app']), 'direct');
  assert.equal(visitSource('yandex.ru', ''), 'search');
  assert.equal(visitSource('google.com.md', ''), 'search');
  assert.equal(visitSource('youtube.com', ''), 'social');
  assert.equal(visitSource('store.steampowered.com', ''), 'link');
  assert.equal(visitSource('t.me', 'newsletter'), 'campaign');
  assert.equal(browserOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), 'edge');
  assert.equal(browserOf('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 YaBrowser/24.12 Mobile Safari/537.36'), 'yandex');
  assert.equal(browserOf(IPHONE), 'safari');
  assert.equal(browserOf('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'), 'firefox');
  assert.equal(systemOf(IPHONE), 'ios');
  assert.equal(systemOf(CUBOT), 'android');
  assert.equal(systemOf('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'), 'linux');
  assert.equal(languageOf('ro-MD,ro;q=0.9,ru;q=0.8'), 'ro');
  assert.equal(languageOf('*'), '');
});
