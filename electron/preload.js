// electron/preload.js
const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // System info
  platform: process.platform,
  versions: process.versions,
  
  // File system operations
  fs: {
    detectCloudFolders: () => ipcRenderer.invoke('fs:detectCloudFolders'),
    selectStorageLocation: () => ipcRenderer.invoke('fs:selectStorageLocation'),
    connectToCloudProvider: (provider) => ipcRenderer.invoke('fs:connectToCloudProvider', provider),
    savePrompts: (prompts) => ipcRenderer.invoke('fs:savePrompts', prompts),
    loadPrompts: () => ipcRenderer.invoke('fs:loadPrompts'),
    saveActivity: (activities) => ipcRenderer.invoke('fs:saveActivity', activities),
    loadActivity: () => ipcRenderer.invoke('fs:loadActivity'),
    getStorageInfo: () => ipcRenderer.invoke('fs:getStorageInfo'),
    initialize: () => ipcRenderer.invoke('fs:initialize'),
    migrateFromLocalStorage: (data) => ipcRenderer.invoke('fs:migrateFromLocalStorage', data),
    setupDefaultStorage: () => ipcRenderer.invoke('fs:setupDefaultStorage')
  }
});

console.log('PromptKeeper preload script loaded with file system APIs');
