// 136-4d: tests of the page side of the iOS push bridge: the reply check, the
// payload, the reconcile plan, and the tap target. The 164-1 tests at the end
// cover push on by default: the planner, the opt-out flag, and the automatic register. The app side is in ios/chalkTests/PushTests.swift.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { PushStatePayload } from "../proto";
import {
  apnsPayload,
  installIOSOpenListener,
  IOS_OPEN_EVENT,
  IOS_OPEN_SLOT,
  nativeBadgeMessage,
  nativePushBridge,
  nativePushOptedOut,
  NATIVE_OPT_OUT_KEY,
  openTargetFromIOS,
  parseNativeReply,
  planNativeAuto,
  planNativeReconcile,
  reconcileNativePush,
  setNativePushOptOut,
  type NativeReply,
} from "./ios-push";
import type { PushClient } from "./push";

const P256DH = "B" + "A".repeat(86);
const AUTH = "A".repeat(22);
const TOKEN = "00fc13adff785122b4ad28809a3420982341241421348097878e577c991de8f0";
const ID = "11111111-1111-1111-1111-111111111111";

const good = { ok: true, token: TOKEN.toUpperCase(), p256dh: P256DH, auth: AUTH, topic: "at.73c.chalk", environment: "production" };

test("the bridge exists only where WebKit gives a reply handler", () => {
  const h = { postMessage: async () => null };
  assert.equal(nativePushBridge({ webkit: { messageHandlers: { chalkPush: h } } }), h);
  assert.equal(nativePushBridge({ webkit: { messageHandlers: { other: h } } }), null);
  assert.equal(nativePushBridge({ webkit: { messageHandlers: { chalkPush: {} } } }), null);
  assert.equal(nativePushBridge({}), null);
  assert.equal(nativePushBridge(undefined), null);
});

test("a good reply from the app becomes a registration", () => {
  const r = parseNativeReply(good);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.reg.token, TOKEN);
  assert.deepEqual(apnsPayload(r.reg, "all"), {
    token: TOKEN, p256dh: P256DH, auth: AUTH, scope: "all", topic: "at.73c.chalk", environment: "production",
  });
});

test("a bad or failed reply is refused", () => {
  assert.deepEqual(parseNativeReply({ ok: false, error: "denied" }), { ok: false, error: "denied" });
  assert.deepEqual(parseNativeReply({ ok: false, error: "whatever" }), { ok: false, error: "unavailable" });
  for (const bad of [
    null, "x", 1, {},
    { ...good, token: "" }, { ...good, token: "zz" }, { ...good, token: "a".repeat(201) },
    { ...good, p256dh: P256DH.slice(1) }, { ...good, p256dh: "%%%" }, { ...good, auth: AUTH + "AA" },
    { ...good, topic: "" }, { ...good, environment: "staging" },
  ]) {
    assert.deepEqual(parseNativeReply(bad), { ok: false, error: "unavailable" }, JSON.stringify(bad));
  }
});

const state = (o: Partial<PushStatePayload> = {}): PushStatePayload => ({
  enabled: true, subscribed: true, key_current: true, kind: "apns", endpoint: TOKEN, scope: "dms",
  apns_topic: "at.73c.chalk", apns_environment: "production", ...o,
});
const ok = parseNativeReply(good) as NativeReply;

test("reconcile keeps the server row in step with the app's token", () => {
  assert.deepEqual(planNativeReconcile(state(), ok), { kind: "upload", scope: "dms" });
  assert.deepEqual(planNativeReconcile(state({ endpoint: "ab12" }), ok), { kind: "upload", scope: "dms" });
  assert.deepEqual(planNativeReconcile(state({ key_current: false, scope: "all" }), ok), { kind: "upload", scope: "all" });
  assert.deepEqual(planNativeReconcile(state(), { ok: false, error: "denied" }), { kind: "drop-server" });
  assert.deepEqual(planNativeReconcile(state(), { ok: false, error: "unavailable" }), { kind: "none" });
  for (const o of [{ subscribed: false }, { kind: "webpush" as const }, { apns_topic: "" }, { enabled: false }]) {
    assert.deepEqual(planNativeReconcile(state(o), ok), { kind: "none" }, JSON.stringify(o));
  }
});

test("a tap from the app opens only ids that look like ids", () => {
  assert.deepEqual(openTargetFromIOS({ channelID: ID }), { channelID: ID });
  assert.deepEqual(openTargetFromIOS({ channelID: ID, threadID: ID }), { channelID: ID, threadID: ID });
  assert.deepEqual(openTargetFromIOS({ reminderID: ID }), { reminderID: ID });
  assert.deepEqual(openTargetFromIOS({ channelID: ID, threadID: "../x" }), { channelID: ID });
  assert.equal(openTargetFromIOS({ channelID: "javascript:x" }), null);
  assert.equal(openTargetFromIOS({ threadID: ID }), null);
  assert.equal(openTargetFromIOS(null), null);
});

test("the badge message to the app carries a whole count from 0 to 9999", () => {
  assert.deepEqual(nativeBadgeMessage(3), { op: "badge", count: 3 });
  assert.deepEqual(nativeBadgeMessage(0), { op: "badge", count: 0 });
  assert.deepEqual(nativeBadgeMessage(-2), { op: "badge", count: 0 });
  assert.deepEqual(nativeBadgeMessage(2.7), { op: "badge", count: 2 });
  assert.deepEqual(nativeBadgeMessage(1e9), { op: "badge", count: 9999 });
  assert.deepEqual(nativeBadgeMessage(Number.NaN), { op: "badge", count: 0 });
});

// A window with the iOS push bridge.
function withShellWindow(fn: (w: EventTarget & Record<string, unknown>) => void) {
  const g = globalThis as { window?: unknown };
  const before = g.window;
  const w = new EventTarget() as EventTarget & Record<string, unknown>;
  w.webkit = { messageHandlers: { chalkPush: { postMessage: async () => null } } };
  w.chalkIOS = { shell: "chalk-ios/1", platform: "ios" };
  g.window = w;
  try {
    fn(w);
  } finally {
    g.window = before;
  }
}

test("143-2: a target that came before the listener is not lost", () => {
  withShellWindow((w) => {
    w[IOS_OPEN_SLOT] = { channelID: ID };
    const now: unknown[] = [];
    const early: unknown[] = [];
    const off = installIOSOpenListener((t) => now.push(t), (t) => early.push(t));
    assert.deepEqual(early, [{ channelID: ID }]);
    assert.deepEqual(now, []);
    assert.equal(IOS_OPEN_SLOT in w, false);
    off();
  });
});

test("143-2: a target with the listener on goes out once and leaves no copy", () => {
  withShellWindow((w) => {
    const now: unknown[] = [];
    const early: unknown[] = [];
    const off = installIOSOpenListener((t) => now.push(t), (t) => early.push(t));
    w[IOS_OPEN_SLOT] = { channelID: ID };
    w.dispatchEvent(Object.assign(new Event(IOS_OPEN_EVENT), { detail: { channelID: ID } }));
    off();
    installIOSOpenListener((t) => now.push(t), (t) => early.push(t))();
    assert.deepEqual(now, [{ channelID: ID }]);
    assert.deepEqual(early, []);
  });
});

test("143-2: a bad early target is dropped", () => {
  withShellWindow((w) => {
    w[IOS_OPEN_SLOT] = { channelID: "javascript:x" };
    const early: unknown[] = [];
    installIOSOpenListener(() => {}, (t) => early.push(t))();
    assert.deepEqual(early, []);
  });
});

// 164-1: push is on by default in the iOS app. These tests cover the automatic register.

const offered: PushStatePayload = { enabled: true, subscribed: false, key_current: true, apns_topic: "at.73c.chalk" };

test("164-1: the app turns push on by itself only when the server offers APNs and the session has no row", () => {
  assert.equal(planNativeAuto(offered, false), true);
  assert.equal(planNativeAuto({ ...offered, enabled: false }, false), false);
  assert.equal(planNativeAuto({ ...offered, apns_topic: undefined }, false), false);
  assert.equal(planNativeAuto({ ...offered, subscribed: true, kind: "apns" }, false), false);
});

test("164-1: a user who turned push off on this device is not signed up again", () => {
  assert.equal(planNativeAuto(offered, true), false);
});

// memStore returns a stand-in for localStorage that keeps its values in a Map.
function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}

test("164-1: the opt-out flag is set by turning push off and cleared by turning it on", () => {
  const st = memStore();
  assert.equal(nativePushOptedOut(st), false);
  setNativePushOptOut(true, st);
  assert.equal(st.m.get(NATIVE_OPT_OUT_KEY), "1");
  assert.equal(nativePushOptedOut(st), true);
  setNativePushOptOut(false, st);
  assert.equal(nativePushOptedOut(st), false);
  assert.equal(nativePushOptedOut(null), false);
});

// runInShell runs fn with a window that has the app bridge, and with storage st. The bridge answers each request with reply and records it in posts.
async function runInShell(reply: unknown, st: ReturnType<typeof memStore>, fn: (posts: unknown[]) => Promise<void>) {
  const g = globalThis as { window?: unknown; localStorage?: unknown };
  const before = { window: g.window, localStorage: g.localStorage };
  const posts: unknown[] = [];
  g.window = { webkit: { messageHandlers: { chalkPush: { postMessage: async (m: unknown) => (posts.push(m), reply) } } } };
  g.localStorage = st;
  try {
    await fn(posts);
  } finally {
    g.window = before.window;
    g.localStorage = before.localStorage;
  }
}

// fakeClient answers push_state with state, and any other request with a subscribed state. It records each request in sent.
function fakeClient(state: PushStatePayload) {
  const sent: { type: string; payload?: unknown }[] = [];
  const client: PushClient = {
    isSealed: () => true,
    request: async <P, R>(type: string, payload?: P) => {
      sent.push({ type, payload });
      return (type === "push_state" ? state : { ...state, subscribed: true, kind: "apns" }) as R;
    },
  };
  return { client, sent };
}

// These three tests run in this order, because autoTried keeps its value between them.
// The first test must not set autoTried, and the second must set it.
test("164-1: with the opt-out flag set, the app is not asked", async () => {
  const st = memStore();
  setNativePushOptOut(true, st);
  await runInShell(good, st, async (posts) => {
    const { client, sent } = fakeClient(offered);
    await reconcileNativePush(client);
    assert.deepEqual(posts, []);
    assert.deepEqual(sent.map((r) => r.type), ["push_state"]);
  });
});

test("164-1: a session with no row asks the app with the prompt and subscribes to DMs", async () => {
  await runInShell(good, memStore(), async (posts) => {
    const { client, sent } = fakeClient(offered);
    await reconcileNativePush(client);
    assert.deepEqual(posts, [{ op: "register", prompt: true }]);
    assert.deepEqual(sent.map((r) => r.type), ["push_state", "push_subscribe_apns"]);
    assert.equal((sent[1].payload as { scope: string }).scope, "dms");
  });
});

test("164-1: the automatic register runs once per page load, so a reconnect does not ask again", async () => {
  await runInShell({ ok: false, error: "denied" }, memStore(), async (posts) => {
    const { client, sent } = fakeClient(offered);
    await reconcileNativePush(client);
    assert.deepEqual(posts, []);
    assert.deepEqual(sent.map((r) => r.type), ["push_state"]);
  });
});
