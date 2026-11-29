import Foundation

// 140-3a: the protocol of the `chalkCalls` bridge, without WebRTC and without WebKit.
// The page side is web/src/voice/native-bridge.ts.

/// The constants of the bridge protocol.
enum CallProtocol {
    /// The version that `hello` returns. It must match `NATIVE_CALL_VERSION` in the page.
    static let version = 1
    /// The name of the message handler. It must match `CALL_HANDLER` in the page.
    /// 140-9d: not `chalkCall`. The page of v0.13.1 knows that name and would make a call with audio only and without a fallback.
    static let handlerName = "chalkCalls"
    /// The name of the window event for the events of the app. It must match `CALL_EVENT` in the page.
    static let eventName = "chalk-ios-call"
    /// The time between two `levels` events, in seconds. The event also wakes the page (gate rule 1 of 140-1).
    static let levelSeconds = 0.25
    /// How long a parked call waits for the next start, in seconds. The microphone indicator stays on as long.
    static let parkSeconds = 30.0
    /// The longest peer key that the app accepts. A key is "userID:deviceID".
    static let maxKeyLength = 200

    /// Returns how much smaller the camera picture is sent at a bit rate. A large picture at a low rate is not smooth.
    static func cameraScale(_ bitsPerSecond: Int) -> Double {
        bitsPerSecond < 350_000 ? 4 : bitsPerSecond < 900_000 ? 2 : 1
    }
}

/// One ICE server, as the page sends it.
struct IceServerSpec: Equatable {
    var urls: [String]
    var username: String?
    var credential: String?
}

/// One ICE candidate, in the RTCIceCandidateInit shape.
struct CandidateSpec: Equatable {
    var candidate: String
    var sdpMid: String?
    var sdpMLineIndex: Int32
}

enum SdpKind: String {
    case offer, answer
}

/// A request from the page.
enum CallRequest: Equatable {
    case hello
    case start(muted: Bool)
    case stop
    /// 140-9b: closes the peers and keeps the audio running, silent, for the next start.
    case park
    case peer(key: String, iceServers: [IceServerSpec], relay: Bool)
    case offer(key: String)
    case answer(key: String)
    case local(key: String, kind: SdpKind, sdp: String)
    case remote(key: String, kind: SdpKind, sdp: String)
    /// A nil candidate is the end of the candidates.
    case candidate(key: String, candidate: CandidateSpec?)
    case close(key: String)
    case muted(Bool)
    case deafened(Bool)
    /// True sends the call to the loudspeaker, false to the earpiece. A headset takes over in both cases.
    case speaker(Bool)
    /// 140-3b: the playback of one peer on this device. volume is a gain, 0...2.
    case volume(key: String, volume: Double, muted: Bool)
    /// 140-5b: the playback of the program audio that comes with the screen shares of one peer.
    case screenVolume(key: String, streams: [String], volume: Double, muted: Bool)
    /// 140-5c: opens or closes the own camera. front is the camera on the side of the screen.
    case camera(on: Bool, front: Bool)
    /// 140-7: blurs the room behind the own camera.
    case blur(Bool)
    /// 140-5c: the highest bit rates of the microphone and the camera for each peer, in bit/s.
    case budget(audio: Int, camera: Int)
    /// 140-3b: one sound file to play, at volume 0...1. The parser accepts an https url only. The bridge checks that url has the server origin.
    case sound(url: URL, volume: Double)
    /// 140-4: the settings of the transmit gate, the key of push to talk, and the level events for the meter.
    case mic(MicConfig)
    case key(held: Bool)
    case meter(Bool)
    /// 140-9c: the request for the statistics of the connections.
    case stats

    /// Returns the request in body, or nil if body is not a request with a valid shape.
    init?(_ body: Any) {
        guard let b = body as? [String: Any], let op = b["op"] as? String else { return nil }
        func key() -> String? {
            guard let k = b["key"] as? String, !k.isEmpty, k.count <= CallProtocol.maxKeyLength else { return nil }
            return k
        }
        func flag(_ name: String) -> Bool? { b[name] as? Bool }
        func description() -> (String, SdpKind, String)? {
            guard let k = key(), let t = b["type"] as? String, let kind = SdpKind(rawValue: t),
                  let sdp = b["sdp"] as? String else { return nil }
            return (k, kind, sdp)
        }
        switch op {
        case "hello": self = .hello
        case "start":
            guard let m = flag("muted") else { return nil }
            self = .start(muted: m)
        case "stop": self = .stop
        case "park": self = .park
        case "peer":
            guard let k = key(), let relay = flag("relay"), let list = b["iceServers"] as? [Any] else { return nil }
            var servers: [IceServerSpec] = []
            for item in list {
                guard let s = item as? [String: Any], let urls = s["urls"] as? [String], !urls.isEmpty else { return nil }
                servers.append(IceServerSpec(urls: urls, username: s["username"] as? String,
                                             credential: s["credential"] as? String))
            }
            self = .peer(key: k, iceServers: servers, relay: relay)
        case "offer":
            guard let k = key() else { return nil }
            self = .offer(key: k)
        case "answer":
            guard let k = key() else { return nil }
            self = .answer(key: k)
        case "local":
            guard let (k, kind, sdp) = description() else { return nil }
            self = .local(key: k, kind: kind, sdp: sdp)
        case "remote":
            guard let (k, kind, sdp) = description() else { return nil }
            self = .remote(key: k, kind: kind, sdp: sdp)
        case "candidate":
            guard let k = key() else { return nil }
            if b["candidate"] is NSNull || b["candidate"] == nil {
                self = .candidate(key: k, candidate: nil)
            } else {
                guard let c = b["candidate"] as? [String: Any], let line = c["candidate"] as? String else { return nil }
                let index = (c["sdpMLineIndex"] as? Int).map { Int32(clamping: $0) } ?? 0
                self = .candidate(key: k, candidate: CandidateSpec(candidate: line, sdpMid: c["sdpMid"] as? String,
                                                                   sdpMLineIndex: index))
            }
        case "close":
            guard let k = key() else { return nil }
            self = .close(key: k)
        case "muted":
            guard let m = flag("muted") else { return nil }
            self = .muted(m)
        case "deafened":
            guard let d = flag("deafened") else { return nil }
            self = .deafened(d)
        case "speaker":
            guard let on = flag("on") else { return nil }
            self = .speaker(on)
        case "volume":
            guard let k = key(), let v = b["volume"] as? Double, v.isFinite, let m = flag("muted") else { return nil }
            self = .volume(key: k, volume: min(max(v, 0), 2), muted: m)
        case "screenVolume":
            guard let k = key(), let list = b["streams"] as? [String], list.count <= 16,
                  let v = b["volume"] as? Double, v.isFinite, let m = flag("muted") else { return nil }
            self = .screenVolume(key: k, streams: list, volume: min(max(v, 0), 2), muted: m)
        case "camera":
            guard let on = flag("on"), let front = flag("front") else { return nil }
            self = .camera(on: on, front: front)
        case "blur":
            guard let on = flag("on") else { return nil }
            self = .blur(on)
        case "budget":
            guard let a = b["audio"] as? Double, let c = b["camera"] as? Double, a.isFinite, c.isFinite else { return nil }
            self = .budget(audio: Int(min(max(a, 6_000), 510_000)), camera: Int(min(max(c, 30_000), 8_000_000)))
        case "sound":
            guard let s = b["url"] as? String, s.count <= 2048, let url = URL(string: s), url.scheme == "https",
                  let v = b["volume"] as? Double, v.isFinite else { return nil }
            self = .sound(url: url, volume: min(max(v, 0), 1))
        case "mic":
            guard let name = b["mode"] as? String, let mode = MicMode(rawValue: name),
                  let open = b["open"] as? Double, let close = b["close"] as? Double, let hold = b["hold"] as? Double,
                  open.isFinite, close.isFinite, hold.isFinite else { return nil }
            let top = min(max(open, 0), 1)
            self = .mic(MicConfig(mode: mode, open: top, close: min(max(close, 0), top), hold: min(max(hold, 0), 2000) / 1000))
        case "key":
            guard let held = flag("held") else { return nil }
            self = .key(held: held)
        case "stats": self = .stats
        case "meter":
            guard let on = flag("on") else { return nil }
            self = .meter(on)
        default:
            return nil
        }
    }
}

/// The events that the app sends to the page, as the detail of the window event.
enum CallEvent {
    static func ice(key: String, candidate: CandidateSpec?) -> [String: Any] {
        guard let c = candidate else { return ["type": "ice", "key": key, "candidate": NSNull()] }
        return ["type": "ice", "key": key,
                "candidate": ["candidate": c.candidate, "sdpMid": c.sdpMid as Any? ?? NSNull(),
                              "sdpMLineIndex": Int(c.sdpMLineIndex)]]
    }

    static func state(key: String, state: String) -> [String: Any] {
        ["type": "state", "key": key, "state": state]
    }

    static func signaling(key: String, state: String) -> [String: Any] {
        ["type": "signaling", "key": key, "state": state]
    }

    /// Levels are clamped to 0...1, the range that the page accepts.
    static func levels(_ levels: [String: Double]) -> [String: Any] {
        ["type": "levels", "levels": levels.mapValues { min(max($0, 0), 1) }]
    }

    /// 140-5b: the videos that a peer sends now.
    static func videos(key: String, videos: [VideoState]) -> [String: Any] {
        ["type": "videos", "key": key, "videos": videos.map(\.detail)]
    }

    /// 140-5c: the system took the camera away (false), or gave it back (true).
    static func camera(running: Bool) -> [String: Any] {
        ["type": "camera", "running": running]
    }

    /// 140-4: the gate opened or closed.
    static func gate(open: Bool) -> [String: Any] {
        ["type": "gate", "open": open]
    }

    /// 140-4: the level of the own microphone, for the meter.
    static func mic(level: Double) -> [String: Any] {
        ["type": "mic", "level": min(max(level, 0), 1)]
    }

    static let interrupted: [String: Any] = ["type": "interrupted"]

    /// The output that the call plays to: "speaker", "receiver", "headphones", "bluetooth", or "other".
    static func route(_ output: String) -> [String: Any] {
        ["type": "route", "output": output]
    }
}
