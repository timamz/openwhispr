const test = require("node:test");
const assert = require("node:assert/strict");

// Stub electron's globalShortcut before hotkeyManager loads so slot
// registration can run outside Electron. Accelerators containing "BAD"
// simulate an OS-level conflict.
const registered = new Map();
require.cache[require.resolve("electron")] = {
  exports: {
    globalShortcut: {
      register(accelerator, callback) {
        if (accelerator.includes("BAD") || registered.has(accelerator)) return false;
        registered.set(accelerator, callback);
        return true;
      },
      unregister(accelerator) {
        registered.delete(accelerator);
      },
      isRegistered(accelerator) {
        return registered.has(accelerator);
      },
      unregisterAll() {
        registered.clear();
      },
    },
    BrowserWindow: class {},
  },
};

const HotkeyManager = require("../../src/helpers/hotkeyManager.js");

const noop = () => {};

test.beforeEach(() => registered.clear());

test("macOS Command+Option registers with the native listener instead of Electron", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin", configurable: true });
  try {
    const mgr = new HotkeyManager();
    const result = await mgr.registerSlot("translation", "Command+Alt", noop, { atomic: true });
    assert.equal(result.success, true);
    assert.equal(registered.size, 0);
    assert.equal(mgr.getMacNativeListenerConfig(["translation"]).commandOptionHotkey, true);
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
  }
});

test("atomic registerSlot failure keeps the slot's previous working hotkeys", async () => {
  const mgr = new HotkeyManager();

  const first = await mgr.registerSlot("meeting", "F7", noop, { atomic: true });
  assert.equal(first.success, true);
  assert.deepEqual(mgr.getSlotHotkeys("meeting"), ["F7"]);
  assert.equal(registered.has("F7"), true);

  const second = await mgr.registerSlot("meeting", "F7,Control+BAD", noop, { atomic: true });
  assert.equal(second.success, false);
  assert.deepEqual(mgr.getSlotHotkeys("meeting"), ["F7"]);
  assert.equal(registered.has("F7"), true, "previous hotkey must stay registered after rollback");
});

test("non-atomic registerSlot keeps the working subset and reports failures", async () => {
  const mgr = new HotkeyManager();

  const result = await mgr.registerSlot("meeting", "F7,Control+BAD", noop);
  assert.equal(result.success, true);
  assert.deepEqual(result.hotkeys, ["F7"]);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].hotkey, "Control+BAD");
});

test("re-registering a slot replaces its previous accelerators", async () => {
  const mgr = new HotkeyManager();

  await mgr.registerSlot("meeting", "F7", noop, { atomic: true });
  const result = await mgr.registerSlot("meeting", "F6,F5", noop, { atomic: true });
  assert.equal(result.success, true);
  assert.deepEqual(mgr.getSlotHotkeys("meeting"), ["F6", "F5"]);
  assert.equal(registered.has("F7"), false, "old accelerator must be unregistered");
  assert.equal(registered.has("F6"), true);
  assert.equal(registered.has("F5"), true);
});

test("macOS Shift+Option registers alongside Command+Option through the native listener", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin", configurable: true });
  try {
    const mgr = new HotkeyManager();
    assert.equal(
      (await mgr.registerSlot("voiceAgent", "Alt+Shift", noop, { atomic: true })).success,
      true
    );
    assert.equal(
      (await mgr.registerSlot("translation", "Command+Alt", noop, { atomic: true })).success,
      true
    );
    assert.equal(registered.size, 0);
    assert.deepEqual(mgr.getMacNativeListenerConfig(["voiceAgent", "translation"]), {
      mouseButtons: [],
      suppressGlobeAction: false,
      commandOptionHotkey: true,
      shiftOptionHotkey: true,
    });
    await mgr.unregisterSlot("voiceAgent");
    assert.equal(
      mgr.getMacNativeListenerConfig(["voiceAgent", "translation"]).shiftOptionHotkey,
      undefined
    );
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
  }
});
