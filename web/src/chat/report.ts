// 162-2: the client side of the report function. A member reports one message
// to the operator of the server. The report holds the text of the message
// only if the reporter chooses to share it, because the server cannot read it.
import { SignupApiError, parseAuthResponse } from "../auth/signup-v2-api";

// The reasons that the server accepts.
export type ReportReason = "spam" | "harassment" | "illegal" | "other";

// The reasons in the order of the dialog. The label is the text that the dialog shows.
export const REPORT_REASONS: { reason: ReportReason; label: string }[] = [
  { reason: "spam", label: "spam" },
  { reason: "harassment", label: "harassment or abuse" },
  { reason: "illegal", label: "illegal content" },
  { reason: "other", label: "something else" },
];

// The limits of the server, in code points. See internal/auth/reports_http.go.
export const REPORT_NOTE_MAX = 1000;
export const REPORT_EXCERPT_MAX = 4000;

// The body of POST /api/reports. The excerpt is empty if the reporter did not share the text.
export interface ReportInput {
  channel_id: string;
  message_id: string;
  message_ts: number;
  reason: ReportReason;
  note: string;
  excerpt: string;
}

// Trims s, and then cuts it to max code points. The server counts code points,
// so a length in UTF-16 units would cut an emoji in half or let a text that is
// too long through.
export function clampRunes(s: string, max: number): string {
  const t = s.trim();
  const runes = Array.from(t);
  return runes.length <= max ? t : runes.slice(0, max).join("");
}

// Builds the body of a report from the message. The time is in milliseconds.
// The excerpt holds the text only if shareText is true.
export function buildReport(
  m: { channelID: string; id: string; ts: Date },
  reason: ReportReason,
  note: string,
  shareText: boolean,
  text: string,
): ReportInput {
  return {
    channel_id: m.channelID,
    message_id: m.id,
    message_ts: m.ts.getTime(),
    reason,
    note: clampRunes(note, REPORT_NOTE_MAX),
    excerpt: shareText ? clampRunes(text, REPORT_EXCERPT_MAX) : "",
  };
}

// Sends the report with the session of the page. Resolves with the id of the
// report. Rejects with a SignupApiError that holds the code of the server.
export async function reportMessage(input: ReportInput): Promise<{ id: string }> {
  const resp = await fetch("/api/reports", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseAuthResponse<{ id: string }>(resp);
}

// Returns the text for the reporter. Each refusal code of the server has its
// own text. For an unknown code the text holds the message of the server.
// Any other error is logged, and the text says to check the connection.
export function reportErrorMessage(e: unknown): string {
  if (!(e instanceof SignupApiError)) {
    console.error("report message:", e);
    return "The report was not sent. Check your connection and try again.";
  }
  switch (e.code) {
    case "already_reported":
      return "You already reported this message. The server operator has not handled it yet.";
    case "own_message":
      return "You cannot report your own message.";
    case "message_not_found":
      return "The server does not know this message. It was possibly deleted.";
    case "rate_limited":
      return "You sent too many reports. Wait an hour and try again.";
    case "too_long":
      return "The note is too long. Make it shorter and try again.";
    case "guest_forbidden":
      return "Guests cannot report messages.";
    case "invalid_session":
      return "You are signed out. Sign in again to report this message.";
    default:
      return "The report was not sent: " + e.message;
  }
}
