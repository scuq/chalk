import Foundation
import Testing
@testable import chalk

@MainActor
struct CallRulesTests {
    @Test func constantsMatchThePage() {
        #expect(CallProtocol.version == 1)
        #expect(CallProtocol.handlerName == "chalkCall")
        #expect(CallProtocol.eventName == "chalk-ios-call")
    }

    @Test func simpleRequests() {
        #expect(CallRequest(["op": "hello"]) == .hello)
        #expect(CallRequest(["op": "start", "muted": true]) == .start(muted: true))
        #expect(CallRequest(["op": "stop"]) == .stop)
        #expect(CallRequest(["op": "muted", "muted": false]) == .muted(false))
        #expect(CallRequest(["op": "deafened", "deafened": true]) == .deafened(true))
        #expect(CallRequest(["op": "close", "key": "u:d"]) == .close(key: "u:d"))
        #expect(CallRequest(["op": "speaker", "on": false]) == .speaker(false))
        #expect(CallRequest(["op": "speaker"]) == nil)
    }

    @Test func peerCarriesTheIceServers() {
        let body: [String: Any] = ["op": "peer", "key": "u:d", "relay": true,
                                   "iceServers": [["urls": ["stun:s"]], ["urls": ["turn:t"], "username": "n", "credential": "c"]]]
        #expect(CallRequest(body) == .peer(key: "u:d", iceServers: [
            IceServerSpec(urls: ["stun:s"]),
            IceServerSpec(urls: ["turn:t"], username: "n", credential: "c"),
        ], relay: true))
        #expect(CallRequest(["op": "peer", "key": "u:d", "relay": true, "iceServers": [["urls": []]]]) == nil)
        #expect(CallRequest(["op": "peer", "key": "u:d", "iceServers": []]) == nil)
    }

    @Test func descriptionsAndCandidates() {
        #expect(CallRequest(["op": "local", "key": "k", "type": "offer", "sdp": "v=0"]) == .local(key: "k", kind: .offer, sdp: "v=0"))
        #expect(CallRequest(["op": "remote", "key": "k", "type": "answer", "sdp": "v=0"]) == .remote(key: "k", kind: .answer, sdp: "v=0"))
        #expect(CallRequest(["op": "remote", "key": "k", "type": "pranswer", "sdp": "v=0"]) == nil)
        #expect(CallRequest(["op": "candidate", "key": "k", "candidate": NSNull()]) == .candidate(key: "k", candidate: nil))
        #expect(CallRequest(["op": "candidate", "key": "k", "candidate": ["candidate": "c", "sdpMid": "0", "sdpMLineIndex": 1]])
            == .candidate(key: "k", candidate: CandidateSpec(candidate: "c", sdpMid: "0", sdpMLineIndex: 1)))
        #expect(CallRequest(["op": "candidate", "key": "k", "candidate": ["sdpMid": "0"]]) == nil)
    }

    @Test func badKeysAndUnknownOpsAreRefused() {
        #expect(CallRequest(["op": "offer"]) == nil)
        #expect(CallRequest(["op": "offer", "key": ""]) == nil)
        #expect(CallRequest(["op": "offer", "key": String(repeating: "x", count: 201)]) == nil)
        #expect(CallRequest(["op": "start"]) == nil)
        #expect(CallRequest(["op": "rm -rf"]) == nil)
        #expect(CallRequest("hello") == nil)
    }

    @Test func eventsHaveThePageShape() {
        let ice = CallEvent.ice(key: "k", candidate: CandidateSpec(candidate: "c", sdpMid: nil, sdpMLineIndex: 0))
        #expect(ice["type"] as? String == "ice")
        #expect((ice["candidate"] as? [String: Any])?["sdpMid"] is NSNull)
        #expect(CallEvent.ice(key: "k", candidate: nil)["candidate"] is NSNull)
        let levels = CallEvent.levels(["a": 2, "b": -1, "c": 0.5])["levels"] as? [String: Double]
        #expect(levels == ["a": 1, "b": 0, "c": 0.5])
        #expect(CallEvent.route("receiver")["output"] as? String == "receiver")
    }
}
