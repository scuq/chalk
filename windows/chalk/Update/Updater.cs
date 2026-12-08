using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;

namespace Chalk.Update;

/// <summary>The step of <see cref="Updater.Prepare"/> that ended the run.</summary>
internal enum PrepareStage
{
    Ready,
    Unsupported,
    Sums,
    Download,
    Unpack,
}

/// <summary>The result of <see cref="Updater.Prepare"/>: the stage, the reason for a failure, and the ready version folder.</summary>
internal sealed record Prepared(PrepareStage Stage, string Reason, VersionDir? Ready)
{
    public bool Ok => Stage == PrepareStage.Ready;

    public static Prepared Fail(PrepareStage stage, string reason) => new(stage, reason, null);
}

/// <summary>The inputs of <see cref="Updater.Prepare"/>, where tests replace the client, the key, the architecture, the base URL, and <see cref="AcceptExe"/>.</summary>
internal sealed class UpdateEnv
{
    public required HttpClient Http { get; init; }
    public required string ExePath { get; init; }
    public required string FallbackRoot { get; init; }
    public required byte[]? PublicKey { get; init; }
    public required string? Arch { get; init; }
    public string DownloadBase { get; init; } = ReleaseRules.DownloadBase;
    /// <summary>Returns the reason to refuse an unpacked <c>chalk.exe</c> (path, version), or null to accept it.</summary>
    public required Func<string, string, string?> AcceptExe { get; init; }
    public Action<string> Log { get; init; } = _ => { };
}

/// <summary>Finds a newer release, and downloads, verifies, and unpacks it beside the running version.</summary>
internal static class Updater
{
    /// <summary>Returns an HTTP client with a 10-minute timeout and a chalk user agent.</summary>
    public static HttpClient NewClient(string version)
    {
        var http = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd($"chalk-windows/{version}");
        return http;
    }

    /// <summary>Returns the latest release from the GitHub API, or null if it fails or the answer is larger than 1 MiB.</summary>
    public static async Task<ReleaseInfo?> FetchLatest(HttpClient http, string api = ReleaseRules.LatestApi)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, api);
            req.Headers.Accept.ParseAdd("application/vnd.github+json");
            using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead);
            if (!res.IsSuccessStatusCode) return null;
            var bytes = await ReadSmall(res, 1024 * 1024);
            return bytes is null ? null : ReleaseRules.ParseLatest(System.Text.Encoding.UTF8.GetString(bytes));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException)
        {
            return null;
        }
    }

    /// <summary>Returns the default acceptance check for a new <c>chalk.exe</c>.</summary>
    /// <remarks>
    /// The new file must report the version <c>&lt;v&gt;.0</c> as its file version, because the release job sets it with <c>-p:Version</c>.
    /// It must also pass <see cref="SignerRules.Refuse"/> against the running file.
    /// </remarks>
    public static Func<string, string, string?> DefaultAcceptExe(string runningExe) => (exe, version) =>
    {
        var info = FileVersionInfo.GetVersionInfo(exe);
        if (info.FileVersion != version + ".0") return $"the new chalk.exe reports version {info.FileVersion ?? "none"}, not {version}";
        return SignerRules.Refuse(SignerCheck.Read(runningExe), SignerCheck.Read(exe));
    };

    /// <summary>Downloads, verifies, and unpacks a release, and returns the ready version folder or the reason for the failure.</summary>
    /// <remarks>
    /// 151-8: The order of the checks is part of the security design.
    /// The method runs these steps in this order:
/// <list type="number"><item>Pinned key, archive name, and install root.</item><item>An existing ready folder. If one exists, the method fetches nothing.</item><item>Signed sums, then the entry for the archive.</item><item>Download, then the SHA-256 of the archive.</item><item>Unpack, then <c>chalk.exe</c>, then <see cref="UpdateEnv.AcceptExe"/>.</item></list>
    /// After a failure it removes the partial folder, the final folder, and the download.
    /// </remarks>
    public static async Task<Prepared> Prepare(string version, UpdateEnv env)
    {
        var v = version.StartsWith('v') ? version[1..] : version;
        if (env.PublicKey is null) return Prepared.Fail(PrepareStage.Unsupported, "no release key pinned");
        var name = ReleaseRules.ArchiveName(v, env.Arch);
        if (name is null) return Prepared.Fail(PrepareStage.Unsupported, $"no archive for windows/{env.Arch ?? "this architecture"}");
        var root = UpdateLayout.InstallRoot(env.ExePath, env.FallbackRoot);
        if (root is null) return Prepared.Fail(PrepareStage.Unsupported, "nowhere writable to install");

        var finalDir = Path.Combine(root, UpdateLayout.DirName(v));
        var ready = new VersionDir(v, finalDir, Path.Combine(finalDir, UpdateLayout.ExeName));
        if (UpdateLayout.IsReady(finalDir, v)) return new Prepared(PrepareStage.Ready, "", ready);

        // 151-8: Fetch the sums and the signature only if no ready folder exists. Verify the signature over the exact bytes first.
        var sums = await FetchSmall(env.Http, Asset(env.DownloadBase, v, ReleaseRules.SumsName), ReleaseRules.MaxSumsBytes);
        var sig = await FetchSmall(env.Http, Asset(env.DownloadBase, v, ReleaseRules.SignatureName), ReleaseRules.MaxSignatureBytes);
        if (sums is null || sig is null) return Prepared.Fail(PrepareStage.Sums, "sums or signature not fetched");
        var table = ReleaseRules.VerifySums(sums, sig, env.PublicKey);
        if (table is null) return Prepared.Fail(PrepareStage.Sums, "sums signature did not verify");
        if (!table.TryGetValue(name, out var want)) return Prepared.Fail(PrepareStage.Sums, $"{name} not in the signed sums");

        // 151-8: The download goes to a file, not into memory. DownloadTo stops at the 600 MiB limit.
        var download = Path.Combine(root, ".download-" + v);
        try
        {
            File.Delete(download);
            if (!await DownloadTo(env.Http, Asset(env.DownloadBase, v, name), download, ReleaseRules.MaxArchiveBytes))
            {
                return Prepared.Fail(PrepareStage.Download, "archive not fetched");
            }
            string got;
            await using (var fs = File.OpenRead(download))
            {
                got = Convert.ToHexStringLower(await SHA256.HashDataAsync(fs));
            }
            if (got != want) return Prepared.Fail(PrepareStage.Download, "archive hash did not match the signed sums");
            env.Log($"verified {name}");

            var partial = finalDir + ".partial";
            var marker = Path.Combine(finalDir, UpdateLayout.ReadyMarker);
            DeleteDir(partial);
            DeleteDir(finalDir);
            try
            {
                Directory.CreateDirectory(partial);
                // 151-8: ZipFile refuses an entry that would land outside the folder.
                ZipFile.ExtractToDirectory(download, partial);
                UpdateLayout.HoistSingleDir(partial);
                var exe = Path.Combine(partial, UpdateLayout.ExeName);
                if (!File.Exists(exe)) throw new IOException($"{UpdateLayout.ExeName} missing after unpack");
                var refused = env.AcceptExe(exe, v);
                if (refused is not null) throw new IOException(refused);
                // 151-8: Rename the folder first and write the .ready file last, so a folder with a .ready file is complete.
                Directory.Move(partial, finalDir);
                File.WriteAllText(marker, v + "\n");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
            {
                DeleteDir(partial);
                DeleteDir(finalDir);
                return Prepared.Fail(PrepareStage.Unpack, e.Message);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return Prepared.Fail(PrepareStage.Download, e.Message);
        }
        finally
        {
            try
            {
                File.Delete(download);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
            }
        }
        env.Log($"ready: {finalDir}");
        return new Prepared(PrepareStage.Ready, "", ready);
    }

    private static string Asset(string baseUrl, string version, string name) => $"{baseUrl}/v{version}/{name}";

    private static void DeleteDir(string dir)
    {
        try
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }

    private static async Task<byte[]?> FetchSmall(HttpClient http, string url, int max)
    {
        try
        {
            using var res = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            if (!res.IsSuccessStatusCode) return null;
            return await ReadSmall(res, max);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException)
        {
            return null;
        }
    }

    /// <summary>Reads a response body, or returns null if it is larger than <paramref name="max"/> bytes.</summary>
    private static async Task<byte[]?> ReadSmall(HttpResponseMessage res, int max)
    {
        if (res.Content.Headers.ContentLength > max) return null;
        await using var s = await res.Content.ReadAsStreamAsync();
        using var buf = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int n;
        while ((n = await s.ReadAsync(chunk)) > 0)
        {
            if (buf.Length + n > max) return null;
            buf.Write(chunk, 0, n);
        }
        return buf.ToArray();
    }

    /// <summary>Streams a response body to a file, and reports whether it finished within <paramref name="max"/> bytes, and removes the file after a failure.</summary>
    private static async Task<bool> DownloadTo(HttpClient http, string url, string path, long max)
    {
        try
        {
            using var res = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            if (!res.IsSuccessStatusCode) return false;
            if (res.Content.Headers.ContentLength > max) return false;
            await using var s = await res.Content.ReadAsStreamAsync();
            await using (var outFile = File.Create(path))
            {
                var chunk = new byte[81920];
                long seen = 0;
                int n;
                while ((n = await s.ReadAsync(chunk)) > 0)
                {
                    seen += n;
                    if (seen > max) throw new IOException("archive larger than allowed");
                    await outFile.WriteAsync(chunk.AsMemory(0, n));
                }
            }
            return true;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException)
        {
            try
            {
                File.Delete(path);
            }
            catch (Exception e2) when (e2 is IOException or UnauthorizedAccessException)
            {
            }
            return false;
        }
    }
}
