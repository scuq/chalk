// 151-2: the page script of the Windows app. The shell runs it at document creation.
// It defines window.chalkDesktop and gives the page a reply-capable handler for chalkShell.
// ShellBridge.Script replaces __CHALK_ORIGIN__ and __CHALK_SHELL__ with JSON strings before the shell injects it.
// 151-3: it also catches Ctrl+Shift+S.
(() => {
  const ORIGIN = __CHALK_ORIGIN__;
  // Do nothing in a subframe, or in a document that is not the server page.
  // The shell also gets messages of the top-level document only.
  if (window.top !== window || location.origin !== ORIGIN) return;
  const view = window.chrome && window.chrome.webview;
  if (!view || typeof view.postMessage !== "function") return;
  const post = view.postMessage.bind(view);
  // WebView2 has no message handler that replies, so each request carries an id.
  // The shell answers with {id, reply} or {id, error}, and the pending map settles the promise of that id.
  const pending = new Map();
  let next = 1;

  view.addEventListener("message", (event) => {
    const m = event.data;
    if (!m || typeof m !== "object" || typeof m.id !== "number") return;
    const waiter = pending.get(m.id);
    if (!waiter) return;
    pending.delete(m.id);
    if (typeof m.error === "string") waiter.reject(new Error(m.error));
    else waiter.resolve(m.reply);
  });

  const handler = (name) =>
    Object.freeze({
      postMessage: (body) =>
        new Promise((resolve, reject) => {
          const id = next++;
          pending.set(id, { resolve, reject });
          post({ handler: name, id, body });
        }),
    });

  // 151-3: Ctrl+Shift+S switches the server, as Cmd+Shift+S does in the Mac app.
  // The shortcut is here and not in Form.ProcessCmdKey, because the WinForms WebView2 control does not pass Ctrl+Shift+S to it.
  // The listener runs in the capture phase at document creation, before the page scripts.
  // It accepts trusted events only. It tests e.code, the physical key, so the keyboard layout does not matter.
  const chalkShell = handler("chalkShell");

  window.addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted || !e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.code !== "KeyS") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      chalkShell.postMessage({ op: "switchServer" }).catch(() => {});
    },
    true,
  );

  // 151-5: the shim of navigator.setAppBadge and navigator.clearAppBadge. The chat page calls these standard APIs and has no branch for native shells.
  // The rules are the rules of the Mac shim in ios/chalkMac/MacBadge.swift.
  // No argument means a dot (-1). A positive number is floored and capped at 999999. All other values clear the badge.
  // The properties are fixed, so the page cannot replace them.
  const chalkBadge = handler("chalkBadge");
  const badge = (count) => chalkBadge.postMessage({ op: "badge", count }).then(() => undefined, () => undefined);
  const fixed = (name, value) =>
    Object.defineProperty(navigator, name, { value, writable: false, configurable: false, enumerable: false });
  fixed("setAppBadge", (contents) => {
    if (contents === undefined) return badge(-1);
    const n = Number(contents);
    return badge(Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 999999) : 0);
  });
  fixed("clearAppBadge", () => badge(0));

  // The mark has the same shape as the mark of the macOS app, plus handlers.
  // The page cannot replace or remove it.
  Object.defineProperty(window, "chalkDesktop", {
    value: Object.freeze({
      shell: __CHALK_SHELL__,
      platform: "win32",
      handlers: Object.freeze({ chalkShell }),
    }),
    writable: false,
    configurable: false,
  });
})();
