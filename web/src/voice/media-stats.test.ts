import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaLines, parseNativeStats } from "./media-stats.ts";

test("each stream is one line", () => {
  const r = new Map<string, unknown>([
    ["c1", { type: "codec", mimeType: "video/H264" }],
    ["c2", { type: "codec", mimeType: "audio/opus" }],
    ["i", { type: "inbound-rtp", kind: "video", codecId: "c1", frameWidth: 1280, frameHeight: 720, framesPerSecond: 29.6, decoderImplementation: "VideoToolbox", packetsLost: 3 }],
    ["o", { type: "outbound-rtp", kind: "audio", codecId: "c2", qualityLimitationReason: "none" }],
    ["v", { type: "outbound-rtp", kind: "video", codecId: "gone", encoderImplementation: "unknown", qualityLimitationReason: "bandwidth" }],
    ["t", { type: "transport" }],
  ]);
  assert.deepEqual(mediaLines(r), ["↑ audio opus", "↑ video ? limited by bandwidth", "↓ video H264 1280x720@30 VideoToolbox lost 3"]);
});

test("the statistics of the app are checked", () => {
  const p = parseNativeStats({
    "u:d": [
      { id: "T", type: "transport", selectedCandidatePairId: "P", bad: { a: 1 }, n: NaN, long: "x".repeat(400) },
      { id: "X", type: "peer-connection" },
      { type: "codec" },
      5,
      null,
    ],
    other: "x",
  });
  assert.deepEqual([...p.keys()], ["u:d"]);
  assert.deepEqual([...p.get("u:d")!.entries()], [["T", { id: "T", type: "transport", selectedCandidatePairId: "P" }]]);
  for (const bad of [null, 1, "x", [], undefined]) assert.equal(parseNativeStats(bad).size, 0);
});
