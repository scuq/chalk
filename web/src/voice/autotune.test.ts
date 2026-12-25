// 159-2: auto tune. The cases cover a normal voice, a neighbor who talks
// during the quiet step, a voice that is too close to the room, and a mic
// that gives no signal.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_GAP_DB, suggestGate } from "./autotune.ts";
import { normalizeMicPrefs } from "./mic-prefs.ts";
import { rmsToDb } from "./meter-scale.ts";

const db = (d: number) => Math.pow(10, d / 20);
const around = (d: number, n: number, jitter = 2) =>
  Array.from({ length: n }, (_, i) => db(d + ((i % 5) - 2) * (jitter / 2)));

test("a quiet room and a normal voice put the marks between the two", () => {
  const r = suggestGate(around(-55, 150), [...around(-20, 160), ...around(-55, 80)]);
  assert.ok(r.ok);
  const open = rmsToDb(r.vadOpen);
  const close = rmsToDb(r.vadClose);
  assert.ok(open > r.noiseDb && open < r.voiceDb, `open ${open}`);
  assert.ok(close > r.noiseDb && close <= open, `close ${close}`);
  assert.ok(Math.abs(r.voiceDb - -20) <= 2, `voice ${r.voiceDb}`);
});

test("the noise floor is the loud end of the quiet step, not its average", () => {
  const quiet = [...around(-60, 140), ...around(-40, 10)];
  const r = suggestGate(quiet, around(-15, 200));
  assert.ok(r.ok);
  assert.ok(r.noiseDb >= -42, `a neighbor's bleed during the quiet step sets the floor: ${r.noiseDb}`);
  assert.ok(rmsToDb(r.vadClose) > -40);
});

test("a voice that barely clears the room is reported, not tuned", () => {
  const r = suggestGate(around(-30, 150), around(-30 + MIN_GAP_DB - 4, 200));
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.error, "too-close");
});

test("silence during the speech step is reported as no signal", () => {
  const r = suggestGate(around(-50, 150), around(-50, 200));
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.error, "no-signal");
  assert.equal(suggestGate([], []).ok, false);
  assert.equal(suggestGate(around(-50, 10), []).ok, false);
});

test("a digitally silent room still gives a usable gate", () => {
  const r = suggestGate(new Array(150).fill(0), around(-25, 200));
  assert.ok(r.ok);
  assert.ok(r.vadClose > 0 && r.vadClose <= r.vadOpen);
});

test("a suggestion survives normalize unchanged", () => {
  for (const [noise, voice] of [
    [-60, -10],
    [-45, -20],
    [-35, -12],
  ]) {
    const r = suggestGate(around(noise, 150), around(voice, 200));
    assert.ok(r.ok, `${noise}/${voice}`);
    const p = normalizeMicPrefs({ vadOpen: r.vadOpen, vadClose: r.vadClose });
    assert.equal(p.vadOpen, r.vadOpen);
    assert.equal(p.vadClose, r.vadClose);
  }
});
