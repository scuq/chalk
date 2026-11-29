// 140-9c: the call report, for the drawer of the panel and for the settings.
// A phone has no panel, so its users copy the report in the settings.

import { nativeRefusal } from "./native-support";
import { voiceSession } from "./session";

/** voiceReport returns the state of the voice session as plain data. It holds the network addresses of the peers, but no credential. */
export async function voiceReport(): Promise<Record<string, unknown>> {
  const s = voiceSession.snap();
  return {
    generatedAt: new Date().toISOString(),
    client: navigator.userAgent,
    nativeCallsRefused: nativeRefusal || undefined,
    phase: s.phase,
    channelID: s.channelID,
    channelName: s.channelName,
    durationMs: s.joinedAt ? Date.now() - s.joinedAt : 0,
    muted: s.muted,
    camOn: s.camOn,
    audioRoute: s.audioRoute,
    error: s.error,
    ...(await voiceSession.diagnostics()),
  };
}

/**
 * copyVoiceReport puts the report on the clipboard, and returns false if the browser refuses.
 * Safari takes the text only as a promise that starts inside the click.
 */
export async function copyVoiceReport(): Promise<boolean> {
  const text = voiceReport().then((r) => JSON.stringify(r, null, 2));
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
    return true;
  } catch {
    return false;
  }
}
