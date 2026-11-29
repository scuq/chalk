import Testing
@testable import chalk

// The cases of web/src/voice/vad.test.ts, in seconds.
@MainActor
struct MicGateTests {
    let vad = MicConfig(mode: .vad, open: 0.2, close: 0.08, hold: 0.3)
    let open = MicGate(open: true, holdUntil: 1)

    func config(_ mode: MicMode) -> MicConfig { var c = vad; c.mode = mode; return c }

    @Test func continuousIsAlwaysOpen() {
        for level in [0, 0.5, 1.0] { for held in [true, false] {
            #expect(MicGate.closed.next(config(.continuous), level: level, held: held, now: 0).open)
        } }
    }

    @Test func pushToTalkOpensOnlyWhileHeld() {
        let c = config(.ptt)
        #expect(MicGate.closed.next(c, level: 0, held: true, now: 0).open)
        #expect(!MicGate.closed.next(c, level: 0.9, held: false, now: 0).open)
    }

    @Test func pushToTalkKeepsTheTail() {
        let c = config(.ptt)
        let g = MicGate.closed.next(c, level: 0.5, held: true, now: 1)
        #expect(g.holdUntil == 1.3)
        #expect(g.next(c, level: 0.5, held: false, now: 1.2).open)
        #expect(!g.next(c, level: 0.5, held: false, now: 1.4).open)
    }

    @Test func pushToMuteMutesAtOnce() {
        let c = config(.ptm)
        #expect(MicGate.closed.next(c, level: 0.5, held: false, now: 0).open)
        #expect(open.next(c, level: 0.5, held: true, now: 0) == .closed)
    }

    @Test func speechOpensAndSilenceCloses() {
        let g = MicGate.closed.next(vad, level: 0.25, held: false, now: 0.5)
        #expect(g == MicGate(open: true, holdUntil: 0.8))
        #expect(MicGate.closed.next(vad, level: 0.02, held: false, now: 0) == .closed)
        let tail = MicGate.closed.next(vad, level: 0.5, held: false, now: 1)
        #expect(tail.next(vad, level: 0.01, held: false, now: 1.2).open)
        #expect(!tail.next(vad, level: 0.01, held: false, now: 1.4).open)
    }

    @Test func theMiddleKeepsTheStateAndDoesNotExtendTheHold() {
        #expect(open.next(vad, level: 0.12, held: false, now: 5).open)
        #expect(!MicGate.closed.next(vad, level: 0.12, held: false, now: 5).open)
        let g = MicGate(open: true, holdUntil: 1.3).next(vad, level: 0.12, held: false, now: 1.2)
        #expect(g.holdUntil == 1.3)
        #expect(!g.next(vad, level: 0.05, held: false, now: 1.4).open)
    }

    @Test func theEdgesOfTheSettings() {
        var c = vad
        c.hold = 0
        let g = MicGate.closed.next(c, level: 0.5, held: false, now: 1)
        #expect(!g.next(c, level: 0.01, held: false, now: 1).open)
        c = vad
        c.close = 0.2
        #expect(MicGate.closed.next(c, level: 0.2, held: false, now: 0).open)
        #expect(!MicGate.closed.next(c, level: 0.19, held: false, now: 0).open)
    }

    @Test func thePeakBecomesALevel() {
        #expect(MicGate.level(peak: 0.4) == 0.2)
        #expect(MicGate.level(peak: 9) == 1)
        #expect(MicGate.level(peak: -1) == 0)
        #expect(MicGate.level(peak: .nan) == 0)
    }

    @Test func theRequestsAreChecked() {
        func mic(_ change: [String: Any]) -> CallRequest? {
            CallRequest(["op": "mic", "mode": "vad", "open": 0.3, "close": 0.1, "hold": 250.0].merging(change) { $1 })
        }
        #expect(mic([:]) == .mic(MicConfig(mode: .vad, open: 0.3, close: 0.1, hold: 0.25)))
        // A close level above the open level would never close.
        #expect(mic(["close": 0.9]) == .mic(MicConfig(mode: .vad, open: 0.3, close: 0.3, hold: 0.25)))
        #expect(mic(["hold": 1e9]) == .mic(MicConfig(mode: .vad, open: 0.3, close: 0.1, hold: 2)))
        #expect(mic(["mode": "loud"]) == nil)
        #expect(mic(["open": "x"]) == nil)
        #expect(mic(["open": Double.nan]) == nil)
        #expect(CallRequest(["op": "key", "held": true]) == .key(held: true))
        #expect(CallRequest(["op": "key"]) == nil)
        #expect(CallRequest(["op": "meter", "on": true]) == .meter(true))
    }

    @Test func theDescriptionCarriesTheButton() throws {
        #expect(try #require(CallViewModel.parse(CallViewTests.json())).talk == nil)
        #expect(try #require(CallViewModel.parse(CallViewTests.json(["talk": "ptt"]))).talk == "ptt")
        #expect(CallViewModel.parse(CallViewTests.json(["talk": "other"])) == nil)
    }
}
