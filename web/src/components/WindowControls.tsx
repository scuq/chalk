// chalk-web -- 151-13b: minimize, maximize, and close at the right end of the page header,
// when the Windows app runs without a title bar (desktop-frame.ts).
// The buttons are page buttons, so the CSS gives them app-region: no-drag, and the rest of the header moves the window.

import { useEffect } from "preact/hooks";

import { setFrameActive, windowAction } from "../desktop-frame";

/**
 * FrameClaim tells the shell if the chalk header is on screen and can hold the window buttons.
 * It sends the value of active while it is mounted, and false when it unmounts. It renders nothing.
 * Screens without the header (sign-in, identity setup, admin) do not mount it, so the window keeps its title bar there.
 */
export function FrameClaim({ active }: { active: boolean }) {
  useEffect(() => {
    setFrameActive(active);
  }, [active]);
  useEffect(() => () => setFrameActive(false), []);
  return null;
}

export function WindowControls({ maximized }: { maximized: boolean }) {
  return (
    <div class="chalk-window-controls" data-testid="window-controls">
      <button
        type="button"
        class="chalk-window-control"
        aria-label="minimize"
        title="minimize"
        onClick={() => windowAction("minimize")}
        data-testid="window-minimize"
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M0 5.5 H10" />
        </svg>
      </button>
      <button
        type="button"
        class="chalk-window-control"
        aria-label={maximized ? "restore" : "maximize"}
        title={maximized ? "restore" : "maximize"}
        onClick={() => windowAction("maximize")}
        data-testid="window-maximize"
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          {maximized ? (
            <>
              <rect x="0.5" y="2.5" width="7" height="7" />
              <path d="M2.5 2.5 V0.5 H9.5 V7.5 H7.5" />
            </>
          ) : (
            <rect x="0.5" y="0.5" width="9" height="9" />
          )}
        </svg>
      </button>
      <button
        type="button"
        class="chalk-window-control chalk-window-control--close"
        aria-label="close"
        title="close"
        onClick={() => windowAction("close")}
        data-testid="window-close"
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M0.5 0.5 L9.5 9.5 M9.5 0.5 L0.5 9.5" />
        </svg>
      </button>
    </div>
  );
}
