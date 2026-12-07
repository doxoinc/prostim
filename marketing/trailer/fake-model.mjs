// A local stand-in for the site's cheap OpenAI-compatible model, so «Разбор с ИИ» can run in the trailer without
// a key or the network. It answers /v1/chat/completions the way the triage asks: one JSON object with a reading
// for every numbered comment. The readings are written here for the comments under «Кадр» in seed2.mjs (by words
// in them), with a short pause like a real model. Listens on 127.0.0.1 only.
//   node fake-model.mjs 4209
import http from 'node:http';

const port = Number(process.argv[2] || 4209);
const readings = [
  [/у меня тоже тень/iu, ['bug'], 'high', 'Подтверждают: тень обрезается при экспорте'],
  [/обрезает тень|тень обрезается/iu, ['bug'], 'high', 'Экспорт в PNG обрезает тень'],
  [/вставка из буфера/iu, ['bug'], 'high', 'Не работает вставка из буфера на Windows'],
  [/размыт/iu, ['bug'], 'high', 'На ретине скриншоты размытые'],
  [/подпись пропадает/iu, ['bug'], 'medium', 'Подпись пропадает после смены фона'],
  [/подтормаживает/iu, ['perf'], 'medium', 'Редактор тормозит на 4K-скриншотах'],
  [/слайдер/iu, ['ux'], 'medium', 'Отступ хотят вводить числом, а не слайдером'],
  [/gif/iu, ['idea'], 'medium', 'Экспорт сразу в GIF'],
  [/пресеты размеров/iu, ['idea'], 'medium', 'Пресеты размеров под Telegram и VK'],
  [/пресеты фонов/iu, ['idea'], 'low', 'Свои пресеты фонов'],
  [/мягче/iu, ['improve'], 'low', 'Мягче тень, как в macOS'],
  [/linux/iu, ['question'], 'low', 'Будет ли версия для Linux'],
  [/каждый день/iu, ['praise'], '', 'Пользуются каждый день для постов'],
  [/dribbble/iu, ['praise'], '', 'Скриншот за 10 секунд выглядит как с Dribbble'],
  [/фича|мем:/iu, 'joke'],
  [/подпишись|раздаю/iu, 'spam'],
  // The fourth cut's English reviews (timeline4.js)
  [/shadow gets cut off on export too/iu, ['bug'], 'high', 'Confirmed: export cuts off the shadow'],
  [/cuts off the shadow|cuts the shadow/iu, ['bug'], 'high', 'PNG export cuts off the shadow'],
  [/paste from clipboard/iu, ['bug'], 'high', 'Paste from clipboard fails on Windows'],
  [/blurry/iu, ['bug'], 'high', 'Screenshots are blurry on Retina'],
  [/caption disappears/iu, ['bug'], 'medium', 'Caption disappears after a backdrop change'],
  [/straight to gif/iu, ['idea'], 'medium', 'Export straight to GIF'],
  [/size presets/iu, ['idea'], 'medium', 'Size presets for Telegram and X'],
  [/backdrop presets/iu, ['idea'], 'low', 'Own backdrop presets'],
  [/softer/iu, ['improve'], 'low', 'A softer shadow, like in macOS'],
  [/every day/iu, ['praise'], '', 'Used every day for posts'],
  [/meme:/iu, 'joke'],
  [/follow my channel|promo codes/iu, 'spam']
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
