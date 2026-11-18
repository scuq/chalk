import { test } from "node:test";
import assert from "node:assert/strict";
import { Negotiator, type NegotiatorDeps, type PeerLink } from "./negotiation";
import type { SdpSignal } from "./signal-crypto";

// FakeLink follows the signaling states of a real peer connection closely
// enough for the negotiation rules: an offer moves stable to have-local-offer,
// a remote offer moves any state to have-remote-offer (an implicit rollback),
// and the matching answer returns to stable.
class FakeLink implements PeerLink {
  signalingState = "stable";
  localSdp: string | null = null;
  calls: string[] = [];
  added: (RTCIceCandidateInit | null)[] = [];
  failAdd = false;
  /** Set to change the state while createOffer runs (a colliding offer wins). */
  duringCreateOffer: (() => void) | null = null;

  async createOffer() {
    this.calls.push("createOffer");
    this.duringCreateOffer?.();
    return "v=0 offer a=fingerprint:sha-256 AA";
  }
  async createAnswer() {
    this.calls.push("createAnswer");
    return "v=0 answer a=fingerprint:sha-256 BB";
  }
  async setLocal(type: "offer" | "answer", sdp: string) {
    this.calls.push(`setLocal:${type}`);
    this.localSdp = sdp;
    this.signalingState = type === "offer" ? "have-local-offer" : "stable";
  }
  async setRemote(type: "offer" | "answer", sdp: string) {
    this.calls.push(`setRemote:${type}:${sdp}`);
    this.signalingState = type === "offer" ? "have-remote-offer" : "stable";
  }
  async addCandidate(c: RTCIceCandidateInit | null) {
    if (this.failAdd) throw new Error("bad candidate");
    this.added.push(c);
  }
}

function setup(over: Partial<NegotiatorDeps> = {}) {
  const link = new FakeLink();
  const sent: { kind: string; body: SdpSignal }[] = [];
  const aborted: string[] = [];
  const warned: string[] = [];
  const deps: NegotiatorDeps = {
    polite: false,
    label: "u2:d2",
    sign: async (sdp) => `sig(${sdp})`,
    verify: async (sig) => sig.fp_sig === "good",
    send: async (kind, body) => {
      sent.push({ kind, body });
    },
    dropCandidate: (c) => c.includes("drop-me"),
    abort: (why) => aborted.push(why),
    diag: () => {},
    warn: (msg) => warned.push(msg),
    ...over,
  };
  return { link, neg: new Negotiator(link, deps), sent, aborted, warned };
}

const offer = (sdp = "remote-offer", fp_sig = "good"): SdpSignal => ({ sdp, fp_sig });

test("sendOffer applies the offer and sends it with the signature of the applied SDP", async () => {
  const { link, neg, sent } = setup();
  await neg.sendOffer();
  assert.deepEqual(link.calls, ["createOffer", "setLocal:offer"]);
  assert.equal(link.signalingState, "have-local-offer");
  assert.deepEqual(sent, [
    { kind: "offer", body: { sdp: link.localSdp!, fp_sig: `sig(${link.localSdp})` } },
  ]);
});

test("an offer superseded while createOffer runs is not applied or sent", async () => {
  const { link, neg, sent } = setup();
  link.duringCreateOffer = () => {
    link.signalingState = "have-remote-offer";
  };
  await neg.sendOffer();
  assert.deepEqual(link.calls, ["createOffer"]);
  assert.equal(sent.length, 0);
});

test("a plain offer on a stable pair is applied and answered", async () => {
  const { link, neg, sent } = setup();
  assert.equal(await neg.onOffer(offer()), "applied");
  assert.deepEqual(link.calls, ["setRemote:offer:remote-offer", "createAnswer", "setLocal:answer"]);
  assert.equal(sent[0].kind, "answer");
  assert.equal(sent[0].body.fp_sig, `sig(${sent[0].body.sdp})`);
});

test("an offer with a bad signature aborts the peer and is never applied", async () => {
  const { link, neg, sent, aborted } = setup();
  assert.equal(await neg.onOffer(offer("x", "bad")), "rejected");
  assert.deepEqual(link.calls, []);
  assert.equal(sent.length, 0);
  assert.match(aborted[0], /identity check failed on an incoming offer/);
});

test("the impolite side ignores a colliding offer and keeps its own", async () => {
  const { link, neg, sent } = setup({ polite: false });
  await neg.sendOffer();
  assert.equal(await neg.onOffer(offer()), "ignored");
  assert.equal(link.signalingState, "have-local-offer");
  assert.deepEqual(sent.map((s) => s.kind), ["offer"]);
});

test("the polite side takes a colliding offer and answers it", async () => {
  const { link, neg, sent } = setup({ polite: true });
  await neg.sendOffer();
  assert.equal(await neg.onOffer(offer()), "applied");
  assert.equal(link.signalingState, "stable");
  assert.deepEqual(sent.map((s) => s.kind), ["offer", "answer"]);
});

test("an answer applies only to an outstanding offer and only with a good signature", async () => {
  const stale = setup();
  await stale.neg.onAnswer(offer("ans"));
  assert.deepEqual(stale.link.calls, []);

  const bad = setup();
  await bad.neg.sendOffer();
  await bad.neg.onAnswer(offer("ans", "bad"));
  assert.match(bad.aborted[0], /incoming answer/);
  assert.equal(bad.link.signalingState, "have-local-offer");

  const good = setup();
  await good.neg.sendOffer();
  await good.neg.onAnswer(offer("ans"));
  assert.equal(good.link.signalingState, "stable");
});

test("remote ICE waits for the remote description, then drains in order", async () => {
  const { link, neg } = setup();
  await neg.onIce({ candidate: { candidate: "c1" } });
  await neg.onIce({ candidate: { candidate: "c2" } });
  await neg.onIce({ candidate: null }); // an end marker before the description is dropped
  assert.deepEqual(link.added, []);
  await neg.onOffer(offer());
  assert.deepEqual(link.added, [{ candidate: "c1" }, { candidate: "c2" }]);
  await neg.onIce({ candidate: { candidate: "c3" } });
  await neg.onIce({ candidate: null });
  assert.deepEqual(link.added.slice(2), [{ candidate: "c3" }, null]);
});

test("a filtered or malformed candidate is never added", async () => {
  const { link, neg } = setup();
  await neg.onOffer(offer());
  await neg.onIce({ candidate: { candidate: "candidate drop-me" } });
  await neg.onIce({} as never);
  assert.deepEqual(link.added, []);
});

test("candidate errors warn, except while a colliding offer is ignored", async () => {
  const applied = setup();
  await applied.neg.onOffer(offer());
  applied.link.failAdd = true;
  await applied.neg.onIce({ candidate: { candidate: "c" } });
  assert.equal(applied.warned.length, 1);

  const ignoring = setup({ polite: false });
  await ignoring.neg.sendOffer();
  await ignoring.neg.onOffer(offer());
  await ignoring.neg.onAnswer(offer("ans")); // their answer to ours sets the remote description
  ignoring.link.failAdd = true;
  await ignoring.neg.onIce({ candidate: { candidate: "trailing" } });
  assert.equal(ignoring.warned.length, 0);
});
