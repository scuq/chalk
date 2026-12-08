using System.Drawing;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Chalk.Tests;

internal sealed class LinkRuleTests
{
    private const string Server = "https://chat.example.org";

    [Test]
    public void SameOriginStaysInApp()
    {
        Check.Equal(LinkAction.InApp, LinkRule.Classify("https://chat.example.org/join/abc", Server));
        Check.Equal(LinkAction.InApp, LinkRule.Classify("https://chat.example.org/admin?x=1", Server));
        Check.Equal(LinkAction.InApp, LinkRule.Classify("https://CHAT.example.org:443/", Server));
    }

    [Test]
    public void OtherOriginsAndPortsGoToTheBrowser()
    {
        Check.Equal(LinkAction.External, LinkRule.Classify("https://example.com/", Server));
        Check.Equal(LinkAction.External, LinkRule.Classify("http://chat.example.org/", Server));
        Check.Equal(LinkAction.External, LinkRule.Classify("https://chat.example.org:8443/", Server));
        Check.Equal(LinkAction.External, LinkRule.Classify("mailto:someone@example.org", Server));
    }

    [Test]
    public void AboutBlankWindowsAreChildren()
    {
        Check.Equal(LinkAction.Child, LinkRule.Classify("about:blank", Server));
        Check.Equal(LinkAction.Child, LinkRule.Classify("", Server));
    }

    [Test]
    public void EverythingElseIsDenied()
    {
        foreach (var target in new[] { "file:///etc/passwd", "javascript:alert(1)", "chrome://settings",
                     "blob:https://chat.example.org/1234", "not a url", @"C:\Windows\notepad.exe", "ms-settings:privacy" })
        {
            Check.Equal(LinkAction.Deny, LinkRule.Classify(target, Server));
        }
    }

    [Test]
    public void WithNoServerNothingIsInApp()
    {
        Check.Equal(LinkAction.External, LinkRule.Classify("https://chat.example.org/", null));
    }
}

internal sealed class PageRecoveryTests
{
    private static TimeSpan S(double seconds) => TimeSpan.FromSeconds(seconds);

    [Test]
    public void ThirdTerminationInTheWindowGivesUp()
    {
        var r = new PageRecovery();
        Check.Equal(RecoveryAction.ReloadNow, r.Terminated(S(0)));
        Check.Equal(RecoveryAction.ReloadNow, r.Terminated(S(30)));
        Check.Equal(RecoveryAction.GiveUp, r.Terminated(S(59.9)));
        Check.Equal(RecoveryAction.ReloadNow, r.Terminated(S(60)));
    }

    [Test]
    public void OldTerminationsDoNotCount()
    {
        var r = new PageRecovery();
        for (var t = 0; t <= 300; t += 30) Check.Equal(RecoveryAction.ReloadNow, r.Terminated(S(t)));
    }

    [Test]
    public void StoppedPageShowsItsOwnMessage()
    {
        var model = new AppModel(new MemorySettings());
        model.Open(new Uri("https://chat.cyberdyne.example/"));
        model.PageStopped();
        Check.Equal(null, model.Server);
        Check.True(model.Message!.Contains("stopped repeatedly"));
        Check.True(!model.Message!.Contains("Could not reach"));
    }

    [Test]
    public void PageProblemKeepsChalkPages()
    {
        var a = new Uri("https://a.example.org/");
        var deep = new Uri("https://a.example.org/x");
        var b = new Uri("https://b.example.org:8443/");
        Check.Equal(null, ServerProbe.PageProblem(200, a, a));
        Check.Equal(null, ServerProbe.PageProblem(404, deep, a));
        Check.Equal(ServerAnswer.NotChalk, ServerProbe.PageProblem(404, a, a));
        Check.Equal(ServerAnswer.Unavailable, ServerProbe.PageProblem(503, deep, a));
        Check.Equal(ServerAnswer.Redirected("b.example.org:8443"), ServerProbe.PageProblem(200, b, a));
        Check.Equal(null, ServerProbe.PageProblem(200, null, a));
    }
}

internal sealed class ShellBridgeTests
{
    private const string Origin = "https://chat.example.org";
    private const string Page = "https://chat.example.org/some/page";

    private static JsonElement Parse(string? json) => JsonDocument.Parse(json!).RootElement;

    [Test]
    public void SwitchServerFromTheServerIsAccepted()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkShell","id":7,"body":{"op":"switchServer"}}""", Page, Origin);
        Check.Equal(ShellAction.SwitchServer, outcome.Action);
        var reply = Parse(outcome.ReplyJson);
        Check.Equal(7L, reply.GetProperty("id").GetInt64());
        Check.True(reply.GetProperty("reply").GetBoolean());
    }

    [Test]
    public void AnotherOriginIsRefused()
    {
        foreach (var source in new[] { "https://evil.example.org/", "http://chat.example.org/", "about:blank", "", null })
        {
            var outcome = ShellBridge.Handle("""{"handler":"chalkShell","id":1,"body":{"op":"switchServer"}}""", source, Origin);
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal("refused", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void UnknownRequestsGetAnError()
    {
        foreach (var json in new[]
                 {
                     """{"handler":"chalkShell","id":2,"body":{"op":"print"}}""",
                     """{"handler":"chalkShell","id":2,"body":"switchServer"}""",
                     """{"handler":"chalkPush","id":2,"body":{"op":"switchServer"}}""",
                     """{"id":2,"body":{"op":"switchServer"}}""",
                 })
        {
            var outcome = ShellBridge.Handle(json, Page, Origin);
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal("unknown request", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void ThemeColorsAreAccepted()
    {
        var outcome = ShellBridge.Handle(
            """{"handler":"chalkShell","id":4,"body":{"op":"theme","colors":["rgb(5, 8, 5)","rgb(140, 255, 168)","rgba(20, 58, 37, 1)"]}}""", Page, Origin);
        Check.Equal(ShellAction.Theme, outcome.Action);
        Check.True(Parse(outcome.ReplyJson).GetProperty("reply").GetBoolean());
        Check.Equal(new TitleColors(Color.FromArgb(5, 8, 5), Color.FromArgb(140, 255, 168), Color.FromArgb(20, 58, 37)), outcome.Colors);
    }

    [Test]
    public void BadThemeColorsGetAnError()
    {
        foreach (var colors in new[]
                 {
                     "",
                     ""","colors":"rgb(1, 2, 3)" """,
                     ""","colors":["rgb(1, 2, 3)","rgb(1, 2, 3)"]""",
                     ""","colors":["rgb(1, 2, 3)","rgb(1, 2, 3)","rgba(1, 2, 3, 0.5)"]""",
                     ""","colors":["rgb(1, 2, 3)","rgb(1, 2, 3)","#010203"]""",
                     ""","colors":["rgb(1, 2, 3)","rgb(1, 2, 3)","rgb(1, 2, 300)"]""",
                     ""","colors":["rgb(1, 2, 3)","rgb(1, 2, 3)",7]""",
                 })
        {
            var outcome = ShellBridge.Handle("""{"handler":"chalkShell","id":5,"body":{"op":"theme" """ + colors + "}}", Page, Origin);
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal(null, outcome.Colors);
            Check.Equal("bad colors", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void ThemeFromAnotherOriginIsRefused()
    {
        var outcome = ShellBridge.Handle(
            """{"handler":"chalkShell","id":6,"body":{"op":"theme","colors":["rgb(5, 8, 5)","rgb(1, 2, 3)","rgb(1, 2, 3)"]}}""", "https://evil.example.org/", Origin);
        Check.Equal(ShellAction.None, outcome.Action);
        Check.Equal("refused", Parse(outcome.ReplyJson).GetProperty("error").GetString());
    }

    [Test]
    public void DarkFollowsTheCaption()
    {
        Check.True(TitleColors.Default.Dark);
        // The --chalk-bg of each theme in web/src/theme.css, and the color-scheme of the theme.
        foreach (var (bg, dark) in new[]
                 {
                     (0xf7f5ee, false), (0xfafbfc, false), (0xffffff, false), (0xeff1f5, false),
                     (0x0a0420, true), (0x002b36, true), (0x1a1b26, true), (0x000000, true), (0x0a0607, true),
                     (0x0b0e08, true), (0x111214, true), (0x0b0d10, true), (0x1e1e2e, true),
                 })
        {
            Check.Equal(dark, new TitleColors(Color.FromArgb(bg >> 16, (bg >> 8) & 0xff, bg & 0xff), Color.Gray, Color.Gray).Dark);
        }
    }

    [Test]
    public void MessagesWithoutAnIdGetNoReply()
    {
        foreach (var json in new[] { "not json", "[]", "\"switchServer\"", """{"handler":"chalkShell","body":{"op":"switchServer"}}""",
                     """{"handler":"chalkShell","id":"1","body":{"op":"switchServer"}}""" })
        {
            Check.Equal(new BridgeOutcome(null, ShellAction.None), ShellBridge.Handle(json, Page, Origin));
        }
    }

    [Test]
    public void ShellMarkKeepsOnlyVersionCharacters()
    {
        Check.Equal("chalk-windows/0.14.8", ShellBridge.ShellMark("0.14.8"));
        Check.Equal("chalk-windows/0.0.0dev", ShellBridge.ShellMark("0.0.0-dev"));
        Check.Equal("chalk-windows/1.2.3script", ShellBridge.ShellMark("1.2.3\"</script>"));
    }

    [Test]
    public void ScriptCarriesTheOriginAndTheMarkAsJsonStrings()
    {
        var script = ShellBridge.Script("https://chat.example.org", "0.14.8");
        Check.True(script.Contains("const ORIGIN = \"https://chat.example.org\";"));
        Check.True(script.Contains("shell: \"chalk-windows/0.14.8\""));
        Check.True(!script.Contains("__CHALK_"));
    }

    [Test]
    public void ScriptCatchesOnlyTrustedShellKeys()
    {
        var script = ShellBridge.Script("https://chat.example.org", "0.14.8");
        Check.True(script.Contains("!e.isTrusted"));
        Check.True(script.Contains("e.ctrlKey && e.shiftKey && e.code === \"KeyS\""));
        Check.True(script.Contains("\"switchServer\""));
        Check.True(script.Contains("(e.key === \"q\" || e.key === \"Q\")"));
        Check.True(script.Contains("e.code === \"F11\""));
        Check.True(script.Contains("chalkShell.postMessage({ op })"));
    }
}

internal sealed class PermissionTests
{
    private const string Origin = "https://chat.example.org";

    [Test]
    public void TheServerGetsMediaNotificationsAndClipboard()
    {
        foreach (var kind in new[] { CoreWebView2PermissionKind.Camera, CoreWebView2PermissionKind.Microphone,
                     CoreWebView2PermissionKind.Notifications, CoreWebView2PermissionKind.ClipboardRead })
        {
            Check.True(Permissions.Allowed(kind, "https://chat.example.org/x", Origin));
        }
    }

    [Test]
    public void OtherKindsAndOriginsAreDenied()
    {
        Check.True(!Permissions.Allowed(CoreWebView2PermissionKind.Geolocation, "https://chat.example.org/", Origin));
        Check.True(!Permissions.Allowed(CoreWebView2PermissionKind.Camera, "https://evil.example.org/", Origin));
        Check.True(!Permissions.Allowed(CoreWebView2PermissionKind.Camera, "http://chat.example.org/", Origin));
        Check.True(!Permissions.Allowed(CoreWebView2PermissionKind.Microphone, null, Origin));
    }
}

internal sealed class WindowPlacementTests
{
    private static readonly Rectangle Screen = new(0, 0, 1920, 1040);
    private static readonly Size Minimum = new(480, 360);

    [Test]
    public void APlacementOnAScreenIsKept()
    {
        var saved = new WindowPlacement(new Rectangle(100, 100, 1200, 800), false);
        Check.Equal(saved, WindowPlacement.Restore(saved, [Screen], Minimum));
    }

    [Test]
    public void APlacementOffEveryScreenIsDropped()
    {
        var saved = new WindowPlacement(new Rectangle(3000, 100, 1200, 800), true);
        Check.Equal(null, WindowPlacement.Restore(saved, [Screen], Minimum));
        Check.Equal(null, WindowPlacement.Restore(new WindowPlacement(new Rectangle(1900, 1030, 1200, 800), false), [Screen], Minimum));
        Check.Equal(null, WindowPlacement.Restore(null, [Screen], Minimum));
    }

    [Test]
    public void ASmallPlacementGrowsToTheMinimum()
    {
        var restored = WindowPlacement.Restore(new WindowPlacement(new Rectangle(10, 10, 50, 40), false), [Screen], Minimum);
        Check.Equal(new Rectangle(10, 10, 480, 360), restored!.Value.Bounds);
    }

    [Test]
    public void JsonRoundTripsAndRejectsGarbage()
    {
        var saved = new WindowPlacement(new Rectangle(-5, 20, 1300, 900), true);
        Check.Equal(saved, WindowPlacement.FromJson(saved.ToJson()));
        Check.Equal(null, WindowPlacement.FromJson(null));
        Check.Equal(null, WindowPlacement.FromJson(System.Text.Json.Nodes.JsonNode.Parse("""{"x":1}""")));
        Check.Equal(null, WindowPlacement.FromJson(System.Text.Json.Nodes.JsonNode.Parse("""{"x":1,"y":1,"width":0,"height":5}""")));
        Check.Equal(null, WindowPlacement.FromJson(System.Text.Json.Nodes.JsonNode.Parse("""{"x":"a","y":1,"width":10,"height":5}""")));
    }

    [Test]
    public void ZoomOutsideTheRangeIsIgnored()
    {
        Check.Equal(1.25, WindowPlacement.Zoom(1.25));
        Check.Equal(null, WindowPlacement.Zoom(9.0));
        Check.Equal(null, WindowPlacement.Zoom(0.1));
        Check.Equal(null, WindowPlacement.Zoom(null));
        Check.Equal(null, WindowPlacement.Zoom("big"));
    }
}
