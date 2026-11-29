import AVFoundation
import UIKit
import WebRTC

/// The gate between the camera and the video source.
///
/// A closed gate drops the pictures that the camera still delivers after close,
/// so none of them can follow the black ones.
/// Each black picture has the size and the rotation of the last camera picture.
/// Only one thread at a time sends to the video source.
nonisolated final class CameraGate: NSObject, RTCVideoCapturerDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private let sink: any RTCVideoCapturerDelegate
    private var open = false
    private var width = 640
    private var height = 360
    private var rotation = RTCVideoRotation._0

    /// 140-7: not nil while the room is blurred.
    private var blur: CameraBlur?
    /// Goes up with each change. A picture that was in work at a change is not sent.
    private var epoch = 0

    init(sink: any RTCVideoCapturerDelegate) {
        self.sink = sink
    }

    func setOpen(_ open: Bool) {
        lock.withLock {
            self.open = open
            epoch += 1
        }
    }

    func setBlur(_ blur: CameraBlur?) {
        lock.withLock {
            self.blur = blur
            epoch += 1
        }
    }

    func capturer(_ capturer: RTCVideoCapturer, didCapture frame: RTCVideoFrame) {
        // The lock lets only one thread send at a time.
        lock.withLock {
            guard open else { return }
            width = Int(frame.width)
            height = Int(frame.height)
            rotation = frame.rotation
            guard let blur else {
                sink.capturer(capturer, didCapture: frame)
                return
            }
            let epoch = epoch
            nonisolated(unsafe) let capturer = capturer
            blur.submit(frame) { [weak self] done in
                guard let self else { return }
                self.lock.withLock {
                    guard self.epoch == epoch else { return }
                    self.sink.capturer(capturer, didCapture: done)
                }
            }
        }
    }

    /// Sends one black picture if the gate is closed. An open gate sends none.
    func sendBlack(_ capturer: RTCVideoCapturer) {
        lock.withLock {
            guard !open, let buffer = Self.buffer(width: width, height: height, luma: { _, _ in 0 }) else { return }
            sink.capturer(capturer, didCapture: RTCVideoFrame(buffer: buffer, rotation: rotation, timeStampNs: Self.now()))
        }
    }

    static func now() -> Int64 { Int64(ProcessInfo.processInfo.systemUptime * 1_000_000_000) }

    /// Returns a picture in the pixel buffer type of the camera, or nil if the buffer cannot be made.
    ///
    /// CAUTION: Never give an I420 buffer to a video source that is sent.
    /// The H.264 encoder of WebRTC copies an I420 picture without a check of the size.
    /// If the picture is larger than the encoder picture, the copy writes past the end of the buffer of the encoder.
    /// The encoder scales a pixel buffer correctly.
    static func buffer(
        width: Int, height: Int, u: UInt8 = 128, v: UInt8 = 128, luma: (_ row: Int, _ column: Int) -> UInt8
    ) -> RTCCVPixelBuffer? {
        var made: CVPixelBuffer?
        let attributes = [kCVPixelBufferIOSurfacePropertiesKey: [:], kCVPixelBufferMetalCompatibilityKey: true] as CFDictionary
        CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, attributes, &made)
        guard let made else { return nil }
        CVPixelBufferLockBaseAddress(made, [])
        defer { CVPixelBufferUnlockBaseAddress(made, []) }
        guard let y = CVPixelBufferGetBaseAddressOfPlane(made, 0)?.assumingMemoryBound(to: UInt8.self),
              let c = CVPixelBufferGetBaseAddressOfPlane(made, 1)?.assumingMemoryBound(to: UInt8.self)
        else { return nil }
        let yStride = CVPixelBufferGetBytesPerRowOfPlane(made, 0), cStride = CVPixelBufferGetBytesPerRowOfPlane(made, 1)
        for row in 0..<height { for column in 0..<width { y[row * yStride + column] = luma(row, column) } }
        for row in 0..<CVPixelBufferGetHeightOfPlane(made, 1) {
            for column in 0..<CVPixelBufferGetWidthOfPlane(made, 1) {
                c[row * cStride + column * 2] = row < height / 4 ? u : 128
                c[row * cStride + column * 2 + 1] = row < height / 4 ? v : 128
            }
        }
        return RTCCVPixelBuffer(pixelBuffer: made)
    }
}

/// The own camera of a call (140-5c). Each peer gets the same track.
@MainActor
final class CallCamera {
    static let width: Int32 = 1280
    static let height: Int32 = 720
    static let fps = 30

    let source: RTCVideoSource
    let track: RTCVideoTrack
    private let capturer: RTCCameraVideoCapturer
    private let gate: CameraGate
    private let power = CameraSwitch()
    #if targetEnvironment(simulator)
    private var pattern: Task<Void, Never>?
    #endif

    init(factory: RTCPeerConnectionFactory) {
        source = factory.videoSource()
        track = factory.videoTrack(with: source, trackId: "chalk-cam")
        gate = CameraGate(sink: source)
        capturer = RTCCameraVideoCapturer(delegate: gate)
    }

    /// Blurs the room behind the person, or stops that (140-7).
    var blurred = false {
        didSet {
            guard blurred != oldValue else { return }
            blur = blurred ? CameraBlur() : nil
            gate.setBlur(blur)
        }
    }
    private var blur: CameraBlur?

    /// The cost of one picture in ms, and if the simple mask is in use (140-9c). It is nil if the blur is off.
    var blurCost: (ms: Double, fast: Bool)? { blur?.spent }

    /// Opens the camera, or turns to the other one. front is the camera on the side of the screen.
    /// The camera switch runs the orders one after the other. If a newer order comes during the open, the newer order wins.
    /// Throws if the open failed.
    func start(front: Bool) async throws {
        gate.setOpen(true)
        do {
            try await power.set(front ? .front : .back) { try await self.apply($0) }
        } catch {
            gate.setOpen(false)
            throw error
        }
    }

    /// Closes the camera. The peers get a black picture, because a track without frames keeps the last picture.
    /// The close of the hardware runs after this call returns, and after an open that is still running.
    func stop() {
        gate.setOpen(false)
        sendBlack()
        Task { try? await power.set(.off) { try await self.apply($0) } }
    }

    /// Does one order on the hardware. Only the camera switch calls it, and never two calls run at one time.
    private func apply(_ order: CameraSwitch.Order) async throws {
        #if targetEnvironment(simulator)
        pattern?.cancel()
        pattern = nil
        guard order != .off else { return }
        // The simulator waits 500 ms, as long as a real camera needs to open.
        try? await Task.sleep(for: .milliseconds(500))
        startPattern(front: order == .front)
        #else
        guard order != .off else { return await close() }
        let devices = RTCCameraVideoCapturer.captureDevices()
        guard let device = devices.first(where: { $0.position == (order == .front ? .front : .back) }) ?? devices.first,
              let format = Self.format(of: device)
        else { throw CallError.noCamera }
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            capturer.startCapture(with: device, format: format, fps: Self.fps) { error in
                if let error { done.resume(throwing: CallError.webRTC(error.localizedDescription)) } else { done.resume() }
            }
        }
        #endif
    }

    #if !targetEnvironment(simulator)
    /// Stops the capture and checks that the capture session does not run and has no inputs.
    /// Tries up to three times. A DEBUG line prints the result of each try.
    private func close() async {
        for attempt in 1...3 {
            await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                capturer.stopCapture { done.resume() }
            }
            let session = capturer.captureSession
            #if DEBUG
            print("chalk call: camera closed, attempt", attempt, "running", session.isRunning, "inputs", session.inputs.count)
            #endif
            if !session.isRunning, session.inputs.isEmpty { return }
        }
    }
    #endif

    /// Sends a few black pictures. One alone can get lost. If the camera opens again, the open gate stops them.
    private func sendBlack() {
        Task { [gate, capturer] in
            for _ in 0..<3 {
                gate.sendBlack(capturer)
                try? await Task.sleep(for: .milliseconds(120))
            }
        }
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

    #if targetEnvironment(simulator)
    /// The simulator has no camera. A moving bar stands for it, light for the front and dark for the back.
    private func startPattern(front: Bool) {
        pattern?.cancel()
        pattern = Task { @MainActor [gate, capturer] in
            var n = 0
            while !Task.isCancelled {
                let bar = n * 8 % 580
                let level: UInt8 = front ? 120 : 60
                // The top has a color, so a test can see the direction.
                if let buffer = CameraGate.buffer(width: 640, height: 360, u: 90, v: 200, luma: { _, column in
                    column >= bar && column < bar + 60 ? 235 : level
                }) {
                    gate.capturer(capturer, didCapture: RTCVideoFrame(buffer: buffer, rotation: ._0, timeStampNs: CameraGate.now()))
                }
                n += 1
                try? await Task.sleep(for: .milliseconds(66))
            }
        }
    }
    #endif
}
