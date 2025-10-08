// electron/main.js
const path = require("path");
const fs   = require("fs");
const { app, BrowserWindow, ipcMain } = require("electron");
const FileSystemManager = require('./fileSystem');

// Fix for macOS Sequoia JIT crashes - compatible with App Store
if (process.platform === "darwin") {
  // Disable problematic Chromium features that cause JIT issues
  app.commandLine.appendSwitch('disable-features', 'VizServiceDisplayCompositor,OutOfProcessRasterization');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  
  // Enable JIT compilation - required for V8 on Apple Silicon
  app.commandLine.appendSwitch('js-flags', '--jitless');
  
  // Reduce memory pressure that can trigger JIT protection issues
  app.commandLine.appendSwitch('max-old-space-size', '4096');
}

const isDev = !app.isPackaged;

// Set app name for better title handling
app.setName("PromptKeeper Pro");

// Initialize FileSystemManager
const fileSystemManager = new FileSystemManager();

// Will set dock icon after app is ready

/* ─ helpers ──────────────────────────────────────────────── */
function getAssetPath(file) {
  // In dev: ../assets ; In prod: <Resources>/assets  (we'll copy via extraResources)
  return isDev
    ? path.join(__dirname, "../assets", file)
    : path.join(process.resourcesPath, "assets", file);
}

/* ─ create main window ───────────────────────────────────── */
function createWindow() {
  /* choose icon by platform (safe) */
  const iconPath = getAssetPath(
    process.platform === "darwin"
      ? "PromptKeeperAppIconLight.icns"
      : "PromptKeeperAppIconLight.ico"
  );

  console.log("Looking for icon at:", iconPath);
  console.log("Icon exists:", fs.existsSync(iconPath));

  const win = new BrowserWindow({
    width: 1050,
    height: 800,
    title: "PromptKeeper Pro",
    // Temporarily disable icon to prevent startup issues
    // icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      // MAS-friendly defaults
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js")
    }
  });

  /* Try to set dock icon after window is created */
  if (process.platform === "darwin") {
    // Add a delay to ensure app is fully initialized
    setTimeout(() => {
      // Try PNG version first as fallback
      const pngIconPath = getAssetPath("PromptKeeperAppIcon.png");
      
      if (fs.existsSync(pngIconPath)) {
        try { 
          app.dock.setIcon(pngIconPath);
          console.log("Dock icon set successfully with PNG:", pngIconPath); 
        }
        catch (err) { 
          console.warn("PNG dock icon load failed:", err);
          // Fallback to ICNS if PNG fails
          if (fs.existsSync(iconPath)) {
            try {
              app.dock.setIcon(iconPath);
              console.log("Dock icon set with ICNS fallback:", iconPath);
            } catch (err2) {
              console.warn("Both PNG and ICNS failed:", err2);
            }
          }
        }
      } else if (fs.existsSync(iconPath)) {
        try {
          app.dock.setIcon(iconPath);
          console.log("Dock icon set with ICNS:", iconPath);
        } catch (err) {
          console.warn("ICNS dock icon load failed:", err);
        }
      } else {
        console.warn("No icon files found for dock");
      }
    }, 1000);
  }

  win.once("ready-to-show", () => win.show());

  /* ─ load UI ─ */
  if (isDev) {
    win.loadURL("http://localhost:5173");
  } else {
    // Prefer packed path (works when assets are inside app.asar)
    const packed = path.join(app.getAppPath(), "frontend", "dist", "index.html");
    // Fallback to resources copy if you ever choose to unpack
    const unpacked = path.join(process.resourcesPath, "frontend", "dist", "index.html");

    const indexToLoad = fs.existsSync(packed) ? packed : unpacked;
    console.log("Loading UI from:", indexToLoad);

    win.loadFile(indexToLoad).catch(err => {
      console.error("FAILED to load UI:", err);
      const msg = encodeURIComponent("<h1>PromptKeeper failed to load.</h1>");
      win.loadURL(`data:text/html,${msg}`);
    });
  }
}

/* ─ app life-cycle ───────────────────────────────────────── */
app.whenReady().then(async () => {
  // Initialize file system manager
  try {
    const initResult = await fileSystemManager.initialize();
    console.log('FileSystemManager initialized:', initResult);
  } catch (error) {
    console.error('Failed to initialize FileSystemManager:', error);
  }
  
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

/* ─ IPC handlers for file system operations ─ */
ipcMain.handle('fs:detectCloudFolders', async () => {
  return await fileSystemManager.detectCloudFolders();
});

ipcMain.handle('fs:selectStorageLocation', async () => {
  const mainWindow = BrowserWindow.getFocusedWindow();
  return await fileSystemManager.selectStorageLocation(mainWindow);
});

ipcMain.handle('fs:connectToCloudProvider', async (event, provider) => {
  return await fileSystemManager.connectToCloudProvider(provider);
});

ipcMain.handle('fs:savePrompts', async (event, prompts) => {
  return await fileSystemManager.savePrompts(prompts);
});

ipcMain.handle('fs:loadPrompts', async () => {
  return await fileSystemManager.loadPrompts();
});

ipcMain.handle('fs:saveActivity', async (event, activities) => {
  return await fileSystemManager.saveActivity(activities);
});

ipcMain.handle('fs:loadActivity', async () => {
  return await fileSystemManager.loadActivity();
});

ipcMain.handle('fs:getStorageInfo', async () => {
  return fileSystemManager.getStorageInfo();
});

ipcMain.handle('fs:initialize', async () => {
  return await fileSystemManager.initialize();
});

ipcMain.handle('fs:migrateFromLocalStorage', async (event, localStorageData) => {
  return await fileSystemManager.migrateFromLocalStorage(localStorageData);
});

ipcMain.handle('fs:setupDefaultStorage', async () => {
  return await fileSystemManager.setupDefaultStorage();
});
