// 160-1: the text and the tone of the mic status in the desktop room header.
// This file has no DOM code, so a test can run it.

/** The look of the status: normal, muted or deafened, or a fallback notice. */
export type MicStatusTone = "ok" | "muted" | "warn";

/** The call state that the mic status shows. */
export interface MicStatusInput {
  muted: boolean;
  deafened: boolean;
  /** The fallback notice of the call (snapshot micNotice). */
  notice: string | null;
  /** The name of the captured device, as the track reports it. Null when the track has no name. */
  device: string | null;
}

/** The text and the tone that the mic status shows. */
export interface MicStatusView {
  tone: MicStatusTone;
  /** The device line of the popover. */
  deviceLine: string;
  /** The full text for the tooltip and the accessible name. */
  summary: string;
}

/**
 * micStatusView turns the call state into the tone and the text of the header mic status.
 * A fallback notice outranks mute and deafen for the tone. Deafen outranks mute for the text.
 */
export function micStatusView(i: MicStatusInput): MicStatusView {
  const deviceLine = i.device ? i.device : "system default microphone";
  const state = i.deafened ? "deafened" : i.muted ? "muted" : "";
  const tone: MicStatusTone = i.notice ? "warn" : state ? "muted" : "ok";
  const parts = [`microphone: ${deviceLine}`];
  if (state) parts.push(state);
  if (i.notice) parts.push(i.notice);
  return { tone, deviceLine, summary: parts.join(" — ") };
}
