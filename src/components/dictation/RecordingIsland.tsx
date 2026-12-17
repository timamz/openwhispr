import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "../icons";
import { createWaveformLevelTracker } from "./waveformMath";

// A Dynamic Island-style recording indicator. On a notched MacBook display it
// grows out of the camera housing: a pulsing dot and timer on the left of the
// notch, the live waveform on its right. On other displays it hangs from the
// top edge as a free-standing island. It folds back away when dictation ends.

type Phase = "idle" | "preparing" | "recording" | "processing";

interface IslandLayout {
  hasNotch: boolean;
  notchWidth: number;
  height: number;
}

interface IslandUpdate {
  phase: Phase;
  startedAt: number;
  layout: IslandLayout | null;
  text: string;
}

const WING_WIDTH = 82;
const FREE_STANDING_GAP = 10;
const TEXT_ROW_HEIGHT = 30;
const EXPANDED_WIDTH = 440;
const BAR_COUNT = 6;
const BAR_MAX_PX = 16;
const BAR_MIN_PX = 3;
// Each bar is a slightly different slice of the voice, so the wave reads as
// speech instead of one block moving up and down.
const BAR_WEIGHTS = [0.55, 0.85, 1, 0.9, 0.7, 0.5];

const DEFAULT_LAYOUT: IslandLayout = { hasNotch: false, notchWidth: 0, height: 32 };

const formatElapsed = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

function useElapsed(phase: Phase, startedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  const frozenRef = useRef<number | null>(null);

  useEffect(() => {
    if (phase === "recording" || phase === "preparing") {
      frozenRef.current = null;
      setNow(Date.now());
      const interval = setInterval(() => setNow(Date.now()), 250);
      return () => clearInterval(interval);
    }
    // Processing keeps the length of what was recorded.
    if (frozenRef.current === null) frozenRef.current = Date.now();
    return undefined;
  }, [phase, startedAt]);

  if (phase === "preparing" || !startedAt) return 0;
  return (frozenRef.current ?? now) - startedAt;
}

function useWaveformBars(phase: Phase) {
  const [heights, setHeights] = useState<number[]>(() => Array(BAR_COUNT).fill(BAR_MIN_PX));
  const trackerRef = useRef(createWaveformLevelTracker(BAR_MAX_PX));
  const historyRef = useRef<number[]>(Array(BAR_COUNT).fill(0));
  const lastRef = useRef(0);

  useEffect(() => {
    if (phase !== "recording") {
      historyRef.current = Array(BAR_COUNT).fill(0);
      setHeights(Array(BAR_COUNT).fill(BAR_MIN_PX));
      return undefined;
    }
    trackerRef.current = createWaveformLevelTracker(BAR_MAX_PX);
    lastRef.current = 0;
    const dispose = window.electronAPI?.onRecordingIslandLevel?.((level) => {
      const now = performance.now();
      const dt = lastRef.current ? (now - lastRef.current) / 1000 : 0.05;
      lastRef.current = now;
      const sample = trackerRef.current.next(level, dt);
      const normalized = Math.max(0, Math.min(1, sample.normalized));
      // Newest level enters in the middle and ripples outwards.
      const history = [normalized, ...historyRef.current].slice(0, BAR_COUNT);
      historyRef.current = history;
      const order = [3, 1, 0, 2, 4, 5];
      setHeights(
        order.map((age, index) => {
          const value = history[Math.min(age, history.length - 1)] ?? 0;
          return BAR_MIN_PX + value * BAR_WEIGHTS[index] * (BAR_MAX_PX - BAR_MIN_PX);
        })
      );
    });
    return () => dispose?.();
  }, [phase]);

  return heights;
}

export default function RecordingIsland() {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("idle");
  const [startedAt, setStartedAt] = useState(0);
  const [layout, setLayout] = useState<IslandLayout>(DEFAULT_LAYOUT);
  const [text, setText] = useState("");
  // Mount collapsed, then open on the next frame so the growth animates.
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    document.body.style.overflow = "hidden";
  }, []);

  useEffect(() => {
    const disposeUpdate = window.electronAPI?.onRecordingIslandUpdate?.((update: IslandUpdate) => {
      setPhase(update.phase);
      setStartedAt(update.startedAt);
      if (update.layout) setLayout(update.layout);
      setText(update.text || "");
    });
    const disposeText = window.electronAPI?.onRecordingIslandText?.((value: string) =>
      setText(value || "")
    );
    // Anything sent before these listeners existed was lost; ask for it again.
    window.electronAPI?.notifyRecordingIslandReady?.();
    return () => {
      disposeUpdate?.();
      disposeText?.();
    };
  }, []);

  useEffect(() => {
    if (phase === "idle") {
      setOpen(false);
      return undefined;
    }
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [phase]);

  const elapsed = useElapsed(phase, startedAt);
  const bars = useWaveformBars(phase);
  const cancelLabel = t("app.buttons.cancelRecording");

  const centre = layout.hasNotch ? layout.notchWidth : FREE_STANDING_GAP;
  const compactWidth = centre + WING_WIDTH * 2;
  const showText = open && phase !== "idle" && text.trim().length > 0;
  const width = !open
    ? layout.hasNotch
      ? Math.max(0, layout.notchWidth - 24)
      : 72
    : showText
      ? Math.max(compactWidth, EXPANDED_WIDTH)
      : compactWidth;
  const height = !open
    ? layout.hasNotch
      ? Math.max(0, layout.height - 6)
      : 8
    : layout.height + (showText ? TEXT_ROW_HEIGHT : 0);
  const radius = showText ? 20 : Math.min(14, layout.height / 2);

  return (
    <div className="ri-root" aria-hidden={phase === "idle"}>
      <style>{ISLAND_CSS}</style>
      <div
        className={`ri-island ri-${phase}${open ? " ri-open" : ""}`}
        style={{
          width,
          height,
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
        }}
      >
        <span className="ri-shoulder ri-shoulder-left" />
        <span className="ri-shoulder ri-shoulder-right" />
        <div className="ri-row" style={{ height: layout.height }}>
          <div className="ri-wing ri-wing-left">
            {phase === "processing" ? (
              <span className="ri-spinner" />
            ) : (
              <span className="ri-dot">
                <span className="ri-dot-ring" />
              </span>
            )}
            <span className="ri-timer">{formatElapsed(elapsed)}</span>
          </div>
          <div className="ri-centre" style={{ width: centre }} />
          <div className="ri-wing ri-wing-right">
            <div className="ri-bars">
              {bars.map((barHeight, index) => (
                <span
                  key={index}
                  className="ri-bar"
                  style={{
                    height: phase === "recording" ? barHeight : undefined,
                    animationDelay: `${index * 90}ms`,
                  }}
                />
              ))}
            </div>
            {phase === "recording" && (
              <button
                type="button"
                className="ri-cancel"
                aria-label={cancelLabel}
                title={cancelLabel}
                onMouseOver={() => window.electronAPI?.setRecordingIslandCancelHovered?.(true)}
                onMouseOut={() => window.electronAPI?.setRecordingIslandCancelHovered?.(false)}
                onClick={() => window.electronAPI?.cancelIslandRecording?.(startedAt)}
              >
                <X size={14} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div className="ri-text" style={{ height: showText ? TEXT_ROW_HEIGHT : 0 }}>
          <span>{text}</span>
        </div>
      </div>
    </div>
  );
}

const ISLAND_CSS = `
.ri-root {
  position: fixed;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  pointer-events: none;
  user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif;
  -webkit-font-smoothing: antialiased;
}
.ri-island {
  position: relative;
  background: #000;
  color: #fff;
  opacity: 0;
  overflow: visible;
  transition:
    width 380ms cubic-bezier(0.32, 0.72, 0, 1),
    height 380ms cubic-bezier(0.32, 0.72, 0, 1),
    border-radius 380ms cubic-bezier(0.32, 0.72, 0, 1),
    opacity 160ms ease-out 220ms;
}
.ri-island.ri-open {
  opacity: 1;
  transition:
    width 520ms cubic-bezier(0.2, 1.25, 0.3, 1),
    height 520ms cubic-bezier(0.2, 1.25, 0.3, 1),
    border-radius 520ms cubic-bezier(0.2, 1.25, 0.3, 1),
    opacity 90ms ease-out;
}
/* Concave flares where the island meets the top edge, like the menu bar
   flowing into the notch. */
.ri-shoulder {
  position: absolute;
  top: 0;
  width: 8px;
  height: 8px;
}
.ri-shoulder-left {
  left: -8px;
  background: radial-gradient(circle at 0 100%, transparent 7.5px, #000 8px);
}
.ri-shoulder-right {
  right: -8px;
  background: radial-gradient(circle at 100% 100%, transparent 7.5px, #000 8px);
}
.ri-row {
  display: flex;
  align-items: center;
  overflow: hidden;
}
.ri-wing {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  opacity: 0;
  transform: scale(0.6);
  transition: opacity 120ms ease-in, transform 200ms ease-in;
}
.ri-open .ri-wing {
  opacity: 1;
  transform: scale(1);
  transition: opacity 260ms ease-out 140ms, transform 420ms cubic-bezier(0.2, 1.4, 0.3, 1) 100ms;
}
.ri-wing-left {
  justify-content: flex-start;
  padding-left: 14px;
  transform-origin: right center;
}
.ri-wing-right {
  justify-content: flex-end;
  padding-right: 15px;
  transform-origin: left center;
}
.ri-recording .ri-wing-right {
  padding-right: 6px;
  gap: 9px;
}
.ri-cancel {
  pointer-events: auto;
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: #fff;
  background: rgba(255, 255, 255, 0.18);
  transition: background 120ms ease;
}
.ri-cancel svg { pointer-events: none; }
.ri-cancel:hover { background: #d6332a; }
.ri-cancel:active { background: #ae271f; }
.ri-centre {
  flex: none;
}
.ri-dot {
  position: relative;
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: #ff453a;
  box-shadow: 0 0 8px rgba(255, 69, 58, 0.75);
  transition: background 200ms ease, box-shadow 200ms ease;
}
.ri-preparing .ri-dot {
  background: #ffd60a;
  box-shadow: 0 0 6px rgba(255, 214, 10, 0.6);
  animation: ri-breathe 900ms ease-in-out infinite;
}
.ri-dot-ring {
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 69, 58, 0.7);
  opacity: 0;
}
.ri-recording .ri-dot-ring {
  animation: ri-ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;
}
.ri-timer {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.92);
  transition: color 200ms ease;
}
.ri-preparing .ri-timer,
.ri-processing .ri-timer {
  color: rgba(255, 255, 255, 0.5);
}
.ri-spinner {
  width: 11px;
  height: 11px;
  flex: none;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.18);
  border-top-color: rgba(255, 255, 255, 0.92);
  animation: ri-spin 700ms linear infinite;
}
.ri-bars {
  display: flex;
  align-items: center;
  gap: 2.5px;
  height: ${BAR_MAX_PX}px;
}
.ri-bar {
  display: block;
  width: 3px;
  height: ${BAR_MIN_PX}px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.95);
  transition: height 90ms linear, opacity 200ms ease;
}
.ri-preparing .ri-bar {
  opacity: 0.35;
}
.ri-processing .ri-bar {
  opacity: 0.75;
  animation: ri-think 1s ease-in-out infinite;
}
.ri-text {
  overflow: hidden;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  padding: 0 20px;
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 36px);
  transition: height 380ms cubic-bezier(0.2, 1.1, 0.3, 1);
}
.ri-text span {
  white-space: nowrap;
  font-size: 13px;
  line-height: 20px;
  color: rgba(255, 255, 255, 0.86);
}
@keyframes ri-ping {
  0% { transform: scale(0.7); opacity: 0.9; }
  80%, 100% { transform: scale(1.9); opacity: 0; }
}
@keyframes ri-breathe {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
@keyframes ri-spin {
  to { transform: rotate(360deg); }
}
@keyframes ri-think {
  0%, 100% { height: ${BAR_MIN_PX}px; }
  50% { height: 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .ri-island, .ri-island.ri-open, .ri-wing, .ri-open .ri-wing { transition-duration: 1ms; }
  .ri-dot-ring, .ri-processing .ri-bar, .ri-preparing .ri-dot { animation: none; }
}
`;
