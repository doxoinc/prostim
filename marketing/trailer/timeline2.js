// The second cut's clock, for trailer2.html and for music.mjs / render.mjs with CUT=2. It is cut to a 130 BPM
// house track (0:55 of the song to its second drop, read from TRACK, see README): a beat every 0.4615 s, a bar every
// 1.846 s. The four calls are typed in the quiet bar before the drop and «одна лента.» lands on the drop. Then the
// feed of tools, sites and one game; a player, Мира, opens «Кадр», types the bug she found and sends it; the phone
// turns over and its author gets her comment as a notification; «Разбор с ИИ» sorts the comments, the bugs go to
// the AI, it fixes them in the code; the update is published as the kick drops out for a bar and its form wipes in
// when the kick is back. Through the breakdown the phone stands in the middle of the loop — feed, comment, AI
// sorting, AI fix, update — and the ribbon runs round faster and faster; the logo rises in the build and the last
// hit is the second drop.
export const FPS = 30;
export const BPM = 130;

// Where the cut sits in the song, and where its beats fall: beat n of the cut is at beatAt(n) seconds.
export const TRACK = { from: 55.0, bpm: 130.004 };
export const BEAT = 60 / TRACK.bpm;
export const beatAt = n => Math.round((0.403 + n * BEAT) * 1000) / 1000;
const b = beatAt;

export const T = {
  words: [b(0), b(2), b(4), b(6), b(8)], // выложи(проект); услышь(отзывы); почини(баги); обнови(ленту); «одна лента.» on the drop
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
  post: b(57),                      // she sends it: her comment lands on top
  swap: b(59) + 0.2,                // the phone turns over: now it is the author's
  notify: b(61),                    // a notification drops in: Мира's comment
  open: b(63),                      // a tap on it…
  feedback: b(64),                  // …and the comments sheet rises: 21 comments
  run: b(67),                       // «Разобрать»
  sort: b(68),                      // the comments fly out into bins: bugs, ideas, improvements; the noise dissolves
  sorted: b(76),                    // the sheet comes back sorted, with kinds
  bugsTap: b(78),                   // «Баги»
  batch: b(80),                     // «В работу ИИ: 6 отзывов · баги»
  send: b(83),                      // the task goes to the computer
  ai: b(85),                        // a violet ribbon wipes into ИИ-мир
  code: b(87),                      // four files fly out of the phone as a stack of code panels
  aiMid: b(87) + 0.2,               // inside the phone: the diffs
  aiEnd: b(98),                     // the panels fly back, «Готово», «В обновление»
  publish: b(100),                  // tapped as the kick drops out for a bar
  update: b(104),                   // the kick is back and a warm ribbon wipes back: the update form
  kinds: b(106),                    // the five kinds of an update, one a beat
  capsule: b(112),                  // the capsule leaves the form: 1232 × 706 with its measures
  list: b(118),                     // the post's updates, folded under fog, then open
  major: b(124),                    // a major update opens into its own page
  feedBack: b(128),                 // the card in the feed carries 2.0.1
  notice: b(128) + 0.8,             // the player who found the bug is told: +15 искр
  loop: b(136),                     // the breakdown: the phone steps back, the capsules of the loop come up around it
  // Where the ribbon reaches each capsule — Лента, Отзыв, Разбор ИИ, ИИ чинит, Обновление — round after round,
  // faster each time; every pass through «Обновление» bumps the version.
  stages: [
    [b(138), b(141), b(144), b(147), b(150)],
    [b(153), b(155), b(157), b(159), b(161)],
    [b(163), b(163.5), b(164), b(164.5), b(165)]
  ],
  outro: b(166) + 0.3,              // the capsules and the phone gather into the tile
  logo2: b(168),                    // the build: the arch draws itself on the tile, «dotop» comes up again
  cta: b(176),
  final: b(184),                    // the second drop: one last hit on the logo
  fade: b(184) + 0.05,
  end: 87.2
};
export const DURATION = T.end;

// The stages lit in the ИИ-мир caption: Отзывы, Задача ИИ, Обновление.
export const loop = [T.ai + 0.4, T.aiMid + 0.6, T.publish];

// How many comment chips fly into the bins while «Разбор с ИИ» works: one on every eighth after the bins open.
export const SORT_LANDINGS = 12;
export const SORT_FIRST = BEAT / 2;
export const SORT_STEP = BEAT / 2;

// What Мира types under «Кадр», and how long the typing takes.
export const COMMENT = 'Нашла баг: экспорт обрезает тень, если она снизу';
export const TYPING = 1.3;

// The five kinds of an update come up a beat apart.
export const KIND_STEP = BEAT;

// When each code panel comes to the front of the stack.
export const swaps = [b(89), b(92), b(95)];

// Sound effects on the cuts. With the song (TRACK) the drums and drops are the song's; without it music.mjs
// synthesizes a score on the same clock and the intro hits, riser and impacts are played too.
export const cues = [
  ...T.words.map((t, index) => ({ t, kind: index === 4 ? 'hit2' : 'hit' })),
  { t: T.words[0] + 0.1, kind: 'riser', length: T.words[4] - T.words[0] - 0.1 },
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
  { t: T.comments, kind: 'swipe' },
  { t: T.type, kind: 'tap' },
  ...Array.from({ length: 14 }, (_, index) => ({ t: T.type + 0.12 + index * TYPING / 14, kind: 'key' })),
  { t: T.post, kind: 'tap' }, { t: T.post + 0.08, kind: 'whoosh', length: 0.35 }, { t: T.post + 0.3, kind: 'pop' },
  { t: T.swap, kind: 'flip' },
  { t: T.notify, kind: 'notice' },
  { t: T.open, kind: 'tap' },
  { t: T.feedback, kind: 'swipe' },
  { t: T.run, kind: 'tap' }, { t: T.run + 0.12, kind: 'zip', length: 0.4 },
  ...Array.from({ length: SORT_LANDINGS }, (_, index) => ({ t: T.sort + SORT_FIRST + index * SORT_STEP, kind: index % 4 === 3 ? 'zip' : 'tick', length: 0.25 })),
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
  ...[0, 1, 2, 3, 4].map(index => ({ t: T.kinds + index * KIND_STEP, kind: 'pop' })),
  { t: T.capsule, kind: 'whoosh', length: 0.5 }, { t: T.capsule + 0.6, kind: 'tick' }, { t: T.capsule + 0.75, kind: 'tick' }, { t: T.capsule + 0.9, kind: 'ding' },
  { t: T.list, kind: 'swipe' }, { t: T.list + 1.2, kind: 'tap' }, { t: T.list + 1.3, kind: 'zip', length: 0.4 },
  { t: T.major, kind: 'tap' }, { t: T.major + 0.3, kind: 'whoosh', length: 0.6 },
  { t: T.feedBack - 0.1, kind: 'swipe' }, { t: T.feedBack + 0.45, kind: 'ding' },
  { t: T.notice, kind: 'notice' },
  { t: T.loop, kind: 'whoosh', length: 0.8 },
  ...T.stages.flat().map((t, index) => ({ t, kind: index % 5 === 4 ? 'ding' : 'pop' })),
  { t: T.outro, kind: 'whoosh', length: 0.6 },
  { t: T.logo2, kind: 'impact' },
  { t: T.logo2 + 1.0, kind: 'flip' },
  { t: T.cta, kind: 'pop' },
  { t: T.final, kind: 'impact' }
];
