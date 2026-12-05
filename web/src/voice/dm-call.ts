// dm-call.ts (149-3, 149-4): the ring of the caller and the ring of the callee
// in a DM call, as pure functions.
// App.tsx keeps one OutgoingRing in its state and passes it through these
// functions. A component that needs only the ring does not pull in the
// session or the socket.

import type { CallIncomingPayload, CallRingAckPayload, CallRingEndPayload } from "../proto";

/** OutgoingEndReason is why an ended ring ended. "failed" means the call or
 * the ring request failed before the friend could answer. */
export type OutgoingEndReason = "no_answer" | "declined" | "failed";

/** An OutgoingRing is the state of the ring that the user started in a DM.
 * "ringing" has the ring id and the expiry in milliseconds since the Unix
 * epoch. "answered" means the friend joined the call. "ended" has the reason. */
export type OutgoingRing =
  | { phase: "ringing"; channelID: string; ringID: string; expiresAt: number }
  | { phase: "answered"; channelID: string }
  | { phase: "ended"; channelID: string; reason: OutgoingEndReason };

/** ENDED_NOTICE_MS is how long the caller sees an ended ring, in
 * milliseconds. */
export const ENDED_NOTICE_MS = 4000;

/** ringStarted returns the ringing state for the ack of a `call_ring`. */
export function ringStarted(ack: CallRingAckPayload): OutgoingRing {
  return {
    phase: "ringing",
    channelID: ack.channel_id,
    ringID: ack.ring_id,
    expiresAt: ack.expires_at,
  };
}

// matches reports whether ring is a ringing ring in channelID. If ringID is
// set, it must also be the id of that ring.
function matches(ring: OutgoingRing | null, channelID: string, ringID?: string): ring is OutgoingRing & { phase: "ringing" } {
  if (!ring || ring.phase !== "ringing" || ring.channelID !== channelID) return false;
  return !ringID || ringID === ring.ringID;
}

/** onRingEnd returns the ring after a `call_ring_end` push.
 *
 * "answered" gives the answered state. "declined" gives an ended ring.
 * "cancelled" gives null, because it comes from another device of the caller.
 * If the push is for another DM or another ring id, or if the ring is not
 * ringing, onRingEnd returns ring unchanged. */
export function onRingEnd(ring: OutgoingRing | null, p: CallRingEndPayload): OutgoingRing | null {
  if (!matches(ring, p.channel_id, p.ring_id)) return ring;
  switch (p.reason) {
    case "answered":
      return { phase: "answered", channelID: ring.channelID };
    case "declined":
      return { phase: "ended", channelID: ring.channelID, reason: "declined" };
    case "cancelled":
      return null;
  }
  return ring;
}

/** onRingTimeout returns an ended ring with reason "no_answer" if now is at
 * or after the expiry of a ringing ring. Otherwise it returns ring
 * unchanged. now is in milliseconds since the Unix epoch. */
export function onRingTimeout(ring: OutgoingRing | null, now: number): OutgoingRing | null {
  if (!ring || ring.phase !== "ringing" || now < ring.expiresAt) return ring;
  return { phase: "ended", channelID: ring.channelID, reason: "no_answer" };
}

/** ringFailed returns an ended ring with reason "failed" for channelID. */
export function ringFailed(channelID: string): OutgoingRing {
  return { phase: "ended", channelID, reason: "failed" };
}

/** shouldLeaveCall reports whether the caller must leave the call. Only an
 * ended ring makes the caller leave. */
export function shouldLeaveCall(ring: OutgoingRing | null): boolean {
  return ring?.phase === "ended";
}

/** ringStatusLine returns the text of the status strip for ring. friend is
 * the display name of the friend. */
export function ringStatusLine(ring: OutgoingRing, friend: string): string {
  switch (ring.phase) {
    case "ringing":
      return `calling ${friend}…`;
    case "answered":
      return `${friend} answered`;
    case "ended":
      switch (ring.reason) {
        case "no_answer":
          return `${friend} did not answer`;
        case "declined":
          return `${friend} declined the call`;
        case "failed":
          return `could not call ${friend}`;
      }
  }
  return "";
}

/** IncomingRing is the ring that a friend started for this user. The incoming
 * call card shows it. expiresAt is in milliseconds since the Unix epoch. */
export interface IncomingRing {
  channelID: string;
  ringID: string;
  fromUserID: string;
  expiresAt: number;
}

/** RING_REPEAT_MS is the time in milliseconds between two plays of the ring
 * sound while an incoming ring shows. */
export const RING_REPEAT_MS = 2500;

/** onIncoming returns the ring for the call_incoming push p. A newer ring
 * replaces the ring that shows now. If the push is already expired at now,
 * onIncoming returns ring unchanged. */
export function onIncoming(ring: IncomingRing | null, p: CallIncomingPayload, now: number): IncomingRing | null {
  if (p.expires_at <= now) return ring;
  return {
    channelID: p.channel_id,
    ringID: p.ring_id,
    fromUserID: p.from_user_id,
    expiresAt: p.expires_at,
  };
}

/** onIncomingEnd returns null if the call_ring_end push p ends ring. A push
 * for another DM ends nothing. A push that names another ring id ends
 * nothing. A push with no ring id ends the ring of its DM. */
export function onIncomingEnd(ring: IncomingRing | null, p: CallRingEndPayload): IncomingRing | null {
  if (!ring || ring.channelID !== p.channel_id) return ring;
  if (p.ring_id && p.ring_id !== ring.ringID) return ring;
  return null;
}

/** onIncomingTimeout returns null if now is at or after the expiry of ring.
 * Otherwise it returns ring unchanged. */
export function onIncomingTimeout(ring: IncomingRing | null, now: number): IncomingRing | null {
  if (!ring || now < ring.expiresAt) return ring;
  return null;
}
