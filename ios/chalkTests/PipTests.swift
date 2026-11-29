import CoreVideo
import Testing
import WebRTC
@testable import chalk

@MainActor
struct PipTests {
    let ann = PipVideo(source: "a|1", key: "a", screen: false)
    let bob = PipVideo(source: "b|1", key: "b", screen: false)
    let share = PipVideo(source: "b|2", key: "b", screen: true)

    @Test func theLargeTileComesBeforeAShareAndAShareBeforeACamera() {
        var c = PipChoice()
        #expect(c.update([], levels: [:], focus: nil, now: 0) == nil)
        #expect(c.update([ann, bob], levels: [:], focus: nil, now: 1) == ann)
        #expect(c.update([ann, bob, share], levels: [:], focus: nil, now: 2) == share)
        #expect(c.update([ann, bob, share], levels: [:], focus: "a|1", now: 3) == ann)
        #expect(c.update([ann, bob], levels: [:], focus: "gone", now: 4) == ann)
        #expect(c.update([bob], levels: [:], focus: nil, now: 5) == bob)
    }

    @Test func aPersonWhoSpeaksLongEnoughIsShownAndStays() {
        var c = PipChoice()
        var now = 0.0
        func step(_ levels: [String: Double], _ n: Int) -> PipVideo? {
            var v: PipVideo?
            for _ in 0..<n { now += 0.25; v = c.update([ann, bob], levels: levels, focus: nil, now: now) }
            return v
        }
        #expect(step([:], 1) == ann)
        #expect(step(["b": 0.3], 4) == ann)
        #expect(step(["b": 0], 2) == ann)
        #expect(step(["b": 0.3], 4) == bob)
        // Both speak: no jump.
        #expect(step(["a": 0.3, "b": 0.3], 12) == bob)
        // Silence keeps the picture.
        #expect(step([:], 12) == bob)
        #expect(step(["a": 0.3], 8) == ann)
        // A noise is no speech.
        #expect(step(["b": 0.01], 12) == ann)
    }

    @Test func anI420PictureIsCopiedRowByRow() throws {
        // An odd size and strides that are larger than the rows.
        let yuv = RTCMutableI420Buffer(width: 5, height: 3, strideY: 8, strideU: 6, strideV: 7)
        for row in 0..<3 { for x in 0..<5 { yuv.mutableDataY[row * 8 + x] = UInt8(row * 10 + x) } }
        for row in 0..<2 { for x in 0..<3 {
            yuv.mutableDataU[row * 6 + x] = UInt8(100 + row * 10 + x)
            yuv.mutableDataV[row * 7 + x] = UInt8(200 + row * 10 + x)
        } }
        var made: CVPixelBuffer?
        CVPixelBufferCreate(nil, 5, 3, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, nil, &made)
        let out = try #require(made)
        #expect(PipRenderer.copy(yuv, into: out))
        CVPixelBufferLockBaseAddress(out, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(out, .readOnly) }
        let y = CVPixelBufferGetBaseAddressOfPlane(out, 0)!.assumingMemoryBound(to: UInt8.self)
        let c = CVPixelBufferGetBaseAddressOfPlane(out, 1)!.assumingMemoryBound(to: UInt8.self)
        let ys = CVPixelBufferGetBytesPerRowOfPlane(out, 0), cs = CVPixelBufferGetBytesPerRowOfPlane(out, 1)
        #expect(y[2 * ys + 4] == 24)
        #expect([c[cs + 4], c[cs + 5]] == [112, 212])
        var other: CVPixelBuffer?
        CVPixelBufferCreate(nil, 6, 4, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, nil, &other)
        #expect(!PipRenderer.copy(yuv, into: try #require(other)))
    }
}
