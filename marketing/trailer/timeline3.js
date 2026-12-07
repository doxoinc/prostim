// The third cut's clock, for trailer3.html and for music.mjs / render.mjs with CUT=3. No music, like the second cut:
// only the sounds of the interface. The first part keeps the second cut's step (0.4615 s) and shows what dotop is —
// a feed of games, sites and tools, a player's comment under a post, the comment as a task for the AI. The second
// part is the phone that works with no computer: the task goes to its author's iPhone, where Claude Code and Codex
// run in a Linux inside the browser, signed in with his own account; he leaves the project, walks the site with the
// agent's orb telling the step, goes to the home screen with the mini window over it and tucks it into a tongue;
// the chime, «Готово», the fix in the feed. Then what is new around the phone, and the logo.
export const FPS = 30;
export const BPM = 130;
export const BEAT = 60 / BPM;
const b = n => Math.round((0.403 + n * BEAT) * 1000) / 1000;

export const T = {
  words: [b(0), b(2), b(4), b(6)],  // выложи(проект); услышь(отзывы); почини(баг); «с телефона.»
  logo: b(9),                       // two ribbons cross, the arch of the mark draws itself, its dot drops in
  tile: b(10.5),                    // the tile grows behind the arch, the arch turns dark
  word: b(11.5),                    // the mark rises, «dotop» comes up letter by letter, then «.app»
  reading: b(13),                   // «do · top · app»
  phoneIn: b(15),                   // the tile grows into the phone
  feed: 8.15,                       // Мира's feed: Termy
  swipes: [9.55, 10.75],            // → Небесный кит → Кадр
  tapComments: 11.75,               // she taps «Комментарии» on «Кадр»
  sheet: 11.85,                     // the post's comments come up
  type: 12.55,                      // she taps the field and types the bug she found
  post: 13.95,                      // sent: her comment lands on top, highlighted
  lift: 14.6,                       // it lifts off the list
  turn: 15.3,                       // the phone turns over: its author Кирилл, «Задача для ИИ» from her comment
  dock: 16.0,                       // the comment comes down into the task's text
  send: 17.2,                       // «Отправить в ИИ-мир»: to the folder «kadr» on his iPhone
  linux: 17.75,                     // the Linux of this iPhone comes up: Claude Code and Codex
  connect: 18.3,                    // «Подключить»
  boot: 18.45,                      // «Запускаю Linux…»
  download: 19.15,                  // «Скачиваю Claude Code · 212 МБ»
  signin: 19.95,                    // the sign-in with his own Claude account
  ready: 20.75,                     // «Готово»
  done: 21.0,                       // «Подключён · 2.1.4»
  ws: 22.2,                         // the task runs: «Выполняется · Claude Code 2.1.4»
  wsEdit: 22.95,                    // its third step: an edit of src/export.ts
  leave: 23.6,                      // he taps «Главная»: the feed, the orb comes up with the step
  label2: 24.3,                     // the orb's step changes: «Изменяет export.ts»
  steam: 24.95,                     // Steam: the orb still there
  me: 26.0,                         // his profile: «Запускает команду»
  home: 27.4,                       // a swipe up to the home screen: the mini window comes up over it
  stash: 29.3,                      // dragged to the edge: only its tongue shows
  finish: 30.9,                     // the task is done: the tongue lights up, the window comes back with «Готово»
  back: 32.0,                       // a tap on the window: dotop again, the orb is green
  open: 32.9,                       // a tap on the orb: the project, the diff, the tests
  update: 33.85,                    // a warm ribbon wipes to Мира's feed: «Кадр» carries 2.0.1
  notice: 34.75,                    // Мира is told
  chips: 36.4,                      // the phone steps back; what is new in dotop comes up around it
  outro: 39.3,                      // the chips and the phone gather into the tile
  logo2: 39.7,                      // the arch draws itself on the tile, «dotop» comes up again
  cta: 41.8,
  final: 43.3,                      // one last pulse on the logo
  fade: 43.35,
  end: 45.3
};
export const DURATION = T.end;

// What Мира types under «Кадр», and how long the typing takes.
export const COMMENT = 'Нашла баг: экспорт обрезает тень, если она снизу';
export const TYPING = 1.0;

// The agent's orb over the pages Кирилл walks while the task runs: [from, icon, label]. The same words as the site's
// (agentStepLabel in src/app.js).
export const ORB = [
  [T.leave, 'file', 'Читает export.ts'],
  [T.label2, 'pen', 'Изменяет export.ts'],
  [T.me + 0.35, 'code', 'Запускает команду'],
  [T.finish, 'check', 'Готово — открыть']
];
// The mini window's bottom line (miniRunOf in src/app.js): the step, the command, «Готово».
export const MINI = [
  [T.home, 'Запускает команду'],
  [T.home + 0.9, '$ npm test'],
  [T.finish, 'Готово']
];
// What is new in dotop, around the phone at the end: [icon, words].
export const CHIPS = [
  ['sparkle', 'Claude Code и Codex'],
  ['terminal', 'Linux в браузере'],
  ['pip', 'Мини-окно'],
  ['lock', 'Экран блокировки'],
  ['mic', 'Задачи голосом'],
  ['branch', 'GitHub и Pages'],
  ['image', 'Картинки для ИИ'],
  ['chart', 'Статистика постов']
];
export const chipAt = index => T.chips + 0.35 + index * 0.24;

// The sounds of the interface (music.mjs, CUT=3): keys, taps, swipes, pops, whooshes, the agent's chime.
const typed = (at, count, length) => Array.from({ length: count }, (_, index) => ({ t: at + index * length / count, kind: 'key' }));
export const cues = [
  ...T.words.slice(0, 3).flatMap(at => typed(at, 8, 0.3)),
  { t: T.words[3], kind: 'thud' },
  { t: T.logo - 0.1, kind: 'whoosh', length: 0.9 },
  { t: T.logo + 0.9, kind: 'pop' },
  { t: T.tile, kind: 'thud' },
  { t: T.word + 0.25, kind: 'swipe' },
  { t: T.reading, kind: 'tick' },
  { t: T.phoneIn, kind: 'whoosh', length: 0.8 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.tapComments, kind: 'tap' }, { t: T.sheet, kind: 'whoosh', length: 0.4, soft: true },
  { t: T.type, kind: 'tap' },
  ...typed(T.type + 0.12, 20, TYPING),
  { t: T.post, kind: 'tap' }, { t: T.post + 0.08, kind: 'whoosh', length: 0.35 }, { t: T.post + 0.3, kind: 'pop' },
  { t: T.lift, kind: 'whoosh', length: 0.8, soft: true },
  { t: T.turn, kind: 'flip' },
  { t: T.dock, kind: 'whoosh', length: 0.9, soft: true },
  { t: T.dock + 0.9, kind: 'pop' },
  { t: T.send, kind: 'tap' }, { t: T.send + 0.1, kind: 'whoosh', length: 0.45 },
  { t: T.linux, kind: 'whoosh', length: 0.5, soft: true },
  { t: T.connect, kind: 'tap' },
  { t: T.boot, kind: 'tick' }, { t: T.download, kind: 'tick' }, { t: T.signin, kind: 'tick' },
  { t: T.ready, kind: 'tap' },
  { t: T.done, kind: 'ding' },
  { t: T.ws - 0.15, kind: 'whoosh', length: 0.5, soft: true },
  { t: T.wsEdit, kind: 'tick' },
  { t: T.leave, kind: 'tap' }, { t: T.leave + 0.2, kind: 'pop' },
  { t: T.label2, kind: 'tick' },
  { t: T.steam, kind: 'tap' },
  { t: T.me, kind: 'tap' }, { t: T.me + 0.35, kind: 'tick' },
  { t: T.home - 0.05, kind: 'whoosh', length: 0.55, soft: true },
  { t: T.home + 0.45, kind: 'pop' },
  { t: T.stash, kind: 'swipe' },
  { t: T.finish, kind: 'chime' },
  { t: T.back, kind: 'tap' }, { t: T.back + 0.05, kind: 'whoosh', length: 0.45, soft: true },
  { t: T.open, kind: 'tap' },
  { t: T.update - 0.1, kind: 'whoosh', length: 0.7 },
  { t: T.notice, kind: 'notice' },
  { t: T.chips, kind: 'whoosh', length: 0.6, soft: true },
  ...CHIPS.map((_, index) => ({ t: chipAt(index), kind: 'tick' })),
  { t: T.outro, kind: 'zip', length: 0.5 },
  { t: T.logo2 - 0.15, kind: 'whoosh', length: 0.9 },
  { t: T.logo2 + 0.95, kind: 'pop' },
  { t: T.cta, kind: 'ding' },
  { t: T.final, kind: 'thud' }
];
