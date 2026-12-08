using System.IO.Compression;
using System.Net;
using System.Numerics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Chalk.Update;

namespace Chalk.Tests;

// 151-8: RFC 8032 signing for fake releases. Test code only: the app never signs.
internal static class TestSigner
{
    public static (byte[] Public, Func<byte[], byte[]> Sign) Key(byte[] seed)
    {
        var h = SHA512.HashData(seed);
        var a = h[..32];
        a[0] &= 248;
        a[31] &= 127;
        a[31] |= 64;
        var s = Ed25519.Scalar(a);
        var pub = Ed25519.Encode(Ed25519.Mul(s, Ed25519.B));
        var prefix = h[32..];
        return (pub, msg =>
        {
            var r = Ed25519.Mod(Ed25519.Scalar(SHA512.HashData(prefix.Concat(msg).ToArray())), Ed25519.L);
            var rBytes = Ed25519.Encode(Ed25519.Mul(r, Ed25519.B));
            var k = Ed25519.HashScalar(rBytes, pub, msg);
            var sum = Ed25519.Mod(r + k * s, Ed25519.L);
            var sBytes = new byte[32];
            sum.TryWriteBytes(sBytes, out _, isUnsigned: true, isBigEndian: false);
            return [.. rBytes, .. sBytes];
        });
    }
}

internal sealed class Ed25519Tests
{
    [Test]
    public void Rfc8032FirstVectorVerifies()
    {
        var pub = Convert.FromHexString("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
        var sig = Convert.FromHexString(
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
        Check.True(Ed25519.Verify(pub, [], sig));
        sig[0] ^= 1;
        Check.True(!Ed25519.Verify(pub, [], sig));
    }

    [Test]
    public void Rfc8032FirstVectorSignsTheSame()
    {
        var (pub, sign) = TestSigner.Key(Convert.FromHexString("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"));
        Check.Equal("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", Convert.ToHexStringLower(pub));
        Check.Equal(
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
            Convert.ToHexStringLower(sign([])));
    }

    [Test]
    public void OpensslRawSignatureVerifies()
    {
        var pub = Convert.FromHexString("526e6c81113f5273ae156883b0d1b087691f54c192f6a25e2801c6ab88d5f6f7");
        var sig = Convert.FromHexString(
            "0ea004b6be4440b26f172303679bd2adb49d517aac186f22c7f2bba453b7a7b9ea11fde5bb022176fdba8b4d76ab3a372817fa3ae3b68068de442d56a6e1f602");
        var sums = Convert.FromBase64String(
            "NzY3YjkxZTliYzEzOGViYjJmZGQ3YWExNDdhZGUwODVkMGMyNTc0MDRkMWFiYzgzY2U4ODYxZmM4ZjZhODhlYiAgY2hhbGstZGVza3RvcC0wLjkuMS1saW51eC1hcm02NC50YXIuZ3oKNzM4NjAyZjFkYmMxZmY0MzY3YTU2YzMyNzJkMDQ5YWE3M2EwOWQ0NDI1OTEyYzFkZjMyM2FiMzcxNjk3ZDEzNSAgY2hhbGstZGVza3RvcC0wLjkuMS13aW5kb3dzLXg2NC56aXAK");
        var table = ReleaseRules.VerifySums(sums, sig, pub);
        Check.True(table is not null);
        Check.Equal("767b91e9bc138ebb2fdd7aa147ade085d0c257404d1abc83ce8861fc8f6a88eb", table!["chalk-desktop-0.9.1-linux-arm64.tar.gz"]);
        sums[0] ^= 1;
        Check.True(ReleaseRules.VerifySums(sums, sig, pub) is null);
    }

    [Test]
    public void PinnedKeyVerifiesTheReleaseKeySignature()
    {
        var sig = Convert.FromHexString(
            "02aab25b7dcfa6dc2c2b3a173efb5d7dfc37d62a73470bf4d72a90170495b43bbfd29ea4343ca60dbf8254842bc0bae5dc6a46ddd3e55a91fa4fac63adbaf20f");
        var sums = Convert.FromBase64String(
            "ODVhNThkZTJjZTlkY2E4YjBmODcyYzMyNWZmNjg0N2E1M2NiYmZmYzE1MjljZTA1MTZiNjNkNWY4YmRjMGUwYiAgY2hhbGstZGVza3RvcC0wLjAuMC1saW51eC14NjQudGFyLmd6Cg==");
        var table = ReleaseRules.VerifySums(sums, sig, ReleaseRules.Hex(ReleaseRules.ReleaseKeyHex));
        Check.True(table is not null);
        Check.Equal(1, table!.Count);
    }

    [Test]
    public void PinnedKeyMatchesTheElectronApp()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        string? key = null;
        for (; dir is not null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, "desktop", "src", "selfupdate", "key.ts");
            if (!File.Exists(path)) continue;
            key = Regex.Match(File.ReadAllText(path), "RELEASE_PUBLIC_KEY_HEX = \"([0-9a-f]*)\"").Groups[1].Value;
            break;
        }
        Check.True(key is not null);
        Check.Equal(key, ReleaseRules.ReleaseKeyHex);
    }

    [Test]
    public void RefusesOversizedScalarAndBadLengths()
    {
        var (pub, sign) = TestSigner.Key(new byte[32]);
        var msg = "chalk"u8.ToArray();
        var sig = sign(msg);
        Check.True(Ed25519.Verify(pub, msg, sig));
        var s = Ed25519.Scalar(sig.AsSpan(32)) + Ed25519.L;
        var big = (byte[])sig.Clone();
        s.TryWriteBytes(big.AsSpan(32), out _, isUnsigned: true, isBigEndian: false);
        Check.True(!Ed25519.Verify(pub, msg, big));
        Check.True(!Ed25519.Verify(pub, msg, sig[..63]));
        Check.True(!Ed25519.Verify(pub[..31], msg, sig));
        Check.True(!Ed25519.Verify(pub, "chalK"u8, sig));
    }
}

internal sealed class ReleaseRuleTests
{
    [Test]
    public void VersionsCompareAsTheElectronApp()
    {
        Check.True(ReleaseRules.IsNewer("0.14.3", "0.15.0"));
        Check.True(ReleaseRules.IsNewer("0.14.3", "v0.14.10"));
        Check.True(!ReleaseRules.IsNewer("0.15.0", "0.15.0"));
        Check.True(!ReleaseRules.IsNewer("0.15.1", "0.15.0"));
        Check.True(ReleaseRules.IsNewer("0.15.0-rc1", "0.15.0"));
        Check.True(!ReleaseRules.IsNewer("junk", "0.15.0"));
        Check.True(ReleaseRules.IsDevBuild("0.0.0-dev"));
        Check.True(!ReleaseRules.IsDevBuild("0.15.0"));
    }

    [Test]
    public void LatestReleaseNeedsATagAndAGitHubPage()
    {
        var ok = ReleaseRules.ParseLatest("""{"tag_name":"v0.15.0","html_url":"https://github.com/scuq/chalk/releases/tag/v0.15.0"}""");
        Check.Equal("0.15.0", ok?.Version);
        Check.True(ReleaseRules.ParseLatest("""{"tag_name":"v0.15.0","html_url":"https://github.com/x","draft":true}""") is null);
        Check.True(ReleaseRules.ParseLatest("""{"tag_name":"v0.15.0","html_url":"https://github.com/x","prerelease":true}""") is null);
        Check.True(ReleaseRules.ParseLatest("""{"tag_name":"v0.15.0","html_url":"http://github.com/x"}""") is null);
        Check.True(ReleaseRules.ParseLatest("""{"tag_name":"v0.15.0","html_url":"https://github.com.cyberdyne.example/x"}""") is null);
        Check.True(ReleaseRules.ParseLatest("""{"tag_name":"latest","html_url":"https://github.com/x"}""") is null);
        Check.True(ReleaseRules.ParseLatest("[]") is null);
        Check.True(ReleaseRules.ParseLatest("{") is null);
    }

    [Test]
    public void ArchiveNameFollowsTheReleaseJob()
    {
        Check.Equal("chalk-desktop-0.15.0-windows-x64.zip", ReleaseRules.ArchiveName("v0.15.0", ReleaseRules.Arch(Architecture.X64)));
        Check.Equal("chalk-desktop-0.15.0-windows-arm64.zip", ReleaseRules.ArchiveName("0.15.0", ReleaseRules.Arch(Architecture.Arm64)));
        Check.True(ReleaseRules.ArchiveName("0.15.0", ReleaseRules.Arch(Architecture.X86)) is null);
        Check.True(ReleaseRules.ArchiveName("0.15.0-rc1", "x64") is null);
    }

    [Test]
    public void SumsParserRefusesAnythingOdd()
    {
        var h = new string('a', 64);
        Check.Equal(2, ReleaseRules.ParseSums($"{h}  a.zip\n{h}  b.zip\n\n")!.Count);
        Check.True(ReleaseRules.ParseSums($"{h}  a.zip\n{h}  a.zip\n") is null);
        Check.True(ReleaseRules.ParseSums($"{h} *a.zip\n") is null);
        Check.True(ReleaseRules.ParseSums($"{h}  dir/a.zip\n") is null);
        Check.True(ReleaseRules.ParseSums($"{h}  ..\\a.zip\n") is null);
        Check.True(ReleaseRules.ParseSums($"{h.ToUpperInvariant()}  a.zip\n") is null);
        Check.True(ReleaseRules.ParseSums("\n") is null);
    }
}

internal sealed class SignerRuleTests
{
    private static readonly Signature Unsigned = new(SignatureState.Unsigned, null);
    private static readonly Signature Mine = new(SignatureState.Intact, "AA11");
    private static readonly Signature Other = new(SignatureState.Intact, "BB22");
    private static readonly Signature Broken = new(SignatureState.Broken, null);

    [Test]
    public void AnUnsignedAppTakesAnyUpdate()
    {
        Check.True(SignerRules.Refuse(Unsigned, Unsigned) is null);
        Check.True(SignerRules.Refuse(Unsigned, Mine) is null);
        Check.True(SignerRules.Refuse(Broken, Unsigned) is null);
    }

    [Test]
    public void ASignedAppTakesOnlyItsOwnCertificate()
    {
        Check.True(SignerRules.Refuse(Mine, new Signature(SignatureState.Intact, "aa11")) is null);
        Check.True(SignerRules.Refuse(Mine, Other) is not null);
        Check.True(SignerRules.Refuse(Mine, Unsigned) is not null);
        Check.True(SignerRules.Refuse(Mine, Broken) is not null);
    }

    [Test]
    public void TrustResultsMapToStates()
    {
        Check.Equal(SignatureState.Intact, SignerRules.StateOf(0));
        Check.Equal(SignatureState.Intact, SignerRules.StateOf(0x800B0109));
        Check.Equal(SignatureState.Unsigned, SignerRules.StateOf(0x800B0100));
        Check.Equal(SignatureState.Broken, SignerRules.StateOf(0x80096010));
    }

    [Test]
    public void TheTestRunnerReadsAsUnsigned()
    {
        Check.Equal(SignatureState.Unsigned, SignerCheck.Read(typeof(SignerRuleTests).Assembly.Location).State);
    }

    [Test]
    public void ASignedFileReadsIntactAndAChangedCopyBroken()
    {
        var signed = typeof(object).Assembly.Location;
        var good = SignerCheck.Read(signed);
        Check.Equal(SignatureState.Intact, good.State);
        Check.True(good.Thumbprint is { Length: 64 });
        var copy = Path.Combine(Path.GetTempPath(), "chalk-signed-" + Guid.NewGuid().ToString("N") + ".dll");
        try
        {
            var bytes = File.ReadAllBytes(signed);
            bytes[bytes.Length / 2] ^= 0xff;
            File.WriteAllBytes(copy, bytes);
            Check.Equal(SignatureState.Broken, SignerCheck.Read(copy).State);
            Check.True(SignerRules.Refuse(good, SignerCheck.Read(copy)) is not null);
        }
        finally
        {
            File.Delete(copy);
        }
    }
}

internal sealed class LayoutTests
{
    internal static string TempRoot()
    {
        var root = Path.Combine(Path.GetTempPath(), "chalk-update-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        return root;
    }

    internal static void Version(string root, string v, bool ready)
    {
        var dir = Path.Combine(root, "chalk-" + v);
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "chalk.exe"), "exe");
        if (ready) File.WriteAllText(Path.Combine(dir, ".ready"), v + "\n");
    }

    [Test]
    public void FindPreparedTakesTheHighestReadyNewerVersion()
    {
        var root = TempRoot();
        try
        {
            Version(root, "0.15.0", true);
            Version(root, "0.15.1", true);
            Version(root, "0.15.2", false);
            Version(root, "0.14.0", true);
            Check.Equal("0.15.1", UpdateLayout.FindPrepared(root, "0.15.0")?.Version);
            Check.True(UpdateLayout.FindPrepared(root, "0.15.1") is null);
            File.WriteAllText(Path.Combine(root, "chalk-0.15.1", ".ready"), "0.15.9\n");
            Check.True(UpdateLayout.FindPrepared(root, "0.15.0") is null);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Test]
    public void PreviousIsTheHighestOlderVersionWithAnExe()
    {
        var root = TempRoot();
        try
        {
            Version(root, "0.13.0", false);
            Version(root, "0.14.3", false);
            Version(root, "0.15.0", false);
            Directory.CreateDirectory(Path.Combine(root, "chalk-0.14.9"));
            Check.Equal("0.14.3", UpdateLayout.Previous(root, "0.15.0")?.Version);
            Check.True(UpdateLayout.Previous(root, "0.13.0") is null);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Test]
    public void CleanupKeepsTheRunningAndTheRollbackVersion()
    {
        var root = TempRoot();
        try
        {
            foreach (var v in new[] { "0.13.0", "0.14.0", "0.14.3", "0.15.0", "0.16.0" }) Version(root, v, true);
            Directory.CreateDirectory(Path.Combine(root, "chalk-0.16.1.partial"));
            File.WriteAllText(Path.Combine(root, ".download-0.16.1"), "x");
            Directory.CreateDirectory(Path.Combine(root, "chalk-desktop-0.12.0-windows-x64"));
            var removed = UpdateLayout.Cleanup(root, "0.15.0", Path.Combine(root, "chalk-0.15.0"), "0.16.0");
            removed.Sort(StringComparer.Ordinal);
            Check.Sequence([".download-0.16.1", "chalk-0.13.0", "chalk-0.14.0", "chalk-0.16.0", "chalk-0.16.1.partial"], removed);
            Check.True(Directory.Exists(Path.Combine(root, "chalk-0.14.3")));
            Check.True(Directory.Exists(Path.Combine(root, "chalk-desktop-0.12.0-windows-x64")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Test]
    public void InstallRootIsTheParentOfTheRunningFolder()
    {
        var root = TempRoot();
        try
        {
            var exe = Path.Combine(root, "chalk-0.15.0", "chalk.exe");
            Check.Equal(root, UpdateLayout.InstallRoot(exe, Path.Combine(root, "fallback")));
            Check.Equal("chalk-0.15.0", UpdateLayout.DirName("v0.15.0"));
            Check.True(UpdateLayout.ParseDir("chalk-0.15.0.partial") is null);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }
}

// 151-8: A fake release server. It answers the asset URLs of one release from memory.
internal sealed class FakeRelease : HttpMessageHandler
{
    public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);
    public List<string> Asked { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.ToString();
        Asked.Add(url);
        var res = Files.TryGetValue(url, out var body)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(body) }
            : new HttpResponseMessage(HttpStatusCode.NotFound);
        return Task.FromResult(res);
    }
}

internal sealed class PrepareTests
{
    private const string Base = "https://release.cyberdyne.example/download";
    private const string V = "0.15.1";
    private const string Name = "chalk-desktop-0.15.1-windows-x64.zip";

    private static byte[] Zip(params (string Name, string Body)[] entries)
    {
        using var mem = new MemoryStream();
        using (var zip = new ZipArchive(mem, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, body) in entries)
            {
                using var w = new StreamWriter(zip.CreateEntry(name).Open());
                w.Write(body);
            }
        }
        return mem.ToArray();
    }

    private sealed record Setup(string Root, FakeRelease Release, UpdateEnv Env, Func<byte[], byte[]> Sign);

    private static Setup Make(byte[] zip, Func<string, string, string?>? accept = null, bool withKey = true)
    {
        var root = LayoutTests.TempRoot();
        LayoutTests.Version(root, "0.15.0", false);
        var (pub, sign) = TestSigner.Key(Enumerable.Range(1, 32).Select(i => (byte)i).ToArray());
        var release = new FakeRelease();
        var sums = Encoding.UTF8.GetBytes($"{Convert.ToHexStringLower(SHA256.HashData(zip))}  {Name}\n");
        release.Files[$"{Base}/v{V}/SHA256SUMS.desktop"] = sums;
        release.Files[$"{Base}/v{V}/SHA256SUMS.desktop.ed25519"] = sign(sums);
        release.Files[$"{Base}/v{V}/{Name}"] = zip;
        var env = new UpdateEnv
        {
            Http = new HttpClient(release),
            ExePath = Path.Combine(root, "chalk-0.15.0", "chalk.exe"),
            FallbackRoot = Path.Combine(root, "fallback"),
            PublicKey = withKey ? pub : null,
            Arch = "x64",
            DownloadBase = Base,
            AcceptExe = accept ?? ((_, _) => null),
        };
        return new Setup(root, release, env, sign);
    }

    private static Prepared Run(Setup s) => Updater.Prepare("v" + V, s.Env).GetAwaiter().GetResult();

    [Test]
    public void AVerifiedArchiveBecomesAReadyVersion()
    {
        var s = Make(Zip(("chalk.exe", "new"), ("chalk-codesign.cer", "cer")));
        try
        {
            var p = Run(s);
            Check.True(p.Ok);
            Check.Equal(Path.Combine(s.Root, "chalk-0.15.1", "chalk.exe"), p.Ready!.Exe);
            Check.Equal("new", File.ReadAllText(p.Ready.Exe));
            Check.Equal("0.15.1", UpdateLayout.FindPrepared(s.Root, "0.15.0")?.Version);
            Check.True(!File.Exists(Path.Combine(s.Root, ".download-0.15.1")));
            var asked = s.Release.Asked.Count;
            Check.True(Run(s).Ok);
            Check.Equal(asked, s.Release.Asked.Count);
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }

    [Test]
    public void ATamperedArchiveIsRefused()
    {
        var s = Make(Zip(("chalk.exe", "new")));
        try
        {
            s.Release.Files[$"{Base}/v{V}/{Name}"] = Zip(("chalk.exe", "evil"));
            var p = Run(s);
            Check.Equal(PrepareStage.Download, p.Stage);
            Check.True(!Directory.Exists(Path.Combine(s.Root, "chalk-0.15.1")));
            Check.True(!File.Exists(Path.Combine(s.Root, ".download-0.15.1")));
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }

    [Test]
    public void SumsSignedWithAnotherKeyAreRefused()
    {
        var s = Make(Zip(("chalk.exe", "new")));
        try
        {
            var (_, other) = TestSigner.Key(new byte[32]);
            var sums = s.Release.Files[$"{Base}/v{V}/SHA256SUMS.desktop"];
            s.Release.Files[$"{Base}/v{V}/SHA256SUMS.desktop.ed25519"] = other(sums);
            Check.Equal(PrepareStage.Sums, Run(s).Stage);
            s.Release.Files.Remove($"{Base}/v{V}/SHA256SUMS.desktop.ed25519");
            Check.Equal(PrepareStage.Sums, Run(s).Stage);
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }

    [Test]
    public void NoPinnedKeyRefusesBeforeAnyFetch()
    {
        var s = Make(Zip(("chalk.exe", "new")), withKey: false);
        try
        {
            Check.Equal(PrepareStage.Unsupported, Run(s).Stage);
            Check.Equal(0, s.Release.Asked.Count);
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }

    [Test]
    public void AnArchiveWithoutChalkExeOrWithAnEscapingEntryIsRefused()
    {
        foreach (var zip in new[] { Zip(("other.exe", "x")), Zip(("chalk.exe", "x"), ("../escape.txt", "x")) })
        {
            var s = Make(zip);
            try
            {
                Check.Equal(PrepareStage.Unpack, Run(s).Stage);
                Check.True(!Directory.Exists(Path.Combine(s.Root, "chalk-0.15.1")));
                Check.True(!Directory.Exists(Path.Combine(s.Root, "chalk-0.15.1.partial")));
                Check.True(!File.Exists(Path.Combine(s.Root, "escape.txt")));
            }
            finally
            {
                Directory.Delete(s.Root, true);
            }
        }
    }

    [Test]
    public void ARefusedExeLeavesNothingReady()
    {
        var s = Make(Zip(("chalk.exe", "new")), accept: (_, v) => $"refused {v}");
        try
        {
            var p = Run(s);
            Check.Equal(PrepareStage.Unpack, p.Stage);
            Check.Equal("refused 0.15.1", p.Reason);
            Check.True(UpdateLayout.FindPrepared(s.Root, "0.15.0") is null);
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }

    [Test]
    public void AnOldElectronZipWithOneFolderIsHoisted()
    {
        var s = Make(Zip(("chalk-win32-x64/chalk.exe", "new"), ("chalk-win32-x64/resources/app.asar", "x")));
        try
        {
            var p = Run(s);
            Check.True(p.Ok);
            Check.True(File.Exists(Path.Combine(s.Root, "chalk-0.15.1", "resources", "app.asar")));
        }
        finally
        {
            Directory.Delete(s.Root, true);
        }
    }
}
