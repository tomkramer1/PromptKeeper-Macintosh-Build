const { app, BrowserWindow } = require("electron");
const path  = require("path");
const fs    = require("fs");
const { spawn } = require("child_process");

const isDev        = !app.isPackaged;
const projectRoot  = path.join(__dirname, "..");
const backendEntry = path.join(projectRoot, "backend", "main.py");

// Expose API base-URL to Vite while dev-server is running
if (isDev) process.env.VITE_API_URL = "http://localhost:18000";

let pythonProc;   // will hold the FastAPI child process

function createWindow () {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    center: true,
    webPreferences: { preload: path.join(__dirname, "preload.js") }
  });

  if (isDev) {
    win.loadURL("http://localhost:5173");
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(path.join(projectRoot, "frontend", "dist", "index.html"));
  }
}

app.whenReady().then(() => {
  /* ── Build a *proper* SQLite URI in the user profile dir ───────────── */
  const dbDir  = path.join(app.getPath("appData"), "promptkeeper-desktop");
  fs.mkdirSync(dbDir, { recursive: true });

  const dbFile = path.join(dbDir, "promptkeeper.db");
  const dbUri  = encodeURI("file:" + dbFile);            // percent-escape spaces
  const dbUrl  = `sqlite:///${dbUri}?cache=shared&mode=rwc`;
  console.log("DB-URL:", dbUrl);

  /* ── Launch the FastAPI backend via Uvicorn ─────────────────────────── */
  pythonProc = spawn("python3", [backendEntry], {
    cwd : projectRoot,
    env : { ...process.env, PYTHONPATH: projectRoot, PORT: "18000", DATABASE_URL: dbUrl },
    stdio: "inherit"
  }).on("error", err => console.error("Failed to start backend:", err));

  /* ── Finally open the front-end window ──────────────────────────────── */
  createWindow();
});

app.on("before-quit", () => pythonProc?.kill());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
