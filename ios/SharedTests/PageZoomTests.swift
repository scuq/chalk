import Testing
#if os(iOS)
@testable import chalk
#else
@testable import chalkMac
#endif

struct PageZoomTests {
    @Test func stepsGoUpAndDownFromOne() {
        #expect(PageZoom.larger(than: 1) == 1.1)
        #expect(PageZoom.smaller(than: 1) == 0.9)
        #expect(PageZoom.larger(than: 0.67) == 0.75)
    }

    @Test func stepsStopAtTheEnds() {
        #expect(PageZoom.larger(than: 3) == 3)
        #expect(PageZoom.smaller(than: 0.5) == 0.5)
    }

    @Test func aValueBetweenStepsGoesToTheNextStep() {
        #expect(PageZoom.larger(than: 1.05) == 1.1)
        #expect(PageZoom.smaller(than: 1.05) == 1)
    }

    @Test func savedValuesAreClamped() {
        #expect(PageZoom.clamp(.nan) == 1)
        #expect(PageZoom.clamp(0) == 1)
        #expect(PageZoom.clamp(-2) == 1)
        #expect(PageZoom.clamp(0.1) == 0.5)
        #expect(PageZoom.clamp(9) == 3)
        #expect(PageZoom.clamp(1.25) == 1.25)
    }
}
