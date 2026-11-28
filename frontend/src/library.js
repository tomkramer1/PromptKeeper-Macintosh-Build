// frontend/src/library.js — pure prompt-library logic (no React, no DOM). Unit tested in tests/.

// Stored values match PromptKeeper Teams so JSON moves between the apps; labels fit a personal library.
export const STATUSES = [
  { value: 'draft',        label: 'Draft' },
  { value: 'approved',     label: 'Ready' },
  { value: 'needs_review', label: 'Needs work' },
  { value: 'archived',     label: 'Archived' },
];
export const RISK_LABELS = [
  { value: 'public',          label: 'Public' },
  { value: 'internal',        label: 'Internal' },
  { value: 'sensitive',       label: 'Sensitive' },
  { value: 'student_facing',  label: 'Student-facing' },
  { value: 'client_facing',   label: 'Client-facing' },
];
export const DEFAULT_STATUS = 'draft';
export const DEFAULT_RISK = 'internal';
export const SCHEMA_VERSION = 2;

const STATUS_SET = new Set(STATUSES.map(s => s.value));
const RISK_SET = new Set(RISK_LABELS.map(r => r.value));
export const labelOf = (list, value) => list.find(x => x.value === value)?.label ?? value;

export const newId = () => globalThis.crypto.randomUUID();
const nowIso = () => new Date().toISOString();

// Fill only missing fields; unknown fields and existing values pass through untouched.
export function normalizePrompt(p) {
  const out = { ...p };
  out.title = typeof out.title === 'string' && out.title ? out.title : 'Untitled Prompt';
  out.content = typeof out.content === 'string' ? out.content : String(out.content ?? '');
  out.tags = Array.isArray(out.tags) ? out.tags.filter(t => typeof t === 'string')
    : typeof out.tags === 'string' ? out.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
  out.isFavorite = out.isFavorite ?? false;
  out.created_at = out.created_at || nowIso();
  out.updated_at = out.updated_at || out.created_at;
  out.status = STATUS_SET.has(out.status) ? out.status : (out.status ?? DEFAULT_STATUS);
  out.risk_label = RISK_SET.has(out.risk_label) ? out.risk_label : (out.risk_label ?? DEFAULT_RISK);
  out.responses = Array.isArray(out.responses) ? out.responses.filter(r => r && typeof r === 'object') : [];
  return out;
}

export const fingerprint = (p) =>
  `${String(p.title ?? '').toLowerCase().split(/\s+/).join(' ').trim()}\n${String(p.content ?? '').toLowerCase().split(/\s+/).join(' ').trim()}`;

const responseKey = (r) => `${r.created_at ?? ''}\n${r.content ?? ''}`;

function mergeResponses(target, incoming) {
  const ids = new Set(target.map(r => String(r.id)));
  const keys = new Set(target.map(responseKey));
  const out = [...target];
  let added = 0;
  for (const r of incoming) {
    if (!r || typeof r !== 'object') continue;
    if ((r.id != null && ids.has(String(r.id))) || keys.has(responseKey(r))) continue;
    const rec = { ...r, id: r.id ?? newId() };
    out.push(rec);
    ids.add(String(rec.id));
    keys.add(responseKey(rec));
    added++;
  }
  return { responses: out, added };
}

/**
 * Non-destructive merge. Existing prompts always win:
 *  - same id, same title+content      -> duplicate (responses merged)
 *  - same id, different title/content -> conflict: existing kept, incoming not added (responses merged)
 *  - different id, same title+content -> duplicate (responses merged into existing)
 *  - otherwise                        -> added (id kept, or a new id if missing)
 * idMap maps every incoming id to the id it now lives under, for collection references.
 */
export function mergePrompts(existing, incoming) {
  const result = existing.map(p => ({ ...p }));
  const byId = new Map(result.map(p => [String(p.id), p]));
  const byPrint = new Map(result.map(p => [fingerprint(p), p]));
  const added = [];
  const idMap = new Map();
  const counts = { added: 0, duplicates: 0, conflicts: 0, responsesMerged: 0, skipped: 0 };

  for (const row of Array.isArray(incoming) ? incoming : []) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) { counts.skipped++; continue; }
    const cand = normalizePrompt(row);
    const hadId = cand.id !== undefined && cand.id !== null && cand.id !== '';
    if (!hadId) cand.id = newId();
    const print = fingerprint(cand);
    const target = (hadId && byId.get(String(cand.id))) || byPrint.get(print);

    if (target) {
      if (String(target.id) === String(cand.id) && fingerprint(target) !== print) counts.conflicts++;
      else counts.duplicates++;
      const merged = mergeResponses(Array.isArray(target.responses) ? target.responses : [], cand.responses);
      if (merged.added) { target.responses = merged.responses; counts.responsesMerged += merged.added; }
      if (hadId) idMap.set(String(row.id), target.id);
      continue;
    }
    added.push(cand);
    byId.set(String(cand.id), cand);
    byPrint.set(print, cand);
    if (hadId) idMap.set(String(row.id), cand.id);
    counts.added++;
  }
  return { prompts: [...added, ...result], counts, idMap };
}

// Add incoming collections and references without removing anything that exists.
export function mergeCollections(existing, incoming, idMap, prompts) {
  const valid = new Set(prompts.map(p => String(p.id)));
  const remap = (ids) => (Array.isArray(ids) ? ids : [])
    .map(id => idMap.get(String(id)) ?? id).filter(id => valid.has(String(id)));
  const out = existing.map(c => ({ ...c, promptIds: [...(c.promptIds || [])] }));
  let added = 0;
  for (const c of Array.isArray(incoming) ? incoming : []) {
    if (!c || typeof c !== 'object' || !c.name) continue;
    const match = out.find(x => String(x.id) === String(c.id)) || out.find(x => x.name === c.name);
    const ids = remap(c.promptIds);
    if (match) {
      for (const id of ids) if (!match.promptIds.some(x => String(x) === String(id))) match.promptIds.push(id);
    } else {
      out.push({ id: c.id ?? newId(), name: String(c.name), icon: c.icon || '📁', created: c.created || nowIso(), promptIds: ids });
      added++;
    }
  }
  return { collections: out, added };
}

// Parse an import file. Accepts legacy JSON (array or {prompts}), backups ({kind, prompts, collections}), and CSV rows.
export function parseImport(fileName, text, parseCsv) {
  if (fileName.toLowerCase().endsWith('.csv')) {
    const rows = parseCsv(text).filter(r => (r.title ?? '').trim() || (r.content ?? '').trim());
    return {
      prompts: rows.map(r => ({ title: r.title || 'Untitled Prompt', content: r.content || '',
        tags: (r.tags ?? '').split(',').map(t => t.trim()).filter(Boolean) })),
      collections: null, includesResponses: false,
    };
  }
  const data = JSON.parse(text);
  const prompts = Array.isArray(data) ? data : Array.isArray(data?.prompts) ? data.prompts : null;
  if (!prompts) throw new Error('Expected a JSON array of prompts or an object with a "prompts" array.');
  return {
    prompts,
    collections: Array.isArray(data?.collections) ? data.collections : null,
    includesResponses: prompts.some(p => Array.isArray(p?.responses) && p.responses.length > 0),
  };
}

// Prompt-only export: same shape as before, plus the new organization fields. No response text.
export function buildPromptExport(prompts) {
  return {
    version: '1.0.0-pro', schemaVersion: SCHEMA_VERSION, exportDate: nowIso(), includesResponses: false,
    prompts: prompts.map(p => { const out = { ...p }; delete out.responses; return out; }),
  };
}

// Full backup: prompts with saved responses, plus collections.
export function buildBackup(prompts, collections) {
  return {
    version: '1.0.0-pro', schemaVersion: SCHEMA_VERSION, kind: 'promptkeeper-pro-backup',
    exportDate: nowIso(), includesResponses: true, prompts, collections,
  };
}

// CSV stays prompt-only with the legacy columns.
export const csvRows = (prompts) => prompts.map(({ title, content, tags }) => ({ title, content, tags: (tags ?? []).join(', ') }));

export function makeResponse({ kind, source, model = '', provider = '', notes = '', content, snapshot }) {
  return {
    id: newId(), kind, ai_name: String(source).trim(), model: String(model || '').trim(), provider,
    notes: String(notes || '').trim(), content, created_at: nowIso(),
    prompt_snapshot: { title: snapshot.title, content: snapshot.content },
  };
}

export function filterPrompts(prompts, { query = '', favoritesOnly = false, status = 'all', risk = 'all' } = {}) {
  const q = query.trim().toLowerCase();
  return prompts.filter(p => {
    if (favoritesOnly && !p.isFavorite) return false;
    if (status !== 'all' && (p.status || DEFAULT_STATUS) !== status) return false;
    if (risk !== 'all' && (p.risk_label || DEFAULT_RISK) !== risk) return false;
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)
      || (p.tags ?? []).some(t => t.toLowerCase().includes(q));
  });
}
