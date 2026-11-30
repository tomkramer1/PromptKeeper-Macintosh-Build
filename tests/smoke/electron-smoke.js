// tests/smoke/electron-smoke.js — drives the real Electron window (real preload, IPC, file storage)
// with synthetic data and the mocked provider. Run via tests/smoke/run-smoke.sh. Dev only.
const fs = require('fs');
const path = require('path');
const { Menu, session } = require('electron');
const { mockFetch } = require('../fixtures/mockProvider');

const STORE = process.env.PK_TEST_STORAGE_DIR;
const OUT = process.env.PK_SMOKE_OUT;
const PHASE = process.env.PK_SMOKE_PHASE;
const results = [];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const readLib = () => JSON.parse(fs.readFileSync(path.join(STORE, 'prompts.json'), 'utf8'));
const byTitle = (t) => readLib().prompts.find(p => p.title === t);

module.exports = ({ getWindow, app }) => {
  // Any crash or hang outside a step fails the phase instead of leaving Electron running.
  const watchdog = setTimeout(() => { console.log('FAIL  watchdog: phase did not finish in 180s'); app.exit(3); }, 180_000);
  runPhase({ getWindow, app })
    .catch(err => { console.log(`FAIL  harness crashed: ${err.message}`); app.exit(2); })
    .finally(() => clearTimeout(watchdog));
};

async function runPhase({ getWindow, app }) {
  let win;
  while (!(win = getWindow())) await sleep(50);
  const wc = win.webContents;
  if (wc.isLoading()) await new Promise(r => wc.once('did-finish-load', r));
  session.defaultSession.on('will-download', (_e, item) => item.setSavePath(path.join(OUT, item.getFilename())));

  const js = (code) => wc.executeJavaScript(code, true).catch(err => { throw new Error(`${err.message.split('.')[0]}: ${code.slice(0, 90)}`); });
  const helpers = `window.__t = {
    vis: (el) => !!(el && el.offsetParent !== null),
    btn(text, root = document) { return [...root.querySelectorAll('button')].find(b => this.vis(b) && b.textContent.trim().includes(text)); },
    click(text, root) { const b = this.btn(text, root); if (!b) throw new Error('no button: ' + text); if (b.disabled) throw new Error('disabled: ' + text); b.click(); return true; },
    set(el, v) { const proto = Object.getPrototypeOf(el); Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); },
    card(title) { return [...document.querySelectorAll('.prompt-card')].find(c => c.querySelector('.prompt-title').textContent === title); },
    text: () => document.body.innerText,
  }; true`;
  const waitFor = async (cond, label, ms = 6000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { try { if (await js(cond)) return true; } catch { /* retry */ } await sleep(80); }
    throw new Error(`timeout waiting for: ${label}`);
  };
  const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); };
  const shot = async (name) => { await sleep(500); const img = await wc.capturePage(); fs.writeFileSync(path.join(OUT, `${PHASE}-${name}.png`), img.toPNG()); };
  const nav = (label) => js(`__t.click('${label}', document.querySelector('.sidebar-nav'))`);
  const closeModal = () => js(`(__t.btn('OK') || {click(){}}).click(); true`);
  const menuClick = (label) => {
    const find = (items) => { for (const i of items) { if (i.label === label) return i; if (i.submenu) { const f = find(i.submenu.items); if (f) return f; } } };
    find(Menu.getApplicationMenu().items).click();
  };
  const setAi = async (on) => { // toggles "Use AI features" in Settings (consent may be asked again)
    await nav('Settings');
    const sel = `document.querySelector('input[aria-label="Use AI features"]')`;
    if (await js(`${sel}.checked`) === on) return;
    await js(`${sel}.click(); true`);
    if (on) await waitFor(`${sel}.checked || !!__t.btn('Turn on AI')`, 'toggle');
    if (on && await js(`!!__t.btn('Turn on AI')`)) await js(`__t.click('Turn on AI'); true`);
    await waitFor(`${sel}.checked === ${on}`, `AI ${on ? 'on' : 'off'}`);
  };
  const step = async (name, fn) => {
    try { await fn(); } catch (err) { check(name, false, err.message); }
  };

  await waitFor(`!!document.querySelector('.app-shell')`, 'app shell');
  await js(helpers);
  await sleep(400);

  if (PHASE === 'A') {
    await step('sidebar logo loads from the built app', async () => {
      await waitFor(`(() => { const i = document.querySelector('.sidebar-icon'); return i && i.complete && i.naturalWidth > 0; })()`, 'sidebar logo');
      check('sidebar logo loads from the built app', true);
    });

    await step('legacy v1 library loads without rewrite', async () => {
      await nav('Prompts');
      await waitFor(`document.querySelectorAll('.prompt-card').length === 3`, '3 legacy cards');
      check('legacy v1 library loads without rewrite', readLib().schemaVersion === undefined && fs.readdirSync(STORE).length === 1);
      check('legacy prompts get default status/sensitivity badges', await js(`__t.card('Bug triage').innerText.includes('Draft') && __t.card('Bug triage').innerText.includes('Internal')`));
    });

    await step('search regression', async () => {
      await js(`__t.set(document.querySelector('.prompt-search-input'), 'severity'); true`);
      await waitFor(`document.querySelectorAll('.prompt-card').length === 1`, 'search filter');
      await js(`__t.set(document.querySelector('.prompt-search-input'), ''); true`);
      await waitFor(`document.querySelectorAll('.prompt-card').length === 3`, 'search cleared');
      check('search regression', true);
    });

    await step('favorite toggles and first save migrates with backups', async () => {
      await js(`__t.card('Bug triage').querySelector('.favorite-button').click(); true`);
      await waitFor(`true`, 'tick'); await sleep(400);
      const lib = readLib();
      const files = fs.readdirSync(STORE);
      check('favorite toggles and first save migrates with backups',
        lib.schemaVersion === 2 && byTitle('Bug triage').isFavorite === true && byTitle('Bug triage').id === 1725184800123.4567
        && files.some(f => f.startsWith('prompts.v1-backup-')) && files.includes('prompts.json.bak'), files.join(','));
    });

    await step('AI disabled state', async () => {
      await js(`__t.card('Email Rewriter').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      const disabled = await js(`[...document.querySelectorAll('.ai-coach-actions button')].every(b => b.disabled)`);
      const msg = await js(`document.querySelector('.ai-coach-panel').innerText`);
      check('AI disabled state: coach buttons disabled with explanation', disabled && /AI is off/.test(msg), msg.slice(0, 120));
      await shot('editor-ai-disabled');
      await js(`__t.click('Cancel'); true`);
    });

    await step('enable AI with key + consent', async () => {
      await nav('Settings');
      await waitFor(`!!document.querySelector('input[aria-label="API key"]')`, 'key input');
      await js(`__t.set(document.querySelector('input[aria-label="API key"]'), 'sk-synthetic-test-key-000'); true`);
      await js(`__t.click('Save key'); true`);
      await waitFor(`__t.text().includes('API Key Saved')`, 'key saved modal');
      await closeModal();
      await js(`document.querySelector('input[aria-label="Use AI features"]').click(); true`);
      await waitFor(`__t.text().includes('What gets sent to OpenAI')`, 'consent modal');
      await shot('consent');
      await js(`__t.click('Turn on AI'); true`);
      await waitFor(`document.querySelector('input[aria-label="Use AI features"]').checked`, 'enabled');
      const creds = fs.readFileSync(path.join(process.env.PK_TEST_USER_DATA, 'ai-credentials.json'), 'utf8');
      const storeHasKey = fs.readdirSync(STORE).some(f => fs.readFileSync(path.join(STORE, f), 'utf8').includes('sk-synthetic'));
      check('enable AI with key + consent; key encrypted, not in storage folder', !creds.includes('sk-synthetic') && !storeHasKey);
      await shot('settings-ai');
    });

    await step('coach score + explicit apply; save is separate', async () => {
      await nav('Prompts');
      await js(`__t.card('Email Rewriter').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Score & feedback'); true`);
      await waitFor(`__t.text().includes('Score: 6.5/10')`, 'score');
      const scoreText = await js(`document.querySelector('.ai-result-card').innerText`);
      check('coach score shows rubric, strengths, improvements',
        /clarity/i.test(scoreText) && /reuse readiness/i.test(scoreText) && /Strengths/.test(scoreText) && /Improvements/.test(scoreText));
      const sent = JSON.stringify(mockFetch.calls.at(-1).body);
      check('coach request contains only the draft (no other prompts)', sent.includes('Rewrite this email') && !sent.includes('Classify this bug'));
      await js(`__t.click('Suggest rewrite'); true`);
      await waitFor(`__t.text().includes('MOCK IMPROVED')`, 'rewrite');
      await js(`document.querySelector('.ai-result-card').scrollIntoView(); true`);
      await shot('editor-rewrite');
      await js(`__t.click('Apply to draft'); true`);
      await waitFor(`document.querySelector('.prompt-textarea').value.startsWith('MOCK IMPROVED')`, 'applied');
      check('apply changes the draft, not the saved prompt', byTitle('Email Rewriter')?.content === 'Rewrite this email to be friendlier.'
        && await js(`__t.text().includes('not saved yet')`));
      await js(`__t.click('Cancel'); true`); await sleep(200);
      check('cancel after apply leaves library unchanged', byTitle('Email Rewriter')?.content === 'Rewrite this email to be friendlier.');
      await js(`__t.card('Email Rewriter').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Title & tags'); true`);
      await waitFor(`__t.text().includes('Mock Suggested Title')`, 'metadata');
      await js(`__t.click('Apply title & tags'); true`);
      await js(`__t.set(document.querySelectorAll('.org-fields select')[0], 'approved'); __t.set(document.querySelectorAll('.org-fields select')[1], 'sensitive'); true`);
      await js(`__t.click('Save Changes'); true`); await sleep(400);
      const p = byTitle('Mock Suggested Title');
      check('save persists applied title/tags + status + sensitivity', p && p.tags.includes('mock-tag') && p.status === 'approved' && p.risk_label === 'sensitive' && p.id === 1725184800000);
    });

    await step('coach variants + malformed handling', async () => {
      await js(`__t.card('Untagged').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Variants'); true`);
      await waitFor(`__t.text().includes('MOCK VARIANT B')`, 'variants');
      await js(`__t.set(document.querySelector('.prompt-textarea'), 'MOCK_MALFORMED please'); true`);
      await js(`__t.click('Score & feedback'); true`);
      await waitFor(`!!document.querySelector('.ai-error-card')`, 'error card');
      check('variants render; malformed model output shows a clear error', /could not read|incomplete/i.test(await js(`document.querySelector('.ai-error-card').innerText`)));
      await js(`__t.click('Cancel'); true`);
    });

    await step('paste and save answer (manual)', async () => {
      await js(`__t.card('Bug triage').querySelector('.responses-button').click(); true`);
      await waitFor(`!!document.querySelector('.responses-modal')`, 'responses modal');
      const dest = await js(`document.querySelector('.responses-destination').innerText`);
      check('response destination is explicit', dest.includes(STORE), dest);
      await js(`const i = document.querySelectorAll('.responses-capture input'); __t.set(i[0], 'ChatGPT'); __t.set(i[1], 'gpt-x');
        __t.set(document.querySelector('.responses-capture textarea'), 'Manual answer A: severity high'); true`);
      await js(`__t.click('Save answer'); true`); await sleep(400);
      const r = byTitle('Bug triage').responses;
      check('paste and save answer (manual)', r.length === 1 && r[0].kind === 'manual' && r[0].ai_name === 'ChatGPT'
        && r[0].prompt_snapshot.content === 'Classify this bug report by severity.' && r[0].created_at);
    });

    await step('run with mocked provider; edit during flight preserves snapshot', async () => {
      await js(`__t.set(document.querySelectorAll('.responses-capture textarea')[1], 'MOCK_SLOW Classify this bug report by severity.'); true`);
      await js(`__t.click('Run and save answer'); true`);
      await waitFor(`__t.text().includes('Running')`, 'running');
      await js(`document.querySelector('.responses-modal .close-btn').click(); true`);
      await js(`__t.card('Bug triage').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.prompt-textarea')`, 'editor');
      await js(`__t.set(document.querySelector('.prompt-textarea'), 'EDITED DURING RUN'); true`);
      await js(`__t.click('Save Changes'); true`);
      await waitFor(`!__t.card('Bug triage').innerText.includes('Running')`, 'run finished', 8000);
      await sleep(300);
      const p = byTitle('Bug triage');
      const run = p.responses.find(r => r.kind === 'run');
      check('run auto-saves with exact sent text + provider/model', run && run.prompt_snapshot.content === 'MOCK_SLOW Classify this bug report by severity.'
        && run.provider === 'openai' && run.model === 'gpt-4o-mini' && run.content.startsWith('MOCK ANSWER'));
      check('edit during flight: prompt edited, both responses and snapshots preserved',
        p.content === 'EDITED DURING RUN' && p.responses.length === 2 && p.responses[0].prompt_snapshot.content === 'Classify this bug report by severity.');
      check('run request sent only the confirmed text', mockFetch.calls.at(-1).body.input.length === 1
        && mockFetch.calls.at(-1).body.input[0].content === 'MOCK_SLOW Classify this bug report by severity.');
    });

    await step('compare two saved responses', async () => {
      await js(`__t.card('Bug triage').querySelector('.responses-button').click(); true`);
      await waitFor(`document.querySelectorAll('.response-card').length === 2`, '2 responses');
      await js(`document.querySelectorAll('.response-select input').forEach(i => i.click()); true`);
      await js(`__t.click('Compare 2/2'); true`);
      await waitFor(`document.querySelectorAll('.compare-col').length === 2`, 'compare');
      const t = await js(`document.querySelector('.compare-modal').innerText`);
      check('compare two saved responses side by side with snapshots', t.includes('Manual answer A') && t.includes('MOCK ANSWER') && t.includes('different prompt text'));
      await shot('compare');
      await js(`document.querySelector('.compare-modal .close-btn').click(); true`);
      await shot('responses');
      await js(`document.querySelector('.responses-modal .close-btn').click(); true`);
    });

    await step('provider errors surface (429)', async () => {
      await js(`__t.card('Bug triage').querySelector('.responses-button').click(); true`);
      await waitFor(`!!document.querySelector('.responses-modal')`, 'modal');
      await js(`__t.set(document.querySelectorAll('.responses-capture textarea')[1], 'MOCK_429'); __t.click('Run and save answer'); true`);
      await waitFor(`__t.text().includes('Run Failed')`, 'run failed');
      check('rate limit error shown; nothing saved', /rate limiting/.test(await js(`__t.text()`)) && byTitle('Bug triage').responses.length === 2);
      await closeModal();
      await js(`document.querySelector('.responses-modal .close-btn').click(); true`);
    });

    await step('disable AI blocks provider calls', async () => {
      await nav('Settings');
      await js(`document.querySelector('input[aria-label="Use AI features"]').click(); true`);
      await waitFor(`!document.querySelector('input[aria-label="Use AI features"]').checked`, 'disabled');
      const before = mockFetch.calls.length;
      await nav('Prompts');
      await js(`__t.card('Bug triage').querySelector('.responses-button').click(); true`);
      await waitFor(`!!document.querySelector('.responses-modal')`, 'modal');
      const noRun = await js(`!__t.btn('Run and save answer') && __t.text().includes('Pasting answers works without it')`);
      const r = await js(`window.electronAPI.ai.run({ content: 'direct' })`);
      check('disable AI: run UI hidden, direct IPC refused, no network', noRun && !r.ok && r.code === 'disabled' && mockFetch.calls.length === before);
      await js(`document.querySelector('.responses-modal .close-btn').click(); true`);
    });

    await step('collections regression', async () => {
      await js(`__t.card('Bug triage').querySelector('.collection-button').click(); true`);
      await js(`__t.click('Work Prompts'); true`); await sleep(300);
      const cols = JSON.parse(fs.readFileSync(path.join(STORE, 'collections.json'), 'utf8'));
      check('collections regression', cols.find(c => c.name === 'Work Prompts').promptIds.includes(1725184800123.4567));
    });

    await step('non-destructive import with collision + duplicate carrying responses', async () => {
      const file = {
        prompts: [
          { id: 'imp-dup', title: 'Bug triage', content: 'EDITED DURING RUN', responses: [{ id: 'imp-r1', ai_name: 'Gemini', content: 'Imported answer', created_at: '2026-01-01T00:00:00Z' }] },
          { id: 1725184899999, title: 'Untagged', content: 'DIFFERENT CONTENT SAME ID' },
          { id: 'imp-new', title: 'Imported new', content: 'Fresh prompt', status: 'needs_review', risk_label: 'public' },
        ],
        collections: [{ id: 77, name: 'Imported Col', promptIds: ['imp-new', 'imp-dup'] }],
      };
      await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(file))}], 'import.json', { type: 'application/json' }));
        const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await waitFor(`__t.text().includes('Import Complete')`, 'import modal');
      const t = await js(`document.querySelector('.modal-body').innerText`);
      await shot('import-counts');
      await closeModal();
      const lib = readLib();
      const bug = lib.prompts.find(p => p.title === 'Bug triage');
      const cols = JSON.parse(fs.readFileSync(path.join(STORE, 'collections.json'), 'utf8'));
      check('import counts shown', /1 prompts added/.test(t) && /1 duplicates/.test(t) && /1 id conflicts/.test(t) && /1 saved responses merged/.test(t), t);
      check('import preserves library + merges responses into duplicate', lib.prompts.length === 4 && bug.responses.length === 3
        && lib.prompts.find(p => p.id === 1725184899999).content === 'Plain prompt' && lib.prompts.find(p => p.id === 'imp-new').status === 'needs_review');
      const ic = cols.find(c => c.name === 'Imported Col');
      check('import keeps existing collections and remaps references', cols.length === 3 && ic.promptIds.includes('imp-new')
        && ic.promptIds.includes(1725184800123.4567) && cols.find(c => c.name === 'Work Prompts').promptIds.includes(1725184800123.4567));
    });

    await step('status + sensitivity filters', async () => {
      await js(`__t.set(document.querySelector('select[aria-label="Filter by status"]'), 'needs_review'); true`);
      await waitFor(`document.querySelectorAll('.prompt-card').length === 1`, 'status filter');
      await js(`__t.set(document.querySelector('select[aria-label="Filter by status"]'), 'all'); __t.set(document.querySelector('select[aria-label="Filter by sensitivity"]'), 'sensitive'); true`);
      await waitFor(`document.querySelectorAll('.prompt-card').length === 1 && !!__t.card('Mock Suggested Title')`, 'risk filter');
      await js(`__t.set(document.querySelector('select[aria-label="Filter by sensitivity"]'), 'all'); true`);
      check('status + sensitivity filters', true);
    });

    await step('exports: prompt-only JSON, CSV, response backup', async () => {
      await js(`__t.click('Export JSON'); true`);
      await js(`__t.click('Export CSV'); true`);
      await js(`__t.click('Backup (with responses)'); true`);
      await waitFor(`__t.text().includes('Backup includes saved answers')`, 'backup confirm');
      const t = await js(`document.querySelector('.modal-body').innerText`);
      await js(`__t.click('Save backup'); true`);
      await sleep(800);
      const files = fs.readdirSync(OUT);
      const plain = JSON.parse(fs.readFileSync(path.join(OUT, files.find(f => f.startsWith('promptkeeper-prompts-') && f.endsWith('.json')))));
      const csv = fs.readFileSync(path.join(OUT, files.find(f => f.endsWith('.csv'))), 'utf8');
      const backup = JSON.parse(fs.readFileSync(path.join(OUT, files.find(f => f.startsWith('promptkeeper-backup-with-responses-')))));
      check('backup confirm says response text is included', /full text of 3 saved responses/.test(t), t.slice(0, 120));
      check('prompt-only JSON export has no response text', plain.prompts.length === 4 && plain.prompts.every(p => !('responses' in p)) && plain.prompts.some(p => p.status === 'approved'));
      check('CSV keeps legacy columns', csv.split('\n')[0].trim() === 'title,content,tags');
      check('backup has responses + collections, no key', backup.includesResponses && backup.prompts.find(p => p.title === 'Bug triage').responses.length === 3
        && backup.collections.length === 3 && !JSON.stringify(backup).includes('sk-synthetic'));
    });

    await step('menu actions regression', async () => {
      menuClick('New Prompt');
      await waitFor(`__t.text().includes('New Prompt') && !!document.querySelector('.add-prompt-modal')`, 'new prompt');
      await js(`__t.click('Cancel'); true`);
      await nav('Dashboard');
      menuClick('Find');
      await waitFor(`document.activeElement === document.querySelector('.prompt-search-input')`, 'search focus');
      Menu.getApplicationMenu().items.find(i => i.label === 'Help').submenu.items[0].click();
      await waitFor(`__t.text().includes('Version:')`, 'about');
      await js(`__t.click('Close'); true`);
      check('menu actions regression (New, Find, About)', true);
    });

    if (process.platform !== 'win32') await step('failed write reports error and keeps good file', async () => {  // Windows: see docs/RELEASE-CHECKS.md locked-file check
      const before = fs.readFileSync(path.join(STORE, 'prompts.json'), 'utf8');
      fs.chmodSync(STORE, 0o500);
      try {
        await js(`__t.card('Untagged').querySelector('.favorite-button').click(); true`);
        await waitFor(`__t.text().includes('Not Saved to File')`, 'error modal');
      } finally { fs.chmodSync(STORE, 0o700); }
      check('failed write reports error and keeps good file', fs.readFileSync(path.join(STORE, 'prompts.json'), 'utf8') === before);
      await shot('failed-write');
      await closeModal();
      await js(`__t.card('Untagged').querySelector('.favorite-button').click(); true`); await sleep(400); // un-favorite & persist
    });
    // Save flow: AI rewrite -> Apply to draft -> Save Changes, with a failing library write, then a
    // retry while the optional local backup throws QuotaExceededError. Verified again in phase B.
    if (process.platform !== 'win32') await step('save flow: failed write keeps draft; retry saves despite backup quota', async () => {
      const BUG = 1725184800123.4567;
      const libFile = path.join(STORE, 'prompts.json');
      const responsesBefore = byTitle('Bug triage').responses.length;
      await setAi(true);
      await nav('Prompts');
      await js(`__t.card('Bug triage').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Suggest rewrite'); true`);
      await waitFor(`!!__t.btn('Apply to draft')`, 'rewrite');
      await js(`__t.click('Apply to draft'); true`);
      await waitFor(`document.querySelector('.prompt-textarea').value.startsWith('MOCK IMPROVED')`, 'applied');
      const draft = await js(`[document.querySelector('.prompt-textarea').value, document.querySelectorAll('.add-prompt-modal input')[0].value]`);

      const before = fs.readFileSync(libFile, 'utf8');
      fs.chmodSync(STORE, 0o500);
      try {
        await js(`__t.click('Save Changes'); true`);
        await waitFor(`__t.text().includes('Not Saved to File') && __t.text().includes('draft is still open')`, 'save error');
        await shot('save-failed-draft-open');
        const ui = await js(`({ editor: !!document.querySelector('.ai-coach-panel'), text: document.querySelector('.prompt-textarea').value,
          btn: __t.btn('Save Changes') && !__t.btn('Save Changes').disabled, cardStill: !!__t.card('Bug triage') })`);
        check('failed library write: file unchanged', fs.readFileSync(libFile, 'utf8') === before);
        check('failed library write: editor open, draft intact, Save enabled, list unchanged',
          ui.editor && ui.text === draft[0] && ui.btn && ui.cardStill, JSON.stringify(ui));
      } finally { fs.chmodSync(STORE, 0o700); }
      await closeModal();

      // Retry with writes restored, while the localStorage backup copy throws.
      await js(`window.__origSet = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (k === 'promptkeeper-prompts') throw new DOMException('quota', 'QuotaExceededError'); return window.__origSet.call(this, k, v); }; true`);
      try {
        await js(`__t.click('Save Changes'); true`);
        await waitFor(`!document.querySelector('.ai-coach-panel')`, 'editor closed after save');
        await waitFor(`__t.text().includes('Local Backup Copy Skipped')`, 'backup warning');
      } finally { await js(`Storage.prototype.setItem = window.__origSet; true`); }
      const p = readLib().prompts.find(x => x.id === BUG);
      check('retry saves to same id with rewritten fields and existing responses despite backup QuotaExceededError',
        p && p.title === 'Mock Improved Title' && p.content === draft[0] && p.tags.join() === 'summary,exec' && p.responses.length === responsesBefore,
        JSON.stringify({ title: p?.title, tags: p?.tags, n: p?.responses?.length }));
      check('backup warning is separate from the save result', /saved to your library file/.test(await js(`__t.text()`)) && !(await js(`__t.text()`)).includes('Not Saved'));
      await shot('saved-backup-skipped');
      await closeModal();
      await setAi(false); // phase B expects AI left off
    });

    await js(`document.documentElement.setAttribute('data-theme', 'light'); true`); await nav('Prompts'); await sleep(200); await shot('prompts-light');
    await js(`document.documentElement.setAttribute('data-theme', 'dark'); true`); await sleep(200); await shot('prompts-dark');
  }

  if (PHASE === 'B') {
    await step('persistence after relaunch', async () => {
      await nav('Prompts');
      await waitFor(`document.querySelectorAll('.prompt-card').length === 4`, '4 cards');
      const bug = await js(`__t.card('Mock Improved Title').innerText`);
      const st = await js(`window.electronAPI.ai.status()`);
      check('persistence after relaunch: prompts, responses count, status badges', /💬3/.test(bug.replace(/\s/g, '')) && await js(`__t.card('Mock Suggested Title').innerText.includes('Ready')`));
      const rw = readLib().prompts.find(x => x.id === 1725184800123.4567);
      check('rewrite persists after relaunch: same id, rewritten title/text/tags, responses kept',
        rw && rw.title === 'Mock Improved Title' && rw.content.startsWith('MOCK IMPROVED') && rw.tags.join() === 'summary,exec' && rw.responses.length === 3
        && await js(`!!__t.card('Mock Improved Title')`));
      check('AI settings + key persist (key never returned)', st.ok && st.data.keySet.openai && !st.data.enabled && !JSON.stringify(st).includes('sk-synthetic'));
    });
    await step('manual edit saves; cancel after apply discards', async () => {
      await js(`__t.card('Untagged').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.set(document.querySelector('.prompt-textarea'), 'Manually edited text.'); true`);
      await js(`__t.click('Save Changes'); true`);
      await waitFor(`!document.querySelector('.ai-coach-panel')`, 'editor closed');
      await sleep(200);
      check('manual edit saves', byTitle('Untagged')?.content === 'Manually edited text.');
      await setAi(true);
      await nav('Prompts');
      await js(`__t.card('Untagged').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Suggest rewrite'); true`);
      await waitFor(`!!__t.btn('Apply to draft')`, 'rewrite result');
      await js(`__t.click('Apply to draft'); true`);
      await waitFor(`document.querySelector('.prompt-textarea').value.startsWith('MOCK IMPROVED')`, 'applied');
      await js(`__t.click('Cancel'); true`); await sleep(300);
      check('cancel after apply discards the draft', byTitle('Untagged')?.content === 'Manually edited text.' && await js(`!!__t.card('Untagged')`));
    });

    await step('damaged library is locked, then restored from backup', async () => {
      fs.writeFileSync(path.join(STORE, 'prompts.json'), '{ "prompts": [ truncated');
      wc.reload();
      await new Promise(r => wc.once('did-finish-load', r));
      await js(helpers);
      await waitFor(`__t.text().includes('Prompt Library Could Not Be Opened')`, 'lock modal');
      await shot('locked');
      await closeModal();
      const r = await js(`window.electronAPI.fs.savePrompts([])`);
      check('damaged library: saves refused, file untouched', !r.success && r.locked && fs.readFileSync(path.join(STORE, 'prompts.json'), 'utf8').includes('truncated'));
      await nav('Settings');
      await js(`__t.click('Restore last good backup'); true`);
      await waitFor(`__t.text().includes('Library Restored')`, 'restored');
      const lib = readLib();
      check('restore recovers last good library; damaged copy kept', lib.prompts.length === 4 && fs.readdirSync(STORE).some(f => f.includes('.damaged-')));
      await closeModal();
    });
  }

  // Runner moves the configured library folder away before this launch (unmounted drive, lost
  // sandbox access). The app must not switch to another library or write anywhere.
  if (PHASE === 'D') {
    // Here the default folder (STORE) is a fresh, different path than the chosen library (LIB).
    const LIB = process.env.PK_SMOKE_LIB, MOVED = `${LIB}-moved`;
    await step('unavailable library folder: no silent switch, saves paused, retry recovers', async () => {
      await waitFor(`__t.text().includes('Library Folder Unavailable')`, 'folder modal');
      await shot('folder-unavailable');
      await closeModal();
      const cfg = JSON.parse(fs.readFileSync(path.join(process.env.PK_TEST_USER_DATA, 'storage-config.json'), 'utf8'));
      const r = await js(`window.electronAPI.fs.savePrompts([])`);
      check('folder unavailable: config still points at the chosen folder; no default library created',
        cfg.currentStorageLocation === LIB && !fs.existsSync(STORE) && !fs.existsSync(LIB));
      check('folder unavailable: saves refused', !r.success && r.locked && !fs.existsSync(LIB));
      await nav('Settings');
      check('folder unavailable: Settings offers Try again and Choose folder again', await js(`!!__t.btn('Try again') && !!__t.btn('Choose folder again')`));
      await shot('folder-unavailable-settings');
      await js(`document.documentElement.setAttribute('data-theme', 'light'); true`); await shot('folder-unavailable-settings-light');
      await js(`document.documentElement.setAttribute('data-theme', 'dark'); true`);
      fs.renameSync(MOVED, LIB); // drive / cloud folder comes back
      await js(`__t.click('Try again'); true`);
      await nav('Prompts');
      await waitFor(`document.querySelectorAll('.prompt-card').length === 4`, 'library reloaded');
      const info = await js(`window.electronAPI.fs.getStorageInfo()`);
      const lib = JSON.parse(fs.readFileSync(path.join(LIB, 'prompts.json'), 'utf8'));
      check('folder back: library reloads with all prompts; lock cleared', !info.promptsLoadError && info.location === LIB && lib.prompts.length === 4);
    });
  }

  // Fresh profile whose default folder can't be created (runner points it under /dev/null), so no
  // library file is connected. With Auto-backup off:
  // a save has nowhere to go, so it must fail and keep the draft open.
  if (PHASE === 'E') {
    await step('no storage + Auto-backup off: save refused, draft kept, retry after enabling backup', async () => {
      await waitFor(`__t.text().includes('only stored in browser memory')`, 'no-storage banner');
      await nav('Settings');
      const autoBackup = `[...document.querySelectorAll('.setting-row')].find(r => r.innerText.includes('Auto-backup')).querySelector('input')`;
      await js(`${autoBackup}.click(); true`);
      await waitFor(`!${autoBackup}.checked`, 'auto-backup off');
      await nav('Prompts');
      await js(`document.querySelector('.fab').click(); true`);
      await waitFor(`!!document.querySelector('.prompt-textarea')`, 'editor');
      await js(`__t.set(document.querySelector('.add-prompt-modal input'), 'Nowhere draft'); __t.set(document.querySelector('.prompt-textarea'), 'Draft with no storage.'); true`);
      await js(`__t.click('Add Prompt'); true`);
      await waitFor(`__t.text().includes('not saved anywhere')`, 'not-saved modal');
      await shot('no-storage-not-saved');
      const ui = await js(`({ editor: !!document.querySelector('.prompt-textarea'), text: document.querySelector('.prompt-textarea').value,
        hint: __t.text().includes('Settings → Prompt Storage'), cards: document.querySelectorAll('.prompt-card').length,
        ls: localStorage.getItem('promptkeeper-prompts') })`);
      check('no storage + backup off: draft stays open with reconnect hint; nothing added or stored',
        ui.editor && ui.text === 'Draft with no storage.' && ui.hint && ui.cards === 0 && ui.ls === null, JSON.stringify(ui));
      await closeModal();
      await js(`__t.click('Cancel'); true`);
      await nav('Settings');
      await js(`${autoBackup}.click(); true`);
      await waitFor(`${autoBackup}.checked`, 'auto-backup on');
      await nav('Prompts');
      await js(`document.querySelector('.fab').click(); true`);
      await waitFor(`!!document.querySelector('.prompt-textarea')`, 'editor');
      await js(`__t.set(document.querySelector('.prompt-textarea'), 'Draft with backup on.'); true`);
      await js(`__t.click('Add Prompt'); true`);
      await waitFor(`!document.querySelector('.prompt-textarea')`, 'editor closed');
      const stored = await js(`JSON.parse(localStorage.getItem('promptkeeper-prompts') || '[]').map(p => p.content)`);
      check('backup on: the same save succeeds into app storage', stored.length === 1 && stored[0] === 'Draft with backup on.');
    });
  }

  if (PHASE === 'C') {
    await step('localStorage legacy merge is non-destructive', async () => {
      const ls = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/legacy-localstorage.json'), 'utf8'));
      await js(`localStorage.setItem('promptkeeper-prompts', ${JSON.stringify(JSON.stringify(ls['promptkeeper-prompts']))}); localStorage.removeItem('pk-ls-merged'); true`);
      wc.reload(); await new Promise(r => wc.once('did-finish-load', r)); await js(helpers); await sleep(800);
      const lib = readLib();
      check('localStorage legacy merge is non-destructive (file wins, missing added, once)',
        lib.prompts.length === 4 && lib.prompts.find(p => p.id === 1725184800000).content === 'Rewrite this email to be friendlier.'
        && lib.prompts.some(p => p.title === 'Only in localStorage') && await js(`localStorage.getItem('pk-ls-merged') === '1'`));
    });
    await step('response backup round-trips into another library', async () => {
      const bpath = fs.readdirSync(process.env.PK_SMOKE_BACKUP_DIR).find(f => f.startsWith('promptkeeper-backup-with-responses-'));
      const text = fs.readFileSync(path.join(process.env.PK_SMOKE_BACKUP_DIR, bpath), 'utf8');
      const src = JSON.parse(text);
      await nav('Prompts');
      await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(text)}], 'backup.json'));
        const i = document.querySelector('input[type=file]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await waitFor(`__t.text().includes('Import Complete')`, 'import');
      await closeModal();
      const lib = readLib();
      const a = src.prompts.find(p => p.title === 'Bug triage'), b = lib.prompts.find(p => p.title === 'Bug triage');
      check('response backup round-trips (responses + snapshots identical)', JSON.stringify(a.responses) === JSON.stringify(b.responses));
      const cols = JSON.parse(fs.readFileSync(path.join(STORE, 'collections.json'), 'utf8'));
      check('backup restore merges collections', cols.some(c => c.name === 'Imported Col'));
    });
  }

  // Live provider check: ONE real call, only with explicit confirmation of provider + model.
  // PK_SMOKE_LIVE_CONFIRM must equal "<provider>:<model>" as saved in this isolated profile.
  if (PHASE === 'LIVE') {
    await step('live: exactly one call to the confirmed provider/model', async () => {
      if (process.env.PK_AI_MOCK === '1' || process.env.PK_AI_FAKE_KEYCHAIN === '1') throw new Error('LIVE phase must run without mocks');
      const st = await js(`window.electronAPI.ai.status()`);
      if (!st.ok || !st.data.ready) throw new Error(`AI not ready: ${st.ok ? st.data.message : st.message}`);
      const target = `${st.data.provider}:${st.data.model}`;
      if (process.env.PK_SMOKE_LIVE_CONFIRM !== target) throw new Error(`refused: profile is set to ${target}, confirmation was ${process.env.PK_SMOKE_LIVE_CONFIRM || '(none)'}`);
      const r = await js(`window.electronAPI.ai.run({ content: 'Reply with exactly: PromptKeeper live check OK' })`);
      console.log(`LIVE  provider=${st.data.provider} model=${st.data.model} ok=${r.ok}${r.ok ? ` answerChars=${r.data.text.length} ms=${r.data.duration_ms}` : ` code=${r.code} message=${r.message}`}`);
      check('live: exactly one call to the confirmed provider/model', r.ok && r.data.provider === st.data.provider && r.data.model === st.data.model);
    });
  }

  if (PHASE === 'DEV') {
    await step('dev server: renderer served by Vite', async () => {
      check('dev server: renderer served by Vite', wc.getURL().startsWith('http://localhost:5173'), wc.getURL());
    });
    await step('dev: isolated profile + temp storage', async () => {
      await nav('Prompts');
      await waitFor(`document.querySelectorAll('.prompt-card').length === 3`, '3 cards');
      const info = await js(`window.electronAPI.fs.getStorageInfo()`);
      check('dev: isolated profile + temp storage', info.location === STORE && require('electron').app.getPath('userData') === process.env.PK_TEST_USER_DATA, info.location);
    });
    await step('dev: mocked provider via real IPC', async () => {
      const a = await js(`window.electronAPI.ai.setKey('anthropic', 'sk-ant-synthetic-dev-0000')`);
      const b = await js(`window.electronAPI.ai.saveSettings({ provider: 'anthropic', enabled: true, consent: true })`);
      wc.reload(); await new Promise(r => wc.once('did-finish-load', r)); await js(helpers); await sleep(500);
      await nav('Prompts');
      await js(`__t.card('Bug triage').querySelector('.edit-button').click(); true`);
      await waitFor(`!!document.querySelector('.ai-coach-panel')`, 'editor');
      await js(`__t.click('Score & feedback'); true`);
      await waitFor(`__t.text().includes('Score: 6.5/10')`, 'score');
      check('dev: mocked provider via real IPC (anthropic)', a.ok && b.ok && mockFetch.calls.at(-1).url.includes('anthropic.com'));
      await js(`__t.click('Cancel'); true`);
    });
    await step('dev: save writes temp storage', async () => {
      await js(`__t.card('Untagged').querySelector('.favorite-button').click(); true`); await sleep(500);
      check('dev: save writes temp storage', readLib().schemaVersion === 2 && byTitle('Untagged').isFavorite === true);
    });
  }

  if (process.env.PK_SMOKE_FORCE_FAIL === '1') check('forced failure (runner self-test)', false, 'PK_SMOKE_FORCE_FAIL=1');
  fs.writeFileSync(path.join(OUT, `results-${PHASE}.json`), JSON.stringify(results, null, 2));
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  — ' + r.detail}`);
  app.exit(results.length > 0 && results.every(r => r.ok) ? 0 : 1);
}
