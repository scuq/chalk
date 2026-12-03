import WebKit

/// The requests that the page can send to the `chalkShell` handler.
///
/// 141-1: the page side is `web/src/ios-shell.ts`.
enum ShellRequest: Equatable {
    /// The user selected `switch server` in the page. The app shows the server screen.
    case switchServer
    /// 138-2b: The page called `print()`. The app prints the window that sent the request.
    case print

    /// Returns the request in body, or nil if body is not a request that the app knows.
    init?(_ body: Any) {
        guard let body = body as? [String: Any] else { return nil }
        switch body["op"] as? String {
        case "switchServer": self = .switchServer
        case "print": self = .print
        default: return nil
        }
    }
}

/// The `chalkShell` message handler.
///
/// It answers only the main frame of the server origin and refuses every other frame.
/// It replies true to a request that it knows. The action runs in a new task, so the reply does not wait for it.
final class ShellBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "chalkShell"

    let serverOrigin: String?
    private let onSwitchServer: @MainActor () -> Void
    private let onPrint: (@MainActor (WKWebView) -> Void)?

    /// 138-2b: Replaces `window.print` with a `print` request to this handler.
    /// The macOS app adds it, so that the page prints through the app.
    static let printScript = """
        (() => {
          const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.chalkShell;
          if (!handler) return;
          window.print = function print() { handler.postMessage({ op: "print" }).catch(() => {}); };
        })();
        """

    /// If onPrint is nil, the handler does not know the `print` request.
    init(serverOrigin: String?, onSwitchServer: @escaping @MainActor () -> Void,
         onPrint: (@MainActor (WKWebView) -> Void)? = nil) {
        self.serverOrigin = serverOrigin
        self.onSwitchServer = onSwitchServer
        self.onPrint = onPrint
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let request = ShellRequest(message.body) else { return (nil, "unknown request") }
        switch request {
        case .switchServer:
            // The action runs in a new task, so this function returns the reply first.
            let action = onSwitchServer
            Task { @MainActor in action() }
            return (true, nil)
        case .print:
            guard let onPrint, let view = message.webView else { return (nil, "unknown request") }
            Task { @MainActor in onPrint(view) }
            return (true, nil)
        }
    }
}
