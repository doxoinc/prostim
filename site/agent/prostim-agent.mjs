#!/usr/bin/env node
// dotop device agent: connects this computer to dotop, runs Claude Code or Codex
// in the chosen project folders and streams every step back to the site.
// Files never leave the computer except what a task shows (steps, diffs, file you open).

import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs, existsSync, readdirSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const VERSION = '0.25.0';
const MODES = ['read', 'edit', 'full'];
// Levels of reasoning the site knows, weakest first, and the shape of a model name it may pass on (it goes
// into a command line argument and into Codex's TOML, so no quotes, spaces or brackets).
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Model names go to the programs as one argument each, never through a shell: «/» and «@» are fine
// (Codex names a model of another provider openai/gpt-6.2-sol).
const MODEL_ID = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
// Codex models list one more level of reasoning than Claude Code has.
const CODEX_EFFORTS = [...EFFORTS, 'ultra'];
// The agent's own loop of tools (DeepSeek, Gemini, models of one's own): model names go into JSON, so they may
// have «/» and «@»; how many steps a task may take and how much of each tool's output the model sees.
const API_MODEL = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
const API_STEPS = 150;
const API_OUTPUT = 12000;
const API_HISTORY = 400000;
const CHAT_PROVIDER_NAMES = { deepseek: 'DeepSeek', gemini: 'Gemini', custom: 'Своя модель' };
// A cloud computer of dotop (box-boot.sh sets DOTOP_BOX): the only place where the site may start a sign-in
// to a person's own Claude or ChatGPT account.
const IS_BOX = Boolean(process.env.DOTOP_BOX);
// Where «Новый проект» and «Своя версия» put a new folder: ~/prostim-projects on a person's computer; on a cloud
// PC ~/projects, the folder its boot script hands to the agent on every start (box-boot.sh) — a project made
// anywhere else would not come back after the computer restarts.
const newProjectsBase = () => path.join(os.homedir(), IS_BOX ? 'projects' : 'prostim-projects');
// A cloud computer with a card runs a desktop with a VNC server on this port (localhost only, box-boot.sh);
// its screen opens in the browser through the site (openScreen).
const SCREEN_PORT = Number(process.env.DOTOP_SCREEN_PORT || 0);
const hasScreen = () => Boolean(SCREEN_PORT) && typeof WebSocket === 'function';
const configDir = path.join(os.homedir(), '.prostim');
const configFile = process.env.PROSTIM_AGENT_CONFIG || path.join(configDir, 'agent.json');
const SKIP = new Set(['.git', '.prostim', 'node_modules', 'dist', 'build', '.next', '.nuxt', '.venv', 'venv', '__pycache__', 'target', '.idea', '.vscode', '.DS_Store', 'Library', 'Temp', 'obj', '.gradle', 'Pods', 'DerivedData']);

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error('Нужен Node.js 18 или новее: https://nodejs.org');
  process.exit(1);
}

/* CLI */

function parseArgs(argv) {
  const options = { dirs: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index];
    if (arg === '--server') options.server = next();
    else if (arg === '--code') options.code = next();
    else if (arg === '--dir' || arg === '--add') options.dirs.push(next());
    else if (arg === '--name') options.name = next();
    else if (arg === '--allow') options.allow = next();
    else if (arg === '--engine') options.engine = next();
    else if (arg === '--model-api') options.modelApi = next();
    else if (arg === '--model-key') options.modelKey = next();
    else if (arg === '--model') options.model = next();
    else if (arg === '--model-name') options.modelName = next();
    else if (arg === '--remove') options.remove = next();
    else if (arg === '--list') options.list = true;
    else if (arg === '--forget') options.forget = true;
    else if (arg === '--keep-awake') options.keepAwake = true;
    else if (arg === '--let-sleep') options.keepAwake = false;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version') options.version = true;
  }
  return options;
}

const help = `dotop агент ${VERSION}

Первое подключение (код берётся на сайте: ИИ-мир → Подключить):
  node prostim-agent.mjs --server https://сайт --code ABCD-EFGH --dir ./мой-проект

Дальше достаточно:
  node prostim-agent.mjs

Параметры:
  --dir <папка>      добавить папку проекта (можно несколько раз)
  --remove <папка>   убрать папку из списка
  --allow read|edit|full   предел для задач с сайта (по умолчанию edit)
                      read — только чтение и план, edit — правки файлов, full — правки и команды без вопросов
  --engine claude|codex|demo   движок по умолчанию (иначе первый найденный)
  --name <имя>       как компьютер называется на сайте

Свои модели (любой API, совместимый с OpenAI: vLLM, llama.cpp, OpenRouter, локальный сервер):
  --model-api <адрес>  адрес API, например http://127.0.0.1:8000/v1 (off — убрать)
  --model-key <ключ>   ключ, если сервер его просит; хранится только на этом компьютере
  --model <имя>        модель по умолчанию
  --model-name <имя>   как движок называется на сайте
  Ollama (порт 11434) и LM Studio (порт 1234) находятся сами, если запущены.

Новые проекты с сайта («ИИ-мир → Новый проект») и свои версии чужих проектов
появляются в папке ~/prostim-projects.
  --keep-awake       не давать устройству уснуть, пока агент работает (Android в Termux —
                      termux-wake-lock, macOS — caffeinate); запоминается
  --let-sleep        снова разрешить сон
  --list             показать сохранённые настройки
  --forget           отвязать компьютер и удалить настройки

На Android агент работает в Termux: pkg install nodejs git, затем та же команда с сайта.`;

// «Не давать уснуть»: a phone in Termux takes a wake lock (Android would otherwise stop the agent when the
// screen goes dark), a Mac holds caffeinate for as long as this process lives. Released when the agent stops.
function wakeCommand(platform, pid) {
  if (platform === 'android') return { start: ['termux-wake-lock', []], stop: ['termux-wake-unlock', []] };
  if (platform === 'darwin') return { start: ['caffeinate', ['-i', '-w', String(pid)]], stop: null };
  return null;
}
function keepAwake() {
  if (!config.keepAwake) return;
  const command = wakeCommand(process.platform, process.pid);
  if (!command) { console.log('Не давать уснуть: на этой системе не умею — проверь настройки питания'); return; }
  const child = spawn(command.start[0], command.start[1], { stdio: 'ignore' });
  child.on('error', () => console.log(process.platform === 'android' ? 'Не давать уснуть: нет termux-wake-lock — обнови Termux (pkg upgrade)' : 'Не давать уснуть: не получилось'));
  child.unref?.();
  if (command.stop) {
    const release = () => { try { spawn(command.stop[0], command.stop[1], { stdio: 'ignore' }).unref?.(); } catch {} };
    process.once('exit', release);
  }
  console.log(process.platform === 'android' ? '✓ Телефон не уснёт, пока агент работает' : '✓ Компьютер не уснёт, пока агент работает');
}

async function loadConfig() {
  try { return JSON.parse(await fs.readFile(configFile, 'utf8')); } catch { return null; }
}

async function saveConfig(config) {
  await fs.mkdir(path.dirname(configFile), { recursive: true, mode: 0o700 });
  await fs.writeFile(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });
}

function keyFor(dir) {
  return createHash('sha256').update(dir).digest('hex').slice(0, 16);
}

/* Helpers */

function run(command, args, { cwd, timeout = 15000, maxBuffer = 4 * 1024 * 1024, env } = {}) {
  return new Promise(resolve => {
    execFile(command, args, { cwd, timeout, maxBuffer, windowsHide: true, ...(env ? { env: { ...process.env, ...env } } : {}) }, (error, stdout, stderr) => {
      resolve({ ok: !error, code: error?.code ?? 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function clip(text, max) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max)}\n… (обрезано, ${value.length - max} символов)` : value;
}

function isInside(base, target) {
  const relative = path.relative(base, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function resolveInside(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0')) throw new Error('Неверный путь');
  const realRoot = await fs.realpath(root);
  const target = path.resolve(realRoot, relative);
  if (!isInside(realRoot, target)) throw new Error('Путь вне папки проекта');
  let real;
  try { real = await fs.realpath(target); } catch { real = path.join(await fs.realpath(path.dirname(target)), path.basename(target)); }
  if (!isInside(realRoot, real)) throw new Error('Ссылка ведёт вне папки проекта');
  if (path.relative(realRoot, real).split(path.sep)[0] === '.git') throw new Error('Папка .git закрыта');
  return real;
}

function hashText(text) {
  return createHash('sha1').update(text).digest('hex');
}

function relativeTo(root, file) {
  if (!file || typeof file !== 'string') return '';
  const absolute = path.isAbsolute(file) ? file : path.resolve(root, file);
  if (isInside(root, absolute)) return path.relative(root, absolute) || '.';
  try {
    const real = existsSync(root) ? path.resolve(root) : root;
    if (isInside(real, absolute)) return path.relative(real, absolute);
  } catch {}
  return path.basename(absolute);
}

// Small line diff: shared head and tail become context, the middle is removed/added.
function lineDiff(before, after, limit = 80) {
  const left = String(before ?? '').split('\n');
  const right = String(after ?? '').split('\n');
  let start = 0;
  while (start < left.length && start < right.length && left[start] === right[start]) start += 1;
  let endLeft = left.length - 1;
  let endRight = right.length - 1;
  while (endLeft >= start && endRight >= start && left[endLeft] === right[endRight]) { endLeft -= 1; endRight -= 1; }
  const lines = [];
  for (const line of left.slice(Math.max(0, start - 2), start)) lines.push({ type: ' ', text: line });
  for (const line of left.slice(start, endLeft + 1)) lines.push({ type: '-', text: line });
  for (const line of right.slice(start, endRight + 1)) lines.push({ type: '+', text: line });
  for (const line of left.slice(endLeft + 1, endLeft + 3)) lines.push({ type: ' ', text: line });
  return lines.slice(0, limit).map(line => ({ type: line.type, text: clip(line.text, 300) }));
}

function parseUnifiedDiff(text, limit = 120) {
  const lines = [];
  for (const line of String(text || '').split('\n')) {
    if (/^(diff --git|index |--- |\+\+\+ )/.test(line)) continue;
    if (line.startsWith('@@')) lines.push({ type: '@', text: line });
    else if (line.startsWith('+')) lines.push({ type: '+', text: line.slice(1) });
    else if (line.startsWith('-')) lines.push({ type: '-', text: line.slice(1) });
    else if (line.startsWith(' ')) lines.push({ type: ' ', text: line.slice(1) });
    if (lines.length >= limit) break;
  }
  return lines.map(line => ({ type: line.type, text: clip(line.text, 300) }));
}

/* Engines */

function which(name) {
  const dirs = String(process.env.PATH || '').split(path.delimiter);
  const extra = [path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin'];
  for (const dir of [...dirs, ...extra]) {
    for (const candidate of process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`] : [name]) {
      const file = path.join(dir, candidate);
      if (dir && existsSync(file)) return file;
    }
  }
  return '';
}

function bundledClaude() {
  if (process.platform !== 'darwin') return '';
  const base = path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code');
  try {
    const versions = readdirSync(base).sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
    for (const version of versions) {
      for (const build of readdirSync(path.join(base, version))) {
        const file = path.join(base, version, build, 'claude.app', 'Contents', 'MacOS', 'claude');
        if (existsSync(file)) return file;
      }
    }
  } catch {}
  return '';
}

// Models a task can ask Claude Code for: its aliases always mean the newest model of each kind, so the list
// does not age. What the account may use is up to Anthropic; a model it does not have fails the task with
// Claude Code's own message.
const CLAUDE_MODELS = [
  { id: 'fable', name: 'Fable', note: 'самая сильная' },
  { id: 'opus', name: 'Opus', note: 'сильная, для сложных задач' },
  { id: 'sonnet', name: 'Sonnet', note: 'быстрее, для обычных задач' },
  { id: 'haiku', name: 'Haiku', note: 'быстрая, для простых задач' }
];

const readJson = async file => { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; } };

// What Claude Code runs when the site asks for nothing: its own settings.json, and whether it takes --effort
// (asked once per version: old builds stop at an unknown option).
const claudeFlags = new Map();
async function claudeSetup(bin, version) {
  const settings = await readJson(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json'));
  if (!claudeFlags.has(`${bin}@${version}`)) {
    const usage = await run(bin, ['--help'], { timeout: 15000 });
    const text = usage.stdout + usage.stderr;
    // «live»: messages in while it works (--input-format stream-json) and questions to the host about tools
    // (--permission-prompt-tool stdio, what the Agent SDK itself uses): approvals and questions go to the site.
    claudeFlags.set(`${bin}@${version}`, { effort: /--effort\b/.test(text), partial: /--include-partial-messages\b/.test(text), live: /--input-format\b/.test(text) && /--replay-user-messages\b/.test(text) && /--permission-prompt-tool\b/.test(text), mcp: /--mcp-config\b/.test(text) && /--allowedTools\b/.test(text) });
  }
  const model = typeof settings?.model === 'string' && MODEL_ID.test(settings.model) ? settings.model : '';
  const effort = EFFORTS.includes(settings?.effortLevel) ? settings.effortLevel : '';
  return { models: CLAUDE_MODELS, model, effort, efforts: claudeFlags.get(`${bin}@${version}`)?.effort ? EFFORTS : [] };
}

// Codex keeps the models of the account in models_cache.json (with the levels each one has) and its own
// choice in config.toml. A model set there that is not in the list (another provider) comes first.
async function codexSetup() {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const cache = await readJson(path.join(home, 'models_cache.json'));
  const toml = (await fs.readFile(path.join(home, 'config.toml'), 'utf8').catch(() => '')).split(/^\s*\[/m)[0];
  const setting = key => (new RegExp(`^\\s*${key}\\s*=\\s*"([^"\\n]*)"`, 'm').exec(toml) || [])[1] || '';
  const models = (Array.isArray(cache?.models) ? cache.models : [])
    .filter(item => item && item.visibility !== 'hide' && MODEL_ID.test(String(item.slug || '')))
    .sort((left, right) => (left.priority ?? 99) - (right.priority ?? 99))
    .slice(0, 12)
    .map((item, index) => ({ id: item.slug, name: clip(item.display_name || item.slug, 40), efforts: (item.supported_reasoning_levels || []).map(level => level?.effort).filter(level => CODEX_EFFORTS.includes(level)), ...(index === 0 ? { default: true } : {}) }));
  const model = MODEL_ID.test(setting('model')) ? setting('model') : '';
  if (model && !models.some(item => item.id === model)) models.unshift({ id: model, name: model, note: 'из config.toml', efforts: [] });
  const effort = CODEX_EFFORTS.includes(setting('model_reasoning_effort')) ? setting('model_reasoning_effort') : '';
  return { models, model, effort, efforts: ['low', 'medium', 'high'] };
}

async function detectEngines() {
  const engines = [];
  const claude = [process.env.PROSTIM_CLAUDE, which('claude'), bundledClaude()].find(file => file && existsSync(file));
  if (claude) {
    const version = await run(claude, ['--version'], { timeout: 15000 });
    const auth = await run(claude, ['auth', 'status'], { timeout: 15000 });
    let loggedIn = null;
    try { loggedIn = JSON.parse(auth.stdout).loggedIn; } catch {}
    const number = version.stdout.trim().split(' ')[0];
    // On a cloud computer the sign-in starts from the site and is the person's own account.
    const note = loggedIn !== false ? '' : IS_BOX ? 'Войди своим аккаунтом Claude: «Облачный ПК» → «Свои аккаунты»' : 'Не выполнен вход: запусти «claude auth login» на этом компьютере';
    engines.push({ id: 'claude', label: IS_BOX && loggedIn ? 'Claude Code · твой аккаунт' : 'Claude Code', bin: claude, version: number, ok: version.ok && loggedIn !== false, note, ...(version.ok ? await claudeSetup(claude, number) : {}), ...(IS_BOX ? { login: true, account: loggedIn === true } : {}) });
    engines.push({ id: 'cloud', label: 'Облако dotop · Claude', bin: claude, version: number, ok: version.ok, note: '' });
  } else {
    engines.push({ id: 'cloud', label: 'Облако dotop · Claude', bin: '', version: '', ok: false, note: 'Установи Claude Code — входить в аккаунт Anthropic не нужно' });
  }
  const codex = [process.env.PROSTIM_CODEX, which('codex')].find(file => file && existsSync(file));
  if (codex) {
    const version = await run(codex, ['--version'], { timeout: 15000 });
    const status = await run(codex, ['login', 'status'], { timeout: 15000 });
    const loggedIn = /logged in/i.test(status.stdout + status.stderr) && !/not logged in/i.test(status.stdout + status.stderr);
    const note = loggedIn ? '' : IS_BOX ? 'Войди своим аккаунтом ChatGPT: «Облачный ПК» → «Свои аккаунты»' : 'Не выполнен вход: запусти «codex login» на этом компьютере';
    engines.push({ id: 'codex', label: IS_BOX && loggedIn ? 'Codex · твой аккаунт' : 'Codex', bin: codex, version: version.stdout.trim().split(' ').pop(), ok: version.ok && loggedIn, note, ...(version.ok ? await codexSetup() : {}), ...(IS_BOX ? { login: true, account: loggedIn } : {}) });
    engines.push({ id: 'cloud-gpt', label: 'Облако dotop · GPT', bin: codex, version: version.stdout.trim().split(' ').pop(), ok: version.ok, note: '' });
  } else {
    engines.push({ id: 'cloud-gpt', label: 'Облако dotop · GPT', bin: '', version: '', ok: false, note: 'Установи Codex — входить в аккаунт OpenAI не нужно' });
  }
  engines.push(...await apiEngines());
  engines.push({ id: 'demo', label: 'Демо-движок', bin: '', version: VERSION, ok: true, note: 'Показывает шаги без модели, файлы не меняет' });
  return engines;
}

/* The MCP server «dotop» */

// Claude Code and Codex start this file with --mcp as their MCP server «dotop» (mcpArgs): it speaks MCP on its
// input and output and passes each call to the agent that runs the task, over this computer's loopback, by the
// task's key. It needs no settings of its own and never talks to the site itself.
async function serveMcp() {
  const base = process.env.DOTOP_MCP || '';
  const key = process.env.DOTOP_MCP_KEY || '';
  const write = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const host = async (step, body) => {
    const response = await fetch(`${base}/${step}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dotop-Key': key }, body: JSON.stringify(body || {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  };
  const answer = async ({ method, params }) => {
    if (method === 'initialize') return { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'dotop', version: VERSION } };
    if (method === 'ping') return {};
    if (method === 'tools/list') return { tools: (await host('tools').catch(() => ({}))).tools || [] };
    if (method === 'tools/call') {
      try {
        const data = await host('call', { name: String(params?.name || ''), arguments: params?.arguments && typeof params.arguments === 'object' ? params.arguments : {} });
        return { content: [{ type: 'text', text: String(data.text ?? '') }], ...(data.isError ? { isError: true } : {}) };
      } catch (error) { return { content: [{ type: 'text', text: error.message }], isError: true }; }
    }
    throw Object.assign(new Error(`Нет метода ${method}`), { code: -32601 });
  };
  const pending = new Set();
  let buffer = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { write({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
      // Notifications (no id) need no answer.
      if (message?.id === undefined || message.id === null || typeof message.method !== 'string') continue;
      const job = answer(message).then(result => write({ id: message.id, result }), error => write({ id: message.id, error: { code: error.code || -32603, message: error.message } }));
      pending.add(job);
      job.finally(() => pending.delete(job));
    }
  }
  await Promise.allSettled([...pending]);
  process.exit(0);
}
if (process.argv[2] === '--mcp') await serveMcp();

/* Agent state */

const options = parseArgs(process.argv.slice(2));
if (options.help) { console.log(help); process.exit(0); }
if (options.version) { console.log(VERSION); process.exit(0); }

let config = (await loadConfig()) || { workspaces: [] };

if (options.forget) {
  await fs.rm(configFile, { force: true });
  console.log('Настройки удалены. Устройство можно также отвязать на сайте.');
  process.exit(0);
}

for (const dir of options.dirs) {
  const absolute = path.resolve(dir.replace(/^~(?=$|\/)/, os.homedir()));
  const stats = await fs.stat(absolute).catch(() => null);
  if (!stats?.isDirectory()) { console.error(`Папка не найдена: ${absolute}`); process.exit(1); }
  const real = await fs.realpath(absolute);
  if (real === os.homedir() || real === path.parse(real).root) { console.error('Выбери папку конкретного проекта, а не домашнюю или корневую.'); process.exit(1); }
  if (!config.workspaces.some(item => item.dir === real)) config.workspaces.push({ key: keyFor(real), dir: real, name: path.basename(real) });
}
if (options.remove) {
  const target = path.resolve(options.remove);
  config.workspaces = config.workspaces.filter(item => item.dir !== target && item.name !== options.remove);
}
if (options.allow) {
  if (!MODES.includes(options.allow)) { console.error('--allow: read, edit или full'); process.exit(1); }
  config.allow = options.allow;
}
if (options.engine) config.engine = options.engine;
// A model of one's own: the address, key and model stay in this computer's settings, the site never gets the key.
if (options.modelApi === 'off') delete config.api;
else if (options.modelApi) {
  let base;
  try { base = new URL(options.modelApi); } catch { console.error('--model-api: нужен адрес вида http://127.0.0.1:8000/v1'); process.exit(1); }
  if (!/^https?:$/.test(base.protocol)) { console.error('--model-api: адрес http:// или https://'); process.exit(1); }
  config.api = { base: base.href.replace(/\/+$/, ''), ...(options.modelKey ? { key: options.modelKey } : {}), ...(options.model ? { model: options.model } : {}), ...(options.modelName ? { name: options.modelName } : {}) };
} else if (config.api && (options.modelKey || options.model || options.modelName)) {
  if (options.modelKey) config.api.key = options.modelKey;
  if (options.model) config.api.model = options.model;
  if (options.modelName) config.api.name = options.modelName;
}
if (options.name) config.name = options.name;
if (typeof options.keepAwake === 'boolean') config.keepAwake = options.keepAwake;
config.allow ||= 'edit';
config.name ||= os.hostname().replace(/\.local$/, '');

if (options.list) {
  console.log(JSON.stringify({ ...config, token: config.token ? '••••' : undefined, ...(config.api ? { api: { ...config.api, key: config.api.key ? '••••' : undefined } } : {}) }, null, 2));
  process.exit(0);
}

if (options.code) {
  const server = String(options.server || config.server || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(server)) { console.error('Укажи адрес сайта: --server https://...'); process.exit(1); }
  const engines = await detectEngines();
  const response = await fetch(`${server}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: options.code, name: config.name, platform: `${os.platform()} ${os.arch()}`, allow: config.allow, engines: engines.map(({ bin, base, key, ...engine }) => engine) }) }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
  const result = await response.json().catch(() => ({}));
  if (!response.ok) { console.error(`Не удалось привязать: ${result.error || response.status}`); process.exit(1); }
  Object.assign(config, { server, token: result.token, deviceId: result.deviceId, owner: result.owner });
  console.log(`✓ Компьютер привязан к аккаунту @${result.owner}`);
}

if (!config.token || !config.server) {
  console.log(help);
  process.exit(1);
}
if (!config.workspaces.length) {
  console.error('Добавь папку проекта: node prostim-agent.mjs --dir ./мой-проект');
  process.exit(1);
}
await saveConfig(config);
keepAwake();

let engines = await detectEngines();
let enginesAt = Date.now();
// A sign-in done after the agent started («claude auth login», «codex login») reaches the site by itself: the
// engines are asked again every 30 seconds while one is not ready, every 5 minutes otherwise.
async function refreshEngines() {
  if (Date.now() - enginesAt < (engines.some(engine => !engine.ok && engine.id !== 'demo') ? 30000 : 300000)) return;
  enginesAt = Date.now();
  const before = JSON.stringify(engines.map(({ id, ok }) => [id, ok]));
  engines = await detectEngines();
  const changed = engines.filter(engine => !JSON.parse(before).some(([id, ok]) => id === engine.id && ok === engine.ok));
  for (const engine of changed) console.log(`  ${engine.label}: ${engine.ok ? 'готов' : engine.note || 'не готов'}`);
}
const tasks = new Map();
const queues = new Map();
const authHeaders = { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json', 'User-Agent': `prostim-agent/${VERSION}` };

function workspaceByKey(key) {
  const workspace = config.workspaces.find(item => item.key === key);
  if (!workspace) throw new Error('Папка проекта не подключена на этом компьютере');
  return workspace;
}

async function api(pathname, body) {
  const response = await fetch(`${config.server}${pathname}`, { method: 'POST', headers: authHeaders, body: JSON.stringify(body) });
  if (response.status === 401) {
    console.error('Сайт не узнал этот компьютер. Привяжи заново: --code НОВЫЙ-КОД');
    process.exit(1);
  }
  return response.json().catch(() => ({}));
}

const gitCache = new Map();
async function gitInfo(dir) {
  const cached = gitCache.get(dir);
  if (cached && Date.now() - cached.at < 20000) return cached.value;
  const status = await run('git', ['status', '--porcelain=v1', '-b'], { cwd: dir, timeout: 8000 });
  let value = { isGit: false, branch: '', dirty: 0, remote: '' };
  if (status.ok) {
    const lines = status.stdout.split('\n').filter(Boolean);
    const head = lines[0]?.startsWith('##') ? lines.shift().slice(3) : '';
    const origin = await run('git', ['remote', 'get-url', 'origin'], { cwd: dir, timeout: 5000 });
    value = { isGit: true, branch: head.split('...')[0].replace(/^No commits yet on /, ''), dirty: lines.length, remote: origin.ok ? publicRepo(origin.stdout.trim()) : '' };
  }
  gitCache.set(dir, { at: Date.now(), value });
  return value;
}

// The repository as a public web address: only known code hosts, never a login or a token from the URL.
// git@github.com:me/game.git, ssh://git@gitlab.com/me/game, https://me:token@github.com/me/game.git → https://host/me/game
function publicRepo(url) {
  const text = String(url || '').trim();
  const match = /^(?:git@([\w.-]+):|ssh:\/\/(?:[^@/]+@)?([\w.-]+)(?::\d+)?\/|https?:\/\/(?:[^@/]+@)?([\w.-]+)\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(text);
  if (!match) return '';
  const host = (match[1] || match[2] || match[3]).toLowerCase();
  if (!['github.com', 'gitlab.com', 'codeberg.org', 'bitbucket.org'].includes(host)) return '';
  return `https://${host}/${match[4]}/${match[5]}`;
}

async function hello(first = false) {
  const workspaces = [];
  for (const item of config.workspaces) {
    if (!existsSync(item.dir)) continue;
    workspaces.push({ key: item.key, name: item.name, ...(await gitInfo(item.dir)) });
  }
  const answer = await api('/api/agent/hello', { first, name: config.name, allow: config.allow, version: VERSION, engines: orderedEngines().map(({ bin, base, key, ...engine }) => engine), workspaces, running: [...tasks.keys()], screen: hasScreen() });
  cloudAccess = answer?.cloud?.token ? answer.cloud : null;
  // Projects removed on the site while this computer was off: it forgets them too (the files stay).
  if (Array.isArray(answer?.forget) && answer.forget.length) {
    const before = config.workspaces.length;
    config.workspaces = config.workspaces.filter(item => !answer.forget.includes(item.key));
    if (config.workspaces.length !== before) await saveConfig(config);
  }
  if (answer?.agent) selfUpdate(answer.agent).catch(error => console.log(`Обновить агент не получилось: ${error.message}`));
  if (cloudAccess && !cloudAccess.base) cloudAccess = { ...cloudAccess, claude: false };
  return answer;
}

/* Updating itself: when the site hands out a newer agent and no task runs here, the new file is downloaded,
   checked (it parses and says the version the site named), put in place of this one and started in this very
   process (process.execve keeps the terminal, the pid and «не давать уснуть»; older Node runs it as a child).
   PROSTIM_NO_UPDATE=1 turns this off. A cloud computer takes the newest agent at every start anyway. */
const newer = (left, right) => { const a = String(left).split('.').map(Number); const b = String(right).split('.').map(Number); for (let index = 0; index < 3; index += 1) if ((a[index] || 0) !== (b[index] || 0)) return (a[index] || 0) > (b[index] || 0); return false; };
let updating = false;
async function selfUpdate(latest) {
  if (updating || process.env.PROSTIM_NO_UPDATE || IS_BOX || !/^\d+\.\d+\.\d+$/.test(latest) || !newer(latest, VERSION) || tasks.size) return;
  const file = process.argv[1] ? path.resolve(process.argv[1]) : '';
  if (!file || !file.endsWith('.mjs')) return;
  updating = true;
  try {
    const response = await fetch(`${config.server}/agent.mjs`);
    if (!response.ok) throw new Error(`сайт ответил ${response.status}`);
    const code = await response.text();
    if ((/const VERSION = '([\d.]+)'/.exec(code) || [])[1] !== latest) throw new Error('скачалась не та версия');
    const fresh = file.replace(/\.mjs$/, `.new-${process.pid}.mjs`);
    await fs.writeFile(fresh, code, { mode: 0o755 });
    const check = await run(process.execPath, ['--check', fresh], { timeout: 20000 });
    if (!check.ok) { await fs.rm(fresh, { force: true }); throw new Error('новая версия не прошла проверку'); }
    await fs.rename(fresh, file);
    console.log(`↻ Агент обновлён: ${VERSION} → ${latest}, перезапускаюсь`);
    if (typeof process.execve === 'function') process.execve(process.execPath, [process.execPath, ...process.argv.slice(1)], process.env);
    const child = spawn(process.execPath, process.argv.slice(1), { stdio: 'inherit' });
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
    child.on('exit', code => process.exit(code ?? 0));
  } catch (error) {
    updating = false;
    throw error;
  }
}

// The cloud mode: Claude Code talks to dotop, which calls the model with its own key. The computer's
// token is good only for that; the user's own Anthropic key or login are kept out of the way.
let cloudAccess = null;

// The cloud token carries the task after «~»: the site then applies the task's model and level of
// reasoning to every model call and counts what the task cost.
const cloudToken = taskId => (taskId ? `${cloudAccess.token}~${taskId}` : cloudAccess.token);

function cloudEnv(command = {}) {
  if (!cloudAccess?.base) return null;
  return {
    ANTHROPIC_BASE_URL: new URL(cloudAccess.base, config.server).href.replace(/\/$/, ''),
    ANTHROPIC_AUTH_TOKEN: cloudToken(command.taskId),
    ANTHROPIC_API_KEY: '',
    CLAUDE_CODE_OAUTH_TOKEN: '',
    ANTHROPIC_MODEL: command.model || cloudAccess.model || '',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  };
}

function orderedEngines() {
  const preferred = config.engine;
  return [...engines].sort((left, right) => (right.id === preferred) - (left.id === preferred) || (right.ok - left.ok));
}

/* Commands from the site */

async function walk(root) {
  const entries = [];
  let truncated = false;
  async function visit(dir, depth) {
    if (depth > 10 || entries.length >= 4000) { truncated = true; return; }
    let items;
    try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    items.sort((left, right) => (right.isDirectory() - left.isDirectory()) || left.name.localeCompare(right.name));
    for (const item of items) {
      if (entries.length >= 4000) { truncated = true; return; }
      if (SKIP.has(item.name) || item.isSymbolicLink()) continue;
      const full = path.join(dir, item.name);
      const relative = path.relative(root, full).split(path.sep).join('/');
      if (item.isDirectory()) {
        entries.push({ path: relative, dir: true });
        await visit(full, depth + 1);
      } else if (item.isFile()) {
        const stats = await fs.stat(full).catch(() => null);
        entries.push({ path: relative, size: stats?.size || 0 });
      }
    }
  }
  await visit(root, 0);
  return { entries, truncated };
}

// How much the project weighs on the disk: every file, also those the list leaves out (node_modules, .git,
// Unity's Library…), which also get a line of their own. Counted for a few seconds at most and kept for 20 seconds.
const sizeCache = new Map();
async function folderSize(root) {
  const cached = sizeCache.get(root);
  if (cached && Date.now() - cached.at < 20000) return cached.size;
  const started = Date.now();
  const size = { bytes: 0, files: 0, partial: false, heavy: [] };
  const heavy = new Map();
  async function visit(dir, group) {
    let items;
    try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    const files = items.filter(item => item.isFile());
    for (let at = 0; at < files.length; at += 64) {
      if (Date.now() - started > 4000) { size.partial = true; return; }
      const stats = await Promise.all(files.slice(at, at + 64).map(item => fs.stat(path.join(dir, item.name)).catch(() => null)));
      for (const stat of stats) {
        const bytes = stat?.size || 0;
        size.bytes += bytes;
        size.files += 1;
        if (group) heavy.set(group, (heavy.get(group) || 0) + bytes);
      }
    }
    for (const item of items) {
      if (size.partial) return;
      if (!item.isDirectory() || item.isSymbolicLink()) continue;
      await visit(path.join(dir, item.name), group || (SKIP.has(item.name) ? item.name : ''));
    }
  }
  await visit(root, '');
  size.heavy = [...heavy].sort((left, right) => right[1] - left[1]).slice(0, 3);
  sizeCache.set(root, { at: Date.now(), size });
  return size;
}

async function readProjectFile(workspace, relative) {
  const file = await resolveInside(workspace.dir, relative);
  const stats = await fs.stat(file);
  if (!stats.isFile()) throw new Error('Это не файл');
  if (stats.size > 600 * 1024) return { path: relative, size: stats.size, tooLarge: true };
  const buffer = await fs.readFile(file);
  if (buffer.subarray(0, 8000).includes(0)) return { path: relative, size: stats.size, binary: true };
  const content = buffer.toString('utf8');
  return { path: relative, size: stats.size, content, hash: hashText(content) };
}

async function writeProjectFile(workspace, relative, content, baseHash) {
  if (MODES.indexOf(config.allow) < 1) throw new Error('Агент запущен только для чтения (--allow read)');
  const file = await resolveInside(workspace.dir, relative);
  const current = await fs.readFile(file, 'utf8').catch(() => null);
  if (current !== null && baseHash && hashText(current) !== baseHash) throw new Error('Файл изменился на компьютере. Открой его заново.');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.prostim-${process.pid}.tmp`;
  await fs.writeFile(temporary, content);
  await fs.rename(temporary, file);
  gitCache.delete(workspace.dir);
  console.log(`✎ Сохранён файл ${relative} (${workspace.name})`);
  return { path: relative, hash: hashText(content) };
}

async function gitReport(workspace) {
  const dir = workspace.dir;
  const info = await gitInfo(dir);
  if (!info.isGit) return { isGit: false };
  const [status, diff, staged, log] = await Promise.all([
    run('git', ['status', '--porcelain=v1'], { cwd: dir }),
    run('git', ['diff', '--no-color', '--no-ext-diff'], { cwd: dir, timeout: 20000 }),
    run('git', ['diff', '--no-color', '--no-ext-diff', '--cached'], { cwd: dir, timeout: 20000 }),
    run('git', ['log', '-8', '--pretty=format:%h%x09%s%x09%cr%x09%ct'], { cwd: dir })
  ]);
  return {
    isGit: true,
    branch: info.branch,
    remote: info.remote || '',
    files: status.stdout.split('\n').filter(Boolean).slice(0, 300).map(line => ({ status: line.slice(0, 2).trim() || '?', path: line.slice(3) })),
    diff: clip(staged.stdout + diff.stdout, 160000),
    // `at` — commit time in seconds: the site picks the commits a task made for an update of the post.
    log: log.stdout.split('\n').filter(Boolean).map(line => { const [hash, subject, when, at] = line.split('\t'); return { hash, subject, when, at: Number(at) || 0 }; })
  };
}

// Commit, push and pull from the site, and the first push to a new GitHub repository. The site's token for
// GitHub comes in the command and goes to git as a header of this one call: it is never written to disk or to
// the remote's address. git never asks in a terminal (GIT_TERMINAL_PROMPT=0): a refusal comes back as text.
async function gitSync(workspace, command) {
  if (config.allow === 'read') throw new Error('На этом компьютере разрешено только чтение: запусти агент с --allow edit');
  const dir = workspace.dir;
  const action = String(command.action || '');
  if (!['commit', 'push', 'pull', 'publish'].includes(action)) throw new Error('Неизвестное действие git');
  const auth = command.token ? ['-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${command.token}`).toString('base64')}`] : [];
  const git = (args, timeout = 60000) => run('git', args, { cwd: dir, timeout, env: { GIT_TERMINAL_PROMPT: '0' } });
  const said = result => clip((result.stderr || result.stdout || '').replace(/x-access-token:[^@\s]+/g, 'x-access-token:***').trim(), 600);
  // GitHub refused the token or there is none here: what to do, not git's own words.
  const refusedAccess = result => (/could not read Username|Authentication failed|Invalid username or (password|token)|Permission to \S+ denied|returned error: 40[13]/i.test(result.stderr || '')
    ? (command.token ? 'GitHub не принял доступ: подключи GitHub на dotop заново или проверь права на этот репозиторий' : 'GitHub просит войти: подключи свой GitHub на dotop (страница «Подключить» → GitHub)')
    : '');
  gitCache.delete(dir);
  if (!(await gitInfo(dir)).isGit) {
    const made = await git(['init', '-b', 'main']);
    if (!made.ok && !(await git(['init'])).ok) throw new Error(`git init не получился: ${said(made)}`);
  }
  // Who commits: the person's own setting if there is one, else the name the site gives (GitHub's private address).
  const identity = command.identity || {};
  for (const [key, value] of [['user.name', identity.name], ['user.email', identity.email]]) {
    if (value && !(await git(['config', key])).stdout.trim()) await git(['config', key, String(value).slice(0, 120)]);
  }
  // Never commit dotop's own folder or installed packages, even in a project without a .gitignore.
  if (existsSync(path.join(dir, '.prostim'))) await fs.writeFile(path.join(dir, '.prostim', '.gitignore'), '*\n').catch(() => {});
  if (!existsSync(path.join(dir, '.gitignore')) && existsSync(path.join(dir, 'node_modules'))) await fs.writeFile(path.join(dir, '.gitignore'), 'node_modules/\n').catch(() => {});
  let committed = false;
  if (action !== 'pull' && (await git(['status', '--porcelain'])).stdout.trim()) {
    await git(['add', '-A']);
    const commit = await git(['commit', '-m', String(command.message || 'Изменения из dotop').slice(0, 200)]);
    if (!commit.ok) throw new Error(`Коммит не получился: ${said(commit)}`);
    committed = true;
  }
  const hasCommits = (await git(['rev-parse', '--verify', 'HEAD'])).ok;
  let branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim() || 'main';
  const done = async (extra = {}) => {
    gitCache.delete(dir);
    const info = await gitInfo(dir);
    hello().catch(() => {});
    return { ok: true, committed, branch: info.branch || branch, remote: info.remote, dirty: info.dirty, ...extra };
  };
  if (action === 'commit') return done();
  if (action === 'publish') {
    const url = String(command.url || '');
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(url)) throw new Error('Неверный адрес репозитория');
    if (!hasCommits) throw new Error('В проекте ещё нет файлов — нечего отправлять');
    // A fresh repository gets «main», the branch GitHub and Pages expect.
    if (branch === 'master') { await git(['branch', '-M', 'main']); branch = 'main'; }
    // An origin the person set is never replaced: the new repository is only for a folder without one.
    const had = (await git(['remote', 'get-url', 'origin'])).stdout.trim();
    if (had && had.replace(/\.git$/, '') !== url.replace(/\.git$/, '')) throw new Error('У папки уже есть свой удалённый репозиторий (origin) — новый не подключаю');
    if (!had) await git(['remote', 'add', 'origin', url]);
  }
  if (!(await git(['remote', 'get-url', 'origin'])).ok) throw new Error('У проекта нет удалённого репозитория (origin)');
  if (action === 'pull') {
    const pull = await git([...auth, 'pull', '--ff-only', 'origin', branch], 120000);
    if (!pull.ok) return done({ ok: false, error: refusedAccess(pull) || `Не получилось забрать изменения: ${said(pull)}` });
    return done({ pulled: true, output: said(pull) });
  }
  if (!hasCommits) throw new Error('В проекте ещё нет коммитов — нечего отправлять');
  const push = await git([...auth, 'push', '-u', 'origin', `HEAD:refs/heads/${branch}`], 150000);
  if (!push.ok) return done({ ok: false, error: /rejected|non-fast-forward|fetch first/i.test(push.stderr) ? 'На GitHub есть изменения, которых здесь нет: сначала «Забрать», потом отправь снова' : refusedAccess(push) || `Не получилось отправить: ${said(push)}` });
  return done({ pushed: true });
}

// «Своя версия» on the site: the original's public repository is cloned into a new folder next to the
// other projects (~/prostim-projects/…), which becomes a project of this computer. Nothing is run.
const CLONE_HOSTS = /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\/[\w.-]+\/[\w.-]+$/;

async function cloneProject(command) {
  if (config.allow === 'read') throw new Error('На этом компьютере разрешено только чтение: запусти агент с --allow edit');
  const repo = String(command.repo || '');
  if (!CLONE_HOSTS.test(repo)) throw new Error('Скачать можно только открытый репозиторий GitHub, GitLab или Codeberg');
  const base = newProjectsBase();
  await fs.mkdir(base, { recursive: true });
  const slug = String(command.name || '').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 48) || 'project';
  let dir = path.join(base, slug);
  for (let index = 2; existsSync(dir); index += 1) dir = path.join(base, `${slug}-${index}`);
  console.log(`⇣ Скачиваю ${repo} → ${dir}`);
  const result = await run('git', ['clone', '--depth', '50', '--', `${repo}.git`, dir], { timeout: 180000 });
  if (!result.ok) throw new Error(`Не получилось скачать код: ${clip(result.stderr || result.stdout, 400)}`);
  const real = await fs.realpath(dir);
  const entry = { key: keyFor(real), dir: real, name: path.basename(real) };
  config.workspaces.push(entry);
  await saveConfig(config);
  await hello();
  return { key: entry.key, name: entry.name };
}

// «Новый проект» on the site: an empty folder next to the other projects (~/prostim-projects/…) with a
// README of the idea and a fresh Git repository. The first task, sent right after, builds the project.
async function createProject(command) {
  if (config.allow === 'read') throw new Error('На этом компьютере разрешено только чтение: запусти агент с --allow edit');
  const base = newProjectsBase();
  await fs.mkdir(base, { recursive: true });
  const slug = String(command.name || '').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 48) || 'project';
  let dir = path.join(base, slug);
  for (let index = 2; existsSync(dir); index += 1) dir = path.join(base, `${slug}-${index}`);
  await fs.mkdir(dir);
  const title = String(command.title || slug).replace(/\s+/g, ' ').trim().slice(0, 80) || slug;
  const idea = clip(String(command.idea || '').trim(), 1200);
  await fs.writeFile(path.join(dir, 'README.md'), `# ${title}\n\n${idea ? `${idea}\n\n` : ''}Проект создан в dotop: ИИ-мир → Новый проект.\n`);
  const init = await run('git', ['init', '-b', 'main'], { cwd: dir });
  if (!init.ok) await run('git', ['init'], { cwd: dir });
  const real = await fs.realpath(dir);
  const entry = { key: keyFor(real), dir: real, name: path.basename(real) };
  config.workspaces.push(entry);
  await saveConfig(config);
  console.log(`+ Новый проект «${title}» → ${real}`);
  await hello();
  return { key: entry.key, name: entry.name };
}

/* A project removed on the site: the folder leaves this computer's list. Its files are deleted only on a cloud
   PC and only inside its ~/projects — on a person's own computer the site never deletes files. */
async function forgetWorkspace(command) {
  const workspace = config.workspaces.find(item => item.key === command.workspaceKey);
  if (!workspace) return { ok: true, missing: true };
  let deleted = false;
  if (command.deleteFiles) {
    if (!IS_BOX) throw new Error('Удалять файлы с сайта можно только на облачном ПК');
    // ~/projects, and ~/prostim-projects where «Новый проект» put folders before 0.16.1.
    const bases = (await Promise.all(['projects', 'prostim-projects'].map(name => fs.realpath(path.join(os.homedir(), name)).catch(() => '')))).filter(Boolean);
    const real = await fs.realpath(workspace.dir).catch(() => '');
    if (!real || !bases.some(base => real.startsWith(base + path.sep))) throw new Error('Эта папка не в проектах облачного ПК');
    await fs.rm(real, { recursive: true, force: true });
    deleted = true;
  }
  config.workspaces = config.workspaces.filter(item => item.key !== workspace.key);
  await saveConfig(config);
  console.log(`− Проект «${workspace.name}» убран из dotop${deleted ? ' вместе с файлами' : ''}`);
  return { ok: true, deleted };
}

/* Sign-in to a person's own account, on a cloud computer.
   The programs' own sign-in runs here as it would in a terminal: Claude Code prints a link to claude.ai and
   waits for the code that page shows, Codex prints a link and a one-time code to enter there. The site only
   shows the link and passes the pasted code on; the tokens stay inside the programs (and box-boot.sh keeps
   them out of the saved files). */

const signIns = new Map();
const plainText = text => String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
const SIGN_IN_HOSTS = { claude: /^https:\/\/([\w-]+\.)*(claude\.ai|claude\.com|anthropic\.com)\//, codex: /^https:\/\/([\w-]+\.)*(openai\.com|chatgpt\.com)\// };

async function recheckEngines() {
  engines = await detectEngines();
  enginesAt = Date.now();
  await hello().catch(() => {});
}

function signInEngine(id) {
  if (!IS_BOX) throw new Error('Вход из dotop работает на облачном ПК. На своём компьютере войди в самой программе: «claude» → /login или «codex login»');
  const engine = engines.find(item => item.id === id && item.bin);
  if (!engine) throw new Error(`${id === 'codex' ? 'Codex' : 'Claude Code'} не установлен на облачном ПК — перезапусти его`);
  return engine;
}

// What the program printed, as the site shows it: a link of the provider and, for Codex, the code.
function signInPrompt(id, output) {
  const url = (output.match(/https:\/\/[^\s"'<>]+/g) || []).find(link => SIGN_IN_HOSTS[id].test(link)) || '';
  if (id === 'claude') return url ? { url } : null;
  const code = (/\b([A-Z0-9]{4,5}-[A-Z0-9]{4,6})\b/.exec(output) || [])[1] || '';
  return url && code ? { url, code } : null;
}

const lastLine = output => plainText(output).split('\n').map(line => line.trim()).filter(line => line && !/^paste code/i.test(line)).pop() || '';

async function startSignIn(command) {
  const id = command.engine === 'codex' ? 'codex' : 'claude';
  const engine = signInEngine(id);
  signIns.get(id)?.child.kill('SIGTERM');
  const args = id === 'claude' ? ['auth', 'login', '--claudeai'] : ['login', '--device-auth'];
  const child = spawn(engine.bin, args, { cwd: os.homedir(), env: { ...process.env, BROWSER: 'true' }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const entry = { child, output: '', code: null };
  signIns.set(id, entry);
  const limit = setTimeout(() => child.kill('SIGTERM'), 15 * 60 * 1000);
  const collect = chunk => { entry.output = (entry.output + plainText(chunk.toString('utf8'))).slice(-8000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.stdin.on('error', () => {});
  entry.exited = new Promise(resolve => {
    child.on('error', error => { entry.output += `\n${error.message}`; resolve(-1); });
    child.on('close', code => resolve(code ?? -1));
  }).then(code => {
    clearTimeout(limit);
    entry.code = code;
    if (signIns.get(id) === entry) signIns.delete(id);
    console.log(code === 0 ? `✓ Вход в ${engine.label} выполнен` : `✕ Вход в ${engine.label} не закончен`);
    return recheckEngines().then(() => code);
  });
  for (let waited = 0; waited < 20000; waited += 200) {
    const prompt = signInPrompt(id, entry.output);
    if (prompt) {
      console.log(`… Вход в ${engine.label}: открой ссылку на сайте dotop`);
      return { engine: id, ...prompt, needsCode: id === 'claude' };
    }
    if (entry.code !== null) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  child.kill('SIGTERM');
  throw new Error(clip(lastLine(entry.output) || `${engine.label} не начал вход`, 400));
}

// Claude Code's sign-in ends with the code from the claude.ai page, typed where the program waits for it.
async function finishSignIn(command) {
  signInEngine('claude');
  const entry = signIns.get('claude');
  if (!entry) throw new Error('Вход не начат или уже закончился — нажми «Войти» ещё раз');
  const code = String(command.code || '').trim();
  if (!/^[\w\-.~#%:/?&=+]{8,2000}$/.test(code)) throw new Error('Вставь код со страницы Claude целиком, без пробелов');
  const before = entry.output.length;
  entry.child.stdin.write(`${code}\n`);
  // Done when the program ends; a code it did not take shows as an error or as the question asked again.
  for (let waited = 0; waited < 45000 && entry.code === null; waited += 200) {
    const fresh = entry.output.slice(before);
    if (/paste code here|failed|error|invalid/i.test(fresh)) throw new Error(clip(lastLine(fresh) || 'Код не подошёл — скопируй его со страницы Claude целиком', 400));
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  const result = entry.code === null ? 'waiting' : await entry.exited;
  if (result === 0) return { ok: true };
  if (result === 'waiting') throw new Error('Claude ещё не подтвердил вход — проверь код и попробуй снова');
  throw new Error(clip(lastLine(entry.output) || 'Вход не получился — нажми «Войти» ещё раз', 400));
}

async function signOut(command) {
  const id = command.engine === 'codex' ? 'codex' : 'claude';
  const engine = signInEngine(id);
  signIns.get(id)?.child.kill('SIGTERM');
  const result = await run(engine.bin, id === 'claude' ? ['auth', 'logout'] : ['logout'], { cwd: os.homedir(), timeout: 20000 });
  await recheckEngines();
  if (!result.ok) throw new Error(clip(lastLine(result.stderr || result.stdout) || 'Выйти не получилось', 400));
  return { ok: true };
}

/* The screen in the browser: the site asks for it with a one-time key; the agent connects back over WebSocket
   and passes the bytes between it and the VNC server of the desktop, both ways, unchanged. */
function openScreen(command) {
  if (!hasScreen() || !/^[\w-]{8,64}$/.test(String(command.id || ''))) return;
  const url = `${config.server.replace(/^http/, 'ws')}/api/agent/screen/${encodeURIComponent(command.id)}?key=${encodeURIComponent(command.key || '')}`;
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  const vnc = net.connect(SCREEN_PORT, '127.0.0.1');
  const early = [];
  let open = false;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    vnc.destroy();
    try { socket.close(); } catch {}
  };
  socket.addEventListener('open', () => { open = true; for (const chunk of early.splice(0)) socket.send(chunk); });
  socket.addEventListener('message', event => vnc.write(Buffer.from(event.data)));
  socket.addEventListener('close', end);
  socket.addEventListener('error', end);
  vnc.on('data', chunk => { if (open) socket.send(chunk); else early.push(chunk); });
  vnc.on('close', end);
  vnc.on('error', end);
  console.log('▣ Экран открыт в браузере');
}

async function handleCommand(command) {
  const reply = (ok, data, error) => api('/api/agent/reply', { id: command.id, ok, data, error }).catch(() => {});
  try {
    if (command.type === 'task') return enqueueTask(command);
    if (command.type === 'screen') return openScreen(command);
    if (command.type === 'sign-in') return reply(true, await startSignIn(command));
    if (command.type === 'sign-in-code') return reply(true, await finishSignIn(command));
    if (command.type === 'sign-out') return reply(true, await signOut(command));
    if (command.type === 'clone') return reply(true, await cloneProject(command));
    if (command.type === 'create') return reply(true, await createProject(command));
    if (command.type === 'forget') { const done = await forgetWorkspace(command); await reply(true, done); return hello().catch(() => {}); }
    // A message the person adds while the task works: taken if the program can hear it now.
    if (command.type === 'say') return reply(true, { accepted: Boolean(await tasks.get(command.taskId)?.say?.(String(command.text || '').slice(0, 8000))) });
    if (command.type === 'cancel') {
      const task = tasks.get(command.taskId);
      if (task) task.cancel(); else await api('/api/agent/events', { taskId: command.taskId, status: 'cancelled', events: [{ kind: 'error', text: 'Задача остановлена', t: Date.now() }] });
      return reply(true, { ok: true });
    }
    if (command.type === 'terminal-stop') { terminals.get(String(command.runId || ''))?.stop(); return reply(true, { stopped: true }); }
    const workspace = workspaceByKey(command.workspaceKey);
    if (command.type === 'tree') {
      const [tree, size] = await Promise.all([walk(workspace.dir), folderSize(workspace.dir)]);
      return reply(true, { ...tree, size });
    }
    if (command.type === 'read') return reply(true, await readProjectFile(workspace, command.path));
    if (command.type === 'write') return reply(true, await writeProjectFile(workspace, command.path, command.content, command.baseHash));
    if (command.type === 'git') return reply(true, await gitReport(workspace));
    if (command.type === 'git-sync') return reply(true, await gitSync(workspace, command));
    if (command.type === 'revert') return reply(true, await revertFolder(command.worktree ? await worktreeFor(workspace, command.worktree) : workspace, command));
    if (command.type === 'worktree-merge') return reply(true, await mergeWorktree(workspace, command));
    if (command.type === 'worktree-remove') return reply(true, await removeWorktree(workspace, command));
    if (command.type === 'terminal') return reply(true, startTerminal(workspace, command));
    if (command.type === 'preview') return reply(true, await servePreview(workspace, command));
    return reply(false, null, 'Неизвестная команда');
  } catch (error) {
    return reply(false, null, error.message);
  }
}

/* Tasks */

function enqueueTask(command) {
  const workspace = workspaceByKey(command.workspaceKey);
  // A chat in a copy of its own (a git worktree) has its own queue: it works side by side with the folder.
  const lane = command.worktree ? `${workspace.key}#${command.worktree}` : workspace.key;
  const queue = queues.get(lane) || Promise.resolve();
  const emitter = createEmitter(command.taskId);
  tasks.set(command.taskId, { cancel: () => { emitter.cancelled = true; } });
  if (queues.has(lane)) emitter.status('queued');
  const start = async () => {
    if (emitter.cancelled) return emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена до запуска' }]);
    let place = workspace;
    if (command.worktree) {
      try { place = await worktreeFor(workspace, command.worktree); } catch (error) { return emitter.finish('error', [{ kind: 'error', text: `Копия проекта не создалась: ${error.message}` }]); }
    }
    return runTask(command, place, emitter);
  };
  const next = queue.then(start).catch(error => emitter.finish('error', [{ kind: 'error', text: error.message }])).finally(() => {
    tasks.delete(command.taskId);
    if (queues.get(lane) === next) queues.delete(lane);
  });
  queues.set(lane, next);
}

/* Chats in a copy of the project: a git worktree on a branch dotop/<chat>, kept beside the agent's settings (not
   inside the project, where builds and tests would find it). It starts from the last commit; the chat's tasks
   change only it, so several chats work at once. «Перенести в проект» brings its changes into the folder as
   staged, uncommitted changes (git merge --squash): the person looks at them and commits. */
const worktreeId = id => { const clean = String(id || '').replace(/[^\w-]/g, '').slice(0, 40); if (!clean) throw new Error('Нет такой копии'); return clean; };
const worktreeDir = (workspace, id) => path.join(configDir, 'worktrees', hashText(workspace.dir).slice(0, 12), worktreeId(id));
const worktreeGit = (dir, args, timeout = 60000) => run('git', ['-c', 'user.name=dotop', '-c', 'user.email=agent@dotop.app', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, timeout });

async function worktreeFor(workspace, id) {
  const dir = worktreeDir(workspace, id);
  const branch = `dotop/${worktreeId(id)}`;
  if (!existsSync(path.join(dir, '.git'))) {
    if (!(await run('git', ['rev-parse', '--verify', 'HEAD'], { cwd: workspace.dir })).ok) throw new Error('у папки нет git или ни одного коммита');
    await fs.mkdir(path.dirname(dir), { recursive: true });
    await run('git', ['worktree', 'prune'], { cwd: workspace.dir });
    const exists = (await run('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { cwd: workspace.dir })).ok;
    const made = await run('git', ['worktree', 'add', '-q', ...(exists ? [dir, branch] : ['-b', branch, dir, 'HEAD'])], { cwd: workspace.dir, timeout: 120000 });
    if (!made.ok) throw new Error(clip(made.stderr || 'git worktree add', 400));
  }
  return { ...workspace, dir, main: workspace.dir, name: `${workspace.name} · копия` };
}

async function mergeWorktree(workspace, command) {
  const id = worktreeId(command.worktree);
  const dir = worktreeDir(workspace, id);
  const branch = `dotop/${id}`;
  if (!existsSync(dir)) throw new Error('Копии этого чата уже нет');
  if (queues.has(`${workspace.key}#${id}`) || queues.has(workspace.key)) throw new Error('Идёт задача — дождись её конца или останови');
  // All the chat did goes into its branch first.
  await worktreeGit(dir, ['add', '-A']);
  if (!(await worktreeGit(dir, ['diff', '--cached', '--quiet'])).ok) {
    const saved = await worktreeGit(dir, ['commit', '-q', '--no-verify', '-m', clip(String(command.message || 'Изменения чата dotop'), 200)]);
    if (!saved.ok) throw new Error(clip(saved.stderr || 'git commit', 400));
  }
  const base = (await run('git', ['merge-base', 'HEAD', branch], { cwd: workspace.dir })).stdout.trim();
  const touched = base ? (await run('git', ['diff', '--name-only', '-z', base, branch], { cwd: workspace.dir })).stdout.split('\0').filter(Boolean) : [];
  if (!touched.length) return { files: 0 };
  // The folder's own unsaved changes in the same files would be mixed with the chat's: those are the person's to settle.
  const dirty = (await run('git', ['status', '--porcelain=v1', '-z', '--', ...touched.slice(0, 500)], { cwd: workspace.dir })).stdout.split('\0').filter(Boolean).map(line => line.slice(3));
  if (dirty.length) throw new Error(`В папке проекта есть свои несохранённые правки в тех же файлах: ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? '…' : ''}. Сохрани их коммитом или откати — и перенеси снова`);
  const merged = await run('git', ['merge', '--squash', branch], { cwd: workspace.dir, timeout: 120000 });
  if (!merged.ok) {
    await run('git', ['reset', '--merge'], { cwd: workspace.dir });
    throw new Error(`Изменения не сошлись с папкой проекта (конфликт): ${clip(`${merged.stdout}\n${merged.stderr}`.trim(), 400)}`);
  }
  gitCache.delete(workspace.dir);
  return { files: touched.length };
}

async function removeWorktree(workspace, command) {
  const id = worktreeId(command.worktree);
  const dir = worktreeDir(workspace, id);
  if (queues.has(`${workspace.key}#${id}`)) throw new Error('В копии идёт задача — сначала останови её');
  if (existsSync(dir)) await run('git', ['worktree', 'remove', '--force', dir], { cwd: workspace.dir, timeout: 60000 });
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  await run('git', ['worktree', 'prune'], { cwd: workspace.dir });
  await run('git', ['branch', '-D', `dotop/${id}`], { cwd: workspace.dir });
  return { removed: true };
}

// The steps of a task go to the site in small batches. A «draft» is the text the model is writing right now:
// only the newest one waits to go out, so the answer appears word by word without flooding the site.
function createEmitter(taskId) {
  let buffer = [];
  let timer = null;
  let sending = Promise.resolve();
  let batch = 0;
  const emitter = {
    cancelled: false,
    push(event) {
      if (event.kind === 'draft') buffer = buffer.filter(item => item.kind !== 'draft');
      buffer.push({ ...event, t: Date.now() });
      if (!timer) timer = setTimeout(() => emitter.flush(), event.kind === 'draft' ? 250 : 350);
    },
    flush(status) {
      clearTimeout(timer);
      timer = null;
      const events = buffer;
      buffer = [];
      if (!events.length && !status) return sending;
      const body = { taskId, events, status, batch: ++batch };
      sending = sending.then(() => deliverEvents(body)).catch(() => {});
      return sending;
    },
    status(status) { return emitter.flush(status); },
    finish(status, events = []) {
      for (const event of events) emitter.push(event);
      return emitter.flush(status);
    }
  };
  return emitter;
}

// The words of the model as they come — Claude Code's stream events or a chat model's stream — go out as drafts,
// at most five times a second; the finished text of the block takes the draft's place on the site.
function createDraft(emitter) {
  let text = '';
  let thinking = '';
  let at = 0;
  const send = () => {
    if (Date.now() - at < 200) return;
    at = Date.now();
    if (text.trim()) emitter.push({ kind: 'draft', text: clip(text, 12000) });
    else if (thinking.trim()) emitter.push({ kind: 'draft', of: 'thinking', text: thinking.slice(-1500) });
  };
  return {
    take(event) {
      if (!event || typeof event !== 'object') return;
      if (event.type === 'message_start') { text = ''; thinking = ''; return; }
      if (event.type === 'content_block_start') {
        if (event.content_block?.type === 'text') text = '';
        if (event.content_block?.type === 'thinking') thinking = '';
        return;
      }
      if (event.type !== 'content_block_delta') return;
      if (event.delta?.type === 'text_delta') text += event.delta.text || '';
      else if (event.delta?.type === 'thinking_delta') thinking += event.delta.thinking || '';
      else return;
      send();
    },
    set(nextText, nextThinking = '') { text = String(nextText || ''); thinking = String(nextThinking || ''); send(); }
  };
}

// A batch of steps that did not reach the site (a phone on a bad network, the site restarting) is sent again,
// in order, for up to ten minutes: the site knows each batch by its number and skips one it already has.
async function deliverEvents(body) {
  const until = Date.now() + 10 * 60 * 1000;
  for (let wait = 1000; ; wait = Math.min(15000, wait * 2)) {
    try {
      const response = await fetch(`${config.server}/api/agent/events`, { method: 'POST', headers: authHeaders, body: JSON.stringify(body) });
      if (response.status === 401) { console.error('Сайт не узнал этот компьютер. Привяжи заново: --code НОВЫЙ-КОД'); process.exit(1); }
      if (response.ok || (response.status < 500 && response.status !== 429)) return;
    } catch {}
    if (Date.now() > until) return;
    await new Promise(resolve => setTimeout(resolve, wait));
  }
}

// Files attached on the site go to .prostim/inbox inside the project; git ignores that folder.
const attachmentKinds = { image: 'изображение', video: 'видео', audio: 'аудио', file: 'файл' };

// Pictures go to the AI as pictures (Claude Code and Codex get them with the task, models by key in the request):
// PNG, JPEG, WebP and GIF up to 3.75 MB — 5 MB in base64, what Claude takes. On a Mac an iPhone's HEIC or a big
// photo gets a smaller JPEG copy next to it (sips); elsewhere such a picture stays a file with its path.
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const IMAGE_LIMIT = 3.75 * 1024 * 1024;
const IMAGES_MAX = 4;

async function viewableImage(file) {
  const type = IMAGE_TYPES[path.extname(file).slice(1).toLowerCase()];
  const size = (await fs.stat(file).catch(() => null))?.size || 0;
  if (type && size <= IMAGE_LIMIT) return { file, mime: type };
  if (process.platform !== 'darwin') return null;
  const copy = `${file.replace(/\.[^./]+$/, '')}.view.jpg`;
  const made = await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '85', '-Z', '1568', file, '--out', copy], { timeout: 60000 });
  const small = made.ok ? await fs.stat(copy).catch(() => null) : null;
  return small && small.size <= IMAGE_LIMIT ? { file: copy, mime: 'image/jpeg', copy: true } : null;
}

const attachmentNotes = {
  video: 'видео: смотреть его ты не можешь — если нужно, вытащи кадры через ffmpeg, если он есть, или спроси человека, что там',
  audio: 'аудио: слушать его ты не можешь — если нужно, спроси человека, что там'
};

async function fetchAttachments(command, workspace, emitter) {
  const list = Array.isArray(command.attachments) ? command.attachments.slice(0, 8) : [];
  if (!list.length) return { prompt: command.prompt, images: [] };
  const inbox = path.join(workspace.dir, '.prostim', 'inbox');
  await fs.mkdir(inbox, { recursive: true });
  await fs.writeFile(path.join(workspace.dir, '.prostim', '.gitignore'), '*\n').catch(() => {});
  const saved = [];
  for (const item of list) {
    try {
      const response = await fetch(`${config.server}/api/agent/files/${encodeURIComponent(item.id)}`, { headers: authHeaders });
      if (!response.ok) throw new Error(`код ${response.status}`);
      const safe = path.basename(String(item.filename || item.id)).replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 100) || item.id;
      const file = path.join(inbox, `${Date.now().toString(36)}-${safe}`);
      await fs.writeFile(file, Buffer.from(await response.arrayBuffer()));
      const entry = { rel: path.relative(workspace.dir, file).split(path.sep).join('/'), kind: item.kind };
      if (item.kind === 'image') entry.view = await viewableImage(file);
      saved.push(entry);
    } catch (error) {
      emitter.push({ kind: 'error', text: `Не удалось скачать вложение ${item.filename || ''}: ${error.message}` });
    }
  }
  if (!saved.length) return { prompt: command.prompt, images: [] };
  emitter.push({ kind: 'notice', text: `Вложения сохранены в проект: ${saved.map(entry => entry.rel).join(', ')}` });
  const images = saved.filter(entry => entry.view).slice(0, IMAGES_MAX).map(entry => entry.view);
  const skipped = saved.filter(entry => entry.kind === 'image' && !images.includes(entry.view));
  if (skipped.length) emitter.push({ kind: 'notice', text: `ИИ получит только путь к картинке, не её саму: ${skipped.map(entry => entry.rel).join(', ')} — ${skipped.some(entry => entry.view) ? `за раз — до ${IMAGES_MAX} картинок` : 'формат или размер не подходят'}` });
  const line = entry => {
    const copy = entry.view?.copy ? `; копия для просмотра: ${path.relative(workspace.dir, entry.view.file).split(path.sep).join('/')}` : '';
    return `- ${entry.rel} (${attachmentNotes[entry.kind] || attachmentKinds[entry.kind] || 'файл'}${copy})`;
  };
  return { prompt: `${command.prompt}\n\nК задаче приложены файлы, они лежат в папке проекта:\n${saved.map(line).join('\n')}`, images };
}

// A picture as base64, for a request or for Claude Code's input.
async function imageData(image) {
  return (await fs.readFile(image.file)).toString('base64');
}

/* Pictures for the person: like a screenshot in a chat. The program saves an image in .prostim/outbox of the
   project (git ignores .prostim), the agent sends it to the site and moves it to .prostim/shots; a screenshot
   a browser tool of Claude Code returns goes the same way. The site shows them in the task, up to 12. */

const SHOT_FILE = /\.(png|jpe?g|webp|gif)$/i;
const SHOT_LIMIT = 8 * 1024 * 1024;
const SHOTS_MAX = 12;
const OUTBOX_NOTE = 'Пользователь видит эту задачу в чате dotop, часто с телефона. Чтобы показать ему картинку — скриншот страницы, игры или приложения, макет, график, — сохрани её как PNG, JPEG, WebP или GIF в папку .prostim/outbox/ в корне проекта: dotop сразу покажет её в чате, имя файла станет подписью. Делай это, когда картинка помогает увидеть результат.';

// How the AI publishes to the feed: files with the update and the post in the same blocks the author's
// editor uses. dotop uploads the pictures from the folder and publishes them when the task ends, so the
// answer in the chat is not the post and nobody has to copy anything by hand.
const BLOCKS_NOTE = [
  'Блоки — те же, что в редакторе страницы поста:',
  '{"type":"heading","text":"Заголовок","size":"l","font":"display","color":"#c4f56f","align":"center"}',
  '{"type":"text","text":"Абзац: **жирный**, _курсив_, [ссылка](https://…)","size":"m","weight":400}',
  '{"type":"image","file":"путь/в/папке.png","caption":"Подпись","ratio":"16:9"}',
  '{"type":"list","items":["первое","второе"]}',
  '{"type":"quote","text":"Цитата","author":"Кто сказал"}',
  '{"type":"button","url":"https://…","label":"Играть"}',
  '{"type":"divider"}',
  'size: s, m, l, xl; weight: 400, 600, 800, 900; font: sans, display, serif, mono, round, hand, pixel; color: #rrggbb; align: center или не задавать; ratio картинки: 1:1, 4:5, 16:9 или не задавать. HTML не пиши.',
  'Картинки — файлами из папки проекта (PNG, JPEG, WebP, GIF до 8 МБ, до 12 за задачу): dotop загрузит их сам. Уже загруженную картинку оставляй с её "url". Попросили картинку, а файла нет — сделай её сам (скриншот, рендер, график) и сохрани в папку.'
].join('\n');

const UPDATE_NOTE = [
  'Обновление поста. Когда человек просит опубликовать или поправить обновление проекта — напиши файл .prostim/update.json в корне папки, и dotop опубликует его сразу после задачи; подписчики получат уведомление. Ответ в чате в пост не попадает.',
  '{"kind":"regular","title":"до 100 знаков, обязательно","version":"0.4.1","text":"необязательно: короткий текст для уведомлений","id":"id старого обновления, если правишь его","capsule":"необязательно: путь/к/капсуле.png","blocks":[ … до 20 блоков ]}',
  'kind — вид, как в Steam: patch — исправления багов, small — небольшое обновление, regular — обычное, major — крупное (у него своя страница: разделы с заголовками, списки изменений, кнопка), news — новости. Выбирай по сути изменений, если человек не сказал сам.',
  'capsule — капсула, как в Steam: отдельная картинка 1232×706 над обновлением. Ставь её, только когда человек попросил капсулу или дал для неё картинку; картинку из блоков капсулой не делай. Убрать капсулу при правке — "capsule":"".',
  'Оформляй под дизайн поста: крупный заголовок, короткие абзацы, картинка после вступления, списки для изменений, разделители между разделами — не одна колонка сплошного текста.',
  'Покажи изменения картинкой: после правок запусти проект, сними скриншот (как ниже) и поставь его блоком image после вступления. Просят обновление из исправлений или отзывов — перечисли исправления списком.'
].join('\n');

const POST_NOTE = [
  'Страница поста. Когда человек просит поменять сам пост — название, описание, цвета, шрифт, картинки или страницу (блоки под описанием) — напиши .prostim/post.json, dotop применит его после задачи:',
  '{"title":"до 80 знаков","summary":"одна строка до 160","description":"текст до 2400","cover":["docs/shot-1.png","docs/shot-2.png"],"theme":{"bg":"#rrggbb","accent":"#rrggbb","font":"display"},"page":[ … блоки, до 30 ]}',
  'Пиши только поля, которые меняешь. "cover" — до 4 картинок карточки в ленте, первая — обложка; они заменяют старые картинки. "page" заменяет страницу целиком: начни с текущей (она ниже) и поменяй нужное.'
].join('\n');

// A folder without a post: the AI may put the project into the feed itself, from the chat.
const NEW_POST_NOTE = [
  'Пост в ленту. С этой папкой пока не связан ни один пост в ленте dotop. Когда человек просит сделать пост проекта (выставить в ленту, оформить страницу, показать проект людям) — напиши .prostim/post.json, и dotop сразу после задачи опубликует пост от имени человека и свяжет его с этой папкой. Ответ в чате в пост не попадает.',
  '{"title":"название до 80 знаков, обязательно","summary":"одна строка до 160, обязательно","description":"о проекте, до 2400","category":"games, apps или tools","tags":["до 5 тегов"],"cover":["docs/shot-1.png","docs/shot-2.png"],"links":["https://… репозиторий, сайт, магазин"],"demo":"https://… веб-версия, если есть","stage":"idea, prototype, demo, beta или release","platforms":["windows","mac","linux","web","ios","android"],"pricing":"free, paid, open или subscription","madeWith":["Godot","Three.js"],"theme":{"bg":"#rrggbb","accent":"#rrggbb","font":"display"},"page":[ … блоки страницы, до 30 ]}',
  '"cover" — до 4 картинок карточки в ленте, первая — обложка. Без картинок пост выглядит пусто: сделай скриншоты сам.',
  'Оформи красиво: цвета и шрифт под стиль проекта, страница — крупный заголовок, короткое вступление, скриншоты с подписями, список особенностей, кнопка «Играть» или «Открыть», разделители между разделами. Пиши о проекте как автор, по-человечески, без воды.'
].join('\n');

// The person's posts, for a folder no post is linked to yet: the project may already be in the feed (posted with
// «+», not from the folder). The AI names the post in its file instead of making a second one.
function myPostsNote(posts) {
  const list = (Array.isArray(posts) ? posts : []).slice(0, 12).map(post => `${post.id} · «${post.title}»${post.summary ? ` — ${post.summary}` : ''}${post.otherFolder ? ` (связан с другой папкой${typeof post.otherFolder === 'string' ? ` «${post.otherFolder}»` : ''})` : ''}`).join('\n');
  const known = list ? `\n\nПосты человека в ленте dotop (id · название):\n${list}\nЕсли проект этой папки уже есть среди них, новый пост не делай: поставь в .prostim/post.json или .prostim/update.json поле "post":"id поста" — dotop свяжет папку с этим постом и применит файл к нему. Не ясно, какой из постов про этот проект, — спроси человека. Новый пост — только для проекта, которого в ленте ещё нет.` : '';
  return `${known}\n\nОбновления живут в посте. Просят обновление, а пост этой папки ещё не связан: если пост проекта есть в списке выше — пиши update.json с "post"; если поста у проекта нет совсем — скажи, что обновление публикуется в посте, и предложи сначала сделать пост (или сделай его в этой же задаче, если человек просил и то и другое — обновление попадёт в новый пост).`;
}

// Screenshots for the feed: the AI runs the project and takes them itself, also on a cloud computer with no browser.
const SHOTS_NOTE = 'Скриншоты для поста и обновлений: запусти проект и сними его сам. Веб-проект — подними локальный сервер и сними страницу в браузере без окна; если браузера нет (облачный ПК dotop), поставь его: npx -y playwright install --with-deps chromium, потом npx -y playwright screenshot --viewport-size=1280,720 --wait-for-timeout=3000 http://localhost:ПОРТ docs/shot-1.png. Сними 2–4 разных экрана (меню, игра, главное), проверь, что картинка не пустая и не чёрная, и положи копию в .prostim/outbox/, чтобы человек увидел её в чате.';

// The post the folder belongs to: its name, its colours, its page and its last updates, so the AI writes an
// update that fits the page, rewrites the page from what is there and can name the update it rewrites.
function projectNote(project) {
  if (!project?.title) return '';
  const theme = project.theme || {};
  const design = [theme.bg ? `фон ${theme.bg}` : '', theme.accent ? `акцент ${theme.accent}` : '', theme.font ? `шрифт ${theme.font}` : ''].filter(Boolean).join(', ');
  const updates = (project.updates || []).slice(0, 8).map(update => `${update.id} · ${update.kind || 'regular'} · ${update.version || 'без версии'} · ${update.title}`).join('\n');
  const page = Array.isArray(project.page) && project.page.length ? `\nСтраница сейчас: ${JSON.stringify(project.page)}` : '\nСтраница сейчас пустая.';
  return `\n\nПост этой папки: «${project.title}»${project.summary ? ` — ${project.summary}` : ''}.${design ? ` Оформление: ${design}.` : ''}${updates ? `\nОбновления (id · вид · версия · заголовок):\n${updates}` : ''}${page}`;
}

// The note travels with every task: the outbox for pictures; when the folder has a post — how to write its
// update and its page; when it has none and the site allows it (`newPost`) — how to make the post. A folder
// the AI cannot publish from (someone else's, «Анализ») gets no such part: it is not told about a place it cannot use.
const githubNote = command => {
  const github = command.github;
  if (!github) return '';
  const where = github.repo ? `Проект на GitHub: ${github.repo}${github.pages ? `, сайт на GitHub Pages: ${github.pages}` : ''}.` : github.remote ? `Удалённый репозиторий проекта: ${github.remote}.` : 'У проекта ещё нет репозитория на GitHub.';
  if (!github.actions) return `\n\nGitHub. ${where}`;
  return `\n\n${[
    `GitHub. ${where} ${github.ready ? `GitHub человека подключён к dotop (@${github.login}).` : 'GitHub человека не подключён к dotop: когда просят выложить на GitHub, отправить изменения или включить Pages, скажи, что сначала нужно подключить GitHub — вкладка «Изменения» проекта → «Подключить». Сохранить версию (commit) можно и без него.'}`,
    'Git и GitHub из чата: когда человек просит сохранить версию, выложить проект на GitHub, отправить изменения, включить GitHub Pages или выложить игру или сайт в браузер по ссылке — напиши .prostim/github.json, и dotop сделает это сразу после задачи. git commit и git push сам не запускай.',
    '{"commit":"что изменилось, до 200 знаков","push":true,"create":{"name":"латиница-через-дефис","private":false,"description":"одна строка"},"pages":{"path":"/"},"demo":true}',
    'Пиши только нужные поля. commit — сохранить всё в коммит (без push — только на этом компьютере). push — сохранить и отправить. create — новый репозиторий на GitHub человека и первая отправка, только если репозитория ещё нет; публичный, если человек не просил приватный; без create при первой отправке репозиторий назовётся по папке. pages — включить GitHub Pages: path "/" — корень ветки, "/docs" — папка docs. demo — поставить адрес Pages веб-демо поста.',
    'GitHub Pages — статический сайт по адресу https://логин.github.io/репозиторий/. Нужен index.html в корне ветки или в docs/. Веб-игру или сайт сначала собери в docs/ (для Vite: base "./", build.outDir "docs"), пути к файлам — относительные, рядом с index.html положи пустой .nojekyll. Сайт появляется через минуту-две после отправки: так и скажи человеку.'
  ].join('\n')}`;
};
const baseNote = command => `${OUTBOX_NOTE}${command.project ? `\n\n${UPDATE_NOTE}\n\n${POST_NOTE}\n\n${BLOCKS_NOTE}\n\n${SHOTS_NOTE}${projectNote(command.project)}` : command.newPost ? `\n\n${NEW_POST_NOTE}${myPostsNote(command.myPosts)}\n\n${UPDATE_NOTE}\n\n${BLOCKS_NOTE}\n\n${SHOTS_NOTE}` : ''}`;
const systemNote = command => `${baseNote(command)}${githubNote(command)}`;

function shotType(bytes) {
  if (bytes.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (/^GIF8[79]a$/.test(bytes.subarray(0, 6).toString())) return 'image/gif';
  return '';
}

async function sendShot(command, emitter, bytes, name) {
  emitter.shots ||= 0;
  if (emitter.shots >= SHOTS_MAX) {
    if (!emitter.shotsFull) emitter.push({ kind: 'notice', text: `Задача уже показала ${SHOTS_MAX} картинок — остальные лежат в .prostim/shots` });
    emitter.shotsFull = true;
    return false;
  }
  const type = shotType(bytes);
  if (!type) { emitter.push({ kind: 'notice', text: `${name}: это не PNG, JPEG, WebP или GIF — в чат не отправлено` }); return false; }
  if (bytes.length > SHOT_LIMIT) { emitter.push({ kind: 'notice', text: `${name} больше 8 МБ — в чат не отправлено, картинка лежит в .prostim/shots` }); return false; }
  const response = await fetch(`${config.server}/api/agent/tasks/${encodeURIComponent(command.taskId)}/shots`, { method: 'POST', headers: { ...authHeaders, 'Content-Type': type, 'X-File-Name': encodeURIComponent(name) }, body: bytes }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) { emitter.push({ kind: 'notice', text: `Не удалось показать ${name}: ${data.error || 'сайт не ответил'}` }); return false; }
  emitter.shots += 1;
  emitter.push({ kind: 'image', id: data.id, name: clip(name, 120) });
  return true;
}

// Watches .prostim/outbox while the task runs: a file is sent once its size stops changing (or at the end).
function watchOutbox(command, workspace, emitter) {
  const outbox = path.join(workspace.dir, '.prostim', 'outbox');
  const shots = path.join(workspace.dir, '.prostim', 'shots');
  const sizes = new Map();
  let running = Promise.resolve();
  const sweep = final => {
    running = running.then(async () => {
      const names = (await fs.readdir(outbox).catch(() => [])).filter(name => SHOT_FILE.test(name)).sort();
      for (const name of names) {
        const file = path.join(outbox, name);
        const stats = await fs.stat(file).catch(() => null);
        if (!stats?.isFile()) continue;
        if (!final && sizes.get(name) !== stats.size) { sizes.set(name, stats.size); continue; }
        sizes.delete(name);
        await sendShot(command, emitter, await fs.readFile(file), name);
        await fs.mkdir(shots, { recursive: true });
        await fs.rename(file, path.join(shots, `${Date.now().toString(36)}-${name}`)).catch(() => fs.rm(file, { force: true }));
      }
    }).catch(() => {});
    return running;
  };
  const timer = setInterval(() => sweep(false), 1500);
  return async () => { clearInterval(timer); await sweep(true); };
}

const UPDATE_FILE = 'update.json';
const POST_FILE = 'post.json';
const GITHUB_FILE = 'github.json';
const UPDATE_IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const UPDATE_IMAGE_LIMIT = 8 * 1024 * 1024;

// A file the AI left in .prostim: read it as JSON, and move it aside either way, so the next task does not
// publish it again. Returns { spec } or { error }, or null when there is no such file.
async function takeAiFile(workspace, name) {
  const file = path.join(workspace.dir, '.prostim', name);
  const raw = await fs.readFile(file, 'utf8').catch(() => null);
  if (raw === null) return null;
  const dir = path.join(workspace.dir, '.prostim', { [POST_FILE]: 'posts', [GITHUB_FILE]: 'github' }[name] || 'updates');
  await fs.mkdir(dir, { recursive: true }).catch(() => {});
  await fs.rename(file, path.join(dir, `${Date.now().toString(36)}.json`)).catch(() => fs.rm(file, { force: true }));
  try {
    const spec = JSON.parse(raw);
    return spec && typeof spec === 'object' && !Array.isArray(spec) ? { spec } : { error: `.prostim/${name} — не объект JSON` };
  } catch { return { error: `.prostim/${name} — не JSON` }; }
}

// Pictures of blocks named by a file of the folder go up as the task's pictures and become their url.
// Returns '' when all went up, or what went wrong.
async function uploadBlockImages(command, workspace, blocks) {
  for (const block of blocks) {
    if (block.type !== 'image' || typeof block.file !== 'string' || block.url) continue;
    const full = path.resolve(workspace.dir, block.file);
    if (!full.startsWith(`${workspace.dir}${path.sep}`)) return `картинка ${block.file} лежит вне папки проекта`;
    const bytes = await fs.readFile(full).catch(() => null);
    if (!bytes) return `нет файла ${block.file}`;
    if (bytes.length > UPDATE_IMAGE_LIMIT) return `картинка ${block.file} больше 8 МБ`;
    const type = UPDATE_IMAGE_TYPES[path.extname(full).slice(1).toLowerCase()];
    if (!type) return `${block.file} — не PNG, JPEG, WebP или GIF`;
    const response = await fetch(`${config.server}/api/agent/tasks/${encodeURIComponent(command.taskId)}/images`, { method: 'POST', headers: { ...authHeaders, 'Content-Type': type, 'X-File-Name': encodeURIComponent(path.basename(full)) }, body: bytes }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.url) return data.error || `не удалось загрузить ${block.file}`;
    delete block.file;
    block.url = data.url;
  }
  return '';
}

const blockList = (value, limit) => (Array.isArray(value) ? value : []).slice(0, limit).filter(block => block && typeof block === 'object');

// The AI left .prostim/update.json: upload its pictures from the folder and publish the update.
async function publishAiUpdate(command, workspace, emitter) {
  const taken = await takeAiFile(workspace, UPDATE_FILE);
  if (!taken) return;
  if (taken.error) return emitter.push({ kind: 'notice', text: `Обновление не опубликовано: ${taken.error}` });
  return publishUpdate(command, workspace, emitter, taken.spec);
}

// An update from .prostim/update.json, or from the tool dotop_publish_update while the task runs: its pictures
// go up from the folder, then it is published. What went wrong is a notice in the chat for a file, the answer
// of the call for a tool (the AI can fix it and call again).
async function publishUpdate(command, workspace, emitter, spec, fromTool = false) {
  const refuse = text => { if (!fromTool) emitter.push({ kind: 'notice', text: `Обновление не опубликовано: ${text}` }); return { ok: false, output: text }; };
  if (typeof spec.title !== 'string' || !spec.title.trim()) return refuse('в update.json нет заголовка');
  const blocks = blockList(spec.blocks, 20);
  const failed = await uploadBlockImages(command, workspace, blocks);
  if (failed) return refuse(failed);
  // The capsule is a file of its own (or an uploaded one kept by its url); "" takes it off an old update.
  let capsule;
  if (typeof spec.capsule === 'string' && spec.capsule.trim()) {
    if (spec.capsule.startsWith('/uploads/')) capsule = spec.capsule;
    else {
      const picture = [{ type: 'image', file: spec.capsule.trim() }];
      const missed = await uploadBlockImages(command, workspace, picture);
      if (missed) return refuse(`капсула: ${missed}`);
      capsule = picture[0].url;
    }
  } else if (spec.capsule === '' || spec.capsule === null) capsule = '';
  const post = !command.project && typeof spec.post === 'string' ? spec.post : undefined;
  const response = await fetch(`${config.server}/api/agent/updates`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ taskId: command.taskId, id: spec.id, kind: spec.kind, title: spec.title, version: spec.version, text: spec.text, capsule, blocks, post }) }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.update?.id) return refuse(data.error || 'сайт не ответил');
  const event = { kind: 'update', id: data.update.id, title: data.update.title || spec.title, updateKind: data.update.kind || spec.kind || '', projectId: data.projectId || '', edited: Boolean(data.update.edited), ...(data.linked ? { linked: true } : {}) };
  emitter.push(event);
  return { ok: true, output: `Обновление «${event.title}» ${event.edited ? 'изменено' : 'опубликовано'} в посте (id ${event.id})` };
}

// The AI left .prostim/post.json: the post itself changes — its name, colours, font, pictures and page — or,
// for a folder without a post, a new post goes into the feed, linked to the folder.
const POST_EXTRAS = ['category', 'tags', 'links', 'demo', 'stage', 'platforms', 'players', 'pricing', 'seeking', 'madeWith'];
async function publishAiPost(command, workspace, emitter) {
  const taken = await takeAiFile(workspace, POST_FILE);
  if (!taken) return;
  if (taken.error) return emitter.push({ kind: 'notice', text: `Пост не изменён: ${taken.error}` });
  return publishPost(command, workspace, emitter, taken.spec);
}

// The post from .prostim/post.json or from the tool dotop_edit_post. A post made while the task runs is the
// folder's post from then on: the next call of the same task edits it.
async function publishPost(command, workspace, emitter, spec, fromTool = false) {
  // A post the AI named ("post") is one of the person's posts, linked to the folder now: it is edited, not made.
  const naming = !command.project && !emitter.madePost && typeof spec?.post === 'string' && spec.post ? spec.post : '';
  const creating = !command.project && !emitter.madePost && command.newPost && !naming;
  const refuse = text => { if (!fromTool) emitter.push({ kind: 'notice', text: `${creating ? 'Пост не опубликован' : 'Пост не изменён'}: ${text}` }); return { ok: false, output: text }; };
  const body = { taskId: command.taskId, ...(naming ? { post: naming } : {}) };
  for (const key of ['title', 'summary', 'description']) if (typeof spec[key] === 'string') body[key] = spec[key];
  if (spec.theme && typeof spec.theme === 'object') body.theme = spec.theme;
  if (creating) for (const key of POST_EXTRAS) if (spec[key] !== undefined) body[key] = spec[key];
  // The feed card's pictures: files of the folder go up as the task's pictures, uploaded ones stay by their url.
  const cover = (Array.isArray(spec.cover) ? spec.cover : typeof spec.cover === 'string' ? [spec.cover] : []).filter(item => typeof item === 'string' && item.trim()).slice(0, 4);
  if (cover.length) {
    const pictures = cover.map(item => item.startsWith('/uploads/') ? { type: 'image', url: item } : { type: 'image', file: item.trim() });
    const failed = await uploadBlockImages(command, workspace, pictures);
    if (failed) return refuse(`обложка: ${failed}`);
    body.media = pictures.map(picture => ({ url: picture.url }));
  }
  if (Array.isArray(spec.page)) {
    body.page = blockList(spec.page, 30);
    const failed = await uploadBlockImages(command, workspace, body.page);
    if (failed) return refuse(failed);
  }
  // Only "post": the folder is just linked to that post.
  if (!naming && Object.keys(body).length === 1) return refuse('в post.json нет полей, которые можно поменять');
  if (creating && (!body.title || !(body.summary || body.description))) return refuse('у нового поста нужны title и summary');
  const response = await fetch(`${config.server}/api/agent/post`, { method: 'POST', headers: authHeaders, body: JSON.stringify(body) }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.project?.id) return refuse(data.error || 'сайт не ответил');
  if (data.created || data.linked) emitter.madePost = data.project.id;
  emitter.push({ kind: 'update', post: true, ...(data.created ? { created: true } : { edited: true }), ...(data.linked ? { linked: true } : {}), title: data.project.title || '', projectId: data.project.id });
  return { ok: true, output: `Пост «${data.project.title || ''}» ${data.created ? 'опубликован в ленте' : data.linked ? 'связан с папкой и изменён' : 'изменён'} (id ${data.project.id})` };
}

// The AI left .prostim/github.json: save a version, push, make a repository on the owner's GitHub, turn on
// Pages and make them the post's web demo. The site does the short steps (the token, the repository, Pages);
// the push runs here, so a big project is not cut off by a request that waits too long.
async function publishAiGithub(command, workspace, emitter) {
  const taken = await takeAiFile(workspace, GITHUB_FILE);
  if (!taken) return;
  if (taken.error) return emitter.push({ kind: 'notice', text: `GitHub: ${taken.error}` });
  return publishGithub(command, workspace, emitter, taken.spec);
}

// Git and GitHub from .prostim/github.json or from the tool dotop_github.
async function publishGithub(command, workspace, emitter, spec, fromTool = false) {
  const refuse = text => { if (!fromTool) emitter.push({ kind: 'notice', text: `GitHub: ${text}` }); return { ok: false, output: text }; };
  const github = command.github || {};
  if (!github.actions) return refuse('из этой задачи dotop ничего не отправляет');
  const asked = value => (value === true ? {} : value && typeof value === 'object' && !Array.isArray(value) ? value : null);
  const create = asked(spec.create);
  const pages = asked(spec.pages);
  const message = String(typeof spec.commit === 'string' ? spec.commit : typeof spec.message === 'string' ? spec.message : '').trim().slice(0, 200);
  // The folder's own origin, as git has it (an SSH address or a path the site never sees counts too). With none,
  // putting it on GitHub means a new repository: public, named after the folder unless the AI named it.
  const origin = (await run('git', ['remote', 'get-url', 'origin'], { cwd: workspace.dir, timeout: 5000 })).stdout.trim();
  const making = !origin && (create || spec.push || pages || spec.demo) ? (create || {}) : null;
  const push = Boolean(making || spec.push);
  const site = async (step, body = {}) => {
    const response = await fetch(`${config.server}/api/agent/github/${step}`, { method: 'POST', headers: authHeaders, body: JSON.stringify({ taskId: command.taskId, ...body }) }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'сайт не ответил');
    return data;
  };
  const done = { kind: 'github' };
  try {
    let result = null;
    if (making) {
      const access = await site('access');
      const { repo } = await site('repo', { name: String(making.name || ''), private: making.private === true, description: String(making.description || '') });
      Object.assign(done, { created: true, url: repo.url, fullName: repo.fullName, private: repo.private });
      result = await gitSync(workspace, { action: 'publish', url: repo.cloneUrl, token: access.token, identity: access.identity, message: message || 'Первая версия из dotop' });
    } else if (push) {
      // GitHub's token only for github.com over https; SSH and other hosts use this computer's own sign-in.
      const access = /^https:\/\/([^@/]+@)?github\.com\//i.test(origin) ? await site('access') : null;
      result = await gitSync(workspace, { action: 'push', token: access?.token || '', identity: access?.identity || github.identity, message });
    } else if (message || spec.commit !== undefined) {
      result = await gitSync(workspace, { action: 'commit', identity: github.identity, message });
    }
    if (result) {
      Object.assign(done, { committed: Boolean(result.committed), pushed: Boolean(result.pushed) });
      if (result.ok === false) {
        if (done.created) emitter.push(done);
        return refuse(result.error);
      }
    }
    if (pages || spec.demo === true) {
      const turned = await site('pages', { ...(pages && ['/', '/docs'].includes(pages.path) ? { path: pages.path } : {}), demo: spec.demo === true });
      Object.assign(done, { pages: turned.url, demo: Boolean(turned.projectId), projectId: turned.projectId || '' });
    }
    if (!done.url && (github.repo || result?.remote)) done.url = github.repo || result.remote;
    if (done.url && !done.fullName) done.fullName = done.url.replace(/^https:\/\/(github\.com\/)?/, '');
    emitter.push(done);
    return { ok: true, output: [done.created ? `Создан репозиторий ${done.fullName}` : '', done.committed ? 'коммит сохранён' : '', done.pushed ? 'изменения отправлены' : '', done.pages ? `GitHub Pages: ${done.pages}` : '', done.demo ? 'адрес стал веб-демо поста' : ''].filter(Boolean).join(', ') || 'Нечего сохранять: изменений нет' };
  } catch (error) {
    if (done.created) emitter.push(done);
    return refuse(error.message);
  }
}

/* dotop's own tools for the AI of a task: the post of the folder and what players wrote under it, publishing an
   update or the post right away, git and GitHub, a picture for the chat, a question to the person. Claude Code
   and Codex get them from the MCP server «dotop» (serveMcp → the agent's loopback host), the agent's own loop as
   its own tools. Each tool keeps to the task's mode; the answer of a call says what came out, so the AI can fix
   a refused update and call again instead of finding out after the task. */

const string = { type: 'string' };
const strings = { type: 'array', items: string };
function dotopTools(task) {
  const { command, workspace, mode, emitter } = task;
  const writes = mode !== 'read';
  const list = [];
  const add = (name, description, properties, required, run) => list.push({ name, description, schema: { type: 'object', properties, required }, run });
  const blocks = { type: 'array', items: { type: 'object' }, description: 'блоки страницы, как в заметке dotop' };
  if (command.project) {
    add('dotop_post', 'Пост этой папки в ленте dotop сейчас: название, описание, оформление, страница блоками, последние обновления с id. Смотри перед тем, как писать обновление или менять страницу.', {}, [], () => siteProject(command, 'none'));
    add('dotop_feedback', 'Отзывы и комментарии игроков под постом: кто и что написал, вид (баг, идея, вопрос), разбор ИИ, решён ли. По умолчанию только нерешённые; all=true — все. Бери отсюда, что исправить.', { all: { type: 'boolean' }, limit: { type: 'integer' } }, [], args => siteProject(command, args.all === true ? 'all' : 'open', args.limit));
  }
  if (writes && (command.project || command.newPost)) {
    add('dotop_publish_update', 'Опубликовать обновление в посте сейчас — то же, что .prostim/update.json, поля те же (id — переписать своё обновление). Подписчики получат уведомление. Ответ скажет, что вышло.', { title: string, kind: { type: 'string', enum: ['patch', 'small', 'regular', 'major', 'news'] }, version: string, text: string, blocks, capsule: { type: 'string', description: 'файл картинки в папке проекта' }, id: string, post: { type: 'string', description: 'id поста человека, если папка ещё не связана' } }, ['title'], args => publishUpdate(command, workspace, emitter, args, true));
    add('dotop_edit_post', command.project ? 'Изменить пост этой папки сейчас — то же, что .prostim/post.json: название, описание, theme (цвета, шрифт), cover (файлы картинок карточки), page (страница блоками, заменяется целиком). Пиши только то, что меняешь.' : 'Сделать пост этой папки в ленте dotop сейчас — то же, что .prostim/post.json (или связать папку с постом человека через post). Нужны title и summary.', { title: string, summary: string, description: string, theme: { type: 'object', description: '{"bg":"#rrggbb","accent":"#rrggbb","font":"display"}' }, cover: strings, page: blocks, post: string, ...(command.project ? {} : { category: string, tags: strings, links: strings, demo: string, stage: string, platforms: strings, pricing: string, madeWith: strings }) }, [], args => publishPost(command, workspace, emitter, args, true));
  }
  if (writes && command.github?.actions) add('dotop_github', 'Git и GitHub сейчас — то же, что .prostim/github.json: commit — сохранить версию с сообщением, push — отправить, create — новый репозиторий ({} или {"name":…,"private":false}), pages — включить GitHub Pages ({} или {"path":"/docs"}), demo — сделать Pages веб-демо поста.', { commit: string, push: { type: 'boolean' }, create: { type: 'object' }, pages: { type: 'object' }, demo: { type: 'boolean' } }, [], args => publishGithub(command, workspace, emitter, args, true));
  add('dotop_show_image', 'Показать человеку в чате картинку из папки проекта: скриншот, макет, график. PNG, JPEG, WebP или GIF до 8 МБ.', { path: string }, ['path'], args => showImage(task, args));
  add('dotop_preview', 'Дать человеку открыть проект в браузере — с телефона тоже: веб-сервер проекта на порту этого компьютера (port) или файлы папки как сайт (без port; path — страница, например game/index.html). Сервер запусти так, чтобы он жил и после задачи: nohup npm run dev > .prostim/dev.log 2>&1 &. В чате появится кнопка «Открыть превью». Пути в проекте лучше относительные: превью живёт по адресу /preview/…/.', { port: { type: 'integer' }, path: string }, [], args => previewTool(task, args));
  if (task.ask) add('dotop_ask', 'Спросить человека на сайте, когда без его решения не обойтись: какой путь выбрать, чего он хочет. Дай 2–4 коротких варианта; он может ответить и своими словами. Ждёт ответа.', { question: string, options: strings }, ['question'], args => askQuestion(command, emitter, args));
  return list;
}

// A short line for the step in the chat: what the call is about.
const dotopLine = args => clip(String(args?.title || args?.path || args?.commit || args?.question || ''), 200);

// The post of the folder and its comments, as the site gives them to the task's computer.
async function siteProject(command, comments, limit) {
  const query = new URLSearchParams({ comments, ...(Number(limit) > 0 ? { limit: String(Math.min(100, Number(limit))) } : {}) });
  const response = await fetch(`${config.server}/api/agent/tasks/${encodeURIComponent(command.taskId)}/project?${query}`, { headers: authHeaders, signal: AbortSignal.timeout(20000) }).catch(error => ({ ok: false, json: async () => ({ error: error.message }) }));
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return { ok: false, output: data.error || 'сайт не ответил' };
  return { ok: true, output: JSON.stringify(comments === 'none' ? data.project : { total: data.total, comments: data.comments }, null, 1) };
}

async function showImage(task, args) {
  const file = await toolPath(task.workspace.dir, String(args.path || ''));
  const bytes = await fs.readFile(file).catch(() => null);
  if (!bytes) return { ok: false, output: `Нет файла ${args.path}` };
  if (!shotType(bytes)) return { ok: false, output: 'Это не PNG, JPEG, WebP или GIF' };
  if (bytes.length > SHOT_LIMIT) return { ok: false, output: 'Картинка больше 8 МБ' };
  return await sendShot(task.command, task.emitter, bytes, path.basename(file)) ? { ok: true, output: 'Картинка в чате' } : { ok: false, output: 'Не удалось показать картинку' };
}

async function previewTool(task, args) {
  const port = Number(args.port) || 0;
  if (port && (!Number.isInteger(port) || port < 1024 || port > 65535)) return { ok: false, output: 'Порт — число от 1024 до 65535' };
  const page = String(args.path || '').replace(/^\/+/, '').slice(0, 300);
  if (port) {
    const answer = await fetch(`http://127.0.0.1:${port}/${page}`, { signal: AbortSignal.timeout(4000), redirect: 'manual' }).catch(() => null);
    if (!answer) return { ok: false, output: `На порту ${port} никто не отвечает — запусти сервер проекта (в фоне) и проверь его` };
  } else if (!existsSync(path.join(task.workspace.dir, page || 'index.html')) && !existsSync(path.join(task.workspace.dir, page, 'index.html'))) return { ok: false, output: `В папке нет ${page || 'index.html'} — укажи страницу в path` };
  task.emitter.push({ kind: 'preview', port, path: page });
  return { ok: true, output: 'В чате появилась кнопка «Открыть превью»: человек откроет проект у себя в браузере' };
}

async function askQuestion(command, emitter, args) {
  const question = String(args.question || '').trim();
  if (!question) return { ok: false, output: 'Пустой вопрос' };
  const options = (Array.isArray(args.options) ? args.options : []).map(String).filter(Boolean).slice(0, 4);
  const answer = await askPerson(command.taskId, emitter, { kind: 'question', questions: cleanQuestions([{ question, options }]) });
  if (answer.cancelled) return { ok: false, output: 'Задача остановлена' };
  const said = Object.values(answer.answers || {}).join('; ');
  return said ? { ok: true, output: `Ответ человека: ${said}` } : { ok: false, output: 'Человек не ответил — реши сам и скажи, что выбрал' };
}

async function runDotopTool(task, name, args) {
  const tool = dotopTools(task).find(item => item.name === name);
  if (!tool) return { ok: false, output: `Инструмента ${name} нет в этой задаче` };
  try { return await tool.run(args && typeof args === 'object' ? args : {}); } catch (error) { return { ok: false, output: error.message }; }
}

// The loopback host of the MCP server «dotop»: the tools of a running task, by the key only it was given.
const mcpTasks = new Map();
let mcpHost = null;
function startMcpHost() {
  mcpHost ||= new Promise(resolve => {
    const server = http.createServer(async (request, response) => {
      const reply = (status, data) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
      const task = mcpTasks.get(String(request.headers['x-dotop-key'] || ''));
      if (request.method !== 'POST' || !task) return reply(403, { error: 'Задача уже закончилась' });
      let raw = '';
      for await (const chunk of request) { raw += chunk; if (raw.length > 4 * 1024 * 1024) return reply(413, { error: 'Слишком большой запрос' }); }
      let body = {};
      try { body = JSON.parse(raw || '{}') || {}; } catch {}
      if (request.url === '/tools') return reply(200, { tools: dotopTools(task).map(tool => ({ name: tool.name, description: tool.description, inputSchema: tool.schema })) });
      if (request.url === '/call') {
        const result = await runDotopTool(task, String(body.name || ''), body.arguments);
        return reply(200, { text: result.output, isError: !result.ok });
      }
      reply(404, { error: 'Нет такого пути' });
    });
    server.on('error', () => resolve(''));
    server.listen(0, '127.0.0.1', () => { server.unref(); resolve(`http://127.0.0.1:${server.address().port}`); });
  });
  return mcpHost;
}

// A task's place on the host: the address and key its MCP server gets, and the end of it when the task ends.
async function openMcp(task) {
  const url = await startMcpHost();
  if (!url) return null;
  const key = randomUUID();
  mcpTasks.set(key, task);
  return { url, key, close: () => mcpTasks.delete(key) };
}

const agentFile = () => (process.argv[1] ? path.resolve(process.argv[1]) : '');
// How Claude Code (--mcp-config) and Codex (-c mcp_servers…) start the server: this same file with --mcp.
const claudeMcpArgs = mcp => ['--mcp-config', JSON.stringify({ mcpServers: { dotop: { type: 'stdio', command: process.execPath, args: [agentFile(), '--mcp'], env: { DOTOP_MCP: mcp.url, DOTOP_MCP_KEY: mcp.key } } } }), '--allowedTools', 'mcp__dotop'];
// Codex 0.174+ would ask a human before each MCP call when its settings say so, and «codex exec» turns such a
// question down: dotop's tools are approved (they keep to the task's mode themselves). Older ones do not know the key.
const codexMcpArgs = (mcp, version) => [
  ...(newer(version, '0.173.99') ? ['-c', 'mcp_servers.dotop.default_tools_approval_mode="approve"'] : []),
  '-c', `mcp_servers.dotop.command=${JSON.stringify(process.execPath)}`,
  '-c', `mcp_servers.dotop.args=[${JSON.stringify(agentFile())},"--mcp"]`,
  '-c', `mcp_servers.dotop.env={DOTOP_MCP=${JSON.stringify(mcp.url)},DOTOP_MCP_KEY=${JSON.stringify(mcp.key)}}`,
  // A question to the person may wait a long time.
  '-c', 'mcp_servers.dotop.tool_timeout_sec=3600'
];
const DOTOP_TOOLS_NOTE = 'Инструменты dotop. У тебя есть инструменты dotop_* (MCP-сервер «dotop»): пост папки (dotop_post), отзывы игроков (dotop_feedback), публикация обновления (dotop_publish_update), правка или создание поста (dotop_edit_post), git и GitHub (dotop_github), картинка в чат (dotop_show_image) — какие из них есть, зависит от задачи. Публикуй ими сразу, а не файлами .prostim/*.json: человек видит результат в чате, а если сайт что-то не принял, ты узнаешь причину в ответе и исправишь. Файлы — запасной путь, когда инструментов нет.';

/* The agent's own loop: a chat model through the OpenAI Chat Completions API — DeepSeek, Gemini, a model of
   one's own or one running on this computer (Ollama, LM Studio) — reads, searches and edits the project with
   tools the agent runs here. Nothing has to be installed: the agent is the program. The conversation of a chat
   is kept in .prostim/chats, so the next task of the same chat goes on from it. */


// Models on this computer: Ollama and LM Studio answer on their usual ports; an address given with
// --model-api is asked the same way. Each one is an engine of its own.
async function localModels(base, key = '') {
  try {
    const answer = await fetch(`${base}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(2500) });
    if (!answer.ok) return null;
    const data = await answer.json();
    return (Array.isArray(data?.data) ? data.data : []).map(item => String(item?.id || '')).filter(id => API_MODEL.test(id) && !/embed/i.test(id)).slice(0, 24).map(id => ({ id, name: id, note: '' }));
  } catch { return null; }
}

async function apiEngines() {
  const list = [];
  // The cloud of dotop: the site decides per person whether each one works (its key or one's own).
  for (const provider of Object.keys(CHAT_PROVIDER_NAMES)) list.push({ id: `cloud-${provider}`, label: `Облако dotop · ${CHAT_PROVIDER_NAMES[provider]}`, bin: '', version: VERSION, ok: true, note: '' });
  if (IS_BOX) return list;
  const local = [
    { id: 'ollama', label: 'Ollama · на этом компьютере', base: process.env.OLLAMA_HOST ? `${String(process.env.OLLAMA_HOST).replace(/\/+$/, '').replace(/^(?!https?:)/, 'http://')}/v1` : 'http://127.0.0.1:11434/v1' },
    { id: 'lmstudio', label: 'LM Studio · на этом компьютере', base: 'http://127.0.0.1:1234/v1' }
  ];
  for (const item of local) {
    const models = await localModels(item.base);
    if (models?.length) list.push({ ...item, version: '', ok: true, note: '', models, model: models[0].id });
  }
  if (config.api?.base) {
    const models = await localModels(config.api.base, config.api.key);
    const named = config.api.model && !models?.some(item => item.id === config.api.model) ? [{ id: config.api.model, name: config.api.model, note: '' }] : [];
    const all = [...named, ...(models || [])];
    list.push({ id: 'api', label: `${config.api.name || hostName(config.api.base)} · своя модель`, base: config.api.base, key: config.api.key || '', version: '', ok: all.length > 0, note: all.length ? '' : `Модель по адресу ${config.api.base} не ответила — запущена ли она?`, models: all, model: config.api.model || all[0]?.id || '' });
  }
  return list;
}

function hostName(base) { try { return new URL(base).host; } catch { return 'API'; } }

// The tools the model may call. Which of them it gets depends on the mode of the task.
// Commands with the person's approval in «Правки»: only where the computer allows commands at all (--allow full).
const askedCommands = mode => mode === 'edit' && config.allow === 'full';

function apiTools(mode, { helpers = true, ask = false, dotop = [] } = {}) {
  const tool = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
  const tools = [
    tool('list_files', 'Список файлов и папок проекта (без node_modules, .git и сборок). path — папка внутри проекта, по умолчанию корень.', { path: { type: 'string' } }),
    tool('read_file', 'Прочитать текстовый файл проекта с номерами строк. offset — с какой строки (с 1), limit — сколько строк (до 2000).', { path: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' } }, ['path']),
    tool('search', 'Найти строки по регулярному выражению во всех текстовых файлах проекта. path — папка, glob — например *.js.', { pattern: { type: 'string' }, path: { type: 'string' }, glob: { type: 'string' } }, ['pattern'])
  ];
  if (mode !== 'read') {
    tools.push(tool('write_file', 'Создать файл или переписать его целиком.', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']));
    tools.push(tool('edit_file', 'Заменить в файле точный фрагмент old_text на new_text. old_text должен встречаться в файле один раз (или задай replace_all).', { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' }, replace_all: { type: 'boolean' } }, ['path', 'old_text', 'new_text']));
  }
  if (mode === 'full' || (ask && askedCommands(mode))) tools.push(tool('run_command', `Выполнить команду в терминале в папке проекта (сборка, тесты, git, установка пакетов). timeout_seconds — до 600.${mode === 'full' ? '' : ' Каждую команду сначала разрешает человек: запускай только нужные.'}`, { command: { type: 'string' }, description: { type: 'string', description: 'Коротко: зачем эта команда' }, timeout_seconds: { type: 'integer' } }, ['command']));
  if (ask) tools.push(tool('ask_user', 'Спросить человека, когда без его решения не обойтись: какой из путей выбрать, чего он хочет. Дай 2–4 коротких варианта; он может ответить и своими словами. Не спрашивай то, что можно узнать из проекта.', { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } }, ['question']));
  // Reading the web only where the task may change things: in «Анализ» a page address must not carry the project out.
  if (ask && mode !== 'read') tools.push(tool('web_fetch', 'Открыть страницу в интернете и прочитать её текст: документацию, README библиотеки, ответ API. Только GET.', { url: { type: 'string' } }, ['url']));
  if (ask) tools.push(tool('todo', 'План задачи, который человек видит в чате: список шагов со статусами pending, in_progress, completed. Присылай весь список заново, когда шаг меняется. Нужен для задач из трёх шагов и больше.', { items: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } }, required: ['text', 'status'] } } }, ['items']));
  if (helpers) tools.push(tool('task', 'Поручить исследование помощнику: он сам изучит проект (только чтение: list_files, read_file, search) и вернёт короткий отчёт. Хорош для поиска по большому проекту и для нескольких независимых вопросов: вызови task несколько раз в одном ответе — помощники работают одновременно.', { description: { type: 'string', description: '3–6 слов: что выяснить' }, prompt: { type: 'string', description: 'Подробное задание: что найти и что вернуть в отчёте' } }, ['description', 'prompt']));
  for (const item of dotop) tools.push(tool(item.name, item.description, item.schema.properties, item.schema.required));
  return tools;
}

// The project's own rules for the AI (AGENTS.md, CLAUDE.md), as Claude Code and Codex read them themselves.
async function projectGuide(dir) {
  const parts = [];
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    const text = await fs.readFile(path.join(dir, name), 'utf8').catch(() => '');
    if (text.trim()) parts.push(`${name}:\n${clip(text.trim(), 12000)}`);
  }
  return parts.length ? `Правила этого проекта из его файлов — следуй им:\n\n${parts.join('\n\n')}` : '';
}

function apiSystem(command, workspace, mode, { guide = '', dotop = false } = {}) {
  const rules = {
    read: 'Режим «Анализ»: только читай и объясняй, ничего не меняй — инструментов правки у тебя нет. Предложи план правок.',
    edit: askedCommands(mode) ? 'Режим «Правки»: можно читать и менять файлы; команды (run_command) — только с разрешения человека, каждую он подтверждает на сайте.' : 'Режим «Правки»: можно читать и менять файлы, команды запускать нельзя.',
    full: 'Режим «Полный доступ»: можно менять файлы и запускать команды.'
  }[mode];
  return [
    `Ты — ИИ-разработчик dotop. Работаешь в папке проекта «${workspace.name}» на устройстве пользователя через инструменты: list_files, read_file, search${mode !== 'read' ? ', write_file, edit_file' : ''}${mode === 'full' || askedCommands(mode) ? ', run_command' : ''}, task, ask_user. Пути — относительно корня проекта. task поручает исследование помощнику; несколько task в одном ответе работают одновременно — так быстрее изучить большой проект. ask_user — вопрос человеку, когда без его решения не обойтись.`,
    rules,
    'Сначала разберись в проекте (list_files, search, read_file), потом делай. Правь точечно через edit_file, файл целиком переписывай только когда он новый или маленький. Не выдумывай содержимое файлов — читай их. В конце коротко напиши, что сделал и что проверить. Отвечай на языке пользователя.',
    ...(mode !== 'read' ? ['Когда нужна документация или чужой код из интернета — открой страницу через web_fetch. Задачу из трёх шагов и больше начни с плана (todo) и отмечай шаги по ходу.'] : []),
    guide,
    systemNote(command),
    dotop ? DOTOP_TOOLS_NOTE : ''
  ].filter(Boolean).join('\n\n');
}

// A page of the web as plain text for the model: no scripts and styles, links kept with their address.
function htmlText(html) {
  const entity = code => { try { return String.fromCodePoint(code); } catch { return ''; } };
  return String(html)
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*\bhref="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `${text} (${href})`)
    .replace(/<(br|hr|\/p|\/div|\/li|\/h[1-6]|\/tr|\/pre|li|h[1-6]|pre|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => entity(Number(code))).replace(/&#x([\da-f]+);/gi, (_, code) => entity(parseInt(code, 16))).replace(/&amp;/g, '&')
    .replace(/[ \t\f\v\r]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// A path of the project for the model's tools: inside the folder, never into .git; a new file's folders are
// made when it is written.
async function toolPath(root, relative, forWrite = false) {
  if (typeof relative !== 'string' || relative.includes('\0')) throw new Error('Неверный путь');
  const realRoot = await fs.realpath(root);
  const target = path.resolve(realRoot, relative || '.');
  if (!isInside(realRoot, target)) throw new Error('Путь вне папки проекта');
  if (path.relative(realRoot, target).split(path.sep)[0] === '.git') throw new Error('Папка .git закрыта');
  // The nearest folder that exists must be inside too: a link must not lead out.
  let probe = target;
  while (!existsSync(probe) && probe !== realRoot) probe = path.dirname(probe);
  const real = await fs.realpath(probe);
  if (!isInside(realRoot, real)) throw new Error('Ссылка ведёт вне папки проекта');
  if (forWrite) await fs.mkdir(path.dirname(target), { recursive: true });
  return target;
}

const globRegex = glob => new RegExp(`^${String(glob).split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');

async function runApiTool(call, workspace, mode, emitter, command, context = null) {
  let args = {};
  try { args = JSON.parse(call.function?.arguments || '{}') || {}; } catch { return { ok: false, output: 'Аргументы инструмента — не JSON' }; }
  const name = call.function?.name;
  const root = workspace.dir;
  const id = call.id;
  // Each call shows as one step of the chat; a call that failed before it showed still gets its line.
  let shown = false;
  const show = event => { shown = true; emitter.push(event); };
  try {
    if (name === 'list_files') {
      const dir = await toolPath(root, args.path || '.');
      show({ kind: 'tool', id, tool: 'read', path: relativeTo(root, dir) });
      const { entries, truncated } = await walk(dir);
      const lines = entries.slice(0, 400).map(entry => `${entry.path}${entry.dir ? '/' : ''}`);
      return { ok: true, output: `${lines.join('\n') || '(пусто)'}${truncated || entries.length > 400 ? '\n… список обрезан' : ''}` };
    }
    if (name === 'read_file') {
      const file = await toolPath(root, String(args.path || ''));
      show({ kind: 'tool', id, tool: 'read', path: relativeTo(root, file) });
      const stats = await fs.stat(file);
      if (!stats.isFile()) return { ok: false, output: 'Это не файл' };
      if (stats.size > 2 * 1024 * 1024) return { ok: false, output: `Файл ${Math.round(stats.size / 1024)} КБ — слишком большой, ищи в нём через search` };
      const buffer = await fs.readFile(file);
      if (buffer.subarray(0, 8000).includes(0)) return { ok: false, output: 'Двоичный файл — прочитать как текст нельзя' };
      const lines = buffer.toString('utf8').split('\n');
      const start = Math.max(1, Number(args.offset) || 1);
      const count = Math.min(2000, Math.max(1, Number(args.limit) || 2000));
      const slice = lines.slice(start - 1, start - 1 + count).map((line, index) => `${start + index}\t${line.length > 2000 ? `${line.slice(0, 2000)}…` : line}`);
      return { ok: true, output: `${slice.join('\n')}${start - 1 + count < lines.length ? `\n… ещё ${lines.length - (start - 1 + count)} строк (offset=${start + count})` : ''}` };
    }
    if (name === 'search') {
      const dir = await toolPath(root, args.path || '.');
      show({ kind: 'tool', id, tool: 'search', text: String(args.pattern || ''), path: relativeTo(root, dir) });
      let pattern;
      try { pattern = new RegExp(String(args.pattern || ''), 'i'); } catch (error) { return { ok: false, output: `Неверное выражение: ${error.message}` }; }
      const only = args.glob ? globRegex(args.glob) : null;
      const { entries } = await walk(dir);
      const found = [];
      for (const entry of entries) {
        if (entry.dir || entry.size > 1024 * 1024 || (only && !only.test(path.basename(entry.path)))) continue;
        const buffer = await fs.readFile(path.join(dir, entry.path)).catch(() => null);
        if (!buffer || buffer.subarray(0, 8000).includes(0)) continue;
        const lines = buffer.toString('utf8').split('\n');
        for (let index = 0; index < lines.length && found.length < 100; index += 1) if (pattern.test(lines[index])) found.push(`${path.join(relativeTo(root, dir) === '.' ? '' : relativeTo(root, dir), entry.path)}:${index + 1}: ${lines[index].trim().slice(0, 300)}`);
        if (found.length >= 100) break;
      }
      return { ok: true, output: found.length ? `${found.join('\n')}${found.length >= 100 ? '\n… показаны первые 100' : ''}` : 'Ничего не найдено' };
    }
    if (name === 'write_file' && mode !== 'read') {
      const file = await toolPath(root, String(args.path || ''), true);
      const content = String(args.content ?? '');
      const before = await fs.readFile(file, 'utf8').catch(() => null);
      show({ kind: 'tool', id, tool: before === null ? 'write' : 'edit', path: relativeTo(root, file), diff: before === null ? content.split('\n').slice(0, 40).map(text => ({ type: '+', text: clip(text, 300) })) : lineDiff(before, content) });
      await fs.writeFile(file, content);
      return { ok: true, output: `${before === null ? 'Создан' : 'Переписан'} ${relativeTo(root, file)} (${content.split('\n').length} строк)` };
    }
    if (name === 'edit_file' && mode !== 'read') {
      const file = await toolPath(root, String(args.path || ''));
      const text = await fs.readFile(file, 'utf8');
      const oldText = String(args.old_text ?? '');
      const newText = String(args.new_text ?? '');
      if (!oldText) return { ok: false, output: 'old_text пустой — чтобы создать файл, используй write_file' };
      const count = text.split(oldText).length - 1;
      if (!count) return { ok: false, output: 'old_text не найден в файле — прочитай файл и скопируй фрагмент точно, с отступами' };
      if (count > 1 && !args.replace_all) return { ok: false, output: `old_text встречается ${count} раз — добавь строки вокруг, чтобы он стал уникальным, или задай replace_all` };
      show({ kind: 'tool', id, tool: 'edit', path: relativeTo(root, file), diff: lineDiff(oldText, newText) });
      await fs.writeFile(file, args.replace_all ? text.split(oldText).join(newText) : text.replace(oldText, () => newText));
      return { ok: true, output: `Изменён ${relativeTo(root, file)}${count > 1 ? ` (${count} мест)` : ''}` };
    }
    if (name === 'web_fetch' && context?.ask && mode !== 'read') {
      const url = String(args.url || '').trim();
      if (!/^https?:\/\/\S+$/i.test(url)) return { ok: false, output: 'Нужен адрес http:// или https://' };
      show({ kind: 'tool', id, tool: 'web', text: clip(url, 300) });
      const response = await fetch(url, { headers: { 'User-Agent': `Mozilla/5.0 (compatible; dotop-agent/${VERSION})`, Accept: 'text/html,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
      const type = response.headers.get('content-type') || '';
      if (type && !/text|json|xml|javascript|markdown/i.test(type)) return { ok: false, output: `${response.status} · ${type} — это не текст` };
      if (Number(response.headers.get('content-length')) > 10 * 1024 * 1024) return { ok: false, output: 'Страница больше 10 МБ' };
      const raw = (await response.text()).slice(0, 3 * 1024 * 1024);
      const text = /html/i.test(type) || /^\s*<(!doctype|html)/i.test(raw) ? htmlText(raw) : raw;
      return { ok: response.ok, output: `${response.status} ${response.url || url}\n\n${clip(text, API_OUTPUT - 300)}` };
    }
    if (name === 'todo' && context?.ask) {
      const todos = (Array.isArray(args.items) ? args.items : []).slice(0, 30).map(item => ({ text: clip(String(item?.text || item?.content || ''), 200), status: ['pending', 'in_progress', 'completed'].includes(item?.status) ? item.status : 'pending' })).filter(item => item.text);
      if (!todos.length) return { ok: false, output: 'Пустой план' };
      show({ kind: 'tool', id, tool: 'plan', todos });
      return { ok: true, output: 'План обновлён — человек видит его в чате' };
    }
    const own = context?.dotop?.find(tool => tool.name === name);
    if (own) {
      show({ kind: 'tool', id, tool: 'dotop', name, text: dotopLine(args) });
      return await own.run(args);
    }
    if (name === 'task' && context) {
      show({ kind: 'tool', id, tool: 'agent', text: clip(String(args.description || args.prompt || ''), 200) });
      return await runHelper(call, args, workspace, emitter, command, context);
    }
    if (name === 'ask_user' && context?.ask) {
      const question = String(args.question || '').trim();
      if (!question) return { ok: false, output: 'Пустой вопрос' };
      const options = (Array.isArray(args.options) ? args.options : []).map(String).filter(Boolean).slice(0, 4);
      const answer = await askPerson(command.taskId, emitter, { kind: 'question', questions: cleanQuestions([{ question, options }]) });
      if (answer.cancelled) return { ok: false, output: 'Задача остановлена' };
      const said = Object.values(answer.answers || {}).join('; ');
      return said ? { ok: true, output: `Ответ человека: ${said}` } : { ok: false, output: 'Человек не ответил — реши сам и скажи, что выбрал' };
    }
    if (name === 'run_command' && (mode === 'full' || (context?.ask && askedCommands(mode)))) {
      const line = String(args.command || '').trim();
      if (!line) return { ok: false, output: 'Пустая команда' };
      if (mode !== 'full') {
        const verdict = await approveTool(command, emitter, 'run_command', { command: line, description: args.description }, context.always);
        if (!verdict.allow) return { ok: false, output: `Не запущено: ${verdict.text}` };
      }
      show({ kind: 'tool', id, tool: 'bash', command: clip(line, 1500), ...(args.description ? { text: clip(String(args.description), 300) } : {}) });
      return await shellRun(line, root, Math.min(600, Math.max(5, Number(args.timeout_seconds) || 120)) * 1000, command.taskId);
    }
    return { ok: false, output: `Инструмент ${name} недоступен в режиме «${mode}»` };
  } catch (error) {
    if (!shown) show({ kind: 'tool', id, tool: 'other', name: name || 'tool', text: clip(JSON.stringify(args), 300) });
    return { ok: false, output: error.message };
  }
}

// A command of the model in the shell of this system, in the project folder; stopping the task stops it too.
function shellRun(line, cwd, timeout, taskId) {
  return new Promise(resolve => {
    const windows = process.platform === 'win32';
    const shell = windows ? (process.env.ComSpec || 'cmd.exe') : existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
    const child = spawn(shell, windows ? ['/d', '/s', '/c', line] : ['-lc', line], { cwd, env: { ...process.env, PROSTIM_AGENT: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    const add = chunk => { output = (output + chunk.toString('utf8')).slice(-40000); };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => { output += `\n… команда шла дольше ${Math.round(timeout / 1000)} с и остановлена`; child.kill('SIGTERM'); }, timeout);
    const entry = tasks.get(taskId);
    const previous = entry?.cancel;
    if (entry) entry.cancel = () => { previous?.(); child.kill('SIGTERM'); };
    child.on('error', error => { clearTimeout(timer); resolve({ ok: false, output: error.message }); });
    child.on('close', code => { clearTimeout(timer); if (entry) entry.cancel = previous; resolve({ ok: code === 0, output: `${clip(output.trim(), API_OUTPUT) || '(нет вывода)'}\n[код выхода ${code}]` }); });
  });
}

/* The terminal of the site: the owner types a command, it runs here in the project folder (only where the computer
   allows commands without questions, --allow full) and its output goes back in pieces as it comes. Each folder
   keeps its own current folder between commands, so «cd» works as in a terminal. */
const terminals = new Map();
const termCwd = new Map();
const TERM_LIMIT = 2 * 1024 * 1024;
const stripAnsi = text => text.replace(/\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)|\u001b[@-Z\\-_]/g, '');
const shellQuote = text => `'${String(text).replace(/'/g, `'\\''`)}'`;

function startTerminal(workspace, command) {
  if (config.allow !== 'full') throw new Error('Терминал закрыт: агент запущен без --allow full');
  const runId = String(command.runId || '');
  const line = String(command.command || '').trim();
  if (!/^[\w-]{6,40}$/.test(runId) || !line) throw new Error('Пустая команда');
  if ([...terminals.values()].some(item => item.workspace === workspace.key)) throw new Error('Команда ещё идёт — дождись её или останови');
  const windows = process.platform === 'win32';
  let cwd = termCwd.get(workspace.key) || workspace.dir;
  if (!existsSync(cwd)) cwd = workspace.dir;
  const shell = windows ? (process.env.ComSpec || 'cmd.exe') : existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
  // After the command the shell writes where it stands into a file of its own: «cd» carries to the next command.
  const where = path.join(os.tmpdir(), `dotop-cwd-${runId}`);
  const script = windows ? line : `${line}\n__dotop_code=$?\npwd > ${shellQuote(where)}\nexit $__dotop_code`;
  const child = spawn(shell, windows ? ['/d', '/s', '/c', script] : ['-lc', script], { cwd, env: { ...process.env, PROSTIM_AGENT: '1', TERM: 'dumb', NO_COLOR: '1', FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !windows });
  let pending = '';
  let sent = 0;
  let timer = null;
  let sending = Promise.resolve();
  const post = body => { sending = sending.then(() => api(`/api/agent/terminal/${encodeURIComponent(runId)}`, body)).catch(() => {}); return sending; };
  // Pieces of up to 16 000 letters: the site takes up to 64 KB in one request.
  const flush = () => { clearTimeout(timer); timer = null; while (pending) { post({ chunk: pending.slice(0, 16000) }); pending = pending.slice(16000); } };
  let ended = false;
  const take = (chunk, decoder = null) => {
    if (ended || sent >= TERM_LIMIT) return;
    // A letter split between two pieces is put together by the stream's own decoder.
    const text = stripAnsi(decoder ? decoder.decode(chunk, { stream: true }) : chunk.toString('utf8'));
    sent += text.length;
    pending += sent >= TERM_LIMIT ? `${text}\n… вывода больше 2 МБ, дальше он не показывается\n` : text;
    if (pending.length > 16000) flush();
    else timer ||= setTimeout(flush, 150);
  };
  const out = new TextDecoder();
  const err = new TextDecoder();
  child.stdout.on('data', chunk => take(chunk, out));
  child.stderr.on('data', chunk => take(chunk, err));
  const stop = () => { try { if (windows) child.kill(); else process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); } };
  const limit = setTimeout(() => { take(Buffer.from('\n… команда шла дольше 30 минут и остановлена\n')); stop(); }, 30 * 60 * 1000);
  const finish = async code => {
    if (ended) return;
    // What the command printed last is still in the pipe for a moment.
    await new Promise(resolve => setTimeout(resolve, 120));
    ended = true;
    clearTimeout(limit);
    flush();
    terminals.delete(runId);
    const moved = (await fs.readFile(where, 'utf8').catch(() => '')).trim();
    await fs.rm(where, { force: true }).catch(() => {});
    if (moved && existsSync(moved)) termCwd.set(workspace.key, moved);
    post({ done: true, code: code ?? null, cwd: relativeTo(workspace.dir, termCwd.get(workspace.key) || workspace.dir) });
  };
  child.on('error', error => { take(Buffer.from(`${error.message}\n`)); finish(127); });
  // The shell's end is the command's end: a server it left running in the background («npm run dev &») keeps
  // going and keeps the pipe open, so «close» would never come.
  child.on('exit', finish);
  terminals.set(runId, { workspace: workspace.key, stop });
  return { started: true, cwd: relativeTo(workspace.dir, cwd) };
}

/* The preview of the site (/preview/<token>/…): the project's own web server on a port of this computer, or the
   folder's files as a site. The site sends each request of the page here; the answer's body goes up by itself
   (it may be a big picture or a sound), its status and headers come back as the reply. */
const PREVIEW_TYPES = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', cjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', map: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', wasm: 'application/wasm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', glb: 'model/gltf-binary', gltf: 'model/gltf+json', pck: 'application/octet-stream', data: 'application/octet-stream' };
const PREVIEW_LIMIT = 40 * 1024 * 1024;
const PREVIEW_HEADERS = ['content-type', 'location', 'content-disposition', 'last-modified', 'etag'];

async function previewAnswer(workspace, command) {
  const target = String(command.path || '/').startsWith('/') ? String(command.path || '/') : `/${command.path}`;
  const port = Number(command.port) || 0;
  if (port) {
    const asked = Object.fromEntries(Object.entries(command.headers && typeof command.headers === 'object' ? command.headers : {}).filter(([name, value]) => typeof value === 'string' && ['accept', 'accept-language', 'content-type', 'if-none-match', 'if-modified-since', 'x-requested-with'].includes(name)));
    const response = await fetch(`http://127.0.0.1:${port}${target}`, { method: String(command.method || 'GET'), headers: asked, body: command.body ? Buffer.from(String(command.body), 'base64') : undefined, redirect: 'manual', signal: AbortSignal.timeout(25000) })
      .catch(error => { throw new Error(error.cause?.code === 'ECONNREFUSED' ? `На порту ${port} этого компьютера никто не отвечает — сервер проекта не запущен` : error.message); });
    const headers = {};
    for (const name of PREVIEW_HEADERS) if (response.headers.get(name)) headers[name] = response.headers.get(name);
    if (Number(response.headers.get('content-length')) > PREVIEW_LIMIT) return { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' }, bytes: Buffer.from('Ответ больше 40 МБ — превью его не передаёт') };
    return { status: response.status, headers, bytes: Buffer.from(await response.arrayBuffer()) };
  }
  // The folder as a site: index.html for a folder; hidden files and folders (.git, .env, .prostim) stay closed.
  let pathname = '/';
  try { pathname = decodeURIComponent(new URL(target, 'http://preview').pathname); } catch {}
  const notFound = { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' }, bytes: Buffer.from(`Нет файла ${pathname}`) };
  if (pathname.split('/').some(part => part.startsWith('.'))) return notFound;
  let file;
  try { file = await resolveInside(workspace.dir, pathname.replace(/^\/+/, '') || '.'); } catch { return notFound; }
  let stats = await fs.stat(file).catch(() => null);
  if (stats?.isDirectory()) {
    if (!pathname.endsWith('/')) return { status: 301, headers: { location: `${pathname}/` }, bytes: Buffer.alloc(0) };
    file = path.join(file, 'index.html');
    stats = await fs.stat(file).catch(() => null);
  }
  if (!stats?.isFile()) return notFound;
  if (stats.size > PREVIEW_LIMIT) return { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' }, bytes: Buffer.from('Файл больше 40 МБ — превью его не передаёт') };
  return { status: 200, headers: { 'content-type': PREVIEW_TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream' }, bytes: await fs.readFile(file) };
}

async function servePreview(workspace, command) {
  const answer = await previewAnswer(workspace, command).catch(error => ({ status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' }, bytes: Buffer.from(error.message) }));
  const id = String(command.requestId || '');
  if (answer.bytes.length) {
    const sent = await fetch(`${config.server}/api/agent/preview/${encodeURIComponent(id)}`, { method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/octet-stream' }, body: answer.bytes }).catch(() => null);
    if (!sent?.ok) throw new Error('Не удалось передать ответ превью');
  }
  return { status: answer.status, headers: answer.headers, size: answer.bytes.length };
}

// One answer of the model, streamed: its text, its reasoning and its tool calls put together from the pieces.
async function apiTurn(target, body, signal, onText) {
  const response = await fetch(target.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(target.key ? { Authorization: `Bearer ${target.key}` } : {}), 'User-Agent': `prostim-agent/${VERSION}` }, body: JSON.stringify(body), signal });
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let message = raw;
    try { const data = JSON.parse(raw); message = data?.error?.message || data?.message || (Array.isArray(data) ? data[0]?.error?.message : '') || raw; } catch {}
    throw Object.assign(new Error(clip(message || `HTTP ${response.status}`, 2000)), { status: response.status });
  }
  const message = { role: 'assistant', content: '', tool_calls: [] };
  let reasoning = '';
  let usage = null;
  let finish = '';
  const take = chunk => {
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    const delta = choice.delta || choice.message || {};
    if (typeof delta.content === 'string') message.content += delta.content;
    if (typeof delta.reasoning_content === 'string') reasoning += delta.reasoning_content;
    else if (typeof delta.reasoning === 'string') reasoning += delta.reasoning;
    if (delta.content || delta.reasoning_content || delta.reasoning) onText?.(message.content, reasoning);
    for (const part of delta.tool_calls || []) {
      const at = Number.isInteger(part.index) ? part.index : message.tool_calls.length;
      const call = message.tool_calls[at] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name += part.function.name;
      if (part.function?.arguments) call.function.arguments += part.function.arguments;
      // Gemini signs its thoughts in tool calls and wants the signature back: other fields go along as they came.
      for (const [key, value] of Object.entries(part)) if (!['index', 'id', 'type', 'function'].includes(key)) call[key] = value;
    }
  };
  const type = response.headers.get('content-type') || '';
  if (!type.includes('text/event-stream')) take(await response.json());
  else {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try { take(JSON.parse(data)); } catch {}
      }
    }
  }
  message.tool_calls = message.tool_calls.filter(call => call.function.name).map((call, index) => ({ ...call, id: call.id || `call_${Date.now().toString(36)}_${index}` }));
  if (!message.tool_calls.length) delete message.tool_calls;
  if (!message.content) message.content = message.tool_calls ? null : '';
  return { message, reasoning, usage, finish };
}

const chatFile = (workspace, id) => path.join(workspace.dir, '.prostim', 'chats', `${id.replace(/[^\w-]/g, '')}.json`);

// Old tool outputs make way when the conversation grows too long: the model keeps the steps, not every byte.
function trimHistory(messages) {
  let size = JSON.stringify(messages).length;
  for (const message of messages) {
    if (size <= API_HISTORY) break;
    if (message.role === 'tool' && typeof message.content === 'string' && message.content.length > 400) {
      size -= message.content.length - 60;
      message.content = '[старый вывод инструмента скрыт, чтобы беседа поместилась — повтори вызов, если он нужен]';
    }
  }
  return messages;
}

// A long chat is not cut blindly: when it grows past API_COMPACT its beginning becomes a short account written by
// the same model, the last steps stay as they were (hiding old tool outputs, trimHistory, is the last resort).
const API_COMPACT = 240000;
async function compactHistory(messages, context, emitter) {
  if (JSON.stringify(messages).length <= API_COMPACT) return false;
  // The kept part starts at a message of the person or of the model, never at a tool's answer.
  let cut = Math.max(2, messages.length - 16);
  while (cut > 1 && messages[cut]?.role === 'tool') cut -= 1;
  const old = messages.slice(1, cut);
  if (cut <= 2 || JSON.stringify(old).length < 60000) return false;
  const story = old.map(message => {
    const calls = (message.tool_calls || []).map(call => `→ ${call.function?.name}(${clip(call.function?.arguments || '', 300)})`).join('\n');
    const text = typeof message.content === 'string' ? message.content : JSON.stringify(message.content ?? '');
    return `[${message.role}] ${clip(text, message.role === 'tool' ? 600 : 3000)}${calls ? `\n${calls}` : ''}`;
  }).join('\n\n');
  try {
    const { message, usage } = await apiTurn(context.target, { messages: [
      { role: 'system', content: 'Сожми историю работы ИИ-разработчика над проектом в краткое содержание для него самого: чего хочет человек, что уже сделано (какие файлы изменены и как), какие решения приняты, что осталось, важные детали (пути, имена, ошибки, ответы человека). Только факты, списком, до 400 слов.' },
      { role: 'user', content: clip(story, 150000) }
    ], stream: true, ...(context.model ? { model: context.model } : {}) }, context.signal);
    context.tokens += (Number(usage?.prompt_tokens) || 0) + (Number(usage?.completion_tokens) || 0);
    const summary = String(message.content || '').trim();
    if (!summary) return false;
    const rest = messages.slice(cut);
    const note = `Краткое содержание начала этой беседы (сжато, чтобы она поместилась):\n${summary}`;
    if (rest[0]?.role === 'user' && typeof rest[0].content === 'string') rest[0] = { ...rest[0], content: `${note}\n\n${rest[0].content}` };
    else rest.unshift({ role: 'user', content: note });
    messages.splice(1, messages.length - 1, ...rest);
    emitter.push({ kind: 'notice', text: 'Беседа стала длинной: ИИ сжал её начало в краткое содержание' });
    return true;
  } catch (error) {
    if (context.signal?.aborted) throw error;
    return false;
  }
}

// A helper of the model (the task tool): its own short conversation with the read-only tools. Its steps carry the
// call they belong to, so the site shows them inside it; its report goes back to the model that asked.
const HELPER_STEPS = 25;
async function runHelper(call, args, workspace, emitter, command, context) {
  const child = { push: event => emitter.push({ ...event, parent: call.id }), get cancelled() { return emitter.cancelled; } };
  const messages = [
    { role: 'system', content: `Ты — помощник ИИ-разработчика dotop в папке проекта «${workspace.name}». Тебе дали одно задание на исследование. Изучи проект инструментами list_files, search и read_file (только чтение, пути — от корня проекта) и верни короткий точный отчёт: что нашёл, в каких файлах и строках. Не выдумывай — читай. Отвечай на языке задания.` },
    { role: 'user', content: String(args.prompt || args.description || '') }
  ];
  const tools = apiTools('read', { helpers: false });
  let last = '';
  for (let turn = 0; turn < HELPER_STEPS && !emitter.cancelled; turn += 1) {
    const { message, usage } = await apiTurn(context.target, { messages: trimHistory(messages), tools, tool_choice: 'auto', stream: true, ...(context.model ? { model: context.model } : {}) }, context.signal);
    context.tokens += (Number(usage?.prompt_tokens) || 0) + (Number(usage?.completion_tokens) || 0);
    if (message.content?.trim()) last = message.content;
    messages.push(message);
    if (!message.tool_calls) return { ok: Boolean(last.trim()), output: last.trim() || 'Помощник ничего не ответил' };
    for (const inner of message.tool_calls) {
      const result = emitter.cancelled ? { ok: false, output: 'Задача остановлена' } : await runApiTool(inner, workspace, 'read', child, command);
      child.push({ kind: 'tool_result', id: inner.id, ok: result.ok, output: clip(result.output, 4000) });
      messages.push({ role: 'tool', tool_call_id: inner.id, content: clip(result.output, API_OUTPUT) });
    }
  }
  return { ok: Boolean(last.trim()), output: last.trim() || `Помощник не закончил за ${HELPER_STEPS} шагов` };
}

async function runApi(command, workspace, mode, engine, emitter) {
  const provider = /^cloud-(deepseek|gemini|custom)$/.exec(engine.id)?.[1] || '';
  if (provider && !cloudAccess?.token) {
    emitter.push({ kind: 'error', text: `${CHAT_PROVIDER_NAMES[provider]} сейчас недоступна для этого компьютера`, hint: 'Добавь свой ключ в «ИИ-мир → Подключить» → «Свой ключ API» или выбери другой движок.' });
    return 'error';
  }
  // In the cloud the site picks the model and counts the cost; on this computer the agent asks the model itself.
  const model = API_MODEL.test(command.model || '') ? command.model : provider ? '' : engine.model || engine.models?.[0]?.id || '';
  const target = provider
    ? { url: `${new URL(cloudAccess.chat?.base || '/llm/chat', config.server).href.replace(/\/$/, '')}/${provider}/v1/chat/completions`, key: cloudToken(command.taskId) }
    : { url: `${engine.base}/chat/completions`, key: engine.key || '' };
  const abort = new AbortController();
  const entry = tasks.get(command.taskId);
  if (entry) entry.cancel = () => { emitter.cancelled = true; abort.abort(); };
  const limit = setTimeout(() => { emitter.push({ kind: 'error', text: 'Задача шла дольше 90 минут и остановлена' }); emitter.cancelled = true; abort.abort(); }, 90 * 60 * 1000);
  const started = Date.now();
  const sessionId = command.sessionId && /^api-[\w-]+$/.test(command.sessionId) ? command.sessionId : `api-${randomUUID().slice(0, 18)}`;
  const saved = command.sessionId ? await readJson(chatFile(workspace, sessionId)) : null;
  const history = Array.isArray(saved?.messages) ? saved.messages : [];
  // dotop's tools (the post, players' comments, publishing, GitHub) are the loop's own tools here.
  const dotop = dotopTools({ command, workspace, mode, emitter });
  const messages = [{ role: 'system', content: apiSystem(command, workspace, mode, { guide: await projectGuide(workspace.dir), dotop: dotop.length > 0 }) }, ...history, { role: 'user', content: command.prompt }];
  // The person on the site can answer: commands in «Правки» go to them for approval (only where the computer
  // allows commands at all), and the model may ask them a question.
  const tools = apiTools(mode, { ask: true, dotop });
  emitter.push({ kind: 'start', engine: engine.id, model: model || (provider ? CHAT_PROVIDER_NAMES[provider] : ''), sessionId, version: VERSION, mode });
  // Pictures of the task go with its message in every request; the chat keeps only their paths. DeepSeek does
  // not see pictures, and a model that refuses them gets the task without them.
  const asked = messages[messages.length - 1];
  const deepseek = provider === 'deepseek' || /deepseek/i.test(`${model} ${engine.base || ''}`);
  if (deepseek && command.images?.length) emitter.push({ kind: 'notice', text: 'DeepSeek не видит картинки: он получил только пути к файлам' });
  let pictures = deepseek ? [] : await Promise.all((command.images || []).map(async image => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${await imageData(image)}` } }))).catch(() => []);
  const withPictures = list => pictures.length ? list.map(item => item === asked ? { ...item, content: [{ type: 'text', text: String(item.content || '') }, ...pictures] } : item) : list;
  let last = '';
  let turns = 0;
  let status = 'done';
  const draft = createDraft(emitter);
  // What helpers need to ask the same model, and the tokens of the whole task, helpers included; what the person
  // allowed for the rest of the task; messages they added while it works, read before the next request.
  const context = { target, model, signal: abort.signal, tokens: 0, ask: true, always: new Set(), heard: [], dotop };
  if (entry) entry.say = text => { if (context.over) return false; context.heard.push(text); return true; };
  try {
    for (; turns < API_STEPS; turns += 1) {
      if (emitter.cancelled) break;
      while (context.heard.length) messages.push({ role: 'user', content: `Сообщение человека, пока ты работаешь: ${context.heard.shift()}` });
      await compactHistory(messages, context, emitter);
      const body = { messages: withPictures(trimHistory(messages)), tools, tool_choice: 'auto', stream: true, ...(model ? { model } : {}) };
      let turn;
      try {
        turn = await apiTurn(target, body, abort.signal, (text, thinking) => draft.set(text, thinking));
      } catch (error) {
        if (!pictures.length || emitter.cancelled || ![400, 413, 415, 422].includes(error.status)) throw error;
        pictures = [];
        emitter.push({ kind: 'notice', text: 'Модель не приняла картинки — продолжаю без них: она видит только пути к файлам' });
        turn = await apiTurn(target, { ...body, messages: trimHistory(messages) }, abort.signal, (text, thinking) => draft.set(text, thinking));
      }
      const { message, reasoning, usage } = turn;
      context.tokens += (Number(usage?.prompt_tokens) || 0) + (Number(usage?.completion_tokens) || 0);
      if (reasoning.trim()) emitter.push({ kind: 'thinking', text: clip(reasoning, 12000) });
      if (message.content?.trim()) { last = message.content; emitter.push({ kind: 'text', text: clip(message.content, 12000) }); }
      messages.push(message);
      // The answer is ready, unless the person said something meanwhile: then the model hears it and goes on.
      if (!message.tool_calls && !context.heard.length) { context.over = true; break; }
      if (!message.tool_calls) continue;
      // Helpers (task) work side by side; every other tool runs in turn, in the model's order. Each answer is
      // in the conversation before the next request, also when the task was stopped half way.
      const results = new Map();
      const report = (call, result) => { results.set(call.id, result); emitter.push({ kind: 'tool_result', id: call.id, ok: result.ok, output: clip(result.output, 4000) }); };
      await Promise.all(message.tool_calls.filter(call => call.function?.name === 'task').map(async call => report(call, await runApiTool(call, workspace, mode, emitter, command, context).catch(error => ({ ok: false, output: error.message })))));
      for (const call of message.tool_calls) {
        if (!results.has(call.id)) report(call, emitter.cancelled ? { ok: false, output: 'Задача остановлена' } : await runApiTool(call, workspace, mode, emitter, command, context));
        messages.push({ role: 'tool', tool_call_id: call.id, content: clip(results.get(call.id).output, API_OUTPUT) });
      }
    }
    if (turns >= API_STEPS) emitter.push({ kind: 'notice', text: `Модель сделала ${API_STEPS} шагов — задача остановлена, продолжи её следующим сообщением` });
  } catch (error) {
    if (emitter.cancelled || abort.signal.aborted) status = 'cancelled';
    else {
      status = 'error';
      const text = error.message || 'Модель не ответила';
      const hint = error.status === 401 ? (provider ? 'Ключ не подошёл — проверь его в «ИИ-мир → Подключить» → «Свой ключ API».' : 'Модель не приняла ключ: перезапусти агент с --model-key.')
        : error.status === 402 || /balance|quota|credit/i.test(text) ? 'На ключе закончились деньги или квота.'
        : /tool|function/i.test(text) && !provider ? 'Эта модель, похоже, не умеет вызывать инструменты — выбери модель с поддержкой tools (например qwen3-coder или llama3.1).'
        : error.cause?.code === 'ECONNREFUSED' ? 'Модель не запущена: включи Ollama или LM Studio.' : '';
      emitter.push({ kind: 'error', text: clip(text, 3000), hint });
    }
  } finally {
    clearTimeout(limit);
  }
  // The chat is kept without its system part, so the next task gets the notes of its own time.
  await fs.mkdir(path.dirname(chatFile(workspace, sessionId)), { recursive: true }).catch(() => {});
  await fs.writeFile(chatFile(workspace, sessionId), JSON.stringify({ engine: engine.id, model, at: Date.now(), messages: messages.slice(1) })).catch(() => {});
  if (status === 'cancelled' || emitter.cancelled) { emitter.push({ kind: 'error', text: 'Задача остановлена' }); return 'cancelled'; }
  if (status === 'error') return 'error';
  emitter.push({ kind: 'done', ok: true, text: clip(last, 12000), durationMs: Date.now() - started, turns: turns + 1, tokens: context.tokens, sessionId });
  return 'done';
}

function engineFor(id) {
  const available = orderedEngines();
  return available.find(engine => engine.id === id && engine.ok) || available.find(engine => engine.ok) || available.find(engine => engine.id === 'demo');
}

async function runTask(command, workspace, emitter) {
  const mode = MODES.indexOf(command.mode) <= MODES.indexOf(config.allow) ? command.mode : config.allow;
  const engine = engineFor(command.engine);
  console.log(`▶ [${workspace.name}] ${engine.label} · ${mode}: ${command.prompt.slice(0, 100)}`);
  emitter.status('running');
  const started = Date.now();
  const attached = await fetchAttachments(command, workspace, emitter);
  command = { ...command, prompt: attached.prompt, images: attached.images };
  const before = await folderSnapshot(workspace.dir);
  // A task that may change files starts from a checkpoint: the site offers to go back to it.
  if (mode !== 'read') {
    const checkpoint = await takeCheckpoint(workspace, `До задачи: ${command.prompt.split('\n')[0]}`).catch(() => '');
    if (checkpoint) emitter.push({ kind: 'checkpoint', id: checkpoint });
  }
  await fs.mkdir(path.join(workspace.dir, '.prostim', 'outbox'), { recursive: true }).catch(() => {});
  await fs.writeFile(path.join(workspace.dir, '.prostim', '.gitignore'), '*\n').catch(() => {});
  const stopOutbox = watchOutbox(command, workspace, emitter);
  let status;
  try {
    if (engine.id === 'claude') status = await runClaude(command, workspace, mode, engine, emitter);
    else if (engine.id === 'cloud') {
      const env = cloudEnv(command);
      if (env) status = await runClaude(command, workspace, mode, engine, emitter, env);
      else { emitter.push({ kind: 'error', text: 'Облачный режим сейчас недоступен для этого компьютера', hint: 'Перезапусти агент или выбери другой движок.' }); status = 'error'; }
    }
    else if (engine.id === 'codex') status = await runCodex(command, workspace, mode, engine, emitter);
    else if (engine.id === 'cloud-gpt') {
      if (cloudAccess?.openai) status = await runCodex(command, workspace, mode, engine, emitter, cloudAccess);
      else { emitter.push({ kind: 'error', text: 'Облако GPT сейчас недоступно для этого компьютера', hint: 'Перезапусти агент или выбери другой движок.' }); status = 'error'; }
    }
    else if (/^cloud-(deepseek|gemini|custom)$/.test(engine.id) || ['ollama', 'lmstudio', 'api'].includes(engine.id)) status = await runApi(command, workspace, mode, engine, emitter);
    else status = await runDemo(command, workspace, emitter);
  } finally {
    await stopOutbox();
  }
  // The AI may have rewritten the post or written an update: they go out when the task is done, before the answer.
  if (status === 'done') {
    await publishAiPost(command, workspace, emitter).catch(error => emitter.push({ kind: 'notice', text: `Пост не изменён: ${error.message}` }));
    // After the post: a new post can get the Pages address as its web demo.
    await publishAiGithub(command, workspace, emitter).catch(error => emitter.push({ kind: 'notice', text: `GitHub: ${error.message}` }));
    await publishAiUpdate(command, workspace, emitter).catch(error => emitter.push({ kind: 'notice', text: `Обновление не опубликовано: ${error.message}` }));
  }
  const after = await folderSnapshot(workspace.dir);
  const changed = after ? [...after.entries()].filter(([file, entry]) => before?.get(file)?.key !== entry.key).map(([file, entry]) => ({ path: file, status: entry.status })) : [];
  if (before && after) for (const file of before.keys()) if (!after.has(file)) changed.push({ path: file, status: 'C' });
  if (changed.length) emitter.push({ kind: 'changes', files: changed.slice(0, 100) });
  gitCache.delete(workspace.dir);
  console.log(`${status === 'done' ? '✓' : '✕'} [${workspace.name}] ${status} за ${Math.round((Date.now() - started) / 1000)} с`);
  await emitter.finish(status);
  hello().catch(() => {});
}

/* Checkpoints: before a task that may change files, the folder as it is goes into a git of dotop's own
   (.prostim/checkpoints.git), apart from the project's own git and its history; «Откатить» on the site brings the
   folder back to it. What the project's .gitignore leaves out (secrets, builds) is neither saved nor touched. */
const checkpointDir = workspace => path.join(workspace.dir, '.prostim', 'checkpoints.git');
function checkpointGit(workspace, args, timeout = 60000) {
  return run('git', ['--git-dir', checkpointDir(workspace), '--work-tree', workspace.dir, '-c', 'user.name=dotop', '-c', 'user.email=agent@dotop.app', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotepath=false', ...args], { cwd: workspace.dir, timeout, maxBuffer: 16 * 1024 * 1024 });
}

async function takeCheckpoint(workspace, label) {
  const dir = checkpointDir(workspace);
  if (!existsSync(path.join(dir, 'HEAD'))) {
    await fs.mkdir(path.dirname(dir), { recursive: true }).catch(() => {});
    if (!(await run('git', ['init', '-q', '--bare', dir], { timeout: 15000 })).ok) return '';
    await fs.writeFile(path.join(dir, 'info', 'exclude'), ['.prostim/', ...[...SKIP].filter(name => !['.git', '.prostim', '.DS_Store'].includes(name)).map(name => `${name}/`), '.DS_Store'].join('\n')).catch(() => {});
  }
  if (!(await checkpointGit(workspace, ['add', '-A', '--ignore-errors', '.'], 120000)).ok) return '';
  if (!(await checkpointGit(workspace, ['commit', '-q', '--allow-empty', '--no-verify', '-m', clip(label, 200)])).ok) return '';
  checkpointGit(workspace, ['gc', '--auto', '--quiet'], 120000).catch(() => {});
  const head = await checkpointGit(workspace, ['rev-parse', 'HEAD']);
  return head.ok ? head.stdout.trim() : '';
}

// Back to a checkpoint: files made since are removed, changed and deleted ones come back. The state before the
// revert is a checkpoint too, so «Вернуть» undoes it.
async function revertFolder(workspace, command) {
  const target = String(command.checkpoint || '');
  if (!/^[0-9a-f]{40}$/.test(target)) throw new Error('Нет такой точки отката');
  if (queues.has(command.worktree ? `${workspace.key}#${command.worktree}` : workspace.key)) throw new Error('В папке идёт задача — дождись её конца или останови');
  if (!(await checkpointGit(workspace, ['cat-file', '-e', `${target}^{commit}`])).ok) throw new Error('Точка отката не найдена: папку чистили или переносили');
  const before = await takeCheckpoint(workspace, 'Перед откатом');
  if (!before) throw new Error('Не удалось сохранить то, что в папке сейчас, — откат не сделан');
  const list = async filter => (await checkpointGit(workspace, ['diff', '--name-only', '--no-renames', ...(filter ? [`--diff-filter=${filter}`] : []), '-z', target, before])).stdout.split('\0').filter(Boolean);
  const changed = await list('');
  for (const file of await list('A')) {
    const full = path.join(workspace.dir, file);
    if (!isInside(workspace.dir, full)) continue;
    await fs.rm(full, { force: true });
    // Folders left empty go too, up to the project's root.
    for (let dir = path.dirname(full); dir !== workspace.dir && isInside(workspace.dir, dir); dir = path.dirname(dir)) if (!(await fs.rmdir(dir).then(() => true, () => false))) break;
  }
  const files = (await checkpointGit(workspace, ['ls-tree', '-r', '--name-only', target])).stdout.trim();
  if (files) {
    const restored = await checkpointGit(workspace, ['checkout', '-f', target, '--', '.'], 120000);
    if (!restored.ok) throw new Error(clip(restored.stderr || 'git не вернул файлы', 500));
  }
  gitCache.delete(workspace.dir);
  return { undo: before, files: changed.length };
}

// Dirty files with a content hash, so a task reports only what it changed itself.
async function folderSnapshot(dir) {
  const result = await run('git', ['status', '--porcelain=v1', '--untracked-files=all'], { cwd: dir, timeout: 8000 });
  if (!result.ok) return null;
  const snapshot = new Map();
  for (const line of result.stdout.split('\n').filter(Boolean).slice(0, 300)) {
    const status = line.slice(0, 2).trim() || '?';
    const file = line.slice(3).replace(/^.* -> /, '');
    const content = await fs.readFile(path.join(dir, file)).catch(() => null);
    snapshot.set(file, { status, key: `${status}:${content ? createHash('sha1').update(content).digest('hex') : 'gone'}` });
  }
  return snapshot;
}

function spawnEngine(taskId, bin, args, cwd, emitter, onLine, extraEnv = null, onSpawn = null) {
  return new Promise(resolve => {
    if (emitter.cancelled) { resolve({ code: -1, stderr: '' }); return; }
    const env = { ...process.env, PROSTIM_AGENT: '1' };
    // Empty values in the cloud environment remove the user's own credentials instead of passing ''.
    for (const [name, value] of Object.entries(extraEnv || {})) { if (value) env[name] = value; else delete env[name]; }
    // A program that takes messages while it works gets its input as a pipe (onSpawn writes to it).
    const child = spawn(bin, args, { cwd, env, stdio: [onSpawn ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true });
    // onSpawn may give a gentler stop (Codex interrupts its turn): the process is killed only if it does not end.
    let interrupt = null;
    if (onSpawn) { child.stdin.on('error', () => {}); interrupt = onSpawn(child); }
    let stderr = '';
    let rest = '';
    let chain = Promise.resolve();
    const handle = line => { if (!line.trim()) return; let event; try { event = JSON.parse(line); } catch { return; } chain = chain.then(() => onLine(event)).catch(() => {}); };
    const limit = setTimeout(() => { emitter.push({ kind: 'error', text: 'Задача шла дольше 45 минут и остановлена' }); child.kill('SIGTERM'); }, 45 * 60 * 1000);
    const entry = tasks.get(taskId);
    const kill = () => { child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 4000).unref(); };
    if (entry) entry.cancel = () => {
      emitter.cancelled = true;
      if (typeof interrupt === 'function' && interrupt()) setTimeout(() => { if (child.exitCode === null) kill(); }, 6000).unref();
      else kill();
    };
    child.stdout.on('data', chunk => {
      const lines = (rest + chunk.toString('utf8')).split('\n');
      rest = lines.pop();
      lines.forEach(handle);
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });
    child.on('error', error => { clearTimeout(limit); chain.then(() => resolve({ code: -1, stderr: error.message })); });
    child.on('close', code => {
      clearTimeout(limit);
      handle(rest);
      chain.then(() => resolve({ code, stderr }));
    });
  });
}

function bindCancel(taskId, emitter) {
  const entry = tasks.get(taskId);
  if (entry) entry.cancel = () => { emitter.cancelled = true; };
}

/* Questions to the person. The AI may ask to run a command, or ask which way to go; the site shows the question
   in the chat (and sends a push), and the agent waits for the answer: the site holds each request up to 20 seconds
   and the agent asks again until someone answers or the task stops. */

const COMMAND_TOOLS = new Set(['Bash', 'BashOutput', 'KillShell', 'KillBash', 'PowerShell', 'run_command']);

async function askPerson(taskId, emitter, ask) {
  const where = `/api/agent/tasks/${encodeURIComponent(taskId)}/asks`;
  // The steps before the question reach the site first, so the question stands after the step it is about.
  await emitter.flush();
  const created = await api(where, ask).catch(() => null);
  if (!created?.id) return { failed: true };
  while (!emitter.cancelled) {
    try {
      const response = await fetch(`${config.server}${where}/${encodeURIComponent(created.id)}`, { headers: authHeaders, signal: AbortSignal.timeout(45000) });
      const data = await response.json().catch(() => ({}));
      if (data.answer) return data.answer;
      if (!response.ok || data.closed) return { failed: true };
    } catch { await new Promise(resolve => setTimeout(resolve, 2000)); }
  }
  return { cancelled: true };
}

// Questions the AI asks (Claude Code's AskUserQuestion, the ask_user tool) in the shape the site draws.
function cleanQuestions(list) {
  return (Array.isArray(list) ? list : []).slice(0, 4).map(item => ({
    question: clip(String(item?.question || ''), 600),
    header: clip(String(item?.header || ''), 40),
    multiSelect: item?.multiSelect === true,
    options: (Array.isArray(item?.options) ? item.options : []).slice(0, 6).map(option => typeof option === 'string' ? { label: clip(option, 120), description: '' } : { label: clip(String(option?.label || ''), 120), description: clip(String(option?.description || ''), 300) }).filter(option => option.label)
  })).filter(item => item.question);
}

// May the AI use this tool? Commands only where the computer allows them (--allow full); «always» lets the same
// tool through for the rest of the task.
async function approveTool(command, emitter, tool, input, always) {
  if (always.has(tool)) return { allow: true };
  if (COMMAND_TOOLS.has(tool) && config.allow !== 'full') return { allow: false, text: 'Команды на этом компьютере закрыты: агент запущен с --allow edit' };
  const answer = await askPerson(command.taskId, emitter, { kind: 'tool', tool: String(tool || ''), command: clip(String(input?.command || ''), 1500), text: clip(String(input?.description || input?.url || input?.query || ''), 300), path: clip(String(input?.file_path || input?.path || ''), 300) });
  if (answer.allow && answer.always) always.add(tool);
  return { allow: answer.allow === true, text: answer.allow ? '' : answer.cancelled ? 'Задача остановлена' : answer.failed ? 'Не удалось спросить человека' : String(answer.text || '').slice(0, 500) || 'Человек запретил это действие' };
}

// Claude Code asks its host (us) before a tool: the answer goes back on its input as a control response.
async function claudePermission(command, emitter, request, always) {
  const tool = String(request?.tool_name || '');
  const input = request?.input && typeof request.input === 'object' ? request.input : {};
  if (tool === 'AskUserQuestion') {
    const questions = cleanQuestions(input.questions);
    const answer = questions.length ? await askPerson(command.taskId, emitter, { kind: 'question', questions }) : { failed: true };
    if (!answer.answers) return { behavior: 'deny', message: answer.cancelled ? 'Задача остановлена' : 'Человек не ответил на вопрос — реши сам и скажи, что выбрал' };
    return { behavior: 'allow', updatedInput: { ...input, answers: answer.answers } };
  }
  if (tool.startsWith('mcp__dotop__')) return { behavior: 'allow', updatedInput: input };
  if (tool === 'ExitPlanMode') return { behavior: 'deny', message: 'Это режим «Анализ»: человек видит план и сам запустит его кнопкой «Выполнить план». Закончи коротким итогом плана.' };
  const verdict = await approveTool(command, emitter, tool, input, always);
  return verdict.allow ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: verdict.text };
}

const loginHint = /not logged in|please run \/login|invalid api key|authentication|401|unauthori/i;
// Codex set up with another provider (~/.codex/config.toml) whose key is not allowed the model.
const modelHint = /403|forbidden|无权|not have access|does not have access|model_not_found|does not exist/i;
const codexHint = text => loginHint.test(text) ? (IS_BOX ? 'Войди своим аккаунтом ChatGPT: «Облачный ПК» → «Свои аккаунты»' : 'Выполни «codex login» на компьютере.') : /quota|billing/i.test(text) ? 'На ключе, с которым работает Codex на этом компьютере, закончились деньги или квота.' : /\bimage|vision|multimodal/i.test(text) ? 'Модель, с которой работает Codex, не принимает картинки: выбери другую модель или отправь задачу без фото.' : modelHint.test(text) ? 'Codex на этом компьютере ходит к провайдеру из ~/.codex/config.toml, и его ключ не даёт эту модель: поменяй модель там или войди заново («codex login»). Или выбери «Облако dotop · GPT».' : '';

function claudeTool(block, root) {
  const input = block.input || {};
  const base = { kind: 'tool', id: block.id, name: block.name };
  switch (block.name) {
    case 'Read': return { ...base, tool: 'read', path: relativeTo(root, input.file_path) };
    case 'Edit': return { ...base, tool: 'edit', path: relativeTo(root, input.file_path), diff: lineDiff(input.old_string, input.new_string) };
    case 'MultiEdit': return { ...base, tool: 'edit', path: relativeTo(root, input.file_path), diff: (input.edits || []).flatMap(edit => lineDiff(edit.old_string, edit.new_string, 30)).slice(0, 100) };
    case 'Write': return { ...base, tool: 'write', path: relativeTo(root, input.file_path), diff: String(input.content || '').split('\n').slice(0, 40).map(text => ({ type: '+', text: clip(text, 300) })) };
    case 'NotebookEdit': return { ...base, tool: 'edit', path: relativeTo(root, input.notebook_path) };
    case 'Bash': return { ...base, tool: 'bash', command: clip(input.command, 1500), text: input.description || '' };
    case 'Grep': return { ...base, tool: 'search', text: input.pattern || '', path: relativeTo(root, input.path) };
    case 'Glob': return { ...base, tool: 'search', text: input.pattern || '' };
    case 'LS': return { ...base, tool: 'read', path: relativeTo(root, input.path) };
    case 'TodoWrite': return { ...base, tool: 'plan', todos: (input.todos || []).map(todo => ({ text: todo.content || todo.activeForm || '', status: todo.status || 'pending' })) };
    case 'ExitPlanMode': return { ...base, tool: 'plan', text: clip(input.plan, 6000) };
    case 'WebFetch': return { ...base, tool: 'web', text: input.url || '' };
    case 'WebSearch': return { ...base, tool: 'web', text: input.query || '' };
    case 'Task': case 'Agent': return { ...base, tool: 'agent', text: input.description || input.prompt?.slice(0, 200) || '' };
    default:
      if (block.name?.startsWith('mcp__dotop__')) return { ...base, tool: 'dotop', name: block.name.slice(12), text: dotopLine(input) }; return { ...base, tool: 'other', text: clip(JSON.stringify(input), 400) };
  }
}

function toolOutput(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(part => part.type === 'text' ? part.text : `[${part.type}]`).join('\n');
  return JSON.stringify(content ?? '');
}

async function runClaude(command, workspace, mode, engine, emitter, env = null) {
  const prompt = command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt;
  const modeArgs = mode === 'full' ? ['--permission-mode', 'bypassPermissions'] : mode === 'edit' ? ['--permission-mode', 'acceptEdits'] : ['--permission-mode', 'plan'];
  // On the person's own account the model and the level of reasoning chosen on the site go to Claude Code;
  // without them it runs what its settings say. In the cloud the site applies them itself.
  const choice = env ? [] : [...(MODEL_ID.test(command.model || '') ? ['--model', command.model] : []), ...(EFFORTS.includes(command.effort) && engine.efforts?.length ? ['--effort', command.effort] : [])];
  // Claude Code that can stream its words (2.x) sends the answer as it writes it: the site shows it word by word.
  // A «live» one takes the task on its input, more messages while it works, and asks us before tools.
  const flags = claudeFlags.get(`${engine.bin}@${engine.version}`) || {};
  const live = Boolean(flags.live);
  // dotop's tools come as the MCP server «dotop»; the server checks the mode, so Claude Code need not ask.
  const mcp = flags.mcp ? await openMcp({ command, workspace, mode, emitter }) : null;
  const rest = [...(flags.partial ? ['--include-partial-messages'] : []), ...modeArgs, ...choice, ...(mcp ? claudeMcpArgs(mcp) : []), '--append-system-prompt', `${systemNote(command)}${mcp ? `\n\n${DOTOP_TOOLS_NOTE}` : ''}`, ...(command.sessionId ? ['--resume', command.sessionId] : [])];
  const args = live
    ? ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--replay-user-messages', '--permission-prompt-tool', 'stdio', ...rest]
    : ['-p', prompt, '--output-format', 'stream-json', '--verbose', ...rest];
  bindCancel(command.taskId, emitter);
  let finished = null;
  const draft = createDraft(emitter);
  // The conversation on Claude Code's input: the task, then what the person adds while it works. Claude Code
  // echoes each message it takes; when it answered and took everything, its input closes and it ends.
  let input = null;
  let written = 0;
  let taken = 0;
  let idle = null;
  const always = new Set();
  const send = message => { if (input && !input.writableEnded) input.write(`${JSON.stringify(message)}\n`); };
  const say = text => send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null });
  const close = () => { clearTimeout(idle); if (input && !input.writableEnded) input.end(); };
  const entry = tasks.get(command.taskId);
  if (live && entry) entry.say = text => { if (!input || input.writableEnded) return false; clearTimeout(idle); say(text); written += 1; return true; };
  // Tool names by call: a picture in the answer of a browser or screen tool is a screenshot for the person;
  // a picture Read returns is a file of the project they already have.
  const toolNames = new Map();
  // Pictures attached to the task: in the first message itself. A Claude Code without that input opens them
  // from their paths in the task (Read shows it pictures).
  const pictures = live ? await Promise.all((command.images || []).map(async image => ({ type: 'image', source: { type: 'base64', media_type: image.mime, data: await imageData(image) } }))).catch(() => []) : [];
  const result = await spawnEngine(command.taskId, engine.bin, args, workspace.dir, emitter, async event => {
    // Steps of a subagent (the Task tool) carry the call they belong to: the site shows them inside it.
    const parent = typeof event.parent_tool_use_id === 'string' && event.parent_tool_use_id ? { parent: event.parent_tool_use_id } : {};
    if (event.type === 'stream_event') {
      if (!parent.parent) draft.take(event.event);
      return;
    }
    if (event.type === 'control_request') {
      const request = event.request || {};
      if (request.subtype === 'can_use_tool') send({ type: 'control_response', response: { subtype: 'success', request_id: event.request_id, response: await claudePermission(command, emitter, request, always) } });
      else send({ type: 'control_response', response: { subtype: 'error', request_id: event.request_id, error: `dotop не знает запрос ${request.subtype || ''}` } });
      return;
    }
    if (event.type === 'control_response') return;
    // The echo of a message it took from its input (text, not a tool's answer).
    if (event.type === 'user' && live && (typeof event.message?.content === 'string' || (event.message?.content || []).some(block => block.type === 'text'))) { taken += 1; return; }
    if (event.type === 'system' && event.subtype === 'init') emitter.push({ kind: 'start', engine: env ? 'cloud' : 'claude', model: event.model || '', sessionId: event.session_id || '', version: event.claude_code_version || engine.version, mode });
    else if (event.type === 'assistant') {
      for (const block of event.message?.content || []) {
        if (block.type === 'text' && block.text?.trim()) emitter.push({ kind: 'text', text: clip(block.text, 12000), ...parent });
        else if (block.type === 'thinking' && block.thinking?.trim()) emitter.push({ kind: 'thinking', text: clip(block.thinking, 12000), ...parent });
        else if (block.type === 'tool_use') { toolNames.set(block.id, block.name); emitter.push({ ...claudeTool(block, workspace.dir), ...parent }); }
      }
    } else if (event.type === 'user') {
      for (const block of event.message?.content || []) {
        if (block.type !== 'tool_result') continue;
        clearTimeout(idle);
        emitter.push({ kind: 'tool_result', id: block.tool_use_id, ok: !block.is_error, output: clip(toolOutput(block.content), 4000) });
        if (['Read', 'NotebookRead'].includes(toolNames.get(block.tool_use_id))) continue;
        for (const part of Array.isArray(block.content) ? block.content : []) {
          if (part?.type === 'image' && part.source?.type === 'base64' && part.source.data) await sendShot(command, emitter, Buffer.from(part.source.data, 'base64'), `screenshot-${(emitter.shots || 0) + 1}.${(part.source.media_type || 'image/png').split('/').pop().replace('jpeg', 'jpg')}`);
        }
      }
    } else if (event.type === 'result') {
      const text = String(event.result || '');
      const ok = !event.is_error && event.subtype === 'success' && !(event.num_turns <= 1 && loginHint.test(text));
      // A message the person added is still to come: this answer is not the last. Should the echo never come,
      // the input closes after a minute and a half of quiet.
      if (live && ok && written > 1 && taken < written) { clearTimeout(idle); idle = setTimeout(close, 90000); return; }
      close();
      finished = ok ? 'done' : 'error';
      emitter.push({ kind: ok ? 'done' : 'error', ok, text: clip(text, 12000), costUsd: event.total_cost_usd ?? null, durationMs: event.duration_ms ?? null, turns: event.num_turns ?? null, sessionId: event.session_id || '', denied: (event.permission_denials || []).map(item => item.tool_name).slice(0, 20), hint: loginHint.test(text) ? (IS_BOX ? 'Войди своим аккаунтом Claude: «Облачный ПК» → «Свои аккаунты»' : 'На компьютере с агентом выполни «claude auth login» и повтори задачу.') : '' });
    }
  }, env, live ? child => {
    input = child.stdin;
    if (pictures.length) send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }, ...pictures] }, parent_tool_use_id: null });
    else say(prompt);
    written = 1;
  } : null);
  close();
  mcp?.close();
  if (entry) delete entry.say;
  if (emitter.cancelled) { emitter.push({ kind: 'error', text: 'Задача остановлена' }); return 'cancelled'; }
  if (!finished) {
    emitter.push({ kind: 'error', text: clip(result.stderr || `Claude Code завершился с кодом ${result.code}`, 3000), hint: loginHint.test(result.stderr) ? 'Выполни «claude auth login» на компьютере.' : '' });
    return 'error';
  }
  return finished;
}

function unwrapShell(commandLine) {
  const text = String(commandLine || '');
  const match = /^\S*(?:zsh|bash|sh)\s+-l?c\s+([\s\S]*)$/.exec(text);
  if (!match) return text;
  let inner = match[1].trim();
  if (inner.length > 1 && (inner[0] === '"' || inner[0] === "'") && inner.at(-1) === inner[0]) inner = inner.slice(1, -1);
  return inner.replace(/'"'"'/g, "'").replace(/"'"'"'/g, "'").replace(/\\"/g, '"');
}

// GPT through dotop: Codex gets our server as its model provider, the computer's token as its key.
function codexCloudArgs(access) {
  const base = new URL(access.openai.base, config.server).href.replace(/\/$/, '');
  return [
    '-c', 'model_provider="prostim"',
    '-c', 'model_providers.prostim.name="prostim"',
    '-c', `model_providers.prostim.base_url="${base}"`,
    '-c', 'model_providers.prostim.env_key="PROSTIM_CLOUD_TOKEN"',
    '-c', 'model_providers.prostim.wire_api="responses"',
    ...(access.openai.model ? ['-c', `model="${access.openai.model}"`] : [])
  ];
}

// Codex as a one-off run (codex exec): for a Codex without the app server.
async function runCodexExec(command, workspace, mode, engine, emitter, cloud = null) {
  // dotop's tools as the MCP server «dotop», with a question to the person: Codex has no way of its own to ask.
  const mcp = await openMcp({ command, workspace, mode, emitter, ask: true });
  const prompt = `${command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt}\n\n— Заметка dotop: ${systemNote(command)}${mcp ? `\n\n${DOTOP_TOOLS_NOTE} Когда без решения человека не обойтись — спроси его через dotop_ask.` : ''}`;
  const sandbox = mode === 'full' ? 'danger-full-access' : mode === 'edit' ? 'workspace-write' : 'read-only';
  // Codex has three levels of reasoning: the top two of the site's become its highest.
  const effort = { low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' }[command.effort];
  // Codex on the person's own account: the model and all five levels as chosen on the site (each model says
  // which levels it has, the site offers only those); without a choice, what config.toml says.
  const own = [...(MODEL_ID.test(command.model || '') ? ['-c', `model="${command.model}"`] : []), ...(CODEX_EFFORTS.includes(command.effort) ? ['-c', `model_reasoning_effort="${command.effort}"`] : [])];
  const provider = [...(cloud ? [...codexCloudArgs(cloud), ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : [])] : own), ...(mcp ? codexMcpArgs(mcp, engine.version) : [])];
  // Pictures with -i (it takes several values, so the prompt comes after --).
  const pictures = (command.images || []).flatMap(image => ['-i', image.file]);
  const args = command.sessionId
    ? ['exec', '--json', '--skip-git-repo-check', ...provider, '-c', `sandbox_mode="${sandbox}"`, 'resume', ...pictures, '--', command.sessionId, prompt]
    : ['exec', '--json', '--skip-git-repo-check', ...provider, ...(mode === 'full' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['-s', sandbox]), ...pictures, '--', prompt];
  bindCancel(command.taskId, emitter);
  const started = Date.now();
  let finished = null;
  let lastMessage = '';
  let sessionId = command.sessionId || '';
  const mcpSeen = new Set();
  const result = await spawnEngine(command.taskId, engine.bin, args, workspace.dir, emitter, async event => {
    const item = event.item || {};
    if (event.type === 'thread.started') { sessionId = event.thread_id || sessionId; emitter.push({ kind: 'start', engine: cloud ? 'cloud-gpt' : 'codex', model: cloud ? '' : (MODEL_ID.test(command.model || '') ? command.model : engine.model || ''), sessionId, version: engine.version, mode }); }
    else if (event.type === 'item.started' && item.type === 'command_execution') emitter.push({ kind: 'tool', id: item.id, tool: 'bash', command: clip(unwrapShell(item.command), 1500) });
    else if (event.type === 'item.completed' && item.type === 'command_execution') emitter.push({ kind: 'tool_result', id: item.id, ok: item.exit_code === 0, output: clip(item.aggregated_output, 4000) });
    else if (event.type === 'item.completed' && item.type === 'agent_message') { lastMessage = item.text || ''; emitter.push({ kind: 'text', text: clip(item.text, 12000) }); }
    else if (event.type === 'item.completed' && item.type === 'reasoning' && item.text?.trim()) emitter.push({ kind: 'thinking', text: clip(item.text, 12000) });
    else if (event.type === 'item.completed' && item.type === 'file_change') {
      for (const change of item.changes || []) {
        const relative = relativeTo(workspace.dir, change.path);
        const diff = await run('git', ['diff', '--no-color', '--', relative], { cwd: workspace.dir });
        emitter.push({ kind: 'tool', id: `${item.id}-${relative}`, tool: change.kind === 'add' ? 'write' : change.kind === 'delete' ? 'delete' : 'edit', path: relative, diff: diff.ok ? parseUnifiedDiff(diff.stdout) : [] });
      }
    } else if ((event.type === 'item.completed' || event.type === 'item.updated') && item.type === 'todo_list') emitter.push({ kind: 'tool', id: item.id, tool: 'plan', todos: (item.items || []).map(todo => ({ text: todo.text, status: todo.completed ? 'completed' : 'pending' })) });
    else if (event.type === 'item.completed' && item.type === 'web_search') emitter.push({ kind: 'tool', id: item.id, tool: 'web', text: item.query || '' });
    else if (item.type === 'mcp_tool_call' && (event.type === 'item.started' || event.type === 'item.completed')) {
      // A call shows when it starts (a question to the person may wait) and gets its answer when it ends.
      if (event.type === 'item.started' || !mcpSeen.has(item.id)) {
        mcpSeen.add(item.id);
        let args = item.arguments;
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
        emitter.push(item.server === 'dotop' ? { kind: 'tool', id: item.id, tool: 'dotop', name: item.tool || '', text: dotopLine(args) } : { kind: 'tool', id: item.id, tool: 'other', name: `${item.server || 'mcp'}.${item.tool || ''}`, text: args ? clip(JSON.stringify(args), 400) : '' });
      }
      if (event.type === 'item.completed') {
        const content = item.result?.content || item.result?.Ok?.content;
        const output = item.error?.message || item.error || (Array.isArray(content) ? content.map(part => part?.text || `[${part?.type}]`).join('\n') : '');
        emitter.push({ kind: 'tool_result', id: item.id, ok: item.status !== 'failed' && !item.error && !item.result?.is_error && !item.result?.isError, output: clip(typeof output === 'string' ? output : JSON.stringify(output), 4000) });
      }
    }
    else if (event.type === 'item.completed' && item.type === 'error' && !/unrecognized configuration|deprecated/i.test(item.message || '')) emitter.push({ kind: 'notice', text: clip(item.message, 2000) });
    else if (event.type === 'turn.completed') { finished = 'done'; emitter.push({ kind: 'done', ok: true, text: clip(lastMessage, 12000), durationMs: Date.now() - started, tokens: (event.usage?.input_tokens || 0) + (event.usage?.output_tokens || 0), sessionId }); }
    else if (event.type === 'turn.failed' || event.type === 'error') { finished = 'error'; const text = event.error?.message || event.message || 'Ошибка Codex'; emitter.push({ kind: 'error', text: clip(text, 3000), hint: cloud ? '' : codexHint(text) }); }
  }, cloud ? { PROSTIM_CLOUD_TOKEN: cloudToken(command.taskId) } : null);
  mcp?.close();
  if (emitter.cancelled) { emitter.push({ kind: 'error', text: 'Задача остановлена' }); return 'cancelled'; }
  if (!finished) { emitter.push({ kind: 'error', text: clip(result.stderr || `Codex завершился с кодом ${result.code}`, 3000) }); return 'error'; }
  return finished;
}

// Codex as a server (codex app-server): the task is a turn of a thread. Codex asks us before a command or a file
// outside the sandbox and asks the person questions; we pass both to the site. Its words come as it writes them,
// a message the person adds while it works joins the turn (turn/steer), and «Стоп» interrupts the turn, so
// the thread stays whole for the next task. A Codex without the server runs as before (codex exec).
const codexServers = new Map();
async function codexServes(engine) {
  const key = `${engine.bin}@${engine.version}`;
  if (!codexServers.has(key)) {
    const usage = await run(engine.bin, ['app-server', '--help'], { timeout: 15000 });
    codexServers.set(key, usage.ok && /generate-json-schema/.test(usage.stdout + usage.stderr));
  }
  return codexServers.get(key);
}

async function runCodex(command, workspace, mode, engine, emitter, cloud = null) {
  if (process.env.PROSTIM_CODEX_EXEC !== '1' && await codexServes(engine)) {
    const status = await runCodexServer(command, workspace, mode, engine, emitter, cloud);
    if (status !== 'unsupported') return status;
    codexServers.set(`${engine.bin}@${engine.version}`, false);
  }
  return runCodexExec(command, workspace, mode, engine, emitter, cloud);
}

// What Codex changed, as the steps the site draws: its own diff when it gave one, else git's.
async function codexChanges(item, workspace) {
  const steps = [];
  for (const change of item.changes || []) {
    const relative = relativeTo(workspace.dir, change.path);
    const kind = change.kind?.type || change.kind;
    let diff = [];
    if (/^@@/m.test(change.diff || '')) diff = parseUnifiedDiff(change.diff);
    else if (kind === 'add' && change.diff) diff = String(change.diff).split('\n').slice(0, 40).map(text => ({ type: '+', text: clip(text, 300) }));
    else {
      const git = await run('git', ['diff', '--no-color', '--', relative], { cwd: workspace.dir });
      if (git.ok) diff = parseUnifiedDiff(git.stdout);
    }
    steps.push({ kind: 'tool', id: `${item.id}-${relative}`, tool: kind === 'add' ? 'write' : kind === 'delete' ? 'delete' : 'edit', path: relative, diff });
  }
  return steps;
}

async function runCodexServer(command, workspace, mode, engine, emitter, cloud = null) {
  const mcp = await openMcp({ command, workspace, mode, emitter, ask: true });
  const note = `${systemNote(command)}${mcp ? `\n\n${DOTOP_TOOLS_NOTE} Когда без решения человека не обойтись — спроси его через dotop_ask.` : ''}`;
  // «Анализ» reads only; «Правки» write inside the folder and ask before anything outside; «Полный доступ» asks nothing.
  const sandbox = mode === 'full' ? 'danger-full-access' : mode === 'edit' ? 'workspace-write' : 'read-only';
  const approvalPolicy = mode === 'edit' ? 'on-request' : 'never';
  const effort = cloud ? { low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' }[command.effort] : EFFORTS.includes(command.effort) ? command.effort : undefined;
  const model = !cloud && MODEL_ID.test(command.model || '') ? command.model : undefined;
  const args = ['app-server', ...(cloud ? codexCloudArgs(cloud) : []), ...(mcp ? codexMcpArgs(mcp, engine.version) : [])];
  const started = Date.now();
  const draft = createDraft(emitter);
  const always = new Set();
  const pending = new Map();
  const changes = new Map();
  const subagents = new Map();
  let input = null;
  let child = null;
  let next = 1;
  let threadId = '';
  let turnId = '';
  let finished = null;
  let unsupported = false;
  let lastMessage = '';
  let tokens = 0;
  let text = '';
  let thinking = '';
  const send = message => { if (input && !input.writableEnded) input.write(`${JSON.stringify(message)}\n`); };
  const request = (method, params) => new Promise(resolve => {
    if (!input || input.writableEnded) { resolve({ error: { message: 'Codex закрыт' } }); return; }
    const id = next++;
    pending.set(id, resolve);
    send({ id, method, params });
  });
  const end = () => {
    for (const resolve of pending.values()) resolve({ error: { message: 'Codex закрыт' } });
    pending.clear();
    if (input && !input.writableEnded) input.end();
    if (child) setTimeout(() => { if (child.exitCode === null) child.kill('SIGTERM'); }, 3000).unref();
  };
  const entry = tasks.get(command.taskId);
  bindCancel(command.taskId, emitter);
  // A message the person adds joins the running turn; between turns there is none to join.
  if (entry) entry.say = async said => {
    if (!threadId || !turnId || finished) return false;
    const answer = await request('turn/steer', { threadId, expectedTurnId: turnId, input: [{ type: 'text', text: said, text_elements: [] }] });
    return !answer.error;
  };
  const allowed = verdict => verdict.allow === true;
  const ask = async (tool, details) => {
    if (always.has(tool)) return { allow: true };
    const answer = await askPerson(command.taskId, emitter, { kind: 'tool', tool, command: clip(details.command || '', 1500), text: clip(details.text || '', 300), path: clip(details.path || '', 300) });
    if (answer.allow && answer.always) always.add(tool);
    return answer;
  };
  // Codex's requests to us, answered while its notes keep coming.
  const answerRequest = async message => {
    const params = message.params || {};
    const decision = (verdict, list, sticky) => allowed(verdict)
      ? (verdict.always && sticky && (!list || list.includes('acceptForSession')) ? 'acceptForSession' : 'accept')
      : (!list || list.includes('decline') ? 'decline' : 'cancel');
    switch (message.method) {
      case 'item/commandExecution/requestApproval': {
        if (config.allow !== 'full') return { decision: decision({ allow: false }, params.availableDecisions) };
        const verdict = await ask('Bash', { command: unwrapShell(params.command || ''), text: params.reason || '' });
        return { decision: decision(verdict, params.availableDecisions, true) };
      }
      case 'item/fileChange/requestApproval': {
        const paths = (changes.get(params.itemId) || []).map(change => relativeTo(workspace.dir, change.path));
        const verdict = await ask('Edit', { path: paths.join(', ') || params.grantRoot || '', text: params.reason || '' });
        return { decision: decision(verdict, null, true) };
      }
      case 'item/permissions/requestApproval': {
        const wants = [params.permissions?.network ? 'сеть' : '', params.permissions?.fileSystem ? 'файлы вне папки' : ''].filter(Boolean).join(', ');
        const verdict = await ask('Permissions', { text: [params.reason, wants].filter(Boolean).join(' · ') });
        const granted = Object.fromEntries(Object.entries(params.permissions || {}).filter(([, value]) => value));
        return allowed(verdict) ? { permissions: granted, scope: 'turn' } : { permissions: {}, scope: 'turn' };
      }
      case 'item/tool/requestUserInput': {
        const list = (params.questions || []).slice(0, 4);
        const questions = cleanQuestions(list.map(item => ({ question: item.question, header: item.header, options: item.options || [] })));
        const answer = questions.length ? await askPerson(command.taskId, emitter, { kind: 'question', questions }) : { failed: true };
        const answers = {};
        list.forEach((item, at) => {
          const said = answer.answers?.[questions[at]?.question];
          if (item.id && said) answers[item.id] = { answers: [String(said)] };
        });
        return { answers };
      }
      case 'mcpServer/elicitation/request': return { action: 'decline', content: null, _meta: null };
      default: throw Object.assign(new Error(`dotop не знает запрос ${message.method}`), { code: -32601 });
    }
  };
  // Steps of a subagent belong to the call that started it: the site shows them inside it.
  const parentOf = thread => thread && thread !== threadId && subagents.has(thread) ? { parent: subagents.get(thread) } : null;
  const onItem = async (method, item, thread) => {
    const parent = parentOf(thread);
    if (thread && thread !== threadId && !parent) return;
    const extra = parent || {};
    const done = method === 'item/completed';
    switch (item.type) {
      case 'agentMessage':
        if (!done) { if (!parent) { text = ''; draft.set('', ''); } return; }
        if (!parent) { lastMessage = item.text || lastMessage; text = ''; }
        if (item.text?.trim()) emitter.push({ kind: 'text', text: clip(item.text, 12000), ...extra });
        return;
      case 'reasoning': {
        if (!done) { if (!parent) thinking = ''; return; }
        const said = [...(item.summary || []), ...(item.summary?.length ? [] : item.content || [])].join('\n\n');
        if (said.trim()) emitter.push({ kind: 'thinking', text: clip(said, 12000), ...extra });
        if (!parent) thinking = '';
        return;
      }
      case 'commandExecution':
        if (!done) emitter.push({ kind: 'tool', id: item.id, tool: 'bash', command: clip(unwrapShell(item.command), 1500), ...extra });
        else emitter.push({ kind: 'tool_result', id: item.id, ok: item.status === 'completed' && item.exitCode === 0, output: clip(item.aggregatedOutput || (item.status === 'declined' ? 'Команда не разрешена' : ''), 4000) });
        return;
      case 'fileChange':
        if (!done) { changes.set(item.id, item.changes || []); return; }
        changes.delete(item.id);
        if (item.status === 'completed' || item.status === 'applied' || !item.status) for (const step of await codexChanges(item, workspace)) emitter.push({ ...step, ...extra });
        return;
      case 'mcpToolCall': {
        if (!done) {
          emitter.push(item.server === 'dotop' ? { kind: 'tool', id: item.id, tool: 'dotop', name: item.tool || '', text: dotopLine(item.arguments), ...extra } : { kind: 'tool', id: item.id, tool: 'other', name: `${item.server || 'mcp'}.${item.tool || ''}`, text: item.arguments ? clip(JSON.stringify(item.arguments), 400) : '', ...extra });
          return;
        }
        const content = item.result?.content;
        const output = item.error?.message || (Array.isArray(content) ? content.map(part => part?.text || `[${part?.type}]`).join('\n') : '');
        emitter.push({ kind: 'tool_result', id: item.id, ok: item.status !== 'failed' && !item.error, output: clip(output, 4000) });
        return;
      }
      case 'collabAgentToolCall':
        if (!done) {
          for (const receiver of item.receiverThreadIds || []) subagents.set(receiver, item.id);
          emitter.push({ kind: 'tool', id: item.id, tool: 'agent', text: clip(item.prompt || item.tool || '', 300), ...extra });
        } else {
          for (const receiver of item.receiverThreadIds || []) subagents.set(receiver, item.id);
          const states = Object.values(item.agentsStates || {}).map(state => state?.message).filter(Boolean).join('\n\n');
          emitter.push({ kind: 'tool_result', id: item.id, ok: item.status !== 'failed', output: clip(states, 4000) });
        }
        return;
      case 'webSearch':
        if (done) emitter.push({ kind: 'tool', id: item.id, tool: 'web', text: item.query || item.action?.url || '', ...extra });
        return;
      case 'plan':
        if (done && item.text?.trim()) emitter.push({ kind: 'tool', id: item.id, tool: 'plan', text: clip(item.text, 6000), ...extra });
        return;
      case 'contextCompaction':
        if (done && !parent) emitter.push({ kind: 'notice', text: 'Беседа стала длинной: ИИ сжал её начало в краткое содержание' });
        return;
      default:
    }
  };
  const onNote = async (method, params) => {
    const thread = params.threadId || '';
    if (method === 'item/started' || method === 'item/completed') return onItem(method, params.item || {}, thread);
    if (thread && thread !== threadId) return;
    if (method === 'item/agentMessage/delta') { text += params.delta || ''; draft.set(text, ''); }
    else if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') { thinking += params.delta || ''; if (!text) draft.set('', thinking); }
    else if (method === 'item/reasoning/summaryPartAdded') thinking += thinking ? '\n\n' : '';
    else if (method === 'turn/plan/updated') emitter.push({ kind: 'tool', id: `plan-${params.turnId || turnId}`, tool: 'plan', todos: (params.plan || []).map(step => ({ text: clip(step.step, 300), status: step.status === 'inProgress' ? 'in_progress' : step.status === 'completed' ? 'completed' : 'pending' })) });
    else if (method === 'thread/tokenUsage/updated') tokens += (params.tokenUsage?.last?.inputTokens || 0) + (params.tokenUsage?.last?.outputTokens || 0);
    else if (method === 'turn/completed') {
      const turn = params.turn || {};
      if (turn.id && turnId && turn.id !== turnId) return;
      finished = turn.status === 'completed' ? 'done' : turn.status === 'interrupted' && emitter.cancelled ? 'cancelled' : 'error';
      if (finished === 'done') emitter.push({ kind: 'done', ok: true, text: clip(lastMessage, 12000), durationMs: Date.now() - started, tokens, sessionId: threadId });
      else if (finished === 'error') { const said = turn.error?.message || (turn.status === 'interrupted' ? 'Codex прервал задачу' : 'Ошибка Codex'); emitter.push({ kind: 'error', text: clip(said, 3000), hint: cloud ? '' : codexHint(said) }); }
      end();
    }
  };
  const begin = async () => {
    const init = await request('initialize', { clientInfo: { name: 'dotop', title: 'dotop', version: VERSION }, capabilities: { experimentalApi: false, requestAttestation: false } });
    if (init.error) { unsupported = true; return end(); }
    send({ method: 'initialized' });
    const settings = { cwd: workspace.dir, approvalPolicy, sandbox, developerInstructions: note, ...(model ? { model } : {}) };
    let opened = command.sessionId ? await request('thread/resume', { threadId: command.sessionId, ...settings }) : await request('thread/start', settings);
    // A thread Codex no longer has (its files were cleaned) starts afresh, with a word about it.
    if (opened.error && command.sessionId && opened.error.code !== -32601) {
      emitter.push({ kind: 'notice', text: 'Codex не нашёл прошлую беседу этого чата — начал новую' });
      opened = await request('thread/start', settings);
    }
    if (opened.error) {
      if (opened.error.code === -32601 || /unknown method|unknown variant|method not found/i.test(opened.error.message || '')) unsupported = true;
      else { finished = 'error'; emitter.push({ kind: 'error', text: clip(opened.error.message || 'Codex не открыл беседу', 3000), hint: cloud ? '' : codexHint(opened.error.message || '') }); }
      return end();
    }
    threadId = opened.result?.thread?.id || '';
    emitter.push({ kind: 'start', engine: cloud ? 'cloud-gpt' : 'codex', model: cloud ? '' : opened.result?.model || model || engine.model || '', sessionId: threadId, version: engine.version, mode });
    const turn = await request('turn/start', { threadId, input: [{ type: 'text', text: command.prompt, text_elements: [] }, ...(command.images || []).map(image => ({ type: 'localImage', path: image.file }))], ...(effort ? { effort } : {}) });
    if (turn.error) { finished = 'error'; emitter.push({ kind: 'error', text: clip(turn.error.message || 'Codex не начал задачу', 3000), hint: cloud ? '' : codexHint(turn.error.message || '') }); return end(); }
    turnId = turn.result?.turn?.id || turnId;
    if (emitter.cancelled) request('turn/interrupt', { threadId, turnId });
  };
  const result = await spawnEngine(command.taskId, engine.bin, args, workspace.dir, emitter, async message => {
    if (message.id !== undefined && message.id !== null && !message.method) {
      const resolve = pending.get(message.id);
      pending.delete(message.id);
      resolve?.(message);
      return;
    }
    if (message.id !== undefined && message.id !== null && message.method) {
      answerRequest(message)
        .then(answer => send({ id: message.id, result: answer }))
        .catch(error => send({ id: message.id, error: { code: error.code || -32603, message: error.message } }));
      return;
    }
    if (message.method === 'turn/started' && message.params?.threadId === threadId) turnId = message.params.turn?.id || turnId;
    if (message.method) await onNote(message.method, message.params || {});
  }, cloud ? { PROSTIM_CLOUD_TOKEN: cloudToken(command.taskId) } : null, spawned => {
    child = spawned;
    input = spawned.stdin;
    begin().catch(error => { finished ||= 'error'; emitter.push({ kind: 'error', text: clip(error.message, 3000) }); end(); });
    // «Стоп» interrupts the turn first: Codex saves the thread and ends it itself.
    return () => {
      if (!threadId || !turnId || finished) return false;
      request('turn/interrupt', { threadId, turnId });
      return true;
    };
  });
  end();
  mcp?.close();
  if (entry) delete entry.say;
  if (unsupported && !threadId) return 'unsupported';
  // A turn that ended on its own stays as it ended, even if «Стоп» came while Codex was closing.
  if (finished === 'done' || finished === 'error') return finished;
  if (emitter.cancelled) { emitter.push({ kind: 'error', text: 'Задача остановлена' }); return 'cancelled'; }
  if (!finished) { emitter.push({ kind: 'error', text: clip(result.stderr || `Codex завершился с кодом ${result.code}`, 3000), hint: cloud ? '' : codexHint(result.stderr || '') }); return 'error'; }
  return finished;
}

// «1 файл», «2 файла», «5 файлов».
function ruPlural(count, one, few, many) {
  const tens = Math.abs(count) % 100, units = tens % 10;
  if (tens > 10 && tens < 20) return many;
  return units === 1 ? one : units >= 2 && units <= 4 ? few : many;
}

async function runDemo(command, workspace, emitter) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  bindCancel(command.taskId, emitter);
  emitter.push({ kind: 'start', engine: 'demo', model: 'без модели', sessionId: '', version: VERSION, mode: 'read' });
  await wait(500);
  emitter.push({ kind: 'thinking', text: `Задача: «${command.prompt.slice(0, 200)}». Сначала посмотрю, что лежит в папке проекта.` });
  await wait(600);
  const { entries } = await walk(workspace.dir);
  const files = entries.filter(entry => !entry.dir);
  emitter.push({ kind: 'tool', id: 'demo-ls', tool: 'search', text: '**/*' });
  emitter.push({ kind: 'tool_result', id: 'demo-ls', ok: true, output: files.slice(0, 15).map(file => file.path).join('\n') || '(пусто)' });
  await wait(600);
  const readme = files.find(file => /^readme/i.test(path.basename(file.path))) || files.find(file => file.size < 200000);
  if (readme) {
    emitter.push({ kind: 'tool', id: 'demo-read', tool: 'read', path: readme.path });
    const content = await readProjectFile(workspace, readme.path).catch(() => ({ content: '' }));
    emitter.push({ kind: 'tool_result', id: 'demo-read', ok: true, output: clip(content.content || '', 600) });
    await wait(500);
  }
  if (emitter.cancelled) return 'cancelled';
  const real = engines.filter(engine => engine.id !== 'demo');
  const note = real.length ? real.map(engine => `${engine.label}: ${engine.note || 'не готов'}`).join('\n') : 'Claude Code и Codex на этом компьютере не найдены.';
  emitter.push({ kind: 'done', ok: true, text: `Демо-режим. В проекте «${workspace.name}» ${files.length} ${ruPlural(files.length, 'файл', 'файла', 'файлов')}${readme ? `, начал бы с ${readme.path}` : ''}.\n\nЧтобы задачи выполняла модель:\n${note}`, durationMs: 2200, sessionId: '' });
  return 'done';
}

/* Connection loop */

async function listen() {
  let delay = 1000;
  for (;;) {
    try {
      engines = await detectEngines();
      enginesAt = Date.now();
      const greeting = await hello(true);
      const names = config.workspaces.map(item => item.name).join(', ');
      const engineList = orderedEngines().map(engine => `${engine.label}${engine.ok ? '' : ' (не готов)'}`).join(', ');
      console.log(`✓ Подключено к ${config.server}\n  Компьютер: ${config.name} · предел: ${config.allow}\n  Проекты: ${names}\n  Движки: ${engineList}`);
      if (!greeting.deviceId) throw new Error('сервер не ответил');
      const response = await fetch(`${config.server}/api/agent/stream`, { headers: authHeaders });
      if (response.status === 401) { console.error('Сайт не узнал этот компьютер. Привяжи заново: --code НОВЫЙ-КОД'); process.exit(1); }
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      delay = 1000;
      const heartbeat = setInterval(() => refreshEngines().catch(() => {}).then(() => hello()).catch(() => {}), 25000);
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for await (const chunk of response.body) {
          buffer += decoder.decode(chunk, { stream: true });
          let index;
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            let event = 'message';
            let data = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data += line.slice(5).trim();
            }
            if (event === 'cmd' && data) { try { handleCommand(JSON.parse(data)); } catch {} }
          }
        }
      } finally {
        clearInterval(heartbeat);
      }
      console.log('… соединение закрыто, переподключаюсь');
    } catch (error) {
      console.log(`… нет связи с сайтом (${error.message}), повтор через ${Math.round(delay / 1000)} с`);
    }
    await new Promise(resolve => setTimeout(resolve, delay));
    delay = Math.min(30000, delay * 2);
  }
}

process.on('SIGINT', () => { console.log('\nАгент остановлен'); process.exit(0); });
listen();
