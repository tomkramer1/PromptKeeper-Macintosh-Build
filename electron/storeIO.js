// electron/storeIO.js
// Pure Node helpers for crash-safe JSON files. No Electron imports so it can be unit tested.
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');

// Serialize writes per file so two saves never interleave.
const queues = new Map();

function enqueue(filePath, task) {
  const prev = queues.get(filePath) || Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  queues.set(filePath, next);
  return next;
}

// Windows: OneDrive, antivirus or search indexing can hold the target open for a moment,
// which makes rename fail with EPERM/EACCES/EBUSY. Retry briefly before reporting failure.
// ponytail: fixed backoff (~1.5s total); make configurable only if real OneDrive runs need longer.
const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
async function renameWithRetry(from, to, attempts = 6) {
  for (let i = 1; ; i++) {
    try { return await fs.rename(from, to); }
    catch (err) {
      if (!RETRY_CODES.has(err.code) || i >= attempts) throw err;
      await new Promise(r => setTimeout(r, 50 * i));
    }
  }
}

// Write JSON atomically: temp file -> fsync -> keep last good copy as .bak -> rename.
// Throws on any failure; the original file is untouched unless the rename succeeded.
function atomicWriteJson(filePath, data, { keepBackup = true } = {}) {
  return enqueue(filePath, async () => {
    const json = JSON.stringify(data, null, 2);
    JSON.parse(json); // sanity: never write something we cannot read back
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    let fh;
    try {
      fh = await fs.open(tmp, 'w');
      await fh.writeFile(json, 'utf8');
      await fh.sync();
      await fh.close();
      fh = null;
      if (keepBackup && fsSync.existsSync(filePath)) {
        // Only back up a file that still parses, so .bak is always a good copy.
        try {
          JSON.parse(await fs.readFile(filePath, 'utf8'));
          await fs.copyFile(filePath, `${filePath}.bak`);
        } catch { /* current file unreadable: keep the older .bak */ }
      }
      await renameWithRetry(tmp, filePath);
    } catch (err) {
      if (fh) await fh.close().catch(() => {});
      await fs.unlink(tmp).catch(() => {});
      throw err;
    }
    return { path: filePath };
  });
}

// Read JSON. Missing file -> { exists:false }. Unparseable -> throws with .backupAvailable.
async function readJson(filePath) {
  let raw;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { exists: false, data: null };
    throw err;
  }
  try {
    return { exists: true, data: JSON.parse(raw) };
  } catch {
    const err = new Error(`${path.basename(filePath)} is damaged and could not be read.`);
    err.code = 'PK_CORRUPT';
    err.backupAvailable = await isReadableJson(`${filePath}.bak`);
    throw err;
  }
}

async function isReadableJson(filePath) {
  try {
    JSON.parse(await fs.readFile(filePath, 'utf8'));
    return true;
  } catch {
    return false;
  }
}

module.exports = { atomicWriteJson, readJson, isReadableJson };
