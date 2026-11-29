import Foundation
import Testing
import WebRTC
@testable import chalk

@MainActor
struct CallRulesTests {
    @Test func constantsMatchThePage() {
        #expect(CallProtocol.version == 1)
        #expect(CallProtocol.handlerName == "chalkCalls")
        #expect(CallProtocol.eventName == "chalk-ios-call")
    }

    @Test func simpleRequests() {
        #expect(CallRequest(["op": "hello"]) == .hello)
        #expect(CallRequest(["op": "start", "muted": true]) == .start(muted: true))
        #expect(CallRequest(["op": "stop"]) == .stop)
        #expect(CallRequest(["op": "park"]) == .park)
        #expect(CallRequest(["op": "stats"]) == .stats)
        #expect(CallRequest(["op": "muted", "muted": false]) == .muted(false))
        #expect(CallRequest(["op": "deafened", "deafened": true]) == .deafened(true))
        #expect(CallRequest(["op": "close", "key": "u:d"]) == .close(key: "u:d"))
        #expect(CallRequest(["op": "speaker", "on": false]) == .speaker(false))
        #expect(CallRequest(["op": "speaker"]) == nil)
        #expect(CallRequest(["op": "volume", "key": "k", "volume": 1.5, "muted": false]) == .volume(key: "k", volume: 1.5, muted: false))
        #expect(CallRequest(["op": "volume", "key": "k", "volume": 9.0, "muted": true]) == .volume(key: "k", volume: 2, muted: true))
        #expect(CallRequest(["op": "volume", "key": "k", "volume": 1.0]) == nil)
        #expect(CallRequest(["op": "sound", "url": "https://chat.example.org/a.wav", "volume": 0.4])
            == .sound(url: URL(string: "https://chat.example.org/a.wav")!, volume: 0.4))
        #expect(CallRequest(["op": "sound", "url": "http://chat.example.org/a.wav", "volume": 0.4]) == nil)
        #expect(CallRequest(["op": "sound", "url": "file:///etc/passwd", "volume": 0.4]) == nil)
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

    @Test func soundsMustHaveTheServerOrigin() {
        func allowed(_ url: String, _ origin: String?) -> Bool {
            CallBridge.allows(.sound(url: URL(string: url)!, volume: 1), serverOrigin: origin)
        }
        let origin = "https://chat.example.org"
        #expect(allowed("https://chat.example.org/a.wav", origin))
        #expect(!allowed("https://evil.example/a.wav", origin))
        #expect(!allowed("https://chat.example.org:8443/a.wav", origin))
        #expect(!allowed("https://chat.example.org@evil.example/a.wav", origin))
        #expect(!allowed("https://chat.example.org/a.wav", nil))
        #expect(CallBridge.allows(.hello, serverOrigin: nil))
    }

    @Test func soundDownloadsRefuseRedirects() {
        let url = URL(string: "https://chat.example.org/a.wav")!
        let task = URLSession.shared.dataTask(with: url)
        let response = HTTPURLResponse(url: url, statusCode: 302, httpVersion: nil, headerFields: nil)!
        var called = false
        var next: URLRequest? = URLRequest(url: url)
        RefuseRedirects().urlSession(.shared, task: task, willPerformHTTPRedirection: response,
                                     newRequest: URLRequest(url: URL(string: "https://evil.example/")!)) {
            called = true
            next = $0
        }
        task.cancel()
        #expect(called)
        #expect(next == nil)
    }

    @Test func screenVolume() {
        #expect(CallRequest(["op": "screenVolume", "key": "k", "streams": ["s"], "volume": 3.0, "muted": true])
            == .screenVolume(key: "k", streams: ["s"], volume: 2, muted: true))
        #expect(CallRequest(["op": "screenVolume", "key": "k", "streams": [1], "volume": 1.0, "muted": true]) == nil)
        #expect(CallRequest(["op": "screenVolume", "key": "k", "streams": Array(repeating: "s", count: 17), "volume": 1.0, "muted": true]) == nil)
    }

    @Test func theVideosEvent() {
        let e = CallEvent.videos(key: "k", videos: [VideoState(id: "s", seen: true, fresh: false)])
        #expect(e["type"] as? String == "videos" && e["key"] as? String == "k")
        #expect((e["videos"] as? [[String: Any]])?.first as NSDictionary? == ["id": "s", "seen": true, "fresh": false])
    }

    @Test func aVideoIsFreshOnlyWhilePicturesArrive() {
        let w = FrameWatcher()
        #expect(w.state(id: "s", now: 10) == VideoState(id: "s", seen: false, fresh: false))
        w.noteFrame(at: 10, black: true)
        #expect(w.state(id: "s", now: 10) == VideoState(id: "s", seen: false, fresh: false))
        w.noteFrame(at: 11, black: false)
        #expect(w.state(id: "s", now: 12) == VideoState(id: "s", seen: true, fresh: true))
        w.noteFrame(at: 15, black: true)
        #expect(w.state(id: "s", now: 11 + FrameWatcher.staleSeconds) == VideoState(id: "s", seen: true, fresh: false))
    }

    @Test func aBlackPictureIsFound() {
        func picture(_ level: UInt8, dot: UInt8? = nil) -> RTCMutableI420Buffer {
            let b = RTCMutableI420Buffer(width: 64, height: 48)
            memset(b.mutableDataY, Int32(level), Int(b.strideY) * 48)
            if let dot { memset(b.mutableDataY, Int32(dot), Int(b.strideY) * 8) }
            return b
        }
        #expect(FrameWatcher.isBlack(picture(16)) && FrameWatcher.isBlack(picture(0)))
        #expect(!FrameWatcher.isBlack(picture(60)) && !FrameWatcher.isBlack(picture(16, dot: 200)))
    }

    @Test func cameraAndBudget() {
        #expect(CallRequest(["op": "camera", "on": true, "front": false]) == .camera(on: true, front: false))
        #expect(CallRequest(["op": "camera", "on": true]) == nil)
        #expect(CallRequest(["op": "budget", "audio": 48_000.0, "camera": 99_000_000.0]) == .budget(audio: 48_000, camera: 8_000_000))
        #expect(CallRequest(["op": "budget", "audio": 1.0, "camera": Double.nan]) == nil)
        #expect(CallEvent.camera(running: false)["running"] as? Bool == false)
        #expect([1_500_000, 900_000, 800_000, 300_000].map(CallProtocol.cameraScale) == [1, 1, 2, 4])
    }

    @Test func theCameraGateClosesForGoodAndSendsOnlySafeBuffers() throws {
        final class Sink: NSObject, RTCVideoCapturerDelegate {
            var frames: [RTCVideoFrame] = []
            func capturer(_ capturer: RTCVideoCapturer, didCapture frame: RTCVideoFrame) { frames.append(frame) }
        }
        let sink = Sink()
        let gate = CameraGate(sink: sink)
        let source = RTCVideoCapturer(delegate: gate)
        let picture = RTCVideoFrame(buffer: try #require(CameraGate.buffer(width: 1280, height: 720, luma: { _, _ in 99 })), rotation: ._90, timeStampNs: 1)
        gate.capturer(source, didCapture: picture)
        #expect(sink.frames.isEmpty)
        gate.setOpen(true)
        gate.sendBlack(source)
        gate.capturer(source, didCapture: picture)
        #expect(sink.frames.count == 1)
        gate.setOpen(false)
        gate.sendBlack(source)
        gate.capturer(source, didCapture: picture)
        #expect(sink.frames.count == 2)
        let black = try #require(sink.frames.last)
        #expect(black.width == 1280 && black.height == 720 && black.rotation == ._90)
        // A larger I420 buffer writes past the end of the buffer of the H.264 encoder.
        #expect(black.buffer is RTCCVPixelBuffer)
        #expect(FrameWatcher.isBlack(black.buffer.toI420()))
    }
}
