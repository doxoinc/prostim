// Tasks of the dotop agent of this phone (phone.js) run by Claude Code or Codex in this browser's Linux
// (linux.js). The project is the Linux's folder ~/dotop/<name>: the phone's own files, mounted (phone-files.js),
// so the program works on the project itself and nothing is copied in or out; what it changed is known from
// what it wrote. Its steps go to the site as the desktop agent sends them (agent/prostim-agent.mjs: runClaude,
// runCodexExec).
//
// The Linux is the sandbox: the programs run without asking before commands, and in «Анализ» the folder is
// read-only for the task.
import { ensureLinux, checkEngines, linuxEngines, HEAVY } from './linux.js';
import { mountProject } from './phone-files.js';

const TEXT_LIMIT = 2 * 1024 * 1024;
const MODEL_ID = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
const SESSION_ID = /^[\w-]{8,80}$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CODEX_EFFORTS = [...EFFORTS, 'ultra'];
const TITLES = { claude: 'Claude Code', codex: 'Codex' };
const LOGIN = /not logged in|please run \/login|invalid api key|authentication|401|unauthori|log in/i;

const clip = (text, limit) => { const value = String(text ?? ''); return value.length > limit ? `${value.slice(0, limit)}…` : value; };
const signInHint = engine => `Войди в ${TITLES[engine]}: «ИИ-мир → Подключить → Этот телефон» → «Подключить Claude Code или Codex».`;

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
    `Ты работаешь через dotop: это Linux в браузере телефона человека. Текущая папка — сам проект «${workspace.name}», не копия: файлы хранятся на телефоне, и всё, что ты здесь меняешь, сразу сохраняется в проекте.`,
    'node_modules, .git, .venv и кэши тоже хранятся в проекте, но в «Файлах» dotop не показываются. Большие файлы не читай целиком без нужды.',
    mode === 'read' ? 'Режим «Анализ»: папка только для чтения — читай и отвечай, файлы не меняй.' : 'Сайт или игру из файлов человек откроет кнопкой «Превью» в dotop: index.html в корне или в папке, пути в коде — относительные.',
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

async function runCodex(vm, root, command, workspace, mode, emitter, entry, fs, version) {
  const prompt = `${command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt}\n\n— Заметка dotop: ${note(workspace, mode)}`;
  const base = ['exec', '--json', '--skip-git-repo-check', '-c', 'approval_policy="never"', '-c', 'sandbox_mode="danger-full-access"',
    ...(MODEL_ID.test(command.model || '') ? ['-c', `model="${command.model}"`] : []), ...(CODEX_EFFORTS.includes(command.effort) ? ['-c', `model_reasoning_effort="${command.effort}"`] : [])];
  // Pictures attached to the task with -i (it takes several values, so the prompt comes after --).
  const pictures = (command.images || []).flatMap(image => ['-i', `${root}/${image.file}`]);
  const args = SESSION_ID.test(command.sessionId || '') ? [...base, 'resume', ...pictures, '--', command.sessionId, prompt] : [...base, ...pictures, '--', prompt];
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
        // The file as it is now, against what it was when the task first touched it: the lines that changed.
        const now = kind === 'delete' ? null : await vm.exec('cat', [`${root}/${path}`], { timeout: 20000, maxBuffer: TEXT_LIMIT }).then(result => result.stdout, () => null);
        emitter.push({ kind: 'tool', id: `${item.id}-${path}`, tool: kind === 'add' ? 'write' : kind === 'delete' ? 'delete' : 'edit', path, diff: lineDiff(fs.before(path), now) });
      }
    } else if ((event.type === 'item.completed' || event.type === 'item.updated') && item.type === 'todo_list') emitter.push({ kind: 'tool', id: item.id, tool: 'plan', todos: (item.items || []).map(todo => ({ text: todo.text, status: todo.completed ? 'completed' : 'pending' })) });
    else if (event.type === 'item.completed' && item.type === 'web_search') emitter.push({ kind: 'tool', id: item.id, tool: 'web', text: item.query || '' });
    else if (event.type === 'item.completed' && item.type === 'error' && !/unrecognized configuration|deprecated/i.test(item.message || '')) emitter.push({ kind: 'notice', text: clip(item.message, 2000) });
    else if (event.type === 'turn.completed') final = { kind: 'done', ok: true, text: clip(lastMessage, 12000), durationMs: Date.now() - started, tokens: (event.usage?.input_tokens || 0) + (event.usage?.output_tokens || 0), sessionId };
    else if (event.type === 'turn.failed' || (event.type === 'error' && !/^Reconnecting/i.test(event.message || ''))) { const text = event.error?.message || event.message || 'Ошибка Codex'; final = { kind: 'error', text: clip(text, 3000), hint: LOGIN.test(text) ? signInHint('codex') : '' }; }
  });
  return final || { kind: 'error', text: clip(stderr.replace(/^.*Reading additional input from stdin.*$/m, '').trim() || `Codex завершился (${end.type === 'exit' ? `код ${end.code}` : end.type})`, 3000), hint: LOGIN.test(stderr) ? signInHint('codex') : '' };
}

// A task of the site: `entry` is the task's record in phone.js, whose cancel this sets; `workspaces` the phone's
// projects (two of the same name get different folders).
export async function runLinuxTask({ command, workspace, mode, engine, emitter, entry, accountId, workspaces = [] }) {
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
  let root = '';
  let fs = null;
  try {
    ({ root, fs } = await mountProject(vm, workspace, workspaces));
  } catch (error) {
    await emitter.finish('error', [{ kind: 'error', text: `Папка проекта не подключилась к Linux: ${clip(error.message, 400)}` }]);
    return;
  }
  if (emitter.cancelled) { await emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена' }]); return; }
  // From here on the project's folder remembers what the task first found in each file it changes.
  fs.begin({ readOnly: mode === 'read' });
  let final;
  try {
    final = engine === 'claude' ? await runClaude(vm, root, command, workspace, mode, emitter, entry) : await runCodex(vm, root, command, workspace, mode, emitter, entry, fs, known.version || '');
  } catch (error) {
    final = { kind: 'error', text: clip(error.message || String(error), 3000) };
  }
  // Everything it wrote is in the project already; what it changed is said, also after a stop or an error.
  try {
    const changed = await fs.end();
    if (changed.length) emitter.push({ kind: 'notice', text: `Файлы проекта на телефоне обновлены: ${changed.length}` });
    const pages = changed.filter(change => change.kind !== 'delete' && /\.html?$/i.test(change.path)).map(change => change.path);
    if (pages.length && final?.kind === 'done') emitter.push({ kind: 'preview', port: 0, path: pages.includes('index.html') ? '' : pages.find(page => page.endsWith('/index.html'))?.replace(/index\.html$/, '') ?? pages[0] });
  } catch (error) {
    emitter.push({ kind: 'error', text: error.message });
  }
  if (final?.hint) checkEngines().catch(() => {});
  if (emitter.cancelled) { await emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена' }]); return; }
  await emitter.finish(final.kind === 'done' ? 'done' : 'error', [final]);
}
