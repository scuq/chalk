// 151-2: the page script of the Windows app. The shell runs it at document creation.
// It defines window.chalkDesktop and gives the page a reply-capable handler for chalkShell.
// ShellBridge.Script replaces __CHALK_ORIGIN__ and __CHALK_SHELL__ with JSON strings before the shell injects it.
// 151-3: it also catches Ctrl+Shift+S.
// 151-10: it also catches Ctrl+Q and F11, and it leaves page fullscreen on Escape.
// 151-4: it also defines chalkDesktop.idle.
// 151-4b: it also defines chalkDesktop.audio.
// 151-12: it also sends the theme colors for the title bar.
// 151-13: it also defines chalkDesktop.frame.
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
  const idleSubscribers = new Set();
  const audioSubscribers = new Set();
  const frameSubscribers = new Set();
  const frameState = (f) => ({ compact: f.compact === true, maximized: f.maximized === true, fullscreen: f.fullscreen === true });
  // The shape of web/src/voice/desktop-audio.ts: a name or null for each flow and role.
  const name = (v) => (typeof v === "string" ? v : null);
  const roles = (o) => ({ default: name(o && o.default), communications: name(o && o.communications) });
  const fanOut = (subscribers, state) => {
    for (const cb of [...subscribers]) {
      try {
        cb(state);
      } catch {}
    }
  };

  view.addEventListener("message", (event) => {
    const m = event.data;
    // A message with an idle object is a push from the shell, and it has no id.
    // Each subscriber gets the state. A subscriber that throws does not stop the others.
    if (m && typeof m === "object" && m.idle && typeof m.idle === "object") {
      fanOut(idleSubscribers, { idleMs: Number(m.idle.idleMs) || 0, locked: m.idle.locked === true });
      return;
    }
    if (m && typeof m === "object" && m.audio && typeof m.audio === "object") {
      fanOut(audioSubscribers, { capture: roles(m.audio.capture), render: roles(m.audio.render) });
      return;
    }
    if (m && typeof m === "object" && m.frame && typeof m.frame === "object") {
      fanOut(frameSubscribers, frameState(m.frame));
      return;
    }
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
  // 151-10: Ctrl+Q quits the app, and F11 switches fullscreen.
  // The shortcuts are here and not in Form.ProcessCmdKey, because the WinForms WebView2 control does not pass Ctrl+Shift+S to it.
  // The listener runs in the capture phase at document creation, before the page scripts.
  // It accepts trusted events only. Ctrl+Shift+S and F11 test e.code, the physical key, so the keyboard layout does not matter.
  // Ctrl+Q tests the typed character e.key, because on an AZERTY keyboard the physical Q key types A, and Ctrl+A selects all.
  // 151-10: WebView2 leaves Escape in page fullscreen to the host, so Escape calls document.exitFullscreen.
  // That case does not consume the key, and the page also gets Escape.
  const chalkShell = handler("chalkShell");

  window.addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted || e.altKey || e.metaKey) return;
      if (e.code === "Escape" && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
        return;
      }
      const op =
        e.ctrlKey && e.shiftKey && e.code === "KeyS"
          ? "switchServer"
          : e.ctrlKey && !e.shiftKey && (e.key === "q" || e.key === "Q")
            ? "quit"
            : !e.ctrlKey && !e.shiftKey && e.code === "F11"
              ? "fullscreen"
              : null;
      if (!op) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      chalkShell.postMessage({ op }).catch(() => {});
    },
    true,
  );

  // 151-12: the theme colors for the title bar, in the order caption, text, border.
  // A hidden probe span turns each variable into its computed rgb color.
  // The script sends the colors at the load event and after each change of data-theme on the root.
  // It sends nothing if the colors did not change.
  let lastTheme = "";
  const sendTheme = () => {
    const root = document.documentElement;
    if (!root) return;
    const probe = document.createElement("span");
    probe.style.display = "none";
    root.append(probe);
    const read = (v) => {
      probe.style.color = `var(${v})`;
      return getComputedStyle(probe).color;
    };
    const colors = [read("--chalk-bg"), read("--chalk-fg"), read("--chalk-border")];
    probe.remove();
    const key = colors.join("|");
    if (key === lastTheme) return;
    lastTheme = key;
    chalkShell.postMessage({ op: "theme", colors }).catch(() => {});
  };
  // At document creation the root element does not exist yet, so the observer starts at the load event.
  window.addEventListener("load", () => {
    sendTheme();
    new MutationObserver(sendTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  });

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

  const chalkIdle = handler("chalkIdle");
  // The contract of web/src/presence/desktop-idle.ts: get returns a promise of {idleMs, locked}, or of null on an error.
  // subscribe returns a function that removes the subscriber.
  const idle = Object.freeze({
    get: () => chalkIdle.postMessage({ op: "get" }).catch(() => null),
    subscribe: (cb) => {
      if (typeof cb !== "function") return () => {};
      idleSubscribers.add(cb);
      return () => {
        idleSubscribers.delete(cb);
      };
    },
  });

  const chalkAudio = handler("chalkAudio");
  // get returns a promise of {capture, render}, or of null on an error. subscribe works as it does for idle.
  const audio = Object.freeze({
    get: () =>
      chalkAudio.postMessage({ op: "get" }).then(
        (r) => (r && typeof r === "object" ? { capture: roles(r.capture), render: roles(r.render) } : null),
        () => null,
      ),
    subscribe: (cb) => {
      if (typeof cb !== "function") return () => {};
      audioSubscribers.add(cb);
      return () => {
        audioSubscribers.delete(cb);
      };
    },
  });

  // 151-13: the compact title bar.
  // get() returns a promise of {compact, maximized, fullscreen}, or of null on an error.
  // set(compact, active) sends the option, and if the page shows the chalk header in a layout that can show the bar. The promise gives true, or false on an error.
  // window(action) asks for "minimize", "maximize", or "close". The promise gives true, or false on an error.
  // subscribe(cb) works as it does for idle. The shell pushes the state after each change.
  const frame = Object.freeze({
    get: () => chalkShell.postMessage({ op: "frameGet" }).then((r) => (r && typeof r === "object" ? frameState(r) : null), () => null),
    set: (compact, active) =>
      chalkShell.postMessage({ op: "frame", compact: compact === true, active: active === true }).then(() => true, () => false),
    window: (action) => chalkShell.postMessage({ op: "window", action: String(action) }).then(() => true, () => false),
    subscribe: (cb) => {
      if (typeof cb !== "function") return () => {};
      frameSubscribers.add(cb);
      return () => {
        frameSubscribers.delete(cb);
      };
    },
  });

  // The mark has the same shape as the mark of the macOS app, plus handlers.
  // The page cannot replace or remove it.
  Object.defineProperty(window, "chalkDesktop", {
    value: Object.freeze({
      shell: __CHALK_SHELL__,
      platform: "win32",
      idle,
      audio,
      frame,
      handlers: Object.freeze({ chalkShell }),
    }),
    writable: false,
    configurable: false,
  });
})();
