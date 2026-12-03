import Foundation

/// 138-11a: The switch from the Electron app to the native app on the same Mac.
/// The Electron app keeps its state in `desktop.json` (`desktop/src/config.ts`).
@MainActor
enum ElectronMigration {
    /// The bundle identifier of the Electron app.
    static let electronBundleID = "org.chalk.desktop"
    /// The settings key that marks the import as done, so it runs only once.
    static let importedKey = "electronServersImported"

    /// The configuration file of the Electron app.
    nonisolated static var configURL: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/chalk-desktop/desktop.json")
    }

    /// Returns the servers of an Electron configuration, the most recent first:
    /// the server that Electron opened last, then the others in their order.
    /// It drops every address that `ServerAddress.normalize` does not accept.
    static func servers(fromConfig data: Data) -> [URL] {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [] }
        var urls: [URL] = []
        for entry in object["servers"] as? [Any] ?? [] {
            guard let text = (entry as? [String: Any])?["url"] as? String,
                  let url = ServerAddress.normalize(text), !urls.contains(url) else { continue }
            urls.append(url)
        }
        if let text = object["last"] as? String, let last = ServerAddress.normalize(text), let index = urls.firstIndex(of: last) {
            urls.remove(at: index)
            urls.insert(last, at: 0)
        }
        return urls
    }

    /// Takes the servers of the Electron app into an empty server list, once.
    /// It does nothing if the import ran before or if the native app has servers. Returns true if it saved a list.
    @discardableResult
    static func importServers(into defaults: SettingsStore, config: URL = configURL) -> Bool {
        guard defaults.object(forKey: importedKey) == nil else { return false }
        defaults.set(true, forKey: importedKey)
        guard defaults.stringArray(forKey: ServerList.listKey) == nil, defaults.url(forKey: ServerList.legacyKey) == nil,
              let data = try? Data(contentsOf: config)
        else { return false }
        let servers = servers(fromConfig: data)
        guard !servers.isEmpty else { return false }
        ServerList(servers).save(defaults)
        return true
    }

    /// Reports whether the bundle at url is the Electron app.
    static func isElectron(_ bundle: URL) -> Bool {
        let info = NSDictionary(contentsOf: bundle.appendingPathComponent("Contents/Info.plist"))
        return info?["CFBundleIdentifier"] as? String == electronBundleID
    }

    /// Writes version as `skippedVersion` into the Electron configuration and keeps every other key.
    /// The Electron app then does not offer that version again (105-5).
    static func skip(_ version: String, config: URL = configURL) throws {
        var object: [String: Any] = [:]
        if let data = try? Data(contentsOf: config),
           let existing = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            object = existing
        }
        object["skippedVersion"] = version
        object["notifiedVersion"] = version
        try FileManager.default.createDirectory(at: config.deletingLastPathComponent(), withIntermediateDirectories: true)
        let data = try JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
        try data.write(to: config, options: .atomic)
    }
}
