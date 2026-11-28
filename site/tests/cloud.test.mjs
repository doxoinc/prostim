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
  assert.equal(cloud.view(free, '').needsPlus, true);
  assert.equal(cloud.view(paid, '').needsPlus, false);
  assert.equal(cloud.view(paid, '').limitUsd, 5);

  const generous = cloudWith({ CLOUD_ANTHROPIC_API_KEY: 'sk-x', CLOUD_FREE_USD: '0.5' });
  assert.equal(generous.refusal(free, ''), '', 'a free budget opens it to everyone');
  assert.equal(generous.view(free, '').needsPlus, false);

  assert.match(cloudWith({}).refusal(paid, ''), /не включён/, 'no key, no cloud');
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
