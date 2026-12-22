// The short's clock: what the narrator says, when each word sounds, and where the scenes change. `voice.mjs` cuts the
// recording and writes every word's time to voice/phrases.json. Without a recording the phrases stand on the draft times
// below and the words inside a phrase are spread by their length.
export const FPS = 60;
export const TAIL = 3.1; // seconds the last picture stays after the last word

// Every phrase is what is said between two pauses: [id, words, draft start, draft end].
export const DRAFT = [
  ['ready', 'Игра готова.', 0.45, 1.35],
  ['online', 'Она в сети.', 1.75, 2.55],
  ['silence', 'И… тишина.', 3.0, 4.1],
  ['look', 'А теперь смотри.', 5.0, 6.0],
  ['this', 'Это дотоп.', 6.4, 7.3],
  ['feed', 'Лента игр и приложений.', 8.1, 9.5],
  ['swipe', 'Один свайп — и ты уже внутри.', 9.9, 11.7],
  ['nodown', 'Без скачивания,', 12.1, 13.0],
  ['nostore', 'без магазинов.', 13.2, 14.1],
  ['broke', 'Что-то сломалось?', 15.0, 16.1],
  ['press', 'Одно нажатие —', 16.6, 17.5],
  ['record', 'и автор видит запись бага.', 17.7, 19.3],
  ['ai', 'Дальше работает ИИ.', 20.2, 21.5],
  ['finds', 'Находит ошибку,', 21.9, 22.8],
  ['fixes', 'чинит код,', 23.1, 23.8],
  ['builds', 'собирает обновление.', 24.1, 25.4],
  ['phone', 'Прямо в телефоне.', 25.9, 27.0],
  ['nopc', 'Компьютер не нужен.', 27.4, 28.6],
  ['out', 'Обновление вышло —', 29.5, 30.6],
  ['all', 'и у всех уже новая версия.', 30.8, 32.4],
  ['helper', 'А тому, кто помог, —', 32.9, 34.0],
  ['reward', 'награда.', 34.3, 35.0],
  ['play', 'Играют.', 35.9, 36.5],
  ['hint', 'Подсказывают.', 36.9, 37.8],
  ['back', 'Поддерживают.', 38.2, 39.1],
  ['higher', 'И с каждым кругом ты — выше.', 39.6, 41.4],
  ['dot', 'Начни с точки.', 42.3, 43.3],
  ['top', 'Дойди до топа.', 43.7, 44.7],
  ['name', 'Дотоп.', 45.7, 46.3],
  ['show', 'Покажи, что умеешь.', 46.8, 48.0]
];

export function clock(measured = null) {
  const phrases = {};
  for (const [id, text, start, end] of DRAFT) {
    const real = measured?.[id], a = real ? real[0][0] : start, b = real ? real.at(-1)[1] : end;
    const words = text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word));
    const weight = word => word.replace(/[^\p{L}\p{N}]/gu, '').length + 1.4;
    const total = words.reduce((sum, word) => sum + weight(word), 0);
    let at = a;
    phrases[id] = { text, start: a, end: b, words: words.map((word, i) => { if (real) return { word, start: real[i][0], end: real[i][1] }; const from = at; at += (b - a) * weight(word) / total; return { word, start: from, end: at }; }) };
  }
  const last = phrases[DRAFT.at(-1)[0]].end;
  const p = id => phrases[id];
  // The start of a phrase, or of its n-th word.
  const w = (id, n = 0) => phrases[id].words[n].start;
  // Scenes meet between phrases, a little before the next one is said.
  const cut = (id, before = 0.28) => phrases[id].start - before;
  const scenes = {
    silence: [0, cut('look', 0.5)], reveal: [cut('look', 0.5), cut('feed', 0.45)], play: [cut('feed', 0.45), cut('broke', 0.1)],
    bug: [cut('broke', 0.1), cut('ai', 0.35)], ai: [cut('ai', 0.35), cut('out', 0.3)], ship: [cut('out', 0.3), cut('play', 0.35)],
    climb: [cut('play', 0.35), cut('dot', 0.3)], end: [cut('dot', 0.3), last + TAIL]
  };
  return { phrases, p, w, scenes, DURATION: Math.round((last + TAIL) * FPS) / FPS };
}
