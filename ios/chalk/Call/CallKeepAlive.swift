import Foundation
@preconcurrency import WebRTC

/// Keeps the audio of a call running while the room has no other person.
///
/// 140-3b: in the device test, a person who joined again after the last other
/// person left could not be heard, if the app was in the background.
/// The probable cause is that WebRTC stops the audio with the last peer
/// connection, and iOS does not let an app in the background start the
/// microphone again. The cause is not proven.
/// So a call holds one connection pair inside the app from its start to its end.
/// The receiving side disables its track, so the phone does not play the microphone.
/// As a result, the microphone indicator stays on while the user is alone in a room.
@MainActor
final class CallKeepAlive {
    private let sender: RTCPeerConnection
    private let receiver: RTCPeerConnection
    private let senderDelegate = KeepAliveDelegate()
    private let receiverDelegate = KeepAliveDelegate()

    init?(factory: RTCPeerConnectionFactory, track: RTCAudioTrack) {
        let config = RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        let none = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        guard let sender = factory.peerConnection(with: config, constraints: none, delegate: senderDelegate),
              let receiver = factory.peerConnection(with: config, constraints: none, delegate: receiverDelegate)
        else { return nil }
        self.sender = sender
        self.receiver = receiver
        senderDelegate.other = receiver
        receiverDelegate.other = sender
        sender.add(track, streamIds: ["keep-alive"])
        sender.offer(for: none) { offer, _ in
            guard let offer else { return }
            sender.setLocalDescription(offer) { _ in
                receiver.setRemoteDescription(offer) { _ in
                    receiver.answer(for: none) { answer, _ in
                        guard let answer else { return }
                        receiver.setLocalDescription(answer) { _ in
                            sender.setRemoteDescription(answer) { _ in }
                        }
                    }
                }
            }
        }
    }

    /// Returns the peak of the microphone in the last 100 ms, from 0 to 1, or nil if the statistics have no level. It also moves while the track is off (140-4).
    func microphonePeak() async -> Double? {
        guard let source = sender.senders.first else { return nil }
        let report: RTCStatisticsReport = await withCheckedContinuation { done in
            sender.statistics(for: source) { done.resume(returning: $0) }
        }
        return report.statistics.values.first { $0.type == "media-source" }
            .flatMap { ($0.values["audioLevel"] as? NSNumber)?.doubleValue }
    }

    func close() {
        sender.close()
        receiver.close()
    }
}

/// The delegate of one side of the pair. It gives each ICE candidate to the other side.
nonisolated final class KeepAliveDelegate: NSObject, RTCPeerConnectionDelegate, @unchecked Sendable {
    weak var other: RTCPeerConnection?

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        other?.add(candidate) { _ in }
    }

    func peerConnection(
        _ peerConnection: RTCPeerConnection, didAdd rtpReceiver: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]
    ) {
        rtpReceiver.track?.isEnabled = false
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {
        #if DEBUG
        print("chalk call: keep-alive ice state", newState.rawValue)
        #endif
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}

#if DEBUG
/// Prints when WebRTC starts and stops the audio, and when the audio session does not activate.
/// The log lines can show if the probable cause named in `CallKeepAlive` is right.
nonisolated final class AudioSessionLog: NSObject, RTCAudioSessionDelegate {
    func audioSessionDidStartPlayOrRecord(_ session: RTCAudioSession) {
        print("chalk call: audio started")
    }

    func audioSessionDidStopPlayOrRecord(_ session: RTCAudioSession) {
        print("chalk call: audio stopped")
    }

    func audioSession(_ audioSession: RTCAudioSession, failedToSetActive active: Bool, error: any Error) {
        print("chalk call: audio session set active", active, "failed:", error)
    }
}
#endif
