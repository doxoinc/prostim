#!/usr/bin/env node
// Sets a new password for one dotop account on the AWS server — for an account with no e-mail to reset it by.
// Run on the Mac after `aws login --region eu-north-1 --profile prostim`:
//
//   node deploy/aws/set-password.mjs eduardo
//
// The password is typed here with the input hidden and never leaves the Mac: only its scrypt hash goes to the
// server. The server stops for a few seconds (it keeps the database in memory and writes it on stop), the hash is
// written into db.json, and the server starts again. Sessions already signed in stay signed in.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { hashPassword } from '../../site/server/util.mjs';

const run = promisify(execFile);
const PROFILE = process.env.AWS_PROFILE || 'prostim';
const INSTANCE = process.env.INSTANCE || 'i-00bebee882840e850';
const AWS = process.env.AWS_CLI || (existsSync(path.join(os.homedir(), '.local/bin/aws')) ? path.join(os.homedir(), '.local/bin/aws') : 'aws');
const handle = String(process.argv[2] || '').replace(/^@/, '').toLowerCase();
if (!/^[a-z0-9_]{3,20}$/.test(handle)) { console.error('Укажи ник: node deploy/aws/set-password.mjs eduardo'); process.exit(1); }

function askHidden(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = text => { if (!muted) rl.output.write(text); };
    rl.question(question, answer => { rl.close(); process.stdout.write('\n'); resolve(answer.replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]/g, '')); });
    muted = true;
  });
}

const aws = async args => (await run(AWS, [...args, '--profile', PROFILE, '--region', 'eu-north-1', '--output', 'text'], { env: { ...process.env, AWS_PAGER: '' } })).stdout.trim();

const password = await askHidden(`Новый пароль для @${handle} (ввод скрыт): `);
if (password.length < 6 || password.length > 200) { console.error('Пароль: от 6 символов'); process.exit(1); }
if (await askHidden('Ещё раз: ') !== password) { console.error('Пароли не совпали — ничего не меняю'); process.exit(1); }

const job = Buffer.from(JSON.stringify({ handle, hash: await hashPassword(password) })).toString('base64');
const DB = process.env.DB_FILE || '/var/lib/prostim/db.json';
// Written next to the file and moved over it, with the owner and mode of the old one.
const patch = `const fs=require('fs');const f='${DB}';const j=JSON.parse(Buffer.from('${job}','base64'));const st=fs.statSync(f);const d=JSON.parse(fs.readFileSync(f,'utf8'));const u=Object.values(d.users).find(x=>x.handle===j.handle);if(!u){console.log('NO_USER');process.exit(0)}u.passwordHash=j.hash;fs.writeFileSync(f+'.tmp',JSON.stringify(d));fs.chownSync(f+'.tmp',st.uid,st.gid);fs.chmodSync(f+'.tmp',st.mode);fs.renameSync(f+'.tmp',f);console.log('OK');`;
if (process.env.PATCH_ONLY) { console.log(patch); process.exit(0); }
// The server starts again whatever happens to the patch.
const commands = ['systemctl stop prostim', `node -e "${patch}"`, 'systemctl start prostim', 'sleep 3', 'systemctl is-active prostim'];
const parameters = JSON.stringify({ commands });
console.log('Ставлю пароль на сервере (сайт остановится на несколько секунд)…');
const id = await aws(['ssm', 'send-command', '--instance-ids', INSTANCE, '--document-name', 'AWS-RunShellScript', '--parameters', parameters, '--query', 'Command.CommandId']);
await aws(['ssm', 'wait', 'command-executed', '--command-id', id, '--instance-id', INSTANCE]).catch(() => {});
const out = await aws(['ssm', 'get-command-invocation', '--command-id', id, '--instance-id', INSTANCE, '--query', 'StandardOutputContent']);
if (out.includes('NO_USER')) { console.error(`На сайте нет аккаунта @${handle}`); process.exit(1); }
if (!out.includes('OK')) { console.error(`Не получилось:\n${out}`); process.exit(1); }
console.log(`Готово: @${handle} входит с новым паролем. Сайт снова работает: ${out.includes('active') ? 'да' : 'проверь /healthz'}`);
