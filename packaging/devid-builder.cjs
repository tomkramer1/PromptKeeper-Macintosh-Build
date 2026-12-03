'use strict';

// Developer ID (direct-download) DMG for PromptKeeper Pro, adapted from Speechi's
// packaging/devid-builder.cjs. Non-sandboxed, hardened runtime, Pro's own app id and
// build/entitlements.mac*.plist. Everything else (files, resources, icons, versions)
// comes from package.json "build" so the DMG and the Mac App Store build stay in step.
//
// PK_DEVID_MODE=unsigned  no identity, no hardened runtime, no notarization: needs no
//                         credentials and never contacts Apple. The final app gets an ad-hoc
//                         signature (codesign --sign -) before the DMG is made, so it launches on
//                         Apple Silicon for local testing. Not distributable.
// PK_DEVID_MODE=signed    Developer ID signing; afterSign notarizes and staples the app
//                         with `xcrun notarytool --keychain-profile ${PK_NOTARY_PROFILE}`.
// Run through scripts/package-devid.cjs, not directly.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const base = require('../package.json').build;

const arch = process.env.PK_DEVID_ARCH || 'universal';
if (!['x64', 'arm64', 'universal'].includes(arch)) throw Error('PK_DEVID_ARCH must be x64, arm64 or universal.');
const mode = process.env.PK_DEVID_MODE || 'unsigned';
if (!['signed', 'unsigned'].includes(mode)) throw Error('PK_DEVID_MODE must be signed or unsigned.');
const signed = mode === 'signed';
const profile = process.env.PK_NOTARY_PROFILE || 'tk-notary';

const mac = {
  ...base.mac,
  target: [{ target: 'dmg', arch: [arch] }],
  hardenedRuntime: signed,
  notarize: false, // notarization happens in afterSign below, with the keychain profile
  entitlements: 'build/entitlements.mac.plist',
  entitlementsInherit: 'build/entitlements.mac.inherit.plist',
  // electron-builder wants the name without the certificate-type prefix; codesign (DMG step) takes the full name.
  identity: signed ? (process.env.PK_DEVID_IDENTITY || '').replace(/^Developer ID Application:\s*/, '') || undefined : null,
};
if (mac.identity === undefined) delete mac.identity; // signed + no override: electron-builder picks the Developer ID identity

module.exports = {
  appId: base.appId,
  productName: base.productName,
  copyright: base.copyright,
  asar: base.asar,
  files: base.files,
  extraResources: base.extraResources,
  directories: { buildResources: 'build', output: process.env.PK_DEVID_OUTPUT || `dist/devid-${mode}-${arch}` },
  artifactName: 'PromptKeeper-Pro-${version}-${arch}.${ext}',
  mac,
  dmg: { title: 'PromptKeeper Pro ${version}' },
  // Runs before signing and before the DMG is created. Universal builds pack each arch first;
  // only the merged mac-universal app (or the single-arch app) is ad-hoc signed.
  afterPack: context => {
    if (signed) return;
    if (arch === 'universal' && !path.basename(context.appOutDir).endsWith('mac-universal')) return;
    const app = path.join(context.appOutDir, `${base.productName}.app`);
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  },
  afterSign: context => {
    if (!signed || process.env.PK_DEVID_SKIP_NOTARIZE === '1') return;
    // A universal build signs both arch slices before merging; only the merged app ships.
    if (arch === 'universal' && !path.basename(context.appOutDir).endsWith('mac-universal')) return;
    const app = path.join(context.appOutDir, `${base.productName}.app`);
    const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pk-notarize-')), 'PromptKeeperPro.zip');
    try {
      execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip], { stdio: 'inherit' });
      execFileSync('/usr/bin/xcrun', ['notarytool', 'submit', zip, '--keychain-profile', profile, '--wait'], { stdio: 'inherit' });
      execFileSync('/usr/bin/xcrun', ['stapler', 'staple', app], { stdio: 'inherit' });
    } finally {
      fs.rmSync(path.dirname(zip), { recursive: true, force: true });
    }
  },
};
