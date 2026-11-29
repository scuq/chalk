import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearVerification, loadVerification } from "../crypto/idb";
import { deriveIdentity, type DerivedIdentity } from "../crypto/identity";
import { markManuallyVerified } from "../crypto/trust";
import { VoiceCall, type VoiceCallOptions } from "./call";
import { NativeVoiceCall } from "./native-call";
import { pinnedPeerKey, sessionPeerKey } from "./peer-key";
import { extractFingerprints, signFingerprints, type FingerprintContext } from "./signal-crypto";

const BOB = "bbbbbbbb-0000-4000-8000-000000000002";
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

async function setup() {
  await clearVerification(BOB);
  const bob = await deriveIdentity(new Uint8Array(64).fill(2), 1);
  const mallory = await deriveIdentity(new Uint8Array(64).fill(3), 1);
  const s = { served: bob as DerivedIdentity | null, asked: 0, bob, mallory, offline: false };
  const transport = {
    isOpen: () => true,
    send: () => {},
    request: async (type: string): Promise<any> => {
      if (s.offline) throw new Error("offline");
      if (type === "fetch_identity_chain") return { generations: [] };
      s.asked++;
      const id = s.served;
      return id
        ? { found: true, generation: 1, x25519_pub: b64(id.x25519Public), ed25519_pub: b64(id.ed25519Public), self_sig: b64(id.selfSig) }
        : { found: false };
    },
  };
  return { s, transport: transport as VoiceCallOptions["transport"] };
}

test("a member: the pinned key passes, a replaced one does not, and a confirm admits it", async () => {
  const { s, transport } = await setup();
  const key = pinnedPeerKey(transport);
  assert.deepEqual(await key(BOB), s.bob.ed25519Public);
  assert.equal((await loadVerification(BOB))?.source, "tofu");
  s.served = s.mallory;
  assert.equal(await key(BOB), null);
  await markManuallyVerified(BOB, s.mallory.ed25519Public, "digest", 1);
  assert.deepEqual(await key(BOB), s.mallory.ed25519Public);
  s.served = null;
  assert.equal(await key(BOB), null);
});

test("a guest: the first key of the session stays, writes no pin, and a missing one is asked again", async () => {
  const { s, transport } = await setup();
  const key = sessionPeerKey(transport);
  s.served = null;
  assert.equal(await key(BOB), null);
  s.offline = true;
  assert.equal(await key(BOB), null);
  s.offline = false;
  s.served = s.bob;
  assert.deepEqual(await key(BOB), s.bob.ed25519Public);
  const asked = s.asked;
  s.served = s.mallory;
  assert.deepEqual(await key(BOB), s.bob.ed25519Public);
  assert.equal(s.asked, asked);
  assert.equal(await loadVerification(BOB), null);
});

for (const engine of ["web", "native"] as const) {
  test(`the ${engine} engine refuses a description that the replaced key signed`, async () => {
    const { s, transport } = await setup();
    const o = { channelID: "c", selfUserID: "alice", selfDeviceID: "a1", transport, ed25519Private: s.bob.ed25519Private, startWithVideo: false, callbacks: {} } as unknown as VoiceCallOptions;
    const make = (over: Partial<VoiceCallOptions> = {}) =>
      engine === "web" ? new VoiceCall({ ...o, ...over }) : new NativeVoiceCall({ ...o, ...over }, { postMessage: async () => true }, new EventTarget());
    const sdp = "v=0\r\na=fingerprint:sha-256 AA:BB\r\n";
    const ctx: FingerprintContext = { channelID: "c", fromUser: BOB, fromDevice: "b1", toUser: "alice", toDevice: "a1" };
    const check = async (call: unknown, by: DerivedIdentity) =>
      (call as { verifySdp(p: unknown, sig: unknown): Promise<boolean> }).verifySdp(
        { key: `${BOB}:b1`, userID: BOB, deviceID: "b1" },
        { sdp, fp_sig: await signFingerprints(by.ed25519Private, ctx, extractFingerprints(sdp)) },
      );
    const call = make();
    assert.equal(await check(call, s.bob), true, "control: the pinned key");
    assert.equal(await check(call, s.mallory), false, "a key that nobody serves");
    s.served = s.mallory;
    assert.equal(await check(call, s.mallory), false, "REPLACED KEY ACCEPTED");
    assert.equal(await check(make(), s.mallory), false, "REPLACED KEY ACCEPTED in a new call");
    await markManuallyVerified(BOB, s.mallory.ed25519Public, "digest", 1);
    assert.equal(await check(call, s.mallory), true, "after the confirm");
    // A guest passes its own rule, and the engine must use it.
    const guest = make({ peerKey: async () => s.bob.ed25519Public });
    assert.equal(await check(guest, s.mallory), false);
    assert.equal(await check(guest, s.bob), true);
  });
}
