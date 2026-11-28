// electron/preload.js
const { contextBridge, ipcRenderer } = require('electron');

// FIX 5: expose app version
const pkgVersion = (() => {
  try { return require('../package.json').version; } catch { return '1.1.4'; }
})();

contextBridge.exposeInMainWorld('electronAPI', {
  // System info
  platform: process.platform,
  versions: process.versions,

  // FIX 5: app version for About modal
  appVersion: process.env.npm_package_version || pkgVersion,

  // FIX 3: menu IPC bridges
  onNewPrompt:     (cb) => ipcRenderer.on('menu:new-prompt', cb),
  onImportPrompts: (cb) => ipcRenderer.on('menu:import',     cb),
  onExportPrompts: (cb) => ipcRenderer.on('menu:export',     cb),
  onSearchFocus:   (cb) => ipcRenderer.on('menu:search',     cb),
  onAbout:         (cb) => ipcRenderer.on('menu:about',      cb),

  // File system operations
  fs: {
    detectCloudFolders:      ()               => ipcRenderer.invoke('fs:detectCloudFolders'),
    selectStorageLocation:   ()               => ipcRenderer.invoke('fs:selectStorageLocation'),
    connectToCloudProvider:  (provider)       => ipcRenderer.invoke('fs:connectToCloudProvider', provider),
    savePrompts:             (prompts)        => ipcRenderer.invoke('fs:savePrompts', prompts),
    loadPrompts:             ()               => ipcRenderer.invoke('fs:loadPrompts'),
    saveActivity:            (activities)     => ipcRenderer.invoke('fs:saveActivity', activities),
    loadActivity:            ()               => ipcRenderer.invoke('fs:loadActivity'),
    getStorageInfo:          ()               => ipcRenderer.invoke('fs:getStorageInfo'),
    initialize:              ()               => ipcRenderer.invoke('fs:initialize'),
    migrateFromLocalStorage: (data)          => ipcRenderer.invoke('fs:migrateFromLocalStorage', data),
    setupDefaultStorage:     ()               => ipcRenderer.invoke('fs:setupDefaultStorage'),
    // FIX 7: generic file read/write for collections persistence
    writeFile:               (name, data)    => ipcRenderer.invoke('fs:writeFile', name, data),
    readFile:                (name)          => ipcRenderer.invoke('fs:readFile', name),
    restorePromptsBackup:    ()              => ipcRenderer.invoke('fs:restorePromptsBackup'),
  },

  // AI Coach + prompt runs. Every call resolves to { ok, data } or { ok:false, code, message }.
  // Keys go in, never come back out.
  ai: {
    status:       ()                => ipcRenderer.invoke('ai:status'),
    saveSettings: (settings)        => ipcRenderer.invoke('ai:saveSettings', settings),
    setKey:       (provider, key)   => ipcRenderer.invoke('ai:setKey', provider, key),
    clearKey:     (provider)        => ipcRenderer.invoke('ai:clearKey', provider),
    coach:        (action, prompt)  => ipcRenderer.invoke('ai:coach', action, prompt),
    run:          (input)           => ipcRenderer.invoke('ai:run', input),
  }
});

console.log('PromptKeeper preload script loaded with file system APIs');
