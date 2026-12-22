import test from 'node:test';
import assert from 'node:assert/strict';
import { threadComments, playerReviews, cleanFeedPrefs, withFeedPref, searchProjects, commentDigest, sortComments, cleanReview, feedbackKind, demoRating, commentKind, cleanLabel, noteStatus } from '../src/social.js';
import { commentHelp, emptyHelp, addHelp, helpSummary } from '../src/trust.js';
import { rankFeed, hiddenByPrefs, emptyTaste } from '../src/recommend.js';
import { normalizeUrl, cleanDemoUrl, cleanPage, linkKind, cleanFocus, pageHtml } from '../src/page.js';
import { parseMeta, htmlToText, steamDraft, steamPage, steamDate, steamRelease, githubDraft, pageFromText, metaDraft } from '../server/linkpreview.mjs';
import { cleanSteam } from '../src/ecosystem.js';

test('links without https:// are accepted, other schemes are not', () => {
  assert.equal(normalizeUrl('t.me/game_channel'), 'https://t.me/game_channel');
  assert.equal(normalizeUrl('  www.mygame.ru/demo  '), 'https://www.mygame.ru/demo');
  assert.equal(normalizeUrl('http://site.com'), 'http://site.com/');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl('localhost:3000'), '');
  assert.equal(normalizeUrl('просто текст'), '');
  assert.equal(linkKind('store.steampowered.com/app/1').kind, 'steam');
  assert.deepEqual(cleanPage([{ type: 'button', url: 't.me/x', label: 'Канал' }, { type: 'button', url: 'нет ссылки' }]), [{ type: 'button', url: 'https://t.me/x', label: 'Канал' }]);
});

test('a demo link can be pasted as a URL or as an embed code', () => {
  assert.equal(cleanDemoUrl('user.github.io/game'), 'https://user.github.io/game');
  assert.equal(cleanDemoUrl('<iframe frameborder="0" src="https://itch.io/embed-upload/123?color=333333&amp;x=1" allowfullscreen width="980"></iframe>'), 'https://itch.io/embed-upload/123?color=333333&x=1');
  assert.equal(cleanDemoUrl('http://insecure.example/game'), '', 'http would be blocked inside an https page');
  assert.equal(cleanDemoUrl('<iframe src="javascript:alert(1)">'), '');
});

test('feed preferences: one list per key, more and less change the order, hidden drops posts', () => {
  let prefs = cleanFeedPrefs({ more: ['tag:Пиксель-арт', 'bad key'], hidden: ['author:spam'] });
  assert.deepEqual(prefs, { more: ['tag:пиксель-арт'], less: [], hidden: ['author:spam'] });
  prefs = withFeedPref(prefs, 'tag:пиксель-арт', 'less');
  assert.deepEqual(prefs.more, []);
  assert.deepEqual(prefs.less, ['tag:пиксель-арт']);
  const posts = [
    { id: 'a', category: 'games', tags: ['Пиксель-арт'], handle: 'ann', createdAt: 0 },
    { id: 'b', category: 'apps', tags: ['Заметки'], handle: 'bob', createdAt: 0 },
    { id: 'c', category: 'games', tags: ['Хоррор'], handle: 'spam', createdAt: 0 }
  ];
  assert.equal(hiddenByPrefs(posts[2], prefs), true);
  assert.equal(hiddenByPrefs(posts[0], prefs), false);
  const order = prefs => rankFeed(posts.slice(0, 2), { seed: 1, now: 1, prefs }).map(item => item.project.id);
  assert.deepEqual(order({ more: ['tag:пиксель-арт'], less: [], hidden: [] }), ['a', 'b']);
  assert.deepEqual(order({ more: [], less: ['tag:пиксель-арт'], hidden: [] }), ['b', 'a']);
});

test('reposts by people I follow and fresh updates lift a post and say why', () => {
  const now = Date.UTC(2026, 10, 1);
  const taste = emptyTaste();
  taste.seen = { old: { n: 3, last: now - 5 * 864e5, done: 1 } };
  const posts = [
    { id: 'old', category: 'games', tags: [], handle: 'ann', createdAt: now - 30 * 864e5, lastUpdateAt: now - 3600e3 },
    { id: 'shared', category: 'apps', tags: [], handle: 'bob', createdAt: now - 30 * 864e5 },
    { id: 'plain', category: 'tools', tags: [], handle: 'cid', createdAt: now - 30 * 864e5 }
  ];
  const ranked = rankFeed(posts, { taste, now, seed: 3, watching: ['old'], reposts: new Map([['shared', 'dan']]) });
  const byId = Object.fromEntries(ranked.map(item => [item.project.id, item]));
  assert.equal(byId.old.reason, 'update');
  assert.equal(byId.shared.reason, 'repost');
  assert.equal(byId.shared.by, 'dan');
  assert.ok(byId.shared.score > byId.plain.score);
});

test('search finds words in pages and updates, with a highlighted snippet', () => {
  const posts = [
    { id: 'a', title: 'Лесной свет', summary: 'Медитативная игра', tags: ['Пиксель-арт'], handle: 'mark', author: 'Марк', page: [{ type: 'text', text: 'Исследуй туманный лес и собирай светлячков ночью' }] },
    { id: 'b', title: 'Пульс', summary: 'Аналитика', tags: [], handle: 'dan', author: 'Дан', updates: [{ title: 'Тёмная тема', text: 'Добавили светлячков в интерфейс' }] },
    { id: 'c', title: 'Контур', summary: 'Задачи', tags: [], handle: 'ali', author: 'Алина' }
  ];
  const found = searchProjects(posts, 'светлячки');
  assert.deepEqual(found.map(item => item.project.id).sort(), ['a', 'b']);
  assert.match(found.find(item => item.project.id === 'a').snippet, /<mark>светляч<\/mark>ков/i);
  assert.deepEqual(searchProjects(posts, 'лесной пиксель').map(item => item.project.id), ['a'], 'every word has to match');
  assert.deepEqual(searchProjects(posts, '@dan').map(item => item.project.id), ['b']);
  assert.deepEqual(searchProjects(posts, 'x'), [], 'one letter is not a query');
  assert.equal(searchProjects([{ id: 'x', title: '<b>', summary: 'тег <script>', tags: [] }], 'тег')[0].snippet.includes('<script>'), false);
});

test('a comment thread without AI gets an honest digest', () => {
  const digest = commentDigest([
    { text: 'Очень круто, графика огонь' }, { text: 'Графика супер, а когда демо?' }, { text: 'Вылетает на втором уровне, баг' }, { voice: '/uploads/a-1.weba' }
  ]);
  assert.match(digest.summary, /^4 комментария\. /);
  assert.match(digest.summary, /графика/);
  assert.deepEqual(digest.points, ['Хвалят: 2', 'Жалобы и баги: 1', 'Вопросы автору: 1', 'Голосовых: 1']);
  assert.equal(commentDigest([]).summary, 'Комментариев пока нет');
});

test('store pages become drafts: Open Graph, Steam and GitHub', () => {
  const html = '<html><head><title>Fallback</title><meta property="og:title" content="Star &amp; Sea | itch.io"><meta property="og:description" content="Сплав по реке"><meta property="og:image" content="/cover.png"><meta name="keywords" content="roguelike, pixel"></head><body>https://img.itch.zone/aW1n/1.png</body></html>';
  const meta = parseMeta(html, 'https://dev.itch.io/star');
  assert.deepEqual(meta, { title: 'Star & Sea | itch.io', description: 'Сплав по реке', site: '', keywords: ['roguelike', 'pixel'], images: ['https://dev.itch.io/cover.png'] });
  const draft = metaDraft(meta, html, 'https://dev.itch.io/star');
  assert.equal(draft.title, 'Star & Sea');
  assert.equal(draft.category, 'games');
  assert.deepEqual(draft.images, ['https://dev.itch.io/cover.png', 'https://img.itch.zone/aW1n/1.png']);
  assert.equal(htmlToText('<p>Один</p><ul><li>Два</li><li>Три &amp; четыре</li></ul>'), 'Один\n• Два\n• Три & четыре');
  const steam = steamDraft({ name: 'Between Shores', short_description: 'Кооперативный сплав', about_the_game: '<p>Долгий текст про игру, в которой вы плывёте по реке и строите лагерь на берегу.</p><ul><li>Кооператив до 4 игроков</li><li>Процедурные реки</li></ul>', header_image: 'https://cdn/h.jpg', screenshots: [{ path_full: 'https://cdn/1.jpg' }], genres: [{ description: 'Инди' }], platforms: { windows: true, mac: false, linux: true }, is_free: false, release_date: { coming_soon: true }, demos: [{ appid: 2 }] }, 'https://store.steampowered.com/app/1/');
  assert.deepEqual([steam.title, steam.summary, steam.category, steam.pricing, steam.stage], ['Between Shores', 'Кооперативный сплав', 'games', 'paid', 'demo']);
  assert.deepEqual(steam.platforms, ['windows', 'linux']);
  assert.deepEqual(steam.images, ['https://cdn/h.jpg', 'https://cdn/1.jpg']);
  assert.deepEqual(steam.page.map(block => block.type), ['heading', 'text', 'list']);
  assert.deepEqual(steam.page[2].items, ['Кооператив до 4 игроков', 'Процедурные реки']);
  const repo = githubDraft({ name: 'tiny-engine', description: 'A tiny game engine', topics: ['gamedev'], language: 'C', homepage: 'https://tiny.dev', owner: { login: 'kit' } }, '# Tiny\n\n![shot](docs/shot.png) ![badge](https://img.shields.io/x.svg)\n\nA tiny engine for jams, written in plain C with no dependencies at all.\n\n- Fast\n- Small', 'https://github.com/kit/tiny-engine');
  assert.equal(repo.title, 'tiny engine');
  assert.equal(repo.pricing, 'open');
  assert.deepEqual(repo.links, ['https://github.com/kit/tiny-engine', 'https://tiny.dev']);
  assert.deepEqual(repo.images, ['https://raw.githubusercontent.com/kit/tiny-engine/HEAD/docs/shot.png', 'https://opengraph.githubassets.com/1/kit/tiny-engine']);
  assert.deepEqual(pageFromText('', 'О проекте'), []);
});

test('a Steam page comes over whole: headings, text, lists and its GIFs in order; out or coming, and when', () => {
  const html = '<h2 class="bb_tag">О ИГРЕ</h2><p class="bb_paragraph">Динамичный паркурный шутер, где движение — это выживание.</p><img src="https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/extras/run.gif?t=1" /><h2 class="bb_tag">ОСОБЕННОСТИ</h2><ul class="bb_ul"><li>Бег по стенам</li><li>Слайды и рывки</li></ul><video class="bb_video" poster="https://cdn.steam/poster.jpg"><source src="https://cdn.steam/clip.webm"></video><p>Финальная битва ждёт.</p>';
  const page = steamPage(html);
  assert.deepEqual(page.map(block => block.type), ['heading', 'text', 'image', 'heading', 'list', 'image', 'text']);
  assert.equal(page[0].text, 'О ИГРЕ');
  assert.equal(page[2].url, 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/extras/run.gif?t=1');
  assert.deepEqual(page[4].items, ['Бег по стенам', 'Слайды и рывки']);
  assert.equal(page[5].url, 'https://cdn.steam/poster.jpg', 'a video in the description gives its poster');
  assert.equal(steamDate('14 ноя. 2024'), Date.UTC(2024, 10, 14, 12));
  assert.equal(steamDate('Nov 14, 2024'), Date.UTC(2024, 10, 14, 12));
  assert.equal(steamDate('Coming soon'), 0);
  assert.deepEqual(steamRelease({ release_date: { coming_soon: false, date: '3 мар. 2025' } }), { status: 'released', releaseAt: Date.UTC(2025, 2, 3, 12) });
  assert.equal(steamRelease({ release_date: { coming_soon: true, date: 'Q2 2026' } }).status, 'coming');
  const draft = steamDraft({ name: 'The Last of RAM', short_description: 'Паркурный FPS', detailed_description: html, release_date: { coming_soon: false, date: '3 мар. 2025' }, platforms: { windows: true } }, 'https://store.steampowered.com/app/1/');
  assert.equal(draft.steam.status, 'released', 'a game that is out is not «В желаемое»');
  assert.equal(draft.stage, 'release');
  assert.ok(draft.page.some(block => block.type === 'image'), 'the post page keeps the GIFs');
  assert.equal(draft.steam.price, null, 'no price in the store answer — none on the post');
  const priced = steamDraft({ name: 'The Last of RAM', release_date: { coming_soon: false, date: 'Sep 10, 2026' }, price_overview: { currency: 'USD', initial: 199, final: 99, discount_percent: 50, final_formatted: '$0.99 USD' } }, 'https://store.steampowered.com/app/1/');
  assert.deepEqual(priced.steam.price, { amount: 99, initial: 199, currency: 'USD', discount: 50, text: '$0.99' }, 'the Steam price comes with the import');
  assert.deepEqual(cleanSteam({ status: 'released', price: priced.steam.price }).price, priced.steam.price);
  assert.equal(cleanSteam({ status: 'released', price: { amount: 'x' } }).price, null);
  assert.deepEqual(cleanSteam({ status: 'released' }, { price: priced.steam.price }).price, priced.steam.price, 'a status change keeps the price');
});

test('comments: pinned first, then best mixes fresh and liked, replies stay in order under their thread', () => {
  const now = Date.UTC(2026, 10, 27, 12);
  const hour = 36e5;
  const list = [
    { id: 'old-liked', likes: 9, createdAt: now - 30 * hour },
    { id: 'fresh', likes: 0, createdAt: now - 0.2 * hour },
    { id: 'pin', likes: 0, createdAt: now - 50 * hour, pinned: true },
    { id: 'mid', likes: 2, createdAt: now - 2 * hour },
    { id: 'r2', replyTo: 'mid', createdAt: now - 0.5 * hour },
    { id: 'r1', replyTo: 'mid', createdAt: now - hour },
    { id: 'orphan', replyTo: 'gone', createdAt: now - 3 * hour }
  ];
  const ids = mode => sortComments(list, mode, now).map(({ comment }) => comment.id);
  assert.deepEqual(ids('new'), ['pin', 'fresh', 'mid', 'orphan', 'old-liked']);
  assert.deepEqual(ids('top'), ['pin', 'old-liked', 'mid', 'fresh', 'orphan']);
  assert.deepEqual(ids('best').slice(0, 2), ['pin', 'mid'], 'liked and answered recent comment beats a lone fresh one');
  assert.deepEqual(sortComments(list, 'best', now).find(({ comment }) => comment.id === 'mid').replies.map(reply => reply.id), ['r1', 'r2']);
});

test('discovery puts topics the person has not met before the familiar ones', () => {
  const taste = emptyTaste();
  taste.weights = { 'cat:games': 6, 'tag:хоррор': 5 };
  taste.signals = 20;
  const posts = [
    { id: 'known', category: 'games', tags: ['Хоррор'], handle: 'a', createdAt: 0 },
    { id: 'new-topic', category: 'tools', tags: ['Музыка'], handle: 'b', createdAt: 0 }
  ];
  assert.equal(rankFeed(posts, { taste, now: 1, seed: 2 })[0].project.id, 'known');
  const discovered = rankFeed(posts, { taste, now: 1, seed: 2, mode: 'discover' });
  assert.equal(discovered[0].project.id, 'new-topic');
  assert.equal(discovered[0].reason, 'discover');
});

test('pictures keep a focus point and page images a chosen shape', () => {
  assert.deepEqual(cleanFocus([12.4, 80]), [12, 80]);
  assert.equal(cleanFocus([50, 50]), null, 'the centre is the default and is not stored');
  assert.equal(cleanFocus(['x', 1]), null);
  assert.deepEqual(cleanFocus([-5, 140]), [0, 100]);
  const blocks = cleanPage([{ type: 'image', url: '/uploads/i-1.png', ratio: '4:5', focus: [30, 20] }, { type: 'image', url: '/uploads/i-2.png', ratio: '7:1', focus: [30, 20] }], block => ({ url: block.url, type: 'image' }));
  assert.deepEqual(blocks, [{ type: 'image', url: '/uploads/i-1.png', ratio: '4:5', focus: [30, 20] }, { type: 'image', url: '/uploads/i-2.png' }]);
  assert.match(pageHtml(blocks), /aspect-ratio:4 \/ 5;object-fit:cover;object-position:30% 20%/);
});

test('a demo review keeps stars from 1 to 5 and known marks only', () => {
  assert.deepEqual(cleanReview({ stars: 4.6, tags: ['controls', 'hack', 'controls', 'bugs'] }), { stars: 5, tags: ['controls', 'bugs'] });
  assert.equal(cleanReview({ stars: 0 }), null);
  assert.equal(cleanReview({ stars: 9 }), null);
  assert.equal(cleanReview('5'), null);
});

test('feedback is sorted into bugs, requests, questions and reviews', () => {
  assert.equal(feedbackKind('Вылетает на втором уровне, добавьте сохранение'), 'bug', 'a crash comes first even when it asks for more');
  assert.equal(feedbackKind('Добавьте кооператив, пожалуйста'), 'idea');
  assert.equal(feedbackKind('А когда выйдет на Android?'), 'question');
  assert.equal(feedbackKind('Очень красиво, круто!'), 'review');
  assert.equal(feedbackKind('', { stars: 5, tags: [] }), 'review');
  assert.equal(feedbackKind('', { stars: 2, tags: ['hard'] }), 'review');
  assert.equal(feedbackKind('', { stars: 3, tags: ['slow'] }), 'bug');
  assert.equal(feedbackKind('На телефоне управление неудобное, кнопки мелкие'), 'bug', 'a problem with controls is something to fix');
  assert.equal(feedbackKind('Привет'), 'other');
});

test('reviews and the answers to them are apart from the comments', () => {
  const list = [
    { id: '1', handle: 'a', review: { stars: 3 }, createdAt: 1 }, { id: '2', handle: 'b', text: 'Привет', createdAt: 2 }, { id: '3', handle: 'x', text: 'Спасибо за отзыв', replyTo: '1', createdAt: 3 },
    { id: '4', handle: 'x', text: 'И тебе', replyTo: '2', createdAt: 4 }, { id: '5', handle: 'a', review: { stars: 5 }, text: 'Уже лучше', createdAt: 5 }, { id: '6', handle: 'c', review: { stars: 1 }, createdAt: 6 }
  ];
  assert.deepEqual(threadComments(list).map(comment => comment.id), ['2', '4']);
  assert.deepEqual(playerReviews(list).map(({ comment, replies }) => [comment.id, replies.length]), [['6', 0], ['5', 1]], 'the last word of each person, with the answers to all of theirs');
  assert.deepEqual([threadComments([]), playerReviews(undefined)], [[], []]);
});

test('the demo score counts the latest review of each person once', () => {
  assert.deepEqual(demoRating([
    { userId: 'a', review: { stars: 2 } }, { userId: 'b', review: { stars: 5 } }, { userId: 'a', review: { stars: 4 } }, { userId: 'c', text: 'без оценки' }
  ]), { average: 4.5, count: 2 });
  assert.deepEqual(demoRating([]), { average: 0, count: 0 });
});

test('a label from a person wins over the guess from the words', () => {
  assert.equal(commentKind({ text: 'Вылетает на старте', label: 'solution' }), 'solution');
  assert.equal(commentKind({ text: 'Вылетает на старте', label: 'nonsense' }), 'bug');
  assert.equal(cleanLabel('idea'), 'idea');
  assert.equal(cleanLabel('praise'), '');
});

test('help grows from what authors did with a comment, not from how many comments there are', () => {
  assert.deepEqual(commentHelp({ userId: 'a', likes: ['a', 'b', 'c'] }), { points: 2, helpful: false }, 'own like does not count');
  assert.deepEqual(commentHelp({ likes: 40 }), { points: 5, helpful: false }, 'likes count at most five');
  assert.deepEqual(commentHelp({ accepted: true, tasked: true, resolved: 'u1' }), { points: 50, helpful: true });
  const entry = emptyHelp();
  addHelp(entry, { review: { stars: 4 }, accepted: true }, 'bug', 'p1');
  addHelp(entry, { review: { stars: 5 }, taskId: 'k1' }, 'bug', 'p1');
  addHelp(entry, { text: 'спасибо' }, 'review', 'p2');
  addHelp(entry, { pinned: true }, 'solution', 'p3');
  const help = helpSummary(entry);
  assert.equal(help.points, 32, '10 + 15 + 5 for the author\'s reactions, 2 for one demo review per project');
  assert.deepEqual([help.level, help.title, help.next], [2, 'Помощник', 40]);
  assert.deepEqual([help.helped, help.projects, help.reviews], [3, 2, 1]);
  assert.deepEqual(help.kinds, { bug: 2, solution: 1 });
  assert.equal(help.area, 'bug');
  assert.equal(helpSummary({ points: 5000 }).title, 'Опора сообщества');
  assert.equal(helpSummary({ points: 5000 }).next, null);
});

test('a reader note shows only when independent readers agree, and the author\'s followers do not all disagree', () => {
  const yes = (extra = {}) => ({ value: 'yes', independent: true, fan: false, ...extra });
  const no = (extra = {}) => ({ value: 'no', independent: true, fan: false, ...extra });
  assert.equal(noteStatus([]), 'pending');
  assert.equal(noteStatus([yes(), yes()]), 'pending');
  assert.equal(noteStatus([yes(), yes(), yes()]), 'shown');
  // Friends of the writer and fresh accounts do not count.
  assert.equal(noteStatus([yes(), yes(), yes({ independent: false }), yes({ independent: false })]), 'pending');
  // Too many disagree: 3 of 5 is below 70%.
  assert.equal(noteStatus([yes(), yes(), yes(), no(), no()]), 'pending');
  // Two of the author's followers rated and both said no: not shown, however many others agree.
  assert.equal(noteStatus([yes(), yes(), yes(), yes(), yes(), yes(), yes(), no({ fan: true }), no({ fan: true })]), 'pending');
  assert.equal(noteStatus([yes(), yes(), yes(), yes({ fan: true }), no({ fan: true })]), 'shown');
  assert.equal(noteStatus([no(), no(), no()]), 'hidden');
  assert.equal(noteStatus([no(), no(), no(), yes(), yes()]), 'pending');
});
