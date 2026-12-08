// 151-8: the native Windows app pins the release key in C#. Both apps must
// trust the same key, or one of them refuses every update after a rotation.
// The runner starts in desktop/, so the C# source is one level up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELEASE_PUBLIC_KEY_HEX } from "./key";

test("the Windows app pins the same release key as the desktop app", () => {
  const cs = readFileSync("../windows/chalk/Update/ReleaseRules.cs", "utf8");
  const pinned = /public const string ReleaseKeyHex = "([0-9a-f]*)"/.exec(cs);
  assert.ok(pinned, "ReleaseRules.cs has no ReleaseKeyHex");
  assert.equal(pinned[1], RELEASE_PUBLIC_KEY_HEX);
});
