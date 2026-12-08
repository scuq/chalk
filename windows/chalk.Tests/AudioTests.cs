namespace Chalk.Tests;

internal sealed class AudioRuleTests
{
    [Test]
    public void DeviceEventsCount()
    {
        Check.True(AudioRules.Counts(AudioEvent.Added));
        Check.True(AudioRules.Counts(AudioEvent.Removed));
        Check.True(AudioRules.Counts(AudioEvent.StateChanged));
    }

    [Test]
    public void OnlyTheConsoleAndCommunicationsDefaultsCount()
    {
        Check.True(AudioRules.Counts(AudioEvent.DefaultChanged, AudioRules.Console));
        Check.True(AudioRules.Counts(AudioEvent.DefaultChanged, AudioRules.Communications));
        Check.True(!AudioRules.Counts(AudioEvent.DefaultChanged, AudioRules.Multimedia));
    }

    [Test]
    public void OnlyANewFriendlyNameCounts()
    {
        Check.True(AudioRules.Counts(AudioEvent.PropertyChanged, propertyFormat: AudioRules.FriendlyNameFormat, propertyId: AudioRules.FriendlyNameId));
        Check.True(!AudioRules.Counts(AudioEvent.PropertyChanged, propertyFormat: AudioRules.FriendlyNameFormat, propertyId: 2));
        Check.True(!AudioRules.Counts(AudioEvent.PropertyChanged, propertyFormat: Guid.NewGuid(), propertyId: AudioRules.FriendlyNameId));
    }
}

internal sealed class AudioBridgeTests
{
    private const string Origin = "https://chat.example.org";
    private static readonly AudioState State = new("Mic A", null, "Speakers B", "Headset C");

    [Test]
    public void GetAnswersTheDefaults()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkAudio","id":4,"body":{"op":"get"}}""",
            "https://chat.example.org/", Origin, readAudio: () => State);
        Check.Equal("""{"id":4,"reply":{"capture":{"default":"Mic A","communications":null},"render":{"default":"Speakers B","communications":"Headset C"}}}""", outcome.ReplyJson);
        Check.Equal(ShellAction.None, outcome.Action);
    }

    [Test]
    public void GetRefusesAnotherOrigin()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkAudio","id":4,"body":{"op":"get"}}""",
            "https://evil.example.org/", Origin, readAudio: () => State);
        Check.Equal("""{"id":4,"error":"refused"}""", outcome.ReplyJson);
    }

    [Test]
    public void GetWithoutAReaderIsUnknown()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkAudio","id":5,"body":{"op":"get"}}""", "https://chat.example.org/", Origin);
        Check.Equal("""{"id":5,"error":"unknown request"}""", outcome.ReplyJson);
    }

    [Test]
    public void PushHasThePageShape()
    {
        Check.Equal("""{"audio":{"capture":{"default":"Mic A","communications":null},"render":{"default":"Speakers B","communications":"Headset C"}}}""",
            ShellBridge.AudioPush(State));
    }

    [Test]
    public void TheScriptDefinesChalkDesktopAudio()
    {
        var script = ShellBridge.Script(Origin, "0.15.1");
        Check.True(script.Contains("handler(\"chalkAudio\")"));
        Check.True(script.Contains("      audio,\n"));
    }
}
