// electron/main.js
const path = require("path");
const fs   = require("fs");
const { app, BrowserWindow, nativeImage } = require("electron");

const isDev = !app.isPackaged;

/* ─ helpers ──────────────────────────────────────────────── */
function getAssetPath(file) {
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

  /* macOS dock icon - set before window creation */
  if (process.platform === "darwin" && fs.existsSync(iconPath)) {
    try { app.dock.setIcon(iconPath); }
    catch (err) { console.warn("Dock icon load failed:", err); }
  }

  const win = new BrowserWindow({
    width: 1045,
    height: 800,
    title: "PromptKeeper",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      preload: fs.existsSync(path.join(__dirname, "preload.js"))
        ? path.join(__dirname, "preload.js")
        : undefined
    }
  });

  win.once("ready-to-show", () => win.show());

  /* ─ load UI ─ */
  if (isDev) {
    win.loadURL("http://localhost:5173");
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

    win.loadFile(indexToLoad).catch(err => {
      console.error("FAILED to load UI:", err);
      win.loadURL("data:text/html,<h1>PromptKeeper failed to load.</h1>");
    });
  }
}

/* ─ app life-cycle ─────────────────────────────────────── */
app.whenReady().then(() => {
  // Force set dock icon on macOS with absolute path
  if (process.platform === "darwin") {
    const iconPath = path.resolve(__dirname, "../assets/PromptKeeperAppIconLight.icns");
    console.log("Setting dock icon from:", iconPath);
    console.log("Icon exists:", fs.existsSync(iconPath));
    if (fs.existsSync(iconPath)) {
      try {
        // Use nativeImage for better icon handling
        const image = nativeImage.createFromPath(iconPath);
        if (!image.isEmpty()) {
          app.dock.setIcon(image);
          console.log("Dock icon set successfully with nativeImage");
        } else {
          console.warn("Failed to create nativeImage from icon path");
        }
      }
      catch (err) { console.warn("App dock icon load failed:", err); }
    }
  }
  
  // Small delay to ensure dock icon is set before window creation
  setTimeout(createWindow, 100);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
