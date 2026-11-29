// 142-1: a channel key goes only to the identity that this device pinned.

import "fake-indexeddb/auto";
import { test } from "node:test";
import { strict as assert } from "node:assert";

import { ChannelCrypto, type CryptoTransport } from "./channel-crypto";
import { deriveIdentity, type DerivedIdentity } from "./identity";
import { clearSpaceKeys, clearVerification } from "./idb";
import { unwrapSpaceKeySigned } from "./spacekey";
import { fetchTrustedIdentity, markManuallyVerified } from "./trust";

const ALICE = "aaaaaaaa-0000-4000-8000-000000000001";
const BOB = "bbbbbbbb-0000-4000-8000-000000000002";
const CH = "11111111-2222-4333-8444-555555555555";

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function setup() {
  await clearSpaceKeys();
  for (const id of [ALICE, BOB]) await clearVerification(id);
  const ids = new Map<string, DerivedIdentity>();
  const wraps = new Map<string, { suite: number; blob: string }>();
  let current = 1;
  const transport: CryptoTransport = {
    async request(type: string, p: any): Promise<any> {
      switch (type) {
        case "fetch_identity": {
          const id = ids.get(p.user_id);
          if (!id) return { found: false };
          return { found: true, generation: 1, x25519_pub: b64(id.x25519Public), ed25519_pub: b64(id.ed25519Public), self_sig: b64(id.selfSig) };
        }
        case "fetch_identity_chain":
          return { user_id: p.user_id, generations: [] };
        case "publish_channel_key":
          wraps.set(`${p.key_version}:${p.recipient_id}`, { suite: p.wrap_suite, blob: p.blob });
          return {};
        case "fetch_channel_key": {
          const w = wraps.get(`${p.key_version}:${ALICE}`);
          return w ? { found: true, wrap_suite: w.suite, blob: w.blob, key_version: p.key_version } : { found: false };
        }
        case "fetch_channel_key_recipients": {
          const own = [...wraps].filter(([k]) => k.startsWith(`${p.key_version}:`));
          return {
            recipients: own.map(([k]) => k.split(":")[1]),
            wrap_suites: Object.fromEntries(own.map(([k, w]) => [k.split(":")[1], w.suite])),
          };
        }
        case "rotate_channel_key":
          rotations.push(p);
          current = p.expected_version + 1;
          for (const w of p.wraps) wraps.set(`${current}:${w.recipient_id}`, { suite: w.wrap_suite, blob: w.blob });
          return { channel_id: CH, current_key_version: current };
      }
      throw new Error("unexpected " + type);
    },
  };
  const refused: string[] = [];
  const rotations: any[] = [];
  const alice = await deriveIdentity(new Uint8Array(64).fill(1), 1);
  const bob = await deriveIdentity(new Uint8Array(64).fill(2), 1);
  const mallory = await deriveIdentity(new Uint8Array(64).fill(3), 1);
  ids.set(ALICE, alice).set(BOB, bob);
  const cc = new ChannelCrypto(transport, { userID: ALICE, ...alice }, {
    keyWaitMs: 10,
    onIdentityRefused: (ch, id) => refused.push(`${ch}/${id}`),
  });
  // Opens the wrap that was made for bob with the private key of who.
  const opensWith = async (who: DerivedIdentity, v: number): Promise<boolean> => {
    const w = wraps.get(`${v}:${BOB}`);
    if (!w) return false;
    const slot = { channelID: CH, keyVersion: v, recipientID: BOB };
    return (await unwrapSpaceKeySigned({ suite: w.suite, blob: unb64(w.blob) }, who.x25519Private, slot, ALICE, alice.ed25519Public)) !== null;
  };
  assert.equal((await fetchTrustedIdentity(transport, BOB))?.pin, "first_seen");
  return { refused, rotations, ids, transport, cc, bob, mallory, opensWith };
}

test("control: a pinned member with an unchanged identity gets the key on a handout and on a rotation", async () => {
  const s = await setup();
  assert.equal(await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE), "ready");
  assert.equal(await s.opensWith(s.bob, 1), true);
  assert.equal((await s.cc.rotateChannelKeyAtomic(CH, [ALICE, BOB], 1)).kind, "rotated");
  assert.equal(await s.opensWith(s.bob, 2), true);
  assert.equal(await s.opensWith(s.mallory, 2), false);
});

test("control: the pin store itself reports the replaced identity as changed", async () => {
  const s = await setup();
  s.ids.set(BOB, s.mallory);
  assert.equal((await fetchTrustedIdentity(s.transport, BOB))?.pin, "changed");
});

test("a handout gives no key to an identity that replaced the pinned one", async () => {
  const s = await setup();
  s.ids.set(BOB, s.mallory);
  await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE);
  assert.equal(await s.opensWith(s.mallory, 1), false, "HANDOUT LEAKED");
  assert.deepEqual(s.refused, [`${CH}/${BOB}`]);
});

test("a rotation gives no key to an identity that replaced the pinned one", async () => {
  const s = await setup();
  await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE);
  s.ids.set(BOB, s.mallory);
  await s.cc.rotateChannelKeyAtomic(CH, [ALICE, BOB], 1);
  assert.equal(await s.opensWith(s.mallory, 2), false, "ROTATION LEAKED");
  assert.deepEqual(s.rotations[0].omitted, [BOB]);
  assert.deepEqual(s.rotations[0].wraps.map((w: any) => w.recipient_id), [ALICE]);
  assert.ok(s.refused.includes(`${CH}/${BOB}`));
});

test("a rotation with no refused member names nobody as omitted, so an older server accepts it", async () => {
  const s = await setup();
  await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE);
  await s.cc.rotateChannelKeyAtomic(CH, [ALICE, BOB], 1);
  assert.equal("omitted" in s.rotations[0], false);
});

test("a confirmed new identity gets the key that it was left out of", async () => {
  const s = await setup();
  await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE);
  const fresh = s.mallory; // here the same replacement is bob's own new start
  s.ids.set(BOB, fresh);
  await s.cc.rotateChannelKeyAtomic(CH, [ALICE, BOB], 1);
  assert.equal(await s.opensWith(fresh, 2), false);
  await markManuallyVerified(BOB, fresh.ed25519Public, "digest", 1);
  assert.equal(await s.cc.reshareKey(CH, [ALICE, BOB]), true);
  assert.equal(await s.opensWith(fresh, 2), true);
});

test("every wrap path refuses: the creator-only rotation and the manual re-share too", async () => {
  const s = await setup();
  await s.cc.ensureChannelKey(CH, [ALICE], ALICE);
  s.ids.set(BOB, s.mallory);
  await s.cc.reshareKey(CH, [ALICE, BOB]);
  assert.equal(await s.opensWith(s.mallory, 1), false);
  await s.cc.rotateChannelKey(CH, [ALICE, BOB], 2);
  assert.equal(await s.opensWith(s.mallory, 2), false);
});

test("an identity lookup that fails gives no key", async () => {
  const s = await setup();
  const real = s.transport.request;
  s.transport.request = async (type: string, p: any): Promise<any> => {
    if (type === "fetch_identity") throw new Error("offline");
    return real.call(s.transport, type, p);
  };
  await s.cc.ensureChannelKey(CH, [ALICE, BOB], ALICE);
  assert.equal(await s.opensWith(s.bob, 1), false);
  assert.equal((await s.cc.rotateChannelKeyAtomic(CH, [ALICE, BOB], 1)).kind, "failed");
});
