import SwiftUI

/// The license texts of chalk and of the libraries in the app (140-9d).
struct Licenses {
    struct Entry: Identifiable, Equatable {
        let name: String
        let text: String
        var id: String { name }
    }

    /// Splits the license file. A line that starts with "== " starts an entry.
    static func parse(_ file: String) -> [Entry] {
        file.components(separatedBy: "\n== ").compactMap { part in
            let p = part.hasPrefix("== ") ? String(part.dropFirst(3)) : part
            guard let end = p.firstIndex(of: "\n") else { return nil }
            let text = p[end...].trimmingCharacters(in: .whitespacesAndNewlines)
            return text.isEmpty ? nil : Entry(name: String(p[..<end]), text: text)
        }
    }

    static func load() -> [Entry] {
        guard let url = Bundle.main.url(forResource: "licenses", withExtension: "txt"),
              let file = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        return parse(file)
    }
}

struct LicenseScreen: View {
    @Environment(\.dismiss) private var dismiss
    private let entries = Licenses.load()

    var body: some View {
        NavigationStack {
            List(entries) { entry in
                NavigationLink(entry.name) {
                    ScrollView {
                        Text(entry.text)
                            .font(.system(size: 12, design: .monospaced))
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(16)
                    }
                    .navigationTitle(entry.name)
                    .navigationBarTitleDisplayMode(.inline)
                }
            }
            .navigationTitle("licenses")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("done") { dismiss() } } }
        }
        .preferredColorScheme(.dark)
    }
}
