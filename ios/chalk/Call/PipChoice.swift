import Foundation

/// A received video that the PiP window can show.
struct PipVideo: Equatable {
    var source: String
    var key: String
    var screen: Bool
}

/// Chooses the video of the PiP window (140-6): the large tile, then a screen share, then the person who speaks.
struct PipChoice: Equatable {
    /// A person must speak this long before the window changes to them.
    static let speakSeconds = 1.5
    /// A pause up to this length does not end the speech.
    static let pauseSeconds = 0.6
    static let speakLevel = 0.02

    private(set) var source: String?
    private var since: [String: TimeInterval] = [:]
    private var last: [String: TimeInterval] = [:]

    /// Takes the videos that run and the audio levels, and returns the video to show, or nil.
    mutating func update(_ videos: [PipVideo], levels: [String: Double], focus: String?, now: TimeInterval) -> PipVideo? {
        for (key, level) in levels where level >= Self.speakLevel {
            since[key] = since[key] ?? now
            last[key] = now
        }
        for (key, at) in last where now - at > Self.pauseSeconds {
            since[key] = nil
            last[key] = nil
        }
        let current = videos.first { $0.source == source }
        let next: PipVideo?
        if let large = videos.first(where: { $0.source == focus }) {
            next = large
        } else if videos.contains(where: \.screen) {
            next = current?.screen == true ? current : videos.first(where: \.screen)
        } else {
            func speaks(_ v: PipVideo) -> Bool { now - (since[v.key] ?? now) >= Self.speakSeconds }
            let keep = current.map { speaks($0) } ?? false
            next = keep ? current : videos.first(where: speaks) ?? current ?? videos.first
        }
        source = next?.source
        return next
    }
}
