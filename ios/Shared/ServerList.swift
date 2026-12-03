import Foundation

/// The servers that the user opened in this app, the most recent first.
///
/// 141-1: the list replaces the single remembered server of 136-2.
/// Each entry is an origin that `ServerAddress.normalize` accepts.
struct ServerList: Equatable {
    /// The largest number of servers that the list keeps. A new server removes the oldest.
    static let maxCount = 20

    /// The UserDefaults key of the list, an array of URL strings.
    static let listKey = "servers"

    /// The UserDefaults key of the single server of 136-2. `load` moves it into the list.
    static let legacyKey = "server"

    /// The UserDefaults key of the Settings toggle of 136-2. `load` removes it.
    static let legacyToggleKey = "choose_server"

    private(set) var servers: [URL] = []

    /// Creates a list that holds servers in the same order.
    /// The list drops an address that `remember` rejects, and a repeat of an address.
    init(_ servers: [URL] = []) {
        for url in servers.reversed() { remember(url) }
    }

    /// The server that the app opens at start without the server screen.
    ///
    /// It is the only server of a list with one entry. With no server or with
    /// several, the app shows the server screen.
    var startServer: URL? { servers.count == 1 ? servers[0] : nil }

    /// Puts url first. A url that is already in the list moves to the front.
    /// A url that `ServerAddress.normalize` does not accept is ignored.
    mutating func remember(_ url: URL) {
        guard let url = ServerAddress.normalize(url.absoluteString) else { return }
        servers.removeAll { $0 == url }
        servers.insert(url, at: 0)
        if servers.count > Self.maxCount { servers.removeLast(servers.count - Self.maxCount) }
    }

    /// Removes url from the list.
    mutating func forget(_ url: URL) {
        servers.removeAll { $0 == url }
    }

    /// Returns the list stored in defaults.
    ///
    /// If defaults holds no list, the single server of 136-2 becomes the only entry.
    /// The function removes the keys of 136-2 and saves the result.
    static func load(_ defaults: SettingsStore) -> ServerList {
        var list = ServerList()
        if let stored = defaults.stringArray(forKey: listKey) {
            for string in stored.reversed() {
                if let url = URL(string: string) { list.remember(url) }
            }
        } else if let legacy = defaults.url(forKey: legacyKey) {
            list.remember(legacy)
        }
        defaults.removeObject(forKey: legacyKey)
        defaults.removeObject(forKey: legacyToggleKey)
        list.save(defaults)
        return list
    }

    /// Stores the list in defaults.
    func save(_ defaults: SettingsStore) {
        defaults.set(servers.map(\.absoluteString), forKey: Self.listKey)
    }
}

extension URL {
    /// The host of a server origin, with the port if the origin has one. The server screen shows it.
    var serverLabel: String {
        var label = host() ?? absoluteString
        if let port { label += ":\(port)" }
        return label
    }
}
