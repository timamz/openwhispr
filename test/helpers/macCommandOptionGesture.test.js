const test = require("node:test");
const assert = require("node:assert/strict");
const Gesture = require("../../src/helpers/macCommandOptionGesture");

test("Option taps fire once on release", () => {
  const gesture = new Gesture();
  assert.equal(gesture.flagsChanged(1, 61), null);
  assert.equal(gesture.flagsChanged(0, 61), "RightOption");
  assert.equal(gesture.flagsChanged(0, 61), null);
});

test("Command+Option fires only the chord in either press and release order", () => {
  for (const [firstFlags, firstKey, secondKey] of [
    [1, 61, 55],
    [2, 55, 61],
  ]) {
    for (const releaseFlags of [1, 2]) {
      const gesture = new Gesture();
      assert.equal(gesture.flagsChanged(firstFlags, firstKey), null);
      assert.equal(gesture.flagsChanged(3, secondKey), null);
      assert.equal(gesture.flagsChanged(releaseFlags, secondKey), null);
      assert.equal(gesture.flagsChanged(0, firstKey), "Command+Alt");
      assert.equal(gesture.flagsChanged(0, firstKey), null);
    }
  }
});

test("typing with Option or Command+Option does not start dictation", () => {
  for (const flags of [1, 3]) {
    const gesture = new Gesture();
    gesture.flagsChanged(1, 61);
    gesture.flagsChanged(flags, 55);
    gesture.keyDown();
    assert.equal(gesture.flagsChanged(0, 61), null);
    assert.equal(gesture.flagsChanged(1, 61), null);
    assert.equal(gesture.flagsChanged(0, 61), "RightOption");
  }
});

test("extra modifiers cancel the chord for the whole gesture", () => {
  const gesture = new Gesture();
  gesture.flagsChanged(3, 61);
  gesture.flagsChanged(11, 56);
  gesture.flagsChanged(3, 56);
  assert.equal(gesture.flagsChanged(0, 61), null);
});

for (const options of [
  { commandOptionHotkey: false, shiftOptionHotkey: true },
  { commandOptionHotkey: true, shiftOptionHotkey: true },
]) {
  test(`Shift+Option fires once without a bare modifier: ${JSON.stringify(options)}`, () => {
    for (const optionKey of [58, 61]) {
      for (const shiftKey of [56, 60]) {
        for (const [firstFlags, firstKey, secondKey] of [
          [1, optionKey, shiftKey],
          [8, shiftKey, optionKey],
        ]) {
          for (const releaseFlags of [1, 8]) {
            const gesture = new Gesture(options);
            assert.equal(gesture.flagsChanged(firstFlags, firstKey), null);
            assert.equal(gesture.flagsChanged(9, secondKey), null);
            assert.equal(gesture.flagsChanged(releaseFlags, secondKey), null);
            assert.equal(gesture.flagsChanged(0, firstKey), "Alt+Shift");
            assert.equal(gesture.flagsChanged(0, firstKey), null);
          }
        }
      }
    }
  });
}

test("Shift+Option typing, extra modifiers, and switching chords cancel the gesture", () => {
  for (const interrupt of ["key", 11, 13, "switch"]) {
    const gesture = new Gesture({ shiftOptionHotkey: true });
    gesture.flagsChanged(1, 61);
    gesture.flagsChanged(9, 56);
    if (interrupt === "key") gesture.keyDown();
    else if (interrupt === "switch") {
      gesture.flagsChanged(1, 56);
      gesture.flagsChanged(3, 55);
    } else gesture.flagsChanged(interrupt, 55);
    gesture.flagsChanged(1, 56);
    assert.equal(gesture.flagsChanged(0, 61), null);
    gesture.flagsChanged(1, 61);
    assert.equal(gesture.flagsChanged(0, 61), "RightOption");
  }
});

test("RightShift taps are preserved when Shift+Option is enabled", () => {
  const gesture = new Gesture({ shiftOptionHotkey: true });
  gesture.flagsChanged(8, 60);
  assert.equal(gesture.flagsChanged(0, 60), "RightShift");
  gesture.flagsChanged(8, 60);
  gesture.keyDown();
  assert.equal(gesture.flagsChanged(0, 60), null);
});
