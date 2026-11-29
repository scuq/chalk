// The pin of the home server, while iOS aborts the database of the page (140-9b).

import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearServerPin, saveServerPin } from "./idb";
import { PinUnreadable, loadPinnedServerKey, pinServerKey } from "./server-pin";

const g = globalThis as unknown as { document?: { visibilityState: string } };
const key = (n: number) => new Uint8Array(32).fill(n);

/** Runs fn while each read of the database fails, and counts the reads. */
async function broken<T>(state: string, fn: () => Promise<T>): Promise<{ value: T; reads: number }> {
  const real = indexedDB.open;
  let reads = 0;
  g.document = { visibilityState: state };
  indexedDB.open = (() => {
    reads++;
    throw new Error("gone");
  }) as unknown as typeof real;
  try {
    return { value: await fn(), reads };
  } finally {
    indexedDB.open = real;
    delete g.document;
  }
}

test("a page that knows the pin keeps it when the database fails", async () => {
  await pinServerKey(key(1), "registration", "https://a");
  const r = await broken("visible", () => loadPinnedServerKey("https://a"));
  assert.deepEqual([r.value, r.reads], [key(1), 1]);
});

test("in the background the known pin is used without a read", async () => {
  await pinServerKey(key(2), "registration", "https://b");
  const r = await broken("hidden", () => loadPinnedServerKey("https://b"));
  assert.deepEqual([r.value, r.reads], [key(2), 0]);
});

test("a pin is never taken from another origin", async () => {
  await pinServerKey(key(3), "registration", "https://c");
  await assert.rejects(broken("hidden", () => loadPinnedServerKey("https://d")), PinUnreadable);
});

test("a visible page follows the store, also a removed and a changed pin", async () => {
  await pinServerKey(key(4), "registration", "https://e");
  await pinServerKey(key(5), "repin", "https://e");
  assert.deepEqual(await loadPinnedServerKey("https://e"), key(5));
  await clearServerPin("https://e");
  assert.equal(await loadPinnedServerKey("https://e"), null);
  await assert.rejects(broken("hidden", () => loadPinnedServerKey("https://e")), PinUnreadable);
});

test("only a read that succeeds and finds nothing is a first contact", async () => {
  assert.equal(await loadPinnedServerKey("https://new"), null);
  for (const state of ["visible", "hidden"]) {
    await assert.rejects(broken(state, () => loadPinnedServerKey("https://new")), PinUnreadable);
  }
});

test("a broken record is not a first contact", async () => {
  for (const [i, ed25519PubB64] of ["%%%", "AA==", ""].entries()) {
    const origin = `https://broken${i}`;
    await saveServerPin({ origin, ed25519PubB64, fingerprint: "", source: "tofu", pinnedAt: 1 });
    await assert.rejects(loadPinnedServerKey(origin), PinUnreadable, ed25519PubB64);
  }
});
