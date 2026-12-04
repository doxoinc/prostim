// The second cut's clock, for trailer2.html and for music.mjs / render.mjs with CUT=2: 100 BPM, a bar every 2.4 s,
// 62 s. Calmer than the first cut and built around a tool, «Кадр»: the feed of tools, sites and one game, «Разбор
// с ИИ» sorting its comments, the AI fixing the bugs in its code, every kind of update with its capsule, and the
// whole ecosystem as one ribbon. Most cuts sit on the beat (multiples of 0.6 s).
export const FPS = 30;
export const DURATION = 62;
export const BPM = 100;

export const T = {
  words: [0, 1.2, 2.4, 3.6, 4.8],   // выложи(проект); услышь(отзывы); почини(баги); обнови(ленту); and «одна лента.»
  logo: 6.0,                        // two ribbons cross, the arch of the mark draws itself, its dot drops in
  tile: 7.2,                        // the tile grows behind the arch, the arch turns dark
  word: 7.8,                        // the mark rises, «dotop» comes up letter by letter, then «.app»
  reading: 8.7,                     // «do · top · app»
  phoneIn: 10.2,                    // the tile grows into the phone
  feed: 11.0,
  swipes: [13.2, 14.6, 16.8, 18.6], // Кадр → Termy → Визитка → Небесный кит → Пульс
  tap: 15.6,                        // a double tap supports «Визитка»
  grid: 19.8,
  pinch1: 20.0,                     // «Пульс» shrinks into its tile: two columns
  pinch2: 21.2,                     // three columns
  hold: 22.4,                       // a finger holds «Кадр»…
  hero: 22.9,                       // …and its cover opens into the post
  feedback: 24.0,                   // the comments sheet rises: 21 comments
  run: 25.2,                        // «Разобрать»
  sort: 25.6,                       // the comments fly out into bins: bugs, ideas, improvements; the noise dissolves
  sorted: 28.6,                     // the sheet comes back sorted, with kinds
  bugsTap: 29.4,                    // «Баги 6»
  batch: 30.6,                      // «В работу ИИ: 6 отзывов · баги»
  send: 31.8,                       // the task goes to the computer
  ai: 32.4,                         // a violet ribbon wipes into ИИ-мир
  code: 33.3,                       // four files fly out of the phone as a stack of code panels
  aiMid: 33.5,                      // inside the phone: the diffs
  aiEnd: 38.2,                      // the panels fly back, «Готово», «В обновление»
  publish: 39.0,
  update: 40.2,                     // a warm ribbon wipes back: the update form
  kinds: 40.8,                      // the five kinds of an update, one by one
  capsule: 43.2,                    // the capsule leaves the form: 1232 × 706 with its measures
  list: 45.6,                       // the post's updates, folded under fog, then open
  major: 48.0,                      // a major update opens into its own page
  feedBack: 49.8,                   // the card in the feed carries 2.0.1
  notice: 50.6,                     // the player who found the bug is told: +15 искр
  steam: 52.8,                      // the ecosystem: a ribbon through five screens, from the feed to Steam
  nodes: [53.4, 54.0, 54.6, 55.2, 55.8], // Лента, Отзывы, ИИ, Обновление, Steam
  outro: 57.0,                      // the screens gather into the tile
  logo2: 57.6,                      // the arch draws itself on the tile, «dotop» comes up again
  cta: 59.4,
  fade: 60.6,
  end: 62
};

// The stages lit in the ИИ-мир caption: Отзывы, Задача ИИ, Обновление.
export const loop = [T.ai + 0.4, T.aiMid + 0.6, T.publish];

// How many comment chips fly into the bins while «Разбор с ИИ» works, and how far apart they land.
export const SORT_LANDINGS = 12;
export const SORT_STEP = 0.2;

// When each code panel comes to the front of the stack.
export const swaps = [0, 1, 2].map(index => T.code + 1.2 + index * 1.0);

// Sound effects on the cuts; the beat itself is in music.mjs.
export const cues = [
  ...T.words.map((t, index) => ({ t, kind: index === 4 ? 'hit2' : 'hit' })),
  { t: T.words[4] + 0.1, kind: 'riser', length: T.logo - T.words[4] - 0.1 },
  { t: T.logo - 0.1, kind: 'whoosh', length: 0.9 },
  { t: T.logo + 0.9, kind: 'pop' },
  { t: T.tile, kind: 'impact' },
  { t: T.word + 0.25, kind: 'flip' },
  { t: T.reading, kind: 'tick' },
  { t: T.phoneIn, kind: 'whoosh', length: 0.8 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.tap, kind: 'tap' }, { t: T.tap + 0.14, kind: 'tap' }, { t: T.tap + 0.2, kind: 'pop' },
  { t: T.pinch1, kind: 'zip', length: 0.9 }, { t: T.pinch2, kind: 'zip', length: 0.7 },
  { t: T.hold, kind: 'tap' }, { t: T.hero, kind: 'whoosh', length: 0.6 },
  { t: T.feedback, kind: 'swipe' },
  { t: T.run, kind: 'tap' }, { t: T.run + 0.12, kind: 'zip', length: 0.4 },
  ...Array.from({ length: SORT_LANDINGS }, (_, index) => ({ t: T.sort + 0.4 + index * SORT_STEP, kind: index % 4 === 3 ? 'zip' : 'tick', length: 0.25 })),
  { t: T.sorted, kind: 'ding' },
  { t: T.bugsTap, kind: 'tap' }, { t: T.bugsTap + 0.1, kind: 'swipe' },
  { t: T.batch, kind: 'tap' }, { t: T.batch + 0.15, kind: 'whoosh', length: 0.5 },
  { t: T.send, kind: 'tap' },
  { t: T.ai - 0.3, kind: 'whip' },
  { t: T.code, kind: 'whoosh', length: 0.5 },
  ...swaps.map(t => ({ t, kind: 'swipe' })),
  { t: T.aiEnd - 0.4, kind: 'zip', length: 0.45 },
  { t: T.publish, kind: 'tap' },
  { t: T.update - 0.3, kind: 'whip' },
  ...[0, 1, 2, 3, 4].map(index => ({ t: T.kinds + index * 0.36, kind: 'pop' })),
  { t: T.capsule, kind: 'whoosh', length: 0.5 }, { t: T.capsule + 0.6, kind: 'tick' }, { t: T.capsule + 0.75, kind: 'tick' }, { t: T.capsule + 0.9, kind: 'ding' },
  { t: T.list, kind: 'swipe' }, { t: T.list + 1.2, kind: 'tap' }, { t: T.list + 1.3, kind: 'zip', length: 0.4 },
  { t: T.major, kind: 'tap' }, { t: T.major + 0.3, kind: 'whoosh', length: 0.6 },
  { t: T.feedBack - 0.1, kind: 'swipe' }, { t: T.feedBack + 0.45, kind: 'ding' },
  { t: T.notice, kind: 'notice' },
  { t: T.steam - 0.3, kind: 'whip' },
  ...T.nodes.map(t => ({ t, kind: 'pop' })),
  { t: T.outro, kind: 'whoosh', length: 0.6 },
  { t: T.logo2, kind: 'impact' },
  { t: T.logo2 + 1.0, kind: 'flip' },
  { t: T.cta, kind: 'pop' }
];
