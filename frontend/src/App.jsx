/* ---------- imports ---------- */
import { useState, useEffect, useRef } from 'react';
import './App.css';
import ThemeToggle, { useTheme } from './ThemeToggle';
import Papa from 'papaparse';          // CSV helper

/* ------------------------------------------------------------ */
/*                         React component                      */
/* ------------------------------------------------------------ */
function App() {
  /* ─── state ─── */
  const [prompts,   setPrompts]   = useState([]);
  const [newTitle,  setNewTitle]  = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newTags,   setNewTags]   = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [editingId, setEditingId]  = useState(null);    // ← null = create mode
  const [searchQuery, setSearchQuery] = useState('');
  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
  const [currentView, setCurrentView] = useState('dashboard'); // 'dashboard' | 'prompts' | 'collections' | 'analytics' | 'settings'
  const [recentActivity, setRecentActivity] = useState([]);
  const [collections, setCollections] = useState([
    { id: 1, name: 'Work Prompts', icon: '💼', promptIds: [], created: new Date().toISOString() },
    { id: 2, name: 'Creative Writing', icon: '✨', promptIds: [], created: new Date().toISOString() }
  ]);
  const [theme, setTheme] = useTheme();
  const [showCreateCollection, setShowCreateCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionIcon, setNewCollectionIcon] = useState('📁');
  const [selectedCollection, setSelectedCollection] = useState(null);
  const [openCollectionDropdown, setOpenCollectionDropdown] = useState(null);
  const [cloudStorage, setCloudStorage] = useState({
    connected: false,
    provider: null, // 'onedrive' | 'googledrive' | 'dropbox' | 'icloud'
    lastSync: null,
    autoSync: false
  });
  const [modal, setModal] = useState({ show: false, title: '', message: '', type: 'info' });
  const [showFirstRunSetup, setShowFirstRunSetup] = useState(false);
  const [storageSetupPending, setStorageSetupPending] = useState(false);

  const fileInputRef = useRef(null);

  /* ─ bootstrap ─ */
  useEffect(() => {
    const initializeApp = async () => {
      // Check if we're in Electron and have file system access
      if (window.electronAPI?.fs) {
        try {
          // Initialize the file system manager
          const initResult = await window.electronAPI.fs.initialize();
          console.log('File system initialization:', initResult);
          
          // Check storage info after initialization
          const storageInfo = await window.electronAPI.fs.getStorageInfo();
          console.log('Storage info:', storageInfo);
          
          if (storageInfo.isConfigured && storageInfo.location) {
            // Load from configured file storage
            await loadPromptsFromStorage();
            
            // Set cloud storage state
            setCloudStorage({
              connected: true,
              provider: storageInfo.isCloudStorage ? 'Cloud Storage' : 'Local Default',
              lastSync: new Date().toISOString(),
              autoSync: true,
              path: storageInfo.location
            });
            
            // Check if we need to migrate localStorage data
            const localStoragePrompts = localStorage.getItem('promptkeeper-prompts');
            const localStorageActivity = localStorage.getItem('promptkeeper-activity');
            
            if ((localStoragePrompts && JSON.parse(localStoragePrompts).length > 0) ||
                (localStorageActivity && JSON.parse(localStorageActivity).length > 0)) {
              // Migrate existing localStorage data
              const migrationData = {
                prompts: localStoragePrompts ? JSON.parse(localStoragePrompts) : [],
                activity: localStorageActivity ? JSON.parse(localStorageActivity) : []
              };
              
              try {
                const migrationResult = await window.electronAPI.fs.migrateFromLocalStorage(migrationData);
                if (migrationResult.success) {
                  console.log('Successfully migrated localStorage data:', migrationResult.message);
                  // Clear localStorage after successful migration
                  localStorage.removeItem('promptkeeper-prompts');
                  localStorage.removeItem('promptkeeper-activity');
                  // Reload from file storage to get migrated data
                  await loadPromptsFromStorage();
                }
              } catch (error) {
                console.error('Failed to migrate localStorage data:', error);
              }
            }
            
            return;
          } else if (initResult.isFirstRun) {
            // Show first-run setup dialog
            setShowFirstRunSetup(true);
            setStorageSetupPending(true);
          }
        } catch (error) {
          console.error('Failed to initialize file storage:', error);
          // Fall back to localStorage if file system fails
        }
      }
      
      // Fall back to localStorage (browser mode or file system unavailable)
      await loadFromLocalStorage();
    };
    
    const loadFromLocalStorage = async () => {
      const saved = localStorage.getItem('promptkeeper-prompts');
      if (saved) {
        const parsedPrompts = JSON.parse(saved);
        const migratedPrompts = parsedPrompts.map(prompt => ({
          ...prompt,
          isFavorite: prompt.isFavorite ?? false
        }));
        setPrompts(migratedPrompts);
      }
      
      const savedActivity = localStorage.getItem('promptkeeper-activity');
      if (savedActivity) {
        setRecentActivity(JSON.parse(savedActivity));
      }
      
      const savedCollections = localStorage.getItem('promptkeeper-collections');
      if (savedCollections) {
        setCollections(JSON.parse(savedCollections));
      }
    };
    
    initializeApp();
  }, []);

  const savePrompts = async (list) => {
    // Always save to localStorage for backup
    localStorage.setItem('promptkeeper-prompts', JSON.stringify(list));
    
    // If connected to file storage, also save there
    if (cloudStorage.connected && window.electronAPI?.fs) {
      try {
        await savePromptsToStorage(list);
        // Update last sync time
        setCloudStorage(prev => ({
          ...prev,
          lastSync: new Date().toISOString()
        }));
      } catch (error) {
        console.error('Failed to sync to storage:', error);
        // Show a warning if file storage fails but continue with localStorage
        showModal(
          'Storage Sync Failed', 
          'Your prompts are saved locally but failed to sync to file storage. Please check your storage location in Settings.', 
          'warning'
        );
      }
    } else if (window.electronAPI?.fs && !storageSetupPending) {
      // Running in Electron but no file storage configured - warn user
      console.warn('No file storage configured, only saving to localStorage');
    }
  };
    
  const addActivity = (action, promptTitle, promptId) => {
    const activity = {
      id: Date.now() + Math.random(),
      action,
      promptTitle,
      promptId,
      timestamp: new Date().toISOString()
    };
    
    const newActivity = [activity, ...recentActivity.slice(0, 49)]; // Keep last 50 activities
    setRecentActivity(newActivity);
    localStorage.setItem('promptkeeper-activity', JSON.stringify(newActivity));
  };
  
  /* ---------- PROMPT DESTINATION ---------- */
  
  const setPromptDestination = async () => {
    try {
      showModal(
        'Select Prompt Destination', 
        'Choose a folder to store your prompts.\n\nTip: Select a cloud storage folder (OneDrive, Google Drive, etc.) to sync across devices!', 
        'info'
      );
      
      const result = await window.electronAPI.fs.selectStorageLocation();
      hideModal();
      
      if (result && result.success) {
        setCloudStorage({
          connected: true,
          provider: result.provider,
          lastSync: new Date().toISOString(),
          autoSync: true,
          path: result.path,
          displayPath: result.displayPath
        });
        
        addActivity('connected', `Set prompt destination: ${result.provider}`, null);
        
        const isCloud = result.provider !== 'Local Folder';
        showModal(
          'Destination Set!', 
          `Your prompts will be saved to:\n${result.displayPath}/PromptKeeper\n\n${isCloud ? '☁️ Cloud Storage Detected: ' + result.provider : '💾 Local Storage'}`+ 
          `\n\n${cloudStorage.autoSync && isCloud ? 'Auto-sync is enabled.' : ''}`,
          'success'
        );
        
        // Load existing prompts from the location
        await loadPromptsFromStorage();
      }
    } catch (error) {
      hideModal();
      showModal('Selection Error', `Failed to select destination: ${error.message}`, 'error');
    }
  };
  
  // Load prompts from file storage
  const loadPromptsFromStorage = async () => {
    if (!window.electronAPI?.fs) {
      return; // Running in browser, use localStorage
    }
    
    try {
      const result = await window.electronAPI.fs.loadPrompts();
      if (result.success && result.prompts) {
        const migratedPrompts = result.prompts.map(prompt => ({
          ...prompt,
          isFavorite: prompt.isFavorite ?? false
        }));
        setPrompts(migratedPrompts);
        
        // Also load activity
        const activityResult = await window.electronAPI.fs.loadActivity();
        if (activityResult.success && activityResult.activities) {
          setRecentActivity(activityResult.activities);
        }
      }
    } catch (error) {
      console.error('Failed to load from storage:', error);
    }
  };
  
  // Save prompts to file storage
  const savePromptsToStorage = async (promptList) => {
    if (!window.electronAPI?.fs) {
      return; // Running in browser, use localStorage
    }
    
    try {
      const result = await window.electronAPI.fs.savePrompts(promptList);
      if (result.success) {
        // Also save activity
        await window.electronAPI.fs.saveActivity(recentActivity);
      }
      return result;
    } catch (error) {
      console.error('Failed to save to storage:', error);
      return { success: false, error: error.message };
    }
  };
  
  /* ---------- FIRST RUN SETUP ---------- */
  
  const handleFirstRunSetup = async (choice) => {
    try {
      if (choice === 'useDefault') {
        // Use the default storage that was already set up
        const storageInfo = await window.electronAPI.fs.getStorageInfo();
        
        setCloudStorage({
          connected: true,
          provider: 'Local Default',
          lastSync: new Date().toISOString(),
          autoSync: true,
          path: storageInfo.location
        });
        
        addActivity('initialized', 'Started with default local storage', null);
        
        showModal(
          'Welcome to PromptKeeper Pro!', 
          `Your prompts will be saved to:\n${storageInfo.location}\n\n💾 Local Storage\n\nYou can change this location anytime in Settings.`,
          'success'
        );
      } else if (choice === 'selectCustom') {
        // Let user select custom location
        await setPromptDestination();
      }
      
      setShowFirstRunSetup(false);
      setStorageSetupPending(false);
      
      // Load any existing data after setup
      await loadPromptsFromStorage();
    } catch (error) {
      console.error('First run setup failed:', error);
      showModal('Setup Error', `Failed to complete setup: ${error.message}`, 'error');
    }
  };
  
  const skipFirstRunSetup = () => {
    setShowFirstRunSetup(false);
    setStorageSetupPending(false);
    // Continue with localStorage mode
  };
  
  const syncToCloud = async () => {
    if (!cloudStorage.connected) {
      showModal('Not Connected', 'Please connect to a cloud storage provider first.', 'warning');
      return;
    }
    
    try {
      showModal('Syncing...', `Syncing prompts to ${cloudStorage.provider}...`, 'info');
      
      // Save current prompts to the connected storage location
      const result = await savePromptsToStorage(prompts);
      hideModal();
      
      if (result && result.success) {
        setCloudStorage(prev => ({
          ...prev,
          lastSync: new Date().toISOString()
        }));
        
        addActivity('synced', `Synced to ${cloudStorage.provider}`, null);
        showModal('Sync Complete', `Data successfully synced to ${cloudStorage.provider}!\n\nLocation: ${cloudStorage.displayPath}/PromptKeeper`, 'success');
      } else {
        showModal('Sync Failed', result?.error || 'Sync failed. Please try again.', 'error');
      }
    } catch (error) {
      hideModal();
      showModal('Sync Error', `Sync failed: ${error.message}`, 'error');
    }
  };
  
  const disconnectCloudStorage = () => {
    setCloudStorage({
      connected: false,
      provider: null,
      lastSync: null,
      autoSync: false
    });
    addActivity('disconnected', 'Disconnected from cloud storage', null);
  };
  
  // Custom modal functions to replace alert()
  const showModal = (title, message, type = 'info') => {
    setModal({ show: true, title, message, type });
  };
  
  const hideModal = () => {
    setModal({ show: false, title: '', message: '', type: 'info' });
  };
  
  /* ---------- COLLECTIONS ---------- */
  const createCollection = () => {
    if (!newCollectionName.trim()) return;
    
    const newCollection = {
      id: Date.now(),
      name: newCollectionName.trim(),
      icon: newCollectionIcon,
      promptIds: [],
      created: new Date().toISOString()
    };
    
    const updatedCollections = [...collections, newCollection];
    setCollections(updatedCollections);
    localStorage.setItem('promptkeeper-collections', JSON.stringify(updatedCollections));
    addActivity('created', `Created collection: ${newCollectionName}`, null);
    
    // Reset form
    setNewCollectionName('');
    setNewCollectionIcon('📁');
    setShowCreateCollection(false);
    
    showModal('Collection Created', `Successfully created "${newCollectionName}" collection!`, 'success');
  };
  
  const deleteCollection = (id) => {
    const collection = collections.find(c => c.id === id);
    const updatedCollections = collections.filter(c => c.id !== id);
    setCollections(updatedCollections);
    localStorage.setItem('promptkeeper-collections', JSON.stringify(updatedCollections));
    addActivity('deleted', `Deleted collection: ${collection.name}`, null);
    showModal('Collection Deleted', `"${collection.name}" collection has been deleted.`, 'info');
  };
  
  const addPromptToCollection = (promptId, collectionId) => {
    const updatedCollections = collections.map(collection => 
      collection.id === collectionId 
        ? { ...collection, promptIds: [...collection.promptIds, promptId] }
        : collection
    );
    setCollections(updatedCollections);
    localStorage.setItem('promptkeeper-collections', JSON.stringify(updatedCollections));
  };
  
  const removePromptFromCollection = (promptId, collectionId) => {
    const updatedCollections = collections.map(collection => 
      collection.id === collectionId 
        ? { ...collection, promptIds: collection.promptIds.filter(id => id !== promptId) }
        : collection
    );
    setCollections(updatedCollections);
    localStorage.setItem('promptkeeper-collections', JSON.stringify(updatedCollections));
  };

  /* ========== helpers ========== */
  /** bump “vX” suffix (Report → Report v2, Report v2 → Report v3, …) */
  function bumpVersion(title) {
    const m = title.match(/^(.*?)(?:\s+v(\d+))?$/i);
    const base = (m?.[1] || title).trim();
    const next = (parseInt(m?.[2] ?? '1', 10) + 1).toString();
    return `${base} v${next}`;
  }

  /* ----------  EXPORT  ---------- */
  const handleExportCSV = () => {
    const rows = prompts.map(({ title, content, tags }) => ({
      title,
      content,
      tags: (tags ?? []).join(', '),
    }));
    const csv  = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);

    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `promptkeeper-prompts-${new Date().toISOString().slice(0, 10)}.csv`,
    });
    a.click();
    URL.revokeObjectURL(url);
  };
  
  const handleExportJSON = () => {
    const exportData = {
      version: '1.0.0-pro',
      exportDate: new Date().toISOString(),
      prompts: prompts
    };
    const json = JSON.stringify(exportData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `promptkeeper-prompts-${new Date().toISOString().slice(0, 10)}.json`,
    });
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ----------  IMPORT  ---------- */
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        let imported;
        if (file.name.toLowerCase().endsWith('.csv')) {
          const { data } = Papa.parse(reader.result, {
            header: true,
            skipEmptyLines: true,
          });
          imported = data.map((row) => ({
            id:         Date.now() + Math.random(),
            title:      row.title   || 'Untitled Prompt',
            content:    row.content || '',
            tags: (row.tags ?? '')
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean),
            isFavorite: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }));
        } else {
          // Handle JSON import
          const jsonData = JSON.parse(reader.result);
          
          // Check if it's a wrapped format (from our file system export)
          if (jsonData.prompts && Array.isArray(jsonData.prompts)) {
            imported = jsonData.prompts.map(prompt => ({
              ...prompt,
              id: prompt.id || Date.now() + Math.random(),
              isFavorite: prompt.isFavorite ?? false,
              created_at: prompt.created_at || new Date().toISOString(),
              updated_at: prompt.updated_at || new Date().toISOString(),
            }));
          } else if (Array.isArray(jsonData)) {
            // Direct array format
            imported = jsonData.map(prompt => ({
              ...prompt,
              id: prompt.id || Date.now() + Math.random(),
              isFavorite: prompt.isFavorite ?? false,
              created_at: prompt.created_at || new Date().toISOString(),
              updated_at: prompt.updated_at || new Date().toISOString(),
            }));
          } else {
            imported = null;
          }
        }

        if (imported && Array.isArray(imported) && imported.length > 0) {
          setPrompts(imported);
          await savePrompts(imported);
          addActivity('imported', `Imported ${imported.length} prompts`, null);
          showModal('Import Successful', `Successfully imported ${imported.length} prompts!`, 'success');
        } else {
          showModal('Import Failed', 'Invalid file format – expected CSV or JSON with prompts array.', 'error');
        }
      } catch {
        showModal('Import Failed', 'Failed to parse the selected file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  /* ----------  ADD / SAVE  ---------- */
  const addPrompt = () => {
    if (!newPrompt.trim()) return;
    setIsLoading(true);

    let updated;

    if (editingId) {
      /* ---- SAVE edits ---- */
      updated = prompts.map((p) =>
        p.id === editingId
          ? {
              ...p,
              title: bumpVersion(newTitle.trim() || p.title),
              content: newPrompt.trim(),
              tags: newTags.split(',').map((t) => t.trim()).filter(Boolean),
              updated_at: new Date().toISOString(),
            }
          : p
      );
    } else {
      /* ---- CREATE new prompt ---- */
      const prompt = {
        id:         Date.now(),
        title:      newTitle.trim() || 'Untitled Prompt',
        content:    newPrompt.trim(),
        tags:       newTags.split(',').map((t) => t.trim()).filter(Boolean),
        isFavorite: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      updated = [prompt, ...prompts];
    }

    setPrompts(updated);
    savePrompts(updated);
    
    // Track activity
    if (editingId) {
      const editedPrompt = updated.find(p => p.id === editingId);
      addActivity('edited', editedPrompt.title, editedPrompt.id);
    } else {
      const newPrompt = updated[0];
      addActivity('created', newPrompt.title, newPrompt.id);
    }

    // reset form
    setNewTitle('');
    setNewPrompt('');
    setNewTags('');
    setEditingId(null);
    setIsLoading(false);
  };

  /* ----------  DELETE  ---------- */
  const deletePrompt = (id) => {
    const updated = prompts.filter((p) => p.id !== id);
    setPrompts(updated);
    savePrompts(updated);
  };

  /* ----------  COPY  ---------- */
  const copyToClipboard = async (text, promptTitle, promptId) => {
    try { 
      await navigator.clipboard.writeText(text);
      addActivity('copied', promptTitle, promptId);
    } catch {}
  };

  /* ----------  TOGGLE FAVORITE  ---------- */
  const toggleFavorite = (id) => {
    const updated = prompts.map((p) => 
      p.id === id ? { ...p, isFavorite: !p.isFavorite } : p
    );
    const toggledPrompt = updated.find(p => p.id === id);
    setPrompts(updated);
    savePrompts(updated);
    
    // Track activity
    addActivity(
      toggledPrompt.isFavorite ? 'favorited' : 'unfavorited', 
      toggledPrompt.title, 
      toggledPrompt.id
    );
  };

  /* ----------  FILTER  ---------- */
  const filteredPrompts = prompts.filter(({ title, content, tags, isFavorite }) => {
    // Filter by favorites first
    if (showOnlyFavorites && !isFavorite) return false;
    
    // Then filter by search query
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      title.toLowerCase().includes(q) ||
      content.toLowerCase().includes(q) ||
      (tags ?? []).some((t) => t.toLowerCase().includes(q))
    );
  });

  /* ------------------------------------------------------------ */
  /*                          render                              */
  /* ------------------------------------------------------------ */
  return (
    <div className="App">
      {/* ---------- Header ---------- */}
      <header className="app-header">
        <div className="header-content">
          <h1>🔖 PromptKeeper Pro</h1>
          <p className="subtitle">Professional AI prompt management</p>
        </div>
        <ThemeToggle />
      </header>

      {/* ---------- Navigation ---------- */}
      <nav className="main-nav">
        <button 
          className={`nav-tab ${currentView === 'dashboard' ? 'active' : ''}`}
          onClick={() => setCurrentView('dashboard')}
        >
          📊 Dashboard
        </button>
        <button 
          className={`nav-tab ${currentView === 'prompts' ? 'active' : ''}`}
          onClick={() => setCurrentView('prompts')}
        >
          📝 Prompts
        </button>
        <button 
          className={`nav-tab ${currentView === 'collections' ? 'active' : ''}`}
          onClick={() => setCurrentView('collections')}
        >
          📁 Collections
        </button>
        <button 
          className={`nav-tab ${currentView === 'analytics' ? 'active' : ''}`}
          onClick={() => setCurrentView('analytics')}
        >
          📈 Analytics
        </button>
        <button 
          className={`nav-tab ${currentView === 'settings' ? 'active' : ''}`}
          onClick={() => setCurrentView('settings')}
        >
          ⚙️ Settings
        </button>
      </nav>
      
      {/* Storage Warning Banner */}
      {window.electronAPI?.fs && !cloudStorage.connected && !storageSetupPending && !showFirstRunSetup && (
        <div className="storage-warning-banner">
          <div className="warning-content">
            <span className="warning-icon">⚠️</span>
            <span className="warning-text">
              Your prompts are only stored in browser memory. 
              <button className="warning-link" onClick={() => setCurrentView('settings')}>
                Set up file storage
              </button> to keep them safe.
            </span>
          </div>
        </div>
      )}

      {/* ---------- Main ---------- */}
      <main className="main-content">
        {currentView === 'dashboard' && (
          <div className="dashboard-section">
            <h2>📊 PromptKeeper Pro Dashboard</h2>
            
            {/* Stats Cards */}
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-number">{prompts.length}</div>
                <div className="stat-label">Total Prompts</div>
              </div>
              <div className="stat-card">
                <div className="stat-number">{prompts.filter(p => p.isFavorite).length}</div>
                <div className="stat-label">Favorites</div>
              </div>
              <div className="stat-card">
                <div className="stat-number">{recentActivity.length}</div>
                <div className="stat-label">Activities</div>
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
                        {activity.action === 'created' && '✨'}
                        {activity.action === 'edited' && '✏️'}
                        {activity.action === 'copied' && '📋'}
                        {activity.action === 'favorited' && '⭐'}
                        {activity.action === 'unfavorited' && '☆'}
                      </div>
                      <div className="activity-content">
                        <div className="activity-text">
                          {activity.action.charAt(0).toUpperCase() + activity.action.slice(1)} 
                          "{activity.promptTitle}"
                        </div>
                        <div className="activity-time">
                          {new Date(activity.timestamp).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            {/* Quick Access to Favorites */}
            {prompts.filter(p => p.isFavorite).length > 0 && (
              <div className="quick-favorites">
                <h3>⭐ Quick Access - Favorites</h3>
                <div className="favorites-grid">
                  {prompts.filter(p => p.isFavorite).slice(0, 6).map(prompt => (
                    <div key={prompt.id} className="favorite-card">
                      <div className="favorite-title">{prompt.title}</div>
                      <div className="favorite-preview">
                        {prompt.content.slice(0, 100)}{prompt.content.length > 100 ? '...' : ''}
                      </div>
                      <button 
                        className="favorite-copy-btn"
                        onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}
                      >
                        📋 Copy
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        
        {currentView === 'prompts' && (
          <>
          {/* --- New / Edit prompt form --- */}
          <div className="prompt-input-section">
          <h2>✨ {editingId ? 'Edit Prompt' : 'Add New Prompt'}</h2>

          {/* Import / Export */}
          <div className="prompt-toolbar">
            <button className="toolbar-btn"
                    onClick={() => fileInputRef.current?.click()}>
              📥 Import
            </button>
            <button className="toolbar-btn"
                    onClick={handleExportJSON}
                    disabled={prompts.length === 0}>
              📤 Export JSON
            </button>
            <button className="toolbar-btn"
                    onClick={handleExportCSV}
                    disabled={prompts.length === 0}>
              📊 Export CSV
            </button>
            <input
              type="file"
              accept=".json,application/json,.csv,text/csv"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>

          {/* Inputs */}
          <div className="input-group">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Prompt title (optional)"
              className="prompt-title-input"
            />
            <textarea
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder={`Enter your prompt here…

Example:
You are a helpful AI assistant. Please help me write a professional email to…`}
              rows={6}
              className="prompt-textarea"
            />
            <input
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="prompt-tags-input"
            />

            <div style={{ display: 'flex', alignItems: 'center' }}>
              <button
                onClick={addPrompt}
                className="add-button"
                disabled={!newPrompt.trim() || isLoading}
              >
                {editingId
                  ? (isLoading ? '⏳ Saving…' : '💾 Save Changes')
                  : (isLoading ? '⏳ Adding…' : '➕ Add Prompt')}
              </button>

              {editingId && (
                <button
                  className="cancel-edit-btn"
                  onClick={() => {
                    setEditingId(null);
                    setNewTitle(''); setNewPrompt(''); setNewTags('');
                  }}
                >
                  ✖️ Cancel
                </button>
              )}
            </div>
          </div>
        </div>

        {/* --- Saved prompts list --- */}
        <div className="prompts-section">
          <div className="section-header">
            <h2>📚 Saved Prompts</h2>
            <span className="prompt-count">
              {prompts.length} prompt{prompts.length !== 1 ? 's' : ''}
            </span>
          </div>

          {/* Search and Filters */}
          <div className="prompt-search">
            <input
              type="text"
              value={searchQuery}
              placeholder="🔍 Search prompts by text or tag…"
              onChange={(e) => setSearchQuery(e.target.value)}
              className="prompt-search-input"
            />
            <div className="filter-controls">
              <label className="favorites-filter">
                <input
                  type="checkbox"
                  checked={showOnlyFavorites}
                  onChange={(e) => setShowOnlyFavorites(e.target.checked)}
                />
                <span className="filter-label">
                  ⭐ Show only favorites ({prompts.filter(p => p.isFavorite).length})
                </span>
              </label>
            </div>
          </div>

          {/* List */}
          <div className="prompts-list">
            {filteredPrompts.length === 0 ? (
              <div className="no-prompts">
                <div className="no-prompts-icon">📝</div>
                <h3>No prompts saved yet</h3>
                <p>Add your first prompt above to get started!</p>
              </div>
            ) : (
              filteredPrompts.map((prompt) => (
                <div key={prompt.id} className="prompt-card">
                  <div className="prompt-header">
                    <h3 className="prompt-title">{prompt.title}</h3>
                    <div className="prompt-actions">
                      <button
                        onClick={() => toggleFavorite(prompt.id)}
                        className={`action-button favorite-button ${prompt.isFavorite ? 'favorited' : ''}`}
                        title={prompt.isFavorite ? 'Remove from favorites' : 'Add to favorites'}>
                        {prompt.isFavorite ? '⭐' : '☆'}
                      </button>
                      <button
                        onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}
                        className="action-button copy-button"
                        title="Copy to clipboard">
                        📋
                      </button>

                      {/* ADD TO COLLECTION */}
                      <div className="collection-dropdown">
                        <button
                          className="action-button collection-button"
                          title="Add to collection"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenCollectionDropdown(
                              openCollectionDropdown === prompt.id ? null : prompt.id
                            );
                          }}>
                          📁
                        </button>
                        {openCollectionDropdown === prompt.id && (
                          <div className="collection-menu">
                            <div className="collection-menu-header">Add to Collection</div>
                            {collections.length === 0 ? (
                              <div className="no-collections">
                                <span>No collections yet</span>
                                <button 
                                  className="create-collection-quick"
                                  onClick={() => {
                                    setCurrentView('collections');
                                    setOpenCollectionDropdown(null);
                                  }}
                                >
                                  Create Collection
                                </button>
                              </div>
                            ) : (
                              collections.map(collection => (
                                <button
                                  key={collection.id}
                                  className={`collection-menu-item ${
                                    collection.promptIds.includes(prompt.id) ? 'in-collection' : ''
                                  }`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (collection.promptIds.includes(prompt.id)) {
                                      removePromptFromCollection(prompt.id, collection.id);
                                      addActivity('removed', `Removed "${prompt.title}" from ${collection.name}`, prompt.id);
                                    } else {
                                      addPromptToCollection(prompt.id, collection.id);
                                      addActivity('added', `Added "${prompt.title}" to ${collection.name}`, prompt.id);
                                    }
                                    setOpenCollectionDropdown(null);
                                  }}
                                >
                                  <span className="collection-item-icon">{collection.icon}</span>
                                  <span className="collection-item-name">{collection.name}</span>
                                  {collection.promptIds.includes(prompt.id) && (
                                    <span className="collection-check">✓</span>
                                  )}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      {/* EDIT */}
                      <button
                        onClick={() => {
                          setNewTitle(prompt.title.replace(/\s+v\d+$/i, ''));
                          setNewPrompt(prompt.content);
                          setNewTags(prompt.tags.join(', '));
                          setEditingId(prompt.id);
                        }}
                        className="action-button edit-button"
                        title="Edit prompt">
                        ✏️
                      </button>

                      {/* DELETE */}
                      <button
                        onClick={() => deletePrompt(prompt.id)}
                        className="action-button delete-button"
                        title="Delete prompt">
                        🗑️
                      </button>
                    </div>
                  </div>

                  <div className="prompt-content">{prompt.content}</div>

                  {prompt.tags?.length > 0 && (
                    <div className="prompt-tags">
                      {prompt.tags.map((tag) => (
                        <span key={tag} className="tag-chip">{tag}</span>
                      ))}
                    </div>
                  )}
                  
                  {/* Show collection badges */}
                  {(() => {
                    const promptCollections = collections.filter(c => c.promptIds.includes(prompt.id));
                    return promptCollections.length > 0 && (
                      <div className="prompt-collections">
                        <span className="collections-label">In collections:</span>
                        {promptCollections.map(collection => (
                          <span key={collection.id} className="collection-badge">
                            {collection.icon} {collection.name}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  <div className="prompt-meta">
                    Created:&nbsp;
                    {new Date(prompt.created_at).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
          </>
        )}
        
        {currentView === 'collections' && (
          <div className="collections-section">
            <h2>📁 Collections</h2>
            <p className="feature-description">Organize your prompts into collections for better management.</p>
            
            <div className="collections-grid">
              {/* Create New Collection Card */}
              <div className="collection-card new-collection" onClick={() => setShowCreateCollection(true)}>
                <div className="collection-icon">➕</div>
                <h3>Create New Collection</h3>
                <p>Group related prompts together</p>
              </div>
              
              {/* Existing Collections */}
              {collections.map(collection => (
                <div key={collection.id} className="collection-card" onClick={() => setSelectedCollection(collection)}>
                  <div className="collection-header">
                    <div className="collection-icon">{collection.icon}</div>
                    <button 
                      className="delete-collection-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCollection(collection.id);
                      }}
                      title="Delete collection"
                    >
                      🗑️
                    </button>
                  </div>
                  <h3>{collection.name}</h3>
                  <p>{collection.promptIds.length} prompt{collection.promptIds.length !== 1 ? 's' : ''}</p>
                  <div className="collection-prompts">
                    {collection.promptIds.slice(0, 3).map(promptId => {
                      const prompt = prompts.find(p => p.id === promptId);
                      return prompt ? (
                        <div key={promptId} className="collection-prompt-preview">
                          {prompt.title}
                        </div>
                      ) : null;
                    })}
                    {collection.promptIds.length > 3 && (
                      <div className="collection-more">+{collection.promptIds.length - 3} more</div>
                    )}
                  </div>
                  <div className="collection-footer">
                    <small>Click to view all prompts</small>
                  </div>
                </div>
              ))}
            </div>
            
            {/* Create Collection Modal */}
            {showCreateCollection && (
              <div className="create-collection-modal">
                <div className="modal-content">
                  <h3>Create New Collection</h3>
                  <div className="collection-form">
                    <div className="form-group">
                      <label>Collection Name</label>
                      <input 
                        type="text"
                        value={newCollectionName}
                        onChange={(e) => setNewCollectionName(e.target.value)}
                        placeholder="Enter collection name"
                        className="collection-name-input"
                      />
                    </div>
                    <div className="form-group">
                      <label>Icon</label>
                      <div className="icon-selector">
                        {['📁', '💼', '✨', '📚', '🎨', '⚙️', '🚀', '🔥'].map(icon => (
                          <button 
                            key={icon}
                            className={`icon-option ${newCollectionIcon === icon ? 'selected' : ''}`}
                            onClick={() => setNewCollectionIcon(icon)}
                          >
                            {icon}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="form-actions">
                      <button 
                        className="create-btn"
                        onClick={createCollection}
                        disabled={!newCollectionName.trim()}
                      >
                        Create Collection
                      </button>
                      <button 
                        className="cancel-btn"
                        onClick={() => {
                          setShowCreateCollection(false);
                          setNewCollectionName('');
                          setNewCollectionIcon('📁');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            {/* Collection View Modal */}
            {selectedCollection && (
              <div className="collection-view-modal">
                <div className="modal-content">
                  <div className="collection-view-header">
                    <h3>
                      <span className="collection-icon">{selectedCollection.icon}</span>
                      {selectedCollection.name}
                    </h3>
                    <button 
                      className="close-btn"
                      onClick={() => setSelectedCollection(null)}
                    >
                      ✕
                    </button>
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
                              <button 
                                className="remove-from-collection-btn"
                                onClick={() => {
                                  removePromptFromCollection(prompt.id, selectedCollection.id);
                                  setSelectedCollection({
                                    ...selectedCollection,
                                    promptIds: selectedCollection.promptIds.filter(id => id !== prompt.id)
                                  });
                                }}
                                title="Remove from collection"
                              >
                                ✕
                              </button>
                            </div>
                            <div className="prompt-item-content">
                              {prompt.content.slice(0, 200)}{prompt.content.length > 200 ? '...' : ''}
                            </div>
                            <div className="prompt-item-actions">
                              <button 
                                className="copy-prompt-btn"
                                onClick={() => copyToClipboard(prompt.content, prompt.title, prompt.id)}
                              >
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
        
        {currentView === 'analytics' && (
          <div className="analytics-section">
            <h2>📈 Analytics</h2>
            <p className="feature-description">Track your prompt usage and discover insights.</p>
            
            <div className="analytics-grid">
              <div className="analytics-card">
                <h3>🔥 Most Used Prompts</h3>
                <div className="analytics-list">
                  {prompts.slice(0, 5).map(prompt => (
                    <div key={prompt.id} className="analytics-item">
                      <span className="prompt-name">{prompt.title}</span>
                      <span className="usage-count">12 uses</span>
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="analytics-card">
                <h3>📅 Usage Over Time</h3>
                <div className="chart-placeholder">
                  <p>Chart visualization will show usage patterns over the last 30 days</p>
                </div>
              </div>
              
              <div className="analytics-card">
                <h3>🏷️ Popular Tags</h3>
                <div className="tag-cloud">
                  <span className="tag-item">email</span>
                  <span className="tag-item">creative</span>
                  <span className="tag-item">business</span>
                  <span className="tag-item">writing</span>
                </div>
              </div>
            </div>
          </div>
        )}
        
        {currentView === 'settings' && (
          <div className="settings-section">
            <h2>⚙️ Settings</h2>
            <p className="feature-description">Customize your PromptKeeper experience.</p>
            
            <div className="settings-groups">
              <div className="settings-group">
                <h3>🎨 Appearance</h3>
                <div className="setting-item">
                  <label>Theme</label>
                  <div className="theme-options">
                    <button 
                      className={`theme-btn ${theme === 'auto' ? 'active' : ''}`}
                      onClick={() => setTheme('auto')}
                    >
                      🌗 Auto
                    </button>
                    <button 
                      className={`theme-btn ${theme === 'light' ? 'active' : ''}`}
                      onClick={() => setTheme('light')}
                    >
                      ☀️ Light
                    </button>
                    <button 
                      className={`theme-btn ${theme === 'dark' ? 'active' : ''}`}
                      onClick={() => setTheme('dark')}
                    >
                      🌙 Dark
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="settings-group">
                <h3>📁 Prompt Storage</h3>
                <div className="setting-item cloud-status">
                  <label>Status</label>
                  <span className={`status-badge ${cloudStorage.connected ? 'connected' : 'disconnected'}`}>
                    {cloudStorage.connected ? 
                      `✅ Connected to ${cloudStorage.provider}` : 
                      '❌ Not Connected'
                    }
                  </span>
                </div>
                
                {!cloudStorage.connected ? (
                  <div className="destination-selector">
                    <p className="destination-help">
                      Choose where to save your prompts. You can select any local folder or a cloud storage folder (OneDrive, Google Drive, Dropbox, iCloud Drive, etc.).
                    </p>
                    <button 
                      className="destination-btn"
                      onClick={setPromptDestination}
                    >
                      📁 Set Prompt Destination
                    </button>
                  </div>
                ) : (
                  <div className="cloud-controls">
                    <div className="setting-item">
                      <label>Last Sync</label>
                      <span className="sync-time">
                        {cloudStorage.lastSync ? 
                          new Date(cloudStorage.lastSync).toLocaleString() : 
                          'Never'
                        }
                      </span>
                    </div>
                    <div className="setting-item">
                      <label>Auto Sync</label>
                      <input 
                        type="checkbox" 
                        checked={cloudStorage.autoSync}
                        onChange={(e) => setCloudStorage(prev => ({
                          ...prev,
                          autoSync: e.target.checked
                        }))}
                      />
                    </div>
                    <div className="cloud-actions">
                      <button className="sync-btn" onClick={syncToCloud}>
                        🔄 Sync Now
                      </button>
                      <button className="disconnect-btn" onClick={disconnectCloudStorage}>
                        🔌 Disconnect
                      </button>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="settings-group">
                <h3>💾 Data Management</h3>
                <div className="setting-item">
                  <label>Auto-backup</label>
                  <input type="checkbox" checked readOnly />
                  <span>Automatically backup prompts to local storage</span>
                </div>
                <div className="setting-item">
                  <label>Export Format</label>
                  <select>
                    <option>JSON</option>
                    <option>CSV</option>
                    <option>Markdown</option>
                  </select>
                </div>
              </div>
              
              <div className="settings-group">
                <h3>🔔 Notifications</h3>
                <div className="setting-item">
                  <label>Show copy confirmations</label>
                  <input type="checkbox" checked readOnly />
                </div>
                <div className="setting-item">
                  <label>Activity tracking</label>
                  <input type="checkbox" checked readOnly />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="app-footer" />
      
      {/* Custom Modal */}
      {modal.show && (
        <div className="modal-overlay" onClick={hideModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className={`modal-header ${modal.type}`}>
              <div className="modal-icon">
                {modal.type === 'success' && '✅'}
                {modal.type === 'error' && '❌'}
                {modal.type === 'warning' && '⚠️'}
                {modal.type === 'info' && 'ℹ️'}
              </div>
              <h3>{modal.title}</h3>
            </div>
            <div className="modal-body">
              <p style={{ whiteSpace: 'pre-line' }}>{modal.message}</p>
            </div>
            <div className="modal-footer">
              <button className="modal-btn" onClick={hideModal}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* First-Run Setup Modal */}
      {showFirstRunSetup && (
        <div className="modal-overlay first-run-modal">
          <div className="modal-content first-run-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header welcome">
              <div className="modal-icon">🎉</div>
              <h3>Welcome to PromptKeeper Pro!</h3>
            </div>
            <div className="modal-body">
              <p>Let's set up where to save your prompts. This ensures your prompts are safely stored and accessible.</p>
              
              <div className="first-run-options">
                <div className="setup-option">
                  <div className="option-icon">💾</div>
                  <div className="option-content">
                    <h4>Use Default Location</h4>
                    <p>Save prompts to Documents/PromptKeeper (recommended for most users)</p>
                  </div>
                  <button 
                    className="option-btn primary"
                    onClick={() => handleFirstRunSetup('useDefault')}
                  >
                    Use Default
                  </button>
                </div>
                
                <div className="setup-option">
                  <div className="option-icon">📁</div>
                  <div className="option-content">
                    <h4>Choose Custom Location</h4>
                    <p>Select any folder, including cloud storage (OneDrive, Google Drive, etc.)</p>
                  </div>
                  <button 
                    className="option-btn secondary"
                    onClick={() => handleFirstRunSetup('selectCustom')}
                  >
                    Choose Location
                  </button>
                </div>
              </div>
              
              <div className="first-run-skip">
                <p><small>You can always change this later in Settings.</small></p>
                <button 
                  className="skip-btn"
                  onClick={skipFirstRunSetup}
                >
                  Skip Setup (Use Browser Storage)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
