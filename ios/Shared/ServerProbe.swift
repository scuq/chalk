import Foundation

/// 141-5: The answer of an address to the server check. Only `.chalk` lets the app save the address.
enum ServerAnswer: Equatable {
    case chalk
    case notChalk
    case redirected(String)
    case unavailable
    case unreachable(String)

    /// The text for the server screen, or nil for `.chalk`.
    func message(_ host: String) -> String? {
        switch self {
        case .chalk: nil
        case .notChalk: "There is no chalk server at \(host)."
        case .redirected(let other): "\(host) redirects to \(other). Enter the address of the chalk server itself."
        case .unavailable: "\(host) is not available right now. Try again later."
        case .unreachable(let reason): "Could not reach \(host) (\(reason))."
        }
    }
}

/// 141-5: Checks that an address is a chalk server. This prevents mistakes. It is not a security check,
/// because a hostile site can imitate the answer. The server pin does that job.
enum ServerProbe {
    // A larger body is not the answer of chalk.
    static let maxBytes = 64 * 1024

    /// Classifies one answer of `/api/auth/config`. Status 200 alone proves nothing, because some sites answer 200 to any path.
    /// The body must be a JSON object with a nonempty string `rp_id` and a Bool `open_registration`.
    /// A redirect to the same origin is not chalk. A redirect to another origin names that origin.
    static func classify(status: Int, location: String?, body: Data, from url: URL) -> ServerAnswer {
        switch status {
        case 200:
            guard body.count <= maxBytes,
                  let fields = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any],
                  let rpID = fields["rp_id"] as? String, !rpID.isEmpty,
                  fields["open_registration"] is Bool
            else { return .notChalk }
            return .chalk
        case 300..<400:
            guard let location, let target = URL(string: location, relativeTo: url)?.absoluteURL,
                  target.host() != nil,
                  ServerAddress.origin(of: target) != ServerAddress.origin(of: url)
            else { return .notChalk }
            return .redirected(target.serverLabel)
        // These statuses can be temporary, so they do not prove that the server is not chalk.
        case 401, 403, 407, 408, 425, 429, 500...:
            return .unavailable
        default:
            return .notChalk
        }
    }

    /// Returns the problem of a page that the web view got, or nil. A page from another origin, a status of 500 and above
    /// (a maintenance page of the proxy too), and a 4xx on "/" count. A 4xx on another path returns nil.
    static func pageProblem(status: Int, url: URL?, server: URL) -> ServerAnswer? {
        guard let url else { return nil }
        if ServerAddress.origin(of: url) != ServerAddress.origin(of: server) { return .redirected(url.serverLabel) }
        if status >= 500 { return .unavailable }
        guard status >= 400, url.path() == "/" || url.path().isEmpty else { return nil }
        return classify(status: status, location: nil, body: Data(), from: url)
    }

    /// Asks the server at `server`. The session is ephemeral and stores no cookie, so an earlier visit does not change the answer.
    /// It follows no redirect, because `classify` names the target. The limits are 10 s for the request and 15 s in total.
    static func ask(_ server: URL) async -> ServerAnswer {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 15
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session = URLSession(configuration: config, delegate: RedirectStop(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let url = server.appending(path: "api/auth/config")
        do {
            let (bytes, response) = try await session.bytes(from: url)
            guard let http = response as? HTTPURLResponse else { return .notChalk }
            var body = Data()
            if http.statusCode == 200 {
                for try await byte in bytes {
                    body.append(byte)
                    if body.count > maxBytes { break }
                }
            }
            return classify(status: http.statusCode, location: http.value(forHTTPHeaderField: "Location"),
                            body: body, from: url)
        } catch {
            return .unreachable(error.localizedDescription)
        }
    }
}

// Answers every redirect with nil, so the redirect response itself reaches `classify`.
nonisolated private final class RedirectStop: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
