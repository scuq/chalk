import { test } from "node:test";
import assert from "node:assert/strict";
import { NotifySounds, soundURL } from "./index";

// The test build loads the sound files as empty modules, so the file names are
// not visible here; the real build gives hashed paths of the same origin.
test("soundURL resolves the theme file of a category against the page origin", () => {
  const url = soundURL("arcade", "call_join", "https://chat.example.org/c/1");
  assert.equal(new URL(url).origin, "https://chat.example.org");
});

test("with a native output, gated sounds and previews go to it without an unlock", () => {
  const sounds = new NotifySounds();
  const played: [string, number][] = [];
  assert.equal(sounds.playCall("call_join"), "locked"); // no gesture, no output: the gate stays shut
  sounds.setNativeOutput((url, volume) => played.push([url, volume]));
  assert.equal(sounds.playCall("peer_join"), "play");
  sounds.preview("peer_leave");
  assert.equal(played.length, 2);
  assert.ok(played[0][1] >= 0 && played[0][1] <= 1);
  sounds.setNativeOutput(null);
  assert.equal(sounds.playCall("call_leave"), "locked");
  sounds.dispose();
});
