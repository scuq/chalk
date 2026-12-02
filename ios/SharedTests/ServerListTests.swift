import Foundation
import Testing
#if os(iOS)
@testable import chalk
#else
@testable import chalkMac
#endif

@MainActor
struct ServerListTests {
    private let a = URL(string: "https://a.example.org/")!
    private let b = URL(string: "https://b.example.org:8443/")!
    private let c = URL(string: "https://c.example.org/")!

    private func freshDefaults() -> UserDefaults {
        let name = "chalk-tests-\(UUID().uuidString)"
        let d = UserDefaults(suiteName: name)!
        d.removePersistentDomain(forName: name)
        return d
    }

    @Test func rememberPutsTheServerFirstWithoutDuplicates() {
        var list = ServerList()
        list.remember(a)
        list.remember(b)
        list.remember(a)
        #expect(list.servers == [a, b])
    }

    @Test func rememberNormalizesAndRejectsBadAddresses() {
        var list = ServerList()
        list.remember(URL(string: "https://A.Example.ORG:443/path?x=1")!)
        list.remember(URL(string: "http://plain.example.org/")!)
        #expect(list.servers == [a])
    }

    @Test func listKeepsAtMostMaxCount() {
        var list = ServerList()
        for n in 0..<(ServerList.maxCount + 5) {
            list.remember(URL(string: "https://s\(n).example.org/")!)
        }
        #expect(list.servers.count == ServerList.maxCount)
        #expect(list.servers.first == URL(string: "https://s\(ServerList.maxCount + 4).example.org/")!)
    }

    @Test func forgetRemovesTheServer() {
        var list = ServerList([a, b, c])
        list.forget(b)
        #expect(list.servers == [a, c])
    }

    @Test func startServerOnlyForExactlyOneServer() {
        #expect(ServerList().startServer == nil)
        #expect(ServerList([a]).startServer == a)
        #expect(ServerList([a, b]).startServer == nil)
    }

    @Test func loadMovesTheSingleServerOfPhase136IntoTheList() {
        let d = freshDefaults()
        d.set(b, forKey: ServerList.legacyKey)
        d.set(true, forKey: ServerList.legacyToggleKey)
        let list = ServerList.load(d)
        #expect(list.servers == [b])
        #expect(d.object(forKey: ServerList.legacyKey) == nil)
        #expect(d.object(forKey: ServerList.legacyToggleKey) == nil)
        #expect(d.stringArray(forKey: ServerList.listKey) == [b.absoluteString])
    }

    @Test func saveAndLoadKeepTheOrder() {
        let d = freshDefaults()
        ServerList([c, a, b]).save(d)
        #expect(ServerList.load(d).servers == [c, a, b])
    }

    @Test func modelOpensTheOnlyServerAtStart() {
        let d = freshDefaults()
        ServerList([a]).save(d)
        #expect(AppModel(defaults: d).server == a)
        ServerList([a, b]).save(d)
        #expect(AppModel(defaults: d).server == nil)
    }

    @Test func modelOpenAndChooseServer() {
        let model = AppModel(defaults: freshDefaults())
        model.open(b)
        #expect(model.server == b)
        model.chooseServer()
        #expect(model.server == nil)
        #expect(model.servers.servers == [b])
    }

    @Test func shellRequestParsesOnlyKnownOps() {
        #expect(ShellRequest(["op": "switchServer"]) == .switchServer)
        #expect(ShellRequest(["op": "other"]) == nil)
        #expect(ShellRequest("switchServer") == nil)
    }
}
