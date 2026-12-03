import Foundation
#if os(iOS)
@testable import chalk
#else
@testable import chalkMac
#endif

/// 138-2b: A settings store in memory, for one test. It writes no file.
final class MemorySettings: SettingsStore {
    private var values: [String: Any] = [:]

    func object(forKey key: String) -> Any? { values[key] }
    func stringArray(forKey key: String) -> [String]? { values[key] as? [String] }
    func url(forKey key: String) -> URL? { values[key] as? URL }
    func set(_ value: Any?, forKey key: String) { values[key] = value }
    func removeObject(forKey key: String) { values[key] = nil }
}
