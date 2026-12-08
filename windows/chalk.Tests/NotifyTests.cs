using System.Text.Json;
using System.Xml.Linq;

namespace Chalk.Tests;

internal sealed class BadgeTests
{
    [Test]
    public void LabelFollowsTheCount()
    {
        Check.Equal<string?>(null, Badge.Label(0));
        Check.Equal<string?>("", Badge.Label(Badge.Dot));
        Check.Equal<string?>("7", Badge.Label(7));
        Check.Equal<string?>("99", Badge.Label(99));
        Check.Equal<string?>("99+", Badge.Label(100));
    }

    [Test]
    public void ClampKeepsTheRange()
    {
        Check.Equal(Badge.Dot, Badge.Clamp(-50));
        Check.Equal(0, Badge.Clamp(0));
        Check.Equal(Badge.Max, Badge.Clamp(long.MaxValue));
    }

    [Test]
    public void TooltipNamesTheCount()
    {
        Check.Equal("chalk 1.2.3", Badge.Tooltip("1.2.3", 0));
        Check.Equal("chalk 1.2.3 — 1 unread", Badge.Tooltip("1.2.3", 1));
        Check.Equal("chalk 1.2.3 — 12 unread", Badge.Tooltip("1.2.3", 12));
        Check.Equal("chalk 1.2.3 — new activity", Badge.Tooltip("1.2.3", Badge.Dot));
    }

    [Test]
    public void DrawMakesASquareBitmap()
    {
        using var bitmap = Badge.Draw(5, 16);
        Check.Equal(16, bitmap.Width);
        Check.Equal(16, bitmap.Height);
        Check.True(bitmap.GetPixel(0, 0).A == 0);
        Check.True(bitmap.GetPixel(8, 2).A > 0);
    }
}

internal sealed class ToastTests
{
    [Test]
    public void XmlEscapesTheText()
    {
        var xml = XElement.Parse(ToastRules.Xml("a <b> & \"c\"", "x</text><text>y", silent: true));
        var texts = xml.Descendants("text").Select(t => t.Value).ToArray();
        Check.Sequence(["a <b> & \"c\"", "x</text><text>y"], texts);
        Check.Equal("true", xml.Element("audio")?.Attribute("silent")?.Value);
        Check.Equal("ToastGeneric", xml.Descendants("binding").Single().Attribute("template")?.Value);
    }

    [Test]
    public void XmlLeavesOutAnEmptyBodyAndTheSilenceIfNotAsked()
    {
        var xml = XElement.Parse(ToastRules.Xml("title", "", silent: false));
        Check.Equal(1, xml.Descendants("text").Count());
        Check.True(xml.Element("audio") is null);
    }

    [Test]
    public void TagFitsTheLimit()
    {
        Check.Equal("n4", ToastRules.Tag(null, 4));
        Check.Equal("n5", ToastRules.Tag("", 5));
        Check.Equal("chalk-ch-0b1c2d3e-0000-4000-8000-000000000001", ToastRules.Tag("chalk-ch-0b1c2d3e-0000-4000-8000-000000000001", 1));
        var longTag = new string('x', 100);
        var a = ToastRules.Tag(longTag, 1);
        Check.Equal(ToastRules.MaxTag, a.Length);
        Check.Equal(a, ToastRules.Tag(longTag, 2));
        Check.True(a != ToastRules.Tag(longTag + "y", 1));
    }
}

internal sealed class BadgeBridgeTests
{
    private const string Origin = "https://chat.example.org";

    private static BridgeOutcome Send(string body, string source = "https://chat.example.org/") =>
        ShellBridge.Handle($$"""{"handler":"chalkBadge","id":3,"body":{{body}}}""", source, Origin);

    [Test]
    public void BadgeCarriesTheClampedCount()
    {
        var outcome = Send("""{"op":"badge","count":4}""");
        Check.Equal(ShellAction.Badge, outcome.Action);
        Check.Equal(4, outcome.Count);
        Check.Equal("""{"id":3,"reply":true}""", outcome.ReplyJson);
        Check.Equal(Badge.Dot, Send("""{"op":"badge","count":-9}""").Count);
        Check.Equal(Badge.Max, Send("""{"op":"badge","count":12345678901}""").Count);
    }

    [Test]
    public void BadgeRefusesBadInput()
    {
        Check.Equal(ShellAction.None, Send("""{"op":"badge","count":"5"}""").Action);
        Check.Equal(ShellAction.None, Send("""{"op":"badge","count":2.5}""").Action);
        Check.Equal(ShellAction.None, Send("""{"op":"badge"}""").Action);
        var foreign = Send("""{"op":"badge","count":1}""", "https://evil.example/");
        Check.Equal(ShellAction.None, foreign.Action);
        Check.True(JsonDocument.Parse(foreign.ReplyJson!).RootElement.GetProperty("error").GetString() == "refused");
    }

    [Test]
    public void ScriptShimsTheBadgeApi()
    {
        var script = ShellBridge.Script(Origin, "1.0.0");
        Check.True(script.Contains("fixed(\"setAppBadge\""));
        Check.True(script.Contains("fixed(\"clearAppBadge\""));
        Check.True(script.Contains("handler(\"chalkBadge\")"));
    }
}
