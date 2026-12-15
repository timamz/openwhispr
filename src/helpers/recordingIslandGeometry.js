// Where the recording island sits and how its notch-shaped body is sized. Pure,
// so the window controller and its tests share one source of truth.
//
// The island's window is a fixed transparent canvas hung from the top edge of
// the display, centred on it. The renderer animates the black island inside
// that canvas: grown out of the camera housing on a notched display, or as a
// free-standing island from the top edge everywhere else.

const ISLAND_WINDOW_WIDTH = 560;
const ISLAND_WINDOW_HEIGHT = 120;

// The island's height on a display with no notch, so it reads like the one on
// the built-in screen when the user dictates on an external monitor.
const FALLBACK_ISLAND_HEIGHT = 32;
const MIN_NOTCH_WIDTH = 80;

function parseNotchInfo(stdout) {
  try {
    const parsed = JSON.parse(String(stdout || "").trim());
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && Number.isFinite(Number(entry.id)))
      .map((entry) => ({
        id: Number(entry.id),
        notchWidth: Math.max(0, Number(entry.notchWidth) || 0),
        notchHeight: Math.max(0, Number(entry.notchHeight) || 0),
        menuBarHeight: Math.max(0, Number(entry.menuBarHeight) || 0),
      }));
  } catch {
    return [];
  }
}

// `notchInfo` is the parsed helper output; a display it does not list (helper
// missing, display attached after the last read) gets the free-standing island.
function resolveIslandLayout(display, notchInfo = []) {
  const entry = notchInfo.find((candidate) => candidate.id === display?.id);
  const hasNotch = Boolean(entry) && entry.notchWidth >= MIN_NOTCH_WIDTH && entry.notchHeight > 0;
  return {
    hasNotch,
    notchWidth: hasNotch ? Math.round(entry.notchWidth) : 0,
    height: hasNotch ? Math.round(entry.notchHeight) : FALLBACK_ISLAND_HEIGHT,
  };
}

function resolveIslandWindowBounds(display) {
  const bounds = display?.bounds ?? { x: 0, y: 0, width: ISLAND_WINDOW_WIDTH };
  return {
    x: Math.round(bounds.x + (bounds.width - ISLAND_WINDOW_WIDTH) / 2),
    y: Math.round(bounds.y),
    width: ISLAND_WINDOW_WIDTH,
    height: ISLAND_WINDOW_HEIGHT,
  };
}

module.exports = {
  FALLBACK_ISLAND_HEIGHT,
  ISLAND_WINDOW_HEIGHT,
  ISLAND_WINDOW_WIDTH,
  parseNotchInfo,
  resolveIslandLayout,
  resolveIslandWindowBounds,
};
