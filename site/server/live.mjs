/* Live updates for open pages, like TikTok and Instagram: what an action changed reaches the people it concerns as
   the data their page shows, so nobody has to reload. A deleted post leaves every open feed; a like, a comment or a
   follow shows up for the author; an edit or a new Plus badge appears in the person's other tabs and devices.

   Who gets what:
   - a post that changed — its author, whoever acted (their other tabs) and every page that has the post open;
   - a deleted post — every open page (only its id);
   - a person who changed — they themselves, whoever acted, and everyone for a change of name, picture or Plus;
   - «your own lists changed» (likes, saves, follows) and «your account changed» — the person's other tabs.
   Someone else's new post is not sent to everyone: the feed is not reshuffled under the reader.

   The tab that acted already shows the change (it got the answer to its request), so it is skipped. Changes that
   come within `delay` of each other go out once, with the latest data. */

export function createLive({ streams, send, projectFor, userFor, mineFor, delay = 150 }) {
  let queue = emptyQueue();
  let timer = null;

  function emptyQueue() {
    return { projects: new Map(), users: new Map(), mine: new Map(), account: new Map() };
  }

  // The same person asked for by two actions: the tab is skipped only if both skip it.
  function add(map, userId, except = '') {
    if (!userId) return;
    if (!map.has(userId)) map.set(userId, except);
    else if (map.get(userId) !== except) map.set(userId, '');
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, delay);
    timer.unref?.();
  }

  function deliver(all, userId, except, data) {
    for (const stream of all.get(userId) || []) if (!except || stream.tab !== except) send(stream, data);
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    const { projects, users, mine, account } = queue;
    queue = emptyQueue();
    const all = streams();
    if (!all.size) return;
    for (const [id, to] of projects) {
      for (const [userId, set] of all) {
        const asked = to.has(userId);
        const except = to.get(userId) || '';
        let view;
        for (const stream of set) {
          // People it concerns: all their tabs but the one that acted. Anyone else: only a tab with the post open.
          if (asked ? except && stream.tab === except : stream.watching !== id) continue;
          view ??= projectFor(id, userId) || null;
          if (view) send(stream, { project: view });
        }
      }
    }
    for (const [id, entry] of users) {
      const view = userFor(id);
      if (!view) continue;
      if (entry.all) for (const userId of all.keys()) deliver(all, userId, entry.to.get(userId) || '', { user: view });
      else for (const [userId, except] of entry.to) deliver(all, userId, except, { user: view });
    }
    for (const [userId, except] of mine) if (all.has(userId)) deliver(all, userId, except, { mine: mineFor(userId) });
    for (const [userId, except] of account) deliver(all, userId, except, { account: true });
  }

  return {
    project(id, userIds = [], except = '') {
      if (!id) return;
      if (!queue.projects.has(id)) queue.projects.set(id, new Map());
      for (const userId of userIds) add(queue.projects.get(id), userId, except);
      schedule();
    },
    user(id, { to = [], all = false, except = '' } = {}) {
      if (!id) return;
      if (!queue.users.has(id)) queue.users.set(id, { all: false, to: new Map() });
      const entry = queue.users.get(id);
      entry.all ||= all;
      for (const userId of to) add(entry.to, userId, except);
      schedule();
    },
    mine(userId, except = '') {
      add(queue.mine, userId, except);
      schedule();
    },
    account(userId, except = '') {
      add(queue.account, userId, except);
      schedule();
    },
    // A deleted post leaves at once, everywhere: there is nothing to put together for it.
    removed(id) {
      if (!id) return;
      for (const set of streams().values()) for (const stream of set) send(stream, { removed: id });
    },
    // The post a tab has open: changes to it reach that tab whoever made them.
    watch(userId, tab, projectId) {
      if (!tab) return;
      for (const stream of streams().get(userId) || []) if (stream.tab === tab) stream.watching = projectId || '';
    },
    flush
  };
}

// The tab a request or an event stream comes from: a random id the page makes once per load.
export function tabId(value) {
  const text = String(value || '');
  return /^[\w-]{6,40}$/.test(text) ? text : '';
}
