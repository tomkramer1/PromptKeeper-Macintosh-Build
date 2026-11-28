const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { atomicWriteJson, readJson } = require('../electron/storeIO');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pk-store-'));

test('atomic write keeps last good copy as .bak and leaves no temp files', async () => {
  const dir = tmp(); const f = path.join(dir, 'prompts.json');
  await atomicWriteJson(f, { v: 1 });
  await atomicWriteJson(f, { v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f + '.bak')), { v: 1 });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['prompts.json', 'prompts.json.bak']);
});

test('failed write throws and leaves the good file untouched', { skip: process.platform === 'win32' && 'POSIX permissions; Windows uses the locked-file runner check' }, async () => {
  const dir = tmp(); const f = path.join(dir, 'prompts.json');
  await atomicWriteJson(f, { good: true });
  const circular = {}; circular.self = circular;
  await assert.rejects(atomicWriteJson(f, circular));
  fs.chmodSync(dir, 0o500); // read-only dir: temp file cannot be created
  try { await assert.rejects(atomicWriteJson(f, { bad: true })); } finally { fs.chmodSync(dir, 0o700); }
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { good: true });
  assert.ok(!fs.readdirSync(dir).some(n => n.includes('.tmp-')));
});

test('concurrent writes are serialized; last one wins with valid JSON', async () => {
  const dir = tmp(); const f = path.join(dir, 'p.json');
  await Promise.all(Array.from({ length: 20 }, (_, i) => atomicWriteJson(f, { i })));
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { i: 19 });
});

test('readJson: missing vs damaged (reports backup)', async () => {
  const dir = tmp(); const f = path.join(dir, 'prompts.json');
  assert.deepEqual(await readJson(f), { exists: false, data: null });
  await atomicWriteJson(f, { v: 1 }); await atomicWriteJson(f, { v: 2 });
  fs.writeFileSync(f, '{ truncated');
  await assert.rejects(readJson(f), (e) => e.code === 'PK_CORRUPT' && e.backupAvailable === true);
});

test('a damaged current file is not copied over a good .bak', async () => {
  const dir = tmp(); const f = path.join(dir, 'prompts.json');
  await atomicWriteJson(f, { v: 1 }); await atomicWriteJson(f, { v: 2 }); // bak = v1
  fs.writeFileSync(f, 'garbage');
  await atomicWriteJson(f, { v: 3 });
  assert.deepEqual(JSON.parse(fs.readFileSync(f + '.bak')), { v: 1 });
});

test('transient EPERM on rename (OneDrive/AV lock) is retried; persistent lock fails safely', async () => {
  const fsp = require('fs').promises;
  const realRename = fsp.rename;
  const dir = tmp(); const f = path.join(dir, 'prompts.json');
  await atomicWriteJson(f, { v: 1 });
  let calls = 0;
  fsp.rename = async (...a) => { if (++calls <= 2) { const e = new Error('locked'); e.code = 'EPERM'; throw e; } return realRename(...a); };
  try { await atomicWriteJson(f, { v: 2 }); } finally { fsp.rename = realRename; }
  assert.equal(calls, 3);
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { v: 2 });
  fsp.rename = async () => { const e = new Error('locked'); e.code = 'EBUSY'; throw e; };
  try { await assert.rejects(atomicWriteJson(f, { v: 3 }), { code: 'EBUSY' }); } finally { fsp.rename = realRename; }
  assert.deepEqual(JSON.parse(fs.readFileSync(f)), { v: 2 });
  assert.ok(!fs.readdirSync(dir).some(n => n.includes('.tmp-')));
});
