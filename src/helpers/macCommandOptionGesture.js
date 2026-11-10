// Modifier taps finish on release so Option and Command+Option cannot both fire.
class MacCommandOptionGesture {
  constructor() {
    this.reset();
  }

  reset() {
    this.previous = 0;
    this.pending = null;
    this.chord = false;
    this.interrupted = false;
  }

  keyDown() {
    this.interrupted = true;
    this.pending = null;
    this.chord = false;
  }

  flagsChanged(flags, keyCode) {
    if (flags === 0) {
      const trigger = this.interrupted ? null : this.chord ? "Command+Alt" : this.pending;
      this.reset();
      return trigger;
    }
    if (this.previous === 0) {
      this.reset();
      if (flags === 1 && keyCode === 61) this.pending = "RightOption";
      if (flags === 2 && keyCode === 54) this.pending = "RightCommand";
    }
    if (flags === 3 && !this.interrupted) {
      this.chord = true;
      this.pending = null;
    } else if (flags & 12) {
      this.keyDown();
    }
    this.previous = flags;
    return null;
  }
}

module.exports = MacCommandOptionGesture;
