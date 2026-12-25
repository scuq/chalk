// 160-1: the mic status in the room header on the desktop. It shows only during the call of that room.

import { useEffect, useRef, useState } from "preact/hooks";
import { voiceSession } from "../voice/session";
import { dbLabel, meterPos } from "../voice/meter-scale";
import { micStatusView } from "../voice/mic-status";
import { useVoiceSession } from "./VoiceDock";
import { IconMic } from "./VoiceControls";

/** The time between two reads of the mic level, in ms. */
const LEVEL_POLL_MS = 100;
/** The number of level reads between two reads of the device name. */
const DEVICE_EVERY = 20;

/**
 * VoiceMicStatus shows the microphone of the running call as an icon and a faint level bar.
 * The tooltip gives the full text. A click opens a popover with the device, the level in dB,
 * the fallback notice, and a way to the voice settings. It renders nothing outside a call.
 */
export function VoiceMicStatus({ onOpenSettings }: { onOpenSettings: () => void }) {
  const snap = useVoiceSession();
  const inCall = snap.phase === "in-call";
  const [device, setDevice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const fill = useRef<HTMLSpanElement | null>(null);
  const dbText = useRef<HTMLSpanElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  // Every 100 ms, the bar and the dB text get their value directly in the DOM.
  // This way the header does not render again ten times a second.
  // The device name changes rarely, so it is read once in 20 ticks (2 s).
  useEffect(() => {
    if (!inCall) return;
    let n = 0;
    const tick = () => {
      const level = voiceSession.micLevel() ?? 0;
      if (fill.current) fill.current.style.transform = `scaleX(${meterPos(level)})`;
      if (dbText.current) dbText.current.textContent = dbLabel(level);
      if (n++ % DEVICE_EVERY === 0) {
        const next = voiceSession.micDevice();
        setDevice((prev) => (prev === next ? prev : next));
      }
    };
    tick();
    const id = window.setInterval(tick, LEVEL_POLL_MS);
    return () => window.clearInterval(id);
  }, [inCall]);

  // An Escape key or a press outside the widget closes the popover.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!inCall) return null;
  const view = micStatusView({
    muted: snap.muted,
    deafened: snap.deafened,
    notice: snap.micNotice,
    device,
  });

  return (
    <div class={`chalk-mic-status chalk-mic-status--${view.tone}`} ref={root} data-testid="mic-status">
      <button
        type="button"
        class="chalk-mic-status-btn"
        onClick={() => setOpen((o) => !o)}
        title={view.summary}
        aria-label={view.summary}
        aria-expanded={open}
        data-testid="mic-status-button"
      >
        <IconMic off={snap.muted} size={16} />
        {view.tone === "warn" && <span class="chalk-mic-status-alert" aria-hidden="true" />}
        <span class="chalk-mic-status-meter" aria-hidden="true">
          <span class="chalk-mic-status-fill" ref={fill} />
        </span>
      </button>
      {open && (
        <div class="chalk-mic-status-pop" role="dialog" aria-label="microphone" data-testid="mic-status-pop">
          <div class="chalk-mic-status-device">{view.deviceLine}</div>
          <div class="chalk-mic-status-level">
            {snap.deafened ? "deafened" : snap.muted ? "muted" : "input"} · <span ref={dbText}>silence</span>
          </div>
          {snap.micNotice && (
            <div class="chalk-mic-status-notice" data-testid="mic-status-notice">
              {snap.micNotice}
            </div>
          )}
          <button
            type="button"
            class="chalk-mic-status-settings"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            voice settings
          </button>
        </div>
      )}
    </div>
  );
}
