#if DEBUG
import Foundation
import QuartzCore
import UIKit
import WebKit

// 143-3: the gate measurement of the feed scroll. Debug builds only. Delete this file at the end of slice 143-4.
//
// The page script records each scroll write of the feed with its source.
// The sensor reads the native phase of the inner scroll view. It never writes.
// Read the result in the Web Inspector: `await chalkScroll.report()`.

/// The `chalkScrollProbe` message handler. It answers only the main frame of the server origin.
///
/// `{op: "phases"}` returns the phase changes as pairs of the time in milliseconds and the phase.
/// `{op: "reset"}` forgets them.
final class ScrollProbe: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "chalkScrollProbe"

    let serverOrigin: String?
    private weak var webView: WKWebView?
    private var link: CADisplayLink?
    private weak var inner: UIScrollView?
    private var phases: [[Any]] = []
    private var last = ""

    init(serverOrigin: String?) {
        self.serverOrigin = serverOrigin
    }

    func attach(_ view: WKWebView) {
        webView = view
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    // The display link holds the probe, so the probe ends it when the web view is gone.
    @objc private func tick() {
        guard let webView else {
            link?.invalidate()
            return
        }
        if inner?.window == nil { inner = Self.feed(below: webView.scrollView) }
        guard let inner else { return }
        let now = inner.isTracking ? "touching" : inner.isDecelerating ? "gliding" : "idle"
        if now != last {
            last = now
            phases.append([Date().timeIntervalSince1970 * 1000, now])
        }
    }

    // The feed is the scroll view with the most content below the scroll view of the document.
    private static func feed(below root: UIView) -> UIScrollView? {
        var best: UIScrollView?
        func walk(_ view: UIView) {
            for sub in view.subviews {
                if let s = sub as? UIScrollView, s.contentSize.height > max(best?.contentSize.height ?? 0, s.bounds.height) { best = s }
                walk(sub)
            }
        }
        walk(root)
        return best
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        switch (message.body as? [String: Any])?["op"] as? String {
        case "phases":
            return (phases, nil)
        case "reset":
            phases = last.isEmpty ? [] : [[Date().timeIntervalSince1970 * 1000, last]]
            inner = nil
            return (true, nil)
        default:
            return (nil, "unknown request")
        }
    }

    /// The page part. It names a write by the functions on the stack, so the bundle must not be minified.
    /// A write with no known function gets the source `prepend`.
    static let pageScript = """
    (() => {
      const log = [], ends = [];
      let touch = false, lastScroll = 0;
      const feed = (el) => !!(el && el.classList && el.classList.contains('chalk-main'));
      const source = () => {
        const s = new Error().stack || '';
        for (const n of ['scrollToDivider', 'restoreKeep', 'scrollToEnd', 'scrollToAnchor', 'topRowAnchor']) if (s.includes(n)) return n;
        return 'prepend';
      };
      const rec = (el, kind, behavior, run) => {
        if (!feed(el)) return run();
        const before = el.scrollTop, src = source(), at = Date.now();
        const out = run();
        log.push({ t: at, src, kind, behavior, before, after: el.scrollTop, touch, sinceScroll: lastScroll ? at - lastScroll : -1, h: el.scrollHeight });
        return out;
      };
      const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
      Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, enumerable: d.enumerable, get: d.get,
        set(v) { const el = this; rec(el, 'set', 'auto', () => d.set.call(el, v)); } });
      const to = Element.prototype.scrollTo;
      Element.prototype.scrollTo = function (...a) { const el = this; return rec(el, 'scrollTo', (a[0] && a[0].behavior) || 'auto', () => to.apply(el, a)); };
      addEventListener('touchstart', () => { touch = true; }, true);
      for (const n of ['touchend', 'touchcancel']) addEventListener(n, (e) => { touch = e.touches.length > 0; }, true);
      addEventListener('scroll', (e) => { if (feed(e.target)) lastScroll = Date.now(); }, true);
      addEventListener('scrollend', (e) => { if (feed(e.target)) ends.push(Date.now()); }, true);
      const native = (op) => webkit.messageHandlers.chalkScrollProbe.postMessage({ op });
      // Each frame: the time, the offset, and the height of the feed.
      const frames = [];
      const tick = () => {
        const el = document.querySelector('.chalk-main');
        if (el) frames.push([Date.now(), el.scrollTop, el.scrollHeight]);
        if (frames.length > 6000) frames.splice(0, 1000);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      window.chalkScroll = {
        async reset() { log.length = 0; ends.length = 0; frames.length = 0; return native('reset'); },
        async report() {
          const phases = await native('phases');
          const at = (t) => { let p = 'idle'; for (const [pt, n] of phases) if (pt <= t) p = n; return p; };
          const writes = log.map((w) => ({ ...w, moved: Math.round((w.after - w.before) * 10) / 10, phase: at(w.t) }));
          const sum = {};
          for (const w of writes) { const k = w.src + '/' + w.phase + (w.behavior === 'smooth' ? '/smooth' : ''); (sum[k] = sum[k] || { n: 0, px: 0 }).n++; sum[k].px += Math.abs(w.moved); }
          return { summary: sum, writes, phases, ends, scrollend: 'onscrollend' in window, frames };
        },
      };
    })();
    """
}
#endif
