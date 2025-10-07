// electron/main.js
const path = require("path");
const fs   = require("fs");
const { app, BrowserWindow, nativeImage, Menu, dialog, ipcMain } = require("electron");

// Set app name IMMEDIATELY - before any other operations
app.setName("PromptKeeper");

const isDev = !app.isPackaged;

let mainWindow;

/* ─ helpers ──────────────────────────────────────────────── */
function getAssetPath(file) {
  return isDev
    ? path.join(__dirname, "../assets", file)
    : path.join(process.resourcesPath, "assets", file);
}

/* ─ create application menu ─────────────────────────────── */
function createMenu() {
  const template = [
    {
      label: 'PromptKeeper',
      submenu: [
        {
          label: 'About PromptKeeper',
          role: 'about'
        },
        { type: 'separator' },
        {
          label: 'Hide PromptKeeper',
          accelerator: 'Command+H',
          role: 'hide'
        },
        {
          label: 'Hide Others',
          accelerator: 'Command+Alt+H',
          role: 'hideothers'
        },
        {
          label: 'Show All',
          role: 'unhide'
        },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: 'Command+Q',
          click: () => {
            app.quit();
          }
        }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          label: 'New Prompt',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('new-prompt');
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Import Prompts',
          accelerator: 'CmdOrCtrl+I',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('import-prompts');
            }
          }
        },
        {
          label: 'Export Prompts',
          accelerator: 'CmdOrCtrl+E',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('export-prompts');
            }
          }
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          role: 'undo'
        },
        {
          label: 'Redo',
          accelerator: 'Shift+CmdOrCtrl+Z',
          role: 'redo'
        },
        { type: 'separator' },
        {
          label: 'Cut',
          accelerator: 'CmdOrCtrl+X',
          role: 'cut'
        },
        {
          label: 'Copy',
          accelerator: 'CmdOrCtrl+C',
          role: 'copy'
        },
        {
          label: 'Paste',
          accelerator: 'CmdOrCtrl+V',
          role: 'paste'
        },
        {
          label: 'Select All',
          accelerator: 'CmdOrCtrl+A',
          role: 'selectall'
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) {
              mainWindow.reload();
            }
          }
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.reloadIgnoringCache();
            }
          }
        },
        {
          label: 'Toggle Developer Tools',
          accelerator: process.platform === 'darwin' ? 'Alt+Command+I' : 'Ctrl+Shift+I',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.toggleDevTools();
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Actual Size',
          accelerator: 'CmdOrCtrl+0',
          role: 'resetzoom'
        },
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+Plus',
          role: 'zoomin'
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          role: 'zoomout'
        },
        { type: 'separator' },
        {
          label: 'Toggle Fullscreen',
          accelerator: process.platform === 'darwin' ? 'Ctrl+Command+F' : 'F11',
          role: 'togglefullscreen'
        }
      ]
    },
    {
      label: 'Window',
      submenu: [
        {
          label: 'Main Window',
          accelerator: 'CmdOrCtrl+1',
          click: () => {
            if (mainWindow) {
              if (mainWindow.isMinimized()) {
                mainWindow.restore();
              }
              mainWindow.show();
              mainWindow.focus();
            } else {
              createWindow();
            }
          }
        },
        {
          label: 'Minimize',
          accelerator: 'CmdOrCtrl+M',
          role: 'minimize'
        },
        {
          label: 'Close',
          accelerator: 'CmdOrCtrl+W',
          role: 'close'
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About PromptKeeper',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.send('show-about');
            }
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

/* ─ create main window ───────────────────────────────────── */
function createWindow() {
  /* choose icon by platform (safe) */
  const iconPath = getAssetPath(
    process.platform === "darwin"
      ? "icon.icns"
      : "PromptKeeperAppIconLight.ico"
  );

  /* macOS dock icon handling will be done in app.whenReady */

  mainWindow = new BrowserWindow({
    width: 1045,
    height: 800,
    title: "PromptKeeper",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: !isDev, // Enable security in production; allow localhost in dev
      preload: fs.existsSync(path.join(__dirname, "preload.js"))
        ? path.join(__dirname, "preload.js")
        : undefined
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  /* ─ load UI ─ */
  if (isDev) {
    console.log("Loading dev server at http://localhost:5173");
    mainWindow.loadURL("http://localhost:5173").then(() => {
      console.log("Successfully loaded dev server");
    }).catch(err => {
      console.error("Failed to load dev server:", err);
      mainWindow.loadURL("data:text/html,<h1 style='color:white;font-family:system-ui;text-align:center;padding:50px;'>Dev server failed to load. Make sure Vite is running on port 5173.</h1>");
    });
  } else {
    // ① unpacked path (if you set asarUnpack or asar:false)
    const unpacked = path.join(
      process.resourcesPath, "frontend", "dist", "index.html"
    );
    // ② packed path inside app.asar (default when asar:true)
    const packed   = path.join(
      app.getAppPath(), "frontend", "dist", "index.html"
    );

    const indexToLoad = fs.existsSync(unpacked) ? unpacked : packed;
    console.log("Loading UI from:", indexToLoad);

    mainWindow.loadFile(indexToLoad).catch(err => {
      console.error("FAILED to load UI:", err);
      mainWindow.loadURL("data:text/html,<h1>PromptKeeper failed to load.</h1>");
    });
  }
}

/* ─ app life-cycle ─────────────────────────────────────── */
app.whenReady().then(() => {
  // Create application menu first
  createMenu();

  // macOS: set dock icon with robust loading
  if (process.platform === "darwin") {
    const iconPath = path.resolve(__dirname, "../assets/icon.icns");
    console.log("Setting dock icon from:", iconPath);
    console.log("Icon exists:", fs.existsSync(iconPath));
    
    if (fs.existsSync(iconPath)) {
      try {
        // Method 1: Create from buffer (most reliable)
        const iconBuffer = fs.readFileSync(iconPath);
        const image = nativeImage.createFromBuffer(iconBuffer);
        if (!image.isEmpty()) {
          app.dock.setIcon(image);
          console.log("✅ Dock icon set successfully from buffer");
        } else {
          console.warn("Buffer image is empty, trying createFromPath...");
          // Method 2: Create from path
          const pathImage = nativeImage.createFromPath(iconPath);
          if (!pathImage.isEmpty()) {
            app.dock.setIcon(pathImage);
            console.log("✅ Dock icon set successfully from path");
          } else {
            console.warn("⚠️  Both buffer and path methods returned empty images - icon may be corrupted");
          }
        }
      } catch (err) {
        console.warn("❌ All icon loading methods failed:", err.message);
        // Don't fail silently - the app should still work without icon
      }
    } else {
      console.warn("❌ Icon file not found at:", iconPath);
    }
  }

  // Small delay to ensure dock icon is set before window creation
  setTimeout(createWindow, 100);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (mainWindow === null) {
    createWindow();
  } else if (mainWindow) {
    mainWindow.show();
  }
});

/* ─ IPC handlers ────────────────────────────────────────── */
// Handle JSON import
ipcMain.handle('import-json', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Prompts from JSON',
    filters: [
      { name: 'JSON Files', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] }
    ],
    properties: ['openFile']
  });

  if (!result.canceled && result.filePaths.length > 0) {
    try {
      const filePath = result.filePaths[0];
      const fileContent = fs.readFileSync(filePath, 'utf8');
      const jsonData = JSON.parse(fileContent);
      return { success: true, data: jsonData, filePath };
    } catch (error) {
      console.error('JSON import error:', error);
      return { success: false, error: error.message };
    }
  }
  return { success: false, canceled: true };
});
