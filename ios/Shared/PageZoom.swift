import Foundation

/// 138-2b: The zoom steps of the page, from 50 % to 300 %.
enum PageZoom {
    static let steps: [Double] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

    /// Returns the next step above zoom, or the largest step.
    static func larger(than zoom: Double) -> Double {
        steps.first { $0 > zoom + 0.001 } ?? steps[steps.count - 1]
    }

    /// Returns the next step below zoom, or the smallest step.
    static func smaller(than zoom: Double) -> Double {
        steps.last { $0 < zoom - 0.001 } ?? steps[0]
    }

    /// Returns a saved value as a zoom inside the range of the steps. A value that is not a finite number, or is not above 0, gives 1.
    static func clamp(_ zoom: Double) -> Double {
        guard zoom.isFinite, zoom > 0 else { return 1 }
        return min(max(zoom, steps[0]), steps[steps.count - 1])
    }
}
