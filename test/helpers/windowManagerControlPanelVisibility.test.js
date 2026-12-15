const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const dockVisibilityCalls = [];
const createdBrowserWindows = [];

const originalLoad = Module._load;
Module._load = function loadWindowManagerWithStubs(request, parent, isMain) {
  if (request === "electron") {
    return {
      app: { on: () => undefined },
      screen: {
        getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
        getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
        getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }),
        on: () => undefined,
      },
      BrowserWindow: class FakeBrowserWindow {
        constructor(options) {
          this.options = options;
          this.visible = false;
          this.minimized = false;
          this.fullscreen = false;
          this.maximized = false;
          this.resizable = true;
          this.minimizable = true;
          this.maximizable = true;
          this.closable = true;
          this.fullscreenable = true;
          this.minimumSize = [800, 600];
          this.bounds = { x: 100, y: 100, width: 1200, height: 800 };
          this.showCalls = 0;
          this.focusCalls = 0;
          this.hideCalls = 0;
          this.windowButtonVisibilityCalls = [];
          this.windowListeners = new Map();
          this.webContentsListeners = new Map();
          this.webContents = {
            on: (event, listener) => this.webContentsListeners.set(event, listener),
            once: () => undefined,
            setWindowOpenHandler: () => undefined,
            send: () => undefined,
            isCrashed: () => false,
            isLoading: () => false,
          };
          createdBrowserWindows.push(this);
        }
        on(event, listener) {
          this.windowListeners.set(event, listener);
        }
        emitWindowEvent(event, ...args) {
          this.windowListeners.get(event)?.(...args);
        }
        emitWebContentsEvent(event, ...args) {
          this.webContentsListeners.get(event)?.(...args);
        }
        loadFile() {
          return Promise.resolve();
        }
        loadURL() {
          return Promise.resolve();
        }
        isDestroyed() {
          return false;
        }
        isVisible() {
          return this.visible;
        }
        isMinimized() {
          return this.minimized;
        }
        isFullScreen() {
          return this.fullscreen;
        }
        isMaximized() {
          return this.maximized;
        }
        isResizable() {
          return this.resizable;
        }
        isMinimizable() {
          return this.minimizable;
        }
        isMaximizable() {
          return this.maximizable;
        }
        isClosable() {
          return this.closable;
        }
        isFullScreenable() {
          return this.fullscreenable;
        }
        getMinimumSize() {
          return this.minimumSize;
        }
        setResizable(value) {
          this.resizable = value;
        }
        setMinimizable(value) {
          this.minimizable = value;
        }
        setMaximizable(value) {
          this.maximizable = value;
        }
        setClosable(value) {
          this.closable = value;
        }
        setFullScreenable(value) {
          this.fullscreenable = value;
        }
        setMinimumSize(width, height) {
          this.minimumSize = [width, height];
        }
        setWindowButtonVisibility(value) {
          this.windowButtonVisibilityCalls.push(value);
        }
        getBounds() {
          return { ...this.bounds };
        }
        getContentBounds() {
          return { ...this.bounds };
        }
        setContentBounds(next) {
          this.bounds = { ...next };
        }
        setTitle() {}
        restore() {
          this.minimized = false;
        }
        show() {
          this.showCalls += 1;
          this.visible = true;
          this.emitWindowEvent("show");
        }
        focus() {
          this.focusCalls += 1;
        }
        hide() {
          this.hideCalls += 1;
          this.visible = false;
        }
      },
      Menu: {
        buildFromTemplate: () => ({ popup: () => undefined }),
      },
      shell: {},
      dialog: {
        showMessageBox: () => undefined,
      },
    };
  }
  if (request === "./debugLogger")
    return {
      warn: () => undefined,
      debug: () => undefined,
      log: () => undefined,
      error: () => undefined,
    };
  if (request === "./hotkeyManager") {
    const FakeHotkeyManager = class {
      unregisterAll() {}
      isInListeningMode() {
        return false;
      }
    };
    FakeHotkeyManager.isGlobeLikeHotkey = () => false;
    return FakeHotkeyManager;
  }
  if (request === "./dragManager")
    return class {
      cleanup() {}
    };
  if (request === "./menuManager") {
    return {
      setupMainMenu: () => undefined,
      setupControlPanelMenu: () => undefined,
    };
  }
  if (request === "./devServerManager")
    return {
      DEV_SERVER_PORT: 5173,
      DEV_SERVER_URL: "http://localhost:5173",
      getAppUrl: () => "http://localhost:5173/?panel=true",
      getAppFilePath: () => ({ path: "/app/index.html", query: {} }),
      waitForDevServer: async () => undefined,
    };
  if (request === "./dockManager") {
    return {
      setControlPanelVisible: (visible) => dockVisibilityCalls.push(visible),
    };
  }
  if (request === "./i18nMain") return { i18nMain: { t: (key) => key } };
  if (request === "./windowConfig") {
    return {
      MAIN_WINDOW_CONFIG: {},
      CONTROL_PANEL_CONFIG: {},
      NOTIFICATION_WINDOW_CONFIG: {},
      WINDOW_SIZES: { BASE: { width: 96, height: 96 } },
      ONBOARDING_WINDOW_SIZES: {
        COMPACT: { width: 480, height: 624 },
        EXPANDED: { width: 1000, height: 740 },
      },
      WindowPositionUtil: {
        setupAlwaysOnTop: () => undefined,
        clampToWorkArea: (b) => b,
        getMainWindowPosition: (_display, size) => ({ x: 0, y: 0, ...size }),
        getNotificationPosition: () => ({ x: 0, y: 0 }),
      },
      fitAssistantWindowToWorkArea: (s) => s,
      fitAssistantContentWindowToWorkArea: (h) => ({ width: 466, height: h }),
      fitDictationErrorWindowToWorkArea: (s) => s,
      fitDictationErrorContentWindowToWorkArea: (h) => ({ width: 466, height: h }),
      resolveHorizontalWindowDirection: () => "right",
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const WindowManager = require("../../src/helpers/windowManager");
Module._load = originalLoad;

async function createManagerWithControlPanel() {
  dockVisibilityCalls.length = 0;
  createdBrowserWindows.length = 0;
  const manager = new WindowManager();
  manager.loadWindowContent = async () => undefined;
  await manager.createControlPanelWindow();
  return { manager, win: manager.controlPanelWindow };
}

test("initial setOnboardingWindowMode reveals a newly created control panel once", async () => {
  const { manager, win } = await createManagerWithControlPanel();

  assert.equal(win.showCalls, 0);
  assert.equal(win.focusCalls, 0);

  manager.setOnboardingWindowMode("restore");

  assert.equal(win.showCalls, 1);
  assert.equal(win.focusCalls, 1);
  assert.deepEqual(dockVisibilityCalls, [true]);
});

test("re-fired setOnboardingWindowMode calls do not unhide or focus a tray-hidden control panel", async () => {
  const { manager, win } = await createManagerWithControlPanel();

  manager.setOnboardingWindowMode("restore");
  manager.hideControlPanelToTray();

  assert.equal(win.isVisible(), false);
  assert.equal(win.showCalls, 1);
  assert.equal(win.focusCalls, 1);
  assert.deepEqual(dockVisibilityCalls, [true, false]);

  // Simulate background authLoaded/session refetches. A genuine load failure is
  // deliberately revealed upstream (with an error dialog), so it is not covered here.
  manager.setOnboardingWindowMode("restore");
  manager.setOnboardingWindowMode("compact");
  manager.setOnboardingWindowMode("expanded");
  manager.setOnboardingWindowMode("restore");

  assert.equal(win.isVisible(), false);
  assert.equal(win.showCalls, 1);
  assert.equal(win.focusCalls, 1);
  assert.deepEqual(dockVisibilityCalls, [true, false]);
});

test("hiding before initial reveal prevents a late setOnboardingWindowMode from showing the panel", async () => {
  const { manager, win } = await createManagerWithControlPanel();

  manager.hideControlPanelToTray();
  manager.setOnboardingWindowMode("restore");

  assert.equal(win.isVisible(), false);
  assert.equal(win.showCalls, 0);
  assert.equal(win.focusCalls, 0);
  assert.deepEqual(dockVisibilityCalls, [false]);
});

test("explicitly reopening via createControlPanelWindow still shows and focuses, and stays hidden after re-hiding", async () => {
  const { manager, win } = await createManagerWithControlPanel();

  manager.setOnboardingWindowMode("restore");
  manager.hideControlPanelToTray();

  await manager.createControlPanelWindow();
  assert.equal(win.isVisible(), true);
  assert.equal(win.showCalls, 2);
  assert.equal(win.focusCalls, 2);
  assert.deepEqual(dockVisibilityCalls, [true, false, true]);

  manager.hideControlPanelToTray();
  manager.setOnboardingWindowMode("restore");

  assert.equal(win.isVisible(), false);
  assert.equal(win.showCalls, 2);
  assert.equal(win.focusCalls, 2);
  assert.deepEqual(dockVisibilityCalls, [true, false, true, false]);
});

test("creating a new control panel after close re-arms the initial reveal", async () => {
  const { manager, win: firstWin } = await createManagerWithControlPanel();

  manager.setOnboardingWindowMode("restore");
  firstWin.emitWindowEvent("closed");

  await manager.createControlPanelWindow();
  const secondWin = manager.controlPanelWindow;
  assert.notEqual(secondWin, firstWin);

  manager.setOnboardingWindowMode("restore");
  assert.equal(secondWin.showCalls, 1);
  assert.equal(secondWin.focusCalls, 1);
});
