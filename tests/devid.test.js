// Checks the DMG packaging plans and configs without building, signing or contacting Apple.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');
const { options, plan } = require('../scripts/package-devid.cjs');

const APPLE = /notarytool|stapler|spctl|find-identity|--timestamp/;

function builderConfig(env) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    delete require.cache[require.resolve('../packaging/devid-builder.cjs')];
    return require('../packaging/devid-builder.cjs');
  } finally { process.env = saved; }
}

test('unsigned plan: no credentials, no Apple contact, no identity', () => {
  const o = options(['--universal', '--unsigned'], {});
  const { steps, app, dmg } = plan(o);
  const text = steps.map(s => [s.cmd, ...s.args, JSON.stringify(s.env || {})].join(' ')).join('\n');
  assert.doesNotMatch(text, APPLE);
  assert.doesNotMatch(text, /Developer ID/);
  assert.equal(steps[0].env.PK_DEVID_MODE, 'unsigned');
  assert.equal(steps[0].env.CSC_IDENTITY_AUTO_DISCOVERY, 'false');
  assert.match(app, /devid-unsigned-universal[\\/]mac-universal[\\/]PromptKeeper Pro\.app$/);
  assert.match(dmg, /PromptKeeper-Pro-.+-universal\.dmg$/);
});

test('signed plan: Developer ID sign, notarize + staple DMG, then Gatekeeper checks', () => {
  const o = options(['--universal'], { PK_DEVID_IDENTITY: 'Developer ID Application: Test (TEAMID)' });
  const labels = plan(o).steps.map(s => s.label);
  assert.deepEqual(labels.slice(1, 4), ['sign DMG', 'notarize DMG', 'staple DMG']);
  for (const l of ['codesign --verify', 'stapler validate (app)', 'stapler validate (dmg)', 'Gatekeeper (app)', 'Gatekeeper (dmg)']) assert.ok(labels.includes(l), l);
  const notarize = plan(o).steps.find(s => s.label === 'notarize DMG');
  assert.deepEqual(notarize.args.slice(-3), ['--keychain-profile', 'tk-notary', '--wait']);
});

test('builder config: unsigned skips identity, hardened runtime and notarization hook', () => {
  const c = builderConfig({ PK_DEVID_MODE: 'unsigned', PK_DEVID_ARCH: 'universal' });
  const pkg = require('../package.json');
  assert.equal(c.mac.identity, null);
  assert.equal(c.mac.hardenedRuntime, false);
  assert.equal(c.mac.notarize, false);
  assert.equal(c.appId, pkg.build.appId);
  assert.equal(c.mac.entitlements, 'build/entitlements.mac.plist');
  assert.deepEqual(c.mac.target, [{ target: 'dmg', arch: ['universal'] }]);
  assert.equal(c.afterSign({ appOutDir: '/nowhere/mac-universal' }), undefined); // returns before any exec
  assert.equal(c.afterPack({ appOutDir: '/nowhere/mac-universal-x64-temp' }), undefined); // per-arch temp skipped
});

test('builder config: signed uses hardened runtime and Pro entitlements; config validates', async () => {
  const c = builderConfig({ PK_DEVID_MODE: 'signed', PK_DEVID_ARCH: 'universal' });
  assert.equal('identity' in c.mac, false); // electron-builder picks the Developer ID identity
  assert.equal(c.mac.hardenedRuntime, true);
  assert.equal(c.afterPack({ appOutDir: '/nowhere/mac-universal' }), undefined); // no ad-hoc on signed builds
  const { validateConfiguration } = require('app-builder-lib/out/util/config/config');
  const { DebugLogger } = require('builder-util');
  for (const mode of ['signed', 'unsigned']) {
    const cfg = builderConfig({ PK_DEVID_MODE: mode });
    await validateConfiguration({ ...cfg, afterPack: undefined, afterSign: undefined }, new DebugLogger(false));
  }
  await validateConfiguration(require('../package.json').build, new DebugLogger(false));
});

test('--dry-run prints the plan and runs nothing', () => {
  const out = execFileSync(process.execPath, [path.join(__dirname, '../scripts/package-devid.cjs'), '--unsigned', '--dry-run'], { encoding: 'utf8' });
  assert.match(out, /nothing will run/);
  assert.doesNotMatch(out, APPLE);
});

test('packages leave out the unused Python backend and its prompt exports', () => {
  const b = require('../package.json').build;
  const c = builderConfig({ PK_DEVID_MODE: 'unsigned' });
  for (const cfg of [b, c]) {
    assert.ok(!cfg.files.some(f => f.includes('backend')), 'files');
    assert.ok(!cfg.extraResources.some(r => String(r.from || r).includes('backend')), 'extraResources');
  }
});

test('signed builder identity drops the "Developer ID Application:" prefix electron-builder rejects', () => {
  const c = builderConfig({ PK_DEVID_MODE: 'signed', PK_DEVID_IDENTITY: 'Developer ID Application: Test Person (TEAMID1234)' });
  assert.equal(c.mac.identity, 'Test Person (TEAMID1234)');
});
