import CoreGraphics
import Foundation

// 140-5d: the geometry of the call screen and the order of its tiles. This
// file has no views, so the tests can check it.

/// The size of a grid and of its tiles.
struct CallGrid: Equatable {
    var columns: Int
    var rows: Int
    var tile: CGSize

    static let gap: CGFloat = 8
    /// A page holds as many tiles as fit with sides of at least this length.
    static let smallestSide: CGFloat = 150
    static let mostOnPage = 12

    /// The allowed width of a tile, as a part of its height. An upright area gets no tile that is wider than tall.
    static func shape(_ area: CGSize) -> ClosedRange<CGFloat> {
        area.height >= area.width ? 0.6...1 : 0.75...1.78
    }

    /// Returns the grid with the largest tiles for n tiles in area.
    static func best(_ n: Int, in area: CGSize) -> CallGrid {
        let n = max(1, n)
        if n == 1 { return CallGrid(columns: 1, rows: 1, tile: area) }
        let range = shape(area)
        var best = CallGrid(columns: 1, rows: n, tile: .zero)
        for columns in 1...n {
            let rows = (n + columns - 1) / columns
            var width = (area.width - gap * CGFloat(columns - 1)) / CGFloat(columns)
            var height = (area.height - gap * CGFloat(rows - 1)) / CGFloat(rows)
            guard width > 0, height > 0 else { continue }
            if width / height > range.upperBound { width = height * range.upperBound }
            if width / height < range.lowerBound { height = width / range.lowerBound }
            if width * height > best.tile.width * best.tile.height + 1 {
                best = CallGrid(columns: columns, rows: rows, tile: CGSize(width: width, height: height))
            }
        }
        return best
    }

    /// Returns how many tiles go on one page of area.
    static func capacity(_ area: CGSize) -> Int {
        var most = 2
        for n in 2...mostOnPage {
            let tile = best(n, in: area).tile
            if min(tile.width, tile.height) >= smallestSide { most = n }
        }
        return most
    }
}

/// The order of the tiles in the grid, over time.
struct CallOrder: Equatable {
    /// A person must speak this long before the move to the first page.
    static let speakSeconds = 1.5
    /// A person who spoke in this time keeps the place on the first page.
    static let keepSeconds = 5.0

    private(set) var keys: [String] = []
    private var since: [String: TimeInterval] = [:]
    private var last: [String: TimeInterval] = [:]

    /// Takes the current tiles. The own tile stays on the first page. With canMove, a speaker of another page moves there.
    mutating func update(_ tiles: [CallTile], capacity: Int, now: TimeInterval, canMove: Bool) {
        let own = tiles.first(where: \.isSelf)?.key
        let others = tiles.filter { !$0.isSelf }.map(\.key)
        keys = keys.filter { others.contains($0) }
        keys += others.filter { !keys.contains($0) }
        for tile in tiles {
            if tile.speaking {
                since[tile.key] = since[tile.key] ?? now
                last[tile.key] = now
            } else {
                since[tile.key] = nil
            }
        }
        let first = max(1, own == nil ? capacity : capacity - 1)
        if canMove, keys.count > first,
           let from = keys.indices.dropFirst(first).first(where: { now - (since[keys[$0]] ?? now) >= Self.speakSeconds }) {
            let quiet = keys.indices.prefix(first).filter { now - (last[keys[$0]] ?? -.infinity) >= Self.keepSeconds }
            if let to = quiet.min(by: { (last[keys[$0]] ?? -.infinity) < (last[keys[$1]] ?? -.infinity) }) {
                keys.swapAt(from, to)
            }
        }
        if let own { keys.insert(own, at: min(keys.count, first)) }
    }

    /// Returns the pages of the grid.
    func pages(capacity: Int) -> [[String]] {
        guard !keys.isEmpty else { return [] }
        return stride(from: 0, to: keys.count, by: capacity).map { Array(keys[$0..<min($0 + capacity, keys.count)]) }
    }
}

/// The layout of a call, from its tiles.
enum CallLayout: Equatable {
    /// One person fills the stage. The own camera floats above it.
    case pair(main: String, float: String?)
    /// One tile is large, and the others are in a strip.
    case focus(String)
    case grid

    static func of(_ tiles: [CallTile], focus: String?) -> CallLayout {
        if let focus, tiles.count > 1, tiles.contains(where: { $0.key == focus }) {
            let rest = tiles.filter { $0.key != focus }
            // One person and you: a strip for you alone would only take room away.
            if rest.count == 1, rest[0].isSelf { return .pair(main: focus, float: rest[0].hasPicture ? rest[0].key : nil) }
            return .focus(focus)
        }
        let others = tiles.filter { !$0.isSelf }
        if others.count == 1 {
            return .pair(main: others[0].key, float: tiles.first { $0.isSelf && $0.hasPicture }?.key)
        }
        return .grid
    }
}

extension CallTile {
    /// True if the tile shows a video.
    var hasPicture: Bool { source?.isEmpty == false }
}
