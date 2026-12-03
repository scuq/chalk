import AppKit
import SwiftUI
import WebKit

// 138-1: the macOS app. One window shows the server screen or the page of the home server.
// SwiftUI saves the frame of the window (autosave name `main`) and restores it at the next start.
@main
struct chalkMacApp: App {
    @NSApplicationDelegateAdaptor(MacAppDelegate.self) private var delegate
    @State private var model: AppModel
    @State private var page = MacPage()
    /// 138-2b: WebKit keeps the setting of "Check Spelling While Typing" under this key.
    @AppStorage(MacPage.spellKey) private var spelling = true

    init() {
        // 138-2b: Spell check is on until the user turns it off, as in the Electron app.
        UserDefaults.standard.register(defaults: [MacPage.spellKey: true])
        // 138-11a: The first start after the switch from the Electron app takes its servers, before the model reads the list.
        if ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil {
            ElectronMigration.importServers(into: UserDefaults.standard)
        }
        _model = State(initialValue: AppModel())
    }

    var body: some Scene {
        Window("chalk", id: "main") {
            MacContentView(model: model, page: page)
                .frame(minWidth: 480, minHeight: 360)
                .background(MainWindowReader())
        }
        .defaultSize(width: 1200, height: 800)
        .commands {
            // 138-10b: The update entries, as in the chalk menu of the Electron app.
            CommandGroup(after: .appInfo) {
                UpdateMenuItems(updates: MacUpdateController.shared)
            }
            CommandGroup(after: .appSettings) {
                Button("Switch Server…") { model.chooseServer() }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
            }
            CommandGroup(after: .pasteboard) {
                Divider()
                Menu("Spelling and Grammar") {
                    Toggle("Check Spelling While Typing", isOn: Binding(
                        get: { spelling },
                        set: { _ in page.toggleSpelling() }))
                }
            }
            CommandGroup(replacing: .toolbar) {
                Button("Reload Page") { page.reload() }
                    .keyboardShortcut("r")
                Divider()
                Button("Actual Size") { page.zoom = 1 }
                    .keyboardShortcut("0")
                // 138-2b: The shortcut is ⌘+ and not ⌘=, because on a German keyboard + is its own key.
                Button("Zoom In") { page.zoom = PageZoom.larger(than: page.zoom) }
                    .keyboardShortcut("+")
                Button("Zoom Out") { page.zoom = PageZoom.smaller(than: page.zoom) }
                    .keyboardShortcut("-")
            }
            // 138-2b: The app has no help book, so the item "chalk Help" did nothing and the group is empty.
            // macOS keeps the Help menu with only its search field. The owner accepts this.
            CommandGroup(replacing: .help) {}
        }
        // 138-3: The menu bar item stays while the window is hidden.
        MenuBarExtra {
            Button("Open chalk") { MainWindow.shared.show() }
            Button("Switch Server…") {
                MainWindow.shared.show()
                model.chooseServer()
            }
            UpdateMenuItems(updates: MacUpdateController.shared)
            Divider()
            Button("Quit chalk") { NSApp.terminate(nil) }
        } label: {
            MenuBarLabel(badge: MacBadge.shared)
        }
    }
}

/// 138-6: The label of the menu bar item. It shows the chalk icon, and the count of the page next to it if the count is not 0.
struct MenuBarLabel: View {
    let badge: MacBadge

    var body: some View {
        if let count = MacBadge.label(badge.count) {
            Text("\(Image("MenuIcon")) \(count)")
        } else {
            Image("MenuIcon")
        }
    }
}

/// 138-2b: The page in the main window, for the commands of the View and Edit menus.
@MainActor
final class MacPage {
    static let spellKey = "WebContinuousSpellCheckingEnabled"
    static let zoomKey = "pageZoom"

    private weak var view: WKWebView?
    private let defaults: SettingsStore

    /// The zoom of the page. The app saves it and applies it to each new page.
    var zoom: Double {
        didSet {
            zoom = PageZoom.clamp(zoom)
            defaults.set(zoom, forKey: Self.zoomKey)
            view?.pageZoom = zoom
        }
    }

    init(defaults: SettingsStore = UserDefaults.standard) {
        self.defaults = defaults
        let saved = defaults.object(forKey: Self.zoomKey) as? Double
        zoom = PageZoom.clamp(saved ?? 1)
    }

    func attach(_ view: WKWebView) {
        self.view = view
        view.pageZoom = zoom
    }

    func reload() {
        view?.reload()
    }

    /// WebKit changes the setting and saves it under `spellKey`. With no page, nothing changes.
    func toggleSpelling() {
        guard let view else { return }
        // 138-2b: WKWebView answers this action, but the SDK does not declare it on WKWebView.
        // A direct call does not compile, so the app sends the action through NSApp.
        NSApp.sendAction(#selector(NSTextView.toggleContinuousSpellChecking(_:)), to: view, from: nil)
    }
}

struct MacContentView: View {
    @Bindable var model: AppModel
    let page: MacPage

    /// 138-2a: The tests of `chalkMacTests` run inside this app, with the real bundle identifier and its saved server.
    /// In a test run, the app shows a placeholder and opens no server.
    private let testHost = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    var body: some View {
        if testHost {
            Text("chalk test host")
        } else if let server = model.server {
            MacWebView(server: server, onFailure: { reason in
                model.loadFailed(reason)
            }, onRefused: { answer in
                model.pageRefused(answer)
            }, onStopped: {
                model.pageStopped()
            }, onSwitchServer: {
                model.chooseServer()
            }, page: page)
            .id(server)
            // 141-5: Each time a server opens, check it in the background. The task stops when the server changes.
            .task(id: server) { await model.verify(server) }
        } else {
            ServerScreen(model: model)
        }
    }
}
