// electron/main.js
const path = require("path");
const fs   = require("fs");
const { app, BrowserWindow, ipcMain, Menu, nativeImage, safeStorage } = require("electron");
const FileSystemManager = require('./fileSystem');
const { createAIService, toIpcResult } = require('./ai');

// Dev/test only: isolated profile so automated runs never touch real data or Keychain.
if (!app.isPackaged && process.env.PK_TEST_USER_DATA) {
  app.setPath('userData', process.env.PK_TEST_USER_DATA);
}

// FIX 5: read version and productName from package.json
const { version, productName: PKG_PRODUCT_NAME } = require('../package.json');
const APP_NAME = PKG_PRODUCT_NAME || "PromptKeeper Pro";

// Set app name IMMEDIATELY - before any other code
process.env.ELECTRON_APP_NAME = APP_NAME;
app.setName(APP_NAME);

setTimeout(() => {
  app.setName(APP_NAME);
}, 100);

// Fix for macOS Sequoia JIT crashes - compatible with App Store
function buildDockIcon() {
  try {
    const icnsPath = getAssetPath("promptkeeperpro.icns");

    let img = nativeImage.createFromPath(icnsPath);
    if (img && !img.isEmpty()) {
      return img;
    }

    try {
      const buf = require('fs').readFileSync(icnsPath);
      img = nativeImage.createFromBuffer(buf);
      if (img && !img.isEmpty()) {
        return img;
      }
    } catch (readErr) {
      console.warn("Reading ICNS buffer failed:", readErr);
    }

    console.warn("promptkeeperpro.icns did not load or is empty:", icnsPath);
  } catch (e) {
    console.warn("Failed to build dock icon:", e);
  }
  return null;
}

if (process.platform === "darwin") {
  app.commandLine.appendSwitch('disable-features',
    'VizServiceDisplayCompositor,OutOfProcessRasterization,CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  app.commandLine.appendSwitch('js-flags', '--jitless --max-old-space-size=4096');
  app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,VaapiIgnoreDriverChecks');
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  app.commandLine.appendSwitch('memory-pressure-off');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');

  if (process.mas) {
    app.commandLine.appendSwitch('enable-sandbox');
  }
}

const isDev = !app.isPackaged;

// FIX 5: use version from package.json
app.setAboutPanelOptions({
  applicationName: APP_NAME,
  applicationVersion: version,
  copyright: "© 2025 Tom Kramer"
});

let mainWindow = null;

function createApplicationMenu() {
  const appName = APP_NAME;

  const template = [
    {
      label: appName,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideothers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          label: 'New Prompt',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('menu:new-prompt');
          }
        },
        { type: 'separator' },
        {
          label: 'Import...',
          accelerator: 'CmdOrCtrl+I',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('menu:import');
          }
        },
        {
          label: 'Export...',
          accelerator: 'CmdOrCtrl+E',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('menu:export');
          }
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectall' },
        { type: 'separator' },
        {
          label: 'Find',
          accelerator: 'CmdOrCtrl+F',
          click: () => {
            // FIX 3: corrected channel name from 'menu:find' to 'menu:search'
            if (mainWindow) mainWindow.webContents.send('menu:search');
          }
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        {
          label: 'Open Window',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.show();
              mainWindow.focus();
            } else {
              createWindow();
            }
          }
        },
        { type: 'separator' },
        { role: 'minimize' },
        { role: 'close' },
        { type: 'separator' },
        { role: 'front' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: `About ${appName}`,
          click: () => {
            if (mainWindow) mainWindow.webContents.send('menu:about');
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

const fileSystemManager = new FileSystemManager();

function getAssetPath(file) {
  return isDev
    ? path.join(__dirname, "../assets", file)
    : path.join(process.resourcesPath, "assets", file);
}

function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  const iconPath = getAssetPath(
    process.platform === "darwin" ? "promptkeeperpro.icns" : "promptkeeperpro.ico"
  );

  mainWindow = new BrowserWindow({
    width: 1050,
    height: 800,
    title: APP_NAME,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      // MAS-friendly defaults — DO NOT change these
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js")
    }
  });

  if (process.platform === "darwin") {
    try {
      const img = buildDockIcon();
      if (img) app.dock.setIcon(img);
    } catch (err) {
      console.warn("Failed to set dock icon:", err);
    }
  }

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.on('closed', () => { mainWindow = null; });

  // FIX 4: right-click context menu
  (async () => {
    try {
      const { default: contextMenu } = await import('electron-context-menu');
      contextMenu({ window: mainWindow, showSaveImageAs: true, showInspectElement: false });
    } catch (e) {
      console.warn('electron-context-menu not available:', e.message);
    }
  })();

  if (isDev && process.env.PK_LOAD_DIST !== '1') {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    const packed   = path.join(app.getAppPath(), "frontend", "dist", "index.html");
    const unpacked = path.join(process.resourcesPath, "frontend", "dist", "index.html");
    const indexToLoad = fs.existsSync(packed) ? packed : unpacked;

    mainWindow.loadFile(indexToLoad).catch(err => {
      console.error("FAILED to load UI:", err);
      const msg = encodeURIComponent("<h1>PromptKeeper failed to load.</h1>");
      mainWindow.loadURL(`data:text/html,${msg}`);
    });
  }
}

app.whenReady().then(async () => {
  app.setName(APP_NAME);

  createApplicationMenu();

  if (process.platform === 'darwin') {
    try {
      const img = buildDockIcon();
      if (img) app.dock.setIcon(img);
    } catch (e) {
      console.warn('Dock icon set failed on app ready:', e);
    }
  }

  try {
    const initResult = await fileSystemManager.initialize();
    console.log('FileSystemManager initialized:', initResult);
  } catch (error) {
    console.error('Failed to initialize FileSystemManager:', error);
  }

  createWindow();

  // Dev/test only: drive the real window with a scripted smoke test.
  if (!app.isPackaged && process.env.PK_SMOKE_SCRIPT) {
    require(path.resolve(process.env.PK_SMOKE_SCRIPT))({ getWindow: () => mainWindow, app });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

/* ─ IPC handlers for file system operations ─ */
ipcMain.handle('fs:detectCloudFolders',     async ()               => await fileSystemManager.detectCloudFolders());
ipcMain.handle('fs:selectStorageLocation',  async ()               => await fileSystemManager.selectStorageLocation(BrowserWindow.getFocusedWindow()));
ipcMain.handle('fs:connectToCloudProvider', async (e, provider)    => await fileSystemManager.connectToCloudProvider(provider));
ipcMain.handle('fs:savePrompts',            async (e, prompts)     => await fileSystemManager.savePrompts(prompts));
ipcMain.handle('fs:loadPrompts',            async ()               => await fileSystemManager.loadPrompts());
ipcMain.handle('fs:saveActivity',           async (e, activities)  => await fileSystemManager.saveActivity(activities));
ipcMain.handle('fs:loadActivity',           async ()               => await fileSystemManager.loadActivity());
ipcMain.handle('fs:getStorageInfo',         async ()               => fileSystemManager.getStorageInfo());
ipcMain.handle('fs:initialize',             async ()               => await fileSystemManager.initialize());
ipcMain.handle('fs:migrateFromLocalStorage',async (e, data)        => await fileSystemManager.migrateFromLocalStorage(data));
ipcMain.handle('fs:setupDefaultStorage',    async ()               => await fileSystemManager.setupDefaultStorage());

// FIX 7: generic read/write for collections.json and future files
ipcMain.handle('fs:writeFile', async (e, filename, data) => await fileSystemManager.writeFile(filename, data));
ipcMain.handle('fs:readFile',  async (e, filename)       => await fileSystemManager.readFile(filename));

/* ─ IPC handlers for AI Coach / prompt runs (BYOK, main process only) ─ */
// Dev/test only. PK_AI_MOCK=1 replaces the network with a synthetic provider.
// PK_AI_FAKE_KEYCHAIN=1 also replaces OS key protection (automated runs); leave it unset to
// exercise the real Keychain / Windows DPAPI with mock network calls.
const devOnly = !app.isPackaged;
const mock = () => require('../tests/fixtures/mockProvider');
const aiService = createAIService({
  safeStorage: devOnly && process.env.PK_AI_FAKE_KEYCHAIN === '1' ? mock().fakeSafeStorage : safeStorage,
  userDataDir: app.getPath('userData'),
  fetchImpl: devOnly && process.env.PK_AI_MOCK === '1' ? mock().mockFetch : globalThis.fetch,
});

// Only the app's own window may call AI channels.
const fromMainWindow = (e) => !!mainWindow && !mainWindow.isDestroyed() && e.sender === mainWindow.webContents;
const aiHandle = (channel, fn) => ipcMain.handle(channel, (e, ...args) =>
  fromMainWindow(e) ? toIpcResult(Promise.resolve().then(() => fn(...args)))
                    : { ok: false, code: 'forbidden', message: 'Not allowed.' });

aiHandle('ai:status',       ()                => aiService.status());
aiHandle('ai:saveSettings', (settings)        => aiService.saveSettings(settings));
aiHandle('ai:setKey',       (provider, key)   => aiService.setKey(provider, key));
aiHandle('ai:clearKey',     (provider)        => aiService.clearKey(provider));
aiHandle('ai:coach',        (action, prompt)  => aiService.coach(action, prompt));
aiHandle('ai:run',          (input)           => aiService.run(input));

ipcMain.handle('fs:restorePromptsBackup', async () => await fileSystemManager.restorePromptsBackup());
