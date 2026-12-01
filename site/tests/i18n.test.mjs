import test from 'node:test';
import assert from 'node:assert/strict';
import { collectKeys } from '../scripts/i18n.mjs';
import { I18N_EN } from '../src/i18n-en.js';
import { guessLang, pluralFor, translateFor, useDictionary } from '../src/i18n.js';
import { codeLetter } from '../server/mail.mjs';

useDictionary(I18N_EN);
const holes = text => (text.match(/\{\d+\}/g) || []).sort().join(',');

test('every piece of Russian interface text has an English line with the same {0}, {1}', async () => {
  const keys = await collectKeys();
  const missing = keys.filter(key => !(key in I18N_EN));
  assert.deepEqual(missing, [], `node scripts/i18n.mjs missing — then add them with node scripts/i18n.mjs write file.json`);
  const broken = Object.entries(I18N_EN).filter(([key, value]) => holes(key) !== holes(value) || !value.trim());
  assert.deepEqual(broken, []);
});

test('English: exact lines, lines with values, and Russian stays Russian', () => {
  assert.equal(translateFor('en', 'Лента'), 'Feed');
  assert.equal(translateFor('en', '  Лента  '), '  Feed  ', 'spaces around stay');
  assert.equal(translateFor('en', '5 мин назад'), '5 min ago');
  assert.equal(translateFor('en', 'Слайд 2 из 5'), 'Slide 2 of 5');
  assert.equal(translateFor('en', 'Компьютер «Мак» подключён'), 'Computer “Мак” connected', 'a name inside is kept');
  assert.equal(translateFor('en', 'Сетка · 3. Нажми — крупнее'), 'Grid · 3. Tap for larger', 'an interface word inside is translated too');
  assert.equal(translateFor('ru', 'Лента'), 'Лента');
  assert.equal(translateFor('en', 'Привет, мир'), 'Привет, мир', 'text the dictionary does not know');
});

test('a value never cuts a word, and a short line does not take somebody’s text for itself', () => {
  assert.equal(translateFor('en', '2 ч 5 мин'), '2 h 5 min');
  assert.equal(translateFor('en', 'Введи его, чтобы sign in to dotop.'), 'Enter it to sign in to dotop.', '«{0} ч{1}» does not read «чтобы»');
  assert.equal(translateFor('en', 'Кто-то из нас'), 'Кто-то из нас', '«{0} из {1}» is for numbers, not for a comment');
  assert.equal(translateFor('en', '3 из 5'), '3 of 5');
});

test('lines the page joins from parts: each part, a name kept, units and words in small letters', () => {
  assert.equal(translateFor('en', 'Прототип · Приключение · PC · В разработке'), 'Prototype · Adventure · PC · In development');
  assert.equal(translateFor('en', '4 ядра · 16 ГБ · NVIDIA T4 · 16 ГБ'), '4 cores · 16 GB · NVIDIA T4 · 16 GB', 'a run of two parts is one line');
  assert.equal(translateFor('en', 'не в сети · был 7 ч назад · агент 0.10.0 · game'), 'offline · last seen 7 h ago · agent 0.10.0 · game');
  assert.equal(translateFor('en', 'Тест скриншотов · не в сети · был 7 ч назад'), 'Тест скриншотов · offline · last seen 7 h ago', 'a device name stays');
  assert.equal(translateFor('en', 'Кто-то из нас · Привет'), 'Кто-то из нас · Привет', 'nothing known — nothing changes');
  assert.equal(translateFor('en', 'Модель и рассуждения: Claude Code, высокое'), 'Model and reasoning: Claude Code, high');
  assert.equal(translateFor('en', 'Уровень 1, оценок пока нет. Подробнее'), 'Level 1, no ratings yet. Learn more');
  assert.equal(translateFor('en', 'Заканчивается Dec 1, 11:20 PM'), 'Ending Dec 1, 11:20 PM');
  assert.equal(translateFor('en', '123456 — код dotop'), '123456 — dotop code');
});

test('plural forms: Russian three, English one and many', () => {
  assert.equal(pluralFor('ru', 1, 'искра', 'искры', 'искр'), 'искра');
  assert.equal(pluralFor('ru', 3, 'искра', 'искры', 'искр'), 'искры');
  assert.equal(pluralFor('ru', 11, 'искра', 'искры', 'искр'), 'искр');
  assert.equal(pluralFor('en', 1, 'искра', 'искры', 'искр'), 'spark');
  assert.equal(pluralFor('en', 21, 'искра', 'искры', 'искр'), 'sparks');
});

test('the first language comes from the browser', () => {
  assert.equal(guessLang(['ru-RU', 'en']), 'ru');
  assert.equal(guessLang(['uk']), 'ru');
  assert.equal(guessLang(['en-US', 'de']), 'en');
  assert.equal(guessLang([]), 'ru', 'nothing known: the site’s own language');
});

test('the code letter goes out in the person’s language', () => {
  const english = codeLetter('123456', 'login', 'en');
  assert.equal(english.subject, '123456 — dotop code');
  assert.match(english.text, /^Your code: 123456\n\nEnter it to sign in to dotop\. The code is valid for 10 minutes\.\nIf this wasn’t you/);
  assert.match(english.html, /<html lang="en">[\s\S]*A code to sign in to dotop/);
  assert.doesNotMatch(english.text + english.html, /[А-Яа-яЁё]/);
  const russian = codeLetter('123456', 'register');
  assert.match(russian.text, /^Твой код: 123456\n\nВведи его, чтобы подтвердить почту/);
});
