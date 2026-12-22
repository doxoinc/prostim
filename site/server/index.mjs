import http from 'node:http';
import { mkdir, open, readdir, readFile, stat, statfs, unlink, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.mjs';
import { HttpError, fail, sha256, token, hashPassword, verifyPassword, pairingCode, parseCookies, clip, cleanText, safeHttpUrl, initialsOf, colorFor, limiter } from './util.mjs';
import { addHelp, emptyHelp, helpPoints, helpSummary, trustSummary } from '../src/trust.js';
import { demoProjects, initialTopics } from '../src/data.js';
import { cleanStats, cleanTaste, emptyTaste, projectQuality, recordSignal, recordStat, statSignals, tasteSignals } from '../src/recommend.js';
import { cleanDemoUrl, cleanFocus, cleanPage, cleanPostFields, cleanTheme, cleanUpdateBlocks, cleanUpdateKind, forkSource, normalizeUrl, updateKinds, updateTextFromBlocks } from '../src/page.js';
import { MESSAGE_EDIT_MS, canEditMessage, chatReactions, reactionSummary, stickerById } from '../src/chat.js';
import { codeLetter, createMailer } from './mail.mjs';
import { I18N_EN } from '../src/i18n-en.js';
import { translateFor, useDictionary } from '../src/i18n.js';
import { applicationLabel, applicationState, cleanOfferPrice, offersWith, orderLabel, orderOpen, publisherOffers, steamStatusFor, taskFromRequest } from '../src/publisher.js';
import { appleName, authorizeUrl, checkClient, oauthLabel, oauthProfile, oauthProviders } from './oauth.mjs';
import { answerPreCheckout, checkProvider, createProviderPayment, creemWebhookOk, cryptoPayWebhookOk, MIN_PAYMENT_USD, methodMin, methodReady, nowPaymentsWebhookOk, payMethods, paymentsMode, providerStatus, resetPaymentCaches, telegramWebhookOk } from './payments.mjs';
import { createAssets, pack } from './assets.mjs';
import { createPages } from './pages.mjs';
import { createIndexNow } from './indexnow.mjs';
import { cleanCode, createAdmin, FEATURES, PROVIDERS, REWARDS, rewardText, SIGN_IN } from './admin.mjs';
import { aiLimits, boostPlan, boostPrice, cloudPacks, plusPlan } from '../src/ads.js';
import { canWear, cleanLookChoice, cleanStatus, lookItem, lookView, MOTION_VIDEO_LIMIT, profileAccents, sparkItem } from '../src/looks.js';
import { guestFeedPage } from './feed-page.mjs';
import { cashHeldFor, heldFor, paidSeats, potLeft, settledSeats, sparkWallet } from './bounties.mjs';
import { githubRepoName, inviteTester, makeTesterRepo, refreshTesterRepo, removeTester } from './tester-repo.mjs';
import { canAppeal, caseLocked, casePage, clearExpiredReports, declineTest, detachedHold, detachRound, submittedCase } from './test-cases.mjs';
import { cleanFunding, folderAccess, POT_MAX, releaseSplit, sparkPacks, GIFT_TEXT, GIFT_CUSTOM_MAX, guideKinds, postGifts, updateFromTask, cleanPlaytest, playtestSlots, cleanSteam, cleanSteamPrice, fundingAmounts, fundingKinds, cleanTestResults, demoTaskPrompt, demoUrlFromText, promptFromComment, publisherShouldNotice, repoChecks, sparkPrices, sparkRules, SPARK_PAIR_LIMIT, promptFromMessage, taskFromComment, taskFromDigest, taskFromFeedback, testReportText, testTally } from '../src/ecosystem.js';
import { cleanFeedPrefs, cleanLabel, cleanReview, commentDigest, commentKind, demoRating, NOTE_TEXT_MIN, noteKinds, noteStatus, reportReasons, threadComments } from '../src/social.js';
import { makerMatch } from '../src/trust.js';
import { cleanNotifyPrefs, createNotifier, notifyPrefs } from './notify.mjs';
import { CHAT_IDS, CHAT_PROVIDERS, CLOUD_EFFORTS, CLOUD_MODELS, chatEngine, chatProviderOf, createCloud } from './cloud.mjs';
import { vapidKeys } from './push.mjs';
import { createVisits, isBotAgent, visitPeriod } from './visits.mjs';
import { cleanSource, createAnalytics, statPeriod, viewerPlace } from './analytics.mjs';
import { VIDEO_UPLOAD_LIMIT, allowedVideoQuality } from '../src/compress.js';
import { createVideoWorker, probeVideoFile, videoWork } from './video.mjs';
import { countryOf } from './geo.mjs';
import { markTaskFilesRemoved, taskFilesToDrop } from './files.mjs';
import { embeddable, linkDraft, safeFetch, steamAppId, steamState } from './linkpreview.mjs';
import { BOX_SNAPSHOT_LIMIT, createBoxes } from './boxes.mjs';
import { acceptWebSocket, createScreens, refuseUpgrade } from './screen.mjs';
import { serveWisp } from './wisp.mjs';
import { createLinuxFiles } from './linux.mjs';
import { aiAvailable, aiCommentPrompt, aiCommentSummary, aiPostDraft, aiSteamTexts, siteJson, siteModelName, siteModelReady } from './ai.mjs';
import { createTriage, triageCandidates } from './triage.mjs';
import { createMoney } from './money.mjs';
import { centsText, costOf, MONEY_FUND_MAX, MONEY_OUT_MIN, payCents, payoutOk, payoutWays, SHARES_MAX, sharesTaken } from '../src/money.js';
import { cleanDevice, cleanRecord, createReplays, RECORD_BYTES } from './replays.mjs';
import { bugKindNames, hasRecorder, recorderTask, replayTask, replayText } from '../src/bugs.js';
import { createLive, tabId } from './live.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const staticRoot = path.join(root, 'src');
const agentFile = path.join(root, 'agent', 'prostim-agent.mjs');
// Compresses videos in the browser before upload (src/compress.js loads it only when a video is picked).
const mediabunnyFile = path.join(root, 'node_modules', 'mediabunny', 'dist', 'bundles', 'mediabunny.min.mjs');
// noVNC draws the screen of a cloud computer with a card; its ES modules are served as they are.
const novncDir = path.join(root, 'node_modules', '@novnc', 'novnc');
const PORT = Number(process.env.PORT) || Number(process.argv[process.argv.indexOf('--port') + 1]) || 4173;
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
const SESSION_DAYS = 60;
const MODES = ['read', 'edit', 'full'];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.sh': 'text/x-shellscript; charset=utf-8' };

const deployedCommit = () => String(process.env.GIT_COMMIT || process.env.RENDER_GIT_COMMIT || '').slice(0, 7);

// dotop moved from Render to AWS. A copy still deployed on Render only sends everyone to the new address
// and never opens the old database, so nobody signs up or posts on the old site by mistake.
const MOVED_TO = String(process.env.MOVED_TO ?? (process.env.RENDER ? 'https://dotop.app' : '')).replace(/\/$/, '');
if (MOVED_TO) {
  http.createServer((request, response) => {
    if (request.url === '/healthz') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(JSON.stringify({ ok: true, commit: deployedCommit(), movedTo: MOVED_TO }));
    }
    response.writeHead(308, { Location: `${MOVED_TO}${request.url}`, 'Cache-Control': 'no-store' });
    response.end();
  }).listen(PORT, HOST, () => console.log(`dotop переехал: все запросы уходят на ${MOVED_TO}`));
  // Everything below is the real site; on the old address the module stops here for good.
  await new Promise(() => {});
}

const db = await openDatabase({ directory: DATA_DIR, url: process.env.DATABASE_URL });
const mailer = createMailer(process.env, DATA_DIR);
// With a real mailbox every new account confirms its e-mail; REQUIRE_EMAIL=0 or 1 overrides that.
const REQUIRE_EMAIL = process.env.REQUIRE_EMAIL ? process.env.REQUIRE_EMAIL === '1' : mailer.real;
const D = db.data;
// The admin page's settings (payment keys, switches, features) go over the environment before anything reads it.
const money = createMoney({ D });
const admin = createAdmin({ D, save: () => db.save(), grant: (user, reward, label) => grantReward(user, reward, label) });
admin.apply();
// Who comes to the site, without bots, for the admin page (server/visits.mjs).
const visits = createVisits({ D, save: () => db.save() });
const analytics = createAnalytics({ D });
// The pages read without the app: search engines, AI assistants, messengers (server/pages.mjs).
const pages = createPages({ D, isPublic: project => visibleTo(project, ''), offers: () => offersWith(D.offerSettings) });
seed();
migrate();
// The cloud mode of ИИ-мир: Claude Code on a user's computer runs through our key (see cloud.mjs).
const cloud = createCloud({ D, save: () => db.save(), env: process.env, clientIp, hasPlus, paidPlus: cloudPlus });
// The AI's sorting of a post's comments for its author, in the background (server/triage.mjs).
const triage = createTriage({
  save: () => db.save(), push: (userId, data) => pushTo([userId], 'triage', data), complete: (...args) => cloud.complete(...args),
  siteAsk: options => siteJson(process.env, options), siteName: () => siteModelName(process.env), siteReady: () => siteModelReady(process.env),
  hasPlus: user => hasPlus(user), nameOf: comment => personRef(comment.userId, comment.name).name
});

// Keys and lists added after the first pilot data was written.
function migrate() {
  for (const key of ['notifications', 'pushSubs', 'blocks', 'feedPrefs', 'aiPrefs', 'secrets']) D[key] ||= {};
  D.reports ||= [];
  for (const project of D.projects) {
    for (const comment of project.comments) comment.id ||= randomUUID();
    project.updates ||= [];
    project.watchers ||= [];
    project.reposts ||= [];
    project.steam = cleanSteam(project.steam);
  }
  vapidKeys(process.env, D.secrets);
  db.save();
}

const notifier = createNotifier({
  D, env: process.env,
  save: () => db.save(),
  live: (userIds, event, data) => {
    pushTo(userIds, event, data);
    if (event === 'notify') for (const id of userIds) liveNotice(id, data);
  },
  keys: () => vapidKeys(process.env, D.secrets),
  get subject() { return process.env.PUSH_SUBJECT || D.secrets.pushSubject || 'mailto:noreply@example.com'; },
  nameOf: userId => D.users[userId]?.name || 'Кто-то',
  cardOf: userId => { const user = D.users[userId]; return user ? { handle: user.handle, name: user.name, initials: user.initials, color: user.color, avatar: user.avatar || '' } : null; },
  projectTitle: projectId => D.projects.find(project => project.id === projectId)?.title || 'проект'
});

/* Blocks: either side of a block stops seeing and reaching the other */

function privacyOf(user) {
  const saved = user?.privacy || {};
  return {
    messages: ['all', 'following', 'nobody'].includes(saved.messages) ? saved.messages : 'all',
    comments: ['all', 'following'].includes(saved.comments) ? saved.comments : 'all',
    reposts: saved.reposts !== false
  };
}

const follows = (userId, otherId) => (D.follows[userId] || []).includes(otherId);

const blockedBy = (userId, otherId) => Boolean(userId && otherId) && (D.blocks[userId] || []).includes(otherId);
const blockedEither = (left, right) => blockedBy(left, right) || blockedBy(right, left);

function visibleTo(project, meId) {
  if (project.ownerId === meId) return true;
  return !project.flagged && !heldBack(project) && !blockedEither(meId, project.ownerId);
}

// A post the check holds back: the same game claimed earlier by someone else (until an admin decides), or one
// an admin took down. Its author still sees it, with a note why.
function heldBack(project) {
  const review = project.review;
  return Boolean(review && (review.state === 'removed' || (review.state === 'open' && review.hidden)));
}

/* Seed: official account, demo authors and their sample projects */

function seed() {
  if (!D.users.prostim) {
    D.users.prostim = { id: 'prostim', handle: 'dotop', name: 'dotop', initials: 'D', color: '#9fcaff', bio: 'Официальный аккаунт сервиса', official: true, createdAt: Date.now() };
  }
  // The service was dotop before it became dotop: the official account keeps its id and takes the new
  // name and handle (the handle only if nobody holds it yet).
  const official = D.users.prostim;
  if (official.name === 'про' + '.стим') { official.name = 'dotop'; official.initials = 'D'; }
  if (official.handle === 'prostim' && !Object.values(D.users).some(user => user.handle === 'dotop')) official.handle = 'dotop';
  if (D.projects.length || Object.keys(D.users).length > 1) { addDemoPages(); seedDemoAds(); db.save(); return; }
  const now = Date.now();
  for (const project of demoProjects) {
    if (!D.users[project.handle]) D.users[project.handle] = { id: project.handle, handle: project.handle, name: project.author, initials: project.initials, color: project.color, bio: '', demo: true, createdAt: now - 864e5 * 40 };
  }
  demoProjects.forEach((project, index) => {
    D.projects.push({
      id: project.id, ownerId: project.handle, title: project.title, summary: project.summary, description: project.description,
      category: project.category, url: '', scene: project.scene, slides: project.slides, images: [], tags: project.tags,
      createdAt: now - (index + 1) * 36e5 * 7, seedVotes: project.votes, votes: [], saves: [],
      comments: project.comments.map(comment => ({ id: randomUUID(), userId: null, name: comment.name, text: comment.text, time: comment.time, createdAt: now - 36e5 })),
      ...cleanPostFields(project)
    });
  });
  const authors = { 'dotop': 'prostim', 'Алина': 'alinar', 'Дан': 'danm' };
  initialTopics.forEach((topic, index) => {
    D.topics.push({
      id: topic.id, userId: authors[topic.author] || 'prostim', title: topic.title, category: topic.category, pinned: Boolean(topic.pinned), createdAt: now - index * 864e5,
      replies: topic.replies.map(text => ({ id: randomUUID(), userId: 'prostim', text, createdAt: now - index * 864e5 + 6e5 }))
    });
  });
  seedDemoAds();
  db.save();
}

// Two demo posts run as ads, so the feed shows how promotion looks before anyone has bought it.
// DEMO_ADS=0 takes them out.
function seedDemoAds() {
  D.promotions ||= [];
  D.orders ||= [];
  D.offerSettings ||= {};
  if (process.env.DEMO_ADS === '0') { D.promotions = D.promotions.filter(item => !item.demo); return; }
  const now = Date.now();
  for (const projectId of ['between-shores', 'pulse']) {
    const project = D.projects.find(item => item.id === projectId);
    if (!project || D.promotions.some(item => item.demo && item.projectId === projectId)) continue;
    D.promotions.push({ id: `ad-demo-${projectId}`, projectId, ownerId: project.ownerId, plan: 'month', days: 3650, impressions: 1e9, shown: 0, clicks: 0, status: 'active', demo: true, createdAt: now, startsAt: now, endsAt: now + 3650 * 864e5 });
  }
}

// Demo posts seeded before posts had pages get the page, facts and colours from data.js once.
function addDemoPages() {
  for (const demo of demoProjects) {
    const project = D.projects.find(item => item.id === demo.id && item.ownerId === demo.handle);
    if (project && !project.theme) Object.assign(project, cleanPostFields(demo));
  }
}

/* Views */

function userStats() {
  const stats = new Map(Object.keys(D.users).map(id => [id, { projects: 0, votesReceived: 0, followers: 0, following: 0, comments: 0, scores: [], help: emptyHelp() }]));
  for (const project of D.projects) {
    for (const comment of project.comments) {
      if (comment.hidden || !comment.userId || comment.userId === project.ownerId) continue;
      const helper = stats.get(comment.userId);
      if (helper) addHelp(helper.help, comment, commentKind(comment), project.id);
    }
    const entry = stats.get(project.ownerId);
    if (!entry) continue;
    entry.projects += 1;
    entry.votesReceived += project.votes.length + (project.seedVotes || 0);
    entry.comments += threadComments(project.comments).length;
  }
  for (const [follower, list] of Object.entries(D.follows)) {
    if (stats.has(follower)) stats.get(follower).following = list.length;
    for (const id of list) if (stats.has(id)) stats.get(id).followers += 1;
  }
  for (const rating of D.ratings) stats.get(rating.targetId)?.scores.push(rating.score);
  return stats;
}

// A person's help, for the «Вклад» tab: each comment of theirs on someone else's post (one this viewer may see)
// that the author marked, took into a task, shipped a fix for or paid a test reward for, with the dated events
// on it. Help in private messages stays private. Dates that older records lack fall back to the comment's own date;
// the reward and «taken into a task» dates are kept from Dec 2026 on (fixSparks, bountyPaid, taskedAt).
// contribReport (src/trust.js) sorts the record by period.
function contribItems(target, viewerId) {
  const refs = new Set(target.sparkRefs || []);
  const items = [];
  const comments = [];
  for (const project of D.projects) {
    if (project.ownerId === target.id || !visibleTo(project, viewerId)) continue;
    for (const comment of project.comments) {
      if (comment.userId !== target.id || comment.hidden) continue;
      const at = Number(comment.createdAt) || 0;
      const likes = Math.min(5, Array.isArray(comment.likes) ? comment.likes.filter(id => id !== comment.userId).length : Number(comment.likes) || 0);
      const posted = likes * helpPoints.like + (comment.review ? helpPoints.review : 0);
      const fixedSparks = comment.fixSparks || (refs.has(`fixed:${comment.id}`) ? sparkRules.fixed.amount : 0);
      const bounty = comment.bountyPaid || (refs.has(`bounty:${comment.id}`) ? -1 : 0);
      const update = comment.resolved ? (project.updates || []).find(item => item.id === comment.resolved) : null;
      const pinned = project.pinnedComment === comment.id;
      if (!(comment.accepted || comment.taskId || comment.resolved || pinned || bounty || comment.tip)) {
        comments.push([at, posted]);
        continue;
      }
      const events = [{ type: 'posted', at, points: posted }];
      if (pinned) events.push({ type: 'pinned', at, points: helpPoints.pinned });
      if (comment.accepted) events.push({ type: 'accepted', at: comment.acceptedAt || at, points: helpPoints.accepted });
      if (comment.taskId) events.push({ type: 'tasked', at: comment.taskedAt || D.tasks[comment.taskId]?.createdAt || at, points: helpPoints.tasked });
      if (comment.resolved) events.push({ type: 'fixed', at: update?.createdAt || comment.acceptedAt || at, points: helpPoints.fixed, sparks: fixedSparks, title: update?.title || '', version: update?.version || '' });
      if (comment.releaseBonus && target.id === viewerId) {
        events.push({ type: 'release-bonus', at: comment.releaseBonus.at, points: 0, sparks: comment.releaseBonus.amount });
      }
      if (comment.tip) events.push({ type: 'tip', at: comment.tip.at, points: 0, sparks: target.id === viewerId && !comment.tip.money ? comment.tip.amount : 0, ...(comment.tip.money && target.id === viewerId ? { cents: comment.tip.amount } : {}) });
      if (bounty) events.push({ type: 'bounty', at: comment.bountyAt || comment.acceptedAt || at, points: 0, sparks: comment.bountyCash ? 0 : Math.max(0, bounty), ...(comment.bountyCash && target.id === viewerId ? { cents: bounty } : {}) });
      items.push({
        id: comment.id, project: { id: project.id, title: project.title }, kind: commentKind(comment), test: Boolean(comment.test), review: Boolean(comment.review),
        text: cleanText(comment.test ? comment.test.title || comment.text : comment.text, 240), createdAt: at, likes, events
      });
    }
  }
  return { since: target.createdAt || 0, items, comments };
}

function publicUser(user, stats = userStats()) {
  if (!user) return null;
  const entry = stats.get(user.id) || { projects: 0, votesReceived: 0, followers: 0, following: 0, comments: 0, scores: [], help: emptyHelp() };
  return {
    id: user.id, handle: user.handle, name: user.name, initials: user.initials, color: user.color, avatar: user.avatar || '', bio: user.bio || '',
    createdAt: user.createdAt, demo: Boolean(user.demo), official: Boolean(user.official), plus: hasPlus(user), look: lookView(user.look, { plus: hasPlus(user), owned: user.owned || [] }),
    projects: entry.projects, followers: entry.followers, following: entry.following, votesReceived: entry.votesReceived,
    ...trustSummary(entry),
    help: helpSummary(entry.help)
  };
}

function personRef(userId, fallbackName = 'Гость') {
  const user = D.users[userId];
  return user ? { name: user.name, handle: user.handle, initials: user.initials, color: user.color, avatar: user.avatar || '' } : { name: fallbackName, handle: '', initials: initialsOf(fallbackName), color: '#cfd9c4', avatar: '' };
}

function projectMedia(project) {
  return project.media || (project.images || []).map(url => ({ type: 'image', url }));
}

function projectView(project, meId) {
  const owner = D.users[project.ownerId] || { name: 'Автор', handle: 'unknown', initials: '?', color: '#cfd9c4' };
  const voted = Boolean(meId && project.votes.includes(meId));
  return {
    id: project.id, title: project.title, summary: project.summary, description: project.description, category: project.category,
    url: project.url, video: project.video || '', scene: project.scene, media: projectMedia(project), images: project.images || [], tags: project.tags || [], createdAt: project.createdAt,
    ...cleanPostFields(project, block => ({ url: block.url, type: block.type })),
    slides: projectMedia(project).length || project.slides || 1,
    author: owner.name, handle: owner.handle, initials: owner.initials, color: owner.color, avatar: owner.avatar || '',
    votes: (project.seedVotes || 0) + project.votes.length - Number(voted),
    saves: project.saves.length,
    stats: cleanStats(D.feedStats[project.id]),
    demoBlocked: Boolean(project.demoBlocked), demoRecords: Boolean(project.demoRecords),
    playtest: project.playtest?.open !== false || project.ownerId === meId ? playtestView(project, meId) : null,
    demoRating: demoRating(project.comments.filter(comment => !comment.hidden)),
    ...notesView(project, meId),
    lastUpdateAt: project.lastUpdateAt || 0,
    updates: (project.updates || []).map(update => ({ id: update.id, kind: cleanUpdateKind(update.kind), title: update.title, text: update.text || '', version: update.version || '', capsule: update.capsule || '', image: update.blocks?.length ? '' : update.image || '', ...(update.blocks?.length ? { blocks: update.blocks } : {}), ...(update.taskId ? { taskId: update.taskId } : {}), ...(update.fromAi ? { fromAi: true } : {}), ...(update.split && project.ownerId === meId ? { split: update.split } : {}), ...(update.editedAt ? { editedAt: update.editedAt } : {}), createdAt: update.createdAt })),
    watchers: (project.watchers || []).length,
    funding: fundingView(project),
    pot: project.pot ? { left: potLeft(project), paid: project.pot.paid || 0, people: (project.pot.people || []).length } : null,
    shares: sharesView(project, meId),
    forkable: Boolean(forkSource(project)), forkOf: project.forkOf ? forkRef(project.forkOf) : null, forkPending: Boolean(project.forkPending),
    forks: forksOf(project.id).length, myFork: meId ? forksOf(project.id).find(item => item.ownerId === meId)?.id || '' : '',
    reposts: (project.reposts || []).length,
    reposters: (project.reposts || []).filter(id => id === meId || privacyOf(D.users[id]).reposts).slice(-30).map(id => D.users[id]?.handle).filter(Boolean),
    flagged: project.ownerId === meId && Boolean(project.flagged),
    review: project.ownerId === meId && project.review && (heldBack(project) || project.review.state === 'removed') ? { state: project.review.state, reason: project.review.reason, other: project.review.other || '' } : null,
    steam: { status: project.steam?.status || 'none', releaseAt: project.steam?.releaseAt || 0, price: project.steam?.price || null, ...(project.ownerId === meId ? { checklist: project.steam?.checklist || {} } : {}) },
    ...(project.ownerId === meId ? { workspaceId: project.workspaceId || '', repo: project.repo || null, publisherNoticed: project.publisherNoticed || 0, applicationId: project.applicationId || '', demoDraft: project.demoDraft?.url !== project.demo ? project.demoDraft || null : null } : {}),
    comments: project.comments.filter(comment => !comment.hidden && !blockedEither(meId, comment.userId)).map(comment => ({
      id: comment.id, ...personRef(comment.userId, comment.name), text: comment.text || '', time: comment.time || '', createdAt: comment.createdAt,
      likes: (comment.likes || []).length, liked: Boolean(meId && (comment.likes || []).includes(meId)), replyTo: comment.replyTo || '',
      voice: comment.voice || '', duration: comment.duration || 0, pinned: project.pinnedComment === comment.id, mine: Boolean(meId && comment.userId === meId),
      byAuthor: comment.userId ? comment.userId === project.ownerId : comment.name === owner.name, mention: D.users[comment.mentionId]?.handle || '',
      accepted: Boolean(comment.accepted), taskId: project.ownerId === meId ? comment.taskId || '' : '', tasked: Boolean(comment.taskId),
      kind: commentKind(comment), label: comment.label || '', review: comment.review || null, resolved: comment.resolved || '',
      ...(comment.retest ? { retest: comment.retest.state } : {}),
      ...(comment.replay || comment.device ? { replay: replays.view(comment, Boolean(meId && (comment.userId === meId || project.ownerId === meId))) } : {}),
      // Everyone sees which comments the author paid for: that is what makes others look closer.
      ...(comment.tip ? { tip: comment.tip.amount, ...(comment.tip.money ? { tipCash: true } : {}) } : {}),
      ...(meId && (comment.userId === meId || project.ownerId === meId) ? {
        ...(comment.bountyPaid ? { bountyPaid: comment.bountyPaid, ...(comment.bountyCash ? { bountyCash: true } : {}) } : {}),
        ...(comment.reviewReason ? { reviewReason: comment.reviewReason } : {}),
        ...(comment.releaseBonus ? { releaseBonus: comment.releaseBonus.amount } : {}),
        ...(comment.fixSparks ? { fixSparks: comment.fixSparks } : {})
      } : {}),
      ...(project.ownerId === meId && comment.test ? { reportVersion: comment.editedAt || comment.createdAt } : {}),
      test: comment.test ? { title: comment.test.title, current: comment.test.id === project.playtest?.id, results: comment.test.results, note: comment.test.note || '', platform: comment.test.platform || '', ...testTally(comment.test.results) } : null, images: comment.images || [],
      ...(project.ownerId === meId && comment.ai ? { ai: { tags: comment.ai.tags, noise: comment.ai.noise, priority: comment.ai.priority, summary: comment.ai.summary } } : {})
    })),
    ...(project.ownerId === meId && project.triage ? { triage: project.triage } : {})
  };
}

// Versions of each project, rebuilt only after a version is made or a post deleted.
let forkIndex = null;
function forksOf(id) {
  if (!forkIndex) {
    forkIndex = new Map();
    for (const item of D.projects) if (item.forkOf) forkIndex.set(item.forkOf, [...(forkIndex.get(item.forkOf) || []), item]);
  }
  return forkIndex.get(id) || [];
}

function forkRef(id) {
  const parent = D.projects.find(item => item.id === id);
  return parent ? { id, title: parent.title, handle: D.users[parent.ownerId]?.handle || '' } : { id, title: '', handle: '', gone: true };
}

function topicView(topic) {
  const author = personRef(topic.userId);
  return {
    id: topic.id, title: topic.title, category: topic.category, pinned: topic.pinned, createdAt: topic.createdAt,
    author: author.name, handle: author.handle, color: author.color, avatar: author.avatar,
    replies: topic.replies.map(reply => ({ ...personRef(reply.userId), text: reply.text, createdAt: reply.createdAt }))
  };
}

// The message a reply answers, as the small block above the reply: who wrote it and a short excerpt. A reply to a
// message removed since (or hidden by this person) carries no block at all, not a «сообщение удалено».
function messageQuote(original, meId) {
  const kind = original.text ? '' : original.voice ? 'voice' : original.sticker ? 'sticker' : original.image ? 'image' : original.project ? 'project' : '';
  return { id: original.id, from: original.from === meId ? 'me' : 'them', text: String(original.text || '').slice(0, 160), kind };
}

// The compact response is opt-in so installed older clients keep their full inbox.
function threadsFor(meId, query = null, onlyId = null) {
  const compact = query?.get('inbox') === 'preview';
  const open = compact ? query.get('chat') : null;
  const byOther = new Map();
  for (const message of D.messages) {
    if (message.from !== meId && message.to !== meId) continue;
    // «Удалить у себя»: the message stays for the other person only.
    if (message.hiddenFor?.includes(meId)) continue;
    const other = message.from === meId ? message.to : message.from;
    if (onlyId && other !== onlyId) continue;
    if (!byOther.has(other)) byOther.set(other, []);
    byOther.get(other).push(message);
  }
  const reads = D.reads[meId] || {};
  return [...byOther.entries()].filter(([other]) => D.users[other]).map(([other, list]) => {
    const user = D.users[other];
    const preview = compact && open !== user.handle && list.length > 1;
    const shown = preview ? list.slice(-1) : list;
    // A preview never needs quoted text. Index visible originals once for the open chat.
    const originals = !preview && list.some(item => item.replyTo) ? new Map(list.map(item => [item.id, item])) : null;
    return {
      ...(preview ? { preview: true } : {}),
      id: user.handle, handle: user.handle, name: user.name, initials: user.initials, color: user.color, avatar: user.avatar || '', official: Boolean(user.official),
      // Folders of the inbox: dotop's own chat, talks about money for a project, and everything else.
      folder: user.official ? 'service' : list.some(message => message.topic === 'funding') ? 'funding' : 'personal',
      unread: list.filter(message => message.to === meId && message.createdAt > (reads[other] || 0)).length,
      lastAt: list[list.length - 1].createdAt,
      blocked: blockedBy(meId, other), blockedMe: blockedBy(other, meId),
      messages: shown.map(message => ({ id: message.id, from: message.from === meId ? 'me' : 'them', text: message.text, image: message.image || '', sticker: message.sticker || '', voice: message.voice || '', duration: message.duration || 0, project: message.project || '', ...(message.topic ? { topic: message.topic, funding: message.funding || null } : {}), ...(message.replyTo && originals?.has(message.replyTo) ? { replyTo: messageQuote(originals.get(message.replyTo), meId) } : {}), ...(message.taskId ? { tasked: true } : {}), ...(message.resolved ? { resolved: true } : {}), ...(message.editedAt ? { edited: true, editedAt: message.editedAt } : {}), reactions: reactionSummary(message.reactions, meId), createdAt: message.createdAt }))
    };
  }).sort((left, right) => right.lastAt - left.lastAt);
}

function userByHandle(handle) {
  const key = String(handle || '').toLowerCase();
  return Object.values(D.users).find(user => user.handle === key) || null;
}

/* Workspaces, devices and access */

function roleFor(workspace, userId) {
  if (!workspace || !userId) return null;
  if (workspace.ownerId === userId) return 'owner';
  return workspace.shares?.find(share => share.userId === userId)?.role || null;
}

function workspaceAudience(workspace) {
  return [workspace.ownerId, ...(workspace.shares || []).map(share => share.userId)];
}

// The text the model is writing right now, per running task: kept in memory only, never saved — the finished
// text replaces it.
const taskDrafts = new Map();

function taskSummary(task) {
  const author = D.users[task.userId];
  return { draft: taskDrafts.get(task.id) || null, reverted: task.reverted ? { at: task.reverted.at, files: task.reverted.files } : null, id: task.id, chatId: task.chatId || task.id, ...(task.forkOf ? { forkOf: { taskId: task.forkOf, chatId: D.tasks[task.forkOf]?.chatId || '' } } : {}), prompt: task.prompt, attachments: task.attachments || [], mode: task.mode, status: task.status, engine: task.engine, createdAt: task.createdAt, finishedAt: task.finishedAt || null, costUsd: task.costUsd ?? null, handle: author?.handle || '', author: author?.name || '', projectId: task.projectId || '', purpose: task.purpose || '', demoUrl: task.demoUrl || '', feedback: (task.feedback || []).length, autoPublish: Boolean(task.autoPublish), publishedUpdate: task.publishedUpdate || '',
    model: task.model || '', effort: task.effort || '', cloud: task.cloud ? { usd: task.cloud.usd, input: task.cloud.input, output: task.cloud.output, cacheRead: task.cloud.cacheRead || 0, requests: task.cloud.requests, model: task.cloud.model || '', own: Boolean(task.cloud.own) } : null, cloudIssue: task.cloudIssue || '' };
}

// The newest agent, read from the file the site hands out: the site can say when a computer runs an older one.
const AGENT_LATEST = (/const VERSION = '([\d.]+)'/.exec(readFileSync(agentFile, 'utf8')) || [])[1] || '';

// An engine as the agent reports it. From 0.9.0 Claude Code and Codex also say which models a task may ask
// for (with the levels of reasoning each one has), what the program runs by itself, and, on a cloud
// computer, that the person can sign in to their own account from the site.
// Codex names models of other providers with «/» (openai/gpt-6.2-sol in config.toml); the agent passes them as
// one argument, never through a shell.
const ENGINE_MODEL = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
// Codex models may think one level more than the cloud offers.
const LOCAL_EFFORTS = [...CLOUD_EFFORTS, 'ultra'];
// Models of the agent's own loop (agent 0.15.0) go into JSON, never into a command line: their names may have
// «/» and «@», as services that resell many providers name them (deepseek/deepseek-chat).
const API_MODEL = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
// Engines of the agent's own loop on the computer itself: models the person runs there (Ollama, LM Studio)
// or an address they gave the agent. The site never sees their keys.
const LOCAL_API_ENGINES = ['ollama', 'lmstudio', 'api'];
const cleanEfforts = list => (Array.isArray(list) ? list : []).filter(level => LOCAL_EFFORTS.includes(level)).filter((level, index, all) => all.indexOf(level) === index);

function cleanEngine(engine) {
  const clean = { id: cleanText(engine?.id, 20), label: cleanText(engine?.label, 60), version: cleanText(engine?.version, 40), ok: Boolean(engine?.ok), note: cleanText(engine?.note, 200) };
  if (LOCAL_API_ENGINES.includes(clean.id)) {
    clean.models = (Array.isArray(engine.models) ? engine.models : []).slice(0, 24).filter(model => API_MODEL.test(String(model?.id || ''))).map(model => ({ id: model.id, name: cleanText(model.name, 60) || model.id, note: cleanText(model.note, 60), efforts: [] }));
    clean.model = API_MODEL.test(String(engine.model || '')) ? engine.model : clean.models[0]?.id || '';
    clean.efforts = [];
    clean.local = true;
    return clean;
  }
  if (!['claude', 'codex'].includes(clean.id)) return clean;
  if (Array.isArray(engine.models)) {
    clean.models = engine.models.slice(0, 16).filter(model => ENGINE_MODEL.test(String(model?.id || ''))).map(model => ({ id: model.id, name: cleanText(model.name, 40) || model.id, note: cleanText(model.note, 60), efforts: cleanEfforts(model.efforts), ...(model.default === true ? { default: true } : {}) }));
    clean.model = ENGINE_MODEL.test(String(engine.model || '')) ? engine.model : '';
    clean.effort = LOCAL_EFFORTS.includes(engine.effort) ? engine.effort : '';
    clean.efforts = cleanEfforts(engine.efforts);
  }
  if (engine.login === true) Object.assign(clean, { login: true, account: engine.account === true });
  return clean;
}

// What a computer can run, as its agent reported it. Agents before 0.5.0 do not know the cloud, and early
// 0.5.0 ones know only its Claude: the missing ones are listed as unavailable, with the way to get them.
function deviceEngines(device) {
  const engines = [...(device.engines || [])];
  // A phone (src/phone.js) is as new as the page: what it lists is all it runs, nothing to update.
  if (!engines.length || device.platform === 'phone') return engines;
  const update = `Обнови агент на компьютере${AGENT_LATEST ? ` до ${AGENT_LATEST}` : ''} — команда в «ИИ-мир → Подключить»`;
  if (!engines.some(engine => engine.id === 'cloud')) engines.push({ id: 'cloud', label: 'Облако dotop · Claude', version: '', ok: false, note: update, outdated: true });
  if (!engines.some(engine => engine.id === 'cloud-gpt')) engines.push({ id: 'cloud-gpt', label: 'Облако dotop · GPT', version: '', ok: false, note: update, outdated: true });
  // DeepSeek, Gemini and a model of one's own run in the agent's own loop, from agent 0.15.0.
  for (const provider of CHAT_IDS) if (!engines.some(engine => engine.id === chatEngine(provider))) engines.push({ id: chatEngine(provider), label: `Облако dotop · ${CHAT_PROVIDERS[provider].name}`, version: '', ok: false, note: update, outdated: true });
  return engines;
}

/* Chats of a folder, like the sessions of Claude Code and Codex: a task goes on in the chat it was sent to, and
   resumes that chat's session of the same program. Tasks from before chats join the chat of the session they
   resumed, or open one of their own. */
function folderTasks(workspaceId) {
  const tasks = Object.values(D.tasks).filter(task => task.workspaceId === workspaceId).sort((left, right) => left.createdAt - right.createdAt);
  const bySession = new Map();
  for (const task of tasks) {
    if (!task.chatId) task.chatId = (task.resumeSessionId && bySession.get(task.resumeSessionId)) || task.id;
    if (task.sessionId) bySession.set(task.sessionId, task.chatId);
  }
  return tasks;
}

function chatList(tasks, titles = {}) {
  const chats = new Map();
  for (const task of tasks) {
    const chat = chats.get(task.chatId) || { id: task.chatId, title: titles[task.chatId] || clip(task.prompt, 80), named: Boolean(titles[task.chatId]), createdAt: task.createdAt, updatedAt: task.createdAt, count: 0, engines: [] };
    chat.updatedAt = task.createdAt;
    chat.count += 1;
    if (task.worktree) chat.worktree = true;
    if (!chat.engines.includes(task.engine)) chat.engines.push(task.engine);
    chats.set(task.chatId, chat);
  }
  return [...chats.values()].sort((left, right) => right.updatedAt - left.updatedAt);
}

// A computer as pages see it: name, agent version, whether it is online, what it allows and its AI engines.
function deviceView(device, userId) {
  return device ? { id: device.id, name: device.name, version: device.version || '', platform: device.platform, box: Boolean(boxes.byDevice(device.id)), online: agentStreams.has(device.id), lastSeen: device.lastSeen || null, allow: device.allow || 'edit', engines: deviceEngines(device).map(engine => ({ ...cloud.engineView(engine, D.users[device.ownerId], device.ownerId === userId), ...(engine.id === 'cloud-gpt' && device.platform === 'phone' ? { runs: cloud.gptPhoneName(device.ownerId) } : {}) })) } : null;
}

function workspaceView(workspace, userId, detailed = false, chatId = '') {
  const device = D.devices[workspace.deviceId];
  const owner = D.users[workspace.ownerId];
  const tasks = folderTasks(workspace.id);
  const view = {
    id: workspace.id, name: workspace.name, present: workspace.present !== false, branch: workspace.branch || '', dirty: workspace.dirty || 0, isGit: Boolean(workspace.isGit), remote: workspace.remote || '', pages: workspace.pages || '',
    role: roleFor(workspace, userId), ownerHandle: owner?.handle || '', ownerName: owner?.name || '',
    device: deviceView(device, userId),
    lastTask: tasks.length ? taskSummary(tasks[tasks.length - 1]) : null,
    taskCount: tasks.length
  };
  // A phone's folder lives in its owner's browser (src/phone.js): that page finds it by its key.
  if (device?.platform === 'phone' && device.ownerId === userId) view.key = workspace.key;
  if (detailed) {
    const chats = chatList(tasks, workspace.chatTitles || {}).map(chat => workspace.chatMerged?.[chat.id] ? { ...chat, merged: workspace.chatMerged[chat.id] } : chat);
    view.chats = chats.slice(0, 60);
    view.chat = chats.some(chat => chat.id === chatId) ? chatId : chats[0]?.id || '';
    view.tasks = tasks.filter(task => task.chatId === view.chat).slice(-60).map(task => ({ ...taskSummary(task), events: task.events }));
    if (view.role === 'owner') view.shares = (workspace.shares || []).map(share => ({ ...personRef(share.userId), role: share.role }));
    if (view.role === 'owner' && workspace.guide) view.guide = workspace.guide;
  }
  return view;
}

function requireWorkspace(id, user, minimum = 'view') {
  const workspace = D.workspaces[id];
  const role = roleFor(workspace, user?.id);
  if (!workspace || !role) fail(404, 'Проект не найден');
  const rank = { view: 0, run: 1, owner: 2 };
  if (rank[role] < rank[minimum]) fail(403, 'Недостаточно прав');
  return { workspace, role, device: D.devices[workspace.deviceId] };
}

/* Live channels: browsers and device agents over Server-Sent Events */

const browserStreams = new Map();
const agentStreams = new Map();

// Cloud computers (server/boxes.mjs): one device per person's box, the same id every start and a new token.
const boxes = createBoxes({
  D, save: () => db.save(), env: process.env, dataDir: DATA_DIR, hasPlus, online: id => agentStreams.has(id), randomId: () => `b-${randomUUID().slice(0, 12)}`,
  // The owner's pages redraw the computer at once: started, running, saving, stopped.
  changed: box => pushTo([box.ownerId], 'box', { status: box.status }),
  stopped: box => finishUnlink(box),
  // The computer itself, so a cloud PC without projects still shows up in «Новый проект».
  describeDevice: (deviceId, userId) => deviceView(D.devices[deviceId], userId),
  newDevice(user, box) {
    const raw = token();
    let device = box.deviceId && D.devices[box.deviceId];
    if (!device) {
      device = { id: `d-${randomUUID().slice(0, 12)}`, ownerId: user.id, name: 'Облачный ПК', platform: 'dotop-cloud', allow: 'full', engines: [], createdAt: Date.now(), lastSeen: 0, cloud: true };
      D.devices[device.id] = device;
    }
    Object.assign(device, { tokenHash: sha256(raw), revoked: false, unlinking: false });
    return { id: device.id, token: raw };
  }
});
// Screens of cloud computers with a card: a page and the computer's agent meet here (server/screen.mjs).
const screens = createScreens({
  ask(device, command) {
    const stream = agentStreams.get(device.id);
    if (!stream) return false;
    sse(stream, 'cmd', command);
    return true;
  },
  touch: deviceId => boxes.touch(deviceId)
});
const pending = new Map();

function sse(response, event, data) {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function pushTo(userIds, event, data) {
  for (const id of new Set(userIds)) for (const stream of browserStreams.get(id) || []) sse(stream, event, data);
}

// Live updates (server/live.mjs): the people an action concerns get what it changed, as their page shows it.
const liveSync = createLive({
  streams: () => browserStreams,
  send: (stream, data) => sse(stream, 'sync', data),
  projectFor: (id, userId) => {
    const project = D.projects.find(item => item.id === id);
    return project && visibleTo(project, userId) ? projectView(project, userId) : null;
  },
  userFor: id => publicUser(D.users[id]),
  mineFor: userId => ({
    votes: D.projects.filter(project => project.votes.includes(userId)).map(project => project.id),
    saved: D.projects.filter(project => project.saves.includes(userId)).map(project => project.id),
    watching: D.projects.filter(project => (project.watchers || []).includes(userId)).map(project => project.id),
    reposted: D.projects.filter(project => (project.reposts || []).includes(userId)).map(project => project.id),
    follows: (D.follows[userId] || []).map(id => D.users[id]?.handle).filter(Boolean)
  })
});

// A notification says what it is about: the post (a like on a comment, a reply, a review) or the person
// (a new follower), and a gift or the end of Plus changes the account.
function liveNotice(userId, data) {
  if (data.projectId) liveSync.project(data.projectId, [userId]);
  if (data.type === 'follow' || data.type === 'followers') liveSync.user(userId, { to: [userId] });
  if (['gift', 'bounty', 'tip', 'release-bonus', 'case-status', 'test-declined', 'referral', 'plus-ending', 'plus-ended'].includes(data.type)) liveSync.account(userId);
}

// After an action succeeded: who should see what it changed. The tab that acted is skipped — it has the answer.
function syncAfter(method, pathname, user, tab, result) {
  const post = /^\/api\/projects\/([^/]+)(\/.*)?$/.exec(pathname);
  if (post) {
    const project = D.projects.find(item => item.id === post[1]);
    if (!project) {
      if (method === 'DELETE' && !post[2]) liveSync.removed(post[1]);
      return;
    }
    liveSync.project(project.id, [project.ownerId, user.id], tab);
    liveSync.mine(user.id, tab);
    return;
  }
  if (pathname === '/api/projects') {
    if (result?.project?.id) liveSync.project(result.project.id, [user.id], tab);
    return;
  }
  const person = /^\/api\/users\/([^/]+)\/(follow|rate|block)$/.exec(pathname);
  if (person) {
    const target = userByHandle(person[1]);
    if (person[2] === 'block') liveSync.account(user.id, tab);
    else if (target) liveSync.user(target.id, { to: [target.id, user.id], except: tab });
    if (person[2] === 'follow') liveSync.mine(user.id, tab);
    return;
  }
  // The profile, its look, Plus and a code: everyone sees the new name, picture or badge; the person's other
  // tabs load the account again (balance, Plus, settings).
  if (/^\/api\/(me|me\/look|plus|plus\/\w+|codes\/redeem|shop\/buy)$/.test(pathname)) {
    liveSync.user(user.id, { to: [user.id], all: true, except: tab });
    liveSync.account(user.id, tab);
  }
}

function openStream(request, response) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  response.write('retry: 3000\n\n');
  const ping = setInterval(() => response.write(': ping\n\n'), 20000);
  request.on('close', () => clearInterval(ping));
}

function notifyDevice(device) {
  const audience = new Set([device.ownerId]);
  for (const workspace of Object.values(D.workspaces)) if (workspace.deviceId === device.id) workspaceAudience(workspace).forEach(id => audience.add(id));
  pushTo([...audience], 'workspaces', { deviceId: device.id, online: agentStreams.has(device.id) });
}

// A phone is its own computer only while dotop is open on it (src/phone.js); a computer needs its agent.
const offlineText = device => device?.platform === 'phone' ? `Телефон «${device.name || 'Телефон'}» не в сети — открой на нём dotop` : 'Компьютер не в сети. Запусти агент dotop.';

function callAgent(device, type, args = {}, timeout = 20000) {
  const stream = device && agentStreams.get(device.id);
  if (!stream) return Promise.reject(new HttpError(409, offlineText(device)));
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new HttpError(504, 'Компьютер не ответил вовремя')); }, timeout);
    pending.set(id, { deviceId: device.id, resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    sse(stream, 'cmd', { id, type, ...args });
  });
}

// The post's page as the AI sees it, so it rewrites the page from what is there rather than from nothing:
// blocks without the sizes of their files, cut to what fits a prompt.
function agentPage(project) {
  const blocks = (Array.isArray(project.page) ? project.page : []).slice(0, 40);
  const page = [];
  let size = 0;
  for (const block of blocks) {
    const text = JSON.stringify(block);
    if (size + text.length > 9000) break;
    size += text.length;
    page.push(block);
  }
  return page;
}

// GitHub for the task's AI: the folder's repository and Pages; for the owner's task outside «Анализ» also whether
// the owner's GitHub is connected, so the AI can ask dotop to save, push, make a repository and turn on Pages.
function githubCommand(task, workspace) {
  const repo = githubRepoOf(workspace.remote) ? workspace.remote : '';
  const actions = task.mode !== 'read' && roleFor(workspace, task.userId) === 'owner';
  if (!repo && !actions) return {};
  const author = D.users[task.userId];
  const view = githubView(author);
  return { github: { repo, pages: workspace.pages || '', ...(actions ? { actions: true, ready: Boolean(view?.repo), login: view?.login || '', remote: workspace.remote || '', identity: gitIdentity(author) } : {}) } };
}

// The owner's posts for a folder without one: the project may already be in the feed (posted with «+», not from
// the folder). Newest first, with whether another folder has the post.
function ownPostsFor(task, workspace) {
  return D.projects.filter(item => item.ownerId === task.userId).sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0)).slice(0, 12)
    .map(item => ({ id: item.id, title: item.title, summary: String(item.summary || '').slice(0, 120), ...(item.workspaceId && item.workspaceId !== workspace.id && D.workspaces[item.workspaceId] ? { otherFolder: D.workspaces[item.workspaceId].name || true } : {}) }));
}

/* «Новый чат отсюда»: a chat begun from a turn of another chat of the folder. The sessions of Claude Code, Codex
   and the others grow under one id, so none can be taken back to the middle: the new chat's AI gets that
   conversation up to the turn as text after the person's words — what people asked and what the AI answered,
   the newest kept within 12 000 characters (a command line on Windows holds 32 000). */
const FORK_LIMIT = 12000;
function forkContext(tasks, from, lang = '') {
  const say = line => (lang === 'en' ? translateFor('en', line) : line);
  const chat = tasks.filter(task => task.chatId === from.chatId);
  const turns = chat.slice(0, chat.indexOf(from) + 1).map(task => {
    const events = task.events || [];
    const answer = events.findLast(event => event.kind === 'done' && event.text)?.text || events.findLast(event => event.kind === 'text' && event.text)?.text || '';
    const files = [...new Set(events.filter(event => event.kind === 'changes').flatMap(event => (event.files || []).map(item => item.path)))];
    return [`${say('Человек')}: ${clip(task.prompt, 1500)}`, `${say('ИИ')}: ${answer ? clip(answer, 3000) : say('(без ответа)')}`, files.length ? `(${say('изменены файлы')}: ${files.slice(0, 12).join(', ')}${files.length > 12 ? '…' : ''})` : ''].filter(Boolean).join('\n');
  });
  const kept = [];
  let size = 0;
  for (const turn of [...turns].reverse()) {
    if (kept.length && size + turn.length > FORK_LIMIT) break;
    kept.unshift(turn);
    size += turn.length + 2;
  }
  const head = say('Это первое сообщение нового чата, начатого с середины другого чата этой папки. Ниже тот разговор до этого места: слова человека и твои ответы, без шагов и вывода команд. Продолжай с него; файлы папки могут отличаться от описанного — смотри их сами.');
  return `\n\n— ${say('Заметка dotop')}: ${head}${kept.length < turns.length ? `\n\n${say('…более ранние сообщения опущены')}` : ''}\n\n${kept.join('\n\n')}`;
}

// What the AI reads: the person's words and, in a chat begun from another one, that conversation — for each
// program the first time it works in the chat (it has no session there yet).
function taskPrompt(task) {
  if (task.resumeSessionId) return task.prompt;
  const context = task.forkContext || folderTasks(task.workspaceId).find(item => item.chatId === task.chatId && item.forkContext)?.forkContext || '';
  return `${task.prompt}${context}`;
}

function deliverTask(task) {
  const workspace = D.workspaces[task.workspaceId];
  const device = workspace && D.devices[workspace.deviceId];
  const stream = device && agentStreams.get(device.id);
  if (!stream) return false;
  // The post this folder belongs to: the AI needs its name and its design to write an update that fits.
  const project = D.projects.find(item => item.workspaceId === workspace.id && item.ownerId === task.userId);
  // No post yet: the owner's AI may make one from the chat (`.prostim/post.json`, POST /api/agent/post).
  const newPost = !project && task.mode !== 'read' && roleFor(workspace, task.userId) === 'owner';
  sse(stream, 'cmd', { id: randomUUID(), type: 'task', taskId: task.id, workspaceKey: workspace.key, prompt: taskPrompt(task), mode: task.mode, engine: task.engine, sessionId: task.resumeSessionId || null, ...(task.worktree ? { worktree: task.worktree } : {}), attachments: task.attachments || [], ...(task.model ? { model: task.model } : {}), ...(task.effort ? { effort: task.effort } : {}), ...(project ? { project: { id: project.id, title: project.title, summary: project.summary || '', description: String(project.description || '').slice(0, 1200), theme: cleanTheme(project.theme), updates: (project.updates || []).slice(0, 10).map(update => ({ id: update.id, kind: cleanUpdateKind(update.kind), title: update.title, version: update.version || '', at: update.createdAt })), page: agentPage(project) } } : {}), ...(newPost ? { newPost: true, myPosts: ownPostsFor(task, workspace) } : {}), ...githubCommand(task, workspace) });
  return true;
}

function updateTask(task, patch, events = []) {
  const finishing = patch.status === 'done' && task.status !== 'done';
  if (patch.status && !['waiting', 'sent', 'queued', 'running'].includes(patch.status)) {
    taskDrafts.delete(task.id);
    // A question nobody answered closes with the task: the agent waiting for it hears so.
    queueMicrotask(() => { for (const id of Object.keys(task.asks || {})) wakeAsk(id, null); });
  }
  Object.assign(task, patch);
  if (finishing && task.projectId && !task.doneNotified) {
    task.doneNotified = true;
    const answer = [...task.events, ...events].reverse().find(event => event.kind === 'done')?.text || '';
    const project = D.projects.find(item => item.id === task.projectId);
    if (task.purpose === 'demo') task.demoUrl = cleanDemoUrl(demoUrlFromText(answer));
    // GitHub Pages shows a new version a minute or more after the push.
    if (project?.demo && ['recorder', 'demo'].includes(task.purpose)) for (const wait of [90, 300, 900]) setTimeout(() => { if (!project.demoRecords) checkRecorder(project).catch(() => {}); }, wait * 1000).unref();
    if (project) {
      const demo = task.purpose === 'demo' && task.demoUrl;
      if (demo) project.demoDraft = { url: task.demoUrl, taskId: task.id, at: Date.now() };
      // «В обновления поста»: the update goes out by itself, so the author hears about that instead.
      if (task.autoPublish && !demo) publishTaskUpdate(task).catch(error => console.error('auto update:', error.message));
      else notifier.notify(task.userId, { type: demo ? 'demo-ready' : 'task-done', actorId: 'prostim', projectId: project.id, snippet: demo ? '' : task.prompt.split('\n')[0], url: demo ? `/#/project/${project.id}` : `/#/ai/w/${task.workspaceId}` });
    }
  }
  if (events.length) {
    events = events.slice(0, 200);
    for (const event of events) event.seq = task.nextSeq = (task.nextSeq || 0) + 1;
    task.events.push(...events);
    if (task.events.length > 700) task.events.splice(1, task.events.length - 700);
  }
  db.save();
  const workspace = D.workspaces[task.workspaceId];
  if (workspace) pushTo(workspaceAudience(workspace), 'task', { workspaceId: workspace.id, task: taskSummary(task), events });
}

function sanitizeEvent(event) {
  if (!event || typeof event !== 'object' || typeof event.kind !== 'string') return null;
  const result = {};
  for (const [key, value] of Object.entries(event).slice(0, 20)) {
    if (typeof value === 'string') result[key] = clip(value, key === 'text' || key === 'output' ? 12000 : 2000);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) result[key] = value;
    else if (Array.isArray(value)) result[key] = value.slice(0, 400).map(item => typeof item === 'object' && item ? Object.fromEntries(Object.entries(item).slice(0, 6).map(([name, inner]) => [name, typeof inner === 'string' ? clip(inner, 600) : inner])) : clip(item, 600));
  }
  result.t = Number(event.t) || Date.now();
  return result;
}

/* HTTP plumbing */

const routes = [];
function on(method, pattern, handler) {
  routes.push({ method, regex: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });
}

// A form the browser posts from another site (Apple's sign-in answer).
async function readForm(request, limit = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) fail(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
}

async function readJson(request, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) fail(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    fail(400, 'Неверный формат данных');
  }
}

// Text goes out compressed when the browser accepts it. The hosting plan counts every byte sent: the
// bundle shrinks to about a sixth, a feed's JSON to a fifth.
function encodingFor(request) {
  const accepted = String(request.headers['accept-encoding'] || '');
  return /\bbr\b/.test(accepted) ? 'br' : /\bgzip\b/.test(accepted) ? 'gzip' : '';
}
const compress = (bytes, encoding, quality) => (encoding === 'br'
  ? brotliCompressSync(bytes, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: quality } })
  : gzipSync(bytes, { level: Math.min(9, quality) }));

function sendJson(response, status, body, headers = {}) {
  const text = JSON.stringify(body);
  const base = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers };
  if (response.encoding && text.length > 2048) {
    const packed = compress(Buffer.from(text), response.encoding, 4);
    response.writeHead(status, { ...base, 'Content-Encoding': response.encoding, 'Content-Length': packed.length, Vary: 'Accept-Encoding' });
    return response.end(packed);
  }
  response.writeHead(status, base);
  response.end(text);
}

// Behind CloudFront the viewer's own address comes in CloudFront-Viewer-Address («ip:port»): the first
// X-Forwarded-For entry is whatever the browser sent, so it could dodge the sign-in limit or the cloud's region check.
function clientIp(request) {
  const viewer = String(request.headers['cloudfront-viewer-address'] || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return viewer || String(request.headers['x-forwarded-for'] || request.socket.remoteAddress || '').split(',')[0].trim();
}

function isSecure(request) {
  return request.headers['cloudfront-forwarded-proto'] === 'https' || request.headers['x-forwarded-proto'] === 'https' || Boolean(request.socket.encrypted);
}

function sessionCookie(request, value, maxAge) {
  return `ps_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure(request) ? '; Secure' : ''}`;
}

// The language the page runs in (X-Dotop-Lang): e-mails and push go out in it. English lines come from the
// same dictionary the page uses (src/i18n-en.js).
useDictionary(I18N_EN);
function requestLang(request) {
  const lang = String(request.headers['x-dotop-lang'] || '');
  return lang === 'en' || lang === 'ru' ? lang : '';
}

function currentUser(request) {
  const raw = parseCookies(request.headers.cookie).ps_session;
  if (!raw) return null;
  const session = D.sessions[sha256(raw)];
  if (!session || session.expiresAt < Date.now()) return null;
  return D.users[session.userId] || null;
}

function currentDevice(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.authorization || '');
  if (!match) return null;
  const hash = sha256(match[1].trim());
  return Object.values(D.devices).find(device => device.tokenHash === hash && !device.revoked) || null;
}

const needUser = user => user || fail(401, 'Нужно войти в аккаунт');
const authLimit = limiter(Number(process.env.AUTH_LIMIT) || 20, 10 * 60 * 1000); // sign-ins per address per 10 minutes
const writeLimit = limiter(240, 60 * 1000);

/* Auth and profile */

// `via` says how the person proved who they are: a fresh sign-in by a mailed code or a provider lets them
// set a new password without the old one ("forgot the password").
async function startSession(request, user, via = 'password') {
  const raw = token();
  // The account that was signed in here stays on the device, one tap away (see «Several accounts» below);
  // older sign-ins of this same person on this device end.
  const others = deviceSessions(request).filter(item => {
    if (item.session.userId !== user.id) return true;
    delete D.sessions[sha256(item.raw)];
    return false;
  });
  D.sessions[sha256(raw)] = { userId: user.id, via, createdAt: Date.now(), expiresAt: Date.now() + SESSION_DAYS * 864e5 };
  for (const [key, session] of Object.entries(D.sessions)) if (session.expiresAt < Date.now()) delete D.sessions[key];
  db.save();
  return { 'Set-Cookie': [sessionCookie(request, raw, SESSION_DAYS * 86400), savedCookie(request, others.map(item => item.raw))] };
}

/* Several accounts on one device, like Instagram and TikTok. The signed-in account is ps_session; the others
   signed in on this device wait in ps_saved — up to five session tokens, HttpOnly and sent only to /api/auth,
   so the page's scripts never see them. Signing in to another account keeps the current one there; switching
   swaps the two; signing out of one moves to the next one still signed in. */
const SAVED_ACCOUNTS = 5;
const savedCookie = (request, tokens) => `ps_saved=${tokens.slice(0, SAVED_ACCOUNTS).join('.')}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${tokens.length ? SESSION_DAYS * 86400 : 0}${isSecure(request) ? '; Secure' : ''}`;

function liveSession(raw) {
  const session = raw ? D.sessions[sha256(raw)] : null;
  return session && session.expiresAt > Date.now() && D.users[session.userId] ? session : null;
}

// Every account signed in on this device: the current one first, then the saved ones, each person once.
function deviceSessions(request) {
  const cookies = parseCookies(request.headers.cookie);
  const seen = new Set();
  const list = [];
  for (const raw of [cookies.ps_session, ...String(cookies.ps_saved || '').split('.')].filter(Boolean).slice(0, SAVED_ACCOUNTS + 1)) {
    const session = liveSession(raw);
    if (!session || seen.has(session.userId)) continue;
    seen.add(session.userId);
    list.push({ raw, session, current: raw === cookies.ps_session });
  }
  return list;
}

const accountCard = (user, current) => ({ handle: user.handle, name: user.name, initials: user.initials, color: user.color, avatar: user.avatar || '', current });

on('GET', '/api/auth/accounts', async ({ request }) => {
  const list = deviceSessions(request);
  const accounts = list.map(item => accountCard(D.users[item.session.userId], item.current));
  // Sign-ins that ended since (expired, or signed out on another device) leave the cookie.
  const saved = list.filter(item => !item.current).map(item => item.raw);
  if (saved.join('.') === String(parseCookies(request.headers.cookie).ps_saved || '')) return { accounts };
  return { body: { accounts }, headers: { 'Set-Cookie': savedCookie(request, saved) } };
});

on('POST', '/api/auth/switch', async ({ request, body }) => {
  const handle = String(body.handle || '').replace(/^@/, '').toLowerCase();
  const list = deviceSessions(request);
  const target = list.find(item => !item.current && D.users[item.session.userId]?.handle === handle);
  if (!target) fail(401, 'Войди в этот аккаунт ещё раз');
  const rest = list.filter(item => item !== target).map(item => item.raw);
  return { body: { ok: true, handle }, headers: { 'Set-Cookie': [sessionCookie(request, target.raw, SESSION_DAYS * 86400), savedCookie(request, rest)] } };
});

// «Убрать с устройства»: that account's sign-in here ends; the current one is left as it is.
on('POST', '/api/auth/forget', async ({ request, body }) => {
  const handle = String(body.handle || '').replace(/^@/, '').toLowerCase();
  const list = deviceSessions(request);
  const gone = list.find(item => !item.current && D.users[item.session.userId]?.handle === handle);
  if (gone) { delete D.sessions[sha256(gone.raw)]; db.save(); }
  return { body: { ok: true }, headers: { 'Set-Cookie': savedCookie(request, list.filter(item => !item.current && item !== gone).map(item => item.raw)) } };
});

const reservedHandles = ['me', 'admin', 'api', 'root', 'support', 'prostim', 'dotop'];

function newAccountFields(body) {
  const handle = String(body.handle || '').trim().toLowerCase().replace(/^@/, '');
  const name = cleanText(body.name, 40);
  const password = String(body.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) fail(400, 'Ник: 3–20 символов, латиница, цифры или _');
  if (reservedHandles.includes(handle) || userByHandle(handle)) fail(409, 'Этот ник уже занят');
  if (!name) fail(400, 'Укажи имя');
  if (password.length < 6 || password.length > 200) fail(400, 'Пароль: минимум 6 символов');
  return { handle, name, password };
}

function createUser({ handle, name, passwordHash = '', email = '', oauth = null }) {
  const id = randomUUID();
  const user = { id, handle, name, initials: initialsOf(name), color: colorFor(handle), bio: '', passwordHash, createdAt: Date.now(), onboarding: true };
  if (email) { user.email = email; user.emailVerified = true; }
  if (oauth) user.oauth = oauth;
  D.users[id] = user;
  D.messages.push({ id: randomUUID(), from: 'prostim', to: id, text: 'Привет! Это dotop. Покажи проект в ленте, подай игру в Steam или подключи свой компьютер в ИИ-мире — задачи для Claude Code и Codex можно ставить прямо с телефона.', createdAt: Date.now() });
  return user;
}

const normalEmail = value => String(value || '').trim().toLowerCase();
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
const userByEmail = email => (email ? Object.values(D.users).find(user => user.email === email) : null) || null;

on('POST', '/api/auth/register', async ({ request, body }) => {
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток, подожди немного');
  if (REQUIRE_EMAIL) fail(400, 'Подтверди почту: на неё придёт код');
  const fields = newAccountFields(body);
  const user = createUser({ handle: fields.handle, name: fields.name, passwordHash: await hashPassword(fields.password) });
  attachReferral(request, user);
  return { body: { ok: true }, headers: await startSession(request, user) };
});

on('POST', '/api/auth/login', async ({ request, body }) => {
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток, подожди немного');
  const login = String(body.handle || '').trim().replace(/^@/, '');
  const user = login.includes('@') ? userByEmail(normalEmail(login)) : userByHandle(login);
  if (!user?.passwordHash || !(await verifyPassword(String(body.password || ''), user.passwordHash))) fail(401, user && !user.passwordHash ? 'У этого аккаунта нет пароля: войди через почту или соцсеть' : 'Неверный ник, почта или пароль');
  return { body: { ok: true }, headers: await startSession(request, user) };
});

/* E-mail codes: confirm the address at sign-up, sign in without a password, attach an address later */

const CODE_TTL = 10 * 60 * 1000;
const CODE_RESEND = 45 * 1000;
const codeKey = email => sha256(`code:${email}`);

on('POST', '/api/auth/email/start', async ({ request, body, user }) => {
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток, подожди немного');
  if (!mailer.configured) fail(503, 'Письма пока не отправляются — зарегистрируйся по нику и паролю');
  const purpose = ['register', 'login', 'link'].includes(body.purpose) ? body.purpose : 'register';
  const email = normalEmail(body.email);
  if (!validEmail(email)) fail(400, 'Проверь адрес почты');
  const owner = userByEmail(email);
  let pending = null;
  if (purpose === 'register') {
    if (owner) fail(409, 'Эта почта уже привязана к аккаунту — войди по ней');
    const fields = newAccountFields(body);
    pending = { handle: fields.handle, name: fields.name, passwordHash: await hashPassword(fields.password) };
  } else if (purpose === 'login') {
    if (!owner) fail(404, 'Аккаунта с этой почтой нет — зарегистрируйся');
  } else {
    needUser(user);
    if (owner && owner.id !== user.id) fail(409, 'Эта почта уже привязана к другому аккаунту');
    pending = { userId: user.id };
  }
  const key = codeKey(email);
  const previous = D.emailCodes[key];
  if (previous && Date.now() - previous.sentAt < CODE_RESEND) fail(429, `Код уже отправлен. Новый можно запросить через ${Math.ceil((CODE_RESEND - (Date.now() - previous.sentAt)) / 1000)} с`);
  for (const [entryKey, entry] of Object.entries(D.emailCodes)) if (entry.expiresAt < Date.now()) delete D.emailCodes[entryKey];
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  try {
    await mailer.send({ to: email, ...codeLetter(code, purpose, requestLang(request) || user?.lang || 'ru') });
  } catch (error) {
    console.error('Письмо не отправлено:', error.message);
    fail(502, 'Не получилось отправить письмо. Попробуй ещё раз чуть позже');
  }
  D.emailCodes[key] = { email, purpose, codeHash: sha256(`${email}:${code}`), pending, tries: 0, sentAt: Date.now(), expiresAt: Date.now() + CODE_TTL };
  db.save();
  return { ok: true, email, resendIn: CODE_RESEND / 1000 };
});

on('POST', '/api/auth/email/verify', async ({ request, body, user }) => {
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток, подожди немного');
  const email = normalEmail(body.email);
  const key = codeKey(email);
  const entry = D.emailCodes[key];
  if (!entry || entry.expiresAt < Date.now()) { delete D.emailCodes[key]; fail(400, 'Код устарел — запроси новый'); }
  entry.tries += 1;
  if (entry.codeHash !== sha256(`${email}:${String(body.code || '').replace(/\D/g, '')}`)) {
    if (entry.tries >= 5) { delete D.emailCodes[key]; db.save(); fail(429, 'Слишком много неверных попыток — запроси новый код'); }
    db.save();
    fail(400, `Неверный код, осталось попыток: ${5 - entry.tries}`);
  }
  delete D.emailCodes[key];
  if (entry.purpose === 'register') {
    if (userByEmail(email)) fail(409, 'Эта почта уже привязана к аккаунту — войди по ней');
    if (userByHandle(entry.pending.handle)) fail(409, 'Этот ник уже заняли, пока ты вводил код — выбери другой');
    const created = createUser({ ...entry.pending, email });
    attachReferral(request, created);
    return { body: { ok: true, created: true }, headers: await startSession(request, created, 'code') };
  }
  if (entry.purpose === 'login') {
    const owner = userByEmail(email);
    if (!owner) fail(404, 'Аккаунта с этой почтой нет');
    return { body: { ok: true }, headers: await startSession(request, owner, 'code') };
  }
  needUser(user);
  if (entry.pending?.userId !== user.id) fail(403, 'Код выписан для другого аккаунта');
  user.email = email;
  user.emailVerified = true;
  db.save();
  return { ok: true, email };
});

/* Google, Yandex, GitHub */

function siteOrigin(request) {
  return (process.env.PUBLIC_URL || `${isSecure(request) ? 'https' : 'http'}://${request.headers.host}`).replace(/\/$/, '');
}

function redirect(response, location, cookies = []) {
  response.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
  response.end();
  return null;
}

const oauthCookie = (request, value, maxAge) => `ps_oauth=${value}; Path=/api/auth/oauth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure(request) ? '; Secure' : ''}`;
const authError = message => `/?auth_error=${encodeURIComponent(message)}#/me`;

function freeHandle(...candidates) {
  for (const candidate of candidates) {
    const base = String(candidate || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 16);
    if (base.length < 3) continue;
    if (!reservedHandles.includes(base) && !userByHandle(base)) return base;
    for (let index = 2; index < 1000; index += 1) if (!userByHandle(`${base}${index}`)) return `${base}${index}`;
  }
  return `user_${randomUUID().slice(0, 8)}`;
}

on('GET', '/api/auth/oauth/:provider/start', async ({ request, response, params }) => {
  if (!oauthProviders().includes(params.provider)) return redirect(response, authError('Этот способ входа пока не подключён'));
  const state = token(18);
  const url = authorizeUrl(params.provider, { redirectUri: `${siteOrigin(request)}/api/auth/oauth/${params.provider}/callback`, state });
  return redirect(response, url, [oauthCookie(request, `${state}.${params.provider}`, 600)]);
});

// Apple posts the answer as a form from its own site. Cookies with SameSite=Lax don't come with a cross-site
// POST, so the answer is turned into the GET callback below: that navigation carries them.
on('POST', '/api/auth/oauth/:provider/callback', async ({ response, params, body }) => {
  const back = new URLSearchParams();
  for (const key of ['code', 'state', 'error']) if (body[key]) back.set(key, String(body[key]).slice(0, 2000));
  const name = appleName(body.user);
  if (name) back.set('name', name);
  response.writeHead(303, { Location: `/api/auth/oauth/${encodeURIComponent(params.provider)}/callback?${back}`, 'Cache-Control': 'no-store' });
  response.end();
  return null;
});

on('GET', '/api/auth/oauth/:provider/callback', async ({ request, response, params, query, user }) => {
  const provider = params.provider;
  const clear = oauthCookie(request, '', 0);
  const [state, expected, purpose, back] = String(parseCookies(request.headers.cookie).ps_oauth || '').split('.');
  if (!oauthProviders().includes(provider) || !state || expected !== provider || query.get('state') !== state) return redirect(response, authError('Вход не удался: начни заново'), [clear]);
  if (purpose === 'connect' && provider === 'github') return connectGithub({ request, response, query, user, back, clear });
  if (query.get('error') || !query.get('code')) return redirect(response, authError(`Вход через ${oauthLabel(provider)} отменён`), [clear]);
  let profile;
  try {
    profile = await oauthProfile(provider, { code: query.get('code'), name: query.get('name') || '', redirectUri: `${siteOrigin(request)}/api/auth/oauth/${provider}/callback` });
  } catch (error) {
    console.error(error.message);
    return redirect(response, authError(`Вход через ${oauthLabel(provider)} не удался, попробуй ещё раз`), [clear]);
  }
  const email = profile.emailVerified && validEmail(profile.email) ? profile.email : '';
  let account = Object.values(D.users).find(item => item.oauth?.[provider] === profile.id) || userByEmail(email) || user;
  if (account) {
    account.oauth = { ...(account.oauth || {}), [provider]: profile.id };
    if (email && !account.email) { account.email = email; account.emailVerified = true; }
  } else {
    const name = cleanText(profile.name, 40) || profile.login || 'Без имени';
    const mailbox = email.endsWith('@privaterelay.appleid.com') ? '' : email.split('@')[0];
    account = createUser({ handle: freeHandle(profile.login, mailbox, name), name, email, oauth: { [provider]: profile.id } });
    attachReferral(request, account);
  }
  const session = await startSession(request, account, 'oauth');
  return redirect(response, '/#/me', [clear, ...[].concat(session['Set-Cookie'])]);
});

/* GitHub in ИИ-мир: the account's GitHub with access to repositories — the same OAuth app as the sign-in, asked
   again with the `repo` scope. The token is kept sealed. The site makes repositories and turns on Pages through
   the API; the agent pushes and pulls with the token passed in that one command (never written to disk); a cloud
   computer asks for it through a git credential helper, so git push works there in the terminal and for the AI. */
const GITHUB_REPO_SCOPE = 'read:user user:email repo';
const GIT_SYNC_AGENT = '0.18.0';
const githubApiBase = () => (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
const githubToken = person => (person?.github?.token ? cloud.unseal(person.github.token) : '');
const githubView = person => (person?.github?.login ? { login: person.github.login, repo: /(^|\s|,)repo(\s|,|$)/.test(person.github.scopes || '') } : null);
const githubRepoOf = remote => /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(remote || ''))?.slice(1) || null;
const isCloudDevice = device => Boolean(device && (device.cloud || device.platform === 'dotop-cloud' || boxes.byDevice(device.id)));
// Who commits: GitHub's private address when GitHub is connected (commits count on the profile), else dotop's.
const gitIdentity = person => ({ name: cleanText(person?.name, 60) || person?.handle || 'dotop', email: person?.github?.id && person?.github?.login ? `${person.github.id}+${person.github.login}@users.noreply.github.com` : `${person?.handle || 'user'}@users.noreply.dotop.app` });

// A repository name from the project's name: Cyrillic in Latin letters, the rest as GitHub allows.
const cyrillicLatin = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' };
const repoNameOf = name => String(name || '').replace(/[а-яёіїєґ]/gi, letter => {
  const latin = cyrillicLatin[letter.toLowerCase()] ?? '';
  return letter === letter.toLowerCase() ? latin : latin.charAt(0).toUpperCase() + latin.slice(1);
}).normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 90) || 'project';

async function githubApi(person, method, apiPath, body) {
  const secret = githubToken(person) || fail(409, 'Сначала подключи GitHub');
  const response = await fetch(`${githubApiBase()}${apiPath}`, { method, headers: { Authorization: `Bearer ${secret}`, Accept: 'application/vnd.github+json', 'User-Agent': 'dotop', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!response) fail(502, 'GitHub не ответил, попробуй ещё раз');
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { delete person.github; db.save(); fail(409, 'GitHub отозвал доступ — подключи его снова'); }
  return { status: response.status, data };
}

// A new repository on the person's GitHub for this folder (the push is the computer's).
async function createGithubRepo(person, workspace, { name, private: closed, description } = {}) {
  const view = githubView(person);
  if (!view) fail(409, 'Сначала подключи GitHub');
  if (!view.repo) fail(409, 'Подключи GitHub ещё раз и разреши доступ к репозиториям');
  if (githubRepoOf(workspace.remote)) fail(409, 'Проект уже на GitHub');
  const slug = repoNameOf(name || workspace.name);
  const made = await githubApi(person, 'POST', '/user/repos', { name: slug, private: closed === true, description: cleanText(description, 300), auto_init: false });
  if (made.status === 422) fail(409, `На GitHub уже есть ${view.login}/${slug} — выбери другое имя`);
  if (made.status >= 300 || !made.data.clone_url) fail(502, made.data.message ? `GitHub: ${made.data.message}` : 'GitHub не создал репозиторий');
  return { url: made.data.html_url, cloneUrl: made.data.clone_url, fullName: made.data.full_name, private: Boolean(made.data.private) };
}

// GitHub Pages from the branch: its root or docs/ (where a build goes). `where` empty keeps what is set already.
async function enableGithubPages(person, workspace, where = '') {
  const repo = githubRepoOf(workspace.remote) || fail(409, 'Проект ещё не на GitHub');
  const base = `/repos/${encodeURIComponent(repo[0])}/${encodeURIComponent(repo[1])}/pages`;
  const source = { branch: workspace.branch || 'main', path: where || '/' };
  let made = await githubApi(person, 'POST', base, { source });
  if (made.status === 409) {
    made = await githubApi(person, 'GET', base);
    if (where && made.status < 300 && (made.data.source?.path !== where || made.data.source?.branch !== source.branch)) {
      await githubApi(person, 'PUT', base, { source });
      made = await githubApi(person, 'GET', base);
    }
  }
  if (made.status === 422) fail(409, /plan|private/i.test(made.data.message || '') ? 'Pages у приватного репозитория — только на платном GitHub: сделай репозиторий публичным' : `GitHub: ${made.data.message || 'Pages не включились'}`);
  if (made.status === 404) fail(404, 'GitHub не нашёл репозиторий или у тебя нет прав на него');
  if (made.status >= 300) fail(502, made.data.message ? `GitHub: ${made.data.message}` : 'Pages не включились');
  workspace.pages = made.data.html_url || `https://${repo[0].toLowerCase()}.github.io/${repo[1]}/`;
  db.save();
  pushTo(workspaceAudience(workspace), 'workspaces', {});
  return workspace.pages;
}

on('GET', '/api/github/connect', async ({ request, response, user, query }) => {
  if (!user) return redirect(response, authError('Сначала войди в аккаунт'));
  if (!oauthProviders().includes('github')) return redirect(response, '/?github=off#/ai/connect/github');
  const state = token(18);
  const back = /^[\w-]{1,48}$/.test(query.get('w') || '') ? query.get('w') : '';
  const url = authorizeUrl('github', { redirectUri: `${siteOrigin(request)}/api/auth/oauth/github/callback`, state, scope: GITHUB_REPO_SCOPE });
  return redirect(response, url, [oauthCookie(request, `${state}.github.connect.${back}`, 600)]);
});

async function connectGithub({ request, response, query, user, back, clear }) {
  const where = result => `/?github=${result}#${back ? `/ai/w/${back}/changes` : '/ai/connect/github'}`;
  if (!user) return redirect(response, authError('Сначала войди в аккаунт, потом подключай GitHub'), [clear]);
  if (query.get('error') || !query.get('code')) return redirect(response, where('cancelled'), [clear]);
  let profile;
  try {
    profile = await oauthProfile('github', { code: query.get('code'), redirectUri: `${siteOrigin(request)}/api/auth/oauth/github/callback` });
  } catch (error) {
    console.error('github connect:', error.message);
    return redirect(response, where('failed'), [clear]);
  }
  if (!profile.accessToken) return redirect(response, where('failed'), [clear]);
  user.github = { id: profile.id, login: profile.login, scopes: profile.scopes, token: cloud.seal(profile.accessToken), at: Date.now() };
  // The same GitHub signs in to this account too, unless it already signs in to another one.
  if (!Object.values(D.users).some(item => item !== user && item.oauth?.github === profile.id)) user.oauth = { ...(user.oauth || {}), github: profile.id };
  db.save();
  return redirect(response, where('connected'), [clear]);
}

on('GET', '/api/github', async ({ user }) => {
  needUser(user);
  return { github: githubView(user), available: oauthProviders().includes('github') };
});

on('POST', '/api/github/disconnect', async ({ user }) => {
  needUser(user);
  delete user.github;
  db.save();
  return { github: null };
});

// The cloud computer's git credential helper: the owner's GitHub token for github.com, nothing when there is none.
on('GET', '/api/agent/github/credential', async ({ device, response }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  if (!isCloudDevice(device)) fail(403, 'Только для облачного ПК');
  const secret = githubToken(D.users[device.ownerId]);
  response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(secret ? `username=x-access-token\npassword=${secret}\n` : '');
  return null;
});

// Who commits on the cloud computer.
on('GET', '/api/agent/box/git', async ({ device }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  return gitIdentity(D.users[device.ownerId]);
});

// One git step on the computer: commit, push, pull, or the first push to a new repository. The token goes only
// for a GitHub remote, only in this command.
async function gitSync(workspace, device, person, action, extra = {}) {
  if (MODES.indexOf(device?.allow || 'edit') < 1) fail(403, 'Компьютер открыт только для чтения');
  if (!versionAtLeast(device?.version, GIT_SYNC_AGENT)) fail(409, `Нужен агент ${GIT_SYNC_AGENT} или новее: обнови агент на компьютере (облачный ПК обновится при перезапуске)`);
  const secret = githubRepoOf(extra.url || workspace.remote) ? githubToken(person) : '';
  const result = await callAgent(device, 'git-sync', { workspaceKey: workspace.key, action, identity: gitIdentity(person), ...(secret ? { token: secret } : {}), ...extra }, 180000);
  // The folder's git as it is now: the list of projects shows the branch, the link and what is not committed.
  if (result && typeof result === 'object') {
    if (typeof result.remote === 'string') workspace.remote = result.remote;
    if (typeof result.branch === 'string' && result.branch) workspace.branch = result.branch;
    if (Number.isFinite(result.dirty)) workspace.dirty = result.dirty;
    workspace.isGit = true;
    db.save();
    pushTo(workspaceAudience(workspace), 'workspaces', {});
  }
  return result;
}

on('POST', '/api/workspaces/:id/git/:action', async ({ user, params, body }) => {
  needUser(user);
  if (!['commit', 'push', 'pull'].includes(params.action)) fail(404, 'Нет такого действия');
  const { workspace, device } = requireWorkspace(params.id, user, 'run');
  return { git: await gitSync(workspace, device, user, params.action, { message: cleanText(body.message, 200) }) };
});

// A new repository on the person's GitHub, and the project's first push there.
on('POST', '/api/workspaces/:id/github/create', async ({ user, params, body }) => {
  needUser(user);
  const { workspace, device } = requireWorkspace(params.id, user, 'owner');
  if (!githubView(user)) fail(409, 'Сначала подключи GitHub');
  if (githubRepoOf(workspace.remote)) fail(409, 'Проект уже на GitHub');
  if (!versionAtLeast(device?.version, GIT_SYNC_AGENT)) fail(409, `Нужен агент ${GIT_SYNC_AGENT} или новее: обнови агент на компьютере (облачный ПК обновится при перезапуске)`);
  const repo = await createGithubRepo(user, workspace, body);
  const git = await gitSync(workspace, device, user, 'publish', { url: repo.cloneUrl, message: cleanText(body.message, 200) || 'Первая версия из dotop' });
  return { repo: { url: repo.url, fullName: repo.fullName, private: repo.private }, git };
});

// GitHub Pages: the repository's branch as a site, so a web game plays in the browser.
on('POST', '/api/workspaces/:id/github/pages', async ({ user, params, body }) => {
  needUser(user);
  const { workspace } = requireWorkspace(params.id, user, 'owner');
  return { url: await enableGithubPages(user, workspace, ['/', '/docs'].includes(body.path) ? body.path : '') };
});

/* The AI does the same from the chat: it leaves .prostim/github.json, and after the task the agent asks for these
   short steps — the token for its own push, a new repository, Pages (and the post's web demo) — while the push,
   which may be long, runs on the computer. Only a task of the folder's owner, not in «Анализ». */
function githubTask(device, body) {
  if (!device) fail(401, 'Компьютер не подключён');
  const task = D.tasks[String(body.taskId || '')];
  const workspace = task && D.workspaces[task.workspaceId];
  if (!workspace || workspace.deviceId !== device.id) fail(404, 'Задача не найдена');
  const owner = D.users[task.userId] || fail(403, 'У задачи нет автора');
  if (roleFor(workspace, owner.id) !== 'owner') fail(403, 'С GitHub из чата работает только хозяин папки');
  if (task.mode === 'read') fail(403, 'В режиме «Анализ» ИИ ничего не отправляет');
  if (Date.now() - (task.createdAt || 0) > 12 * 3600 * 1000) fail(410, 'Задача слишком старая');
  const view = githubView(owner);
  if (!view) fail(409, 'GitHub не подключён к dotop — подключи его на вкладке «Изменения» проекта');
  if (!view.repo) fail(409, 'GitHub подключён только для входа — разреши доступ к репозиториям на вкладке «Изменения» проекта');
  return { task, workspace, owner };
}

on('POST', '/api/agent/github/access', async ({ device, body }) => {
  const { workspace, owner } = githubTask(device, body);
  return { token: githubToken(owner), identity: gitIdentity(owner), login: owner.github.login, repo: githubRepoOf(workspace.remote) ? workspace.remote : '' };
});

on('POST', '/api/agent/github/repo', async ({ device, body }) => {
  const { task, workspace, owner } = githubTask(device, body);
  if (task.agentRepo) fail(429, 'Задача уже создала репозиторий');
  const repo = await createGithubRepo(owner, workspace, body);
  task.agentRepo = repo.fullName;
  // The folder is on GitHub from now on: Pages can follow right after the push.
  workspace.remote = repo.url;
  workspace.isGit = true;
  db.save();
  pushTo(workspaceAudience(workspace), 'workspaces', {});
  return { repo };
});

on('POST', '/api/agent/github/pages', async ({ device, body, request }) => {
  const { workspace, owner } = githubTask(device, body);
  const url = await enableGithubPages(owner, workspace, ['/', '/docs'].includes(body.path) ? body.path : '');
  // The address as the web demo of the folder's post.
  const project = body.demo ? D.projects.find(item => item.workspaceId === workspace.id && item.ownerId === owner.id) : null;
  if (project) applyDemo(project, cleanDemoUrl(url) || url, owner, request);
  return { url, projectId: project?.id || '' };
});

function freshSignIn(request) {
  const session = D.sessions[sha256(parseCookies(request.headers.cookie).ps_session || '')];
  return Boolean(session && ['code', 'oauth'].includes(session.via) && Date.now() - session.createdAt < 15 * 60 * 1000);
}

// Set or change the password. The old one is needed, unless the person has just come in by a mailed code or
// a provider: that is the way back for someone who forgot it.
on('POST', '/api/me/password', async ({ request, user, body }) => {
  needUser(user);
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток, подожди немного');
  const password = String(body.password || '');
  if (password.length < 6 || password.length > 200) fail(400, 'Пароль: минимум 6 символов');
  if (user.passwordHash && !freshSignIn(request) && !(await verifyPassword(String(body.current || ''), user.passwordHash))) fail(403, 'Старый пароль не подходит');
  user.passwordHash = await hashPassword(password);
  db.save();
  return { ok: true };
});

// Signing out ends this account's sign-in; another account still signed in on the device takes its place.
// `all` signs out of every account here.
on('POST', '/api/auth/logout', async ({ request, body }) => {
  const raw = parseCookies(request.headers.cookie).ps_session;
  if (raw) delete D.sessions[sha256(raw)];
  const others = deviceSessions(request).filter(item => item.raw !== raw);
  if (body?.all) for (const item of others) delete D.sessions[sha256(item.raw)];
  db.save();
  const next = body?.all ? null : others[0];
  if (!next) return { body: { ok: true }, headers: { 'Set-Cookie': [sessionCookie(request, '', 0), savedCookie(request, [])] } };
  return { body: { ok: true, switched: D.users[next.session.userId].handle }, headers: { 'Set-Cookie': [sessionCookie(request, next.raw, SESSION_DAYS * 86400), savedCookie(request, others.slice(1).map(item => item.raw))] } };
});

/* Paid reach: promoted posts shown as ads in the feed, and the Plus subscription */

function hasPlus(user) {
  return Boolean(user?.plus?.until > Date.now());
}

// Money that is real: a payment through the bank. Test payments count only where the server says so
// (CLOUD_TEST_TOPUP=1, for tests), because the cloud spends real money with the providers.
const paidForReal = payment => payment.mode === 'live' || payment.mode === 'yookassa' || payment.mode === 'balance' || process.env.CLOUD_TEST_TOPUP === '1';
const cloudTopupOpen = () => paymentsMode() === 'live' || process.env.CLOUD_TEST_TOPUP === '1';

// The cloud included in Plus costs us real money: Plus paid through the bank gets the full monthly amount;
// a trial day, a week for sparks or a payment in test mode is Plus too, with a small amount of the cloud.
function cloudPlus(user) {
  return hasPlus(user) && (Number(user.plus.paidUntil) || 0) > Date.now();
}

function promotionLive(item, now = Date.now()) {
  if (item.status !== 'active') return false;
  if (item.endsAt < now || item.shown >= item.impressions || !D.projects.some(project => project.id === item.projectId)) { item.status = 'done'; return false; }
  return true;
}

function adsFor(user) {
  if (hasPlus(user)) return [];
  const now = Date.now();
  return D.promotions.filter(item => promotionLive(item, now)).map(item => ({ id: item.id, projectId: item.projectId }));
}

function promotionView(item) {
  promotionLive(item);
  return { id: item.id, projectId: item.projectId, plan: item.plan, status: item.status, impressions: item.impressions, shown: item.shown, clicks: item.clicks, startsAt: item.startsAt || 0, endsAt: item.endsAt || 0, paymentId: item.paymentId, createdAt: item.createdAt };
}

function paymentView(payment) {
  return { id: payment.id, kind: payment.kind, amount: payment.amount, currency: payment.currency || 'RUB', status: payment.status, mode: payment.mode, method: payment.method || '', stars: payment.stars || 0, description: payment.description, confirmationUrl: payment.confirmationUrl || '' };
}

// Money arrived: the post starts showing, or Plus is extended by a month on top of what is left.
// A repeated webhook must wait for the same write. If the write failed, retry only
// the snapshot: the in-memory credit has already been applied.
const confirming = new WeakMap();
const unconfirmed = new WeakSet();
function activatePayment(payment) {
  if (confirming.has(payment)) return confirming.get(payment);
  if (payment.status === 'pending') {
    applyPayment(payment);
    unconfirmed.add(payment);
  }
  if (!unconfirmed.has(payment)) return Promise.resolve(payment);
  const pending = db.flush().then(() => {
    unconfirmed.delete(payment);
    pushTo([payment.userId], 'payment', { id: payment.id, status: payment.status });
    return payment;
  }).finally(() => confirming.delete(payment));
  confirming.set(payment, pending);
  return pending;
}

function applyPayment(payment) {
  payment.status = 'succeeded';
  payment.paidAt = Date.now();
  const now = Date.now();
  if (payment.kind === 'promotion') {
    const promotion = D.promotions.find(item => item.id === payment.ref);
    if (promotion && promotion.status === 'pending') Object.assign(promotion, { status: 'active', startsAt: now, endsAt: now + promotion.days * 864e5 });
  } else if (payment.kind === 'cloud') {
    // The ИИ-мир cloud balance: the whole sum goes on it (our margin is in the price per token).
    const user = D.users[payment.userId];
    if (user && paidForReal(payment)) user.cloudUsd = Math.round(((Number(user.cloudUsd) || 0) + payment.amount) * 1e4) / 1e4;
  } else if (payment.kind === 'sparks') {
    // Bought sparks: only for real money, like the cloud — a test payment would hand out promotion for nothing.
    const user = D.users[payment.userId];
    const pack = sparkPacks.find(item => item.sparks === Number(payment.ref));
    if (user && pack && paidForReal(payment)) {
      user.sparks = (user.sparks || 0) + pack.sparks;
      user.sparkLog = [{ amount: pack.sparks, label: 'Покупка искр', at: now }, ...(user.sparkLog || [])].slice(0, 30);
    }
  } else if (payment.kind === 'fund') {
    // The author's fund for paying people, in cents: never from a test payment, never from the cloud balance.
    const user = D.users[payment.userId];
    if (user && paidForReal(payment)) money.deposit(user, Math.round(payment.amount * 100), payment.id);
  } else if (payment.kind === 'service') {
    // A service order the publisher priced: paid, it waits for the work (a test payment is marked as one).
    const order = D.orders.find(item => item.id === payment.ref);
    if (order && order.state === 'quoted') {
      Object.assign(order, { state: 'paid', paidAt: now, test: !paidForReal(payment) });
      order.history.push({ state: 'paid', at: now, by: 'author' });
      tellPublisher(`Заказ оплачен: «${offerTitle(order.offer)}» от @${D.users[order.userId]?.handle || ''}`, order.id);
    }
  } else if (payment.kind === 'plus') {
    const user = D.users[payment.userId];
    if (user) {
      const until = Math.max(now, user.plus?.until || 0) + plusPlan.days * 864e5;
      const paidUntil = paidForReal(payment) ? until : user.plus?.paidUntil || 0;
      user.plus = { until, since: user.plus?.since || now, ...(paidUntil ? { paidUntil } : {}) };
      user.plusPaidAt ||= now;
    }
  }
  if (payment.mode === 'live') rewardInviter(payment);

}

/* Rewards: bonus codes, invitations and the admin give dollars on the balance, sparks or days of Plus */

function grantReward(user, reward, label) {
  if (!user || !reward) return;
  const now = Date.now();
  if (reward.kind === 'plus') {
    // Gifted days are Plus without the cloud of paid Plus, like a week for sparks.
    user.plus = { until: Math.max(now, user.plus?.until || 0) + reward.amount * 864e5, since: user.plus?.since || now, ...(user.plus?.paidUntil ? { paidUntil: user.plus.paidUntil } : {}) };
  } else if (reward.kind === 'sparks') {
    user.sparks = (user.sparks || 0) + reward.amount;
    user.sparkLog = [{ amount: reward.amount, label, at: now }, ...(user.sparkLog || [])].slice(0, 30);
  } else if (reward.kind === 'cloud') {
    user.cloudUsd = Math.round(((Number(user.cloudUsd) || 0) + reward.amount) * 1e4) / 1e4;
  }
  db.save();
}

// An invitation is /?ref=<handle>: the page keeps a cookie for 30 days and the account made with it remembers who
// invited. The friend gets their gift at once; the one who invited gets theirs when the friend first pays for real,
// so made-up accounts bring nothing.
function attachReferral(request, user) {
  if (!admin.featureOn('referrals')) return;
  const handle = String(parseCookies(request.headers.cookie).dotop_ref || '').replace(/^@/, '').trim();
  const inviter = handle ? userByHandle(handle) : null;
  if (!inviter || inviter.id === user.id || inviter.demo || user.referredBy) return;
  user.referredBy = inviter.id;
  user.referredAt = Date.now();
  const { friend } = admin.referral();
  if (friend) grantReward(user, friend, `Приглашение от @${inviter.handle}`);
  notifier.notify(inviter.id, { type: 'referral', actorId: user.id, url: '/#/settings' });
  db.save();
}

function rewardInviter(payment) {
  const friend = D.users[payment.userId];
  if (!friend?.referredBy || friend.referralPaidAt) return;
  friend.referralPaidAt = Date.now();
  const inviter = D.users[friend.referredBy];
  const { on, inviter: reward } = admin.referral();
  if (!inviter || !on || !reward) return;
  friend.referralReward = reward;
  grantReward(inviter, reward, `Друг @${friend.handle} оплатил`);
  notifier.notify(inviter.id, { type: 'referral', actorId: friend.id, snippet: rewardText(reward), url: '/#/settings' });
}

// Prices are in US dollars. With real providers the buyer's method picks where they pay (see payments.mjs).
async function startPayment(request, user, { kind, amount, description, title = 'dotop', ref, back = '#/me', method = '' }) {
  // The balance is the wallet on top: whatever was put on it pays for sparks, Plus, promotion and services at once.
  if (method === 'balance') {
    if (kind === 'cloud' || kind === 'fund') fail(400, 'Баланс пополняется деньгами — выбери способ оплаты');
    const have = Number(user.cloudUsd) || 0;
    if (have + 1e-9 < amount) fail(402, `На балансе $${(Math.floor(have * 100) / 100).toFixed(2)} — пополни его или выбери другой способ`);
    user.cloudUsd = Math.round((have - amount) * 1e4) / 1e4;
    const payment = { id: `pay-${randomUUID().slice(0, 13)}`, userId: user.id, kind, amount, currency: 'USD', description, title, ref, mode: 'balance', method: 'balance', status: 'pending', createdAt: Date.now() };
    D.payments[payment.id] = payment;
    return activatePayment(payment);
  }
  const mode = paymentsMode();
  if (!mode) fail(503, 'Оплата пока не подключена');
  const payment = { id: `pay-${randomUUID().slice(0, 13)}`, userId: user.id, kind, amount, currency: 'USD', description, title, ref, mode, status: 'pending', createdAt: Date.now() };
  if (mode === 'live') {
    const methods = payMethods().map(item => item.id);
    payment.method = methods.includes(method) ? method : methods.length === 1 ? methods[0] : fail(400, 'Выбери способ оплаты');
    // Below a method's own floor the service would only refuse: say so plainly instead of «didn't answer».
    if (amount < methodMin(payment.method)) fail(400, `Этим способом можно заплатить от $${methodMin(payment.method)} — выбери другой`);
    const origin = siteOrigin(request);
    try {
      Object.assign(payment, await createProviderPayment(payment.method, payment, { returnUrl: `${origin}/?payment=${payment.id}${back}`, origin }));
    } catch (error) {
      console.error(`payment ${payment.method}:`, error.message);
      // An admin sees what the service said, to fix the setup without the server log; others get the plain words.
      fail(502, admin.isAdmin(user) ? `Платёжный сервис отказал: ${error.message}` : 'Платёжный сервис не ответил, попробуй ещё раз или выбери другой способ');
    }
  }
  D.payments[payment.id] = payment;
  await db.flush();
  return payment;
}

// The provider is asked, never trusted from a notification alone; Stars come only by their webhook. One
// question per payment at a time: the page, a webhook and the sweep below may ask at once.
const asking = new Map();
function refreshPayment(payment) {
  if (unconfirmed.has(payment)) return activatePayment(payment);
  if (payment.mode !== 'live' || payment.status !== 'pending' || !payment.providerId) return Promise.resolve(payment);
  if (!asking.has(payment.id)) asking.set(payment.id, askProvider(payment).finally(() => asking.delete(payment.id)));
  return asking.get(payment.id);
}

async function askProvider(payment) {
  const remote = await providerStatus(payment).catch(error => { console.error(`payment ${payment.method} status:`, error.message); return null; });
  if (remote?.paid) await activatePayment(payment);
  else if (remote?.canceled) {
    payment.status = 'canceled';
    const promotion = payment.kind === 'promotion' ? D.promotions.find(item => item.id === payment.ref) : null;
    if (promotion?.status === 'pending') promotion.status = 'canceled';
    db.save();
  }
  return payment;
}

// Pending payments are also asked about in the background, so money is never lost when the buyer pays and
// closes the tab, or when a CryptoBot app's webhook points to another site: every sweep in the first hour,
// then every 10 minutes for a day. PayPal: an approved order is captured here. Stars and NOWPayments
// without a payment id yet have nothing to ask — their webhooks bring it.
const SWEEP_EVERY = Number(process.env.PAYMENTS_SWEEP_MS) || 2 * 60 * 1000;
let sweeping = false;
async function sweepPayments(now = Date.now()) {
  if (sweeping) return;
  sweeping = true;
  try {
    for (const payment of Object.values(D.payments)) {
      if (payment.mode !== 'live' || payment.status !== 'pending' || !payment.providerId) continue;
      if (payment.method === 'stars' || (payment.method === 'nowpayments' && !payment.providerPaymentId)) continue;
      const age = now - (payment.createdAt || 0);
      if (age > 864e5 || (age > 3600e3 && now - (payment.sweptAt || 0) < 600e3)) continue;
      payment.sweptAt = now;
      await refreshPayment(payment);
    }
  } finally { sweeping = false; }
}

on('POST', '/api/promotions', async ({ request, user, body }) => {
  needUser(user);
  const project = D.projects.find(item => item.id === body.projectId);
  if (!project) fail(404, 'Проект не найден');
  if (project.ownerId !== user.id) fail(403, 'Продвигать можно только свои проекты');
  const plan = boostPlan(body.plan);
  if (!plan) fail(400, 'Выбери пакет');
  if (D.promotions.some(item => item.projectId === project.id && promotionLive(item))) fail(409, 'Этот проект уже продвигается');
  for (const item of D.promotions) if (item.projectId === project.id && item.status === 'pending') item.status = 'canceled';
  const promotion = { id: `ad-${randomUUID().slice(0, 12)}`, projectId: project.id, ownerId: user.id, plan: plan.id, days: plan.days, impressions: plan.impressions, shown: 0, clicks: 0, status: 'pending', createdAt: Date.now() };
  if (body.pay === 'plus' || body.pay === 'sparks') {
    if (plan.id !== 'day') fail(400, 'Так можно взять только день продвижения');
    if (body.pay === 'plus') {
      if (!plusCreditLeft(user)) fail(403, hasPlus(user) ? 'Бесплатный день в этом месяце уже использован' : 'Бесплатный день — часть Плюса');
      user.plus.credit = monthKey();
    } else {
      if (wallet(user).sparks < sparkPrices.boostDay) fail(403, `Нужно ${sparkPrices.boostDay} искр`);
      spendSparks(user, sparkPrices.boostDay, 'Продвижение за искры');
    }
    const now = Date.now();
    Object.assign(promotion, { status: 'active', gift: body.pay, startsAt: now, endsAt: now + 864e5 });
    D.promotions.push(promotion);
    db.save();
    return { promotion: promotionView(promotion), payment: null };
  }
  D.promotions.push(promotion);
  const payment = await startPayment(request, user, { kind: 'promotion', amount: boostPrice(plan, hasPlus(user)), description: `Продвижение «${clip(project.title, 60)}» · ${plan.title}`, title: `Продвижение · ${plan.title}`, ref: promotion.id, method: body.method });
  promotion.paymentId = payment.id;
  db.save();
  return { promotion: promotionView(promotion), payment: paymentView(payment) };
});

const monthKey = (time = Date.now()) => new Date(time).toISOString().slice(0, 7);
const plusCreditLeft = user => hasPlus(user) && user.plus.credit !== monthKey();

on('POST', '/api/plus/sparks', async ({ user }) => {
  needUser(user);
  if (wallet(user).sparks < sparkPrices.plusWeek) fail(403, `Нужно ${sparkPrices.plusWeek} искр`);
  spendSparks(user, sparkPrices.plusWeek, 'Неделя Плюса за искры');
  const now = Date.now();
  user.plus = { until: Math.max(now, user.plus?.until || 0) + 7 * 864e5, since: user.plus?.since || now, ...(user.plus?.paidUntil ? { paidUntil: user.plus.paidUntil } : {}) };
  db.save();
  return { plusUntil: user.plus.until, ...wallet(user) };
});

// Plus ends at a known moment and never renews by itself: people hear about it before (3 days before a
// month ends, 3 hours before a trial day ends) and when it has ended. Each is sent once per end date.
const plural = (count, forms) => forms[count % 10 === 1 && count % 100 !== 11 ? 0 : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20) ? 1 : 2];
function plusLeftText(left) {
  if (left >= 864e5) { const days = Math.round(left / 864e5); return `через ${days} ${plural(days, ['день', 'дня', 'дней'])}`; }
  const hours = Math.max(1, Math.round(left / 3600e3));
  return `через ${hours} ${plural(hours, ['час', 'часа', 'часов'])}`;
}
function remindPlus(now = Date.now()) {
  let changed = false;
  for (const user of Object.values(D.users)) {
    const plus = user.plus;
    if (!plus?.until) continue;
    const left = plus.until - now;
    const lead = plus.trial ? 3 * 3600e3 : 3 * 864e5;
    if (left > 0 && left <= lead && plus.remindedFor !== plus.until) {
      plus.remindedFor = plus.until;
      notifier.notify(user.id, { type: 'plus-ending', snippet: plusLeftText(left), url: '/#/plus' });
      changed = true;
    } else if (left <= 0 && plus.endedFor !== plus.until && now - plus.until < 7 * 864e5) {
      plus.endedFor = plus.until;
      notifier.notify(user.id, { type: 'plus-ended', url: '/#/plus' });
      changed = true;
    }
  }
  if (changed) db.save();
}
setInterval(() => remindPlus(), 10 * 60 * 1000).unref();
// Tests move the clock of the round forward (PLUS_REMIND_TEST=1): POST /api/test/remind-plus { now }.
if (process.env.PLUS_REMIND_TEST === '1') on('POST', '/api/test/remind-plus', async ({ body }) => { remindPlus(Number(body.now) || Date.now()); return { ok: true }; });
setTimeout(() => remindPlus(), 5000).unref();

function plusTrialOpen(user) {
  return Boolean(user && !user.plus && !user.plusTrialAt);
}

function plusPriceFor(user) {
  return user?.plusPaidAt ? plusPlan.price : plusPlan.firstPrice;
}

on('POST', '/api/plus/trial', async ({ user }) => {
  needUser(user);
  if (!plusTrialOpen(user)) fail(409, 'Пробный день уже был — Плюс можно оформить со скидкой');
  const now = Date.now();
  user.plusTrialAt = now;
  user.plus = { until: now + plusPlan.trialHours * 3600 * 1000, since: now, trial: true };
  db.save();
  return { plusUntil: user.plus.until };
});

on('POST', '/api/plus', async ({ request, user, body }) => {
  needUser(user);
  const first = !user.plusPaidAt;
  const payment = await startPayment(request, user, { kind: 'plus', amount: plusPriceFor(user), description: `${plusPlan.title} · ${plusPlan.days} дней${first ? ' · первый месяц со скидкой' : ''}`, title: plusPlan.title, ref: plusPlan.id, method: body.method });
  return { payment: paymentView(payment) };
});

// The cloud as the usage sheet shows it, fresh: the month by model, prices and the last tasks.
on('GET', '/api/cloud', async ({ request, user }) => {
  needUser(user);
  return { cloud: { ...cloud.view(user, clientIp(request)), topup: cloudTopupOpen(), pcs: boxes.enabled ? boxes.sizes() : [] } };
});

on('POST', '/api/cloud/topup', async ({ request, user, body }) => {
  needUser(user);
  // A pack or any sum up to $500, in cents: a method that can't carry a small sum is refused in startPayment.
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!(amount >= MIN_PAYMENT_USD)) fail(400, 'Введи сумму');
  if (!(cloudPacks.includes(amount) || amount <= 500)) fail(400, 'Сумма — до $500');
  // A test payment would hand out real model calls for nothing.
  if (!cloudTopupOpen()) fail(503, 'Пополнение заработает, когда подключат настоящую оплату');
  if (cloud.blockedCountry(clientIp(request))) fail(403, 'Облако dotop недоступно в твоём регионе — пополнять баланс не нужно');
  const sum = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const payment = await startPayment(request, user, { kind: 'cloud', amount, description: `dotop: пополнение баланса на $${sum}`, title: `Баланс dotop · $${sum}`, ref: 'cloud', back: '#/ai/connect', method: body.method });
  return { payment: paymentView(payment) };
});

// Sparks for money, in packs (sparkPacks in src/ecosystem.js); real payments only, like the cloud balance.
on('POST', '/api/sparks/buy', async ({ request, user, body }) => {
  needUser(user);
  const pack = sparkPacks.find(item => item.sparks === Number(body.sparks));
  if (!pack) fail(400, 'Нет такого набора искр');
  if (!cloudTopupOpen() && body.method !== 'balance') fail(503, 'Искры можно купить, когда подключена настоящая оплата');
  const payment = await startPayment(request, user, { kind: 'sparks', amount: pack.price, description: `${pack.sparks} искр для dotop`, title: `${pack.sparks} искр`, ref: String(pack.sparks), back: '#/sparks', method: body.method });
  return { payment: paymentView(payment) };
});

on('GET', '/api/payments/:id', async ({ user, params }) => {
  needUser(user);
  const payment = D.payments[params.id];
  if (!payment || payment.userId !== user.id) fail(404, 'Платёж не найден');
  return { payment: paymentView(await refreshPayment(payment)) };
});

// Test mode only: stands in for the bank page.
on('POST', '/api/payments/:id/test', async ({ user, params }) => {
  needUser(user);
  const payment = D.payments[params.id];
  if (!payment || payment.userId !== user.id) fail(404, 'Платёж не найден');
  if (payment.mode !== 'test') fail(400, 'Это настоящий платёж — оплати его на странице банка');
  await activatePayment(payment);
  return { payment: paymentView(payment) };
});

/* Provider notifications: each is checked by its signature, then the status is asked from the provider */

async function rawBody(request, limit = 256 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) fail(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
const parseOr = text => { try { return JSON.parse(text); } catch { return null; } };

on('POST', '/api/payments/cryptobot', async ({ request }) => {
  const raw = await rawBody(request);
  if (!cryptoPayWebhookOk(process.env, raw, request.headers['crypto-pay-api-signature'])) fail(401, 'Подпись не сошлась');
  const invoiceId = String(parseOr(raw)?.payload?.invoice_id || '');
  const payment = invoiceId ? Object.values(D.payments).find(item => item.method === 'cryptobot' && item.providerId === invoiceId) : null;
  if (payment) await refreshPayment(payment);
  return { ok: true };
});

on('POST', '/api/payments/nowpayments', async ({ request }) => {
  const raw = await rawBody(request);
  const body = parseOr(raw);
  if (!body || !nowPaymentsWebhookOk(process.env, body, request.headers['x-nowpayments-sig'])) fail(401, 'Подпись не сошлась');
  const payment = D.payments[String(body.order_id || '')];
  if (payment?.method === 'nowpayments' && body.payment_id) {
    payment.providerPaymentId = String(body.payment_id);
    await refreshPayment(payment);
  }
  return { ok: true };
});

// Back from a provider's page (Creem): on to the page the payment was started from, whatever the provider
// added to the address.
on('GET', '/api/payments/back/:id', async ({ request, response, params }) => {
  const payment = D.payments[params.id];
  const origin = siteOrigin(request);
  const to = payment?.returnTo && String(payment.returnTo).startsWith(`${origin}/`) ? payment.returnTo : `${origin}/${payment ? `?payment=${encodeURIComponent(payment.id)}` : ''}`;
  return redirect(response, to);
});

// Creem: the webhook says a checkout changed; the server then asks Creem itself.
on('POST', '/api/payments/creem', async ({ request }) => {
  const raw = await rawBody(request);
  if (!creemWebhookOk(process.env, raw, request.headers['creem-signature'])) fail(401, 'Подпись не сошлась');
  const event = parseOr(raw) || {};
  const checkout = event.object?.object === 'checkout' ? event.object : event.object?.checkout || {};
  const payment = D.payments[String(checkout.request_id || checkout.metadata?.payment || '')];
  if (payment?.method === 'creem') await refreshPayment(payment);
  return { ok: true };
});

// Telegram Stars: the bot's webhook. Before the money moves Telegram asks whether the order still
// stands (answered within seconds); after it, the message with successful_payment is the payment.
on('POST', '/api/payments/telegram', async ({ request }) => {
  if (!telegramWebhookOk(process.env, request.headers['x-telegram-bot-api-secret-token'])) fail(401, 'Не тот секрет');
  const update = parseOr(await rawBody(request)) || {};
  const query = update.pre_checkout_query;
  if (query) {
    const payment = D.payments[String(query.invoice_payload || '')];
    const ok = Boolean(payment && payment.method === 'stars' && payment.status === 'pending' && query.currency === 'XTR' && Number(query.total_amount) === payment.stars);
    await answerPreCheckout(process.env, query.id, ok, 'Этот счёт уже оплачен или устарел — начни оплату заново на сайте').catch(error => console.error('stars:', error.message));
  }
  const paid = update.message?.successful_payment;
  if (paid) {
    const payment = D.payments[String(paid.invoice_payload || '')];
    if (payment?.method === 'stars' && paid.currency === 'XTR' && Number(paid.total_amount) >= payment.stars) {
      if (payment.status === 'pending') payment.chargeId = String(paid.telegram_payment_charge_id || '');
      await activatePayment(payment);
    }
  }
  return { ok: true };
});

/* «Админка» (#/admin, server/admin.mjs): payment keys and switches, features, bonus codes, invitations, admins */

const needAdmin = user => { needUser(user); if (!admin.isAdmin(user)) fail(403, 'Это страница для админов dotop'); return user; };
const adminFail = error => fail(error.status || 500, error.message);

// The admin's check list: posts with a Steam game not looked at yet (a held duplicate first), and posts that
// reports hid. Newest first, up to 60.
function adminChecks() {
  const reportsOf = id => D.reports.filter(item => item.kind === 'project' && item.targetId === id && item.status === 'open');
  return D.projects
    .filter(project => project.review?.state === 'open' || (project.flagged && project.review?.state !== 'removed'))
    .map(project => {
      const owner = D.users[project.ownerId];
      const reports = reportsOf(project.id);
      const reasons = [...new Set(reports.map(item => item.reason))];
      const review = project.review?.state === 'open' ? project.review : null;
      return {
        id: project.id, title: project.title, handle: owner?.handle || '', name: owner?.name || '', at: review?.at || project.createdAt || 0,
        reason: project.flagged ? 'reports' : review.reason, hidden: Boolean(project.flagged || review?.hidden), other: review?.other || '',
        appid: review?.appid || (project.links || []).map(steamAppId).find(Boolean) || '', makers: review?.makers || [], match: Boolean(review?.match),
        reports: reports.length, reasons
      };
    })
    .sort((left, right) => Number(right.hidden) - Number(left.hidden) || right.at - left.at)
    .slice(0, 60);
}

function adminView(request, period = '7d') {
  const now = Date.now();
  const origin = siteOrigin(request);
  const people = Object.values(D.users).filter(user => !user.demo && !user.official);
  const payments = Object.values(D.payments);
  const paid = payments.filter(payment => payment.mode === 'live' && payment.status === 'succeeded');
  const byMethod = {};
  for (const payment of paid) {
    const entry = byMethod[payment.method] ||= { count: 0, usd: 0 };
    entry.count += 1;
    entry.usd = Math.round((entry.usd + payment.amount) * 100) / 100;
  }
  const live = payMethods().map(item => item.id);
  const invited = people.filter(user => user.referredBy);
  const inviters = new Map();
  for (const user of invited) {
    const entry = inviters.get(user.referredBy) || { joined: 0, paid: 0 };
    entry.joined += 1;
    if (user.referralPaidAt) entry.paid += 1;
    inviters.set(user.referredBy, entry);
  }
  const personCard = user => (user ? { id: user.id, handle: user.handle, name: user.name } : null);
  return {
    checks: adminChecks(),
    overview: {
      users: people.length,
      newWeek: people.filter(user => now - (user.createdAt || 0) < 7 * 864e5).length,
      plus: people.filter(hasPlus).length,
      paidCount: paid.length,
      paidUsd: Math.round(paid.reduce((sum, payment) => sum + payment.amount, 0) * 100) / 100,
      pending: payments.filter(payment => payment.mode === 'live' && payment.status === 'pending').length,
      byMethod,
      recent: payments.sort((left, right) => right.createdAt - left.createdAt).slice(0, 15).map(payment => ({ id: payment.id, at: payment.createdAt, handle: D.users[payment.userId]?.handle || '', kind: payment.kind, amount: payment.amount, currency: payment.currency || 'RUB', method: payment.method || '', mode: payment.mode, status: payment.status }))
    },
    payments: {
      mode: paymentsMode(),
      testPayments: process.env.PAYMENTS_TEST !== '0',
      providers: Object.entries(PROVIDERS).map(([id, provider]) => ({
        id, label: provider.label, ready: methodReady(id), on: !admin.off.includes(id), live: live.includes(id),
        sandbox: provider.sandbox ? process.env[provider.sandbox] === '1' : null,
        keys: provider.keys.map(([name, label]) => ({ ...admin.keyView(name), label }))
      })),
      hooks: { cryptobot: `${origin}/api/payments/cryptobot`, nowpayments: `${origin}/api/payments/nowpayments`, creem: `${origin}/api/payments/creem`, stars: `${origin}/api/payments/telegram` }
    },
    // Sign-in with Google, Yandex ID and GitHub: the keys of each app and the address to register with it.
    signIn: {
      origin,
      providers: Object.entries(SIGN_IN).map(([id, provider]) => ({
        id, label: provider.label, ready: oauthProviders().includes(id), callback: `${origin}/api/auth/oauth/${id}/callback`,
        keys: provider.keys.map(([name, label]) => ({ ...admin.keyView(name), label }))
      }))
    },
    features: Object.entries(FEATURES).map(([id, feature]) => ({ id, label: feature.label, hint: feature.hint, on: admin.featureOn(id), ...(id === 'boxes' ? { ready: boxes.enabled } : {}) })),
    codes: Object.values(D.codes).sort((left, right) => right.createdAt - left.createdAt).map(admin.codeView),
    referral: {
      ...admin.referral(),
      joined: invited.length,
      paid: invited.filter(user => user.referralPaidAt).length,
      top: [...inviters].sort((left, right) => right[1].paid - left[1].paid || right[1].joined - left[1].joined).slice(0, 10).map(([id, entry]) => ({ ...personCard(D.users[id]), ...entry }))
    },
    rewards: Object.entries(REWARDS).map(([id, reward]) => ({ id, label: reward.label, step: reward.step, max: reward.max })),
    admins: [
      ...admin.envAdmins().map(handle => ({ ...(personCard(userByHandle(handle)) || { handle, name: '' }), locked: true })),
      ...admin.admins.map(id => personCard(D.users[id])).filter(Boolean).map(person => ({ ...person, locked: false }))
    ],
    log: admin.log.slice(0, 30),
    visits: visitsView(period),
    publisher: publisherDesk()
  };
}

function publisherDesk() {
  const person = id => { const user = D.users[id]; return user ? { handle: user.handle, name: user.name, plus: hasPlus(user) } : { handle: '', name: '' }; };
  return {
    applications: D.applications.slice(0, 200).map(item => ({ ...applicationView(item, true), author: person(item.userId) })),
    orders: D.orders.slice(0, 200).map(order => ({ ...orderView(order), author: person(order.userId), projectTitle: D.projects.find(item => item.id === order.projectId)?.title || '' })),
    offers: publisherOffers.map(offer => ({ ...offer, price: D.offerSettings[offer.id]?.price === undefined ? offer.price : D.offerSettings[offer.id].price, on: D.offerSettings[offer.id]?.on !== false, base: offer.price }))
  };
}

// The publisher moves an application, answers the author and may list what to change (one change per line).
on('POST', '/api/admin/applications/:id', async ({ request, user, params, body }) => {
  needAdmin(user);
  const application = D.applications.find(item => item.id === params.id) || fail(404, 'Заявка не найдена');
  application.history ||= [];
  application.requests ||= [];
  const before = applicationState(application);
  const state = applicationLabel(body.state) && body.state ? String(body.state) : before;
  if (!['sent', 'review', 'changes', 'contract', 'page', 'soon', 'released', 'declined'].includes(state)) fail(400, 'Нет такого статуса');
  const note = cleanText(body.note, 2000);
  const asks = (Array.isArray(body.requests) ? body.requests : String(body.requests || '').split('\n')).map(text => cleanText(text, 300)).filter(Boolean).slice(0, 20);
  if (state === 'changes' && !asks.length && !application.requests.some(item => !item.done)) fail(400, 'Напиши, что поправить: одна правка в строке');
  if (body.notes !== undefined) application.notes = cleanText(body.notes, 4000);
  const now = Date.now();
  for (const text of asks) application.requests.push({ id: randomUUID().slice(0, 8), text, done: false, at: now });
  if (state !== before || note || asks.length) {
    Object.assign(application, { state, status: applicationLabel(state) });
    application.history.push({ state, at: now, by: 'publisher', note, asks: asks.length || undefined });
    const project = application.projectId ? D.projects.find(item => item.id === application.projectId) : null;
    if (project && state !== before) {
      const was = project.steam?.status || 'none';
      project.steam = cleanSteam({ status: steamStatusFor(state) }, project.steam);
      steamStatusChanged(project, was, project.ownerId);
    }
    const lines = [`Заявка «${application.title}»: ${applicationLabel(state)}.`, note, asks.length ? `Что поправить:\n${asks.map(text => `— ${text}`).join('\n')}` : ''].filter(Boolean);
    tellAuthor(application.userId, lines.join('\n\n'), '/#/me/applications');
  }
  admin.record(user, `Заявка «${clip(application.title, 60)}»: ${applicationLabel(state)}`);
  db.save();
  return adminView(request);
});

// The publisher prices an order (the author then pays it), takes it into work, finishes or declines it.
on('POST', '/api/admin/orders/:id', async ({ request, user, params, body }) => {
  needAdmin(user);
  const order = D.orders.find(item => item.id === params.id) || fail(404, 'Заказ не найден');
  const state = String(body.state || order.state);
  if (!['new', 'quoted', 'paid', 'working', 'done', 'declined'].includes(state)) fail(400, 'Нет такого статуса');
  const note = cleanText(body.note, 2000);
  if (state === 'quoted') {
    const price = cleanOfferPrice(body.price);
    if (!price) fail(400, 'Назови цену в долларах');
    if (!['new', 'quoted'].includes(order.state)) fail(409, 'Заказ уже оплачен');
    order.price = price;
  }
  const now = Date.now();
  if (state !== order.state || note) {
    order.state = state;
    order.history.push({ state, at: now, by: 'publisher', note, ...(state === 'quoted' ? { price: order.price } : {}) });
    const title = offerTitle(order.offer);
    const head = state === 'quoted' ? `Заказ «${title}»: цена $${order.price}. Оплатить можно на странице Steam, в блоке «Мои заказы».` : `Заказ «${title}»: ${orderLabel(state)}.`;
    tellAuthor(order.userId, [head, note].filter(Boolean).join('\n\n'), '/#/steam');
  }
  admin.record(user, `Заказ «${offerTitle(order.offer)}»: ${orderLabel(state)}${state === 'quoted' ? ` · $${order.price}` : ''}`);
  db.save();
  return adminView(request);
});

// The catalog: a starting price (empty — on request) and whether the service is offered at all.
on('POST', '/api/admin/offers/:id', async ({ request, user, params, body }) => {
  needAdmin(user);
  const offer = publisherOffers.find(item => item.id === params.id) || fail(404, 'Такой услуги нет');
  const settings = { ...(D.offerSettings[offer.id] || {}) };
  if (body.price !== undefined) {
    const price = cleanOfferPrice(body.price);
    if (price === undefined) fail(400, 'Цена — от $1 до $100 000, или пусто: по запросу');
    settings.price = price;
  }
  if (body.on !== undefined) settings.on = Boolean(body.on);
  D.offerSettings[offer.id] = settings;
  admin.record(user, `Услуга «${offer.title}»: ${settings.on === false ? 'выключена' : settings.price === null ? 'цена по запросу' : `от $${settings.price ?? offer.price}`}`);
  db.save();
  return adminView(request);
});

// Visitors over one period for the admin page, with the accounts made in it and how many people (not admins)
// have the site open now while signed in.
function visitsView(period) {
  const signups = (from, to) => Object.values(D.users).filter(user => !user.demo && !user.official && user.createdAt >= from && user.createdAt < to).length;
  const online = [...browserStreams.keys()].filter(id => D.users[id] && !admin.isAdmin(D.users[id])).length;
  return visits.view(visitPeriod(period), { signups, online });
}

// The admin's own time zone sets where the days of the visitor counts begin.
on('GET', '/api/admin', async ({ request, user, query }) => { needAdmin(user); visits.setZone(query.get('zone')); return adminView(request, query.get('visits')); });

// Only the visitors, for another period (today, yesterday, 24h, 7d, 30d, 90d).
on('GET', '/api/admin/visits', async ({ user, query }) => { needAdmin(user); visits.setZone(query.get('zone')); return { visits: visitsView(query.get('period')) }; });

// One note per page load once a person has done something on the page; the answer is the same whether it counted
// or not, so a bot learns nothing from it.
on('POST', '/api/visit', async ({ request, user, body }) => {
  visits.hit({
    ip: clientIp(request), agent: request.headers['user-agent'], languages: request.headers['accept-language'],
    site: request.headers['sec-fetch-site'], origin: request.headers.origin,
    hosts: [request.headers.host, request.headers['x-forwarded-host'], process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).host : ''].filter(Boolean),
    admin: Boolean(user && admin.isAdmin(user)), signedIn: Boolean(user),
    ...viewerPlace(request.headers, countryOf(clientIp(request)))
  }, body);
  return { ok: true };
});

// One provider: new keys (only those typed), on or off, the sandbox, or «Убрать» the keys set on this page.
on('POST', '/api/admin/payments', async ({ request, user, body }) => {
  needAdmin(user);
  const method = String(body.method || '');
  if (!PROVIDERS[method]) fail(400, 'Нет такого способа оплаты');
  try {
    if (body.clear) admin.clearKeys(method, user);
    if (body.keys && typeof body.keys === 'object') admin.setKeys(method, body.keys, user);
    if (typeof body.on === 'boolean') admin.setMethodOn(method, body.on, user);
    if (typeof body.sandbox === 'boolean') admin.setSandbox(method, body.sandbox, user);
  } catch (error) { adminFail(error); }
  resetPaymentCaches();
  const check = body.keys && methodReady(method) ? await checkProvider(method) : null;
  return { ...adminView(request), check: check ? { method, ...check } : null };
});

// Sign-in keys: new ones (only those typed) or «Убрать»; a full pair is checked with the service right away.
on('POST', '/api/admin/signin', async ({ request, user, body }) => {
  needAdmin(user);
  const id = String(body.provider || '');
  if (!SIGN_IN[id]) fail(400, 'Нет такого способа входа');
  try {
    if (body.clear) admin.clearKeys(id, user);
    if (body.keys && typeof body.keys === 'object') admin.setKeys(id, body.keys, user);
  } catch (error) { adminFail(error); }
  const check = body.keys && oauthProviders().includes(id) ? await checkClient(id, `${siteOrigin(request)}/api/auth/oauth/${id}/callback`) : null;
  return { ...adminView(request), check: check ? { method: `signin-${id}`, ...check } : null };
});

on('POST', '/api/admin/signin/check', async ({ request, user, body }) => {
  needAdmin(user);
  const id = String(body.provider || '');
  if (!SIGN_IN[id]) fail(400, 'Нет такого способа входа');
  return { check: { method: `signin-${id}`, ...await checkClient(id, `${siteOrigin(request)}/api/auth/oauth/${id}/callback`) } };
});

on('POST', '/api/admin/payments/check', async ({ user, body }) => {
  needAdmin(user);
  const method = String(body.method || '');
  if (!PROVIDERS[method]) fail(400, 'Нет такого способа оплаты');
  return { check: { method, ...await checkProvider(method) } };
});

on('POST', '/api/admin/test-payments', async ({ request, user, body }) => {
  needAdmin(user);
  admin.setTestPayments(Boolean(body.on), user);
  return adminView(request);
});

on('POST', '/api/admin/features', async ({ request, user, body }) => {
  needAdmin(user);
  const id = String(body.id || '');
  if (!FEATURES[id]) fail(400, 'Нет такой функции');
  admin.setFeature(id, Boolean(body.on), user);
  if (id === 'demoAds') { seedDemoAds(); db.save(); }
  return adminView(request);
});

on('POST', '/api/admin/codes', async ({ request, user, body }) => {
  needAdmin(user);
  try { admin.createCode(body, user); } catch (error) { adminFail(error); }
  return adminView(request);
});

on('PATCH', '/api/admin/codes/:code', async ({ request, user, params, body }) => {
  needAdmin(user);
  if (!admin.setCodeActive(params.code, Boolean(body.active), user)) fail(404, 'Нет такого кода');
  return adminView(request);
});

on('DELETE', '/api/admin/codes/:code', async ({ request, user, params }) => {
  needAdmin(user);
  admin.deleteCode(params.code, user);
  return adminView(request);
});

// The admin credits someone by handle: dollars on the balance, sparks or days of Plus; the person is told.
// The admin's word on a checked post: keep it (back in the feed, reports closed) or take it down (seen by its
// author only). The author is told when the post comes back or goes.
on('POST', '/api/admin/checks/:id', async ({ request, user, params, body }) => {
  needAdmin(user);
  const project = requireProject(params.id);
  const keep = body.decision === 'ok';
  if (!keep && body.decision !== 'remove') fail(400, 'Выбери: оставить пост или снять');
  const wasHidden = heldBack(project) || Boolean(project.flagged);
  const appid = (project.links || []).map(steamAppId).find(Boolean) || project.review?.appid || '';
  project.review = { ...(project.review || {}), appid, state: keep ? 'ok' : 'removed', hidden: false, by: user.handle, decidedAt: Date.now() };
  if (keep) project.flagged = false;
  for (const report of D.reports) if (report.kind === 'project' && report.targetId === project.id && report.status === 'open') report.status = keep ? 'dismissed' : 'upheld';
  const ownerHandle = D.users[project.ownerId]?.handle || '';
  admin.record(user, keep ? `Проверен пост «${project.title}» @${ownerHandle}` : `Снят пост «${project.title}» @${ownerHandle}`);
  db.save();
  if (!keep || wasHidden) notifier.notify(project.ownerId, { type: 'check', projectId: project.id, snippet: keep ? 'ok' : 'removed', url: `/#/project/${project.id}` });
  return adminView(request);
});

on('POST', '/api/admin/grant', async ({ request, user, body }) => {
  needAdmin(user);
  const target = userByHandle(String(body.handle || '').replace(/^@/, '').trim());
  if (!target || target.demo) fail(404, 'Нет такого человека');
  let reward = null;
  try { reward = admin.grantTo(target, body, user); } catch (error) { adminFail(error); }
  notifier.notify(target.id, { type: 'grant', snippet: rewardText(reward), url: reward.kind === 'cloud' ? '/#/ai' : reward.kind === 'sparks' ? '/#/sparks' : '/#/plus' });
  return { ...adminView(request), granted: { handle: target.handle, text: rewardText(reward) } };
});

on('POST', '/api/admin/referral', async ({ request, user, body }) => {
  needAdmin(user);
  admin.setReferral(body, user);
  return adminView(request);
});

on('POST', '/api/admin/admins', async ({ request, user, body }) => {
  needAdmin(user);
  const target = userByHandle(String(body.handle || '').replace(/^@/, '').trim());
  if (!target || target.demo) fail(404, 'Нет такого человека');
  admin.addAdmin(target, user);
  return adminView(request);
});

on('DELETE', '/api/admin/admins/:id', async ({ request, user, params }) => {
  needAdmin(user);
  if (params.id === user.id) fail(400, 'Себя убрать нельзя — попроси другого админа');
  admin.removeAdmin(params.id, user);
  return adminView(request);
});

/* Bonus codes and invitations, for everyone */

const codeLimit = limiter(10, 10 * 60 * 1000);
on('POST', '/api/codes/redeem', async ({ request, user, body }) => {
  needUser(user);
  if (!codeLimit(`${user.id}:${clientIp(request)}`)) fail(429, 'Слишком много попыток, подожди 10 минут');
  if (!cleanCode(body.code)) fail(400, 'Введи код');
  let reward;
  try { reward = admin.redeem(user, body.code); } catch (error) { adminFail(error); }
  return { reward, text: rewardText(reward), plusUntil: hasPlus(user) ? user.plus.until : 0, ...wallet(user), sparkLog: user.sparkLog || [] };
});

on('GET', '/api/referrals', async ({ request, user }) => {
  needUser(user);
  const config = admin.referral();
  const friends = Object.values(D.users).filter(item => item.referredBy === user.id);
  return {
    on: config.on, link: `${siteOrigin(request)}/?ref=${encodeURIComponent(user.handle)}`,
    joined: friends.length, paid: friends.filter(item => item.referralPaidAt).length,
    inviter: config.inviter ? rewardText(config.inviter) : '', friend: config.friend ? rewardText(config.friend) : ''
  };
});

// Impressions and taps on ads, counted once per viewer per promotion and half hour.
const adEvents = new Map();
// `/api/boosts/…`, not `/api/ads/…`: EasyList blocks `||onrender.com/api/ads/`, so with a blocker no
// impression or tap was counted. The old path stays for pages loaded before the change.
async function countAdEvent({ request, user, params }) {
  if (!['seen', 'click'].includes(params.event)) fail(404, 'Не найдено');
  const promotion = D.promotions.find(item => item.id === params.id);
  if (!promotion || !promotionLive(promotion)) return { ok: true };
  if (user?.id === promotion.ownerId) return { ok: true };
  const key = `${params.event}:${promotion.id}:${user?.id || clientIp(request)}`;
  if (Date.now() - (adEvents.get(key) || 0) < 30 * 60 * 1000) return { ok: true };
  adEvents.set(key, Date.now());
  if (adEvents.size > 50000) adEvents.clear();
  if (params.event === 'seen') promotion.shown += 1; else promotion.clicks += 1;
  promotionLive(promotion);
  db.save();
  return { ok: true };
}
on('POST', '/api/boosts/:id/:event', countAdEvent);
on('POST', '/api/ads/:id/:event', countAdEvent);

on('PATCH', '/api/me', async ({ user, body }) => {
  needUser(user);
  if (body.name !== undefined) {
    const name = cleanText(body.name, 40);
    if (!name) fail(400, 'Укажи имя');
    user.name = name;
    user.initials = initialsOf(name);
  }
  if (body.bio !== undefined) user.bio = cleanText(body.bio, 300);
  if (body.notify && typeof body.notify === 'object') user.notify = cleanNotifyPrefs(body.notify, notifyPrefs(user));
  if (body.privacy && typeof body.privacy === 'object') user.privacy = privacyOf({ privacy: { ...privacyOf(user), ...body.privacy } });
  if (body.avatar !== undefined) user.avatar = body.avatar ? ownedUpload(body.avatar, user, 'image').url : '';
  db.save();
  return { me: publicUser(user) };
});

// The profile look. Plus items need Plus, spark items need to be bought first; clearing is always allowed.
on('POST', '/api/me/look', async ({ user, body }) => {
  needUser(user);
  const plus = hasPlus(user);
  const access = { plus, owned: user.owned || [] };
  const needPlus = () => fail(402, 'Оформление профиля — в Плюсе');
  const look = { ...(user.look || {}) };
  for (const slot of ['banner', 'deco', 'name']) {
    if (body[slot] === undefined) continue;
    const item = lookItem(slot, body[slot]);
    if (!item) { look[slot] = ''; continue; }
    if (!canWear(slot, item.id, access)) {
      if (item.price) fail(403, `«${item.title}» продаётся за искры: ${item.price}`);
      needPlus();
    }
    look[slot] = item.id;
  }
  if (body.accent !== undefined) {
    const accent = cleanLookChoice(body.accent, profileAccents);
    if (accent && !plus) needPlus();
    look.accent = accent;
  }
  if (body.status !== undefined) {
    const status = cleanStatus(body.status);
    if (status && !plus) needPlus();
    look.status = status;
  }
  if (body.bannerImage !== undefined) {
    if (body.bannerImage && !plus) needPlus();
    look.bannerImage = body.bannerImage ? ownedUpload(body.bannerImage, user, 'image').url : '';
  }
  if (body.motion !== undefined) {
    if (!body.motion) look.motion = null;
    else {
      if (!plus) needPlus();
      const file = ownedUpload(body.motion, user);
      if (file.type !== 'image' && file.type !== 'video') fail(400, 'Нужна GIF-картинка или короткое видео');
      if (file.type === 'video' && (D.uploads[file.url.slice(9)]?.size || 0) > MOTION_VIDEO_LIMIT) fail(413, 'Видео для аватарки — до 12 МБ');
      look.motion = { url: file.url, type: file.type };
    }
  }
  user.look = look;
  db.save();
  return { me: publicUser(user) };
});

// The spark shop: a theme, a decoration or a name effect, bought once and kept for good.
on('POST', '/api/shop/buy', async ({ user, body }) => {
  needUser(user);
  const item = sparkItem(String(body.item || ''));
  if (!item) fail(404, 'Такого в магазине нет');
  if ((user.owned || []).includes(item.key)) fail(409, 'Это уже твоё');
  if (wallet(user).sparks < item.price) fail(403, `Нужно ${item.price} искр, у тебя ${wallet(user).sparks}`);
  spendSparks(user, item.price, `«${item.title}» за искры`);
  user.owned = [...(user.owned || []), item.key];
  db.save();
  return { me: publicUser(user), ...wallet(user), owned: user.owned, sparkLog: user.sparkLog };
});

on('GET', '/api/bootstrap', async ({ request, user, query }) => {
  const stats = userStats();
  const meId = user?.id;
  const visible = D.projects.filter(project => visibleTo(project, meId));
  const page = !user && query.get('view') === 'feed' ? guestFeedPage(visible, query.get('after') || '') : null;
  const selected = page ? page.projects : visible;
  const owners = page ? new Set(['prostim', ...selected.map(item => item.ownerId)]) : null;
  const users = owners ? [...owners].map(id => D.users[id]).filter(Boolean) : Object.values(D.users);
  return {
    ...(page ? { feedCursor: page.next } : {}),
    me: publicUser(user, stats),
    users: users.map(item => publicUser(item, stats)),
    projects: selected.map(project => projectView(project, meId)),
    topics: page ? [] : D.topics.map(topicView),
    threads: meId ? threadsFor(meId, query) : [],
    applications: meId ? D.applications.filter(item => item.userId === meId).map(item => applicationView(item)) : [],
    orders: meId ? D.orders.filter(order => order.userId === meId).map(order => orderView(order)) : [],
    follows: meId ? (D.follows[meId] || []).map(id => D.users[id]?.handle).filter(Boolean) : [],
    votes: meId ? D.projects.filter(project => project.votes.includes(meId)).map(project => project.id) : [],
    saved: meId ? D.projects.filter(project => project.saves.includes(meId)).map(project => project.id) : [],
    taste: meId ? D.tastes[meId] || null : null,
    myRatings: meId ? Object.fromEntries(D.ratings.filter(rating => rating.raterId === meId).map(rating => [D.users[rating.targetId]?.handle, { score: rating.score, text: rating.text }])) : {},
    workspaces: meId ? Object.values(D.workspaces).filter(workspace => roleFor(workspace, meId)).map(workspace => workspaceView(workspace, meId)) : [],
    account: user ? { id: user.id, email: user.email || '', providers: Object.keys(user.oauth || {}), hasPassword: Boolean(user.passwordHash), passwordReset: Boolean(user.passwordHash && freshSignIn(request)), plusUntil: hasPlus(user) ? user.plus.until : 0, notify: notifyPrefs(user), pushDevices: notifier.devices(user.id), privacy: privacyOf(user), onboarding: user.onboarding === true, ...wallet(user), sparkLog: user.sparkLog || [], owned: user.owned || [], plusCredit: plusCreditLeft(user), limits: aiLimits[hasPlus(user) ? 'plus' : 'free'], plusTrial: plusTrialOpen(user), plusPrice: plusPriceFor(user), plusTrialNow: Boolean(hasPlus(user) && user.plus?.trial), balanceUsd: Math.max(0, Math.floor((Number(user.cloudUsd) || 0) * 100) / 100), admin: admin.isAdmin(user), github: githubView(user) } : null,
    activity: meId ? { unread: notifier.unread(meId) } : { unread: 0 },
    watching: meId ? D.projects.filter(project => (project.watchers || []).includes(meId)).map(project => project.id) : [],
    reposted: meId ? D.projects.filter(project => (project.reposts || []).includes(meId)).map(project => project.id) : [],
    blocked: meId ? (D.blocks[meId] || []).map(id => D.users[id]?.handle).filter(Boolean) : [],
    feedPrefs: meId ? cleanFeedPrefs(D.feedPrefs[meId]) : null,
    aiPrefs: meId ? cleanAiPrefs(D.aiPrefs[meId]) : null,
    ads: page ? adsFor(user).filter(ad => selected.some(item => item.id === ad.projectId)) : adsFor(user),
    cloud: meId ? { ...cloud.view(user, clientIp(request)), topup: cloudTopupOpen(), pcs: boxes.enabled ? boxes.sizes() : [] } : null,
    promotions: meId ? D.promotions.filter(item => item.ownerId === meId && item.status !== 'canceled').map(promotionView) : [],
    config: { agent: AGENT_LATEST, email: mailer.configured, requireEmail: REQUIRE_EMAIL, providers: oauthProviders().map(id => ({ id, label: oauthLabel(id) })), payments: paymentsMode(), payMethods: payMethods(), offers: offersWith(D.offerSettings), sparksBuy: cloudTopupOpen(), codes: admin.featureOn('codes'), referrals: admin.featureOn('referrals'), push: vapidKeys(process.env, D.secrets).publicKey, ai: aiAvailable(process.env) }
  };
});

/* Feed */

function decodeImage(dataUrl) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) fail(400, 'Картинка должна быть JPEG, PNG или WebP');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 2.5 * 1024 * 1024) fail(413, 'Картинка больше 2,5 МБ');
  const signatures = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };
  const valid = match[1] === 'webp' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' : signatures[match[1]].every((byte, index) => bytes[index] === byte);
  if (!valid) fail(400, 'Файл не похож на картинку');
  return { bytes, extension: match[1] === 'jpeg' ? 'jpg' : match[1] };
}

function ownedUpload(url, user, kind = '') {
  const name = /^\/uploads\/([\w.-]+)$/.exec(String(url || ''))?.[1];
  const meta = name && D.uploads[name];
  if (!meta || meta.userId !== user.id) fail(400, 'Файл не найден, загрузи его ещё раз');
  if (kind && meta.type !== kind) fail(400, 'Неверный тип файла');
  return { url: `/uploads/${name}`, type: meta.type };
}

function videoLink(value) {
  const url = safeHttpUrl(cleanText(value, 300));
  if (!url) return '';
  const host = new URL(url).hostname.replace(/^www\.|^m\./, '');
  return ['youtube.com', 'youtu.be', 'vimeo.com', 'rutube.ru', 'vk.com', 'vkvideo.ru', 'store.steampowered.com', 'twitch.tv'].includes(host) ? url : '';
}

/* Storage for uploads: files on the server's disk (on AWS a 30 GB volume), or Postgres when DATABASE_URL is set
   (Render's free one had 1 GB for everything). Files nobody points to any more are swept away, and a full disk
   gets a clear answer instead of «Ошибка сервера». */

// How much room there is: STORAGE_LIMIT_MB when set; on disk, what the data takes plus the disk's free space,
// so the report follows the real volume; in Postgres, 1 GB.
async function storageLimit(used) {
  const set = Number(process.env.STORAGE_LIMIT_MB);
  if (set > 0) return set * 1024 * 1024;
  if (!process.env.DATABASE_URL) {
    const disk = await statfs(DATA_DIR).catch(() => null);
    if (disk?.bavail >= 0 && disk.bsize > 0) return used + disk.bavail * disk.bsize;
  }
  return 1024 * 1024 * 1024;
}
const UPLOAD_GRACE = 48 * 3600 * 1000;
const mb = bytes => `${Math.round(bytes / 1024 / 1024)} МБ`;

// The free database restarts now and then; for a few seconds it cannot be reached.
const databaseDown = error => ['ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', '57P01', '57P02', '57P03'].includes(error?.code) || /connection terminated|terminating connection|database system is (starting up|in recovery|shutting down)|timeout exceeded when trying to connect/i.test(error?.message || '');
const storageFull = error => ['53100', '53200', '53400', '25006', 'ENOSPC'].includes(error?.code) || /no space left|could not extend|read-only transaction|disk full|quota/i.test(error?.message || '');

// Replaced avatars, removed photos, posts that were never published: an upload that nothing in the state
// mentions any more, older than `grace`. Rows the state has lost track of go too.
async function sweepUploads({ grace = UPLOAD_GRACE } = {}) {
  const now = Date.now();
  const { uploads, ...rest } = D;
  const used = JSON.stringify(rest);
  const drop = Object.entries(uploads).filter(([name, meta]) => now - (meta.createdAt || 0) > grace && !used.includes(name)).map(([name]) => name);
  for (const row of await db.uploadRows()) if (!uploads[row.name] && now - row.at > grace && !used.includes(row.name)) drop.push(row.name);
  if (!drop.length) return 0;
  await db.deleteUploads(drop);
  for (const name of drop) delete D.uploads[name];
  db.save();
  await db.vacuum().catch(error => console.warn('vacuum failed:', error.message));
  return drop.length;
}

async function storageReport(label) {
  try {
    const report = await db.storage();
    const limit = await storageLimit(report.total);
    const share = report.total / limit;
    console[share > 0.85 ? 'warn' : 'log'](`Хранилище (${label}): ${mb(report.total)} из ${mb(limit)}, файлов ${report.files} на ${mb(report.uploads)}${share > 0.85 ? ' — почти заполнено' : ''}`);
    return report;
  } catch (error) {
    console.warn('storage report failed:', error.message);
    return null;
  }
}

// Files for AI tasks the computers have already copied into their projects, or a week old (server/files.mjs).
async function sweepTaskFiles(now = Date.now()) {
  const drop = taskFilesToDrop(D.uploads, D.tasks, now);
  if (!drop.length) return 0;
  await db.deleteUploads(drop);
  for (const name of drop) delete D.uploads[name];
  markTaskFilesRemoved(D.tasks, drop);
  db.save();
  return drop.length;
}

async function cleanStorage(label, options) {
  if (clearExpiredReports(D.testCases, Date.now())) db.save();
  try {
    const files = await sweepTaskFiles();
    if (files) console.log(`Удалено файлов задач ИИ: ${files}`);
  } catch (error) {
    console.warn('task file sweep failed:', error.message);
  }
  try {
    const removed = await replays.sweep();
    if (removed) console.log(`Удалено старых записей игр: ${removed}`);
  } catch (error) {
    console.warn('replay sweep failed:', error.message);
  }
  try {
    const removed = await sweepUploads(options);
    if (removed) console.log(`Удалено файлов без ссылок: ${removed}`);
  } catch (error) {
    console.warn('upload sweep failed:', error.message);
  }
  return storageReport(label);
}

// Saves a file. If the database is restarting, waits and tries once more; if the disk is full, frees
// what is unused first. Either way the person gets a clear answer instead of «Ошибка сервера».
async function storeUpload(name, bytes) {
  try {
    await db.putUpload(name, bytes);
    return;
  } catch (error) {
    if (databaseDown(error)) {
      console.error('upload failed, database unreachable:', error.message);
      await new Promise(resolve => setTimeout(resolve, 4000));
    } else if (storageFull(error)) {
      console.error('upload failed, storage is full:', error.message);
      await cleanStorage('после ошибки', { grace: 6 * 3600 * 1000 });
    } else throw error;
  }
  try {
    await db.putUpload(name, bytes);
  } catch (again) {
    if (databaseDown(again)) fail(503, 'Сервер с файлами перезапускается — попробуй ещё раз через минуту');
    if (storageFull(again)) fail(507, 'Место для файлов на сервере закончилось. Мы уже чистим старые файлы — попробуй позже, а видео пока можно дать ссылкой на YouTube или VK');
    throw again;
  }
}

const RANGE_SLICE = 4 * 1024 * 1024;
// One request carries a picture, a voice comment or a short video; a bigger video goes up in parts (below).
const uploadLimits = { image: 4 * 1024 * 1024, gif: 8 * 1024 * 1024, video: 40 * 1024 * 1024, audio: 3 * 1024 * 1024 };
const uploadLimit = limiter(60, 60 * 60 * 1000);

function sniffMedia(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ['image', 'jpg'];
  if (bytes.subarray(0, 4).toString('hex') === '89504e47') return ['image', 'png'];
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return ['image', 'webp'];
  if (['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString())) return ['image', 'gif'];
  if (bytes.subarray(0, 4).toString('hex') === '1a45dfa3') return ['video', 'webm'];
  if (bytes.subarray(4, 8).toString() === 'ftyp') return ['video', /qt {2}/.test(bytes.subarray(8, 12).toString()) ? 'mov' : 'mp4'];
  return null;
}

// Voice comments: what MediaRecorder writes (WebM/Opus in Chrome and Firefox, MP4/AAC in Safari).
function sniffAudio(bytes) {
  if (bytes.subarray(0, 4).toString('hex') === '1a45dfa3') return ['audio', 'weba'];
  if (bytes.subarray(4, 8).toString() === 'ftyp') return ['audio', 'm4a'];
  if (bytes.subarray(0, 4).toString() === 'OggS') return ['audio', 'ogg'];
  if (bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return ['audio', 'mp3'];
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE') return ['audio', 'wav'];
  return null;
}

// Raw upload: the body is the file itself. Only image/* and video/* content types are accepted,
// which a cross-site form cannot send without a CORS preflight.
on('POST', '/api/uploads', async ({ user, request }) => {
  needUser(user);
  const declared = String(request.headers['content-type'] || '');
  const kind = declared.startsWith('video/') ? 'video' : declared.startsWith('image/') ? 'image' : declared.startsWith('audio/') ? 'audio' : fail(415, 'Можно загружать только картинки, видео и голосовые');
  if (!uploadLimit(user.id)) fail(429, 'Слишком много загрузок, подожди немного');
  const limit = declared.startsWith('image/gif') ? uploadLimits.gif : uploadLimits[kind];
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) fail(413, kind === 'video' ? 'Видео больше 40 МБ — обнови страницу: большие видео загружаются частями' : kind === 'audio' ? 'Голосовое длиннее двух минут' : limit === uploadLimits.gif ? 'GIF больше 8 МБ' : 'Картинка больше 4 МБ');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const sniffed = kind === 'audio' ? sniffAudio(bytes) : sniffMedia(bytes);
  if (!sniffed || sniffed[0] !== kind) fail(400, kind === 'video' ? 'Нужен MP4, MOV или WebM' : kind === 'audio' ? 'Голосовое не распознано' : 'Нужна картинка JPEG, PNG, WebP или GIF');
  if (sniffed[1] === 'gif' ? size > uploadLimits.gif : size > uploadLimits[kind]) fail(413, 'Файл слишком большой');
  // A video sent whole (a page opened before the server learned to compress videos) is kept only when it is
  // already within Full HD and plays everywhere; anything else needs the parts upload, which the server processes.
  if (kind === 'video' && (await videoWork(await probeVideoBytes(bytes), allowedVideoQuality('', hasPlus(user)))).action !== 'keep') fail(409, 'Обнови страницу: видео теперь проверяет и сжимает сервер');
  const name = `${sniffed[0][0]}-${randomUUID().slice(0, 18)}.${sniffed[1]}`;
  await storeUpload(name, bytes);
  D.uploads[name] = { userId: user.id, type: sniffed[0], size: bytes.length, createdAt: Date.now() };
  db.save();
  return { url: `/uploads/${name}`, type: sniffed[0] };
});

// A video up to 300 MB (VIDEO_UPLOAD_LIMIT in src/compress.js) goes up in parts of up to 8 MB, the way Telegram and
// TikTok upload: POST /api/uploads/parts { type, size, quality } → { id }; PUT /api/uploads/parts/:id?offset=… with
// the bytes; GET …/:id says how much has arrived; POST …/:id/finish → { url }, or { state: 'processing' } while the
// server compresses it (then GET …/:id says how far it is and finally gives the url). A dropped connection costs one
// part, and the phone carries on from where the server stopped — after a restart too: the parts land in a file in
// DATA_DIR/incoming with its description beside it, the finished file is moved in among the uploads, never read into
// memory, and a compression cut off by a restart starts again.
const INCOMING_DIR = path.join(DATA_DIR, 'incoming');
const storageFullText = 'Место для файлов на сервере закончилось. Мы уже чистим старые файлы — попробуй позже, а видео пока можно дать ссылкой на YouTube или VK';
const UPLOAD_PART_MAX = 8 * 1024 * 1024;
const PART_UPLOAD_TTL = 6 * 3600 * 1000;
const partUploads = new Map();
const partFile = id => path.join(INCOMING_DIR, `${id}.part`);
const partInfo = id => path.join(INCOMING_DIR, `${id}.json`);
const partOutput = id => path.join(INCOMING_DIR, `${id}.out`);
const videos = createVideoWorker({ env: process.env });

async function probeVideoBytes(bytes) {
  const file = path.join(INCOMING_DIR, `whole-${randomUUID()}.out`);
  try {
    await writeFile(file, bytes);
    return await probeVideoFile(file);
  } finally {
    await unlink(file).catch(() => {});
  }
}

async function dropPartUpload(upload) {
  partUploads.delete(upload.id);
  await unlink(partFile(upload.id)).catch(() => {});
  await unlink(partOutput(upload.id)).catch(() => {});
  await unlink(partInfo(upload.id)).catch(() => {});
}

function savePartInfo(upload) {
  const { id, userId, type, size, quality, state, url, error } = upload;
  return writeFile(partInfo(id), JSON.stringify({ id, userId, type, size, quality, ...(state ? { state, url, error } : {}) }));
}

// Uploads idle for six hours are dropped (a finished one only keeps its answer), and so are files nobody describes.
async function sweepPartUploads(now = Date.now()) {
  for (const upload of [...partUploads.values()]) if (upload.state !== 'processing' && now - upload.at > PART_UPLOAD_TTL) await dropPartUpload(upload);
  for (const name of await readdir(INCOMING_DIR).catch(() => [])) {
    if (!partUploads.has(name.replace(/\.(part|json|out)$/, ''))) await unlink(path.join(INCOMING_DIR, name)).catch(() => {});
  }
}

async function loadPartUploads() {
  await mkdir(INCOMING_DIR, { recursive: true });
  for (const name of await readdir(INCOMING_DIR).catch(() => [])) {
    if (!name.endsWith('.json')) continue;
    try {
      const saved = JSON.parse(await readFile(path.join(INCOMING_DIR, name), 'utf8'));
      const upload = { id: saved.id, userId: saved.userId, type: saved.type, size: saved.size, quality: saved.quality, received: saved.size, at: Date.now() };
      if (saved.state === 'done' || saved.state === 'failed') Object.assign(upload, { state: saved.state, url: saved.url, error: saved.error });
      else upload.received = Math.min((await stat(partFile(saved.id))).size, saved.size);
      if (saved.state === 'processing') Object.assign(upload, { state: 'processing', progress: 0 });
      partUploads.set(saved.id, upload);
    } catch {}
  }
  await sweepPartUploads();
  // A compression the last restart cut off starts again.
  for (const upload of partUploads.values()) if (upload.state === 'processing') processPartUpload(upload);
}

function partUploadOf(user, id) {
  const upload = partUploads.get(String(id || ''));
  if (!upload || upload.userId !== user.id) fail(404, 'Загрузка не найдена — начни её заново');
  return upload;
}

// What the phone sees of an upload: how much has arrived and, once it is finished, the server's work on it.
function partUploadView(upload) {
  const view = { id: upload.id, received: upload.received, size: upload.size };
  if (upload.state === 'processing') return { ...view, state: 'processing', progress: Math.round((upload.progress || 0) * 100) / 100 };
  if (upload.state === 'done') return { ...view, state: 'done', url: upload.url, type: 'video' };
  if (upload.state === 'failed') return { ...view, state: 'failed', error: upload.error };
  return view;
}

// Moves a finished video in among the uploads.
async function adoptVideo(userId, file, ext, size) {
  const name = `v-${randomUUID().slice(0, 18)}.${ext}`;
  try {
    await db.adoptUpload(name, file);
  } catch (error) {
    if (storageFull(error)) fail(507, storageFullText);
    if (databaseDown(error)) fail(503, 'Сервер с файлами перезапускается — попробуй ещё раз через минуту');
    throw error;
  }
  D.uploads[name] = { userId, type: 'video', size, createdAt: Date.now() };
  db.save();
  return `/uploads/${name}`;
}

// The server's compression of one upload (server/video.mjs), queued behind the others: the result replaces the
// upload's file, and the phone that waits for it gets the url.
async function processPartUpload(upload) {
  const output = partOutput(upload.id);
  try {
    await unlink(output).catch(() => {});
    const source = await probeVideoFile(partFile(upload.id));
    const work = videoWork(source, upload.quality);
    if (work.action === 'keep') work.action = 'remux';
    if (work.action === 'reject') throw Object.assign(new Error(work.error), { shown: true });
    await videos.process({ input: partFile(upload.id), output, work, source, onProgress: progress => { upload.progress = progress; } });
    if (!partUploads.has(upload.id)) return;
    const { size } = await stat(output);
    if (size > VIDEO_UPLOAD_LIMIT) throw Object.assign(new Error('Сжатое видео всё равно больше 300 МБ — обрежь его или дай ссылку на YouTube'), { shown: true });
    const url = await adoptVideo(upload.userId, output, 'mp4', size);
    await unlink(partFile(upload.id)).catch(() => {});
    Object.assign(upload, { state: 'done', url, progress: 1, at: Date.now() });
    console.log(`video ${upload.id.slice(0, 8)}: ${work.action} ${source ? `${source.width}x${source.height}` : '?'} → ${work.plan ? `${work.plan.width}x${work.plan.height}@${work.plan.fps}` : 'fit'}, ${(upload.size / 1048576).toFixed(1)} → ${(size / 1048576).toFixed(1)} MB`);
  } catch (error) {
    if (!partUploads.has(upload.id)) return;
    console.warn(`video ${upload.id.slice(0, 8)} failed:`, error.message);
    await unlink(partFile(upload.id)).catch(() => {});
    await unlink(output).catch(() => {});
    Object.assign(upload, { state: 'failed', error: error.shown ? error.message : error instanceof HttpError ? error.message : 'Сервер не смог открыть это видео — сохрани его в MP4 (H.264) и загрузи снова', at: Date.now() });
  }
  await savePartInfo(upload).catch(() => {});
}

await loadPartUploads();
setInterval(() => sweepPartUploads().catch(() => {}), 3600 * 1000).unref();


on('POST', '/api/uploads/parts', async ({ user, body }) => {
  needUser(user);
  const type = String(body.type || 'video/mp4');
  if (!type.startsWith('video/')) fail(415, 'Частями загружается только видео');
  const size = Math.floor(Number(body.size) || 0);
  if (size <= 0) fail(400, 'Пустой файл');
  if (size > VIDEO_UPLOAD_LIMIT) fail(413, `Видео больше ${VIDEO_UPLOAD_LIMIT / 1024 / 1024} МБ — выбери качество пониже, обрежь его или дай ссылку на YouTube`);
  if ([...partUploads.values()].filter(upload => upload.userId === user.id && !['done', 'failed'].includes(upload.state)).length >= 8) fail(429, 'Слишком много загрузок сразу, подожди немного');
  if (!uploadLimit(user.id)) fail(429, 'Слишком много загрузок, подожди немного');
  // Room for the parts and for a compressed copy beside them, with a margin for everything else on the disk.
  const roomy = async () => { const disk = await statfs(DATA_DIR).catch(() => null); return !disk || disk.bavail * disk.bsize > size * 2 + 512 * 1024 * 1024; };
  if (!(await roomy())) {
    await cleanStorage('перед загрузкой видео', { grace: 6 * 3600 * 1000 }).catch(() => {});
    if (!(await roomy())) fail(507, storageFullText);
  }
  // The quality the author picked (src/compress.js): 2K only with Plus, Full HD when nothing is said.
  const quality = allowedVideoQuality(String(body.quality || ''), hasPlus(user));
  const upload = { id: randomUUID(), userId: user.id, type, size, quality, received: 0, at: Date.now() };
  partUploads.set(upload.id, upload);
  try {
    await writeFile(partFile(upload.id), '');
    await savePartInfo(upload);
  } catch (error) {
    await dropPartUpload(upload);
    if (storageFull(error)) fail(507, storageFullText);
    throw error;
  }
  return { id: upload.id, received: 0, part: UPLOAD_PART_MAX };
});

on('GET', '/api/uploads/parts/:id', async ({ user, params }) => {
  needUser(user);
  const upload = partUploadOf(user, params.id);
  return partUploadView(upload);
});

// One part: its bytes are written at their place in the file once all of them have arrived, so a part cut off
// halfway leaves nothing behind, and the same part sent twice (its answer was lost) is simply written again.
on('PUT', '/api/uploads/parts/:id', async ({ user, params, query, request }) => {
  needUser(user);
  const upload = partUploadOf(user, params.id);
  if (upload.state) fail(409, 'Видео уже загружено');
  const offset = Number(query.get('offset'));
  if (!Number.isInteger(offset) || offset < 0) fail(400, 'Нужно место куска в файле');
  if (offset > upload.received) fail(409, 'Не хватает куска перед этим — загрузка продолжится с места остановки');
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > UPLOAD_PART_MAX) fail(413, 'Кусок больше 8 МБ');
    chunks.push(chunk);
  }
  if (!length) fail(400, 'Пустой кусок');
  if (offset + length > upload.size) fail(400, 'Файл больше, чем было сказано');
  if (!partUploads.has(upload.id)) fail(404, 'Загрузка не найдена — начни её заново');
  let handle;
  try {
    handle = await open(partFile(upload.id), 'r+');
    await handle.write(Buffer.concat(chunks), 0, length, offset);
  } catch (error) {
    if (storageFull(error)) {
      await cleanStorage('после ошибки', { grace: 6 * 3600 * 1000 }).catch(() => {});
      fail(507, storageFullText);
    }
    if (error.code === 'ENOENT') { partUploads.delete(upload.id); fail(404, 'Загрузка не найдена — начни её заново'); }
    throw error;
  } finally {
    await handle?.close();
  }
  upload.received = Math.max(upload.received, offset + length);
  upload.at = Date.now();
  return { received: upload.received };
});

on('POST', '/api/uploads/parts/:id/finish', async ({ user, params }) => {
  needUser(user);
  const upload = partUploadOf(user, params.id);
  // Asked twice (the first answer was lost): the same answer.
  if (upload.state) return partUploadView(upload);
  if (upload.received < upload.size) fail(409, 'Видео загрузилось не до конца — нажми «Повторить»');
  const head = Buffer.alloc(16);
  const handle = await open(partFile(upload.id), 'r+');
  try {
    await handle.truncate(upload.size);
    await handle.read(head, 0, head.length, 0);
  } finally {
    await handle.close();
  }
  const sniffed = sniffMedia(head);
  if (!sniffed || sniffed[0] !== 'video') {
    await dropPartUpload(upload);
    fail(400, 'Нужен MP4, MOV или WebM');
  }
  // Plus may have ended since the upload began.
  upload.quality = allowedVideoQuality(upload.quality, hasPlus(user));
  const work = videoWork(await probeVideoFile(partFile(upload.id)), upload.quality);
  if (work.action === 'reject') {
    await dropPartUpload(upload);
    fail(400, work.error);
  }
  const canProcess = work.action !== 'keep' && (await videos.available());
  // Without ffmpeg only a frame above the quality is refused; the rest is kept as it is, as before.
  if (work.action === 'transcode' && work.big && !canProcess) {
    await dropPartUpload(upload);
    fail(422, 'Сервер сейчас не может сжать это видео — выбери качество пониже или открой сайт в свежем Chrome или Safari');
  }
  if (!canProcess) {
    partUploads.delete(upload.id);
    try {
      const url = await adoptVideo(user.id, partFile(upload.id), sniffed[1], upload.size);
      return { url, type: 'video' };
    } catch (error) {
      await dropPartUpload(upload);
      throw error;
    } finally {
      await unlink(partInfo(upload.id)).catch(() => {});
    }
  }
  // Above the quality, not H.264, or not MP4: the server compresses or repacks it, and the phone waits for the url.
  Object.assign(upload, { state: 'processing', progress: 0, at: Date.now() });
  await savePartInfo(upload);
  processPartUpload(upload);
  return partUploadView(upload);
});

// Attachments for AI tasks: any file up to 25 MB, private to its owner and to the computer that runs the task.
const FILE_LIMIT = 25 * 1024 * 1024; // without Plus; aiLimits in src/ads.js has both
const audioExtensions = /\.(mp3|m4a|wav|ogg|oga|aac|flac|opus|webm)$/i;
const videoExtensions = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;

function fileKind(bytes, declared, filename) {
  const sniffed = sniffMedia(bytes)?.[0];
  if (sniffed === 'image' || sniffed === 'video') return sniffed;
  if (bytes.subarray(0, 6).toString() === 'GIF87a' || bytes.subarray(0, 6).toString() === 'GIF89a') return 'image';
  if (declared.startsWith('video/') || (!declared.startsWith('audio/') && videoExtensions.test(filename))) return 'video';
  if (declared.startsWith('audio/') || bytes.subarray(0, 3).toString() === 'ID3' || bytes.subarray(0, 4).toString() === 'OggS' || bytes.subarray(8, 12).toString() === 'WAVE' || audioExtensions.test(filename)) return 'audio';
  return 'file';
}

on('POST', '/api/files', async ({ user, request }) => {
  needUser(user);
  const fileLimit = aiLimits[hasPlus(user) ? 'plus' : 'free'].fileMb * 1024 * 1024;
  if (!uploadLimit(user.id)) fail(429, 'Слишком много загрузок, подожди немного');
  let filename = 'file';
  try { filename = decodeURIComponent(String(request.headers['x-file-name'] || 'file')); } catch { filename = 'file'; }
  filename = cleanText(filename.replace(/[\\/]/g, '_'), 120) || 'file';
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > fileLimit) fail(413, `Файл больше ${fileLimit / 1024 / 1024} МБ${hasPlus(user) ? '' : ' — с Плюсом можно до 100 МБ'}`);
    chunks.push(chunk);
  }
  if (!size) fail(400, 'Пустой файл');
  const bytes = Buffer.concat(chunks);
  const extension = (/\.([a-z0-9]{1,8})$/i.exec(filename)?.[1] || 'bin').toLowerCase();
  const name = `f-${randomUUID().slice(0, 18)}.${extension}`;
  const kind = fileKind(bytes, String(request.headers['content-type'] || ''), filename);
  await storeUpload(name, bytes);
  D.uploads[name] = { userId: user.id, type: 'file', kind, filename, size, createdAt: Date.now() };
  db.save();
  return { id: name, filename, size, kind };
});

// The computer picks up a task's attachments here before running it.
on('GET', '/api/agent/files/:name', async ({ device, params, response }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const meta = D.uploads[params.name];
  if (!meta || meta.type !== 'file') fail(404, 'Файл не найден');
  const allowed = Object.values(D.tasks).some(task => task.attachments?.some(item => item.id === params.name) && D.workspaces[task.workspaceId]?.deviceId === device.id);
  if (!allowed) fail(403, 'Этот файл не относится к задачам этого компьютера');
  const upload = await db.getUpload(params.name);
  if (!upload) fail(404, 'Файл не найден');
  response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': upload.bytes.length, 'Cache-Control': 'no-store' });
  response.end(upload.bytes);
  // The project now has its own copy; the server's goes a day after its tasks end (see server/files.mjs).
  meta.fetchedAt = Date.now();
  db.save();
  return null;
});

/* Pictures from a task: a screenshot or an image the AI shows to the person — the program saved it in
   .prostim/outbox of the project, or a browser tool of Claude Code took it. The computer sends it here; it is
   seen only by people who see the task, and it leaves the server after a month (server/files.mjs). */
const SHOT_LIMIT = 8 * 1024 * 1024;
const SHOTS_PER_TASK = 12;

on('POST', '/api/agent/tasks/:id/shots', async ({ device, params, request }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const task = D.tasks[params.id];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  if (Object.values(D.uploads).filter(meta => meta.type === 'shot' && meta.taskId === task.id).length >= SHOTS_PER_TASK) fail(429, `Задача уже показала ${SHOTS_PER_TASK} картинок`);
  let filename = 'screenshot.png';
  try { filename = decodeURIComponent(String(request.headers['x-file-name'] || filename)); } catch {}
  filename = cleanText(path.basename(filename.replace(/\\/g, '/')), 120) || 'screenshot.png';
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > SHOT_LIMIT) fail(413, 'Картинка больше 8 МБ');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const sniffed = sniffMedia(bytes);
  if (sniffed?.[0] !== 'image') fail(400, 'Нужна картинка PNG, JPEG, WebP или GIF');
  const name = `s-${randomUUID().slice(0, 18)}.${sniffed[1]}`;
  await storeUpload(name, bytes);
  D.uploads[name] = { userId: task.userId, type: 'shot', taskId: task.id, filename, size, createdAt: Date.now() };
  db.save();
  return { id: name };
});

/* Pictures for an update the AI writes: the agent uploads them from the project folder, and the update's
   blocks point at them like the author's own uploads. Private to the task's owner; 8 MB and 12 a task. */
on('POST', '/api/agent/tasks/:id/images', async ({ device, params, request }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const task = D.tasks[params.id];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  if (Object.values(D.uploads).filter(meta => meta.type === 'image' && meta.taskId === task.id).length >= SHOTS_PER_TASK) fail(429, `Задача уже загрузила ${SHOTS_PER_TASK} картинок`);
  let filename = 'picture.png';
  try { filename = decodeURIComponent(String(request.headers['x-file-name'] || filename)); } catch {}
  filename = cleanText(path.basename(filename.replace(/\\/g, '/')), 120) || 'picture.png';
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > SHOT_LIMIT) fail(413, 'Картинка больше 8 МБ');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const sniffed = sniffMedia(bytes);
  if (sniffed?.[0] !== 'image') fail(400, 'Нужна картинка PNG, JPEG, WebP или GIF');
  const name = `i-${randomUUID().slice(0, 18)}.${sniffed[1]}`;
  await storeUpload(name, bytes);
  D.uploads[name] = { userId: task.userId, type: 'image', taskId: task.id, filename, size, createdAt: Date.now() };
  db.save();
  return { url: `/uploads/${name}`, type: 'image' };
});

/* An update the AI wrote in ИИ-мир, from the file `.prostim/update.json` of the task's folder: the same
   blocks and cleaning as the author's form, the same notifications, and the same update when `id` is given. */
const UPDATES_PER_TASK = 3;

// The post a task's AI publishes to: the folder's own; or one of the owner's posts the AI named ("post" in its
// file — the project is already in the feed, only not linked to this folder), linked to the folder from then on.
function agentProject(task, workspace, owner, wanted) {
  const linked = D.projects.find(item => item.workspaceId === workspace.id && item.ownerId === owner.id);
  if (linked || !wanted) return { project: linked || null, linked: false };
  if (roleFor(workspace, owner.id) !== 'owner') fail(403, 'Связать папку с постом может только её хозяин');
  if (task.mode === 'read') fail(403, 'В режиме «Анализ» ИИ ничего не публикует');
  const project = D.projects.find(item => item.id === String(wanted) && item.ownerId === owner.id) || fail(404, 'Такого поста у автора нет');
  project.workspaceId = workspace.id;
  db.save();
  return { project, linked: true };
}

// Two posts of one author with the same name are one project: letters and digits compared, case aside.
const titleKey = title => String(title || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, '');

on('POST', '/api/agent/updates', async ({ device, body }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  const task = D.tasks[String(body.taskId || '')];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  const workspace = D.workspaces[task.workspaceId];
  const owner = D.users[task.userId] || fail(403, 'У задачи нет автора');
  if (task.mode === 'read') fail(403, 'В режиме «Анализ» ИИ ничего не публикует');
  const { project, linked } = agentProject(task, workspace, owner, body.post);
  if (!project) fail(409, 'Эта папка не связана с постом — обновление публиковать некуда. Сначала сделай пост или свяжи папку с постом проекта');
  const title = cleanText(body.title, 100);
  if (!title) fail(400, 'У обновления нет заголовка');
  const version = cleanText(body.version, 24);
  const text = cleanText(body.text, 2000);
  // Editing: the AI names the update it rewrites, and only an update of this post can be rewritten.
  if (body.id) {
    const update = (project.updates || []).find(item => item.id === String(body.id)) || fail(404, 'Такого обновления нет');
    if (Number(task.agentEdits || 0) >= UPDATES_PER_TASK) fail(429, `Задача уже правила обновления ${UPDATES_PER_TASK} раза`);
    task.agentEdits = Number(task.agentEdits || 0) + 1;
    update.title = title;
    update.version = version;
    if (body.kind !== undefined) update.kind = cleanUpdateKind(body.kind);
    if (body.capsule !== undefined) {
      const capsule = agentCapsule(body.capsule, owner);
      if (capsule) update.capsule = capsule;
      else if (!body.capsule) delete update.capsule;
    }
    if (body.blocks !== undefined) {
      const blocks = cleanUpdateBlocks(body.blocks, block => { try { return ownedUpload(block.url, owner, 'image'); } catch { return null; } });
      if (blocks.length) update.blocks = blocks;
      else delete update.blocks;
    }
    update.text = text || (update.blocks?.length ? updateTextFromBlocks(update.blocks) : update.text || '');
    update.editedAt = Date.now();
    db.save();
    return { projectId: project.id, linked, update: { id: update.id, title: update.title, edited: true } };
  }
  if (Number(task.agentUpdates || 0) >= UPDATES_PER_TASK) fail(429, `Задача уже опубликовала ${UPDATES_PER_TASK} обновления`);
  task.agentUpdates = Number(task.agentUpdates || 0) + 1;
  const capsule = agentCapsule(body.capsule, owner);
  const update = addProjectUpdate(project, owner, { title, version, text, kind: body.kind, capsule, blocks: body.blocks, taskId: task.id, fromAi: true });
  task.publishedUpdate ||= update.id;
  return { projectId: project.id, linked, update: { id: update.id, title: update.title, kind: update.kind } };
});

/* The post itself, rewritten from the chat: title, summary, the colours and the page in blocks. Only fields
   the AI sent change; pictures must be the author's own or already on the page. */
const POST_EDITS_PER_TASK = 2;

// The pictures of the feed card the AI took (screenshots it uploaded for the task), the first one the cover.
const agentMedia = (list, owner, current = []) => postMedia((Array.isArray(list) ? list : []).slice(0, 4).filter(item => typeof item?.url === 'string').map(item => ({ url: item.url })), owner, current);

on('POST', '/api/agent/post', async ({ device, body, request }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  const task = D.tasks[String(body.taskId || '')];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  const workspace = D.workspaces[task.workspaceId];
  const owner = D.users[task.userId] || fail(403, 'У задачи нет автора');
  let { project, linked } = agentProject(task, workspace, owner, body.post);
  // A post with this name is already the author's: it is this project — linked to the folder and edited, never
  // a second one. A post of another folder with this name is left alone.
  if (!project && body.title) {
    const same = D.projects.find(item => item.ownerId === owner.id && titleKey(item.title) && titleKey(item.title) === titleKey(cleanText(body.title, 80)));
    if (same && same.workspaceId && D.workspaces[same.workspaceId]) fail(409, `У тебя уже есть пост «${same.title}» другой папки — второй такой не создаю. Чтобы вести его отсюда, попроси ИИ публиковать в пост «${same.title}»`);
    if (same) ({ project, linked } = agentProject(task, workspace, owner, same.id));
  }
  if (!project) {
    // A new post in the feed, made by the AI from the chat and linked to this folder — one per task.
    if (roleFor(workspace, owner.id) !== 'owner') fail(403, 'Пост в ленту выставляет только хозяин папки');
    if (task.mode === 'read') fail(403, 'В режиме «Анализ» ИИ ничего не публикует');
    if (task.agentPostCreated) fail(429, 'Задача уже выставила пост');
    const title = cleanText(body.title, 80);
    const summary = cleanText(body.summary, 160) || cleanText(String(body.description || '').split('\n')[0], 160);
    if (!title || !summary) fail(400, 'Нужны название и короткое описание поста');
    let media = [];
    try { media = agentMedia(body.media, owner); } catch { fail(400, 'Картинки поста должны быть загружены этой задачей'); }
    const created = createPost(owner, { ...body, title, summary }, { media, workspaceId: workspace.id, checkMedia: block => { try { return ownedUpload(block.url, owner); } catch { return null; } } });
    task.agentPostCreated = created.id;
    checkDemo(created, request);
    return { created: true, project: { id: created.id, title: created.title } };
  }
  if (Number(task.agentPostEdits || 0) >= POST_EDITS_PER_TASK) fail(429, `Задача уже правила пост ${POST_EDITS_PER_TASK} раза`);
  task.agentPostEdits = Number(task.agentPostEdits || 0) + 1;
  if (typeof body.title === 'string') {
    const title = cleanText(body.title, 80);
    if (!title) fail(400, 'Нужно название поста');
    project.title = title;
  }
  if (typeof body.summary === 'string') {
    const summary = cleanText(body.summary, 160);
    if (!summary) fail(400, 'Нужно короткое описание');
    project.summary = summary;
  }
  if (typeof body.description === 'string') project.description = cleanText(body.description, 2400);
  if (body.theme && typeof body.theme === 'object') project.theme = themeWithImage(cleanTheme({ ...(project.theme || {}), ...body.theme }), owner, project.theme?.image);
  // New pictures for the feed card: the screenshots take the place of the old pictures, videos stay after them.
  if (Array.isArray(body.media) && body.media.length) {
    const current = projectMedia(project);
    let pictures = [];
    try { pictures = agentMedia(body.media, owner, current); } catch { fail(400, 'Картинки поста должны быть загружены этой задачей'); }
    if (pictures.length) {
      project.media = [...pictures, ...current.filter(item => item.type === 'video')].slice(0, 8);
      project.images = project.media.filter(item => item.type === 'image').map(item => item.url);
    }
  }
  if (body.page !== undefined) {
    const pageFiles = new Set((Array.isArray(project.page) ? project.page : []).map(block => block?.url).filter(Boolean));
    project.page = cleanPage(body.page, block => {
      if (pageFiles.has(block.url)) return { url: block.url, type: block.type };
      try { return ownedUpload(block.url, owner); } catch { return null; }
    });
  }
  project.updatedAt = Date.now();
  db.save();
  return { project: { id: project.id, title: project.title }, ...(linked ? { linked: true } : {}) };
});

on('GET', '/api/shots/:name', async ({ user, params, response }) => {
  needUser(user);
  const meta = D.uploads[params.name];
  const task = meta?.type === 'shot' ? D.tasks[meta.taskId] : null;
  if (!task || !roleFor(D.workspaces[task.workspaceId], user.id)) fail(404, 'Картинка не найдена');
  const upload = await db.getUpload(params.name).catch(() => null);
  if (!upload) fail(404, 'Картинка удалена');
  response.writeHead(200, { 'Content-Type': upload.type || 'image/png', 'Content-Length': upload.bytes.length, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  response.end(upload.bytes);
  return null;
});

on('POST', '/api/projects', async ({ user, request }) => {
  needUser(user);
  const body = await readJson(request, 12 * 1024 * 1024);
  const title = cleanText(body.title, 80);
  const summary = cleanText(body.summary, 160);
  if (!title || !summary) fail(400, 'Нужны название и короткое описание');
  const id = `p-${randomUUID().slice(0, 12)}`;
  const images = [];
  for (const [index, dataUrl] of (Array.isArray(body.images) ? body.images.slice(0, 4) : []).entries()) {
    const { bytes, extension } = decodeImage(dataUrl);
    const name = `${id}-${index}.${extension}`;
    await storeUpload(name, bytes);
    images.push(`/uploads/${name}`);
  }
  const media = [...images.map(url => ({ type: 'image', url })), ...postMedia(body.media, user)];
  // «Выставить в ленту» from ИИ-мир: the new post comes already linked to that folder.
  const folder = typeof body.workspaceId === 'string' ? D.workspaces[body.workspaceId] : null;
  const workspaceId = folder && roleFor(folder, user.id) === 'owner' ? folder.id : '';
  const project = createPost(user, { ...body, title, summary }, { id, media, workspaceId, checkMedia: block => ownedUpload(block.url, user) });
  checkDemo(project, request);
  return { project: projectView(project, user.id) };
});

// The page's background picture: the author's own upload, or the one the post already has; any other is dropped.
function themeWithImage(theme, user, current = '') {
  if (!theme?.image || theme.image === current) return theme;
  try { ownedUpload(theme.image, user, 'image'); return theme; } catch {
    const { image, imageMode, imageDim, ...rest } = theme;
    return rest;
  }
}

// A new post: from the author's form, or from the AI of a folder (then linked to it). Followers hear of it.
function createPost(user, body, { id = `p-${randomUUID().slice(0, 12)}`, media = [], workspaceId = '', checkMedia }) {
  const { title, summary } = body;
  const fields = cleanPostFields(body, checkMedia);
  fields.theme = themeWithImage(fields.theme, user);
  const project = {
    id, ownerId: user.id, ...(workspaceId ? { workspaceId } : {}), title, summary, description: cleanText(body.description, 2400),
    category: ['games', 'apps', 'tools'].includes(body.category) ? body.category : 'apps',
    url: fields.links[0] || safeHttpUrl(cleanText(body.url, 500)), scene: legacyScenes.includes(body.scene) ? body.scene : '',
    slides: 1, images: media.filter(item => item.type === 'image').map(item => item.url), media, video: videoLink(body.video), tags: postTags(body.tags),
    createdAt: Date.now(), seedVotes: 0, votes: [], saves: [], comments: [], updates: [], watchers: [], reposts: [], ...fields,
    ...(['coming', 'released'].includes(body.steam?.status) ? { steam: cleanSteam({ status: body.steam.status, releaseAt: Number(body.steam.releaseAt) || 0, price: body.steam.price }) } : {})
  };
  D.projects.push(project);
  claimCheck(project);
  db.save();
  syncSteam(project);
  for (const [followerId, list] of Object.entries(D.follows)) {
    if (list.includes(user.id)) notifier.notify(followerId, { type: 'post', actorId: user.id, projectId: project.id, url: `/#/project/${project.id}` });
  }
  return project;
}

const legacyScenes = ['forest', 'coast', 'board', 'analytics'];

function postTags(value) {
  const tags = (Array.isArray(value) ? value : []).map(tag => cleanText(tag, 24)).filter(Boolean).slice(0, 5);
  return tags.length ? tags : ['Новый проект'];
}

// Slides: files this user uploaded, plus (when editing) files the post already shows.
// focus: the point of the picture (percent from the left and top) that stays in view when it is cropped.
function postMedia(list, user, current = []) {
  const media = [];
  for (const item of Array.isArray(list) ? list.slice(0, 8) : []) {
    const focus = cleanFocus(item?.focus);
    const kept = current.find(existing => existing.url === item?.url);
    // A small copy of the cover for the feed's grid (see coverThumb in src/app.js).
    // It is optional: one that is not this person's picture is dropped, the post still saves.
    let thumb = '';
    if (typeof item?.thumb === 'string' && item.thumb && item.thumb !== kept?.thumb) { try { thumb = ownedUpload(item.thumb, user, 'image').url; } catch {} }
    if (kept) { const { focus: old, ...rest } = kept; media.push({ ...rest, ...(thumb ? { thumb } : {}), ...(focus ? { focus } : {}) }); continue; }
    const upload = ownedUpload(item?.url, user);
    const poster = item?.poster && upload.type === 'video' ? ownedUpload(item.poster, user, 'image').url : '';
    media.push({ type: upload.type, url: upload.url, ...(poster ? { poster } : {}), ...(thumb ? { thumb } : {}), ...(focus ? { focus } : {}) });
  }
  return media;
}

on('PATCH', '/api/projects/:id', async ({ user, params, request }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Изменить может только автор');
  const body = await readJson(request, 512 * 1024);
  const title = cleanText(body.title, 80);
  const summary = cleanText(body.summary, 160);
  if (!title || !summary) fail(400, 'Нужны название и короткое описание');
  const current = projectMedia(project);
  const previousDemo = project.demo || '';
  const media = postMedia(body.media, user, current);
  const pageFiles = new Set(Array.isArray(project.page) ? project.page.map(block => block?.url).filter(Boolean) : []);
  const fields = cleanPostFields(body, block => pageFiles.has(block.url) ? { url: block.url, type: block.type } : ownedUpload(block.url, user));
  fields.theme = themeWithImage(fields.theme, user, project.theme?.image);
  Object.assign(project, {
    title, summary, category: ['games', 'apps', 'tools'].includes(body.category) ? body.category : project.category,
    url: fields.links[0] || '', media, images: media.filter(item => item.type === 'image').map(item => item.url), video: videoLink(body.video), tags: postTags(body.tags),
    updatedAt: Date.now(), ...fields
  });
  if (fields.demo !== previousDemo) { delete project.demoBlocked; checkDemo(project, request); }
  claimCheck(project);
  db.save();
  syncSteam(project, true);
  return { project: projectView(project, user.id) };
});

// A post that links to its game on Steam follows the store: «Скоро» with the date while the page says coming
// soon, «Вышла» once it is out — so the button is «В Steam», not «В желаемое», for a game people can buy.
// Checked when the post is made or edited, and every 12 hours for all such posts (STEAM_SYNC=0 turns it off).
const STEAM_EVERY = 12 * 3600 * 1000;
async function syncSteam(project, force = false) {
  if (process.env.STEAM_SYNC === '0') return;
  const appid = (project.links || []).map(steamAppId).find(Boolean);
  // Version 2 also reads the price: posts checked before it are checked again at once.
  if (!appid || (!force && Date.now() - (project.steamCheckedAt || 0) < STEAM_EVERY && project.steamSync === 2)) return;
  project.steamCheckedAt = Date.now();
  project.steamSync = 2;
  let state = null;
  try { state = await steamState(appid, process.env); } catch {}
  if (!state) return;
  // Who made the game, for the check list: the author's name among them or not.
  if (project.review?.appid === appid && state.makers?.length) {
    project.review.makers = state.makers;
    project.review.match = makerMatch(D.users[project.ownerId], state.makers);
  }
  const current = project.steam || {};
  const releaseAt = state.releaseAt || (state.status === 'coming' ? current.releaseAt || 0 : 0);
  const samePrice = JSON.stringify(cleanSteamPrice(current.price)) === JSON.stringify(cleanSteamPrice(state.price));
  if (current.status === state.status && (current.releaseAt || 0) === releaseAt && samePrice) { db.save(); return; }
  project.steam = cleanSteam({ status: state.status, releaseAt, price: state.price }, current);
  db.save();
}
// Publish at once, check after. A post that links a game on Steam goes on the admin's check list the moment it
// is made, and stays in the feed meanwhile — like a post on any social network. Only one case is held back at
// once: another account posted the same game earlier, so this post waits for an admin, seen by its author only.
// The background Steam sync adds who made the game; reports (REPORT_HIDE) hide a post by themselves; an admin
// keeps it or takes it down, and the author gets a notification either way.
function claimCheck(project) {
  const appid = (project.links || []).map(steamAppId).find(Boolean);
  const review = project.review;
  if (!appid) {
    if (review?.state === 'open') delete project.review;
    return;
  }
  if (review && (review.appid === appid || review.state === 'removed')) return;
  const earlier = D.projects.find(other => other !== project && other.ownerId !== project.ownerId && !other.flagged && !heldBack(other)
    && (other.createdAt || 0) <= (project.createdAt || 0) && (other.links || []).map(steamAppId).includes(appid));
  const owner = D.users[earlier?.ownerId];
  project.review = { appid, state: 'open', reason: earlier ? 'duplicate' : 'steam', hidden: Boolean(earlier), other: owner?.handle || '', makers: [], match: false, at: Date.now() };
  if (earlier) notifier.notify(project.ownerId, { type: 'check', projectId: project.id, snippet: 'hold', url: `/#/project/${project.id}` });
}

async function syncAllSteam() {
  for (const project of D.projects) {
    if (!(project.links || []).some(steamAppId)) continue;
    await syncSteam(project);
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
}

// A demo is shown inside the post; if its site forbids being framed, the post opens it in a new tab.
function checkDemo(project, request) {
  if (!project.demo) return;
  const url = project.demo;
  embeddable(url, process.env, siteOrigin(request)).then(ok => {
    if (ok === false) { project.demoBlocked = true; db.save(); }
  }).catch(() => {});
  checkRecorder(project);
}

// Whether the page of the demo has the line that records bugs (src/replay.js): the author is offered to add it.
// The player says the same when the game answers it, so a page this look could not reach is found out later.
async function checkRecorder(project) {
  const url = project.demo;
  project.recorderAt = Date.now();
  const page = await safeFetch(url, { env: process.env, accept: 'text/html', maxBytes: 256 * 1024, truncate: true, timeout: 6000 }).catch(() => null);
  if (!page || project.demo !== url) return Boolean(project.demoRecords);
  setRecorder(project, hasRecorder(page.bytes));
  return Boolean(project.demoRecords);
}

function setRecorder(project, on) {
  if (Boolean(project.demoRecords) === on) return;
  if (on) project.demoRecords = true; else delete project.demoRecords;
  db.save();
  liveSync.project(project.id, [project.ownerId]);
}

function requireProject(id) {
  return D.projects.find(project => project.id === id) || fail(404, 'Проект не найден');
}

// One post as it is now: the page asks when it opens a post, so its comments and likes are fresh, and from then
// on gets the post's changes live (server/live.mjs).
on('GET', '/api/projects/:id', async ({ request, user, params, query }) => {
  const project = D.projects.find(item => item.id === params.id);
  if (!project || !visibleTo(project, user?.id)) fail(404, 'Пост удалён');
  if (user) liveSync.watch(user.id, tabId(request.headers['x-dotop-tab'] || query.get('tab')), project.id);
  return { project: projectView(project, user?.id) };
});

on('DELETE', '/api/projects/:id', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Удалить может только автор');
  // People were promised a part of this game's income: the post is where that promise is written.
  if ((project.shares || []).some(share => share.state === 'agreed')) fail(409, 'У игры есть доли. Удалить пост можно, когда все участники выйдут из них');
  closeTestCases(project);
  if (project.playtest) project.playtest.open = false;
  await syncTesterRepo(project);
  D.projects.splice(D.projects.indexOf(project), 1);
  delete D.feedStats[project.id];
  analytics.forget(project.id);
  forkIndex = null;
  await db.flush();
  return { ok: true };
});

on('POST', '/api/projects/:id/vote', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const voted = !project.votes.includes(user.id);
  project.votes = voted ? [...project.votes, user.id] : project.votes.filter(id => id !== user.id);
  if (project.ownerId !== user.id) analytics.bump(project.id, 'likes', voted ? 1 : -1);
  db.save();
  if (voted) notifier.notify(project.ownerId, { type: 'like', actorId: user.id, projectId: project.id, url: `/#/project/${project.id}` });
  return { voted };
});

on('POST', '/api/projects/:id/save', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const saved = !project.saves.includes(user.id);
  project.saves = saved ? [...project.saves, user.id] : project.saves.filter(id => id !== user.id);
  if (project.ownerId !== user.id) analytics.bump(project.id, 'saves', saved ? 1 : -1);
  db.save();
  return { saved };
});

const commentLimit = limiter(30, 60 * 1000);

// «Своя версия»: someone continues a project whose author opened the code. The version is a post of its
// own, linked to the original, and stays out of the feed until its first update, so the feed does not
// fill with copies. Its code comes to the author's computer through ИИ-мир (`/fork/code`).
const forkLimit = limiter(10, 24 * 3600 * 1000);
const CLONE_AGENT = '0.4.0';

// Dotted versions compared as numbers, so 0.10.0 is newer than 0.4.0.
function versionAtLeast(version, minimum) {
  const have = String(version || '').split('.').map(part => Number.parseInt(part, 10) || 0);
  const need = minimum.split('.').map(Number);
  for (let index = 0; index < need.length; index += 1) if ((have[index] || 0) !== need[index]) return (have[index] || 0) > need[index];
  return true;
}

on('POST', '/api/projects/:id/fork', async ({ user, params, body }) => {
  needUser(user);
  const parent = requireProject(params.id);
  if (!visibleTo(parent, user.id)) fail(404, 'Проект не найден');
  if (parent.ownerId === user.id) fail(400, 'Это твой проект — продолжай его в ИИ-мире');
  const repo = forkSource(parent) || fail(409, 'Автор не открыл код этого проекта');
  const existing = forksOf(parent.id).find(item => item.ownerId === user.id);
  if (existing) return { project: projectView(existing, user.id), existing: true };
  if (!forkLimit(user.id)) fail(429, 'Слишком много версий за день');
  const title = cleanText(body.title, 80) || `${parent.title} — версия @${user.handle}`.slice(0, 80);
  const fields = cleanPostFields({ links: [repo], pricing: 'open', stage: parent.stage, platforms: parent.platforms, madeWith: parent.madeWith, ai: parent.ai });
  const project = {
    id: `p-${randomUUID().slice(0, 12)}`, ownerId: user.id, title, summary: cleanText(body.summary, 160) || parent.summary, description: '',
    category: parent.category, url: repo, scene: '', slides: 1, images: [], media: [], video: '', tags: [...(parent.tags || [])],
    createdAt: Date.now(), seedVotes: 0, votes: [], saves: [], comments: [], updates: [], watchers: [], reposts: [], ...fields,
    forkOf: parent.id, forkRoot: parent.forkRoot || parent.id, forkPending: true
  };
  D.projects.push(project);
  forkIndex = null;
  db.save();
  notifier.notify(parent.ownerId, { type: 'fork', actorId: user.id, projectId: parent.id, url: `/#/project/${project.id}` });
  return { project: projectView(project, user.id) };
});

// The code of a version: the agent on the chosen computer clones the original repository into a new
// folder (~/prostim-projects/…), and the folder is linked to the version's post.
// A folder name from a post title: Cyrillic in Latin letters, the rest to dashes («Заметки 2» → Zametki-2).
const translit = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
function folderName(title) {
  const latin = [...String(title || '')].map(char => {
    const lower = char.toLowerCase();
    if (!(lower in translit)) return char;
    const value = translit[lower];
    return char !== lower && value ? value[0].toUpperCase() + value.slice(1) : value;
  }).join('');
  return latin.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 48) || 'project';
}

on('POST', '/api/projects/:id/fork/code', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const repo = forkSource(project) || fail(409, 'У этой версии нет ссылки на открытый репозиторий');
  const device = D.devices[String(body.deviceId || '')];
  if (!device || device.ownerId !== user.id) fail(404, 'Компьютер не найден');
  if (!versionAtLeast(device.version, CLONE_AGENT)) fail(426, `Обнови агент на компьютере до ${CLONE_AGENT}: запусти команду подключения из ИИ-мира ещё раз`);
  if (device.allow === 'read') fail(403, 'На этом компьютере разрешено только чтение. Запусти агент с --allow edit');
  const name = folderName(project.title);
  const data = await callAgent(device, 'clone', { repo, name }, 200000);
  const key = cleanText(data?.key, 64) || fail(502, 'Компьютер не сообщил, куда скачал код');
  let workspace = Object.values(D.workspaces).find(entry => entry.deviceId === device.id && entry.key === key);
  if (!workspace) {
    workspace = { id: `w-${randomUUID().slice(0, 12)}`, deviceId: device.id, ownerId: device.ownerId, key, shares: [], createdAt: Date.now(), name: cleanText(data.name, 80) || 'Проект', branch: '', dirty: 0, isGit: true, present: true };
    D.workspaces[workspace.id] = workspace;
  }
  project.workspaceId = workspace.id;
  db.save();
  notifyDevice(device);
  return { project: projectView(project, user.id), workspaceId: workspace.id };
});

/* «Новый проект» in ИИ-мир: the agent makes an empty folder with a README next to the other projects
   (~/prostim-projects/…, ~/projects on a cloud PC). Nothing is sent to the AI: the name, the description and the
   engine go into the README and the folder's guide, and the first task is the one the person writes. */
const GUIDE_AGENT = '0.6.0';

on('POST', '/api/devices/:id/projects', async ({ user, params, body }) => {
  needUser(user);
  if (!writeLimit(user.id)) fail(429, 'Слишком много запросов подряд');
  const device = D.devices[params.id];
  if (!device || device.ownerId !== user.id || device.revoked) fail(404, 'Компьютер не найден');
  if (!versionAtLeast(device.version, GUIDE_AGENT)) fail(426, `Обнови агент на компьютере до ${GUIDE_AGENT}: запусти команду подключения из ИИ-мира ещё раз`);
  if (device.allow === 'read') fail(403, 'На этом компьютере разрешено только чтение. Запусти агент с --allow edit');
  const name = cleanText(body.name, 60) || fail(400, 'Как назовём проект?');
  const idea = cleanText(body.idea, 1200);
  const category = guideKinds.some(([key]) => key === body.category) ? body.category : 'games';
  const stack = cleanText(body.stack, 60);
  const readme = [idea, stack ? `На чём: ${stack}` : ''].filter(Boolean).join('\n\n');
  const data = await callAgent(device, 'create', { name: folderName(name), title: name, idea: readme }, 30000);
  const key = cleanText(data?.key, 64) || fail(502, 'Компьютер не сообщил, где создал папку');
  let workspace = Object.values(D.workspaces).find(entry => entry.deviceId === device.id && entry.key === key);
  if (!workspace) {
    workspace = { id: `w-${randomUUID().slice(0, 12)}`, deviceId: device.id, ownerId: device.ownerId, key, shares: [], createdAt: Date.now(), name: cleanText(data.name, 80) || name, branch: '', dirty: 0, isGit: device.platform !== 'phone', present: true };
    D.workspaces[workspace.id] = workspace;
  }
  workspace.guide = { title: name, category, idea: clip(idea, 300), stack };
  db.save();
  notifyDevice(device);
  return { workspaceId: workspace.id, task: null };
});

function requireComment(project, id) {
  return project.comments.find(comment => comment.id === id && !comment.hidden) || fail(404, 'Комментарий не найден');
}

on('POST', '/api/projects/:id/comments', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  if (blockedBy(project.ownerId, user.id)) fail(403, 'Автор ограничил комментарии для тебя');
  if (project.ownerId !== user.id && privacyOf(D.users[project.ownerId]).comments === 'following' && !follows(project.ownerId, user.id)) fail(403, 'Автор принимает комментарии только от тех, на кого подписан');
  if (!commentLimit(user.id)) fail(429, 'Слишком часто, подожди немного');
  const text = cleanText(body.text, 1200);
  if (body.voice && !hasPlus(user)) fail(402, 'Голосовые комментарии — в Плюсе');
  const voice = body.voice ? ownedUpload(body.voice, user, 'audio').url : '';
  const review = project.demo && project.ownerId !== user.id && !body.replyTo ? cleanReview(body.review) : null;
  if (!text && !voice && !review) fail(400, 'Пустой комментарий');
  const parent = body.replyTo ? requireComment(project, String(body.replyTo)) : null;
  const root = parent?.replyTo ? project.comments.find(comment => comment.id === parent.replyTo) || parent : parent;
  const mentionId = parent && parent.id !== root?.id && parent.userId !== user.id ? parent.userId : '';
  // One review from a person: a new one takes the place of theirs, unless the author has already acted on it.
  const before = review ? project.comments.findLast(item => item.userId === user.id && item.review && !item.hidden) : null;
  if (before && !(before.tip || before.accepted || before.taskId || before.resolved)) {
    Object.assign(before, { text, review, createdAt: Date.now(), ...(voice ? { voice } : {}) });
    delete before.ai;
    db.save();
    return { project: projectView(project, user.id), comment: before.id };
  }
  const comment = { id: randomUUID(), userId: user.id, text, createdAt: Date.now(), likes: [], ...(cleanLabel(body.label) ? { label: cleanLabel(body.label) } : {}), ...(review ? { review } : {}), ...(root ? { replyTo: root.id } : {}), ...(mentionId ? { mentionId } : {}), ...(voice ? { voice, duration: Math.max(1, Math.min(120, Math.round(Number(body.duration) || 0))) } : {}) };
  project.comments.push(comment);
  if (project.ownerId !== user.id && !review) analytics.bump(project.id, 'comments');
  db.save();
  // A review, and an answer to one, open with the ratings: they are not among the comments.
  const url = `/#/project/${project.id}${review || root?.review ? '/reviews' : ''}`;
  const snippet = text || 'Голосовой комментарий';
  if (parent?.userId && parent.userId !== user.id) notifier.notify(parent.userId, { type: 'reply', actorId: user.id, projectId: project.id, snippet, url });
  if (review) notifier.notify(project.ownerId, { type: 'review', actorId: user.id, projectId: project.id, snippet: `★${review.stars}${text ? ` ${text}` : ''}`, url });
  else if (project.ownerId !== parent?.userId) notifier.notify(project.ownerId, { type: 'comment', actorId: user.id, projectId: project.id, snippet, url });
  return { project: projectView(project, user.id), comment: comment.id };
});

on('POST', '/api/projects/:id/comments/:cid/like', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const comment = requireComment(project, params.cid);
  comment.likes ||= [];
  const liked = !comment.likes.includes(user.id);
  comment.likes = liked ? [...comment.likes, user.id] : comment.likes.filter(id => id !== user.id);
  db.save();
  if (liked && comment.userId) notifier.notify(comment.userId, { type: 'comment-like', actorId: user.id, projectId: project.id, snippet: comment.text || 'голосовой', url: `/#/project/${project.id}` });
  return { liked, likes: comment.likes.length };
});

on('POST', '/api/projects/:id/comments/:cid/pin', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Закреплять может только автор проекта');
  const comment = requireComment(project, params.cid);
  const pinned = project.pinnedComment !== comment.id;
  project.pinnedComment = pinned ? comment.id : '';
  db.save();
  if (pinned && comment.userId) {
    notifier.notify(comment.userId, { type: 'pin', actorId: user.id, projectId: project.id, snippet: comment.text || '', url: `/#/project/${project.id}` });
  }
  return { project: projectView(project, user.id) };
});

on('DELETE', '/api/projects/:id/comments/:cid', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const comment = requireComment(project, params.cid);
  if (comment.userId !== user.id && project.ownerId !== user.id) fail(403, 'Удалить может автор комментария или проекта');
  if (user.id === project.ownerId && pendingTestReports(project).some(item => item.id === comment.id)) {
    fail(409, 'Сначала рассмотри отчёт во вкладке тестеров');
  }
  project.comments = project.comments.filter(item => item.id !== comment.id && item.replyTo !== comment.id);
  if (project.pinnedComment === comment.id) project.pinnedComment = '';
  if (comment.replay) await replays.drop([comment.replay]);
  db.save();
  return { project: projectView(project, user.id) };
});

/* «Сломалось»: a bug from the player, with the recording of the game when its page has src/replay.js */

const replays = createReplays({ D, db, storeUpload });
const bugLimit = limiter(12, 60 * 60 * 1000);

on('POST', '/api/projects/:id/bugs', async ({ request, user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  const own = project.ownerId === user.id;
  if (!own && blockedBy(project.ownerId, user.id)) fail(403, 'Автор ограничил комментарии для тебя');
  if (!own && privacyOf(D.users[project.ownerId]).comments === 'following' && !follows(project.ownerId, user.id)) fail(403, 'Автор принимает комментарии только от тех, на кого подписан');
  const kind = Object.hasOwn(bugKindNames, body.kind) ? body.kind : '';
  const words = cleanText(body.text, 1000);
  const record = cleanRecord(body.record);
  if (!kind && !words && !record) fail(400, 'Выбери, что сломалось, или опиши словами');
  if (!bugLimit(user.id)) fail(429, 'Слишком часто, подожди немного');
  let kept = null;
  if (record) {
    let shot = '';
    if (record.shot && sniffMedia(record.shot)?.[0] === 'image') {
      const name = `i-${randomUUID().slice(0, 18)}.${sniffMedia(record.shot)[1]}`;
      await storeUpload(name, record.shot);
      D.uploads[name] = { userId: user.id, type: 'image', size: record.shot.length, createdAt: Date.now() };
      shot = `/uploads/${name}`;
    }
    kept = await replays.keep(record, { projectId: project.id, userId: user.id, shot });
    if (!project.demoRecords) project.demoRecords = true;
  }
  const about = kept || cleanDevice(body.device);
  const text = [bugKindNames[kind] || '', words].filter(Boolean).join('. ') || 'Сломалось во время игры';
  // The author's own find goes straight to the AI: no need to write to oneself under the post.
  if (own && body.task === true) {
    const { workspace } = linkedWorkspace(project, user);
    const lines = [`Баг в «${project.title}», который я заметил сам${about.device ? ` (${about.device})` : ''}:`, `«${text}»`, '', kept ? '' : 'Разберись, в чём причина, и исправь. Проверь, что игра запускается и баг больше не повторяется.'];
    const task = createTask(user, workspace.id, { prompt: promptWithReplays(lines.join('\n').trim(), [kept].filter(Boolean), request), mode: 'edit' }, { projectId: project.id });
    if (kept) kept.taskId = task.id;
    db.save();
    return { task, workspaceId: workspace.id, project: projectView(project, user.id) };
  }
  const comment = { id: randomUUID(), userId: user.id, text, createdAt: Date.now(), likes: [], label: 'bug', ...(kept ? { replay: kept.key } : about.device ? { device: about.device } : {}) };
  project.comments.push(comment);
  if (!own) {
    analytics.bump(project.id, 'comments');
    notifier.notify(project.ownerId, { type: kept ? 'bug-replay' : 'bug', actorId: user.id, projectId: project.id, snippet: text, url: `/#/project/${project.id}` });
  }
  db.save();
  return { project: projectView(project, user.id), comment: comment.id };
});

// The recording itself, for whoever has its key: the game's page in the player, and the author's program
// (src/replay-run.mjs) on another address. No cookies are read here. ?text — the same as plain text.
on('GET', '/api/replays/:key', async ({ response, params, query }) => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'private, max-age=600' };
  const found = await replays.read(params.key);
  if (!found) { response.writeHead(404, { ...headers, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' }); response.end(JSON.stringify({ error: 'Запись не найдена' })); return null; }
  const plain = query.has('text');
  const out = Buffer.from(plain ? replayText(found.about, found.tape) : JSON.stringify(found.tape));
  const encoding = response.encoding || '';
  const packed = encoding ? compress(out, encoding, 5) : out;
  response.writeHead(200, { ...headers, 'Content-Type': plain ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', Vary: 'Accept-Encoding', ...(encoding ? { 'Content-Encoding': encoding } : {}), 'Content-Length': packed.length });
  response.end(packed);
  return null;
});

// The game in the player answered: its page has the recorder. Only the author's own word counts.
on('POST', '/api/projects/:id/recorder', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (body.found === true) setRecorder(project, true);
  else if (project.demo) await checkRecorder(project);
  return { project: projectView(project, user.id) };
});

on('POST', '/api/projects/:id/recorder-task', async ({ request, user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (!project.demo) fail(400, 'Сначала добавь в пост веб-версию игры');
  const { workspace, device } = linkedWorkspace(project, user);
  const mode = MODES.indexOf(device?.allow || 'edit') >= 2 ? 'full' : 'edit';
  const task = createTask(user, workspace.id, { prompt: recorderTask(project, siteOrigin(request)), mode }, { projectId: project.id, purpose: 'recorder' });
  db.save();
  return { task, workspaceId: workspace.id };
});

const PROMPT_MAX = 8000;
function promptWithReplays(prompt, list, request) {
  const block = replayTask(list.map(item => ({ ...item, handle: D.users[item.userId]?.handle || '' })), siteOrigin(request));
  return block ? `${prompt.slice(0, PROMPT_MAX - block.length - 2)}\n\n${block}` : prompt;
}
const replaysOf = comments => comments.map(comment => replays.get(comment.replay)).filter(Boolean).slice(0, 8);

// "О чём пишут": Claude retells the thread when ANTHROPIC_API_KEY is set, otherwise a plain digest.
// Kept until the thread grows.
on('GET', '/api/projects/:id/comments/summary', async ({ user, params }) => {
  const project = requireProject(params.id);
  const comments = threadComments(project.comments.filter(comment => !comment.hidden)).map(comment => ({ ...comment, name: personRef(comment.userId, comment.name).name }));
  const cached = project.digest;
  if (cached && cached.count === comments.length && (cached.source === 'ai' || !aiAvailable(process.env))) return cached;
  let digest = null;
  if (aiAvailable(process.env) && comments.filter(comment => comment.text).length >= 3) {
    const result = await aiCommentSummary(process.env, project, comments.filter(comment => comment.text));
    if (result) digest = { ...result, source: 'ai' };
  }
  digest ||= { ...commentDigest(comments), source: 'auto' };
  project.digest = { ...digest, count: comments.length, at: Date.now() };
  db.save();
  return project.digest;
});

/* Sparks: authors reward people who help them */

// New sparks for help that shipped (see sparkRules): once per comment, never for one's own, and from one author
// to one person at most SPARK_PAIR_LIMIT times in 30 days and to 10 people a day — two accounts fixing each
// other's comments get a little, not a mint.
const fixRewardLimit = limiter(10, 24 * 3600 * 1000);
function awardSparks(userId, rule, ref, giverId) {
  const user = D.users[userId];
  const amount = sparkRules[rule]?.amount;
  if (!user || !amount || !giverId || giverId === userId) return false;
  user.sparkRefs ||= [];
  const key = `${rule}:${ref}`;
  if (user.sparkRefs.includes(key)) return false;
  const now = Date.now();
  user.sparkFrom = (user.sparkFrom || []).filter(item => now - item.at < 30 * 864e5);
  if (user.sparkFrom.filter(item => item.by === giverId).length >= SPARK_PAIR_LIMIT) return false;
  if (!fixRewardLimit(giverId)) return false;
  user.sparkFrom.push({ by: giverId, at: now });
  user.sparkRefs = [...user.sparkRefs, key].slice(-300);
  user.sparks = (user.sparks || 0) + amount;
  user.sparkLog = [{ amount, label: sparkRules[rule].label, at: Date.now() }, ...(user.sparkLog || [])].slice(0, 30);
  return true;
}

const moneyOpen = user => admin.featureOn('money') || admin.isAdmin(user);
const wallet = user => ({ ...sparkWallet(user, D.projects, D.testCases), money: { ...money.wallet(user), open: moneyOpen(user) } });

function spendSparks(user, amount, label) {
  user.sparks = (user.sparks || 0) - amount;
  user.sparkLog = [{ amount: -amount, label, at: Date.now() }, ...(user.sparkLog || [])].slice(0, 30);
}

// The author's own reward for a test report: sparks move from the author to the tester, once per report.
function payBounty(project, comment, owner) {
  // Only a report on the current test task carries a reward (an ordinary comment has no test at all).
  const cash = Boolean(project.playtest?.money);
  const amount = comment.test?.id && comment.test.id === project.playtest?.id ? project.playtest.bounty || 0 : 0;
  const tester = D.users[comment.userId];
  const seat = project.playtest?.testers?.find(item => item.userId === comment.userId);
  if (!amount || !tester || comment.bountyPaid || seat?.paid) return '';
  tester.sparkRefs ||= [];
  const key = `bounty:${comment.id}`;
  if (tester.sparkRefs.includes(key)) return '';
  const record = D.testCases[comment.id];
  if (caseLocked(record)) return '';
  const held = (seat && (cash ? cashHeldFor(project) >= costOf(amount) : heldFor(project) >= amount)) || (record && detachedHold(record, Date.now()) >= amount);
  if (cash ? !held && money.wallet(owner).free < costOf(amount) : (owner.sparks || 0) < amount || (!held && wallet(owner).sparks < amount)) return 'short';
  return creditTest(owner, tester, project, comment, seat, amount, record, cash) ? 'paid' : 'short';
}

// A single transfer path for ordinary acceptance and a moderator's decision.
function creditTest(owner, tester, project, comment, seat, amount, record, cash) {
  const key = `bounty:${comment.id}`;
  if (cash) {
    if (!money.pay(owner, tester, amount, { kind: 'task', project, ref: comment.id })) return false;
    comment.bountyCash = true;
  }
  if (seat) seat.paid = true;
  tester.sparkRefs = [...(tester.sparkRefs || []), key].slice(-300);
  if (!cash) {
    spendSparks(owner, amount, `Награда тестеру · «${project.title}»`);
    tester.sparks = (tester.sparks || 0) + amount;
    tester.sparkLog = [{ amount, label: `Награда автора «${project.title}»`, at: Date.now() }, ...(tester.sparkLog || [])].slice(0, 30);
  }
  // Kept on the report too, for the tester's record of help (contribItems).
  delete comment.reviewReason;
  comment.bountyPaid = amount;
  comment.bountyAt = Date.now();
  if (record) {
    record.state = 'paid';
    record.changedAt = comment.bountyAt;
    delete record.report;
  }
  if (cash) moneyNotice(tester.id, `Автор «${project.title}» заплатил за отчёт · +${centsText(amount)}`, project.id);
  else notifier.notify(tester.id, { type: 'bounty', actorId: owner.id, projectId: project.id, snippet: String(amount), url: record?.detachedAt ? '/#/earn/mine' : `/#/project/${project.id}` });
  return true;
}

function moneyNotice(userId, text, projectId = '', url = '/#/earn/mine') {
  notifier.notify(userId, { type: 'money', snippet: text, ...(projectId ? { projectId } : {}), url });
}

// The author accepts a report: «Помогло» on it, and the author's own bounty for a test report. New sparks come
// only when the fix ships in an update.
on('POST', '/api/projects/:id/comments/:cid/accept', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const comment = requireComment(project, params.cid);
  const root = comment.replyTo ? project.comments.find(item => item.id === comment.replyTo) : null;
  if (project.ownerId !== user.id && !(root && root.userId === user.id)) fail(403, 'Отметить «Помогло» может автор проекта или тот, кто спрашивал');
  if (comment.userId === user.id) fail(400, 'Свой комментарий принимать не нужно');
  if (['appealed', 'denied'].includes(D.testCases[comment.id]?.state)) fail(409, 'Отчёт передан на независимую проверку. Изменить решение нельзя');
  comment.accepted = !comment.accepted;
  const bounty = comment.accepted && project.ownerId === user.id ? payBounty(project, comment, user) : '';
  if (bounty === 'short') {
    comment.accepted = false;
    fail(409, project.playtest?.money ? 'Для принятия отчёта не хватает денег в фонде' : 'Для принятия отчёта не хватает свободных искр');
  }
  if (comment.accepted && comment.userId && !(comment.acceptedAt > 0)) {
    comment.acceptedAt = Date.now();
    notifier.notify(comment.userId, { type: 'accepted', actorId: user.id, projectId: project.id, snippet: comment.test ? comment.test.title : comment.text || '', url: `/#/project/${project.id}` });
  }
  if (bounty === 'paid') await db.flush();
  else db.save();
  return { project: projectView(project, user.id), bounty, ...wallet(user) };
});

/* Playtests: the author gives players a task, a build, a prompt and maybe the project folder; reports come
   back as comments, so the same loop (accept → AI task → update) works for them. */

function playtestView(project, meId) {
  const test = project.playtest;
  if (!test) return null;
  const owner = project.ownerId === meId;
  const mine = (test.testers || []).find(item => item.userId === meId);
  const reports = project.comments.filter(comment => comment.test?.id === test.id && !comment.hidden);
  const view = {
    id: test.id, title: test.title, steps: test.steps, platform: test.platform, version: test.version, slots: test.slots,
    open: test.open !== false, taken: (test.testers || []).length, reports: reports.length, createdAt: test.createdAt, updatedAt: test.updatedAt || test.createdAt,
    bounty: test.bounty || 0, money: Boolean(test.money), funded: Boolean(test.funded), boosted: hasPlus(D.users[project.ownerId]),
    access: test.access, approve: Boolean(test.approve), requested: Boolean(meId && (test.requests || []).some(item => item.userId === meId)),
    joined: Boolean(mine), reported: Boolean(mine?.reportId)
  };
  if (mine?.reportId) {
    const report = reports.find(item => item.id === mine.reportId);
    const record = D.testCases[mine.reportId];
    view.paid = Boolean(mine.paid || report?.bountyPaid);
    if (record) view.caseState = record.state;
    if (report?.reviewReason) view.reviewReason = report.reviewReason;
    view.locked = Boolean(caseLocked(record) || mine.paid || report?.accepted || report?.bountyPaid || report?.resolved);
  }
  // The environment is for the people who took the task, and the author.
  if (owner || mine) Object.assign(view, { build: test.build || project.demo || '', notes: test.notes, prompt: test.prompt, workspaceId: folderAccess(test.access) ? project.workspaceId || '' : '' });
  if ((owner || mine) && test.access === 'repo' && project.testRepo) {
    const { fullName, url, branch, at, source } = project.testRepo;
    view.repo = { url, branch, at, ...(owner ? { fullName, source } : {}), ...(mine?.repo ? { login: mine.repo.login, mine: mine.repo.branch || '', state: mine.repo.state } : {}) };
  }
  if (owner) {
    view.requests = (test.requests || []).map(item => ({ ...personRef(item.userId), text: item.text || '', at: item.at, help: item.userId in D.users ? helpSummary((userStats().get(item.userId) || {}).help || emptyHelp()) : null }));
    view.pending = pendingTestReports(project).map(comment => comment.id);
    view.reserved = test.money ? cashHeldFor(project) : heldFor(project);
    view.paidSeats = paidSeats(project);
    view.settledSeats = settledSeats(project);
    view.testers = (test.testers || []).map(item => {
      const report = reports.find(comment => comment.id === item.reportId);
      return { ...personRef(item.userId), joinedAt: item.joinedAt, ...(item.repo ? { repo: { state: item.repo.state, branch: item.repo.branch || '' } } : {}), reportId: item.reportId || '', reportedAt: item.reportedAt || 0, accepted: Boolean(report?.accepted), ...(report?.test ? testTally(report.test.results) : {}) };
    });
  }
  return view;
}

// The testers' folder access follows the playtest: granted, changed or taken back with it. Shares the
// owner gave by hand (without `via`) are never touched.
function syncPlaytestShares(project) {
  const workspace = project.workspaceId ? D.workspaces[project.workspaceId] : null;
  const test = project.playtest;
  if (!workspace || !test) return;
  const role = test.open !== false && folderAccess(test.access) ? test.access : '';
  const testers = new Set((test.testers || []).map(item => item.userId));
  const touched = new Set();
  workspace.shares = (workspace.shares || []).flatMap(share => {
    if (share.via !== project.id) return [share];
    touched.add(share.userId);
    if (!role || !testers.has(share.userId)) return [];
    return [{ ...share, role }];
  });
  if (role) {
    for (const userId of testers) {
      if (roleFor(workspace, userId)) continue;
      workspace.shares.push({ userId, role, via: project.id });
      touched.add(userId);
    }
  }
  if (touched.size) pushTo([...touched], 'workspaces', {});
}

// Folder access that came with a playtest goes away with it.
function revokePlaytestShare(project, userId) {
  const workspace = project.workspaceId ? D.workspaces[project.workspaceId] : null;
  if (!workspace) return;
  const before = (workspace.shares || []).length;
  workspace.shares = (workspace.shares || []).filter(share => !(share.userId === userId && share.via === project.id));
  if (workspace.shares.length !== before) pushTo([userId], 'workspaces', {});
}

// Only reports the owner can actually see and review can hold up closing a funded round.
function pendingTestReports(project) {
  const round = project.playtest;
  if (!round?.open || !round.funded || !round.bounty) return [];
  const reports = new Set(round.testers.filter(person => !person.paid && person.reportId).map(person => person.reportId));
  return project.comments.filter(comment => reports.has(comment.id) && comment.test?.id === round.id &&
    !comment.hidden && !comment.bountyPaid && !comment.reviewReason && !caseLocked(D.testCases[comment.id]) && D.users[comment.userId] &&
    !blockedEither(project.ownerId, comment.userId));
}

function caseNotice(userId, text, page) {
  notifier.notify(userId, { type: 'case-status', snippet: text, url: `/#/${page}` });
}

function closeTestCases(project) {
  for (const row of detachRound(project, D.testCases, Date.now())) {
    caseNotice(row.testerId, `Проверка «${row.title}» завершилась без ответа. У тебя 72 часа на обращение`, 'earn/mine');
  }
}

on('GET', '/api/test-cases', async ({ user, query }) => {
  needUser(user);
  const role = query.get('role') || 'tester';
  if (role === 'admin') needAdmin(user);
  if (!['tester', 'owner', 'admin'].includes(role)) fail(400, 'Выбери раздел');
  const page = casePage(D.testCases, user.id, role, query.get('after'), Date.now());
  return { ...page, viewer: user.handle, ...wallet(user) };
});

on('POST', '/api/test-cases/:id/appeal', async ({ user, params, body }) => {
  needUser(user);
  const row = D.testCases[params.id];
  if (!row || row.testerId !== user.id) fail(404, 'Отчёт не найден');
  const now = Date.now();
  if (body.version !== row.version || !canAppeal(row, now)) fail(409, 'Срок или статус отчёта изменился. Обнови список');
  const appeal = cleanText(body.reason, 600);
  if (!appeal) fail(400, 'Объясни, почему просишь пересмотреть отчёт');
  Object.assign(row, { state: 'appealed', changedAt: now, appeal });
  await db.flush();
  caseNotice(row.ownerId, `Отчёт «${row.title}» передан на независимую проверку. Резерв сохранён`, 'earn/author');
  for (const reviewer of Object.values(D.users)) {
    if (reviewer.id !== user.id && reviewer.id !== row.ownerId && admin.isAdmin(reviewer)) {
      caseNotice(reviewer.id, 'Новый спор по награде за тестирование', 'admin/appeals');
    }
  }
  return { ok: true };
});

on('POST', '/api/test-cases/:id/decision', async ({ user, params, body }) => {
  needAdmin(user);
  const row = D.testCases[params.id];
  if (!row?.testerId || [row.testerId, row.ownerId].includes(user.id)) fail(403, 'Участник задания не может решать спор');
  if (row.state !== 'appealed' || row.version !== body.version) fail(409, 'Спор уже закрыт или отчёт изменился');
  const decision = cleanText(body.reason, 600);
  if (!decision || !['award', 'deny'].includes(body.decision)) fail(400, 'Укажи решение и его причину');
  const owner = D.users[row.ownerId];
  const tester = D.users[row.testerId];
  const project = D.projects.find(item => item.id === row.projectId && item.ownerId === row.ownerId);
  const round = project?.playtest?.id === row.roundId ? project.playtest : null;
  const seat = round?.testers.find(item => item.userId === row.testerId && item.reportId === row.id);
  const report = project?.comments.find(item => item.id === row.id && item.userId === row.testerId);
  if (body.decision === 'award') {
    // A closed or replaced round has a separate hold. Never touch the new round's seats.
    const covered = row.detachedAt ? detachedHold(row, Date.now()) === row.amount :
      seat && round.bounty === row.amount && Boolean(round.money) === Boolean(row.money) && (row.money ? cashHeldFor(project) >= costOf(row.amount) : heldFor(project) >= row.amount);
    if (!covered || !tester || !owner || (!row.money && (owner.sparks || 0) < row.amount) || report?.bountyPaid || seat?.paid ||
        tester.sparkRefs?.includes(`bounty:${row.id}`) ||
        !creditTest(owner, tester, { id: row.projectId, title: row.projectTitle }, report || { id: row.id }, seat, row.amount, row, Boolean(row.money))) fail(409, 'Не удалось подтвердить резерв. Награда не списана');
    if (report) { report.accepted = true; report.acceptedAt = row.changedAt; }
  } else {
    if (seat) seat.denied = true;
    row.state = 'denied';
    row.changedAt = Date.now();
    delete row.report;
  }
  row.reviewerId = user.id;
  row.decision = decision;
  delete row.appeal;
  await db.flush();
  const summary = row.state === 'paid' ? row.money ? `Спор по «${row.title}» закрыт. Начислено ${centsText(row.amount)}` : `Спор по «${row.title}» закрыт. Начислено ${row.amount} искр` : `Спор по «${row.title}» закрыт. Отказ подтверждён`;
  caseNotice(row.ownerId, summary, 'earn/author');
  caseNotice(row.testerId, summary, 'earn/mine');
  if (project) liveSync.project(project.id, [row.ownerId, row.testerId]);
  return { ok: true };
});

on('POST', '/api/projects/:id/playtest/review', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const comment = pendingTestReports(project).find(report => report.id === body.comment);
  if (!comment || body.version !== (comment.editedAt || comment.createdAt)) fail(409, 'Отчёт изменился или уже рассмотрен. Обнови страницу');
  if (body.decision === 'accept') {
    if (payBounty(project, comment, user) !== 'paid') fail(409, 'Не удалось начислить награду за отчёт');
    comment.accepted = true;
    comment.acceptedAt = Date.now();
  } else if (body.decision === 'decline') {
    const reason = cleanText(body.reason, 200);
    if (!reason) fail(400, 'Объясни тестеру, что нужно исправить');
    comment.reviewReason = reason;
    const record = D.testCases[comment.id];
    if (record) declineTest(record, reason, Date.now());
    notifier.notify(comment.userId, { type: 'test-declined', actorId: user.id, projectId: project.id, snippet: reason, url: record ? '/#/earn/mine' : `/#/project/${project.id}` });
  } else fail(400, 'Выбери решение по отчёту');
  await db.flush();
  return { project: projectView(project, user.id), ...wallet(user), sparkLog: user.sparkLog || [] };
});

on('POST', '/api/projects/:id/playtest', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (body.open === false) {
    if (project.playtest) {
      if (pendingTestReports(project).length) fail(409, 'Перед закрытием прими отчёты с наградой или объясни отказ');
      closeTestCases(project);
      project.playtest.open = false;
      project.playtest.requests = [];
      syncPlaytestShares(project);
      await syncTesterRepo(project);
    }
    await db.flush();
    return { project: projectView(project, user.id), ...wallet(user) };
  }
  const fields = cleanPlaytest(body, project.playtest || {}, value => safeHttpUrl(normalizeUrl(value)));
  if (!fields.title) fail(400, 'Назови задание: что проверить');
  if (!fields.steps.length) fail(400, 'Добавь хотя бы один шаг');
  if (folderAccess(fields.access) && !project.workspaceId) fail(400, 'Доступ к папке — когда пост связан с папкой в ИИ-мире');
  const maxSlots = playtestSlots[hasPlus(user) ? 'plus' : 'free'];
  if (fields.slots > maxSlots) fail(402, `Больше ${playtestSlots.free} тестеров — с Плюсом`);
  const current = project.playtest?.open === false ? null : project.playtest;
  if (fields.money && !(current?.money && current.bounty === fields.bounty) && !moneyOpen(user)) fail(403, 'Задания за деньги скоро откроются для всех');
  if (current?.testers.length && ((current.bounty || 0) !== fields.bounty || Boolean(current.money) !== fields.money)) fail(409, 'Награду нельзя менять после начала тестирования');
  if (current?.funded && current.bounty && current.testers.length &&
      (current.title !== fields.title || JSON.stringify(current.steps) !== JSON.stringify(fields.steps))) {
    fail(409, 'Тестеры уже взяли задание. Для другого названия или шагов открой новый набор');
  }
  if (current?.testers.length > fields.slots) fail(409, 'Мест не может быть меньше числа участников');
  const seats = fields.slots - (current ? settledSeats(project) : 0);
  if (fields.money) {
    if (!fields.bounty) fail(400, 'Выбери награду за отчёт');
    const required = costOf(fields.bounty) * seats;
    const available = money.wallet(user).free + cashHeldFor(project);
    if (required > available) fail(402, `Для всех мест нужно ${centsText(required)}, в фонде ${centsText(available)}`);
  } else {
    const required = fields.bounty * seats;
    const available = wallet(user).sparks + heldFor(project);
    if (required > available) fail(400, `Для всех мест нужно ${required} искр, доступно ${available}`);
  }
  fields.funded = true;
  if (fields.access === 'repo') {
    if (body.repo) project.testSource = githubRepoName(`https://github.com/${cleanText(body.repo, 200)}`) || fail(400, 'Репозиторий записывают как имя/проект');
    await ensureTesterRepo(user, project);
  }
  const now = Date.now();
  // Editing keeps the testers; a closed playtest starts over.
  project.playtest = current ? { ...current, ...fields, updatedAt: now } : { id: `pt-${randomUUID().slice(0, 8)}`, ...fields, open: true, createdAt: now, testers: [] };
  syncPlaytestShares(project);
  await syncTesterRepo(project);
  if (!project.seeking?.includes('testers')) project.seeking = [...(project.seeking || []), 'testers'];
  db.save();
  return { project: projectView(project, user.id), ...wallet(user) };
});

// A seat for a tester: on their own, or when the author says yes to a request.
async function seatTester(project, userId, github = '') {
  const test = project.playtest;
  test.testers ||= [];
  test.requests = (test.requests || []).filter(item => item.userId !== userId);
  if (test.testers.some(item => item.userId === userId)) return false;
  if (test.testers.length >= test.slots) fail(409, 'Места тестеров закончились');
  test.testers.push({ userId, joinedAt: Date.now(), ...(github ? { github } : {}) });
  syncPlaytestShares(project);
  // GitHub may be slow or say no: the seat stays, and the author sees who has no access yet.
  await syncTesterRepo(project);
  return true;
}

const githubLogin = value => (/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(String(value || '').trim().replace(/^@/, '')) ? String(value).trim().replace(/^@/, '') : '');

on('POST', '/api/projects/:id/playtest/join', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  const test = project.playtest;
  if (!test || test.open === false) fail(404, 'Тест-задание уже закрыто');
  if (project.ownerId === user.id) fail(400, 'Это твой проект');
  if (blockedEither(project.ownerId, user.id)) fail(403, 'Автор ограничил тебе доступ');
  const seated = (test.testers || []).some(item => item.userId === user.id);
  const github = githubLogin(body.github) || githubView(user)?.login || '';
  if (!seated && test.access === 'repo' && !github) fail(400, 'Укажи свой ник на GitHub: туда придёт доступ к коду');
  if (!seated && test.approve) {
    test.requests ||= [];
    if (!test.requests.some(item => item.userId === user.id)) {
      if ((test.testers || []).length >= test.slots) fail(409, 'Места тестеров закончились');
      if (test.requests.length >= 200) fail(409, 'Заявок уже много. Загляни позже');
      const text = cleanText(body.text, 300);
      test.requests.push({ userId: user.id, at: Date.now(), ...(text ? { text } : {}), ...(github ? { github } : {}) });
      notifier.notify(project.ownerId, { type: 'tester-request', actorId: user.id, projectId: project.id, snippet: text, url: `/#/project/${project.id}` });
      db.save();
    }
  } else if (await seatTester(project, user.id, github)) {
    notifier.notify(project.ownerId, { type: 'tester', actorId: user.id, projectId: project.id, url: `/#/project/${project.id}` });
    db.save();
  }
  return { project: projectView(project, user.id) };
});

// The author answers a request: a seat (with the code, when the task opens it), or no.
on('POST', '/api/projects/:id/playtest/requests/:handle', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const test = project.playtest;
  if (!test || test.open === false) fail(404, 'Тест-задание уже закрыто');
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  const request = (test.requests || []).find(item => item.userId === target.id) || fail(404, 'Заявка уже рассмотрена');
  if (body.accept === true) {
    if (blockedEither(user.id, target.id)) fail(403, 'Нельзя позвать этого человека');
    await seatTester(project, target.id, request.github || '');
    notifier.notify(target.id, { type: 'tester-accepted', actorId: user.id, projectId: project.id, url: `/#/project/${project.id}` });
  } else test.requests = test.requests.filter(item => item !== request);
  db.save();
  return { project: projectView(project, user.id) };
});

on('POST', '/api/projects/:id/playtest/leave', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const test = project.playtest;
  if (test) {
    test.requests = (test.requests || []).filter(item => item.userId !== user.id);
    test.testers = (test.testers || []).filter(item => item.userId !== user.id || item.reportId);
    revokePlaytestShare(project, user.id);
    await syncTesterRepo(project);
    db.save();
  }
  return { project: projectView(project, user.id) };
});

/* The code for testers (tester-repo.mjs): a private copy of the author's repository on their GitHub. */

const ownerGithub = person => (method, apiPath, body) => githubApi(person, method, apiPath, body);
const testerRepoCalls = async work => {
  try { return await work(); } catch (error) { if (error instanceof HttpError || !error.status) throw error; return fail(error.status, error.message); }
};

// The repository the copy is made from: the one the author picked, the linked folder's own, or the one in the post.
function testerRepoSource(project) {
  if (project.testSource) return project.testSource;
  const workspace = project.workspaceId ? D.workspaces[project.workspaceId] : null;
  return githubRepoName(workspace?.remote) || (project.links || []).map(githubRepoName).find(Boolean) || '';
}

async function ensureTesterRepo(owner, project) {
  const source = testerRepoSource(project);
  if (project.testRepo && (!source || project.testRepo.source.toLowerCase() === source.toLowerCase())) return project.testRepo;
  const view = githubView(owner);
  if (!view) fail(409, 'Сначала подключи GitHub');
  if (!source) fail(409, 'Выбери репозиторий проекта');
  if (!view.repo) fail(409, 'Подключи GitHub ещё раз и разреши доступ к репозиториям');
  const api = ownerGithub(owner);
  const made = await testerRepoCalls(() => makeTesterRepo(api, { source, login: view.login }));
  // Another repository was picked: the copy of the one before is closed to everyone who was let in.
  for (const access of Object.values(project.testRepo?.people || {})) await removeTester(api, project.testRepo, access).catch(() => {});
  project.testRepo = made;
  db.save();
  return project.testRepo;
}

// GitHub follows the list of testers: who has a seat in an open task with the code is let in, everyone else is not.
// One run at a time per post, so two people joining together do not undo each other.
const repoSyncs = new Map();
function syncTesterRepo(project) {
  const run = (repoSyncs.get(project.id) || Promise.resolve()).then(() => syncTesterRepoNow(project)).catch(error => console.error('tester repo:', error.message));
  repoSyncs.set(project.id, run);
  run.finally(() => { if (repoSyncs.get(project.id) === run) repoSyncs.delete(project.id); });
  return run;
}

async function syncTesterRepoNow(project) {
  const copy = project.testRepo;
  const owner = D.users[project.ownerId];
  if (!copy || !githubView(owner)?.repo) return;
  const test = project.playtest;
  const open = test && test.open !== false && test.access === 'repo';
  const api = ownerGithub(owner);
  copy.people ||= {};
  const seats = open ? test.testers || [] : [];
  for (const [userId, access] of Object.entries(copy.people)) {
    if (seats.some(seat => seat.userId === userId)) continue;
    if (await removeTester(api, copy, access)) delete copy.people[userId];
  }
  for (const seat of seats) {
    if (copy.people[seat.userId]) { seat.repo = copy.people[seat.userId]; continue; }
    const person = D.users[seat.userId];
    const login = seat.github || githubView(person)?.login || '';
    if (!login) { seat.repo = { login: '', state: 'no-login' }; continue; }
    // The invitation is answered for them only by the account it was sent to.
    const own = githubView(person);
    const accept = own?.repo && own.login.toLowerCase() === login.toLowerCase()
      ? async id => (await githubApi(person, 'PATCH', `/user/repository_invitations/${id}`)).status < 300 : null;
    try {
      copy.people[seat.userId] = await inviteTester(api, copy, { login, handle: person?.handle, accept });
      seat.repo = copy.people[seat.userId];
    } catch (error) {
      console.error('tester repo invite:', error.message);
      seat.repo = { login, state: 'failed' };
    }
  }
  db.save();
}

// The author's button: make the copy, or bring the new version into it (and try again for those left outside).
on('POST', '/api/projects/:id/tester-repo', async ({ user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const fresh = !project.testRepo;
  const copy = await ensureTesterRepo(user, project);
  let files = 0;
  if (!fresh) {
    ({ files } = await testerRepoCalls(() => refreshTesterRepo(ownerGithub(user), copy)));
    copy.at = Date.now();
  }
  await syncTesterRepo(project);
  db.save();
  return { project: projectView(project, user.id), files, created: fresh };
});

on('GET', '/api/projects/:id/tester-repo', async ({ user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  // The author's own repositories, the ones worked on last first: a private one is picked without a word on the post.
  const view = githubView(user);
  const listed = view?.repo ? await githubApi(user, 'GET', '/user/repos?affiliation=owner&sort=pushed&per_page=60') : null;
  const repos = (Array.isArray(listed?.data) ? listed.data : []).filter(item => !item.archived && !/-testers$/.test(item.name)).map(item => ({ name: item.full_name, private: Boolean(item.private) }));
  return { github: view, repos, available: oauthProviders().includes('github'), source: testerRepoSource(project), copy: project.testRepo ? { url: project.testRepo.url, fullName: project.testRepo.fullName, at: project.testRepo.at } : null };
});

/* Sparks for comments. The author sets an amount aside on the post, everyone sees it, and gives it out by hand:
   a bug seen in the video is worth as much as one found in the build. */

on('POST', '/api/projects/:id/pot', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const amount = Math.round(Number(body.amount));
  if (!Number.isFinite(amount) || amount < 0 || amount > POT_MAX) fail(400, `Бюджет — от 0 до ${POT_MAX} искр`);
  const available = wallet(user).sparks + potLeft(project);
  if (amount > available) fail(409, `Нужно ${amount} искр, доступно ${available}`);
  if (amount || project.pot) project.pot = { ...(project.pot || {}), left: amount, at: Date.now() };
  await db.flush();
  return { project: projectView(project, user.id), ...wallet(user) };
});

on('POST', '/api/projects/:id/comments/:cid/tip', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const comment = requireComment(project, params.cid);
  const amount = Math.round(Number(body.amount));
  const cash = body.money === true;
  if (cash ? !payCents(amount) : !(amount >= 1 && amount <= GIFT_CUSTOM_MAX)) fail(400, cash ? 'Выбери сумму' : `Награда — от 1 до ${GIFT_CUSTOM_MAX} искр`);
  if (cash && !moneyOpen(user)) fail(403, 'Награды деньгами скоро откроются для всех');
  const person = D.users[comment.userId];
  if (!person) fail(409, 'У комментария нет автора с аккаунтом');
  if (person.id === user.id) fail(400, 'Это твой комментарий');
  if (blockedEither(user.id, person.id)) fail(403, 'Нельзя наградить этого человека');
  if (comment.tip) fail(409, 'Этот комментарий уже награждён');
  if (comment.test && (comment.bountyPaid || D.testCases[comment.id])) fail(409, 'За отчёт по заданию платит его резерв');
  if (cash) {
    if (money.wallet(user).free < costOf(amount)) fail(402, `Нужно ${centsText(costOf(amount))}, в фонде ${centsText(money.wallet(user).free)}`);
    if (!money.pay(user, person, amount, { kind: 'bug', project, ref: comment.id })) fail(409, 'Этот комментарий уже награждён');
    comment.tip = { amount, at: Date.now(), money: true };
    if (!comment.accepted) { comment.accepted = true; comment.acceptedAt ||= comment.tip.at; }
    await db.flush();
    moneyNotice(person.id, `Автор «${project.title}» заплатил за ${comment.label === 'bug' ? 'найденный баг' : 'комментарий'} · +${centsText(amount)}`, project.id);
    return { project: projectView(project, user.id), ...wallet(user) };
  }
  const fromPot = Math.min(amount, potLeft(project));
  if (amount - fromPot > wallet(user).sparks) fail(409, `Нужно ${amount} искр, доступно ${wallet(user).sparks + potLeft(project)}`);
  const at = Date.now();
  comment.tip = { amount, at };
  if (project.pot) Object.assign(project.pot, { left: potLeft(project) - fromPot, paid: (project.pot.paid || 0) + amount, people: [...new Set([...(project.pot.people || []), person.id])] });
  if (!comment.accepted) { comment.accepted = true; comment.acceptedAt ||= at; }
  spendSparks(user, amount, `Награда за комментарий · «${project.title}»`);
  person.sparks = (person.sparks || 0) + amount;
  person.sparkLog = [{ amount, label: `Награда за комментарий · «${project.title}»`, at }, ...(person.sparkLog || [])].slice(0, 30);
  await db.flush();
  notifier.notify(person.id, { type: 'tip', actorId: user.id, projectId: project.id, snippet: String(amount), url: `/#/project/${project.id}` });
  return { project: projectView(project, user.id), ...wallet(user), sparkLog: user.sparkLog };
});

/* Real money (src/money.js, server/money.mjs): the author's fund, what a person earned, taking it out by an admin's
   hand, and shares in a game. The switch «Деньги за задания» in the admin opens paying to everyone; whoever was
   paid sees and takes out their money in any case. */

on('GET', '/api/money', async ({ user }) => {
  needUser(user);
  return { ...wallet(user), history: money.history(user), outs: money.outsOf(user) };
});

on('POST', '/api/money/fund', async ({ request, user, body }) => {
  needUser(user);
  if (!moneyOpen(user)) fail(403, 'Задания за деньги скоро откроются для всех');
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!(amount >= 1 && amount <= MONEY_FUND_MAX)) fail(400, `Сумма — от $1 до $${MONEY_FUND_MAX}`);
  if (!cloudTopupOpen()) fail(503, 'Пополнение заработает, когда подключат настоящую оплату');
  // Stars are for what is used inside dotop; this money goes on to people.
  if (body.method === 'stars') fail(400, 'Фонд пополняется картой, PayPal или криптовалютой');
  const payment = await startPayment(request, user, { kind: 'fund', amount, description: `dotop: фонд для наград на $${amount}`, title: `Фонд для наград · $${amount}`, ref: 'fund', back: '#/earn/author', method: body.method });
  return { payment: paymentView(payment) };
});

on('POST', '/api/money/out', async ({ user, body }) => {
  needUser(user);
  const way = payoutWays.some(([id]) => id === body.way) ? body.way : '';
  const to = cleanText(body.to, 120);
  const cents = Math.round(Number(body.cents));
  if (!payoutOk(way, to)) fail(400, 'Проверь адрес: он не подходит к этому способу');
  if (!(cents >= MONEY_OUT_MIN)) fail(400, `Вывод — от ${centsText(MONEY_OUT_MIN)}`);
  const request = money.askOut(user, cents, way, admin.seal(to), to.slice(-4));
  if (!request) fail(409, `Сейчас можно вывести ${centsText(money.wallet(user).canOut)}`);
  await db.flush();
  for (const person of Object.values(D.users)) if (admin.isAdmin(person)) moneyNotice(person.id, `Заявка на вывод · ${centsText(cents)} · @${user.handle}`, '', '/#/admin/money');
  return { ...wallet(user), history: money.history(user), outs: money.outsOf(user) };
});

on('DELETE', '/api/money/out/:id', async ({ user, params }) => {
  needUser(user);
  const request = D.payouts[params.id];
  if (request?.userId !== user.id) fail(404, 'Заявка не найдена');
  if (!money.settle(request, 'canceled', '')) fail(409, 'Заявка уже закрыта');
  await db.flush();
  return { ...wallet(user), history: money.history(user), outs: money.outsOf(user) };
});

/* Shares: a per cent of the game's income for work, agreed by both. Not for sale, and not a right to the game. */

// Everyone sees who works for a share; the per cents only the author and those who have one.
function sharesView(project, meId) {
  const shares = project.shares || [];
  const inside = Boolean(meId && (project.ownerId === meId || shares.some(share => share.userId === meId)));
  return shares.filter(share => share.state === 'agreed' || project.ownerId === meId || share.userId === meId)
    .map(share => ({ ...(inside ? { id: share.id, percent: share.percent, state: share.state, at: share.agreedAt || share.at } : {}), ...personRef(share.userId), role: share.role, ...(share.userId === meId ? { mine: true } : {}) }));
}

on('POST', '/api/projects/:id/shares', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (!moneyOpen(user)) fail(403, 'Доли скоро откроются для всех');
  const person = userByHandle(String(body.handle || '').replace(/^@/, '').trim());
  const percent = Math.round(Number(body.percent));
  const role = cleanText(body.role, 60);
  if (!person || person.demo) fail(404, 'Нет такого человека');
  if (person.id === user.id) fail(400, 'Остальное и так твоё');
  if (blockedEither(user.id, person.id)) fail(403, 'Этому человеку нельзя предложить долю');
  if (!role) fail(400, 'Напиши, за какую работу доля');
  if (!(percent >= 1 && percent <= SHARES_MAX)) fail(400, `Доля — от 1 до ${SHARES_MAX}%`);
  const shares = project.shares || [];
  if (shares.some(share => share.userId === person.id)) fail(409, 'У этого человека уже есть доля или предложение');
  if (sharesTaken(shares) + percent > SHARES_MAX) fail(400, `У автора всегда остаётся не меньше ${100 - SHARES_MAX}%`);
  project.shares = [...shares, { id: `sh-${randomUUID().slice(0, 13)}`, userId: person.id, percent, role, state: 'offered', at: Date.now() }];
  await db.flush();
  moneyNotice(person.id, `@${user.handle} предлагает долю ${percent}% в «${project.title}» · ${role}`, project.id, `/#/project/${project.id}`);
  return { project: projectView(project, user.id) };
});

// The person answers; an agreed share is left by its holder, an offer may be taken back by the author.
on('POST', '/api/projects/:id/shares/:sid', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  const share = (project.shares || []).find(item => item.id === params.sid);
  const own = project.ownerId === user.id;
  if (!share || (!own && share.userId !== user.id)) fail(404, 'Доля не найдена');
  if (body.accept === true) {
    if (own || share.state !== 'offered') fail(409, 'Предложение уже закрыто');
    Object.assign(share, { state: 'agreed', agreedAt: Date.now() });
    moneyNotice(project.ownerId, `@${user.handle} берёт долю ${share.percent}% в «${project.title}»`, project.id, `/#/project/${project.id}`);
  } else {
    if (own && share.state === 'agreed') fail(409, 'Согласованную долю может убрать только её владелец');
    project.shares = project.shares.filter(item => item !== share);
    if (!own) moneyNotice(project.ownerId, share.state === 'agreed' ? `@${user.handle} выходит из доли в «${project.title}»` : `@${user.handle} отказывается от доли в «${project.title}»`, project.id, `/#/project/${project.id}`);
  }
  await db.flush();
  liveSync.project(project.id, [project.ownerId, share.userId]);
  return { project: projectView(project, user.id) };
});

on('POST', '/api/projects/:id/shares-pay', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const cents = Math.round(Number(body.cents));
  if (!(cents >= 100 && cents <= 1e8)) fail(400, 'Укажи доход игры в долларах');
  const result = money.payShares(user, project, cents, cleanText(body.note, 80));
  if (result.error === 'empty') fail(400, 'Пока никто не согласился на долю');
  if (result.error) fail(402, `Нужно ${centsText(result.total)}, в фонде ${centsText(money.wallet(user).free)}`);
  await db.flush();
  for (const part of result.parts) moneyNotice(part.userId, `Твоя доля от «${project.title}» · +${centsText(part.cents)}`, project.id);
  return { project: projectView(project, user.id), ...wallet(user), paid: result.parts.length, total: result.total };
});

/* The admin's side: requests to send by hand, income from Steam, money that came by an invoice */

function adminMoney() {
  const day = 864e5;
  const now = Date.now();
  const view = request => {
    const person = D.users[request.userId];
    // Where this money came from: a payer who put it in days ago with a card may still call it back.
    const from = new Map();
    for (const line of D.ledger) {
      if (line.to !== request.userId || !['task', 'bug', 'share', 'income'].includes(line.kind)) continue;
      const entry = from.get(line.from || '') || { handle: D.users[line.from]?.handle || '', cents: 0 };
      entry.cents += line.cents;
      from.set(line.from || '', entry);
    }
    const sources = [...from].map(([id, entry]) => {
      const last = D.ledger.filter(line => line.kind === 'deposit' && line.to === id).at(-1);
      return { ...entry, days: last ? Math.floor((now - last.at) / day) : -1 };
    }).sort((left, right) => right.cents - left.cents).slice(0, 5);
    return { id: request.id, cents: request.cents, way: request.way, to: request.to ? admin.unseal(request.to) : '', tail: request.tail, state: request.state, at: request.at, doneAt: request.doneAt || 0, note: request.note || '', handle: person?.handle || '', name: person?.name || '', since: person?.createdAt || 0, sources };
  };
  const all = Object.values(D.payouts).sort((left, right) => right.at - left.at);
  return {
    open: admin.featureOn('money'), totals: money.totals(),
    waiting: all.filter(item => item.state === 'waiting').reverse().map(view), done: all.filter(item => item.state !== 'waiting').slice(0, 20).map(view),
    games: D.projects.filter(project => (project.shares || []).some(share => share.state === 'agreed')).map(project => ({ id: project.id, title: project.title, handle: D.users[project.ownerId]?.handle || '', percent: sharesTaken(project.shares.filter(share => share.state === 'agreed')) }))
  };
}

on('GET', '/api/admin/money', async ({ user }) => { needAdmin(user); return adminMoney(); });

on('POST', '/api/admin/money/out/:id', async ({ user, params, body }) => {
  needAdmin(user);
  const request = D.payouts[params.id];
  const note = cleanText(body.note, 200);
  if (!request) fail(404, 'Заявка не найдена');
  if (body.paid !== true && !note) fail(400, 'Напиши человеку, почему вывод не прошёл');
  if (!money.settle(request, body.paid === true ? 'paid' : 'declined', note, user.id)) fail(409, 'Заявка уже закрыта');
  admin.record(user, `Вывод ${centsText(request.cents)} для @${D.users[request.userId]?.handle || ''}: ${request.state === 'paid' ? 'отправлен' : 'отклонён'}`);
  await db.flush();
  moneyNotice(request.userId, request.state === 'paid' ? `Деньги отправлены · ${centsText(request.cents)}${note ? ` · ${note}` : ''}` : `Вывод не прошёл, ${centsText(request.cents)} снова у тебя · ${note}`);
  return adminMoney();
});

on('POST', '/api/admin/money/deposit', async ({ user, body }) => {
  needAdmin(user);
  const target = userByHandle(String(body.handle || '').replace(/^@/, '').trim());
  const cents = Math.round(Number(body.cents));
  if (!target || target.demo) fail(404, 'Нет такого человека');
  if (!(cents >= 100 && cents <= 1e7)) fail(400, 'Сумма — от $1');
  money.deposit(target, cents, `hand-${randomUUID().slice(0, 8)}`, user.id);
  admin.record(user, `Фонд @${target.handle}: +${centsText(cents)}`);
  await db.flush();
  moneyNotice(target.id, `Фонд для наград пополнен · +${centsText(cents)}`, '', '/#/earn/author');
  return adminMoney();
});

on('POST', '/api/admin/money/income', async ({ user, body }) => {
  needAdmin(user);
  const project = requireProject(String(body.project || ''));
  const cents = Math.round(Number(body.cents));
  if (!(cents >= 100 && cents <= 1e8)) fail(400, 'Сумма — от $1');
  const parts = money.income(project, cents, cleanText(body.note, 80), user.id);
  admin.record(user, `Доход «${project.title}»: ${centsText(cents)} на ${parts.length}`);
  await db.flush();
  for (const part of parts) moneyNotice(part.userId, `Доход от «${project.title}» · +${centsText(part.cents)}`, project.id);
  return adminMoney();
});

on('POST', '/api/projects/:id/playtest/report', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  const test = project.playtest;
  const tester = test?.testers?.find(item => item.userId === user.id);
  if (!test || !tester) fail(403, 'Сначала возьми тест-задание');
  if (test.open === false) fail(400, 'Автор уже закрыл набор тестеров');
  if (!commentLimit(user.id)) fail(429, 'Слишком часто, подожди немного');
  const results = cleanTestResults(body.results, test.steps);
  if (!results.some(item => item.ok !== null)) fail(400, 'Отметь хотя бы один шаг');
  const images = (Array.isArray(body.images) ? body.images : []).slice(0, 4).map(url => ownedUpload(url, user, 'image').url);
  const note = cleanText(body.text, 1200);
  const platform = cleanText(body.platform, 60);
  // The public comment is a preview. A dispute may turn on the very last step.
  const fullReport = testReportText(test, results, note, { platform, full: true });
  const text = fullReport.slice(0, 2400);
  const tally = testTally(results);
  const previous = project.comments.find(comment => comment.id === tester.reportId);
  const record = D.testCases[tester.reportId];
  if (record && (!previous || ['appealed', 'denied'].includes(record.state))) fail(409, 'Изменение этого отчёта недоступно');
  // Keep the report id, its replies, and any task referring to it. A paid seat cannot earn twice.
  if (tester.paid || previous?.bountyPaid || previous?.accepted || previous?.resolved) fail(409, 'Принятый отчёт уже нельзя изменить');
  const comment = { id: randomUUID(), userId: user.id, text, createdAt: Date.now(), likes: [], label: tally.failed ? 'bug' : 'review', test: { id: test.id, title: test.title, results, note, platform }, ...(images.length ? { images } : {}) };
  if (previous) {
    delete previous.reviewReason;
    Object.assign(previous, { text, label: comment.label, test: comment.test, images, editedAt: Math.max(comment.createdAt, (previous.editedAt || previous.createdAt) + 1) });
    comment.id = previous.id;
  } else project.comments.push(comment);
  Object.assign(tester, { reportId: comment.id, reportedAt: comment.createdAt });
  if (test.funded && test.bounty) {
    D.testCases[comment.id] = submittedCase(project, previous || comment, comment.createdAt, fullReport);
    await db.flush();
  } else db.save();
  notifier.notify(project.ownerId, { type: 'test-report', actorId: user.id, projectId: project.id, snippet: tally.failed ? `не прошло ${tally.failed} из ${tally.total}` : `всё прошло: ${tally.passed} из ${tally.total}`, url: `/#/project/${project.id}` });
  return { project: projectView(project, user.id), comment: comment.id };
});

// The author asks someone from the comments to test: a notice with the task, nothing more.
on('POST', '/api/projects/:id/playtest/invite', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (!project.playtest || project.playtest.open === false) fail(400, 'Сначала создай тест-задание');
  const target = userByHandle(String(body.handle || '').replace(/^@/, '')) || fail(404, 'Пользователь не найден');
  if (target.id === user.id) fail(400, 'Это ты');
  if (blockedEither(user.id, target.id)) fail(403, 'Нельзя позвать этого человека');
  project.playtest.invited ||= [];
  if (project.playtest.invited.includes(target.id)) return { ok: true, again: true };
  project.playtest.invited.push(target.id);
  db.save();
  notifier.notify(target.id, { type: 'tester-invite', actorId: user.id, projectId: project.id, snippet: project.playtest.title, url: `/#/project/${project.id}` });
  return { ok: true };
});

// One verification by the original reporter per release. No sparks change hands here.
on('POST', '/api/projects/:id/comments/:cid/retest', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  const comment = requireComment(project, params.cid);
  if (comment.userId !== user.id || user.id === project.ownerId) fail(403, 'Только автор отзыва может проверить исправление');
  if (!comment.resolved || body.updateId !== comment.resolved || !project.updates?.some(item => item.id === comment.resolved)) {
    fail(409, 'Обновление изменилось. Открой проект ещё раз');
  }
  if (!['verified', 'repeated'].includes(body.state)) fail(400, 'Выбери результат проверки');
  if (!comment.retest) {
    comment.retest = { updateId: comment.resolved, state: body.state, at: Date.now() };
    db.save();
    notifier.notify(project.ownerId, { type: 'retest', actorId: user.id, projectId: project.id,
      snippet: body.state === 'verified' ? 'Исправлено' : 'Повторяется', url: `/#/project/${project.id}` });
  } else if (comment.retest.state !== body.state) fail(409, 'Проверка этой версии уже записана');
  return { project: projectView(project, user.id) };
});

// The person who wrote a comment says what it is.
on('POST', '/api/projects/:id/comments/:cid/label', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  const comment = requireComment(project, params.cid);
  if (comment.userId !== user.id && project.ownerId !== user.id) fail(403, 'Пометить может автор комментария или проекта');
  const label = cleanLabel(body.label);
  if (label) comment.label = label;
  else delete comment.label;
  db.save();
  return { project: projectView(project, user.id) };
});

// The AI reads the project (post, README, files, the thread) and turns a comment into a task. Open to
// every author; without Plus a day's number of AI write-ups is limited, past it the task comes from the
// template (the same facts, without the AI's reading of them).
const freePrompts = limiter(Number(process.env.PROMPT_FREE_DAY ?? 20), 24 * 60 * 60 * 1000);
on('POST', '/api/projects/:id/comments/:cid/prompt', async ({ user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const comment = requireComment(project, params.cid);
  const { workspace, device } = linkedWorkspace(project, user);
  const rootId = comment.replyTo || comment.id;
  const thread = project.comments.filter(item => !item.hidden && (item.id === rootId || item.replyTo === rootId))
    .map(item => ({ ...item, ...personRef(item.userId, item.name), byAuthor: item.userId === project.ownerId }));
  let files = [];
  let readme = '';
  if (agentStreams.has(device?.id)) {
    try { files = ((await callAgent(device, 'tree', { workspaceKey: workspace.key }, 8000))?.entries || []).filter(entry => !entry.path.includes('/')).map(entry => entry.dir ? `${entry.path}/` : entry.path); } catch {}
    for (const path of ['README.md', 'readme.md', 'README.ru.md', 'README.txt']) {
      try {
        const file = await callAgent(device, 'read', { workspaceKey: workspace.key, path }, 8000);
        if (file?.content) { readme = file.content; break; }
      } catch {}
    }
  }
  const view = { ...comment, ...personRef(comment.userId, comment.name), kind: commentKind(comment) };
  const plain = promptFromComment(project, view, { thread, files, readme });
  const material = `${plain}\n\nREADME целиком:\n${String(readme).slice(0, 8000)}\n\nОписание поста:\n${String(project.description || '').slice(0, 3000)}`;
  const allowed = hasPlus(user) || freePrompts(user.id);
  const written = allowed ? await aiCommentPrompt(process.env, material, user.lang) : null;
  return { prompt: written?.prompt || plain, title: written?.title || '', source: written ? 'ai' : 'template', limited: !allowed, context: { files: files.length, readme: Boolean(readme), thread: thread.length } };
});

/* One project across the feed, ИИ-мир and Steam */

function requireOwnProject(id, user) {
  const project = requireProject(id);
  if (project.ownerId !== user.id) fail(403, 'Это может только автор проекта');
  return project;
}

function linkedWorkspace(project, user) {
  if (!project.workspaceId || !D.workspaces[project.workspaceId]) fail(409, 'Сначала свяжи проект с папкой в ИИ-мире');
  return requireWorkspace(project.workspaceId, user, 'run');
}

on('POST', '/api/projects/:id/link', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const id = String(body.workspaceId || '');
  if (id) {
    const workspace = D.workspaces[id] || fail(404, 'Папка не найдена');
    if (roleFor(workspace, user.id) !== 'owner') fail(403, 'Связать можно только свою папку');
  }
  project.workspaceId = id;
  if (!id) delete project.repo;
  db.save();
  return { project: projectView(project, user.id) };
});

// A player's comment, or the whole discussion, becomes a task for the AI on the author's computer.
on('POST', '/api/projects/:id/comments/:cid/task', async ({ request, user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const comment = requireComment(project, params.cid);
  const { workspace } = linkedWorkspace(project, user);
  const name = personRef(comment.userId, comment.name);
  const prompt = cleanText(body.prompt, 8000) || taskFromComment(project, { ...comment, handle: name.handle, name: name.name });
  const task = createTask(user, workspace.id, { prompt: promptWithReplays(prompt, replaysOf([comment]), request), mode: body.mode === 'read' ? 'read' : 'edit' }, { projectId: project.id, feedback: [comment.id] });
  comment.taskId = task.id;
  if (comment.userId && comment.userId !== user.id && !comment.taskedAt) {
    comment.taskedAt = Date.now();
    notifier.notify(comment.userId, { type: 'tasked', actorId: user.id, projectId: project.id, snippet: comment.text || '', url: `/#/project/${project.id}` });
  }
  db.save();
  return { task, workspaceId: workspace.id, project: projectView(project, user.id) };
});

on('POST', '/api/projects/:id/feedback-task', async ({ request, user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const { workspace } = linkedWorkspace(project, user);
  const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 40));
  const chosen = project.comments.filter(comment => ids.has(comment.id) && !comment.hidden && comment.userId !== user.id);
  if (!chosen.length) fail(400, 'Выбери отзывы игроков');
  const view = chosen.map(comment => ({ ...comment, ...personRef(comment.userId, comment.name), kind: commentKind(comment) }));
  const prompt = cleanText(body.prompt, 8000) || taskFromFeedback(project, view);
  const task = createTask(user, workspace.id, { prompt: promptWithReplays(prompt, replaysOf(chosen), request), mode: body.mode === 'read' ? 'read' : 'edit' }, { projectId: project.id, feedback: chosen.map(comment => comment.id) });
  for (const comment of chosen) {
    comment.taskId = task.id;
    if (comment.userId && !comment.taskedAt) {
      comment.taskedAt = Date.now();
      notifier.notify(comment.userId, { type: 'tasked', actorId: user.id, projectId: project.id, snippet: comment.text || '', url: `/#/project/${project.id}` });
    }
  }
  db.save();
  return { task, workspaceId: workspace.id, project: projectView(project, user.id) };
});

// The AI sorts the post's comments for its author: which models can do it, how far a run has got, and a new
// run with the model the author picked (only new comments, or all of them again with `all`).
on('GET', '/api/projects/:id/triage', async ({ request, user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const free = triage.siteOption(user);
  return {
    models: [...(free ? [free] : []), ...cloud.siteModels(user, clientIp(request))],
    job: triage.jobOf(project.id), last: project.triage || null,
    pending: triageCandidates(project).length, total: triageCandidates(project, true).length
  };
});

on('POST', '/api/projects/:id/triage', async ({ request, user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const provider = String(body.provider || '');
  const model = /^[\w.:\/@-]{0,100}$/.test(String(body.model || '')) ? String(body.model || '') : '';
  if (provider !== 'site') {
    const option = cloud.siteModels(user, clientIp(request)).find(item => item.provider === provider) || fail(400, 'Такой модели нет');
    if (!option.ok) fail(403, option.why || 'Эта модель сейчас недоступна');
  }
  return { job: triage.start(project, user, clientIp(request), { provider, model, all: body.all === true }) };
});

// A web build through the agent: it builds the demo and publishes it where the project is set up.
on('POST', '/api/projects/:id/demo-task', async ({ request, user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const { workspace, device } = linkedWorkspace(project, user);
  const mode = MODES.indexOf(device?.allow || 'edit') >= 2 ? 'full' : 'edit';
  const task = createTask(user, workspace.id, { prompt: demoTaskPrompt(project, siteOrigin(request)), mode }, { projectId: project.id, purpose: 'demo' });
  db.save();
  return { task, workspaceId: workspace.id };
});

on('POST', '/api/projects/:id/demo', async ({ request, user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  if (body.dismiss) {
    delete project.demoDraft;
    db.save();
    return { project: projectView(project, user.id) };
  }
  applyDemo(project, cleanDemoUrl(body.url) || fail(400, 'Нужна ссылка https:// на веб-версию'), user, request);
  return { project: projectView(project, user.id) };
});

function applyDemo(project, url, user, request) {
  const changed = project.demo !== url;
  project.demo = url;
  delete project.demoBlocked;
  delete project.demoDraft;
  checkDemo(project, request);
  if (changed) for (const id of project.watchers || []) notifier.notify(id, { type: 'update', actorId: user.id, projectId: project.id, snippet: 'новая версия демо — можно играть в браузере', url: `/#/project/${project.id}` });
  db.save();
}

on('POST', '/api/projects/:id/digest-task', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const { workspace } = linkedWorkspace(project, user);
  const comments = project.comments.filter(comment => !comment.hidden && comment.userId !== user.id);
  if (!comments.length) fail(400, 'Пока нечего разбирать');
  const digest = project.digest || commentDigest(comments);
  const task = createTask(user, workspace.id, { prompt: taskFromDigest(project, digest, comments), mode: body.mode === 'edit' ? 'edit' : 'read' }, { projectId: project.id });
  db.save();
  return { task, workspaceId: workspace.id };
});

// What the repository already has for a Steam release, from the file list on the author's computer.
on('POST', '/api/projects/:id/repo-check', async ({ user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const { workspace, device } = linkedWorkspace(project, user);
  const tree = await callAgent(device, 'tree', { workspaceKey: workspace.key });
  project.repo = { ...repoChecks(tree?.entries), at: Date.now() };
  db.save();
  return { project: projectView(project, user.id) };
});

// Texts for the Steam page: Claude writes them from the post and the README when a key is set,
// otherwise they are put together from what the post already says.
on('POST', '/api/projects/:id/steam-texts', async ({ user, params }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  let readme = '';
  if (project.workspaceId && D.workspaces[project.workspaceId]) {
    try {
      const { workspace, device } = requireWorkspace(project.workspaceId, user);
      for (const path of ['README.md', 'readme.md', 'README.ru.md', 'README.txt', 'README']) {
        try {
          const file = await callAgent(device, 'read', { workspaceKey: workspace.key, path }, 8000);
          if (file?.content) { readme = file.content; break; }
        } catch { if (!agentStreams.has(device?.id)) break; }
      }
    } catch {}
  }
  const pageText = (project.page || []).map(block => [block.text, ...(block.items || [])].filter(Boolean).join('\n')).join('\n\n');
  const written = await aiSteamTexts(process.env, { ...project, text: `${project.description || ''}\n${pageText}` }, readme, user.lang);
  if (written) return { ...written, source: 'ai', readme: Boolean(readme) };
  const paragraphs = [project.description, ...(project.page || []).filter(block => block.type === 'text').map(block => block.text)].filter(Boolean).slice(0, 4);
  const features = (project.page || []).filter(block => block.type === 'list').flatMap(block => block.items).slice(0, 8);
  return { short: clip(project.summary, 300), about: paragraphs.length ? paragraphs : [project.summary], features, tags: (project.tags || []).filter(tag => tag !== 'Новый проект'), source: 'post', readme: Boolean(readme) };
});

// The Steam status of a project. "Скоро" and "Вышла" tell the people who follow it; the release day
// comes with a free day of promotion. The same happens when the author sets it and when the publisher moves the
// application there.
function steamStatusChanged(project, before, actorId) {
  const status = project.steam?.status || 'none';
  if (status !== before && (status === 'coming' || status === 'released')) {
    const snippet = status === 'released' ? 'вышла в Steam' : 'скоро в Steam — добавь в желаемое';
    for (const id of project.watchers || []) notifier.notify(id, { type: 'steam', actorId, projectId: project.id, snippet, url: `/#/project/${project.id}` });
  }
  if (status === 'released' && !project.releaseBoost) {
    const now = Date.now();
    project.releaseBoost = now;
    if (!D.promotions.some(item => item.projectId === project.id && promotionLive(item))) {
      D.promotions.push({ id: `ad-${randomUUID().slice(0, 12)}`, projectId: project.id, ownerId: project.ownerId, plan: 'day', days: 1, impressions: 300, shown: 0, clicks: 0, status: 'active', gift: 'release', createdAt: now, startsAt: now, endsAt: now + 864e5 });
    }
  }
}

on('POST', '/api/projects/:id/steam', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const before = project.steam?.status || 'none';
  project.steam = cleanSteam({ ...body, price: undefined }, project.steam); // the price comes from Steam only
  const status = project.steam.status;
  steamStatusChanged(project, before, user.id);
  db.save();
  return { project: projectView(project, user.id), releaseBoost: status === 'released' && project.releaseBoost && Date.now() - project.releaseBoost < 5000 };
});

/* Project updates: a devlog in episodes, and people who follow one project */

on('POST', '/api/projects/:id/updates', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Обновления пишет только автор');
  const title = cleanText(body.title, 100);
  if (!title) fail(400, 'Нужен заголовок обновления');
  const image = body.image ? ownedUpload(body.image, user, 'image').url : '';
  const capsule = body.capsule ? ownedUpload(body.capsule, user, 'image').url : '';
  const taskId = typeof body.taskId === 'string' && D.tasks[body.taskId]?.workspaceId === project.workspaceId ? body.taskId : '';
  addProjectUpdate(project, user, { title, text: body.text, version: body.version, kind: body.kind, image, capsule, taskId, blocks: body.blocks,
    feedbackIds: Array.isArray(body.feedbackIds) ? body.feedbackIds.slice(0, 40) : null });
  return { project: projectView(project, user.id) };
});

// An optional transfer from the author, separate from playtest holds and dotop's AI bonus.
// Only the author picks recipients. A client supplies comment ids, never target balances or user ids.
on('POST', '/api/projects/:id/updates/:uid/rewards', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  const update = project.updates?.find(item => item.id === params.uid) || fail(404, 'Обновление не найдено');
  if (update.split) fail(409, 'Награды за это обновление уже распределены');
  const ids = body.comments;
  const split = Array.isArray(ids) && releaseSplit(body.budget, ids.length);
  if (!split) fail(400, `Выбери до 40 участников и укажи от одной искры на человека до ${GIFT_CUSTOM_MAX} искр всего`);
  const recipients = new Map();
  for (const id of ids) {
    const comment = requireComment(project, id);
    const recipient = D.users[comment.userId];
    if (!recipient || recipient.id === user.id || blockedEither(user.id, recipient.id) ||
        comment.resolved !== update.id || comment.retest?.state === 'repeated' || comment.releaseBonus) {
      fail(409, 'Выбери актуальные исправления других участников этого обновления');
    }
    if (recipients.has(recipient.id)) fail(400, 'На одного участника можно выбрать только один отзыв');
    recipients.set(recipient.id, { recipient, comment });
  }
  if (wallet(user).sparks < split.spent) fail(409, 'Недостаточно свободных искр. Резерв за тесты нельзя потратить на бонусы');
  // Validate the entire batch before the first debit. Set the receipt before yielding to another request.
  const at = Date.now();
  update.split = { ...split, at };
  spendSparks(user, split.spent, `За исправления · «${project.title}» · ${update.title}`);
  for (const { recipient, comment } of recipients.values()) {
    comment.releaseBonus = { amount: split.each, at, updateId: update.id };
    recipient.sparks = (recipient.sparks || 0) + split.each;
    recipient.sparkLog = [{ amount: split.each, label: `Бонус автора за отзыв · «${project.title}» · ${update.title}`, at }, ...(recipient.sparkLog || [])].slice(0, 30);
  }
  await db.flush();
  for (const { recipient } of recipients.values()) {
    notifier.notify(recipient.id, { type: 'release-bonus', actorId: user.id, projectId: project.id,
      snippet: String(split.each), url: `/#/project/${project.id}/update/${update.id}` });
  }
  return { project: projectView(project, user.id), split: update.split, ...wallet(user), sparkLog: user.sparkLog };
});

// The author edits an update, including the one the AI wrote in ИИ-мир: fields left out stay as they are.
on('PATCH', '/api/projects/:id/updates/:uid', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Обновления правит только автор');
  const update = (project.updates || []).find(item => item.id === params.uid) || fail(404, 'Обновления нет');
  if (body.title !== undefined) {
    const title = cleanText(body.title, 100);
    if (!title) fail(400, 'Нужен заголовок обновления');
    update.title = title;
  }
  if (body.version !== undefined) update.version = cleanText(body.version, 24);
  if (body.kind !== undefined) update.kind = cleanUpdateKind(body.kind);
  if (body.image !== undefined) {
    const image = body.image ? ownedUpload(body.image, user, 'image').url : '';
    if (image) update.image = image;
    else delete update.image;
  }
  if (body.capsule !== undefined) setCapsule(update, body.capsule, user);
  if (body.blocks !== undefined) {
    const blocks = cleanUpdateBlocks(body.blocks, block => { try { return ownedUpload(block.url, user, 'image'); } catch { return null; } });
    if (blocks.length) {
      update.blocks = blocks;
      // An update in blocks keeps its pictures in them: the old single picture goes.
      delete update.image;
    } else delete update.blocks;
  }
  if (body.text !== undefined) update.text = cleanText(body.text, 2000);
  else if (body.blocks !== undefined) update.text = update.blocks?.length ? updateTextFromBlocks(update.blocks) : '';
  if (!update.text && update.blocks?.length) update.text = updateTextFromBlocks(update.blocks);
  update.editedAt = Date.now();
  db.save();
  return { project: projectView(project, user.id) };
});

// The capsule of an update: the author's own upload, or '' / null to take it off.
function setCapsule(update, value, owner) {
  const url = value ? ownedUpload(String(value), owner, 'image').url : '';
  if (url) update.capsule = url;
  else delete update.capsule;
}

// The AI names the capsule the agent uploaded; a picture that is not the author's is left out, not refused.
function agentCapsule(value, owner) {
  if (!value) return '';
  try { return ownedUpload(String(value), owner, 'image').url; } catch { return ''; }
}

// One update of a post: from the author's form or from a finished AI task. Feedback the task worked on is
// marked as shipped and everyone who follows the project hears about it. The AI writes an
// update in blocks — headings, text, pictures, lists, quotes, buttons — cleaned exactly like the page.
function addProjectUpdate(project, user, { title, feedbackIds = null, text = '', version = '', kind = '', image = '', capsule = '', taskId = '', blocks = [], fromAi = false }) {
  const clean = cleanUpdateBlocks(blocks, block => { try { return ownedUpload(block.url, user, 'image'); } catch { return null; } });
  const plain = cleanText(text, 2000) || (clean.length ? updateTextFromBlocks(clean) : '');
  // The capsule is only the one the author picked; a picture inside the update never becomes it.
  const update = { id: randomUUID().slice(0, 12), kind: cleanUpdateKind(kind), title: cleanText(title, 100) || 'Обновление', text: plain, version: cleanText(version, 24), ...(capsule ? { capsule } : {}), ...(image && !clean.length ? { image } : {}), ...(clean.length ? { blocks: clean } : {}), ...(taskId ? { taskId } : {}), ...(fromAi ? { fromAi: true } : {}), createdAt: Date.now() };
  project.updates = [update, ...(project.updates || [])].slice(0, 50);
  project.lastUpdateAt = update.createdAt;
  // A version shows in the feed once it has something of its own.
  if (project.forkPending) delete project.forkPending;
  const selected = feedbackIds && new Set(feedbackIds);
  const task = taskId && D.tasks[taskId];
  if (task || selected?.size) {
    const fromTask = new Set(task?.feedback || []);
    for (const comment of project.comments) {
      if (comment.hidden || !comment.userId || comment.userId === user.id || blockedEither(user.id, comment.userId)) continue;
      const linked = task && (comment.taskId === taskId || fromTask.has(comment.id));
      if (selected ? !selected.has(comment.id) : !linked) continue;
      if (comment.resolved) {
        if (comment.retest?.state !== 'repeated') continue;
        comment.retestHistory = [...(comment.retestHistory || []), comment.retest].slice(-50);
        delete comment.retest;
      }
      comment.resolved = update.id;
      // Only work already linked to this task can earn the AI bonus. A manual
      // release or a retest must never mint an additional reward.
      const earned = linked && !comment.fixSparks && !comment.retestHistory &&
        awardSparks(comment.userId, 'fixed', comment.id, user.id);
      if (earned) comment.fixSparks = sparkRules.fixed.amount;
      notifier.notify(comment.userId, { type: earned ? 'fixed' : 'check-fix', actorId: user.id,
        projectId: project.id, snippet: update.title, url: `/#/project/${project.id}` });
    }
  }
  if (task) {
    // Direct messages the task was made from count the same as comments.
    const fromMessages = new Set(D.tasks[taskId].messages || []);
    for (const message of D.messages) {
      if (message.resolved || !(message.taskId === taskId || fromMessages.has(message.id)) || message.to !== user.id) continue;
      message.resolved = update.id;
      if (awardSparks(message.from, 'fixed', `dm:${message.id}`, user.id)) {
        notifier.notify(message.from, { type: 'fixed', actorId: user.id, projectId: project.id, snippet: update.title, url: `/#/project/${project.id}` });
      }
    }
  }
  db.save();
  // A major update is news of its own: its mark goes into the notification, which opens its page.
  const label = update.kind === 'major' || update.kind === 'patch' ? `${updateKinds[update.kind].label}: ` : '';
  const where = update.kind === 'major' ? `/#/project/${project.id}/update/${update.id}` : `/#/project/${project.id}`;
  for (const id of project.watchers || []) notifier.notify(id, { type: 'update', actorId: user.id, projectId: project.id, snippet: `${label}${update.version ? `${update.version} · ${update.title}` : update.title}`, url: where });
  return update;
}

// A finished task with «В обновления поста»: the request, the agent's answer and the commits made during the
// task become an update. A task that changed nothing (no new commits, no edited files) publishes nothing.
async function publishTaskUpdate(task) {
  if (task.publishedUpdate) return;
  task.publishedUpdate = 'pending';
  const project = D.projects.find(item => item.id === task.projectId);
  const owner = D.users[task.userId];
  const workspace = D.workspaces[task.workspaceId];
  if (!project || !owner || project.ownerId !== owner.id || project.workspaceId !== task.workspaceId) { task.publishedUpdate = 'skipped'; return; }
  let git = null;
  try { git = await callAgent(D.devices[workspace.deviceId], 'git', { workspaceKey: workspace.key }, 15000); } catch {}
  // Agents from 0.6.0 date their commits; with an older one the update carries the answer alone.
  const log = Array.isArray(git?.log) ? git.log : [];
  const dated = log.length > 0 && log.every(commit => Number(commit.at) > 0);
  const commits = dated ? log.filter(commit => Number(commit.at) * 1000 >= task.createdAt - 60000) : [];
  if (git?.isGit && dated && !commits.length && !(git.files || []).length) {
    task.publishedUpdate = 'nothing';
    notifier.notify(owner.id, { type: 'task-done', actorId: 'prostim', projectId: project.id, snippet: `${task.prompt.split('\n')[0]} — изменений нет, обновление не публиковали`, url: `/#/ai/w/${task.workspaceId}` });
    db.save();
    return;
  }
  const update = addProjectUpdate(project, owner, { ...updateFromTask(task, commits), taskId: task.id });
  task.publishedUpdate = update.id;
  notifier.notify(owner.id, { type: 'update-posted', actorId: 'prostim', projectId: project.id, snippet: update.title, url: `/#/project/${project.id}` });
  db.save();
  if (workspace) pushTo(workspaceAudience(workspace), 'task', { workspaceId: workspace.id, task: taskSummary(task), events: [] });
}

/* Supporting a post: gifts in sparks for everyone to see, a goal, the author's own page for money, investors */

function fundingView(project) {
  const backers = Object.entries(project.backers || {}).sort((left, right) => right[1] - left[1]);
  return {
    ...cleanFunding(project.funding), investors: Boolean(project.seeking?.includes('investment')),
    rewards: cleanFunding(project.funding).rewards.map(reward => ({ ...reward, taken: (project.rewardClaims || []).filter(claim => claim.rewardId === reward.id).length })),
    raised: project.raised || 0, people: backers.length, gifts: (project.gifts || []).length,
    supporters: backers.slice(0, 12).map(([id, amount]) => ({ ...personRef(id), amount })),
    recent: (project.gifts || []).slice(-8).reverse().map(gift => ({ ...personRef(gift.userId), gift: gift.gift, amount: gift.amount, text: gift.text || '', at: gift.at }))
  };
}

const giftLimit = limiter(30, 60 * 60 * 1000);

on('POST', '/api/projects/:id/gift', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  if (project.ownerId === user.id) fail(400, 'Свой проект поддерживать подарками не нужно');
  if (blockedEither(project.ownerId, user.id)) fail(403, 'Автор ограничил общение с тобой');
  const amount = Math.round(Number(body.amount));
  const gift = body.gift === 'custom'
    ? (amount >= 1 && amount <= GIFT_CUSTOM_MAX ? { id: 'custom', label: 'Подарок', price: amount } : fail(400, `Своя сумма — от 1 до ${GIFT_CUSTOM_MAX} искр`))
    : postGifts.find(item => item.id === body.gift) || fail(400, 'Такого подарка нет');
  if (wallet(user).sparks < gift.price) fail(403, `Нужно ${gift.price} искр, у тебя ${wallet(user).sparks}`);
  const rewards = cleanFunding(project.funding).rewards;
  const reward = body.reward ? rewards.find(item => item.id === String(body.reward)) || fail(400, 'Такой награды нет') : null;
  const contact = cleanText(body.contact, 400);
  if (reward) {
    if (gift.price < reward.sparks) fail(400, `Награда «${reward.title}» — от ${reward.sparks} искр`);
    if (reward.limit && (project.rewardClaims || []).filter(claim => claim.rewardId === reward.id).length >= reward.limit) fail(409, `Награды «${reward.title}» больше нет`);
    if (reward.kind === 'physical' && !contact) fail(400, 'Напиши, куда отправить награду: имя, адрес, телефон');
  }
  if (!giftLimit(user.id)) fail(429, 'Много подарков подряд — подожди немного');
  const owner = D.users[project.ownerId] || fail(404, 'Автор не найден');
  const text = cleanText(body.text, GIFT_TEXT);
  spendSparks(user, gift.price, `${gift.label} для «${project.title}»`);
  owner.sparks = (owner.sparks || 0) + gift.price;
  owner.sparkLog = [{ amount: gift.price, label: `${gift.label} от @${user.handle} · «${project.title}»`, at: Date.now() }, ...(owner.sparkLog || [])].slice(0, 30);
  project.backers = { ...(project.backers || {}), [user.id]: (project.backers?.[user.id] || 0) + gift.price };
  project.raised = (project.raised || 0) + gift.price;
  project.gifts = [...(project.gifts || []), { userId: user.id, gift: gift.id, amount: gift.price, ...(text ? { text } : {}), ...(reward ? { reward: reward.id } : {}), at: Date.now() }].slice(-50);
  if (reward) {
    // The claim stays with the post; where to send it goes to the author alone, as a message from the supporter.
    project.rewardClaims = [...(project.rewardClaims || []), { userId: user.id, rewardId: reward.id, amount: gift.price, at: Date.now() }].slice(-2000);
    const lines = [`Поддержал «${project.title}» на ${gift.price} искр и выбрал награду «${reward.title}».`, contact ? `Куда отправить: ${contact}` : '', text];
    D.messages.push({ id: randomUUID(), from: user.id, to: owner.id, text: lines.filter(Boolean).join('\n'), project: project.id, createdAt: Date.now() });
    pushTo([owner.id], 'dm', {});
  }
  db.save();
  notifier.notify(owner.id, { type: 'gift', actorId: user.id, projectId: project.id, snippet: `${gift.label} +${gift.price} искр${reward ? ` · награда «${reward.title}»` : ''}${text ? ` — ${text}` : ''}`, url: `/#/project/${project.id}` });
  return { project: projectView(project, user.id), ...wallet(user), sparkLog: user.sparkLog };
});

// The author's settings: a goal, what it is for, a page for money, and whether investors may write.
on('POST', '/api/projects/:id/funding', async ({ user, params, body }) => {
  needUser(user);
  const project = requireOwnProject(params.id, user);
  project.funding = cleanFunding(body);
  const seeking = (project.seeking || []).filter(item => item !== 'investment');
  project.seeking = project.funding.investors ? [...seeking, 'investment'] : seeking;
  db.save();
  return { project: projectView(project, user.id) };
});

on('DELETE', '/api/projects/:id/updates/:uid', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id) fail(403, 'Удалить может только автор');
  project.updates = (project.updates || []).filter(update => update.id !== params.uid);
  project.lastUpdateAt = project.updates[0]?.createdAt || 0;
  db.save();
  return { project: projectView(project, user.id) };
});

on('POST', '/api/projects/:id/watch', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId === user.id) fail(400, 'Это твой проект');
  project.watchers ||= [];
  const watching = !project.watchers.includes(user.id);
  project.watchers = watching ? [...project.watchers, user.id] : project.watchers.filter(id => id !== user.id);
  analytics.bump(project.id, 'watchers', watching ? 1 : -1);
  db.save();
  return { watching, watchers: project.watchers.length };
});

on('POST', '/api/projects/:id/repost', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  if (project.ownerId === user.id) fail(400, 'Свой проект репостить не нужно — он и так у тебя');
  project.reposts ||= [];
  const reposted = !project.reposts.includes(user.id);
  project.reposts = reposted ? [...project.reposts, user.id] : project.reposts.filter(id => id !== user.id);
  analytics.bump(project.id, 'reposts', reposted ? 1 : -1);
  db.save();
  if (reposted) notifier.notify(project.ownerId, { type: 'repost', actorId: user.id, projectId: project.id, url: `/#/project/${project.id}` });
  return { reposted, project: projectView(project, user.id) };
});

/* Safety: reports and blocks */

const REPORT_HIDE = Math.max(2, Number(process.env.REPORT_HIDE) || 5);
const reportLimit = limiter(20, 60 * 60 * 1000);

on('POST', '/api/reports', async ({ user, body }) => {
  needUser(user);
  if (!reportLimit(user.id)) fail(429, 'Слишком много жалоб подряд');
  const kind = ['project', 'comment', 'user', 'message'].includes(body.kind) ? body.kind : fail(400, 'Непонятно, на что жалоба');
  const reason = reportReasons.some(([key]) => key === body.reason) ? body.reason : fail(400, 'Выбери причину');
  let targetId = '';
  let projectId = '';
  let offenderId = '';
  if (kind === 'project') { const project = requireProject(String(body.id)); targetId = project.id; projectId = project.id; offenderId = project.ownerId; }
  else if (kind === 'comment') { const project = requireProject(String(body.project)); const comment = requireComment(project, String(body.id)); targetId = comment.id; projectId = project.id; offenderId = comment.userId || ''; }
  else if (kind === 'user') { const target = userByHandle(String(body.id)) || fail(404, 'Пользователь не найден'); targetId = target.id; offenderId = target.id; }
  else { const message = D.messages.find(item => item.id === String(body.id) && item.to === user.id) || fail(404, 'Сообщение не найдено'); targetId = message.id; offenderId = message.from; }
  if (offenderId === user.id) fail(400, 'На себя пожаловаться нельзя');
  if (D.reports.some(item => item.reporterId === user.id && item.kind === kind && item.targetId === targetId)) return { ok: true, duplicate: true };
  const report = { id: randomUUID(), kind, targetId, projectId, offenderId, reporterId: user.id, reason, note: cleanText(body.note, 500), at: Date.now(), status: 'open' };
  D.reports.push(report);
  const reporters = new Set(D.reports.filter(item => item.kind === kind && item.targetId === targetId && item.status === 'open').map(item => item.reporterId)).size;
  let hidden = false;
  if (kind === 'project' && reporters >= REPORT_HIDE) { requireProject(projectId).flagged = true; hidden = true; }
  if (kind === 'comment' && reporters >= Math.max(2, REPORT_HIDE - 2)) { requireComment(requireProject(projectId), targetId).hidden = true; hidden = true; }
  db.save();
  if (process.env.REPORTS_EMAIL && mailer.real) {
    const label = reportReasons.find(([key]) => key === reason)[1];
    mailer.send({ to: process.env.REPORTS_EMAIL, subject: `Жалоба: ${label}`, text: `Жалоба на ${kind} ${targetId}${projectId ? ` (проект ${projectId})` : ''}\nПричина: ${label}\n${report.note}\nОт: @${user.handle}\nВсего жалоб на это: ${reporters}${hidden ? ' — скрыто автоматически' : ''}` }).catch(() => {});
  }
  return { ok: true, hidden };
});

/* Reader notes (noteKinds in src/social.js): context readers add to a post, shown to everyone once readers who
   do not depend on the note's writer find it helpful. Who wrote a note is never shown. */

const NOTE_RATER_DAYS = Math.max(0, Number(process.env.NOTE_RATER_DAYS ?? 1));
const NOTE_LIMIT = 30;
const noteLimit = limiter(10, 24 * 3600 * 1000);
const noteRateLimit = limiter(200, 3600 * 1000);

// A rating counts only from someone who does not follow the note's writer (nor is followed by them), is not the
// writer or the post's author, and whose account is older than a day: friends and fresh accounts cannot push a note.
function noteRatings(project, note) {
  const old = Date.now() - NOTE_RATER_DAYS * 864e5;
  return Object.entries(note.ratings || {}).map(([userId, value]) => {
    const rater = D.users[userId];
    const independent = Boolean(rater) && userId !== note.userId && userId !== project.ownerId && !follows(userId, note.userId) && !follows(note.userId, userId) && (rater.createdAt || 0) <= old;
    return { value, independent, fan: follows(userId, project.ownerId) };
  });
}

const noteStatusOf = (project, note) => noteStatus(noteRatings(project, note));

// Shown notes reach everyone; notes still being rated reach signed-in readers, so they can rate them; a note
// rated not helpful stays visible only to its writer. The post carries «made with AI» when readers said so.
function notesView(project, meId) {
  const list = [];
  for (const note of project.notes || []) {
    const status = noteStatusOf(project, note);
    const mine = Boolean(meId && note.userId === meId);
    if (!(status === 'shown' || mine || (status === 'pending' && meId && !blockedEither(meId, note.userId)))) continue;
    const ratings = Object.values(note.ratings || {});
    list.push({ id: note.id, kind: note.kind, text: note.text, source: note.source || '', status, createdAt: note.createdAt, yes: ratings.filter(value => value === 'yes').length, no: ratings.filter(value => value === 'no').length, mine, rated: meId ? note.ratings?.[meId] || '' : '' });
  }
  const order = { shown: 0, pending: 1, hidden: 2 };
  list.sort((left, right) => order[left.status] - order[right.status] || right.yes - left.yes || right.createdAt - left.createdAt);
  return { notes: list, aiByReaders: !project.ai && list.some(note => note.kind === 'ai' && note.status === 'shown') };
}

function requireNote(project, id) {
  return (project.notes || []).find(note => note.id === String(id)) || fail(404, 'Пометка не найдена');
}

on('POST', '/api/projects/:id/notes', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  if (project.ownerId === user.id) fail(400, 'К своему посту пометку не пишут: расскажи об этом в посте или обновлении');
  const kind = noteKinds.some(([key]) => key === body.kind) ? body.kind : fail(400, 'Выбери, о чём пометка');
  const text = cleanText(body.text, 500);
  if (text.length < NOTE_TEXT_MIN) fail(400, 'Опиши подробнее: что не так и откуда это известно');
  const source = body.source ? safeHttpUrl(body.source) || fail(400, 'Ссылка на источник должна начинаться с https://') : '';
  project.notes ||= [];
  if (project.notes.some(note => note.userId === user.id)) fail(409, 'У тебя уже есть пометка к этому посту: её можно удалить и написать заново');
  if (project.notes.length >= NOTE_LIMIT) fail(409, 'К этому посту уже много пометок — оцени те, что есть');
  if (!noteLimit(user.id)) fail(429, 'Слишком много пометок за день');
  project.notes.push({ id: randomUUID().slice(0, 12), userId: user.id, kind, text, ...(source ? { source } : {}), ratings: {}, createdAt: Date.now() });
  db.save();
  return { project: projectView(project, user.id) };
});

// «Полезно» / «Не полезно», or '' to take the rating back. When a note first shows, the author of the post and the
// note's writer hear about it.
on('POST', '/api/projects/:id/notes/:nid/rate', async ({ user, params, body }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  const note = requireNote(project, params.nid);
  if (note.userId === user.id) fail(400, 'Свою пометку не оценивают');
  if (project.ownerId === user.id) fail(403, 'Автор поста не оценивает пометки к нему');
  const value = ['yes', 'no', ''].includes(body.value) ? body.value : fail(400, 'Оценка — «Полезно» или «Не полезно»');
  if (!noteRateLimit(user.id)) fail(429, 'Слишком много оценок подряд');
  note.ratings ||= {};
  if (value) note.ratings[user.id] = value; else delete note.ratings[user.id];
  if (!note.shownAt && noteStatusOf(project, note) === 'shown') {
    note.shownAt = Date.now();
    notifier.notify(project.ownerId, { type: 'note', projectId: project.id, snippet: note.text, url: `/#/project/${project.id}` });
    notifier.notify(note.userId, { type: 'note-shown', projectId: project.id, snippet: note.text, url: `/#/project/${project.id}` });
  }
  db.save();
  return { project: projectView(project, user.id) };
});

on('DELETE', '/api/projects/:id/notes/:nid', async ({ user, params }) => {
  needUser(user);
  const project = requireProject(params.id);
  const note = requireNote(project, params.nid);
  if (note.userId !== user.id && !admin.isAdmin(user)) fail(403, 'Удалить пометку может только тот, кто её написал');
  project.notes = project.notes.filter(item => item !== note);
  db.save();
  return { project: projectView(project, user.id) };
});

on('POST', '/api/users/:handle/block', async ({ user, params }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  if (target.id === user.id || target.official) fail(400, 'Этот аккаунт нельзя заблокировать');
  const list = D.blocks[user.id] || [];
  const blocked = !list.includes(target.id);
  D.blocks[user.id] = blocked ? [...list, target.id] : list.filter(id => id !== target.id);
  if (blocked) {
    D.follows[user.id] = (D.follows[user.id] || []).filter(id => id !== target.id);
    D.follows[target.id] = (D.follows[target.id] || []).filter(id => id !== user.id);
  }
  db.save();
  return { blocked };
});

// First run after sign-up: what the person is into, so the feed does not start from zero.
// The picks become a starting taste that real watching then corrects; chosen authors are followed.
on('POST', '/api/me/onboarding', async ({ user, body }) => {
  needUser(user);
  user.onboarding = false;
  if (body.skip) { db.save(); return { ok: true }; }
  const taste = cleanTaste(D.tastes[user.id]);
  const list = (value, limit) => (Array.isArray(value) ? value : []).map(item => cleanText(item, 40).toLocaleLowerCase('ru')).filter(Boolean).slice(0, limit);
  const categories = list(body.categories, 3).filter(item => ['games', 'apps', 'tools'].includes(item));
  const goals = list(body.goals, 5).filter(item => ['play', 'make', 'team', 'publish', 'apps', 'earn'].includes(item));
  for (const category of categories) taste.weights[`cat:${category}`] = Math.max(taste.weights[`cat:${category}`] || 0, 4);
  for (const tag of list(body.tags, 20)) taste.weights[`tag:${tag}`] = Math.max(taste.weights[`tag:${tag}`] || 0, 3);
  if (goals.includes('make')) taste.weights['cat:tools'] = Math.max(taste.weights['cat:tools'] || 0, 2);
  if (goals.includes('apps')) taste.weights['cat:apps'] = Math.max(taste.weights['cat:apps'] || 0, 2);
  taste.signals = Math.max(taste.signals, 6);
  taste.updatedAt = Date.now();
  D.tastes[user.id] = taste;
  user.goals = goals;
  for (const handle of list(body.follows, 30)) {
    const target = userByHandle(handle);
    if (!target || target.id === user.id || target.official || follows(user.id, target.id) || blockedEither(user.id, target.id)) continue;
    D.follows[user.id] = [...(D.follows[user.id] || []), target.id];
    notifier.notify(target.id, { type: 'follow', actorId: user.id, url: `/#/u/${user.handle}` });
  }
  db.save();
  return { ok: true, taste };
});

// ИИ-мир remembers the account's choices: the mode, the engine of each folder, the model and how hard it thinks.
function cleanAiPrefs(value) {
  const source = value && typeof value === 'object' ? value : {};
  const map = (input, limit) => Object.fromEntries(Object.entries(input && typeof input === 'object' && !Array.isArray(input) ? input : {})
    .filter(([key, item]) => key.length <= 120 && typeof item === 'string' && item.length <= 80).slice(-limit));
  return { mode: ['read', 'edit', 'full'].includes(source.mode) ? source.mode : '', engine: map(source.engine, 80), model: map(source.model, 160), effort: map(source.effort, 160) };
}

on('POST', '/api/me/ai-prefs', async ({ user, body }) => {
  needUser(user);
  D.aiPrefs[user.id] = cleanAiPrefs(body);
  db.save();
  return { aiPrefs: D.aiPrefs[user.id] };
});

on('POST', '/api/me/feed-prefs', async ({ user, body }) => {
  needUser(user);
  D.feedPrefs[user.id] = cleanFeedPrefs(body);
  db.save();
  return { feedPrefs: D.feedPrefs[user.id] };
});

/* Notifications: the in-app list and web push */

on('GET', '/api/notifications', async ({ user }) => {
  needUser(user);
  return { items: notifier.list(user.id), unread: notifier.unread(user.id) };
});

on('POST', '/api/notifications/read', async ({ user }) => {
  needUser(user);
  notifier.markRead(user.id);
  return { unread: 0 };
});

on('POST', '/api/push/subscribe', async ({ request, user, body }) => {
  needUser(user);
  const origin = siteOrigin(request);
  if (!D.secrets.pushSubject && origin.startsWith('https://')) { D.secrets.pushSubject = origin; db.save(); }
  const result = notifier.subscribe(user, body);
  if (result.error) fail(400, result.error);
  return result;
});

on('POST', '/api/push/unsubscribe', async ({ user, body }) => {
  needUser(user);
  return notifier.unsubscribe(user, String(body.endpoint || ''));
});

on('POST', '/api/push/test', async ({ user }) => {
  needUser(user);
  return notifier.test(user);
});

/* Post from a link: a draft from Steam, GitHub, itch.io, stores and sites */

const previewLimit = limiter(30, 10 * 60 * 1000);

on('POST', '/api/link-preview', async ({ user, body }) => {
  needUser(user);
  if (!previewLimit(user.id)) fail(429, 'Слишком часто, подожди немного');
  const url = normalizeUrl(cleanText(body.url, 500)) || fail(400, 'Вставь ссылку на страницу проекта');
  let draft;
  try { draft = await linkDraft(url, process.env); } catch (error) { fail(422, `Не получилось прочитать страницу: ${error.message}`); }
  const polished = await aiPostDraft(process.env, draft, user.lang);
  const { text, ...result } = draft;
  const hasPictures = (result.page || []).some(block => block.type === 'image');
  if (polished) Object.assign(result, { summary: polished.summary || result.summary, page: polished.page.length && !hasPictures ? polished.page : result.page, tags: polished.tags.length ? polished.tags : result.tags, ai: true });
  return { draft: result };
});

// Pictures of a draft come from other sites: the server copies them, so the post keeps working.
on('POST', '/api/uploads/remote', async ({ user, body }) => {
  needUser(user);
  if (!uploadLimit(user.id)) fail(429, 'Слишком много загрузок, подожди немного');
  const url = safeHttpUrl(cleanText(body.url, 1000)) || fail(400, 'Нет ссылки на картинку');
  let file;
  try { file = await safeFetch(url, { env: process.env, accept: 'image/*', maxBytes: uploadLimits.gif, timeout: 10000 }); } catch (error) { fail(422, `Картинка не загрузилась: ${error.message}`); }
  const sniffed = sniffMedia(file.bytes);
  if (!sniffed || sniffed[0] !== 'image') fail(415, 'По ссылке не картинка');
  if (sniffed[1] !== 'gif' && file.bytes.length > uploadLimits.image) fail(413, 'Картинка больше 4 МБ');
  const name = `i-${randomUUID().slice(0, 18)}.${sniffed[1]}`;
  await storeUpload(name, file.bytes);
  D.uploads[name] = { userId: user.id, type: 'image', size: file.bytes.length, createdAt: Date.now() };
  db.save();
  return { url: `/uploads/${name}`, type: 'image' };
});

on('POST', '/api/demo-check', async ({ request, user, body }) => {
  needUser(user);
  const url = cleanDemoUrl(body.url) || fail(400, 'Нужна ссылка https:// на веб-версию');
  return { url, embeddable: await embeddable(url, process.env, siteOrigin(request)) };
});

/* Feed attention: what people watch, skip and come back to */

const feedLimit = limiter(90, 60 * 1000);

function rankingProject(project) {
  return { id: project.id, category: project.category, tags: project.tags || [], handle: D.users[project.ownerId]?.handle || '', media: projectMedia(project) };
}

on('POST', '/api/feed/events', async ({ user, request, body }) => {
  if (!feedLimit(user?.id || clientIp(request))) fail(429, 'Слишком часто');
  const events = Array.isArray(body.events) ? body.events.slice(0, 40) : [];
  const byId = new Map(D.projects.map(project => [project.id, project]));
  const taste = user ? cleanTaste(D.tastes[user.id]) : null;
  const visitor = /^[\w-]{16,64}$/.test(String(body.visitor || '')) ? String(body.visitor) : '';
  const who = isBotAgent(request.headers['user-agent']) ? null : { viewer: user ? `u:${user.id}` : visitor ? `v:${visitor}` : `a:${clientIp(request)}`, ...viewerPlace(request.headers, countryOf(clientIp(request))) };
  let accepted = 0;
  for (const event of events) {
    const type = String(event?.type || '');
    if (type === 'profile') {
      const owner = userByHandle(String(event.handle || ''));
      if (owner && who && owner.id !== user?.id) { analytics.profileView(owner.id, who); accepted += 1; }
      continue;
    }
    const project = byId.get(String(event?.id || ''));
    if (!project || !(type === 'view' || Object.hasOwn(tasteSignals, type))) continue;
    const signal = { type, dwell: Math.max(0, Math.min(600000, Number(event.dwell) || 0)), expected: Math.max(1500, Math.min(60000, Number(event.expected) || 4000)) };
    if (statSignals.includes(type) && project.ownerId !== user?.id) {
      D.feedStats[project.id] = recordStat(cleanStats(D.feedStats[project.id]), signal);
      if (who) analytics.record(project, { ...signal, source: cleanSource(String(event.source || '')) }, who);
    }
    if (taste) recordSignal(taste, rankingProject(project), signal);
    accepted += 1;
  }
  if (taste) D.tastes[user.id] = taste;
  for (const project of new Set(events.map(event => byId.get(String(event?.id || ''))).filter(Boolean))) {
    const quality = projectQuality({ votes: project.votes.length + (project.seedVotes || 0), saves: project.saves.length, comments: project.comments.length }, D.feedStats[project.id]);
    if (publisherShouldNotice(project, quality, { watchers: (project.watchers || []).length, saves: project.saves.length })) {
      project.publisherNoticed = Date.now();
      notifier.notify(project.ownerId, { type: 'publisher', actorId: 'prostim', projectId: project.id, url: `/#/project/${project.id}` });
    }
    const mark = analytics.viewMilestone(project.id, cleanStats(D.feedStats[project.id]).views);
    if (mark) notifier.notify(project.ownerId, { type: 'views', actorId: 'prostim', projectId: project.id, snippet: String(mark), url: `/#/project/${project.id}/stats` });
  }
  if (accepted) db.save();
  return { accepted };
});

/* Statistics: a post's and the account's, for the author */

const postCounts = project => ({ likes: (project.seedVotes || 0) + project.votes.length, saves: project.saves.length, comments: threadComments(project.comments.filter(comment => !comment.hidden)).length, reposts: (project.reposts || []).length, watchers: (project.watchers || []).length });

on('GET', '/api/projects/:id/stats', async ({ user, params, query }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (project.ownerId !== user.id && !admin.isAdmin(user)) fail(403, 'Статистику поста видит только автор');
  const report = analytics.postReport(project, statPeriod(query.get('days')));
  return { stats: { ...report, id: project.id, createdAt: project.createdAt || 0, lifetime: cleanStats(D.feedStats[project.id]), counts: postCounts(project) } };
});

on('GET', '/api/me/stats', async ({ user, query }) => {
  needUser(user);
  const mine = D.projects.filter(project => project.ownerId === user.id);
  const followers = Object.values(D.follows).filter(ids => ids.includes(user.id)).length;
  const report = analytics.accountReport(user.id, mine, statPeriod(query.get('days')), followers);
  const byId = new Map(mine.map(project => [project.id, project]));
  report.posts = report.posts.map(item => {
    const project = byId.get(item.id);
    return { ...item, title: project.title, createdAt: project.createdAt || 0, lifetime: cleanStats(D.feedStats[project.id]), counts: postCounts(project) };
  });
  const lifetime = mine.reduce((sum, project) => { const stats = cleanStats(D.feedStats[project.id]); for (const key of Object.keys(sum)) sum[key] += stats[key]; return sum; }, { impressions: 0, views: 0, completes: 0, dwellMs: 0, opens: 0, shares: 0 });
  const counts = mine.reduce((sum, project) => { const each = postCounts(project); for (const key of Object.keys(sum)) sum[key] += each[key]; return sum; }, { likes: 0, saves: 0, comments: 0, reposts: 0, watchers: 0 });
  return { stats: { ...report, lifetime, counts } };
});

on('DELETE', '/api/me/taste', async ({ user }) => {
  needUser(user);
  D.tastes[user.id] = emptyTaste();
  db.save();
  return { taste: D.tastes[user.id] };
});

/* People: follows and ratings */

on('POST', '/api/users/:handle/follow', async ({ user, params, body }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  if (target.id === user.id) fail(400, 'Нельзя подписаться на себя');
  const list = D.follows[user.id] || [];
  const following = !list.includes(target.id);
  if (following && blockedEither(user.id, target.id)) fail(403, 'Подписка недоступна: один из вас заблокировал другого');
  D.follows[user.id] = following ? [...list, target.id] : list.filter(id => id !== target.id);
  const from = D.projects.find(project => project.id === String(body?.from || '') && project.ownerId === target.id);
  analytics.follow(target.id, from?.id || '', following);
  db.save();
  if (following) {
    notifier.notify(target.id, { type: 'follow', actorId: user.id, url: `/#/u/${user.handle}` });
    const followers = Object.values(D.follows).filter(ids => ids.includes(target.id)).length;
    const mark = analytics.followerMilestone(target.id, followers);
    if (mark) notifier.notify(target.id, { type: 'followers', actorId: 'prostim', snippet: String(mark), url: '/#/me/stats' });
  }
  return { following, user: publicUser(target) };
});

on('GET', '/api/users/:handle/people', async ({ user, params, query }) => {
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  const ids = query.get('list') === 'following'
    ? D.follows[target.id] || []
    : Object.entries(D.follows).filter(([, list]) => list.includes(target.id)).map(([id]) => id);
  const people = ids.map(id => D.users[id]).filter(person => person && !(user && blockedEither(user.id, person.id)));
  return { people: people.map(person => person.handle) };
});

on('POST', '/api/users/:handle/rate', async ({ user, params, body }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  if (target.id === user.id) fail(400, 'Нельзя оценить себя');
  if (target.official) fail(400, 'Официальный аккаунт не оценивается');
  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) fail(400, 'Оценка от 1 до 5');
  const text = cleanText(body.text, 500);
  const existing = D.ratings.find(rating => rating.raterId === user.id && rating.targetId === target.id);
  if (existing) Object.assign(existing, { score, text, updatedAt: Date.now() });
  else D.ratings.push({ id: randomUUID(), raterId: user.id, targetId: target.id, score, text, createdAt: Date.now() });
  db.save();
  pushTo([target.id], 'notice', { text: `${user.name} оценил тебя: ${'★'.repeat(score)}` });
  return { user: publicUser(target), myRating: { score, text } };
});

on('DELETE', '/api/users/:handle/rate', async ({ user, params }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  D.ratings = D.ratings.filter(rating => !(rating.raterId === user.id && rating.targetId === target.id));
  db.save();
  return { user: publicUser(target) };
});

on('GET', '/api/users/:handle/contrib', async ({ user, params }) => {
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  if (user && blockedEither(user.id, target.id)) fail(404, 'Автор не найден');
  return contribItems(target, user?.id || '');
});

on('GET', '/api/users/:handle/reviews', async ({ params }) => {
  const target = userByHandle(params.handle) || fail(404, 'Автор не найден');
  return {
    reviews: D.ratings.filter(rating => rating.targetId === target.id).sort((left, right) => (right.updatedAt || right.createdAt) - (left.updatedAt || left.createdAt))
      .map(rating => ({ ...personRef(rating.raterId), score: rating.score, text: rating.text, createdAt: rating.updatedAt || rating.createdAt }))
  };
});

/* Steam: discussions and applications */

on('POST', '/api/topics', async ({ user, body }) => {
  needUser(user);
  const title = cleanText(body.title, 160);
  const text = cleanText(body.text, 2400);
  if (!title || !text) fail(400, 'Нужны заголовок и текст');
  const topic = { id: `t-${randomUUID().slice(0, 12)}`, userId: user.id, title, category: ['Разработка', 'Релизы', 'Паблишинг', 'Общее'].includes(body.category) ? body.category : 'Общее', pinned: false, createdAt: Date.now(), replies: [{ id: randomUUID(), userId: user.id, text, createdAt: Date.now() }] };
  D.topics.unshift(topic);
  db.save();
  return { topic: topicView(topic) };
});

on('POST', '/api/topics/:id/replies', async ({ user, params, body }) => {
  needUser(user);
  const topic = D.topics.find(item => item.id === params.id) || fail(404, 'Тема не найдена');
  const text = cleanText(body.text, 2000);
  if (!text) fail(400, 'Пустой ответ');
  topic.replies.push({ id: randomUUID(), userId: user.id, text, createdAt: Date.now() });
  db.save();
  return { topic: topicView(topic) };
});

on('POST', '/api/applications', async ({ user, body }) => {
  needUser(user);
  const application = {
    id: randomUUID(), userId: user.id, title: cleanText(body.title, 100), stage: cleanText(body.stage, 40) || 'Демо',
    url: safeHttpUrl(cleanText(body.url, 500)), description: cleanText(body.description, 2400), contact: cleanText(body.contact, 120),
    status: 'Отправлена', state: 'sent', createdAt: Date.now(), history: [{ state: 'sent', at: Date.now(), by: 'author' }], requests: []
  };
  if (!application.title || !application.description || !application.contact) fail(400, 'Заполни название, описание и контакт');
  const project = body.projectId ? D.projects.find(item => item.id === String(body.projectId) && item.ownerId === user.id) : null;
  if (project) {
    application.projectId = project.id;
    project.applicationId = application.id;
    if (['none', 'preparing'].includes(project.steam?.status || 'none')) project.steam = cleanSteam({ status: 'applied' }, project.steam);
  }
  if (hasPlus(user)) Object.assign(application, { priority: true, documentReview: true });
  D.applications.unshift(application);
  D.messages.push({ id: randomUUID(), from: 'prostim', to: user.id, text: `Заявка «${application.title}» отправлена издателю. Ответ придёт в этот чат.`, createdAt: Date.now() });
  tellPublisher(`Новая заявка в Steam: «${application.title}» от @${user.handle}${application.priority ? ' · Плюс' : ''}`, application.id);
  db.save();
  pushTo([user.id], 'dm', {});
  return { application: applicationView(application) };
});

/* The publisher's desk: applications move along a path, the publisher answers in the author's chat and may ask
   for changes, which the author ticks off or hands to the AI in the project's folder. Services are ordered
   from the Steam page, priced by the publisher and paid like everything else. */

function applicationView(application, forPublisher = false) {
  const state = applicationState(application);
  const view = { ...application, state, status: applicationLabel(state), history: application.history || [], requests: application.requests || [] };
  if (!forPublisher) delete view.notes;
  return view;
}

function offerTitle(id) {
  return publisherOffers.find(offer => offer.id === id)?.title || id;
}

function orderView(order) {
  return { id: order.id, offer: order.offer, title: offerTitle(order.offer), projectId: order.projectId || '', note: order.note || '', state: order.state, label: orderLabel(order.state), price: order.price ?? null, test: Boolean(order.test), createdAt: order.createdAt, history: order.history || [] };
}

function publisherIds() {
  return Object.values(D.users).filter(user => admin.isAdmin(user)).map(user => user.id);
}

// Every admin hears of an application or an order (in the notifications, on «Админка → Издатель»).
function tellPublisher(text, ref) {
  for (const id of publisherIds()) notifier.notify(id, { type: 'desk', snippet: text, url: '/#/admin/publisher', ref });
}

// The author hears from the publisher in the chat with dotop and in the notifications.
function tellAuthor(userId, text, url) {
  D.messages.push({ id: randomUUID(), from: 'prostim', to: userId, text, createdAt: Date.now() });
  notifier.notify(userId, { type: 'desk', snippet: text, url });
  pushTo([userId], 'dm', {});
}

function requireOwnApplication(id, user) {
  const application = D.applications.find(item => item.id === String(id));
  if (!application || application.userId !== user.id) fail(404, 'Заявка не найдена');
  application.requests ||= [];
  application.history ||= [];
  return application;
}

on('POST', '/api/applications/:id/requests/:rid', async ({ user, params, body }) => {
  needUser(user);
  const application = requireOwnApplication(params.id, user);
  const request = application.requests.find(item => item.id === params.rid) || fail(404, 'Правка не найдена');
  request.done = Boolean(body.done);
  db.save();
  return { application: applicationView(application) };
});

// A change the publisher asked for goes to the AI in the folder linked to the game's post.
on('POST', '/api/applications/:id/requests/:rid/task', async ({ user, params }) => {
  needUser(user);
  const application = requireOwnApplication(params.id, user);
  const request = application.requests.find(item => item.id === params.rid) || fail(404, 'Правка не найдена');
  const project = application.projectId ? D.projects.find(item => item.id === application.projectId && item.ownerId === user.id) : null;
  if (!project) fail(409, 'Заявка не связана с постом игры — подай её из поста');
  const { workspace } = linkedWorkspace(project, user);
  const task = createTask(user, workspace.id, { prompt: taskFromRequest(application, request), mode: 'edit' }, { projectId: project.id, purpose: 'publisher' });
  request.taskId = task.id;
  db.save();
  return { task, workspaceId: workspace.id, application: applicationView(application) };
});

// Done with the changes: back to the publisher.
on('POST', '/api/applications/:id/resubmit', async ({ user, params, body }) => {
  needUser(user);
  const application = requireOwnApplication(params.id, user);
  if (applicationState(application) !== 'changes') fail(409, 'Издатель сейчас ничего не просил поправить');
  const note = cleanText(body.note, 1000);
  Object.assign(application, { state: 'review', status: applicationLabel('review') });
  application.history.push({ state: 'review', at: Date.now(), by: 'author', note });
  tellPublisher(`@${user.handle} поправил «${application.title}» и просит посмотреть снова${note ? `: ${clip(note, 120)}` : ''}`, application.id);
  db.save();
  return { application: applicationView(application) };
});

on('POST', '/api/orders', async ({ user, body }) => {
  needUser(user);
  const offer = offersWith(D.offerSettings).find(item => item.id === String(body.offer || '')) || fail(400, 'Такой услуги нет');
  if (D.orders.filter(order => order.userId === user.id && orderOpen(order)).length >= 10) fail(429, 'Открытых заказов уже 10 — дождись ответа по ним');
  const project = body.projectId ? D.projects.find(item => item.id === String(body.projectId) && item.ownerId === user.id) : null;
  const note = cleanText(body.note, 2000);
  if (!note && !project) fail(400, 'Выбери проект или напиши пару слов о задаче');
  const now = Date.now();
  const order = { id: `ord-${randomUUID().slice(0, 10)}`, userId: user.id, offer: offer.id, projectId: project?.id || '', note, state: 'new', price: null, createdAt: now, history: [{ state: 'new', at: now, by: 'author' }] };
  D.orders.unshift(order);
  D.messages.push({ id: randomUUID(), from: 'prostim', to: user.id, text: `Заказ «${offer.title}» у издателя. Цену и сроки напишем в этот чат.`, createdAt: now });
  tellPublisher(`Новый заказ: «${offer.title}» от @${user.handle}${project ? ` · «${clip(project.title, 60)}»` : ''}`, order.id);
  db.save();
  pushTo([user.id], 'dm', {});
  return { order: orderView(order) };
});

on('POST', '/api/orders/:id/pay', async ({ request, user, params, body }) => {
  needUser(user);
  const order = D.orders.find(item => item.id === params.id && item.userId === user.id) || fail(404, 'Заказ не найден');
  if (order.state !== 'quoted' || !order.price) fail(409, 'Издатель ещё не назначил цену');
  const payment = await startPayment(request, user, { kind: 'service', amount: order.price, description: `Услуга издателя: ${offerTitle(order.offer)}`, title: offerTitle(order.offer), ref: order.id, back: '#/steam', method: body.method });
  order.paymentId = payment.id;
  db.save();
  return { payment: paymentView(payment) };
});

on('POST', '/api/orders/:id/cancel', async ({ user, params }) => {
  needUser(user);
  const order = D.orders.find(item => item.id === params.id && item.userId === user.id) || fail(404, 'Заказ не найден');
  if (!['new', 'quoted'].includes(order.state)) fail(409, 'Оплаченный заказ отменяет издатель — напиши в чат');
  order.state = 'canceled';
  order.history.push({ state: 'canceled', at: Date.now(), by: 'author' });
  tellPublisher(`@${user.handle} отменил заказ «${offerTitle(order.offer)}»`, order.id);
  db.save();
  return { order: orderView(order) };
});

/* Direct messages */

function inConversation(id, one, other) {
  return D.messages.find(item => item.id === id && ((item.from === one && item.to === other) || (item.from === other && item.to === one))) || null;
}

on('GET', '/api/messages/:handle', async ({ user, params }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  return { viewer: user.handle, thread: threadsFor(user.id, null, target.id)[0] || null };
});

on('POST', '/api/messages/:handle', async ({ user, params, body, query }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  if (target.id === user.id) fail(400, 'Нельзя написать себе');
  if (blockedBy(target.id, user.id)) fail(403, 'Этот человек ограничил сообщения');
  if (blockedBy(user.id, target.id)) fail(403, 'Ты заблокировал этого человека — разблокируй его в профиле');
  const accepts = privacyOf(target).messages;
  const wroteFirst = D.messages.some(message => message.from === target.id && message.to === user.id);
  if (!target.official && !wroteFirst && (accepts === 'nobody' || (accepts === 'following' && !follows(target.id, user.id)))) {
    fail(403, accepts === 'nobody' ? 'Этот человек не принимает сообщения' : 'Этот человек принимает сообщения только от тех, на кого подписан');
  }
  const text = cleanText(body.text, 2000);
  const sticker = stickerById(body.sticker)?.id || '';
  const image = body.image ? ownedUpload(body.image, user, 'image').url : '';
  // Voice messages, recorded like voice comments (up to two minutes); in chats they are for everyone.
  const voice = body.voice ? ownedUpload(body.voice, user, 'audio').url : '';
  const duration = voice ? Math.max(1, Math.min(120, Math.round(Number(body.duration) || 0))) : 0;
  const shared = body.project ? D.projects.find(project => project.id === String(body.project) && visibleTo(project, user.id)) || fail(404, 'Проект не найден') : null;
  if (!text && !sticker && !image && !shared && !voice) fail(400, 'Пустое сообщение');
  // A reply (swipe a message to the right) points at a message of the same conversation.
  const replyTo = body.replyTo ? (inConversation(String(body.replyTo), user.id, target.id) || fail(404, 'Сообщение, на которое ты отвечаешь, не найдено')).id : '';
  D.messages.push({ id: randomUUID(), from: user.id, to: target.id, text, ...(image ? { image } : {}), ...(sticker ? { sticker } : {}), ...(voice ? { voice, duration } : {}), ...(shared ? { project: shared.id } : {}), ...(replyTo ? { replyTo } : {}), createdAt: Date.now() });
  D.reads[user.id] = { ...(D.reads[user.id] || {}), [target.id]: Date.now() };
  db.save();
  pushTo([target.id], 'dm', { from: user.handle });
  notifier.notify(target.id, { type: 'message', actorId: user.id, snippet: text || (voice ? 'Голосовое сообщение' : sticker ? 'Стикер' : image ? 'Картинка' : `Проект «${shared.title}»`), url: `/#/inbox/${user.handle}` });
  return { threads: threadsFor(user.id, query) };
});

// One reaction per person per message; the same emoji again takes it back.
// «Связаться по финансированию» on a post whose author looks for money: a request with what is offered and
// roughly how much. It is a message like any other, marked so both sides find it in «Финансирование».
const fundingLimit = limiter(10, 60 * 60 * 1000);
on('POST', '/api/projects/:id/funding-request', async ({ user, params, body, query }) => {
  needUser(user);
  const project = requireProject(params.id);
  if (!visibleTo(project, user.id)) fail(404, 'Проект не найден');
  if (project.ownerId === user.id) fail(400, 'Это твой проект');
  if (!project.funding?.investors) fail(403, 'Автор сейчас не ищет финансирование');
  if (blockedBy(project.ownerId, user.id)) fail(403, 'Автор ограничил сообщения');
  if (!fundingLimit(user.id)) fail(429, 'Слишком много заявок, подожди немного');
  const kind = fundingKinds.some(([key]) => key === body.kind) ? body.kind : 'investment';
  const amount = fundingAmounts.some(([key]) => key === body.amount) ? body.amount : '';
  const text = cleanText(body.text, 2000) || fail(400, 'Напиши пару слов о предложении');
  D.messages.push({ id: randomUUID(), from: user.id, to: project.ownerId, text, project: project.id, topic: 'funding', funding: { kind, ...(amount ? { amount } : {}) }, createdAt: Date.now() });
  D.reads[user.id] = { ...(D.reads[user.id] || {}), [project.ownerId]: Date.now() };
  db.save();
  pushTo([project.ownerId], 'dm', { from: user.handle });
  notifier.notify(project.ownerId, { type: 'message', actorId: user.id, snippet: `Заявка на финансирование «${project.title}»`, url: `/#/inbox/${user.handle}` });
  return { threads: threadsFor(user.id, query) };
});

on('POST', '/api/messages/:handle/react', async ({ user, params, body, query }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  const message = D.messages.find(item => item.id === body.id && ((item.from === user.id && item.to === target.id) || (item.from === target.id && item.to === user.id))) || fail(404, 'Сообщение не найдено');
  const emoji = chatReactions.includes(body.emoji) ? body.emoji : fail(400, 'Такой реакции нет');
  message.reactions ||= {};
  if (message.reactions[user.id] === emoji) delete message.reactions[user.id]; else message.reactions[user.id] = emoji;
  db.save();
  pushTo([target.id], 'dm', { from: user.handle });
  return { threads: threadsFor(user.id, query) };
});

// Someone's direct message becomes a task for the AI in one of the author's posts, like a comment: swipe the
// message to the left → «В промпт». The message remembers the task; when the task's update comes out, its
// writer gets sparks for it, the same as for a comment (see addProjectUpdate).
function dmForTask(user, params, body) {
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  const message = inConversation(String(body.id || ''), user.id, target.id) || fail(404, 'Сообщение не найдено');
  if (message.from === user.id) fail(400, 'В промпт уходят сообщения собеседника');
  const project = requireOwnProject(String(body.projectId || ''), user);
  const { workspace, device } = linkedWorkspace(project, user);
  return { target, message, project, workspace, device };
}

on('POST', '/api/messages/:handle/prompt', async ({ user, params, body }) => {
  needUser(user);
  const { target, message, project, workspace, device } = dmForTask(user, params, body);
  let files = [];
  let readme = '';
  if (agentStreams.has(device?.id)) {
    try { files = ((await callAgent(device, 'tree', { workspaceKey: workspace.key }, 8000))?.entries || []).filter(entry => !entry.path.includes('/')).map(entry => entry.dir ? `${entry.path}/` : entry.path); } catch {}
    for (const path of ['README.md', 'readme.md', 'README.ru.md', 'README.txt']) {
      try {
        const file = await callAgent(device, 'read', { workspaceKey: workspace.key, path }, 8000);
        if (file?.content) { readme = file.content; break; }
      } catch {}
    }
  }
  const plain = promptFromMessage(project, { handle: target.handle, name: target.name, text: message.text || (message.voice ? 'Голосовое сообщение' : '') }, { files, readme });
  const material = `${plain}\n\nREADME целиком:\n${String(readme).slice(0, 8000)}\n\nОписание поста:\n${String(project.description || '').slice(0, 3000)}`;
  const allowed = hasPlus(user) || freePrompts(user.id);
  const written = allowed && message.text ? await aiCommentPrompt(process.env, material, user.lang) : null;
  return { prompt: written?.prompt || plain, source: written ? 'ai' : 'template', limited: !allowed, context: { files: files.length, readme: Boolean(readme) } };
});

on('POST', '/api/messages/:handle/task', async ({ user, params, body, query }) => {
  needUser(user);
  const { target, message, project, workspace } = dmForTask(user, params, body);
  const prompt = cleanText(body.prompt, 8000) || promptFromMessage(project, { handle: target.handle, name: target.name, text: message.text || '' });
  const task = createTask(user, workspace.id, { prompt, mode: body.mode === 'read' ? 'read' : 'edit', ...(body.engine ? { engine: String(body.engine) } : {}) }, { projectId: project.id, messages: [message.id] });
  message.taskId = task.id;
  message.taskProject = project.id;
  if (!message.taskedAt) {
    message.taskedAt = Date.now();
    notifier.notify(target.id, { type: 'tasked', actorId: user.id, projectId: project.id, snippet: message.text || '', url: `/#/project/${project.id}` });
  }
  db.save();
  return { task, workspaceId: workspace.id, threads: threadsFor(user.id, query) };
});

// Changing one's own message: words only, within an hour of sending (MESSAGE_EDIT_MS in src/chat.js). The other
// person sees the new words at once, with «изменено» by the time.
const messageEditMs = Number(process.env.MESSAGE_EDIT_MS) > 0 ? Number(process.env.MESSAGE_EDIT_MS) : MESSAGE_EDIT_MS;
on('POST', '/api/messages/:handle/edit', async ({ user, params, body, query }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  const message = inConversation(String(body.id || ''), user.id, target.id) || fail(404, 'Сообщение не найдено');
  if (message.hiddenFor?.includes(user.id)) fail(404, 'Сообщение не найдено');
  if (message.from !== user.id) fail(403, 'Изменить можно только своё сообщение');
  if (!canEditMessage(message, Date.now(), messageEditMs)) fail(403, message.text && !message.sticker && !message.voice ? 'Сообщение можно изменить только в течение часа после отправки' : 'Это сообщение нельзя изменить');
  const text = cleanText(body.text, 2000) || fail(400, 'Пустое сообщение');
  if (text !== message.text) {
    message.text = text;
    message.editedAt = Date.now();
    db.save();
    pushTo([target.id, user.id], 'dm', { from: user.handle, edited: message.id });
  }
  return { threads: threadsFor(user.id, query) };
});

// Removing a message. «Удалить у себя» (for: 'me') hides any message of the conversation from this person only.
// «Удалить у всех» (for: 'all') is for one's own messages: the message goes completely, with no «сообщение
// удалено» in its place — the other person no longer sees it in the chat or in the list of chats.
on('POST', '/api/messages/:handle/delete', async ({ user, params, body, query }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  const message = inConversation(String(body.id || ''), user.id, target.id) || fail(404, 'Сообщение не найдено');
  if (message.hiddenFor?.includes(user.id)) fail(404, 'Сообщение не найдено');
  if (body.for === 'all') {
    if (message.from !== user.id) fail(403, 'У всех можно удалить только своё сообщение');
    D.messages.splice(D.messages.indexOf(message), 1);
    db.save();
    pushTo([target.id, user.id], 'dm', { from: user.handle, deleted: message.id });
  } else {
    message.hiddenFor = [...(message.hiddenFor || []), user.id];
    // Hidden from both sides: nobody can see it any more, so it is not kept.
    if (message.hiddenFor.includes(target.id)) D.messages.splice(D.messages.indexOf(message), 1);
    db.save();
    pushTo([user.id], 'dm', { from: user.handle, deleted: message.id });
  }
  return { threads: threadsFor(user.id, query) };
});

on('POST', '/api/messages/:handle/read', async ({ user, params }) => {
  needUser(user);
  const target = userByHandle(params.handle) || fail(404, 'Пользователь не найден');
  D.reads[user.id] = { ...(D.reads[user.id] || {}), [target.id]: Date.now() };
  db.save();
  return { ok: true };
});

/* AI world: devices, workspaces, tasks */

// Own API keys for the cloud mode: kept encrypted, used only for this person's tasks.
on('POST', '/api/cloud/keys/:provider', async ({ request, user, params, body }) => {
  needUser(user);
  const view = await cloud.saveKey(user, params.provider, body.key, clientIp(request), { base: body.base, model: body.model });
  for (const device of Object.values(D.devices)) if (device.ownerId === user.id && !device.revoked) notifyDevice(device);
  return { cloud: view };
});

on('DELETE', '/api/cloud/keys/:provider', async ({ request, user, params }) => {
  needUser(user);
  const view = cloud.removeKey(user, params.provider, clientIp(request));
  for (const device of Object.values(D.devices)) if (device.ownerId === user.id && !device.revoked) notifyDevice(device);
  return { cloud: view };
});

on('POST', '/api/devices/pair-code', async ({ user }) => {
  needUser(user);
  const limit = aiLimits[hasPlus(user) ? 'plus' : 'free'].devices;
  // Unlinked computers stay in the records (their tokens are void) but no longer take a place.
  const owned = Object.values(D.devices).filter(device => device.ownerId === user.id && !device.revoked && device.platform !== 'phone').length;
  if (owned >= limit) fail(403, hasPlus(user) ? `Подключено ${owned} компьютеров — это предел. Отключи один в ИИ-мире.` : `Без Плюса можно подключить ${limit} компьютера. С Плюсом — до ${aiLimits.plus.devices}.`);
  for (const [code, entry] of Object.entries(D.pairCodes)) if (entry.expiresAt < Date.now() || entry.userId === user.id) delete D.pairCodes[code];
  const code = pairingCode();
  D.pairCodes[code] = { userId: user.id, expiresAt: Date.now() + 15 * 60 * 1000 };
  db.save();
  return { code, expiresAt: D.pairCodes[code].expiresAt };
});

// A phone or tablet working as a computer of its own: the page itself is the agent (src/phone.js), its folders
// live in the browser. It needs no pairing code — the person is signed in on it — and does not take the place
// of a computer. A browser asks again with the device it already has: that one gets a new token.
const PHONE_LIMIT = 3;
// The Linux of a phone's page (src/linux.js, linux.mjs): where its SDK, kernel and image are. Asking starts the
// server's one-time download of the image, so it is ready by the time the page reads it.
const linuxFiles = createLinuxFiles({ root, dataDir: DATA_DIR });
on('GET', '/api/linux', async ({ user }) => {
  needUser(user);
  if (process.env.LINUX_WARM !== '0') linuxFiles.warm().catch(error => console.error('linux:', error.message));
  return { ...linuxFiles.info(), net: `/api/linux/net?key=${linuxNetKey(user.id)}` };
});

// The Linux's network is opened by the SDK's worker, which may send neither the person's cookie nor the page's
// Origin the way a page does (Safari): /api/linux gives the page a signed key of the person's for it instead,
// good for 30 days. Only this socket takes it.
const LINUX_NET_DAYS = 30;
function linuxNetSecret() {
  if (!D.secrets.linuxNet) { D.secrets.linuxNet = randomBytes(32).toString('base64url'); db.save(); }
  return D.secrets.linuxNet;
}
const linuxNetSign = body => createHmac('sha256', linuxNetSecret()).update(body).digest('base64url').slice(0, 32);
function linuxNetKey(userId) {
  const body = `${userId}.${(Date.now() + LINUX_NET_DAYS * 86400000).toString(36)}`;
  return `${body}.${linuxNetSign(body)}`;
}
function linuxNetUser(key) {
  const text = String(key || '');
  const cut = text.lastIndexOf('.');
  const body = text.slice(0, cut);
  const until = parseInt(body.slice(body.lastIndexOf('.') + 1), 36);
  if (cut < 1 || !(until > Date.now())) return null;
  const want = Buffer.from(linuxNetSign(body));
  const given = Buffer.from(text.slice(cut + 1));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  return D.users[body.slice(0, body.lastIndexOf('.'))] || null;
}

on('POST', '/api/devices/phone', async ({ user, body }) => {
  needUser(user);
  const phones = Object.values(D.devices).filter(device => device.ownerId === user.id && !device.revoked && device.platform === 'phone');
  let device = phones.find(item => item.id === String(body.deviceId || ''));
  if (!device && phones.length >= PHONE_LIMIT) fail(403, `Телефонов-компьютеров уже ${phones.length} — это предел. Отвяжи старый в «ИИ-мир → Подключить».`);
  const raw = token();
  if (!device) {
    device = { id: `d-${randomUUID().slice(0, 12)}`, ownerId: user.id, name: cleanText(body.name, 60) || 'Телефон', platform: 'phone', allow: 'edit', engines: [], createdAt: Date.now(), lastSeen: 0 };
    D.devices[device.id] = device;
  }
  device.tokenHash = sha256(raw);
  db.save();
  return { token: raw, deviceId: device.id };
});

on('GET', '/api/workspaces', async ({ user }) => {
  needUser(user);
  return { workspaces: Object.values(D.workspaces).filter(workspace => roleFor(workspace, user.id)).map(workspace => workspaceView(workspace, user.id)) };
});

on('GET', '/api/workspaces/:id', async ({ user, params, query }) => {
  needUser(user);
  const { workspace } = requireWorkspace(params.id, user);
  return { workspace: workspaceView(workspace, user.id, true, String(query?.get('chat') || '')) };
});

on('POST', '/api/workspaces/:id/tasks', async ({ user, params, body }) => {
  needUser(user);
  if (!writeLimit(user.id)) fail(429, 'Слишком много задач подряд');
  return { task: createTask(user, params.id, body) };
});

function createTask(user, workspaceId, body, extra = {}) {
  const { workspace, role, device } = requireWorkspace(workspaceId, user, 'run');
  // A task the site wrote (a guide, feedback, a web demo) reaches an English-speaking person's AI in English, line by line.
  const prompt = user.lang === 'en' ? cleanText(body.prompt, 8000).split('\n').map(line => translateFor('en', line)).join('\n') : cleanText(body.prompt, 8000);
  if (!prompt) fail(400, 'Опиши задачу');
  const mode = MODES.includes(body.mode) ? body.mode : 'read';
  const ceiling = MODES.indexOf(device?.allow || 'edit');
  if (MODES.indexOf(mode) > ceiling) fail(403, 'Компьютер не разрешает этот режим. Владелец задаёт предел при запуске агента.');
  if (mode === 'full' && role !== 'owner') fail(403, 'Полный доступ доступен только владельцу');
  // A named engine the computer has is used (a cloud one without a key is then refused below, with the reason);
  // without a name, the first one the owner can actually run — a cloud engine without a key is not offered.
  const engines = device?.engines?.filter(engine => engine.ok).map(engine => engine.id) || [];
  const usable = (device?.engines || []).map(item => cloud.engineView(item, D.users[device.ownerId])).filter(engine => engine.ok).map(engine => engine.id);
  const engine = engines.includes(body.engine) ? body.engine : usable[0] || 'demo';
  const chat = chatProviderOf(engine);
  if (engine === 'cloud' || engine === 'cloud-gpt' || chat) {
    // The owner of the computer pays for the cloud; the address is checked again on every model call.
    const why = cloud.refusal(D.users[device.ownerId], '', chat || (engine === 'cloud-gpt' ? 'gpt' : 'claude'));
    if (why) fail(403, why);
  }
  // A model and a level of reasoning for the cloud: the server enforces them on every model call. For Claude
  // Code and Codex on the computer's own account the agent passes them to the program: only a model the
  // agent listed, and only a level that engine (or that model) has.
  // A chat engine's models are the ones the cloud lists for the owner; the server checks them on every call.
  const reported = chat ? cloud.engineView(device.engines.find(item => item.id === engine), D.users[device.ownerId]) : device?.engines?.find(item => item.id === engine);
  const ownModel = reported?.models?.find(item => item.id === body.model);
  const ownLevels = ownModel?.efforts?.length ? ownModel.efforts : engine === 'claude' || chat || LOCAL_API_ENGINES.includes(engine) ? reported?.efforts || [] : CLOUD_EFFORTS;
  const cloudChoice = engine === 'cloud' || engine === 'cloud-gpt' ? {
    ...(engine === 'cloud' && CLOUD_MODELS.includes(body.model) ? { model: body.model } : {}),
    ...(CLOUD_EFFORTS.includes(body.effort) ? { effort: body.effort } : {})
  } : reported?.models ? {
    ...(ownModel ? { model: ownModel.id } : {}),
    ...(ownLevels.includes(body.effort) ? { effort: body.effort } : {})
  } : {};
  // The chat: the one it was sent to, a new one, or (an older page with «продолжить диалог») the last one of
  // this program. The session of the same program in that chat goes on; another program starts its own.
  const here = folderTasks(workspace.id);
  const taskId = `k-${randomUUID().slice(0, 12)}`;
  let chatId = body.newChat ? '' : here.some(task => task.chatId === String(body.chatId || '')) ? String(body.chatId) : '';
  if (!chatId && body.continue && !body.newChat) chatId = here.filter(task => task.engine === engine && task.sessionId).at(-1)?.chatId || '';
  const previous = chatId ? here.filter(task => task.chatId === chatId && task.engine === engine && task.sessionId).at(-1) : null;
  const resumeSessionId = previous?.sessionId || null;
  // «Новый чат отсюда»: the turn of another chat of this folder the new chat starts from.
  const forkFrom = body.newChat && body.forkOf ? here.find(task => task.id === String(body.forkOf)) : null;
  if (body.newChat && body.forkOf && !forkFrom) fail(404, 'Сообщение, с которого начинается чат, не найдено');
  const attachments = (Array.isArray(body.attachments) ? body.attachments.slice(0, 8) : []).map(id => {
    const meta = D.uploads[String(id)];
    if (!meta || meta.type !== 'file' || meta.userId !== user.id) fail(400, 'Вложение не найдено, загрузи его ещё раз');
    return { id: String(id), filename: meta.filename, size: meta.size, kind: meta.kind };
  });
  // «В обновления поста»: when the task is done, its result becomes an update of the post linked to the folder.
  const post = body.publish === true && mode !== 'read' ? D.projects.find(item => item.workspaceId === workspace.id && item.ownerId === user.id) : null;
  const auto = post ? { projectId: post.id, autoPublish: true } : {};
  // A chat in a copy of the project (a git worktree on the computer): asked for when the chat starts, kept by its
  // tasks. Its tasks run side by side with the folder's own. A chat begun from a chat in a copy works in that copy.
  const worktree = chatId ? here.find(item => item.chatId === chatId && item.worktree)?.worktree || ''
    : forkFrom ? here.find(item => item.chatId === forkFrom.chatId && item.worktree)?.worktree || ''
    : body.isolated === true ? taskId : '';
  const task = { id: taskId, chatId: chatId || taskId, ...(worktree ? { worktree } : {}), workspaceId: workspace.id, userId: user.id, prompt, attachments, mode, engine, resumeSessionId, ...(forkFrom ? { forkOf: forkFrom.id, forkContext: forkContext(here, forkFrom, user.lang) } : {}), ...cloudChoice, status: 'waiting', createdAt: Date.now(), events: [], ...extra, ...auto };
  D.tasks[task.id] = task;
  const delivered = deliverTask(task);
  updateTask(task, { status: delivered ? 'sent' : 'waiting' });
  const ids = Object.values(D.tasks).filter(item => item.workspaceId === workspace.id).sort((left, right) => left.createdAt - right.createdAt).map(item => item.id);
  const keep = aiLimits[hasPlus(D.users[workspace.ownerId]) ? 'plus' : 'free'].history;
  for (const old of ids.slice(0, Math.max(0, ids.length - keep))) delete D.tasks[old];
  return { ...taskSummary(task), events: task.events };
}

/* Questions of the AI to the person: may it run this command, which way to go. The agent asks, the chat shows
   the question and a push goes out; the person answers on the site. The agent waits for the answer by asking
   again: each request is held up to 20 seconds. */

const askWaiters = new Map();
const activeTask = task => ['waiting', 'sent', 'queued', 'running'].includes(task?.status);

function wakeAsk(id, answer) {
  for (const resolve of askWaiters.get(id) || []) resolve(answer);
  askWaiters.delete(id);
}

function cleanQuestions(list) {
  return (Array.isArray(list) ? list : []).slice(0, 4).map(item => ({
    question: cleanText(item?.question, 600),
    header: cleanText(item?.header, 40),
    multiSelect: item?.multiSelect === true,
    options: (Array.isArray(item?.options) ? item.options : []).slice(0, 6).map(option => ({ label: cleanText(option?.label, 120), description: cleanText(option?.description, 300) })).filter(option => option.label)
  })).filter(item => item.question);
}

function agentTask(device, id) {
  if (!device) fail(401, 'Устройство не привязано');
  const task = D.tasks[String(id || '')];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  return task;
}

// The AI of a task reads the post of its folder and what players wrote under it (dotop's tools dotop_post and
// dotop_feedback): only the post of the task's author linked to this folder, comments without hidden ones.
const cut = (value, max) => { const text = String(value || ''); return text.length > max ? `${text.slice(0, max)}…` : text; };
on('GET', '/api/agent/tasks/:id/project', async ({ device, params, query, request }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  const task = D.tasks[params.id];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) fail(404, 'Задача не найдена');
  const project = D.projects.find(item => item.workspaceId === task.workspaceId && item.ownerId === task.userId) || fail(409, 'Эта папка не связана с постом');
  const which = ['open', 'all'].includes(query.get('comments')) ? query.get('comments') : 'none';
  const visible = (project.comments || []).filter(comment => !comment.hidden);
  const chosen = which === 'none' ? [] : visible.filter(comment => which === 'all' || (!comment.resolved && !comment.accepted && !comment.ai?.noise && comment.userId !== project.ownerId));
  const limit = Math.min(100, Math.max(1, Number(query.get('limit')) || 40));
  const comments = chosen.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0)).slice(0, limit).map(comment => ({
    id: comment.id, author: personRef(comment.userId, comment.name).handle || comment.name || '', byAuthor: comment.userId === project.ownerId,
    kind: commentKind(comment), label: comment.label || '', text: cut(comment.text, 2000), at: new Date(comment.createdAt || 0).toISOString(),
    likes: (comment.likes || []).length, replyTo: comment.replyTo || '', resolved: comment.resolved || '', tasked: Boolean(comment.taskId),
    ...(comment.voice ? { voice: true } : {}), ...(comment.images?.length ? { images: comment.images.length } : {}),
    ...(comment.ai ? { ai: { summary: comment.ai.summary || '', priority: comment.ai.priority || '', tags: comment.ai.tags || [] } } : {}),
    ...(comment.test ? { test: { title: comment.test.title || '', note: cut(comment.test.note, 600), platform: comment.test.platform || '', ...testTally(comment.test.results) } } : {}),
    // The recording of the game: how to read it and how to run it again (src/replay-run.mjs).
    ...(replays.get(comment.replay) ? { replay: { key: comment.replay, read: `${siteOrigin(request)}/api/replays/${comment.replay}?text`, run: `${siteOrigin(request)}/replay-run.mjs`, ms: replays.get(comment.replay).ms, device: replays.get(comment.replay).device, errors: replays.get(comment.replay).errors } } : {})
  }));
  return {
    project: {
      id: project.id, title: project.title, summary: project.summary || '', description: cut(project.description, 6000), url: `${siteOrigin(request)}/#/project/${project.id}`,
      category: project.category || '', tags: project.tags || [], stage: project.stage || '', demo: project.demo || '', theme: project.theme || {}, page: project.page || [],
      updates: (project.updates || []).slice(0, 20).map(update => ({ id: update.id, kind: update.kind || 'regular', version: update.version || '', title: update.title, text: cut(update.text, 600), at: new Date(update.createdAt || 0).toISOString() })),
      likes: (project.seedVotes || 0) + (project.votes || []).length, comments: visible.length
    },
    total: chosen.length,
    comments
  };
});

on('POST', '/api/agent/tasks/:id/asks', async ({ device, params, body }) => {
  const task = agentTask(device, params.id);
  if (!activeTask(task)) fail(409, 'Задача уже закончилась');
  if (Object.values(task.asks || {}).filter(item => !item.answer).length >= 6) fail(429, 'Слишком много вопросов сразу');
  const id = `q-${randomUUID().slice(0, 10)}`;
  const type = body.kind === 'question' ? 'question' : 'tool';
  const ask = type === 'question'
    ? { questions: cleanQuestions(body.questions) }
    : { tool: cleanText(body.tool, 60), command: clip(String(body.command || ''), 1500), text: cleanText(body.text, 300), path: cleanText(body.path, 300) };
  if (type === 'question' && !ask.questions.length) fail(400, 'Пустой вопрос');
  task.asks = { ...(task.asks || {}), [id]: { type, at: Date.now() } };
  updateTask(task, {}, [{ kind: 'ask', id, type, ...ask, t: Date.now() }]);
  const project = D.projects.find(item => item.workspaceId === task.workspaceId && item.ownerId === task.userId);
  notifier.notify(task.userId, { type: 'task-ask', actorId: 'prostim', projectId: project?.id || '', snippet: type === 'question' ? ask.questions[0].question : ask.command || ask.text || ask.tool, url: `/#/ai/w/${task.workspaceId}` });
  return { id };
});

on('GET', '/api/agent/tasks/:id/asks/:ask', async ({ device, params }) => {
  const task = agentTask(device, params.id);
  const entry = task.asks?.[params.ask] || fail(404, 'Вопрос не найден');
  if (entry.answer) return { answer: entry.answer };
  if (!activeTask(task)) return { closed: true };
  const answer = await new Promise(resolve => {
    const waiting = askWaiters.get(params.ask) || new Set();
    askWaiters.set(params.ask, waiting);
    const done = value => { clearTimeout(timer); waiting.delete(done); resolve(value); };
    const timer = setTimeout(() => done(null), 20000);
    waiting.add(done);
  });
  if (answer) return { answer };
  return activeTask(task) ? { pending: true } : { closed: true };
});

on('POST', '/api/tasks/:id/asks/:ask', async ({ user, params, body }) => {
  needUser(user);
  const task = D.tasks[params.id] || fail(404, 'Задача не найдена');
  const { role } = requireWorkspace(task.workspaceId, user, 'run');
  const entry = task.asks?.[params.ask] || fail(404, 'Вопрос не найден');
  if (entry.answer) fail(409, 'На этот вопрос уже ответили');
  if (!activeTask(task)) fail(409, 'Задача уже закончилась');
  if (entry.type === 'tool' && role !== 'owner') fail(403, 'Разрешить действие может только владелец');
  if (role !== 'owner' && task.userId !== user.id) fail(403, 'Ответить может автор задачи или владелец');
  let answer;
  if (entry.type === 'tool') answer = { allow: body.allow === true, always: body.allow === true && body.always === true, text: cleanText(body.text, 500) };
  else {
    const answers = Object.fromEntries(Object.entries(body.answers && typeof body.answers === 'object' ? body.answers : {}).slice(0, 4).map(([question, value]) => [cleanText(question, 600), cleanText(value, 1000)]).filter(([question, value]) => question && value));
    if (!Object.keys(answers).length) fail(400, 'Выбери вариант или напиши ответ');
    answer = { answers };
  }
  entry.answer = answer;
  updateTask(task, {}, [{ kind: 'answer', id: params.ask, ...answer, handle: user.handle, t: Date.now() }]);
  wakeAsk(params.ask, answer);
  return { ok: true };
});

// A message the person adds while the task works. The agent takes it if the program can hear it now
// (Claude Code 2.x, the agent's own loop); otherwise the page sends it as the next task of the chat.
on('POST', '/api/tasks/:id/say', async ({ user, params, body }) => {
  needUser(user);
  const task = D.tasks[params.id] || fail(404, 'Задача не найдена');
  const { role, device } = requireWorkspace(task.workspaceId, user, 'run');
  if (role !== 'owner' && task.userId !== user.id) fail(403, 'Дописать может автор задачи или владелец');
  const text = cleanText(body.text, 8000);
  if (!text) fail(400, 'Напиши сообщение');
  if (task.status !== 'running') return { accepted: false };
  const reply = await callAgent(device, 'say', { taskId: task.id, text }, 8000).catch(() => null);
  if (!reply?.accepted) return { accepted: false };
  updateTask(task, {}, [{ kind: 'user', text, handle: user.handle, t: Date.now() }]);
  return { accepted: true };
});

on('POST', '/api/tasks/:id/cancel', async ({ user, params }) => {
  needUser(user);
  const task = D.tasks[params.id] || fail(404, 'Задача не найдена');
  const { device, role } = requireWorkspace(task.workspaceId, user, 'run');
  if (role !== 'owner' && task.userId !== user.id) fail(403, 'Остановить может автор задачи или владелец');
  if (['waiting', 'sent'].includes(task.status) && !agentStreams.has(device?.id)) updateTask(task, { status: 'cancelled', finishedAt: Date.now() });
  else await callAgent(device, 'cancel', { taskId: task.id }, 8000).catch(() => updateTask(task, { status: 'cancelled', finishedAt: Date.now() }));
  return { task: taskSummary(task) };
});

// «Откатить»: the folder goes back to how it was before this task (the agent saves a checkpoint before every task
// that may change files, in a git of dotop's own); «Вернуть» undoes the revert. The owner only, and only while no
// task runs in the folder. Going back to an older task takes the later tasks' changes away too.
on('POST', '/api/tasks/:id/revert', async ({ user, params, body }) => {
  needUser(user);
  const task = D.tasks[params.id] || fail(404, 'Задача не найдена');
  const { workspace, role, device } = requireWorkspace(task.workspaceId, user, 'run');
  if (role !== 'owner') fail(403, 'Откатить может только владелец папки');
  if (folderTasks(workspace.id).some(item => activeTask(item) && (item.worktree || '') === (task.worktree || ''))) fail(409, 'В папке идёт задача — дождись её конца или останови');
  const undo = body.undo === true;
  const checkpoint = undo ? task.reverted?.undo : (task.events || []).find(event => event.kind === 'checkpoint')?.id;
  if (!checkpoint) fail(409, undo ? 'Возвращать нечего' : 'У этой задачи нет точки отката');
  const result = await callAgent(device, 'revert', { workspaceKey: workspace.key, checkpoint, ...(task.worktree ? { worktree: task.worktree } : {}) }, 180000);
  const now = Date.now();
  if (undo) delete task.reverted;
  else task.reverted = { at: now, undo: String(result?.undo || ''), files: Number(result?.files) || 0 };
  updateTask(task, {}, [{ kind: 'revert', undo, files: Number(result?.files) || 0, handle: user.handle, t: now }]);
  return { task: taskSummary(task) };
});

/* The terminal of a folder: the owner's commands run on the computer (only where it allows commands without
   questions, --allow full); their output comes back in pieces and goes to the owner's open pages. */
const terminalRuns = new Map();
on('POST', '/api/workspaces/:id/terminal', async ({ user, params, body }) => {
  needUser(user);
  const { workspace, role, device } = requireWorkspace(params.id, user, 'run');
  if (role !== 'owner') fail(403, 'Терминал — только у владельца папки');
  if ((device?.allow || 'edit') !== 'full') fail(403, 'Терминал открывается, когда компьютер разрешает команды: перезапусти агент с --allow full');
  const command = String(body.command || '').trim().slice(0, 4000);
  if (!command) fail(400, 'Напиши команду');
  for (const [id, run] of terminalRuns) if (Date.now() - run.at > 2 * 60 * 60 * 1000) terminalRuns.delete(id);
  const runId = `t-${randomUUID().slice(0, 12)}`;
  terminalRuns.set(runId, { workspaceId: workspace.id, userId: user.id, deviceId: device.id, at: Date.now() });
  try {
    const started = await callAgent(device, 'terminal', { workspaceKey: workspace.key, runId, command }, 10000);
    return { runId, cwd: String(started?.cwd || '.') };
  } catch (error) {
    terminalRuns.delete(runId);
    throw error;
  }
});

on('POST', '/api/workspaces/:id/terminal/stop', async ({ user, params, body }) => {
  needUser(user);
  const { role, device } = requireWorkspace(params.id, user, 'run');
  if (role !== 'owner') fail(403, 'Терминал — только у владельца папки');
  const run = terminalRuns.get(String(body.runId || ''));
  if (!run || run.workspaceId !== params.id) return { stopped: false };
  await callAgent(device, 'terminal-stop', { runId: String(body.runId) }, 8000).catch(() => null);
  return { stopped: true };
});

on('POST', '/api/agent/terminal/:run', async ({ device, params, body }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  const run = terminalRuns.get(params.run);
  if (!run || run.deviceId !== device.id) fail(404, 'Нет такой команды');
  const data = { workspaceId: run.workspaceId, runId: params.run, ...(typeof body.chunk === 'string' ? { chunk: body.chunk.slice(0, 256 * 1024) } : {}) };
  if (body.done) Object.assign(data, { done: true, code: Number.isInteger(body.code) ? body.code : null, cwd: cleanText(body.cwd, 400) || '.' });
  pushTo([run.userId], 'terminal', data);
  if (body.done) terminalRuns.delete(params.run);
  return { ok: true };
});

/* Preview of what runs on the person's computer: /preview/<token>/… goes to the agent, which asks the project's own
   web server there (a port of 127.0.0.1) or reads the folder's files, and comes back. The page is sandboxed: CSP
   sandbox without allow-same-origin gives it an origin of its own, so it reaches no dotop cookie, page or account,
   and it sets no cookie here (Set-Cookie never passes). Absolute paths of the project («/src/main.js») stay inside
   the preview: the HTML and CSS get the prefix, module imports go through an import map, fetch and XHR are patched.
   A token is the key to one preview for three hours; a port is the owner's to open, the folder's files anyone's who
   may run tasks there. */
const previews = new Map();
const previewBodies = new Map();
const PREVIEW_TTL = 3 * 60 * 60 * 1000;
const PREVIEW_CSP = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads allow-orientation-lock allow-presentation; frame-ancestors 'self'";

// `isolated`: the preview is a frame of a cross-origin isolated page (/app, src/isolate.js), which shows a frame
// only when the frame's page says it keeps the same rules (COEP), and loads its files from another origin (the
// frame's own, set by the sandbox) only when they say they may be (CORP).
function openPreview(workspace, device, userId, port, isolated = false) {
  for (const [token, item] of previews) if (item.until < Date.now()) previews.delete(token);
  const same = [...previews.entries()].find(([, item]) => item.workspaceId === workspace.id && item.port === port && item.userId === userId && item.isolated === isolated);
  if (same) { same[1].until = Date.now() + PREVIEW_TTL; return same[0]; }
  const token = randomBytes(18).toString('base64url');
  previews.set(token, { workspaceId: workspace.id, deviceId: device.id, userId, port, isolated, until: Date.now() + PREVIEW_TTL });
  return token;
}
const ISOLATED_FRAME = { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' };

on('POST', '/api/workspaces/:id/preview', async ({ user, params, body }) => {
  needUser(user);
  const { workspace, role, device } = requireWorkspace(params.id, user, 'run');
  const port = body.port === undefined || body.port === null || body.port === '' ? 0 : Number(body.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535 || (port > 0 && port < 1024)) fail(400, 'Порт — число от 1024 до 65535, без порта — файлы папки');
  if (port && role !== 'owner') fail(403, 'Сервер на порту компьютера открывает только владелец');
  if (!device || !agentStreams.has(device.id)) fail(409, offlineText(device));
  if (port && device.platform === 'phone') fail(409, 'На телефоне нет серверов — открой файлы папки как сайт');
  const page = cleanText(body.path, 300).replace(/^\/+/, '');
  return { url: `/preview/${openPreview(workspace, device, user.id, port, body.isolated === true)}/${page.split('/').map(encodeURIComponent).join('/')}` };
});

// The body of a preview answer comes up by itself, before the agent replies with its status and headers.
on('POST', '/api/agent/preview/:id', async ({ device, params, request }) => {
  if (!device) fail(401, 'Компьютер не подключён');
  const wait = previewBodies.get(params.id);
  if (!wait || wait.deviceId !== device.id) fail(404, 'Нет такого запроса');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 40 * 1024 * 1024) fail(413, 'Ответ больше 40 МБ');
    chunks.push(chunk);
  }
  wait.body = Buffer.concat(chunks);
  return { ok: true };
});

function previewHtml(html, prefix) {
  const map = JSON.stringify({ imports: { [`${prefix}/`]: `${prefix}/`, '/': `${prefix}/` } });
  const patch = `(()=>{const p=${JSON.stringify(prefix)};const fix=u=>typeof u==='string'&&u[0]==='/'&&u[1]!=='/'&&!u.startsWith(p+'/')?p+u:u;const f=window.fetch;if(f)window.fetch=(i,o)=>f(fix(i),o);const x=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u,...r){return x.call(this,m,fix(u),...r)};const E=window.EventSource;if(E){window.EventSource=function(u,o){return new E(fix(u),o)};window.EventSource.prototype=E.prototype}})();`;
  const head = `<script type="importmap">${map.replace(/</g, '\\u003c')}</script><script>${patch}</script>`;
  const text = html.replace(/(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])\/(?!\/)/gi, (all, attr, quote) => `${attr}${quote}${prefix}/`).replace(new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${prefix.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`, 'g'), `${prefix}/`);
  const at = /<head\b[^>]*>/i.exec(text);
  if (at) return `${text.slice(0, at.index + at[0].length)}${head}${text.slice(at.index + at[0].length)}`;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(text);
  return doctype ? `${doctype[0]}${head}${text.slice(doctype[0].length)}` : `${head}${text}`;
}

const previewCss = (css, prefix) => css.replace(/url\(\s*(["']?)\/(?!\/)/g, `url($1${prefix}/`).replace(/@import\s+(["'])\/(?!\/)/g, `@import $1${prefix}/`);

async function handlePreview(request, response, url) {
  const match = /^\/preview\/([\w-]{20,64})(\/.*)?$/.exec(url.pathname);
  const preview = match && previews.get(match[1]);
  const isolation = preview?.isolated ? ISOLATED_FRAME : {};
  const plain = (status, text) => {
    response.removeHeader('Content-Security-Policy');
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': PREVIEW_CSP, ...isolation });
    response.end(text);
  };
  if (!preview || preview.until < Date.now()) return plain(404, 'Превью закрыто или устарело — открой его снова в dotop');
  const device = D.devices[preview.deviceId];
  const workspace = D.workspaces[preview.workspaceId];
  if (!device || !workspace || workspace.deviceId !== device.id) return plain(404, 'Папки больше нет');
  // The page has an origin of its own: its module scripts and fetches here are cross-origin requests.
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Type, ETag, Last-Modified' };
  if (request.method === 'OPTIONS') {
    response.writeHead(204, { ...cors, ...isolation, 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, HEAD', 'Access-Control-Allow-Headers': String(request.headers['access-control-request-headers'] || 'Content-Type').slice(0, 400), 'Access-Control-Max-Age': '600' });
    return response.end();
  }
  const prefix = `/preview/${match[1]}`;
  let body = null;
  if (!['GET', 'HEAD'].includes(request.method)) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) { size += chunk.length; if (size > 4 * 1024 * 1024) return plain(413, 'Запрос больше 4 МБ'); chunks.push(chunk); }
    body = Buffer.concat(chunks).toString('base64');
  }
  const requestId = randomUUID();
  previewBodies.set(requestId, { deviceId: device.id, body: null });
  let reply;
  try {
    reply = await callAgent(device, 'preview', { workspaceKey: workspace.key, requestId, port: preview.port, method: request.method, path: `${match[2] || '/'}${url.search}`, headers: { accept: request.headers.accept || '', 'accept-language': request.headers['accept-language'] || '', 'content-type': request.headers['content-type'] || '' }, body }, 60000);
  } catch (error) {
    previewBodies.delete(requestId);
    return plain(error.status === 409 ? 503 : 502, error.message || 'Компьютер не ответил');
  }
  let bytes = previewBodies.get(requestId)?.body || Buffer.alloc(0);
  previewBodies.delete(requestId);
  const headers = reply?.headers && typeof reply.headers === 'object' ? reply.headers : {};
  const type = String(headers['content-type'] || 'application/octet-stream');
  if (/text\/html/i.test(type)) bytes = Buffer.from(previewHtml(bytes.toString('utf8'), prefix));
  else if (/text\/css/i.test(type)) bytes = Buffer.from(previewCss(bytes.toString('utf8'), prefix));
  const out = { ...cors, ...isolation, 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Security-Policy': PREVIEW_CSP, 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Length': bytes.length };
  if (typeof headers.location === 'string') {
    const location = headers.location.replace(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i, '');
    out.Location = location.startsWith('/') && !location.startsWith('//') ? `${prefix}${location}` : location;
  }
  for (const name of ['content-disposition', 'etag', 'last-modified']) if (typeof headers[name] === 'string') out[name] = headers[name];
  response.removeHeader('Content-Security-Policy');
  response.removeHeader('X-Frame-Options');
  response.writeHead(Number(reply?.status) || 200, out);
  response.end(request.method === 'HEAD' ? undefined : bytes);
}

on('GET', '/api/workspaces/:id/tree', async ({ user, params }) => {
  needUser(user);
  const { workspace, device } = requireWorkspace(params.id, user);
  return await callAgent(device, 'tree', { workspaceKey: workspace.key });
});

on('GET', '/api/workspaces/:id/file', async ({ user, params, query }) => {
  needUser(user);
  const { workspace, device } = requireWorkspace(params.id, user);
  return await callAgent(device, 'read', { workspaceKey: workspace.key, path: String(query.get('path') || '') });
});

on('PUT', '/api/workspaces/:id/file', async ({ user, params, request }) => {
  needUser(user);
  const { workspace, device } = requireWorkspace(params.id, user, 'run');
  if (MODES.indexOf(device?.allow || 'edit') < 1) fail(403, 'Компьютер открыт только для чтения');
  const body = await readJson(request, 1024 * 1024);
  return await callAgent(device, 'write', { workspaceKey: workspace.key, path: String(body.path || ''), content: String(body.content ?? ''), baseHash: String(body.baseHash || '') });
});

on('GET', '/api/workspaces/:id/git', async ({ user, params }) => {
  needUser(user);
  const { workspace, device } = requireWorkspace(params.id, user);
  return await callAgent(device, 'git', { workspaceKey: workspace.key }, 30000);
});

on('POST', '/api/workspaces/:id/shares', async ({ user, params, body }) => {
  needUser(user);
  const { workspace } = requireWorkspace(params.id, user, 'owner');
  const target = userByHandle(String(body.handle || '').replace(/^@/, '')) || fail(404, 'Пользователь с таким ником не найден');
  if (target.id === user.id) fail(400, 'Это ты');
  const role = body.role === 'run' ? 'run' : 'view';
  workspace.shares = [...(workspace.shares || []).filter(share => share.userId !== target.id), { userId: target.id, role }];
  db.save();
  pushTo([target.id], 'workspaces', {});
  pushTo([target.id], 'notice', { text: `${user.name} открыл тебе проект «${workspace.name}»` });
  return { workspace: workspaceView(workspace, user.id, true) };
});

on('DELETE', '/api/workspaces/:id/shares/:handle', async ({ user, params }) => {
  needUser(user);
  const { workspace } = requireWorkspace(params.id, user, 'owner');
  const target = userByHandle(params.handle);
  workspace.shares = (workspace.shares || []).filter(share => share.userId !== target?.id);
  db.save();
  if (target) pushTo([target.id], 'workspaces', {});
  return { workspace: workspaceView(workspace, user.id, true) };
});

// The key of a computer stops working, its folders leave every list and the agent is cut off.
function revokeDevice(device) {
  device.revoked = true;
  device.unlinking = false;
  device.tokenHash = '';
  agentStreams.get(device.id)?.end();
  agentStreams.delete(device.id);
  for (const workspace of Object.values(D.workspaces)) if (workspace.deviceId === device.id) delete D.workspaces[workspace.id];
}

// A cloud computer unlinked while it ran: once it has saved its files and stopped, its key goes.
function finishUnlink(box) {
  const device = box?.deviceId ? D.devices[box.deviceId] : null;
  if (!device?.unlinking) return;
  revokeDevice(device);
  db.save();
  notifyDevice(device);
}

on('DELETE', '/api/devices/:id', async ({ user, params }) => {
  needUser(user);
  const device = D.devices[params.id];
  if (!device || device.ownerId !== user.id) fail(404, 'Устройство не найдено');
  // A cloud computer that still runs is stopped first: it saves its files with its own key, which goes after.
  // Its folders leave the lists at once, and it is no longer offered tasks.
  const box = boxes.byDevice(device.id);
  if (box && ['starting', 'running', 'stopping'].includes(box.status) && !device.revoked) {
    device.unlinking = true;
    for (const workspace of Object.values(D.workspaces)) if (workspace.deviceId === device.id) delete D.workspaces[workspace.id];
    await boxes.stop(user, 'Остановлен: облачный ПК отвязан');
    if (D.boxes[user.id]?.status === 'stopped') finishUnlink(box);
  } else revokeDevice(device);
  db.save();
  notifyDevice(device);
  return { ok: true, stopping: Boolean(device.unlinking) };
});

/* A chat of a folder: renamed (the name is the folder's, the chat keeps its id), or deleted with its tasks and
   the files and pictures the server kept for them. Whoever may run tasks in the folder renames; the owner, or
   the one whose tasks the chat holds, deletes. */
function requireChat(workspace, chatId) {
  const tasks = folderTasks(workspace.id).filter(task => task.chatId === chatId);
  if (!tasks.length) fail(404, 'Чат не найден');
  return tasks;
}

on('POST', '/api/workspaces/:id/chats/:chatId', async ({ user, params, body }) => {
  needUser(user);
  const { workspace } = requireWorkspace(params.id, user, 'run');
  requireChat(workspace, params.chatId);
  const title = cleanText(body.title, 80);
  workspace.chatTitles = { ...(workspace.chatTitles || {}) };
  if (title) workspace.chatTitles[params.chatId] = title;
  else delete workspace.chatTitles[params.chatId];
  db.save();
  return { workspace: workspaceView(workspace, user.id, true, params.chatId) };
});

// «Перенести в проект»: what a chat in a copy changed comes into the folder as staged changes, not committed.
on('POST', '/api/workspaces/:id/chats/:chatId/merge', async ({ user, params }) => {
  needUser(user);
  const { workspace, role, device } = requireWorkspace(params.id, user, 'run');
  if (role !== 'owner') fail(403, 'Перенести изменения может только владелец папки');
  const tasks = requireChat(workspace, params.chatId);
  const copy = tasks.find(task => task.worktree)?.worktree;
  if (!copy) fail(409, 'Этот чат работает в самой папке — переносить нечего');
  if (folderTasks(workspace.id).some(activeTask)) fail(409, 'Идёт задача — дождись её конца или останови');
  const title = workspace.chatTitles?.[params.chatId] || clip(tasks[0]?.prompt || '', 80);
  const result = await callAgent(device, 'worktree-merge', { workspaceKey: workspace.key, worktree: copy, message: `dotop: ${title}` }, 180000);
  workspace.chatMerged = { ...(workspace.chatMerged || {}), [params.chatId]: { at: Date.now(), files: Number(result?.files) || 0 } };
  db.save();
  return { files: Number(result?.files) || 0, workspace: workspaceView(workspace, user.id, true, params.chatId) };
});

on('DELETE', '/api/workspaces/:id/chats/:chatId', async ({ user, params }) => {
  needUser(user);
  const { workspace, role, device } = requireWorkspace(params.id, user, 'run');
  const tasks = requireChat(workspace, params.chatId);
  if (role !== 'owner' && tasks.some(task => task.userId !== user.id)) fail(403, 'В этом чате есть задачи других людей — удалить его может владелец');
  if (tasks.some(task => ['sent', 'queued', 'running'].includes(task.status))) fail(409, 'Сначала останови задачу, которая идёт');
  // A chat in a copy of the project takes its copy and branch with it (the computer may be off: then they stay).
  const copy = tasks.find(task => task.worktree)?.worktree;
  const shared = copy && folderTasks(workspace.id).some(task => task.worktree === copy && task.chatId !== params.chatId);
  if (copy && !shared) await callAgent(device, 'worktree-remove', { workspaceKey: workspace.key, worktree: copy }, 60000).catch(() => null);
  const files = tasks.flatMap(task => [...(task.attachments || []).map(item => item.id), ...(task.events || []).filter(event => event.kind === 'image' && event.id).map(event => event.id)]).filter(name => D.uploads[name]);
  if (files.length) { await db.deleteUploads(files).catch(() => {}); for (const name of files) delete D.uploads[name]; }
  for (const task of tasks) delete D.tasks[task.id];
  if (workspace.chatTitles?.[params.chatId]) { workspace.chatTitles = { ...workspace.chatTitles }; delete workspace.chatTitles[params.chatId]; }
  db.save();
  return { workspace: workspaceView(workspace, user.id, true), deleted: tasks.length };
});

/* A project out of AI World. The server drops its tasks, chats, attached files and pictures and unlinks the
   posts tied to it; the computer forgets the folder (at once when online, else at its next hello) and does
   not bring it back. On a cloud PC the folder's files may be deleted too — on one's own computer they stay. */
on('POST', '/api/workspaces/:id/remove', async ({ user, params, body }) => {
  needUser(user);
  const { workspace, role, device } = requireWorkspace(params.id, user);
  if (role !== 'owner') fail(403, 'Удалить проект может только владелец');
  const tasks = Object.values(D.tasks).filter(task => task.workspaceId === workspace.id);
  if (tasks.some(task => ['sent', 'queued', 'running'].includes(task.status))) fail(409, 'Сначала останови задачу, которая идёт');
  const box = device ? boxes.byDevice(device.id) : null;
  const deleteFiles = body.files === true;
  if (deleteFiles && !box) fail(400, 'Удалить файлы можно только на облачном ПК — на своём компьютере удали папку сам');
  if (deleteFiles && !agentStreams.has(device.id)) fail(409, 'Облачный ПК выключен — запусти его, чтобы удалить файлы');
  let gone = false;
  if (device && agentStreams.has(device.id)) {
    try { gone = (await callAgent(device, 'forget', { workspaceKey: workspace.key, deleteFiles }, 30000))?.deleted === true; } catch (error) { if (deleteFiles) throw error; }
  }
  // Until the computer says it forgot the folder, its hello does not bring the project back. A folder deleted
  // with its files is not remembered: a cloud PC may make a new one at the same path (its first «мой-проект»
  // on an empty disk), and that one is a new project, not the removed one coming back.
  if (device && !gone) device.forgotten = [...new Set([...(device.forgotten || []), workspace.key])].slice(-100);
  if (device && gone && device.forgotten?.includes(workspace.key)) device.forgotten = device.forgotten.filter(key => key !== workspace.key);
  const files = tasks.flatMap(task => [...(task.attachments || []).map(item => item.id), ...(task.events || []).filter(event => event.kind === 'image' && event.id).map(event => event.id)]).filter(name => D.uploads[name]);
  if (files.length) { await db.deleteUploads(files).catch(() => {}); for (const name of files) delete D.uploads[name]; }
  for (const task of tasks) delete D.tasks[task.id];
  for (const project of D.projects) if (project.workspaceId === workspace.id) project.workspaceId = '';
  delete D.workspaces[workspace.id];
  db.save();
  if (device) notifyDevice(device);
  // A phone deletes the files of a project it forgets: they live only in its browser.
  return { ok: true, tasks: tasks.length, files: files.length, deletedFiles: deleteFiles || (gone && device?.platform === 'phone') };
});

/* Device agent protocol */

/* Cloud computers: start, stop, what it costs; and the files of a box between its sessions */

on('GET', '/api/box', async ({ user }) => {
  needUser(user);
  const view = boxes.view(user);
  if (!admin.featureOn('boxes')) view.enabled = false;
  // Whether Claude Code and Codex inside are signed in to the person's own accounts (the agent says so).
  const device = view.box?.deviceId ? D.devices[view.box.deviceId] : null;
  // Always Claude first: the agent lists ready engines first, and the rows must not swap on a sign-in.
  view.accounts = ['claude', 'codex'].map(id => (device?.engines || []).find(engine => engine.id === id && engine.login)).filter(Boolean).map(engine => ({ engine: engine.id, signedIn: Boolean(engine.account), ok: engine.ok }));
  if (view.box) view.box.screen = Boolean(device?.screen && agentStreams.has(device.id) && !device.unlinking);
  return view;
});

/* Sign-in to a person's own Claude or ChatGPT account on their cloud computer. The program inside runs its
   own sign-in; the site shows the link it printed and passes the code from the provider's page on. Nothing
   of it is kept here: no log line, no saved field. */

function signInDevice(user, id, engineId) {
  needUser(user);
  if (!writeLimit(user.id)) fail(429, 'Слишком много запросов подряд');
  const device = D.devices[id];
  if (!device || device.ownerId !== user.id || device.revoked) fail(404, 'Компьютер не найден');
  if (!['claude', 'codex'].includes(engineId)) fail(400, 'Войти можно в Claude или ChatGPT');
  const engine = (device.engines || []).find(item => item.id === engineId);
  if (!engine?.login) fail(409, versionAtLeast(device.version, '0.9.0') ? 'Вход своим аккаунтом есть только на облачном ПК' : 'Перезапусти облачный ПК — он обновится и научится входить в аккаунт');
  return device;
}

on('POST', '/api/devices/:id/sign-in', async ({ user, params, body }) => {
  const device = signInDevice(user, params.id, String(body.engine || ''));
  const prompt = await callAgent(device, 'sign-in', { engine: body.engine }, 30000);
  const url = /^https:\/\/[^\s"'<>]{8,2000}$/.test(String(prompt.url || '')) ? prompt.url : fail(502, 'Программа не дала ссылку для входа — попробуй ещё раз');
  return { engine: body.engine, url, code: cleanText(prompt.code, 20), needsCode: Boolean(prompt.needsCode) };
});

on('POST', '/api/devices/:id/sign-in/code', async ({ user, params, body }) => {
  const device = signInDevice(user, params.id, 'claude');
  const code = String(body.code || '').trim();
  if (!code || code.length > 2000) fail(400, 'Вставь код со страницы Claude');
  await callAgent(device, 'sign-in-code', { code }, 60000);
  return { ok: true };
});

on('POST', '/api/devices/:id/sign-out', async ({ user, params, body }) => {
  const device = signInDevice(user, params.id, String(body.engine || ''));
  await callAgent(device, 'sign-out', { engine: body.engine }, 30000);
  return { ok: true };
});
on('POST', '/api/box/start', async ({ request, user, body }) => {
  needUser(user);
  if (!admin.featureOn('boxes')) fail(503, 'Облачный ПК временно выключен');
  try { return await boxes.start(user, String(body.size || 'standard'), siteOrigin(request)); } catch (error) { fail(error.status || 500, error.message); }
});
on('POST', '/api/box/stop', async ({ user }) => { needUser(user); return await boxes.stop(user); });
// The person looks at the box's projects: it is in use, the idle timer starts over.
on('POST', '/api/box/touch', async ({ user }) => { needUser(user); const box = D.boxes?.[user.id]; if (box?.deviceId) boxes.touch(box.deviceId); return { ok: true }; });

// The cloud computer asks every minute whether it should still run (agent/box-boot.sh). If this server is gone for
// half an hour, or answers that the computer is stopped, the computer saves what it can and shuts itself down:
// a machine this server forgot, or cannot reach to stop, must not run and cost money on its own.
on('GET', '/api/agent/box/alive', async ({ device }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const box = boxes.byDevice(device.id);
  return { keep: Boolean(box && ['starting', 'running'].includes(box.status)) };
});
on('GET', '/api/agent/box/snapshot', async ({ device, response }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const box = boxes.byDevice(device.id) || fail(404, 'Это не облачный компьютер');
  const file = await boxes.store.read(box.id);
  if (!file) { response.writeHead(204, { 'Cache-Control': 'no-store' }); response.end(); return null; }
  response.writeHead(200, { 'Content-Type': 'application/gzip', ...(file.size ? { 'Content-Length': file.size } : {}), 'Cache-Control': 'no-store' });
  file.stream.pipe(response);
  return null;
});
on('PUT', '/api/agent/box/snapshot', async ({ device, request }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const box = boxes.byDevice(device.id) || fail(404, 'Это не облачный компьютер');
  if (Number(request.headers['content-length'] || 0) > BOX_SNAPSHOT_LIMIT) fail(413, 'Файлы облачного компьютера больше 3 ГБ — убери лишнее');
  let size = 0;
  const { Transform } = await import('node:stream');
  const limit = new Transform({ transform(chunk, encoding, done) { size += chunk.length; done(size > BOX_SNAPSHOT_LIMIT ? new Error('too big') : null, chunk); } });
  request.pipe(limit);
  try { await boxes.store.write(box.id, limit); } catch { fail(413, 'Файлы не сохранились'); }
  box.savedAt = Date.now();
  box.savedBytes = size;
  // The last save on the way out: the computer is done, its minutes stop here and it can start again.
  if (box.status === 'stopping') {
    Object.assign(box, { status: 'stopped', taskId: '' });
    finishUnlink(box);
    pushTo([box.ownerId], 'box', { status: box.status });
  }
  db.save();
  return { ok: true, bytes: size };
});

on('POST', '/api/agent/claim', async ({ request, body }) => {
  if (!authLimit(clientIp(request))) fail(429, 'Слишком много попыток');
  const code = String(body.code || '').trim().toUpperCase();
  const entry = D.pairCodes[code];
  if (!entry || entry.expiresAt < Date.now()) fail(401, 'Код не найден или устарел. Открой «ИИ-мир → Подключить» и возьми новый.');
  delete D.pairCodes[code];
  const raw = token();
  const device = { id: `d-${randomUUID().slice(0, 12)}`, ownerId: entry.userId, name: cleanText(body.name, 60) || 'Компьютер', platform: cleanText(body.platform, 30), tokenHash: sha256(raw), allow: MODES.includes(body.allow) ? body.allow : 'edit', engines: [], createdAt: Date.now(), lastSeen: Date.now() };
  D.devices[device.id] = device;
  db.save();
  pushTo([entry.userId], 'paired', { deviceId: device.id, name: device.name });
  return { token: raw, deviceId: device.id, owner: D.users[entry.userId]?.handle };
});

on('GET', '/api/agent/stream', async ({ request, response, device }) => {
  if (!device) fail(401, 'Устройство не привязано');
  agentStreams.get(device.id)?.end();
  openStream(request, response);
  agentStreams.set(device.id, response);
  device.lastSeen = Date.now();
  notifyDevice(device);
  for (const task of Object.values(D.tasks).sort((left, right) => left.createdAt - right.createdAt)) {
    if (task.status === 'waiting' && D.workspaces[task.workspaceId]?.deviceId === device.id && deliverTask(task)) updateTask(task, { status: 'sent' });
  }
  request.on('close', () => {
    if (agentStreams.get(device.id) === response) {
      agentStreams.delete(device.id);
      device.lastSeen = Date.now();
      db.save();
      notifyDevice(device);
    }
  });
  return null;
});

on('POST', '/api/agent/hello', async ({ device, body }) => {
  if (!device) fail(401, 'Устройство не привязано');
  device.lastSeen = Date.now();
  // A cloud computer being unlinked only saves its files and stops: its folders do not come back.
  if (device.unlinking) return { workspaces: {}, deviceId: device.id, cloud: null };
  device.allow = MODES.includes(body.allow) ? body.allow : device.allow;
  const enginesBefore = JSON.stringify(device.engines || []);
  device.engines = (Array.isArray(body.engines) ? body.engines : []).slice(0, 8).map(cleanEngine);
  const enginesChanged = JSON.stringify(device.engines) !== enginesBefore;
  if (body.name) device.name = cleanText(body.name, 60);
  device.version = cleanText(body.version, 20);
  // A computer with a desktop (a cloud computer with a card) can show its screen in the browser.
  const screenBefore = Boolean(device.screen);
  device.screen = body.screen === true;
  const reported = Array.isArray(body.workspaces) ? body.workspaces.slice(0, 30) : [];
  const mapping = {};
  const changed = [];
  const forgotten = new Set(device.forgotten || []);
  for (const item of reported) {
    const key = cleanText(item.key, 64);
    if (!key || forgotten.has(key)) continue;
    let workspace = Object.values(D.workspaces).find(entry => entry.deviceId === device.id && entry.key === key);
    if (!workspace) {
      workspace = { id: `w-${randomUUID().slice(0, 12)}`, deviceId: device.id, ownerId: device.ownerId, key, shares: [], createdAt: Date.now() };
      D.workspaces[workspace.id] = workspace;
    }
    // Agents from 0.6.0 report the folder's public repository (origin on GitHub, GitLab, Codeberg, Bitbucket).
    const remote = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org|bitbucket\.org)\/[\w.-]+\/[\w.-]+$/.test(String(item.remote || '')) ? item.remote : '';
    const next = { name: cleanText(item.name, 80) || 'Проект', branch: cleanText(item.branch, 120), dirty: Number(item.dirty) || 0, isGit: Boolean(item.isGit), remote, present: true };
    if (Object.entries(next).some(([name, value]) => workspace[name] !== value)) changed.push(workspace);
    Object.assign(workspace, next);
    mapping[key] = workspace.id;
  }
  for (const workspace of Object.values(D.workspaces)) {
    if (workspace.deviceId === device.id && !mapping[workspace.key] && workspace.present !== false) { workspace.present = false; changed.push(workspace); }
  }
  const running = new Set(Array.isArray(body.running) ? body.running : []);
  for (const task of Object.values(D.tasks)) {
    if (['sent', 'queued', 'running'].includes(task.status) && D.workspaces[task.workspaceId]?.deviceId === device.id && !running.has(task.id) && Date.now() - task.createdAt > 15000) {
      updateTask(task, { status: 'interrupted', finishedAt: Date.now() }, [{ kind: 'error', text: 'Агент перезапустился, задача прервана', t: Date.now() }]);
    }
  }
  db.save();
  // A sign-in finished on the computer, or an engine went missing: the pages showing it learn at once.
  if (changed.length || body.first || enginesChanged) notifyDevice(device);
  if (screenBefore !== device.screen) { const box = boxes.byDevice(device.id); if (box) pushTo([box.ownerId], 'box', { status: box.status }); }
  // The newest agent the site hands out: an older one updates itself between tasks.
  const stillThere = new Set(reported.map(item => cleanText(item.key, 64)));
  if (device.forgotten?.length && !boxes.byDevice(device.id)) device.forgotten = device.forgotten.filter(key => stillThere.has(key));
  return { workspaces: mapping, deviceId: device.id, cloud: cloud.access(device), agent: AGENT_LATEST, forget: device.forgotten || [] };
});

on('POST', '/api/agent/reply', async ({ device, request }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const body = await readJson(request, 4 * 1024 * 1024);
  const entry = pending.get(String(body.id || ''));
  if (entry && entry.deviceId === device.id) {
    pending.delete(body.id);
    if (body.ok) entry.resolve(body.data && typeof body.data === 'object' ? body.data : {});
    else entry.reject(new HttpError(422, cleanText(body.error, 300) || 'Ошибка на компьютере'));
  }
  return { ok: true };
});

on('POST', '/api/agent/events', async ({ device, request }) => {
  if (!device) fail(401, 'Устройство не привязано');
  const body = await readJson(request, 2 * 1024 * 1024);
  const task = D.tasks[String(body.taskId || '')];
  if (!task || D.workspaces[task.workspaceId]?.deviceId !== device.id) return { ok: false };
  // Agents from 0.21.0 number their batches and send one again when the answer got lost: a batch the task
  // already has is skipped.
  if (Number.isInteger(body.batch) && body.batch > 0) {
    if (body.batch <= (task.agentBatch || 0)) return { ok: true, repeated: true };
    task.agentBatch = body.batch;
  }
  // A draft — the words the model is writing now — is not a step: the newest one is shown until the finished
  // text, a tool call or the end of the task takes its place. A helper's draft is not shown.
  let draft;
  const events = [];
  for (const event of (Array.isArray(body.events) ? body.events : []).map(sanitizeEvent).filter(Boolean)) {
    if (event.kind === 'draft') { if (!event.parent) draft = { text: event.text || '', of: event.of === 'thinking' ? 'thinking' : 'text' }; continue; }
    if (!event.parent && ['text', 'thinking', 'tool', 'done', 'error'].includes(event.kind)) draft = null;
    events.push(event);
  }
  if (['done', 'error', 'cancelled'].includes(body.status)) draft = null;
  if (draft) taskDrafts.set(task.id, draft); else if (draft === null) taskDrafts.delete(task.id);
  const patch = {};
  if (['queued', 'running', 'done', 'error', 'cancelled'].includes(body.status)) patch.status = body.status;
  if (['done', 'error', 'cancelled'].includes(body.status)) patch.finishedAt = Date.now();
  for (const event of events) {
    if (event.sessionId) patch.sessionId = event.sessionId;
    if (typeof event.costUsd === 'number') patch.costUsd = event.costUsd;
  }
  // Only a draft: the open pages get it at once, nothing is saved.
  if (!events.length && !Object.keys(patch).length) {
    const workspace = D.workspaces[task.workspaceId];
    if (draft !== undefined && workspace) pushTo(workspaceAudience(workspace), 'task', { workspaceId: workspace.id, task: taskSummary(task), events: [] });
  } else updateTask(task, patch, events);
  boxes.touch(device.id);
  return { ok: true };
});

/* Static files */

// Site files: an ETag lets a returning browser get «304, nothing changed» instead of the whole bundle
// again, and text files are compressed once per deploy and kept in memory.
const textTypes = /^(text\/|application\/(json|javascript|manifest\+json)|image\/svg)/;
const fileCache = new Map();
async function serveFile(request, response, file, cache = 'no-cache') {
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    const type = types[path.extname(file)] ?? 'application/octet-stream';
    // The page's Content-Security-Policy is part of the tag: CloudFront keeps the headers it stored with a page
    // when the server answers «304, nothing changed», so a new policy for an unchanged index.html would never
    // reach anyone.
    // So are the headers of a cross-origin isolated page (/app).
    const policy = createHash('sha256').update(['Content-Security-Policy', 'Cross-Origin-Opener-Policy', 'Cross-Origin-Embedder-Policy', 'Cross-Origin-Resource-Policy'].map(name => response.getHeader(name)).filter(Boolean).join('|')).digest('base64url').slice(0, 8);
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}-${policy}"`;
    const headers = { 'Content-Type': type, 'Cache-Control': cache, ETag: etag, Vary: 'Accept-Encoding' };
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers); return response.end(); }
    const text = textTypes.test(type);
    let entry = text ? fileCache.get(file) : null;
    if (!entry || entry.etag !== etag) {
      entry = { etag, raw: await readFile(file) };
      if (text) fileCache.set(file, entry);
    }
    const encoding = text && entry.raw.length > 1024 ? encodingFor(request) : '';
    if (encoding) {
      entry[encoding] ||= compress(entry.raw, encoding, 9);
      response.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': entry[encoding].length });
      return response.end(entry[encoding]);
    }
    response.writeHead(200, { ...headers, 'Content-Length': entry.raw.length });
    response.end(entry.raw);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Файл не найден');
  }
}

// The code of the page put together and named by its contents (server/assets.mjs): on the live server, and with
// ASSETS=1. Elsewhere the page is served from src/ as it is written, so an edit shows after a reload.
const assets = process.env.NODE_ENV === 'production' || process.env.ASSETS === '1'
  ? createAssets({ srcDir: staticRoot, keepDir: path.join(DATA_DIR, 'assets'), log: text => console.log(text) }) : null;

// New and changed pages are told to Bing, Yandex and the others at once (server/indexnow.mjs). Only from the live
// site: INDEXNOW=0 turns it off, INDEXNOW_URL sends it elsewhere (a test).
const indexNow = process.env.INDEXNOW !== '0' && (process.env.INDEXNOW_URL || (process.env.NODE_ENV === 'production' && /^https:/.test(process.env.PUBLIC_URL || '')))
  ? createIndexNow({ D, save: () => db.save(), origin: process.env.PUBLIC_URL.replace(/\/$/, ''), marks: () => pages.marks(process.env.PUBLIC_URL.replace(/\/$/, '')), log: text => console.log(text), ...(process.env.INDEXNOW_URL ? { endpoint: process.env.INDEXNOW_URL } : {}) }) : null;

function sendPacked(request, response, entry, headers) {
  if (headers.ETag && request.headers['if-none-match'] === headers.ETag) { response.writeHead(304, headers); return response.end(); }
  const encoding = encodingFor(request);
  const bytes = encoding ? entry[encoding] : entry.raw;
  response.writeHead(200, { ...headers, ...(encoding ? { 'Content-Encoding': encoding } : {}), 'Content-Length': bytes.length });
  return response.end(request.method === 'HEAD' ? undefined : bytes);
}

async function serveAsset(request, response, name) {
  const entry = await assets?.file(name);
  if (!entry) { response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return response.end('Файл не найден'); }
  return sendPacked(request, response, entry, { 'Content-Type': entry.type, 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding' });
}

// The address the pages name as theirs. A Host header can hold anything, so only a plain one is taken.
function pageOrigin(request) {
  return process.env.PUBLIC_URL || /^[\w.-]+(:\d+)?$/.test(request.headers.host || '') ? siteOrigin(request) : 'https://dotop.app';
}

// The page at / with what the site is and its newest posts in words (pages.shell), made again only when they change.
const shells = new Map();
async function shellPage(source, origin) {
  const text = pages.shell(source.text, origin);
  const kept = shells.get(origin);
  if (kept?.text === text) return kept;
  const made = { ...(await pack(Buffer.from(text))), text, scriptHash: source.scriptHash, tag: createHash('sha256').update(text).digest('base64url').slice(0, 16) };
  if (shells.size > 8) shells.clear();
  shells.set(origin, made);
  return made;
}

// robots.txt, the map of the site, the posts and the pages about dotop.
async function serveOpenPage(request, response, page) {
  // Without a word on it CloudFront keeps a redirect for a day, and an address that has a page of its own by then still leads away.
  if (page.location) { response.writeHead(page.status, { Location: page.location, 'Cache-Control': 'no-cache' }); return response.end(); }
  if (page.script) response.setHeader('Content-Security-Policy', String(response.getHeader('Content-Security-Policy')).replace("script-src 'self'", `script-src 'self' ${page.script}`));
  const raw = Buffer.from(page.text);
  const encoding = encodingFor(request);
  const headers = { 'Content-Type': page.type, 'Cache-Control': 'no-cache', ETag: `"${createHash('sha256').update(page.text).digest('base64url').slice(0, 16)}"`, Vary: 'Accept-Encoding' };
  if (page.status === 200 && request.headers['if-none-match'] === headers.ETag) { response.writeHead(304, headers); return response.end(); }
  const bytes = encoding ? compress(raw, encoding, 5) : raw;
  response.writeHead(page.status, { ...headers, ...(encoding ? { 'Content-Encoding': encoding } : {}), 'Content-Length': bytes.length });
  return response.end(request.method === 'HEAD' ? undefined : bytes);
}

// The page with its small scripts inside: its policy names them by their hash. The tag of the page changes with
// the policy too (see serveFile).
function servePage(request, response, page) {
  response.setHeader('Content-Security-Policy', String(response.getHeader('Content-Security-Policy')).replace("script-src 'self'", `script-src 'self'${page.scriptHash ? ` ${page.scriptHash}` : ''}`));
  const policy = createHash('sha256').update(['Content-Security-Policy', 'Cross-Origin-Opener-Policy'].map(name => response.getHeader(name)).filter(Boolean).join('|')).digest('base64url').slice(0, 8);
  return sendPacked(request, response, page, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: `"${page.tag}-${policy}"`, Vary: 'Accept-Encoding' });
}

function inside(base, relative) {
  const file = path.resolve(base, `.${relative}`);
  return file === base || file.startsWith(`${base}${path.sep}`) ? file : null;
}

const RUNNER_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net; style-src 'unsafe-inline'";
// 'wasm-unsafe-eval' and blob: workers are for the Linux of a phone's page (src/linux.js): it compiles its kernel
// and the guest's hot code to WebAssembly, in a worker the SDK starts from a blob.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'wasm-unsafe-eval'; media-src 'self' blob: data:; connect-src 'self' https://api.github.com; frame-src 'self' https:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

// Answers being written now, and whether this server is on its way out (see the end of the file).
let answering = 0;
let closing = false;
const server = http.createServer(async (request, response) => {
  answering += 1;
  response.once('close', () => { answering -= 1; });
  if (closing) response.setHeader('Connection', 'close');
  for (const [name, value] of Object.entries(securityHeaders)) response.setHeader(name, value);
  response.encoding = encodingFor(request);
  const url = new URL(request.url, 'http://localhost');
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { pathname = '/'; }
  if (pathname.startsWith('/llm/')) {
    try { await cloud.handle(request, response, pathname); } catch (error) { console.error('cloud:', error); if (!response.headersSent) sendJson(response, 500, { type: 'error', error: { type: 'api_error', message: 'Ошибка сервера' } }); }
    return;
  }
  if (pathname.startsWith('/preview/')) {
    try { await handlePreview(request, response, url); } catch (error) { console.error('preview:', error); if (!response.headersSent) { response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); response.end('Ошибка превью'); } }
    return;
  }
  if (pathname.startsWith('/api/')) {
    // Data for the page, not a result of a search (robots.txt leaves it open: a crawler that runs the page needs it).
    response.setHeader('X-Robots-Tag', 'noindex');
    const route = routes.find(item => item.method === request.method && item.regex.test(pathname));
    if (!route) return sendJson(response, 404, { error: 'Не найдено' });
    try {
      const isAgent = pathname.startsWith('/api/agent/');
      const formPost = request.method === 'POST' && /^\/api\/auth\/oauth\/[^/]+\/callback$/.test(pathname);
      const rawPart = request.method === 'PUT' && /^\/api\/uploads\/parts\/[^/]+$/.test(pathname);
      if (!isAgent && !formPost && !rawPart && !['/api/uploads', '/api/files'].includes(pathname) && !['GET', 'HEAD'].includes(request.method) && !String(request.headers['content-type'] || '').startsWith('application/json')) fail(415, 'Нужен JSON');
      const params = route.regex.exec(pathname).groups || {};
      const needsBody = ['POST', 'PATCH', 'DELETE'].includes(request.method) && !['/api/projects', '/api/uploads', '/api/files', '/api/agent/reply', '/api/agent/events', '/api/payments/cryptobot', '/api/payments/nowpayments', '/api/payments/creem', '/api/payments/telegram'].includes(pathname) && !(request.method === 'PATCH' && /^\/api\/projects\/[^/]+$/.test(pathname)) && !/^\/api\/agent\/(tasks\/[^/]+\/(shots|images)|preview\/[^/]+)$/.test(pathname);
      // Updates carry up to twenty blocks of text: their JSON is larger than any other form on the site.
      const wideBody = ['/api/agent/updates', '/api/agent/post'].includes(pathname) || /^\/api\/projects\/[^/]+\/updates(\/[^/]+)?$/.test(pathname);
      // A bug from the player brings the recording of the whole game with it.
      const bugBody = /^\/api\/projects\/[^/]+\/bugs$/.test(pathname);
      const body = formPost ? await readForm(request) : needsBody ? await readJson(request, bugBody ? RECORD_BYTES : wideBody ? 256 * 1024 : 64 * 1024) : {};
      const user = isAgent ? null : currentUser(request);
      const lang = requestLang(request);
      if (user && lang && user.lang !== lang) { user.lang = lang; db.save(); }
      const result = await route.handler({ request, response, params, query: url.searchParams, body, user, device: isAgent ? currentDevice(request) : null });
      if (user && !isAgent && !['GET', 'HEAD'].includes(request.method)) {
        try { syncAfter(request.method, pathname, user, tabId(request.headers['x-dotop-tab'] || url.searchParams.get('tab')), result); } catch (error) { console.error('live:', error); }
      }
      if (result === null) return;
      if (result.body && result.headers) sendJson(response, 200, result.body, result.headers);
      else sendJson(response, 200, result);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      if (!response.headersSent) sendJson(response, error.status || 500, { error: error instanceof HttpError ? error.message : 'Ошибка сервера' });
    }
    return;
  }
  // The deployed commit (GIT_COMMIT on AWS, RENDER_GIT_COMMIT on Render): a deploy check asks this, not the whole bundle.
  if (pathname === '/healthz') return sendJson(response, 200, { ok: true, commit: deployedCommit(), video: (await videos.available()) ? 'ffmpeg' : 'none' });
  // The recorder goes into the pages of other people's games (src/replay.js): any site may load it, and the CDN
  // keeps it, so a game opens at the same speed when this server restarts.
  if (pathname === '/replay.js' || pathname === '/replay-run.mjs') {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return serveFile(request, response, path.join(staticRoot, pathname.slice(1)), 'public, max-age=600, s-maxage=600, stale-while-revalidate=86400, stale-if-error=604800');
  }
  if (pathname === '/agent.mjs') return serveFile(request, response, agentFile);
  if (pathname === '/box-boot.sh') return serveFile(request, response, path.join(root, 'agent', 'box-boot.sh'));
  if (pathname === '/android.sh') return serveFile(request, response, path.join(root, 'agent', 'android.sh'));
  if (pathname.startsWith('/vendor/unkernel/') || pathname.startsWith('/vendor/xterm/')) {
    const handled = linuxFiles.handle(request, response, pathname);
    if (handled !== false) return handled;
    return sendJson(response, 404, { error: 'Файл не найден' });
  }
  if (pathname === '/vendor/mediabunny.mjs') return serveFile(request, response, mediabunnyFile, 'public, max-age=86400');
  if (pathname.startsWith('/vendor/novnc/')) {
    const relative = pathname.slice('/vendor/novnc/'.length);
    if (!/^(core|vendor\/pako)\/[\w/.-]+\.js$/.test(relative) || relative.includes('..')) return sendJson(response, 404, { error: 'Файл не найден' });
    return serveFile(request, response, path.join(novncDir, relative), 'public, max-age=86400');
  }
  if (pathname.startsWith('/uploads/')) {
    const name = pathname.slice('/uploads/'.length);
    // Task files and task pictures are private: they have routes of their own that check who asks.
    if (!/^[\w.-]+$/.test(name) || name.startsWith('f-') || name.startsWith('s-') || name.startsWith('r-')) return sendJson(response, 404, { error: 'Файл не найден' });
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || '');
    const headers = { 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
    // Video comes in slices of up to 4 MB: the player asks for the rest itself, and the server never
    // holds a whole 300 MB file in memory for one request.
    if (range && (range[1] || range[2])) {
      const head = await db.getUploadRange(name, 0, 0).catch(() => null);
      if (!head) return sendJson(response, 404, { error: 'Файл не найден' });
      const total = head.size;
      const start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
      const asked = range[1] && range[2] ? Math.min(total - 1, Number(range[2])) : total - 1;
      if (start >= total || start > asked) { response.writeHead(416, { 'Content-Range': `bytes */${total}` }); return response.end(); }
      const end = Math.min(asked, start + RANGE_SLICE - 1);
      const part = await db.getUploadRange(name, start, end - start + 1).catch(() => null);
      if (!part) return sendJson(response, 404, { error: 'Файл не найден' });
      response.writeHead(206, { ...headers, 'Content-Type': part.type, 'Content-Range': `bytes ${start}-${start + part.bytes.length - 1}/${total}`, 'Content-Length': part.bytes.length });
      return response.end(part.bytes);
    }
    // The whole file is sent slice by slice too.
    const head = await db.getUploadRange(name, 0, 0).catch(() => null);
    if (!head) return sendJson(response, 404, { error: 'Файл не найден' });
    response.writeHead(200, { ...headers, 'Content-Type': head.type, 'Content-Length': head.size });
    if (request.method === 'HEAD') return response.end();
    for (let offset = 0; offset < head.size; offset += RANGE_SLICE) {
      const part = await db.getUploadRange(name, offset, RANGE_SLICE).catch(() => null);
      if (!part?.bytes.length || response.destroyed) return response.destroy();
      if (!response.write(part.bytes)) await new Promise(resolve => { response.once('drain', resolve); response.once('close', resolve); });
    }
    return response.end();
  }
  // The runner of a phone's code (src/runner.html): a sandbox with an origin of its own, so the code the AI
  // writes cannot reach the person's account; Python comes from the Pyodide CDN.
  // /runner-isolated.html is the same, for the page at /app: a frame of a cross-origin isolated page.
  if (pathname === '/runner.html' || pathname === '/runner-isolated.html') {
    response.removeHeader('X-Frame-Options');
    response.setHeader('Content-Security-Policy', RUNNER_CSP);
    if (pathname === '/runner-isolated.html') for (const [name, value] of Object.entries(ISOLATED_FRAME)) response.setHeader(name, value);
  }
  // The page at /app is the page at /, cross-origin isolated: there a phone's Linux (src/linux.js) runs on several
  // CPUs, which share memory between threads. src/isolate.js sends a browser that runs that Linux there.
  if (pathname === '/app') {
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  }
  if (pathname.startsWith('/assets/')) return serveAsset(request, response, pathname.slice('/assets/'.length));
  const built = assets?.page();
  if (['GET', 'HEAD'].includes(request.method)) {
    if (pathname === '/' || pathname === '/app' || pathname === '/index.html') return servePage(request, response, await shellPage(built || { text: await readFile(path.join(staticRoot, 'index.html'), 'utf8'), scriptHash: '' }, pageOrigin(request)));
    if (indexNow && pathname === `/${indexNow.key}.txt`) return serveOpenPage(request, response, { status: 200, type: 'text/plain; charset=utf-8', text: indexNow.key });
    const open = pages.page(pathname, pageOrigin(request));
    if (open) return serveOpenPage(request, response, open);
  }
  if (built && pathname === '/sw.js') return sendPacked(request, response, built.worker, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', ETag: `"${built.worker.tag}"`, Vary: 'Accept-Encoding' });
  const file = inside(staticRoot, pathname === '/' || pathname === '/app' ? '/index.html' : pathname === '/runner-isolated.html' ? '/runner.html' : pathname);
  if (!file) return sendJson(response, 403, { error: 'Нет доступа' });
  return serveFile(request, response, file);
});

// The cheapest answer there is: the background check (src/lab/background.html) asks it to see whether a phone's
// page still reaches the network while it is not on screen.
on('GET', '/api/ping', async () => ({ at: Date.now() }));

on('GET', '/api/events', async ({ request, response, user, query }) => {
  needUser(user);
  openStream(request, response);
  response.tab = tabId(query.get('tab'));
  if (!browserStreams.has(user.id)) browserStreams.set(user.id, new Set());
  browserStreams.get(user.id).add(response);
  sse(response, 'hello', { at: Date.now() });
  request.on('close', () => {
    browserStreams.get(user.id)?.delete(response);
    if (!browserStreams.get(user.id)?.size) browserStreams.delete(user.id);
  });
  return null;
});

// A 40 MB upload in one request (an old page) from a phone on a slow connection can take longer than Node's
// default five minutes; CloudFront streams the upload body straight through to here.
server.requestTimeout = 15 * 60 * 1000;

// Open Linux networks (wisp.mjs) per person: a page keeps one, a reload briefly two. A page Safari closed (out of
// memory, or in the background) may leave its socket open behind CloudFront: a new one replaces the oldest instead
// of being refused, and a socket that answers no ping for a few minutes is closed. The pings also keep CloudFront
// from closing a quiet one.
const WISP_PER_PERSON = 3;
const WISP_PING_MS = Number(process.env.LINUX_NET_PING_MS) || 30000;
const WISP_SILENT_MS = WISP_PING_MS * 6;
const wispSockets = new Map();

// WebSocket for the screens of cloud computers: the page of the owner (signed in, from this site) and the agent
// with the one-time key it got in its command stream.
server.on('upgrade', (request, socket, head) => {
  socket.on('error', () => {});
  try {
    const url = new URL(request.url, 'http://localhost');
    const agentMatch = /^\/api\/agent\/screen\/([\w-]{8,64})$/.exec(url.pathname);
    if (agentMatch) {
      const connection = acceptWebSocket(request, socket, head);
      if (connection) screens.openAgent(agentMatch[1], url.searchParams.get('key'), connection);
      return;
    }
    // Only a page of this site: another site cannot open a socket here with the person's cookie.
    const origin = String(request.headers.origin || '');
    const host = String(request.headers['x-forwarded-host'] || request.headers.host || '');
    const allowed = [host, process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).host : ''].filter(Boolean);
    let originHost = '';
    try { originHost = new URL(origin).host; } catch {}
    const foreign = Boolean(origin) && !allowed.includes(originHost);
    // The network of the Linux in a phone's page (wisp.mjs): the person's key from /api/linux (a worker of the
    // page may send Origin «null»), a few sockets at a time. Under /api/, where CloudFront passes everything.
    if (url.pathname === '/api/linux/net') {
      const user = linuxNetUser(url.searchParams.get('key'));
      if (!user || (foreign && origin !== 'null')) return refuseUpgrade(socket, 403, 'Forbidden');
      const connection = acceptWebSocket(request, socket, head);
      if (!connection) return;
      const before = wispSockets.get(user.id) || [];
      const replaced = before.slice(0, Math.max(0, before.length - (WISP_PER_PERSON - 1)));
      wispSockets.set(user.id, [...before.filter(item => !replaced.includes(item)), connection]);
      for (const old of replaced) old.close(1008, 'replaced by a newer page');
      const beat = setInterval(() => { if (Date.now() - connection.heard > WISP_SILENT_MS) connection.close(1001, 'no answer'); else connection.ping(); }, WISP_PING_MS);
      beat.unref?.();
      serveWisp(connection, {
        onclose: stats => {
          clearInterval(beat);
          const left = (wispSockets.get(user.id) || []).filter(item => item !== connection);
          if (left.length) wispSockets.set(user.id, left); else wispSockets.delete(user.id);
          if (stats.up + stats.down > 1024 * 1024) console.log(`linux: ${user.id} ${stats.streams} соединений, ${Math.round(stats.up / 1048576)} МБ туда, ${Math.round(stats.down / 1048576)} МБ обратно`);
        }
      });
      return;
    }
    const pageMatch = /^\/api\/devices\/([\w-]{4,64})\/screen$/.exec(url.pathname);
    if (!pageMatch) return refuseUpgrade(socket, 404, 'Not Found');
    const user = currentUser(request);
    const device = D.devices[pageMatch[1]];
    if (!user || !device || device.ownerId !== user.id || device.revoked || device.unlinking) return refuseUpgrade(socket, 403, 'Forbidden');
    if (foreign) return refuseUpgrade(socket, 403, 'Forbidden');
    if (!device.screen || !agentStreams.has(device.id)) return refuseUpgrade(socket, 409, 'Conflict');
    const connection = acceptWebSocket(request, socket, head);
    if (connection) screens.openBrowser(connection, device);
  } catch {
    refuseUpgrade(socket, 400, 'Bad Request');
  }
});

// On AWS systemd keeps the port itself (deploy/aws/prostim.socket) and hands it over: while a new version starts,
// what people ask waits in the port's queue for a second or two instead of getting «502».
const givenPort = Number(process.env.LISTEN_FDS) > 0 && Number(process.env.LISTEN_PID) === process.pid;
delete process.env.LISTEN_FDS;
delete process.env.LISTEN_PID;
server.listen(...(givenPort ? [{ fd: 3 }] : [PORT, HOST]), () => {
  // How full the storage is, right in the Render logs; unused files are swept a minute after start and every 6 hours.
  storageReport('при старте');
  setTimeout(() => cleanStorage('после чистки'), 60 * 1000).unref?.();
  setInterval(() => cleanStorage('по расписанию'), 6 * 3600 * 1000).unref?.();
  setTimeout(() => syncAllSteam().catch(() => {}), 20 * 1000).unref?.();
  if (indexNow) {
    setTimeout(indexNow.sync, Number(process.env.INDEXNOW_WAIT) || 60 * 1000).unref?.();
    setInterval(indexNow.sync, 10 * 60 * 1000).unref?.();
  }
  setInterval(() => boxes.tick().catch(error => console.error('boxes:', error.message)), 60 * 1000).unref?.();
  setInterval(() => sweepPayments().catch(error => console.error('payments:', error.message)), SWEEP_EVERY).unref?.();
  setInterval(() => syncAllSteam().catch(() => {}), STEAM_EVERY).unref?.();
  console.log(`dotop: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  // What the sign-in screen will offer: visible in the Render logs right after a deploy.
  console.log(`Оплата: ${paymentsMode() === 'live' ? payMethods().map(item => item.id).join(', ') : paymentsMode() === 'test' ? 'тестовый режим' : 'выключена'}`);
  console.log(`Почта: ${mailer.kind || 'не настроена'}${mailer.real ? ` (от ${mailer.from.email})` : ''} · вход через: ${oauthProviders().join(', ') || 'только ник и почта'}`);
  if (mailer.kind === 'smtp' && process.env.RENDER) console.log('Письма идут по SMTP: на бесплатном плане Render порты 25, 465 и 587 закрыты — нужен платный план или RESEND_API_KEY / BREVO_API_KEY.');
});

// Going out (a new version is deployed): no new questions from here on, the ones being answered get up to three
// seconds, the data is written, and the open channels of the pages end — they come back to the new server by
// themselves (`retry` in openStream).
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    server.close();
    server.closeIdleConnections?.();
    const channels = [browserStreams, agentStreams].reduce((sum, list) => sum + [...list.values()].reduce((count, item) => count + (item instanceof Set ? item.size : 1), 0), 0);
    const until = Date.now() + 3000;
    while (answering > channels && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50));
    try { await db.flush(); } catch { process.exit(1); }
    process.exit(0);
  });
}

// Something nobody waited for failed: it goes to the log with its place in the code, and the server keeps working.
process.on('unhandledRejection', error => console.error('unhandledRejection:', error));
