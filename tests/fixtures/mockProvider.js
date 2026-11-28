// tests/fixtures/mockProvider.js — synthetic provider + keychain for tests and the dev smoke run.
// Never used in packaged builds (main.js gates on !app.isPackaged and PK_AI_MOCK / PK_AI_FAKE_KEYCHAIN).
const calls = [];

const COACH = {
  score: { overall_score: 6.5, scores: { clarity: 7, context: 5, output_format: 4, constraints: 6, reuse_readiness: 8 },
           strengths: ['Clear task verb'], improvements: ['Name the output format (e.g. bullet list)', 'Add the audience'] },
  improve: { improved_title: 'Mock Improved Title', improved_prompt: 'MOCK IMPROVED: Summarize the text below in 5 bullets for a busy executive.',
             recommended_tags: ['summary', 'exec'], changes: ['Added output format', 'Added audience'] },
  metadata: { title: 'Mock Suggested Title', tags: ['mock-tag', 'writing'], description: 'A synthetic suggestion.' },
  variants: { variants: [
    { title: 'Variant A', prompt: 'MOCK VARIANT A prompt', tags: ['a'], use_case: 'Short form' },
    { title: 'Variant B', prompt: 'MOCK VARIANT B prompt', tags: ['b'], use_case: 'Long form' } ] },
};

function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, statusText: String(status), json: async () => body };
}

function wrap(url, text) {
  return url.includes('anthropic')
    ? { content: [{ type: 'text', text }] }
    : { output: [{ content: [{ type: 'output_text', text }] }] };
}

async function mockFetch(url, init) {
  const body = JSON.parse(init.body);
  const user = url.includes('anthropic') ? body.messages[0].content : body.input[body.input.length - 1].content;
  calls.push({ url, headers: init.headers, body });
  if (user.includes('MOCK_401')) return reply(401, { error: { message: 'invalid x-api-key' } });
  if (user.includes('MOCK_429')) return reply(429, { error: { message: 'rate limited' } });
  if (user.includes('MOCK_SLOW')) await new Promise(r => setTimeout(r, 1500));
  let task = null;
  try { task = JSON.parse(user).task; } catch { /* plain run */ }
  if (task) {
    if (user.includes('MOCK_MALFORMED')) return reply(200, wrap(url, 'not json at all'));
    const action = /^Score/.test(task) ? 'score' : /^Improve/.test(task) ? 'improve' : /^Suggest/.test(task) ? 'metadata' : 'variants';
    return reply(200, wrap(url, JSON.stringify(COACH[action])));
  }
  return reply(200, wrap(url, `MOCK ANSWER (${body.model}) to: ${user.slice(0, 80)}`));
}
mockFetch.calls = calls;

const fakeSafeStorage = {
  isEncryptionAvailable: () => process.env.PK_FAKE_NO_KEYCHAIN !== '1',
  encryptString: (s) => Buffer.from('enc:' + Buffer.from(s).toString('base64')),
  decryptString: (b) => Buffer.from(b.toString().slice(4), 'base64').toString(),
};

module.exports = { mockFetch, fakeSafeStorage, COACH };
