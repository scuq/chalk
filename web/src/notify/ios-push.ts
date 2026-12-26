// 136-4d: native push for the iOS app. The page asks the app for an APNs
// registration and sends it to the server. The app is the iOS shell in ios/.
//
// The app gives the page one WebKit reply handler, window.webkit.messageHandlers.chalkPush.
// It exists only inside the app. The page posts one of two requests:
//
//   - {op: "register", prompt}: if prompt is true, the app shows the iOS permission prompt
//     when the user has not decided yet.
//   - {op: "badge", count}: the app sets the badge on the app icon and answers true (see setNativeBadge).
//
// The app answers a register request with one of two objects:
//
//   - {ok: true, token, p256dh, auth, topic, environment}: token is lowercase hex,
//     p256dh is a 65-byte P-256 public key, auth is a 16-byte secret, both in base64url.
//     environment is "production" or "sandbox".
//   - {ok: false, error: "denied" | "unavailable"}.
//
// The page treats every other reply as "unavailable" (see parseNativeReply).
// The token and the public key go to the server only on the sealed WebSocket.
//
// Reconcile rule: after each welcome, a session with an APNs row asks the app without a prompt.
// The page always uploads the registration again, the token and the keys.
// It does not compare them with the server row, because the server cannot report the key that it holds.
// If the device keys changed and the server kept the old key, the extension could not decrypt
// and showed its fallback text.
// If the user turned notifications off in the iOS Settings app, the page sends push_unsubscribe.
// If the app cannot answer, the page does nothing.
//
// Default on (164-1): a session with no row asks the app with a prompt, and uploads with the scope "dms".
// This happens only if the server offers APNs and the user did not turn push off in the app on this device.
// This happens at most once in each page load.
// iOS shows its permission prompt only while the user has not decided.
// If the user allowed push before, the app answers with no prompt. If the user refused, the app answers "denied" and the page does nothing.
// Browsers and the macOS app have no chalkPush handler, so they keep the opt-in of phase 65.
//
// A tap on a notification reaches the page as a chalk-ios-open event (see installIOSOpenListener).

import {
  TypePushState,
  TypePushSubscribeAPNs,
  TypePushUnsubscribe,
  type PushStatePayload,
  type PushSubscribeAPNsPayload,
} from "../proto";
import { notifyPushSubscribed, type PushClient, type PushScope } from "./push";
import type { OpenTarget } from "../sw-logic";

/** IOS_OPEN_EVENT is the name of the CustomEvent that the app dispatches on window when the user taps a notification. */
export const IOS_OPEN_EVENT = "chalk-ios-open";

const HANDLER = "chalkPush";
const MAX_TOKEN = 200;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A NativeRegistration is the checked content of a successful reply from the app. The token is lowercase hex. */
export interface NativeRegistration {
  token: string;
  p256dh: string;
  auth: string;
  topic: string;
  environment: "production" | "sandbox";
}

/** A NativeReply is a registration, or the reason why the app gave none. "denied" means the user refused notifications. */
export type NativeReply = { ok: true; reg: NativeRegistration } | { ok: false; error: "denied" | "unavailable" };

interface ReplyHandler {
  postMessage(msg: unknown): Promise<unknown>;
}

/**
 * nativePushBridge returns the chalkPush reply handler of w, or null if w has
 * none. It reads the handler structurally. It is not null only inside the iOS app.
 */
export function nativePushBridge(w: unknown = typeof window === "undefined" ? undefined : window): ReplyHandler | null {
  const h = (w as { webkit?: { messageHandlers?: Record<string, unknown> } } | undefined)?.webkit?.messageHandlers?.[
    HANDLER
  ] as Partial<ReplyHandler> | undefined;
  return h && typeof h.postMessage === "function" ? (h as ReplyHandler) : null;
}

// b64urlLength returns the decoded length in bytes of s, or -1 if s is not base64url.
function b64urlLength(s: unknown): number {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]+={0,2}$/.test(s)) return -1;
  const body = s.replace(/=+$/, "");
  if (body.length % 4 === 1) return -1;
  return Math.floor((body.length * 3) / 4);
}

/**
 * parseNativeReply checks a reply from the app and returns it as a NativeReply.
 * A registration is valid if the token is hex of 200 characters or fewer, the
 * key is 65 bytes, the secret is 16 bytes, the topic is not empty, and the
 * environment is "production" or "sandbox". Any other reply is "unavailable".
 */
export function parseNativeReply(x: unknown): NativeReply {
  const unavailable: NativeReply = { ok: false, error: "unavailable" };
  if (typeof x !== "object" || x === null) return unavailable;
  const r = x as Record<string, unknown>;
  if (r.ok !== true) return { ok: false, error: r.error === "denied" ? "denied" : "unavailable" };
  const { token, p256dh, auth, topic, environment } = r;
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN || !/^[0-9a-f]+$/i.test(token)) {
    return unavailable;
  }
  if (b64urlLength(p256dh) !== 65 || b64urlLength(auth) !== 16) return unavailable;
  if (typeof topic !== "string" || topic === "") return unavailable;
  if (environment !== "production" && environment !== "sandbox") return unavailable;
  return {
    ok: true,
    reg: { token: token.toLowerCase(), p256dh: p256dh as string, auth: auth as string, topic, environment },
  };
}

/** apnsPayload returns the push_subscribe_apns payload for reg and scope. */
export function apnsPayload(reg: NativeRegistration, scope: PushScope): PushSubscribeAPNsPayload {
  return { token: reg.token, p256dh: reg.p256dh, auth: reg.auth, scope, topic: reg.topic, environment: reg.environment };
}

/** A NativeReconcileAction is the step that reconcileNativePush does. */
export type NativeReconcileAction = { kind: "none" } | { kind: "upload"; scope: PushScope } | { kind: "drop-server" };

/**
 * planNativeReconcile returns the step that makes the server row of this
 * session agree with the app. It does nothing without an APNs row. If the
 * app reports "denied", it drops the row. If the app is "unavailable", it does
 * nothing. Otherwise it always uploads again with the scope of the row, also
 * when the token is the same, because the server cannot report the key it holds.
 * The new upload replaces a key that the app changed.
 */
export function planNativeReconcile(server: PushStatePayload, reply: NativeReply): NativeReconcileAction {
  if (!server.enabled || !server.apns_topic || !server.subscribed || server.kind !== "apns") return { kind: "none" };
  if (!reply.ok) return reply.error === "denied" ? { kind: "drop-server" } : { kind: "none" };
  const scope: PushScope = server.scope === "all" ? "all" : "dms";
  return { kind: "upload", scope };
}

/** NATIVE_OPT_OUT_KEY is the localStorage key that holds "1" after the user turns push off in the app. The flag belongs to the device, not to an account (164-1). */
export const NATIVE_OPT_OUT_KEY = "chalk.push.ios.optout";

interface FlagStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

function flagStore(): FlagStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** nativePushOptedOut reports whether the flag NATIVE_OPT_OUT_KEY is set. It reports false if the storage is missing or fails. */
export function nativePushOptedOut(store: FlagStore | null = flagStore()): boolean {
  try {
    return store?.getItem(NATIVE_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

/** setNativePushOptOut sets the flag NATIVE_OPT_OUT_KEY if off is true, and clears it if off is false. It ignores a storage error. */
export function setNativePushOptOut(off: boolean, store: FlagStore | null = flagStore()): void {
  try {
    if (off) store?.setItem(NATIVE_OPT_OUT_KEY, "1");
    else store?.removeItem(NATIVE_OPT_OUT_KEY);
  } catch {
    /* the storage failed: the flag keeps its old value */
  }
}

/**
 * planNativeAuto reports whether the page turns push on by itself for this
 * session (164-1). It returns true only if the server offers APNs, the session
 * has no row, and optedOut is false.
 */
export function planNativeAuto(server: PushStatePayload, optedOut: boolean): boolean {
  return !!server.enabled && !!server.apns_topic && !server.subscribed && !optedOut;
}

/** NATIVE_AUTO_SCOPE is the scope of a subscription that the page makes by itself (164-1). It is the default scope: direct messages only. */
export const NATIVE_AUTO_SCOPE: PushScope = "dms";

// register asks the app for a registration. It never throws: a missing bridge or a failed post gives "unavailable".
async function register(prompt: boolean): Promise<NativeReply> {
  const bridge = nativePushBridge();
  if (!bridge) return { ok: false, error: "unavailable" };
  try {
    return parseNativeReply(await bridge.postMessage({ op: "register", prompt }));
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

// upload sends reg to the server, and then tells the onPushSubscribed listeners (87-7).
async function upload(client: PushClient, reg: NativeRegistration, scope: PushScope): Promise<PushStatePayload> {
  const state = await client.request<PushSubscribeAPNsPayload, PushStatePayload>(
    TypePushSubscribeAPNs,
    apnsPayload(reg, scope),
  );
  notifyPushSubscribed();
  return state;
}

/**
 * enableNativePush registers this device for push at the given scope. It asks
 * the app with a prompt. The settings switch calls it from a click handler.
 * reconcileNativePush asks with a prompt by itself, but not through this function. It throws
 * push_native_denied or push_native_unavailable if the app gives no
 * registration. It throws push_disabled if the server offers no APNs.
 */
export async function enableNativePush(client: PushClient, scope: PushScope): Promise<PushStatePayload> {
  const reply = await register(true);
  if (!reply.ok) throw new Error(reply.error === "denied" ? "push_native_denied" : "push_native_unavailable");
  const server = await client.request<undefined, PushStatePayload>(TypePushState);
  if (!server.enabled || !server.apns_topic) throw new Error("push_disabled");
  return upload(client, reply.reg, scope);
}

// running is the reconcile in progress. A second call returns it.
let running: Promise<void> | null = null;
// 164-1: autoTried is true after the first automatic register of this page load. A reconnect then does not ask again.
let autoTried = false;

/**
 * reconcileNativePush makes the APNs row of this session agree with the app
 * (see planNativeReconcile). It does nothing outside the app or on an unsealed
 * connection. If the session has no row, it does the automatic register of
 * 164-1 when planNativeAuto allows it (at most once in each page load). It logs
 * an error and does not throw.
 */
export function reconcileNativePush(client: PushClient): Promise<void> {
  if (!nativePushBridge() || !client.isSealed()) return Promise.resolve();
  if (running) return running;
  running = (async () => {
    const server = await client.request<undefined, PushStatePayload>(TypePushState);
    if (!server.subscribed) {
      if (autoTried || !planNativeAuto(server, nativePushOptedOut())) return;
      autoTried = true;
      const auto = await register(true);
      if (auto.ok) await upload(client, auto.reg, NATIVE_AUTO_SCOPE);
      return;
    }
    if (server.kind !== "apns") return;
    const reply = await register(false);
    const action = planNativeReconcile(server, reply);
    if (action.kind === "upload" && reply.ok) {
      await upload(client, reply.reg, action.scope);
    } else if (action.kind === "drop-server") {
      await client.request(TypePushUnsubscribe);
    }
  })()
    .catch((err) => console.warn("native push reconcile failed:", err))
    .finally(() => {
      running = null;
    });
  return running;
}

/**
 * openTargetFromIOS returns the target of a chalk-ios-open event, or null. Only
 * UUIDs pass. A target needs a channelID or a reminderID.
 */
export function openTargetFromIOS(detail: unknown): OpenTarget | null {
  if (typeof detail !== "object" || detail === null) return null;
  const d = detail as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" && ID_RE.test(v) ? v : undefined);
  const t: OpenTarget = { channelID: id(d.channelID), threadID: id(d.threadID), reminderID: id(d.reminderID) };
  if (!t.channelID) delete t.channelID;
  if (!t.threadID) delete t.threadID;
  if (!t.reminderID) delete t.reminderID;
  return t.channelID || t.reminderID ? t : null;
}

/** IOS_OPEN_SLOT is the window property where the app keeps the last target. The app can set it before the page listens. */
export const IOS_OPEN_SLOT = "chalkIOSOpen";

// Returns the kept target and empties the slot.
function takeIOSOpen(): unknown {
  const w = window as unknown as Record<string, unknown>;
  const kept = w[IOS_OPEN_SLOT];
  delete w[IOS_OPEN_SLOT];
  return kept;
}

/**
 * installIOSOpenListener calls onOpen for each valid chalk-ios-open event. It
 * returns the function that removes the listener. Outside the app it does nothing.
 * A target that arrived before the listener goes to onEarly.
 */
export function installIOSOpenListener(
  onOpen: (t: OpenTarget) => void,
  onEarly: (t: OpenTarget) => void = onOpen,
): () => void {
  if (typeof window === "undefined" || !nativePushBridge()) return () => {};
  const early = openTargetFromIOS(takeIOSOpen());
  if (early) onEarly(early);
  const handler = (e: Event) => {
    takeIOSOpen();
    const t = openTargetFromIOS((e as CustomEvent).detail);
    if (t) onOpen(t);
  };
  window.addEventListener(IOS_OPEN_EVENT, handler);
  return () => window.removeEventListener(IOS_OPEN_EVENT, handler);
}

/** MAX_NATIVE_BADGE is the largest count that the page sends to the app. The app has the same limit, PushBridge.maxBadge. */
export const MAX_NATIVE_BADGE = 9999;

/**
 * nativeBadgeMessage returns the badge request for the count n. A count that
 * is not finite becomes 0. Other counts round down and stay between 0 and MAX_NATIVE_BADGE.
 */
export function nativeBadgeMessage(n: number): { op: "badge"; count: number } {
  const count = Number.isFinite(n) ? Math.min(MAX_NATIVE_BADGE, Math.max(0, Math.floor(n))) : 0;
  return { op: "badge", count };
}

/**
 * setNativeBadge sets the badge on the app icon to n. It does nothing outside
 * the iOS app, and it ignores a failed post. Nothing else in the app clears the
 * badge that a push sets (136-4d).
 */
export function setNativeBadge(n: number): void {
  const bridge = nativePushBridge();
  if (!bridge) return;
  bridge.postMessage(nativeBadgeMessage(n)).catch(() => {});
}
