// 159-1: a live call takes a gate change without a rejoin. The test calls
// VoiceCall.applyMicPrefs on a fake chain. Before 159-1 the method pushed only
// the gain to the chain.

import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceCall } from "./call.ts";
import { DEFAULT_MIC_PREFS, gateConfig, type MicPrefs } from "./mic-prefs.ts";
import type { GateConfig } from "./vad.ts";

class FakeChain {
  gain = 1;
  cfg: GateConfig = gateConfig(DEFAULT_MIC_PREFS);
  recaptures = 0;
  setGain(g: number): void {
    this.gain = g;
  }
  setPrefs(p: MicPrefs): void {
    this.setGain(p.gain);
    this.cfg = gateConfig(p);
  }
  async recapture(): Promise<null> {
    this.recaptures++;
    return null;
  }
}

function liveCall(prefs: MicPrefs): { chain: FakeChain; apply: (next: MicPrefs) => Promise<void> } {
  const chain = new FakeChain();
  const self = { closed: false, micChain: chain, micPrefs: prefs, speakTimer: null };
  return { chain, apply: (next) => VoiceCall.prototype.applyMicPrefs.call(self as never, next) };
}

test("a live web call takes a new transmit mode, thresholds and hold without a rejoin", async () => {
  const joined: MicPrefs = { ...DEFAULT_MIC_PREFS, mode: "vad" };
  const { chain, apply } = liveCall(joined);
  await apply({ ...joined, vadOpen: 0.03, vadClose: 0.01, holdMs: 500 });
  assert.deepEqual(chain.cfg, { mode: "vad", vadOpen: 0.03, vadClose: 0.01, holdMs: 500 });
  await apply({ ...joined, mode: "ptt", gain: 1.5 });
  assert.equal(chain.cfg.mode, "ptt");
  assert.equal(chain.gain, 1.5);
  assert.equal(chain.recaptures, 0, "a gate change is not a new capture");
});
