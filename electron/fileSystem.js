// electron/fileSystem.js
const fs = require('fs').promises;
const path = require('path');
const { dialog } = require('electron');
const os = require('os');

class FileSystemManager {
  constructor() {
    this.currentStorageLocation = null;
    this.storageType = 'localStorage'; // 'localStorage' | 'file'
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
        } catch (error) {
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
      
      // Create PromptKeeper subfolder if it doesn't exist
      try {
        await fs.access(promptKeeperPath);
      } catch (error) {
        await fs.mkdir(promptKeeperPath, { recursive: true });
      }

      this.currentStorageLocation = promptKeeperPath;
      this.storageType = 'file';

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
      return {
        success: false,
        error: error.message
      };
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

  // Save prompts to file
  async savePrompts(prompts) {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      const filePath = path.join(this.currentStorageLocation, 'prompts.json');
      const backup = {
        version: '1.0.0-pro',
        exportDate: new Date().toISOString(),
        prompts: prompts
      };
      
      await fs.writeFile(filePath, JSON.stringify(backup, null, 2), 'utf8');
      
      return { 
        success: true, 
        path: filePath,
        message: `Prompts saved to ${this.currentStorageLocation}`
      };
    } catch (error) {
      console.error('Failed to save prompts:', error);
      return { 
        success: false, 
        error: error.message 
      };
    }
  }

  // Load prompts from file
  async loadPrompts() {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      const filePath = path.join(this.currentStorageLocation, 'prompts.json');
      
      try {
        await fs.access(filePath);
      } catch (error) {
        // File doesn't exist yet, return empty array
        return { 
          success: true, 
          prompts: [],
          message: 'No existing prompts file found, starting fresh'
        };
      }

      const fileContent = await fs.readFile(filePath, 'utf8');
      const data = JSON.parse(fileContent);
      
      return { 
        success: true, 
        prompts: data.prompts || [],
        version: data.version,
        message: `Prompts loaded from ${this.currentStorageLocation}`
      };
    } catch (error) {
      console.error('Failed to load prompts:', error);
      return { 
        success: false, 
        error: error.message 
      };
    }
  }

  // Save activity log
  async saveActivity(activities) {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      const filePath = path.join(this.currentStorageLocation, 'activity.json');
      await fs.writeFile(filePath, JSON.stringify(activities, null, 2), 'utf8');
      return { success: true };
    } catch (error) {
      console.error('Failed to save activity:', error);
      return { success: false, error: error.message };
    }
  }

  // Load activity log
  async loadActivity() {
    if (this.storageType !== 'file' || !this.currentStorageLocation) {
      return { success: false, error: 'No file storage location set' };
    }

    try {
      const filePath = path.join(this.currentStorageLocation, 'activity.json');
      
      try {
        await fs.access(filePath);
      } catch (error) {
        return { success: true, activities: [] };
      }

      const fileContent = await fs.readFile(filePath, 'utf8');
      const activities = JSON.parse(fileContent);
      
      return { success: true, activities };
    } catch (error) {
      console.error('Failed to load activity:', error);
      return { success: false, error: error.message };
    }
  }

  // Get current storage info
  getStorageInfo() {
    return {
      type: this.storageType,
      location: this.currentStorageLocation,
      isCloudStorage: this.currentStorageLocation && (
        this.currentStorageLocation.includes('OneDrive') ||
        this.currentStorageLocation.includes('Google Drive') ||
        this.currentStorageLocation.includes('Dropbox') ||
        this.currentStorageLocation.includes('CloudDocs') ||
        this.currentStorageLocation.includes('iCloud')
      )
    };
  }
}

module.exports = FileSystemManager;