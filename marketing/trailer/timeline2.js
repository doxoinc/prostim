// The second cut's clock, for trailer2.html and for music.mjs / render.mjs with CUT=2: 120 BPM, a bar every 2 s, 44 s.
// More of the loop than the first cut: the feed, «Разбор с ИИ» sorting the comments, the AI fixing five bugs in the
// code, every kind of update with its capsule, and the whole ecosystem as one loop.
export const FPS = 30;
export const DURATION = 44;
export const BPM = 120;

export const T = {
  words: [0, 0.75, 1.5, 2.25, 3.0], // выложи(); услышь(); почини(); обнови(); and «одна лента.»
  logo: 4.0,                        // the mark lands on its side as a «D», «otop» slides out of it
  flip: 4.85,                       // the mark turns upright and rises, a «d» takes its place
  appSuffix: 5.3,                   // «.app» and «do · top · app»
  phoneIn: 6.55,                    // the logo flies through the camera, the phone rises
  feed: 7,
  swipes: [8.0, 8.9, 10.2, 11.0],   // Северное сияние → Termy → Ритм → Пиксельная кузня → Flowboard
  feedCaption2: 9.3,
  tap: 9.45,                        // a double tap supports «Ритм»
  grid: 11.9,
  pinch1: 12.05,                    // Flowboard shrinks into its tile: two columns
  pinch2: 13.05,                    // three columns
  hold: 13.85,                      // a finger holds «Северное сияние»…
  hero: 14.25,                      // …and its cover opens into the post
  feedback: 15.2,                   // the comments sheet rises: 21 raw comments
  run: 16.0,                        // «Разобрать»
  sort: 16.35,                      // the comments fly out into bins: bugs, ideas, improvements, noise dissolves
  sorted: 18.6,                     // the sheet comes back sorted, with kinds
  bugsTap: 19.4,                    // «Баги 5»
  batch: 20.4,                      // «В работу ИИ: 5 отзывов · баги»
  send: 21.45,                      // the task goes to the computer
  ai: 22.2,                         // whip into ИИ-мир
  code: 22.95,                      // four files fly out of the phone as a stack of code panels
  aiMid: 23.1,                      // inside the phone: the diffs
  aiEnd: 26.0,                      // the panels fly back, «Готово», «В обновление»
  publish: 26.7,
  update: 27.4,                     // whip back: the update form
  kinds: 27.85,                     // the five kinds of an update, one by one
  capsule: 29.4,                    // the capsule leaves the form: 1232 × 706 with its measures
  list: 31.0,                       // the post's updates, folded under fog, then open
  major: 33.2,                      // a major update opens into its own page
  feedBack: 34.5,                   // the card in the feed carries 0.4.1
  notice: 35.0,                     // a player is told: +15 искр
  steam: 36.4,                      // the ecosystem: one loop around the phone
  loopNodes: [36.75, 37.15, 37.55, 37.95, 38.35], // Лента, Отзывы, ИИ, Обновление, Steam
  outro: 39.2,
  logo2: 39.4,
  cta: 41.1,
  fade: 42.6,
  end: 44
};

// The stages lit in the ИИ-мир caption: Отзывы, Задача ИИ, Обновление.
export const loop = [T.ai + 0.3, T.aiMid + 0.4, T.publish];

// How many comment chips fly into each bin while «Разбор с ИИ» works (their landing times are in trailer2.html).
export const SORT_LANDINGS = 12;

// Sound effects on the cuts; the beat itself is in music.mjs.
export const cues = [
  ...T.words.map((t, index) => ({ t, kind: index === 4 ? 'hit2' : 'hit' })),
  { t: T.words[4] + 0.1, kind: 'riser', length: T.logo - T.words[4] - 0.1 },
  { t: T.logo, kind: 'impact' },
  { t: T.flip, kind: 'flip' },
  { t: T.appSuffix, kind: 'pop' },
  { t: T.phoneIn, kind: 'whoosh', length: 0.6 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.tap, kind: 'tap' }, { t: T.tap + 0.14, kind: 'tap' }, { t: T.tap + 0.2, kind: 'pop' },
  { t: T.pinch1, kind: 'zip', length: 0.7 }, { t: T.pinch2, kind: 'zip', length: 0.6 },
  { t: T.hold, kind: 'tap' }, { t: T.hero, kind: 'whoosh', length: 0.5 },
  { t: T.feedback, kind: 'swipe' },
  { t: T.run, kind: 'tap' }, { t: T.run + 0.12, kind: 'zip', length: 0.4 },
  ...Array.from({ length: SORT_LANDINGS }, (_, index) => ({ t: T.sort + 0.35 + index * 0.15, kind: index % 4 === 3 ? 'zip' : 'tick', length: 0.25 })),
  { t: T.sorted, kind: 'ding' },
  { t: T.bugsTap, kind: 'tap' }, { t: T.bugsTap + 0.1, kind: 'swipe' },
  { t: T.batch, kind: 'tap' }, { t: T.batch + 0.15, kind: 'whoosh', length: 0.4 },
  { t: T.send, kind: 'tap' },
  { t: T.ai - 0.15, kind: 'whip' },
  { t: T.code, kind: 'whoosh', length: 0.45 },
  ...[0, 1, 2].map(index => ({ t: T.code + 0.95 + index * 0.72, kind: 'swipe' })),
  { t: T.aiEnd - 0.35, kind: 'zip', length: 0.4 },
  { t: T.publish, kind: 'tap' },
  { t: T.update - 0.15, kind: 'whip' },
  ...[0, 1, 2, 3, 4].map(index => ({ t: T.kinds + index * 0.24, kind: 'pop' })),
  { t: T.capsule, kind: 'whoosh', length: 0.45 }, { t: T.capsule + 0.5, kind: 'tick' }, { t: T.capsule + 0.62, kind: 'tick' }, { t: T.capsule + 0.74, kind: 'ding' },
  { t: T.list, kind: 'swipe' }, { t: T.list + 0.95, kind: 'tap' }, { t: T.list + 1.05, kind: 'zip', length: 0.35 },
  { t: T.major, kind: 'tap' }, { t: T.major + 0.25, kind: 'whoosh', length: 0.5 },
  { t: T.feedBack - 0.1, kind: 'swipe' }, { t: T.feedBack + 0.4, kind: 'ding' },
  { t: T.notice, kind: 'notice' },
  { t: T.steam - 0.1, kind: 'whoosh', length: 0.55 },
  ...T.loopNodes.map(t => ({ t, kind: 'pop' })),
  { t: T.outro, kind: 'whoosh', length: 0.5 },
  { t: T.logo2, kind: 'impact' },
  { t: T.cta, kind: 'pop' }
];
