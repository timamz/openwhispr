// One-time move of a source checkout's development profile into the packaged
// app's profile, so the installed OpenWhispr.app starts with the same settings,
// prompts, hotkeys, history and API keys.
//
//   npx electron scripts/personal/migrate-dev-profile.js [--force]
//
// Quit every OpenWhispr instance first. The development profile is only read,
// never changed. An existing packaged profile is kept unless --force is given,
// in which case it is renamed to open-whispr.backup-<timestamp> first.
//
// What moves:
// - ~/Library/Application Support/OpenWhispr-development -> .../open-whispr,
//   without Chromium caches; transcriptions-dev.db becomes transcriptions.db.
// - Renderer settings: development runs keep localStorage under the Vite origin
//   (http://localhost:5183); the packaged app reads it under file://.
// - ~/.cache/openwhispr/qdrant-data-dev -> qdrant-data (note search index).
// API keys are encrypted with a master key in the macOS keychain (service
// "OpenWhispr"), which both builds share; macOS asks once to allow the app.
const { app, BrowserWindow, session } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DEV_SERVER_URL } = require("../../src/helpers/devServerManager");

const force = process.argv.includes("--force");
const appData = app.getPath("appData");
const SOURCE = path.join(appData, "OpenWhispr-development");
// The packaged app's profile is named after package.json (Electron's app name),
// not electron-builder's productName.
const packageJson = require("../../package.json");
const TARGET = path.join(appData, packageJson.productName || packageJson.name);
const CACHE_ROOT = path.join(os.homedir(), ".cache", "openwhispr");

const SKIPPED = new Set([
  "Cache",
  "Code Cache",
  "GPUCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
  "Shared Dictionary",
  "DevToolsActivePort",
  "SingletonCookie",
  "SingletonLock",
  "SingletonSocket",
  "sidecar-pids",
  // A stale production database from before the profile was isolated; the
  // development run wrote transcriptions-dev.db.
  "transcriptions.db",
  "transcriptions.db-wal",
  "transcriptions.db-shm",
]);

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

function fail(message) {
  console.error(`migrate-dev-profile: ${message}`);
  app.exit(1);
}

function profileInUse(dir) {
  try {
    const lock = fs.readlinkSync(path.join(dir, "SingletonLock"));
    const pid = Number(lock.split("-").pop());
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function copyProfile() {
  if (!fs.existsSync(SOURCE)) return fail(`no development profile at ${SOURCE}`);
  if (profileInUse(SOURCE) || profileInUse(TARGET)) {
    return fail("OpenWhispr is running. Quit it (and any `npm run dev`) first.");
  }
  if (fs.existsSync(TARGET)) {
    if (!force) {
      return fail(`${TARGET} already exists. Re-run with --force to replace it (it is backed up).`);
    }
    const backup = `${TARGET}.backup-${stamp()}`;
    fs.renameSync(TARGET, backup);
    console.log(`Backed up the existing packaged profile to ${backup}`);
  }

  fs.cpSync(SOURCE, TARGET, {
    recursive: true,
    filter: (src) => path.dirname(src) !== SOURCE || !SKIPPED.has(path.basename(src)),
  });
  for (const suffix of ["", "-wal", "-shm"]) {
    const from = path.join(TARGET, `transcriptions-dev.db${suffix}`);
    if (fs.existsSync(from)) fs.renameSync(from, path.join(TARGET, `transcriptions.db${suffix}`));
  }
  console.log(`Copied ${SOURCE} -> ${TARGET}`);

  const devIndex = path.join(CACHE_ROOT, "qdrant-data-dev");
  const prodIndex = path.join(CACHE_ROOT, "qdrant-data");
  if (fs.existsSync(devIndex)) {
    if (fs.existsSync(prodIndex)) fs.renameSync(prodIndex, `${prodIndex}.backup-${stamp()}`);
    fs.cpSync(devIndex, prodIndex, { recursive: true });
    console.log(`Copied ${devIndex} -> ${prodIndex}`);
  }
  return true;
}

// Must run before "ready": Chromium opens the profile at startup.
const copied = copyProfile();
if (copied) app.setPath("userData", TARGET);

const BLANK_PAGE = "<!doctype html><meta charset=utf-8><title>migrate</title>";
const READ_ALL = `JSON.stringify(Object.fromEntries(
  Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])
))`;

async function migrateLocalStorage() {
  // Serve a blank page for the Vite origin so its localStorage can be read
  // without a dev server.
  session.defaultSession.protocol.handle(
    "http",
    () => new Response(BLANK_PAGE, { headers: { "content-type": "text/html" } })
  );
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });

  await win.loadURL(DEV_SERVER_URL);
  const entries = JSON.parse(await win.webContents.executeJavaScript(READ_ALL));
  const count = Object.keys(entries).length;
  if (count === 0) throw new Error(`no settings found under ${DEV_SERVER_URL}`);

  const blankFile = path.join(os.tmpdir(), `openwhispr-migrate-${process.pid}.html`);
  fs.writeFileSync(blankFile, BLANK_PAGE);
  try {
    await win.loadFile(blankFile);
    const written = await win.webContents.executeJavaScript(`(() => {
      const entries = ${JSON.stringify(entries)};
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
      return localStorage.length;
    })()`);
    if (written < count) throw new Error(`wrote ${written} of ${count} settings`);
  } finally {
    fs.rmSync(blankFile, { force: true });
  }
  session.defaultSession.flushStorageData();
  console.log(`Moved ${count} renderer settings from ${DEV_SERVER_URL} to file://`);
  win.destroy();
}

if (copied) {
  app.on("window-all-closed", () => {});
  app
    .whenReady()
    .then(migrateLocalStorage)
    // Give LevelDB a moment to write the flushed settings before exiting.
    .then(() => setTimeout(() => app.exit(0), 1500))
    .catch((error) => fail(error.message));
}
