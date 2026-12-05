import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Updates in blocks: the author writes them in the editor, the AI writes them from a task in ИИ-мир, and both
// go through the same cleaning, the same pictures and the same notifications. The agent half is tested with
// its real token: a task uploads a picture and publishes the update it read from .prostim/update.json.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5830 + Math.floor(Math.random() * 40);
const base = `http://127.0.0.1:${port}`;
let dataDir;
let server;

// A 1×1 PNG: the smallest picture the upload sniffer accepts.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  call.raw = async (method, url, bytes, type, headers = {}) => {
    const response = await fetch(`${base}${url}`, { method, headers: { Cookie: cookie, 'Content-Type': type, ...headers }, body: bytes });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  return call;
}

const until = async (check, label, tries = 120) => {
  for (let attempt = 0; attempt < tries; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 250)); }
  throw new Error(`timed out: ${label}`);
};

// The post as the site shows it: the bootstrap carries every visible project, own ones included.
const postById = async (user, id) => (await user('GET', '/api/bootstrap')).body.projects.find(item => item.id === id);

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-updates-'));
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '' }, stdio: 'ignore' });
  await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
});
test.after(async () => { server?.kill(); await once(server, 'exit').catch(() => {}); await rm(dataDir, { recursive: true, force: true }); });

async function authorWithPost(handle) {
  const author = client();
  assert.equal((await author('POST', '/api/auth/register', { handle, name: 'Автор', password: 'secret12' })).status, 200);
  const created = await author('POST', '/api/projects', { title: 'Своя игра', summary: 'Тест', category: 'games', theme: { bg: '#161a2e', accent: '#c4f56f', font: 'display' } });
  return { author, project: created.body.project };
}

async function picture(author) {
  const uploaded = await author.raw('POST', '/api/uploads', PNG, 'image/png');
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded.body));
  return uploaded.body.url;
}

test('an update keeps the blocks it is given, drops what the editor does not allow and gets a plain text', async () => {
  const { author, project } = await authorWithPost('blocky');
  const image = await picture(author);
  const posted = await author('POST', `/api/projects/${project.id}/updates`, {
    title: 'Версия 0.2', version: '0.2',
    blocks: [
      { type: 'heading', text: 'Большое обновление', size: 'xl', font: 'display', color: '#c4f56f', align: 'center' },
      { type: 'text', text: 'Новые **уровни** и [сайт](https://example.com)' },
      { type: 'image', url: image, caption: 'Новый уровень', ratio: '16:9' },
      { type: 'list', items: ['Первый остров', 'Второй остров'] },
      { type: 'video', url: image },
      { type: 'text', text: '' },
      { type: 'heading', text: 'Чужой шрифт', font: 'comic', size: 'xxl', color: 'red' }
    ]
  });
  assert.equal(posted.status, 200, JSON.stringify(posted.body));
  const update = posted.body.project.updates[0];
  assert.equal(update.title, 'Версия 0.2');
  assert.equal(update.blocks.length, 5, 'the video and the empty text do not get in');
  assert.deepEqual(update.blocks[0], { type: 'heading', text: 'Большое обновление', size: 'xl', font: 'display', color: '#c4f56f', align: 'center' });
  assert.deepEqual(update.blocks[4], { type: 'heading', text: 'Чужой шрифт' }, 'unknown font, size and colour are dropped');
  assert.equal(update.blocks[2].url, image);
  assert.equal(update.blocks[2].caption, 'Новый уровень');
  assert.equal(update.blocks[2].ratio, '16:9');
  assert.equal(update.capsule, '', 'a picture inside the update never becomes its capsule');
  assert.equal(update.image, '', 'nor its old single picture');
  assert.match(update.text, /Большое обновление/);
  assert.match(update.text, /• Первый остров/);
  assert.doesNotMatch(update.text, /\*\*/, 'markdown marks are gone from the plain text');
  assert.equal(update.fromAi, undefined, 'written by a person');
});

test('somebody else\'s picture does not get into an update, and only the author edits or deletes it', async () => {
  const { author, project } = await authorWithPost('ownerpic');
  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'strangepic', name: 'Чужой', password: 'secret12' });
  const foreign = await picture(stranger);
  const posted = await author('POST', `/api/projects/${project.id}/updates`, {
    title: 'Без чужого', blocks: [{ type: 'image', url: foreign }, { type: 'text', text: 'своё' }]
  });
  assert.equal(posted.status, 200);
  assert.deepEqual(posted.body.project.updates[0].blocks, [{ type: 'text', text: 'своё' }], 'the stranger\'s picture is dropped, the text stays');
  const updateId = posted.body.project.updates[0].id;
  assert.equal((await stranger('PATCH', `/api/projects/${project.id}/updates/${updateId}`, { title: 'Взлом' })).status, 403);
  assert.equal((await stranger('DELETE', `/api/projects/${project.id}/updates/${updateId}`)).status, 403);
  assert.equal((await author('PATCH', `/api/projects/${project.id}/updates/nope`, { title: 'Нет' })).status, 404);
});

test('the author edits an update in place: title, version and new blocks', async () => {
  const { author, project } = await authorWithPost('patcher');
  const image = await picture(author);
  const posted = await author('POST', `/api/projects/${project.id}/updates`, { title: 'Черновик', blocks: [{ type: 'text', text: 'Старый текст' }] });
  const update = posted.body.project.updates[0];
  const patched = await author('PATCH', `/api/projects/${project.id}/updates/${update.id}`, {
    title: 'Вышел патч', version: '0.3',
    blocks: [{ type: 'heading', text: 'Что нового' }, { type: 'image', url: image, caption: 'Скриншот' }]
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  const edited = patched.body.project.updates[0];
  assert.equal(edited.title, 'Вышел патч');
  assert.equal(edited.version, '0.3');
  assert.equal(edited.blocks.length, 2);
  assert.equal(edited.capsule, '');
  assert.ok(edited.editedAt > 0);
  assert.match(edited.text, /Что нового/, 'the plain text follows the blocks');
});

test('the AI publishes an update through its task: picture upload, blocks, edit, and no way into somebody else\'s post', async () => {
  const { author, project } = await authorWithPost('aiupd');
  const { code } = (await author('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  assert.ok(claim.token);
  const agent = async (url, body) => {
    const response = await fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const hello = await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'k1', name: 'game' }, { key: 'k2', name: 'без-поста' }], allow: 'edit' });
  const workspaceId = hello.body.workspaces.k1;
  assert.ok(workspaceId);
  assert.equal((await author('POST', `/api/projects/${project.id}/link`, { workspaceId })).status, 200);
  const task = await author('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Опубликуй обновление', mode: 'edit' });
  assert.equal(task.status, 200, JSON.stringify(task.body));
  const taskId = task.body.task.id;

  // The picture of the update comes from the project folder through the task's own upload route.
  const upload = await fetch(`${base}/api/agent/tasks/${taskId}/images`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('shot.png') }, body: PNG }).then(async response => ({ status: response.status, body: await response.json().catch(() => ({})) }));
  assert.equal(upload.status, 200, JSON.stringify(upload.body));
  assert.match(upload.body.url, /^\/uploads\/i-/);

  const published = await agent('/api/agent/updates', {
    taskId, title: 'Обновление от ИИ', version: '0.4',
    blocks: [{ type: 'heading', text: 'Сделано в чате', size: 'l' }, { type: 'image', url: upload.body.url, caption: 'Как это выглядит' }]
  });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.equal(published.body.projectId, project.id);
  const projectAfter = await postById(author, project.id);
  const update = projectAfter.updates.find(item => item.id === published.body.update.id);
  assert.ok(update, 'the update is in the post');
  assert.equal(update.fromAi, true);
  assert.equal(update.taskId, taskId);
  assert.equal(update.blocks.length, 2);
  assert.equal(update.capsule, '', 'the AI\'s picture in the blocks is not a capsule');

  // Asking again with the id rewrites the same update instead of adding a second one.
  const rewritten = await agent('/api/agent/updates', { taskId, id: update.id, title: 'Обновление от ИИ · поправлено', capsule: upload.body.url, blocks: [{ type: 'text', text: 'Короткая версия' }] });
  assert.equal(rewritten.status, 200, JSON.stringify(rewritten.body));
  assert.equal(rewritten.body.update.edited, true);
  const projectAgain = await postById(author, project.id);
  assert.ok(projectAgain.updates.some(item => item.id === update.id && item.title === 'Обновление от ИИ · поправлено' && item.blocks.length === 1));
  assert.equal(projectAgain.updates.find(item => item.id === update.id).capsule, upload.body.url, 'a capsule the person asked the AI for');

  // A task of a folder without the author's post has nowhere to publish.
  const loose = await author('POST', `/api/workspaces/${hello.body.workspaces.k2}/tasks`, { prompt: 'Опубликуй', mode: 'edit' });
  assert.equal(loose.status, 200);
  assert.equal((await agent('/api/agent/updates', { taskId: loose.body.task.id, title: 'Не авторский пост', blocks: [] })).status, 409);

  // Without the computer's token nothing is published.
  const stranger = await fetch(`${base}/api/agent/updates`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId, title: 'Без токена' }) });
  assert.equal(stranger.status, 401);
});

test('updates have kinds as in Steam: a fix, small, regular, major with its own page, news', async () => {
  const { author, project } = await authorWithPost('kinds');
  const fan = client();
  await fan('POST', '/api/auth/register', { handle: 'kindfan', name: 'Фанат', password: 'secret12' });
  assert.equal((await fan('POST', `/api/projects/${project.id}/watch`)).status, 200);
  const major = await author('POST', `/api/projects/${project.id}/updates`, { kind: 'major', title: 'Версия 1.0', blocks: [{ type: 'text', text: 'Большой релиз' }] });
  assert.equal(major.status, 200, JSON.stringify(major.body));
  const made = major.body.project.updates[0];
  assert.equal(made.kind, 'major');
  const odd = await author('POST', `/api/projects/${project.id}/updates`, { kind: 'mega', title: 'Без вида' });
  assert.equal(odd.body.project.updates[0].kind, 'regular', 'an unknown kind becomes a regular update');
  const patched = await author('PATCH', `/api/projects/${project.id}/updates/${odd.body.project.updates[0].id}`, { kind: 'patch' });
  assert.equal(patched.body.project.updates.find(item => item.id === odd.body.project.updates[0].id).kind, 'patch');
  // Followers hear of a major update with its mark, and the notification opens its page.
  const notes = (await fan('GET', '/api/notifications')).body.items || [];
  const note = notes.find(item => item.url?.includes(`/update/${made.id}`));
  assert.ok(note, 'the notification of a major update leads to its page');
  assert.match(note.text, /Крупное обновление: Версия 1\.0/);
});

test('the AI rewrites the post from the chat: title, colours, page with its pictures, nothing foreign', async () => {
  const { author, project } = await authorWithPost('aipost');
  const { code } = (await author('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const agent = async (url, body) => {
    const response = await fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const hello = await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'p1', name: 'game' }], allow: 'edit' });
  const workspaceId = hello.body.workspaces.p1;
  assert.equal((await author('POST', `/api/projects/${project.id}/link`, { workspaceId })).status, 200);
  const taskId = (await author('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай страницу красивой', mode: 'edit' })).body.task.id;
  const upload = await fetch(`${base}/api/agent/tasks/${taskId}/images`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'image/png' }, body: PNG }).then(response => response.json());
  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'aipostx', name: 'Чужой', password: 'secret12' });
  const foreign = await picture(stranger);
  const changed = await agent('/api/agent/post', {
    taskId, title: 'Своя игра 2', theme: { bg: '#241631', accent: '#ffd84d', font: 'pixel' },
    page: [{ type: 'heading', text: 'Острова', size: 'xl', font: 'display' }, { type: 'image', url: upload.url, ratio: '16:9' }, { type: 'image', url: foreign }, { type: 'button', url: 'https://example.com/play', label: 'Играть' }]
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const post = await postById(author, project.id);
  assert.equal(post.title, 'Своя игра 2');
  assert.equal(post.summary, 'Тест', 'fields left out stay');
  assert.equal(post.theme.font, 'pixel');
  assert.equal(post.theme.accent, '#ffd84d');
  assert.deepEqual(post.page.map(block => block.type), ['heading', 'image', 'button'], 'somebody else\'s picture does not get onto the page');
  assert.equal(post.page[1].url, upload.url);
  assert.equal((await agent('/api/agent/post', { taskId, title: '' })).status, 400, 'a post keeps a title');
  assert.equal((await agent('/api/agent/post', { taskId, summary: 'ещё раз' })).status, 429, 'two rewrites a task at most');
});

test('the AI puts a folder without a post into the feed: a new post linked to the folder, with its screenshots', async () => {
  const author = client();
  assert.equal((await author('POST', '/api/auth/register', { handle: 'aifresh', name: 'Автор', password: 'secret12' })).status, 200);
  const { code } = (await author('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Облако', allow: 'edit' }) }).then(response => response.json());
  const agent = async (url, body) => {
    const response = await fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const hello = await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'f1', name: 'rover' }], allow: 'edit' });
  const workspaceId = hello.body.workspaces.f1;
  const taskId = (await author('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай пост проекта со скриншотами', mode: 'edit' })).body.task.id;
  const shot = async () => (await fetch(`${base}/api/agent/tasks/${taskId}/images`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'image/png' }, body: PNG }).then(response => response.json())).url;
  const [first, second] = [await shot(), await shot()];
  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'aifreshx', name: 'Чужой', password: 'secret12' });
  assert.equal((await agent('/api/agent/post', { taskId, title: 'Ровер', summary: 'Чужая обложка', media: [{ url: await picture(stranger) }] })).status, 400, 'pictures of the card must be the author\'s own');
  assert.equal((await agent('/api/agent/post', { taskId, summary: 'Без названия' })).status, 400);

  const created = await agent('/api/agent/post', {
    taskId, title: 'Ровер на Марсе', summary: 'Едем по красной пустыне и чиним ровер', category: 'games', tags: ['Марс', 'Песочница'], stage: 'prototype', platforms: ['web'],
    media: [{ url: first }, { url: second }], theme: { bg: '#2a1410', accent: '#ff8a3d', font: 'display' },
    page: [{ type: 'heading', text: 'Добро пожаловать на Марс', size: 'xl' }, { type: 'image', url: second, caption: 'Кратер' }]
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.created, true);
  const post = await postById(author, created.body.project.id);
  assert.equal(post.title, 'Ровер на Марсе');
  assert.equal(post.category, 'games');
  assert.equal(post.stage, 'prototype');
  assert.deepEqual(Array.from(post.images), [first, second], 'the screenshots are the card, the first one the cover');
  assert.equal(post.theme.accent, '#ff8a3d');
  assert.deepEqual(post.page.map(block => block.type), ['heading', 'image']);
  // The post is linked to the folder: the same task can now publish its update there.
  const update = await agent('/api/agent/updates', { taskId, title: 'Первое обновление', blocks: [{ type: 'text', text: 'Ровер едет' }] });
  assert.equal(update.status, 200, JSON.stringify(update.body));
  assert.equal(update.body.projectId, post.id);
  // «Анализ» publishes nothing.
  const other = (await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'f1', name: 'rover' }, { key: 'f2', name: 'notes' }], allow: 'edit' })).body.workspaces.f2;
  const reading = (await author('POST', `/api/workspaces/${other}/tasks`, { prompt: 'Сделай пост', mode: 'read' })).body.task.id;
  assert.equal((await agent('/api/agent/post', { taskId: reading, title: 'Заметки', summary: 'Нельзя' })).status, 403);
});

test('the AI never makes a second post of a project: it names the author\'s post, the folder gets linked, the update goes there', async () => {
  const { author, project } = await authorWithPost('aiknown');
  const { code } = (await author('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const agent = async (url, body) => {
    const response = await fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const folders = (await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'a', name: 'game' }, { key: 'b', name: 'game-copy' }, { key: 'c', name: 'space' }], allow: 'edit' })).body.workspaces;
  // What the task tells the agent: read on the agent's channel.
  const commands = [];
  const stream = await fetch(`${base}/api/agent/stream`, { headers: { Authorization: `Bearer ${claim.token}` } });
  const reader = stream.body.getReader();
  (async () => {
    let text = '';
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ done: true }));
      if (done) return;
      text += new TextDecoder().decode(value);
      let match;
      while ((match = /event: cmd\ndata: (.+)\n/.exec(text))) { text = text.slice(match.index + match[0].length); commands.push(JSON.parse(match[1])); }
    }
  })();
  const task = async (folder, mode = 'edit') => {
    const made = await author('POST', `/api/workspaces/${folder}/tasks`, { prompt: 'Опубликуй обновление с исправлениями', mode });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    for (let attempt = 0; attempt < 50 && !commands.some(item => item.taskId === made.body.task.id); attempt += 1) await new Promise(resolve => setTimeout(resolve, 50));
    return { id: made.body.task.id, command: commands.find(item => item.taskId === made.body.task.id) };
  };
  try {
    // The post was made with «+», not from the folder: the task lists it, so the AI does not make a second one.
    const first = await task(folders.a);
    assert.equal(first.command.newPost, true);
    assert.deepEqual(first.command.myPosts.map(post => [post.id, post.title]), [[project.id, 'Своя игра']]);
    // The AI names the post in update.json: the folder is linked to it and the update is published there.
    const published = await agent('/api/agent/updates', { taskId: first.id, post: project.id, title: 'Исправления из отзывов', blocks: [{ type: 'list', items: ['Прыжок не застревает', 'Музыка тише'] }] });
    assert.equal(published.status, 200, JSON.stringify(published.body));
    assert.deepEqual([published.body.projectId, published.body.linked], [project.id, true]);
    const linked = await postById(author, project.id);
    assert.equal(linked.workspaceId, folders.a);
    assert.equal(linked.updates[0].title, 'Исправления из отзывов');
    // From now on the folder's tasks carry the post: updates and edits, no new post.
    const next = await task(folders.a);
    assert.deepEqual([next.command.project?.id, next.command.newPost, next.command.myPosts], [project.id, undefined, undefined]);

    // Another folder asking for a post with the same name: that post is another folder's — no second one.
    const copy = await task(folders.b);
    const twin = await agent('/api/agent/post', { taskId: copy.id, title: 'СВОЯ игра!', summary: 'Ещё раз' });
    assert.equal(twin.status, 409);
    assert.match(twin.body.error, /уже есть пост «Своя игра»/);
    assert.deepEqual(copy.command.myPosts.find(post => post.id === project.id).otherFolder, 'game', 'the AI is told which folder has it');

    // A post with the same name and no folder is this project: linked and edited, not made again.
    const loose = (await author('POST', '/api/projects', { title: 'Космос', summary: 'Без папки', category: 'games' })).body.project;
    const space = await task(folders.c);
    const same = await agent('/api/agent/post', { taskId: space.id, title: 'космос', summary: 'Летим к звёздам' });
    assert.equal(same.status, 200, JSON.stringify(same.body));
    assert.deepEqual([same.body.created, same.body.linked, same.body.project.id], [undefined, true, loose.id]);
    const edited = await postById(author, loose.id);
    assert.deepEqual([edited.summary, edited.workspaceId], ['Летим к звёздам', folders.c]);
    const mine = (await author('GET', '/api/bootstrap')).body.projects.filter(item => item.handle === 'aiknown');
    assert.equal(mine.length, 2, 'still two posts');

    // Somebody else's post cannot be named, and «Анализ» links nothing.
    const stranger = client();
    await stranger('POST', '/api/auth/register', { handle: 'aiknownx', name: 'Чужой', password: 'secret12' });
    const foreign = (await stranger('POST', '/api/projects', { title: 'Чужая игра', summary: 'Не твоя', category: 'games' })).body.project;
    const fresh = (await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'a', name: 'game' }, { key: 'b', name: 'game-copy' }, { key: 'c', name: 'space' }, { key: 'd', name: 'more' }], allow: 'edit' })).body.workspaces.d;
    const other = await task(fresh);
    assert.equal((await agent('/api/agent/updates', { taskId: other.id, post: foreign.id, title: 'Чужое' })).status, 404);
    const reading = await task(fresh, 'read');
    assert.equal((await agent('/api/agent/updates', { taskId: reading.id, post: project.id, title: 'Нельзя' })).status, 403);
  } finally {
    await reader.cancel().catch(() => {});
  }
});

test('the post page gets a background picture, as on itch.io: the author\'s own, laid out and veiled as chosen', async () => {
  const { author, project } = await authorWithPost('backdrop');
  const own = await picture(author);
  const base = { title: project.title, summary: project.summary, category: 'games' };
  const saved = await author('PATCH', `/api/projects/${project.id}`, { ...base, theme: { bg: '#101820', font: 'display', image: own, imageMode: 'tile', imageDim: 'high' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual({ ...saved.body.project.theme }, { bg: '#101820', accent: '', font: 'display', image: own, imageMode: 'tile', imageDim: 'high' });
  // Saved again with the same picture: it stays; an unknown layout becomes «cover».
  const again = await author('PATCH', `/api/projects/${project.id}`, { ...base, theme: { image: own, imageMode: 'spiral' } });
  assert.equal(again.body.project.theme.imageMode, 'cover');
  // Somebody else's picture never becomes the background.
  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'backdropx', name: 'Чужой', password: 'secret12' });
  const foreign = await picture(stranger);
  const taken = await author('PATCH', `/api/projects/${project.id}`, { ...base, theme: { bg: '#101820', image: foreign } });
  assert.equal(taken.status, 200);
  assert.equal(taken.body.project.theme.image, undefined);
  assert.equal((await author('PATCH', `/api/projects/${project.id}`, { ...base, theme: { image: 'https://evil.example/x.png' } })).body.project.theme.image, undefined);
});

test('the capsule is the author\'s choice: a picture of its own, on or off, never one from the update', async () => {
  const { author, project } = await authorWithPost('capsuler');
  const capsule = await picture(author);
  const inside = await picture(author);
  const posted = await author('POST', `/api/projects/${project.id}/updates`, { kind: 'news', title: 'Мы на фестивале', capsule, blocks: [{ type: 'text', text: 'Стенд 12' }, { type: 'image', url: inside }] });
  assert.equal(posted.status, 200, JSON.stringify(posted.body));
  const update = posted.body.project.updates[0];
  assert.equal(update.capsule, capsule, 'news can have a capsule too');
  assert.equal(update.blocks[1].url, inside, 'the picture inside stays inside');

  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'capthief', name: 'Чужой', password: 'secret12' });
  const foreign = await picture(stranger);
  assert.equal((await author('PATCH', `/api/projects/${project.id}/updates/${update.id}`, { capsule: foreign })).status, 400, 'somebody else\'s picture is not a capsule');
  assert.equal((await author('POST', `/api/projects/${project.id}/updates`, { title: 'Чужая капсула', capsule: foreign })).status, 400);

  const off = await author('PATCH', `/api/projects/${project.id}/updates/${update.id}`, { capsule: '' });
  assert.equal(off.body.project.updates[0].capsule, '', 'turned off');
  const on = await author('PATCH', `/api/projects/${project.id}/updates/${update.id}`, { capsule: inside });
  assert.equal(on.body.project.updates[0].capsule, inside, 'any own picture, picked on purpose');
  const small = await author('POST', `/api/projects/${project.id}/updates`, { kind: 'small', title: 'Без капсулы', blocks: [{ type: 'image', url: inside }] });
  assert.equal(small.body.project.updates[0].capsule, '', 'without the toggle there is no capsule');
});
