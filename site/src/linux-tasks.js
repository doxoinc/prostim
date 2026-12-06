// Tasks of the dotop agent of this phone (phone.js) run by Claude Code or Codex in this browser's Linux
// (linux.js). The project's files go into the Linux as a tar archive, the program works on them in
// ~/dotop/<project> on the person's own account, and what it changed comes back into the phone's project.
// Its steps go to the site as the desktop agent sends them (agent/prostim-agent.mjs: runClaude, runCodexExec).
//
// The Linux is the sandbox: the programs run without asking before commands, and in «Анализ» nothing comes back.
// Folders a program makes for itself (node_modules, .git, caches) stay in the Linux between tasks and never come
// back to the phone.
import { ensureLinux, checkEngines, linuxEngines, HEAVY } from './linux.js';

export const EXCLUDED = ['node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache', '.claude', '.codex', '.next'];
// The biggest file that comes back from the Linux; bigger ones stay there.
const PULL_LIMIT_KB = 20 * 1024;
const TEXT_LIMIT = 2 * 1024 * 1024;
const MODEL_ID = /^[A-Za-z0-9][\w.:-]{0,63}$/;
const SESSION_ID = /^[\w-]{8,80}$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const TITLES = { claude: 'Claude Code', codex: 'Codex' };
const LOGIN = /not logged in|please run \/login|invalid api key|authentication|401|unauthori|log in/i;

const clip = (text, limit) => { const value = String(text ?? ''); return value.length > limit ? `${value.slice(0, limit)}…` : value; };
const encoder = new TextEncoder();
const signInHint = engine => `Войди в ${TITLES[engine]}: «ИИ-мир → Подключить → Этот телефон» → «Подключить Claude Code или Codex».`;

/* tar, as GNU tar reads and writes it: 512-byte blocks, a long name in a «././@LongLink» entry before its file. */

function tarHeader(name, size, type) {
  const block = new Uint8Array(512);
  const put = (text, offset, length) => block.set(encoder.encode(text).subarray(0, length), offset);
  const octal = (value, length) => `${value.toString(8).padStart(length - 1, '0')}\0`;
  put(name, 0, 100);
  put(octal(0o644, 8), 100, 8);
  put(octal(1000, 8), 108, 8);
  put(octal(1000, 8), 116, 8);
  put(octal(size, 12), 124, 12);
  put(octal(Math.floor(Date.now() / 1000), 12), 136, 12);
  block.fill(32, 148, 156);
  block[156] = type.charCodeAt(0);
  put('ustar  \0', 257, 8);
  let sum = 0;
  for (const byte of block) sum += byte;
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return block;
}

// [{ path, bytes }] → one archive.
export function tarPack(entries) {
  const parts = [];
  const padded = bytes => { parts.push(bytes); const rest = bytes.length % 512; if (rest) parts.push(new Uint8Array(512 - rest)); };
  for (const { path, bytes } of entries) {
    const name = encoder.encode(path);
    if (name.length > 100) { parts.push(tarHeader('././@LongLink', name.length + 1, 'L')); padded(Uint8Array.of(...name, 0)); }
    parts.push(tarHeader(path, bytes.length, '0'));
    padded(bytes);
  }
  parts.push(new Uint8Array(1024));
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

// An archive → its files [{ path, bytes }], «./» taken off the names; folders, links and the rest are skipped.
export function tarUnpack(archive) {
  const decoder = new TextDecoder();
  const field = (offset, length) => { const bytes = archive.subarray(offset, offset + length); const end = bytes.indexOf(0); return decoder.decode(end < 0 ? bytes : bytes.subarray(0, end)); };
  const files = [];
  let longName = '';
  for (let at = 0; at + 512 <= archive.length;) {
    const head = at;
    if (archive.subarray(head, head + 512).every(byte => byte === 0)) break;
    const size = parseInt(field(head + 124, 12).trim() || '0', 8) || 0;
    const type = String.fromCharCode(archive[head + 156] || 48);
    // POSIX ustar («ustar\0») may split a long name into a prefix; GNU («ustar  ») uses «L» entries instead.
    const prefix = field(head + 257, 8) === 'ustar' ? field(head + 345, 155) : '';
    const body = archive.subarray(head + 512, head + 512 + size);
    at = head + 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = decoder.decode(body).replace(/\0+$/, ''); continue; }
    const name = longName || (prefix ? `${prefix}/${field(head, 100)}` : field(head, 100));
    longName = '';
    if (type !== '0' && type !== '\0' && type !== '7') continue;
    const path = name.replace(/^(\.\/)+/, '');
    if (path && !path.endsWith('/')) files.push({ path, bytes: body.slice() });
  }
  return files;
}

/* The project in the Linux */

const excluded = path => path.split('/').some(part => EXCLUDED.includes(part));
const prune = EXCLUDED.map(name => `-name '${name}'`).join(' -o ');
const folderOf = key => String(key || 'project').replace(/[^\w.-]+/g, '_').replace(/^\.+/, '_').slice(0, 80) || 'project';

// Text the phone keeps as text: UTF-8, no NUL, not too big. Anything else is kept as a file.
export function asText(bytes) {
  if (bytes.length > TEXT_LIMIT || bytes.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}
const recordBytes = async record => record.blob ? new Uint8Array(await record.blob.arrayBuffer()) : encoder.encode(record.text || '');

// The phone's files into ~/dotop/<project>: files gone from the phone go from the Linux too (its own folders stay).
async function push(vm, folder, records) {
  const entries = [];
  for (const record of records) if (!excluded(record.path)) entries.push({ path: record.path, bytes: await recordBytes(record) });
  const script = `${HEAVY}set -e; d="$HOME/dotop/$1"; mkdir -p "$d"; cd "$d"; find . -mindepth 1 \\( ${prune} \\) -prune -o -type f -print0 | xargs -0 -r rm -f; tar -xf - --no-same-owner; pwd`;
  const result = await vm.exec('sh', ['-c', script, 'sh', folder], { input: tarPack(entries), timeout: 300000 });
  if (result.exitCode !== 0) throw new Error(`Файлы проекта не попали в Linux: ${clip(result.stderr, 400)}`);
  return result.stdout.trim().split('\n').pop();
}

// What the program left in the folder: the changed files back into the phone's project, the deleted ones deleted.
export async function pull(vm, folder, records, files) {
  const script = `cd "$HOME/dotop/$1" && find . \\( ${prune} \\) -prune -o -type f -size -${PULL_LIMIT_KB}k -print0 | tar --null --format=gnu -cf - -T -`;
  const result = await vm.exec('sh', ['-c', script, 'sh', folder], { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024, timeout: 300000 });
  if (result.exitCode !== 0) throw new Error(`Не получилось забрать файлы из Linux: ${clip(new TextDecoder().decode(result.stderr), 400)}`);
  const before = new Map(records.map(record => [record.path, record]));
  const changed = [];
  const seen = new Set();
  for (const { path, bytes } of tarUnpack(result.stdout)) {
    if (excluded(path)) continue;
    seen.add(path);
    const old = before.get(path);
    const text = asText(bytes);
    if (old && (old.text != null ? text === old.text : old.blob && old.blob.size === bytes.length && (await recordBytes(old)).every((byte, index) => byte === bytes[index]))) continue;
    await files.put(path, text ?? new Blob([bytes]));
    changed.push({ path, kind: old ? 'edit' : 'add', before: old?.text ?? null, after: text });
  }
  for (const record of records) {
    if (seen.has(record.path) || excluded(record.path) || (record.size || 0) > PULL_LIMIT_KB * 1024) continue;
    await files.remove(record.path);
    changed.push({ path: record.path, kind: 'delete', before: record.text ?? null, after: null });
  }
  return changed;
}

// The lines that changed: what is the same at the start and the end is left out.
export function lineDiff(before, after, limit = 60) {
  const old = before == null ? [] : String(before).split('\n');
  const next = after == null ? [] : String(after).split('\n');
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start += 1;
  let end = 0;
  while (end < old.length - start && end < next.length - start && old[old.length - 1 - end] === next[next.length - 1 - end]) end += 1;
  return [...old.slice(start, old.length - end).map(text => ({ type: '-', text })), ...next.slice(start, next.length - end).map(text => ({ type: '+', text }))]
    .slice(0, limit).map(line => ({ type: line.type, text: clip(line.text, 300) }));
}

/* Running a program */

// The program's stdout as JSON lines; stderr's end kept for the error. Resolves with how it ended.
async function runLines(sub, onEvent) {
  let stderr = '';
  const errors = (async () => {
    const reader = sub.stderr.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) { const { value, done } = await reader.read(); if (done) break; stderr = (stderr + value).slice(-6000); }
  })().catch(() => {});
  const reader = sub.stdout.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ done: true }));
    if (done) break;
    buffer += value;
    for (let newline = buffer.indexOf('\n'); newline >= 0; newline = buffer.indexOf('\n')) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith('{')) continue;
      let event = null;
      try { event = JSON.parse(line); } catch { continue; }
      await onEvent(event);
    }
  }
  await errors;
  const end = await sub.ended.catch(() => ({ type: 'lost' }));
  return { end, stderr };
}

const relative = (root, file) => {
  const value = String(file || '');
  return value.startsWith(`${root}/`) ? value.slice(root.length + 1) : value === root ? '' : value;
};

export function claudeTool(block, root) {
  const input = block.input || {};
  const base = { kind: 'tool', id: block.id, name: block.name };
  switch (block.name) {
    case 'Read': return { ...base, tool: 'read', path: relative(root, input.file_path) };
    case 'Edit': return { ...base, tool: 'edit', path: relative(root, input.file_path), diff: lineDiff(input.old_string, input.new_string) };
    case 'MultiEdit': return { ...base, tool: 'edit', path: relative(root, input.file_path), diff: (input.edits || []).flatMap(edit => lineDiff(edit.old_string, edit.new_string, 30)).slice(0, 100) };
    case 'Write': return { ...base, tool: 'write', path: relative(root, input.file_path), diff: String(input.content || '').split('\n').slice(0, 40).map(text => ({ type: '+', text: clip(text, 300) })) };
    case 'NotebookEdit': return { ...base, tool: 'edit', path: relative(root, input.notebook_path) };
    case 'Bash': return { ...base, tool: 'bash', command: clip(input.command, 1500), text: input.description || '' };
    case 'Grep': return { ...base, tool: 'search', text: input.pattern || '', path: relative(root, input.path) };
    case 'Glob': return { ...base, tool: 'search', text: input.pattern || '' };
    case 'LS': return { ...base, tool: 'read', path: relative(root, input.path) };
    case 'TodoWrite': return { ...base, tool: 'plan', todos: (input.todos || []).map(todo => ({ text: todo.content || todo.activeForm || '', status: todo.status || 'pending' })) };
    case 'ExitPlanMode': return { ...base, tool: 'plan', text: clip(input.plan, 6000) };
    case 'WebFetch': return { ...base, tool: 'web', text: input.url || '' };
    case 'WebSearch': return { ...base, tool: 'web', text: input.query || '' };
    case 'Task': case 'Agent': return { ...base, tool: 'agent', text: input.description || input.prompt?.slice(0, 200) || '' };
    default: return { ...base, tool: 'other', text: clip(JSON.stringify(input), 400) };
  }
}

const toolOutput = content => typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part.type === 'text' ? part.text : `[${part.type}]`).join('\n') : JSON.stringify(content ?? '');

// What dotop tells the program about where it works.
function note(workspace, mode) {
  return [
    `Ты работаешь через dotop: это Linux в браузере телефона человека, проект «${workspace.name}» — копия файлов с телефона в текущей папке.`,
    'Изменённые и новые файлы папки после задачи вернутся в проект на телефоне; node_modules, .git, .venv и кэши остаются только здесь.',
    mode === 'read' ? 'Режим «Анализ»: только читай и отвечай, файлы не меняй — изменения не вернутся.' : 'Сайт или игру из файлов человек откроет кнопкой «Превью» в dotop: index.html в корне или в папке, пути в коде — относительные.',
    'Пиши по-русски, если человек пишет по-русски. В конце — коротко, что сделано и что проверить.'
  ].join('\n');
}

// Words as the model writes them: the site shows them before the message is whole.
function drafts(emitter) {
  let text = '';
  let sent = 0;
  return {
    take(event) {
      if (event?.type === 'message_start') text = '';
      else if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        text += event.delta.text || '';
        if (Date.now() - sent > 250 && text.trim()) { sent = Date.now(); emitter.push({ kind: 'draft', text: clip(text, 12000) }); }
      }
    },
    reset() { text = ''; }
  };
}

async function runClaude(vm, root, command, workspace, mode, emitter, entry) {
  const prompt = command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt;
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', mode === 'read' ? 'plan' : 'bypassPermissions', '--append-system-prompt', note(workspace, mode),
    ...(MODEL_ID.test(command.model || '') ? ['--model', command.model] : []), ...(EFFORTS.includes(command.effort) ? ['--effort', command.effort] : []), ...(SESSION_ID.test(command.sessionId || '') ? ['--resume', command.sessionId] : [])];
  const sub = await vm.spawn('bash', ['-lc', `${HEAVY}exec claude "$@"`, 'claude', ...args], { pty: false, cwd: root, env: { LANG: 'C.UTF-8' }, timeout: 120000 });
  if (entry) entry.cancel = () => { emitter.cancelled = true; try { sub.kill('SIGINT'); setTimeout(() => { try { sub.kill('SIGKILL'); } catch {} }, 4000); } catch {} };
  sub.stdin.close().catch(() => {});
  const draft = drafts(emitter);
  let final = null;
  const { end, stderr } = await runLines(sub, async event => {
    const parent = typeof event.parent_tool_use_id === 'string' && event.parent_tool_use_id ? { parent: event.parent_tool_use_id } : {};
    if (event.type === 'stream_event') { if (!parent.parent) draft.take(event.event); return; }
    if (event.type === 'system' && event.subtype === 'init') emitter.push({ kind: 'start', engine: 'claude', model: event.model || '', sessionId: event.session_id || '', version: event.claude_code_version || '', mode });
    else if (event.type === 'assistant') {
      draft.reset();
      for (const block of event.message?.content || []) {
        if (block.type === 'text' && block.text?.trim()) emitter.push({ kind: 'text', text: clip(block.text, 12000), ...parent });
        else if (block.type === 'thinking' && block.thinking?.trim()) emitter.push({ kind: 'thinking', text: clip(block.thinking, 12000), ...parent });
        else if (block.type === 'tool_use') emitter.push({ ...claudeTool(block, root), ...parent });
      }
    } else if (event.type === 'user') {
      for (const block of event.message?.content || []) if (block.type === 'tool_result') emitter.push({ kind: 'tool_result', id: block.tool_use_id, ok: !block.is_error, output: clip(toolOutput(block.content), 4000) });
    } else if (event.type === 'result') {
      const text = String(event.result || '');
      const ok = !event.is_error && event.subtype === 'success' && !(event.num_turns <= 1 && LOGIN.test(text));
      final = { kind: ok ? 'done' : 'error', ok, text: clip(text, 12000), costUsd: event.total_cost_usd ?? null, durationMs: event.duration_ms ?? null, turns: event.num_turns ?? null, sessionId: event.session_id || '', hint: !ok && LOGIN.test(text) ? signInHint('claude') : '' };
    }
  });
  return final || { kind: 'error', text: clip(stderr || `Claude Code завершился (${end.type === 'exit' ? `код ${end.code}` : end.type})`, 3000), hint: LOGIN.test(stderr) ? signInHint('claude') : '' };
}

async function runCodex(vm, root, command, workspace, mode, emitter, entry, before, version) {
  const prompt = `${command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt}\n\n— Заметка dotop: ${note(workspace, mode)}`;
  const base = ['exec', '--json', '--skip-git-repo-check', '-c', 'approval_policy="never"', '-c', 'sandbox_mode="danger-full-access"',
    ...(MODEL_ID.test(command.model || '') ? ['-c', `model="${command.model}"`] : []), ...(['low', 'medium', 'high'].includes(command.effort) ? ['-c', `model_reasoning_effort="${command.effort}"`] : [])];
  const args = SESSION_ID.test(command.sessionId || '') ? [...base, 'resume', command.sessionId, prompt] : [...base, prompt];
  const sub = await vm.spawn('bash', ['-lc', `${HEAVY}exec codex "$@"`, 'codex', ...args], { pty: false, cwd: root, env: { LANG: 'C.UTF-8' }, timeout: 120000 });
  if (entry) entry.cancel = () => { emitter.cancelled = true; try { sub.kill('SIGINT'); setTimeout(() => { try { sub.kill('SIGKILL'); } catch {} }, 4000); } catch {} };
  sub.stdin.close().catch(() => {});
  const started = Date.now();
  let final = null;
  let lastMessage = '';
  let sessionId = command.sessionId || '';
  const { end, stderr } = await runLines(sub, async event => {
    const item = event.item || {};
    if (event.type === 'thread.started') { sessionId = event.thread_id || sessionId; emitter.push({ kind: 'start', engine: 'codex', model: MODEL_ID.test(command.model || '') ? command.model : '', sessionId, version, mode }); }
    else if (event.type === 'item.started' && item.type === 'command_execution') emitter.push({ kind: 'tool', id: item.id, tool: 'bash', command: clip(String(item.command || '').replace(/^\S*(?:bash|sh)\s+-l?c\s+/, ''), 1500) });
    else if (event.type === 'item.completed' && item.type === 'command_execution') emitter.push({ kind: 'tool_result', id: item.id, ok: item.exit_code === 0, output: clip(item.aggregated_output, 4000) });
    else if (event.type === 'item.completed' && item.type === 'agent_message') { lastMessage = item.text || ''; emitter.push({ kind: 'text', text: clip(item.text, 12000) }); }
    else if (event.type === 'item.completed' && item.type === 'reasoning' && item.text?.trim()) emitter.push({ kind: 'thinking', text: clip(item.text, 12000) });
    else if (event.type === 'item.completed' && item.type === 'file_change') {
      for (const change of item.changes || []) {
        const path = relative(root, change.path);
        const kind = change.kind?.type || change.kind;
        // The file as it is now, against what the phone gave: the lines that changed.
        const now = kind === 'delete' ? null : await vm.exec('cat', [`${root}/${path}`], { timeout: 20000, maxBuffer: TEXT_LIMIT }).then(result => result.stdout, () => null);
        emitter.push({ kind: 'tool', id: `${item.id}-${path}`, tool: kind === 'add' ? 'write' : kind === 'delete' ? 'delete' : 'edit', path, diff: lineDiff(before.get(path)?.text ?? null, now) });
      }
    } else if ((event.type === 'item.completed' || event.type === 'item.updated') && item.type === 'todo_list') emitter.push({ kind: 'tool', id: item.id, tool: 'plan', todos: (item.items || []).map(todo => ({ text: todo.text, status: todo.completed ? 'completed' : 'pending' })) });
    else if (event.type === 'item.completed' && item.type === 'web_search') emitter.push({ kind: 'tool', id: item.id, tool: 'web', text: item.query || '' });
    else if (event.type === 'item.completed' && item.type === 'error' && !/unrecognized configuration|deprecated/i.test(item.message || '')) emitter.push({ kind: 'notice', text: clip(item.message, 2000) });
    else if (event.type === 'turn.completed') final = { kind: 'done', ok: true, text: clip(lastMessage, 12000), durationMs: Date.now() - started, tokens: (event.usage?.input_tokens || 0) + (event.usage?.output_tokens || 0), sessionId };
    else if (event.type === 'turn.failed' || (event.type === 'error' && !/^Reconnecting/i.test(event.message || ''))) { const text = event.error?.message || event.message || 'Ошибка Codex'; final = { kind: 'error', text: clip(text, 3000), hint: LOGIN.test(text) ? signInHint('codex') : '' }; }
  });
  return final || { kind: 'error', text: clip(stderr.replace(/^.*Reading additional input from stdin.*$/m, '').trim() || `Codex завершился (${end.type === 'exit' ? `код ${end.code}` : end.type})`, 3000), hint: LOGIN.test(stderr) ? signInHint('codex') : '' };
}

// A task of the site: `files` is the phone's project (all, put, remove), `entry` the task's record in phone.js,
// whose cancel this sets.
export async function runLinuxTask({ command, workspace, mode, engine, emitter, entry, accountId, files }) {
  emitter.flush('running');
  const title = TITLES[engine];
  const known = linuxEngines(accountId)?.[engine];
  if (!known?.signedIn) { await emitter.finish('error', [{ kind: 'error', text: `${title} не подключён в Linux этого телефона`, hint: signInHint(engine) }]); return; }
  if (entry) entry.cancel = () => { emitter.cancelled = true; };
  let vm;
  try {
    emitter.push({ kind: 'notice', text: `Запускаю ${title} в Linux этого телефона` });
    vm = await ensureLinux({ accountId });
  } catch (error) {
    await emitter.finish('error', [{ kind: 'error', text: `Linux не запустился: ${error.message}`, hint: 'Открой «ИИ-мир → Подключить → Этот телефон» и запусти Linux там.' }]);
    return;
  }
  const folder = folderOf(workspace.key);
  let records = [];
  let root = '';
  try {
    records = await files.all();
    root = await push(vm, folder, records);
  } catch (error) {
    await emitter.finish('error', [{ kind: 'error', text: error.message }]);
    return;
  }
  if (emitter.cancelled) { await emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена' }]); return; }
  const before = new Map(records.map(record => [record.path, record]));
  let final;
  try {
    final = engine === 'claude' ? await runClaude(vm, root, command, workspace, mode, emitter, entry) : await runCodex(vm, root, command, workspace, mode, emitter, entry, before, known.version || '');
  } catch (error) {
    final = { kind: 'error', text: clip(error.message || String(error), 3000) };
  }
  // What it changed comes back to the phone, also after a stop or an error: the work done is kept.
  if (mode !== 'read') {
    try {
      const changed = await pull(vm, folder, records, files);
      if (changed.length) emitter.push({ kind: 'notice', text: `Файлы проекта на телефоне обновлены: ${changed.length}` });
      const pages = changed.filter(change => change.kind !== 'delete' && /\.html?$/i.test(change.path)).map(change => change.path);
      if (pages.length && final?.kind === 'done') emitter.push({ kind: 'preview', port: 0, path: pages.includes('index.html') ? '' : pages.find(page => page.endsWith('/index.html'))?.replace(/index\.html$/, '') ?? pages[0] });
    } catch (error) {
      emitter.push({ kind: 'error', text: error.message });
    }
  }
  if (final?.hint) checkEngines().catch(() => {});
  if (emitter.cancelled) { await emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена' }]); return; }
  await emitter.finish(final.kind === 'done' ? 'done' : 'error', [final]);
}
