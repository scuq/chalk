// chalk-web -- 151-4b: the Windows default sound devices, when chalk runs in the native Windows app.
//
// The shell reads Windows Core Audio and gives the page window.chalkDesktop.audio:
// get() for the current defaults and subscribe() for every change.
// Each state names the default device of each flow (capture, render) for each role (default, communications).
// The names are the Windows friendly names, which are also the labels that enumerateDevices reports.
//
// The page uses the state for two things:
// - A mic that follows a Windows role is captured again when that role moves to another device during a call.
//   The browser devicechange event also fires for that case.
//   The old device is still present, so the device list alone does not show the move.
// - The pickers mark the device that holds each Windows role.
//
// The types are declared here and checked at run time, as desktop-idle.ts does,
// so an older or newer shell cannot break the page.

export interface AudioRoles {
  default: string | null;
  communications: string | null;
}

export interface DesktopAudioState {
  capture: AudioRoles;
  render: AudioRoles;
}

export type AudioRole = keyof AudioRoles;

interface DesktopAudioBridge {
  get(): Promise<unknown>;
  subscribe(cb: (state: unknown) => void): () => void;
}

function bridge(): DesktopAudioBridge | null {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { chalkDesktop?: { audio?: unknown } }).chalkDesktop;
  const audio = d?.audio as Partial<DesktopAudioBridge> | undefined;
  if (!audio || typeof audio.get !== "function" || typeof audio.subscribe !== "function") return null;
  return audio as DesktopAudioBridge;
}

/** desktopAudioPresent is true only inside a shell that gives chalkDesktop.audio. */
export function desktopAudioPresent(): boolean {
  return bridge() !== null;
}

function roles(raw: unknown): AudioRoles {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  return { default: name(o.default), communications: name(o.communications) };
}

/** toAudioState returns the state of a shell value, or null if the value is not an object.
 * A missing or wrong name reads as null. */
export function toAudioState(raw: unknown): DesktopAudioState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return { capture: roles(o.capture), render: roles(o.render) };
}

/** followedRole returns the Windows role that a saved device id follows, or null for a device picked by id.
 * "" (the system default of chalk) and Chromium's "default" entry follow the default role.
 * Chromium's "communications" entry follows the communications role. */
export function followedRole(deviceId: string): AudioRole | null {
  if (deviceId === "" || deviceId === "default") return "default";
  if (deviceId === "communications") return "communications";
  return null;
}

/** micRoleMoved reports whether the capture role that the saved mic follows names another device in next than in prev.
 * Without a previous state there is nothing to compare, so the result is false. */
export function micRoleMoved(prev: DesktopAudioState | null, next: DesktopAudioState, deviceId: string): boolean {
  const role = followedRole(deviceId);
  if (!prev || role === null) return false;
  return prev.capture[role] !== next.capture[role];
}

/** roleMarks returns the Windows roles that a device holds, by its label.
 * Chromium's own "default" and "communications" entries get no marks, because their labels already say it. */
export function roleMarks(device: { deviceId: string; label: string }, roles: AudioRoles | null): AudioRole[] {
  if (!roles || device.label === "" || followedRole(device.deviceId) !== null) return [];
  return (["default", "communications"] as const).filter((r) => roles[r] === device.label);
}

/** markedLabel returns the label of a picker option with the Windows roles of the device appended.
 * Without roles it returns label unchanged. */
export function markedLabel(label: string, marks: AudioRole[]): string {
  if (marks.length === 0) return label;
  return `${label} (windows ${marks.join(", ")})`;
}

/** windowsDefaultHint returns the hint under a picker that names the Windows default device, or null if it is not known. */
export function windowsDefaultHint(roles: AudioRoles | null): string | null {
  return roles?.default ? `windows default: ${roles.default}` : null;
}

/**
 * watchDesktopAudio subscribes to the shell, then gets the opening state.
 * onChange runs for every push with the state before it, which is null until the opening state arrived.
 * It returns null without a shell, else a stop function.
 */
export function watchDesktopAudio(
  onChange: (prev: DesktopAudioState | null, next: DesktopAudioState) => void,
): (() => void) | null {
  const b = bridge();
  if (!b) return null;
  let last: DesktopAudioState | null = null;
  let stopped = false;
  const off = b.subscribe((raw) => {
    const next = toAudioState(raw);
    if (stopped || !next) return;
    const prev = last;
    last = next;
    onChange(prev, next);
  });
  void b.get().then(
    (raw) => {
      const first = toAudioState(raw);
      // A push that arrived first is newer than the reply.
      if (!stopped && first && last === null) last = first;
    },
    () => {},
  );
  return () => {
    stopped = true;
    off();
  };
}

/** readDesktopAudio returns the current state, or null without a shell or on an error. */
export async function readDesktopAudio(): Promise<DesktopAudioState | null> {
  const b = bridge();
  if (!b) return null;
  try {
    return toAudioState(await b.get());
  } catch {
    return null;
  }
}
