import Foundation

/// 138-2b: The store of the settings that the app saves.
///
/// The app uses UserDefaults. The tests use a store in memory, because on macOS a UserDefaults suite is a file
/// in the preferences folder of the user, and the preferences daemon writes it again after a test removes it.
protocol SettingsStore: AnyObject {
    func object(forKey key: String) -> Any?
    func stringArray(forKey key: String) -> [String]?
    func url(forKey key: String) -> URL?
    func set(_ value: Any?, forKey key: String)
    func removeObject(forKey key: String)
}

extension UserDefaults: SettingsStore {}
