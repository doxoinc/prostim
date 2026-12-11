import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boxCharge, boxSizes, BOX_PLUS_MINUTES } from '../server/boxes.mjs';

// Cloud computers end to end, with the «local» runner: the boot script runs as a process here instead of a
// Fargate task, but everything else is real — the agent connects with its own token, its project appears in
// ИИ-мир, files are saved on stop and come back on the next start.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5760 + Math.floor(Math.random() * 30); // apart from the other suites
const base = `http://127.0.0.1:${port}`;
let dataDir;
let server;

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
}
const until = async (check, label, tries = 120) => {
  for (let attempt = 0; attempt < tries; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 250)); }
  throw new Error(`timed out: ${label}`);
};

test.before(async () => {
  dataDir = process.env.BOX_TEST_DIR || await mkdtemp(path.join(os.tmpdir(), 'dotop-boxes-'));
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: 'local', BOX_BUCKET: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '', CLOUD_TEST_TOPUP: '1' }, stdio: 'ignore' });
  await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
});
test.after(async () => { server?.kill(); await once(server, 'exit').catch(() => {}); if (!process.env.BOX_TEST_DIR) await rm(dataDir, { recursive: true, force: true }); });

test('what an hour costs: Plus hours of «Стандарт» first, then the balance; bigger computers only from the balance', () => {
  assert.deepEqual(boxCharge('standard', 30, 600), { included: 30, paidUsd: 0 });
  assert.deepEqual(boxCharge('standard', 30, 10), { included: 10, paidUsd: Math.round(20 / 60 * boxSizes.standard.priceUsdHour * 10000) / 10000 });
  assert.deepEqual(boxCharge('studio', 60, 600), { included: 0, paidUsd: boxSizes.studio.priceUsdHour });
  assert.equal(BOX_PLUS_MINUTES, 600);
  for (const size of Object.values(boxSizes)) assert.ok(size.priceUsdHour > size.costUsdHour, `${size.label}: the price covers what AWS charges`);
});

test('the boot script is served to the computers, and Plus lists the cloud computer', async () => {
  const response = await fetch(`${base}/box-boot.sh`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /shellscript/);
  assert.match(await response.text(), /dotop-tools/);
  // The computer asks whether to keep running with its own key; without a known key the answer is no.
  assert.equal((await fetch(`${base}/api/agent/box/alive`)).status, 401);
  assert.equal((await fetch(`${base}/api/agent/box/alive`, { headers: { Authorization: 'Bearer nobody' } })).status, 401);
  const android = await fetch(`${base}/android.sh`);
  assert.equal(android.status, 200, 'the one-command Android setup');
  const script = await android.text();
  assert.match(script, /pkg install -y nodejs git/);
  assert.match(script, /--name "Телефон Android"/);
  const { plusPlan, plusCompare } = await import('../src/ads.js');
  assert.ok(plusPlan.perks.some(perk => /Облачный ПК/.test(perk)));
  assert.ok(plusCompare.some(([label]) => /Облачный ПК/.test(label)));
});

test('a cloud computer starts on Plus hours, its agent joins ИИ-мир, and its files survive a stop', async () => {
  const me = client();
  assert.equal((await me('POST', '/api/auth/register', { handle: 'boxowner', name: 'Облачник', password: 'secret12' })).status, 200);
  const before = (await me('GET', '/api/box')).body;
  assert.equal(before.enabled, true);
  assert.deepEqual(before.sizes.map(size => size.key), ['standard', 'power', 'studio', 'gpu', 'gpuPro']);
  assert.deepEqual(before.sizes.map(size => size.kind), ['cpu', 'cpu', 'cpu', 'gpu', 'gpu'], 'two kinds: on the processor and with a card');
  assert.match(before.sizes.find(size => size.key === 'gpu').gpu, /NVIDIA T4/);
  assert.doesNotMatch(before.sizes.find(size => size.key === 'studio').what, /Unity/, 'no promise of Unity without a screen');
  assert.equal((await me('POST', '/api/box/start', { size: 'standard' })).status, 402, 'nothing to pay with: no Plus hours, no balance');
  assert.equal((await me('POST', '/api/plus/trial', {})).status, 200);
  const big = await me('POST', '/api/box/start', { size: 'studio' });
  assert.equal(big.status, 402, 'the big ones need money on the balance');
  const started = await me('POST', '/api/box/start', { size: 'standard' });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(started.body.box.status, 'starting');
  assert.equal(started.body.minutesLeft, 600, 'ten hours a month in Plus');

  // The agent inside connects by itself, with the box's own token, and brings its project.
  const workspace = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.device?.name === 'Облачный ПК'), 'agent online');
  assert.equal(workspace.name, 'мой-проект');
  assert.equal(workspace.role, 'owner');
  assert.equal((await me('GET', '/api/box')).body.box.status, 'running', 'running as soon as its agent is here, not at the next minute');

  // A file in the project, then a stop: the boot script saves the files on its way out.
  const work = path.join(dataDir, 'box-work', started.body.box.id, 'projects', 'мой-проект');
  await writeFile(path.join(work, 'index.html'), '<h1>Сделано с телефона</h1>');
  await me('POST', '/api/box/stop', {});
  await until(async () => { try { return (await readFile(path.join(dataDir, 'boxes', `${started.body.box.id}.tgz`))).length > 0; } catch { return false; } }, 'files saved');

  // Next start: a clean machine, the same files, the same project in ИИ-мир.
  await until(async () => Object.values(JSON.parse(await readFile(path.join(dataDir, 'db.json'), 'utf8')).boxes || {})[0]?.savedAt > 0, 'the save is recorded');
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped once the last save is in', 40);
  await until(async () => !(await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.id === workspace.id)?.device?.online, 'agent gone');
  const again = await until(async () => { const result = await me('POST', '/api/box/start', { size: 'standard' }); return result.status === 200 && result.body.box.status === 'starting' ? result : null; }, 'start again', 40);
  assert.equal(again.body.box.id, started.body.box.id, 'one computer per person');
  const back = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.id === workspace.id && item.device?.online), 'back online');
  assert.ok(back, 'the same project, not a new one');
  assert.equal(await readFile(path.join(work, 'index.html'), 'utf8'), '<h1>Сделано с телефона</h1>');
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped at the end', 60);
});

test('unlinking a running cloud computer stops it first: it saves its files, then its key goes', async () => {
  const me = client();
  assert.equal((await me('POST', '/api/auth/register', { handle: 'boxunlink', name: 'Отвязка', password: 'secret12' })).status, 200);
  assert.equal((await me('POST', '/api/plus/trial', {})).status, 200);
  const started = await me('POST', '/api/box/start', { size: 'standard' });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const workspace = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.device?.name === 'Облачный ПК'), 'agent online');
  const work = path.join(dataDir, 'box-work', started.body.box.id, 'projects', 'мой-проект');
  await writeFile(path.join(work, 'notes.txt'), 'не потерять');
  const unlinked = await me('DELETE', `/api/devices/${workspace.device.id}`, {});
  assert.equal(unlinked.status, 200);
  assert.equal(unlinked.body.stopping, true, 'it was running: it stops first');
  assert.ok(!(await me('GET', '/api/workspaces')).body.workspaces?.some(item => item.device?.id === workspace.device.id), 'its folders leave the list at once');
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped after its last save', 60);
  // The data file is written a moment after the change: wait for it, as the test above does.
  const state = await until(async () => { const value = JSON.parse(await readFile(path.join(dataDir, 'db.json'), 'utf8')); return Object.values(value.boxes || {}).some(box => box.id === started.body.box.id && box.savedAt > 0) && value.devices?.[workspace.device.id]?.revoked ? value : null; }, 'the save and the taken key are on disk');
  assert.ok(state.boxes && Object.values(state.boxes).some(box => box.id === started.body.box.id && box.savedAt > 0), 'the files were saved with its own key');
  assert.equal(state.devices[workspace.device.id].revoked, true, 'and only then the key was taken');
  assert.ok(!(await me('GET', '/api/workspaces')).body.workspaces?.some(item => item.device?.id === workspace.device.id), 'its folders do not come back');
  const again = await until(async () => { const result = await me('POST', '/api/box/start', { size: 'standard' }); return result.status === 200 && result.body.box.status === 'starting' ? result : null; }, 'start again', 40);
  const back = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.device?.name === 'Облачный ПК'), 'back after a new start');
  assert.equal(back.device.id, workspace.device.id, 'the same computer comes back with a new key');
  assert.equal(await readFile(path.join(dataDir, 'box-work', again.body.box.id, 'projects', 'мой-проект', 'notes.txt'), 'utf8'), 'не потерять');
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped at the end', 60);
});

test('a cloud computer never sits empty: «Новый проект» works on it with no folder, survives a restart, and a folder removed with its files does not hide the next one', async () => {
  const me = client();
  assert.equal((await me('POST', '/api/auth/register', { handle: 'boxempty', name: 'Пустой', password: 'secret12' })).status, 200);
  assert.equal((await me('POST', '/api/plus/trial', {})).status, 200);
  const started = await me('POST', '/api/box/start', { size: 'standard' });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const first = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.device?.name === 'Облачный ПК'), 'agent online');
  const deviceId = first.device.id;
  // The box itself carries its computer, so a page can offer «Новый проект» there before any folder exists.
  const box = (await me('GET', '/api/box')).body.box;
  assert.equal(box.device?.id, deviceId);
  assert.equal(box.device.online, true);
  assert.ok(box.device.version, 'with the agent version the guide checks');

  // The only project goes, files and all: the computer runs on with nothing to show.
  const removed = await me('POST', `/api/workspaces/${first.id}/remove`, { files: true });
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(removed.body.deletedFiles, true);
  assert.ok(!(await me('GET', '/api/workspaces')).body.workspaces?.some(item => item.device?.id === deviceId && item.present), 'no project left');
  assert.equal((await me('GET', '/api/box')).body.box.status, 'running');

  // «Новый проект» on the computer itself: the folder goes to ~/projects, where the next start finds it.
  const made = await me('POST', `/api/devices/${deviceId}/projects`, { name: 'Ровер', idea: 'Игра про ровер на Марсе', category: 'games' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const work = path.join(dataDir, 'box-work', started.body.box.id);
  const folder = (await me('GET', '/api/workspaces')).body.workspaces.find(item => item.id === made.body.workspaceId).name;
  assert.ok((await readFile(path.join(work, 'projects', folder, 'README.md'), 'utf8')).includes('Ровер'), 'in ~/projects, not ~/prostim-projects');
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped', 60);
  await until(async () => { const result = await me('POST', '/api/box/start', { size: 'standard' }); return result.status === 200 && result.body.box.status === 'starting'; }, 'start again', 40);
  const back = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.id === made.body.workspaceId && item.present && item.device?.online), 'the new project back after a restart');
  assert.equal(back.name, folder);
  assert.ok(!(await me('GET', '/api/workspaces')).body.workspaces?.some(item => item.device?.id === deviceId && item.present && item.name === 'мой-проект'), 'the removed one stays removed');

  // That one goes with its files too: the next start makes a fresh «мой-проект» at the old path, and it shows.
  assert.equal(made.body.task, null, 'a new project starts with no task');
  const gone = await until(async () => { const result = await me('POST', `/api/workspaces/${back.id}/remove`, { files: true }); return result.status === 200 ? result : null; }, 'removed with its files', 40);
  assert.equal(gone.body.deletedFiles, true);
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped again', 60);
  await until(async () => { const result = await me('POST', '/api/box/start', { size: 'standard' }); return result.status === 200 && result.body.box.status === 'starting'; }, 'third start', 40);
  const fresh = await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.id === deviceId && item.present && item.device?.online), 'a fresh default project');
  assert.equal(fresh.name, 'мой-проект');
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped at the end', 60);
});

test('without Plus a cloud computer is rented from the balance: at least an hour of the chosen size to start', async () => {
  const me = client();
  assert.equal((await me('POST', '/api/auth/register', { handle: 'boxbalance', name: 'Без Плюса', password: 'secret12' })).status, 200);
  const empty = await me('POST', '/api/box/start', { size: 'standard' });
  assert.equal(empty.status, 402);
  assert.match(empty.body.error, /хотя бы на час/);
  const topup = await me('POST', '/api/cloud/topup', { amount: 3 });
  assert.equal(topup.status, 200, JSON.stringify(topup.body));
  const paid = await me('POST', `/api/payments/${topup.body.payment.id}/test`, {});
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const view = (await me('GET', '/api/box')).body;
  assert.equal(view.plus, false);
  assert.equal(view.balanceUsd, 3);
  const started = await me('POST', '/api/box/start', { size: 'power' });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(started.body.box.status, 'starting', 'no Plus needed');
  await until(async () => (await me('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.device?.name === 'Облачный ПК'), 'agent online');
  await me('POST', '/api/box/stop', {});
  await until(async () => (await me('GET', '/api/box')).body.box.status === 'stopped', 'stopped at the end', 160);
});
