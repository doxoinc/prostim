// The spot's script and its clock. `voice.mjs` cuts the narrator's take between phrases, adds air and writes
// voice/clock.json with every word's time and every shot's borders: Blender, the titles and the sound all read that.
export const FPS = 30, LEAD = 0.42, TAIL = 2.7;
// [id, what is said, seconds of air after it]
export const SCRIPT = [
  ['hook', 'Сделал игру, а играть некому?', 0.3],
  ['this', 'Это дотоп!', 0.5],
  ['open', 'Открыли — и уже играют.', 0.28],
  ['nodown', 'Без скачиваний!', 0.3],
  ['bug', 'Нашли баг?', 0.2],
  ['press', 'Одно нажатие —', 0.3],
  ['record', 'и запись у тебя!', 0.36],
  ['ai', 'ИИ чинит код', 0.22],
  ['phone', 'прямо в телефоне.', 0.34],
  ['out', 'Обновление —', 0.16],
  ['all', 'сразу у всех!', 0.38],
  ['helped', 'Кто помог —', 0.14],
  ['reward', 'тому награда.', 0.36],
  ['publish', 'Публикуй.', 0.14],
  ['improve', 'Улучшай.', 0.14],
  ['fly', 'Взлетай!', 0.62],
  ['name', 'Дотоп.', 0.24],
  ['dot', 'От точки —', 0.1],
  ['top', 'до топа!', 0]
];
// Every shot begins a little before its phrase: [shot, phrase, seconds before].
export const SHOTS = [['hall', null, 0], ['logo', 'this', 0.24], ['world', 'open', 0.3], ['bug', 'bug', 0.2], ['press', 'press', 0.14], ['jar', 'record', 0.18], ['arms', 'ai', 0.24], ['phone', 'phone', 0.16], ['wave', 'out', 0.2], ['award', 'helped', 0.24], ['key', 'publish', 0.16], ['grow', 'improve', 0.1], ['rocket', 'fly', 0.1], ['end', 'name', 0.34]];
