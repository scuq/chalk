import CoreImage
import Vision
import WebRTC

/// Blurs the room behind the person in the camera pictures (140-7).
///
/// It fails toward privacy: without a mask of the person, the whole picture is blurred,
/// and a picture that cannot be drawn is not sent.
nonisolated final class CameraBlur: @unchecked Sendable {
    /// The strength of the blur for a picture whose short side is 720 pixels. The same as in the web client.
    static let sigmaAt720 = 14.0
    /// The background is blurred at a part of its size. That costs less and looks the same.
    private static let shrink = 0.25
    /// If a picture costs more than this on average, the mask changes to the fast quality. The blur never turns itself off.
    private static let slowSeconds = 0.045

    private let queue = DispatchQueue(label: "chalk.camera.blur", qos: .userInteractive)
    private let lock = NSLock()
    private var busy = false
    private var last = (0.0, false)

    /// The smoothed cost of one picture in ms, and if the simple mask is in use (140-9c).
    var spent: (ms: Double, fast: Bool) { lock.withLock { last } }
    // Only the queue uses these.
    private let context = CIContext(options: [.workingColorSpace: NSNull(), .cacheIntermediates: false])
    private let request = VNGeneratePersonSegmentationRequest()
    private var pool: CVPixelBufferPool?
    private var poolShape = (0, 0, OSType(0))
    private var cost = 0.0
    /// Makes the mask. The tests replace it.
    private let mask: (@Sendable (CVPixelBuffer, CGImagePropertyOrientation) -> CVPixelBuffer?)?

    init(mask: (@Sendable (CVPixelBuffer, CGImagePropertyOrientation) -> CVPixelBuffer?)? = nil) {
        self.mask = mask
        request.qualityLevel = .balanced
        request.outputPixelFormat = kCVPixelFormatType_OneComponent8
    }

    /// Blurs frame and gives the result to done on another thread. A picture that comes while one is in work is dropped.
    func submit(_ frame: RTCVideoFrame, done: @escaping @Sendable (RTCVideoFrame) -> Void) {
        let free = lock.withLock {
            if busy { return false }
            busy = true
            return true
        }
        guard free else { return }
        nonisolated(unsafe) let frame = frame
        queue.async { [self] in
            let start = ProcessInfo.processInfo.systemUptime
            let out = autoreleasepool { blurred(frame) }
            cost = cost == 0 ? 0 : cost * 0.9 + (ProcessInfo.processInfo.systemUptime - start) * 0.1
            // The first pictures load the model and say nothing about the cost.
            if cost == 0 { cost = 0.001 }
            if cost > Self.slowSeconds, request.qualityLevel == .balanced {
                request.qualityLevel = .fast
                #if DEBUG
                print("chalk call: blur uses the fast mask,", Int(cost * 1000), "ms")
                #endif
            }
            let now = (cost * 1000, request.qualityLevel == .fast)
            lock.withLock {
                busy = false
                last = now
            }
            if let out { done(out) }
        }
    }

    /// Returns the upright picture with the room blurred, or nil if it cannot be drawn.
    func blurred(_ frame: RTCVideoFrame) -> RTCVideoFrame? {
        guard let input = (frame.buffer as? RTCCVPixelBuffer)?.pixelBuffer else { return nil }
        let orientation = Self.orientation(frame.rotation)
        let image = CIImage(cvPixelBuffer: input).oriented(orientation)
        let area = image.extent
        let w = Int(area.width), h = Int(area.height)
        guard w > 0, h > 0, let made = buffer(w, h, like: input) else { return nil }
        let sigma = Self.sigmaAt720 * Double(min(w, h)) / 720 * Self.shrink
        let room = image
            .transformed(by: CGAffineTransform(scaleX: Self.shrink, y: Self.shrink))
            .clampedToExtent()
            .applyingGaussianBlur(sigma: max(1, sigma))
            .transformed(by: CGAffineTransform(scaleX: 1 / Self.shrink, y: 1 / Self.shrink))
            .cropped(to: area)
        var result = room
        if let person = mask.map({ $0(input, orientation) }) ?? segment(input, orientation) {
            let m = CIImage(cvPixelBuffer: person)
            let scaled = m.transformed(by: CGAffineTransform(scaleX: area.width / m.extent.width, y: area.height / m.extent.height))
            result = image.applyingFilter("CIBlendWithRedMask", parameters: [
                kCIInputBackgroundImageKey: room, kCIInputMaskImageKey: scaled,
            ]).cropped(to: area)
        }
        do {
            let task = try context.startTask(toRender: result, to: CIRenderDestination(pixelBuffer: made))
            _ = try task.waitUntilCompleted()
        } catch { return nil }
        CVBufferPropagateAttachments(input, made)
        return RTCVideoFrame(buffer: RTCCVPixelBuffer(pixelBuffer: made), rotation: ._0, timeStampNs: frame.timeStampNs)
    }

    private func segment(_ input: CVPixelBuffer, _ orientation: CGImagePropertyOrientation) -> CVPixelBuffer? {
        do {
            try VNImageRequestHandler(cvPixelBuffer: input, orientation: orientation).perform([request])
        } catch {
            return nil
        }
        return request.results?.first?.pixelBuffer
    }

    /// Returns how a picture must turn to be upright.
    static func orientation(_ rotation: RTCVideoRotation) -> CGImagePropertyOrientation {
        switch rotation {
        case ._90: .right
        case ._180: .down
        case ._270: .left
        default: .up
        }
    }

    private func buffer(_ w: Int, _ h: Int, like input: CVPixelBuffer) -> CVPixelBuffer? {
        let format = CVPixelBufferGetPixelFormatType(input)
        if pool == nil || poolShape != (w, h, format) {
            pool = nil
            poolShape = (w, h, format)
            let wanted = [
                kCVPixelBufferPixelFormatTypeKey: format, kCVPixelBufferWidthKey: w, kCVPixelBufferHeightKey: h,
                kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary, kCVPixelBufferMetalCompatibilityKey: true,
            ] as CFDictionary
            CVPixelBufferPoolCreate(nil, nil, wanted, &pool)
        }
        guard let pool else { return nil }
        var made: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
        return made
    }
}
