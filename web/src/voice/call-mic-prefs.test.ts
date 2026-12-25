// 159-1: a live call takes a gate change without a rejoin. The test calls
// VoiceCall.applyMicPrefs on a fake chain. Before 159-1 the method pushed only
// the gain to the chain.

import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceCall } from "./call.ts";
import { DEFAULT_MIC_PREFS, gateConfig, type MicPrefs } from "./mic-prefs.ts";
import type { GateConfig } from "./vad.ts";
import { SpeakingTracker } from "./speaking.ts";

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

// 159-4: the speaking poll sets the room guard from the linked people. The
// test calls VoiceCall.speakingTick on a fake chain and fake peers.
class GuardChain {
  guard = false;
  speaking = false;
  setRoomGuard(on: boolean): void {
    this.guard = on;
    if (!on) this.speaking = false;
  }
  setRemoteSpeaking(on: boolean): void {
    this.speaking = on;
  }
}

function speakingCall(links: string[]) {
  const levels: Record<string, number> = { bob: 0, carol: 0 };
  let ts = 0;
  const peer = (userID: string) => ({
    key: `${userID}:dev`,
    userID,
    pc: {
      getReceivers: () => [
        {
          track: { kind: "audio" },
          getSynchronizationSources: () => [{ timestamp: ++ts, audioLevel: levels[userID] }],
        },
      ],
    },
  });
  const chain = new GuardChain();
  const self = {
    closed: false,
    joined: true,
    peers: new Map([
      ["bob:dev", peer("bob")],
      ["carol:dev", peer("carol")],
    ]),
    speakPrevTs: new Map(),
    speakTracker: new SpeakingTracker(),
    speakEmitted: "",
    micChain: chain,
    micPrefs: { ...DEFAULT_MIC_PREFS, roomLinks: links },
    o: { callbacks: {} },
  };
  const tick = () => (VoiceCall.prototype as unknown as { speakingTick(): void }).speakingTick.call(self);
  return { chain, levels, tick };
}

test("the speaking poll turns the guard on for a linked person and follows only their voice", () => {
  const { chain, levels, tick } = speakingCall(["bob"]);
  tick();
  assert.equal(chain.guard, true, "bob is in the call");
  assert.equal(chain.speaking, false);
  levels.carol = 0.3;
  tick();
  assert.equal(chain.speaking, false, "carol is not linked");
  levels.bob = 0.3;
  tick();
  assert.equal(chain.speaking, true);
});

test("the speaking poll leaves the guard off when nobody in the call is linked", () => {
  const { chain, levels, tick } = speakingCall(["dave"]);
  levels.bob = 0.3;
  tick();
  assert.equal(chain.guard, false);
  assert.equal(chain.speaking, false);
});
