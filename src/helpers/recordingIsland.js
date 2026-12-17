// The recording island: a Dynamic Island-style indicator that grows out of the
// MacBook notch (or hangs from the top edge of a display without one) while
// dictation records and processes, then folds back away when it is idle.
//
// It replaces the floating dictation pill as the recording indicator. The
// window only accepts clicks over Cancel and never takes keyboard focus.
const path = require("path");
const { execFile } = require("child_process");
const { BrowserWindow, screen } = require("electron");
const debugLogger = require("./debugLogger");
const DevServerManager = require("./devServerManager");
const { resolveBundledBinary } = require("./binaryResolver");
const { WindowPositionUtil } = require("./windowConfig");
const {
  ISLAND_WINDOW_HEIGHT,
  ISLAND_WINDOW_WIDTH,
  parseNotchInfo,
  resolveIslandLayout,
  resolveIslandWindowBounds,
} = require("./recordingIslandGeometry");

// Long enough for the renderer's fold-away animation to finish before the
// window is hidden.
const HIDE_AFTER_COLLAPSE_MS = 520;
const NOTCH_INFO_TIMEOUT_MS = 2000;
const ACTIVE_PHASES = new Set(["preparing", "recording", "processing"]);

const ISLAND_WINDOW_CONFIG = {
  width: ISLAND_WINDOW_WIDTH,
  height: ISLAND_WINDOW_HEIGHT,
  title: "Recording",
  webPreferences: {
    preload: path.join(__dirname, "..", "..", "preload.js"),
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
    // The waveform and timer must keep moving while another app is in front.
    backgroundThrottling: false,
  },
  frame: false,
  transparent: true,
  backgroundColor: "#00000000",
  show: false,
  resizable: false,
  movable: false,
  minimizable: false,
  maximizable: false,
  fullscreenable: false,
  skipTaskbar: true,
  focusable: false,
  acceptFirstMouse: true,
  hasShadow: false,
  alwaysOnTop: true,
  // Lets a frameless window sit over the menu bar, where the notch is.
  enableLargerThanScreen: true,
  roundedCorners: false,
  type: process.platform === "darwin" ? "panel" : undefined,
};

class RecordingIsland {
  constructor(onCancel) {
    this.onCancel = onCancel;
    this.window = null;
    // main.js turns it on from the saved setting (on unless the user opted out).
    this.enabled = false;
    this.phase = "idle";
    this.startedAt = 0;
    this.layout = null;
    this.notchInfo = [];
    this._loadPromise = null;
    // True once the renderer says its listeners are attached. Messages sent
    // earlier are dropped, and the ready handshake replays the current state.
    this._windowReady = false;
    this._hideTimer = null;
    this._lastPreviewText = "";
    this._onDisplaysChanged = () => this._refreshNotchInfo();
  }

  init() {
    if (process.platform !== "darwin") return;
    this._refreshNotchInfo();
    for (const event of ["display-added", "display-removed", "display-metrics-changed"]) {
      screen.on(event, this._onDisplaysChanged);
    }
    if (this.enabled) void this._ensureWindow();
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled) {
    const next = process.platform === "darwin" && Boolean(enabled);
    if (next === this.enabled) return;
    this.enabled = next;
    if (next) {
      void this._ensureWindow();
    } else {
      this._hideNow();
    }
  }

  // Mirrors the dictation lifecycle: idle | preparing | recording | processing.
  setPhase(phase) {
    const next = ACTIVE_PHASES.has(phase) ? phase : "idle";
    const previous = this.phase;
    if (next === previous) return;
    this.phase = next;
    if (!this.enabled) return;

    // Removing a hovered button doesn't fire mouseleave. Release the menu bar
    // immediately, even while the island is still folding away.
    if (previous === "recording" && this.window && !this.window.isDestroyed()) {
      this.window.setIgnoreMouseEvents(true, { forward: true });
    }

    if (next === "idle") {
      this._lastPreviewText = "";
      this._send("recording-island-update", this._snapshot());
      this._scheduleHide();
      return;
    }

    clearTimeout(this._hideTimer);
    this._hideTimer = null;
    if (previous === "idle") {
      this.startedAt = Date.now();
      this._lastPreviewText = "";
      void this._present();
      return;
    }
    if (next === "recording" && previous === "preparing") {
      // The timer counts what the microphone actually hears.
      this.startedAt = Date.now();
    }
    this._send("recording-island-update", this._snapshot());
  }

  setLevel(level) {
    if (!this.enabled || this.phase !== "recording") return;
    const value = Number(level);
    if (!Number.isFinite(value)) return;
    this._send("recording-island-level", Math.max(0, Math.min(1, value)));
  }

  setPreviewText(text) {
    if (!this.enabled || this.phase === "idle") return;
    const value = typeof text === "string" ? text : "";
    if (value === this._lastPreviewText) return;
    this._lastPreviewText = value;
    this._send("recording-island-text", value);
  }

  appendPreviewText(chunk) {
    if (typeof chunk !== "string" || !chunk) return;
    const joined = this._lastPreviewText ? `${this._lastPreviewText} ${chunk}` : chunk;
    this.setPreviewText(joined.trim());
  }

  destroy() {
    clearTimeout(this._hideTimer);
    for (const event of ["display-added", "display-removed", "display-metrics-changed"]) {
      screen.removeListener(event, this._onDisplaysChanged);
    }
    if (this.window && !this.window.isDestroyed()) this.window.destroy();
    this.window = null;
  }

  _snapshot() {
    return {
      phase: this.phase,
      startedAt: this.startedAt,
      layout: this.layout,
      text: this._lastPreviewText,
    };
  }

  async _present() {
    const win = await this._ensureWindow();
    if (!win || win.isDestroyed() || this.phase === "idle" || !this.enabled) return;

    const display = this._targetDisplay();
    this.layout = resolveIslandLayout(display, this.notchInfo);
    win.setBounds(resolveIslandWindowBounds(display), false);
    this._send("recording-island-update", this._snapshot());
    if (!win.isVisible()) {
      this._joinAllSpaces(win);
      win.showInactive();
      WindowPositionUtil.setupAlwaysOnTop(win, { level: "screen-saver" });
    }
  }

  // Re-asserts membership of every Space, full-screen ones included, right
  // before each show. setupAlwaysOnTop skips this once AppKit reports the
  // window as on all workspaces, which can leave it stuck on a single Space.
  // Done only while hidden, so it cannot blink. skipTransformProcessType keeps
  // Electron from showing or hiding the Dock icon as a side effect.
  _joinAllSpaces(win) {
    if (process.platform !== "darwin") return;
    win.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true });
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true,
    });
  }

  // The screen the user is working on: where the pointer is.
  _targetDisplay() {
    try {
      return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    } catch {
      return screen.getPrimaryDisplay();
    }
  }

  _scheduleHide() {
    clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(() => {
      this._hideTimer = null;
      if (this.phase === "idle") this._hideNow();
    }, HIDE_AFTER_COLLAPSE_MS);
  }

  _hideNow() {
    clearTimeout(this._hideTimer);
    this._hideTimer = null;
    if (this.window && !this.window.isDestroyed() && this.window.isVisible()) {
      this.window.setIgnoreMouseEvents(true, { forward: true });
      this.window.hide();
    }
  }

  _send(channel, payload) {
    const win = this.window;
    if (!win || win.isDestroyed() || !this._windowReady) return;
    win.webContents.send(channel, payload);
  }

  _ensureWindow() {
    if (this.window && !this.window.isDestroyed()) {
      return this._loadPromise ?? Promise.resolve(this.window);
    }
    const win = new BrowserWindow(ISLAND_WINDOW_CONFIG);
    this.window = win;
    this._windowReady = false;
    win.setIgnoreMouseEvents(true, { forward: true });
    WindowPositionUtil.setupAlwaysOnTop(win, { level: "screen-saver" });
    win.on("closed", () => {
      if (this.window === win) {
        this.window = null;
        this._loadPromise = null;
      }
    });
    win.webContents.on("render-process-gone", () => {
      if (this.window !== win) return;
      this._windowReady = false;
      if (!win.isDestroyed()) win.destroy();
    });
    win.webContents.on("did-start-loading", () => {
      if (this.window === win) this._windowReady = false;
    });
    // In Electron 43 isLoading() is still true at did-finish-load, and the
    // renderer subscribes even later (after i18n and React mount), so the
    // renderer announces itself and catches up with the dictation under way.
    win.webContents.ipc.on("recording-island-ready", () => {
      if (this.window !== win || win.isDestroyed()) return;
      this._windowReady = true;
      this._send("recording-island-update", this._snapshot());
    });
    win.webContents.ipc.on("recording-island-cancel-hovered", (_event, hovered) => {
      if (this.window !== win || win.isDestroyed()) return;
      const capture = this.enabled && this.phase === "recording" && hovered === true;
      win.setIgnoreMouseEvents(!capture, { forward: true });
    });
    win.webContents.ipc.on("recording-island-cancel", (_event, startedAt) => {
      if (this.window !== win || win.isDestroyed() || !this.enabled) return;
      if (this.phase === "recording" && startedAt === this.startedAt) this.onCancel();
    });

    this._loadPromise = this._load(win)
      .then(() => win)
      .catch((error) => {
        debugLogger.warn("Recording island failed to load", { error: error?.message }, "island");
        if (this.window === win && !win.isDestroyed()) win.destroy();
        return null;
      })
      .finally(() => {
        if (this.window === win) this._loadPromise = null;
      });
    return this._loadPromise;
  }

  async _load(win) {
    if (process.env.NODE_ENV === "development") {
      await DevServerManager.waitForDevServer();
      await win.loadURL(`${DevServerManager.DEV_SERVER_URL}?recording-island=true`);
    } else {
      const fileInfo = DevServerManager.getAppFilePath(false);
      await win.loadFile(fileInfo.path, {
        query: { ...fileInfo.query, "recording-island": "true" },
      });
    }
  }

  _refreshNotchInfo() {
    const binary = resolveBundledBinary("macos-notch-info", "island");
    if (!binary) return;
    execFile(binary, [], { timeout: NOTCH_INFO_TIMEOUT_MS }, (error, stdout) => {
      if (error) {
        debugLogger.warn("macos-notch-info failed", { error: error.message }, "island");
        return;
      }
      this.notchInfo = parseNotchInfo(stdout);
      debugLogger.debug("Recording island notch info", { screens: this.notchInfo }, "island");
    });
  }
}

module.exports = RecordingIsland;
module.exports.ISLAND_WINDOW_CONFIG = ISLAND_WINDOW_CONFIG;
