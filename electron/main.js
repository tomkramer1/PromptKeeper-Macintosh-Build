// electron/main.js
const path = require("path");
const fs   = require("fs");
const { app, BrowserWindow } = require("electron");

const isDev = !app.isPackaged;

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

  const win = new BrowserWindow({
    width: 1000,
    height: 800,
    title: "PromptKeeper",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      // MAS-friendly defaults
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: (() => {
        const p = path.join(__dirname, "preload.js");
        return fs.existsSync(p) ? p : undefined;
      })()
    }
  });

  /* macOS dock icon - don't crash if invalid */
  if (process.platform === "darwin" && fs.existsSync(iconPath)) {
    try { app.dock.setIcon(iconPath); }
    catch (err) { console.warn("Dock icon load failed:", err); }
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
app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
