// 151-1: the rules for a server address. This file follows ios/Shared/ServerAddress.swift.
using System.Text.RegularExpressions;

namespace Chalk;

/// <summary>Normalizes a typed server address and builds the origin and the label of a server.</summary>
internal static partial class ServerAddress
{
// LoopbackHttp is true only in a Debug build. Then Normalize also accepts plain http to a loopback host.
// A Release build accepts https only.
#if DEBUG
    public const bool LoopbackHttp = true;
#else
    public const bool LoopbackHttp = false;
#endif

    /// <summary>The host names that count as loopback.</summary>
    public static readonly IReadOnlySet<string> LoopbackHosts =
        new HashSet<string>(StringComparer.Ordinal) { "localhost", "127.0.0.1", "::1", "[::1]" };

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9+.-]*://")]
    private static partial Regex SchemePrefix();

    /// <summary>
    /// Returns the origin of input as a <see cref="Uri"/> with a trailing slash, or null if the address is not acceptable.
    /// An address with no scheme gets https. The path, the query, and the fragment are dropped.
    /// </summary>
    public static Uri? Normalize(string input, bool loopbackHttp = LoopbackHttp)
    {
        var text = input.Trim();
        if (text.Length == 0) return null;
        if (!SchemePrefix().IsMatch(text)) text = "https://" + text;
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri)) return null;
        var scheme = uri.Scheme.ToLowerInvariant();
        var host = uri.IdnHost;
        if (string.IsNullOrEmpty(host) || uri.UserInfo.Length > 0) return null;
        var loopback = loopbackHttp && scheme == "http" && LoopbackHosts.Contains(host.ToLowerInvariant());
        if (scheme != "https" && !loopback) return null;
        return new Uri(Origin(scheme, host, uri.IsDefaultPort ? null : uri.Port) + "/");
    }

    /// <summary>Returns the origin of url (scheme, host, and a non-default port), or null if url has no usable host.</summary>
    public static string? Origin(Uri? url)
    {
        if (url is null || !url.IsAbsoluteUri) return null;
        string host;
        try { host = url.IdnHost; } catch (InvalidOperationException) { return null; }
        if (string.IsNullOrEmpty(host)) return null;
        return Origin(url.Scheme.ToLowerInvariant(), host, url.IsDefaultPort ? null : url.Port);
    }

    /// <summary>Returns the host of url, with the port if it is not the default, for display.</summary>
    public static string Label(Uri url)
    {
        var label = url.Host;
        if (!url.IsDefaultPort) label += ":" + url.Port;
        return label;
    }

    private static string Origin(string scheme, string host, int? port)
    {
        var name = host.ToLowerInvariant();
        if (name.Contains(':') && !name.StartsWith('[')) name = "[" + name + "]";
        int? standard = scheme switch { "https" => 443, "http" => 80, _ => null };
        return port is int p && p != standard ? $"{scheme}://{name}:{p}" : $"{scheme}://{name}";
    }
}
