// Paid reach, shared by the server (prices, what it sells) and the browser (where ads go in the feed):
// promotion packages for a post, the «dotop Плюс» subscription, and the ad rotation in the feed.

// One ad after every five posts, like in short-video feeds.
export const AD_EVERY = 5;

export const boostPlans = [
  { id: 'day', title: '1 день', days: 1, impressions: 300, price: 9.99 },
  { id: 'week', title: '7 дней', days: 7, impressions: 3000, price: 39.99, best: true },
  { id: 'month', title: '30 дней', days: 30, impressions: 15000, price: 124.99 }
];

export const PLUS_DISCOUNT = 0.2;

// Top-ups of the ИИ-мир cloud balance, in US dollars (all prices are).
export const cloudPacks = [1, 3, 10];

export const plusPlan = {
  id: 'plus', title: 'dotop Плюс', price: 2.99, firstPrice: 0.99, trialHours: 24, days: 30,
  perks: ['Лента без рекламы', `Скидка ${PLUS_DISCOUNT * 100}% на продвижение и день продвижения бесплатно каждый месяц`, 'ИИ-мир: облако dotop каждый месяц включено (сверх — по балансу), до 6 компьютеров, файлы до 100 МБ', 'Облачный ПК: 10 часов в месяц — работай с iPhone и Android без своего компьютера', 'Тест-задания: до 50 тестеров и место выше в списке заданий', 'Steam: заявку смотрят первой, проверка документов бесплатно', 'Оформление профиля: 18 живых тем, украшения аватарки, эффекты имени и статус', 'Видео в постах в 2K: 1440p и 60 кадров', 'Значок Плюс и новые функции первым']
};

// Without Plus and with it, side by side: everything that works for free stays free.
export const plusCompare = [
  ['Лента, комментарии, публикация постов', 'есть', 'есть'],
  ['Качество видео в постах', 'до Full HD 1080p', 'до 2K 1440p, 60 кадров'],
  ['Реклама в ленте', 'каждый 6-й пост', 'нет'],
  ['Тест-задания: тестеров', '10', '50, выше в списке'],
  ['Искры за помощь авторам', 'есть', 'есть'],
  ['Продвижение поста', 'полная цена', '−20% и день в подарок'],
  ['ИИ-мир: облако dotop (Claude и GPT без своего аккаунта)', 'по балансу', 'включено каждый месяц'],
  ['ИИ-мир: компьютеров', '2', '6'],
  ['Облачный ПК — с iPhone и Android без своего компьютера', 'нет', '10 ч в месяц, дальше по балансу'],
  ['ИИ-мир: файлы к задаче', 'до 25 МБ', 'до 100 МБ'],
  ['Голосовые комментарии', '—', 'есть'],
  ['Оформление профиля', 'за искры', '18 тем, украшения, эффекты имени'],
  ['Заявка в Steam', 'в очереди', 'первой']
];

// What Plus changes in ИИ-мир.
export const aiLimits = { free: { devices: 2, fileMb: 25, history: 60 }, plus: { devices: 6, fileMb: 100, history: 200 } };

export function boostPlan(id) {
  return boostPlans.find(plan => plan.id === id) || null;
}

export function boostPrice(plan, plus = false) {
  return Math.round(plan.price * (plus ? 1 - PLUS_DISCOUNT : 1) * 100) / 100;
}

// Weaves ads into a run of feed entries. After every AD_EVERY posts the next paid ad in rotation goes in,
// never next to the same post. `state` carries the counts and rotation into the next run, so ads keep
// their rhythm when the feed grows.
//
// `house` are dotop's own cards (Plus, ИИ-мир, publishing in Steam), in turn, on a rhythm of their own:
// one after every HOUSE_EVERY posts, whether paid ads run or not. Where both fall on the same spot the
// house card goes in and the paid ad waits for the next post.
export const HOUSE_EVERY = 20;

export function placeAds(entries, ads, state = { since: 0, next: 0 }, house = []) {
  if (!ads?.length && !house?.length) return entries;
  state.house ??= 0;
  state.houseSince ??= 0;
  const placed = [];
  entries.forEach((entry, index) => {
    placed.push(entry);
    if (!entry.id || entry.ad) return;
    state.since += 1;
    state.houseSince += 1;
    if (house?.length && state.houseSince >= HOUSE_EVERY) {
      placed.push({ id: '', ad: house[state.house % house.length], reason: 'ad' });
      state.house += 1;
      state.houseSince = 0;
      return;
    }
    if (!ads?.length || state.since < AD_EVERY) return;
    const following = entries.slice(index + 1).find(item => item.id)?.id;
    for (let step = 0; step < ads.length; step += 1) {
      const ad = ads[(state.next + step) % ads.length];
      if (ad.projectId === entry.id || ad.projectId === following) continue;
      placed.push({ id: ad.projectId, ad: ad.id, reason: 'ad' });
      state.next = (state.next + step + 1) % ads.length;
      state.since = 0;
      break;
    }
  });
  return placed;
}
