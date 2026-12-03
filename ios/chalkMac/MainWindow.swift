import AppKit
import SwiftUI

/// 138-3: The main window. A close hides it, so the page, the socket, and a call keep running.
@MainActor
final class MainWindow {
    static let shared = MainWindow()

    private(set) weak var window: NSWindow?

    /// Puts a `HideOnClose` in front of the delegate of the window. A second call for the same window changes nothing.
    func adopt(_ window: NSWindow) {
        self.window = window
        HideOnClose.install(on: window)
    }

    /// Shows the main window and makes the app active. Returns false if no main window exists.
    @discardableResult
    func show() -> Bool {
        guard let window else { return false }
        NSApp.activate()
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        return true
    }
}

/// 138-3: A window delegate that hides the window instead of closing it.
/// It passes every other delegate call to the delegate it replaced, which is the delegate of SwiftUI.
final class HideOnClose: NSObject, NSWindowDelegate {
    let inner: NSWindowDelegate?
    private var hideAfterFullScreen = false

    private init(inner: NSWindowDelegate?) {
        self.inner = inner
    }

    /// If the window has no `HideOnClose`, puts a new one in front of the current delegate. Returns the `HideOnClose` of the window.
    @MainActor
    @discardableResult
    static func install(on window: NSWindow) -> HideOnClose {
        if let installed = window.delegate as? HideOnClose { return installed }
        let guardian = HideOnClose(inner: window.delegate)
        // The window holds its delegate weakly, so the window must hold the `HideOnClose` as an associated object.
        objc_setAssociatedObject(window, &associationKey, guardian, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        window.delegate = guardian
        return guardian
    }

    private nonisolated(unsafe) static var associationKey: UInt8 = 0

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        // An ordered-out full screen window leaves an empty full screen space, so the window leaves full screen first.
        if sender.styleMask.contains(.fullScreen) {
            hideAfterFullScreen = true
            sender.toggleFullScreen(nil)
        } else {
            sender.orderOut(nil)
        }
        return false
    }

    // 138-3: After a close in full screen, the window hides when it has left full screen.
    func windowDidExitFullScreen(_ notification: Notification) {
        inner?.windowDidExitFullScreen?(notification)
        guard hideAfterFullScreen, let window = notification.object as? NSWindow else { return }
        hideAfterFullScreen = false
        window.orderOut(nil)
    }

    // 138-3: AppKit asks `responds(to:)` before it sends a delegate call, so a call for the delegate behind must also pass here.
    override func responds(to aSelector: Selector!) -> Bool {
        super.responds(to: aSelector) || (inner?.responds(to: aSelector) ?? false)
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        if inner?.responds(to: aSelector) == true { return inner }
        return super.forwardingTarget(for: aSelector)
    }
}

/// 138-3: Gives the window of the SwiftUI content to `MainWindow`.
struct MainWindowReader: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { Reader() }
    func updateNSView(_ view: NSView, context: Context) {}

    final class Reader: NSView {
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let window { MainWindow.shared.adopt(window) }
        }
    }
}

/// 138-3: The window stays when it is hidden. A click on the Dock icon shows it again, and a close never quits the app.
final class MacAppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // 138-5: The tests replace Notification Center, so the test host starts neither it nor the update checks.
        guard ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil else { return }
        MainActor.assumeIsolated {
            MacNotifier.shared.start()
            // 138-10b: Only an installed chalk.app with a Developer ID signature checks for updates.
            MacUpdateController.shared.start()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        // If no main window exists, SwiftUI opens one.
        !MainActor.assumeIsolated { MainWindow.shared.show() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}
