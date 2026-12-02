import Testing
import UIKit
@testable import chalk

@MainActor
struct GroundRuleTests {
    @Test func colorsReadLikeAComputedStyle() {
        #expect(GroundRule.css(UIColor(red: 5 / 255, green: 8 / 255, blue: 5 / 255, alpha: 1)) == "rgb(5, 8, 5)")
        #expect(GroundRule.css(UIColor(red: 0xf7 / 255, green: 0xf5 / 255, blue: 0xee / 255, alpha: 1)) == "rgb(247, 245, 238)")
        #expect(GroundRule.css(UIColor(white: 1, alpha: 1)) == "rgb(255, 255, 255)")
        #expect(GroundRule.css(.black) == "rgb(0, 0, 0)")
    }
}
