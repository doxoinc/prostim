// Gives the seeded demo a past: the earlier updates of «Северное сияние» move back days, its comments back hours,
// so the post reads «2 дн.», «5 ч» instead of «только что» everywhere. Edits db.json of the trailer server's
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
const aurora = projects.find(project => project.id === ids.aurora);
if (!aurora) throw new Error('no «Северное сияние» in db.json');
const now = Date.now(), hour = 3600e3, day = 24 * hour;
// Updates are kept newest first: 0.4 (major), 0.3.2, 0.3, the news.
const ages = [2 * day + 3 * hour, 8 * day, 13 * day, 19 * day];
(aurora.updates || []).forEach((update, index) => { update.createdAt = now - (ages[index] ?? (20 + index) * day); });
const comments = aurora.comments || [];
comments.forEach((comment, index) => { comment.createdAt = now - (comments.length - index) * 1.7 * hour - 20 * 60e3; });
aurora.createdAt = Math.min(aurora.createdAt || now, now - 30 * day);
await writeFile(file, JSON.stringify(data));
console.log('backdated', aurora.updates?.length || 0, 'updates and', comments.length, 'comments');
