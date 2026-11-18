import WebKit

/// The `chalkCall` message handler. 140-3a.
///
/// It answers only the main frame of the server origin and refuses every other frame.
/// It passes each request that `CallRequest` accepts to the engine, and returns
/// the error of the engine as the error of the reply.
final class CallBridge: NSObject, WKScriptMessageHandlerWithReply {
    let serverOrigin: String?
    let engine: NativeCallEngine

    init(serverOrigin: String?, engine: NativeCallEngine) {
        self.serverOrigin = serverOrigin
        self.engine = engine
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let request = CallRequest(message.body) else { return (nil, "unknown request") }
        engine.attach(message.webView)
        do {
            return (try await engine.handle(request), nil)
        } catch let error as CallError {
            return (nil, error.description)
        } catch {
            return (nil, String(describing: error))
        }
    }
}
