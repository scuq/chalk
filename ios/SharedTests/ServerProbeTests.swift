import Foundation
import Testing
#if os(iOS)
@testable import chalk
#else
@testable import chalkMac
#endif

@MainActor
struct ServerProbeTests {
    private let a = URL(string: "https://a.example.org/")!
    private let b = URL(string: "https://b.example.org:8443/")!
    private let good = Data(#"{"rp_id":"a.example.org","rp_name":"chalk","open_registration":false,"dev_mode":false}"#.utf8)

    private func freshDefaults() -> UserDefaults {
        let name = "chalk-tests-\(UUID().uuidString)"
        let d = UserDefaults(suiteName: name)!
        d.removePersistentDomain(forName: name)
        return d
    }

    private func answer(_ status: Int, _ body: String = "", location: String? = nil) -> ServerAnswer {
        ServerProbe.classify(status: status, location: location, body: Data(body.utf8), from: a)
    }

    @Test func chalkAnswerIsAccepted() {
        #expect(ServerProbe.classify(status: 200, location: nil, body: good, from: a) == .chalk)
    }

    @Test(arguments: ["", "<!doctype html>", "{}", "[]", "ok\n", #"{"rp_id":"x"}"#,
                      #"{"rp_id":"","open_registration":true}"#, #"{"rp_id":"x","open_registration":"yes"}"#])
    func otherBodiesAreNotChalk(body: String) {
        #expect(answer(200, body) == .notChalk)
    }

    @Test func tooLargeBodyIsNotChalk() {
        let body = good + Data(repeating: 0x20, count: ServerProbe.maxBytes)
        #expect(ServerProbe.classify(status: 200, location: nil, body: body, from: a) == .notChalk)
    }

    @Test func statusDecidesWithoutABody() {
        #expect(answer(404) == .notChalk)
        for status in [401, 403, 429, 500, 502, 503] { #expect(answer(status) == .unavailable) }
    }

    @Test func redirectNamesTheOtherHost() {
        #expect(answer(301, location: "https://b.example.org:8443/x") == .redirected("b.example.org:8443"))
        #expect(answer(302, location: "/login") == .notChalk)
        #expect(answer(302) == .notChalk)
    }

    @Test func pageProblemKeepsChalkPages() {
        let deep = URL(string: "https://a.example.org/x")!
        #expect(ServerProbe.pageProblem(status: 200, url: a, server: a) == nil)
        #expect(ServerProbe.pageProblem(status: 404, url: deep, server: a) == nil)
        #expect(ServerProbe.pageProblem(status: 404, url: a, server: a) == .notChalk)
        #expect(ServerProbe.pageProblem(status: 503, url: deep, server: a) == .unavailable)
        #expect(ServerProbe.pageProblem(status: 200, url: b, server: a) == .redirected("b.example.org:8443"))
    }

    @Test(arguments: [ServerAnswer.notChalk, .redirected("x"), .unavailable, .unreachable("x")])
    func rejectedAddressIsNotSaved(answer: ServerAnswer) async {
        let d = freshDefaults()
        let model = AppModel(defaults: d, ask: { _ in answer })
        await model.connect("a.example.org")
        #expect(model.server == nil)
        #expect(model.servers.servers.isEmpty)
        #expect(ServerList.load(d).servers.isEmpty)
        #expect(model.message == answer.message("a.example.org"))
        #expect(!model.checking)
    }

    @Test func chalkAddressIsSavedAndOpened() async {
        let d = freshDefaults()
        let model = AppModel(defaults: d, ask: { _ in .chalk })
        await model.connect("a.example.org")
        #expect(model.server == a)
        #expect(ServerList.load(d).servers == [a])
    }

    @Test func invalidAddressIsNotAsked() async {
        var asked = false
        let model = AppModel(defaults: freshDefaults(), ask: { _ in asked = true; return .chalk })
        await model.connect("http://a.example.org")
        #expect(!asked)
        #expect(model.message != nil)
    }

    @Test func lateAnswerDoesNotReplaceAnOpenedServer() async {
        var model: AppModel!
        model = AppModel(defaults: freshDefaults(), ask: { _ in model.open(self.b); return .chalk })
        await model.connect("a.example.org")
        #expect(model.server == b)
        #expect(model.servers.servers == [b])
        #expect(!model.checking)
    }

    @Test func onlyADefiniteAnswerLeavesASavedServer() async {
        let d = freshDefaults()
        ServerList([a]).save(d)
        for answer in [ServerAnswer.chalk, .redirected("x"), .unavailable, .unreachable("x")] {
            let model = AppModel(defaults: d, ask: { _ in answer })
            await model.verify(a)
            #expect(model.server == a)
        }
        let model = AppModel(defaults: d, ask: { _ in .notChalk })
        await model.verify(a)
        #expect(model.server == nil)
        #expect(model.servers.servers == [a])
        #expect(model.message == ServerAnswer.notChalk.message("a.example.org"))
    }

    @Test func lateCheckDoesNotCloseAnotherServer() async {
        var model: AppModel!
        model = AppModel(defaults: freshDefaults(), ask: { _ in model.open(self.b); return .notChalk })
        model.open(a)
        await model.verify(a)
        #expect(model.server == b)
    }

    @Test func refusedPageKeepsTheServer() {
        let model = AppModel(defaults: freshDefaults(), ask: { _ in .chalk })
        model.open(a)
        model.pageRefused(.unavailable)
        #expect(model.server == nil)
        #expect(model.servers.servers == [a])
    }
}
