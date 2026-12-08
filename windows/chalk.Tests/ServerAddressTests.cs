// 151-1: tests for ServerAddress. They follow ios/SharedTests/RulesTests.swift.
namespace Chalk.Tests;

/// <summary>Tests for the rules of a server address.</summary>
internal sealed class ServerAddressTests
{
    private static string? Normalized(string input) => ServerAddress.Normalize(input)?.AbsoluteUri;

    private static string? Loopback(string input) => ServerAddress.Normalize(input, loopbackHttp: true)?.AbsoluteUri;

    [Test]
    public void BareHostBecomesHttpsOrigin()
    {
        Check.Equal("https://chat.example.org/", Normalized("chat.example.org"));
        Check.Equal("https://chat.example.org:8443/", Normalized("  chat.example.org:8443  "));
    }

    [Test]
    public void PathQueryAndFragmentAreDropped()
    {
        Check.Equal("https://chat.example.org/", Normalized("https://chat.example.org/join/abc?x=1#frag"));
    }

    [Test]
    public void DefaultPortAndCaseAreNormalized()
    {
        Check.Equal("https://chat.example.org/", Normalized("https://chat.example.org:443"));
        Check.Equal("https://chat.example.org/", Normalized("HTTPS://Chat.Example.ORG"));
    }

    [Test]
    public void PlainHttpIsRejectedEvenForLoopbackWithoutTheDebugRule()
    {
        foreach (var input in new[] { "http://chat.example.org", "http://127.0.0.1:8080/", "http://localhost:8080", "http://[::1]:8080" })
        {
            Check.Equal(null, ServerAddress.Normalize(input, loopbackHttp: false));
        }
    }

    [Test]
    public void DebugRuleOpensPlainHttpOnlyToLoopback()
    {
        Check.Equal("http://127.0.0.1:8080/", Loopback("http://127.0.0.1:8080/x?y=1"));
        Check.Equal("http://localhost:8443/", Loopback("http://LocalHost:8443"));
        Check.Equal("http://localhost/", Loopback("http://localhost:80"));
        Check.Equal("http://[::1]:8443/", Loopback("http://[::1]:8443"));
        Check.Equal(null, Loopback("http://chat.example.org"));
        Check.Equal(null, Loopback("http://127.0.0.2"));
        Check.Equal(null, Loopback("http://localhost.chat.example.org"));
        Check.Equal("https://localhost:8443/", Loopback("localhost:8443"));
    }

    [Test]
    public void OtherSchemesCredentialsAndGarbageAreRejected()
    {
        foreach (var input in new[] { "ftp://chat.example.org", "file:///etc/passwd", "https://user:pw@chat.example.org", "", "   ", "https://", "not a host" })
        {
            Check.Equal(null, Normalized(input));
        }
    }

    [Test]
    public void OriginKeepsOnlyANonDefaultPort()
    {
        Check.Equal("https://chat.example.org", ServerAddress.Origin(new Uri("https://CHAT.example.org:443/x")));
        Check.Equal("https://chat.example.org:8443", ServerAddress.Origin(new Uri("https://chat.example.org:8443/")));
        Check.Equal("http://[::1]:8443", ServerAddress.Origin(new Uri("http://[::1]:8443/")));
    }

    [Test]
    public void LabelIsHostWithANonDefaultPort()
    {
        Check.Equal("b.example.org:8443", ServerAddress.Label(new Uri("https://b.example.org:8443/x")));
        Check.Equal("a.example.org", ServerAddress.Label(new Uri("https://a.example.org/")));
    }
}
