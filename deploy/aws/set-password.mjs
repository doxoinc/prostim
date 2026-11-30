#!/usr/bin/env node
// Sets a new password for one dotop account on the AWS server — for an account with no e-mail to reset it by — or
// makes a new account with an e-mail already confirmed (the site sends no letters yet). Run on the Mac after
// `aws login --region eu-north-1 --profile prostim`:
//
//   node deploy/aws/set-password.mjs eduardo
//   node deploy/aws/set-password.mjs warcudagames --create --email warcudagames@gmail.com --name "Warcuda Games"
//
// The password is typed here with the input hidden and never leaves the Mac: only its scrypt hash goes to the
// server. The server stops for a few seconds (it keeps the database in memory and writes it on stop), the hash is
// written into db.json, and the server starts again. Sessions already signed in stay signed in.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { colorFor, hashPassword, initialsOf } from '../../site/server/util.mjs';

// What runs on the server: change db.json (written next to it and moved over it, with the old owner and mode) and
// print OK, or why not. job is base64 JSON { handle, email, fresh, hash }; fresh is a new account or null.
export const dbPatch = (file, job) => `const fs=require('fs');const f='${file}';const j=JSON.parse(Buffer.from('${job}','base64'));const st=fs.statSync(f);const d=JSON.parse(fs.readFileSync(f,'utf8'));const all=Object.values(d.users);let u=all.find(x=>x.handle===j.handle);if(j.fresh){if(u){console.log('HANDLE_TAKEN');process.exit(0)}if(j.email&&all.some(x=>x.email===j.email)){console.log('EMAIL_TAKEN');process.exit(0)}u=d.users[j.fresh.id]=j.fresh}if(!u){console.log('NO_USER');process.exit(0)}if(j.email&&!j.fresh&&!all.some(x=>x.email===j.email&&x!==u)){u.email=j.email;u.emailVerified=true}u.passwordHash=j.hash;fs.writeFileSync(f+'.tmp',JSON.stringify(d));fs.chownSync(f+'.tmp',st.uid,st.gid);fs.chmodSync(f+'.tmp',st.mode);fs.renameSync(f+'.tmp',f);console.log('OK');`;

// A new account looks like one made on the site (server/index.mjs createUser), with its e-mail confirmed.
export async function makeJob({ handle, email = '', name = '', create = false, password }) {
  const fresh = create ? { id: randomUUID(), handle, name: name || handle, initials: initialsOf(name || handle), color: colorFor(handle), bio: '', createdAt: Date.now(), onboarding: true, ...(email ? { email, emailVerified: true } : {}) } : null;
  return Buffer.from(JSON.stringify({ handle, email, fresh, hash: await hashPassword(password) })).toString('base64');
}

function askHidden(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = text => { if (!muted) rl.output.write(text); };
    rl.question(question, answer => { rl.close(); process.stdout.write('\n'); resolve(answer.replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]/g, '')); });
    muted = true;
  });
}

async function main() {
  const run = promisify(execFile);
  const PROFILE = process.env.AWS_PROFILE || 'prostim';
  const INSTANCE = process.env.INSTANCE || 'i-00bebee882840e850';
  const AWS = process.env.AWS_CLI || (existsSync(path.join(os.homedir(), '.local/bin/aws')) ? path.join(os.homedir(), '.local/bin/aws') : 'aws');
  const aws = async args => (await run(AWS, [...args, '--profile', PROFILE, '--region', 'eu-north-1', '--output', 'text'], { env: { ...process.env, AWS_PAGER: '' } })).stdout.trim();
  const handle = String(process.argv[2] || '').replace(/^@/, '').toLowerCase();
  const option = name => { const index = process.argv.indexOf(`--${name}`); return index > 0 ? String(process.argv[index + 1] || '') : ''; };
  const create = process.argv.includes('--create');
  const email = option('email').trim().toLowerCase();
  const name = option('name').trim() || handle;
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) { console.error('Укажи ник: node deploy/aws/set-password.mjs eduardo'); process.exit(1); }
  if (['me', 'admin', 'api', 'root', 'support', 'prostim', 'dotop'].includes(handle)) { console.error('Этот ник занят сайтом'); process.exit(1); }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { console.error('Проверь почту'); process.exit(1); }

  const password = await askHidden(`${create ? 'Пароль нового аккаунта' : 'Новый пароль'} @${handle} (ввод скрыт): `);
  if (password.length < 6 || password.length > 200) { console.error('Пароль: от 6 символов'); process.exit(1); }
  if (await askHidden('Ещё раз: ') !== password) { console.error('Пароли не совпали — ничего не меняю'); process.exit(1); }

  const job = await makeJob({ handle, email, name, create, password });
  // The server starts again whatever happens to the patch.
  const commands = ['systemctl stop prostim', `node -e "${dbPatch('/var/lib/prostim/db.json', job)}"`, 'systemctl start prostim', 'sleep 3', 'systemctl is-active prostim'];
  console.log(`${create ? 'Создаю аккаунт' : 'Ставлю пароль'} на сервере (сайт остановится на несколько секунд)…`);
  const id = await aws(['ssm', 'send-command', '--instance-ids', INSTANCE, '--document-name', 'AWS-RunShellScript', '--parameters', JSON.stringify({ commands }), '--query', 'Command.CommandId']);
  await aws(['ssm', 'wait', 'command-executed', '--command-id', id, '--instance-id', INSTANCE]).catch(() => {});
  const out = await aws(['ssm', 'get-command-invocation', '--command-id', id, '--instance-id', INSTANCE, '--query', 'StandardOutputContent']);
  if (out.includes('NO_USER')) { console.error(`На сайте нет аккаунта @${handle} (новый: добавь --create)`); process.exit(1); }
  if (out.includes('HANDLE_TAKEN')) { console.error(`Ник @${handle} уже занят — без --create меняется пароль у него`); process.exit(1); }
  if (out.includes('EMAIL_TAKEN')) { console.error(`Почта ${email} уже у другого аккаунта`); process.exit(1); }
  if (!out.includes('OK')) { console.error(`Не получилось:\n${out}`); process.exit(1); }
  console.log(`Готово: @${handle}${create ? ' создан' : ''}${email ? `, почта ${email}` : ''}. Вход — ник или почта и этот пароль. Сайт снова работает: ${out.includes('active') ? 'да' : 'проверь /healthz'}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
