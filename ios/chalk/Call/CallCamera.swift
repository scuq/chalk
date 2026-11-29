import AVFoundation
import UIKit
import WebRTC

/// The own camera of a call (140-5c). Each peer gets the same track.
@MainActor
final class CallCamera {
    static let width: Int32 = 1280
    static let height: Int32 = 720
    static let fps = 30

    let source: RTCVideoSource
    let track: RTCVideoTrack
    private let capturer: RTCCameraVideoCapturer
    #if targetEnvironment(simulator)
    private var pattern: Task<Void, Never>?
    #endif

    init(factory: RTCPeerConnectionFactory) {
        source = factory.videoSource()
        track = factory.videoTrack(with: source, trackId: "chalk-cam")
        capturer = RTCCameraVideoCapturer(delegate: source)
    }

    /// Opens the camera, or turns to the other one. front is the camera on the side of the screen.
    func start(front: Bool) async throws {
        track.isEnabled = true
        #if targetEnvironment(simulator)
        startPattern(front: front)
        #else
        let devices = RTCCameraVideoCapturer.captureDevices()
        guard let device = devices.first(where: { $0.position == (front ? .front : .back) }) ?? devices.first,
              let format = Self.format(of: device)
        else { throw CallError.noCamera }
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            capturer.startCapture(with: device, format: format, fps: Self.fps) { error in
                if let error { done.resume(throwing: CallError.webRTC(error.localizedDescription)) } else { done.resume() }
            }
        }
        #endif
    }

    /// Closes the camera. The peers get a black picture, because a track without frames keeps the last picture.
    func stop() {
        #if targetEnvironment(simulator)
        pattern?.cancel()
        pattern = nil
        #else
        capturer.stopCapture()
        #endif
        sendBlack()
    }

    /// Sends a few black pictures. One alone can get lost.
    private func sendBlack() {
        Task { @MainActor [source, capturer] in
            for _ in 0..<3 {
                source.capturer(capturer, didCapture: Self.picture(level: 16, shift: nil))
                try? await Task.sleep(for: .milliseconds(120))
                if self.isRunning { return }
            }
        }
    }

    private var isRunning: Bool {
        #if targetEnvironment(simulator)
        pattern != nil
        #else
        capturer.captureSession.isRunning
        #endif
    }

    /// Returns the format of the device that is the nearest to the wanted size and can do the frame rate.
    private static func format(of device: AVCaptureDevice) -> AVCaptureDevice.Format? {
        RTCCameraVideoCapturer.supportedFormats(for: device)
            .filter { f in f.videoSupportedFrameRateRanges.contains { $0.maxFrameRate >= Double(fps) } }
            .min { distance($0) < distance($1) }
    }

    private static func distance(_ format: AVCaptureDevice.Format) -> Int32 {
        let size = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
        return abs(size.width - width) + abs(size.height - height)
    }

    /// Makes a picture of one gray level. With shift, a bright bar stands at that column.
    private static func picture(level: UInt8, shift: Int?) -> RTCVideoFrame {
        let w = 640, h = 360
        let buffer = RTCMutableI420Buffer(width: Int32(w), height: Int32(h))
        memset(buffer.mutableDataY, Int32(level), Int(buffer.strideY) * h)
        memset(buffer.mutableDataU, 128, Int(buffer.strideU) * (h / 2))
        memset(buffer.mutableDataV, 128, Int(buffer.strideV) * (h / 2))
        if let shift {
            for row in 0..<h { memset(buffer.mutableDataY + row * Int(buffer.strideY) + shift % (w - 60), 235, 60) }
            // The top half has a color, so a test can see the direction.
            memset(buffer.mutableDataU, 90, Int(buffer.strideU) * (h / 4))
            memset(buffer.mutableDataV, 200, Int(buffer.strideV) * (h / 4))
        }
        return RTCVideoFrame(buffer: buffer, rotation: ._0, timeStampNs: Int64(ProcessInfo.processInfo.systemUptime * 1_000_000_000))
    }

    #if targetEnvironment(simulator)
    /// The simulator has no camera. A moving bar stands for it, light for the front and dark for the back.
    private func startPattern(front: Bool) {
        pattern?.cancel()
        pattern = Task { @MainActor [source, capturer] in
            var n = 0
            while !Task.isCancelled {
                source.capturer(capturer, didCapture: Self.picture(level: front ? 120 : 60, shift: n * 8))
                n += 1
                try? await Task.sleep(for: .milliseconds(66))
            }
        }
    }
    #endif
}
