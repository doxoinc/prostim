// Real money inside dotop, apart from sparks: the author's fund for paying people, what a person has earned and
// may take out, shares in a game. All sums are whole US cents. Shared by the page and the server.

export const MONEY_FEE = 10;                                        // per cent on top, paid by the one who pays
export const moneyRewards = [100, 200, 300, 500, 1000, 2000];       // for an accepted report
export const moneyTips = [100, 300, 500, 1000, 2000];               // for one comment
export const moneyFunds = [10, 25, 50, 100];                        // dollars put into the fund at once
export const MONEY_FUND_MAX = 500;
export const MONEY_ORDER_MIN = 1000;                                // a paid test is worth opening from $10
export const MONEY_OUT_MIN = 1000;
export const SHARE_MAX = 30;                                        // one person's share, per cent
export const SHARES_MAX = 50;                                       // all shares of a game together

export const feeOf = cents => Math.ceil(cents * MONEY_FEE / 100);
export const costOf = cents => cents + feeOf(cents);
export const centsText = cents => { const sum = Math.round(Number(cents) || 0); const size = Math.abs(sum); return `${sum < 0 ? '−' : ''}$${size % 100 ? (size / 100).toFixed(2) : size / 100}`; };

// Where money goes out. No cards: their numbers are not something to keep here.
export const payoutWays = [
  ['usdt-ton', 'USDT · TON', 'Адрес кошелька: UQ… или EQ…'],
  ['usdt-trc20', 'USDT · TRC20', 'Адрес кошелька: T…'],
  ['paypal', 'PayPal', 'Почта в PayPal'],
  ['other', 'Другой способ', 'Ник в Telegram — договоримся']
];
const payoutShapes = { 'usdt-ton': /^[EU]Q[A-Za-z0-9_-]{46}$/, 'usdt-trc20': /^T[1-9A-HJ-NP-Za-km-z]{33}$/, paypal: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, other: /^@?[A-Za-z0-9_]{4,32}$/ };
export const payoutOk = (way, to) => Boolean(payoutShapes[way]?.test(String(to || '').trim()));

// How a game's income is divided: every agreed share by its per cent, down to a cent; the rest is the author's.
export function splitIncome(cents, shares) {
  const parts = (shares || []).filter(share => share.state === 'agreed').map(share => ({ userId: share.userId, percent: share.percent, cents: Math.floor(cents * share.percent / 100) }));
  return { parts, rest: cents - parts.reduce((sum, part) => sum + part.cents, 0) };
}
export const sharesTaken = shares => (shares || []).reduce((sum, share) => sum + share.percent, 0);
