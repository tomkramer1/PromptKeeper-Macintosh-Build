'use strict';

// Build the direct-download DMG for PromptKeeper Pro. Adapted from Speechi's scripts/package-devid.cjs.
//
//   node scripts/package-devid.cjs [--universal|--arm64|--x64] --unsigned   local test build: no
//        credentials, no Apple contact. The builder's afterPack ad-hoc signs the app (before the DMG
//        is made) only so it launches on Apple Silicon.
//   node scripts/package-devid.cjs [--universal|--arm64|--x64]              Developer ID sign,
//        notarize + staple (app and DMG), then codesign / stapler / Gatekeeper checks.
//   add --dry-run to print the exact steps without running anything.
//
// Env: PK_DEVID_OUTPUT (must not exist), PK_DEVID_IDENTITY, PK_NOTARY_PROFILE (default tk-notary).

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');

function options(argv = process.argv.slice(2), env = process.env) {
  const arch = argv.includes('--arm64') ? 'arm64' : argv.includes('--x64') ? 'x64' : 'universal';
  const unsigned = argv.includes('--unsigned');
  const mode = unsigned ? 'unsigned' : 'signed';
  return {
    arch, unsigned, mode, dryRun: argv.includes('--dry-run'),
    profile: env.PK_NOTARY_PROFILE || 'tk-notary',
    output: path.resolve(root, env.PK_DEVID_OUTPUT || `dist/devid-${mode}-${arch}`),
    identity: env.PK_DEVID_IDENTITY || null,
  };
}

// Every command the run will execute, decided up front so --dry-run and tests see the real plan.
function plan(o) {
  const app = path.join(o.output, o.arch === 'x64' ? 'mac' : `mac-${o.arch}`, `${pkg.build.productName}.app`);
  const dmg = path.join(o.output, `PromptKeeper-Pro-${pkg.version}-${o.arch}.dmg`);
  const identity = o.identity || '<Developer ID Application identity>';
  const env = { PK_DEVID_ARCH: o.arch, PK_DEVID_MODE: o.mode, PK_DEVID_OUTPUT: path.relative(root, o.output),
    PK_NOTARY_PROFILE: o.profile, ...(o.unsigned ? { CSC_IDENTITY_AUTO_DISCOVERY: 'false' } : { PK_DEVID_IDENTITY: identity }) };
  const steps = [{ label: o.unsigned ? 'build (unsigned; afterPack ad-hoc signs the app before the DMG)' : 'build + sign app + notarize/staple app (afterSign)',
    cmd: process.execPath, args: [path.join(root, 'node_modules/electron-builder/cli.js'),
      '--config', 'packaging/devid-builder.cjs', '--mac', 'dmg', `--${o.arch}`, '--publish', 'never'], env }];
  if (o.unsigned) {
    steps.push({ label: 'verify ad-hoc signature', cmd: '/usr/bin/codesign', args: ['--verify', '--deep', '--strict', app], check: true });
  } else {
    // electron-builder leaves the DMG unsigned; Gatekeeper assesses the image the user downloads.
    steps.push({ label: 'sign DMG', cmd: '/usr/bin/codesign', args: ['--force', '--timestamp', '--sign', identity, dmg] });
    steps.push({ label: 'notarize DMG', cmd: '/usr/bin/xcrun', args: ['notarytool', 'submit', dmg, '--keychain-profile', o.profile, '--wait'] });
    steps.push({ label: 'staple DMG', cmd: '/usr/bin/xcrun', args: ['stapler', 'staple', dmg] });
    steps.push({ label: 'codesign --verify', cmd: '/usr/bin/codesign', args: ['--verify', '--deep', '--strict', '--verbose=4', app], check: true });
    steps.push({ label: 'entitlements actually applied', cmd: '/usr/bin/codesign', args: ['-d', '--entitlements', ':-', app], report: true });
    steps.push({ label: 'stapler validate (app)', cmd: '/usr/bin/xcrun', args: ['stapler', 'validate', app], check: true });
    steps.push({ label: 'stapler validate (dmg)', cmd: '/usr/bin/xcrun', args: ['stapler', 'validate', dmg], check: true });
    steps.push({ label: 'Gatekeeper (app)', cmd: '/usr/sbin/spctl', args: ['-a', '-vvv', '-t', 'exec', app], check: true });
    steps.push({ label: 'Gatekeeper (dmg)', cmd: '/usr/sbin/spctl', args: ['-a', '-vvv', '-t', 'open', '--context', 'context:primary-signature', dmg], check: true });
  }
  return { app, dmg, steps };
}

function run(step) {
  const r = spawnSync(step.cmd, step.args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...(step.env || {}) },
    stdio: step.check || step.report ? 'pipe' : 'inherit' });
  if (step.check || step.report) console.log(`\n--- ${step.label} ---\n${`${r.stdout || ''}${r.stderr || ''}`.trim()}`);
  if (r.error || r.status !== 0) throw Error(`${step.label} failed${r.error ? `: ${r.error.message}` : ''}`);
}

function signingIdentity() {
  const r = spawnSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
  const names = [...(r.stdout || '').matchAll(/^\s*\d+\)\s+[0-9A-F]{40}\s+"(Developer ID Application:[^"]+)"/gm)].map(m => m[1]);
  if (names.length !== 1) throw Error(`Expected one Developer ID Application identity, found ${names.length}. Set PK_DEVID_IDENTITY.`);
  return names[0];
}

// Every Mach-O file must carry the slice(s) this build promises (no native modules in Pro).
function verifyArchitecture(app, arch) {
  const wanted = arch === 'universal' ? ['x86_64', 'arm64'] : [arch === 'x64' ? 'x86_64' : 'arm64'];
  const stack = [app], wrong = [];
  let count = 0;
  while (stack.length) {
    const p = stack.pop(), st = fs.lstatSync(p);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) { for (const n of fs.readdirSync(p)) stack.push(path.join(p, n)); continue; }
    if (!(spawnSync('/usr/bin/file', ['-b', p], { encoding: 'utf8' }).stdout || '').includes('Mach-O')) continue;
    count++;
    const archs = (spawnSync('/usr/bin/lipo', ['-archs', p], { encoding: 'utf8' }).stdout || '').trim().split(/\s+/);
    if (!wanted.every(a => archs.includes(a))) wrong.push(`${path.relative(app, p)} (${archs.join(', ')})`);
  }
  if (wrong.length) throw Error(`Binaries missing a slice:\n  ${wrong.join('\n  ')}`);
  console.log(`All ${count} Mach-O files carry ${wanted.join(' + ')}.`);
}

function main() {
  const o = options();
  if (!o.dryRun) {
    if (process.platform !== 'darwin') throw Error('The macOS DMG must be built on macOS.');
    if (fs.existsSync(o.output)) throw Error(`Output already exists; remove it or set PK_DEVID_OUTPUT: ${o.output}`);
    if (!fs.existsSync(path.join(root, 'frontend/dist/index.html'))) throw Error('Run npm run build:web first.');
    if (!o.unsigned && !o.identity) o.identity = signingIdentity();
  }
  const { app, dmg, steps } = plan(o);
  if (o.dryRun) {
    console.log(`Plan (${o.mode}, ${o.arch}) — nothing will run:`);
    steps.forEach((s, i) => console.log(`${i + 1}. ${s.label}\n   ${[s.cmd, ...s.args].join(' ')}${s.env ? `\n   env ${Object.entries(s.env).map(([k, v]) => `${k}=${v}`).join(' ')}` : ''}`));
    return;
  }
  run(steps[0]);
  if (!fs.existsSync(app) || !fs.existsSync(dmg)) throw Error(`Build did not produce ${app} and ${dmg}.`);
  verifyArchitecture(app, o.arch);
  for (const s of steps.slice(1)) run(s);
  console.log(`\nBuilt ${dmg} (${(fs.statSync(dmg).size / 1e6).toFixed(1)} MB), ${o.unsigned ? 'UNSIGNED: local testing only, not for distribution' : 'signed, notarized and stapled'}.`);
  if (!o.unsigned) console.log('Opening it locally proves little: test a quarantined copy or an HTTPS download before release.');
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { options, plan };
