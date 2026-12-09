// 153-1: the media box style, from the recorded width and height.

import { test } from "node:test";
import { strict as assert } from "node:assert";

import { mediaBoxStyle } from "./box";

test("mediaBoxStyle caps a portrait box by height through its width", () => {
  const s = mediaBoxStyle(1080, 1920);
  assert.deepEqual(s, {
    width: "100%",
    maxWidth: "min(1080px, 720px, 100%, calc(70svh * 0.5625))",
    aspectRatio: "1080 / 1920",
  });
});

test("mediaBoxStyle gives a landscape box the same four limits", () => {
  const s = mediaBoxStyle(1920, 1080);
  assert.equal(s?.maxWidth, "min(1920px, 720px, 100%, calc(70svh * 1.7778))");
  assert.equal(s?.aspectRatio, "1920 / 1080");
});

test("mediaBoxStyle never upscales a small original", () => {
  const s = mediaBoxStyle(200, 100);
  assert.ok(s?.maxWidth.startsWith("min(200px,"));
});

test("mediaBoxStyle without a height caps the width only", () => {
  assert.deepEqual(mediaBoxStyle(640, undefined), { maxWidth: "min(640px, 720px, 100%)" });
  assert.deepEqual(mediaBoxStyle(640, 0), { maxWidth: "min(640px, 720px, 100%)" });
});

test("mediaBoxStyle without a width gives no box", () => {
  assert.equal(mediaBoxStyle(undefined, 480), undefined);
  assert.equal(mediaBoxStyle(0, 480), undefined);
});
