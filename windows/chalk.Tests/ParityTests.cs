using Microsoft.Web.WebView2.Core;

namespace Chalk.Tests;

/// <summary>Tests the rules that make the Windows app behave like the Electron app.</summary>
internal sealed class ParityTests
{
    private const string Origin = "https://chat.cyberdyne.example";

    [Test]
    public void BeforeTheFirstLoadEveryFailureButACancelReturns()
    {
        Check.True(LoadRules.ReturnsToServerScreen(false, CoreWebView2WebErrorStatus.CannotConnect));
        Check.True(LoadRules.ReturnsToServerScreen(false, CoreWebView2WebErrorStatus.Unknown));
        Check.True(!LoadRules.ReturnsToServerScreen(false, CoreWebView2WebErrorStatus.OperationCanceled));
    }

    [Test]
    public void AfterTheFirstLoadOnlyAnUnreachableServerReturns()
    {
        Check.True(LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.CannotConnect));
        Check.True(LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.HostNameNotResolved));
        Check.True(LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.Timeout));
        Check.True(LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.CertificateExpired));
        Check.True(!LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.OperationCanceled));
        Check.True(!LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.Unknown));
        Check.True(!LoadRules.ReturnsToServerScreen(true, CoreWebView2WebErrorStatus.ConnectionAborted));
    }

    [Test]
    public void FullscreenAndQuitAreShellRequests()
    {
        var full = ShellBridge.Handle("""{"handler":"chalkShell","id":4,"body":{"op":"fullscreen"}}""", Origin + "/", Origin);
        Check.Equal(ShellAction.Fullscreen, full.Action);
        Check.Equal("""{"id":4,"reply":true}""", full.ReplyJson);
        Check.Equal(ShellAction.Quit, ShellBridge.Handle("""{"handler":"chalkShell","id":5,"body":{"op":"quit"}}""", Origin + "/", Origin).Action);
        var foreign = ShellBridge.Handle("""{"handler":"chalkShell","id":6,"body":{"op":"quit"}}""", "https://acme.example/", Origin);
        Check.Equal(ShellAction.None, foreign.Action);
    }
}
