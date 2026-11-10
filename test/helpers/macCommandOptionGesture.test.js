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
