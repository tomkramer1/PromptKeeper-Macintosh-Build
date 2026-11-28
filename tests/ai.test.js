const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAIService, toIpcResult, extractJson, redact } = require('../electron/ai');
const { mockFetch, fakeSafeStorage } = require('./fixtures/mockProvider');

const KEY = 'sk-test-SYNTHETIC-1234567890';
function svc(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-ai-'));
  return { dir, ai: createAIService({ safeStorage: opts.safeStorage || fakeSafeStorage, userDataDir: dir, fetchImpl: opts.fetchImpl || mockFetch }) };
}
async function ready(ai, provider = 'openai') {
  await ai.setKey(provider, KEY);
  await ai.saveSettings({ provider, enabled: true, consent: true });
}

test('disabled by default; calls refused without network', async () => {
  const { ai } = svc(); const before = mockFetch.calls.length;
  const st = await ai.status();
  assert.equal(st.enabled, false); assert.equal(st.ready, false);
  const r = await toIpcResult(ai.coach('score', { content: 'x' }));
  assert.equal(r.ok, false); assert.equal(r.code, 'disabled');
  assert.equal(mockFetch.calls.length, before);
});

test('enabling requires consent and secure storage', async () => {
  const { ai } = svc();
  assert.equal((await toIpcResult(ai.saveSettings({ enabled: true }))).code, 'consent_required');
  const { ai: noKc } = svc({ safeStorage: { ...fakeSafeStorage, isEncryptionAvailable: () => false } });
  assert.equal((await toIpcResult(noKc.setKey('openai', KEY))).code, 'no_secure_storage');
  assert.equal((await toIpcResult(noKc.saveSettings({ enabled: true, consent: true }))).code, 'no_secure_storage');
  assert.match((await noKc.status()).message, /unavailable/);
});

test('key stored encrypted in userData, never returned in status', async () => {
  const { ai, dir } = svc(); await ready(ai);
  const raw = fs.readFileSync(path.join(dir, 'ai-credentials.json'), 'utf8');
  assert.ok(!raw.includes(KEY));
  const st = await ai.status();
  assert.equal(st.keySet.openai, true); assert.equal(st.ready, true);
  assert.ok(!JSON.stringify(st).includes(KEY));
  await ai.clearKey('openai');
  assert.equal((await ai.status()).ready, false);
});

test('input validation at the IPC boundary', async () => {
  const { ai } = svc(); await ready(ai);
  for (const [action, input] of [['nope', { content: 'x' }], ['score', { content: '  ' }], ['score', { content: 5 }],
       ['score', { content: 'x'.repeat(50001) }], ['score', null]]) {
    assert.equal((await toIpcResult(ai.coach(action, input))).code, 'invalid_input');
  }
  assert.equal((await toIpcResult(ai.setKey('evil', KEY))).code, 'invalid_input');
  assert.equal((await toIpcResult(ai.setKey('openai', 'has space in it'))).code, 'invalid_input');
  assert.equal((await toIpcResult(ai.saveSettings({ model: 'bad model;rm' }))).code, 'invalid_input');
});

test('coach actions return validated shapes for both providers; only title/content/tags sent', async () => {
  for (const provider of ['openai', 'anthropic']) {
    const { ai } = svc(); await ready(ai, provider);
    const score = await ai.coach('score', { title: 'T', content: 'Summarize this', tags: ['a'], secret: 'NOPE' });
    assert.equal(score.data.overall_score, 6.5);
    assert.deepEqual(Object.keys(score.data.scores), ['clarity', 'context', 'output_format', 'constraints', 'reuse_readiness']);
    assert.ok(score.data.improvements.length > 0);
    const call = mockFetch.calls.at(-1);
    assert.ok(!JSON.stringify(call.body).includes('NOPE'));
    assert.equal(call.url.includes('anthropic'), provider === 'anthropic');
    assert.match((await ai.coach('improve', { content: 'x' })).data.improved_prompt, /MOCK IMPROVED/);
    assert.deepEqual((await ai.coach('metadata', { content: 'x' })).data.tags, ['mock-tag', 'writing']);
    assert.equal((await ai.coach('variants', { content: 'x' })).data.variants.length, 2);
  }
});

test('run sends exactly the confirmed text with no system prompt', async () => {
  const { ai } = svc(); await ready(ai, 'anthropic');
  const r = await ai.run({ content: '  Exact text\nwith spacing  ' });
  assert.equal(r.sent, '  Exact text\nwith spacing  ');
  const body = mockFetch.calls.at(-1).body;
  assert.equal(body.system, undefined);
  assert.equal(body.messages[0].content, '  Exact text\nwith spacing  ');
  assert.equal(r.provider, 'anthropic'); assert.ok(r.model);
});

test('provider errors map to clear codes without leaking the key', async () => {
  const { ai } = svc(); await ready(ai);
  for (const [trigger, code] of [['MOCK_401', 'invalid_key'], ['MOCK_429', 'rate_limited'], ['MOCK_MALFORMED', 'malformed']]) {
    const r = await toIpcResult(ai.coach('score', { content: trigger }));
    assert.equal(r.code, code); assert.ok(!r.message.includes(KEY));
  }
  const timeout = svc({ fetchImpl: async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } });
  await ready(timeout.ai);
  assert.equal((await toIpcResult(timeout.ai.run({ content: 'x' }))).code, 'timeout');
  const leaky = svc({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: { message: `bad key ${KEY}` } }) }) });
  await ready(leaky.ai);
  const r = await toIpcResult(leaky.ai.run({ content: 'x' }));
  assert.equal(r.code, 'provider_error'); assert.ok(!r.message.includes(KEY));
  const internal = await toIpcResult(Promise.reject(new Error(`stack with ${KEY}`)));
  assert.ok(!internal.message.includes(KEY));
});

test('extractJson handles fences and surrounding prose; redact masks keys', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Here you go: {"a":2} thanks'), { a: 2 });
  assert.throws(() => extractJson('[1,2]'));
  assert.ok(!redact('x sk-abcdefghijklmnop y').includes('ijklmnop'));
});
