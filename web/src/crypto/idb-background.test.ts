// iOS aborts most transactions of a page whose app is in the background. A read
// must get through, and a write must never run late.

import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearVerification, loadVerification, saveVerification } from "./idb";

const g = globalThis as unknown as { document?: { visibilityState: string } };
const rec = { peerUserID: "p", ed25519PubB64: "a" } as unknown as Parameters<typeof saveVerification>[0];

/** Runs fn while the first n transactions of mode abort. Returns how many transactions of mode started. */
async function aborting(n: number, mode: string, state: string, fn: () => Promise<unknown>): Promise<{ started: number; err: unknown; value: unknown }> {
  const proto = IDBDatabase.prototype;
  const real = proto.transaction;
  let started = 0;
  g.document = { visibilityState: state };
  proto.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real>) {
    const t = real.apply(this, a);
    if (a[1] === mode && ++started <= n) queueMicrotask(() => t.abort());
    return t;
  } as typeof real;
  try {
    const value = await fn();
    return { started, value, err: null };
  } catch (err) {
    return { started, err, value: undefined };
  } finally {
    proto.transaction = real;
    delete g.document;
  }
}

test("a read that iOS aborts in the background runs again", async () => {
  await saveVerification(rec);
  const r = await aborting(5, "readonly", "hidden", () => loadVerification("p"));
  assert.equal(r.err, null);
  assert.equal((r.value as { peerUserID: string }).peerUserID, "p");
});

test("a read of a visible page fails at once", async () => {
  const r = await aborting(1, "readonly", "visible", () => loadVerification("p"));
  assert.ok(r.err);
  assert.equal(r.started, 1);
});

test("a write never runs again", async () => {
  await clearVerification("p");
  const r = await aborting(1, "readwrite", "hidden", () => saveVerification(rec));
  assert.ok(r.err);
  assert.equal(r.started, 1);
  await new Promise((res) => setTimeout(res, 400));
  assert.equal(await loadVerification("p"), null);
});

test("a read that aborts each time gives up", async () => {
  const r = await aborting(1e9, "readonly", "hidden", () => loadVerification("p"));
  assert.ok(r.err);
  assert.equal(r.started, 40);
});
