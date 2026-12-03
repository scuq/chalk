import AppKit
import CoreGraphics
import WebKit

/// 138-4a: The idle state that the page reads through `window.chalkDesktop.idle`.
/// It has the shape of `DesktopIdleState` in `desktop/src/preload.ts`.
struct IdleState: Equatable {
    var idleMs: Int
    var locked: Bool

    var json: [String: Any] { ["idleMs": idleMs, "locked": locked] }

    /// Returns the state for one read.
    /// If the session gives no lock state (sessionLocked is nil), the last lock notification decides.
    static func reading(idleSeconds: Double, sessionLocked: Bool?, eventLocked: Bool) -> IdleState {
        let seconds = idleSeconds.isFinite ? max(0, idleSeconds) : 0
        return IdleState(idleMs: Int((seconds * 1000).rounded()), locked: sessionLocked ?? eventLocked)
    }
}

/// 138-4a: The shell mark and the idle bridge of the macOS app. The page side is `web/src/presence/desktop-idle.ts`.
enum MacShellMark {
    static let handlerName = "chalkIdle"

    /// Returns the script that defines `window.chalkDesktop`. The object is frozen and not configurable.
    /// The script keeps only letters, digits, and dots of version, so version cannot end the string.
    static func script(version: String) -> String {
        let shell = "chalk-macos/" + version.filter { $0.isLetter || $0.isNumber || $0 == "." }
        return """
        (() => {
          const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(handlerName);
          if (!handler) return;
          const subscribers = new Set();
          const idle = Object.freeze({
            get: () => handler.postMessage({ op: "get" }).catch(() => null),
            subscribe: (callback) => {
              subscribers.add(callback);
              return () => { subscribers.delete(callback); };
            },
          });
          Object.defineProperty(window, "__chalkIdlePush", {
            value: (state) => { for (const callback of subscribers) { try { callback(state); } catch (e) {} } },
            writable: false, configurable: false, enumerable: false,
          });
          Object.defineProperty(window, "chalkDesktop", {
            value: Object.freeze({ shell: "\(shell)", platform: "darwin", idle }),
            writable: false, configurable: false,
          });
        })();
        """
    }

    /// The script for the version in the bundle of the app.
    static var bundleScript: String {
        script(version: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0")
    }
}

/// 138-4a: The `chalkIdle` message handler. It answers `get` with the current idle state.
/// It answers only the main frame of the server origin. It refuses every other sender and every other request.
final class IdleBridge: NSObject, WKScriptMessageHandlerWithReply {
    let serverOrigin: String?
    private let read: @MainActor () -> IdleState

    init(serverOrigin: String?, read: @escaping @MainActor () -> IdleState) {
        self.serverOrigin = serverOrigin
        self.read = read
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard (message.body as? [String: Any])?["op"] as? String == "get" else { return (nil, "unknown request") }
        return (read().json, nil)
    }
}

/// 138-4a: Reads the idle state of the system and pushes it to the attached pages.
/// The values match `desktop/src/idle.ts`: a push every 15 s, and a push at once on lock, unlock, wake, and a session change.
@MainActor
final class MacIdle {
    static let shared = MacIdle()
    static let pollSeconds: TimeInterval = 15

    private let views = NSHashTable<WKWebView>.weakObjects()
    private var timer: Timer?
    private var observers: [(NotificationCenter, NSObjectProtocol)] = []
    private var eventLocked = false

    /// Returns the current idle state of the system.
    func read() -> IdleState {
        let anyInput = CGEventType(rawValue: ~0)!
        let seconds = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyInput)
        // The login session reports the lock at each read, so a missed notification cannot keep a stale lock.
        var sessionLocked: Bool?
        if let session = CGSessionCopyCurrentDictionary() as? [String: Any] {
            sessionLocked = session["CGSSessionScreenIsLocked"] as? Bool ?? false
        }
        return .reading(idleSeconds: seconds, sessionLocked: sessionLocked, eventLocked: eventLocked)
    }

    /// Adds view to the pages that get each push, and starts the timer and the observers at the first call.
    func attach(_ view: WKWebView) {
        views.add(view)
        start()
    }

    /// Sends the current state to each attached page.
    func publish() {
        let state = read()
        for view in views.allObjects { Self.push(state, to: view) }
    }

    /// Calls the push function that the shell mark script defined in the page.
    static func push(_ state: IdleState, to view: WKWebView) {
        view.callAsyncJavaScript(
            "if (window.__chalkIdlePush) window.__chalkIdlePush(state);",
            arguments: ["state": state.json], in: nil, in: .page, completionHandler: nil)
    }

    private func start() {
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: Self.pollSeconds, repeats: true) { _ in
            MainActor.assumeIsolated { MacIdle.shared.publish() }
        }
        let distributed = DistributedNotificationCenter.default()
        observe(distributed, "com.apple.screenIsLocked") { $0.eventLocked = true }
        observe(distributed, "com.apple.screenIsUnlocked") { $0.eventLocked = false }
        let workspace = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification,
                     NSWorkspace.sessionDidBecomeActiveNotification, NSWorkspace.sessionDidResignActiveNotification] {
            observe(workspace, name.rawValue) { _ in }
        }
    }

    private func observe(_ center: NotificationCenter, _ name: String, _ change: @escaping @MainActor (MacIdle) -> Void) {
        let token = center.addObserver(forName: Notification.Name(name), object: nil, queue: .main) { _ in
            MainActor.assumeIsolated {
                change(MacIdle.shared)
                MacIdle.shared.publish()
            }
        }
        observers.append((center, token))
    }
}
