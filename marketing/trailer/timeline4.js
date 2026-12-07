// The fourth cut's clock and words, for trailer4.html (?lang=ru|en), voice4.mjs, music.mjs and render.mjs (CUT=4,
// LANG4=ru|en). A male narrator tells the story, subtitles carry his words, the interface sounds stay; no music.
// The story is the whole loop, stage by stage, numbered on screen:
//   01 the feed: cards, a pinch into the grid, a quick run down it, «Кадр» opens;
//   02 a player writes the bug she found under the post; the view goes down to her field and back up to her comment;
//   03 her comment stays in focus while the phone fades: bugs go straight to the author's AI agent;
//   04 the phone turns over into ИИ-мир: the AI sorts the reviews, the noise goes, the bugs go to work;
//   05 the agent is real Claude Code or Codex in a Linux that runs in Safari on the iPhone, signed in with one's own account;
//   06 it fixes the bugs in the code, one panel after another;
//   07 meanwhile the home screen, another app, the mini window with the progress, its tongue;
//   08 done: every bug ticked off;
//   09 one tap publishes the update; the player sees it and earns sparks;
//   10 the loop, round an oval, step by step and faster each round; the logo.
export const FPS = 30;
export const BPM = 130;
export const BEAT = 60 / BPM;
const b = n => Math.round((0.403 + n * BEAT) * 1000) / 1000;

const loop = 52.3;
const pass = (start, step, count = 6) => Array.from({ length: count }, (_, index) => Math.round((start + index * step) * 1000) / 1000);

export const T = {
  words: [b(0), b(2), b(4), b(6)],  // three calls typed on the beats, then «с телефона.»
  logo: b(9), tile: b(10.5), word: b(11.5), reading: b(13),
  phoneIn: b(15),                   // 7.326: the tile grows into the phone
  feed: 8.15,                       // Мира's feed: Небесный кит
  swipes: [9.3, 10.35],             // → Termy → Пульс
  pinch1: 11.4,                     // «Пульс» shrinks into its tile: two columns
  pinch2: 12.25,                    // three columns
  fast: 12.95,                      // a quick run down the grid
  land: 14.3,                       // it settles with «Кадр» in view
  tapKadr: 14.7,                    // her finger on «Кадр»…
  hero: 14.85,                      // …its cover opens into the post
  down: 15.95,                      // the view goes down the post to its comments
  type: 17.05,                      // she taps the field and types the bug she found
  post: 18.75,                      // sent
  up: 18.95,                        // the view goes back up: her comment lands on top of the list, highlighted
  zoom: 19.7,                       // it comes close
  focus: 20.55,                     // the phone goes out of focus, her comment stays sharp in front
  agent: 21.15,                     // vector: the bug runs along a line into the author's AI agent; more bugs follow
  turn: 23.9,                       // the phone turns over: ИИ-мир, «Отзывы» of «Кадр»
  dock: 24.45,                      // her comment comes down into the list
  run: 26.0,                        // «Разобрать»
  tags: 26.55,                      // the first wave tags every comment
  group: 28.35,                     // the second wave: the noise goes, the rest gather under their kinds
  grouped: 29.65,                   // «В работу ИИ» comes up under the bugs
  batch: 30.3,                      // tapped
  fly: 30.5,                        // the bugs stack up and fly into the phone's agent
  linux: 31.25,                     // Safari, the phone's Linux: the cards of Claude Code and Codex
  connect: 31.7,                    // «Подключить»
  boot: 31.85,                      // the kernel boots: its log runs
  claude: 33.15,                    // Claude Code starts in the terminal
  signin: 33.85,                    // sign-in with one's own account
  ready: 34.7,                      // «Готово»
  done: 34.95,                      // «Подключён»
  fix: 35.85,                       // the task runs: code panels, one per bug
  swaps: [37.15, 38.35],
  home: 39.45,                      // a swipe up: the home screen, the mini window over it
  page2: 40.75,                     // the second page of apps
  app: 41.55,                       // another app opens; the mini window stays on top
  appOut: 43.1,                     // back to the home screen
  stash: 43.6,                      // the mini window into its tongue
  finish: 44.95,                    // done: the tongue lights up, the window comes back with «Готово»
  back: 45.85,                      // a tap: dotop again, the task with every bug ticked off
  checks: 46.05,
  publish: 47.55,                   // «Опубликовать как обновление»
  update: 47.85,                    // the form comes up
  release: 49.0,                    // «Опубликовать обновление»
  feedBack: 49.45,                  // Мира's feed: «Кадр» carries 2.0.1
  notice: 50.15,                    // Мира is told: +50
  loop,                             // the phone steps back; an oval ribbon round it through six steps
  // Where the ribbon reaches each capsule, round after round, faster each time.
  stages: [pass(loop + 0.75, 0.82), pass(loop + 5.67, 0.42), pass(loop + 8.19, 0.26)],
  outro: 62.0,                      // the capsules and the phone gather into the tile
  logo2: 62.4,
  cta: 64.2,
  final: 65.7,
  fade: 65.75,
  end: 67.6
};
export const DURATION = T.end;
export const TYPING = 1.3;
export const SCAN = 1.6;            // how long the first wave takes down the part of the list on screen

// The narrator's lines, played up like a short ad (reels): when each starts and how long it may last (voice4.mjs fits
// the voice into that). Only over what the phone shows — from the feed to the loop; the intro and the logo at the end
// have no voice. `tone` is how he says it: an audio tag for ElevenLabs v3, never spoken and never in the subtitles.
export const VOICE = [
  { id: 'v01', at: 7.9, max: 3.3, tone: 'excited' },        // the feed
  { id: 'v02', at: 11.4, max: 3.6, tone: 'enthusiastic' },  // the grid and the quick run
  { id: 'v03', at: 15.1, max: 3.0, tone: 'playful' },       // the post, the comment typed
  { id: 'v04', at: 20.4, max: 3.3, tone: 'excited' },       // the comment in focus, bugs to the AI agent
  { id: 'v05', at: 25.5, max: 2.8, tone: 'amazed' },        // ИИ-мир, «Разобрать»
  { id: 'v06', at: 28.6, max: 2.5, tone: 'confident' },     // the sort
  { id: 'v07', at: 31.3, max: 4.6, tone: 'amazed' },        // Linux in Safari, Claude Code
  { id: 'v08', at: 36.0, max: 3.3, tone: 'excited' },       // the fix panels
  { id: 'v09', at: 39.6, max: 2.5, tone: 'playful' },       // the home screen, the mini window
  { id: 'v10', at: 42.2, max: 2.7, tone: 'confident' },     // «Фото», the window over it
  { id: 'v11', at: 45.0, max: 0.9, tone: 'excited' },       // the chime
  { id: 'v12', at: 47.7, max: 2.4, tone: 'confident' },     // publish
  { id: 'v13', at: 50.3, max: 2.6, tone: 'excited' },       // the player's reward
  { id: 'v14', at: 53.0, max: 4.0, tone: 'energetic' },     // the loop
  { id: 'v15', at: 57.2, max: 2.4, tone: 'inspired' },
  { id: 'v16', at: 59.4, max: 2.4, tone: 'excited' }        // ends before the logo at 62
];

const COMMENT = { ru: 'Нашла баг: экспорт обрезает тень, если она снизу', en: 'Found a bug: export cuts off the shadow at the bottom' };

// Everything the cut says or shows in words, in both languages. `say` is what the voice reads when it differs from
// what the subtitles show (the name, numbers).
export const TEXT = {
  ru: {
    lang: 'ru',
    voice: {
      v01: 'Лента подстраивается под тебя — как в ТикТоке!',
      v02: 'Игры, сайты, инструменты — всё, что тебе нравится!',
      v03: 'Нашёл баг? Пиши прямо под постом!',
      v04: 'А автор сразу перебрасывает его ИИ-агенту!',
      v05: 'ИИ разбирает отзывы за секунды!',
      v06: 'Шум — долой, баги — в работу!',
      v07: 'Claude Code и Codex — целиком на телефоне: в Safari, на ядре Linux!',
      v08: 'Компьютер в кармане — и он сам чинит баги!',
      v09: 'Сверни в окошко — и занимайся своим!',
      v10: 'Следи за работой из окна — или внутри!',
      v11: 'Готово!',
      v12: 'Публикуешь обновление в один тап —',
      v13: 'а кто помог — получает награду!',
      v14: 'Лента, отзыв, ИИ, обновление — и снова по кругу!',
      v15: 'Каждый круг — проект лучше!',
      v16: 'Твой телефон заиграл новыми красками!'
    },
    say: {
      v01: 'Лента подстраивается под тебя — как в Тик-Токе!',
      v07: 'Клод Код и Кодекс — целиком на телефоне: в Сафари, на ядре Линукс!'
    },
    calls: [['выложи', 'проект'], ['услышь', 'отзывы'], ['почини', 'баги']],
    finalWord: ['с телефона', '.'],
    reading: ['do', 'top', 'app'],
    trio: ['Лента', 'ИИ-мир', 'Linux'],
    cta: 'Сделай телефон компьютером',
    captions: [
      { k: '01 · ЛЕНТА', icon: 'flame', color: '#ffb03b', title: 'Игры, сайты и [инструменты]', at: T.feed + 0.1, until: T.hero - 0.1 },
      { k: '02 · ОТЗЫВ', icon: 'comment', color: '#ff7a8a', title: 'Нашёл баг — [напиши автору]', at: T.hero - 0.1, until: T.focus - 0.1, accent: 'linear-gradient(100deg, #ff7a8a, #ffb03b)' },
      { k: '03 · ИИ-АГЕНТ', icon: 'sparkle', color: '#c9b6ff', title: 'Баги — [сразу ИИ]', at: T.focus - 0.1, until: T.turn - 0.1, violet: true },
      { k: '04 · ИИ-МИР', icon: 'sparkle', color: '#c9b6ff', title: 'Разбор [за секунды]', at: T.turn - 0.1, until: T.linux - 0.2, violet: true },
      { k: '05 · LINUX В SAFARI', icon: 'terminal', color: '#67e8f9', title: 'Claude Code и Codex — [в телефоне]', at: T.linux - 0.2, until: T.signin - 0.15, cyan: true },
      { k: '05 · LINUX В SAFARI', icon: 'terminal', color: '#67e8f9', title: 'Вход — [своим аккаунтом]', at: T.signin - 0.15, until: T.fix - 0.15, cyan: true, keepKicker: true },
      { k: '06 · ИСПРАВЛЕНИЕ', icon: 'code', color: '#c9b6ff', title: 'ИИ чинит [баг за багом]', at: T.fix - 0.15, until: T.home - 0.25, violet: true },
      { k: '07 · МНОГОЗАДАЧНОСТЬ', icon: 'pip', color: '#c9b6ff', title: 'Работа идёт — [ты свободен]', at: T.home - 0.25, until: T.finish - 0.15, violet: true },
      { k: '08 · ГОТОВО', icon: 'check', color: '#3ecf8e', title: 'Все баги [исправлены]', at: T.finish - 0.15, until: T.publish - 0.3, green: true },
      { k: '09 · ОБНОВЛЕНИЕ', icon: 'rocket', color: '#ffd23f', title: 'Сразу [в ленту]', at: T.publish - 0.3, until: T.loop - 0.2, gold: true },
      { k: '10 · ЦИКЛ', icon: 'refresh', color: '#ffb03b', title: 'Круг за кругом — [проект лучше]', at: T.loop - 0.2, until: T.outro - 0.1 }
    ],
    comment: COMMENT.ru,
    agent: { name: 'ИИ-агент', who: 'Кирилл · iPhone', main: 'Тень при экспорте', bugs: ['Вставка на Windows', 'Размыто на ретине', 'Подпись пропадает'] },
    reviews: {
      title: 'Отзывы',
      tags: { bug: ['Баги', 'Баг'], idea: ['Рекомендации', 'Рекомендация'], improve: ['Улучшения', 'Улучшение'], praise: ['Похвала', 'Похвала'] },
      all: 'Все', noise: 'Шум', important: 'Важно', importantFirst: 'важные сверху', reading: 'ИИ читает',
      noiseNames: { spam: 'Спам', joke: 'Мем или шутка', reaction: 'Просто реакция' },
      batch: count => `В работу ИИ: ${count} отзывов · баги`,
      list: [
        ['Мира Котова', 'сейчас', COMMENT.ru, 'bug', true],
        ['Студия Полярис', '2 ч', '🔥🔥🔥', 'noise', false, 'reaction'],
        ['Вера Лис', '3 ч', 'Вставка из буфера на Windows не работает — только перетаскиванием', 'bug', true],
        ['Глеб Смирнов', '5 ч', 'Подпишись на мой канал, раздаю промокоды', 'noise', false, 'spam'],
        ['Студия Полярис', '6 ч', 'Добавьте экспорт сразу в GIF', 'idea'],
        ['Тимур Ахметов', '8 ч', 'На ретине скрины выходят размытыми', 'bug', true],
        ['Ника Ритм', '9 ч', 'го ещё', 'noise', false, 'reaction'],
        ['Вера Лис', '11 ч', 'Тень можно сделать мягче, как в macOS', 'improve'],
        ['Саша Белов', '12 ч', '+1, у меня тоже тень обрезается при экспорте', 'bug', true],
        ['Даша Ким', '14 ч', 'мем: дизайнер видит скрин без тени 😱', 'noise', false, 'joke'],
        ['Глеб Смирнов', '18 ч', 'Экспорт в PNG обрезает тень справа, приходится добавлять отступ руками', 'bug', true],
        ['Саша Белов', '20 ч', 'Пользуюсь каждый день для постов, спасибо!', 'praise'],
        ['Тимур Ахметов', '1 д', 'Подпись пропадает после смены фона', 'bug'],
        ['Глеб Смирнов', '1 д', 'Было бы круто сохранять свои пресеты фонов', 'idea'],
        ['Вера Лис', '1 д', 'лайк', 'noise', false, 'reaction'],
        ['Ника Ритм', '1 д', 'Идея: пресеты размеров под Telegram и VK', 'idea']
      ]
    },
    files: [
      { name: 'src/export.ts', tag: 'Тень на месте', comment: null },
      { name: 'src/clipboard.ts', tag: 'Вставка с Windows', comment: '  // Windows кладёт image/bmp' },
      { name: 'src/canvas.ts', tag: 'Чётко на ретине', comment: null }
    ],
    checks: { title: 'Готово · 4 бага', items: ['Тень не обрезается', 'Вставка на Windows', 'Чётко на ретине', 'Подпись на месте'], tests: 'npm test · 24/24' },
    safari: 'dotop.app',
    terminal: { title: 'Терминал · Linux', prompt: 'kirill@iphone:~/dotop/kadr$', signedIn: 'Вход: твой аккаунт Claude', ready: 'Готов к задачам из ИИ-мира' },
    pip: { title: 'dotop · kadr', lines: ['6 отзывов про баги из «Кадра»:', 'тень при экспорте, вставка на Windows…'], steps: ['Чинит 3 из 4 · canvas.ts', '$ npm test', 'Готово'] },
    home: {
      apps: ['Галерея', 'Плеер', 'Диктофон', 'Часы', 'Погода', 'Финансы', 'Рисунки', 'Видео', 'Места', 'Облако', 'Напоминания', 'Игры', 'Файлы', 'Здоровье', 'Сон', 'Контакты'],
      apps2: ['Почта', 'Заметки', 'Избранное', 'Поиск', 'Браузер', 'Посылки', 'Пароли', 'Идеи', 'Фото', 'Загрузки', 'Чат', 'Задачи'],
      gallery: 'Фото', recent: 'Недавние', count: '1 284 фото'
    },
    notice: { who: 'Мире пришло', text: '«Кадр»: твой отзыв вышел в обновлении — +50 искр', now: 'сейчас', initials: 'МК' },
    loop: [['flame', 'Лента'], ['comment', 'Отзыв'], ['sparkle', 'Разбор ИИ'], ['terminal', 'Claude Code · Codex'], ['code', 'ИИ чинит'], ['refresh', 'Обновление']],
    start: 'СТАРТ',
    version: 'Кадр',
    marquee: { feed: 'ИГРЫ · САЙТЫ', review: 'ОТЗЫВЫ', agent: 'ИИ-АГЕНТ', sort: 'РАЗБОР', linux: 'LINUX', fix: 'ИСПРАВЛЕНИЕ', away: 'В ФОНЕ', update: 'ОБНОВЛЕНИЕ' }
  },
  en: {
    lang: 'en',
    voice: {
      v01: 'This feed learns what you love — just like TikTok!',
      v02: 'Games, sites, tools — all picked for you!',
      v03: 'Found a bug? Drop it right under the post!',
      v04: 'And the author sends it straight to an AI agent!',
      v05: 'AI sorts the reviews in seconds!',
      v06: 'Noise out — bugs to work!',
      v07: 'Full Claude Code and Codex — right in Safari, on a Linux kernel!',
      v08: 'A computer in your pocket — fixing bugs on its own!',
      v09: 'Shrink it to a window, do your thing!',
      v10: 'Watch it work — from the window or inside!',
      v11: 'Done!',
      v12: 'Ship the update in one tap —',
      v13: 'and everyone who helped gets rewarded!',
      v14: 'Feed, feedback, AI, update — and around again!',
      v15: 'Every loop, a better project!',
      v16: 'Your phone just leveled up!'
    },
    say: {},
    calls: [['post', 'project'], ['hear', 'feedback'], ['fix', 'bugs']],
    finalWord: ['from your phone', '.'],
    reading: ['do', 'top', 'app'],
    trio: ['Feed', 'AI World', 'Linux'],
    cta: 'Make your phone a computer',
    captions: [
      { k: '01 · FEED', icon: 'flame', color: '#ffb03b', title: 'Games, sites and [tools]', at: T.feed + 0.1, until: T.hero - 0.1 },
      { k: '02 · FEEDBACK', icon: 'comment', color: '#ff7a8a', title: 'Found a bug? [Tell the author]', at: T.hero - 0.1, until: T.focus - 0.1, accent: 'linear-gradient(100deg, #ff7a8a, #ffb03b)' },
      { k: '03 · AI AGENT', icon: 'sparkle', color: '#c9b6ff', title: 'Bugs go [straight to AI]', at: T.focus - 0.1, until: T.turn - 0.1, violet: true },
      { k: '04 · AI WORLD', icon: 'sparkle', color: '#c9b6ff', title: 'Sorted [in seconds]', at: T.turn - 0.1, until: T.linux - 0.2, violet: true },
      { k: '05 · LINUX IN SAFARI', icon: 'terminal', color: '#67e8f9', title: 'Claude Code & Codex [on your phone]', at: T.linux - 0.2, until: T.signin - 0.15, cyan: true },
      { k: '05 · LINUX IN SAFARI', icon: 'terminal', color: '#67e8f9', title: 'Sign in with [your own account]', at: T.signin - 0.15, until: T.fix - 0.15, cyan: true, keepKicker: true },
      { k: '06 · FIXING', icon: 'code', color: '#c9b6ff', title: 'AI fixes [bug after bug]', at: T.fix - 0.15, until: T.home - 0.25, violet: true },
      { k: '07 · MULTITASKING', icon: 'pip', color: '#c9b6ff', title: 'It keeps working — [you’re free]', at: T.home - 0.25, until: T.finish - 0.15, violet: true },
      { k: '08 · DONE', icon: 'check', color: '#3ecf8e', title: 'Every bug [fixed]', at: T.finish - 0.15, until: T.publish - 0.3, green: true },
      { k: '09 · UPDATE', icon: 'rocket', color: '#ffd23f', title: 'Straight [to the feed]', at: T.publish - 0.3, until: T.loop - 0.2, gold: true },
      { k: '10 · THE LOOP', icon: 'refresh', color: '#ffb03b', title: 'Every loop, [a better project]', at: T.loop - 0.2, until: T.outro - 0.1 }
    ],
    comment: COMMENT.en,
    agent: { name: 'AI agent', who: 'Ken · iPhone', main: 'Shadow on export', bugs: ['Paste on Windows', 'Blurry on Retina', 'Caption disappears'] },
    reviews: {
      title: 'Reviews',
      tags: { bug: ['Bugs', 'Bug'], idea: ['Recommendations', 'Recommendation'], improve: ['Improvements', 'Improvement'], praise: ['Praise', 'Praise'] },
      all: 'All', noise: 'Noise', important: 'Important', importantFirst: 'important first', reading: 'AI reading',
      noiseNames: { spam: 'Spam', joke: 'Meme or joke', reaction: 'Just a reaction' },
      batch: count => `To the AI: ${count} reviews · bugs`,
      list: [
        ['Mira Cole', 'now', COMMENT.en, 'bug', true],
        ['Polaris Studio', '2h', '🔥🔥🔥', 'noise', false, 'reaction'],
        ['Vera Fox', '3h', 'Paste from clipboard doesn’t work on Windows — only drag and drop', 'bug', true],
        ['Glen Smith', '5h', 'Follow my channel, giving away promo codes', 'noise', false, 'spam'],
        ['Polaris Studio', '6h', 'Add export straight to GIF', 'idea'],
        ['Tim Ash', '8h', 'Screenshots come out blurry on Retina', 'bug', true],
        ['Nika Ray', '9h', 'moar', 'noise', false, 'reaction'],
        ['Vera Fox', '11h', 'The shadow could be softer, like in macOS', 'improve'],
        ['Sam Bell', '12h', '+1, my shadow gets cut off on export too', 'bug', true],
        ['Dana Kim', '14h', 'meme: a designer sees a screenshot with no shadow 😱', 'noise', false, 'joke'],
        ['Glen Smith', '18h', 'PNG export cuts the shadow on the right, I add padding by hand', 'bug', true],
        ['Sam Bell', '20h', 'I use it every day for my posts, thanks!', 'praise'],
        ['Tim Ash', '1d', 'The caption disappears after changing the backdrop', 'bug'],
        ['Glen Smith', '1d', 'Would love to save my own backdrop presets', 'idea'],
        ['Vera Fox', '1d', 'like', 'noise', false, 'reaction'],
        ['Nika Ray', '1d', 'Idea: size presets for Telegram and X', 'idea']
      ]
    },
    files: [
      { name: 'src/export.ts', tag: 'Shadow kept', comment: null },
      { name: 'src/clipboard.ts', tag: 'Paste on Windows', comment: '  // Windows puts image/bmp' },
      { name: 'src/canvas.ts', tag: 'Sharp on Retina', comment: null }
    ],
    checks: { title: 'Done · 4 bugs', items: ['Shadow not cropped', 'Paste on Windows', 'Sharp on Retina', 'Caption stays'], tests: 'npm test · 24/24' },
    safari: 'dotop.app',
    terminal: { title: 'Terminal · Linux', prompt: 'ken@iphone:~/dotop/framely$', signedIn: 'Signed in: your Claude account', ready: 'Ready for AI World tasks' },
    pip: { title: 'dotop · framely', lines: ['6 bug reports from Framely:', 'export shadow, paste on Windows…'], steps: ['Fixing 3 of 4 · canvas.ts', '$ npm test', 'Done'] },
    home: {
      apps: ['Gallery', 'Player', 'Recorder', 'Clock', 'Weather', 'Finance', 'Sketch', 'Video', 'Places', 'Cloud', 'Reminders', 'Games', 'Files', 'Health', 'Sleep', 'Contacts'],
      apps2: ['Mail', 'Notes', 'Favorites', 'Search', 'Browser', 'Parcels', 'Passwords', 'Ideas', 'Photos', 'Downloads', 'Chat', 'Tasks'],
      gallery: 'Photos', recent: 'Recents', count: '1,284 photos'
    },
    notice: { who: 'Mira got', text: 'Framely: your report shipped in an update — +50 sparks', now: 'now', initials: 'MC' },
    loop: [['flame', 'Feed'], ['comment', 'Feedback'], ['sparkle', 'AI sorting'], ['terminal', 'Claude Code · Codex'], ['code', 'AI fixes'], ['refresh', 'Update']],
    start: 'START',
    version: 'Framely',
    marquee: { feed: 'GAMES · SITES', review: 'FEEDBACK', agent: 'AI AGENT', sort: 'SORTING', linux: 'LINUX', fix: 'FIXING', away: 'IN THE BACKGROUND', update: 'UPDATE' }
  }
};

// The interface sounds (music.mjs, CUT=4). The narrator is mixed over them, and they duck under his voice.
const typed = (at, count, length) => Array.from({ length: count }, (_, index) => ({ t: at + index * length / count, kind: 'key' }));
export const cues = [
  ...T.words.slice(0, 3).flatMap(at => typed(at, 8, 0.3)),
  { t: T.words[3], kind: 'thud' },
  { t: T.logo - 0.1, kind: 'whoosh', length: 0.9 }, { t: T.logo + 0.9, kind: 'pop' }, { t: T.tile, kind: 'thud' },
  { t: T.word + 0.25, kind: 'swipe' }, { t: T.reading, kind: 'tick' }, { t: T.phoneIn, kind: 'whoosh', length: 0.8 },
  ...T.swipes.map(t => ({ t: t - 0.05, kind: 'swipe' })),
  { t: T.pinch1, kind: 'whoosh', length: 0.5, soft: true }, { t: T.pinch2, kind: 'whoosh', length: 0.45, soft: true },
  { t: T.fast, kind: 'swipe' }, { t: T.fast + 0.35, kind: 'swipe' }, ...[0.7, 0.85, 1.0, 1.12, 1.24].map(o => ({ t: T.fast + o, kind: 'tick' })),
  { t: T.tapKadr, kind: 'tap' }, { t: T.hero, kind: 'whoosh', length: 0.6, soft: true },
  { t: T.down, kind: 'swipe' },
  { t: T.type, kind: 'tap' }, ...typed(T.type + 0.12, 22, TYPING),
  { t: T.post, kind: 'tap' }, { t: T.up, kind: 'whoosh', length: 0.45, soft: true }, { t: T.up + 0.4, kind: 'pop' },
  { t: T.zoom, kind: 'whoosh', length: 0.7, soft: true },
  { t: T.focus, kind: 'whoosh', length: 0.6, soft: true },
  { t: T.agent + 0.2, kind: 'zip', length: 0.5 }, { t: T.agent + 1.1, kind: 'pop' }, { t: T.agent + 1.45, kind: 'tick' }, { t: T.agent + 1.7, kind: 'tick' }, { t: T.agent + 1.95, kind: 'tick' },
  { t: T.turn, kind: 'flip' },
  { t: T.dock, kind: 'whoosh', length: 0.9, soft: true }, { t: T.dock + 0.95, kind: 'pop' },
  { t: T.run, kind: 'tap' },
  ...Array.from({ length: 10 }, (_, index) => ({ t: T.tags + 0.12 + index * 0.15, kind: 'tick' })),
  { t: T.group, kind: 'whoosh', length: 0.9, soft: true }, { t: T.grouped + 0.45, kind: 'pop' },
  { t: T.batch, kind: 'tap' }, { t: T.fly + 0.1, kind: 'whoosh', length: 0.7 },
  { t: T.linux, kind: 'whoosh', length: 0.5, soft: true }, { t: T.connect, kind: 'tap' },
  ...Array.from({ length: 9 }, (_, index) => ({ t: T.boot + 0.1 + index * 0.13, kind: 'key' })),
  { t: T.claude, kind: 'ding' }, { t: T.signin, kind: 'tick' }, { t: T.ready, kind: 'tap' }, { t: T.done, kind: 'ding' },
  { t: T.fix, kind: 'whoosh', length: 0.6 }, ...T.swaps.map(t => ({ t, kind: 'swipe' })),
  { t: T.fix + 1.0, kind: 'tick' }, { t: T.swaps[0] + 0.9, kind: 'tick' }, { t: T.swaps[1] + 0.9, kind: 'tick' },
  { t: T.home - 0.05, kind: 'whoosh', length: 0.55, soft: true }, { t: T.home + 0.45, kind: 'pop' },
  { t: T.page2, kind: 'swipe' }, { t: T.app - 0.05, kind: 'tap' }, { t: T.app + 0.05, kind: 'whoosh', length: 0.45, soft: true },
  { t: T.app + 0.8, kind: 'swipe' }, { t: T.appOut, kind: 'whoosh', length: 0.5, soft: true },
  { t: T.stash, kind: 'swipe' },
  { t: T.finish, kind: 'chime' },
  { t: T.back, kind: 'tap' }, { t: T.back + 0.05, kind: 'whoosh', length: 0.45, soft: true },
  ...[0, 1, 2, 3].map(index => ({ t: T.checks + 0.35 + index * 0.24, kind: 'tick' })),
  { t: T.publish, kind: 'tap' }, { t: T.update, kind: 'whoosh', length: 0.5, soft: true },
  { t: T.release, kind: 'tap' }, { t: T.release + 0.1, kind: 'whoosh', length: 0.5 },
  { t: T.feedBack + 0.2, kind: 'ding' }, { t: T.notice, kind: 'notice' },
  { t: T.loop, kind: 'whoosh', length: 0.6, soft: true },
  ...T.stages.flat().map(t => ({ t, kind: 'tick' })),
  { t: T.outro, kind: 'zip', length: 0.5 },
  { t: T.logo2 - 0.15, kind: 'whoosh', length: 0.9 }, { t: T.logo2 + 0.95, kind: 'pop' },
  { t: T.cta, kind: 'ding' }, { t: T.final, kind: 'thud' }
];
