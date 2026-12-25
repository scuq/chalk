// Tests for src/voice/native-call.ts: two NativeVoiceCalls negotiate with each
// other through a fake server and a fake app on each side. The fake app keeps
// the signaling state of each peer connection as a real one does, and puts the
// fingerprint of its side into each SDP. The signatures and the identity checks
// are the real ones (node's WebCrypto has Ed25519).

import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { NativeVoiceCall } from "./native-call";
import { CALL_EVENT } from "./native-bridge";
import { bytesToBase64, sealSignal, type VoiceEnvelopeCrypto } from "./signal-crypto";
import { DEFAULT_MIC_PREFS } from "./mic-prefs";
import { closeParked } from "./parked-media";
import { DEFAULT_DEVICE_PREFS } from "./device-prefs";
import type { VoiceCallCallbacks, VoiceCallOptions } from "./call";
import type { Frame } from "../proto";
import { saveVerification, clearVerification } from "../crypto/idb";

const CHANNEL = "11111111-1111-1111-1111-111111111111";

interface Identity {
  priv: CryptoKey;
  wire: { found: true; x25519_pub: string; ed25519_pub: string; self_sig: string };
}

async function makeIdentity(): Promise<Identity> {
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const ed = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const x = crypto.getRandomValues(new Uint8Array(32));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, x));
  return {
    priv: kp.privateKey,
    wire: { found: true, x25519_pub: bytesToBase64(x), ed25519_pub: bytesToBase64(ed), self_sig: bytesToBase64(sig) },
  };
}

const plainCrypto: VoiceEnvelopeCrypto = {
  encryptBytesForChannel: async (_c, bytes) => ({ kind: "encrypted", ciphertext: bytes, keyVersion: 1 }),
  decryptBytesForChannel: async (_c, _v, ct) => ct,
};

// FakeApp is the Swift side of one device, as the bridge sees it.
class FakeApp {
  states = new Map<string, string>();
  remote = new Map<string, string>();
  ops: string[] = [];
  started = false;
  /** null is an app without a camera engine, false one whose camera does not open. */
  camera: boolean | null = null;
  cameras: string[] = [];
  /** null is an app without a transmit gate. false is an app that refuses it. */
  mic: boolean | null = null;
  gates: string[] = [];
  canPark = false;
  stats: unknown = null;
  parked = false;
  /** null is an app without background blur, false one that refuses it. */
  blur: boolean | null = null;
  budgets: string[] = [];

  constructor(private readonly fingerprint: string) {}

  async postMessage(raw: unknown): Promise<unknown> {
    const m = raw as Record<string, unknown>;
    const key = m.key as string;
    this.ops.push(String(m.op));
    switch (m.op) {
      case "hello":
        return { v: 1, ...(this.camera === null ? {} : { camera: true }), ...(this.mic === null ? {} : { mic: true }), ...(this.blur === null ? {} : { blur: true }), ...(this.canPark ? { park: true } : {}) };
      case "blur":
        if (this.blur === false) throw new Error("refused");
        this.cameras.push(`blur ${m.on}`);
        return true;
      case "mic":
        if (this.mic === false) throw new Error("refused");
        this.gates.push(`${m.mode} ${m.open} ${m.close} ${m.hold}`);
        return true;
      case "key":
      case "meter":
        this.gates.push(`${m.op} ${m.held ?? m.on}`);
        return true;
      case "camera":
        this.cameras.push(`${m.on} ${m.front}`);
        if (this.camera === false && m.on) throw new Error("no camera");
        return true;
      case "budget":
        this.budgets.push(`${m.audio}/${m.camera}`);
        return true;
      case "start":
        this.started = true;
        return true;
      case "stats":
        if (this.stats === null) throw new Error("unknown request");
        return this.stats;
      case "park":
        this.parked = true;
        return true;
      case "stop":
        this.started = false;
        return true;
      case "peer":
        this.states.set(key, "stable");
        return true;
      case "offer":
      case "answer":
        return { sdp: `v=0\r\na=fingerprint:sha-256 ${this.fingerprint}\r\na=${m.op}\r\n`, state: this.states.get(key) };
      case "local":
        this.states.set(key, m.type === "offer" ? "have-local-offer" : "stable");
        return { state: this.states.get(key), sdp: m.sdp };
      case "remote":
        this.states.set(key, m.type === "offer" ? "have-remote-offer" : "stable");
        this.remote.set(key, m.sdp as string);
        return { state: this.states.get(key), sdp: null };
      case "candidate":
      case "close":
      case "muted":
      case "deafened":
      case "speaker":
      case "volume":
      case "screenVolume":
      case "sound":
        return true;
      default:
        throw new Error(`unknown op ${String(m.op)}`);
    }
  }
}

interface Side {
  user: string;
  device: string;
  ident: Identity;
  app: FakeApp;
  events: EventTarget;
  call?: NativeVoiceCall;
  errors: string[];
  streams: string[];
  speaking: string[][];
  routes: string[];
  videos: string[];
  requests: { type: string; payload: unknown }[];
}

async function makeSide(user: string, fingerprint: string): Promise<Side> {
  await clearVerification("alice");
  await clearVerification("bob");
  return {
    user,
    device: `${user}-dev`,
    ident: await makeIdentity(),
    app: new FakeApp(fingerprint),
    events: new EventTarget(),
    errors: [],
    streams: [],
    speaking: [],
    routes: [],
    videos: [],
    requests: [],
  };
}

// Server routes voice_signal frames between the sides and answers requests.
function connect(sides: Side[], roster: Map<Side, Side[]>, identities: Map<string, Identity["wire"]>) {
  for (const side of sides) {
    const callbacks: VoiceCallCallbacks = {
      onPeerStream: (key) => side.streams.push(key),
      onPeerGone: () => {},
      onPeerState: () => {},
      onLocalStream: () => {},
      onLocalScreenStream: () => {},
      onPeerScreenStream: () => {},
      onPeerScreenGone: () => {},
      onPeerVideo: (k, v) => side.videos.push(`${k} ${v.camera} ${v.screen}`),
      onError: (msg) => side.errors.push(msg),
      onSpeaking: (keys) => side.speaking.push(keys),
      onAudioRoute: (route) => side.routes.push(route),
    };
    const options: VoiceCallOptions = {
      channelID: CHANNEL,
      selfUserID: side.user,
      selfDeviceID: side.device,
      crypto: plainCrypto,
      ed25519Private: side.ident.priv,
      startWithVideo: false,
      callbacks,
      transport: {
        isOpen: () => true,
        request: async <P, R>(type: string, payload?: P): Promise<R> => {
          side.requests.push({ type, payload });
          if (type === "voice_join") {
            const others = (roster.get(side) ?? []).map((o) => ({ user_id: o.user, device_id: o.device }));
            return { channel_id: CHANNEL, roster: others, ice_servers: [{ urls: ["turn:t"] }] } as R;
          }
          if (type === "fetch_identity") {
            const id = (payload as { user_id: string }).user_id;
            return (identities.get(id) ?? { found: false }) as R;
          }
          return {} as R;
        },
        send: (type, payload) => {
          if (type !== "voice_signal") return;
          const p = payload as { to_user: string; to_device: string; kind: string; payload: unknown };
          const to = sides.find((s) => s.user === p.to_user && s.device === p.to_device);
          const frame: Frame = {
            type: "voice_signal",
            payload: { channel_id: CHANNEL, from_user: side.user, from_device: side.device, kind: p.kind, payload: p.payload },
          } as Frame;
          queueMicrotask(() => to?.call?.handleFrame(frame));
        },
      },
    };
    side.call = new NativeVoiceCall(options, side.app, side.events);
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 2));
}

const key = (s: Side) => `${s.user}:${s.device}`;

test("a joiner offers to the roster, and both sides reach stable with the signed SDP of the other", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const ids = new Map([
    ["alice", alice.ident.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  await bob.call!.join();
  await alice.call!.join();
  await settle();

  assert.deepEqual(alice.errors, []);
  assert.deepEqual(bob.errors, []);
  assert.equal(alice.app.states.get(key(bob)), "stable");
  assert.equal(bob.app.states.get(key(alice)), "stable");
  assert.match(bob.app.remote.get(key(alice))!, /fingerprint:sha-256 AA/);
  assert.match(alice.app.remote.get(key(bob))!, /fingerprint:sha-256 BB/);
  assert.equal(alice.requests[0].type, "voice_join");
});

test("an SDP signed by a key other than the published one is never applied", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const mallory = await makeIdentity();
  // The server hands bob a key for alice that alice does not hold.
  const ids = new Map([
    ["alice", mallory.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  await bob.call!.join();
  await alice.call!.join();
  await settle();

  assert.equal(bob.app.remote.has(key(alice)), false);
  assert.match(bob.errors[0], /identity check failed on an incoming offer/);
});

test("app events become tiles, speaking marks, and sealed ICE", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const ids = new Map([
    ["alice", alice.ident.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  await bob.call!.join();
  await alice.call!.join();
  await settle();

  const fire = (detail: unknown) => alice.events.dispatchEvent(new CustomEvent(CALL_EVENT, { detail }));
  fire({ type: "levels", levels: { [key(bob)]: 0.5, "nobody:x": 0.9 } });
  assert.deepEqual(alice.speaking, [[key(bob)]]);

  // MediaStream does not exist under node, so the tile callback stays silent; the state still passes.
  fire({ type: "state", key: key(bob), state: "connected" });
  assert.deepEqual(alice.errors, []);

  fire({ type: "route", output: "receiver" });
  assert.deepEqual(alice.routes, ["receiver"]);
  alice.call!.setSpeaker(true);
  await settle();
  assert.ok(alice.app.ops.includes("speaker"));

  fire({ type: "ice", key: key(bob), candidate: { candidate: "candidate:1 1 udp 1 192.0.2.1 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 } });
  await settle();
  assert.ok(bob.app.ops.includes("candidate"));
});

test("mute and deafen go to the app and to the room", async () => {
  const alice = await makeSide("alice", "AA");
  connect([alice], new Map(), new Map());
  await alice.call!.join();
  alice.call!.setAudioState(true, true);
  await settle();
  assert.ok(alice.app.ops.includes("deafened"));
  assert.ok(alice.app.ops.includes("muted"));
  const state = alice.requests.find((r) => r.type === "voice_state");
  assert.deepEqual(state?.payload, { channel_id: CHANNEL, muted: true, video_on: false, screen_on: false, deafened: true });
  await alice.call!.leave();
  assert.equal(alice.app.started, false);
  assert.ok(alice.requests.some((r) => r.type === "voice_leave"));
});

test("a refused microphone stops the join before the room is entered", async () => {
  const alice = await makeSide("alice", "AA");
  const refuse = { postMessage: async (m: unknown) => ((m as { op: string }).op === "hello" ? { v: 1 } : (m as { op: string }).op === "start" ? "no" : true) };
  connect([alice], new Map(), new Map());
  const call = new NativeVoiceCall((alice.call as unknown as { o: VoiceCallOptions }).o, refuse, alice.events);
  await assert.rejects(call.join(), /microphone/);
  assert.equal(alice.requests.length, 0);
});

test("per-person playback goes to each peer of the person once per change, and sounds go to the app", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const ids = new Map([
    ["alice", alice.ident.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  await bob.call!.join();
  await alice.call!.join();
  await settle();
  const volumeOps = () => alice.app.ops.filter((o) => o === "volume").length;
  // The new peer got the default once, when its connection was made.
  assert.equal(volumeOps(), 1);
  alice.call!.setPeerAudio({ bob: { muted: true, volume: 1 } });
  alice.call!.setPeerAudio({ bob: { muted: true, volume: 1 } });
  await settle();
  assert.equal(volumeOps(), 2);
  alice.call!.setPeerAudio({}); // back to the default
  await settle();
  assert.equal(volumeOps(), 3);
  alice.call!.playSound("https://chat.example.org/a.wav", 0.4);
  await settle();
  assert.ok(alice.app.ops.includes("sound"));
});

test("a local candidate never overtakes the first description of its peer", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const ids = new Map([
    ["alice", alice.ident.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  const kinds: string[] = [];
  const o = (alice.call as unknown as { o: VoiceCallOptions }).o;
  const send = o.transport.send;
  o.transport.send = (type, payload, ref) => {
    if (type === "voice_signal") kinds.push((payload as { kind: string }).kind);
    send(type, payload, ref);
  };
  // As on a device: the candidates appear while the page still signs the SDP.
  const app = alice.app.postMessage.bind(alice.app);
  alice.app.postMessage = async (m) => {
    const reply = await app(m);
    if ((m as { op: string }).op === "local") {
      for (const candidate of [{ candidate: "c1", sdpMid: "0", sdpMLineIndex: 0 }, { candidate: "c2", sdpMid: "0", sdpMLineIndex: 0 }, null]) {
        alice.events.dispatchEvent(new CustomEvent(CALL_EVENT, { detail: { type: "ice", key: key(bob), candidate } }));
      }
    }
    return reply;
  };
  await bob.call!.join();
  await alice.call!.join();
  await settle();
  assert.deepEqual(kinds, ["offer", "ice", "ice", "ice"]);
  assert.equal(bob.app.ops.filter((op) => op === "candidate").length, 3);
});

for (const swapped of [false, true]) {
  const name = swapped
    ? "an offer signed by the served key is refused when that key replaced the pinned one"
    : "control: an offer signed by the pinned key is applied";
  test(name, async () => {
    const bob = await makeSide("bob", "BB");
    const alice = await makeSide("alice", "AA");
    const pinned = swapped ? (await makeIdentity()).wire : alice.ident.wire;
    await saveVerification({ peerUserID: "alice", digestHex: "", generation: 1, verifiedAt: 0, ed25519PubB64: pinned.ed25519_pub, source: "tofu", pinnedAt: 1 });
    try {
      const ids = new Map([
        ["alice", alice.ident.wire],
        ["bob", bob.ident.wire],
      ]);
      connect([alice, bob], new Map([[alice, [bob]]]), ids);
      await bob.call!.join();
      await alice.call!.join();
      await settle();
      assert.equal(bob.app.remote.has(key(alice)), !swapped, "VOICE ACCEPTED");
      if (swapped) assert.match(bob.errors[0], /identity check failed on an incoming offer/);
    } finally {
      await clearVerification("alice");
    }
  });
}

test("a received video becomes a camera or a screen share, by the sealed announcement", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  const ids = new Map([
    ["alice", alice.ident.wire],
    ["bob", bob.ident.wire],
  ]);
  connect([alice, bob], new Map([[alice, [bob]]]), ids);
  await bob.call!.join();
  await alice.call!.join();
  await settle();
  const k = key(bob);
  const fire = (detail: unknown) => alice.events.dispatchEvent(new CustomEvent(CALL_EVENT, { detail }));
  const videos = (...v: [string, boolean, boolean][]) => fire({ type: "videos", key: k, videos: v.map(([id, seen, fresh]) => ({ id, seen, fresh })) });
  const announce = async (kind: string, stream_id: string) => {
    const payload = await sealSignal(plainCrypto, CHANNEL, { stream_id });
    alice.call!.handleFrame({ type: "voice_signal", payload: { channel_id: CHANNEL, from_user: bob.user, from_device: bob.device, kind, payload } } as Frame);
    await settle();
  };
  const take = () => alice.videos.splice(0);

  videos(["cam", true, true]);
  assert.deepEqual(take(), [], "nothing before the peer is connected");
  fire({ type: "state", key: k, state: "connected" });
  assert.deepEqual(take(), [`${k} ${k}|cam `]);
  videos(["cam", true, true]);
  assert.deepEqual(take(), [], "no report without a change");
  await announce("screen_add", "scr");
  assert.ok(alice.app.ops.includes("screenVolume"));
  videos(["cam", true, true], ["scr", false, false]);
  assert.deepEqual(take(), [], "a share without a frame");
  videos(["cam", true, true], ["scr", true, false]);
  assert.deepEqual(take(), [`${k} ${k}|cam ${k}|scr`], "a still share stays");
  videos(["cam", true, false], ["scr", true, false]);
  assert.deepEqual(take(), [`${k}  ${k}|scr`], "a camera without frames goes");
  await announce("screen_remove", "scr");
  assert.deepEqual(take(), [`${k}  `]);
  fire({ type: "videos", key: k, videos: [{ id: 1, seen: true, fresh: true }] });
  fire({ type: "videos", key: "nobody:x", videos: [] });
  assert.deepEqual(take(), []);
  assert.deepEqual(alice.errors, []);
});

test("an app that refuses the screen volume does not stop the call", async () => {
  const bob = await makeSide("bob", "BB");
  const alice = await makeSide("alice", "AA");
  connect([alice, bob], new Map([[alice, [bob]]]), new Map([["alice", alice.ident.wire], ["bob", bob.ident.wire]]));
  const app = alice.app.postMessage.bind(alice.app);
  alice.app.postMessage = async (m) => {
    if ((m as { op: string }).op === "screenVolume") throw new Error("unknown request");
    return app(m);
  };
  await bob.call!.join();
  await alice.call!.join();
  await settle();
  const payload = await sealSignal(plainCrypto, CHANNEL, { stream_id: "scr" });
  alice.call!.handleFrame({ type: "voice_signal", payload: { channel_id: CHANNEL, from_user: bob.user, from_device: bob.device, kind: "screen_add", payload } } as Frame);
  alice.call!.setPeerAudio({ bob: { muted: true, volume: 0.5 } });
  await settle();
  assert.deepEqual(alice.errors, []);
  assert.equal(alice.app.ops.filter((o) => o === "volume").length, 2);
});

let pairs = 0;
async function pair(camera: boolean | null, startWithVideo = false) {
  // Each pair has its own names. Late work of an earlier test can pin an old identity in the shared test store, and a test with the same names would read it.
  const n = ++pairs;
  const bob = await makeSide(`bob${n}`, "BB");
  const alice = await makeSide(`alice${n}`, "AA");
  alice.app.camera = camera;
  connect([alice, bob], new Map([[alice, [bob]]]), new Map([[alice.user, alice.ident.wire], [bob.user, bob.ident.wire]]));
  (alice.call as unknown as { o: VoiceCallOptions }).o.startWithVideo = startWithVideo;
  const offers = () => bob.app.ops.filter((o) => o === "answer").length;
  const videoOn = () => alice.requests.filter((r) => r.type === "voice_state").map((r) => (r.payload as { video_on: boolean }).video_on);
  await bob.call!.join();
  await alice.call!.join();
  await settle();
  return { alice, bob, offers, videoOn, fire: (detail: unknown) => alice.events.dispatchEvent(new CustomEvent(CALL_EVENT, { detail })) };
}

test("the camera opens mid-call with one new offer, and off and on needs no offer", async () => {
  const { alice, offers, videoOn, fire } = await pair(true);
  assert.deepEqual([alice.call!.canCamera, alice.call!.joinedWithVideo, offers()], [true, false, 1]);
  assert.equal(alice.call!.setVideoEnabled(true), false, "no camera line yet");
  assert.equal(await alice.call!.enableCameraMidCall(), true);
  await settle();
  assert.deepEqual([alice.call!.joinedWithVideo, offers(), alice.app.cameras], [true, 2, ["true true"]]);
  assert.equal(await alice.call!.enableCameraMidCall(), false, "only one time");
  alice.call!.setVideoEnabled(false);
  alice.call!.setVideoEnabled(true);
  await settle();
  assert.deepEqual(alice.app.cameras, ["true true", "false true", "true true"]);
  assert.equal(offers(), 2);
  assert.deepEqual(videoOn(), [true, false, true]);
  fire({ type: "camera", running: false });
  fire({ type: "camera", running: true });
  fire({ type: "camera", running: "x" });
  assert.deepEqual(videoOn(), [true, false, true, false, true]);
  assert.deepEqual(alice.errors, []);
});

test("a flip turns the camera only while it is on", async () => {
  const { alice } = await pair(true);
  const dev = { ...DEFAULT_DEVICE_PREFS };
  await alice.call!.applyDevicePrefs({ ...dev, facing: "environment" });
  assert.deepEqual(alice.app.cameras, []);
  await alice.call!.enableCameraMidCall();
  await alice.call!.applyDevicePrefs({ ...dev, facing: "user" });
  await alice.call!.applyDevicePrefs({ ...dev, facing: "user" });
  assert.deepEqual(alice.app.cameras, ["true false", "true true"]);
});

test("a join with the camera on has the line from the start, and a camera that fails leaves an audio call", async () => {
  const ok = await pair(true, true);
  assert.deepEqual([ok.alice.call!.joinedWithVideo, ok.offers(), ok.alice.app.cameras], [true, 1, ["true true"]]);
  const bad = await pair(false, true);
  assert.deepEqual([bad.alice.call!.isJoined, bad.alice.call!.joinedWithVideo], [true, false]);
  assert.match(bad.alice.errors[0], /camera/);
  assert.equal(await bad.alice.call!.enableCameraMidCall(), false);
});

test("a camera that does not come back turns the button off", async () => {
  const { alice, videoOn } = await pair(true, true);
  let lost = 0;
  (alice.call as unknown as { o: VoiceCallOptions }).o.callbacks.onCameraLost = () => lost++;
  alice.app.camera = false;
  assert.equal(alice.call!.setVideoEnabled(true), true);
  await settle();
  assert.deepEqual([lost, videoOn()], [1, [true, false]]);
});

test("an app without a camera engine gets no camera and no budget request", async () => {
  const { alice, offers } = await pair(null, true);
  assert.equal(alice.call!.canCamera, false);
  assert.equal(await alice.call!.enableCameraMidCall(), false);
  assert.deepEqual([alice.app.cameras, alice.app.budgets, alice.errors, offers()], [[], [], [], 1]);
});

test("the budget is sent on a change only, and never above the limit of a phone", async () => {
  const { alice } = await pair(true);
  await alice.call!.enableCameraMidCall();
  await settle();
  const b = alice.app.budgets;
  assert.ok(b.length >= 1 && new Set(b).size === b.length, b.join(" "));
  for (const x of b) assert.ok(Number(x.split("/")[1]) <= 1_500_000, x);
});

test("two quick taps at the first opening open the camera only one time", async () => {
  const { alice, offers } = await pair(true);
  const both = await Promise.all([alice.call!.enableCameraMidCall(), alice.call!.enableCameraMidCall()]);
  await settle();
  assert.deepEqual([both, alice.app.cameras, offers()], [[true, false], ["true true"], 2]);
});

// Lets bob call enableCameraMidCall of alice, with a key lookup at bob that answers with next.
async function secondOffer(next: (real: () => Promise<Uint8Array | null>, n: number) => Promise<Uint8Array | null>) {
  const p = await pair(true);
  const inner = p.bob.call as unknown as { peerKey: (id: string) => Promise<Uint8Array | null> };
  const real = inner.peerKey;
  let n = 0;
  inner.peerKey = (id) => next(() => real(id), ++n);
  await p.alice.call!.enableCameraMidCall();
  for (let i = 0; i < 25; i++) await settle();
  return { ...p, lookups: () => n };
}

test("a key lookup that throws is tried again, and the offer is answered", async () => {
  const { bob, offers, lookups } = await secondOffer((real, n) => (n < 3 ? Promise.reject(new Error("transaction aborted")) : real()));
  assert.deepEqual([lookups(), offers(), bob.errors], [3, 2, []]);
});

test("a key lookup that throws each time refuses the offer", async () => {
  const { bob, offers, lookups } = await secondOffer(() => Promise.reject(new Error("transaction aborted")));
  assert.deepEqual([lookups(), offers()], [5, 1]);
  assert.match(bob.errors[0], /transaction aborted/);
});

test("a missing identity is not tried again", async () => {
  const { bob, offers, lookups } = await secondOffer(() => Promise.resolve(null));
  assert.deepEqual([lookups(), offers()], [1, 1]);
  assert.match(bob.errors[0], /identity check failed/);
});

async function gateSide(mic: boolean | null) {
  const n = ++pairs;
  const bob = await makeSide(`bob${n}`, "BB");
  const alice = await makeSide(`alice${n}`, "AA");
  alice.app.mic = mic;
  connect([alice, bob], new Map([[alice, [bob]]]), new Map([[alice.user, alice.ident.wire], [bob.user, bob.ident.wire]]));
  const open: boolean[] = [];
  (alice.call as unknown as { o: VoiceCallOptions }).o.callbacks.onMicGate = (o) => open.push(o);
  await bob.call!.join();
  return { alice, open, fire: (detail: unknown) => alice.events.dispatchEvent(new CustomEvent(CALL_EVENT, { detail })) };
}
const VAD = { ...DEFAULT_MIC_PREFS, mode: "vad" as const };

test("the transmit gate reaches the app before the room and before any peer", async () => {
  const { alice } = await gateSide(true);
  await alice.call!.applyMicPrefs(VAD);
  assert.deepEqual(alice.app.gates, [], "nothing before the start");
  await alice.call!.join();
  await settle();
  assert.deepEqual(alice.app.gates, ["vad 0.05 0.02 300"]);
  const ops = alice.app.ops;
  assert.ok(ops.indexOf("start") < ops.indexOf("mic") && ops.indexOf("mic") < ops.indexOf("peer"), ops.join(" "));
  await alice.call!.applyMicPrefs(VAD);
  await alice.call!.applyMicPrefs({ ...VAD, gain: 2 });
  assert.equal(alice.app.gates.length, 1, "only a changed gate is sent");
  await alice.call!.applyMicPrefs({ ...VAD, mode: "ptt", holdMs: 100 });
  alice.call!.setKeyHeld(true);
  assert.deepEqual(alice.app.gates.slice(1), ["ptt 0.05 0.02 100", "key true"]);
});

test("a gate that the app refuses stops the join and the microphone", async () => {
  const { alice } = await gateSide(false);
  await assert.rejects(alice.call!.join(), /refused/);
  assert.equal(alice.app.started, false);
  assert.equal(alice.requests.some((r) => r.type === "voice_join"), false);
});

test("an app without a gate gets no gate request and no second microphone", async () => {
  const { alice } = await gateSide(null);
  assert.equal(alice.call!.micLevel(), null, "no call yet");
  await alice.call!.join();
  alice.call!.setKeyHeld(true);
  assert.deepEqual([alice.call!.canGate, alice.call!.micLevel(), alice.app.gates], [false, 0, []]);
});

test("the gate and the level of the app reach the session, and the levels stop when nobody asks", async () => {
  const { alice, open, fire } = await gateSide(true);
  await alice.call!.join();
  fire({ type: "gate", open: false });
  fire({ type: "gate", open: "x" });
  fire({ type: "gate", open: true });
  assert.deepEqual(open, [false, true]);
  assert.equal(alice.call!.micLevel(), 0);
  alice.call!.micLevel();
  fire({ type: "mic", level: 0.4 });
  fire({ type: "mic", level: 7 });
  assert.equal(alice.call!.micLevel(), 0.4);
  const meter = () => alice.app.gates.filter((g) => g.startsWith("meter"));
  assert.deepEqual(meter(), ["meter true"]);
  await new Promise((r) => setTimeout(r, 1300));
  assert.deepEqual(meter(), ["meter true", "meter false"]);
});

async function blurSide(blur: boolean | null) {
  const p = await gateSide(null);
  p.alice.app.camera = true;
  p.alice.app.blur = blur;
  const prefs = (on: boolean) => ({ ...DEFAULT_DEVICE_PREFS, backgroundBlur: on });
  await p.alice.call!.applyDevicePrefs(prefs(true));
  (p.alice.call as unknown as { o: VoiceCallOptions }).o.startWithVideo = true;
  await p.alice.call!.join();
  return { ...p, prefs };
}

test("the blur reaches the app before the camera opens, and a change during the call too", async () => {
  const { alice, prefs } = await blurSide(true);
  assert.deepEqual(alice.app.cameras, ["blur true", "true true"]);
  await alice.call!.applyDevicePrefs(prefs(true));
  await alice.call!.applyDevicePrefs(prefs(false));
  assert.deepEqual(alice.app.cameras.slice(2), ["blur false"]);
});

test("a blur that the app refuses keeps the camera closed", async () => {
  const { alice } = await blurSide(false);
  assert.deepEqual([alice.app.cameras, alice.call!.joinedWithVideo, alice.call!.isJoined], [[], false, true]);
});

test("an app without background blur gets no request", async () => {
  const { alice } = await blurSide(null);
  assert.deepEqual(alice.app.cameras, ["true true"]);
});

async function dropped(canPark: boolean) {
  const { alice } = await gateSide(null);
  alice.app.canPark = canPark;
  assert.equal(alice.call!.detachMedia(), null, "no call yet");
  await alice.call!.join();
  const media = alice.call!.detachMedia();
  await alice.call!.leave();
  return { alice, media };
}

test("a dropped connection leaves the audio of the app running, and the close stops it", async () => {
  const { alice, media } = await dropped(true);
  assert.deepEqual([alice.app.parked, alice.app.started], [true, true]);
  assert.equal(alice.call!.detachMedia(), null, "only one time");
  closeParked(media!);
  await settle();
  assert.equal(alice.app.started, false);
});

test("the next call takes the audio over and does not stop it", async () => {
  const { alice, media } = await dropped(true);
  const o = { ...(alice.call as unknown as { o: VoiceCallOptions }).o, adoptMedia: media };
  const before = alice.app.ops.length;
  const next = new NativeVoiceCall(o, alice.app, alice.events);
  await next.join();
  await settle();
  const ops = alice.app.ops.slice(before);
  assert.ok(ops.includes("start") && !ops.includes("stop"), ops.join(" "));
  await next.leave();
  assert.equal(alice.app.started, false, "a leave of the user stops it");
});

test("an app that cannot park stops at a drop", async () => {
  const { alice, media } = await dropped(false);
  assert.deepEqual([media, alice.app.parked, alice.app.started], [null, false, false]);
});

test("a start that the app refuses in the background says why", async () => {
  const { alice } = await gateSide(null);
  const post = alice.app.postMessage.bind(alice.app);
  alice.app.postMessage = async (m: unknown) => {
    if ((m as { op: string }).op === "start") throw new Error("the app is in the background");
    return post(m);
  };
  await assert.rejects(alice.call!.join(), /away too long/);
});

test("the diagnostics hold the path and the streams that the app reports", async () => {
  const { alice, bob } = await pair(null);
  const key = `${bob.user}:${bob.device}`;
  let d = await alice.call!.diagnostics();
  assert.deepEqual([d.peers[0].key, d.peers[0].pair, d.peers[0].media, d.blur], [key, undefined, undefined, undefined], "an older app");
  alice.app.stats = {
    peers: {
      [key]: [
        { id: "T", type: "transport", selectedCandidatePairId: "P" },
        { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R", currentRoundTripTime: 0.031, bytesSent: 5 },
        { id: "L", type: "local-candidate", candidateType: "host", address: "10.0.0.1", port: 5, protocol: "udp" },
        { id: "R", type: "remote-candidate", candidateType: "relay", address: "10.0.0.2", port: 6, protocol: "udp" },
        { id: "I", type: "inbound-rtp", kind: "audio", codecId: "C" },
        { id: "C", type: "codec", mimeType: "audio/opus" },
      ],
    },
    blur: { ms: 8.6, fast: true },
  };
  d = await alice.call!.diagnostics();
  assert.deepEqual([d.peers[0].pair?.localType, d.peers[0].pair?.remoteType, d.peers[0].pair?.rttMs], ["host", "relay", 31]);
  assert.deepEqual([d.peers[0].media, d.blur], [["↓ audio opus"], { costMs: 9, every: 1, gaveUp: false, fast: true }]);
  alice.app.stats = { peers: 5, blur: { ms: "x" } };
  d = await alice.call!.diagnostics();
  assert.deepEqual([d.peers[0].pair, d.blur], [undefined, undefined]);
});

test("the diagnostics hold no credential", async () => {
  const { alice } = await pair(null);
  (alice.call as unknown as { iceServers: unknown[] }).iceServers = [{ urls: ["turn:t"], username: "u-secret", credential: "c-secret" }];
  assert.doesNotMatch(JSON.stringify(await alice.call!.diagnostics()), /secret/);
});
