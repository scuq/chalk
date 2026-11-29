import SwiftUI
import WebRTC

// 140-5b: the videos that the call receives.

/// The state of one received video, for the page.
struct VideoState: Equatable {
    var id: String
    /// A frame that is not black arrived at least one time.
    var seen: Bool
    /// A frame that is not black arrived in the last 3 seconds.
    var fresh: Bool

    var detail: [String: Any] { ["id": id, "seen": seen, "fresh": fresh] }
}

/// Counts the frames of one video. WebRTC calls it on its own thread.
nonisolated final class FrameWatcher: NSObject, RTCVideoRenderer, @unchecked Sendable {
    /// A video without a frame for this time is not fresh.
    static let staleSeconds = 3.0
    /// The shortest time between two checks of the picture.
    static let lookSeconds = 0.5
    /// Black is 16 in the video range. Compression can add a little.
    static let blackLevel: UInt8 = 20

    private let lock = NSLock()
    private var last: TimeInterval?
    private var looked: TimeInterval?

    func setSize(_ size: CGSize) {}

    func renderFrame(_ frame: RTCVideoFrame?) {
        guard let frame else { return }
        let now = ProcessInfo.processInfo.systemUptime
        guard lock.withLock({ now - (looked ?? -1) >= Self.lookSeconds }) else { return }
        noteFrame(at: now, black: Self.isBlack(frame.buffer.toI420()))
    }

    func noteFrame(at time: TimeInterval, black: Bool) {
        lock.withLock {
            looked = time
            if !black { last = time }
        }
    }

    /// Reports whether a picture is black. A camera that a web client turned off sends black frames.
    static func isBlack(_ picture: any RTCI420BufferProtocol) -> Bool {
        let w = Int(picture.width), h = Int(picture.height), stride = Int(picture.strideY)
        let y = picture.dataY
        for row in Swift.stride(from: 0, to: h, by: max(1, h / 24)) {
            for column in Swift.stride(from: 0, to: w, by: max(1, w / 24)) where y[row * stride + column] > blackLevel { return false }
        }
        return true
    }

    func state(id: String, now: TimeInterval) -> VideoState {
        let last = lock.withLock { self.last }
        return VideoState(id: id, seen: last != nil, fresh: last.map { now - $0 < Self.staleSeconds } ?? false)
    }
}

/// One received video of a peer.
struct ReceivedVideo {
    let receiverID: String
    let track: RTCVideoTrack
    let watcher: FrameWatcher

    func detach() { track.remove(watcher) }
}

/// The reference of a video in the view model: the peer key and the stream ID.
enum VideoSource {
    /// The own camera.
    static let own = "self"

    static func name(key: String, stream: String) -> String { "\(key)|\(stream)" }
}

/// Draws one received video.
struct CallVideo: UIViewRepresentable {
    let track: RTCVideoTrack
    /// True shows the whole picture, false fills the tile.
    let whole: Bool
    /// iOS does not let an app in the background draw.
    let active: Bool

    final class Holder {
        var track: RTCVideoTrack?
    }

    func makeCoordinator() -> Holder { Holder() }

    func makeUIView(context: Context) -> RTCMTLVideoView {
        let view = RTCMTLVideoView()
        view.clipsToBounds = true
        view.isUserInteractionEnabled = false
        return view
    }

    func updateUIView(_ view: RTCMTLVideoView, context: Context) {
        view.videoContentMode = whole ? .scaleAspectFit : .scaleAspectFill
        view.isEnabled = active
        guard context.coordinator.track !== track else { return }
        context.coordinator.track?.remove(view)
        track.add(view)
        context.coordinator.track = track
    }

    static func dismantleUIView(_ view: RTCMTLVideoView, coordinator: Holder) {
        coordinator.track?.remove(view)
        coordinator.track = nil
    }
}
