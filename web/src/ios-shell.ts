// 136-3: the page reads the mark of the iOS app.
//
// The app adds `window.chalkIOS` at document start, before any page script runs.
// The Electron app, the macOS app, and the Windows app do the same with `window.chalkDesktop`.
// The page reads the mark by its shape and trusts nothing else in it.
// The page uses the mark to hide the notes that are true only in a browser,
// to receive the phone-call event, and to replace the passkey actions with a
// note in the native apps (the iOS app and the macOS app).

/** The name of the window event that the app dispatches when a phone call connects. */
export const IOS_PHONE_CALL_EVENT = "chalk-ios-phone-call";

/** The part of `window.chalkIOS` that the page reads. */
interface IOSShellMark {
  shell?: unknown;
}

/**
 * iosShellPresent reports whether w carries the mark of the iOS app. The mark
 * is a `chalkIOS.shell` string that starts with "chalk-ios/". By default w is
 * the window, and the result is false when there is no window.
 */
export function iosShellPresent(w: unknown = typeof window === "undefined" ? undefined : window): boolean {
  const mark = (w as { chalkIOS?: IOSShellMark } | undefined)?.chalkIOS;
  return typeof mark?.shell === "string" && mark.shell.startsWith("chalk-ios/");
}

/**
 * nativeAppPresent reports whether w carries the mark of a native chalk app.
 * The native apps are the iOS app and the macOS app. The mark of the macOS app
 * is a `chalkDesktop.shell` string that starts with "chalk-macos/". The
 * Electron app and browsers are not native apps, so the result is false. The
 * Windows app (151-2) is false too, because WebView2 is Chromium and it can
 * use passkeys. The passkey notes exist for WebKit only.
 */
export function nativeAppPresent(w: unknown = typeof window === "undefined" ? undefined : window): boolean {
  if (iosShellPresent(w)) return true;
  const mark = (w as { chalkDesktop?: { shell?: unknown } } | undefined)?.chalkDesktop;
  return typeof mark?.shell === "string" && mark.shell.startsWith("chalk-macos/");
}

/**
 * 138-4b: WebKit in the native apps refuses passkeys for the domain of a
 * self-hosted server. The page shows this note in place of each passkey action.
 */
export const NATIVE_PASSKEY_NOTE = "passkeys don't work in the chalk app. open chalk in a browser to add or use one.";

/** 138-4b: An invite registers with a passkey first, so a native app shows this note in place of the register button. */
export const NATIVE_INVITE_NOTE = "accepting an invite needs a passkey, which doesn't work in the chalk app. open the invite link in a browser.";

/**
 * installIOSPhoneCallListener calls onPhoneCall each time the app dispatches
 * the phone-call event. Outside the iOS app it adds no listener. It returns a
 * function that removes the listener.
 */
export function installIOSPhoneCallListener(onPhoneCall: () => void): () => void {
  if (typeof window === "undefined" || !iosShellPresent()) return () => {};
  const handler = () => onPhoneCall();
  window.addEventListener(IOS_PHONE_CALL_EVENT, handler);
  return () => window.removeEventListener(IOS_PHONE_CALL_EVENT, handler);
}

/** The name of the reply handler that the app adds for shell requests (141-1). */
export const SHELL_HANDLER = "chalkShell";

interface ReplyHandler {
  postMessage(msg: unknown): Promise<unknown>;
}

/**
 * nativeShellBridge returns the chalkShell reply handler of w, or null if w has
 * none. It reads the handler by its shape. A handler exists only in an app
 * that adds `chalkShell`. The iOS app and the macOS app give it as a WebKit
 * message handler. The Windows app (151-2) has no such handler, so it gives
 * it as `chalkDesktop.handlers.chalkShell`. The page reads that one only if
 * `chalkDesktop.shell` starts with "chalk-windows/".
 */
export function nativeShellBridge(w: unknown = typeof window === "undefined" ? undefined : window): ReplyHandler | null {
  const webkit = (w as { webkit?: { messageHandlers?: Record<string, unknown> } } | undefined)?.webkit?.messageHandlers?.[
    SHELL_HANDLER
  ] as Partial<ReplyHandler> | undefined;
  if (webkit && typeof webkit.postMessage === "function") return webkit as ReplyHandler;
  const desktop = w as { chalkDesktop?: { shell?: unknown; handlers?: Record<string, unknown> } } | undefined;
  const mark = desktop?.chalkDesktop;
  if (typeof mark?.shell !== "string" || !mark.shell.startsWith("chalk-windows/")) return null;
  const h = mark.handlers?.[SHELL_HANDLER] as Partial<ReplyHandler> | undefined;
  return h && typeof h.postMessage === "function" ? (h as ReplyHandler) : null;
}

/**
 * requestServerSwitch asks the app to show its server screen. It returns true
 * if the app accepted the request, and false outside the app or on a refusal.
 */
export async function requestServerSwitch(bridge: ReplyHandler | null = nativeShellBridge()): Promise<boolean> {
  if (!bridge) return false;
  try {
    return (await bridge.postMessage({ op: "switchServer" })) === true;
  } catch {
    return false;
  }
}
