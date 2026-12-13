import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGE_EDIT_MS, canEditMessage } from '../src/chat.js';

// Direct messages: changing one's own message within the hour, «Удалить у себя» and «Удалить у всех», and the
// other person's page hearing of it at once. The server runs with a short edit window (MESSAGE_EDIT_MS) so the
// end of «the hour» comes within the test.

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6450 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6439)
const base = `http://127.0.0.1:${port}`;
const EDIT_WINDOW = 1500;
let server;
let dataDir;

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-messages-'));
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', ANTHROPIC_API_KEY: '', DEMO_ADS: '0', MESSAGE_EDIT_MS: String(EDIT_WINDOW) }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  await rm(dataDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  call.cookie = () => cookie;
  return call;
}

async function person(handle) {
  const call = client();
  assert.equal((await call('POST', '/api/auth/register', { handle, name: handle[0].toUpperCase() + handle.slice(1), password: 'secret12' })).status, 200);
  return call;
}

// The page's live stream: the «dm» events as they come.
async function dmEvents(call) {
  const response = await fetch(`${base}/api/events`, { headers: { Cookie: call.cookie() } });
  const reader = response.body.getReader();
  const seen = [];
  const decoder = new TextDecoder();
  let buffer = '';
  (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (/^event: (.+)$/m.exec(block)?.[1] === 'dm') seen.push(JSON.parse(/^data: (.+)$/m.exec(block)[1]));
      }
    }
  })().catch(() => {});
  return { seen, close: () => reader.cancel().catch(() => {}) };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (check, label) => {
  for (let attempt = 0; attempt < 50; attempt += 1) { if (check()) return; await wait(50); }
  throw new Error(`timed out: ${label}`);
};
const threadWith = (threads, handle) => threads.find(thread => thread.handle === handle);
const chatOf = async (call, handle) => threadWith((await call('GET', '/api/bootstrap')).body.threads, handle);

test('the edit rule: one\'s own words, within the hour', () => {
  const now = 10_000_000;
  assert.equal(MESSAGE_EDIT_MS, 60 * 60 * 1000);
  assert.equal(canEditMessage({ text: 'привет', createdAt: now - 59 * 60 * 1000 }, now), true);
  assert.equal(canEditMessage({ text: 'привет', createdAt: now - 61 * 60 * 1000 }, now), false, 'an hour later the message stays as it is');
  assert.equal(canEditMessage({ text: '', image: '/uploads/a.png', createdAt: now }, now), false, 'a picture without words has nothing to change');
  assert.equal(canEditMessage({ sticker: 'gg', text: '', createdAt: now }, now), false);
  assert.equal(canEditMessage(null, now), false);
});

test('changing a message: only one\'s own, within the window, and the other side sees it at once with «изменено»', async () => {
  const ann = await person('editann');
  const bob = await person('editbob');
  const bobLive = await dmEvents(bob);
  await wait(100);
  const sent = threadWith((await ann('POST', '/api/messages/editbob', { text: 'Првиет' })).body.threads, 'editbob').messages[0];
  const theirs = threadWith((await bob('POST', '/api/messages/editann', { text: 'Привет!' })).body.threads, 'editann').messages[1];

  const edited = await ann('POST', '/api/messages/editbob/edit', { id: sent.id, text: 'Привет' });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  const mine = threadWith(edited.body.threads, 'editbob').messages.find(message => message.id === sent.id);
  assert.equal(mine.text, 'Привет');
  assert.equal(mine.edited, true);
  await until(() => bobLive.seen.some(event => event.edited === sent.id), 'the other side hears of the edit');
  const atBob = (await chatOf(bob, 'editann')).messages.find(message => message.id === sent.id);
  assert.equal(atBob.text, 'Привет');
  assert.equal(atBob.edited, true, 'the other person sees «изменено» too');

  assert.equal((await ann('POST', '/api/messages/editbob/edit', { id: theirs.id, text: 'Чужое' })).status, 403, 'someone else\'s message cannot be changed');
  assert.equal((await ann('POST', '/api/messages/editbob/edit', { id: sent.id, text: '   ' })).status, 400, 'a message cannot be emptied');
  assert.equal((await ann('POST', '/api/messages/editbob/edit', { id: 'nope', text: 'x' })).status, 404);
  const sticker = threadWith((await ann('POST', '/api/messages/editbob', { sticker: 'gg' })).body.threads, 'editbob').messages.at(-1);
  assert.equal((await ann('POST', '/api/messages/editbob/edit', { id: sticker.id, text: 'x' })).status, 403, 'a sticker has no words to change');

  await wait(EDIT_WINDOW + 200);
  const late = await ann('POST', '/api/messages/editbob/edit', { id: sent.id, text: 'Поздно' });
  assert.equal(late.status, 403, 'after the window the server refuses');
  assert.match(late.body.error, /в течение часа/);
  assert.equal((await chatOf(bob, 'editann')).messages.find(message => message.id === sent.id).text, 'Привет');
  bobLive.close();
});

test('removing a message: for me only, or for everyone with nothing left behind, also in the list of chats', async () => {
  const kim = await person('delkim');
  const lee = await person('dellee');
  const leeLive = await dmEvents(lee);
  await wait(100);
  await kim('POST', '/api/messages/dellee', { text: 'Первое' });
  const first = threadWith((await kim('GET', '/api/bootstrap')).body.threads, 'dellee').messages[0];
  const answer = threadWith((await lee('POST', '/api/messages/delkim', { text: 'Ответ', replyTo: first.id })).body.threads, 'delkim').messages[1];
  const last = threadWith((await kim('POST', '/api/messages/dellee', { text: 'Секрет, который передумал отправлять' })).body.threads, 'dellee').messages.at(-1);

  // «Удалить у всех»: only one's own.
  assert.equal((await kim('POST', '/api/messages/dellee/delete', { id: answer.id, for: 'all' })).status, 403, 'someone else\'s message cannot be removed for everyone');
  const gone = await kim('POST', '/api/messages/dellee/delete', { id: last.id, for: 'all' });
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  assert.ok(!threadWith(gone.body.threads, 'dellee').messages.some(message => message.id === last.id));
  await until(() => leeLive.seen.some(event => event.deleted === last.id), 'the other side hears of the removal');
  const atLee = await chatOf(lee, 'delkim');
  assert.ok(!atLee.messages.some(message => message.id === last.id), 'gone for the other person');
  assert.ok(!atLee.messages.some(message => /удал/i.test(message.text || '')), 'no «сообщение удалено» in its place');
  assert.equal(atLee.messages.at(-1).id, answer.id, 'the list of chats shows the message before it');
  assert.equal(atLee.unread, 0, 'a removed message no longer counts as unread');
  assert.equal((await kim('POST', '/api/messages/dellee/delete', { id: last.id, for: 'all' })).status, 404);

  // «Удалить у себя»: any message of the chat, gone only here.
  const hidden = await kim('POST', '/api/messages/dellee/delete', { id: answer.id, for: 'me' });
  assert.equal(hidden.status, 200);
  assert.deepEqual(threadWith(hidden.body.threads, 'dellee').messages.map(message => message.id), [first.id]);
  assert.ok((await chatOf(lee, 'delkim')).messages.some(message => message.id === answer.id), 'the other person still has it');
  assert.equal((await kim('POST', '/api/messages/dellee/edit', { id: answer.id, text: 'x' })).status, 404);

  // A reply to a message removed for everyone keeps no quote block of it.
  const own = threadWith((await lee('POST', '/api/messages/delkim', { text: 'Скоро удалю' })).body.threads, 'delkim').messages.at(-1);
  const reply = threadWith((await kim('POST', '/api/messages/dellee', { text: 'Ок', replyTo: own.id })).body.threads, 'dellee').messages.at(-1);
  assert.equal(reply.replyTo.id, own.id);
  await lee('POST', '/api/messages/delkim/delete', { id: own.id, for: 'all' });
  assert.equal((await chatOf(kim, 'dellee')).messages.find(message => message.id === reply.id).replyTo, undefined);

  // Hidden by both sides, the whole chat leaves the list.
  await kim('POST', '/api/messages/dellee/delete', { id: first.id, for: 'me' });
  await kim('POST', '/api/messages/dellee/delete', { id: reply.id, for: 'me' });
  assert.equal(await chatOf(kim, 'dellee'), undefined);
  assert.equal((await kim('POST', '/api/messages/nobodyhere/delete', { id: first.id })).status, 404);
  leeLive.close();
});
