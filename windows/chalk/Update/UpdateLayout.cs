using System.Text.RegularExpressions;

namespace Chalk.Update;

/// <summary>A version folder: its version, its folder, and the path of its <c>chalk.exe</c>.</summary>
internal sealed record VersionDir(string Version, string Dir, string Exe);

/// <summary>Describes where updated versions live on disk, and finds, hoists, and removes them.</summary>
/// <remarks>
/// 151-8: The layout is the one the Electron Windows updater uses.
/// Each version has a <c>chalk-&lt;v&gt;</c> folder in the install root.
/// A <c>.ready</c> file in the folder holds the version, and it shows that the unpack finished.
/// </remarks>
internal static partial class UpdateLayout
{
    public const string ExeName = "chalk.exe";
    public const string ReadyMarker = ".ready";

    [GeneratedRegex(@"^chalk-(\d+\.\d+\.\d+)$")]
    private static partial Regex VersionDirName();

    [GeneratedRegex(@"^chalk-\d+\.\d+\.\d+\.partial$")]
    private static partial Regex PartialName();

    /// <summary>Returns the folder name for a version.</summary>
    public static string DirName(string version) => "chalk-" + (version.StartsWith('v') ? version[1..] : version);

    /// <summary>Returns the version in a folder name, or null if the name is not a version folder.</summary>
    public static string? ParseDir(string name)
    {
        var m = VersionDirName().Match(name);
        return m.Success ? m.Groups[1].Value : null;
    }

    /// <summary>The install root for the case when the parent of the running folder is not writable.</summary>
    public static string FallbackRoot => Path.Combine(AppPaths.Root, "versions");

    /// <summary>Returns the folder that holds the version folders, or null if no candidate is writable.</summary>
    /// <remarks>The root is the parent of the running folder. If that is not writable, it is <paramref name="fallbackRoot"/>.</remarks>
    public static string? InstallRoot(string exePath, string fallbackRoot)
    {
        var running = Path.GetDirectoryName(Path.GetFullPath(exePath));
        var parent = running is null ? null : Path.GetDirectoryName(running);
        if (parent is not null && Writable(parent)) return parent;
        return Writable(fallbackRoot) ? fallbackRoot : null;
    }

    /// <summary>Reports whether a folder exists or can be created, and whether the app can create a subfolder in it.</summary>
    private static bool Writable(string dir)
    {
        try
        {
            if (!Directory.Exists(dir))
            {
                var up = Path.GetDirectoryName(dir);
                if (up is null || !Directory.Exists(up)) return false;
                Directory.CreateDirectory(dir);
            }
            var probe = Path.Combine(dir, ".w-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(probe);
            Directory.Delete(probe);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static IEnumerable<string> Names(string root)
    {
        try
        {
            return Directory.EnumerateFileSystemEntries(root).Select(Path.GetFileName).OfType<string>().ToList();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    /// <summary>Reports whether the folder has <c>chalk.exe</c> and a <c>.ready</c> file that holds <paramref name="version"/>.</summary>
    public static bool IsReady(string dir, string version)
    {
        try
        {
            return File.Exists(Path.Combine(dir, ExeName)) &&
                File.ReadAllText(Path.Combine(dir, ReadyMarker)).Trim() == version;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>Returns the newest ready version that is newer than <paramref name="current"/>, or null.</summary>
    /// <remarks>151-8: This lets a finished download survive a quit of the app.</remarks>
    public static VersionDir? FindPrepared(string root, string current)
    {
        VersionDir? best = null;
        foreach (var name in Names(root))
        {
            var v = ParseDir(name);
            if (v is null || ReleaseRules.Compare(v, current) <= 0) continue;
            var dir = Path.Combine(root, name);
            if (!IsReady(dir, v)) continue;
            if (best is null || ReleaseRules.Compare(v, best.Version) > 0) best = new VersionDir(v, dir, Path.Combine(dir, ExeName));
        }
        return best;
    }

    /// <summary>Returns the newest version that is older than <paramref name="current"/> and has a <c>chalk.exe</c>, the target of a rollback, or null.</summary>
    public static VersionDir? Previous(string root, string current)
    {
        VersionDir? best = null;
        foreach (var name in Names(root))
        {
            var v = ParseDir(name);
            if (v is null || ReleaseRules.Compare(v, current) >= 0) continue;
            var exe = Path.Combine(root, name, ExeName);
            if (!File.Exists(exe)) continue;
            if (best is null || ReleaseRules.Compare(v, best.Version) > 0) best = new VersionDir(v, Path.Combine(root, name), exe);
        }
        return best;
    }

    /// <summary>Removes the folders that the app no longer needs, and returns their names.</summary>
    /// <remarks>
    /// The method keeps the running folder and the highest version that is older than <paramref name="current"/>.
    /// It removes older versions, the <paramref name="rejected"/> version, <c>.partial</c> folders, and <c>.download-*</c> entries.
    /// 151-8: It never removes a name it does not know. The folder of the first release that a user unzipped by hand stays.
    /// </remarks>
    public static List<string> Cleanup(string root, string current, string running, string? rejected)
    {
        var removed = new List<string>();
        var names = Names(root).ToList();
        string? keep = null;
        foreach (var name in names)
        {
            var v = ParseDir(name);
            if (v is not null && ReleaseRules.Compare(v, current) < 0 && (keep is null || ReleaseRules.Compare(v, keep) > 0)) keep = v;
        }
        var runningFull = Path.TrimEndingDirectorySeparator(Path.GetFullPath(running));
        foreach (var name in names)
        {
            var full = Path.Combine(root, name);
            if (string.Equals(Path.GetFullPath(full), runningFull, StringComparison.OrdinalIgnoreCase)) continue;
            var v = ParseDir(name);
            var stale =
                (v is not null && ReleaseRules.Compare(v, current) < 0 && v != keep) ||
                (v is not null && rejected is not null && v == rejected) ||
                PartialName().IsMatch(name) ||
                name.StartsWith(".download-", StringComparison.Ordinal);
            if (!stale) continue;
            try
            {
                if (Directory.Exists(full)) Directory.Delete(full, recursive: true);
                else File.Delete(full);
                removed.Add(name);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
            }
        }
        return removed;
    }

    /// <summary>Moves the content of a single top folder up into <paramref name="dir"/>, and does nothing in any other case.</summary>
    /// <remarks>151-8: An Electron archive had one top folder. The native archive is flat, so the method normally has nothing to do.</remarks>
    public static void HoistSingleDir(string dir)
    {
        var entries = Directory.GetFileSystemEntries(dir);
        if (entries.Length != 1 || !Directory.Exists(entries[0])) return;
        var only = entries[0];
        foreach (var child in Directory.GetFileSystemEntries(only))
        {
            var target = Path.Combine(dir, Path.GetFileName(child));
            if (Directory.Exists(child)) Directory.Move(child, target);
            else File.Move(child, target);
        }
        Directory.Delete(only, recursive: true);
    }
}
