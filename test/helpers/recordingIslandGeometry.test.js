const test = require("node:test");
const assert = require("node:assert/strict");
const {
  FALLBACK_ISLAND_HEIGHT,
  ISLAND_WINDOW_HEIGHT,
  ISLAND_WINDOW_WIDTH,
  parseNotchInfo,
  resolveIslandLayout,
  resolveIslandWindowBounds,
} = require("../../src/helpers/recordingIslandGeometry");

// Output of macos-notch-info on a 16" MacBook Pro with an external monitor.
const HELPER_OUTPUT =
  '[{"id":1,"notchWidth":185,"notchHeight":32,"menuBarHeight":33},' +
  '{"notchWidth":0,"notchHeight":0,"id":3,"menuBarHeight":0}]\n';

test("parses the helper's screens and ignores malformed output", () => {
  assert.deepEqual(parseNotchInfo(HELPER_OUTPUT), [
    { id: 1, notchWidth: 185, notchHeight: 32, menuBarHeight: 33 },
    { id: 3, notchWidth: 0, notchHeight: 0, menuBarHeight: 0 },
  ]);
  assert.deepEqual(parseNotchInfo(""), []);
  assert.deepEqual(parseNotchInfo("not json"), []);
  assert.deepEqual(parseNotchInfo('{"id":1}'), []);
  assert.deepEqual(parseNotchInfo('[{"notchWidth":185}]'), []);
});

test("a notched display grows the island out of its camera housing", () => {
  const info = parseNotchInfo(HELPER_OUTPUT);
  assert.deepEqual(resolveIslandLayout({ id: 1 }, info), {
    hasNotch: true,
    notchWidth: 185,
    height: 32,
  });
});

test("displays without a notch, or unknown to the helper, get a free-standing island", () => {
  const info = parseNotchInfo(HELPER_OUTPUT);
  const freeStanding = { hasNotch: false, notchWidth: 0, height: FALLBACK_ISLAND_HEIGHT };
  assert.deepEqual(resolveIslandLayout({ id: 3 }, info), freeStanding);
  assert.deepEqual(resolveIslandLayout({ id: 99 }, info), freeStanding);
  assert.deepEqual(resolveIslandLayout({ id: 1 }, []), freeStanding);
  assert.deepEqual(resolveIslandLayout(undefined, info), freeStanding);
});

test("the island window hangs from the top edge, centred on its display", () => {
  assert.deepEqual(
    resolveIslandWindowBounds({ bounds: { x: 0, y: 0, width: 1728, height: 1117 } }),
    {
      x: (1728 - ISLAND_WINDOW_WIDTH) / 2,
      y: 0,
      width: ISLAND_WINDOW_WIDTH,
      height: ISLAND_WINDOW_HEIGHT,
    }
  );
  // An external monitor above and to the left of the built-in screen.
  assert.deepEqual(
    resolveIslandWindowBounds({ bounds: { x: -387, y: -1440, width: 2560, height: 1440 } }),
    {
      x: Math.round(-387 + (2560 - ISLAND_WINDOW_WIDTH) / 2),
      y: -1440,
      width: ISLAND_WINDOW_WIDTH,
      height: ISLAND_WINDOW_HEIGHT,
    }
  );
});
