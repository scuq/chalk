// 149-3: the ring state of the caller in a DM call, in its own file so the
// state machine can be unit-tested without importing App.tsx.

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  onIncoming,
  onIncomingEnd,
  onIncomingTimeout,
  onRingEnd,
  onRingTimeout,
  ringFailed,
  ringStarted,
  ringStatusLine,
  shouldLeaveCall,
  type OutgoingRing,
} from "./dm-call";

const ringing = (): OutgoingRing =>
  ringStarted({ channel_id: "dm1", ring_id: "r1", expires_at: 45_000 });

test("a ring ack starts the ringing state", () => {
  assert.deepEqual(ringing(), { phase: "ringing", channelID: "dm1", ringID: "r1", expiresAt: 45_000 });
});

test("answered, declined and cancelled end the matching ring", () => {
  assert.deepEqual(onRingEnd(ringing(), { channel_id: "dm1", reason: "answered" }), {
    phase: "answered",
    channelID: "dm1",
  });
  assert.deepEqual(onRingEnd(ringing(), { channel_id: "dm1", ring_id: "r1", reason: "declined" }), {
    phase: "ended",
    channelID: "dm1",
    reason: "declined",
  });
  assert.equal(onRingEnd(ringing(), { channel_id: "dm1", ring_id: "r1", reason: "cancelled" }), null);
});

test("a ring end for another DM or another ring changes nothing", () => {
  const r = ringing();
  assert.equal(onRingEnd(r, { channel_id: "dm2", reason: "declined" }), r);
  assert.equal(onRingEnd(r, { channel_id: "dm1", ring_id: "old", reason: "declined" }), r);
  assert.equal(onRingEnd(null, { channel_id: "dm1", reason: "answered" }), null);
  const ended = onRingEnd(r, { channel_id: "dm1", reason: "declined" });
  assert.equal(onRingEnd(ended, { channel_id: "dm1", reason: "answered" }), ended);
});

test("the ring times out at its expiry, not before", () => {
  const r = ringing();
  assert.equal(onRingTimeout(r, 44_999), r);
  assert.deepEqual(onRingTimeout(r, 45_000), { phase: "ended", channelID: "dm1", reason: "no_answer" });
  assert.equal(onRingTimeout(null, 99_999), null);
});

test("only an ended ring makes the caller leave the call", () => {
  assert.equal(shouldLeaveCall(ringing()), false);
  assert.equal(shouldLeaveCall({ phase: "answered", channelID: "dm1" }), false);
  assert.equal(shouldLeaveCall(ringFailed("dm1")), true);
  assert.equal(shouldLeaveCall(null), false);
});

test("the status line names the friend for every state", () => {
  assert.equal(ringStatusLine(ringing(), "@bob"), "calling @bob…");
  assert.equal(ringStatusLine({ phase: "answered", channelID: "dm1" }, "@bob"), "@bob answered");
  assert.equal(ringStatusLine({ phase: "ended", channelID: "dm1", reason: "no_answer" }, "@bob"), "@bob did not answer");
  assert.equal(ringStatusLine({ phase: "ended", channelID: "dm1", reason: "declined" }, "@bob"), "@bob declined the call");
  assert.equal(ringStatusLine(ringFailed("dm1"), "@bob"), "could not call @bob");
});

const incoming = { channel_id: "dm1", ring_id: "r1", from_user_id: "alice", expires_at: 45_000 };

test("an incoming ring shows until it expires, and a stale one is ignored", () => {
  const r = onIncoming(null, incoming, 1_000);
  assert.deepEqual(r, { channelID: "dm1", ringID: "r1", fromUserID: "alice", expiresAt: 45_000 });
  assert.equal(onIncoming(null, incoming, 45_000), null);
  assert.equal(onIncomingTimeout(r, 44_999), r);
  assert.equal(onIncomingTimeout(r, 45_000), null);
});

test("a newer ring replaces the shown one", () => {
  const r = onIncoming(null, incoming, 1_000);
  const next = onIncoming(r, { ...incoming, channel_id: "dm2", ring_id: "r2", from_user_id: "carol" }, 2_000);
  assert.equal(next?.ringID, "r2");
});

test("any ring end for the shown DM closes the card, unless it names another ring", () => {
  const r = onIncoming(null, incoming, 1_000);
  assert.equal(onIncomingEnd(r, { channel_id: "dm1", reason: "answered" }), null);
  assert.equal(onIncomingEnd(r, { channel_id: "dm1", ring_id: "r1", reason: "cancelled" }), null);
  assert.equal(onIncomingEnd(r, { channel_id: "dm1", ring_id: "r1", reason: "declined" }), null);
  assert.equal(onIncomingEnd(r, { channel_id: "dm1", ring_id: "old", reason: "cancelled" }), r);
  assert.equal(onIncomingEnd(r, { channel_id: "dm2", reason: "answered" }), r);
});
