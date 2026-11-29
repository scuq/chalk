import CoreGraphics
import Testing
@testable import chalk

@MainActor
struct CallGridTests {
    /// The stage of a phone (upright and on its side) and of a tablet.
    static let phone = CGSize(width: 386, height: 560)
    static let side = CGSize(width: 740, height: 230)
    static let tablet = CGSize(width: 818, height: 1010)

    static func tile(_ key: String, me: Bool = false, speaking: Bool = false, source: String? = nil) -> CallTile {
        CallTile(key: key, name: key, letter: "", face: "", badge: "", speaking: speaking, isSelf: me, video: false, source: source, mirror: nil)
    }

    @Test func noTileOfAnUprightPhoneIsWiderThanTall() {
        for n in 2...8 {
            let t = CallGrid.best(n, in: Self.phone).tile
            #expect(t.width <= t.height + 0.01 && t.width / t.height >= 0.59, "\(n)")
        }
    }

    @Test func theGridsFit() {
        for area in [Self.phone, Self.side, Self.tablet, CGSize(width: 340, height: 380)] {
            for n in 1...12 {
                let g = CallGrid.best(n, in: area)
                #expect(g.columns * g.rows >= n && g.columns * (g.rows - 1) < n)
                #expect(g.tile.width * CGFloat(g.columns) + CallGrid.gap * CGFloat(g.columns - 1) <= area.width + 0.01)
                #expect(g.tile.height * CGFloat(g.rows) + CallGrid.gap * CGFloat(g.rows - 1) <= area.height + 0.01)
            }
        }
    }

    @Test func thePlansOfAPhone() {
        let plan = { (n: Int) in let g = CallGrid.best(n, in: Self.phone); return [g.columns, g.rows] }
        #expect([2, 3, 4, 5, 6].map(plan) == [[1, 2], [2, 2], [2, 2], [2, 3], [2, 3]])
        #expect(CallGrid.capacity(Self.phone) == 6)
        #expect(CallGrid.capacity(Self.side) == 4)
        #expect(CallGrid.capacity(Self.tablet) == 12)
        #expect(CallGrid.capacity(CGSize(width: 10, height: 10)) == 2)
    }

    @Test func theLayouts() {
        let me = Self.tile("me", me: true), cam = Self.tile("me", me: true, source: "self"), bob = Self.tile("b"), cat = Self.tile("c")
        #expect(CallLayout.of([me], focus: "") == .grid)
        #expect(CallLayout.of([me, bob], focus: nil) == .pair(main: "b", float: nil))
        #expect(CallLayout.of([cam, bob], focus: "") == .pair(main: "b", float: "me"))
        #expect(CallLayout.of([cam, bob], focus: "b") == .pair(main: "b", float: "me"))
        #expect(CallLayout.of([me, bob, cat], focus: "") == .grid)
        #expect(CallLayout.of([me, bob, cat], focus: "c") == .focus("c"))
        #expect(CallLayout.of([me, bob, cat], focus: "gone") == .grid)
    }

    @Test func theOwnTileStaysOnTheFirstPage() {
        var o = CallOrder()
        let tiles = [Self.tile("me", me: true)] + (1...8).map { Self.tile("p\($0)") }
        o.update(tiles, capacity: 6, now: 0, canMove: true)
        #expect(o.pages(capacity: 6) == [["p1", "p2", "p3", "p4", "p5", "me"], ["p6", "p7", "p8"]])
        o.update(Array(tiles.dropLast(6)), capacity: 6, now: 1, canMove: true)
        #expect(o.pages(capacity: 6) == [["p1", "p2", "me"]])
        #expect(CallOrder().pages(capacity: 6).isEmpty)
    }

    @Test func aSpeakerOfAnotherPageTakesThePlaceOfTheQuietest() {
        var o = CallOrder()
        func tiles(_ speaking: Set<String>) -> [CallTile] {
            [Self.tile("me", me: true)] + (1...8).map { Self.tile("p\($0)", speaking: speaking.contains("p\($0)")) }
        }
        o.update(tiles(["p1", "p2", "p4", "p5"]), capacity: 6, now: 10, canMove: true)
        o.update(tiles(["p7"]), capacity: 6, now: 20, canMove: true)
        #expect(o.keys[2] == "p3", "a short word moves nobody")
        o.update(tiles(["p7"]), capacity: 6, now: 22, canMove: false)
        #expect(o.keys[2] == "p3", "nobody moves while the user looks at another page")
        o.update(tiles(["p7"]), capacity: 6, now: 23, canMove: true)
        #expect(o.pages(capacity: 6) == [["p1", "p2", "p7", "p4", "p5", "me"], ["p6", "p3", "p8"]])
        o.update(tiles([]), capacity: 6, now: 24, canMove: true)
        #expect(o.keys[2] == "p7", "the place stays after the speech")
    }

    @Test func nobodyMovesIfAllOnTheFirstPageSpokeAMomentAgo() {
        var o = CallOrder()
        let all = [Self.tile("me", me: true)] + (1...6).map { Self.tile("p\($0)", speaking: true) }
        o.update(all, capacity: 6, now: 0, canMove: true)
        let before = o.keys
        o.update(all, capacity: 6, now: 3, canMove: true)
        #expect(o.keys == before)
    }
}
