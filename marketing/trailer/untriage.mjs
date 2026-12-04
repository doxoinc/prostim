// Takes the AI's sorting off the comments of «Кадр», so its «Отзывы» in ИИ-мир show «Разобрать» again, as the author
// sees them before the tap. capture2.mjs sorts them for its shots; run this after capture2-comment.mjs, while the
// trailer server is stopped, then start it again for capture2-reviews.mjs and capture2-publish.mjs.
//   DATA_DIR=/tmp/dotop-trailer-data node untriage.mjs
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
delete kadr.triage;
let cleared = 0;
for (const comment of kadr.comments || []) if (comment.ai) { delete comment.ai; cleared += 1; }
await writeFile(file, JSON.stringify(data));
console.log('untriaged', cleared, 'comments of «Кадр»');
