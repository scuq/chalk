// 138-10a: the native macOS app pins the release key in Swift. Both apps must
// trust the same key, or one of them refuses every update after a rotation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELEASE_PUBLIC_KEY_HEX } from "./key";

test("the macOS app pins the same release key as the desktop app", () => {
  // The runner starts in desktop/, so the Swift source is one level up.
  const swift = readFileSync("../ios/chalkMac/MacUpdate.swift", "utf8");
  const pinned = /static let releaseKeyHex = "([0-9a-f]*)"/.exec(swift);
  assert.ok(pinned, "MacUpdate.swift has no releaseKeyHex");
  assert.equal(pinned[1], RELEASE_PUBLIC_KEY_HEX);
});
