const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

async function createIsland(t) {
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { ipc: new EventEmitter() });
    isDestroyed = () => false;
    setIgnoreMouseEvents(ignore, options) {
      this.ignore = ignore;
      this.forward = options?.forward;
    }
  }

  const load = Module._load;
  const stub = t.mock.method(Module, "_load", function (request, ...args) {
    if (request === "electron") return { BrowserWindow };
    return load.call(this, request, ...args);
  });
  const RecordingIsland = require("../../src/helpers/recordingIsland");
  stub.mock.restore();
  const { WindowPositionUtil } = require("../../src/helpers/windowConfig");
  t.mock.method(WindowPositionUtil, "setupAlwaysOnTop", () => {});
  const onCancel = t.mock.fn();
  const island = new RecordingIsland(onCancel);
  island.enabled = true;
  island._load = async () => {};
  island._present = async () => {};
  const win = await island._ensureWindow();
  island.setPhase("recording");
  return { island, win, ipc: win.webContents.ipc, onCancel };
}

test("only the current recording accepts a cancel click", async (t) => {
  const { island, ipc, onCancel } = await createIsland(t);
  const cancel = (start) => ipc.emit("recording-island-cancel", {}, start);
  cancel(island.startedAt - 1000);
  assert.equal(onCancel.mock.callCount(), 0);
  cancel(island.startedAt);
  assert.equal(onCancel.mock.callCount(), 1);
  island.setPhase("processing");
  cancel(island.startedAt);
  assert.equal(onCancel.mock.callCount(), 1);
});

test("the island releases clicks when Cancel disappears under the pointer", async (t) => {
  const { island, win, ipc } = await createIsland(t);
  const hover = (inside) => ipc.emit("recording-island-cancel-hovered", {}, inside);
  assert.equal(win.ignore, true);
  assert.equal(win.forward, true);
  hover(true);
  assert.equal(win.ignore, false);
  hover(false);
  assert.equal(win.ignore, true);
  hover(true);
  island.setPhase("idle");
  clearTimeout(island._hideTimer);
  assert.equal(win.ignore, true);
  hover(true);
  assert.equal(win.ignore, true);
});
