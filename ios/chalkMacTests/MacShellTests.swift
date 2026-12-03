import AppKit
import Foundation
import Testing
import UserNotifications
import WebKit
@testable import chalkMac

/// Opens child windows the way `MacWebView` does, so a test can see them.
@MainActor
private final class Opener: NSObject, WKUIDelegate {
    var children: [WKWebView] = []

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let child = WKWebView(frame: .init(x: 0, y: 0, width: 480, height: 640), configuration: configuration)
        children.append(child)
        return child
    }
}

@MainActor
struct MacPrintTests {
    private let server = "https://chat.example.org"

    /// Loads html as a page of the server, with the handler and the print script of the macOS app.
    private func page(_ html: String, printed: @escaping @MainActor (WKWebView) -> Void) -> (WKWebView, Opener) {
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        config.userContentController.addScriptMessageHandler(
            ShellBridge(serverOrigin: server, onSwitchServer: {}, onPrint: printed),
            contentWorld: .page, name: ShellBridge.name)
        config.userContentController.addUserScript(WKUserScript(
            source: ShellBridge.printScript, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        let opener = Opener()
        let view = WKWebView(frame: .init(x: 0, y: 0, width: 800, height: 600), configuration: config)
        view.uiDelegate = opener
        view.loadHTMLString(html, baseURL: URL(string: server + "/"))
        return (view, opener)
    }

    private func wait(until done: () -> Bool) async throws {
        for _ in 0..<50 where !done() { try await Task.sleep(for: .milliseconds(100)) }
    }

    // The recovery phrase page writes the phrase into a new window and calls print() on it.
    @Test func printInAChildWindowPrintsThatWindow() async throws {
        var printed: [WKWebView] = []
        let (view, opener) = page("""
            <script>
            const w = window.open("", "_blank", "width=480,height=640");
            w.document.write("<p>phrase</p>"); w.document.close(); w.print();
            </script>
            """, printed: { printed.append($0) })
        try await wait { !printed.isEmpty }
        #expect(opener.children.count == 1)
        #expect(printed.count == 1)
        #expect(printed.first === opener.children.first)
        _ = view
    }

    @Test func printInTheMainWindowPrintsTheMainWindow() async throws {
        var printed: [WKWebView] = []
        let (view, _) = page("<script>window.print()</script>", printed: { printed.append($0) })
        try await wait { !printed.isEmpty }
        #expect(printed.count == 1)
        #expect(printed.first === view)
    }

    @Test func aFrameCannotPrint() async throws {
        var printed: [WKWebView] = []
        let (view, _) = page("""
            <iframe srcdoc="<script>window.print()</script>"></iframe>
            <script>setTimeout(() => window.webkit.messageHandlers.chalkShell.postMessage({ op: "done" }).catch(() => {}), 500)</script>
            """, printed: { printed.append($0) })
        try await Task.sleep(for: .seconds(2))
        #expect(printed.isEmpty)
        _ = view
    }
}

@MainActor
struct MacMenuTests {
    private func titles(_ menu: String) -> [String]? {
        NSApp.mainMenu?.items.first { $0.title == menu }?.submenu?.items.map(\.title)
    }

    @Test func viewMenuHasReloadAndZoom() {
        let view = titles("View") ?? []
        for title in ["Reload Page", "Actual Size", "Zoom In", "Zoom Out"] {
            #expect(view.contains(title), "View menu: \(view)")
        }
    }

    @Test func editMenuHasSpelling() {
        #expect(titles("Edit")?.contains("Spelling and Grammar") == true)
    }

    @Test func helpMenuHasNoEmptyHelpItem() {
        #expect(titles("Help")?.contains("chalk Help") != true)
    }

    @Test func spellCheckIsOnByDefault() {
        #expect(UserDefaults.standard.bool(forKey: MacPage.spellKey))
        let view = WKWebView()
        let item = NSMenuItem(title: "", action: #selector(NSTextView.toggleContinuousSpellChecking(_:)), keyEquivalent: "")
        _ = view.validateUserInterfaceItem(item)
        #expect(item.state == .on)
    }
}

@MainActor
struct MacPageTests {
    private func freshDefaults() -> MemorySettings { MemorySettings() }

    @Test func zoomIsSavedAndApplied() {
        let defaults = freshDefaults()
        let page = MacPage(defaults: defaults)
        #expect(page.zoom == 1)
        let view = WKWebView()
        page.attach(view)
        page.zoom = 1.25
        #expect(view.pageZoom == 1.25)
        #expect(MacPage(defaults: defaults).zoom == 1.25)
    }

    @Test func aNewPageGetsTheSavedZoom() {
        let defaults = freshDefaults()
        defaults.set(2.0, forKey: MacPage.zoomKey)
        let page = MacPage(defaults: defaults)
        let view = WKWebView()
        page.attach(view)
        #expect(view.pageZoom == 2)
    }

    @Test func aBadSavedZoomIsClamped() {
        let defaults = freshDefaults()
        defaults.set(40.0, forKey: MacPage.zoomKey)
        #expect(MacPage(defaults: defaults).zoom == 3)
    }
}

/// Records the delegate calls that reach the delegate behind `HideOnClose`.
@MainActor
private final class RecordingDelegate: NSObject, NSWindowDelegate {
    var calls: [String] = []
    func windowDidResize(_ notification: Notification) { calls.append("resize") }
    func windowWillClose(_ notification: Notification) { calls.append("close") }
}

@MainActor
struct MacMainWindowTests {
    private func window(with delegate: NSWindowDelegate) -> NSWindow {
        let window = NSWindow(contentRect: .init(x: 0, y: 0, width: 200, height: 100),
                              styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.delegate = delegate
        return window
    }

    @Test func closeHidesTheWindow() {
        let inner = RecordingDelegate()
        let window = window(with: inner)
        HideOnClose.install(on: window)
        window.orderFront(nil)
        window.performClose(nil)
        #expect(!window.isVisible)
        #expect(!inner.calls.contains("close"))
        window.orderFront(nil)
        #expect(window.isVisible)
        window.orderOut(nil)
    }

    @Test func otherCallsReachTheDelegateBehind() {
        let inner = RecordingDelegate()
        let window = window(with: inner)
        HideOnClose.install(on: window)
        let outer = window.delegate as? NSObject
        #expect(outer is HideOnClose)
        #expect(outer?.responds(to: #selector(NSWindowDelegate.windowDidResize(_:))) == true)
        window.setContentSize(.init(width: 300, height: 150))
        #expect(inner.calls.contains("resize"))
    }

    @Test func secondInstallChangesNothing() {
        let inner = RecordingDelegate()
        let window = window(with: inner)
        let first = HideOnClose.install(on: window)
        let second = HideOnClose.install(on: window)
        #expect(first === second)
        #expect(first.inner === inner)
    }

    @Test func appWindowHidesOnClose() async throws {
        for _ in 0..<50 where MainWindow.shared.window == nil {
            try await Task.sleep(for: .milliseconds(100))
        }
        let window = try #require(MainWindow.shared.window)
        #expect(window.delegate is HideOnClose)
        #expect(MacAppDelegate().applicationShouldTerminateAfterLastWindowClosed(NSApp) == false)
    }
}

@MainActor
struct MacIdleTests {
    private let server = "https://chat.example.org"

    /// Loads an empty page with the shell mark of version and an idle bridge that answers state.
    private func page(origin: String, version: String = "1.2.3", state: IdleState) async throws -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(
            IdleBridge(serverOrigin: server, read: { state }), contentWorld: .page, name: MacShellMark.handlerName)
        config.userContentController.addUserScript(WKUserScript(
            source: MacShellMark.script(version: version), injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        let view = WKWebView(frame: .init(x: 0, y: 0, width: 200, height: 100), configuration: config)
        view.loadHTMLString("<p>page</p>", baseURL: URL(string: origin + "/"))
        for _ in 0..<50 where view.isLoading || view.url == nil { try await Task.sleep(for: .milliseconds(100)) }
        return view
    }

    private func js(_ view: WKWebView, _ body: String) async throws -> Any? {
        try await view.callAsyncJavaScript(body, contentWorld: .page)
    }

    @Test func markHasTheShellOfTheMac() async throws {
        let view = try await page(origin: server, state: .init(idleMs: 0, locked: false))
        #expect(try await js(view, "return chalkDesktop.shell") as? String == "chalk-macos/1.2.3")
        #expect(try await js(view, "return chalkDesktop.platform") as? String == "darwin")
        #expect(try await js(view, "return Object.isFrozen(chalkDesktop) && Object.isFrozen(chalkDesktop.idle)") as? Bool == true)
        #expect(try await js(view, "chalkDesktop = null; return chalkDesktop !== null") as? Bool == true)
    }

    @Test func versionCannotEndTheString() {
        let script = MacShellMark.script(version: "1.2\"; alert(1); \"")
        #expect(script.contains("\"chalk-macos/1.2alert1\""))
    }

    @Test func getAnswersTheServerPage() async throws {
        let view = try await page(origin: server, state: .init(idleMs: 720_000, locked: true))
        let answer = try await js(view, "return await chalkDesktop.idle.get()") as? [String: Any]
        #expect(answer?["idleMs"] as? Int == 720_000)
        #expect(answer?["locked"] as? Bool == true)
    }

    @Test func getAnswersNullOnAnotherOrigin() async throws {
        let view = try await page(origin: "https://other.example.org", state: .init(idleMs: 5, locked: false))
        let answer = try await js(view, "const s = await chalkDesktop.idle.get(); return s === null")
        #expect(answer as? Bool == true)
    }

    @Test func pushReachesSubscribersUntilTheyStop() async throws {
        let view = try await page(origin: server, state: .init(idleMs: 0, locked: false))
        _ = try await js(view, """
            window.got = []; window.stop = chalkDesktop.idle.subscribe((s) => window.got.push(s)); return 1
            """)
        MacIdle.push(.init(idleMs: 1000, locked: false), to: view)
        MacIdle.push(.init(idleMs: 2000, locked: true), to: view)
        try await Task.sleep(for: .milliseconds(300))
        // The key order of a pushed object can change between runs, so the test compares the values.
        #expect(try await js(view, "return JSON.stringify(window.got.map((s) => [s.idleMs, s.locked]))") as? String
                == "[[1000,false],[2000,true]]")
        _ = try await js(view, "window.stop(); return 1")
        MacIdle.push(.init(idleMs: 3000, locked: false), to: view)
        try await Task.sleep(for: .milliseconds(300))
        #expect(try await js(view, "return window.got.length") as? Int == 2)
    }

    @Test func readingRule() {
        #expect(IdleState.reading(idleSeconds: 1.2345, sessionLocked: false, eventLocked: true)
                == .init(idleMs: 1235, locked: false))
        #expect(IdleState.reading(idleSeconds: 3, sessionLocked: nil, eventLocked: true)
                == .init(idleMs: 3000, locked: true))
        #expect(IdleState.reading(idleSeconds: -1, sessionLocked: true, eventLocked: false)
                == .init(idleMs: 0, locked: true))
        #expect(IdleState.reading(idleSeconds: .nan, sessionLocked: nil, eventLocked: false)
                == .init(idleMs: 0, locked: false))
    }

    @Test func systemReadGivesAPlausibleState() {
        let state = MacIdle.shared.read()
        #expect(state.idleMs >= 0)
    }
}

/// Stands in for Notification Center, so the tests show no permission prompt and no banner.
@MainActor
private final class FakeNotifier: Notifier {
    var permission: String
    var answer: String
    var shown: [(id: String, title: String, body: String, tag: String, silent: Bool)] = []
    var closed: [String] = []

    init(permission: String, answer: String = "granted") {
        self.permission = permission
        self.answer = answer
    }

    /// The permission of the system, which can differ from the one in the script.
    var system: String?

    func currentPermission() async -> String {
        if let system { permission = system }
        return permission
    }

    func requestPermission() async -> String {
        permission = answer
        return permission
    }

    var refuse = false

    func show(id: String, title: String, body: String, tag: String, silent: Bool, from view: WKWebView) async -> Bool {
        shown.append((id, title, body, tag, silent))
        return !refuse
    }

    func close(id: String) { closed.append(id) }
}

@MainActor
struct MacNotifyTests {
    private let server = "https://chat.example.org"

    private func page(origin: String? = nil, notifier: FakeNotifier) async throws -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(
            NotifyBridge(serverOrigin: server, notifier: { notifier }), contentWorld: .page, name: MacNotifyScript.handlerName)
        config.userContentController.addUserScript(WKUserScript(
            source: MacNotifyScript.script(permission: notifier.permission),
            injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        let view = WKWebView(frame: .init(x: 0, y: 0, width: 200, height: 100), configuration: config)
        view.loadHTMLString("<p>page</p>", baseURL: URL(string: (origin ?? server) + "/"))
        for _ in 0..<50 where view.isLoading || view.url == nil { try await Task.sleep(for: .milliseconds(100)) }
        return view
    }

    private func js(_ view: WKWebView, _ body: String) async throws -> Any? {
        try await view.callAsyncJavaScript(body, contentWorld: .page)
    }

    @Test func pageGetsTheShimWithThePermission() async throws {
        let view = try await page(notifier: FakeNotifier(permission: "granted"))
        #expect(try await js(view, "return 'Notification' in window && Notification.permission") as? String == "granted")
        #expect(try await js(view, "Notification = null; return typeof Notification") as? String == "function")
    }

    @Test func aNotificationBecomesABanner() async throws {
        let notifier = FakeNotifier(permission: "granted")
        let view = try await page(notifier: notifier)
        _ = try await js(view, """
            window.events = [];
            const n = new Notification("#general", { body: "hello", tag: "chalk-ch-1", silent: true });
            n.onshow = () => window.events.push("show");
            return 1
            """)
        try await Task.sleep(for: .milliseconds(300))
        #expect(notifier.shown.count == 1)
        #expect(notifier.shown.first?.title == "#general")
        #expect(notifier.shown.first?.body == "hello")
        #expect(notifier.shown.first?.tag == "chalk-ch-1")
        #expect(notifier.shown.first?.silent == true)
        #expect(try await js(view, "return window.events.join()") as? String == "show")
    }

    @Test func noBannerWithoutPermission() async throws {
        let notifier = FakeNotifier(permission: "default")
        let view = try await page(notifier: notifier)
        _ = try await js(view, """
            window.events = [];
            const n = new Notification("t"); n.onerror = () => window.events.push("error"); return 1
            """)
        try await Task.sleep(for: .milliseconds(300))
        #expect(notifier.shown.isEmpty)
        #expect(try await js(view, "return window.events.join()") as? String == "error")
    }

    @Test func pageGetsTheCurrentPermissionAtLoad() async throws {
        let notifier = FakeNotifier(permission: "default")
        notifier.system = "granted"
        let view = try await page(notifier: notifier)
        try await Task.sleep(for: .milliseconds(300))
        #expect(try await js(view, "return Notification.permission") as? String == "granted")
    }

    @Test func aRefusedBannerFiresError() async throws {
        let notifier = FakeNotifier(permission: "granted")
        notifier.refuse = true
        let view = try await page(notifier: notifier)
        _ = try await js(view, """
            window.events = [];
            const n = new Notification("t"); n.onerror = () => window.events.push("error"); n.onshow = () => window.events.push("show"); return 1
            """)
        try await Task.sleep(for: .milliseconds(300))
        #expect(try await js(view, "return window.events.join()") as? String == "error")
    }

    @Test func requestPermissionSettlesWithTheAnswer() async throws {
        let notifier = FakeNotifier(permission: "default", answer: "denied")
        let view = try await page(notifier: notifier)
        #expect(try await js(view, "return await Notification.requestPermission()") as? String == "denied")
        #expect(try await js(view, "return Notification.permission") as? String == "denied")
        #expect(try await js(view, """
            return await new Promise((r) => Notification.requestPermission((p) => r("callback " + p)))
            """) as? String == "callback denied")
    }

    @Test func aClickReachesOnclick() async throws {
        let notifier = FakeNotifier(permission: "granted")
        let view = try await page(notifier: notifier)
        _ = try await js(view, """
            window.clicks = [];
            window.n = new Notification("t", { tag: "chalk-ch-2" });
            window.n.onclick = function () { window.clicks.push(this === window.n); }; return 1
            """)
        try await Task.sleep(for: .milliseconds(300))
        let id = try #require(notifier.shown.first?.id)
        _ = try await view.callAsyncJavaScript("window.__chalkNotifyClick(id); return 1", arguments: ["id": id], contentWorld: .page)
        #expect(try await js(view, "return JSON.stringify(window.clicks)") as? String == "[true]")
    }

    @Test func closeRemovesTheBannerOnce() async throws {
        let notifier = FakeNotifier(permission: "granted")
        let view = try await page(notifier: notifier)
        _ = try await js(view, "const n = new Notification('t'); n.close(); n.close(); return 1")
        try await Task.sleep(for: .milliseconds(300))
        #expect(notifier.closed.count == 1)
        #expect(notifier.closed.first == notifier.shown.first?.id)
    }

    @Test func anotherOriginGetsNoBanner() async throws {
        let notifier = FakeNotifier(permission: "granted")
        let view = try await page(origin: "https://other.example.org", notifier: notifier)
        _ = try await js(view, "new Notification('t'); return 1")
        try await Task.sleep(for: .milliseconds(300))
        #expect(notifier.shown.isEmpty)
    }

    @Test func aTagReplacesAndAnOldCloseKeepsTheNewBanner() {
        var registry = NotifyRegistry()
        #expect(registry.add(id: "n1", tag: "chalk-ch-1") == "chalk-ch-1")
        #expect(registry.add(id: "n2", tag: "chalk-ch-1") == "chalk-ch-1")
        #expect(registry.remove(id: "n1") == nil)
        #expect(registry.remove(id: "n2") == "chalk-ch-1")
        #expect(registry.add(id: "n3", tag: "") == "chalk-n3")
    }

    @Test func permissionMapping() {
        #expect(MacNotifier.pagePermission(.notDetermined) == "default")
        #expect(MacNotifier.pagePermission(.denied) == "denied")
        #expect(MacNotifier.pagePermission(.authorized) == "granted")
        #expect(MacNotifier.pagePermission(.provisional) == "granted")
    }
}

@MainActor
struct MacBadgeTests {
    private let server = "https://chat.example.org"

    private func page(origin: String? = nil, counts: @escaping @MainActor (Int) -> Void) async throws -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(
            BadgeBridge(serverOrigin: server, onCount: counts), contentWorld: .page, name: MacBadge.handlerName)
        config.userContentController.addUserScript(WKUserScript(
            source: MacBadge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        let view = WKWebView(frame: .init(x: 0, y: 0, width: 200, height: 100), configuration: config)
        view.loadHTMLString("<p>page</p>", baseURL: URL(string: (origin ?? server) + "/"))
        for _ in 0..<50 where view.isLoading || view.url == nil { try await Task.sleep(for: .milliseconds(100)) }
        return view
    }

    @Test func thePageSetsAndClearsTheCount() async throws {
        var counts: [Int] = []
        let view = try await page { counts.append($0) }
        _ = try await view.callAsyncJavaScript("""
            await navigator.setAppBadge(3); await navigator.setAppBadge(); await navigator.setAppBadge(0);
            await navigator.setAppBadge("x"); await navigator.setAppBadge(2.7); await navigator.clearAppBadge(); return 1
            """, contentWorld: .page)
        #expect(counts == [3, -1, 0, 0, 2, 0])
    }

    @Test func thePageCannotReplaceTheFunctions() async throws {
        let view = try await page { _ in }
        let kept = try await view.callAsyncJavaScript(
            "const f = navigator.setAppBadge; navigator.setAppBadge = null; return navigator.setAppBadge === f",
            contentWorld: .page)
        #expect(kept as? Bool == true)
    }

    @Test func anotherOriginSetsNoCount() async throws {
        var counts: [Int] = []
        let view = try await page(origin: "https://other.example.org") { counts.append($0) }
        _ = try await view.callAsyncJavaScript(
            "try { await navigator.setAppBadge(5); } catch (e) {} return 1", contentWorld: .page)
        #expect(counts.isEmpty)
    }

    @Test func labels() {
        #expect(MacBadge.label(0) == nil)
        #expect(MacBadge.label(4) == "4")
        #expect(MacBadge.label(-1) == "•")
    }

    @Test func theDockShowsTheCount() {
        MacBadge.shared.set(7)
        #expect(NSApp.dockTile.badgeLabel == "7")
        MacBadge.shared.set(0)
        #expect(NSApp.dockTile.badgeLabel == nil)
    }
}
