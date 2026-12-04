import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisits, isBotAgent, visitLimits } from '../server/visits.mjs';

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
  const view = visits.view();
  assert.deepEqual(view.today, { people: 2, views: 3, fresh: 2, signed: 0, bots: 0 });
  assert.equal(view.week, 2);
  assert.equal(view.month, 2);
  assert.equal(view.days.length, visitLimits.WINDOW_DAYS);
  assert.equal(view.days.at(-1).people, 2);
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
  const view = visits.view();
  assert.equal(view.today.people, 1);
  assert.equal(view.bots, 9);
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
  assert.equal(visits.view().days.at(-1).day, '2026-12-05');
  clock.time += DAY;
  visits.hit(page(), proof(ID(1)));
  visits.hit(page({ ip: '198.51.100.3' }), proof(ID(2)));
  let view = visits.view();
  assert.deepEqual([view.today.people, view.today.fresh, view.week, view.month], [2, 1, 2, 2]);
  clock.time += 10 * DAY;
  visits.hit(page(), proof(ID(3)));
  view = visits.view();
  assert.deepEqual([view.today.people, view.week, view.month], [1, 1, 3]);
  clock.time += 40 * DAY;
  visits.hit(page(), proof(ID(4)));
  view = visits.view();
  assert.equal(view.month, 1);
  assert.equal(Object.keys(D.visits.seen).length, 1);
  // Only salted hashes are kept: neither the id nor the address.
  assert.ok(!JSON.stringify(D.visits).includes('visitor-') && !JSON.stringify(D.visits).includes('203.0.113.7'));
});

test('a signed-in visitor is counted among those who signed in, once a day', () => {
  const { visits } = setup();
  visits.hit(page(), proof(ID(1)));
  visits.hit(page({ signedIn: true }), proof(ID(1)));
  visits.hit(page({ signedIn: true }), proof(ID(1)));
  assert.deepEqual(visits.view().today, { people: 1, views: 3, fresh: 1, signed: 1, bots: 0 });
});
