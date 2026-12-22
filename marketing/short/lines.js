// What stands on the screen while the narrator speaks: one headline at a time, each word on its own word. The headlines
// keep to the top third, clear of the buttons and the caption that TikTok and Shorts lay over a video.
const INK = '#0b4a40', WHITE = '#ffffff', SOFT = '#2e9c8b', ICE = '#dfe5ec', DAY = 'rgba(226,245,241,.96)', NIGHT = 'rgba(5,8,12,.86)';
export function lines({ w, p }) {
  const list = [], add = (rows, from, to, more = {}) => list.push({ rows, from, to, color: INK, ...more });
  const dark = { color: WHITE }, steel = { color: ICE, veil: NIGHT };
  add([[['Игра', w('ready', 0)], ['готова', w('ready', 1)]]], p('ready').start, w('online', 0) - 0.3, dark);
  add([[['Она', w('online', 0)], ['в\u00a0сети', w('online', 1)]]], p('online').start, w('silence', 0) - 0.3, dark);
  add([[['И…', w('silence', 0)], ['тишина', w('silence', 1)]]], p('silence').start, w('look', 0) - 0.35, { color: '#8fa6a1' });
  add([[['А\u00a0теперь', w('look', 0)], ['смотри', w('look', 2)]]], p('look').start, w('this', 0) - 0.22, dark);
  add([[['Это', w('this', 0) + 0.05], ['dotop', w('this', 1)]]], w('this', 0) + 0.05, w('feed', 0) - 0.3, { size: 150 });
  add([[['Лента', w('feed', 0)], ['игр', w('feed', 1)]], [['и\u00a0приложений', w('feed', 2)]]], p('feed').start, w('swipe', 0) - 0.28);
  add([[['Один', w('swipe', 0)], ['свайп', w('swipe', 1)]], [['и\u00a0ты\u00a0внутри', w('swipe', 3)]]], p('swipe').start, w('nodown', 0) - 0.3, { veil: DAY });
  add([[['Без', w('nodown', 0)], ['скачивания', w('nodown', 1)]]], p('nodown').start, w('nostore', 0) - 0.12, { veil: DAY });
  add([[['Без', w('nostore', 0) + 0.12], ['магазинов', w('nostore', 1)]]], p('nostore').start + 0.06, w('broke', 0) - 0.3, { veil: DAY });
  add([[['Что-то', w('broke', 0)]], [['сломалось?', w('broke', 1)]]], p('broke').start, w('press', 0) - 0.3, { veil: DAY });
  add([[['Одно', w('press', 0)], ['нажатие', w('press', 1)]]], p('press').start, w('record', 0) - 0.12, { veil: DAY });
  add([[['Автор', w('record', 1)], ['видит', w('record', 2)]], [['запись\u00a0бага', w('record', 3)]]], w('record', 1), w('ai', 0) - 0.86);
  add([[['Дальше', w('ai', 0)]], [['работает', w('ai', 1)], ['ИИ', w('ai', 2)]]], p('ai').start, w('finds', 0) - 0.25, steel);
  add([[['Находит', w('finds', 0)]], [['ошибку', w('finds', 1)]]], p('finds').start, w('fixes', 0) - 0.3, steel);
  add([[['Чинит', w('fixes', 0)], ['код', w('fixes', 1)]]], p('fixes').start, w('builds', 0) - 0.3, steel);
  add([[['Собирает', w('builds', 0)]], [['обновление', w('builds', 1)]]], p('builds').start, w('phone', 0) - 0.28, steel);
  add([[['Прямо', w('phone', 0)]], [['в\u00a0телефоне', w('phone', 1)]]], p('phone').start, w('nopc', 0) - 0.3, steel);
  add([[['Компьютер', w('nopc', 0)]], [['не\u00a0нужен', w('nopc', 1)]]], p('nopc').start, p('nopc').end + 0.22, steel);
  add([[['Обновление', w('out', 0)]], [['вышло', w('out', 1)]]], p('out').start, w('all', 0) - 0.18, { veil: DAY });
  add([[['У\u00a0всех\u00a0уже', w('all', 1)]], [['новая\u00a0версия', w('all', 4)]]], w('all', 1), w('helper', 0) - 0.28, { veil: DAY });
  add([[['Тому,', w('helper', 1)], ['кто', w('helper', 2)]], [['помог,\u00a0—', w('helper', 3)]]], w('helper', 1), w('reward', 0) - 0.2, { veil: DAY });
  add([[['награда', w('reward', 0) + 0.06]]], p('reward').start, p('reward').end + 0.16, { size: 150 });
  add([[['Играют', w('play', 0)]]], p('play').start, w('hint', 0) - 0.3, { size: 136, veil: DAY });
  add([[['Подсказывают', w('hint', 0)]]], p('hint').start, w('back', 0) - 0.3, { size: 136, veil: DAY });
  add([[['Поддерживают', w('back', 0)]]], p('back').start, w('higher', 0) - 0.3, { size: 136, veil: DAY });
  add([[['С\u00a0каждым\u00a0кругом', w('higher', 1)]], [['ты\u00a0—\u00a0выше', w('higher', 4)]]], w('higher', 1), p('higher').end + 0.04, { veil: DAY });
  add([[['Начни', w('dot', 0)], ['с\u00a0точки', w('dot', 1)]]], p('dot').start, w('top', 0) - 0.3);
  add([[['Дойди', w('top', 0)], ['до\u00a0топа', w('top', 1)]]], p('top').start, w('name', 0) - 0.3);
  add([[['Покажи,', w('show', 0)], ['что\u00a0умеешь', w('show', 1)]]], p('show').start, 1e6);
  add([[['dotop.app', p('show').end + 0.1]]], p('show').end + 0.1, 1e6, { y: 1486, size: 72, weight: 700, color: SOFT });
  return list;
}
