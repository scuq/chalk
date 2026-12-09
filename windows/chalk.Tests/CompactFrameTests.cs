using System.Drawing;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Chalk.Tests;

internal sealed class CompactFrameTests
{
    private const string Origin = "https://chat.example.org";
    private const string Page = "https://chat.example.org/some/page";

    private static JsonElement Parse(string? json) => JsonDocument.Parse(json!).RootElement;

    private static BridgeOutcome Send(string body, string? source = Page) =>
        ShellBridge.Handle("""{"handler":"chalkShell","id":3,"body":""" + body + "}", source, Origin,
            readFrame: () => new FrameState(true, false, false));

    [Test]
    public void CompactDefaultsOff()
    {
        Check.True(!FrameOption.Compact(null));
        Check.True(!FrameOption.Compact(JsonValue.Create("yes")));
        Check.True(!FrameOption.Compact(new JsonObject()));
        Check.True(!FrameOption.Compact(JsonValue.Create(false)));
        Check.True(FrameOption.Compact(JsonValue.Create(true)));
    }

    [Test]
    public void CompactSurvivesTheStore()
    {
        var store = new MemorySettings();
        var model = new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk));
        Check.True(!model.CompactTitleBar);
        model.CompactTitleBar = true;
        Check.True(new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk)).CompactTitleBar);
    }

    [Test]
    public void FramelessNeedsTheOptionTheLayoutAndNoFullscreen()
    {
        Check.True(FrameOption.Frameless(compact: true, active: true, fullscreen: false));
        Check.True(!FrameOption.Frameless(compact: false, active: true, fullscreen: false));
        Check.True(!FrameOption.Frameless(compact: true, active: false, fullscreen: false));
        Check.True(!FrameOption.Frameless(compact: true, active: true, fullscreen: true));
    }

    [Test]
    public void FrameRequestIsAccepted()
    {
        var outcome = Send("""{"op":"frame","compact":true,"active":false}""");
        Check.Equal(ShellAction.Frame, outcome.Action);
        Check.Equal(new FrameRequest(true, false), outcome.Frame);
        Check.True(Parse(outcome.ReplyJson).GetProperty("reply").GetBoolean());
    }

    [Test]
    public void BadFrameRequestsGetAnError()
    {
        foreach (var body in new[]
                 {
                     """{"op":"frame"}""",
                     """{"op":"frame","compact":true}""",
                     """{"op":"frame","compact":"true","active":true}""",
                     """{"op":"frame","compact":1,"active":true}""",
                 })
        {
            var outcome = Send(body);
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal("bad frame", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void FrameGetReadsTheState()
    {
        var reply = Parse(Send("""{"op":"frameGet"}""").ReplyJson).GetProperty("reply");
        Check.True(reply.GetProperty("compact").GetBoolean());
        Check.True(!reply.GetProperty("maximized").GetBoolean());
        Check.True(!reply.GetProperty("fullscreen").GetBoolean());
        var without = ShellBridge.Handle("""{"handler":"chalkShell","id":3,"body":{"op":"frameGet"}}""", Page, Origin);
        Check.Equal("unknown request", Parse(without.ReplyJson).GetProperty("error").GetString());
    }

    [Test]
    public void WindowRequestsAreAccepted()
    {
        foreach (var (action, request) in new[] { ("minimize", WindowRequest.Minimize), ("maximize", WindowRequest.Maximize), ("close", WindowRequest.Close) })
        {
            var outcome = Send("""{"op":"window","action":"%"}""".Replace("%", action));
            Check.Equal(ShellAction.Window, outcome.Action);
            Check.Equal(request, outcome.Window);
        }
    }

    [Test]
    public void BadWindowRequestsGetAnError()
    {
        foreach (var body in new[] { """{"op":"window"}""", """{"op":"window","action":"restore"}""", """{"op":"window","action":3}""" })
        {
            var outcome = Send(body);
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal("bad window action", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void FrameAndWindowFromAnotherOriginAreRefused()
    {
        foreach (var body in new[] { """{"op":"frame","compact":true,"active":true}""", """{"op":"window","action":"close"}""", """{"op":"frameGet"}""" })
        {
            var outcome = Send(body, "https://evil.example.org/");
            Check.Equal(ShellAction.None, outcome.Action);
            Check.Equal("refused", Parse(outcome.ReplyJson).GetProperty("error").GetString());
        }
    }

    [Test]
    public void FramePushHasNoId()
    {
        var push = Parse(ShellBridge.FramePush(new FrameState(true, true, false)));
        Check.True(!push.TryGetProperty("id", out _));
        Check.True(push.GetProperty("frame").GetProperty("maximized").GetBoolean());
    }

    [Test]
    public void TheTopEdgeOfAFramelessWindowResizes()
    {
        var client = new Size(1200, 800);
        Check.Equal(FrameHit.Top, FrameRules.Hit(new Point(600, 2), client, 4, 4, 14));
        Check.Equal(FrameHit.TopLeft, FrameRules.Hit(new Point(3, 1), client, 4, 4, 14));
        Check.Equal(FrameHit.TopRight, FrameRules.Hit(new Point(1195, 3), client, 4, 4, 14));
        Check.Equal(FrameHit.Client, FrameRules.Hit(new Point(600, 4), client, 4, 4, 14));
        // A maximized window has no top edge.
        Check.Equal(FrameHit.Client, FrameRules.Hit(new Point(600, 0), client, 0, 0, 14));
    }
}
