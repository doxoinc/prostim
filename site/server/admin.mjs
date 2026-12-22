// «Админка» (#/admin): what the site's admins change without a deploy — the payment keys and switches, features,
// bonus codes and the referral programme.
//
// Who is an admin: the handles in ADMIN_HANDLES (SSM, comma-separated; they cannot be removed from the page) and the
// people they add on the page. Payment keys typed on the page are kept sealed (AES-256-GCM with the vault key, the
// same as people's own model keys) and laid over the server's environment: a key set here wins over the one in AWS,
// «Убрать» goes back to the AWS one. The browser never gets a key back, only its last four characters.
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto';

export const PROVIDERS = {
  stars: { label: 'Telegram Stars', keys: [['TELEGRAM_BOT_TOKEN', 'Токен бота']], sandbox: '' },
  cryptobot: { label: 'CryptoBot', keys: [['CRYPTOPAY_TOKEN', 'API Token']], sandbox: 'CRYPTOPAY_TESTNET' },
  nowpayments: { label: 'NOWPayments', keys: [['NOWPAYMENTS_API_KEY', 'API key'], ['NOWPAYMENTS_IPN_SECRET', 'IPN secret']], sandbox: 'NOWPAYMENTS_SANDBOX' },
  paypal: { label: 'PayPal', keys: [['PAYPAL_CLIENT_ID', 'Client ID'], ['PAYPAL_CLIENT_SECRET', 'Secret']], sandbox: 'PAYPAL_SANDBOX' },
  creem: { label: 'Creem', keys: [['CREEM_API_KEY', 'API key'], ['CREEM_PRODUCT_ID', 'Product ID'], ['CREEM_WEBHOOK_SECRET', 'Webhook secret']], sandbox: 'CREEM_SANDBOX' }
};

// Sign-in with a service: the Client ID and secret of the app made in the service's developer console. Kept
// the same way as the payment keys — sealed, laid over the environment, back to AWS's own with «Убрать».
export const SIGN_IN = {
  google: { label: 'Google', keys: [['GOOGLE_CLIENT_ID', 'Client ID'], ['GOOGLE_CLIENT_SECRET', 'Client secret']] },
  yandex: { label: 'Яндекс ID', keys: [['YANDEX_CLIENT_ID', 'ClientID'], ['YANDEX_CLIENT_SECRET', 'Client secret']] },
  github: { label: 'GitHub', keys: [['GITHUB_CLIENT_ID', 'Client ID'], ['GITHUB_CLIENT_SECRET', 'Client secret']] }
};
const keyGroup = id => PROVIDERS[id] || SIGN_IN[id] || null;

// A feature is on unless switched off (closed: off until switched on); each is read by the server through its environment variable.
export const FEATURES = {
  boxes: { label: 'Облачный ПК', hint: 'Запуск облачных компьютеров в ИИ-мире', env: 'BOXES_OFF', off: '1' },
  codes: { label: 'Бонус-коды', hint: 'Поле «Бонус-код» в настройках', env: 'CODES_OFF', off: '1' },
  referrals: { label: 'Приглашения', hint: 'Свои ссылки и награды за друзей', env: 'REFERRALS_OFF', off: '1' },
  money: { label: 'Деньги за задания', hint: 'Авторы пополняют фонд и платят людям настоящими деньгами. Пока выключено, это видят только админы', env: 'MONEY_OPEN', off: '0', closed: true },
  demoAds: { label: 'Примеры рекламы', hint: 'Рекламные карточки демо-проектов в ленте, пока нет настоящей', env: 'DEMO_ADS', off: '0' }
};

// What a code, an invitation or the admin's own hand gives: dollars on the balance, sparks or days of Plus.
export const REWARDS = {
  cloud: { label: 'Баланс, $', max: 1000, step: 0.01 },
  sparks: { label: 'Искры', max: 100000, step: 1 },
  plus: { label: 'Дни Плюса', max: 365, step: 1 }
};

export function cleanReward(value) {
  const kind = Object.hasOwn(REWARDS, value?.kind) ? value.kind : '';
  const rule = REWARDS[kind];
  let amount = Number(value?.amount) || 0;
  if (!rule || amount <= 0) return null;
  amount = rule.step === 1 ? Math.round(amount) : Math.round(amount * 100) / 100;
  return amount > 0 ? { kind, amount: Math.min(rule.max, amount) } : null;
}

export function rewardText(reward) {
  if (!reward) return 'ничего';
  if (reward.kind === 'plus') return `${reward.amount} ${plural(reward.amount, ['день', 'дня', 'дней'])} Плюса`;
  if (reward.kind === 'sparks') return `${reward.amount} ${plural(reward.amount, ['искра', 'искры', 'искр'])}`;
  return `$${reward.amount} на баланс`;
}

const plural = (count, forms) => forms[count % 10 === 1 && count % 100 !== 11 ? 0 : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20) ? 1 : 2];
export const cleanCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
// Sparks can be gifted on, so a friend's gift is days of Plus: made-up accounts cannot pass it on to one main account.
const DEFAULT_REFERRAL = { inviter: { kind: 'plus', amount: 7 }, friend: { kind: 'plus', amount: 3 } };

export function createAdmin({ D, save, env = process.env, grant }) {
  D.admin ||= {};
  const state = D.admin;
  state.keys ||= {};
  state.off ||= [];
  state.flags ||= {};
  state.features ||= {};
  state.admins ||= [];
  state.log ||= [];
  state.referral ||= { ...DEFAULT_REFERRAL };
  D.codes ||= {};

  // What the server's environment said before anything from the page was laid over it.
  const managed = [...Object.values(PROVIDERS).flatMap(item => [...item.keys.map(([name]) => name), item.sandbox].filter(Boolean)), ...Object.values(SIGN_IN).flatMap(item => item.keys.map(([name]) => name)), 'PAY_METHODS_OFF', 'PAYMENTS_TEST', ...Object.values(FEATURES).map(item => item.env)];
  const base = Object.fromEntries(managed.map(name => [name, env[name]]));
  const setEnv = (name, value) => { if (value === undefined || value === '') delete env[name]; else env[name] = String(value); };

  function vaultKey() {
    const raw = env.CLOUD_VAULT_KEY || (D.secrets.vault ||= randomBytes(32).toString('hex'));
    return createHash('sha256').update(`prostim-vault:${raw}`).digest();
  }
  const vaultId = key => createHash('sha256').update(key).digest('hex').slice(0, 12);
  function seal(text) {
    const key = vaultKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return { kid: vaultId(key), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64'), tail: text.slice(-4) };
  }
  function unseal(box) {
    const key = vaultKey();
    if (!box?.data || box.kid !== vaultId(key)) return '';
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]).toString('utf8');
    } catch { return ''; }
  }

  // The page's settings over the environment: keys, switched-off methods, sandboxes, test mode, features.
  function apply() {
    for (const provider of Object.values(PROVIDERS)) {
      for (const [name] of provider.keys) setEnv(name, unseal(state.keys[name]) || base[name]);
      if (provider.sandbox) setEnv(provider.sandbox, state.flags[provider.sandbox] === undefined ? base[provider.sandbox] : state.flags[provider.sandbox] ? '1' : '');
    }
    for (const provider of Object.values(SIGN_IN)) for (const [name] of provider.keys) setEnv(name, unseal(state.keys[name]) || base[name]);
    setEnv('PAY_METHODS_OFF', state.off.length ? state.off.join(',') : base.PAY_METHODS_OFF);
    setEnv('PAYMENTS_TEST', state.testPayments === undefined ? base.PAYMENTS_TEST : state.testPayments ? '' : '0');
    for (const [id, feature] of Object.entries(FEATURES)) {
      const on = state.features[id];
      setEnv(feature.env, on === undefined ? base[feature.env] : on ? (feature.off === '0' ? '1' : '') : feature.off);
    }
  }

  const featureOn = id => (FEATURES[id].closed ? env[FEATURES[id].env] === '1' : env[FEATURES[id].env] !== FEATURES[id].off);
  const envAdmins = () => String(env.ADMIN_HANDLES || '').split(',').map(item => item.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
  const isAdmin = user => Boolean(user && !user.demo && (envAdmins().includes(String(user.handle).toLowerCase()) || state.admins.includes(user.id)));

  function note(by, text) {
    state.log = [{ at: Date.now(), by: by?.handle || '', text }, ...state.log].slice(0, 100);
  }

  /* Payments */

  function setKeys(method, values, by) {
    const provider = keyGroup(method);
    if (!provider) return false;
    let changed = 0;
    for (const [name, label] of provider.keys) {
      const value = String(values?.[name] || '').replace(/[\s\u0000-\u001f\u007f]/g, '');
      if (!value) continue;
      if (value.length > 400) throw Object.assign(new Error(`${label}: слишком длинный ключ`), { status: 400 });
      state.keys[name] = seal(value);
      changed += 1;
    }
    if (changed) { note(by, `${provider.label}: новые ключи`); apply(); save(); }
    return changed;
  }

  function clearKeys(method, by) {
    const provider = keyGroup(method);
    if (!provider) return;
    for (const [name] of provider.keys) delete state.keys[name];
    note(by, `${provider.label}: ключи с этой страницы убраны`);
    apply();
    save();
  }

  function setMethodOn(method, on, by) {
    if (!PROVIDERS[method]) return;
    state.off = on ? state.off.filter(item => item !== method) : [...new Set([...state.off, method])];
    note(by, `${PROVIDERS[method].label}: ${on ? 'включён' : 'выключен'}`);
    apply();
    save();
  }

  function setSandbox(method, on, by) {
    const flag = PROVIDERS[method]?.sandbox;
    if (!flag) return;
    state.flags[flag] = Boolean(on);
    note(by, `${PROVIDERS[method].label}: ${on ? 'песочница' : 'настоящие деньги'}`);
    apply();
    save();
  }

  function setTestPayments(on, by) {
    state.testPayments = Boolean(on);
    note(by, `Тестовые платежи без ключей: ${on ? 'да' : 'нет'}`);
    apply();
    save();
  }

  function keyView(name) {
    const sealed = state.keys[name];
    if (sealed && unseal(sealed)) return { name, set: true, tail: sealed.tail || '', from: 'page' };
    if (base[name]) return { name, set: true, tail: String(base[name]).slice(-4), from: 'aws' };
    return { name, set: false, tail: '', from: '' };
  }

  /* Features */

  function setFeature(id, on, by) {
    if (!FEATURES[id]) return;
    state.features[id] = Boolean(on);
    note(by, `${FEATURES[id].label}: ${on ? 'включено' : 'выключено'}`);
    apply();
    save();
  }

  /* Admins */

  function addAdmin(user, by) {
    if (!user || user.demo) return false;
    if (!state.admins.includes(user.id)) state.admins.push(user.id);
    note(by, `Новый админ @${user.handle}`);
    save();
    return true;
  }

  function removeAdmin(userId, by) {
    state.admins = state.admins.filter(id => id !== userId);
    note(by, `Убран админ @${D.users[userId]?.handle || userId}`);
    save();
  }

  /* Bonus codes */

  function createCode(input, by) {
    const reward = cleanReward(input);
    if (!reward) throw Object.assign(new Error('Укажи, что даёт код, и сколько'), { status: 400 });
    const code = cleanCode(input.code) || newCode();
    if (code.length < 4) throw Object.assign(new Error('Код — от 4 символов: латиница, цифры, - и _'), { status: 400 });
    if (D.codes[code]) throw Object.assign(new Error('Такой код уже есть'), { status: 409 });
    const days = Math.max(0, Math.min(3650, Math.round(Number(input.days) || 0)));
    D.codes[code] = {
      code, reward, maxUses: Math.max(0, Math.min(1e6, Math.round(Number(input.maxUses) || 0))), uses: 0, usedBy: [],
      expiresAt: days ? Date.now() + days * 864e5 : 0, active: true, note: String(input.note || '').trim().slice(0, 120), createdAt: Date.now(), createdBy: by?.id || ''
    };
    note(by, `Бонус-код ${code}: ${rewardText(reward)}`);
    save();
    return D.codes[code];
  }

  function setCodeActive(code, active, by) {
    const item = D.codes[cleanCode(code)];
    if (!item) return null;
    item.active = Boolean(active);
    note(by, `Бонус-код ${item.code}: ${active ? 'включён' : 'выключен'}`);
    save();
    return item;
  }

  function deleteCode(code, by) {
    const key = cleanCode(code);
    if (!D.codes[key]) return;
    delete D.codes[key];
    note(by, `Бонус-код ${key} удалён`);
    save();
  }

  // A person enters a code: each code once per person, while it is on, not expired and not used up.
  function redeem(user, input) {
    if (!featureOn('codes')) throw Object.assign(new Error('Бонус-коды сейчас выключены'), { status: 403 });
    const item = D.codes[cleanCode(input)];
    if (!item || !item.active) throw Object.assign(new Error('Такого кода нет'), { status: 404 });
    if (item.expiresAt && item.expiresAt < Date.now()) throw Object.assign(new Error('Срок этого кода закончился'), { status: 410 });
    if (item.usedBy.includes(user.id)) throw Object.assign(new Error('Ты уже вводил этот код'), { status: 409 });
    if (item.maxUses && item.uses >= item.maxUses) throw Object.assign(new Error('Этот код уже использовали все, кому он был нужен'), { status: 410 });
    item.uses += 1;
    item.usedBy.push(user.id);
    grant(user, item.reward, `Бонус-код ${item.code}`);
    save();
    return item.reward;
  }

  // The admin credits a person by hand (a test account, a thank-you, a refund in kind); the log keeps who and what.
  function grantTo(user, input, by) {
    const reward = cleanReward(input);
    if (!reward) throw Object.assign(new Error('Укажи, что начислить, и сколько'), { status: 400 });
    grant(user, reward, 'Начисление от dotop');
    const why = String(input?.note || '').trim().slice(0, 120);
    note(by, `Начислено @${user.handle}: ${rewardText(reward)}${why ? ` — ${why}` : ''}`);
    save();
    return reward;
  }

  const codeView = item => ({ code: item.code, reward: item.reward, rewardText: rewardText(item.reward), maxUses: item.maxUses, uses: item.uses, expiresAt: item.expiresAt, active: item.active, note: item.note, createdAt: item.createdAt });

  /* Referrals */

  const referral = () => ({ on: featureOn('referrals'), inviter: state.referral.inviter || null, friend: state.referral.friend || null });

  function setReferral(input, by) {
    state.referral = { inviter: cleanReward(input?.inviter), friend: cleanReward(input?.friend) };
    note(by, `Приглашения: другу ${rewardText(state.referral.friend)}, пригласившему ${rewardText(state.referral.inviter)}`);
    save();
  }

  return {
    apply, isAdmin, featureOn, record: note, setKeys, clearKeys, setMethodOn, setSandbox, setTestPayments, keyView, setFeature, seal, unseal,
    addAdmin, removeAdmin, envAdmins, createCode, setCodeActive, deleteCode, redeem, codeView, referral, setReferral, grantTo,
    get log() { return state.log; }, get admins() { return state.admins; }, get testPayments() { return state.testPayments; }, get off() { return state.off; }
  };
}
