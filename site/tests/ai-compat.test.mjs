import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { aiAvailable, aiCommentPrompt, compatSettings } from '../server/ai.mjs';

test('a cheap OpenAI-compatible model (DeepSeek and the like) writes the prompt from a comment', async () => {
  const seen = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      seen.push({ url: request.url, auth: request.headers.authorization, body: JSON.parse(body) });
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content: '```json\n{"title":"Пауза по Esc","prompt":"Добавь меню паузы по Esc и проверь, что игра стоит."}\n```' } }] }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const env = { AI_COMPAT_URL: `http://127.0.0.1:${server.address().port}/v1/`, AI_COMPAT_KEY: 'k-test', AI_COMPAT_MODEL: 'deepseek-chat' };
  try {
    assert.equal(aiAvailable(env), true);
    assert.equal(compatSettings({ DEEPSEEK_API_KEY: 'x' }).url, 'https://api.deepseek.com');
    assert.equal(aiAvailable({}), false);
    const written = await aiCommentPrompt(env, 'Игрок: нет паузы');
    assert.equal(written.title, 'Пауза по Esc');
    assert.match(written.prompt, /Esc/);
    assert.equal(seen[0].url, '/v1/chat/completions');
    assert.equal(seen[0].auth, 'Bearer k-test');
    assert.equal(seen[0].body.model, 'deepseek-chat');
    assert.equal(seen[0].body.response_format.type, 'json_object');
    assert.match(seen[0].body.messages[0].content, /JSON Schema/);
  } finally {
    server.close();
  }
});
