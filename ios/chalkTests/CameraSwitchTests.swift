import Testing
@testable import chalk

@MainActor
struct CameraSwitchTests {
    /// A stand-in for the camera hardware. It records the orders and sees two orders at one time.
    final class Hardware {
        var log: [CameraSwitch.Order] = []
        var active = 0
        var overlap = false
        var fails = false
        func apply(_ order: CameraSwitch.Order) async throws {
            active += 1
            if active > 1 { overlap = true }
            try? await Task.sleep(for: .milliseconds(30))
            active -= 1
            log.append(order)
            if fails, order != .off { throw CancellationError() }
        }
    }

    // Quick orders end with the newest one, and the hardware never gets two orders at one time.
    @Test func quickOrdersEndWithTheNewestAndDoNotOverlap() async throws {
        let s = CameraSwitch(), h = Hardware()
        try await s.set(.front, apply: h.apply)
        var tasks: [Task<Void, any Error>] = []
        for order in [CameraSwitch.Order.off, .front, .off] {
            tasks.append(Task { try await s.set(order, apply: h.apply) })
            try await Task.sleep(for: .milliseconds(10))
        }
        for t in tasks { try await t.value }
        #expect(h.log.last == .off)
        #expect(!h.overlap)
    }

    // An off order during the open runs after the open, so the camera ends closed.
    @Test func anOffDuringTheOpenClosesTheCamera() async throws {
        let s = CameraSwitch(), h = Hardware()
        let open = Task { try await s.set(.front, apply: h.apply) }
        while h.active == 0 { await Task.yield() }
        try await s.set(.off, apply: h.apply)
        try await open.value
        #expect(h.log == [.front, .off])
    }

    // A failed open throws its error and closes the camera. A later open works.
    @Test func aFailedOpenThrowsAndEndsClosed() async throws {
        let s = CameraSwitch(), h = Hardware()
        h.fails = true
        await #expect(throws: CancellationError.self) { try await s.set(.back, apply: h.apply) }
        #expect(h.log == [.back, .off])
        h.fails = false
        try await s.set(.back, apply: h.apply)
        #expect(h.log.last == .back)
    }
}
