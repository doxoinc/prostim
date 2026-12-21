/* The publisher's side of Steam, shared by the server and the page: where an application stands, what the
   publisher asked to change, and the paid services an author can order (each one priced by the publisher). */

// An application moves along this path; «Нужны правки» and «Не подошла» are turns off it.
export const applicationStates = [
  ['sent', 'Отправлена', 'send'],
  ['review', 'Смотрим', 'eye'],
  ['changes', 'Нужны правки', 'pen'],
  ['contract', 'Договор', 'briefcase'],
  ['page', 'Готовим страницу', 'image'],
  ['soon', 'Скоро в Steam', 'rocket'],
  ['released', 'Вышла в Steam', 'check'],
  ['declined', 'Не подошла', 'close']
];
export const applicationPath = ['sent', 'review', 'contract', 'page', 'soon', 'released'];
const stateIds = applicationStates.map(([id]) => id);
export const applicationLabel = state => applicationStates.find(([id]) => id === state)?.[1] || 'Отправлена';

// Older applications kept only a status word.
export function applicationState(application) {
  if (stateIds.includes(application?.state)) return application.state;
  return applicationStates.find(([, label]) => label === application?.status)?.[0] || 'sent';
}

// How far along the path: the step it is on (a turn counts as the step before it).
export function applicationStep(state) {
  if (state === 'changes') return applicationPath.indexOf('review');
  if (state === 'declined') return -1;
  return Math.max(0, applicationPath.indexOf(state));
}

// What the post shows once the publisher moves the application.
export function steamStatusFor(state) {
  if (state === 'soon') return 'coming';
  if (state === 'released') return 'released';
  if (state === 'declined') return 'preparing';
  return 'applied';
}

// Services an author can order apart from publishing. `price` is the starting price in dollars (null: on request);
// the publisher names the exact price of each order and can change these in «Админка → Издатель».
export const publisherOffers = [
  { id: 'review', icon: 'eye', title: 'Разбор страницы Steam', text: 'Проверим капсулы, описание, теги, скриншоты и трейлер и пришлём список правок по пунктам.', price: 29, days: '2 дня' },
  { id: 'page', icon: 'image', title: 'Страница Steam под ключ', text: 'Капсулы всех размеров, описание, теги и подбор скриншотов по требованиям Valve.', price: 149, days: '7 дней' },
  { id: 'trailer', icon: 'film', title: 'Трейлер', text: 'Монтаж 60–90 секунд из твоих записей геймплея, с музыкой и титрами.', price: 199, days: '10 дней' },
  { id: 'localization', icon: 'globe', title: 'Локализация', text: 'Перевод игры и страницы Steam на английский, китайский, испанский, португальский, немецкий и другие. Цена — за язык.', price: 79, days: '7 дней' },
  { id: 'playtest', icon: 'bug', title: 'Плейтест-кампания', text: 'Наберём тестеров dotop, дадим им задание по шагам и пришлём сводку багов и впечатлений.', price: 49, days: '5 дней' },
  { id: 'nextfest', icon: 'rocket', title: 'Подготовка к Next Fest', text: 'Демо, страница «Скоро выйдет», новости, план стримов и сбор вишлистов к фестивалю.', price: 99, days: '14 дней' },
  { id: 'press', icon: 'megaphone', title: 'Пресс-кит и рассылка', text: 'Пресс-кит, список кураторов, стримеров и изданий под жанр и письма от издателя.', price: 79, days: '7 дней' },
  { id: 'audit', icon: 'code', title: 'ИИ-аудит кода', text: 'Агент в ИИ-мире проверит проект: ошибки, производительность, сборку под Steam. Отчёт с планом правок.', price: 39, days: '1 день' },
  { id: 'port', icon: 'phone', title: 'Порт на веб и мобильные', text: 'Сборка для браузера, Android или iOS — оценим, когда посмотрим проект.', price: null, days: '' }
];

// The catalog with the publisher's prices and the services turned off left out.
export function offersWith(settings = {}) {
  return publisherOffers
    .map(offer => ({ ...offer, price: settings[offer.id]?.price === undefined ? offer.price : settings[offer.id].price, on: settings[offer.id]?.on !== false }))
    .filter(offer => offer.on);
}

export function cleanOfferPrice(value) {
  if (value === null || value === '' || value === undefined) return null;
  const price = Math.round(Number(value) * 100) / 100;
  return Number.isFinite(price) && price >= 1 && price <= 100000 ? price : undefined;
}

export const orderStates = [
  ['new', 'Новый', 'send'],
  ['quoted', 'Ждёт оплаты', 'coins'],
  ['paid', 'Оплачен', 'check'],
  ['working', 'В работе', 'gear'],
  ['done', 'Готово', 'check'],
  ['declined', 'Отклонён', 'close'],
  ['canceled', 'Отменён', 'close']
];
export const orderLabel = state => orderStates.find(([id]) => id === state)?.[1] || 'Новый';
export const orderOpen = order => ['new', 'quoted', 'paid', 'working'].includes(order?.state);

// A request of the publisher becomes a task for the AI in the project's folder.
export function taskFromRequest(application, request) {
  return `Издатель просит доработать «${application.title}» перед выпуском в Steam: ${request.text}\n\nСделай это в проекте. Если нужно решение автора или материалы, которых нет в папке (картинки, тексты, ссылки), — перечисли их. В конце коротко опиши, что изменилось.`;
}

// Illustrative progressive tiers for one game's gross USD sales. Round only the
// publisher's share to cents, then give the author the remaining payout.
export function steamEstimate(gross, fee) {
  const first = Math.min(gross, 10_000_000);
  const second = Math.max(0, Math.min(gross, 50_000_000) - first);
  const steamCents = first * 30 + second * 25 + (gross - first - second) * 20;
  const payoutCents = gross * 100 - steamCents;
  const publisherCents = Math.round(payoutCents * fee);
  return {
    gross, steam: steamCents / 100, payout: payoutCents / 100,
    publisher: publisherCents / 100, author: (payoutCents - publisherCents) / 100
  };
}
