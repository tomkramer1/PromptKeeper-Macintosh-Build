// electron/ai.js
// BYOK AI Coach + prompt runner. Runs only in the main process. API keys are encrypted
// with Electron safeStorage (macOS Keychain / Windows DPAPI) into userData, never the
// prompt storage folder, and are never returned to the renderer or logged.
const path = require('path');
const { atomicWriteJson, readJson } = require('./storeIO');

const PROVIDERS = {
  openai:    { label: 'OpenAI',    defaultModel: 'gpt-4o-mini',      models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'] },
  anthropic: { label: 'Anthropic', defaultModel: 'claude-sonnet-5-5', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'] },
};
const COACH_ACTIONS = new Set(['score', 'improve', 'metadata', 'variants']);
const RUBRIC = ['clarity', 'context', 'output_format', 'constraints', 'reuse_readiness'];
const MODEL_RE = /^[A-Za-z0-9._:\-/]{1,100}$/;
const TIMEOUT_MS = 60_000;
const LIMITS = { title: 300, content: 50_000, runContent: 100_000, tags: 30, tag: 60, key: 500 };

class AIError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// ---------- prompts sent to the provider (adapted from Teams ai_coach.py) ----------
const SYSTEM_PROMPT =
  'You are PromptKeeper AI Coach for a personal prompt library. Help the user improve reusable AI prompts while preserving their intent. ' +
  'Prompt skills: clarity, context, constraints, examples, output format, metadata, variants, and reuse readiness. ' +
  'Prefer prompts that state the task directly, provide necessary context, define constraints, name the desired response format, and include examples when format or judgment matters. ' +
  'Use consistent structure and clear delimiters to separate role, context, task, constraints, and output format. ' +
  'Prompt improvement is iterative: suggest small testable changes and preserve the user\'s intent. ' +
  'Keep the human in control: recommend changes and return structured drafts. Return only valid JSON. Do not include markdown fences.';

function coachTask(action, prompt) {
  const shapes = {
    score: {
      task: 'Score this prompt using a practical prompt rubric. Give concrete, actionable improvements.',
      rubric: RUBRIC,
      return_shape: {
        overall_score: 'number from 1 to 10',
        scores: Object.fromEntries(RUBRIC.map(k => [k, 'number from 1 to 10'])),
        strengths: ['string'],
        improvements: ['string'],
      },
    },
    improve: {
      task: 'Improve this prompt for clarity, reusability, and reliable outputs.',
      return_shape: { improved_title: 'string', improved_prompt: 'string', recommended_tags: ['string'], changes: ['string'] },
    },
    metadata: {
      task: 'Suggest a concise title and tags for this saved prompt.',
      return_shape: { title: 'string', tags: ['string'], description: 'string' },
    },
    variants: {
      task: 'Generate 3 useful variants of this prompt for different use cases.',
      return_shape: { variants: [{ title: 'string', prompt: 'string', tags: ['string'], use_case: 'string' }] },
    },
  };
  return JSON.stringify({ ...shapes[action], prompt });
}

// ---------- input validation (renderer is untrusted) ----------
function str(v, max, name, { required = false } = {}) {
  if (v == null) v = '';
  if (typeof v !== 'string') throw new AIError('invalid_input', `${name} must be text.`);
  if (v.length > max) throw new AIError('invalid_input', `${name} is too long (max ${max} characters).`);
  if (required && !v.trim()) throw new AIError('invalid_input', `${name} is required.`);
  return v;
}

function validateCoachInput(input) {
  if (!input || typeof input !== 'object') throw new AIError('invalid_input', 'Missing prompt.');
  const tags = Array.isArray(input.tags) ? input.tags : [];
  if (tags.length > LIMITS.tags) throw new AIError('invalid_input', 'Too many tags.');
  return {
    title: str(input.title, LIMITS.title, 'Title').trim(),
    content: str(input.content, LIMITS.content, 'Prompt text', { required: true }).trim(),
    tags: tags.map(t => str(t, LIMITS.tag, 'Tag').trim()).filter(Boolean),
  };
}

// ---------- model output validation ----------
function extractJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1];
  try {
    const v = JSON.parse(t);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* fall through */ }
  // Last resort: the outermost {...} block.
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ }
  }
  throw new AIError('malformed', 'The AI provider returned a response PromptKeeper could not read. Try again.');
}

const strings = (v, max = 20) => (Array.isArray(v) ? v : [])
  .filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 2000)).slice(0, max);
const score = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n * 10) / 10)) : null;
};
const text = (v, max = LIMITS.content) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function validateCoachOutput(action, raw) {
  const bad = () => { throw new AIError('malformed', 'The AI provider returned an incomplete review. Try again.'); };
  if (action === 'score') {
    const overall = score(raw.overall_score);
    if (overall === null) bad();
    const scores = {};
    for (const k of RUBRIC) scores[k] = score(raw.scores?.[k]);
    return { overall_score: overall, scores, strengths: strings(raw.strengths), improvements: strings(raw.improvements) };
  }
  if (action === 'improve') {
    const improved = text(raw.improved_prompt);
    if (!improved) bad();
    return { improved_title: text(raw.improved_title, LIMITS.title), improved_prompt: improved,
             recommended_tags: strings(raw.recommended_tags, LIMITS.tags).map(t => t.slice(0, LIMITS.tag)), changes: strings(raw.changes) };
  }
  if (action === 'metadata') {
    const out = { title: text(raw.title, LIMITS.title), tags: strings(raw.tags, LIMITS.tags).map(t => t.slice(0, LIMITS.tag)), description: text(raw.description, 2000) };
    if (!out.title && out.tags.length === 0) bad();
    return out;
  }
  if (action === 'variants') {
    const variants = (Array.isArray(raw.variants) ? raw.variants : [])
      .map(v => ({ title: text(v?.title, LIMITS.title), prompt: text(v?.prompt), tags: strings(v?.tags, LIMITS.tags), use_case: text(v?.use_case, 2000) }))
      .filter(v => v.prompt).slice(0, 5);
    if (variants.length === 0) bad();
    return { variants };
  }
  bad();
}

// ---------- provider HTTP ----------
function redact(message, key) {
  let m = String(message || '').slice(0, 300);
  if (key) m = m.split(key).join('[redacted]');
  return m.replace(/(sk-[A-Za-z0-9_-]{6})[A-Za-z0-9_-]+/g, '$1…');
}

async function postJson(fetchImpl, url, headers, body, key) {
  let res;
  try {
    res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new AIError('timeout', 'The AI provider did not answer in time. Try again.');
    }
    throw new AIError('network', 'Could not reach the AI provider. Check your internet connection.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok) {
    const detail = redact(data?.error?.message || data?.message || res.statusText, key);
    if (res.status === 401 || res.status === 403) throw new AIError('invalid_key', 'The API key was rejected. Check the key in Settings → AI Provider.');
    if (res.status === 429) throw new AIError('rate_limited', 'The AI provider is rate limiting this key. Wait a moment and try again.');
    if (res.status === 404 || (res.status === 400 && /model/i.test(detail))) throw new AIError('bad_model', `The provider did not accept this model. ${detail}`);
    throw new AIError('provider_error', `AI provider error (${res.status}). ${detail}`);
  }
  if (!data || typeof data !== 'object') throw new AIError('malformed', 'The AI provider returned an unreadable response.');
  return data;
}

async function callProvider(fetchImpl, provider, model, key, system, user, maxTokens) {
  if (provider === 'anthropic') {
    const body = { model, max_tokens: maxTokens, messages: [{ role: 'user', content: user }] };
    if (system) body.system = system;
    const data = await postJson(fetchImpl, 'https://api.anthropic.com/v1/messages',
      { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body, key);
    const out = (Array.isArray(data.content) ? data.content : []).filter(c => c?.type === 'text').map(c => c.text).join('');
    if (!out) throw new AIError('malformed', 'The AI provider returned an empty answer.');
    return out;
  }
  const input = system ? [{ role: 'system', content: system }, { role: 'user', content: user }] : [{ role: 'user', content: user }];
  const data = await postJson(fetchImpl, 'https://api.openai.com/v1/responses',
    { 'content-type': 'application/json', authorization: `Bearer ${key}` }, { model, input, max_output_tokens: maxTokens }, key);
  const parts = [];
  if (typeof data.output_text === 'string') parts.push(data.output_text);
  else for (const item of Array.isArray(data.output) ? data.output : []) {
    for (const c of Array.isArray(item?.content) ? item.content : []) {
      if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') parts.push(c.text);
    }
  }
  const out = parts.join('\n');
  if (!out) throw new AIError('malformed', 'The AI provider returned an empty answer.');
  return out;
}

// ---------- service ----------
function createAIService({ safeStorage, userDataDir, fetchImpl = globalThis.fetch }) {
  const settingsFile = path.join(userDataDir, 'ai-settings.json');
  const credsFile = path.join(userDataDir, 'ai-credentials.json');

  const encryptionAvailable = () => { try { return !!safeStorage.isEncryptionAvailable(); } catch { return false; } };

  async function loadSettings() {
    let data = null;
    try { ({ data } = await readJson(settingsFile)); } catch { /* damaged -> defaults */ }
    const s = data && typeof data === 'object' ? data : {};
    const provider = PROVIDERS[s.provider] ? s.provider : 'openai';
    const models = {};
    for (const p of Object.keys(PROVIDERS)) models[p] = MODEL_RE.test(s.models?.[p] || '') ? s.models[p] : PROVIDERS[p].defaultModel;
    return { enabled: s.enabled === true, provider, models, consentAt: typeof s.consentAt === 'string' ? s.consentAt : null };
  }

  async function loadCreds() {
    try {
      const { data } = await readJson(credsFile);
      return data && typeof data === 'object' ? data : {};
    } catch { return {}; }
  }

  async function getKey(provider) {
    const blob = (await loadCreds())[provider];
    if (!blob) return null;
    if (!encryptionAvailable()) throw new AIError('no_secure_storage', 'Secure key storage is unavailable, so AI features are off.');
    try { return safeStorage.decryptString(Buffer.from(blob, 'base64')); }
    catch { throw new AIError('key_unreadable', 'The saved API key could not be decrypted. Remove it and add it again.'); }
  }

  async function status() {
    const s = await loadSettings();
    const creds = await loadCreds();
    const secure = encryptionAvailable();
    const keySet = Object.fromEntries(Object.keys(PROVIDERS).map(p => [p, !!creds[p]]));
    const ready = s.enabled && secure && keySet[s.provider];
    let message = 'AI is off. Turn it on in Settings → AI Provider.';
    if (!secure) message = 'Secure key storage (Keychain / Windows credential protection) is unavailable, so AI features are off.';
    else if (s.enabled && !keySet[s.provider]) message = `Add an ${PROVIDERS[s.provider].label} API key in Settings to use AI.`;
    else if (ready) message = `Using ${PROVIDERS[s.provider].label} · ${s.models[s.provider]}`;
    return {
      encryptionAvailable: secure, enabled: s.enabled, ready: !!ready, provider: s.provider,
      providerLabel: PROVIDERS[s.provider].label, model: s.models[s.provider], models: s.models,
      keySet, consentAt: s.consentAt, message,
      providers: Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, { label: p.label, models: p.models }])),
    };
  }

  async function saveSettings(input) {
    if (!input || typeof input !== 'object') throw new AIError('invalid_input', 'Missing settings.');
    const s = await loadSettings();
    if (input.provider !== undefined) {
      if (!PROVIDERS[input.provider]) throw new AIError('invalid_input', 'Unknown provider.');
      s.provider = input.provider;
    }
    if (input.model !== undefined) {
      if (typeof input.model !== 'string' || !MODEL_RE.test(input.model.trim())) throw new AIError('invalid_input', 'Model name is not valid.');
      s.models[s.provider] = input.model.trim();
    }
    if (input.enabled !== undefined) {
      if (input.enabled === true) {
        if (input.consent !== true && !s.consentAt) throw new AIError('consent_required', 'Review what is sent before turning AI on.');
        if (!encryptionAvailable()) throw new AIError('no_secure_storage', 'Secure key storage is unavailable, so AI cannot be turned on.');
        if (input.consent === true) s.consentAt = new Date().toISOString();
        s.enabled = true;
      } else {
        s.enabled = false;
      }
    }
    await atomicWriteJson(settingsFile, s, { keepBackup: false });
    return status();
  }

  async function setKey(provider, key) {
    if (!PROVIDERS[provider]) throw new AIError('invalid_input', 'Unknown provider.');
    if (typeof key !== 'string') throw new AIError('invalid_input', 'API key must be text.');
    key = key.trim();
    if (key.length < 10 || key.length > LIMITS.key || /\s/.test(key)) throw new AIError('invalid_input', 'That does not look like an API key.');
    if (!encryptionAvailable()) throw new AIError('no_secure_storage', 'Secure key storage is unavailable, so the key was not saved.');
    const creds = await loadCreds();
    creds[provider] = safeStorage.encryptString(key).toString('base64');
    await atomicWriteJson(credsFile, creds, { keepBackup: false });
    return status();
  }

  async function clearKey(provider) {
    if (!PROVIDERS[provider]) throw new AIError('invalid_input', 'Unknown provider.');
    const creds = await loadCreds();
    delete creds[provider];
    await atomicWriteJson(credsFile, creds, { keepBackup: false });
    return status();
  }

  async function requireReady() {
    const st = await status();
    if (!st.encryptionAvailable) throw new AIError('no_secure_storage', st.message);
    if (!st.enabled) throw new AIError('disabled', st.message);
    const key = await getKey(st.provider);
    if (!key) throw new AIError('no_key', st.message);
    return { provider: st.provider, model: st.model, key };
  }

  async function coach(action, input) {
    if (!COACH_ACTIONS.has(action)) throw new AIError('invalid_input', 'Unknown AI Coach action.');
    const prompt = validateCoachInput(input);
    const { provider, model, key } = await requireReady();
    const raw = extractJson(await callProvider(fetchImpl, provider, model, key, SYSTEM_PROMPT, coachTask(action, prompt), 1500));
    return { action, provider, model, data: validateCoachOutput(action, raw) };
  }

  // Run the exact text the user confirmed. Nothing else (no system prompt, no library data) is sent.
  async function run(input) {
    const content = str(input?.content, LIMITS.runContent, 'Prompt text', { required: true });
    const { provider, model, key } = await requireReady();
    const started = Date.now();
    const answer = await callProvider(fetchImpl, provider, model, key, null, content, 4096);
    return { text: answer, sent: content, provider, providerLabel: PROVIDERS[provider].label, model, duration_ms: Date.now() - started };
  }

  return { status, saveSettings, setKey, clearKey, coach, run };
}

// Wrap service calls for IPC: never throw across the bridge, never leak stack/keys.
function toIpcResult(promise) {
  return promise.then(
    data => ({ ok: true, data }),
    err => ({ ok: false, code: err instanceof AIError ? err.code : 'internal',
              message: err instanceof AIError ? err.message : 'Something went wrong with the AI request.' })
  );
}

module.exports = { createAIService, toIpcResult, AIError, PROVIDERS, extractJson, validateCoachOutput, redact };
