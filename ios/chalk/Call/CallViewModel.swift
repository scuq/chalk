import Foundation

// 140-5a: the description of the call screen, as the page sends it. The app
// draws the description and decides nothing. The page side is web/src/voice/call-view.ts.

/// One person or one screen share on the call screen. The page decides the content and the order.
struct CallTile: Codable, Equatable, Identifiable {
    var key: String
    var name: String
    var letter: String
    /// The id of a picture that the page sent with the `face` request, or an empty string for the letter.
    var face: String
    /// An empty string, `muted`, `deafened`, or `screen`.
    var badge: String
    var speaking: Bool
    var isSelf: Bool
    var video: Bool
    /// The reference of the video to draw (140-5b). nil or "" is no video.
    var source: String?
    /// True for the own front camera, which the user sees as in a mirror (140-5c).
    var mirror: Bool?
    var id: String { key }

    enum CodingKeys: String, CodingKey {
        case key, name, letter, face, badge, speaking, video, source, mirror
        case isSelf = "self"
    }
}

/// One button of the foot row. `look` is `normal`, `on`, `off`, or `leave`. `pressed` shows the state of a switch.
struct CallControl: Codable, Equatable, Identifiable {
    var id: String
    var label: String
    var look: String
    var pressed: Bool
}

/// The text of the view before the join: who is in the room, the join button, and notes.
struct CallLobby: Codable, Equatable {
    var people: String
    var join: String
    var canJoin: Bool
    var notes: [String]
}

/// The sheet of one person: the volume, the mute state for this device, and the text of the large-view button.
struct CallPerson: Codable, Equatable {
    var key: String
    var title: String
    var volume: Double
    var muted: Bool
    var large: String
}

/// The colors of the page theme as #rrggbb, the kind of the font (`mono`, `sans`, or `serif`), and the text scale.
struct CallTheme: Codable, Equatable {
    var bg, elev, fg, dim, bright, deco, border, accent, warn, error, unread: String
    var font: String
    var scale: Double
    var dark: Bool

    /// Returns the red, green, and blue components from 0 to 1 of a #rrggbb string, or nil.
    static func rgb(_ hex: String) -> (Double, Double, Double)? {
        guard hex.count == 7, hex.first == "#", let n = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        return (Double(n >> 16 & 255) / 255, Double(n >> 8 & 255) / 255, Double(n & 255) / 255)
    }
}

/// The complete description of the call screen. The page sends it as a json string.
/// The `mode` is `lobby`, `audio`, or `video`.
struct CallViewModel: Codable, Equatable {
    /// The version of the description. The page and the app must use the same one.
    static let version = 1
    /// The largest json string that `parse` accepts.
    static let maxBytes = 64 * 1024

    var v: Int
    var room: String
    var title: String
    var joinedAt: Double
    var mode: String
    var columns: Int
    var rows: Int
    var stage: [CallTile]
    var strip: [CallTile]
    var corner: CallTile?
    var lobby: CallLobby
    var error: String
    var chatUnread: Bool
    /// True shows the button that turns to the other camera (140-5c).
    var canFlip: Bool?
    var controls: [CallControl]
    var person: CallPerson?
    /// All tiles in their order, and the key of the one to show large (140-5d).
    var tiles: [CallTile]?
    var focus: String?
    /// `ptt` or `ptm` shows the hold button of push to talk or push to mute (140-4). nil or "" shows none.
    var talk: String?
    var theme: CallTheme

    /// The tiles of the call. A page from before 140-5d sends them in three parts.
    var allTiles: [CallTile] { tiles ?? (stage + strip + (corner.map { [$0] } ?? [])) }

    /// Returns the description in `json`, or nil for another version or a shape that the app cannot draw.
    static func parse(_ json: String) -> CallViewModel? {
        guard json.utf8.count <= maxBytes,
              let m = try? JSONDecoder().decode(CallViewModel.self, from: Data(json.utf8)),
              m.v == version, ["lobby", "audio", "video"].contains(m.mode),
              (0...4).contains(m.columns), (0...4).contains(m.rows), m.stage.count <= 32, m.strip.count <= 32,
              Set((m.stage + m.strip).map(\.key)).count == m.stage.count + m.strip.count,
              m.tiles.map({ $0.count <= 64 && Set($0.map(\.key)).count == $0.count }) ?? true,
              ["", "ptt", "ptm"].contains(m.talk ?? ""),
              m.theme.scale.isFinite, m.theme.scale > 0.4, m.theme.scale < 3, m.joinedAt.isFinite,
              [m.theme.bg, m.theme.elev, m.theme.fg, m.theme.dim, m.theme.bright, m.theme.deco, m.theme.border,
               m.theme.accent, m.theme.warn, m.theme.error, m.theme.unread].allSatisfy({ CallTheme.rgb($0) != nil })
        else { return nil }
        return m
    }

    /// Returns the length of the call as the web client writes it, for example 4:05 or 1:04:05.
    static func duration(from joinedAt: Double, now: Date) -> String {
        guard joinedAt > 0 else { return "" }
        let s = max(0, Int(now.timeIntervalSince1970 - joinedAt / 1000))
        let h = s / 3600, m = s / 60 % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s % 60) : String(format: "%02d:%02d", m, s % 60)
    }
}

/// What the user did on the call screen, as the detail of the window event.
enum CallUIAction: Equatable {
    case close, chat, settings, join, flip, personClose, personMute, personLarge
    case control(String)
    case tile(String)
    case tileDouble(String)
    case volume(Double)

    /// The name of the window event that carries the action to the page.
    static let eventName = "chalk-ios-call-ui"

    /// The detail of the window event. The page checks it again.
    var detail: [String: Any] {
        switch self {
        case .close: ["action": "close"]
        case .chat: ["action": "chat"]
        case .settings: ["action": "settings"]
        case .join: ["action": "join"]
        case .flip: ["action": "flip"]
        case .personClose: ["action": "person-close"]
        case .personMute: ["action": "person-mute"]
        case .personLarge: ["action": "person-large"]
        case .control(let id): ["action": "control", "id": id]
        case .tile(let key): ["action": "tile", "key": key]
        case .tileDouble(let key): ["action": "tile-double", "key": key]
        case .volume(let v): ["action": "person-volume", "value": min(max(v, 0), 2)]
        }
    }
}

/// A request of the page to the call screen.
enum CallViewRequest: Equatable {
    case show(CallViewModel)
    case hide
    case face(id: String, jpeg: Data)

    /// The largest base64 text of a `face` picture.
    static let maxFaceBytes = 256 * 1024

    /// Reads the body of a page message. It returns nil if the body is not a known request.
    init?(_ body: Any) {
        guard let b = body as? [String: Any] else { return nil }
        switch b["op"] as? String {
        case "hide": self = .hide
        case "show":
            guard let json = b["model"] as? String, let m = CallViewModel.parse(json) else { return nil }
            self = .show(m)
        case "face":
            guard let id = b["id"] as? String, !id.isEmpty, id.count <= 100,
                  let text = b["jpeg"] as? String, text.utf8.count <= Self.maxFaceBytes,
                  let data = Data(base64Encoded: text), !data.isEmpty else { return nil }
            self = .face(id: id, jpeg: data)
        default: return nil
        }
    }
}
