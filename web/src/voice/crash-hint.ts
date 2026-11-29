// 140-9b: the room of a native call, for the case that the page crashes.
//
// This note does not depend on session storage, and it must stay with the room ID
// in local storage. The note alone never joins a room: the app must confirm that
// the audio of a call waits, which it does for a short time only.

const KEY = "chalk-voice-crash";
/** A call that crashed the page sooner than this does not come back by itself, so it cannot loop. */
export const CRASH_MIN_CALL_MS = 20_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const local = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

/** saveCrashHint remembers the room of the running call. */
export function saveCrashHint(channelID: string, now = Date.now(), store = local()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ channelID, at: now }));
  } catch {
    /* private mode or quota: no rejoin after a crash */
  }
}

/** clearCrashHint forgets the room. */
export function clearCrashHint(store = local()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** takeCrashHint returns the room one time, if the app holds the audio of its call, and forgets it in each case. */
export function takeCrashHint(audioWaits: boolean, now = Date.now(), store = local()): string | null {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return null;
    clearCrashHint(store);
    const h = JSON.parse(raw) as { channelID?: unknown; at?: unknown };
    if (!audioWaits || typeof h.channelID !== "string" || typeof h.at !== "number") return null;
    return now - h.at >= CRASH_MIN_CALL_MS ? h.channelID : null;
  } catch {
    return null;
  }
}

/** A login screen that stays this long is a real one. */
export const LOGIN_SETTLE_MS = 3000;

/** resetVoice reports whether a change of the auth stage ends the voice session. */
export function resetVoice(wasAuthed: boolean, stage: string): "now" | "later" | "no" {
  if (stage === "authed") return "no";
  if (wasAuthed) return "now";
  return stage === "bootstrapping" ? "no" : "later";
}
