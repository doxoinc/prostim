#!/usr/bin/env node
// Repeats a recording of dotop in a browser without a window, on this computer:
//
//   node replay-run.mjs <key> http://localhost:8080/ [--shot frame.png] [--real]
//
// The same taps, the same time and the same random numbers go into the game at the given address; at the end the
// program writes whether the run was the same, what errors the game gave, and saves the last frame. Needs Node 18+
// and Chrome, Edge, Brave or Chromium (or CHROME_PATH). Nothing to install, nothing leaves this computer.
//
// Exit code: 0 — repeated, no errors in the game; 1 — repeated, there were errors; 2 — could not repeat.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const HOME = 'https://dotop.app';
const args = process.argv.slice(2);
const flag = name => { const at = args.indexOf(name); return at < 0 ? '' : args.splice(at, 2)[1] || ''; };
const has = name => { const at = args.indexOf(name); if (at < 0) return false; args.splice(at, 1); return true; };
const shot = path.resolve(flag('--shot') || path.join(os.tmpdir(), 'dotop-replay.png'));
const real = has('--real');
const [ticket, page] = args;
const say = text => process.stdout.write(`${text}\n`);
const stop = text => { say(text); process.exit(2); };
const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

if (!ticket || !page) stop('Usage: node replay-run.mjs KEY http://localhost:8080/ [--shot frame.png] [--real]');
const source = /^https?:/.test(ticket) ? new URL(ticket) : new URL(`/api/replays/${encodeURIComponent(ticket)}`, HOME);
const home = source.origin;
const key = source.pathname.split('/').pop();
let address;
try { address = new URL(page); } catch { stop(`Not a page address: ${page}`); }

async function findBrowser() {
  const local = process.env.LOCALAPPDATA || '';
  const programs = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], local].filter(Boolean);
  const known = [
    process.env.CHROME_PATH,
    ...['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Google Chrome Canary', 'Google Chrome for Testing'].flatMap(name => [`/Applications/${name}.app/Contents/MacOS/${name}`, path.join(os.homedir(), `Applications/${name}.app/Contents/MacOS/${name}`)]),
    ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].flatMap(name => [`/usr/bin/${name}`, `/usr/local/bin/${name}`, `/snap/bin/${name}`]),
    ...programs.flatMap(root => [path.join(root, 'Google/Chrome/Application/chrome.exe'), path.join(root, 'Microsoft/Edge/Application/msedge.exe')])
  ].filter(Boolean);
  const found = known.find(file => existsSync(file));
  if (found) return found;
  // A browser Playwright or Puppeteer has brought along.
  for (const root of [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright'), path.join(os.homedir(), '.cache/puppeteer'), path.join(local, 'ms-playwright')]) {
    const files = existsSync(root) ? await readdir(root, { recursive: true }).catch(() => []) : [];
    const file = files.find(item => /(^|[\\/])(chrome|headless_shell|chrome-headless-shell|Chromium|Google Chrome for Testing)(\.exe)?$/.test(item) && !/\.app$/.test(item));
    if (file) return path.join(root, file);
  }
  return '';
}

let tape;
let recorder;
try {
  const [record, script] = await Promise.all([fetch(new URL(`/api/replays/${key}`, home)), fetch(new URL('/replay.js', home))]);
  if (record.status === 404) stop('No such recording: the key is wrong, or the recording is already deleted.');
  if (!record.ok || !script.ok) stop(`The server answered ${record.status}. Try again.`);
  tape = await record.json();
  recorder = await script.text();
} catch (error) { stop(`Could not download the recording: ${error.message}`); }
if (!tape.log?.length) stop(`This recording cannot be repeated exactly. Its steps and errors as text: ${home}/api/replays/${key}?text`);

const program = await findBrowser();
if (!program) stop(`Chrome not found. Set CHROME_PATH. The steps and errors as text: ${home}/api/replays/${key}?text`);
const profile = await mkdtemp(path.join(os.tmpdir(), 'dotop-replay-'));
const browser = spawn(program, [
  '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-extensions',
  '--enable-unsafe-swiftshader', ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
let lastWords = '';
browser.stderr.on('data', data => { lastWords = (lastWords + data).slice(-600); });

async function close(code) {
  clearTimeout(limit);
  browser.kill();
  await new Promise(resolve => { browser.exitCode === null ? browser.once('exit', resolve) : resolve(); setTimeout(resolve, 2000); });
  await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  process.exit(code);
}
const limit = setTimeout(() => { say('The replay did not finish in time.'); close(2); }, (real ? tape.ms : Math.min(tape.ms, 60000)) + 90000);
browser.once('error', error => { say(`Chrome did not start: ${error.message}`); close(2); });

// Chrome's own protocol over two pipes: a JSON message, then a zero.
let count = 0;
const waiting = new Map();
const heard = [];
let session = '';
let rest = Buffer.alloc(0);
browser.stdio[4].on('data', data => {
  rest = Buffer.concat([rest, data]);
  for (let end = rest.indexOf(0); end >= 0; end = rest.indexOf(0)) {
    const message = JSON.parse(rest.subarray(0, end).toString());
    rest = rest.subarray(end + 1);
    if (message.id) { const { resolve, reject } = waiting.get(message.id) || {}; waiting.delete(message.id); message.error ? reject?.(new Error(message.error.message)) : resolve?.(message.result); } else heard.push(message);
  }
});
browser.stdio[3].on('error', () => {});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  count += 1;
  waiting.set(count, { resolve, reject });
  browser.stdio[3].write(`${JSON.stringify({ id: count, method, params, ...(session ? { sessionId: session } : {}) })}\0`);
});
const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;

try {
  const { targetInfos } = await send('Target.getTargets');
  const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find(item => item.type === 'page').targetId, flatten: true });
  session = sessionId;
  const [width, height, scale] = tape.size;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: Math.round(width), height: Math.round(height), deviceScaleFactor: scale || 1, mobile: Boolean(tape.touch) });
  if (tape.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: Math.min(16, tape.touch) });
  await send('Emulation.setUserAgentOverride', { userAgent: tape.ua, acceptLanguage: tape.languages.join(',') });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (window.top === window) { window.__dotopHome = ${JSON.stringify(home)};\n${recorder}\n}` });
  address.searchParams.set('dotop-replay', key);
  if (!real) address.searchParams.set('dotop-speed', 'fast');
  const opened = await send('Page.navigate', { url: address.href });
  if (opened.errorText) { say(`The page did not open: ${address.origin} (${opened.errorText}). Start the game's local server and try again.`); await close(2); }

  let state = null;
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, 150));
    // The page's own frames and timers belong to the replay: the program asks from outside.
    state = await evaluate('window.__dotopReplay ? JSON.parse(JSON.stringify(window.__dotopReplay)) : null').catch(() => state);
    if (state?.done || browser.exitCode !== null) break;
  }
  if (!state?.done || state.failed) { say(`The replay did not start${state?.failed ? `: ${state.failed}` : ''}.`); await close(2); }
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(shot, Buffer.from(data, 'base64'));

  const errors = (state.errors || []).filter(item => item.kind !== 'warning');
  const before = (tape.errors || []).filter(item => item.kind !== 'warning');
  say(`Recording ${clock(tape.ms)} repeated at ${address.origin}${address.pathname}, screen ${Math.round(width)}x${Math.round(height)}.`);
  say(state.matched ? `The run was exactly the same as the player's (checks: ${state.checks}).` : `From ${clock(state.at)} the run went another way than the player's. That is expected when the code has changed since.`);
  say(before.length ? `Errors the player had: ${before.length}` : 'The player had no errors in the console.');
  for (const item of before.slice(0, 5)) say(`  ${clock(item.at)}  ${item.text}`);
  say(errors.length ? `Errors now: ${errors.length}` : 'No errors in the console now.');
  for (const item of errors.slice(0, 10)) say(`  ${clock(item.at)}  ${item.text}${item.where ? `\n         ${item.where}` : ''}`);
  say(`Last frame: ${shot}`);
  await close(errors.length ? 1 : 0);
} catch (error) {
  say(`The replay broke off: ${error.message}${lastWords ? `\n${lastWords.trim()}` : ''}`);
  await close(2);
}
