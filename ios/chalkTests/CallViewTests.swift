import Foundation
import Testing
import UIKit
import WebKit
@testable import chalk

/// Tests of the call screen (140-5a): the parser, the requests, the actions, and the leave fallback.
@MainActor
struct CallViewTests {
    /// Returns a good description as a json string. The keys in `changes` replace the keys of the base.
    static func json(_ changes: [String: Any] = [:]) -> String {
        var m: [String: Any] = [
            "v": 1, "room": "r", "title": "lounge", "joinedAt": 1000, "mode": "audio", "columns": 1, "rows": 1,
            "stage": [["key": "me:a", "name": "you", "letter": "Y", "face": "", "badge": "", "speaking": true, "self": true, "video": false]],
            "strip": [], "corner": NSNull(), "lobby": ["people": "", "join": "join", "canJoin": true, "notes": []],
            "error": "", "chatUnread": false,
            "controls": [["id": "leave", "label": "leave", "look": "leave", "pressed": false]], "person": NSNull(),
            "theme": ["bg": "#000000", "elev": "#111111", "fg": "#ffffff", "dim": "#aaaaaa", "bright": "#ffffff", "deco": "#333333",
                      "border": "#222222", "accent": "#00ff00", "warn": "#ffaa00", "error": "#ff0000", "unread": "#00ff00",
                      "font": "mono", "scale": 1, "dark": true],
        ]
        m.merge(changes) { $1 }
        return String(decoding: try! JSONSerialization.data(withJSONObject: m), as: UTF8.self)
    }

    @Test func namesMatchThePage() {
        #expect(CallViewBridge.name == "chalkCallView")
        #expect(CallUIAction.eventName == "chalk-ios-call-ui")
        #expect(CallViewModel.version == 1)
    }

    @Test func aGoodDescriptionIsRead() throws {
        let m = try #require(CallViewModel.parse(Self.json()))
        #expect(m.stage.first?.isSelf == true)
        #expect(m.corner == nil && m.person == nil)
    }

    @Test func aBadDescriptionIsRefused() {
        let tile = ["key": "k", "name": "", "letter": "", "face": "", "badge": "", "speaking": false, "self": false, "video": false] as [String: Any]
        let bad: [[String: Any]] = [["v": 2], ["mode": "x"], ["columns": 9], ["rows": -1], ["stage": [tile, tile]],
                                    ["stage": [tile], "strip": [tile]], ["theme": ["bg": "red"]], ["title": 1],
                                    ["title": String(repeating: "a", count: CallViewModel.maxBytes)]]
        for changes in bad { #expect(CallViewModel.parse(Self.json(changes)) == nil) }
        #expect(CallViewModel.parse("") == nil)
    }

    @Test func requests() {
        #expect(CallViewRequest(["op": "hide"]) == .hide)
        #expect(CallViewRequest(["op": "show", "model": Self.json()]) != nil)
        #expect(CallViewRequest(["op": "show", "model": ["v": 1]]) == nil)
        #expect(CallViewRequest(["op": "face", "id": "a", "jpeg": "AAAA"]) == .face(id: "a", jpeg: Data([0, 0, 0])))
        #expect(CallViewRequest(["op": "face", "id": "", "jpeg": "AAAA"]) == nil)
        #expect(CallViewRequest(["op": "face", "id": "a", "jpeg": "!"]) == nil)
        #expect(CallViewRequest(["op": "face", "id": "a", "jpeg": String(repeating: "A", count: CallViewRequest.maxFaceBytes + 4)]) == nil)
        #expect(CallViewRequest(["op": "other"]) == nil)
        #expect(CallViewRequest("hide") == nil)
    }

    @Test func colorsAndTime() throws {
        let c = try #require(CallTheme.rgb("#ff0080"))
        #expect(c.0 == 1 && c.1 == 0 && abs(c.2 - 128.0 / 255) < 0.001)
        for bad in ["#fff", "ff0080ff", "#gg0000", ""] { #expect(CallTheme.rgb(bad) == nil) }
        let at = { (s: Double) in CallViewModel.duration(from: 1000, now: Date(timeIntervalSince1970: s)) }
        #expect([at(0), at(246), at(3846)] == ["00:00", "04:05", "1:04:05"])
        #expect(CallViewModel.duration(from: 0, now: .now).isEmpty)
    }

    @Test func actionsMatchThePage() {
        let names = [CallUIAction.close, .chat, .settings, .join, .personClose, .personMute, .personLarge].map { $0.detail["action"] as? String }
        #expect(names == ["close", "chat", "settings", "join", "person-close", "person-mute", "person-large"])
        #expect(CallUIAction.control("mute").detail["id"] as? String == "mute")
        #expect(CallUIAction.tileDouble("k").detail["key"] as? String == "k")
        #expect(CallUIAction.volume(3).detail["value"] as? Double == 2)
    }

    // The test waits for the 3 s of the fallback, so it is slow.
    @Test func leaveStopsTheCallWhenThePageDoesNotAnswer() async throws {
        let state = CallScreenState()
        var stopped = 0
        state.stopCall = { stopped += 1 }
        state.handle(.show(try #require(CallViewModel.parse(Self.json()))))
        state.send(.control("leave"))
        #expect(state.model != nil)
        try await Task.sleep(for: .seconds(CallScreenState.leaveSeconds + 0.6))
        #expect(stopped == 1 && state.model == nil)
    }

    @Test func leaveStopsNothingWhenThePageHidesTheScreen() async throws {
        let state = CallScreenState()
        var stopped = 0
        state.stopCall = { stopped += 1 }
        state.handle(.show(try #require(CallViewModel.parse(Self.json()))))
        state.send(.control("leave"))
        state.handle(.hide)
        try await Task.sleep(for: .seconds(CallScreenState.leaveSeconds + 0.6))
        #expect(stopped == 0)
    }

    @Test func resetForgetsThePage() throws {
        let state = CallScreenState()
        let jpeg = UIGraphicsImageRenderer(size: CGSize(width: 4, height: 4)).jpegData(withCompressionQuality: 1) { _ in }
        state.handle(.face(id: "a", jpeg: jpeg))
        state.handle(.show(try #require(CallViewModel.parse(Self.json()))))
        #expect(state.faces["a"] != nil)
        state.reset()
        #expect(state.model == nil && state.faces.isEmpty)
    }

    @Test func aTileCanNameItsVideo() throws {
        let tile = ["key": "k", "name": "", "letter": "", "face": "", "badge": "", "speaking": false, "self": false, "video": true] as [String: Any]
        #expect(try #require(CallViewModel.parse(Self.json(["stage": [tile]]))).stage[0].source == nil)
        let with = tile.merging(["source": "u:d|s"]) { $1 }
        #expect(try #require(CallViewModel.parse(Self.json(["stage": [with]]))).stage[0].source == "u:d|s")
        #expect(VideoSource.name(key: "u:d", stream: "s") == "u:d|s")
    }

    @Test func theOwnCameraAndTheFlip() throws {
        #expect(CallUIAction.flip.detail["action"] as? String == "flip")
        #expect(VideoSource.own == "self")
        #expect(try #require(CallViewModel.parse(Self.json())).canFlip == nil)
        #expect(try #require(CallViewModel.parse(Self.json(["canFlip": true]))).canFlip == true)
        let tile = ["key": "k", "name": "", "letter": "", "face": "", "badge": "", "speaking": false, "self": true, "video": true, "mirror": true] as [String: Any]
        #expect(try #require(CallViewModel.parse(Self.json(["stage": [tile]]))).stage[0].mirror == true)
    }
}
