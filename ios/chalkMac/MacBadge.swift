import AppKit
import Observation
import WebKit

/// 138-6: The count of items that need the user, on the Dock icon and next to the menu bar item.
/// The page side is the badge effect in `web/src/components/App.tsx`, which calls `navigator.setAppBadge` and `clearAppBadge`.
@MainActor
@Observable
final class MacBadge {
    static let shared = MacBadge()
    static let handlerName = "chalkBadge"

    /// The count of the page. -1 means a badge without a number, from `setAppBadge()` with no argument.
    private(set) var count = 0

    /// The text of the badge for `count`, or nil for no badge.
    static func label(_ count: Int) -> String? {
        if count < 0 { return "•" }
        return count == 0 ? nil : String(count)
    }

    /// Sets the count of the page and the badge of the Dock icon. A value below -1 becomes -1.
    func set(_ count: Int) {
        self.count = max(-1, count)
        NSApp.dockTile.badgeLabel = Self.label(self.count)
    }

    /// The script that adds `navigator.setAppBadge` and `navigator.clearAppBadge`.
    /// The page calls them only if they exist, and the web view of macOS has neither.
    static let script = """
        (() => {
          const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(handlerName);
          if (!handler) return;
          const send = (count) => handler.postMessage({ op: "badge", count }).then(() => undefined);
          const define = (name, value) => Object.defineProperty(navigator, name, { value, writable: false, configurable: false });
          define("setAppBadge", function setAppBadge(contents) {
            if (contents === undefined) return send(-1);
            const n = Number(contents);
            return send(Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 999999) : 0);
          });
          define("clearAppBadge", function clearAppBadge() { return send(0); });
        })();
        """
}

/// 138-6: The `chalkBadge` message handler.
/// It answers only the main frame of the server origin. It refuses every other sender and every other request.
final class BadgeBridge: NSObject, WKScriptMessageHandlerWithReply {
    let serverOrigin: String?
    private let onCount: @MainActor (Int) -> Void

    init(serverOrigin: String?, onCount: @escaping @MainActor (Int) -> Void) {
        self.serverOrigin = serverOrigin
        self.onCount = onCount
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let body = message.body as? [String: Any], body["op"] as? String == "badge",
              let count = body["count"] as? Int
        else { return (nil, "unknown request") }
        onCount(count)
        return (true, nil)
    }
}
