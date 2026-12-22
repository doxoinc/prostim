import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';

const source = (await Promise.all(['data.js', 'icons.js', 'state.js', 'page.js', 'chat.js', 'ads.js', 'looks.js', 'social.js', 'bugs.js', 'money.js', 'ecosystem.js', 'trust.js', 'timeline.js', 'recommend.js', 'compress.js', 'publisher.js', 'i18n.js', 'morph.js', 'hud.js', 'touch.js', 'bars.js', 'bug-player.js', 'wallet.js', 'help.js', 'clock.js', 'lock.js', 'mini.js', 'phone.js', 'app.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8'))))
  .map(content => content.replace(/^import .*;\n/gm, '').replace(/^export /gm, ''))
  .join('\n');

function createApp() {
  const documentListeners = new Map();
  const windowListeners = new Map();
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, {
        innerHTML: '', value: '', scrollTop: 0, open: false, dataset: {}, textContent: '',
        classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
        listeners: {},
        addEventListener(name, listener) { (this.listeners[name] ||= []).push(listener); }, setAttribute() {}, removeAttribute() {},
        showModal() { this.open = true; }, close() { this.open = false; }, focus() {}
      });
    }
    return elements.get(selector);
  }
  const storage = new Map();
  const location = { hash: '#/feed', href: 'file:///tmp/index.html', origin: 'null' };
  const window = {
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    addEventListener: (name, listener) => windowListeners.set(name, listener)
  };
  const document = {
    body: { dataset: {} },
    querySelector: element,
    querySelectorAll: () => ['feed', 'steam', 'ai'].map(section => ({ ...element(section), dataset: { section } })),
    addEventListener(name, listener) {
      documentListeners.set(name, [...(documentListeners.get(name) || []), listener]);
    },
    removeEventListener() {}
  };
  const context = createContext({ document, window, location, history: { back() {} }, navigator: {}, URL, Map, Set, FormData, Blob, TextDecoder, Uint8Array, AbortSignal, atob, setTimeout, clearTimeout, console, crypto: globalThis.crypto });
  runInContext(source, context);
  return {
    context, elements, documentListeners, windowListeners,
    navigate(hash) { location.hash = hash; windowListeners.get('hashchange')(); },
    dispatch(name, target) { for (const listener of documentListeners.get(name) || []) listener({ target, preventDefault() {}, stopPropagation() {} }); }
  };
}

test('normal app entry renders all main sections and direct project links', () => {
  const app = createApp();
  assert.match(app.elements.get('main').innerHTML, /Лесной свет/);
  app.navigate('#/steam');
  assert.match(app.elements.get('main').innerHTML, /Выпускаем твою игру/);
  assert.match(app.elements.get('main').innerHTML, /Дорожная карта/);
  app.navigate('#/steam/studio');
  assert.match(app.elements.get('main').innerHTML, /Warkuda Games/);
  assert.match(app.elements.get('main').innerHTML, /Eduard Ivanov/);
  app.navigate('#/steam/discussions');
  assert.match(app.elements.get('main').innerHTML, /Обсуждения Steam/);
  app.navigate('#/ai/connections');
  assert.match(app.elements.get('main').innerHTML, /<h1 class="page-title">Подключить<\/h1>/);
  app.navigate('#/ai/connect/cloud');
  assert.match(app.elements.get('main').innerHTML, /Google Drive/);
  app.navigate('#/ai');
  assert.match(app.elements.get('main').innerHTML, /Claude Code и Codex/);
  app.navigate('#/ai/editor');
  assert.match(app.elements.get('main').innerHTML, /Файлы проекта/);
  app.navigate('#/project/forest-light');
  assert.equal(app.elements.get('#modal').open, true);
  assert.match(app.elements.get('#modal').innerHTML, /Лесной свет/);
});

test('editor draft prompt survives switching files', async () => {
  const app = createApp();
  app.navigate('#/ai/editor');
  app.dispatch('input', { id: 'prompt', value: 'Незаконченная задача', name: '' });
  app.dispatch('click', { closest: selector => selector === '[data-action]' ? { dataset: { action: 'file', path: 'app.js' } } : null });
  assert.match(app.elements.get('main').innerHTML, /Незаконченная задача/);
  assert.match(app.elements.get('main').innerHTML, /file-row active[^>]*data-path="app.js"/);
});

test('sharing a bundled file uses a valid file URL', async () => {
  const app = createApp();
  runInContext('navigator.clipboard = { writeText: async value => { globalThis.shared = value; } }', app.context);
  await runInContext('shareProject("forest-light")', app.context);
  assert.equal(app.context.shared, 'file:///tmp/index.html#/project/forest-light');
});

test('sharing from /app, the page cross-origin isolated for a phone\'s Linux, gives the address people have', async () => {
  const app = createApp();
  app.context.location.href = 'https://dotop.app/app?ref=x#/ai';
  runInContext('navigator.clipboard = { writeText: async value => { globalThis.shared = value; } }', app.context);
  await runInContext('shareProject("forest-light")', app.context);
  assert.equal(app.context.shared, 'https://dotop.app/project/forest-light?open');
  assert.equal(runInContext('projectLink("forest-light")', app.context), 'https://dotop.app/project/forest-light?open');
});

test('a demo from another site opens in a tab of its own on the page cross-origin isolated for a phone\'s Linux', () => {
  const app = createApp();
  const id = runInContext(`demoProjects[0].demo = 'https://example.itch.io/game'; demoProjects[0].id`, app.context);
  runInContext(`openPlayer(${JSON.stringify(id)})`, app.context);
  assert.match(app.elements.get('#modal').innerHTML, /<iframe src="https:\/\/example\.itch\.io\/game"/, 'the page at /: inside the post');
  app.context.crossOriginIsolated = true;
  runInContext(`openPlayer(${JSON.stringify(id)})`, app.context);
  const blocked = app.elements.get('#modal').innerHTML;
  assert.doesNotMatch(blocked, /<iframe/);
  assert.match(blocked, /Демо откроется в отдельной вкладке/);
  assert.match(blocked, /href="https:\/\/example\.itch\.io\/game" target="_blank"/);
});

test('bottom-bar pages render: search, inbox, chat, profile, author', () => {
  const app = createApp();
  assert.match(app.elements.get('#dock').innerHTML, /Входящие/);
  assert.match(app.elements.get('#topbar').innerHTML, /class="active"[^>]*>(<i[^>]*><\/i>)?Лента</);
  app.navigate('#/search');
  assert.match(app.elements.get('main').innerHTML, /Авторы/);
  app.navigate('#/inbox');
  assert.match(app.elements.get('main').innerHTML, /Марк Ветров/);
  app.navigate('#/inbox/markv');
  assert.match(app.elements.get('main').innerHTML, /dm-form/);
  assert.doesNotMatch(app.elements.get('#dock').innerHTML, /class="badge"[^>]*>2</);
  app.navigate('#/me/saved');
  assert.match(app.elements.get('main').innerHTML, /Сохраняй проекты из ленты/);
  app.navigate('#/u/alinar');
  assert.match(app.elements.get('main').innerHTML, /Алина Русу/);
});

test('steam calculator: 30% to Steam, then 2% of the payout to the publisher', () => {
  const app = createApp();
  app.navigate('#/steam');
  assert.match(app.elements.get('main').innerHTML, /Сколько получит автор/);
  assert.match(app.elements.get('main').innerHTML, /class="iri-text">2%/);
  assert.match(app.elements.get('main').innerHTML, /class="chrome-text">98%/);
  assert.doesNotMatch(app.elements.get('main').innerHTML, /data-count=/);
  assert.match(app.elements.get('main').innerHTML, /Bullet Head[\s\S]*The Last of RAM/);
  const values = runInContext('calcValues()', app.context);
  assert.equal(values.gross, 75000);
  assert.equal(values.payout, 52500, 'Steam keeps 30%');
  assert.equal(values.publisher, 1050, 'the publisher takes 2% of the Steam payout');
  assert.equal(values.author, 51450);
});

test('feed order comes from the recommender and survives re-renders', () => {
  const app = createApp();
  const first = runInContext('feedOrder.entries.map(entry => entry.id).join()', app.context);
  assert.equal(first.split(',').length, 4, 'every project is in the first round');
  runInContext('trackSignal(projectById("pulse"), "save"); trackSignal(projectById("pulse"), "view", { dwell: 9000, expected: 4000 })', app.context);
  app.navigate('#/steam');
  app.navigate('#/feed');
  assert.equal(runInContext('feedOrder.entries.map(entry => entry.id).join()', app.context), first, 'order is stable until a refresh');
  assert.ok(runInContext('currentTaste().signals', app.context) >= 2);
  app.navigate('#/me');
  assert.doesNotMatch(app.elements.get('main').innerHTML, /Лента знает тебя/, 'the taste card left the profile');
  runInContext('openFeedPrefs()', app.context);
  assert.match(app.elements.get('#modal').innerHTML, /Что лента узнала сама/);
});

test('feed modes: following shows followed authors first, discovery leads with the unknown', () => {
  const app = createApp();
  runInContext('state.follows = ["danm"]; setFeedMode("following")', app.context);
  const following = runInContext('feedOrder.entries.filter(entry => entry.id || entry.sep).map(entry => entry.sep || entry.id).join()', app.context);
  assert.match(following, /^pulse,following-end,/);
  assert.match(app.elements.get('#topbar').innerHTML, /data-action="feed-modes"[^>]*><i class="mode-dot custom"/, '"Лента" opens the modes; a non-default mode marks its dot');
  assert.match(app.elements.get('#topbar').innerHTML, /role="menuitemradio" aria-checked="true" class="on" data-action="feed-mode" data-mode="following"/);
  app.navigate('#/steam');
  assert.doesNotMatch(app.elements.get('#topbar').innerHTML, /feed-modes/, 'on other sections "Лента" just opens the feed');
  app.navigate('#/feed');
  assert.doesNotMatch(app.elements.get('main').innerHTML, /feed-modes/, 'no second row over the feed');
  runInContext('setFeedMode("discover")', app.context);
  assert.equal(runInContext('feedOrder.key', app.context), 'discover:all');
  runInContext('setFeedMode("foryou")', app.context);
});

test('settings page: theme, privacy and feed controls in one place', () => {
  const app = createApp();
  app.navigate('#/settings');
  const html = app.elements.get('main').innerHTML;
  assert.match(html, /Как на устройстве/);
  assert.match(html, /Экономия трафика/);
  assert.match(html, /Твоя лента/);
  runInContext('chooseSetting("theme", "light")', app.context);
  assert.equal(runInContext('currentTheme()', app.context), 'light');
});

test('slide dots sit in the bottom info block, above the title', () => {
  const app = createApp();
  const multi = runInContext('demoProjects.find(project => slideKinds(project).length > 1)', app.context);
  assert.ok(multi, 'a seed project has several slides');
  const html = runInContext(`mediaInner(projectById(${JSON.stringify(multi.id)}))`, app.context);
  assert.doesNotMatch(html, /slide-bars/);
  const info = html.slice(html.indexOf('class="card-info"'));
  assert.ok(info.indexOf('slide-dots') > 0 && info.indexOf('slide-dots') < info.indexOf('card-title'), 'dots come before the title inside card-info');
});

test('a post opens as a themed store page; publishing has steps and no stock covers', () => {
  const app = createApp();
  app.navigate('#/project/forest-light');
  const page = app.elements.get('#modal').innerHTML;
  assert.match(page, /class="store pf-serif themed is-dark"/);
  assert.match(page, /Лес, который помнит/);
  assert.match(page, /<div class="post-facts"><span class="pf " title="Стадия">.*?Прототип<\/span>/, 'the facts are small pills');
  assert.match(page, /class="pf pf-x tag">Приключение/, 'past five, behind «Ещё»');
  assert.match(page, /data-action="facts-more" data-more="3" aria-expanded="false">Ещё \+3</);
  assert.match(page, /data-post-actions="forest-light" style="--n:4">.*data-action="vote".*data-action="save".*data-action="share".*data-action="post-menu"/, 'four actions with «Ещё»');
  runInContext('openPublish()', app.context);
  const form = app.elements.get('#modal').innerHTML;
  assert.match(form, /wizard-steps/);
  assert.match(form, /data-pane="3"/);
  assert.doesNotMatch(form, /cover-picker|Интерфейс/);
});

test('a file picker closed without a choice leaves the publish sheet open; Esc on an empty sheet closes it', () => {
  const app = createApp();
  app.context.me = { id: 'u1', handle: 'me' };
  runInContext('openPublish()', app.context);
  const modal = app.elements.get('#modal');
  assert.equal(modal.open, true);
  const cancel = target => { for (const listener of modal.listeners.cancel || []) listener({ target, preventDefault() {} }); };
  cancel({ type: 'file', name: 'images' });
  assert.equal(modal.open, true, 'the picker\'s own cancel bubbles up and is ignored');
  assert.equal(runInContext('dialogContext?.kind', app.context), 'publish');
  cancel(modal);
  assert.equal(modal.open, false, 'the dialog\'s own cancel still closes an empty sheet');
});

test('profiles show the level and rating in the ring only: one thin arc, no level chip, no XP bar', () => {
  const app = createApp();
  app.navigate('#/me');
  const html = app.elements.get('main').innerHTML;
  assert.match(html, /class="lvl lvl-profile/);
  const profileGauge = html.match(/class="lvl lvl-profile[\s\S]*?<\/button>/)[0];
  assert.match(profileGauge, /<circle class="track"/, 'the profile gauge has a faint full track');
  assert.doesNotMatch(profileGauge, /class="lit"/, 'and no lit arc without ratings');
  assert.match(html, /class="lvl-badge">—</, 'no ratings yet');
  assert.doesNotMatch(html, /class="level-chip"|class="trust-pill/, 'the ring already shows the level and the rating');
  const gauge = runInContext('gaugeSvg({ ratingCount: 3, ratingAverage: 4.7 }, levelTier(6))', app.context);
  assert.match(gauge, /data-share="0\.94"/, '4,7 of 5 lights 94% of the ring');
  assert.match(gauge, /<circle class="lit"[^>]*stroke-dasharray="271\.7 289\.0"/, 'as one arc, not segments');
  assert.equal(runInContext('ratingText(4)', app.context), '4,0');
  assert.doesNotMatch(html, /class="level"/);
  const items = runInContext('viewerItemsFor(projectById("forest-light"))', app.context);
  assert.equal(items.length, 3, 'every slide of a post can be opened full screen');
});

test('chat bubbles: emoji-only text is big, stickers come from the pack, reactions show counts', () => {
  const app = createApp();
  assert.equal(runInContext('onlyEmoji("😍🎮")', app.context), true);
  assert.equal(runInContext('onlyEmoji("ок 👍")', app.context), false);
  const html = runInContext(`bubbleHtml({ id: 'm1', from: 'me', sticker: 'release', reactions: { counts: { '🔥': 2 }, mine: '🔥' }, time: '12:00' }, { id: 'markv', online: true })`, app.context);
  assert.match(html, /is-sticker/);
  assert.match(html, /Релиз!/);
  assert.match(html, /class="reaction on"[^>]*>🔥<b>2<\/b>/);
});

test('agent versions compare as numbers', () => {
  const app = createApp();
  assert.equal(runInContext('versionAtLeast("0.3.0", "0.3.0")', app.context), true);
  assert.equal(runInContext('versionAtLeast("0.10.0", "0.3.0")', app.context), true);
  assert.equal(runInContext('versionAtLeast("0.2.9", "0.3.0")', app.context), false);
  assert.equal(runInContext('versionAtLeast("", "0.3.0")', app.context), false);
});

test('ads go in after every five posts, rotate, and never sit next to the same post', () => {
  const app = createApp();
  const result = JSON.parse(runInContext(`(() => {
    const entries = Array.from({ length: 12 }, (_, index) => ({ id: 'p' + index }));
    const ids = list => list.map(entry => entry.ad || entry.id);
    const rotation = ids(placeAds(entries, [{ id: 'a1', projectId: 'x' }, { id: 'a2', projectId: 'y' }]));
    const state = { since: 0, next: 0 };
    const nextTo = ids(placeAds(entries, [{ id: 'a1', projectId: 'x' }, { id: 'a2', projectId: 'p10' }], state));
    const more = ids(placeAds([{ id: 'q0' }, { id: 'q1' }, { id: 'q2' }], [{ id: 'a1', projectId: 'x' }], state));
    return JSON.stringify({ rotation, nextTo, more, none: placeAds(entries, []).length });
  })()`, app.context));
  assert.deepEqual(result.rotation, ['p0', 'p1', 'p2', 'p3', 'p4', 'a1', 'p5', 'p6', 'p7', 'p8', 'p9', 'a2', 'p10', 'p11']);
  assert.deepEqual(result.nextTo, ['p0', 'p1', 'p2', 'p3', 'p4', 'a1', 'p5', 'p6', 'p7', 'p8', 'p9', 'a1', 'p10', 'p11'], 'the ad for p10 is not put right before p10');
  assert.deepEqual(result.more, ['q0', 'q1', 'q2', 'a1'], 'the count carries over when the feed grows');
  assert.equal(result.none, 12);
});

test('ad markup avoids the class names ad blockers hide, and the hint goes when the ad is hidden anyway', () => {
  const app = createApp();
  const html = runInContext(`(() => {
    const project = demoProjects[0];
    return [feedItem(project, 'ad', 'ad-demo-x'), plusFeedItem(), adGlowHtml(), adFrameHtml(), adLabelHtml(project), String(reportAd)].join(' ');
  })()`, app.context);
  // EasyList, RuAdList and AdGuard hide these on every site; a blocker took the whole ad card away.
  const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap(match => match[1].split(/\s+/));
  const blocked = classes.filter(name => /^(ad|ads|is-ad|ad-.+|.+-ad|advert.*|sponsor.*)$/i.test(name));
  assert.deepEqual(blocked, []);
  assert.doesNotMatch(html, /data-ad[=\s]/);
  assert.doesNotMatch(html, /\/api\/ads\//, 'EasyList blocks ||onrender.com/api/ads/');
  assert.match(html, /class="feed-item is-boosted"/);
  assert.match(html, /Реклама/, 'the ad is still labelled for people');

  // The card before the ad laid out, the ad did not: the «Дальше реклама» hint is removed.
  const removed = [];
  const hint = { classList: { has: new Set(['feed-item', 'before-boost']), contains(name) { return this.has.has(name); }, remove(name) { this.has.delete(name); } }, getClientRects: () => [{}], querySelectorAll: () => [{ remove: () => removed.push('glow') }, { remove: () => removed.push('pill') }] };
  const ad = { previousElementSibling: hint, getClientRects: () => [] };
  app.context.hiddenAd = ad;
  assert.equal(runInContext('boostHidden(hiddenAd)', app.context), true);
  runInContext('dropBoostHint(hiddenAd.previousElementSibling)', app.context);
  assert.equal(hint.classList.contains('before-boost'), false);
  assert.deepEqual(removed, ['glow', 'pill']);
  app.context.shownAd = { previousElementSibling: hint, getClientRects: () => [{}] };
  assert.equal(runInContext('boostHidden(shownAd)', app.context), false);
});

test('the light around the screen is only on dotop\'s own cards; before a paid ad the hint is one calm gold', async () => {
  const app = createApp();
  const make = classes => {
    const set = new Set(classes);
    const inserted = [];
    const media = { inserted, querySelector: selector => inserted.some(html => html.includes(selector.slice(1))) ? {} : null, insertAdjacentHTML: (where, html) => inserted.push(html) };
    return { set, media, classList: { contains: name => set.has(name), add: (...names) => names.forEach(name => set.add(name)), remove: (...names) => names.forEach(name => set.delete(name)), toggle: (name, on) => (on ? set.add(name) : set.delete(name)) }, querySelector: selector => (selector === '.card-media' ? media : null), getClientRects: () => [{}] };
  };
  // A reused card still carries `before-own` from an earlier pass: before a paid ad it must lose it.
  const beforePaid = make(['feed-item', 'before-own']);
  const paid = make(['feed-item', 'is-boosted']);
  paid.previousElementSibling = beforePaid;
  const beforeHouse = make(['feed-item']);
  const house = make(['feed-item', 'is-boosted', 'house-card']);
  house.previousElementSibling = beforeHouse;
  const beforePlus = make(['feed-item']);
  const plus = make(['feed-item', 'is-boosted', 'plus-card']);
  plus.previousElementSibling = beforePlus;
  app.context.testFeed = { querySelectorAll: () => [paid, house, plus] };
  runInContext('markNextAds(testFeed)', app.context);
  runInContext('markNextAds(testFeed)', app.context);
  assert.deepEqual(paid.media.inserted, [], 'a paid post has no running line');
  assert.equal(house.media.inserted.length, 1, 'the frame is drawn once');
  assert.match(house.media.inserted[0], /boost-frame/);
  assert.match(plus.media.inserted.join(''), /boost-frame/);
  for (const card of [beforePaid, beforeHouse, beforePlus]) {
    assert.ok(card.set.has('before-boost'), '«Дальше реклама» and «Пропустить» stay before every ad');
    assert.equal(card.media.inserted.length, 1);
    assert.match(card.media.inserted[0], /boost-next/);
  }
  assert.equal(beforePaid.set.has('before-own'), false);
  assert.ok(beforeHouse.set.has('before-own') && beforePlus.set.has('before-own'));
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.feed-item\.before-boost:not\(\.before-own\) \{ --siri-colors: #ffcf5c/, 'gold before a paid ad, the gradient before dotop\'s own cards');
  assert.match(css, /\.tip-stage \{ --tip-t: 7s;/, 'tips loop in 7 s');
  assert.doesNotMatch(css.slice(css.indexOf('.tip-stage {'), css.indexOf('body.scrolling .tip-stage')), /\b10s\b/, 'no tip loop left on the old 10 s');
});

test('within the thumb\'s reach: ИИ-мир in the bottom bar beside «Главная», the feed and Steam at the top, search by the bell', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'dev3', name: 'Дев' }; remote = { projects: [], users: [], threads: [], comments: [] };`, app.context);
  const labels = (view, page = '') => Array.from(runInContext(`dockItems('${view}', { page: '${page}' }, true)`, app.context), item => item.label);
  assert.deepEqual(labels('feed'), ['Главная', 'ИИ-мир', 'Опубликовать', 'Входящие', 'Профиль']);
  assert.deepEqual(labels('ai'), ['Главная', 'ИИ-мир', 'Проект', 'Подключить', 'Профиль'], 'the same two first places in ИИ-мир');
  const ai = runInContext(`dockItems('ai', { page: '' }, true)`, app.context);
  assert.equal(ai[0].href, '#/feed', '«Главная» in ИИ-мир leads back to the feed');
  assert.ok(!ai[0].home && ai[1].home, 'only ИИ-мир itself goes up and refreshes when tapped again');
  assert.ok(!runInContext(`dockItems('feed', { page: '' }, true)`, app.context)[1].home, 'from the feed ИИ-мир just opens');

  app.navigate('#/feed');
  let top = app.elements.get('#topbar').innerHTML;
  assert.match(top, />Лента</);
  assert.match(top, />Steam</);
  assert.doesNotMatch(top, /href="#\/ai"/, 'ИИ-мир is no longer a tab at the top');
  assert.match(top, /<span class="top-actions"><a class="top-bell top-search" href="#\/search" aria-label="Поиск"/, 'the magnifier stands by the bell');
  assert.match(app.elements.get('#dock').innerHTML, /href="#\/ai"/);
  assert.doesNotMatch(app.elements.get('#dock').innerHTML, /href="#\/search"/);
  assert.match(app.elements.get('#dock').innerHTML, /aria-label="Опубликовать проект"><svg[\s\S]*?<\/svg><\/button>/, 'the «+» has an accessible name and no visible caption');

  app.navigate('#/ai');
  top = app.elements.get('#topbar').innerHTML;
  assert.match(top, /<span class="top-title">ИИ-мир<\/span>/);
  assert.match(top, /data-action="cloud-usage"/, 'spending is at the top of ИИ-мир now');

  app.navigate('#/me');
  assert.match(app.elements.get('#topbar').innerHTML, /<span class="top-actions"><a class="top-bell top-search" href="#\/search"/, 'and in the profile');
  app.navigate('#/search');
  assert.match(app.elements.get('#topbar').innerHTML, /class="top-back" data-action="back"/, 'search has a way back');
});

test('nothing is lost by one slip: a draft asks before closing, signing out asks, the follow «+» goes once followed', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'dev3', name: 'Дев' }; remote = { projects: [], users: [], threads: [], comments: [] }; var asked = []; confirm = message => { asked.push(message); return false; };`, app.context);
  const click = (action, data = {}) => app.dispatch('click', { closest: selector => selector === '[data-action]' ? { dataset: { action, ...data }, closest: () => null } : null });

  // A new post with text in it: the X asks, and «no» keeps it open.
  runInContext(`sheetHasDraft = () => true; dialogContext = { kind: 'publish' }; modal.open = true;`, app.context);
  click('close-modal');
  assert.deepEqual(JSON.parse(runInContext('JSON.stringify(asked)', app.context)), ['Закрыть публикацию? Текст и фото не сохранятся.']);
  assert.equal(app.elements.get('#modal').open, true, 'the draft stays');

  let signedOut = 0;
  runInContext('signOutHere = () => { signedOut += 1; }; var signedOut = 0;', app.context);
  click('logout');
  assert.equal(runInContext('signedOut', app.context), 0, 'signing out asks first');
  assert.match(runInContext('asked.at(-1)', app.context), /Выйти из аккаунта/);
  runInContext('confirm = () => true', app.context);
  click('logout');
  assert.equal(runInContext('signedOut', app.context), 1);
  signedOut = 1;

  const rail = followed => runInContext(`state.follows = ${followed ? "['ann']" : '[]'}; railInner({ id: 'p1', handle: 'ann', author: 'Анна', title: 'Игра', comments: [], likes: 0 })`, app.context);
  assert.match(rail(false), /class="rail-follow /, 'the «+» to follow');
  assert.doesNotMatch(rail(true), /rail-follow/, 'once followed it goes: a tap on the avatar never unfollows by chance');
});

test('a chat says once how its messages are used: under the messages of the first three chats opened', () => {
  const app = createApp();
  const hint = id => runInContext(`msgHintHtml({ id: '${id}' }, 'log')`, app.context);
  assert.match(hint('a'), /Удерживай сообщение/);
  assert.match(hint('a'), /Удерживай сообщение/, 'the same chat drawn again keeps it');
  assert.match(hint('b'), /Удерживай/);
  assert.match(hint('c'), /Удерживай/);
  assert.equal(hint('d'), '', 'the fourth chat no longer says it');
  assert.equal(runInContext(`msgHintHtml({ id: 'e', official: true }, 'log')`, app.context), '');
  assert.equal(runInContext(`msgHintHtml({ id: 'f' }, '')`, app.context), '', 'an empty chat has its own line');
});

test('Steam\'s dock has its own «Мои игры» page instead of a second door to the profile, and notifications have a way back', () => {
  const app = createApp();
  runInContext('online = false;', app.context);
  const items = runInContext(`dockItems('steam', { page: '' }, true)`, app.context);
  const labels = Array.from(items, item => item.label);
  assert.deepEqual(labels, ['Главная', 'Услуги', 'Заявка', 'Мои игры', 'Профиль']);
  assert.equal(items.find(item => item.id === 'mine').href, '#/steam/mine');
  assert.ok(items.find(item => item.id === 'home').home, 'Steam\'s «Главная» goes up, then refreshes');
  assert.ok(runInContext(`dockItems('ai', { page: '' }, true)`, app.context).find(item => item.id === 'home').home, 'and ИИ-мир\'s too');
  const page = runInContext(`renderSteam('mine')`, app.context);
  assert.match(page, /Мои игры/);
  assert.match(page, /Здесь будут твои игры на пути в Steam|Заявки издателю|Мои игры на пути в Steam/);
  app.navigate('#/activity');
  assert.match(app.elements.get('#topbar').innerHTML, /class="top-back" data-action="back"/, 'notifications have the same «Назад» as settings');
});

test('«Главная» in ИИ-мир and Steam: the first tap goes to the top, a tap at the top refreshes', () => {
  const app = createApp();
  const calls = [];
  app.context.window.scrollTo = options => calls.push(['up', options.top]);
  runInContext(`refreshAi = () => { globalThis.refreshed = 'ai'; }; refreshSteam = () => { globalThis.refreshed = 'steam'; };`, app.context);
  const tap = (hash, scrollY) => {
    app.context.location.hash = hash;
    app.context.window.scrollY = scrollY;
    app.context.refreshed = '';
    const target = { dataset: { action: 'home' }, closest: selector => (selector === '[data-action]' ? target : null), getAttribute: () => null };
    const event = { target, preventDefault() { this.prevented = true; } };
    (app.documentListeners.get('click') || []).forEach(listener => listener(event));
    return event;
  };
  for (const [hash, name] of [['#/ai', 'ai'], ['#/steam', 'steam']]) {
    calls.length = 0;
    assert.ok(tap(hash, 600).prevented);
    assert.deepEqual(calls, [['up', 0]]);
    assert.equal(app.context.refreshed, '');
    tap(hash, 0);
    assert.equal(app.context.refreshed, name);
  }
});

test('the agent orb: what the agent does now, from the feed or Steam, and a check at the end', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'nika', name: 'Ника' }; remote = { projects: [], userMap: new Map() }; ai.workspaces = [{ id: 'w1', name: 'Мини-игра' }];`, app.context);
  app.navigate('#/feed');
  const shown = () => runInContext('(() => { const { run, active } = agentRunShown(); return run ? { label: agentStepLabel(run), status: run.status, active } : null; })()', app.context);
  app.context.payload = { workspaceId: 'w1', task: { id: 't1', handle: 'nika', status: 'running' }, events: [{ kind: 'tool', id: 'a', tool: 'write', path: 'src/game.js' }] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.deepEqual({ ...shown() }, { label: 'Создаёт game.js', status: 'running', active: 1 });
  app.context.payload = { workspaceId: 'w1', task: { id: 't1', handle: 'nika', status: 'running' }, events: [{ kind: 'tool', id: 'b', tool: 'edit', path: 'index.html' }] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(shown().label, 'Изменяет index.html');
  app.context.payload = { workspaceId: 'w1', task: { id: 't1', handle: 'nika', status: 'running' }, events: [{ kind: 'tool', id: 'c', tool: 'bash', command: 'npm test' }] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(shown().label, 'Запускает команду');
  app.context.payload = { workspaceId: 'w1', task: { id: 't1', handle: 'nika', status: 'done' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.deepEqual({ ...shown() }, { label: 'Готово — открыть', status: 'done', active: 0 });
  // In that project's chat the orb is not needed.
  app.navigate('#/ai/w/w1');
  assert.equal(shown(), null);
  app.navigate('#/steam');
  assert.equal(shown(), null, 'opening the project is having seen it: the check does not come back');
  // Someone else's task in a shared project does not light my orb.
  app.context.payload = { workspaceId: 'w1', task: { id: 't2', handle: 'other', status: 'running' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(shown(), null);
  // A task I stop myself just goes; one the computer interrupted says so, not «Думает».
  app.context.payload = { workspaceId: 'w1', task: { id: 't3', handle: 'nika', status: 'running' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  app.context.payload = { workspaceId: 'w1', task: { id: 't3', handle: 'nika', status: 'cancelled' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(shown(), null);
  app.context.payload = { workspaceId: 'w1', task: { id: 't4', handle: 'nika', status: 'running' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  app.context.payload = { workspaceId: 'w1', task: { id: 't4', handle: 'nika', status: 'interrupted' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(shown().label, 'Прервано — открыть');
  runInContext(`agentRuns.clear()`, app.context);
  // The end of a task the page did not hear (the phone slept) comes from the projects list.
  app.context.payload = { workspaceId: 'w1', task: { id: 't5', handle: 'nika', status: 'running' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  runInContext(`reconcileAgentRuns([{ id: 'w1', lastTask: { id: 't5', handle: 'nika', status: 'done' } }], Date.now() + 1)`, app.context);
  assert.equal(shown().label, 'Готово — открыть');
  // A newer task in the folder: the old one ended unheard and goes; the new one is the orb now.
  app.context.payload = { workspaceId: 'w1', task: { id: 't6', handle: 'nika', status: 'running' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  runInContext(`agentRuns.delete('t5'); ai.workspaces = [{ id: 'w1', name: 'Мини-игра', lastTask: { id: 't7', handle: 'nika', status: 'running' } }]; seedAgentRuns(Date.now() + 1)`, app.context);
  assert.equal(runInContext(`agentRuns.has('t6')`, app.context), false);
  assert.equal(shown().status, 'running');
  assert.equal(runInContext(`agentRunShown().run.id`, app.context), 't7');
});

test('ИИ-мир choices: the account\'s mode, model and level come back, a new project starts as the last one went', () => {
  const app = createApp();
  runInContext(`applyAiPrefs({ mode: 'full', engine: { w1: 'claude' }, model: { 'w1|claude': 'opus', '*|claude': 'opus' }, effort: { '*|claude': 'medium' } })`, app.context);
  assert.equal(runInContext('ai.mode', app.context), 'full');
  assert.equal(runInContext('ai.engine.w1', app.context), 'claude');
  assert.equal(runInContext(`prefOf(ai.model, 'w2|claude', 'claude')`, app.context), 'opus', 'a project without its own choice takes the last one for the engine');
  assert.equal(runInContext(`prefOf(ai.effort, 'w2|claude', 'claude')`, app.context), 'medium');
  runInContext(`rememberChoice('effort', 'w2|claude', 'claude', 'high')`, app.context);
  assert.equal(runInContext(`prefOf(ai.effort, 'w9|claude', 'claude')`, app.context), 'high');
  assert.equal(runInContext(`prefOf(ai.model, 'w2|codex', 'codex')`, app.context), undefined);
  runInContext(`resetAccountState()`, app.context);
  assert.equal(runInContext('ai.mode', app.context), 'edit', 'another account starts from its own choices');
});

test('the Files tab shows what the agent made: the list is asked again on opening and after a task', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'nika', name: 'Ника' }; remote = { projects: [], userMap: new Map() };
    ai.trees.set('w1', { entries: [{ path: 'README.md', size: 10 }] });
    ai.details.set('w1', { id: 'w1', tasks: [{ id: 't1', status: 'done', events: [{ kind: 'changes', files: [{ path: 'game/main.js', status: '??' }, { path: 'README.md', status: 'M' }, { path: 'old.txt', status: 'C' }] }] }] });`, app.context);
  const changes = runInContext(`[...lastTaskChanges('w1')]`, app.context);
  assert.deepEqual(JSON.parse(JSON.stringify(changes)), [['game/main.js', '??'], ['README.md', 'M']], 'a file the task put back does not count');
  runInContext(`openChangedFolders('w1')`, app.context);
  assert.ok(runInContext(`ai.expanded.has('w1:game')`, app.context), 'the folder with the new file opens by itself');
  runInContext(`ai.trees.set('w1', { entries: [{ path: 'game', dir: true }, { path: 'game/main.js', size: 5 }, { path: 'README.md', size: 10 }] })`, app.context);
  const html = runInContext(`treeHtml('w1')`, app.context);
  assert.match(html, /main\.js<\/span><i class="tree-dot new"/);
  assert.match(html, /README\.md<\/span><i class="tree-dot "/);
  // A task ends while I am on another page: the cached list goes, the next visit asks again.
  app.navigate('#/feed');
  app.context.payload = { workspaceId: 'w1', task: { id: 't3', handle: 'nika', status: 'done' }, events: [] };
  runInContext('onTaskEvent(payload)', app.context);
  assert.equal(runInContext(`ai.trees.has('w1')`, app.context), false);
});

test('the task field: the clip opens files only from a press that began on it, and the microphone is there on phones', async () => {
  const app = createApp();
  const html = runInContext(`(() => { online = false; return composerHtml({ id: 'w1', role: 'owner', device: { engines: [{ id: 'claude', ok: true }] }, tasks: [] }); })()`, app.context);
  assert.doesNotMatch(html, /file-cover/, 'no invisible input lies over the buttons next to «Отправить»');
  assert.match(html, /data-action="task-attach"/);
  assert.match(html, /<input class="file-hidden" type="file"/);
  assert.match(html, /data-action="dictate"/, 'the microphone shows even where the browser cannot recognise speech');
  const clip = { id: 'clip' };
  runInContext(`pressStart = { element: null, at: 0 }`, app.context);
  app.context.clip = clip;
  assert.equal(runInContext(`pressedHere(clip, { detail: 1 })`, app.context), false, 'a tap that began on «Отправить» and landed here after the field moved');
  runInContext(`pressStart = { element: clip, at: Date.now() }`, app.context);
  assert.equal(runInContext(`pressedHere(clip, { detail: 1 })`, app.context), true);
  assert.equal(runInContext(`pressedHere(clip, { detail: 0 })`, app.context), true, 'Enter or Space on the focused button');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.task-composer \.composer-tools \.mic \{ display: none; \}/);
});

test('the microphone: one recognizer listens through pauses, the text stays in the field, a stuck one is replaced', async () => {
  const app = createApp();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = code => runInContext(code, app.context);
  run(`
    recognizers = []; starts = 0; Event = class { constructor(type) { this.type = type; } };
    SpeechRecognitionApi = class { constructor() { recognizers.push(this); } start() { starts += 1; } stop() { this.onend?.(); } abort() { this.aborted = true; } };
    field = { value: 'Сделай', tagName: 'INPUT', attrs: { placeholder: 'Что сделать?' }, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, dispatchEvent() {}, focus() {} };
    mic = { classList: { add() { this.on = true; }, remove() { this.on = false; } }, closest: () => ({ querySelector: () => field }) };
    say = text => { const rec = recognizers.at(-1); rec.onstart?.(); rec.onresult({ results: [[{ transcript: text }]] }); };
    end = () => recognizers.at(-1).onend();
    toasts = []; toast = text => toasts.push(text);
    toggleDictation(mic);
  `);
  assert.equal(run('starts'), 1);
  assert.match(run('field.attrs.placeholder'), /^Говори/);
  run(`say('игру'); end();`);
  assert.equal(run('field.value'), 'Сделай игру');
  await pause(250);
  assert.equal(run('starts'), 2, 'the browser ended the turn at a pause: the next one starts by itself');
  assert.equal(run('recognizers.length'), 1, 'with the same recognizer, not a new one each time');
  run(`say('про кота'); toggleDictation(mic);`);
  assert.equal(run('field.value'), 'Сделай игру про кота', 'nothing is sent: the text waits in the field');
  assert.equal(run('dictation'), null);
  assert.equal(run('field.attrs.placeholder'), 'Что сделать?');
  await pause(250);
  assert.equal(run('starts'), 2, 'the second tap ends it for good');

  // iPhone got stuck: stop() never ends the turn. The tap still turns the microphone off at once; the next tap
  // waits, and when the stuck recognizer is replaced, a new one listens.
  run(`SpeechRecognitionApi.prototype.stop = function () {}; toggleDictation(mic);`);
  assert.equal(run('starts'), 3);
  run(`toggleDictation(mic);`);
  assert.equal(run('dictation'), null, 'off at once, though the browser said nothing');
  run(`toggleDictation(mic);`);
  assert.equal(run('starts'), 3, 'the next tap waits for the stuck turn');
  await pause(1600);
  assert.equal(run('recognizers.length'), 2);
  assert.equal(run('recognizers[0].aborted'), true, 'the stuck recognizer let go of the microphone');
  assert.equal(run('starts'), 4, 'and the waiting tap listens with a new one');
  run(`SpeechRecognitionApi.prototype.stop = function () { this.onend?.(); }; toggleDictation(mic);`);
  assert.equal(run('dictation'), null);

  // A browser that will not give the microphone ends every turn at once: three in a row, and it says so.
  run(`toggleDictation(mic); end();`);
  await pause(700);
  run(`end();`);
  await pause(700);
  run(`end();`);
  assert.equal(run('dictation'), null);
  assert.match(run('toasts.join()'), /не запустился/);
});

test('the post page editor: a background picture with its layout and veil, and the page wears it', () => {
  const app = createApp();
  runInContext(`postDraft = { theme: { bg: '#101820', font: 'sans' }, blocks: [], links: [] };`, app.context);
  assert.match(runInContext('backdropControlsHtml()', app.context), /data-pe-backdrop="1"/, 'no picture yet: a button to pick one');
  assert.equal(runInContext('backdropHtml(postDraft.theme)', app.context), '');
  runInContext(`postDraft.theme.image = '/uploads/bg.png'; postDraft.theme.imageMode = 'tile';`, app.context);
  const controls = runInContext('backdropControlsHtml()', app.context);
  assert.match(controls, /data-key="imageMode" data-value="tile">Узор/);
  assert.match(controls, /class="on" data-action="pe-theme" data-key="imageMode" data-value="tile"/);
  assert.match(controls, /data-key="image" data-value=""/, 'and a way to take it off');
  const layer = runInContext('backdropHtml(postDraft.theme)', app.context);
  assert.match(layer, /class="page-backdrop tile dim-mid" style="background-image:url\('\/uploads\/bg\.png'\)"/);
  assert.equal(runInContext(`backdropHtml({ image: 'javascript:alert(1)' })`, app.context), '');
});

test('git on the «Изменения» tab: save a version, connect GitHub, a new public repository, push and Pages', () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  run(`online = true; me = { handle: 'nika', name: 'Ника' };
    remote = { projects: [], userMap: new Map(), config: { providers: [{ id: 'github', label: 'GitHub' }] }, account: { github: null } };
    ai.details.set('w1', { id: 'w1', name: 'Космо Ёжик', role: 'owner', device: { allow: 'edit' }, remote: '', pages: '' });`);
  // A folder without Git: the first version turns it on.
  const bare = run(`ai.git.set('w1', { isGit: false }); changesHtml('w1')`);
  assert.match(bare, /«Сохранить версию» включит его/);
  assert.match(bare, /data-action="git-commit" data-id="w1" >/, 'saving is open when there is anything at all');
  assert.match(bare, /href="\/api\/github\/connect\?w=w1">Подключить/, 'GitHub is not connected yet');
  // Connected for sign-in only: asked again for repositories.
  run(`remote.account.github = { login: 'octo', repo: false }; ai.git.set('w1', { isGit: true, branch: 'main', files: [], log: [] });`);
  const login = run(`changesHtml('w1')`);
  assert.match(login, /Подключён только для входа/);
  assert.match(login, /data-action="git-commit" data-id="w1" disabled/, 'nothing to save');
  // With access: a new repository, named from the project, public unless chosen otherwise.
  run(`remote.account.github = { login: 'octo', repo: true }; ai.git.set('w1', { isGit: true, branch: 'main', files: [{ path: 'a.js', status: 'M' }], log: [] });`);
  const fresh = run(`changesHtml('w1')`);
  assert.match(fresh, /name="github-repo-name" value="kosmo-ezhik"/);
  assert.match(fresh, /class="git-chip on" data-action="github-private" data-id="w1" data-private="0"/);
  assert.match(fresh, /data-action="github-create"/);
  assert.equal(run(`repoNameOf('My Game!! 2')`), 'my-game-2');
  // On GitHub: push and pull, and Pages to turn on.
  run(`ai.details.get('w1').remote = 'https://github.com/octo/kosmo-ezhik';`);
  const linked = run(`changesHtml('w1')`);
  assert.match(linked, /data-action="git-push" data-id="w1" >.*Отправить на GitHub/);
  assert.match(linked, /data-action="git-pull"/);
  assert.match(linked, /data-action="github-pages"/);
  assert.doesNotMatch(linked, /github-create/);
  // Pages on, and a post of the project: the address can become the post's web demo.
  run(`ai.details.get('w1').pages = 'https://octo.github.io/kosmo-ezhik/'; remote.projects = [{ id: 'p1', handle: 'nika', workspaceId: 'w1', demo: '' }];`);
  const live = run(`changesHtml('w1')`);
  assert.match(live, /octo\.github\.io\/kosmo-ezhik\//);
  assert.match(live, /data-action="demo-apply" data-id="p1" data-url="https:\/\/octo\.github\.io\/kosmo-ezhik\/"/);
  // Somebody who only looks gets no buttons.
  run(`ai.details.get('w1').role = 'view';`);
  assert.doesNotMatch(run(`changesHtml('w1')`), /git-sync/);
});

test('switching accounts: the device remembers who signed in, the bold nick on the profile opens them, the sign-in card lists them', () => {
  const app = createApp();
  runInContext(`online = true;`, app.context);
  runInContext(`rememberAccount({ handle: 'anya', name: 'Аня', initials: 'А', color: '#aabbcc' }); rememberAccount({ handle: 'borya', name: 'Боря' }); rememberAccount({ handle: 'anya', name: 'Аня К.' });`, app.context);
  const list = runInContext(`rememberedAccounts().map(item => item.handle + ':' + item.name)`, app.context);
  assert.deepEqual(Array.from(list), ['anya:Аня К.', 'borya:Боря'], 'the last one signed in first, each once');
  runInContext(`forgetAccount('borya')`, app.context);
  assert.deepEqual(Array.from(runInContext(`rememberedAccounts().map(item => item.handle)`, app.context)), ['anya']);
  runInContext(`me = null`, app.context);
  assert.match(runInContext(`deviceAccountsHtml()`, app.context), /data-action="account-switch" data-handle="anya"/);
  const row = runInContext(`accountRowHtml({ handle: 'anya', name: 'Аня', signedOut: true })`, app.context);
  assert.match(row, /data-out="1"/);
  assert.match(row, /нужно войти/);
  assert.match(row, /data-action="account-forget"/);
  assert.doesNotMatch(runInContext(`accountRowHtml({ handle: 'anya', name: 'Аня', current: true })`, app.context), /account-switch/);
  runInContext(`me = { handle: 'anya', name: 'Аня' }; remote = { projects: [], userMap: new Map([['anya', me]]), myRatings: {} };`, app.context);
  app.navigate('#/me');
  const top = app.elements.get('#topbar').innerHTML;
  assert.doesNotMatch(top, /top-switch|@anya/, 'the bar no longer repeats the nick');
  assert.match(top, /<span class="top-start"><button class="spark-pill"/, 'sparks sit on the left');
  assert.doesNotMatch(top, /data-action="publish"/, 'publishing stays in the bottom bar, not twice');
  const page = app.elements.get('main').innerHTML;
  assert.match(page, /<h1><button class="name-switch" data-action="accounts"[^>]*>(<[^>]+>)*anya/, 'the bold nick switches accounts');
  assert.doesNotMatch(page, /class="handle"/, 'no second «@nick» line');
  assert.doesNotMatch(page, /Аня/, 'only the nick, not the display name');
  assert.doesNotMatch(page, /href="#\/me\/follows"|href="#\/me\/reviews"/, 'no «Подписки» or «Отзывы» tabs on your own profile');
  assert.match(page, /data-action="profile-menu"/, 'the pencil opens a menu');
  assert.doesNotMatch(page, /steam-apply/, 'the Steam application moved into it');
  runInContext(`openProfileMenu()`, app.context);
  assert.match(app.elements.get('#modal').innerHTML, /data-action="edit-profile"[\s\S]*data-action="application"/);
});

test('the tab bar hides only for a real keyboard, not for a collapsing browser bar or a zoom', () => {
  const app = createApp();
  const seen = { kb: '', keyboard: null };
  Object.assign(app.context, { innerHeight: 812 });
  app.context.window.visualViewport = { height: 600, offsetTop: 0, scale: 1 };
  app.context.document.documentElement = { style: { setProperty: (name, value) => { seen.kb = value; } } };
  app.context.document.body.classList = { toggle: (name, on) => { if (name === 'keyboard') seen.keyboard = on; } };
  const sync = () => runInContext('syncKeyboard()', app.context);
  app.context.document.activeElement = null;
  sync();
  assert.deepEqual(seen, { kb: '0px', keyboard: false }, 'a shorter screen without a focused field is the browser bar');
  app.context.document.activeElement = { tagName: 'INPUT', type: 'text', closest: () => null };
  sync();
  assert.deepEqual(seen, { kb: '212px', keyboard: true });
  app.context.window.visualViewport.scale = 2;
  sync();
  assert.equal(seen.keyboard, false, 'pinch zoom is not a keyboard');
  app.context.window.visualViewport.scale = 1;
  app.context.document.activeElement = { tagName: 'INPUT', type: 'checkbox', closest: () => null };
  sync();
  assert.equal(seen.keyboard, false, 'a checkbox does not open a keyboard');
  app.context.window.visualViewport.height = 760;
  app.context.document.activeElement = { tagName: 'TEXTAREA', closest: () => null };
  sync();
  assert.equal(seen.keyboard, false, 'a small change is a toolbar, not a keyboard');
});

test('the feed sound switch: a drawn icon that can be tapped, remembered, muted only while the browser blocks sound', async () => {
  const app = createApp();
  const feedVideo = () => runInContext(`rawMediaHtml({ type: 'video', url: '/uploads/v-1.mp4' }, 'Видео', 'feed')`, app.context);
  assert.match(feedVideo(), /class="sound-btn"[^>]*aria-pressed="false"[^>]*><svg/);
  assert.doesNotMatch(feedVideo(), /🔇|🔊/);

  runInContext('setFeedSound(true)', app.context);
  assert.match(feedVideo(), /aria-pressed="true"/);
  assert.equal(runInContext('storage.getItem(SOUND_KEY)', app.context), '1');

  // A browser that allows sound only after a tap: the video still plays, muted, until the first tap anywhere.
  app.context.video = {
    muted: false, plays: 0,
    play() { this.plays += 1; return this.muted ? Promise.resolve() : Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })); }
  };
  runInContext('playFeedVideo(video)', app.context);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(app.context.video.muted, true);
  assert.equal(app.context.video.plays, 2);
  assert.match(feedVideo(), /aria-pressed="false"/);
  app.dispatch('click', { closest: () => null });
  assert.equal(runInContext('soundOn()', app.context), true);

  // The see-through scrim under the top bar must not catch taps: `#topbar > *` turns them back on for its children.
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /#topbar > \* \{ pointer-events: auto; \}/);
  assert.match(css.match(/#topbar > \.mode-scrim \{[^}]*\}/)?.[0] || '', /pointer-events: none/);
});

test('feed taps: one opens the post, two support it, three switch the sound without a like', async () => {
  const app = createApp();
  const votes = [];
  const opened = [];
  app.context.toggleProjectFlag = (action, id) => { votes.push([action, id]); };
  app.context.navigateToProject = id => { opened.push(id); };
  runInContext('toggleProjectFlag = globalThis.toggleProjectFlag; navigateToProject = globalThis.navigateToProject;', app.context);
  const media = { dataset: { action: 'media', id: 'p1' }, closest(selector) { return selector === '[data-action]' || selector === '.card-media' ? this : null; }, querySelector: () => null, insertAdjacentHTML() {} };
  const tap = () => app.dispatch('click', media);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  tap(); tap(); tap();
  await wait(400);
  assert.deepEqual(votes, [], 'a triple tap leaves no like');
  assert.deepEqual(opened, [], 'and does not open the post');
  assert.equal(runInContext('soundOn()', app.context), true, 'the sound is on');

  await wait(400);
  tap(); tap();
  await wait(400);
  assert.deepEqual(votes, [['vote', 'p1']]);
  assert.deepEqual(opened, []);

  tap();
  await wait(400);
  assert.deepEqual(opened, ['p1']);
});


test('dotop’s own ads come once in twenty posts, in turn, whatever the paid ads; paid ads keep their five', () => {
  const app = createApp();
  const result = JSON.parse(runInContext(`(() => {
    const entries = Array.from({ length: 62 }, (_, index) => ({ id: 'p' + index }));
    const paid = [{ id: 'a1', projectId: 'x1' }, { id: 'a2', projectId: 'x2' }];
    const where = list => list.map((entry, index) => entry.ad ? entry.ad + '@' + list.slice(0, index).filter(item => !item.ad).length : '').filter(Boolean);
    const state = { since: 0, next: 0 };
    const first = placeAds(entries.slice(0, 15), [], state, ['plus', 'house-ai', 'house-steam']);
    const rest = placeAds(entries.slice(15, 45), [], state, ['plus', 'house-ai', 'house-steam']);
    return JSON.stringify({
      mixed: where(placeAds(entries, paid, { since: 0, next: 0 }, ['plus', 'house-ai', 'house-steam'])),
      houseOnly: where(placeAds(entries, [], { since: 0, next: 0 }, ['plus', 'house-ai', 'house-steam'])),
      grown: where([...first, ...rest]),
      paidOnly: where(placeAds(entries.slice(0, 20), paid, { since: 0, next: 0 }))
    });
  })()`, app.context));
  // «name@n» — the card goes in after n posts.
  assert.deepEqual(result.houseOnly, ['plus@20', 'house-ai@40', 'house-steam@60']);
  assert.deepEqual(result.grown, ['plus@20', 'house-ai@40'], 'the count carries over when the feed grows');
  assert.deepEqual(result.mixed, ['a1@5', 'a2@10', 'a1@15', 'plus@20', 'a2@21', 'a1@26', 'a2@31', 'a1@36', 'house-ai@40', 'a2@41', 'a1@46', 'a2@51', 'a1@56', 'house-steam@60', 'a2@61']);
  assert.deepEqual(result.paidOnly, ['a1@5', 'a2@10', 'a1@15', 'a2@20']);
});

test('the open post signs its actions and colours the ones taken: support on, then off again', () => {
  const app = createApp();
  const html = () => runInContext(`postActionsHtml(demoProjects.find(project => project.handle !== 'me'))`, app.context);
  assert.match(html(), /class="pact vote "[^>]*aria-pressed="false"[^>]*>.*<span>Нравится<\/span>/);
  for (const label of ['Нравится', 'Поделиться', 'Ещё']) assert.match(html(), new RegExp(`<span>${label}</span>`));
  runInContext(`state.votes = [demoProjects.find(project => project.handle !== 'me').id]`, app.context);
  assert.match(html(), /class="pact vote on"[^>]*aria-pressed="true"[^>]*>.*<span>Нравится<\/span>/);
  runInContext('state.votes = []', app.context);
  assert.match(html(), /class="pact vote "[^>]*aria-pressed="false"/);
});

test('a refused pairing code is shown once, not asked again by every render (the connect page froze)', async () => {
  const app = createApp();
  app.context.pairCalls = 0;
  runInContext(`online = true; me = { handle: 'pc1', name: 'Пк' };
    apiCall = async (method, path) => { if (path === '/api/devices/pair-code') { globalThis.pairCalls += 1; throw new Error('Без Плюса можно подключить 2 компьютера. С Плюсом — до 6.'); } return {}; };`, app.context);
  app.navigate('#/ai/connect');
  for (let tick = 0; tick < 20; tick += 1) await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(app.context.pairCalls, 1, 'one request, however many renders follow');
  const page = app.elements.get('main').innerHTML;
  assert.match(page, /pair-code failed/);
  assert.match(page, /Без Плюса можно подключить 2 компьютера/);
  assert.match(page, /Попробовать снова/);
  // The button asks again at once; a render on its own waits out the pause.
  app.dispatch('click', { closest: selector => (selector === '[data-action]' ? { dataset: { action: 'new-code' } } : null) });
  for (let tick = 0; tick < 20; tick += 1) await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(app.context.pairCalls, 2);
});

test('own API keys on the connect page: an add button, then only the end of a saved key', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'k1', name: 'Ключ' }; ai.pair = { code: 'ABCD-EFGH', expiresAt: Date.now() + 600000 };
    remote = { cloud: { available: true, claude: true, gpt: true, region: 'ok', usedUsd: 0, limitUsd: 0, requests: 0, plus: false, needsPay: true, balanceUsd: 0, includedUsd: 6, prices: [], own: { claude: { hint: 'abcd', at: Date.now(), readable: true }, gpt: null }, ownRequests: 3, ownUsd: 0.42 } };`, app.context);
  app.navigate('#/ai/connect');
  const page = app.elements.get('main').innerHTML;
  assert.match(page, /Свои ключи и модели/);
  assert.match(page, /class="own-keys-add">/, 'the closed block says «Добавить» where the eye finds it');
  assert.match(page, /ключ …abcd/);
  assert.match(page, /data-action="own-key-remove" data-provider="claude"/);
  assert.match(page, /data-action="own-key-add" data-provider="gpt"/);
  assert.match(page, /3 обращений к модели, около \$0\.42/);
  assert.equal(runInContext(`cloudFor('claude')`, app.context), true, 'the own key opens Claude without Plus');
  assert.equal(runInContext(`cloudFor('gpt')`, app.context), false, 'GPT still needs Plus or a key');
  app.dispatch('click', { closest: selector => (selector === '[data-action]' ? { dataset: { action: 'own-key-add', provider: 'gpt' } } : null) });
  assert.match(app.elements.get('main').innerHTML, /<input name="key-gpt" type="password"/);
  assert.match(app.elements.get('main').innerHTML, /Ключ другого сервиса[\s\S]*name="base-gpt"[\s\S]*name="model-gpt"/, 'another service: its address and model');
});


test('a device and no project yet: home says the device is there and offers a project first', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'dev2', name: 'Дев' }; remote = { projects: [] };
    ai.workspaces = [{ id: 'w1', name: 'old', role: 'owner', present: false, device: { id: 'd1', name: 'Mac', online: false, lastSeen: Date.now() - 3600000, platform: 'darwin arm64', engines: [] }, taskCount: 0 }];`, app.context);
  app.navigate('#/ai');
  const hub = app.elements.get('main').innerHTML;
  assert.doesNotMatch(hub, /class="ai-hero"/, 'no pitch to connect what is connected');
  assert.match(hub, /<span class="done"><b>[^]*?<\/b>Устройство подключено<\/span>/);
  assert.ok(hub.indexOf('data-action="guide"') < hub.indexOf('Подключить ещё'), '«Новый проект» before «Подключить ещё»');
  assert.match(hub, /<a class="device-row " href="#\/ai\/connect\/pc">/, 'an offline device is still listed, its mark grey');
});

test('home shows my devices as links, «Подключить» lists them to unlink, «Доступ» keeps the project’s own actions; my profile has no «+ Проект» next to editing', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'dev1', name: 'Дев' }; remote = { projects: [] };
    ai.workspaces = [
      { id: 'w1', name: 'game', role: 'owner', present: true, device: { id: 'd1', name: 'Mac', online: true, platform: 'darwin arm64', engines: [] }, taskCount: 0 },
      { id: 'w2', name: 'site', role: 'owner', present: true, device: { id: 'd1', name: 'Mac', online: true, platform: 'darwin arm64', engines: [] }, taskCount: 0 },
      { id: 'w3', name: 'shared', role: 'run', present: true, ownerHandle: 'x', device: { id: 'd9', name: 'PC', online: false, engines: [] }, taskCount: 0 }
    ];`, app.context);
  app.navigate('#/ai');
  const hub = app.elements.get('main').innerHTML;
  assert.match(hub, /Мои устройства/);
  assert.equal((hub.match(/<a class="device-row online" href="#\/ai\/connect\/pc">/g) || []).length, 1, 'one row per computer, however many projects');
  assert.match(hub, /game, site/);
  assert.doesNotMatch(hub, /revoke-device/, 'home only shows the devices: they are unlinked on «Подключить»');
  assert.doesNotMatch(hub, /class="section-actions">[^]*?href="#\/ai\/connect"[^]*?<\/span>/, 'the dock already has «Подключить»');
  assert.doesNotMatch(hub, /class="ai-hero"/);

  runInContext(`ai.pair = { code: 'ABCD-EFGH', expiresAt: Date.now() + 600000 }`, app.context);
  app.navigate('#/ai/connect/pc');
  const connect = app.elements.get('main').innerHTML;
  assert.ok(connect.indexOf('Мои устройства') < connect.indexOf('way-grid'), 'my devices come first, the ways to add one after');
  assert.match(connect, /Подключить ещё/);
  assert.equal((connect.match(/data-action="revoke-device" data-id="d1"/g) || []).length, 1);
  assert.match(connect, /href="#\/ai\/w\/w1"[^>]*>[^]*?game<\/a><a class="link-pill" href="#\/ai\/w\/w2"/, 'each device leads to its projects');
  assert.doesNotMatch(connect, /data-id="d9"/, 'someone else’s computer is not mine to unlink');

  const access = runInContext(`accessHtml({ id: 'w1', name: 'game', role: 'owner', shares: [], device: { id: 'd1', name: 'Mac', platform: 'darwin arm64', allow: 'edit', online: true } })`, app.context);
  assert.match(access, /Mac · arm64/, 'the platform as people say it');
  assert.match(access, /data-action="remove-workspace" data-id="w1"/);
  assert.doesNotMatch(access, /phone-zip/, 'a ZIP only for a project on this phone');
  assert.equal(runInContext(`platformName({ platform: 'dotop-cloud' })`, app.context), 'облачный ПК');
  assert.equal(runInContext(`platformName({ platform: 'win32 x64' })`, app.context), 'Windows · x64');
  assert.match(hub, /class="ws-card" href="#\/ai\/w\/w1" data-device-menu="w1"/, 'right click or a long press on my project opens the computer menu');
  assert.doesNotMatch(hub, /href="#\/ai\/w\/w3" data-device-menu/);

  const head = runInContext(`workspaceHeadInner({ id: 'w1', name: 'game', role: 'owner', device: { id: 'd1', name: 'Mac', online: true } })`, app.context);
  assert.match(head, /data-action="device-menu" data-id="w1"/);
  assert.doesNotMatch(runInContext(`workspaceHeadInner({ id: 'w3', name: 'shared', role: 'run', ownerHandle: 'x', device: { id: 'd9', name: 'PC' } })`, app.context), /device-menu/);

  const own = createApp();
  own.navigate('#/me');
  const actions = /<div class="profile-actions[^"]*">([\s\S]*?)<\/div>/.exec(own.elements.get('main').innerHTML)?.[1] || '';
  assert.match(actions, /steam-apply/);
  assert.doesNotMatch(actions, /data-action="publish"/);
});

test('«Подключить» has no balance (it is in «Расходы»), only a line when the cloud is closed to the region', () => {
  const app = createApp();
  const note = cloud => {
    runInContext(`online = true; me = { handle: 'b1', name: 'Баланс' }; remote = { config: { payments: 'test' }, cloud: ${JSON.stringify(cloud)} }; ai.pair = { code: 'ABCD-EFGH', expiresAt: Date.now() + 600000 };`, app.context);
    app.navigate('#/ai/connect/pc');
    runInContext('render()', app.context);
    return app.elements.get('main').innerHTML;
  };
  const base = { available: true, claude: true, gpt: false, region: 'ok', usedUsd: 0, limitUsd: 0, requests: 0, plus: false, includedUsd: 6, paidUsd: 0, prices: [], own: {}, needsPay: false, balanceUsd: 0.6 };
  const open = note(base);
  assert.doesNotMatch(open, /cloud-topup|\$0\.60/, 'no balance or top-up on the connect page');
  assert.match(open, /Свои ключи и модели/);
  assert.match(note({ ...base, region: 'blocked' }), /Модели через dotop недоступны в твоём регионе[^]*href="#\/help\/ai-engines"/);
});


test('the end of Plus is shown with the hour when it is near, so a trial day says when it ends', () => {
  const app = createApp();
  assert.match(runInContext('plusEndText(Date.now() + 5 * 3600 * 1000)', app.context), /, \d{2}:\d{2}$/);
  assert.doesNotMatch(runInContext('plusEndText(Date.now() + 20 * 864e5)', app.context), /:\d{2}/);
});

test('support on a post: one row with «Поддержать» that opens the gift panel, a quiet start for the author, nothing offline', () => {
  const app = createApp();
  const html = (handle, funding, sparks = 40) => {
    runInContext(`online = true; me = { handle: 'fan', name: 'Фан' }; remote = { config: {}, account: { sparks: ${sparks} }, me: { handle: 'fan' } };`, app.context);
    return runInContext(`supportSectionHtml(${JSON.stringify({ id: 'p1', title: 'Ровер', handle, funding })})`, app.context);
  };
  const funding = { goal: 1000, raised: 250, people: 3, text: 'Звук для второй главы', link: 'https://boosty.to/rover', investors: true, supporters: [{ handle: 'a', name: 'Аня', amount: 200 }], recent: [{ handle: 'a', name: 'Аня', gift: 'flame', amount: 100, text: 'Жду!', at: 1 }] };
  const visitor = html('author', funding);
  assert.match(visitor, /<b>Сбор на проект<\/b><small><span class="support-sum">250 из 1\s000 искр<\/span> · 3 человека<\/small>/, 'how much was raised and how many helped');
  assert.match(visitor, /role="progressbar"[^>]*aria-valuenow="25"/, 'the bar for everyone');
  const rewarded = html('author', { ...funding, rewards: [{ id: 'r1', title: 'Имя в титрах', sparks: 50, kind: 'digital', limit: 0, taken: 2 }] });
  assert.match(rewarded, /3 человека · 1 награда/, 'rewards are named on the row');
  assert.match(visitor, /<button class="support-open" data-action="support-open" data-id="p1">/, 'one button, straight to the gift panel');
  assert.doesNotMatch(visitor, /<details|data-action="gift"|gift-grid/, 'no fold and no gift buttons on the post itself');
  assert.match(visitor, /data-action="supporters" data-id="p1"/, 'faces of who helped');
  assert.doesNotMatch(visitor, /invest|Инвестиции/, 'financing has a card of its own, not a button among the gifts');
  assert.equal(runInContext('defaultGiftId()', app.context), 'bug', 'the panel opens on a gift the balance covers');
  const card = runInContext(`fundingContactHtml(${JSON.stringify({ id: 'p1', title: 'Ровер', handle: 'author', funding })})`, app.context);
  assert.match(card, /<section class="post-section deal-card">/);
  assert.match(card, /data-action="funding-request" data-id="p1"[^>]*>.*Написать/);
  assert.equal(runInContext(`fundingContactHtml(${JSON.stringify({ id: 'p1', title: 'Ровер', handle: 'fan', funding })})`, app.context), '', 'not on your own post');
  assert.equal(runInContext(`fundingContactHtml(${JSON.stringify({ id: 'p1', title: 'Ровер', handle: 'author', funding: { ...funding, investors: false } })})`, app.context), '', 'only when the author looks for money');
  const author = html('fan', funding);
  assert.doesNotMatch(author, /support-open/, 'no support for yourself');
  assert.match(author, /data-action="funding-edit"/);
  assert.match(html('author', { goal: 500, raised: 0, people: 0 }), /<small><span class="support-sum">0 из 500 искр<\/span><\/small>/, 'nobody yet: the goal');
  assert.doesNotMatch(html('author', { link: 'https://boosty.to/x', raised: 0, people: 0 }), /<small>/, 'no goal, nobody: just the title');
  assert.match(author, /<span class="support-sum">250 из 1\s000 искр<\/span>/, 'the author still sees the sum');
  const empty = html('fan', { goal: 0, raised: 0, people: 0 });
  assert.match(empty, /data-support="p1".*Включить сбор/s, 'the author has a quiet way to turn it on, redrawn once saved');
  assert.equal(html('author', { goal: 0, raised: 0, people: 0 }), '', 'a visitor sees nothing until the author turns support on');
  assert.equal(html('author', { ...funding, on: false }), '', 'turned off: the whole block goes, whatever was raised');
  assert.match(html('author', { on: true, raised: 0, people: 0 }), /support-open/, 'turned on without a goal: just the button');
  runInContext('online = false;', app.context);
  assert.equal(runInContext(`supportSectionHtml(${JSON.stringify({ id: 'p1', handle: 'author', funding })})`, app.context), '');
});

test('the AI sorting in the comments is the author\'s: a button in the heading, tags as filters, bare reactions put aside', () => {
  const app = createApp();
  const say = (id, text, ai, more = {}) => ({ id, userId: 'u2', handle: 'fan', name: 'Фан', text, createdAt: 1, likes: 0, ...(ai ? { ai: { tags: [], noise: '', priority: '', summary: '', ...ai } } : {}), ...more });
  const post = (comments, handle = 'author') => ({ id: 'p1', title: 'Ровер', handle, comments });
  const draw = (project, who) => {
    runInContext(`online = true; me = { handle: '${who}', name: 'Я' }; remote = { config: {}, account: { sparks: 0 }, me: { handle: '${who}' } };`, app.context);
    return { head: runInContext(`aiSlotHtml(${JSON.stringify(project)})`, app.context), list: runInContext(`commentsInner(${JSON.stringify(project)})`, app.context) };
  };
  const raw = post([say('c1', 'Замирает после прыжка'), say('c2', '🔥🔥')]);
  const before = draw(raw, 'author');
  assert.match(before.head, /data-action="comment-triage" data-id="p1"[^>]*>.*Разобрать/);
  assert.doesNotMatch(before.list, /comment-kinds|О чём пишут|digest/, 'no filters yet, and no «О чём пишут»');
  assert.doesNotMatch(draw(raw, 'fan').head, /button/, 'players have no such button');
  assert.doesNotMatch(draw(post([]), 'author').head, /button/, 'nothing to sort');
  assert.doesNotMatch(draw(post([say('c1', 'Спасибо', null, { handle: 'author', byAuthor: true })]), 'author').head, /button/, 'one\'s own words are not feedback');

  const sorted = post([say('c1', 'Замирает после прыжка', { tags: ['bug'], priority: 'high' }), say('c2', '🔥🔥', { noise: 'reaction' }), say('c3', 'Добавь геймпад', { tags: ['idea'] })]);
  const after = draw(sorted, 'author');
  assert.match(after.head, /data-action="triage-sheet"/, 'all sorted: the button opens the model and «Разобрать заново»');
  assert.match(after.list, /data-kind="ai:all">Все <b>2<\/b>/);
  assert.match(after.list, /data-kind="ai:bug">Баги <b>1<\/b>/, 'a bug nobody marked as one');
  assert.match(after.list, /data-kind="ai:noise">Скрыто <b>1<\/b>/);
  assert.match(after.list, /Замирает после прыжка/);
  assert.doesNotMatch(after.list, /🔥🔥/, 'a bare reaction is out of the way');
  assert.match(after.list, /kind-high/, 'what matters most is marked');
  runInContext("commentPick = { id: 'p1', key: 'ai:noise' };", app.context);
  const noise = draw(sorted, 'author').list;
  assert.match(noise, /🔥🔥/);
  assert.doesNotMatch(noise, /Замирает после прыжка/);
  const fresh = draw(post([...sorted.comments, say('c4', 'А на телефон будет?')]), 'author');
  assert.match(fresh.head, /data-action="comment-triage"[^>]*>.*Новые: 1/);
  assert.match(fresh.list, /class="on"[^>]*data-kind="ai:noise"/, 'the picked filter stays');
});

test('a task «в обновления поста» says what happened after it finished', () => {
  const app = createApp();
  const say = task => runInContext(`autoPublishHtml(${JSON.stringify(task)}, { id: 'p1', title: 'Ровер' })`, app.context);
  assert.match(say({ autoPublish: true, status: 'running' }), /станет обновлением «Ровер»/);
  assert.match(say({ autoPublish: true, status: 'done', publishedUpdate: 'u-1' }), /Опубликовано обновлением/);
  assert.match(say({ autoPublish: true, status: 'done', publishedUpdate: 'nothing' }), /Изменений нет/);
  assert.equal(say({ status: 'done' }), '', 'a plain task says nothing');
  assert.equal(runInContext("agentAtLeast('0.5.9', '0.6.0')", app.context), false);
  assert.equal(runInContext("agentAtLeast('0.10.0', '0.6.0')", app.context), true);
});

test('a computer that just left says so in words, and an old agent is noticed', () => {
  const app = createApp();
  runInContext("online = true; me = { handle: 'm' }; remote = { config: { agent: '0.6.0' } };", app.context);
  assert.equal(runInContext('lastSeenText({ online: false, lastSeen: Date.now() })', app.context), 'только что вышел из сети');
  assert.match(runInContext('lastSeenText({ online: false, lastSeen: Date.now() - 3 * 3600 * 1000 })', app.context), /^не в сети · был /);
  assert.equal(runInContext("agentOutdated({ version: '0.4.0' })", app.context), true);
  assert.equal(runInContext("agentOutdated({ version: '0.6.0' })", app.context), false);
  assert.equal(runInContext("agentOutdated({ version: '' })", app.context), false, 'no version, no claim');
});

test('the engine button: a cloud task carries its model and level, an old agent is told, money reads short', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { config: { agent: '0.7.0' }, cloud: { models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5', input: 4.8, output: 24 }, { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', input: 0.12, output: 0.6 }], usage: [{ usd: 0.4, ownUsd: 0.02 }] } }; ai.model = { w1: 'claude-haiku-5-5' }; ai.effort = { w1: 'xhigh' };`, app.context);
  const engines = JSON.stringify([{ id: 'codex', label: 'Codex', ok: true }, { id: 'cloud', label: 'Облако dotop · Claude', ok: true }]);
  const fresh = runInContext(`enginePickerHtml({ id: 'w1', device: { version: '0.7.0' } }, ${engines}, 'cloud')`, app.context);
  assert.match(fresh, /name="task-model" value="claude-haiku-5-5"/);
  assert.match(fresh, /name="task-effort" value="xhigh"/);
  assert.match(fresh, /class="engine-chip cloud"[^>]*>.*Облако · Claude/, 'the first button says where the task runs');
  assert.match(fresh, /class="tune-chip[^"]*"[^>]*aria-label="Модель и рассуждения: Haiku 5\.5, очень высокое"><b>Haiku 5\.5<\/b>/, 'the second one holds the model and the level');
  assert.equal((fresh.match(/<i class="lit"><\/i>/g) || []).length, 4, 'four of five bars lit for «очень высокое»');
  assert.match(fresh, /data-action="cloud-usage"[^>]*>.*\$0\.42/, 'the month on our key and own keys together');
  const old = runInContext(`enginePickerHtml({ id: 'w1', device: { version: '0.6.0' } }, ${engines}, 'cloud')`, app.context);
  assert.doesNotMatch(old, /task-model|task-effort|tune-chip/, 'an agent before 0.7.0 cannot pass a model on');
  const local = runInContext(`enginePickerHtml({ id: 'w1', device: { version: '0.7.0' } }, ${engines}, 'codex')`, app.context);
  assert.match(local, /name="task-engine" value="codex"/);
  assert.doesNotMatch(local, /task-model|cloud-usage|tune-chip/);
  assert.equal(runInContext('moneyText(0.004)', app.context), '<$0.01');
  assert.equal(runInContext('tokensText(1234567)', app.context), '1,2 млн');
});

test('the model and reasoning panel sits by the task field: models of the engine and a slider of its levels', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { config: { agent: '0.7.0' }, cloud: { models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5', input: 6, output: 30 }, { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', input: 3.6, output: 18 }], prices: [{ name: 'gpt-5.5-codex', input: 2.4, output: 12 }] } }; ai.effort = { w1: 'max' };`, app.context);
  const detail = "{ id: 'w1', device: { version: '0.7.0' } }";
  assert.equal(runInContext(`tunePopHtml(${detail}, 'cloud')`, app.context), '', 'closed until the second button is pressed');
  runInContext("ai.tuneOpen = 'w1'", app.context);
  const claude = runInContext(`tunePopHtml(${detail}, 'cloud')`, app.context);
  assert.match(claude, /class="tune-range" type="range" name="tune-effort"[^>]*max="4"[^>]*value="4"/, 'five levels, «Максимум» chosen');
  assert.match(claude, /aria-checked="true" class="tune-model on"[^>]*data-model="claude-opus-5-5"/, 'the first model when none was picked');
  assert.match(claude, /Sonnet 5\.5/);
  const gpt = runInContext(`tunePopHtml(${detail}, 'cloud-gpt')`, app.context);
  assert.match(gpt, /max="2"[^>]*value="2"/, 'GPT has three levels; «Максимум» reads as its highest');
  assert.match(gpt, /gpt-5\.5-codex/);
  assert.doesNotMatch(gpt, /data-model=/, 'no Claude models for GPT');
  assert.equal(runInContext(`cloudChoiceOf(${detail}, 'cloud-gpt').effort`, app.context), 'high', 'and the task asks GPT for «high»');
  assert.equal(runInContext(`tunePopHtml(${detail}, 'codex')`, app.context), '', 'nothing to tune on the computer');
});

test('Claude Code and Codex on the computer: the second button picks their model and reasoning', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { config: { agent: '0.9.0' } };`, app.context);
  const claude = { id: 'claude', label: 'Claude Code', ok: true, models: [{ id: 'fable', name: 'Fable', note: 'самая сильная' }, { id: 'opus', name: 'Opus', note: 'сильная' }], model: '', effort: 'medium', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] };
  const codex = { id: 'codex', label: 'Codex', ok: true, models: [{ id: 'gpt-sol', name: 'GPT Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { id: 'gpt-terra', name: 'GPT Terra', efforts: ['low', 'medium', 'high'] }], model: 'gpt-sol', effort: 'low', efforts: ['low', 'medium', 'high'] };
  const detail = JSON.stringify({ id: 'w1', device: { version: '0.9.0', name: 'Мак', engines: [claude, codex] } });
  runInContext(`ai.details.set('w1', ${detail})`, app.context);
  const plain = runInContext(`enginePickerHtml(${detail}, ${JSON.stringify([claude, codex])}, 'claude')`, app.context);
  assert.match(plain, /class="tune-chip[^"]*"[^>]*aria-label="Модель и рассуждения: Claude Code, среднее"><b>Claude Code<\/b>/, 'nothing chosen: as the program has it');
  assert.doesNotMatch(plain, /name="task-model"/, 'no model asked for');
  assert.match(plain, /name="task-effort" value="medium"/, 'the level the program runs, shown and sent');
  runInContext(`ai.model = { ...(ai.model || {}), [tuneKey('w1', 'claude')]: 'opus' }; setTuneEffort('w1', 'claude', 'max')`, app.context);
  const chosen = runInContext(`enginePickerHtml(${detail}, ${JSON.stringify([claude, codex])}, 'claude')`, app.context);
  assert.match(chosen, /name="task-model" value="opus"/);
  assert.match(chosen, /name="task-effort" value="max"/);
  assert.equal(runInContext(`ai.model.w1`, app.context), undefined, 'the cloud choice of the folder stays apart');
  runInContext("ai.tuneOpen = 'w1'", app.context);
  const pop = runInContext(`tunePopHtml(${detail}, 'claude')`, app.context);
  assert.match(pop, /class="tune-models list"/);
  assert.match(pop, /data-engine="claude" data-model="">.*Как в Claude Code/);
  assert.match(pop, /aria-checked="true" class="tune-model on"[^>]*data-model="opus"/);
  assert.match(pop, /на компьютере «Мак»/);
  assert.doesNotMatch(pop, /<em>\$/, 'no prices: it is the person\'s own subscription');
  // Codex: the levels follow the model; a level the model lacks becomes its strongest one below.
  runInContext(`setTuneEffort('w1', 'codex', 'max')`, app.context);
  assert.equal(runInContext(`localChoiceOf(${detail}, 'codex').effort`, app.context), 'max', 'GPT Sol (as in config.toml) has «max»');
  runInContext(`ai.model[tuneKey('w1', 'codex')] = 'gpt-terra'`, app.context);
  const terra = runInContext(`localChoiceOf(${detail}, 'codex')`, app.context);
  assert.deepEqual([...terra.levels], ['low', 'medium', 'high']);
  assert.equal(terra.effort, 'high');
  assert.match(runInContext(`tunePopHtml(${detail}, 'codex')`, app.context), /max="2"[^>]*value="2"/);
  // An agent before 0.9.0 lists no models: no second button for the programs.
  const old = JSON.stringify({ id: 'w2', device: { version: '0.8.1', engines: [{ id: 'claude', label: 'Claude Code', ok: true }] } });
  assert.doesNotMatch(runInContext(`enginePickerHtml(${old}, [{ id: 'claude', label: 'Claude Code', ok: true }], 'claude')`, app.context), /tune-chip|task-effort/);
});

test('chats of a folder: a bar names the open chat, «+» starts a new one, a line marks a change of program or model', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [], config: {} };`, app.context);
  const turn = (id, engine, model) => ({ id, chatId: 'k-1', prompt: id, engine, model, mode: 'edit', status: 'done', createdAt: 2, events: [] });
  const detail = { id: 'w1', device: { name: 'Мак' }, chat: 'k-1', chats: [{ id: 'k-1', title: 'Сделай меню', createdAt: 1, updatedAt: 3, count: 3, engines: ['claude', 'codex'] }, { id: 'k-9', title: 'Другое', createdAt: 0, updatedAt: 0, count: 1, engines: ['claude'] }], tasks: [turn('t1', 'claude', 'opus'), turn('t2', 'claude', 'opus'), turn('t3', 'codex', ''), turn('t4', 'claude', 'sonnet')] };
  runInContext(`ai.details.set('w1', ${JSON.stringify(detail)})`, app.context);
  const bar = runInContext(`chatBarHtml(ai.details.get('w1'))`, app.context);
  assert.match(bar, /<div class="chat-strip"[^>]*><i class="chat-ink" aria-hidden="true"><\/i><button class="chat-chip on" data-action="chat-pick" data-id="w1" data-chat-ws="w1" data-chat-menu="k-1" data-chat-key="k-1"[^>]*>.*?<span>Сделай меню<\/span><\/button><button class="chat-chip" data-action="chat-open" data-workspace="w1" data-id="k-9"[^>]*><span>Другое<\/span>/, 'chats in their order, the open one marked, each with a menu on a long press');
  const switched = runInContext(`chatBarHtml({ ...ai.details.get('w1'), chat: 'k-9' })`, app.context);
  assert.match(switched, /data-chat-key="k-1"[^>]*>.*?data-chat-key="k-9"/, 'opening another chat does not move it to the front');
  assert.match(switched, /<button class="chat-chip on" data-action="chat-pick"[^>]*data-chat-key="k-9"/);
  assert.match(bar, /class="icon-btn chat-all" data-action="chat-pick" data-id="w1" aria-label="Все чаты: 2"/, 'all of them in the list');
  assert.match(bar, /class="icon-btn chat-new" data-action="chat-new" data-id="w1" aria-label="Новый чат" >/);
  runInContext("openChatPicker('w1')", app.context);
  const picker = app.elements.get('#modal').innerHTML;
  assert.match(picker, /<div class="chat-row on" role="button" tabindex="0" data-action="chat-open" data-workspace="w1" data-id="k-1" data-chat="k-1"/, 'rows that can be swiped');
  assert.match(runInContext("swipeButtons({ matches: selector => selector === '.chat-row', dataset: { chatWs: 'w1', chat: 'k-9' } }).join('')", app.context), /data-action="chat-delete" data-workspace="w1" data-id="k-9"[\s\S]*data-action="chat-rename"/, 'a swipe shows delete and rename');
  const runs = runInContext(`runsHtml(ai.details.get('w1'))`, app.context);
  assert.equal((runs.match(/class="turn-switch"/g) || []).length, 2, 'Codex after Claude Code, then Claude Code on another model');
  assert.match(runs, /turn-switch">.*?<span>Codex<\/span>/);
  assert.match(runs, /turn-switch">.*?<span>Claude Code · sonnet<\/span>/);
  assert.equal(runInContext(`chatSwitchHtml({ engine: 'claude', model: 'opus' }, { engine: 'claude', model: '' })`, app.context), '', 'an unknown model is no change');
  // A new chat: an empty page with its name, «+» spent; the first task opens it, the turns of the old chat go.
  runInContext(`ai.chat = { w1: 'new' }`, app.context);
  assert.match(runInContext(`chatBarHtml(ai.details.get('w1'))`, app.context), /<span>Новый чат<\/span>.*aria-label="Новый чат" disabled/);
  assert.match(runInContext(`runsHtml(ai.details.get('w1'))`, app.context), /runs-empty/);
  runInContext(`joinChat(ai.details.get('w1'), { id: 'k-5', chatId: 'k-5', prompt: 'Новая игра', engine: 'codex', createdAt: 9 })`, app.context);
  runInContext(`noteChat(ai.details.get('w1'), { id: 'k-5', chatId: 'k-5', prompt: 'Новая игра', engine: 'codex', createdAt: 9 })`, app.context);
  const joined = JSON.parse(runInContext(`JSON.stringify({ chat: ai.chat.w1, open: ai.details.get('w1').chat, tasks: ai.details.get('w1').tasks.length, first: ai.details.get('w1').chats[0] })`, app.context));
  assert.equal(joined.chat, 'k-5');
  assert.equal(joined.open, 'k-5');
  assert.equal(joined.tasks, 0, 'the turns of the other chat are not shown in this one');
  assert.equal(joined.first.title, 'Новая игра');
  assert.equal(joined.first.count, 1, 'a task is counted once, however often it is heard of');
});

test('«Почему с нами» on Steam is a bento: the statement and the route as wide tiles, two small ones with an icon', () => {
  const app = createApp();
  const html = runInContext('perksHtml()', app.context);
  assert.match(html, /<section class="perks bento" aria-label="Почему с нами">/);
  assert.equal((html.match(/class="perk perk-[a-z]+ wide"/g) || []).length, 2, 'two wide tiles');
  assert.match(html, /class="perk perk-report wide"><div class="perk-art perk-receipt" aria-hidden="true"><span><em>Выплата Steam<\/em><b>\$1[   ,]?000<\/b><\/span><span><em>Издатель · 2%<\/em><b>−\$20<\/b><\/span><span class="total"><em>Тебе<\/em><b>\$980<\/b><\/span><\/div><span class="perk-copy"><b>Прозрачный отчёт<\/b>/, 'the statement of a $1,000 payout follows the 2% fee');
  assert.match(html, /class="perk perk-abroad wide"><div class="perk-art perk-route"[^>]*><span><svg[^>]*>.*?<\/svg>Ты<\/span><i><\/i><span><svg[^>]*>.*?<\/svg>Издатель<\/span><i><\/i><span><svg[^>]*>.*?<\/svg>Steam<\/span><\/div>/, 'the author, the publisher, Steam');
  assert.match(html, /class="perk perk-rights"><svg class="i"[^>]*>.*?<\/svg><span class="perk-copy"><b>Права у тебя<\/b><small>Игра остаётся твоей<\/small>/, 'a small tile is an icon over its words');
  const card = runInContext(`offerCardHtml({ id: 'x', icon: 'eye', title: 'Разбор', text: 'Проверим', price: 29, days: '2 дня' })`, app.context);
  assert.match(card, /<span class="offer-top"><span class="offer-ico">.*?<\/span><small class="offer-days"><svg[^>]*>.*?<\/svg>2 дня<\/small><\/span><b>Разбор<\/b>/, 'the time it takes beside the icon');
  assert.match(card, /<span class="offer-price"><small>от<\/small><em>\$29<\/em><\/span><button class="btn btn-sm offer-order"/, 'the price large over the button');
  assert.match(runInContext(`offerCardHtml({ id: 'y', icon: 'eye', title: 'Порт', text: 'Сделаем' })`, app.context), /<span class="offer-price"><em class="ask">по запросу<\/em><\/span>/);
});

test('the Steam page: my applications with their step, orders to pay, the services; the publisher’s desk', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [], config: { offers: offersWith({ trailer: { on: false }, review: { price: 25 } }) }, applications: [{ id: 'a1', title: 'Ровер', stage: 'Демо', state: 'changes', requests: [{ id: 'r1', text: 'Капсула', done: false }, { id: 'r2', text: 'Трейлер', done: true }], history: [] }, { title: 'Старая', status: 'Отправлена' }], orders: [{ id: 'o1', offer: 'review', title: 'Разбор страницы Steam', state: 'quoted', label: 'Ждёт оплаты', price: 25, createdAt: Date.now() }, { id: 'o2', offer: 'press', title: 'Пресс-кит и рассылка', state: 'done', label: 'Готово', price: 79, createdAt: Date.now() }] };`, app.context);
  const mine = runInContext('publisherMineHtml()', app.context);
  assert.match(mine, /Нужны правки · Демо · правок: 1/, 'the step and the changes left');
  assert.match(mine, /<b>Старая<\/b><small>Отправлена/, 'an older application reads its status word');
  assert.match(mine, /data-action="order-pay" data-id="o1">Оплатить \$25/);
  assert.doesNotMatch(mine, /Пресс-кит/, 'a finished order leaves the Steam page');
  const offers = runInContext('servicesPageHtml()', app.context);
  assert.match(runInContext('offersRailHtml()', app.context), /href="#\/steam\/services">Все 8[\s\S]*class="offer-row"/, 'a row on the overview and a page of its own');
  assert.match(offers, /Разбор страницы Steam[\s\S]*<span class="offer-price"><small>от<\/small><em>\$25<\/em><\/span>/, 'the publisher’s price, large under a small «от»');
  assert.match(offers, /Порт на веб и мобильные[\s\S]*по запросу/);
  assert.doesNotMatch(offers, /Трейлер/, 'a service turned off is not offered');
  const desk = runInContext(`adminPublisherHtml({ publisher: { applications: [{ id: 'a1', title: 'Ровер', state: 'sent', stage: 'Демо', createdAt: Date.now(), description: 'Нужна страница', contact: '@rover', author: { handle: 'gamedev1', plus: true }, requests: [], history: [] }, { id: 'a2', title: 'Вышла', state: 'released', author: { handle: 'x' }, requests: [], history: [] }], orders: [{ id: 'o1', offer: 'review', title: 'Разбор страницы Steam', state: 'new', label: 'Новый', price: null, createdAt: Date.now(), author: { handle: 'gamedev1' }, projectTitle: '' }], offers: offersWith({}) } })`, app.context);
  assert.match(desk, /data-admin-app="a1"/);
  assert.doesNotMatch(desk, /data-admin-app="a2"/, 'released ones are out of «Открытые»');
  assert.match(desk, /@gamedev1 · Плюс/);
  assert.match(desk, /data-admin-order="o1"[\s\S]*name="price"/);
  assert.match(desk, /data-admin-offer="port"[\s\S]*placeholder="по запросу"/);
});

test('a picture the AI showed sits in the task as a small preview that opens the viewer, and a line once it is gone', () => {
  const app = createApp();
  const shown = runInContext(`stepHtml({ kind: 'image', id: 's-abc123.png', name: 'menu.png' })`, app.context);
  assert.match(shown, /<div class="tstep shots"><button type="button" class="shot" data-action="shot-open"/);
  assert.match(shown, /<img src="\/api\/shots\/s-abc123\.png" alt="menu\.png" loading="lazy"/);
  assert.doesNotMatch(shown, /target="_blank"/, 'no new tab to get lost in');
  assert.match(runInContext(`stepHtml({ kind: 'image', id: 's-abc123.png', name: 'menu.png', removed: true })`, app.context), /Картинка «menu\.png» больше не хранится/);
  assert.doesNotMatch(runInContext(`stepHtml({ kind: 'image', id: '../../api/me', name: 'x' })`, app.context), /<img/, 'only an id the server gave');
  assert.doesNotMatch(runInContext(`stepHtml({ kind: 'image', id: 's-a.png', name: '<b onerror=x>' })`, app.context), /<b onerror/);
});

test('the cloud computer page: own Claude and ChatGPT accounts, the sign-in steps of each', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' };`, app.context);
  const view = box => JSON.stringify({ box: { status: 'running', online: true, deviceId: 'd-1' }, accounts: [{ engine: 'claude', signedIn: false, ok: false }, { engine: 'codex', signedIn: true, ok: true }], ...box });
  const page = runInContext(`boxAccountsHtml(${view()})`, app.context);
  assert.match(page, /Свои аккаунты/);
  assert.match(page, /data-action="box-sign-in" data-id="d-1" data-engine="claude"/);
  assert.match(page, /data-action="box-sign-out" data-id="d-1" data-engine="codex"/);
  assert.doesNotMatch(page, /не хранит/, 'the sign-in stays between starts');
  runInContext(`ai.signIn = { engine: 'claude', url: 'https://claude.ai/oauth/authorize?x=1', needsCode: true }`, app.context);
  const claude = runInContext(`boxAccountsHtml(${view()})`, app.context);
  assert.match(claude, /href="https:\/\/claude\.ai\/oauth\/authorize\?x=1" target="_blank"/);
  assert.match(claude, /<form id="sign-in-form" class="sign-code-form" data-id="d-1">/);
  assert.match(claude, /data-action="box-sign-in-cancel"/);
  runInContext(`ai.signIn = { engine: 'codex', url: 'https://auth.openai.com/codex/device', code: 'Q7RT-K2M9X' }`, app.context);
  const codex = runInContext(`boxAccountsHtml(${JSON.stringify({ box: { status: 'running', online: true, deviceId: 'd-1' }, accounts: [{ engine: 'codex', signedIn: false }] })})`, app.context);
  assert.match(codex, /<code>Q7RT-K2M9X<\/code>/);
  assert.match(codex, /Жду, когда OpenAI подтвердит вход/);
  assert.equal(runInContext(`boxAccountsHtml(${view({ box: { status: 'stopped', deviceId: 'd-1' } })})`, app.context), '', 'only while it runs');
  assert.match(runInContext(`boxAccountsHtml(${view({ accounts: [] })})`, app.context), /Останови и запусти облачный ПК/, 'an old agent inside is told to restart');
});

test('«Опубликовать как обновление» is grey until the task changed files, and after it is published', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [{ id: 'p1', handle: 'm', title: 'Игра', workspaceId: 'w1', updates: [{ id: 'u1', taskId: 't3' }] }] };`, app.context);
  const extras = task => runInContext(`turnExtrasHtml(${JSON.stringify(task)}, { id: 'w1' })`, app.context);
  const idle = extras({ id: 't1', status: 'done', events: [{ kind: 'text', text: 'Готово' }] });
  assert.match(idle, /class="btn btn-ghost btn-sm turn-publish idle"[^>]*disabled/);
  assert.match(idle, /не изменила ни одного файла/);
  const ready = extras({ id: 't2', status: 'done', events: [{ kind: 'changes', files: [{ path: 'a.js', status: 'M' }] }] });
  assert.match(ready, /data-action="task-to-update" data-id="t2" data-project="p1" >/, 'a task with changes can be published');
  assert.doesNotMatch(ready, /turn-publish idle|disabled/);
  const done = extras({ id: 't3', status: 'done', events: [{ kind: 'changes', files: [{ path: 'a.js', status: 'M' }] }] });
  assert.match(done, /Уже в обновлениях/);
  assert.match(done, /disabled/);
});

test('under the answer: «Скопировать», «Повторить» on the chat\'s last turn when it makes sense, «Откатить» for the owner, «Изменить» on the prompt', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [] };`, app.context);
  const changed = { kind: 'changes', files: [{ path: 'a.js', status: 'M' }] };
  const tasks = [
    { id: 't1', chatId: 'c', handle: 'm', status: 'done', prompt: 'Сделай меню', events: [{ kind: 'checkpoint' }, changed, { kind: 'done', ok: true, text: 'Сделал меню' }] },
    { id: 't2', chatId: 'c', handle: 'm', status: 'error', prompt: 'Добавь звук', events: [{ kind: 'text', text: 'Начал' }] }
  ];
  const detail = role => JSON.stringify({ id: 'w1', role, tasks });
  const actions = (index, role = 'owner') => runInContext(`turnActionsHtml(${detail(role)}.tasks[${index}], ${detail(role)})`, app.context);
  const first = actions(0);
  assert.match(first, /<div class="turn-actions"><button type="button" class="turn-act has-tip" data-action="copy-answer" data-id="t1" aria-label="Скопировать ответ"><svg/);
  assert.match(first, /data-action="revert-task" data-id="t1" aria-label="Откатить — [^"]+"><svg/);
  assert.doesNotMatch(first, /<span>/, 'icons only: the words are their hints');
  assert.doesNotMatch(first, /retry-task/, 'only the last turn of the chat');
  const last = actions(1);
  assert.match(last, /data-action="copy-answer" data-id="t2"[\s\S]*data-action="retry-task" data-id="t2"/, 'a failed task can be sent again');
  assert.doesNotMatch(actions(1, 'view'), /retry-task/, 'not for one who only looks');
  assert.doesNotMatch(actions(0, 'run'), /revert-task/, 'the owner reverts');
  assert.equal(runInContext(`turnActionsHtml({ id: 't3', status: 'running', events: [{ kind: 'text', text: 'Работаю' }] }, ${detail('owner')})`, app.context), '', 'nothing while it works');
  const doneLast = JSON.stringify({ id: 'w1', role: 'owner', tasks: [tasks[0]] });
  assert.doesNotMatch(runInContext(`turnActionsHtml(${doneLast}.tasks[0], ${doneLast})`, app.context), /retry-task/, 'a task that changed files is undone first, not repeated');
  const reverted = JSON.stringify({ id: 'w1', role: 'owner', tasks: [{ ...tasks[0], reverted: { at: 1, files: 1 } }] });
  assert.match(runInContext(`turnActionsHtml(${reverted}.tasks[0], ${reverted})`, app.context), /copy-answer[\s\S]*data-undo="1" aria-label="Вернуть изменения — [^"]+"><svg[\s\S]*chat-fork[\s\S]*retry-task/, 'after «Откатить» it can be tried again; «Повторить» stands last, away from «Скопировать»');
  const extras = runInContext(`turnExtrasHtml(${detail('owner')}.tasks[0], ${detail('owner')})`, app.context);
  assert.match(extras, /^<div class="turn-extras" data-turn-extras="t1"><div class="turn-actions">/, 'the row comes first, right under the answer');
  const turns = runInContext(`runsHtml(${detail('owner')})`, app.context);
  assert.match(turns, /<button type="button" class="turn-edit has-tip" data-action="prompt-edit" data-id="t1" aria-label="Изменить — [^"]+"><svg[^]*?<\/svg><\/button>/);
  assert.doesNotMatch(runInContext(`runsHtml(${detail('view')})`, app.context), /prompt-edit/);
  runInContext(`ai.details.set('w1', ${detail('owner')});`, app.context);
  app.dispatch('click', { closest: selector => (selector === '[data-action]' ? { dataset: { action: 'prompt-edit', id: 't2' } } : null) });
  assert.equal(runInContext('ai.draft', app.context), 'Добавь звук', 'the prompt goes to the field to fix and send');
});

test('«Новый чат отсюда»: an icon with a hint under the answer, a new chat that says what it gets, and the way back', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [] };`, app.context);
  const tasks = [
    { id: 't1', chatId: 'c', handle: 'm', status: 'done', prompt: 'Сделай меню\nс кнопками', events: [{ kind: 'done', ok: true, text: 'Сделал' }] },
    { id: 't2', chatId: 'c', handle: 'm', status: 'running', prompt: 'Добавь звук', events: [] }
  ];
  const detail = role => ({ id: 'w1', role, tasks, chats: [{ id: 'c', title: 'Меню', count: 2, engines: ['claude'] }], device: { engines: [] } });
  const actions = role => runInContext(`turnActionsHtml(${JSON.stringify(tasks[0])}, ${JSON.stringify(detail(role))})`, app.context);
  assert.match(actions('owner'), /<button type="button" class="turn-act has-tip" data-action="chat-fork" data-workspace="w1" data-id="t1" aria-label="Новый чат отсюда — ИИ получит разговор до этого ответа"><svg/, 'an icon whose words are its hint');
  assert.doesNotMatch(actions('view'), /chat-fork/, 'not for one who only looks');
  runInContext(`ai.details.set('w1', ${JSON.stringify(detail('owner'))});`, app.context);
  app.dispatch('click', { closest: selector => (selector === '[data-action]' ? { dataset: { action: 'chat-fork', workspace: 'w1', id: 't1' } } : null) });
  assert.equal(runInContext(`ai.chat.w1`, app.context), 'new');
  assert.equal(runInContext(`JSON.stringify(ai.fork.w1)`, app.context), JSON.stringify({ taskId: 't1', chatId: 'c', prompt: 'Сделай меню\nс кнопками', copy: false }));
  const fresh = runInContext(`runsHtml(ai.details.get('w1'))`, app.context);
  assert.match(fresh, /<h2>Новый чат отсюда<\/h2><p>ИИ получит разговор до ответа на «Сделай меню»/, 'what the new chat gets, in one line');
  assert.match(fresh, /data-action="chat-fork-cancel" data-workspace="w1" data-id="c"/);
  assert.match(runInContext(`chatBarHtml(ai.details.get('w1'))`, app.context), /data-chat-key="new" aria-current="true"><svg[^]*?<\/svg><span>Новый чат отсюда<\/span>/);
  runInContext(`startChat('w1')`, app.context);
  assert.equal(runInContext(`ai.fork.w1`, app.context), null, '«+» starts a plain new chat');
  const begun = { ...detail('owner'), chat: 'k9', tasks: [{ id: 'k9', chatId: 'k9', handle: 'm', status: 'done', prompt: 'Пауза', forkOf: { taskId: 't1', chatId: 'c' }, events: [] }] };
  runInContext(`ai.chat.w1 = 'k9'`, app.context);
  assert.match(runInContext(`runsHtml(${JSON.stringify(begun)})`, app.context), /^<button type="button" class="turn-from" data-action="chat-open" data-workspace="w1" data-id="c"><svg[^]*?<\/svg><span>Продолжение чата «Меню»<\/span><\/button>/, 'the new chat says where it comes from');
});

test('thumbnails mark a video with a small triangle and photos with two pictures, not a button in the middle', () => {
  const app = createApp();
  runInContext('online = true;', app.context);
  const video = runInContext(`thumbsHtml([{ id: 'v', title: 'В', handle: 'a', media: [{ type: 'video', url: '/uploads/v.mp4', poster: '/uploads/p.jpg' }] }])`, app.context);
  assert.doesNotMatch(video, /play-mark/);
  assert.match(video, /class="thumb-meta"><i class="thumb-kind video" aria-label="Видео">/);
  const photos = runInContext(`thumbsHtml([{ id: 'f', title: 'Ф', handle: 'a', media: [{ type: 'image', url: '/uploads/1.jpg' }, { type: 'image', url: '/uploads/2.jpg' }] }])`, app.context);
  assert.match(photos, /thumb-kind photos" aria-label="Фото: 2"/);
  const plain = runInContext(`thumbsHtml([{ id: 'n', title: 'Н', handle: 'a', media: [] }])`, app.context);
  assert.doesNotMatch(plain, /thumb-kind/);
});

test('the top bar puts Лента and ИИ-мир first, Steam last', () => {
  const app = createApp();
  assert.equal(runInContext('services.map(([id]) => id).join()', app.context), 'feed,ai,steam');
});

test('own ad cards: Steam shows the Steam logo, ИИ-мир the sparkle, Plus the crown; ribbons, no orbits', () => {
  const app = createApp();
  runInContext('online = true;', app.context);
  const card = id => runInContext(`houseFeedItem('${id}')`, app.context);
  const steam = card('house-steam');
  assert.match(steam, /class="hero-mark steam-mark"><svg[^>]*><path d="M11\.979 0C5\.678/, 'the Steam logo in the middle');
  assert.doesNotMatch(steam, /M4 17\.5 3 7\.5l5 4/, 'no crown on the Steam ad');
  assert.match(steam, /class="promo-pattern">.*class="pg"/, 'flat game glyphs behind it');
  const ai = card('house-ai');
  assert.match(ai, /class="hero-mark ai-mark">/);
  const plus = runInContext('plusFeedItem()', app.context);
  assert.match(plus, /class="hero-mark plus-mark-tile"><svg[^>]*><path d="M4 17\.5 3 7\.5l5 4/, 'the crown is Plus only');
  assert.match(plus, /pearl-sheen/);
  assert.match(steam, /href="#\/steam" data-action="house-open"/, 'Steam leads to the Steam page');
  assert.match(ai, /href="#\/ai" data-action="house-open"/, 'ИИ-мир leads to ИИ-мир, not to buying Plus');
  assert.match(plus, /data-action="plus"/, 'Plus opens the Plus sheet');
  for (const html of [steam, ai, plus]) {
    assert.match(html, /class="card-media plus-promo [^"]*" data-action="house-tap"/, 'a tap anywhere on the card does what its button does');
    assert.ok((html.match(/class="ribbon"/g) || []).length >= 2, 'wide ribbons');
    assert.doesNotMatch(html, /hero-ring|hero-orbit|hero-rings|spin|comet/, 'no orbits or rings');
  }
});

test('tips: five how-to cards with a scene of their own take turns with the own ads, never for Plus', () => {
  const app = createApp();
  runInContext('online = true;', app.context);
  const order = runInContext('houseAds()', app.context);
  for (const id of ['plus', 'house-ai', 'house-steam', 'tip-sparks', 'tip-looks', 'tip-boost', 'tip-ai', 'tip-pc']) assert.ok(order.includes(id), `${id} is in the rotation`);
  for (const id of ['tip-sparks', 'tip-looks', 'tip-boost', 'tip-ai', 'tip-pc']) {
    const html = runInContext(`houseFeedItem('${id}')`, app.context);
    assert.match(html, /class="card-media plus-promo house-tip tip-[a-z]+" data-action="house-tap"/);
    assert.match(html, /class="tip-stage ts-[a-z]+"/, 'a scene instead of a mark');
    assert.match(html, /<b>Подсказка<\/b>/, 'signed as a tip, not as an ad');
    assert.doesNotMatch(html, /<animate|hero-ring|hero-orbit/, 'moves on the compositor, no orbits');
  }
  assert.match(runInContext(`houseFeedItem('tip-sparks')`, app.context), /\+50/, 'the scene shows what a shipped fix pays');
  assert.match(runInContext(`houseFeedItem('tip-boost')`, app.context), /за 500 искр/, 'the day of promotion at its price in sparks');
  runInContext('remote = { ...(remote || {}), account: { ...(remote?.account || {}), plusUntil: Date.now() + 864e5 } };', app.context);
  assert.equal(runInContext('houseAds().length', app.context), 0, 'Plus means a feed without them');
});

test('familiar icons instead of words: sun and moon beside a wide «Как на устройстве», globe / people / lock', () => {
  const app = createApp();
  const theme = runInContext(`iconSeg('theme', [['auto', 'Как на устройстве', 'phone', { wide: true }], ['light', 'Светлая тема', 'sun'], ['dark', 'Тёмная тема', 'moon']], 'dark')`, app.context);
  assert.match(theme, /class="seg icon-seg "/);
  assert.match(theme, /class=" wide"[^>]*aria-label="Как на устройстве"[^>]*><svg[^>]*>.*<\/svg><span>Как на устройстве<\/span>/, 'the wide option keeps its words');
  assert.match(theme, /aria-checked="true" class="on "[^>]*data-value="dark" aria-label="Тёмная тема" title="Тёмная тема"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14\.5/, 'the moon alone, named for screen readers');
  assert.doesNotMatch(theme, />Светлая тема</, 'no word on the sun button');
  const who = runInContext(`iconSeg('messages', [['all', 'Все', 'globe', { caption: 'Все' }], ['nobody', 'Никто', 'lock', { caption: 'Никто' }]], 'all', true)`, app.context);
  assert.match(who, /cap-seg/);
  assert.match(who, /<\/svg><small>Никто<\/small>/, 'a light caption under the icon');
});

test('the way to open the lock screen: two equal tiles, the slider and the number pad, a short word under each', () => {
  const app = createApp();
  const html = runInContext('lockSettingsHtml()', app.context);
  const way = html.match(/<div class="seg icon-seg cap-seg" role="radiogroup">(?:(?!<\/div>).)*data-name="lock-way"(?:(?!<\/div>).)*<\/div>/s)?.[0] || '';
  assert.ok(way, 'the choice is a tile switch with captions');
  assert.match(way, /data-value="swipe" aria-label="Свайп" title="Свайп"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="10" rx="5"\/><circle cx="7"/, 'the slide is drawn as the lock screen\'s own slider');
  assert.match(way, /data-value="pin" aria-label="Код из 4 цифр" title="Код из 4 цифр"><svg[^>]*><g fill="currentColor" stroke="none">(<circle [^>]*\/>){10}<\/g><\/svg><small>Код<\/small>/, 'the code is a number pad: nine keys and the 0');
  assert.match(way, /<\/svg><small>Свайп<\/small>/);
  assert.doesNotMatch(way, />Код из 4 цифр</, 'the long name stays for screen readers, not on the tile');
});

test('the feed as a grid: stills of posts without ads, repeats told apart, a corner switch for each layout', () => {
  const app = createApp();
  runInContext(`online = true; remote = { projects: [{ id: 'v1', title: 'Видео', handle: 'a', category: 'games', media: [{ type: 'video', url: '/uploads/v.mp4', poster: '/uploads/p.jpg' }] }, { id: 'f1', title: 'Фото', handle: 'b', category: 'apps', media: [{ type: 'image', url: '/uploads/1.jpg' }, { type: 'image', url: '/uploads/2.jpg' }] }] };`, app.context);
  const tiles = runInContext(`gridTilesHtml([{ id: 'v1' }, { ad: 'plus' }, { id: 'f1', ad: 'boost-1' }, { sep: 'end' }, { id: 'f1' }, { id: 'v1', reason: 'again' }])`, app.context);
  assert.equal((tiles.match(/class="grid-tile[ "]/g) || []).length, 3, 'ads and separators stay out of the grid');
  assert.match(tiles, /data-key="v1:0"/);
  assert.match(tiles, /data-key="v1:1"/, 'the second round of a post is its own tile');
  assert.match(tiles, /data-key="f1:0"/, 'a promoted copy does not count');
  assert.doesNotMatch(tiles, /data-feed-video|autoplay|<video[^>]*loop/, 'nothing plays in the grid');
  assert.match(tiles, /<i class="tile-count" aria-hidden="true"><svg[^>]*><path d="M8 5\.5v13/, 'a video tile says so in its corner');
  assert.match(runInContext('layoutButtonHtml()', app.context), /aria-label="Лента сеткой"[^>]*><svg[^>]*><rect x="4" y="4"/, 'the feed offers the four squares');
  runInContext('feedLayout = 3;', app.context);
  assert.match(runInContext('layoutButtonHtml()', app.context), /aria-label="Обычная лента"[^>]*><svg[^>]*><path d="M4\.5 6\.5h15/, 'the grid offers the three lines');
  runInContext("feedOrder = { key: feedKey(), rounds: 1, done: true, adState: {}, entries: [{ id: 'v1' }, { id: 'f1' }] };", app.context);
  assert.match(runInContext('renderFeed()', app.context), /class="feed-grid cols-3" id="feed-grid"/);
  assert.equal(runInContext('pinchStep(1, null)', app.context), false, 'a small pinch changes nothing');
});

test('zooming out finds the neighbours ready: their stills load ahead, a 3-column screen of them, both ways', () => {
  const app = createApp();
  assert.equal(runInContext('gridReach(375, 812)', app.context), 18, 'a phone screen of the 3-column grid with a row to spare');
  assert.equal(runInContext('gridReach(792, 768)', app.context), 12);
  runInContext(`online = true; dataSaver = false;
    remote = { projects: Array.from({ length: 30 }, (_, index) => ({ id: 'p' + index, title: 'P' + index, handle: 'a', media: index % 3 === 0 ? [{ type: 'video', url: '/uploads/v' + index + '.mp4', poster: '/uploads/c' + index + '.jpg' }] : index % 3 === 1 ? [{ type: 'image', url: '/uploads/i' + index + '.jpg' }] : [] })) };
    globalThis.fetched = [];
    globalThis.Image = class { set src(value) { fetched.push(value); } };
    const nodes = Array.from({ length: 30 }, (_, index) => ({ dataset: index === 5 ? { boost: 'plus' } : { project: 'p' + index }, classList: { contains: () => false } }));
    nodes.forEach((node, index) => { node.previousElementSibling = nodes[index - 1] || null; node.nextElementSibling = nodes[index + 1] || null; });
    globalThis.around = postsAround(nodes[15], 12).map(node => node.dataset.project);
    warmGridStills(nodes[15]);`, app.context);
  const around = JSON.parse(runInContext('JSON.stringify(around)', app.context));
  assert.deepEqual(around.slice(0, 4), ['p16', 'p14', 'p17', 'p13'], 'nearest first, below and above in turn');
  assert.ok(!around.includes(undefined), 'ads are skipped');
  const fetched = runInContext('fetched', app.context);
  assert.ok(fetched.includes('/uploads/c18.jpg'), 'a video brings its cover, not the video');
  assert.ok(fetched.includes('/uploads/i13.jpg'));
  assert.ok(!fetched.some(url => url.endsWith('.mp4')), 'no video is fetched');
  assert.equal(new Set(fetched).size, fetched.length, 'each still once');
  runInContext('fetched.length = 0; warmGridStills(nodes[16]);', app.context);
  assert.ok(runInContext('fetched.length', app.context) <= 2, 'moving one post on fetches only what is new');
  runInContext('fetched.length = 0; dataSaver = true; warmedStills.clear(); warmGridStills(nodes[15]);', app.context);
  assert.equal(runInContext('fetched.length', app.context), 0, 'nothing ahead with «Экономия трафика»');
});

test('grid tiles use the small cover copy, stay grey until a picture arrives, and loading ahead stays light', () => {
  const app = createApp();
  runInContext(`online = true; dataSaver = false;
    remote = { projects: [
      { id: 't1', title: 'С копией', handle: 'a', media: [{ type: 'image', url: '/uploads/i-big.jpg', thumb: '/uploads/i-small.jpg' }] },
      { id: 't2', title: 'Видео без копии', handle: 'a', media: [{ type: 'video', url: '/uploads/v.mp4', poster: '/uploads/c.jpg' }] },
      { id: 't3', title: 'Без картинок', handle: 'a', media: [] }
    ] };`, app.context);
  const tiles = runInContext(`gridTilesHtml([{ id: 't1' }, { id: 't2' }, { id: 't3' }])`, app.context);
  assert.match(tiles, /<img src="\/uploads\/i-small\.jpg"/, 'the small copy, not the full picture');
  assert.match(tiles, /<img src="\/uploads\/c\.jpg"/, 'a video without a copy shows its cover');
  assert.doesNotMatch(tiles, /<video|i-big\.jpg/);
  assert.match(tiles, /class="grid-tile " data-action="grid-open" data-id="t1"/, 'a tile with a picture starts grey');
  assert.match(tiles, /class="grid-tile loaded" data-action="grid-open" data-id="t3"/, 'a drawn cover needs no waiting');
  assert.match(tiles, /<b><span translate="no">Видео без копии<\/span><\/b>/, 'the title is there before the picture, kept out of the translation');
  runInContext(`globalThis.fetched = [];
    globalThis.Image = class { set src(value) { fetched.push(value); } };
    remote.projects = Array.from({ length: 30 }, (_, index) => ({ id: 'q' + index, title: 'Q' + index, handle: 'a', media: [{ type: 'image', url: '/uploads/full' + index + '.jpg', ...(index % 2 ? { thumb: '/uploads/small' + index + '.jpg' } : {}) }] }));
    const nodes = Array.from({ length: 30 }, (_, index) => ({ dataset: { project: 'q' + index }, classList: { contains: () => false } }));
    nodes.forEach((node, index) => { node.previousElementSibling = nodes[index - 1] || null; node.nextElementSibling = nodes[index + 1] || null; });
    warmGridStills(nodes[15]);`, app.context);
  const fetched = JSON.parse(runInContext('JSON.stringify(fetched)', app.context));
  const full = fetched.filter(url => url.includes('/full'));
  assert.ok(fetched.filter(url => url.includes('/small')).length >= 9, 'small copies for the whole screen');
  assert.equal(full.length, 6, 'full pictures only for the nearest few');
  assert.ok(full.every(url => Math.abs(Number(url.match(/full(\d+)/)[1]) - 15) <= 6), 'and those are the nearest');
});

test('pinching past the last layout gives like a rubber band: smooth, bounded, never a dead stop', () => {
  const app = createApp();
  const at = (ratio, layout) => runInContext(`pinchVisual(${ratio}, ${layout})`, app.context);
  // Toward a possible step the grid follows the fingers.
  assert.ok(at(0.8, 2) < 0.9 && at(0.8, 2) > 0.85);
  // At 3 columns zooming out: it gives a little, then more and more resists, and keeps moving.
  const out = [0.95, 0.85, 0.7, 0.5, 0.3].map(ratio => at(ratio, 3));
  for (let index = 1; index < out.length; index += 1) assert.ok(out[index] < out[index - 1], 'still moving');
  assert.ok(out.at(-1) > 0.9, 'but never more than a tenth');
  assert.ok(out[1] - out[2] > out[3] - out[4], 'and harder the further it goes');
  // In the feed zooming in: the same the other way.
  const inward = [1.1, 1.4, 2, 3].map(ratio => at(ratio, 1));
  for (let index = 1; index < inward.length; index += 1) assert.ok(inward[index] > inward[index - 1]);
  assert.ok(inward.at(-1) < 1.08);
  assert.equal(at(1, 3), 1);
});

test('pinching follows the fingers: a step lands, goes on, goes back, and lets go on a spring', () => {
  const app = createApp();
  const ease = runInContext('springEase(0.84)', app.context);
  const values = ease.slice('linear('.length, -1).split(', ').map(Number);
  assert.equal(values[0], 0);
  assert.equal(values.at(-1), 1);
  assert.ok(Math.max(...values) > 1 && Math.max(...values) < 1.03, 'a spring: a touch past the end and back');

  const jelly = JSON.parse(runInContext('JSON.stringify(jellyFrames(1.06))', app.context)).map(frame => frame.transform);
  assert.equal(jelly[0], 'scale(1.0600, 1.0600)');
  assert.equal(jelly.at(-1), 'scale(1, 1)');
  const widths = jelly.map(transform => Number(/scale\(([\d.]+)/.exec(transform)[1]));
  assert.ok(Math.min(...widths) < 0.99, 'like jelly: past full size, and back');
  assert.ok(jelly.some(transform => { const [x, y] = transform.match(/[\d.]+/g).map(Number); return Math.abs(x - y) > 0.005; }), 'the height a moment behind the width');

  // The layouts are stand-ins here: each step records how far it was drawn and how it ended.
  runInContext(`globalThis.innerWidth = 1400; feedLayout = 2; globalThis.morphs = []; globalThis.clock = 1000; Date.now = () => clock;
    startMorph = (from, to) => { const morph = { from, to, dir: to > from ? 1 : -1, p: 0, switches: to === 1, apply(p) { this.p = p; }, commit() { this.done = 'commit'; feedLayout = to; }, cancel() { this.done = 'cancel'; } }; morphs.push(morph); return morph; };
    globalThis.pinchTo = (gesture, from, to) => { const step = from < to ? 0.01 : -0.01; for (let ratio = from; step > 0 ? ratio <= to + 1e-9 : ratio >= to - 1e-9; ratio += step) { clock += 16; zoomMove(gesture, ratio, null); } };`, app.context);
  const state = () => JSON.parse(runInContext('JSON.stringify({ layout: feedLayout, morphs: morphs.map(({ from, to, p, done }) => ({ from, to, p: Math.round(p * 100) / 100, done: done || "" })) })', app.context));

  runInContext('globalThis.g = zoomStart(null); zoomMove(g, 0.99, null);', app.context);
  assert.equal(state().morphs.length, 0, 'a tremble of the fingers starts nothing');
  runInContext('pinchTo(g, 0.98, 0.8)', app.context);
  assert.deepEqual(state().morphs, [{ from: 2, to: 3, p: 0.47, done: '' }], 'fingers closer: 2 → 3 is drawn as far as they went');
  runInContext('pinchTo(g, 0.79, 0.55)', app.context);
  let now = state();
  assert.equal(now.morphs[0].done, 'commit', 'a whole step lands under the fingers');
  assert.equal(now.layout, 3);
  assert.deepEqual(now.morphs[1], { from: 3, to: 4, p: 0.25, done: '' }, 'and the same pinch goes on to the next one');
  runInContext('zoomEnd(g); finishMorphNow();', app.context);
  assert.equal(state().morphs[1].done, 'commit', 'let go while moving fast: the step is carried through');

  runInContext('g = zoomStart(null); pinchTo(g, 1.01, 1.12); clock += 400; zoomMove(g, 1.12, null); zoomEnd(g); finishMorphNow();', app.context);
  now = state();
  assert.equal(now.morphs[2].done, 'cancel', 'a short, slow pinch springs back');
  assert.equal(now.layout, 4);

  runInContext('feedLayout = 2; g = zoomStart(null); pinchTo(g, 0.99, 0.9); pinchTo(g, 0.91, 1.1);', app.context);
  now = state();
  assert.equal(now.morphs[3].done, 'cancel', 'fingers back past the start: that step is off…');
  assert.deepEqual([now.morphs[4].from, now.morphs[4].to], [2, 1], '…and the other way begins');

  runInContext('pinchTo(g, 1.11, 2.4);', app.context);
  now = state();
  assert.equal(now.morphs[4].done, '', 'to the feed the page changes only when the fingers let go');
  assert.ok(now.morphs[4].p > 1 && now.morphs[4].p < 1.08, 'until then it gives a little past the end');
  runInContext('zoomEnd(g); finishMorphNow();', app.context);
  assert.equal(state().morphs[4].done, 'commit');
  assert.equal(state().layout, 1);
});

test('feed videos start like TikTok: the next one waits on its first frame, the far ones let go of their data', () => {
  const app = createApp();
  runInContext('online = true; dataSaver = false;', app.context);
  assert.match(runInContext(`rawMediaHtml({ type: 'video', url: '/uploads/v.mp4', poster: '/uploads/c.jpg' }, 'V', 'feed')`, app.context), /preload="none" data-feed-video/, 'with a cover nothing loads until the post comes near');
  assert.match(runInContext(`rawMediaHtml({ type: 'video', url: '/uploads/v.mp4' }, 'V', 'feed')`, app.context), /preload="metadata" data-feed-video/, 'without one its first frame loads');
  runInContext(`
    const makeVideo = name => ({ preload: 'none', readyState: 0, dataset: {}, attrs: { src: '/uploads/' + name + '.mp4' }, plays: 0, loads: 0, paused: true, muted: false, currentTime: 0, listeners: {},
      getAttribute(key) { return this.attrs[key] ?? null; }, setAttribute(key, value) { this.attrs[key] = value; }, removeAttribute(key) { delete this.attrs[key]; },
      load() { this.loads += 1; }, pause() { this.paused = true; }, play() { this.plays += 1; this.paused = false; return Promise.resolve(); },
      addEventListener(type, listener) { this.listeners[type] = listener; }, removeEventListener(type) { delete this.listeners[type]; }, closest() { return this.item; } });
    globalThis.items = Array.from({ length: 10 }, (_, index) => {
      const video = index === 4 ? null : makeVideo('v' + index);
      const item = { inView: false, classList: { contains: name => name === 'in-view' && item.inView }, querySelector: selector => (selector === 'video[data-feed-video]' ? video : null) };
      if (video) video.item = item;
      return item;
    });
    const list = { children: items };
    items.forEach(item => { item.parentElement = list; });
    const watched = items[0].querySelector('video[data-feed-video]');
    watched.readyState = 4; watched.preload = 'auto'; watched.currentTime = 7;
    items[5].inView = true;
    warmFeedVideos(items[5]);`, app.context);
  const video = index => JSON.parse(runInContext(`JSON.stringify((({ preload, plays, loads, muted, paused, attrs, dataset }) => ({ preload, plays, loads, muted, paused, src: attrs.src || '', kept: dataset.src || '', primed: dataset.primed || '' }))(items[${index}].querySelector('video[data-feed-video]')))`, app.context));
  assert.deepEqual(video(6), { preload: 'auto', plays: 1, loads: 0, muted: true, paused: false, src: '/uploads/v6.mp4', kept: '', primed: '1' }, 'the next video starts loading, muted');
  runInContext(`items[6].querySelector('video[data-feed-video]').listeners.playing()`, app.context);
  assert.equal(video(6).paused, true, 'and stops on its first frame, ready');
  assert.deepEqual([video(7).preload, video(7).plays, video(8).preload, video(3).preload, video(2).preload], ['auto', 0, 'auto', 'auto', 'auto'], 'the ones around load ahead without playing');
  assert.deepEqual([video(5).preload, video(5).plays], ['none', 0], 'the one on screen is left to the observer that plays it');
  assert.deepEqual(video(0), { preload: 'none', plays: 0, loads: 1, muted: false, paused: true, src: '', kept: '/uploads/v0.mp4', primed: '' }, 'a video far behind lets go of what it loaded');
  assert.deepEqual([video(1).loads, video(1).src, video(9).loads], [0, '/uploads/v1.mp4', 0], 'one that never loaded has nothing to let go of');
  runInContext('items[5].inView = false; items[0].inView = true; warmFeedVideos(items[0]);', app.context);
  assert.equal(video(0).src, '/uploads/v0.mp4', 'coming back, it gets its source again');
  assert.equal(video(6).kept, '/uploads/v6.mp4', 'and the one that was next lets go in turn');
  runInContext('dataSaver = true; const next = items[1].querySelector("video[data-feed-video]"); next.preload = "none"; next.plays = 0; delete next.dataset.primed; warmFeedVideos(items[0]);', app.context);
  assert.deepEqual([video(1).preload, video(1).plays], ['none', 0], 'nothing loads ahead with «Экономия трафика»');
});

test('ad cards stay light on a phone: no blur filters or SVG animation, colours turn in steps, ads off screen wait', async () => {
  const app = createApp();
  runInContext('online = true;', app.context);
  const cards = [runInContext(`houseFeedItem('house-steam')`, app.context), runInContext(`houseFeedItem('house-ai')`, app.context), runInContext('plusFeedItem()', app.context)];
  for (const html of cards) assert.doesNotMatch(html, /<animate/, 'ribbons drift on the compositor; nothing redraws them every frame');
  assert.doesNotMatch(runInContext('adFrameHtml() + adGlowHtml()', app.context), /frame-soft|glow-soft/, 'the halo is part of the line, not a blurred copy of it');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  const rules = css.split('}').map(rule => rule.split('{')).filter(parts => /boost-frame|boost-glow|frame-line|glow-line|frame-comet|\.ribbon|pearl-sheen|promo-pattern/.test(parts.at(-2) || ''));
  assert.ok(rules.length > 8);
  for (const parts of rules) assert.doesNotMatch(parts.at(-1), /(^|[^-])filter:\s*(blur|drop-shadow)/, `${parts.at(-2).trim()} must not blur: Safari on an iPhone reloaded the page a few seconds into an ad`);
  assert.doesNotMatch(css, /siri-spin 5s linear/, 'the colour sweep turns in steps, not on every frame');
  assert.match(css, /\.feed\.io \.feed-item\.is-boosted:not\(\.near\) :is\([^)]*\.ribbon[^)]*\) \{ animation-play-state: paused; \}/, 'an ad away from the screen stands still');
});

test('holding a grid tile opens the post, not the phone\'s own picture menu', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  const rule = selector => css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(part => part.split('{')).filter(parts => parts.at(-2)?.trim() === selector).map(parts => parts.at(-1)).join(';');
  assert.match(rule('.feed-grid'), /-webkit-touch-callout:\s*none/, 'iOS shows no save / copy / look up menu over a tile');
  assert.match(rule('.feed-grid'), /user-select:\s*none/, 'a long press selects no text');
  assert.match(rule('.feed-grid img, .feed-grid video'), /pointer-events:\s*none/, 'the finger lands on the tile, not on its picture');
  assert.match(rule('.feed-grid img, .feed-grid video'), /-webkit-user-drag:\s*none/);
});

test('holding a grid tile opens the post the way a tap opens it in the feed; a right click shows a preview', async () => {
  const app = createApp();
  const html = (media, thumb = '') => runInContext(`peekHtml({ id: 'p1', title: 'Лес <3', author: 'Аня', handle: 'anya', summary: 'Коротко', category: 'game', media: ${JSON.stringify(media)} }, ${JSON.stringify(thumb)})`, app.context);
  const video = html([{ type: 'video', url: '/uploads/clip.mp4', poster: '/uploads/clip.jpg' }], '/uploads/clip-thumb.webp');
  assert.match(video, /<video src="\/uploads\/clip\.mp4" poster="\/uploads\/clip\.jpg" muted loop playsinline[^>]*autoplay[^>]*data-peek-video/, 'the video plays in the preview, silently');
  assert.match(video, /class="peek-low" src="\/uploads\/clip-thumb\.webp"/, 'the tile picture shows at once, before the video arrives');
  assert.match(video, /Лес &lt;3/);
  for (const action of ['vote', 'save', 'share', 'open-project', 'peek-feed', 'profile']) assert.match(video, new RegExp(`data-action="${action}"`));
  assert.match(video, /class="peek-card" data-action="open-project"/, 'a tap on the preview opens the post');
  const photo = html([{ type: 'image', url: '/uploads/big.webp' }]);
  assert.match(photo, /<img src="\/uploads\/big\.webp"/, 'a photo post shows the full picture, not the small copy');
  assert.doesNotMatch(photo, /<video/);

  // A hold on a tile opens the post itself, as a tap does in the feed; the release is not a tap on the post.
  runInContext('globalThis.calls = []; openPeek = tile => calls.push(["peek", tile.dataset.id]); navigateToProject = id => calls.push(["post", id]);', app.context);
  const tile = { dataset: { id: 'p1' }, classList: { add() {}, remove() {} } };
  const onTile = { closest: selector => (selector === '#feed-grid .grid-tile' ? tile : null) };
  app.dispatch('pointerdown', onTile);
  await new Promise(resolve => setTimeout(resolve, 520));
  assert.deepEqual(JSON.parse(runInContext('JSON.stringify(calls)', app.context)), [['post', 'p1']]);
  assert.equal(runInContext('pressHeld()', app.context), true, 'while the finger is down, a click is not a tap on the opened post');
  const menuEvent = pointerType => { for (const listener of app.documentListeners.get('contextmenu')) listener({ target: onTile, pointerType, preventDefault() {}, stopPropagation() {} }); };
  menuEvent(undefined);
  assert.equal(runInContext('calls.length', app.context), 1, 'a long press that also sends contextmenu shows no preview over the post it opened');
  app.dispatch('touchend', onTile);
  assert.equal(runInContext('pressHeld()', app.context), true, 'nor is the click right after the finger is lifted');
  runInContext('pressGuard.until = 0', app.context);
  assert.equal(runInContext('pressHeld()', app.context), false);
  menuEvent('touch');
  assert.equal(runInContext('calls.length', app.context), 1);
  // A right click shows the preview.
  menuEvent('mouse');
  assert.deepEqual(JSON.parse(runInContext('JSON.stringify(calls)', app.context)).at(-1), ['peek', 'p1']);

  // Still holding, the finger slides onto a line and lets go there: that line is chosen, once.
  runInContext(`globalThis.chosen = 0; peek = { pressing: true, hover: { classList: { remove() {} }, click() { chosen += 1; } } };
    peekRelease({ type: 'pointerup', pointerType: 'touch' });`, app.context);
  assert.equal(runInContext('chosen + (peek.pressing ? 10 : 0)', app.context), 10, 'a touch is read from its touch events, not its pointer events');
  runInContext(`peekRelease({ type: 'touchend' })`, app.context);
  assert.equal(runInContext('chosen', app.context), 1);
  assert.ok(runInContext('peekQuiet > Date.now()', app.context), 'the click the browser sends after the release is not a second choice');
  runInContext(`peek = { pressing: true, hover: { classList: { remove() {} }, click() { chosen += 1; } } }; peekRelease({ type: 'touchcancel' })`, app.context);
  assert.equal(runInContext('chosen', app.context), 1, 'a cancelled touch chooses nothing');
  runInContext('peek = null', app.context);
});

test('the author\'s Steam tab is compact: stage icons, tiles with short words, the full name kept for each', () => {
  const app = createApp();
  const html = runInContext(`hubSteamHtml({ id: 'p1', title: 'Игра', handle: 'me', category: 'games', comments: [], steam: { status: 'applied', checklist: { build: true } } })`, app.context);
  const stages = html.match(/<div class="seg steam-steps"[\s\S]*?<\/div>/)[0];
  assert.equal((stages.match(/role="radio"/g) || []).length, 5);
  assert.match(stages, /class="on"[^>]*data-status="applied"[^>]*aria-label="Заявка у издателя"/, 'the chosen stage, named in full for screen readers');
  assert.match(stages, /class="past"[^>]*data-status="preparing"/, 'stages already passed are marked');
  assert.match(html, /<button class="ready-tile on" data-action="hub-check"[^>]*data-item="build"[^>]*title="Рабочий билд">[\s\S]*?<span>Билд<\/span>/, 'a ticked checklist tile: short word, full name in its title');
  assert.equal((html.match(/class="ready-tile[^"]*" data-action="hub-check"/g) || []).length, 6);
  assert.match(html, /<h4>Чек-лист<span>1\/6<\/span><\/h4>/);
  assert.match(html, /<div class="ready-tiles of-feed">(?:[\s\S]*?class="ready-tile metric){5}/, 'five feed signals as small tiles');
  assert.doesNotMatch(html, /ready-row/, 'no full-width rows any more');
  const hub = runInContext(`online = true; me = { handle: 'me' }; isMine = () => true; hubTab = 'steam'; projectHubHtml({ id: 'p1', title: 'Игра', handle: 'me', category: 'games', comments: [], steam: { status: 'none' } })`, app.context);
  assert.match(hub, /aria-selected="true" class="on"[^>]*data-tab="steam" aria-label="Steam"/, 'tabs keep their names for screen readers while they show only icons');
  assert.match(hub, /<div class="hub-name">[\s\S]*?<b>Пульт автора<\/b>/, 'the panel has its name');
  assert.match(hub, /class="btn btn-grad btn-sm hub-apply" data-action="application"/, 'the application button is a compact one');
  const app2 = runInContext(`hubTab = 'steam'; projectHubHtml({ id: 'p2', title: 'Заметки', handle: 'me', category: 'apps', comments: [], steam: { status: 'none' } })`, app.context);
  assert.doesNotMatch(app2, /data-tab="steam"/, 'an app or a tool has no Steam tab');
  assert.match(app2, /aria-selected="true" class="on"[^>]*data-tab="feed"/, 'and falls back to the feed tab');
  const out = runInContext(`hubSteamHtml({ id: 'p3', title: 'Вышла', handle: 'me', category: 'games', comments: [], links: ['https://store.steampowered.com/app/10/'], steam: { status: 'released' } })`, app.context);
  assert.match(out, /Игра уже вышла в Steam/);
  assert.doesNotMatch(out, /data-action="hub-check"|data-action="application"/, 'a released game has no checklist to tick and no application');
  assert.match(out, /class="seg steam-steps locked"[\s\S]*?disabled/, 'the stage follows the Steam page');
});

test('the author calculator takes any typed number of sales; the slider follows to the nearest step', () => {
  const app = createApp();
  const html = runInContext(`calculator.copies = 5000; calculatorHtml()`, app.context);
  assert.match(html, /<input class="calc-num" data-calc="copies-out" name="calc-copies-num" type="text" inputmode="numeric"/, 'the sales number is a field');
  assert.equal(runInContext(`calculator.copies = 1234567; calcValues().gross`, app.context), runInContext('calculator.price', app.context) * 1234567);
  assert.equal(runInContext(`copiesStep(1234567)`, app.context), 9, 'past the last step the handle stays at the end');
  assert.equal(runInContext(`copiesStep(3000)`, app.context), 4, 'between steps it takes the nearer one');
});

test('the service is dotop: page title, the dock, and cloud labels from older agents still read short', () => {
  const app = createApp();
  assert.match(app.elements.get('#dock')?.innerHTML || runInContext('dock.innerHTML', app.context), /<span class="label">dotop<\/span>/);
  assert.equal(runInContext(`cloudEngineLabel('Облако ' + 'про' + '.стим · Claude') + '|' + cloudEngineLabel('Облако dotop · GPT')`, app.context), 'Claude|GPT', 'agents from before the rename still send the old name');
});

test('the inbox has folders: personal chats, financing requests with their card, and dotop', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'fan', name: 'Фан' }; remote = { config: {}, account: {}, me: { handle: 'fan' }, projects: [{ id: 'p1', title: 'Ровер', handle: 'author', summary: 'x', category: 'games' }], threads: [
    { id: 'author', handle: 'author', name: 'Автор', folder: 'funding', unread: 1, lastAt: 3, messages: [{ id: 'm1', from: 'me', text: 'Готов вложиться', project: 'p1', topic: 'funding', funding: { kind: 'investment', amount: 'medium' }, createdAt: 3 }] },
    { id: 'friend', handle: 'friend', name: 'Друг', folder: 'personal', unread: 0, lastAt: 2, messages: [{ id: 'm2', from: 'them', text: 'Привет', createdAt: 2 }] },
    { id: 'dotop', handle: 'dotop', name: 'dotop', official: true, folder: 'service', unread: 0, lastAt: 1, messages: [{ id: 'm3', from: 'them', text: 'Добро пожаловать', createdAt: 1 }] }] };`, app.context);
  const all = runInContext(`inboxFolder = 'all'; renderInbox('')`, app.context);
  assert.match(all, /class="seg inbox-folders"/);
  for (const label of ['Все', 'Личные', 'Финансирование', 'dotop']) assert.match(all, new RegExp(`aria-label="${label}" title="${label}"><svg`), 'each folder is an icon, its word the label');
  assert.doesNotMatch(all, /<span>Личные<\/span>/);
  assert.match(all, /data-folder="funding"[^>]*>.*?<i class="tab-count">1<\/i>/, 'unread requests are counted on their folder');
  const funding = runInContext(`inboxFolder = 'funding'; renderInbox('')`, app.context);
  assert.match(funding, /Автор/);
  assert.doesNotMatch(funding, /Друг|Добро пожаловать/);
  const chat = runInContext(`renderInbox('author')`, app.context);
  assert.match(chat, /<button class="bubble-deal" data-action="open-project" data-id="p1">.*Заявка на финансирование.*Инвестиции · \$1–10 тыс\. · «<span translate="no">Ровер<\/span>»/);
});

test('the feed draws only up to the post a tile opens and a few more, not everything the grid lined up', () => {
  const app = createApp();
  runInContext(`online = true; remote = { projects: Array.from({ length: 5 }, (_, index) => ({ id: 'r' + index, title: 'R' + index, handle: 'a', category: 'games', media: [] })) };
    feedOrder = { key: feedKey(), rounds: 9, done: false, adState: {}, entries: Array.from({ length: 60 }, (_, index) => ({ id: 'r' + (index % 5) })), drawn: 10 };`, app.context);
  assert.equal(runInContext('feedDrawCount()', app.context), 10, 'what it showed before');
  runInContext("feedJump = { id: 'r2', nth: 6 };", app.context);
  assert.equal(runInContext('feedDrawCount()', app.context), 32 + 1 + 8, 'up to the 7th r2 (entry 32) and eight after');
  runInContext('feedJump = null;', app.context);
  const tiles = runInContext("gridTilesHtml([{ id: 'r1' }])", app.context);
  assert.match(tiles, /<span class="grid-meta"><b><span translate="no">R1<\/span><\/b><small>Игры<\/small><\/span>/, 'title and category in every tile');
});

test('on a computer two buttons: vertical reels, and a grid button that steps 2 → 3 → 4 columns and over again', () => {
  const app = createApp();
  runInContext('globalThis.innerWidth = 1400; feedLayout = 1; gridColumns = 2;', app.context);
  const feed = runInContext('layoutButtonHtml()', app.context);
  assert.match(feed, /class="layout-switch" role="group" aria-label="Вид ленты"><button class="on" data-action="feed-reels" aria-pressed="true"/, 'reels on in the feed');
  assert.match(feed, /data-action="feed-grid-step" aria-pressed="false" aria-label="Сетка · 2 колонки"/);
  assert.match(feed, /class="top-layout" data-action="feed-layout"/, 'the phone keeps its single button');
  runInContext('feedLayout = 3;', app.context);
  const three = runInContext('layoutButtonHtml()', app.context);
  assert.match(three, /aria-label="Сетка · 3 колонки\. Нажми — мельче"/);
  assert.match(three, /<small>3<\/small>/);
  runInContext('feedLayout = 4;', app.context);
  assert.match(runInContext('layoutButtonHtml()', app.context), /aria-label="Сетка · 4 колонки\. Нажми — крупнее"/, 'the smallest grid goes back to the largest');
  assert.equal(runInContext('maxLayout()', app.context), 4, 'a wide window has room for 4 columns');
  runInContext('globalThis.innerWidth = 1700; feedLayout = 6;', app.context);
  assert.equal(runInContext('maxLayout()', app.context), 6, 'a wide screen fills its width with 6 columns');
  assert.match(runInContext('layoutButtonHtml()', app.context), /aria-label="Сетка · 6 колонок\. Нажми — крупнее"/);
  runInContext('feedLayout = 4;', app.context);
  assert.match(runInContext('layoutButtonHtml()', app.context), /Сетка · 4 колонки\. Нажми — мельче/, 'and 4 steps on to 5 there');
  runInContext('globalThis.innerWidth = 1400;', app.context);
  runInContext('globalThis.innerWidth = 800;', app.context);
  assert.equal(runInContext('maxLayout()', app.context), 3);
  assert.ok(runInContext('pinchVisual(0.5, 3)', app.context) > 0.9, 'and 3 is then the last step, with the rubber band');
});

test('a project card shows engines as marks with their name as a hint, and a short status beside the computer name', () => {
  const app = createApp();
  const workspace = `({ id: 'w1', name: 'demo', role: 'owner', present: true, device: { id: 'd1', name: 'MacBook Pro', online: false, lastSeen: Date.now() - 3 * 3600 * 1000,
    engines: [{ id: 'cloud', label: 'Облако dotop · Claude', ok: true }, { id: 'codex', label: 'Codex', ok: true }, { id: 'cloud-gpt', label: 'Облако dotop · GPT', ok: true }, { id: 'demo', label: 'Демо-движок', ok: true }] } })`;
  const card = runInContext(`workspaceCard(${workspace})`, app.context);
  assert.match(card, /<i class="ws-engine cloud" title="Облако dotop · Claude">/, 'a cloud engine is marked');
  assert.match(card, /<i class="ws-engine " title="Codex на этом компьютере">/);
  assert.match(card, /title="Облако dotop · GPT"/);
  assert.doesNotMatch(card, /Демо-движок/, 'the demo engine is not listed');
  assert.match(card, /<span class="ws-device">MacBook Pro<\/span><span class="ws-seen " title="не в сети · был [^"]+">не в сети<\/span>/, 'when it was last seen goes to the tooltip');
});

test('the 3×3 and 4×4 grid icons are filled cells, so their gaps stay visible at button size', () => {
  const app = createApp();
  for (const name of ['grid9', 'grid16']) {
    const svg = runInContext(`icon('${name}')`, app.context);
    assert.match(svg, /<g fill="currentColor" stroke="none">/, `${name} is filled, not outlined`);
    assert.equal((svg.match(/<rect /g) || []).length, name === 'grid9' ? 9 : 16);
  }
});

test('photos are written as WebP where the browser can, and as JPEG where it hands back something else', async () => {
  const canvasLike = writes => ({ calls: [], toBlob(done, type, quality) { this.calls.push(`${type} ${quality}`); done({ type: type === 'image/webp' && !writes ? 'image/png' : type, size: 1 }); } });
  const chrome = createApp();
  const webp = canvasLike(true);
  assert.equal((await runInContext('canvasToPhoto', chrome.context)(webp, 0.85)).type, 'image/webp');
  assert.deepEqual(webp.calls, ['image/webp 0.85']);
  const safari = createApp();
  const first = canvasLike(false);
  assert.equal((await runInContext('canvasToPhoto', safari.context)(first, 0.8)).type, 'image/jpeg', 'Safari gives a PNG for WebP: JPEG instead');
  assert.deepEqual(first.calls, ['image/webp 0.8', 'image/jpeg 0.8']);
  const second = canvasLike(false);
  await runInContext('canvasToPhoto', safari.context)(second, 0.8);
  assert.deepEqual(second.calls, ['image/jpeg 0.8'], 'and it does not try WebP again');
});

test('a post shows its two newest updates as compact rows with «Все»; the page of all updates has roomy rows and no second way back', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [
    { id: 'one', handle: 'a', title: 'Один', updates: [{ id: 'u1', title: 'Первое', text: 'Текст', kind: 'small', createdAt: Date.now() }] },
    { id: 'many', handle: 'a', title: 'Много', updates: [
      { id: 'u3', title: 'Третье', text: 'Новое', kind: 'major', capsule: '/uploads/cap.png', createdAt: Date.now() },
      { id: 'u2', title: 'Второе', blocks: [{ type: 'heading', text: 'Второе' }, { type: 'image', url: '/uploads/shot.png' }, { type: 'text', text: 'Старое' }], kind: 'patch', createdAt: Date.now() - 864e5 },
      { id: 'u1', title: 'Первое', text: 'Самое старое', kind: 'small', createdAt: Date.now() - 2 * 864e5 }
    ] }
  ] };`, app.context);
  const one = runInContext(`updatesHtml(projectById('one'))`, app.context);
  assert.match(one, /class="upd-row " data-action="open-update" data-id="one" data-update="u1"/);
  assert.doesNotMatch(one, /updates-all/, 'one update: nothing more to open');
  const many = runInContext(`updatesHtml(projectById('many'))`, app.context);
  assert.deepEqual([...many.matchAll(/data-action="open-update" data-id="many" data-update="(u\d)"/g)].map(match => match[1]), ['u3', 'u2'], 'the two newest');
  assert.match(many, /<img class="upd-thumb" src="[^"]*shot\.png"/, 'the first picture inside an update is its thumbnail');
  assert.match(many, /<span class="upd-lead">Старое<\/span>/, 'the start of the text, without the title');
  assert.match(many, /class="text-link updates-all" data-action="updates-more" data-id="many" aria-label="Все обновления: 3">Все/);
  assert.doesNotMatch(many, /Самое старое|updates-fog|class="update /);
  runInContext(`openUpdatesPage('many')`, app.context);
  const page = runInContext('modal.innerHTML', app.context);
  assert.deepEqual([...page.matchAll(/class="upd-row roomy(?: has-art)?" data-action="open-update" data-id="many" data-update="(u\d)"/g)].map(match => match[1]), ['u3', 'u2', 'u1'], 'all of them, newest first');
  assert.match(page, /class="upd-row roomy has-art" data-action="open-update" data-id="many" data-update="u3"[^>]*><img class="upd-art" src="[^"]*cap\.png"/, 'the capsule fills the row behind the words');
  assert.match(page, /data-update="u2"[^>]*><span class="upd-mark">/, 'no capsule: the kind\'s mark on the left, not the picture inside');
  assert.equal([...page.matchAll(/data-action="post-back" data-id="many"/g)].length, 1, 'one way back, at the top');
  assert.equal(runInContext('modal.dataset.kind', app.context), 'updates-page');
});

test('the post\'s main button says what the web version is and has a compact copy first in the row of actions', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [
    { id: 'game', handle: 'a', title: 'Игра', category: 'games', demo: 'https://a.github.io/game/' },
    { id: 'site', handle: 'a', title: 'Сайт', category: 'apps', platforms: ['web'], demo: 'https://a.github.io/site/' },
    { id: 'tool', handle: 'a', title: 'Утилита', category: 'tools', platforms: ['web'], demo: 'https://a.github.io/tool/' },
    { id: 'plain', handle: 'a', title: 'Без демо', category: 'games' }
  ] };`, app.context);
  const cta = id => runInContext(`postCtaHtml(projectById('${id}'))`, app.context);
  assert.match(cta('game'), /store-cta" data-action="play-demo" data-id="game"><svg[^>]*>.*<\/svg> Играть в браузере/);
  assert.equal(runInContext(`demoKind(projectById('game')).icon`, app.context), 'gamepad');
  assert.equal(runInContext(`demoKind(projectById('site')).icon`, app.context), 'globe');
  assert.equal(runInContext(`demoKind(projectById('tool')).icon`, app.context), 'code');
  const actions = runInContext(`postActionsHtml(projectById('game'))`, app.context);
  assert.match(actions, /class="post-actions has-cta" data-post-actions="game" style="--n:4"><button class="btn btn-grad pact-cta" data-action="play-demo" data-id="game">/, 'the compact copy comes first');
  assert.doesNotMatch(runInContext(`postActionsHtml(projectById('plain'))`, app.context), /pact-cta|has-cta/);
  assert.match(runInContext(`cardCtaHtml(projectById('site'))`, app.context), /<span>Открыть<\/span>/);
});

test('while a demo plays, Space typed on the page goes to the game and the frame takes the focus back', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'm' }; remote = { projects: [{ id: 'game', handle: 'a', title: 'Игра', category: 'games', demo: 'https://a.github.io/game/', comments: [] }] };`, app.context);
  const sent = [];
  let focused = 0;
  const frame = { src: 'https://a.github.io/game/', addEventListener() {}, focus() { focused += 1; }, contentWindow: { postMessage: (message, origin) => sent.push({ message, origin }) } };
  app.elements.get('#modal').querySelector = selector => (selector === '.player-frame iframe' ? frame : null);
  runInContext(`openPlayer('game')`, app.context);
  focused = 0;
  const press = (type, key, target = { tagName: 'BUTTON', closest: () => ({}) }) => {
    const event = { type, key, code: key === ' ' ? 'Space' : key, repeat: false, target, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} };
    for (const listener of app.documentListeners.get(type) || []) listener(event);
    return event;
  };
  const down = press('keydown', ' ');
  assert.equal(down.prevented, true, 'Space does not press the bar button the mouse clicked last');
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0])), { message: { type: 'dotop:key', event: 'keydown', key: ' ', code: 'Space', repeat: false }, origin: 'https://a.github.io' });
  assert.equal(focused, 1);
  press('keyup', ' ');
  assert.equal(sent[1].message.event, 'keyup');
  assert.equal(press('keydown', 'Enter').prevented, false, 'Enter on a focused button still presses it');
  assert.equal(press('keydown', ' ', { tagName: 'TEXTAREA' }).prevented, false, 'typing in a field stays typing');
  assert.equal(press('keydown', 'Escape').prevented, false, 'Escape still closes the player');
  app.windowListeners.get('message')({ source: {}, data: { type: 'dotop:escape' } });
  assert.equal(app.elements.get('#modal').open, true, 'another window cannot close the player');
  app.windowListeners.get('message')({ source: frame.contentWindow, data: { type: 'dotop:escape' } });
  assert.equal(app.elements.get('#modal').open, false, 'Escape inside the game closes the player');
  runInContext(`dialogContext = null`, app.context);
  assert.equal(press('keydown', ' ').prevented, false, 'with the player closed the page has its keys');
  assert.equal(sent.length, 2);
});

test('a running task whose project left the list stops counting, for the orb and the lock screen alike', () => {
  const app = createApp();
  runInContext(`agentRuns.clear(); agentRuns.set('t1', { id: 't1', workspaceId: 'w1', name: 'Игра', status: 'running', startedAt: 1 }); agentRuns.set('t2', { id: 't2', workspaceId: 'w2', name: 'Сайт', status: 'running', startedAt: 1 })`, app.context);
  runInContext(`reconcileAgentRuns([{ id: 'w1', lastTask: { id: 't1', status: 'running' } }], 1000)`, app.context);
  assert.equal(runInContext(`agentRuns.has('t1')`, app.context), true, 'a project still in the list keeps its run');
  assert.equal(runInContext(`agentRuns.has('t2')`, app.context), false, 'the share was taken back: no news of it will come');
  assert.deepEqual(JSON.parse(runInContext(`JSON.stringify(lockTasks().map(task => task.name))`, app.context)), ['Игра']);
  runInContext(`agentRuns.set('t3', { id: 't3', workspaceId: 'w3', status: 'running', startedAt: 5000 }); reconcileAgentRuns([], 1000)`, app.context);
  assert.equal(runInContext(`agentRuns.has('t3')`, app.context), true, 'a list asked for before the run began knows nothing of it');
});

test('reading a task chat back folds the bars; at the top of the page they are there again', () => {
  const app = createApp();
  const scrollTo = (y, from) => JSON.parse(runInContext(`document.documentElement = { scrollHeight: 6000 }; window.innerHeight = 800; chatView.lastY = ${from}; window.scrollY = ${y}; onChatScroll(); JSON.stringify(chatView.reading)`, app.context));
  assert.equal(scrollTo(3000, 3100), true, 'reading back, far from the end');
  assert.equal(scrollTo(2000, 2100), true);
  assert.equal(scrollTo(60, 140), false, 'the top of the page: tabs and header again');
  assert.equal(scrollTo(5180, 5000), false, 'the end of the chat');
});

test('a post on a wide screen: its page, updates and comments sit in the grid of its media, beside its head', () => {
  const app = createApp();
  app.navigate('#/project/forest-light');
  const post = app.elements.get('#modal').innerHTML;
  const top = post.indexOf('<div class="store-top">');
  assert.ok(top >= 0);
  // Where the grid closes: its own </div>, counting the divs opened inside it.
  let depth = 0;
  let end = -1;
  for (const match of post.slice(top).matchAll(/<div\b|<\/div>/g)) {
    depth += match[0] === '</div>' ? -1 : 1;
    if (!depth) { end = top + match.index; break; }
  }
  for (const part of ['<div class="store-head">', '<div class="store-page">', '<div class="store-foot">']) {
    const at = post.indexOf(part);
    assert.ok(at > top && at < end, `${part} inside the grid`);
  }
});

test('ИИ-мир: home stays chosen in the bottom bar on a project; no folder picker where the browser has none; the header’s «Новый проект» is for phones', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'dev3', name: 'Дев' }; remote = { projects: [] };
    ai.workspaces = [{ id: 'w1', name: 'game', role: 'owner', present: true, device: { id: 'd1', name: 'Mac', online: true, platform: 'darwin arm64', engines: [] }, taskCount: 0 }];`, app.context);
  app.navigate('#/ai/w/w1');
  assert.match(app.elements.get('#dock').innerHTML, /<a class="dock-item active" href="#\/ai"/);
  app.navigate('#/ai');
  assert.match(app.elements.get('main').innerHTML, /<span class="section-actions phone-only"><button class="btn btn-grad btn-sm" data-action="guide">/);
  runInContext(`ai.workspaces = []; me = null;`, app.context);
  runInContext('render()', app.context);
  const hero = app.elements.get('main').innerHTML;
  assert.match(hero, /class="ai-hero"/);
  assert.doesNotMatch(hero, /href="#\/ai\/editor"/, 'Safari and phones cannot pick a folder');
});

test('the post menu: everyday actions as tiles, then the feed, a note and complaints in their own groups', () => {
  const app = createApp();
  runInContext(`remote = { projects: [projectById('forest-light')], userMap: new Map() }; online = true; me = { handle: 'nika', name: 'Ника' };`, app.context);
  runInContext(`openPostMenu('forest-light')`, app.context);
  const menu = app.elements.get('#modal').innerHTML;
  assert.match(menu, /class="menu-quick" style="--n:4">.*data-action="copy-link".*data-action="repost".*href="#\/inbox\/markv".*data-action="watch".*<\/div><div class="menu-list">/, 'four tiles above the list');
  const groups = menu.split('class="menu-group"').slice(1);
  assert.ok(groups.length >= 3, 'feed, note and complaints apart');
  assert.match(groups[0], /data-action="not-interested".*data-action="feed-prefs"/, 'the feed group ends with its settings');
  assert.match(groups.at(-1), /data-action="report".*data-action="block"/, 'complaints together, last');
  runInContext(`online = false; me = null; remote = null;`, app.context);
  runInContext(`openPostMenu('forest-light')`, app.context);
  const offline = app.elements.get('#modal').innerHTML;
  assert.doesNotMatch(offline, /menu-quick/, 'no tiles for one action');
  assert.match(offline, /class="menu-group"><button class="menu-item " data-action="copy-link"/, 'the link opens the list');
});

test('a switch moves its mark to the new pick: the pill slides as a copy, the underline from the old place', () => {
  const app = createApp();
  const played = [];
  const item = (left, on) => ({
    classList: { contains: name => on && name === 'on' },
    getBoundingClientRect: () => ({ left, top: 0, width: 60, height: 30 }),
    animate(frames, options) { played.push({ who: left, frames, options }); return {}; },
    querySelector: () => null
  });
  let items = [item(0, true), item(70, false)];
  const bar = { querySelectorAll: () => items, getBoundingClientRect: () => ({ left: 0, top: 0 }), style: {}, querySelector: () => null, prepend() {} };
  let underline = false;
  app.context.getComputedStyle = (element, pseudo) => {
    const on = element.classList?.contains('on');
    if (pseudo) return { content: pseudo === '::after' && underline && on ? '""' : 'none' };
    if (element === bar) return { position: 'static' };
    return { flexGrow: '1', backgroundColor: on ? 'white' : 'gray', backgroundImage: 'none', boxShadow: 'none', borderRadius: '99px', color: on ? 'black' : 'white' };
  };
  app.context.document.createElement = () => ({ style: {}, setAttribute() {}, remove() {}, animate(frames, options) { played.push({ who: 'ghost', frames, options }); return {}; } });
  app.context.slideBar = bar;
  runInContext(`slideTabs(slideBar, 'test:seg:0')`, app.context);
  assert.equal(played.length, 0, 'the first draw only remembers the pick');
  items = [item(0, false), item(70, true)];
  runInContext(`slideTabs(slideBar, 'test:seg:0')`, app.context);
  const ghost = played.find(entry => entry.who === 'ghost');
  assert.deepEqual([ghost.frames[0].left, ghost.frames.at(-1).left], ['0px', '70px'], 'the copy goes from the old pick to the new one');
  assert.equal(bar.style.position, 'relative');
  assert.ok(played.some(entry => entry.who === 70 && entry.frames[0].backgroundColor === 'transparent'), 'the real pill waits under the copy');

  played.length = 0;
  underline = true;
  items = [item(0, true), item(70, false)];
  runInContext(`slideTabs(slideBar, 'test:seg:0')`, app.context);
  const line = played.find(entry => entry.options?.pseudoElement === '::after');
  assert.equal(line.frames[0].transform, 'translateX(70px) scaleX(1.000)', 'the underline comes over from the right');

  runInContext(`forgetBars('test')`, app.context);
  assert.equal(runInContext(`tabsSeen.has('test:seg:0')`, app.context), false, 'a new sheet starts from what it shows');
});

test('what people write stays out of the English translation, the sample posts do not, and counts read right', () => {
  const app = createApp();
  assert.equal(runInContext(`ownText('Игра 2')`, app.context), '<span translate="no">Игра 2</span>', 'a title someone wrote');
  assert.equal(runInContext(`ownText('Лесной свет')`, app.context), 'Лесной свет', 'a sample post is the site\'s own line');
  assert.equal(runInContext(`ownText('')`, app.context), '');
  assert.match(runInContext(`blockHtml({ type: 'text', text: 'Мой текст' })`, app.context), /translate="no"/);
  const day = 864e5;
  assert.equal(runInContext(`timeAgo(Date.now() - ${day + 1000})`, app.context), 'вчера');
  assert.equal(runInContext(`timeAgo(Date.now() - ${2 * day + 1000})`, app.context), '2 дня назад');
  assert.equal(runInContext(`timeAgo(Date.now() - ${5 * day + 1000})`, app.context), '5 дней назад');
  app.navigate('#/steam/discussions');
  assert.match(app.elements.get('main').innerHTML, /\d+ (тема|темы|тем)</);
  assert.doesNotMatch(app.elements.get('main').innerHTML, /\b[2-4] тем</);
});

test('the underline under Лента, ИИ-мир and Steam stays put when the page draws again, and slides only to another section', () => {
  const app = createApp();
  const played = [];
  let left = 0;
  const bar = { style: {}, offsetWidth: 20, animate(frames, options) { played.push({ frames, options }); return {}; } };
  const active = { get offsetLeft() { return left; }, offsetWidth: 40 };
  const nav = { querySelector: selector => (selector === '.services-bar' ? bar : selector === 'a.active' ? active : null) };
  app.elements.get('#topbar').querySelector = selector => (selector === '.services' ? nav : null);
  runInContext('servicesBarX = null; servicesBarMove = null; placeServicesBar(); placeServicesBar(); placeServicesBar()', app.context);
  assert.equal(bar.style.transform, undefined, 'it rests under the word by CSS, not by a measured place');
  assert.equal(played.length, 0, 'drawing the same section again does not move it');
  left = 100;
  runInContext('placeServicesBar()', app.context);
  assert.equal(played.length, 1);
  assert.deepEqual(Array.from(played[0].frames, frame => frame.transform), ['translateX(-100px)', 'none'], 'from the section before to the new one');
  runInContext('placeServicesBar()', app.context);
  assert.equal(played.length, 2, 'a render in the middle of the slide goes on with it');
  assert.deepEqual(Array.from(played[1].frames, frame => frame.transform), ['translateX(-100px)', 'none']);
  runInContext('servicesBarMove.at -= 1000; placeServicesBar(); placeServicesBar()', app.context);
  assert.equal(played.length, 2, 'once there, it stays put');
});

test('the underline stands inside the link of the section on screen, so it is under the middle of the word in any language', () => {
  const app = createApp();
  const links = () => [...app.elements.get('#topbar').innerHTML.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].filter(([, attributes]) => !/top-bell/.test(attributes));
  for (const hash of ['#/feed', '#/steam', '#/steam/services']) {
    app.navigate(hash);
    const marked = links().filter(([, , inner]) => inner.includes('services-bar'));
    assert.equal(marked.length, 1, hash);
    assert.match(marked[0][1], /class="active"/, hash);
  }
});

test('«Помочь» is a place of its own: a button beside the grid opens it, inside there is the way back and no grid', () => {
  const app = createApp();
  app.navigate('#/feed');
  const top = () => app.elements.get('#topbar').innerHTML;
  runInContext("online = true; feedLayout = 3; renderChrome('feed', route()); online = false", app.context);
  assert.match(top(), /class="layout-controls">.*data-action="feed-help"/, 'its button is beside the switch of the grid');
  assert.doesNotMatch(/<nav class="services".*?<\/nav>/.exec(top())[0], /Помочь/, 'and not among the tabs');
  runInContext("applyFeedMode('help')", app.context);
  assert.match(top(), /class="top-back" data-action="feed-main"[^>]*>.*<span class="top-title">Помочь<\/span>/);
  assert.doesNotMatch(top(), /layout-controls|class="services"|mode-menu/, 'no grid, no tabs, no modes of the feed');
  assert.equal(runInContext('feedLayout', app.context), 1, 'the cards are whole');
  runInContext('setFeedLayout(3)', app.context);
  assert.equal(runInContext('feedLayout', app.context), 1, 'a pinch does not make it a grid');
  runInContext('leaveHelpFeed()', app.context);
  assert.equal(runInContext('feedMode', app.context), 'foryou');
  assert.equal(runInContext('feedLayout', app.context), 3, 'the feed is as it was left');
  assert.match(top(), /class="services"/);
});

test('the top bar of a project in ИИ-мир leads back to the projects', () => {
  const app = createApp();
  const top = () => app.elements.get('#topbar').innerHTML;
  app.navigate('#/ai');
  assert.doesNotMatch(top(), /top-back/, 'the list of projects is the first page');
  app.navigate('#/ai/w/w-1');
  assert.match(top(), /<a class="top-back" href="#\/ai" aria-label="К проектам"/);
});

test('the picker shows every cloud model: one that waits for a key opens the row of its key', () => {
  const app = createApp();
  const engines = [{ id: 'cloud', label: 'Облако dotop · Claude', ok: true }, { id: 'cloud-gpt', label: 'Облако dotop · GPT', ok: false, needsKey: true, note: 'GPT от dotop скоро' }, { id: 'cloud-deepseek', label: 'Облако dotop · DeepSeek', ok: false, note: 'скоро' }, { id: 'cloud-custom', label: 'Облако dotop · Своя модель', ok: false, note: 'Добавь адрес' }];
  const html = runInContext(`(() => { let shown = ''; const was = showDialog; showDialog = content => { shown = content; }; ai.details.set('w1', { id: 'w1', device: { name: 'iPhone', platform: 'phone', version: '0.24.0', engines: ${JSON.stringify(engines)} } }); openEnginePicker('w1'); showDialog = was; return shown; })()`, app.context);
  assert.match(html, /<button class="pick-tile +needs-key" data-action="own-keys-go" data-href="#\/ai\/connect\/pc" data-provider="gpt"[^>]*>.*?<b>GPT<\/b>/);
  assert.equal(html.match(/Своя модель|своя модель/g).length, 1, 'one\'s own model is named once: the card under the grid');
  assert.doesNotMatch(html, /Свои модели/, 'no heading that repeats the card');
});

test('pictures of the AI engines on a project card are cut to the round corners of their tile', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.ws-engine \{[^}]*overflow: hidden/);
  assert.match(css, /\.ws-engine > \* \{[^}]*border-radius: inherit/);
  assert.doesNotMatch(css, /#topbar \{[^}]*mask-image/, 'a mask on the bar itself would fade its words and icons too');
});

test('a switch that shows up or goes does not make the next one slide to the pick it already had', () => {
  const app = createApp();
  const played = [];
  const item = (href, left, on) => ({
    classList: { contains: name => on && name === 'on' },
    getAttribute: name => (name === 'href' ? href : null),
    getBoundingClientRect: () => ({ left, top: 0, width: 60, height: 30 }),
    animate(frames, options) { played.push({ frames, options }); return {}; },
    querySelector: () => null
  });
  const bar = (label, items) => ({ classList: ['seg'], getAttribute: name => (name === 'aria-label' ? label : null), matches: () => false, querySelectorAll: () => items, getBoundingClientRect: () => ({ left: 0, top: 0 }), style: {}, querySelector: () => null, prepend() {} });
  app.context.getComputedStyle = element => ({ flexGrow: '1', backgroundColor: element.classList?.contains?.('on') ? 'white' : 'gray', backgroundImage: 'none', boxShadow: 'none', borderRadius: '99px', color: 'white', content: 'none', position: 'static' });
  app.context.document.createElement = () => ({ style: {}, setAttribute() {}, remove() {}, animate(frames, options) { played.push({ frames, options }); return {}; } });
  const first = bar('Период', [item('#a', 0, true), item('#b', 70, false)]);
  const second = bar('Сортировка', [item('#c', 0, false), item('#d', 70, true)]);
  let bars = [first, second];
  app.context.slideRoot = { querySelectorAll: () => bars };
  runInContext('slideBars(slideRoot)', app.context);
  bars = [second];
  runInContext('slideBars(slideRoot)', app.context);
  assert.equal(played.length, 0, 'the second switch kept its pick');
  second.querySelectorAll = () => [item('#c', 0, true), item('#d', 70, false)];
  runInContext('slideBars(slideRoot)', app.context);
  assert.ok(played.length > 0, 'a real change of pick still slides');
});

test('closing what is on top of a post takes away that layer only, in the same sheet: no flash of the feed, no second opening', () => {
  const app = createApp();
  const modal = app.elements.get('#modal');
  runInContext(`projectById('forest-light').updates = [{ id: 'u2', title: 'Второе обновление', kind: 'minor', createdAt: Date.now(), blocks: [] }, { id: 'u1', title: 'Первое обновление', kind: 'minor', createdAt: Date.now() - 1000, blocks: [] }]`, app.context);
  let opened = 0;
  let closed = 0;
  const { showModal, close } = modal;
  modal.showModal = function () { opened += 1; showModal.call(this); };
  modal.close = function () { closed += 1; close.call(this); };
  // The browser's history: a step goes on top, «back» takes it away and says so with hashchange.
  const visits = ['#/feed'];
  app.context.history.back = () => { visits.pop(); app.navigate(visits.at(-1)); };
  const step = hash => { runInContext(`stepInto(${JSON.stringify(hash)})`, app.context); visits.push(hash); app.navigate(hash); };
  const press = (action, data = {}) => app.dispatch('click', { dataset: { action, ...data }, closest(selector) { return selector === '[data-action]' ? this : null; } });

  step('#/project/forest-light');
  assert.equal(opened, 1);
  assert.match(modal.innerHTML, /Лесной свет/);
  modal.scrollTop = 640;
  step('#/project/forest-light/updates');
  assert.match(modal.innerHTML, /Все обновления/);
  assert.equal(modal.scrollTop, 0, 'a new page opens at its top');
  step('#/project/forest-light/update/u1');
  assert.match(modal.innerHTML, /Первое обновление/);
  assert.deepEqual([opened, closed], [1, 0], 'the steps forward swap the page inside the open sheet');

  press('close-modal');
  assert.equal(app.context.location.hash, '#/project/forest-light/updates', 'closing the update goes back one step');
  assert.match(modal.innerHTML, /Все обновления/);
  press('close-modal');
  assert.equal(app.context.location.hash, '#/project/forest-light');
  assert.match(modal.innerHTML, /Лесной свет/);
  assert.equal(modal.scrollTop, 640, 'the post comes back where it was read');
  assert.deepEqual([opened, closed, modal.open], [1, 0, true], 'the sheet never closed on the way back');

  press('share', { id: 'forest-light' });
  assert.match(modal.innerHTML, /Поделиться/);
  modal.scrollTop = 0;
  press('close-modal');
  assert.match(modal.innerHTML, /Лесной свет/, 'a sheet opened from the post closes back to the post, not to the feed');
  assert.equal(modal.scrollTop, 640);
  assert.equal(app.context.location.hash, '#/project/forest-light');
  assert.deepEqual([opened, closed], [1, 0]);

  press('share', { id: 'forest-light' });
  app.context.history.back();
  assert.equal(modal.open, false, 'the browser\'s own «back» to the feed still closes everything');
  assert.equal(closed, 1);

  step('#/project/forest-light');
  step('#/project/forest-light/updates');
  press('post-back', { id: 'forest-light' });
  assert.equal(app.context.location.hash, '#/project/forest-light', '«back» on the updates page');
  assert.match(modal.innerHTML, /Лесной свет/);
  press('close-modal');
  assert.equal(modal.open, false, 'the post itself is the last layer: closing it closes the sheet');
  assert.equal(app.context.location.hash, '#/feed');
  assert.deepEqual([opened, closed], [2, 2]);
});

test('the admin page draws its visitors for every period, hour by hour and day by day', async () => {
  const { createVisits } = await import('../server/visits.mjs');
  const D = {};
  let time = Date.UTC(2026, 11, 5, 10);
  const visits = createVisits({ D, save: () => {}, now: () => time });
  const agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const page = ip => ({ ip, agent, languages: 'ru-RU', site: 'same-origin', origin: 'https://dotop.app', hosts: ['dotop.app'], country: 'MD', device: 'phone' });
  const proof = (id, extra = {}) => ({ id: `visitor-${String(id).padStart(12, '0')}`, moved: true, shown: 2000, langs: 1, screen: [393, 852], ...extra });
  visits.hit(page('203.0.113.1'), proof(1, { ref: 'www.google.com', entry: 'project' }));
  visits.hit(page('203.0.113.2'), proof(2, { utm: 'tiktok' }));
  visits.hit({ ...page('203.0.113.3'), agent: 'curl/8.4.0' }, proof(3));
  time += 864e5;
  visits.hit(page('203.0.113.1'), proof(1, { ref: 't.me' }));
  const app = createApp();
  for (const period of ['today', 'yesterday', '24h', '7d', '30d', '90d']) {
    app.context.visitData = visits.view(period, { signups: () => 1, online: 2 });
    const html = runInContext(`adminState.visitPeriod = ${JSON.stringify(period)}; adminVisitsHtml(visitData)`, app.context);
    assert.match(html, /Посетители/, period);
    assert.match(html, /aria-selected="true"[^>]*data-period="[^"]+"/, period);
    assert.match(html, /Молдова|Moldova/, period);
    assert.match(html, /Отсеяно ботов/, period);
    assert.doesNotMatch(html, /undefined|NaN/, period);
  }
  app.context.visitData = visits.view('7d');
  const week = runInContext("adminState.visitPeriod = '7d'; adminVisitsHtml(visitData)", app.context);
  assert.match(week, /google\.com/);
  assert.match(week, /tiktok/);
  assert.match(week, /Когда заходят/);
});

test('chat messages: one\'s own can be changed for an hour and deleted, «изменено» shows, the edit bar replaces the reply bar', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'fan', name: 'Фан' }; remote = { config: {}, account: {}, me: { handle: 'fan' }, projects: [], threads: [
    { id: 'friend', handle: 'friend', name: 'Друг', folder: 'personal', unread: 0, lastAt: Date.now(), messages: [
      { id: 'old', from: 'me', text: 'Давно', createdAt: Date.now() - 2 * 3600e3 },
      { id: 'theirs', from: 'them', text: 'Привет', createdAt: Date.now() - 60e3 },
      { id: 'fresh', from: 'me', text: 'Првиет', edited: true, createdAt: Date.now() - 60e3 },
      { id: 'sticker', from: 'me', text: '', sticker: 'gg', createdAt: Date.now() } ] }] };`, app.context);
  app.navigate('#/inbox/friend');
  const actions = id => runInContext(`messageActions({ dataset: { msg: '${id}' } }).map(([action]) => action).join(',')`, app.context);
  assert.match(actions('fresh'), /msg-edit/, 'a message sent a minute ago can be changed');
  assert.doesNotMatch(actions('old'), /msg-edit/, 'after an hour «Изменить» is gone');
  assert.doesNotMatch(actions('theirs'), /msg-edit/, 'someone else\'s message cannot be changed');
  assert.doesNotMatch(actions('sticker'), /msg-edit/, 'a sticker has no words to change');
  for (const id of ['fresh', 'old', 'theirs']) assert.match(actions(id), /msg-delete/, 'any message can be deleted');
  const chat = runInContext(`renderInbox('friend')`, app.context);
  assert.match(chat, /<span class="msg-edited">изменено<\/span>/);
  assert.equal((chat.match(/msg-edited/g) || []).length, 1, 'only the changed message says so');
  runInContext(`chatEdit = { threadId: 'friend', id: 'fresh', text: 'Првиет' }`, app.context);
  assert.match(runInContext(`chatReplyBarHtml(threadById('friend'))`, app.context), /chat-edit-bar.*Изменение сообщения.*Првиет.*data-action="msg-edit-cancel"/);
  app.navigate('#/feed');
  assert.equal(runInContext('chatEdit', app.context), null, 'leaving the chat ends the edit');
});

test('the delete menu offers «у всех» only for one\'s own message', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'fan', name: 'Фан' }; remote = { config: {}, account: {}, me: { handle: 'fan' }, projects: [], threads: [
    { id: 'friend', handle: 'friend', name: 'Друг', unread: 0, lastAt: 1, messages: [{ id: 'mine', from: 'me', text: 'Моё', createdAt: 1 }, { id: 'theirs', from: 'them', text: 'Чужое', createdAt: 2 }] }] };`, app.context);
  const menu = id => runInContext(`(() => { const shown = []; const host = { panels: null, innerHTML: '', open: false, showModal() { this.open = true; }, setAttribute() {}, addEventListener() {}, querySelector: () => null }; commentMenuHost = host; openMessageDelete('friend', '${id}'); return host.innerHTML; })()`, app.context);
  const own = menu('mine');
  assert.match(own, /data-for="all"[^>]*>.*Удалить у всех/);
  assert.match(own, /data-for="me"/);
  const theirs = menu('theirs');
  assert.doesNotMatch(theirs, /data-for="all"/);
  assert.match(theirs, /Удалить у себя/);
});

test('loading: each screen has its skeleton, pictures come blurred from the small copy first', () => {
  const app = createApp();
  const skeleton = hash => runInContext(`location.hash = '${hash}'; routeSkeleton()`, app.context);
  assert.match(skeleton('#/feed'), /skel-feed/);
  assert.match(skeleton('#/project/x'), /skel-feed/);
  assert.match(skeleton('#/inbox'), /skel-list/);
  assert.match(skeleton('#/inbox/friend'), /skel-chat/);
  assert.match(skeleton('#/u/someone'), /skel-profile/);
  assert.match(skeleton('#/activity'), /skel-list/);
  assert.match(runInContext(`skeletonHtml('post')`, app.context), /role="status" aria-busy="true".*skel-post/);
  const two = runInContext(`mediaHtml({ type: 'image', url: '/uploads/big.webp', thumb: '/uploads/small.webp', focus: [30, 70] }, 'Игра', 'feed')`, app.context);
  assert.match(two, /class="scene photo upload blur-up has-low"><img style="[^"]+" class="low" src="\/uploads\/small.webp"[^>]*><img style="[^"]+" class="full" src="\/uploads\/big.webp"/, 'the small copy below, the full picture over it, both keep the chosen point');
  assert.match(runInContext(`mediaHtml({ type: 'image', url: '/uploads/big.webp', thumb: '/uploads/small.webp' }, 'Игра', 'still')`, app.context), /src="\/uploads\/small.webp"/, 'a thumbnail takes the small copy alone');
  assert.doesNotMatch(runInContext(`mediaHtml({ type: 'image', url: '/uploads/big.webp', thumb: '/uploads/small.webp' }, 'Игра', 'still')`, app.context), /big.webp/);
  assert.match(runInContext(`mediaHtml({ type: 'image', url: '/uploads/big.webp' }, 'Игра', 'feed')`, app.context), /blur-up "><img class="full"/, 'without a small copy the place shimmers until the picture is here');
  assert.match(runInContext(`offlineHtml()`, app.context), /Нет связи.*data-action="net-retry"/);
});

test('an open chat takes an edit, a removal and a new message in place: no redraw, no blink', async () => {
  const app = createApp();
  assert.deepEqual(JSON.parse(runInContext(`JSON.stringify(chatPatchPlan(new Map([['a', '1'], ['b', '2'], ['c', '3']]), [['a', '1'], ['b', '2*'], ['d', '4']]))`, app.context)),
    { remove: ['c'], update: ['b'], add: [{ id: 'd', after: 'b' }] });
  runInContext(`online = true; me = { handle: 'fan', name: 'Фан' }; remote = { config: {}, account: {}, me: { handle: 'fan' }, projects: [], threads: [
    { id: 'friend', handle: 'friend', name: 'Друг', unread: 0, lastAt: 3, messages: [
      { id: 'm1', from: 'them', text: 'Привет', createdAt: 1 }, { id: 'm2', from: 'me', text: 'Првиет', createdAt: 2 }, { id: 'm3', from: 'me', text: 'Лишнее', createdAt: 3 }] }] };`, app.context);
  app.navigate('#/inbox/friend');
  const drawn = app.elements.get('main').innerHTML;
  assert.match(drawn, /data-shell="friend\|Друг\|0\|0\|0"/);
  // The page as the browser holds it: the chat log with one row per message.
  runInContext(`
    var fakeRow = (id, html = '') => {
      const classes = new Set(html.match(/class="msg-row ([^"]*)"/)?.[1].split(' ') || []);
      const row = { dataset: { msg: id }, html, isConnected: true,
        classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: name => classes.delete(name), contains: name => classes.has(name), list: classes },
        getBoundingClientRect: () => ({ top: 100, bottom: 160 }),
        replaceWith(next) { fakeLog.rows[fakeLog.rows.indexOf(row)] = next; row.isConnected = false; },
        after(next) { fakeLog.rows.splice(fakeLog.rows.indexOf(row) + 1, 0, next); },
        remove() { fakeLog.rows.splice(fakeLog.rows.indexOf(row), 1); row.isConnected = false; } };
      return row;
    };
    var fakeLog = { rows: [], querySelectorAll: () => fakeLog.rows.slice(), prepend(next) { fakeLog.rows.unshift(next); } };
    fakeLog.rows = [...chatDrawn.rows.keys()].map(id => fakeRow(id, chatDrawn.rows.get(id)));
    var fakePage = { dataset: { shell: chatShellKey(threadById('friend')) }, querySelector: selector => selector === '.chat-log' ? fakeLog : null };
    main.querySelector = selector => selector === '.chat-page' ? fakePage : null;
    document.createElement = () => ({ set innerHTML(html) { this.made = fakeRow(html.match(/data-msg="([^"]+)"/)?.[1] || '', html); }, get firstElementChild() { return this.made; } });
  `, app.context);
  // The other person (or this page's own live event) brings: m2 changed, m3 removed, m4 new.
  runInContext(`remote.threads[0].messages = [
    { id: 'm1', from: 'them', text: 'Привет', createdAt: 1 }, { id: 'm2', from: 'me', text: 'Привет', edited: true, createdAt: 2 }, { id: 'm4', from: 'them', text: 'Как дела?', createdAt: 4 }];
    redrawPage();`, app.context);
  assert.equal(app.elements.get('main').innerHTML, drawn, 'the chat is not drawn again');
  const rows = () => runInContext(`fakeLog.rows.map(row => row.dataset.msg + (row.classList.contains('leaving') ? ':leaving' : '') + (row.classList.contains('still') ? ':still' : '')).join(',')`, app.context);
  assert.equal(rows(), 'm1,m2:still,m4,m3:leaving', 'the edited bubble is swapped without its entrance animation, the new one comes right after it, the removed one fades below');
  assert.match(runInContext(`fakeLog.rows[1].html`, app.context), /msg-edited">изменено/);
  await new Promise(resolve => setTimeout(resolve, 260));
  assert.equal(rows(), 'm1,m2:still,m4', 'after its fade the removed message is gone');
  // Nothing new: nothing moves.
  runInContext('redrawPage()', app.context);
  assert.equal(rows(), 'm1,m2:still,m4');
  assert.equal(app.elements.get('main').innerHTML, drawn);
});

test('an open question of the AI: 1–9 pick its options, not while typing an own answer or with a sheet open', () => {
  const app = createApp();
  const inputs = [{ type: 'radio', checked: false, focus() {} }, { type: 'radio', checked: false, focus() {} }];
  app.context.askForm = { querySelector: selector => (selector === '.ask-q' ? { querySelectorAll: inner => (inner === '.ask-option input:not(:disabled)' ? inputs : []) } : null) };
  runInContext(`{ const own = document.querySelector; document.querySelector = selector => selector === 'main form.tstep.ask.open[data-ask-form]' ? askForm : own(selector); }`, app.context);
  const pick = runInContext('pickAskOption', app.context);
  const body = { tagName: 'BODY', closest: () => null };
  const press = (key, target = body, extra = {}) => { let prevented = false; const done = pick({ key, target, preventDefault() { prevented = true; }, ...extra }); return { done, prevented }; };
  assert.deepEqual(press('2'), { done: true, prevented: true });
  assert.deepEqual(inputs.map(input => input.checked), [false, true], 'the second option is chosen');
  assert.equal(press('3').done, false, 'there is no third option');
  assert.equal(press('a').done, false);
  assert.equal(press('1', { tagName: 'INPUT', type: 'text', closest: () => null }).done, false, 'typing an own answer');
  assert.equal(press('1', body, { metaKey: true }).done, false, 'a shortcut with ⌘ is not a pick');
  assert.equal(press('1', { tagName: 'INPUT', type: 'radio', closest: () => null }).done, true, 'from an option itself the keys still pick');
  app.elements.get('#modal').open = true;
  assert.equal(press('2').done, false, 'a sheet over the page takes the keys');
});

test('grid tiles: why to look and what is inside in their corners, one «Сохранить» moved onto the tile under the mouse', () => {
  const app = createApp();
  const now = Date.now();
  const old = now - 30 * 864e5;
  runInContext(`online = true; remote = { projects: [
    { id: 'n1', title: 'Новый', handle: 'a', category: 'games', createdAt: ${now - 3600e3}, media: [{ type: 'image', url: '/uploads/1.jpg' }, { type: 'image', url: '/uploads/2.jpg' }, { type: 'image', url: '/uploads/3.jpg' }] },
    { id: 'u1', title: 'Обновлённый', handle: 'a', category: 'apps', createdAt: ${old}, lastUpdateAt: ${now - 864e5}, media: [{ type: 'image', url: '/uploads/4.jpg' }] },
    { id: 't1', title: 'С тестом', handle: 'b', category: 'games', createdAt: ${now - 3600e3}, playtest: { open: true, bounty: 20 }, media: [{ type: 'video', url: '/uploads/v.mp4' }] },
    { id: 'o1', title: 'Старый', handle: 'a', category: 'tools', createdAt: ${old}, lastUpdateAt: ${old}, media: [] }
  ] };`, app.context);
  const tile = id => runInContext(`gridTilesHtml([{ id: '${id}' }])`, app.context);
  assert.match(tile('n1'), /<i class="tile-badge new">Новое<\/i><i class="tile-count" aria-hidden="true"><svg[^>]*><rect x="7\.5"[^>]*\/><path[^>]*\/><\/svg><b>3<\/b><\/i>/, 'a post of the last two days, with three photos');
  assert.match(tile('u1'), /<i class="tile-badge">Обновление<\/i>/, 'an old post with a fresh update');
  assert.doesNotMatch(tile('u1'), /tile-count/, 'one photo needs no count');
  const reward = runInContext('playtestReward({ bounty: 20 })', app.context);
  assert.match(tile('t1'), new RegExp(`<i class="tile-badge test"><svg[^>]*>.*?<\\/svg>Тест · ${reward}<\\/i>`), 'a test task that pays sparks comes before «Новое»');
  assert.doesNotMatch(tile('o1'), /tile-badge|tile-count/, 'an old post without photos has clean corners');
  assert.doesNotMatch(tile('o1'), /thumb-kind/, 'the kind left the line under the title for the corner');
  runInContext(`feedLayout = 2; feedOrder = { key: feedKey(), rounds: 1, done: true, adState: {}, entries: [{ id: 'n1' }] };`, app.context);
  assert.match(runInContext('renderFeed()', app.context), /<\/div><button class="grid-save" data-action="save" data-id="" tabindex="-1" hidden><svg/, 'one button for the whole grid, outside the tiles');
  runInContext(`state.saved = ['n1'];
    globalThis.save = { dataset: {}, style: {}, hidden: true, attrs: {}, on: false, classList: { toggle(name, on) { save.on = on; } }, setAttribute(name, value) { save.attrs[name] = value; } };
    globalThis.hovered = { dataset: { id: 'n1' }, offsetTop: 120, offsetLeft: 16, offsetWidth: 300, added: [], classList: { add(name) { hovered.added.push(name); } } };
    showGridSave({ querySelector: () => save }, hovered);`, app.context);
  const save = runInContext('save', app.context);
  assert.equal(save.dataset.id, 'n1');
  assert.deepEqual([save.style.top, save.style.left, save.hidden], ['120px', '316px', false], 'at the tile\'s top right corner, shown');
  assert.deepEqual([save.on, save.attrs['aria-pressed'], save.attrs['aria-label']], [true, 'true', 'Убрать из сохранённых'], 'a saved post shows it');
  assert.equal(runInContext("hovered.added.join(',')", app.context), 'hovered', 'the tile hides its count under the button');
  runInContext(`state.saved = []; paintGridSave(save);`, app.context);
  assert.deepEqual([save.on, save.attrs['aria-label']], [false, 'Сохранить']);
});

test('search: found in several topics, a switch with how many each holds narrows the list', () => {
  const app = createApp();
  runInContext(`online = true; remote = { projects: [
    { id: 'a1', title: 'Лесной путь', handle: 'a', category: 'games', media: [] },
    { id: 'a2', title: 'Лесной дом', handle: 'a', category: 'games', media: [] },
    { id: 'b1', title: 'Лесной учёт', handle: 'b', category: 'apps', media: [] },
    { id: 'c1', title: 'Звезда', handle: 'c', category: 'games', media: [] }
  ] }; search = 'Лесной';`, app.context);
  let html = runInContext('searchResults()', app.context);
  assert.match(html, /<div class="seg search-cats" role="group" aria-label="Темы"><button class="on" data-action="search-cat" data-cat="all" aria-pressed="true"><span>Все<\/span><small>3<\/small><\/button>/);
  assert.match(html, /data-cat="games" aria-pressed="false"><svg[^>]*>.*?<\/svg><span>Игры<\/span><small>2<\/small>/);
  assert.match(html, /data-cat="apps" aria-pressed="false"><svg[^>]*>.*?<\/svg><span>Приложения<\/span><small>1<\/small>/);
  assert.doesNotMatch(html, /data-cat="tools"/, 'a topic with nothing found is not offered');
  runInContext(`searchCategory = 'apps';`, app.context);
  html = runInContext('searchResults()', app.context);
  assert.match(html, /data-cat="apps" aria-pressed="true"/);
  assert.equal((html.match(/class="search-hit"/g) || []).length, 1, 'only what is in the chosen topic');
  assert.match(html, /data-id="b1"/);
  runInContext(`search = 'Звезда';`, app.context);
  html = runInContext('searchResults()', app.context);
  assert.doesNotMatch(html, /search-cats/, 'one topic needs no switch');
  assert.match(html, /data-id="c1"/, 'a topic with nothing left lets go');
  assert.equal(runInContext('searchCategory', app.context), 'all');
});

test('ИИ-мир asks to connect once, and the picker offers own keys and models as a row of its own', () => {
  const app = createApp();
  runInContext(`online = true; me = { handle: 'one', name: 'Один' }; remote = { config: {}, cloud: null }; ai.workspaces = []; ai.devices = [];`, app.context);
  const hub = runInContext('renderAiHub()', app.context);
  assert.equal((hub.match(/href="#\/ai\/connect"/g) || []).length, 1, 'one «Подключить» on an empty ИИ-мир');
  assert.match(hub, /class="ws-steps"/, 'the steps still say what comes next');
  let shown = '';
  runInContext(`ai.details.set('w1', { id: 'w1', device: { name: 'Mac', platform: 'mac', engines: [{ id: 'claude', label: 'Claude Code', ok: true }, { id: 'cloud', label: 'Claude', ok: true }, { id: 'cloud-deepseek', label: 'DeepSeek', ok: true }] } })`, app.context);
  app.context.showDialog = html => { shown = html; };
  runInContext(`openEnginePicker('w1')`, app.context);
  assert.match(shown, /<div class="pick-list"><button class="pick-row pick-own" data-action="own-keys-go" data-href="#\/ai\/connect\/pc">/);
  assert.match(shown, /<div class="pick-grid"><button class="pick-tile on /, 'the engines are tiles in a grid, the chosen one marked');
  assert.match(shown, /data-engine="claude"[^>]*><span class="tile-mark"><svg[^>]*><rect width="64" height="64" fill="#F4EFE6"/, 'Claude Code wears Claude\'s mark');
  assert.match(shown, /data-engine="cloud-deepseek"[^>]*><span class="tile-mark"><svg[^>]*><rect width="64" height="64" fill="#4D6BFE"/, 'DeepSeek wears its whale');
  runInContext(`ai.details.get('w1').device.engines.push({ id: 'cloud-gemini', label: 'Gemini', ok: false, note: 'Нужен свой ключ Gemini' }, { id: 'codex', label: 'Codex', ok: false, note: 'Нет входа' })`, app.context);
  runInContext(`openEnginePicker('w1')`, app.context);
  assert.match(shown, /class="pick-tile  needs-key" data-action="own-keys-go"[^>]*>[\s\S]*?нужен ключ/, 'a cloud model without a key opens the keys');
  assert.match(shown, /class="pick-tile  " disabled title="Codex — Нет входа"[^>]*>[\s\S]*?<small>нет входа<\/small>/, 'a program that cannot run is greyed with a short state');
  assert.match(shown, /<small class="pick-note why"><b>Codex<\/b> — Нет входа<\/small>/, 'and its whole reason is under the grid');
  runInContext(`ai.details.get('w1').device.engines.push({ id: 'cloud-custom', label: 'openrouter.ai · свой ключ', ok: true, models: [] })`, app.context);
  runInContext(`openEnginePicker('w1')`, app.context);
  assert.match(shown, /data-engine="cloud-custom"[^>]*><span class="tile-mark">[\s\S]*?<b>openrouter\.ai<\/b><small><svg[^]*?<\/svg>свой ключ<\/small>/, 'whose key it is moves to the small line');
  assert.doesNotMatch(shown, /pick-note"><a class="text-link inline"/, 'no small grey link for it any more');
});

test('Steam estimate is progressive and reconciles to the cent', () => {
  const { context } = createApp();
  for (const [gross, steam] of [[1, 0.3], [1000, 300], [10e6, 3e6], [10e6 + 1, 3000000.25], [50e6, 13e6], [50e6 + 1, 13000000.2]]) {
    const result = runInContext(`steamEstimate(${gross}, .02)`, context);
    assert.equal(result.steam, steam);
    assert.equal(Math.round((result.author + result.publisher + result.steam) * 100), gross * 100);
  }
});

test('the playtest editor and a hub with a tester use the current reward rules', () => {
  const { context } = createApp();
  const html = runInContext(`
    globalThis.sample = { id: 'pt', title: 'Игра', comments: [], playtest: { open: true, steps: ['A'], title: 'Тест', slots: 2, bounty: 10, reserved: 20, testers: [{ name: 'Тестер', handle: 'test1', reportId: 'c' }] } };
    projectById = () => sample;
    globalThis.budget = { classList: { toggle() {} } };
    openLayer = markup => {
      globalThis.markup = markup;
      return { querySelector: () => ({ elements: { slots: { value: '2' }, bounty: { value: '10' } }, querySelector: () => budget, addEventListener() {} }) };
    };
    openPlaytestEditor('pt');
    markup + hubTestersHtml(sample);
  `, context);
  assert.match(html, /pt-budget/);
  assert.match(html, /Тестер/);
  assert.match(context.budget.textContent, /20 искр.*20/);
});

test('a player can check a shipped change and Explore offers only playable games', () => {
  const { context } = createApp();
  runInContext(`
    online = true; remote = { projects: [], blocked: [] };
    globalThis.game = { id: 'playable', handle: 'author', demo: 'https://example.org', category: 'games', title: 'Маяк', updates: [{ id: 'r1', version: '1.2' }] };
    globalThis.review = { id: 'c1', mine: true, resolved: 'r1' };
  `, context);
  const actions = runInContext('retestHtml(game, review)', context);
  assert.match(actions, /data-state="verified"/);
  assert.match(actions, /data-state="repeated"/);
  assert.match(actions, /1\.2/);
  assert.equal(runInContext("retestHtml(game, { ...review, retest: 'verified' })", context), '');
  assert.equal(runInContext('retestHtml(game, { ...review, mine: false })', context), '');
  const row = runInContext("playableGamesHtml([game, { ...game, id: 'hidden', demoBlocked: true }, { ...game, id: 'tool', category: 'tools' }])", context);
  assert.match(row, /data-id="playable"/);
  assert.doesNotMatch(row, /data-id="(hidden|tool)"/);
});

test('stars stay in the rating, a bug takes one line of words and one row of facts', () => {
  const { context } = createApp();
  runInContext(`
    online = true; me = { handle: 'author' }; remote = { projects: [], blocked: [], account: { sparks: 100 } };
    globalThis.at = Date.now();
    globalThis.game = { id: 'g', handle: 'author', demo: 'https://example.org', category: 'games', title: 'Маяк', demoRating: { average: 3, count: 2 }, updates: [], comments: [
      { id: 'c1', handle: 'vera', name: 'Вера', text: 'Не работает', review: { stars: 3, tags: [] }, kind: 'bug', createdAt: at },
      { id: 'c2', handle: 'vera', name: 'Вера', text: 'Криво выглядит', label: 'bug', kind: 'bug', replay: { ms: 0, device: 'iPhone · Safari 27' }, tip: 5, accepted: true, createdAt: at },
      { id: 'c3', handle: 'oleg', name: 'Олег', text: '', review: { stars: 3, tags: [] }, kind: 'review', createdAt: at },
      { id: 'c4', handle: 'author', name: 'Автор', text: 'Чиню', replyTo: 'c1', byAuthor: true, mine: true, createdAt: at }
    ] };
  `, context);
  const zone = runInContext('commentsInner(game)', context);
  assert.deepEqual([...zone.matchAll(/data-comment="(\w+)"/g)].map(match => match[1]), ['c2'], 'reviews and answers to them are not comments');
  assert.equal(runInContext('commentCount(game)', context), 1);
  assert.match(zone, /<p><span class="ctag kind-bug[^>]*>.*?Баг<\/span>.*Криво выглядит.* <small class="bug-facts">iPhone · Safari 27<\/small><\/p>/);
  assert.match(zone, /<div class="comment-actions">.*Ответить.*tip-mark.*\+5.*helped-line.*Помог.*comment-more.*<\/div>/);
  const ratings = runInContext('reviewsInner(game)', context);
  assert.deepEqual([...ratings.matchAll(/data-comment="(\w+)"/g)].map(match => match[1]), ['c1', 'c4'], 'bare stars only count');
  assert.match(runInContext('ratePillHtml(game)', context), /data-action="reviews-open".*<b>3,0<\/b><small>2/);

  // One sheet after a game: whoever has just sent a bug is not asked for stars.
  runInContext(`me = { handle: 'lena' }; playerOpenedAt = 0; projectById = () => game; game.comments = [];`, context);
  assert.equal(runInContext("reviewDue('g')", context), true);
  runInContext("game.comments = [{ id: 'b', mine: true, label: 'bug', text: 'Вылетело', createdAt: Date.now() }]", context);
  assert.equal(runInContext("reviewDue('g')", context), false);
});

test('a Steam draft expires in the guest tab and needs a separate signed-in submit', () => {
  const { context, elements } = createApp();
  const draft = { title: 'Маяк <a>', description: 'Нужна помощь', url: '', stage: 'Демо' };
  let stored = JSON.stringify({ ...draft, expires: Date.now() - 100 });
  context.sessionStorage = { getItem: () => stored, removeItem: () => { stored = null; } };
  runInContext('online = true; me = null; openApplication()', context);
  assert.equal(stored, null);
  const modal = elements.get('#modal');
  assert.doesNotMatch(modal.innerHTML, /Маяк|name="contact"/);
  stored = JSON.stringify({ ...draft, expires: Date.now() + 60000 });
  try {
    runInContext('openApplication()', context);
    assert.match(modal.innerHTML, /Маяк &lt;a&gt;/);
    assert.match(modal.innerHTML, /data-action="application-clear"/);
    runInContext("modal.close(); me = { handle: 'person' }; resumeApplication()", context);
    assert.equal(stored, null);
    assert.match(modal.innerHTML, /Маяк &lt;a&gt;/);
    assert.match(modal.innerHTML, /name="contact" required/);
    assert.doesNotMatch(modal.innerHTML, /application-clear|name="projectId"/);
    runInContext("modal.close(); resumeApplication()", context);
    assert.equal(modal.open, false, 'the hand-off is consumed once');
  } finally { runInContext('clearApplicationDraft()', context); }
});

test('a late chat response cannot replace another conversation or a newer inbox', async () => {
  for (const change of ["location.hash = '#/inbox/bob'", "remote.threads = [{ id: 'alice', messages: [] }]", "me = { handle: 'someone' }"]) {
    const { context } = createApp();
    let finish;
    context.requestHistory = () => new Promise(resolve => { finish = resolve; });
    runInContext(`
      online = true; me = { handle: 'reader' }; location.hash = '#/inbox/alice';
      const preview = { id: 'alice', preview: true, unread: 2, messages: [] };
      remote = { threads: [preview] };
      apiCall = requestHistory;
      let paints = 0;
      render = () => paints++;
      const pendingChat = loadChatHistory(preview);
    `, context);
    runInContext(change, context);
    finish({ viewer: 'reader', thread: { id: 'alice', messages: [{ text: 'late' }] } });
    await runInContext('pendingChat', context);
    assert.equal(runInContext('paints', context), 0);
    assert.equal(runInContext('remote.threads[0].messages.length', context), 0);
    assert.equal(runInContext('chatRequests.has(preview)', context), false);
  }
});

test('the floating buttons of a post: jump to the other end, a launch button only where nothing else is pressed', () => {
  const app = createApp();
  // A post 5000 px long in an 800 px window: the launch button near the top, the comments from 3000 px on.
  const state = at => runInContext(`(() => {
    const rect = (top, height) => ({ top: top - ${at}, bottom: top + height - ${at}, height, left: 0, right: 390 });
    const cta = { dataset: { action: 'play-demo' }, className: 'btn store-cta', textContent: 'Играть', getClientRects: () => [1], getBoundingClientRect: () => rect(600, 44),
      cloneNode: () => ({ setAttribute() {}, querySelector: () => null, replaceChildren() {} }) };
    const comments = { getBoundingClientRect: () => rect(3000, 2000) };
    const made = { dataset: {}, style: {}, copies: 0, classList: { add() {}, remove() {} }, remove() {}, appendChild() { this.copies += 1; } };
    document.createElement = () => made;
    Object.assign(modal, { open: true, scrollTop: ${at}, scrollHeight: 5000, clientHeight: 800, getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800, right: 390 }),
      querySelector: name => name === '.store' ? {} : null, querySelectorAll: name => name.includes('store-cta') ? [cta] : [comments], appendChild() {} });
    dialogContext = { kind: 'project', id: 'p1' };
    floatPostCta();
    clearTimeout(postDockTimer);
    return JSON.stringify({ to: /data-to="(\\w+)"/.exec(made.innerHTML)[1], play: made.copies === 1 });
  })()`, app.context);
  assert.deepEqual(JSON.parse(state(0)), { to: 'end', play: false }, 'at the top the real button is on screen');
  assert.deepEqual(JSON.parse(state(1200)), { to: 'end', play: true }, 'it has scrolled away');
  assert.deepEqual(JSON.parse(state(2600)), { to: 'top', play: false }, 'the comments are under it');
  assert.deepEqual(JSON.parse(state(4200)), { to: 'top', play: false }, 'at the end the way is up');
});

test('what a person can do for a post stands on its card: a test, a request, a reward for a comment', () => {
  const app = createApp();
  runInContext(`online = true; me = { id: 'u1', handle: 'me' };`, app.context);
  const offer = project => { app.context.sample = project; return runInContext('(offer => offer && [offer.kind, offer.reward])(helpOffer(sample))', app.context); };
  const plain = value => JSON.parse(JSON.stringify(value));
  const test1 = { open: true, slots: 3, taken: 1, bounty: 25, reserved: 75 };
  assert.deepEqual(plain(offer({ id: 'a', handle: 'x', playtest: test1, pot: { left: 100 } })), ['test', 25], 'a task comes before the budget');
  assert.deepEqual(plain(offer({ id: 'a', handle: 'x', playtest: { ...test1, approve: true, requested: true } })), ['asked', 25]);
  assert.equal(offer({ id: 'a', handle: 'x', playtest: { ...test1, joined: true } })[0], 'mine');
  assert.deepEqual(plain(offer({ id: 'a', handle: 'x', playtest: { ...test1, taken: 3 }, pot: { left: 40 } })), ['pot', 40], 'no seats left: the budget is still there');
  assert.equal(offer({ id: 'a', handle: 'x' }), null);
  assert.equal(offer({ id: 'a', handle: 'me', playtest: test1 }), null, 'nothing to earn on a post of one\'s own');
  assert.match(runInContext(`sample = { id: 'a', handle: 'x', pot: { left: 40 } }; helpBarHtml(sample)`, app.context), /data-action="help-project"[\s\S]*Награда за комментарий[\s\S]*40/);
});

test('a change of screen goes on without view transitions too', async () => {
  const app = createApp();
  let done = 0;
  app.context.step = () => { done += 1; };
  await runInContext('softly(step)', app.context);
  assert.equal(done, 1);
});

test('a step of the grid ends once, and a redraw that comes under the fingers waits for its end', () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  app.context.log = [];
  run(`gridMorph = () => ({ commit() { log.push('commit'); }, cancel() { log.push('cancel'); } }); paint = where => { if (where === main) log.push('drawn'); }; feedLayout = 2;`);
  run('step = startMorph(2, 3, null); render();');
  assert.deepEqual([...app.context.log], []);
  run('step.commit(); step.commit(); step.cancel();');
  assert.deepEqual([...app.context.log], ['commit', 'drawn']);
  // Another page does not wait: the step is taken back first.
  app.context.log.length = 0;
  run('step = startMorph(2, 3, null);');
  app.navigate('#/steam');
  assert.deepEqual([...app.context.log], ['cancel', 'drawn']);
  assert.equal(run('liveMorph'), null);
  assert.equal(run('feedLayout'), 2);
  // Left while the step of a button still moves: the layout is the chosen one on the way back.
  app.navigate('#/feed');
  run('step = startMorph(2, 3, null); settling = step; step.target = 1;');
  app.navigate('#/steam');
  assert.deepEqual([run('feedLayout'), run('gridColumns')], [3, 3]);
});

test('the places of the bars are kept while another one is open, and thrown away when they are out of date', () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  for (const [key, kept] of [['feed:all', true], ['steam///', true], ['ai///', true], ['me///', true], ['ai/w/p-1/', false], ['settings///', false], ['inbox/t-1//', false]]) assert.equal(run(`KEPT_PAGES.test('${key}')`), kept, key);
  const keep = (key, more = '') => run(`keptPages.set('${key}', { nodes: 'nodes', stamp: pageStamp('${key}'), scroll: 600, order: feedOrder, seen: new Map(), ${more} })`);
  keep('steam///');
  assert.equal(run(`takeBack('steam///')`).scroll, 600);
  assert.equal(run(`takeBack('steam///')`), null); // taken once
  keep('steam///', `stamp: 'someone else|1|en|'`);
  assert.equal(run(`takeBack('steam///')`), null);
  keep('feed:all');
  assert.ok(run(`takeBack('feed:all')`));
  // A feed in a new order, and one that has to open on a certain post, are drawn anew.
  keep('feed:all', `order: { key: 'old' }`);
  assert.equal(run(`takeBack('feed:all')`), null);
  keep('feed:all');
  assert.equal(run(`feedJump = { id: 'x' }; const page = takeBack('feed:all'); feedJump = null; page`), null);
});

test('the tabs of a profile are one page, and another person is another one', () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  run(`online = true; me = { handle: 'nika', name: 'Ника' };`);
  assert.deepEqual(['me///', 'me/stats//', 'u/nika/contrib/', 'u/mira//', 'u/mira/reviews/', 'steam///', 'feed:all', ''].map(key => run(`profileOf('${key}')`)), ['nika', 'nika', 'nika', 'mira', 'mira', '', '', '']);
  // The sign-in page stands under the same address and is no profile.
  assert.equal(run(`me = null; profileOf('me///')`), '');
  // Leaving the profile forgets what its tabs showed.
  run(`me = { handle: 'nika' }; profileTabs.set('me/stats//', 'nodes'); turnProfile('me///', 'steam///', 0);`);
  assert.equal(run('profileTabs.size'), 0);
});

test('the people sheet opens at the height it will have, and a late answer does not change the list that is open', async () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  const modal = app.elements.get('#modal');
  const answers = {};
  app.context.answers = answers;
  run(`online = true; me = { handle: 'nika', name: 'Ника' }; state.follows = ['mira'];
    const folk = [{ handle: 'nika', name: 'Ника', followers: 1, following: 1 }, { handle: 'mira', name: 'Мира', followers: 40, following: 0 }, { handle: 'lesha', name: 'Лёша', followers: 0, following: 1 }];
    remote = { projects: [], threads: [], comments: [], users: folk, userMap: new Map(folk.map(user => [user.handle, user])) };
    apiCall = (method, path) => new Promise(done => { answers[path] = people => done({ people }); });`);
  const rows = () => (modal.innerHTML.match(/class="person-row"/g) || []).length;
  const grey = () => /skel-ava/.test(modal.innerHTML);
  // One follower: one grey row, not a screen of them.
  const first = run(`openPeople('nika', 'followers')`);
  assert.deepEqual([rows(), grey()], [1, true]);
  // One's own list is known: it is there at once, and the late answer about the followers does not replace it.
  run(`openPeople('nika', 'following')`);
  assert.deepEqual([rows(), grey(), /@mira/.test(modal.innerHTML)], [1, false, true]);
  answers['/api/users/nika/people?list=followers'](['lesha']);
  await first;
  assert.match(modal.innerHTML, /@mira/);
  // A list seen before opens filled; nobody at all needs no waiting; many people fill the screen and no more.
  run(`openPeople('nika', 'followers')`);
  assert.deepEqual([rows(), grey(), /@lesha/.test(modal.innerHTML)], [1, false, true]);
  run(`openPeople('mira', 'following')`);
  assert.match(modal.innerHTML, /Пока ни на кого не подписан/);
  run(`openPeople('mira', 'followers')`);
  assert.equal(rows(), 12);
});

test('the bottom bar has one mark, which moves from place to place and never shows on pages without an icon', () => {
  const app = createApp();
  const run = code => runInContext(code, app.context);
  const classes = new Set();
  const at = [];
  app.context.bar = { classList: { add: name => classes.add(name), remove: name => classes.delete(name) }, style: { setProperty: (name, value) => at.push(value) }, querySelector: () => null, offsetWidth: 1 };
  run(`dockAt = -1; for (const name of ['classList', 'style', 'querySelector', 'offsetWidth']) dock[name] = bar[name];`);
  run('placeDockPill(0); placeDockPill(4); placeDockPill(4);');
  assert.deepEqual([at, [...classes]], [['0', '4'], ['marked']]);
  run('placeDockPill(-1);');
  assert.deepEqual([...classes], []);
});

test('the answer asked for before the code came is taken once, and only for the same question', () => {
  const app = createApp();
  const take = (first, path = '/api/bootstrap?inbox=preview') => { app.context.dotopFirst = first; app.context.path = path; return runInContext(`takeEarly('GET', path)`, app.context); };
  const early = (extra = {}) => ({ url: '/api/bootstrap?inbox=preview', lang: 'ru', at: Date.now(), answer: 'ready', ...extra });
  assert.equal(take(early()), 'ready');
  assert.equal(runInContext(`takeEarly('GET', path)`, app.context), null, 'once');
  assert.equal(take(early({ lang: 'en' })), null);
  assert.equal(take(early({ at: Date.now() - 60_000 })), null);
  assert.equal(take(early(), '/api/bootstrap?view=feed&inbox=preview'), null);
});
