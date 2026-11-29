import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudCost, createCloud } from '../server/cloud.mjs';
import { countryOf } from '../server/geo.mjs';

function cloudWith(env) {
  const D = { users: { free: { id: 'free' }, paid: { id: 'paid', plus: { until: Date.now() + 864e5 } } }, devices: {} };
  return createCloud({ D, save() {}, env, clientIp: () => '', hasPlus: user => Boolean(user?.plus?.until > Date.now()) });
}

test('the cloud is part of Plus unless the server gives free users a budget', () => {
  const cloud = cloudWith({ CLOUD_ANTHROPIC_API_KEY: 'sk-x' });
  const free = { id: 'free' };
  const paid = { id: 'paid', plus: { until: Date.now() + 864e5 } };
  assert.match(cloud.refusal(free, ''), /Плюс/);
  assert.equal(cloud.refusal(paid, ''), '');
  assert.equal(cloud.view(free, '').needsPay, true);
  assert.equal(cloud.view(paid, '').needsPay, false);
  assert.equal(cloud.view(paid, '').limitUsd, 5);

  const generous = cloudWith({ CLOUD_ANTHROPIC_API_KEY: 'sk-x', CLOUD_FREE_USD: '0.5' });
  assert.equal(generous.refusal(free, ''), '', 'a free budget opens it to everyone');
  assert.equal(generous.view(free, '').needsPay, false);

  assert.match(cloudWith({}).refusal(paid, ''), /не включено.*свой ключ/, 'no key on the server: the cloud is off, an own key is the way');
});

test('the cloud refuses addresses of blocked regions and prices answers by model', () => {
  const cloud = cloudWith({ CLOUD_ANTHROPIC_API_KEY: 'sk-x' });
  assert.equal(countryOf('77.88.55.88'), 'RU');
  assert.equal(countryOf('8.8.8.8'), '');
  assert.equal(cloud.blockedCountry('77.88.55.88'), 'RU');
  assert.match(cloud.refusal({ id: 'paid', plus: { until: Date.now() + 864e5 } }, '77.88.55.88'), /регион/);
  assert.equal(cloud.blockedCountry('8.8.8.8'), '');
  assert.equal(Math.round(cloudCost('claude-opus-5-5', { input_tokens: 1e6, output_tokens: 1e6 })), 24);
  assert.equal(Math.round(cloudCost('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 1e6 })), 12);
});

test('own keys are sealed with the vault key: another vault key reads them as missing, not as a wrong key', async () => {
  const D = { users: { free: { id: 'free' } }, devices: { d1: { id: 'd1', ownerId: 'free' } } };
  const env = { CLOUD_VAULT_KEY: 'first-secret', CLOUD_ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', CLOUD_FREE_USD: '0' };
  const cloud = createCloud({ D, save() {}, env, clientIp: () => '', hasPlus: () => false });
  // The provider cannot be reached here: the key is kept, and the first task will tell whether it works.
  const view = await cloud.saveKey(D.users.free, 'claude', 'sk-ant-api03-unit-test-key-000000-9876', '');
  assert.equal(view.own.claude.hint, '9876');
  assert.equal(cloud.refusal(D.users.free, ''), '', 'an own key opens the cloud without Plus');
  assert.equal(cloud.access(D.devices.d1).base, '/llm/anthropic');
  assert.doesNotMatch(JSON.stringify(D.cloudKeys), /unit-test-key/);

  env.CLOUD_VAULT_KEY = 'second-secret';
  assert.equal(cloud.view(D.users.free, '').own.claude.readable, false, 'asked to add it again');
  assert.match(cloud.refusal(D.users.free, ''), /не включено|Плюс/);
  assert.equal(cloud.access(D.devices.d1), null);
  await assert.rejects(cloud.saveKey(D.users.free, 'gpt', 'not-a-key', ''), /sk-/);
});

test('another service’s address must be a public https host: the server never calls its own network for someone', async () => {
  const D = { users: { u: { id: 'u' } }, devices: {} };
  const cloud = createCloud({ D, save() {}, env: { CLOUD_VAULT_KEY: 'v' }, clientIp: () => '', hasPlus: () => false });
  const user = D.users.u;
  const key = 'relay-key-000000000000000009';
  for (const base of ['http://example.com/v1', 'https://user:pass@example.com/v1', 'https://example.com/v1?x=1', 'not a url']) {
    await assert.rejects(cloud.saveKey(user, 'gpt', key, '', { base }), /https/, base);
  }
  for (const base of ['https://localhost/v1', 'https://api.internal/v1', 'https://10.0.0.5/v1', 'https://127.0.0.1:8443/v1', 'https://169.254.169.254', 'https://[::1]/v1', 'https://192.168.1.10/v1']) {
    await assert.rejects(cloud.saveKey(user, 'gpt', key, '', { base }), /недоступен/, base);
  }
  await assert.rejects(cloud.saveKey(user, 'gpt', 'has spaces in it 0000000', '', { base: 'https://10.0.0.5/v1' }), /без пробелов/);
  await assert.rejects(cloud.saveKey(user, 'gpt', key, '', { base: 'https://10.0.0.5/v1', model: 'two words' }), /модели/);
  assert.equal(D.cloudKeys.u, undefined, 'nothing kept');
});

test('a prepaid balance opens the cloud without Plus, and our prices are the list price with the margin', () => {
  const cloud = cloudWith({ CLOUD_ANTHROPIC_API_KEY: 'sk-x', CLOUD_OPENAI_API_KEY: 'sk-y', CLOUD_MARKUP: '1.5', CLOUD_RUB_PER_USD: '90' });
  const free = { id: 'free', cloudBalance: 120 };
  assert.equal(cloud.refusal(free, ''), '', 'money on the balance is enough');
  const view = cloud.view(free, '');
  assert.equal(view.needsPay, false);
  assert.equal(view.balanceRub, 120);
  assert.deepEqual(view.prices[0], { name: 'Claude Opus 5.5', input: 540, output: 2700 }, '4 and 20 dollars × 1.5 × 90');
  assert.equal(view.prices.at(-1).name, 'GPT (Codex)');
  assert.equal(view.includedRub, 675, 'Plus includes 5 dollars of list price, at our prices');
  assert.match(cloud.refusal({ id: 'free', cloudBalance: -0.3 }, ''), /пополни баланс/, 'a balance run below zero by the last call');
});

test('every Plus has the cloud: paid Plus the monthly amount, a trial or a week for sparks a small one', () => {
  const D = { users: {}, devices: {} };
  const trial = { id: 'trial', plus: { until: Date.now() + 864e5, trial: true } };
  const paid = { id: 'paid', plus: { until: Date.now() + 864e5, paidUntil: Date.now() + 864e5 } };
  const cloud = createCloud({ D, save() {}, env: { CLOUD_ANTHROPIC_API_KEY: 'sk-x' }, clientIp: () => '', hasPlus: user => Boolean(user?.plus?.until > Date.now()), paidPlus: user => Boolean(user?.plus?.paidUntil > Date.now()) });
  assert.equal(cloud.refusal(trial, ''), '', 'a trial day opens the cloud');
  assert.deepEqual([cloud.view(trial, '').plus, cloud.view(trial, '').plusPaid, cloud.view(trial, '').limitUsd], [true, false, 0.5]);
  assert.deepEqual([cloud.view(paid, '').plusPaid, cloud.view(paid, '').limitUsd], [true, 5]);
  assert.equal(cloud.view(trial, '').trialRub, 60);
});

