// Tasks of the dotop agent of this phone (phone.js) run by Claude Code or Codex in this browser's Linux
// (linux.js). The project is the Linux's folder ~/dotop/<name>: the phone's own files, mounted (phone-files.js),
// so the program works on the project itself and nothing is copied in or out; what it changed is known from
// what it wrote. Its steps go to the site as the desktop agent sends them (agent/prostim-agent.mjs: runClaude,
// runCodexExec, runCodexServer).
//
// Messages the person adds while the task works reach the program as on a computer: Claude Code takes them on its
// input after the step it is on; Codex (its app server) adds them to the turn that runs.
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

// A picture for the model, as base64.
async function linuxBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return btoa(binary);
}

// Claude Code 2.x takes the conversation on its input (stream-json): the task with its pictures, then what the
// person adds while it works, each after the step it is on. It echoes each message it took; when it answered and
// took everything, its input closes and it ends. An older one gets the task as -p and reads pictures by path.
export const claudeTakesInput = version => !version || Number(String(version).split('.')[0]) >= 2;

export async function runClaude(vm, root, command, workspace, mode, emitter, entry, version) {
  const prompt = command.prompt.startsWith('-') ? ` ${command.prompt}` : command.prompt;
  const live = claudeTakesInput(version);
  const rest = ['--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', mode === 'read' ? 'plan' : 'bypassPermissions', '--append-system-prompt', note(workspace, mode),
    ...(MODEL_ID.test(command.model || '') ? ['--model', command.model] : []), ...(EFFORTS.includes(command.effort) ? ['--effort', command.effort] : []), ...(SESSION_ID.test(command.sessionId || '') ? ['--resume', command.sessionId] : [])];
  const args = live ? ['-p', '--input-format', 'stream-json', '--replay-user-messages', ...rest] : ['-p', prompt, ...rest];
  const sub = await vm.spawn('bash', ['-lc', `${HEAVY}exec claude "$@"`, 'claude', ...args], { pty: false, cwd: root, env: { LANG: 'C.UTF-8' }, timeout: 120000 });
  let input = null;
  let written = 0;
  let taken = 0;
  let idle = null;
  const send = message => { if (input) input.write(`${JSON.stringify(message)}\n`).catch(() => {}); };
  const say = text => send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null });
  const close = () => { clearTimeout(idle); if (input) { const open = input; input = null; open.close().catch(() => {}); } };
  if (entry) entry.cancel = () => { emitter.cancelled = true; close(); try { sub.kill('SIGINT'); setTimeout(() => { try { sub.kill('SIGKILL'); } catch {} }, 4000); } catch {} };
  if (live) {
    input = sub.stdin.getWriter();
    const pictures = await Promise.all((command.images || []).filter(image => image.blob).map(async image => ({ type: 'image', source: { type: 'base64', media_type: image.mime, data: await linuxBase64(image.blob) } }))).catch(() => []);
    if (pictures.length) send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }, ...pictures] }, parent_tool_use_id: null });
    else say(prompt);
    written = 1;
    if (entry) entry.say = text => { if (!input) return false; clearTimeout(idle); say(text); written += 1; return true; };
  } else sub.stdin.close().catch(() => {});
  const draft = drafts(emitter);
  let final = null;
  const { end, stderr } = await runLines(sub, async event => {
    const parent = typeof event.parent_tool_use_id === 'string' && event.parent_tool_use_id ? { parent: event.parent_tool_use_id } : {};
    if (event.type === 'stream_event') { if (!parent.parent) draft.take(event.event); return; }
    // The echo of a message it took from its input (text, not a tool's answer).
    if (event.type === 'user' && live && (typeof event.message?.content === 'string' || (event.message?.content || []).some(block => block.type === 'text'))) { taken += 1; return; }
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
      // A message the person added is still to come: this answer is not the last. Should its echo never come,
      // the input closes after a minute and a half of quiet.
      if (live && ok && written > 1 && taken < written) { clearTimeout(idle); idle = setTimeout(close, 90000); return; }
      close();
    }
  });
  close();
  if (entry) delete entry.say;
  return final || { kind: 'error', text: clip(stderr || `Claude Code завершился (${end.type === 'exit' ? `код ${end.code}` : end.type})`, 3000), hint: LOGIN.test(stderr) ? signInHint('claude') : '' };
}

// Codex: its app server, which takes messages into the running turn (turn/steer) and stops a turn gently
// (turn/interrupt); `codex exec` for a Codex without one. Which one a version has is remembered for the tab.
const codexServers = new Map();
export async function runCodex(vm, root, command, workspace, mode, emitter, entry, fs, version) {
  if (codexServers.get(version) !== false) {
    const final = await runCodexServer(vm, root, command, workspace, mode, emitter, entry, fs, version);
    if (final !== 'unsupported') { codexServers.set(version, true); return final; }
    codexServers.set(version, false);
    if (emitter.cancelled) return { kind: 'error', text: 'Задача остановлена' };
  }
  return runCodexExec(vm, root, command, workspace, mode, emitter, entry, fs, version);
}

// The lines a file change of Codex made: the file now against what it was when the task first touched it.
async function codexFileSteps(vm, root, fs, item, extra = {}) {
  const steps = [];
  for (const change of item.changes || []) {
    const path = relative(root, change.path);
    const kind = change.kind?.type || change.kind;
    const now = kind === 'delete' ? null : await vm.exec('cat', [`${root}/${path}`], { timeout: 20000, maxBuffer: TEXT_LIMIT }).then(result => result.stdout, () => null);
    steps.push({ kind: 'tool', id: `${item.id}-${path}`, tool: kind === 'add' ? 'write' : kind === 'delete' ? 'delete' : 'edit', path, diff: lineDiff(fs.before(path), now), ...extra });
  }
  return steps;
}

const shellLine = line => clip(String(line || '').replace(/^\S*(?:bash|sh)\s+-l?c\s+/, ''), 1500);

async function runCodexServer(vm, root, command, workspace, mode, emitter, entry, fs, version) {
  const model = MODEL_ID.test(command.model || '') ? command.model : undefined;
  const effort = CODEX_EFFORTS.includes(command.effort) ? command.effort : undefined;
  const sub = await vm.spawn('bash', ['-lc', `${HEAVY}exec codex app-server`], { pty: false, cwd: root, env: { LANG: 'C.UTF-8' }, timeout: 120000 });
  const input = sub.stdin.getWriter();
  const started = Date.now();
  const pending = new Map();
  let open = true;
  let next = 1;
  let threadId = '';
  let turnId = '';
  let final = null;
  let unsupported = false;
  let lastMessage = '';
  let tokens = 0;
  let text = '';
  let drafted = 0;
  const send = message => { if (open) input.write(`${JSON.stringify(message)}\n`).catch(() => {}); };
  const request = (method, params) => new Promise(resolve => {
    if (!open) { resolve({ error: { message: 'Codex закрыт' } }); return; }
    const id = next++;
    pending.set(id, resolve);
    send({ id, method, params });
  });
  let killer = null;
  const end = () => {
    for (const resolve of pending.values()) resolve({ error: { message: 'Codex закрыт' } });
    pending.clear();
    if (open) { open = false; input.close().catch(() => {}); }
    killer ||= setTimeout(() => { try { sub.kill('SIGTERM'); } catch {} }, 3000);
  };
  // «Стоп» interrupts the turn: Codex saves the thread and ends it; a Codex that does not is killed.
  if (entry) entry.cancel = () => {
    emitter.cancelled = true;
    if (threadId && turnId && !final) request('turn/interrupt', { threadId, turnId });
    else end();
    setTimeout(() => { try { sub.kill('SIGKILL'); } catch {} }, 8000);
  };
  // A message the person adds joins the running turn; between turns there is none to join.
  if (entry) entry.say = async said => {
    if (!threadId || !turnId || final) return false;
    const answer = await request('turn/steer', { threadId, expectedTurnId: turnId, input: [{ type: 'text', text: said, text_elements: [] }] });
    return !answer.error;
  };
  const answerRequest = async message => {
    switch (message.method) {
      // The Linux is the sandbox: nothing is asked before commands (approvalPolicy «never»), and a question of
      // the model gets no answer here.
      case 'item/commandExecution/requestApproval': case 'item/fileChange/requestApproval': return { decision: mode === 'read' ? 'decline' : 'accept' };
      case 'item/tool/requestUserInput': return { answers: {} };
      case 'mcpServer/elicitation/request': return { action: 'decline', content: null, _meta: null };
      default: throw Object.assign(new Error(`dotop не знает запрос ${message.method}`), { code: -32601 });
    }
  };
  const onItem = async (method, item, thread) => {
    if (thread && thread !== threadId) return;
    const done = method === 'item/completed';
    switch (item.type) {
      case 'agentMessage':
        text = '';
        if (done) { lastMessage = item.text || lastMessage; if (item.text?.trim()) emitter.push({ kind: 'text', text: clip(item.text, 12000) }); }
        return;
      case 'reasoning': {
        const said = [...(item.summary || []), ...(item.summary?.length ? [] : item.content || [])].join('\n\n');
        if (done && said.trim()) emitter.push({ kind: 'thinking', text: clip(said, 12000) });
        return;
      }
      case 'commandExecution':
        if (!done) emitter.push({ kind: 'tool', id: item.id, tool: 'bash', command: shellLine(item.command) });
        else emitter.push({ kind: 'tool_result', id: item.id, ok: item.status === 'completed' && item.exitCode === 0, output: clip(item.aggregatedOutput || '', 4000) });
        return;
      case 'fileChange':
        if (done && (item.status === 'completed' || item.status === 'applied' || !item.status)) for (const step of await codexFileSteps(vm, root, fs, item)) emitter.push(step);
        return;
      case 'webSearch':
        if (done) emitter.push({ kind: 'tool', id: item.id, tool: 'web', text: item.query || item.action?.url || '' });
        return;
      case 'plan':
        if (done && item.text?.trim()) emitter.push({ kind: 'tool', id: item.id, tool: 'plan', text: clip(item.text, 6000) });
        return;
      case 'contextCompaction':
        if (done) emitter.push({ kind: 'notice', text: 'Беседа стала длинной: ИИ сжал её начало в краткое содержание' });
        return;
      default:
    }
  };
  const onNote = async (method, params) => {
    const thread = params.threadId || '';
    if (method === 'item/started' || method === 'item/completed') return onItem(method, params.item || {}, thread);
    if (thread && thread !== threadId) return;
    if (method === 'turn/started') turnId = params.turn?.id || turnId;
    else if (method === 'item/agentMessage/delta') {
      text += params.delta || '';
      if (Date.now() - drafted > 250 && text.trim()) { drafted = Date.now(); emitter.push({ kind: 'draft', text: clip(text, 12000) }); }
    } else if (method === 'turn/plan/updated') emitter.push({ kind: 'tool', id: `plan-${params.turnId || turnId}`, tool: 'plan', todos: (params.plan || []).map(step => ({ text: clip(step.step, 300), status: step.status === 'inProgress' ? 'in_progress' : step.status === 'completed' ? 'completed' : 'pending' })) });
    else if (method === 'thread/tokenUsage/updated') tokens += (params.tokenUsage?.last?.inputTokens || 0) + (params.tokenUsage?.last?.outputTokens || 0);
    else if (method === 'turn/completed') {
      const turn = params.turn || {};
      if (turn.id && turnId && turn.id !== turnId) return;
      if (turn.status === 'completed') final = { kind: 'done', ok: true, text: clip(lastMessage, 12000), durationMs: Date.now() - started, tokens, sessionId: threadId };
      else if (turn.status === 'interrupted' && emitter.cancelled) final = { kind: 'error', text: 'Задача остановлена' };
      else { const said = turn.error?.message || (turn.status === 'interrupted' ? 'Codex прервал задачу' : 'Ошибка Codex'); final = { kind: 'error', text: clip(said, 3000), hint: LOGIN.test(said) ? signInHint('codex') : '' }; }
      end();
    }
  };
  const begin = async () => {
    const init = await request('initialize', { clientInfo: { name: 'dotop', title: 'dotop', version: '1' }, capabilities: { experimentalApi: false, requestAttestation: false } });
    if (init.error) { unsupported = true; return end(); }
    send({ method: 'initialized' });
    const settings = { cwd: root, approvalPolicy: 'never', sandbox: 'danger-full-access', developerInstructions: note(workspace, mode), ...(model ? { model } : {}) };
    let opened = SESSION_ID.test(command.sessionId || '') ? await request('thread/resume', { threadId: command.sessionId, ...settings }) : await request('thread/start', settings);
    // A thread Codex no longer has starts afresh, with a word about it.
    if (opened.error && command.sessionId && opened.error.code !== -32601) {
      emitter.push({ kind: 'notice', text: 'Codex не нашёл прошлую беседу этого чата — начал новую' });
      opened = await request('thread/start', settings);
    }
    if (opened.error) {
      if (opened.error.code === -32601 || /unknown method|unknown variant|method not found/i.test(opened.error.message || '')) unsupported = true;
      else final = { kind: 'error', text: clip(opened.error.message || 'Codex не открыл беседу', 3000), hint: LOGIN.test(opened.error.message || '') ? signInHint('codex') : '' };
      return end();
    }
    threadId = opened.result?.thread?.id || '';
    emitter.push({ kind: 'start', engine: 'codex', model: opened.result?.model || model || '', sessionId: threadId, version, mode });
    const turn = await request('turn/start', { threadId, input: [{ type: 'text', text: command.prompt, text_elements: [] }, ...(command.images || []).map(image => ({ type: 'localImage', path: `${root}/${image.file}` }))], ...(effort ? { effort } : {}) });
    if (turn.error) { final = { kind: 'error', text: clip(turn.error.message || 'Codex не начал задачу', 3000), hint: LOGIN.test(turn.error.message || '') ? signInHint('codex') : '' }; return end(); }
    turnId = turn.result?.turn?.id || turnId;
    if (emitter.cancelled) request('turn/interrupt', { threadId, turnId });
  };
  const beginning = begin().catch(error => { final ||= { kind: 'error', text: clip(error.message, 3000) }; end(); });
  const { end: ended, stderr } = await runLines(sub, async message => {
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
    if (message.method) await onNote(message.method, message.params || {});
  });
  end();
  await beginning;
  clearTimeout(killer);
  if (entry) delete entry.say;
  if (unsupported && !threadId) return 'unsupported';
  if (final) return final;
  if (emitter.cancelled) return { kind: 'error', text: 'Задача остановлена' };
  return { kind: 'error', text: clip(stderr.trim() || `Codex завершился (${ended.type === 'exit' ? `код ${ended.code}` : ended.type})`, 3000), hint: LOGIN.test(stderr) ? signInHint('codex') : '' };
}

async function runCodexExec(vm, root, command, workspace, mode, emitter, entry, fs, version) {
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
    else if (event.type === 'item.started' && item.type === 'command_execution') emitter.push({ kind: 'tool', id: item.id, tool: 'bash', command: shellLine(item.command) });
    else if (event.type === 'item.completed' && item.type === 'command_execution') emitter.push({ kind: 'tool_result', id: item.id, ok: item.exit_code === 0, output: clip(item.aggregated_output, 4000) });
    else if (event.type === 'item.completed' && item.type === 'agent_message') { lastMessage = item.text || ''; emitter.push({ kind: 'text', text: clip(item.text, 12000) }); }
    else if (event.type === 'item.completed' && item.type === 'reasoning' && item.text?.trim()) emitter.push({ kind: 'thinking', text: clip(item.text, 12000) });
    else if (event.type === 'item.completed' && item.type === 'file_change') { for (const step of await codexFileSteps(vm, root, fs, item)) emitter.push(step); }
    else if ((event.type === 'item.completed' || event.type === 'item.updated') && item.type === 'todo_list') emitter.push({ kind: 'tool', id: item.id, tool: 'plan', todos: (item.items || []).map(todo => ({ text: todo.text, status: todo.completed ? 'completed' : 'pending' })) });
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
    final = engine === 'claude' ? await runClaude(vm, root, command, workspace, mode, emitter, entry, known.version || '') : await runCodex(vm, root, command, workspace, mode, emitter, entry, fs, known.version || '');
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
