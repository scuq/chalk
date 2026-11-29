import Observation
import UIKit
import WebKit
import WebRTC

/// The state of the call screen. SwiftUI shows the screen while `model` is not nil.
@MainActor
@Observable
final class CallScreenState {
    /// The screen to draw, or nil while the screen is hidden.
    private(set) var model: CallViewModel?
    /// The pictures that the page sent, by id. At most `maxFaces` stay. The oldest goes first.
    private(set) var faces: [String: UIImage] = [:]
    /// Goes up when a video starts or stops. The screen reads it, so it looks for its videos again.
    var videoRevision = 0
    /// 140-4: receives the state of the hold button. True means held.
    @ObservationIgnored var hold: (Bool) -> Void = { _ in }
    /// 140-6: the picture-in-picture window of the call.
    @ObservationIgnored let pip = CallPip()
    @ObservationIgnored weak var webView: WKWebView?
    /// Stops the call. It is the way out if the page does not react to the leave button.
    @ObservationIgnored var stopCall: () -> Void = {}
    /// Returns the video that a tile names (140-5b).
    @ObservationIgnored var video: (String) -> RTCVideoTrack? = { _ in nil }
    @ObservationIgnored private var leaveTask: Task<Void, Never>?
    @ObservationIgnored private var faceOrder: [String] = []

    static let maxFaces = 64
    /// The time that the page has to hide the screen after the leave button.
    static let leaveSeconds = 3.0

    /// Does what the page asked.
    func handle(_ request: CallViewRequest) {
        switch request {
        case .show(let m): 
            model = m
            pip.note(m)
            if m.mode == "lobby" { leaveTask?.cancel() }
        case .hide: hide()
        case .face(let id, let jpeg):
            guard let image = UIImage(data: jpeg) else { return }
            if faces[id] == nil {
                faceOrder.append(id)
                if faceOrder.count > Self.maxFaces { faces[faceOrder.removeFirst()] = nil }
            }
            faces[id] = image
        }
    }

    /// Hides the screen and stops the leave timer.
    func hide() {
        leaveTask?.cancel()
        model = nil
        hold(false)
    }

    /// Forgets everything of the page, for example at a page load or a crash.
    func reset() {
        hide()
        faces = [:]
        faceOrder = []
    }

    /// Sends the action to the page as a window event.
    /// After a leave, the page has `leaveSeconds` to hide the screen. If it does not, the app stops the call and hides the screen.
    func send(_ action: CallUIAction) {
        webView?.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent(name, { detail: detail }));",
            arguments: ["name": CallUIAction.eventName, "detail": action.detail],
            in: nil, in: .page, completionHandler: nil)
        guard action == .control("leave") else { return }
        leaveTask?.cancel()
        leaveTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.leaveSeconds))
            guard !Task.isCancelled, let self, self.model != nil else { return }
            self.stopCall()
            self.hide()
        }
    }
}

/// The `chalkCallView` message handler. It answers only the main frame of the server origin.
final class CallViewBridge: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "chalkCallView"
    /// The origin of the server. The handler refuses any other origin.
    let serverOrigin: String?
    let state: CallScreenState

    /// Makes a handler for one server origin and one screen state.
    init(serverOrigin: String?, state: CallScreenState) {
        self.serverOrigin = serverOrigin
        self.state = state
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let request = CallViewRequest(message.body) else { return (nil, "unknown request") }
        state.webView = message.webView
        state.handle(request)
        return (true, nil)
    }
}
