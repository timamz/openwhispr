// Modifier taps finish on release so Option and a modifier chord cannot both fire.
class MacCommandOptionGesture {
  constructor({ commandOptionHotkey = true, shiftOptionHotkey = false } = {}) {
    this.commandOptionHotkey = commandOptionHotkey;
    this.shiftOptionHotkey = shiftOptionHotkey;
    this.reset();
  }

  reset() {
    this.previous = 0;
    this.pending = null;
    this.chord = null;
    this.interrupted = false;
  }

  keyDown() {
    this.interrupted = true;
    this.pending = null;
    this.chord = null;
  }

  flagsChanged(flags, keyCode) {
    if (flags === 0) {
      const trigger = this.interrupted ? null : this.chord || this.pending;
      this.reset();
      return trigger;
    }
    if (this.previous === 0) {
      this.reset();
      if (flags === 1 && keyCode === 61) this.pending = "RightOption";
      if (flags === 2 && keyCode === 54 && this.commandOptionHotkey) this.pending = "RightCommand";
      if (flags === 8 && keyCode === 60 && this.shiftOptionHotkey) this.pending = "RightShift";
    }
    const chord =
      flags === 3 && this.commandOptionHotkey
        ? "Command+Alt"
        : flags === 9 && this.shiftOptionHotkey
          ? "Alt+Shift"
          : null;
    if (chord && !this.interrupted) {
      if (this.chord && this.chord !== chord) {
        this.keyDown();
      } else {
        this.chord = chord;
        this.pending = null;
      }
    } else if (![1, 2, 8].includes(flags)) {
      this.keyDown();
    } else if (
      (flags === 8 && !this.shiftOptionHotkey) ||
      (flags === 2 && !this.commandOptionHotkey)
    ) {
      this.keyDown();
    }
    this.previous = flags;
    return null;
  }
}

module.exports = MacCommandOptionGesture;
