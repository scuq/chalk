import CoreVideo
import Testing
import WebRTC
@testable import chalk

@MainActor
struct BlurTests {
    /// Stripes of one pixel: a blur makes them gray.
    nonisolated static func stripes(_ w: Int, _ h: Int, _ rotation: RTCVideoRotation = ._0) throws -> RTCVideoFrame {
        let b = try #require(CameraGate.buffer(width: w, height: h, luma: { _, x in x % 2 == 0 ? 0 : 255 }))
        return RTCVideoFrame(buffer: b, rotation: rotation, timeStampNs: 7)
    }

    /// Returns the largest difference of neighbors in a part of the picture.
    static func contrast(_ frame: RTCVideoFrame, columns: Range<Int>, rows: Range<Int>) -> Int {
        let b = frame.buffer.toI420()
        var most = 0
        for y in rows {
            for x in columns.dropFirst() {
                let row = b.dataY + y * Int(b.strideY)
                most = max(most, abs(Int(row[x]) - Int(row[x - 1])))
            }
        }
        return most
    }

    nonisolated static func mask(_ w: Int, _ h: Int, person: (Int, Int) -> Bool) -> CVPixelBuffer? {
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_OneComponent8,
                            [kCVPixelBufferIOSurfacePropertiesKey: [:], kCVPixelBufferMetalCompatibilityKey: true] as CFDictionary, &made)
        guard let made else { return nil }
        CVPixelBufferLockBaseAddress(made, [])
        defer { CVPixelBufferUnlockBaseAddress(made, []) }
        let p = CVPixelBufferGetBaseAddress(made)!.assumingMemoryBound(to: UInt8.self)
        for y in 0..<h { for x in 0..<w { p[y * CVPixelBufferGetBytesPerRow(made) + x] = person(x, y) ? 255 : 0 } }
        return made
    }

    @Test func withoutAMaskTheWholePictureIsBlurred() throws {
        let out = try #require(CameraBlur(mask: { _, _ in nil }).blurred(try Self.stripes(320, 180)))
        #expect((out.width, out.height) == (320, 180))
        #expect(out.timeStampNs == 7)
        #expect(Self.contrast(out, columns: 0..<320, rows: 0..<180) < 12)
    }

    @Test func thePersonStaysSharpAndTheRoomDoesNot() throws {
        let blur = CameraBlur(mask: { _, _ in Self.mask(64, 36) { x, _ in x < 32 } })
        let out = try #require(blur.blurred(try Self.stripes(320, 180)))
        #expect(Self.contrast(out, columns: 10..<140, rows: 20..<160) > 200)
        #expect(Self.contrast(out, columns: 180..<310, rows: 20..<160) < 12)
    }

    @Test func aMaskWithAPersonAtTheTopKeepsTheTop() throws {
        let blur = CameraBlur(mask: { _, _ in Self.mask(64, 36) { _, y in y < 18 } })
        let out = try #require(blur.blurred(try Self.stripes(320, 180)))
        #expect(Self.contrast(out, columns: 10..<310, rows: 10..<75) > 200)
        #expect(Self.contrast(out, columns: 10..<310, rows: 105..<170) < 12)
    }

    @Test func aTurnedPictureComesOutUpright() throws {
        for rotation in [RTCVideoRotation._90, ._270] {
            let out = try #require(CameraBlur(mask: { _, _ in nil }).blurred(try Self.stripes(320, 180, rotation)))
            #expect((out.width, out.height) == (180, 320))
            #expect(out.rotation == ._0)
        }
        // A bright left edge is the top of a picture that must turn by 90 degrees.
        let b = try #require(CameraGate.buffer(width: 320, height: 180, luma: { _, x in x < 160 ? 255 : 0 }))
        for (rotation, bright) in [(RTCVideoRotation._90, 10), (._270, 310)] {
            let out = try #require(CameraBlur(mask: { _, _ in nil }).blurred(RTCVideoFrame(buffer: b, rotation: rotation, timeStampNs: 1)))
            let y = out.buffer.toI420()
            #expect(y.dataY[bright * Int(y.strideY) + 90] > 200)
            #expect(y.dataY[(319 - bright) * Int(y.strideY) + 90] < 60)
        }
    }

    final class Sink: NSObject, RTCVideoCapturerDelegate, @unchecked Sendable {
        let lock = NSLock()
        private var frames: [RTCVideoFrame] = []
        nonisolated func capturer(_ c: RTCVideoCapturer, didCapture frame: RTCVideoFrame) { lock.withLock { frames.append(frame) } }
        var all: [RTCVideoFrame] { lock.withLock { frames } }
    }

    @Test func noSharpPictureLeavesTheGateWhileTheBlurIsOn() async throws {
        let sink = Sink(), gate = CameraGate(sink: sink), capturer = RTCVideoCapturer(delegate: sink)
        gate.setBlur(CameraBlur(mask: { _, _ in nil }))
        gate.setOpen(true)
        for _ in 0..<5 {
            gate.capturer(capturer, didCapture: try Self.stripes(320, 180))
            try await Task.sleep(for: .milliseconds(120))
        }
        #expect(!sink.all.isEmpty)
        for f in sink.all { #expect(Self.contrast(f, columns: 0..<320, rows: 0..<180) < 12) }
    }

    @Test func aPictureInWorkIsNotSentAfterTheCameraCloses() async throws {
        let sink = Sink(), gate = CameraGate(sink: sink), capturer = RTCVideoCapturer(delegate: sink)
        gate.setBlur(CameraBlur(mask: { _, _ in Thread.sleep(forTimeInterval: 0.1); return nil }))
        gate.setOpen(true)
        gate.capturer(capturer, didCapture: try Self.stripes(320, 180))
        gate.setOpen(false)
        try await Task.sleep(for: .milliseconds(500))
        #expect(sink.all.isEmpty)
    }

    @Test func theRequestIsChecked() {
        #expect(CallRequest(["op": "blur", "on": true]) == .blur(true))
        #expect(CallRequest(["op": "blur"]) == nil)
    }
}
