import { test } from "node:test";
import assert from "node:assert/strict";
import { pressWandered, sheetArmed, LONG_PRESS_SLOP_PX, SHEET_ARM_MS } from "./press";

const origin = { x: 100, y: 100 };

test("a resting hand does not cancel the press", () => {
  assert.equal(pressWandered(origin, origin), false);
  assert.equal(pressWandered(origin, { x: 104, y: 97 }), false);
});

test("the slop is a radius, not a box", () => {
  // Diagonally 10px on each axis is ~14px away -- outside the circle even
  // though each axis alone is within it.
  assert.equal(pressWandered(origin, { x: 110, y: 110 }), true);
  assert.equal(pressWandered(origin, { x: 100, y: 110 }), false);
});

test("a scroll cancels it in either direction", () => {
  assert.equal(pressWandered(origin, { x: 100, y: 100 + LONG_PRESS_SLOP_PX + 1 }), true);
  assert.equal(pressWandered(origin, { x: 100, y: 100 - LONG_PRESS_SLOP_PX - 1 }), true);
});

test("a sheet ignores taps until it is armed", () => {
  assert.equal(sheetArmed(1000, 1000), false);
  assert.equal(sheetArmed(1000, 1000 + SHEET_ARM_MS - 1), false);
  assert.equal(sheetArmed(1000, 1000 + SHEET_ARM_MS), true);
  assert.equal(sheetArmed(1000, 5000), true);
});
