// One clock for the picture (trailer.html) and the sound (music.mjs): 120 BPM, a bar every 2 s, 35 s.
export const FPS = 30;
export const DURATION = 35;
export const BPM = 120;

// When each part of the cut happens, in seconds.
export const T = {
  words: [0, 0.75, 1.5, 2.25, 2.9], // «Делаешь игру?» «Приложение?» «Инструмент?» «Покажи это» «миру.»
  logo: 4.0,                        // the mark and «dotop» land
  appSuffix: 4.7,                   // «.app» and «do · top · app»
  phoneIn: 5.55,                    // the logo flies through the camera, the phone rises
  feed: 6.0,
  swipes: [7.2, 8.4, 10.0, 11.0],   // Северное сияние → Termy → Ритм → Пиксельная кузня → Flowboard
  tap: 9.15,                        // a double tap supports «Ритм»
  feedCaption2: 9.0,
  grid: 12.0,
  pinch1: 12.15,                    // Flowboard shrinks into its tile: two columns
  pinch2: 13.35,                    // three columns
  hold: 14.25,                      // a finger holds «Северное сияние»…
  hero: 14.65,                      // …and its cover opens into the post
  feedback: 15.5,
  scroll: 16.5,                     // down to the comments
  chips: [17.05, 17.35, 17.65],     // «Идея», «Баг», «Отзыв»
  more: 18.2,                       // «··· Ещё» under the bug report
  toTask: 18.95,                    // «В задачу ИИ как есть»
  ai: 19.5,                         // whip into ИИ-мир, the bug flies along
  aiMid: 20.9,                      // the agent edits the file
  aiEnd: 22.4,                      // done, «Опубликовать как обновление»
  publish: 23.2,
  update: 23.7,                     // whip back to the feed, the update flies into the card
  notice: 24.8,                     // the player is told: +15 искр
  steam: 26.8,                      // a wipe into Steam navy
  tick: 28.2,
  steamPage: 29.3,
  outro: 30.8,
  logo2: 31.0,
  cta: 31.9,
  fade: 34.0,
  end: 35.0
};

// The stages of the loop shown above the phone in ИИ-мир: when each one lights up.
export const loop = [T.ai + 0.3, T.aiMid, T.publish];

// Sound effects on the cuts; the beat itself is in music.mjs.
export const cues = [
  ...T.words.map((t, index) => ({ t, kind: index === 4 ? 'hit2' : 'hit' })),
  { t: T.words[4] + 0.1, kind: 'riser', length: T.logo - T.words[4] - 0.1 },
  { t: T.logo, kind: 'impact' },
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
