import Foundation

/// The four ways a microphone decides to be open. The names are those of web/src/voice/vad.ts.
enum MicMode: String {
    case continuous, vad, ptt, ptm
}

/// The settings of the transmit gate, as the page sends them.
struct MicConfig: Equatable {
    var mode = MicMode.continuous
    /// At this level or above it the gate opens.
    var open = 0.2
    /// At this level or below it the gate closes when the hold time is over.
    var close = 0.08
    /// How long the gate stays open after the reason goes away, in seconds.
    var hold = 0.3
}

/// The transmit gate (140-4). It is a port of `nextGate` in web/src/voice/vad.ts, with the same test cases.
struct MicGate: Equatable {
    var open = false
    var holdUntil: TimeInterval = 0

    static let closed = MicGate()

    /// Returns the gate for this moment.
    func next(_ config: MicConfig, level: Double, held: Bool, now: TimeInterval) -> MicGate {
        switch config.mode {
        case .continuous: return MicGate(open: true)
        case .ptm: return MicGate(open: !held)
        case .ptt:
            return held ? MicGate(open: true, holdUntil: now + config.hold) : over(now)
        case .vad:
            if level >= config.open { return MicGate(open: true, holdUntil: now + config.hold) }
            // Between the two levels the gate keeps its state and does not start the hold time again.
            return level <= config.close ? over(now) : self
        }
    }

    private func over(_ now: TimeInterval) -> MicGate {
        open && now < holdUntil ? self : .closed
    }

    /// WebRTC reports the peak of the last 100 ms. The thresholds are for the mean level (RMS) of the web client.
    /// Speech has a peak of about this many times its mean. The number is an estimate.
    static let peakOverMean = 2.0

    /// Returns the level on the scale of the web client, for a peak of WebRTC.
    static func level(peak: Double) -> Double {
        peak.isFinite ? min(max(peak / peakOverMean, 0), 1) : 0
    }
}
