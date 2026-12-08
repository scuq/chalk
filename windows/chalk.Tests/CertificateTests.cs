using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;

namespace Chalk.Tests;

/// <summary>Holds the public signing certificate in windows/ and the fingerprint in the README together.</summary>
internal sealed class CertificateTests
{
    private static string RepoFile(params string[] parts)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var path = Path.Combine([dir.FullName, .. parts]);
            if (File.Exists(path)) return path;
        }
        throw new CheckFailed($"{Path.Combine(parts)} not found above {AppContext.BaseDirectory}");
    }

    [Test]
    public void TheReadmePinsTheCommittedCertificate()
    {
        var bytes = File.ReadAllBytes(RepoFile("windows", "chalk-codesign.cer"));
        var hash = Convert.ToHexString(SHA256.HashData(bytes));
        var readme = File.ReadAllText(RepoFile("README.md"));
        var pinned = Regex.Match(readme, @"-ne '([0-9A-F]{64})'").Groups[1].Value;
        Check.Equal(hash, pinned);
    }

    [Test]
    public void TheCommittedCertificateSignsCodeOnly()
    {
        var cert = X509CertificateLoader.LoadCertificate(File.ReadAllBytes(RepoFile("windows", "chalk-codesign.cer")));
        var basic = cert.Extensions.OfType<X509BasicConstraintsExtension>().Single();
        Check.True(basic.Critical && !basic.CertificateAuthority);
        var usage = cert.Extensions.OfType<X509EnhancedKeyUsageExtension>().Single();
        Check.True(usage.Critical);
        Check.Sequence(["1.3.6.1.5.5.7.3.3"], usage.EnhancedKeyUsages.Cast<Oid>().Select(o => o.Value!));
    }
}
