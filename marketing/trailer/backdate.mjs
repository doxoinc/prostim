// Gives the seeded demo a past: the earlier updates of «Кадр» move back days, its comments back hours,
// so the post reads «2 дн.», «5 ч» instead of «только что» everywhere; the site's own sample posts go. Edits db.json of the trailer server's
// DATA_DIR directly, so run it while that server is stopped, after seed2.mjs, then start the server again.
//   DATA_DIR=/tmp/dotop-trailer-data node backdate.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { herePath } from './chrome.mjs';

const dir = process.env.DATA_DIR;
if (!dir) throw new Error('set DATA_DIR to the trailer server data folder');
const file = join(dir, 'db.json');
const data = JSON.parse(await readFile(file, 'utf8'));
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const projects = Array.isArray(data.projects) ? data.projects : Object.values(data.projects || {});
const kadr = projects.find(project => project.id === ids.kadr);
if (!kadr) throw new Error('no «Кадр» in db.json');
const now = Date.now(), hour = 3600e3, day = 24 * hour;
// Updates are kept newest first: 2.0 (major), 1.3.2, 1.3, the news.
const ages = [2 * day + 3 * hour, 8 * day, 13 * day, 19 * day];
(kadr.updates || []).forEach((update, index) => { update.createdAt = now - (ages[index] ?? (20 + index) * day); });
const comments = kadr.comments || [];
comments.forEach((comment, index) => { comment.createdAt = now - (comments.length - index) * 1.7 * hour - 20 * 60e3; });
kadr.createdAt = Math.min(kadr.createdAt || now, now - 30 * day);
// A fresh server puts the site's own sample posts in (demoProjects of site/src/data.js, two of them games) and ads
// for two of them; the cut's feed is only the demo of seed2.mjs, so they go.
const users = data.users || {};
const sample = project => users[project.ownerId]?.demo;
const dropped = projects.filter(sample).map(project => project.id);
if (Array.isArray(data.projects)) data.projects = data.projects.filter(project => !sample(project));
else for (const [key, project] of Object.entries(data.projects || {})) if (sample(project)) delete data.projects[key];
data.promotions = (data.promotions || []).filter(item => !item.demo && !dropped.includes(item.projectId));
await writeFile(file, JSON.stringify(data));
console.log('backdated', kadr.updates?.length || 0, 'updates and', comments.length, 'comments; dropped the samples', dropped.join(', '));
