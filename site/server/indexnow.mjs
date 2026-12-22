/* New and changed pages told to search engines at once, by the open IndexNow protocol: Bing, Yandex, Naver, Seznam and
   Yep take part and pass the addresses to each other. Google does not; it reads /sitemap.xml.

   Only public addresses are sent. What was sent last is kept in the database, so a restart tells nothing twice; an
   address that is gone is told once more, so it leaves the results. The key proves the site is ours: it is a file at
   /<key>.txt and no secret. */
import { createHash } from 'node:crypto';

const BATCH = 1000;

export function createIndexNow({ D, save, marks, origin, endpoint = 'https://api.indexnow.org/indexnow', fetchFn = fetch, log = () => {} }) {
  const key = createHash('sha256').update(`dotop-indexnow:${origin}`).digest('hex').slice(0, 32);
  let running = false;

  async function sync() {
    if (running) return 0;
    running = true;
    try {
      const now = marks();
      const sent = D.indexNow?.sent || {};
      const changed = [...Object.keys(now).filter(path => now[path] !== sent[path]), ...Object.keys(sent).filter(path => !(path in now))].slice(0, BATCH);
      if (!changed.length) return 0;
      const response = await fetchFn(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ host: new URL(origin).host, key, keyLocation: `${origin}/${key}.txt`, urlList: changed.map(path => origin + path) })
      });
      if (!response.ok) throw new Error(`ответ ${response.status}`);
      const next = { ...sent };
      for (const path of changed) if (path in now) next[path] = now[path]; else delete next[path];
      D.indexNow = { sent: next, at: Date.now() };
      save();
      log(`Поисковикам сообщено о страницах: ${changed.length}`);
      return changed.length;
    } catch (error) {
      log(`Поисковикам не сообщено: ${error.message}`);
      return 0;
    } finally { running = false; }
  }

  return { key, sync };
}
