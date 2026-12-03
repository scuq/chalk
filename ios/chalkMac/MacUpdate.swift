import CryptoKit
import Foundation
import Security

// 138-10a: the self-update of the macOS app, a port of the Electron updater of phase 105
// (desktop/src/update.ts, desktop/src/selfupdate/). It reads the same release, the same signed table,
// and the same pinned key, and it keeps the same disk layout. The menu, the timer, and the dialogs come with 138-10b.

/// 138-10a: The version rules of `desktop/src/update.ts`.
nonisolated enum UpdateVersion {
    struct Parsed: Equatable {
        var numbers: [Int]
        var prerelease: Bool
    }

    /// Reads "v1.2.3", "1.2.3", or "1.2.3-rc1". Returns nil for anything else.
    static func parse(_ text: String) -> Parsed? {
        var rest = Substring(text)
        if rest.hasPrefix("v") { rest = rest.dropFirst() }
        let parts = rest.split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
        let numbers = parts[0].split(separator: ".", omittingEmptySubsequences: false)
        guard numbers.count == 3 else { return nil }
        var values: [Int] = []
        for n in numbers {
            guard !n.isEmpty, n.allSatisfy(\.isASCII), n.allSatisfy(\.isNumber), let v = Int(n) else { return nil }
            values.append(v)
        }
        if parts.count == 2, parts[1].isEmpty { return nil }
        return Parsed(numbers: values, prerelease: parts.count == 2)
    }

    /// Reports whether latest is newer than current. It compares the numbers only.
    /// A prerelease current (0.9.0-rc1) is older than its release (0.9.0).
    static func isNewer(current: String, latest: String) -> Bool {
        guard let c = parse(current), let l = parse(latest) else { return false }
        for i in 0..<3 where l.numbers[i] != c.numbers[i] {
            return l.numbers[i] > c.numbers[i]
        }
        return c.prerelease && !l.prerelease
    }

    /// Reports whether the app offers latest: it is newer, and it is not the version the user rolled back from.
    static func shouldOffer(current: String, latest: String, skipped: String?) -> Bool {
        isNewer(current: current, latest: latest) && latest != skipped
    }
}

/// 138-10a: A published release, from the `releases/latest` answer of GitHub.
nonisolated struct ReleaseInfo: Equatable, Sendable {
    /// The version without the leading v.
    var version: String
    /// The release page.
    var page: URL
}

/// 138-10a: The release, the signed table, and the archive name. The rules match `desktop/src/selfupdate/verify.ts`.
nonisolated enum ReleaseCheck {
    static let latestURL = URL(string: "https://api.github.com/repos/scuq/chalk/releases/latest")!
    static let downloadBase = "https://github.com/scuq/chalk/releases/download"
    static let maxArchiveBytes = 600 * 1024 * 1024
    static let maxSumsBytes = 64 * 1024
    static let maxSignatureBytes = 256
    static let sumsName = "SHA256SUMS.desktop"

    /// The raw 32-byte Ed25519 public key of the releases, in hex.
    /// It must equal `RELEASE_PUBLIC_KEY_HEX` in `desktop/src/selfupdate/key.ts`. A test in `desktop/` compares them.
    static let releaseKeyHex = "540d485a1b76595d62ab9d7e71b9a58dff42abac983fd783dd2d09e77ee94a85"

    /// Reads the `releases/latest` answer. Returns nil for a draft, a prerelease, a bad tag, or a page outside github.com.
    static func parseLatest(_ data: Data) -> ReleaseInfo? {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        if object["draft"] as? Bool == true || object["prerelease"] as? Bool == true { return nil }
        guard let tag = object["tag_name"] as? String, let page = object["html_url"] as? String,
              UpdateVersion.parse(tag) != nil,
              let url = URL(string: page), url.scheme == "https", url.host == "github.com"
        else { return nil }
        return ReleaseInfo(version: tag.hasPrefix("v") ? String(tag.dropFirst()) : tag, page: url)
    }

    /// Reads `sha256sum` output: one "<64 lowercase hex>  <name>" line for each file, and empty lines.
    /// Returns nil for the whole table if one line is wrong or a name comes twice.
    static func parseSums(_ data: Data) -> [String: String]? {
        guard let text = String(data: data, encoding: .utf8) else { return nil }
        let line = /^([0-9a-f]{64})  ([^\s\/\\*][^\s\/\\]*)$/
        var table: [String: String] = [:]
        for raw in text.split(separator: "\n", omittingEmptySubsequences: false) {
            let entry = raw.hasSuffix("\r") ? raw.dropLast() : raw
            if entry.isEmpty { continue }
            guard let match = try? line.wholeMatch(in: entry) else { return nil }
            let name = String(match.2)
            guard table[name] == nil else { return nil }
            table[name] = String(match.1)
        }
        return table
    }

    /// Returns the bytes of a hex string, or nil if the string is not hex.
    static func bytes(hex: String) -> Data? {
        guard hex.count.isMultiple(of: 2) else { return nil }
        var data = Data(capacity: hex.count / 2)
        var index = hex.startIndex
        while index < hex.endIndex {
            let next = hex.index(index, offsetBy: 2)
            guard let byte = UInt8(hex[index..<next], radix: 16) else { return nil }
            data.append(byte)
            index = next
        }
        return data
    }

    /// Verifies the Ed25519 signature over the exact bytes of the table, then reads the table.
    /// Returns nil if the key, the signature, or the table is not valid.
    static func verifySums(_ sums: Data, signature: Data, keyHex: String) -> [String: String]? {
        guard let raw = bytes(hex: keyHex), raw.count == 32,
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: raw),
              signature.count == 64, key.isValidSignature(signature, for: sums)
        else { return nil }
        return parseSums(sums)
    }

    /// The architecture name of the release archives for this Mac.
    static var machineArch: String {
        #if arch(arm64)
        "arm64"
        #else
        "x64"
        #endif
    }

    /// Returns the archive name of version for arch, or nil for another version form or architecture.
    static func expectedArchive(version: String, arch: String) -> String? {
        let v = version.hasPrefix("v") ? String(version.dropFirst()) : version
        guard let parsed = UpdateVersion.parse(v), !parsed.prerelease, ["arm64", "x64"].contains(arch) else { return nil }
        return "chalk-desktop-\(v)-macos-\(arch).zip"
    }

    /// Returns the SHA-256 of the file at url in lowercase hex. It reads the file in parts.
    static func sha256Hex(of url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hash = SHA256()
        while let chunk = try handle.read(upToCount: 1 << 20), !chunk.isEmpty {
            hash.update(data: chunk)
        }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
}

/// 138-10a: The bundles next to the running app. The names match `desktop/src/selfupdate/updater.ts`:
/// `chalk.app` is the running app, `chalk.app.next` the prepared update with its version in `.chalk-next`,
/// `chalk.app.old` the version before the last update, and `chalk.app.rejected` the version the user rolled back from.
nonisolated struct BundleLayout {
    static let bundleName = "chalk.app"
    let root: URL

    var live: URL { root.appendingPathComponent(Self.bundleName) }
    var next: URL { root.appendingPathComponent(Self.bundleName + ".next") }
    var old: URL { root.appendingPathComponent(Self.bundleName + ".old") }
    var rejected: URL { root.appendingPathComponent(Self.bundleName + ".rejected") }
    var marker: URL { root.appendingPathComponent(".chalk-next") }

    private var files: FileManager { .default }

    static func hasExecutable(_ bundle: URL) -> Bool {
        FileManager.default.isExecutableFile(atPath: bundle.appendingPathComponent("Contents/MacOS/chalk").path)
    }

    static func version(of bundle: URL) -> String? {
        guard let info = NSDictionary(contentsOf: bundle.appendingPathComponent("Contents/Info.plist")) else { return nil }
        return info["CFBundleShortVersionString"] as? String
    }

    /// Returns the version of the prepared update if it is newer than current, else nil.
    func prepared(current: String) -> String? {
        guard let text = try? String(contentsOf: marker, encoding: .utf8) else { return nil }
        let version = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard UpdateVersion.parse(version) != nil, UpdateVersion.isNewer(current: current, latest: version),
              Self.hasExecutable(next)
        else { return nil }
        return version
    }

    /// Reports whether a previous version is there for a rollback.
    var hasPrevious: Bool { Self.hasExecutable(old) }

    /// Moves the prepared update into place: the running app becomes `chalk.app.old`, and `chalk.app.next` becomes `chalk.app`.
    /// The running process keeps running. If the second move fails, the first move is undone. Returns the new app.
    @discardableResult
    func activate() throws -> URL {
        guard Self.hasExecutable(next) else { throw UpdateError.nothingPrepared }
        try? files.removeItem(at: old)
        let hadLive = files.fileExists(atPath: live.path)
        if hadLive { try files.moveItem(at: live, to: old) }
        do {
            try files.moveItem(at: next, to: live)
        } catch {
            if hadLive { try? files.moveItem(at: old, to: live) }
            throw error
        }
        try? files.removeItem(at: marker)
        return live
    }

    /// Moves the previous version back into place: the running app becomes `chalk.app.rejected`, and `chalk.app.old` becomes `chalk.app`.
    /// If the second move fails, the first move is undone. Returns the restored app.
    @discardableResult
    func rollback() throws -> URL {
        guard hasPrevious else { throw UpdateError.noPreviousVersion }
        try? files.removeItem(at: rejected)
        let hadLive = files.fileExists(atPath: live.path)
        if hadLive { try files.moveItem(at: live, to: rejected) }
        do {
            try files.moveItem(at: old, to: live)
        } catch {
            if hadLive { try? files.moveItem(at: rejected, to: live) }
            throw error
        }
        return live
    }

    /// Removes what an earlier run left: the rejected app, partial unpacks and downloads,
    /// and a prepared update that is not newer than current. It keeps `chalk.app.old`.
    func cleanup(current: String) {
        try? files.removeItem(at: rejected)
        let names = (try? files.contentsOfDirectory(atPath: root.path)) ?? []
        for name in names where name.hasPrefix(".partial-") || name.hasPrefix(".download-") {
            try? files.removeItem(at: root.appendingPathComponent(name))
        }
        if prepared(current: current) == nil {
            try? files.removeItem(at: next)
            try? files.removeItem(at: marker)
        }
    }
}

/// 138-10a: The code signature checks. They use the Security framework.
nonisolated enum SigningCheck {
    /// Returns the team identifier of the bundle at url, or of the running app if url is nil.
    /// Returns nil for an ad-hoc signature or an unsigned bundle.
    static func teamID(of url: URL? = nil) -> String? {
        var code: SecStaticCode?
        if let url {
            guard SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess else { return nil }
        } else {
            var running: SecCode?
            guard SecCodeCopySelf([], &running) == errSecSuccess, let running,
                  SecCodeCopyStaticCode(running, [], &code) == errSecSuccess
            else { return nil }
        }
        guard let code else { return nil }
        var info: CFDictionary?
        guard SecCodeCopySigningInformation(code, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess,
              let dict = info as? [String: Any]
        else { return nil }
        return dict[kSecCodeInfoTeamIdentifier as String] as? String
    }

    /// Reports whether the bundle at url has a valid signature, anchored at Apple, from the team.
    /// The team identifier is part of the signed code directory, so it is trusted after the signature is valid.
    static func signed(_ url: URL, byTeam team: String) -> Bool {
        guard !team.isEmpty else { return false }
        var code: SecStaticCode?
        var requirement: SecRequirement?
        guard SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess, let code,
              SecRequirementCreateWithString("anchor apple generic" as CFString, [], &requirement) == errSecSuccess
        else { return false }
        let flags = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSStrictValidate | kSecCSCheckNestedCode)
        guard SecStaticCodeCheckValidity(code, flags, requirement) == errSecSuccess else { return false }
        return teamID(of: url) == team
    }
}

/// 138-10a: The reasons an update stops. The page never sees them. Slice 138-10b shows them in a dialog.
nonisolated enum UpdateError: Error, Equatable {
    case notInstalled
    case folderNotWritable
    case noTeam
    case badAnswer
    case tooLarge
    case badSignature
    case noArchive
    case badArchive
    case badBundle
    case wrongTeam
    case nothingPrepared
    case noPreviousVersion
}

/// 138-10a: Finds, verifies, and prepares an update of the running app.
nonisolated struct MacUpdater: Sendable {
    /// The running app.
    let bundle: URL
    /// The version of the running app.
    let version: String
    let session: URLSession
    let keyHex: String
    let arch: String
    /// Reports whether a prepared bundle can replace the running app. The app checks the team of the signature.
    let acceptBundle: @Sendable (URL) -> Bool

    var layout: BundleLayout { BundleLayout(root: bundle.deletingLastPathComponent()) }

    /// The updater of the running app. Its bundle must be `chalk.app`, and it must have a team.
    static func forRunningApp(session: URLSession = .shared) throws -> MacUpdater {
        let bundle = Bundle.main.bundleURL
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        guard let team = SigningCheck.teamID() else { throw UpdateError.noTeam }
        return MacUpdater(bundle: bundle, version: version, session: session, keyHex: ReleaseCheck.releaseKeyHex,
                          arch: ReleaseCheck.machineArch, acceptBundle: { SigningCheck.signed($0, byTeam: team) })
    }

    /// Returns why this app cannot update itself, or nil if it can.
    func refusal() -> UpdateError? {
        guard bundle.lastPathComponent == BundleLayout.bundleName else { return .notInstalled }
        guard FileManager.default.isWritableFile(atPath: layout.root.path) else { return .folderNotWritable }
        return nil
    }

    /// Returns the latest release, or nil if GitHub gives no usable answer.
    func latest() async throws -> ReleaseInfo? {
        var request = URLRequest(url: ReleaseCheck.latestURL)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("chalk-macos/\(version)", forHTTPHeaderField: "User-Agent")
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return ReleaseCheck.parseLatest(data)
    }

    /// Returns the download URL of the file name in the release.
    private func asset(_ release: ReleaseInfo, _ name: String) -> URL {
        URL(string: "\(ReleaseCheck.downloadBase)/v\(release.version)/\(name)")!
    }

    /// Downloads a small file. It throws `badAnswer` for a status other than 200, and `tooLarge` above limit bytes.
    private func small(_ url: URL, limit: Int) async throws -> Data {
        let (data, response) = try await session.data(from: url)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw UpdateError.badAnswer }
        guard data.count <= limit else { throw UpdateError.tooLarge }
        return data
    }

    /// Downloads and verifies release, and unpacks it to `chalk.app.next`. Returns the prepared bundle.
    /// The signed table is verified before the archive is downloaded.
    func prepare(_ release: ReleaseInfo) async throws -> URL {
        if let reason = refusal() { throw reason }
        guard let archiveName = ReleaseCheck.expectedArchive(version: release.version, arch: arch) else { throw UpdateError.noArchive }
        let sums = try await small(asset(release, ReleaseCheck.sumsName), limit: ReleaseCheck.maxSumsBytes)
        // 138-10a: Like the Electron updater, this reads only `SHA256SUMS.desktop.ed25519`. It never reads the
        // `.next` signature file of a key rotation.
        let signature = try await small(asset(release, ReleaseCheck.sumsName + ".ed25519"), limit: ReleaseCheck.maxSignatureBytes)
        guard let table = ReleaseCheck.verifySums(sums, signature: signature, keyHex: keyHex) else { throw UpdateError.badSignature }
        guard let expected = table[archiveName] else { throw UpdateError.noArchive }

        let files = FileManager.default
        let root = layout.root
        let download = root.appendingPathComponent(".download-\(release.version)")
        let partial = root.appendingPathComponent(".partial-\(release.version)")
        defer {
            try? files.removeItem(at: download)
            try? files.removeItem(at: partial)
        }
        // 138-10a: The size limit applies after the download, because the archive is on disk before the check.
        let (temporary, response) = try await session.download(from: asset(release, archiveName))
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw UpdateError.badAnswer }
        try? files.removeItem(at: download)
        try files.moveItem(at: temporary, to: download)
        let size = (try files.attributesOfItem(atPath: download.path)[.size] as? NSNumber)?.intValue ?? Int.max
        guard size <= ReleaseCheck.maxArchiveBytes else { throw UpdateError.tooLarge }
        guard try ReleaseCheck.sha256Hex(of: download) == expected else { throw UpdateError.badArchive }

        try? files.removeItem(at: partial)
        try files.createDirectory(at: partial, withIntermediateDirectories: true)
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-x", "-k", download.path, partial.path]
        try ditto.run()
        ditto.waitUntilExit()
        guard ditto.terminationStatus == 0 else { throw UpdateError.badArchive }

        let unpacked = partial.appendingPathComponent(BundleLayout.bundleName)
        guard BundleLayout.hasExecutable(unpacked), BundleLayout.version(of: unpacked) == release.version else {
            throw UpdateError.badBundle
        }
        guard acceptBundle(unpacked) else { throw UpdateError.wrongTeam }

        try? files.removeItem(at: layout.next)
        try files.moveItem(at: unpacked, to: layout.next)
        try Data(release.version.utf8).write(to: layout.marker)
        return layout.next
    }
}
