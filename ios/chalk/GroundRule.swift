import UIKit

/// 143-1: the rule for the color of the cover.
enum GroundRule {
    /// The longest time in seconds that the script waits for the theme of a page that finished its load.
    /// The Swift fallback adds 1 second to this value.
    static let waitSeconds = 2.0

    /// Waits until the body of the page has the color `ground`, or until `limit` milliseconds are over.
    /// Then it waits for two frames. Each frame takes 100 ms at most.
    static let script = """
    const end = performance.now() + limit;
    const frame = () => new Promise((done) => { requestAnimationFrame(done); setTimeout(done, 100); });
    while (getComputedStyle(document.body).backgroundColor !== ground && performance.now() < end) await frame();
    await frame();
    await frame();
    """

    /// Returns the color as the computed style of a page writes it.
    /// If the color has no RGB value, it returns an empty string.
    static func css(_ color: UIColor) -> String {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, alpha: CGFloat = 0
        guard color.getRed(&r, green: &g, blue: &b, alpha: &alpha) else { return "" }
        let parts = [r, g, b].map { Int(($0 * 255).rounded()) }
        return "rgb(\(parts[0]), \(parts[1]), \(parts[2]))"
    }
}
