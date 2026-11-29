import Foundation
import Observation

@Observable
final class AppModel {
    private let defaults: UserDefaults

    /// The server that the app shows, or nil for the server screen.
    var server: URL?
    /// The servers that the user opened, the most recent first.
    private(set) var servers: ServerList
    var message: String?

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        servers = ServerList.load(defaults)
        server = servers.startServer
    }

    // 141-1: the macOS menu and the `switch server` item of the page call this. It shows the server screen.
    func chooseServer() {
        server = nil
        message = nil
    }

    func connect(_ input: String) {
        guard let url = ServerAddress.normalize(input) else {
            message = "That is not a server address chalk can open. Use https://host."
            return
        }
        open(url)
    }

    /// Puts url first in the list, saves the list, and shows the server at url.
    /// If `ServerAddress.normalize` rejects url, nothing changes.
    func open(_ url: URL) {
        guard ServerAddress.normalize(url.absoluteString) != nil else { return }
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
