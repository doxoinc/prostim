// Statistics for authors: how each post is watched and how the account grows.
//
// Every post keeps a record a day (UTC days, the last 90): shows and views, people who watched it for the first
// time and people who came back to it (after 30 minutes away), opens of the whole post and second opens, watch
// time and how far people watched (retention), likes, saves, comments, shares, reposts, watchers, follows that
// came from the post, link taps and Steam wishlists. Each new session of a viewer also notes where they are
// (the country CloudFront tells), where they came from (feed, following, search, a profile, a link…), their
// device and the hour. The account keeps its own days: viewers of all its posts, profile views, new and lost
// followers. The author's own views and bots are not counted.
//
// A viewer is a salted hash of the account, or of the id the page keeps in localStorage, or of the address.
// A post remembers its last few thousand viewers, the account a few more, to tell a new one from one coming back.
import { createHash, randomBytes } from 'node:crypto';
import { QUICK_SKIP_MS } from '../src/recommend.js';

export const KEEP_DAYS = 90;
export const RETURN_GAP_MS = 30 * 60 * 1000;
export const STAT_PERIODS = [7, 28, 90];
export const VIEW_MILESTONES = [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000];
export const FOLLOWER_MILESTONES = [10, 100, 1000, 10000, 100000, 1000000];
export const SOURCES = ['feed', 'following', 'search', 'profile', 'link', 'notice', 'messages', 'other'];
export const DEVICES = ['phone', 'tablet', 'desktop'];
const POST_VIEWERS = 4000;
const ACCOUNT_VIEWERS = 8000;
const RETENTION_STEPS = 11;

// Short keys in the stored days, full names in what the page gets.
const POST_FIELDS = { impressions: 'i', views: 'v', viewers: 'u', returns: 'r', opens: 'o', reopens: 'ro', watchMs: 'd', completes: 'c', skips: 's', shares: 'sh', reposts: 'rp', rewatches: 'rw', plays: 'p', wishlists: 'w', hides: 'h', likes: 'l', saves: 'sv', comments: 'cm', follows: 'f', watchers: 't' };
const ACCOUNT_FIELDS = { viewers: 'u', returns: 'r', profileViews: 'pv', followersGained: 'fg', followersLost: 'fl' };
const MAPS = ['geo', 'dev', 'src', 'hr'];

const finite = value => (Number.isFinite(Number(value)) ? Number(value) : 0);
const add = (bag, key, by = 1) => { bag[key] = (bag[key] || 0) + by; };

export const statPeriod = value => (STAT_PERIODS.includes(Number(value)) ? Number(value) : 28);
export const cleanSource = value => (SOURCES.includes(value) ? value : 'other');

// Where a request comes from: CloudFront's country and device headers, the browser's name as a fallback.
export function viewerPlace(headers = {}, fallbackCountry = '') {
  const header = String(headers['cloudfront-viewer-country'] || '').toUpperCase();
  const country = /^[A-Z]{2}$/.test(header) ? header : /^[A-Z]{2}$/.test(fallbackCountry) ? fallbackCountry : '';
  const agent = String(headers['user-agent'] || '');
  const device = headers['cloudfront-is-tablet-viewer'] === 'true' || /iPad|Tablet/i.test(agent) ? 'tablet'
    : headers['cloudfront-is-mobile-viewer'] === 'true' || /Mobi|Android|iPhone/i.test(agent) ? 'phone'
      : 'desktop';
  return { country, device };
}

export function createAnalytics({ D, now = () => Date.now() }) {
  D.analytics ||= {};
  const state = D.analytics;
  state.salt ||= randomBytes(16).toString('hex');
  state.posts ||= {};
  state.people ||= {};

  const dayKey = (time = now()) => new Date(time).toISOString().slice(0, 10);
  const shift = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  const hash = value => createHash('sha256').update(`${state.salt}:${value}`).digest('base64url').slice(0, 12);
  const recordOf = (bag, id) => (bag[id] ||= { days: {}, viewers: {}, milestones: [] });

  // A new day drops the days older than KEEP_DAYS.
  function dayOf(record, key) {
    if (!record.days[key]) {
      const oldest = shift(key, -(KEEP_DAYS - 1));
      for (const old of Object.keys(record.days)) if (old < oldest) delete record.days[old];
      record.days[key] = {};
    }
    return record.days[key];
  }

  // 'new' the first time, 'back' after RETURN_GAP_MS away, 'same' within one session. A viewer is
  // [first minute, last minute, sessions, opens]; past the limit the longest gone are forgotten.
  function meet(record, key, at, limit) {
    const minute = Math.floor(at / 60000);
    const entry = record.viewers[key];
    if (!entry) {
      record.viewers[key] = [minute, minute, 1, 0];
      const keys = Object.keys(record.viewers);
      if (keys.length > limit * 1.1) {
        keys.sort((left, right) => record.viewers[left][1] - record.viewers[right][1]);
        for (const old of keys.slice(0, keys.length - limit)) delete record.viewers[old];
      }
      return 'new';
    }
    const gap = (minute - entry[1]) * 60000;
    entry[1] = minute;
    if (gap >= RETURN_GAP_MS) { entry[2] += 1; return 'back'; }
    return 'same';
  }

  // One signal of the feed from someone who is not the author. who: { viewer, country, device }.
  function record(project, signal, who) {
    if (!project?.id || !who?.viewer) return;
    const at = now();
    const key = dayKey(at);
    const post = recordOf(state.posts, project.id);
    const day = dayOf(post, key);
    const viewer = hash(who.viewer);
    const type = signal.type;
    const session = () => {
      const fresh = meet(post, viewer, at, POST_VIEWERS);
      if (fresh !== 'same') {
        add(day, fresh === 'new' ? 'u' : 'r');
        add(day.geo ||= {}, who.country || '');
        add(day.dev ||= {}, DEVICES.includes(who.device) ? who.device : 'desktop');
        add(day.src ||= {}, cleanSource(signal.source));
        add(day.hr ||= {}, new Date(at).getUTCHours());
      }
      if (project.ownerId) {
        const person = recordOf(state.people, project.ownerId);
        const mine = meet(person, viewer, at, ACCOUNT_VIEWERS);
        if (mine !== 'same') add(dayOf(person, key), mine === 'new' ? 'u' : 'r');
      }
    };
    if (type === 'view') {
      const dwell = Math.max(0, Math.min(120000, finite(signal.dwell)));
      const expected = Math.max(1500, finite(signal.expected) || 4000);
      add(day, 'i');
      if (dwell < QUICK_SKIP_MS) { add(day, 's'); return; }
      add(day, 'v');
      add(day, 'd', dwell);
      if (dwell >= expected) add(day, 'c');
      (day.ret ||= Array(RETENTION_STEPS).fill(0))[Math.min(RETENTION_STEPS - 1, Math.floor(dwell / expected * 10))] += 1;
      session();
    } else if (type === 'open') {
      add(day, 'o');
      session();
      const entry = post.viewers[viewer];
      if (entry) { if (entry[3] > 0) add(day, 'ro'); entry[3] += 1; }
    } else {
      const field = { share: 'sh', rewatch: 'rw', play: 'p', wishlist: 'w', hide: 'h' }[type];
      if (field) add(day, field);
    }
  }

  // Counted where they are stored (votes, saves, comments, watchers, reposts): +1, or −1 the same day.
  function bump(projectId, name, by = 1) {
    const field = POST_FIELDS[name];
    if (!projectId || !field) return;
    const day = dayOf(recordOf(state.posts, projectId), dayKey());
    day[field] = Math.max(0, (day[field] || 0) + by);
  }

  function follow(ownerId, fromProjectId, on) {
    const day = dayOf(recordOf(state.people, ownerId), dayKey());
    add(day, on ? 'fg' : 'fl');
    if (on && fromProjectId) bump(fromProjectId, 'follows');
  }

  function profileView(ownerId, who) {
    if (!ownerId || !who?.viewer) return;
    add(dayOf(recordOf(state.people, ownerId), dayKey()), 'pv');
  }

  // The biggest mark the number has just passed, once for each mark; null when there is none.
  function milestone(bag, id, value, marks) {
    const passed = marks.filter(mark => value >= mark && !(bag[id]?.milestones || []).includes(mark));
    if (!passed.length) return null;
    recordOf(bag, id).milestones.push(...passed);
    return passed.at(-1);
  }
  const viewMilestone = (projectId, views) => milestone(state.posts, projectId, views, VIEW_MILESTONES);
  const followerMilestone = (userId, followers) => milestone(state.people, userId, followers, FOLLOWER_MILESTONES);

  function forget(projectId) {
    delete state.posts[projectId];
  }

  /* Reports */

  // The days of a period, oldest first, ending today; never before `from`.
  function period(days, from = '') {
    const today = dayKey();
    return Array.from({ length: days }, (_, index) => shift(today, index - days + 1)).filter(key => !from || key >= from);
  }

  function expand(day, fields) {
    return Object.fromEntries(Object.entries(fields).map(([name, key]) => [name, finite(day?.[key])]));
  }

  // A period summed: every counter, the maps (country, device, source, hour) and retention.
  function total(list, fields) {
    const sum = expand(null, fields);
    const maps = Object.fromEntries(MAPS.map(name => [name, {}]));
    const ret = Array(RETENTION_STEPS).fill(0);
    for (const day of list) {
      if (!day) continue;
      for (const [name, key] of Object.entries(fields)) sum[name] += finite(day[key]);
      for (const name of MAPS) for (const [key, count] of Object.entries(day[name] || {})) add(maps[name], key, finite(count));
      (day.ret || []).forEach((count, index) => { if (index < RETENTION_STEPS) ret[index] += finite(count); });
    }
    return { sum, maps, ret };
  }

  const ranked = bag => Object.entries(bag).map(([key, count]) => ({ key, count })).filter(item => item.count > 0).sort((left, right) => right.count - left.count);
  const hours = bag => Array.from({ length: 24 }, (_, hour) => finite(bag[hour]));
  // The share still watching at 0%, 10% … 100% of the post.
  function retention(ret) {
    const all = ret.reduce((sum, count) => sum + count, 0);
    if (!all) return [];
    return ret.map((_, index) => Math.round(ret.slice(index).reduce((sum, count) => sum + count, 0) / all * 1000) / 10);
  }

  function breakdown(maps, ret) {
    return { regions: ranked(maps.geo), devices: ranked(maps.dev), sources: ranked(maps.src), hours: hours(maps.hr), retention: retention(ret) };
  }

  function postReport(project, days) {
    const post = state.posts[project.id] || { days: {} };
    const from = project.createdAt ? dayKey(project.createdAt) : '';
    const keys = period(days, from);
    const current = total(keys.map(key => post.days[key]), POST_FIELDS);
    const before = total(period(days * 2).slice(0, days).filter(key => !from || key >= from).map(key => post.days[key]), POST_FIELDS);
    const kept = total(Object.values(post.days), POST_FIELDS);
    return {
      days,
      series: keys.map(key => ({ day: key, ...expand(post.days[key], POST_FIELDS) })),
      total: current.sum,
      prev: before.sum,
      kept: kept.sum,
      since: Object.keys(post.days).sort()[0] || '',
      ...breakdown(current.maps, current.ret)
    };
  }

  // The whole account: the posts summed, its own viewers, profile views and followers. followers is the count now;
  // the curve walks back from it by each day's change.
  function accountReport(userId, projects, days, followers) {
    const person = state.people[userId] || { days: {} };
    const keys = period(days);
    const prevKeys = period(days * 2).slice(0, days);
    const postDays = key => projects.map(project => state.posts[project.id]?.days?.[key]);
    const current = total(keys.flatMap(postDays), POST_FIELDS);
    const before = total(prevKeys.flatMap(postDays), POST_FIELDS);
    const own = total(keys.map(key => person.days[key]), ACCOUNT_FIELDS);
    const ownBefore = total(prevKeys.map(key => person.days[key]), ACCOUNT_FIELDS);
    let running = followers;
    const curve = [];
    for (const key of [...keys].reverse()) {
      curve.unshift(running);
      const day = expand(person.days[key], ACCOUNT_FIELDS);
      running -= day.followersGained - day.followersLost;
    }
    const series = keys.map((key, index) => {
      const fromPosts = total(postDays(key), POST_FIELDS).sum;
      return { day: key, ...fromPosts, ...expand(person.days[key], ACCOUNT_FIELDS), followers: Math.max(0, curve[index]) };
    });
    const posts = projects.map(project => {
      const sum = total(keys.map(key => state.posts[project.id]?.days?.[key]), POST_FIELDS).sum;
      return { id: project.id, ...sum };
    });
    return {
      days,
      series,
      total: { ...current.sum, ...own.sum, followers },
      prev: { ...before.sum, ...ownBefore.sum, followers: Math.max(0, running) },
      posts,
      since: [...Object.keys(person.days), ...projects.flatMap(project => Object.keys(state.posts[project.id]?.days || {}))].sort()[0] || '',
      ...breakdown(current.maps, current.ret)
    };
  }

  return { record, bump, follow, profileView, viewMilestone, followerMilestone, forget, postReport, accountReport, dayKey };
}
