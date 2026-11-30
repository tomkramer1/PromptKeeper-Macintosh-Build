// electron/fileSystem.js
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const { app, dialog } = require('electron');
const os = require('os');
const { atomicWriteJson, readJson, isReadableJson } = require('./storeIO');

// Lazy so a test harness can redirect userData before first use.
const configPath = () => path.join(app.getPath('userData'), 'storage-config.json');
const PROMPTS_SCHEMA_VERSION = 2;
// Renderer may only read/write these files through the generic channel.
const GENERIC_FILES = new Set(['collections.json']);

class FileSystemManager {
  constructor() {
    this.currentStorageLocation = null;
    this.storageType = 'localStorage'; // 'localStorage' | 'file'
    this.isFirstRun = false;
    // Set when prompts.json exists but cannot be read. Saves are refused until the
    // user restores, so an empty in-memory list can never replace a good library.
    this.promptsLoadError = null;
  }

  promptsPath() {
    return path.join(this.currentStorageLocation, 'prompts.json');
  }

  saveConfig() {
    try {
      fsSync.writeFileSync(configPath(), JSON.stringify({ currentStorageLocation: this.currentStorageLocation }), 'utf8');
    } catch (err) {
      console.error('Failed to save storage config:', err);
    }
  }

  // Initialize storage - load persisted config first, then set up default if none exists
  async initialize() {
    try {
      // FIX 2: Check if we have a saved storage-config.json
      if (fsSync.existsSync(configPath())) {
        try {
          const raw = fsSync.readFileSync(configPath(), 'utf8');
          const cfg = JSON.parse(raw);
          if (cfg.currentStorageLocation) {
            // Keep the chosen library even if it can't be opened right now (unmounted drive,
            // cloud folder offline, macOS sandbox access lost after relaunch). Never switch to
            // another folder silently: loadPrompts reports it and saves stay paused.
            // Only a missing *default* folder is recreated, since that is the same location.
            const missingDefault = cfg.currentStorageLocation === this.defaultPath()
              && !fsSync.existsSync(cfg.currentStorageLocation);
            if (!missingDefault) {
              this.currentStorageLocation = cfg.currentStorageLocation;
              this.storageType = 'file';
              return { success: true, isFirstRun: false };
            }
          }
        } catch {
          // Corrupt config — fall through to default setup
        }
      }

      // No valid saved config found — first run
      this.isFirstRun = true;
      await this.setupDefaultStorage();

      return { success: true, isFirstRun: this.isFirstRun };
    } catch (error) {
      console.error('Failed to initialize storage:', error);
      return { success: false, error: error.message };
    }
  }

  // Set up default storage in Documents/PromptKeeper
  defaultPath() {
    // PK_TEST_STORAGE_DIR: isolated storage for dev/test runs only.
    return (!app.isPackaged && process.env.PK_TEST_STORAGE_DIR) || path.join(os.homedir(), 'Documents', 'PromptKeeper');
  }

  // Locks saving (like a damaged file) when the library folder can't be read and written.
  async checkFolder() {
    try {
      await fs.access(this.currentStorageLocation, fsSync.constants.R_OK | fsSync.constants.W_OK);
      return null;
    } catch (err) {
      const why = err.code === 'ENOENT' ? 'it was not found' : 'PromptKeeper no longer has permission to use it';
      this.promptsLoadError = `The library folder "${this.currentStorageLocation}" can't be opened (${why}).`;
      return { success: false, locked: true, folderUnavailable: true, error: this.promptsLoadError };
    }
  }

  async setupDefaultStorage() {
    try {
      const defaultPath = this.defaultPath();

      try {
        await fs.access(defaultPath);
      } catch {
        await fs.mkdir(defaultPath, { recursive: true });
      }

      this.currentStorageLocation = defaultPath;
      this.storageType = 'file';
      this.saveConfig(); // FIX 2: persist

      return {
        success: true,
        path: defaultPath,
        provider: 'Local Default',
        displayPath: defaultPath,
        isDefault: true
      };
    } catch (error) {
      console.error('Failed to setup default storage:', error);
      throw error;
    }
  }

  // Detect common cloud storage folders on macOS
  async detectCloudFolders() {
    const homeDir = os.homedir();
    const possibleCloudPaths = {
      'OneDrive': [
        path.join(homeDir, 'OneDrive'),
        path.join(homeDir, 'OneDrive - Personal'),
        path.join(homeDir, 'OneDrive - Business'),
      ],
      'Google Drive': [
        path.join(homeDir, 'Google Drive'),
        path.join(homeDir, 'GoogleDrive'),
        '/Volumes/GoogleDrive',
      ],
      'Dropbox': [
        path.join(homeDir, 'Dropbox'),
        path.join(homeDir, 'Dropbox (Personal)'),
        path.join(homeDir, 'Dropbox (Business)'),
      ],
      'iCloud': [
        path.join(homeDir, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'),
        path.join(homeDir, 'iCloud Drive'),
      ]
    };

    const availableProviders = {};

    for (const [provider, paths] of Object.entries(possibleCloudPaths)) {
      for (const cloudPath of paths) {
        try {
          const stats = await fs.stat(cloudPath);
          if (stats.isDirectory()) {
            availableProviders[provider] = cloudPath;
            break;
          }
        } catch {
          // Path doesn't exist, continue checking
        }
      }
    }

    return availableProviders;
  }

  // Show folder picker dialog
  async selectStorageLocation(mainWindow) {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Storage Location for PromptKeeper',
      message: 'Choose where to store your prompts (local folder or cloud storage folder)',
      buttonLabel: 'Select Folder'
    });

    if (!result.canceled && result.filePaths.length > 0) {
      const selectedPath = result.filePaths[0];
      return await this.setStorageLocation(selectedPath);
    }

    return null;
  }

  // Set storage location and create PromptKeeper folder if needed
  async setStorageLocation(folderPath) {
    try {
      const promptKeeperPath = path.join(folderPath, 'PromptKeeper');

      try {
        await fs.access(promptKeeperPath);
      } catch {
        await fs.mkdir(promptKeeperPath, { recursive: true });
      }

      this.currentStorageLocation = promptKeeperPath;
      this.storageType = 'file';
      this.promptsLoadError = null;
      this.saveConfig(); // FIX 2: persist

      // Detect if this is a cloud storage folder
      const cloudProviders = await this.detectCloudFolders();
      let detectedProvider = 'Local Folder';

      for (const [provider, cloudPath] of Object.entries(cloudProviders)) {
        if (folderPath.startsWith(cloudPath)) {
          detectedProvider = provider;
          break;
        }
      }

      return {
        success: true,
        path: promptKeeperPath,
        provider: detectedProvider,
        displayPath: folderPath
      };
    } catch (error) {
      console.error('Failed to set storage location:', error);
      return { success: false, error: error.message };
    }
  }

  // Connect to cloud provider by finding its folder
  async connectToCloudProvider(provider) {
    const cloudFolders = await this.detectCloudFolders();

    if (!cloudFolders[provider]) {
      return {
        success: false,
        error: `${provider} folder not found. Please install ${provider} or ensure it's properly set up.`
      };
    }

    return await this.setStorageLocation(cloudFolders[provider]);
  }

  // Save prompts to file (atomic; keeps prompts.json.bak as the last good copy)
  async savePrompts(prompts) {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }
    if (this.promptsLoadError) {
      return { success: false, locked: true, error: `Not saved: ${this.promptsLoadError} Restore from backup in Settings first.` };
    }
    if (!Array.isArray(prompts)) {
      return { success: false, error: 'Expected a list of prompts' };
    }

    try {
      const filePath = this.promptsPath();
      const current = await readJson(filePath);
      const stored = current.exists && Array.isArray(current.data?.prompts) ? current.data.prompts : [];

      // One-time recoverable copy before the first schema-2 write over a legacy file.
      if (current.exists && (current.data?.schemaVersion || 1) < PROMPTS_SCHEMA_VERSION) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        await fs.copyFile(filePath, path.join(this.currentStorageLocation, `prompts.v1-backup-${stamp}.json`));
      }

      // A caller that omits `responses` keeps the stored ones; an explicit [] clears them.
      const storedById = new Map(stored.map(p => [String(p.id), p]));
      const merged = prompts.map(p => {
        const prev = storedById.get(String(p.id));
        return (!('responses' in p) && prev && Array.isArray(prev.responses))
          ? { ...p, responses: prev.responses }
          : p;
      });

      await atomicWriteJson(filePath, {
        version: '1.0.0-pro',
        schemaVersion: PROMPTS_SCHEMA_VERSION,
        exportDate: new Date().toISOString(),
        prompts: merged
      });

      return { success: true, path: filePath, message: `Prompts saved to ${this.currentStorageLocation}` };
    } catch (error) {
      console.error('Failed to save prompts:', error.message);
      return { success: false, error: error.message };
    }
  }

  // Load prompts from file
  async loadPrompts() {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    const folderProblem = await this.checkFolder();
    if (folderProblem) return folderProblem;

    try {
      const { exists, data } = await readJson(this.promptsPath());
      if (!exists) {
        this.promptsLoadError = null;
        return { success: true, prompts: [], message: 'No existing prompts file found, starting fresh' };
      }
      const list = Array.isArray(data) ? data : data?.prompts;
      if (!Array.isArray(list)) {
        const err = new Error('prompts.json has an unexpected format.');
        err.backupAvailable = await isReadableJson(`${this.promptsPath()}.bak`);
        throw err;
      }
      this.promptsLoadError = null;
      return {
        success: true,
        prompts: list,
        version: data.version,
        schemaVersion: data.schemaVersion || 1,
        message: `Prompts loaded from ${this.currentStorageLocation}`
      };
    } catch (error) {
      console.error('Failed to load prompts:', error.message);
      this.promptsLoadError = error.message;
      return { success: false, locked: true, backupAvailable: !!error.backupAvailable, error: error.message };
    }
  }

  // Replace a damaged prompts.json with prompts.json.bak. The damaged file is kept aside.
  async restorePromptsBackup() {
    if (!this.currentStorageLocation) return { success: false, error: 'No storage location set' };
    const filePath = this.promptsPath();
    const bak = `${filePath}.bak`;
    try {
      const { exists, data } = await readJson(bak);
      if (!exists || !Array.isArray(Array.isArray(data) ? data : data?.prompts)) {
        return { success: false, error: 'No usable backup found.' };
      }
      if (fsSync.existsSync(filePath)) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        await fs.rename(filePath, `${filePath}.damaged-${stamp}`);
      }
      await atomicWriteJson(filePath, data, { keepBackup: false });
      this.promptsLoadError = null;
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // Save activity log
  async saveActivity(activities) {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      await atomicWriteJson(path.join(this.currentStorageLocation, 'activity.json'), activities, { keepBackup: false });
      return { success: true };
    } catch (error) {
      console.error('Failed to save activity:', error.message);
      return { success: false, error: error.message };
    }
  }

  // Load activity log
  async loadActivity() {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      const { exists, data } = await readJson(path.join(this.currentStorageLocation, 'activity.json'));
      return { success: true, activities: exists && Array.isArray(data) ? data : [] };
    } catch (error) {
      console.error('Failed to load activity:', error.message);
      return { success: false, error: error.message };
    }
  }

  // Generic write to storage location (allowlisted names only)
  async writeFile(filename, data) {
    if (!this.currentStorageLocation) {
      return { success: false, error: 'No storage location set' };
    }
    if (!GENERIC_FILES.has(filename)) {
      return { success: false, error: 'File not allowed' };
    }
    try {
      const filePath = path.join(this.currentStorageLocation, filename);
      await atomicWriteJson(filePath, data);
      return { success: true, path: filePath };
    } catch (error) {
      console.error(`Failed to write ${filename}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  // Generic read from storage location (allowlisted names only)
  async readFile(filename) {
    if (!this.currentStorageLocation) {
      return { success: false, error: 'No storage location set' };
    }
    if (!GENERIC_FILES.has(filename)) {
      return { success: false, error: 'File not allowed' };
    }
    try {
      const { data } = await readJson(path.join(this.currentStorageLocation, filename));
      return { success: true, data };
    } catch (error) {
      console.error(`Failed to read ${filename}:`, error.message);
      return { success: false, error: error.message };
    }
  }

  // Legacy channel. The renderer now merges localStorage into the file library itself;
  // this only seeds an empty library and never overwrites existing prompts.
  async migrateFromLocalStorage(localStorageData) {
    if (!this.currentStorageLocation || this.storageType !== 'file') {
      return { success: false, error: 'No file storage location set' };
    }
    const existing = await this.loadPrompts();
    if (!existing.success) return existing;
    if (existing.prompts.length > 0) {
      return { success: false, error: 'Library already has prompts; use merge import instead.' };
    }
    const saved = await this.savePrompts(localStorageData?.prompts || []);
    if (!saved.success) return saved;
    if (localStorageData?.activity?.length) await this.saveActivity(localStorageData.activity);
    return { success: true, message: `Migrated ${localStorageData?.prompts?.length || 0} prompts to file storage` };
  }

  // Get current storage info
  getStorageInfo() {
    const isCloudStorage = this.currentStorageLocation && (
      this.currentStorageLocation.includes('OneDrive') ||
      this.currentStorageLocation.includes('Google Drive') ||
      this.currentStorageLocation.includes('Dropbox') ||
      this.currentStorageLocation.includes('CloudDocs') ||
      this.currentStorageLocation.includes('iCloud')
    );

    return {
      type: this.storageType,
      location: this.currentStorageLocation,
      isCloudStorage,
      isConfigured: this.currentStorageLocation !== null,
      isFirstRun: this.isFirstRun,
      promptsFile: this.currentStorageLocation ? this.promptsPath() : null,
      promptsLoadError: this.promptsLoadError
    };
  }
}

module.exports = FileSystemManager;
