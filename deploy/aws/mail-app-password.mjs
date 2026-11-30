#!/usr/bin/env node
// dotop's letters — the codes to confirm an e-mail and to sign in — from a Gmail account through its app password
// (SMTP, smtp.gmail.com:465). The app password does not expire like an OAuth grant of an app in testing does; it
// works while the account keeps 2-Step Verification and the password is not removed. Run on the Mac after
// `aws login --region eu-north-1 --profile prostim`:
//
//   node deploy/aws/mail-app-password.mjs warcudagames@gmail.com
//
// The app password (myaccount.google.com/apppasswords) is typed with the input hidden and never printed. The
// script signs in to Gmail with it first (no letter is sent), then writes GMAIL_USER, GMAIL_APP_PASSWORD and
// MAIL_FROM «dotop <address>» to SSM, removes Gmail API settings that would win over them, and restarts the site.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PROFILE = process.env.AWS_PROFILE || 'prostim';
const INSTANCE = process.env.INSTANCE || 'i-00bebee882840e850';
const AWS = process.env.AWS_CLI || (existsSync(path.join(os.homedir(), '.local/bin/aws')) ? path.join(os.homedir(), '.local/bin/aws') : 'aws');
const aws = async args => (await run(AWS, [...args, '--profile', PROFILE, '--region', 'eu-north-1', '--output', 'text'], { env: { ...process.env, AWS_PAGER: '' } })).stdout.trim();
const fail = text => { console.error(text); process.exit(1); };

function askHidden(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = text => { if (!muted) rl.output.write(text); };
    rl.question(question, answer => { rl.close(); process.stdout.write('\n'); resolve(answer.replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]/g, '')); });
    muted = true;
  });
}

// Signs in to smtp.gmail.com the way the site will, and leaves: 220 → EHLO → AUTH PLAIN → 235 → QUIT.
export function smtpLogin(user, pass, { host = 'smtp.gmail.com', port = 465, connect = tls.connect } = {}) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, servername: host });
    socket.setTimeout(20000, () => { socket.destroy(); reject(new Error('Gmail не ответил за 20 секунд')); });
    socket.on('error', error => reject(error));
    let buffer = '';
    let step = 0;
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n');
      const final = lines.find(line => /^\d{3}( |$)/.test(line));
      if (!final) return;
      buffer = '';
      const code = final.slice(0, 3);
      if (step === 0 && code === '220') { step = 1; socket.write('EHLO dotop.local\r\n'); }
      else if (step === 1 && code === '250') { step = 2; socket.write(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`).toString('base64')}\r\n`); }
      else if (step === 2 && code === '235') { socket.end('QUIT\r\n'); resolve(); }
      else { socket.destroy(); reject(new Error(final.trim())); }
    });
  });
}

async function main() {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('Укажи адрес Gmail: node deploy/aws/mail-app-password.mjs warcudagames@gmail.com');
  try { await aws(['sts', 'get-caller-identity']); } catch { fail('Сначала войди в AWS: aws login --region eu-north-1 --profile prostim'); }
  const pass = (await askHidden(`Пароль приложения для ${email} (16 букв, ввод скрыт): `)).replace(/\s+/g, '');
  if (!/^[a-z]{16}$/i.test(pass)) fail('Пароль приложения — 16 латинских букв: myaccount.google.com/apppasswords');

  try { await smtpLogin(email, pass); } catch (error) {
    fail(/535|534|Username and Password/i.test(error.message) ? `Gmail не принял пароль приложения для ${email} — создай новый на myaccount.google.com/apppasswords. Ничего не меняю` : `Не получилось войти в Gmail: ${error.message}. Ничего не меняю`);
  }
  console.log(`✓ Gmail принял пароль приложения для ${email}`);

  const values = { GMAIL_USER: email, GMAIL_APP_PASSWORD: pass, MAIL_FROM: `dotop <${email}>` };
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
  // Gmail API settings are tried before SMTP: a dead grant left there would stop every letter.
  await aws(['ssm', 'delete-parameters', '--names', ...['CLIENT_ID', 'CLIENT_SECRET', 'REFRESH_TOKEN', 'SENDER'].map(name => `/prostim/env/GOOGLE_MAIL_${name}`)]).catch(() => {});

  console.log('Перезапускаю сайт, чтобы он взял настройки (несколько секунд)…');
  const commands = ['systemctl restart prostim', 'sleep 4', 'systemctl is-active prostim'];
  const id = await aws(['ssm', 'send-command', '--instance-ids', INSTANCE, '--document-name', 'AWS-RunShellScript', '--parameters', JSON.stringify({ commands }), '--query', 'Command.CommandId']);
  await aws(['ssm', 'wait', 'command-executed', '--command-id', id, '--instance-id', INSTANCE]).catch(() => {});
  const out = await aws(['ssm', 'get-command-invocation', '--command-id', id, '--instance-id', INSTANCE, '--query', 'StandardOutputContent']);
  console.log(/^active$/m.test(out) ? `Готово: сайт отправляет письма с ${email}` : `Настройки в AWS, но сайт не ответил после перезапуска:\n${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
