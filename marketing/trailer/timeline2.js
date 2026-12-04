// The second cut's clock, for trailer2.html and for music.mjs / render.mjs with CUT=2. No music: only the sounds of
// the interface (music.mjs), so the first half keeps an even step of 0.4615 s and the second half takes the time each
// thing needs. The four calls are typed and «одна лента.» lands; the logo; the feed of tools, sites and one game; a
// player, Мира, opens «Кадр», types the bug she found and sends it — her comment lands highlighted, lifts off the
// list and, while the phone turns over to its author, slowly comes down into the «Отзывы» of ИИ-мир. One tap on
// «Разобрать»: the camera comes close, a wave runs down the list and tags every comment, a second wave gathers them
// under Баги, Рекомендации, Улучшения and lets the noise go. «В работу ИИ»: the six bugs stack up and fly into the
// AI's task, it fixes them in the code, and right away «Опубликовать как обновление» → «Опубликовать обновление»:
// the feed card carries 2.0.1. Then the loop — the phone in the middle, the capsules round it — and the logo.
export const FPS = 30;
export const BPM = 130;
export const BEAT = 60 / BPM;
const b = n => Math.round((0.403 + n * BEAT) * 1000) / 1000;

const post = b(57);
const lift = post + 1.5;
const turn = lift + 0.75;
const dock = turn + 0.95;
const run = dock + 2.25;
const zoom = run + 0.3;
const tags = zoom + 0.95;
const group = tags + 2.7;
const grouped = group + 1.9;
const batch = grouped + 1.3;
const fly = batch + 0.25;
const aiMid = fly + 2.1;
const code = aiMid + 0.15;
const aiEnd = code + 6.3;
const publish = aiEnd + 0.9;
const update = publish + 0.35;
const formDown = update + 1.5;
const release = formDown + 1.0;
const feedBack = release + 0.5;
const notice = feedBack + 0.8;
const ring = notice + 2.6;
const l = n => Math.round((ring + n * BEAT) * 1000) / 1000;

export const T = {
  words: [b(0), b(2), b(4), b(6), b(8)], // выложи(проект); услышь(отзывы); почини(баги); обнови(ленту); «одна лента.»
  logo: b(12),                      // two ribbons cross, the arch of the mark draws itself, its dot drops in
  tile: b(15),                      // the tile grows behind the arch, the arch turns dark
  word: b(17),                      // the mark rises, «dotop» comes up letter by letter, then «.app»
  reading: b(20),                   // «do · top · app»
  phoneIn: b(24),                   // the tile grows into the phone
  feed: b(26),
  swipes: [b(30), b(33), b(37), b(40)], // Кадр → Termy → Визитка → Небесный кит → Пульс
  tap: b(35),                       // a double tap supports «Визитка»
  grid: b(43),
  pinch1: b(43) + 0.2,              // «Пульс» shrinks into its tile: two columns
  pinch2: b(46),                    // three columns
  hold: b(48),                      // a finger holds «Кадр»…
  hero: b(48) + 0.5,                // …and its cover opens into the post, as the player Мира sees it
  comments: b(52),                  // the post scrolls down to its comments
  type: b(54),                      // Мира taps the field and types the bug she found
  post,                             // she sends it: her comment lands on top, highlighted
  lift,                             // it lifts off the list and out of the phone
  turn,                             // the phone turns over: ИИ-мир, the «Отзывы» of «Кадр», its author's
  dock,                             // the comment comes down into the list, slowly; the others make room
  run,                              // «Разобрать 21»
  zoom,                             // the camera comes close: the list fills the frame
  tags,                             // the first wave runs down the list: every comment gets its tag, the noise greys
  group,                            // the second wave: the noise leaves, the rest gather under their kinds
  grouped,                          // Баги · 6 on top; «В работу ИИ» comes up under them
  batch,                            // tapped
  fly,                              // the six bugs stack up and fly into the AI's task; the camera steps back
  ai: fly + 0.45,                   // the task in ИИ-мир slides in under them
  aiMid,                            // down to the edits
  code,                             // four files fly out of the phone as a stack of code panels
  aiEnd,                            // the panels fly back, «Готово»
  publish,                          // «Опубликовать как обновление»
  update,                           // a warm ribbon wipes back: the update form, «Исправления» 2.0.1 with its capsule
  formDown,                         // down to «Опубликовать обновление»
  release,                          // tapped
  feedBack,                         // the card in the feed carries 2.0.1
  notice,                           // the player who found the bug is told: +15 искр
  loop: ring,                       // the phone steps back, the capsules of the loop come up around it
  // Where the ribbon reaches each capsule — Лента, Отзыв, Разбор ИИ, ИИ чинит, Обновление — round after round,
  // faster each time; every pass through «Обновление» bumps the version.
  stages: [
    [l(2), l(5), l(8), l(11), l(14)],
    [l(17), l(19), l(21), l(23), l(25)],
    [l(27), l(27.5), l(28), l(28.5), l(29)]
  ],
  outro: l(30) + 0.3,               // the capsules and the phone gather into the tile
  logo2: l(32),                     // the arch draws itself on the tile, «dotop» comes up again
  cta: l(40),
  final: l(46),                     // one last pulse on the logo
  fade: l(46) + 0.05,
  end: Math.round((l(46) + 1.9) * 10) / 10
};
export const DURATION = T.end;

// The stages lit in the ИИ-мир caption: Отзывы, Задача ИИ, Обновление.
export const loop = [T.fly + 0.4, T.code + 0.6, T.publish];

// What Мира types under «Кадр», and how long the typing takes.
export const COMMENT = 'Нашла баг: экспорт обрезает тень, если она снизу';
export const TYPING = 1.3;

// The comments in the author's «Отзывы», newest first, as the AI reads them: its tag (or noise) and whether it is
// important. Мира's is the one that just came in. They match seed2.mjs and fake-model.mjs.
export const REVIEWS = [
  ['Мира Котова', 'сейчас', COMMENT, 'bug', true],
  ['Студия Полярис', '2 ч назад', '🔥🔥🔥', 'noise'],
  ['Вера Лис', '3 ч назад', 'Вставка из буфера на Windows не работает — только перетаскиванием', 'bug', true],
  ['Глеб Смирнов', '5 ч назад', 'Подпишись на мой канал, раздаю промокоды', 'noise'],
  ['Студия Полярис', '6 ч назад', 'Добавьте экспорт сразу в GIF', 'idea'],
  ['Тимур Ахметов', '8 ч назад', 'На ретине скрины выходят размытыми', 'bug', true],
  ['Ника Ритм', '9 ч назад', 'го ещё', 'noise'],
  ['Вера Лис', '11 ч назад', 'Тень можно сделать мягче, как в macOS', 'improve'],
  ['Саша Белов', '12 ч назад', '+1, у меня тоже тень обрезается при экспорте', 'bug', true],
  ['Даша Ким', '14 ч назад', 'мем: дизайнер видит скрин без тени 😱', 'noise'],
  ['Глеб Смирнов', '18 ч назад', 'Экспорт в PNG обрезает тень справа, приходится добавлять отступ руками', 'bug', true],
  ['Саша Белов', '20 ч назад', 'Пользуюсь каждый день для постов, спасибо!', 'praise'],
  ['Тимур Ахметов', '1 дн назад', 'Подпись пропадает после смены фона', 'bug'],
  ['Глеб Смирнов', '1 дн назад', 'Было бы круто сохранять свои пресеты фонов', 'idea'],
  ['Вера Лис', '1 дн назад', 'лайк', 'noise'],
  ['Ника Ритм', '1 дн назад', 'Идея: пресеты размеров под Telegram и VK', 'idea']
];
// How long the first wave takes to run down the part of the list on screen.
export const SCAN = 2.2;

// When each code panel comes to the front of the stack.
export const swaps = [T.code + 1.6, T.code + 3.1, T.code + 4.6];

// The sounds of the interface on the cuts (music.mjs, CUT=2): keys, taps, swipes, pops, whooshes, chimes.
const typed = (at, count, length) => Array.from({ length: count }, (_, index) => ({ t: at + index * length / count, kind: 'key' }));
export const cues = [
  ...T.words.slice(0, 4).flatMap(at => typed(at, 8, 0.3)),
  { t: T.words[4], kind: 'thud' },
  { t: T.logo - 0.1, kind: 'whoosh', length: 0.9 },
  { t: T.logo + 0.9, kind: 'pop' },
  { t: T.tile, kind: 'thud' },
  { t: T.word + 0.25, kind: 'swipe' },
  { t: T.reading, kind: 'tick' },
  { t: T.phoneIn, kind: 'whoosh', length: 0.8 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.tap, kind: 'tap' }, { t: T.tap + 0.14, kind: 'tap' }, { t: T.tap + 0.2, kind: 'pop' },
  { t: T.pinch1, kind: 'zip', length: 0.9 }, { t: T.pinch2, kind: 'zip', length: 0.7 },
  { t: T.hold, kind: 'tap' }, { t: T.hero, kind: 'whoosh', length: 0.6 },
  { t: T.comments, kind: 'swipe' },
  { t: T.type, kind: 'tap' },
  ...typed(T.type + 0.12, 22, TYPING),
  { t: T.post, kind: 'tap' }, { t: T.post + 0.08, kind: 'whoosh', length: 0.35 }, { t: T.post + 0.3, kind: 'pop' },
  { t: T.lift, kind: 'whoosh', length: 0.9, soft: true },
  { t: T.turn, kind: 'flip' },
  { t: T.dock, kind: 'whoosh', length: 1.0, soft: true },
  { t: T.dock + 1.0, kind: 'pop' },
  { t: T.run, kind: 'tap' }, { t: T.run + 0.12, kind: 'zip', length: 0.4 },
  { t: T.zoom, kind: 'whoosh', length: 0.9, soft: true },
  ...Array.from({ length: 8 }, (_, index) => ({ t: T.tags + 0.15 + index * (SCAN - 0.3) / 7, kind: 'tick' })),
  { t: T.group, kind: 'whoosh', length: 1.4, soft: true }, { t: T.group + 0.3, kind: 'zip', length: 0.9 },
  { t: T.grouped, kind: 'ding' },
  { t: T.grouped + 0.45, kind: 'pop' },
  { t: T.batch, kind: 'tap' },
  { t: T.fly + 0.1, kind: 'zip', length: 0.35 }, { t: T.fly + 0.45, kind: 'whoosh', length: 0.8 },
  { t: T.fly + 1.3, kind: 'pop' },
  { t: T.aiMid, kind: 'swipe' },
  { t: T.code, kind: 'whoosh', length: 0.5 },
  ...swaps.map(t => ({ t, kind: 'swipe' })),
  { t: T.aiEnd - 0.4, kind: 'zip', length: 0.45 },
  { t: T.aiEnd + 0.2, kind: 'ding' },
  { t: T.publish, kind: 'tap' },
  { t: T.update - 0.3, kind: 'whip' },
  { t: T.formDown, kind: 'swipe' },
  { t: T.release, kind: 'tap' }, { t: T.release + 0.12, kind: 'whoosh', length: 0.45 },
  { t: T.feedBack + 0.45, kind: 'ding' },
  { t: T.notice, kind: 'notice' },
  { t: T.loop, kind: 'whoosh', length: 0.8 },
  ...T.stages.flat().map((t, index) => ({ t, kind: index % 5 === 4 ? 'ding' : 'pop' })),
  { t: T.outro, kind: 'whoosh', length: 0.6 },
  { t: T.logo2, kind: 'thud' },
  { t: T.logo2 + 1.0, kind: 'swipe' },
  { t: T.cta, kind: 'pop' },
  { t: T.final, kind: 'ding' }
];
