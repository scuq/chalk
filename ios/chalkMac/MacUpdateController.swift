import AppKit
import Foundation
import Observation
import SwiftUI

/// 138-10b: What a check does next. The rules match `announceUpdate` and `manualCheck` in `desktop/src/main.ts`.
nonisolated enum UpdateDecision: Equatable {
    /// Nothing to do.
    case none
    /// A manual check found no newer release.
    case upToDate
    /// Download, verify, and unpack the release. announce: show the restart dialog when it is ready.
    case prepare(announce: Bool)
    /// The app cannot update itself. announce: show the download dialog.
    case offerDownload(announce: Bool)

    static func decide(current: String, latest: ReleaseInfo?, skipped: String?, notified: String?,
                       canSelfUpdate: Bool, manual: Bool) -> UpdateDecision {
        guard let latest, UpdateVersion.shouldOffer(current: current, latest: latest.version, skipped: skipped) else {
            return manual ? .upToDate : .none
        }
        // A dialog shows once for each version. A manual check always shows it.
        let announce = manual || notified != latest.version
        return canSelfUpdate ? .prepare(announce: announce) : .offerDownload(announce: announce)
    }
}

/// 138-10b: The update state of the app, for the menus and the dialogs.
@MainActor
@Observable
final class MacUpdateController {
    static let shared = MacUpdateController()
    static let notifiedKey = "updateNotifiedVersion"
    static let skippedKey = "updateSkippedVersion"
    static let firstCheckDelay: Duration = .seconds(20)
    static let checkInterval: Duration = .seconds(24 * 60 * 60)

    /// A newer release, as a download or as a prepared update.
    private(set) var available: ReleaseInfo?
    /// The version of the prepared update in `chalk.app.next`.
    private(set) var ready: String?
    private(set) var hasPrevious = false
    private(set) var checking = false

    private var updater: MacUpdater?
    private var preparing = false
    private var timer: Task<Void, Never>?
    private let defaults: SettingsStore

    init(defaults: SettingsStore = UserDefaults.standard) {
        self.defaults = defaults
    }

    /// Reports whether this app checks for updates. A build that is not an installed chalk.app with a team does not.
    var enabled: Bool { updater != nil }

    /// Starts the checks: cleanup, a prepared update of an earlier run, then a check after 20 s and every 24 h.
    func start() {
        guard updater == nil, let updater = try? MacUpdater.forRunningApp(),
              updater.bundle.lastPathComponent == BundleLayout.bundleName
        else { return }
        self.updater = updater
        updater.layout.cleanup(current: updater.version)
        ready = updater.layout.prepared(current: updater.version)
        if let ready {
            available = ReleaseInfo(version: ready, page: Self.page(ready))
        }
        hasPrevious = updater.layout.hasPrevious
        timer = Task { [weak self] in
            try? await Task.sleep(for: Self.firstCheckDelay)
            while !Task.isCancelled {
                await self?.check(manual: false)
                try? await Task.sleep(for: Self.checkInterval)
            }
        }
    }

    static func page(_ version: String) -> URL {
        URL(string: "https://github.com/scuq/chalk/releases/tag/v\(version)")!
    }

    /// Asks GitHub for the latest release and acts on the answer. A manual check reports every result in a dialog.
    func check(manual: Bool) async {
        guard let updater, !checking, ready == nil else {
            if manual, let ready { offerRestart(ready) }
            return
        }
        checking = true
        defer { checking = false }
        let latest: ReleaseInfo?
        do {
            latest = try await updater.latest()
        } catch {
            if manual { inform("Could not check for updates", detail: error.localizedDescription) }
            return
        }
        let decision = UpdateDecision.decide(
            current: updater.version, latest: latest, skipped: defaults.object(forKey: Self.skippedKey) as? String,
            notified: defaults.object(forKey: Self.notifiedKey) as? String,
            canSelfUpdate: updater.refusal() == nil, manual: manual)
        switch decision {
        case .none:
            return
        case .upToDate:
            inform("chalk is up to date", detail: "You have chalk \(updater.version).")
        case .offerDownload(let announce):
            guard let latest else { return }
            available = latest
            if announce { offerDownload(latest, reason: updater.refusal()) }
        case .prepare(let announce):
            guard let latest, !preparing else { return }
            available = latest
            preparing = true
            defer { preparing = false }
            do {
                _ = try await updater.prepare(latest)
                ready = latest.version
                if announce { offerRestart(latest.version) }
            } catch {
                // An update that cannot be prepared is still offered as a download.
                if announce { offerDownload(latest, reason: error as? UpdateError) }
            }
        }
    }

    /// Swaps in the prepared update, starts it, and quits.
    func restartToUpdate() {
        guard let updater, let ready else { return }
        do {
            let live = try updater.layout.activate()
            try Self.launch(live)
            NSApp.terminate(nil)
        } catch {
            inform("Could not start chalk \(ready)",
                   detail: "It is at \(updater.layout.next.path) or \(updater.layout.live.path). Start it from there, or download the release by hand.")
        }
    }

    /// Goes back to the version before the last update. That version does not offer this one again.
    func rollBack() {
        guard let updater, updater.layout.hasPrevious else { return }
        let alert = NSAlert()
        alert.messageText = "Go back to the previous version of chalk?"
        alert.informativeText = "chalk \(updater.version) will be removed and not offered again. The next release after it will be. Your settings and identity are untouched."
        alert.addButton(withTitle: "Roll Back and Restart")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        defaults.set(updater.version, forKey: Self.skippedKey)
        defaults.set(updater.version, forKey: Self.notifiedKey)
        do {
            // 138-11a: The way back to the Electron app. It must not offer this version again.
            if ElectronMigration.isElectron(updater.layout.old) {
                try ElectronMigration.skip(updater.version)
            }
            let live = try updater.layout.rollback()
            try Self.launch(live)
            NSApp.terminate(nil)
        } catch {
            inform("Could not start the previous version", detail: updater.layout.old.path)
        }
    }

    /// Opens the release page of the available update in the browser.
    func openDownload() {
        if let available { NSWorkspace.shared.open(available.page) }
    }

    private static func launch(_ app: URL) throws {
        let open = Process()
        open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        open.arguments = ["-n", app.path]
        try open.run()
    }

    private func offerRestart(_ version: String) {
        defaults.set(version, forKey: Self.notifiedKey)
        let alert = NSAlert()
        alert.messageText = "chalk \(version) is ready to install"
        alert.informativeText = "It was downloaded and verified against the release key of chalk. Restart now to switch. Later keeps the entry in the menu bar item and in the chalk menu."
        alert.addButton(withTitle: "Restart Now")
        alert.addButton(withTitle: "Later")
        if alert.runModal() == .alertFirstButtonReturn { restartToUpdate() }
    }

    private func offerDownload(_ release: ReleaseInfo, reason: UpdateError?) {
        defaults.set(release.version, forKey: Self.notifiedKey)
        let alert = NSAlert()
        alert.messageText = "chalk \(release.version) is available"
        var detail = "You have chalk \(updater?.version ?? "?"). Download opens the release page in your browser."
        if let reason { detail += "\n\n(Automatic install was not possible: \(Self.describe(reason)).)" }
        alert.informativeText = detail
        alert.addButton(withTitle: "Download")
        alert.addButton(withTitle: "Later")
        if alert.runModal() == .alertFirstButtonReturn { NSWorkspace.shared.open(release.page) }
    }

    private func inform(_ message: String, detail: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.informativeText = detail
        alert.runModal()
    }

    /// The reason of a refusal, in the words of a dialog.
    nonisolated static func describe(_ error: UpdateError) -> String {
        switch error {
        case .notInstalled: "this copy of chalk is not an installed chalk.app"
        case .folderNotWritable: "the folder of chalk.app is not writable"
        case .noTeam: "this build of chalk has no Developer ID signature"
        case .badAnswer: "the release server gave no usable answer"
        case .tooLarge: "a release file is larger than allowed"
        case .badSignature: "the release table does not match the release key"
        case .noArchive: "the release has no archive for this Mac"
        case .badArchive: "the archive does not match the release table"
        case .badBundle: "the archive holds no usable chalk.app"
        case .wrongTeam: "the new version is not signed by the same developer"
        case .nothingPrepared: "no update is prepared"
        case .noPreviousVersion: "no previous version is there"
        }
    }
}

/// 138-10b: The update entries of the menu bar item and of the chalk menu. They match the Electron menus.
struct UpdateMenuItems: View {
    let updates: MacUpdateController

    var body: some View {
        if let ready = updates.ready {
            Button("Restart to Update to \(ready)") { updates.restartToUpdate() }
        } else if let available = updates.available {
            Button("Update to \(available.version)…") { updates.openDownload() }
        } else {
            Button("Check for Updates…") { Task { await updates.check(manual: true) } }
                .disabled(!updates.enabled || updates.checking)
        }
        if updates.hasPrevious {
            Button("Roll Back to the Previous Version…") { updates.rollBack() }
        }
    }
}
