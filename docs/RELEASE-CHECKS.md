# PromptKeeper Pro — release checks

Release targets: **signed + notarized macOS DMG**, **Mac App Store**, **Microsoft Store (MSIX/appx)**.
No NSIS installer this release. Each packaging, signing, upload or live-AI step needs its own go-ahead.

Test switches (development runs only; a packaged app ignores them):

| Variable | Effect |
|---|---|
| `PK_TEST_USER_DATA=<dir>` | App settings, AI settings and the encrypted key file go here instead of the real profile |
| `PK_TEST_STORAGE_DIR=<dir>` | Default prompt folder (instead of Documents\PromptKeeper) |
| `PK_AI_MOCK=1` | AI requests go to a fake provider; nothing leaves the machine |
| `PK_AI_FAKE_KEYCHAIN=1` | Also fakes key encryption. **Leave unset** for the credential checks below |

## macOS direct-download DMG (Developer ID)

Adapted from Speechi: `packaging/devid-builder.cjs` (config) + `scripts/package-devid.cjs` (runner). Uses Pro's app id
`com.tkcompany.promptkeeperpro` and `build/entitlements.mac*.plist`. Output goes to a new `dist/devid-<mode>-<arch>/` folder.

| Command | What it does | Credentials / Apple |
|---|---|---|
| `node scripts/package-devid.cjs --unsigned --dry-run` | Prints the plan, runs nothing | none |
| `npm run dist:mac:unsigned` | Universal DMG, ad-hoc signed app (launches locally on Apple Silicon), **not distributable** | none, no network to Apple |
| `npm run dist:mac` | Developer ID sign app → notarize + staple app → sign, notarize + staple DMG → codesign, stapler and Gatekeeper checks | Developer ID Application identity + `tk-notary` notarytool profile; contacts Apple |

Before `npm run dist:mac`: the build must be approved; `xcrun notarytool history --keychain-profile tk-notary` should list past submissions
(confirms the profile exists). Test the result as a downloaded (quarantined) file, not just by double-clicking the local copy.

## Live AI check (one call, explicitly approved)

1. Start an isolated profile with **no** mocks: `PK_TEST_USER_DATA=$(mktemp -d) PK_TEST_STORAGE_DIR=$(mktemp -d) npm run dev`
   (note the two folders). Enter your test key in Settings → AI Provider, choose provider + model, turn AI on, quit.
2. Confirm provider and model, then run the single call:
   `PK_TEST_USER_DATA=<ud> PK_TEST_STORAGE_DIR=<store> PK_LOAD_DIST=1 PK_SMOKE_SCRIPT=tests/smoke/electron-smoke.js PK_SMOKE_PHASE=LIVE PK_SMOKE_OUT=<store> PK_SMOKE_LIVE_CONFIRM=<provider>:<model> ./node_modules/.bin/electron .`
   It refuses if the profile's provider/model differ, sends one synthetic prompt, and prints only provider, model, result and answer length.
3. Clean up: delete only the two test folders (`rm -rf <ud> <store>`). The encrypted key lives in `<ud>`, so this removes it.
   Leave Keychain entries alone: the "Safe Storage" item may be shared with other Electron apps or the real install.

## Every platform (automated)

```
npm ci
npm test                      # unit tests
npm run build:web             # production frontend
tests/smoke/run-smoke.sh      # real Electron, 3 phases, temp profile, fake provider (needs sh: macOS, or Git Bash on Windows)
tests/smoke/run-dev-check.sh  # npm run dev against the same isolation (macOS; uses lsof)
```
Each runner makes its own temp folder, deletes it when everything passes, and exits non-zero on any failure.
`PK_SMOKE_FORCE_FAIL=1 tests/smoke/run-smoke.sh` must exit 1 (proves failures are not hidden).

On Windows, `npm test` reports one skipped test (read-only-folder test is POSIX only) and the smoke run skips the
same read-only step; the locked-file check below replaces both.

## Windows runner (Windows 10/11 PC or VM, x64; repeat on ARM64 if available)

Setup, in PowerShell from the repo folder:
```powershell
$env:PK_TEST_USER_DATA   = "C:\pk-test\ud"
$env:PK_TEST_STORAGE_DIR = "$env:OneDrive\PK-Test"   # a test folder inside OneDrive
$env:PK_AI_MOCK          = "1"                        # fake provider, REAL Windows key protection
npm run dev
```

### W1. Saved API key survives a full restart (Windows DPAPI via Electron safeStorage)
1. Settings → AI Provider. The status must **not** say secure storage is unavailable.
2. Paste the fake key `sk-test-windows-000000000000`, click **Save key**, turn on **Use AI features**, accept the notice.
3. `Select-String -Path C:\pk-test\ud\ai-credentials.json -Pattern "sk-test-windows"` → **no match** (key is encrypted).
4. Confirm the key is not in the prompt folder: `Select-String -Path "$env:OneDrive\PK-Test\*" -Pattern "sk-test-windows"` → no match.
5. **Restart Windows** (Start → Restart, not sleep). Sign in as the same user, set the same three variables, `npm run dev`.
6. Settings shows "Saved and encrypted…", AI status reads "Using OpenAI · …". Open a prompt → **Score & feedback** → fake score 6.5/10 appears.
7. Optional negative check: copy `ai-credentials.json` to another Windows user's test profile → app must say the key
   could not be decrypted and keep AI off (no crash, no key shown).

Pass = steps 3, 4 and 6 hold after the restart.

### W2. Safe library writes in a OneDrive folder
Let OneDrive finish syncing `PK-Test` first (green tick).
1. **Burst of saves:** star/unstar and edit prompts ~20 times quickly while OneDrive shows "syncing". Then:
   ```powershell
   $d="$env:OneDrive\PK-Test"
   Get-Content "$d\prompts.json" -Raw | ConvertFrom-Json | Out-Null   # must not error
   Test-Path "$d\prompts.json.bak"                                      # True
   Get-ChildItem $d -Filter "*.tmp-*"                                   # nothing listed
   Get-ChildItem $d -Filter "prompts-*.json"                            # no OneDrive conflict copies (e.g. prompts-PCNAME.json)
   ```
2. **Long lock (save must fail loudly, file unchanged):**
   ```powershell
   $before = Get-FileHash "$d\prompts.json"
   $f = [System.IO.File]::Open("$d\prompts.json", 'Open', 'Read', 'None')   # exclusive lock, like a stuck sync
   ```
   Star a prompt in the app → within ~2 s a **"Not Saved to File"** message appears. Then:
   ```powershell
   (Get-FileHash "$d\prompts.json").Hash -eq $before.Hash   # True
   $f.Close()
   ```
   Star again → saves normally.
3. **Short lock (save must succeed after a brief retry):**
   ```powershell
   $f = [System.IO.File]::Open("$d\prompts.json", 'Open', 'Read', 'None'); Start-Sleep -Milliseconds 300; $f.Close()
   ```
   Click star **during** that 300 ms window → no error; file reflects the change.
4. **Files On-Demand:** right-click `PK-Test` → *Free up space*, quit and relaunch → library and saved answers load.
5. **Damaged file:** quit, open `prompts.json` in Notepad, delete the last few lines, save, relaunch → app says the
   library could not be opened, refuses to save, and Settings → **Restore last good backup** brings it back.

Pass = all five behave as described and no `*.tmp-*` or conflict copies remain.

### W3. Packaging (needs approval; needs Windows — electron-builder only builds appx on Windows, or on a Mac with a Parallels Windows VM)
1. Fill `identityName`, `publisher` (`CN=…`), `publisherDisplayName` in `package.json → build.appx` from
   Partner Center → Product management → **Product identity** (case and punctuation must match exactly).
2. Install the Windows SDK (Visual Studio Installer → Individual components → Windows 11 SDK) for `makeappx`.
3. `npm run dist:win` → `dist\PromptKeeper Pro-<version>-x64.appx` and `-arm64.appx`.
   Packages are unsigned on purpose: the Store re-signs MSIX/AppX on publish. They won't install by double-click;
   use `npx electron-builder --win dir` to launch-test the unpacked app.
4. Partner Center accepts `.msix`, `.msixbundle`, `.msixupload`, `.appx`, `.appxbundle`, `.appxupload`
   (Microsoft Learn, "Upload app packages", 2026-04-21). Submission: justify restricted capability **runFullTrust**
   (Electron desktop app; reads/writes the user's chosen prompt folder; sends prompts to the user's own AI provider only on request).
5. Under MSIX, app data moves to `%LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming\PromptKeeper Pro\`. Repeat W1 on the
   Store build (Store flight / private audience) to confirm the key survives restart under the package identity.

## Mac App Store: Keychain in the signed app (when that build is authorized)

A distribution-signed MAS app does not launch outside the store, so test through **TestFlight for Mac**
(or a `mas-dev` build signed with "Apple Development" + a development profile).

Before building: renew the provisioning profile — `build/PromptKeeperPro_MAS.provisionprofile` **expired 2026-09-25**.

1. Install from TestFlight. Settings → AI Provider: status must not say secure storage is unavailable.
2. Save the fake key `sk-test-mas-000000000000`, turn on AI. Quit (⌘Q) and reopen → "Saved and encrypted…" still shown.
3. Key file is inside the sandbox and encrypted:
   `grep -c sk-test-mas ~/Library/Containers/com.tkcompany.promptkeeperpro/Data/Library/Application\ Support/PromptKeeper\ Pro/ai-credentials.json` → `0`.
4. Console.app, filter "PromptKeeper": no `errSecMissingEntitlement` / `-34018`. If it appears, add
   `keychain-access-groups` = `3JCDL262L6.com.tkcompany.promptkeeperpro` to `build/entitlements.mas.plist`
   (the profile already grants keychain-access-groups) and rebuild.
5. **Remove key** clears it; AI shows as needing a key.

A live AI call (real key, real provider) is a separate, explicitly approved step on any platform.
