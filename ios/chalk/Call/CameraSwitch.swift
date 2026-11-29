import Foundation

/// Runs the on and off orders of the camera one after the other (140-5c). The newest order wins.
@MainActor
final class CameraSwitch {
    enum Order: Equatable { case off, front, back }

    private var wanted = Order.off
    /// The state of the hardware. nil after a failed order, because the state is then unknown.
    private var applied: Order? = .off
    private var worker: Task<Void, Never>?
    private var failure: (any Error)?

    /// Sets the ordered state of the camera. Returns when the hardware has the newest ordered state.
    /// If an open failed and no newer order came, throws its error. The camera then ends closed.
    func set(_ order: Order, apply: @escaping @MainActor (Order) async throws -> Void) async throws {
        // The newest order replaces the older ones. The worker runs one order at a time.
        wanted = order
        failure = nil
        if worker == nil {
            worker = Task {
                while applied != wanted {
                    let next = wanted
                    do {
                        try await apply(next)
                        applied = next
                    } catch {
                        applied = nil
                        // A failed open ends closed, unless a newer order came. A failed close does not repeat forever.
                        if wanted == next {
                            if next != .off { failure = error }
                            wanted = .off
                            if next == .off { applied = .off }
                        }
                    }
                }
                worker = nil
            }
        }
        await worker?.value
        if order != .off, let failure { throw failure }
    }
}
