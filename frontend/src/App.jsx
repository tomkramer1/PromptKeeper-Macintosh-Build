/* ---------- imports ---------- */
import { useState, useEffect, useRef } from 'react';
import logoUrl from '../../assets/icon_256x256@2x.png';
import './App.css';
import ThemeToggle, { useTheme } from './ThemeToggle';
import Papa from 'papaparse';
import {
  STATUSES, RISK_LABELS, DEFAULT_STATUS, DEFAULT_RISK, labelOf, normalizePrompt, mergePrompts,
  mergeCollections, parseImport, buildPromptExport, buildBackup, csvRows, makeResponse, filterPrompts
} from './library';

const parseCsv = (text) => Papa.parse(text, { header: true, skipEmptyLines: true }).data;
const SECURE_STORE_NAME = window.electronAPI?.platform === 'win32'
  ? 'Windows credential protection (DPAPI)' : 'the macOS Keychain';
const SOURCE_SUGGESTIONS = ['ChatGPT', 'Claude', 'Gemini', 'Copilot', 'Perplexity', 'Other'];

function downloadJson(data, name) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

/* ============================================================
   App component
   ============================================================ */
function App() {
  /* ─── existing state ─── */
  const [prompts,   setPrompts]   = useState([]);
  const [newTitle,  setNewTitle]  = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newTags,   setNewTags]   = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [editingId,   setEditingId]   = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
  const [currentView, setCurrentView] = useState('dashboard');
  const [recentActivity, setRecentActivity] = useState([]);
  const [collections, setCollections] = useState([
    { id: 1, name: 'Work Prompts',    icon: '💼', promptIds: [], created: new Date().toISOString() },
    { id: 2, name: 'Creative Writing', icon: '✨', promptIds: [], created: new Date().toISOString() }
  ]);
  const [theme, setTheme] = useTheme();
  const [showCreateCollection, setShowCreateCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionIcon, setNewCollectionIcon] = useState('📁');
  const [selectedCollection, setSelectedCollection] = useState(null);
  const [openCollectionDropdown, setOpenCollectionDropdown] = useState(null);
  const [editingIconId, setEditingIconId] = useState(null);
  const [cloudStorage, setCloudStorage] = useState({
    connected: false, provider: null, lastSync: null, autoSync: false
  });
  const [modal, setModal] = useState({ show: false, title: '', message: '', type: 'info' });
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showFirstRunSetup, setShowFirstRunSetup] = useState(false);
  const [storageSetupPending, setStorageSetupPending] = useState(false);

  /* ─── new state ─── */
  // FIX 3: About modal
  const [showAboutModal, setShowAboutModal] = useState(false);
  // UI redesign: add-prompt modal (replaces inline form)
  const [showAddPromptModal, setShowAddPromptModal] = useState(false);
  // UI redesign: hover row actions
  const [hoveredPromptId, setHoveredPromptId] = useState(null);
  // FIX 9: Settings controls backed by state + localStorage
  const [autoBackup, setAutoBackup]           = useState(() => localStorage.getItem('pk-auto-backup')          !== 'false');
  const [showCopyConfirm, setShowCopyConfirm] = useState(() => localStorage.getItem('pk-copy-confirmations')   !== 'false');
  const [activityTracking, setActivityTracking] = useState(() => localStorage.getItem('pk-activity-tracking') !== 'false');
  const [exportFormat, setExportFormat]         = useState(() => localStorage.getItem('pk-export-format') || 'JSON');

  /* ─── organization, AI Coach, saved responses ─── */
  const [newStatus, setNewStatus] = useState(DEFAULT_STATUS);
  const [newRisk,   setNewRisk]   = useState(DEFAULT_RISK);
  const [statusFilter, setStatusFilter] = useState('all');
  const [riskFilter,   setRiskFilter]   = useState('all');
  const [storageLoadError, setStorageLoadError] = useState(null); // { message, backupAvailable }
  const [aiStatus,  setAiStatus]  = useState(null);
  const [aiLoading, setAiLoading] = useState(null);   // action name while running
  const [aiResult,  setAiResult]  = useState(null);   // { action, provider, model, data }
  const [aiError,   setAiError]   = useState('');
  const [aiApplied, setAiApplied] = useState(false);
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiModelInput, setAiModelInput] = useState('');
  const [showAiConsent, setShowAiConsent] = useState(false);
  const [responsesPromptId, setResponsesPromptId] = useState(null);
  const [responseDraft, setResponseDraft] = useState({ source: '', model: '', notes: '', content: '' });
  const [runText, setRunText] = useState('');
  const [runningIds, setRunningIds] = useState({});  // promptId -> true while a run is in flight
  const [compareIds, setCompareIds] = useState([]);
  const [showCompare, setShowCompare] = useState(false);
  const [confirmBackup, setConfirmBackup] = useState(false);

  const fileInputRef      = useRef(null);
  const promptTextareaRef = useRef(null);
  // Latest prompt list, so async work (runs, saves) never writes a stale copy.
  const promptsRef = useRef([]);
  const backupWarned = useRef(false); // local-backup warning is shown once per session
  useEffect(() => { promptsRef.current = prompts; }, [prompts]);

  /* ─── FIX 3: focus textarea when modal opens for editing ─── */
  useEffect(() => {
    if (showAddPromptModal && promptTextareaRef.current) {
      setTimeout(() => promptTextareaRef.current?.focus(), 100);
    }
  }, [showAddPromptModal]);

  /* ─── FIX 3: menu IPC listeners ─── */
  useEffect(() => {
    window.electronAPI?.onNewPrompt?.((_e)    => { setCurrentView('prompts'); openEditor(null); });
    window.electronAPI?.onImportPrompts?.((_e) => fileInputRef.current?.click());
    window.electronAPI?.onExportPrompts?.((_e) => handleExportJSON());
    window.electronAPI?.onSearchFocus?.((_e)   => {
      setCurrentView('prompts');
      setTimeout(() => document.querySelector('.prompt-search-input')?.focus(), 100);
    });
    window.electronAPI?.onAbout?.((_e) => setShowAboutModal(true));
    return () => {};  // listeners persist for app lifetime
  }, []);

  /* ─── bootstrap ─── */
  useEffect(() => {
    const initializeApp = async () => {
      if (window.electronAPI?.fs) {
        try {
          const initResult  = await window.electronAPI.fs.initialize();
          const storageInfo = await window.electronAPI.fs.getStorageInfo();

          if (storageInfo.isConfigured && storageInfo.location) {
            const loaded = await loadPromptsFromStorage();
            // FIX 7: load collections from file
            await loadCollectionsFromStorage();

            setCloudStorage({
              connected: true,
              provider:  storageInfo.isCloudStorage ? 'Cloud Storage' : 'Local Default',
              lastSync:  new Date().toISOString(),
              autoSync:  true,
              path:      storageInfo.location
            });

            // One-time, non-destructive merge of pre-file-storage localStorage data.
            // File prompts always win; only prompts missing from the file are added.
            // Later localStorage copies are auto-backups only and are never merged back.
            const fileList = loaded;
            const lsPrompts = localStorage.getItem('promptkeeper-prompts');
            if (fileList && lsPrompts && localStorage.getItem('pk-ls-merged') !== '1') {
              try {
                const { prompts: merged, counts } = mergePrompts(fileList, JSON.parse(lsPrompts));
                const saved = counts.added > 0 ? await window.electronAPI.fs.savePrompts(merged) : { success: true };
                if (saved.success) {
                  if (counts.added > 0) setPrompts(merged);
                  localStorage.setItem('pk-ls-merged', '1');
                }
              } catch (err) {
                console.error('Failed to merge localStorage data:', err);
              }
            }
            return;
          } else if (initResult.isFirstRun) {
            setShowFirstRunSetup(true);
            setStorageSetupPending(true);
          }
        } catch (error) {
          console.error('Failed to initialize file storage:', error);
        }
      }

      // fallback: localStorage
      await loadFromLocalStorage();
    };

    const loadFromLocalStorage = async () => {
      const saved = localStorage.getItem('promptkeeper-prompts');
      if (saved) {
        setPrompts(JSON.parse(saved).map(normalizePrompt));
      }
      const savedActivity = localStorage.getItem('promptkeeper-activity');
      if (savedActivity) setRecentActivity(JSON.parse(savedActivity));
      const savedCollections = localStorage.getItem('promptkeeper-collections');
      if (savedCollections) setCollections(JSON.parse(savedCollections));
    };

    initializeApp();
  }, []);

  /* ─── FIX 7: collections persistence helpers ─── */
  const loadCollectionsFromStorage = async () => {
    if (!window.electronAPI?.fs?.readFile) return;
    try {
      const result = await window.electronAPI.fs.readFile('collections.json');
      if (result.success && result.data && Array.isArray(result.data)) {
        setCollections(result.data);
      }
    } catch (err) {
      console.error('Failed to load collections from file:', err);
    }
  };

  const saveCollections = async (cols) => {
    localStorage.setItem('promptkeeper-collections', JSON.stringify(cols));
    if (window.electronAPI?.fs?.writeFile) {
      try {
        await window.electronAPI.fs.writeFile('collections.json', cols);
      } catch (err) {
        console.error('Failed to save collections to file:', err);
      }
    }
  };

  /* ─── storage helpers ─── */
  // Returns { success, error? }. With a library file, the app's local copy (localStorage) is an
  // optional extra: if it fails (e.g. QuotaExceededError) the file is still written and the
  // failure is reported separately. Without a library file, the local copy is the save.
  const savePrompts = async (list, { quiet = false } = {}) => {
    let backupError = null;
    if (autoBackup) {
      try { localStorage.setItem('promptkeeper-prompts', JSON.stringify(list)); }
      catch (err) { backupError = err; }
    }
    if (!(cloudStorage.connected && window.electronAPI?.fs)) {
      // No library file: the local copy is the only place the change can go.
      const error = !autoBackup ? 'No library folder is connected and Auto-backup is off, so this change was not saved anywhere.'
        : backupError ? `Could not save in the app’s storage: ${backupError.message}` : null;
      if (!error) return { success: true };
      if (!quiet) showModal('Not Saved', `${error}\n\nConnect a library folder in Settings → Prompt Storage, or turn on Auto-backup there.`, 'error');
      return { success: false, noStorage: true, error };
    }
    const result = (await savePromptsToStorage(list)) || { success: false, error: 'The prompt library file could not be written.' };
    if (result.success) {
      setCloudStorage(prev => ({ ...prev, lastSync: new Date().toISOString() }));
      if (backupError && !backupWarned.current) {
        backupWarned.current = true;
        showModal('Saved — Local Backup Copy Skipped',
          `Your change was saved to your library file.\n\nThe extra backup copy PromptKeeper keeps in its own app storage could not be updated (${backupError.name}: ${backupError.message}). You can turn off Auto-backup in Settings.`,
          'info');
      }
    } else if (!quiet) {
      // Never report success for a failed write. The file on disk is unchanged.
      showModal('Not Saved to File',
        `${result.error || 'The prompt library file could not be written.'}\n\nYour last saved library on disk is unchanged.`,
        'error');
    }
    return result;
  };

  // Apply a change to the latest prompt list, update state, and persist. Returns { list, result }.
  const commitPrompts = async (updater, opts) => {
    const next = typeof updater === 'function' ? updater(promptsRef.current) : updater;
    promptsRef.current = next;
    setPrompts(next);
    const result = await savePrompts(next, opts);
    return { list: next, result };
  };

  const addActivity = (action, promptTitle, promptId) => {
    if (!activityTracking) return;
    const activity = {
      id: Date.now() + Math.random(),
      action, promptTitle, promptId,
      timestamp: new Date().toISOString()
    };
    const newActivity = [activity, ...recentActivity.slice(0, 49)];
    setRecentActivity(newActivity);
    localStorage.setItem('promptkeeper-activity', JSON.stringify(newActivity));
  };

  /* ─── prompt destination ─── */
  const setPromptDestination = async () => {
    try {
      showModal('Select Prompt Destination',
        'Choose a folder to store your prompts.\n\nTip: Select a cloud storage folder (OneDrive, Google Drive, etc.) to sync across devices!',
        'info');

      const result = await window.electronAPI.fs.selectStorageLocation();
      hideModal();

      if (result && result.success) {
        setCloudStorage({
          connected: true,
          provider:  result.provider,
          lastSync:  new Date().toISOString(),
          autoSync:  true,
          path:      result.path,
          displayPath: result.displayPath
        });
        addActivity('connected', `Set prompt destination: ${result.provider}`, null);
        const isCloud = result.provider !== 'Local Folder';
        showModal('Destination Set!',
          `Your prompts will be saved to:\n${result.displayPath}/PromptKeeper\n\n${isCloud ? '☁️ Cloud Storage Detected: ' + result.provider : '💾 Local Storage'}`,
          'success');
        await loadPromptsFromStorage();
      }
    } catch (error) {
      hideModal();
      showModal('Selection Error', `Failed to select destination: ${error.message}`, 'error');
    }
  };

  const loadPromptsFromStorage = async () => {
    if (!window.electronAPI?.fs) return;
    try {
      const result = await window.electronAPI.fs.loadPrompts();
      if (result.success && result.prompts) {
        const list = result.prompts.map(normalizePrompt);
        setStorageLoadError(null);
        setPrompts(list);
        promptsRef.current = list;
        const activityResult = await window.electronAPI.fs.loadActivity();
        if (activityResult.success && activityResult.activities) {
          setRecentActivity(activityResult.activities);
        }
        return list;
      }
      if (result.locked) {
        setStorageLoadError({ message: result.error, backupAvailable: result.backupAvailable, folderUnavailable: !!result.folderUnavailable });
        showModal(result.folderUnavailable ? 'Library Folder Unavailable' : 'Prompt Library Could Not Be Opened',
          result.folderUnavailable
            ? `${result.error}\n\nPromptKeeper did not switch to another library, and saving is paused. Reconnect the drive or cloud folder and choose Try again, or choose the folder again in Settings → Prompt Storage.`
            : `${result.error}\n\nNothing will be saved over it. ${result.backupAvailable ? 'Open Settings → Prompt Storage to restore the last good backup.' : 'No backup was found; the file has been left as-is.'}`,
          'error');
      }
    } catch (error) {
      console.error('Failed to load from storage:', error);
    }
    return null;
  };

  const restoreFromBackup = async () => {
    const res = await window.electronAPI.fs.restorePromptsBackup();
    if (!res.success) { showModal('Restore Failed', res.error, 'error'); return; }
    const list = await loadPromptsFromStorage();
    if (list) showModal('Library Restored', `Restored ${list.length} prompts from the last good backup. The damaged file was kept beside it.`, 'success');
  };

  const savePromptsToStorage = async (promptList) => {
    if (!window.electronAPI?.fs) return;
    try {
      const result = await window.electronAPI.fs.savePrompts(promptList);
      if (result.success) {
        await window.electronAPI.fs.saveActivity(recentActivity);
      }
      return result;
    } catch (error) {
      console.error('Failed to save to storage:', error);
      return { success: false, error: error.message };
    }
  };

  /* ─── first run ─── */
  const handleFirstRunSetup = async (choice) => {
    try {
      if (choice === 'useDefault') {
        const storageInfo = await window.electronAPI.fs.getStorageInfo();
        setCloudStorage({
          connected: true, provider: 'Local Default',
          lastSync: new Date().toISOString(), autoSync: true, path: storageInfo.location
        });
        addActivity('initialized', 'Started with default local storage', null);
        showModal('Welcome to PromptKeeper Pro!',
          `Your prompts will be saved to:\n${storageInfo.location}\n\n💾 Local Storage\n\nYou can change this location anytime in Settings.`,
          'success');
      } else if (choice === 'selectCustom') {
        await setPromptDestination();
      }
      setShowFirstRunSetup(false);
      setStorageSetupPending(false);
      await loadPromptsFromStorage();
    } catch (error) {
      console.error('First run setup failed:', error);
      showModal('Setup Error', `Failed to complete setup: ${error.message}`, 'error');
    }
  };

  const skipFirstRunSetup = () => {
    setShowFirstRunSetup(false);
    setStorageSetupPending(false);
  };

  const syncToCloud = async () => {
    if (!cloudStorage.connected) {
      showModal('Not Connected', 'Please connect to a cloud storage provider first.', 'warning');
      return;
    }
    try {
      showModal('Syncing...', `Syncing prompts to ${cloudStorage.provider}...`, 'info');
      const result = await savePromptsToStorage(prompts);
      hideModal();
      if (result && result.success) {
        setCloudStorage(prev => ({ ...prev, lastSync: new Date().toISOString() }));
        addActivity('synced', `Synced to ${cloudStorage.provider}`, null);
        showModal('Sync Complete',
          `Data successfully synced to ${cloudStorage.provider}!\n\nLocation: ${cloudStorage.displayPath}/PromptKeeper`,
          'success');
      } else {
        showModal('Sync Failed', result?.error || 'Sync failed. Please try again.', 'error');
      }
    } catch (error) {
      hideModal();
      showModal('Sync Error', `Sync failed: ${error.message}`, 'error');
    }
  };

  const disconnectCloudStorage = () => {
    setCloudStorage({ connected: false, provider: null, lastSync: null, autoSync: false });
    addActivity('disconnected', 'Disconnected from cloud storage', null);
  };

  const showModal = (title, message, type = 'info') => setModal({ show: true, title, message, type });
  const hideModal = () => setModal({ show: false, title: '', message: '', type: 'info' });

  /* ─── FIX 7: collections (all mutations save to file) ─── */
  const createCollection = async () => {
    if (!newCollectionName.trim()) return;
    const newCollection = {
      id: Date.now(), name: newCollectionName.trim(),
      icon: newCollectionIcon, promptIds: [], created: new Date().toISOString()
    };
    const updatedCollections = [...collections, newCollection];
    setCollections(updatedCollections);
    await saveCollections(updatedCollections);
    addActivity('created', `Created collection: ${newCollectionName}`, null);
    setNewCollectionName('');
    setNewCollectionIcon('📁');
    setShowCreateCollection(false);
    showModal('Collection Created', `Successfully created "${newCollectionName}" collection!`, 'success');
  };

  const requestDeleteCollection = (id) => {
    const collection = collections.find(c => c.id === id);
    if (!collection) return;
    setConfirmDelete({ type: 'collection', id, title: collection.name });
  };

  const deleteCollection = async (id) => {
    const collection = collections.find(c => c.id === id);
    if (!collection) return;
    const updatedCollections = collections.filter(c => c.id !== id);
    setCollections(updatedCollections);
    await saveCollections(updatedCollections);
    addActivity('deleted', `Deleted collection: ${collection.name}`, null);
    showModal('Collection Deleted', `"${collection.name}" collection has been deleted.`, 'info');
  };

  const updateCollectionIcon = async (id, icon) => {
    const updatedCollections = collections.map(c => c.id === id ? { ...c, icon } : c);
    setCollections(updatedCollections);
    await saveCollections(updatedCollections);
    setEditingIconId(null);
  };

  const addPromptToCollection = async (promptId, collectionId) => {
    const updatedCollections = collections.map(c =>
      c.id === collectionId ? { ...c, promptIds: [...c.promptIds, promptId] } : c
    );
    setCollections(updatedCollections);
    await saveCollections(updatedCollections);
  };

  const removePromptFromCollection = async (promptId, collectionId) => {
    const updatedCollections = collections.map(c =>
      c.id === collectionId ? { ...c, promptIds: c.promptIds.filter(id => id !== promptId) } : c
    );
    setCollections(updatedCollections);
    await saveCollections(updatedCollections);
  };

  /* ─── export / import ─── */
  const today = () => new Date().toISOString().slice(0, 10);

  const handleExportCSV = () => {
    const csv  = Papa.unparse(csvRows(prompts));
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), {
      href: url, download: `promptkeeper-prompts-${today()}.csv`
    });
    a.click();
    URL.revokeObjectURL(url);
  };

  // Prompt-only JSON: never includes saved response text.
  const handleExportJSON = () => downloadJson(buildPromptExport(promptsRef.current), `promptkeeper-prompts-${today()}.json`);

  const responseCount = prompts.reduce((n, p) => n + (p.responses?.length || 0), 0);
  const handleExportBackup = () => {
    downloadJson(buildBackup(promptsRef.current, collections), `promptkeeper-backup-with-responses-${today()}.json`);
    setConfirmBackup(false);
    addActivity('backed up', `Backup with ${responseCount} saved responses`, null);
  };

  // FIX 3: named helpers for menu IPC dispatch
  const handleImport = () => fileInputRef.current?.click();
  const handleExport = () => {
    if (exportFormat === 'CSV') {
      handleExportCSV();
      return;
    }
    handleExportJSON();
  };

  // Non-destructive import: merge, dedupe, keep existing prompts, collections and responses.
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      let parsed;
      try {
        parsed = parseImport(file.name, reader.result, parseCsv);
      } catch (err) {
        showModal('Import Failed', `Could not read “${file.name}”.\n${err.message}`, 'error');
        return;
      }
      if (parsed.prompts.length === 0) {
        showModal('Import Failed', 'No prompts were found in that file.', 'error');
        return;
      }
      const { prompts: merged, counts, idMap } = mergePrompts(promptsRef.current, parsed.prompts);
      if (counts.added === 0 && counts.responsesMerged === 0 && !parsed.collections) {
        showModal('Nothing New to Import',
          `All ${parsed.prompts.length} prompts are already in your library (${counts.duplicates} duplicates, ${counts.conflicts} id conflicts). Nothing was changed.`, 'info');
        return;
      }
      await commitPrompts(merged);
      let colLine = '';
      if (parsed.collections) {
        const { collections: cols, added } = mergeCollections(collections, parsed.collections, idMap, merged);
        setCollections(cols);
        await saveCollections(cols);
        colLine = `\n• ${added} new collections (existing collections kept and extended)`;
      }
      addActivity('imported', `Imported ${counts.added} prompts`, null);
      showModal('Import Complete',
        `From “${file.name}”:\n• ${counts.added} prompts added\n• ${counts.duplicates} duplicates skipped\n• ${counts.conflicts} id conflicts — your existing version was kept\n• ${counts.responsesMerged} saved responses merged${counts.skipped ? `\n• ${counts.skipped} unreadable rows skipped` : ''}${colLine}\n\nNo existing prompts were changed or removed.`,
        'success');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  /* ─── add/edit prompt (draft is only persisted here) ─── */
  const resetEditor = () => {
    setShowAddPromptModal(false); setEditingId(null);
    setNewTitle(''); setNewPrompt(''); setNewTags('');
    setNewStatus(DEFAULT_STATUS); setNewRisk(DEFAULT_RISK);
    setAiResult(null); setAiError(''); setAiApplied(false);
  };

  const openEditor = (prompt) => {
    setAiResult(null); setAiError(''); setAiApplied(false);
    setNewTitle(prompt?.title ?? ''); setNewPrompt(prompt?.content ?? ''); setNewTags((prompt?.tags ?? []).join(', '));
    setNewStatus(prompt?.status || DEFAULT_STATUS); setNewRisk(prompt?.risk_label || DEFAULT_RISK);
    setEditingId(prompt?.id ?? null);
    setShowAddPromptModal(true);
  };

  // The editor closes and the edit is recorded only after the library write is confirmed.
  // On failure the draft stays open, the in-memory prompt is put back, and Save can be retried.
  const addPrompt = async () => {
    if (!newPrompt.trim() || isLoading) return;
    setIsLoading(true);
    const again = `click ${editingId ? 'Save Changes' : 'Add Prompt'} again`;
    const failed = (msg, noStorage) => showModal(noStorage ? 'Not Saved' : 'Not Saved to File', noStorage
      ? `${msg}\n\nYour draft is still open. Connect a library folder in Settings → Prompt Storage (or turn on Auto-backup there), then ${again}.`
      : `${msg}\n\nYour library file is unchanged and your draft is still open. Fix the problem (Settings → Prompt Storage shows the folder in use), then ${again}.`,
      'error');
    try {
      const fields = {
        content: newPrompt.trim(),
        tags: newTags.split(',').map(t => t.trim()).filter(Boolean),
        status: newStatus, risk_label: newRisk,
        updated_at: new Date().toISOString()
      };
      const id = editingId ?? globalThis.crypto.randomUUID();
      const before = editingId ? promptsRef.current.find(p => p.id === editingId) : null;
      // Edits keep every other field, including saved responses and their snapshots.
      const { list, result } = await commitPrompts(prev => editingId
        ? prev.map(p => p.id === editingId ? { ...p, ...fields, title: newTitle.trim() || p.title } : p)
        : [normalizePrompt({ id, ...fields, title: newTitle.trim() || 'Untitled Prompt', isFavorite: false,
            created_at: fields.updated_at, responses: [] }), ...prev], { quiet: true });
      if (!result.success) {
        // Undo only the edited fields (a response saved meanwhile is kept), or drop the new prompt.
        const undo = promptsRef.current.flatMap(p => p.id !== id ? [p] : before
          ? [{ ...p, title: before.title, content: before.content, tags: before.tags, status: before.status,
               risk_label: before.risk_label, updated_at: before.updated_at }]
          : []);
        promptsRef.current = undo;
        setPrompts(undo);
        failed(result.error || 'The prompt library file could not be written.', result.noStorage);
        return;
      }
      const saved = list.find(p => p.id === id);
      if (saved) addActivity(editingId ? 'edited' : 'created', saved.title, saved.id);
      resetEditor();
    } catch (err) {
      failed(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const deletePrompt = async (id) => {
    await commitPrompts(prev => prev.filter(p => p.id !== id));
  };

  const requestDeletePrompt = (id) => {
    const prompt = prompts.find(p => p.id === id);
    if (!prompt) return;
    setConfirmDelete({ type: 'prompt', id, title: prompt.title });
  };

  const confirmDeleteItem = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'prompt') {
      await deletePrompt(confirmDelete.id);
      addActivity('deleted', confirmDelete.title, confirmDelete.id);
    }
    if (confirmDelete.type === 'collection') {
      await deleteCollection(confirmDelete.id);
    }
    if (confirmDelete.type === 'response') {
      const { promptId, id } = confirmDelete;
      await commitPrompts(prev => prev.map(p => p.id === promptId
        ? { ...p, responses: (p.responses ?? []).filter(r => r.id !== id) } : p));
      setCompareIds(ids => ids.filter(x => x !== id));
    }
    setConfirmDelete(null);
  };

  const copyToClipboard = async (text, promptTitle, promptId) => {
    try {
      await navigator.clipboard.writeText(text);
      addActivity('copied', promptTitle, promptId);
      if (showCopyConfirm) {
        showModal('Copied', `"${promptTitle}" copied to clipboard.`, 'success');
      }
    } catch {}
  };

  const copyText = async (text, what = 'Text') => {
    try { await navigator.clipboard.writeText(text); showModal('Copied', `${what} copied to clipboard.`, 'success'); }
    catch { showModal('Copy Failed', 'Unable to copy to the clipboard.', 'error'); }
  };

  const toggleFavorite = async (id) => {
    const { list } = await commitPrompts(prev => prev.map(p => p.id === id ? { ...p, isFavorite: !p.isFavorite } : p));
    const toggled = list.find(p => p.id === id);
    if (toggled) addActivity(toggled.isFavorite ? 'favorited' : 'unfavorited', toggled.title, toggled.id);
  };

  const filteredPrompts = filterPrompts(prompts, {
    query: searchQuery, favoritesOnly: showOnlyFavorites, status: statusFilter, risk: riskFilter
  });

  /* ─── AI provider (BYOK, main process) ─── */
  const aiApi = window.electronAPI?.ai;
  const refreshAiStatus = async () => {
    if (!aiApi) return;
    const r = await aiApi.status();
    if (r.ok) { setAiStatus(r.data); setAiModelInput(r.data.model); }
  };
  useEffect(() => { refreshAiStatus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const aiReady = !!aiStatus?.ready;
  const aiCall = async (fn) => {
    const r = await fn();
    if (r.ok) { setAiStatus(r.data); setAiModelInput(r.data.model); return true; }
    showModal('AI Settings', r.message, 'error');
    return false;
  };
  const saveAiKey = async () => {
    if (await aiCall(() => aiApi.setKey(aiStatus.provider, aiKeyInput))) {
      setAiKeyInput('');
      showModal('API Key Saved', `Your ${aiStatus.providerLabel} key is encrypted with ${SECURE_STORE_NAME} on this device. It is not stored in your prompt folder, exports or backups.`, 'success');
    }
  };
  const toggleAiEnabled = async (on) => {
    if (on && !aiStatus?.consentAt) { setShowAiConsent(true); return; }
    await aiCall(() => aiApi.saveSettings({ enabled: on }));
  };

  /* ─── AI Coach (editor) ─── */
  const runAiCoach = async (action) => {
    if (!newPrompt.trim() || !aiReady) return;
    setAiLoading(action); setAiError(''); setAiResult(null); setAiApplied(false);
    const r = await aiApi.coach(action, {
      title: newTitle, content: newPrompt, tags: newTags.split(',').map(t => t.trim()).filter(Boolean)
    });
    setAiLoading(null);
    if (r.ok) { setAiResult(r.data); addActivity('ai-coached', `AI Coach: ${action}`, editingId); }
    else setAiError(r.message);
  };

  // Apply changes the editor draft only. Saving stays a separate, explicit action.
  const applyToDraft = ({ title, content, tags }) => {
    if (title) setNewTitle(title);
    if (content) setNewPrompt(content);
    if (Array.isArray(tags) && tags.length) setNewTags(tags.join(', '));
    setAiApplied(true);
  };

  /* ─── saved responses / test bench ─── */
  const responsesPrompt = prompts.find(p => p.id === responsesPromptId) || null;
  const openResponses = (prompt) => {
    setResponsesPromptId(prompt.id);
    setResponseDraft({ source: '', model: '', notes: '', content: '' });
    setRunText(prompt.content);
    setCompareIds([]);
  };

  const saveManualResponse = async () => {
    const prompt = promptsRef.current.find(p => p.id === responsesPromptId);
    if (!prompt || !responseDraft.source.trim() || !responseDraft.content.trim()) return;
    const rec = makeResponse({ kind: 'manual', source: responseDraft.source, model: responseDraft.model,
      notes: responseDraft.notes, content: responseDraft.content, snapshot: { title: prompt.title, content: prompt.content } });
    await commitPrompts(prev => prev.map(p => p.id === prompt.id ? { ...p, responses: [...(p.responses ?? []), rec] } : p));
    setResponseDraft({ source: responseDraft.source, model: responseDraft.model, notes: '', content: '' });
    addActivity('saved response', prompt.title, prompt.id);
  };

  // The record keeps the exact text sent, so later edits to the prompt never change it.
  const runPrompt = async (promptId, text) => {
    const start = promptsRef.current.find(p => p.id === promptId);
    if (!start || !text.trim() || !aiReady) return;
    setRunningIds(r => ({ ...r, [promptId]: true }));
    const r = await aiApi.run({ content: text });
    setRunningIds(r => { const next = { ...r }; delete next[promptId]; return next; });
    if (!r.ok) { showModal('Run Failed', r.message, 'error'); return; }
    if (!promptsRef.current.some(p => p.id === promptId)) {
      showModal('Prompt Was Deleted', 'The answer arrived after the prompt was deleted, so it was not saved.', 'warning');
      return;
    }
    const rec = makeResponse({ kind: 'run', source: r.data.providerLabel, provider: r.data.provider, model: r.data.model,
      content: r.data.text, snapshot: { title: start.title, content: r.data.sent } });
    rec.duration_ms = r.data.duration_ms;
    await commitPrompts(prev => prev.map(p => p.id === promptId ? { ...p, responses: [...(p.responses ?? []), rec] } : p));
    addActivity('ran', start.title, promptId);
  };

  const toggleCompare = (id) => setCompareIds(ids =>
    ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id].slice(-2));

  /* ─── FIX 6: analytics computed values ─── */
  const usageCounts = {};
  recentActivity.forEach(a => {
    if (a.action === 'copied' && a.promptId) {
      usageCounts[a.promptId] = (usageCounts[a.promptId] || 0) + 1;
    }
  });
  const topPrompts = [...prompts]
    .map(p => ({ ...p, uses: usageCounts[p.id] || 0 }))
    .sort((a, b) => b.uses - a.uses)
    .slice(0, 5);
  const maxUses = topPrompts[0]?.uses || 1;

  const tagCounts = {};
  prompts.forEach(p => (p.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; }));
  const popularTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag]) => tag);

  // bar chart: last 12 days of activity
  const last12Days = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (11 - i));
    return d.toISOString().slice(0, 10);
  });
  const dailyCounts = {};
  recentActivity.forEach(a => {
    const day = a.timestamp?.slice(0, 10);
    if (day) dailyCounts[day] = (dailyCounts[day] || 0) + 1;
  });
  const barData = last12Days.map(day => dailyCounts[day] || 0);
  const maxBar  = Math.max(...barData, 1);

  const isCloudFolder = cloudStorage.connected && !['Local Default', 'Local Folder'].includes(cloudStorage.provider);
  const compareResponses = (responsesPrompt?.responses ?? []).filter(r => compareIds.includes(r.id));
  const fmtTime = (iso) => { try { return new Date(iso).toLocaleString(); } catch { return iso; } };

  /* ─── sidebar nav items ─── */
  const TABS = [
    { id: 'dashboard',   icon: '📊', label: 'Dashboard'   },
    { id: 'prompts',     icon: '📝', label: 'Prompts'     },
    { id: 'collections', icon: '📁', label: 'Collections' },
    { id: 'analytics',   icon: '📈', label: 'Analytics'   },
    { id: 'settings',    icon: '⚙️', label: 'Settings'    }
  ];

  /* ============================================================
     RENDER
     ============================================================ */
  return (
    <div className="App app-shell">

      {/* ── Title bar ── */}
      <header className="app-titlebar">
        <div className="titlebar-brand">
          <span className="titlebar-name">PromptKeeper Pro</span>
        </div>
        <div className="titlebar-actions">
          <ThemeToggle />
        </div>
      </header>

      {/* ── Body: sidebar + content ── */}
      <div className="app-layout">

        {/* ── Sidebar ── */}
        <aside className="app-sidebar">
          <div className="sidebar-logo">
            <img
              src={logoUrl}
              alt="PromptKeeper Pro"
              className="sidebar-icon"
              onError={e => { e.target.style.display = 'none'; }}
            />
            <div className="sidebar-logo-text">
              <div className="sidebar-app-name">PromptKeeper</div>
              <div className="sidebar-app-badge">PRO</div>
            </div>
          </div>

          <nav className="sidebar-nav">
            {TABS.map(({ id, icon, label }) => (
              <button
                key={id}
                className={`sidebar-nav-item ${currentView === id ? 'active' : ''}`}
                onClick={() => setCurrentView(id)}
              >
                <span className="sidebar-nav-icon">{icon}</span>
                <span className="sidebar-nav-label">{label}</span>
                {currentView === id && <span className="sidebar-nav-dot" />}
              </button>
            ))}
          </nav>

          <div className="sidebar-footer">
            <div className="sidebar-storage-label">Storage</div>
            <div className="sidebar-storage-status">
              {cloudStorage.connected
                ? <><span className="storage-dot connected" />
                    <span className="storage-text">{cloudStorage.provider}</span></>
                : <><span className="storage-dot" />
                    <span className="storage-text">Not configured</span></>}
            </div>
          </div>
        </aside>

        {/* ── Main content ── */}
        <main className="main-content">

          {/* Storage Warning Banner */}
          {window.electronAPI?.fs && !cloudStorage.connected && !storageSetupPending && !showFirstRunSetup && (
            <div className="storage-warning-banner">
              <div className="warning-content">
                <span className="warning-icon">⚠️</span>
                <span className="warning-text">
                  Your prompts are only stored in browser memory.&nbsp;
                  <button className="warning-link" onClick={() => setCurrentView('settings')}>
                    Set up file storage
                  </button>
                </span>
              </div>
            </div>
          )}

          {/* ── Dashboard ── */}
          {currentView === 'dashboard' && (
            <div className="tab-content dashboard-section">
              <div className="dashboard-inner">
              <div className="tab-header">
                <h2 className="tab-title">Dashboard</h2>
                <p className="tab-subtitle">Your prompt activity at a glance</p>
              </div>

              {/* Differentiated stat cards */}
              <div className="stats-grid">
                <div className="stat-card stat-card-prompts">
                  <div className="stat-card-top">
                    <div className="stat-icon stat-icon-accent">📝</div>
                    <span className="stat-trend stat-trend-accent">
                      +{recentActivity.filter(a => a.action === 'created').length} created
                    </span>
                  </div>
                  <div className="stat-number">{prompts.length}</div>
                  <div className="stat-label">Total Prompts</div>
                </div>

                <div className="stat-card stat-card-favorites">
                  <div className="stat-card-top">
                    <div className="stat-icon stat-icon-amber">⭐</div>
                    <span className="stat-trend stat-trend-amber">
                      {prompts.filter(p => p.isFavorite).length > 0
                        ? `${prompts.filter(p => p.isFavorite).length} saved`
                        : 'None yet'}
                    </span>
                  </div>
                  <div className="stat-number">{prompts.filter(p => p.isFavorite).length}</div>
                  <div className="stat-label">Favorites</div>
                </div>

                <div className="stat-card stat-card-uses">
                  <div className="stat-card-top">
                    <div className="stat-icon stat-icon-green">📋</div>
                    <span className="stat-trend stat-trend-green">
                      +{recentActivity.filter(a => a.action === 'copied').length} copies
                    </span>
                  </div>
                  <div className="stat-number">{recentActivity.filter(a => a.action === 'copied').length}</div>
                  <div className="stat-label">Total Uses</div>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="recent-activity">
                <h3>🕒 Recent Activity</h3>
                {recentActivity.length === 0 ? (
                  <div className="no-activity">
                    <p>No recent activity. Start creating and using prompts!</p>
                  </div>
                ) : (
                  <div className="activity-list">
                    {recentActivity.slice(0, 10).map(activity => (
                      <div key={activity.id} className="activity-item">
                        <div className="activity-icon">
                          {activity.action === 'created'    && '✨'}
                          {activity.action === 'edited'     && '✏️'}
                          {activity.action === 'copied'     && '📋'}
                          {activity.action === 'favorited'  && '⭐'}
                          {activity.action === 'unfavorited'&& '☆'}
                        </div>
                        <div className="activity-content">
                          <div className="activity-text">
                            {activity.action.charAt(0).toUpperCase() + activity.action.slice(1)}&nbsp;
                            &ldquo;{activity.promptTitle}&rdquo;
                          </div>
                          <div className="activity-time">{new Date(activity.timestamp).toLocaleString()}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick Favorites */}
              {prompts.filter(p => p.isFavorite).length > 0 && (
                <div className="quick-favorites">
                  <h3>⭐ Quick Access — Favorites</h3>
                  <div className="favorites-grid">
                    {prompts.filter(p => p.isFavorite).slice(0, 6).map(prompt => (
                      <div key={prompt.id} className="favorite-card">
                        <div className="favorite-title">{prompt.title}</div>
                        <div className="favorite-preview">
                          {prompt.content.slice(0, 100)}{prompt.content.length > 100 ? '…' : ''}
                        </div>
                        <button className="favorite-copy-btn"
                          onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}>
                          📋 Copy
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              </div>{/* end dashboard-inner */}
            </div>
          )}

          {/* ── Prompts ── */}
          {currentView === 'prompts' && (
            <div className="tab-content prompts-section">
              <div className="tab-header prompts-header">
                <div>
                  <h2 className="tab-title">Prompts</h2>
                  <p className="tab-subtitle">{prompts.length} prompt{prompts.length !== 1 ? 's' : ''}</p>
                </div>
                <div className="prompts-toolbar">
                  <button className="toolbar-btn" onClick={handleImport}>📥 Import</button>
                  <button className="toolbar-btn" onClick={handleExportJSON} disabled={prompts.length === 0}>
                    📤 Export JSON
                  </button>
                  <button className="toolbar-btn" onClick={handleExportCSV} disabled={prompts.length === 0}>
                    📊 Export CSV
                  </button>
                  <button className="toolbar-btn" onClick={() => setConfirmBackup(true)} disabled={prompts.length === 0}
                    title="Prompts, collections and the full text of saved responses">
                    🗄️ Backup (with responses)
                  </button>
                  <input type="file" accept=".json,application/json,.csv,text/csv"
                    ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />
                </div>
              </div>

              {/* Search — first element in prompts section */}
              <div className="prompt-search">
                <input
                  type="text"
                  value={searchQuery}
                  placeholder="🔍 Search prompts by text or tag…"
                  onChange={e => setSearchQuery(e.target.value)}
                  className="prompt-search-input"
                />
                <div className="filter-controls">
                  <label className="favorites-filter">
                    <input type="checkbox" checked={showOnlyFavorites}
                      onChange={e => setShowOnlyFavorites(e.target.checked)} />
                    <span className="filter-label">
                      ⭐ Show only favorites ({prompts.filter(p => p.isFavorite).length})
                    </span>
                  </label>
                  <label className="org-filter">
                    <span className="filter-label">Status</span>
                    <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Filter by status">
                      <option value="all">All</option>
                      {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </label>
                  <label className="org-filter">
                    <span className="filter-label">Sensitivity</span>
                    <select value={riskFilter} onChange={e => setRiskFilter(e.target.value)} aria-label="Filter by sensitivity">
                      <option value="all">All</option>
                      {RISK_LABELS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {/* Prompt list with hover actions */}
              <div className="prompts-list">
                {filteredPrompts.length === 0 ? (
                  <div className="no-prompts">
                    <div className="no-prompts-icon">📝</div>
                    <h3>{prompts.length === 0 ? 'No prompts yet' : 'No prompts match your filters'}</h3>
                    <p>
                      {prompts.length === 0
                        ? 'Click New Prompt or the + button to add your first prompt.'
                        : 'Clear search, favorite, status or sensitivity filters to see more prompts.'}
                    </p>
                    {prompts.length === 0 && (
                      <button className="create-btn" onClick={() => openEditor(null)}>
                        New Prompt
                      </button>
                    )}
                  </div>
                ) : (
                  filteredPrompts.map(prompt => (
                    <div key={prompt.id} className="prompt-card"
                      onMouseEnter={() => setHoveredPromptId(prompt.id)}
                      onMouseLeave={() => setHoveredPromptId(null)}>
                      <div className="prompt-header">
                        <h3 className="prompt-title">{prompt.title}</h3>
                        <div className={`prompt-actions visible${hoveredPromptId === prompt.id ? ' active-row' : ''}`}>
                          <button onClick={() => toggleFavorite(prompt.id)}
                            className={`action-button favorite-button${prompt.isFavorite ? ' favorited' : ''}`}
                            title={prompt.isFavorite ? 'Remove from favorites' : 'Add to favorites'}>
                            {prompt.isFavorite ? '⭐' : '☆'}
                          </button>
                          <button onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}
                            className="action-button copy-button" title="Copy to clipboard">📋</button>

                          {/* Collection dropdown */}
                          <div className="collection-dropdown">
                            <button className="action-button collection-button" title="Add to collection"
                              onClick={e => {
                                e.stopPropagation();
                                setOpenCollectionDropdown(openCollectionDropdown === prompt.id ? null : prompt.id);
                              }}>📁</button>
                            {openCollectionDropdown === prompt.id && (
                              <div className="collection-menu">
                                <div className="collection-menu-header">Add to Collection</div>
                                {collections.length === 0 ? (
                                  <div className="no-collections">
                                    <span>No collections yet</span>
                                    <button className="create-collection-quick"
                                      onClick={() => { setCurrentView('collections'); setOpenCollectionDropdown(null); }}>
                                      Create Collection
                                    </button>
                                  </div>
                                ) : (
                                  collections.map(collection => (
                                    <button key={collection.id}
                                      className={`collection-menu-item${collection.promptIds.includes(prompt.id) ? ' in-collection' : ''}`}
                                      onClick={async e => {
                                        e.stopPropagation();
                                        if (collection.promptIds.includes(prompt.id)) {
                                          await removePromptFromCollection(prompt.id, collection.id);
                                          addActivity('removed', `Removed "${prompt.title}" from ${collection.name}`, prompt.id);
                                        } else {
                                          await addPromptToCollection(prompt.id, collection.id);
                                          addActivity('added', `Added "${prompt.title}" to ${collection.name}`, prompt.id);
                                        }
                                        setOpenCollectionDropdown(null);
                                      }}>
                                      <span className="collection-item-icon">{collection.icon}</span>
                                      <span className="collection-item-name">{collection.name}</span>
                                      {collection.promptIds.includes(prompt.id) && <span className="collection-check">✓</span>}
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>

                          <button onClick={() => openResponses(prompt)}
                            className="action-button responses-button"
                            title="Saved responses and test runs" aria-label={`Saved responses for ${prompt.title}`}>
                            💬{prompt.responses?.length ? <span className="action-count">{prompt.responses.length}</span> : null}
                          </button>
                          <button onClick={() => openEditor(prompt)}
                            className="action-button edit-button" title="Edit prompt">✏️</button>
                          <button onClick={() => requestDeletePrompt(prompt.id)}
                            className="action-button delete-button" title="Delete prompt">🗑️</button>
                        </div>
                      </div>

                      <div className="prompt-org-badges">
                        <span className={`org-badge status-${prompt.status || DEFAULT_STATUS}`}>{labelOf(STATUSES, prompt.status || DEFAULT_STATUS)}</span>
                        <span className={`org-badge risk-${prompt.risk_label || DEFAULT_RISK}`}>{labelOf(RISK_LABELS, prompt.risk_label || DEFAULT_RISK)}</span>
                        {runningIds[prompt.id] && <span className="org-badge running">Running…</span>}
                      </div>

                      <div className="prompt-content">{prompt.content}</div>

                      {prompt.tags?.length > 0 && (
                        <div className="prompt-tags">
                          {prompt.tags.map(tag => <span key={tag} className="tag-chip">{tag}</span>)}
                        </div>
                      )}

                      {(() => {
                        const promptCollections = collections.filter(c => c.promptIds.includes(prompt.id));
                        return promptCollections.length > 0 && (
                          <div className="prompt-collections">
                            <span className="collections-label">In collections:</span>
                            {promptCollections.map(c => (
                              <span key={c.id} className="collection-badge">{c.icon} {c.name}</span>
                            ))}
                          </div>
                        );
                      })()}

                      <div className="prompt-meta">Created: {new Date(prompt.created_at).toLocaleString()}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ── Collections ── */}
          {currentView === 'collections' && (
            <div className="tab-content collections-section">
              <div className="tab-header">
                <h2 className="tab-title">Collections</h2>
                <p className="tab-subtitle">Organize your prompts into collections for better management.</p>
              </div>

              <div className="collections-grid">
                <div className="collection-card new-collection" onClick={() => setShowCreateCollection(true)}>
                  <div className="collection-icon">➕</div>
                  <h3>Create New Collection</h3>
                  <p>Group related prompts together</p>
                </div>
                {collections.map(collection => (
                  <div key={collection.id} className="collection-card" onClick={() => { setEditingIconId(null); setSelectedCollection(collection); }}>
                    <div className="collection-header">
                      <div className="collection-icon-wrapper" onClick={e => { e.stopPropagation(); setEditingIconId(editingIconId === collection.id ? null : collection.id); }}>
                        <span className="collection-icon">{collection.icon}</span>
                        <span className="collection-icon-edit-hint">✏️</span>
                        {editingIconId === collection.id && (
                          <div className="icon-picker-popover" onClick={e => e.stopPropagation()}>
                            <div className="icon-picker-label">Pick an icon</div>
                            <div className="icon-picker-grid">
                              {['📁','💼','✨','📚','🎨','⚙️','🚀','🔥','📝','🧠','💡','🔬','🎯','📊','🗂️','⭐'].map(icon => (
                                <button key={icon}
                                  className={`icon-option${collection.icon === icon ? ' selected' : ''}`}
                                  onClick={() => updateCollectionIcon(collection.id, icon)}>{icon}</button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      <button className="delete-collection-btn"
                        onClick={e => { e.stopPropagation(); requestDeleteCollection(collection.id); }}
                        title="Delete collection">🗑️</button>
                    </div>
                    <h3>{collection.name}</h3>
                    <p>{collection.promptIds.length} prompt{collection.promptIds.length !== 1 ? 's' : ''}</p>
                    <div className="collection-prompts">
                      {collection.promptIds.slice(0, 3).map(promptId => {
                        const p = prompts.find(p => p.id === promptId);
                        return p ? (
                          <div key={promptId} className="collection-prompt-preview">{p.title}</div>
                        ) : null;
                      })}
                      {collection.promptIds.length > 3 && (
                        <div className="collection-more">+{collection.promptIds.length - 3} more</div>
                      )}
                    </div>
                    <div className="collection-footer"><small>Click to view all prompts</small></div>
                  </div>
                ))}
              </div>

              {showCreateCollection && (
                <div className="create-collection-modal">
                  <div className="modal-content">
                    <h3>Create New Collection</h3>
                    <div className="collection-form">
                      <div className="form-group">
                        <label>Collection Name</label>
                        <input type="text" value={newCollectionName}
                          onChange={e => setNewCollectionName(e.target.value)}
                          placeholder="Enter collection name" className="collection-name-input" />
                      </div>
                      <div className="form-group">
                        <label>Icon</label>
                        <div className="icon-selector">
                          {['📁','💼','✨','📚','🎨','⚙️','🚀','🔥'].map(icon => (
                            <button key={icon}
                              className={`icon-option${newCollectionIcon === icon ? ' selected' : ''}`}
                              onClick={() => setNewCollectionIcon(icon)}>{icon}</button>
                          ))}
                        </div>
                      </div>
                      <div className="form-actions">
                        <button className="create-btn" onClick={createCollection} disabled={!newCollectionName.trim()}>
                          Create Collection
                        </button>
                        <button className="cancel-btn" onClick={() => {
                          setShowCreateCollection(false);
                          setNewCollectionName(''); setNewCollectionIcon('📁');
                        }}>Cancel</button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedCollection && (
                <div className="collection-view-modal">
                  <div className="modal-content">
                    <div className="collection-view-header">
                      <h3><span className="collection-icon">{selectedCollection.icon}</span>{selectedCollection.name}</h3>
                      <button className="close-btn" onClick={() => setSelectedCollection(null)}>✕</button>
                    </div>
                    <p className="collection-description">
                      {selectedCollection.promptIds.length} prompt{selectedCollection.promptIds.length !== 1 ? 's' : ''} in this collection
                    </p>
                    <div className="collection-prompts-list">
                      {selectedCollection.promptIds.length === 0 ? (
                        <div className="empty-collection">
                          <p>No prompts in this collection yet.</p>
                          <p>Use the 📁 button on any prompt to add it here!</p>
                        </div>
                      ) : (
                        selectedCollection.promptIds.map(promptId => {
                          const prompt = prompts.find(p => p.id === promptId);
                          return prompt ? (
                            <div key={promptId} className="collection-prompt-item">
                              <div className="prompt-item-header">
                                <h4>{prompt.title}</h4>
                                <button className="remove-from-collection-btn"
                                  onClick={async () => {
                                    await removePromptFromCollection(prompt.id, selectedCollection.id);
                                    setSelectedCollection({
                                      ...selectedCollection,
                                      promptIds: selectedCollection.promptIds.filter(id => id !== prompt.id)
                                    });
                                  }} title="Remove from collection">✕</button>
                              </div>
                              <div className="prompt-item-content">
                                {prompt.content.slice(0, 200)}{prompt.content.length > 200 ? '…' : ''}
                              </div>
                              <div className="prompt-item-actions">
                                <button className="copy-prompt-btn"
                                  onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}>
                                  📋 Copy
                                </button>
                              </div>
                            </div>
                          ) : null;
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Analytics (FIX 6: real computed data) ── */}
          {currentView === 'analytics' && (
            <div className="tab-content analytics-section">
              <div className="tab-header">
                <h2 className="tab-title">Analytics</h2>
                <p className="tab-subtitle">Track your prompt usage and discover insights.</p>
              </div>

              <div className="analytics-grid">
                {/* Most Used */}
                <div className="analytics-card">
                  <h3>🔥 Most Used Prompts</h3>
                  {topPrompts.length === 0 ? (
                    <p style={{ color: 'var(--text-subtle)', fontSize: '0.9rem' }}>
                      Copy prompts to see usage data here.
                    </p>
                  ) : (
                    <div className="analytics-list">
                      {topPrompts.map(prompt => (
                        <div key={prompt.id}>
                          <div className="analytics-item">
                            <span className="prompt-name">{prompt.title}</span>
                            <span className="usage-count">{prompt.uses} use{prompt.uses !== 1 ? 's' : ''}</span>
                          </div>
                          <div className="usage-bar-track">
                            <div className="usage-bar-fill"
                              style={{ width: `${(prompt.uses / maxUses) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Usage Over Time — div-based bar chart */}
                <div className="analytics-card">
                  <h3>📅 Usage Over Time</h3>
                  <div className="bar-chart">
                    {barData.map((v, i) => (
                      <div key={i} className="bar-column">
                        <div className="bar-fill"
                          style={{ height: `${(v / maxBar) * 100}%`,
                            background: i === 11 ? 'linear-gradient(to top, var(--accent-start), var(--accent-end))' : 'var(--accent-tint)' }} />
                      </div>
                    ))}
                  </div>
                  <div className="bar-chart-labels">
                    <span>30 days ago</span>
                    <span>Today</span>
                  </div>
                </div>

                {/* Popular Tags */}
                <div className="analytics-card">
                  <h3>🏷️ Popular Tags</h3>
                  {popularTags.length === 0 ? (
                    <p style={{ color: 'var(--text-subtle)', fontSize: '0.9rem' }}>
                      Add tags to your prompts to see them here.
                    </p>
                  ) : (
                    <div className="tag-cloud">
                      {popularTags.map((tag, i) => (
                        <span key={tag} className="tag-item"
                          style={{ fontWeight: i < 3 ? 700 : 400,
                            background: i < 3
                              ? 'linear-gradient(135deg, var(--accent-start), var(--accent-end))'
                              : 'rgba(102,126,234,0.15)',
                            color: i < 3 ? '#fff' : 'var(--accent-start)' }}>
                          {tag}
                          <span style={{ marginLeft: 4, opacity: 0.7, fontSize: '0.8em' }}>
                            {tagCounts[tag]}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick Stats */}
                <div className="analytics-card">
                  <h3>⚡ Quick Stats</h3>
                  <div className="analytics-list">
                    {[
                      { label: 'Total prompts',      value: prompts.length },
                      { label: 'Favorited',           value: `${prompts.filter(p => p.isFavorite).length} prompts` },
                      { label: 'Collections',         value: collections.length },
                      { label: 'Total copy actions',  value: recentActivity.filter(a => a.action === 'copied').length },
                    ].map(({ label, value }) => (
                      <div key={label} className="analytics-item">
                        <span className="prompt-name">{label}</span>
                        <span className="usage-count">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Settings (FIX 9: wired controls + section grouping) ── */}
          {currentView === 'settings' && (
            <div className="tab-content settings-section">
              <div className="tab-header">
                <h2 className="tab-title">Settings</h2>
                <p className="tab-subtitle">Customize your PromptKeeper experience.</p>
              </div>

              <div className="settings-groups">
                {/* Appearance */}
                <div className="settings-group">
                  <div className="settings-group-title">
                    <span className="settings-group-icon">🎨</span> Appearance
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Theme</div>
                      <div className="setting-sublabel">Choose your preferred color scheme</div>
                    </div>
                    <div className="theme-options">
                      {[['auto','🌗 Auto'],['light','☀️ Light'],['dark','🌙 Dark']].map(([id, label]) => (
                        <button key={id} className={`theme-btn${theme === id ? ' active' : ''}`}
                          onClick={() => setTheme(id)}>{label}</button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Prompt Storage */}
                <div className="settings-group">
                  <div className="settings-group-title">
                    <span className="settings-group-icon">📁</span> Prompt Storage
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Status</div>
                      <div className="setting-sublabel">Where your prompts are saved</div>
                    </div>
                    <span className={`status-badge${cloudStorage.connected && !storageLoadError ? ' connected' : ' disconnected'}`}>
                      {!cloudStorage.connected ? '❌ Not Connected' : storageLoadError ? '⚠️ Saving paused' : `✅ Connected to ${cloudStorage.provider}`}
                    </span>
                  </div>

                  {storageLoadError && (
                    <div className="setting-row storage-error-row" role="alert">
                      <div className="setting-row-label">
                        <div className="setting-label">⚠️ {storageLoadError.folderUnavailable ? 'Library folder could not be opened' : 'Library file could not be opened'}</div>
                        <div className="setting-sublabel">{storageLoadError.message} Saving is paused so nothing overwrites it.</div>
                      </div>
                      {storageLoadError.folderUnavailable
                        ? <span className="storage-error-actions">
                            <button className="destination-btn" onClick={loadPromptsFromStorage}>Try again</button>
                            <button className="destination-btn" onClick={setPromptDestination}>Choose folder again</button>
                          </span>
                        : storageLoadError.backupAvailable
                        ? <button className="destination-btn" onClick={restoreFromBackup}>Restore last good backup</button>
                        : <span className="setting-sublabel">No backup found</span>}
                    </div>
                  )}
                  {cloudStorage.connected && (
                    <div className="setting-row">
                      <div className="setting-row-label">
                        <div className="setting-label">Saved responses</div>
                        <div className="setting-sublabel">
                          Stored with your prompts in <code>{cloudStorage.path}/prompts.json</code>.
                          {isCloudFolder && ' This folder syncs to cloud storage, so saved response text syncs too.'}
                          {' '}API keys are never stored here.
                        </div>
                      </div>
                    </div>
                  )}

                  {!cloudStorage.connected ? (
                    <div className="setting-row">
                      <div className="setting-row-label">
                        <div className="setting-label">Storage location</div>
                        <div className="setting-sublabel">Select any local or cloud folder</div>
                      </div>
                      <button className="destination-btn" onClick={setPromptDestination}>
                        📁 Set Prompt Destination
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">Last synced</div>
                        </div>
                        <span className="sync-time">
                          {cloudStorage.lastSync ? new Date(cloudStorage.lastSync).toLocaleString() : 'Never'}
                        </span>
                      </div>
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">Auto sync</div>
                        </div>
                        <input type="checkbox" checked={cloudStorage.autoSync}
                          onChange={e => setCloudStorage(prev => ({ ...prev, autoSync: e.target.checked }))} />
                      </div>
                      <div className="setting-row">
                        <div className="setting-row-label" />
                        <div className="cloud-actions">
                          <button className="sync-btn" onClick={syncToCloud}>🔄 Sync Now</button>
                          <button className="disconnect-btn" onClick={disconnectCloudStorage}>🔌 Disconnect</button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* AI Provider (BYOK) */}
                <div className="settings-group">
                  <div className="settings-group-title">
                    <span className="settings-group-icon">🧠</span> AI Provider
                  </div>
                  {!aiStatus ? (
                    <div className="setting-row"><div className="setting-sublabel">AI features need the PromptKeeper desktop app.</div></div>
                  ) : (
                    <>
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">Use AI features</div>
                          <div className="setting-sublabel">{aiStatus.message}</div>
                        </div>
                        <input type="checkbox" aria-label="Use AI features" checked={aiStatus.enabled}
                          disabled={!aiStatus.encryptionAvailable && !aiStatus.enabled}
                          onChange={e => toggleAiEnabled(e.target.checked)} />
                      </div>
                      {!aiStatus.encryptionAvailable && (
                        <div className="setting-row storage-error-row" role="alert">
                          <div className="setting-sublabel">
                            Secure key storage ({SECURE_STORE_NAME}) is not available on this device, so API keys cannot be saved and AI stays off.
                          </div>
                        </div>
                      )}
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">Provider</div>
                          <div className="setting-sublabel">Bring your own API key</div>
                        </div>
                        <select value={aiStatus.provider} aria-label="AI provider"
                          onChange={e => aiCall(() => aiApi.saveSettings({ provider: e.target.value }))}>
                          {Object.entries(aiStatus.providers).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
                        </select>
                      </div>
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">Model</div>
                          <div className="setting-sublabel">Pick a suggestion or type any model id your key can use</div>
                        </div>
                        <div className="ai-inline-form">
                          <input list="pk-model-options" value={aiModelInput} aria-label="Model"
                            onChange={e => setAiModelInput(e.target.value)} />
                          <datalist id="pk-model-options">
                            {aiStatus.providers[aiStatus.provider].models.map(m => <option key={m} value={m} />)}
                          </datalist>
                          <button className="toolbar-btn" disabled={!aiModelInput.trim() || aiModelInput === aiStatus.model}
                            onClick={() => aiCall(() => aiApi.saveSettings({ model: aiModelInput }))}>Save</button>
                        </div>
                      </div>
                      <div className="setting-row">
                        <div className="setting-row-label">
                          <div className="setting-label">{aiStatus.providerLabel} API key</div>
                          <div className="setting-sublabel">
                            {aiStatus.keySet[aiStatus.provider]
                              ? `Saved and encrypted with ${SECURE_STORE_NAME}. It is never shown again or included in exports.`
                              : `Encrypted with ${SECURE_STORE_NAME}; kept out of your prompt folder, exports and backups.`}
                          </div>
                        </div>
                        <div className="ai-inline-form">
                          {aiStatus.keySet[aiStatus.provider] ? (
                            <button className="disconnect-btn" onClick={() => aiCall(() => aiApi.clearKey(aiStatus.provider))}>Remove key</button>
                          ) : (
                            <>
                              <input type="password" autoComplete="off" spellCheck={false} placeholder="Paste API key"
                                aria-label="API key" value={aiKeyInput} onChange={e => setAiKeyInput(e.target.value)}
                                disabled={!aiStatus.encryptionAvailable} />
                              <button className="toolbar-btn" disabled={!aiKeyInput.trim() || !aiStatus.encryptionAvailable} onClick={saveAiKey}>Save key</button>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Data Management */}
                <div className="settings-group">
                  <div className="settings-group-title">
                    <span className="settings-group-icon">💾</span> Data Management
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Auto-backup</div>
                      <div className="setting-sublabel">Automatically backup prompts to local storage</div>
                    </div>
                    <input type="checkbox" checked={autoBackup}
                      onChange={e => { setAutoBackup(e.target.checked); localStorage.setItem('pk-auto-backup', e.target.checked); }} />
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Export format</div>
                      <div className="setting-sublabel">Default format for exports</div>
                    </div>
                    <select value={exportFormat}
                      onChange={e => { setExportFormat(e.target.value); localStorage.setItem('pk-export-format', e.target.value); }}>
                      <option>JSON</option>
                      <option>CSV</option>
                      <option>Markdown</option>
                    </select>
                  </div>
                </div>

                {/* Notifications */}
                <div className="settings-group">
                  <div className="settings-group-title">
                    <span className="settings-group-icon">🔔</span> Notifications
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Show copy confirmations</div>
                      <div className="setting-sublabel">Show a notification when a prompt is copied</div>
                    </div>
                    <input type="checkbox" checked={showCopyConfirm}
                      onChange={e => { setShowCopyConfirm(e.target.checked); localStorage.setItem('pk-copy-confirmations', e.target.checked); }} />
                  </div>
                  <div className="setting-row">
                    <div className="setting-row-label">
                      <div className="setting-label">Activity tracking</div>
                      <div className="setting-sublabel">Log prompt usage for analytics</div>
                    </div>
                    <input type="checkbox" checked={activityTracking}
                      onChange={e => { setActivityTracking(e.target.checked); localStorage.setItem('pk-activity-tracking', e.target.checked); }} />
                  </div>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* ── FAB: add new prompt (Prompts tab only) ── */}
      {currentView === 'prompts' && (
        <button className="fab" title="New Prompt"
          onClick={() => openEditor(null)}>
          +
        </button>
      )}

      {/* ── Add / Edit Prompt Modal (replaces inline form) ── */}
      {showAddPromptModal && (
        <div className="modal-overlay" onClick={resetEditor}>
          <div className="modal-content add-prompt-modal" onClick={e => e.stopPropagation()}>
            <div className="add-prompt-modal-header">
              <h3>{editingId ? 'Edit Prompt' : 'New Prompt'}</h3>
              <button className="close-btn" onClick={resetEditor} aria-label="Close editor">✕</button>
            </div>
            <div className="input-group">
              <div>
                <label className="modal-field-label">Title</label>
                <input value={newTitle} onChange={e => setNewTitle(e.target.value)}
                  placeholder="e.g. Email Rewriter" className="prompt-title-input" />
              </div>
              <div>
                <label className="modal-field-label">Prompt</label>
                <textarea ref={promptTextareaRef} value={newPrompt}
                  onChange={e => setNewPrompt(e.target.value)}
                  placeholder={`Enter your prompt here…\n\nExample:\nYou are a helpful AI assistant. Please help me write a professional email to…`}
                  rows={7} className="prompt-textarea" />
              </div>
              <div>
                <label className="modal-field-label">Tags</label>
                <input value={newTags} onChange={e => setNewTags(e.target.value)}
                  placeholder="Tags (comma-separated)" className="prompt-tags-input" />
              </div>
              <div className="org-fields">
                <label>
                  <span className="modal-field-label">Status</span>
                  <select value={newStatus} onChange={e => setNewStatus(e.target.value)}>
                    {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="modal-field-label">Sensitivity</span>
                  <select value={newRisk} onChange={e => setNewRisk(e.target.value)}>
                    {RISK_LABELS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </label>
              </div>

              {/* ── AI Coach: review the draft; apply edits the draft only ── */}
              <section className="ai-coach-panel" aria-label="AI Coach">
                <div className="ai-coach-header">
                  <strong>🧠 AI Coach</strong>
                  <span className={`ai-coach-status${aiReady ? ' ready' : ''}`}>
                    {aiStatus ? aiStatus.message : 'AI Coach needs the PromptKeeper desktop app.'}
                  </span>
                </div>
                {aiReady ? (
                  <p className="ai-coach-help">
                    Sends this draft’s title, prompt text and tags to {aiStatus.providerLabel} ({aiStatus.model}). Nothing else is sent, and nothing is saved until you click Save.
                  </p>
                ) : (
                  <p className="ai-coach-help">
                    AI is off, so nothing is sent anywhere.{' '}
                    {aiApi && <button className="warning-link" onClick={() => { resetEditor(); setCurrentView('settings'); }}>Set up an AI provider</button>}
                  </p>
                )}
                <div className="ai-coach-actions">
                  {[['score', '📊 Score & feedback'], ['improve', '✍️ Suggest rewrite'], ['metadata', '🏷️ Title & tags'], ['variants', '🔀 Variants']].map(([a, label]) => (
                    <button key={a} className="toolbar-btn" disabled={!aiReady || !!aiLoading || !newPrompt.trim()} onClick={() => runAiCoach(a)}>
                      {aiLoading === a ? '⏳ Working…' : label}
                    </button>
                  ))}
                </div>
                {aiError && <div className="ai-error-card" role="alert">{aiError}</div>}
                {aiApplied && <div className="ai-applied-note" role="status">Applied to the draft — not saved yet. Review it, then click {editingId ? 'Save Changes' : 'Add Prompt'}.</div>}
                {aiResult && (
                  <div className="ai-result-card">
                    <div className="ai-result-meta">AI Coach feedback · {aiResult.model} · not a saved response</div>
                    {aiResult.action === 'score' && (
                      <>
                        <h4>Score: {aiResult.data.overall_score}/10</h4>
                        <div className="ai-score-grid">
                          {Object.entries(aiResult.data.scores).map(([k, v]) => (
                            <div key={k}><span>{k.replaceAll('_', ' ')}</span><strong>{v ?? '–'}</strong></div>
                          ))}
                        </div>
                        {aiResult.data.strengths.length > 0 && (<><h5>Strengths</h5><ul>{aiResult.data.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
                        {aiResult.data.improvements.length > 0 && (<><h5>Improvements</h5><ul>{aiResult.data.improvements.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
                        <div className="ai-result-actions">
                          <button className="toolbar-btn" onClick={() => copyText([`Score ${aiResult.data.overall_score}/10`, ...aiResult.data.improvements.map(x => `- ${x}`)].join('\n'), 'Feedback')}>📋 Copy</button>
                        </div>
                      </>
                    )}
                    {aiResult.action === 'improve' && (
                      <>
                        <h4>{aiResult.data.improved_title || 'Suggested rewrite'}</h4>
                        <pre className="ai-preview">{aiResult.data.improved_prompt}</pre>
                        {aiResult.data.changes.length > 0 && <ul>{aiResult.data.changes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                        <div className="ai-result-actions">
                          <button className="toolbar-btn" onClick={() => applyToDraft({ title: aiResult.data.improved_title, content: aiResult.data.improved_prompt, tags: aiResult.data.recommended_tags })}>Apply to draft</button>
                          <button className="toolbar-btn" onClick={() => copyText(aiResult.data.improved_prompt, 'Rewrite')}>📋 Copy</button>
                        </div>
                      </>
                    )}
                    {aiResult.action === 'metadata' && (
                      <>
                        <h4>{aiResult.data.title || 'Suggested tags'}</h4>
                        {aiResult.data.description && <p>{aiResult.data.description}</p>}
                        <div className="prompt-tags">{aiResult.data.tags.map(t => <span key={t} className="tag-chip">{t}</span>)}</div>
                        <div className="ai-result-actions">
                          <button className="toolbar-btn" onClick={() => applyToDraft({ title: aiResult.data.title, tags: aiResult.data.tags })}>Apply title & tags</button>
                          <button className="toolbar-btn" onClick={() => copyText(`${aiResult.data.title}
${aiResult.data.tags.join(', ')}`, 'Suggestion')}>📋 Copy</button>
                        </div>
                      </>
                    )}
                    {aiResult.action === 'variants' && aiResult.data.variants.map((v, i) => (
                      <div key={i} className="ai-variant">
                        <h5>{v.title || `Variant ${i + 1}`}{v.use_case && <span className="ai-variant-use"> — {v.use_case}</span>}</h5>
                        <pre className="ai-preview">{v.prompt}</pre>
                        <div className="ai-result-actions">
                          <button className="toolbar-btn" onClick={() => applyToDraft({ title: v.title, content: v.prompt, tags: v.tags })}>Apply variant</button>
                          <button className="toolbar-btn" onClick={() => copyText(v.prompt, 'Variant')}>📋 Copy</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <div className="add-prompt-modal-actions">
                <button className="cancel-btn" onClick={resetEditor}>
                  Cancel
                </button>
                <button className="add-button" onClick={addPrompt}
                  disabled={!newPrompt.trim() || isLoading}>
                  {editingId
                    ? (isLoading ? '⏳ Saving…' : '💾 Save Changes')
                    : (isLoading ? '⏳ Adding…'  : '➕ Add Prompt')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Saved Responses / Test Bench ── */}
      {responsesPrompt && (
        <div className="modal-overlay" onClick={() => setResponsesPromptId(null)}>
          <div className="modal-content responses-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Saved responses for ${responsesPrompt.title}`}>
            <div className="add-prompt-modal-header">
              <h3>💬 {responsesPrompt.title}</h3>
              <button className="close-btn" onClick={() => setResponsesPromptId(null)} aria-label="Close">✕</button>
            </div>
            <p className="responses-destination">
              {cloudStorage.connected
                ? <>Saved in <code>{cloudStorage.path}/prompts.json</code>{isCloudFolder && <> — <strong>☁️ this folder syncs to {cloudStorage.provider}</strong>, so answer text syncs too</>}.</>
                : <>Saved only in this app’s local browser storage. Set a storage folder in Settings to keep a file copy.</>}
            </p>

            <div className="responses-columns">
              <section className="responses-capture">
                <h4>Paste an answer</h4>
                <div className="responses-form">
                  <label><span className="modal-field-label">Source *</span>
                    <input list="pk-source-options" value={responseDraft.source} placeholder="e.g. ChatGPT"
                      onChange={e => setResponseDraft(d => ({ ...d, source: e.target.value }))} />
                    <datalist id="pk-source-options">{SOURCE_SUGGESTIONS.map(x => <option key={x} value={x} />)}</datalist>
                  </label>
                  <label><span className="modal-field-label">Model</span>
                    <input value={responseDraft.model} placeholder="optional"
                      onChange={e => setResponseDraft(d => ({ ...d, model: e.target.value }))} />
                  </label>
                </div>
                <label><span className="modal-field-label">Answer *</span>
                  <textarea rows={5} value={responseDraft.content} placeholder="Paste the AI's answer here"
                    onChange={e => setResponseDraft(d => ({ ...d, content: e.target.value }))} />
                </label>
                <label><span className="modal-field-label">Notes</span>
                  <input value={responseDraft.notes} placeholder="optional"
                    onChange={e => setResponseDraft(d => ({ ...d, notes: e.target.value }))} />
                </label>
                <button className="add-button" onClick={saveManualResponse}
                  disabled={!responseDraft.source.trim() || !responseDraft.content.trim()}>💾 Save answer</button>

                <h4 className="responses-run-title">Run with a provider</h4>
                {aiReady ? (
                  <>
                    <label><span className="modal-field-label">Exact text that will be sent to {aiStatus.providerLabel} ({aiStatus.model})</span>
                      <textarea rows={5} value={runText} onChange={e => setRunText(e.target.value)} />
                    </label>
                    <button className="add-button" disabled={!runText.trim() || !!runningIds[responsesPrompt.id]}
                      onClick={() => runPrompt(responsesPrompt.id, runText)}>
                      {runningIds[responsesPrompt.id] ? '⏳ Running…' : '▶ Run and save answer'}
                    </button>
                    <p className="setting-sublabel">Only this text is sent. The answer and the exact text are saved here automatically.</p>
                  </>
                ) : (
                  <p className="setting-sublabel">AI is off. Pasting answers works without it. To run prompts, add a key in Settings → AI Provider.</p>
                )}
              </section>

              <section className="responses-list-section">
                <div className="responses-list-header">
                  <h4>Saved answers ({responsesPrompt.responses?.length || 0})</h4>
                  <button className="toolbar-btn" disabled={compareIds.length !== 2} onClick={() => setShowCompare(true)}>
                    ⚖️ Compare {compareIds.length}/2
                  </button>
                </div>
                {(responsesPrompt.responses ?? []).length === 0 && <p className="saved-responses-empty">No answers saved yet.</p>}
                <div className="responses-list">
                  {[...(responsesPrompt.responses ?? [])].reverse().map(r => (
                    <article key={r.id} className={`response-card${compareIds.includes(r.id) ? ' selected' : ''}`}>
                      <div className="response-meta">
                        <label className="response-select">
                          <input type="checkbox" checked={compareIds.includes(r.id)} onChange={() => toggleCompare(r.id)}
                            aria-label={`Select ${r.ai_name} answer for comparison`} />
                        </label>
                        <span className={`org-badge ${r.kind === 'run' ? 'kind-run' : 'kind-manual'}`}>{r.kind === 'run' ? 'Run' : 'Pasted'}</span>
                        <strong>{r.ai_name}</strong>{r.model && <span className="response-model">{r.model}</span>}
                        <span className="response-time">{fmtTime(r.created_at)}</span>
                      </div>
                      {r.notes && <p className="response-notes">{r.notes}</p>}
                      <pre className="response-content">{r.content}</pre>
                      {r.prompt_snapshot && (
                        <details className="response-snapshot">
                          <summary>Prompt used{r.prompt_snapshot.content !== responsesPrompt.content ? ' (differs from current prompt)' : ''}</summary>
                          <pre>{r.prompt_snapshot.content}</pre>
                        </details>
                      )}
                      <div className="ai-result-actions">
                        <button className="toolbar-btn" onClick={() => copyText(r.content, 'Answer')}>📋 Copy</button>
                        <button className="toolbar-btn danger" onClick={() => setConfirmDelete({ type: 'response', promptId: responsesPrompt.id, id: r.id, title: `${r.ai_name} answer from ${fmtTime(r.created_at)}` })}>🗑️ Delete</button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ── Compare two saved responses ── */}
      {showCompare && compareResponses.length === 2 && (
        <div className="modal-overlay" onClick={() => setShowCompare(false)}>
          <div className="modal-content compare-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Compare answers">
            <div className="add-prompt-modal-header">
              <h3>⚖️ Compare answers</h3>
              <button className="close-btn" onClick={() => setShowCompare(false)} aria-label="Close">✕</button>
            </div>
            {compareResponses[0].prompt_snapshot?.content !== compareResponses[1].prompt_snapshot?.content && (
              <p className="ai-applied-note">These answers came from different prompt text. Open “Prompt used” on each side.</p>
            )}
            <div className="compare-grid">
              {compareResponses.map(r => (
                <section key={r.id} className="compare-col">
                  <div className="response-meta">
                    <span className={`org-badge ${r.kind === 'run' ? 'kind-run' : 'kind-manual'}`}>{r.kind === 'run' ? 'Run' : 'Pasted'}</span>
                    <strong>{r.ai_name}</strong>{r.model && <span className="response-model">{r.model}</span>}
                  </div>
                  <div className="response-time">{fmtTime(r.created_at)}</div>
                  {r.notes && <p className="response-notes">{r.notes}</p>}
                  <pre className="response-content">{r.content}</pre>
                  <details className="response-snapshot">
                    <summary>Prompt used</summary>
                    <pre>{r.prompt_snapshot?.content}</pre>
                  </details>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── AI consent: shown before provider-backed actions are turned on ── */}
      {showAiConsent && aiStatus && (
        <div className="modal-overlay" onClick={() => setShowAiConsent(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} role="dialog" aria-label="Turn on AI features">
            <div className="modal-header info">
              <div className="modal-icon">🧠</div>
              <h3>What gets sent to {aiStatus.providerLabel}</h3>
            </div>
            <div className="modal-body">
              <p>PromptKeeper only contacts {aiStatus.providerLabel} when you click an AI button, using your own API key:</p>
              <ul className="consent-list">
                <li><strong>AI Coach</strong> sends the title, prompt text and tags of the prompt you are editing.</li>
                <li><strong>Run</strong> sends exactly the text shown in the run box — nothing else.</li>
                <li>Other prompts, collections, saved answers and your activity are never sent.</li>
                <li>Your key is encrypted with {SECURE_STORE_NAME} and stays on this device.</li>
                <li>{aiStatus.providerLabel}’s own terms and billing apply to these requests.</li>
              </ul>
            </div>
            <div className="modal-footer confirm-footer">
              <button className="modal-btn secondary" onClick={() => setShowAiConsent(false)}>Cancel</button>
              <button className="modal-btn" onClick={async () => {
                setShowAiConsent(false);
                await aiCall(() => aiApi.saveSettings({ enabled: true, consent: true }));
              }}>Turn on AI</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Backup confirmation: response text is included ── */}
      {confirmBackup && (
        <div className="modal-overlay" onClick={() => setConfirmBackup(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header warning">
              <div className="modal-icon">🗄️</div>
              <h3>Backup includes saved answers</h3>
            </div>
            <div className="modal-body">
              <p style={{ whiteSpace: 'pre-line' }}>
                {`This backup contains ${prompts.length} prompts, ${collections.length} collections and the full text of ${responseCount} saved responses.

Keep the file somewhere private. API keys are never included. Use Import to restore it — restoring merges and never removes prompts you already have.

Need a prompt-only file? Use Export JSON or Export CSV instead.`}
              </p>
            </div>
            <div className="modal-footer confirm-footer">
              <button className="modal-btn secondary" onClick={() => setConfirmBackup(false)}>Cancel</button>
              <button className="modal-btn" onClick={handleExportBackup}>Save backup</button>
            </div>
          </div>
        </div>
      )}

      {/* ── FIX 3: About Modal ── */}
      {showAboutModal && (
        <div className="modal-overlay" onClick={() => setShowAboutModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header info">
              <div className="modal-icon">🔖</div>
              <h3>PromptKeeper Pro</h3>
            </div>
            <div className="modal-body">
              <p><strong>Version:</strong> {window.electronAPI?.appVersion || '1.2.0'}</p>
              <p style={{ marginTop: 8 }}>Professional AI prompt management for macOS.</p>
              <p style={{ marginTop: 8, color: 'var(--text-subtle)', fontSize: '0.9rem' }}>© 2025 Tom Kramer</p>
            </div>
            <div className="modal-footer">
              <button className="modal-btn" onClick={() => setShowAboutModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {confirmDelete && (
        <div className="modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header warning">
              <div className="modal-icon">⚠️</div>
              <h3>Delete {{ prompt: 'Prompt', collection: 'Collection', response: 'Saved Response' }[confirmDelete.type]}?</h3>
            </div>
            <div className="modal-body">
              <p>This will permanently delete &ldquo;{confirmDelete.title}&rdquo;. This action cannot be undone.</p>
            </div>
            <div className="modal-footer confirm-footer">
              <button className="modal-btn secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="modal-btn danger" onClick={confirmDeleteItem}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Custom Modal ── */}
      {modal.show && (
        <div className="modal-overlay" onClick={hideModal}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className={`modal-header ${modal.type}`}>
              <div className="modal-icon">
                {modal.type === 'success' && '✅'}
                {modal.type === 'error'   && '❌'}
                {modal.type === 'warning' && '⚠️'}
                {modal.type === 'info'    && 'ℹ️'}
              </div>
              <h3>{modal.title}</h3>
            </div>
            <div className="modal-body">
              <p style={{ whiteSpace: 'pre-line' }}>{modal.message}</p>
            </div>
            <div className="modal-footer">
              <button className="modal-btn" onClick={hideModal}>OK</button>
            </div>
          </div>
        </div>
      )}

      {/* ── First-Run Setup Modal ── */}
      {showFirstRunSetup && (
        <div className="modal-overlay first-run-modal">
          <div className="modal-content first-run-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header welcome">
              <div className="modal-icon">🎉</div>
              <h3>Welcome to PromptKeeper Pro!</h3>
            </div>
            <div className="modal-body">
              <p>Let&apos;s set up where to save your prompts. This ensures your prompts are safely stored and accessible.</p>
              <div className="first-run-options">
                <div className="setup-option">
                  <div className="option-icon">💾</div>
                  <div className="option-content">
                    <h4>Use Default Location</h4>
                    <p>Save prompts to Documents/PromptKeeper (recommended for most users)</p>
                  </div>
                  <button className="option-btn primary" onClick={() => handleFirstRunSetup('useDefault')}>
                    Use Default
                  </button>
                </div>
                <div className="setup-option">
                  <div className="option-icon">📁</div>
                  <div className="option-content">
                    <h4>Choose Custom Location</h4>
                    <p>Select any folder, including cloud storage (OneDrive, Google Drive, etc.)</p>
                  </div>
                  <button className="option-btn secondary" onClick={() => handleFirstRunSetup('selectCustom')}>
                    Choose Location
                  </button>
                </div>
              </div>
              <div className="first-run-skip">
                <p><small>You can always change this later in Settings.</small></p>
                <button className="skip-btn" onClick={skipFirstRunSetup}>
                  Skip Setup (Use Browser Storage)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="app-footer" />
    </div>
  );
}

export default App;
