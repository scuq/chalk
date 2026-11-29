import Testing
@testable import chalk

@MainActor
struct LicenseTests {
    @Test func theFileIsSplit() {
        let e = Licenses.parse("== a\n\nfirst\n== not at the start? no\n\n== b c\n\nsecond\nline\n")
        #expect(e.map(\.name) == ["a", "b c"])
        #expect(e.last?.text == "second\nline")
        #expect(Licenses.parse("").isEmpty)
    }

    @Test func theAppHoldsTheTexts() {
        let names = Licenses.load().map(\.name)
        for name in ["chalk", "WebRTC", "BoringSSL", "Opus", "libvpx", "libyuv", "libsrtp", "libaom", "dav1d", "Abseil", "zlib"] {
            #expect(names.contains(name), "\(name)")
        }
        #expect(Licenses.load().allSatisfy { $0.text.count > 50 })
    }
}
