import { demoProjects, demoFiles, initialTopics, steamDocuments, steamSteps, readinessItems, demoThreads, studio, publisherServices, payoutFlow, payoutFacts, roadmap, steamFaq, PUBLISHER_FEE, publisherPerks, studioGames } from './data.js';
import { brandMark, brandMarks, icon, logoMark } from './icons.js';
import { STORAGE_KEY, escapeHtml, safeUrl, toggleMembership, loadState, filterProjects } from './state.js';
import { trustLevels, levelTier, levelTiers, helpLevels, helpPoints, helpAreas, commentHelp } from './trust.js';
import { chatReactions, chatEmoji, chatStickers, stickerById } from './chat.js';
import { AD_EVERY, boostPlans, boostPrice, cloudPacks, HOUSE_EVERY, plusPlan, plusCompare, placeAds, PLUS_DISCOUNT } from './ads.js';
import { lookThemes, themeGroups, lookDecos, lookNames, lookStatuses, profileAccents, accentColor, lookItem, itemKey, sparkItems, sparkItem, canWear, MOTION_VIDEO_LIMIT } from './looks.js';
import { renderRun, runBlocks, runHeadHtml, runTailHtml, runMeta, isActive, modeNames, modeHints, statusNames, unifiedDiffHtml } from './timeline.js';
import { GIFT_CUSTOM_MAX, steamStatuses, steamReadiness, taskFromComment, taskFromFeedback, updateFromTask, sparkRules, sparkPrices, sparkPacks, playtestAccess, playtestDraft, playtestSlots, playtestBounties, PLAYTEST_STEPS, postGifts, guideKinds, guideStacks, fundingKinds, fundingAmounts } from './ecosystem.js';
import { emptyTaste, emptyStats, cleanTaste, cleanStats, recordSignal, recordStat, rankFeed, projectQuality, expectedDwell, topInterests, tasteConfidence, statSignals, hiddenByPrefs } from './recommend.js';
import { cleanFeedPrefs, emptyFeedPrefs, withFeedPref, searchProjects, reportReasons, sortComments, commentSorts, feedbackKinds, reviewTags, commentLabels, feedbackTags, feedbackNoise, feedbackPriorities, workTags } from './social.js';
import { DEFAULT_VIDEO_QUALITY, VIDEO_QUALITIES, VIDEO_UPLOAD_LIMIT, allowedVideoQuality, compressVideo, probeVideo, videoBytes, videoPlan, videoQualities } from './compress.js';
import { helpSections, helpArticles, helpById, helpText } from './help.js';
import { applicationPath, applicationStates, applicationLabel, applicationState, applicationStep, offersWith, orderOpen } from './publisher.js';
import { uiLang, uiLocale, setUiLang, guessLang, loadEnglish, watchTranslation, translateText, pluralFor } from './i18n.js';
import { postStages, postPlatforms, postPlayers, postPricing, postSeeking, pageFonts, pageSizes, pageWeights, pageBackgrounds, pageColors, pageBlockTypes, PAGE_BLOCK_LIMIT, POST_LINK_LIMIT, linkKind, normalizeUrl, cleanDemoUrl, imageRatios, focusStyle, cleanTheme, cleanPostFields, themeVars, themeClass, fontFamiliesFor, blockClass, blockStyle, pageHtml, updateTextFromBlocks, updateKinds, cleanUpdateKind, updateHasPage, UPDATE_BLOCK_LIMIT, CAPSULE_WIDTH, CAPSULE_HEIGHT } from './page.js';

const main = document.querySelector('main');
const topbar = document.querySelector('#topbar');
const dock = document.querySelector('#dock');
const modal = document.querySelector('#modal');
const toastElement = document.querySelector('#toast');
let storage;
try {
  storage = window.localStorage;
} catch {
  storage = { getItem: () => null, setItem: () => { throw new Error('Storage unavailable'); } };
}
let state = loadState(storage);

/* The language: chosen in Settings, or by the browser the first time. With English the page is hidden for a moment
   while the dictionary loads (from the cache after the first visit), then shown translated — no Russian flash. */
const LANG_KEY = 'dotop-lang';
let savedLang = null;
try { savedLang = storage.getItem(LANG_KEY); } catch {}
setUiLang(savedLang || guessLang(globalThis.navigator?.languages || (globalThis.navigator?.language ? [globalThis.navigator.language] : [])));
if (document.documentElement) document.documentElement.lang = uiLang();
if (uiLang() === 'en' && document.documentElement?.style) {
  const page = document.documentElement;
  page.style.visibility = 'hidden';
  const show = () => { page.style.visibility = ''; };
  const fallback = setTimeout(show, 3000);
  loadEnglish().then(() => { watchTranslation(page); clearTimeout(fallback); show(); }).catch(show);
}
function askConfirm(message) {
  return confirm(translateText(message));
}

// iPhone Safari zooms into small text fields and keeps the zoom, which pushes the app past the screen edges.
// A maximum scale stops that automatic zoom; pinch-to-zoom still works on iOS.
const viewportMeta = document.querySelector?.('meta[name="viewport"]');
if (viewportMeta && /iP(hone|ad|od)/.test(globalThis.navigator?.userAgent || '') && !viewportMeta.content.includes('maximum-scale')) viewportMeta.content += ', maximum-scale=1';
state.projects = state.projects.map(project => ({ ...project, ...cleanPostFields(project) }));
let online = false;
let remote = null;
let me = null;
let search = '';
let feedCategory = 'all';
let dialogContext = null;
let toastTimer;
const slides = new Map();
let source = { name: 'Мой проект', type: 'demo', label: 'Демо-проект' };
let files = demoFiles.map(file => ({ ...file }));
let selectedFile = files[0];
let messages = [];
let demoTasks = ['Собрать идеи для проекта', 'Подготовить первую страницу', 'Показать результат друзьям'];
let completeTasks = [];
let writingFile = false;
let promptDraft = '';
let connectionVersion = 0;
let feedScrollTop = 0;
let feedObserver = null;
// The feed's layout: 1 — one post a screen, like TikTok; 2 or 3 — a grid with that many columns, like a photo
// library. Pinching moves between them, the button in the top left corner jumps between the feed and the grid.
let feedLayout = 1;
let gridColumns = 2; // the grid the button opens: the last one used
let gridScrollTop = 0;
let feedJump = null; // { id, nth, rect } — the post a grid tile opens in the feed, and where the tile was
let gridFocus = null; // { id, nth, rect } — the post the feed was on when it became a grid
let activity = { items: [], loaded: false, loading: false }; // the notification list, loaded when opened
let installPrompt = null; // Chrome's "install app" offer, kept for the button in settings
let localFeedPrefs = null;
let prefQuery = '';
let replyTarget = null; // { projectId, id, name } while answering a comment
const hiddenLocally = new Set(); // posts ("id") and comments ("c:id") reported in this session
let adObserver = null; // marks an ad the moment its first pixels scroll in
// The steps taken inside the app through a post: the post, all its updates, one update. Closing or «back»
// goes one step down the browser history while the step was ours; a post opened from a link closes to the feed.
const projectTrail = [];
let lastService = 'feed';
let renderedView = '';
let workspacePane = 'assistant';
let openStep = steamSteps[0].id;
let authMode = 'register';
let publishMedia = [];
let postDraft = null;
const loadedFonts = new Set();
const legacyScenes = ['forest', 'coast', 'board', 'analytics'];
let feedMuted = true;
// Browsers start sound only after a tap on the page: until then a feed video with sound on plays muted.
let soundBlocked = false;
let avatarDraft = null;
let liveEvents = null;
const reviewsCache = new Map();
// Sales: the slider walks the usual steps; the number above it takes any count typed in, up to COPIES_MAX.
const calculator = { price: 15, copies: 5000 };
const copySteps = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
const COPIES_MAX = 100000000;
let lastTap = { time: 0, id: '', count: 0 };
let tapTimer;
let pointerStart = null;
const TASTE_KEY = 'prostim-taste-v1';
let localTaste = emptyTaste();
let localStats = {};
let feedOrder = null;
const slideFrom = new Map(); // project id → slide it is leaving, for the dot that shrinks
let feedSeed = Math.floor(Math.random() * 1e6);
let pinnedProjectId = '';
let activeView = null;
let feedEvents = [];
let feedFlushTimer;
let tasteSaveTimer;
let feedRefreshing = false;
let pullState = null;
let wheelPull = { amount: 0, armed: false, last: 0, timer: null };
try {
  const savedTaste = JSON.parse(storage.getItem(TASTE_KEY) || '{}');
  localTaste = cleanTaste(savedTaste.taste);
  localStats = Object.fromEntries(Object.entries(savedTaste.stats || {}).map(([id, value]) => [id, cleanStats(value)]));
} catch {}
const ai = { pairAwake: true, pairGodot: false, pairEngine: 'claude', attachments: {}, workspaces: [], details: new Map(), trees: new Map(), git: new Map(), errors: new Map(), failedAt: new Map(), loading: new Set(), pairError: '', ownKeyOpen: '', ownKeySaving: false, file: null, pair: null, pairAllow: 'edit', pairOs: /Win/.test(globalThis.navigator?.userAgent || '') ? 'win' : 'unix', paired: null, draft: '', mode: 'edit', engine: {}, chat: {}, expanded: new Set(), treeFilter: '', sending: false };
// The task chat of a project: whether it follows its end, where the page was, whether the bars are folded.
const chatView = { stick: true, lastY: 0, reading: false };

const photos = {
  forest: 'https://images.squarespace-cdn.com/content/v1/616632df4479e534656ecf49/294a683d-1d98-44ae-8cf9-1ad265169dea/marita-kavelashvili-ugnrXk1129g-unsplash.jpg',
  coast: 'https://images.unsplash.com/photo-1681316152147-e8dffd56404c?fm=jpg&q=80&w=1800'
};
const categoryNames = { games: 'Игры', apps: 'Приложения', tools: 'Инструменты' };
const categoryIcons = { games: 'gamepad', apps: 'grid', tools: 'code' };
// Лента and ИИ-мир come first: they are what dotop is about now; Steam publishing is the last tab.
const services = [['feed', 'Лента'], ['ai', 'ИИ-мир'], ['steam', 'Steam']];
const sectionTitles = { feed: 'Лента', steam: 'Steam', ai: 'ИИ-мир', search: 'Обзор', inbox: 'Входящие', activity: 'Уведомления', me: 'Профиль', settings: 'Настройки', u: 'Автор', sparks: 'Искры', help: 'Справка', admin: 'Админка' };
const localMe = { handle: 'me', name: 'Вы', author: 'Вы', initials: 'Я', color: '#e5e1d8' };
const number = new Intl.NumberFormat(uiLocale());
const money = value => `$${number.format(Math.round(value))}`;
const canReachServer = typeof fetch === 'function' && /^https?:$/.test(globalThis.location?.protocol || '');

/* Server access */

// Each load of the page is a tab of its own: the server sends a change to the other tabs and devices of the
// person, not to the one that made it — this one already shows it (server/live.mjs).
const TAB_ID = `t${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

async function apiCall(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: method === 'GET' ? { 'X-Dotop-Lang': uiLang(), 'X-Dotop-Tab': TAB_ID } : { 'Content-Type': 'application/json', 'X-Dotop-Lang': uiLang(), 'X-Dotop-Tab': TAB_ID },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
    });
  } catch {
    // No answer at all: the browser's own words («Failed to fetch», «Load failed») mean nothing to a person.
    const error = new Error(globalThis.navigator?.onLine === false ? 'Нет интернета — проверь связь' : 'Нет связи с сервером — попробуй ещё раз');
    error.status = 0;
    throw error;
  }
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const error = new Error(data.error || `Ошибка ${response.status}`);
    error.status = response.status;
    if (response.status === 401 && me) { me = null; render(); }
    throw error;
  }
  return data;
}

// Plus ends at an exact moment (a trial day ends 24 hours after it started): the page reloads then, so
// the badge, the looks, the feed without ads and the cloud all end together, without a manual refresh.
let plusEndTimer = null;
function watchPlusEnd() {
  clearTimeout(plusEndTimer);
  const left = (remote?.account?.plusUntil || 0) - Date.now();
  if (left > 0 && left < 20 * 864e5) plusEndTimer = setTimeout(() => syncAll(), left + 1500);
}

function applyBootstrap(data) {
  remote = data;
  me = data.me;
  remote.userMap = new Map(data.users.map(user => [user.handle, user]));
  remote.taste = cleanTaste(data.taste);
  state.votes = data.votes;
  state.saved = data.saved;
  state.follows = data.follows;
  // A list asked for after this bootstrap was sent is newer: an older answer does not put it back.
  if (!data.workspacesStale) { ai.workspaces = data.workspaces || []; ai.workspacesAt = Date.now(); }
  remote.feedPrefs = cleanFeedPrefs(data.feedPrefs);
  remote.activity ||= { unread: 0 };
}

async function loadBootstrap() {
  const asked = workspacesAsked;
  const data = await apiCall('GET', '/api/bootstrap');
  applyBootstrap({ ...data, workspacesStale: workspacesAsked !== asked });
  watchPlusEnd();
}

async function reloadAll({ rerender = true } = {}) {
  if (!online) return;
  try {
    await flushFeedEvents();
    await loadBootstrap();
    connectEvents();
    if (rerender) renderKeepingInput();
  } catch {}
}

let liveEventsFor = '';
function connectEvents() {
  // Reloading the data keeps the channel that is already open for the same person: a new one would miss
  // whatever happened while it was connecting.
  if (liveEvents && liveEvents.readyState !== 2 && liveEventsFor === (me?.handle || '')) return;
  liveEvents?.close();
  liveEvents = null;
  liveEventsFor = '';
  if (!online || !me || typeof EventSource !== 'function') return;
  liveEvents = new EventSource(`/api/events?tab=${TAB_ID}`);
  liveEventsFor = me.handle;
  const parse = event => { try { return JSON.parse(event.data); } catch { return {}; } };
  // The channel drops (a proxy, a phone that slept) and comes back by itself; what happened in between is not
  // sent again, so everything is asked for anew and the screen catches up.
  let opened = false;
  liveEvents.addEventListener('open', () => {
    if (opened) { syncAll(); refreshWorkspaces(); if (ai.box) loadBox(true, true); }
    opened = true;
  });
  // A post, a person or the account changed: the screen shows it where it stands (see «Live updates» below).
  liveEvents.addEventListener('sync', event => applySync(parse(event)));
  liveEvents.addEventListener('task', event => onTaskEvent(parse(event)));
  liveEvents.addEventListener('workspaces', () => refreshWorkspaces());
  liveEvents.addEventListener('paired', event => { ai.paired = parse(event); toast(`Компьютер «${ai.paired.name}» подключён`); refreshWorkspaces(); });
  liveEvents.addEventListener('dm', () => syncAll());
  liveEvents.addEventListener('notice', event => toast(parse(event).text || ''));
  // The cloud computer moved (started, running, saving, stopped): its page and the hub redraw from the server.
  liveEvents.addEventListener('box', () => loadBox(true, true));
  // A payment settled (here, in Telegram or in another tab): balances, Plus and sparks come again.
  liveEvents.addEventListener('payment', () => syncAll());
  liveEvents.addEventListener('notify', event => onNotify(parse(event)));
  // The AI sorting a post's comments: progress, then the comments with its tags.
  liveEvents.addEventListener('triage', event => onTriageEvent(parse(event)));
}

function needLogin(reason = '') {
  if (!online || me) return false;
  openAuth('register', reason);
  return true;
}

/* Live updates. What changed on the server reaches the screen where it stands, like in TikTok and Instagram:
   a deleted post leaves the feed, a like on a comment or a new follower shows up, an edit appears in the other
   tabs — without a reload, without the feed jumping and without losing what is being typed. Someone else's new
   post does not reshuffle the feed. The server decides who gets what (server/live.mjs); coming back to the tab
   and a dropped channel load everything again and end the same way, in syncScreen. */

// The page behind an open window (a profile behind a post) missed a change: it is drawn again when it shows.
let screenStale = false;

function applySync(data) {
  if (!remote || !data) return;
  if (data.removed) dropProject(data.removed, { elsewhere: true });
  if (data.project?.id) {
    const before = projectById(data.project.id);
    replaceProject(data.project);
    patchProject(data.project.id, before);
    // A new post of the profile on screen (published from another device, or by someone followed): it shows there.
    if (!before && profileOnScreen(data.project.handle)) redrawPage();
  }
  if (data.user?.handle) applyUser(data.user);
  if (data.mine) applyMine(data.mine);
  if (data.account) syncAll();
}

// Everything loads again — the account changed elsewhere (Plus, a payment, a gift, settings in another tab), a
// message came, the channel came back — and the screen catches up in place.
let syncing = null;
let syncAgain = false;
function syncAll() {
  if (!online || !me) return Promise.resolve();
  if (syncing) { syncAgain = true; return syncing; }
  syncing = reloadAll({ rerender: false }).then(() => syncScreen()).finally(() => {
    syncing = null;
    if (syncAgain) { syncAgain = false; syncAll(); }
  });
  return syncing;
}

// A post that changed: its counts and buttons wherever it is on screen, the comments of the open post (the
// comment being written stays) and its card when its words or pictures changed.
const cardFields = ['title', 'summary', 'media', 'tags', 'links', 'stage', 'demo', 'video', 'category', 'ai', 'steam'];
function patchProject(id, before = null) {
  const project = projectById(id);
  if (!project) return;
  if (before && cardFields.some(key => JSON.stringify(before[key] ?? null) !== JSON.stringify(project[key] ?? null))) redrawCards(id);
  document.querySelectorAll?.(`[data-rail="${id}"]`).forEach(element => { element.innerHTML = railInner(project); });
  document.querySelectorAll?.(`[data-post-actions="${id}"]`).forEach(bar => { bar.outerHTML = postActionsHtml(project); });
  patchComments(id);
}

// A post's card in the feed drawn again, in its place: after the author changed it.
function redrawCards(id) {
  const project = projectById(id);
  if (!project || typeof document.createElement !== 'function') return;
  const feed = document.querySelector?.('#feed');
  document.querySelectorAll?.(`.feed-item[data-project="${id}"]`).forEach(item => {
    const fresh = htmlElement(feedItem(project, item.querySelector?.('.card-media')?.dataset.reason || '', item.dataset.boost || ''));
    if (!fresh) return;
    item.querySelectorAll?.('video').forEach(video => video.pause?.());
    feedObserver?.unobserve?.(item);
    adObserver?.unobserve?.(item);
    item.replaceWith(fresh);
  });
  if (feed) observeFeedItems(feed);
}

// The comments of an open post or comment sheet, drawn from the fresh post. The form below them is left as it
// is, with what is being written and whom it answers; a voice comment that is playing is not cut off.
function patchComments(id) {
  const project = projectById(id);
  const zone = modal.querySelector?.(`.comments-zone[data-comments="${id}"]`);
  if (!project || !zone || typeof document.createElement !== 'function') return;
  if ([...(zone.querySelectorAll?.('audio, video') || [])].some(media => !media.paused)) return;
  const fresh = document.createElement('div');
  fresh.innerHTML = commentsInner(project);
  const form = zone.querySelector?.('#comment-form');
  if (form) {
    [...zone.children].forEach(child => { if (child !== form) child.remove(); });
    [...fresh.children].forEach(child => { if (child.id !== 'comment-form') zone.insertBefore(child, form); });
  } else zone.replaceChildren(...fresh.children);
  const count = zone.previousElementSibling?.matches?.('.sheet-sub') ? zone.previousElementSibling.querySelector('span') : dialogContext?.kind === 'comments' ? modal.querySelector?.('.sheet-title span') : null;
  if (count) count.textContent = commentCount(project);
}

// Feed posts taken out without the feed jumping: a post above the one on screen takes its height with it.
function removeFeedItems(match) {
  const feed = document.querySelector?.('#feed');
  if (!feed) return;
  feed.querySelectorAll('.feed-item').forEach(item => {
    if (!match(item)) return;
    const above = item.offsetTop + item.offsetHeight <= feed.scrollTop + 1;
    const height = item.offsetHeight;
    if (item.dataset.project && activeView?.id === item.dataset.project) endView();
    item.querySelectorAll?.('video').forEach(video => video.pause?.());
    feedObserver?.unobserve?.(item);
    adObserver?.unobserve?.(item);
    item.remove();
    if (above) feed.scrollTop -= height;
  });
}

// The feed's order without the entries that are no longer there.
function pruneFeedOrder(drop) {
  if (!feedOrder) return;
  const drawn = feedOrder.drawn ?? feedOrder.entries.length;
  const removedDrawn = feedOrder.entries.slice(0, drawn).filter(drop).length;
  feedOrder.entries = feedOrder.entries.filter(entry => !drop(entry));
  if (feedOrder.drawn != null) feedOrder.drawn = Math.max(0, drawn - removedDrawn);
}

// A post that is gone — deleted here, in another tab, on another device or by its author: it leaves the feed,
// the grid, profiles and search where it stands, and the open post closes.
function dropProject(id, { elsewhere = false } = {}) {
  if (!remote || !id) return;
  const project = projectById(id);
  remote.projects = remote.projects.filter(item => item.id !== id);
  pruneFeedOrder(entry => entry.id === id);
  removeFeedItems(item => item.dataset.project === id);
  document.querySelectorAll?.(`.grid-tile[data-id="${id}"], [data-action="open-project"][data-id="${id}"]`).forEach(element => element.remove());
  const open = (route().section === 'project' && route().page === id) || (dialogContext?.id === id && ['project', 'comments'].includes(dialogContext.kind));
  if (open && modal.open) {
    closeDialog();
    if (elsewhere) toast(project && !isMine(project.handle) ? 'Автор удалил этот пост' : 'Пост удалён');
  }
  redrawPage();
}

// A person who changed — a new follower, a new name, picture or Plus: the profile on screen, the top bar,
// the authors on the feed's buttons.
// Whether the page on screen (or behind an open post) is this person's profile.
function profileOnScreen(handle) {
  const section = document.body.dataset.section;
  return Boolean(handle) && ((section === 'me' && isMine(handle)) || (section === 'u' && (route().page === handle || renderedView.startsWith(`u/${handle}/`))));
}

function applyUser(user) {
  updateUser(user);
  const section = document.body.dataset.section;
  const onProfile = profileOnScreen(user.handle);
  document.querySelectorAll?.('[data-rail]').forEach(element => {
    const project = projectById(element.dataset.rail);
    if (project?.handle === user.handle) element.innerHTML = railInner(project);
  });
  if (isMine(user.handle)) renderChrome(section || 'feed', route());
  if (onProfile) redrawPage();
}

// My likes, saves, follows, reposts and posts I follow, changed in another tab or on another device.
function applyMine(mine) {
  if (Array.isArray(mine.votes)) state.votes = mine.votes;
  if (Array.isArray(mine.saved)) state.saved = mine.saved;
  if (Array.isArray(mine.follows)) state.follows = mine.follows;
  if (Array.isArray(mine.watching)) remote.watching = mine.watching;
  if (Array.isArray(mine.reposted)) remote.reposted = mine.reposted;
  syncRails();
  syncPostActions();
}

// After fresh data from the server: what is on screen catches up where it stands. Counts and buttons, the
// comments of an open post, posts that are gone, no ads once Plus is on, the top bar; a page other than the
// feed is drawn again (now, or when the window over it closes).
function syncScreen() {
  if (!remote) return;
  const gone = id => Boolean(id) && !projectById(id);
  const plus = hasPlusNow();
  pruneFeedOrder(entry => gone(entry.id) || (plus && Boolean(entry.ad)));
  removeFeedItems(item => gone(item.dataset.project) || (plus && item.classList.contains('is-boosted')));
  document.querySelectorAll?.('.grid-tile[data-id], [data-action="open-project"][data-id]').forEach(element => { if (gone(element.dataset.id)) element.remove(); });
  syncRails();
  syncPostActions();
  const open = route().section === 'project' ? route().page : ['project', 'comments'].includes(dialogContext?.kind) ? dialogContext.id : '';
  if (open && modal.open) {
    if (gone(open)) closeDialog(); else patchComments(open);
  }
  renderChrome(document.body.dataset.section || 'feed', route());
  redrawPage();
}

// A page other than the feed is drawn again with the fresh data — now, or when the window over it closes
// (while a post is open, the page behind it cannot be drawn: render() only opens the post).
function redrawPage() {
  if (document.body.dataset.view === 'feed') return;
  if (modal.open || layer?.open || route().section === 'project') screenStale = true;
  else renderKeepingInput();
}

// An open post asks for itself: its comments and likes are fresh, and the server sends its changes from now on.
const freshAsked = new Map();
async function freshProject(id) {
  if (!online || !remote || !id || Date.now() - (freshAsked.get(id) || 0) < 2000) return;
  freshAsked.set(id, Date.now());
  try {
    const { project } = await apiCall('GET', `/api/projects/${encodeURIComponent(id)}?tab=${TAB_ID}`);
    const before = projectById(id);
    replaceProject(project);
    patchProject(id, before);
  } catch (error) {
    if (error.status === 404) dropProject(id, { elsewhere: true });
  }
}

/* Small helpers */

function myHandle() {
  return online ? me?.handle || '' : 'me';
}

function isMine(handle) {
  return Boolean(handle) && handle === myHandle();
}

function userByHandle(handle) {
  return remote?.userMap?.get(handle) || null;
}

function updateUser(user) {
  if (!user || !remote) return;
  remote.userMap.set(user.handle, user);
  const index = remote.users.findIndex(item => item.handle === user.handle);
  if (index >= 0) remote.users[index] = user; else remote.users.push(user);
  if (me?.handle === user.handle) me = user;
  // Posts and comments carry their author's name and picture: a new name or photo shows on them at once.
  const card = { initials: user.initials, color: user.color, avatar: user.avatar || '' };
  for (const project of remote.projects || []) {
    if (project.handle === user.handle) Object.assign(project, card, { author: user.name });
    for (const comment of project.comments || []) if (comment.handle === user.handle) Object.assign(comment, card, { name: user.name });
  }
}

function projects() {
  if (online) return remote.projects;
  return [...state.projects, ...demoProjects];
}

function projectById(id) {
  return projects().find(project => project.id === id);
}

function replaceProject(project) {
  const index = remote.projects.findIndex(item => item.id === project.id);
  if (index >= 0) remote.projects[index] = project; else remote.projects.unshift(project);
}

function persist() {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    if (!online) toast('Сохранится только до закрытия вкладки');
  }
}

function toast(text) {
  if (!text) return;
  clearTimeout(toastTimer);
  // A modal dialog sits above everything else: the toast goes inside the topmost open one, or it would
  // be hidden behind it (a payment error under the Plus window said nothing).
  const openDialogs = () => { try { return [commentMenuHost, layer, modal]; } catch { return [modal]; } };
  const host = openDialogs().find(dialog => dialog?.open) || document.body;
  if (toastElement.parentNode !== host) host.appendChild?.(toastElement);
  toastElement.textContent = text;
  toastElement.classList.add('visible');
  toastTimer = setTimeout(() => toastElement.classList.remove('visible'), 3200);
}

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(part => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  const [section = '', page = '', extra = '', more = ''] = parts;
  return { section: section || 'feed', page, extra, more };
}

function go(hash) {
  if (modal.open) modal.close();
  dialogContext = null;
  if (route().section === 'project' && history.replaceState) {
    projectTrail.length = 0;
    history.replaceState(null, '', hash);
    render(false);
  } else location.hash = hash;
}

function isCompact() {
  return Boolean(window.matchMedia?.('(max-width: 1100px)').matches);
}

function uploadUrl(value) {
  return /^\/uploads\/[\w.-]+$/.test(value || '') ? value : '';
}

function avatar(person, className = '') {
  const color = /^#[0-9a-f]{6}$/i.test(person?.color || '') ? person.color : '#cfd9c4';
  const motion = person?.look?.motion;
  const motionUrl = uploadUrl(motion?.url);
  const big = /\b(xl|xxl|pcard-ava)\b/.test(className);
  if (motionUrl && motion.type === 'video' && big) return `<span class="avatar ${className} photo motion" style="--avatar:${color}"><video src="${motionUrl}" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video></span>`;
  const photo = motionUrl && motion.type === 'image' ? motionUrl : uploadUrl(person?.avatar);
  return `<span class="avatar ${className} ${photo ? 'photo' : ''}" style="--avatar:${color}">${photo ? `<img src="${photo}" alt="" loading="lazy">` : escapeHtml(person?.initials || (person?.name || 'Я').slice(0, 1))}</span>`;
}

// The Plus mark next to a name, like a verified tick.
function plusBadge(person, big = false) {
  if (!person?.plus) return '';
  return big ? `<button class="plus-badge big" data-action="plus" title="Плюс" aria-label="Аккаунт с Плюсом">${icon('crown')}</button>` : `<i class="plus-badge" title="Плюс" aria-label="Плюс">${icon('crown')}</i>`;
}

// Rating gauge around an avatar: a full circle of rounded segments, like a speedometer.
// Lit segments show the average rating out of 5, the colour shows the level (levelTiers in trust.js),
// and the rating itself sits under the avatar: 4,0 · 4,7 · 1,2.
const gaugeArcs = new Map();

function gaugePaths(count) {
  if (gaugeArcs.has(count)) return gaugeArcs.get(count); // kept for the level legend
  const radius = 46;
  const step = 360 / count;
  const gap = step * 0.5;
  const point = angle => `${(50 + radius * Math.cos(angle * Math.PI / 180)).toFixed(2)} ${(50 + radius * Math.sin(angle * Math.PI / 180)).toFixed(2)}`;
  // Starts at the bottom, under the rating, and goes clockwise.
  const paths = Array.from({ length: count }, (_, index) => `M${point(90 + index * step + gap / 2)}A${radius} ${radius} 0 0 1 ${point(90 + (index + 1) * step - gap / 2)}`);
  gaugeArcs.set(count, paths);
  return paths;
}

function ratingText(value) {
  return Number(value).toFixed(1).replace('.', ',');
}

// The rating as a thin ring around the avatar: a faint full track and a lit arc that starts at the bottom,
// under the rating, and runs clockwise as far as the average goes. One smooth stroke, so it reads as a
// gauge and not as the petals of a flower. The top level paints the arc as a rainbow.
function gaugeSvg(who, tier, count = 12) {
  const rated = Number(who?.ratingCount) > 0;
  const share = rated ? Math.max(0, Math.min(5, Number(who.ratingAverage) || 0)) / 5 : 0;
  const radius = 46;
  const length = 2 * Math.PI * radius;
  let arc = '';
  if (share && tier.legend) {
    const pieces = Math.max(1, Math.round(share * count * 4));
    const step = 360 / (count * 4);
    const point = angle => `${(50 + radius * Math.cos(angle * Math.PI / 180)).toFixed(2)} ${(50 + radius * Math.sin(angle * Math.PI / 180)).toFixed(2)}`;
    arc = Array.from({ length: pieces }, (_, index) => `<path class="lit" d="M${point(90 + index * step)}A${radius} ${radius} 0 0 1 ${point(90 + (index + 1) * step + 0.4)}" style="stroke:hsl(${Math.round(index * 360 / (count * 4))} 90% 72%)"/>`).join('');
  } else if (share) {
    arc = `<circle class="lit" cx="50" cy="50" r="${radius}" stroke-dasharray="${(share * length).toFixed(1)} ${length.toFixed(1)}" transform="rotate(90 50 50)"/>`;
  }
  return `<svg class="gauge" viewBox="0 0 100 100" aria-hidden="true" data-share="${share.toFixed(2)}"><circle class="track" cx="50" cy="50" r="${radius}"/>${arc}</svg>`;
}

function ringClass(tier, extra = '') {
  return ['lvl', extra, tier.aura ? 'aura' : '', tier.strong ? 'strong' : '', tier.legend ? 'legend' : ''].filter(Boolean).join(' ');
}

function ringAvatar(person, className = '', who = person, withScore = false) {
  const level = Number(who?.level);
  if (!level) return avatar(person, className);
  const tier = levelTier(level);
  const rated = Number(who.ratingCount) > 0;
  const title = `Уровень ${level}${rated ? ` · оценка ${ratingText(who.ratingAverage)}` : ''}`;
  return `<span class="${ringClass(tier)}" style="--ring:${tier.color}" title="${title}">${avatar(who?.look && !person.look ? { ...person, look: who.look } : person, className)}${gaugeSvg(who, tier)}${tier.strong ? '<i class="lvl-orbit" aria-hidden="true"></i>' : ''}${withScore && rated ? `<i class="lvl-score">${ratingText(who.ratingAverage)}</i>` : ''}</span>`;
}

function stars(value) {
  const full = Math.round(Number(value) || 0);
  return `<span class="stars" aria-hidden="true">${[1, 2, 3, 4, 5].map(index => `<i class="${index <= full ? 'on' : ''}">★</i>`).join('')}</span>`;
}

function timeAgo(timestamp) {
  if (!timestamp) return '';
  const seconds = (Date.now() - timestamp) / 1000;
  if (seconds < 60) return 'сейчас';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} мин назад`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} ч назад`;
  if (seconds < 86400 * 7) return `${Math.floor(seconds / 86400)} дн назад`;
  return new Date(timestamp).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
}

function clockTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
}

function voteCount(project) {
  return (Number(project.votes) || 0) + Number(state.votes.includes(project.id));
}

function projectComments(project) {
  return online ? project.comments : [...project.comments, ...(state.comments[project.id] || [])];
}

function commentCount(project) {
  return projectComments(project).length;
}

function emptyState(iconName, title, action = '', text = '') {
  return `<div class="empty">${icon(iconName)}<h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${action}</div>`;
}

function subnav(section, items, active) {
  return `<nav class="subnav" aria-label="Разделы">${items.map(([id, label]) => `<a href="#/${section}${id ? `/${id}` : ''}" class="${id === active ? 'active' : ''}" ${id === active ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;
}

function trustBadge(person, compact = false) {
  if (!person || person.official || !online) return person?.official ? `<span class="trust-pill official">${icon('check')} Официальный</span>` : '';
  const level = trustLevels[person.trust] || trustLevels.new;
  if (compact) return person.ratingCount ? `<span class="trust-mini trust-${escapeHtml(person.trust)}">★ ${String(person.ratingAverage).replace('.', ',')}</span>` : '';
  return `<button class="trust-pill trust-${escapeHtml(person.trust)}" data-action="trust-info" data-handle="${escapeHtml(person.handle)}">${person.ratingCount ? `${stars(person.ratingAverage)}<b>${String(person.ratingAverage).replace('.', ',')}</b><small>${person.ratingCount} · ${level.label}</small>` : `<b>${level.label}</b><small>нет оценок</small>`}</button>`;
}

function renderKeepingInput() {
  if (!chatInk && document.querySelector?.('.chat-strip')) noteChatInk();
  const values = [];
  for (const element of main.querySelectorAll?.('input[name], textarea[name]') || []) if (element.type !== 'file' && element.type !== 'radio' && element.type !== 'checkbox') values.push([element.name, element.value]);
  const focused = document.activeElement?.name;
  render();
  for (const [name, value] of values) {
    const element = main.querySelector?.(`[name="${name}"]`);
    if (element && 'value' in element && !element.value && value) element.value = value;
  }
  if (focused) main.querySelector?.(`[name="${focused}"]`)?.focus?.();
}

/* Messages */

function authorThread(project) {
  return { id: project.handle, handle: project.handle, name: project.author, initials: project.initials, color: project.color, unread: 0, messages: [] };
}

function threads() {
  if (online) return (remote.threads || []).map(thread => ({ ...thread, all: thread.messages.map(message => ({ ...message, time: clockTime(message.createdAt) })) }));
  const list = demoThreads.map(thread => ({ ...thread }));
  for (const id of Object.keys(state.dms)) {
    if (list.some(thread => thread.id === id)) continue;
    const author = projects().find(project => project.handle === id && id !== 'me');
    if (author) list.push(authorThread(author));
  }
  return list.map(thread => ({ ...thread, all: [...thread.messages, ...(state.dms[thread.id] || []).map(message => ({ ...message, from: 'me' }))] }));
}

function threadById(id) {
  const found = threads().find(thread => thread.id === id);
  if (found) return found;
  if (online) {
    const user = userByHandle(id);
    return user && !isMine(id) ? { id: user.handle, handle: user.handle, name: user.name, initials: user.initials, color: user.color, unread: 0, all: [] } : null;
  }
  const author = projects().find(project => project.handle === id && id !== 'me');
  return author ? { ...authorThread(author), all: [] } : null;
}

function threadUnread(thread) {
  return online ? thread.unread > 0 : Boolean(thread.unread) && !state.read.includes(thread.id);
}

function unreadCount() {
  if (online) return (remote?.threads || []).filter(thread => thread.unread > 0).length;
  return demoThreads.filter(thread => thread.unread && !state.read.includes(thread.id)).length;
}

/* Rendering */

function render(force = true) {
  const current = route();
  const landing = !renderedView;
  if (current.section === 'project' && renderedView) {
    openProjectRoute(current);
    return;
  }
  if (current.section !== 'project') routeProject = '';
  const section = current.section === 'project' ? 'feed' : current.section;
  const view = Object.hasOwn(sectionTitles, section) ? section : 'feed';
  if (services.some(([id]) => id === view)) lastService = view;
  if (view === 'feed' && current.section === 'feed') {
    const next = Object.hasOwn(categoryNames, current.page) ? current.page : 'all';
    if (next !== feedCategory) { feedCategory = next; feedScrollTop = 0; }
  }
  if (view === 'inbox' && current.page) markRead(current.page);
  document.body.dataset.section = view;
  document.body.dataset.view = view === 'feed' ? 'feed' : 'page';
  document.body.classList?.toggle?.('feed-grid-on', view === 'feed' && feedLayout > 1);
  // The folded bars of a project's task chat belong to that page only.
  if (!(current.section === 'ai' && current.page === 'w' && !current.more)) {
    document.body.classList?.remove?.('ws-reading', 'ws-away', 'ws-news');
    chatView.reading = false;
  }
  document.title = `${sectionTitles[view]} · dotop`;
  renderChrome(view, current);
  const key = view === 'feed' ? `feed:${feedCategory}` : `${view}/${current.page}/${current.extra}/${current.more}`;
  if (force || key !== renderedView || (screenStale && view !== 'feed')) {
    screenStale = false;
    const changedPage = key !== renderedView;
    if (view === 'steam') main.innerHTML = renderSteam(current.page);
    else if (view === 'ai') main.innerHTML = renderAi(current);
    else if (view === 'search') main.innerHTML = renderSearch();
    else if (view === 'inbox') main.innerHTML = renderInbox(current.page);
    else if (view === 'activity') main.innerHTML = renderActivity();
    else if (view === 'settings') main.innerHTML = renderSettings();
    else if (view === 'sparks') main.innerHTML = renderSparksPage();
    else if (view === 'help') main.innerHTML = renderHelp(current.page);
    else if (view === 'admin') main.innerHTML = renderAdmin(current.page);
    else if (view === 'me') main.innerHTML = online && !me ? renderAuthPage() : renderProfile(myHandle(), current.page);
    else if (view === 'u') main.innerHTML = isMine(current.page) ? renderProfile(myHandle(), current.extra) : renderProfile(current.page, current.extra);
    else main.innerHTML = renderFeed();
    renderedView = key;
    afterRender(view, changedPage, current);
    // A look at someone's profile counts in their statistics.
    if (changedPage && view === 'u' && online && !isMine(current.page)) queueFeedEvent({ type: 'profile', handle: current.page });
  }
  if (current.section === 'project') openProjectRoute(current, landing);
}

// #/project/<id> opens the post; #/project/<id>/updates — all its updates; #/project/<id>/update/<uid> — the
// page of one of them; #/project/<id>/stats — its statistics, for the author.
let routeProject = '';
function openProjectRoute(current = route(), landing = false) {
  const project = projectById(current.page);
  if (!project) return;
  if (routeProject !== project.id && !(lastOpen.id === project.id && Date.now() - lastOpen.at < 4000)) trackSignal(project, 'open', landing ? { source: 'link' } : {});
  routeProject = project.id;
  if (current.extra === 'update' && current.more) openUpdatePage(current.page, current.more);
  else if (current.extra === 'updates') openUpdatesPage(current.page);
  else if (current.extra === 'stats') openPostStats(current.page);
  else openProject(current.page);
}

function markRead(id) {
  if (online) {
    const thread = remote?.threads?.find(item => item.id === id);
    if (thread?.unread) {
      thread.unread = 0;
      apiCall('POST', `/api/messages/${encodeURIComponent(id)}/read`).catch(() => {});
    }
  } else if (!state.read.includes(id)) {
    state.read = [...state.read, id];
    persist();
  }
}

function renderChrome(view, current) {
  const isService = services.some(([id]) => id === view);
  if (isService) {
    topbar.innerHTML = `<nav class="services" aria-label="Сервисы">${services.map(([id, label]) => id === 'feed' && view === 'feed'
      ? `<a href="#/feed" class="active" aria-current="page" data-action="feed-modes" aria-haspopup="menu" aria-expanded="false" title="Что показывать: ${feedModeLabel()}"><i class="mode-dot ${feedMode === 'foryou' ? '' : 'custom'}" aria-hidden="true"></i>${label}</a>`
      : `<a href="#/${id}" class="${id === view ? 'active' : ''}" ${id === view ? 'aria-current="page"' : ''}>${label}</a>`).join('')}<i class="services-bar" aria-hidden="true"></i></nav>${view === 'feed' ? feedModeMenuHtml() + layoutButtonHtml() : ''}${bellHtml()}`;
    placeServicesBar();
  } else {
    const thread = view === 'inbox' && current.page ? threadById(current.page) : null;
    const title = thread ? thread.name : view === 'u' ? `@${current.page}` : view === 'me' && online && !me ? 'Вход' : sectionTitles[view];
    const back = thread || view === 'u' || view === 'settings' || view === 'sparks' || view === 'admin' || view === 'activity';
    const gear = `<a class="top-bell" href="#/settings" aria-label="Настройки">${icon('gear')}</a>`;
    const end = view === 'activity' ? (online && me ? `<button class="top-bell" data-action="notify-settings" aria-label="Настройки уведомлений">${icon('gear')}</button>` : '')
      : view === 'me' && (!online || me) ? `<span class="top-actions">${bellHtml()}${gear}</span>` : view === 'settings' ? '' : bellHtml();
    topbar.innerHTML = `${back ? `<button class="top-back" data-action="back" aria-label="Назад">${icon('chevronLeft')}</button>` : ''}<span class="top-title">${escapeHtml(title)}</span>${end}`;
  }
  const items = dockItems(view, current, isService);
  dock.dataset.service = isService ? view : lastService;
  dock.innerHTML = `<a class="dock-brand" href="#/feed" aria-label="dotop — лента"><span class="brand-mark">${logoMark}</span><span class="label">dotop</span></a>${items.map(item => item.button
    ? `<button class="dock-item ${item.center ? 'dock-publish' : ''} ${item.active ? 'active' : ''}" data-action="${item.button}" aria-label="${item.aria || item.label}">${icon(item.icon)}<span class="label">${item.label}</span></button>`
    : `<a class="dock-item ${item.active ? 'active' : ''}" href="${item.href}" ${item.active ? 'aria-current="page"' : ''} ${item.home ? 'data-action="home"' : ''}>${item.id === 'me' && me ? ringAvatar(me, 'dock-avatar') : icon(item.icon)}<span class="label">${item.label}</span>${item.badge ? `<i class="badge" aria-label="Непрочитанных: ${item.badge}">${item.badge}</i>` : ''}</a>`).join('')}<div class="dock-foot">${online ? (me ? `@${escapeHtml(me.handle)}` : 'Гость') : 'Локальный режим'} · Молдова</div>`;
}

// The bottom bar (the left rail on a computer) belongs to the service on screen: the feed keeps its own (home,
// explore, publish, inbox, profile); ИИ-мир has its projects, connecting, a new project in the middle and the
// spending dashboard; Steam has its overview, services, an application in the middle and «Мои игры» (my games on
// the way, applications and orders).
// Shared pages (profile, settings) keep the bar of the service they were opened from.
function dockItems(view, current, isService) {
  const service = isService ? view : lastService;
  const page = current?.page || '';
  const profileLabel = online && !me ? 'Войти' : 'Профиль';
  if (service === 'ai') {
    return [
      { id: 'home', href: '#/ai', label: 'Главная', icon: 'home', active: view === 'ai' && !page, home: true },
      { id: 'connect', href: '#/ai/connect', label: 'Подключить', icon: 'link', active: view === 'ai' && page === 'connect' },
      { button: 'guide', center: true, label: 'Проект', aria: 'Новый проект в ИИ-мире', icon: 'plus' },
      { button: 'cloud-usage', label: 'Расходы', aria: 'Расходы и баланс', icon: 'chart' },
      { id: 'me', href: '#/me', label: profileLabel, icon: 'user', active: view === 'me' }
    ];
  }
  if (service === 'steam') {
    return [
      { id: 'home', href: '#/steam', label: 'Главная', icon: 'home', active: view === 'steam' && !page, home: true },
      { id: 'services', href: '#/steam/services', label: 'Услуги', icon: 'briefcase', active: view === 'steam' && page === 'services' },
      { button: 'application', center: true, label: 'Заявка', aria: 'Подать заявку в Steam', icon: 'plus' },
      { id: 'mine', href: '#/steam/mine', label: 'Мои игры', icon: 'gamepad', active: view === 'steam' && page === 'mine' },
      { id: 'me', href: '#/me', label: profileLabel, icon: 'user', active: view === 'me' }
    ];
  }
  return [
    { id: 'home', href: `#/${lastService}`, label: 'Главная', icon: 'home', active: isService, home: true },
    { id: 'search', href: '#/search', label: 'Обзор', icon: 'search', active: view === 'search' },
    { button: 'publish', center: true, label: 'Опубликовать', aria: 'Опубликовать проект', icon: 'plus' },
    { id: 'inbox', href: '#/inbox', label: 'Входящие', icon: 'inbox', active: view === 'inbox', badge: unreadCount() },
    { id: 'me', href: '#/me', label: profileLabel, icon: 'user', active: view === 'me' }
  ];
}

let servicesBarX = null;

function placeServicesBar() {
  const nav = topbar.querySelector?.('.services');
  const bar = nav?.querySelector?.('.services-bar');
  const active = nav?.querySelector?.('a.active');
  if (!bar?.style || !active) return;
  const x = active.offsetLeft + active.offsetWidth / 2;
  if (servicesBarX !== null && servicesBarX !== x) {
    bar.style.transition = 'none';
    bar.style.transform = `translateX(${servicesBarX}px)`;
    void bar.offsetWidth;
    bar.style.transition = '';
  }
  bar.style.transform = `translateX(${x}px)`;
  servicesBarX = x;
}

const routeOrder = { feed: 0, ai: 1, steam: 2, search: 3, inbox: 4, activity: 4.5, me: 5, settings: 5.5, admin: 5.6, help: 5.7, u: 6 };

// New content slides in from the side we are moving to; inside a section it just fades up.
function animateRoute(before, after) {
  if (!before || before.key === after.key || typeof document.createElement !== 'function') return;
  const target = after.view === 'feed' ? document.querySelector('#feed') : main.firstElementChild;
  if (!target?.classList) return;
  const dir = before.view === after.view ? 0 : Math.sign((routeOrder[after.view] ?? 3) - (routeOrder[before.view] ?? 3));
  // Pages with pinned composers only fade: a moving parent would drag fixed elements along for a moment.
  const name = target.querySelector?.('.chat-composer, .workspace, .composer') ? 'route-fade' : 'route-in';
  target.style.setProperty('--dir', String(dir));
  target.classList.remove('route-in', 'route-fade');
  void target.offsetWidth;
  target.classList.add(name);
  target.addEventListener('animationend', () => target.classList.remove(name), { once: true });
}

// Big numbers count up the first time they scroll into view.
function countUp(root = main) {
  if (typeof IntersectionObserver !== 'function') return;
  const numbers = root.querySelectorAll?.('[data-count]:not([data-counted])') || [];
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const element = entry.target;
      // Hold the final width so nothing around the number jumps while it counts.
      element.style.minWidth = `${element.offsetWidth}px`;
      const end = Number(element.dataset.count) || 0;
      const suffix = element.textContent.replace(/[\d\s]/g, '');
      const start = performance.now();
      const step = now => {
        const t = Math.min(1, (now - start) / 1100);
        element.textContent = `${Math.round(end * (1 - (1 - t) ** 3))}${suffix}`;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.4 });
  numbers.forEach(element => { element.dataset.counted = '1'; observer.observe(element); });
}

function afterRender(view, changedPage, current) {
  endView();
  feedObserver?.disconnect();
  feedObserver = null;
  adObserver?.disconnect();
  adObserver = null;
  if (view === 'ai') afterAiRender(current, changedPage);
  if (view === 'steam') countUp();
  if (view === 'u' && current.extra === 'reviews') loadReviews(current.page);
  if (view === 'me' && current.page === 'reviews' && me) loadReviews(me.handle);
  if (view === 'activity') loadActivity();
  if (view !== 'feed') {
    if (changedPage && !(view === 'ai' && current.page === 'w' && !current.more)) { if (view === 'inbox' && route().page) scrollChatEnd(); else window.scrollTo?.(0, 0); }
    return;
  }
  if (feedLayout > 1) { setupFeedGrid(); return; }
  const feed = document.querySelector('#feed');
  if (!feed) return;
  sizeFeed(feed);
  watchFeedSize(feed);
  feed.scrollTop = feedScrollTop;
  // Opened from a grid tile: the feed starts on that post, and the post grows out of the tile.
  if (feedJump) {
    const jump = feedJump;
    feedJump = null;
    const item = feedItemFor(feed, jump.id, jump.nth);
    if (item) {
      feed.scrollTop = item.offsetTop;
      feedScrollTop = feed.scrollTop;
      if (jump.rect) requestAnimationFrame(() => growFromTile(item, jump.rect));
    }
  }
  feed.addEventListener('scroll', () => {
    feedScrollTop = feed.scrollTop;
    if (modeMenuOpen()) toggleModeMenu(false);
    // Decorative animations pause while the feed moves, so scrolling keeps the full frame rate.
    document.body.classList.add('scrolling');
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(() => document.body.classList.remove('scrolling'), 180);
  }, { passive: true });
  feed.addEventListener('wheel', onFeedWheel, { passive: true });
  feed.addEventListener('wheel', onPinchWheel, { passive: false });
  if (typeof IntersectionObserver === 'function' && feed.querySelectorAll) {
    feed.classList.add('io');
    markNextAds(feed);
    adObserver = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('near', entry.isIntersecting);
    }, { root: feed, threshold: 0 });
    feedObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        entry.target.classList.toggle('in-view', entry.isIntersecting);
        syncFeedVideo(entry.target);
        if (entry.isIntersecting) {
          if (entry.target.dataset?.boost) reportAd(entry.target.dataset.boost, 'seen');
          if (boostHidden(entry.target.nextElementSibling)) dropBoostHint(entry.target);
          beginView(entry.target);
          extendFeedNear(entry.target);
          preloadAhead(entry.target);
          warmFeedVideos(entry.target);
          warmGridStillsSoon(entry.target);
        } else if (activeView?.item === entry.target) endView();
      }
    }, { root: feed, threshold: 0.55 });
    observeFeedItems(feed);
  }
}

let scrollIdleTimer;

// Cards get a whole-pixel height: with a fractional one, snapping leaves a 1 px seam of the next card.
// A ResizeObserver keeps it right when styles arrive late or Safari's toolbar changes the viewport.
let feedResizeObserver = null;

function sizeFeed(feed = document.querySelector('#feed')) {
  if (!feed?.style || !feed.getBoundingClientRect || getComputedStyle(feed).position !== 'fixed') return;
  const height = Math.ceil(feed.getBoundingClientRect().height);
  const before = parseFloat(feed.style.getPropertyValue('--item-h')) || 0;
  if (!(height > 0) || before === height) return;
  // Keep the same card in place: without this a new height leaves the feed between two cards.
  const index = before ? Math.round(feed.scrollTop / before) : -1;
  feed.style.setProperty('--item-h', `${height}px`);
  if (index >= 0) { feed.scrollTop = index * height; feedScrollTop = feed.scrollTop; }
}

function watchFeedSize(feed) {
  feedResizeObserver?.disconnect();
  if (typeof ResizeObserver !== 'function') return;
  feedResizeObserver = new ResizeObserver(() => sizeFeed(feed));
  feedResizeObserver.observe(feed);
}

function observeFeedItems(feed) {
  feed.querySelectorAll('.feed-item:not([data-observed])').forEach(item => {
    item.dataset.observed = '1';
    feedObserver?.observe(item);
    if (item.classList.contains('is-boosted')) adObserver?.observe(item);
  });
}

/* Scenes: covers drawn from HTML and CSS, or uploaded screenshots */

function projectMedia(project) {
  const list = project.media || (project.images || []).map(url => ({ type: 'image', url }));
  return list.filter(item => uploadUrl(item.url) && ['image', 'video'].includes(item.type)).slice(0, 8);
}

function projectImages(project) {
  return projectMedia(project).filter(item => item.type === 'image').map(item => item.url);
}

function syncFeedVideo(item) {
  const video = item?.querySelector?.('video[data-feed-video]');
  if (!video) return;
  if (!video.dataset.tracked) {
    video.dataset.tracked = '1';
    let lastTime = 0;
    video.addEventListener('timeupdate', () => {
      const view = activeView;
      if (view && video.currentTime + 0.5 < lastTime && lastTime > 1 && view.item.contains?.(video) && view.rewatches < 2) {
        view.rewatches += 1;
        trackSignal(projectById(view.id), 'rewatch');
      }
      lastTime = video.currentTime;
    });
  }
  video.muted = feedMuted || soundBlocked;
  if (item.classList.contains('in-view') && !modal.open && !dataSaver) { restoreVideo(video); playFeedVideo(video); } else video.pause?.();
}

// Videos start the moment their post is on screen, the way TikTok does it. While a post is on screen the
// next video is fetched and stopped on its first frame: a phone's browser ignores preload="auto", so it is
// started muted for a moment and paused. The videos around get preload="auto"; the ones further away let
// go of their data, so a long feed never holds dozens of players and the posts far ahead do not take the
// connection from the one on screen. Videos arrive with preload="none" (rawMediaHtml) for the same reason.
const VIDEO_KEEP = 3; // posts before and after the one on screen whose videos keep their data

function warmFeedVideos(item) {
  const items = item?.parentElement?.children ? [...item.parentElement.children] : [];
  const at = items.indexOf(item);
  if (at < 0) return;
  let primed = dataSaver || slowConnection() || document.visibilityState === 'hidden';
  items.forEach((other, index) => {
    const video = other.querySelector?.('video[data-feed-video]');
    if (!video) return;
    const distance = index - at;
    if (Math.abs(distance) > VIDEO_KEEP) { releaseVideo(video); return; }
    restoreVideo(video);
    if (dataSaver || !distance) return;
    if (video.preload !== 'auto') video.preload = 'auto';
    if (distance > 0 && !primed) { primed = true; primeVideo(video); }
  });
}

function primeVideo(video) {
  if (video.dataset.primed || video.readyState >= 3 || typeof video.play !== 'function') return;
  video.dataset.primed = '1';
  video.muted = true;
  const stop = () => {
    video.removeEventListener('playing', stop);
    if (video.closest?.('.feed-item')?.classList?.contains('in-view')) return;
    video.pause();
    video.currentTime = 0;
  };
  video.addEventListener('playing', stop);
  video.play()?.catch?.(() => video.removeEventListener('playing', stop));
}

function releaseVideo(video) {
  const src = video.getAttribute?.('src');
  if (!src || (video.preload === 'none' && !video.readyState) || video.closest?.('.feed-item')?.classList?.contains('in-view')) return;
  video.pause?.();
  video.dataset.src = src;
  video.preload = 'none';
  video.removeAttribute('src');
  video.load?.();
  delete video.dataset.primed;
}

function restoreVideo(video) {
  if (!video.dataset?.src || video.getAttribute?.('src')) return;
  video.setAttribute('src', video.dataset.src);
  delete video.dataset.src;
}

function playFeedVideo(video) {
  video.play?.()?.catch?.(error => {
    if (video.muted || error?.name !== 'NotAllowedError') return;
    soundBlocked = true;
    video.muted = true;
    updateSoundButtons();
    video.play?.()?.catch?.(() => {});
  });
}

const soundOn = () => !feedMuted && !soundBlocked;

function soundButtonHtml() {
  const on = soundOn();
  return `<button class="sound-btn" data-action="toggle-sound" aria-pressed="${on}" aria-label="${on ? 'Выключить звук' : 'Включить звук'}">${icon(on ? 'soundOn' : 'soundOff')}</button>`;
}

function updateSoundButtons() {
  document.querySelectorAll?.('.sound-btn').forEach(button => { button.outerHTML = soundButtonHtml(); });
}

// One switch for the button on videos and the line in settings; the choice is remembered.
function setFeedSound(on, flash) {
  feedMuted = !on;
  soundBlocked = false;
  try { storage.setItem(SOUND_KEY, on ? '1' : '0'); } catch {}
  document.querySelectorAll?.('video[data-feed-video]').forEach(video => { video.muted = feedMuted; });
  updateSoundButtons();
  if (!flash) return;
  flash.querySelector?.('.sound-flash')?.remove?.();
  flash.insertAdjacentHTML?.('beforeend', `<span class="sound-flash" aria-hidden="true">${icon(on ? 'soundOn' : 'soundOff')}</span>`);
  const mark = flash.querySelector?.('.sound-flash');
  setTimeout(() => mark?.remove?.(), 800);
}

// Every picture of a post keeps its chosen point in view, in the feed, on the page and in thumbnails.
function mediaHtml(item, title, mode) {
  const html = rawMediaHtml(item, title, mode);
  const style = mode === 'player' ? '' : focusStyle(item.focus);
  return style ? html.replace(/<(img|video) /, `<$1 style="${style}" `) : html;
}

function rawMediaHtml(item, title, mode) {
  if (item.type === 'video') {
    const poster = uploadUrl(item.poster);
    // A thumbnail shows no big play button in the middle: like TikTok, a small mark at the bottom says it is
    // a video (thumbKindHtml), and the frame stays clean.
    if (mode === 'still') return poster ? `<div class="scene photo upload"><img src="${poster}" alt="${escapeHtml(title)}" loading="lazy" draggable="false"></div>` : `<div class="scene photo upload"><video src="${item.url}#t=0.5" muted playsinline preload="metadata"></video></div>`;
    if (mode === 'player') return `<div class="scene photo upload player"><video src="${item.url}" ${poster ? `poster="${poster}"` : ''} controls playsinline preload="metadata"></video></div>`;
    if (mode === 'preview') return `<div class="scene photo upload">${poster ? `<img src="${poster}" alt="${escapeHtml(title)}" draggable="false">` : `<video src="${item.url}#t=0.1" muted playsinline preload="metadata"></video>`}<span class="play-mark">${icon('play')}</span></div>`;
    // With a cover the video loads nothing until its post comes near (warmFeedVideos); without one it loads
    // its first frame to have something to show.
    return `<div class="scene photo upload video"><video src="${item.url}" ${poster ? `poster="${poster}"` : ''} muted loop playsinline preload="${poster ? 'none' : 'metadata'}" data-feed-video></video>${soundButtonHtml()}</div>`;
  }
  return `<div class="scene photo upload"><img src="${item.url}" alt="${escapeHtml(title || 'Скриншот проекта')}" loading="lazy" draggable="false"></div>`;
}

// A post without photos gets a poster: its title in the page font on the page colour.
function coverArt(project) {
  const theme = cleanTheme(project.theme);
  ensureFonts(fontFamiliesFor(project));
  const stage = labelOf(postStages, project.stage);
  return `<div class="scene cover-art ${themeClass({ ...theme, bg: theme.bg || '#1d2a14' })}" style="${themeVars({ ...theme, bg: theme.bg || '#1d2a14' })}"><span class="cover-art-glow"></span><div class="cover-art-inner"><span class="cover-art-icon">${icon(categoryIcons[project.category] || 'sparkle')}</span><b class="cover-art-title">${escapeHtml(project.title || 'Название проекта')}</b>${stage ? `<span class="cover-art-stage">${stage}</span>` : ''}</div></div>`;
}

function labelOf(options, key) {
  return options.find(([value]) => value === key)?.[1] || '';
}

function ensureFonts(keys) {
  for (const key of keys) {
    const family = pageFonts[key]?.family;
    if (!family || loadedFonts.has(key) || typeof document.createElement !== 'function' || !document.head?.appendChild) continue;
    loadedFonts.add(key);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${family}&display=swap`;
    document.head.appendChild(link);
  }
}

function slideKinds(project) {
  const media = projectMedia(project);
  if (media.length) return media.map(item => item.type);
  const count = Math.max(1, Math.min(3, Number(project.slides) || 1));
  return count === 3 ? ['cover', 'alt', 'feature'] : count === 2 ? ['cover', 'feature'] : ['cover'];
}

function scene(project, slide = 0, mode = 'feed') {
  const media = projectMedia(project);
  if (media.length) return mediaHtml(media[Math.min(slide, media.length - 1)], project.title || '', mode);
  if (!legacyScenes.includes(project.scene)) return coverArt(project);
  const kind = slideKinds(project)[slide] || 'cover';
  const type = project.scene;
  if (kind === 'feature') {
    return `<div class="scene feature ${type}"><div class="feature-inner"><span class="feature-icon">${icon(categoryIcons[project.category] || 'sparkle')}</span>${(project.tags || []).slice(0, 4).map(tag => `<span class="feature-chip">${escapeHtml(tag)}</span>`).join('')}</div></div>`;
  }
  if (type === 'forest' || type === 'coast') {
    return `<div class="scene photo ${type} ${kind === 'alt' ? 'alt' : ''}"><img src="${photos[type]}" alt="${type === 'forest' ? 'Лес в тумане' : 'Горное побережье'}" ${project.id === 'forest-light' ? '' : 'loading="lazy"'} referrerpolicy="no-referrer" draggable="false"></div>`;
  }
  if (type === 'analytics') {
    const bars = [18, 28, 22, 45, 32, 50, 41, 61, 55, 76, 68, 89, 73, 98];
    return `<div class="scene analytics"><div class="mock dash"><div class="mock-bar"><b>pulse</b><span class="live"><i></i>онлайн</span></div><div class="dash-metrics"><div><small>Посетители</small><strong>2 846</strong><em>↗ 12,8%</em></div><div><small>Просмотры</small><strong>8 421</strong><em>↗ 8,4%</em></div></div><div class="dash-chart">${bars.map((height, index) => `<i style="height:${height}%;transition-delay:${index * 35}ms"></i>`).join('')}</div></div></div>`;
  }
  if (kind === 'alt') {
    const rows = [[true, 78], [true, 62], [false, 84], [false, 55], [true, 70]];
    return `<div class="scene board"><div class="mock"><div class="mock-bar"><b>контур</b><span class="mock-progress"><i></i></span></div>${rows.map(([done, width]) => `<div class="todo-row ${done ? 'done' : ''}"><i>${done ? icon('check') : ''}</i><span class="sk" style="width:${width}%"></span></div>`).join('')}</div></div>`;
  }
  const columns = [['Идеи', '#c9e07f', 3], ['В работе', '#f0c97f', 2], ['Готово', '#8fcfa5', 2]];
  return `<div class="scene board"><div class="mock"><div class="mock-bar"><b>контур</b><i></i><i></i><i></i></div><div class="kanban">${columns.map(([name, color, count]) => `<div class="kan-col"><span><i style="background:${color}"></i>${name}</span>${Array.from({ length: count }, (_, index) => `<div class="kan-card"><em style="background:${color}"></em><span class="sk"></span><span class="sk" style="width:${[60, 45, 70][index]}%"></span></div>`).join('')}</div>`).join('')}</div></div></div>`;
}

/* Feed */

function currentTaste() {
  return online && me ? (remote.taste ||= emptyTaste()) : localTaste;
}

function statsFor(project) {
  return online ? project.stats : localStats[project.id];
}

function savesCount(project) {
  return online ? Number(project.saves) || 0 : Number(state.saved.includes(project.id));
}

function rankOptions(seed, pinned = '') {
  return { taste: currentTaste(), stats: Object.fromEntries(projects().map(project => [project.id, statsFor(project)])), seed, follows: state.follows, me: myHandle(), pinned, prefs: feedPrefs(), reposts: repostMap(), watching: watchingList() };
}

function feedPool() {
  const visible = projects().filter(visibleInFeed);
  const list = filterProjects(visible, { category: feedCategory });
  return { list: list.length ? list : visible, empty: !list.length };
}

function buildFeedOrder() {
  const { list, empty } = feedPool();
  const adState = { since: 0, next: 0 };
  let entries;
  if (feedMode === 'following') {
    const mine = followingEntries(list);
    const rest = rankFeed(list.filter(project => !mine.some(entry => entry.id === project.id)), rankOptions(feedSeed)).map(feedEntry);
    entries = mine.length ? [...mine, { sep: 'following-end' }, ...rest] : [{ sep: 'following-empty' }, ...rest];
  } else {
    const ranked = rankFeed(list, { ...rankOptions(feedSeed, pinnedProjectId), mode: feedMode });
    entries = [...(empty ? [{ sep: 'empty' }] : []), ...ranked.map(feedEntry)];
  }
  feedOrder = { key: feedKey(), rounds: 1, done: false, adState, entries: placeAds(entries, feedAds(), adState, houseAds()) };
  feedOrder.drawn = feedOrder.entries.length;
}

// Promoted posts the server picked for this viewer (none for Plus subscribers).
function feedAds() {
  if (!online) return [];
  return (remote?.ads || []).filter(ad => projectById(ad.projectId));
}

// dotop's own cards, in turn, one in every HOUSE_EVERY posts: Plus, ИИ-мир, publishing in Steam and the tips
// between them. Plus promises a feed without ads, so a subscriber sees none of them.
function houseAds() {
  if (!online || hasPlusNow()) return [];
  return ['plus', 'tip-sparks', 'house-ai', 'tip-boost', 'house-steam', 'tip-looks', 'plus', 'tip-ai', 'tip-pc'];
}

// Tips: dotop's own short how-to cards in the same slots, each a small vector scene that plays in a loop above
// the words — how sparks are earned, what they buy, promotion, ИИ-мир tasks and the cloud PC. Only transform and
// opacity move (on the compositor, like the ribbons); the scene stands still off screen and while scrolling.
// Every element comes in on one of five beats (a…e) and all leave together, so a scene reads as a short story.
const tipCards = {
  'tip-sparks': {
    tip: 'sparks', ribbons: 'sparks', title: 'Как получить искры', label: 'Подсказка dotop: как получить искры', href: '#/sparks', cta: 'Мои искры',
    perks: ['Напиши отзыв или отчёт о баге', 'Автор отдаёт его ИИ в работу', 'Вышло в обновлении — +50 искр']
  },
  'tip-looks': {
    tip: 'looks', ribbons: 'plus', title: 'Искры — на оформление', label: 'Подсказка dotop: оформление за искры', href: '#/sparks', cta: 'В магазин искр',
    perks: ['Темы профиля и украшения аватарки', 'Эффекты имени — навсегда, даже без Плюса', 'Неделя Плюса — за 300 искр']
  },
  'tip-boost': {
    tip: 'boost', ribbons: 'boost', title: 'Сутки в рекламе за искры', label: 'Подсказка dotop: продвижение за искры', href: '#/sparks', cta: 'Продвинуть пост',
    perks: () => [`До 300 показов в ленте за ${sparkPrices.boostDay} искр`, 'Пост поднимается между постами других', 'Подари искры автору, который тебе нравится']
  },
  'tip-ai': {
    tip: 'ai', ribbons: 'ai', title: 'Задача для ИИ с телефона', label: 'Подсказка dotop: задачи для ИИ', href: '#/ai', cta: 'Открыть ИИ-мир',
    perks: ['Claude Code и Codex — в папке твоего проекта', 'Пиши задачу с телефона, где бы ни был', 'Видно каждый шаг: файлы, правки, тесты']
  },
  'tip-pc': {
    tip: 'pc', ribbons: 'pc', title: 'Облачный ПК в ИИ-мире', label: 'Подсказка dotop: облачный ПК', href: '#/ai/connect/box', cta: 'Про облачный ПК',
    perks: ['Компьютер в облаке — свой не нужен', 'Запускай с iPhone и Android', 'Почасово с баланса, 10 часов — в Плюсе']
  }
};

const tipScenes = {
  sparks: () => `<div class="ts-card ts-comment a"><span class="ts-ava"></span><span class="ts-lines"><b>@ты</b><small>Вылетает на 2-м уровне</small></span></div>`
    + `<div class="ts-chip ts-work b">${icon('sparkle')}<span>ИИ чинит</span></div>`
    + `<div class="ts-card ts-update c"><span class="ts-ok">${icon('check')}</span><span class="ts-lines"><b>Обновление 1.2</b><small>Исправлен вылет</small></span></div>`
    + `<div class="ts-reward">${icon('sparkle')}<b>+50</b></div>`
    + [[-34, -22], [30, -30], [-40, 10], [38, 6], [-8, -40], [12, 30]].map(([x, y], index) => `<i class="ts-bit" style="--x:${x}cqw;--y:${y}cqw;--n:${index}"></i>`).join(''),
  looks: () => `<div class="ts-profile a"><div class="ts-banner"><i class="t1"></i><i class="t2"></i><i class="t3"></i></div><span class="ts-face"><i class="ts-frame c"></i><span class="ts-ava big"></span></span><b class="ts-name"><span>Твоё имя</span><span class="ts-gold d">Твоё имя<i class="ts-shine"></i></span></b><small class="ts-handle">@ты · уровень 7</small></div>`
    + `<div class="ts-chip ts-price e">${icon('sparkle')}<span>400 искр · навсегда</span></div>`,
  boost: () => `<div class="ts-feed">${[0, 1, 2].map(index => `<div class="ts-post ${index === 2 ? 'mine' : ''}"><span class="ts-thumb"></span><span class="ts-lines"><b>${index === 2 ? 'Твой пост' : 'Пост'}</b><small>${index === 2 ? 'Реклама · 1 день' : '@автор'}</small></span>${index === 2 ? `<span class="ts-mega">${icon('megaphone')}</span>` : ''}</div>`).join('')}</div>`
    + `<div class="ts-count d"><small>показов</small><span class="ts-roll"><span class="ts-col"><b>0</b><b>86</b><b>172</b><b>300</b></span></span></div>`
    + `<div class="ts-chip ts-gift e">${icon('sparkle')}<span>${sparkPrices.boostDay} искр · 1 день</span></div>`,
  ai: () => `<div class="ts-phone"><div class="ts-prompt a"><span class="ts-type">Почини вылет на 2-м уровне</span><i class="ts-cover"></i></div>`
    + [['doc', 'Читает 12 файлов', 'b'], ['pen', 'Правит 3 файла', 'c'], ['check', 'Тесты пройдены', 'd']].map(([name, text, beat]) => `<div class="ts-step ${beat}">${icon(name)}<span>${text}</span></div>`).join('')
    + `<div class="ts-chip ts-done e">${icon('check')}<span>Готово</span></div></div>`,
  pc: () => `<div class="ts-window a"><div class="ts-bar"><i></i><i></i><i></i><span class="ts-live">Запущен</span></div><div class="ts-term"><span class="b">$ npm run build</span><span class="c">✓ собрано за 14 с</span><span class="d">$ git push</span></div></div>`
    + `<div class="ts-mini"><span class="ts-handset">${icon('phone')}</span><span class="ts-wire">${[0, 1, 2].map(index => `<i style="--n:${index}"></i>`).join('')}</span><span class="ts-cloud">${icon('cloud')}</span></div>`
};

function tipArtHtml(card) {
  return `<div class="plus-promo-art promo-${card.ribbons}" aria-hidden="true">${card.ribbons === 'plus' ? '<span class="pearl-sheen"></span>' : ''}${promoRibbonsHtml(card.ribbons)}<div class="promo-hero tip-hero"><div class="tip-stage ts-${card.tip}">${tipScenes[card.tip]()}</div></div></div>`;
}

const houseCards = {
  ...tipCards,
  'house-ai': {
    kind: 'ai', icon: 'sparkle', title: 'ИИ-мир', label: 'Реклама dotop: ИИ-мир', href: '#/ai', cta: 'Открыть ИИ-мир',
    perks: ['Отзыв из комментария — сразу задача для ИИ', 'Claude Code и Codex работают в папке твоего проекта', 'Видно каждый шаг: файлы, правки, команды']
  },
  'house-steam': {
    kind: 'steam', icon: 'gamepad', title: 'Выпустим твою игру в Steam', label: 'Реклама dotop: издательство в Steam', href: '#/steam', cta: 'Подробнее об издательстве',
    perks: () => [`Берём ${Math.round(PUBLISHER_FEE * 100)}% с выплаты Steam`, 'Права на игру остаются у тебя', 'Steam, договор и выплаты — на нас']
  }
};


// The picture of an own ad card. No orbits or rings: wide glowing ribbons of a finite length whose two ends
// run off the card (one comes up from the bottom, the other leaves at a side) and drift a little, a background
// of the card's own, and the service's mark in the middle.
// Steam — flat dark navy with a fine grip texture like a gamepad's and flat game glyphs drifting slowly behind
//         the Steam logo; ribbons in Steam blues.
// ИИ-мир — violet: a dot grid with our sparkles drifting, ribbons from violet to pink and cyan, the sparkle mark.
// Plus — pearl in everything: a nacre sheen, pastel pearl ribbons, the crown on a pearl tile, pearl title and button.
const PEARL_STOPS = [[0, '#ffc9e6'], [0.22, '#dccbff'], [0.45, '#bfe6ff'], [0.68, '#c8ffe8'], [0.86, '#fff0c4'], [1, '#ffc9e6']];
const promoRibbons = {
  steam: [
    { d: 'M-70 470 A 270 300 0 0 1 470 470', width: 34, stops: [[0, '#1a9fff', 0.55], [0.5, '#66c0f4', 0.85], [1, '#1a9fff', 0.55]], move: '--dx:2%;--dy:-1.5%;--rot:2deg;--t:13s' },
    { d: 'M-70 700 C -20 560 50 430 130 450 S 200 600 270 560 S 340 380 480 360', width: 46, stops: [[0, '#1a9fff', 0], [0.3, '#1a9fff', 0.95], [0.7, '#66c0f4', 1], [1, '#c7d5e0', 0.5]], move: '--dx:-2.5%;--dy:1.5%;--rot:-2deg;--t:11s;--delay:-4s' }
  ],
  ai: [
    { d: 'M-70 200 A 270 250 0 0 0 470 200', width: 30, stops: [[0, '#7c6cff', 0.55], [0.5, '#c4b3ff', 0.9], [1, '#67e8f9', 0.55]], move: '--dx:-2%;--dy:-1%;--rot:-2.5deg;--t:12s' },
    { d: 'M480 660 C 380 520 260 600 200 480 S 60 300 -80 340', width: 44, stops: [[0, '#7c6cff', 0.2], [0.4, '#a78bfa', 0.95], [0.75, '#f0abfc', 0.9], [1, '#67e8f9', 0.4]], move: '--dx:2.5%;--dy:-1.5%;--rot:2deg;--t:10s;--delay:-3s' },
    { d: 'M-60 120 C 40 40 120 200 200 120 S 360 40 460 130', width: 16, stops: [[0, '#b9a3ff', 0], [0.5, '#e0d4ff', 0.75], [1, '#67e8f9', 0]], move: '--dx:3%;--dy:1%;--rot:1.5deg;--t:9s;--delay:-6s' }
  ],
  sparks: [
    { d: 'M-70 470 A 270 300 0 0 1 470 470', width: 32, stops: [[0, '#ff7a2e', 0.5], [0.5, '#ffd36e', 0.9], [1, '#ffb03b', 0.5]], move: '--dx:2%;--dy:-1%;--rot:2deg;--t:12s' },
    { d: 'M-70 700 C -20 560 50 440 130 460 S 200 600 270 560 S 340 380 480 360', width: 44, stops: [[0, '#ff5f3d', 0.2], [0.35, '#ffb03b', 0.95], [0.75, '#ffe08a', 0.95], [1, '#ff7a2e', 0.4]], move: '--dx:-2.5%;--dy:1.5%;--rot:-2deg;--t:10s;--delay:-4s' }
  ],
  boost: [
    { d: 'M-70 200 A 270 250 0 0 0 470 200', width: 30, stops: [[0, '#ff2e63', 0.55], [0.5, '#ff7ab0', 0.9], [1, '#ffb03b', 0.55]], move: '--dx:-2%;--dy:-1%;--rot:-2.5deg;--t:12s' },
    { d: 'M480 660 C 380 520 260 600 200 480 S 60 300 -80 340', width: 44, stops: [[0, '#ff2e63', 0.2], [0.4, '#ff5f3d', 0.95], [0.75, '#ffb03b', 0.9], [1, '#ff7ab0', 0.4]], move: '--dx:2.5%;--dy:-1.5%;--rot:2deg;--t:10s;--delay:-3s' }
  ],
  pc: [
    { d: 'M-70 470 A 270 300 0 0 1 470 470', width: 32, stops: [[0, '#3b82f6', 0.55], [0.5, '#67e8f9', 0.9], [1, '#3b82f6', 0.55]], move: '--dx:2%;--dy:-1.5%;--rot:2deg;--t:13s' },
    { d: 'M-70 700 C -20 560 50 430 130 450 S 200 600 270 560 S 340 380 480 360', width: 44, stops: [[0, '#2563eb', 0], [0.3, '#38bdf8', 0.95], [0.7, '#67e8f9', 1], [1, '#a5b4fc', 0.5]], move: '--dx:-2.5%;--dy:1.5%;--rot:-2deg;--t:11s;--delay:-4s' }
  ],
  plus: [
    { d: 'M-70 470 A 270 300 0 0 1 470 470', width: 32, stops: PEARL_STOPS.map(([at, color]) => [at, color, 0.85]), move: '--dx:2%;--dy:-1%;--rot:2deg;--t:12s' },
    { d: 'M-70 700 C -20 560 50 440 130 460 S 200 600 270 560 S 340 380 480 360', width: 46, stops: PEARL_STOPS.map(([at, color]) => [at, color, 0.95]), move: '--dx:-2.5%;--dy:1.5%;--rot:-2deg;--t:10s;--delay:-4s' },
    { d: 'M-60 110 C 40 30 120 190 200 110 S 360 30 460 120', width: 14, stops: PEARL_STOPS.map(([at, color]) => [at, color, 0.6]), move: '--dx:3%;--dy:1%;--rot:1.5deg;--t:9s;--delay:-6s' }
  ]
};

// A ribbon is its own element, so it drifts on the compositor, and a wider faint copy underneath makes it glow.
// Its gradient stands still: light sliding along it (an SVG animation) redrew the whole ribbon every frame.
function promoRibbonsHtml(kind) {
  return promoRibbons[kind].map(({ d, width, stops, move }, index) => {
    const id = `rb-${kind}-${index}`;
    return `<svg class="ribbon" viewBox="0 0 400 640" preserveAspectRatio="xMidYMid slice" style="${move}"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="-80" y1="0" x2="480" y2="0" spreadMethod="reflect">${stops.map(([at, color, alpha = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</linearGradient></defs><path class="ribbon-glow" d="${d}" stroke="url(#${id})" stroke-width="${width + 28}"/><path d="${d}" stroke="url(#${id})" stroke-width="${width}"/></svg>`;
  }).join('');
}

// Background glyphs: [icon, left %, top %, size px, turn °]
const promoGlyphs = {
  steam: [['gPad', 4, 3, 34, -14], ['gTri', 30, 6, 20, 12], ['gBlaster', 58, 2, 36, 8], ['gDpad', 84, 7, 26, -6], ['gCoin', 16, 17, 22, 0], ['gSword', 44, 15, 30, -20], ['gX', 72, 19, 18, 0], ['gHeart', 92, 25, 20, 10], ['gStick', 2, 31, 30, 6], ['gRing', 28, 30, 18, 0], ['gTrophy', 66, 33, 28, -8], ['gAim', 86, 42, 28, 0], ['gDice', 10, 47, 24, 16], ['gBomb', 38, 46, 26, -10], ['gSquare', 58, 50, 18, 12], ['gPotion', 78, 58, 26, 8], ['gPad', 20, 61, 32, 12], ['gTri', 46, 64, 18, -18], ['gDpad', 4, 74, 24, 10], ['gBlaster', 64, 72, 34, -12], ['gX', 32, 80, 18, 0], ['gCoin', 88, 80, 22, 0], ['gSword', 12, 89, 28, 24], ['gStick', 50, 88, 30, -6], ['gHeart', 74, 92, 20, -10]],
  ai: [['sparkle', 6, 4, 22, 0], ['sparkle', 38, 9, 14, 0], ['sparkle', 70, 5, 26, 0], ['sparkle', 90, 18, 16, 0], ['sparkle', 18, 22, 16, 0], ['sparkle', 56, 26, 12, 0], ['sparkle', 4, 40, 26, 0], ['sparkle', 84, 40, 22, 0], ['sparkle', 30, 50, 14, 0], ['sparkle', 66, 56, 18, 0], ['sparkle', 12, 66, 18, 0], ['sparkle', 46, 72, 24, 0], ['sparkle', 88, 70, 14, 0], ['sparkle', 26, 86, 16, 0], ['sparkle', 72, 88, 22, 0]],
  plus: [['sparkle', 12, 10, 18, 0], ['sparkle', 82, 14, 24, 0], ['sparkle', 6, 46, 14, 0], ['sparkle', 90, 50, 16, 0], ['sparkle', 70, 6, 12, 0]]
};

function promoPatternHtml(kind) {
  const glyphs = promoGlyphs[kind].map(([name, left, top, size, turn], index) => `<span class="pg" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;rotate:${turn}deg;--d:${-index * 0.4}s">${icon(name)}</span>`).join('');
  return `${kind === 'plus' ? '<span class="pearl-sheen"></span>' : ''}<div class="promo-pattern">${glyphs}</div>`;
}

function promoArtHtml(kind) {
  const scene = promoRibbons[kind] ? kind : 'plus';
  const mark = scene === 'steam' ? `<span class="hero-mark steam-mark">${icon('steam')}</span>` : scene === 'ai' ? `<span class="hero-mark ai-mark">${icon('sparkle')}</span>` : `<span class="hero-mark plus-mark-tile">${icon('crown')}</span>`;
  return `<div class="plus-promo-art promo-${scene}" aria-hidden="true">${promoPatternHtml(scene)}${promoRibbonsHtml(scene)}<div class="promo-hero">${mark}</div></div>`;
}

function houseFeedItem(id) {
  const card = houseCards[id];
  if (!card) return '';
  const perks = (typeof card.perks === 'function' ? card.perks() : card.perks).map(perk => `<li>${icon('check')}${escapeHtml(perk)}</li>`).join('');
  const look = card.tip ? `house-tip tip-${card.tip}` : `house-${card.kind}`;
  return `<section class="feed-item is-boosted house-card" data-boost="${id}" aria-label="${escapeHtml(card.label)}"><article class="card"><div class="card-media plus-promo ${look}" data-action="house-tap">${boostSkipHtml()}${card.tip ? tipArtHtml(card) : promoArtHtml(card.kind)}<div class="card-shade"></div><div class="card-info">${adLabelHtml(null, id)}<h2 class="plus-promo-title">${escapeHtml(card.title)}</h2><ul class="plus-promo-perks">${perks}</ul><a class="btn btn-grad plus-promo-cta" href="${card.href}" data-action="house-open" data-id="${id}">${escapeHtml(card.cta)}</a></div></div></article></section>`;
}

// «Пропустить» sits on the picture itself: on a computer the card also holds the button rail, and the
// pill used to hang over its edge. Inside the media it also survives a slide change.
function boostSkipHtml() {
  return `<button class="boost-skip" data-action="boost-skip">Пропустить ${icon('skip')}</button>`;
}

function plusFeedItem() {
  const perks = plusPlan.perks.slice(0, 3).map(perk => `<li>${icon('check')}${escapeHtml(perk)}</li>`).join('');
  return `<section class="feed-item is-boosted plus-card" data-boost="plus" aria-label="Реклама dotop: ${plusPlan.title}"><article class="card"><div class="card-media plus-promo house-plus" data-action="house-tap">${boostSkipHtml()}${promoArtHtml('plus')}<div class="card-shade"></div><div class="card-info">${adLabelHtml(null)}<h2 class="plus-promo-title">${plusPlan.title}</h2><ul class="plus-promo-perks">${perks}</ul><button class="btn btn-grad plus-promo-cta" data-action="plus">${remote?.account?.plusTrial ? `Попробовать бесплатно · ${plusPlan.trialHours} часа` : `Первый месяц · ${usd(remote?.account?.plusPrice || plusPlan.price)}`}</button></div></div></article></section>`;
}

// The card before an ad gets a pearly wave along its bottom edge and a «skip» pill, so the ad never
// comes as a surprise and can be jumped over in one tap.
//
// Ad markup avoids the names ad blockers hide everywhere (`.is-ad`, `.ad-label`, `.ad-frame` are in
// EasyList, RuAdList and AdGuard): with a blocker on a computer the ad card vanished, the hint before it
// stayed, and the feed went from «Дальше реклама» straight to an ordinary post.
function markNextAds(feed = document.querySelector('#feed')) {
  feed?.querySelectorAll?.('.feed-item.is-boosted').forEach(ad => {
    // The light around the screen is dotop's own sign (Plus, ИИ-мир, Steam, tips); a post someone paid to
    // promote carries only its label and «Пропустить».
    const own = ownBoost(ad);
    const frame = ad.querySelector?.('.card-media');
    if (own && frame && !frame.querySelector?.('.boost-frame')) frame.insertAdjacentHTML?.('beforeend', adFrameHtml());
    const before = ad.previousElementSibling;
    if (!before?.classList?.contains('feed-item') || before.classList.contains('is-boosted')) return;
    if (boostHidden(ad)) { dropBoostHint(before); return; }
    before.classList.add('before-boost');
    // The hint before it: the rainbow before dotop's own card, one calm gold before a paid ad.
    before.classList.toggle('before-own', own);
    const media = before.querySelector?.('.card-media');
    if (media && !media.querySelector?.('.boost-glow')) media.insertAdjacentHTML?.('beforeend', adGlowHtml());
  });
}

function ownBoost(ad) {
  return Boolean(ad?.classList?.contains('house-card') || ad?.classList?.contains('plus-card'));
}

// Something on the page still hid the ad (a blocker rule written for this site): the card before it laid
// out, the ad did not. Then there is nothing to announce.
function boostHidden(ad) {
  const before = ad?.previousElementSibling;
  if (typeof ad?.getClientRects !== 'function' || typeof before?.getClientRects !== 'function') return false;
  return before.getClientRects().length > 0 && ad.getClientRects().length === 0;
}

function dropBoostHint(item) {
  if (!item?.classList?.contains('before-boost')) return;
  item.classList.remove('before-boost', 'before-own');
  item.querySelectorAll?.('.boost-glow, .boost-next').forEach(node => node.remove?.());
}

// dotop's own card is recognisable by its light, not only by its label: the whole edge of the screen glows
// in the same colours as the hint before it. The line draws itself from the top centre as soon as the ad starts
// to scroll in, the halo breathes, and a spark runs back and forth around the frame.
function adFrameHtml() {
  return '<div class="boost-frame" aria-hidden="true"><span class="frame-line"></span><span class="frame-comet"></span></div>';
}

// Like the edge light of the new Siri, but only along the bottom: the screen glows from below
// a moment before an ad, with a pill to skip it.
function adGlowHtml() {
  return `<div class="boost-glow" aria-hidden="true"><span class="glow-line"></span></div><button class="boost-next" data-action="boost-skip" aria-label="Дальше реклама — пропустить">${icon('megaphone')}<span>Дальше реклама</span><b>Пропустить ${icon('skip')}</b></button>`;
}

const adReported = new Set();
function reportAd(id, event) {
  const key = `${event}:${id}`;
  if (!online || !id || id === 'plus' || houseCards[id] || adReported.has(key) || typeof fetch !== 'function') return;
  adReported.add(key);
  fetch(`/api/boosts/${encodeURIComponent(id)}/${event}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
}

function skipAd(from) {
  const feed = document.querySelector('#feed');
  const item = from?.closest?.('.feed-item');
  if (!feed || !item) return;
  const ad = item.classList.contains('is-boosted') ? item : item.nextElementSibling;
  // The ad may be the last card loaded so far: grow the feed first, then jump past it.
  if (ad && !ad.nextElementSibling) extendFeedNear(ad);
  const next = ad?.classList?.contains('is-boosted') ? ad.nextElementSibling : item.nextElementSibling;
  if (next) feed.scrollTo?.({ top: next.offsetTop, behavior: 'smooth' });
}

// What an ad is and who pays for it, from the «Реклама» label on the card.
function openAdInfo(id) {
  if (houseCards[id]?.tip) {
    showDialog(`<div class="sheet-body boost-info"><span class="boost-info-mark">${icon('bulb')}</span><h2 id="modal-title">Подсказка dotop</h2><p class="hub-hint">Короткие карточки о том, как устроен dotop: искры, оформление, продвижение и ИИ-мир. Они стоят на месте рекламы dotop — одна на ${HOUSE_EVERY} постов — и не показываются с Плюсом.</p></div>`, { kind: 'boost-info' });
    return;
  }
  const project = id && id !== 'plus' ? projectById(id) : null;
  const who = project ? `<button class="set-row" data-action="profile" data-handle="${escapeHtml(project.handle)}">${avatar(userByHandle(project.handle) || project, 'lg')}<span><b>${escapeHtml(project.author || `@${project.handle}`)}</b><small>@${escapeHtml(project.handle)} · рекламодатель</small></span>${icon('chevronRight')}</button>` : `<div class="set-row"><span class="row-mark">${icon('crown')}</span><span><b>dotop</b><small>${id === 'house-ai' || id === 'house-steam' ? 'Реклама собственного сервиса' : 'Реклама собственной подписки'}</small></span></div>`;
  const noAds = hasPlusNow() ? '' : `<button class="gift-row" data-action="plus"><span class="plus-mark small">${icon('crown')}</span><span><b>Лента без рекламы</b><small>С ${plusPlan.title}</small></span>${icon('chevronRight')}</button>`;
  showDialog(`<div class="sheet-body boost-info"><span class="boost-info-mark">${icon('megaphone')}</span><h2 id="modal-title">Рекламный пост</h2><p class="hub-hint">${project ? 'Автор оплатил показы этого поста через продвижение dotop.' : `dotop рассказывает о своей ${id === 'house-ai' ? 'платформе ИИ-мир' : id === 'house-steam' ? 'издательской программе' : 'подписке'}.`} ${project ? `Реклама стоит после каждых ${AD_EVERY} постов и всегда подписана.` : `Свои карточки dotop — одна на ${HOUSE_EVERY} постов, всегда подписаны.`}</p>${who}${noAds}</div>`, { kind: 'boost-info' });
}

// The feed never ends: after the new posts a card says so, and then round after round of what is there,
// with what was just seen pushed back. Ads keep their rhythm across rounds.
function extendFeedNear(item) {
  const feed = document.querySelector('#feed');
  const items = feed?.querySelectorAll?.('.feed-item');
  if (!items?.length || !feedOrder) return;
  if (Array.prototype.indexOf.call(items, item) < items.length - 2) return;
  // Posts the grid already lined up come first, a few at a time; only then a new round.
  let added = feedOrder.entries.slice(feedOrder.drawn ?? feedOrder.entries.length, (feedOrder.drawn ?? feedOrder.entries.length) + FEED_CHUNK);
  if (!added.length) {
    if (feedOrder.done) return;
    added = growFeedOrder();
  }
  feedOrder.drawn = (feedOrder.drawn ?? 0) + added.length;
  feed.insertAdjacentHTML?.('beforeend', added.map(feedEntryHtml).join(''));
  markNextAds(feed);
  observeFeedItems(feed);
}

// The next round of the feed, added to its order; the feed and the grid both draw from it.
function growFeedOrder() {
  if (!feedOrder || feedOrder.done) return [];
  const { list } = feedPool();
  let added;
  if (!list.length) {
    added = [{ sep: 'final' }];
    feedOrder.done = true;
  } else {
    feedOrder.rounds += 1;
    // Everything already in the feed counts as seen now, even if it is still on screen or just ahead.
    const taste = currentTaste();
    const shown = { ...taste, seen: { ...taste.seen } };
    const now = Date.now();
    feedOrder.entries.forEach(entry => { if (entry.id && !shown.seen[entry.id]) shown.seen[entry.id] = { n: 1, last: now, done: 0 }; });
    added = rankFeed(list, { ...rankOptions(feedSeed + feedOrder.rounds), taste: shown, mode: feedMode === 'discover' ? 'discover' : 'foryou' }).map(entry => ({ id: entry.project.id, reason: feedMode === 'discover' ? entry.reason : 'again' }));
    const lastId = [...feedOrder.entries].reverse().find(entry => entry.id)?.id;
    if (added.length > 1 && added[0].id === lastId) [added[0], added[1]] = [added[1], added[0]];
    if (feedOrder.rounds === 2) added.unshift({ sep: 'end' });
    added = placeAds(added, feedAds(), feedOrder.adState ||= { since: 0, next: 0 }, houseAds());
  }
  feedOrder.entries.push(...added);
  return added;
}

function feedEndHtml(kind) {
  if (kind === 'following-empty') return `<section class="feed-item feed-end"><div class="end-card"><span class="end-icon muted">${icon('users')}</span><h2>В подписках пока пусто</h2><p>Подпишись на авторов или нажми «Следить» на проекте — их новинки и обновления будут здесь. Ниже — рекомендации.</p><div class="end-actions"><a class="btn btn-ghost" href="#/search">Найти авторов</a><button class="btn btn-primary" data-action="feed-mode" data-mode="foryou">Для тебя</button></div><span class="end-hint">${icon('chevronDown')}</span></div></section>`;
  if (kind === 'following-end') return `<section class="feed-item feed-end"><div class="end-card"><span class="end-icon">${icon('check')}</span><h2>Ты всё посмотрел в подписках</h2><p>Дальше — рекомендации для тебя</p><div class="end-actions"><button class="btn btn-ghost" data-action="feed-mode" data-mode="discover">${icon('search')} Открытия</button></div><span class="end-hint">${icon('chevronDown')}</span></div></section>`;
  if (kind === 'empty') return `<section class="feed-item feed-end"><div class="end-card"><span class="end-icon muted">${icon(categoryIcons[feedCategory] || 'search')}</span><h2>Здесь пока пусто</h2><p>Ниже — проекты из других разделов</p><div class="end-actions"><a class="btn btn-ghost" href="#/feed">Вся лента</a><button class="btn btn-primary" data-action="publish">${icon('plus')} Опубликовать</button></div><span class="end-hint">${icon('chevronDown')}</span></div></section>`;
  const final = kind === 'final';
  return `<section class="feed-item feed-end"><div class="end-card"><span class="end-icon">${icon('check')}</span><h2>${final ? 'На сегодня всё' : 'Новое закончилось'}</h2><p>${final ? 'Загляни позже или покажи свой проект' : 'Дальше — лучшее из того, что ты видел'}</p><div class="end-actions"><button class="btn btn-primary" data-action="feed-refresh">${icon('refresh')} Обновить</button><button class="btn btn-ghost" data-action="publish">${icon('plus')} Свой проект</button></div>${final ? '' : `<span class="end-hint">${icon('chevronDown')}</span>`}</div></section>`;
}

function feedEntryHtml(entry) {
  if (entry.sep) return feedEndHtml(entry.sep);
  if (entry.ad === 'plus') return plusFeedItem();
  if (houseCards[entry.ad]) return houseFeedItem(entry.ad);
  const project = projectById(entry.id);
  return project && visibleInFeed(project) ? feedItem(project, entry.reason, entry.ad) : '';
}

// The feed draws only what it needs: what it showed before, or up to the post a grid tile opens and a few
// after. The grid can line up dozens of posts ahead; drawing them all at once (with their videos) is what
// made the move from the grid to the feed stutter. The rest come as the feed is scrolled.
const FEED_CHUNK = 8;
function feedDrawCount() {
  const total = feedOrder.entries.length;
  let count = Math.min(total, feedOrder.drawn ?? total);
  if (feedJump) {
    let seen = 0;
    const index = feedOrder.entries.findIndex(entry => entry.id === feedJump.id && !entry.ad && projectById(entry.id) && visibleInFeed(projectById(entry.id)) && seen++ === feedJump.nth);
    if (index >= 0) count = Math.max(count, Math.min(total, index + 1 + FEED_CHUNK));
  }
  return count;
}

// The widest a grid of so many columns grows on a computer (the same numbers are in styles.css).
const GRID_WIDTH = { 2: 720, 3: 900, 4: 1080 };

function renderFeed() {
  if (!feedOrder || feedOrder.key !== feedKey()) buildFeedOrder();
  // A window made narrower than 4 columns allow keeps the smallest grid it can show.
  if (feedLayout > maxLayout()) feedLayout = gridColumns = maxLayout();
  if (feedLayout > 1) return renderFeedGrid();
  feedOrder.drawn = feedDrawCount();
  const items = feedOrder.entries.slice(0, feedOrder.drawn).map(feedEntryHtml).join('') || `<section class="feed-item">${emptyState('search', 'Здесь пока пусто', `<button class="btn btn-primary" data-action="publish">${icon('plus')} Опубликовать первым</button>`)}</section>`;
  const chip = feedCategory === 'all' ? '' : `<a class="filter-chip" href="#/feed" aria-label="Сбросить фильтр «${categoryNames[feedCategory]}»">${icon(categoryIcons[feedCategory])}${categoryNames[feedCategory]}${icon('close')}</a>`;
  return `<h1 class="sr-only">Лента проектов</h1><div class="ptr" aria-hidden="true"><span><i class="ptr-mark">${logoMark}</i>${icon('refresh')}</span></div><div class="feed" id="feed">${items}</div>${chip}<div class="feed-nav"><button data-action="feed-step" data-direction="-1" aria-label="Предыдущий проект">${icon('chevronUp')}</button><button data-action="feed-refresh" aria-label="Обновить ленту">${icon('refresh')}</button><button data-action="feed-step" data-direction="1" aria-label="Следующий проект">${icon('chevronDown')}</button></div>`;
}

/* The feed as a grid. Pinching out (or the button in the top left corner) turns the one-post-a-screen feed
   into a grid of 2 columns, then 3, like a photo library; pinching in goes back. The grid shows stills —
   videos stand still on a frame — so nothing plays and the feed's own logic (video, ads, views) stays as it
   was. A tap on a tile opens the feed on that post, growing out of the tile; holding a tile opens the post. */

// How many columns the grid may have: 3 on a phone or a narrow window, 4 where there is room for it.
const maxLayout = () => ((globalThis.innerWidth || 0) >= 1100 ? 4 : 3);
const gridIcons = { 2: 'grid', 3: 'grid9', 4: 'grid16' };
const columnsText = count => `${count} ${plural(count, 'колонка', 'колонки', 'колонок')}`;

// A phone has one button (and pinching): the feed ↔ the grid. A computer has two side by side: «Лента» —
// vertical reels; «Сетка» — the grid, and each next press makes it smaller (2 → 3 → 4 columns) and then
// starts over from the largest.
function layoutButtonHtml() {
  const grid = feedLayout > 1;
  const label = grid ? 'Обычная лента' : 'Лента сеткой';
  const next = grid ? (feedLayout < maxLayout() ? feedLayout + 1 : 2) : gridColumns;
  const gridLabel = grid ? `Сетка · ${columnsText(feedLayout)}. Нажми — ${next > feedLayout ? 'мельче' : 'крупнее'}` : `Сетка · ${columnsText(gridColumns)}`;
  return `<span class="layout-controls"><button class="top-layout" data-action="feed-layout" aria-label="${label}" title="${label}">${icon(grid ? 'rows' : 'grid')}</button><span class="layout-switch" role="group" aria-label="Вид ленты"><button class="${grid ? '' : 'on'}" data-action="feed-reels" aria-pressed="${!grid}" aria-label="Вертикальная лента" title="Вертикальная лента">${icon('reel')}</button><button class="${grid ? 'on' : ''}" data-action="feed-grid-step" aria-pressed="${grid}" aria-label="${gridLabel}" title="${gridLabel}">${icon(gridIcons[grid ? feedLayout : gridColumns] || 'grid')}${grid ? `<small>${feedLayout}</small>` : ''}</button></span></span>`;
}

// Posts of the feed in its order, without ads and separators; nth tells repeats of a post in later rounds apart.
function gridTilesHtml(entries, counts = new Map()) {
  return entries.map(entry => {
    if (!entry.id || entry.ad) return '';
    const project = projectById(entry.id);
    if (!project || !visibleInFeed(project)) return '';
    const nth = counts.get(entry.id) || 0;
    counts.set(entry.id, nth + 1);
    const id = escapeHtml(project.id);
    const still = gridStillHtml(project);
    // A tile with a picture is grey with a soft sheen until the picture arrives, then the picture fades in.
    // The kind and the title are there at once, so the grid reads before it has loaded.
    return `<button class="grid-tile ${still.includes('<img') ? '' : 'loaded'}" data-action="grid-open" data-id="${id}" data-nth="${nth}" data-key="${id}:${nth}" aria-label="${escapeHtml(project.title)}">${still}<span class="grid-meta"><b>${escapeHtml(project.title)}</b><small>${thumbKindHtml(project)}${escapeHtml(categoryNames[project.category] || '')}</small></span></button>`;
  }).join('');
}

// The picture of a tile: the small copy of the cover when the post has one, else the cover itself (a
// video's frame, never the video). A post without pictures keeps its drawn cover.
function thumbUrlOf(project) {
  const first = project ? projectMedia(project)[0] : null;
  return first ? uploadUrl(first.thumb) : '';
}

function gridStillHtml(project) {
  const first = projectMedia(project)[0];
  if (!first) return scene(project, 0, 'still');
  const src = thumbUrlOf(project) || stillUrl(project);
  if (!src) return '<div class="scene grid-blank"></div>';
  return `<div class="scene photo upload"><img src="${escapeHtml(src)}" alt="" loading="lazy" decoding="async" draggable="false"${first.focus ? ` style="${focusStyle(first.focus)}"` : ''}></div>`;
}

// Pictures of tiles fade in as they arrive; one that fails leaves the grey tile with its title.
function markTileImage(image) {
  const tile = image?.closest?.('.grid-tile');
  if (!tile) return;
  image.classList?.add('ready');
  tile.classList?.add('loaded');
}
document.addEventListener('load', event => { if (event.target?.tagName === 'IMG') markTileImage(event.target); }, true);
document.addEventListener('error', event => { if (event.target?.tagName === 'IMG') event.target.closest?.('.grid-tile')?.classList?.add('loaded', 'missing'); }, true);

function renderFeedGrid() {
  const tiles = gridTilesHtml(feedOrder.entries) || emptyState('search', 'Здесь пока пусто', `<button class="btn btn-primary" data-action="publish">${icon('plus')} Опубликовать первым</button>`);
  const chip = feedCategory === 'all' ? '' : `<a class="filter-chip" href="#/feed" aria-label="Сбросить фильтр «${categoryNames[feedCategory]}»">${icon(categoryIcons[feedCategory])}${categoryNames[feedCategory]}${icon('close')}</a>`;
  return `<h1 class="sr-only">Лента проектов сеткой</h1><div class="feed-grid cols-${feedLayout}" id="feed-grid"><div class="grid-inner">${tiles}</div></div>${chip}`;
}

// A pinch from the feed lays the grid out behind it before the step is taken (feedToGridMorph); the grid
// the feed then renders takes that one's tiles as they are, pictures loaded, scrolled to the same place.
let gridAdopt = null;

function setupFeedGrid() {
  const grid = document.querySelector('#feed-grid');
  if (!grid) return;
  if (gridAdopt) {
    const preview = gridAdopt;
    gridAdopt = null;
    const inner = preview.querySelector?.('.grid-inner');
    const mine = grid.querySelector?.('.grid-inner');
    if (inner && mine) { mine.replaceWith(inner); gridScrollTop = preview.scrollTop; }
    preview.remove?.();
  }
  fillGrid(grid);
  grid.scrollTop = gridScrollTop;
  if (gridFocus) {
    const focus = gridFocus;
    gridFocus = null;
    const tile = gridTileFor(grid, focus.id, focus.nth);
    if (tile) {
      grid.scrollTop = Math.max(0, tile.offsetTop - (grid.clientHeight - tile.offsetHeight) / 2);
      gridScrollTop = grid.scrollTop;
      if (focus.rect) requestAnimationFrame(() => shrinkToTile(grid, tile, focus.rect));
    }
  }
  watchGridTiles(grid);
  grid.addEventListener('wheel', onPinchWheel, { passive: false });
  grid.addEventListener('scroll', () => {
    gridScrollTop = grid.scrollTop;
    if (modeMenuOpen()) toggleModeMenu(false);
    if (grid.scrollTop + grid.clientHeight * 2.5 > grid.scrollHeight) growGrid(grid);
  }, { passive: true });
}

// The grid keeps a couple of screens ahead, round after round, like the feed. With only a few posts a round
// is short, so posts repeat until two screens of the 3-column grid are full — the grid never ends on gaps.
function fillGrid(grid) {
  const enough = gridReach() * 2;
  for (let round = 0; round < 40 && feedOrder && !feedOrder.done; round += 1) {
    const tiles = grid.querySelectorAll?.('.grid-tile').length || 0;
    if (tiles >= enough && grid.scrollHeight >= grid.clientHeight * 2.5) break;
    growGrid(grid);
  }
}

function growGrid(grid) {
  const inner = grid.querySelector?.('.grid-inner');
  if (!inner || !feedOrder || feedOrder.done) return;
  const before = feedOrder.entries.length;
  const added = growFeedOrder();
  if (!added.length) return;
  const counts = new Map();
  feedOrder.entries.slice(0, before).forEach(entry => { if (entry.id && !entry.ad) counts.set(entry.id, (counts.get(entry.id) || 0) + 1); });
  inner.insertAdjacentHTML?.('beforeend', gridTilesHtml(added, counts));
  watchGridTiles(grid);
}

// In the grid the stills of the tiles within two screens of the view load right away (one with «Экономия
// трафика»), so scrolling and zooming out to 3 columns meet pictures that are already there.
let gridObserver = null;
function watchGridTiles(grid) {
  if (typeof IntersectionObserver !== 'function' || !grid?.querySelectorAll) return;
  if (!gridObserver || gridObserver.root !== grid) {
    gridObserver?.disconnect();
    gridObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.querySelectorAll?.('img[loading="lazy"]').forEach(image => { image.loading = 'eager'; });
        gridObserver?.unobserve(entry.target);
      }
    }, { root: grid, rootMargin: dataSaver ? '100% 0px' : '200% 0px' });
  }
  grid.querySelectorAll('.grid-tile:not([data-watched])').forEach(tile => {
    tile.dataset.watched = '1';
    gridObserver.observe(tile);
    tile.querySelectorAll?.('img').forEach(image => { if (image.complete && image.naturalWidth) markTileImage(image); });
  });
}

const tileSelector = (id, nth) => `[data-key="${String(id).replace(/["\\]/g, '')}:${nth}"]`;

function gridTileFor(grid, id, nth) {
  return grid.querySelector?.(`.grid-tile${tileSelector(id, nth)}`) || grid.querySelector?.(`.grid-tile[data-id="${String(id).replace(/["\\]/g, '')}"]`);
}

function feedItemFor(feed, id, nth) {
  const list = feed.querySelectorAll?.(`.feed-item[data-project="${String(id).replace(/["\\]/g, '')}"]:not(.is-boosted)`) || [];
  return list[nth] || list[0] || null;
}

// The post the feed is on: an ad or a separator on screen gives way to the next post.
function currentFeedEntry() {
  const feed = document.querySelector('#feed');
  const items = [...(feed?.querySelectorAll?.('.feed-item') || [])];
  if (!items.length) return null;
  const index = Math.min(items.length - 1, Math.round(feed.scrollTop / (feed.clientHeight || 1)));
  const isPost = item => item?.dataset?.project && !item.classList.contains('is-boosted');
  const item = items.slice(index).find(isPost) || items.slice(0, index).reverse().find(isPost);
  if (!item) return null;
  const id = item.dataset.project;
  const nth = Math.max(0, [...feed.querySelectorAll(`.feed-item[data-project="${id.replace(/["\\]/g, '')}"]:not(.is-boosted)`)].indexOf(item));
  return { id, nth, item, rect: item.querySelector?.('.card-media')?.getBoundingClientRect?.() || null };
}

const motionOk = () => !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

// Layout changes move like the iPhone's: on a spring, not along a curve. springEase turns a damped spring
// (damping 1 = no overshoot) into a CSS linear() easing; a browser without linear() gets a close curve.
function springEase(damping = 0.84, points = 40) {
  const settle = 6.2 / damping;
  const swing = Math.sqrt(1 - damping * damping);
  const values = [];
  for (let index = 0; index <= points; index += 1) {
    const time = (index / points) * settle;
    values.push(Number((1 - Math.exp(-damping * time) * (Math.cos(swing * time) + (damping / swing) * Math.sin(swing * time))).toFixed(4)));
  }
  values[points] = 1;
  return `linear(${values.join(', ')})`;
}
const LAYOUT_EASE = globalThis.CSS?.supports?.('transition-timing-function', 'linear(0, 1)') ? springEase(0.84) : 'cubic-bezier(.2, .8, .2, 1)';
const LAYOUT_MS = 520;

function setFeedLayout(next, point = null) {
  finishMorphNow();
  const layout = Math.max(1, Math.min(maxLayout(), next));
  if (layout === feedLayout || route().section !== 'feed') return;
  haptic('select');
  if (feedLayout === 1) {
    gridFocus = currentFeedEntry();
    fadeOutParts(gridFocus?.item);
    endView();
    feedLayout = layout;
    gridColumns = layout;
    render();
    return;
  }
  if (layout === 1) {
    const grid = document.querySelector('#feed-grid');
    const tile = (point && tileAtPoint(point)) || firstVisibleTile(grid);
    feedJump = tile ? { id: tile.dataset.id, nth: Number(tile.dataset.nth) || 0, rect: tile.getBoundingClientRect() } : null;
    const ghost = gridGhost(feedJump?.rect);
    feedLayout = 1;
    render();
    dissolveGhost(ghost);
    return;
  }
  relayoutGrid(layout, point);
}

function openFromGrid(tile) {
  finishMorphNow();
  if (!tile?.dataset?.id || tile.isConnected === false) return;
  feedJump = { id: tile.dataset.id, nth: Number(tile.dataset.nth) || 0, rect: tile.getBoundingClientRect?.() || null };
  const ghost = gridGhost(feedJump.rect);
  feedLayout = 1;
  render();
  dissolveGhost(ghost);
}

// Grid → feed, like opening a photo: a copy of the grid stays under the feed for a moment and dissolves,
// growing a little toward the opened tile, while the post grows out of that tile on top of it.
function gridGhost(rect) {
  const grid = document.querySelector('#feed-grid');
  if (!grid || !motionOk() || typeof grid.cloneNode !== 'function' || typeof grid.animate !== 'function') return null;
  const box = grid.getBoundingClientRect();
  const ghost = grid.cloneNode(true);
  ghost.removeAttribute('id');
  ghost.classList.add('grid-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.transform = '';
  ghost.style.transition = '';
  document.body.append(ghost);
  ghost.scrollTop = grid.scrollTop;
  return { ghost, origin: rect ? `${Math.round(rect.left + rect.width / 2 - box.left)}px ${Math.round(rect.top + rect.height / 2 - box.top)}px` : '50% 50%' };
}

function dissolveGhost(entry) {
  if (!entry) return;
  document.body.classList.add('zooming');
  const done = () => { entry.ghost.remove(); document.body.classList.remove('zooming'); };
  const animation = entry.ghost.animate([{ opacity: 1, transform: 'scale(1)', transformOrigin: entry.origin }, { opacity: 0, transform: 'scale(1.12)', transformOrigin: entry.origin }], { duration: LAYOUT_MS, easing: LAYOUT_EASE, fill: 'forwards' });
  animation.finished ? animation.finished.then(done, done) : setTimeout(done, LAYOUT_MS + 20);
}

// Feed → grid: the post's title and buttons fade out where they were while the post shrinks into its tile.
function fadeOutParts(item) {
  if (!item?.querySelectorAll || !motionOk()) return;
  item.querySelectorAll('.card-info, .rail').forEach(part => {
    const box = part.getBoundingClientRect();
    if (!box.width || typeof part.cloneNode !== 'function') return;
    const clone = part.cloneNode(true);
    clone.classList.add('fading-part');
    Object.assign(clone.style, { position: 'fixed', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, right: 'auto', bottom: 'auto', margin: '0', zIndex: '29', pointerEvents: 'none' });
    document.body.append(clone);
    const remove = () => clone.remove();
    const animation = clone.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' });
    if (animation?.finished) animation.finished.then(remove, remove); else remove();
  });
}

function tileAtPoint(point) {
  return document.elementFromPoint?.(point.x, point.y)?.closest?.('.grid-tile') || null;
}

function firstVisibleTile(grid) {
  const top = grid?.getBoundingClientRect?.().top || 0;
  return [...(grid?.querySelectorAll?.('.grid-tile') || [])].find(tile => tile.getBoundingClientRect().bottom > top + 60) || null;
}

// 2 ↔ 3 columns: the tile under the fingers stays where it was, and every tile on screen glides from its old
// place and size to the new one.
function relayoutGrid(layout, point) {
  const grid = document.querySelector('#feed-grid');
  if (!grid) { feedLayout = layout; render(); return; }
  const view = grid.getBoundingClientRect();
  const anchor = (point && tileAtPoint(point)) || firstVisibleTile(grid);
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
  const before = new Map();
  grid.querySelectorAll('.grid-tile').forEach(tile => {
    const rect = tile.getBoundingClientRect();
    if (rect.bottom > view.top - 200 && rect.top < view.bottom + 200) before.set(tile.dataset.key, rect);
  });
  dropPinchScale(grid);
  feedLayout = layout;
  gridColumns = layout;
  grid.classList.remove('cols-2', 'cols-3', 'cols-4');
  grid.classList.add(`cols-${layout}`);
  document.querySelector('.layout-controls')?.replaceWith?.(htmlElement(layoutButtonHtml()));
  fillGrid(grid);
  if (anchor) grid.scrollTop = Math.max(0, grid.scrollTop + anchor.getBoundingClientRect().top - anchorTop);
  gridScrollTop = grid.scrollTop;
  if (!motionOk()) return;
  grid.querySelectorAll('.grid-tile').forEach(tile => {
    const now = tile.getBoundingClientRect();
    if (now.bottom < view.top || now.top > view.bottom || typeof tile.animate !== 'function') return;
    const was = before.get(tile.dataset.key);
    if (!was) { tile.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: LAYOUT_MS - 60, easing: LAYOUT_EASE }); return; }
    const scale = was.width / now.width;
    tile.animate([{ transformOrigin: '0 0', transform: `translate(${was.left - now.left}px, ${was.top - now.top}px) scale(${scale})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: LAYOUT_MS, easing: LAYOUT_EASE });
  });
}

function htmlElement(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder.firstElementChild;
}

// How to draw a rectangle `to` so it looks like `from`: one scale for both sides (no stretching), the overflow
// cut off with clip-path, like the photo library does when a photo opens or closes.
function coverTransform(from, to, radius) {
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const cropX = Math.max(0, (to.width - from.width / scale) / 2);
  const cropY = Math.max(0, (to.height - from.height / scale) / 2);
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, clipPath: `inset(${cropY}px ${cropX}px round ${radius / scale}px)` };
}

// Grid → feed: the post grows out of its tile to the full screen; its title and buttons fade in after.
function growFromTile(item, rect) {
  const media = item.querySelector?.('.card-media');
  if (!media || typeof media.animate !== 'function' || !motionOk()) return;
  const to = media.getBoundingClientRect();
  const start = coverTransform(rect, to, 12);
  media.animate([{ ...start, transformOrigin: '50% 50%' }, { transform: 'none', clipPath: `inset(0px 0px round ${parseFloat(getComputedStyle(media).borderTopLeftRadius) || 0}px)`, transformOrigin: '50% 50%' }], { duration: LAYOUT_MS, easing: LAYOUT_EASE });
  item.querySelectorAll?.('.card-info, .rail, .card-shade').forEach(part => part.animate?.([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: 480, easing: 'ease-out' }));
}

// Feed → grid: the tile of the post comes from the full screen down to its place, the others fade in around it.
function shrinkToTile(grid, tile, rect) {
  if (!motionOk() || typeof tile.animate !== 'function') return;
  const to = tile.getBoundingClientRect();
  const scale = Math.max(rect.width / to.width, rect.height / to.height);
  const dx = rect.left + rect.width / 2 - (to.left + to.width / 2);
  const dy = rect.top + rect.height / 2 - (to.top + to.height / 2);
  tile.style.zIndex = '3';
  tile.animate([{ transformOrigin: '50% 50%', transform: `translate(${dx}px, ${dy}px) scale(${scale})`, borderRadius: '0px' }, { transformOrigin: '50% 50%', transform: 'none' }], { duration: LAYOUT_MS, easing: LAYOUT_EASE }).finished?.then?.(() => { tile.style.zIndex = ''; }).catch?.(() => {});
  const view = grid.getBoundingClientRect();
  grid.querySelectorAll('.grid-tile').forEach(other => {
    if (other === tile) return;
    const box = other.getBoundingClientRect();
    if (box.bottom < view.top || box.top > view.bottom) return;
    other.animate?.([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 0, transform: 'scale(.92)', offset: 0.3 }, { opacity: 1, transform: 'none' }], { duration: LAYOUT_MS + 40, easing: LAYOUT_EASE });
  });
}

// Pinching: two fingers apart zoom in (fewer columns, back to the feed), together zoom out (more columns).
// A trackpad pinch arrives as a wheel with Ctrl (Chrome, Firefox) or as gesture events (Safari).
//
// Like the iPhone's photo library, a step follows the fingers. As soon as a pinch heads for a possible
// step, the next layout is laid out and every tile is drawn between its old place and its new one, as far
// as the fingers have gone (a morph: gridMorph, feedToGridMorph, gridToFeedMorph). Letting go finishes the
// step or takes it back on a spring, by how far and how fast the fingers went; a pinch that goes on takes
// the next step in the same movement. Where there is no next step (the feed zooming in, the smallest grid
// zooming out) it gives a little, with more and more resistance, and wobbles back like jelly.
let pinch = null;
let pinchQuietUntil = 0;
const pinchArea = target => !modal.open && target?.closest?.('#feed, #feed-grid');
const touchGap = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
const PINCH_OUT = 0.72; // with reduced motion: fingers this much closer make one step out at once
const PINCH_IN = 1.38; // and this much farther apart, one step in
const ZOOM_STEP = Math.log(1 / 0.62); // fingers this much closer (or farther apart) make one whole step
const clamp01 = value => Math.max(0, Math.min(1, value));
const easeInOut = value => { const x = clamp01(value); return x * x * (3 - 2 * x); };

// How big the feed or grid looks under the fingers where there is no next step: it gives a little and then
// resists more and more, like the iPhone's rubber band — it never stops dead.
function pinchVisual(ratio, layout = feedLayout) {
  if (ratio < 1) return layout < maxLayout() ? 1 - (1 - ratio) * 0.55 : 1 - 0.1 * (1 - 1 / (1 + (1 - ratio) * 3.2));
  return layout > 1 ? 1 + (ratio - 1) * 0.5 : 1 + 0.08 * (1 - 1 / (1 + (ratio - 1) * 2.4));
}

function pinchStep(ratio, point) {
  if (ratio < PINCH_OUT && feedLayout < maxLayout()) { setFeedLayout(feedLayout + 1, point); return true; }
  if (ratio > PINCH_IN && feedLayout > 1) { setFeedLayout(feedLayout - 1, point); return true; }
  return false;
}

// The scale is set on the feed or grid itself, around the point between the fingers (in its own
// coordinates, measured before it is scaled), on its own compositor layer while the fingers are down.
function pinchOrigin(point) {
  const area = document.querySelector('#feed-grid, #feed');
  if (!area?.getBoundingClientRect || !point) return '';
  const box = area.getBoundingClientRect();
  return `${Math.round(point.x - box.left)}px ${Math.round(point.y - box.top)}px`;
}

function pinchFeedback(scale, origin = '') {
  const area = document.querySelector('#feed-grid, #feed');
  if (!area?.style) return;
  if (scale === 1) { jellyBack(area); return; }
  area.getAnimations?.().forEach(animation => animation.cancel());
  area.style.transition = 'none';
  area.style.willChange = 'transform';
  if (origin) area.style.transformOrigin = origin;
  area.style.transform = `scale(${scale.toFixed(4)})`;
}

// Letting go of the rubber band: back to full size like jelly — past it a little, and back, the height a
// moment behind the width, so it wobbles instead of just bouncing.
function jellyFrames(from, duration = 0.82, steps = 48) {
  const damping = 0.36;
  const omega = 2 * Math.PI * 2.7;
  const swing = omega * Math.sqrt(1 - damping * damping);
  const wave = time => (time <= 0 ? 1 : Math.exp(-damping * omega * time) * Math.cos(swing * time));
  const frames = [];
  for (let index = 0; index <= steps; index += 1) {
    const time = (index / steps) * duration;
    const x = 1 + (from - 1) * wave(time);
    const y = 1 + (from - 1) * wave(time - 0.035);
    frames.push({ transform: index === steps ? 'scale(1, 1)' : `scale(${x.toFixed(4)}, ${y.toFixed(4)})` });
  }
  return frames;
}

function jellyBack(area) {
  const from = Number(/scale\(([\d.]+)\)/.exec(area.style.transform || '')?.[1]);
  area.style.transform = '';
  if (!from || Math.abs(from - 1) < 0.002 || !motionOk() || typeof area.animate !== 'function') { area.style.transition = area.style.willChange = ''; return; }
  const animation = area.animate(jellyFrames(from), { duration: 820, easing: 'linear' });
  const done = () => { if (!area.style.transform) area.style.transition = area.style.willChange = ''; };
  animation.finished ? animation.finished.then(done, done) : done();
}

// Before the layout changes the scale goes at once: the tiles are measured where they look, and then glide
// from there — one movement, not a shrink and a jump on top of each other.
function dropPinchScale(area = document.querySelector('#feed-grid, #feed')) {
  if (!area?.style) return;
  area.getAnimations?.().forEach(animation => animation.cancel());
  area.style.transition = 'none';
  area.style.transform = '';
}

/* One pinch from the first touch to the last: where the fingers are (ratio: their distance now to their
   distance at the start), which step is under way and how fast it moves. */

function zoomStart(point) {
  finishMorphNow();
  return { origin: pinchOrigin(point), shift: 0, morph: null, track: [], done: false };
}

function zoomMove(gesture, ratio, point) {
  if (!gesture || gesture.done || !(ratio > 0)) return;
  const amount = Math.log(ratio) - gesture.shift; // above 0 zooming in, below 0 zooming out
  if (!motionOk()) {
    if (pinchStep(Math.exp(amount), point)) gesture.shift = Math.log(ratio);
    return;
  }
  if (!gesture.morph && Math.abs(amount) > 0.03 && route().section === 'feed') {
    const to = feedLayout + (amount < 0 ? 1 : -1);
    if (to >= 1 && to <= maxLayout()) {
      dropPinchScale();
      gesture.morph = startMorph(feedLayout, to, point);
      gesture.track = [];
    }
  }
  const morph = gesture.morph;
  if (!morph) { pinchFeedback(pinchVisual(Math.exp(amount)), gesture.origin); return; }
  const progress = (morph.dir > 0 ? -amount : amount) / ZOOM_STEP;
  if (progress < 0) {
    // The fingers went back past where they started: the step is off, and the other way may begin.
    morph.cancel();
    gesture.morph = null;
    zoomMove(gesture, ratio, point);
    return;
  }
  // A jump in one go (a mouse wheel with Ctrl) still moves to its end instead of appearing there.
  if (progress >= 1 && progress - morph.p > 0.35) {
    gesture.morph = null;
    gesture.done = true;
    settleMorph(morph, 1);
    return;
  }
  if (progress >= 1 && morph.switches) {
    // From the feed to the grid or back the page changes only when the fingers let go (the element they
    // touched must stay); until then the step gives a little past its end.
    morph.apply(1 + 0.08 * (1 - 1 / (1 + (progress - 1) * 2)));
    return;
  }
  if (progress >= 1) {
    // A pinch that has reached the next layout lands there and goes on from it.
    gesture.morph = null;
    morph.apply(1);
    morph.commit();
    gesture.shift += morph.dir > 0 ? -ZOOM_STEP : ZOOM_STEP;
    gesture.origin = pinchOrigin(point);
    return;
  }
  morph.apply(progress);
  const now = Date.now();
  gesture.track.push({ p: progress, at: now });
  while (gesture.track.length > 2 && now - gesture.track[0].at > 120) gesture.track.shift();
}

function zoomEnd(gesture) {
  if (!gesture) return;
  const morph = gesture.morph;
  gesture.morph = null;
  if (!morph) { pinchFeedback(1); return; }
  if (morph.p >= 1) { settleMorph(morph, 1); return; }
  const first = gesture.track[0];
  const last = gesture.track.at(-1);
  const speed = first && last && last.at > first.at ? ((last.p - first.p) / (last.at - first.at)) * 1000 : 0;
  // Where it would come to rest if it went on as fast as the fingers: past the middle, the step is taken.
  settleMorph(morph, morph.p + speed * 0.12 >= 0.45 ? 1 : 0, speed);
}

// The rest of a step after the fingers let go: a spring from where the step is, at the fingers' speed.
let settling = null;
function settleMorph(morph, target, speed = 0) {
  morph.target = target;
  if (target === 1 && morph.growsOn) { morph.commit(); return; }
  const frame = globalThis.requestAnimationFrame || (next => setTimeout(() => next(Date.now()), 16));
  const stiffness = 320;
  const friction = 2 * Math.sqrt(stiffness) * 0.86;
  let place = morph.p;
  let velocity = speed;
  let last = 0;
  settling = morph;
  // A page in the background gets no frames: the step lands anyway, so the feed never stays half-changed.
  setTimeout(() => { if (settling === morph) finishMorphNow(); }, 1200);
  const step = now => {
    if (settling !== morph) return;
    const dt = last ? Math.min(0.034, (now - last) / 1000) : 1 / 60;
    last = now;
    velocity += (-stiffness * (place - target) - friction * velocity) * dt;
    place += velocity * dt;
    if (Math.abs(place - target) < 0.003 && Math.abs(velocity) < 0.05) { finishMorphNow(); return; }
    morph.apply(place);
    frame(step);
  };
  frame(step);
}

// A new pinch, a tap or a new layout while a step still settles: it lands at once.
function finishMorphNow() {
  const morph = settling;
  if (!morph) return;
  settling = null;
  morph.apply(morph.target);
  if (morph.target === 1) morph.commit(); else morph.cancel();
}

function startMorph(from, to, point) {
  if (from > 1 && to > 1) return gridMorph(from, to, point);
  if (from === 1) return feedToGridMorph(to);
  return gridToFeedMorph(point);
}

function setGridClass(grid, layout) {
  grid.classList.remove('cols-2', 'cols-3', 'cols-4');
  grid.classList.add(`cols-${layout}`);
}

const onScreen = (rect, view, margin = 0) => rect.bottom > view.top - margin && rect.top < view.bottom + margin;

// 2 ↔ 3 ↔ 4 columns: the next layout is laid out at once, scrolled so the point under the fingers stays put,
// and each tile is drawn on the way from its old place and size to the new one. Tiles that only the new
// layout shows fade in; titles hide while the tiles move.
function gridMorph(from, to, point) {
  const grid = document.querySelector('#feed-grid');
  if (!grid?.getBoundingClientRect) return null;
  const view = grid.getBoundingClientRect();
  const anchor = (point && tileAtPoint(point)) || firstVisibleTile(grid);
  const was = anchor?.getBoundingClientRect();
  const before = new Map();
  grid.querySelectorAll('.grid-tile').forEach(tile => {
    const rect = tile.getBoundingClientRect();
    if (onScreen(rect, view, view.height)) before.set(tile.dataset.key, rect);
  });
  const scrollBefore = grid.scrollTop;
  grid.classList.add('morphing');
  setGridClass(grid, to);
  fillGrid(grid);
  if (anchor && was) {
    const now = anchor.getBoundingClientRect();
    const y = point ? point.y : was.top;
    grid.scrollTop = Math.max(0, grid.scrollTop + now.top - (y - (y - was.top) * (now.height / was.height)));
  }
  const tiles = [];
  grid.querySelectorAll('.grid-tile').forEach(tile => {
    const now = tile.getBoundingClientRect();
    const old = before.get(tile.dataset.key);
    if (!onScreen(now, view) && !(old && onScreen(old, view))) return;
    tile.style.transformOrigin = old ? '0 0' : '50% 50%';
    tile.style.willChange = 'transform, opacity';
    tiles.push(old ? { tile, dx: old.left - now.left, dy: old.top - now.top, scale: old.width / now.width } : { tile, fresh: true });
  });
  const clear = () => tiles.forEach(({ tile }) => { tile.style.transform = tile.style.transformOrigin = tile.style.opacity = tile.style.willChange = ''; });
  return {
    dir: to > from ? 1 : -1, p: 0,
    apply(p) {
      this.p = p;
      const rest = 1 - p;
      for (const entry of tiles) {
        if (entry.fresh) {
          entry.tile.style.opacity = String(easeInOut(p * 1.3 - 0.2));
          entry.tile.style.transform = `scale(${(0.9 + 0.1 * p).toFixed(4)})`;
        } else entry.tile.style.transform = `translate(${(entry.dx * rest).toFixed(2)}px, ${(entry.dy * rest).toFixed(2)}px) scale(${(1 + (entry.scale - 1) * rest).toFixed(4)})`;
      }
    },
    commit() {
      clear();
      grid.classList.remove('morphing');
      feedLayout = to;
      gridColumns = to;
      gridScrollTop = grid.scrollTop;
      document.querySelector('.layout-controls')?.replaceWith?.(htmlElement(layoutButtonHtml()));
      haptic('select');
    },
    cancel() {
      clear();
      setGridClass(grid, from);
      grid.scrollTop = scrollBefore;
      grid.classList.remove('morphing');
    }
  };
}

// The feed → the grid: the grid is laid out behind the feed, around the post on screen. The video shrinks
// toward its tile, cropped to the tile's shape, and fades into it near the end; the other tiles come up
// around it, and the title and buttons go first. Taking the step keeps this grid (setupFeedGrid adopts it);
// taking it back leaves the feed exactly as it was, video still playing.
function feedToGridMorph(to) {
  const feed = document.querySelector('#feed');
  const focus = currentFeedEntry();
  const media = focus?.item?.querySelector?.('.card-media');
  if (!feed || !media || !focus.rect || !feedOrder || typeof document.createElement !== 'function') return null;
  const overlay = htmlElement(`<div class="feed-grid cols-${to} grid-preview morphing" aria-hidden="true"><div class="grid-inner">${gridTilesHtml(feedOrder.entries)}</div></div>`);
  if (!overlay) return null;
  document.body.append(overlay);
  fillGrid(overlay);
  const tile = gridTileFor(overlay, focus.id, focus.nth);
  if (!tile) { overlay.remove(); return null; }
  overlay.scrollTop = Math.max(0, tile.offsetTop - (overlay.clientHeight - tile.offsetHeight) / 2);
  const view = overlay.getBoundingClientRect();
  const card = focus.rect;
  const target = tile.getBoundingClientRect();
  const scale = Math.min(card.width / target.width, card.height / target.height); // the card shrunk this much still covers the tile
  const cropX = Math.max(0, (card.width - target.width * scale) / 2);
  const cropY = Math.max(0, (card.height - target.height * scale) / 2);
  const dx = target.left + target.width / 2 - (card.left + card.width / 2);
  const dy = target.top + target.height / 2 - (card.top + card.height / 2);
  const cardRadius = parseFloat(getComputedStyle(media).borderTopLeftRadius) || 0;
  const tileRadius = parseFloat(getComputedStyle(tile).borderTopLeftRadius) || 0;
  const others = [...overlay.querySelectorAll('.grid-tile')].filter(other => other !== tile && onScreen(other.getBoundingClientRect(), view));
  const parts = [...focus.item.querySelectorAll('.card-info, .rail, .card-shade, .boost-glow, .boost-next')];
  others.forEach(other => { other.style.willChange = 'transform, opacity'; });
  parts.forEach(part => { part.style.willChange = 'opacity'; });
  document.body.classList.add('zooming');
  media.style.transformOrigin = '50% 50%';
  media.style.willChange = 'transform';
  const reset = () => {
    media.style.transform = media.style.clipPath = media.style.opacity = media.style.transformOrigin = media.style.willChange = '';
    parts.forEach(part => { part.style.opacity = part.style.willChange = ''; });
    others.forEach(other => { other.style.opacity = other.style.transform = other.style.willChange = ''; });
    document.body.classList.remove('zooming');
  };
  return {
    dir: 1, p: 0, switches: true,
    apply(p) {
      this.p = p;
      const size = 1 + (1 / scale - 1) * p;
      media.style.transform = `translate(${(dx * p).toFixed(2)}px, ${(dy * p).toFixed(2)}px) scale(${size.toFixed(4)})`;
      media.style.clipPath = `inset(${(cropY * clamp01(p)).toFixed(2)}px ${(cropX * clamp01(p)).toFixed(2)}px round ${(cardRadius * (1 - clamp01(p)) + tileRadius * scale * clamp01(p)).toFixed(2)}px)`;
      media.style.opacity = String(1 - easeInOut((p - 0.55) / 0.4));
      parts.forEach(part => { part.style.opacity = String(clamp01(1 - p * 3)); });
      for (const other of others) {
        other.style.opacity = String(easeInOut(p * 1.25));
        other.style.transform = `scale(${(0.92 + 0.08 * Math.min(1, p)).toFixed(4)})`;
      }
    },
    commit() {
      reset();
      overlay.classList.remove('morphing');
      gridAdopt = overlay;
      gridFocus = null;
      endView();
      feedLayout = to;
      gridColumns = to;
      haptic('select');
      render();
    },
    cancel() {
      reset();
      overlay.remove();
    }
  };
}

// The grid → the feed: the tile under the fingers grows toward the screen, cropped to its shape, and the
// others fade back. Taking the step opens the feed on that post, and the post grows on from wherever the
// tile got to (growFromTile), so the movement never starts over.
function gridToFeedMorph(point) {
  const grid = document.querySelector('#feed-grid');
  const tile = (point && tileAtPoint(point)) || firstVisibleTile(grid);
  if (!grid || !tile) return null;
  const from = tile.getBoundingClientRect();
  const view = grid.getBoundingClientRect();
  const target = feedCardBox(view);
  const scale = Math.max(target.width / from.width, target.height / from.height);
  const cropX = Math.max(0, (from.width - target.width / scale) / 2);
  const cropY = Math.max(0, (from.height - target.height / scale) / 2);
  const dx = target.left + target.width / 2 - (from.left + from.width / 2);
  const dy = target.top + target.height / 2 - (from.top + from.height / 2);
  const radius = parseFloat(getComputedStyle(tile).borderTopLeftRadius) || 0;
  const others = [...grid.querySelectorAll('.grid-tile')].filter(other => other !== tile && onScreen(other.getBoundingClientRect(), view));
  grid.classList.add('morphing');
  tile.style.zIndex = '3';
  tile.style.transformOrigin = '50% 50%';
  tile.style.willChange = 'transform';
  others.forEach(other => { other.style.willChange = 'transform, opacity'; });
  const reset = () => {
    tile.style.transform = tile.style.clipPath = tile.style.zIndex = tile.style.transformOrigin = tile.style.willChange = '';
    others.forEach(other => { other.style.opacity = other.style.transform = other.style.willChange = ''; });
    grid.classList.remove('morphing');
  };
  return {
    dir: -1, p: 0, switches: true, growsOn: true,
    apply(p) {
      this.p = p;
      tile.style.transform = `translate(${(dx * p).toFixed(2)}px, ${(dy * p).toFixed(2)}px) scale(${(1 + (scale - 1) * p).toFixed(4)})`;
      tile.style.clipPath = `inset(${(cropY * clamp01(p)).toFixed(2)}px ${(cropX * clamp01(p)).toFixed(2)}px round ${(radius * (1 - clamp01(p))).toFixed(2)}px)`;
      for (const other of others) {
        other.style.opacity = String(1 - easeInOut(p * 1.2));
        other.style.transform = `scale(${(1 + 0.05 * p).toFixed(4)})`;
      }
    },
    // Where the tile is on screen now, cropped as it looks
    shown() {
      const p = clamp01(this.p);
      const size = 1 + (scale - 1) * p;
      const width = (from.width - 2 * cropX * p) * size;
      const height = (from.height - 2 * cropY * p) * size;
      const left = from.left + from.width / 2 + dx * p - width / 2;
      const top = from.top + from.height / 2 + dy * p - height / 2;
      return { left, top, width, height, right: left + width, bottom: top + height };
    },
    commit() {
      feedJump = { id: tile.dataset.id, nth: Number(tile.dataset.nth) || 0, rect: this.shown() };
      const ghost = gridGhost(feedJump.rect);
      reset();
      haptic('select');
      feedLayout = 1;
      render();
      dissolveGhost(ghost);
    },
    cancel() { reset(); }
  };
}

// Roughly where the post will stand in the feed: the whole screen on a phone, a 10:16 card on a computer.
// It only aims the growing tile; the post itself then grows to its real place.
function feedCardBox(view) {
  if ((globalThis.innerWidth || 0) <= 760) return view;
  const height = view.height * 0.92;
  const width = Math.min(view.width, height * 10 / 16);
  const left = view.left + (view.width - width) / 2;
  const top = view.top + (view.height - height) / 2;
  return { left, top, width, height, right: left + width, bottom: top + height };
}

document.addEventListener('touchstart', event => {
  // A pinch whose last touches never came back (the page under it changed) is over.
  if (event.touches.length < 2 && pinch) { const { gesture: stale } = pinch; pinch = null; zoomEnd(stale); }
  if (event.touches.length !== 2 || !pinchArea(event.target)) return;
  releaseFeedHold();
  pullState = null;
  setPull(0);
  const point = { x: (event.touches[0].clientX + event.touches[1].clientX) / 2, y: (event.touches[0].clientY + event.touches[1].clientY) / 2 };
  pinch = { base: touchGap(event.touches), gesture: zoomStart(point) };
}, { passive: true });
// The feed and the grid have touch-action: pan-y, so the browser leaves pinching to the page and this
// listener can stay passive: scrolling never waits for it.
document.addEventListener('touchmove', event => {
  if (!pinch || event.touches.length !== 2) return;
  const point = { x: (event.touches[0].clientX + event.touches[1].clientX) / 2, y: (event.touches[0].clientY + event.touches[1].clientY) / 2 };
  zoomMove(pinch.gesture, touchGap(event.touches) / pinch.base, point);
}, { passive: true });
['touchend', 'touchcancel'].forEach(name => document.addEventListener(name, event => {
  if (pinch) pinchQuietUntil = Date.now() + 450;
  if (!pinch || event.touches.length >= 2) return;
  const { gesture } = pinch;
  pinch = null;
  zoomEnd(gesture);
}));
document.addEventListener('click', event => {
  if (Date.now() > pinchQuietUntil) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

// Set on the feed and the grid only, so ordinary scrolling elsewhere is never held up by it. A trackpad
// pinch comes as a stream of small wheel steps; when they stop for a moment the fingers are off.
const wheelPinch = { sum: 0, timer: 0, gesture: null };
function onPinchWheel(event) {
  if (!event.ctrlKey || modal.open) return;
  event.preventDefault();
  const point = { x: event.clientX, y: event.clientY };
  if (!wheelPinch.gesture) { wheelPinch.gesture = zoomStart(point); wheelPinch.sum = 0; }
  wheelPinch.sum += event.deltaY;
  clearTimeout(wheelPinch.timer);
  wheelPinch.timer = setTimeout(() => {
    const { gesture } = wheelPinch;
    wheelPinch.gesture = null;
    wheelPinch.sum = 0;
    zoomEnd(gesture);
  }, 160);
  zoomMove(wheelPinch.gesture, Math.exp(-wheelPinch.sum / 160), point);
}

let gesture = null;
document.addEventListener('gesturestart', event => {
  if (!pinchArea(event.target)) return;
  event.preventDefault();
  gesture = pinch ? null : zoomStart({ x: event.clientX, y: event.clientY });
}, { passive: false });
document.addEventListener('gesturechange', event => {
  if (!gesture && !pinch) return;
  event.preventDefault();
  if (pinch || !gesture) return; // a touch screen already handles it with touches
  zoomMove(gesture, event.scale, { x: event.clientX, y: event.clientY });
}, { passive: false });
document.addEventListener('gestureend', () => { const ended = gesture; gesture = null; if (ended) zoomEnd(ended); });

// Holding a tile opens the post itself, the same way a tap on a post opens it in the feed; a tap opens the
// feed on it.
let tileHold = null;
document.addEventListener('pointerdown', event => {
  const tile = event.target.closest?.('#feed-grid .grid-tile');
  if (!tile || (event.pointerType === 'mouse' && event.button !== 0)) return;
  clearTimeout(tileHold?.timer);
  tile.classList.add('pressing');
  tileHold = { tile, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
    const hold = tileHold;
    tileHold = null;
    tile.classList.remove('pressing');
    if (!hold || pinch || peek || !tile.dataset?.id) return;
    haptic('select');
    holdPress();
    navigateToProject(tile.dataset.id);
  }, 450) };
});
document.addEventListener('pointermove', event => {
  if (tileHold && Math.hypot(event.clientX - tileHold.x, event.clientY - tileHold.y) > 10) { clearTimeout(tileHold.timer); tileHold.tile.classList.remove('pressing'); tileHold = null; }
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => {
  if (!tileHold) return;
  clearTimeout(tileHold.timer);
  tileHold.tile.classList.remove('pressing');
  tileHold = null;
}));
// A right click on a computer shows a preview of the post over the grid instead (openPeek below). A long
// press on a touch screen can also send contextmenu: there the hold above has already opened the post.
document.addEventListener('contextmenu', event => {
  const tile = event.target.closest?.('#feed-grid .grid-tile');
  if (!tile) return;
  event.preventDefault();
  if (peek || pressHeld() || (event.pointerType && event.pointerType !== 'mouse') || (tileHold && event.pointerType !== 'mouse')) return;
  clearTimeout(tileHold?.timer);
  tileHold = null;
  openPeek(tile);
});

// A long press that opened something is not also a tap on what opened under the finger: until the finger
// is lifted, and a moment after, clicks are dropped and the page under the finger does not scroll.
let pressGuard = { down: false, until: 0 };
const pressHeld = () => pressGuard.down || Date.now() < pressGuard.until;
function holdPress() { pressGuard = { down: true, until: 0 }; }
['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => {
  if (pressGuard.down) pressGuard = { down: false, until: Date.now() + 400 };
}, true));
document.addEventListener('touchmove', event => { if (pressGuard.down && event.cancelable) event.preventDefault(); }, { passive: false });
document.addEventListener('click', event => {
  if (!pressHeld()) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

/* Peek: the post of a tile, lifted out of the grid into a big card over the blurred grid, with a menu under
   it. A right click opens it on a computer. Opened by a held finger (openPeek(tile, { pressing: true })),
   the finger can slide onto a menu line and let go there to choose it, as on an iPhone. */

let peek = null;
let peekHost = null;
let peekQuiet = 0;

function peekMediaHtml(project, thumb = '') {
  const first = projectMedia(project)[0];
  if (!first) return scene(project, 0, 'still');
  const style = first.focus ? ` style="${focusStyle(first.focus)}"` : '';
  const low = thumb ? `<img class="peek-low" src="${escapeHtml(thumb)}" alt=""${style} draggable="false">` : '';
  if (first.type === 'video') {
    const poster = uploadUrl(first.poster) || thumb;
    return `<div class="scene photo upload">${low}<video src="${escapeHtml(first.url)}"${poster ? ` poster="${escapeHtml(poster)}"` : ''} muted loop playsinline preload="${dataSaver ? 'metadata' : 'auto'}"${dataSaver ? '' : ' autoplay'}${style} data-peek-video></video></div>`;
  }
  return `<div class="scene photo upload">${low}<img src="${escapeHtml(first.url)}" alt="${escapeHtml(project.title || '')}"${style} draggable="false"></div>`;
}

function peekQuickHtml(project) {
  const id = escapeHtml(project.id);
  const voted = state.votes.includes(project.id);
  const saved = state.saved.includes(project.id);
  return `<button role="menuitem" class="${voted ? 'on' : ''}" data-action="vote" data-id="${id}" aria-pressed="${voted}">${icon('up')}<span>Нравится</span></button><button role="menuitem" class="${saved ? 'on' : ''}" data-action="save" data-id="${id}" aria-pressed="${saved}">${icon('bookmark')}<span>${saved ? 'Сохранено' : 'Сохранить'}</span></button><button role="menuitem" data-action="share" data-id="${id}">${icon('share')}<span>Поделиться</span></button>`;
}

function peekHtml(project, thumb = '') {
  const id = escapeHtml(project.id);
  const title = escapeHtml(project.title || '');
  const when = project.createdAt ? timeAgo(project.createdAt) : '';
  const card = `<button class="peek-card" data-action="open-project" data-id="${id}" aria-label="Открыть пост «${title}»">${peekMediaHtml(project, thumb)}<span class="peek-shade"></span><span class="peek-info"><span class="peek-author">${avatar(project, 'peek-ava')}<b>${escapeHtml(project.author || '')}</b>${when ? `<small>· ${escapeHtml(when)}</small>` : ''}</span><b class="peek-title">${title}</b>${project.summary ? `<span class="peek-summary">${escapeHtml(project.summary)}</span>` : ''}<small class="peek-kind">${thumbKindHtml(project)}${escapeHtml(categoryNames[project.category] || '')}</small></span></button>`;
  const menu = `<div class="peek-menu" role="menu"><div class="cmenu-quick" style="--n:3">${peekQuickHtml(project)}</div><div class="cmenu-group"><button role="menuitem" data-action="open-project" data-id="${id}">${icon('doc')}<span>Открыть пост</span></button><button role="menuitem" data-action="peek-feed" data-id="${id}">${icon('reel')}<span>Смотреть в ленте</span></button><button role="menuitem" data-action="profile" data-handle="${escapeHtml(project.handle || '')}">${icon('user')}<span>${escapeHtml(project.author || 'Автор')}<small>Профиль автора</small></span></button></div></div>`;
  return `<div class="peek-dim"></div><div class="peek-stage">${card}${menu}</div>`;
}

// The shape a tile has to take to sit exactly over another box: for the lift out of the grid and back.
function peekFlip(from, to) {
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / (to.width || 1)}, ${from.height / (to.height || 1)})`;
}

function peekHostElement() {
  if (peekHost) return peekHost;
  peekHost = document.createElement('dialog');
  peekHost.className = 'peek-host';
  peekHost.setAttribute('aria-label', 'Предпросмотр поста');
  peekHost.addEventListener('cancel', event => { event.preventDefault(); closePeek(); });
  peekHost.addEventListener('click', event => {
    if (!peek) return;
    const target = event.target.closest?.('[data-action]');
    if (!target) { if (!event.target.closest?.('.peek-menu')) closePeek(); return; }
    const action = target.dataset.action;
    if (action === 'vote' || action === 'save') {
      if (online && !me) closePeek('now');
      else setTimeout(syncPeekMenu, 0);
    } else if (action === 'open-project') {
      // Straight over the grid, as a tap on a post does in the feed: closing it comes back to the same place.
      event.stopPropagation();
      const id = peek.id;
      closePeek('fade');
      trackSignal(projectById(id), 'open');
      openProject(id);
    } else if (action === 'peek-feed') {
      const tile = peek.tile;
      closePeek('now');
      openFromGrid(tile);
    } else closePeek('fade');
  });
  document.body.appendChild(peekHost);
  return peekHost;
}

function syncPeekMenu() {
  const project = peek && projectById(peek.id);
  const quick = peek?.host.querySelector?.('.peek-menu .cmenu-quick');
  if (project && quick) quick.innerHTML = peekQuickHtml(project);
}

function openPeek(tile, { pressing = false } = {}) {
  const project = projectById(tile?.dataset?.id);
  if (!project || typeof document.createElement !== 'function') { tile?.classList?.remove('pressing'); return; }
  closePeek('now');
  finishMorphNow();
  const host = peekHostElement();
  const from = tile.getBoundingClientRect();
  host.innerHTML = peekHtml(project, tile.querySelector('img')?.getAttribute('src') || '');
  host.classList.remove('closing');
  if (!host.open) host.showModal();
  const menu = host.querySelector('.peek-menu');
  host.style.setProperty('--menu-h', `${Math.ceil(menu.offsetHeight)}px`);
  const card = host.querySelector('.peek-card');
  tile.classList.remove('pressing');
  tile.classList.add('peeked');
  peek = { id: project.id, tile, host, card, menu, pressing, hover: null };
  const video = host.querySelector('video[data-peek-video]');
  if (video && !dataSaver) video.play?.()?.catch?.(() => {});
  haptic('heavy');
  if (!motionOk() || typeof card.animate !== 'function') return;
  const to = card.getBoundingClientRect();
  card.animate([{ transform: peekFlip(from, to) }, { transform: 'none' }], { duration: LAYOUT_MS, easing: LAYOUT_EASE });
  host.querySelector('.peek-info')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, easing: 'ease-out', fill: 'backwards' });
  host.querySelector('.peek-dim')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  menu.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 60, easing: LAYOUT_EASE, fill: 'backwards' });
}

// 'back' shrinks the preview into its tile, 'fade' lets it go while something opens on top, 'now' at once.
function closePeek(how = 'back') {
  const current = peek;
  if (!current) return;
  peek = null;
  const { host, tile, card, menu } = current;
  const video = host.querySelector?.('video[data-peek-video]');
  video?.pause?.();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (video) { video.removeAttribute('src'); video.load?.(); }
    if (host.open) host.close();
    host.innerHTML = '';
    host.classList.remove('closing');
    tile.classList.remove('peeked');
  };
  if (how === 'now' || !motionOk() || typeof card?.animate !== 'function') { finish(); return; }
  host.classList.add('closing');
  const dim = host.querySelector('.peek-dim');
  if (how === 'fade') {
    host.querySelector('.peek-stage')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
    dim?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    setTimeout(finish, 220);
    return;
  }
  const at = card.getBoundingClientRect();
  const home = tile.isConnected === false ? null : tile.getBoundingClientRect();
  if (home?.width) card.animate([{ transform: 'none' }, { transform: peekFlip(home, at) }], { duration: 400, easing: LAYOUT_EASE, fill: 'forwards' });
  else card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
  host.querySelector('.peek-info')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
  menu.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.7)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
  dim?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out', fill: 'forwards' });
  setTimeout(finish, 400); // a timer, not the animation's end: a hidden page may never finish it
}

// While the finger that opened the preview stays down: the page under it does not scroll, the menu line
// under it lights up, and letting go on a line chooses it. The click a browser sends after that release
// is not a second choice.
function peekPointer(event) {
  const touch = event.touches?.[0] || event.changedTouches?.[0] || event;
  return { x: touch.clientX, y: touch.clientY };
}
function peekSlide(event) {
  if (!peek?.pressing) return;
  if (event.cancelable && event.type === 'touchmove') event.preventDefault();
  const point = peekPointer(event);
  const under = document.elementFromPoint?.(point.x, point.y)?.closest?.('.peek-menu button') || null;
  if (under === peek.hover) return;
  peek.hover?.classList.remove('hover');
  peek.hover = under;
  if (under) { under.classList.add('hover'); haptic('select'); }
}
function peekRelease(event) {
  if (!peek?.pressing || (event.type.startsWith('pointer') && event.pointerType !== 'mouse')) return;
  peek.pressing = false;
  const chosen = event.type.endsWith('cancel') ? null : peek.hover;
  peek.hover?.classList.remove('hover');
  peek.hover = null;
  if (chosen) { haptic('tap'); chosen.click(); }
  peekQuiet = Date.now() + 400;
}
document.addEventListener('touchmove', peekSlide, { passive: false });
document.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') peekSlide(event); });
['touchend', 'touchcancel', 'pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, peekRelease, true));
document.addEventListener('click', event => {
  if (!peek?.pressing && Date.now() > peekQuiet) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

function feedItem(project, reason = '', ad = '') {
  const id = escapeHtml(project.id);
  return `<section class="feed-item${ad ? ' is-boosted' : ''}" data-project="${id}"${ad ? ` data-boost="${escapeHtml(ad)}"` : ''} aria-label="${ad ? 'Реклама: ' : ''}${escapeHtml(project.title)}"><article class="card"><div class="card-media" data-action="media" data-id="${id}" data-reason="${escapeHtml(reason)}">${mediaInner(project, reason)}</div><div class="rail" data-rail="${id}">${railInner(project)}</div></article></section>`;
}

// Posts carry no «new», «for you» or «again» labels: the feed just shows them. Only an ad is marked,
// as the law on advertising requires: «Реклама» and who pays for it, with a tap for the details.
function adLabelHtml(project, house = 'plus') {
  const handle = project ? escapeHtml(project.handle) : '';
  if (!project && houseCards[house]?.tip) return `<button class="boost-label" data-action="boost-info" data-id="${escapeHtml(house)}" aria-label="Подсказка dotop. Подробнее">${icon('bulb')}<b>Подсказка</b><span>dotop</span><i aria-hidden="true">i</i></button>`;
  return `<button class="boost-label" data-action="boost-info" data-id="${project ? escapeHtml(project.id) : escapeHtml(house)}" aria-label="Рекламный пост${project ? ` от @${handle}` : ' dotop'}. Подробнее">${icon('megaphone')}<b>Реклама</b><span>${project ? `@${handle}` : 'dotop'}</span><i aria-hidden="true">i</i></button>`;
}

/* Attention: how long each post holds the screen, and what people do with it */

function saveTaste() {
  clearTimeout(tasteSaveTimer);
  tasteSaveTimer = setTimeout(() => {
    try { storage.setItem(TASTE_KEY, JSON.stringify({ taste: localTaste, stats: localStats })); } catch {}
  }, 400);
}

function queueFeedEvent(event) {
  feedEvents.push(event);
  clearTimeout(feedFlushTimer);
  if (feedEvents.length >= 30) flushFeedEvents();
  else feedFlushTimer = setTimeout(flushFeedEvents, 5000);
}

function flushFeedEvents(keepalive = false) {
  clearTimeout(feedFlushTimer);
  if (!online || !feedEvents.length || typeof fetch !== 'function') return Promise.resolve();
  const events = feedEvents.splice(0, 40);
  return fetch('/api/feed/events', { method: 'POST', credentials: 'same-origin', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events, visitor: visitorId() }) }).catch(() => {});
}

// The page a post was seen or opened on, for the author's statistics: the feed (or the feed of follows), the
// overview, a profile, the notifications or a chat. A post opened straight from a link says so itself.
function signalSource() {
  const section = document.body.dataset.section;
  if (section === 'feed') return feedMode === 'following' ? 'following' : 'feed';
  return { search: 'search', u: 'profile', me: 'profile', activity: 'notice', inbox: 'messages' }[section] || 'other';
}

let lastOpen = { id: '', at: 0 };
function trackSignal(project, type, extra = {}) {
  if (!project) return;
  const signal = { type, ...extra };
  recordSignal(currentTaste(), project, signal);
  const counted = statSignals.includes(type) && !isMine(project.handle) && project.id;
  if (type === 'open' && project.id) lastOpen = { id: project.id, at: Date.now() };
  if (online) {
    if (counted && project.stats) recordStat(project.stats, signal);
    if (project.id) queueFeedEvent({ id: project.id, type, dwell: Math.round(extra.dwell || 0), expected: Math.round(extra.expected || 0), source: extra.source || signalSource() });
  } else if (counted) localStats[project.id] = recordStat(localStats[project.id] || emptyStats(), signal);
  if (!online || !me) saveTaste();
}

function beginView(item) {
  const id = item?.dataset?.project;
  if (!id || activeView?.item === item) return;
  endView();
  activeView = { item, id, start: Date.now(), slides: 0, rewatches: 0, source: signalSource() };
}

function endView() {
  const view = activeView;
  activeView = null;
  const project = view && projectById(view.id);
  if (!project) return;
  const video = view.item.querySelector?.('video[data-feed-video]');
  trackSignal(project, 'view', { dwell: Date.now() - view.start, expected: expectedDwell(project, Number(video?.duration) || 0), source: view.source });
}

/* Pull to refresh: drag down at the top on a phone, scroll up past the top with a wheel or trackpad */

function setPull(distance) {
  document.body.style?.setProperty?.('--pull', `${Math.round(distance)}px`);
  document.body.style?.setProperty?.('--pull-turn', `${Math.round(distance * 3)}deg`);
  document.body.style?.setProperty?.('--pull-o', String(Math.min(1, distance / 50)));
  document.body.classList?.toggle('pulling', distance > 0 && !feedRefreshing);
  const ready = distance >= 70;
  if (ready && !document.body.classList?.contains?.('ptr-ready') && !feedRefreshing) haptic('tap');
  document.body.classList?.toggle('ptr-ready', ready);
}

// «Главная» tapped at the top of Steam: applications, orders, posts and the studio come again from the server.
async function refreshSteam() {
  if (feedRefreshing) return;
  feedRefreshing = true;
  setPull(64);
  document.body.classList?.add('ptr-loading');
  const started = Date.now();
  await reloadAll({ rerender: false }).catch(() => {});
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 700 - (Date.now() - started))));
  feedRefreshing = false;
  document.body.classList?.remove('ptr-loading');
  setPull(0);
  renderKeepingInput();
}

// Pulled down in ИИ-мир: everything the pages show comes again from the server, and the live channel reconnects.
async function refreshAi() {
  if (feedRefreshing) return;
  feedRefreshing = true;
  setPull(64);
  document.body.classList?.add('ptr-loading');
  const started = Date.now();
  const current = route();
  const page = current.page === 'connections' ? 'connect' : current.page;
  ai.failedAt.clear();
  await Promise.all([
    reloadAll({ rerender: false }),
    refreshWorkspaces(),
    page === 'w' && current.extra ? loadWorkspace(current.extra, { force: true }) : null,
    page === 'w' && current.extra && current.more === 'changes' ? loadGit(current.extra, true) : null,
    page === 'w' && current.extra && current.more === 'files' ? loadTree(current.extra, true) : null,
    page === 'connect' || !page ? loadBox(true) : null
  ].filter(Boolean)).catch(() => {});
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 700 - (Date.now() - started))));
  feedRefreshing = false;
  document.body.classList?.remove('ptr-loading');
  setPull(0);
  renderKeepingInput();
}

async function refreshFeed() {
  if (feedRefreshing) return;
  feedRefreshing = true;
  setPull(64);
  document.body.classList?.add('ptr-loading');
  endView();
  const started = Date.now();
  if (online) await reloadAll({ rerender: false });
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 700 - (Date.now() - started))));
  const taste = currentTaste();
  const unseen = filterProjects(projects(), { category: feedCategory }).filter(project => !taste.seen[project.id]).length;
  feedSeed = Math.floor(Math.random() * 1e6);
  feedOrder = null;
  pinnedProjectId = '';
  feedScrollTop = 0;
  feedRefreshing = false;
  document.body.classList?.remove('ptr-loading');
  setPull(0);
  if (document.body.dataset.view === 'feed') render();
  haptic('success');
  toast(unseen ? `Лента обновлена · новых: ${unseen}` : 'Лента обновлена');
}

function onFeedWheel(event) {
  if (event.ctrlKey) return; // a trackpad pinch changes the layout, it is not a pull
  const feed = event.currentTarget;
  const now = Date.now();
  if (now < feedWheelMuteUntil) { wheelPull.last = now; wheelPull.armed = false; return; }
  if (now - wheelPull.last > 300) wheelPull.armed = feed.scrollTop <= 0;
  wheelPull.last = now;
  if (!wheelPull.armed || feedRefreshing || event.deltaY >= 0 || feed.scrollTop > 0) {
    if (wheelPull.amount) { wheelPull.amount = 0; setPull(0); }
    return;
  }
  wheelPull.amount += -event.deltaY;
  setPull(Math.min(110, wheelPull.amount * 0.35));
  clearTimeout(wheelPull.timer);
  wheelPull.timer = setTimeout(() => {
    const ready = wheelPull.amount * 0.35 >= 70;
    wheelPull.amount = 0;
    if (ready) refreshFeed(); else setPull(0);
  }, 260);
}

function mediaInner(project, reason = '') {
  const count = slideKinds(project).length;
  const slide = Math.min(slides.get(project.id) || 0, count - 1);
  const id = escapeHtml(project.id);
  const controls = count > 1
    ? `<button class="slide-arrow prev" data-action="slide" data-direction="-1" data-id="${id}" aria-label="Предыдущий слайд">${icon('chevronLeft')}</button><button class="slide-arrow next" data-action="slide" data-direction="1" data-id="${id}" aria-label="Следующий слайд">${icon('chevronRight')}</button>`
    : '';
  const from = slideFrom.has(project.id) ? slideFrom.get(project.id) : -1;
  const dots = count > 1 ? `<div class="slide-dots" role="img" aria-label="Слайд ${slide + 1} из ${count}">${Array.from({ length: count }, (_, index) => `<i class="${index === slide ? 'on' : index === from ? 'was' : ''}"></i>`).join('')}</div>` : '';
  return `${scene(project, slide)}<div class="card-shade"></div>${controls}${reason === 'ad' ? boostSkipHtml() : ''}<div class="card-info">${dots}${reason === 'ad' ? adLabelHtml(project) : ''}${steamBadgeHtml(project)}${playtestChipHtml(project)}${categoryNames[project.category] ? `<span class="card-kind">${icon(categoryIcons[project.category] || 'sparkle')}${escapeHtml(categoryNames[project.category])}</span>` : ''}<button class="card-title" data-action="open-project" data-id="${id}">${escapeHtml(project.title)}</button><p class="card-summary">${escapeHtml(project.summary)}</p>${cardUpdateHtml(project)}${cardCtaHtml(project)}${tagline(project)}</div>`;
}

// The post's own call to action, right on the card: «Играть» for a demo that runs in the browser,
// then the author's first button block or first store link. Before, the button lived only on the post page.
function postButton(project) {
  const block = (project.page || []).find(item => item.type === 'button' && linkKind(item.url));
  if (block) {
    const link = linkKind(block.url);
    return { url: link.url, icon: link.icon, label: block.label || linkCta[link.kind] || link.label };
  }
  const first = (project.links?.length ? project.links : [project.url]).map(linkKind).find(Boolean);
  const wish = first?.kind === 'steam' && project.steam?.status === 'coming';
  return first ? { url: first.url, icon: first.icon, label: wish ? 'В желаемое Steam' : linkCta[first.kind] || 'Открыть сайт' } : null;
}

function cardCtaHtml(project) {
  const rating = demoRatingText(project);
  const play = project.demo ? `<button class="card-cta play" data-action="play-demo" data-id="${escapeHtml(project.id)}">${icon('play')}<span>Играть${rating ? ` · ★${rating}` : ''}</span></button>` : '';
  const button = postButton(project);
  const link = button ? `<a class="card-cta" href="${escapeHtml(button.url)}" target="_blank" rel="noopener noreferrer nofollow ugc" data-action="post-link" data-id="${escapeHtml(project.id)}">${icon(button.icon)}<span>${escapeHtml(button.label)}</span>${icon('external')}</a>` : '';
  return play || link ? `<div class="card-ctas">${play}${link}</div>` : '';
}

// Tags shown on cards and pages: no automatic placeholder and no repeat of the stage badge.
function visibleTags(project) {
  const stage = labelOf(postStages, project.stage).toLocaleLowerCase('ru');
  return (project.tags || []).filter(tag => tag !== 'Новый проект' && tag.toLocaleLowerCase('ru') !== stage);
}

// Feed design code "Cinema": facts and tags are one quiet line of text, not coloured pills.
function tagline(project) {
  const stage = labelOf(postStages, project.stage);
  const parts = [project.ai ? 'Сделано с ИИ' : '', ...visibleTags(project)].filter(Boolean).slice(0, stage ? 3 : 4).map(escapeHtml);
  if (stage) parts.unshift(`<span class="stage">${escapeHtml(stage)}</span>`);
  return parts.length ? `<p class="card-tagline">${parts.join(' · ')}</p>` : '';
}


function railButton(action, id, iconName, count, on, label, pop) {
  const pressed = action === 'vote' || action === 'save' ? `aria-pressed="${on}"` : '';
  return `<button class="rail-btn ${on ? 'on' : ''} ${pop ? 'pop' : ''}" data-action="${action}" data-id="${id}" ${pressed} aria-label="${label}"><span class="rail-icon">${icon(iconName)}</span>${count === '' ? '' : `<b>${count}</b>`}</button>`;
}

function railInner(project, pop = '') {
  const id = escapeHtml(project.id);
  const handle = escapeHtml(project.handle);
  const voted = state.votes.includes(project.id);
  const saved = state.saved.includes(project.id);
  const followed = state.follows.includes(project.handle);
  const follow = isMine(project.handle) ? '' : `<button class="rail-follow ${followed ? 'on' : ''}" data-action="follow" data-handle="${handle}" aria-pressed="${followed}" aria-label="${followed ? 'Отписаться' : 'Подписаться'}">${icon(followed ? 'check' : 'plus')}</button>`;
  return `<div class="rail-author"><button class="rail-avatar" data-action="profile" data-handle="${handle}" aria-label="Автор: ${escapeHtml(project.author)}">${ringAvatar(project, '', userByHandle(project.handle), true)}</button>${follow}</div>${railButton('vote', id, 'up', voteCount(project), voted, voted ? 'Убрать «Нравится»' : 'Нравится', pop === 'vote')}${railButton('comments', id, 'comment', commentCount(project), false, 'Комментарии')}${railButton('save', id, 'bookmark', '', saved, saved ? 'Убрать из сохранённого' : 'Сохранить', pop === 'save')}${railButton('share', id, 'share', '', false, 'Поделиться')}${railButton('post-menu', id, 'more', '', false, 'Ещё')}`;
}

function syncRails(pop = {}) {
  document.querySelectorAll('[data-rail]').forEach(element => {
    const project = projectById(element.dataset?.rail);
    if (project) element.innerHTML = railInner(project, pop.id === project.id ? pop.action : '');
  });
}

function refresh(pop = {}) {
  if (document.body.dataset.view === 'feed') syncRails(pop);
  else render();
  syncPostActions();
}

function changeSlide(id, direction) {
  const project = projectById(id);
  if (!project) return;
  const count = slideKinds(project).length;
  const current = slides.get(id) || 0;
  if (count < 2) return;
  const next = (current + direction + count) % count; // after the last photo comes the first again
  if (next === current) return;
  slides.set(id, next);
  slideFrom.set(id, current);
  if (activeView?.id === id && activeView.slides < 3) {
    activeView.slides += 1;
    trackSignal(project, 'slide');
  }
  const list = document.querySelectorAll?.(`.card-media[data-id="${id}"]`) || [];
  if (!list.length || !list[0]?.classList) { render(); return; }
  list.forEach(media => {
    media.innerHTML = mediaInner(project, media.dataset.reason || '');
    syncFeedVideo(media.closest?.('.feed-item'));
    media.classList.remove('from-left', 'from-right');
    void media.offsetWidth;
    media.classList.add(direction > 0 ? 'from-right' : 'from-left');
  });
  slideFrom.delete(id);
  markNextAds();
}

function stepFeed(direction) {
  const feed = document.querySelector('#feed');
  if (!feed?.scrollTo) return;
  const height = feed.clientHeight || 1;
  feed.scrollTo({ top: (Math.round(feed.scrollTop / height) + direction) * height, behavior: 'smooth' });
}

function currentFeedId() {
  const feed = document.querySelector('#feed');
  const items = feed?.querySelectorAll?.('.feed-item');
  if (!items?.length) return '';
  return items[Math.round(feed.scrollTop / (feed.clientHeight || 1))]?.dataset.project || '';
}

function burst(media, event) {
  if (!media?.getBoundingClientRect) return;
  const rect = media.getBoundingClientRect();
  const mark = document.createElement('span');
  mark.className = 'burst';
  mark.innerHTML = icon('up');
  mark.style.left = `${(event.clientX || rect.left + rect.width / 2) - rect.left}px`;
  mark.style.top = `${(event.clientY || rect.top + rect.height / 2) - rect.top}px`;
  media.appendChild(mark);
  setTimeout(() => mark.remove(), 800);
}

async function toggleProjectFlag(action, id, { onlyOn = false } = {}) {
  if (needLogin('Чтобы поддерживать и сохранять проекты, войди в аккаунт')) return;
  const key = action === 'vote' ? 'votes' : 'saved';
  if (onlyOn && state[key].includes(id)) return;
  state[key] = toggleMembership(state[key], id);
  persist();
  const on = state[key].includes(id);
  if (on) haptic('tap');
  trackSignal(projectById(id), on ? action : action === 'vote' ? 'unvote' : 'unsave');
  refresh({ action, id });
  if (action === 'save' && state.saved.includes(id)) toast('Сохранено в профиле');
  if (!online) return;
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/${action === 'vote' ? 'vote' : 'save'}`);
    const on = action === 'vote' ? result.voted : result.saved;
    if (state[key].includes(id) !== on) { state[key] = toggleMembership(state[key], id); refresh(); }
  } catch (error) {
    state[key] = toggleMembership(state[key], id);
    refresh();
    toast(error.message);
  }
}

async function toggleFollow(handle, target) {
  if (needLogin('Чтобы подписываться на авторов, войди в аккаунт')) return;
  state.follows = toggleMembership(state.follows, handle);
  persist();
  trackSignal(projects().find(project => project.handle === handle) || { handle }, state.follows.includes(handle) ? 'follow' : 'unfollow');
  if (target?.closest?.('dialog') && target.classList?.contains('follow-pill')) target.outerHTML = followPill(handle, 'small');
  refresh();
  if (!online) return;
  try {
    const onScreen = route().section === 'project' ? route().page : activeView?.id || '';
    const result = await apiCall('POST', `/api/users/${encodeURIComponent(handle)}/follow`, { from: projectById(onScreen)?.handle === handle ? onScreen : '' });
    updateUser(result.user);
    if (state.follows.includes(handle) !== result.following) state.follows = toggleMembership(state.follows, handle);
    refresh();
  } catch (error) {
    state.follows = toggleMembership(state.follows, handle);
    refresh();
    toast(error.message);
  }
}

/* Search */

// What a post is, in the corner of its thumbnail: a small triangle for a video, two pictures for photos.
function thumbKind(project) {
  const media = projectMedia(project);
  if (media[0]?.type === 'video') return 'video';
  return media.some(item => item.type === 'image') ? 'photos' : '';
}

function thumbKindHtml(project) {
  const kind = thumbKind(project);
  if (!kind) return '';
  const count = projectMedia(project).length;
  return `<i class="thumb-kind ${kind}" aria-label="${kind === 'video' ? 'Видео' : `Фото: ${count}`}">${icon(kind === 'video' ? 'play' : 'photos')}</i>`;
}

function thumbsHtml(list) {
  return `<div class="thumb-grid">${list.map(project => `<button class="thumb" data-action="open-project" data-id="${escapeHtml(project.id)}" aria-label="${escapeHtml(project.title)}">${scene(project, 0, 'still')}<span class="thumb-title">${escapeHtml(project.title)}</span><span class="thumb-meta">${thumbKindHtml(project)}<span class="thumb-votes">${icon('up')}${voteCount(project)}</span></span></button>`).join('')}</div>`;
}

function searchResults() {
  const query = search.trim();
  if (!query) {
    const list = filterProjects(projects().filter(visibleInFeed), { search });
    return list.length ? thumbsHtml(list) : emptyState('search', 'Ничего не нашли');
  }
  const found = searchProjects(projects().filter(visibleInFeed), query);
  if (!found.length) return emptyState('search', 'Ничего не нашли', '', 'Ищем по названиям, тегам, авторам, описаниям, страницам и обновлениям');
  return `<div class="search-hits">${found.slice(0, 40).map(({ project, snippet }) => `<button class="search-hit" data-action="open-project" data-id="${escapeHtml(project.id)}"><span class="search-thumb">${scene(project, 0, 'still')}</span><span class="search-text"><b>${escapeHtml(project.title)}</b><small>@${escapeHtml(project.handle)} · ${escapeHtml(categoryNames[project.category] || '')}</small><em>${snippet || escapeHtml(project.summary)}</em></span></button>`).join('')}</div>`;
}

function followPill(handle, className = '', short = false) {
  const followed = state.follows.includes(handle);
  const done = short === 'compact' ? 'Подписаны' : short ? 'В подписках' : 'Вы подписаны';
  return `<button class="follow-pill ${followed ? 'on' : ''} ${className}" data-action="follow" data-handle="${escapeHtml(handle)}" aria-pressed="${followed}">${followed ? `${icon('check')} ${done}` : 'Подписаться'}</button>`;
}

function authorsList() {
  if (online) {
    const query = search.trim().toLocaleLowerCase('ru');
    return remote.users.filter(user => !user.official && !isMine(user.handle) && (!query || `${user.name} ${user.handle}`.toLocaleLowerCase('ru').includes(query)))
      .sort((left, right) => (right.followers - left.followers) || (right.ratingAverage - left.ratingAverage) || (right.projects - left.projects)).slice(0, 30)
      .map(user => ({ handle: user.handle, author: user.name, initials: user.initials, color: user.color, person: user }));
  }
  return [...new Map(demoProjects.map(project => [project.handle, project])).values()];
}

function renderSearch() {
  const all = projects();
  const tiles = Object.entries(categoryNames).map(([id, label]) => `<a class="cat-tile cat-${id}" href="#/feed/${id}">${icon(categoryIcons[id])}<span>${label}<small>${all.filter(project => project.category === id).length}</small></span></a>`).join('');
  return `<div class="page"><h1 class="sr-only">Обзор</h1><label class="search-box">${icon('search')}<input type="search" name="search" placeholder="Игры, приложения, авторы" aria-label="Поиск" value="${escapeHtml(search)}" autocomplete="off"></label><div class="cat-tiles">${tiles}</div>${playtestsRowHtml()}<h2 class="row-title">Авторы</h2><div class="creators" id="search-authors">${creatorsHtml()}</div><h2 class="row-title">Проекты</h2><div id="search-results">${searchResults()}</div></div>`;
}

function playtestsRowHtml() {
  if (!online) return '';
  const open = projects().filter(project => project.playtest?.open && !isMine(project.handle) && visibleInFeed(project));
  if (!open.length) return '';
  return `<button class="playtests-row" data-action="playtests"><span class="row-mark">${icon('users')}</span><span><b>Тест-задания · ${open.length}</b><small>Проверь игру по шагам и получи искры</small></span><em class="pt-reward">${icon('sparkle')}+${sparkRules.fixed.amount}</em></button>`;
}

function creatorsHtml() {
  const authors = authorsList();
  if (!authors.length) return `<p class="muted-line">Авторов не нашли</p>`;
  return authors.map(project => `<div class="creator"><button class="creator-link" data-action="profile" data-handle="${escapeHtml(project.handle)}">${ringAvatar(project, 'lg', userByHandle(project.handle), true)}<b>${escapeHtml(project.author)}${plusBadge(userByHandle(project.handle))}</b><small class="creator-sub">@${escapeHtml(project.handle)}</small></button>${followPill(project.handle, 'small', true)}</div>`).join('');
}

/* Inbox */

// Folders of the inbox: everything, personal chats, financing requests, and dotop's own chat.
let inboxFolder = 'all';
const inboxFolders = [['all', 'Все'], ['personal', 'Личные'], ['funding', 'Финансирование'], ['service', 'dotop']];
const threadFolder = thread => thread.folder || (thread.official ? 'service' : 'personal');

function renderInbox(id) {
  if (online && !me) return `<div class="page narrow">${loginCard('Войди, чтобы переписываться с авторами и получать ответы издателя')}</div>`;
  if (id) {
    const thread = threadById(id);
    if (!thread) return `<div class="page">${emptyState('inbox', 'Чат не найден', '<a class="btn btn-ghost" href="#/inbox">Все чаты</a>')}</div>`;
    const log = thread.all.map(message => bubbleHtml(message, thread)).join('');
    const profile = thread.handle && !thread.official ? `<button class="text-link" data-action="profile" data-handle="${escapeHtml(thread.handle)}">Профиль</button>` : '';
    const composer = thread.official ? '<p class="chat-hint">Это служебный чат: сюда приходят ответы про заявки</p>'
      : thread.blocked ? `<p class="chat-hint">Ты заблокировал этого человека. <button class="text-link inline" data-action="block" data-handle="${escapeHtml(thread.handle)}">Разблокировать</button></p>`
      : thread.blockedMe ? '<p class="chat-hint">Этот человек ограничил сообщения</p>' : chatComposerHtml(thread);
    return `<div class="page chat-page"><h1 class="sr-only">Чат: ${escapeHtml(thread.name)}</h1><div class="chat-head">${avatar({ ...thread, look: userByHandle(thread.handle)?.look }, 'xl')}<b>${escapeHtml(thread.name)}${plusBadge(userByHandle(thread.handle))}</b>${profile}</div><div class="chat-log">${log || '<p class="chat-hint">Напиши первое сообщение 👋</p>'}</div>${composer}</div>`;
  }
  const all = threads();
  const present = new Set(all.map(threadFolder));
  if (inboxFolder !== 'all' && !present.has(inboxFolder)) inboxFolder = 'all';
  const shownFolders = inboxFolders.filter(([key]) => key === 'all' || present.has(key));
  const folderBar = shownFolders.length > 2 ? `<div class="seg inbox-folders" role="tablist" aria-label="Папки">${shownFolders.map(([key, label]) => { const unread = all.filter(thread => (key === 'all' || threadFolder(thread) === key) && threadUnread(thread)).length; return `<button role="tab" aria-selected="${inboxFolder === key}" class="${inboxFolder === key ? 'on' : ''}" data-action="inbox-folder" data-folder="${key}">${key === 'funding' ? icon('briefcase') : ''}<span>${label}</span>${unread ? `<i class="tab-count">${unread}</i>` : ''}</button>`; }).join('')}</div>` : '';
  const list = all.filter(thread => inboxFolder === 'all' || threadFolder(thread) === inboxFolder);
  const rows = list.map(thread => {
    const last = thread.all[thread.all.length - 1];
    const unread = threadUnread(thread);
    return `<a class="thread-row ${unread ? 'unread' : ''}" href="#/inbox/${encodeURIComponent(thread.id)}">${avatar(thread, 'lg')}<span class="thread-text"><b>${escapeHtml(thread.name)}${thread.official ? ` <span class="verified">${icon('check')}</span>` : ''}</b><small>${last ? `${last.from === 'me' ? 'Вы: ' : ''}${escapeHtml(last.text || (last.voice ? 'Голосовое сообщение' : last.sticker ? 'Стикер' : last.image ? 'Картинка' : last.project ? 'Пост' : ''))}` : 'Нет сообщений'}</small></span><span class="thread-meta"><small>${escapeHtml(last?.time || '')}</small>${unread ? '<i class="dot-badge" aria-label="Новое"></i>' : ''}</span></a>`;
  }).join('');
  const unreadNotices = activityUnread();
  const noticeRow = online && me ? `<a class="thread-row activity-row ${unreadNotices ? 'unread' : ''}" href="#/activity"><span class="activity-mark">${icon('bell')}</span><span class="thread-text"><b>Уведомления</b><small>Подписчики, ответы, поддержка и обновления</small></span><span class="thread-meta">${unreadNotices ? `<i class="count-badge">${unreadNotices > 99 ? '99+' : unreadNotices}</i>` : icon('chevronRight')}</span></a>` : '';
  const empty = inboxFolder === 'all' ? emptyState('inbox', 'Пока нет переписок', '<a class="btn btn-ghost" href="#/search">Найти авторов</a>', 'Напиши автору из его профиля') : '<p class="fine inbox-empty">В этой папке пока пусто</p>';
  return `<div class="page narrow"><h1 class="sr-only">Входящие</h1>${folderBar}<div class="thread-list">${inboxFolder === 'all' ? noticeRow : ''}${rows || empty}</div></div>`;
}

/* Chat: bubbles with pictures, stickers and reactions; a composer with emoji, stickers, screenshots and voice */

const onlyEmoji = text => /^[\p{Extended_Pictographic}\p{Emoji_Component}‍️\s]{1,16}$/u.test(text || '') && /\p{Extended_Pictographic}/u.test(text) && [...(text || '').matchAll(/\p{Extended_Pictographic}/gu)].length <= 3;

function stickerHtml(sticker) {
  return `<span class="sticker" style="--s1:${sticker.colors[0]};--s2:${sticker.colors[1]}"><span class="sticker-emoji">${sticker.emoji}</span><b>${escapeHtml(sticker.label)}</b></span>`;
}

// A financing request in a chat: what is offered, how much, for which post (a tap opens it).
function fundingCardHtml(message, project) {
  const kind = labelOf(fundingKinds, message.funding?.kind) || 'Финансирование';
  const amount = labelOf(fundingAmounts, message.funding?.amount);
  const inner = `<span class="deal-mark small">${icon('briefcase')}</span><span><b>Заявка на финансирование</b><small>${escapeHtml(kind)}${amount ? ` · ${escapeHtml(amount)}` : ''}${project ? ` · «${escapeHtml(project.title)}»` : ''}</small></span>`;
  return project ? `<button class="bubble-deal" data-action="open-project" data-id="${escapeHtml(project.id)}">${inner}</button>` : `<span class="bubble-deal">${inner}</span>`;
}

function bubbleHtml(message, thread) {
  const mine = message.from === 'me';
  const sticker = stickerById(message.sticker);
  const image = uploadUrl(message.image);
  const counts = Object.entries(message.reactions?.counts || {});
  const shared = message.project ? projectById(message.project) : null;
  const kind = sticker ? 'is-sticker' : message.voice && !message.text ? 'is-voice' : message.project && !message.text ? 'is-post' : image && !message.text ? 'is-image' : onlyEmoji(message.text) ? 'is-emoji' : '';
  const deal = message.topic === 'funding' ? fundingCardHtml(message, shared) : '';
  const post = deal || message.project ? deal || (shared ? `<button class="bubble-post" data-action="open-project" data-id="${escapeHtml(shared.id)}"><span class="bubble-post-art">${scene(shared, 0, 'still')}</span><span><b>${escapeHtml(shared.title)}</b><small>@${escapeHtml(shared.handle)} · ${escapeHtml(shared.summary)}</small></span></button>` : '<span class="bubble-text muted">Пост удалён</span>') : '';
  const voice = message.voice ? voiceHtml(message.voice, message.duration) : '';
  const body = sticker ? stickerHtml(sticker) : `${post}${voice}${image ? `<button class="bubble-image" data-action="view-chat-image" data-src="${image}" aria-label="Открыть картинку"><img src="${image}" alt="Скриншот" loading="lazy"></button>` : ''}${message.text ? `<span class="bubble-text">${escapeHtml(message.text)}</span>` : ''}`;
  const reactions = counts.length ? `<div class="reactions">${counts.map(([emoji, count]) => `<button class="reaction ${message.reactions.mine === emoji ? 'on' : ''}" data-action="react" data-id="${escapeHtml(message.id)}" data-emoji="${emoji}" aria-label="Реакция ${emoji}">${emoji}${count > 1 ? `<b>${count}</b>` : ''}</button>`).join('')}</div>` : '';
  const reactable = online && message.id && !thread.official;
  return `<div class="msg-row ${mine ? 'me' : 'them'}" ${reactable ? `data-msg="${escapeHtml(message.id)}"` : ''}><div class="bubble ${mine ? 'me' : 'them'} ${kind}">${body}${message.time ? `<small>${escapeHtml(message.time)}</small>` : ''}</div>${reactions}</div>`;
}

function chatComposerHtml(thread) {
  const emoji = chatEmoji.map(item => `<button type="button" data-action="insert-emoji" data-emoji="${item}">${item}</button>`).join('');
  const stickers = chatStickers.map(sticker => `<button type="button" data-action="send-sticker" data-id="${sticker.id}" aria-label="Стикер ${escapeHtml(sticker.label)}">${stickerHtml(sticker)}</button>`).join('');
  const panel = `<div class="chat-panel" data-tab="emoji" hidden><div class="panel-tabs"><button type="button" class="on" data-action="chat-tab" data-tab="emoji">Эмодзи</button><button type="button" data-action="chat-tab" data-tab="stickers">Стикеры</button></div><div class="emoji-grid">${emoji}</div><div class="sticker-grid">${stickers}</div></div>`;
  const picture = online ? `<label class="cbtn" aria-label="Отправить скриншот" title="Скриншот или фото">${icon('image')}<input class="file-cover" type="file" accept="image/*" data-chat-image="${escapeHtml(thread.id)}"></label>` : '';
  return `<div class="chat-composer">${panel}<form id="dm-form" class="composer chat-form" data-id="${escapeHtml(thread.id)}"><button type="button" class="cbtn" data-action="chat-panel" aria-label="Эмодзи и стикеры">${icon('smile')}</button><input name="text" placeholder="Сообщение…" aria-label="Сообщение" maxlength="2000" autocomplete="off">${picture}${chatVoiceButton(thread)}<button type="submit" aria-label="Отправить">${icon('send')}</button></form></div>`;
}

// The microphone in a chat records a voice message, like in comments. Typing by voice lives in ИИ-мир.
function chatVoiceButton(thread) {
  return online && me && typeof MediaRecorder === 'function' ? `<button type="button" class="cbtn" data-action="chat-voice" data-id="${escapeHtml(thread.id)}" aria-label="Записать голосовое" title="Голосовое сообщение">${icon('mic')}</button>` : '';
}

async function sendChat(threadId, payload) {
  if (online) {
    remote.threads = (await apiCall('POST', `/api/messages/${encodeURIComponent(threadId)}`, payload)).threads;
    maybeAskPush('Сообщать о новых сообщениях?');
  } else {
    state.dms[threadId] ||= [];
    state.dms[threadId].push({ text: payload.text || '', sticker: payload.sticker || '', time: new Date().toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) });
    persist();
  }
  render();
  scrollChatEnd();
}

// Keep the chat pinned to the newest message, also once pictures finish loading,
// unless the person has scrolled away in the meantime.
function scrollChatEnd() {
  let pinned = 0;
  const end = () => { window.scrollTo?.(0, document.body.scrollHeight || 0); pinned = window.scrollY || 0; };
  end();
  document.querySelectorAll?.('.chat-log img').forEach(img => {
    if (!img.complete) img.addEventListener?.('load', () => { if (Math.abs((window.scrollY || 0) - pinned) < 4) end(); }, { once: true });
  });
}

async function reactTo(threadId, messageId, emoji) {
  if (!online || !messageId) return;
  const y = window.scrollY || 0;
  try {
    remote.threads = (await apiCall('POST', `/api/messages/${encodeURIComponent(threadId)}/react`, { id: messageId, emoji })).threads;
    render();
    window.scrollTo?.(0, y);
  } catch (error) { toast(error.message); }
}

function closeReactBar() {
  document.querySelectorAll?.('.react-bar').forEach(bar => bar.remove?.());
}

function openReactBar(row) {
  closeReactBar();
  if (!row?.dataset?.msg) return;
  const bar = document.createElement('div');
  bar.className = 'react-bar';
  bar.innerHTML = chatReactions.map(emoji => `<button data-action="react" data-id="${escapeHtml(row.dataset.msg)}" data-emoji="${emoji}" aria-label="Реакция ${emoji}">${emoji}</button>`).join('');
  row.appendChild(bar);
  haptic('heavy');
}

/* Voice input in ИИ-мир: the browser's speech recognition types what you say into the task field */

const SpeechRecognitionApi = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
let dictation = null;

function voiceButton() {
  return SpeechRecognitionApi ? `<button type="button" class="cbtn mic" data-action="dictate" aria-label="Голосовой ввод" title="Голосовой ввод">${icon('mic')}</button>` : '';
}

function toggleDictation(button) {
  if (dictation) { dictation.stop(); return; }
  const field = button.closest('form')?.querySelector('input[name="text"], textarea');
  if (!field || !SpeechRecognitionApi) return;
  const recognition = new SpeechRecognitionApi();
  recognition.lang = uiLocale();
  recognition.interimResults = true;
  recognition.continuous = false;
  const base = field.value ? `${field.value.replace(/\s+$/, '')} ` : '';
  recognition.onresult = event => {
    field.value = base + Array.from(event.results).map(result => result[0].transcript).join('');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    if (field.tagName === 'TEXTAREA') autosize(field);
  };
  recognition.onerror = event => {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') toast('Разреши доступ к микрофону в настройках браузера');
    else if (!['aborted', 'no-speech'].includes(event.error)) toast('Голосовой ввод сейчас недоступен');
  };
  recognition.onend = () => {
    dictation = null;
    document.querySelectorAll?.('.mic.on').forEach(item => item.classList.remove('on'));
    field.focus?.();
  };
  dictation = recognition;
  button.classList.add('on');
  try { recognition.start(); } catch { dictation = null; button.classList.remove('on'); }
}

/* Auth */

// Sign-in: Google / Yandex / GitHub buttons when the server has them, then nick and password.
// With mail set up, sign-up asks for an e-mail and confirms it with a 6-digit code, and there is
// a password-free way in: a code to the e-mail.
let authFlow = null; // { purpose, email, fields, sentAt } while a code is on its way
let authResendTimer = 0;


const emailSignIn = () => online && Boolean(remote?.config?.email);

function authProvidersHtml(verb = 'Войти') {
  const list = online ? remote?.config?.providers || [] : [];
  if (!list.length) return '';
  // Google and Apple get a full row; with more providers the rest sit two in a row with short labels.
  const many = list.length > 2;
  return `<div class="auth-social ${many ? 'many' : ''}">${list.map((provider, index) => `<a class="social-btn ${escapeHtml(provider.id)} ${many && index >= 2 ? 'half' : ''}" href="/api/auth/oauth/${encodeURIComponent(provider.id)}/start" aria-label="${verb} через ${escapeHtml(provider.label)}">${brandMarks[provider.id] || icon('user')}<span>${many && index >= 2 ? escapeHtml(provider.label) : `${verb} через ${escapeHtml(provider.label)}`}</span></a>`).join('')}</div><div class="auth-or"><span>или</span></div>`;
}

function authCodeHtml() {
  const wait = Math.max(0, Math.ceil((authFlow.sentAt + 45000 - Date.now()) / 1000));
  const title = authFlow.purpose === 'register' ? 'Подтверди почту' : authFlow.purpose === 'link' ? 'Привяжи почту' : 'Код для входа';
  return `<form id="auth-code-form" class="form auth-code"><span class="auth-mail">${icon('send')}</span><h3>${title}</h3><p class="fine">Отправили 6 цифр на <b>${escapeHtml(authFlow.email)}</b>. Письмо может попасть в «Спам».</p><input name="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="••••••" aria-label="Код из письма" required><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">Подтвердить</button><div class="auth-code-links"><button type="button" class="link-btn auth-resend" data-action="auth-resend" ${wait ? 'disabled' : ''}>${wait ? `Новый код через ${wait} с` : 'Отправить код ещё раз'}</button><button type="button" class="link-btn" data-action="auth-back">Изменить почту</button></div></form>`;
}

function authFormHtml(mode) {
  if (authFlow && authFlow.purpose !== 'link') return authCodeHtml();
  const register = mode === 'register';
  const withEmail = emailSignIn();
  const tabs = `<div class="auth-tabs" role="tablist"><button class="${register ? 'on' : ''}" data-action="auth-mode" data-id="register" role="tab" aria-selected="${register}">Регистрация</button><button class="${register ? '' : 'on'}" data-action="auth-mode" data-id="login" role="tab" aria-selected="${!register}">Вход</button></div>`;
  if (mode === 'code') {
    return `${authProvidersHtml()}${tabs}<form id="auth-form" class="form" data-mode="code"><input name="email" type="email" maxlength="254" placeholder="Почта" aria-label="Почта" autocomplete="email" autocapitalize="none" spellcheck="false" required><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">Прислать код</button><button type="button" class="link-btn" data-action="auth-mode" data-id="login">Войти с паролем</button></form>`;
  }
  const fields = register
    ? `<input name="name" maxlength="40" placeholder="Имя" aria-label="Имя" autocomplete="name" required><label class="handle-field"><span>@</span><input name="handle" maxlength="20" placeholder="ник" aria-label="Ник" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9_]{3,20}" required></label>${withEmail ? '<input name="email" type="email" maxlength="254" placeholder="Почта" aria-label="Почта" autocomplete="email" autocapitalize="none" spellcheck="false" required>' : ''}`
    : `<input name="handle" maxlength="254" placeholder="${withEmail ? 'Ник или почта' : 'Ник'}" aria-label="${withEmail ? 'Ник или почта' : 'Ник'}" autocomplete="username" autocapitalize="none" spellcheck="false" required>`;
  const submit = register ? (withEmail ? 'Получить код на почту' : 'Создать аккаунт') : 'Войти';
  const extra = register
    ? `<p class="fine">Ник: латиница, цифры и _. Его видят другие люди.${withEmail ? ' На почту придёт код подтверждения.' : ''}</p>`
    : withEmail ? '<button type="button" class="link-btn" data-action="auth-mode" data-id="code">Забыл пароль? Войди по коду из письма</button>' : '';
  return `${authProvidersHtml(register ? 'Продолжить' : 'Войти')}${tabs}<form id="auth-form" class="form" data-mode="${mode}">${fields}<input name="password" type="password" minlength="6" maxlength="200" placeholder="Пароль" aria-label="Пароль" autocomplete="${register ? 'new-password' : 'current-password'}" required><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">${submit}</button>${extra}</form>`;
}

function loginCard(text) {
  return `<section class="auth-card"><span class="brand-mark big">${logoMark}</span><h2>Войди в dotop</h2><p class="lead">${escapeHtml(text)}</p><div class="auth-body">${authFormHtml(authMode)}</div></section>`;
}

function renderAuthPage() {
  return `<div class="page narrow">${loginCard('Публикуй проекты, получай оценки доверия и подключай свой компьютер к ИИ-миру')}</div>`;
}

function openAuth(mode = 'register', reason = '') {
  authMode = mode;
  showDialog(`<div class="sheet-body"><h2 id="modal-title">${mode === 'register' ? 'Создай аккаунт' : 'Вход'}</h2>${reason ? `<p class="lead">${escapeHtml(reason)}</p>` : ''}<div class="auth-body">${authFormHtml(mode)}</div></div>`, { kind: 'auth' });
}

// Redraws only the sign-in block, wherever it is: the page or the sheet.
function refreshAuth() {
  const bodies = document.querySelectorAll?.('.auth-body') || [];
  bodies.forEach(body => { body.innerHTML = authFormHtml(authMode); });
  if (!bodies.length) render();
  document.querySelector?.('.auth-body input:not([type="hidden"])')?.focus?.({ preventScroll: true });
  clearInterval(authResendTimer);
  if (authFlow) authResendTimer = setInterval(tickAuthResend, 1000);
}

function tickAuthResend() {
  const button = document.querySelector?.('.auth-resend');
  if (!button || !authFlow) { clearInterval(authResendTimer); return; }
  const wait = Math.max(0, Math.ceil((authFlow.sentAt + 45000 - Date.now()) / 1000));
  button.disabled = wait > 0;
  button.textContent = wait ? `Новый код через ${wait} с` : 'Отправить код ещё раз';
  if (!wait) clearInterval(authResendTimer);
}

async function startEmailCode(purpose, fields) {
  const result = await apiCall('POST', '/api/auth/email/start', { purpose, ...fields });
  authFlow = { purpose, email: result.email, fields, sentAt: Date.now() };
}

async function finishAuth(created) {
  authFlow = null;
  clearInterval(authResendTimer);
  await reloadAll({ rerender: false });
  if (modal.open && dialogContext?.kind === 'auth') { modal.close(); dialogContext = null; }
  render();
  window.scrollTo?.(0, 0);
  toast(created ? `Добро пожаловать, ${me?.name || ''}!` : 'С возвращением!');
  if (remote?.account?.onboarding) openOnboarding();
}

/* Profile and reputation */

function personFor(handle) {
  if (online) return userByHandle(handle);
  if (handle === 'me') return localMe;
  const project = projects().find(item => item.handle === handle);
  return project ? { handle, name: project.author, initials: project.initials, color: project.color } : null;
}

function levelLegendHtml(level) {
  const current = levelTier(level).tier;
  return `<div class="level-legend">${levelTiers.map((tier, index) => {
    const info = levelTier(tier.from);
    const range = info.to >= 50 ? `${tier.from}+` : info.to > tier.from ? `${tier.from}–${info.to}` : `${tier.from}`;
    return `<span class="legend-item ${index + 1 === current ? 'on' : ''}"><span class="${ringClass(info)}" style="--ring:${tier.color}"><i class="legend-dot"></i>${gaugeSvg({ ratingCount: 1, ratingAverage: 5 }, info)}</span><small>${range}</small></span>`;
  }).join('')}</div>`;
}

function profileAvatarHtml(person, handle) {
  const level = Number(person.level) || 1;
  const tier = levelTier(level);
  const rated = Number(person.ratingCount) > 0;
  const label = `Уровень ${level}${rated ? `, оценка ${ratingText(person.ratingAverage)}` : ', оценок пока нет'}. Подробнее`;
  return `<button class="${ringClass(tier, 'lvl-profile')}" style="--ring:${tier.color}" data-action="trust-info" data-handle="${escapeHtml(handle)}" aria-label="${label}">${avatar(person, 'xxl')}${decoHtml(person.look)}${gaugeSvg(person, tier, 16)}${tier.strong ? '<i class="lvl-orbit" aria-hidden="true"></i>' : ''}<span class="lvl-badge">${rated ? `★ ${ratingText(person.ratingAverage)}` : '—'}</span></button>`;
}

function reviewsHtml(handle) {
  const reviews = reviewsCache.get(handle);
  if (!reviews) return '<div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div>';
  if (reviews.error) return emptyState('close', 'Не загрузилось', '', escapeHtml(reviews.error));
  if (!reviews.length) return emptyState('users', 'Отзывов пока нет', isMine(handle) || !online ? '' : `<button class="btn btn-primary" data-action="rate" data-handle="${escapeHtml(handle)}">★ Оценить</button>`, 'Оценки помогают понять, можно ли доверять человеку');
  return `<div class="reviews">${reviews.map(review => `<div class="review">${avatar(review)}<div><b>${review.handle ? `<button class="text-link inline" data-action="profile" data-handle="${escapeHtml(review.handle)}">${escapeHtml(review.name)}</button>` : escapeHtml(review.name)}</b>${stars(review.score)}<small>${timeAgo(review.createdAt)}</small>${review.text ? `<p>${escapeHtml(review.text)}</p>` : ''}</div></div>`).join('')}</div>`;
}

async function loadReviews(handle, force = false) {
  if (!online || (reviewsCache.has(handle) && !force)) return;
  try {
    const { reviews } = await apiCall('GET', `/api/users/${encodeURIComponent(handle)}/reviews`);
    reviewsCache.set(handle, reviews);
  } catch (error) {
    reviewsCache.set(handle, { error: error.message });
  }
  const current = route();
  if ((current.section === 'u' && current.page === handle) || (current.section === 'me' && isMine(handle))) renderKeepingInput();
}

function renderProfile(handle, tab) {
  const mine = isMine(handle);
  const owned = projects().filter(project => project.handle === handle);
  const person = personFor(handle) || (owned[0] ? { handle, name: owned[0].author, initials: owned[0].initials, color: owned[0].color } : null);
  if (!person) return `<div class="page">${emptyState('user', 'Автор не найден', '<a class="btn btn-ghost" href="#/feed">В ленту</a>')}</div>`;
  const myRating = remote?.myRatings?.[handle];
  const stats = online
    ? [[person.projects ?? owned.length, 'проектов'], [person.followers ?? 0, 'подписчиков', 'people', 'followers'], [person.following ?? 0, 'подписок', 'people', 'following'], ...(person.help ? [[person.help.points, 'помощь', 'help-info', '', person.help.title]] : [])]
    : mine
      ? [[owned.length, 'проектов'], [state.follows.length, 'подписок'], [state.saved.length, 'сохранено']]
      : [[owned.length, 'проектов'], [owned.reduce((sum, project) => sum + voteCount(project), 0), 'нравится'], [owned.reduce((sum, project) => sum + commentCount(project), 0), 'комментариев']];
  const actions = mine
    ? `<button class="btn btn-ghost btn-sm steam-apply" data-action="application" aria-label="Заявка в Steam" title="Заявка в Steam">${icon('gamepad')}<span class="btn-label">Заявка в Steam</span></button>${online ? `<button class="btn btn-ghost btn-sm btn-square look-btn" data-action="look" aria-label="Оформление профиля">${icon('palette')}${hasPlusNow() ? '' : `<i class="lock-crown">${icon('crown')}</i>`}</button><button class="btn btn-ghost btn-sm btn-square" data-action="edit-profile" aria-label="Изменить профиль">${icon('pen')}</button>` : ''}`
    : `${followPill(handle, 'btn-sm', 'compact')}${person.official ? '' : `<a class="btn btn-ghost btn-sm" href="#/inbox/${encodeURIComponent(handle)}">${icon('inbox')} Написать</a>`}${online && !person.official ? `<button class="btn btn-ghost btn-sm" data-action="rate" data-handle="${escapeHtml(handle)}" aria-label="${myRating ? `Твоя оценка ${myRating.score} — изменить` : 'Оценить'}">${myRating ? `★ ${myRating.score}<span class="wide-only"> · Изменить</span>` : '★ Оценить'}</button><button class="btn btn-ghost btn-sm btn-square" data-action="user-menu" data-handle="${escapeHtml(handle)}" aria-label="Ещё">${icon('more')}</button>` : ''}`;
  const tabs = mine
    ? [['', 'grid', 'Проекты'], ...(online && me ? [['stats', 'chart', 'Статистика']] : []), ...(online && owned.length ? [['desk', 'rocket', 'Пульт']] : []), ['saved', 'bookmark', 'Сохранённое'], ...(online ? [['reposts', 'repost', 'Репосты']] : []), ['follows', 'users', 'Подписки'], ['applications', 'doc', 'Заявки'], ...(online ? [['reviews', 'comment', 'Отзывы']] : [])]
    : online ? [['', 'grid', 'Проекты'], ['reposts', 'repost', 'Репосты'], ['reviews', 'comment', 'Отзывы']] : [];
  const activeTab = tabs.some(([id]) => id === tab) ? tab : '';
  let content;
  if (activeTab === 'desk') {
    content = deskHtml(owned);
  } else if (activeTab === 'stats') {
    content = accountStatsHtml();
  } else if (activeTab === 'saved') {
    const saved = projects().filter(project => state.saved.includes(project.id));
    content = saved.length ? thumbsHtml(saved) : emptyState('bookmark', 'Сохраняй проекты из ленты', '<a class="btn btn-ghost" href="#/feed">В ленту</a>');
  } else if (activeTab === 'follows') {
    const people = online
      ? state.follows.map(item => userByHandle(item)).filter(Boolean).map(user => ({ handle: user.handle, author: user.name, initials: user.initials, color: user.color }))
      : [...new Map(projects().filter(project => state.follows.includes(project.handle)).map(project => [project.handle, project])).values()];
    content = people.length
      ? people.map(project => `<div class="person-row"><button class="author-link" data-action="profile" data-handle="${escapeHtml(project.handle)}">${avatar(project, 'lg')}<span><b>${escapeHtml(project.author)}</b><small>@${escapeHtml(project.handle)}</small></span></button>${followPill(project.handle, 'small')}</div>`).join('')
      : emptyState('users', 'Подпишись на авторов', '<a class="btn btn-ghost" href="#/search">Найти авторов</a>');
  } else if (activeTab === 'applications') {
    const applications = myApplications();
    const orders = myOrders();
    content = applications.length || orders.length
      ? `${applications.map(applicationRowHtml).join('')}${orders.map(orderRowHtml).join('')}`
      : emptyState('gamepad', 'Заявок пока нет', `<button class="btn btn-primary" data-action="application">${icon('send')} Подать заявку</button>`);
  } else if (activeTab === 'reposts') {
    const shared = projects().filter(project => (project.reposters || []).includes(handle) && visibleInFeed(project));
    content = shared.length ? thumbsHtml(shared) : emptyState('repost', mine ? 'Делись чужими проектами' : 'Репостов пока нет', '', mine ? 'Кнопка «Поделиться» → «Репост»: твои подписчики увидят пост в ленте' : '');
  } else if (activeTab === 'reviews') {
    content = reviewsHtml(handle);
  } else if (!mine && blockedList().includes(handle)) {
    content = `<div class="blocked-note">${icon('ban')}<span>Ты заблокировал @${escapeHtml(handle)}: посты и комментарии скрыты, написать тебе нельзя</span><button class="btn btn-ghost btn-sm" data-action="block" data-handle="${escapeHtml(handle)}">Разблокировать</button></div>`;
  } else {
    content = owned.length ? thumbsHtml(owned) : emptyState('sparkle', mine ? 'Покажи первый проект' : 'Проектов пока нет', mine ? `<button class="btn btn-primary" data-action="publish">${icon('plus')} Опубликовать</button>` : '');
  }
  const base = mine ? '#/me' : `#/u/${encodeURIComponent(handle)}`;
  const tabBar = tabs.length ? `<nav class="ptabs" aria-label="Разделы профиля">${tabs.map(([id, iconName, label]) => `<a href="${base}${id ? `/${id}` : ''}" class="${id === activeTab ? 'active' : ''}" aria-label="${label}" title="${label}" ${id === activeTab ? 'aria-current="page"' : ''}>${icon(iconName)}</a>`).join('')}</nav>` : '<div class="ptabs-line"></div>';
  const badges = `${person.official ? trustBadge(person) : ''}${person.demo ? '<span class="tag">демо-аккаунт</span>' : ''}`;
  const footer = mine && online ? `<div class="profile-foot"><button class="text-link" data-action="logout">Выйти из аккаунта</button></div>` : '';
  return `<div class="page narrow profile"><div class="profile-head ${person.look ? 'has-look' : ''}" ${person.look?.accent ? `style="--look:${person.look.accent}"` : ''}>${lookBannerHtml(person.look, 'profile-banner')}${profileAvatarHtml(person, handle)}<h1>${nameHtml(person.name || person.author, person)}${statusHtml(person)}${plusBadge(person, true)}</h1><p class="handle">@${escapeHtml(handle === 'me' ? 'вы' : handle)}${mine && online && me ? sparkPillHtml() : ''}</p>${badges ? `<div class="profile-badges">${badges}</div>` : ''}${person.bio ? `<p class="bio">${escapeHtml(person.bio)}</p>` : ''}<div class="stats">${stats.map(([value, label, action, list, hint]) => action && online ? `<button class="stat-btn" data-action="${action}" data-handle="${escapeHtml(handle)}" ${list ? `data-list="${list}"` : ''} ${hint ? `title="${escapeHtml(hint)}" aria-label="${escapeHtml(`${label}: ${value} · ${hint}`)}"` : ''}><b>${value}</b>${escapeHtml(label)}</button>` : `<span><b>${value}</b>${label}</span>`).join('')}</div><div class="profile-actions ${mine ? '' : 'other'}">${actions}</div></div>${tabBar}<div class="ptab-panel">${content}</div>${footer}</div>`;
}

function openRate(handle) {
  if (needLogin('Чтобы оценивать людей, войди в аккаунт')) return;
  const person = userByHandle(handle);
  if (!person) return;
  const current = remote.myRatings?.[handle];
  const score = current?.score || 0;
  showDialog(`<div class="sheet-body"><div class="rate-head">${avatar(person, 'lg')}<div><h2 id="modal-title">Оценить ${escapeHtml(person.name)}</h2><p class="lead">Насколько можно доверять этому человеку? Оценка видна всем, одна от тебя.</p></div></div><form id="rate-form" class="form" data-handle="${escapeHtml(handle)}"><div class="star-pick" role="radiogroup" aria-label="Оценка">${[5, 4, 3, 2, 1].map(value => `<label><input type="radio" name="score" value="${value}" ${value === score ? 'checked' : ''} required><span aria-label="${value}">★</span></label>`).join('')}</div><textarea name="text" rows="3" maxlength="500" placeholder="Почему такая оценка? Например: помог с билдом, вовремя ответил" aria-label="Отзыв">${escapeHtml(current?.text || '')}</textarea><button class="btn btn-primary btn-block" type="submit">${icon('check')} Сохранить оценку</button>${current ? `<button type="button" class="text-link" data-action="unrate" data-handle="${escapeHtml(handle)}">Убрать мою оценку</button>` : ''}</form></div>`, { kind: 'rate' });
}

/* Plus: how a profile looks */

// A theme is drawn by CSS (`.lt-<id>`); a picture of your own goes on a plain backdrop.
function lookBannerHtml(look, className) {
  if (!look || (!look.banner && !look.bannerImage && !look.accent)) return '';
  const image = uploadUrl(look.bannerImage);
  const theme = image ? 'lt-image' : look.banner ? `lt lt-${escapeHtml(look.banner)}` : 'lt-plain';
  return `<div class="${className} ${theme}" aria-hidden="true">${image ? `<img src="${image}" alt="" loading="lazy">` : ''}</div>`;
}

// A decoration around a big avatar: a halo, an orbit, flames, ears… Drawn by CSS from a few empty tags.
function decoHtml(look) {
  const id = look?.deco;
  return id && lookItem('deco', id) ? `<i class="deco deco-${escapeHtml(id)}" aria-hidden="true"><b></b><b></b><b></b><b></b><b></b></i>` : '';
}

// A name with its effect and status: in the profile, the card and comments.
function nameHtml(text, person) {
  const fx = person?.look?.name && lookItem('name', person.look.name) ? person.look.name : '';
  const safe = escapeHtml(text || '');
  return fx ? `<span class="name-fx fx-${escapeHtml(fx)}" data-text="${safe}">${safe}</span>` : safe;
}

function statusHtml(person) {
  return person?.look?.status ? `<span class="look-status" title="Статус">${escapeHtml(person.look.status)}</span>` : '';
}

let lookDraft = null;
let lookTab = 'theme';

function myOwned() {
  return online && me ? remote?.account?.owned || [] : [];
}

function lookAccess() {
  return { plus: hasPlusNow(), owned: myOwned() };
}

// The draft as other people would see it, worn or not, so the preview shows everything being tried on.
function lookDraftView() {
  const theme = lookItem('banner', lookDraft.banner);
  return { banner: lookDraft.banner, bannerImage: lookDraft.bannerImage, accent: accentColor(lookDraft.accent || theme?.accent || ''), accentKey: lookDraft.accent, motion: lookDraft.motion, deco: lookDraft.deco, name: lookDraft.name, status: lookDraft.status };
}

function lookPreviewHtml() {
  return profileCardHtml({ ...me, look: lookDraftView(), plus: true }, true);
}

// What the draft needs before it can be saved: Plus for Plus items, sparks for items not bought yet.
function lookNeeds() {
  const access = lookAccess();
  const toBuy = ['banner', 'deco', 'name'].map(slot => lookDraft[slot] && lookItem(slot, lookDraft[slot])?.price && !canWear(slot, lookDraft[slot], access) ? sparkItem(itemKey(slot, lookDraft[slot])) : null).filter(Boolean);
  const plusOnly = ['banner', 'deco', 'name'].some(slot => lookDraft[slot] && !lookItem(slot, lookDraft[slot])?.price) || lookDraft.accent || lookDraft.status || lookDraft.bannerImage || lookDraft.motion;
  return { toBuy, cost: toBuy.reduce((sum, item) => sum + item.price, 0), plus: Boolean(plusOnly) && !access.plus };
}

function lockHtml(slot, item) {
  if (item.price) return myOwned().includes(itemKey(slot, item.id)) ? '' : `<i class="lt-lock spark">${icon('sparkle')}${item.price}</i>`;
  return hasPlusNow() ? '' : `<i class="lt-lock">${icon('crown')}</i>`;
}

function lookTabHtml() {
  const on = (value, current) => (value === current ? 'on' : '');
  if (lookTab === 'avatar') {
    const decos = lookDecos.map(item => `<button type="button" class="deco-tile ${on(item.id, lookDraft.deco)}" data-look="deco" data-value="${item.id}"><span class="deco-stage">${avatar(me, 'lg')}${decoHtml({ deco: item.id })}</span><small>${item.title}</small>${lockHtml('deco', item)}</button>`).join('');
    const motion = lookDraft.motion ? (lookDraft.motion.type === 'video' ? 'Видео на аватарке' : 'GIF на аватарке') : 'Обычная аватарка';
    return `<h4 class="look-h">Украшение</h4><div class="deco-grid"><button type="button" class="deco-tile ${on('', lookDraft.deco)}" data-look="deco" data-value=""><span class="deco-stage">${avatar(me, 'lg')}</span><small>Без украшения</small></button>${decos}</div><h4 class="look-h">Живая аватарка</h4><div class="look-motion"><label class="btn btn-ghost btn-sm">${icon('upload')} GIF или видео до 10 с<input type="file" accept="image/gif,video/mp4,video/webm,video/quicktime" hidden data-look-file="motion"></label><small>${motion}</small>${lookDraft.motion ? '<button type="button" class="text-link inline" data-look-clear="motion">Убрать</button>' : ''}</div>`;
  }
  if (lookTab === 'name') {
    const sample = escapeHtml(me?.name || 'Имя');
    const names = lookNames.map(item => `<button type="button" class="fx-tile ${on(item.id, lookDraft.name)}" data-look="name" data-value="${item.id}" style="--look:${accentColor(lookDraft.accent || lookItem('banner', lookDraft.banner)?.accent || 'pink')}"><span class="name-fx fx-${item.id}" data-text="${sample}">${sample}</span><small>${item.title}</small>${lockHtml('name', item)}</button>`).join('');
    const statuses = lookStatuses.map(value => `<button type="button" class="status-dot ${on(value, lookDraft.status)}" data-look="status" data-value="${value}" aria-label="Статус ${value}">${value}</button>`).join('');
    return `<h4 class="look-h">Эффект имени</h4><div class="fx-grid"><button type="button" class="fx-tile ${on('', lookDraft.name)}" data-look="name" data-value=""><span>${sample}</span><small>Обычное</small></button>${names}</div><h4 class="look-h">Статус у имени ${hasPlusNow() ? '' : `<i class="lt-lock inline">${icon('crown')}</i>`}</h4><div class="status-grid"><button type="button" class="status-dot none ${on('', lookDraft.status)}" data-look="status" data-value="" aria-label="Без статуса">${icon('close')}</button>${statuses}</div>`;
  }
  if (lookTab === 'color') {
    const dots = profileAccents.map(([key, color]) => `<button type="button" class="look-dot ${on(key, lookDraft.accent)}" data-look="accent" data-value="${key}" style="--dot:${color}" aria-label="${key}"></button>`).join('');
    return `<h4 class="look-h">Цвет профиля ${hasPlusNow() ? '' : `<i class="lt-lock inline">${icon('crown')}</i>`}</h4><p class="hub-hint">Подсветка аватарки, рамка карточки и эффект имени. Без своего цвета берётся цвет темы.</p><div class="look-accents"><button type="button" class="look-dot none ${on('', lookDraft.accent)}" data-look="accent" data-value="" aria-label="Цвет темы">${icon('close')}</button>${dots}</div>`;
  }
  const groups = themeGroups.map(([group, title]) => {
    const tiles = lookThemes.filter(item => item.group === group).map(item => `<button type="button" class="lt-tile ${on(item.id, lookDraft.bannerImage ? '' : lookDraft.banner)}" data-look="banner" data-value="${item.id}"><span class="look-swatch lt lt-${item.id}"></span><small>${item.title}</small>${lockHtml('banner', item)}</button>`).join('');
    return `<h4 class="look-h">${title}</h4><div class="lt-grid">${tiles}</div>`;
  }).join('');
  return `<div class="lt-grid top"><button type="button" class="lt-tile ${on('', lookDraft.bannerImage ? 'x' : lookDraft.banner)}" data-look="banner" data-value=""><span class="look-swatch lt-plain"></span><small>Без темы</small></button><label class="lt-tile ${lookDraft.bannerImage ? 'on' : ''}"><span class="look-swatch lt-own">${icon('image')}</span><small>Своя картинка</small>${hasPlusNow() ? '' : `<i class="lt-lock">${icon('crown')}</i>`}<input type="file" accept="image/*" hidden data-look-file="banner"></label></div>${groups}`;
}

function lookSaveLabel() {
  const needs = lookNeeds();
  if (needs.plus) return `${icon('crown')} Сохранить с Плюсом`;
  if (needs.cost) return `${icon('sparkle')} Купить за ${needs.cost} ${plural(needs.cost, 'искру', 'искры', 'искр')} и сохранить`;
  return `${icon('check')} Сохранить`;
}

function openLookEditor() {
  if (!me) return;
  const current = me.look || {};
  lookDraft = { banner: current.banner || '', bannerImage: current.bannerImage || '', accent: current.accentKey || '', motion: current.motion || null, deco: current.deco || '', name: current.name || '', status: current.status || '' };
  const tabs = [['theme', 'Тема'], ['avatar', 'Аватарка'], ['name', 'Имя'], ['color', 'Цвет']];
  const draw = () => {
    const sheet = modal.querySelector('.look-sheet');
    if (!sheet) return;
    sheet.querySelector('.look-preview').innerHTML = lookPreviewHtml();
    sheet.querySelectorAll('[data-look-tab]').forEach(button => button.setAttribute('aria-selected', String(button.dataset.lookTab === lookTab)));
    const scroller = sheet.querySelector('.look-pane');
    scroller.innerHTML = lookTabHtml();
    const needs = lookNeeds();
    const save = sheet.querySelector('.look-save');
    save.innerHTML = lookSaveLabel();
    save.disabled = !needs.plus && needs.cost > sparksBalance();
    sheet.querySelector('.look-need').textContent = !needs.plus && needs.cost > sparksBalance() ? `Нужно ${needs.cost} искр, у тебя ${sparksBalance()}. Искры дают за помощь авторам.` : needs.plus ? 'Выбранное — из Плюса: попробуй бесплатно или оформи подписку.' : '';
  };
  const intro = hasPlusNow() ? 'Видно в профиле, в карточке по нажатию на имя и в комментариях.' : 'Темы, украшения и эффекты — в Плюсе. То, что с искрой, можно купить за искры навсегда.';
  showDialog(`<div class="sheet-body look-sheet"><h2 id="modal-title">Оформление профиля</h2><p class="hub-hint">${intro}</p><div class="look-top"><div class="look-preview"></div><div class="look-tabs" role="tablist">${tabs.map(([key, label]) => `<button type="button" role="tab" data-look-tab="${key}">${label}</button>`).join('')}</div></div><div class="look-pane"></div><small class="look-progress" aria-live="polite"></small><small class="look-need" aria-live="polite"></small><button class="btn btn-grad btn-block look-save"></button></div>`, { kind: 'look' });
  const sheet = modal.querySelector('.look-sheet');
  draw();
  sheet.addEventListener('click', event => {
    const tab = event.target.closest('[data-look-tab]');
    const pick = event.target.closest('[data-look]');
    if (tab) { lookTab = tab.dataset.lookTab; haptic('tap'); draw(); return; }
    if (pick) {
      const slot = pick.dataset.look;
      lookDraft[slot] = pick.dataset.value;
      if (slot === 'banner') lookDraft.bannerImage = '';
      haptic('tap');
      draw();
    }
    if (event.target.closest('[data-look-clear="motion"]')) { lookDraft.motion = null; draw(); }
  });
  sheet.addEventListener('change', async event => {
    const input = event.target.closest('[data-look-file]');
    const file = input?.files?.[0];
    if (!file) return;
    const progress = sheet.querySelector('.look-progress');
    const isVideo = file.type.startsWith('video/');
    if (input.dataset.lookFile === 'motion' && !isVideo && file.type !== 'image/gif') { toast('Для живой аватарки нужен GIF или видео'); return; }
    if (isVideo && file.size > MOTION_VIDEO_LIMIT) { toast('Видео для аватарки — до 12 МБ'); return; }
    if (isVideo) {
      const seconds = await videoLength(file);
      if (seconds > 10.5) { toast('Видео для аватарки — до 10 секунд'); return; }
    }
    try {
      progress.textContent = 'Загружаем…';
      // A banner photo is shrunk on the device like every other photo; GIFs and videos go as they are.
      const blob = isVideo || file.type === 'image/gif' ? file : await imageToBlob(file, 1800);
      const url = await uploadBlob(blob, isVideo ? 'video' : 'image', share => { progress.textContent = `Загружаем… ${Math.round(share * 100)}%`; });
      if (input.dataset.lookFile === 'banner') lookDraft.bannerImage = url;
      else lookDraft.motion = { url, type: isVideo ? 'video' : 'image' };
      progress.textContent = '';
      draw();
    } catch (error) {
      progress.textContent = '';
      toast(error.message);
    }
    input.value = '';
  });
  const save = async () => {
    const button = modal.querySelector('.look-save');
    if (button) button.disabled = true;
    try {
      for (const item of lookNeeds().toBuy) applyShopResult(await apiCall('POST', '/api/shop/buy', { item: item.key }));
      const result = await apiCall('POST', '/api/me/look', { banner: lookDraft.banner, bannerImage: lookDraft.bannerImage, accent: lookDraft.accent, motion: lookDraft.motion?.url || '', deco: lookDraft.deco, name: lookDraft.name, status: lookDraft.status });
      updateUser(result.me);
      closeDialog();
      render();
      haptic('success');
      toast('Профиль оформлен');
    } catch (error) {
      if (button) button.disabled = false;
      toast(error.message);
    }
  };
  sheet.querySelector('.look-save').addEventListener('click', () => {
    if (lookNeeds().plus) {
      const draft = { ...lookDraft };
      openPaywall('look', () => { openLookEditor(); lookDraft = draft; modal.querySelector('.look-save')?.click(); });
      return;
    }
    save();
  });
}

function applyShopResult(result) {
  if (!result || !remote?.account) return;
  if (result.me) updateUser(result.me);
  remote.account.sparks = result.sparks;
  remote.account.owned = result.owned;
  if (result.sparkLog) remote.account.sparkLog = result.sparkLog;
}

function videoLength(file) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number(video.duration) || 0); };
    video.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    video.src = url;
  });
}

// A person at a glance, like in Discord: banner, live avatar, the Plus mark, what they do and quick actions.
function profileCardHtml(person, preview = false) {
  const handle = escapeHtml(person.handle || '');
  const rated = Number(person.ratingCount) > 0;
  const chips = [
    rated ? `<span class="pcard-chip">★ ${ratingText(person.ratingAverage)}</span>` : '',
    person.help?.level >= 2 ? `<span class="pcard-chip help">${icon('check')}${escapeHtml(person.help.title)}</span>` : '',
    person.official ? `<span class="pcard-chip">${icon('check')}Официальный</span>` : ''
  ].join('');
  const mine = isMine(person.handle);
  const actions = preview ? '' : `<div class="pcard-actions">${mine ? '' : followPill(person.handle, 'small', true)}${mine || person.official ? '' : `<a class="btn btn-ghost btn-sm" href="#/inbox/${encodeURIComponent(person.handle)}">${icon('inbox')}</a>`}<button class="btn btn-ghost btn-sm" data-action="profile" data-handle="${handle}">Профиль ${icon('chevronRight')}</button></div>`;
  return `<div class="pcard ${person.look ? 'has-look' : ''}" ${person.look?.accent ? `style="--look:${person.look.accent}"` : ''}>${lookBannerHtml(person.look, 'pcard-banner') || '<div class="pcard-banner lt-plain" aria-hidden="true"></div>'}<div class="pcard-body"><span class="pcard-face">${ringAvatar(person, 'pcard-ava', person)}${decoHtml(person.look)}</span><b class="pcard-name">${nameHtml(person.name || '', person)}${statusHtml(person)}${plusBadge(person)}</b><small class="pcard-handle">@${handle}</small>${chips ? `<div class="pcard-chips">${chips}</div>` : ''}${person.bio ? `<p class="pcard-bio">${escapeHtml(person.bio)}</p>` : ''}<div class="pcard-stats"><span><b>${person.projects ?? 0}</b>проектов</span><span><b>${person.followers ?? 0}</b>подписчиков</span><span><b>${person.help?.points ?? 0}</b>помощь</span></div>${actions}</div></div>`;
}

let cardHost = null;

function openProfileCard(handle, point = null) {
  const person = userByHandle(handle);
  if (!person) { location.hash = `#/u/${encodeURIComponent(handle)}`; return; }
  if (!cardHost) {
    cardHost = document.createElement('dialog');
    cardHost.className = 'cmenu-host card-host';
    cardHost.setAttribute('aria-label', 'Карточка профиля');
    cardHost.addEventListener('click', event => {
      if (Date.now() - (cardHost.openedAt || 0) < 300) return;
      if (event.target === cardHost || event.target.closest?.('[data-action], a')) cardHost.close();
    });
    document.body.appendChild(cardHost);
  }
  cardHost.innerHTML = `<div class="pcard-wrap ${finePointer() ? 'desk' : 'dock'}" tabindex="-1" autofocus>${profileCardHtml(person)}</div>`;
  if (!cardHost.open) cardHost.showModal();
  cardHost.openedAt = Date.now();
  const wrap = cardHost.querySelector('.pcard-wrap');
  if (finePointer() && point) {
    const width = wrap.offsetWidth || 320;
    const height = wrap.offsetHeight || 360;
    wrap.style.left = `${Math.round(Math.max(12, Math.min(innerWidth - width - 12, point.x)))}px`;
    wrap.style.top = `${Math.round(point.y + height + 12 <= innerHeight ? point.y : Math.max(12, point.y - height - 36))}px`;
  }
}

// Help: how a person helped other people's projects. It grows from what authors did with their comments.
function openHelpInfo(handle) {
  const person = userByHandle(handle);
  const help = person?.help;
  if (!help) return;
  const mine = isMine(handle);
  const nextLevel = helpLevels[help.level];
  const kinds = Object.entries(help.kinds || {}).sort((a, b) => b[1] - a[1]).map(([kind, value]) => `${commentTagHtml(kind)}<b class="kind-count">${value}</b>`).join('');
  const area = help.area ? `Сильнее всего — ${helpAreas[help.area] === 'баги' ? 'поиск багов' : helpAreas[help.area]}` : '';
  const facts = help.points
    ? `Помог ${help.projects} ${plural(help.projects, 'проекту', 'проектам', 'проектам')} · пригодилось ${help.helped} ${plural(help.helped, 'отзыв', 'отзыва', 'отзывов')}${help.reviews ? ` · оценил ${help.reviews} демо` : ''}`
    : mine ? 'Оставляй отзывы на демо и комментарии к чужим проектам. Когда автор отметит «Помогло» или отдаст отзыв ИИ, уровень вырастет.' : 'Пока без отметок от авторов.';
  const rows = [['Учтено в обновлении', helpPoints.fixed], ['Автор отдал отзыв ИИ', helpPoints.tasked], ['Отметили «Помогло»', helpPoints.accepted], ['Комментарий закрепили', helpPoints.pinned], ['Оценка демо', helpPoints.review], ['♥ от других, до 5 на комментарий', helpPoints.like]];
  showDialog(`<div class="sheet-body help-sheet"><div class="help-hero lv${help.level}"><span class="help-badge lv${help.level}">${icon('check')}</span><b id="modal-title">${escapeHtml(help.title)}</b><small>${mine ? 'Твоя помощь авторам' : `Помощь авторам · ${escapeHtml(person.name)}`}</small><span class="help-score"><b>${help.points}</b> ${plural(help.points, 'очко', 'очка', 'очков')}</span>${nextLevel ? `<span class="help-bar" aria-hidden="true"><i style="width:${Math.round(help.progress * 100)}%"></i></span><small class="help-next">До «${escapeHtml(nextLevel.name)}» — ${help.next - help.points}</small>` : ''}</div>${kinds ? `<div class="help-kinds">${kinds}</div>` : ''}<p class="help-facts">${facts}${area ? `<br>${area}` : ''}</p><h3 class="sheet-h">Как растёт</h3><p class="fine">Отдельно от рейтинга: рейтинг — доверие людей, а помощь — насколько комментарии пригодились чужим проектам. Очки дают действия автора, а не число сообщений.</p><ul class="help-points">${rows.map(([label, value]) => `<li><span>${label}</span><b>+${value}</b></li>`).join('')}</ul><div class="help-ladder">${helpLevels.map((level, index) => `<span class="${help.level === index + 1 ? 'on' : ''}"><b>${escapeHtml(level.name)}</b><small>${level.from}+</small></span>`).join('')}</div></div>`, { kind: 'help-info' });
}

// Who follows a person and whom they follow, in one sheet with two tabs.
async function openPeople(handle, list = 'followers') {
  const person = userByHandle(handle);
  if (!person) return;
  const draw = (current, handles) => {
    const tabs = [['followers', 'Подписчики', person.followers ?? 0], ['following', 'Подписки', person.following ?? 0]];
    const rows = handles === null
      ? '<div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div>'
      : handles.length
        ? handles.map(item => userByHandle(item)).filter(Boolean).map(user => `<div class="person-row"><button class="author-link" data-action="profile" data-handle="${escapeHtml(user.handle)}">${ringAvatar(user, 'lg', user)}<span><b>${escapeHtml(user.name)}${plusBadge(user)}</b><small>@${escapeHtml(user.handle)}</small></span></button>${isMine(user.handle) ? '' : followPill(user.handle, 'small')}</div>`).join('')
        : `<p class="muted-line">${current === 'followers' ? 'Подписчиков пока нет' : 'Пока ни на кого не подписан'}</p>`;
    showDialog(`<div class="sheet-body people-sheet"><h2 id="modal-title">${escapeHtml(person.name)}</h2><div class="seg" role="tablist">${tabs.map(([key, label, count]) => `<button role="tab" aria-selected="${key === current}" class="${key === current ? 'on' : ''}" data-action="people" data-handle="${escapeHtml(handle)}" data-list="${key}">${label} · ${count}</button>`).join('')}</div><div class="people-list">${rows}</div></div>`, { kind: 'people', id: handle });
  };
  draw(list, null);
  try {
    const result = await apiCall('GET', `/api/users/${encodeURIComponent(handle)}/people?list=${list === 'following' ? 'following' : 'followers'}`);
    if (dialogContext?.kind === 'people' && dialogContext.id === handle) draw(list, result.people || []);
  } catch (error) {
    toast(error.message);
  }
}

function openTrustInfo(handle) {
  const person = userByHandle(handle);
  if (!person) return;
  const level = trustLevels[person.trust] || trustLevels.new;
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Доверие и уровень</h2><div class="trust-explain"><div class="trust-big trust-${escapeHtml(person.trust)}">${person.ratingCount ? `<b>${String(person.ratingAverage).replace('.', ',')}</b>${stars(person.ratingAverage)}` : '<b>—</b>'}<span>${level.label}</span></div><p class="lead">${escapeHtml(level.hint)}.</p></div><ul class="explain-list"><li><b>Рейтинг</b> — средняя оценка от других людей, от 1 до 5. Одна оценка от каждого, себя оценить нельзя.</li><li><b>Статус</b> учитывает число отзывов: одна случайная оценка мало что меняет.</li><li><b>Уровень</b> растёт за проекты, поддержки, подписчиков, комментарии и отзывы. Сейчас ${person.xp ?? 0} XP, уровень ${person.level || 1}. Шкала вокруг аватарки — спидометр оценки: чем выше средняя оценка, тем больше сегментов горит, а под аватаркой стоит сама оценка. Цвет шкалы — уровень. С 5-го уровня шкала светится, с 14-го по ней бежит искра.</li></ul>${levelLegendHtml(person.level || 1)}${!isMine(handle) && !person.official ? `<button class="btn btn-primary btn-block" data-action="rate" data-handle="${escapeHtml(handle)}">★ Оценить</button>` : ''}</div>`);
}

function avatarEditInner() {
  const preview = avatarDraft ? avatarDraft.preview || '' : uploadUrl(me?.avatar);
  return `<span class="avatar xl ${preview ? 'photo' : ''}" style="--avatar:${me?.color || '#e5e1d8'}">${preview ? `<img src="${preview}" alt="">` : escapeHtml(me?.initials || 'Я')}</span><div><label class="btn btn-ghost btn-sm">${icon('image')} ${preview ? 'Другое фото' : 'Загрузить фото'}<input type="file" name="avatar-file" accept="image/*" hidden></label>${preview ? `<button type="button" class="text-link" data-action="remove-avatar">Убрать фото</button>` : ''}<p class="fine">Настоящее фото помогает людям доверять тебе.</p></div>`;
}

// How the account signs in: its confirmed e-mail and the connected Google / Yandex / GitHub.
function accountHtml() {
  const account = remote?.account;
  if (!online || !account) return '';
  const providers = remote?.config?.providers || [];
  let mail = '';
  if (authFlow?.purpose === 'link') mail = authCodeHtml().replace('id="auth-code-form"', 'id="link-code-form"');
  else if (account.email) mail = `<div class="account-row">${icon('send')}<span><b>${escapeHtml(account.email)}</b><small>Почта подтверждена, по ней можно войти</small></span>${icon('check')}</div>`;
  else if (emailSignIn()) mail = `<form id="link-email-form" class="form"><p class="fine">Привяжи почту: по ней можно войти без пароля и восстановить доступ.</p><div class="inline-field"><input class="field" name="email" type="email" maxlength="254" placeholder="Почта" aria-label="Почта" autocomplete="email" autocapitalize="none" spellcheck="false" required><button class="btn btn-ghost" type="submit">Код</button></div><p class="form-error" role="alert"></p></form>`;
  const linked = providers.map(provider => account.providers.includes(provider.id)
    ? `<span class="social-btn linked ${escapeHtml(provider.id)}">${brandMarks[provider.id] || ''}<span>${escapeHtml(provider.label)} подключён</span>${icon('check')}</span>`
    : `<a class="social-btn ${escapeHtml(provider.id)}" href="/api/auth/oauth/${encodeURIComponent(provider.id)}/start">${brandMarks[provider.id] || ''}<span>Подключить ${escapeHtml(provider.label)}</span></a>`).join('');
  // A password: set one after signing up through a provider, change it, or replace a forgotten one right
  // after coming in by a mailed code.
  const free = !account.hasPassword || account.passwordReset;
  const password = `<form id="password-form" class="form password-form"><h3>${account.hasPassword ? 'Пароль' : 'Задать пароль'}</h3><p class="fine">${account.hasPassword ? (account.passwordReset ? 'Ты вошёл по коду — можно задать новый пароль без старого.' : 'Забыл пароль? Выйди и войди по коду из письма — тогда старый не понадобится.') : 'Чтобы входить и по нику с паролем.'}</p>${free ? '' : '<input class="field" name="current" type="password" maxlength="200" placeholder="Старый пароль" aria-label="Старый пароль" autocomplete="current-password" required>'}<div class="inline-field"><input class="field" name="password" type="password" minlength="6" maxlength="200" placeholder="${account.hasPassword ? 'Новый пароль' : 'Пароль'}" aria-label="Новый пароль" autocomplete="new-password" required><button class="btn btn-ghost" type="submit">Сохранить</button></div><p class="form-error" role="alert"></p></form>`;
  return `<section class="account-block">${mail}${linked ? `<div class="auth-social">${linked}</div>` : ''}${password}</section>`;
}

function openEditProfile() {
  if (!me) return;
  avatarDraft = null;
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Профиль</h2><form id="profile-form" class="form"><div class="avatar-edit">${avatarEditInner()}</div><input name="name" maxlength="40" value="${escapeHtml(me.name)}" placeholder="Имя" aria-label="Имя" required><textarea name="bio" rows="3" maxlength="300" placeholder="О себе: чем занимаешься, что делаешь" aria-label="О себе">${escapeHtml(me.bio || '')}</textarea><button class="btn btn-primary btn-block" type="submit">${icon('check')} Сохранить</button></form><button class="set-row" data-action="account-sheet"><span class="row-mark">${icon('send')}</span><span><b>Вход и почта</b><small>Почта, Google, Apple, Яндекс ID, GitHub</small></span>${icon('chevronRight')}</button></div>`);
  clearInterval(authResendTimer);
  if (authFlow?.purpose === 'link') authResendTimer = setInterval(tickAuthResend, 1000);
}

/* Steam */

// Steam keeps 30% and pays the rest for the game; the publisher's 2% comes out of that payout first.
function calcValues() {
  const copies = calculator.copies;
  const gross = calculator.price * copies;
  const steam = gross * 0.3;
  const payout = gross - steam;
  const publisher = payout * PUBLISHER_FEE;
  return { copies, gross, steam, payout, publisher, author: payout - publisher };
}

const feePercent = `${Math.round(PUBLISHER_FEE * 100)}%`;

function slider(name, label, value, min, max, step, current, out = `<b data-calc="${name}-out">${value}</b>`) {
  return `<div class="slider"><span>${label}${out}</span><input type="range" name="calc-${name}" min="${min}" max="${max}" step="${step}" value="${current}" aria-label="${label}" style="--fill:${((current - min) / (max - min)) * 100}%"></div>`;
}

// The slider's step nearest to a typed count, so the handle follows the number.
function copiesStep(copies) {
  let best = 0;
  copySteps.forEach((step, index) => { if (Math.abs(Math.log(step) - Math.log(copies)) < Math.abs(Math.log(copySteps[best]) - Math.log(copies))) best = index; });
  return best;
}

function copiesField(copies) {
  return `<input class="calc-num" data-calc="copies-out" name="calc-copies-num" type="text" inputmode="numeric" autocomplete="off" maxlength="11" value="${number.format(copies)}" aria-label="Продажи, копий — можно ввести своё число">`;
}

function calculatorHtml() {
  const values = calcValues();
  const publisherShare = 70 * PUBLISHER_FEE;
  return `<section class="block calc"><h2 class="block-title">Сколько получит автор</h2><div class="calc-result"><strong data-calc="author">${money(values.author)}</strong><small>из <span data-calc="gross">${money(values.gross)}</span> продаж</small></div><div class="split-bar" aria-hidden="true"><i class="seg-steam" style="flex-grow:30"></i><i class="seg-pub" style="flex-grow:${publisherShare}"></i><i class="seg-author" style="flex-grow:${70 - publisherShare}"></i></div><div class="split-legend"><span><i class="dot seg-steam"></i>Steam 30%</span><span><i class="dot seg-pub"></i>Издатель ${feePercent} · <b data-calc="publisher">${money(values.publisher)}</b></span><span><i class="dot seg-author"></i>Автор 98%</span></div>${slider('price', 'Цена', `$${calculator.price}`, 1, 60, 1, calculator.price)}${slider('copies', 'Продажи', '', 0, copySteps.length - 1, 1, copiesStep(values.copies), copiesField(values.copies))}<p class="fine">${feePercent} берутся с выплаты Steam первыми. Банковские комиссии, конвертация и налоги — после, с твоей части.</p></section>`;
}

function updateCalculator() {
  const values = calcValues();
  const text = { author: money(values.author), gross: money(values.gross), publisher: money(values.publisher), 'price-out': `$${calculator.price}` };
  for (const [key, value] of Object.entries(text)) {
    const element = document.querySelector(`[data-calc="${key}"]`);
    if (element) element.textContent = value;
  }
  // The typed number stays as typed while its field is in use; the slider rewrites it.
  const field = document.querySelector('[data-calc="copies-out"]');
  if (field && field !== document.activeElement) field.value = number.format(values.copies);
}

// Advantages in accent: the 2% fee is the headline, the rest backs it up.
function perksHtml() {
  return `<section class="perks" aria-label="Почему с нами">${publisherPerks.map(perk => `<div class="perk">${icon(perk.icon)}<b>${perk.title}</b><small>${perk.text}</small></div>`).join('')}</section>`;
}

function readinessPercent() {
  return Math.round(readinessItems.filter(item => state.readiness.includes(item.id)).length / readinessItems.length * 100);
}

function readinessHtml() {
  const pct = readinessPercent();
  return `<section class="block readiness"><h2 class="block-title">Готовность к Steam</h2><div class="readiness-wrap"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="50"/><circle class="ring-fg" cx="60" cy="60" r="50" pathLength="100" style="stroke-dasharray:${pct} 100;opacity:${pct ? 1 : 0}"/></svg><strong data-ready-pct>${pct}%</strong></div><div class="ready-grid">${readinessItems.map(item => {
    const on = state.readiness.includes(item.id);
    return `<button class="ready-item ${on ? 'on' : ''}" data-action="ready" data-id="${item.id}" aria-pressed="${on}">${icon(item.icon)}<span>${item.title}</span><i class="ready-check">${icon('check')}</i></button>`;
  }).join('')}</div></div><button class="btn btn-primary btn-block ready-cta ${pct === 100 ? 'show' : ''}" data-action="application">${icon('send')} Всё готово — подать заявку</button></section>`;
}

function stepsHtml() {
  const index = Math.max(0, steamSteps.findIndex(step => step.id === openStep));
  return `<div class="steps" style="--p:${index / (steamSteps.length - 1)}">${steamSteps.map((step, position) => `<button class="step ${position <= index ? 'done' : ''} ${position === index ? 'on' : ''}" data-action="step" data-id="${step.id}" aria-pressed="${position === index}"><span class="step-icon">${icon(step.icon)}</span><b>${step.title}</b></button>`).join('')}</div><p class="step-detail" data-step-detail>${steamSteps[index].text}</p>`;
}

function allTopics() {
  return online ? remote.topics : [...state.topics, ...initialTopics];
}

function topicReplies(topic) {
  if (online) return topic.replies;
  return [...topic.replies.map(text => ({ name: topic.author === 'Вы' ? 'Вы' : 'dotop', text })), ...(state.replies[topic.id] || [])];
}

function myApplications() {
  return online ? remote?.applications || [] : state.applications;
}

function steamLinkHtml(className = 'btn btn-glass', label = `${studio.name} в Steam`) {
  const url = safeUrl(studio.steamUrl);
  return url ? `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon('external')} ${escapeHtml(label)}</a>` : '';
}

function studioCardHtml() {
  const official = online ? userByHandle('dotop') || userByHandle('prostim') : null;
  return `<section class="block studio-card"><div class="studio-head"><span class="studio-mark">${logoMark}</span><div><h2>${escapeHtml(studio.name)}</h2><p>${escapeHtml(studio.tagline)} · ${escapeHtml(studio.country)}</p></div></div><div class="studio-facts"><span class="accent-fact">${icon('percent')} ${feePercent} с выплаты Steam</span><span>${icon('check')} Работаем по договору</span><span>${icon('coins')} Счёт и выплаты в Молдове</span><span>${icon('users')} Отвечаем в чате</span></div>${studio.team.length ? `<div class="studio-people">${studio.team.map(person => `<span>${avatar(person)}<b>${escapeHtml(person.name)}</b><small>${escapeHtml(person.role)}</small></span>`).join('')}</div>` : ''}<div class="hero-actions">${steamLinkHtml('btn btn-ghost')}<a class="btn btn-ghost" href="#/steam/studio">${icon('users')} Кто мы</a>${official ? `<a class="btn btn-ghost" href="#/inbox/prostim">${icon('inbox')} Написать</a>` : ''}</div></section>`;
}

/* The publisher's side for the author: where each application stands, what the publisher asked to change
   (ticked off or handed to the AI in the game's folder), and the services ordered from the Steam page. */
function myOrders() {
  return online ? remote?.orders || [] : [];
}

function offerList() {
  return remote?.config?.offers || offersWith();
}

const applicationIcon = state => applicationStates.find(([id]) => id === state)?.[2] || 'send';

function applicationRowHtml(application, index) {
  const state = applicationState(application);
  const open = (application.requests || []).filter(item => !item.done).length;
  const share = Math.max(0, applicationStep(state)) / (applicationPath.length - 1);
  return `<button class="app-row app-state-${state}" data-action="application-open" data-index="${index}"><span class="doc-icon small">${icon(applicationIcon(state))}</span><span><b>${escapeHtml(application.title)}</b><small>${escapeHtml(applicationLabel(state))}${application.stage ? ` · ${escapeHtml(application.stage)}` : ''}${open ? ` · правок: ${open}` : ''}${application.priority ? ' · приоритет Плюса' : ''}</small>${state === 'declined' ? '' : `<i class="app-progress" style="--p:${share}" aria-hidden="true"></i>`}</span>${icon('chevronRight')}</button>`;
}

function orderRowHtml(order) {
  const offer = offerList().find(item => item.id === order.offer) || offersWith({}).find(item => item.id === order.offer);
  const pay = order.state === 'quoted' && order.price ? `<button class="btn btn-primary btn-sm" data-action="order-pay" data-id="${escapeHtml(order.id)}">Оплатить ${usd(order.price)}</button>` : '';
  const cancel = ['new', 'quoted'].includes(order.state) ? `<button class="icon-btn" data-action="order-cancel" data-id="${escapeHtml(order.id)}" aria-label="Отменить заказ" title="Отменить заказ">${icon('close')}</button>` : '';
  return `<div class="app-row order-row order-${escapeHtml(order.state)}"><span class="doc-icon small">${icon(offer?.icon || 'briefcase')}</span><span><b>${escapeHtml(order.title)}</b><small>${escapeHtml(order.label)}${order.price ? ` · ${usd(order.price)}` : ''}${order.test ? ' · тест' : ''} · ${timeAgo(order.createdAt)}</small></span>${pay}${cancel}</div>`;
}

function publisherMineHtml() {
  const applications = myApplications();
  const orders = myOrders().filter(orderOpen);
  if (!applications.length && !orders.length) return '';
  return `<section class="block my-apps"><h2 class="block-title">Мои заявки и заказы</h2>${applications.slice(0, 4).map(applicationRowHtml).join('')}${orders.slice(0, 6).map(orderRowHtml).join('')}</section>`;
}

// Each service has a colour of its own, so the cards read apart at a glance.
const offerPrice = offer => (offer.price ? `от ${usd(offer.price)}` : 'по запросу');

function offerCardHtml(offer, big = false) {
  return `<article class="offer ${big ? 'big' : ''}"><span class="offer-ico">${icon(offer.icon)}</span><b>${escapeHtml(offer.title)}</b><p>${escapeHtml(offer.text)}</p><span class="offer-foot"><em>${offerPrice(offer)}</em>${offer.days ? `<small>${icon('clock')}${escapeHtml(offer.days)}</small>` : ''}</span><button class="btn btn-sm offer-order" data-action="offer-order" data-id="${escapeHtml(offer.id)}">${icon('send')} Заказать</button></article>`;
}

// On the Steam overview: the services in one row that scrolls sideways, high on the page.
function offersRailHtml() {
  const offers = offerList();
  if (!offers.length) return '';
  return `<section class="block offers-rail"><h2 class="block-title desk-title">Услуги издателя<a class="text-link inline" href="#/steam/services">Все ${offers.length} ${icon('chevronRight')}</a></h2><p class="block-lead">Без договора и издания: закажи — цену и сроки назовём в чате.</p><div class="offer-row">${offers.map(offer => offerCardHtml(offer)).join('')}</div></section>`;
}

// «Steam → Услуги»: how ordering works, every service, and my orders.
function servicesPageHtml() {
  const offers = offerList();
  const steps = [['send', 'Заказ', 'Выбери услугу и проект, напиши пару слов'], ['comment', 'Цена и сроки', 'Издатель посмотрит проект и ответит в чате'], ['coins', 'Оплата и работа', 'Платишь, когда согласен; статус — в «Мои заказы»']];
  const orders = myOrders();
  return `<section class="services-hero"><span class="services-kicker">${icon('briefcase')} ${escapeHtml(studio.name)} · услуги</span><h1>Помощь с игрой — отдельно от издания</h1><p>Страница Steam, трейлер, локализация, тесты и продвижение. Без договора и доли с продаж: платишь только за то, что заказал.</p></section><ol class="services-steps">${steps.map(([name, title, text], index) => `<li><i>${index + 1}</i>${icon(name)}<span><b>${escapeHtml(title)}</b><small>${escapeHtml(text)}</small></span></li>`).join('')}</ol>${orders.length ? `<section class="block my-apps"><h2 class="block-title">Мои заказы</h2>${orders.slice(0, 8).map(orderRowHtml).join('')}</section>` : ''}<div class="offer-grid">${offers.map(offer => offerCardHtml(offer, true)).join('')}</div><p class="fine services-fine">Цены — ориентир «от»: точную цену и сроки издатель называет в чате, после того как посмотрит проект. Хочешь выпустить игру целиком — это <a class="text-link inline" href="#/steam">издание за ${Math.round(PUBLISHER_FEE * 100)}% с выплаты Steam</a>.</p>`;
}

function applicationPathHtml(state) {
  if (state === 'declined') return `<p class="app-declined">${icon('close')} ${escapeHtml(applicationLabel(state))} — ответ издателя в истории ниже и в чате</p>`;
  const step = applicationStep(state);
  return `<ol class="app-path" style="--p:${step / (applicationPath.length - 1)}">${applicationPath.map((id, at) => `<li class="${at < step ? 'done' : at === step ? 'on' : ''}"><i>${icon(at < step ? 'check' : applicationIcon(id === 'review' && state === 'changes' ? 'changes' : id))}</i><span>${escapeHtml(id === 'review' && state === 'changes' ? applicationLabel('changes') : applicationLabel(id))}</span></li>`).join('')}</ol>`;
}

function openApplicationSheet(index) {
  const application = myApplications()[index];
  if (!application) return;
  const state = applicationState(application);
  const project = application.projectId ? projects().find(item => item.id === application.projectId) : null;
  const requests = application.requests || [];
  const reqs = requests.length ? `<section class="app-reqs"><h3>Что поправить</h3>${requests.map(request => `<div class="app-req ${request.done ? 'done' : ''}"><button class="req-check" data-action="request-done" data-app="${escapeHtml(application.id)}" data-id="${escapeHtml(request.id)}" data-done="${request.done ? '0' : '1'}" aria-pressed="${request.done}" aria-label="${request.done ? 'Не готово' : 'Готово'}">${icon('check')}</button><span>${escapeHtml(request.text)}</span>${request.done ? '' : `<button class="btn btn-ghost btn-xs" data-action="request-task" data-app="${escapeHtml(application.id)}" data-id="${escapeHtml(request.id)}" ${project?.workspaceId ? '' : 'title="Сначала свяжи пост с папкой в ИИ-мире"'}>${icon('sparkle')} ${request.taskId ? 'Ещё задачу ИИ' : 'В задачу ИИ'}</button>`}</div>`).join('')}${state === 'changes' ? `<button class="btn btn-primary btn-block" data-action="application-resubmit" data-id="${escapeHtml(application.id)}">${icon('send')} Готово — отправить на проверку</button>` : ''}</section>` : '';
  const history = (application.history || []).slice().reverse().map(entry => `<li><b>${escapeHtml(applicationLabel(entry.state))}</b><small>${entry.by === 'publisher' ? 'издатель' : 'ты'} · ${timeAgo(entry.at)}</small>${entry.note ? `<p translate="no">${escapeHtml(entry.note)}</p>` : ''}</li>`).join('');
  showDialog(`<div class="sheet-body app-sheet"><span class="hero-icon steam">${icon('gamepad')}</span><h2 id="modal-title">${escapeHtml(application.title)}</h2><p class="fine">${escapeHtml(application.stage || '')}${application.createdAt ? ` · ${timeAgo(application.createdAt)}` : ''}${application.priority ? ' · приоритет Плюса' : ''}</p>${applicationPathHtml(state)}${reqs}${history ? `<h3 class="app-h">История</h3><ol class="app-history">${history}</ol>` : ''}<div class="sheet-actions"><a class="btn btn-ghost" href="#/inbox/dotop" data-action="close-modal">${icon('comment')} Чат с издателем</a><button class="btn btn-ghost" data-action="download-application" data-index="${index}">${icon('download')} Скачать</button></div></div>`, { kind: 'application', id: application.id || String(index) });
}

async function applicationCall(path, body, okText = '') {
  try {
    const { application } = await apiCall('POST', path, body);
    const list = remote.applications || [];
    const at = list.findIndex(item => item.id === application.id);
    if (at >= 0) list[at] = application;
    if (okText) toast(okText);
    if (modal.open && at >= 0) openApplicationSheet(at);
    else render();
  } catch (error) {
    toast(error.message);
  }
}

async function requestToAi(applicationId, requestId, button) {
  if (button) button.disabled = true;
  try {
    const { workspaceId, application } = await apiCall('POST', `/api/applications/${encodeURIComponent(applicationId)}/requests/${encodeURIComponent(requestId)}/task`, {});
    const list = remote.applications || [];
    const at = list.findIndex(item => item.id === application.id);
    if (at >= 0) list[at] = application;
    closeAnimated();
    toast('Задача ушла в ИИ-мир — открываю папку проекта');
    ai.chat = { ...(ai.chat || {}), [workspaceId]: '' };
    await loadWorkspace(workspaceId, { force: true }).catch(() => {});
    go(`#/ai/w/${workspaceId}`);
  } catch (error) {
    if (button) button.disabled = false;
    if (/свяжи/.test(error.message)) toast(error.message);
    else toast(error.message);
  }
}

function openOrderSheet(offerId) {
  if (needLogin('Чтобы заказать услугу, войди в аккаунт')) return;
  const offer = offerList().find(item => item.id === offerId);
  if (!offer) return;
  const own = projects().filter(project => isMine(project.handle));
  const pick = own.length ? `<p class="field-label">Для какого проекта</p>${chipRadio('projectId', [...own.slice(0, 8).map(project => [project.id, escapeHtml(project.title), project.category === 'games' ? 'gamepad' : 'grid']), ['', 'Без проекта', 'minus']], own[0].id)}` : '';
  showDialog(`<div class="sheet-body order-sheet"><span class="hero-icon steam">${icon(offer.icon)}</span><h2 id="modal-title">${escapeHtml(offer.title)}</h2><p class="lead">${escapeHtml(offer.text)}</p><p class="order-price"><b>${offer.price ? `от ${usd(offer.price)}` : 'Цена по запросу'}</b>${offer.days ? ` · ${escapeHtml(offer.days)}` : ''}</p><form id="order-form" class="form" data-offer="${escapeHtml(offer.id)}">${pick}<textarea name="note" rows="3" maxlength="2000" placeholder="Что нужно: сроки, языки, ссылки на материалы" aria-label="Что нужно"></textarea><button class="btn btn-primary btn-block" type="submit">${icon('send')} Заказать</button></form><p class="fine">Платить сейчас не нужно: издатель посмотрит проект, назовёт цену и сроки в чате, и тогда здесь появится «Оплатить».</p></div>`, { kind: 'order', id: offer.id });
}

async function submitOrder(form, data, submit) {
  if (submit) submit.disabled = true;
  try {
    const { order } = await apiCall('POST', '/api/orders', { offer: form.dataset.offer, projectId: String(data.get('projectId') || ''), note: String(data.get('note') || '').trim() });
    remote.orders = [order, ...(remote.orders || [])];
    closeAnimated();
    toast('Заказ у издателя — цену и сроки напишем в чат');
    render();
  } catch (error) {
    if (submit) submit.disabled = false;
    formError(form, error.message);
  }
}

async function payOrder(id, anchor) {
  try {
    await buy(anchor, `/api/orders/${encodeURIComponent(id)}/pay`);
  } catch (error) {
    toast(error.message);
  }
}

async function cancelOrder(id) {
  if (!askConfirm('Отменить заказ?')) return;
  try {
    const { order } = await apiCall('POST', `/api/orders/${encodeURIComponent(id)}/cancel`, {});
    remote.orders = (remote.orders || []).map(item => (item.id === order.id ? order : item));
    toast('Заказ отменён');
    render();
  } catch (error) {
    toast(error.message);
  }
}

/* «Админка → Издатель»: applications to answer, orders to price, the catalog of services. */
function adminPublisherHtml(data) {
  const desk = data.publisher || { applications: [], orders: [], offers: [] };
  const filter = adminState.deskFilter || 'open';
  const waiting = item => ['sent', 'review'].includes(item.state);
  const open = item => !['released', 'declined'].includes(item.state);
  const filters = [['open', 'Открытые', desk.applications.filter(open).length], ['waiting', 'Ждут ответа', desk.applications.filter(waiting).length], ['all', 'Все', desk.applications.length]];
  const apps = desk.applications.filter(item => (filter === 'all' ? true : filter === 'waiting' ? waiting(item) : open(item)));
  const stateOptions = current => applicationStates.map(([id, label]) => `<option value="${id}" ${id === current ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const appCards = apps.map(item => {
    const project = item.projectId ? projects().find(entry => entry.id === item.projectId) : null;
    const readiness = project ? projectReadiness(project) : null;
    const facts = [item.author.handle ? `@${escapeHtml(item.author.handle)}${item.author.plus ? ' · Плюс' : ''}` : '', escapeHtml(item.stage || ''), timeAgo(item.createdAt)].filter(Boolean).join(' · ');
    const links = [item.url ? `<a href="${escapeHtml(safeUrl(item.url) || '#')}" target="_blank" rel="noopener noreferrer">${icon('external')} Демо или трейлер</a>` : '', project ? `<a href="#/project/${escapeHtml(project.id)}">${icon('grid')} Пост · готовность ${readiness.percent}% · следят ${project.watchers || 0}</a>` : '', item.author.handle ? `<a href="#/inbox/${escapeHtml(item.author.handle)}">${icon('comment')} Написать</a>` : ''].filter(Boolean).join('');
    const asks = (item.requests || []).map(request => `<li class="${request.done ? 'done' : ''}">${icon(request.done ? 'check' : 'pen')}<span>${escapeHtml(request.text)}</span>${request.taskId ? `<small>${icon('sparkle')} у ИИ</small>` : ''}</li>`).join('');
    const last = (item.history || []).slice(-3).reverse().map(entry => `<li><b>${escapeHtml(applicationLabel(entry.state))}</b> <small>${entry.by === 'publisher' ? 'издатель' : 'автор'} · ${timeAgo(entry.at)}</small>${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}</li>`).join('');
    const kind = waiting(item) ? 'wait' : item.state === 'declined' ? 'off' : 'ok';
    return `<section class="adm-card desk-app"><div class="adm-card-head"><h2>${escapeHtml(item.title)}</h2>${adminChip(kind, applicationLabel(item.state))}</div><p class="desk-facts">${facts}</p>${links ? `<p class="desk-links">${links}</p>` : ''}<p class="desk-text" translate="no">${escapeHtml(item.description || '')}</p><p class="desk-facts">${icon('send')} <span translate="no">${escapeHtml(item.contact || '')}</span></p>${asks ? `<ul class="desk-asks">${asks}</ul>` : ''}${last ? `<ol class="desk-history">${last}</ol>` : ''}<form class="adm-form desk-form" data-admin-app="${escapeHtml(item.id)}"><label><span>Статус</span><select class="field" name="state">${stateOptions(item.state)}</select></label><label><span>Ответ автору · придёт в чат</span><textarea class="field" name="note" rows="2" maxlength="2000"></textarea></label><label><span>Что поправить · по одной правке в строке</span><textarea class="field" name="requests" rows="2" maxlength="4000" placeholder="Капсула 616×353 без текста по краям"></textarea></label><label><span>Заметка для себя · автор не видит</span><textarea class="field" name="notes" rows="2" maxlength="4000">${escapeHtml(item.notes || '')}</textarea></label><button class="btn btn-primary btn-sm" type="submit">Сохранить</button></form></section>`;
  }).join('');
  const orderStatesList = [['new', 'Новый'], ['quoted', 'Назначить цену'], ['paid', 'Оплачен'], ['working', 'В работе'], ['done', 'Готово'], ['declined', 'Отклонить']];
  const orders = desk.orders.filter(order => filter === 'all' || orderOpen(order));
  const orderCards = orders.map(order => {
    const kind = ['new', 'paid'].includes(order.state) ? 'wait' : ['declined', 'canceled'].includes(order.state) ? 'off' : 'ok';
    return `<section class="adm-card desk-order"><div class="adm-card-head"><h2>${escapeHtml(order.title)}</h2>${adminChip(kind, `${order.label}${order.price ? ` · ${usd(order.price)}` : ''}${order.test ? ' · тест' : ''}`)}</div><p class="desk-facts">@${escapeHtml(order.author.handle)}${order.projectTitle ? ` · «${escapeHtml(order.projectTitle)}»` : ''} · ${timeAgo(order.createdAt)}</p>${order.note ? `<p class="desk-text" translate="no">${escapeHtml(order.note)}</p>` : ''}${['canceled'].includes(order.state) ? '' : `<form class="adm-form desk-form" data-admin-order="${escapeHtml(order.id)}"><div class="adm-grid"><label><span>Статус</span><select class="field" name="state">${orderStatesList.map(([id, label]) => `<option value="${id}" ${id === order.state ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select></label><label><span>Цена, $</span><input class="field" name="price" type="number" min="1" step="any" value="${order.price ?? ''}"></label></div><label><span>Сообщение автору · сроки, что нужно от него</span><textarea class="field" name="note" rows="2" maxlength="2000"></textarea></label><button class="btn btn-primary btn-sm" type="submit">Сохранить</button></form>`}</section>`;
  }).join('');
  const offers = desk.offers.map(offer => `<form class="desk-offer" data-admin-offer="${escapeHtml(offer.id)}">${icon(offer.icon)}<b>${escapeHtml(offer.title)}</b><label class="desk-price"><span>от $</span><input class="field" name="price" type="number" min="1" step="any" value="${offer.price ?? ''}" placeholder="по запросу" aria-label="Цена от, $"></label><label class="desk-on"><input type="checkbox" name="on" ${offer.on ? 'checked' : ''}><span>в каталоге</span></label><button class="btn btn-ghost btn-sm" type="submit">Сохранить</button></form>`).join('');
  return `<div class="seg desk-filter" role="tablist">${filters.map(([id, label, count]) => `<button role="tab" class="${id === filter ? 'on' : ''}" aria-selected="${id === filter}" data-action="admin-desk-filter" data-id="${id}">${escapeHtml(label)} <small>${count}</small></button>`).join('')}</div><h2 class="desk-h">${icon('gamepad')} Заявки в Steam</h2>${appCards || '<p class="fine">Здесь пусто.</p>'}<h2 class="desk-h">${icon('briefcase')} Заказы услуг</h2>${orderCards || '<p class="fine">Открытых заказов нет.</p>'}<h2 class="desk-h">${icon('tag')} Каталог услуг</h2><section class="adm-card">${offers}<p class="fine">Цена в каталоге — «от»; точную цену каждого заказа назначаешь в нём самом. Пусто — «по запросу».</p></section>`;
}

// An update of the post as a Steam news post (Steamworks → «События и объявления»): a heading, the text with
// list lines as a list, the version and a link back to the post.
function steamNewsText(update, project) {
  const source = update.blocks?.length ? updateTextFromBlocks(update.blocks, 3000) : update.text;
  const lines = String(source || '').split('\n').map(line => line.trim()).filter(Boolean);
  const list = lines.filter(line => /^[-•—*]\s+/.test(line));
  const text = lines.filter(line => !/^[-•—*]\s+/.test(line));
  const origin = globalThis.location?.origin && globalThis.location.origin !== 'null' ? globalThis.location.origin : '';
  return [`[h2]${update.title}${update.version ? ` · ${update.version}` : ''}[/h2]`, ...text, list.length ? `[list]\n${list.map(line => `[*]${line.replace(/^[-•—*]\s+/, '')}`).join('\n')}\n[/list]` : '', origin ? `[url=${origin}/#/project/${project.id}]${project.title} · dotop[/url]` : ''].filter(Boolean).join('\n\n');
}

function servicesHtml() {
  return `<section class="block"><h2 class="block-title">Что делает издатель</h2><div class="service-grid">${publisherServices.map(item => `<div class="service">${icon(item.icon)}<b>${item.title}</b><p>${item.text}</p></div>`).join('')}</div></section>`;
}

function payoutHtml() {
  return `<section class="block payout"><h2 class="block-title">Как автор получает деньги</h2><div class="payout-flow">${payoutFlow.map((item, index) => `${index ? `<i class="payout-arrow">${icon('chevronRight')}</i>` : ''}<div class="payout-node">${icon(item.icon)}<b>${item.title}</b><small>${item.text}</small></div>`).join('')}</div><div class="payout-facts">${payoutFacts.map(([value, text]) => `<div><b>${value}</b><small>${text}</small></div>`).join('')}</div><p class="fine">Условия Steam: <a class="text-link inline" href="https://partner.steamgames.com/doc/finance/payments_salesreporting" target="_blank" rel="noopener noreferrer">выплаты и отчёты Steamworks</a>. ${feePercent} издателя удерживаются первыми, банковские комиссии и налоги считаются после — с части автора.</p></section>`;
}

function roadmapHtml() {
  return `<section class="block"><h2 class="block-title">Дорожная карта</h2><ol class="roadmap">${roadmap.map(stage => `<li class="${stage.done ? 'done' : ''}"><i>${stage.done ? icon('check') : ''}</i><div><small>${stage.when}</small><b>${stage.title}</b><ul>${stage.items.map(item => `<li>${item}</li>`).join('')}</ul></div></li>`).join('')}</ol><p class="fine">План может меняться — новости публикуем в обсуждениях.</p></section>`;
}

function faqHtml() {
  return `<section class="block"><h2 class="block-title">Частые вопросы</h2><div class="faq">${steamFaq.map(([question, answer]) => `<details class="more"><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div></section>`;
}

/* Liquid chrome and waves: the visual motif of dotop */

// Three layered waves that drift sideways; each path is drawn twice so the loop has no seam.
let wavesSeq = 0;

function wavesSvg(className = '') {
  const id = `wv${++wavesSeq}`;
  const crest = (y, amp) => `M0 ${y} C 240 ${y - amp} 480 ${y + amp} 720 ${y} S 1200 ${y - amp} 1440 ${y} C 1680 ${y - amp} 1920 ${y + amp} 2160 ${y} S 2640 ${y - amp} 2880 ${y}`;
  const body = (y, amp) => `${crest(y, amp)} V 160 H 0 Z`;
  const gradient = (name, stops) => `<linearGradient id="${id}${name}" x1="0" x2="1" y1="0" y2="0">${stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('')}</linearGradient>`;
  const layer = (name, y, amp) => `<g class="wave ${name}"><path d="${body(y, amp)}" fill="url(#${id}${name})"/><path class="crest" d="${crest(y, amp)}"/></g>`;
  return `<svg class="waves ${className}" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden="true"><defs>${gradient('w1', [[0, '#2c45c8'], [0.16, '#5b2aa8'], [0.3, '#8c2f6c'], [0.42, '#e3a64e'], [0.52, '#f6e2a4'], [0.64, '#6fd8ea'], [0.8, '#2a86e0'], [1, '#2c45c8']])}${gradient('w2', [[0, '#dccbff'], [0.25, '#ffc9e6'], [0.5, '#fff0c4'], [0.75, '#bfe6ff'], [1, '#dccbff']])}${gradient('w3', [[0, '#5d6773'], [0.18, '#f4f7fb'], [0.34, '#f6e2a4'], [0.48, '#7d8794'], [0.64, '#9fd6ff'], [0.8, '#ffffff'], [1, '#5d6773']])}</defs>${layer('w1', 66, 34)}${layer('w2', 92, 26)}${layer('w3', 116, 18)}</svg>`;
}

// A drop of liquid chrome: a morphing silver body, an iridescent film and a highlight.
function liquidHtml(className = '') {
  return `<div class="liquid ${className}" aria-hidden="true"><i></i><i></i><i></i></div>`;
}

// The AI world's own motif: a glowing core with orbits and nodes (Steam has liquid chrome, the feed has neither).
function neuralHtml(className = '') {
  return `<div class="neural ${className}" aria-hidden="true"><i class="n-ring"></i><i class="n-ring"></i><i class="n-ring"></i><i class="n-core"></i><i class="n-node"></i><i class="n-node"></i><i class="n-node"></i></div>`;
}

function logoLoaderHtml(text = '') {
  return `<div class="logo-loader" role="status" aria-label="${escapeHtml(text || 'Загрузка')}"><span class="ll-stage"><span class="ll-ring"></span><span class="ll-ring"></span><span class="brand-mark big ll-mark">${logoMark}<i class="ll-sheen"></i></span></span>${text ? `<small>${escapeHtml(text)}</small>` : ''}</div>`;
}

// Big marketing numbers: the author keeps 98%, the publisher takes 2%.
function moneySplitHtml() {
  const ours = Math.round(PUBLISHER_FEE * 100);
  const yours = 100 - ours;
  return `<section class="money-split"><div class="split-glow">${liquidHtml('small')}</div><p class="split-kicker">${icon('coins')} С каждой выплаты Steam за игру</p><div class="split-nums"><div class="split-num yours"><b class="chrome-text" data-count="${yours}">${yours}%</b><span>получаешь <em>ты</em></span></div><div class="split-num ours"><b class="iri-text">${ours}%</b><span>берём <em>мы</em></span></div></div><div class="split-bar" aria-hidden="true"><i style="--w:${yours}%"></i><i style="--w:${ours}%"></i></div><ul class="split-facts"><li><b>$0</b>за заявку</li><li><b>1</b>прозрачный договор</li><li><b>${ours}%</b>и больше ничего</li></ul>${wavesSvg('split-waves')}</section>`;
}

function gamesHtml() {
  return `<section class="block games"><div class="block-head"><h2 class="block-title">Наши игры в Steam</h2><span class="muted-count">${escapeHtml(studio.name)}</span></div><div class="game-grid">${studioGames.map(game => {
    const store = `https://store.steampowered.com/app/${game.appId}/`;
    return `<article class="game-card"><button class="game-art" data-action="view-game" data-id="${game.id}" data-index="0" aria-label="Скриншоты ${escapeHtml(game.title)}"><img src="${escapeHtml(game.header)}" alt="${escapeHtml(game.title)}" loading="lazy" referrerpolicy="no-referrer"><span class="game-shine"></span></button><div class="game-body"><div class="game-title"><h3>${escapeHtml(game.title)}</h3><span>${escapeHtml(game.released)}</span></div><p>${escapeHtml(game.summary)}</p><div class="game-shots">${game.shots.map((shot, index) => `<button data-action="view-game" data-id="${game.id}" data-index="${index + 1}" aria-label="Скриншот ${index + 1}"><img src="${escapeHtml(shot.replace('1920x1080', '600x338'))}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div><div class="game-foot"><span class="chips">${game.genres.map(genre => `<span>${escapeHtml(genre)}</span>`).join('')}</span><a class="btn btn-primary btn-sm" href="${store}" target="_blank" rel="noopener noreferrer">${icon('gamepad')} В Steam</a></div></div></article>`;
  }).join('')}</div></section>`;
}

function renderStudio() {
  const team = studio.team.length
    ? `<div class="team-grid">${studio.team.map(person => `<div class="team-card">${avatar(person, 'xl')}<b>${escapeHtml(person.name)}</b><small>${escapeHtml(person.role || '')}</small>${person.link && safeUrl(person.link) ? `<a class="text-link" href="${escapeHtml(safeUrl(person.link))}" target="_blank" rel="noopener noreferrer">Steam</a>` : ''}</div>`).join('')}</div>`
    : `<p class="muted-line">Карточки команды появятся здесь: имя, роль и ссылка на профиль.</p>`;
  const links = (studio.links || []).map(([label, url]) => safeUrl(url) ? `<a class="ext-link" href="${escapeHtml(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${icon('external')} ${escapeHtml(label)}</a>` : '').join('');
  return `${studioCardHtml()}<section class="block"><h2 class="block-title">Команда</h2>${team}${links ? `<div class="studio-links">${links}</div>` : ''}</section><section class="block"><h2 class="block-title">Зачем мы это делаем</h2><div class="why-grid"><div><b>Автору</b><p>Выпустить игру в Steam без своей компании за границей: договор, страница, билд и выплаты берёт на себя издатель.</p></div><div><b>Игрокам</b><p>Видеть игры до релиза в ленте, пробовать демо и поддерживать авторов.</p></div><div><b>Нам</b><p>${feePercent} с выплаты Steam за игру и платные услуги — только если автор сам их закажет. Скрытых платежей нет.</p></div></div></section>${roadmapHtml()}`;
}

function renderSteam(page) {
  const tab = ['services', 'studio', 'documents', 'discussions', 'mine'].includes(page) ? page : '';
  const navigation = subnav('steam', [['', 'Обзор'], ['services', 'Услуги'], ['studio', 'Студия'], ['documents', 'Документы'], ['discussions', 'Обсуждения']], tab);
  if (tab === 'services') return `<div class="page">${navigation}${servicesPageHtml()}</div>`;
  if (tab === 'mine') return `<div class="page narrow">${navigation}<h1 class="sr-only">Мои игры</h1>${steamMineHtml()}</div>`;
  if (tab === 'studio') return `<div class="page">${navigation}<h1 class="sr-only">Студия ${escapeHtml(studio.name)}</h1>${renderStudio()}${gamesHtml()}</div>`;
  if (tab === 'documents') {
    return `<div class="page">${navigation}<h1 class="sr-only">Документы Steam</h1><div class="tile-grid">${steamDocuments.map(document => `<button class="doc-tile" data-action="document" data-id="${document.id}"><span class="doc-icon">${icon(document.icon)}</span><span><b>${document.title}</b><small>${document.subtitle}</small></span></button>`).join('')}</div>${faqHtml()}<a class="ext-link" href="https://partner.steamgames.com/doc/home" target="_blank" rel="noopener noreferrer">${icon('external')} Документация Steamworks</a></div>`;
  }
  if (tab === 'discussions') {
    const topics = allTopics();
    return `<div class="page">${navigation}<div class="page-head"><h1 class="sr-only">Обсуждения Steam</h1><span class="muted-count">${topics.length} тем</span><button class="btn btn-primary btn-sm" data-action="new-topic">${icon('plus')} Тема</button></div><div class="topic-list">${topics.map(topic => `<button class="topic-row" data-action="topic" data-id="${escapeHtml(topic.id)}">${avatar({ initials: (topic.author || '?').slice(0, 1), color: topic.color || (topic.author === 'Вы' ? '#e5e1d8' : '#b7d5fa'), avatar: topic.avatar })}<span class="topic-text"><small>${topic.pinned ? `${icon('pin')} ` : ''}${escapeHtml(topic.category || 'Общее')} · ${escapeHtml(topic.author || '')}${topic.createdAt ? ` · ${timeAgo(topic.createdAt)}` : ''}</small><b>${escapeHtml(topic.title)}</b></span><span class="topic-count">${icon('comment')}${topicReplies(topic).length}</span></button>`).join('')}</div></div>`;
  }
  return `<div class="page">${navigation}<section class="steam-hero"><div class="hero-art chrome-art">${liquidHtml()}${wavesSvg('hero-waves')}</div><span class="hero-fee" aria-hidden="true"><b>${feePercent}</b><small>наша доля</small></span><div class="hero-copy"><span class="hero-kicker">${icon('gamepad')} ${escapeHtml(studio.name)} · паблишинг</span><h1>Выпускаем твою игру <span class="chroma" data-text="в Steam">в Steam</span></h1><p class="hero-lead">Берём всего <b class="accent-text">${feePercent}</b> с выплаты Steam. Договор, страница, билд, запуск и выплаты — через издателя в Молдове.</p><div class="hero-actions"><button class="btn btn-primary hero-main" data-action="application">${icon('send')} Подать заявку</button>${steamLinkHtml('btn btn-glass', 'Мы в Steam')}<a class="btn btn-glass" href="#/steam/studio">${icon('users')} Кто мы</a></div></div></section>${moneySplitHtml()}${offersRailHtml()}${perksHtml()}${gamesHtml()}${publisherMineHtml()}<section class="block"><h2 class="block-title">Путь игры</h2>${stepsHtml()}</section>${servicesHtml()}${payoutHtml()}<div class="blocks-2">${calculatorHtml()}${mySteamProjectsHtml() || readinessHtml()}</div>${studioCardHtml()}${roadmapHtml()}${faqHtml()}</div>`;
}

/* AI world */

function sourceChip(href) {
  return `<a class="source-chip" href="${href}"><span class="source-icon">${icon(source.type === 'github' ? 'branch' : 'folder')}</span><span><b>${escapeHtml(source.name)}</b><small>${escapeHtml(source.label)}</small></span>${icon('chevronRight')}</a>`;
}

function fileIcon(path) {
  if (/\.(md|txt)$/i.test(path)) return 'doc';
  if (/\.(json|ya?ml|toml)$/i.test(path)) return 'file';
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(path)) return 'image';
  return 'code';
}

// Projects and connecting live in ИИ-мир's bottom bar now; only the local copy keeps tabs, for its editor.
function aiNav(active) {
  return online ? '' : subnav('ai', [['', 'Проекты'], ['connect', 'Подключить'], ['editor', 'Редактор']], active);
}

// Coming back to ИИ-мир from the feed or Steam: what changed meanwhile (a cloud computer that came up, a
// folder added) is asked for again instead of trusting live events that may have been missed.
const WORKSPACES_FRESH = 10000;
function freshenAi(page) {
  if (!online || !me) return;
  // A cloud computer is up (or coming up) and no project has arrived yet: asked every 4 seconds until it does.
  const boxWaits = ['starting', 'running'].includes(ai.box?.box?.status) && !ai.workspaces.some(workspace => workspace.role === 'owner' && workspace.present);
  // Once it is online and a list asked after that came back empty, it has no projects yet: the usual pace will do.
  const boxEmpty = boxWaits && ai.box.box.status === 'running' && ai.box.box.online && (ai.workspacesListedAt || 0) > (ai.boxOnlineAt || Infinity);
  const fresh = boxWaits && !boxEmpty && !page ? 4000 : WORKSPACES_FRESH;
  const age = Date.now() - (ai.workspacesAt || 0);
  if (!ai.workspacesLoading && age > fresh) setTimeout(() => refreshWorkspaces(), 0);
  else if (boxWaits && !page && !ai.workspacesTimer) {
    ai.workspacesTimer = setTimeout(() => { ai.workspacesTimer = null; if (route().section === 'ai' && !route().page) refreshWorkspaces(); }, Math.max(500, fresh - age));
  }
  // The hub shows the cloud computer too: its state is known while it starts, and asked for again when old.
  if (page === '' || page === undefined) {
    if (!ai.box && !ai.boxLoading && !failedLately('box')) { noteFailure('box', true); setTimeout(() => loadBox(true, true), 0); }
    else if (ai.box?.box) watchBox();
  }
}

function renderAi(current) {
  const page = current.page === 'connections' ? 'connect' : current.page;
  if (page !== 'editor') freshenAi(page || '');
  const pull = `<div class="ptr" aria-hidden="true"><span><i class="ptr-mark">${logoMark}</i>${icon('refresh')}</span></div>`;
  if (page === 'editor') return renderEditor();
  if (page === 'connect') return pull + renderConnect(current.extra);
  if (page === 'w' && current.extra) return pull + renderWorkspace(current.extra, current.more);
  return pull + renderAiHub();
}

function lastSeenText(device) {
  if (!device) return 'компьютер отключён';
  if (device.online) return 'в сети';
  if (!device.lastSeen) return 'не в сети';
  const ago = timeAgo(device.lastSeen);
  return ago && ago !== 'сейчас' ? `не в сети · был ${ago}` : 'только что вышел из сети';
}

// The agent on a computer against the one the site hands out now.
const latestAgent = () => remote?.config?.agent || '';
const agentOutdated = device => Boolean(device?.version && latestAgent() && !agentAtLeast(device.version, latestAgent()));

function agentUpdateCommand() {
  const origin = location.origin;
  return /win/i.test(navigator.platform || '') ? `iwr ${origin}/agent.mjs -OutFile $HOME\\prostim-agent.mjs; node $HOME\\prostim-agent.mjs` : `curl -fsSL ${origin}/agent.mjs -o ~/prostim-agent.mjs && node ~/prostim-agent.mjs`;
}

// After a cloud task: what the month cost now, in the chip by the task field without redrawing the page.
async function refreshCloudSpend() {
  if (!online || !me || !remote) return;
  try { remote.cloud = { ...remote.cloud, ...(await apiCall('GET', '/api/cloud')).cloud }; } catch { return; }
  document.querySelectorAll?.('.cloud-chip span').forEach(chip => { chip.textContent = moneyText(cloudMonthUsd(remote.cloud)); });
}

// ИИ-мир's spending dashboard: the balance and the month at a glance, then what the cloud spent on — by model and
// by project — the last tasks, and the prices folded away. On a computer it slides in from the side, on a phone it
// is a sheet from the bottom. Opened from the bar («Расходы»), the engines sheet and the cloud chip.
async function openCloudUsage() {
  if (needLogin('Войди, чтобы видеть расходы и баланс') || !online) return;
  showDialog(`<div class="sheet-body usage-sheet spend"><h2 id="modal-title">Расходы</h2><div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div></div>`, { kind: 'cloud-usage', side: true });
  let cloud = remote?.cloud;
  try { cloud = (await apiCall('GET', '/api/cloud')).cloud; if (remote) remote.cloud = cloud; } catch {}
  if (!modal.open || dialogContext?.kind !== 'cloud-usage') return;
  const body = modal.querySelector?.('.usage-sheet');
  if (body) body.innerHTML = spendHtml(cloud);
}

function spendHtml(cloud) {
  const monthName = new Date().toLocaleDateString(uiLocale(), { month: 'long' });
  const usage = cloud?.usage || [];
  const ours = usage.reduce((sum, line) => sum + line.usd, 0);
  const own = usage.reduce((sum, line) => sum + line.ownUsd, 0);
  const total = { input: 0, output: 0, cacheRead: 0, requests: 0 };
  for (const line of usage) { total.input += line.input + line.cacheWrite; total.output += line.output; total.cacheRead += line.cacheRead; total.requests += line.requests; }
  const plusShare = cloud?.limitUsd ? Math.min(100, Math.round((cloud.usedUsd / cloud.limitUsd) * 100)) : 0;
  const plusLine = cloud?.limitUsd ? `<div class="spend-plus"><span><b>${icon('crown')} ${cloud.plus ? 'Из Плюса' : 'Бесплатно'}</b><small>${moneyText(cloud.usedUsd)} из ${moneyText(cloud.limitUsd)} в месяц — дальше с баланса</small></span><i class="spend-meter" style="--p:${plusShare}%" role="img" aria-label="Использовано ${plusShare}%"></i></div>` : '';
  const balance = `<section class="spend-balance"><div class="spend-balance-top"><span><small>Баланс</small><b>${moneyText(cloud?.balanceUsd)}</b></span>${cloud?.topup ? `<button class="btn btn-grad btn-sm" data-action="cloud-topup">${icon('coins')} Пополнить</button>` : ''}</div>${plusLine}</section>`;
  const kpis = [['Потрачено', moneyText(ours), `за ${monthName}`], ...(own ? [['Свой ключ', moneyText(own), 'платишь провайдеру']] : []), ['Запросов', String(total.requests), `${tokensText(total.input + total.output)} токенов`]]
    .map(([label, value, hint]) => `<div class="spend-kpi"><small>${label}</small><b>${value}</b><span>${hint}</span></div>`).join('');
  // A row per model or project: the name, what it cost, and a bar against the biggest one.
  const rowsHtml = lines => {
    const top = Math.max(...lines.map(line => line.value), 0.0001);
    return lines.map(line => {
      const inner = `<span class="spend-name"><b>${escapeHtml(line.name)}</b><small>${escapeHtml(line.sub)}</small></span><em>${moneyText(line.value)}</em><i class="spend-bar" style="--w:${Math.max(2, Math.round((line.value / top) * 100))}%" aria-hidden="true"></i>`;
      return line.href ? `<a class="spend-row" href="${line.href}" data-action="close-modal">${inner}</a>` : `<div class="spend-row">${inner}</div>`;
    }).join('');
  };
  const byModel = usage.map(line => ({ name: shortModel(line.name), value: line.usd + line.ownUsd, sub: [`${line.requests} ${plural(line.requests, 'запрос', 'запроса', 'запросов')}`, `${tokensText(line.input + line.cacheWrite + line.output)} токенов`, line.ownUsd && !line.usd ? 'свой ключ' : ''].filter(Boolean).join(' · ') }));
  const projects = (cloud?.projects || []).map(line => ({ name: line.folder || 'Проект', value: line.usd + line.ownUsd, href: `#/ai/w/${encodeURIComponent(line.workspaceId)}`, sub: [`${line.tasks} ${plural(line.tasks, 'задача', 'задачи', 'задач')}`, `${tokensText(line.input + line.output)} токенов`, line.ownUsd && !line.usd ? 'свой ключ' : ''].filter(Boolean).join(' · ') }));
  // What no project's tasks account for: the chat and key checks.
  const rest = ours + own - projects.reduce((sum, line) => sum + line.value, 0);
  if (projects.length && rest > 0.005) projects.push({ name: 'Вне проектов', value: rest, sub: 'чат и проверки ключей' });
  const tasks = (cloud?.tasks || []).map(task => `<a class="usage-task" href="#/ai/w/${encodeURIComponent(task.workspaceId)}" data-action="close-modal"><span><b>${escapeHtml(task.prompt || 'Задача')}</b><small>${escapeHtml([task.folder, shortModel(task.model), effortNames[task.effort] ? effortNames[task.effort].toLowerCase() : '', `${tokensText(task.input + task.output)} токенов`, timeAgo(task.at)].filter(Boolean).join(' · '))}</small></span><em>${moneyText(task.usd)}</em></a>`).join('');
  const table = usage.length ? `<table class="usage-table"><thead><tr><th>Модель</th><th>Запросов</th><th>Вход</th><th>Выход</th><th>Из кэша</th><th>Стоимость</th></tr></thead><tbody>${usage.map(line => `<tr><td>${escapeHtml(shortModel(line.name))}</td><td>${line.requests}</td><td>${tokensText(line.input + line.cacheWrite)}</td><td>${tokensText(line.output)}</td><td>${tokensText(line.cacheRead)}</td><td>${moneyText(line.usd + line.ownUsd)}${line.ownUsd && !line.usd ? '<small> свой ключ</small>' : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td>Всего</td><td>${total.requests}</td><td>${tokensText(total.input)}</td><td>${tokensText(total.output)}</td><td>${tokensText(total.cacheRead)}</td><td>${moneyText(ours + own)}</td></tr></tfoot></table>` : '';
  // Claude's models and GPT in one table; a row on a person's own key shows the provider's price.
  const chatPriced = Object.values(cloud?.chat || {}).filter(item => item.available).flatMap(item => (item.models || []).filter(model => model.input !== undefined).slice(0, 3).map(model => ({ name: model.name, input: model.input, output: model.output, cacheRead: model.cacheRead, cacheWrite: null, own: item.own })));
  const priced = [...(cloud?.models || []), ...(cloud?.gptModels || []), ...chatPriced];
  const ownKey = priced.some(item => item.own);
  const cell = value => (value === null || value === undefined ? '—' : `$${value}`);
  const prices = priced.length ? `<table class="usage-table prices"><thead><tr><th>Модель</th><th>Вход</th><th>Выход</th><th>Чтение кэша</th><th>Запись в кэш</th></tr></thead><tbody>${priced.map(item => `<tr><td>${escapeHtml(shortModel(item.name))}${item.own ? ' <small>свой ключ</small>' : ''}</td><td>${cell(item.input)}</td><td>${cell(item.output)}</td><td>${cell(item.cacheRead)}</td><td>${cell(item.cacheWrite)}</td></tr>`).join('')}</tbody></table><p class="hub-hint">Цены за миллион токенов${ownKey ? '. Строки «свой ключ» — цены провайдера: деньги списывает он, а не облако.' : ', с наценкой облака.'} Повторно прочитанный контекст (кэш) стоит в разы дешевле обычного входа; у GPT запись в кэш бесплатна. Чем выше уровень рассуждений, тем больше выходных токенов и выше цена задачи.</p>` : '';
  const paused = cloud?.paused?.claude || cloud?.paused?.gpt ? `<p class="run-issue">${icon('coins')}<span><b>Облако на паузе:</b> у ключа сервиса закончились деньги у ${cloud.paused.claude ? 'Anthropic' : 'OpenAI'}. Это не твой баланс.</span></p>` : '';
  const empty = usage.length ? '' : `<div class="spend-empty">${icon('chart')}<p>В этом месяце облако ещё не работало. Поставь задачу в проекте — здесь появится, на какие модели и проекты ушли деньги.</p></div>`;
  const section = (title, html) => (html ? `<h3 class="set-title">${title}</h3>${html}` : '');
  return `<h2 id="modal-title">Расходы</h2><p class="hub-hint">Облако dotop за ${monthName}: сначала тратится то, что включено в Плюс, потом — баланс.</p>${paused}${balance}<div class="spend-kpis">${kpis}</div>${empty}${section('По моделям', byModel.length ? `<div class="spend-rows">${rowsHtml(byModel)}</div>` : '')}${section('По проектам', projects.length ? `<div class="spend-rows">${rowsHtml(projects)}</div>` : '')}${section('Последние задачи', tasks ? `<div class="usage-tasks">${tasks}</div>` : '')}${table ? `<details class="spend-more"><summary>Подробно: токены по моделям</summary>${table}</details>` : ''}${prices ? `<details class="spend-more"><summary>Цены за 1 млн токенов</summary>${prices}</details>` : ''}`;
}

// What this computer can run and, for everything it cannot, why and what to do.
function openEngines(workspaceId) {
  const detail = ai.details.get(workspaceId) || (ai.workspaces || []).find(item => item.id === workspaceId);
  const device = detail?.device;
  if (!device) return;
  const engines = device.engines || [];
  const rows = engines.map(engine => `<div class="engine-row ${engine.ok ? 'ok' : ''}"><i class="engine-state">${icon(engine.ok ? 'check' : 'minus')}</i><span><b>${escapeHtml(engine.label)}</b><small>${engine.ok ? (engine.version ? `готов · ${escapeHtml(engine.version)}` : 'готов') : escapeHtml(engine.note || 'недоступен')}</small></span></div>`).join('');
  const outdated = agentOutdated(device);
  const agent = `<div class="engine-agent ${outdated ? 'old' : ''}">${icon(outdated ? 'refresh' : 'check')}<span><b>Агент dotop ${escapeHtml(device.version || '—')}</b><small>${outdated ? `Есть ${escapeHtml(latestAgent())}: с ним появятся новые возможности. Настройки сохранятся, перепривязывать не нужно — выполни на компьютере:` : 'Программа на компьютере, которая связывает его с dotop и запускает Claude Code или Codex. Версия последняя.'}</small></span></div>${outdated ? codeBlock(agentUpdateCommand()) : ''}`;
  const keysNeeded = engines.some(engine => !engine.ok && /ключ|облак/i.test(`${engine.note} ${engine.label}`));
  showDialog(`<div class="sheet-body engines-sheet"><h2 id="modal-title">Движки на «${escapeHtml(device.name || 'компьютере')}»</h2><p class="hub-hint">Задачу выполняет движок на твоём компьютере. В поле задачи видны только готовые — здесь все, и почему остальные недоступны.</p><div class="engine-list">${rows || '<p class="muted-line">Агент ещё не сообщил, что умеет этот компьютер</p>'}</div>${agent}<div class="engine-links">${remote?.cloud ? `<button class="btn btn-ghost btn-sm" data-action="cloud-usage">${icon('coins')} Расход и цены</button>` : ''}${keysNeeded ? `<a class="btn btn-ghost btn-sm" href="#/ai/connect" data-action="close-modal">${icon('lock')} Свои ключи API</a>` : ''}${hasPlusNow() ? '' : `<button class="btn btn-ghost btn-sm" data-action="plus">${icon('crown')} Облако в Плюсе</button>`}</div></div>`, { kind: 'engines', id: workspaceId });
}

// An engine on a project card: where it runs as an icon (cloud or this computer) and the short name beside it,
// so «Облако dotop · Claude» reads as ☁ Claude and stays on one line; the full name is in the tooltip.
function engineChipHtml(engine) {
  const cloud = isCloudEngine(engine.id);
  const name = cloud ? cloudEngineLabel(engine.label) : engine.label;
  const title = cloud ? `${engine.label}` : `${engine.label} на этом компьютере`;
  return `<span class="mini-chip ${cloud ? 'cloud' : ''}" title="${escapeHtml(title)}">${icon(cloud ? 'cloud' : 'monitor')}<span>${escapeHtml(name)}</span></span>`;
}

function workspaceCard(workspace) {
  const device = workspace.device;
  const last = workspace.lastTask;
  const engines = (device?.engines || []).filter(engine => engine.ok && engine.id !== 'demo').map(engineChipHtml).join('');
  return `<a class="ws-card" href="#/ai/w/${encodeURIComponent(workspace.id)}" ${workspace.role === 'owner' && device?.id ? `data-device-menu="${escapeHtml(workspace.id)}"` : ''}><span class="ws-card-icon">${icon('folder')}<i class="presence ${device?.online ? 'on' : ''}"></i></span><span class="ws-card-body"><b>${escapeHtml(workspace.name)}</b><small><span class="ws-device">${escapeHtml(device?.name || 'Компьютер')}</span><span class="ws-seen ${device?.online ? 'on' : ''}" title="${escapeHtml(lastSeenText(device))}">${device?.online ? 'в сети' : 'не в сети'}</span>${workspace.branch ? `<span class="ws-branch">${icon('branch')} ${escapeHtml(workspace.branch)}</span>` : ''}</small>${last ? `<span class="ws-last ${escapeHtml(last.status)}">${isActive(last.status) ? '<i class="spin"></i>' : last.status === 'done' ? icon('check') : icon('close')}${escapeHtml(last.prompt)}</span>` : '<span class="ws-last">Задач пока нет</span>'}${engines ? `<span class="ws-engines">${engines}</span>` : ''}${workspace.role !== 'owner' ? `<span class="ws-shared">${icon('users')} от @${escapeHtml(workspace.ownerHandle)}</span>` : ''}</span>${icon('chevronRight')}</a>`;
}

function aiHowHtml() {
  const where = connectWays.map(([id, iconName, title]) => `<a class="how-way" href="#/ai/connect/${id}">${icon(iconName)}<span>${title}</span></a>`).join('');
  return `<section class="how"><div class="connect-sub"><h2 class="row-title">Как это устроено</h2>${helpLink('ai-how')}</div><div class="how-flow"><div class="how-node">${icon('phone')}<b>Ты</b><small>пишешь задачу</small></div><i class="how-line"></i><div class="how-node accent">${logoMark}<b>dotop</b><small>передаёт шаги</small></div><i class="how-line"></i><div class="how-node how-where">${where}</div></div><p class="privacy">${icon('lock')} Файлы остаются на устройстве</p></section>`;
}

function renderAiHub() {
  const hero = `<section class="ai-hero">${neuralHtml()}<span class="hero-kicker">${icon('sparkle')} ИИ-мир</span><h1>Claude Code и Codex в твоём проекте — с любого устройства</h1><p class="lead">Компьютер, Android или облачный ПК — задачи ставишь с телефона.</p><div class="hero-actions"><a class="btn btn-primary" href="#/ai/connect">${icon('plus')} Подключить</a><a class="btn btn-ghost" href="#/ai/editor">${icon('folder')} Папка в браузере</a></div></section>`;
  if (!online) return `<div class="page">${aiNav('')}${hero}<div class="note">${icon('lock')}<p>Это локальная копия сайта. Подключение компьютера работает на сервере dotop — запусти <code>npm start</code> или открой опубликованный сайт.</p></div>${aiHowHtml()}</div>`;
  if (!me) return `<div class="page">${aiNav('')}${hero}${aiHowHtml()}<div class="narrow-block">${loginCard('Войди, чтобы подключить свой компьютер и проекты')}</div></div>`;
  const mine = ai.workspaces.filter(workspace => workspace.role === 'owner' && workspace.present);
  const shared = ai.workspaces.filter(workspace => workspace.role !== 'owner' && workspace.present);
  // A cloud computer that is starting (or has just started) will bring its folders: the hub says so instead of
  // offering to connect a device.
  const boxNow = ai.box?.box;
  const boxWaiting = !mine.length && ['starting', 'running'].includes(boxNow?.status);
  // Running with its agent online, and the projects list is fresh after that: the computer has no folder to
  // show (all removed, or none made yet) — offer to make one there instead of waiting forever.
  const boxEmpty = boxWaiting && boxNow.status === 'running' && boxNow.online && Boolean(boxNow.device?.id) && !ai.workspacesLoading && (ai.workspacesListedAt || 0) > (ai.boxOnlineAt || Infinity);
  // A running computer wears the green tick of the cloud PC page: it is up, not still on its way.
  const bootMark = boxNow?.status === 'running' ? `<i class="boot-ok">${icon('check')}</i>` : icon('cloud');
  const list = mine.length ? `<div class="ws-list">${mine.map(workspaceCard).join('')}</div>` : boxEmpty ? `<div class="ws-boot-empty"><a class="ws-post-link ws-boot" href="#/ai/connect/box">${bootMark}<span><b>Облачный ПК запущен</b><small>Проектов на нём пока нет — создай первый</small></span>${icon('chevronRight')}</a><button class="btn btn-grad btn-block" data-action="guide" data-device="${escapeHtml(boxNow.device.id)}">${icon('plus')} Новый проект на облачном ПК</button></div>` : boxWaiting ? `<a class="ws-post-link ws-boot" href="#/ai/connect/box">${bootMark}<span><b>${boxNow.status === 'starting' ? 'Облачный ПК запускается' : 'Облачный ПК запущен'}</b><small>${boxNow.status === 'starting' ? `${escapeHtml(boxStatusFor(boxNow))} — его проекты появятся здесь` : 'Его проекты появятся здесь через несколько секунд'}</small></span>${icon('chevronRight')}</a>` : `<div class="ws-empty"><div class="ws-steps"><span><b>${icon('link')}</b>Подключи устройство</span><span><b>${icon('folder')}</b>Выбери папку</span><span><b>${icon('sparkle')}</b>Пиши задачи</span></div><a class="btn btn-primary" href="#/ai/connect">${icon('plus')} Подключить</a>${myDevices().length ? `<button class="btn btn-grad" data-action="guide">${icon('sparkle')} Новый проект с нуля</button>` : ''}</div>`;
  return `<div class="page">${aiNav('')}${mine.length || boxWaiting ? '' : hero}<div class="section-head"><h2 class="row-title">Мои проекты</h2>${mine.length ? `<span class="section-actions"><button class="btn btn-grad btn-sm" data-action="guide">${icon('sparkle')} Новый проект</button><a class="btn btn-ghost btn-sm" href="#/ai/connect">${icon('plus')} Подключить</a></span>` : ''}</div>${list}${shared.length ? `<h2 class="row-title">Доступные мне</h2><div class="ws-list">${shared.map(workspaceCard).join('')}</div>` : ''}${myDevicesHtml()}${mine.length || shared.length ? '' : aiHowHtml()}</div>`;
}

// My computers, from the projects they carry: each can be unlinked right here.
function myDevices() {
  const devices = new Map();
  for (const workspace of ai.workspaces) {
    if (workspace.role !== 'owner' || !workspace.device?.id) continue;
    const entry = devices.get(workspace.device.id) || { device: workspace.device, projects: [] };
    if (workspace.present) entry.projects.push(workspace.name);
    devices.set(workspace.device.id, entry);
  }
  // A running cloud PC is one of my computers even before it has a project: «Новый проект» can make the first.
  const box = ai.box?.box;
  if (box?.status === 'running' && box.device?.id && !devices.has(box.device.id)) devices.set(box.device.id, { device: box.device, projects: [] });
  return [...devices.values()];
}

function myDevicesHtml() {
  const list = myDevices();
  if (!list.length) return '';
  return `<h2 class="row-title">Мои компьютеры</h2><div class="device-list">${list.map(({ device, projects }) => `<div class="device-row">${icon('code')}<span><b>${escapeHtml(device.name || 'Компьютер')}</b><small>${escapeHtml(lastSeenText(device))}${device.version ? ` · агент ${escapeHtml(device.version)}` : ''}${projects.length ? ` · ${escapeHtml(projects.join(', '))}` : ''}</small>${agentOutdated(device) ? `<em class="agent-old">${icon('refresh')} есть ${escapeHtml(latestAgent())} — <button class="text-link inline" data-action="copy" data-copy="${escapeHtml(agentUpdateCommand())}">скопировать команду обновления</button></em>` : ''}</span><button class="btn btn-ghost btn-xs" data-action="revoke-device" data-id="${escapeHtml(device.id)}">Отвязать</button></div>`).join('')}</div>`;
}

/* «Подключить»: where the agent runs — a computer, an Android phone (Termux) or the cloud PC. Each page keeps
   only what is needed to act; the how and why is in «Справка», behind the «?» next to each step. */

// What this device is: an iPhone goes to the cloud PC, an Android phone to Termux, a computer to the agent.
function deviceKind() {
  const agent = globalThis.navigator?.userAgent || '';
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && (globalThis.navigator?.maxTouchPoints || 0) > 1)) return 'ios';
  if (/Android/.test(agent)) return 'android';
  return 'desktop';
}

const connectWays = [['pc', 'code', 'Компьютер', 'Mac · Windows · Linux'], ['phone', 'phone', 'Android', 'через Termux'], ['box', 'cloud', 'Облачный ПК', 'iPhone · без компьютера']];
const connectExtras = [['folder', 'folder', 'Папка в браузере'], ['github', 'branch', 'GitHub'], ['cloud', 'drive', 'Диски']];
const connectBadge = { desktop: ['pc', 'лучший'], android: ['phone', 'этот телефон'], ios: ['box', 'для iPhone'] };

function connectMethod(extra = '') {
  return [...connectWays, ...connectExtras].some(([id]) => id === extra) ? extra : { ios: 'box', android: 'phone', desktop: 'pc' }[deviceKind()];
}

const helpLink = (id, label = 'Как это работает') => `<a class="help-q" href="#/help/${id}" aria-label="${label}" title="${label}">${icon('question')}</a>`;

// A step: an icon in a circle on a line that joins the steps, a short title and what to do.
function connectStep(iconName, title, body, help = '') {
  return `<li class="cstep"><span class="cstep-mark">${icon(iconName)}</span><div class="cstep-body"><h3>${title}${help ? helpLink(help) : ''}</h3>${body}</div></li>`;
}

async function loadBox(quiet = false, anyPage = false) {
  if (!online || !me || ai.boxLoading) return;
  ai.boxLoading = true;
  const before = ai.box?.box?.status || '';
  try { ai.box = await apiCall('GET', '/api/box'); ai.boxError = ''; } catch (error) { if (!quiet) ai.boxError = error.message; }
  ai.boxLoading = false;
  ai.boxAt = Date.now();
  // The computer came up or went down: its projects and their presence are asked for again.
  const moved = Boolean(before) && before !== (ai.box?.box?.status || '');
  // Its agent came online (or was already when the page learned of it): the projects asked after this moment
  // are the computer's own, so an empty list then means it has none (renderAiHub offers «Новый проект»).
  const boxOnline = ai.box?.box?.status === 'running' && ai.box.box.online;
  const cameOnline = boxOnline && !ai.boxOnlineAt;
  if (boxOnline) ai.boxOnlineAt ||= Date.now(); else ai.boxOnlineAt = 0;
  if (moved || cameOnline) refreshWorkspaces();
  // The sign-in that was waiting has come through: the steps give way to «Вход выполнен».
  const waited = ai.signIn && (ai.box?.accounts || []).find(item => item.engine === ai.signIn.engine);
  if (waited?.signedIn) { toast(`Вход в ${accountNames[waited.engine]} выполнен`); ai.signIn = null; }
  if (ai.box?.box?.status !== 'running') ai.signIn = null;
  const current = route();
  if (current.section === 'ai' && current.page === 'connect' && connectMethod(current.extra) === 'box') renderKeepingInput();
  else if (current.section === 'ai' && !current.page) {
    if (anyPage || moved) renderKeepingInput(); else watchBox();
  }
}

// Every time the page is drawn: the state is asked again when it is older than 15 seconds, and every 4 seconds
// while the computer starts or stops — also after leaving the page and coming back, so «Запускается» never sticks.
function watchBox() {
  if (ai.boxLoading || ai.boxTimer || !ai.box) return;
  const age = Date.now() - (ai.boxAt || 0);
  // A Codex sign-in finishes on OpenAI's page, not here: the page asks until the computer reports it.
  const busy = ['starting', 'stopping'].includes(ai.box.box?.status) || ai.signIn?.engine === 'codex';
  // While it runs: its minutes, balance and accounts every half a minute; otherwise when the page is drawn.
  const wait = busy ? Math.max(0, 4000 - age) : ai.box.box?.status === 'running' ? Math.max(0, 30000 - age) : age > 15000 ? 0 : -1;
  if (wait < 0) return;
  ai.boxTimer = setTimeout(() => { ai.boxTimer = null; loadBox(true); }, wait);
}

const boxStatusText = { starting: 'Запускается · 1–2 мин', running: 'Запущен', stopping: 'Сохраняет файлы', stopped: 'Остановлен' };
// A computer with a card boots longer: the NVIDIA machine, then the desktop is set up on it.
const boxStatusFor = box => box.status === 'starting' && box.kind === 'gpu' ? 'Запускается · 5–8 мин' : boxStatusText[box.status] || box.status;
// The two kinds side by side: on the processor (no screen, the AI works in it) and with a card (a desktop in the browser).
const boxKinds = [['cpu', 'code', 'Процессор', 'Без экрана: ИИ работает в нём по задачам, Blender рендерит без окна'], ['gpu', 'monitor', 'Видеокарта', 'Рабочий стол в браузере: Blender, Godot, Unity с окном, рендер на видеокарте']];

function boxPageHtml() {
  if (!online) return `<div class="note">${icon('lock')}<p>Облачный ПК работает на сервере dotop.</p></div>`;
  if (!me) return `<div class="narrow-block">${loginCard('Облачный ПК привязывается к твоему аккаунту')}</div>`;
  if (!ai.box) {
    if (!ai.boxLoading) setTimeout(() => loadBox(), 0);
    return ai.boxError ? `<p class="form-error">${escapeHtml(ai.boxError)}</p>` : `<div class="loading-line big"><span class="dots"><i></i><i></i><i></i></span></div>`;
  }
  watchBox();
  const view = ai.box;
  const box = view.box;
  const chosen = ai.boxSize || box?.size || 'standard';
  const sizeLabel = key => view.sizes.find(size => size.key === key)?.label || '';
  const hours = left => { const minutes = Math.floor(left); return `${Math.floor(minutes / 60)} ч${minutes % 60 ? ` ${minutes % 60} мин` : ''}`; };
  const live = box && ['starting', 'running', 'stopping'].includes(box.status);
  const status = live
    ? `<div class="pair-status ${box.status === 'running' ? 'ok' : ''}">${box.status === 'running' ? icon('check') : '<span class="dots"><i></i><i></i><i></i></span>'}<div><b>${escapeHtml(boxStatusFor(box))}${box.status === 'running' && box.startedAt ? ` · ${Math.max(1, Math.round((Date.now() - box.startedAt) / 60000))} мин` : ''}</b><small>${escapeHtml(sizeLabel(box.size))}</small></div>${box.status === 'running' ? `<a class="btn btn-primary btn-sm" href="#/ai">К проектам</a>` : ''}</div>${box.status === 'running' && box.kind === 'gpu' ? (box.screen ? `<button class="btn btn-grad btn-block box-screen-open" data-action="box-screen" data-id="${escapeHtml(box.deviceId)}">${icon('monitor')} Открыть экран</button>` : `<p class="fine box-note"><span class="dots"><i></i><i></i><i></i></span> Рабочий стол готовится — экран откроется здесь</p>`) : ''}`
    : box?.error ? `<p class="fine box-note">${icon('clock')} ${escapeHtml(box.error)}</p>` : '';
  const chips = { standard: ['globe', 'gamepad'], power: ['box', 'code'], studio: ['film', 'code'], gpu: ['monitor', 'gamepad'], gpuPro: ['monitor', 'film'] };
  const sizeCard = size => `<label class="box-size ${chosen === size.key ? 'on' : ''} ${size.ready === false ? 'soon' : ''}"><input type="radio" name="box-size" value="${size.key}" ${chosen === size.key ? 'checked' : ''} ${live || size.ready === false ? 'disabled' : ''}><span class="box-size-mark" title="Мощности Amazon Web Services">${brandMark('aws')}</span><span class="box-size-main"><span class="box-size-top"><b>${escapeHtml(size.label)}</b><span class="box-size-icons">${(chips[size.key] || []).map(name => icon(name)).join('')}</span></span><small>${size.cpu} ядра · ${size.memory} ГБ</small>${size.gpu ? `<small>${escapeHtml(size.gpu)}</small>` : ''}</span><em class="box-size-price"><b>$${size.priceUsdHour.toFixed(2)}/ч</b>${size.key === 'standard' ? '<i class="box-plus">10 ч в Плюсе</i>' : ''}${size.ready === false ? '<i class="box-soon">скоро</i>' : ''}</em></label>`;
  const sizes = boxKinds.map(([kind, iconName, title, text]) => { const list = view.sizes.filter(size => (size.kind || 'cpu') === kind); return list.length ? `<div class="box-kind"><h3 title="${escapeHtml(text)}">${icon(iconName)}${title}</h3></div><div class="box-sizes ${kind}" role="radiogroup" aria-label="${title}">${list.map(sizeCard).join('')}</div>` : ''; }).join('');
  const soon = view.sizes.find(size => size.key === chosen)?.ready === false;
  // With Plus or without: Plus hours of «Стандарт» go first, then the balance — at least an hour of it to start.
  const price = view.sizes.find(size => size.key === chosen)?.priceUsdHour || 0;
  const short = !(chosen === 'standard' && view.minutesLeft > 0) && view.balanceUsd < price;
  const action = !view.enabled
    ? `<button class="btn btn-grad btn-block" disabled>${icon('clock')} Скоро</button>`
    : live ? `<button class="btn btn-ghost btn-block" data-action="box-stop" ${box.status === 'stopping' ? 'disabled' : ''}>${icon('pause')} Остановить</button>`
    : soon ? `<button class="btn btn-grad btn-block" disabled>${icon('clock')} Видеокарты скоро</button>`
    : short ? `<button class="btn btn-grad btn-block" data-action="cloud-topup">${icon('coins')} Пополнить баланс</button><p class="fine box-note box-need">Для запуска на балансе нужно хотя бы на час — $${price.toFixed(2)}${view.plus ? '' : ' · или 10 ч «Стандарта» в месяц в <button class="text-link inline" data-action="plus">Плюсе</button>'}</p>`
    : `<button class="btn btn-grad btn-block" data-action="box-start">${icon('play')} Запустить</button>`;
  const money = `<p class="box-money">${view.plus ? `<span>${icon('crown')} ${hours(view.minutesLeft)}</span>` : ''}<span>${icon('coins')} $${view.balanceUsd.toFixed(2)} <button class="text-link inline" data-action="cloud-topup" aria-label="Пополнить баланс" title="Пополнить баланс">${icon('plus')}</button></span></p>`;
  const facts = `<div class="box-facts">${[['lock', 'Своя машина'], ['folder', 'Файлы до 3 ГБ'], ['clock', `Стоп через ${view.idleMinutes} мин без задач и без экрана`]].map(([name, text]) => `<span>${icon(name)}${text}</span>`).join('')}</div>`;
  return `<section class="block box-page"><div class="connect-sub"><h2 class="block-title">${icon('cloud')} Облачный ПК</h2>${helpLink('ai-cloud')}</div>${status}${sizes}${action}${money}${ai.boxError ? `<p class="form-error">${escapeHtml(ai.boxError)}</p>` : ''}${facts}</section>${boxAccountsHtml(view)}`;
}

/* «Свои аккаунты»: Claude Code and Codex inside the cloud computer signed in to the person's own Claude and
   ChatGPT. The program runs its sign-in; the page shows its link (and Codex's one-time code) and passes the
   code from claude.ai on. Nothing of it is saved: after a restart the person signs in again. */

const accountNames = { claude: 'Claude', codex: 'ChatGPT' };

function boxAccountsHtml(view) {
  const box = view.box;
  if (!box || box.status !== 'running' || !box.online) return '';
  const accounts = view.accounts || [];
  const intro = `<div class="connect-sub"><h2 class="block-title">${icon('user')} Свои аккаунты</h2></div><p class="cstep-hint">Войди своим Claude или ChatGPT — задачи пойдут по твоей подписке, без расхода облака dotop.</p>`;
  if (!accounts.length) return `<section class="block box-accounts">${intro}<p class="fine box-note">${icon('refresh')} Останови и запусти облачный ПК — он обновится и научится входить в аккаунт</p></section>`;
  const rows = accounts.map(account => {
    const name = accountNames[account.engine];
    const flow = ai.signIn?.engine === account.engine ? signInStepsHtml(box.deviceId, ai.signIn) : '';
    const failed = ai.signInError && ai.signInErrorEngine === account.engine ? `<p class="form-error">${escapeHtml(ai.signInError)}</p>` : '';
    const button = account.signedIn
      ? `<button class="btn btn-ghost btn-xs" data-action="box-sign-out" data-id="${escapeHtml(box.deviceId)}" data-engine="${account.engine}">Выйти</button>`
      : flow ? `<button class="btn btn-ghost btn-xs" data-action="box-sign-in-cancel">Отмена</button>`
      : `<button class="btn btn-primary btn-xs" data-action="box-sign-in" data-id="${escapeHtml(box.deviceId)}" data-engine="${account.engine}">Войти</button>`;
    return `<div class="account-row ${account.signedIn ? 'on' : ''}"><span class="account-mark">${icon(account.engine === 'codex' ? 'code' : 'sparkle')}</span><span class="account-text"><b>${name}</b><small>${account.signedIn ? `${account.engine === 'codex' ? 'Codex' : 'Claude Code'} работает по твоей подписке` : `${account.engine === 'codex' ? 'Codex' : 'Claude Code'} · вход не выполнен`}</small></span>${account.signedIn ? icon('check') : ''}${button}</div>${flow}${failed}`;
  }).join('');
  return `<section class="block box-accounts">${intro}<div class="account-list">${rows}</div></section>`;
}

function signInStepsHtml(deviceId, signIn) {
  const open = `<div class="sign-link">${externalLink(signIn.url, 'btn btn-primary btn-sm', `${icon('external')}Открыть ${signIn.engine === 'codex' ? 'OpenAI' : 'claude.ai'}`)}<button class="icon-btn" data-action="copy" data-copy="${escapeHtml(signIn.url)}" aria-label="Скопировать ссылку" title="Скопировать ссылку">${icon('doc')}</button></div>`;
  if (signIn.engine === 'codex') {
    return `<ol class="sign-steps"><li><b>Открой ссылку и войди в ChatGPT</b>${open}</li><li><b>Введи там этот код</b><div class="sign-code"><code>${escapeHtml(signIn.code)}</code><button class="icon-btn" data-action="copy" data-copy="${escapeHtml(signIn.code)}" aria-label="Скопировать код" title="Скопировать код">${icon('doc')}</button></div><small>Код действует 15 минут. Если OpenAI пишет, что вход по коду выключен: ChatGPT → Настройки → Безопасность → вход по коду для Codex</small></li><li class="sign-wait"><span class="dots"><i></i><i></i><i></i></span> Жду, когда OpenAI подтвердит вход</li></ol>`;
  }
  return `<ol class="sign-steps"><li><b>Открой ссылку и разреши доступ</b>${open}<small>На телефоне откроется приложение Claude или браузер</small></li><li><b>Claude покажет код — вставь его сюда</b><form id="sign-in-form" class="sign-code-form" data-id="${escapeHtml(deviceId)}"><input name="sign-in-code" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Код со страницы Claude" aria-label="Код со страницы Claude" required><button class="btn btn-primary btn-sm" type="submit" ${ai.signInSending ? 'disabled' : ''}>Готово</button></form></li></ol>`;
}

// Android: one command in Termux prepares it, installs the engines and connects the phone.
function androidCommand() {
  const origin = location.origin;
  const code = ai.pair?.code || 'КОД';
  return `curl -fsSL ${origin}/android.sh -o ~/dotop.sh && bash ~/dotop.sh --server ${origin} --code ${code} --allow ${ai.pairAllow}${ai.pairAwake ? ' --keep-awake' : ''}${ai.pairGodot ? ' --godot' : ''}`;
}

const accessChips = () => chipRadio('pair-allow', [['read', modeNames.read, 'eye'], ['edit', modeNames.edit, 'pen'], ['full', modeNames.full, 'flame']], ai.pairAllow);
const toggleChip = (name, on, iconName, label) => `<label class="toggle-chip"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${icon(iconName)}${label}</span></label>`;

function phoneSetupHtml(expired, minutes, status) {
  const store = `<div class="cstep-links">${externalLink('https://f-droid.org/packages/com.termux/', 'link-pill', `${icon('download')}F-Droid`)}${externalLink('https://github.com/termux/termux-app/releases', 'link-pill', `${icon('branch')}GitHub`)}</div><small class="cstep-hint">Не из Google Play — там старая версия</small>`;
  const options = `<div class="toggle-chips">${toggleChip('pair-awake', ai.pairAwake, 'sun', 'Не спать')}${toggleChip('pair-godot', ai.pairGodot, 'gamepad', 'Godot')}</div>${accessChips()}`;
  return `<ol class="csteps">${connectStep('download', 'Termux', store, 'ai-android')}${connectStep('gear', 'Настройки', options, ai.pairGodot ? 'ai-godot' : 'ai-access')}${connectStep('code', 'Вставь в Termux', `${codeBlock(androidCommand(), 'Скопировать команду')}${pairCodeHtml(expired, minutes)}`)}${connectStep('check', 'Готово', status)}</ol>`;
}

function engineCommand() {
  if (ai.pairEngine === 'codex') return 'npm install -g @openai/codex';
  return ai.pairOs === 'win' ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash';
}

function computerSetupHtml(expired, minutes, status) {
  const engine = `<div class="cstep-row">${chipRadio('pair-engine', [['claude', 'Claude Code', 'code'], ['codex', 'Codex', 'sparkle']], ai.pairEngine || 'claude')}${chipRadio('pair-os', [['unix', 'macOS · Linux', 'monitor'], ['win', 'Windows', 'grid']], ai.pairOs)}</div>${codeBlock(engineCommand())}<small class="cstep-hint">Потом войди: ${ai.pairEngine === 'codex' ? '<code>codex login</code>' : '<code>/login</code> в <code>claude</code>'}</small>`;
  return `<ol class="csteps">${connectStep('download', 'Движок', engine, 'ai-engines')}${connectStep('shield', 'Доступ', accessChips(), 'ai-access')}${connectStep('code', 'В папке проекта', `${codeBlock(agentCommand(), 'Скопировать команду')}${pairCodeHtml(expired, minutes)}`, 'ai-computer')}${connectStep('check', 'Готово', status)}</ol>`;
}

function agentCommand() {
  const origin = location.origin;
  const code = ai.pair?.code || 'КОД';
  const allow = ai.pairAllow;
  return ai.pairOs === 'win'
    ? `iwr ${origin}/agent.mjs -OutFile $HOME\\prostim-agent.mjs; node $HOME\\prostim-agent.mjs --server ${origin} --code ${code} --dir . --allow ${allow}`
    : `curl -fsSL ${origin}/agent.mjs -o ~/prostim-agent.mjs && node ~/prostim-agent.mjs --server ${origin} --code ${code} --dir . --allow ${allow}`;
}

function pairCodeHtml(expired, minutes) {
  return `<div class="pair-code ${expired && ai.pairError ? 'failed' : ''}"><span>${icon('link')}</span><b>${expired ? '····-····' : escapeHtml(ai.pair.code)}</b><small>${expired ? (ai.pairError ? escapeHtml(ai.pairError) : 'получаем…') : `${minutes} мин`}</small><button class="icon-btn" data-action="new-code" aria-label="${expired && ai.pairError ? 'Попробовать снова' : 'Новый код'}" title="Новый код">${icon('refresh')}</button>${expired && /Плюс/.test(ai.pairError) && !hasPlusNow() ? `<button class="text-link" data-action="plus">${icon('crown')} Плюс</button>` : ''}${navigator.share ? `<button class="icon-btn" data-action="share-command" aria-label="Отправить себе" title="Отправить себе">${icon('share')}</button>` : ''}</div>`;
}

function codeBlock(text, label = 'Скопировать') {
  return `<div class="code-block"><pre>${escapeHtml(text)}</pre><button class="icon-btn" data-action="copy" data-copy="${escapeHtml(text)}" aria-label="${label}">${icon('doc')}</button></div>`;
}

function renderConnect(method = '') {
  const active = connectMethod(method);
  const [badgeFor, badge] = connectBadge[deviceKind()];
  const extras = connectExtras.filter(([id]) => id === 'github' || (id === 'folder' && typeof window.showDirectoryPicker === 'function'));
  const picker = `<div class="way-grid">${connectWays.map(([id, iconName, title, text]) => `<a class="way ${id === active ? 'on' : ''}" href="#/ai/connect/${id}" ${id === active ? 'aria-current="page"' : ''}><span class="way-mark">${icon(iconName)}</span><b>${title}</b><small>${text}</small>${id === badgeFor ? `<em>${badge}</em>` : ''}</a>`).join('')}</div><div class="way-extras">${extras.map(([id, iconName, title]) => `<a class="link-pill ${id === active ? 'on' : ''}" href="#/ai/connect/${id}">${icon(iconName)}${title}</a>`).join('')}</div>`;
  let body = '';
  if (active === 'box') {
    body = boxPageHtml();
  } else if (active === 'folder') {
    body = `<section class="block"><div class="connect-sub"><h2 class="block-title">${icon('folder')} Папка в браузере</h2></div><p class="cstep-hint">Chrome и Edge на компьютере · без ИИ-задач</p><div class="hero-actions"><button class="btn btn-primary" data-action="local-folder">${icon('folder')} Выбрать папку</button><button class="btn btn-ghost" data-action="demo-source" data-provider="local">Пример</button></div></section>`;
  } else if (active === 'github') {
    body = `<section class="block"><div class="connect-sub"><h2 class="block-title">${icon('branch')} GitHub</h2></div><form id="github-form" class="form"><input name="repository" type="url" placeholder="https://github.com/автор/проект" aria-label="Адрес публичного репозитория" required><button type="submit" class="btn btn-primary btn-block">${icon('download')} Открыть</button><p id="github-status" class="fine" role="status">Публичный репозиторий · только чтение</p></form></section>`;
  } else if (active === 'cloud') {
    body = `<section class="block"><div class="connect-sub"><h2 class="block-title">${icon('drive')} Google Drive и Яндекс Диск</h2></div><p class="cstep-hint">Скоро. Пока — синхронизированная папка на компьютере</p><div class="hero-actions"><button class="btn btn-ghost" data-action="demo-source" data-provider="google">${icon('drive')} Пример Drive</button><button class="btn btn-ghost" data-action="demo-source" data-provider="yandex">${icon('cloud')} Пример Яндекс</button></div></section>`;
  } else if (!online) {
    body = `<div class="note">${icon('lock')}<p>Агент подключается к серверу dotop. Открой опубликованный сайт или запусти <code>npm start</code>.</p></div>`;
  } else if (!me) {
    body = `<div class="narrow-block">${loginCard('Устройство привязывается к твоему аккаунту')}</div>`;
  } else {
    const expired = !ai.pair || ai.pair.expiresAt < Date.now();
    const minutes = ai.pair ? Math.max(0, Math.round((ai.pair.expiresAt - Date.now()) / 60000)) : 0;
    const status = ai.paired
      ? `<div class="pair-status ok">${icon('check')}<div><b>«${escapeHtml(ai.paired.name)}» подключён</b></div><a class="btn btn-primary btn-sm" href="#/ai">К проектам</a></div>`
      : `<div class="pair-status"><span class="dots"><i></i><i></i><i></i></span><div><b>Ждём устройство</b></div></div>`;
    body = active === 'phone' ? phoneSetupHtml(expired, minutes, status) : computerSetupHtml(expired, minutes, status);
  }
  // Own keys work from any device and from the cloud PC: DeepSeek, Gemini and a model of one's own need no program.
  const models = active === 'pc' || active === 'phone' ? `${cloudCardHtml()}${ownKeysHtml()}` : active === 'box' ? ownKeysHtml() : '';
  return `<div class="page connect">${aiNav('connect')}<div class="connect-head"><h1 class="page-title">Подключить</h1><a class="help-q big" href="#/help/ai-how" aria-label="Справка">${icon('question')}</a></div>${picker}${body}${models}</div>`;
}

async function ensurePairCode(force = false) {
  if (!online || !me) return;
  if (!force && ai.pair && ai.pair.expiresAt > Date.now() + 60000) return;
  if (ai.pairLoading || (!force && failedLately('pair'))) return;
  ai.pairLoading = true;
  try {
    ai.pair = await apiCall('POST', '/api/devices/pair-code');
    ai.pairError = '';
    noteFailure('pair', false);
    if (force) ai.paired = null;
  } catch (error) {
    // Shown in place of the code (with a way to retry), not as a toast that every render would repeat.
    ai.pairError = error.message;
    ai.pair = null;
    noteFailure('pair', true);
  } finally {
    ai.pairLoading = false;
  }
  if (route().section === 'ai' && ['connect', 'connections'].includes(route().page)) renderKeepingInput();
}

const engineSignature = device => device ? `${device.online}|${device.version}|${(device.engines || []).map(engine => `${engine.id}:${engine.ok}`).join(',')}` : '';

let workspacesAsked = 0;
async function refreshWorkspaces() {
  if (!online || !me) return;
  workspacesAsked += 1;
  ai.workspacesLoading = true;
  // When the list was asked for, not when it came: renderAiHub compares a list that came (workspacesListedAt)
  // with the moment the cloud PC came online.
  const askedAt = Date.now();
  try {
    const { workspaces } = await apiCall('GET', '/api/workspaces');
    ai.workspaces = workspaces;
    ai.workspacesAt = askedAt;
    ai.workspacesListedAt = askedAt;
    for (const workspace of workspaces) {
      const detail = ai.details.get(workspace.id);
      if (!detail) continue;
      // The composer depends on the computer: online or not, and which engines it has.
      const before = engineSignature(detail.device);
      Object.assign(detail, { device: workspace.device, branch: workspace.branch, dirty: workspace.dirty, present: workspace.present, name: workspace.name, isGit: workspace.isGit, remote: workspace.remote, role: workspace.role });
      if (before !== engineSignature(detail.device)) detail.engineChanged = true;
    }
  } catch {
    // A failed list waits like any failed request before the next render asks again.
    ai.workspacesAt = Date.now();
  }
  ai.workspacesLoading = false;
  const current = route();
  // The open project is gone (its computer was unlinked, access was closed): its page says so instead of the old copy.
  if (current.section === 'ai' && current.page === 'w' && current.extra && ai.workspaces.length >= 0 && !ai.workspaces.some(workspace => workspace.id === current.extra) && ai.details.has(current.extra)) {
    ai.details.delete(current.extra);
    ai.errors.set(current.extra, 'Проекта больше нет в твоём списке: компьютер отвязан или доступ закрыт');
  }
  if (current.section === 'ai' && ['connect', 'connections'].includes(current.page) && connectMethod(current.extra) === 'box') loadBox(true);
  if (current.section === 'ai' && current.page !== 'editor') {
    const detail = current.page === 'w' ? ai.details.get(current.extra) : null;
    if (detail?.engineChanged && !current.more) { detail.engineChanged = false; renderKeepingInput(); }
    else if (current.page === 'w') updateWorkspaceHead(current.extra); else renderKeepingInput();
  }
  // Open sheets that show computers: the new-project guide and the post's «Код и ИИ».
  if (layer?.open && layer.dataset.kind === 'guide' && guideDraft && !guideBusy && guideComputers() !== guideShown) drawGuide();
  if (modal.open && dialogContext?.kind === 'project' && dialogContext.id) rerenderHub(dialogContext.id);
  if (modal.open && dialogContext?.kind === 'engines' && dialogContext.id) openEngines(dialogContext.id);
  if (modal.open && dialogContext?.kind === 'engine-picker' && dialogContext.id) openEnginePicker(dialogContext.id);
}

// Every answer re-renders the page, and a render asks for what is missing: a request that failed must
// not be sent again by that render, or one error becomes an endless stream of requests that freezes
// the page. A failed request is repeated by a button or after a pause.
const RETRY_PAUSE = 20000;
const failedLately = key => Date.now() - (ai.failedAt.get(key) || 0) < RETRY_PAUSE;
function noteFailure(key, failed) {
  if (failed) ai.failedAt.set(key, Date.now()); else ai.failedAt.delete(key);
}

async function loadWorkspace(id, { force = false } = {}) {
  if (!online || !me || ai.loading.has(id) || (ai.details.has(id) && !force)) return;
  if (!force && failedLately(`workspace:${id}`)) return;
  ai.loading.add(id);
  try {
    const chat = ai.chat?.[id];
    const { workspace } = await apiCall('GET', `/api/workspaces/${encodeURIComponent(id)}${chat && chat !== 'new' ? `?chat=${encodeURIComponent(chat)}` : ''}`);
    ai.details.set(id, workspace);
    if (ai.chat?.[id] !== 'new') ai.chat = { ...(ai.chat || {}), [id]: workspace.chat || '' };
    ai.errors.delete(id);
    noteFailure(`workspace:${id}`, false);
  } catch (error) {
    ai.errors.set(id, error.message);
    noteFailure(`workspace:${id}`, true);
  } finally {
    ai.loading.delete(id);
  }
  const current = route();
  if (current.section === 'ai' && current.page === 'w' && current.extra === id) {
    renderKeepingInput();
    if (!current.more && ai.details.get(id)?.tasks?.length) scrollRunsToEnd();
  }
}

async function loadTree(id, force = false) {
  if (ai.trees.has(id) && !force) return;
  ai.trees.set(id, { loading: true });
  try {
    ai.trees.set(id, await apiCall('GET', `/api/workspaces/${encodeURIComponent(id)}/tree`));
  } catch (error) {
    ai.trees.set(id, { error: error.message });
  }
  const current = route();
  if (current.section === 'ai' && current.extra === id) renderKeepingInput();
}

async function loadGit(id, force = false) {
  const known = ai.git.get(id);
  if (!force && known && (known.loading || !known.error || failedLately(`git:${id}`))) return;
  ai.git.set(id, { loading: true });
  try {
    ai.git.set(id, await apiCall('GET', `/api/workspaces/${encodeURIComponent(id)}/git`));
    noteFailure(`git:${id}`, false);
  } catch (error) {
    ai.git.set(id, { error: error.message });
    noteFailure(`git:${id}`, true);
  }
  const current = route();
  if (current.section === 'ai' && current.extra === id && current.more === 'changes') renderKeepingInput();
}

async function openWorkspaceFile(id, path) {
  ai.file = { id, path, loading: true };
  if (route().more !== 'files') go(`#/ai/w/${encodeURIComponent(id)}/files`); else renderKeepingInput();
  try {
    const file = await apiCall('GET', `/api/workspaces/${encodeURIComponent(id)}/file?path=${encodeURIComponent(path)}`);
    if (ai.file?.path === path) ai.file = { id, ...file, original: file.content };
  } catch (error) {
    if (ai.file?.path === path) ai.file = { id, path, error: error.message };
  }
  renderKeepingInput();
}

function canRun(detail) {
  return detail && (detail.role === 'owner' || detail.role === 'run');
}

function allowedModes(detail) {
  const ceiling = ['read', 'edit', 'full'].indexOf(detail?.device?.allow || 'edit');
  return ['read', 'edit', 'full'].filter((mode, index) => index <= ceiling && (mode !== 'full' || detail.role === 'owner'));
}

function treeHtml(id) {
  const tree = ai.trees.get(id);
  if (!tree || tree.loading) return '<div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div>';
  if (tree.error) return `<div class="tree-error">${escapeHtml(tree.error)}<button class="text-link" data-action="refresh-tree" data-id="${escapeHtml(id)}">Повторить</button></div>`;
  const filter = ai.treeFilter.trim().toLowerCase();
  const entries = tree.entries || [];
  const visible = entries.filter(entry => {
    if (filter) return !entry.dir && entry.path.toLowerCase().includes(filter);
    const parent = entry.path.split('/').slice(0, -1);
    return parent.every((_, index) => ai.expanded.has(`${id}:${parent.slice(0, index + 1).join('/')}`));
  }).slice(0, 600);
  const rows = visible.map(entry => {
    const depth = filter ? 0 : entry.path.split('/').length - 1;
    const name = filter ? entry.path : entry.path.split('/').pop();
    const open = ai.expanded.has(`${id}:${entry.path}`);
    return entry.dir
      ? `<button class="tree-row dir ${open ? 'open' : ''}" style="--d:${depth}" data-action="tree-dir" data-id="${escapeHtml(id)}" data-path="${escapeHtml(entry.path)}">${icon(open ? 'chevronDown' : 'chevronRight')}<span>${escapeHtml(name)}</span></button>`
      : `<button class="tree-row ${ai.file?.path === entry.path ? 'active' : ''}" style="--d:${depth}" data-action="ws-file" data-id="${escapeHtml(id)}" data-path="${escapeHtml(entry.path)}">${icon(fileIcon(entry.path))}<span>${escapeHtml(name)}</span></button>`;
  }).join('');
  return `<label class="tree-search">${icon('search')}<input name="tree-filter" placeholder="Найти файл" value="${escapeHtml(ai.treeFilter)}" autocomplete="off" aria-label="Найти файл"></label><div class="tree">${rows || '<p class="muted-line">Пусто</p>'}${tree.truncated ? '<p class="fine">Показаны первые 4000 файлов</p>' : ''}</div>`;
}

function fileViewerHtml(detail) {
  const file = ai.file?.id === detail.id ? ai.file : null;
  if (!file) return `<div class="viewer-empty">${icon('doc')}<p>Выбери файл, чтобы посмотреть или поправить его</p></div>`;
  const editable = canRun(detail) && detail.device?.allow !== 'read' && typeof file.content === 'string';
  const dirty = editable && file.content !== file.original;
  let content;
  if (file.loading) content = '<div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div>';
  else if (file.error) content = `<p class="tree-error">${escapeHtml(file.error)}</p>`;
  else if (file.binary) content = '<p class="muted-line">Двоичный файл — здесь не показать</p>';
  else if (file.tooLarge) content = '<p class="muted-line">Файл больше 600 КБ — открой его на компьютере</p>';
  else content = `<textarea class="ws-editor" name="ws-file-editor" spellcheck="false" aria-label="Содержимое ${escapeHtml(file.path)}" ${editable ? '' : 'readonly'}>${escapeHtml(file.content)}</textarea>`;
  return `<div class="viewer"><div class="viewer-head"><button class="icon-btn compact-only" data-action="close-ws-file" aria-label="К файлам">${icon('chevronLeft')}</button><span class="file-name">${escapeHtml(file.path)}</span>${dirty ? `<button class="btn btn-primary btn-xs" data-action="save-ws-file">${icon('check')} Сохранить</button>` : editable ? '<small class="tag">можно править</small>' : '<small class="tag">чтение</small>'}</div>${content}</div>`;
}

function changesHtml(id) {
  const git = ai.git.get(id);
  if (!git || git.loading) return '<div class="loading-line"><span class="dots"><i></i><i></i><i></i></span></div>';
  if (git.error) return `<div class="tree-error">${escapeHtml(git.error)}<button class="text-link" data-action="refresh-git" data-id="${escapeHtml(id)}">Повторить</button></div>`;
  if (!git.isGit) return emptyState('branch', 'Папка без Git', '', 'Изменения видны в шагах задач. Чтобы видеть diff и историю, выполни в папке <code>git init</code>.');
  const filesList = git.files.length ? `<ul class="file-list">${git.files.map(file => `<li><b class="fs fs-${escapeHtml(file.status.replace(/\?/g, 'n'))}">${escapeHtml(file.status)}</b><button class="text-link inline" data-action="ws-file" data-id="${escapeHtml(id)}" data-path="${escapeHtml(file.path)}">${escapeHtml(file.path)}</button></li>`).join('')}</ul>` : '<p class="muted-line">Нет незакоммиченных изменений</p>';
  const log = git.log?.length ? `<h3 class="sheet-sub">Последние коммиты</h3><ul class="commit-list">${git.log.map(commit => `<li><code>${escapeHtml(commit.hash)}</code><span>${escapeHtml(commit.subject)}</span><small>${escapeHtml(commit.when)}</small></li>`).join('')}</ul>` : '';
  const remote = git.remote || ai.details.get(id)?.remote || '';
  return `<div class="changes"><div class="changes-head"><span>${icon('branch')} ${escapeHtml(git.branch || 'ветка')}</span>${remote ? externalLink(remote, 'repo-link', `${icon('external')}${escapeHtml(remote.replace(/^https:\/\//, ''))}`) : ''}<button class="icon-btn git-refresh" data-action="refresh-git" data-id="${escapeHtml(id)}" aria-label="Обновить" title="Обновить">${icon('refresh')}</button></div>${filesList}${git.diff ? unifiedDiffHtml(git.diff) : ''}${log}</div>`;
}

function accessHtml(detail) {
  if (detail.role !== 'owner') return emptyState('users', 'Доступ настраивает владелец', '', `Проект открыл @${escapeHtml(detail.ownerHandle)}`);
  const shares = detail.shares?.length
    ? detail.shares.map(share => `<div class="person-row">${avatar(share)}<span class="person-text"><b>${escapeHtml(share.name)}</b><small>@${escapeHtml(share.handle)} · ${share.role === 'run' ? 'ставит задачи' : 'смотрит'}</small></span><button class="icon-btn" data-action="remove-share" data-id="${escapeHtml(detail.id)}" data-handle="${escapeHtml(share.handle)}" aria-label="Закрыть доступ">${icon('close')}</button></div>`).join('')
    : '<p class="muted-line">Пока доступ только у тебя</p>';
  return `<div class="access"><form id="share-form" class="share-form" data-id="${escapeHtml(detail.id)}"><label class="handle-field"><span>@</span><input name="handle" placeholder="ник" maxlength="21" autocomplete="off" autocapitalize="none" aria-label="Ник пользователя" required></label><select name="role" aria-label="Права"><option value="view">Смотреть</option><option value="run">Ставить задачи</option></select><button class="btn btn-primary btn-sm" type="submit">Открыть</button></form><div class="share-list">${shares}</div><p class="fine">Задачи от приглашённых выполняются на твоём компьютере и расходуют твой лимит Claude или Codex. Полный доступ — только для тебя. Для открытого публичного доступа подключай движок через API-ключ по условиям провайдера.</p><h3 class="sheet-sub">Компьютер</h3><div class="device-row">${icon('code')}<span><b>${escapeHtml(detail.device?.name || 'Компьютер')}</b><small>${escapeHtml(detail.device?.platform || '')} · предел: ${escapeHtml(modeNames[detail.device?.allow] || '')} · ${lastSeenText(detail.device)}</small></span><button class="btn btn-ghost btn-xs" data-action="revoke-device" data-id="${escapeHtml(detail.device?.id || '')}">Отвязать</button></div></div>`;
}

/* The engine of a task: where it runs and, in the cloud, which model and how hard it thinks */

// DeepSeek, Gemini and a model of one's own in the cloud of dotop, and models on the computer itself (Ollama,
// LM Studio, an address given to the agent): the agent runs them in its own loop of tools (agent 0.15.0).
const chatProviderOf = id => (/^cloud-(deepseek|gemini|custom)$/.exec(String(id || '')) || [])[1] || '';
const LOCAL_API_ENGINES = ['ollama', 'lmstudio', 'api'];
const isApiEngine = id => Boolean(chatProviderOf(id)) || LOCAL_API_ENGINES.includes(id);
const apiEngineNames = { 'cloud-deepseek': 'DeepSeek', 'cloud-gemini': 'Gemini', 'cloud-custom': 'Своя модель', ollama: 'Ollama', lmstudio: 'LM Studio', api: 'Своя модель' };
const isCloudEngine = id => id === 'cloud' || id === 'cloud-gpt' || Boolean(chatProviderOf(id));
const CLOUD_CHOICE_AGENT = '0.7.0';
const effortNames = { low: 'Низкое', medium: 'Среднее', high: 'Высокое', xhigh: 'Очень высокое', max: 'Максимум' };
const effortTicks = { low: 'Низкое', medium: 'Среднее', high: 'Высокое', xhigh: 'Очень высокое', max: 'Максимум' };
const effortHints = { low: 'быстро и дёшево — простые правки', medium: 'обычные задачи', high: 'сложные задачи — по умолчанию', xhigh: 'большие изменения и отладка', max: 'когда важнее всего результат, а не цена' };
const shortModel = name => String(name || '').replace(/^Claude /, '');
// Agents name the cloud «Облако dotop · Claude»; older ones still say «Облако про.стим · Claude».
const cloudEngineLabel = label => String(label || '').replace(/^Облако (dotop|про\.стим) · /, '');

function moneyText(usd) {
  const value = Number(usd) || 0;
  if (!value) return '$0';
  return value < 0.01 ? '<$0.01' : `$${value < 10 ? value.toFixed(2) : Math.round(value)}`;
}

function tokensText(count) {
  const value = Number(count) || 0;
  if (value >= 1e6) return `${(value / 1e6).toFixed(value >= 1e7 ? 0 : 1).replace('.', ',')} млн`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(value >= 1e4 ? 0 : 1).replace('.', ',')} тыс.`;
  return String(value);
}

// What this month in the cloud cost, on our key and on own keys together.
function cloudMonthUsd(cloud = remote?.cloud) {
  return (cloud?.usage || []).reduce((sum, line) => sum + (Number(line.usd) || 0) + (Number(line.ownUsd) || 0), 0);
}

// The choice in the task field is one button: where the task runs and, in the cloud, the model and how
// hard it thinks. The values go with the form as hidden fields.
// GPT through Codex has three levels of reasoning (the Responses API); Claude has all five.
const effortLevels = engine => engine === 'cloud-gpt' ? ['low', 'medium', 'high'] : Object.keys(effortNames);

function effortOf(detail, engine) {
  const levels = effortLevels(engine);
  const chosen = ai.effort?.[detail.id];
  if (levels.includes(chosen)) return chosen;
  return effortNames[chosen] && levels.length < 5 ? levels[levels.length - 1] : 'high';
}

function cloudChoiceOf(detail, engine) {
  const models = engine === 'cloud' ? remote?.cloud?.models || [] : [];
  const fresh = agentAtLeast(detail.device?.version, CLOUD_CHOICE_AGENT);
  const model = models.some(item => item.id === ai.model?.[detail.id]) ? ai.model[detail.id] : models[0]?.id || '';
  const effort = effortOf(detail, engine);
  return { models, fresh, model, effort, levels: effortLevels(engine), modelName: models.find(item => item.id === model)?.name || '' };
}

// Claude Code and Codex on the computer's own account: from agent 0.9.0 they list their models (Codex — with
// the levels each one has), and the task asks the program for the chosen ones. «Как в Claude Code» leaves the
// model to the program's own settings. The choice is kept per folder and engine.
const LOCAL_TUNE_AGENT = '0.9.0';
const isLocalTunable = id => id === 'claude' || id === 'codex' || isApiEngine(id);
const tuneKey = (workspaceId, engine) => isLocalTunable(engine) ? `${workspaceId}|${engine}` : workspaceId;
const reportedEngine = (detail, engine) => (detail.device?.engines || []).find(item => item.id === engine);
const programName = engine => engine === 'codex' ? 'Codex' : apiEngineNames[engine] || 'Claude Code';
const onCloudPc = detail => detail.device?.platform === 'dotop-cloud';

function tunable(detail, engine) {
  if (isApiEngine(engine)) return (reportedEngine(detail, engine)?.models || []).length > 0;
  if (isCloudEngine(engine)) return agentAtLeast(detail.device?.version, CLOUD_CHOICE_AGENT);
  return isLocalTunable(engine) && Array.isArray(reportedEngine(detail, engine)?.models);
}

function localChoiceOf(detail, engine) {
  const reported = reportedEngine(detail, engine) || {};
  const key = tuneKey(detail.id, engine);
  const listed = reported.models || [];
  const current = listed.find(item => item.id === reported.model);
  // A model of the agent's own loop has no «program settings» to fall back on: its first model is the default.
  const api = isApiEngine(engine);
  const models = api ? listed : [{ id: '', name: `Как в ${programName(engine)}`, note: reported.model ? `сейчас ${current?.name || reported.model}` : 'из настроек программы', efforts: current?.efforts || [] }, ...listed];
  const model = models.some(item => item.id === ai.model?.[key]) ? ai.model[key] : api ? (models.some(item => item.id === reported.model) ? reported.model : models[0]?.id || '') : '';
  const picked = models.find(item => item.id === model);
  const levels = engine === 'claude' ? reported.efforts || [] : api ? (picked?.efforts?.length ? picked.efforts : reported.efforts || []) : picked?.efforts?.length ? picked.efforts : reported.efforts?.length ? reported.efforts : ['low', 'medium', 'high'];
  const chosen = ai.effort?.[key];
  // A level the model does not have becomes the strongest one below it; nothing chosen — what the program runs.
  const below = effortNames[chosen] ? levels.filter(level => Object.keys(effortNames).indexOf(level) <= Object.keys(effortNames).indexOf(chosen)).pop() : '';
  const effort = levels.includes(chosen) ? chosen : below || (levels.includes(reported.effort) ? reported.effort : levels.includes('high') ? 'high' : levels[levels.length - 1] || '');
  return { models, fresh: true, local: true, model, effort, levels, modelName: model ? picked?.name || model : '' };
}

const tuneChoiceOf = (detail, engine) => isLocalTunable(engine) ? localChoiceOf(detail, engine) : cloudChoiceOf(detail, engine);

function tuneLevels(workspaceId, engine) {
  const detail = ai.details.get(workspaceId);
  return detail && isLocalTunable(engine) ? localChoiceOf(detail, engine).levels : effortLevels(engine);
}

// GPT in the cloud: the model is the one the server runs (or Codex picks); its name and price come with the prices.
function gptModelInfo() {
  const line = (remote?.cloud?.prices || []).find(item => !/^Claude/i.test(item.name || ''));
  return { name: line?.name && line.name !== 'GPT (Codex)' ? line.name : 'GPT · Codex', input: line?.input, output: line?.output };
}

// The task field has two buttons for the engine: the first says where the task runs (this computer or the
// cloud, Claude or GPT); the second, only in the cloud, picks that engine's model and how hard it thinks,
// with a slider, right above the field. The values go with the form as hidden fields.
function enginePickerHtml(detail, engines, engine) {
  const current = engines.find(item => item.id === engine) || engines[0];
  const inCloud = isCloudEngine(engine);
  const choice = tunable(detail, engine) ? tuneChoiceOf(detail, engine) : null;
  const label = !current ? 'Демо' : inCloud ? `Облако · ${cloudEngineLabel(current.label)}` : current.label;
  const hidden = `<input type="hidden" name="task-engine" value="${escapeHtml(current?.id || 'demo')}">${choice ? `${choice.model ? `<input type="hidden" name="task-model" value="${escapeHtml(choice.model)}">` : ''}${choice.effort ? `<input type="hidden" name="task-effort" value="${escapeHtml(choice.effort)}">` : ''}` : ''}`;
  const tune = choice ? tuneChipHtml(detail, engine, choice) : '';
  return `${hidden}<span class="engine-pair"><button type="button" class="engine-chip ${inCloud ? 'cloud' : ''}" data-action="engine-pick" data-id="${escapeHtml(detail.id)}" aria-label="Где выполнить задачу: ${escapeHtml(label)}">${icon(inCloud ? 'cloud' : 'monitor')}<span>${escapeHtml(label)}</span>${icon('chevronDown')}</button>${tune}${inCloud ? usageChipHtml() : ''}</span>`;
}

function tuneMeterHtml(levels, effort) {
  if (!levels.length) return '';
  const at = levels.indexOf(effort);
  return `<span class="tune-meter" aria-hidden="true">${levels.map((key, index) => `<i class="${index <= at ? 'lit' : ''}"></i>`).join('')}</span>`;
}

function tuneChipHtml(detail, engine, choice) {
  const name = engine === 'cloud-gpt' ? 'GPT' : choice.local ? choice.modelName || programName(engine) : shortModel(choice.modelName) || 'Claude';
  const open = ai.tuneOpen === detail.id;
  const level = effortNames[choice.effort] ? `, ${effortNames[choice.effort].toLowerCase()}` : '';
  return `<button type="button" class="tune-chip ${open ? 'open' : ''}" data-action="tune-pick" data-id="${escapeHtml(detail.id)}" aria-expanded="${open}" aria-haspopup="dialog" aria-label="Модель и рассуждения: ${escapeHtml(name)}${escapeHtml(level)}"><b>${escapeHtml(name)}</b>${tuneMeterHtml(choice.levels, choice.effort)}${icon('chevronUp')}</button>`;
}

// The slider of the levels an engine (or its model) has, with the chosen one lit.
function tuneEffortHtml(id, engine, levels, effort) {
  if (!levels.length) return '';
  const at = Math.max(0, levels.indexOf(effort));
  const fill = levels.length > 1 ? (at / (levels.length - 1)) * 100 : 100;
  return `<div class="tune-effort"><div class="tune-effort-head"><b>Рассуждения</b><span class="tune-value" data-tune-value>${effortNames[effort]}</span></div><input class="tune-range" type="range" name="tune-effort" data-id="${id}" data-engine="${escapeHtml(engine)}" min="0" max="${levels.length - 1}" step="1" value="${at}" style="--fill:${fill}%" aria-label="Уровень рассуждений" aria-valuetext="${escapeHtml(effortNames[effort])}"><div class="tune-ticks" style="--n:${levels.length}">${levels.map((key, index) => `<button type="button" class="${index === at ? 'on' : ''}" style="--i:${index}" data-action="tune-effort" data-id="${id}" data-engine="${escapeHtml(engine)}" data-effort="${key}" aria-label="${effortNames[key]}">${effortTicks[key]}</button>`).join('')}</div><small class="tune-note" data-tune-hint>${escapeHtml(effortHintLine(effort))}</small></div>`;
}

// The panel above the task field: the models of the chosen engine and a slider for the reasoning.
function tunePopHtml(detail, engine) {
  if (ai.tuneOpen !== detail.id || !tunable(detail, engine)) return '';
  const id = escapeHtml(detail.id);
  const close = `<button type="button" class="icon-btn tune-close" data-action="tune-close" aria-label="Закрыть">${icon('close')}</button>`;
  if (isLocalTunable(engine)) {
    const choice = localChoiceOf(detail, engine);
    const models = `<div class="tune-models list" role="radiogroup" aria-label="Модель ${programName(engine)}">${choice.models.map(item => `<button type="button" role="radio" aria-checked="${item.id === choice.model}" class="tune-model ${item.id === choice.model ? 'on' : ''}" data-action="tune-model" data-id="${id}" data-engine="${escapeHtml(engine)}" data-model="${escapeHtml(item.id)}"><b>${escapeHtml(item.name)}</b>${item.note ? `<small>${escapeHtml(item.note)}</small>` : ''}${item.id === choice.model ? `<i class="tune-check">${icon('check')}</i>` : ''}</button>`).join('')}</div><small class="tune-note">${chatProviderOf(engine) ? (/свой ключ|ключ владельца/.test(reportedEngine(detail, engine)?.label || '') ? 'Расход — по твоему ключу, по ценам провайдера' : 'Расход — из облака dotop: Плюс, потом баланс') : isApiEngine(engine) ? 'Модель работает на этом компьютере — бесплатно, без облака' : `Расход — по подписке или ключу, с которым ${programName(engine)} вошёл ${onCloudPc(detail) ? 'на облачном ПК' : 'на компьютере'}`}</small>`;
    return `<div class="tune-pop" role="dialog" aria-label="Модель и рассуждения"><div class="tune-head">${icon(engine === 'codex' ? 'code' : 'sparkle')}<b>${programName(engine)}</b><small>${chatProviderOf(engine) ? 'облако dotop' : onCloudPc(detail) ? 'облачный ПК · твой аккаунт' : `на компьютере «${escapeHtml(detail.device?.name || '')}»`}</small>${close}</div>${models}${tuneEffortHtml(id, engine, choice.levels, choice.effort)}</div>`;
  }
  const choice = cloudChoiceOf(detail, engine);
  const kind = model => model.includes('opus') ? 'самая сильная' : model.includes('sonnet') ? 'быстрее и дешевле' : 'для простых задач';
  const gpt = gptModelInfo();
  const models = engine === 'cloud'
    ? (choice.models.length ? `<div class="tune-models" role="radiogroup" aria-label="Модель Claude">${choice.models.map(item => `<button type="button" role="radio" aria-checked="${item.id === choice.model}" class="tune-model ${item.id === choice.model ? 'on' : ''}" data-action="tune-model" data-id="${id}" data-model="${escapeHtml(item.id)}"><b>${escapeHtml(shortModel(item.name))}</b><small>${kind(item.id)}</small><em>$${item.input} / $${item.output}</em>${item.id === choice.model ? `<i class="tune-check">${icon('check')}</i>` : ''}</button>`).join('')}</div><small class="tune-note">Цена за миллион токенов: вход / выход${choice.models[0]?.own ? ' — по твоему ключу, у Anthropic' : ''}</small>` : '<small class="tune-note">Модель выбирает Claude Code — по твоему ключу</small>')
    : `<div class="tune-models one"><span class="tune-model on static"><b>${escapeHtml(gpt.name)}</b><small>модель облака dotop</small>${gpt.input !== undefined ? `<em>$${gpt.input} / $${gpt.output}</em>` : ''}</span></div>`;
  return `<div class="tune-pop" role="dialog" aria-label="Модель и рассуждения"><div class="tune-head">${icon(engine === 'cloud' ? 'sparkle' : 'code')}<b>${engine === 'cloud' ? 'Claude' : 'GPT'}</b><small>облако dotop</small>${close}</div>${models}${tuneEffortHtml(id, engine, choice.levels, choice.effort)}</div>`;
}

const effortHintLine = effort => `${effortHints[effort].replace(/^./, letter => letter.toUpperCase())}. Выше — дольше думает и дороже задача.`;

function toggleTune(workspaceId, open = ai.tuneOpen !== workspaceId) {
  const was = ai.tuneOpen;
  ai.tuneOpen = open ? workspaceId : null;
  if (was === ai.tuneOpen) return;
  if (!open) {
    document.querySelector?.('.tune-pop')?.remove?.();
    document.querySelectorAll?.('.tune-chip').forEach(chip => { chip.classList?.remove('open'); chip.setAttribute?.('aria-expanded', 'false'); });
    return;
  }
  renderKeepingInput();
}

function chooseTuneModel(workspaceId, model, engine = '') {
  ai.model = { ...(ai.model || {}), [tuneKey(workspaceId, engine)]: model || '' };
  renderKeepingInput();
}

// The slider moves without redrawing the page: the label, hint, chip and hidden field follow it.
function setTuneEffort(workspaceId, engine, effort) {
  const levels = tuneLevels(workspaceId, engine);
  if (!levels.includes(effort)) return;
  ai.effort = { ...(ai.effort || {}), [tuneKey(workspaceId, engine)]: effort };
  const at = levels.indexOf(effort);
  const form = document.querySelector?.(`#task-form[data-id="${workspaceId}"]`);
  if (!form) return;
  const range = form.querySelector?.('.tune-range');
  if (range) {
    if (Number(range.value) !== at) range.value = String(at);
    range.style?.setProperty?.('--fill', `${levels.length > 1 ? (at / (levels.length - 1)) * 100 : 100}%`);
    range.setAttribute?.('aria-valuetext', effortNames[effort]);
  }
  const value = form.querySelector?.('[data-tune-value]');
  if (value) value.textContent = effortNames[effort];
  const hint = form.querySelector?.('[data-tune-hint]');
  if (hint) hint.textContent = effortHintLine(effort);
  form.querySelectorAll?.('.tune-ticks button').forEach((button, index) => button.classList?.toggle('on', index === at));
  const meter = form.querySelector?.('.tune-chip .tune-meter');
  if (meter) meter.outerHTML = tuneMeterHtml(levels, effort);
  const hidden = form.querySelector?.('input[name="task-effort"]');
  if (hidden) hidden.value = effort;
}

// The picker: on the computer or in the cloud, Claude or GPT, and what the cloud cost this month. The model and
// the reasoning are chosen with the second button in the task field.
function openEnginePicker(workspaceId) {
  const detail = ai.details.get(workspaceId);
  if (!detail) return;
  const all = detail.device?.engines || [];
  const ready = all.filter(item => item.ok);
  const engine = ready.some(item => item.id === ai.engine[detail.id]) ? ai.engine[detail.id] : ready[0]?.id || 'demo';
  const choice = cloudChoiceOf(detail, 'cloud');
  const attrs = (id, extra = '') => `data-action="engine-choose" data-id="${escapeHtml(workspaceId)}" data-engine="${escapeHtml(id)}" ${extra}`;
  const rowIcon = id => id === 'claude' ? 'sparkle' : id === 'codex' ? 'code' : id === 'demo' ? 'play' : LOCAL_API_ENGINES.includes(id) ? 'box' : id === 'cloud-deepseek' ? 'wand' : id === 'cloud-gemini' ? 'star' : id === 'cloud-custom' ? 'key' : 'cloud';
  const rowNote = item => item.id === 'demo' ? 'показывает шаги без модели' : chatProviderOf(item.id) ? `${(item.models || []).length ? `${(item.models || []).length} ${plural((item.models || []).length, 'модель', 'модели', 'моделей')} · ` : ''}через облако dotop` : isCloudEngine(item.id) ? 'через облако dotop' : LOCAL_API_ENGINES.includes(item.id) ? `${(item.models || []).length} ${plural((item.models || []).length, 'модель', 'модели', 'моделей')} · бесплатно` : 'на этом компьютере';
  const row = item => `<button class="pick-row ${item.id === engine ? 'on' : ''}" ${item.ok ? attrs(item.id) : 'disabled'}>${icon(rowIcon(item.id))}<span><b>${escapeHtml(isCloudEngine(item.id) ? cloudEngineLabel(item.label) : item.label)}</b><small>${item.ok ? escapeHtml(rowNote(item)) : escapeHtml(item.note || 'недоступен')}</small></span>${item.id === engine ? icon('check') : ''}</button>`;
  const local = all.filter(item => !isCloudEngine(item.id));
  const claude = all.find(item => item.id === 'cloud');
  const gpt = all.find(item => item.id === 'cloud-gpt');
  let cloudPart = '';
  if (claude) cloudPart += row(claude);
  if (gpt) cloudPart += row(gpt);
  const chats = all.filter(item => chatProviderOf(item.id));
  cloudPart += chats.map(row).join('');
  const keyLink = chats.some(item => !item.ok && !item.outdated) ? `<small class="pick-note"><a class="text-link inline" href="#/ai/connect/${onCloudPc(detail) ? 'box' : 'pc'}" data-action="close-modal">Добавить свой ключ DeepSeek, Gemini или своей модели</a> — платишь провайдеру сам</small>` : '';
  const cloudNote = (claude?.ok || gpt?.ok) ? (choice.fresh ? '<small class="pick-note">Модель и рассуждения облака — второй кнопкой рядом с полем задачи</small>' : `<small class="pick-note">Выбирать модель и рассуждения можно с агентом ${CLOUD_CHOICE_AGENT} — <button class="text-link inline" data-action="engines-info" data-id="${escapeHtml(workspaceId)}">как обновить</button></small>`) : '';
  // Claude Code and Codex of the computer: the second button holds their model too (agent 0.9.0); on a cloud
  // computer a program without a sign-in leads to «Свои аккаунты».
  const programs = local.filter(item => isLocalTunable(item.id));
  const signIn = programs.some(item => item.login && !item.ok) ? `<small class="pick-note"><a class="text-link inline" href="#/ai/connect/box" data-action="close-modal">Войти своим аккаунтом Claude или ChatGPT</a> — задачи пойдут по твоей подписке</small>` : '';
  const localNote = programs.some(item => item.ok) ? (programs.some(item => item.ok && Array.isArray(item.models)) ? '<small class="pick-note">Модель и рассуждения — второй кнопкой рядом с полем задачи</small>' : `<small class="pick-note">Выбирать модель и рассуждения для ${programs.filter(item => item.ok).map(item => programName(item.id)).join(' и ')} можно с агентом ${LOCAL_TUNE_AGENT} — <button class="text-link inline" data-action="engines-info" data-id="${escapeHtml(workspaceId)}">как обновить</button></small>`) : '';
  const month = remote?.cloud ? `<button class="pick-usage" data-action="cloud-usage">${icon('coins')}<span>Облако в этом месяце</span><b>${moneyText(cloudMonthUsd())}</b>${icon('chevronRight')}</button>` : '';
  showDialog(`<div class="sheet-body engine-picker"><h2 id="modal-title">Чем выполнить задачу</h2>${local.length ? `<h3 class="set-title">На компьютере «${escapeHtml(detail.device?.name || '')}»</h3><div class="pick-list">${local.map(row).join('')}</div>${localNote}${signIn}` : ''}${cloudPart ? `<h3 class="set-title">Облако dotop</h3><div class="pick-list">${cloudPart}</div>${cloudNote}${keyLink}` : ''}${month}<div class="pick-foot"><button class="btn btn-ghost btn-sm" data-action="engines-info" data-id="${escapeHtml(workspaceId)}">${icon('question')} Почему не все движки</button><button class="btn btn-primary btn-sm" data-action="close-modal">Готово</button></div></div>`, { kind: 'engine-picker', id: workspaceId });
}

// Picking where the task runs closes the picker; in the cloud the second button then holds the model.
function chooseEngine(workspaceId, engine, model) {
  ai.engine[workspaceId] = engine;
  if (model) ai.model = { ...(ai.model || {}), [workspaceId]: model };
  const detail = ai.details.get(workspaceId);
  if (!detail || !tunable(detail, engine)) ai.tuneOpen = null;
  closeAnimated();
  renderKeepingInput();
}

function usageChipHtml() {
  const cloud = remote?.cloud;
  if (!cloud) return '';
  return `<button type="button" class="cloud-chip" data-action="cloud-usage" title="Расход облака, цены и баланс">${icon('coins')}<span>${moneyText(cloudMonthUsd(cloud))}</span></button>`;
}

function composerHtml(detail) {
  if (!canRun(detail)) return '<p class="composer-note">У тебя доступ только на просмотр</p>';
  const modes = allowedModes(detail);
  if (!modes.includes(ai.mode)) ai.mode = modes.includes('edit') ? 'edit' : modes[0];
  const engines = (detail.device?.engines || []).filter(engine => engine.ok);
  const engine = ai.engine[detail.id] || engines[0]?.id || 'demo';
  const notReady = (detail.device?.engines || []).filter(item => !item.ok && item.note);
  const post = projects().find(project => project.workspaceId === detail.id && isMine(project.handle));
  const publish = post && ai.mode !== 'read' ? `<label class="to-update ${ai.publish?.[detail.id] ? 'on' : ''}" title="Когда задача закончится, результат станет обновлением поста, подписчики получат уведомление"><input type="checkbox" name="task-publish" ${ai.publish?.[detail.id] ? 'checked' : ''}>${icon('bell')}<span>В обновления «${escapeHtml(post.title)}»</span></label>` : '';
  return `<form id="task-form" class="task-composer" data-id="${escapeHtml(detail.id)}">${tunePopHtml(detail, engine)}${publish}${taskFilesHtml(detail)}<textarea name="task-prompt" rows="1" maxlength="8000" placeholder="Что сделать в проекте?" aria-label="Задача для ИИ" required>${escapeHtml(ai.draft)}</textarea><div class="composer-row"><div class="mode-pick" role="radiogroup" aria-label="Режим">${modes.map(mode => `<label title="${escapeHtml(modeHints[mode])}"><input type="radio" name="task-mode" value="${mode}" ${mode === ai.mode ? 'checked' : ''}><span>${modeNames[mode]}</span></label>`).join('')}</div>${enginePickerHtml(detail, engines, engine)}<button type="button" class="cbtn engine-why ${(detail.device?.engines || []).some(item => !item.ok) || agentOutdated(detail.device) ? 'has-more' : ''}" data-action="engines-info" data-id="${escapeHtml(detail.id)}" aria-label="Все движки и почему какие-то недоступны" title="Все движки">${icon('question')}</button><span class="composer-end"><span class="composer-tools"><label class="cbtn" aria-label="Прикрепить файлы" title="Файлы, фото, видео, аудио">${icon('clip')}<input class="file-cover" type="file" multiple data-task-files="${escapeHtml(detail.id)}"></label>${voiceButton()}</span><button class="send" type="submit" aria-label="Отправить задачу" ${ai.sending ? 'disabled' : ''}>${icon('send')}</button></span></div>${notReady.length && engine === 'demo' ? `<p class="composer-note">${icon('lock')} ${escapeHtml(notReady[0].note)}${/Свои аккаунты/.test(notReady[0].note) ? ` <button type="button" class="fix-link" data-action="guide-fix" data-href="#/ai/connect/box" data-target=".box-accounts" data-say="Войди здесь">Войти</button>` : ` <button type="button" class="fix-link" data-action="engines-info" data-id="${escapeHtml(detail.id)}">Исправить</button>`}</p>` : ''}</form>`;
}

// Under a task: what a task «в обновления» did, and the ways to bring a finished one to the post. Kept in its
// own box so a status change can redraw it without the whole page.
// Files the task changed (the agent compares the folder before and after; committed files count too).
function taskChangedFiles(task) {
  return (task.events || []).filter(event => event.kind === 'changes').reduce((sum, event) => sum + (event.files?.length || 0), 0);
}

// Whether this task's result is already an update of the post: by hand from the button or by itself.
function taskPublished(task, linked) {
  return (linked?.updates || []).some(update => update.taskId === task.id) || Boolean(task.publishedUpdate && !['nothing', 'skipped', 'pending'].includes(task.publishedUpdate));
}

function turnExtrasHtml(task, detail) {
  const linked = projects().find(project => project.workspaceId === detail.id && isMine(project.handle));
  // «Опубликовать» stays grey until there is something to publish: a task that changed no files, or one
  // already in the updates, has nothing new for the post.
  const changed = taskChangedFiles(task);
  const published = linked ? taskPublished(task, linked) : false;
  const ready = changed > 0 && !published;
  const why = published ? 'Результат этой задачи уже в обновлениях поста' : 'Задача не изменила ни одного файла — публиковать пока нечего';
  const publish = linked && task.status === 'done' && !(task.autoPublish && published) ? `${task.purpose === 'demo' && task.demoUrl && task.demoUrl !== linked.demo ? `<button class="btn btn-grad btn-sm turn-publish" data-action="demo-apply" data-id="${escapeHtml(linked.id)}" data-url="${escapeHtml(task.demoUrl)}">${icon('play')} Поставить веб-демо в пост</button>` : ''}<button class="btn btn-ghost btn-sm turn-publish ${ready ? '' : 'idle'}" data-action="task-to-update" data-id="${escapeHtml(task.id)}" data-project="${escapeHtml(linked.id)}" ${ready ? '' : `disabled aria-disabled="true" title="${escapeHtml(why)}"`}>${icon(published ? 'check' : 'send')}<span>${published ? `Уже в обновлениях «${escapeHtml(linked.title)}»` : `Опубликовать как обновление «${escapeHtml(linked.title)}»`}</span></button>${ready ? '' : `<small class="turn-publish-why">${escapeHtml(why)}</small>`}` : '';
  return `<div class="turn-extras" data-turn-extras="${escapeHtml(task.id)}">${taskCostHtml(task)}${autoPublishHtml(task, linked)}${publish}</div>`;
}

function taskCostHtml(task) {
  // Whose money ran out, at which provider: Claude in the cloud is Anthropic, GPT is OpenAI.
  const gpt = task.engine === 'cloud-gpt';
  const chat = chatProviderOf(task.engine);
  const [provider, console_, other] = chat === 'deepseek' ? ['DeepSeek', 'platform.deepseek.com', 'Claude'] : chat === 'gemini' ? ['Google', 'aistudio.google.com', 'Claude'] : chat ? ['сервиса своей модели', 'сайте сервиса', 'Claude'] : gpt ? ['OpenAI', 'platform.openai.com', 'Claude'] : ['Anthropic', 'console.anthropic.com', 'Codex'];
  const issue = task.cloudIssue === 'credit'
    ? `<p class="run-issue">${icon('coins')}<span><b>У облака dotop закончились деньги у ${provider}.</b> Это не твой баланс и не твой Плюс — счёт сервиса. Пока выбери ${other} или добавь свой ключ API, задача не списала ничего.</span></p>`
    : task.cloudIssue === 'own-credit' ? `<p class="run-issue">${icon('coins')}<span><b>На твоём ключе ${provider} закончились деньги.</b> Пополни баланс на ${console_} или убери ключ в «ИИ-мир → Подключить», чтобы работать через облако dotop.</span></p>` : '';
  const spent = task.cloud;
  if (!spent) return issue;
  const parts = [shortModel(spent.model ? (remote?.cloud?.models || []).find(item => item.id === spent.model)?.name || spent.model : ''), effortNames[task.effort] ? `рассуждения: ${effortNames[task.effort].toLowerCase()}` : '', `${tokensText(spent.input + spent.output)} токенов`].filter(Boolean);
  return `${issue}<button class="run-cost" data-action="cloud-usage">${icon('coins')}<span>${escapeHtml(parts.join(' · '))}</span><b>${moneyText(spent.usd)}${spent.own ? ' · свой ключ' : ''}</b></button>`;
}

function runsHtml(detail) {
  const tasks = ai.chat?.[detail.id] === 'new' ? [] : detail.tasks || [];
  if (!tasks.length) {
    const suggestions = ['Объясни структуру проекта', 'Найди возможные ошибки', 'Напиши README для проекта', 'Что изменилось в последних коммитах?'];
    return `<div class="runs-empty"><span class="ai-orb">${icon('sparkle')}</span><h2>Что сделаем?</h2><p>Агент выполнит задачу на компьютере «${escapeHtml(detail.device?.name || '')}», а шаги появятся здесь.</p><div class="suggestions">${suggestions.map(text => `<button class="suggestion" data-action="prompt-chip" data-text="${escapeHtml(text)}">${escapeHtml(text)}</button>`).join('')}</div></div>`;
  }
  return tasks.map((task, index) => `${chatSwitchHtml(tasks[index - 1], task)}<div class="turn"><div class="turn-prompt"><p>${escapeHtml(task.prompt)}</p>${attachmentsHtml(task.attachments)}<small>${task.handle && !isMine(task.handle) ? `@${escapeHtml(task.handle)} · ` : ''}${escapeHtml(modeNames[task.mode] || '')} · ${clockTime(task.createdAt)}</small></div>${renderRun(task, { canCancel: detail.role === 'owner' || isMine(task.handle), opened: openedFor(task.id), remember: blocks => rememberRun(task, blocks) })}${turnExtrasHtml(task, detail)}</div>`).join('');
}

function renderWorkspace(id, tab = '') {
  if (!online) return `<div class="page">${aiNav('')}<div class="note">${icon('lock')}<p>Проекты с компьютера открываются на сервере dotop.</p></div></div>`;
  if (!me) return `<div class="page">${aiNav('')}<div class="narrow-block">${loginCard('Войди, чтобы открыть проект')}</div></div>`;
  const detail = ai.details.get(id);
  if (!detail) {
    const error = ai.errors.get(id);
    return `<div class="page">${aiNav('')}${error ? emptyState('folder', 'Проект недоступен', '<a class="btn btn-ghost" href="#/ai">К проектам</a>', escapeHtml(error)) : '<div class="loading-line big"><span class="dots"><i></i><i></i><i></i></span></div>'}</div>`;
  }
  // The post tied to this folder: its players' feedback has a tab here, next to the tasks it turns into.
  const post = detail.role === 'owner' ? projects().find(item => item.workspaceId === id && isMine(item.handle)) : null;
  const tabs = [['', 'sparkle', 'Задачи'], ...(post ? [['reviews', 'comment', 'Отзывы']] : []), ['files', 'folder', 'Файлы'], ['changes', 'branch', 'Изменения'], ...(detail.role === 'owner' ? [['access', 'users', 'Доступ']] : [])];
  const active = tabs.some(([key]) => key === tab) ? tab : '';
  const base = `#/ai/w/${encodeURIComponent(id)}`;
  const tabBar = `<nav class="ws-nav" aria-label="Разделы проекта">${tabs.map(([key, iconName, label]) => `<a href="${base}${key ? `/${key}` : ''}" class="${key === active ? 'on' : ''}" ${key === active ? 'aria-current="page"' : ''}>${icon(iconName)}<span>${label}</span></a>`).join('')}</nav>`;
  let content;
  if (active === 'files') content = `<div class="files-layout ${ai.file?.id === id ? 'has-file' : ''}"><aside class="files-tree">${treeHtml(id)}</aside><section class="files-view">${fileViewerHtml(detail)}</section></div>`;
  else if (active === 'changes') content = changesHtml(id);
  else if (active === 'access') content = accessHtml(detail);
  else if (active === 'reviews') content = `<div class="ws-reviews"><a class="ws-post-link" href="#/project/${escapeHtml(post.id)}">${icon('grid')}<span><b>${escapeHtml(post.title)}</b><small>Отзывы игроков из поста: нажми на отзыв — в задачу ИИ как есть или промпт с ИИ</small></span>${icon('chevronRight')}</a>${hubFeedbackHtml(post)}</div>`;
  else content = `${guideBannerHtml(detail)}${chatBarHtml(detail)}<div class="runs" id="runs">${runsHtml(detail)}</div><div class="composer-dock"><button type="button" class="to-end" data-action="runs-end" aria-label="К последнему шагу" title="К последнему шагу">${icon('chevronDown')}</button>${detail.device?.online ? '' : `<p class="offline-note">${icon('lock')} Компьютер не в сети — задача начнётся, когда агент подключится</p>`}${composerHtml(detail)}</div>`;
  return `<div class="page ws-page ${active ? '' : 'tasks'}"><header class="ws-head" data-ws-head="${escapeHtml(id)}" ${detail.role === 'owner' && detail.device?.id ? `data-device-menu="${escapeHtml(id)}"` : ''}>${workspaceHeadInner(detail)}</header>${tabBar}${content}</div>`;
}

function workspaceHeadInner(detail) {
  const linked = projects().find(project => project.workspaceId === detail.id && isMine(project.handle));
  const more = detail.role === 'owner' && detail.device?.id ? `<button class="icon-btn ws-more" data-action="device-menu" data-id="${escapeHtml(detail.id)}" aria-label="Действия с проектом и компьютером" title="Действия">${icon('more')}</button>` : '';
  const toFeed = !linked && detail.role === 'owner' ? `<button class="ws-project to-feed" data-action="folder-publish" data-id="${escapeHtml(detail.id)}" title="Выставить в ленту" aria-label="Выставить в ленту">${icon('send')}<span>В ленту</span></button>` : '';
  return rawWorkspaceHeadInner(detail) + (linked ? `<button class="ws-project" data-action="hub-open" data-id="${escapeHtml(linked.id)}" data-tab="code" title="Пост «${escapeHtml(linked.title)}»" aria-label="Пост «${escapeHtml(linked.title)}»">${icon('grid')}<span>${escapeHtml(linked.title)}</span></button>` : toFeed) + more;
}

function rawWorkspaceHeadInner(detail) {
  return `<a class="icon-btn" href="#/ai" aria-label="К проектам">${icon('chevronLeft')}</a><span class="ws-head-icon">${icon('folder')}<i class="presence ${detail.device?.online ? 'on' : ''}"></i></span><span class="ws-head-text"><b>${escapeHtml(detail.name)}</b><small>${escapeHtml(detail.device?.name || '')} · ${lastSeenText(detail.device)}${detail.branch ? ` · ${escapeHtml(detail.branch)}` : ''}${detail.role !== 'owner' ? ` · от @${escapeHtml(detail.ownerHandle)}` : ''}</small></span>`;
}

function updateWorkspaceHead(id) {
  const detail = ai.details.get(id);
  const head = document.querySelector(`[data-ws-head="${id}"]`);
  if (detail && head) head.innerHTML = workspaceHeadInner(detail);
  const note = document.querySelector('.offline-note');
  if (detail?.device?.online && note) note.remove();
  else if (detail && !detail.device?.online && !note && !route().more) renderKeepingInput();
}

function afterAiRender(current, changedPage) {
  const page = current.page === 'connections' ? 'connect' : current.page;
  if (page === 'connect' && ['pc', 'phone'].includes(connectMethod(current.extra))) ensurePairCode();
  if (page === 'w' && current.extra) {
    placeChatInk();
    loadWorkspace(current.extra);
    const detail = ai.details.get(current.extra);
    if (detail && current.more === 'files') loadTree(current.extra);
    if (detail && current.more === 'changes') loadGit(current.extra);
    if (changedPage && !current.more) { if (detail?.tasks?.length) scrollRunsToEnd(); else window.scrollTo?.(0, 0); }
  }
}

/* The task chat follows its end while you are there, like the chats of Claude Code and Codex. Scrolling up to
   read lets go of the end: new steps then wait below and a button brings you back. Reading also folds the tabs,
   the bottom bar and the task field away, so the history has the screen; at the end, or with a tap on the field,
   they come back. A running task redraws only the blocks that changed (runBlocks keys each one), so pictures do
   not reload and what you opened stays open; while you read above, the first block in view stays where it was. */

const runCache = new Map();
const cssId = value => globalThis.CSS?.escape ? CSS.escape(value) : value;
const openedFor = taskId => ai.opened?.[taskId] || {};
const pageEnd = () => Math.max(0, (document.documentElement?.scrollHeight || document.body?.scrollHeight || 0) - (window.innerHeight || 0));
const distanceToEnd = () => pageEnd() - (window.scrollY || 0);

function rememberRun(task, blocks) {
  for (const block of blocks) runCache.set(`${task.id}|${block.key}`, block.html);
  runCache.set(`${task.id}|tail`, runTailHtml(task));
}

function setChatReading(reading) {
  if (chatView.reading === reading) return;
  chatView.reading = reading;
  document.body?.classList?.toggle('ws-reading', reading);
}

function scrollRunsToEnd(smooth = false) {
  chatView.stick = true;
  setChatReading(false);
  document.body?.classList?.remove('ws-news', 'ws-away');
  (globalThis.requestAnimationFrame || setTimeout)(() => window.scrollTo?.(smooth ? { top: pageEnd(), behavior: 'smooth' } : { top: pageEnd() }));
}

function onChatScroll() {
  const page = document.querySelector?.('.ws-page.tasks');
  if (!page) {
    setChatReading(false);
    document.body?.classList?.remove('ws-away', 'ws-news');
    return;
  }
  const y = window.scrollY || 0;
  const delta = y - chatView.lastY;
  chatView.lastY = y;
  const distance = distanceToEnd();
  if (distance < 40) chatView.stick = true;
  else if (delta < -2) chatView.stick = false;
  const busy = ai.tuneOpen || page.querySelector?.('.task-composer')?.contains?.(document.activeElement);
  if (distance < 60 || busy) setChatReading(false);
  else if (delta < -4 && distance > 160) setChatReading(true);
  document.body?.classList?.toggle('ws-away', distance > 160);
  if (distance < 40) document.body?.classList?.remove('ws-news');
}
if (typeof window.addEventListener === 'function') window.addEventListener('scroll', onChatScroll, { passive: true });

// The first block in view and where it sits, so a redraw above or inside it does not move what you read.
function chatAnchor() {
  const limit = (document.querySelector?.('.ws-nav')?.getBoundingClientRect?.().bottom || 0) + 8;
  for (const element of document.querySelectorAll?.('.runs .turn-prompt, .runs .run-head, .runs .run-steps > [data-key], .runs .run-tail') || []) {
    const rect = element.getBoundingClientRect?.();
    if (rect && rect.bottom > limit) return { element, run: element.closest?.('[data-run]')?.dataset.run, key: element.dataset?.key, top: rect.top };
  }
  return null;
}

function keepAnchor(anchor) {
  if (!anchor) return;
  const element = anchor.element.isConnected ? anchor.element : anchor.run && anchor.key ? document.querySelector(`[data-run="${cssId(anchor.run)}"] .run-steps > [data-key="${cssId(anchor.key)}"]`) : null;
  const top = element?.getBoundingClientRect?.().top;
  if (typeof top === 'number' && Math.abs(top - anchor.top) > 0.5) window.scrollBy?.(0, top - anchor.top);
}

function patchRun(task, detail) {
  const card = document.querySelector(`[data-run="${cssId(task.id)}"]`);
  const steps = card?.querySelector?.('.run-steps');
  if (!steps?.children || !steps.insertAdjacentHTML) return false;
  const anchor = chatView.stick ? null : chatAnchor();
  const blocks = runBlocks(task, openedFor(task.id));
  card.className = `run ${task.status}`;
  card.querySelector('.run-head')?.replaceWith?.(htmlElement(runHeadHtml(task, { canCancel: detail.role === 'owner' || isMine(task.handle) })));
  const existing = new Map([...steps.children].map(element => [element.dataset?.key, element]));
  let previous = null;
  for (const block of blocks) {
    const cacheKey = `${task.id}|${block.key}`;
    let element = existing.get(block.key);
    existing.delete(block.key);
    if (element && runCache.get(cacheKey) !== block.html) {
      const fresh = htmlElement(block.html);
      element.replaceWith(fresh);
      element = fresh;
    }
    if (!element) {
      element = htmlElement(block.html);
      element.classList?.add('fresh');
      if (previous) previous.after(element); else steps.prepend(element);
    } else if ((previous ? previous.nextElementSibling : steps.firstElementChild) !== element) {
      if (previous) previous.after(element); else steps.prepend(element);
    }
    runCache.set(cacheKey, block.html);
    previous = element;
  }
  for (const element of existing.values()) element.remove();
  const tail = runTailHtml(task);
  if (runCache.get(`${task.id}|tail`) !== tail) {
    card.querySelector('[data-run-tail]')?.replaceWith?.(htmlElement(tail));
    runCache.set(`${task.id}|tail`, tail);
  }
  if (chatView.stick) window.scrollTo?.({ top: pageEnd() });
  else {
    keepAnchor(anchor);
    document.body?.classList?.add('ws-news');
  }
  return true;
}

// What the person opens or closes in a run (a step, a group, the thinking) stays so across redraws.
if (typeof document.addEventListener === 'function') document.addEventListener('click', event => {
  const summary = event.target?.closest?.('[data-run] details[data-key] > summary');
  const details = summary?.parentElement;
  const run = details?.closest?.('[data-run]')?.dataset.run;
  if (run) ai.opened = { ...(ai.opened || {}), [run]: { ...(ai.opened?.[run] || {}), [details.dataset.key]: !details.open } };
}, true);
if (typeof document.addEventListener === 'function') document.addEventListener('focusin', event => {
  if (event.target?.closest?.('.task-composer')) setChatReading(false);
});

/* The screen of a cloud computer with a card, full screen over the page: noVNC draws the desktop that comes
   through the site (server/screen.mjs). Taps are clicks, a long press is the right button, two fingers scroll;
   «Клавиатура» opens the phone's keyboard and types into the desktop. The cross, Esc or the phone's Back closes it. */

let screenSession = null;

async function openBoxScreen(deviceId) {
  if (!deviceId || typeof document.createElement !== 'function') return;
  let dialog = document.querySelector('#screen');
  if (!dialog?.showModal) {
    dialog = document.createElement('dialog');
    dialog.id = 'screen';
    dialog.className = 'screen';
    dialog.setAttribute('aria-label', 'Экран облачного ПК');
    document.body.appendChild(dialog);
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeBoxScreen(); });
  }
  dialog.innerHTML = `<div class="screen-bar"><button class="icon-btn" data-action="screen-close" aria-label="Закрыть экран">${icon('close')}</button><span class="screen-state" data-screen-state><span class="dots"><i></i><i></i><i></i></span> Подключаюсь к рабочему столу…</span><button class="icon-btn" data-action="screen-keys" aria-label="Клавиатура" title="Клавиатура">${icon('text')}</button><button class="icon-btn" data-action="screen-full" aria-label="Во весь экран" title="Во весь экран">${icon('ratioWide')}</button></div><div class="screen-view" data-screen-view></div><input class="screen-type" data-screen-type autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Ввод на экран облачного ПК">`;
  dialog.showModal();
  if (!history.state?.screen) history.pushState?.({ ...(history.state || {}), screen: true }, '');
  const state = text => { const element = dialog.querySelector('[data-screen-state]'); if (element) element.textContent = text; };
  try {
    const [{ default: RFB }, { default: keysyms }] = await Promise.all([import('/vendor/novnc/core/rfb.js'), import('/vendor/novnc/core/input/keysymdef.js')]);
    if (!dialog.open) return;
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/devices/${encodeURIComponent(deviceId)}/screen`;
    const rfb = new RFB(dialog.querySelector('[data-screen-view]'), url);
    rfb.scaleViewport = true;
    rfb.resizeSession = false;
    rfb.background = '#000';
    rfb.addEventListener('connect', () => state('Рабочий стол облачного ПК'));
    rfb.addEventListener('disconnect', event => state(event.detail?.clean ? 'Экран закрыт' : 'Связь с экраном прервалась — закрой и открой снова'));
    screenSession = { rfb, dialog, keysyms };
    bindScreenTyping(dialog);
  } catch (error) {
    state(`Не открылось: ${error.message}`);
  }
}

// The phone's keyboard types into the desktop: letters as they come, Backspace and Enter as keys.
function bindScreenTyping(dialog) {
  const field = dialog.querySelector('[data-screen-type]');
  if (!field) return;
  field.addEventListener('input', () => {
    const { rfb, keysyms } = screenSession || {};
    for (const char of field.value) rfb?.sendKey(keysyms.lookup(char.codePointAt(0)));
    field.value = '';
  });
  field.addEventListener('keydown', event => {
    const special = { Backspace: 0xff08, Enter: 0xff0d, Tab: 0xff09, Escape: 0xff1b, ArrowLeft: 0xff51, ArrowUp: 0xff52, ArrowRight: 0xff53, ArrowDown: 0xff54, Delete: 0xffff };
    if (!special[event.key]) return;
    event.preventDefault();
    screenSession?.rfb?.sendKey(special[event.key]);
  });
}

function closeBoxScreen(fromHistory = false) {
  const dialog = document.querySelector('#screen');
  if (!dialog?.open) return;
  try { screenSession?.rfb?.disconnect(); } catch {}
  screenSession = null;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  dialog.close();
  dialog.innerHTML = '';
  if (!fromHistory && history.state?.screen) history.back();
}

if (typeof window.addEventListener === 'function') window.addEventListener('popstate', () => { if (document.querySelector?.('#screen')?.open && !history.state?.screen) closeBoxScreen(true); });

/* Chats of a folder: the bar above the runs says which one is open and opens the others; «+» starts a new one.
   Between two turns where the program or the model changed, a quiet line says what the next one ran on. */
const chatEngineNames = { claude: 'Claude Code', codex: 'Codex', cloud: 'Облако · Claude', 'cloud-gpt': 'Облако · GPT', 'cloud-deepseek': 'Облако · DeepSeek', 'cloud-gemini': 'Облако · Gemini', 'cloud-custom': 'Своя модель', ollama: 'Ollama', lmstudio: 'LM Studio', api: 'Своя модель', demo: 'Демо' };
const turnModel = task => task.model || task.cloud?.model || (task.events || []).find(event => event.kind === 'start')?.model || '';

function chatSwitchHtml(before, task) {
  if (!before) return '';
  const was = `${before.engine}|${turnModel(before)}`;
  const now = `${task.engine}|${turnModel(task)}`;
  if (was === now || (before.engine === task.engine && (!turnModel(before) || !turnModel(task)))) return '';
  return `<div class="turn-switch">${icon('refresh')}<span>${escapeHtml([chatEngineNames[task.engine] || task.engine, turnModel(task)].filter(Boolean).join(' · '))}</span></div>`;
}

function chatBarHtml(detail) {
  const chats = detail.chats || [];
  const fresh = ai.chat?.[detail.id] === 'new';
  if (!chats.length && !fresh) return '';
  const wid = escapeHtml(detail.id);
  const openId = fresh ? '' : detail.chat;
  const chip = chat => chat.id === openId
    ? `<button class="chat-chip on" data-action="chat-pick" data-id="${wid}" data-chat-ws="${wid}" data-chat-menu="${escapeHtml(chat.id)}" data-chat-key="${escapeHtml(chat.id)}" aria-current="true" title="${escapeHtml(chat.title)}">${icon('comment')}<span>${escapeHtml(chat.title)}</span></button>`
    : `<button class="chat-chip" data-action="chat-open" data-workspace="${wid}" data-id="${escapeHtml(chat.id)}" data-chat-ws="${wid}" data-chat-menu="${escapeHtml(chat.id)}" data-chat-key="${escapeHtml(chat.id)}" title="${escapeHtml(chat.title)}"><span>${escapeHtml(chat.title)}</span></button>`;
  const freshChip = fresh ? `<span class="chat-chip on" data-chat-key="new" aria-current="true">${icon('plus')}<span>Новый чат</span></span>` : '';
  return `<div class="chat-bar"><div class="chat-strip" role="group" aria-label="Чаты этой папки"><i class="chat-ink" aria-hidden="true"></i>${freshChip}${chats.slice(0, 16).map(chip).join('')}</div>${chats.length > 1 ? `<button class="icon-btn chat-all" data-action="chat-pick" data-id="${wid}" aria-label="Все чаты: ${chats.length}" title="Все чаты">${icon('chevronDown')}<small>${chats.length}</small></button>` : ''}<button class="icon-btn chat-new" data-action="chat-new" data-id="${wid}" aria-label="Новый чат" ${fresh ? 'disabled' : ''}>${icon('plus')}</button></div>`;
}

/* The pill under the open chat. Drawn again with the page, it starts where it stood before (inkFrom) and slides
   to the chat now open; the row keeps its sideways scroll and brings the open chat into view. */
let chatInk = null;
function noteChatInk() {
  const strip = document.querySelector?.('.chat-strip');
  const active = strip?.querySelector?.('.chat-chip.on');
  chatInk = strip ? { scroll: strip.scrollLeft, left: active?.offsetLeft ?? null, width: active?.offsetWidth ?? 0 } : null;
}
function placeChatInk() {
  const strip = document.querySelector?.('.chat-strip');
  const ink = strip?.querySelector?.('.chat-ink');
  const from = chatInk;
  chatInk = null;
  if (!ink?.style) return;
  const active = strip.querySelector('.chat-chip.on');
  if (from) strip.scrollLeft = from.scroll;
  if (!active) { ink.style.opacity = '0'; return; }
  const to = { left: active.offsetLeft, width: active.offsetWidth };
  if (from?.left !== null && from?.left !== undefined && motionOk()) {
    ink.style.transition = 'none';
    ink.style.transform = `translateX(${from.left}px)`;
    ink.style.width = `${from.width}px`;
    ink.getBoundingClientRect();
    ink.style.transition = '';
  }
  ink.style.opacity = '1';
  ink.style.transform = `translateX(${to.left}px)`;
  ink.style.width = `${to.width}px`;
  const seen = strip.scrollLeft;
  if (to.left < seen + 8 || to.left + to.width > seen + strip.clientWidth - 28) strip.scrollTo?.({ left: Math.max(0, to.left - 24), behavior: from && motionOk() ? 'smooth' : 'auto' });
}

function openChatPicker(workspaceId) {
  const detail = ai.details.get(workspaceId);
  if (!detail) return;
  const wid = escapeHtml(workspaceId);
  const rows = (detail.chats || []).map(chat => `<div class="chat-row ${chat.id === detail.chat && ai.chat?.[workspaceId] !== 'new' ? 'on' : ''}" role="button" tabindex="0" data-action="chat-open" data-workspace="${wid}" data-id="${escapeHtml(chat.id)}" data-chat="${escapeHtml(chat.id)}" data-chat-ws="${wid}" data-chat-menu="${escapeHtml(chat.id)}"><span class="chat-row-main"><b>${escapeHtml(chat.title)}</b><small>${escapeHtml(timeAgo(chat.updatedAt))} · ${chat.count} · ${escapeHtml(chat.engines.map(engine => chatEngineNames[engine] || engine).join(', '))}</small></span>${chat.id === detail.chat ? icon('check') : ''}</div>`).join('');
  showDialog(`<div class="sheet-body chat-picker"><div class="chat-picker-head"><h2 id="modal-title">Чаты</h2><button class="btn btn-primary btn-sm" data-action="chat-new" data-id="${wid}">${icon('plus')} Новый</button></div><div class="chat-list">${rows}</div><p class="fine chat-hint">Смахни чат влево или удерживай его — переименовать или удалить.</p></div>`, { kind: 'chats', id: workspaceId });
}

// A chat's menu: a long press on it (in the row or in the list) or a right click.
function openChatMenu(workspaceId, chatId, point = null) {
  const detail = ai.details.get(workspaceId);
  const chat = detail?.chats?.find(item => item.id === chatId);
  if (!chat) return;
  const attrs = `data-workspace="${escapeHtml(workspaceId)}" data-id="${escapeHtml(chatId)}"`;
  const current = chat.id === detail.chat && ai.chat?.[workspaceId] !== 'new';
  const main = `<div class="cmenu-preview"><b>${escapeHtml(chat.title)}</b><p>${escapeHtml(timeAgo(chat.updatedAt))} · ${chat.count} ${plural(chat.count, 'задача', 'задачи', 'задач')}</p></div><div class="cmenu-group">${current ? '' : `<button role="menuitem" data-action="chat-open" ${attrs}>${icon('comment')}<span>Открыть</span></button>`}<button role="menuitem" data-action="chat-rename" ${attrs}>${icon('pen')}<span>Переименовать</span></button><button role="menuitem" class="danger" data-action="chat-delete" ${attrs}>${icon('trash')}<span>Удалить чат<small>Задачи и картинки в нём удалятся</small></span></button></div>`;
  const host = menuHost(`Чат «${chat.title}»`);
  host.panels = { main };
  host.innerHTML = `<div class="cmenu ${finePointer() ? 'desk' : ''}" role="menu" tabindex="-1" autofocus>${main}</div>`;
  if (!host.open) host.showModal();
  commentMenuAt = Date.now();
  host.point = point;
  placeCommentMenu();
  haptic('heavy');
}

function openChatRename(workspaceId, chatId) {
  closeCommentMenu();
  const chat = ai.details.get(workspaceId)?.chats?.find(item => item.id === chatId);
  if (!chat) return;
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Название чата</h2><form id="chat-rename-form" class="form" data-workspace="${escapeHtml(workspaceId)}" data-id="${escapeHtml(chatId)}"><input class="field" name="title" maxlength="80" value="${escapeHtml(chat.title)}" aria-label="Название чата" autocomplete="off" required><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">Сохранить</button></form></div>`, { kind: 'chat-rename', id: chatId });
  setTimeout(() => { const field = modal.querySelector?.('#chat-rename-form input'); field?.focus?.(); field?.select?.(); }, 80);
}

async function renameChat(form) {
  const workspaceId = form.dataset.workspace;
  const chatId = form.dataset.id;
  const title = String(new FormData(form).get('title') || '').trim();
  try {
    const { workspace } = await apiCall('POST', `/api/workspaces/${encodeURIComponent(workspaceId)}/chats/${encodeURIComponent(chatId)}`, { title });
    const detail = ai.details.get(workspaceId);
    if (detail) detail.chats = workspace.chats;
    closeAnimated();
    toast('Чат переименован');
    renderKeepingInput();
  } catch (error) {
    formError(form, error.message);
  }
}

async function deleteChat(workspaceId, chatId) {
  closeCommentMenu();
  const detail = ai.details.get(workspaceId);
  const chat = detail?.chats?.find(item => item.id === chatId);
  if (!chat || !askConfirm(`Удалить чат «${chat.title}»? Задачи и картинки в нём удалятся.`)) { closeCommentSwipe(); return; }
  try {
    const { workspace } = await apiCall('DELETE', `/api/workspaces/${encodeURIComponent(workspaceId)}/chats/${encodeURIComponent(chatId)}`);
    const wasOpen = detail.chat === chatId;
    detail.chats = workspace.chats;
    if (wasOpen) {
      ai.chat = { ...(ai.chat || {}), [workspaceId]: workspace.chat || '' };
      ai.details.set(workspaceId, workspace);
    }
    toast('Чат удалён');
    if (modal.open && dialogContext?.kind === 'chats') openChatPicker(workspaceId);
    renderKeepingInput();
  } catch (error) {
    closeCommentSwipe();
    toast(error.message);
  }
}

function startChat(workspaceId) {
  if (modal.open) closeAnimated();
  ai.chat = { ...(ai.chat || {}), [workspaceId]: 'new' };
  renderKeepingInput();
  setTimeout(() => document.querySelector?.(`#task-form[data-id="${workspaceId}"] textarea`)?.focus?.(), 60);
}

async function openChat(workspaceId, chatId) {
  if (modal.open) closeAnimated();
  const detail = ai.details.get(workspaceId);
  const order = (detail?.chats || []).map(chat => chat.id);
  const was = order.indexOf(ai.chat?.[workspaceId] === 'new' ? '' : detail?.chat);
  const now = order.indexOf(chatId);
  noteChatInk();
  const strip = document.querySelector?.('.chat-strip');
  strip?.querySelector?.('.chat-chip.on')?.classList.remove('on');
  strip?.querySelector?.(`[data-chat-key="${globalThis.CSS?.escape ? CSS.escape(chatId) : chatId}"]`)?.classList.add('on');
  placeChatInk();
  noteChatInk();
  document.querySelector?.('#runs')?.classList?.add('chat-leaving');
  ai.chat = { ...(ai.chat || {}), [workspaceId]: chatId };
  await loadWorkspace(workspaceId, { force: true });
  noteChatInk();
  renderKeepingInput();
  placeChatInk();
  const runs = document.querySelector?.('#runs');
  if (runs?.classList && motionOk()) {
    runs.classList.add(now > was ? 'chat-from-right' : 'chat-from-left');
    setTimeout(() => runs.classList.remove('chat-from-right', 'chat-from-left'), 400);
  }
  scrollRunsToEnd();
}

// The task just sent opens (or goes on) its chat.
function joinChat(detail, task) {
  if (!task.chatId) return;
  if (ai.chat?.[detail.id] === 'new' || detail.chat !== task.chatId) detail.tasks = detail.tasks.filter(item => item.chatId === task.chatId);
  detail.chat = task.chatId;
  ai.chat = { ...(ai.chat || {}), [detail.id]: task.chatId };
  noteChat(detail, task);
}

function noteChat(detail, task) {
  detail.chats ||= [];
  let chat = detail.chats.find(item => item.id === task.chatId);
  if (!chat) { chat = { id: task.chatId, title: String(task.prompt || '').slice(0, 80), createdAt: task.createdAt, updatedAt: task.createdAt, count: 0, engines: [] }; detail.chats.unshift(chat); }
  if (!chat.counted?.includes(task.id)) { chat.count += 1; chat.counted = [...(chat.counted || []), task.id]; }
  chat.updatedAt = Math.max(chat.updatedAt, task.createdAt || 0);
  if (!chat.engines.includes(task.engine)) chat.engines.push(task.engine);
  detail.chats.sort((left, right) => right.updatedAt - left.updatedAt);
}

// A picture of a task opens in the full-screen viewer with the other pictures of that task.
function openTaskShots(taskId, shotId) {
  let task = null;
  for (const detail of ai.details.values()) {
    task = (detail.tasks || []).find(item => item.id === taskId);
    if (task) break;
  }
  const shots = (task?.events || []).filter(event => event.kind === 'image' && !event.removed && /^s-[\w.-]+$/.test(String(event.id || '')));
  if (!shots.length) return;
  const index = Math.max(0, shots.findIndex(event => event.id === shotId));
  openViewer(shots.map(event => `<img src="/api/shots/${encodeURIComponent(event.id)}" alt="${escapeHtml(event.name || 'Картинка')}" draggable="false">`), index, { back: 'к задаче' });
}

function onTaskEvent({ workspaceId, task, events = [] }) {
  if (!task) return;
  const summary = ai.workspaces.find(workspace => workspace.id === workspaceId);
  if (summary) summary.lastTask = task;
  const detail = ai.details.get(workspaceId);
  const current = route();
  const visible = current.section === 'ai' && current.page === 'w' && current.extra === workspaceId;
  if (current.section === 'ai' && !current.page) renderKeepingInput();
  if (!detail) return;
  let entry = detail.tasks.find(item => item.id === task.id);
  if (!entry && task.chatId && ai.chat?.[workspaceId] === 'new' && isMine(task.handle)) joinChat(detail, task);
  else if (!entry && task.chatId && detail.chat && task.chatId !== detail.chat) { noteChat(detail, task); if (visible && !current.more) document.querySelector?.('.chat-bar')?.replaceWith?.(htmlElement(chatBarHtml(detail))); return; }
  const isNew = !entry;
  if (!entry) { entry = { ...task, events: [] }; detail.tasks.push(entry); }
  const known = entry.events.reduce((max, item) => Math.max(max, item.seq || 0), 0);
  Object.assign(entry, task, { events: [...entry.events, ...events.filter(item => !item.seq || item.seq > known)] });
  if (!visible || current.more) return;
  if (isNew || !patchRun(entry, detail)) { renderKeepingInput(); scrollRunsToEnd(); }
  else {
    const extras = document.querySelector?.(`[data-turn-extras="${globalThis.CSS?.escape ? CSS.escape(task.id) : task.id}"]`);
    if (extras) extras.outerHTML = turnExtrasHtml(entry, detail);
    const banner = document.querySelector?.('.guide-banner');
    if (banner) banner.outerHTML = guideBannerHtml(detail) || '<span hidden></span>';
  }
  if (['done', 'error'].includes(task.status) && isCloudEngine(task.engine)) refreshCloudSpend();
  if (['done', 'error'].includes(task.status)) { ai.git.delete(workspaceId); if (ai.trees.has(workspaceId) && events.some(event => event.kind === 'changes')) loadTree(workspaceId, true); }
}

if (typeof setInterval === 'function') setInterval(() => {
  const current = route();
  if (current.section !== 'ai' || current.page !== 'w') return;
  const detail = ai.details.get(current.extra);
  for (const task of detail?.tasks || []) {
    if (!isActive(task.status)) continue;
    const element = document.querySelector(`[data-run="${task.id}"] [data-run-meta]`);
    if (element) element.textContent = runMeta(task);
  }
}, 1000);

/* Task attachments: picked files upload right away (with progress), then go with the task to the computer */

const TASK_FILE_LIMIT = 25 * 1024 * 1024;
const fileKindIcons = { image: 'image', video: 'film', audio: 'music', file: 'file' };

function localFileKind(file) {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac|opus)$/i.test(file.name)) return 'audio';
  return 'file';
}

function fileSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`;
}

// The cloud mode: Claude Code on the computer runs through dotop's key, so no Anthropic account or
// subscription is needed. Where the providers do not work, it is off, and own accounts are at own risk.
// Whether the cloud runs this provider for me right now: on my own key, or on ours (with Plus or a free budget).
function cloudFor(provider) {
  const cloud = online ? remote?.cloud : null;
  if (!cloud || cloud.region === 'blocked') return false;
  if (cloud.own?.[provider]?.readable) return true;
  return Boolean((provider === 'gpt' ? cloud.gpt : cloud.claude) && !cloud.needsPay);
}
const cloudOpen = () => cloudFor('claude') || cloudFor('gpt');

const ownKeyProviders = [
  ['claude', 'Claude', 'Anthropic · для Claude Code', 'sk-ant-…', 'https://console.anthropic.com/settings/keys', 'console.anthropic.com'],
  ['gpt', 'GPT', 'OpenAI · для Codex', 'sk-…', 'https://platform.openai.com/api-keys', 'platform.openai.com'],
  ['deepseek', 'DeepSeek', 'V3 и R — дёшево, без установки программ', 'sk-…', 'https://platform.deepseek.com/api_keys', 'platform.deepseek.com'],
  ['gemini', 'Gemini', 'Google · Pro и Flash, без установки программ', 'AQ.…', 'https://aistudio.google.com/apikey', 'aistudio.google.com'],
  ['custom', 'Своя модель', 'Любой API, совместимый с OpenAI: OpenRouter, Together, vLLM на своём сервере', 'Ключ API', '', '']
];
const ownKeyNames = { claude: 'Anthropic', gpt: 'OpenAI', deepseek: 'DeepSeek', gemini: 'Gemini', custom: 'своей модели' };
const ownEngineNames = { claude: 'Claude', gpt: 'GPT', deepseek: 'DeepSeek', gemini: 'Gemini', custom: 'Своя модель' };

// Own API keys: tasks go through dotop on the person's key. The key is never shown again, only its end.
function ownKeysHtml() {
  const cloud = online && me ? remote?.cloud : null;
  if (!cloud || cloud.region === 'blocked') return '';
  const rows = ownKeyProviders.map(([provider, name, sub, placeholder, link, host]) => {
    const saved = cloud.own?.[provider];
    let state;
    if (ai.ownKeyOpen === provider && provider === 'custom') {
      // A model of one's own: the address is required and the model is named; the key goes with them.
      state = `<form id="own-key-${provider}" class="own-key-form custom" data-provider="${provider}"><input name="base-${provider}" type="url" inputmode="url" placeholder="Адрес: https://…/v1" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Адрес API своей модели" required><input name="model-${provider}" placeholder="Модель: qwen/qwen3-coder" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Модель"><input name="key-${provider}" type="password" placeholder="Ключ API" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Ключ API своей модели" required><button class="btn btn-primary btn-sm" type="submit" ${ai.ownKeySaving ? 'disabled' : ''}>${ai.ownKeySaving ? 'Проверяем…' : 'Сохранить'}</button><button class="btn btn-ghost btn-sm" type="button" data-action="own-key-cancel">Отмена</button><small>Сервис должен понимать API OpenAI Chat Completions с инструментами (tools). Запросы идут с сервера dotop, поэтому адрес — публичный https. Модель на своём компьютере (Ollama, LM Studio, localhost) подключается в агенте: она появится сама, или запусти агент с --model-api.</small></form>`;
    } else if (ai.ownKeyOpen === provider) {
      const other = ['deepseek', 'gemini'].includes(provider) ? '' : `<details class="own-key-other"><summary>Ключ другого сервиса (AgentRouter и похожие)</summary><input name="base-${provider}" type="url" inputmode="url" placeholder="${provider === 'gpt' ? 'Адрес API, например https://сервис/v1' : 'Адрес API, например https://сервис'}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Адрес API сервиса для ${name}"><input name="model-${provider}" placeholder="Модель — если сервис называет их по-своему" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Модель"><small>Сервис должен понимать API ${provider === 'gpt' ? 'OpenAI Responses — его использует Codex' : 'Anthropic Messages — его использует Claude Code'}. Запросы к нему идут с сервера dotop: если ключ привязан к IP, добавь в белый список исходящие IP сервера.</small></details>`;
      state = `<form id="own-key-${provider}" class="own-key-form" data-provider="${provider}"><input name="key-${provider}" type="password" placeholder="${placeholder}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Ключ API ${name}" required><button class="btn btn-primary btn-sm" type="submit" ${ai.ownKeySaving ? 'disabled' : ''}>${ai.ownKeySaving ? 'Проверяем…' : 'Сохранить'}</button><button class="btn btn-ghost btn-sm" type="button" data-action="own-key-cancel">Отмена</button>${other}<small>Ключ создаётся на <a class="text-link inline" href="${link}" target="_blank" rel="noopener noreferrer">${host}</a> или в сервисе, который его выдал. Перед сохранением проверим, что ключ работает.</small></form>`;
    } else if (saved && saved.readable) {
      state = `<span class="own-key-act"><span class="own-key-state">${icon('check')} ключ …${escapeHtml(saved.hint || '')}</span><button class="btn btn-ghost btn-xs" data-action="own-key-remove" data-provider="${provider}">Убрать</button></span>`;
    } else if (saved) {
      state = `<span class="own-key-act"><span class="own-key-state warn">Ключ нужно добавить заново</span><button class="btn btn-ghost btn-xs" data-action="own-key-add" data-provider="${provider}">Добавить</button></span>`;
    } else {
      state = `<button class="btn btn-ghost btn-xs" data-action="own-key-add" data-provider="${provider}">${icon('plus')} Добавить ключ</button>`;
    }
    // A key of another service is signed with that service (and the model asked of it) under the name.
    const via = saved?.host && ai.ownKeyOpen !== provider ? `${escapeHtml(saved.host)}${saved.model ? ` · ${escapeHtml(saved.model)}` : ''}${provider === 'gpt' ? ' · для Codex' : provider === 'claude' ? ' · для Claude Code' : ''}` : sub;
    return `<div class="own-key-row ${ai.ownKeyOpen === provider ? 'editing' : ''}"><span class="own-key-name"><b>${name}</b><small>${via}</small></span>${state}</div>`;
  }).join('');
  const used = cloud.ownRequests ? `<p class="fine">В этом месяце на своём ключе: ${cloud.ownRequests} обращений к модели, около $${cloud.ownUsd.toFixed(2)} по ценам провайдера.</p>` : '';
  const saved = Object.values(cloud.own || {}).some(Boolean);
  return `<details class="own-keys" ${ai.ownKeyOpen ? 'open' : ''}><summary class="own-keys-head"><span class="own-keys-mark">${icon('lock')}</span><div><b>Свой ключ API</b><small>${saved ? 'Подключён' : 'Anthropic, OpenAI, DeepSeek, Gemini или своя модель — платишь провайдеру сам'}</small></div>${icon('chevronDown')}</summary>${rows}${used}<p class="fine">${icon('lock')} Ключ хранится зашифрованным, целиком его не покажем даже тебе.</p></details>`;
}

function cloudCardHtml() {
  const cloud = online ? remote?.cloud : null;
  if (!cloud?.available) return '';
  if (cloud.region === 'blocked') {
    return `<section class="models-card off"><span class="cloud-mark">${icon('lock')}</span><div class="models-main"><b>Модели через dotop недоступны в твоём регионе</b><small>Можно свой Claude Code или Codex — на свой риск</small></div>${helpLink('ai-engines')}</section>`;
  }
  const engines = cloud.claude && cloud.gpt ? 'Claude · GPT' : cloud.gpt ? 'GPT' : 'Claude';
  const share = cloud.limitUsd > 0 ? Math.min(100, Math.round((cloud.usedUsd / cloud.limitUsd) * 100)) : 0;
  const meter = cloud.limitUsd > 0 && !cloud.needsPay ? `<div class="cloud-meter" role="meter" aria-valuenow="${share}" aria-valuemin="0" aria-valuemax="100" aria-label="Использовано включённого облака"><i style="width:${share}%"></i></div>` : '';
  const line = cloud.needsPay ? 'По балансу или в Плюсе' : cloud.limitUsd > 0 ? `${cloud.plus ? 'Плюс' : 'Бесплатно'} · ${share}% за месяц${share >= 100 ? ' · дальше с баланса' : ''}` : 'Без своего аккаунта';
  return `<section class="models-card"><span class="cloud-mark">${icon('sparkle')}</span><div class="models-main"><b>Модели ${engines} через dotop</b><small>${line}</small>${meter}</div><span class="models-balance"><b>${dollars(cloud.balanceUsd)}</b><button class="icon-btn" data-action="cloud-topup" aria-label="Пополнить баланс" title="Пополнить">${icon('plus')}</button>${cloud.plus ? '' : `<button class="icon-btn" data-action="plus" aria-label="Плюс" title="Плюс">${icon('crown')}</button>`}</span>${helpLink('ai-engines')}</section>`;
}

// The cloud's money: cents always shown below $100, so a balance of $0.60 does not read as nothing.
const dollars = value => {
  const amount = Math.max(0, Number(value) || 0);
  return `$${amount >= 100 && Number.isInteger(Math.round(amount)) ? Math.round(amount) : amount.toFixed(2)}`;
};

// Top-up of the cloud balance. One sheet, three views: the amounts ($1, $3, $10 or one's own) with the button
// at the bottom; the cloud PCs and their prices an hour; the models and their prices per million tokens. A swipe,
// the X or Esc on a price view goes back to the amounts, which stay as they were.
const topup = { amount: 3, own: '', view: 'main' };
const topupAmount = () => (topup.own ? Math.round(Number(String(topup.own).replace(',', '.')) * 100) / 100 : topup.amount);
const usdShort = value => `$${Number.isInteger(value) ? value : Number(value || 0).toFixed(2)}`;
const priceHour = value => `$${Number(value).toFixed(2)}/ч`;
const pricePer = value => `$${Number(value) < 1 ? Number(value).toFixed(2) : Number(value) % 1 ? Number(value).toFixed(2) : Number(value)}`;

function topupGoLabel() {
  const amount = topupAmount();
  return amount >= 0.01 && amount <= 500 ? `Пополнить на ${usdShort(amount)}` : 'Пополнить';
}

// The cheapest model with dotop's own key (or of all, when none runs yet): «from» on the models line.
function cheapestModel(catalog) {
  const ready = catalog.filter(family => family.ready);
  const models = (ready.length ? ready : catalog).flatMap(family => family.models);
  return models.reduce((best, item) => (!best || item.input < best.input ? item : best), null);
}

function topupMainHtml(cloud, mode) {
  const off = mode ? '' : 'disabled';
  const pcs = cloud.pcs || [];
  const first = pcs[0];
  const cheap = cheapestModel(cloud.catalog || []);
  const packs = cloudPacks.map(amount => `<button type="button" class="topup-pack ${!topup.own && topup.amount === amount ? 'on' : ''}" data-action="topup-amount" data-amount="${amount}" aria-pressed="${!topup.own && topup.amount === amount}" ${off}>${usdShort(amount)}</button>`).join('');
  const own = `<label class="topup-pack topup-own ${topup.own ? 'on' : ''}"><span class="topup-own-sign" aria-hidden="true">$</span><input name="topup-own" type="text" inputmode="decimal" autocomplete="off" maxlength="6" placeholder="Своя" aria-label="Своя сумма в долларах, до $500" value="${escapeHtml(topup.own)}" ${off}></label>`;
  const pcLine = first ? `<button type="button" class="topup-use" data-action="topup-view" data-view="pcs">${brandMark('aws', icon('cloud'))}<span><b>Облачный ПК</b><small>от ${priceHour(first.priceUsdHour)} — минимальный «${escapeHtml(first.label)}», ${first.cpu} ядра · ${first.memory} ГБ</small></span>${icon('chevronRight')}</button>` : '';
  const modelLine = cheap ? `<button type="button" class="topup-use" data-action="topup-view" data-view="models">${icon('sparkle')}<span><b>Модели ИИ</b><small>от ${pricePer(cheap.input)} за 1 млн токенов — ${escapeHtml(cheap.name)}</small></span>${icon('chevronRight')}</button>` : '';
  return `<div class="sheet-body topup-sheet"><span class="cloud-mark big">${icon('sparkle')}</span><h2 id="modal-title">Баланс</h2><p class="lead">Сейчас на балансе <b>${dollars(cloud.balanceUsd)}</b>. Один баланс на облачный ПК, модели ИИ и покупки в dotop — искры, Плюс, продвижение. Не сгорает.</p><div class="topup-amounts" role="group" aria-label="Сумма">${packs}${own}</div><div class="topup-uses">${pcLine}${modelLine}</div><p class="fine">${cloud.plus ? `Сначала тратится облако из Плюса (${dollars(cloud.includedUsd)} в месяц), потом баланс.` : `С Плюсом облако на ${dollars(cloud.includedUsd)} в месяц включено, баланс тратится сверх.`} Своим ключом API платишь провайдеру напрямую — баланс тогда не нужен.</p>${mode === 'test' ? `<p class="test-note">${icon('lock')} Тестовый режим: оплата ещё не подключена, деньги не списываются.</p>` : ''}${mode ? '' : '<p class="test-note">Пополнение заработает, когда подключат оплату.</p>'}<button type="button" class="btn btn-grad btn-block topup-go" data-action="topup-go" ${off}>${icon('coins')} <span>${topupGoLabel()}</span></button></div>`;
}

function topupSubHtml(title, lead, body, foot = '') {
  return `<div class="sheet-body topup-sheet topup-sub"><button type="button" class="topup-back" data-action="topup-view" data-view="main">${icon('chevronLeft')} К оплате</button><h2 id="modal-title">${title}</h2><p class="lead">${lead}</p>${body}${foot}<button type="button" class="btn btn-primary btn-block topup-go" data-action="topup-view" data-view="main">К оплате</button></div>`;
}

function topupPcsHtml(cloud) {
  const rows = (cloud.pcs || []).map(size => `<li class="${size.ready ? '' : 'soon'}">${brandMark('aws', icon('cloud'))}<span><b>${escapeHtml(size.label)}</b><small>${size.cpu} ядра · ${size.memory} ГБ${size.gpu ? ` · ${escapeHtml(size.gpu)}` : ''}</small></span><em>${size.ready ? '' : '<i class="box-soon">скоро</i>'}<b>${priceHour(size.priceUsdHour)}</b></em></li>`).join('');
  return topupSubHtml('Облачные ПК', 'Мощности Amazon Web Services. Деньги списываются по минутам и только пока ПК включён — от самого простого до самого мощного.', `<ul class="topup-list">${rows}</ul>`, `<p class="fine">В Плюсе 10 часов «Стандарта» в месяц уже включены. Для запуска на балансе нужно хотя бы на час выбранного ПК.</p>`);
}

function topupModelsHtml(cloud) {
  const families = (cloud.catalog || []).map(family => `<section class="topup-family"><h3>${escapeHtml(family.name)}${family.by && family.by !== family.name ? ` <small>${escapeHtml(family.by)}</small>` : ''}${family.ready ? '' : '<i class="box-soon">скоро · пока со своим ключом</i>'}</h3><ul class="topup-list">${family.models.map(item => `<li class="${family.ready ? '' : 'soon'}"><span><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.note || '')}</small></span><em><b>${pricePer(item.input)}</b><small>/ ${pricePer(item.output)}</small></em></li>`).join('')}</ul></section>`).join('');
  return topupSubHtml('Цены моделей', 'За 1 млн токенов: ввод / ответ. Цены dotop — их списывают с баланса по факту, за каждый ответ.', families, '<p class="fine">Одна задача ИИ обычно тратит от нескольких тысяч до сотни тысяч токенов — центы, а не доллары.</p>');
}

function openCloudTopup(view = 'main') {
  const cloud = remote?.cloud;
  if (!cloud) return;
  const mode = cloud.topup ? remote?.config?.payments : '';
  if (view === 'main' && modal.dataset?.topupView !== 'pcs' && modal.dataset?.topupView !== 'models') { topup.amount = 3; topup.own = ''; }
  ensureFonts(['display']);
  const content = view === 'pcs' ? topupPcsHtml(cloud) : view === 'models' ? topupModelsHtml(cloud) : topupMainHtml(cloud, mode);
  showDialog(content, { kind: 'payment' });
  topup.view = view;
  if (modal.dataset) modal.dataset.topupView = view;
  modal.querySelector?.('.sheet-body')?.scrollTo?.(0, 0);
}

// A swipe, the X or Esc on a price view: back to the amounts instead of closing.
function topupStepBack() {
  if (!modal.open || modal.dataset?.kind !== 'payment' || !['pcs', 'models'].includes(modal.dataset?.topupView)) return false;
  modal.classList?.remove?.('sheet-closing');
  resetSheet();
  openCloudTopup('main');
  return true;
}

// The chosen amount, the own-sum field and the bottom button, kept in step without redrawing the sheet.
function syncTopup() {
  modal.querySelectorAll?.('.topup-pack[data-amount]').forEach(pack => { const on = !topup.own && Number(pack.dataset.amount) === topup.amount; pack.classList.toggle('on', on); pack.setAttribute('aria-pressed', String(on)); });
  modal.querySelector?.('.topup-own')?.classList.toggle('on', Boolean(topup.own));
  const label = modal.querySelector?.('.topup-go span');
  if (label) label.textContent = topupGoLabel();
}

// Compares dotted versions as numbers, so 0.10.0 counts as newer than 0.3.0.
function versionAtLeast(version, minimum) {
  const have = String(version || '').split('.').map(part => Number.parseInt(part, 10) || 0);
  const need = minimum.split('.').map(Number);
  for (let index = 0; index < need.length; index += 1) if ((have[index] || 0) !== need[index]) return (have[index] || 0) > need[index];
  return true;
}

function taskFilesHtml(detail) {
  const list = ai.attachments[detail.id] || [];
  if (!list.length) return '';
  const old = detail.device && !versionAtLeast(detail.device.version, '0.3.0');
  return `<div class="task-files">${list.map(item => `<span class="task-file ${item.status}" data-file="${item.localId}">${item.kind === 'image' && item.preview ? `<img src="${escapeHtml(item.preview)}" alt="">` : `<i>${icon(fileKindIcons[item.kind] || 'file')}</i>`}<span><b>${escapeHtml(item.name)}</b><small>${item.status === 'error' ? escapeHtml(item.error) : item.status === 'uploading' ? `${Math.round(item.progress * 100)}%` : fileSize(item.size)}</small></span><button type="button" data-action="remove-task-file" data-id="${escapeHtml(detail.id)}" data-file="${item.localId}" aria-label="Убрать файл">${icon('close')}</button></span>`).join('')}</div>${old ? `<p class="composer-note">${icon('download')} Чтобы компьютер получал файлы, обнови агента: запусти команду подключения ещё раз.</p>` : ''}`;
}

function refreshTaskFiles(workspaceId) {
  const form = document.querySelector('#task-form');
  if (!form || form.dataset.id !== workspaceId) return;
  const detail = ai.details.get(workspaceId);
  form.querySelectorAll('.task-files, .task-files + .composer-note').forEach(element => element.remove());
  form.insertAdjacentHTML('afterbegin', taskFilesHtml(detail));
}

function uploadTaskFile(file, onProgress, holder) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    holder.request = request;
    request.open('POST', '/api/files');
    request.withCredentials = true;
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
      let data = {};
      try { data = JSON.parse(request.responseText || '{}'); } catch { data = {}; }
      if (request.status >= 200 && request.status < 300 && data.id) resolve(data); else reject(new Error(data.error || `Ошибка загрузки ${request.status}`));
    };
    request.onerror = () => reject(new Error('Нет связи'));
    request.onabort = () => reject(new Error('Отменено'));
    request.send(file);
  });
}

function addTaskFiles(workspaceId, fileList) {
  const list = (ai.attachments[workspaceId] ||= []);
  for (const file of Array.from(fileList).slice(0, Math.max(0, 8 - list.length))) {
    const item = { localId: `t${++mediaSeq}`, name: file.name, size: file.size, kind: localFileKind(file), status: 'uploading', progress: 0, preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : '' };
    list.push(item);
    if (file.size > TASK_FILE_LIMIT) { item.status = 'error'; item.error = 'больше 25 МБ'; continue; }
    item.task = uploadTaskFile(file, progress => {
      item.progress = progress;
      const small = document.querySelector(`[data-file="${item.localId}"] small`);
      if (small) small.textContent = `${Math.round(progress * 100)}%`;
    }, item).then(data => { item.id = data.id; item.status = 'done'; }, error => { item.status = 'error'; item.error = error.message; }).finally(() => refreshTaskFiles(workspaceId));
  }
  if (fileList.length > 8) toast('К задаче — до 8 файлов');
  refreshTaskFiles(workspaceId);
}

function attachmentsHtml(attachments) {
  // A file the computer already copied into the project leaves the server after a while (server/files.mjs).
  return attachments?.length ? `<div class="run-files">${attachments.map(item => item.removed
    ? `<span class="gone" title="Копия на сервере удалена. Файл лежит в проекте, в папке .prostim/inbox">${icon(fileKindIcons[item.kind] || 'file')}${escapeHtml(item.filename)}</span>`
    : `<span>${icon(fileKindIcons[item.kind] || 'file')}${escapeHtml(item.filename)}</span>`).join('')}</div>` : '';
}

async function submitTask(form) {
  const id = form.dataset.id;
  const detail = ai.details.get(id);
  const data = new FormData(form);
  const prompt = String(data.get('task-prompt') || '').trim();
  if (!prompt || !detail || ai.sending) return;
  ai.sending = true;
  ai.mode = String(data.get('task-mode') || ai.mode);
  const engines = (detail.device?.engines || []).filter(engine => engine.ok);
  const engine = String(data.get('task-engine') || ai.engine[id] || engines[0]?.id || 'demo');
  ai.engine[id] = engine;
  const fresh = ai.chat?.[id] === 'new' || !detail.chat;
  const publish = data.get('task-publish') === 'on';
  // The model and the level from the second button: the cloud's, or Claude Code's and Codex's on the computer.
  const cloudChoice = { ...(data.get('task-model') ? { model: String(data.get('task-model')) } : {}), ...(data.get('task-effort') ? { effort: String(data.get('task-effort')) } : {}) };
  dictation?.stop();
  try {
    const files = ai.attachments[id] || [];
    await Promise.all(files.filter(item => item.task).map(item => item.task));
    if (files.some(item => item.status === 'error')) throw new Error('Убери файлы с ошибкой');
    const { task } = await apiCall('POST', `/api/workspaces/${encodeURIComponent(id)}/tasks`, { prompt, mode: ai.mode, engine, ...(fresh ? { newChat: true } : { chatId: detail.chat }), attachments: files.map(item => item.id), ...(publish ? { publish: true } : {}), ...cloudChoice });
    joinChat(detail, task);
    if (!detail.tasks.some(item => item.id === task.id)) detail.tasks.push(task);
    for (const item of files) if (item.preview) URL.revokeObjectURL(item.preview);
    ai.attachments[id] = [];
    ai.draft = '';
    ai.sending = false;
    render();
    scrollRunsToEnd();
  } catch (error) {
    ai.sending = false;
    renderKeepingInput();
    guideTaskError(error.message, document.querySelector?.(`#task-form[data-id="${id}"]`));
  }
}

function renderEditor() {
  const panes = [['files', 'folder', 'Файлы'], ['code', 'code', 'Код'], ['assistant', 'sparkle', 'ИИ']];
  const welcome = `<div class="ai-welcome"><span class="ai-orb">${icon('sparkle')}</span><h2>Редактор в браузере</h2><p class="muted-line">Открывай папку, GitHub или пример, правь файлы и скачивай. Задачи для ИИ — в подключённых проектах.</p><div class="suggestions"><button class="suggestion" data-action="sample-prompt">Разобраться в проекте</button><button class="suggestion" data-action="explain-file">Объяснить ${escapeHtml(selectedFile?.path || 'файл')}</button><button class="suggestion" data-action="readme">${icon('download')} README</button></div></div>`;
  const chat = messages.length ? messages.map(message => `<div class="msg ${message.role}">${escapeHtml(message.text)}${message.link ? `<a class="btn btn-primary btn-xs" href="${message.link}">Подключить компьютер</a>` : ''}</div>`).join('') : welcome;
  return `<div class="page wide">${aiNav('editor')}<div class="ws-head-editor">${sourceChip('#/ai/connect/folder')}</div><div class="ws-tabs" role="tablist">${panes.map(([id, iconName, label]) => `<button class="${workspacePane === id ? 'on' : ''}" data-action="pane" data-id="${id}" role="tab" aria-selected="${workspacePane === id}">${icon(iconName)}${label}</button>`).join('')}</div><div class="workspace" data-pane="${workspacePane}"><aside class="pane pane-files"><div class="pane-head"><b>Файлы проекта</b><span>${files.length}</span></div>${files.slice(0, 150).map(file => `<button class="file-row ${selectedFile?.path === file.path ? 'active' : ''}" data-action="file" data-path="${escapeHtml(file.path)}">${icon(fileIcon(file.path))}<span>${escapeHtml(file.path)}</span></button>`).join('')}<button class="add-source" data-action="connections">${icon('plus')} Источник</button></aside><section class="pane pane-code"><div class="pane-head"><span class="file-name">${escapeHtml(selectedFile?.path || 'Файл не выбран')}</span><span class="pane-actions"><button class="icon-btn" data-action="download-file" aria-label="Скачать файл">${icon('download')}</button>${selectedFile?.handle ? `<button class="icon-btn accent" data-action="write-file" aria-label="Сохранить в папку">${icon('check')}</button>` : ''}</span></div><textarea id="file-editor" aria-label="Содержимое файла" spellcheck="false">${escapeHtml(selectedFile?.content || '')}</textarea></section><section class="pane pane-ai"><div class="pane-head"><b>${icon('sparkle')} Помощник</b><small class="tag">без модели</small></div><div class="chat" id="chat">${chat}</div><form id="prompt-form" class="composer"><label class="sr-only" for="prompt">Задача для проекта</label><textarea id="prompt" name="prompt" rows="1" placeholder="Опиши задачу…" required>${escapeHtml(promptDraft)}</textarea>${voiceButton()}<button type="submit" aria-label="Отправить задачу">${icon('send')}</button></form></section></div></div>`;
}

/* Dialogs */

function showDialog(content, context = null) {
  const wasOpen = modal.open;
  if (modal.dataset.kind === 'publish' && context?.kind !== 'publish') forgetPublishDraft();
  dialogContext = context;
  modal.dataset.kind = context?.kind || '';
  delete modal.dataset.topupView;
  modal.classList?.toggle?.('side', Boolean(context?.side));
  modal.innerHTML = `<div class="grabber" aria-hidden="true"></div><button class="modal-close" data-action="close-modal" aria-label="Закрыть">${icon('close')}</button>${content}`;
  // A post opens at full height. On a phone a swipe down drops it to 70%, the next one closes it; a post
  // that re-renders while open keeps where it was.
  const detent = context?.kind === 'project' && isPhone() && wasOpen ? sheetDetent : 'full';
  if (!wasOpen) {
    resetSheet();
    sheetDetent = detent;
    if (detent === 'half') setSheetOffset(0);
    modal.showModal();
    modal.focus?.({ preventScroll: true });
    modal.scrollTop = 0;
  } else if (detent !== sheetDetent) {
    sheetDetent = detent;
    setSheetOffset(0, true);
  }
  modal.dataset.detent = sheetDetent;
  modal.classList.toggle('scrolled', modal.scrollTop > 8);
}

function isPhone() {
  return Boolean(window.matchMedia?.('(max-width: 760px)').matches);
}

function closeDialog() {
  if (swapPlayerForReview() || payStepBack() || topupStepBack()) return;
  connectionVersion += 1;
  if (dialogContext?.kind === 'publish' && dialogContext.id && projectById(dialogContext.id)) {
    const id = dialogContext.id;
    postDraft = null;
    clearPublishMedia();
    openProject(id);
    return;
  }
  if (modal.open) modal.close();
  dialogContext = null;
  if (route().section === 'project') {
    if (projectTrail.at(-1) === location.hash) {
      projectTrail.pop();
      history.back();
    } else location.hash = '#/feed';
  } else if (screenStale && document.body.dataset.view !== 'feed') renderKeepingInput();
}

// A step inside the app: the hash goes into the history and onto the trail, so «back» and closing return here.
function stepInto(hash) {
  location.hash = hash;
  projectTrail.push(location.hash);
}

// «Back» from the updates or from one update: one step down while it was ours, else to the post itself.
function postBack(projectId) {
  if (projectTrail.at(-1) === location.hash && projectTrail.length > 1) {
    projectTrail.pop();
    history.back();
  } else go(`#/project/${encodeURIComponent(projectId)}`);
}

// «К посту»: down the trail to the post when it is there, else the post in place of this page.
function backToPost(projectId) {
  const target = `#/project/${encodeURIComponent(projectId)}`;
  const at = projectTrail.lastIndexOf(target);
  if (at >= 0 && projectTrail.at(-1) === location.hash && at < projectTrail.length - 1) {
    const steps = projectTrail.length - 1 - at;
    projectTrail.length = at + 1;
    history.go(-steps);
  } else go(target);
}

function navigateToProject(id) {
  trackSignal(projectById(id), 'open');
  stepInto(`#/project/${encodeURIComponent(id)}`);
}

function navigateToUpdates(id) {
  stepInto(`#/project/${encodeURIComponent(id)}/updates`);
}

function commentsHtml(project) {
  return `<div class="comments-zone" data-comments="${escapeHtml(project.id)}">${commentsInner(project)}</div>`;
}

// Interest of a post: support, saves and how much of it people actually watch.
// Interest of a post in one line: a ring with the score, a word for it and the numbers behind it. A tap
// opens what the score means. Before, the same took a header, a meter and a grid of four tiles.
function interestHtml(project) {
  const stats = cleanStats(statsFor(project));
  const quality = projectQuality({ ...project, votes: voteCount(project), saves: savesCount(project) }, stats);
  const score = Math.round(quality.score * 100);
  const word = stats.impressions < 5 ? 'пока мало показов' : score >= 75 ? 'очень высокий' : score >= 50 ? 'высокий' : score >= 25 ? 'средний' : 'низкий';
  const votes = voteCount(project);
  const saves = savesCount(project);
  const facts = [
    `${votes} нравится`,
    `${saves} ${plural(saves, 'сохранил', 'сохранили', 'сохранили')}`,
    stats.impressions ? `${Math.round(quality.retention * 100)}% досмотрели` : '',
    `${number.format(stats.impressions)} ${plural(stats.impressions, 'показ', 'показа', 'показов')}`
  ].filter(Boolean).join(' · ');
  return `<details class="interest"><summary><span class="interest-ring" style="--p:${score}" aria-hidden="true"><b>${score}</b></span><span class="interest-text"><b>Интерес <em>${word}</em></b><small>${facts}</small></span><i class="interest-more" aria-hidden="true">${icon('chevronDown')}</i></summary><p class="interest-explain">Оценка от 0 до 100: насколько пост досматривают, как редко пролистывают, как часто поддерживают, сохраняют, комментируют и открывают. Чем она выше, тем чаще лента показывает пост новым людям.</p>${isMine(project.handle) && online && me ? `<button class="text-link interest-stats" data-action="post-stats" data-id="${escapeHtml(project.id)}">${icon('chart')} Вся статистика поста ${icon('chevronRight')}</button>` : ''}</details>`;
}

const linkCta = { steam: 'В Steam', vkplay: 'В VK Play', itch: 'На itch.io', gog: 'В GOG', github: 'Код на GitHub', gitlab: 'Код на GitLab', appstore: 'В App Store', gplay: 'В Google Play', rustore: 'В RuStore', telegram: 'В Telegram', discord: 'В Discord', youtube: 'На YouTube', vk: 'Во VK', figma: 'В Figma' };

function externalLink(url, className, inner) {
  return `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer nofollow ugc">${inner}</a>`;
}

function storeGalleryHtml(project) {
  const count = slideKinds(project).length;
  const slidesHtml = Array.from({ length: count }, (_, index) => `<div class="store-slide" data-action="view-media" data-id="${escapeHtml(project.id)}" data-index="${index}" role="button" aria-label="Открыть на весь экран">${scene(project, index, 'preview')}</div>`).join('');
  const controls = count > 1
    ? `<button class="gallery-arrow prev" data-action="gallery" data-direction="-1" aria-label="Назад">${icon('chevronLeft')}</button><button class="gallery-arrow next" data-action="gallery" data-direction="1" aria-label="Дальше">${icon('chevronRight')}</button><div class="store-dots" aria-hidden="true">${Array.from({ length: count }, (_, index) => `<i class="${index ? '' : 'on'}"></i>`).join('')}</div>`
    : '';
  return `<div class="store-media"><div class="store-gallery">${slidesHtml}</div>${controls}</div>`;
}

// «$0.99», on sale «$4.99 −50%»: the price the Steam store shows, read when the post is made and every 12 hours.
function steamPriceText(project) {
  const price = project.steam?.price;
  if (!price || !Number.isFinite(price.amount)) return '';
  let text = price.text;
  if (!text) { try { text = new Intl.NumberFormat('en-US', { style: 'currency', currency: price.currency || 'USD' }).format(price.amount / 100); } catch { text = `$${(price.amount / 100).toFixed(2)}`; } }
  return `${text}${price.discount ? ` −${price.discount}%` : ''}`;
}

function storeLinksHtml(project) {
  const links = (project.links?.length ? project.links : [project.url]).map(linkKind).filter(Boolean);
  const [first, ...rest] = links;
  const rating = demoRatingText(project);
  const play = project.demo ? `<button class="btn btn-grad store-cta" data-action="play-demo" data-id="${escapeHtml(project.id)}">${icon('play')} Играть в браузере${rating ? ` <small class="cta-rating">★${rating} · ${project.demoRating.count}</small>` : ''}</button>` : '';
  const tracked = html => html.replace('<a ', `<a data-action="post-link" data-id="${escapeHtml(project.id)}" `);
  const primary = play ? play + (first ? tracked(externalLink(first.url, 'link-pill', `${icon(first.icon)}${escapeHtml(linkCta[first.kind] || first.label)}`)) : '') : first
    ? tracked(externalLink(first.url, 'btn btn-primary store-cta', `${icon(first.icon)} ${escapeHtml(first.kind === 'steam' && project.steam?.status === 'coming' ? 'В желаемое Steam' : linkCta[first.kind] || 'Открыть сайт')}${first.kind === 'steam' && steamPriceText(project) ? ` <small class="cta-price">${escapeHtml(steamPriceText(project))}</small>` : ''}`))
    : project.id === 'contour' ? `<button class="btn btn-primary store-cta" data-action="open-demo">${icon('play')} Попробовать</button>` : '';
  const trailer = safeUrl(project.video) ? externalLink(safeUrl(project.video), 'link-pill', `${icon('play')}Трейлер`) : '';
  const pills = rest.map(link => externalLink(link.url, 'link-pill', `${icon(link.icon)}${escapeHtml(link.label)}`)).join('');
  return primary || trailer || pills ? `<div class="store-cta-row">${primary}${trailer}${pills}</div>` : '';
}

function storeFactsHtml(project) {
  const list = (options, keys) => (keys || []).map(key => labelOf(options, key)).filter(Boolean).join(', ');
  const made = [...(project.ai ? ['ИИ'] : []), ...(project.madeWith || [])].join(', ');
  const seeking = list(postSeeking, project.seeking);
  return [
    ['flag', 'Стадия', labelOf(postStages, project.stage), ''],
    ['coins', 'Цена', steamPriceText(project) ? `${steamPriceText(project)} в Steam` : labelOf(postPricing, project.pricing), 'accent'],
    ['monitor', 'Платформы', list(postPlatforms, project.platforms), ''],
    ['gamepad', 'Режим игры', list(postPlayers, project.players), ''],
    ['users', 'Автор ищет', seeking ? `Ищет: ${seeking}` : '', ''],
    [project.ai ? 'sparkle' : 'code', 'Сделано с', made ? `Сделано с ${made}` : '', '']
  ].filter(([, , value]) => value);
}

function openProject(id) {
  const project = projectById(id);
  if (!project) return;
  const projectId = escapeHtml(project.id);
  const mine = isMine(project.handle);
  const theme = cleanTheme(project.theme);
  ensureFonts(fontFamiliesFor(project));
  const promotion = mine && online ? promotionHtml(project) : '';
  const page = project.page?.length ? pageHtml(project.page) : project.description && project.description !== project.summary ? `<p class="pb pb-text">${escapeHtml(project.description)}</p>` : '';
  const follow = mine ? '' : followPill(project.handle, 'small');
  document.querySelectorAll?.('video[data-feed-video]').forEach(video => video.pause?.());
  showDialog(`<article class="store ${themeClass(theme)}" style="${themeVars(theme)}"><div class="store-top">${storeGalleryHtml(project)}<div class="store-head"><div class="sheet-author"><button class="author-link" data-action="profile" data-handle="${escapeHtml(project.handle)}">${ringAvatar(project, '', userByHandle(project.handle), true)}<span><b>${escapeHtml(project.author)}${plusBadge(userByHandle(project.handle))}</b><small>${escapeHtml(categoryNames[project.category])}${project.createdAt ? ` · ${timeAgo(project.createdAt)}` : ''}</small></span></button>${follow}</div><h2 id="modal-title" class="store-title">${escapeHtml(project.title)}</h2><p class="store-summary">${escapeHtml(project.summary)}</p>${postActionsHtml(project)}${storeLinksHtml(project)}${versionsSectionHtml(project)}${supportSectionHtml(project)}${fundingContactHtml(project)}${aboutSectionHtml(project)}</div></div>${page ? `<div class="store-page">${page}</div>` : ''}${updatesHtml(project)}<div class="store-foot"><div data-playtest>${playtestCardHtml(project)}</div>${projectHubHtml(project) || promotion}${interestHtml(project)}<h3 class="sheet-sub">Комментарии <span>${commentCount(project)}</span></h3>${commentsHtml(project)}</div></article>`, { kind: 'project', id });
  const gallery = modal.querySelector?.('.store-gallery');
  if (gallery) loopTrack(gallery, 0, index => syncGalleryDots(gallery, index));
  freshProject(project.id);
}

/* Promotion and Plus: buying reach, and what it shows */

// Prices are in US dollars: $2.99, $10.
const usd = value => {
  const amount = Number(value) || 0;
  return `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
};
const shortDate = time => new Date(time).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
const hasPlusNow = () => Boolean(remote?.account?.plusUntil > Date.now());
const plusEndText = until => (until - Date.now() < 3 * 864e5 ? `${shortDate(until)}, ${new Date(until).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })}` : shortDate(until));

function promotionFor(projectId) {
  const list = (remote?.promotions || []).filter(item => item.projectId === projectId);
  return list.find(item => item.status === 'active') || list.find(item => item.status === 'pending') || null;
}

// The owner sees the campaign on the post: impressions so far, taps, the end date — or an offer to start one.
function promotionHtml(project) {
  const promotion = promotionFor(project.id);
  const id = escapeHtml(project.id);
  if (promotion?.status === 'active') {
    const share = Math.min(100, Math.round(promotion.shown / Math.max(1, promotion.impressions) * 100));
    return `<div class="promo-status"><div class="promo-top"><span class="promo-live"><i></i>Продвигается</span><small>до ${shortDate(promotion.endsAt)}</small></div><div class="promo-bar"><i style="width:${share}%"></i></div><div class="promo-nums"><span><b>${promotion.shown.toLocaleString(uiLocale())}</b> из ${promotion.impressions.toLocaleString(uiLocale())} показов</span><span><b>${promotion.clicks}</b> переходов</span></div></div>`;
  }
  if (promotion?.status === 'pending') return `<div class="promo-status pending"><div class="promo-top"><span class="promo-live wait"><i></i>Ждёт оплаты</span><button class="link-btn" data-action="boost" data-id="${id}">Оплатить</button></div></div>`;
  return `<button class="promo-offer" data-action="boost" data-id="${id}"><span class="promo-icon">${icon('megaphone')}</span><span><b>Продвинуть пост</b><small>Покажем его в ленте между постами — от ${usd(boostPrice(boostPlans[0], hasPlusNow()))}</small></span>${icon('chevronRight')}</button>`;
}

function openBoost(projectId) {
  if (needLogin('Чтобы продвигать проекты, войди в аккаунт')) return;
  const project = projectById(projectId);
  if (!project) return;
  const plus = hasPlusNow();
  const plans = boostPlans.map(plan => `<label class="plan"><input type="radio" name="plan" value="${plan.id}" data-price="${boostPrice(plan, plus)}" ${plan.best ? 'checked' : ''}><span class="plan-card">${plan.best ? '<i class="plan-best">Выгодно</i>' : ''}<b>${plan.title}</b><em>до ${plan.impressions.toLocaleString(uiLocale())} показов</em><strong>${usd(boostPrice(plan, plus))}</strong>${plus ? `<s>${usd(plan.price)}</s>` : ''}</span></label>`).join('');
  const chosen = boostPlans.find(plan => plan.best) || boostPlans[0];
  const mode = remote?.config?.payments;
  showDialog(`<div class="sheet-body boost"><span class="boost-mark">${icon('megaphone')}</span><h2 id="modal-title">Продвинуть «${escapeHtml(project.title)}»</h2>${boostGiftsHtml(project)}<p class="lead">Пост будет появляться в ленте у других людей после каждых ${AD_EVERY} постов, с пометкой «Реклама». Перед ним край ленты подсвечивается и рекламу можно пропустить — смотрят те, кому интересно.</p><form id="boost-form" class="form" data-id="${escapeHtml(project.id)}"><div class="plan-grid">${plans}</div><p class="fine">Показ засчитывается один раз на человека за полчаса. Подписчики Плюс рекламу не видят.${plus ? ' Твоя скидка Плюс уже учтена.' : ''}</p>${mode === 'test' ? `<p class="test-note">${icon('lock')} Тестовый режим: оплата ещё не подключена, деньги не списываются.</p>` : ''}<p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit" ${mode ? '' : 'disabled'}>${mode ? `Оплатить <span data-boost-price>${usd(boostPrice(chosen, plus))}</span>` : 'Оплата скоро появится'}</button></form></div>`, { kind: 'boost', id: projectId });
}

// A quiet row in the profile settings; the loud offer only ever appears as an ad slot in the feed.
function plusRowHtml() {
  if (hasPlusNow()) {
    const ending = remote.account.plusUntil - Date.now() < 3 * 864e5;
    return `<button class="plus-row on ${ending ? 'ending' : ''}" data-action="plus"><span class="plus-mark small">${icon('crown')}</span><span><b>dotop Плюс</b><small>${ending ? 'Заканчивается' : 'Активен до'} ${plusEndText(remote.account.plusUntil)}</small></span><em>Продлить</em></button>`;
  }
  return `<button class="plus-row" data-action="plus"><span class="plus-mark small">${icon('crown')}</span><span><b>dotop Плюс</b><small>Без рекламы · ${usd(plusPlan.price)} в месяц</small></span>${icon('chevronRight')}</button>`;
}

const paywallReasons = {
  plus: ['crown', 'Больше возможностей во всех разделах', 'Лента без рекламы, ИИ-мир без тесных лимитов и заявки в Steam без очереди'],
  voice: ['mic', 'Голосовые комментарии — в Плюсе', 'Наговори отзыв до двух минут: автору проще понять, где ты застрял'],
  video2k: ['film', 'Видео в 2K — в Плюсе', 'Загружай ролики в 1440p и 60 кадров: геймплей и мелкий текст остаются чёткими'],
  look: ['palette', 'Оформи профиль по-своему', '18 живых тем, украшения аватарки, эффекты имени, статус и свой цвет']
};
let paywallAfter = null;

// The offer: what Plus gives, a free day for people who never had it, the first month at half price.
function openPaywall(reason = 'plus', after = null) {
  if (needLogin('Чтобы попробовать Плюс, войди в аккаунт')) return;
  paywallAfter = after;
  const [iconName, title, text] = paywallReasons[reason] || paywallReasons.plus;
  const account = remote?.account || {};
  const price = account.plusPrice || plusPlan.price;
  const discount = price < plusPlan.price ? Math.round((1 - price / plusPlan.price) * 100) : 0;
  const mode = remote?.config?.payments;
  const perks = [['crown', 'Значок Плюса у имени'], ['palette', '18 живых тем профиля, украшения аватарки, эффекты имени, статус, GIF или видео на аватарке'], ['mic', 'Голосовые комментарии'], ['film', 'Видео в постах в 2K: 1440p и 60 кадров'], ['eyeOff', 'Лента без рекламы'], ['megaphone', `−${Math.round(PLUS_DISCOUNT * 100)}% на продвижение и день в подарок каждый месяц`], ['users', `До ${playtestSlots.plus} тестеров в тест-задании и место выше в списке`], ['monitor', 'ИИ-мир и Steam: больше компьютеров, заявка без очереди']];
  const trial = account.plusTrial ? `<button class="btn btn-grad btn-block pw-trial" data-action="plus-trial">${icon('sparkle')} Попробовать бесплатно · ${plusPlan.trialHours} часа</button><small class="pw-fine">Без карты. Через сутки Плюс просто выключится — ничего не спишется.</small>` : '';
  const buy = mode ? `<button class="pw-buy ${trial ? '' : 'main'}" data-action="plus-pay"><span><b>${discount ? 'Первый месяц' : 'Месяц'} за ${usd(price)}</b><small>${discount ? `<s>${usd(plusPlan.price)}</s> дальше ${usd(plusPlan.price)} в месяц` : `${plusPlan.days} дней, без автопродления`}</small></span>${discount ? `<em>−${discount}%</em>` : icon('chevronRight')}</button>` : '<p class="pw-fine">Оплата скоро появится</p>';
  const sparks = sparksBalance() >= sparkPrices.plusWeek ? `<button class="gift-row" data-action="plus-sparks"><span class="row-mark">${icon('sparkle')}</span><span><b>Неделя за ${sparkPrices.plusWeek} искр</b><small>У тебя ${sparksBalance()} искр</small></span>${icon('chevronRight')}</button>` : '';
  openLayer(`<div class="paywall"><button class="icon-btn pw-close" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><div class="pw-hero"><i class="pw-orb a"></i><i class="pw-orb b"></i><i class="pw-orb c"></i><span class="pw-crown">${icon(iconName)}</span><span class="pw-kicker">${icon('crown')} ${escapeHtml(plusPlan.title)}</span><h2 id="layer-title">${escapeHtml(title)}</h2><p>${escapeHtml(text)}</p></div><ul class="pw-perks">${perks.map(([name, label], index) => `<li style="--i:${index}">${icon(name)}<span>${escapeHtml(label)}</span></li>`).join('')}</ul><details class="plus-more pw-compare"><summary>Сравнить: без Плюса и с Плюсом</summary>${plusCompareHtml()}</details><div class="pw-offer">${trial}${buy}${sparks}${mode === 'test' ? `<p class="test-note">${icon('lock')} Тестовый режим: деньги не списываются.</p>` : ''}</div></div>`, 'paywall');
}

async function startPlusTrial(button) {
  button.disabled = true;
  try {
    const result = await apiCall('POST', '/api/plus/trial');
    if (remote?.account) Object.assign(remote.account, { plusUntil: result.plusUntil, plusTrial: false, plusTrialNow: true });
    watchPlusEnd();
    closeLayer();
    toast('Плюс включён на 24 часа — пробуй');
    const after = paywallAfter;
    paywallAfter = null;
    await reloadAll({ rerender: false });
    syncScreen();
    after?.();
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
}

function openPlus() {
  if (needLogin('Чтобы оформить Плюс, войди в аккаунт')) return;
  if (!hasPlusNow()) { openPaywall('plus'); return; }
  closeLayer();
  const mode = remote?.config?.payments;
  const until = hasPlusNow() ? `<p class="fine">Сейчас Плюс действует до ${plusEndText(remote.account.plusUntil)} — новый месяц добавится сверху.</p>` : '';
  showDialog(`<div class="sheet-body plus-sheet"><span class="plus-mark big">${icon('crown')}</span><h2 id="modal-title">${plusPlan.title}</h2><p class="plus-price"><b>${usd(plusPlan.price)}</b> в месяц</p><ul class="plus-perks">${plusPlan.perks.slice(0, 3).map(perk => `<li>${icon('check')}${escapeHtml(perk)}</li>`).join('')}</ul>${plusPlan.perks.length > 3 ? `<details class="plus-more"><summary>Ещё ${plusPlan.perks.length - 3}</summary><ul class="plus-perks">${plusPlan.perks.slice(3).map(perk => `<li>${icon('check')}${escapeHtml(perk)}</li>`).join('')}</ul></details>` : ''}<details class="plus-more"><summary>Без Плюса и с Плюсом</summary>${plusCompareHtml()}</details>${until}${sparksBalance() >= sparkPrices.plusWeek ? `<button class="gift-row" data-action="plus-sparks"><span class="row-mark">${icon('sparkle')}</span><span><b>Неделя Плюса за ${sparkPrices.plusWeek} искр</b><small>У тебя ${sparksBalance()} искр</small></span>${icon('chevronRight')}</button>` : ''}${mode === 'test' ? `<p class="test-note">${icon('lock')} Тестовый режим: оплата ещё не подключена, деньги не списываются.</p>` : ''}<button class="btn btn-grad btn-block" data-action="plus-pay" ${mode ? '' : 'disabled'}>${mode ? `Продлить на месяц за ${usd(remote?.account?.plusPrice || plusPlan.price)}` : 'Оплата скоро появится'}</button></div>`, { kind: 'plus' });
}

// Paying: with several methods they open in place of the panel that asked (the Plus panel, the top-up, the
// boost) with «Назад» back to it — no menu on top of it. The card leads as a wide tile, the rest sit in a grid.
// A refusal shows right there, and another method can be tried at once. One method: nothing to choose.
const payNames = { balance: 'С баланса', test: 'Тестовая оплата', creem: 'Карта', stars: 'Telegram Stars', cryptobot: 'CryptoBot', nowpayments: 'NOWPayments', paypal: 'PayPal' };
let payView = null;

// A method with its own floor (Creem takes $1 and up) stays in sight below it, greyed out with its floor; the
// balance stays in sight too when it holds less than the price.
const payTooSmall = (method, what) => Boolean(method.lack) || (Number(method.min) > 0 && Number(what?.amount) > 0 && Number(what.amount) < Number(method.min));

function payTileHtml(method, wide = false, short = false) {
  const name = payNames[method.id] || method.label || method.id;
  const via = wide && method.id === 'creem' ? '<span class="pay-via">Creem</span>' : '';
  const hint = short ? method.lack || `Минимальная сумма — ${usd(method.min)}` : method.hint || '';
  return `<button type="button" class="pay-tile ${wide ? 'wide' : ''} ${short ? 'short' : ''}" data-action="pay-method" data-method="${escapeHtml(method.id)}" ${short ? 'disabled' : ''}><span class="pay-logo ${escapeHtml(method.id)}">${brandMark(method.id, icon(method.icon || 'coins'))}</span><span class="pay-name"><b>${escapeHtml(name)}</b><small>${escapeHtml(hint)}</small></span>${via}</button>`;
}

function payViewHtml(methods, what, withBack) {
  const wide = methods.filter(method => method.id === 'balance' || method.id === 'creem');
  const rest = methods.filter(method => !wide.includes(method));
  const summary = what?.title ? `<p class="pay-what"><span>${escapeHtml(what.title)}</span>${Number(what.amount) > 0 ? `<b>${usd(what.amount)}</b>` : ''}</p>` : '';
  return `<div class="pay-view" data-pay-view>${withBack ? `<button type="button" class="pay-back" data-action="pay-back">${icon('chevronLeft')} Назад</button>` : ''}<h2 class="pay-title" tabindex="-1">Способ оплаты</h2>${summary}<div class="pay-grid">${wide.map(method => payTileHtml(method, true, payTooSmall(method, what))).join('')}${rest.map(method => payTileHtml(method, false, payTooSmall(method, what))).join('')}</div><p class="pay-error" role="alert" hidden></p><p class="pay-note">Цены в долларах — сервис оплаты пересчитает в свою валюту.</p></div>`;
}

function openPayView(anchor, methods, what) {
  const surface = anchor?.closest?.('dialog[open]') || null;
  let saved = null;
  if (surface) {
    // What was there stays as it was (the typed sum, the chosen plan), only hidden, and comes back on «Назад».
    saved = document.createElement('div');
    saved.className = 'pay-saved';
    saved.hidden = true;
    for (const node of [...surface.childNodes]) if (!node.classList?.contains?.('grabber') && !node.classList?.contains?.('modal-close') && node.id !== 'publish-bars') saved.append(node);
    surface.append(saved);
    surface.insertAdjacentHTML('beforeend', payViewHtml(methods, what, true));
    surface.scrollTop = 0;
  } else showDialog(payViewHtml(methods, what, false), { kind: 'payment' });
  const host = surface || modal;
  const view = host.querySelector('[data-pay-view]');
  const state = { host, view, saved, waiting: null };
  const finish = () => { if (payView === state) payView = null; host.removeEventListener('close', onClose); host.removeEventListener('cancel', onCancel); };
  const onClose = () => { const resolve = state.waiting; state.waiting = null; finish(); resolve?.(''); };
  // Esc on a second layer (the Plus offer) steps back too; the main sheet does it through closeAnimated.
  const onCancel = event => { if (host === modal || event.target !== host || payView !== state) return; event.preventDefault(); payBack(); };
  host.addEventListener('close', onClose);
  host.addEventListener('cancel', onCancel);
  payView = state;
  // Focus on the heading, not a tile: a lit tile would look already chosen.
  view.querySelector('.pay-title')?.focus?.({ preventScroll: true });
  return {
    next: () => new Promise(resolve => { state.waiting = resolve; }),
    alive: () => payView === state && view.isConnected,
    busy(method) {
      view.querySelector('.pay-error').hidden = true;
      view.querySelector('.pay-grid').classList.add('busy');
      view.querySelectorAll('.pay-tile').forEach(tile => { tile.disabled = true; const on = tile.dataset.method === method; tile.classList.toggle('busy', on); if (on) tile.insertAdjacentHTML('beforeend', '<i class="spin" aria-hidden="true"></i>'); });
    },
    fail(message) {
      view.querySelector('.pay-grid').classList.remove('busy');
      view.querySelectorAll('.pay-tile').forEach(tile => { tile.disabled = tile.classList.contains('short'); tile.classList.remove('busy'); tile.querySelector('.spin')?.remove(); });
      const line = view.querySelector('.pay-error');
      line.textContent = message;
      line.hidden = false;
      haptic('warn');
    },
    // The payment is on its way (another page or the Telegram wait): this view is done, its sheet stays as is.
    done: finish
  };
}

function payChoose(method) {
  const resolve = payView?.waiting;
  if (!resolve || !method) return;
  payView.waiting = null;
  resolve(method);
}

// «Назад»: the panel that asked comes back as it was; the purchase is called off.
function payBack() {
  const state = payView;
  if (!state) return false;
  const { host, view, saved } = state;
  if (!saved || !view.isConnected) return false;
  view.remove();
  for (const node of [...saved.childNodes]) saved.before(node);
  saved.remove();
  host.scrollTop = 0;
  const resolve = state.waiting;
  state.waiting = null;
  payView = null;
  resolve?.('');
  return true;
}

// A swipe, the X or Esc on the methods inside the main sheet: back to what was there instead of closing.
function payStepBack() {
  if (!payView || payView.host !== modal || !payView.saved || !modal.open) return false;
  modal.classList?.remove?.('sheet-closing');
  resetSheet();
  return payBack();
}

// Buys through the server: asks the method when there is a choice, then follows the payment. Resolves to
// null when the buyer goes back without paying.
async function buy(anchor, path, body = {}, what = null) {
  const mode = remote?.config?.payments;
  let methods = mode === 'live' ? remote?.config?.payMethods || [] : [];
  // The balance is the wallet on top: with money on it, it pays for everything but itself, first in the list.
  const balance = Number(remote?.account?.balanceUsd) || 0;
  if (balance > 0 && path !== '/api/cloud/topup' && Number(what?.amount) > 0) {
    const lack = balance + 1e-9 < Number(what.amount) ? `На балансе ${usd(balance)} — не хватает` : '';
    const others = methods.length ? methods : [{ id: 'test', hint: 'Без денег, для проверки', icon: 'lock' }];
    methods = [{ id: 'balance', hint: `На балансе ${usd(balance)} — спишем сразу`, icon: 'coins', lack }, ...others];
  }
  if (methods.length <= 1) {
    const method = methods[0]?.id || '';
    const { payment } = await apiCall('POST', path, { ...body, ...(method ? { method } : {}) });
    handlePayment(payment);
    return payment;
  }
  const view = openPayView(anchor, methods, what);
  for (;;) {
    const method = await view.next();
    if (!method) return null;
    view.busy(method);
    try {
      const { payment } = await apiCall('POST', path, { ...body, ...(method === 'test' ? {} : { method }) });
      view.done();
      handlePayment(payment);
      return payment;
    } catch (error) {
      if (!view.alive()) throw error;
      view.fail(error.message);
    }
  }
}

// A payment in Telegram (Stars, CryptoBot) opens there; the page waits and checks until it settles.
async function waitForPayment(payment) {
  const telegram = /^https:\/\/t\.me\//.test(payment.confirmationUrl);
  const where = payment.method === 'stars' ? `${payment.stars} ⭐ в Telegram` : telegram ? 'счёт в Telegram' : 'страница оплаты';
  showDialog(`<div class="sheet-body pay-wait"><span class="boost-mark">${icon(payment.method === 'stars' ? 'star' : 'coins')}</span><h2 id="modal-title">Оплата ${usd(payment.amount)}</h2><p class="lead">${escapeHtml(payment.description)}</p><p class="pay-wait-state"><i class="spin"></i><span>Открыли ${escapeHtml(where)}. Оплати там — эта страница обновится сама.</span></p><a class="btn btn-grad btn-block" href="${escapeHtml(payment.confirmationUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')} Открыть оплату ещё раз</a><button class="link-btn" data-action="close-modal">Закрыть</button></div>`, { kind: 'payment' });
  for (let attempt = 0; attempt < 200 && modal.open; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    try {
      const { payment: now } = await apiCall('GET', `/api/payments/${encodeURIComponent(payment.id)}`);
      if (now.status === 'succeeded') { haptic('success'); await afterPayment(now); return; }
      if (now.status === 'canceled') { toast('Счёт отменён или истёк — начни оплату заново'); if (modal.open) modal.close(); return; }
    } catch {}
  }
}

// Real payments: Telegram ones open in Telegram while this page waits; PayPal and NOWPayments lead to
// their page and back. In test mode a stand-in step confirms without money.
function handlePayment(payment) {
  if (payment.status === 'succeeded') { haptic('success'); afterPayment(payment); return; }
  if (payment.mode === 'live' && payment.confirmationUrl) {
    if (/^https:\/\/t\.me\//.test(payment.confirmationUrl) || payment.method === 'stars' || payment.method === 'cryptobot') {
      window.open?.(payment.confirmationUrl, '_blank', 'noopener');
      waitForPayment(payment);
    } else location.href = payment.confirmationUrl;
    return;
  }
  showDialog(`<div class="sheet-body pay-test"><span class="boost-mark">${icon('lock')}</span><h2 id="modal-title">Оплата ${usd(payment.amount)}</h2><p class="lead">${escapeHtml(payment.description)}</p><p class="test-note">${icon('lock')} Тестовый режим: оплата ещё не подключена, деньги не списываются.</p><button class="btn btn-grad btn-block" data-action="pay-test" data-id="${escapeHtml(payment.id)}">Оплатить (тест)</button><button class="link-btn" data-action="close-modal">Отмена</button></div>`, { kind: 'payment' });
}

async function payTest(paymentId, button) {
  if (button) button.disabled = true;
  try {
    const { payment } = await apiCall('POST', `/api/payments/${encodeURIComponent(paymentId)}/test`);
    await afterPayment(payment);
  } catch (error) {
    if (button) button.disabled = false;
    toast(error.message);
  }
}

// A gift that ran short of sparks and sent its giver to buy them: where to come back after the purchase.
let giftResume = null;

async function afterPayment(payment) {
  const resume = payment.kind === 'sparks' && giftResume && layer?.open && layer.dataset.kind === 'gift' ? giftResume : null;
  giftResume = null;
  if (resume) {
    await reloadAll({ rerender: false });
    openGift(resume.projectId, resume.giftId, resume.options);
    toast(`Готово: +${String(payment.description).replace(/ для dotop$/, '')} — теперь можно подарить`);
    return;
  }
  await reloadAll({ rerender: false });
  if (modal.open) { modal.close(); dialogContext = null; }
  feedOrder = null;
  render();
  if (payment.kind === 'promotion') {
    const promotion = (remote?.promotions || []).find(item => item.paymentId === payment.id);
    if (promotion) openProject(promotion.projectId);
    toast('Готово: пост продвигается в ленте');
  } else if (payment.kind === 'cloud') toast(`Баланс пополнен на ${usd(payment.amount)}`);
  else if (payment.kind === 'sparks') toast(`Готово: +${String(payment.description).replace(/ для dotop$/, '')}`);
  else if (payment.kind === 'service') toast('Оплачено — издатель берёт заказ в работу');
  else toast('Плюс подключён — лента без рекламы');
}

// Back from the payment page: ask the server (it asks the provider; PayPal: captures) until the payment settles.
async function checkReturnedPayment(paymentId) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const { payment } = await apiCall('GET', `/api/payments/${encodeURIComponent(paymentId)}`);
      if (payment.status === 'succeeded') { await afterPayment(payment); return; }
      if (payment.status === 'canceled') { toast('Оплата отменена'); return; }
    } catch { return; }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  toast('Оплата ещё обрабатывается — статус обновится сам');
}

/* Full-screen viewer: swipe sideways between photos, swipe up or down to go back to the post */

function viewerItemsFor(project) {
  const media = projectMedia(project);
  if (media.length) return media.map(item => item.type === 'video'
    ? `<video src="${item.url}" ${uploadUrl(item.poster) ? `poster="${item.poster}"` : ''} controls playsinline preload="metadata"></video>`
    : `<img src="${item.url}" alt="${escapeHtml(project.title)}" draggable="false">`);
  return slideKinds(project).map((_, index) => `<div class="viewer-scene">${scene(project, index, 'player')}</div>`);
}

function openViewer(items, index = 0, { back = 'к посту' } = {}) {
  if (!items.length || typeof document.createElement !== 'function') return;
  let viewer = document.querySelector('#viewer');
  if (!viewer || !viewer.showModal) {
    viewer = document.createElement('dialog');
    viewer.id = 'viewer';
    viewer.className = 'viewer';
    viewer.setAttribute('aria-label', 'Просмотр');
    document.body.appendChild(viewer);
    bindViewer(viewer);
  }
  const arrows = items.length > 1 ? `<button class="viewer-arrow prev" data-action="viewer-step" data-direction="-1" aria-label="Предыдущее">${icon('chevronLeft')}</button><button class="viewer-arrow next" data-action="viewer-step" data-direction="1" aria-label="Следующее">${icon('chevronRight')}</button>` : '';
  viewer.innerHTML = `<div class="viewer-top"><span class="viewer-count">${index + 1} / ${items.length}</span><button class="viewer-close" data-action="viewer-close" aria-label="Закрыть">${icon('close')}</button></div><div class="viewer-track">${items.map((item, position) => `<div class="viewer-slide" data-index="${position}">${item}</div>`).join('')}</div>${arrows}<p class="viewer-hint">${window.matchMedia?.('(hover: none)').matches ? `Свайп вверх или вниз — назад ${back}` : `Esc или клик мимо — назад ${back}`}</p>`;
  modal.querySelectorAll?.('video').forEach(video => video.pause?.());
  viewer.style.removeProperty('--fade');
  viewer.showModal();
  // The phone's Back (Android) or the back swipe closes the viewer instead of leaving the page.
  if (!history.state?.viewer) history.pushState?.({ ...(history.state || {}), viewer: true }, '');
  const track = viewer.querySelector('.viewer-track');
  track.scrollLeft = index * track.clientWidth;
  if (items.length > 1) loopTrack(track, index, () => syncViewer(viewer));
  syncViewer(viewer);
}

function syncViewer(viewer) {
  const track = viewer.querySelector('.viewer-track');
  if (!track) return;
  const index = loopIndex(track);
  const slidesList = track.querySelectorAll('.viewer-slide:not([data-copy])');
  const count = viewer.querySelector('.viewer-count');
  if (count) count.textContent = `${index + 1} / ${slidesList.length}`;
  const looping = Boolean(track.dataset.loop);
  viewer.querySelector('.viewer-arrow.prev')?.toggleAttribute('disabled', !looping && index === 0);
  viewer.querySelector('.viewer-arrow.next')?.toggleAttribute('disabled', !looping && index >= slidesList.length - 1);
  slidesList.forEach((slide, position) => { if (position !== index) slide.querySelector('video')?.pause(); });
}

function stepViewer(direction) {
  const track = document.querySelector('#viewer .viewer-track');
  track?.scrollBy({ left: direction * track.clientWidth, behavior: 'smooth' });
}

function closeViewer(direction = 0, fromHistory = false) {
  const viewer = document.querySelector('#viewer');
  if (!viewer?.open || viewer.classList.contains('closing')) return;
  if (!fromHistory && history.state?.viewer) history.back();
  const slide = viewer.querySelector('.viewer-drag');
  viewer.classList.add('closing');
  if (slide) slide.style.transform = `translateY(${direction * innerHeight}px)`;
  setTimeout(() => {
    viewer.querySelectorAll('video').forEach(video => video.pause());
    viewer.close();
    viewer.classList.remove('closing');
  }, direction ? 200 : 0);
}

if (typeof window.addEventListener === 'function') window.addEventListener('popstate', () => { if (document.querySelector?.('#viewer')?.open && !history.state?.viewer) closeViewer(0, true); });

function bindViewer(viewer) {
  let drag = null;
  viewer.addEventListener('scroll', () => syncViewer(viewer), { capture: true, passive: true });
  viewer.addEventListener('cancel', event => { if (event.target !== viewer) return; event.preventDefault(); closeViewer(); });
  viewer.addEventListener('click', event => {
    if (event.target.classList?.contains('viewer-slide') || event.target === viewer) closeViewer();
  });
  viewer.addEventListener('touchstart', event => {
    const slide = event.target.closest('.viewer-slide');
    drag = event.touches.length === 1 && slide && !event.target.closest('video') ? { slide, x: event.touches[0].clientX, y: event.touches[0].clientY, dy: 0, vertical: null, time: event.timeStamp } : null;
  }, { passive: true });
  viewer.addEventListener('touchmove', event => {
    if (!drag) return;
    const dx = event.touches[0].clientX - drag.x;
    const dy = event.touches[0].clientY - drag.y;
    if (drag.vertical === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.vertical = Math.abs(dy) > Math.abs(dx);
      if (!drag.vertical) { drag = null; return; }
      drag.slide.classList.add('viewer-drag');
    }
    if (event.cancelable) event.preventDefault();
    drag.dy = dy;
    drag.slide.style.transform = `translateY(${dy}px) scale(${1 - Math.min(0.15, Math.abs(dy) / 2400)})`;
    viewer.style.setProperty('--fade', String(Math.max(0.2, 1 - Math.abs(dy) / 500)));
  }, { passive: false });
  viewer.addEventListener('touchend', event => {
    if (!drag?.vertical) { drag = null; return; }
    const { dy, slide, time } = drag;
    drag = null;
    const fast = Math.abs(dy) / Math.max(1, event.timeStamp - time) > 0.5;
    if (Math.abs(dy) > 90 || (fast && Math.abs(dy) > 30)) closeViewer(Math.sign(dy));
    else {
      slide.style.transform = '';
      viewer.style.removeProperty('--fade');
      setTimeout(() => slide.classList.remove('viewer-drag'), 250);
    }
  });
}

function syncGalleryDots(gallery, index = loopIndex(gallery)) {
  gallery.parentElement?.querySelectorAll?.('.store-dots i').forEach((dot, position) => dot.classList.toggle('on', position === index));
}

// A horizontal track of photos that never ends: copies of the last and the first photo sit at the
// opposite ends, and landing on a copy quietly jumps to the real photo. Swipes, arrows and dots work as
// before; only the end is gone.
function loopIndex(track) {
  const raw = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const count = Number(track.dataset?.count) || 0;
  return track.dataset?.loop && count ? ((raw - 1) % count + count) % count : raw;
}

function loopTrack(track, start = 0, onChange = null) {
  const slidesList = [...(track?.children || [])];
  if (!track || slidesList.length < 2 || track.dataset.loop || typeof requestAnimationFrame !== 'function') return;
  const count = slidesList.length;
  const head = slidesList[count - 1].cloneNode(true);
  const tail = slidesList[0].cloneNode(true);
  for (const copy of [head, tail]) { copy.dataset.copy = '1'; copy.setAttribute('aria-hidden', 'true'); copy.querySelectorAll('video').forEach(video => video.removeAttribute('autoplay')); }
  track.insertBefore(head, slidesList[0]);
  track.appendChild(tail);
  track.dataset.loop = '1';
  track.dataset.count = String(count);
  const jump = position => {
    track.style.scrollSnapType = 'none';
    track.scrollLeft = position * track.clientWidth;
    void track.offsetWidth;
    track.style.scrollSnapType = '';
  };
  jump(start + 1);
  requestAnimationFrame(() => jump(start + 1));
  let timer = 0;
  const settle = () => {
    const raw = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (raw === 0) jump(count);
    else if (raw === count + 1) jump(1);
    onChange?.(loopIndex(track));
  };
  track.addEventListener('scroll', () => {
    onChange?.(loopIndex(track));
    clearTimeout(timer);
    timer = setTimeout(settle, 110);
  }, { passive: true });
  track.addEventListener('scrollend', () => { clearTimeout(timer); settle(); });
}

function openComments(id) {
  const project = projectById(id);
  if (project) freshProject(id);
  if (project) showDialog(`<div class="sheet-body"><h2 id="modal-title" class="sheet-title">Комментарии <span>${commentCount(project)}</span></h2>${commentsHtml(project)}</div>`, { kind: 'comments', id });
}

function chipRadio(name, options, checked) {
  return `<div class="chip-radio">${options.map(([value, label, iconName]) => `<label><input type="radio" name="${name}" value="${escapeHtml(value)}" ${value === checked ? 'checked' : ''}><span>${iconName ? icon(iconName) : ''}${label}</span></label>`).join('')}</div>`;
}

const MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm';

function mediaVisual(item) {
  const poster = item.posterPreview || item.posterUrl;
  if (item.type === 'video') return `${poster ? `<img src="${escapeHtml(poster)}" alt="">` : `<video src="${escapeHtml(item.preview)}#t=0.1" muted playsinline preload="metadata"></video>`}<span class="play-mark small">${icon('play')}</span>`;
  return `<img src="${escapeHtml(item.preview)}" alt=""${item.focus ? ` style="${focusStyle(item.focus)}"` : ''}>`;
}

function mediaStateHtml(item, big = false) {
  if (item.status === 'error') return `<span class="tile-state error" data-action="media-error" data-id="${item.id}">${icon('close')}${big ? `<small>${escapeHtml(item.error || 'Не загрузилось')}</small>${item.retry ? `<button type="button" class="tile-retry" data-action="media-retry" data-id="${item.id}">Повторить</button>` : ''}` : ''}</span>`;
  if (item.status === 'done') return item.url && item.file ? `<span class="tile-state done" aria-label="Загружено">${icon('check')}</span>` : '';
  const percent = Math.round((item.progress || 0) * 100);
  // A video is first compressed on the device («Сжимаем»), then uploaded (the percent alone), and when it arrives
  // above its quality the server compresses it too («Сервер»).
  const label = item.status === 'processing' ? 'Готовим' : item.status === 'compressing' ? `Сжимаем ${percent}%` : item.status === 'server' ? `Сервер ${percent}%` : `${percent}%`;
  return `<span class="tile-state busy ${item.status === 'processing' ? 'spin' : ''} ${['compressing', 'server'].includes(item.status) ? 'squeeze' : ''}" style="--p:${item.status === 'processing' ? 25 : percent}"><i></i><small>${label}</small></span>`;
}

const MEDIA_BUSY = ['processing', 'compressing', 'uploading', 'server'];

function pickStatusHtml() {
  const busy = publishMedia.filter(item => MEDIA_BUSY.includes(item.status)).length;
  const squeezing = publishMedia.some(item => item.status === 'compressing');
  const serverSide = publishMedia.some(item => item.status === 'server');
  const failed = publishMedia.filter(item => item.status === 'error').length;
  const summary = failed
    ? `<span class="pick-summary error">${icon('close')} Не загрузилось: ${failed}</span>`
    : busy ? `<span class="pick-summary">${icon('refresh')} ${squeezing ? 'Сжимаем видео' : serverSide ? 'Сервер сжимает видео' : 'Загружаем'}: ${busy} из ${publishMedia.length}</span>`
    : `<span class="pick-summary done">${icon('check')} Готово: ${publishMedia.length} ${plural(publishMedia.length, 'файл', 'файла', 'файлов')}</span>`;
  return `<p class="pick-status">${summary}${publishMedia.length > 1 ? '<span>Нажми на миниатюру — она станет обложкой</span>' : ''}</p>`;
}

function imagePickerHtml() {
  const input = `<input class="file-cover" type="file" name="images" accept="${MEDIA_ACCEPT}" multiple aria-label="Фото, GIF или видео">`;
  if (!online) return `<div class="drop offline"><span class="drop-icon">${icon('image')}</span><b>Обложкой станет название</b><small>Фото и видео можно загрузить на сайте с аккаунтом</small></div>`;
  if (!publishMedia.length) return `<label class="drop">${input}<span class="drop-icon">${icon('upload')}</span><b>Добавь фото, GIF или видео</b><small>${isCompact() ? 'Нажми, чтобы выбрать' : 'Перетащи сюда или нажми'} · до 8 файлов</small><span class="drop-hint">Первое станет обложкой. Без файлов обложкой будет название на цвете страницы</span></label>`;
  const [cover, ...rest] = publishMedia;
  const thumbs = rest.map((item, index) => `<span class="pick-thumb" data-media="${item.id}" data-look="${escapeHtml(mediaLook(item))}">${mediaVisual(item)}${mediaStateHtml(item)}<button type="button" class="pick-make-cover" data-action="media-cover" data-index="${index + 1}" aria-label="Сделать обложкой"></button><button type="button" class="pick-remove" data-action="remove-image" data-index="${index + 1}" aria-label="Убрать">${icon('close')}</button></span>`).join('');
  return `<div class="pick-cover" data-media="${cover.id}" data-look="${escapeHtml(mediaLook(cover))}">${mediaVisual(cover)}<em>${icon('image')} Обложка</em><button type="button" class="pick-focus" data-action="media-focus" data-index="0">${icon('eye')} Кадр в ленте</button>${mediaStateHtml(cover, true)}<button type="button" class="pick-remove" data-action="remove-image" data-index="0" aria-label="Убрать">${icon('close')}</button></div><div class="pick-strip">${thumbs}${publishMedia.length < 8 ? `<label class="pick-add">${input}${icon('plus')}<small>Ещё</small></label>` : ''}</div>${videoQualityHtml()}${pickStatusHtml()}`;
}

function plural(count, one, few, many) {
  return pluralFor(uiLang(), count, one, few, many);
}

function mediaLook(item) {
  return `${item.posterPreview || item.posterUrl || ''}|${item.preview || ''}|${item.focus ? JSON.stringify(item.focus) : ''}`;
}

function renderPicker() {
  const wrap = modal.querySelector?.('.image-pick-wrap');
  if (!wrap) return;
  const tiles = Array.from(wrap.querySelectorAll?.('[data-media]') || []);
  const same = tiles.length > 0 && tiles.length === publishMedia.length && tiles.every((tile, index) => tile.dataset.media === publishMedia[index].id && tile.dataset.look === mediaLook(publishMedia[index]));
  if (!same) {
    wrap.innerHTML = imagePickerHtml();
    savePublishDraft();
    return;
  }
  tiles.forEach((tile, index) => {
    tile.querySelector('.tile-state')?.remove();
    const html = mediaStateHtml(publishMedia[index], index === 0);
    const anchor = tile.querySelector('.pick-make-cover') || tile.querySelector('.pick-remove');
    if (html && anchor) anchor.insertAdjacentHTML('beforebegin', html);
  });
  const status = wrap.querySelector('.pick-status');
  const quality = wrap.querySelector('.vq');
  if (quality) quality.outerHTML = videoQualityHtml();
  else if (status) status.insertAdjacentHTML('beforebegin', videoQualityHtml());
  if (status) wrap.querySelector('.pick-status').outerHTML = pickStatusHtml();
  savePublishDraft();
}

async function imageToBlob(file, maxSide = 1600, square = false, quality = 0.85) {
  if (!file.type.startsWith('image/')) throw new Error('Это не картинка');
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => { const element = new Image(); element.onload = () => resolve(element); element.onerror = () => reject(new Error('Не удалось открыть картинку')); element.src = url; });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const sourceWidth = square ? side : image.naturalWidth;
    const sourceHeight = square ? side : image.naturalHeight;
    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    canvas.getContext('2d').drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToPhoto(canvas, quality);
    if (!blob) throw new Error('Не удалось сжать картинку');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Photos go up as WebP where the browser can write it: about a quarter to a third smaller than JPEG that looks
// the same, and a transparent PNG keeps its transparency instead of turning black. Safari's canvas cannot write
// WebP (it hands back a PNG), so there photos stay JPEG; the first try is remembered.
let webpWrites = null;
function canvasToPhoto(canvas, quality = 0.85) {
  const jpeg = resolve => canvas.toBlob(resolve, 'image/jpeg', quality);
  if (webpWrites === false) return new Promise(jpeg);
  return new Promise(resolve => canvas.toBlob(blob => {
    webpWrites = blob?.type === 'image/webp';
    if (webpWrites) resolve(blob); else jpeg(resolve);
  }, 'image/webp', quality));
}

// A small copy of the cover (the photo, or a video's frame) for the feed's grid and for loading ahead:
// about 480 px and 30–50 KB instead of a full picture of hundreds. Only the cover gets one — the grid shows
// nothing else. Without it the grid falls back to the full picture.
const THUMB_SIDE = 480;
async function coverThumb(item) {
  if (item.thumbUrl) return item.thumbUrl;
  const source = item.type === 'video' ? item.poster : item.blob;
  if (!source?.type?.startsWith?.('image/') || source.type === 'image/gif') return '';
  try {
    item.thumbUrl = await uploadBlob(await imageToBlob(source, THUMB_SIDE, false, 0.72), 'image');
  } catch {
    item.thumbUrl = '';
  }
  return item.thumbUrl;
}

async function videoPoster(file) {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    // iOS loads nothing until asked: load() plus a muted play() makes the first frame available.
    video.load?.();
    video.play?.().then(() => video.pause(), () => {});
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('no preview')); setTimeout(resolve, 4000); });
    video.currentTime = Math.min(0.5, (video.duration || 1) / 3);
    await new Promise(resolve => { video.onseeked = resolve; setTimeout(resolve, 2500); });
    if (!video.videoWidth) return null;
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return await canvasToPhoto(canvas, 0.82);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const MB = 1024 * 1024;
let mediaSeq = 0;
let mediaQueue = Promise.resolve();

// The video quality, like Telegram's choice when sending: SD 480p, HD 720p, Full HD 1080p (the default) or 2K 1440p
// with Plus — the largest frame the site keeps. The choice is remembered on this device; src/compress.js has the
// numbers, and the server compresses whatever arrives above the quality (server/video.mjs).
const VIDEO_QUALITY_KEY = 'dotop-video-quality';
const videoQualityNames = { sd: ['SD', '480p'], hd: ['HD', '720p'], fhd: ['Full HD', '1080p'], '2k': ['2K', '1440p'] };
let videoQuality = DEFAULT_VIDEO_QUALITY;
try { const saved = storage.getItem(VIDEO_QUALITY_KEY); if (VIDEO_QUALITIES.includes(saved)) videoQuality = saved; } catch {}
// 2K picked with Plus becomes Full HD once Plus has ended (and back when it is renewed).
const currentVideoQuality = () => allowedVideoQuality(videoQuality, hasPlusNow());

// Under the picked files when there is a video: four small choices and about how much the post's videos will weigh.
function videoQualityHtml() {
  const videos = publishMedia.filter(item => item.kind === 'video' && item.file);
  if (!videos.length) return '';
  const current = currentVideoQuality();
  const sizes = videos.every(item => item.source) ? videos.map(item => videoBytes(item.source, current, VIDEO_UPLOAD_LIMIT)) : [];
  const bytes = sizes.length && sizes.every(size => size > 0) ? sizes.reduce((sum, size) => sum + size, 0) : 0;
  const options = VIDEO_QUALITIES.map(quality => {
    const [name, frame] = videoQualityNames[quality];
    const on = quality === current;
    const locked = videoQualities[quality].plus && !hasPlusNow();
    const hint = locked ? `${frame} · с Плюсом` : frame;
    return `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-action="video-quality" data-quality="${quality}" title="${escapeHtml(hint)}" aria-label="${escapeHtml(`${name}, ${hint}`)}">${escapeHtml(name)}${locked ? `<i class="vq-lock">${icon('crown')}</i>` : ''}</button>`;
  }).join('');
  return `<div class="vq"><span class="vq-head">${icon('film')} Качество<small class="vq-size">${bytes ? `≈ ${sizeText(bytes)}` : ''}</small></span><div class="vq-seg" role="radiogroup" aria-label="Качество видео">${options}</div></div>`;
}

// A new quality: videos already compressed or uploaded at another one are prepared again from their files; one
// still waiting in the queue simply takes the new quality when its turn comes. 2K without Plus opens the offer.
function setVideoQuality(quality) {
  if (!VIDEO_QUALITIES.includes(quality)) return;
  if (videoQualities[quality].plus && !hasPlusNow()) {
    openPaywall('video2k', () => setVideoQuality(quality));
    return;
  }
  if (quality === currentVideoQuality() && quality === videoQuality) return;
  videoQuality = quality;
  try { storage.setItem(VIDEO_QUALITY_KEY, quality); } catch {}
  renderPicker();
  // Like Instagram: the choice shows at once, the videos are compressed again only once it settles — tapping
  // through the qualities starts no work, and «Опубликовать» right away applies it (see applyVideoQuality).
  clearTimeout(qualityTimer);
  qualityTimer = setTimeout(applyVideoQuality, QUALITY_SETTLE_MS);
}

const QUALITY_SETTLE_MS = 1200;
let qualityTimer = null;

// The same output in both qualities: kept as it is in both (a clip within both), or compressed to the same frame,
// frame rate and bitrate. Such a video keeps what is done — the compression and the upload.
function sameVideoOutput(source, from, to) {
  if (!source || !from) return false;
  const key = quality => {
    const plan = videoPlan(source, { quality });
    return plan.ready ? 'as-is' : `${plan.transcode}:${plan.width}x${plan.height}@${plan.fps}:${plan.bitrate}:${plan.tooLong}`;
  };
  return key(from) === key(to);
}

function applyVideoQuality() {
  clearTimeout(qualityTimer);
  qualityTimer = null;
  const quality = currentVideoQuality();
  let changed = false;
  for (const item of publishMedia) {
    if (item.kind !== 'video' || !item.file || item.waiting || item.quality === quality) continue;
    if (item.status === 'processing' && !item.running) continue;
    if (sameVideoOutput(item.source, item.quality, quality)) { item.quality = quality; continue; }
    changed = true;
    item.redo = true;
    item.cancel?.();
    item.request?.abort?.();
    item.blob = null;
    item.url = '';
    item.parts = null;
    item.quality = '';
    item.status = 'processing';
    item.progress = 0;
    queueMedia(item);
  }
  if (changed) renderPicker();
}

function queueMedia(item) {
  item.waiting = true;
  item.task = mediaQueue = mediaQueue.then(() => prepareMedia(item));
}

function mediaKind(file) {
  if (file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name || '')) return 'video';
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name || '')) return 'image';
  return '';
}

function sizeText(bytes) {
  return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0).replace('.', ',')} МБ`;
}

// Tiles appear at once; each file is then prepared and uploaded in the background, one after another.
function addPublishFiles(fileList) {
  const files = Array.from(fileList || []);
  const room = Math.max(0, 8 - publishMedia.length);
  if (files.length > room) toast(`Можно до 8 файлов — добавлено ${room}`);
  const added = files.slice(0, room).map(file => ({ id: `m${++mediaSeq}`, type: mediaKind(file) || 'image', kind: mediaKind(file), file, preview: URL.createObjectURL(file), status: 'processing', progress: 0 }));
  if (!added.length) return;
  publishMedia.push(...added);
  renderPicker();
  // A video's frame and length are read at once (without decoding it), so the quality choice shows sizes.
  for (const item of added) if (item.kind === 'video') probeVideo(item.file).then(source => {
    if (!source || !liveMedia(item)) return;
    item.source = source;
    renderPicker();
  });
  for (const item of added) queueMedia(item);
}

async function prepareMedia(item) {
  item.waiting = false;
  if (!liveMedia(item)) return;
  // A newer preparation (another quality) makes this one stale: it stops at its next step and says nothing.
  const run = item.run = (item.run || 0) + 1;
  item.redo = false;
  item.running = true;
  const stale = () => !liveMedia(item) || item.run !== run || item.redo;
  item.status = 'processing';
  item.error = '';
  item.retry = false;
  item.progress = 0;
  renderPicker();
  try {
    if (!item.kind) throw new Error('Это не фото и не видео');
    if (item.kind === 'video') {
      if (!item.blob) {
        // Like TikTok and Reels: the phone compresses the video before it goes up (see src/compress.js).
        item.status = 'compressing';
        renderPicker();
        const quality = currentVideoQuality();
        const result = await compressVideo(item.file, { holder: item, quality, onProgress: progress => {
          if (stale()) return;
          item.progress = progress;
          const state = modal.querySelector?.(`[data-media="${item.id}"] .tile-state`);
          if (state) state.outerHTML = mediaStateHtml(item, item === publishMedia[0]);
        } });
        if (stale()) return;
        if (result.blob.size > VIDEO_UPLOAD_LIMIT) {
          const error = new Error(`Видео ${sizeText(result.blob.size)}, можно до ${VIDEO_UPLOAD_LIMIT / MB} МБ${result.reason === 'prores' ? '. Это ProRes — браузер не умеет его сжимать. Сохрани ролик в H.264 или HEVC (на iPhone: Настройки → Камера → Форматы → «Высокая эффективность») или дай ссылку на YouTube' : result.reason === 'unsupported' || result.reason === 'failed' ? '. Этот браузер не смог его сжать — открой сайт в свежем Chrome или Safari, обрежь ролик или дай ссылку на YouTube' : '. Обрежь его или дай ссылку на YouTube'}`);
          error.final = true;
          throw error;
        }
        item.blob = result.blob;
        item.quality = quality;
        item.progress = 0;
        if (result.compressed) toast(`Видео сжато: ${sizeText(result.from)} → ${sizeText(result.to)}`);
      }
      if (!item.poster) videoPoster(item.file).then(poster => {
        if (!poster || !liveMedia(item)) return;
        item.poster = poster;
        item.posterPreview = URL.createObjectURL(poster);
        renderPicker();
      });
    } else if (item.file.type === 'image/gif') {
      if (item.file.size > 8 * MB) throw new Error(`GIF ${sizeText(item.file.size)}, можно до 8 МБ`);
      item.blob = item.file;
    } else if (!item.blob) {
      item.blob = await imageToBlob(item.file);
      URL.revokeObjectURL(item.preview);
      item.preview = URL.createObjectURL(item.blob);
    }
    if (stale()) return;
    item.status = 'uploading';
    renderPicker();
    const showProgress = progress => {
      if (stale()) return;
      item.progress = progress;
      const state = modal.querySelector?.(`[data-media="${item.id}"] .tile-state`);
      if (state) state.outerHTML = mediaStateHtml(item, item === publishMedia[0]);
    };
    const url = await uploadBlob(item.blob, item.kind, showProgress, item, {
      quality: item.quality,
      // The upload has arrived and the server compresses it: the tile says so.
      onServer: progress => {
        if (stale()) return;
        if (item.status !== 'server') { item.status = 'server'; item.progress = progress; renderPicker(); }
        else showProgress(progress);
      }
    });
    if (stale()) return;
    item.url = url;
    item.status = 'done';
  } catch (error) {
    if (stale()) return;
    item.status = 'error';
    item.error = error.message || 'Не загрузилось';
    item.retry = !error.final && !/можно до|не фото|не похож|Нужн/i.test(item.error);
    toast(item.error);
  } finally {
    if (item.run === run) item.running = false;
  }
  if (!stale()) renderPicker();
}

// Upload with progress (fetch cannot report it). The server checks the real file type.
const UPLOAD_STALL_MS = 45000;
function sendUpload(method, url, body, type, onProgress = null, holder = null) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    if (holder) holder.request = request;
    let moved = Date.now();
    let stalled = false;
    const watch = setInterval(() => { if (Date.now() - moved > UPLOAD_STALL_MS) { stalled = true; request.abort(); } }, 5000);
    const stop = () => clearInterval(watch);
    request.open(method, url);
    request.withCredentials = true;
    request.setRequestHeader('Content-Type', type);
    request.upload.onprogress = event => { moved = Date.now(); if (event.lengthComputable) onProgress?.(event.loaded, event.total); };
    request.upload.onload = () => { moved = Date.now(); };
    request.onloadend = stop;
    request.onload = () => {
      let data = {};
      try { data = JSON.parse(request.responseText || '{}'); } catch { data = {}; }
      if (request.status >= 200 && request.status < 300) return resolve(data);
      const error = new Error(data.error || (request.status === 413 ? 'Файл слишком большой' : `Ошибка загрузки ${request.status}`));
      error.status = request.status;
      error.final = [400, 401, 403, 413, 415, 507].includes(request.status);
      reject(error);
    };
    request.onerror = () => reject(new Error('Нет связи — нажми «Повторить»'));
    request.onabort = () => reject(Object.assign(new Error(stalled ? 'Загрузка зависла — нажми «Повторить»' : 'Загрузка отменена'), { final: !stalled }));
    request.send(body);
  });
}

// Every video goes up in parts (below): the server checks it and compresses it when it is above the quality.
function uploadBlob(blob, kind = '', onProgress = null, holder = null, { quality = currentVideoQuality(), onServer = null } = {}) {
  if (kind === 'video') return uploadInParts(blob, onProgress, holder, { quality, onServer });
  return sendUpload('POST', '/api/uploads', blob, blob.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'), (loaded, total) => onProgress?.(loaded / total), holder)
    .then(data => data.url || Promise.reject(new Error('Ошибка загрузки')));
}

// A video goes up in parts of 8 MB, like in Telegram (the server side is next to /api/uploads/parts): a dropped
// connection costs one part — the page waits a little, asks the server how much it has and carries on, and
// «Повторить» after a failure carries on from there too, the same upload, as long as the server keeps it (6 hours).
// When the video is above its quality, the server compresses it after the upload, like TikTok, and the page waits.
const UPLOAD_PART = 8 * MB;
async function uploadInParts(blob, onProgress = null, holder = null, { quality = DEFAULT_VIDEO_QUALITY, onServer = null } = {}) {
  const begin = async () => ({ id: (await apiCall('POST', '/api/uploads/parts', { type: blob.type || 'video/mp4', size: blob.size, quality })).id, blob });
  const where = async parts => (await apiCall('GET', `/api/uploads/parts/${encodeURIComponent(parts.id)}`)).received;
  let parts = holder?.parts?.blob === blob ? holder.parts : null;
  let offset = 0;
  if (parts) offset = await where(parts).catch(() => { parts = null; return 0; });
  if (!parts) parts = await begin();
  if (holder) holder.parts = parts;
  let failures = 0;
  while (offset < blob.size) {
    if (holder?.cancelled) throw Object.assign(new Error('Загрузка отменена'), { final: true });
    const start = offset;
    const part = blob.slice(start, Math.min(blob.size, start + UPLOAD_PART));
    try {
      const data = await sendUpload('PUT', `/api/uploads/parts/${encodeURIComponent(parts.id)}?offset=${start}`, part, 'application/octet-stream', loaded => onProgress?.(Math.min(1, (start + loaded) / blob.size)), holder);
      offset = Number(data.received) || start + part.size;
      failures = 0;
    } catch (error) {
      if ((error.final && error.status !== 409) || holder?.cancelled || ++failures > 5) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(15000, 1000 * 2 ** failures)));
      try {
        offset = await where(parts);
      } catch (lost) {
        // The server no longer has this upload (it was idle for hours): it starts over.
        if (lost.status !== 404) continue;
        parts = await begin();
        if (holder) holder.parts = parts;
        offset = 0;
      }
    }
  }
  onProgress?.(1);
  let state = await apiCall('POST', `/api/uploads/parts/${encodeURIComponent(parts.id)}/finish`, {});
  let misses = 0;
  while (!state.url) {
    if (state.state === 'failed') throw Object.assign(new Error(state.error || 'Сервер не смог обработать видео'), { final: true });
    if (holder?.cancelled) throw Object.assign(new Error('Загрузка отменена'), { final: true });
    onServer?.(Number(state.progress) || 0);
    await new Promise(resolve => setTimeout(resolve, 1500));
    try {
      state = await apiCall('GET', `/api/uploads/parts/${encodeURIComponent(parts.id)}`);
      misses = 0;
    } catch (error) {
      // A moment without the server (a restart): it carries on with the video and the page asks again.
      if (error.status === 404 || ++misses > 40) throw Object.assign(error, { final: error.status === 404 });
    }
  }
  if (holder) holder.parts = null;
  return state.url;
}

function clearPublishMedia() {
  for (const item of publishMedia) {
    item.request?.abort?.();
    item.cancelled = true;
    item.cancel?.();
    if (item.file) URL.revokeObjectURL(item.preview);
    if (item.posterPreview) URL.revokeObjectURL(item.posterPreview);
  }
  publishMedia = [];
}

/* Publishing in the background, like Instagram and Reels. «Опубликовать» does not wait for videos that are
   still being compressed, uploaded or processed by the server: the editor closes at once, the files carry on
   behind, a slim bar under the top bar shows how far along they are (it moves into an open window, like the
   toast), and the post appears when they are ready — «Смотреть» opens it. A failure keeps everything:
   «Повторить» carries on from where the upload stopped, «Изменить» opens the editor again with the text and files.
   The tab has to stay open until then: closing it asks first. */

const publishJobs = [];
let publishJobSeq = 0;
let publishBarTimer = null;

function liveMedia(item) {
  return publishMedia.includes(item) || publishJobs.some(job => job.items.includes(item));
}

const mediaBusyNow = () => publishMedia.some(item => MEDIA_BUSY.includes(item.status)) || Boolean(postDraft?.blocks.some(block => block.uploading));

function startPublishJob({ editing, fields, video, steam, snapshot }) {
  const job = {
    id: `j${++publishJobSeq}`, editing, fields, video, steam, snapshot, title: fields.title,
    preset: postDraft.workspaceId && !editing ? { workspaceId: postDraft.workspaceId, folder: postDraft.folder || '' } : null,
    items: publishMedia, blocks: postDraft.blocks, status: 'running', phase: '', error: '', projectId: ''
  };
  publishJobs.push(job);
  // The editor lets go of the files without stopping them, and closes.
  publishMedia = [];
  postDraft = null;
  dialogContext = null;
  if (editing && projectById(editing)) openProject(editing);
  else {
    closeDialog();
    if (route().section !== 'feed') go('#/feed');
  }
  runPublishJob(job);
}

function itemShare(item) {
  const part = Math.max(0, Math.min(1, Number(item.progress) || 0));
  if (item.status === 'done') return 1;
  if (item.status === 'compressing') return part * 0.45;
  if (item.status === 'uploading') return item.kind === 'video' ? 0.45 + part * 0.45 : part * 0.95;
  if (item.status === 'server') return 0.9 + part * 0.1;
  return 0;
}

function jobShare(job) {
  if (job.status === 'done') return 1;
  const parts = [...job.items.map(itemShare), ...job.blocks.filter(block => ['image', 'video'].includes(block.type)).map(block => (block.uploading ? (Number(block.progress) || 0) * 0.9 : 1))];
  const share = parts.length ? parts.reduce((sum, value) => sum + value, 0) / parts.length : 1;
  return job.phase === 'post' ? Math.max(share, 0.97) : Math.min(share, 0.96);
}

function jobText(job) {
  if (job.status === 'error') return job.error;
  if (job.status === 'done') return job.editing ? 'Сохранено' : 'Опубликовано';
  if (job.phase === 'post') return job.editing ? 'Сохраняем…' : 'Публикуем…';
  if (job.items.some(item => item.status === 'compressing')) return 'Сжимаем видео';
  if (job.items.some(item => item.status === 'server')) return 'Сервер обрабатывает видео';
  return 'Загружаем';
}

function publishBarHtml(job) {
  const cover = job.items[0];
  const still = cover?.posterPreview || (cover?.kind === 'image' ? cover.preview : '');
  const picture = still ? `<img src="${still}" alt="">` : cover?.kind === 'video' && cover.preview ? `<video src="${cover.preview}#t=0.1" muted playsinline preload="metadata"></video>` : icon(job.editing ? 'pen' : 'send');
  const jid = escapeHtml(job.id);
  const actions = job.status === 'error'
    ? `<button class="pbar-btn" data-action="job-retry" data-job="${jid}">Повторить</button><button class="pbar-btn" data-action="job-edit" data-job="${jid}">Изменить</button>`
    : job.status === 'done' ? (job.projectId ? `<button class="pbar-btn" data-action="job-open" data-job="${jid}">Смотреть</button>` : '')
      : '<b class="pbar-pct"></b>';
  const close = job.status === 'done' ? '' : `<button class="pbar-x" data-action="job-drop" data-job="${jid}" aria-label="${job.status === 'error' ? 'Убрать' : 'Отменить публикацию'}">${icon('close')}</button>`;
  return `<div class="pbar ${job.status}" data-job="${jid}" data-state="${job.status}"><span class="pbar-pic">${picture}</span><span class="pbar-copy"><b>${escapeHtml(job.title || 'Пост')}</b><small class="pbar-text"></small></span>${actions}${close}<i class="pbar-line"></i></div>`;
}

// The bars are patched in place (the percent, the words), so the cover does not blink every half a second.
function renderPublishBar() {
  let host = document.querySelector?.('#publish-bars');
  if (!publishJobs.length) {
    host?.remove?.();
    clearInterval(publishBarTimer);
    publishBarTimer = null;
    return;
  }
  if (typeof document.createElement !== 'function') return;
  if (!host) {
    host = document.createElement('div');
    host.id = 'publish-bars';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
  }
  const dialogs = (() => { try { return [commentMenuHost, layer, modal]; } catch { return [modal]; } })();
  const parent = dialogs.find(dialog => dialog?.open) || document.body;
  if (host.parentNode !== parent) parent.appendChild(host);
  for (const element of [...host.children]) if (!publishJobs.some(job => job.id === element.dataset.job)) element.remove();
  for (const job of publishJobs) {
    let element = host.querySelector(`[data-job="${job.id}"]`);
    if (!element || element.dataset.state !== job.status) {
      const fresh = htmlElement(publishBarHtml(job));
      // A new state (done, failed) swaps the bar's content without sliding it in again.
      if (element) { fresh.style.animation = 'none'; element.replaceWith(fresh); } else host.appendChild(fresh);
      element = fresh;
    }
    const percent = Math.round(jobShare(job) * 100);
    element.style.setProperty('--p', `${percent}%`);
    const text = element.querySelector('.pbar-text');
    const words = jobText(job);
    if (text && text.textContent !== words) text.textContent = words;
    const count = element.querySelector('.pbar-pct');
    if (count) count.textContent = `${percent}%`;
  }
  if (publishJobs.some(job => job.status === 'running') && !publishBarTimer) publishBarTimer = setInterval(renderPublishBar, 500);
  if (!publishJobs.some(job => job.status === 'running') && publishBarTimer) { clearInterval(publishBarTimer); publishBarTimer = null; }
}

const pause = time => new Promise(resolve => setTimeout(resolve, time));

async function runPublishJob(job) {
  job.status = 'running';
  job.error = '';
  job.phase = '';
  renderPublishBar();
  try {
    while (job.items.some(item => MEDIA_BUSY.includes(item.status)) || job.blocks.some(block => block.uploading)) {
      await pause(400);
      if (job.cancelled) return;
    }
    const failed = job.items.find(item => item.status === 'error' || !item.url);
    if (failed) throw new Error(failed.error ? `Файл не загрузился: ${failed.error}` : 'Файл не загрузился');
    job.phase = 'post';
    renderPublishBar();
    const media = [];
    for (const [index, item] of job.items.entries()) {
      const poster = item.type === 'video' ? item.posterUrl || (item.poster ? (item.posterUrl = await uploadBlob(item.poster, 'image').catch(() => '')) : '') : '';
      const thumb = index === 0 ? await coverThumb(item) : '';
      media.push({ url: item.url, ...(poster ? { poster } : {}), ...(thumb ? { thumb } : {}), ...(item.focus ? { focus: item.focus } : {}) });
    }
    if (job.cancelled) return;
    const page = job.blocks.filter(block => !block.uploading && !block.error && (!['image', 'video'].includes(block.type) || block.url)).map(({ uploading, preview, progress, error, ...block }) => block);
    const body = { ...job.fields, page, media, video: job.video, ...(job.steam ? { steam: job.steam } : {}) };
    const { project } = await apiCall(job.editing ? 'PATCH' : 'POST', job.editing ? `/api/projects/${encodeURIComponent(job.editing)}` : '/api/projects', body);
    replaceProject(project);
    job.projectId = project.id;
    finishPublishJob(job);
  } catch (error) {
    if (job.cancelled) return;
    job.status = 'error';
    job.error = error.message || 'Не получилось опубликовать';
    renderPublishBar();
    haptic('warn');
  }
}

function releaseJobFiles(job) {
  for (const item of job.items) {
    if (item.file && item.preview) URL.revokeObjectURL(item.preview);
    if (item.posterPreview) URL.revokeObjectURL(item.posterPreview);
  }
}

function finishPublishJob(job) {
  job.status = 'done';
  if (!postDraft) forgetPublishDraft();
  const id = job.projectId;
  if (job.editing) {
    slides.delete(id);
    redrawCards(id);
    refresh();
    if (modal.open && dialogContext?.kind === 'project' && dialogContext.id === id) openProject(id);
  } else {
    pinnedProjectId = id;
    // At the top of the feed the new post takes the first place; deeper in, the reader is not moved.
    const feed = document.querySelector?.('#feed');
    if (document.body.dataset.view === 'feed' && route().section === 'feed' && !modal.open && feed && feed.scrollTop < 40) {
      feedOrder = null;
      feedScrollTop = 0;
      render();
    }
  }
  renderPublishBar();
  haptic('success');
  setTimeout(() => dropPublishJob(job, { quiet: true }), 6000);
}

function dropPublishJob(job, { quiet = false } = {}) {
  const index = publishJobs.indexOf(job);
  if (index < 0) return;
  publishJobs.splice(index, 1);
  if (job.status !== 'done') {
    job.cancelled = true;
    for (const item of job.items) { item.cancelled = true; item.request?.abort?.(); item.cancel?.(); }
    if (!postDraft) forgetPublishDraft();
    if (!quiet) toast(job.editing ? 'Изменения не сохранены' : 'Публикация отменена');
  }
  releaseJobFiles(job);
  renderPublishBar();
}

// «Изменить» after a failure: the editor opens again with the text, the files (a failed one can be retried or
// removed there) and the page as they were.
function editPublishJob(job) {
  const index = publishJobs.indexOf(job);
  if (index < 0) return;
  if (job.editing && !projectById(job.editing)) { toast('Пост уже удалён'); dropPublishJob(job, { quiet: true }); return; }
  publishJobs.splice(index, 1);
  renderPublishBar();
  openPublish(job.editing || '', job.preset);
  if (!postDraft) return;
  applyPublishSnapshot({ ...job.snapshot, media: null, blocks: null });
  postDraft.blocks = job.blocks;
  publishMedia = job.items;
  renderPicker();
  renderPageEditor();
  showWizardStep(1);
}

function publishJobAction(action, jobId) {
  const job = publishJobs.find(item => item.id === jobId);
  if (!job) return;
  if (action === 'job-open') {
    dropPublishJob(job, { quiet: true });
    if (job.projectId && projectById(job.projectId)) openProject(job.projectId);
  } else if (action === 'job-drop') dropPublishJob(job);
  else if (action === 'job-edit') editPublishJob(job);
  else if (action === 'job-retry') {
    for (const item of job.items) if (item.status === 'error' && !item.waiting && !item.running) queueMedia(item);
    runPublishJob(job);
  }
}

globalThis.addEventListener?.('beforeunload', event => {
  if (!publishJobs.some(job => job.status === 'running')) return;
  event.preventDefault();
  event.returnValue = '';
});

/* Publishing: three short steps — files and name, facts and links, the page */

function chipChoice(name, options, values = [], single = false) {
  const chosen = Array.isArray(values) ? values : [values];
  return `<div class="chip-radio">${options.map(([value, label, iconName]) => `<label><input type="checkbox" name="${name}" value="${escapeHtml(value)}" ${chosen.includes(value) ? 'checked' : ''} ${single ? 'data-single' : ''}><span>${iconName ? icon(iconName) : ''}${label}</span></label>`).join('')}</div>`;
}

function linkRowsHtml() {
  const rows = postDraft.links.map((value, index) => {
    const link = linkKind(value);
    return `<div class="link-row"><span class="link-kind" data-kind-for="${index}">${icon(link?.icon || 'globe')}<small>${escapeHtml(link?.label || 'Ссылка')}</small></span><input name="link" type="url" inputmode="url" autocomplete="off" value="${escapeHtml(value)}" data-link="${index}" placeholder="${index ? 'Ещё ссылка' : 'Steam, VK Play, RuStore, itch.io, GitHub, сайт'}" aria-label="Ссылка ${index + 1}">${postDraft.links.length > 1 ? `<button type="button" class="icon-btn" data-action="link-remove" data-index="${index}" aria-label="Убрать ссылку">${icon('close')}</button>` : ''}</div>`;
  }).join('');
  return `${rows}${postDraft.links.length < POST_LINK_LIMIT ? `<button type="button" class="add-link" data-action="link-add">${icon('plus')} Ещё ссылка</button>` : ''}`;
}

// While the publish sheet is open, what is filled in (fields, chips, links, blocks, finished uploads) is also kept in
// this tab's session storage: if the phone reloads the page — short of memory after the gallery or the camera —
// the sheet opens again as it was. The X, a published post and a new sheet forget it.
const PUBLISH_DRAFT_KEY = 'prostim-publish-draft';
const PUBLISH_DRAFT_TTL = 12 * 3600 * 1000;
let publishSaveTimer = 0;

function savePublishDraft() {
  clearTimeout(publishSaveTimer);
  publishSaveTimer = setTimeout(writePublishDraft, 300);
}

function writePublishDraft() {
  if (postDraft?.saving) return;
  const snapshot = publishSnapshot();
  if (!snapshot) return;
  try { globalThis.sessionStorage?.setItem(PUBLISH_DRAFT_KEY, JSON.stringify(snapshot)); } catch {}
}

function publishSnapshot() {
  const form = modal.querySelector?.('#publish-form');
  if (!form || !postDraft || dialogContext?.kind !== 'publish' || !me) return null;
  const fields = {};
  const checks = [];
  for (const element of Array.from(form.elements || [])) {
    if (!element.name || ['file', 'hidden', 'submit', 'button'].includes(element.type) || ['link', 'importUrl', 'images'].includes(element.name)) continue;
    if (element.type === 'checkbox' || element.type === 'radio') { if (element.checked) checks.push([element.name, element.value]); }
    else fields[element.name] = element.value;
  }
  const blocks = postDraft.blocks
    .filter(block => !block.uploading && !block.error && (!['image', 'video'].includes(block.type) || block.url))
    .map(({ preview, progress, uploading, error, ...block }) => block);
  const media = publishMedia.filter(item => item.status === 'done' && item.url).map(item => ({ type: item.type, url: item.url, posterUrl: item.posterUrl || '', ...(item.focus ? { focus: item.focus } : {}) }));
  const snapshot = { at: Date.now(), user: me.id, id: postDraft.id, workspaceId: postDraft.workspaceId || '', folder: postDraft.folder || '', step: postDraft.step, fields, checks, links: postDraft.links, theme: postDraft.theme, blocks, media };
  return snapshot;
}

function forgetPublishDraft() {
  clearTimeout(publishSaveTimer);
  try { globalThis.sessionStorage?.removeItem(PUBLISH_DRAFT_KEY); } catch {}
}

function restorePublishDraft() {
  let snapshot = null;
  try { snapshot = JSON.parse(globalThis.sessionStorage?.getItem(PUBLISH_DRAFT_KEY) || 'null'); } catch { snapshot = null; }
  if (!snapshot) return false;
  const usable = online && me && snapshot.user === me.id && Date.now() - (snapshot.at || 0) < PUBLISH_DRAFT_TTL && (!snapshot.id || projectById(snapshot.id));
  if (!usable) { forgetPublishDraft(); return false; }
  openPublish(snapshot.id || '', snapshot.workspaceId ? { workspaceId: snapshot.workspaceId, folder: snapshot.folder } : null);
  if (!applyPublishSnapshot(snapshot)) return false;
  renderPicker();
  autosizeFields(modal);
  showWizardStep(Number(snapshot.step) || 1);
  writePublishDraft();
  toast('Вернули черновик публикации');
  return true;
}

// The text, the choices, the links, the look, the page and the uploaded files of a draft, put into the open editor.
function applyPublishSnapshot(snapshot) {
  const form = modal.querySelector?.('#publish-form');
  if (!form || !postDraft || !snapshot) return false;
  for (const [name, value] of Object.entries(snapshot.fields || {})) {
    const field = form.elements?.[name];
    if (field && field.tagName && typeof value === 'string') field.value = value;
  }
  const checks = Array.isArray(snapshot.checks) ? snapshot.checks : [];
  for (const box of Array.from(form.querySelectorAll?.('input[type="checkbox"], input[type="radio"]') || [])) {
    if (box.name === 'images') continue;
    box.checked = checks.some(([name, value]) => name === box.name && value === box.value);
  }
  if (Array.isArray(snapshot.links) && snapshot.links.length) postDraft.links = snapshot.links.map(String).slice(0, POST_LINK_LIMIT);
  if (snapshot.theme) postDraft.theme = cleanTheme(snapshot.theme);
  if (Array.isArray(snapshot.blocks)) postDraft.blocks = snapshot.blocks;
  if (Array.isArray(snapshot.media)) publishMedia = snapshot.media.filter(item => uploadUrl(item.url)).map(item => ({ id: `m${++mediaSeq}`, type: item.type, kind: item.type, url: item.url, preview: item.url, posterUrl: item.posterUrl || '', status: 'done', ...(item.focus ? { focus: item.focus } : {}) }));
  const rows = modal.querySelector?.('.link-rows');
  if (rows) rows.innerHTML = linkRowsHtml();
  autosizeFields(modal);
  return true;
}

function openPublish(projectId = '', preset = null) {
  if (needLogin('Чтобы публиковать проекты, войди в аккаунт')) return;
  const project = projectId ? projectById(projectId) : null;
  if (projectId && (!project || !isMine(project.handle))) return;
  forgetPublishDraft();
  clearPublishMedia();
  if (project) publishMedia = projectMedia(project).map(item => ({ id: `m${++mediaSeq}`, type: item.type, kind: item.type, url: item.url, preview: item.url, posterUrl: uploadUrl(item.poster), status: 'done', ...(item.focus ? { focus: item.focus } : {}) }));
  postDraft = {
    id: project?.id || '', step: 1, selected: -1,
    theme: cleanTheme(project?.theme),
    blocks: (project?.page || []).map(block => ({ ...block, ...(block.items ? { items: [...block.items] } : {}) })),
    links: [...(project?.links?.length ? project.links : project?.url ? [project.url] : []), ''].slice(0, POST_LINK_LIMIT)
  };
  if (postDraft.links.length > 1 && !postDraft.links.at(-1)) postDraft.links.pop();
  const field = (name, attrs) => `<input name="${name}" ${attrs} value="${escapeHtml(project?.[name] ?? '')}">`;
  const label = (iconName, text) => `<p class="field-label">${icon(iconName)}${text}</p>`;
  const steps = ['Основное', 'Детали', 'Страница'];
  showDialog(`<div class="sheet-body publish"><h2 id="modal-title">${project ? 'Редактировать' : 'Новый проект'}</h2><div class="wizard-steps">${steps.map((name, index) => `<button type="button" class="wstep ${index ? '' : 'on'}" data-action="wizard-step" data-step="${index + 1}"><i>${index + 1}</i><span>${name}</span></button>`).join('')}</div><form id="publish-form" class="form wizard" data-step="1" novalidate><fieldset class="wpane" data-pane="1">${!project && online ? `<div class="import-box"><p>${icon('wand')}<span><b>Заполнить по ссылке</b><small>Steam, itch.io, GitHub, RuStore, App Store, Google Play или сайт — подтянем название, текст, теги и картинки</small></span></p><div class="import-row"><input name="importUrl" inputmode="url" placeholder="Ссылка на проект" aria-label="Ссылка для автозаполнения" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="btn btn-grad btn-sm" data-action="import-link">Заполнить</button></div><small class="import-state" aria-live="polite"></small></div>` : ''}<div class="image-pick-wrap">${imagePickerHtml()}</div>${field('title', 'maxlength="80" placeholder="Название" aria-label="Название" required autocomplete="off"')}${field('summary', 'maxlength="160" placeholder="Коротко: что это и для кого" aria-label="Короткое описание" required autocomplete="off"')}${label('grid', 'Раздел')}${chipRadio('category', Object.entries(categoryNames).map(([id, name]) => [id, name, categoryIcons[id]]), project?.category || 'apps')}</fieldset><fieldset class="wpane" data-pane="2">${label('flag', 'Стадия')}${chipChoice('stage', postStages, project?.stage, true)}${label('monitor', 'Платформы')}${chipChoice('platforms', postPlatforms, project?.platforms)}${label('gamepad', 'Режим игры')}${chipChoice('players', postPlayers, project?.players)}${label('coins', 'Цена')}${chipChoice('pricing', postPricing, project?.pricing, true)}${label('users', 'Кого ищешь')}${chipChoice('seeking', postSeeking, project?.seeking)}<label class="toggle-row"><input type="checkbox" name="ai" ${project?.ai ? 'checked' : ''}><span>${icon('sparkle')}<b>Сделано с помощью ИИ</b><small>Вайбкодинг, генерация кода или графики</small></span><i class="toggle" aria-hidden="true"></i></label><input name="madeWith" maxlength="160" placeholder="Чем сделано: Godot, Unity, React, Claude Code" aria-label="Чем сделано" value="${escapeHtml((project?.madeWith || []).join(', '))}" autocomplete="off">${label('globe', 'Ссылки')}<div class="link-rows">${linkRowsHtml()}</div>${online ? field('video', 'type="url" placeholder="Трейлер на YouTube, VK или Steam" aria-label="Ссылка на трейлер"') : ''}${online ? `${label('play', 'Демо в браузере')}<input name="demo" maxlength="2000" inputmode="url" placeholder="Веб-версия: itch.io, GitHub Pages, свой сайт" aria-label="Ссылка на демо в браузере" value="${escapeHtml(project?.demo || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" data-demo-input><small class="demo-state">Кнопка «Играть» появится на карточке, игра запустится прямо в посте. Можно вставить и код iframe — например «Embed game» с itch.io</small>` : ''}<input name="tags" maxlength="120" placeholder="Теги через запятую: Пиксель-арт, Кооператив" aria-label="Теги" value="${escapeHtml((project?.tags || []).filter(tag => tag !== 'Новый проект').join(', '))}" autocomplete="off"></fieldset><fieldset class="wpane" data-pane="3"><div class="pe-host">${pageEditorHtml()}</div></fieldset><p class="form-error" role="alert"></p><div class="wizard-bar"><button type="button" class="btn btn-ghost wizard-back" data-action="wizard-step" data-step="back">${icon('chevronLeft')}</button><button class="btn btn-primary" type="submit">Далее ${icon('chevronRight')}</button></div></form></div>`, { kind: 'publish', id: project?.id || '' });
  autosizeFields(modal);
  if (preset?.workspaceId && !project) {
    postDraft.workspaceId = preset.workspaceId;
    postDraft.folder = preset.folder || '';
    modal.querySelector?.('#modal-title')?.insertAdjacentHTML?.('afterend', `<p class="publish-linked">${icon('folder')}<span>Пост свяжется с папкой «${escapeHtml(preset.folder || '')}» в ИИ-мире: отзывы станут задачами для ИИ, а готовые задачи — обновлениями</span></p>`);
    const form = modal.querySelector?.('#publish-form');
    if (form) fillDraft(form, { title: preset.title, summary: preset.summary, category: preset.category, links: preset.links || [] });
  }
}

function stepOneValid(form) {
  for (const name of ['title', 'summary']) {
    const input = form.elements?.[name];
    if (input && !input.value.trim()) {
      showWizardStep(1);
      showFix(input, name === 'title' ? 'Напиши название' : 'Коротко: что это и для кого');
      return false;
    }
  }
  return true;
}

const WIZARD_TAP_GAP = 450;
function setWizardStep(step, { fromSubmit = false } = {}) {
  const form = modal.querySelector?.('#publish-form');
  if (!form || !postDraft) return;
  if (fromSubmit && Date.now() - (postDraft.stepAt || 0) < WIZARD_TAP_GAP) return;
  const next = step === 'back' ? postDraft.step - 1 : Number(step);
  if (next > 1 && !stepOneValid(form)) return;
  showWizardStep(next);
}

function showWizardStep(step) {
  const form = modal.querySelector?.('#publish-form');
  if (!form || !postDraft) return;
  const before = postDraft.step;
  postDraft.step = Math.max(1, Math.min(3, step));
  if (postDraft.step !== before) postDraft.stepAt = Date.now();
  form.dataset.step = String(postDraft.step);
  modal.querySelectorAll?.('.wstep').forEach(button => {
    const number = Number(button.dataset.step);
    button.classList.toggle('on', number === postDraft.step);
    button.classList.toggle('done', number < postDraft.step);
  });
  const submit = form.querySelector?.('button[type="submit"]');
  if (submit) submit.innerHTML = postDraft.step < 3 ? `Далее ${icon('chevronRight')}` : `${icon(postDraft.id ? 'check' : 'send')} ${postDraft.id ? 'Сохранить' : 'Опубликовать'}`;
  if (postDraft.step === 3 && before !== 3) renderPageEditor();
  modal.scrollTo?.({ top: 0, behavior: 'smooth' });
  savePublishDraft();
}

/* Page editor: blocks the author styles and orders; the preview uses the page's own colours */

function themeSwatches(key, colors) {
  const current = postDraft.theme[key];
  const custom = current && !colors.includes(current);
  return `<div class="swatches"><button type="button" class="swatch none ${current ? '' : 'on'}" data-action="pe-theme" data-key="${key}" data-value="" aria-label="Как в dotop" title="Как в dotop"></button>${colors.map(color => `<button type="button" class="swatch ${current === color ? 'on' : ''}" style="--sw:${color}" data-action="pe-theme" data-key="${key}" data-value="${color}" aria-label="Цвет ${color}"></button>`).join('')}<label class="swatch custom ${custom ? 'on' : ''}" ${custom ? `style="--sw:${current}"` : ''} title="Свой цвет"><input type="color" data-pe-theme="${key}" value="${current || '#888888'}" aria-label="Свой цвет"></label></div>`;
}

function fontChips(current, action, index = '') {
  const own = action === 'pe-style';
  return `<div class="pe-fonts">${own ? `<button type="button" class="pe-font ${current ? '' : 'on'}" data-action="pe-style" data-key="font" data-value="" data-index="${index}"><b>Аа</b><small>Как у страницы</small></button>` : ''}${Object.entries(pageFonts).map(([key, font]) => `<button type="button" class="pe-font pf-${key} ${current === key ? 'on' : ''}" data-action="${action}" data-key="font" data-value="${key}" ${own ? `data-index="${index}"` : ''}><b>Аа</b><small>${font.label}</small></button>`).join('')}</div>`;
}

function blockToolsHtml(block, index) {
  const textual = ['heading', 'text', 'list', 'quote'].includes(block.type);
  const button = (key, value, label, on, extra = '') => `<button type="button" class="${on ? 'on' : ''}" data-action="pe-style" data-key="${key}" data-value="${value}" data-index="${index}" ${extra}>${label}</button>`;
  const weight = Number(block.weight) || (block.type === 'heading' ? 800 : 400);
  const order = `<div class="pe-seg">${button('move', -1, icon('chevronUp'), false, `aria-label="Выше" ${index ? '' : 'disabled'}`)}${button('move', 1, icon('chevronDown'), false, `aria-label="Ниже" ${index < postDraft.blocks.length - 1 ? '' : 'disabled'}`)}${button('delete', 1, icon('trash'), false, 'aria-label="Удалить блок"')}</div>`;
  if (!textual) {
    const shapes = { '': ['image', 'Ориг.'], '1:1': ['ratioSquare', '1:1'], '4:5': ['ratioTall', '4:5'], '16:9': ['ratioWide', '16:9'] };
    const shape = block.type === 'image' && !block.uploading ? `<div class="pe-seg pe-shapes">${Object.entries(imageRatios).map(([key, label]) => button('ratio', key, `${icon(shapes[key][0])}<small>${shapes[key][1]}</small>`, (block.ratio || '') === key, `aria-label="${label}" title="${label}"`)).join('')}</div>${block.ratio ? `<button type="button" class="pe-focus" data-action="pe-focus" data-index="${index}">${icon('eye')} Кадр</button>` : ''}` : '';
    return `<div class="pe-tools"><div class="pe-tool-row">${order}${shape}</div></div>`;
  }
  const colors = `<div class="swatches small"><button type="button" class="swatch none ${block.color ? '' : 'on'}" data-action="pe-style" data-key="color" data-value="" data-index="${index}" aria-label="Цвет текста страницы"></button>${pageColors.map(color => `<button type="button" class="swatch ${block.color === color ? 'on' : ''}" style="--sw:${color}" data-action="pe-style" data-key="color" data-value="${color}" data-index="${index}" aria-label="Цвет ${color}"></button>`).join('')}<label class="swatch custom ${block.color && !pageColors.includes(block.color) ? 'on' : ''}"><input type="color" data-pe-color="${index}" value="${block.color || '#ffffff'}" aria-label="Свой цвет текста"></label></div>`;
  return `<div class="pe-tools"><div class="pe-tool-row"><div class="pe-seg">${Object.entries(pageSizes).map(([key, label]) => button('size', key, label, (block.size || 'm') === key, `aria-label="Размер ${label}"`)).join('')}</div><div class="pe-seg">${Object.entries(pageWeights).map(([key, label]) => button('weight', key, 'Аа', weight === Number(key), `style="font-weight:${key}" aria-label="${label}" title="${label}"`)).join('')}</div><div class="pe-seg">${button('align', '', icon('alignLeft'), block.align !== 'center', 'aria-label="По левому краю"')}${button('align', 'center', icon('alignCenter'), block.align === 'center', 'aria-label="По центру"')}</div>${order}</div>${fontChips(block.font || '', 'pe-style', index)}${colors}</div>`;
}

function editBlockHtml(block, index) {
  const on = postDraft.selected === index ? 'on' : '';
  const area = (key, value, placeholder) => `<textarea class="${blockClass(block)} pe-field" ${blockStyle(block)} data-pe="${key}" data-index="${index}" rows="1" placeholder="${placeholder}" aria-label="${placeholder}">${escapeHtml(value)}</textarea>`;
  const input = (key, placeholder, extra = '') => `<input class="pe-input" data-pe="${key}" data-index="${index}" value="${escapeHtml(block[key] || '')}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" ${extra}>`;
  let body = '';
  if (block.type === 'heading') body = area('text', block.text || '', 'Заголовок');
  else if (block.type === 'text') body = area('text', block.text || '', 'Текст. **Жирный**, _курсив_, [ссылка](https://…)');
  else if (block.type === 'list') body = `<div class="pe-list">${area('items', (block.items || []).join('\n'), 'Каждый пункт — с новой строки')}</div>`;
  else if (block.type === 'quote') body = `<div class="pb-quote-shell">${area('text', block.text || '', 'Цитата или отзыв')}${input('author', 'Кто сказал')}</div>`;
  else if (block.type === 'image' || block.type === 'video') {
    const source = block.preview || uploadUrl(block.url);
    const shaped = block.ratio ? ` style="aspect-ratio:${block.ratio.replace(':', ' / ')};object-fit:cover;${focusStyle(block.focus)}"` : '';
    const media = block.type === 'video' ? `<video src="${escapeHtml(source)}" muted playsinline controls preload="metadata"></video>` : `<img src="${escapeHtml(source)}" alt=""${shaped}>`;
    const state = block.uploading ? `<span class="pe-uploading">${icon('refresh')} Загружаем… ${Math.round((block.progress || 0) * 100)}%</span>` : block.error ? `<span class="pe-upload-error">${icon('close')} ${escapeHtml(block.error)} — удали блок и попробуй снова</span>` : '';
    body = `<figure class="pb pb-media ${block.uploading ? 'uploading' : ''} ${block.error ? 'failed' : ''}">${media}${state}</figure>${block.error ? '' : input('caption', 'Подпись · необязательно')}`;
  } else if (block.type === 'button') {
    const link = linkKind(block.url);
    body = `<div class="pb pb-button pe-button">${icon(link?.icon || 'external')}${input('label', link ? link.label : 'Текст кнопки')}</div>${input('url', 'Ссылка: сайт, Steam, Telegram…', 'inputmode="url" autocapitalize="off" spellcheck="false"')}${buttonHintHtml(block)}`;
  } else if (block.type === 'divider') body = '<hr class="pb pb-divider">';
  return `<div class="peb ${on}" data-block="${index}">${blockToolsHtml(block, index)}${body}</div>`;
}

// Under the button's link: where it goes, or why it will not show.
function buttonHintHtml(block) {
  const link = linkKind(block.url);
  if (link) return `<small class="pe-hint ok">${icon('check')} Кнопка ведёт на ${escapeHtml(link.host)} · видна на карточке в ленте и на странице</small>`;
  return `<small class="pe-hint ${block.url ? 'bad' : ''}">${icon(block.url ? 'close' : 'external')} ${block.url ? 'Не похоже на ссылку — без неё кнопки не будет' : 'Вставь ссылку — без неё кнопка не появится'}</small>`;
}

function pageEditorHtml() {
  if (!postDraft) return '';
  ensureFonts(Object.keys(pageFonts));
  const form = modal.querySelector?.('#publish-form');
  const title = form?.elements?.title?.value || 'Название проекта';
  const summary = form?.elements?.summary?.value || '';
  const blocks = postDraft.blocks.map(editBlockHtml).join('');
  // An update has no video and no design of its own: it takes the post's colours.
  const add = Object.entries(pageBlockTypes).filter(([key, type]) => (online || !type.media) && !(postDraft.update && key === 'video')).map(([key, type]) => type.media
    ? `<label class="pe-add-btn">${icon(type.icon)}<span>${type.label}</span><input class="file-cover" type="file" data-pe-file="${key}" accept="${key === 'video' ? 'video/mp4,video/quicktime,video/webm' : 'image/*'}"></label>`
    : `<button type="button" class="pe-add-btn" data-action="pe-add" data-type="${key}">${icon(type.icon)}<span>${type.label}</span></button>`).join('');
  if (postDraft.update) return `<div class="pe-canvas pe-update ${themeClass(postDraft.theme)}" style="${themeVars(postDraft.theme)}"><div class="pe-blocks">${blocks || `<div class="pe-empty">${icon('sparkle')}<b>Расскажи, что нового</b><span>Заголовки, текст, картинки, списки изменений и кнопки — в цветах поста</span></div>`}</div></div><p class="pe-add-title">Добавить блок</p><div class="pe-add">${add}</div>`;
  return `<div class="pe-theme"><div class="pe-row"><span>${icon('palette')} Фон</span>${themeSwatches('bg', pageBackgrounds)}</div><div class="pe-row"><span>${icon('sparkle')} Акцент</span>${themeSwatches('accent', pageColors)}</div><div class="pe-row"><span>${icon('text')} Шрифт</span>${fontChips(postDraft.theme.font, 'pe-theme')}</div></div><div class="pe-canvas ${themeClass(postDraft.theme)}" style="${themeVars(postDraft.theme)}"><div class="pe-preview-head"><b class="store-title">${escapeHtml(title)}</b>${summary ? `<p class="store-summary">${escapeHtml(summary)}</p>` : ''}<span class="pe-fake-cta">${icon('external')} Кнопка ссылки</span></div><div class="pe-blocks">${blocks || `<div class="pe-empty">${icon('sparkle')}<b>Собери страницу проекта</b><span>Добавь текст, фото, GIF, видео и кнопки. Каждый блок можно покрасить, выбрать шрифт и размер</span></div>`}</div></div><p class="pe-add-title">Добавить блок</p><div class="pe-add">${add}</div>`;
}

function renderPageEditor() {
  const host = modal.querySelector?.('.pe-host');
  if (!host) return;
  host.innerHTML = pageEditorHtml();
  autosizeFields(host);
}

function rerenderBlock(index) {
  const element = modal.querySelector?.(`.peb[data-block="${index}"]`);
  if (!element || !postDraft.blocks[index]) { renderPageEditor(); return; }
  element.outerHTML = editBlockHtml(postDraft.blocks[index], index);
  autosizeFields(modal.querySelector?.(`.peb[data-block="${index}"]`));
}

function selectBlock(index) {
  if (!postDraft || postDraft.selected === index) return;
  postDraft.selected = index;
  modal.querySelectorAll?.('.peb').forEach(element => element.classList.toggle('on', Number(element.dataset.block) === index));
}

function autosizeFields(root) {
  root?.querySelectorAll?.('textarea.pe-field').forEach(autosize);
}

function autosize(field) {
  if (!field?.style) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

function addBlock(type) {
  const limit = postDraft.update ? UPDATE_BLOCK_LIMIT : PAGE_BLOCK_LIMIT;
  if (postDraft.blocks.length >= limit) { toast(`Не больше ${limit} блоков`); return null; }
  const block = type === 'list' ? { type, items: [] } : { type };
  postDraft.blocks.push(block);
  postDraft.selected = postDraft.blocks.length - 1;
  renderPageEditor();
  if (!['image', 'video'].includes(type)) modal.querySelector?.(`.peb[data-block="${postDraft.selected}"] [data-pe]`)?.focus?.({ preventScroll: false });
  return block;
}

async function addPageMedia(file, type) {
  if (!file || !postDraft) return;
  const kind = mediaKind(file) || type;
  const limit = kind === 'video' ? VIDEO_UPLOAD_LIMIT / MB : file.type === 'image/gif' ? 8 : 25;
  // A video is compressed first (src/compress.js), so only a picture is held to the limit right away.
  if (kind !== 'video' && file.size > limit * MB) { toast(`${kind === 'video' ? 'Видео' : 'Файл'} ${sizeText(file.size)}, можно до ${limit} МБ`); return; }
  const block = addBlock(kind === 'video' ? 'video' : 'image');
  if (!block) return;
  block.uploading = true;
  block.progress = 0;
  block.preview = URL.createObjectURL(file);
  renderPageEditor();
  try {
    const label = () => modal.querySelector?.(`.peb[data-block="${postDraft?.blocks.indexOf(block)}"] .pe-uploading`);
    let blob = kind === 'image' && file.type !== 'image/gif' ? await imageToBlob(file, 2000) : file;
    if (kind === 'video') {
      const result = await compressVideo(file, { quality: currentVideoQuality(), onProgress: progress => { const node = label(); if (node) node.innerHTML = `${icon('refresh')} Сжимаем… ${Math.round(progress * 100)}%`; } });
      if (result.blob.size > VIDEO_UPLOAD_LIMIT) throw new Error(`Видео ${sizeText(result.blob.size)}, можно до ${limit} МБ — ${result.reason === 'prores' ? 'это ProRes, браузер не умеет его сжимать: сохрани ролик в H.264 или HEVC' : 'обрежь его'} или дай ссылку на YouTube`);
      blob = result.blob;
      if (result.compressed) toast(`Видео сжато: ${sizeText(result.from)} → ${sizeText(result.to)}`);
    }
    block.url = await uploadBlob(blob, kind, progress => {
      block.progress = progress;
      const node = label();
      if (node) node.innerHTML = `${icon('refresh')} Загружаем… ${Math.round(progress * 100)}%`;
    }, null, { onServer: progress => { const node = label(); if (node) node.innerHTML = `${icon('refresh')} Сервер сжимает… ${Math.round(progress * 100)}%`; } });
  } catch (error) {
    block.error = error.message;
    toast(error.message);
  }
  delete block.uploading;
  renderPageEditor();
  savePublishDraft();
}

function styleBlock(index, key, value) {
  const block = postDraft?.blocks[index];
  if (!block) return;
  if (key === 'move') {
    const to = index + Number(value);
    if (to < 0 || to >= postDraft.blocks.length) return;
    [postDraft.blocks[index], postDraft.blocks[to]] = [postDraft.blocks[to], postDraft.blocks[index]];
    postDraft.selected = to;
    renderPageEditor();
    modal.querySelector?.(`.peb[data-block="${to}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  if (key === 'delete') {
    const [removed] = postDraft.blocks.splice(index, 1);
    if (removed?.preview) URL.revokeObjectURL(removed.preview);
    postDraft.selected = -1;
    renderPageEditor();
    return;
  }
  if (key === 'ratio' && !value) delete block.focus;
  if (key === 'weight') block.weight = Number(value);
  else if (value) block[key] = value;
  else delete block[key];
  postDraft.selected = index;
  rerenderBlock(index);
}

function draftPage() {
  return (postDraft?.blocks || []).filter(block => !block.uploading && !block.error && (!['image', 'video'].includes(block.type) || block.url)).map(({ uploading, preview, progress, error, ...block }) => block);
}

function openApplication(projectId = '') {
  if (needLogin('Чтобы подать заявку издателю, войди в аккаунт')) return;
  const project = projectId ? projectById(projectId) : null;
  const own = project && isMine(project.handle) ? project : null;
  const link = own ? (own.demo || own.links?.[0] || own.video || '') : '';
  const about = own ? [own.summary, own.description].filter(Boolean).join('\n\n').slice(0, 2400) : '';
  const stage = own?.stage === 'release' ? 'Готова к релизу' : own?.stage === 'prototype' || own?.stage === 'idea' ? 'Прототип' : 'Демо';
  const proof = own ? (() => { const readiness = projectReadiness(own); return `<p class="hub-hint">${icon('flame')} Издатель увидит пост и отклик в ленте: готовность ${readiness.percent}%, следят ${own.watchers || 0}${hasPlusNow() ? ' · с Плюсом заявку посмотрят первой' : ''}.</p>`; })() : '';
  showDialog(`<div class="sheet-body"><span class="hero-icon steam">${icon('gamepad')}</span><h2 id="modal-title">Заявка в Steam</h2>${proof}<form id="application-form" class="form">${own ? `<input type="hidden" name="projectId" value="${escapeHtml(own.id)}">` : ''}<input name="title" required maxlength="100" placeholder="Название игры" aria-label="Название игры" value="${escapeHtml(own?.title || '')}">${chipRadio('stage', [['Прототип', 'Прототип'], ['Демо', 'Демо'], ['Готова к релизу', 'Релиз']], stage)}<input name="url" type="url" placeholder="Ссылка на демо или трейлер" aria-label="Ссылка на демонстрацию" value="${escapeHtml(link)}"><textarea name="description" required rows="3" maxlength="2400" placeholder="Какая помощь нужна?" aria-label="Какая помощь нужна">${escapeHtml(about)}</textarea><input name="contact" required placeholder="Email или Telegram" maxlength="120" aria-label="Контакт"><button class="btn btn-primary btn-block" type="submit">${icon(online ? 'send' : 'check')} ${online ? 'Отправить заявку' : 'Сохранить черновик'}</button></form></div>`);
}

function openTopic(id) {
  const topic = allTopics().find(item => item.id === id);
  if (!topic) return;
  const replies = topicReplies(topic);
  const list = replies.length
    ? replies.map(reply => `<div class="comment">${avatar({ initials: reply.initials || reply.name.slice(0, 1), color: reply.color || (reply.name === 'Вы' ? '#e5e1d8' : '#b7d5fa') })}<div><b>${reply.handle ? `<button class="text-link inline" data-action="profile" data-handle="${escapeHtml(reply.handle)}">${escapeHtml(reply.name)}</button>` : escapeHtml(reply.name)}</b>${reply.createdAt ? `<small>${timeAgo(reply.createdAt)}</small>` : ''}<p>${escapeHtml(reply.text)}</p></div></div>`).join('')
    : `<p class="comments-empty">${icon('comment')} Ответь первым</p>`;
  showDialog(`<div class="sheet-body"><p class="kicker">${escapeHtml(topic.category || 'Общее')} · ${escapeHtml(topic.author)}</p><h2 id="modal-title">${escapeHtml(topic.title)}</h2><div class="comments">${list}</div><form id="reply-form" data-id="${escapeHtml(id)}" class="composer sticky"><input name="text" required maxlength="2000" placeholder="${online && !me ? 'Войди, чтобы ответить' : 'Ответить…'}" aria-label="Ответ в теме" autocomplete="off"><button type="submit" aria-label="Отправить">${icon('send')}</button></form></div>`, { kind: 'topic', id });
}

function openConnection(provider) {
  if (provider === 'github') { go('#/ai/connect/github'); return; }
  go('#/ai/connect/cloud');
}

function openDemo() {
  const progress = demoTasks.length ? Math.round(completeTasks.length / demoTasks.length * 100) : 0;
  showDialog(`<div class="sheet-body live-demo"><p class="kicker">Контур · мини-демо</p><h2 id="modal-title">Мои задачи</h2><div class="progress"><i style="width:${progress}%"></i></div><form id="demo-task-form" class="composer"><input name="task" required maxlength="120" placeholder="Новая задача" aria-label="Новая задача" autocomplete="off"><button type="submit" aria-label="Добавить">${icon('plus')}</button></form><div class="live-tasks">${demoTasks.map((task, index) => `<button class="live-task ${completeTasks.includes(index) ? 'done' : ''}" data-action="toggle-task" data-index="${index}" aria-pressed="${completeTasks.includes(index)}"><i>${completeTasks.includes(index) ? icon('check') : ''}</i>${escapeHtml(task)}</button>`).join('')}</div></div>`, { kind: 'demo' });
}

function setFiles(newFiles, newSource) {
  connectionVersion += 1;
  files = newFiles;
  selectedFile = files[0] || null;
  source = newSource;
  messages = [];
  promptDraft = '';
  workspacePane = 'files';
  go('#/ai/editor');
  render();
}

async function chooseLocalFolder() {
  if (!('showDirectoryPicker' in window)) {
    document.querySelector('#directory-import').click();
    return;
  }
  try {
    const directory = await window.showDirectoryPicker({ mode: 'readwrite' });
    const loaded = [];
    async function walk(handle, prefix = '', depth = 0) {
      if (depth > 5 || loaded.length >= 150) return;
      for await (const [name, child] of handle.entries()) {
        if (loaded.length >= 150) break;
        if (name.startsWith('.') || ['node_modules', 'dist', 'build'].includes(name)) continue;
        const path = prefix ? `${prefix}/${name}` : name;
        if (child.kind === 'directory') await walk(child, path, depth + 1);
        else if (/\.(md|txt|html|css|js|jsx|ts|tsx|json|py|yml|yaml|toml|rs|go|sql)$/i.test(name)) {
          const file = await child.getFile();
          if (file.size <= 512000) {
            const content = await file.text();
            loaded.push({ path, content, originalContent: content, handle: child });
          }
        }
      }
    }
    await walk(directory);
    if (!loaded.length) {
      toast('В папке нет текстовых файлов');
      return;
    }
    setFiles(loaded, { name: directory.name, type: 'folder', label: 'Локальная папка' });
    toast(`Открыто файлов: ${loaded.length}`);
  } catch (error) {
    if (error.name !== 'AbortError') toast('Нет доступа к папке');
  }
}

async function openGitHub(form) {
  const requestVersion = ++connectionVersion;
  const status = form.querySelector('#github-status');
  const submit = form.querySelector('button[type="submit"]');
  try {
    const url = new URL(new FormData(form).get('repository'));
    if (url.hostname !== 'github.com') throw new Error('Нужна ссылка на github.com');
    const [owner, repository] = url.pathname.split('/').filter(Boolean);
    if (!owner || !repository) throw new Error('Укажи владельца и репозиторий');
    submit.disabled = true;
    status.textContent = 'Загружаем файлы…';
    const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository.replace(/\.git$/, ''))}`;
    const response = await fetch(`${api}/contents`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(response.status === 404 ? 'Репозиторий не найден или закрыт' : 'GitHub ограничил запросы, попробуй позже');
    const entries = await response.json();
    const supported = entries.filter(entry => entry.type === 'file' && entry.size <= 512000 && /\.(md|txt|html|css|js|ts|json|py)$/i.test(entry.name)).slice(0, 12);
    const loaded = await Promise.all(supported.map(async entry => {
      const fileResponse = await fetch(entry.url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
      if (!fileResponse.ok) throw new Error('Не удалось прочитать файл');
      const file = await fileResponse.json();
      const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), character => character.charCodeAt(0));
      return { path: file.path, content: new TextDecoder().decode(bytes) };
    }));
    if (!loaded.length) throw new Error('В корне нет текстовых файлов');
    if (requestVersion !== connectionVersion || !form.isConnected) return;
    setFiles(loaded, { name: `${owner}/${repository}`, type: 'github', label: 'GitHub · чтение' });
    toast('Репозиторий открыт');
  } catch (error) {
    status.textContent = error.name === 'TimeoutError' ? 'GitHub не ответил, попробуй ещё раз' : error.message;
  } finally {
    submit.disabled = false;
  }
}

function download(name, text, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Скопировано');
  } catch {
    showDialog(`<div class="sheet-body"><h2 id="modal-title">Скопируй вручную</h2><textarea class="field" rows="4" readonly aria-label="Текст">${escapeHtml(text)}</textarea></div>`);
  }
}

async function shareProject(id) {
  const project = projectById(id);
  if (id.startsWith('local-')) {
    toast('Проект пока только в твоём браузере');
    return;
  }
  const address = new URL(location.href);
  address.hash = `/project/${encodeURIComponent(id)}`;
  const url = address.href;
  try {
    if (navigator.share) await navigator.share({ title: project.title, url });
    else {
      await navigator.clipboard.writeText(url);
      toast('Ссылка скопирована');
    }
    trackSignal(project, 'share');
  } catch (error) {
    if (error.name !== 'AbortError') showDialog(`<div class="sheet-body"><h2 id="modal-title">Ссылка</h2><input class="field" readonly value="${escapeHtml(url)}" aria-label="Ссылка на проект"></div>`);
  }
}

function newId(prefix) {
  return `${prefix}-${crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
}

function sendPrompt(text) {
  promptDraft = '';
  messages.push({ role: 'user', text }, { role: 'assistant', text: `В «${source.name}» ${files.length} файлов, выбран ${selectedFile?.path || 'README'}. В редакторе модель не подключена: чтобы Claude Code или Codex выполнили задачу и показали шаги, подключи компьютер с этой папкой.`, link: '#/ai/connect' });
  workspacePane = 'assistant';
  render();
  const chat = document.querySelector('#chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
}

function formError(form, message) {
  haptic('error');
  const element = form.querySelector?.('.form-error');
  if (element) element.textContent = message; else toast(message);
  // The field the message is about is brought into view and ringed in red.
  const field = fieldFor(form, message);
  if (field) showFix(field, element ? '' : message);
  else element?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

const fieldHints = [[/ник|handle/i, '[name="handle"]'], [/почт|e-mail|email/i, '[name="email"]'], [/парол/i, '[name="password"]'], [/код/i, '[name="code"]'], [/назван/i, '[name="title"]'], [/имя/i, '[name="name"]'], [/ссылк|адрес/i, 'input[type="url"]'], [/ключ/i, '[name="key"]']];
function fieldFor(form, message) {
  for (const [pattern, selector] of fieldHints) if (pattern.test(message)) { const field = form.querySelector?.(selector); if (field) return field; }
  return null;
}

/* Leading the person to what needs them: the page where it is opens, the thing comes into view, a red ring
   pulses around it and a red bubble says what to fill in or do. A field loses the ring as soon as it is typed in. */
function showFix(element, message = '') {
  if (!element) { if (message) toast(message); return; }
  element.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  element.classList?.add('needs-fix');
  setTimeout(() => element.classList?.remove('needs-fix'), 4000);
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName || '')) element.focus?.({ preventScroll: true });
  if (message) setTimeout(() => showFixTip(element, message), 300);
  haptic('warn');
}
function showFixTip(element, message) {
  if (typeof document.createElement !== 'function') return;
  document.querySelector?.('.fix-tip')?.remove?.();
  const tip = document.createElement('div');
  tip.className = 'fix-tip';
  tip.setAttribute('role', 'alert');
  tip.textContent = message;
  liftToTop(tip);
  const box = element.getBoundingClientRect();
  const left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, box.left + box.width / 2 - tip.offsetWidth / 2));
  const above = box.top - tip.offsetHeight - 10;
  tip.style.left = `${left}px`;
  tip.style.top = `${above > 60 ? above : box.bottom + 10}px`;
  setTimeout(() => tip.remove(), 4000);
}
function guideTo(href, selector, message = '') {
  const show = () => showFix(document.querySelector?.(selector), message);
  if (href && location.hash !== href) { location.hash = href; setTimeout(show, 500); } else show();
}
if (typeof document.addEventListener === 'function') document.addEventListener('input', event => { event.target?.classList?.remove?.('needs-fix'); document.querySelector?.('.fix-tip')?.remove?.(); });

// A task that cannot go: the reason decides where the person is taken.
function guideTaskError(message, form) {
  if (/Опиши задачу/.test(message)) return showFix(form?.querySelector?.('textarea[name="task-prompt"]'), message);
  if (/режим/i.test(message)) return showFix(form?.querySelector?.('.mode-pick'), message);
  if (/Плюс/.test(message)) { toast(message); return openPlus(); }
  if (/баланс|денег|деньги/i.test(message)) { toast(message); return openCloudTopup(); }
  if (/вложени|файл/i.test(message)) return showFix(form?.querySelector?.('.task-files'), message);
  if (/движ|engine|вход/i.test(message)) return showFix(form?.querySelector?.('.engine-chip'), message);
  toast(message);
}

/* Events */

document.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  if (target.closest?.('.swipe-tray') && action !== 'comment-more') setTimeout(() => closeCommentSwipe(), 0);
  const id = target.dataset.id;
  if (hapticActions[action]) haptic(hapticActions[action]);
  const adItem = ['open-project', 'media'].includes(action) ? target.closest?.('.feed-item.is-boosted') : null;
  if (adItem) reportAd(adItem.dataset.boost, 'click');
  if (action === 'close-modal') closeAnimated();
  else if (action.startsWith('job-')) publishJobAction(action, target.dataset.job);
  else if (action === 'boost-skip') skipAd(target);
  else if (action === 'boost-info') openAdInfo(target.dataset.id);
  else if (action === 'boost') openBoost(id);
  else if (action === 'plus') openPlus();
  else if (action === 'code-sheet') openCodeSheet();
  else if (action === 'invite-sheet') openInviteSheet();
  else if (action === 'invite-share') navigator.share?.({ title: 'dotop', text: translateText('Присоединяйся к dotop — лента проектов, Steam и ИИ в твоём проекте'), url: target.dataset.link }).catch(() => {});
  else if (action === 'admin-open') go('#/admin');
  else if (action.startsWith('admin-')) adminAction(action, target);
  else if (action === 'pay-test') payTest(id, target);
  else if (action === 'plus-pay') {
    target.disabled = true;
    buy(target, '/api/plus', {}, { title: plusPlan.title, amount: remote?.account?.plusPrice || plusPlan.price }).then(payment => { target.disabled = false; if (payment) closeLayer(); }).catch(error => { target.disabled = false; toast(error.message); });
  }
  else if (action === 'pay-method') payChoose(target.dataset.method);
  else if (action === 'pay-back') payBack();
  else if (action === 'home') {
    const feed = document.querySelector('#feed');
    const current = route();
    if (current.section === 'feed' && feed) {
      event.preventDefault();
      if (feed.scrollTop > 0) feed.scrollTo?.({ top: 0, behavior: 'smooth' }); else refreshFeed();
    } else if ((current.section === 'ai' || current.section === 'steam') && !current.page) {
      // ИИ-мир and Steam scroll with the window: the first tap goes up, the next one (already at the top) refreshes.
      event.preventDefault();
      if ((window.scrollY || 0) > 4) window.scrollTo?.({ top: 0, behavior: 'smooth' });
      else if (current.section === 'ai') refreshAi();
      else refreshSteam();
    }
  } else if (action === 'feed-refresh') {
    const feed = document.querySelector('#feed');
    if (feed?.scrollTop > 0) feed.scrollTo?.({ top: 0, behavior: 'smooth' });
    refreshFeed();
  } else if (action === 'not-interested') {
    if (activeView?.id === id) endView();
    trackSignal(projectById(id), 'hide');
    if (feedOrder) feedOrder.entries = feedOrder.entries.filter(entry => entry.id !== id);
    closeDialog();
    document.querySelectorAll?.(`.feed-item[data-project="${id}"]`).forEach(item => item.remove?.());
    toast('Покажем меньше похожего');
  } else if (action === 'reset-taste') {
    if (!askConfirm('Сбросить то, что лента узнала о твоих интересах?')) return;
    if (online && me) {
      try { remote.taste = cleanTaste((await apiCall('DELETE', '/api/me/taste')).taste); } catch (error) { toast(error.message); return; }
    } else {
      localTaste = emptyTaste();
      saveTaste();
    }
    feedOrder = null;
    render();
    toast('Интересы сброшены');
  } else if (action === 'back') {
    if (history.length > 1) history.back();
    else location.hash = route().section === 'inbox' ? '#/inbox' : '#/feed';
  } else if (action === 'publish') openPublish();
  else if (action === 'gift') openGift(id, target.dataset.gift);
  else if (action === 'support-open') openGift(id, defaultGiftId());
  else if (action === 'supporters') openSupporters(id);
  else if (action === 'funding-edit') openFunding(id);
  else if (action === 'funding-request') openFundingRequest(id);
  else if (action === 'inbox-folder') { inboxFolder = target.dataset.folder || 'all'; render(); }
  else if (action === 'guide') openGuide(target.dataset.device || '');
  else if (action === 'folder-publish') publishFromFolder(id);
  else if (action === 'engines-info') openEngines(id);
  else if (action === 'cloud-usage') openCloudUsage();
  else if (action === 'help') go(target.dataset.href || '#/help');
  else if (action === 'box-start' || action === 'box-stop') {
    target.disabled = true;
    try {
      ai.box = await apiCall('POST', action === 'box-start' ? '/api/box/start' : '/api/box/stop', action === 'box-start' ? { size: ai.boxSize || ai.box?.box?.size || 'standard' } : {});
      ai.boxError = '';
    } catch (error) {
      ai.boxError = error.message;
      if (/в Плюсе/.test(error.message)) openPlus();
      else if (/баланс/i.test(error.message)) openCloudTopup();
      else setTimeout(() => showFix(document.querySelector?.('.box-size.on') || document.querySelector?.('.box-page .form-error'), error.message), 50);
    }
    loadBox(true);
  }
  else if (action === 'box-sign-in') {
    const engine = target.dataset.engine;
    target.disabled = true;
    ai.signInError = '';
    try {
      ai.signIn = await apiCall('POST', `/api/devices/${encodeURIComponent(id)}/sign-in`, { engine });
    } catch (error) { ai.signIn = null; ai.signInError = error.message; ai.signInErrorEngine = engine; }
    renderKeepingInput();
    if (ai.signIn) loadBox(true);
  }
  else if (action === 'box-sign-in-cancel') { ai.signIn = null; ai.signInError = ''; renderKeepingInput(); }
  else if (action === 'box-sign-out') {
    const engine = target.dataset.engine;
    target.disabled = true;
    try { await apiCall('POST', `/api/devices/${encodeURIComponent(id)}/sign-out`, { engine }); toast(`Вышли из ${accountNames[engine] || 'аккаунта'}`); } catch (error) { ai.signInError = error.message; ai.signInErrorEngine = engine; }
    loadBox(true);
  }
  else if (action === 'engine-pick') openEnginePicker(id);
  else if (action === 'engine-choose') chooseEngine(id, target.dataset.engine, target.dataset.model);
  else if (action === 'tune-pick') toggleTune(id);
  else if (action === 'tune-close') toggleTune(id, false);
  else if (action === 'tune-model') chooseTuneModel(id, target.dataset.model, target.dataset.engine);
  else if (action === 'tune-effort') setTuneEffort(id, target.dataset.engine, target.dataset.effort);
  else if (action === 'profile') go(isMine(target.dataset.handle) ? '#/me' : `#/u/${encodeURIComponent(target.dataset.handle)}`);
  else if (action === 'open-project') navigateToProject(id);
  else if (action === 'open-update') navigateToUpdate(id, target.dataset.update, Boolean(target.dataset.replace));
  else if (action === 'updates-more') navigateToUpdates(id);
  else if (action === 'post-stats' || action === 'open-stats') stepInto(`#/project/${encodeURIComponent(id)}/stats`);
  else if (action === 'stat-days') { statView.days = Number(target.dataset.days) || 28; drawStats(target.dataset.kind, target.dataset.id || ''); }
  else if (action === 'stat-metric') { statView[target.dataset.kind === 'post' ? 'post' : 'account'] = target.dataset.metric; drawStats(target.dataset.kind, target.dataset.id || route().page || ''); }
  else if (action === 'stat-retry') drawStats(target.dataset.kind, target.dataset.id || '');
  else if (action === 'post-back') postBack(id);
  else if (action === 'to-post') backToPost(id);
  else if (action === 'post-link') trackSignal(projectById(id), /steampowered\.com|s\.team/.test(target.href || '') ? 'wishlist' : 'open');
  else if (action === 'media') {
    // One tap opens the post, two support it, three switch the sound. The second tap waits a moment
    // for a third, so a triple tap does not also leave a like.
    const now = Date.now();
    clearTimeout(tapTimer);
    const count = lastTap.id === id && now - lastTap.time < 320 ? lastTap.count + 1 : 1;
    lastTap = { time: now, id, count };
    if (count === 1) tapTimer = setTimeout(() => navigateToProject(id), 300);
    else if (count === 2) {
      const point = { clientX: event.clientX, clientY: event.clientY };
      tapTimer = setTimeout(() => {
        if (!online || me) burst(target, point);
        toggleProjectFlag('vote', id, { onlyOn: true });
        haptic('success');
      }, 260);
    } else {
      lastTap = { time: 0, id: '', count: 0 };
      setFeedSound(!soundOn(), target.closest?.('.card-media') || target);
      haptic('tap');
    }
  } else if (action === 'comments') openComments(id);
  else if (action === 'share') openShare(id);
  else if (action === 'feed-mode') setFeedMode(target.dataset.mode);
  else if (action === 'hub-tab') { hubTab = target.dataset.tab || 'feed'; rerenderHub(id); }
  else if (action === 'playtest-join') joinPlaytest(id, target);
  else if (action === 'playtest-open') openPlaytest(id);
  else if (action === 'playtest-edit') openPlaytestEditor(id);
  else if (action === 'playtest-run') runPlaytestPrompt(id);
  else if (action === 'playtests') openPlaytestsList();
  else if (action === 'playtest-close') { if (askConfirm('Закрыть набор тестеров? Отчёты останутся в «Отзывах», доступ к папке у тестеров пропадёт.')) playtestCall(id, 'playtest', { open: false }, 'Набор закрыт'); }
  else if (action === 'playtest-leave') { closeLayer(); playtestCall(id, 'playtest/leave', {}, 'Ты больше не тестер этого проекта'); }
  else if (action === 'playtest-invite') {
    const project = projectById(target.dataset.project);
    if (!project?.playtest?.open) { toast('Сначала создай тест-задание — потом позовёшь людей'); openPlaytestEditor(target.dataset.project); }
    else playtestCall(target.dataset.project, 'playtest/invite', { handle: target.dataset.handle }, result => result.again ? 'Уже звал — второе приглашение не пришлём' : `@${target.dataset.handle} получит приглашение в тестеры`);
  }
  else if (action === 'hub-open') { hubTab = target.dataset.tab || 'steam'; navigateToProject(id); }
  else if (action === 'hub-link') hubCall(id, 'link', { workspaceId: target.dataset.workspace || '' }, target.dataset.workspace ? 'Пост связан с папкой в ИИ-мире' : 'Связь убрана');
  else if (action === 'hub-digest-task') hubDigestTask(id);
  else if (action === 'hub-demo-task') hubDemoTask(id, target);
  else if (action === 'demo-apply') { target.disabled = true; hubCall(id, 'demo', { url: target.dataset.url }, 'Демо в посте обновлено — подписчики узнают'); }
  else if (action === 'demo-dismiss') hubCall(id, 'demo', { dismiss: true });
  else if (action === 'review-demo') openReview(id);
  else if (action === 'fb-filter') { feedbackFilter = target.dataset.kind || 'all'; rerenderHub(id); }
  else if (action === 'fb-sort') { feedbackSort = target.dataset.sort === 'new' ? 'new' : 'priority'; rerenderHub(id); }
  else if (action === 'triage-run') runTriage(id, target.dataset.all === '1');
  else if (action === 'triage-models') openTriageModels(id);
  else if (action === 'triage-pick') {
    triagePick = { provider: target.dataset.provider, model: target.dataset.model || '' };
    try { storage.setItem(TRIAGE_PICK_KEY, JSON.stringify(triagePick)); } catch {}
    closeLayer();
    rerenderHub(id);
  }
  // Straight to the keys, as a step: closing the post first sent the page back to the feed instead.
  else if (action === 'triage-keys') { event.preventDefault(); closeLayer(); stepInto('#/ai/connect/pc'); }
  else if (action === 'fb-open') { feedbackOpenOnly = !feedbackOpenOnly; rerenderHub(id); }
  else if (action === 'fb-helpers') { helpersAll = !helpersAll; rerenderHub(id); }
  else if (action === 'comment-menu') {
    const rect = target.getBoundingClientRect?.();
    openCommentMenu(target.dataset.project, id, rect ? { x: finePointer() ? rect.left : rect.left + rect.width / 2, y: rect.bottom + 4 } : null);
  }
  else if (action === 'people') openPeople(target.dataset.handle, target.dataset.list || 'followers');
  else if (action === 'plus-trial') startPlusTrial(target);
  else if (action === 'comment-label') labelComment(target.dataset.project, id, target.dataset.label || '');
  else if (action === 'comment-prompt') openCommentPrompt(target.dataset.project, id);
  else if (action === 'help-info') openHelpInfo(target.dataset.handle);
  else if (action === 'fb-task') openFeedbackTask(id, target.dataset.kind);
  else if (action === 'hub-repo-check') { target.disabled = true; hubCall(id, 'repo-check', {}, 'Репозиторий проверен'); }
  else if (action === 'hub-steam') hubCall(id, 'steam', { status: target.dataset.status }).then(result => { if (result?.releaseBoost) toast('Поздравляем с релизом! Пост сутки продвигается бесплатно'); });
  else if (action === 'hub-check') {
    const project = projectById(id);
    const checklist = { ...(project?.steam?.checklist || {}) };
    checklist[target.dataset.item] = !checklist[target.dataset.item];
    hubCall(id, 'steam', { checklist });
  }
  else if (action === 'hub-steam-texts') hubSteamTexts(id, target);
  else if (action === 'comment-accept') commentAction('POST', target.dataset.project, id, 'accept');
  else if (action === 'comment-task') openCommentTask(target.dataset.project, id);
  else if (action === 'task-to-update') taskToUpdate(id, target.dataset.project, target);
  else if (action === 'boost-gift') boostGift(id, target.dataset.pay, target);
  else if (action === 'plus-sparks') plusForSparks(target);
  else if (action === 'sparks-buy') {
    if (needLogin('Чтобы купить искры, войди в аккаунт')) return;
    target.disabled = true;
    buy(target, '/api/sparks/buy', { sparks: Number(target.dataset.sparks) }, { title: `Искры · ${Number(target.dataset.sparks)}`, amount: sparkPacks.find(pack => pack.sparks === Number(target.dataset.sparks))?.price }).catch(error => toast(error.message)).finally(() => { target.disabled = false; });
  }
  else if (action === 'sparks-sheet') openSparks();
  else if (action === 'shop-buy') shopBuy(target);
  else if (action === 'shop-wear') shopWear(target);
  else if (action === 'shop-boost') openShopBoost();
  else if (action === 'feed-modes') { event.preventDefault(); toggleModeMenu(); }
  else if (action === 'comment-sort') {
    commentSort = target.dataset.sort || 'best';
    try { storage.setItem(COMMENT_SORT_KEY, commentSort); } catch {}
    rerenderComments(id);
  }
  else if (action === 'thread-open') { openThreads.add(id); rerenderComments(target.dataset.project); }
  else if (action === 'ob-pick') pickOnboarding(target);
  else if (action === 'ob-next') { if (onboard && onboard.step < (onboard.last || 3)) { onboard.step += 1; openOnboarding(); } else finishOnboarding(false); }
  else if (action === 'ob-back') { if (onboard) { onboard.step = Math.max(1, onboard.step - 1); openOnboarding(); } }
  else if (action === 'ob-skip') finishOnboarding(true);
  else if (action === 'set-option') chooseSetting(target.dataset.name, target.dataset.value);
  else if (action === 'account-sheet') openAccountSheet();
  else if (action === 'blocked-sheet') openBlockedSheet();
  else if (action === 'layer-close') closeLayer();
  else if (action === 'media-focus') openMediaFocus(Number(target.dataset.index) || 0);
  else if (action === 'pe-focus') openBlockFocus(Number(target.dataset.index));
  else if (action === 'share-native') await shareProject(id);
  else if (action === 'share-to') shareTo(id, target.dataset.handle, target);
  else if (action === 'repost') toggleRepost(id);
  else if (action === 'copy-link') { copyText(projectLink(id)); trackSignal(projectById(id), 'share'); }
  else if (action === 'post-menu') openPostMenu(id);
  else if (action === 'user-menu') openUserMenu(target.dataset.handle);
  else if (action === 'watch') toggleWatch(id, target);
  else if (action === 'report') openReport(target.dataset.kind, id || target.dataset.handle, target.dataset.project || '');
  else if (action === 'block') toggleBlock(target.dataset.handle);
  else if (action === 'feed-prefs') openFeedPrefs();
  else if (action === 'pref-set') setPref(target.dataset.key, target.dataset.kind || '', id);
  else if (action === 'notify-settings') openNotifySettings();
  else if (action === 'push-on') enablePush(target);
  else if (action === 'push-off') disablePush();
  else if (action === 'push-test') {
    target.disabled = true;
    apiCall('POST', '/api/push/test').then(result => toast(result.delivered ? 'Отправили — проверь уведомление' : 'Не дошло: выключи и включи уведомления заново')).catch(error => toast(error.message)).finally(() => { target.disabled = false; });
  }
  else if (action === 'install-app') installApp();
  else if (action === 'ask-push-yes') { document.querySelector('.push-ask')?.remove?.(); enablePush(); }
  else if (action === 'ask-push-no') document.querySelector('.push-ask')?.remove?.();
  else if (action === 'new-update') openUpdateForm(id);
  else if (action === 'edit-update') {
    const update = projectById(id)?.updates?.find(item => item.id === target.dataset.update);
    if (update) openUpdateForm(id, update);
  }
  else if (action === 'delete-update') deleteUpdate(id, target.dataset.update);
  else if (action === 'pick-capsule') modal.querySelector('.capsule-file')?.click();
  else if (action === 'play-demo') openPlayer(id);
  else if (action === 'player-full') { const frame = modal.querySelector?.('.player-frame'); (frame?.requestFullscreen || frame?.webkitRequestFullscreen)?.call(frame); }
  else if (action === 'import-link') importLink(target);
  else if (action === 'comment-more') { closeCommentSwipe(); openCommentMenu(target.dataset.project, id); }
  else if (action === 'like-comment') likeComment(target.dataset.project, id, target);
  else if (action === 'reply-comment') { replyTarget = { projectId: target.dataset.project, id, name: target.dataset.name || '' }; rerenderComments(target.dataset.project); modal.querySelector?.('#comment-form input[name="text"]')?.focus?.(); }
  else if (action === 'reply-cancel') { const projectId = replyTarget?.projectId; replyTarget = null; if (projectId) rerenderComments(projectId); }
  else if (action === 'pin-comment') commentAction('POST', target.dataset.project, id, 'pin');
  else if (action === 'delete-comment') { if (askConfirm('Удалить комментарий? Ответы на него тоже пропадут.')) commentAction('DELETE', target.dataset.project, id, ''); }
  else if (action === 'digest') showDigest(id, target);
  else if (action === 'voice-rec') { if (hasPlusNow()) startVoice(id); else openPaywall('voice', () => { rerenderComments(id); startVoice(id); }); }
  else if (action === 'profile-card') { const rect = target.getBoundingClientRect?.(); openProfileCard(target.dataset.handle, rect ? { x: rect.left, y: rect.bottom + 6 } : null); }
  else if (action === 'look') openLookEditor();
  else if (action === 'voice-stop') stopVoice(true);
  else if (action === 'chat-voice') startVoice('', id);
  else if (action === 'house-open') closeDialog?.();
  // A tap anywhere on an own ad card does what its button does: ИИ-мир opens ИИ-мир, Steam the Steam
  // page, Plus the Plus sheet. «Пропустить», the ad label and the button keep their own actions.
  else if (action === 'house-tap') target.querySelector?.('.plus-promo-cta')?.click?.();
  else if (action === 'fork') openFork(id);
  else if (action === 'fork-code') openForkCode(id);
  else if (action === 'fork-versions') openForkVersions(id);
  else if (action === 'voice-cancel') stopVoice(false);
  else if (action === 'play-voice') playVoice(target);
  else if (action === 'vote' || action === 'save') {
    await toggleProjectFlag(action, id);
    if (target.closest?.('dialog') && action === 'vote') target.setAttribute('aria-pressed', String(state.votes.includes(id)));
  } else if (action === 'follow') {
    const following = !state.follows.includes(target.dataset.handle);
    toggleFollow(target.dataset.handle, target);
    if (following && online && me) maybeAskPush('Сообщать о новых проектах автора?');
  }
  else if (action === 'slide') changeSlide(id, Number(target.dataset.direction));
  else if (action === 'feed-step') stepFeed(Number(target.dataset.direction));
  else if (action === 'feed-layout') setFeedLayout(feedLayout > 1 ? 1 : gridColumns);
  else if (action === 'feed-reels') setFeedLayout(1);
  else if (action === 'feed-grid-step') setFeedLayout(feedLayout === 1 ? gridColumns : feedLayout < maxLayout() ? feedLayout + 1 : 2);
  else if (action === 'grid-open') openFromGrid(target);
  else if (action === 'step') {
    openStep = id;
    const index = steamSteps.findIndex(step => step.id === id);
    const wrap = document.querySelector('.steps');
    const detail = document.querySelector('[data-step-detail]');
    if (wrap?.querySelectorAll && detail) {
      wrap.style.setProperty('--p', index / (steamSteps.length - 1));
      wrap.querySelectorAll('.step').forEach((element, position) => {
        element.classList.toggle('on', position === index);
        element.classList.toggle('done', position <= index);
        element.setAttribute('aria-pressed', String(position === index));
      });
      detail.textContent = steamSteps[index].text;
      detail.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    } else render();
  } else if (action === 'ready') {
    state.readiness = toggleMembership(state.readiness, id);
    persist();
    const pct = readinessPercent();
    const on = state.readiness.includes(id);
    target.classList.toggle('on', on);
    target.setAttribute('aria-pressed', String(on));
    const ring = document.querySelector('.ring-fg');
    if (ring?.style) { ring.style.strokeDasharray = `${pct} 100`; ring.style.opacity = pct ? 1 : 0; }
    const label = document.querySelector('[data-ready-pct]');
    if (label) label.textContent = `${pct}%`;
    document.querySelector('.ready-cta')?.classList.toggle('show', pct === 100);
    if (pct === 100 && on) toast('Можно подавать заявку 🎉');
  } else if (action === 'application') openApplication(id || '');
  else if (action === 'document') {
    const document = steamDocuments.find(item => item.id === id);
    showDialog(`<div class="sheet-body doc-reader"><span class="hero-icon steam">${icon(document.icon)}</span><h2 id="modal-title">${document.title}</h2><p class="lead">${document.subtitle}</p><p class="body-text">${document.content}</p><button class="btn btn-ghost" data-action="download-document" data-id="${id}">${icon('download')} Скачать .md</button></div>`);
  } else if (action === 'download-document') {
    const document = steamDocuments.find(item => item.id === id);
    download(`${document.id}.md`, `# ${document.title}\n\n${document.content}\n`, 'text/markdown;charset=utf-8');
  } else if (action === 'download-application') {
    const application = myApplications()[Number(target.dataset.index) || 0];
    if (application) download('publishing-application.md', `# Заявка на паблишинг\n\nИгра: ${application.title}\n\nСтадия: ${application.stage}\n\nДемонстрация: ${application.url || '—'}\n\n${application.description}\n\nКонтакт: ${application.contact}\n`, 'text/markdown;charset=utf-8');
  } else if (action === 'topic') openTopic(id);
  else if (action === 'new-topic') {
    if (needLogin('Чтобы создавать темы, войди в аккаунт')) return;
    showDialog(`<div class="sheet-body"><h2 id="modal-title">Новая тема</h2><form id="topic-form" class="form"><input name="title" required maxlength="160" placeholder="Заголовок" aria-label="Заголовок">${chipRadio('category', [['Разработка', 'Разработка'], ['Релизы', 'Релизы'], ['Паблишинг', 'Паблишинг'], ['Общее', 'Общее']], 'Разработка')}<textarea name="text" required rows="4" maxlength="2400" placeholder="Вопрос или мысль" aria-label="Сообщение"></textarea><button type="submit" class="btn btn-primary btn-block">${icon('send')} Создать</button></form></div>`);
  } else if (action === 'connections') go('#/ai/connect/folder');
  else if (action === 'goto') go(target.dataset.href);
  else if (action === 'connect') openConnection(target.dataset.provider);
  else if (action === 'local-folder') await chooseLocalFolder();
  else if (action === 'demo-source') {
    const provider = target.dataset.provider;
    setFiles(demoFiles.map(file => ({ ...file })), { name: provider === 'github' ? 'demo/my-project' : 'Мой облачный проект', type: 'demo', label: `Пример · ${provider === 'google' ? 'Google Drive' : provider === 'yandex' ? 'Яндекс Диск' : provider === 'local' ? 'папка' : 'GitHub'}` });
  } else if (action === 'pane') {
    workspacePane = id;
    render();
  } else if (action === 'file') {
    selectedFile = files.find(file => file.path === target.dataset.path);
    if (isCompact()) workspacePane = 'code';
    render();
  } else if (action === 'download-file') {
    if (selectedFile) download(selectedFile.path.split('/').pop(), selectedFile.content);
  } else if (action === 'write-file') {
    if (!selectedFile?.handle || writingFile) return;
    const file = selectedFile;
    const content = file.content;
    writingFile = true;
    target.disabled = true;
    try {
      const current = await file.handle.getFile();
      if (await current.text() !== file.originalContent) {
        toast('Файл изменён снаружи — открой папку заново');
        return;
      }
      const writable = await file.handle.createWritable();
      await writable.write(content);
      await writable.close();
      file.originalContent = content;
      toast('Сохранено в папку');
    } catch {
      toast('Нет разрешения на запись');
    } finally {
      writingFile = false;
      target.disabled = false;
    }
  } else if (action === 'sample-prompt' || action === 'explain-file') {
    sendPrompt(action === 'sample-prompt' ? 'Помоги разобраться в структуре проекта' : `Объясни, что делает ${selectedFile?.path || 'этот файл'}`);
  } else if (action === 'readme') {
    const readme = `# ${source.name}\n\n## О проекте\n\nОпишите, какую задачу решает проект.\n\n## Файлы\n\n${files.map(file => `- ${file.path}`).join('\n')}\n\n## Запуск\n\nДобавьте проверенную команду запуска.\n`;
    download('README-draft.md', readme, 'text/markdown;charset=utf-8');
    toast('Черновик README скачан');
  } else if (action === 'open-demo') openDemo();
  else if (action === 'toggle-task') {
    completeTasks = toggleMembership(completeTasks, Number(target.dataset.index));
    openDemo();
  } else if (action === 'auth-mode') {
    authMode = id;
    authFlow = null;
    refreshAuth();
  } else if (action === 'auth-back') {
    const link = authFlow?.purpose === 'link';
    authFlow = null;
    if (link) openAccountSheet(); else refreshAuth();
  } else if (action === 'auth-resend') {
    if (!authFlow) return;
    target.disabled = true;
    try {
      await startEmailCode(authFlow.purpose, authFlow.fields);
      toast('Отправили новый код');
    } catch (error) { toast(error.message); }
    tickAuthResend();
    clearInterval(authResendTimer);
    authResendTimer = setInterval(tickAuthResend, 1000);
  } else if (action === 'logout') {
    await apiCall('POST', '/api/auth/logout').catch(() => {});
    me = null;
    ai.details.clear();
    ai.workspaces = [];
    await reloadAll();
    go('#/feed');
    toast('Ты вышел из аккаунта');
  } else if (action === 'edit-profile') openEditProfile();
  else if (action === 'rate') openRate(target.dataset.handle);
  else if (action === 'unrate') {
    const handle = target.dataset.handle;
    try {
      const result = await apiCall('DELETE', `/api/users/${encodeURIComponent(handle)}/rate`);
      updateUser(result.user);
      delete remote.myRatings[handle];
      reviewsCache.delete(handle);
      closeDialog();
      render();
      toast('Оценка убрана');
    } catch (error) { toast(error.message); }
  } else if (action === 'trust-info') openTrustInfo(target.dataset.handle);
  else if (action === 'edit-project') openPublish(id);
  else if (action === 'remove-task-file') {
    const list = ai.attachments[id] || [];
    const index = list.findIndex(item => item.localId === target.dataset.file);
    if (index >= 0) { const [item] = list.splice(index, 1); item.request?.abort?.(); if (item.preview) URL.revokeObjectURL(item.preview); }
    refreshTaskFiles(id);
  } else if (action === 'chat-panel') {
    const panel = document.querySelector('.chat-panel');
    if (panel) panel.hidden = !panel.hidden;
  } else if (action === 'chat-tab') {
    const panel = target.closest('.chat-panel');
    if (panel) {
      panel.dataset.tab = target.dataset.tab;
      panel.querySelectorAll('.panel-tabs button').forEach(button => button.classList.toggle('on', button === target));
    }
  } else if (action === 'insert-emoji') {
    const field = document.querySelector('#dm-form input[name="text"]');
    if (field) {
      const start = field.selectionStart ?? field.value.length;
      const end = field.selectionEnd ?? field.value.length;
      field.value = `${field.value.slice(0, start)}${target.dataset.emoji}${field.value.slice(end)}`;
      const caret = start + target.dataset.emoji.length;
      field.setSelectionRange?.(caret, caret);
    }
  } else if (action === 'send-sticker') {
    const form = document.querySelector('#dm-form');
    if (form) try { await sendChat(form.dataset.id, { sticker: id }); } catch (error) { toast(error.message); }
  } else if (action === 'react') {
    closeReactBar();
    await reactTo(route().page, id, target.dataset.emoji);
  } else if (action === 'view-chat-image') openViewer([`<img src="${escapeHtml(target.dataset.src)}" alt="" draggable="false">`], 0);
  else if (action === 'dictate') toggleDictation(target);
  else if (action === 'view-media') {
    const project = projectById(id);
    if (project) openViewer(viewerItemsFor(project), Number(target.dataset.index) || 0);
  } else if (action === 'view-game') {
    const game = studioGames.find(item => item.id === id);
    if (game) openViewer([game.header, ...game.shots].map(url => `<img src="${escapeHtml(url)}" alt="${escapeHtml(game.title)}" referrerpolicy="no-referrer" draggable="false">`), Number(target.dataset.index) || 0);
  } else if (action === 'viewer-close') closeViewer();
  else if (action === 'shot-open') openTaskShots(target.dataset.task, target.dataset.shot);
  else if (action === 'facts-more') {
    const box = target.closest('.post-facts');
    const open = !box.classList.contains('open');
    box.classList.toggle('open', open);
    target.setAttribute('aria-expanded', String(open));
    target.textContent = open ? 'Скрыть' : `Ещё +${target.dataset.more}`;
  }
  else if (action === 'remove-workspace') openRemoveWorkspace(id);
  else if (action === 'application-open') openApplicationSheet(Number(target.dataset.index));
  else if (action === 'request-done') applicationCall(`/api/applications/${encodeURIComponent(target.dataset.app)}/requests/${encodeURIComponent(id)}`, { done: target.dataset.done === '1' });
  else if (action === 'request-task') requestToAi(target.dataset.app, id, target);
  else if (action === 'application-resubmit') applicationCall(`/api/applications/${encodeURIComponent(id)}/resubmit`, {}, 'Отправили издателю — ответ придёт в чат');
  else if (action === 'offer-order') openOrderSheet(id);
  else if (action === 'order-pay') payOrder(id, target);
  else if (action === 'order-cancel') cancelOrder(id);
  else if (action === 'chat-pick') openChatPicker(id);
  else if (action === 'chat-rename') openChatRename(target.dataset.workspace, id);
  else if (action === 'chat-delete') deleteChat(target.dataset.workspace, id);
  else if (action === 'chat-new') startChat(id);
  else if (action === 'chat-open') openChat(target.dataset.workspace, id);
  else if (action === 'guide-fix') guideTo(target.dataset.href, target.dataset.target, target.dataset.say || '');
  else if (action === 'box-screen') openBoxScreen(target.dataset.id);
  else if (action === 'screen-close') closeBoxScreen();
  else if (action === 'screen-keys') document.querySelector('#screen [data-screen-type]')?.focus();
  else if (action === 'screen-full') { const screen = document.querySelector('#screen'); if (document.fullscreenElement) document.exitFullscreen?.(); else screen?.requestFullscreen?.().catch(() => {}); }
  else if (action === 'runs-end') scrollRunsToEnd(true);
  else if (action === 'viewer-step') stepViewer(Number(target.dataset.direction));
  else if (action === 'wizard-step') setWizardStep(target.dataset.step);
  else if (action === 'pe-add') addBlock(target.dataset.type);
  else if (action === 'pe-style') styleBlock(Number(target.dataset.index), target.dataset.key, target.dataset.value || '');
  else if (action === 'pe-theme') {
    if (!postDraft) return;
    postDraft.theme[target.dataset.key] = target.dataset.value || (target.dataset.key === 'font' ? 'sans' : '');
    renderPageEditor();
  } else if (action === 'link-add' || action === 'link-remove') {
    if (!postDraft) return;
    if (action === 'link-add') postDraft.links.push(''); else postDraft.links.splice(Number(target.dataset.index), 1);
    const rows = modal.querySelector?.('.link-rows');
    if (rows) rows.innerHTML = linkRowsHtml();
    if (action === 'link-add') rows?.querySelector?.('[data-link]:last-of-type, .link-row:last-of-type input')?.focus?.();
  } else if (action === 'gallery') {
    const gallery = target.closest?.('.store-media')?.querySelector?.('.store-gallery');
    gallery?.scrollBy?.({ left: Number(target.dataset.direction) * gallery.clientWidth, behavior: 'smooth' });
  } else if (action === 'delete-project') {
    if (!askConfirm('Удалить проект из ленты? Это нельзя отменить.')) return;
    try {
      await apiCall('DELETE', `/api/projects/${encodeURIComponent(id)}`);
      dropProject(id);
      if (modal.open) closeDialog();
      toast('Проект удалён');
    } catch (error) { toast(error.message); }
  } else if (action === 'toggle-sound') {
    setFeedSound(!soundOn(), target.closest?.('.scene'));
    haptic('tap');
  } else if (action === 'media-cover') {
    const [item] = publishMedia.splice(Number(target.dataset.index), 1);
    publishMedia.unshift(item);
    const wrap = modal.querySelector?.('.image-pick-wrap');
    if (wrap) wrap.innerHTML = imagePickerHtml();
  } else if (action === 'remove-avatar') {
    avatarDraft = { url: '' };
    const holder = modal.querySelector?.('.avatar-edit');
    if (holder) holder.innerHTML = avatarEditInner();
  } else if (action === 'media-error') {
    if (!event.target.closest('.tile-retry')) toast(publishMedia.find(entry => entry.id === id)?.error || 'Не загрузилось');
  } else if (action === 'media-retry') {
    const item = publishMedia.find(entry => entry.id === id);
    if (item && !item.waiting && !item.running) queueMedia(item);
  } else if (action === 'video-quality') {
    setVideoQuality(target.dataset.quality);
  } else if (action === 'remove-image') {
    const [removed] = publishMedia.splice(Number(target.dataset.index), 1);
    removed?.request?.abort?.();
    if (removed) { removed.cancelled = true; removed.cancel?.(); }
    if (removed?.file) URL.revokeObjectURL(removed.preview);
    renderPicker();
  } else if (action === 'copy') copyText(target.dataset.copy || '');
  else if (action === 'new-code') ensurePairCode(true);
  else if (action === 'share-command') navigator.share?.({ title: translateText('Команда для агента dotop'), text: agentCommand() }).catch(() => {});
  else if (action === 'prompt-chip') {
    ai.draft = target.dataset.text || '';
    const field = document.querySelector('[name="task-prompt"]');
    if (field) { field.value = ai.draft; field.focus?.(); }
  } else if (action === 'cancel-task') {
    target.disabled = true;
    try { await apiCall('POST', `/api/tasks/${encodeURIComponent(id)}/cancel`); } catch (error) { toast(error.message); target.disabled = false; }
  } else if (action === 'tree-dir') {
    const key = `${id}:${target.dataset.path}`;
    if (ai.expanded.has(key)) ai.expanded.delete(key); else ai.expanded.add(key);
    const tree = target.closest?.('.files-tree');
    if (tree) tree.innerHTML = treeHtml(id); else render();
  } else if (action === 'ws-file') openWorkspaceFile(id, target.dataset.path);
  else if (action === 'close-ws-file') { ai.file = null; render(); }
  else if (action === 'save-ws-file') {
    const file = ai.file;
    if (!file) return;
    target.disabled = true;
    try {
      const result = await apiCall('PUT', `/api/workspaces/${encodeURIComponent(file.id)}/file`, { path: file.path, content: file.content, baseHash: file.hash });
      Object.assign(file, { hash: result.hash, original: file.content });
      ai.git.delete(file.id);
      toast('Сохранено на компьютере');
      render();
    } catch (error) {
      toast(error.message);
      target.disabled = false;
    }
  } else if (action === 'refresh-git') loadGit(id, true);
  else if (action === 'refresh-tree') loadTree(id, true);
  else if (action === 'remove-share') {
    try {
      const { workspace } = await apiCall('DELETE', `/api/workspaces/${encodeURIComponent(id)}/shares/${encodeURIComponent(target.dataset.handle)}`);
      Object.assign(ai.details.get(id), { shares: workspace.shares });
      render();
    } catch (error) { toast(error.message); }
  } else if (action === 'cloud-topup') openCloudTopup();
  else if (action === 'topup-amount') {
    topup.amount = Number(target.dataset.amount);
    topup.own = '';
    const field = modal.querySelector?.('.topup-own input');
    if (field) field.value = '';
    syncTopup();
  } else if (action === 'topup-view') openCloudTopup(target.dataset.view || 'main');
  else if (action === 'topup-go') {
    const amount = topupAmount();
    // Any sum: a method that can't carry it (the card below $1) is greyed out in the payment view.
    if (!(amount >= 0.01 && amount <= 500)) { toast(amount > 500 ? 'Сумма — до $500' : 'Введи сумму'); modal.querySelector?.('.topup-own input')?.focus?.(); return; }
    target.disabled = true;
    buy(target, '/api/cloud/topup', { amount }, { title: 'Пополнение баланса', amount }).then(() => { target.disabled = false; }).catch(error => { target.disabled = false; toast(error.message); });
  } else if (action === 'device-menu') {
    const rect = target.getBoundingClientRect?.();
    openDeviceMenu(id, rect ? { x: rect.right, y: rect.bottom + 6 } : null);
  } else if (action === 'own-key-add') {
    ai.ownKeyOpen = target.dataset.provider;
    render();
    main.querySelector?.(`[name="key-${ai.ownKeyOpen}"]`)?.focus?.();
  } else if (action === 'own-key-cancel') {
    ai.ownKeyOpen = '';
    render();
  } else if (action === 'own-key-remove') {
    const provider = target.dataset.provider;
    if (!askConfirm(`Убрать ключ ${ownKeyNames[provider] || provider}? Задачи на нём остановятся; сам ключ у провайдера останется — отозвать его можно там.`)) return;
    try {
      const { cloud } = await apiCall('DELETE', `/api/cloud/keys/${provider}`);
      remote.cloud = { ...remote.cloud, ...cloud };
      render();
      toast('Ключ убран');
    } catch (error) { toast(error.message); }
  } else if (action === 'revoke-device') {
    if (!askConfirm('Отвязать компьютер? Агент на нём перестанет получать задачи, пока его не привяжут заново.')) return;
    try {
      const result = await apiCall('DELETE', `/api/devices/${encodeURIComponent(id)}`);
      ai.details.clear();
      ai.failedAt.clear();
      ai.pairError = '';
      ai.signIn = null;
      await Promise.all([refreshWorkspaces(), loadBox(true)]);
      go('#/ai');
      toast(result.stopping ? 'Облачный ПК сохраняет файлы и выключается' : 'Компьютер отвязан');
    } catch (error) { toast(error.message); }
  }
});

// Phones: the mode switch in the task field shows only the chosen mode. A tap opens all three — the «?» and the
// file and voice buttons step aside, the send button stays — and choosing one (or a tap elsewhere) closes it.
document.addEventListener('click', event => {
  const label = event.target?.closest?.('.task-composer .mode-pick label');
  const pick = label?.closest?.('.mode-pick');
  const closeModes = item => { item.classList?.remove('open'); item.closest?.('.composer-row')?.classList?.remove('modes-open'); };
  if (!pick?.classList) { document.querySelectorAll?.('.task-composer .mode-pick.open')?.forEach?.(closeModes); return; }
  if (!window.matchMedia?.('(max-width: 760px)').matches) return;
  if (!pick.classList.contains('open')) {
    event.preventDefault();
    pick.classList.add('open');
    pick.closest?.('.composer-row')?.classList?.add('modes-open');
    return;
  }
  setTimeout(() => closeModes(pick), 0);
});

document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const value = name => String(data.get(name) || '').trim();
  const submit = form.querySelector?.('button[type="submit"]');
  if (form.id === 'auth-form') {
    const mode = form.dataset.mode;
    const register = mode === 'register';
    const fields = { name: value('name'), handle: value('handle').replace(/^@/, ''), password: String(data.get('password') || ''), email: value('email') };
    if (submit) submit.disabled = true;
    try {
      if (mode === 'code' || (register && emailSignIn())) {
        await startEmailCode(register ? 'register' : 'login', register ? fields : { email: fields.email });
        refreshAuth();
        return;
      }
      await apiCall('POST', register ? '/api/auth/register' : '/api/auth/login', fields);
      await finishAuth(register);
    } catch (error) {
      formError(form, error.message);
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (form.id === 'auth-code-form' || form.id === 'link-code-form') {
    if (!authFlow) return;
    if (submit) submit.disabled = true;
    try {
      await apiCall('POST', '/api/auth/email/verify', { email: authFlow.email, code: value('code') });
      if (authFlow.purpose === 'link') {
        authFlow = null;
        await reloadAll({ rerender: false });
        openAccountSheet();
        toast('Почта привязана');
      } else await finishAuth(authFlow.purpose === 'register');
    } catch (error) {
      formError(form, error.message);
      if (submit) submit.disabled = false;
      const input = form.querySelector?.('[name="code"]');
      if (input) { input.value = ''; input.focus?.(); }
    }
    return;
  }
  if (form.id === 'code-form') { await redeemCode(form, value('code'), submit); return; }
  if (form.dataset?.adminKeys || form.dataset?.adminSignin || form.dataset?.adminApp || form.dataset?.adminOrder || form.dataset?.adminOffer || ['admin-code-form', 'admin-grant-form', 'admin-ref-form', 'admin-add-form'].includes(form.id)) { await submitAdmin(form, data, submit); return; }
  if (form.id === 'order-form') { await submitOrder(form, data, submit); return; }
  if (form.id === 'chat-rename-form') { await renameChat(form); return; }
  if (form.id === 'boost-form') {
    if (submit) submit.disabled = true;
    try {
      const plan = boostPlans.find(item => item.id === data.get('plan'));
      await buy(submit, '/api/promotions', { projectId: form.dataset.id, plan: data.get('plan') }, plan ? { title: `Продвижение · ${plan.title}`, amount: boostPrice(plan, hasPlusNow()) } : null);
      if (submit) submit.disabled = false;
    } catch (error) {
      formError(form, error.message);
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (form.id === 'password-form') {
    if (submit) submit.disabled = true;
    try {
      await apiCall('POST', '/api/me/password', { current: String(data.get('current') || ''), password: String(data.get('password') || '') });
      await reloadAll({ rerender: false });
      openAccountSheet();
      toast('Пароль сохранён');
    } catch (error) {
      formError(form, error.message);
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (form.id === 'link-email-form') {
    if (submit) submit.disabled = true;
    try {
      await startEmailCode('link', { email: value('email') });
      openAccountSheet();
    } catch (error) {
      formError(form, error.message);
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (form.id === 'publish-form') {
    if (!postDraft || postDraft.saving) return;
    if (postDraft.step < 3) { setWizardStep(postDraft.step + 1, { fromSubmit: true }); return; }
    if (Date.now() - (postDraft.stepAt || 0) < WIZARD_TAP_GAP * 1.5) return;
    if (!stepOneValid(form)) return;
    const brokenButton = postDraft.blocks.findIndex(block => block.type === 'button' && !linkKind(block.url));
    if (brokenButton >= 0) {
      showWizardStep(3);
      selectBlock(brokenButton);
      modal.querySelector?.(`.peb[data-block="${brokenButton}"] [data-pe="url"]`)?.focus?.();
      formError(form, 'У кнопки нет рабочей ссылки: вставь адрес или удали блок');
      return;
    }
    const tags = value('tags').split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 5);
    const fields = {
      title: value('title'), summary: value('summary'), category: data.get('category') || 'apps', tags,
      stage: data.get('stage') || '', platforms: data.getAll('platforms'), players: data.getAll('players'), pricing: data.get('pricing') || '', seeking: data.getAll('seeking'),
      ai: data.get('ai') === 'on', madeWith: value('madeWith'), links: data.getAll('link').map(String), demo: value('demo'), theme: { ...postDraft.theme }, page: draftPage(),
      ...(postDraft.workspaceId && !postDraft.id ? { workspaceId: postDraft.workspaceId } : {})
    };
    const editing = postDraft.id;
    const draft = postDraft;
    const label = `${icon(editing ? 'check' : 'send')} ${editing ? 'Сохранить' : 'Опубликовать'}`;
    let savedId = editing;
    if (online) {
      if (qualityTimer) applyVideoQuality();
      if (publishMedia.some(item => item.status === 'error')) { showWizardStep(1); formError(form, 'Убери файлы с ошибкой или нажми «Повторить»'); return; }
      // Files still on their way: the post is published in the background and the editor closes now.
      if (mediaBusyNow()) { startPublishJob({ editing, fields, video: value('video'), steam: editing ? null : postDraft.steam || null, snapshot: publishSnapshot() }); return; }
      if (submit) submit.disabled = true;
      draft.saving = true;
      try {
        if (publishMedia.some(item => !item.url)) {
          showWizardStep(1);
          throw new Error('Убери файлы с ошибкой или нажми «Повторить»');
        }
        const media = [];
        for (const [index, item] of publishMedia.entries()) {
          const poster = item.type === 'video' ? item.posterUrl || (item.poster ? (item.posterUrl = await uploadBlob(item.poster, 'image').catch(() => '')) : '') : '';
          const thumb = index === 0 ? await coverThumb(item) : '';
          media.push({ url: item.url, ...(poster ? { poster } : {}), ...(thumb ? { thumb } : {}), ...(item.focus ? { focus: item.focus } : {}) });
        }
        if (submit) submit.textContent = editing ? 'Сохраняем…' : 'Публикуем…';
        const { project } = await apiCall(editing ? 'PATCH' : 'POST', editing ? `/api/projects/${encodeURIComponent(editing)}` : '/api/projects', { ...fields, media, video: value('video'), ...(!editing && postDraft?.steam ? { steam: postDraft.steam } : {}) });
        replaceProject(project);
        savedId = project.id;
      } catch (error) {
        draft.saving = false;
        formError(form, error.message);
        if (submit) { submit.disabled = false; submit.innerHTML = label; }
        return;
      }
    } else {
      const clean = cleanPostFields(fields);
      const local = { ...fields, ...clean, url: clean.links[0] || '', scene: '', tags: tags.length ? tags : ['Новый проект'] };
      const existing = state.projects.find(project => project.id === editing);
      if (existing) Object.assign(existing, local);
      else state.projects.unshift({ id: newId('local'), ...local, author: 'Вы', initials: 'Я', handle: 'me', color: '#e5e1d8', votes: 0, createdAt: Date.now(), slides: 1, comments: [] });
      savedId = existing ? existing.id : state.projects[0].id;
      persist();
    }
    clearPublishMedia();
    postDraft = null;
    forgetPublishDraft();
    if (editing) {
      slides.delete(savedId);
      redrawCards(savedId);
      refresh();
      openProject(savedId);
      toast('Сохранено ✓');
      return;
    }
    pinnedProjectId = savedId;
    feedCategory = 'all';
    feedOrder = null;
    feedScrollTop = 0;
    go('#/feed');
    render();
    toast('Опубликовано ✓');
    haptic('success');
  } else if (form.id === 'report-form') {
    if (!data.get('reason')) { formError(form, 'Выбери причину'); return; }
    if (submit) submit.disabled = true;
    try {
      await apiCall('POST', '/api/reports', { kind: form.dataset.kind, id: form.dataset.id, project: form.dataset.project, reason: data.get('reason'), note: value('note') });
      hideReported(form.dataset.kind, form.dataset.id, form.dataset.project);
      closeDialog();
      toast('Спасибо. Жалоба у модераторов, автор не узнает, кто её отправил');
    } catch (error) { formError(form, error.message); if (submit) submit.disabled = false; }
  } else if (form.id === 'update-form') {
    if (!value('title')) { formError(form, 'Напиши, что нового'); return; }
    if (postDraft?.blocks.some(block => block.uploading) || updateCapsule?.uploading) { formError(form, 'Подожди, картинки ещё загружаются'); return; }
    const capsuleOn = Boolean(form.querySelector('[name="capsule-on"]')?.checked);
    if (capsuleOn && !updateCapsule?.url) { formError(form, 'Выбери картинку для капсулы или выключи её'); return; }
    if (submit) submit.disabled = true;
    try {
      const id = form.dataset.id;
      const updateId = form.dataset.updateId;
      const payload = { kind: new FormData(form).get('kind') || 'regular', title: value('title'), version: value('version'), capsule: capsuleOn ? updateCapsule.url : '', blocks: draftPage() };
      if (updateId) {
        const { project } = await apiCall('PATCH', `/api/projects/${encodeURIComponent(id)}/updates/${encodeURIComponent(updateId)}`, payload);
        postDraft = null;
        replaceProject(project);
        if (payload.kind === 'major') navigateToUpdate(project.id, updateId); else openProject(project.id);
        toast('Обновление сохранено');
      } else {
        const { project } = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/updates`, { ...payload, taskId: form.dataset.task || '' });
        postDraft = null;
        replaceProject(project);
        openProject(project.id);
        toast(project.watchers ? `Обновление ушло ${project.watchers} подписчикам проекта` : 'Обновление опубликовано');
      }
    } catch (error) { formError(form, error.message); if (submit) submit.disabled = false; }
  } else if (form.id === 'comment-form') {
    if (!value('text')) return;
    if (needLogin('Чтобы комментировать, войди в аккаунт')) return;
    const id = form.dataset.id;
    if (online) {
      try {
        const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/comments`, { text: value('text'), replyTo: value('replyTo') });
        replaceProject(result.project);
        freshComment = result.comment || '';
      } catch (error) { toast(error.message); return; }
    } else {
      state.comments[id] ||= [];
      state.comments[id].push({ name: 'Вы', text: value('text'), time: 'сейчас' });
      persist();
    }
    trackSignal(projectById(id), 'comment');
    const answered = Boolean(replyTarget);
    replyTarget = null;
    const posted = freshComment ? projectById(id)?.comments?.find(item => item.id === freshComment) : null;
    if (posted?.replyTo) openThreads.add(posted.replyTo);
    refresh();
    rerenderComments(id);
    const fresh = freshComment ? modal.querySelector?.(`.comment[data-comment="${freshComment}"]`) : null;
    fresh?.classList.add('fresh');
    fresh?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    freshComment = '';
    maybeAskPush(answered ? 'Сообщить, когда ответят снова?' : 'Сообщить, когда тебе ответят?');
  } else if (form.id === 'application-form') {
    if (!value('title') || !value('description') || !value('contact')) return;
    let application = Object.fromEntries(data);
    if (online) {
      try { application = (await apiCall('POST', '/api/applications', application)).application; remote.applications.unshift(application); await reloadAll({ rerender: false }); } catch (error) { toast(error.message); return; }
    } else {
      state.applications.unshift(application);
      persist();
    }
    showDialog(`<div class="sheet-body success"><span class="hero-icon done">${icon('check')}</span><h2 id="modal-title">${online ? 'Заявка отправлена' : 'Черновик сохранён'}</h2><p class="lead">${escapeHtml(application.title)} — ${online ? 'ответ придёт во «Входящие»' : 'в профиле, во вкладке заявок'}.</p><div class="sheet-actions"><button class="btn btn-primary" data-action="download-application" data-index="0">${icon('download')} Скачать</button>${online ? '<button class="btn btn-ghost" data-action="goto" data-href="#/steam/mine">Мои игры</button>' : '<button class="btn btn-ghost" data-action="goto" data-href="#/me/applications">В профиль</button>'}</div></div>`);
  } else if (form.id === 'topic-form') {
    if (!value('title') || !value('text')) return;
    let topic;
    if (online) {
      try { topic = (await apiCall('POST', '/api/topics', { title: value('title'), category: data.get('category'), text: value('text') })).topic; remote.topics.unshift(topic); } catch (error) { toast(error.message); return; }
    } else {
      topic = { id: newId('topic'), title: value('title'), category: data.get('category'), author: 'Вы', replies: [value('text')] };
      state.topics.unshift(topic);
      persist();
    }
    render();
    openTopic(topic.id);
  } else if (form.id === 'reply-form') {
    if (!value('text')) return;
    if (needLogin('Чтобы отвечать в темах, войди в аккаунт')) return;
    const id = form.dataset.id;
    if (online) {
      try {
        const { topic } = await apiCall('POST', `/api/topics/${encodeURIComponent(id)}/replies`, { text: value('text') });
        remote.topics = remote.topics.map(item => item.id === topic.id ? topic : item);
      } catch (error) { toast(error.message); return; }
    } else {
      state.replies[id] ||= [];
      state.replies[id].push({ name: 'Вы', text: value('text') });
      persist();
    }
    render();
    openTopic(id);
  } else if (form.id === 'fork-form') {
    await submitFork(form);
  } else if (form.id === 'fork-code-form') {
    await submitForkCode(form);
  } else if (form.id === 'dm-form') {
    if (!value('text')) return;
    dictation?.stop();
    try { await sendChat(form.dataset.id, { text: value('text') }); } catch (error) { toast(error.message); return; }
    document.querySelector('#dm-form input')?.focus?.();
  } else if (form.classList?.contains('own-key-form')) {
    const provider = form.dataset.provider;
    const key = value(`key-${provider}`);
    if (!key || ai.ownKeySaving) return;
    const base = value(`base-${provider}`);
    const model = value(`model-${provider}`);
    ai.ownKeySaving = true;
    render();
    try {
      const { cloud } = await apiCall('POST', `/api/cloud/keys/${provider}`, { key, ...(base ? { base } : {}), ...(model ? { model } : {}) });
      remote.cloud = { ...remote.cloud, ...cloud };
      ai.ownKeyOpen = '';
      const service = cloud.own?.[provider]?.host || '';
      toast(`Ключ сохранён — движок «${provider === 'custom' ? service || 'Своя модель' : ownEngineNames[provider] || provider} · свой ключ» появится в задачах`);
    } catch (error) { toast(error.message); }
    finally { ai.ownKeySaving = false; render(); }
  } else if (form.id === 'github-form') await openGitHub(form);
  else if (form.id === 'prompt-form') {
    if (value('prompt')) sendPrompt(value('prompt'));
  } else if (form.id === 'demo-task-form') {
    if (!value('task')) return;
    demoTasks.push(value('task'));
    openDemo();
    modal.querySelector?.('#demo-task-form input')?.focus?.();
  } else if (form.id === 'profile-form') {
    try {
      const patch = { name: value('name'), bio: value('bio') };
      if (avatarDraft) patch.avatar = avatarDraft.blob ? await uploadBlob(avatarDraft.blob) : '';
      const result = await apiCall('PATCH', '/api/me', patch);
      avatarDraft = null;
      updateUser(result.me);
      closeDialog();
      render();
      toast('Профиль обновлён');
    } catch (error) { toast(error.message); }
  } else if (form.id === 'rate-form') {
    const handle = form.dataset.handle;
    const score = Number(data.get('score'));
    if (!score) { toast('Выбери от 1 до 5 звёзд'); return; }
    try {
      const result = await apiCall('POST', `/api/users/${encodeURIComponent(handle)}/rate`, { score, text: value('text') });
      updateUser(result.user);
      remote.myRatings[handle] = result.myRating;
      reviewsCache.delete(handle);
      closeDialog();
      render();
      toast('Спасибо, оценка сохранена');
    } catch (error) { toast(error.message); }
  } else if (form.id === 'task-form') await submitTask(form);
  else if (form.id === 'sign-in-form') {
    // The code from claude.ai goes to Claude Code inside the cloud computer; the server does not keep it.
    ai.signInSending = true;
    if (submit) submit.disabled = true;
    try {
      await apiCall('POST', `/api/devices/${encodeURIComponent(form.dataset.id)}/sign-in/code`, { code: value('sign-in-code') });
      ai.signIn = null;
      ai.signInError = '';
      toast('Вход в Claude выполнен');
    } catch (error) { ai.signInError = error.message; ai.signInErrorEngine = 'claude'; }
    ai.signInSending = false;
    await loadBox(true);
    renderKeepingInput();
  }
  else if (form.id === 'share-form') {
    const id = form.dataset.id;
    try {
      const { workspace } = await apiCall('POST', `/api/workspaces/${encodeURIComponent(id)}/shares`, { handle: value('handle'), role: value('role') });
      Object.assign(ai.details.get(id), { shares: workspace.shares });
      render();
      toast('Доступ открыт');
    } catch (error) { toast(error.message); }
  }
});

document.addEventListener('input', event => {
  if (event.target.name === 'kb-search') { filterHelp(event.target.value); return; }
  if (event.target.name === 'topup-own') {
    const clean = String(event.target.value).replace(',', '.').replace(/[^\d.]/g, '').replace(/(\.\d{0,2}).*$/, '$1');
    if (clean !== event.target.value) event.target.value = clean;
    topup.own = clean;
    syncTopup();
    return;
  }
  if (event.target.name === 'tune-effort') {
    const engine = event.target.dataset.engine;
    setTuneEffort(event.target.dataset.id, engine, tuneLevels(event.target.dataset.id, engine)[Number(event.target.value)]);
    return;
  }
  if (event.target.name === 'plan' && event.target.form?.id === 'boost-form') {
    const price = event.target.form.querySelector?.('[data-boost-price]');
    if (price) price.textContent = usd(event.target.dataset.price);
    return;
  }
  // The code field keeps digits only and sends itself once all six are in (also when pasted or autofilled).
  if (event.target.matches?.('.code-input')) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
    if (digits !== event.target.value) event.target.value = digits;
    if (digits.length === 6) event.target.form?.requestSubmit?.();
    return;
  }
  const target = event.target;
  if (target.dataset?.pe && postDraft) {
    const block = postDraft.blocks[Number(target.dataset.index)];
    if (block) block[target.dataset.pe] = target.dataset.pe === 'items' ? target.value.split('\n') : target.value;
    if (target.tagName === 'TEXTAREA') autosize(target);
    if (block?.type === 'button' && target.dataset.pe === 'url') {
      const link = linkKind(target.value);
      const shell = target.closest?.('.peb')?.querySelector?.('.pe-button');
      if (shell?.firstElementChild) shell.firstElementChild.outerHTML = icon(link?.icon || 'external');
      const hint = target.closest?.('.peb')?.querySelector?.('.pe-hint');
      if (hint) hint.outerHTML = buttonHintHtml(block);
    }
    return;
  }
  if (target.dataset?.link !== undefined && postDraft) {
    const index = Number(target.dataset.link);
    postDraft.links[index] = target.value;
    const link = linkKind(target.value);
    const kind = modal.querySelector?.(`[data-kind-for="${index}"]`);
    if (kind) kind.innerHTML = `${icon(link?.icon || 'globe')}<small>${escapeHtml(link?.label || 'Ссылка')}</small>`;
    return;
  }
  if (target.dataset?.prefSearch !== undefined) {
    prefQuery = target.value;
    const box = modal.querySelector?.('#pref-suggest');
    if (box) box.innerHTML = suggestHtml(prefQuery);
    return;
  }
  if (target.name === 'search') {
    search = target.value;
    const results = document.querySelector('#search-results');
    if (results) results.innerHTML = searchResults();
    const authors = document.querySelector('#search-authors');
    if (authors) authors.innerHTML = creatorsHtml();
  }
  if (target.name === 'calc-copies-num') {
    // Any count of copies: digits only, from 1 to COPIES_MAX; the slider's handle moves to the nearest step.
    const digits = String(target.value).replace(/\D/g, '');
    const copies = Math.min(COPIES_MAX, Math.max(1, Number(digits) || 1));
    if (digits) {
      calculator.copies = copies;
      const range = document.querySelector('input[name="calc-copies"]');
      if (range) {
        range.value = String(copiesStep(copies));
        range.style?.setProperty('--fill', `${(Number(range.value) / (copySteps.length - 1)) * 100}%`);
      }
      updateCalculator();
    }
  } else if (target.name?.startsWith?.('calc-')) {
    const key = target.name.slice(5);
    const amount = Number(target.value);
    if (key === 'price') calculator.price = amount;
    else if (key === 'copies') calculator.copies = copySteps[amount] || copySteps[0];
    target.style?.setProperty('--fill', `${((amount - Number(target.min)) / (Number(target.max) - Number(target.min))) * 100}%`);
    updateCalculator();
  }
  if (target.id === 'file-editor' && selectedFile) selectedFile.content = target.value;
  if (target.id === 'prompt') promptDraft = target.value;
  if (target.name === 'task-prompt') ai.draft = target.value;
  if (target.name === 'tree-filter') {
    ai.treeFilter = target.value;
    const tree = target.closest?.('.files-tree')?.querySelector?.('.tree');
    if (tree) {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = treeHtml(route().extra);
      tree.replaceWith(wrapper.querySelector('.tree') || wrapper);
    }
  }
  if (target.name === 'ws-file-editor' && ai.file) {
    const wasDirty = ai.file.content !== ai.file.original;
    ai.file.content = target.value;
    if (wasDirty !== (ai.file.content !== ai.file.original)) {
      const head = document.querySelector('.viewer-head');
      if (head) {
        const holder = document.createElement('div');
        holder.innerHTML = fileViewerHtml(ai.details.get(ai.file.id));
        head.replaceWith(holder.querySelector('.viewer-head'));
      }
    }
  }
});

document.addEventListener('change', async event => {
  const changed = event.target;
  if (changed?.dataset?.notify) { saveNotifyPref(changed.dataset.notify, changed.checked); return; }
  if (changed?.dataset?.setting) { toggleSetting(changed.dataset.setting, changed.checked); return; }
  if (changed?.dataset?.adminToggle) { adminSwitch(changed); return; }
  if (changed?.dataset?.steamDate) { hubCall(changed.dataset.steamDate, 'steam', { releaseAt: changed.value ? new Date(`${changed.value}T12:00:00`).getTime() : 0 }, 'Дата выхода сохранена'); return; }
  if (changed?.dataset?.demoInput !== undefined) { checkDemoField(changed); return; }
  // Typed sales settle into the same «5 000» look once the field is left.
  if (changed?.name === 'calc-copies-num') { changed.value = number.format(calculator.copies); return; }
  const target = event.target;
  if (target.name === 'pair-allow') { ai.pairAllow = target.value; renderKeepingInput(); }
  else if (target.name === 'pair-os') { ai.pairOs = target.value; renderKeepingInput(); }
  else if (target.name === 'pair-engine') { ai.pairEngine = target.value; renderKeepingInput(); }
  else if (target.name === 'pair-awake') { ai.pairAwake = target.checked; renderKeepingInput(); }
  else if (target.name === 'box-size') { ai.boxSize = target.value; renderKeepingInput(); }
  else if (target.name === 'pair-godot') { ai.pairGodot = target.checked; renderKeepingInput(); }
  else if (target.name === 'task-mode') ai.mode = target.value;
  else if (target.name === 'task-engine') { ai.engine[route().extra] = target.value; renderKeepingInput(); }
  else if (target.name === 'task-model') ai.model = { ...(ai.model || {}), [route().extra]: target.value };
  else if (target.name === 'task-effort') { ai.effort = { ...(ai.effort || {}), [route().extra]: target.value }; target.title = effortHints[target.value] || ''; }
  else if (target.name === 'task-publish') {
    const id = target.closest?.('form')?.dataset.id;
    if (id) { ai.publish = { ...(ai.publish || {}), [id]: target.checked }; target.closest('.to-update')?.classList.toggle('on', target.checked); }
  }
  else if (target.name === 'images' && target.files) { addPublishFiles(target.files); target.value = ''; }
  else if (target.dataset?.chatImage && target.files?.[0]) {
    const file = target.files[0];
    target.value = '';
    toast('Отправляем картинку…');
    try {
      const blob = file.type === 'image/gif' ? file : await imageToBlob(file, 1800);
      const url = await uploadBlob(blob, 'image');
      const field = document.querySelector('#dm-form input[name="text"]');
      await sendChat(target.dataset.chatImage, { image: url, text: field?.value.trim() || '' });
    } catch (error) { toast(error.message); }
  }
  else if (target.dataset?.taskFiles && target.files?.length) { addTaskFiles(target.dataset.taskFiles, target.files); target.value = ''; }
  else if (target.dataset?.peFile && target.files?.[0]) { const file = target.files[0]; target.value = ''; await addPageMedia(file, target.dataset.peFile); }
  else if (target.dataset?.peTheme && postDraft) { postDraft.theme[target.dataset.peTheme] = target.value; renderPageEditor(); }
  else if (target.dataset?.peColor !== undefined && postDraft) styleBlock(Number(target.dataset.peColor), 'color', target.value);
  else if (target.dataset?.single !== undefined && target.checked) {
    target.closest?.('.chip-radio')?.querySelectorAll?.(`input[name="${target.name}"]`).forEach(input => { if (input !== target) input.checked = false; });
  }
  else if (target.name === 'avatar-file' && target.files?.[0]) {
    const file = target.files[0];
    target.value = '';
    if (!file.type.startsWith('image/')) { toast('Это не картинка'); return; }
    openCropper({ file, aspect: 1, round: true, size: 512, title: 'Аватарка', onDone: blob => {
      avatarDraft = { blob, preview: URL.createObjectURL(blob) };
      const holder = modal.querySelector?.('.avatar-edit');
      if (holder) holder.innerHTML = avatarEditInner();
    } });
  }
});

document.querySelector('#directory-import').addEventListener('change', async event => {
  const imported = [];
  for (const file of Array.from(event.target.files).slice(0, 150)) {
    if (file.size <= 512000 && /\.(md|txt|html|css|js|jsx|ts|tsx|json|py|yml|yaml|toml|rs|go|sql)$/i.test(file.name)) imported.push({ path: file.webkitRelativePath || file.name, content: await file.text() });
  }
  if (!imported.length) { toast('Нет текстовых файлов'); return; }
  setFiles(imported, { name: imported[0].path.split('/')[0], type: 'import', label: 'Импорт папки' });
  event.target.value = '';
});

document.addEventListener('pointerdown', event => {
  const media = event.target.closest?.('.card-media');
  pointerStart = media && !event.target.closest('button') ? { x: event.clientX, y: event.clientY, id: media.dataset.id } : null;
});
// The first tap or key press lets the browser start sound: a video that had to start muted gets it back.
['click', 'keydown'].forEach(name => document.addEventListener(name, event => {
  if (!soundBlocked || event.target?.closest?.('.sound-btn')) return;
  soundBlocked = false;
  document.querySelectorAll?.('video[data-feed-video]').forEach(video => { video.muted = feedMuted; });
  updateSoundButtons();
}, true));

document.addEventListener('pointerup', event => {
  if (!pointerStart) return;
  const deltaX = event.clientX - pointerStart.x;
  const deltaY = event.clientY - pointerStart.y;
  if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
    changeSlide(pointerStart.id, deltaX < 0 ? 1 : -1);
    document.addEventListener('click', stopSwipeClick, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', stopSwipeClick, true), 350);
  }
  pointerStart = null;
});
document.addEventListener('pointercancel', () => { pointerStart = null; });

document.addEventListener('touchstart', event => {
  const feed = event.target.closest?.('#feed');
  // ИИ-мир scrolls with the window: a pull from its very top reloads projects, computers and the open page.
  const aiPage = !feed && document.body.dataset.section === 'ai' && (window.scrollY || 0) <= 0 && !event.target.closest?.('textarea, input, .tune-pop, .code-block, pre');
  pullState = (feed ? feed.scrollTop <= 0 : aiPage) && !feedRefreshing && !modal.open && event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY, distance: 0, ai: !feed } : null;
}, { passive: true });
document.addEventListener('touchmove', event => {
  if (!pullState) return;
  const deltaY = event.touches[0].clientY - pullState.y;
  const deltaX = Math.abs(event.touches[0].clientX - pullState.x);
  if (deltaY <= 0 || deltaX > deltaY || (pullState.ai ? (window.scrollY || 0) > 0 : (document.querySelector('#feed')?.scrollTop || 0) > 0)) {
    if (pullState.distance) { pullState.distance = 0; setPull(0); }
    return;
  }
  pullState.distance = Math.min(120, deltaY * 0.5);
  setPull(pullState.distance);
}, { passive: true });
document.addEventListener('touchend', () => {
  if (!pullState) return;
  const ready = pullState.distance >= 70;
  const aiPull = pullState.ai;
  pullState = null;
  if (ready) (aiPull ? refreshAi() : refreshFeed()); else setPull(0);
});
document.addEventListener('touchcancel', () => { if (pullState) { pullState = null; setPull(0); } });
window.addEventListener('pagehide', () => { endView(); flushFeedEvents(true); });
window.addEventListener('resize', () => sizeFeed());

// iPhone keyboard: the visual viewport shrinks, the layout one does not. Pinned composers follow the keyboard
// and the bottom bar steps aside while typing.
// The on-screen keyboard is open when a text field has focus and the visible screen got shorter.
// A browser bar that collapses or a pinch zoom also shrink the visible screen, so alone they do not count:
// before, they hid the tab bar at random.
const typingTypes = ['text', 'search', 'email', 'url', 'tel', 'password', 'number'];
function typingField() {
  const element = document.activeElement;
  if (!element || element === document.body) return null;
  if (element.isContentEditable || element.tagName === 'TEXTAREA') return element;
  return element.tagName === 'INPUT' && typingTypes.includes(element.type || 'text') ? element : null;
}

let keyboardOpen = false;
function syncKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport || !document.body?.classList) return;
  const field = typingField();
  const shrink = viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop));
  const open = Boolean(field) && shrink > 120;
  document.documentElement.style.setProperty('--kb', `${open ? shrink : 0}px`);
  document.body.classList.toggle('keyboard', open);
  // A field in a sheet stays above the keyboard: the sheet is lifted by CSS, this brings the field into view.
  if (open && !keyboardOpen && field.closest?.('dialog')) setTimeout(() => field.scrollIntoView?.({ block: 'nearest' }), 60);
  keyboardOpen = open;
}
window.visualViewport?.addEventListener('resize', syncKeyboard);
window.visualViewport?.addEventListener('scroll', syncKeyboard);
for (const name of ['focusin', 'focusout']) {
  document.addEventListener(name, () => { setTimeout(syncKeyboard, 50); setTimeout(syncKeyboard, 400); });
}
function stopSwipeClick(event) { event.preventDefault(); event.stopPropagation(); }

// Holding a finger (or the mouse button) on a video in the feed pauses it, like a story; letting go plays
// it on. Moving the finger is a scroll or a swipe, not a hold.
let feedHold = null;

const FAST_EDGE = 0.3; // the outer 30% on each side
function holdFeed() {
  const hold = feedHold;
  const video = hold?.media.querySelector?.('video[data-feed-video]');
  if (!hold || !video || video.paused) return;
  hold.held = true;
  hold.video = video;
  const box = hold.media.getBoundingClientRect?.();
  const across = box?.width ? (hold.x - box.left) / box.width : 0.5;
  if (across < FAST_EDGE || across > 1 - FAST_EDGE) {
    hold.fast = true;
    video.playbackRate = 2;
    hold.media.classList.add('fast');
    hold.media.insertAdjacentHTML?.('beforeend', `<span class="speed-mark" aria-hidden="true"><b>2×</b>${icon('play')}${icon('play')}</span>`);
    haptic('select');
    return;
  }
  video.pause();
  hold.media.classList.add('held');
  hold.media.insertAdjacentHTML?.('beforeend', `<span class="hold-mark" aria-hidden="true">${icon('pause')}</span>`);
  haptic('tap');
}

function releaseFeedHold() {
  const hold = feedHold;
  feedHold = null;
  if (!hold) return;
  clearTimeout(hold.timer);
  if (!hold.held) return;
  if (hold.fast) {
    hold.video.playbackRate = 1;
    hold.media.classList.remove('fast');
    hold.media.querySelectorAll?.('.speed-mark').forEach(mark => mark.remove());
  } else {
    hold.media.classList.remove('held');
    hold.media.querySelectorAll?.('.hold-mark').forEach(mark => mark.remove());
    const item = hold.media.closest?.('.feed-item');
    if (item?.classList.contains('in-view') && !modal.open) playFeedVideo(hold.video);
  }
  // Letting go is not a tap: the post does not open.
  lastTap = { time: 0, id: '', count: 0 };
  document.addEventListener('click', stopSwipeClick, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', stopSwipeClick, true), 350);
}

document.addEventListener('pointerdown', event => {
  const media = event.target.closest?.('#feed .card-media');
  if (!media || event.target.closest('button, a') || (event.pointerType === 'mouse' && event.button !== 0)) return;
  releaseFeedHold();
  feedHold = { media, x: event.clientX, y: event.clientY, held: false, timer: setTimeout(holdFeed, 280) };
});
document.addEventListener('pointermove', event => {
  if (feedHold && !feedHold.held && Math.hypot(event.clientX - feedHold.x, event.clientY - feedHold.y) > 10) { clearTimeout(feedHold.timer); feedHold = null; }
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, releaseFeedHold));
document.addEventListener('contextmenu', event => { if (feedHold?.held || event.target.closest?.('#feed .card-media video')) event.preventDefault(); });

// The feed mode menu closes on any tap outside it, and on Escape.
document.addEventListener('click', event => {
  if (!event.target?.closest?.('.mode-menu, [data-action="feed-modes"]')) toggleModeMenu(false);
});

// So does the model and reasoning panel above the task field.
document.addEventListener('pointerdown', event => {
  if (ai.tuneOpen && !event.target?.closest?.('.tune-pop, .tune-chip')) toggleTune(ai.tuneOpen, false);
});

document.addEventListener('keydown', event => {
  const target = event.target;
  if (event.key === 'Escape') { toggleModeMenu(false); if (ai.tuneOpen) toggleTune(ai.tuneOpen, false); }
  if (target?.name === 'topup-own' && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    modal.querySelector?.('[data-action="topup-go"]')?.click?.();
    return;
  }
  if (target?.name === 'importUrl' && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    const button = modal.querySelector?.('[data-action="import-link"]');
    if (button && !button.disabled) importLink(button);
    return;
  }
  if (event.key === 'Enter' && !event.isComposing && target?.tagName === 'INPUT' && target.form?.id === 'publish-form') {
    event.preventDefault();
    const pane = target.closest?.('.wpane') || target.form;
    const fields = Array.from(pane.querySelectorAll?.('input, textarea') || []).filter(field => !['hidden', 'file', 'checkbox', 'radio', 'color'].includes(field.type) && field.offsetParent !== null);
    const next = fields[fields.indexOf(target) + 1];
    if (next) next.focus?.(); else target.blur?.();
    return;
  }
  if ((target?.id === 'prompt' || target?.name === 'task-prompt') && event.key === 'Enter' && !event.shiftKey && !event.isComposing && !isCompact()) {
    event.preventDefault();
    target.form?.requestSubmit?.();
    return;
  }
  if (document.querySelector('#viewer')?.open && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) { stepViewer(event.key === 'ArrowRight' ? 1 : -1); return; }
  if (modal.open || document.body.dataset.view !== 'feed') return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable) return;
  if (['ArrowDown', 'PageDown', 'j'].includes(event.key)) { event.preventDefault(); stepFeed(1); }
  else if (['ArrowUp', 'PageUp', 'k'].includes(event.key)) { event.preventDefault(); stepFeed(-1); }
  else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') changeSlide(currentFeedId(), event.key === 'ArrowRight' ? 1 : -1);
});

/* Sheets close with a swipe down (touch) or a pull down at the top (trackpad) */

const SHEET_CLOSE_DISTANCE = 120;
let sheetDrag = null;
let sheetDetent = 'full';
const sheetWheel = { amount: 0, last: 0, armed: false, timer: 0 };
let feedWheelMuteUntil = 0;

// The rest of a trackpad swipe that closed a sheet must not scroll or refresh the feed underneath.
// Only wheel events are swallowed: touch scrolling is never blocked, and the feed keeps its overflow,
// because switching a snapping scroller to overflow: hidden and back makes Safari lose its place.
function muteFeedWheel(ms) {
  feedWheelMuteUntil = Date.now() + ms;
}
document.addEventListener('wheel', event => {
  if (Date.now() < feedWheelMuteUntil && event.target.closest?.('#feed') && event.cancelable) event.preventDefault();
}, { passive: false });

function sheetHasDraft() {
  if (dialogContext?.kind === 'publish' && postDraft) {
    if (postDraft.step > 1 || (!postDraft.id && (publishMedia.length || postDraft.blocks.length))) return true;
    if (publishMedia.some(item => item.blob) || postDraft.blocks.some(block => !block.url && (block.text || block.items?.some(Boolean)))) return true;
    if (Array.from(modal.querySelectorAll?.('#publish-form input[type="checkbox"]') || []).some(box => box.checked !== box.defaultChecked)) return true;
  }
  return Array.from(modal.querySelectorAll?.('input, textarea') || []).some(field => !['radio', 'checkbox', 'hidden', 'file', 'color'].includes(field.type) && field.value.trim() && field.value !== field.defaultValue);
}

function sheetBase() {
  return sheetDetent === 'half' ? Math.round(innerHeight * 0.3) : 0;
}

function setSheetOffset(offset, animate = false) {
  if (!modal.style) return;
  const y = sheetBase() + offset;
  modal.style.transition = animate ? 'transform .28s var(--ease)' : 'none';
  modal.style.transform = y ? `translateY(${y}px)` : '';
  modal.style.setProperty('--sheet-fade', String(Math.max(0, 1 - offset / 500)));
}

function setDetent(detent) {
  if (detent !== sheetDetent) haptic('select');
  sheetDetent = detent;
  modal.dataset.detent = detent;
  setSheetOffset(0, true);
}

function resetSheet() {
  clearTimeout(sheetWheel.timer);
  sheetDrag = null;
  sheetDetent = 'full';
  sheetWheel.amount = 0;
  modal.classList?.remove('sheet-closing');
  if (!modal.style) return;
  modal.style.transition = '';
  modal.style.transform = '';
  modal.style.opacity = '';
  modal.style.removeProperty('--sheet-fade');
}

// A full-height post first drops to 70%, a long or fast swipe closes it; other sheets close on a swipe.
function releaseSheet(distance, fast = false) {
  if (sheetDetent === 'full' && dialogContext?.kind === 'project' && isPhone()) {
    if (distance > innerHeight * 0.5 || (fast && distance > 220)) dismissSheet();
    else if (distance > 60 || (fast && distance > 20)) setDetent('half');
    else setSheetOffset(0, true);
    return;
  }
  if (distance > SHEET_CLOSE_DISTANCE || (fast && distance > 30)) dismissSheet();
  else setSheetOffset(0, true);
}

function dismissSheet() {
  if (sheetHasDraft()) { setSheetOffset(0, true); toast(dialogContext?.kind === 'publish' ? 'Черновик не сохранится — закрой крестиком' : 'Сначала отправь или сотри текст'); return; }
  closeAnimated();
}

// The X, the backdrop and swipes close with motion: the sheet slides down on phones, the card fades on computers.
function closeAnimated() {
  if (swapPlayerForReview() || payStepBack() || topupStepBack()) return;
  const backToPost = dialogContext?.kind === 'publish' && dialogContext.id;
  if (!modal.open || backToPost || modal.classList.contains('sheet-closing') || !modal.style) { if (!modal.classList?.contains('sheet-closing')) closeDialog(); return; }
  modal.classList.add('sheet-closing');
  muteFeedWheel(1000);
  const phone = isPhone();
  const side = !phone && modal.classList.contains('side');
  modal.style.transition = phone ? 'transform .24s var(--ease)' : 'transform .18s ease-in, opacity .18s ease-in';
  modal.style.transform = phone ? `translateY(${innerHeight}px)` : side ? 'translateX(48px)' : 'translateY(18px) scale(.98)';
  if (!phone) modal.style.opacity = '0';
  setTimeout(() => {
    if (!modal.classList.contains('sheet-closing')) return;
    resetSheet();
    modal.style.opacity = '';
    closeDialog();
  }, phone ? 230 : 170);
}

const sheetDragExcluded = 'input, textarea, select, [contenteditable="true"], .workspace';
modal.addEventListener('touchstart', event => {
  const touch = event.touches[0];
  sheetDrag = event.touches.length === 1 && !modal.classList.contains('sheet-closing') && !event.target.closest?.(sheetDragExcluded)
    ? { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, lastTime: event.timeStamp, distance: 0, speed: 0, active: false }
    : null;
}, { passive: true });
// At 70% the sheet itself follows the finger up to full height; at the top of the content a pull down
// moves the sheet down. Sideways gestures are left to the gallery.
modal.addEventListener('touchmove', event => {
  if (!sheetDrag) return;
  if (commentSwipe?.active) { sheetDrag = null; return; }
  if (event.touches.length !== 1) { if (sheetDrag.active) setSheetOffset(0, true); sheetDrag = null; return; }
  const touch = event.touches[0];
  if (!sheetDrag.active) {
    const dy = touch.clientY - sheetDrag.y;
    const side = Math.abs(touch.clientX - sheetDrag.x);
    if (Math.abs(dy) < 6 && side < 6) return;
    if (side > Math.abs(dy)) { sheetDrag = null; return; }
    const expand = sheetDetent === 'half' && dy < 0 && modal.scrollTop <= 0;
    if (!expand && (modal.scrollTop > 0 || dy <= 0)) { sheetDrag.x = touch.clientX; sheetDrag.y = touch.clientY; return; }
    sheetDrag.active = true;
    sheetDrag.expand = expand;
    sheetDrag.y = touch.clientY;
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = Math.max(1, event.timeStamp - sheetDrag.lastTime);
  sheetDrag.speed = (touch.clientY - sheetDrag.lastY) / elapsed;
  sheetDrag.lastY = touch.clientY;
  sheetDrag.lastTime = event.timeStamp;
  const dy = touch.clientY - sheetDrag.y;
  sheetDrag.distance = sheetDrag.expand ? Math.max(-sheetBase(), Math.min(40, dy)) : Math.max(0, dy);
  setSheetOffset(sheetDrag.distance);
}, { passive: false });
modal.addEventListener('touchend', () => {
  const drag = sheetDrag;
  sheetDrag = null;
  if (!drag?.active) return;
  if (drag.expand) {
    if (drag.distance < -50 || drag.speed < -0.4) setDetent('full');
    else if (drag.distance > 30) dismissSheet();
    else setSheetOffset(0, true);
    return;
  }
  releaseSheet(drag.distance, drag.speed > 0.6);
});
modal.addEventListener('touchcancel', () => { if (sheetDrag?.active) setSheetOffset(0, true); sheetDrag = null; });
// A trackpad pull at the top closes a sheet only at phone width. On a computer scrolling up to the top of a
// post kept closing it by accident: there it closes with the X (or Esc, or a click beside it).
modal.addEventListener('wheel', event => {
  if (!isPhone()) return;
  const now = Date.now();
  if (now - sheetWheel.last > 300) sheetWheel.armed = modal.scrollTop <= 0 && !event.target.closest?.(sheetDragExcluded);
  sheetWheel.last = now;
  if (event.deltaY > 0 || event.ctrlKey || modal.scrollTop > 0) sheetWheel.armed = false;
  if (!sheetWheel.armed || modal.classList.contains('sheet-closing')) {
    if (sheetWheel.amount) { sheetWheel.amount = 0; setSheetOffset(0, true); }
    return;
  }
  sheetWheel.amount += -event.deltaY;
  setSheetOffset(Math.min(180, sheetWheel.amount * 0.3));
  clearTimeout(sheetWheel.timer);
  sheetWheel.timer = setTimeout(() => {
    const distance = Math.min(180, sheetWheel.amount * 0.3);
    sheetWheel.amount = 0;
    releaseSheet(distance);
  }, 260);
}, { passive: true });

modal.addEventListener('scroll', () => {
  if (sheetDetent === 'half' && modal.scrollTop > 2 && !sheetDrag?.active) setDetent('full');
  // Content scrolled under the handle and the close button fades out instead of running into them.
  modal.classList.toggle('scrolled', modal.scrollTop > 8);
  floatPostCta();
}, { passive: true });
modal.addEventListener('focusin', event => {
  const block = event.target.closest?.('.peb');
  if (block) selectBlock(Number(block.dataset.block));
  if (sheetDetent === 'half' && event.target.matches?.('input, textarea')) setDetent('full');
});
modal.addEventListener('click', event => {
  const media = event.target.closest?.('.store-page .pb-media img');
  if (media) {
    const images = Array.from(modal.querySelectorAll('.store-page .pb-media img'));
    openViewer(images.map(image => `<img src="${escapeHtml(image.getAttribute('src'))}" alt="" draggable="false">`), images.indexOf(media));
    return;
  }
  const block = event.target.closest?.('.peb');
  if (block && !event.target.closest?.('[data-action]')) selectBlock(Number(block.dataset.block));
});
for (const name of ['input', 'change', 'click']) modal.addEventListener(name, event => { if (event.target.closest?.('#publish-form')) savePublishDraft(); });
// Desktop: files can be dropped onto the publish form.
modal.addEventListener('dragover', event => {
  if (!event.target.closest?.('#publish-form') || !event.dataTransfer?.types?.includes?.('Files')) return;
  event.preventDefault();
  modal.querySelector?.('.drop, .pick-add')?.classList.add('dragging');
});
modal.addEventListener('dragleave', event => { if (event.target.closest?.('.drop, .pick-add')) event.target.closest('.drop, .pick-add').classList.remove('dragging'); });
modal.addEventListener('drop', event => {
  if (!event.target.closest?.('#publish-form') || !event.dataTransfer?.files?.length) return;
  event.preventDefault();
  modal.querySelector?.('.dragging')?.classList.remove('dragging');
  const host = event.target.closest('.pe-host');
  const file = event.dataTransfer.files[0];
  if (host && postDraft?.step === 3) addPageMedia(file, file.type.startsWith('video/') ? 'video' : 'image');
  else addPublishFiles(event.dataTransfer.files);
});

modal.addEventListener('click', event => { if (event.target === modal) (dialogContext?.kind === 'publish' ? dismissSheet() : closeAnimated()); });

// Chat gestures: double tap a message for ❤️, hold it (or right-click) for the reaction bar.
let chatTap = { id: '', time: 0 };
let chatHold = null;
document.addEventListener('click', event => {
  if (!event.target.closest?.('.react-bar')) closeReactBar();
  if (!event.target.closest?.('.chat-composer')) { const panel = document.querySelector('.chat-panel'); if (panel && !panel.hidden) panel.hidden = true; }
  const row = event.target.closest?.('.msg-row[data-msg]');
  if (!row || event.target.closest('[data-action]')) return;
  const now = Date.now();
  if (chatTap.id === row.dataset.msg && now - chatTap.time < 320) {
    chatTap = { id: '', time: 0 };
    row.querySelector('.bubble')?.classList.add('liked');
    reactTo(route().page, row.dataset.msg, '❤️');
  } else chatTap = { id: row.dataset.msg, time: now };
});
document.addEventListener('pointerdown', event => {
  const row = event.target.closest?.('.msg-row[data-msg]');
  clearTimeout(chatHold);
  if (row && !event.target.closest('[data-action]')) chatHold = setTimeout(() => openReactBar(row), 450);
});
['pointerup', 'pointercancel', 'pointermove'].forEach(name => document.addEventListener(name, event => { if (name !== 'pointermove' || Math.abs(event.movementY || 0) > 2) clearTimeout(chatHold); }));
document.addEventListener('contextmenu', event => {
  const row = event.target.closest?.('.msg-row[data-msg]');
  if (row) { event.preventDefault(); openReactBar(row); }
});
document.addEventListener('pointerdown', event => {
  clearTimeout(commentHold);
  const row = event.target.closest?.('.comment[data-comment]');
  if (!online || !row?.dataset.comment || event.button > 0 || event.target.closest('[data-action], a, input, textarea, audio, video')) return;
  commentHoldStart = { x: event.clientX, y: event.clientY };
  commentHold = setTimeout(() => openCommentMenu(row.dataset.project, row.dataset.comment, commentHoldStart), 480);
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => clearTimeout(commentHold)));
document.addEventListener('pointermove', event => {
  if (commentHoldStart && Math.hypot(event.clientX - commentHoldStart.x, event.clientY - commentHoldStart.y) > 8) clearTimeout(commentHold);
});
document.addEventListener('contextmenu', event => {
  const row = event.target.closest?.('.comment[data-comment]');
  if (!online || !row?.dataset.comment) return;
  event.preventDefault();
  clearTimeout(commentHold);
  openCommentMenu(row.dataset.project, row.dataset.comment, { x: event.clientX, y: event.clientY });
});
/* A long press on an icon without words says what it is, like a tooltip on a phone: the name shows above the
   finger, and letting go does not press the button. Elements with a long press of their own keep it. */
let pressTip = null;
function pressLabel(element) {
  const label = (element.getAttribute?.('aria-label') || element.getAttribute?.('title') || '').trim();
  const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
  return label && !text.includes(label) ? label : '';
}
// A tip goes into the top layer (a popover), so it shows above an open window too, not under it.
function liftToTop(tip) {
  document.body.appendChild(tip);
  if (typeof tip.showPopover !== 'function') return;
  tip.setAttribute('popover', 'manual');
  try { tip.showPopover(); } catch { /* an older browser: it stays a plain fixed element */ }
}
function showPressTip(element, label) {
  document.querySelector?.('.press-tip')?.remove?.();
  const tip = document.createElement('div');
  tip.className = 'press-tip';
  tip.setAttribute('role', 'tooltip');
  tip.textContent = label;
  liftToTop(tip);
  const box = element.getBoundingClientRect();
  const width = tip.offsetWidth;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
  const above = box.top - tip.offsetHeight - 10;
  tip.style.left = `${left}px`;
  tip.style.top = `${above > 8 ? above : box.bottom + 10}px`;
  haptic('select');
  setTimeout(() => tip.remove(), 1600);
}
document.addEventListener('pointerdown', event => {
  clearTimeout(pressTip?.timer);
  pressTip = null;
  if (event.pointerType !== 'touch') return;
  const element = event.target.closest?.('button, a, [role="tab"], label.cbtn');
  if (!element || element.closest('[data-device-menu], [data-chat-menu], .comment[data-comment], .msg-row, #feed .card-media, #viewer, #screen, textarea, input')) return;
  const label = pressLabel(element);
  if (!label) return;
  pressTip = { element, x: event.clientX, y: event.clientY, shown: false };
  pressTip.timer = setTimeout(() => { if (pressTip?.element === element) { pressTip.shown = true; showPressTip(element, label); } }, 450);
});
document.addEventListener('pointermove', event => {
  if (pressTip && !pressTip.shown && Math.hypot(event.clientX - pressTip.x, event.clientY - pressTip.y) > 10) { clearTimeout(pressTip.timer); pressTip = null; }
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => { if (pressTip && !pressTip.shown) { clearTimeout(pressTip.timer); pressTip = null; } }));
// The tap that ends a long press only showed the name.
document.addEventListener('click', event => {
  if (pressTip?.shown && event.target.closest?.('button, a, [role="tab"], label.cbtn') === pressTip.element) { event.preventDefault(); event.stopPropagation(); }
  pressTip = null;
}, true);
document.addEventListener('contextmenu', event => { if (pressTip?.element && event.target.closest?.('button, a, [role="tab"], label.cbtn') === pressTip.element) event.preventDefault(); });

let aiChatHold = null;
let aiChatHoldAt = null;
let chatMenuShownAt = 0;
document.addEventListener('pointerdown', event => {
  clearTimeout(aiChatHold);
  const item = event.target.closest?.('[data-chat-menu]');
  if (!item || event.button > 0) return;
  aiChatHoldAt = { x: event.clientX, y: event.clientY };
  aiChatHold = setTimeout(() => { if (item.classList.contains('swiped')) return; chatMenuShownAt = Date.now(); openChatMenu(item.dataset.chatWs, item.dataset.chatMenu, aiChatHoldAt); }, 480);
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => clearTimeout(aiChatHold)));
document.addEventListener('pointermove', event => {
  if (aiChatHoldAt && Math.hypot(event.clientX - aiChatHoldAt.x, event.clientY - aiChatHoldAt.y) > 8) clearTimeout(aiChatHold);
});
document.addEventListener('contextmenu', event => {
  const item = event.target.closest?.('[data-chat-menu]');
  if (!item) return;
  event.preventDefault();
  clearTimeout(aiChatHold);
  chatMenuShownAt = Date.now();
  openChatMenu(item.dataset.chatWs, item.dataset.chatMenu, { x: event.clientX, y: event.clientY });
});
document.addEventListener('click', event => {
  if (Date.now() - chatMenuShownAt < 700 && event.target.closest?.('[data-chat-menu]')) { event.preventDefault(); event.stopPropagation(); }
}, true);

let deviceHold = null;
let deviceHoldStart = null;
let deviceMenuShownAt = 0;
document.addEventListener('pointerdown', event => {
  clearTimeout(deviceHold);
  const panel = event.target.closest?.('[data-device-menu]');
  const link = event.target.closest?.('a');
  if (!panel || event.button > 0 || event.target.closest('button, input, textarea') || (link && link !== panel)) return;
  deviceHoldStart = { x: event.clientX, y: event.clientY };
  deviceHold = setTimeout(() => { deviceMenuShownAt = Date.now(); openDeviceMenu(panel.dataset.deviceMenu, deviceHoldStart); }, 480);
});
['pointerup', 'pointercancel'].forEach(name => document.addEventListener(name, () => clearTimeout(deviceHold)));
document.addEventListener('pointermove', event => {
  if (deviceHoldStart && Math.hypot(event.clientX - deviceHoldStart.x, event.clientY - deviceHoldStart.y) > 8) clearTimeout(deviceHold);
});
document.addEventListener('contextmenu', event => {
  const panel = event.target.closest?.('[data-device-menu]');
  if (!panel) return;
  event.preventDefault();
  clearTimeout(deviceHold);
  deviceMenuShownAt = Date.now();
  openDeviceMenu(panel.dataset.deviceMenu, { x: event.clientX, y: event.clientY });
});
// A long press that opened the menu is not also a tap that opens the project.
document.addEventListener('click', event => {
  if (Date.now() - deviceMenuShownAt < 700 && event.target.closest?.('a[data-device-menu]')) event.preventDefault();
}, true);
modal.addEventListener('close', () => {
  if (modal.dataset.kind === 'publish') forgetPublishDraft();
  closeCommentMenu();
  if (cardHost?.open) cardHost.close();
  resetSheet();
  modal.querySelectorAll?.('video').forEach(video => video.pause?.());
  document.querySelectorAll?.('.feed-item.in-view').forEach(syncFeedVideo);
});
// A file picker closed without a choice fires «cancel» on its input, and the event bubbles up here: only the
// dialog's own cancel (Esc, the Android back gesture) closes it. In the publish sheet it steps back first.
modal.addEventListener('cancel', event => {
  if (event.target !== modal) return;
  event.preventDefault();
  if (dialogContext?.kind === 'publish' && postDraft) {
    if (postDraft.step > 1) showWizardStep(postDraft.step - 1);
    else dismissSheet();
    return;
  }
  closeAnimated();
});
// #/plus — a link from a notification: the profile with the Plus sheet open.
function openPlusFromLink() {
  if (location.hash !== '#/plus') return false;
  history.replaceState?.(null, '', '#/me');
  render();
  openPlus();
  return true;
}

window.addEventListener('hashchange', event => {
  // The browser's own «back» leaves our steps behind: the trail ends where the page now is.
  while (projectTrail.length && projectTrail.at(-1) !== location.hash) projectTrail.pop();
  const from = String(event?.oldURL || '').replace(/^[^#]*/, '');
  if (from && !from.startsWith('#/help')) helpReturn = from;
  if (openPlusFromLink()) return;
  connectionVersion += 1;
  if (modal.open) modal.close();
  dialogContext = null;
  const before = { key: renderedView, view: renderedView.split(/[:/]/)[0] };
  render(false);
  animateRoute(before, { key: renderedView, view: renderedView.split(/[:/]/)[0] });
});
document.addEventListener('error', event => {
  if (event.target.matches?.('.scene.photo img')) event.target.parentElement.classList.add('image-unavailable');
}, true);
// The connection drops and comes back: a word about it instead of taps that fail one by one, and on its return
// the screen catches up with what happened meanwhile.
globalThis.addEventListener?.('offline', () => toast('Нет интернета — всё обновится, когда связь вернётся'));
globalThis.addEventListener?.('online', () => {
  toast('Связь вернулась');
  if (online && me) syncAll();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    endView();
    flushFeedEvents(true);
    return;
  }
  if (document.body.dataset.view === 'feed') beginView(document.querySelector('.feed-item.in-view'));
  if (document.visibilityState === 'visible' && online) {
    if (me) syncAll(); else reloadAll({ rerender: document.body.dataset.view !== 'feed' && !modal.open });
    const current = route();
    if (current.section === 'ai' && current.page === 'w') loadWorkspace(current.extra, { force: true });
  }
});

/* One project across the feed, ИИ-мир and Steam: the author's hub on the post page */

let hubTab = 'feed';
const steamTexts = new Map();
const steamLabels = Object.fromEntries(steamStatuses);

function hubStat(iconName, value, label) {
  return `<span class="hub-stat">${icon(iconName)}<b>${value}</b><small>${label}</small></span>`;
}

function hubFeedHtml(project) {
  const stats = cleanStats(statsFor(project));
  const pid = escapeHtml(project.id);
  const testers = project.playtest?.open ? project.playtest.taken : testReports(project).length;
  return `<div class="hub-stats">${hubStat('bell', project.watchers || 0, 'следят')}${hubStat('repost', project.reposts || 0, 'репостов')}${hubStat('comment', commentCount(project), 'комментариев')}${hubStat('play', stats.plays, 'сыграли')}${hubStat('gamepad', stats.wishlists, 'в Steam')}<button class="hub-stat" data-action="hub-tab" data-id="${pid}" data-tab="testers">${icon('users')}<b>${testers}</b><small>${project.playtest?.open ? 'тестеров' : 'отчётов тестеров'}</small></button></div>${promotionHtml(project)}`;
}

function ownedWorkspaces() {
  return (ai.workspaces || []).filter(workspace => workspace.role === 'owner' && workspace.present !== false);
}

function linkedWorkspaceFor(project) {
  return project.workspaceId ? (ai.workspaces || []).find(workspace => workspace.id === project.workspaceId) || null : null;
}

function hubCodeHtml(project) {
  const pid = escapeHtml(project.id);
  const linked = linkedWorkspaceFor(project);
  if (!linked) {
    const owned = ownedWorkspaces();
    if (!owned.length) return `<p class="hub-hint">Подключи компьютер в ИИ-мире и свяжи пост с папкой проекта: отзывы игроков станут задачами для Claude Code или Codex, а готовые задачи — обновлениями в ленте.</p><a class="btn btn-ghost btn-sm" href="#/ai/connect/folder">${icon('monitor')} Подключить компьютер</a>`;
    return `<p class="hub-hint">С какой папкой связан этот пост? Отзывы станут задачами ИИ, а готовые задачи — обновлениями.</p><div class="hub-list">${owned.map(workspace => `<button class="set-row" data-action="hub-link" data-id="${pid}" data-workspace="${escapeHtml(workspace.id)}"><span class="row-mark">${icon('folder')}</span><span><b>${escapeHtml(workspace.name)}</b><small>${escapeHtml(workspace.device?.name || '')} · ${workspace.device?.online ? 'в сети' : 'не в сети'}</small></span>${icon('link')}</button>`).join('')}</div>`;
  }
  const task = linked.lastTask;
  const last = task ? `<div class="hub-task"><span class="hub-task-state ${escapeHtml(task.status)}"></span><span><b>${escapeHtml(task.prompt.split('\n')[0].slice(0, 90))}</b><small>${escapeHtml(statusNames[task.status] || task.status)} · ${timeAgo(task.createdAt) || ''}</small></span></div>` : '<p class="hub-hint">Задач пока не было.</p>';
  return `<a class="hub-ws" href="#/ai/w/${encodeURIComponent(linked.id)}"><span class="ws-head-icon">${icon('folder')}<i class="presence ${linked.device?.online ? 'on' : ''}"></i></span><span><b>${escapeHtml(linked.name)}</b><small>${escapeHtml(linked.device?.name || '')} · ${linked.device?.online ? 'в сети' : 'не в сети'} · задач: ${linked.taskCount || 0}</small></span>${icon('chevronRight')}</a>${last}<div class="hub-actions"><button class="btn btn-ghost btn-sm" data-action="hub-demo-task" data-id="${pid}">${icon('play')} ${project.demo ? 'Обновить веб-демо' : 'Собрать веб-демо'}</button>${commentCount(project) ? `<button class="btn btn-ghost btn-sm" data-action="hub-digest-task" data-id="${pid}">${icon('sparkle')} План по всем отзывам</button>` : ''}<button class="btn btn-ghost btn-sm" data-action="hub-link" data-id="${pid}" data-workspace="">${icon('close')} Отвязать</button></div><p class="hub-hint">Агент соберёт веб-версию и выложит её на GitHub Pages, itch.io или Netlify — ссылка сама предложится в пост. Удерживай комментарий игрока — его можно отдать агенту как есть или сначала дать ИИ разобрать его в контексте проекта.</p>`;
}

function projectReadiness(project) {
  const stats = cleanStats(statsFor(project));
  const quality = projectQuality({ ...project, votes: voteCount(project), saves: savesCount(project) }, stats);
  return steamReadiness(project, { watchers: project.watchers || 0, stats, retention: quality.impressions >= 20 ? quality.retention : 0, repo: project.repo, reports: testReports(project).length });
}

// Short words for the tiles of the way to Steam; the full name stays in the tile's title.
const readyShort = { build: 'Билд', trailer: 'Трейлер', shots: 'Скриншоты', text: 'Описание', art: 'Капсулы', price: 'Цена', watchers: 'Следят', plays: 'Демо', retention: 'Досмотр', wishlists: 'В Steam', reports: 'Тестеры', readme: 'README', license: 'Лицензия', screens: 'Скрины', buildFiles: 'Билд' };
// The stages of the way to Steam as icons; the chosen one also shows its word.
const steamStageIcons = { none: 'ban', preparing: 'flag', applied: 'send', coming: 'clock', released: 'rocket' };
const steamStageShort = { none: 'Без Steam', preparing: 'Готовлюсь', applied: 'Заявка', coming: 'Скоро', released: 'Вышла' };

// The post links to the game's own Steam page: then the store says whether it is coming or out.
function steamLinked(project) {
  return (project.links || []).some(link => /^https:\/\/store\.steampowered\.com\/app\/\d+/.test(String(link?.url || link || '')));
}

function steamStagesHtml(project) {
  const pid = escapeHtml(project.id);
  const status = project.steam?.status || 'none';
  const at = steamStatuses.findIndex(([key]) => key === status);
  const locked = steamLinked(project) && ['coming', 'released'].includes(status);
  return `<div class="seg steam-steps${locked ? ' locked' : ''}" role="radiogroup" aria-label="Путь в Steam">${steamStatuses.map(([key, label], index) => `<button role="radio" aria-checked="${status === key}" class="${status === key ? 'on' : index > 0 && index < at ? 'past' : ''}" data-action="hub-steam" data-id="${pid}" data-status="${key}" aria-label="${label}" title="${label}" ${locked ? 'disabled' : ''}>${icon(steamStageIcons[key] || 'gamepad')}<span>${steamStageShort[key] || label}</span></button>`).join('')}</div>${locked ? '<p class="hub-hint small">Этап берётся со страницы игры в Steam и обновляется сам.</p>' : ''}`;
}

// One tile of the way to Steam: an icon, a short word and a tick once it is done. The author ticks the
// checklist; the feed and the repository fill theirs on their own, with a bar toward the goal.
function readyTileHtml(item, pid) {
  const short = readyShort[item.id] || item.title;
  const tick = `<i class="ready-tick">${icon('check')}</i>`;
  if (item.kind === 'manual') return `<button class="ready-tile ${item.done ? 'on' : ''}" data-action="hub-check" data-id="${pid}" data-item="${item.id}" aria-pressed="${item.done}" title="${item.title}">${icon(item.icon)}<span>${short}</span>${tick}</button>`;
  if (item.kind === 'feed') {
    const unit = item.unit || '';
    return `<div class="ready-tile metric ${item.done ? 'on' : ''}" title="${item.title}: ${item.value}${unit} из ${item.goal}${unit}">${icon(item.icon)}<b>${item.value}${unit}<small>/${item.goal}${unit}</small></b><i class="ready-bar"><i style="width:${Math.round(item.share * 100)}%"></i></i><span>${short}</span>${tick}</div>`;
  }
  return `<div class="ready-tile ${item.done ? 'on' : ''}" title="${item.title}">${icon(item.icon)}<span>${short}</span>${tick}</div>`;
}

function hubSteamHtml(project) {
  const pid = escapeHtml(project.id);
  const steam = project.steam || { status: 'none' };
  const readiness = projectReadiness(project);
  const group = (kind, title) => {
    const items = readiness.items.filter(item => item.kind === kind);
    if (!items.length) return '';
    return `<div class="ready-group"><h4>${title}<span>${items.filter(item => item.done).length}/${items.length}</span></h4><div class="ready-tiles of-${kind}">${items.map(item => readyTileHtml(item, pid)).join('')}</div></div>`;
  };
  const repoNote = project.repo ? `<small class="ready-note">Репозиторий проверен ${timeAgo(project.repo.at) || 'только что'} · файлов: ${project.repo.files}</small>` : '';
  const repoButton = project.workspaceId ? `<button class="btn btn-ghost btn-sm" data-action="hub-repo-check" data-id="${pid}">${icon('refresh')} ${project.repo ? 'Проверить снова' : 'Репозиторий'}</button>` : '';
  const texts = steamTexts.get(project.id);
  const textBlock = texts ? `<div class="steam-texts"><div class="steam-text"><b>Короткое описание</b><p>${escapeHtml(texts.short)}</p><button class="text-link inline" data-action="copy" data-copy="${escapeHtml(texts.short)}">${icon('doc')} Скопировать</button></div><div class="steam-text"><b>Об игре</b>${texts.about.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}${texts.features.length ? `<ul>${texts.features.map(feature => `<li>${escapeHtml(feature)}</li>`).join('')}</ul>` : ''}<button class="text-link inline" data-action="copy" data-copy="${escapeHtml([...texts.about, ...texts.features.map(feature => `• ${feature}`)].join('\n\n'))}">${icon('doc')} Скопировать</button></div>${texts.tags.length ? `<div class="steam-text"><b>Теги</b><p>${texts.tags.map(escapeHtml).join(', ')}</p></div>` : ''}<small class="ready-note">${texts.source === 'ai' ? 'Написал ИИ по посту' : 'Собрано из поста'}${texts.readme ? ' и README' : ''}</small></div>` : '';
  const date = steam.status === 'coming' ? `<label class="steam-date">${icon('clock')}<span>Дата выхода</span><input type="date" data-steam-date="${pid}" value="${steam.releaseAt ? new Date(steam.releaseAt).toISOString().slice(0, 10) : ''}"></label>` : '';
  const noticed = project.publisherNoticed ? `<div class="hub-notice">${icon('sparkle')}<span><b>Издатель заметил проект</b><small>Интерес в ленте высокий — подай заявку, её посмотрят первой</small></span></div>` : '';
  const apply = project.applicationId
    ? `<div class="hub-notice done">${icon('check')}<span><b>Заявка у издателя</b><small>Ответ придёт в чат от dotop${hasPlusNow() ? ' · с Плюсом смотрят первой' : ''}</small></span></div>`
    : `<button class="btn btn-grad btn-sm hub-apply" data-action="application" data-id="${pid}">${icon('send')} Подать заявку издателю</button>${hasPlusNow() ? '<p class="hub-hint">С Плюсом заявку смотрят первой и бесплатно проверяют документы.</p>' : `<p class="hub-hint">С <button class="text-link inline" data-action="plus">Плюсом</button> заявку смотрят первой и бесплатно проверяют документы.</p>`}`;
  const head = `<div class="ready-head"><span class="ready-ring" style="--p:${readiness.percent}"><b>${readiness.percent}%</b></span><span><b>Готовность к Steam</b><small>${readiness.done} из ${readiness.total} · чек-лист, лента${project.repo ? ', репозиторий' : ''}</small></span></div>`;
  const tools = `<div class="ready-group"><div class="hub-actions">${repoButton}<button class="btn btn-ghost btn-sm" data-action="hub-steam-texts" data-id="${pid}">${icon('wand')} ${texts ? 'Тексты заново' : 'Тексты для Steam'}</button></div>${repoNote}${project.workspaceId ? '' : '<p class="hub-hint small">Свяжи пост с папкой во вкладке «Код и ИИ» — и репозиторий проверится сам.</p>'}${textBlock}</div>`;
  // Already out: the checklist and the application are for the way to a release, so only the texts stay.
  if (steam.status === 'released') return `${steamStagesHtml(project)}<div class="hub-notice done">${icon('rocket')}<span><b>Игра уже вышла в Steam</b><small>Чек-лист подготовки и заявка издателю нужны до релиза. Здесь остаются тексты для страницы и обновлений.</small></span></div>${tools}`;
  return `${noticed}${steamStagesHtml(project)}${date}${head}${group('manual', 'Чек-лист')}${group('feed', 'Что показывает лента')}${group('repo', 'Репозиторий')}${tools}${apply}`;
}

function projectHubHtml(project) {
  if (!online || !me || !isMine(project.handle)) return '';
  const fresh = playerFeedback(project).filter(comment => !comment.resolved && !comment.tasked).length;
  const newReports = testReports(project).filter(comment => comment.test?.current && !comment.accepted && !comment.tasked && !comment.resolved).length;
  const game = project.category === 'games';
  const tabs = [['feed', 'flame', 'Лента'], ['reviews', 'star', 'Отзывы', fresh], ['testers', 'users', 'Тестеры', newReports], ['code', 'code', 'Код и ИИ'], ...(game ? [['steam', 'gamepad', 'Steam']] : [])];
  const tab = tabs.some(([key]) => key === hubTab) ? hubTab : 'feed';
  const body = tab === 'code' ? hubCodeHtml(project) : tab === 'steam' ? hubSteamHtml(project) : tab === 'reviews' ? hubFeedbackHtml(project) : tab === 'testers' ? hubTestersHtml(project) : hubFeedHtml(project);
  return `<section class="hub" data-hub="${escapeHtml(project.id)}" aria-label="Пульт автора"><div class="hub-name">${icon('gear')}<b>Пульт автора</b><small>видишь только ты</small></div><div class="hub-tabs" role="tablist" aria-label="Пульт автора">${tabs.map(([key, iconName, label, count]) => `<button role="tab" aria-selected="${tab === key}" class="${tab === key ? 'on' : ''}" data-action="hub-tab" data-id="${escapeHtml(project.id)}" data-tab="${key}" aria-label="${label}${count ? `, новых: ${count}` : ''}" title="${label}">${icon(iconName)}<span>${label}</span>${count ? `<i class="tab-count">${count > 99 ? '99+' : count}</i>` : ''}</button>`).join('')}</div><div class="hub-body">${reviewNoticeHtml(project)}${demoDraftHtml(project)}${body}</div></section>`;
}

// Why the post is not in the feed now: the same game posted earlier by someone else (an admin looks), taken
// down after the check, or hidden by reports. Only its author sees this.
function reviewNoticeHtml(project) {
  const chat = '<a class="text-link inline" href="#/inbox/dotop">напиши в чат dotop</a>';
  if (project.review?.state === 'removed') return `<div class="hub-notice warn">${icon('ban')}<span><b>Пост снят после проверки</b><small>Его видишь только ты. Если это ошибка — ${chat}.</small></span></div>`;
  if (project.review?.reason === 'duplicate') return `<div class="hub-notice warn">${icon('eye')}<span><b>Пост на проверке</b><small>${project.review.other ? `Эту игру в Steam раньше опубликовал @${escapeHtml(project.review.other)}.` : 'Эту игру в Steam раньше опубликовал другой автор.'} Пока проверяем, пост видишь только ты. Если игра твоя — ${chat}.</small></span></div>`;
  if (project.flagged) return `<div class="hub-notice warn">${icon('eye')}<span><b>Пост скрыт после жалоб</b><small>Его проверит команда dotop и вернёт в ленту, если всё в порядке. Вопросы — ${chat}.</small></span></div>`;
  return '';
}

// A web build the agent finished: one tap puts it into the post.
function demoDraftHtml(project) {
  const draft = project.demoDraft;
  if (!draft?.url) return '';
  let host = draft.url;
  try { host = new URL(draft.url).hostname; } catch {}
  return `<div class="hub-notice demo-draft">${icon('play')}<span><b>Веб-версия готова</b><small>${escapeHtml(host)}</small></span><button class="btn btn-grad btn-sm" data-action="demo-apply" data-id="${escapeHtml(project.id)}" data-url="${escapeHtml(draft.url)}">В пост</button><button class="icon-btn" data-action="demo-dismiss" data-id="${escapeHtml(project.id)}" aria-label="Скрыть">${icon('close')}</button></div>`;
}

let feedbackFilter = 'all';
let feedbackOpenOnly = true;
let helpersAll = false;
const kindOrder = feedbackKinds.map(([key]) => key);

// Comments and demo reviews from players, without the author's own replies.
function playerFeedback(project) {
  return projectComments(project).filter(comment => comment.id && !comment.mine && !comment.byAuthor && !hiddenLocally.has(`c:${comment.id}`));
}

// Who helped this project: the same points as the help level, counted for this post only.
function projectHelpers(project) {
  const people = new Map();
  for (const comment of playerFeedback(project)) {
    const key = comment.handle || comment.name;
    const entry = people.get(key) || { handle: comment.handle, name: comment.name, initials: comment.initials, color: comment.color, avatar: comment.avatar, points: 0, comments: 0, helped: 0, kinds: {}, reviewed: false };
    const { points, helpful } = commentHelp(comment);
    entry.points += points;
    entry.comments += 1;
    if (comment.review && !entry.reviewed) { entry.reviewed = true; entry.points += helpPoints.review; }
    if (helpful) { entry.helped += 1; entry.kinds[comment.kind] = (entry.kinds[comment.kind] || 0) + 1; }
    people.set(key, entry);
  }
  return [...people.values()].sort((a, b) => b.points - a.points || b.comments - a.comments);
}

function openFeedbackOf(project, kind) {
  const open = playerFeedback(project).filter(comment => !comment.resolved && !comment.tasked);
  // By the AI's tags: what a developer can act on (no noise, no bare praise), important first, up to 40.
  if (kind.startsWith('ai:')) return aiShown(open, kind).filter(comment => comment.ai && !comment.ai.noise && comment.ai.tags.some(tag => workTags.includes(tag))).sort(byPriority).slice(0, 40);
  return open.filter(comment => comment.kind === kind);
}

/* The AI's reading of the comments: a card to run it with a chosen model, then filters by its tags. */

const aiTagInfo = Object.fromEntries(feedbackTags.map(([key, many, one, iconName, color]) => [key, { many, one, icon: iconName, color }]));
const aiNoiseNames = Object.fromEntries(feedbackNoise);
const aiPriorityNames = Object.fromEntries(feedbackPriorities);
const priorityRank = { high: 0, medium: 1, low: 2 };
const byPriority = (left, right) => (priorityRank[left.ai?.priority] ?? 3) - (priorityRank[right.ai?.priority] ?? 3) || (right.likes || 0) - (left.likes || 0) || (right.createdAt || 0) - (left.createdAt || 0);
const TRIAGE_PICK_KEY = 'dotop-triage-model';
let triageInfo = {};
let feedbackSort = 'priority';
let triagePick = (() => { try { return JSON.parse(storage.getItem(TRIAGE_PICK_KEY) || 'null'); } catch { return null; } })();

// Comments of an AI filter: one tag, the noise, or the ones the AI has not read yet. «Все» is everything but noise.
function aiShown(list, filter) {
  const key = filter.slice(3);
  if (key === 'noise') return list.filter(comment => comment.ai?.noise);
  if (key === 'new') return list.filter(comment => !comment.ai && comment.text);
  if (key === 'all') return list.filter(comment => !comment.ai?.noise);
  return list.filter(comment => comment.ai?.tags?.includes(key));
}

async function loadTriage(id, quiet = false) {
  const info = triageInfo[id] ||= {};
  if (info.loading) return;
  info.loading = true;
  try {
    Object.assign(info, await apiCall('GET', `/api/projects/${encodeURIComponent(id)}/triage`), { loaded: true, error: '' });
  } catch (error) {
    Object.assign(info, { loaded: true, error: error.message });
  }
  info.loading = false;
  if (!quiet) rerenderHub(id);
}

// The model to sort with: the one picked before if it still works, else the cheapest that does.
function triageChoice(info) {
  const options = (info?.models || []).filter(option => option.ok);
  const saved = options.find(option => option.provider === triagePick?.provider);
  const option = saved || ['site', 'deepseek', 'gemini', 'claude', 'gpt', 'custom'].map(key => options.find(item => item.provider === key)).find(Boolean);
  if (!option) return null;
  const model = option.models.find(item => item.id === (saved ? triagePick.model : '')) || option.models[0];
  return { option, model };
}

// What sorting the comments that wait would cost with this model: about a token per three characters.
function triageEstimate(project, model, all) {
  if (!model || model.input === undefined) return '';
  const list = playerFeedback(project).filter(comment => comment.text && (all || !comment.ai));
  const chars = list.reduce((sum, comment) => sum + Math.min(600, comment.text.length) + 40, 0);
  const batches = Math.max(1, Math.ceil(list.length / 40));
  const usd = ((chars / 3 + batches * 900) * model.input + list.length * 50 * model.output) / 1e6;
  return usd < 0.01 ? 'меньше цента' : `≈ $${usd < 1 ? usd.toFixed(2) : usd.toFixed(1)}`;
}

function triageCardHtml(project) {
  const pid = escapeHtml(project.id);
  const info = triageInfo[project.id];
  if (!info?.loaded) { if (online) loadTriage(project.id); return `<div class="fb-ai"><div class="fb-ai-head">${icon('sparkle')}<span><b>Разбор с ИИ</b><small>Загружаем…</small></span></div></div>`; }
  if (info.error && !info.models) return `<div class="fb-ai"><div class="fb-ai-head">${icon('sparkle')}<span><b>Разбор с ИИ</b><small class="bad">${escapeHtml(info.error)}</small></span></div></div>`;
  const job = info.job;
  if (job?.status === 'running') {
    const share = Math.round(job.done / Math.max(1, job.total) * 100);
    return `<div class="fb-ai running"><div class="fb-ai-head">${icon('sparkle')}<span><b>Разбираем ${job.done} из ${job.total}…</b><small>${escapeHtml(job.model || '')} · можно закрыть — разбор идёт на сервере</small></span></div><i class="fb-ai-bar"><i style="width:${share}%"></i></i></div>`;
  }
  const last = info.last;
  const choice = triageChoice(info);
  const pending = info.pending || 0;
  const status = job?.status === 'failed' ? `<small class="bad">${escapeHtml(job.error || 'Разбор остановился')}</small>`
    : last ? `<small>Разобрано ${last.total} · ${escapeHtml(last.model || '')} · ${escapeHtml(timeAgo(last.at) || '')}${last.usd ? ` · $${last.usd < 0.01 ? last.usd.toFixed(4) : last.usd.toFixed(2)}` : ''}${pending ? ` · <b>новых ${pending}</b>` : ''}</small>`
    : '<small>ИИ расставит теги — баги, рекомендации, улучшения — и уберёт мемы и просто реакции.</small>';
  if (!info.total) return `<div class="fb-ai"><div class="fb-ai-head">${icon('sparkle')}<span><b>Разбор с ИИ</b><small>Когда появятся комментарии игроков с текстом, ИИ разложит их по тегам.</small></span></div></div>`;
  const all = !pending;
  const model = choice ? `<button class="fb-ai-model" data-action="triage-models" data-id="${pid}">${icon(choice.option.free ? 'gift' : choice.option.own ? 'key' : 'cloud')}<span><b>${escapeHtml(choice.model?.name || choice.option.name)}</b><small>${escapeHtml(choice.option.free ? 'бесплатно' : `${choice.option.own ? 'свой ключ' : 'облако dotop'}${triageEstimate(project, choice.model, all) ? ` · ${triageEstimate(project, choice.model, all)}` : ''}`)}</small></span>${icon('chevronDown')}</button>`
    : `<button class="fb-ai-model none" data-action="triage-models" data-id="${pid}">${icon('key')}<span><b>Нет доступной модели</b><small>Плюс, баланс облака или свой ключ</small></span>${icon('chevronDown')}</button>`;
  const run = choice ? `<button class="btn btn-primary btn-sm" data-action="triage-run" data-id="${pid}" ${all ? 'data-all="1"' : ''}>${icon('sparkle')} ${all ? (last ? 'Разобрать заново' : `Разобрать ${info.total}`) : `Разобрать ${pending}`}</button>` : '';
  const again = choice && last && pending ? `<button class="text-link inline" data-action="triage-run" data-id="${pid}" data-all="1">заново все ${info.total}</button>` : '';
  return `<div class="fb-ai ${last ? 'done' : ''}"><div class="fb-ai-head">${icon('sparkle')}<span><b>Разбор с ИИ</b>${status}</span></div><div class="fb-ai-row">${model}${run}</div>${again}</div>`;
}

// The models to sort with, as the person can use them now; the ones that cannot run say why.
function openTriageModels(id) {
  const info = triageInfo[id];
  if (!info?.models) return;
  const current = triageChoice(info);
  const rows = info.models.map(option => {
    const title = option.free ? option.name : option.own ? `${option.name} · ${option.host || 'свой ключ'}` : option.provider === 'custom' ? option.name : `${option.name} · облако dotop`;
    const models = option.ok ? `<div class="tm-models">${option.models.map(model => {
      const on = current && current.option.provider === option.provider && current.model?.id === model.id;
      const price = model.input !== undefined ? `$${model.input} / $${model.output}` : option.free ? 'бесплатно' : '';
      return `<button class="tm-model ${on ? 'on' : ''}" data-action="triage-pick" data-id="${escapeHtml(id)}" data-provider="${escapeHtml(option.provider)}" data-model="${escapeHtml(model.id)}" aria-pressed="${on}"><b>${escapeHtml(model.name || model.id || option.name)}</b><small>${escapeHtml([model.note, price].filter(Boolean).join(' · '))}</small></button>`;
    }).join('')}</div>` : `<small class="tm-why">${escapeHtml(option.why || 'Сейчас недоступно')}</small>`;
    return `<div class="tm-row ${option.ok ? '' : 'off'}"><b class="tm-title">${icon(option.free ? 'gift' : option.own || option.provider === 'custom' ? 'key' : 'cloud')}${escapeHtml(title)}</b>${models}</div>`;
  }).join('');
  openLayer(`<div class="crop triage-models"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">Чем разбирать отзывы</b><span></span></div><p class="hub-hint">Цена — за миллион токенов: вход / ответ. Облако dotop — из Плюса и баланса, свой ключ — у провайдера.</p>${rows}<a class="text-link inline tm-keys" href="#/ai/connect/pc" data-action="triage-keys">${icon('key')} Добавить свой ключ DeepSeek, Gemini, Claude, GPT или своей модели</a></div>`, 'triage-models');
}

async function runTriage(id, all) {
  const info = triageInfo[id];
  const choice = triageChoice(info);
  if (!choice) { openTriageModels(id); return; }
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/triage`, { provider: choice.option.provider, model: choice.model?.id || '', all });
    info.job = result.job;
    feedbackFilter = 'ai:all';
    rerenderHub(id);
  } catch (error) {
    toast(error.message);
    loadTriage(id);
  }
}

// The server tells how a run goes; when it ends, the post comes again with the AI's tags on its comments.
async function onTriageEvent(data) {
  if (!data?.projectId) return;
  const info = triageInfo[data.projectId] ||= { loaded: false };
  info.job = { ...(info.job || {}), ...data };
  if (data.status === 'running') { rerenderHub(data.projectId); return; }
  await reloadAll({ rerender: false });
  await loadTriage(data.projectId, true);
  rerenderHub(data.projectId);
  if (data.status === 'done') toast(data.missed ? `Разобрано, кроме ${data.missed} — их можно разобрать ещё раз` : 'Отзывы разобраны — смотри теги и фильтры');
}

function aiTagsHtml(comment) {
  const ai = comment.ai;
  if (!ai) return '';
  if (ai.noise) return `<span class="ai-tag noise">${icon('ban')}${escapeHtml(aiNoiseNames[ai.noise] || 'Шум')}</span>`;
  return `${ai.priority === 'high' ? `<span class="ai-prio high">${escapeHtml(aiPriorityNames.high)}</span>` : ''}${ai.tags.map(tag => `<span class="ai-tag" style="--tag:${aiTagInfo[tag]?.color || '#9aa'}">${icon(aiTagInfo[tag]?.icon || 'tag')}${escapeHtml(aiTagInfo[tag]?.one || tag)}</span>`).join('')}${ai.priority === 'low' ? `<span class="ai-prio low">${escapeHtml(aiPriorityNames.low)}</span>` : ''}`;
}

// The gist adds nothing when it only repeats a short comment word for word.
const sameWords = (left, right) => { const norm = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return norm(left) === norm(right); };

function hubFeedbackHtml(project) {
  const pid = escapeHtml(project.id);
  const all = playerFeedback(project);
  if (!all.length) return `<p class="hub-hint">${project.demo ? 'Отзывов пока нет. Игроки оценят демо прямо из ленты — звёзды, отметки и пара слов появятся здесь.' : 'Отзывов пока нет. Добавь веб-демо — в него сыграют прямо с телефона и оставят отзыв. Собрать его может ИИ во вкладке «Код и ИИ».'}</p>`;
  const pool = feedbackOpenOnly ? all.filter(comment => !comment.resolved) : all;
  const count = key => pool.filter(comment => comment.kind === key).length;
  const aiMode = all.some(comment => comment.ai);
  if (aiMode && !feedbackFilter.startsWith('ai:')) feedbackFilter = 'ai:all';
  if (!aiMode && feedbackFilter.startsWith('ai:')) feedbackFilter = 'all';
  const shown = aiMode
    ? aiShown(pool, feedbackFilter).sort(feedbackSort === 'priority' && feedbackFilter !== 'ai:new' ? byPriority : (a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    : pool.filter(comment => feedbackFilter === 'all' || comment.kind === feedbackFilter)
      .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || (b.createdAt || 0) - (a.createdAt || 0));
  const rating = project.demoRating;
  const latest = new Map();
  for (const comment of all.filter(item => item.review).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) latest.set(comment.handle || comment.id, comment.review);
  const spread = [5, 4, 3, 2, 1].map(step => [step, [...latest.values()].filter(review => review.stars === step).length]);
  const tagCounts = new Map();
  for (const review of latest.values()) for (const tag of review.tags || []) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  const topTags = [...tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const summary = rating?.count ? `<div class="fb-rating"><span class="fb-score"><b>${demoRatingText(project)}</b>${starsHtml(Math.round(rating.average))}<small>${rating.count} ${plural(rating.count, 'оценка', 'оценки', 'оценок')} демо</small></span><span class="fb-spread">${spread.map(([step, value]) => `<span><small>${step}</small><i><i style="width:${Math.round(value / Math.max(1, latest.size) * 100)}%"></i></i></span>`).join('')}</span></div>${topTags.length ? `<p class="fb-tags">Чаще отмечают: ${topTags.map(([tag, value]) => `<i class="${reviewTags.good.some(([key]) => key === tag) ? 'good' : 'bad'}">${escapeHtml(reviewTagNames[tag] || tag)} · ${value}</i>`).join('')}</p>` : ''}` : '';
  const helpers = projectHelpers(project);
  const helperRows = (helpersAll ? helpers : helpers.slice(0, 5)).map(person => {
    const global = person.handle ? userByHandle(person.handle)?.help : null;
    const kinds = Object.entries(person.kinds).sort((a, b) => b[1] - a[1]).map(([kind, value]) => `${(kindLabels[kind] || 'Другое').toLowerCase()}${value > 1 ? ` ×${value}` : ''}`).join(', ');
    const note = kinds ? `помог: ${kinds}` : `${person.comments} ${plural(person.comments, 'комментарий', 'комментария', 'комментариев')}${person.reviewed ? ', оценил демо' : ''}`;
    return `<button class="helper-row" ${person.handle ? `data-action="profile" data-handle="${escapeHtml(person.handle)}"` : 'disabled'}>${avatar(person)}<span><b>${escapeHtml(person.name)}${global?.level >= 2 ? `<i class="help-title">${escapeHtml(global.title)}</i>` : ''}</b><small>${escapeHtml(note)}</small></span><em>+${person.points}</em></button>`;
  }).join('');
  const helpersBlock = `<div class="hub-group"><h4>Кто помог</h4><div class="helpers">${helperRows}</div>${helpers.length > 5 ? `<button class="text-link inline" data-action="fb-helpers" data-id="${pid}">${helpersAll ? 'Свернуть' : `Все ${helpers.length}`}</button>` : ''}</div>`;
  const aiChip = (key, label, value, extra = '') => `<button role="radio" aria-checked="${feedbackFilter === key}" class="${feedbackFilter === key ? 'on' : ''} ${extra}" data-action="fb-filter" data-id="${pid}" data-kind="${key}">${label} <b>${value}</b></button>`;
  const aiFilters = aiMode ? `<div class="fb-kinds ai" role="radiogroup" aria-label="Теги ИИ">${aiChip('ai:all', 'Все', aiShown(pool, 'ai:all').length)}${feedbackTags.map(([key, many, , , color]) => [key, many, color, aiShown(pool, `ai:${key}`).length]).filter(([key, , , value]) => value || feedbackFilter === `ai:${key}`).map(([key, many, color, value]) => aiChip(`ai:${key}`, `<i class="dot" style="--tag:${color}"></i>${many}`, value)).join('')}${aiShown(pool, 'ai:new').length ? aiChip('ai:new', 'Не разобраны', aiShown(pool, 'ai:new').length, 'new') : ''}${aiShown(pool, 'ai:noise').length ? aiChip('ai:noise', 'Шум', aiShown(pool, 'ai:noise').length, 'noise') : ''}</div><div class="fb-tools"><div class="seg fb-sort" role="radiogroup" aria-label="Порядок"><button role="radio" class="${feedbackSort === 'priority' ? 'on' : ''}" aria-checked="${feedbackSort === 'priority'}" data-action="fb-sort" data-id="${pid}" data-sort="priority">Сначала важные</button><button role="radio" class="${feedbackSort === 'new' ? 'on' : ''}" aria-checked="${feedbackSort === 'new'}" data-action="fb-sort" data-id="${pid}" data-sort="new">Сначала новые</button></div><button class="fb-open ${feedbackOpenOnly ? 'on' : ''}" data-action="fb-open" data-id="${pid}" aria-pressed="${feedbackOpenOnly}"><i class="toggle" aria-hidden="true"></i>Только неучтённые</button></div>` : '';
  const filters = aiMode ? aiFilters : `<div class="fb-kinds" role="radiogroup" aria-label="Что показать"><button role="radio" aria-checked="${feedbackFilter === 'all'}" class="${feedbackFilter === 'all' ? 'on' : ''}" data-action="fb-filter" data-id="${pid}" data-kind="all">Все <b>${pool.length}</b></button>${feedbackKinds.filter(([key]) => count(key) || feedbackFilter === key).map(([key, label]) => `<button role="radio" aria-checked="${feedbackFilter === key}" class="${feedbackFilter === key ? 'on' : ''} kind-${key}" data-action="fb-filter" data-id="${pid}" data-kind="${key}">${label} <b>${count(key)}</b></button>`).join('')}</div><button class="fb-open ${feedbackOpenOnly ? 'on' : ''}" data-action="fb-open" data-id="${pid}" aria-pressed="${feedbackOpenOnly}"><i class="toggle" aria-hidden="true"></i>Только неучтённые</button>`;
  const rows = shown.length ? shown.map(comment => {
    const text = comment.text || (comment.voice ? 'Голосовой комментарий' : comment.review ? 'Без текста' : '');
    const flag = comment.resolved ? `<span class="comment-flag ok">${icon('check')}Учтено</span>` : comment.tasked ? `<span class="comment-flag ai">${icon('sparkle')}У ИИ</span>` : comment.accepted ? `<span class="comment-flag ok">${icon('check')}Помог</span>` : '';
    const marks = aiMode ? (comment.ai ? '' : '<span class="ai-tag fresh">Не разобран</span>') : kindLabels[comment.kind] ? `<span class="kind-chip ${comment.label ? '' : 'auto'} ${escapeHtml(comment.kind)}">${kindLabels[comment.kind]}</span>` : '';
    return `<button class="fb-row ${comment.ai?.noise ? 'noise' : ''}" data-action="comment-menu" data-id="${escapeHtml(comment.id)}" data-project="${pid}"><span class="fb-main"><span class="fb-top"><b>${escapeHtml(comment.name)}</b>${comment.review ? starsHtml(comment.review.stars, 'small') : ''}${marks}${flag}<small>${escapeHtml(timeAgo(comment.createdAt) || '')}</small></span>${comment.ai && !comment.ai.noise ? `<span class="fb-ai-tags">${aiTagsHtml(comment)}</span>${comment.ai.summary && !sameWords(comment.ai.summary, comment.text) ? `<span class="fb-gist">${escapeHtml(comment.ai.summary)}</span>` : ''}` : comment.ai ? `<span class="fb-ai-tags">${aiTagsHtml(comment)}</span>` : ''}<span class="fb-text">${escapeHtml(text)}</span>${comment.review?.tags?.length ? `<span class="fb-marks">${comment.review.tags.map(tag => escapeHtml(reviewTagNames[tag] || tag)).join(' · ')}</span>` : ''}</span>${icon('more')}</button>`;
  }).join('') : '<p class="hub-hint">Здесь пусто — попробуй другой фильтр.</p>';
  const aiBatch = aiMode && !['ai:new', 'ai:noise'].includes(feedbackFilter);
  const batch = (aiBatch || feedbackFilter !== 'all') && project.workspaceId && !['ai:new', 'ai:noise'].includes(feedbackFilter) ? openFeedbackOf(project, feedbackFilter) : [];
  const batchButton = batch.length >= (aiBatch ? 1 : 2) ? `<button class="btn ${aiBatch ? 'btn-primary' : 'btn-ghost'} btn-block fb-batch" data-action="fb-task" data-id="${pid}" data-kind="${escapeHtml(feedbackFilter)}">${icon('sparkle')} ${aiBatch ? `В работу ИИ: ${batch.length} ${plural(batch.length, 'отзыв', 'отзыва', 'отзывов')}${feedbackFilter === 'ai:all' ? '' : ` · ${escapeHtml((aiTagInfo[feedbackFilter.slice(3)]?.many || '').toLowerCase())}`}` : `Отдать ИИ ${batch.length} ${plural(batch.length, 'открытый', 'открытых', 'открытых')} одной задачей`}</button>` : aiBatch && !project.workspaceId && batch.length === 0 && openFeedbackOf({ ...project, workspaceId: 'x' }, feedbackFilter).length ? '<p class="hub-hint">Чтобы отдать отзывы в работу ИИ, свяжи пост с папкой в ИИ-мире.</p>' : '';
  return `${summary}${triageCardHtml(project)}${helpersBlock}<div class="hub-group"><h4>Все отзывы</h4>${filters}<div class="fb-list">${rows}</div>${batchButton}</div><p class="hub-hint">${icon('more')} Удерживай комментарий или нажми на отзыв: пометить, отметить «Помогло», отдать ИИ.</p>`;
}

function openFeedbackTask(projectId, kind) {
  const project = projectById(projectId);
  const chosen = project ? openFeedbackOf(project, kind) : [];
  if (!chosen.length) return;
  const workspace = linkedWorkspaceFor(project);
  const dialog = openLayer(`<div class="crop comment-task"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">${chosen.length} ${plural(chosen.length, 'отзыв', 'отзыва', 'отзывов')} в задачу</b><span></span></div><p class="hub-hint">Уйдёт в папку «${escapeHtml(workspace?.name || 'проекта')}»${workspace?.device?.name ? ` на компьютере «${escapeHtml(workspace.device.name)}»` : ''}${workspace?.device?.online === false ? ' — он сейчас не в сети, задача подождёт' : ''}. Текст можно поправить.</p><textarea class="field" rows="10" maxlength="8000" aria-label="Текст задачи">${escapeHtml(taskFromFeedback(project, chosen))}</textarea><div class="seg" role="radiogroup"><button role="radio" aria-checked="false" data-mode="read">Только план</button><button role="radio" aria-checked="true" class="on" data-mode="edit">Исправить</button></div><button class="btn btn-grad btn-block task-send">${icon('send')} Отправить в ИИ-мир</button></div>`, 'comment-task');
  let mode = 'edit';
  dialog.querySelectorAll('.seg button').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    dialog.querySelectorAll('.seg button').forEach(item => { item.classList.toggle('on', item === button); item.setAttribute('aria-checked', String(item === button)); });
  }));
  dialog.querySelector('.task-send').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/feedback-task`, { ids: chosen.map(comment => comment.id), prompt: dialog.querySelector('textarea').value, mode });
      replaceProject(result.project);
      closeLayer();
      rerenderHub(projectId);
      toast('Задача ушла в ИИ-мир. Когда агент закончит, придёт уведомление');
    } catch (error) {
      button.disabled = false;
      toast(error.message);
    }
  });
}

async function hubDemoTask(id, button) {
  button.disabled = true;
  const result = await hubCall(id, 'demo-task', {});
  if (result?.task) toast('Агент собирает веб-версию. Когда ссылка будет готова, придёт уведомление');
  else button.disabled = false;
}

function rerenderHub(id) {
  const project = projectById(id);
  if (route().section === 'ai' && route().more === 'reviews') { renderKeepingInput(); return; }
  const hub = modal.querySelector?.(`.hub[data-hub="${id}"]`);
  if (project && hub) hub.outerHTML = projectHubHtml(project);
}

async function hubCall(id, path, body, done = '') {
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/${path}`, body);
    if (result.project) replaceProject(result.project);
    rerenderHub(id);
    if (done) toast(done);
    return result;
  } catch (error) {
    toast(error.message);
    return null;
  }
}

async function hubSteamTexts(id, button) {
  button.disabled = true;
  button.innerHTML = `${icon('refresh')} Пишем тексты…`;
  try {
    steamTexts.set(id, await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/steam-texts`));
  } catch (error) {
    toast(error.message);
  }
  rerenderHub(id);
}

async function hubDigestTask(id) {
  const result = await hubCall(id, 'digest-task', { mode: 'read' });
  if (result?.task) toast('Отзывы ушли в ИИ-мир: агент составит план правок');
}

/* Playtests: the author hands players a task, a build, a prompt and maybe the project folder; reports come
   back step by step and go on like any feedback — accept, give to the AI, ship in an update */

function testReports(project) {
  return projectComments(project).filter(comment => comment.test);
}

const playtestReward = test => sparkRules.fixed.amount + (Number(test?.bounty) || 0);

function plusCompareHtml() {
  return `<table class="plus-compare"><thead><tr><th></th><th>Без Плюса</th><th>${icon('crown')} Плюс</th></tr></thead><tbody>${plusCompare.map(([label, free, plus]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(free)}</td><td>${escapeHtml(plus)}</td></tr>`).join('')}</tbody></table>`;
}

function playtestFactsHtml(test) {
  return [test.platform, test.version ? `версия ${test.version}` : '', `${test.taken} из ${test.slots} ${plural(test.slots, 'места', 'мест', 'мест')}`, test.reports ? `${test.reports} ${plural(test.reports, 'отчёт', 'отчёта', 'отчётов')}` : ''].filter(Boolean).map(escapeHtml).join(' · ');
}

// On the post, for players: what to test, the reward and one button.
function playtestCardHtml(project) {
  const test = project.playtest;
  if (!online || !test?.open || isMine(project.handle)) return '';
  const pid = escapeHtml(project.id);
  const left = Math.max(0, test.slots - test.taken);
  const state = test.reported ? 'отчёт отправлен' : test.joined ? 'ты тестер' : left ? 'нужны тестеры' : 'места закончились';
  const button = test.joined
    ? `<button class="btn btn-grad btn-block" data-action="playtest-open" data-id="${pid}">${icon(test.reported ? 'refresh' : 'check')} ${test.reported ? 'Изменить отчёт' : 'Открыть задание и отчитаться'}</button>`
    : left ? `<button class="btn btn-grad btn-block" data-action="playtest-join" data-id="${pid}">${icon('users')} Стать тестером</button>` : '';
  const steps = test.steps.slice(0, 4).map(step => `<li>${escapeHtml(step)}</li>`).join('') + (test.steps.length > 4 ? `<li class="more">и ещё ${test.steps.length - 4}</li>` : '');
  return `<section class="playtest-card"><div class="pt-head"><span class="pt-mark">${icon('check')}</span><span><small>Тест-задание · ${state}</small><b>${escapeHtml(test.title)}</b></span><em class="pt-reward" title="За отчёт, который выйдет в обновлении">${icon('sparkle')}+${playtestReward(test)}</em></div><ol class="pt-steps">${steps}</ol><p class="pt-meta">${playtestFactsHtml(test)}</p>${button}<p class="pt-note">Автор получит отчёт по шагам${test.access !== 'none' ? ' и откроет тебе папку проекта в ИИ-мире' : ''}. ${test.bounty ? `Примет — +${test.bounty} искр от автора, выйдет в обновлении — ещё +${sparkRules.fixed.amount} от dotop.` : `Выйдет в обновлении — +${sparkRules.fixed.amount} искр от dotop.`}</p></section>`;
}

function playtestChipHtml(project) {
  const test = project.playtest;
  if (!test?.open || isMine(project.handle) || (test.taken >= test.slots && !test.joined)) return '';
  return `<button class="test-chip" data-action="open-project" data-id="${escapeHtml(project.id)}">${icon('users')}<span>${test.joined ? 'Ты тестер' : 'Ищут тестеров'}</span><b>${icon('sparkle')}+${playtestReward(test)}</b></button>`;
}

async function joinPlaytest(projectId, button) {
  if (needLogin('Чтобы стать тестером, войди в аккаунт')) return;
  if (button) button.disabled = true;
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/playtest/join`);
    replaceProject(result.project);
    rerenderOpenProject(projectId);
    if (result.project.playtest?.workspaceId) refreshWorkspaces().catch(() => {});
    openPlaytest(projectId);
    haptic('success');
    toast('Ты в тестерах — вот задание');
  } catch (error) {
    if (button) button.disabled = false;
    toast(error.message);
  }
}

// The tester's sheet: the build and everything around it, then the report step by step.
function openPlaytest(projectId) {
  const project = projectById(projectId);
  const test = project?.playtest;
  if (!test?.joined) return;
  const previous = testReports(project).find(comment => comment.mine && comment.test?.current);
  const results = previous?.test?.results || test.steps.map(step => ({ step, ok: null, note: '' }));
  const build = test.build || '';
  const isDemo = build && build === project.demo;
  const open = build ? (isDemo ? `<button class="btn btn-primary btn-block" data-action="play-demo" data-id="${escapeHtml(project.id)}">${icon('play')} Играть в браузере</button>` : externalLink(build, 'btn btn-primary btn-block', `${icon('download')} Открыть билд`)) : '<p class="pt-note">Автор не дал ссылку на билд — спроси в комментариях.</p>';
  const facts = [['monitor', test.platform], ['tag', test.version ? `Версия ${test.version}` : '']].filter(([, value]) => value).map(([mark, value]) => `<span>${icon(mark)}${escapeHtml(value)}</span>`).join('');
  const workspace = test.workspaceId ? (ai.workspaces || []).find(item => item.id === test.workspaceId) : null;
  const folder = test.workspaceId ? `<a class="pt-folder" href="#/ai/w/${encodeURIComponent(test.workspaceId)}" data-action="layer-close">${icon('folder')}<span><b>Папка проекта в ИИ-мире</b><small>${test.access === 'run' ? 'Можно смотреть и ставить задачи ИИ' : 'Можно смотреть задачи и файлы'}${workspace?.device ? ` · ${workspace.device.online ? 'компьютер в сети' : 'компьютер не в сети'}` : ''}</small></span>${icon('chevronRight')}</a>` : '';
  const prompt = test.prompt ? `<div class="pt-prompt"><b>${icon('sparkle')} Промпт для ИИ</b><pre>${escapeHtml(test.prompt)}</pre><div class="pt-prompt-actions"><button class="btn btn-ghost btn-sm" data-action="copy" data-copy="${escapeHtml(test.prompt)}">${icon('doc')} Скопировать</button>${test.workspaceId && test.access === 'run' ? `<button class="btn btn-ghost btn-sm" data-action="playtest-run" data-id="${escapeHtml(project.id)}">${icon('send')} Запустить в папке</button>` : ''}</div></div>` : '';
  const rows = results.map((item, index) => `<div class="pt-step" data-step="${index}"><span class="pt-step-text"><i>${index + 1}</i>${escapeHtml(item.step)}</span><div class="pt-verdict" role="radiogroup" aria-label="Шаг ${index + 1}"><button type="button" role="radio" class="ok ${item.ok === true ? 'on' : ''}" aria-checked="${item.ok === true}" data-ok="1">${icon('check')}Прошло</button><button type="button" role="radio" class="bad ${item.ok === false ? 'on' : ''}" aria-checked="${item.ok === false}" data-ok="0">${icon('close')}Не прошло</button></div><input class="field pt-step-note" maxlength="300" placeholder="${item.ok === false ? 'Что пошло не так?' : 'Заметка — необязательно'}" aria-label="Заметка к шагу ${index + 1}" value="${escapeHtml(item.note || '')}"></div>`).join('');
  const agent = navigator.userAgent || '';
  const guess = /iphone|ipad/i.test(agent) ? 'iPhone, Safari' : /android/i.test(agent) ? 'Android' : /mac/i.test(agent) ? 'Mac' : /win/i.test(agent) ? 'Windows' : '';
  const dialog = openLayer(`<div class="crop playtest-sheet"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">Тест-задание</b><span></span></div><div class="pt-scroll"><h3 class="pt-title">${escapeHtml(test.title)}</h3><p class="pt-sub">«${escapeHtml(project.title)}» · ${escapeHtml(project.author)}</p><section class="pt-env"><h4>Среда</h4>${open}${facts ? `<div class="pt-facts">${facts}</div>` : ''}${test.notes ? `<p class="pt-notes">${escapeHtml(test.notes)}</p>` : ''}${folder}${prompt}</section><section class="pt-report"><h4>Отчёт по шагам</h4>${rows}<textarea class="field pt-text" rows="3" maxlength="1200" placeholder="Общее впечатление, где застрял, что добавить" aria-label="Общий отзыв">${escapeHtml(previous?.test?.note || '')}</textarea><input class="field pt-platform" maxlength="60" placeholder="Где проверял: телефон, браузер, ПК" aria-label="Где проверял" value="${escapeHtml(previous?.test?.platform || guess)}"><div class="pt-shots"><label class="pt-shot-add">${icon('image')}<span>Скриншоты · до 4</span><input class="file-cover" type="file" accept="image/*" multiple data-pt-shots></label><div class="pt-shot-list"></div></div><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block pt-send">${icon('send')} ${previous ? 'Обновить отчёт' : 'Отправить отчёт'}</button>${previous ? '' : `<button class="text-link pt-leave" data-action="playtest-leave" data-id="${escapeHtml(project.id)}">Отказаться от задания</button>`}</section></div></div>`, 'playtest');
  const shots = (previous?.images || []).map(url => ({ preview: uploadUrl(url) || url, url }));
  const drawShots = () => { dialog.querySelector('.pt-shot-list').innerHTML = shots.map((shot, index) => `<span class="pt-shot ${shot.url ? '' : 'loading'}"><img src="${escapeHtml(shot.preview)}" alt=""><button type="button" class="icon-btn" data-shot="${index}" aria-label="Убрать">${icon('close')}</button></span>`).join(''); };
  drawShots();
  dialog.querySelectorAll('.pt-step').forEach(row => row.querySelectorAll('[data-ok]').forEach(button => button.addEventListener('click', () => {
    const on = !button.classList.contains('on');
    haptic(on && button.dataset.ok === '0' ? 'warn' : 'select');
    row.querySelectorAll('[data-ok]').forEach(item => { item.classList.toggle('on', on && item === button); item.setAttribute('aria-checked', String(on && item === button)); });
    const note = row.querySelector('.pt-step-note');
    note.placeholder = on && button.dataset.ok === '0' ? 'Что пошло не так?' : 'Заметка — необязательно';
    if (on && button.dataset.ok === '0') note.focus({ preventScroll: true });
  })));
  dialog.querySelector('[data-pt-shots]').addEventListener('change', async event => {
    const files = [...event.target.files].filter(file => file.type.startsWith('image/')).slice(0, Math.max(0, 4 - shots.length));
    event.target.value = '';
    for (const file of files) {
      const shot = { preview: URL.createObjectURL(file), url: '' };
      shots.push(shot);
      drawShots();
      try {
        shot.url = await uploadBlob(file.type === 'image/gif' ? file : await imageToBlob(file, 1800), 'image');
      } catch (error) {
        shots.splice(shots.indexOf(shot), 1);
        toast(error.message);
      }
      drawShots();
    }
  });
  dialog.querySelector('.pt-shot-list').addEventListener('click', event => {
    const index = event.target.closest?.('[data-shot]')?.dataset.shot;
    if (index !== undefined) { shots.splice(Number(index), 1); drawShots(); }
  });
  dialog.querySelector('.pt-send').addEventListener('click', async event => {
    const button = event.currentTarget;
    const report = [...dialog.querySelectorAll('.pt-step')].map(row => {
      const chosen = row.querySelector('[data-ok].on');
      return { ok: chosen ? chosen.dataset.ok === '1' : null, note: row.querySelector('.pt-step-note').value };
    });
    const error = dialog.querySelector('.form-error');
    if (!report.some(item => item.ok !== null)) { error.textContent = 'Отметь хотя бы один шаг: прошло или нет'; return; }
    if (shots.some(shot => !shot.url)) { error.textContent = 'Подожди, скриншоты ещё загружаются'; return; }
    button.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/playtest/report`, { results: report, text: dialog.querySelector('.pt-text').value, platform: dialog.querySelector('.pt-platform').value, images: shots.map(shot => shot.url) });
      replaceProject(result.project);
      closeLayer();
      rerenderOpenProject(projectId);
      toast(`Отчёт у автора. Выйдет в обновлении — получишь ${sparkRules.fixed.amount} искр`);
      haptic('success');
    } catch (failure) {
      button.disabled = false;
      error.textContent = failure.message;
    }
  });
}

// The author writes or edits the playtest: steps, build, platform, notes for the setup, a prompt, folder access.
function openPlaytestEditor(projectId) {
  const project = projectById(projectId);
  if (!project) return;
  const current = project.playtest?.open ? project.playtest : null;
  const draft = current || playtestDraft(project);
  const linked = Boolean(project.workspaceId);
  const access = linked ? draft.access || 'none' : 'none';
  const balance = sparksBalance();
  const maxSlots = playtestSlots[hasPlusNow() ? 'plus' : 'free'];
  const accessRows = linked
    ? `<div class="pt-access" role="radiogroup">${playtestAccess.map(([key, label, hint]) => `<label class="pt-access-item"><input type="radio" name="access" value="${key}" ${access === key ? 'checked' : ''}><span><b>${label}</b><small>${hint}</small></span></label>`).join('')}</div><p class="pt-note">Доступ получают только те, кто взял задание, и он пропадает, когда ты закрываешь набор.</p>`
    : '<p class="pt-note">Свяжи пост с папкой во вкладке «Код и ИИ» — тогда тестерам можно будет открыть папку проекта.</p>';
  const dialog = openLayer(`<div class="crop playtest-editor"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">${current ? 'Тест-задание' : 'Новое тест-задание'}</b><span></span></div><form class="form pt-form"><label class="pt-label">Что проверить<input class="field" name="title" maxlength="100" required value="${escapeHtml(draft.title)}" placeholder="Например: первые 5 минут на телефоне"></label><label class="pt-label">Шаги · по одному в строке, до ${PLAYTEST_STEPS}<textarea class="field" name="steps" rows="5" maxlength="2200" required>${escapeHtml(draft.steps.join('\n'))}</textarea></label><h4 class="pt-group">Среда</h4><label class="pt-label">Билд или демо<input class="field" name="build" maxlength="500" value="${escapeHtml(draft.build || project.demo || '')}" placeholder="Демо, itch.io, TestFlight, APK, Google Drive" inputmode="url" autocapitalize="none" spellcheck="false"></label><div class="pt-pair"><label class="pt-label">Платформа<input class="field" name="platform" maxlength="60" value="${escapeHtml(draft.platform || '')}" placeholder="Android, iOS, ПК"></label><label class="pt-label">Версия<input class="field" name="version" maxlength="24" value="${escapeHtml(draft.version || '')}" placeholder="0.4.1"></label></div><label class="pt-label">Как поставить и что знать<textarea class="field" name="notes" rows="3" maxlength="1000" placeholder="Тестовый аккаунт, как установить, известные баги">${escapeHtml(draft.notes || '')}</textarea></label><label class="pt-label">Промпт для ИИ · необязательно<textarea class="field" name="prompt" rows="3" maxlength="2000" placeholder="Тестер скопирует его своему ИИ или запустит в папке проекта: «Собери билд под мою систему и проверь, что игра стартует»">${escapeHtml(draft.prompt || '')}</textarea></label><h4 class="pt-group">Папка проекта в ИИ-мире</h4>${accessRows}<h4 class="pt-group">Награда</h4><div class="seg pt-bounty" role="radiogroup" aria-label="Искры от тебя за принятый отчёт">${playtestBounties.map(value => `<label><input type="radio" name="bounty" value="${value}" ${Number(draft.bounty || 0) === value ? 'checked' : ''} ${value > balance && value !== Number(draft.bounty || 0) ? 'disabled' : ''}><span>${value ? `+${value}` : 'Нет'}</span></label>`).join('')}</div><p class="pt-note">Сверх обычных ${sparkRules.accepted.amount} искр тестер получит выбранную награду от тебя за каждый принятый отчёт. Она спишется с твоих искр (сейчас ${balance}). Задания с наградой стоят выше в списке.</p><label class="pt-label pt-slots">Мест для тестеров<input class="field" name="slots" type="number" min="1" max="${maxSlots}" value="${Math.min(maxSlots, Number(draft.slots) || 10)}"></label>${hasPlusNow() ? '' : `<p class="pt-note">Без Плюса — до ${playtestSlots.free} тестеров, с <button type="button" class="text-link inline" data-action="plus">Плюсом</button> — до ${playtestSlots.plus}.</p>`}<p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('send')} ${current ? 'Сохранить задание' : 'Открыть набор тестеров'}</button></form></div>`, 'playtest');
  dialog.querySelector('.pt-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/playtest`, { title: data.get('title'), steps: data.get('steps'), build: data.get('build'), platform: data.get('platform'), version: data.get('version'), notes: data.get('notes'), prompt: data.get('prompt'), access: data.get('access') || 'none', slots: Number(data.get('slots')) || 10, bounty: Number(data.get('bounty')) || 0 });
      replaceProject(result.project);
      closeLayer();
      hubTab = 'testers';
      rerenderHub(projectId);
      toast(current ? 'Задание обновлено' : 'Набор открыт: пост помечен в ленте «Ищут тестеров»');
    } catch (error) {
      button.disabled = false;
      form.querySelector('.form-error').textContent = error.message;
    }
  });
}

function hubTestersHtml(project) {
  const pid = escapeHtml(project.id);
  const test = project.playtest?.open ? project.playtest : null;
  const reports = testReports(project);
  if (!test) {
    return `<p class="hub-hint">Дай игрокам задание: что проверить по шагам, ссылку на билд, промпт для ИИ и, если нужно, доступ к папке проекта в ИИ-мире. Отчёты придут сюда и в «Отзывы» — их можно принять, отдать ИИ и закрыть обновлением. Тестеры получают искры.</p><button class="btn btn-grad btn-block" data-action="playtest-edit" data-id="${pid}">${icon('plus')} Создать тест-задание</button>${reports.length ? `<p class="hub-hint">Отчётов по прошлым заданиям: ${reports.length}. Они во вкладке «Отзывы».</p>` : ''}`;
  }
  const rows = (test.testers || []).map(person => {
    const status = person.reportId
      ? `<span class="pt-tally"><i class="ok">${icon('check')}${person.passed || 0}</i><i class="bad">${icon('close')}${person.failed || 0}</i>${person.accepted ? `<i class="acc">${icon('sparkle')}</i>` : ''}</span>`
      : `<small class="pt-wait">ещё тестирует</small>`;
    const open = person.reportId ? `data-action="comment-menu" data-id="${escapeHtml(person.reportId)}" data-project="${pid}"` : `data-action="profile" data-handle="${escapeHtml(person.handle)}"`;
    return `<button class="helper-row" ${open}>${avatar(person)}<span><b>${escapeHtml(person.name)}</b><small>${person.reportId ? `отчёт ${escapeHtml(timeAgo(person.reportedAt) || '')}${person.accepted ? ' · принят' : ''}` : `взял ${escapeHtml(timeAgo(person.joinedAt) || 'только что')}`}</small></span>${status}</button>`;
  }).join('');
  const access = test.access !== 'none' ? ` · ${test.access === 'run' ? 'тестеры ставят задачи ИИ' : 'тестеры видят папку'}` : '';
  return `<div class="pt-hubhead"><span><b>${escapeHtml(test.title)}</b><small>${playtestFactsHtml(test)}${access}</small></span><button class="btn btn-ghost btn-sm" data-action="playtest-edit" data-id="${pid}">${icon('pen')} Изменить</button></div><div class="hub-group"><h4>Тестеры</h4>${rows ? `<div class="helpers">${rows}</div>` : '<p class="hub-hint">Пока никто не взял задание. Пост помечен в ленте «Ищут тестеров». Позови тех, кто уже комментирует: удерживай комментарий → «Позвать в тестеры».</p>'}</div>${rows ? `<p class="hub-hint">${icon('more')} Нажми на отчёт: «Помогло» даст тестеру ${sparkRules.accepted.amount} искр, «В задачу ИИ» отправит его агенту.</p>` : ''}<button class="btn btn-ghost btn-block" data-action="playtest-close" data-id="${pid}">${icon('close')} Закрыть набор</button>`;
}

async function playtestCall(projectId, path, body, done) {
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/${path}`, body);
    if (result.project) replaceProject(result.project);
    rerenderHub(projectId);
    rerenderOpenProject(projectId);
    if (done) toast(typeof done === 'function' ? done(result) : done);
    return result;
  } catch (error) {
    toast(error.message);
    return null;
  }
}

// Redraws the parts of the open post sheet that a playtest changes: its card and the comments.
function rerenderOpenProject(projectId) {
  if (!modal.open || dialogContext?.kind !== 'project' || dialogContext.id !== projectId) return;
  const project = projectById(projectId);
  const card = modal.querySelector?.('[data-playtest]');
  if (card && project) card.innerHTML = playtestCardHtml(project);
  rerenderComments(projectId);
}

// The prompt from the playtest goes into the task field of the project folder.
function runPlaytestPrompt(projectId) {
  const test = projectById(projectId)?.playtest;
  if (!test?.workspaceId || !test.prompt) return;
  ai.draft = test.prompt;
  closeLayer();
  if (modal.open) modal.close();
  location.hash = `#/ai/w/${encodeURIComponent(test.workspaceId)}`;
  toast('Промпт в поле задачи — проверь и отправь');
}

// Open playtests across the feed: where to earn sparks.
function openPlaytestsList() {
  // Tasks you took first, then the ones with Plus authors, then the biggest reward, then the freshest.
  const list = projects().filter(project => project.playtest?.open && !isMine(project.handle) && visibleInFeed(project))
    .sort((a, b) => Number(b.playtest.joined) - Number(a.playtest.joined) || Number(b.playtest.boosted) - Number(a.playtest.boosted) || playtestReward(b.playtest) - playtestReward(a.playtest) || (b.playtest.updatedAt || 0) - (a.playtest.updatedAt || 0));
  const rows = list.map(project => `<button class="set-row" data-action="open-project" data-id="${escapeHtml(project.id)}"><span class="row-mark">${icon(project.playtest.joined ? 'check' : 'users')}</span><span><b>${escapeHtml(project.playtest.title)}</b><small>«${escapeHtml(project.title)}» · ${playtestFactsHtml(project.playtest)}</small></span><em class="pt-reward">${icon('sparkle')}+${playtestReward(project.playtest)}</em></button>`).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Тест-задания</h2><p class="hub-hint">Авторы просят проверить игры и приложения по шагам. Отчёт, по которому выйдет обновление, приносит ${sparkRules.fixed.amount} искр, а принятый — ещё и награду автора, если он её назначил.</p>${rows ? `<div class="hub-list">${rows}</div>` : emptyState('users', 'Сейчас открытых заданий нет', '', 'Загляни позже или подпишись на авторов — новые задания придут в уведомлениях')}</div>`, { kind: 'playtests' });
}

/* Supporting a post: gifts in sparks that everyone sees, the author's goal, who supported, the author's
   own page for money and a door for investors. Sparks stay inside dotop; money goes to the author's
   page directly and never passes through the site. */

const giftById = id => postGifts.find(gift => gift.id === id) || null;

function linkHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// What is raised: «250 из 1 000 искр · 3 человека» and a thin bar — on the post's row and in the gift panel.
function supportProgress(funding) {
  const raised = Number(funding.raised) || 0;
  const goal = Number(funding.goal) || 0;
  const share = goal ? Math.min(100, Math.round(raised / goal * 100)) : 0;
  const sum = `${number.format(raised)}${goal ? ` из ${number.format(goal)}` : ''} ${plural(goal || raised, 'искра', 'искры', 'искр')}`;
  const people = funding.people ? ` · ${funding.people} ${plural(funding.people, 'человек', 'человека', 'человек')}` : '';
  const bar = goal ? `<span class="support-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}" aria-label="Собрано ${share}%"><i style="width:${share}%"></i></span>` : '';
  return { sum, people, bar };
}

// The block on a post is one row: the goal, who already helped and «Поддержать». The button opens the gift
// panel at once — the gifts, the note, money by the author's link and the goal all live there.
function supportSectionHtml(project) {
  if (!online) return '';
  const funding = project.funding || {};
  const mine = isMine(project.handle);
  const pid = escapeHtml(project.id);
  const anything = Number(funding.raised) || Number(funding.goal) || funding.link || funding.investors || funding.text || (funding.rewards || []).length;
  // The author sees the block only once there is something in it, or a quiet way to start.
  if (mine && !anything) {
    return postSectionHtml('Поддержка', `<button class="support-setup" data-action="funding-edit" data-id="${pid}"><span class="row-mark">${icon('coins')}</span><span><b>Включить поддержку проекта</b><small>Цель в искрах, ссылка для денег, инвесторы</small></span>${icon('chevronRight')}</button>`);
  }
  const { sum, people, bar } = supportProgress(funding);
  const rewards = (funding.rewards || []).length;
  const collected = Number(funding.raised) || Number(funding.goal) ? `<span class="support-sum">${sum}</span>` : '';
  const shown = `${collected}${collected ? people : people.replace(/^ · /, '')}${rewards ? `${collected || people ? ' · ' : ''}${rewards} ${plural(rewards, 'награда', 'награды', 'наград')}` : ''}`;
  const supporters = (funding.supporters || []).slice(0, 4);
  const faces = supporters.length ? `<button class="support-faces mini" data-action="supporters" data-id="${pid}" aria-label="Кто поддержал">${supporters.map((person, index) => `<span style="--i:${index}">${avatar(person, 'sm')}</span>`).join('')}</button>` : '';
  const action = mine
    ? `<button class="icon-btn support-edit" data-action="funding-edit" data-id="${pid}" aria-label="Настроить сбор">${icon('pen')}</button>`
    : `<button class="support-open" data-action="support-open" data-id="${pid}">${icon('sparkle')} Поддержать</button>`;
  return `<section class="post-section support-section"><div class="support-summary support-row" data-support="${pid}"><span class="support-mark">${icon('sparkle')}</span><span class="support-line"><b>Сбор на проект</b>${shown ? `<small>${shown}</small>` : ''}</span>${faces}${action}${bar}</div></section>`;
}

// The gift the panel opens with: the biggest one the balance covers, or the smallest.
function defaultGiftId() {
  const balance = sparksBalance();
  return [...postGifts].reverse().find(gift => gift.price <= balance && gift.price <= 50)?.id || postGifts[0].id;
}

function rerenderSupport(projectId) {
  const project = projectById(projectId);
  const block = modal.querySelector?.(`[data-support="${projectId}"]`)?.closest('.post-section');
  if (project && block) block.outerHTML = supportSectionHtml(project) || '<span hidden></span>';
}

// A gift: what it says, an optional note for the author, and the price from the balance. Besides the presets there
// is a sum of one's own, and the author's rewards: choosing one raises the sum to what it needs; a physical one
// asks where to send it (only the author sees that).
function openGift(projectId, giftId, options = {}) {
  if (needLogin('Чтобы дарить искры, войди в аккаунт')) return;
  const project = projectById(projectId);
  const funding = project?.funding || {};
  const rewards = funding.rewards || [];
  const reward = rewards.find(item => item.id === options.reward) || null;
  const custom = giftId === 'custom';
  const gift = custom ? { id: 'custom', icon: 'pen', label: 'Своя сумма', hint: 'Сколько хочешь — от 1 искры', price: Math.max(1, Math.min(GIFT_CUSTOM_MAX, Math.round(Number(options.amount) || 0) || Math.max(10, reward?.sparks || 0))) } : giftById(giftId);
  if (!project || !gift) return;
  if (reward && gift.price < reward.sparks) { openGift(projectId, 'custom', { ...options, amount: reward.sparks }); return; }
  const balance = sparksBalance();
  const enough = balance >= gift.price;
  const goal = funding.text ? `<div class="gift-goal"><b>${icon('flag')}${escapeHtml(funding.text)}</b></div>` : '';
  const host = funding.link ? linkHost(funding.link) : '';
  const extras = funding.link || (funding.supporters || []).length ? `<div class="gift-extras">${funding.link ? externalLink(funding.link, 'link-pill', `${icon('coins')}Деньгами${host ? ` · ${escapeHtml(host)}` : ''}`) : ''}${(funding.supporters || []).length ? `<button class="link-pill" data-action="supporters" data-id="${escapeHtml(project.id)}">${icon('users')}Кто поддержал</button>` : ''}</div>` : '';
  const hero = custom
    ? `<div class="gift-hero"><i class="gift-ico big g-custom">${icon('pen')}</i><h3>Своя сумма</h3><label class="gift-amount">${icon('sparkle')}<input type="number" min="1" max="${GIFT_CUSTOM_MAX}" step="1" inputmode="numeric" value="${gift.price}" aria-label="Сколько искр"></label></div>`
    : `<div class="gift-hero"><i class="gift-ico big g-${gift.id}">${icon(gift.icon)}</i><h3>${escapeHtml(gift.label)}</h3><p>${escapeHtml(gift.hint)}</p><span class="gift-price">${icon('sparkle')}${gift.price}</span></div>`;
  const picks = `<div class="gift-pick">${postGifts.map(item => `<button type="button" class="${item.id === gift.id ? 'on' : ''}" data-pick="${item.id}" aria-pressed="${item.id === gift.id}"><i class="gift-ico small g-${item.id}">${icon(item.icon)}</i><small>${item.price}</small></button>`).join('')}<button type="button" class="${custom ? 'on' : ''}" data-pick="custom" aria-pressed="${custom}"><i class="gift-ico small g-custom">${icon('pen')}</i><small>Своя</small></button></div>`;
  const rewardRows = rewards.length ? `<div class="gift-rewards"><p class="gift-rewards-h">${icon('gift')} Награды от автора</p>${rewards.map(item => {
    const left = item.limit ? Math.max(0, item.limit - (item.taken || 0)) : null;
    const out = left === 0;
    return `<button type="button" class="gift-reward ${item.id === reward?.id ? 'on' : ''}" data-reward="${escapeHtml(item.id)}" aria-pressed="${item.id === reward?.id}" ${out ? 'disabled' : ''}><span class="gr-top"><b>${escapeHtml(item.title)}</b><em>${icon('sparkle')}от ${number.format(item.sparks)}</em></span>${item.text ? `<small>${escapeHtml(item.text)}</small>` : ''}<span class="gr-meta">${icon(item.kind === 'physical' ? 'box' : 'download')}${item.kind === 'physical' ? 'Физическая' : 'Цифровая'}${left === null ? '' : out ? ' · разобрали' : ` · осталось ${left}`}</span></button>`;
  }).join('')}</div>` : '';
  const contact = reward?.kind === 'physical' ? '<textarea class="field gift-contact" rows="2" maxlength="400" placeholder="Куда отправить: имя, адрес, телефон — увидит только автор" aria-label="Куда отправить награду"></textarea>' : '';
  const sendText = price => `${icon('send')} Подарить за ${number.format(price)} ${plural(price, 'искру', 'искры', 'искр')}`;
  const canBuy = Boolean(remote?.config?.sparksBuy);
  const topupText = `${icon('plus')} Пополнить искры`;
  const noteText = price => (balance >= price ? `У тебя ${balance} ${plural(balance, 'искра', 'искры', 'искр')}, после подарка останется ${balance - price}.` : (canBuy ? `Нужно ${price}, у тебя ${balance}. Пополни искры — с баланса или картой — и подари.` : `Нужно ${price}, у тебя ${balance}.`));
  const short = price => price > balance && canBuy;
  const dialog = openLayer(`<div class="crop gift-sheet"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">Поддержать «${escapeHtml(project.title)}»</b><span></span></div>${goal}${hero}${picks}${rewardRows}${contact}<textarea class="field gift-note" rows="2" maxlength="140" placeholder="Пара слов автору — необязательно" aria-label="Пара слов автору"></textarea><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block gift-send" ${short(gift.price) ? 'data-topup="1"' : enough ? '' : 'disabled'}>${short(gift.price) ? topupText : sendText(gift.price)}</button><div class="gift-packs" hidden></div><p class="support-note">${noteText(gift.price)}</p>${extras}</div>`, 'gift');
  // The packs, the smallest one that covers the gift marked; buying one comes back to this gift.
  const showPacks = () => {
    const need = Math.max(1, currentPrice() - balance);
    const fit = sparkPacks.find(pack => pack.sparks >= need) || sparkPacks[sparkPacks.length - 1];
    const box = dialog.querySelector('.gift-packs');
    box.innerHTML = `<p class="gift-packs-h">${icon('sparkle')} Не хватает ${number.format(need)} ${plural(need, 'искры', 'искр', 'искр')}</p><div class="spark-packs">${sparkPacks.map(pack => `<button type="button" class="spark-pack ${pack === fit ? 'best' : ''}" data-action="sparks-buy" data-sparks="${pack.sparks}">${pack === fit ? '<i class="plan-best">Хватит</i>' : ''}<span class="spark-pack-n">${icon('sparkle')}<b>${pack.sparks}</b></span><small>${plural(pack.sparks, 'искра', 'искры', 'искр')}</small><strong>${usd(pack.price)}</strong></button>`).join('')}</div>`;
    box.hidden = false;
    giftResume = { projectId, giftId: gift.id, options: { reward: reward?.id, amount: currentPrice() } };
  };
  const note = () => dialog.querySelector('.gift-note').value;
  const keepNote = value => { const field = layer?.querySelector?.('.gift-sheet .gift-note'); if (field) field.value = value; };
  const amountField = dialog.querySelector('.gift-amount input');
  const currentPrice = () => (amountField ? Math.round(Number(amountField.value) || 0) : gift.price);
  amountField?.addEventListener('input', () => {
    const price = currentPrice();
    const button = dialog.querySelector('.gift-send');
    const tooLow = reward && price < reward.sparks;
    const topup = !tooLow && price >= 1 && price <= GIFT_CUSTOM_MAX && short(price);
    button.innerHTML = topup ? topupText : sendText(Math.max(0, price));
    if (topup) button.dataset.topup = '1';
    else delete button.dataset.topup;
    button.disabled = !topup && (price < 1 || price > GIFT_CUSTOM_MAX || price > balance || tooLow);
    if (!topup) dialog.querySelector('.gift-packs').hidden = true;
    dialog.querySelector('.support-note').textContent = tooLow ? `Для награды «${reward.title}» — от ${reward.sparks} искр` : noteText(Math.max(0, price));
  });
  dialog.querySelectorAll('[data-pick]').forEach(button => button.addEventListener('click', () => {
    const value = note();
    openGift(projectId, button.dataset.pick, { reward: reward?.id, amount: button.dataset.pick === 'custom' ? currentPrice() : 0 });
    keepNote(value);
  }));
  dialog.querySelectorAll('[data-reward]').forEach(button => button.addEventListener('click', () => {
    const value = note();
    const id = button.dataset.reward === reward?.id ? '' : button.dataset.reward;
    openGift(projectId, gift.id, { reward: id, amount: currentPrice() });
    keepNote(value);
  }));
  dialog.querySelector('.gift-send').addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.dataset.topup) { showPacks(); return; }
    button.disabled = true;
    try {
      const price = currentPrice();
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/gift`, { gift: gift.id, ...(custom ? { amount: price } : {}), text: note(), ...(reward ? { reward: reward.id, contact: dialog.querySelector('.gift-contact')?.value || '' } : {}) });
      replaceProject(result.project);
      if (remote?.account) Object.assign(remote.account, { sparks: result.sparks, sparkLog: result.sparkLog });
      closeLayer();
      rerenderSupport(projectId);
      haptic('success');
      toast(reward ? `Спасибо! Награда «${reward.title}» за тобой — автор напишет в чат` : `${custom ? `${price} ${plural(price, 'искра', 'искры', 'искр')}` : gift.label} у автора — спасибо за поддержку`);
    } catch (error) {
      button.disabled = false;
      dialog.querySelector('.form-error').textContent = error.message;
      if (/куда отправить/i.test(error.message)) showFix(dialog.querySelector('.gift-contact'), 'Куда отправить награду');
    }
  });
}

function openSupporters(projectId) {
  const project = projectById(projectId);
  const funding = project?.funding;
  if (!funding) return;
  const rewardList = (funding.rewards || []).length ? `<h3 class="sheet-sub">Награды</h3><div class="reward-list">${funding.rewards.map(item => `<div class="reward-line">${icon(item.kind === 'physical' ? 'box' : 'gift')}<span><b>${escapeHtml(item.title)}</b><small>от ${number.format(item.sparks)} ${plural(item.sparks, 'искры', 'искр', 'искр')} · взяли ${item.taken || 0}${item.limit ? ` из ${item.limit}` : ''}</small></span></div>`).join('')}</div>` : '';
  const rows = (funding.supporters || []).map((person, index) => `<button class="person-row support-person" data-action="profile" data-handle="${escapeHtml(person.handle)}"><i class="rank">${index + 1}</i>${avatar(person)}<span class="person-text"><b>${escapeHtml(person.name)}</b><small>@${escapeHtml(person.handle)}</small></span><em>${icon('sparkle')}${number.format(person.amount)}</em></button>`).join('');
  const recent = (funding.recent || []).map(item => {
    const gift = giftById(item.gift);
    return `<div class="gift-row-line"><i class="gift-ico small g-${escapeHtml(item.gift)}">${icon(gift?.icon || 'sparkle')}</i><span><b>${escapeHtml(item.name)}</b> · ${escapeHtml(gift?.label || 'Подарок')}${item.text ? `<em>«${escapeHtml(item.text)}»</em>` : ''}</span><small>${escapeHtml(timeAgo(item.at) || '')}</small></div>`;
  }).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Поддержали «${escapeHtml(project.title)}»</h2><p class="hub-hint">${number.format(funding.raised || 0)} ${plural(funding.raised || 0, 'искра', 'искры', 'искр')} от ${funding.people} ${plural(funding.people, 'человека', 'человек', 'человек')}${funding.goal ? ` · цель ${number.format(funding.goal)}` : ''}</p>${rows ? `<div class="support-list">${rows}</div>` : ''}${rewardList}${recent ? `<h3 class="set-title">Последние подарки</h3><div class="gift-recent">${recent}</div>` : ''}<button class="btn btn-ghost btn-block" data-action="open-project" data-id="${escapeHtml(project.id)}">${icon('chevronLeft')} К посту</button></div>`, { kind: 'supporters', id: projectId });
}

// The author's settings for the block: a goal, what it is for, a page for money, investors.
function openFunding(projectId) {
  const project = projectById(projectId);
  if (!project || !isMine(project.handle)) return;
  const funding = project.funding || {};
  const dialog = openLayer(`<div class="crop funding-editor"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">Поддержка проекта</b><span></span></div><form class="form fund-form"><label class="pt-label">Цель в искрах · 0 — без цели<input class="field" name="goal" type="number" min="0" max="1000000" step="50" inputmode="numeric" value="${Number(funding.goal) || 0}"></label><div class="fund-quick">${[500, 1000, 5000, 10000].map(value => `<button type="button" data-goal="${value}">${number.format(value)}</button>`).join('')}</div><label class="pt-label">На что собираешь<input class="field" name="text" maxlength="200" value="${escapeHtml(funding.text || '')}" placeholder="Например: звук и музыка для второй главы"></label><label class="pt-label">Твоя страница для денег<input class="field" name="link" maxlength="300" inputmode="url" autocapitalize="none" spellcheck="false" value="${escapeHtml(funding.link || '')}" placeholder="https://boosty.to/… · Patreon · PayPal · CloudTips"></label><p class="pt-note">Деньги идут тебе напрямую, мимо dotop. Ссылка — только https.</p><label class="toggle-row"><input type="checkbox" name="investors" ${funding.investors ? 'checked' : ''}><span>${icon('briefcase')}<b>Ищу инвестиции</b><small>Гости увидят кнопку «Связаться по инвестициям», письмо придёт в чат</small></span><i class="toggle" aria-hidden="true"></i></label><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('check')} Сохранить</button><p class="support-note">Подарки в искрах работают всегда: их видно на посте, и они приходят тебе на баланс.</p></form></div>`, 'funding');
  dialog.querySelectorAll('[data-goal]').forEach(button => button.addEventListener('click', () => { dialog.querySelector('[name="goal"]').value = button.dataset.goal; haptic('select'); }));
  const rewardsBox = document.createElement('section');
  rewardsBox.className = 'fund-rewards rw-editor';
  rewardsBox.innerHTML = `<div class="rw-head"><span class="rw-mark">${icon('gift')}</span><span><b>Награды за поддержку</b><small>Как на Kickstarter: что получит тот, кто подарит от стольких-то искр</small></span><em class="rw-count"></em></div><div class="fr-list rw-list">${(funding.rewards || []).map(rewardFieldsHtml).join('')}</div><div class="rw-empty"><p>Наград пока нет — с ними поддерживают охотнее.</p></div><div class="rw-ideas"><small>Быстро добавить</small><div>${rewardIdeas.map(([title, sparks, kind], index) => `<button type="button" class="rw-idea" data-idea="${index}">${icon(kind === 'physical' ? 'box' : 'gift')}${escapeHtml(title)}<em>${sparks}</em></button>`).join('')}</div></div><button type="button" class="rw-add fr-add">${icon('plus')} Своя награда</button><p class="rw-note">${icon('lock')} Для физической награды человек напишет, куда отправить, — это увидишь только ты, в чате.</p>`;
  dialog.querySelector('.fund-form .form-error')?.before?.(rewardsBox);
  const syncRewards = () => {
    const count = rewardsBox.querySelectorAll('.fund-reward').length;
    rewardsBox.classList.toggle('has-rewards', count > 0);
    rewardsBox.querySelector('.rw-count').textContent = count ? `${count} из 8` : '';
    rewardsBox.querySelector('.fr-add').disabled = count >= 8;
    rewardsBox.querySelectorAll('.rw-idea').forEach(button => { button.disabled = count >= 8; });
  };
  const addReward = (reward = {}) => {
    const list = rewardsBox.querySelector('.fr-list');
    if (list.children.length >= 8) { toast('Не больше 8 наград'); return; }
    list.insertAdjacentHTML('beforeend', rewardFieldsHtml(reward));
    syncRewards();
    const card = list.lastElementChild;
    card?.classList.add('rw-new');
    if (!reward.title) card?.querySelector('.rw-title')?.focus?.();
    haptic('tap');
  };
  rewardsBox.querySelector('.fr-add').addEventListener('click', () => addReward());
  rewardsBox.addEventListener('click', event => {
    const idea = event.target.closest?.('[data-idea]');
    if (idea) { const [title, sparks, kind] = rewardIdeas[Number(idea.dataset.idea)]; addReward({ title: translateText(title), sparks, kind }); return; }
    const remove = event.target.closest?.('[data-remove-reward]');
    if (remove) { remove.closest('.fund-reward').remove(); syncRewards(); haptic('tap'); }
  });
  rewardsBox.addEventListener('change', event => {
    const kind = event.target.closest?.('[data-kind]');
    if (!kind) return;
    const card = kind.closest('.fund-reward');
    card.classList.toggle('physical', kind.value === 'physical');
    card.querySelector('.rw-icon').innerHTML = icon(kind.value === 'physical' ? 'box' : 'gift');
  });
  syncRewards();
  dialog.querySelector('.fund-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const link = normalizeUrl(String(data.get('link') || ''));
    if (String(data.get('link') || '').trim() && !link.startsWith('https://')) { form.querySelector('.form-error').textContent = 'Ссылка должна начинаться с https://'; haptic('error'); return; }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const rewards = [...form.querySelectorAll('.fund-reward')].map(row => ({ id: row.dataset.rewardId || '', title: row.querySelector('[name="r-title"]').value, text: row.querySelector('[name="r-text"]').value, sparks: Number(row.querySelector('[name="r-sparks"]').value) || 0, limit: Number(row.querySelector('[name="r-limit"]').value) || 0, kind: row.querySelector('[data-kind]:checked')?.value || 'digital' })).filter(item => item.title.trim());
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/funding`, { goal: Number(data.get('goal')) || 0, text: data.get('text'), link, investors: data.get('investors') === 'on', rewards });
      replaceProject(result.project);
      closeLayer();
      rerenderSupport(projectId);
      haptic('success');
      toast('Сохранено');
    } catch (error) {
      button.disabled = false;
      form.querySelector('.form-error').textContent = error.message;
    }
  });
}

// Rewards ready to add with one tap: [title, sparks, kind].
const rewardIdeas = [['Имя в титрах', 50, 'digital'], ['Ключ Steam', 150, 'digital'], ['Артбук PDF', 100, 'digital'], ['Ранний доступ к билдам', 200, 'digital'], ['Постер с автографом', 300, 'physical'], ['Футболка', 500, 'physical']];
let rewardSeq = 0;
// One reward in the editor, drawn like the card a supporter sees: what, a few words, from how many sparks,
// digital or physical, how many (empty — no limit).
function rewardFieldsHtml(reward = {}) {
  const kind = reward.kind === 'physical' ? 'physical' : 'digital';
  const uid = `rk${++rewardSeq}`;
  return `<fieldset class="fund-reward rw-card ${kind === 'physical' ? 'physical' : ''}" data-reward-id="${escapeHtml(reward.id || '')}"><div class="rw-top"><span class="rw-icon">${icon(kind === 'physical' ? 'box' : 'gift')}</span><input class="rw-title" name="r-title" maxlength="60" placeholder="Что получит человек" aria-label="Награда" value="${escapeHtml(reward.title || '')}" autocomplete="off"><button type="button" class="rw-del" data-remove-reward aria-label="Убрать награду" title="Убрать награду">${icon('trash')}</button></div><textarea class="rw-text" name="r-text" rows="1" maxlength="200" placeholder="Как и когда получит · необязательно" aria-label="Подробнее о награде">${escapeHtml(reward.text || '')}</textarea><div class="rw-meta"><label class="rw-price" title="От скольких искр">${icon('sparkle')}<span>от</span><input name="r-sparks" type="number" min="5" max="100000" step="5" inputmode="numeric" value="${reward.sparks || 100}" aria-label="От скольких искр"></label><div class="rw-kind" role="radiogroup" aria-label="Какая награда"><label><input type="radio" name="${uid}" value="digital" data-kind ${kind === 'digital' ? 'checked' : ''}><span>${icon('download')}Цифровая</span></label><label><input type="radio" name="${uid}" value="physical" data-kind ${kind === 'physical' ? 'checked' : ''}><span>${icon('box')}Физическая</span></label></div><label class="rw-limit" title="Сколько штук; пусто — без ограничения"><span>шт.</span><input name="r-limit" type="number" min="0" max="100000" inputmode="numeric" value="${reward.limit || ''}" placeholder="∞" aria-label="Сколько штук, пусто — без ограничения"></label></div></fieldset>`;
}

// An author looking for money gets a card of its own under the support block: «Связаться по финансированию»
// opens a short request (what is offered, roughly how much, a few words). It arrives in the author's inbox in
// the «Финансирование» folder, apart from personal chats.
function fundingContactHtml(project) {
  if (!online || !project.funding?.investors || isMine(project.handle)) return '';
  const pid = escapeHtml(project.id);
  return `<section class="post-section deal-card"><div class="deal-head"><span class="deal-mark">${icon('briefcase')}</span><span><b>Автор ищет финансирование</b><small>Инвестиции, спонсорство или издательство — заявка придёт автору в отдельную папку «Финансирование»</small></span></div><button class="btn btn-primary btn-block deal-button" data-action="funding-request" data-id="${pid}">${icon('send')} Связаться по финансированию</button></section>`;
}

function openFundingRequest(projectId) {
  if (needLogin('Чтобы связаться с автором, войди в аккаунт')) return;
  const project = projectById(projectId);
  if (!project) return;
  const chips = (name, list, chosen) => `<div class="deal-chips" role="radiogroup">${list.map(([key, label]) => `<label class="deal-chip"><input type="radio" name="${name}" value="${key}" ${key === chosen ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>`;
  const dialog = openLayer(`<div class="crop funding-editor deal-form-wrap"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">Финансирование</b><span></span></div><form class="form deal-form"><p class="deal-for">${icon('briefcase')}<span>«${escapeHtml(project.title)}» · @${escapeHtml(project.handle)}</span></p><span class="pt-label">Что предлагаешь</span>${chips('kind', fundingKinds, 'investment')}<span class="pt-label">Примерная сумма · можно не указывать</span>${chips('amount', fundingAmounts, '')}<label class="pt-label">Пара слов о предложении<textarea class="field" name="text" rows="4" maxlength="2000" required placeholder="Кто вы, что предлагаете и что хотите взамен"></textarea></label><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('send')} Отправить заявку</button><p class="fine">Заявка придёт автору личным сообщением в папку «Финансирование». Ответ — в твоих «Входящих».</p></form></div>`, 'funding-request');
  dialog.querySelector('.deal-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/funding-request`, { kind: data.get('kind') || 'investment', amount: data.get('amount') || '', text: data.get('text') });
      if (result.threads) remote.threads = result.threads;
      closeLayer();
      haptic('success');
      toast('Заявка отправлена — она во «Входящих», в папке «Финансирование»');
    } catch (error) {
      button.disabled = false;
      form.querySelector('.form-error').textContent = error.message;
    }
  });
}

/* «Новый проект» in ИИ-мир: a short guide makes a folder on the computer with a README of the name, the
   description and the engine. Nothing goes to the AI until the person writes the first task on the project's page.
   When there is a version to show, «Выставить в ленту» turns the folder into a post. */

const GUIDE_AGENT = '0.6.0';
let guideDraft = null;
// What the sheet last showed of the computers, and whether «Создать проект» is waiting for the folder: a list
// refresh (every few seconds while a cloud PC has no projects) redraws the sheet only when a computer changed and
// never mid-creation — a redraw drops the phone keyboard, turns the button back on and loses the request's error.
let guideShown = '';
let guideBusy = false;
function guideComputers() {
  return JSON.stringify(myDevices().map(({ device }) => [device.id, device.name, device.online, device.version, (device.engines || []).map(engine => [engine.id, engine.ok])]));
}

function agentAtLeast(version, wanted) {
  const parts = value => String(value || '0').split('.').map(part => Number(part) || 0);
  const [a, b] = [parts(version), parts(wanted)];
  for (let index = 0; index < 3; index += 1) if ((a[index] || 0) !== (b[index] || 0)) return (a[index] || 0) > (b[index] || 0);
  return true;
}

function guideHtml() {
  const draft = guideDraft;
  const devices = myDevices().map(entry => entry.device).sort((a, b) => Number(b.online) - Number(a.online));
  const device = devices.find(item => item.id === draft.deviceId) || devices[0];
  if (device && draft.deviceId !== device.id) draft.deviceId = device.id;
  const stacks = guideStacks[draft.category] || [];
  const old = device && !agentAtLeast(device.version, GUIDE_AGENT);
  const kinds = `<div class="guide-kinds" role="radiogroup" aria-label="Что делаем">${guideKinds.map(([key, label, iconName]) => `<button type="button" role="radio" aria-checked="${draft.category === key}" class="${draft.category === key ? 'on' : ''}" data-guide-kind="${key}">${icon(iconName)}<span>${label}</span></button>`).join('')}</div>`;
  const stackChips = `<div class="guide-stacks">${[['', 'Пусть ИИ выберет'], ...stacks.map(stack => [stack, stack])].map(([value, label]) => `<button type="button" class="${draft.stack === value ? 'on' : ''}" data-guide-stack="${escapeHtml(value)}" aria-pressed="${draft.stack === value}">${escapeHtml(label)}</button>`).join('')}</div>`;
  const computer = devices.length
    ? `<div class="guide-devices">${devices.map(item => `<button type="button" class="${item.id === device.id ? 'on' : ''}" data-guide-device="${escapeHtml(item.id)}" aria-pressed="${item.id === device.id}">${icon('monitor')}<span><b>${escapeHtml(item.name || 'Компьютер')}</b><small>${item.online ? 'в сети' : 'не в сети'}${item.version ? ` · агент ${escapeHtml(item.version)}` : ''}</small></span><i class="presence ${item.online ? 'on' : ''}"></i></button>`).join('')}</div>${old ? `<p class="guide-warn">${icon('refresh')}<span>Агенту на этом компьютере нужна версия ${GUIDE_AGENT}: он создаст папку проекта сам. Запусти команду подключения ещё раз — <a class="text-link inline" href="#/ai/connect">она здесь</a>.</span></p>` : device && !device.online ? `<p class="guide-warn">${icon('monitor')}<span>Компьютер не в сети. Запусти на нём агент — <code>node ~/prostim-agent.mjs</code> — и выбери его снова.</span></p>` : ''}`
    : `<p class="guide-warn">${icon('monitor')}<span>Сначала подключи компьютер — проект будет жить в папке на нём. <a class="text-link inline" href="#/ai/connect">Подключить</a></span></p>`;
  return `<div class="crop guide"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">Новый проект</b><span></span></div><form class="form guide-form"><div class="guide-intro"><span class="ai-orb">${icon('sparkle')}</span><p>Дай проекту имя — dotop создаст для него папку на компьютере. ИИ сам ничего не начнёт: первую задачу напишешь, когда будешь готов.</p></div><h4 class="pt-group">Что делаем</h4>${kinds}<label class="pt-label">Название<input class="field" name="name" maxlength="60" required value="${escapeHtml(draft.name)}" placeholder="${draft.category === 'games' ? 'Например: Ровер на Марсе' : draft.category === 'apps' ? 'Например: Дневник привычек' : 'Например: Бот для заметок'}"></label><label class="pt-label">Описание — по желанию<textarea class="field" name="idea" rows="3" maxlength="1200" placeholder="${draft.category === 'games' ? 'Марсоход собирает образцы и уворачивается от пыльных бурь. Управление стрелками, уровни становятся сложнее' : 'Что делает, для кого и какая главная кнопка'}">${escapeHtml(draft.idea)}</textarea></label><h4 class="pt-group">На чём</h4>${stackChips}<h4 class="pt-group">Компьютер</h4>${computer}<p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit" ${!device || old || !device.online ? 'disabled' : ''}>${icon('plus')} Создать проект</button><p class="guide-note">Папка появится рядом с другими: <code>${device?.box ? '~/projects/' : '~/prostim-projects/'}</code>. Описание и выбор движка попадут в README.md — ИИ прочтёт их, когда получит задачу.</p></form></div>`;
}

function openGuide(deviceId = '') {
  if (needLogin('Чтобы создать проект, войди в аккаунт')) return;
  guideDraft ||= { category: 'games', name: '', idea: '', stack: '', deviceId: '', engine: '' };
  if (deviceId) guideDraft.deviceId = deviceId;
  drawGuide();
}

function drawGuide() {
  const form = layer?.open && layer.dataset.kind === 'guide' ? layer.querySelector?.('.guide-form') : null;
  if (form) {
    guideDraft.name = form.elements.name.value;
    guideDraft.idea = form.elements.idea.value;
    if (form.elements.engine) guideDraft.engine = form.elements.engine.value;
  }
  const dialog = openLayer(guideHtml(), 'guide');
  guideShown = guideComputers();
  // A choice redraws the sheet; drawGuide() keeps what was typed.
  dialog.querySelectorAll('[data-guide-kind]').forEach(button => button.addEventListener('click', () => { haptic('select'); guideDraft.category = button.dataset.guideKind; guideDraft.stack = ''; drawGuide(); }));
  dialog.querySelectorAll('[data-guide-stack]').forEach(button => button.addEventListener('click', () => { haptic('select'); guideDraft.stack = button.dataset.guideStack; drawGuide(); }));
  dialog.querySelectorAll('[data-guide-device]').forEach(button => button.addEventListener('click', () => { haptic('select'); guideDraft.deviceId = button.dataset.guideDevice; drawGuide(); }));
  dialog.querySelector('.guide-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const data = new FormData(form);
    button.disabled = true;
    button.innerHTML = `${icon('refresh')} Создаём папку…`;
    guideBusy = true;
    try {
      const result = await apiCall('POST', `/api/devices/${encodeURIComponent(guideDraft.deviceId)}/projects`, { name: data.get('name'), idea: data.get('idea'), category: guideDraft.category, stack: guideDraft.stack });
      guideBusy = false;
      guideDraft = null;
      closeLayer();
      haptic('success');
      await refreshWorkspaces().catch(() => {});
      go(`#/ai/w/${encodeURIComponent(result.workspaceId)}`);
      toast('Проект создан — напиши первую задачу, когда будешь готов');
    } catch (error) {
      guideBusy = false;
      button.disabled = false;
      button.innerHTML = `${icon('plus')} Создать проект`;
      formError(form, error.message);
    }
  });
}

// «Выставить в ленту»: the publish wizard, already linked to the folder and filled from the guide if there was one.
function publishFromFolder(workspaceId) {
  const detail = ai.details.get(workspaceId) || (ai.workspaces || []).find(item => item.id === workspaceId);
  if (!detail) return;
  const guide = detail.guide;
  const idea = String(guide?.idea || '').replace(/\s+/g, ' ').trim();
  openPublish('', { workspaceId, folder: detail.name, title: guide?.title || detail.name || '', summary: idea.length > 140 ? `${idea.slice(0, 139)}…` : idea, category: guide?.category || '', links: detail.remote ? [detail.remote] : [] });
}

// On a folder the guide made: what happens now, and the way to the feed once the first version is there.
// A new project starts with no task: the AI waits for the first one the person writes below.
function guideBannerHtml(detail) {
  if (detail.role !== 'owner' || !detail.guide) return '';
  const linked = projects().find(project => project.workspaceId === detail.id && isMine(project.handle));
  if (linked) return '';
  const first = (detail.tasks || []).find(task => task.purpose === 'guide') || (detail.tasks || [])[0];
  if (!first) return `<div class="guide-banner done">${icon('check')}<span><b>Проект «${escapeHtml(detail.guide.title)}» создан</b><small>Напиши первую задачу ниже — ИИ начнёт, только когда ты её отправишь</small></span></div>`;
  const done = first?.status === 'done';
  return `<div class="guide-banner ${done ? 'done' : ''}">${icon(done ? 'check' : 'sparkle')}<span><b>${done ? 'Первая версия готова' : `ИИ собирает «${escapeHtml(detail.guide.title)}»`}</b><small>${done ? 'Выставь проект в ленту: пост сразу свяжется с этой папкой, отзывы станут задачами' : 'Шаги видны ниже. Когда закончит — проект можно выставить в ленту'}</small></span><button class="btn ${done ? 'btn-grad' : 'btn-ghost'} btn-sm" data-action="folder-publish" data-id="${escapeHtml(detail.id)}">${icon('send')} В ленту</button></div>`;
}

// What a task sent «в обновления поста» did after it finished.
function autoPublishHtml(task, linked) {
  if (!task.autoPublish) return '';
  const state = task.publishedUpdate;
  if (!task.status || isActive(task.status) || task.status === 'waiting' || task.status === 'sent') return `<p class="auto-pub">${icon('bell')} Когда закончит — результат станет обновлением${linked ? ` «${escapeHtml(linked.title)}»` : ' поста'}</p>`;
  if (state === 'nothing') return `<p class="auto-pub muted">${icon('minus')} Изменений нет — обновление не публиковали</p>`;
  if (state === 'pending') return `<p class="auto-pub">${icon('refresh')} Публикуем обновление…</p>`;
  if (state && state !== 'skipped') return `<p class="auto-pub ok">${icon('check')} Опубликовано обновлением — подписчики узнали${linked ? ` <button class="text-link inline" data-action="open-project" data-id="${escapeHtml(linked.id)}">Открыть пост</button>` : ''}</p>`;
  return '';
}

/* A comment becomes an AI task; a finished task becomes an update */

function openCommentTask(projectId, commentId) {
  const project = projectById(projectId);
  const comment = project?.comments?.find(item => item.id === commentId);
  if (!project || !comment) return;
  const workspace = linkedWorkspaceFor(project);
  const dialog = openLayer(`<div class="crop comment-task"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">Задача для ИИ</b><span></span></div><p class="hub-hint">Уйдёт в папку «${escapeHtml(workspace?.name || 'проекта')}» на компьютере «${escapeHtml(workspace?.device?.name || '')}»${workspace?.device?.online ? '' : ' — он сейчас не в сети, задача подождёт'}.</p><textarea class="field" rows="7" maxlength="8000" aria-label="Текст задачи">${escapeHtml(taskFromComment(project, comment))}</textarea><div class="seg" role="radiogroup"><button role="radio" aria-checked="false" data-mode="read">Только разобраться</button><button role="radio" aria-checked="true" class="on" data-mode="edit">Разобраться и исправить</button></div><button class="btn btn-grad btn-block task-send">${icon('send')} Отправить в ИИ-мир</button></div>`, 'comment-task');
  let mode = 'edit';
  dialog.querySelectorAll('.seg button').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    dialog.querySelectorAll('.seg button').forEach(item => { item.classList.toggle('on', item === button); item.setAttribute('aria-checked', String(item === button)); });
  }));
  dialog.querySelector('.task-send').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/task`, { prompt: dialog.querySelector('textarea').value, mode });
      replaceProject(result.project);
      closeLayer();
      rerenderComments(projectId);
      toast('Задача ушла в ИИ-мир, автору комментария — 10 искр');
    } catch (error) {
      event.currentTarget.disabled = false;
      toast(error.message);
    }
  });
}

async function taskToUpdate(taskId, projectId, button) {
  const project = projectById(projectId);
  const detail = [...(ai.details?.values?.() || [])].find(item => item?.tasks?.some(task => task.id === taskId));
  const task = detail?.tasks?.find(item => item.id === taskId);
  if (!project || !task) return;
  if (button) button.disabled = true;
  let commits = [];
  try { commits = (await apiCall('GET', `/api/workspaces/${encodeURIComponent(detail.id)}/git`))?.log || []; } catch {}
  if (button) button.disabled = false;
  openUpdateForm(projectId, { ...updateFromTask(task, commits), taskId });
}

function steamBadgeHtml(project) {
  const status = project.steam?.status;
  if (status === 'coming') return `<span class="steam-badge coming">${icon('gamepad')}Скоро в Steam${project.steam.releaseAt ? ` · ${shortDate(project.steam.releaseAt)}` : ''}</span>`;
  if (status === 'released') return `<span class="steam-badge">${icon('gamepad')}Вышла в Steam</span>`;
  return '';
}

/* Sparks and Plus across the three parts */

function sparksBalance() {
  return online && me ? Number(remote?.account?.sparks) || 0 : 0;
}

function boostGiftsHtml(project) {
  if (!online || !me) return '';
  const pid = escapeHtml(project.id);
  const gifts = [
    remote?.account?.plusCredit ? `<button class="gift-row" data-action="boost-gift" data-pay="plus" data-id="${pid}"><span class="plus-mark small">${icon('crown')}</span><span><b>Бесплатный день по Плюсу</b><small>Раз в месяц · до 300 показов</small></span>${icon('chevronRight')}</button>` : '',
    sparksBalance() >= sparkPrices.boostDay ? `<button class="gift-row" data-action="boost-gift" data-pay="sparks" data-id="${pid}"><span class="row-mark">${icon('sparkle')}</span><span><b>День за ${sparkPrices.boostDay} искр</b><small>У тебя ${sparksBalance()} искр</small></span>${icon('chevronRight')}</button>` : ''
  ].join('');
  return gifts ? `<div class="gifts">${gifts}</div>` : '';
}

async function boostGift(projectId, pay, button) {
  button.disabled = true;
  try {
    await apiCall('POST', '/api/promotions', { projectId, plan: 'day', pay });
    await reloadAll({ rerender: false });
    openProject(projectId);
    toast('Пост продвигается сутки');
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
}

// Sparks are private: only you see your balance, as a small mark next to your handle.
function sparkPillHtml() {
  const balance = sparksBalance();
  return `<button class="spark-pill" data-action="sparks-sheet" aria-label="${balance} ${plural(balance, 'искра', 'искры', 'искр')} — что это и на что потратить">${icon('sparkle')}<b>${balance}</b></button>`;
}

function sparkLogHtml() {
  return (remote?.account?.sparkLog || []).map(entry => `<div class="spark-row"><span>${escapeHtml(entry.label)}<small>${timeAgo(entry.at) || ''}</small></span><b class="${entry.amount < 0 ? 'minus' : ''}">${entry.amount > 0 ? '+' : ''}${entry.amount}</b></div>`).join('');
}

// New sparks only for help that shipped; the other ways move sparks that already exist.
const sparkWays = [['gift', 'Подарки', 'Люди дарят искры за посты и проекты'], ['users', 'Награда за тест', 'Автор платит из своих искр за принятый отчёт'], ['coins', 'Купить', 'Наборы в магазине искр — картой, криптой или с баланса']];
function sparkRulesHtml() {
  return `<ul class="spark-rules">${Object.values(sparkRules).map(rule => `<li><b>+${rule.amount}</b><span>${escapeHtml(rule.label)}${rule.hint ? `<small>${escapeHtml(rule.hint)}</small>` : ''}</span></li>`).join('')}${sparkWays.map(([name, label, hint]) => `<li><b class="way">${icon(name)}</b><span>${label}<small>${hint}</small></span></li>`).join('')}</ul><button class="gift-row" data-action="playtests"><span class="row-mark">${icon('users')}</span><span><b>Тест-задания</b><small>Проверь игру по шагам — за отчёт в обновлении +${sparkRules.fixed.amount}</small></span>${icon('chevronRight')}</button>`;
}

// What sparks are: the balance, how to earn them, and the way to the shop.
function openSparks() {
  if (!me) return;
  const balance = sparksBalance();
  const log = sparkLogHtml();
  const cheapest = Math.min(sparkPrices.boostDay, ...sparkItems.map(item => item.price));
  const shopHint = balance >= cheapest ? 'Хватает на покупку — загляни' : `Самое доступное — от ${cheapest} искр`;
  showDialog(`<div class="sheet-body sparks"><span class="spark-mark">${icon('sparkle')}</span><h2 id="modal-title">${balance} ${plural(balance, 'искра', 'искры', 'искр')}</h2><p class="hub-hint">Искры приходят, когда твой отчёт или отзыв помог и исправление вышло в обновлении, а ещё от людей в подарок. Баланс видишь только ты.</p><p class="hub-hint spark-gift-hint">${icon('heart')} Искры можно дарить авторам: блок «Поддержать проект» на странице поста.</p><a class="btn btn-grad btn-block spark-shop-btn" href="#/sparks">${icon('box')} Магазин искр<small>${remote?.config?.sparksBuy ? `${shopHint} · искры можно купить` : shopHint}</small></a><h3 class="set-title">Как получить</h3>${sparkRulesHtml()}${log ? `<h3 class="set-title">История</h3><div class="spark-log">${log}</div>` : ''}</div>`, { kind: 'sparks' });
}

/* The spark shop: Plus for a week, a day of promotion and looks that stay for good */

function shopItemPreview(item) {
  if (item.slot === 'banner') return `<span class="shop-art look-swatch lt lt-${item.id}"></span>`;
  if (item.slot === 'deco') return `<span class="shop-art shop-stage"><span class="deco-stage">${avatar(me, 'lg')}${decoHtml({ deco: item.id })}</span></span>`;
  return `<span class="shop-art shop-name"><span class="name-fx fx-${item.id}" data-text="${escapeHtml(me?.name || 'Имя')}">${escapeHtml(me?.name || 'Имя')}</span></span>`;
}

const shopSlotNames = { banner: 'Тема профиля', deco: 'Украшение аватарки', name: 'Эффект имени' };

function renderSparksPage() {
  if (!online || !me) return `<div class="page narrow">${emptyState('sparkle', 'Искры — для тех, кто помогает авторам', '<a class="btn btn-primary" href="#/me">Войти</a>', 'Войди, чтобы видеть свои искры и магазин')}</div>`;
  const balance = sparksBalance();
  const owned = myOwned();
  const afford = price => balance >= price;
  const mine = projects().filter(project => isMine(project.handle));
  const looks = sparkItems.map(item => {
    const have = owned.includes(item.key);
    const worn = me.look?.[item.slot] === item.id;
    const action = have
      ? `<button class="btn btn-ghost btn-sm" data-action="shop-wear" data-key="${item.key}">${worn ? `${icon('check')} Надето` : 'Надеть'}</button>`
      : `<button class="btn ${afford(item.price) ? 'btn-grad' : 'btn-ghost'} btn-sm" data-action="shop-buy" data-key="${item.key}" ${afford(item.price) ? '' : 'disabled'}>${icon('sparkle')} ${item.price}</button>`;
    return `<div class="shop-item ${have ? 'have' : ''}">${shopItemPreview(item)}<span class="shop-text"><b>${escapeHtml(item.title)}</b><small>${shopSlotNames[item.slot]}${have ? ' · твоё навсегда' : ' · навсегда, даже без Плюса'}</small></span>${action}</div>`;
  }).join('');
  const plusRow = `<div class="shop-item"><span class="shop-art shop-icon plus">${icon('crown')}</span><span class="shop-text"><b>Неделя Плюса</b><small>${hasPlusNow() ? 'Продлит твой Плюс на 7 дней' : 'Без рекламы, все темы и украшения'}</small></span><button class="btn ${afford(sparkPrices.plusWeek) ? 'btn-grad' : 'btn-ghost'} btn-sm" data-action="plus-sparks" ${afford(sparkPrices.plusWeek) ? '' : 'disabled'}>${icon('sparkle')} ${sparkPrices.plusWeek}</button></div>`;
  const boostRow = `<div class="shop-item"><span class="shop-art shop-icon boost">${icon('megaphone')}</span><span class="shop-text"><b>День продвижения</b><small>${mine.length ? 'Твой пост в рекламе ленты сутки · до 300 показов' : 'Сначала опубликуй проект'}</small></span><button class="btn ${afford(sparkPrices.boostDay) && mine.length ? 'btn-grad' : 'btn-ghost'} btn-sm" data-action="shop-boost" ${afford(sparkPrices.boostDay) && mine.length ? '' : 'disabled'}>${icon('sparkle')} ${sparkPrices.boostDay}</button></div>`;
  const log = sparkLogHtml();
  return `<div class="page narrow sparks-page"><section class="spark-hero"><span class="spark-mark">${icon('sparkle')}</span><div><b>${balance}</b><span>${plural(balance, 'искра', 'искры', 'искр')} · видишь только ты</span></div></section>${sparkPacksHtml()}<h2 class="block-title">Для поста и аккаунта</h2><div class="shop-list">${plusRow}${boostRow}</div><h2 class="block-title">Оформление навсегда</h2><p class="hub-hint">Покупается один раз и остаётся, даже если Плюса нет. Надеть — в оформлении профиля.</p><div class="shop-list">${looks}</div><h2 class="block-title">Как получить искры</h2>${sparkRulesHtml()}${log ? `<h2 class="block-title">История</h2><div class="spark-log">${log}</div>` : ''}</div>`;
}

// Sparks for money: three packs; the bigger ones give a little more for a dollar.
function sparkPacksHtml() {
  if (!remote?.config?.sparksBuy) return '';
  const base = sparkPacks[0].price / sparkPacks[0].sparks;
  const packs = sparkPacks.map(pack => {
    const save = Math.round((1 - pack.price / pack.sparks / base) * 100);
    return `<button class="spark-pack ${pack.best ? 'best' : ''}" data-action="sparks-buy" data-sparks="${pack.sparks}">${pack.best ? '<i class="plan-best">Выгодно</i>' : ''}<span class="spark-pack-n">${icon('sparkle')}<b>${pack.sparks}</b></span><small>${plural(pack.sparks, 'искра', 'искры', 'искр')}${save > 0 ? ` · −${save}%` : ''}</small><strong>${usd(pack.price)}</strong></button>`;
  }).join('');
  return `<h2 class="block-title">Купить искры</h2><p class="hub-hint">Подари автору, возьми день продвижения, неделю Плюса или оформление профиля.</p><div class="spark-packs">${packs}</div>`;
}

async function shopBuy(button) {
  const item = sparkItem(button.dataset.key);
  if (!item || !me) return;
  button.disabled = true;
  try {
    applyShopResult(await apiCall('POST', '/api/shop/buy', { item: item.key }));
    haptic('success');
    toast(`«${item.title}» теперь твоё`);
    render();
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
}

async function shopWear(button) {
  const item = sparkItem(button.dataset.key);
  if (!item || !me) return;
  button.disabled = true;
  try {
    const worn = me.look?.[item.slot] === item.id;
    const result = await apiCall('POST', '/api/me/look', { [item.slot]: worn ? '' : item.id });
    updateUser(result.me);
    haptic('tap');
    toast(worn ? 'Снято' : `«${item.title}» в профиле`);
    render();
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
}

// A day of promotion for one of your posts: pick the post, then the same gift flow as on the post page.
function openShopBoost() {
  const mine = projects().filter(project => isMine(project.handle));
  if (!mine.length) return;
  const rows = mine.map(project => `<button class="gift-row" data-action="boost-gift" data-pay="sparks" data-id="${escapeHtml(project.id)}"><span class="row-mark">${icon(categoryIcons[project.category] || 'sparkle')}</span><span><b>${escapeHtml(project.title)}</b><small>${escapeHtml(categoryNames[project.category] || '')}</small></span>${icon('chevronRight')}</button>`).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Какой пост продвинуть?</h2><p class="hub-hint">Сутки в рекламе ленты, до 300 показов, за ${sparkPrices.boostDay} искр.</p><div class="gifts">${rows}</div></div>`, { kind: 'shop-boost' });
}

async function plusForSparks(button) {
  button.disabled = true;
  try {
    await apiCall('POST', '/api/plus/sparks');
    await reloadAll({ rerender: false });
    closeDialog();
    render();
    toast('Плюс на неделю включён');
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
}

/* The author's console: every own project across Лента, ИИ-мир and Steam on one screen, with what waits
   for the author first. Each part opens the same place as in the project block on the post page. */

function deskProject(project) {
  const fresh = playerFeedback(project).filter(comment => !comment.resolved && !comment.tasked).length;
  const reports = testReports(project).filter(comment => comment.test?.current && !comment.accepted && !comment.tasked && !comment.resolved).length;
  const linked = linkedWorkspaceFor(project);
  const task = linked?.lastTask;
  const readiness = project.category === 'games' ? projectReadiness(project) : null;
  // A finished task newer than the last update is ready to become one.
  const taskDone = task?.status === 'done' && (task.createdAt || 0) > (project.lastUpdateAt || 0);
  return { project, fresh, reports, linked, task, taskDone, readiness, waiting: fresh + reports + (taskDone ? 1 : 0) + (project.demoDraft?.url ? 1 : 0) };
}

function deskCardHtml(item) {
  const { project, fresh, reports, linked, task, taskDone, readiness } = item;
  const pid = escapeHtml(project.id);
  const stats = cleanStats(statsFor(project));
  const feedLine = fresh || reports
    ? [fresh ? `${fresh} ${plural(fresh, 'новый отзыв', 'новых отзыва', 'новых отзывов')}` : '', reports ? `${reports} ${plural(reports, 'отчёт', 'отчёта', 'отчётов')} тестеров` : ''].filter(Boolean).join(' · ')
    : `${commentCount(project)} ${plural(commentCount(project), 'комментарий', 'комментария', 'комментариев')} · ${project.watchers || 0} следят`;
  const feed = `<button class="desk-part ${fresh || reports ? 'hot' : ''}" data-action="hub-open" data-id="${pid}" data-tab="${reports && !fresh ? 'testers' : fresh ? 'reviews' : 'feed'}"><span class="desk-ico">${icon('flame')}</span><span><b>Лента</b><small>${escapeHtml(feedLine)}</small></span></button>`;
  const aiLine = linked
    ? `${linked.device?.online ? 'в сети' : 'не в сети'}${task ? ` · ${statusNames[task.status] || task.status}` : ' · задач нет'}`
    : 'Свяжи с папкой — отзывы станут задачами';
  const aiPart = linked
    ? `<a class="desk-part ${taskDone ? 'hot' : ''}" href="#/ai/w/${encodeURIComponent(linked.id)}"><span class="desk-ico ai">${icon('code')}<i class="presence ${linked.device?.online ? 'on' : ''}"></i></span><span><b>${escapeHtml(linked.name)}</b><small>${escapeHtml(aiLine)}</small></span></a>`
    : `<button class="desk-part muted" data-action="hub-open" data-id="${pid}" data-tab="code"><span class="desk-ico ai">${icon('code')}</span><span><b>ИИ-мир</b><small>${escapeHtml(aiLine)}</small></span></button>`;
  const steam = readiness
    ? `<button class="desk-part" data-action="hub-open" data-id="${pid}" data-tab="steam"><span class="ready-ring small" style="--p:${readiness.percent}"><b>${readiness.percent}</b></span><span><b>Steam</b><small>${escapeHtml(steamLabels[project.steam?.status || 'none'])}${project.publisherNoticed ? ' · издатель заметил' : ''}</small></span></button>`
    : '';
  const extras = [
    project.demoDraft?.url ? `<button class="desk-note" data-action="hub-open" data-id="${pid}" data-tab="code">${icon('play')} Веб-версия готова — поставить в пост</button>` : '',
    taskDone && linked ? `<a class="desk-note" href="#/ai/w/${encodeURIComponent(linked.id)}">${icon('check')} ИИ закончил задачу — можно выпустить обновление</a>` : '',
    project.playtest?.open ? `<button class="desk-note" data-action="hub-open" data-id="${pid}" data-tab="testers">${icon('users')} Тест-задание: ${project.playtest.taken || 0} из ${project.playtest.slots || 0} мест</button>` : ''
  ].join('');
  return `<article class="desk-card"><button class="desk-head" data-action="open-project" data-id="${pid}"><span><b>${escapeHtml(project.title)}</b><small>${escapeHtml(categoryNames[project.category] || '')} · ${stats.plays} ${plural(stats.plays, 'игрок', 'игрока', 'игроков')} в демо</small></span>${icon('chevronRight')}</button><div class="desk-parts">${feed}${aiPart}${steam}</div>${extras ? `<div class="desk-notes">${extras}</div>` : ''}</article>`;
}

function deskHtml(owned) {
  const items = owned.map(deskProject).sort((a, b) => b.waiting - a.waiting || (b.project.createdAt || 0) - (a.project.createdAt || 0));
  const waiting = items.reduce((sum, item) => sum + item.waiting, 0);
  const head = `<div class="desk-sum">${icon(waiting ? 'bell' : 'check')}<span><b>${waiting ? `Ждут тебя: ${waiting}` : 'Всё разобрано'}</b><small>Отзывы и отчёты из ленты, задачи ИИ-мира и путь в Steam — по каждому проекту</small></span></div>`;
  return `<div class="desk">${head}${items.map(deskCardHtml).join('')}</div>`;
}

// «Мои игры» in Steam: the games on their way (readiness), the applications to the publisher and the services
// ordered — the Steam side of what I do, apart from the profile.
function steamMineHtml() {
  if (online && !me) return loginCard('Войди, чтобы видеть свои игры, заявки и заказы');
  const games = mySteamProjectsHtml();
  const applications = myApplications();
  const orders = myOrders();
  const sent = applications.length ? `<section class="block my-apps"><h2 class="block-title">Заявки издателю</h2>${applications.map(applicationRowHtml).join('')}</section>` : '';
  const ordered = orders.length ? `<section class="block my-apps"><h2 class="block-title">Заказы услуг</h2>${orders.map(orderRowHtml).join('')}</section>` : '';
  if (!games && !sent && !ordered) return emptyState('gamepad', 'Здесь будут твои игры на пути в Steam', `<button class="btn btn-primary" data-action="application">${icon('send')} Подать заявку</button>`, 'Опубликуй игру в ленте или подай заявку издателю — готовность, заявки и заказы соберутся здесь');
  return `${games}${sent}${ordered}`;
}

function mySteamProjectsHtml() {
  if (!online || !me) return '';
  const mine = projects().filter(project => isMine(project.handle) && project.category === 'games');
  if (!mine.length) return '';
  return `<section class="block my-steam"><h2 class="block-title desk-title">Мои игры на пути в Steam<a class="text-link inline" href="#/me/desk">Пульт ${icon('chevronRight')}</a></h2>${mine.map(project => {
    const readiness = projectReadiness(project);
    return `<button class="set-row" data-action="hub-open" data-id="${escapeHtml(project.id)}"><span class="ready-ring small" style="--p:${readiness.percent}"><b>${readiness.percent}</b></span><span><b>${escapeHtml(project.title)}</b><small>${escapeHtml(steamLabels[project.steam?.status || 'none'])}${project.publisherNoticed ? ' · издатель заметил' : ''}</small></span>${icon('chevronRight')}</button>`;
  }).join('')}</section>`;
}

/* Feed modes: recommendations, following, discovery */

const FEED_MODE_KEY = 'prostim-feed-mode';
const feedModes = [['following', 'Подписки'], ['foryou', 'Для тебя'], ['discover', 'Открытия']];
let feedMode = (() => { try { const saved = storage.getItem(FEED_MODE_KEY); return feedModes.some(([key]) => key === saved) ? saved : 'foryou'; } catch { return 'foryou'; } })();
const feedKey = () => `${feedMode}:${feedCategory}`;

const feedModeHints = { following: ['users', 'Авторы и проекты, за которыми следишь'], foryou: ['sparkle', 'Рекомендации под твои интересы'], discover: ['search', 'Темы, которых ты ещё не видел'] };
const feedModeLabel = () => feedModes.find(([key]) => key === feedMode)?.[1] || 'Для тебя';

const feedModeOrder = ['foryou', 'following', 'discover'];

// Plain text that drops down under "Лента": no panel, a shadow keeps it readable over any picture.
function feedModeMenuHtml() {
  return `<i class="mode-scrim" aria-hidden="true"></i><div class="mode-menu" role="menu" aria-label="Что показывать в ленте" hidden><i class="mode-bar" aria-hidden="true"></i>${feedModeOrder.map((key, index) => `<button role="menuitemradio" aria-checked="${key === feedMode}" class="${key === feedMode ? 'on' : ''}" data-action="feed-mode" data-mode="${key}" style="--i:${index}">${feedModes.find(([id]) => id === key)[1]}</button>`).join('')}</div>`;
}

let modeMenuTimer = 0;

// The white underline under "Лента" drops down, stretching on the way like a drop, and lands under the
// current mode, while the modes fade in around it. Closing sends it back up under "Лента".
function placeModeBar(menu) {
  const bar = menu.querySelector('.mode-bar');
  const active = menu.querySelector('button.on') || menu.querySelector('button');
  const source = topbar.querySelector?.('.services-bar');
  if (!bar || !active) return;
  const box = menu.getBoundingClientRect();
  const from = source?.getBoundingClientRect?.();
  bar.style.setProperty('--to-x', `${Math.round(active.offsetLeft + active.offsetWidth / 2)}px`);
  bar.style.setProperty('--to-y', `${Math.round(active.offsetTop + active.offsetHeight - 4)}px`);
  bar.style.setProperty('--from-x', `${Math.round(from ? from.left + from.width / 2 - box.left : box.width / 2)}px`);
  bar.style.setProperty('--from-y', `${Math.round(from ? from.top - box.top : -12)}px`);
}

// Open and not already folding away (the bar's own classes are redrawn with it, so the menu says it).
function modeMenuOpen() {
  const menu = topbar.querySelector?.('.mode-menu');
  return Boolean(menu && !menu.hidden && !menu.classList?.contains('closing'));
}

function toggleModeMenu(open) {
  const menu = topbar.querySelector?.('.mode-menu');
  const toggle = topbar.querySelector?.('[data-action="feed-modes"]');
  if (!menu || !toggle) return;
  const nav = topbar.querySelector?.('.services');
  const isOpen = !menu.hidden && !menu.classList.contains('closing');
  const show = open ?? !isOpen;
  if (show === isOpen) return;
  clearTimeout(modeMenuTimer);
  if (show) {
    menu.classList.remove('closing');
    menu.hidden = false;
    const link = toggle.getBoundingClientRect();
    const bar = topbar.getBoundingClientRect();
    menu.style.top = `${Math.round(link.bottom - bar.top + 6)}px`;
    menu.style.left = `${Math.round(link.left + link.width / 2 - bar.left - menu.offsetWidth / 2)}px`;
    placeModeBar(menu);
    nav?.classList.add('modes-open');
    topbar.classList.add('modes-open');
  } else {
    placeModeBar(menu);
    menu.classList.add('closing');
    topbar.classList.remove('modes-open');
    modeMenuTimer = setTimeout(() => { menu.hidden = true; menu.classList.remove('closing'); nav?.classList.remove('modes-open'); }, 340);
  }
  toggle.setAttribute('aria-expanded', String(show));
  toggle.classList.toggle('open', show);
}

const feedEntry = item => ({ id: item.project.id, reason: item.reason === 'repost' && item.by ? `repost:${item.by}` : item.reason });

// Following: posts of people I follow, projects I watch and reposts by people I follow, newest activity first.
function followingEntries(list) {
  const reposts = repostMap();
  const watching = watchingList();
  const taste = currentTaste();
  return list
    .filter(project => !isMine(project.handle) && (state.follows.includes(project.handle) || watching.includes(project.id) || reposts.has(project.id)))
    .map(project => ({ project, at: Math.max(Number(project.createdAt) || 0, Number(project.lastUpdateAt) || 0) }))
    .sort((left, right) => right.at - left.at)
    .map(({ project }) => ({
      id: project.id,
      reason: project.lastUpdateAt && project.lastUpdateAt > (taste.seen[project.id]?.last || 0) ? 'update' : reposts.has(project.id) && !state.follows.includes(project.handle) ? `repost:${reposts.get(project.id)}` : 'follow'
    }));
}

function setFeedMode(mode) {
  if (!feedModes.some(([key]) => key === mode)) return;
  const menu = topbar.querySelector?.('.mode-menu');
  if (menu && !menu.hidden && !menu.classList.contains('closing')) {
    menu.querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.mode === mode));
    toggleModeMenu(false);
    setTimeout(() => applyFeedMode(mode), 320);
    return;
  }
  applyFeedMode(mode);
}

function applyFeedMode(mode) {
  if (mode === feedMode && feedOrder) { refreshFeed(); return; }
  feedMode = mode;
  try { storage.setItem(FEED_MODE_KEY, mode); } catch {}
  endView();
  feedOrder = null;
  feedScrollTop = 0;
  render();
  document.querySelector('#feed')?.scrollTo?.({ top: 0 });
  toast(`Лента: ${feedModeLabel()}`);
}

/* First run after sign-up: what the person is into */

const onboardTags = ['Инди', 'Пиксель-арт', 'Roguelike', 'Кооператив', 'Хоррор', 'Головоломки', 'Стратегии', 'RPG', 'Платформер', 'Симулятор', 'Визуальная новелла', 'Шутер', 'Казуальные', 'Мобильные', 'VR', 'Мультиплеер', 'ИИ', 'Open source', 'Продуктивность', 'Дизайн', 'Музыка', 'Образование', 'Инструменты разработчика', 'Геймдев'];
const onboardGoals = [['play', 'Играю', 'gamepad'], ['make', 'Делаю игры', 'code'], ['apps', 'Делаю приложения', 'grid'], ['team', 'Ищу команду', 'users'], ['publish', 'Хочу издать игру', 'rocket']];
let onboard = null;

function onboardingTags() {
  const counts = new Map();
  for (const project of projects()) for (const tag of visibleTags(project)) counts.set(tag, (counts.get(tag) || 0) + 1);
  const catalog = [...counts.entries()].sort((left, right) => right[1] - left[1]).map(([tag]) => tag);
  const seen = new Set();
  return [...onboardTags, ...catalog].filter(tag => { const key = tag.toLocaleLowerCase('ru'); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 32);
}

function onboardingPeople() {
  return (remote?.users || []).filter(user => !user.official && !isMine(user.handle) && !state.follows.includes(user.handle) && user.projects > 0)
    .sort((left, right) => (right.followers - left.followers) || (right.projects - left.projects)).slice(0, 8);
}

function openOnboarding() {
  onboard ||= { step: 1, categories: new Set(), goals: new Set(), tags: new Set(), follows: new Set() };
  const last = onboardingPeople().length ? 3 : 2;
  const step = Math.min(onboard.step, last);
  const pressed = (group, value) => onboard[group].has(value);
  const chip = (group, value, label, iconName = '') => `<button type="button" class="ob-chip ${pressed(group, value) ? 'on' : ''}" data-action="ob-pick" data-group="${group}" data-value="${escapeHtml(value)}" aria-pressed="${pressed(group, value)}">${iconName ? icon(iconName) : ''}${escapeHtml(label)}</button>`;
  let body;
  if (step === 1) {
    const hints = { games: 'Инди, демо и геймдев', apps: 'Сервисы и мобильные', tools: 'Для разработчиков и авторов' };
    body = `<h2 id="modal-title">Что тебе интересно?</h2><p class="fine">Так лента с первого дня покажет нужное, а дальше подстроится сама.</p><div class="ob-tiles">${Object.entries(categoryNames).map(([id, name]) => `<button type="button" class="ob-tile ${pressed('categories', id) ? 'on' : ''}" data-action="ob-pick" data-group="categories" data-value="${id}" aria-pressed="${pressed('categories', id)}">${icon(categoryIcons[id])}<b>${name}</b><small>${hints[id] || ''}</small></button>`).join('')}</div><h3 class="ob-sub">Чем занимаешься?</h3><div class="ob-chips">${onboardGoals.map(([value, label, iconName]) => chip('goals', value, label, iconName)).join('')}</div>`;
  } else if (step === 2) {
    body = `<h2 id="modal-title">Какие темы и жанры?</h2><p class="fine">Выбери несколько — чем больше, тем точнее первая лента.</p><div class="ob-chips">${onboardingTags().map(tag => chip('tags', tag.toLocaleLowerCase('ru'), tag)).join('')}</div>`;
  } else {
    body = `<h2 id="modal-title">Подпишись на авторов</h2><p class="fine">Их проекты и обновления будут во вкладке «Подписки».</p><div class="ob-people">${onboardingPeople().map(person => `<div class="ob-person">${avatar(person, 'lg')}<span><b>${escapeHtml(person.name)}</b><small>@${escapeHtml(person.handle)} · ${person.projects} ${plural(person.projects, 'проект', 'проекта', 'проектов')}</small></span><button type="button" class="follow-pill small ${pressed('follows', person.handle) ? 'on' : ''}" data-action="ob-pick" data-group="follows" data-value="${escapeHtml(person.handle)}" aria-pressed="${pressed('follows', person.handle)}">${pressed('follows', person.handle) ? 'Вы подписаны' : 'Подписаться'}</button></div>`).join('')}</div>`;
  }
  const dots = `<div class="ob-steps" aria-hidden="true">${Array.from({ length: last }, (_, index) => `<i class="${index + 1 === step ? 'on' : index + 1 < step ? 'done' : ''}"></i>`).join('')}</div>`;
  showDialog(`<div class="sheet-body onboarding">${dots}${body}<div class="ob-bar">${step > 1 ? `<button class="btn btn-ghost btn-square" data-action="ob-back" aria-label="Назад">${icon('chevronLeft')}</button>` : `<button class="btn btn-ghost" data-action="ob-skip">Пропустить</button>`}<button class="btn btn-grad" data-action="ob-next">${step < last ? `Дальше ${icon('chevronRight')}` : `${icon('check')} Готово`}</button></div></div>`, { kind: 'onboarding' });
  onboard.step = step;
  onboard.last = last;
}

function pickOnboarding(target) {
  if (!onboard) return;
  const group = onboard[target.dataset.group];
  const value = target.dataset.value;
  if (!group || !value) return;
  if (group.has(value)) group.delete(value); else group.add(value);
  const on = group.has(value);
  target.classList.toggle('on', on);
  target.setAttribute('aria-pressed', String(on));
  if (target.dataset.group === 'follows') target.textContent = on ? 'Вы подписаны' : 'Подписаться';
}

async function finishOnboarding(skip) {
  const payload = skip || !onboard ? { skip: true } : { categories: [...onboard.categories], goals: [...onboard.goals], tags: [...onboard.tags], follows: [...onboard.follows] };
  onboard = null;
  if (modal.open) modal.close();
  dialogContext = null;
  try { await apiCall('POST', '/api/me/onboarding', payload); } catch (error) { toast(error.message); }
  if (remote?.account) remote.account.onboarding = false;
  feedOrder = null;
  await reloadAll({ rerender: false });
  if (route().section !== 'feed') go('#/feed');
  render();
  if (!skip) toast('Лента настроена под тебя — дальше она будет учиться сама');
}

/* Comments: sorting and threads */

const COMMENT_SORT_KEY = 'prostim-comment-sort';
let commentSort = (() => { try { const saved = storage.getItem(COMMENT_SORT_KEY); return commentSorts.some(([key]) => key === saved) ? saved : 'best'; } catch { return 'best'; } })();
const openThreads = new Set();
let freshComment = '';

/* Settings: account, privacy, notifications, feed, look */

const THEME_KEY = 'prostim-theme';
const SAVER_KEY = 'prostim-saver';
const SOUND_KEY = 'prostim-sound';
const readSetting = (key, fallback) => { try { return storage.getItem(key) ?? fallback; } catch { return fallback; } };
let dataSaver = readSetting(SAVER_KEY, '0') === '1';

/* Haptics: a short tick under the finger. Android vibrates through the Vibration API. Safari on iPhone has
   no such API, but toggling an <input type="checkbox" switch> ticks the Taptic Engine (iOS 18 and newer),
   so a hidden switch is clicked for each tick. Off in the settings — off everywhere. */

const HAPTICS_KEY = 'prostim-haptics';
let hapticsOn = readSetting(HAPTICS_KEY, '1') !== '0';
const hapticPatterns = { select: [5], tap: [9], soft: [4], heavy: [16], success: [9, 70, 14], warn: [14, 60, 14], error: [24, 50, 24, 50, 24] };
const iosTicks = { select: 1, tap: 1, soft: 1, heavy: 1, success: 2, warn: 2, error: 3 };
let lastHaptic = 0;

const appleTouch = () => /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const hapticsSupported = () => typeof navigator.vibrate === 'function' || appleTouch();

function iosTick() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.appendChild(input);
  label.addEventListener('click', event => event.stopPropagation());
  document.head.appendChild(label);
  label.click();
  label.remove();
}

function haptic(kind = 'tap') {
  if (!hapticsOn || typeof document.createElement !== 'function') return;
  const now = Date.now();
  // Ticks in a burst (a fast scroll past several cards) merge into one.
  if (now - lastHaptic < (kind === 'select' ? 60 : 30)) return;
  lastHaptic = now;
  try {
    if (appleTouch()) {
      iosTick();
      for (let index = 1; index < (iosTicks[kind] || 1); index += 1) setTimeout(iosTick, index * 95);
    } else navigator.vibrate?.(hapticPatterns[kind] || hapticPatterns.tap);
  } catch {}
}

// Which taps answer with which tick. Everything else stays silent: a buzz on every button tires.
const hapticActions = {
  vote: 'tap', save: 'tap', gift: 'tap', 'engine-choose': 'select', 'feed-layout': 'select', 'feed-reels': 'select', 'feed-grid-step': 'select', 'grid-open': 'tap', 'tune-model': 'select', 'tune-effort': 'select', 'like-comment': 'tap', follow: 'tap', watch: 'tap', repost: 'tap', react: 'tap', copy: 'tap',
  'comment-accept': 'success', 'playtest-join': 'tap', 'pin-comment': 'tap', 'plus-trial': 'tap',
  'hub-tab': 'select', 'set-option': 'select', 'feed-mode': 'select', 'feed-modes': 'select', 'auth-mode': 'select', 'fb-filter': 'select', 'fb-open': 'select', pane: 'select', gallery: 'select', 'hub-check': 'select', 'hub-steam': 'select', 'comment-label': 'select', 'comment-sort': 'select',
  'delete-comment': 'warn', 'delete-project': 'warn', 'playtest-close': 'warn', block: 'warn'
};

// Navigation: the tab bar, the three parts at the top and the tabs inside a part tick softly.
document.addEventListener?.('click', event => {
  if (event.target?.closest?.('#dock a, #dock button, .services a, .subnav a, .ws-tabs button, .seg button')) haptic('select');
}, { capture: true });

// Switches in the settings and elsewhere.
document.addEventListener?.('change', event => {
  if (['checkbox', 'radio'].includes(event.target?.type) && !event.target.hasAttribute?.('switch')) haptic('select');
});


function currentTheme() {
  const value = readSetting(THEME_KEY, 'auto');
  return ['auto', 'dark', 'light'].includes(value) ? value : 'auto';
}

function applyTheme(value = currentTheme()) {
  document.documentElement?.setAttribute?.('data-theme', value);
  const light = value === 'light' || (value === 'auto' && Boolean(window.matchMedia?.('(prefers-color-scheme: light)').matches));
  document.querySelector('meta[name="theme-color"]')?.setAttribute?.('content', light ? '#f6f5f2' : '#0c0e0d');
}

function settingsSeg(name, options, current) {
  return `<div class="seg" role="radiogroup">${options.map(([value, label]) => `<button role="radio" aria-checked="${value === current}" class="${value === current ? 'on' : ''}" data-action="set-option" data-name="${name}" data-value="${value}">${label}</button>`).join('')}</div>`;
}

// A switch of familiar icons instead of words: [value, label, icon, { wide, caption }]. The label is the
// button's name for screen readers and its tooltip; a wide option shows it next to the icon, a caption
// sits under the icon in a lighter, thinner type; otherwise the icon alone says it (sun, moon).
function iconSeg(name, options, current, captions = false) {
  return `<div class="seg icon-seg ${captions ? 'cap-seg' : ''}" role="radiogroup">${options.map(([value, label, iconName, extra = {}]) => `<button role="radio" aria-checked="${value === current}" class="${value === current ? 'on' : ''} ${extra.wide ? 'wide' : ''}" data-action="set-option" data-name="${name}" data-value="${value}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon(iconName)}${extra.wide ? `<span>${escapeHtml(label)}</span>` : extra.caption ? `<small>${escapeHtml(extra.caption)}</small>` : ''}</button>`).join('')}</div>`;
}

/* «Справка»: sections and short articles from help.js. The index has a search box; an article has the list of
   all articles beside it on a wide screen and the rest of its section under it. */
function helpBlockHtml(block) {
  const [kind, ...rest] = block;
  const list = items => items.map(([iconName, title, text]) => [icon(iconName), escapeHtml(title), escapeHtml(text || '')]);
  if (kind === 'steps') return `<ol class="kb-steps">${list(rest[0]).map(([mark, title, text]) => `<li><span class="kb-step-mark">${mark}</span><span><b>${title}</b>${text ? `<small>${text}</small>` : ''}</span></li>`).join('')}</ol>`;
  if (kind === 'tiles') return `<div class="kb-tiles">${list(rest[0]).map(([mark, title, text]) => `<div class="kb-tile">${mark}<b>${title}</b>${text ? `<small>${text}</small>` : ''}</div>`).join('')}</div>`;
  if (kind === 'flow') return `<div class="kb-flow">${list(rest[0]).map(([mark, title, text]) => `<div class="kb-node">${mark}<b>${title}</b>${text ? `<small>${text}</small>` : ''}</div>`).join(`<i class="kb-arrow">${icon('chevronRight')}</i>`)}</div>`;
  if (kind === 'table') return `<div class="kb-table"><table><thead><tr>${rest[0].map(cell => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${rest[1].map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (kind === 'brand') return `<p class="kb-brand">${brandMark(rest[0])}<span><b>${escapeHtml(rest[1])}</b><small>${escapeHtml(rest[2])}</small></span></p>`;
  if (kind === 'tip') return `<p class="kb-tip">${icon('bulb')}<span>${escapeHtml(rest[0])}</span></p>`;
  if (kind === 'code') return codeBlock(rest[0]);
  if (kind === 'cta') {
    const [target, label, iconName] = rest;
    return target.startsWith('#') ? `<a class="btn btn-primary kb-cta" href="${escapeHtml(target)}">${icon(iconName)} ${escapeHtml(label)}</a>` : `<button class="btn btn-primary kb-cta" data-action="${escapeHtml(target)}">${icon(iconName)} ${escapeHtml(label)}</button>`;
  }
  return `<p class="kb-text">${escapeHtml(rest[0])}</p>`;
}

// What is typed in the search box stays across redraws of the page.
let helpQuery = '';
const helpMatch = (article, query) => String(query || '').toLowerCase().split(/\s+/).filter(Boolean).every(word => helpText(article).includes(word));

// The page help was opened from (a «?» anywhere): «Назад» at the top of help goes back there.
let helpReturn = '';
const helpBackHtml = () => `<a class="kb-close" href="${escapeHtml(helpReturn || '#/feed')}" aria-label="Назад">${icon('chevronLeft')}<span>Назад</span></a>`;

function renderHelp(id) {
  const article = helpById(id);
  const inSection = section => helpArticles.filter(item => item.section === section);
  if (!article) {
    const found = helpArticles.filter(item => helpMatch(item, helpQuery));
    const sections = helpSections.map(section => {
      const items = inSection(section.id);
      const any = items.some(item => found.includes(item));
      return `<section class="kb-sec" data-help-sec ${any ? '' : 'hidden'}><h2>${icon(section.icon)}${escapeHtml(section.title)}</h2><div class="kb-links">${items.map(item => `<a class="kb-link" href="#/help/${item.id}" data-help-text="${escapeHtml(helpText(item))}" ${found.includes(item) ? '' : 'hidden'}><span class="kb-link-mark">${icon(item.icon)}</span><span><b>${escapeHtml(item.title)}</b><small>${escapeHtml(item.lead)}</small></span>${icon('chevronRight')}</a>`).join('')}</div></section>`;
    }).join('');
    return `<div class="page kb-page">${helpBackHtml()}<div class="kb-hero"><span class="kb-mark">${icon('question')}</span><h1>Справка dotop</h1><label class="kb-search">${icon('search')}<input type="search" name="kb-search" value="${escapeHtml(helpQuery)}" placeholder="Поиск: Android, искры, Steam…" aria-label="Поиск по справке" autocomplete="off"></label></div><p class="kb-empty" ${found.length ? 'hidden' : ''}>Ничего не нашлось</p><div class="kb-secs">${sections}</div></div>`;
  }
  const nav = helpSections.map(section => `<div class="kb-group"><b>${icon(section.icon)}${escapeHtml(section.title)}</b>${inSection(section.id).map(item => `<a href="#/help/${item.id}" class="${item.id === article.id ? 'on' : ''}" ${item.id === article.id ? 'aria-current="page"' : ''}>${escapeHtml(item.title)}</a>`).join('')}</div>`).join('');
  const next = inSection(article.section).filter(item => item.id !== article.id);
  const section = helpSections.find(item => item.id === article.section);
  return `<div class="page kb-page">${helpBackHtml()}<div class="kb-layout"><nav class="kb-nav" aria-label="Статьи справки">${nav}</nav><article class="kb-article"><a class="kb-back" href="#/help">${icon('chevronLeft')} Справка · ${escapeHtml(section?.title || '')}</a><span class="kb-art-mark">${icon(article.icon)}</span><h1>${escapeHtml(article.title)}</h1><p class="lead">${escapeHtml(article.lead)}</p>${article.blocks.map(helpBlockHtml).join('')}${next.length ? `<div class="kb-next"><b>Ещё в разделе</b>${next.map(item => `<a class="link-pill" href="#/help/${item.id}">${icon(item.icon)}${escapeHtml(item.title)}</a>`).join('')}</div>` : ''}</article></div></div>`;
}

// Typing filters the list in place, without a redraw, so the cursor stays where it is.
function filterHelp(query) {
  helpQuery = String(query || '');
  let shown = 0;
  main.querySelectorAll('[data-help-sec]').forEach(section => {
    let any = false;
    section.querySelectorAll('.kb-link').forEach(link => {
      const hit = String(helpQuery).toLowerCase().split(/\s+/).filter(Boolean).every(word => link.dataset.helpText.includes(word));
      link.hidden = !hit;
      if (hit) { any = true; shown += 1; }
    });
    section.hidden = !any;
  });
  const empty = main.querySelector('.kb-empty');
  if (empty) empty.hidden = shown > 0;
}

function settingsRow(attrs, iconName, title, hint = '', end = icon('chevronRight')) {
  return `<button class="set-row" ${attrs}><span class="row-mark">${icon(iconName)}</span><span><b>${title}</b>${hint ? `<small>${hint}</small>` : ''}</span>${end}</button>`;
}

function settingsToggle(key, iconName, title, hint, on) {
  return `<label class="toggle-row"><input type="checkbox" data-setting="${key}" ${on ? 'checked' : ''}><span>${icon(iconName)}<b>${title}</b><small>${hint}</small></span><i class="toggle" aria-hidden="true"></i></label>`;
}

function renderSettings() {
  if (online && !me) return `<div class="page narrow">${loginCard('Войди, чтобы настроить аккаунт, уведомления и приватность')}<section class="set-section">${languageFieldHtml()}</section></div>`;
  const person = me || localMe;
  const section = (title, body) => body ? `<section class="set-section"><h2>${title}</h2>${body}</section>` : '';
  const privacy = remote?.account?.privacy || { messages: 'all', comments: 'all', reposts: true };
  const account = online ? [
    settingsRow('data-action="account-sheet"', 'send', 'Вход и почта', remote?.account?.email || 'Почта, Google, Apple, Яндекс ID, GitHub'),
    plusRowHtml(),
    settingsRow('data-action="sparks-sheet"', 'sparkle', 'Искры', `${sparksBalance()} ${plural(sparksBalance(), 'искра', 'искры', 'искр')} · награды за помощь авторам`),
    remote?.config?.codes ? settingsRow('data-action="code-sheet"', 'ticket', 'Бонус-код', 'Ввести код и получить подарок') : '',
    remote?.config?.referrals ? settingsRow('data-action="invite-sheet"', 'gift', 'Пригласить друзей', 'Своя ссылка и награды за друзей') : '',
    remote?.account?.admin ? settingsRow('data-action="admin-open"', 'shield', 'Админка', 'Оплата, функции, бонус-коды, приглашения') : ''
  ].join('') : '';
  const blocked = blockedList();
  const privacyHtml = online ? `<div class="set-field"><b>Кто может писать мне</b>${iconSeg('messages', [['all', 'Все', 'globe', { caption: 'Все' }], ['following', 'Мои подписки', 'users', { caption: 'Подписки' }], ['nobody', 'Никто', 'lock', { caption: 'Никто' }]], privacy.messages, true)}<small>Тот, кто уже написал тебе первым, сможет ответить</small></div><div class="set-field"><b>Кто комментирует мои проекты</b>${iconSeg('comments', [['all', 'Все', 'globe', { caption: 'Все' }], ['following', 'Мои подписки', 'users', { caption: 'Подписки' }]], privacy.comments, true)}</div>${settingsToggle('reposts', 'repost', 'Показывать мои репосты', 'Вкладка «Репосты» в профиле и пометка в ленте у подписчиков', privacy.reposts !== false)}${settingsRow('data-action="blocked-sheet"', 'ban', 'Заблокированные', blocked.length ? `${blocked.length} ${plural(blocked.length, 'человек', 'человека', 'человек')}` : 'Никого')}` : '';
  const notices = online ? settingsRow('data-action="notify-settings"', 'bell', 'Уведомления', pushState.subscribed ? 'Push включены на этом устройстве' : 'Push, тихие часы и что присылать') : '';
  const feed = `${settingsRow('data-action="feed-prefs"', 'sparkle', 'Твоя лента', 'Темы и авторы: больше, меньше или никогда')}${settingsToggle('sound', 'music', 'Звук видео в ленте', 'Видео в ленте начинают играть со звуком', readSetting(SOUND_KEY, '0') === '1')}${settingsToggle('saver', 'download', 'Экономия трафика', 'Видео не играют сами, следующие посты не грузятся заранее', dataSaver)}${settingsRow('data-action="reset-taste"', 'refresh', 'Начать ленту заново', 'Забыть, что лента узнала о тебе', '')}`;
  const look = `${languageFieldHtml()}<div class="set-field"><b>Тема</b>${iconSeg('theme', [['auto', 'Как на устройстве', 'phone', { wide: true }], ['light', 'Светлая тема', 'sun'], ['dark', 'Тёмная тема', 'moon']], currentTheme())}</div>${hapticsSupported() ? settingsToggle('haptics', 'phone', 'Отклик при нажатиях', 'Лёгкая вибрация на лайках, вкладках, отправке и ошибках', hapticsOn) : ''}`;
  const leave = online && me ? `<button class="set-row danger" data-action="logout"><span class="row-mark">${icon('external')}</span><span><b>Выйти из аккаунта</b></span></button>` : '';
  return `<div class="page narrow settings"><h1 class="sr-only">Настройки</h1><button class="set-profile" data-action="edit-profile">${avatar(person, 'lg')}<span><b>${escapeHtml(person.name)}</b><small>@${escapeHtml(person.handle === 'me' ? 'вы' : person.handle)} · Редактировать профиль</small></span>${icon('chevronRight')}</button>${section('Аккаунт', account)}${section('Конфиденциальность', privacyHtml)}${section('Уведомления', notices)}${section('Лента', feed)}${section('Оформление', look)}${section('Приложение', installHtml())}${section('Помощь', settingsRow('data-action="help"', 'question', 'Справка', 'Как всё работает — от А до Я'))}${leave ? `<section class="set-section">${leave}</section>` : ''}</div>`;
}

function rerenderSettings() {
  if (route().section === 'settings') main.innerHTML = renderSettings();
}

async function savePrivacy(patch) {
  if (!remote?.account) return;
  remote.account.privacy = { ...(remote.account.privacy || {}), ...patch };
  try {
    const result = await apiCall('PATCH', '/api/me', { privacy: patch });
    updateUser(result.me);
    toast('Сохранено');
  } catch (error) {
    toast(error.message);
  }
}

// Язык · Language: both names stay readable whichever language is on.
function languageFieldHtml() {
  return `<div class="set-field"><b>Язык · Language</b>${iconSeg('lang', [['ru', 'Русский', 'globe', { wide: true }], ['en', 'English', 'globe', { wide: true }]], uiLang())}</div>`;
}

function chooseSetting(name, value) {
  if (name === 'lang') {
    if (value === uiLang()) return;
    try { storage.setItem(LANG_KEY, value); } catch {}
    location.reload();
    return;
  }
  if (name === 'theme') {
    try { storage.setItem(THEME_KEY, value); } catch {}
    applyTheme(value);
  } else if (name === 'messages' || name === 'comments') savePrivacy({ [name]: value });
  rerenderSettings();
}

function toggleSetting(key, on) {
  if (key === 'reposts') savePrivacy({ reposts: on });
  else if (key === 'saver') {
    dataSaver = on;
    try { storage.setItem(SAVER_KEY, on ? '1' : '0'); } catch {}
  } else if (key === 'haptics') {
    hapticsOn = on;
    try { storage.setItem(HAPTICS_KEY, on ? '1' : '0'); } catch {}
    if (on) haptic('success');
  } else if (key === 'sound') {
    setFeedSound(on);
  }
}

function openAccountSheet() {
  if (!me) return;
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Вход и почта</h2>${accountHtml() || '<p class="fine">Вход по почте и через сервисы на этом сервере не настроен.</p>'}</div>`, { kind: 'account' });
  clearInterval(authResendTimer);
  if (authFlow?.purpose === 'link') authResendTimer = setInterval(tickAuthResend, 1000);
}

function openBlockedSheet() {
  const blocked = blockedList();
  const rows = blocked.map(handle => `<div class="account-row">${icon('ban')}<span><b>@${escapeHtml(handle)}</b></span><button class="btn btn-ghost btn-sm" data-action="block" data-handle="${escapeHtml(handle)}">Разблокировать</button></div>`).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Заблокированные</h2>${rows ? `<div class="blocked-list">${rows}</div>` : '<p class="fine">Никого. Заблокировать можно в меню «…» на посте или в профиле.</p>'}</div>`, { kind: 'blocked' });
}

/* Bonus codes and invitations: rows in «Настройки → Аккаунт» */

function openCodeSheet() {
  if (needLogin('Чтобы ввести бонус-код, войди в аккаунт')) return;
  showDialog(`<div class="sheet-body"><span class="boost-mark">${icon('ticket')}</span><h2 id="modal-title">Бонус-код</h2><p class="lead">Код от dotop, блогера или с мероприятия: доллары на баланс, искры или дни Плюса.</p><form id="code-form" class="form"><input name="code" placeholder="Например, START-7" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" required aria-label="Бонус-код"><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('gift')} Получить</button></form></div>`, { kind: 'code' });
}

async function redeemCode(form, code, submit) {
  if (submit) submit.disabled = true;
  try {
    const result = await apiCall('POST', '/api/codes/redeem', { code });
    if (remote?.account) Object.assign(remote.account, { plusUntil: result.plusUntil, sparks: result.sparks, sparkLog: result.sparkLog, ...(result.plusUntil ? { plusTrial: false } : {}) });
    if (result.reward?.kind === 'cloud') reloadAll({ rerender: false });
    watchPlusEnd();
    closeAnimated();
    haptic('success');
    toast(`Готово: ${result.text}`);
    rerenderSettings();
  } catch (error) {
    formError(form, error.message);
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function openInviteSheet() {
  if (needLogin('Чтобы приглашать друзей, войди в аккаунт')) return;
  showDialog(`<div class="sheet-body invite-sheet"><span class="boost-mark">${icon('gift')}</span><h2 id="modal-title">Пригласить друзей</h2><div class="loading-line big"><span class="dots"><i></i><i></i><i></i></span></div></div>`, { kind: 'invite' });
  try {
    const info = await apiCall('GET', '/api/referrals');
    if (dialogContext?.kind !== 'invite') return;
    const rules = [info.friend ? ['user', 'Другу', `${info.friend} сразу после регистрации`] : null, info.inviter ? ['crown', 'Тебе', `${info.inviter}, когда друг впервые оплатит`] : null].filter(Boolean);
    modal.querySelector('.sheet-body').innerHTML = `<span class="boost-mark">${icon('gift')}</span><h2 id="modal-title">Пригласить друзей</h2>${info.on ? '' : '<p class="test-note">Приглашения сейчас выключены — ссылка заработает, когда их включат.</p>'}<div class="invite-link"><span>${escapeHtml(info.link)}</span><button class="icon-btn" data-action="copy" data-copy="${escapeHtml(info.link)}" aria-label="Скопировать ссылку" title="Скопировать">${icon('doc')}</button>${navigator.share ? `<button class="icon-btn" data-action="invite-share" data-link="${escapeHtml(info.link)}" aria-label="Поделиться" title="Поделиться">${icon('share')}</button>` : ''}</div>${rules.length ? `<div class="invite-rules">${rules.map(([name, who, text]) => `<div>${icon(name)}<span><b>${who}</b><small>${escapeHtml(text)}</small></span></div>`).join('')}</div>` : ''}<div class="invite-stats"><span><b>${info.joined}</b>${plural(info.joined, 'пришёл', 'пришли', 'пришли')}</span><span><b>${info.paid}</b>${plural(info.paid, 'оплатил', 'оплатили', 'оплатили')}</span></div><p class="fine">Ссылка помнит тебя 30 дней. Свои же аккаунты не считаются.</p>`;
  } catch (error) {
    const body = modal.querySelector('.sheet-body');
    if (body && dialogContext?.kind === 'invite') body.innerHTML = `<h2 id="modal-title">Пригласить друзей</h2><p class="form-error">${escapeHtml(error.message)}</p>`;
  }
}

/* «Админка» (#/admin): payment keys and switches, features, bonus codes, invitations, admins. Only for admins;
   the server checks every call (server/admin.mjs). Keys typed here are never shown again, only their last four. */

const adminState = { data: null, loading: false, error: '', checks: {}, at: 0 };
const adminTabs = [['', 'Обзор', 'grid'], ['check', 'Проверка', 'eye'], ['publisher', 'Издатель', 'briefcase'], ['pay', 'Оплата', 'coins'], ['signin', 'Вход', 'key'], ['features', 'Функции', 'gear'], ['codes', 'Бонус-коды', 'ticket'], ['invite', 'Приглашения', 'gift'], ['admins', 'Админы', 'shield']];
const adminKinds = { plus: 'Плюс', promotion: 'Продвижение', cloud: 'Пополнение баланса', sparks: 'Искры', service: 'Услуга' };
const adminStatus = { succeeded: ['ok', 'Оплачен'], pending: ['wait', 'Ждёт'], canceled: ['off', 'Отменён'] };
// How to connect each method, step by step, and where each key comes from: shown on «Админка → Оплата».
const adminGuides = {
  stars: {
    intro: 'Оплата звёздами прямо в Telegram. Нужен один ключ — токен бота.',
    steps: [['Открой @BotFather в Telegram', 'https://t.me/BotFather', '@BotFather'], ['Отправь /mybots и выбери бота — или /newbot, чтобы сделать нового для dotop'], ['Нажми «API Token» и скопируй строку вида 123456789:AAH…'], ['Вставь её в поле ниже и нажми «Сохранить»']],
    keys: { TELEGRAM_BOT_TOKEN: '@BotFather → /mybots → бот → API Token' },
    after: 'Больше ничего не нужно: при первой оплате сервер сам направит бота на dotop. Бот должен быть только для dotop — другой сайт перестанет его слышать.'
  },
  cryptobot: {
    intro: 'Криптовалюта через @CryptoBot в Telegram: USDT, TON, BTC и другие монеты, деньги — на баланс приложения в CryptoBot.',
    steps: [['Открой @CryptoBot и отправь /pay', 'https://t.me/CryptoBot', '@CryptoBot'], ['«Мои приложения» → своё приложение (нет его — «Создать приложение»)'], ['«API-токен» → «Подтвердить» → свой код-пароль → скопируй токен'], ['«Вебхуки» → «Включить вебхуки» → отправь боту адрес ниже'], ['Вставь токен в поле ниже и нажми «Сохранить»']],
    keys: { CRYPTOPAY_TOKEN: '@CryptoBot → /pay → Мои приложения → приложение → API-токен' },
    hook: 'cryptobot',
    after: 'Даже без вебхука оплата засчитается: сервер сам спрашивает CryptoBot раз в пару минут.'
  },
  nowpayments: {
    intro: 'Сотни монет через NOWPayments: покупатель платит на странице счёта, деньги уходят на твой кошелёк. Нужны два ключа.',
    steps: [['Зайди в account.nowpayments.io', 'https://account.nowpayments.io/store-settings', 'NOWPayments'], ['Settings → Payments → Payout wallets → добавь кошелёк, куда придут деньги (например, USDT) — без него счета не создаются'], ['API keys → значок копирования у ключа (или Add new key) → вставь в первое поле'], ['Instant payment notifications → Regenerate → скопируй IPN secret (он виден один раз) → вставь во второе поле'], ['Там же Webhook URL — адрес ниже → Save'], ['Нажми «Сохранить» здесь']],
    keys: { NOWPAYMENTS_API_KEY: 'Settings → Payments → API keys', NOWPAYMENTS_IPN_SECRET: 'Settings → Payments → Instant payment notifications → Regenerate' },
    hook: 'nowpayments',
    after: 'Засчитывается только полная оплата (статус finished).'
  },
  paypal: {
    intro: 'Карта или аккаунт PayPal. Деньги приходят на твой PayPal. Нужны два ключа.',
    steps: [['Зайди в developer.paypal.com своим PayPal', 'https://developer.paypal.com/dashboard/applications/live', 'PayPal Developer'], ['Apps & Credentials → переключатель сверху на Live'], ['Открой своё приложение (нет его — Create App, тип Merchant)'], ['Скопируй Client ID → первое поле; у Secret значок копирования → второе поле'], ['Нажми «Сохранить» здесь']],
    keys: { PAYPAL_CLIENT_ID: 'Apps & Credentials → Live → приложение → Client ID', PAYPAL_CLIENT_SECRET: 'Там же → Secret' },
    after: 'Webhook не нужен. Ключи вкладки Sandbox — только для проверки, деньги с ними не приходят.'
  },
  creem: {
    intro: 'Оплата картой, Apple Pay и Google Pay через Creem. Creem сам продавец и платит налоги — компания не нужна, хватит паспорта. Нужны три ключа.',
    steps: [['Зарегистрируйся на creem.io и пройди проверку магазина', 'https://www.creem.io/dashboard', 'Creem'], ['Товары → New product → «Простой продукт»: название «Баланс dotop», цена $1, One-time, USD — сумму каждой оплаты сервер подставит сам'], ['Скопируй ID товара (prod_…) из ссылки оплаты во второе поле'], ['Настройки → API ключи → Новый API ключ: выключи «Полный доступ», отметь Checkouts — чтение и запись, Products — чтение → скопируй ключ в первое поле', 'https://www.creem.io/dashboard/settings/api-keys', 'Ключи'], ['Настройки → Вебхуки → Новый вебхук: адрес ниже → открой вебхук → «Секретный ключ подписи» → Показать → скопируй в третье поле', 'https://www.creem.io/dashboard/settings/webhooks', 'Вебхуки']],
    keys: { CREEM_API_KEY: 'Настройки → API ключи', CREEM_PRODUCT_ID: 'Товары → товар → ID (prod_…)', CREEM_WEBHOOK_SECRET: 'Настройки → Вебхуки → вебхук → Секретный ключ подписи (whsec_…)' },
    hook: 'creem',
    after: 'Ключи из Test mode — только для проверки: включи для них «Песочница». Сумма от $1.'
  }
};

// How to make the app for each sign-in, step by step: shown on «Админка → Вход». The two addresses to give the
// service — the site and the way back — come from the server, so they are the ones this site answers on.
const signInGuides = {
  google: {
    intro: 'Кнопка «Войти через Google». Нужно приложение OAuth в Google Cloud — бесплатно.',
    steps: [
      ['Открой Google Cloud Console и создай проект (или выбери свой)', 'https://console.cloud.google.com/projectcreate', 'Google Cloud'],
      ['Google Auth Platform → Branding: название dotop, почта поддержки, домен сайта (адрес сайта ниже, без https://)', 'https://console.cloud.google.com/auth/branding', 'Branding'],
      ['Audience → External → «Publish app»: иначе войти смогут только тестовые пользователи', 'https://console.cloud.google.com/auth/audience', 'Audience'],
      ['Clients → Create client → Web application', 'https://console.cloud.google.com/auth/clients/create', 'Create client'],
      ['Authorized JavaScript origins — адрес сайта; Authorized redirect URIs — адрес возврата'],
      ['Create → скопируй Client ID и Client secret в поля ниже']
    ]
  },
  yandex: {
    intro: 'Кнопка «Войти через Яндекс ID». Нужно приложение в Яндекс OAuth — бесплатно.',
    steps: [
      ['Открой Яндекс OAuth → «Создать приложение»', 'https://oauth.yandex.ru/client/new/id', 'Яндекс OAuth'],
      ['Название dotop, иконка, платформа «Веб-сервисы»'],
      ['Redirect URI — адрес возврата; Suggest Hostname — адрес сайта'],
      ['Доступы: «Доступ к адресу электронной почты» и «Доступ к логину, имени и фамилии, полу»'],
      ['«Создать приложение» → скопируй ClientID и Client secret в поля ниже']
    ]
  },
  github: {
    intro: 'Кнопка «Войти через GitHub». Нужно OAuth App в настройках GitHub — бесплатно.',
    steps: [
      ['GitHub → Settings → Developer settings → OAuth Apps → New OAuth App', 'https://github.com/settings/applications/new', 'New OAuth App'],
      ['Application name — dotop; Homepage URL — адрес сайта'],
      ['Authorization callback URL — адрес возврата → Register application'],
      ['Скопируй Client ID; «Generate a new client secret» — и сразу его: GitHub покажет его только раз']
    ]
  }
};

async function loadAdmin() {
  adminState.loading = true;
  adminState.at = Date.now();
  try {
    // The admin's time zone: the visitor counts start their days at this admin's midnight.
    const zone = Intl.DateTimeFormat?.().resolvedOptions?.().timeZone || '';
    adminState.data = await apiCall('GET', `/api/admin${zone ? `?zone=${encodeURIComponent(zone)}` : ''}`);
    adminState.error = '';
  } catch (error) {
    adminState.error = error.message;
  }
  adminState.loading = false;
  rerenderAdmin();
}

function rerenderAdmin() {
  if (route().section !== 'admin') return;
  const scroll = window.scrollY;
  main.innerHTML = renderAdmin(route().page);
  window.scrollTo?.(0, scroll);
}

// Every change goes through here: the server answers with the whole page's data.
async function adminCall(method, path, body, okText = 'Сохранено') {
  try {
    const result = await apiCall(method, path, body);
    if (result.overview) adminState.data = result;
    if (result.check) adminState.checks[result.check.method] = result.check;
    if (okText) toast(okText);
    rerenderAdmin();
    return result;
  } catch (error) {
    toast(error.message);
    rerenderAdmin();
    return null;
  }
}

const adminChip = (kind, text) => `<span class="adm-chip ${kind}">${escapeHtml(text)}</span>`;
const adminToggle = (attrs, title, hint, on, iconName = 'gear') => `<label class="toggle-row"><input type="checkbox" ${attrs} ${on ? 'checked' : ''}><span>${icon(iconName)}<b>${escapeHtml(title)}</b><small>${escapeHtml(hint)}</small></span><i class="toggle" aria-hidden="true"></i></label>`;
const adminDate = time => (time ? new Date(time).toLocaleString(uiLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const rewardKinds = { cloud: ['coins', 'Баланс, $', [1, 5, 10, 25], '$'], sparks: ['sparkle', 'Искры', [100, 500, 1000], 'искр'], plus: ['crown', 'Дни Плюса', [7, 30, 90], 'дн.'] };
function rewardPickHtml(rewards, chosen = 'cloud') {
  const kinds = rewards.filter(item => rewardKinds[item.id]);
  const chips = kinds.map(item => `<label class="adm-kind"><input type="radio" name="kind" value="${item.id}" ${item.id === chosen ? 'checked' : ''}><span>${icon(rewardKinds[item.id][0])}${escapeHtml(item.label)}</span></label>`).join('');
  const presets = kinds.map(item => { const [, , sums, unit] = rewardKinds[item.id]; return `<div class="adm-presets" data-kind="${item.id}">${sums.map(sum => `<button type="button" class="chip" data-action="admin-preset" data-amount="${sum}">${unit === '$' ? `$${sum}` : `${sum} ${unit}`}</button>`).join('')}</div>`; }).join('');
  return `<div class="adm-kinds" role="radiogroup" aria-label="Что даёт">${chips}</div>${presets}`;
}
const rewardSelect = (name, rewards, current) => `<select class="field" name="${name}" aria-label="Награда">${[['', 'Ничего'], ...rewards.map(item => [item.id, item.label])].map(([id, label]) => `<option value="${id}" ${(current?.kind || '') === id ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;

function renderAdmin(tab = '') {
  if (online && !me) return `<div class="page narrow">${loginCard('Войди, чтобы открыть админку')}</div>`;
  if (!remote?.account?.admin) return `<div class="page narrow"><div class="note">${icon('lock')}<p>Это страница для админов dotop.</p></div></div>`;
  const data = adminState.data;
  if (!data) {
    if (!adminState.loading) setTimeout(() => loadAdmin(), 0);
    return `<div class="page narrow">${adminState.error ? `<p class="form-error">${escapeHtml(adminState.error)}</p>` : '<div class="loading-line big"><span class="dots"><i></i><i></i><i></i></span></div>'}</div>`;
  }
  // Shown at once from the last load, and asked again in the background when it is older than half a minute.
  if (!adminState.loading && Date.now() - (adminState.at || 0) > 30000) setTimeout(() => loadAdmin(), 0);
  const current = adminTabs.some(([id]) => id === tab) ? tab : '';
  const held = (data.checks || []).filter(item => item.hidden).length;
  const nav = `<nav class="adm-tabs" aria-label="Разделы админки">${adminTabs.map(([id, label, name]) => `<a href="#/admin${id ? `/${id}` : ''}" class="${id === current ? 'on' : ''}" ${id === current ? 'aria-current="page"' : ''}>${icon(name)}<span>${label}</span>${id === 'check' && held ? `<i class="tab-count">${held}</i>` : ''}</a>`).join('')}</nav>`;
  const body = current === 'check' ? adminChecksHtml(data) : current === 'publisher' ? adminPublisherHtml(data) : current === 'pay' ? adminPayHtml(data) : current === 'signin' ? adminSignInHtml(data) : current === 'features' ? adminFeaturesHtml(data) : current === 'codes' ? adminCodesHtml(data) : current === 'invite' ? adminInviteHtml(data) : current === 'admins' ? adminAdminsHtml(data) : adminOverviewHtml(data);
  return `<div class="page adm-page"><div class="adm-head"><span class="adm-mark">${icon('shield')}</span><h1 class="page-title">Админка</h1><button class="icon-btn" data-action="admin-reload" aria-label="Обновить" title="Обновить">${icon('refresh')}</button></div>${nav}${body}</div>`;
}

// «Проверка»: posts are published at once and checked after. Here are the new posts with a game on Steam and
// the posts reports hid; «Всё верно» keeps one in the feed, «Снять» leaves it to its author only.
function adminChecksHtml(data) {
  const items = data.checks || [];
  const why = item => {
    if (item.reason === 'reports') return `Скрыт после жалоб: ${item.reports}${item.reasons.length ? ` · ${item.reasons.map(key => reportReasons.find(([id]) => id === key)?.[1] || key).join(', ')}` : ''}`;
    if (item.reason === 'duplicate') return `Эту игру раньше опубликовал @${item.other || '—'} — пост скрыт до решения`;
    if (!item.makers.length) return 'Ссылка на игру в Steam, разработчик ещё не известен';
    return item.match ? 'Имя автора есть среди разработчиков в Steam' : 'Имени автора нет среди разработчиков в Steam';
  };
  const rows = items.map(item => `<article class="adm-review ${item.hidden ? 'held' : ''}"><div class="adm-review-head"><a href="#/project/${encodeURIComponent(item.id)}"><b>${escapeHtml(item.title)}</b></a>${item.hidden ? adminChip('wait', 'скрыт') : adminChip('ok', 'в ленте')}</div><small>@${escapeHtml(item.handle)}${item.name ? ` · ${escapeHtml(item.name)}` : ''} · ${adminDate(item.at)}</small><p>${escapeHtml(why(item))}</p>${item.makers.length ? `<p class="fine">В Steam: ${escapeHtml(item.makers.join(', '))}</p>` : ''}${item.appid ? `<a class="ext-link" href="https://store.steampowered.com/app/${encodeURIComponent(item.appid)}/" target="_blank" rel="noopener noreferrer">${icon('external')} Страница в Steam</a>` : ''}<div class="adm-actions"><button class="btn btn-ghost btn-sm" data-action="admin-review" data-id="${escapeHtml(item.id)}" data-decision="ok">${icon('check')} Всё верно</button><button class="btn btn-ghost btn-sm adm-danger" data-action="admin-review" data-id="${escapeHtml(item.id)}" data-decision="remove">${icon('ban')} Снять пост</button></div></article>`).join('');
  return `<section class="adm-card"><h2>Проверка постов</h2><p class="fine">Посты выходят сразу, проверка идёт следом. Сюда попадает каждый новый пост со ссылкой на игру в Steam и каждый пост, скрытый жалобами. Сразу скрывается только повтор: ту же игру раньше опубликовал другой аккаунт.</p>${rows || '<p class="muted-line">Проверять нечего.</p>'}</section>`;
}

function adminOverviewHtml(data) {
  const view = data.overview;
  const mode = data.payments.mode;
  const tiles = [['users', 'Люди', view.users, `+${view.newWeek} за неделю`], ['crown', 'В Плюсе', view.plus, ''], ['coins', 'Оплачено', usd(view.paidUsd), `${view.paidCount} ${plural(view.paidCount, 'платёж', 'платежа', 'платежей')}`], ['clock', 'Ждут оплаты', view.pending, '']];
  const methods = Object.entries(view.byMethod).map(([id, entry]) => `<div class="adm-line"><b>${brandMark(id)}${escapeHtml(data.payments.providers.find(item => item.id === id)?.label || id)}</b><span>${entry.count} · ${usd(entry.usd)}</span></div>`).join('');
  const rows = view.recent.map(item => {
    const [kind, text] = adminStatus[item.status] || ['off', item.status];
    return `<tr><td>${adminDate(item.at)}</td><td>@${escapeHtml(item.handle)}</td><td>${escapeHtml(adminKinds[item.kind] || item.kind)}</td><td>${item.currency === 'USD' ? usd(item.amount) : `${item.amount} ₽`}</td><td>${escapeHtml(data.payments.providers.find(provider => provider.id === item.method)?.label || (item.mode === 'test' ? 'тест' : item.method || '—'))}</td><td>${adminChip(kind, text)}</td></tr>`;
  }).join('');
  const banner = mode === 'live' ? '' : `<a class="adm-banner" href="#/admin/pay">${icon('lock')}<span><b>${mode === 'test' ? 'Оплата в тестовом режиме' : 'Оплата выключена'}</b><small>Добавь ключи хотя бы одного способа — и деньги пойдут по-настоящему</small></span>${icon('chevronRight')}</a>`;
  return `${banner}${adminVisitsHtml(data.visits)}<div class="adm-tiles">${tiles.map(([name, label, value, hint]) => `<div class="adm-tile">${icon(name)}<small>${label}</small><b>${value}</b>${hint ? `<em>${hint}</em>` : ''}</div>`).join('')}</div>${methods ? `<section class="adm-card"><h2>По способам</h2>${methods}</section>` : ''}<section class="adm-card"><h2>Последние платежи</h2>${rows ? `<div class="kb-table adm-table"><table><thead><tr><th>Когда</th><th>Кто</th><th>Что</th><th>Сумма</th><th>Чем</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="fine">Платежей пока нет.</p>'}</section>${data.log.length ? `<section class="adm-card"><h2>Что меняли</h2>${data.log.slice(0, 12).map(item => `<div class="adm-line"><span>${escapeHtml(item.text)}</span><small>@${escapeHtml(item.by)} · ${adminDate(item.at)}</small></div>`).join('')}</section>` : ''}`;
}

// People who came to the site, without bots: today, 7 and 30 days (each person once), a bar a day for 30 days.
function adminVisitsHtml(visits) {
  if (!visits) return '';
  const people = count => `${count} ${plural(count, 'человек', 'человека', 'человек')}`;
  const views = count => `${count} ${plural(count, 'заход', 'захода', 'заходов')}`;
  const today = visits.today;
  const tiles = [
    ['eye', 'Сегодня', today.people, `${views(today.views)} · новых ${today.fresh}`],
    ['users', 'За 7 дней', visits.week, ''],
    ['grid', 'За 30 дней', visits.month, ''],
    ['ban', 'Отсеяно ботов', visits.bots, 'за 30 дней']
  ];
  const top = Math.max(1, ...visits.days.map(day => day.people));
  const dayTime = key => new Date(`${key}T12:00:00`).getTime();
  const bars = visits.days.map(day => `<span class="${day.people ? '' : 'none'}" style="--h:${day.people ? Math.max(4, Math.round(day.people / top * 100)) : 0}%" title="${escapeHtml(`${shortDate(dayTime(day.day))} · ${people(day.people)} · ${views(day.views)}${day.bots ? ` · ботов ${day.bots}` : ''}`)}"><i></i></span>`).join('');
  const why = visits.why.map(item => `<div class="adm-line"><span>${escapeHtml(item.label)}</span><b>${item.count}</b></div>`).join('');
  return `<section class="adm-card adm-visits"><div class="adm-card-head"><h2>Посетители</h2>${today.signed ? `<small>сегодня вошли в аккаунт: ${today.signed}</small>` : ''}</div><div class="adm-tiles">${tiles.map(([name, label, value, hint]) => `<div class="adm-tile">${icon(name)}<small>${label}</small><b>${value}</b>${hint ? `<em>${hint}</em>` : ''}</div>`).join('')}</div><div class="vis-chart" role="img" aria-label="Люди по дням за 30 дней">${bars}</div><div class="vis-axis"><span>${shortDate(dayTime(visits.days[0].day))}</span><span>сегодня</span></div>${why ? `<details class="adm-guide"><summary>${icon('ban')} Кого не посчитали</summary>${why}</details>` : ''}<p class="fine">Считаем людей, а не загрузки страниц: один браузер — один человек в день. Заход засчитывается, когда на странице что-то сделали (тап, клавиша, прокрутка колесом) или пробыли на ней 10 секунд. Поисковые роботы, превью ссылок, скрипты и браузеры под управлением программ не считаются, свои заходы админов — тоже.</p></section>`;
}

function adminPayHtml(data) {
  const pay = data.payments;
  const live = pay.providers.filter(item => item.live).map(item => item.label);
  const head = pay.mode === 'live' ? adminChip('ok', `Настоящая оплата: ${live.join(', ')}`) : pay.mode === 'test' ? adminChip('wait', 'Тестовый режим — нет ключей') : adminChip('off', 'Оплата выключена');
  const how = [['key', 'Возьми ключи', 'по шагам в карточке способа'], ['check', 'Вставь и «Сохранить»', 'сервер сразу проверит их у сервиса'], ['coins', 'Готово', 'при «Работает» способ сразу появится у покупателей']];
  const cards = pay.providers.map(provider => {
    const guide = adminGuides[provider.id] || { steps: [], keys: {} };
    const check = adminState.checks[provider.id];
    const status = provider.live ? adminChip('ok', provider.sandbox ? 'Работает · песочница' : 'Работает') : provider.ready ? adminChip('off', 'Выключен') : adminChip('wait', 'Нет ключей');
    const fromPage = provider.keys.some(key => key.from === 'page');
    const fields = provider.keys.map(key => `<label class="adm-key"><span>${icon('key')}${escapeHtml(key.label)}</span><input class="field" type="password" name="${key.name}" placeholder="${key.set ? `•••• ${escapeHtml(key.tail)} · ${key.from === 'page' ? 'с этой страницы' : 'из AWS'}` : 'вставь сюда'}" autocomplete="off" spellcheck="false" autocapitalize="off">${guide.keys?.[key.name] ? `<small>${escapeHtml(guide.keys[key.name])}</small>` : ''}</label>`).join('');
    const hook = guide.hook ? `<div class="adm-hook"><small>Адрес для webhook — скопируй</small>${codeBlock(pay.hooks[guide.hook])}</div>` : '';
    const steps = `<ol class="adm-steps">${guide.steps.map(([text, url, label]) => `<li><span>${escapeHtml(text)}</span>${url ? externalLink(url, 'link-pill', `${icon('external')}${escapeHtml(label)}`) : ''}</li>`).join('')}</ol>`;
    // While a method is not working its steps stay open; once it works they fold away.
    const howTo = `<details class="adm-guide" ${provider.live ? '' : 'open'}><summary>${icon('question')} Как подключить</summary>${steps}${hook}${guide.after ? `<p class="fine">${escapeHtml(guide.after)}</p>` : ''}</details>`;
    const checkLine = check ? `<p class="adm-check ${check.ok ? 'ok' : 'bad'}">${icon(check.ok ? 'check' : 'close')}<span>${escapeHtml(check.text)}${check.hook && !location.host.endsWith(check.hook) ? ` · webhook бота сейчас ведёт на ${escapeHtml(check.hook)}` : ''}</span></p>` : '';
    return `<section class="adm-card adm-pay"><div class="adm-card-head"><h2>${brandMark(provider.id)}${escapeHtml(provider.label)}</h2>${status}</div>${guide.intro ? `<p class="adm-lead">${escapeHtml(guide.intro)}</p>` : ''}${howTo}<form class="adm-keys" data-admin-keys="${provider.id}">${fields}<div class="adm-actions"><button class="btn btn-primary btn-sm" type="submit">Сохранить</button><button class="btn btn-ghost btn-sm" type="button" data-action="admin-check" data-method="${provider.id}" ${provider.ready ? '' : 'disabled'}>Проверить</button>${fromPage ? `<button class="btn btn-ghost btn-sm" type="button" data-action="admin-clear" data-method="${provider.id}">Убрать ключи</button>` : ''}</div></form>${checkLine}${provider.ready ? adminToggle(`data-admin-toggle="method" data-method="${provider.id}"`, 'Принимать оплату', 'Выключи, чтобы временно не предлагать этот способ при оплате', provider.on, 'coins') : ''}${provider.sandbox !== null ? adminToggle(`data-admin-toggle="sandbox" data-method="${provider.id}"`, 'Песочница', 'Тестовые ключи и тестовая сеть: настоящие деньги не приходят', provider.sandbox, 'bug') : ''}</section>`;
  }).join('');
  return `<div class="adm-intro">${head}<div class="adm-how">${how.map(([name, title, text], index) => `<div><span>${index + 1}</span>${icon(name)}<b>${title}</b><small>${text}</small></div>`).join('')}</div><p class="fine">Ключи хранятся на сервере в зашифрованном виде; здесь видны только последние 4 символа. Покупатель выбирает, чем платить, из всех способов, что «Работает».</p></div>${cards}<section class="adm-card">${adminToggle('data-admin-toggle="test-payments"', 'Тестовые платежи, пока нет ключей', 'Кнопка «Оплатить (тест)» без денег. Как только есть хоть один ключ, оплата настоящая', pay.testPayments, 'lock')}</section>`;
}

function adminFeaturesHtml(data) {
  const icons = { boxes: 'cloud', codes: 'ticket', referrals: 'gift', demoAds: 'megaphone' };
  return `<section class="adm-card">${data.features.map(feature => `${adminToggle(`data-admin-toggle="feature" data-id="${feature.id}"`, feature.label, feature.hint, feature.on, icons[feature.id] || 'gear')}${feature.id === 'boxes' && feature.ready === false ? '<p class="fine adm-under">В AWS ещё не настроен: deploy/aws/boxes-setup.sh</p>' : ''}`).join('')}</section>`;
}

function adminCodesHtml(data) {
  const rows = data.codes.map(item => {
    const used = `${item.uses}${item.maxUses ? ` из ${item.maxUses}` : ''}`;
    const expired = item.expiresAt && item.expiresAt < Date.now();
    return `<div class="adm-code ${item.active && !expired ? '' : 'off'}"><div class="adm-code-main"><button class="adm-code-name" data-action="copy" data-copy="${escapeHtml(item.code)}" title="Скопировать">${escapeHtml(item.code)}${icon('doc')}</button><small>${escapeHtml(item.rewardText)} · ${used} ${plural(item.uses, 'раз', 'раза', 'раз')}${item.expiresAt ? ` · ${expired ? 'истёк' : 'до'} ${shortDate(item.expiresAt)}` : ''}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</small></div><label class="adm-switch" title="${item.active ? 'Выключить' : 'Включить'}"><input type="checkbox" data-admin-toggle="code" data-code="${escapeHtml(item.code)}" ${item.active ? 'checked' : ''} aria-label="Код работает"><i class="toggle" aria-hidden="true"></i></label><button class="icon-btn" data-action="admin-code-delete" data-code="${escapeHtml(item.code)}" aria-label="Удалить код" title="Удалить">${icon('trash')}</button></div>`;
  }).join('');
  const grant = `<form id="admin-grant-form" class="adm-form adm-reward">${rewardPickHtml(data.rewards)}<div class="adm-grid"><label><span>Кому</span><input class="field" name="handle" placeholder="@ник" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><label><span>Сколько</span><input class="field" name="amount" type="number" min="0.01" step="any" value="5" required></label><label><span>За что</span><input class="field" name="note" maxlength="120" placeholder="Например: тест облачного ПК"><small>Видно только в журнале админки</small></label></div><button class="btn btn-grad btn-sm" type="submit">${icon('gift')} Начислить</button></form>`;
  const form = `<form id="admin-code-form" class="adm-form adm-reward">${rewardPickHtml(data.rewards)}<div class="adm-grid"><label><span>Код</span><input class="field" name="code" placeholder="Пусто — придумаем сами" maxlength="32" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><label><span>Сколько</span><input class="field" name="amount" type="number" min="0.01" step="any" value="5" required></label><label><span>Сколько раз</span><input class="field" name="maxUses" type="number" min="0" step="1" value="100"><small>0 — без ограничений</small></label><label><span>Дней действует</span><input class="field" name="days" type="number" min="0" step="1" value="30"><small>0 — бессрочно</small></label><label><span>Заметка</span><input class="field" name="note" maxlength="120" placeholder="Для кого код"></label></div><button class="btn btn-grad btn-sm" type="submit">${icon('plus')} Создать код</button></form>`;
  const off = data.features.find(item => item.id === 'codes')?.on === false ? `<p class="test-note">Бонус-коды выключены в «Функциях» — ввести их сейчас нельзя.</p>` : '';
  return `<section class="adm-card"><h2>Начислить человеку</h2><p class="fine adm-lead">Сразу на аккаунт, без кода: доллары на баланс (облачный ПК, модели ИИ-мира, покупки в dotop), искры или дни Плюса. Человек получит уведомление.</p>${grant}</section>${off}<section class="adm-card"><h2>Новый код</h2>${form}</section><section class="adm-card"><h2>Коды</h2>${rows || '<p class="fine">Кодов пока нет.</p>'}<p class="fine">Каждый человек вводит код один раз: «Настройки → Бонус-код».</p></section>`;
}

function adminInviteHtml(data) {
  const ref = data.referral;
  const top = ref.top.map((person, index) => `<div class="adm-line"><span>${index + 1}. <b>@${escapeHtml(person.handle)}</b></span><small>${person.joined} ${plural(person.joined, 'пришёл', 'пришли', 'пришли')} · ${person.paid} ${plural(person.paid, 'оплатил', 'оплатили', 'оплатили')}</small></div>`).join('');
  const field = (who, label, hint, value) => `<label><span>${label}</span>${rewardSelect(`${who}Kind`, data.rewards, value)}<small>${hint}</small></label><label><span>Сколько</span><input class="field" name="${who}Amount" type="number" min="0" step="any" value="${value?.amount || ''}"></label>`;
  return `<section class="adm-card">${adminToggle('data-admin-toggle="feature" data-id="referrals"', 'Приглашения включены', 'Ссылка /?ref=ник в «Настройки → Пригласить друзей»', ref.on, 'gift')}</section><div class="adm-tiles"><div class="adm-tile">${icon('users')}<small>Пришли по ссылкам</small><b>${ref.joined}</b></div><div class="adm-tile">${icon('coins')}<small>Из них оплатили</small><b>${ref.paid}</b></div></div><section class="adm-card"><h2>Награды</h2><form id="admin-ref-form" class="adm-form"><div class="adm-grid">${field('friend', 'Другу', 'Сразу после регистрации по ссылке', ref.friend)}${field('inviter', 'Пригласившему', 'Когда друг впервые оплатит по-настоящему', ref.inviter)}</div><button class="btn btn-primary btn-sm" type="submit">Сохранить</button></form><p class="fine">Пригласивший получает награду только за оплату друга — так фальшивые аккаунты ничего не дают. Подарок другу лучше давать днями Плюса: искры можно передарить.</p></section>${top ? `<section class="adm-card"><h2>Кто больше всех привёл</h2>${top}</section>` : ''}`;
}

// «Вход»: Google, Yandex ID and GitHub — the app to make with each service, the address to give it, its two keys.
function adminSignInHtml(data) {
  const view = data.signIn;
  if (!view) return '';
  const ready = view.providers.filter(item => item.ready).map(item => item.label);
  const head = ready.length ? adminChip('ok', `На сайте: ${ready.join(', ')}`) : adminChip('wait', 'Пока только ник, почта и пароль');
  const how = [['external', 'Сделай приложение', 'у сервиса, по шагам в карточке'], ['key', 'Вставь два ключа', 'и «Сохранить» — сервер сразу их проверит'], ['user', 'Готово', 'кнопка входа сразу появится на сайте']];
  const cards = view.providers.map(provider => {
    const guide = signInGuides[provider.id] || { steps: [] };
    const check = adminState.checks[`signin-${provider.id}`];
    const status = provider.ready ? adminChip('ok', 'Работает') : provider.keys.some(key => key.set) ? adminChip('wait', 'Нужен второй ключ') : adminChip('wait', 'Нет ключей');
    const fromPage = provider.keys.some(key => key.from === 'page');
    const fields = provider.keys.map(key => `<label class="adm-key"><span>${icon('key')}${escapeHtml(key.label)}</span><input class="field" type="password" name="${key.name}" placeholder="${key.set ? `•••• ${escapeHtml(key.tail)} · ${key.from === 'page' ? 'с этой страницы' : 'из AWS'}` : 'вставь сюда'}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>`).join('');
    const steps = `<ol class="adm-steps">${guide.steps.map(([text, url, label]) => `<li><span>${escapeHtml(text)}</span>${url ? externalLink(url, 'link-pill', `${icon('external')}${escapeHtml(label)}`) : ''}</li>`).join('')}</ol>`;
    const back = `<div class="adm-hook"><small>Адрес сайта</small>${codeBlock(view.origin)}</div><div class="adm-hook"><small>Адрес возврата (redirect / callback URL)</small>${codeBlock(provider.callback)}</div>`;
    const howTo = `<details class="adm-guide" ${provider.ready ? '' : 'open'}><summary>${icon('question')} Как подключить</summary>${steps}${back}</details>`;
    const checkLine = check ? `<p class="adm-check ${check.ok ? 'ok' : 'bad'}">${icon(check.ok ? 'check' : 'close')}<span>${escapeHtml(check.text)}</span></p>` : '';
    return `<section class="adm-card adm-pay"><div class="adm-card-head"><h2>${brandMark(provider.id)}${escapeHtml(provider.label)}</h2>${status}</div>${guide.intro ? `<p class="adm-lead">${escapeHtml(guide.intro)}</p>` : ''}${howTo}<form class="adm-keys" data-admin-signin="${provider.id}">${fields}<div class="adm-actions"><button class="btn btn-primary btn-sm" type="submit">Сохранить</button><button class="btn btn-ghost btn-sm" type="button" data-action="admin-signin-check" data-method="${provider.id}" ${provider.ready ? '' : 'disabled'}>Проверить</button>${fromPage ? `<button class="btn btn-ghost btn-sm" type="button" data-action="admin-signin-clear" data-method="${provider.id}">Убрать ключи</button>` : ''}</div></form>${checkLine}</section>`;
  }).join('');
  return `<div class="adm-intro">${head}<div class="adm-how">${how.map(([name, title, text], index) => `<div><span>${index + 1}</span>${icon(name)}<b>${title}</b><small>${text}</small></div>`).join('')}</div><p class="fine">Ключи хранятся на сервере в зашифрованном виде; здесь видны только последние 4 символа. Вошедший через сервис с той же почтой попадает в свой аккаунт, иначе получает новый.</p></div>${cards}`;
}

function adminAdminsHtml(data) {
  const rows = data.admins.map(person => `<div class="adm-line"><span><b>@${escapeHtml(person.handle)}</b>${person.name ? ` · ${escapeHtml(person.name)}` : ''}</span>${person.locked ? `<small>${icon('lock')} из настроек сервера</small>` : person.handle === me?.handle ? '<small>это ты</small>' : `<button class="btn btn-ghost btn-sm" data-action="admin-remove" data-id="${escapeHtml(person.id)}">Убрать</button>`}</div>`).join('');
  return `<section class="adm-card"><h2>Админы</h2>${rows}<form id="admin-add-form" class="adm-inline"><input class="field" name="handle" placeholder="@ник" autocomplete="off" autocapitalize="off" spellcheck="false" required aria-label="Ник нового админа"><button class="btn btn-primary btn-sm" type="submit">Добавить</button></form><p class="fine">Админ видит оплату, ключи (только последние 4 символа) и может всё менять на этой странице. Админов из ADMIN_HANDLES (AWS → SSM) отсюда убрать нельзя.</p></section>`;
}

async function submitAdmin(form, data, submit) {
  const value = name => String(data.get(name) || '').trim();
  if (submit) submit.disabled = true;
  try {
    if (form.dataset.adminKeys) {
      const method = form.dataset.adminKeys;
      const keys = Object.fromEntries([...data.entries()].map(([name, entry]) => [name, String(entry).trim()]).filter(([, entry]) => entry));
      if (!Object.keys(keys).length) { toast('Вставь хотя бы один ключ'); return; }
      const result = await adminCall('POST', '/api/admin/payments', { method, keys }, '');
      if (result) toast(result.check ? (result.check.ok ? 'Ключи сохранены и работают' : 'Ключи сохранены, но сервис их не принял') : 'Ключи сохранены');
    } else if (form.dataset.adminSignin) {
      const keys = Object.fromEntries([...data.entries()].map(([name, entry]) => [name, String(entry).trim()]).filter(([, entry]) => entry));
      if (!Object.keys(keys).length) { toast('Вставь хотя бы один ключ'); return; }
      const result = await adminCall('POST', '/api/admin/signin', { provider: form.dataset.adminSignin, keys }, '');
      if (result) toast(result.check ? (result.check.ok ? 'Ключи сохранены — вход работает' : 'Ключи сохранены, но сервис их не принял') : 'Ключ сохранён — нужен второй');
    } else if (form.id === 'admin-grant-form') {
      const result = await adminCall('POST', '/api/admin/grant', { handle: value('handle'), kind: value('kind'), amount: Number(value('amount')), note: value('note') }, '');
      if (result?.granted) toast(`@${result.granted.handle}: ${result.granted.text}`);
      // Credited oneself (a test account): the balance on this page catches up at once.
      if (result?.granted && result.granted.handle === me?.handle) await reloadAll({ rerender: false });
    } else if (form.id === 'admin-code-form') {
      const result = await adminCall('POST', '/api/admin/codes', { code: value('code'), kind: value('kind'), amount: Number(value('amount')), maxUses: Number(value('maxUses')), days: Number(value('days')), note: value('note') }, '');
      if (result) toast(`Код ${result.codes[0]?.code || ''} создан`);
    } else if (form.id === 'admin-ref-form') {
      await adminCall('POST', '/api/admin/referral', { friend: { kind: value('friendKind'), amount: Number(value('friendAmount')) }, inviter: { kind: value('inviterKind'), amount: Number(value('inviterAmount')) } });
    } else if (form.id === 'admin-add-form') {
      await adminCall('POST', '/api/admin/admins', { handle: value('handle') }, 'Админ добавлен');
    } else if (form.dataset.adminApp) {
      await adminCall('POST', `/api/admin/applications/${encodeURIComponent(form.dataset.adminApp)}`, { state: value('state'), note: value('note'), requests: value('requests'), notes: value('notes') }, 'Сохранено — автор получил сообщение');
    } else if (form.dataset.adminOrder) {
      await adminCall('POST', `/api/admin/orders/${encodeURIComponent(form.dataset.adminOrder)}`, { state: value('state'), price: value('price'), note: value('note') }, 'Сохранено — автор получил сообщение');
    } else if (form.dataset.adminOffer) {
      await adminCall('POST', `/api/admin/offers/${encodeURIComponent(form.dataset.adminOffer)}`, { price: value('price'), on: data.get('on') === 'on' });
    }
  } finally {
    if (submit) submit.disabled = false;
  }
}

function adminSwitch(changed) {
  const kind = changed.dataset.adminToggle;
  const on = changed.checked;
  if (kind === 'method') adminCall('POST', '/api/admin/payments', { method: changed.dataset.method, on }, on ? 'Способ включён' : 'Способ выключен');
  else if (kind === 'sandbox') adminCall('POST', '/api/admin/payments', { method: changed.dataset.method, sandbox: on });
  else if (kind === 'test-payments') adminCall('POST', '/api/admin/test-payments', { on });
  else if (kind === 'feature') adminCall('POST', '/api/admin/features', { id: changed.dataset.id, on }, on ? 'Включено' : 'Выключено').then(() => reloadAll({ rerender: false }));
  else if (kind === 'code') adminCall('PATCH', `/api/admin/codes/${encodeURIComponent(changed.dataset.code)}`, { active: on }, on ? 'Код работает' : 'Код выключен');
}

async function adminAction(action, target) {
  if (action === 'admin-reload') { adminState.data = null; rerenderAdmin(); }
  else if (action === 'admin-preset') { const field = target.closest('form')?.elements?.amount; if (field) { field.value = target.dataset.amount; field.focus?.(); } }
  else if (action === 'admin-desk-filter') { adminState.deskFilter = target.dataset.id; rerenderAdmin(); }
  else if (action === 'admin-check') {
    target.disabled = true;
    const result = await adminCall('POST', '/api/admin/payments/check', { method: target.dataset.method }, '');
    if (result?.check) toast(result.check.ok ? 'Работает' : 'Не работает — см. ниже');
  } else if (action === 'admin-clear') {
    // Two taps: the first one asks.
    if (target.dataset.armed !== '1') { target.dataset.armed = '1'; target.textContent = 'Точно убрать?'; return; }
    delete adminState.checks[target.dataset.method];
    adminCall('POST', '/api/admin/payments', { method: target.dataset.method, clear: true }, 'Ключи убраны');
  } else if (action === 'admin-signin-check') {
    target.disabled = true;
    const result = await adminCall('POST', '/api/admin/signin/check', { provider: target.dataset.method }, '');
    if (result?.check) toast(result.check.ok ? 'Работает' : 'Не работает — см. ниже');
  } else if (action === 'admin-signin-clear') {
    if (target.dataset.armed !== '1') { target.dataset.armed = '1'; target.textContent = 'Точно убрать?'; return; }
    delete adminState.checks[`signin-${target.dataset.method}`];
    adminCall('POST', '/api/admin/signin', { provider: target.dataset.method, clear: true }, 'Ключи убраны');
  } else if (action === 'admin-code-delete') {
    if (target.dataset.armed !== '1') { target.dataset.armed = '1'; target.classList.add('armed'); target.title = 'Нажми ещё раз, чтобы удалить'; toast('Нажми ещё раз, чтобы удалить'); return; }
    adminCall('DELETE', `/api/admin/codes/${encodeURIComponent(target.dataset.code)}`, null, 'Код удалён');
  } else if (action === 'admin-remove') adminCall('DELETE', `/api/admin/admins/${encodeURIComponent(target.dataset.id)}`, null, 'Админ убран');
  else if (action === 'admin-review') {
    // Taking a post down asks twice; keeping it does not.
    if (target.dataset.decision === 'remove' && target.dataset.armed !== '1') { target.dataset.armed = '1'; target.textContent = 'Точно снять?'; return; }
    target.disabled = true;
    adminCall('POST', `/api/admin/checks/${encodeURIComponent(target.dataset.id)}`, { decision: target.dataset.decision }, target.dataset.decision === 'ok' ? 'Пост в ленте' : 'Пост снят — автор получил уведомление');
  }
}

/* A second layer above the sheet: cropping a picture, choosing what stays in view */

let layer = null;

function openLayer(html, kind) {
  if (!layer) {
    layer = document.createElement('dialog');
    layer.className = 'layer';
    layer.setAttribute('aria-labelledby', 'layer-title');
    document.body.appendChild(layer);
  }
  layer.dataset.kind = kind;
  layer.innerHTML = html;
  if (!layer.open) layer.showModal();
  return layer;
}

function closeLayer() {
  if (layer?.open) layer.close();
}

function loadPicture(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Не получилось открыть картинку'));
    image.src = src;
  });
}

// Drag to move, wheel, slider or two fingers to zoom; "Готово" draws the framed part into a file.
async function openCropper({ file, aspect = 1, round = false, size = 640, title = 'Кадрирование', onDone }) {
  const url = URL.createObjectURL(file);
  let image;
  try { image = await loadPicture(url); } catch (error) { URL.revokeObjectURL(url); toast(error.message); return; }
  const dialog = openLayer(`<div class="crop"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">${escapeHtml(title)}</b><button class="btn btn-grad btn-sm crop-done">Готово</button></div><div class="crop-stage ${round ? 'round' : ''}" style="aspect-ratio:${aspect}"><img class="crop-image" src="${url}" alt="" draggable="false"><i class="crop-grid" aria-hidden="true"></i></div><label class="crop-zoom">${icon('minus')}<input type="range" min="1" max="4" step="0.01" value="1" aria-label="Масштаб">${icon('plus')}</label><p class="fine">Двигай фото пальцем или мышью. Масштаб — ползунком, колёсиком или двумя пальцами.</p></div>`, 'crop');
  const stage = dialog.querySelector('.crop-stage');
  const picture = dialog.querySelector('.crop-image');
  const slider = dialog.querySelector('input[type="range"]');
  const view = { zoom: 1, x: 0, y: 0 };
  const box = () => stage.getBoundingClientRect();
  const base = () => Math.max(box().width / image.naturalWidth, box().height / image.naturalHeight);
  const paint = () => {
    const frame = box();
    const scale = base() * view.zoom;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    view.x = Math.min(0, Math.max(frame.width - width, view.x));
    view.y = Math.min(0, Math.max(frame.height - height, view.y));
    picture.style.width = `${width}px`;
    picture.style.height = `${height}px`;
    picture.style.transform = `translate(${view.x}px, ${view.y}px)`;
    slider.value = String(view.zoom);
  };
  const zoomAt = (zoom, x, y) => {
    const before = base() * view.zoom;
    view.zoom = Math.max(1, Math.min(4, zoom));
    const after = base() * view.zoom;
    view.x = x - (x - view.x) / before * after;
    view.y = y - (y - view.y) / before * after;
    paint();
  };
  requestAnimationFrame(() => {
    const frame = box();
    const scale = base();
    view.x = (frame.width - image.naturalWidth * scale) / 2;
    view.y = (frame.height - image.naturalHeight * scale) / 2;
    paint();
  });
  const pointers = new Map();
  stage.addEventListener('pointerdown', event => {
    stage.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  stage.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.size === 1) {
      view.x += now.x - previous.x;
      view.y += now.y - previous.y;
      pointers.set(event.pointerId, now);
      paint();
      return;
    }
    const [first, second] = [...pointers.values()];
    const before = Math.hypot(first.x - second.x, first.y - second.y) || 1;
    pointers.set(event.pointerId, now);
    const [left, right] = [...pointers.values()];
    const after = Math.hypot(left.x - right.x, left.y - right.y) || 1;
    const frame = box();
    zoomAt(view.zoom * after / before, (left.x + right.x) / 2 - frame.left, (left.y + right.y) / 2 - frame.top);
  });
  const release = event => pointers.delete(event.pointerId);
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const frame = box();
    zoomAt(view.zoom * Math.exp(-event.deltaY * 0.0015), event.clientX - frame.left, event.clientY - frame.top);
  }, { passive: false });
  slider.addEventListener('input', () => { const frame = box(); zoomAt(Number(slider.value), frame.width / 2, frame.height / 2); });
  dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  dialog.querySelector('.crop-done').addEventListener('click', () => {
    const frame = box();
    const scale = base() * view.zoom;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = Math.round(size / aspect);
    canvas.getContext('2d').drawImage(image, -view.x / scale, -view.y / scale, frame.width / scale, frame.height / scale, 0, 0, canvas.width, canvas.height);
    canvasToPhoto(canvas, 0.9).then(blob => {
      closeLayer();
      if (blob) onDone(blob); else toast('Не получилось сохранить кадр');
    });
  });
}

// The visible part of a picture shown with object-fit: cover in a frame of the given ratio,
// in percent of the picture, for a focus point in percent.
function visibleArea(width, height, ratio, focus) {
  const [fx, fy] = focus || [50, 50];
  const own = width / height;
  if (own > ratio) {
    const share = ratio / own;
    return { left: (1 - share) * fx, top: 0, width: share * 100, height: 100 };
  }
  const share = own / ratio;
  return { left: 0, top: (1 - share) * fy, width: 100, height: share * 100 };
}

const feedFrames = [{ ratio: 9 / 16, label: 'В ленте', kind: 'in-feed' }, { ratio: 16 / 10, label: 'На странице поста', kind: 'on-page' }];

// Tap or drag on the picture: that point always stays in view. The bright frame shows what the feed
// shows, the dashed one what the post page shows; the previews below are the real crops.
async function openFocusEditor({ items, index = 0, frames = feedFrames, onChange }) {
  const list = items.filter(item => item.src);
  if (!list.length) return;
  let at = Math.max(0, Math.min(index, list.length - 1));
  const draw = async () => {
    const item = list[at];
    const isVideo = item.type === 'video';
    const media = isVideo ? `<video src="${escapeHtml(item.src)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${escapeHtml(item.src)}" alt="" draggable="false">`;
    const dialog = openLayer(`<div class="crop focus-editor"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Закрыть">${icon('close')}</button><b id="layer-title">Что попадёт в кадр</b><button class="btn btn-grad btn-sm focus-done">Готово</button></div><div class="focus-canvas">${media}${frames.map(frame => `<i class="focus-frame ${frame.kind}"><em>${frame.label}</em></i>`).join('')}<i class="focus-dot" aria-hidden="true"></i></div><div class="focus-previews">${frames.map(frame => `<figure class="${frame.kind}"><div class="focus-preview" style="aspect-ratio:${frame.ratio}">${isVideo ? `<video src="${escapeHtml(item.src)}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${escapeHtml(item.src)}" alt="">`}</div><figcaption>${frame.label}</figcaption></figure>`).join('')}</div><p class="fine">Нажми или веди по фото — эта точка всегда останется в кадре.</p>${list.length > 1 ? `<div class="focus-nav"><button class="btn btn-ghost btn-sm focus-prev" ${at ? '' : 'disabled'}>${icon('chevronLeft')}</button><span>${at + 1} из ${list.length}</span><button class="btn btn-ghost btn-sm focus-next" ${at < list.length - 1 ? '' : 'disabled'}>${icon('chevronRight')}</button></div>` : ''}</div>`, 'focus');
    const canvas = dialog.querySelector('.focus-canvas');
    const element = canvas.querySelector('img, video');
    const size = await new Promise(resolve => {
      const done = () => resolve({ width: element.naturalWidth || element.videoWidth || 1, height: element.naturalHeight || element.videoHeight || 1 });
      if ((element.naturalWidth || element.videoWidth)) done();
      else element.addEventListener(isVideo ? 'loadedmetadata' : 'load', done, { once: true });
    });
    canvas.style.aspectRatio = `${size.width} / ${size.height}`;
    const paint = () => {
      const focus = item.focus || [50, 50];
      frames.forEach((frame, number) => {
        const area = visibleArea(size.width, size.height, frame.ratio, focus);
        const box = canvas.querySelectorAll('.focus-frame')[number];
        Object.assign(box.style, { left: `${area.left}%`, top: `${area.top}%`, width: `${area.width}%`, height: `${area.height}%` });
      });
      Object.assign(canvas.querySelector('.focus-dot').style, { left: `${focus[0]}%`, top: `${focus[1]}%` });
      dialog.querySelectorAll('.focus-preview img, .focus-preview video').forEach(preview => { preview.style.objectPosition = `${focus[0]}% ${focus[1]}%`; });
    };
    paint();
    let dragging = false;
    const place = event => {
      const box = canvas.getBoundingClientRect();
      item.focus = [Math.round(Math.max(0, Math.min(100, (event.clientX - box.left) / box.width * 100))), Math.round(Math.max(0, Math.min(100, (event.clientY - box.top) / box.height * 100)))];
      paint();
    };
    canvas.addEventListener('pointerdown', event => { dragging = true; canvas.setPointerCapture?.(event.pointerId); place(event); });
    canvas.addEventListener('pointermove', event => { if (dragging) place(event); });
    canvas.addEventListener('pointerup', () => { dragging = false; onChange?.(); });
    dialog.querySelector('.focus-done').addEventListener('click', () => { closeLayer(); onChange?.(); });
    dialog.querySelector('.focus-prev')?.addEventListener('click', () => { at -= 1; draw(); });
    dialog.querySelector('.focus-next')?.addEventListener('click', () => { at += 1; draw(); });
  };
  draw();
}

function openMediaFocus(index) {
  const items = publishMedia.map(item => Object.assign(item, { src: item.preview || item.url }));
  openFocusEditor({ items, index, onChange: () => renderPicker() });
}

function openBlockFocus(index) {
  const block = postDraft?.blocks[index];
  if (!block?.ratio) return;
  const [width, height] = block.ratio.split(':').map(Number);
  const item = { type: 'image', src: block.preview || uploadUrl(block.url), focus: block.focus };
  openFocusEditor({ items: [item], frames: [{ ratio: width / height, label: imageRatios[block.ratio], kind: 'in-feed' }], onChange: () => { block.focus = item.focus; rerenderBlock(index); } });
}

/* Notifications: the activity list, web push and installing the app */

const noticeIcons = { views: 'chart', followers: 'users', 'plus-ending': 'crown', 'plus-ended': 'crown', follow: 'user', like: 'up', fork: 'branch', repost: 'repost', comment: 'comment', reply: 'comment', 'comment-like': 'heart', pin: 'pin', update: 'bell', post: 'sparkle', accepted: 'check', tasked: 'sparkle', fixed: 'check', review: 'star', 'task-done': 'code', 'demo-ready': 'play', publisher: 'crown', steam: 'gamepad', tester: 'users', 'test-report': 'check', 'tester-invite': 'sparkle', gift: 'sparkle', 'update-posted': 'bell' };
const pushState = { subscribed: false, checked: false };
const PUSH_ASK_KEY = 'prostim-push-ask';
let workerRegistration = null;

const pushSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof PushManager === 'function' && typeof Notification === 'function';
const isIos = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () => Boolean(window.matchMedia?.('(display-mode: standalone)').matches || (typeof navigator !== 'undefined' && navigator.standalone));

function activityUnread() {
  return online && me ? remote?.activity?.unread || 0 : 0;
}

function bellHtml() {
  if (!online || !me) return '';
  const unread = activityUnread();
  return `<a class="top-bell" href="#/activity" aria-label="Уведомления${unread ? `, новых: ${unread}` : ''}">${icon('bell')}${unread ? `<i class="count-badge">${unread > 99 ? '99+' : unread}</i>` : ''}</a>`;
}

function userById(id) {
  return remote?.users?.find(user => user.id === id) || null;
}

function noticeRowHtml(item) {
  const actor = userById(item.actor) || item.who || null;
  const project = item.projectId ? projectById(item.projectId) : null;
  const href = String(item.url || '#/activity').replace(/^\//, '');
  const kind = noticeIcons[item.type] || 'bell';
  const face = actor ? avatar(actor, 'lg') : `<span class="notice-mark">${icon(kind)}</span>`;
  return `<a class="notice-row ${item.read ? '' : 'unread'}" href="${escapeHtml(href)}"><span class="notice-face">${face}<i class="notice-kind kind-${escapeHtml(item.type)}">${icon(kind)}</i></span><span class="notice-text">${escapeHtml(item.text)}<small>${escapeHtml(timeAgo(item.at) || '')}</small></span>${project ? `<span class="notice-thumb">${scene(project, 0, 'still')}</span>` : ''}</a>`;
}

function renderActivity() {
  if (!online) return `<div class="page narrow">${emptyState('bell', 'Уведомления работают, когда сайт подключён к серверу')}</div>`;
  if (!me) return `<div class="page narrow">${loginCard('Войди, чтобы видеть подписчиков, ответы и обновления проектов')}</div>`;
  const fresh = activity.items.filter(item => !item.read);
  const older = activity.items.filter(item => item.read);
  const list = !activity.loaded ? `<div class="notice-loading">${logoLoaderHtml()}</div>`
    : activity.items.length ? `${fresh.length ? `<h2 class="row-title">Новые</h2>${fresh.map(noticeRowHtml).join('')}` : ''}${older.length ? `<h2 class="row-title">Раньше</h2>${older.map(noticeRowHtml).join('')}` : ''}`
      : emptyState('bell', 'Пока тихо', '<a class="btn btn-ghost" href="#/feed">В ленту</a>', 'Здесь появятся подписчики, ответы, поддержка и обновления проектов, за которыми ты следишь');
  return `<div class="page narrow activity"><h1 class="sr-only">Уведомления</h1><div id="push-banner">${pushBannerHtml()}</div><div class="notice-list">${list}</div></div>`;
}

function pushBannerHtml() {
  if (!online || !me) return '';
  if (!pushSupported()) {
    return isIos() && !isStandalone() ? `<div class="push-banner">${icon('phone')}<span><b>Уведомления на iPhone</b><small>Добавь dotop на экран «Домой» — и ответы будут приходить, даже когда сайт закрыт</small></span><button class="btn btn-ghost btn-sm" data-action="install-app">Как</button></div>` : '';
  }
  if (Notification.permission === 'denied') return `<div class="push-banner muted">${icon('bell')}<span><b>Уведомления запрещены в браузере</b><small>Их можно разрешить в настройках сайта</small></span></div>`;
  if (pushState.subscribed || !pushState.checked) return '';
  return `<div class="push-banner">${icon('bell')}<span><b>Не пропускай ответы</b><small>Комментарии, подписчики и обновления — даже когда сайт закрыт</small></span><button class="btn btn-grad btn-sm" data-action="push-on">Включить</button></div>`;
}

async function registerWorker() {
  if (!canReachServer || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!workerRegistration) {
    try { workerRegistration = await navigator.serviceWorker.register('/sw.js'); } catch { workerRegistration = null; }
    navigator.serviceWorker.addEventListener?.('message', event => {
      if (event.data?.type !== 'open' || !event.data.url) return;
      const url = new URL(event.data.url, location.href);
      if (url.origin === location.origin) location.hash = url.hash || '#/activity';
    });
  }
  return workerRegistration;
}

async function checkPush() {
  if (!pushSupported()) { pushState.checked = true; return; }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    pushState.subscribed = Boolean(await registration?.pushManager?.getSubscription());
  } catch { pushState.subscribed = false; }
  pushState.checked = true;
  const banner = document.querySelector('#push-banner');
  if (banner) banner.innerHTML = pushBannerHtml();
}

async function loadActivity() {
  if (!online || !me || activity.loading) return;
  activity.loading = true;
  try {
    const data = await apiCall('GET', '/api/notifications');
    activity.items = data.items || [];
    if (data.unread) await apiCall('POST', '/api/notifications/read').catch(() => {});
    remote.activity = { unread: 0 };
    navigator.clearAppBadge?.()?.catch?.(() => {});
  } catch (error) {
    toast(error.message);
  }
  activity.loaded = true;
  activity.loading = false;
  if (route().section === 'activity') {
    main.innerHTML = renderActivity();
    renderChrome('activity', route());
  }
  checkPush();
}

function onNotify(data) {
  if (!remote) return;
  remote.activity = { unread: Number(data.unread) || 0 };
  if (route().section === 'activity') loadActivity();
  else renderChrome(document.body.dataset.section || 'feed', route());
}

function urlBase64ToBytes(value) {
  const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

async function enablePush(button = null) {
  if (needLogin('Чтобы получать уведомления, войди в аккаунт')) return false;
  if (!pushSupported()) {
    if (isIos() && !isStandalone()) openInstall(); else toast('Этот браузер не умеет push-уведомления');
    return false;
  }
  if (!remote?.config?.push) { toast('Сервер пока не настроил уведомления'); return false; }
  if (button) button.disabled = true;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast(permission === 'denied' ? 'Уведомления запрещены — их можно разрешить в настройках сайта' : 'Уведомления не включены');
      return false;
    }
    await registerWorker();
    const registration = await navigator.serviceWorker.ready;
    const key = urlBase64ToBytes(remote.config.push);
    let subscription = await registration.pushManager.getSubscription();
    const current = subscription?.options?.applicationServerKey ? new Uint8Array(subscription.options.applicationServerKey) : null;
    if (subscription && current && (current.length !== key.length || current.some((byte, index) => byte !== key[index]))) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ||= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const result = await apiCall('POST', '/api/push/subscribe', { ...subscription.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (remote.account) remote.account.pushDevices = result.devices;
    pushState.subscribed = true;
    pushState.checked = true;
    toast('Уведомления включены 🔔');
    return true;
  } catch (error) {
    toast(error.message || 'Не получилось включить уведомления');
    return false;
  } finally {
    if (button) button.disabled = false;
    refreshPushViews();
  }
}

async function disablePush() {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) {
      const result = await apiCall('POST', '/api/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => null);
      if (result && remote.account) remote.account.pushDevices = result.devices;
      await subscription.unsubscribe();
    }
    pushState.subscribed = false;
    toast('Уведомления на этом устройстве выключены');
  } catch (error) {
    toast(error.message);
  }
  refreshPushViews();
}

function refreshPushViews() {
  const banner = document.querySelector('#push-banner');
  if (banner) banner.innerHTML = pushBannerHtml();
  if (dialogContext?.kind === 'notify') openNotifySettings();
}

// A gentle question at the moment it makes sense (after a comment, a follow, a message), not on arrival.
function maybeAskPush(text) {
  if (!online || !me || !pushSupported() || Notification.permission !== 'default' || pushState.subscribed) return;
  let last = 0;
  try { last = Number(storage.getItem(PUSH_ASK_KEY)) || 0; } catch {}
  if (Date.now() - last < 3 * 864e5) return;
  try { storage.setItem(PUSH_ASK_KEY, String(Date.now())); } catch {}
  document.querySelector('.push-ask')?.remove?.();
  document.body.insertAdjacentHTML?.('beforeend', `<div class="push-ask" role="dialog" aria-label="Уведомления">${icon('bell')}<span>${escapeHtml(text)}</span><button class="btn btn-grad btn-sm" data-action="ask-push-yes">Включить</button><button class="icon-btn" data-action="ask-push-no" aria-label="Не сейчас">${icon('close')}</button></div>`);
  setTimeout(() => document.querySelector('.push-ask')?.remove?.(), 15000);
}

function installHtml() {
  if (isStandalone()) return `<div class="account-row">${icon('phone')}<span><b>Приложение установлено</b><small>dotop открывается с иконки, как обычное приложение</small></span>${icon('check')}</div>`;
  if (installPrompt) return `<button class="plus-row" data-action="install-app"><span class="row-mark">${icon('download')}</span><span><b>Установить приложение</b><small>Иконка на экране, отдельное окно и уведомления</small></span>${icon('chevronRight')}</button>`;
  if (isIos()) return `<div class="install-steps"><b>Как установить на iPhone и iPad</b><ol><li>Открой dotop в Safari</li><li>Нажми ${icon('upload')} «Поделиться» внизу экрана</li><li>Выбери «На экран „Домой“»</li><li>Открой dotop с новой иконки и включи уведомления</li></ol></div>`;
  return `<p class="fine">В Chrome, Edge и Яндекс Браузере: значок установки в адресной строке или меню ⋮ → «Установить приложение». На Android — меню ⋮ → «Добавить на главный экран».</p>`;
}

async function installApp() {
  if (!installPrompt) { openInstall(); return; }
  installPrompt.prompt?.();
  const choice = await installPrompt.userChoice?.catch?.(() => null);
  installPrompt = null;
  if (choice?.outcome === 'accepted') toast('dotop установлен');
  refreshPushViews();
}

function openInstall() {
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Установить dotop</h2>${installHtml()}</div>`, { kind: 'install' });
}

function openNotifySettings() {
  if (needLogin('Чтобы настроить уведомления, войди в аккаунт') || !me) return;
  const prefs = remote?.account?.notify || {};
  const groups = [['messages', 'inbox', 'Сообщения', 'Новые сообщения в чатах'], ['comments', 'comment', 'Комментарии', 'Комментарии, ответы, ♥ и закрепы'], ['likes', 'up', 'Поддержка и репосты', 'Кто поддержал и поделился'], ['follows', 'user', 'Подписчики', 'Новые подписчики'], ['updates', 'bell', 'Обновления', 'Новые проекты авторов и обновления тех проектов, за которыми следишь'], ['stats', 'chart', 'Статистика', 'Когда пост набирает 100, 1 000, 10 000 просмотров и растут подписчики']];
  const toggle = (key, iconName, label, hint, on) => `<label class="toggle-row"><input type="checkbox" data-notify="${key}" ${on ? 'checked' : ''}><span>${icon(iconName)}<b>${label}</b><small>${hint}</small></span><i class="toggle" aria-hidden="true"></i></label>`;
  const toggles = groups.map(([key, iconName, label, hint]) => toggle(key, iconName, label, hint, prefs[key] !== false)).join('') + toggle('quiet', 'clock', 'Тихие часы', 'С 23:00 до 8:00 без push — всё дождётся в списке', prefs.quiet === true);
  let device;
  if (!pushSupported()) device = isIos() && !isStandalone() ? `<p class="fine">На iPhone push приходят только из установленного приложения — смотри ниже, как его поставить.</p>` : `<p class="fine">Этот браузер не умеет push-уведомления. Список уведомлений всё равно работает.</p>`;
  else if (Notification.permission === 'denied') device = `<p class="fine">Уведомления запрещены в настройках браузера для этого сайта. Разреши их там и вернись сюда.</p>`;
  else if (pushState.subscribed) device = `<div class="push-device">${icon('check')}<span><b>Включены на этом устройстве</b><small>Всего устройств с уведомлениями: ${remote?.account?.pushDevices || 1}</small></span></div><div class="push-buttons"><button class="btn btn-ghost btn-sm" data-action="push-test">Проверить</button><button class="btn btn-ghost btn-sm" data-action="push-off">Выключить здесь</button></div>`;
  else device = `<button class="btn btn-grad btn-block" data-action="push-on">${icon('bell')} Включить уведомления</button>`;
  showDialog(`<div class="sheet-body notify-settings"><h2 id="modal-title">Уведомления</h2><section class="account-block"><h3>Это устройство</h3>${device}</section><section class="account-block"><h3>Что присылать</h3>${toggles}</section><section class="account-block"><h3>Приложение</h3>${installHtml()}</section></div>`, { kind: 'notify' });
}

async function saveNotifyPref(key, on) {
  if (!remote?.account) return;
  remote.account.notify = { ...(remote.account.notify || {}), [key]: on };
  try { await apiCall('PATCH', '/api/me', { notify: { [key]: on } }); } catch (error) { toast(error.message); }
}

/* Lists the server keeps for me */

const watchingList = () => online ? remote?.watching || [] : [];
const repostedList = () => online ? remote?.reposted || [] : [];
const blockedList = () => online ? remote?.blocked || [] : [];
const PREFS_KEY = 'prostim-feed-prefs-v1';

function feedPrefs() {
  if (online && me) return remote.feedPrefs ||= emptyFeedPrefs();
  if (!localFeedPrefs) {
    try { localFeedPrefs = cleanFeedPrefs(JSON.parse(storage.getItem(PREFS_KEY) || 'null')); } catch { localFeedPrefs = emptyFeedPrefs(); }
  }
  return localFeedPrefs;
}

function visibleInFeed(project) {
  return Boolean(project) && !project.forkPending && !hiddenLocally.has(project.id) && !blockedList().includes(project.handle) && !hiddenByPrefs(project, feedPrefs());
}

// Posts reposted by people I follow: project id → the first such person.
function repostMap() {
  const map = new Map();
  if (!online) return map;
  for (const project of remote?.projects || []) {
    const by = (project.reposters || []).find(handle => state.follows.includes(handle) && !isMine(handle));
    if (by) map.set(project.id, by);
  }
  return map;
}

/* Project updates and following one project */

// The mark of an update's kind: an icon and a word in the kind's colour, like the tags of Steam's news.
function updateKindHtml(update, long = false) {
  const kind = updateKinds[cleanUpdateKind(update?.kind)];
  return `<span class="update-kind" style="--kind:${kind.color}">${icon(kind.icon)}<span>${long ? kind.label : kind.short}</span></span>`;
}

// The body of an update: the blocks it was written in (in the post's colours and fonts) or, for an old one,
// its text and picture. `limit` cuts a long update short in the list; the rest is on its page.
function updateBodyHtml(update, theme, limit = 0) {
  const fontClass = pageFonts[theme.font] ? `pf-${theme.font}` : '';
  if (update.blocks?.length) {
    const blocks = limit ? update.blocks.slice(0, limit) : update.blocks;
    return `<div class="update-page ${fontClass}" style="${themeVars(theme)}">${pageHtml(blocks)}</div>`;
  }
  return `${update.text ? `<p>${escapeHtml(update.text).replace(/\n/g, '<br>')}</p>` : ''}${uploadUrl(update.image) ? `<img src="${uploadUrl(update.image)}" alt="" loading="lazy">` : ''}`;
}

// What the author can do with an update: edit it, copy it as Steam news, delete it.
function updateToolsHtml(project, update) {
  if (!isMine(project.handle)) return '';
  const pid = escapeHtml(project.id);
  const uid = escapeHtml(update.id);
  return `<span class="update-tools">${online ? `<button class="icon-btn" data-action="edit-update" data-id="${pid}" data-update="${uid}" aria-label="Править обновление" title="Править обновление">${icon('pen')}</button>` : ''}${project.steam?.status && project.steam.status !== 'none' ? `<button class="icon-btn" data-action="copy" data-copy="${escapeHtml(steamNewsText(update, project))}" aria-label="Скопировать как новость Steam" title="Скопировать как новость Steam">${icon('steam')}</button>` : ''}${online ? `<button class="icon-btn" data-action="delete-update" data-id="${pid}" data-update="${uid}" aria-label="Удалить обновление">${icon('trash')}</button>` : ''}</span>`;
}

function updateMetaHtml(update) {
  return `<small>${escapeHtml(timeAgo(update.createdAt) || '')}${update.editedAt ? ' · исправлено' : ''}</small>${update.fromAi ? '<span class="update-ai" title="Написано ИИ в ИИ-мире">ИИ</span>' : ''}`;
}

// The capsule of an update across the top of it, like on Steam: tapping it opens the update's page.
function capsuleHtml(project, update) {
  const src = uploadUrl(update.capsule);
  return src ? `<button class="update-capsule" data-action="open-update" data-id="${escapeHtml(project.id)}" data-update="${escapeHtml(update.id)}" aria-label="Открыть обновление «${escapeHtml(update.title)}»"><img src="${src}" alt="" loading="lazy"></button>` : '';
}

// One update in the post: a major one is a card that opens its own page (with the capsule the author picked,
// if any); a long one shows its start and «Читать полностью»; the rest read whole in place.
function updateRowHtml(project, update, theme) {
  const pid = escapeHtml(project.id);
  const uid = escapeHtml(update.id);
  const version = update.version ? `<span class="update-version">${escapeHtml(update.version)}</span>` : `<span class="update-version dot"></span>`;
  if (update.kind === 'major') {
    const cover = uploadUrl(update.capsule);
    const lead = updateTextFromBlocks(update.blocks || []).split('\n').find(line => line.trim() && line.trim() !== update.title) || update.text?.split('\n')[0] || '';
    return `<article class="update major with-art">${version}<div class="update-body"><button class="update-card" data-action="open-update" data-id="${pid}" data-update="${uid}" style="--kind:${updateKinds.major.color}">${cover ? `<img src="${cover}" alt="" loading="lazy">` : `<span class="update-card-art">${icon('rocket')}</span>`}<span class="update-card-text">${updateKindHtml(update, true)}<b>${escapeHtml(update.title)}</b>${lead ? `<span class="update-card-lead">${escapeHtml(lead.replace(/^•\s*/, '')).slice(0, 220)}</span>` : ''}<span class="update-card-more">Читать обновление ${icon('chevronRight')}</span></span></button><div class="update-line">${updateMetaHtml(update)}</div></div>${updateToolsHtml(project, update)}</article>`;
  }
  const long = updateHasPage(update);
  const more = long ? `<button class="text-link update-more" data-action="open-update" data-id="${pid}" data-update="${uid}">Читать полностью ${icon('chevronRight')}</button>` : '';
  return `<article class="update ${update.capsule ? 'with-art' : ''}">${version}<div class="update-body">${capsuleHtml(project, update)}<div class="update-line">${updateKindHtml(update)}${long ? `<button class="update-title" data-action="open-update" data-id="${pid}" data-update="${uid}">${escapeHtml(update.title)}</button>` : `<b>${escapeHtml(update.title)}</b>`}${updateMetaHtml(update)}</div>${updateBodyHtml(update, theme, long ? 3 : 0)}${more}</div>${updateToolsHtml(project, update)}</article>`;
}

// The updates of a post, newest first. With one, it reads as it is. With more, only the newest shows, its
// lower part under fog and blur with «Ещё»: that opens all the updates on a page of their own
// (#/project/<id>/updates), and each of them opens its own page; back and a swipe come down the same way.
function updatesHtml(project) {
  const mine = isMine(project.handle);
  const list = project.updates || [];
  if (!list.length && !(mine && online)) return '';
  const theme = cleanTheme(project.theme || {});
  const pid = escapeHtml(project.id);
  const others = list.length - 1;
  const first = list.length ? `<div class="update-list">${updateRowHtml(project, list[0], theme)}</div>` : '';
  const shown = !list.length
    ? '<p class="fine">Расскажи, что нового: исправления, небольшое или крупное обновление. Все, кто следит за проектом, получат уведомление.</p>'
    : others > 0
      ? `<div class="updates-fold">${first}<span class="updates-fog" data-action="updates-more" data-id="${pid}" aria-hidden="true"></span><button class="btn updates-more" data-action="updates-more" data-id="${pid}" aria-label="Все обновления: ${list.length}">Ещё <small>+${others}</small>${icon('chevronRight')}</button></div>`
      : first;
  const add = mine && online ? `<button class="icon-btn add-update" data-action="new-update" data-id="${pid}" aria-label="Новое обновление" title="Новое обновление">${icon('plus')}</button>` : '';
  return `<section class="updates"><div class="updates-head"><h3 class="sheet-sub">Обновления${list.length ? ` <span>${list.length}</span>` : ''}${helpLink('ai-post')}</h3>${add}</div>${shown}</section>`;
}

// All the updates of a post on a page of their own, newest first: a row each — the capsule or the kind's
// icon, the kind and version, the title, the start of the text and the date. A row opens that update.
function openUpdatesPage(projectId) {
  const project = projectById(projectId);
  const list = project?.updates || [];
  if (!project) return;
  if (list.length < 2) { openProject(projectId); return; }
  const theme = cleanTheme(project.theme);
  const pid = escapeHtml(project.id);
  const rows = list.map(update => {
    const kind = updateKinds[cleanUpdateKind(update.kind)];
    const cover = uploadUrl(update.capsule);
    const lead = (updateTextFromBlocks(update.blocks || []).split('\n').find(line => line.trim() && line.trim() !== update.title) || update.text?.split('\n')[0] || '').replace(/^•\s*/, '').slice(0, 200);
    return `<button class="upd-row" data-action="open-update" data-id="${pid}" data-update="${escapeHtml(update.id)}" style="--kind:${kind.color}">${cover ? `<img class="upd-thumb" src="${cover}" alt="" loading="lazy">` : `<span class="upd-thumb">${icon(kind.icon)}</span>`}<span class="upd-text"><span class="upd-top">${updateKindHtml(update, update.kind === 'major')}${update.version ? `<b class="upd-version">${escapeHtml(update.version)}</b>` : ''}<small>${escapeHtml(timeAgo(update.createdAt) || '')}</small></span><b class="upd-title">${escapeHtml(update.title)}</b>${lead ? `<span class="upd-lead">${escapeHtml(lead)}</span>` : ''}</span>${icon('chevronRight')}</button>`;
  }).join('');
  showDialog(`<article class="store updates-page ${themeClass(theme)}" style="${themeVars(theme)}"><div class="update-full-head"><button class="update-back" data-action="post-back" data-id="${pid}">${icon('chevronLeft')}<span>${escapeHtml(project.title)}</span></button><h2 id="modal-title" class="store-title">Все обновления <span>${list.length}</span></h2></div><div class="upd-index">${rows}</div><div class="store-foot"><button class="btn btn-ghost btn-block" data-action="post-back" data-id="${pid}">${icon('chevronLeft')} К посту «${escapeHtml(project.title)}»</button></div></article>`, { kind: 'updates-page', id: project.id });
}

// The page of one update, like an update of a game on Steam: the cover across the top, the kind, the title,
// the whole update in the post's colours and fonts, and the way to the post and to the next update.
function openUpdatePage(projectId, updateId) {
  const project = projectById(projectId);
  const list = project?.updates || [];
  const index = list.findIndex(item => item.id === updateId);
  if (!project || index < 0) { if (project) openProject(projectId); return; }
  const update = list[index];
  const theme = cleanTheme(project.theme);
  ensureFonts(fontFamiliesFor({ theme, page: update.blocks || [] }));
  // The capsule across the top is only the one the author picked; the pictures of the update stay where they are.
  const cover = uploadUrl(update.capsule);
  const body = updateBodyHtml(update, theme);
  const pid = escapeHtml(project.id);
  const step = (other, label, iconName, first) => other ? `<button class="update-step" data-action="open-update" data-replace="1" data-id="${pid}" data-update="${escapeHtml(other.id)}">${first ? icon(iconName) : ''}<span><small>${label}</small><b>${escapeHtml(other.title)}</b></span>${first ? '' : icon(iconName)}</button>` : '<span></span>';
  const date = update.createdAt ? new Date(update.createdAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  // Opened from the list of all updates, «back» says where it leads.
  const fromList = projectTrail.length > 1 && projectTrail.at(-1) === location.hash && /\/updates$/.test(projectTrail.at(-2));
  showDialog(`<article class="store update-full ${themeClass(theme)}" style="${themeVars(theme)};--kind:${updateKinds[cleanUpdateKind(update.kind)].color}">${cover ? `<div class="update-hero"><img src="${cover}" alt=""></div>` : ''}<div class="update-full-head"><button class="update-back" data-action="post-back" data-id="${pid}">${icon('chevronLeft')}<span>${escapeHtml(fromList ? 'Все обновления' : project.title)}</span></button>${updateKindHtml(update, true)}<h2 id="modal-title" class="store-title">${escapeHtml(update.title)}</h2><p class="update-full-meta">${update.version ? `<b>${escapeHtml(update.version)}</b>` : ''}<span>${escapeHtml(date)}</span>${update.editedAt ? '<span>исправлено</span>' : ''}${update.fromAi ? '<span class="update-ai" title="Написано ИИ в ИИ-мире">ИИ</span>' : ''}${updateToolsHtml(project, update)}</p></div><div class="store-page update-full-body">${body || '<p class="fine">В обновлении только заголовок.</p>'}</div><nav class="update-steps" aria-label="Другие обновления">${step(list[index + 1], 'Раньше', 'chevronLeft', true)}${step(list[index - 1], 'Позже', 'chevronRight', false)}</nav><div class="store-foot"><button class="btn btn-ghost btn-block" data-action="to-post" data-id="${pid}">${icon('chevronLeft')} К посту «${escapeHtml(project.title)}»</button></div></article>`, { kind: 'update-page', id: project.id, update: update.id });
}

/* Statistics: a post's (#/project/<id>/stats) and the whole account's (#/me/stats), for the author.
   The server counts them (server/analytics.mjs) and gives 7, 28 or 90 days with the period before for the
   arrows. Daily numbers are bars, as on the admin page; retention and followers are smooth curves; where
   viewers are, where they came from, their devices and what they did are rings. Pointing at a bar or a curve
   (or touching it) shows that day in the card's head. */

const statPeriods = [[7, '7 дней'], [28, '28 дней'], [90, '90 дней']];
const statView = { days: 28, post: 'views', account: 'views', data: new Map(), wait: new Map() };
const statCharts = new Map();
let statChartId = 0;

const postStatMetrics = [['views', 'Просмотры'], ['viewers', 'Новые зрители'], ['returns', 'Возвращения'], ['opens', 'Раскрытия'], ['likes', 'Лайки'], ['comments', 'Комментарии'], ['shares', 'Поделились'], ['follows', 'Подписки']];
const accountStatMetrics = [['views', 'Просмотры'], ['viewers', 'Зрители'], ['returns', 'Возвращения'], ['profileViews', 'Просмотры профиля'], ['followersGained', 'Новые подписчики'], ['likes', 'Лайки'], ['comments', 'Комментарии'], ['shares', 'Поделились']];
const statSourceNames = { feed: 'Лента', following: 'Подписки', search: 'Обзор и поиск', profile: 'Профиль', link: 'Ссылки', notice: 'Уведомления', messages: 'Сообщения', other: 'Другое' };
const statSourceOrder = ['feed', 'following', 'search', 'profile', 'link', 'notice', 'messages', 'other'];
const statDeviceNames = { phone: 'Телефон', desktop: 'Компьютер', tablet: 'Планшет' };
const statDeviceOrder = ['phone', 'desktop', 'tablet'];

const statPath = (kind, id) => (kind === 'post' ? `/api/projects/${encodeURIComponent(id)}/stats` : '/api/me/stats');
const statCached = path => statView.data.get(`${path}?days=${statView.days}`)?.stats || null;

function loadStats(path) {
  const key = `${path}?days=${statView.days}`;
  const cached = statView.data.get(key);
  if (cached && Date.now() - cached.at < 60000) return Promise.resolve(cached.stats);
  if (!statView.wait.has(key)) {
    statView.wait.set(key, apiCall('GET', key).then(result => {
      statView.data.set(key, { at: Date.now(), stats: result.stats });
      return result.stats;
    }).finally(() => statView.wait.delete(key)));
  }
  return statView.wait.get(key);
}

function openPostStats(projectId) {
  const project = projectById(projectId);
  if (!project) return;
  if (!online || !me || !(isMine(project.handle) || remote?.account?.admin)) { openProject(projectId); return; }
  const pid = escapeHtml(project.id);
  showDialog(`<article class="store stats-page"><div class="update-full-head"><button class="update-back" data-action="post-back" data-id="${pid}">${icon('chevronLeft')}<span>${escapeHtml(project.title)}</span></button><h2 id="modal-title" class="store-title">Статистика</h2></div><div class="st-page" data-stats-body></div></article>`, { kind: 'post-stats', id: project.id });
  drawStats('post', project.id);
}

function accountStatsHtml() {
  queueMicrotask(() => drawStats('account'));
  return `<div class="st-page" data-account-stats>${statWaitHtml('account', '')}</div>`;
}

// Draws what is cached, or waits for the server and draws again; only while that page is still open.
function drawStats(kind, id = '') {
  const host = kind === 'post'
    ? (modal.open && dialogContext?.kind === 'post-stats' && dialogContext.id === id ? modal.querySelector?.('[data-stats-body]') : null)
    : main.querySelector?.('[data-account-stats]');
  if (!host) return;
  const path = statPath(kind, id);
  const stats = statCached(path);
  if (statCharts.size > 400) statCharts.clear();
  if (stats) {
    host.innerHTML = kind === 'post' ? postStatsBody(projectById(id), stats) : accountStatsBody(stats);
    return;
  }
  host.innerHTML = statWaitHtml(kind, id);
  loadStats(path).then(() => drawStats(kind, id)).catch(error => {
    if (host.isConnected) host.innerHTML = `${statPeriodsHtml(kind, id)}${emptyState('chart', 'Статистика не загрузилась', `<button class="btn btn-ghost" data-action="stat-retry" data-kind="${kind}" data-id="${escapeHtml(id)}">${icon('refresh')} Ещё раз</button>`, error.message)}`;
  });
}

function statWaitHtml(kind, id) {
  return `${statPeriodsHtml(kind, id)}<div class="st-wait">${logoLoaderHtml('Считаем статистику')}</div>`;
}

function statPeriodsHtml(kind, id) {
  return `<div class="st-periods" role="tablist" aria-label="Период">${statPeriods.map(([days, label]) => `<button role="tab" aria-selected="${days === statView.days}" class="${days === statView.days ? 'on' : ''}" data-action="stat-days" data-days="${days}" data-kind="${kind}" data-id="${escapeHtml(id)}">${label}</button>`).join('')}</div>`;
}

/* Numbers */

const statCount = value => number.format(Math.round(Number(value) || 0));
const statShare = (part, whole) => (whole > 0 ? part / whole * 100 : 0);
const statPercent = value => `${(Math.round(value * 10) / 10).toLocaleString(uiLocale())}%`;
function statSeconds(ms) {
  const seconds = (Number(ms) || 0) / 1000;
  if (seconds < 60) return `${(Math.round(seconds * 10) / 10).toLocaleString(uiLocale())} с`;
  return `${Math.floor(seconds / 60)} мин ${Math.round(seconds % 60)} с`;
}
const statDay = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });

// The change against the period before: an arrow and how much, in percent, or in points for a share.
function statDelta(value, before, rate = false) {
  if (!value && !before) return '';
  if (rate) {
    const points = Math.round((value - before) * 10) / 10;
    if (!points) return '<em class="st-delta">без изменений</em>';
    return `<em class="st-delta ${points > 0 ? 'up' : 'down'}">${icon(points > 0 ? 'up' : 'chevronDown')}${points > 0 ? '+' : '−'}${Math.abs(points).toLocaleString(uiLocale())} п.п.</em>`;
  }
  if (!before) return '<em class="st-delta up">новое</em>';
  const change = Math.round((value - before) / before * 100);
  if (!change) return '<em class="st-delta">без изменений</em>';
  return `<em class="st-delta ${change > 0 ? 'up' : 'down'}">${icon(change > 0 ? 'up' : 'chevronDown')}${change > 0 ? '+' : '−'}${number.format(Math.abs(change))}%</em>`;
}

function statTile(iconName, label, value, before, format = statCount, rate = false) {
  return `<div class="st-tile">${icon(iconName)}<small>${label}</small><b>${format(value)}</b>${statDelta(value, before, rate)}</div>`;
}

/* Charts */

// Bars, a day each, like the visitors on the admin page.
function statBarsHtml(series, metric, label) {
  const id = `c${statChartId += 1}`;
  const values = series.map(item => Number(item[metric]) || 0);
  const top = Math.max(1, ...values);
  const sum = values.reduce((total, value) => total + value, 0);
  statCharts.set(id, { rest: [statCount(sum), `${label} за ${statView.days} ${plural(statView.days, 'день', 'дня', 'дней')}`], points: series.map((item, index) => [statCount(values[index]), `${statDay(item.day)} · ${label}`]) });
  const bars = values.map((value, index) => `<span class="st-bar ${value ? '' : 'none'}" data-i="${index}" style="--h:${value ? Math.max(4, Math.round(value / top * 100)) : 0}%"><i></i></span>`).join('');
  const first = series[0]?.day;
  const last = series.at(-1)?.day;
  return `${statHeadHtml(id)}<div class="st-plot st-bars ${series.length > 40 ? 'dense' : ''}" data-chart="${id}" style="--n:${series.length}" role="img" aria-label="${escapeHtml(`${label}: ${statCount(sum)}, больше всего за день — ${statCount(sum ? top : 0)}`)}"><i class="st-top" aria-hidden="true">${statCount(sum ? top : 0)}</i>${bars}</div><div class="st-axis"><span>${first ? statDay(first) : ''}</span><span>${last ? statDay(last) : ''}</span></div>`;
}

function statHeadHtml(id) {
  const [value, label] = statCharts.get(id).rest;
  return `<div class="st-readout" data-readout="${id}"><b>${value}</b><small>${escapeHtml(label)}</small></div>`;
}

// A smooth line through the points that never overshoots them (monotone cubic, Fritsch–Carlson).
function smoothPath(points) {
  const count = points.length;
  const at = value => Math.round(value * 100) / 100;
  if (count < 2) return count ? `M${at(points[0][0])} ${at(points[0][1])}` : '';
  const width = [];
  const slope = [];
  for (let index = 0; index < count - 1; index += 1) {
    width[index] = points[index + 1][0] - points[index][0];
    slope[index] = (points[index + 1][1] - points[index][1]) / width[index];
  }
  const tangent = [slope[0]];
  for (let index = 1; index < count - 1; index += 1) tangent[index] = slope[index - 1] * slope[index] <= 0 ? 0 : (slope[index - 1] + slope[index]) / 2;
  tangent[count - 1] = slope[count - 2];
  for (let index = 0; index < count - 1; index += 1) {
    if (!slope[index]) { tangent[index] = 0; tangent[index + 1] = 0; continue; }
    const left = tangent[index] / slope[index];
    const right = tangent[index + 1] / slope[index];
    const size = left * left + right * right;
    if (size > 9) {
      const scale = 3 / Math.sqrt(size);
      tangent[index] = scale * left * slope[index];
      tangent[index + 1] = scale * right * slope[index];
    }
  }
  let path = `M${at(points[0][0])} ${at(points[0][1])}`;
  for (let index = 0; index < count - 1; index += 1) {
    const step = width[index] / 3;
    path += `C${at(points[index][0] + step)} ${at(points[index][1] + tangent[index] * step)} ${at(points[index + 1][0] - step)} ${at(points[index + 1][1] - tangent[index + 1] * step)} ${at(points[index + 1][0])} ${at(points[index + 1][1])}`;
  }
  return path;
}

// A curve with the area under it. values: numbers; tips: [value, label] for each point; rest: the head's default.
function statCurveHtml(values, tips, rest, { max, floor = 0, axis = [], grid = [] } = {}) {
  const id = `c${statChartId += 1}`;
  statCharts.set(id, { rest, points: tips, curve: true });
  const top = max ?? Math.max(1, ...values);
  const bottom = Math.min(floor, ...values);
  const span = Math.max(1e-9, top - bottom);
  const points = values.map((value, index) => [values.length > 1 ? index / (values.length - 1) * 100 : 50, 4 + (1 - (value - bottom) / span) * 52]);
  const line = smoothPath(points);
  const area = points.length > 1 ? `${line}L100 60L0 60Z` : '';
  const lines = grid.map(([value, label]) => { const y = 4 + (1 - (value - bottom) / span) * 52; return `<i class="st-grid" style="top:${(y / 60 * 100).toFixed(2)}%"><span>${escapeHtml(label)}</span></i>`; }).join('');
  const marks = points.map(([x, y]) => `${x.toFixed(2)},${(y / 60 * 100).toFixed(2)}`).join(' ');
  return `${statHeadHtml(id)}<div class="st-plot st-curve" data-chart="${id}" data-points="${marks}" role="img" aria-label="${escapeHtml(`${rest[1]}: ${rest[0]}`)}">${lines}<svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--viz-1)" stop-opacity=".32"/><stop offset="1" stop-color="var(--viz-1)" stop-opacity="0"/></linearGradient></defs>${area ? `<path class="st-area" d="${area}" fill="url(#${id}-fill)"/>` : ''}<path class="st-line" d="${line}"/></svg><i class="st-cross" aria-hidden="true"></i><i class="st-dot" aria-hidden="true"></i></div>${axis.length ? `<div class="st-axis">${axis.map(label => `<span>${escapeHtml(label)}</span>`).join('')}</div>` : ''}`;
}

// A ring of shares with the list beside it. slices: [{ key, name, count, slot }]; past six the rest is «Другое».
function statRingHtml(title, slices, center) {
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  if (!total) return `<div class="st-ring-card"><h4>${title}</h4><p class="st-none">Появится с первыми зрителями</p></div>`;
  const sorted = slices.filter(slice => slice.count > 0);
  const shown = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((sum, slice) => sum + slice.count, 0);
  if (rest) shown.push({ key: 'rest', name: 'Другое', count: rest, slot: 'other' });
  const gap = shown.length > 1 ? 1.4 : 0;
  let offset = 0;
  const arcs = shown.map(slice => {
    const length = slice.count / total * 100;
    const arc = `<circle cx="21" cy="21" r="15.915" stroke="var(--viz-${slice.slot})" stroke-dasharray="${Math.max(0.01, length - gap).toFixed(2)} ${(100 - Math.max(0.01, length - gap)).toFixed(2)}" stroke-dashoffset="${(-offset - gap / 2).toFixed(2)}"/>`;
    offset += length;
    return arc;
  }).join('');
  const legend = shown.map(slice => `<li><i style="background:var(--viz-${slice.slot})"></i><span>${escapeHtml(slice.name)}</span><b>${statPercent(slice.count / total * 100)}</b><small>${statCount(slice.count)}</small></li>`).join('');
  return `<div class="st-ring-card"><h4>${title}</h4><div class="st-ring"><span class="st-ring-pic"><svg viewBox="0 0 42 42" aria-hidden="true"><g transform="rotate(-90 21 21)">${arcs}</g></svg><span><b>${escapeHtml(center[0])}</b>${center[1] ? `<small>${escapeHtml(center[1])}</small>` : ''}</span></span><ul class="st-legend">${legend}</ul></div></div>`;
}

function regionName(code) {
  if (!code) return 'Не определено';
  try { return new Intl.DisplayNames([uiLocale()], { type: 'region' }).of(code) || code; } catch { return code; }
}
const regionFlag = code => (/^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(letter => 0x1f1a5 + letter.charCodeAt(0))) : '🌐');

function statAudienceHtml(stats, total) {
  const regions = stats.regions.map((item, index) => ({ key: item.key, name: `${regionFlag(item.key)} ${regionName(item.key)}`, count: item.count, slot: index + 1 }));
  const sources = statSourceOrder.map((key, index) => ({ key, name: statSourceNames[key], count: stats.sources.find(item => item.key === key)?.count || 0, slot: index + 1 })).sort((left, right) => right.count - left.count);
  const devices = statDeviceOrder.map((key, index) => ({ key, name: statDeviceNames[key], count: stats.devices.find(item => item.key === key)?.count || 0, slot: index + 1 }));
  const fresh = [{ key: 'new', name: 'Новые зрители', count: total.viewers, slot: 1 }, { key: 'back', name: 'Вернулись', count: total.returns, slot: 2 }];
  const sessions = stats.sources.reduce((sum, item) => sum + item.count, 0);
  const visits = count => [statCount(count), plural(count, 'заход', 'захода', 'заходов')];
  const countries = stats.regions.filter(item => item.key).length;
  return `<section class="st-card"><h3>Зрители</h3><div class="st-rings">${statRingHtml('Новые и вернувшиеся', fresh, visits(total.viewers + total.returns))}${statRingHtml('Регионы', regions, [String(countries), plural(countries, 'страна', 'страны', 'стран')])}${statRingHtml('Откуда пришли', sources, visits(sessions))}${statRingHtml('Устройства', devices, visits(sessions))}</div></section>`;
}

// When viewers come, by the hour of this device's clock.
function statHoursHtml(hours) {
  const shift = Math.round(-new Date().getTimezoneOffset() / 60);
  const local = Array.from({ length: 24 }, (_, hour) => Number(hours[((hour - shift) % 24 + 24) % 24]) || 0);
  const sum = local.reduce((total, value) => total + value, 0);
  if (!sum) return '';
  const peak = local.indexOf(Math.max(...local));
  const span = hour => `${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00`;
  const id = `c${statChartId += 1}`;
  const top = Math.max(1, ...local);
  statCharts.set(id, { rest: [span(peak), 'Чаще всего зрители здесь'], points: local.map((value, hour) => [statCount(value), `Заходы в ${span(hour)}`]) });
  const bars = local.map((value, hour) => `<span class="st-bar ${value ? '' : 'none'} ${hour === peak ? 'peak' : ''}" data-i="${hour}" style="--h:${value ? Math.max(4, Math.round(value / top * 100)) : 0}%"><i></i></span>`).join('');
  return `<section class="st-card"><h3>Когда смотрят</h3>${statHeadHtml(id)}<div class="st-plot st-bars hours" data-chart="${id}" style="--n:24" role="img" aria-label="Чаще всего зрители здесь: ${span(peak)}">${bars}</div><div class="st-axis"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div><p class="st-note">По времени этого устройства</p></section>`;
}

function statChartCardHtml(kind, series, metrics) {
  const current = metrics.some(([key]) => key === statView[kind]) ? statView[kind] : metrics[0][0];
  const label = metrics.find(([key]) => key === current)[1];
  const chips = metrics.map(([key, name]) => `<button class="${key === current ? 'on' : ''}" aria-pressed="${key === current}" data-action="stat-metric" data-kind="${kind}" data-metric="${key}">${name}</button>`).join('');
  return `<section class="st-card"><div class="st-metrics">${chips}</div>${statBarsHtml(series, current, label)}</section>`;
}

function statRowsHtml(rows) {
  return `<ul class="st-rows">${rows.filter(Boolean).map(([iconName, label, value, hint]) => `<li>${icon(iconName)}<span>${label}${hint ? `<small>${hint}</small>` : ''}</span><b>${value}</b></li>`).join('')}</ul>`;
}

function statSinceHtml(since) {
  return `<p class="st-note">${since ? `Считаем с ${statDay(since)} · ` : ''}Свои просмотры и боты не считаются, дни — по всемирному времени (UTC)</p>`;
}

/* The post */

function postStatsBody(project, stats) {
  if (!project) return '';
  const total = stats.total;
  const before = stats.prev;
  const watch = data => (data.views ? data.watchMs / data.views : 0);
  const done = data => statShare(data.completes, data.views);
  const skipped = data => statShare(data.skips, data.impressions);
  const engaged = data => data.likes + data.comments + data.saves + data.shares + data.reposts + data.follows;
  const tiles = [
    statTile('eye', 'Просмотры', total.views, before.views),
    statTile('users', 'Новые зрители', total.viewers, before.viewers),
    statTile('clock', 'Среднее время', watch(total), watch(before), statSeconds),
    statTile('check', 'Досмотрели', done(total), done(before), statPercent, true),
    statTile('refresh', 'Возвращения', total.returns, before.returns),
    statTile('doc', 'Раскрытия поста', total.opens, before.opens),
    statTile('up', 'Лайки', total.likes, before.likes),
    statTile('comment', 'Комментарии', total.comments, before.comments)
  ].join('');
  const retention = stats.retention.length
    ? statCurveHtml(stats.retention, stats.retention.map((value, index) => [statPercent(value), `смотрят на ${index * 10}% поста`]), [statPercent(done(total)), 'досмотрели до конца'], { max: 100, floor: 0, axis: ['начало', 'середина', 'конец'], grid: [[100, '100%'], [50, '50%']] })
    : '<p class="st-none">Кривая появится с первыми просмотрами</p>';
  const attention = statRowsHtml([
    ['eye', 'Показы в ленте', statCount(total.impressions), 'пост был на экране'],
    ['skip', 'Пролистали сразу', statPercent(skipped(total)), `${statCount(total.skips)} — быстрее 1,2 с`],
    ['doc', 'Раскрыли пост', statCount(total.opens), 'открыли целиком'],
    ['refresh', 'Раскрыли ещё раз', statCount(total.reopens), 'те же люди снова'],
    ['repost', 'Вернулись к посту', statCount(total.returns), 'через полчаса и позже'],
    ['play', 'Пересмотрели видео', statCount(total.rewatches), ''],
    ['external', 'Перешли по ссылкам', statCount(total.plays), 'демо, игра, сайт'],
    project.category === 'games' || total.wishlists ? ['steam', 'Добавили в вишлист Steam', statCount(total.wishlists), ''] : null,
    ['eyeOff', 'Скрыли из ленты', statCount(total.hides), '']
  ]);
  const actions = [['likes', 'Лайки', 'up'], ['comments', 'Комментарии', 'comment'], ['saves', 'Сохранения', 'bookmark'], ['shares', 'Поделились', 'share'], ['reposts', 'Репосты', 'repost'], ['follows', 'Подписались', 'user']];
  const ring = statRingHtml('Что делали', actions.map(([key, name], index) => ({ key, name, count: total[key], slot: index + 1 })), [statPercent(statShare(engaged(total), total.views)), '']);
  const life = stats.lifetime;
  const counts = stats.counts;
  const allTime = `<section class="st-card st-life"><h3>За всё время</h3>${statRowsHtml([
    ['eye', 'Просмотры', statCount(life.views), `${statCount(life.impressions)} показов`],
    ['up', 'Лайки', statCount(counts.likes), ''],
    ['bookmark', 'Сохранения', statCount(counts.saves), ''],
    ['comment', 'Комментарии', statCount(counts.comments), ''],
    ['repost', 'Репосты', statCount(counts.reposts), ''],
    ['bell', 'Следят за проектом', statCount(counts.watchers), 'получают обновления']
  ])}</section>`;
  return `${statPeriodsHtml('post', project.id)}<div class="st-tiles">${tiles}</div>${statChartCardHtml('post', stats.series, postStatMetrics)}<div class="st-pair"><section class="st-card"><h3>Удержание</h3>${retention}<div class="st-facts"><span><b>${statSeconds(watch(total))}</b><small>средний просмотр</small></span><span><b>${statPercent(skipped(total))}</b><small>пролистали сразу</small></span></div></section><section class="st-card"><h3>Вовлечённость</h3>${ring}<p class="st-note">Лайки, комментарии, сохранения, репосты и подписки на 100 просмотров</p></section></div><section class="st-card"><h3>Внимание к посту</h3>${attention}</section>${statAudienceHtml(stats, total)}${statHoursHtml(stats.hours)}${allTime}${statSinceHtml(stats.since)}`;
}

/* The account */

function accountStatsBody(stats) {
  const total = stats.total;
  const before = stats.prev;
  const engaged = data => data.likes + data.comments + data.saves + data.shares + data.reposts;
  const rate = data => statShare(engaged(data), data.views);
  const net = total.followersGained - total.followersLost;
  const tiles = [
    statTile('eye', 'Просмотры', total.views, before.views),
    statTile('users', 'Зрители', total.viewers, before.viewers),
    `<div class="st-tile">${icon('user')}<small>Подписчики</small><b>${statCount(total.followers)}</b><em class="st-delta ${net > 0 ? 'up' : net < 0 ? 'down' : ''}">${net ? `${net > 0 ? '+' : '−'}${statCount(Math.abs(net))} за период` : 'без изменений'}</em></div>`,
    statTile('heart', 'Вовлечённость', rate(total), rate(before), statPercent, true),
    statTile('refresh', 'Возвращения', total.returns, before.returns),
    statTile('user', 'Просмотры профиля', total.profileViews, before.profileViews),
    statTile('up', 'Лайки', total.likes, before.likes),
    statTile('comment', 'Комментарии', total.comments, before.comments)
  ].join('');
  const followers = stats.series.map(item => item.followers);
  const curve = statCurveHtml(followers, stats.series.map(item => [statCount(item.followers), `Подписчики на ${statDay(item.day)}${item.followersGained || item.followersLost ? ` · +${item.followersGained} / −${item.followersLost}` : ''}`]), [statCount(total.followers), 'подписчиков сейчас'], { axis: [statDay(stats.series[0].day), statDay(stats.series.at(-1).day)], floor: Math.max(0, Math.min(...followers) - 1) });
  const posts = stats.posts.slice().sort((left, right) => right.views - left.views || right.impressions - left.impressions || (right.createdAt || 0) - (left.createdAt || 0));
  const top = Math.max(1, ...posts.map(item => item.views));
  const rows = posts.map(item => {
    const project = projectById(item.id);
    const done = statShare(item.completes, item.views);
    return `<button class="st-post" data-action="open-stats" data-id="${escapeHtml(item.id)}"><span class="search-thumb">${project ? scene(project, 0, 'still') : ''}</span><span class="st-post-text"><b>${escapeHtml(item.title)}</b><small>${statCount(item.likes)} ${plural(item.likes, 'лайк', 'лайка', 'лайков')} · ${statCount(item.comments)} ${plural(item.comments, 'комментарий', 'комментария', 'комментариев')} · досмотрели ${statPercent(done)}</small><i class="st-post-bar" style="--w:${Math.round(item.views / top * 100)}%"></i></span><em><b>${statCount(item.views)}</b><small>${plural(item.views, 'просмотр', 'просмотра', 'просмотров')}</small></em>${icon('chevronRight')}</button>`;
  }).join('');
  return `${statPeriodsHtml('account', '')}<div class="st-tiles">${tiles}</div>${statChartCardHtml('account', stats.series, accountStatMetrics)}<div class="st-pair"><section class="st-card"><h3>Подписчики</h3>${curve}<div class="st-facts"><span><b>+${statCount(total.followersGained)}</b><small>подписались</small></span><span><b>−${statCount(total.followersLost)}</b><small>отписались</small></span></div></section><section class="st-card"><h3>Вовлечённость</h3>${statRingHtml('Что делали', [['likes', 'Лайки'], ['comments', 'Комментарии'], ['saves', 'Сохранения'], ['shares', 'Поделились'], ['reposts', 'Репосты']].map(([key, name], index) => ({ key, name, count: total[key], slot: index + 1 })), [statPercent(rate(total)), ''])}<p class="st-note">Лайки, комментарии, сохранения и репосты на 100 просмотров</p></section></div>${statAudienceHtml(stats, total)}${statHoursHtml(stats.hours)}<section class="st-card"><h3>Посты за ${statView.days} ${plural(statView.days, 'день', 'дня', 'дней')}</h3>${rows || '<p class="st-none">Опубликуй первый пост — здесь будет видно, как его смотрят</p>'}</section>${statSinceHtml(stats.since)}`;
}

/* Pointing at a chart */

function statPoint(plot, index) {
  const chart = statCharts.get(plot.dataset.chart);
  const head = plot.parentElement?.querySelector?.(`[data-readout="${plot.dataset.chart}"]`);
  if (!chart || !head) return;
  const [value, label] = index === null || !chart.points[index] ? chart.rest : chart.points[index];
  head.querySelector('b').textContent = value;
  head.querySelector('small').textContent = label;
  head.classList.toggle('pointing', index !== null);
  plot.querySelectorAll('.st-bar.on').forEach(bar => bar.classList.remove('on'));
  if (index === null) { plot.classList.remove('pointing'); return; }
  plot.classList.add('pointing');
  if (chart.curve) {
    const [x, y] = (plot.dataset.points || '').split(' ')[index]?.split(',') || [];
    plot.style.setProperty('--x', `${x}%`);
    plot.style.setProperty('--y', `${y}%`);
  } else plot.querySelector(`.st-bar[data-i="${index}"]`)?.classList.add('on');
}

let statPlot = null;
function statPointer(event) {
  const plot = event.target.closest?.('.st-plot');
  if (statPlot && statPlot !== plot) { statPoint(statPlot, null); statPlot = null; }
  if (!plot) return;
  statPlot = plot;
  const chart = statCharts.get(plot.dataset.chart);
  if (!chart) return;
  let index;
  if (chart.curve) {
    const box = plot.getBoundingClientRect();
    const count = chart.points.length;
    index = Math.max(0, Math.min(count - 1, Math.round((event.clientX - box.left) / Math.max(1, box.width) * (count - 1))));
  } else {
    const bar = event.target.closest('.st-bar') || [...plot.querySelectorAll('.st-bar')].find(item => { const box = item.getBoundingClientRect(); return event.clientX >= box.left - 1 && event.clientX <= box.right + 1; });
    if (!bar) return;
    index = Number(bar.dataset.i);
  }
  statPoint(plot, index);
}
document.addEventListener('pointermove', statPointer, { passive: true });
document.addEventListener('pointerdown', statPointer, { passive: true });
document.addEventListener('pointerleave', () => { if (statPlot) { statPoint(statPlot, null); statPlot = null; } });

// «Раньше» and «Позже» on an update's page take the place of the page they were on, so «back» does not walk
// through every update read.
function navigateToUpdate(projectId, updateId, replace = false) {
  const hash = `#/project/${encodeURIComponent(projectId)}/update/${encodeURIComponent(updateId)}`;
  if (replace && route().extra === 'update' && history.replaceState) {
    const ours = projectTrail.at(-1) === location.hash;
    history.replaceState(null, '', hash);
    if (ours) projectTrail[projectTrail.length - 1] = location.hash;
    render(false);
  } else stepInto(hash);
}

function cardUpdateHtml(project) {
  const update = project.updates?.[0];
  if (!update || Date.now() - update.createdAt > 14 * 864e5) return '';
  const major = update.kind === 'major';
  const kind = updateKinds[cleanUpdateKind(update.kind)];
  return `<button class="card-update ${major ? 'major' : ''}" style="--kind:${kind.color}" ${major ? `data-action="open-update" data-update="${escapeHtml(update.id)}"` : 'data-action="open-project"'} data-id="${escapeHtml(project.id)}">${icon(kind.icon)}<span>${major ? `<b>${kind.label}</b> · ` : ''}${update.version ? `<b>${escapeHtml(update.version)}</b> · ` : ''}${escapeHtml(update.title)}</span><small>${escapeHtml(timeAgo(update.createdAt) || '')}</small></button>`;
}

/* The open post: what it is, then what you can do with it — every action signed, the ones you have
   taken coloured — then the details in sections with a title and a frame, then the talk. */

function postActionsHtml(project) {
  const id = escapeHtml(project.id);
  const ring = iconName => `<i class="pact-ico">${icon(iconName)}</i>`;
  const act = (attrs, iconName, label, extra = '') => `<button class="pact ${extra}" ${attrs}>${ring(iconName)}<span>${label}</span></button>`;
  let items;
  if (isMine(project.handle)) {
    items = [
      online || project.handle === 'me' ? act(`data-action="edit-project" data-id="${id}"`, 'pen', 'Изменить') : '',
      online && me ? act(`data-action="post-stats" data-id="${id}"`, 'chart', 'Статистика') : '',
      act(`data-action="share" data-id="${id}"`, 'share', 'Поделиться'),
      online ? act(`data-action="delete-project" data-id="${id}" aria-label="Удалить проект"`, 'trash', 'Удалить', 'danger') : ''
    ];
  } else {
    const voted = state.votes.includes(project.id);
    items = [
      `<button class="pact vote ${voted ? 'on' : ''}" data-action="vote" data-id="${id}" aria-pressed="${voted}" aria-label="${voted ? 'Убрать «Нравится»' : 'Нравится'}">${ring('up')}<span>Нравится</span></button>`,
      act(`data-action="save" data-id="${id}" aria-pressed="${state.saved.includes(project.id)}"`, 'bookmark', state.saved.includes(project.id) ? 'Сохранено' : 'Сохранить', `save ${state.saved.includes(project.id) ? 'on' : ''}`),
      act(`data-action="share" data-id="${id}"`, 'share', 'Поделиться'),
      act(`data-action="post-menu" data-id="${id}"`, 'more', 'Ещё')
    ];
  }
  const list = items.filter(Boolean);
  return `<div class="post-actions" data-post-actions="${id}" style="--n:${list.length}">${list.join('')}</div>`;
}

// After a support is given or taken back, every open action bar of that post shows it at once.
function syncPostActions() {
  document.querySelectorAll?.('[data-post-actions]').forEach(bar => {
    const project = projectById(bar.dataset.postActions);
    if (project) bar.outerHTML = postActionsHtml(project);
  });
}

function postSectionHtml(title, body, hint = '') {
  return body ? `<section class="post-section"><h3>${title}</h3>${hint ? `<p class="post-hint">${hint}</p>` : ''}${body}</section>` : '';
}

function versionsSectionHtml(project) {
  const strip = forkStripHtml(project);
  if (!strip) return '';
  const hint = project.forkOf ? 'Это версия другого проекта: у неё свой автор и свой код.'
    : project.forkable && !isMine(project.handle) ? 'Код открыт. Сделай свою версию: код скачается в твою папку в ИИ-мире, и дальше его можно менять самому или задачами для ИИ.'
      : 'Другие люди продолжают этот проект по-своему.';
  return postSectionHtml('Версии проекта', strip, hint);
}

// Stage, price, platforms and the way it is played first; the rest of the facts and the tags behind «Ещё».
const FACTS_SHOWN = 5;
function aboutSectionHtml(project) {
  const facts = storeFactsHtml(project).map(([iconName, label, value, extra]) => `<span class="pf ${extra}" title="${escapeHtml(label)}">${icon(iconName)}${escapeHtml(value)}</span>`);
  const tags = visibleTags(project).map(tag => `<span class="pf tag">${escapeHtml(tag)}</span>`);
  const pills = [...facts, ...tags];
  if (!pills.length) return '';
  const more = pills.length - FACTS_SHOWN;
  const body = `<div class="post-facts">${pills.map((pill, index) => (index < FACTS_SHOWN ? pill : pill.replace('class="pf', 'class="pf pf-x'))).join('')}${more > 0 ? `<button class="pf pf-more" data-action="facts-more" data-more="${more}" aria-expanded="false">Ещё +${more}</button>` : ''}</div>`;
  return postSectionHtml('О проекте', body);
}

/* Versions: anyone can continue a project whose author opened the code */

function forkStripHtml(project) {
  const id = escapeHtml(project.id);
  const mine = isMine(project.handle);
  const parts = [];
  if (project.forkOf) {
    parts.push(project.forkOf.gone
      ? `<span class="fork-line">${icon('branch')} Версия удалённого проекта</span>`
      : `<button class="fork-line" data-action="open-project" data-id="${escapeHtml(project.forkOf.id)}">${icon('branch')}<span>Версия «${escapeHtml(project.forkOf.title)}»${project.forkOf.handle ? ` <small>@${escapeHtml(project.forkOf.handle)}</small>` : ''}</span></button>`);
  }
  if (project.forks) parts.push(`<button class="fork-count" data-action="fork-versions" data-id="${id}">${icon('branch')} Версий: ${project.forks}</button>`);
  if (online && !mine && project.forkable) {
    parts.push(project.myFork
      ? `<button class="btn btn-ghost btn-sm" data-action="open-project" data-id="${escapeHtml(project.myFork)}">${icon('branch')} Моя версия</button>`
      : `<button class="btn btn-sm fork-btn" data-action="fork" data-id="${id}">${icon('branch')} Своя версия в ИИ-мир</button>`);
  }
  const owner = mine && online && project.forkOf ? `${project.forkPending ? '<p class="fork-hint">В ленте версия появится с первым обновлением — когда в ней будет что-то своё.</p>' : ''}${project.workspaceId ? '' : `<button class="btn btn-ghost btn-sm" data-action="fork-code" data-id="${id}">${icon('download')} Скачать код на компьютер</button>`}` : '';
  return parts.length || owner ? `<div class="fork-strip">${parts.join('')}${owner}</div>` : '';
}

// The user's own computers, from their folders in ИИ-мир.
function myComputers() {
  const seen = new Map();
  for (const workspace of remote?.workspaces || []) {
    if (workspace.role === 'owner' && workspace.device && !seen.has(workspace.device.id)) seen.set(workspace.device.id, workspace.device);
  }
  return [...seen.values()].sort((left, right) => Number(right.online) - Number(left.online));
}

function computerPickHtml() {
  const list = myComputers();
  if (!list.length) return `<p class="fork-note">${icon('code')}<span>Чтобы код скачался к тебе и ИИ мог его менять, <a class="text-link inline" href="#/ai/connect">подключи компьютер в ИИ-мире</a>. Версию можно сделать и без этого — код скачаешь позже со страницы версии.</span></p>`;
  const firstOnline = list.find(device => device.online)?.id || '';
  return `<div class="fork-computers" role="radiogroup" aria-label="Куда скачать код">${list.map(device => `<label class="fork-computer ${device.online ? '' : 'off'}"><input type="radio" name="fork-device" value="${escapeHtml(device.id)}" ${device.id === firstOnline ? 'checked' : ''} ${device.online ? '' : 'disabled'}><span>${icon('code')}<b>${escapeHtml(device.name || 'Компьютер')}</b><small>${device.online ? versionAtLeast(device.version, '0.4.0') ? 'в сети' : 'нужно обновить агент' : 'не в сети'}</small></span></label>`).join('')}<label class="fork-computer"><input type="radio" name="fork-device" value="" ${firstOnline ? '' : 'checked'}><span>${icon('clock')}<b>Потом</b><small>скачаю позже</small></span></label></div>`;
}

function openFork(id) {
  const project = projectById(id);
  if (!project || needLogin('Чтобы сделать свою версию, войди в аккаунт')) return;
  showDialog(`<div class="sheet-body fork-sheet"><span class="fork-mark">${icon('branch')}</span><h2 id="modal-title">Своя версия</h2><p class="hub-hint">«${escapeHtml(project.title)}» — открытый проект @${escapeHtml(project.handle)}. Твоя версия — отдельный пост со ссылкой на оригинал. Код скачается к тебе на компьютер, а дальше его меняешь ты или ИИ по твоим задачам.</p><form id="fork-form" class="form" data-id="${escapeHtml(id)}"><label class="field-label" for="fork-title">Название версии</label><input id="fork-title" name="fork-title" class="field" maxlength="80" value="${escapeHtml(`${project.title} — моя версия`.slice(0, 80))}"><span class="field-label">Куда скачать код</span>${computerPickHtml()}<p class="fine">В ленте версия появится с первым обновлением. У оригинала будет видно, сколько у него версий, а его автор узнает о твоей.</p><p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('branch')} Сделать версию</button></form></div>`, { kind: 'fork', id });
}

async function downloadForkCode(projectId, deviceId, status) {
  status?.('Скачиваем код на компьютер… Это может занять пару минут');
  const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/fork/code`, { deviceId });
  replaceProject(result.project);
  refreshWorkspaces();
  return result;
}

const forkBusy = text => `<span class="spinner" aria-hidden="true"></span> ${escapeHtml(text)}`;

async function submitFork(form) {
  const id = form.dataset.id;
  const button = form.querySelector('button[type="submit"]');
  const error = form.querySelector('.form-error');
  const deviceId = form.querySelector('[name="fork-device"]:checked')?.value || '';
  const status = text => { if (button) button.innerHTML = forkBusy(text); };
  if (button) button.disabled = true;
  if (error) error.textContent = '';
  try {
    status('Создаём версию…');
    const { project } = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/fork`, { title: form.querySelector('[name="fork-title"]')?.value || '' });
    replaceProject(project);
    const parent = projectById(id);
    if (parent) replaceProject({ ...parent, forks: (parent.forks || 0) + (parent.myFork ? 0 : 1), myFork: project.id });
    let codeError = '';
    if (deviceId && !project.workspaceId) {
      try { await downloadForkCode(project.id, deviceId, status); } catch (failure) { codeError = failure.message; }
    }
    navigateToProject(project.id);
    toast(codeError ? `Версия создана, но код не скачался: ${codeError}` : deviceId ? 'Версия готова, код у тебя на компьютере' : 'Версия создана');
  } catch (failure) {
    if (error) error.textContent = failure.message;
    if (button) { button.disabled = false; button.innerHTML = `${icon('branch')} Сделать версию`; }
  }
}

function openForkCode(id) {
  const project = projectById(id);
  if (!project) return;
  showDialog(`<div class="sheet-body fork-sheet"><span class="fork-mark">${icon('download')}</span><h2 id="modal-title">Скачать код</h2><p class="hub-hint">Агент dotop скачает открытый код в новую папку <code>~/prostim-projects</code> и свяжет её с «${escapeHtml(project.title)}». Ничего не запускается.</p><form id="fork-code-form" class="form" data-id="${escapeHtml(id)}"><span class="field-label">На какой компьютер</span>${computerPickHtml()}<p class="form-error" role="alert"></p><button class="btn btn-grad btn-block" type="submit">${icon('download')} Скачать</button></form></div>`, { kind: 'fork', id });
}

async function submitForkCode(form) {
  const button = form.querySelector('button[type="submit"]');
  const error = form.querySelector('.form-error');
  const deviceId = form.querySelector('[name="fork-device"]:checked')?.value || '';
  if (!deviceId) { if (error) error.textContent = 'Выбери компьютер в сети'; return; }
  if (button) button.disabled = true;
  try {
    await downloadForkCode(form.dataset.id, deviceId, text => { if (button) button.innerHTML = forkBusy(text); });
    openProject(form.dataset.id);
    toast('Код скачан и связан с версией');
  } catch (failure) {
    if (error) error.textContent = failure.message;
    if (button) { button.disabled = false; button.innerHTML = `${icon('download')} Скачать`; }
  }
}

function openForkVersions(id) {
  const project = projectById(id);
  const list = projects().filter(item => item.forkOf?.id === id);
  const rows = list.map(item => `<button class="set-row" data-action="open-project" data-id="${escapeHtml(item.id)}">${avatar(userByHandle(item.handle) || item)}<span><b>${escapeHtml(item.title)}</b><small>@${escapeHtml(item.handle)}${item.forkPending ? ' · пока без обновлений' : item.lastUpdateAt ? ` · обновлена ${timeAgo(item.lastUpdateAt)}` : ''}</small></span>${icon('chevronRight')}</button>`).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Версии «${escapeHtml(project?.title || '')}»</h2><p class="hub-hint">Люди продолжают этот проект по-своему: каждая версия — отдельный пост со своим кодом.</p>${rows || '<p class="muted-line">Версий пока нет</p>'}</div>`, { kind: 'fork-versions', id });
}

function watchButton(project) {
  if (!online || isMine(project.handle)) return '';
  const on = watchingList().includes(project.id);
  return `<button class="btn btn-ghost watch-btn ${on ? 'on' : ''}" data-action="watch" data-id="${escapeHtml(project.id)}" aria-pressed="${on}">${icon('bell')} ${on ? 'Следишь' : 'Следить'}</button>`;
}

async function toggleWatch(id, button) {
  if (needLogin('Чтобы следить за обновлениями, войди в аккаунт')) return;
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/watch`);
    remote.watching = result.watching ? [...new Set([...(remote.watching || []), id])] : (remote.watching || []).filter(item => item !== id);
    const project = projectById(id);
    if (project) project.watchers = result.watchers;
    toast(result.watching ? 'Пришлём уведомление о каждом обновлении' : 'Больше не следишь за проектом');
    if (result.watching) maybeAskPush('Сообщать об обновлениях проекта?');
    if (dialogContext?.kind === 'project' && dialogContext.id === id) openProject(id);
    else if (dialogContext?.kind === 'post-menu') closeDialog();
    else if (button?.isConnected) button.innerHTML = `${icon('bell')} ${result.watching ? 'Следишь' : 'Следить'}`;
  } catch (error) {
    toast(error.message);
  }
}

// The author's update: its kind, version and title, and the body in the same blocks as the page of the post —
// headings, text, pictures, lists, quotes, buttons — in the post's colours, so it reads like the AI's.
function openUpdateForm(id, draft = null) {
  const project = projectById(id);
  if (!project) return;
  const edit = Boolean(draft?.id);
  // An old update without blocks becomes blocks: its text and its picture.
  const blocks = draft?.blocks?.length
    ? draft.blocks.map(block => ({ ...block, ...(block.items ? { items: [...block.items] } : {}) }))
    : [{ type: 'text', text: draft?.text || '' }, ...(uploadUrl(draft?.image) ? [{ type: 'image', url: draft.image }] : [])];
  postDraft = { update: true, blocks, theme: cleanTheme(project.theme || {}), selected: -1, links: [] };
  const kind = cleanUpdateKind(draft?.kind || (draft?.taskId ? 'small' : 'regular'));
  const kinds = Object.entries(updateKinds).map(([key, item]) => `<label class="kind-pick" style="--kind:${item.color}"><input type="radio" name="kind" value="${key}" ${key === kind ? 'checked' : ''}><span>${icon(item.icon)}${item.label}</span></label>`).join('');
  updateCapsule = { url: uploadUrl(draft?.capsule) ? draft.capsule : '', uploading: false };
  const capsuleField = `<div class="capsule-field"><label class="toggle-row capsule-toggle"><input type="checkbox" name="capsule-on" ${updateCapsule.url ? 'checked' : ''}><span>${icon('image')}<b>Капсула</b><small>Своя картинка над обновлением, ${CAPSULE_WIDTH}×${CAPSULE_HEIGHT} — как в Steam</small></span><i class="toggle" aria-hidden="true"></i></label><div class="capsule-pick" ${updateCapsule.url ? '' : 'hidden'}>${capsuleBoxHtml()}<input type="file" class="capsule-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden></div></div>`;
  showDialog(`<div class="sheet-body update-editor"><h2 id="modal-title">${edit ? 'Правка обновления' : 'Обновление'} «${escapeHtml(project.title)}»</h2>${draft?.taskId && !edit ? `<p class="hub-hint">${icon('sparkle')} Черновик из задачи ИИ: проверь и поправь перед публикацией.</p>` : ''}<form id="update-form" class="form" data-id="${escapeHtml(id)}" data-update-id="${edit ? escapeHtml(draft.id) : ''}" data-task="${escapeHtml(edit ? '' : draft?.taskId || '')}"><div class="kind-picks" role="radiogroup" aria-label="Вид обновления">${kinds}</div><p class="fine kind-hint">Крупное обновление открывается своей страницей — как в Steam.</p>${capsuleField}<div class="update-fields"><input class="field" name="version" maxlength="24" placeholder="Версия" aria-label="Версия" value="${escapeHtml(draft?.version || '')}"><input class="field" name="title" maxlength="100" placeholder="Что нового — коротко" aria-label="Что нового" required value="${escapeHtml(draft?.title || '')}"></div><div class="pe-host"></div><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">${icon(edit ? 'check' : 'send')} ${edit ? 'Сохранить' : 'Опубликовать обновление'}</button><p class="fine">${edit ? 'Изменения увидят все, кто откроет пост.' : `Уведомление получат все, кто следит за проектом${project.watchers ? ` — сейчас их ${project.watchers}` : ''}.`} Можно попросить и ИИ в чате проекта: он соберёт обновление с картинками сам.</p></form></div>`, { kind: 'update', id });
  renderPageEditor();
  const field = modal.querySelector('.capsule-field');
  field.querySelector('[name="capsule-on"]').addEventListener('change', event => {
    field.querySelector('.capsule-pick').hidden = !event.target.checked;
    if (event.target.checked && !updateCapsule.url) field.querySelector('.capsule-file').click();
  });
  field.querySelector('.capsule-file').addEventListener('change', event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) pickCapsule(file);
  });
}

// The capsule being picked in the update form: its uploaded picture and whether it is still on its way.
let updateCapsule = null;

function capsuleBoxHtml() {
  const src = uploadUrl(updateCapsule?.url);
  return `<button type="button" class="capsule-box ${src ? 'has' : ''}" data-action="pick-capsule" ${updateCapsule?.uploading ? 'disabled' : ''}>${src ? `<img src="${src}" alt="Капсула">` : ''}<span class="capsule-cta">${icon(updateCapsule?.uploading ? 'upload' : 'image')}<span>${updateCapsule?.uploading ? 'Загружаем…' : src ? 'Заменить' : 'Выбрать картинку'}</span></span></button>`;
}

function redrawCapsule() {
  const box = modal.querySelector('.capsule-box');
  if (box) box.outerHTML = capsuleBoxHtml();
}

// The picture is cut to the capsule's frame first (1232×706), then uploaded as the author's own.
function pickCapsule(file) {
  if (!/^image\//.test(file.type)) { toast('Нужна картинка: PNG, JPEG, WebP или GIF'); return; }
  openCropper({ file, aspect: CAPSULE_WIDTH / CAPSULE_HEIGHT, size: CAPSULE_WIDTH, title: 'Капсула обновления', onDone: async blob => {
    if (!updateCapsule) return;
    updateCapsule.uploading = true;
    redrawCapsule();
    try {
      updateCapsule.url = await uploadBlob(blob, 'image');
    } catch (error) {
      toast(error.message);
    }
    updateCapsule.uploading = false;
    redrawCapsule();
  } });
}

async function deleteUpdate(id, updateId) {
  if (!askConfirm('Удалить это обновление?')) return;
  try {
    replaceProject((await apiCall('DELETE', `/api/projects/${encodeURIComponent(id)}/updates/${encodeURIComponent(updateId)}`)).project);
    openProject(id);
  } catch (error) {
    toast(error.message);
  }
}

/* Menus: a post and a person */

function menuItem(action, iconName, label, extra = '', danger = false) {
  return `<button class="menu-item ${danger ? 'danger' : ''}" data-action="${action}" ${extra}>${icon(iconName)}<span>${label}</span></button>`;
}

// The post's main button (play, open the site, Steam) as a round copy at the bottom right once it scrolled away.
function floatPostCta() {
  const cta = modal.querySelector?.('.store-cta');
  const away = Boolean(cta && cta.getBoundingClientRect().bottom < 0);
  let copy = modal.querySelector?.('.cta-float');
  if (away && !copy && cta.cloneNode) {
    copy = cta.cloneNode(true);
    copy.className = `${cta.className.replace('store-cta', '')} cta-float`;
    copy.setAttribute('aria-label', cta.textContent.trim());
    copy.querySelectorAll('small').forEach(node => node.remove());
    modal.appendChild(copy);
  } else if (!away && copy) copy.remove();
}

function openPostMenu(id) {
  const project = projectById(id);
  if (!project) return;
  const mine = isMine(project.handle);
  const pid = escapeHtml(id);
  const handle = escapeHtml(project.handle);
  const topics = [[`cat:${project.category}`, categoryNames[project.category]], ...visibleTags(project).slice(0, 3).map(tag => [`tag:${tag.toLocaleLowerCase('ru')}`, `#${tag}`])].filter(([, label]) => label);
  const rows = [
    mine ? '' : menuItem('not-interested', 'eyeOff', 'Не интересно', `data-id="${pid}"`),
    ...(mine ? [] : topics.map(([key, label]) => menuItem('pref-set', 'minus', `Меньше про ${escapeHtml(label)}`, `data-key="${escapeHtml(key)}" data-kind="less" data-id="${pid}"`))),
    mine ? '' : menuItem('pref-set', 'eyeOff', `Не показывать посты @${handle}`, `data-key="author:${handle}" data-kind="hidden" data-id="${pid}"`),
    online && !mine ? menuItem('watch', 'bell', watchingList().includes(id) ? 'Не следить за обновлениями' : 'Следить за обновлениями', `data-id="${pid}"`) : '',
    online && !mine ? `<a class="menu-item" role="menuitem" href="#/inbox/${encodeURIComponent(project.handle)}" data-action="close-modal">${icon('inbox')}<span>Написать автору</span></a>` : '',
    online && !mine ? menuItem('repost', 'repost', repostedList().includes(id) ? 'Убрать репост' : 'Репост к себе', `data-id="${pid}"`) : '',
    menuItem('copy-link', 'link', 'Скопировать ссылку', `data-id="${pid}"`),
    menuItem('feed-prefs', 'gear', 'Настроить ленту'),
    online && !mine ? menuItem('report', 'flag', 'Пожаловаться', `data-kind="project" data-id="${pid}"`, true) : '',
    online && !mine ? menuItem('block', 'ban', blockedList().includes(project.handle) ? `Разблокировать @${handle}` : `Заблокировать @${handle}`, `data-handle="${handle}"`, true) : ''
  ].join('');
  showDialog(`<div class="sheet-body menu-sheet"><div class="menu-head"><span class="menu-art">${scene(project, 0, 'still')}</span><span><b id="modal-title">${escapeHtml(project.title)}</b><small>@${handle}</small></span></div><div class="menu-list">${rows}</div></div>`, { kind: 'post-menu', id });
}

function openUserMenu(handle) {
  const person = userByHandle(handle);
  if (!person) return;
  const safe = escapeHtml(handle);
  const blocked = blockedList().includes(handle);
  const rows = [
    menuItem('pref-set', 'eyeOff', feedPrefs().hidden.includes(`author:${handle}`) ? 'Снова показывать в ленте' : 'Не показывать в ленте', `data-key="author:${safe}" data-kind="${feedPrefs().hidden.includes(`author:${handle}`) ? '' : 'hidden'}"`),
    menuItem('report', 'flag', 'Пожаловаться', `data-kind="user" data-handle="${safe}"`, true),
    menuItem('block', 'ban', blocked ? 'Разблокировать' : 'Заблокировать', `data-handle="${safe}"`, true)
  ].join('');
  showDialog(`<div class="sheet-body menu-sheet"><div class="menu-head">${avatar(person, 'lg')}<span><b id="modal-title">${escapeHtml(person.name)}</b><small>@${safe}</small></span></div><div class="menu-list">${rows}</div></div>`, { kind: 'user-menu', id: handle });
}

/* Your feed: topics, tags and authors to see more of, less of, or never */

const prefLabel = key => {
  const at = key.indexOf(':');
  const kind = key.slice(0, at);
  const value = key.slice(at + 1);
  return kind === 'cat' ? categoryNames[value] || value : kind === 'author' ? `@${value}` : `#${value}`;
};

function prefTopics() {
  const map = new Map(Object.entries(categoryNames).map(([id, name]) => [`cat:${id}`, name]));
  for (const project of projects()) {
    for (const tag of visibleTags(project)) map.set(`tag:${tag.toLocaleLowerCase('ru')}`, `#${tag}`);
    if (!isMine(project.handle)) map.set(`author:${project.handle}`, `@${project.handle}`);
  }
  return [...map.entries()];
}

function suggestHtml(query) {
  const needle = query.trim().toLocaleLowerCase('ru').replace(/^[#@]/, '');
  const prefs = feedPrefs();
  const list = prefTopics().filter(([, label]) => !needle || label.toLocaleLowerCase('ru').includes(needle)).slice(0, needle ? 10 : 6);
  const names = { more: ['Больше', 'plus'], less: ['Меньше', 'minus'], hidden: ['Скрыть', 'eyeOff'] };
  return list.map(([key, label]) => `<div class="pref-row"><b>${escapeHtml(label)}</b><span class="pref-actions">${Object.entries(names).map(([kind, [name, iconName]]) => {
    const on = prefs[kind].includes(key);
    return `<button class="${kind} ${on ? 'on' : ''}" data-action="pref-set" data-key="${escapeHtml(key)}" data-kind="${on ? '' : kind}" aria-pressed="${on}" aria-label="${name}: ${escapeHtml(label)}" title="${name}">${icon(iconName)}</button>`;
  }).join('')}</span></div>`).join('') || '<p class="fine">Такой темы пока нет в ленте</p>';
}

function openFeedPrefs() {
  const prefs = feedPrefs();
  const chip = key => `<span class="pref-chip">${escapeHtml(prefLabel(key))}<button data-action="pref-set" data-key="${escapeHtml(key)}" data-kind="" aria-label="Убрать ${escapeHtml(prefLabel(key))}">${icon('close')}</button></span>`;
  const section = (kind, title, hint) => `<section class="pref-section ${kind}"><h3>${title}</h3>${prefs[kind].length ? `<div class="pref-chips">${prefs[kind].map(chip).join('')}</div>` : `<p class="fine">${hint}</p>`}</section>`;
  const learned = topInterests(currentTaste(), 8);
  const learnedHtml = learned.length ? `<section class="pref-section"><h3>Что лента узнала сама</h3><div class="pref-chips">${learned.map(item => `<span class="pref-chip learned">${escapeHtml(prefLabel(`${item.kind}:${item.value}`))}</span>`).join('')}</div></section>` : '';
  showDialog(`<div class="sheet-body feed-prefs"><h2 id="modal-title">Твоя лента</h2><p class="fine">Лента учится сама по тому, что ты смотришь, — а здесь можно сказать прямо.</p><label class="search-box">${icon('search')}<input data-pref-search value="${escapeHtml(prefQuery)}" placeholder="Тема, #тег или @автор" aria-label="Найти тему" autocomplete="off"></label><div class="pref-suggest" id="pref-suggest">${suggestHtml(prefQuery)}</div>${section('more', 'Показывать больше', 'Нажми + у темы или автора')}${section('less', 'Показывать меньше', 'Такие посты будут реже')}${section('hidden', 'Не показывать', 'Скрытые темы и авторы не появятся в ленте')}${learnedHtml}<button class="btn btn-ghost btn-block" data-action="reset-taste">${icon('refresh')} Начать ленту с чистого листа</button></div>`, { kind: 'feed-prefs' });
}

async function setPref(key, kind, id = '') {
  if (!key) return;
  const next = withFeedPref(feedPrefs(), key, kind);
  if (online && me) {
    remote.feedPrefs = next;
    try { remote.feedPrefs = cleanFeedPrefs((await apiCall('POST', '/api/me/feed-prefs', next)).feedPrefs); } catch (error) { toast(error.message); }
  } else {
    localFeedPrefs = next;
    try { storage.setItem(PREFS_KEY, JSON.stringify(next)); } catch {}
  }
  const label = prefLabel(key);
  if (kind === 'hidden') dropHiddenFromFeed();
  if (dialogContext?.kind === 'feed-prefs') { openFeedPrefs(); return; }
  if (id && activeView?.id === id && kind) trackSignal(projectById(id), 'hide');
  closeDialog();
  toast(kind === 'hidden' ? `Больше не покажем ${label}` : kind === 'less' ? `Меньше про ${label}` : kind === 'more' ? `Больше про ${label}` : `${label}: как раньше`);
}

function dropHiddenFromFeed() {
  if (feedOrder) feedOrder.entries = feedOrder.entries.filter(entry => !entry.id || visibleInFeed(projectById(entry.id)));
  document.querySelectorAll?.('.feed-item[data-project]').forEach(item => {
    if (!visibleInFeed(projectById(item.dataset.project))) item.remove?.();
  });
}

/* Reports and blocks */

function openReport(kind, id, projectId = '') {
  if (needLogin('Чтобы пожаловаться, войди в аккаунт') || !id) return;
  const what = { project: 'пост', comment: 'комментарий', user: 'пользователя', message: 'сообщение' }[kind] || 'контент';
  const reasons = reportReasons.map(([key, label]) => `<label class="report-reason"><input type="radio" name="reason" value="${key}"><span>${label}</span></label>`).join('');
  showDialog(`<div class="sheet-body"><h2 id="modal-title">Пожаловаться на ${what}</h2><form id="report-form" class="form" data-kind="${escapeHtml(kind)}" data-id="${escapeHtml(id)}" data-project="${escapeHtml(projectId)}"><div class="report-reasons">${reasons}</div><textarea class="field" name="note" rows="3" maxlength="500" placeholder="Подробности · необязательно" aria-label="Подробности"></textarea><p class="form-error" role="alert"></p><button class="btn btn-primary btn-block" type="submit">${icon('flag')} Отправить жалобу</button><p class="fine">Автор не узнает, кто пожаловался.${kind === 'project' ? ' Пост сразу пропадёт из твоей ленты.' : kind === 'comment' ? ' Комментарий сразу скроется у тебя.' : ''}</p></form></div>`, { kind: 'report', id });
}

function hideReported(kind, id, projectId) {
  if (kind === 'project') {
    hiddenLocally.add(id);
    dropHiddenFromFeed();
  } else if (kind === 'comment') {
    hiddenLocally.add(`c:${id}`);
    if (projectId) rerenderComments(projectId);
  }
}

async function toggleBlock(handle) {
  if (!handle || needLogin('Чтобы блокировать, войди в аккаунт')) return;
  const blocked = blockedList().includes(handle);
  if (!blocked && !askConfirm(`Заблокировать @${handle}? Посты и комментарии пропадут у тебя из ленты, а писать и комментировать тебе будет нельзя. Разблокировать можно в профиле или в настройках.`)) return;
  try {
    await apiCall('POST', `/api/users/${encodeURIComponent(handle)}/block`);
    if (modal.open) modal.close();
    dialogContext = null;
    feedOrder = null;
    await reloadAll();
    toast(blocked ? `@${handle} разблокирован` : `@${handle} заблокирован`);
  } catch (error) {
    toast(error.message);
  }
}

/* Sharing: into a chat as a card, to your followers as a repost, or out of the site */

function projectLink(id) {
  const address = new URL(location.href);
  address.search = '';
  address.hash = `/project/${encodeURIComponent(id)}`;
  return address.href;
}

function shareTargets() {
  const list = [];
  const seen = new Set();
  const add = person => {
    if (!person?.handle || seen.has(person.handle) || isMine(person.handle) || person.official || blockedList().includes(person.handle)) return;
    seen.add(person.handle);
    list.push(person);
  };
  for (const thread of threads()) if (!thread.blocked && !thread.blockedMe) add(thread);
  for (const handle of state.follows) add(userByHandle(handle));
  return list.slice(0, 18);
}

function openShare(id) {
  const project = projectById(id);
  if (!project) return;
  if (id.startsWith('local-')) { toast('Проект пока только в твоём браузере'); return; }
  const people = online && me ? shareTargets() : [];
  const safe = escapeHtml(id);
  const peopleHtml = people.length
    ? `<div class="share-people">${people.map(person => `<button class="share-person" data-action="share-to" data-id="${safe}" data-handle="${escapeHtml(person.handle)}">${avatar(person, 'lg')}<span>${escapeHtml(person.name || person.handle)}</span></button>`).join('')}</div>`
    : online && me ? '<p class="fine">Подпишись на авторов или начни переписку — и посты можно будет отправлять прямо в чат.</p>' : '';
  const url = encodeURIComponent(projectLink(id));
  const text = encodeURIComponent(`${project.title} — ${project.summary}`);
  const reposted = repostedList().includes(id);
  const actions = [
    online && me && !isMine(project.handle) ? `<button class="share-action ${reposted ? 'on' : ''}" data-action="repost" data-id="${safe}">${icon('repost')}<span>${reposted ? 'В репостах' : 'Репост'}</span></button>` : '',
    `<button class="share-action" data-action="copy-link" data-id="${safe}">${icon('link')}<span>Ссылка</span></button>`,
    `<a class="share-action tg" href="https://t.me/share/url?url=${url}&amp;text=${text}" target="_blank" rel="noopener noreferrer">${icon('send')}<span>Telegram</span></a>`,
    `<a class="share-action vk" href="https://vk.com/share.php?url=${url}" target="_blank" rel="noopener noreferrer">${icon('users')}<span>VK</span></a>`,
    typeof navigator !== 'undefined' && navigator.share ? `<button class="share-action" data-action="share-native" data-id="${safe}">${icon('share')}<span>Ещё</span></button>` : ''
  ].join('');
  showDialog(`<div class="sheet-body share-sheet"><h2 id="modal-title">Поделиться</h2>${peopleHtml}<div class="share-actions">${actions}</div></div>`, { kind: 'share', id });
}

async function shareTo(id, handle, button) {
  if (!handle || button.classList.contains('sent') || button.classList.contains('sending')) return;
  button.classList.add('sending');
  try {
    remote.threads = (await apiCall('POST', `/api/messages/${encodeURIComponent(handle)}`, { project: id })).threads;
    button.classList.add('sent');
    const label = button.querySelector?.('span');
    if (label) label.textContent = 'Отправлено';
    trackSignal(projectById(id), 'share');
  } catch (error) {
    toast(error.message);
  }
  button.classList.remove('sending');
}

async function toggleRepost(id) {
  if (needLogin('Чтобы репостить, войди в аккаунт')) return;
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/repost`);
    replaceProject(result.project);
    remote.reposted = result.reposted ? [...new Set([...(remote.reposted || []), id])] : (remote.reposted || []).filter(item => item !== id);
    if (result.reposted) trackSignal(projectById(id), 'repost');
    toast(result.reposted ? 'Репост: пост увидят твои подписчики' : 'Репост убран');
    if (dialogContext?.kind === 'share') openShare(id); else closeDialog();
  } catch (error) {
    toast(error.message);
  }
}

/* Feed: the next posts start loading while this one is on screen */

// Zooming out puts the posts around the current one on screen at once — up to a whole screen of the
// smallest grid (3 columns), half above the post and half below, since the post's tile lands in the middle.
// Their stills are fetched quietly while the post is watched, so the grid opens with pictures, not empty
// tiles. Only stills (a photo, a video's cover), each once, and not with «Экономия трафика».
const warmedStills = new Set();
let warmTimer = 0;

// How many tiles one screen of the 3-column grid holds, with a row to spare.
function gridReach(width = document.querySelector('#feed, #feed-grid')?.clientWidth || globalThis.innerWidth || 375, height = globalThis.innerHeight || 800) {
  const columns = maxLayout();
  const tileHeight = ((Math.min(GRID_WIDTH[columns] || 900, width) - 8) / columns) * (4 / 3);
  return columns * (Math.ceil(height / Math.max(60, tileHeight)) + 1);
}

function stillUrl(project) {
  const first = project ? projectMedia(project)[0] : null;
  if (!first) return '';
  return first.type === 'video' ? uploadUrl(first.poster) : first.url;
}

// The posts around a feed item, nearest first, alternating below and above, without ads and separators.
function postsAround(item, each) {
  const isPost = node => node?.dataset?.project && !node.classList?.contains('is-boosted');
  const below = [];
  const above = [];
  for (let node = item?.nextElementSibling; node && below.length < each; node = node.nextElementSibling) if (isPost(node)) below.push(node);
  for (let node = item?.previousElementSibling; node && above.length < each; node = node.previousElementSibling) if (isPost(node)) above.push(node);
  const out = [];
  for (let index = 0; index < each; index += 1) {
    if (below[index]) out.push(below[index]);
    if (above[index]) out.push(above[index]);
  }
  return out;
}

// Small copies of the covers (30–50 KB) come for the whole screen; full pictures, for posts that have no small
// copy yet, only for the nearest few (FULL_AHEAD) — the rest fill in on the grid's grey tiles as they arrive.
// On a slow connection only the small copies.
const FULL_AHEAD = 6;
function slowConnection() {
  const connection = globalThis.navigator?.connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(String(connection?.effectiveType || ''));
}

function warmGridStills(item) {
  if (dataSaver || typeof Image !== 'function' || !item) return;
  let full = slowConnection() ? 0 : FULL_AHEAD;
  for (const node of postsAround(item, Math.ceil(gridReach() / 2) + 3)) {
    const project = projectById(node.dataset.project);
    let url = thumbUrlOf(project);
    if (!url && full > 0) { url = stillUrl(project); if (url) full -= 1; }
    if (!url || warmedStills.has(url)) continue;
    warmedStills.add(url);
    const image = new Image();
    image.decoding = 'async';
    try { image.fetchPriority = 'low'; } catch {}
    image.src = url;
  }
}

// After a moment on the post, so a quick swipe through the feed does not fetch for every post it passes.
function warmGridStillsSoon(item) {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => { if (item.classList?.contains('in-view')) warmGridStills(item); }, 600);
}

function preloadAhead(item) {
  if (dataSaver) return;
  let next = item?.nextElementSibling;
  for (let step = 0; step < 2 && next; step += 1, next = next.nextElementSibling) {
    next.querySelectorAll?.('img[loading="lazy"]').forEach(image => { image.loading = 'eager'; });
    const project = projectById(next.dataset?.project);
    if (!project || typeof Image !== 'function') continue;
    for (const media of projectMedia(project).slice(1, 3)) {
      if (media.type !== 'image') continue;
      const image = new Image();
      image.decoding = 'async';
      image.src = media.url;
    }
  }
}

/* A demo that runs in the browser, inside the post */

function openPlayer(id) {
  const project = projectById(id);
  const url = cleanDemoUrl(project?.demo);
  if (!url) return;
  trackSignal(project, 'play');
  playerOpenedAt = Date.now();
  document.querySelectorAll?.('video[data-feed-video]').forEach(video => video.pause?.());
  const host = new URL(url).hostname.replace(/^www\./, '');
  const steam = (project.links || []).map(linkKind).find(link => link?.kind === 'steam');
  const frame = project.demoBlocked
    ? `<div class="player-blocked">${icon('gamepad')}<b>Сайт демо не разрешает встраивать себя</b><p>Открой его в отдельной вкладке — там всё работает.</p><a class="btn btn-grad" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon('external')} Открыть демо</a></div>`
    : `<iframe src="${escapeHtml(url)}" title="Демо: ${escapeHtml(project.title)}" allow="autoplay; fullscreen; gamepad; pointer-lock; accelerometer; gyroscope" allowfullscreen sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-orientation-lock" referrerpolicy="no-referrer"></iframe>`;
  const extra = [
    online && !isMine(project.handle) ? `<button class="btn btn-grad btn-sm" data-action="review-demo" data-id="${escapeHtml(id)}">${icon('star')} ${myReview(project) ? 'Изменить отзыв' : 'Оценить'}</button>` : '',
    steam ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(steam.url)}" target="_blank" rel="noopener noreferrer" data-action="post-link" data-id="${escapeHtml(id)}">${icon('gamepad')} В желаемое Steam</a>` : '',
    online && !isMine(project.handle) ? `<button class="btn btn-ghost btn-sm" data-action="watch" data-id="${escapeHtml(id)}">${icon('bell')} ${watchingList().includes(id) ? 'Следишь' : 'Следить'}</button>` : '',
    `<button class="btn btn-ghost btn-sm" data-action="vote" data-id="${escapeHtml(id)}" aria-pressed="${state.votes.includes(id)}">${icon('up')} Поддержать</button>`
  ].join('');
  showDialog(`<div class="player"><div class="player-bar"><span class="player-title"><b id="modal-title">${escapeHtml(project.title)}</b><small>${escapeHtml(host)}</small></span><button class="icon-btn" data-action="player-full" aria-label="Во весь экран">${icon('monitor')}</button><a class="icon-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть в новой вкладке">${icon('external')}</a></div><div class="player-frame">${frame}</div><div class="player-foot"><span>Понравилось?</span>${extra}</div></div>`, { kind: 'player', id });
}

/* Demo reviews: stars, quick marks and a few words, right after playing */

let playerOpenedAt = 0;
const reviewAsked = new Set();
const REVIEW_AFTER_MS = 15000;
const reviewTagNames = Object.fromEntries([...reviewTags.good, ...reviewTags.bad]);

function myReview(project) {
  return [...projectComments(project)].reverse().find(comment => comment.mine && comment.review) || null;
}

function demoRatingText(project) {
  const rating = project?.demoRating;
  return rating?.count ? String(rating.average.toFixed(1)).replace('.', ',') : '';
}

function starsHtml(stars, className = '') {
  return `<span class="stars ${className}" role="img" aria-label="${stars} из 5">${[1, 2, 3, 4, 5].map(step => icon('star', step <= stars ? 'on' : '')).join('')}</span>`;
}

// Leaving the player after a real try asks for a review once; a player who already rated is not asked.
function reviewDue(id) {
  const project = projectById(id);
  return Boolean(online && me && project?.demo && !isMine(project.handle) && !reviewAsked.has(id) && !myReview(project) && Date.now() - playerOpenedAt >= REVIEW_AFTER_MS);
}

function swapPlayerForReview() {
  if (dialogContext?.kind !== 'player' || !reviewDue(dialogContext.id)) return false;
  openReview(dialogContext.id, true);
  return true;
}

function openReview(id, afterPlay = false) {
  const project = projectById(id);
  if (!project || needLogin('Чтобы оценить демо, войди в аккаунт')) return;
  reviewAsked.add(id);
  const before = myReview(project);
  let stars = before?.review?.stars || 0;
  const picked = new Set(before?.review?.tags || []);
  const chips = (list, group) => `<div class="review-tags ${group}">${list.map(([key, label]) => `<button type="button" class="${picked.has(key) ? 'on' : ''}" aria-pressed="${picked.has(key)}" data-tag="${key}">${label}</button>`).join('')}</div>`;
  showDialog(`<div class="sheet-body review-sheet"><span class="review-orb">${icon('gamepad')}</span><h2 id="modal-title">${afterPlay ? 'Как тебе' : 'Оцени'} «${escapeHtml(project.title)}»?</h2><p class="hub-hint">Автор видит каждый отзыв и может сразу отдать его ИИ в работу. Учтут в обновлении — получишь ${sparkRules.fixed.amount} искр.</p><div class="review-stars" role="radiogroup" aria-label="Оценка">${[1, 2, 3, 4, 5].map(step => `<button type="button" role="radio" aria-checked="${step === stars}" aria-label="${step} из 5" data-star="${step}">${icon('star')}</button>`).join('')}</div><small class="review-word" aria-live="polite"></small><h4 class="review-head">Что понравилось</h4>${chips(reviewTags.good, 'good')}<h4 class="review-head">Что мешало</h4>${chips(reviewTags.bad, 'bad')}<textarea class="field" rows="3" maxlength="1200" placeholder="Где застрял, что добавить, что понравилось больше всего?" aria-label="Отзыв"></textarea><button class="btn btn-grad btn-block review-send" ${stars ? '' : 'disabled'}>${icon('send')} ${before ? 'Обновить отзыв' : 'Отправить отзыв'}</button><button class="text-link review-skip" data-action="close-modal">Не сейчас</button></div>`, { kind: 'review', id });
  const sheet = modal.querySelector('.review-sheet');
  const words = ['', 'Совсем не зашло', 'Так себе', 'Нормально', 'Хорошо', 'Отлично!'];
  const paint = () => {
    sheet.querySelectorAll('.review-stars button').forEach(button => {
      const step = Number(button.dataset.star);
      button.classList.toggle('on', step <= stars);
      button.setAttribute('aria-checked', String(step === stars));
    });
    sheet.querySelector('.review-word').textContent = words[stars];
    sheet.querySelector('.review-send').disabled = !stars;
  };
  paint();
  sheet.querySelectorAll('.review-stars button').forEach(button => button.addEventListener('click', () => { stars = Number(button.dataset.star); haptic(stars >= 4 ? 'tap' : 'select'); paint(); }));
  sheet.querySelectorAll('.review-tags button').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.tag;
    if (picked.has(key)) picked.delete(key); else picked.add(key);
    button.classList.toggle('on', picked.has(key));
    button.setAttribute('aria-pressed', String(picked.has(key)));
  }));
  sheet.querySelector('.review-send').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(id)}/comments`, { text: sheet.querySelector('textarea').value, review: { stars, tags: [...picked] } });
      replaceProject(result.project);
      toast('Спасибо! Отзыв ушёл автору');
      if (route().section === 'project') openProject(id);
      else closeDialog();
    } catch (error) {
      button.disabled = false;
      toast(error.message);
    }
  });
}

async function checkDemoField(input) {
  const status = input.parentElement?.querySelector?.('.demo-state');
  const value = input.value.trim();
  if (!status) return;
  if (!value) { status.className = 'demo-state'; status.textContent = 'Кнопка «Играть» появится на карточке, игра запустится прямо в посте'; return; }
  const url = cleanDemoUrl(value);
  if (!url) { status.className = 'demo-state bad'; status.textContent = 'Нужна ссылка https:// на веб-версию или код iframe'; return; }
  status.className = 'demo-state';
  status.textContent = 'Проверяем…';
  try {
    const result = await apiCall('POST', '/api/demo-check', { url });
    status.className = `demo-state ${result.embeddable === false ? 'bad' : 'ok'}`;
    status.textContent = result.embeddable === false ? 'Этот сайт запрещает встраивание — откроем демо в новой вкладке' : result.embeddable ? '✓ Запустится прямо в посте' : 'Не получилось проверить — попробуем запустить в посте';
  } catch (error) {
    status.className = 'demo-state bad';
    status.textContent = error.message;
  }
}

/* A post from a link: Steam, itch.io, GitHub, stores and sites */

function fillDraft(form, draft) {
  const fill = (name, value) => {
    const field = form.elements?.[name];
    if (field && !field.value.trim() && value) { field.value = value; if (field.tagName === 'TEXTAREA') autosize(field); }
  };
  fill('title', draft.title);
  fill('summary', draft.summary);
  fill('tags', (draft.tags || []).join(', '));
  if (draft.category) { const radio = form.querySelector?.(`input[name="category"][value="${draft.category}"]`); if (radio) radio.checked = true; }
  const choose = (name, values) => {
    const boxes = [...(form.querySelectorAll?.(`input[name="${name}"]`) || [])];
    if (!values.length || boxes.some(box => box.checked)) return;
    for (const box of boxes) box.checked = values.includes(box.value);
  };
  choose('platforms', draft.platforms || []);
  choose('players', draft.players || []);
  choose('stage', draft.stage ? [draft.stage] : []);
  choose('pricing', draft.pricing ? [draft.pricing] : []);
  if (postDraft) {
    for (const link of draft.links || []) {
      if (postDraft.links.includes(link)) continue;
      const empty = postDraft.links.indexOf('');
      if (empty >= 0) postDraft.links[empty] = link; else if (postDraft.links.length < POST_LINK_LIMIT) postDraft.links.push(link);
    }
    const rows = modal.querySelector?.('.link-rows');
    if (rows) rows.innerHTML = linkRowsHtml();
    if (!postDraft.blocks.length && draft.page?.length) postDraft.blocks = draft.page.map(block => ({ ...block, ...(block.items ? { items: [...block.items] } : {}) }));
  }
}

async function importLink(button) {
  const form = modal.querySelector?.('#publish-form');
  const input = form?.elements?.importUrl;
  const status = modal.querySelector?.('.import-state');
  const say = text => { if (status) status.textContent = text; };
  const url = normalizeUrl(input?.value || '');
  if (!form || !url) { say('Вставь ссылку, например store.steampowered.com/app/…'); input?.focus?.(); return; }
  button.disabled = true;
  say('Читаем страницу…');
  try {
    const { draft } = await apiCall('POST', '/api/link-preview', { url });
    fillDraft(form, draft);
    const done = `Заполнили по ${draft.source}${draft.ai ? ' · текст помог написать ИИ' : ''}`;
    const images = publishMedia.length ? [] : (draft.images || []).slice(0, 6);
    for (const [index, image] of images.entries()) {
      say(`${done} · забираем картинки: ${index + 1} из ${images.length}…`);
      try {
        const saved = (await apiCall('POST', '/api/uploads/remote', { url: image })).url;
        publishMedia.push({ id: `m${++mediaSeq}`, type: 'image', kind: 'image', url: saved, preview: saved, status: 'done' });
        renderPicker();
      } catch {}
    }
    // Pictures and GIFs from the page itself (Steam's description): copied over like the cover, in their places.
    const remoteBlocks = (postDraft?.blocks || []).filter(block => block.type === 'image' && /^https?:\/\//.test(block.url || ''));
    for (const [index, block] of remoteBlocks.entries()) {
      say(`${done} · картинки страницы: ${index + 1} из ${remoteBlocks.length}…`);
      try { block.url = (await apiCall('POST', '/api/uploads/remote', { url: block.url })).url; } catch { block.drop = true; }
    }
    if (postDraft) postDraft.blocks = postDraft.blocks.filter(block => !block.drop && !(block.type === 'image' && /^https?:\/\//.test(block.url || '')));
    if (postDraft && draft.steam) postDraft.steam = draft.steam;
    const pagePictures = (postDraft?.blocks || []).filter(block => block.type === 'image').length;
    say(`${done}${publishMedia.length ? ` · картинок: ${publishMedia.length}` : ''}${draft.page?.length ? ` · страница поста${pagePictures ? `, в ней картинок: ${pagePictures}` : ''}` : ''}${draft.steam?.status === 'released' ? ' · игра уже вышла в Steam' : draft.steam?.status === 'coming' ? ' · скоро в Steam' : ''}. Проверь и поправь`);
  } catch (error) {
    say(error.message);
  }
  button.disabled = false;
}

/* Comments: replies, likes, pins, voice and a summary of the thread */

function commentHtml(project, comment, reply = false) {
  const ownProject = isMine(project.handle);
  const person = comment.handle ? userByHandle(comment.handle) : null;
  const name = comment.handle ? `<button class="text-link inline" data-action="profile-card" data-handle="${escapeHtml(comment.handle)}"${person?.look?.accent ? ` style="--look:${person.look.accent}"` : ''}>${nameHtml(comment.name, person)}</button>${statusHtml(person)}${plusBadge(person)}` : escapeHtml(comment.name);
  const rawFace = ringAvatar({ initials: comment.initials || comment.name.slice(0, 1), color: comment.color || (comment.name === 'Вы' ? '#e5e1d8' : '#cfd9c4'), avatar: comment.avatar }, '', person);
  const face = comment.handle && online ? `<button class="face-btn" data-action="profile-card" data-handle="${escapeHtml(comment.handle)}" aria-label="Карточка ${escapeHtml(comment.name)}">${rawFace}</button>` : rawFace;
  const id = escapeHtml(comment.id || '');
  const pid = escapeHtml(project.id);
  const live = online && Boolean(comment.id);
  const actions = live ? `<div class="comment-actions">${me ? `<button data-action="reply-comment" data-id="${id}" data-project="${pid}" data-name="${escapeHtml(comment.name)}">Ответить</button>` : ''}<button class="comment-more" data-action="comment-menu" data-id="${id}" data-project="${pid}" aria-haspopup="menu" aria-label="Ещё действия с комментарием">${icon('more')}<span>Ещё</span></button></div>` : '';
  const like = live ? `<button class="comment-like ${comment.liked ? 'on' : ''}" data-action="like-comment" data-id="${id}" data-project="${pid}" aria-pressed="${Boolean(comment.liked)}" aria-label="Нравится">${icon('heart')}${comment.likes ? `<b>${comment.likes}</b>` : ''}</button>` : '';
  const help = person?.help?.level >= 2 && !comment.byAuthor ? `<span class="help-title" title="Помощь авторам: ${person.help.points}">${escapeHtml(person.help.title)}</span>` : '';
  const label = comment.label && kindLabels[comment.label]
    ? commentTagHtml(comment.label)
    : ownProject && !comment.mine && kindLabels[comment.kind] ? commentTagHtml(comment.kind, true) : '';
  const helped = !comment.byAuthor && (comment.accepted || comment.tasked || comment.resolved)
    ? `<span class="helped-line">${icon('check')}<b>${comment.label === 'solution' && comment.accepted ? 'Решение помогло' : 'Помог проекту'}</b>${comment.resolved ? '<small>учтено в обновлении</small>' : comment.tasked ? '<small>автор отдал ИИ в работу</small>' : ''}</span>` : '';
  return `<div class="comment ${reply ? 'reply' : ''} ${comment.pinned ? 'pinned' : ''}" data-comment="${id}" data-project="${pid}">${face}<div class="comment-body">${comment.pinned ? `<span class="pin-mark">${icon('pin')} Закреплено автором</span>` : ''}<b>${name}</b>${comment.byAuthor ? '<span class="author-badge">Автор</span>' : ''}${help}${label}<small>${escapeHtml(comment.time || timeAgo(comment.createdAt) || 'сейчас')}</small>${comment.test ? testReportHtml(comment) : comment.text || comment.mention ? `<p>${comment.mention ? `<button class="mention" data-action="profile" data-handle="${escapeHtml(comment.mention)}">@${escapeHtml(comment.mention)}</button> ` : ''}${escapeHtml(comment.text || '')}</p>` : ''}${comment.review ? reviewLineHtml(comment.review) : ''}${comment.voice ? voiceHtml(comment.voice, comment.duration) : ''}${helped}${actions}</div>${like}</div>`;
}

// A tester's report in the thread: the playtest, each step with its mark and note, the words, the screenshots.
function testReportHtml(comment) {
  const test = comment.test;
  const steps = test.results.map((item, index) => `<li class="${item.ok === true ? 'ok' : item.ok === false ? 'bad' : 'skip'}">${icon(item.ok === true ? 'check' : item.ok === false ? 'close' : 'minus')}<span>${index + 1}. ${escapeHtml(item.step)}${item.note ? `<small>${escapeHtml(item.note)}</small>` : ''}</span></li>`).join('');
  const shots = (comment.images || []).map(url => uploadUrl(url)).filter(Boolean).map(src => `<button class="bubble-image" data-action="view-chat-image" data-src="${src}" aria-label="Открыть скриншот"><img src="${src}" alt="Скриншот" loading="lazy"></button>`).join('');
  return `<div class="test-report"><span class="test-head">${icon('users')}<span>${escapeHtml(test.title)}</span><b class="ok">${icon('check')}${test.passed}</b>${test.failed ? `<b class="bad">${icon('close')}${test.failed}</b>` : ''}</span><ol>${steps}</ol>${test.note ? `<p>${escapeHtml(test.note)}</p>` : ''}${test.platform ? `<small class="test-where">${icon('monitor')}${escapeHtml(test.platform)}</small>` : ''}${shots ? `<div class="test-shots">${shots}</div>` : ''}</div>`;
}

const kindLabels = Object.fromEntries(commentLabels);
const labelInfo = {
  bug: ['bug', 'Что-то сломано или работает не так'],
  idea: ['bulb', 'Что добавить или поменять'],
  review: ['star', 'Впечатления от игры'],
  question: ['question', 'Нужен ответ автора или игроков'],
  solution: ['check', 'Ответ, который решает проблему']
};

// The type of a comment: a small coloured tag; a guess from the words is shown only to the author, dimmed.
function commentTagHtml(kind, guess = false) {
  return `<span class="ctag kind-${escapeHtml(kind)} ${guess ? 'guess' : ''}" ${guess ? 'title="Определено по тексту"' : ''}>${icon(labelInfo[kind]?.[0] || 'comment')}${kindLabels[kind] || 'Другое'}</span>`;
}

/* The comment menu: hold a comment (or right-click it, or tap ···) */

let commentMenuHost = null;
let commentMenuAt = 0;
let commentHold = null;
let commentHoldStart = null;

/* Swipe a comment to the left for quick actions, as in mail and chat apps: the author of the post can hand
   the comment to ИИ-мир in one move, anyone can reply. A long swipe runs the first action at once.
   «Ещё» and a long press open the full menu with the rarer things. */
let commentSwipe = null;
const SWIPE_BUTTON = 68;
const SWIPE_ROWS = '.comment[data-comment], .chat-row[data-chat]';

function swipeButtons(row) {
  if (row.matches('.chat-row')) {
    const attrs = `data-workspace="${escapeHtml(row.dataset.chatWs)}" data-id="${escapeHtml(row.dataset.chat)}"`;
    return [`<button class="swipe-act swipe-danger" data-action="chat-delete" ${attrs}>${icon('trash')}<span>Удалить</span></button>`, `<button class="swipe-act swipe-reply" data-action="chat-rename" ${attrs}>${icon('pen')}<span>Имя</span></button>`];
  }
  return commentSwipeButtons(row);
}

function commentSwipeButtons(row) {
  const project = projectById(row.dataset.project);
  const comment = project ? projectComments(project).find(item => item.id === row.dataset.comment) : null;
  if (!project || !comment) return [];
  const own = isMine(project.handle);
  const attrs = `data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}"`;
  const button = (action, iconName, label, tone, extra = '') => `<button class="swipe-act swipe-${tone}" data-action="${action}" ${attrs} ${extra}>${icon(iconName)}<span>${label}</span></button>`;
  const list = [];
  if (own && !comment.mine) list.push(project.workspaceId ? button('comment-task', 'code', 'В ИИ', 'ai') : button('comment-prompt', 'sparkle', 'Промпт', 'ai'));
  list.push(button('reply-comment', 'comment', 'Ответить', 'reply', `data-name="${escapeHtml(comment.name)}"`));
  if (comment.mine) list.push(button('delete-comment', 'trash', 'Удалить', 'danger'));
  else if (!own) list.push(button('like-comment', 'heart', comment.liked ? 'Убрать' : 'Нравится', 'like'));
  list.push(button('comment-more', 'more', 'Ещё', 'more'));
  return list;
}

function closeCommentSwipe(except = null) {
  document.querySelectorAll?.('.comment.swiped, .comment.swiping, .chat-row.swiped, .chat-row.swiping').forEach(row => {
    if (row === except) return;
    row.classList.remove('swiped', 'swiping', 'armed');
    row.style.transform = '';
  });
}

document.addEventListener('touchstart', event => {
  const row = event.target.closest?.(SWIPE_ROWS);
  if (!event.target.closest?.('.swipe-tray')) closeCommentSwipe(row);
  commentSwipe = null;
  if (!online || !me || !row || event.touches.length !== 1 || event.target.closest('a, input, textarea, audio, video, .voice-note, .swipe-tray, .comment-images')) return;
  const touch = event.touches[0];
  const width = Number(row.dataset.swipeWidth) || 0;
  commentSwipe = { row, x: touch.clientX, y: touch.clientY, base: row.classList.contains('swiped') ? -width : 0, offset: 0, width, active: false, lastX: touch.clientX, lastT: event.timeStamp, speed: 0 };
}, { passive: true });

document.addEventListener('touchmove', event => {
  const swipe = commentSwipe;
  if (!swipe || event.touches.length !== 1) return;
  const touch = event.touches[0];
  const dx = touch.clientX - swipe.x;
  const dy = touch.clientY - swipe.y;
  if (!swipe.active) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    // Decided once: up or down is a scroll (or the sheet's pull) for the whole gesture.
    if (sheetDrag?.active || !swipe.row.isConnected || Math.abs(dx) < Math.abs(dy) * 1.2 || (dx > 0 && !swipe.base)) { commentSwipe = null; return; }
    let tray = swipe.row.querySelector(':scope > .swipe-tray');
    if (!tray) {
      const buttons = swipeButtons(swipe.row);
      if (!buttons.length) { commentSwipe = null; return; }
      swipe.row.insertAdjacentHTML('beforeend', `<div class="swipe-tray" style="--n:${buttons.length}">${buttons.join('')}</div>`);
      tray = swipe.row.querySelector(':scope > .swipe-tray');
    }
    // The buttons plus the gap before them, so the last one ends at the edge instead of under it.
    swipe.width = tray.children.length * SWIPE_BUTTON + 14;
    swipe.row.dataset.swipeWidth = String(swipe.width);
    swipe.active = true;
    swipe.row.classList.add('swiping');
    clearTimeout(commentHold);
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = Math.max(1, event.timeStamp - swipe.lastT);
  swipe.speed = (touch.clientX - swipe.lastX) / elapsed;
  swipe.lastX = touch.clientX;
  swipe.lastT = event.timeStamp;
  let offset = Math.min(0, swipe.base + dx);
  const pulled = -offset;
  // Past the buttons the row resists, and far enough it arms the first action.
  if (pulled > swipe.width) offset = -(swipe.width + (pulled - swipe.width) * 0.55);
  const armed = pulled > swipe.width + 90;
  if (armed !== swipe.row.classList.contains('armed')) { swipe.row.classList.toggle('armed', armed); haptic('select'); }
  swipe.offset = offset;
  swipe.row.style.transform = `translateX(${Math.round(offset)}px)`;
}, { passive: false });

document.addEventListener('touchend', () => {
  const swipe = commentSwipe;
  commentSwipe = null;
  if (!swipe?.active) return;
  const row = swipe.row;
  row.classList.remove('swiping');
  if (row.classList.contains('armed')) {
    const first = row.querySelector('.swipe-tray .swipe-act');
    closeCommentSwipe();
    haptic('success');
    first?.click();
    return;
  }
  // A quick flick decides by its direction; a slow drag by how far it went.
  const open = swipe.speed < -0.35 ? true : swipe.speed > 0.35 ? false : -swipe.offset > swipe.width / 2;
  if (open && row.isConnected) {
    row.classList.add('swiped');
    row.style.transform = `translateX(-${swipe.width}px)`;
    haptic('tap');
  } else closeCommentSwipe();
});
document.addEventListener('touchcancel', () => { if (commentSwipe?.active) closeCommentSwipe(); commentSwipe = null; });

function closeCommentMenu() {
  if (commentMenuHost?.open) commentMenuHost.close();
}

const finePointer = () => Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) && !isPhone();

// The floating menu (right click on a computer, a long press on a phone): one dialog for every such menu.
function menuHost(label) {
  if (!commentMenuHost) {
    commentMenuHost = document.createElement('dialog');
    commentMenuHost.className = 'cmenu-host';
    commentMenuHost.addEventListener('click', event => {
      if (Date.now() - commentMenuAt < 350) return;
      const nav = event.target.closest?.('[data-cmenu]');
      if (nav) { showCommentPanel(nav.dataset.cmenu); return; }
      if (event.target === commentMenuHost || event.target.closest?.('[data-action]')) closeCommentMenu();
    });
    commentMenuHost.addEventListener('close', () => document.querySelectorAll('.comment.held').forEach(item => item.classList.remove('held')));
    document.body.appendChild(commentMenuHost);
  }
  commentMenuHost.setAttribute('aria-label', label);
  return commentMenuHost;
}

// The computer behind a project of mine: unlink it from the project itself, not only from «Доступ».
function openDeviceMenu(workspaceId, point = null) {
  const workspace = ai.details.get(workspaceId) || ai.workspaces.find(item => item.id === workspaceId);
  const device = workspace?.device;
  if (!online || !workspace || workspace.role !== 'owner' || !device?.id) return;
  const projects = ai.workspaces.filter(item => item.role === 'owner' && item.present && item.device?.id === device.id).map(item => item.name);
  const main = `<div class="cmenu-preview"><b>${escapeHtml(device.name || 'Компьютер')}</b><p>${escapeHtml(lastSeenText(device))}${projects.length ? ` · проекты: ${escapeHtml(projects.join(', '))}` : ''}</p></div><div class="cmenu-group"><button role="menuitem" class="danger" data-action="remove-workspace" data-id="${escapeHtml(workspace.id)}">${icon('trash')}<span>Удалить проект «${escapeHtml(workspace.name || '')}»<small>${device.box ? 'Задачи, чаты и файлы на облачном ПК' : 'Задачи и чаты на сайте; файлы на компьютере останутся'}</small></span></button><button role="menuitem" class="danger" data-action="revoke-device" data-id="${escapeHtml(device.id)}">${icon('close')}<span>Отвязать «${escapeHtml(device.name || 'компьютер')}»<small>Задачи на нём остановятся. Привязать снова — во вкладке «Подключить»</small></span></button></div>`;
  const host = menuHost(`Компьютер «${device.name || ''}»`);
  host.panels = { main };
  host.innerHTML = `<div class="cmenu ${finePointer() ? 'desk' : ''}" role="menu" tabindex="-1" autofocus>${main}</div>`;
  if (!host.open) host.showModal();
  commentMenuAt = Date.now();
  host.point = point;
  placeCommentMenu();
  haptic('heavy');
}

// Removing a project from AI World: its tasks, chats and the files the server keeps for them go; on a cloud PC the
// folder's files can go too. On a person's own computer the folder stays where it is.
function openRemoveWorkspace(workspaceId) {
  if (commentMenuHost?.open) commentMenuHost.close();
  const workspace = ai.details.get(workspaceId) || ai.workspaces.find(item => item.id === workspaceId);
  if (!workspace) return;
  const cloudPc = Boolean(workspace.device?.box);
  showDialog(`<div class="sheet-body remove-ws"><span class="hero-icon danger">${icon('trash')}</span><h2 id="modal-title">Удалить «${escapeHtml(workspace.name)}»?</h2><p class="lead">С сайта уйдут все задачи и чаты этого проекта, файлы и картинки к ним. Посты, связанные с ним, останутся, но без папки.</p>${cloudPc ? `<label class="toggle-row"><input type="checkbox" name="remove-files" checked><span>${icon('cloud')}<b>Удалить и файлы на облачном ПК</b><small>Папка ~/projects/${escapeHtml(workspace.name)} со всем, что в ней. Вернуть нельзя — если нужен код, сначала сделай git push.</small></span><i class="toggle" aria-hidden="true"></i></label>` : `<p class="fine">${icon('monitor')} Папка на компьютере «${escapeHtml(workspace.device?.name || '')}» останется — агент просто перестанет её показывать.</p>`}<p class="form-error" role="alert"></p><div class="sheet-actions"><button class="btn btn-danger" data-remove-ws>${icon('trash')} Удалить</button><button class="btn btn-ghost" data-action="close-modal">Отмена</button></div></div>`, { kind: 'remove-workspace', id: workspaceId });
  modal.querySelector('[data-remove-ws]')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const files = Boolean(modal.querySelector('[name="remove-files"]')?.checked);
      const result = await apiCall('POST', `/api/workspaces/${encodeURIComponent(workspaceId)}/remove`, { files });
      ai.details.delete(workspaceId);
      ai.workspaces = ai.workspaces.filter(item => item.id !== workspaceId);
      closeAnimated();
      toast(result.deletedFiles ? 'Проект и его файлы удалены' : 'Проект удалён из ИИ-мира');
      go('#/ai');
      refreshWorkspaces();
    } catch (error) {
      button.disabled = false;
      modal.querySelector('.remove-ws .form-error').textContent = error.message;
    }
  });
}

function openCommentMenu(projectId, commentId, point = null) {
  const project = projectById(projectId);
  const list = project ? projectComments(project) : [];
  const comment = list.find(item => item.id === commentId);
  if (!online || !comment) return;
  const own = isMine(project.handle);
  const root = comment.replyTo ? list.find(item => item.id === comment.replyTo) : null;
  const attrs = `data-id="${escapeHtml(comment.id)}" data-project="${escapeHtml(project.id)}"`;
  const quick = (action, iconName, label, extra = '', on = false) => `<button role="menuitem" class="${on ? 'on' : ''}" data-action="${action}" ${attrs} ${extra}>${icon(iconName)}<span>${label}</span></button>`;
  const row = (action, iconName, label, extra = '', className = '') => `<button role="menuitem" class="${className}" data-action="${action}" ${attrs} ${extra}>${icon(iconName)}<span>${label}</span></button>`;
  const canLabel = me && (comment.mine || own);
  const canAccept = me && !comment.mine && (own || root?.mine);
  const quickRow = [
    me ? quick('reply-comment', 'comment', 'Ответить', `data-name="${escapeHtml(comment.name)}"`) : '',
    me ? quick('like-comment', 'heart', comment.liked ? 'Нравится' : 'Нравится', '', comment.liked) : '',
    comment.text ? quick('copy', 'doc', 'Копировать', `data-copy="${escapeHtml(comment.text)}"`) : '',
    canAccept ? quick('comment-accept', 'check', 'Помогло', '', comment.accepted) : ''
  ].filter(Boolean);
  const current = comment.label || '';
  const typeRow = canLabel ? `<button class="cmenu-type" data-cmenu="kinds">${current ? commentTagHtml(current) : `<span class="ctag none">${icon('tag')}Без типа</span>`}<span>${current ? 'Изменить тип' : comment.mine ? 'Что это: баг, идея, решение…' : 'Указать тип отзыва'}</span>${icon('chevronRight')}</button>` : '';
  const authorRows = own ? [
    !comment.replyTo ? row('pin-comment', 'pin', comment.pinned ? 'Открепить' : 'Закрепить сверху') : '',
    !comment.mine && project.workspaceId ? row('comment-task', 'code', comment.tasked ? 'Ещё задачу ИИ' : 'В задачу ИИ как есть') : '',
    !comment.mine && comment.handle && !comment.test ? row('playtest-invite', 'users', 'Позвать в тестеры', `data-handle="${escapeHtml(comment.handle)}"`) : '',
    !comment.mine ? `<button role="menuitem" data-action="comment-prompt" ${attrs}>${icon('sparkle')}<span>Промпт с ИИ<small>разберёт отзыв в контексте проекта</small></span></button>` : ''
  ].join('') : '';
  const dangerRows = [
    comment.mine || own ? row('delete-comment', 'trash', 'Удалить', '', 'danger') : '',
    me && !comment.mine && !own ? row('report', 'flag', 'Пожаловаться', 'data-kind="comment"', 'danger') : ''
  ].join('');
  const text = comment.text || (comment.voice ? 'Голосовой комментарий' : comment.review ? `Оценка демо: ${comment.review.stars} из 5` : '');
  const main = `<div class="cmenu-preview"><b>${escapeHtml(comment.name)}</b>${text ? `<p>${escapeHtml(text)}</p>` : ''}</div>${quickRow.length ? `<div class="cmenu-quick" style="--n:${quickRow.length}">${quickRow.join('')}</div>` : ''}${typeRow ? `<div class="cmenu-group">${typeRow}</div>` : ''}${authorRows ? `<div class="cmenu-group"><small class="cmenu-head">Автору проекта</small>${authorRows}</div>` : ''}${dangerRows ? `<div class="cmenu-group">${dangerRows}</div>` : ''}`;
  const kinds = `<div class="cmenu-panel"><div class="cmenu-bar"><button class="icon-btn" data-cmenu="main" aria-label="Назад">${icon('chevronLeft')}</button><b>${comment.mine ? 'Что это за комментарий?' : 'Тип отзыва'}</b><span></span></div><p class="cmenu-note">${comment.mine ? 'Тип увидят все — так автор быстрее найдёт баги и решения.' : 'Поправь, если игрок ошибся: по типу отзывы собираются во вкладке «Отзывы».'}</p>${commentLabels.map(([key, label]) => `<button role="menuitemradio" aria-checked="${current === key}" class="cmenu-kind ${key} ${current === key ? 'on' : ''}" data-action="comment-label" ${attrs} data-label="${key}"><i class="kind-dot">${icon(labelInfo[key][0])}</i><span><b>${label}</b><small>${labelInfo[key][1]}</small></span>${current === key ? icon('check') : ''}</button>`).join('')}${current ? `<button class="cmenu-clear" data-action="comment-label" ${attrs} data-label="">${icon('close')}Убрать тип</button>` : ''}</div>`;
  menuHost('Действия с комментарием');
  commentMenuHost.panels = { main, kinds };
  commentMenuHost.innerHTML = `<div class="cmenu ${finePointer() ? 'desk' : ''}" role="menu" tabindex="-1" autofocus>${main}</div>`;
  document.querySelectorAll(`.comment[data-comment="${globalThis.CSS?.escape ? CSS.escape(comment.id) : comment.id}"]`).forEach(item => item.classList.add('held'));
  if (!commentMenuHost.open) commentMenuHost.showModal();
  commentMenuAt = Date.now();
  commentMenuHost.point = point;
  placeCommentMenu();
  haptic('heavy');
}

function showCommentPanel(name) {
  const menu = commentMenuHost?.querySelector('.cmenu');
  if (!menu || !commentMenuHost.panels?.[name]) return;
  menu.innerHTML = commentMenuHost.panels[name];
  menu.classList.toggle('sub', name !== 'main');
  placeCommentMenu(true);
}

// A phone shows the menu across the middle near the finger; a mouse gets a context menu at the cursor.
function placeCommentMenu(keep = false) {
  const menu = commentMenuHost?.querySelector('.cmenu');
  if (!menu) return;
  const width = menu.offsetWidth || 280;
  const height = menu.offsetHeight || 320;
  const point = commentMenuHost.point || { x: innerWidth / 2, y: innerHeight / 2 };
  let left;
  let top;
  if (finePointer()) {
    left = point.x + width + 12 <= innerWidth ? point.x : Math.max(12, point.x - width);
    top = point.y + height + 12 <= innerHeight ? point.y : Math.max(12, point.y - height);
    menu.style.transformOrigin = `${left < point.x ? 'right' : 'left'} ${top < point.y ? 'bottom' : 'top'}`;
  } else {
    // Always the same place under the thumb, like a share sheet: nothing to look for.
    menu.classList.add('dock');
    menu.style.left = '';
    menu.style.top = '';
    return;
  }
  if (keep && menu.style.top) top = Math.min(parseFloat(menu.style.top), Math.max(12, innerHeight - height - 12));
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

async function labelComment(projectId, id, label) {
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(id)}/label`, { label });
    replaceProject(result.project);
    rerenderComments(projectId);
    rerenderHub(projectId);
    toast(label ? `Помечено: «${kindLabels[label]}»` : 'Пометка снята');
  } catch (error) {
    toast(error.message);
  }
}

// Plus: the AI reads the post, README, files and thread and writes a task; it goes to the folder at once.
async function openCommentPrompt(projectId, commentId) {
  const project = projectById(projectId);
  const comment = project?.comments?.find(item => item.id === commentId);
  if (!project || !comment) return;
  if (!project.workspaceId) {
    toast('Сначала свяжи пост с папкой в ИИ-мире: блок проекта → «Код и ИИ»');
    hubTab = 'code';
    rerenderHub(projectId);
    return;
  }
  const workspace = linkedWorkspaceFor(project);
  const text = comment.text || (comment.review ? `Оценка демо: ${comment.review.stars} из 5` : 'Голосовой комментарий');
  const dialog = openLayer(`<div class="crop comment-task prompt-task"><div class="crop-head"><button class="icon-btn" data-action="layer-close" aria-label="Отмена">${icon('close')}</button><b id="layer-title">Промпт с ИИ</b><span></span></div><div class="prompt-quote"><b>${escapeHtml(comment.name)}</b><p>${escapeHtml(text)}</p></div><div class="prompt-state"><i class="spin"></i><span>ИИ читает README, файлы проекта и обсуждение…</span></div><textarea class="field" rows="10" maxlength="8000" aria-label="Текст задачи" hidden></textarea><small class="prompt-source"></small><div class="seg" role="radiogroup"><button role="radio" aria-checked="false" data-mode="read">Только план</button><button role="radio" aria-checked="true" class="on" data-mode="edit">Исправить</button></div><button class="btn btn-grad btn-block task-send" disabled>${icon('send')} Отправить и открыть папку</button></div>`, 'comment-task');
  let mode = 'edit';
  dialog.querySelectorAll('.seg button').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    dialog.querySelectorAll('.seg button').forEach(item => { item.classList.toggle('on', item === button); item.setAttribute('aria-checked', String(item === button)); });
  }));
  const field = dialog.querySelector('textarea');
  const state = dialog.querySelector('.prompt-state');
  const send = dialog.querySelector('.task-send');
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/prompt`);
    if (!dialog.open || !dialog.querySelector('.prompt-task')) return;
    field.value = result.prompt;
    field.hidden = false;
    state.remove();
    send.disabled = false;
    const seen = [result.context?.readme ? 'README' : '', result.context?.files ? `${result.context.files} ${plural(result.context.files, 'файл', 'файла', 'файлов')} в корне` : '', result.context?.thread > 1 ? `ветка из ${result.context.thread}` : ''].filter(Boolean).join(' · ');
    dialog.querySelector('.prompt-source').textContent = `${result.source === 'ai' ? 'Написал ИИ' : result.limited ? 'Собрано по шаблону — разборы ИИ на сегодня закончились (с Плюсом без ограничения)' : 'Собрано по шаблону — ИИ сейчас недоступен'}${seen ? `. Учтено: ${seen}` : ''}${result.context?.readme || result.context?.files ? '' : '. Компьютер не в сети — README и файлы не прочитаны'}. Текст можно поправить.`;
  } catch (error) {
    state.innerHTML = `${icon('close')}<span>${escapeHtml(error.message)}</span>`;
    return;
  }
  send.addEventListener('click', async () => {
    send.disabled = true;
    try {
      const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}/task`, { prompt: field.value, mode });
      replaceProject(result.project);
      closeLayer();
      toast('Задача ушла агенту — открываю папку проекта');
      location.hash = `#/ai/w/${encodeURIComponent(result.workspaceId)}`;
    } catch (error) {
      send.disabled = false;
      toast(error.message);
    }
  });
}

function reviewLineHtml(review) {
  const good = new Set(reviewTags.good.map(([key]) => key));
  return `<span class="review-line">${starsHtml(review.stars)}${(review.tags || []).map(tag => `<i class="${good.has(tag) ? 'good' : 'bad'}">${escapeHtml(reviewTagNames[tag] || tag)}</i>`).join('')}</span>`;
}

function commentsInner(project) {
  const all = projectComments(project).filter(comment => !hiddenLocally.has(`c:${comment.id}`));
  const pid = escapeHtml(project.id);
  const threads = sortComments(all, commentSort);
  const list = threads.length
    ? threads.map(({ comment, replies }) => {
      const open = replies.length <= 2 || openThreads.has(comment.id);
      const shown = open ? replies : replies.slice(0, 1);
      const hidden = replies.length - shown.length;
      return `<div class="thread">${commentHtml(project, comment)}${shown.map(reply => commentHtml(project, reply, true)).join('')}${hidden ? `<button class="thread-more" data-action="thread-open" data-id="${escapeHtml(comment.id)}" data-project="${pid}">${icon('chevronDown')} Ещё ${hidden} ${plural(hidden, 'ответ', 'ответа', 'ответов')}</button>` : ''}</div>`;
    }).join('')
    : `<p class="comments-empty">${icon('comment')} Будь первым</p>`;
  const sorter = threads.length > 1 ? `<div class="comment-sort" role="radiogroup" aria-label="Порядок комментариев">${commentSorts.map(([key, label]) => `<button role="radio" aria-checked="${key === commentSort}" class="${key === commentSort ? 'on' : ''}" data-action="comment-sort" data-sort="${key}" data-id="${pid}">${label}</button>`).join('')}</div>` : '';
  const digest = online && all.length >= 3 ? `<div class="digest" data-digest="${pid}"><button class="digest-btn" data-action="digest" data-id="${pid}">${icon('sparkle')}<span><b>О чём пишут</b><small>Короткий пересказ ${all.length} ${plural(all.length, 'комментария', 'комментариев', 'комментариев')}</small></span>${icon('chevronRight')}</button></div>` : '';
  const replying = replyTarget?.projectId === project.id ? replyTarget : null;
  const voice = online && me && typeof MediaRecorder === 'function' ? `<button type="button" class="cbtn ${hasPlusNow() ? '' : 'locked'}" data-action="voice-rec" data-id="${pid}" aria-label="${hasPlusNow() ? 'Записать голосовой комментарий' : 'Голосовые комментарии — в Плюсе'}">${icon('mic')}${hasPlusNow() ? '' : `<i class="lock-crown">${icon('crown')}</i>`}</button>` : '';
  const placeholder = online && !me ? 'Войди, чтобы комментировать' : replying ? `Ответ ${replying.name}…` : 'Комментарий…';
  return `${digest}${sorter}<div class="comments">${list}</div><form id="comment-form" data-id="${pid}" class="composer sticky comment-composer">${replying ? `<div class="reply-bar">${icon('comment')}<span>Ответ <b>${escapeHtml(replying.name)}</b></span><button type="button" data-action="reply-cancel" aria-label="Отменить ответ">${icon('close')}</button></div>` : ''}<input type="hidden" name="replyTo" value="${escapeHtml(replying?.id || '')}"><input name="text" maxlength="1200" placeholder="${escapeHtml(placeholder)}" aria-label="Комментарий" autocomplete="off">${voice}<button type="submit" aria-label="Отправить">${icon('send')}</button></form>`;
}

function rerenderComments(id) {
  const project = projectById(id);
  const zone = modal.querySelector?.(`.comments-zone[data-comments="${id}"]`);
  if (project && zone) {
    zone.innerHTML = commentsInner(project);
    const count = zone.previousElementSibling?.matches?.('.sheet-sub') ? zone.previousElementSibling.querySelector('span') : null;
    if (count) count.textContent = commentCount(project);
  } else if (dialogContext?.kind === 'project' && dialogContext.id === id) openProject(id);
  else if (dialogContext?.kind === 'comments' && dialogContext.id === id) openComments(id);
}

async function likeComment(projectId, id, button) {
  if (needLogin('Чтобы ставить ♥, войди в аккаунт')) return;
  const comment = projectById(projectId)?.comments?.find(item => item.id === id);
  try {
    const result = await apiCall('POST', `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(id)}/like`);
    if (comment) Object.assign(comment, { liked: result.liked, likes: result.likes });
    if (button?.isConnected) {
      button.classList.toggle('on', result.liked);
      button.setAttribute('aria-pressed', String(result.liked));
      button.innerHTML = `${icon('heart')}${result.likes ? `<b>${result.likes}</b>` : ''}`;
    }
  } catch (error) {
    toast(error.message);
  }
}

async function commentAction(method, projectId, id, path) {
  try {
    const result = await apiCall(method, `/api/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(id)}${path ? `/${path}` : ''}`);
    replaceProject(result.project);
    if (result.bounty === 'paid') { toast('Тестер получил искры и твою награду'); reloadAll({ rerender: false }); }
    else if (result.bounty === 'short') toast('Отчёт принят, но на твою награду не хватило искр');
    refresh();
    rerenderComments(projectId);
    rerenderHub(projectId);
  } catch (error) {
    toast(error.message);
  }
}

async function showDigest(id, button) {
  const host = modal.querySelector?.(`.digest[data-digest="${id}"]`);
  if (!host) return;
  button.disabled = true;
  host.classList.add('loading');
  try {
    const digest = await apiCall('GET', `/api/projects/${encodeURIComponent(id)}/comments/summary`);
    const project = projectById(id);
    const toAi = project && isMine(project.handle) && project.workspaceId ? `<button class="btn btn-ghost btn-sm" data-action="hub-digest-task" data-id="${escapeHtml(id)}">${icon('sparkle')} Разобрать в ИИ-мире</button>` : '';
    host.innerHTML = `<div class="digest-card">${icon('sparkle')}<div><b>О чём пишут${digest.source === 'ai' ? ' <i class="ai-tag">ИИ</i>' : ''}</b><p>${escapeHtml(digest.summary)}</p>${digest.points?.length ? `<ul>${digest.points.map(point => `<li>${escapeHtml(point)}</li>`).join('')}</ul>` : ''}${toAi}</div></div>`;
  } catch (error) {
    button.disabled = false;
    toast(error.message);
  }
  host.classList.remove('loading');
}

let voiceRec = null;
let voicePlayer = null;

// Where a recording goes: a comment under a post, or a message in a chat.
const voiceForm = record => record?.threadId ? document.querySelector?.('#dm-form') : modal.querySelector?.('#comment-form');

async function startVoice(projectId, threadId = '') {
  if (needLogin('Чтобы оставить голосовой, войди в аккаунт') || voiceRec) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast('Нет доступа к микрофону — разреши его в настройках сайта'); return; }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(item => MediaRecorder.isTypeSupported?.(item)) || '';
  const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
  const chunks = [];
  voiceRec = { recorder, chunks, stream, projectId, threadId, start: Date.now(), timer: 0, send: false };
  recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
  recorder.onstop = () => finishVoice();
  recorder.start(250);
  haptic('tap');
  const form = voiceForm(voiceRec);
  form?.classList.add('recording');
  form?.insertAdjacentHTML?.('afterbegin', `<div class="voice-rec"><i class="rec-dot"></i><b class="rec-time">0:00</b><span>Говори — до двух минут</span><button type="button" class="btn btn-ghost btn-sm" data-action="voice-cancel">Отмена</button><button type="button" class="btn btn-grad btn-sm" data-action="voice-stop">${icon('send')} Отправить</button></div>`);
  voiceRec.timer = setInterval(() => {
    if (!voiceRec) return;
    const seconds = Math.floor((Date.now() - voiceRec.start) / 1000);
    const clock = voiceForm(voiceRec)?.querySelector?.('.rec-time');
    if (clock) clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (seconds >= 120) stopVoice(true);
  }, 250);
}

function stopVoice(send) {
  if (!voiceRec) return;
  voiceRec.send = send;
  clearInterval(voiceRec.timer);
  try { voiceRec.recorder.stop(); } catch { finishVoice(); }
}

async function finishVoice() {
  const record = voiceRec;
  voiceRec = null;
  if (!record) return;
  record.stream.getTracks().forEach(track => track.stop());
  const form = voiceForm(record);
  form?.classList.remove('recording');
  form?.querySelector?.('.voice-rec')?.remove?.();
  if (!record.send) return;
  const duration = Math.round((Date.now() - record.start) / 1000);
  if (duration < 1 || !record.chunks.length) { toast('Слишком коротко'); return; }
  const blob = new Blob(record.chunks, { type: (record.recorder.mimeType || 'audio/webm').split(';')[0] });
  try {
    toast('Отправляем голосовое…');
    const url = await uploadBlob(blob, 'audio');
    if (record.threadId) {
      await sendChat(record.threadId, { voice: url, duration });
      toast('Голосовое отправлено');
      return;
    }
    const replyTo = replyTarget?.projectId === record.projectId ? replyTarget.id : '';
    const { project } = await apiCall('POST', `/api/projects/${encodeURIComponent(record.projectId)}/comments`, { voice: url, duration, replyTo });
    replyTarget = null;
    replaceProject(project);
    trackSignal(project, 'comment');
    refresh();
    rerenderComments(project.id);
    toast('Голосовой комментарий отправлен');
  } catch (error) {
    toast(error.message);
  }
}

function voiceHtml(url, duration = 0) {
  const src = uploadUrl(url);
  if (!src) return '';
  let seed = 0;
  for (const char of src) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const bars = Array.from({ length: 26 }, (_, index) => `<i style="--h:${25 + ((seed >> (index % 24)) + index * 37) % 75}%"></i>`).join('');
  const seconds = Math.max(0, Math.round(Number(duration) || 0));
  return `<button class="voice-note" data-action="play-voice" data-src="${src}" aria-label="Голосовой комментарий, ${seconds} с">${icon('play', 'v-play')}${icon('pause', 'v-pause')}<span class="voice-wave">${bars}</span><small>${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}</small></button>`;
}

function playVoice(button) {
  const src = button.dataset.src;
  if (voicePlayer && voicePlayer.dataset?.src === src && !voicePlayer.paused) { voicePlayer.pause(); return; }
  voicePlayer?.pause();
  document.querySelectorAll?.('.voice-note.playing').forEach(item => item.classList.remove('playing'));
  voicePlayer = new Audio(src);
  voicePlayer.dataset.src = src;
  button.classList.add('playing');
  const bars = [...(button.querySelectorAll?.('.voice-wave i') || [])];
  const paint = share => { const lit = Math.round(share * bars.length); bars.forEach((bar, index) => bar.classList.toggle('on', index < lit)); };
  voicePlayer.ontimeupdate = () => paint(voicePlayer.duration && Number.isFinite(voicePlayer.duration) ? voicePlayer.currentTime / voicePlayer.duration : 0);
  voicePlayer.onpause = () => button.classList.remove('playing');
  voicePlayer.onended = () => { button.classList.remove('playing'); paint(0); };
  voicePlayer.play().catch(() => { button.classList.remove('playing'); toast('Не получилось воспроизвести'); });
}

if (typeof window.addEventListener === 'function') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault?.();
    installPrompt = event;
  });
}

async function boot() {
  applyTheme();
  if (isIos() && isStandalone()) document.documentElement?.classList?.add?.('ios-app');
  window.matchMedia?.('(prefers-color-scheme: light)')?.addEventListener?.('change', () => applyTheme());
  if (readSetting(SOUND_KEY, '0') === '1') feedMuted = false;
  if (canReachServer) {
    main.innerHTML = `<div class="boot">${logoLoaderHtml()}</div>`;
    try {
      await loadBootstrap();
      online = true;
    } catch {
      online = false;
    }
  }
  render();
  if (online) { connectEvents(); countVisit(); }
  registerWorker().then(() => checkPush());
  if (online && remote?.account?.onboarding) openOnboarding();
  else if (online && me) restorePublishDraft();
  // Back from Google / Yandex / GitHub: show what went wrong, or greet, and tidy the address.
  const params = typeof URLSearchParams === 'function' ? new URLSearchParams(location.search || '') : null;
  if (params?.has('auth_error')) toast(params.get('auth_error'));
  if (params?.has('payment') && online) checkReturnedPayment(params.get('payment'));
  // An invitation (/?ref=<handle>): remembered for 30 days in a cookie the server reads when the account is made.
  const invitedBy = String(params?.get('ref') || '').replace(/[^\w]/g, '').slice(0, 20);
  if (invitedBy && online) {
    document.cookie = `dotop_ref=${invitedBy}; max-age=${30 * 86400}; path=/; samesite=lax`;
    if (!me && remote?.config?.referrals) toast(`Тебя пригласил @${invitedBy} — зарегистрируйся, и тебя ждёт подарок`);
  }
  if (online && me) openPlusFromLink();
  if (params?.has('auth_error') || params?.has('payment') || params?.has('ref')) history.replaceState?.(null, '', `${location.pathname}${location.hash}`);
}

/* Visitors for the admin page: one note per page load, sent only once a person has done something here — a real
   tap, key, wheel or mouse move and 1.5 s with the page in front, or 10 s in front. A crawler that never runs this,
   a page that is never looked at, a browser driven by a program (navigator.webdriver) send nothing; the server
   checks the rest (server/visits.mjs). The id is random and stays in this browser. */
function visitorId() {
  try {
    let id = localStorage.getItem('dotop-visitor') || '';
    if (!/^[\w-]{16,64}$/.test(id)) { id = crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`; localStorage.setItem('dotop-visitor', id); }
    return id;
  } catch {
    return '';
  }
}

function countVisit() {
  if (navigator.webdriver || typeof fetch !== 'function') return;
  const id = visitorId();
  if (!id) return;
  let shown = 0;
  let since = document.visibilityState === 'visible' ? performance.now() : 0;
  let moved = false;
  const visible = () => shown + (since ? performance.now() - since : 0);
  const events = ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'];
  const act = event => { if (event.isTrusted && !(event.type === 'pointermove' && !event.movementX && !event.movementY)) moved = true; };
  const seen = () => { if (document.visibilityState === 'visible') since ||= performance.now(); else { shown = visible(); since = 0; } };
  const stop = () => { clearInterval(timer); events.forEach(name => removeEventListener(name, act, true)); document.removeEventListener('visibilitychange', seen); };
  const timer = setInterval(() => {
    const time = visible();
    if (!((moved && time >= 1500) || time >= 10000)) { if (performance.now() > 30 * 60000) stop(); return; }
    stop();
    fetch('/api/visit', {
      method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, moved, shown: Math.round(time), webdriver: Boolean(navigator.webdriver), langs: navigator.languages?.length || (navigator.language ? 1 : 0), screen: [screen.width, screen.height] })
    }).catch(() => {});
  }, 500);
  events.forEach(name => addEventListener(name, act, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', seen);
}

boot();
