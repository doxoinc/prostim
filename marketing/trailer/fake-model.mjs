// A local stand-in for the site's cheap OpenAI-compatible model, so «Разбор с ИИ» can run in the trailer without
// a key or the network. It answers /v1/chat/completions the way the triage asks: one JSON object with a reading
// for every numbered comment. The readings are written here for the demo comments of seed2.mjs (by words in
// them), with a short pause like a real model. Listens on 127.0.0.1 only.
//   node fake-model.mjs 4209
import http from 'node:http';

const port = Number(process.argv[2] || 4209);
const readings = [
  [/фонарь гаснет после сохранения/iu, ['bug'], 'high', 'Фонарь гаснет после загрузки сохранения на втором острове'],
  [/у меня тоже фонарь/iu, ['bug'], 'high', 'Подтверждают: фонарь гаснет после загрузки'],
  [/вылетает.*меню/iu, ['bug'], 'high', 'Вылет при выходе в меню во время катсцены'],
  [/зависает лодка/iu, ['bug'], 'high', 'Лодка застревает у маяка — дальше не пройти'],
  [/пропадает текст/iu, ['bug'], 'medium', 'Пропадает текст в диалогах'],
  [/тормозит в метель/iu, ['perf'], 'medium', 'FPS падает до 20 в метель на ноутбуке'],
  [/инверси/iu, ['ux'], 'medium', 'Нужна инверсия управления лодкой на геймпаде'],
  [/фоторежим/iu, ['idea'], 'medium', 'Просят фоторежим'],
  [/собаку/iu, ['idea'], 'low', 'Спутник-собака, которая находит тропинки'],
  [/кооп/iu, ['idea'], 'low', 'Кооператив на двоих'],
  [/звук ветра/iu, ['improve'], 'low', 'Объёмнее звук ветра в наушниках'],
  [/зеркал/iu, ['balance'], 'medium', 'Загадка с зеркалами слишком сложная без подсказок'],
  [/на телефонах\?/iu, ['question'], 'low', 'Когда выйдет на телефонах'],
  [/музыка нереально/iu, ['praise'], '', 'Хвалят музыку на третьем маяке'],
  [/свет и музыка/iu, ['praise'], '', 'Прошёл пролог за вечер, ждёт полную версию'],
  [/пингвин|мем:/iu, 'joke'],
  [/подпишись|раздаю/iu, 'spam']
];

function read(n, text) {
  const found = readings.find(([pattern]) => pattern.test(text));
  if (!found) return { n, tags: [], noise: 'reaction', priority: '', summary: '' };
  if (typeof found[1] === 'string') return { n, tags: [], noise: found[1], priority: '', summary: '' };
  return { n, tags: found[1], noise: '', priority: found[2], summary: found[3] };
}

http.createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  let body = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
  const prompt = String(body.messages?.at(-1)?.content || '');
  const items = prompt.split('\n').filter(line => /^#\d+/.test(line)).map(line => read(Number(/^#(\d+)/.exec(line)[1]), line.slice(line.indexOf(': ') + 2)));
  await new Promise(done => setTimeout(done, 2500));
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ model: 'deepseek-chat', choices: [{ message: { role: 'assistant', content: JSON.stringify({ items }) } }], usage: { prompt_tokens: 2400, completion_tokens: 600 } }));
}).listen(port, '127.0.0.1', () => console.log('fake model on', port));
