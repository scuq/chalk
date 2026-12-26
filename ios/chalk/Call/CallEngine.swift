import AVFoundation
import Foundation
import UIKit
import WebKit
import WebRTC

// 140-3a: the native call engine. It holds the microphone, one peer
// connection for each peer in the room, and the playback. The page drives it
// through the `chalkCalls` bridge (CallBridge.swift) and keeps the signaling, the
// signal crypto, and the identity key. The engine never sees a key.

/// The errors that a request can return to the page.
enum CallError: Error, CustomStringConvertible {
    case noMicrophone
    case noCamera
    case background
    case notStarted
    case noPeer(String)
    case peerFailed
    case webRTC(String)

    var description: String {
        switch self {
        case .noMicrophone: "no microphone"
        case .noCamera: "no camera"
        case .background: "the app is in the background"
        case .notStarted: "not started"
        case .noPeer(let key): "no peer \(key)"
        case .peerFailed: "no peer connection"
        case .webRTC(let message): message
        }
    }
}

/// NativeCallEngine is the media of one call. One web view owns one engine.
@MainActor
final class NativeCallEngine {
    private weak var webView: WKWebView?
    private var factory: RTCPeerConnectionFactory?
    private var track: RTCAudioTrack?
    private var peers: [String: (pc: RTCPeerConnection, delegate: PeerDelegate)] = [:]
    private var levelTask: Task<Void, Never>?
    private var interruptionObserver: NSObjectProtocol?
    private var routeObserver: NSObjectProtocol?
    private var deafened = false
    /// 140-3b: the playback of each peer on this device. A key with no entry plays at gain 1, not muted.
    private var peerAudio: [String: (volume: Double, muted: Bool)] = [:]
    /// 140-3b: the downloaded sound files (`soundCache`) and the players that still play (`players`).
    private var soundCache: [URL: Data] = [:]
    private var players: [AVAudioPlayer] = []
    private var keepAlive: CallKeepAlive?
    /// 140-5b: the received videos of each peer, by stream ID, and the last report to the page.
    private var videos: [String: [String: ReceivedVideo]] = [:]
    private var videoReports: [String: [VideoState]] = [:]
    /// 140-5b: the stream of each received audio track, and the playback of the screen shares.
    private var audioStreams: [String: [String: String]] = [:]
    private var screenAudio: [String: (streams: Set<String>, volume: Double, muted: Bool)] = [:]
    #if DEBUG
    private let audioLog = AudioSessionLog()
    #endif
    /// 140-5c: the own camera. It exists from the first use to the end of the call.
    private var camera: CallCamera?
    private var cameraOn = false
    /// The camera track is added to the peer connections. Camera off does not clear it. Leave clears it.
    private var cameraAdded = false
    private var cameraFront = true
    /// 140-7: the page sends it before it opens the camera.
    private var blurOn = false
    /// Counts the camera requests. If a newer request comes during the permission question or an open, the older request does not win.
    private var cameraWish = 0
    private var cameraWanted = false
    /// Runs when a video starts or stops. The call screen then looks again.
    var onVideoChange: () -> Void = {}
    /// 140-6: runs with the audio levels of the peers after each statistics read.
    var onLevels: ([String: Double]) -> Void = { _ in }
    /// 140-6: runs when the call ends.
    var onEnd: () -> Void = {}
    private var budget: (audio: Int, camera: Int)?
    /// 140-4: the transmit gate. The page sends the settings before it joins the room, so nobody hears more than the user wants.
    private var micConfig = MicConfig()
    private var gate = MicGate(open: true)
    private var micMuted = false
    /// 140-9b: the page is away, and the audio waits for it.
    private(set) var parked = false
    /// The page process ended by itself. The page then does not join again if the call was short, so a crash cannot loop.
    private var pageCrashed = false
    private var parkTask: Task<Void, Never>?
    /// True while the keyboard key (reported by the page) or the hold button of the call screen is down.
    private var keyHeld = false
    private var buttonHeld = false
    private var metering = false
    private var micTask: Task<Void, Never>?
    /// The time between two looks at the microphone level, in seconds. The start of a word can be cut before the gate looks.
    private static let micSeconds = 0.05
    private var appObservers: [NSObjectProtocol] = []
    /// The loudspeaker is the default, so a phone away from the ear plays the call.
    private var speakerOn = true

    /// Sets the web view that receives the events.
    func attach(_ view: WKWebView?) {
        webView = view
    }

    /// Does one request and returns its reply for the page.
    func handle(_ request: CallRequest) async throws -> Any {
        switch request {
        case .hello:
            return ["v": CallProtocol.version, "camera": true, "mic": true, "blur": true, "view": CallViewModel.version, "park": true, "parked": parked, "crashed": parked && pageCrashed]
        case .start(let muted):
            try await start(muted: muted)
            return true
        case .stop:
            stop()
            return true
        case .park:
            park()
            return true
        case .peer(let key, let servers, let relay):
            try addPeer(key: key, servers: servers, relay: relay)
            return true
        case .offer(let key):
            let pc = try peer(key)
            let sdp = try await describe { done in pc.offer(for: Self.noConstraints, completionHandler: done) }
            return ["sdp": sdp.sdp, "state": Self.name(pc.signalingState)]
        case .answer(let key):
            let pc = try peer(key)
            let sdp = try await describe { done in pc.answer(for: Self.noConstraints, completionHandler: done) }
            return ["sdp": sdp.sdp, "state": Self.name(pc.signalingState)]
        case .local(let key, let kind, let sdp):
            let pc = try peer(key)
            try await apply { done in pc.setLocalDescription(Self.description(kind, sdp), completionHandler: done) }
            return ["state": Self.name(pc.signalingState), "sdp": pc.localDescription?.sdp as Any? ?? NSNull()]
        case .remote(let key, let kind, let sdp):
            let pc = try peer(key)
            try await apply { done in pc.setRemoteDescription(Self.description(kind, sdp), completionHandler: done) }
            applyPlayback(pc, key: key)
            return ["state": Self.name(pc.signalingState), "sdp": pc.localDescription?.sdp as Any? ?? NSNull()]
        case .candidate(let key, let spec):
            let pc = try peer(key)
            // The Objective-C API has no end-of-candidates call, so the engine ignores the end marker.
            guard let spec else { return true }
            let candidate = RTCIceCandidate(sdp: spec.candidate, sdpMLineIndex: spec.sdpMLineIndex, sdpMid: spec.sdpMid)
            try await apply { done in pc.add(candidate, completionHandler: done) }
            return true
        case .close(let key):
            peers.removeValue(forKey: key)?.pc.close()
            forget(key)
            peerAudio.removeValue(forKey: key)
            return true
        case .muted(let muted):
            micMuted = muted
            applyGate()
            return true
        case .deafened(let deafened):
            self.deafened = deafened
            for (key, entry) in peers { applyPlayback(entry.pc, key: key) }
            return true
        case .volume(let key, let volume, let muted):
            peerAudio[key] = (volume, muted)
            if let pc = peers[key]?.pc { applyPlayback(pc, key: key) }
            return true
        case .screenVolume(let key, let streams, let volume, let muted):
            screenAudio[key] = (Set(streams), volume, muted)
            if let pc = peers[key]?.pc { applyPlayback(pc, key: key) }
            return true
        case .camera(let on, let front):
            try await setCamera(on: on, front: front)
            return true
        case .blur(let on):
            blurOn = on
            camera?.blurred = on
            return true
        case .budget(let audio, let camera):
            budget = (audio, camera)
            for entry in peers.values { applyBudget(entry.pc) }
            return true
        case .mic(let config):
            micConfig = config
            gate = MicGate.closed.next(config, level: 0, held: keyHeld || buttonHeld, now: ProcessInfo.processInfo.systemUptime)
            applyGate()
            emit(CallEvent.gate(open: gate.open))
            runMic()
            return true
        case .key(let held):
            keyHeld = held
            stepGate(level: nil)
            return true
        case .meter(let on):
            metering = on
            runMic()
            return true
        case .stats:
            return await statistics()
        case .sound(let url, let volume):
            try await playSound(url, volume: volume)
            return true
        case .speaker(let on):
            speakerOn = on
            applyRoute()
            emit(CallEvent.route(Self.currentOutput()))
            return true
        }
    }

    // MARK: start and stop

    private func start(muted: Bool) async throws {
        if parked, factory != nil {
            unpark(muted: muted)
            return
        }
        stop()
        // 140-9b: here a start would give a call with a silent microphone.
        if UIApplication.shared.applicationState == .background { throw CallError.background }
        guard await AVAudioApplication.requestRecordPermission() else { throw CallError.noMicrophone }
        // 140-5b: the factory without arguments decodes H.264 only. A browser can send VP8, VP9, or AV1 too.
        let factory = RTCPeerConnectionFactory(
            encoderFactory: RTCDefaultVideoEncoderFactory(), decoderFactory: RTCDefaultVideoDecoderFactory())
        let source = factory.audioSource(with: Self.noConstraints)
        let track = factory.audioTrack(with: source, trackId: "chalk-mic")
        track.isEnabled = !muted
        micMuted = muted
        self.factory = factory
        self.track = track
        deafened = false
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard raw == AVAudioSession.InterruptionType.began.rawValue else { return }
            MainActor.assumeIsolated { self?.emit(CallEvent.interrupted) }
        }
        routeObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.emit(CallEvent.route(Self.currentOutput())) }
        }
        appObservers = [
            (UIApplication.didEnterBackgroundNotification, true), (UIApplication.willEnterForegroundNotification, false),
        ].map { name, background in
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.appMoved(background: background) }
            }
        }
        #if DEBUG
        RTCAudioSession.sharedInstance().add(audioLog)
        #endif
        speakerOn = true
        applyRoute()
        #if targetEnvironment(simulator)
        // 140-5a: in the simulator, a system sound that starts with the microphone
        // can stall the audio, and AudioToolbox then ends the app after 9 s.
        // An active session and a 1 s wait let the audio device build first.
        try? AVAudioSession.sharedInstance().setActive(true)
        try? await Task.sleep(for: .seconds(1))
        #endif
        guard let keepAlive = CallKeepAlive(factory: factory, track: track) else {
            stop()
            throw CallError.peerFailed
        }
        self.keepAlive = keepAlive
        emit(CallEvent.route(Self.currentOutput()))
        levelTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(CallProtocol.levelSeconds))
                guard !Task.isCancelled, let self else { return }
                await self.sendLevels()
            }
        }
    }

    /// Closes the peers, and keeps the microphone and the audio session, silent, for the next start (140-9b).
    /// iOS does not let an app in the background open the microphone again.
    func park(crashed: Bool = false) {
        guard factory != nil, !parked else { return }
        parked = true
        pageCrashed = crashed
        micTask?.cancel()
        micTask = nil
        metering = false
        keyHeld = false
        buttonHeld = false
        track?.isEnabled = false
        camera?.stop()
        cameraOn = false
        cameraAdded = false
        cameraWanted = false
        cameraWish += 1
        onVideoChange()
        budget = nil
        for entry in peers.values { entry.pc.close() }
        for key in peers.keys { forget(key) }
        peers.removeAll()
        peerAudio.removeAll()
        parkTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(CallProtocol.parkSeconds))
            guard !Task.isCancelled, let self, self.parked else { return }
            self.stop()
        }
        #if DEBUG
        print("chalk call: parked")
        #endif
    }

    /// Gives the running audio to a new call. The page sends the gate next, before it joins the room.
    private func unpark(muted: Bool) {
        parkTask?.cancel()
        parkTask = nil
        parked = false
        deafened = false
        micMuted = muted
        applyGate()
        runMic()
        emit(CallEvent.route(Self.currentOutput()))
        #if DEBUG
        print("chalk call: taken over")
        #endif
    }

    /// Closes every peer connection and the microphone. A second call does nothing.
    func stop() {
        parkTask?.cancel()
        parkTask = nil
        parked = false
        micTask?.cancel()
        micTask = nil
        micConfig = MicConfig()
        gate = MicGate(open: true)
        keyHeld = false
        buttonHeld = false
        metering = false
        levelTask?.cancel()
        levelTask = nil
        if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
        interruptionObserver = nil
        if let routeObserver { NotificationCenter.default.removeObserver(routeObserver) }
        routeObserver = nil
        for observer in appObservers { NotificationCenter.default.removeObserver(observer) }
        appObservers = []
        camera?.stop()
        camera = nil
        cameraOn = false
        cameraAdded = false
        cameraWanted = false
        cameraWish += 1
        onVideoChange()
        onEnd()
        budget = nil
        for entry in peers.values { entry.pc.close() }
        for key in peers.keys { forget(key) }
        peers.removeAll()
        keepAlive?.close()
        keepAlive = nil
        #if DEBUG
        RTCAudioSession.sharedInstance().remove(audioLog)
        #endif
        peerAudio.removeAll()
        // The players stay: the leave sound plays while the call stops.
        track?.isEnabled = false
        track = nil
        factory = nil
    }

    // MARK: peers

    private func addPeer(key: String, servers: [IceServerSpec], relay: Bool) throws {
        guard let factory, let track, !parked else { throw CallError.notStarted }
        peers.removeValue(forKey: key)?.pc.close()
        forget(key)
        let config = RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        config.bundlePolicy = .maxBundle
        config.iceTransportPolicy = relay ? .relay : .all
        config.iceServers = servers.map { RTCIceServer(urlStrings: $0.urls, username: $0.username, credential: $0.credential) }
        let delegate = PeerDelegate(key: key, engine: self)
        guard let pc = factory.peerConnection(with: config, constraints: Self.noConstraints, delegate: delegate) else {
            throw CallError.peerFailed
        }
        pc.add(track, streamIds: ["chalk"])
        if cameraAdded, let camera {
            pc.add(camera.track, streamIds: ["chalk"])
            peers[key] = (pc, delegate)
            applyBudget(pc)
            return
        }
        // 140-5b: an answer cannot add a video that the offer has no line for.
        let receive = RTCRtpTransceiverInit()
        receive.direction = .recvOnly
        pc.addTransceiver(of: .video, init: receive)
        peers[key] = (pc, delegate)
    }

    private func peer(_ key: String) throws -> RTCPeerConnection {
        guard let entry = peers[key] else { throw CallError.noPeer(key) }
        return entry.pc
    }

    /// Reports whether pc is still the connection of key. A delegate call of a closed connection is dropped.
    fileprivate func isCurrent(_ pc: RTCPeerConnection, key: String) -> Bool {
        peers[key]?.pc === pc
    }

    fileprivate func receiverAdded(_ pc: RTCPeerConnection, _ receiver: RTCRtpReceiver, stream: String?, key: String) {
        guard isCurrent(pc, key: key) else { return }
        if let track = receiver.track as? RTCVideoTrack, let stream {
            removeVideo(receiver.receiverId, key: key)
            videos[key]?[stream]?.detach()
            let watcher = FrameWatcher()
            track.add(watcher)
            videos[key, default: [:]][stream] = ReceivedVideo(receiverID: receiver.receiverId, track: track, watcher: watcher)
        } else if let track = receiver.track as? RTCAudioTrack, let stream {
            audioStreams[key, default: [:]][track.trackId] = stream
        }
        applyPlayback(pc, key: key)
    }

    fileprivate func receiverRemoved(_ receiver: RTCRtpReceiver, key: String) {
        removeVideo(receiver.receiverId, key: key)
        if let id = receiver.track?.trackId { audioStreams[key]?[id] = nil }
        reportVideos(key)
    }

    private func removeVideo(_ receiverID: String, key: String) {
        for (stream, video) in videos[key] ?? [:] where video.receiverID == receiverID {
            video.detach()
            videos[key]?[stream] = nil
        }
    }

    /// Forgets the videos and the screen audio of key.
    private func forget(_ key: String) {
        for video in (videos[key] ?? [:]).values { video.detach() }
        videos[key] = nil
        videoReports[key] = nil
        audioStreams[key] = nil
        screenAudio[key] = nil
    }

    /// Returns the received video that source of the view model names.
    func video(_ source: String) -> RTCVideoTrack? {
        if source == VideoSource.own { return cameraOn ? camera?.track : nil }
        for (key, streams) in videos {
            for (stream, video) in streams where VideoSource.name(key: key, stream: stream) == source { return video.track }
        }
        return nil
    }

    /// Tells the page which videos of key arrive, if that changed.
    private func reportVideos(_ key: String) {
        let now = ProcessInfo.processInfo.systemUptime
        let report = (videos[key] ?? [:]).map { $1.watcher.state(id: $0, now: now) }.sorted { $0.id < $1.id }
        guard report != videoReports[key] ?? [] else { return }
        videoReports[key] = report
        onVideoChange()
        emit(CallEvent.videos(key: key, videos: report))
    }

    // MARK: camera

    /// Opens, turns, or closes the own camera. The newest request wins. After the first open, the page must send a new offer to each peer.
    private func setCamera(on: Bool, front: Bool) async throws {
        guard let factory, !parked else { throw CallError.notStarted }
        cameraWish += 1
        let wish = cameraWish
        cameraWanted = on
        guard on else {
            cameraOn = false
            camera?.stop()
            onVideoChange()
            return
        }
        #if !targetEnvironment(simulator)
        guard await AVCaptureDevice.requestAccess(for: .video) else { throw CallError.noCamera }
        #endif
        // The call can end while the system asks.
        guard self.factory === factory else { throw CallError.notStarted }
        // A newer request came while the system asked.
        guard wish == cameraWish else { return }
        // The camera is stored before it opens. A second request must not make a second camera, which nothing would close.
        let camera = self.camera ?? CallCamera(factory: factory)
        self.camera = camera
        camera.blurred = blurOn
        try await camera.start(front: front)
        guard self.factory === factory else {
            camera.stop()
            throw CallError.notStarted
        }
        // A newer request came during the open. If it closed the camera, this open must not win.
        guard wish == cameraWish else {
            if !cameraWanted { camera.stop() }
            return
        }
        cameraOn = true
        onVideoChange()
        cameraFront = front
        if !cameraAdded {
            cameraAdded = true
            // The stream is the one of the microphone. That tells a web client that this is the camera.
            for entry in peers.values {
                entry.pc.add(camera.track, streamIds: ["chalk"])
                applyBudget(entry.pc)
            }
        }
        // The app can be in the background by now.
        if UIApplication.shared.applicationState == .background { appMoved(background: true) }
    }

    /// iOS takes the camera from an app in the background. The peers get a black picture and not a frozen one.
    private func appMoved(background: Bool) {
        guard cameraOn, let camera else { return }
        if background {
            camera.stop()
            emit(CallEvent.camera(running: false))
        } else {
            Task { [weak self] in
                guard let self, self.cameraOn, self.camera === camera else { return }
                let wish = self.cameraWish
                do {
                    try await camera.start(front: self.cameraFront)
                    guard self.cameraOn || wish == self.cameraWish else { return camera.stop() }
                    self.emit(CallEvent.camera(running: true))
                } catch {
                    print("chalk call: camera:", error)
                }
            }
        }
    }

    /// Sets the highest bit rates of the senders of pc. A low camera rate makes the picture smaller (see cameraScale).
    private func applyBudget(_ pc: RTCPeerConnection) {
        guard let budget else { return }
        for sender in pc.senders {
            guard let kind = sender.track?.kind else { continue }
            let parameters = sender.parameters
            for encoding in parameters.encodings {
                if kind == kRTCMediaStreamTrackKindAudio {
                    encoding.maxBitrateBps = NSNumber(value: budget.audio)
                } else {
                    encoding.maxBitrateBps = NSNumber(value: budget.camera)
                    encoding.maxFramerate = NSNumber(value: CallCamera.fps)
                    encoding.scaleResolutionDownBy = NSNumber(value: CallProtocol.cameraScale(budget.camera))
                }
            }
            sender.parameters = parameters
        }
    }

    // MARK: events

    fileprivate func emit(_ detail: [String: Any]) {
        webView?.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent(name, { detail: detail }));",
            arguments: ["name": CallProtocol.eventName, "detail": detail],
            in: nil, in: .page, completionHandler: nil)
    }

    private func sendLevels() async {
        var levels: [String: Double] = [:]
        for (key, entry) in peers {
            let report: RTCStatisticsReport = await withCheckedContinuation { done in
                entry.pc.statistics { done.resume(returning: $0) }
            }
            for stat in report.statistics.values where stat.type == "inbound-rtp" {
                guard (stat.values["kind"] as? String) == "audio",
                      let level = stat.values["audioLevel"] as? NSNumber else { continue }
                // The program audio of a screen share is not the voice of the person.
                if let id = stat.values["trackIdentifier"] as? String, isScreenAudio(id, key: key) { continue }
                levels[key] = max(levels[key] ?? 0, level.doubleValue)
            }
        }
        // The event goes out even with no level: it is the wake-up of the page.
        emit(CallEvent.levels(levels))
        for key in peers.keys { reportVideos(key) }
        // The call can end while the statistics are read.
        if factory != nil { onLevels(levels) }
    }

    /// Returns the received videos that have a picture. A still screen share counts from its first frame on.
    func pipVideos() -> [PipVideo] {
        let now = ProcessInfo.processInfo.systemUptime
        return videos.sorted { $0.key < $1.key }.flatMap { key, streams in
            streams.sorted { $0.key < $1.key }.compactMap { stream, video in
                let state = video.watcher.state(id: stream, now: now)
                let screen = screenAudio[key]?.streams.contains(stream) ?? false
                guard screen ? state.seen : state.fresh else { return nil }
                return PipVideo(source: VideoSource.name(key: key, stream: stream), key: key, screen: screen)
            }
        }
    }

    private func isScreenAudio(_ trackID: String, key: String) -> Bool {
        guard let stream = audioStreams[key]?[trackID] else { return false }
        return screenAudio[key]?.streams.contains(stream) ?? false
    }

    // MARK: diagnostics

    private static let statTypes: Set<String> = [
        "transport", "candidate-pair", "local-candidate", "remote-candidate", "inbound-rtp", "outbound-rtp", "codec",
    ]

    /// Returns the entries of seven types of an RTCStatsReport for each peer, and the cost of the blur (140-9c).
    private func statistics() async -> [String: Any] {
        var out: [String: [[String: Any]]] = [:]
        for (key, entry) in peers {
            let report: RTCStatisticsReport = await withCheckedContinuation { done in
                entry.pc.statistics { done.resume(returning: $0) }
            }
            out[key] = report.statistics.values.filter { Self.statTypes.contains($0.type) }.map { stat in
                var one: [String: Any] = ["id": stat.id, "type": stat.type]
                for (name, value) in stat.values where value is NSString || value is NSNumber { one[name] = value }
                return one
            }
        }
        var reply: [String: Any] = ["peers": out, "blur": NSNull()]
        if let cost = camera?.blurCost { reply["blur"] = ["ms": cost.ms, "fast": cost.fast] }
        return reply
    }

    // MARK: transmit gate

    /// The hold button of the call screen.
    func setButton(held: Bool) {
        guard factory != nil, !parked, held != buttonHeld else { return }
        buttonHeld = held
        stepGate(level: nil)
    }

    private func applyGate() {
        track?.isEnabled = !parked && !micMuted && gate.open
    }

    /// Decides again. Without a level, only the key and the time count.
    private func stepGate(level: Double?) {
        // A key says nothing about the level, so it must not move a gate that follows the level.
        if micConfig.mode == .vad, level == nil { return }
        let next = gate.next(
            micConfig, level: level ?? 0, held: keyHeld || buttonHeld, now: ProcessInfo.processInfo.systemUptime)
        let changed = next.open != gate.open
        gate = next
        guard changed else { return }
        applyGate()
        emit(CallEvent.gate(open: gate.open))
    }

    /// Looks at the microphone while the gate or the meter needs it.
    private func runMic() {
        let needed = metering || micConfig.mode == .vad || micConfig.mode == .ptt
        guard needed else {
            micTask?.cancel()
            micTask = nil
            return
        }
        guard micTask == nil, factory != nil else { return }
        micTask = Task { @MainActor [weak self] in
            var last = 0.0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(Self.micSeconds))
                guard !Task.isCancelled, let self else { return }
                var level: Double?
                if self.metering || self.micConfig.mode == .vad {
                    let peak = await self.keepAlive?.microphonePeak()
                    // The call can end while the statistics are read.
                    guard !Task.isCancelled else { return }
                    // Without a level the gate must close, so a failure counts as silence.
                    level = self.micMuted ? 0 : MicGate.level(peak: peak ?? 0)
                }
                self.stepGate(level: level)
                let now = ProcessInfo.processInfo.systemUptime
                if self.metering, let level, now - last >= 0.09 {
                    last = now
                    self.emit(CallEvent.mic(level: level))
                }
            }
        }
    }

    // MARK: audio route

    /// Sets the audio session for the speaker choice.
    ///
    /// With `defaultToSpeaker`, the call plays to the loudspeaker when no headset is
    /// connected. Without it, the call plays to the earpiece. WebRTC applies its own
    /// configuration when it activates the session, so the options go there too.
    private func applyRoute() {
        var options: AVAudioSession.CategoryOptions = [.allowBluetoothHFP]
        if speakerOn { options.insert(.defaultToSpeaker) }
        let config = RTCAudioSessionConfiguration.webRTC()
        config.categoryOptions = options
        RTCAudioSessionConfiguration.setWebRTC(config)
        let session = RTCAudioSession.sharedInstance()
        session.lockForConfiguration()
        defer { session.unlockForConfiguration() }
        do {
            try session.setCategory(.playAndRecord, with: options)
            try session.setMode(.voiceChat)
            try session.overrideOutputAudioPort(speakerOn ? .speaker : .none)
        } catch {
            print("chalk call: audio route:", error)
        }
    }

    /// Returns the name of the current output, in the words of the page.
    private static func currentOutput() -> String {
        guard let port = AVAudioSession.sharedInstance().currentRoute.outputs.first?.portType else { return "other" }
        switch port {
        case .builtInSpeaker: return "speaker"
        case .builtInReceiver: return "receiver"
        case .headphones, .usbAudio: return "headphones"
        case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE: return "bluetooth"
        default: return "other"
        }
    }

    // MARK: helpers

    private static let noConstraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)

    private static func description(_ kind: SdpKind, _ sdp: String) -> RTCSessionDescription {
        RTCSessionDescription(type: kind == .offer ? .offer : .answer, sdp: sdp)
    }

    /// Applies deafen and the playback of key to the received audio of pc.
    ///
    /// A deafened call or a peer muted on this device plays nothing. Otherwise the
    /// gain of the received audio is the volume of the peer (WebRTC accepts 0...10).
    private func applyPlayback(_ pc: RTCPeerConnection, key: String) {
        let pref = peerAudio[key] ?? (1, false)
        for receiver in pc.receivers {
            guard let track = receiver.track as? RTCAudioTrack else { continue }
            let screen = isScreenAudio(track.trackId, key: key) ? screenAudio[key] : nil
            track.isEnabled = !deafened && !(screen?.muted ?? pref.muted)
            track.source.volume = screen?.volume ?? pref.volume
        }
    }

    // MARK: sounds

    /// Plays one sound file. The first play of a url downloads it. Later plays use the copy in memory.
    private func playSound(_ url: URL, volume: Double) async throws {
        let data: Data
        if let cached = soundCache[url] {
            data = cached
        } else {
            let (body, response) = try await URLSession.shared.data(from: url, delegate: RefuseRedirects())
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw CallError.webRTC("sound not found") }
            soundCache[url] = body
            data = body
        }
        players.removeAll { !$0.isPlaying }
        let player = try AVAudioPlayer(data: data)
        player.volume = Float(volume)
        player.prepareToPlay()
        player.play()
        players.append(player)
    }

    private func describe(
        _ body: (@escaping @Sendable (RTCSessionDescription?, Error?) -> Void) -> Void
    ) async throws -> RTCSessionDescription {
        try await withCheckedThrowingContinuation { done in
            body { sdp, error in
                if let sdp { done.resume(returning: sdp) } else {
                    done.resume(throwing: CallError.webRTC(error?.localizedDescription ?? "no description"))
                }
            }
        }
    }

    private func apply(_ body: (@escaping @Sendable (Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            body { error in
                if let error { done.resume(throwing: CallError.webRTC(error.localizedDescription)) } else {
                    done.resume()
                }
            }
        }
    }

    nonisolated static func name(_ state: RTCSignalingState) -> String {
        switch state {
        case .stable: "stable"
        case .haveLocalOffer: "have-local-offer"
        case .haveLocalPrAnswer: "have-local-pranswer"
        case .haveRemoteOffer: "have-remote-offer"
        case .haveRemotePrAnswer: "have-remote-pranswer"
        case .closed: "closed"
        @unknown default: "closed"
        }
    }

    nonisolated static func name(_ state: RTCPeerConnectionState) -> String {
        switch state {
        case .new: "new"
        case .connecting: "connecting"
        case .connected: "connected"
        case .disconnected: "disconnected"
        case .failed: "failed"
        case .closed: "closed"
        @unknown default: "failed"
        }
    }
}

/// Refuses every redirect, so that a sound download cannot leave the server origin.
/// The download then ends with the status of the redirect.
nonisolated final class RefuseRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

/// The delegate of one peer connection. WebRTC calls it on its own thread, so
/// each call moves to the main actor before it touches the engine.
nonisolated final class PeerDelegate: NSObject, RTCPeerConnectionDelegate, @unchecked Sendable {
    let key: String
    weak var engine: NativeCallEngine?

    init(key: String, engine: NativeCallEngine) {
        self.key = key
        self.engine = engine
    }

    private func onMain(_ pc: RTCPeerConnection, _ body: @escaping @MainActor (NativeCallEngine) -> Void) {
        let key = key
        Task { @MainActor [weak engine] in
            guard let engine, engine.isCurrent(pc, key: key) else { return }
            body(engine)
        }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        let spec = CandidateSpec(candidate: candidate.sdp, sdpMid: candidate.sdpMid,
                                 sdpMLineIndex: candidate.sdpMLineIndex)
        let key = key
        onMain(peerConnection) { $0.emit(CallEvent.ice(key: key, candidate: spec)) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {
        guard newState == .complete else { return }
        let key = key
        onMain(peerConnection) { $0.emit(CallEvent.ice(key: key, candidate: nil)) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCPeerConnectionState) {
        let key = key
        let name = NativeCallEngine.name(newState)
        onMain(peerConnection) { $0.emit(CallEvent.state(key: key, state: name)) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {
        let key = key
        let name = NativeCallEngine.name(stateChanged)
        onMain(peerConnection) { $0.emit(CallEvent.signaling(key: key, state: name)) }
    }

    func peerConnection(
        _ peerConnection: RTCPeerConnection, didAdd rtpReceiver: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]
    ) {
        let key = key
        let stream = mediaStreams.first?.streamId
        onMain(peerConnection) { $0.receiverAdded(peerConnection, rtpReceiver, stream: stream, key: key) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove rtpReceiver: RTCRtpReceiver) {
        let key = key
        onMain(peerConnection) { $0.receiverRemoved(rtpReceiver, key: key) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}
