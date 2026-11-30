// One clock for the picture (trailer.html) and the sound (music.mjs): 120 BPM, a bar every 2 s, 36 s.
export const FPS = 30;
export const DURATION = 36;
export const BPM = 120;

// When each part of the cut happens, in seconds.
export const T = {
  words: [0, 0.75, 1.5, 2.25, 2.9], // «Делаешь игру?» «Приложение?» «Инструмент?» «Покажи это» «миру.»
  logo: 4.0,                        // the mark lands on its side, a «D»; «otop» slides out of it
  flip: 4.85,                       // the mark, lying as a «D» with «otop» slid out of it, turns upright and rises
  appSuffix: 5.3,                   // «.app» and «do · top · app»
  phoneIn: 6.55,                    // the logo flies through the camera, the phone rises
  feed: 7,
  swipes: [8.2, 9.4, 11, 12],   // Северное сияние → Termy → Ритм → Пиксельная кузня → Flowboard
  tap: 10.15,                        // a double tap supports «Ритм»
  feedCaption2: 10,
  grid: 13,
  pinch1: 13.15,                    // Flowboard shrinks into its tile: two columns
  pinch2: 14.35,                    // three columns
  hold: 15.25,                      // a finger holds «Северное сияние»…
  hero: 15.65,                      // …and its cover opens into the post
  feedback: 16.5,
  scroll: 17.5,                     // down to the comments
  chips: [18.05, 18.35, 18.65],     // «Идея», «Баг», «Отзыв»
  more: 19.2,                       // «··· Ещё» under the bug report
  toTask: 19.95,                    // «В задачу ИИ как есть»
  ai: 20.5,                         // whip into ИИ-мир, the bug flies along
  aiMid: 21.9,                      // the agent edits the file
  aiEnd: 23.4,                      // done, «Опубликовать как обновление»
  publish: 24.2,
  update: 24.7,                     // whip back to the feed, the update flies into the card
  notice: 25.8,                     // the player is told: +15 искр
  steam: 27.8,                      // a wipe into Steam navy
  tick: 29.2,
  steamPage: 30.3,
  outro: 31.8,
  logo2: 32,
  cta: 33.7,                        // after the end logo has turned upright
  fade: 35,
  end: 36
};

// The stages of the loop shown above the phone in ИИ-мир: when each one lights up.
export const loop = [T.ai + 0.3, T.aiMid, T.publish];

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
  { t: T.scroll, kind: 'swipe' },
  ...T.chips.map(t => ({ t, kind: 'pop' })),
  { t: T.more, kind: 'tap' }, { t: T.more + 0.2, kind: 'pop' },
  { t: T.toTask, kind: 'tap' },
  { t: T.ai - 0.15, kind: 'whip' },
  { t: T.aiMid - 0.1, kind: 'swipe' }, { t: T.aiEnd - 0.1, kind: 'swipe' },
  { t: T.publish, kind: 'tap' },
  { t: T.update - 0.15, kind: 'whip' },
  { t: T.update + 0.35, kind: 'ding' },
  { t: T.notice, kind: 'notice' },
  { t: T.steam - 0.1, kind: 'whoosh', length: 0.55 },
  { t: T.tick, kind: 'tap' }, { t: T.tick + 0.08, kind: 'ding' },
  { t: T.steamPage, kind: 'swipe' },
  { t: T.outro, kind: 'whoosh', length: 0.5 },
  { t: T.logo2, kind: 'impact' },
  { t: T.cta, kind: 'pop' }
];
