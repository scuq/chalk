import { test } from "node:test";
import assert from "node:assert/strict";
import { CRASH_MIN_CALL_MS, clearCrashHint, resetVoice, saveCrashHint, takeCrashHint } from "./crash-hint.ts";

function store() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const LATER = 1000 + CRASH_MIN_CALL_MS;

test("the room comes back one time while the audio waits", () => {
  const s = store();
  saveCrashHint("room", 1000, s);
  assert.equal(takeCrashHint(true, LATER, s), "room");
  assert.equal(takeCrashHint(true, LATER, s), null);
});

test("the note alone never joins a room, and it does not stay for later", () => {
  const s = store();
  saveCrashHint("room", 1000, s);
  assert.equal(takeCrashHint(false, LATER, s), null);
  assert.equal(takeCrashHint(true, LATER, s), null);
});

test("a call that crashed at once does not loop", () => {
  const s = store();
  saveCrashHint("room", 1000, s);
  assert.equal(takeCrashHint(true, LATER - 1, s), null);
});

test("a cleared or broken note gives nothing", () => {
  const s = store();
  saveCrashHint("room", 1000, s);
  clearCrashHint(s);
  assert.equal(takeCrashHint(true, LATER, s), null);
  for (const bad of ["{", "1", '{"channelID":5,"at":1}', '{"channelID":"r"}']) {
    s.setItem("chalk-voice-crash", bad);
    assert.equal(takeCrashHint(true, LATER, s), null, bad);
  }
});

test("only a real logout ends the voice session", () => {
  assert.equal(resetVoice(false, "bootstrapping"), "no");
  assert.equal(resetVoice(false, "authed"), "no");
  assert.equal(resetVoice(true, "authed"), "no");
  assert.equal(resetVoice(true, "login"), "now");
  assert.equal(resetVoice(true, "bootstrapping"), "now");
  assert.equal(resetVoice(false, "login"), "later", "a page that starts can pass it");
  assert.equal(resetVoice(false, "register"), "later");
});
