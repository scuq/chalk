import WebKit

/// The requests that the page can send to the `chalkShell` handler.
///
/// 141-1: the page side is `web/src/ios-shell.ts`.
enum ShellRequest: Equatable {
    /// The user selected `switch server` in the page. The app shows the server screen.
    case switchServer

    /// Returns the request in body, or nil if body is not a request that the app knows.
    init?(_ body: Any) {
        guard let body = body as? [String: Any] else { return nil }
        switch body["op"] as? String {
        case "switchServer": self = .switchServer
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

    init(serverOrigin: String?, onSwitchServer: @escaping @MainActor () -> Void) {
        self.serverOrigin = serverOrigin
        self.onSwitchServer = onSwitchServer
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
        }
    }
}
