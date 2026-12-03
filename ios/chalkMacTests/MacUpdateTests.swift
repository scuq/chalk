import CryptoKit
import Foundation
import Testing
import AppKit
@testable import chalkMac

/// 138-10a: Answers the requests of a test with fixed bodies, and records the URLs it was asked for.
final class ReleaseStub: URLProtocol, @unchecked Sendable {
    nonisolated(unsafe) static var bodies: [String: Data] = [:]
    nonisolated(unsafe) static var asked: [String] = []
    static let lock = NSLock()

    static func reset(_ bodies: [String: Data]) {
        lock.lock(); defer { lock.unlock() }
        self.bodies = bodies
        asked = []
    }

    static var requested: [String] {
        lock.lock(); defer { lock.unlock() }
        return asked
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let path = request.url?.absoluteString ?? ""
        Self.lock.lock()
        Self.asked.append(path)
        let body = Self.bodies[path]
        Self.lock.unlock()
        let response = HTTPURLResponse(url: request.url!, statusCode: body == nil ? 404 : 200, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body ?? Data())
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}

    static var session: URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [ReleaseStub.self]
        return URLSession(configuration: config)
    }
}

/// 138-10a: Builds fake installs and releases in a temporary folder.
struct UpdateFixture {
    let root: URL

    init() throws {
        root = FileManager.default.temporaryDirectory.appendingPathComponent("chalk-update-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }

    func remove() { try? FileManager.default.removeItem(at: root) }

    /// Writes a minimal app bundle with an executable and a version.
    @discardableResult
    static func bundle(at url: URL, version: String) throws -> URL {
        let macOS = url.appendingPathComponent("Contents/MacOS")
        try FileManager.default.createDirectory(at: macOS, withIntermediateDirectories: true)
        let exe = macOS.appendingPathComponent("chalk")
        try Data("#!/bin/sh\n".utf8).write(to: exe)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: exe.path)
        let info: NSDictionary = ["CFBundleShortVersionString": version, "CFBundleExecutable": "chalk"]
        try info.write(to: url.appendingPathComponent("Contents/Info.plist"))
        return url
    }

    /// Returns a zip of a chalk.app with version, as the release job packs it.
    func archive(version: String) throws -> Data {
        let stage = root.appendingPathComponent("stage-\(UUID().uuidString)")
        let app = try Self.bundle(at: stage.appendingPathComponent("chalk.app"), version: version)
        let zip = root.appendingPathComponent("\(UUID().uuidString).zip")
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-c", "-k", "--keepParent", app.path, zip.path]
        try ditto.run()
        ditto.waitUntilExit()
        defer { try? FileManager.default.removeItem(at: stage); try? FileManager.default.removeItem(at: zip) }
        return try Data(contentsOf: zip)
    }
}

struct UpdateVersionTests {
    @Test func newerFollowsTheNumbers() {
        #expect(UpdateVersion.isNewer(current: "0.14.1", latest: "0.15.0"))
        #expect(UpdateVersion.isNewer(current: "0.14.1", latest: "v0.14.2"))
        #expect(UpdateVersion.isNewer(current: "0.9.9", latest: "0.10.0"))
        #expect(!UpdateVersion.isNewer(current: "0.14.1", latest: "0.14.1"))
        #expect(!UpdateVersion.isNewer(current: "0.15.0", latest: "0.14.9"))
        #expect(UpdateVersion.isNewer(current: "0.15.0-rc1", latest: "0.15.0"))
        #expect(!UpdateVersion.isNewer(current: "0.14.1", latest: "garbage"))
        #expect(!UpdateVersion.isNewer(current: "0.14.1", latest: "1.2"))
    }

    @Test func aRejectedVersionIsNotOfferedAgain() {
        #expect(!UpdateVersion.shouldOffer(current: "0.14.1", latest: "0.15.0", skipped: "0.15.0"))
        #expect(UpdateVersion.shouldOffer(current: "0.14.1", latest: "0.15.1", skipped: "0.15.0"))
    }
}

struct ReleaseCheckTests {
    @Test func latestReleaseIsRead() {
        let good = Data(#"{"tag_name":"v0.15.0","html_url":"https://github.com/scuq/chalk/releases/tag/v0.15.0","draft":false,"prerelease":false}"#.utf8)
        #expect(ReleaseCheck.parseLatest(good) == ReleaseInfo(version: "0.15.0", page: URL(string: "https://github.com/scuq/chalk/releases/tag/v0.15.0")!))
        #expect(ReleaseCheck.parseLatest(Data(#"{"tag_name":"v0.15.0","html_url":"https://github.com/x","draft":true}"#.utf8)) == nil)
        #expect(ReleaseCheck.parseLatest(Data(#"{"tag_name":"v0.15.0","html_url":"https://github.com/x","prerelease":true}"#.utf8)) == nil)
        #expect(ReleaseCheck.parseLatest(Data(#"{"tag_name":"v0.15.0","html_url":"https://evil.example.org/x"}"#.utf8)) == nil)
        #expect(ReleaseCheck.parseLatest(Data(#"{"tag_name":"latest","html_url":"https://github.com/x"}"#.utf8)) == nil)
        #expect(ReleaseCheck.parseLatest(Data("not json".utf8)) == nil)
    }

    @Test func sumsTableAcceptsSha256sumOutputOnly() {
        let hash = String(repeating: "a", count: 64)
        #expect(ReleaseCheck.parseSums(Data("\(hash)  chalk-desktop-0.15.0-macos-arm64.zip\n".utf8))?["chalk-desktop-0.15.0-macos-arm64.zip"] == hash)
        #expect(ReleaseCheck.parseSums(Data("\(hash) one-space.zip\n".utf8)) == nil)
        #expect(ReleaseCheck.parseSums(Data("\(hash)  dir/file.zip\n".utf8)) == nil)
        #expect(ReleaseCheck.parseSums(Data("\(hash)  a.zip\n\(hash)  a.zip\n".utf8)) == nil)
        #expect(ReleaseCheck.parseSums(Data("\(hash.uppercased())  a.zip\n".utf8)) == nil)
    }

    @Test func archiveNamesFollowTheRelease() {
        #expect(ReleaseCheck.expectedArchive(version: "0.15.0", arch: "arm64") == "chalk-desktop-0.15.0-macos-arm64.zip")
        #expect(ReleaseCheck.expectedArchive(version: "v0.15.0", arch: "x64") == "chalk-desktop-0.15.0-macos-x64.zip")
        #expect(ReleaseCheck.expectedArchive(version: "0.15.0", arch: "ppc") == nil)
        #expect(ReleaseCheck.expectedArchive(version: "0.15.0-rc1", arch: "arm64") == nil)
    }

    // The interop vector of desktop/src/selfupdate/verify.test.ts: a signature from `openssl pkeyutl -sign -rawin`,
    // the command of the release job, with a throwaway key. It shows that CryptoKit accepts what OpenSSL signs.
    @Test func anOpensslSignatureVerifies() throws {
        let key = "526e6c81113f5273ae156883b0d1b087691f54c192f6a25e2801c6ab88d5f6f7"
        let signature = try #require(ReleaseCheck.bytes(hex: "0ea004b6be4440b26f172303679bd2adb49d517aac186f22c7f2bba453b7a7b9ea11fde5bb022176fdba8b4d76ab3a372817fa3ae3b68068de442d56a6e1f602"))
        var sums = try #require(Data(base64Encoded: "NzY3YjkxZTliYzEzOGViYjJmZGQ3YWExNDdhZGUwODVkMGMyNTc0MDRkMWFiYzgzY2U4ODYxZmM4ZjZhODhlYiAgY2hhbGstZGVza3RvcC0wLjkuMS1saW51eC1hcm02NC50YXIuZ3oKNzM4NjAyZjFkYmMxZmY0MzY3YTU2YzMyNzJkMDQ5YWE3M2EwOWQ0NDI1OTEyYzFkZjMyM2FiMzcxNjk3ZDEzNSAgY2hhbGstZGVza3RvcC0wLjkuMS13aW5kb3dzLXg2NC56aXAK"))
        let table = try #require(ReleaseCheck.verifySums(sums, signature: signature, keyHex: key))
        #expect(table["chalk-desktop-0.9.1-linux-arm64.tar.gz"] == "767b91e9bc138ebb2fdd7aa147ade085d0c257404d1abc83ce8861fc8f6a88eb")
        sums[0] ^= 1
        #expect(ReleaseCheck.verifySums(sums, signature: signature, keyHex: key) == nil)
        #expect(ReleaseCheck.verifySums(sums, signature: signature.prefix(63), keyHex: key) == nil)
        #expect(ReleaseCheck.verifySums(sums, signature: signature, keyHex: ReleaseCheck.releaseKeyHex) == nil)
    }

    // The pinned key verifies a table that the real release key signed (the vector of verify.test.ts).
    @Test func thePinnedKeyMatchesTheReleaseKey() throws {
        let signature = try #require(ReleaseCheck.bytes(hex: "02aab25b7dcfa6dc2c2b3a173efb5d7dfc37d62a73470bf4d72a90170495b43bbfd29ea4343ca60dbf8254842bc0bae5dc6a46ddd3e55a91fa4fac63adbaf20f"))
        let sums = try #require(Data(base64Encoded: "ODVhNThkZTJjZTlkY2E4YjBmODcyYzMyNWZmNjg0N2E1M2NiYmZmYzE1MjljZTA1MTZiNjNkNWY4YmRjMGUwYiAgY2hhbGstZGVza3RvcC0wLjAuMC1saW51eC14NjQudGFyLmd6Cg=="))
        #expect(ReleaseCheck.verifySums(sums, signature: signature, keyHex: ReleaseCheck.releaseKeyHex)?.count == 1)
    }
}

struct BundleLayoutTests {
    @Test func activateAndRollBack() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let layout = BundleLayout(root: fixture.root)
        try UpdateFixture.bundle(at: layout.live, version: "0.14.1")
        try UpdateFixture.bundle(at: layout.next, version: "0.15.0")
        try Data("0.15.0\n".utf8).write(to: layout.marker)
        #expect(layout.prepared(current: "0.14.1") == "0.15.0")
        #expect(layout.prepared(current: "0.15.0") == nil)

        try layout.activate()
        #expect(BundleLayout.version(of: layout.live) == "0.15.0")
        #expect(BundleLayout.version(of: layout.old) == "0.14.1")
        #expect(!FileManager.default.fileExists(atPath: layout.next.path))
        #expect(!FileManager.default.fileExists(atPath: layout.marker.path))
        #expect(layout.hasPrevious)

        try layout.rollback()
        #expect(BundleLayout.version(of: layout.live) == "0.14.1")
        #expect(BundleLayout.version(of: layout.rejected) == "0.15.0")
        #expect(!layout.hasPrevious)
        #expect(throws: UpdateError.noPreviousVersion) { try layout.rollback() }
        #expect(throws: UpdateError.nothingPrepared) { try layout.activate() }
    }

    @Test func cleanupRemovesLeftoversAndKeepsThePreviousVersion() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let layout = BundleLayout(root: fixture.root)
        try UpdateFixture.bundle(at: layout.live, version: "0.15.0")
        try UpdateFixture.bundle(at: layout.old, version: "0.14.1")
        try UpdateFixture.bundle(at: layout.rejected, version: "0.15.1")
        try UpdateFixture.bundle(at: layout.next, version: "0.14.9")
        try Data("0.14.9".utf8).write(to: layout.marker)
        try FileManager.default.createDirectory(at: fixture.root.appendingPathComponent(".partial-0.15.2"), withIntermediateDirectories: true)
        try Data().write(to: fixture.root.appendingPathComponent(".download-0.15.2"))

        layout.cleanup(current: "0.15.0")
        let left = Set(try FileManager.default.contentsOfDirectory(atPath: fixture.root.path))
        #expect(left == ["chalk.app", "chalk.app.old"])
    }
}

struct MacUpdaterTests {
    private let release = ReleaseInfo(version: "0.15.0", page: URL(string: "https://github.com/scuq/chalk/releases/tag/v0.15.0")!)
    private let base = "https://github.com/scuq/chalk/releases/download/v0.15.0/"

    /// A release signed with a fresh key. tamper changes the archive after the table was made.
    private func publish(_ fixture: UpdateFixture, key: Curve25519.Signing.PrivateKey, archiveVersion: String = "0.15.0",
                         tamper: Bool = false, badSignature: Bool = false) throws {
        var zip = try fixture.archive(version: archiveVersion)
        let name = "chalk-desktop-0.15.0-macos-arm64.zip"
        let hash = SHA256.hash(data: zip).map { String(format: "%02x", $0) }.joined()
        let sums = Data("\(hash)  \(name)\n".utf8)
        var signature = try key.signature(for: sums)
        if badSignature { signature[0] ^= 1 }
        if tamper { zip.append(0) }
        ReleaseStub.reset([
            base + "SHA256SUMS.desktop": sums,
            base + "SHA256SUMS.desktop.ed25519": signature,
            base + name: zip,
        ])
    }

    private func updater(_ fixture: UpdateFixture, key: Curve25519.Signing.PrivateKey, accept: Bool = true) throws -> MacUpdater {
        let live = try UpdateFixture.bundle(at: fixture.root.appendingPathComponent("chalk.app"), version: "0.14.1")
        let hex = key.publicKey.rawRepresentation.map { String(format: "%02x", $0) }.joined()
        return MacUpdater(bundle: live, version: "0.14.1", session: ReleaseStub.session, keyHex: hex, arch: "arm64",
                          acceptBundle: { _ in accept })
    }

    @Test(.serialized, arguments: [0, 1, 2, 3, 4])
    func prepare(_ scenario: Int) async throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let key = Curve25519.Signing.PrivateKey()
        let updater = try updater(fixture, key: key, accept: scenario != 3)
        switch scenario {
        case 0:
            // A good release ends as chalk.app.next with its marker, and the downloads are gone.
            try publish(fixture, key: key)
            let next = try await updater.prepare(release)
            #expect(BundleLayout.version(of: next) == "0.15.0")
            #expect(updater.layout.prepared(current: "0.14.1") == "0.15.0")
            let left = Set(try FileManager.default.contentsOfDirectory(atPath: fixture.root.path))
            #expect(left == ["chalk.app", "chalk.app.next", ".chalk-next"])
        case 1:
            // A bad signature stops before the archive is downloaded.
            try publish(fixture, key: key, badSignature: true)
            await #expect(throws: UpdateError.badSignature) { try await updater.prepare(release) }
            #expect(!ReleaseStub.requested.contains { $0.hasSuffix(".zip") })
        case 2:
            // A changed archive does not match the table.
            try publish(fixture, key: key, tamper: true)
            await #expect(throws: UpdateError.badArchive) { try await updater.prepare(release) }
        case 3:
            // A bundle from another team is refused.
            try publish(fixture, key: key)
            await #expect(throws: UpdateError.wrongTeam) { try await updater.prepare(release) }
        default:
            // An archive with another version inside is refused.
            try publish(fixture, key: key, archiveVersion: "0.13.0")
            await #expect(throws: UpdateError.badBundle) { try await updater.prepare(release) }
        }
        if scenario != 0 {
            #expect(!FileManager.default.fileExists(atPath: updater.layout.next.path))
            let left = Set(try FileManager.default.contentsOfDirectory(atPath: fixture.root.path))
            #expect(left == ["chalk.app"])
        }
    }

    @Test func aBundleWithAnotherNameDoesNotUpdate() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let app = try UpdateFixture.bundle(at: fixture.root.appendingPathComponent("chalkMac.app"), version: "0.14.1")
        let updater = MacUpdater(bundle: app, version: "0.14.1", session: ReleaseStub.session, keyHex: ReleaseCheck.releaseKeyHex,
                                 arch: "arm64", acceptBundle: { _ in true })
        #expect(updater.refusal() == .notInstalled)
    }
}

struct SigningCheckTests {
    // FileMerge comes with Xcode on every Mac that builds chalk. It is small, and its signature is anchored at Apple with a team.
    @Test func theTeamOfASignedAppIsChecked() throws {
        let app = URL(fileURLWithPath: "/Applications/Xcode.app/Contents/Applications/FileMerge.app")
        // 138-10a: A Mac without Xcode skips this test.
        guard FileManager.default.fileExists(atPath: app.path) else { return }
        let team = try #require(SigningCheck.teamID(of: app))
        #expect(SigningCheck.signed(app, byTeam: team))
        #expect(!SigningCheck.signed(app, byTeam: "ABCDE12345"))
        // A team string with quotes must not change the requirement. The check does not put the team into a requirement.
        #expect(!SigningCheck.signed(app, byTeam: "a\" or true"))
    }

    // The test host has an ad-hoc signature, so `MacUpdater.forRunningApp` refuses it with `noTeam`.
    @Test func anAdHocTestHostHasNoTeam() {
        #expect(SigningCheck.teamID() == nil)
    }
}

struct UpdateDecisionTests {
    private let release = ReleaseInfo(version: "0.15.0", page: URL(string: "https://github.com/scuq/chalk/releases/tag/v0.15.0")!)

    @Test func aNewReleaseIsPreparedAndAnnouncedOnce() {
        #expect(UpdateDecision.decide(current: "0.14.1", latest: release, skipped: nil, notified: nil,
                                      canSelfUpdate: true, manual: false) == .prepare(announce: true))
        #expect(UpdateDecision.decide(current: "0.14.1", latest: release, skipped: nil, notified: "0.15.0",
                                      canSelfUpdate: true, manual: false) == .prepare(announce: false))
        #expect(UpdateDecision.decide(current: "0.14.1", latest: release, skipped: nil, notified: "0.15.0",
                                      canSelfUpdate: true, manual: true) == .prepare(announce: true))
    }

    @Test func aFolderWithoutWriteAccessGetsTheDownload() {
        #expect(UpdateDecision.decide(current: "0.14.1", latest: release, skipped: nil, notified: nil,
                                      canSelfUpdate: false, manual: false) == .offerDownload(announce: true))
    }

    @Test func nothingNewMeansNothingUnlessAsked() {
        #expect(UpdateDecision.decide(current: "0.15.0", latest: release, skipped: nil, notified: nil,
                                      canSelfUpdate: true, manual: false) == UpdateDecision.none)
        #expect(UpdateDecision.decide(current: "0.15.0", latest: release, skipped: nil, notified: nil,
                                      canSelfUpdate: true, manual: true) == .upToDate)
        #expect(UpdateDecision.decide(current: "0.14.1", latest: nil, skipped: nil, notified: nil,
                                      canSelfUpdate: true, manual: true) == .upToDate)
        #expect(UpdateDecision.decide(current: "0.14.1", latest: release, skipped: "0.15.0", notified: nil,
                                      canSelfUpdate: true, manual: true) == .upToDate)
    }
}

@MainActor
struct UpdateMenuTests {
    @Test func theChalkMenuHasTheUpdateEntry() {
        let app = NSApp.mainMenu?.items.first?.submenu?.items.map(\.title) ?? []
        #expect(app.contains("Check for Updates…"), "chalk menu: \(app)")
    }

    @Test func theTestHostDoesNotCheck() {
        #expect(!MacUpdateController.shared.enabled)
    }
}

@MainActor
struct ElectronMigrationTests {
    private func norm(_ s: String) -> String { ServerAddress.normalize(s)!.absoluteString }

    private let config = Data(#"""
        {"servers":[{"url":"https://a.example.org"},{"url":"http://plain.example.org"},{"url":"https://b.example.org/"},{"url":"https://a.example.org"}],
         "last":"https://b.example.org","closeToTray":true,"bounds":{"width":1280,"height":820}}
        """#.utf8)

    @Test func serversComeLastFirstAndChecked() {
        let urls = ElectronMigration.servers(fromConfig: config).map(\.absoluteString)
        #expect(urls == [norm("https://b.example.org"), norm("https://a.example.org")])
        #expect(ElectronMigration.servers(fromConfig: Data("not json".utf8)).isEmpty)
    }

    @Test func theImportRunsOnceAndOnlyIntoAnEmptyList() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let file = fixture.root.appendingPathComponent("desktop.json")
        try config.write(to: file)

        let fresh = MemorySettings()
        #expect(ElectronMigration.importServers(into: fresh, config: file))
        #expect(ServerList.load(fresh).servers.map(\.absoluteString) == [norm("https://b.example.org"), norm("https://a.example.org")])
        #expect(!ElectronMigration.importServers(into: fresh, config: file))

        let used = MemorySettings()
        ServerList([URL(string: "https://own.example.org")!]).save(used)
        #expect(!ElectronMigration.importServers(into: used, config: file))
        #expect(ServerList.load(used).servers.map(\.absoluteString) == [norm("https://own.example.org")])

        let missing = MemorySettings()
        #expect(!ElectronMigration.importServers(into: missing, config: fixture.root.appendingPathComponent("none.json")))
    }

    @Test func aRollbackToElectronSkipsTheNativeVersionAndKeepsTheRest() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let file = fixture.root.appendingPathComponent("chalk-desktop/desktop.json")
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try config.write(to: file)
        try ElectronMigration.skip("0.15.0", config: file)
        let object = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        #expect(object["skippedVersion"] as? String == "0.15.0")
        #expect(object["notifiedVersion"] as? String == "0.15.0")
        #expect(object["last"] as? String == "https://b.example.org")
        #expect((object["servers"] as? [Any])?.count == 4)
    }

    @Test func theElectronBundleIsRecognized() throws {
        let fixture = try UpdateFixture(); defer { fixture.remove() }
        let electron = try UpdateFixture.bundle(at: fixture.root.appendingPathComponent("chalk.app.old"), version: "0.12.4")
        let plist = electron.appendingPathComponent("Contents/Info.plist")
        let info = try #require(NSMutableDictionary(contentsOf: plist))
        info["CFBundleIdentifier"] = "org.chalk.desktop"
        try info.write(to: plist)
        #expect(ElectronMigration.isElectron(electron))
        let native = try UpdateFixture.bundle(at: fixture.root.appendingPathComponent("chalk.app"), version: "0.15.0")
        #expect(!ElectronMigration.isElectron(native))
    }
}
