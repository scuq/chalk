import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CALL_EVENT,
  NativeCallBridge,
  listenCallEvents,
  nativeCallHandler,
  parseCallEvent,
  parseCandidate,
} from "./native-bridge";

test("the chalkCalls handler is read by its shape", () => {
  const h = { postMessage: async () => true };
  assert.equal(nativeCallHandler({ webkit: { messageHandlers: { chalkCalls: h } } }), h);
  assert.equal(nativeCallHandler({ webkit: { messageHandlers: { chalkShell: h } } }), null);
  assert.equal(nativeCallHandler({ webkit: { messageHandlers: { chalkCalls: {} } } }), null);
  assert.equal(nativeCallHandler(undefined), null);
});

test("candidates keep only the RTCIceCandidateInit fields with the right types", () => {
  assert.equal(parseCandidate(null), null);
  assert.deepEqual(parseCandidate({ candidate: "c", sdpMid: "0", sdpMLineIndex: 0, extra: 1 }), {
    candidate: "c",
    sdpMid: "0",
    sdpMLineIndex: 0,
  });
  assert.deepEqual(parseCandidate({ candidate: "c", sdpMid: 5, sdpMLineIndex: -1 }), {
    candidate: "c",
    sdpMid: null,
    sdpMLineIndex: null,
  });
  assert.equal(parseCandidate({ sdpMid: "0" }), undefined);
  assert.equal(parseCandidate("c"), undefined);
});

test("events are checked by their shape", () => {
  assert.deepEqual(parseCallEvent({ type: "state", key: "u:d", state: "connected" }), {
    type: "state",
    key: "u:d",
    state: "connected",
  });
  assert.deepEqual(parseCallEvent({ type: "ice", key: "u:d", candidate: null }), { type: "ice", key: "u:d", candidate: null });
  assert.equal(parseCallEvent({ type: "ice", key: "u:d", candidate: 7 }), null);
  assert.equal(parseCallEvent({ type: "state", key: 1, state: "x" }), null);
  assert.deepEqual(parseCallEvent({ type: "levels", levels: { a: 0.5, b: 2, c: "x", d: -1 } }), {
    type: "levels",
    levels: { a: 0.5 },
  });
  assert.deepEqual(parseCallEvent({ type: "interrupted" }), { type: "interrupted" });
  assert.deepEqual(parseCallEvent({ type: "route", output: "receiver" }), { type: "route", output: "receiver" });
  assert.equal(parseCallEvent({ type: "route", output: "car" }), null);
  assert.equal(parseCallEvent({ type: "unknown" }), null);
  assert.equal(parseCallEvent(null), null);
});

test("listenCallEvents passes on checked events only and stops when removed", () => {
  const target = new EventTarget();
  const got: unknown[] = [];
  const stop = listenCallEvents((e) => got.push(e), target);
  target.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: { type: "interrupted" } }));
  target.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: { type: "bogus" } }));
  stop();
  target.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: { type: "interrupted" } }));
  assert.deepEqual(got, [{ type: "interrupted" }]);
});

test("the bridge rejects refusals and replies of the wrong shape", async () => {
  const replies: unknown[] = [true, "yes", { sdp: "s", state: "stable" }, { sdp: 1 }, { state: "stable", sdp: null }];
  const sent: unknown[] = [];
  const b = new NativeCallBridge({
    postMessage: async (m) => {
      sent.push(m);
      return replies.shift();
    },
  });
  await b.start(true);
  await assert.rejects(b.stop());
  assert.deepEqual(await b.offer("k"), { sdp: "s", state: "stable" });
  await assert.rejects(b.answer("k"));
  assert.deepEqual(await b.remote("k", "offer", "x"), { state: "stable", sdp: null });
  assert.deepEqual(sent, [
    { op: "start", muted: true },
    { op: "stop" },
    { op: "offer", key: "k" },
    { op: "answer", key: "k" },
    { op: "remote", key: "k", type: "offer", sdp: "x" },
  ]);
});
