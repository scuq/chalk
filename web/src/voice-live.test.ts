// 157-1: Tests for the five-minute blink clock of the voice LIVE dot.

import { test } from "node:test";
import assert from "node:assert/strict";
import { LIVE_BLINK_MS, liveBlinking, nextLiveDeadline, nextLiveSince } from "./voice-live";

const p = (id: string) => ({ userID: id });

test("a room starts its clock when it becomes occupied", () => {
  const s = nextLiveSince({}, { a: [p("u1")], b: [] }, 1000);
  assert.deepEqual(s, { a: 1000 });
});

test("a second person joining keeps the first start", () => {
  const s1 = nextLiveSince({}, { a: [p("u1")] }, 1000);
  const s2 = nextLiveSince(s1, { a: [p("u1"), p("u2")] }, 5000);
  assert.equal(s2, s1, "no change returns the same object");
  assert.deepEqual(s2, { a: 1000 });
});

test("an emptied room drops its clock, and restarts it when occupied again", () => {
  const s1 = nextLiveSince({}, { a: [p("u1")] }, 1000);
  const s2 = nextLiveSince(s1, { a: [] }, 2000);
  assert.deepEqual(s2, {});
  const s3 = nextLiveSince(s2, { a: [p("u2")] }, 3000);
  assert.deepEqual(s3, { a: 3000 });
});

test("a room missing from the roster map drops its clock", () => {
  const s1 = nextLiveSince({}, { a: [p("u1")], b: [p("u2")] }, 1000);
  assert.deepEqual(nextLiveSince(s1, { a: [p("u1")] }, 2000), { a: 1000 });
});

test("the dot blinks for five minutes, then holds still", () => {
  assert.equal(liveBlinking(0, LIVE_BLINK_MS - 1, false), true);
  assert.equal(liveBlinking(0, LIVE_BLINK_MS, false), false);
  assert.equal(LIVE_BLINK_MS, 5 * 60_000);
});

test("the keep-blinking pref overrides the clock", () => {
  assert.equal(liveBlinking(0, 10 * LIVE_BLINK_MS, true), true);
});

test("the next deadline is the earliest one still ahead", () => {
  const since = { a: 0, b: 1000, c: 2000 };
  assert.equal(nextLiveDeadline(since, 500), LIVE_BLINK_MS);
  assert.equal(nextLiveDeadline(since, LIVE_BLINK_MS), LIVE_BLINK_MS + 1000);
  assert.equal(nextLiveDeadline(since, LIVE_BLINK_MS + 5000), null);
});
