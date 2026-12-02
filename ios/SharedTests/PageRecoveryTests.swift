import Foundation
import Testing
#if os(iOS)
@testable import chalk
#else
@testable import chalkMac
#endif

// #expect cannot call a mutating method, so the rule is in a class.
@MainActor
private final class Rig {
    private var rule = PageRecovery()

    func terminated(at now: TimeInterval, background: Bool, callWaits: Bool) -> PageRecovery.Action {
        rule.terminated(at: now, background: background, callWaits: callWaits)
    }

    func becameActive() -> Bool { rule.becameActive() }
}

@MainActor
struct PageRecoveryTests {
    @Test func foregroundReloadsAtOnce() {
        let r = Rig()
        #expect(r.terminated(at: 0, background: false, callWaits: false) == .reloadNow)
        #expect(!r.becameActive())
    }

    @Test func backgroundReloadsOnceWhenActive() {
        let r = Rig()
        #expect(r.terminated(at: 0, background: true, callWaits: false) == .waitForForeground)
        #expect(r.becameActive())
        #expect(!r.becameActive())
    }

    @Test func parkedCallDoesNotWait() {
        let r = Rig()
        #expect(r.terminated(at: 0, background: true, callWaits: true) == .reloadNow)
        #expect(!r.becameActive())
    }

    @Test func thirdTerminationInTheWindowGivesUp() {
        let r = Rig()
        #expect(r.terminated(at: 0, background: false, callWaits: false) == .reloadNow)
        #expect(r.terminated(at: 30, background: false, callWaits: false) == .reloadNow)
        #expect(r.terminated(at: 59.9, background: false, callWaits: true) == .giveUp)
        // The next page starts with a new count.
        #expect(r.terminated(at: 60, background: false, callWaits: false) == .reloadNow)
    }

    @Test func oldTerminationsDoNotCount() {
        let r = Rig()
        for t in stride(from: 0.0, through: 300, by: 30) {
            #expect(r.terminated(at: t, background: false, callWaits: false) == .reloadNow)
        }
    }

    @Test func giveUpInTheBackgroundLeavesNoReload() {
        let r = Rig()
        for t in [0.0, 1] { _ = r.terminated(at: t, background: true, callWaits: false) }
        #expect(r.terminated(at: 2, background: true, callWaits: false) == .giveUp)
        #expect(!r.becameActive())
    }

    @Test func stoppedPageShowsItsOwnMessage() {
        let defaults = UserDefaults(suiteName: "PageRecoveryTests")!
        defaults.removePersistentDomain(forName: "PageRecoveryTests")
        let model = AppModel(defaults: defaults)
        model.open(URL(string: "https://chat.cyberdyne.example/")!)
        model.pageStopped()
        #expect(model.server == nil)
        #expect(model.message?.contains("stopped repeatedly") == true)
        #expect(model.message?.contains("Could not reach") == false)
    }
}
