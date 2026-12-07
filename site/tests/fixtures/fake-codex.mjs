// Codex as the phone's Linux runs it (src/linux-tasks.js), for the tests. «app-server»: JSON-RPC on its input and
// output — a thread, a turn that runs a command and answers after a moment, a message added to the running turn
// (turn/steer) and a stop (turn/interrupt). With FAKE_CODEX_OLD=1 it has no app server, as an old Codex. «exec»:
// the events of `codex exec --json`.
import readline from 'node:readline';

const out = message => process.stdout.write(`${JSON.stringify(message)}\n`);
const [command, ...rest] = process.argv.slice(2);

if (command === 'exec') {
  const prompt = rest[rest.indexOf('--') + 1] || '';
  out({ type: 'thread.started', thread_id: 'thread-exec' });
  out({ type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: `Сделано через exec: ${prompt.split('\n')[0]}` } });
  out({ type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 5 } });
  process.exit(0);
}
if (command !== 'app-server' || process.env.FAKE_CODEX_OLD === '1') {
  process.stderr.write(`error: unrecognized subcommand '${command}'\n`);
  process.exit(2);
}

const thread = 'thread-1';
const steered = [];
let turn = '';
let over = false;
readline.createInterface({ input: process.stdin }).on('line', line => {
  const message = JSON.parse(line);
  const { id, method, params = {} } = message;
  if (method === 'initialize') out({ id, result: { userAgent: 'codex-test' } });
  else if (method === 'thread/start' || method === 'thread/resume') out({ id, result: { thread: { id: thread }, model: 'gpt-test' } });
  else if (method === 'turn/start') {
    turn = 'turn-1';
    const prompt = params.input.find(item => item.type === 'text').text;
    const pictures = params.input.filter(item => item.type === 'localImage').map(item => item.path);
    out({ id, result: { turn: { id: turn } } });
    out({ method: 'turn/started', params: { threadId: thread, turn: { id: turn } } });
    out({ method: 'item/started', params: { threadId: thread, item: { type: 'commandExecution', id: 'c1', command: "/bin/bash -lc 'ls'" } } });
    out({ method: 'item/completed', params: { threadId: thread, item: { type: 'commandExecution', id: 'c1', status: 'completed', exitCode: 0, aggregatedOutput: 'index.html\n' } } });
    setTimeout(() => {
      if (over) return;
      over = true;
      out({ method: 'item/completed', params: { threadId: thread, item: { type: 'agentMessage', id: 'm1', text: `Сделано: ${prompt}${pictures.length ? `; картинки: ${pictures.join(', ')}` : ''}${steered.length ? `; учёл: ${steered.join(', ')}` : ''}` } } });
      out({ method: 'thread/tokenUsage/updated', params: { threadId: thread, tokenUsage: { last: { inputTokens: 100, outputTokens: 20 } } } });
      out({ method: 'turn/completed', params: { threadId: thread, turn: { id: turn, status: 'completed' } } });
    }, 500);
  } else if (method === 'turn/steer') {
    if (over || params.expectedTurnId !== turn) out({ id, error: { code: -32600, message: 'no active turn to steer' } });
    else { steered.push(params.input[0].text); out({ id, result: { turnId: turn } }); }
  } else if (method === 'turn/interrupt') {
    over = true;
    out({ id, result: {} });
    out({ method: 'turn/completed', params: { threadId: thread, turn: { id: turn, status: 'interrupted' } } });
  } else if (id !== undefined && method) out({ id, error: { code: -32601, message: `unknown method ${method}` } });
}).on('close', () => process.exit(0));
