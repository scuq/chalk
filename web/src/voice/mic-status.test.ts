// 160-1: the tone and the text of the header mic status.

import { test } from "node:test";
import assert from "node:assert/strict";
import { micStatusView } from "./mic-status";

const base = { muted: false, deafened: false, notice: null, device: "USB Headset" };

test("a live mic names its device", () => {
  const v = micStatusView(base);
  assert.equal(v.tone, "ok");
  assert.equal(v.deviceLine, "USB Headset");
  assert.equal(v.summary, "microphone: USB Headset");
});

test("a track without a label reads as the system default", () => {
  assert.equal(micStatusView({ ...base, device: null }).deviceLine, "system default microphone");
});

test("mute and deafen show in the tone and the text", () => {
  assert.equal(micStatusView({ ...base, muted: true }).tone, "muted");
  assert.equal(micStatusView({ ...base, muted: true }).summary, "microphone: USB Headset — muted");
  assert.equal(micStatusView({ ...base, muted: true, deafened: true }).summary, "microphone: USB Headset — deafened");
});

test("a fallback notice outranks mute and goes into the text", () => {
  const notice = 'chosen microphone "pods" not found — using the system default';
  const v = micStatusView({ ...base, muted: true, notice, device: "Built-in Microphone" });
  assert.equal(v.tone, "warn");
  assert.equal(v.summary, `microphone: Built-in Microphone — muted — ${notice}`);
});
