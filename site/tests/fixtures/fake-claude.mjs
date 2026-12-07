// Claude Code as the phone's Linux runs it (src/linux-tasks.js, runClaude), for the tests. With --input-format
// stream-json it takes messages on its input, echoes each one when it takes it (--replay-user-messages) and
// answers them one after another: a message that comes while it works waits for the step it is on. It ends when
// its input closes and nothing is left to do. Without it, it answers the prompt of -p and ends.
import readline from 'node:readline';

const args = process.argv.slice(2);
const out = event => process.stdout.write(`${JSON.stringify(event)}\n`);
let turns = 0;
const answer = async (text, pictures = 0) => {
  out({ type: 'assistant', message: { content: [{ type: 'text', text: `Делаю: ${text}${pictures ? ` (картинок: ${pictures})` : ''}` }] } });
  await new Promise(resolve => setTimeout(resolve, 300));
  turns += 1;
  out({ type: 'result', subtype: 'success', is_error: false, result: `Готово: ${text}`, num_turns: turns, session_id: 'session-1', total_cost_usd: 0.01, duration_ms: 300 });
};

out({ type: 'system', subtype: 'init', model: 'claude-test', session_id: 'session-1', claude_code_version: '2.1.0' });
if (!args.includes('--input-format')) {
  await answer(args[args.indexOf('-p') + 1]);
  process.exit(0);
}
const queue = [];
let busy = false;
let closed = false;
async function work() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const message = queue.shift();
    out({ type: 'user', message });
    const parts = Array.isArray(message.content) ? message.content : [{ type: 'text', text: String(message.content) }];
    await answer(parts.filter(part => part.type === 'text').map(part => part.text).join(' '), parts.filter(part => part.type === 'image').length);
  }
  busy = false;
  if (closed) process.exit(0);
}
readline.createInterface({ input: process.stdin })
  .on('line', line => { const event = JSON.parse(line); if (event.type === 'user') { queue.push(event.message); work(); } })
  .on('close', () => { closed = true; if (!busy) process.exit(0); });
