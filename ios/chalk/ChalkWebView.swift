import CallKit
import SwiftUI
import UIKit
import WebKit

struct ChalkWebView: UIViewRepresentable {
    let server: URL
    let onFailure: (String) -> Void
    /// 141-5: The app calls this when the main page is not a chalk server page. The app returns to the server screen.
    var onRefused: @MainActor (ServerAnswer) -> Void = { _ in }
    /// 143-1: the app calls this when the page stopped repeatedly. The app does not load the page again.
    var onStopped: @MainActor () -> Void = {}
    var onSwitchServer: @MainActor () -> Void = {}
    /// 140-5a: the state of the native call screen. If it is nil, the web view has no `chalkCallView` handler.
    var callScreen: CallScreenState?

    func makeCoordinator() -> Coordinator {
        let coordinator = Coordinator(server: server, onFailure: onFailure)
        coordinator.onRefused = onRefused
        coordinator.onStopped = onStopped
        return coordinator
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // 136-3: the mark runs at document start, before any page script, so
        // the page sees it at module load. It is not a page script, so the page
        // CSP does not apply to it (unverified on a device).
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        config.userContentController.addUserScript(WKUserScript(
            source: ShellMark.script(version: version),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true))
        // 136-4d: the push bridge, for the main frame of the server origin only.
        config.userContentController.addScriptMessageHandler(
            PushBridge(serverOrigin: context.coordinator.serverOrigin), contentWorld: .page, name: PushBridge.name)
        // 141-1: the shell bridge, for the main frame of the server origin only.
        config.userContentController.addScriptMessageHandler(
            ShellBridge(serverOrigin: context.coordinator.serverOrigin, onSwitchServer: onSwitchServer),
            contentWorld: .page, name: ShellBridge.name)
        #if DEBUG
        // 140-1: the gate probe of the native call engine. The script runs in main frames only.
        // The message handler answers only the main frame of the server origin.
        config.userContentController.addUserScript(WKUserScript(
            source: CallProbe.pageScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true))
        config.userContentController.addScriptMessageHandler(
            CallProbe(serverOrigin: context.coordinator.serverOrigin), contentWorld: .page, name: CallProbe.name)
        // 143-3: the scroll measurement. Remove it at the end of slice 143-4.
        let scrollProbe = ScrollProbe(serverOrigin: context.coordinator.serverOrigin)
        config.userContentController.addUserScript(WKUserScript(
            source: ScrollProbe.pageScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true))
        config.userContentController.addScriptMessageHandler(scrollProbe, contentWorld: .page, name: ScrollProbe.name)
        #endif
        // 140-3a: the native call engine.
        // The handler answers only the main frame of the server origin.
        let engine = NativeCallEngine()
        context.coordinator.callEngine = engine
        config.userContentController.addScriptMessageHandler(
            CallBridge(serverOrigin: context.coordinator.serverOrigin, engine: engine),
            contentWorld: .page, name: CallProtocol.handlerName)
        // 140-5a: the native call screen, for the main frame of the server origin only.
        if let callScreen {
            context.coordinator.callScreen = callScreen
            callScreen.stopCall = { [weak engine] in engine?.stop() }
            callScreen.hold = { [weak engine] in engine?.setButton(held: $0) }
            engine.onVideoChange = { [weak callScreen] in callScreen?.videoRevision += 1 }
            callScreen.video = { [weak engine] in engine?.video($0) }
            engine.onLevels = { [weak engine, weak callScreen] levels in
                guard let engine, let callScreen else { return }
                callScreen.pip.update(engine.pipVideos(), levels: levels) { engine.video($0) }
            }
            engine.onEnd = { [weak callScreen] in callScreen?.pip.end() }
            config.userContentController.addScriptMessageHandler(
                CallViewBridge(serverOrigin: context.coordinator.serverOrigin, state: callScreen),
                contentWorld: .page, name: CallViewBridge.name)
        }
        let view = WKWebView(frame: .zero, configuration: config)
        context.coordinator.configure(view)
        #if DEBUG
        scrollProbe.attach(view)
        #endif
        // 136-4d: a notification tap goes to this web view.
        PushOpenRouter.shared.attach(view)
        view.load(URLRequest(url: server))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, CXCallObserverDelegate {
        let serverOrigin: String?
        let onFailure: (String) -> Void
        // 141-5: See `ChalkWebView.onRefused`.
        var onRefused: @MainActor (ServerAnswer) -> Void = { _ in }
        var onStopped: @MainActor () -> Void = {}
        private let server: URL
        private var recovery = PageRecovery()
        private var cover: UIView?
        /// The task that holds the cover until the page has the color of the theme.
        private var coverTask: Task<Void, Never>?
        /// The number of the wait. The end of an old wait must not lift the cover of a newer page.
        private var coverWait = 0
        /// The ground color of the theme, read from the page on screen. Until the first page, it is the color of the server screen.
        private var ground = UIColor(Palette.ground)
        private var groundObservation: NSKeyValueObservation?
        /// Reports whether the page on screen finished its load. Before that, the web view can still show the color of the old page.
        private var pageShown = false
        private let isChild: Bool
        private weak var main: WKWebView?
        /// 140-3a: the engine of the calls of this web view. A new page load or a crash of the page parks it.
        var callEngine: NativeCallEngine?
        /// 140-5a: the call screen of this web view. The same events clear it.
        weak var callScreen: CallScreenState?
        private var children: [Coordinator] = []
        private var downloads: [ObjectIdentifier: URL] = [:]
        // 136-3: observes phone calls and does not provide them, so it does not conflict with the web call.
        private var callObserver: CXCallObserver?
        private var calls = PhoneCallTracker()

        init(server: URL, onFailure: @escaping (String) -> Void, isChild: Bool = false) {
            serverOrigin = ServerAddress.origin(of: server)
            self.server = server
            self.onFailure = onFailure
            self.isChild = isChild
        }

        func configure(_ view: WKWebView) {
            // Web Inspector only in Debug builds. A TestFlight or App Store build must not be inspectable.
            #if DEBUG
            view.isInspectable = true
            #endif
            view.navigationDelegate = self
            view.uiDelegate = self
            view.allowsBackForwardNavigationGestures = false
            view.scrollView.contentInsetAdjustmentBehavior = .never
            if !isChild {
                main = view
                // 143-1: the document does not scroll on a phone, so it must not bounce.
                view.scrollView.bounces = false
                groundObservation = view.observe(\.underPageBackgroundColor) { [weak self] view, _ in
                    MainActor.assumeIsolated { self?.noteGround(view) }
                }
                NotificationCenter.default.addObserver(
                    self, selector: #selector(becameActive), name: UIApplication.didBecomeActiveNotification, object: nil)
                let observer = CXCallObserver()
                observer.setDelegate(self, queue: .main)
                callObserver = observer
            }
        }

        // MARK: phone calls

        // Runs on the main queue. Tells the page once when a call connects.
        func callObserver(_ callObserver: CXCallObserver, callChanged call: CXCall) {
            guard calls.update(id: call.uuid, connected: call.hasConnected, ended: call.hasEnded) else { return }
            main?.evaluateJavaScript(ShellMark.phoneCallScript, completionHandler: nil)
        }

        // MARK: navigation

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction
        ) async -> WKNavigationActionPolicy {
            if navigationAction.shouldPerformDownload { return .download }
            let target = navigationAction.request.url?.absoluteString ?? ""
            if let frame = navigationAction.targetFrame, !frame.isMainFrame { return .allow }
            let action = LinkRule.classify(target, serverOrigin: serverOrigin)
            let opensWindow = navigationAction.targetFrame == nil
            switch action {
            case .inApp:
                if opensWindow || isChild {
                    if let url = navigationAction.request.url { main?.load(URLRequest(url: url)) }
                    return .cancel
                }
                return .allow
            case .child:
                return opensWindow || isChild ? .allow : .cancel
            case .external:
                if let url = navigationAction.request.url { await UIApplication.shared.open(url) }
                return .cancel
            case .deny:
                return .cancel
            }
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationResponse: WKNavigationResponse
        ) async -> WKNavigationResponsePolicy {
            if let http = navigationResponse.response as? HTTPURLResponse,
               let disposition = http.value(forHTTPHeaderField: "Content-Disposition"),
               disposition.lowercased().hasPrefix("attachment") {
                return .download
            }
            // 141-5: A server that turns into another site, or into an error page, must not stay on the screen. The cover hides first.
            if !isChild, navigationResponse.isForMainFrame,
               let http = navigationResponse.response as? HTTPURLResponse,
               let problem = ServerProbe.pageProblem(status: http.statusCode, url: http.url, server: server) {
                hideCover()
                onRefused(problem)
                return .cancel
            }
            return navigationResponse.canShowMIMEType ? .allow : .download
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            // 140-3a: the page that drove the call is going away, so nothing must be sent without it.
            // 140-9b: the silent audio waits a short time for the next page.
            if !isChild { callEngine?.park(); callScreen?.reset() }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            if !isChild { pageShown = false }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            // 136-4d: the page can take a tap target now. A child window does not count.
            if !isChild {
                pageShown = true
                if cover == nil {
                    noteGround(webView)
                } else {
                    waitForTheme(webView)
                }
                PushOpenRouter.shared.pageLoaded()
            }
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            if !isChild { hideCover() }
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            guard !isChild else { return }
            hideCover()
            let ns = error as NSError
            if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
            if ns.domain == "WebKitErrorDomain" && ns.code == 102 { return }
            onFailure(ns.localizedDescription)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            guard !isChild else {
                webView.reload()
                return
            }
            pageShown = false
            coverWait += 1
            coverTask?.cancel()
            coverTask = nil
            callEngine?.park(crashed: true)
            callScreen?.reset()
            // A notification tap must wait for the next page.
            PushOpenRouter.shared.pageStopped()
            showCover(on: webView)
            switch recovery.terminated(
                at: ProcessInfo.processInfo.systemUptime,
                background: UIApplication.shared.applicationState == .background,
                callWaits: callEngine?.parked == true
            ) {
            case .reloadNow:
                reload(webView)
            case .waitForForeground:
                break
            case .giveUp:
                callEngine?.stop()
                hideCover()
                onStopped()
            }
        }

        // MARK: recovery (143-1)

        @objc private func becameActive() {
            guard let main, recovery.becameActive() else { return }
            reload(main)
        }

        private func reload(_ view: WKWebView) {
            // If the web view has no loaded URL, reload returns nil, so load the server address.
            if view.reload() == nil { view.load(URLRequest(url: server)) }
        }

        // The cover has no picture of the page, because a picture holds message text.
        private func showCover(on view: WKWebView) {
            guard cover == nil else { return }
            let plain = UIView(frame: view.bounds)
            plain.backgroundColor = ground
            plain.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            plain.accessibilityIdentifier = "page-cover"
            view.addSubview(plain)
            cover = plain
        }

        // Keeps the last ground color of a shown page, because a page that stopped has none. It does not read while a cover is on screen.
        private func noteGround(_ view: WKWebView) {
            if pageShown, cover == nil, let color = view.underPageBackgroundColor { ground = color }
        }

        // The page gets its theme from the server after its load, and paints the default ground before that.
        // The script asks the page, because at this time the web view still has the color of the old page.
        // The cover lifts when the script ends, or after `waitSeconds` plus 1 second if the page does not answer.
        private func waitForTheme(_ view: WKWebView) {
            coverTask?.cancel()
            coverWait += 1
            let wait = coverWait
            coverTask = Task { [weak self, weak view, ground] in
                let script = Task { @MainActor in
                    _ = try? await view?.callAsyncJavaScript(
                        GroundRule.script, arguments: ["ground": GroundRule.css(ground), "limit": GroundRule.waitSeconds * 1000],
                        in: nil, contentWorld: .defaultClient)
                    self?.themeReady(wait)
                }
                // A page that does not answer must not stay covered.
                try? await Task.sleep(for: .seconds(GroundRule.waitSeconds + 1))
                script.cancel()
                guard !Task.isCancelled else { return }
                self?.hideCover()
            }
        }

        private func themeReady(_ wait: Int) {
            if wait == coverWait { hideCover() }
        }

        private func hideCover() {
            coverTask?.cancel()
            coverTask = nil
            cover?.removeFromSuperview()
            cover = nil
        }

        // MARK: downloads

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        func download(
            _ download: WKDownload,
            decideDestinationUsing response: URLResponse,
            suggestedFilename: String
        ) async -> URL? {
            let folder = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString, isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            } catch {
                return nil
            }
            let name = suggestedFilename.isEmpty ? "download" : suggestedFilename
            let file = folder.appendingPathComponent(name)
            downloads[ObjectIdentifier(download)] = file
            return file
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            if let anchor = Self.topController()?.view {
                sheet.popoverPresentationController?.sourceView = anchor
                sheet.popoverPresentationController?.sourceRect = CGRect(
                    x: anchor.bounds.midX, y: anchor.bounds.midY, width: 0, height: 0)
            }
            Self.topController()?.present(sheet, animated: true)
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            downloads.removeValue(forKey: ObjectIdentifier(download))
        }

        // MARK: permissions

        func webView(
            _ webView: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType,
            decisionHandler: @escaping (WKPermissionDecision) -> Void
        ) {
            let same = origin.protocol == "https" && originString(origin) == serverOrigin
            decisionHandler(same ? .grant : .deny)
        }

        // MARK: child windows

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            let target = navigationAction.request.url?.absoluteString ?? ""
            switch LinkRule.classify(target, serverOrigin: serverOrigin) {
            case .child:
                break
            case .inApp:
                if let url = navigationAction.request.url { main?.load(URLRequest(url: url)) }
                return nil
            case .external:
                if let url = navigationAction.request.url { UIApplication.shared.open(url) }
                return nil
            case .deny:
                return nil
            }
            guard let presenter = Self.topController() else { return nil }
            let child = WKWebView(frame: .zero, configuration: configuration)
            let coordinator = Coordinator(server: URL(string: serverOrigin ?? "about:blank")!,
                                          onFailure: { _ in }, isChild: true)
            coordinator.main = main
            coordinator.configure(child)
            children.append(coordinator)
            let page = ChildWindowController(webView: child) { [weak self, weak coordinator] in
                self?.children.removeAll { $0 === coordinator }
            }
            presenter.present(UINavigationController(rootViewController: page), animated: true)
            return child
        }

        func webViewDidClose(_ webView: WKWebView) {
            guard isChild else { return }
            var node = webView.next
            while let responder = node, !(responder is ChildWindowController) { node = responder.next }
            (node as? UIViewController)?.dismiss(animated: true)
        }

        static func topController() -> UIViewController? {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController
            while let next = top?.presentedViewController { top = next }
            return top
        }
    }
}

final class ChildWindowController: UIViewController {
    private let webView: WKWebView
    private let onClose: () -> Void

    init(webView: WKWebView, onClose: @escaping () -> Void) {
        self.webView = webView
        self.onClose = onClose
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func loadView() { view = webView }

    override func viewDidLoad() {
        super.viewDidLoad()
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            systemItem: .close,
            primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        if isBeingDismissed || navigationController?.isBeingDismissed == true { onClose() }
    }
}
