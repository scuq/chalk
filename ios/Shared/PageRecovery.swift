import Foundation

/// 143-1: the rule for a web content process that stopped.
struct PageRecovery {
    enum Action: Equatable {
        case reloadNow
        case waitForForeground
        case giveUp
    }

    /// The terminations that end the attempts, when all of them are inside `window`.
    static let limit = 3
    /// The length of the window, in seconds.
    static let window: TimeInterval = 60

    private var times: [TimeInterval] = []
    /// Reports whether a reload waits for the foreground.
    private(set) var waits = false

    /// Records a termination and returns what the app does now.
    /// `now` is a time that never goes back. `callWaits` reports whether a parked call waits for the next page.
    mutating func terminated(at now: TimeInterval, background: Bool, callWaits: Bool) -> Action {
        times.removeAll { now - $0 >= Self.window }
        times.append(now)
        waits = false
        if times.count >= Self.limit {
            times.removeAll()
            return .giveUp
        }
        // A parked call ends after 30 s, so its page cannot wait for the user.
        if background && !callWaits {
            waits = true
            return .waitForForeground
        }
        return .reloadNow
    }

    /// Reports whether the app must reload now. It answers true once for each wait.
    mutating func becameActive() -> Bool {
        defer { waits = false }
        return waits
    }
}
