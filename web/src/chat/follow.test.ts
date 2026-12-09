// 143-4: the rules for the bottom of the feed and for the rest of a scroll.

import { test } from "node:test";
import assert from "node:assert/strict";

import { LEAVE_PX, REST_MS, ScrollPhase, bottomOffset, isScrollInput, keepStep, leavesBottom } from "./follow.ts";

test("growth above a reader who moves the feed is owed, not written", () => {
  assert.deepEqual(keepStep(true, 120, 0), { write: 0, owed: 120 });
  assert.deepEqual(keepStep(true, 80, 120), { write: 0, owed: 200 });
});

test("at rest the owed growth and the new drift are written in one step", () => {
  assert.deepEqual(keepStep(false, 0, 200), { write: 200, owed: 0 });
  assert.deepEqual(keepStep(false, 30, 200), { write: 230, owed: 0 });
  assert.deepEqual(keepStep(false, 40, 0), { write: 40, owed: 0 });
});

test("a row that shrinks while the reader moves takes back what it owed", () => {
  assert.deepEqual(keepStep(true, -120, 120), { write: 0, owed: 0 });
});

test("growth under a reader at the bottom does not leave it", () => {
  // A row grew by 350px. The distance to the end is 351px, but the reader moved 1px.
  assert.equal(leavesBottom(1000, 999, false), false);
  assert.equal(leavesBottom(1000, 1000, false), false);
});

test("a reader who moves up leaves the bottom, with and without growth", () => {
  assert.equal(leavesBottom(1000, 1000 - LEAVE_PX, false), false);
  assert.equal(leavesBottom(1000, 1000 - LEAVE_PX - 1, false), true);
});

test("a view that was never at the bottom does not follow", () => {
  assert.equal(leavesBottom(null, 500, false), true);
});

test("an old offset that a write of the list leaves behind does not leave the bottom", () => {
  assert.equal(leavesBottom(1350, 1000, true), false);
  const p = new ScrollPhase();
  p.writing(1000);
  assert.equal(p.echo(1200), true);
  assert.equal(p.echo(1600), false);
});

test("a person explains a scroll event better than a write", () => {
  const wheel = new ScrollPhase();
  wheel.writing(1000);
  wheel.pressed(1100);
  assert.equal(wheel.echo(1150), false);
  const finger = new ScrollPhase();
  finger.writing(1000);
  finger.touch(1, 1100);
  assert.equal(finger.echo(1150), false);
});

test("a touch and the glide after it are busy until nothing moved for a while", () => {
  const p = new ScrollPhase();
  assert.equal(p.busy(0), false);
  p.touch(1, 1000);
  assert.equal(p.busy(9000), true, "a finger that rests on the screen is busy");
  p.touch(0, 9000);
  p.scrolled(9100);
  assert.equal(p.busy(9100 + REST_MS - 1), true);
  p.scrolled(9200);
  assert.equal(p.busy(9200 + REST_MS - 1), true);
  assert.equal(p.busy(9200 + REST_MS), false);
});

test("a scroll without a touch is not busy, also after a glide ended", () => {
  const p = new ScrollPhase();
  p.scrolled(1000);
  assert.equal(p.busy(1001), false);
  p.touch(1, 2000);
  p.touch(0, 2100);
  assert.equal(p.busy(3000), false);
  p.scrolled(3001);
  assert.equal(p.busy(3002), false);
});

test("a running smooth scroll is not at rest", () => {
  const p = new ScrollPhase();
  assert.equal(p.resting(0), true);
  p.scrolled(1000);
  assert.equal(p.resting(1000 + REST_MS - 1), false);
  assert.equal(p.resting(1000 + REST_MS), true);
});

test("a slow move up does not take the bottom along", () => {
  let base: number | null = bottomOffset(null, 1000, 1000);
  for (let top = 996; top >= 1000 - LEAVE_PX; top -= 4) {
    assert.equal(leavesBottom(base, top, false), false);
    base = bottomOffset(base, top, 1000);
  }
  assert.equal(base, 1000);
  assert.equal(leavesBottom(base, 1000 - LEAVE_PX - 4, false), true);
});

test("the bottom moves with a feed that the view followed, and with a shorter feed only", () => {
  assert.equal(bottomOffset(1000, 1000, 1060), 1000, "growth that the view did not follow yet");
  assert.equal(bottomOffset(1000, 1060, 1060), 1060, "growth that the view followed");
  assert.equal(bottomOffset(1000, 850, 900), 900, "a shorter feed");
  assert.equal(bottomOffset(1000, 1040, 1000), 1000, "a rubber band past the end");
});

test("text keys are not a scroll of the reader", () => {
  assert.equal(isScrollInput("keydown", "a"), false);
  assert.equal(isScrollInput("keydown", undefined), false);
  assert.equal(isScrollInput("keydown", "PageUp"), true);
  assert.equal(isScrollInput("wheel", undefined), true);
  assert.equal(isScrollInput("mousedown", undefined), true);
  assert.equal(isScrollInput("touchstart", undefined), false);
});
