import AVFAudio
import Foundation
import WebKit
import WebRTC

// 140-3a: the native call engine. It holds the microphone, one peer
// connection for each peer in the room, and the playback. The page drives it
// through the chalkCall bridge (CallBridge.swift) and keeps the signaling, the
// signal crypto, and the identity key. The engine never sees a key.

/// The errors that a request can return to the page.
enum CallError: Error, CustomStringConvertible {
    case noMicrophone
    case notStarted
    case noPeer(String)
    case peerFailed
    case webRTC(String)

    var description: String {
        switch self {
        case .noMicrophone: "no microphone"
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
            return ["v": CallProtocol.version]
        case .start(let muted):
            try await start(muted: muted)
            return true
        case .stop:
            stop()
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
            if deafened { Self.setReceiving(pc, enabled: false) }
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
            return true
        case .muted(let muted):
            track?.isEnabled = !muted
            return true
        case .deafened(let deafened):
            self.deafened = deafened
            for entry in peers.values { Self.setReceiving(entry.pc, enabled: !deafened) }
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
        stop()
        guard await AVAudioApplication.requestRecordPermission() else { throw CallError.noMicrophone }
        let factory = RTCPeerConnectionFactory()
        let source = factory.audioSource(with: Self.noConstraints)
        let track = factory.audioTrack(with: source, trackId: "chalk-mic")
        track.isEnabled = !muted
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
        speakerOn = true
        applyRoute()
        emit(CallEvent.route(Self.currentOutput()))
        levelTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(CallProtocol.levelSeconds))
                guard !Task.isCancelled, let self else { return }
                await self.sendLevels()
            }
        }
    }

    /// Closes every peer connection and the microphone. A second call does nothing.
    func stop() {
        levelTask?.cancel()
        levelTask = nil
        if let interruptionObserver { NotificationCenter.default.removeObserver(interruptionObserver) }
        interruptionObserver = nil
        if let routeObserver { NotificationCenter.default.removeObserver(routeObserver) }
        routeObserver = nil
        for entry in peers.values { entry.pc.close() }
        peers.removeAll()
        track?.isEnabled = false
        track = nil
        factory = nil
    }

    // MARK: peers

    private func addPeer(key: String, servers: [IceServerSpec], relay: Bool) throws {
        guard let factory, let track else { throw CallError.notStarted }
        peers.removeValue(forKey: key)?.pc.close()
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

    fileprivate func receiverAdded(_ pc: RTCPeerConnection, key: String) {
        if deafened, isCurrent(pc, key: key) { Self.setReceiving(pc, enabled: false) }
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
                levels[key] = max(levels[key] ?? 0, level.doubleValue)
            }
        }
        // The event goes out even with no level: it is the wake-up of the page.
        emit(CallEvent.levels(levels))
    }

    // MARK: audio route

    /// Sets the audio session for the speaker choice.
    ///
    /// With `defaultToSpeaker`, the call plays to the loudspeaker when no headset is
    /// connected. Without it, the call plays to the earpiece. WebRTC applies its own
    /// configuration when it activates the session, so the options go there too.
    private func applyRoute() {
        var options: AVAudioSession.CategoryOptions = [.allowBluetooth]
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

    private static func setReceiving(_ pc: RTCPeerConnection, enabled: Bool) {
        for receiver in pc.receivers where receiver.track?.kind == kRTCMediaStreamTrackKindAudio {
            receiver.track?.isEnabled = enabled
        }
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
        onMain(peerConnection) { $0.receiverAdded(peerConnection, key: key) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}
