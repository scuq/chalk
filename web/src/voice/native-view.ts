// 140-5a: the page side of the native call screen (the `chalkCallView` handler).
// The page sends the description of the screen, and the app reports what the
// user did as a `chalk-ios-call-ui` window event. Each event is checked here.

/** The name of the message handler of the app. */
export const VIEW_HANDLER = "chalkCallView";
/** The name of the window event that carries what the user did on the screen. */
export const VIEW_EVENT = "chalk-ios-call-ui";

interface ReplyHandler {
  postMessage(msg: unknown): Promise<unknown>;
}

/** What the user did on the screen. */
export type CallUIAction =
  | { action: "close" | "chat" | "settings" | "join" | "flip" | "person-close" | "person-mute" | "person-large" }
  | { action: "control"; id: "mute" | "deafen" | "speaker" | "camera" | "leave" }
  | { action: "tile" | "tile-double"; key: string }
  | { action: "person-volume"; value: number };

const PLAIN = ["close", "chat", "settings", "join", "flip", "person-close", "person-mute", "person-large"];
const CONTROLS = ["mute", "deafen", "speaker", "camera", "leave"];

/** nativeViewHandler returns the handler of w by its shape, or null if w has none. */
export function nativeViewHandler(w: unknown = typeof window === "undefined" ? undefined : window): ReplyHandler | null {
  const h = (w as { webkit?: { messageHandlers?: Record<string, unknown> } } | undefined)?.webkit?.messageHandlers?.[
    VIEW_HANDLER
  ] as Partial<ReplyHandler> | undefined;
  return h && typeof h.postMessage === "function" ? (h as ReplyHandler) : null;
}

/** parseUIAction returns the action in detail, or null if detail is not one that this page knows. */
export function parseUIAction(detail: unknown): CallUIAction | null {
  if (typeof detail !== "object" || detail === null) return null;
  const d = detail as Record<string, unknown>;
  if (typeof d.action !== "string") return null;
  if (PLAIN.includes(d.action)) return { action: d.action } as CallUIAction;
  switch (d.action) {
    case "control":
      return typeof d.id === "string" && CONTROLS.includes(d.id) ? ({ action: "control", id: d.id } as CallUIAction) : null;
    case "tile":
    case "tile-double":
      return typeof d.key === "string" && d.key !== "" ? { action: d.action, key: d.key } : null;
    case "person-volume":
      return typeof d.value === "number" && Number.isFinite(d.value) && d.value >= 0 && d.value <= 2
        ? { action: "person-volume", value: d.value }
        : null;
    default:
      return null;
  }
}

/** listenUIActions calls on for each valid action event of target. It returns a function that removes the listener. */
export function listenUIActions(on: (a: CallUIAction) => void, target: EventTarget = window): () => void {
  const handler = (e: Event) => {
    const a = parseUIAction((e as CustomEvent).detail);
    if (a) on(a);
  };
  target.addEventListener(VIEW_EVENT, handler);
  return () => target.removeEventListener(VIEW_EVENT, handler);
}

/** colorHex returns #rrggbb for any CSS color, through pixels, because a theme can use color-mix. */
export function colorHex(rgba: ArrayLike<number>): string {
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${hex(rgba[0])}${hex(rgba[1])}${hex(rgba[2])}`;
}

/** isDark reports whether a #rrggbb background is dark. */
export function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128;
}

/** fontKind sorts a CSS font-family list into the three kinds that the app can draw. */
export function fontKind(family: string): "mono" | "sans" | "serif" {
  if (/mono|hack|fira code|cascadia|consolas|courier/i.test(family)) return "mono";
  if (/sans|system-ui|arial|helvetica|roboto/i.test(family)) return "sans";
  return /serif|georgia|times/i.test(family) ? "serif" : "sans";
}
