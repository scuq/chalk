using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Chalk.Update;

/// <summary>A release that is newer than the running app: its version without a leading v, and its GitHub page.</summary>
internal sealed record ReleaseInfo(string Version, string Url);

/// <summary>Holds the pinned release key, the update limits, and the parsers for release data.</summary>
/// <remarks>151-8: The rules and the limits are the same as in the Electron app (desktop/src/update.ts and desktop/src/selfupdate/verify.ts).</remarks>
internal static partial class ReleaseRules
{
    // 151-8: This key must equal RELEASE_PUBLIC_KEY_HEX in desktop/src/selfupdate/key.ts.
    // PinnedKeyMatchesTheElectronApp and key-windows.test.ts hold the two together.
    public const string ReleaseKeyHex = "540d485a1b76595d62ab9d7e71b9a58dff42abac983fd783dd2d09e77ee94a85";
    public const string LatestApi = "https://api.github.com/repos/scuq/chalk/releases/latest";
    public const string DownloadBase = "https://github.com/scuq/chalk/releases/download";
    public const string SumsName = "SHA256SUMS.desktop";
    public const string SignatureName = "SHA256SUMS.desktop.ed25519";
    // 151-8: Limits and check times are the same as in the Electron app.
    public const long MaxArchiveBytes = 600L * 1024 * 1024;
    public const int MaxSumsBytes = 64 * 1024;
    public const int MaxSignatureBytes = 256;
    public static readonly TimeSpan FirstCheck = TimeSpan.FromSeconds(20);
    public static readonly TimeSpan CheckEvery = TimeSpan.FromHours(24);

    // 151-8: Same rules as update.ts. A suffix after the three numbers marks a prerelease.
    [GeneratedRegex(@"^v?(\d+)\.(\d+)\.(\d+)(?:[-+](.*))?$")]
    private static partial Regex VersionPattern();

    [GeneratedRegex(@"^\d+\.\d+\.\d+$")]
    private static partial Regex PlainVersion();

    // 151-8: Same pattern as verify.ts. The name must not start with a path character.
    [GeneratedRegex(@"^([0-9a-f]{64})  ([^\s/\\*][^\s/\\]*)$")]
    private static partial Regex SumsLine();

    /// <summary>Reports whether <paramref name="v"/> is three numbers with no prefix and no suffix.</summary>
    public static bool IsPlain(string v) => PlainVersion().IsMatch(v);

    /// <summary>Returns the three numbers of a version and whether it is a prerelease, or null if the text is not a version.</summary>
    public static (int[] Nums, bool Pre)? ParseVersion(string v)
    {
        var m = VersionPattern().Match(v.Trim());
        if (!m.Success) return null;
        try
        {
            return ([int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value)], m.Groups[4].Success);
        }
        catch (OverflowException)
        {
            return null;
        }
    }

    /// <summary>Reports whether <paramref name="latest"/> is newer than <paramref name="current"/>.</summary>
    public static bool IsNewer(string current, string latest)
    {
        var c = ParseVersion(current);
        var l = ParseVersion(latest);
        if (c is null || l is null) return false;
        for (var i = 0; i < 3; i++)
        {
            if (l.Value.Nums[i] != c.Value.Nums[i]) return l.Value.Nums[i] > c.Value.Nums[i];
        }
        return c.Value.Pre && !l.Value.Pre;
    }

    /// <summary>Reports whether <paramref name="current"/> is a prerelease that has dev in its text.</summary>
    public static bool IsDevBuild(string current) => ParseVersion(current)?.Pre == true && current.Contains("dev");

    /// <summary>Compares two plain versions and returns a negative number, zero, or a positive number.</summary>
    public static int Compare(string a, string b)
    {
        var pa = a.Split('.').Select(int.Parse).ToArray();
        var pb = b.Split('.').Select(int.Parse).ToArray();
        for (var i = 0; i < 3; i++)
        {
            if (pa[i] != pb[i]) return pa[i].CompareTo(pb[i]);
        }
        return 0;
    }

    /// <summary>Returns the release in the GitHub latest-release JSON, or null if the data is not usable.</summary>
    /// <remarks>The method refuses a draft, a prerelease, and an <c>html_url</c> that is not under https://github.com.</remarks>
    public static ReleaseInfo? ParseLatest(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            if (r.ValueKind != JsonValueKind.Object) return null;
            if (IsTrue(r, "draft") || IsTrue(r, "prerelease")) return null;
            if (!r.TryGetProperty("tag_name", out var tag) || tag.ValueKind != JsonValueKind.String) return null;
            if (!r.TryGetProperty("html_url", out var html) || html.ValueKind != JsonValueKind.String) return null;
            var tagName = tag.GetString()!;
            if (ParseVersion(tagName) is null) return null;
            if (!Uri.TryCreate(html.GetString(), UriKind.Absolute, out var url)) return null;
            if (url.Scheme != Uri.UriSchemeHttps || url.Authority != "github.com") return null;
            return new ReleaseInfo(tagName.StartsWith('v') ? tagName[1..] : tagName, url.ToString());
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static bool IsTrue(JsonElement r, string name) =>
        r.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    /// <summary>Returns the architecture name that the archive name uses, or null if the release has no archive for it.</summary>
    public static string? Arch(Architecture a) => a switch
    {
        Architecture.X64 => "x64",
        Architecture.Arm64 => "arm64",
        _ => null,
    };

    /// <summary>Returns <c>chalk-desktop-&lt;v&gt;-windows-&lt;x64|arm64&gt;.zip</c>, or null if the version or the architecture is not valid.</summary>
    public static string? ArchiveName(string version, string? arch)
    {
        var v = version.StartsWith('v') ? version[1..] : version;
        if (!IsPlain(v) || (arch != "x64" && arch != "arm64")) return null;
        return $"chalk-desktop-{v}-windows-{arch}.zip";
    }

    /// <summary>Returns a table from archive name to SHA-256, or null if a line is not valid, a name repeats, or no line exists.</summary>
    public static Dictionary<string, string>? ParseSums(string text)
    {
        var table = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0) continue;
            var m = SumsLine().Match(line);
            if (!m.Success || !table.TryAdd(m.Groups[2].Value, m.Groups[1].Value)) return null;
        }
        return table.Count > 0 ? table : null;
    }

    /// <summary>Returns the bytes of a hexadecimal string, or null if the string is not valid.</summary>
    public static byte[]? Hex(string hex)
    {
        if (hex.Length == 0 || hex.Length % 2 != 0) return null;
        try
        {
            return Convert.FromHexString(hex);
        }
        catch (FormatException)
        {
            return null;
        }
    }

    /// <summary>Returns the table in <paramref name="sums"/> if <paramref name="signature"/> is valid for it under <paramref name="publicKey"/>, or null.</summary>
    /// <remarks>151-8: The signature covers the exact bytes. The method verifies it before it parses anything.</remarks>
    public static Dictionary<string, string>? VerifySums(byte[] sums, byte[] signature, byte[]? publicKey)
    {
        if (publicKey is null || publicKey.Length != 32 || signature.Length != 64) return null;
        if (!Ed25519.Verify(publicKey, sums, signature)) return null;
        string text;
        try
        {
            text = new UTF8Encoding(false, true).GetString(sums);
        }
        catch (DecoderFallbackException)
        {
            return null;
        }
        return ParseSums(text);
    }
}
