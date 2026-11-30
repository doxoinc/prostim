#!/usr/bin/env node
// Moves the Gmail sending settings of «the box 26» (Render) into dotop's settings on AWS (SSM /prostim/env/), so
// the site sends its letters — the codes to confirm an e-mail and to sign in — from the same Gmail account. Run on
// the Mac after `aws login --region eu-north-1 --profile prostim`:
//
//   node deploy/aws/mail-from-render.mjs
//
// The Render API key is typed with the input hidden. The values go from Render to SSM and are never printed: the
// script shows only their names, the sender's address and whether Google accepts them. Then the site restarts
// (a few seconds) and reads them: from then on every new account confirms its e-mail with a code.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PROFILE = process.env.AWS_PROFILE || 'prostim';
const INSTANCE = process.env.INSTANCE || 'i-00bebee882840e850';
const AWS = process.env.AWS_CLI || (existsSync(path.join(os.homedir(), '.local/bin/aws')) ? path.join(os.homedir(), '.local/bin/aws') : 'aws');
const SERVICE = /the[-\s_]?box[-\s_]?26/i;
const aws = async args => (await run(AWS, [...args, '--profile', PROFILE, '--region', 'eu-north-1', '--output', 'text'], { env: { ...process.env, AWS_PAGER: '' } })).stdout.trim();
const fail = text => { console.error(text); process.exit(1); };

function askHidden(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = text => { if (!muted) rl.output.write(text); };
    rl.question(question, answer => { rl.close(); process.stdout.write('\n'); resolve(answer.replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]/g, '').trim()); });
    muted = true;
  });
}

async function render(key, pathname) {
  const response = await fetch(`https://api.render.com/v1${pathname}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (response.status === 401 || response.status === 403) fail('Render не принял ключ API — создай новый: dashboard.render.com → Account Settings → API Keys');
  if (!response.ok) fail(`Render ответил ${response.status} на ${pathname.split('?')[0]}`);
  return response.json();
}

// The settings of the service, or of an environment group linked to it.
async function boxSettings(key) {
  const services = (await render(key, '/services?limit=100')).map(item => item.service || item).filter(item => item?.id);
  const box = services.find(service => SERVICE.test(service.name || '') || SERVICE.test(service.slug || ''));
  if (!box) fail(`На Render нет сервиса «the box 26». Есть: ${services.map(service => service.name).join(', ') || 'ничего'}`);
  const vars = (await render(key, `/services/${box.id}/env-vars?limit=100`)).map(item => item.envVar || item).filter(item => item?.key);
  if (vars.some(item => item.key.startsWith('GOOGLE_MAIL_'))) return { name: box.name, vars };
  for (const entry of await render(key, '/env-groups?limit=100')) {
    const group = entry.envGroup || entry;
    if (!group?.id) continue;
    const full = await render(key, `/env-groups/${group.id}`);
    const groupVars = full.envVars || full.envGroup?.envVars || [];
    if (groupVars.some(item => String(item.key).startsWith('GOOGLE_MAIL_'))) return { name: `${box.name} (группа ${group.name})`, vars: groupVars };
  }
  return { name: box.name, vars };
}

async function main() {
  try { await aws(['sts', 'get-caller-identity']); } catch { fail('Сначала войди в AWS: aws login --region eu-north-1 --profile prostim'); }
  const key = await askHidden('Ключ Render API (dashboard.render.com → Account Settings → API Keys, ввод скрыт): ');
  if (!/^rnd_[\w-]{10,}$/.test(key)) fail('Ключ Render API начинается с rnd_');

  const { name, vars } = await boxSettings(key);
  const value = variable => String(vars.find(item => item.key === variable)?.value || '');
  const refreshKey = vars.map(item => item.key).filter(variable => variable.startsWith('GOOGLE_MAIL_REFRESH') && value(variable)).sort()[0] || 'GOOGLE_MAIL_REFRESH_TOKEN';
  const settings = { GOOGLE_MAIL_CLIENT_ID: value('GOOGLE_MAIL_CLIENT_ID'), GOOGLE_MAIL_CLIENT_SECRET: value('GOOGLE_MAIL_CLIENT_SECRET'), [refreshKey]: value(refreshKey), GOOGLE_MAIL_SENDER: value('GOOGLE_MAIL_SENDER') };
  const missing = Object.entries(settings).filter(([, text]) => !text).map(([variable]) => variable);
  if (missing.length) fail(`У «${name}» нет ${missing.join(', ')} — перенести нечего`);
  const sender = (/<([^<>\s]+@[^<>\s]+)>/.exec(settings.GOOGLE_MAIL_SENDER) || [])[1] || settings.GOOGLE_MAIL_SENDER.trim();
  console.log(`✓ Нашёл настройки Gmail у «${name}»: отправитель ${sender}`);

  // The same check the site makes before a letter: Google gives an access token for the refresh token.
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ client_id: settings.GOOGLE_MAIL_CLIENT_ID, client_secret: settings.GOOGLE_MAIL_CLIENT_SECRET, refresh_token: settings[refreshKey], grant_type: 'refresh_token' }), signal: AbortSignal.timeout(20000) });
  const google = await response.json().catch(() => ({}));
  if (!response.ok || !google.access_token) fail(`Google не принял эти настройки (${google.error || response.status}${google.error_description ? `: ${google.error_description}` : ''}) — ничего не переношу`);
  if (google.scope && !/gmail\.send|mail\.google\.com/.test(google.scope)) fail(`У доступа нет права отправлять письма (есть: ${google.scope}) — ничего не переношу`);
  console.log('✓ Google принял их, право отправлять письма есть');

  // Letters come from «dotop», the address is the Gmail account's.
  const values = { ...settings, MAIL_FROM: `dotop <${sender}>` };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dotop-mail-'));
  try {
    for (const [variable, text] of Object.entries(values)) {
      const file = path.join(dir, 'parameter.json');
      writeFileSync(file, JSON.stringify({ Name: `/prostim/env/${variable}`, Value: text, Type: 'SecureString', Overwrite: true }), { mode: 0o600 });
      await aws(['ssm', 'put-parameter', '--cli-input-json', `file://${file}`]);
      console.log(`✓ ${variable} → AWS`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log('Перезапускаю сайт, чтобы он взял настройки (несколько секунд)…');
  const commands = ['systemctl restart prostim', 'sleep 4', 'systemctl is-active prostim'];
  const id = await aws(['ssm', 'send-command', '--instance-ids', INSTANCE, '--document-name', 'AWS-RunShellScript', '--parameters', JSON.stringify({ commands }), '--query', 'Command.CommandId']);
  await aws(['ssm', 'wait', 'command-executed', '--command-id', id, '--instance-id', INSTANCE]).catch(() => {});
  const out = await aws(['ssm', 'get-command-invocation', '--command-id', id, '--instance-id', INSTANCE, '--query', 'StandardOutputContent']);
  console.log(/^active$/m.test(out) ? `Готово: сайт отправляет письма с ${sender}` : `Настройки в AWS, но сайт не ответил после перезапуска:\n${out}`);
}

await main();
