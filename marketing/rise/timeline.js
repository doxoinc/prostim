// «С низов — до топа»: the script and its clock. `voice.mjs` cuts the narrator's take between phrases, adds air and writes
// voice/clock.json with every word's time and every shot's borders: Blender, the titles and the sound all read that.
export const FPS = 30, LEAD = 0.3, TAIL = 1.5;
// [id, what is said, seconds of air after it]
export const SCRIPT = [
  ['find', 'Найди отзывы.', 0.14],
  ['read', 'Прочитай.', 0.1],
  ['copy', 'Скопируй.', 0.08],
  ['send', 'Перешли.', 0.06],
  ['explain', 'Объясни.', 0.22],
  ['stop', 'Хватит!', 0.42],
  ['post', 'Просто выложи проект.', 0.3],
  ['feed', 'Лента сама найдёт, кому он нужен.', 0.36],
  ['try', 'Его пробуют сразу,', 0.08],
  ['web', 'прямо в браузере.', 0.5],
  ['rate', 'Оценивают.', 0.18],
  ['argue', 'Спорят.', 0.18],
  ['bugs', 'Находят баги.', 0.4],
  ['sort', 'Нейросеть разложит всё по полочкам', 0.14],
  ['fix', 'и починит код.', 0.24],
  ['phone', 'Прямо в телефоне.', 0.36],
  ['out', 'Обновление —', 0.14],
  ['all', 'сразу у всех!', 0.4],
  ['helped', 'Кто помог —', 0.12],
  ['reward', 'получит искры и рейтинг.', 0.4],
  ['open', 'Код открыт?', 0.2],
  ['branch', 'Сделай свою ветку', 0.1],
  ['together', 'и развивай вместе.', 0.4],
  ['round', 'Круг за кругом:', 0.14],
  ['faster', 'быстрее,', 0.1],
  ['better', 'лучше,', 0.1],
  ['higher', 'выше!', 0.44],
  ['bottom', 'С низов —', 0.16],
  ['top', 'до топа!', 0.5],
  ['name', 'Дотоп —', 0.14],
  ['makers', 'для тех, кто создаёт!', 0]
];
// Every shot begins a little before its phrase: [shot, phrase, seconds before].
export const SHOTS = [['mess', null, 0], ['post', 'post', 0.3], ['feed', 'feed', 0.22], ['play', 'try', 0.24], ['rate', 'rate', 0.26], ['shelf', 'sort', 0.26], ['fix', 'fix', 0.12], ['wave', 'out', 0.24], ['reward', 'helped', 0.26], ['tree', 'open', 0.26], ['spiral', 'round', 0.26], ['end', 'bottom', 0.3]];
