// chalk-web -- 151-13b: the compact title bar of the native Windows app.
//
// The shell gives the page window.chalkDesktop.frame:
// get() and subscribe() for the state {compact, maximized, fullscreen},
// set(compact, active) for the option and the layout, and window(action) for minimize, maximize, and close.
//
// With the option on, the window has no title bar. The page header then moves the window
// (app-region: drag in theme.css) and holds the three window buttons (WindowControls.tsx).
// The phone layout can hide the header, so the page tells the shell if the current layout can show the compact bar ("active").
// The shell stores the option and does not store active.
//
// The types are checked at run time, as desktop-audio.ts does, so an older or newer shell cannot break the page.

import { useEffect, useState } from "preact/hooks";

export interface DesktopFrameState {
  compact: boolean;
  maximized: boolean;
  fullscreen: boolean;
}

export type WindowAction = "minimize" | "maximize" | "close";

interface DesktopFrameBridge {
  get(): Promise<unknown>;
  set(compact: boolean, active: boolean): Promise<unknown>;
  window(action: WindowAction): Promise<unknown>;
  subscribe(cb: (state: unknown) => void): () => void;
}

function bridge(): DesktopFrameBridge | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { chalkDesktop?: { frame?: unknown } }).chalkDesktop;
  const f = d?.frame as Partial<DesktopFrameBridge> | undefined;
  if (!f || typeof f.get !== "function" || typeof f.set !== "function" || typeof f.window !== "function" || typeof f.subscribe !== "function") {
    return null;
  }
  return f as DesktopFrameBridge;
}

/** desktopFramePresent is true only inside a shell that gives chalkDesktop.frame. */
export function desktopFramePresent(): boolean {
  return bridge() !== null;
}

/** toFrameState returns the state of a shell value, or null if the value is not an object. A missing field reads as false. */
export function toFrameState(raw: unknown): DesktopFrameState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return { compact: o.compact === true, maximized: o.maximized === true, fullscreen: o.fullscreen === true };
}

/** compactBarShown reports whether the page draws the window buttons and marks the header as the drag area. */
export function compactBarShown(state: DesktopFrameState | null, phoneLayout: boolean): boolean {
  return !!state && state.compact && !state.fullscreen && !phoneLayout;
}

// The last option and layout that the page sent or read, so that each request carries both.
let compactNow = false;
let activeNow = true;

/** setCompact stores the option in the shell. It does nothing outside the Windows app. */
export function setCompact(on: boolean): void {
  compactNow = on;
  void bridge()?.set(on, activeNow).catch(() => {});
}

/** setFrameActive tells the shell if the current layout can show the compact bar. It sends only a change. */
export function setFrameActive(active: boolean): void {
  if (active === activeNow) return;
  activeNow = active;
  void bridge()?.set(compactNow, active).catch(() => {});
}

/** windowAction asks the shell to minimize, maximize (or restore), or close the window. */
export function windowAction(action: WindowAction): void {
  void bridge()?.window(action).catch(() => {});
}

/**
 * useDesktopFrame returns the frame state, and keeps it current.
 * It returns null outside the Windows app, and until the shell answers.
 */
export function useDesktopFrame(): DesktopFrameState | null {
  const [state, setState] = useState<DesktopFrameState | null>(null);
  useEffect(() => {
    const b = bridge();
    if (!b) return;
    let live = true;
    const take = (raw: unknown) => {
      const next = toFrameState(raw);
      if (!live || !next) return;
      compactNow = next.compact;
      setState(next);
    };
    let pushed = false;
    const off = b.subscribe((raw) => {
      pushed = true;
      take(raw);
    });
    // A push that arrived first is newer than the reply.
    void b.get().then((raw) => {
      if (!pushed) take(raw);
    }, () => {});
    return () => {
      live = false;
      off();
    };
  }, []);
  return state;
}
