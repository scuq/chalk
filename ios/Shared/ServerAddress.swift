import Foundation

enum ServerAddress {
    /// 138-2a: True only in a Debug build.
    /// If true, `normalize` also accepts plain http to a loopback host, for a local chalkd.
    /// A Release build accepts only https.
    #if DEBUG
    static let loopbackHTTP = true
    #else
    static let loopbackHTTP = false
    #endif

    /// 138-2a: The hosts that count as loopback. Every other http address stays rejected.
    static let loopbackHosts: Set<String> = ["localhost", "127.0.0.1", "::1", "[::1]"]

    static func normalize(_ input: String, loopbackHTTP: Bool = ServerAddress.loopbackHTTP) -> URL? {
        var text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }
        if text.range(of: "^[A-Za-z][A-Za-z0-9+.-]*://", options: .regularExpression) == nil {
            text = "https://" + text
        }
        guard let parts = URLComponents(string: text),
              let scheme = parts.scheme?.lowercased(),
              let host = parts.host, !host.isEmpty,
              parts.user == nil, parts.password == nil
        else { return nil }
        let loopback = loopbackHTTP && scheme == "http" && loopbackHosts.contains(host.lowercased())
        guard scheme == "https" || loopback else { return nil }
        return URL(string: origin(scheme: scheme, host: host, port: parts.port) + "/")
    }

    static func origin(of url: URL) -> String? {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let scheme = parts.scheme?.lowercased(),
              let host = parts.host, !host.isEmpty
        else { return nil }
        return origin(scheme: scheme, host: host, port: parts.port)
    }

    private static func origin(scheme: String, host: String, port: Int?) -> String {
        var name = host.lowercased()
        if name.contains(":") && !name.hasPrefix("[") { name = "[\(name)]" }
        let standard: Int? = scheme == "https" ? 443 : scheme == "http" ? 80 : nil
        if let port, port != standard { return "\(scheme)://\(name):\(port)" }
        return "\(scheme)://\(name)"
    }
}
