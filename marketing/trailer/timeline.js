// One clock for the picture (trailer.html) and the sound (music.mjs): 120 BPM, a bar every 2 s, 32 s.
export const FPS = 30;
export const DURATION = 32;
export const BPM = 120;

// When each part of the cut happens, in seconds.
export const T = {
  words: [0, 0.75, 1.5, 2.25, 2.9], // «Делаешь игру?» «Приложение?» «Сервис?» «Покажи это» «миру.»
  logo: 4.0,                        // the mark slams in
  phoneIn: 5.55,                    // the logo flies through the camera, the phone rises
  feed: 6.0,
  swipes: [7.5, 9.0, 10.5],         // card to card
  tap: 9.7,                         // a double tap supports «Ритм»
  feedCaption2: 9.55,
  grid: 12.0,
  pinch1: 12.25,                    // the card shrinks into its tile: two columns
  pinch2: 13.75,                    // three columns
  hold: 14.85,                      // a finger holds a tile…
  sheet: 15.3,                      // …and the post slides up
  feedback: 16.0,
  scroll: 17.15,
  chips: [17.9, 18.25, 18.6],       // «Идея», «Баг», «Отзыв» float out
  ai: 19.85,                        // whip pan into ИИ-мир
  flow: [21.0, 21.5, 22.0],         // отзыв → задача ИИ → обновление
  steam: 23.8,                      // a wipe into Steam navy
  tick: 25.2,                       // «Описание» gets its tick
  steamPage: 26.3,
  outro: 27.8,
  logo2: 28.0,
  cta: 28.9,
  fade: 31.0,
  end: 32.0
};

// Sound effects on the cuts; the beat itself is in music.mjs.
export const cues = [
  ...T.words.map((t, index) => ({ t, kind: index === 4 ? 'hit2' : 'hit' })),
  { t: T.words[4] + 0.1, kind: 'riser', length: T.logo - T.words[4] - 0.1 },
  { t: T.logo, kind: 'impact' },
  { t: T.phoneIn, kind: 'whoosh', length: 0.6 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.tap, kind: 'tap' }, { t: T.tap + 0.14, kind: 'tap' }, { t: T.tap + 0.2, kind: 'pop' },
  { t: T.pinch1, kind: 'zip', length: 0.7 }, { t: T.pinch2, kind: 'zip', length: 0.6 },
  { t: T.hold, kind: 'tap' }, { t: T.sheet, kind: 'whoosh', length: 0.45 },
  { t: T.scroll, kind: 'swipe' },
  ...T.chips.map(t => ({ t, kind: 'pop' })),
  { t: T.ai - 0.1, kind: 'whip' },
  ...T.flow.map(t => ({ t, kind: 'pop' })),
  { t: T.steam - 0.1, kind: 'whoosh', length: 0.55 },
  { t: T.tick, kind: 'tap' }, { t: T.tick + 0.08, kind: 'ding' },
  { t: T.steamPage, kind: 'swipe' },
  { t: T.outro, kind: 'whoosh', length: 0.5 },
  { t: T.logo2, kind: 'impact' },
  { t: T.cta, kind: 'pop' }
];
