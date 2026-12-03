import Foundation
import Observation

@Observable
final class AppModel {
    private let defaults: SettingsStore

    /// The server that the app shows, or nil for the server screen.
    var server: URL?
    /// The servers that the user opened, the most recent first.
    private(set) var servers: ServerList
    var message: String?

    /// 141-5: True while `connect` waits for the server check. The server screen shows "checking…".
    private(set) var checking = false
    // Counts the tries. A newer try or `open` makes an older answer stale.
    private var attempt = 0
    // The server check. A test replaces it.
    private let ask: (URL) async -> ServerAnswer

    init(defaults: SettingsStore = UserDefaults.standard,
         ask: @escaping (URL) async -> ServerAnswer = { await ServerProbe.ask($0) }) {
        self.ask = ask
        self.defaults = defaults
        servers = ServerList.load(defaults)
        server = servers.startServer
    }

    // 141-1: the macOS menu and the `switch server` item of the page call this. It shows the server screen.
    func chooseServer() {
        server = nil
        message = nil
    }

    /// 141-5: Saves and opens the address only if the server check says chalk. Otherwise `message` says why, and the typed text stays.
    func connect(_ input: String) async {
        guard !checking else { return }
        guard let url = ServerAddress.normalize(input) else {
            message = "That is not a server address chalk can open. Use https://host."
            return
        }
        attempt += 1
        let mine = attempt
        checking = true
        message = nil
        let answer = await ask(url)
        // A server that the user opened while the check ran wins over this late answer.
        guard mine == attempt else { return }
        checking = false
        if answer == .chalk {
            open(url)
        } else {
            message = answer.message(url.serverLabel)
        }
    }

    /// 141-5: Checks in the background a server that is open. Only a definite `.notChalk` returns to the server screen.
    /// Offline, timeout, unavailable, and redirect answers do nothing here, so a server that is down stays usable.
    func verify(_ url: URL) async {
        let answer = await ask(url)
        guard answer == .notChalk, server == url else { return }
        pageRefused(answer)
    }

    /// 141-5: Returns to the server screen with the reason. The entry stays in the list, so the user can forget it.
    func pageRefused(_ answer: ServerAnswer) {
        message = answer.message(server?.serverLabel ?? "the server")
        server = nil
    }

    /// Puts url first in the list, saves the list, and shows the server at url.
    /// If `ServerAddress.normalize` rejects url, nothing changes.
    func open(_ url: URL) {
        guard ServerAddress.normalize(url.absoluteString) != nil else { return }
        // 141-5: Makes a check that is still open stale.
        attempt += 1
        checking = false
        servers.remember(url)
        servers.save(defaults)
        message = nil
        server = servers.servers.first
    }

    /// Removes url from the list and saves the list. The server on screen stays.
    func forget(_ url: URL) {
        servers.forget(url)
        servers.save(defaults)
    }

    /// Shows the server screen after the page stopped repeatedly (143-1).
    func pageStopped() {
        message = "The page of \(server?.host() ?? "the server") stopped repeatedly. Open the server to try again."
        server = nil
    }

    func loadFailed(_ reason: String) {
        let host = server?.host() ?? "the server"
        message = "Could not reach \(host) (\(reason))."
        server = nil
    }
}
