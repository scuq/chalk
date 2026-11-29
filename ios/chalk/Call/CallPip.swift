import AVKit
import Observation
import SwiftUI
import WebRTC

/// Gives the frames of one video to a sample buffer layer. iOS lets that layer draw in the background. iOS does not let Metal draw there.
/// WebRTC calls it on its own thread.
nonisolated final class PipRenderer: NSObject, RTCVideoRenderer, @unchecked Sendable {
    private let lock = NSLock()
    private let output: AVSampleBufferVideoRenderer
    private var showing = false
    // A still screen share can send no frame for a long time, so the last one stays for the start of the window.
    private var last: RTCVideoFrame?
    private var pool: CVPixelBufferPool?
    private var poolSize = (0, 0)
    private var shape = CGSize.zero
    private var turn = RTCVideoRotation._0
    /// Runs on the main queue with the upright size and the rotation of the picture, when one of them changes.
    private let onShape: @Sendable (CGSize, Int) -> Void

    init(output: AVSampleBufferVideoRenderer, onShape: @escaping @Sendable (CGSize, Int) -> Void) {
        self.output = output
        self.onShape = onShape
    }

    func setSize(_ size: CGSize) {}

    func renderFrame(_ frame: RTCVideoFrame?) {
        guard let frame else { return }
        lock.withLock {
            last = frame
            let side = frame.rotation == ._90 || frame.rotation == ._270
            let size = CGSize(width: Int(side ? frame.height : frame.width), height: Int(side ? frame.width : frame.height))
            if size != shape || frame.rotation != turn {
                shape = size
                turn = frame.rotation
                let degrees = frame.rotation.rawValue, onShape = onShape
                DispatchQueue.main.async { onShape(size, Int(degrees)) }
            }
            if showing { draw(frame) }
        }
    }

    /// Starts or stops the drawing. A start draws the last frame at once.
    func show(_ on: Bool) {
        lock.withLock {
            showing = on
            if on, let last { draw(last) }
        }
    }

    /// Forgets the last frame, for a change to another video.
    func clear() {
        lock.withLock { last = nil }
        output.flush(removingDisplayedImage: true, completionHandler: nil)
    }

    private func draw(_ frame: RTCVideoFrame) {
        if output.status == .failed || output.requiresFlushToResumeDecoding { output.flush() }
        guard let picture = pixels(frame) else { return }
        var format: CMVideoFormatDescription?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: picture, formatDescriptionOut: &format)
        guard let format else { return }
        var timing = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid)
        var sample: CMSampleBuffer?
        CMSampleBufferCreateReadyWithImageBuffer(
            allocator: nil, imageBuffer: picture, formatDescription: format, sampleTiming: &timing, sampleBufferOut: &sample)
        guard let sample else { return }
        if let all = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: true) as? [NSMutableDictionary] {
            all.first?[kCMSampleAttachmentKey_DisplayImmediately as NSString] = true
        }
        output.enqueue(sample)
    }

    /// Returns the picture of frame in a pixel buffer that the layer can draw.
    private func pixels(_ frame: RTCVideoFrame) -> CVPixelBuffer? {
        if let native = frame.buffer as? RTCCVPixelBuffer, !native.requiresCropping(),
           !native.requiresScaling(toWidth: frame.width, height: frame.height) { return native.pixelBuffer }
        let yuv = frame.buffer.toI420()
        let w = Int(yuv.width), h = Int(yuv.height)
        if pool == nil || poolSize != (w, h) {
            pool = nil
            poolSize = (w, h)
            let wanted = [
                kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                kCVPixelBufferWidthKey: w, kCVPixelBufferHeightKey: h,
                kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary,
            ] as CFDictionary
            CVPixelBufferPoolCreate(nil, nil, wanted, &pool)
        }
        guard let pool else { return nil }
        var made: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
        guard let made, Self.copy(yuv, into: made) else { return nil }
        return made
    }

    /// Copies an I420 picture into a pixel buffer of the same size with two planes.
    static func copy(_ yuv: any RTCI420BufferProtocol, into made: CVPixelBuffer) -> Bool {
        let w = Int(yuv.width), h = Int(yuv.height)
        guard CVPixelBufferGetWidth(made) == w, CVPixelBufferGetHeight(made) == h,
              CVPixelBufferGetPlaneCount(made) == 2 else { return false }
        CVPixelBufferLockBaseAddress(made, [])
        defer { CVPixelBufferUnlockBaseAddress(made, []) }
        guard let y = CVPixelBufferGetBaseAddressOfPlane(made, 0)?.assumingMemoryBound(to: UInt8.self),
              let c = CVPixelBufferGetBaseAddressOfPlane(made, 1)?.assumingMemoryBound(to: UInt8.self) else { return false }
        let yStride = CVPixelBufferGetBytesPerRowOfPlane(made, 0), cStride = CVPixelBufferGetBytesPerRowOfPlane(made, 1)
        for row in 0..<h { memcpy(y + row * yStride, yuv.dataY + row * Int(yuv.strideY), w) }
        let cw = (w + 1) / 2
        for row in 0..<(h + 1) / 2 {
            let u = yuv.dataU + row * Int(yuv.strideU), v = yuv.dataV + row * Int(yuv.strideV), to = c + row * cStride
            for column in 0..<cw {
                to[column * 2] = u[column]
                to[column * 2 + 1] = v[column]
            }
        }
        return true
    }
}

/// The content of the PiP window: the picture, or the letter of the person.
final class PipView: UIView {
    let display = AVSampleBufferDisplayLayer()
    let letter = UILabel()
    let name = UILabel()
    var degrees = 0 { didSet { setNeedsLayout() } }

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .black
        display.videoGravity = .resizeAspect
        layer.addSublayer(display)
        letter.textAlignment = .center
        letter.textColor = .white
        letter.backgroundColor = .black
        name.textColor = .white
        name.font = .systemFont(ofSize: 12, weight: .medium)
        name.shadowColor = .black
        addSubview(letter)
        addSubview(name)
    }

    required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        let side = degrees == 90 || degrees == 270
        display.setAffineTransform(.identity)
        display.bounds = CGRect(x: 0, y: 0, width: side ? bounds.height : bounds.width, height: side ? bounds.width : bounds.height)
        display.position = CGPoint(x: bounds.midX, y: bounds.midY)
        display.setAffineTransform(CGAffineTransform(rotationAngle: CGFloat(degrees) * .pi / 180))
        CATransaction.commit()
        letter.frame = bounds
        letter.font = .systemFont(ofSize: max(20, min(bounds.width, bounds.height) * 0.4))
        name.frame = CGRect(x: 10, y: bounds.height - 24, width: max(0, bounds.width - 20), height: 18)
    }
}

/// The picture-in-picture window of a call (140-6).
/// The window starts by itself when the app leaves the screen and a video of another person arrives.
/// The pip button also starts it.
@MainActor
@Observable
final class CallPip: NSObject, AVPictureInPictureControllerDelegate {
    /// True while the window can start: a video arrives, and the device supports it.
    private(set) var possible = false
    private(set) var active = false
    /// iOS reads the frame of this view. It shows nothing and takes no touch.
    @ObservationIgnored let anchor = UIView()
    @ObservationIgnored private var choice = PipChoice()
    @ObservationIgnored private var controller: AVPictureInPictureController?
    @ObservationIgnored private var content: AVPictureInPictureVideoCallViewController?
    @ObservationIgnored private let view = PipView()
    @ObservationIgnored private var renderer: PipRenderer?
    @ObservationIgnored private var track: RTCVideoTrack?
    @ObservationIgnored private var tiles: [CallTile] = []
    @ObservationIgnored private var focus: String?
    /// The user started the window with the button, so it stays in the app.
    @ObservationIgnored private var manual = false
    @ObservationIgnored private var foreground: NSObjectProtocol?

    override init() {
        super.init()
        anchor.isUserInteractionEnabled = false
        anchor.backgroundColor = .clear
        renderer = PipRenderer(output: view.display.sampleBufferRenderer) { [weak self] size, degrees in
            MainActor.assumeIsolated { self?.shape(size, degrees) }
        }
        foreground = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.cameBack() }
        }
    }

    isolated deinit {
        if let foreground { NotificationCenter.default.removeObserver(foreground) }
    }

    /// Takes the description of the call screen. While the screen is hidden, the last one stays.
    func note(_ model: CallViewModel) {
        guard model.mode != "lobby" else { return }
        tiles = model.allTiles
        focus = tiles.first { $0.key == model.focus }?.source
    }

    /// Takes the videos that run. The engine calls it after each audio level report.
    func update(_ videos: [PipVideo], levels: [String: Double], track find: (String) -> RTCVideoTrack?) {
        // A screen share that the user hid has no tile.
        let known = Set(tiles.compactMap(\.source))
        let shown = choice.update(
            videos.filter { !$0.screen || known.contains($0.source) }, levels: levels, focus: focus,
            now: ProcessInfo.processInfo.systemUptime)
        let next = shown.flatMap { find($0.source) }
        if next !== track {
            if let renderer {
                track?.remove(renderer)
                renderer.clear()
                next?.add(renderer)
            }
            track = next
        }
        if let shown {
            let tile = tiles.first { $0.source == shown.source } ?? tiles.first { $0.key == shown.key }
            view.name.text = tile?.name ?? ""
            view.letter.text = tile?.letter ?? ""
        }
        view.letter.isHidden = next != nil
        if next != nil { prepare() }
        controller?.canStartPictureInPictureAutomaticallyFromInline = next != nil
        // An open window stays if the video stops. A closed one must not open without a video.
        // iOS can open it in spite of the flag, so the code drops the controller.
        if next == nil, !active { drop() }
        let can = next != nil && controller != nil
        if can != possible { possible = can }
    }

    /// Ends the window with the call.
    func end() {
        if let renderer { track?.remove(renderer) }
        renderer?.show(false)
        renderer?.clear()
        track = nil
        controller?.stopPictureInPicture()
        drop()
        choice = PipChoice()
        tiles = []
        focus = nil
        manual = false
        possible = false
        active = false
    }

    private func drop() {
        controller?.canStartPictureInPictureAutomaticallyFromInline = false
        controller?.contentSource = nil
        controller = nil
        content = nil
    }

    /// Opens or closes the window, from the button.
    func toggle() {
        guard let controller else { return }
        if controller.isPictureInPictureActive {
            controller.stopPictureInPicture()
        } else {
            manual = true
            controller.startPictureInPicture()
        }
    }

    private func prepare() {
        guard controller == nil, AVPictureInPictureController.isPictureInPictureSupported() else { return }
        let content = AVPictureInPictureVideoCallViewController()
        content.view.backgroundColor = .black
        view.frame = content.view.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        content.view.addSubview(view)
        let controller = AVPictureInPictureController(
            contentSource: .init(activeVideoCallSourceView: anchor, contentViewController: content))
        controller.delegate = self
        self.content = content
        self.controller = controller
        content.preferredContentSize = size
    }

    @ObservationIgnored private var size = CGSize(width: 16 * 20, height: 9 * 20)

    private func shape(_ size: CGSize, _ degrees: Int) {
        guard size.width > 0, size.height > 0 else { return }
        self.size = size
        view.degrees = degrees
        content?.preferredContentSize = size
    }

    private func cameBack() {
        guard !manual, let controller, controller.isPictureInPictureActive else { return }
        controller.stopPictureInPicture()
    }

    // MARK: delegate

    func pictureInPictureControllerWillStartPictureInPicture(_ c: AVPictureInPictureController) {
        guard c === controller else { return }
        active = true
        renderer?.show(true)
    }

    func pictureInPictureControllerDidStopPictureInPicture(_ c: AVPictureInPictureController) {
        guard c === controller else { return }
        active = false
        manual = false
        renderer?.show(false)
    }

    func pictureInPictureController(_ c: AVPictureInPictureController, failedToStartPictureInPictureWithError error: any Error) {
        #if DEBUG
        print("chalk call: pip:", error)
        #endif
        guard c === controller else { return }
        active = false
        manual = false
        renderer?.show(false)
    }
}

/// Puts the view that iOS reads into the window of the app.
struct PipAnchor: UIViewRepresentable {
    let pip: CallPip
    func makeUIView(context: Context) -> UIView { pip.anchor }
    func updateUIView(_ view: UIView, context: Context) {}
}
