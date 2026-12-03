import AppKit
import UserNotifications
import WebKit

/// 138-5: The part of Notification Center that the page needs. The tests replace it.
@MainActor
protocol Notifier: AnyObject {
    /// The permission in the terms of the page: "default", "granted", or "denied".
    var permission: String { get }
    /// Reads the permission from the system. Returns it in the terms of the page.
    func currentPermission() async -> String
    /// Asks for the permission if the user has not decided yet. Returns the permission after the answer.
    func requestPermission() async -> String
    /// Shows a banner for the page notification id. view is the page that sent it. Returns false if Notification Center refused the banner.
    func show(id: String, title: String, body: String, tag: String, silent: Bool, from view: WKWebView) async -> Bool
    /// Removes the banner of the page notification id.
    func close(id: String)
}

/// 138-5: The identifiers of the banners that are on screen.
/// A banner with a tag uses the tag as its identifier, so a new banner with the same tag replaces the old one, as in a browser.
struct NotifyRegistry {
    private(set) var byIdentifier: [String: String] = [:]

    static func identifier(id: String, tag: String) -> String { tag.isEmpty ? "chalk-" + id : tag }

    mutating func add(id: String, tag: String) -> String {
        let identifier = Self.identifier(id: id, tag: tag)
        byIdentifier[identifier] = id
        return identifier
    }

    /// Returns the identifier to remove for a close of id. A close of an older notification with the same tag returns nil.
    mutating func remove(id: String) -> String? {
        guard let identifier = byIdentifier.first(where: { $0.value == id })?.key else { return nil }
        byIdentifier[identifier] = nil
        return identifier
    }
}

/// 138-5: The `Notification` object of the page and the `chalkNotify` handler.
/// The page side is `web/src/notify/banners.ts`, which uses the constructor, `onclick`, `close()`, `permission`, and `requestPermission()`.
enum MacNotifyScript {
    static let handlerName = "chalkNotify"

    /// Returns the script that replaces `window.Notification`. permission is the permission when the page loads.
    static func script(permission: String) -> String {
        let initial = ["default", "granted", "denied"].contains(permission) ? permission : "default"
        return """
        (() => {
          const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(handlerName);
          if (!handler) return;
          let permission = "\(initial)";
          let next = 0;
          const live = new Map();
          const fire = (target, type) => {
            const event = new Event(type, { cancelable: true });
            const property = target["on" + type];
            if (typeof property === "function") { try { property.call(target, event); } catch (e) {} }
            target.dispatchEvent(event);
          };
          class Notification extends EventTarget {
            #id;
            constructor(title, options = {}) {
              super();
              this.#id = "n" + (++next);
              this.title = String(title);
              this.body = options.body == null ? "" : String(options.body);
              this.tag = options.tag == null ? "" : String(options.tag);
              this.silent = options.silent === true;
              this.onclick = null; this.onclose = null; this.onerror = null; this.onshow = null;
              live.set(this.#id, this);
              handler.postMessage({ op: "show", id: this.#id, title: this.title, body: this.body, tag: this.tag, silent: this.silent })
                .then(() => fire(this, "show"))
                .catch(() => { live.delete(this.#id); fire(this, "error"); });
            }
            close() {
              if (!live.delete(this.#id)) return;
              handler.postMessage({ op: "close", id: this.#id }).catch(() => {});
              fire(this, "close");
            }
            static get permission() { return permission; }
            static requestPermission(callback) {
              return handler.postMessage({ op: "request" })
                .then((answer) => { if (typeof answer === "string") permission = answer; })
                .catch(() => {})
                .then(() => { if (typeof callback === "function") callback(permission); return permission; });
            }
          }
          const hidden = (name, value) => Object.defineProperty(window, name, { value, writable: false, configurable: false, enumerable: false });
          // The permission in the script can be older than the system setting, so the page asks for the current one at once.
          handler.postMessage({ op: "permission" }).then((answer) => { if (typeof answer === "string") permission = answer; }).catch(() => {});
          hidden("__chalkNotifyClick", (id) => { const n = live.get(id); if (n) fire(n, "click"); });
          hidden("__chalkNotifyPermission", (answer) => { if (typeof answer === "string") permission = answer; });
          Object.defineProperty(window, "Notification", { value: Notification, writable: false, configurable: false });
        })();
        """
    }
}

/// 138-5: The `chalkNotify` message handler.
/// It answers only the main frame of the server origin. It refuses every other sender and every other request.
final class NotifyBridge: NSObject, WKScriptMessageHandlerWithReply {
    let serverOrigin: String?
    private let notifier: @MainActor () -> Notifier

    init(serverOrigin: String?, notifier: @escaping @MainActor () -> Notifier) {
        self.serverOrigin = serverOrigin
        self.notifier = notifier
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let body = message.body as? [String: Any] else { return (nil, "unknown request") }
        let notifier = notifier()
        switch body["op"] as? String {
        case "permission":
            return (await notifier.currentPermission(), nil)
        case "request":
            return (await notifier.requestPermission(), nil)
        case "show":
            guard notifier.permission == "granted", let view = message.webView,
                  let id = body["id"] as? String, let title = body["title"] as? String
            else { return (nil, "refused") }
            let shown = await notifier.show(id: id, title: title, body: body["body"] as? String ?? "",
                                            tag: body["tag"] as? String ?? "", silent: body["silent"] as? Bool ?? false, from: view)
            return shown ? (true, nil) : (nil, "refused")
        case "close":
            guard let id = body["id"] as? String else { return (nil, "unknown request") }
            notifier.close(id: id)
            return (true, nil)
        default:
            return (nil, "unknown request")
        }
    }
}

/// 138-5: Shows the page notifications as Notification Center banners.
/// A click on a banner shows the main window and fires `click` on the page notification.
@MainActor
final class MacNotifier: NSObject, Notifier, UNUserNotificationCenterDelegate {
    static let shared = MacNotifier()

    private(set) var permission = "default"
    private var registry = NotifyRegistry()
    /// The page of each banner, for the click.
    private var senders: [String: WeakView] = [:]
    /// The pages that get a new permission.
    private let pages = NSHashTable<WKWebView>.weakObjects()

    private struct WeakView { weak var view: WKWebView? }

    private var center: UNUserNotificationCenter { .current() }

    /// Becomes the delegate of Notification Center and reads the permission. The app calls this at launch.
    func start() {
        center.delegate = self
        refresh()
        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { MacNotifier.shared.refresh() }
        }
    }

    /// Adds view to the pages that get a new permission. The user can change it in System Settings at any time.
    func attach(_ view: WKWebView) {
        pages.add(view)
    }

    /// Reads the permission again and gives it to each attached page.
    func refresh() {
        Task { @MainActor in
            let settings = await center.notificationSettings()
            permission = Self.pagePermission(settings.authorizationStatus)
            for view in pages.allObjects {
                view.callAsyncJavaScript("if (window.__chalkNotifyPermission) window.__chalkNotifyPermission(p);",
                                         arguments: ["p": permission], in: nil, in: .page, completionHandler: nil)
            }
        }
    }

    static func pagePermission(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "default"
        case .denied: return "denied"
        default: return "granted"
        }
    }

    func currentPermission() async -> String {
        let settings = await center.notificationSettings()
        permission = Self.pagePermission(settings.authorizationStatus)
        return permission
    }

    func requestPermission() async -> String {
        if await currentPermission() == "default" {
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
        }
        let settings = await center.notificationSettings()
        permission = Self.pagePermission(settings.authorizationStatus)
        return permission
    }

    func show(id: String, title: String, body: String, tag: String, silent: Bool, from view: WKWebView) async -> Bool {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        if !tag.isEmpty { content.threadIdentifier = tag }
        // The page plays its own sounds, and it asks for silent banners.
        content.sound = silent ? nil : .default
        content.userInfo = ["id": id]
        let identifier = registry.add(id: id, tag: tag)
        senders[id] = WeakView(view: view)
        do {
            try await center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: nil))
            return true
        } catch {
            NSLog("chalk notify: Notification Center refused a banner: %@", error.localizedDescription)
            senders[id] = nil
            _ = registry.remove(id: id)
            // The refusal can come from a permission that changed in System Settings, so the page gets the new one.
            refresh()
            return false
        }
    }

    func close(id: String) {
        senders[id] = nil
        guard let identifier = registry.remove(id: id) else { return }
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
    }

    // The page decides when a banner is useful, so a banner shows also while the app is in front.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let id = response.notification.request.content.userInfo["id"] as? String else { return }
        await MainActor.run { MacNotifier.shared.clicked(id) }
    }

    private func clicked(_ id: String) {
        MainWindow.shared.show()
        guard let view = senders[id]?.view else { return }
        view.callAsyncJavaScript("if (window.__chalkNotifyClick) window.__chalkNotifyClick(id);",
                                 arguments: ["id": id], in: nil, in: .page, completionHandler: nil)
    }
}
