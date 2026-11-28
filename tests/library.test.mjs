import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizePrompt, mergePrompts, mergeCollections, parseImport, buildPromptExport, buildBackup,
  csvRows, makeResponse, filterPrompts,
} from '../frontend/src/library.js';

const fixture = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const legacy = JSON.parse(fixture('legacy-prompts-v1.json')).prompts;
const ls = JSON.parse(fixture('legacy-localstorage.json'));

test('legacy prompts normalize without losing ids or fields', () => {
  const out = legacy.map(normalizePrompt);
  assert.deepEqual(out.map(p => p.id), legacy.map(p => p.id));
  assert.equal(out[0].isFavorite, true);
  assert.equal(out[1].status, 'draft');
  assert.equal(out[1].risk_label, 'internal');
  assert.deepEqual(out[2].responses, []);
  assert.equal(out[2].updated_at, out[2].created_at);
  // existing values preserved, unknown fields pass through
  const kept = normalizePrompt({ id: 'x', title: 'T', content: 'C', status: 'archived', risk_label: 'sensitive', custom: 1 });
  assert.equal(kept.status, 'archived'); assert.equal(kept.risk_label, 'sensitive'); assert.equal(kept.custom, 1);
});

test('merge: new added, duplicates skipped, existing untouched', () => {
  const existing = legacy.map(normalizePrompt);
  const { prompts, counts } = mergePrompts(existing, [
    { title: 'Brand new', content: 'New text' },
    { title: 'email rewriter', content: 'Rewrite   this email to be friendlier.' }, // fingerprint dup, no id
  ]);
  assert.deepEqual(counts, { added: 1, duplicates: 1, conflicts: 0, responsesMerged: 0, skipped: 0 });
  assert.equal(prompts.length, 4);
  assert.equal(prompts[0].title, 'Brand new');
  assert.deepEqual(prompts.slice(1), existing);
});

test('merge: id collision with different content keeps existing and counts a conflict', () => {
  const existing = legacy.map(normalizePrompt);
  const { prompts, counts, idMap } = mergePrompts(existing, ls['promptkeeper-prompts']);
  assert.equal(counts.conflicts, 1);
  assert.equal(counts.added, 1);
  assert.equal(prompts.find(p => p.id === 1725184800000).content, 'Rewrite this email to be friendlier.');
  assert.equal(idMap.get('1725000000000'), 1725000000000);
});

test('merge: duplicates carrying saved responses merge responses once', () => {
  const r1 = { id: 'r1', ai_name: 'ChatGPT', content: 'A1', created_at: '2026-01-01T00:00:00Z' };
  const r2 = { id: 'r2', ai_name: 'Claude', content: 'A2', created_at: '2026-01-02T00:00:00Z' };
  const existing = [normalizePrompt({ id: 'p1', title: 'T', content: 'C', responses: [r1] })];
  const incoming = [{ id: 'other-id', title: 'T', content: 'C', responses: [r1, r2] }];
  const first = mergePrompts(existing, incoming);
  assert.equal(first.counts.duplicates, 1);
  assert.equal(first.counts.responsesMerged, 1);
  assert.deepEqual(first.prompts[0].responses.map(r => r.id), ['r1', 'r2']);
  assert.equal(first.idMap.get('other-id'), 'p1');
  assert.equal(existing[0].responses.length, 1, 'input not mutated');
  const again = mergePrompts(first.prompts, incoming);
  assert.equal(again.counts.responsesMerged, 0, 'idempotent');
});

test('merge: in-file duplicates collapse, junk rows skipped', () => {
  const { counts } = mergePrompts([], [{ title: 'A', content: 'x' }, { title: 'a', content: 'X' }, null, 5, []]);
  assert.equal(counts.added, 1); assert.equal(counts.duplicates, 1); assert.equal(counts.skipped, 3);
});

test('collections: references remapped, nothing removed', () => {
  const existingCols = [{ id: 1, name: 'Work Prompts', icon: '💼', promptIds: [1725184800000] }];
  const existing = [normalizePrompt({ id: 'p1', title: 'T', content: 'C' }), ...legacy.map(normalizePrompt)];
  const { prompts, idMap } = mergePrompts(existing, [{ id: 'dup', title: 'T', content: 'C' }, { id: 'n1', title: 'N', content: 'n' }]);
  const { collections, added } = mergeCollections(existingCols,
    [{ id: 1, name: 'Work Prompts', promptIds: ['dup', 'missing'] }, { id: 9, name: 'New', promptIds: ['n1'] }], idMap, prompts);
  assert.equal(added, 1);
  assert.deepEqual(collections[0].promptIds, [1725184800000, 'p1']);
  assert.deepEqual(collections[1].promptIds, ['n1']);
});

test('parseImport: legacy array, {prompts}, backup, CSV', () => {
  const csv = (t) => t.trim().split('\n').slice(1).map(l => { const [title, content, tags] = l.split('|'); return { title, content, tags }; });
  assert.equal(parseImport('a.json', JSON.stringify(legacy)).prompts.length, 3);
  assert.equal(parseImport('a.json', fixture('legacy-prompts-v1.json')).includesResponses, false);
  const backup = buildBackup([{ id: 1, title: 'T', content: 'C', responses: [{ id: 'r', content: 'x' }] }], [{ id: 1, name: 'W', promptIds: [1] }]);
  const parsed = parseImport('b.json', JSON.stringify(backup));
  assert.equal(parsed.includesResponses, true); assert.equal(parsed.collections.length, 1);
  const rows = parseImport('c.csv', 'h\nT|C|a, b\n||\n', csv);
  assert.deepEqual(rows.prompts, [{ title: 'T', content: 'C', tags: ['a', 'b'] }]);
  assert.throws(() => parseImport('x.json', '{"nope":1}'));
});

test('exports: prompt-only JSON strips responses, CSV keeps legacy columns, backup round-trips', () => {
  const p = normalizePrompt({ id: 'p', title: 'T', content: 'C', tags: ['a'], status: 'approved',
    responses: [makeResponse({ kind: 'manual', source: 'ChatGPT', content: 'ans', snapshot: { title: 'T', content: 'C' } })] });
  const plain = buildPromptExport([p]);
  assert.equal('responses' in plain.prompts[0], false);
  assert.equal(plain.prompts[0].status, 'approved');
  assert.deepEqual(csvRows([p]), [{ title: 'T', content: 'C', tags: 'a' }]);
  const restored = parseImport('r.json', JSON.stringify(buildBackup([p], [])));
  const { prompts } = mergePrompts([], restored.prompts);
  assert.deepEqual(prompts[0], p);
});

test('response snapshot is independent of later prompt edits', () => {
  const snap = { title: 'T', content: 'original' };
  const r = makeResponse({ kind: 'run', source: 'OpenAI', model: 'm', content: 'ans', snapshot: snap });
  snap.content = 'edited';
  assert.equal(r.prompt_snapshot.content, 'original');
  assert.ok(r.id && r.created_at);
});

test('filters: status, sensitivity, favorites, search', () => {
  const ps = [normalizePrompt({ id: 1, title: 'Alpha', content: 'x', status: 'approved', risk_label: 'sensitive', isFavorite: true }),
              normalizePrompt({ id: 2, title: 'Beta', content: 'y', tags: ['alpha'] })];
  assert.deepEqual(filterPrompts(ps, { status: 'approved' }).map(p => p.id), [1]);
  assert.deepEqual(filterPrompts(ps, { risk: 'internal' }).map(p => p.id), [2]);
  assert.deepEqual(filterPrompts(ps, { query: 'alpha' }).map(p => p.id), [1, 2]);
  assert.deepEqual(filterPrompts(ps, { favoritesOnly: true }).map(p => p.id), [1]);
});
