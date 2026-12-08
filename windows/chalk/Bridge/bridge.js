// 151-2: the page script of the Windows app. The shell runs it at document creation.
// It defines window.chalkDesktop and gives the page a reply-capable handler for chalkShell.
// ShellBridge.Script replaces __CHALK_ORIGIN__ and __CHALK_SHELL__ with JSON strings before the shell injects it.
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

  // The mark has the same shape as the mark of the macOS app, plus handlers.
  // The page cannot replace or remove it.
  Object.defineProperty(window, "chalkDesktop", {
    value: Object.freeze({
      shell: __CHALK_SHELL__,
      platform: "win32",
      handlers: Object.freeze({ chalkShell: handler("chalkShell") }),
    }),
    writable: false,
    configurable: false,
  });
})();
