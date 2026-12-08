namespace Chalk.Tests;

internal sealed class IdleRuleTests
{
    [Test]
    public void IdleTimeSurvivesTheTickWrap()
    {
        Check.Equal(5_000L, IdleRules.IdleMs(15_000, 10_000));
        Check.Equal(0L, IdleRules.IdleMs(7, 7));
        Check.Equal(20L, IdleRules.IdleMs(10, uint.MaxValue - 9));
    }

    [Test]
    public void SessionFlagsDecideTheLock()
    {
        Check.True(IdleRules.Locked(IdleRules.SessionLockedFlag, IdleRules.SessionActiveState, false, false));
        Check.True(!IdleRules.Locked(IdleRules.SessionUnlockedFlag, IdleRules.SessionActiveState, true, false));
    }

    [Test]
    public void UnknownFlagsFallBackToTheLockEvent()
    {
        Check.True(IdleRules.Locked(-1, IdleRules.SessionActiveState, true, false));
        Check.True(!IdleRules.Locked(null, null, false, false));
        Check.True(IdleRules.Locked(null, null, true, false));
    }

    [Test]
    public void DisplayOffOrInactiveSessionCountsAsLocked()
    {
        Check.True(IdleRules.Locked(IdleRules.SessionUnlockedFlag, IdleRules.SessionActiveState, false, true));
        Check.True(IdleRules.Locked(IdleRules.SessionUnlockedFlag, 4, false, false));
    }
}

internal sealed class IdleBridgeTests
{
    private const string Origin = "https://chat.example.org";

    [Test]
    public void GetAnswersTheCurrentState()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkIdle","id":9,"body":{"op":"get"}}""",
            "https://chat.example.org/", Origin, () => new IdleState(42_000, true));
        Check.Equal("""{"id":9,"reply":{"idleMs":42000,"locked":true}}""", outcome.ReplyJson);
        Check.Equal(ShellAction.None, outcome.Action);
    }

    [Test]
    public void GetRefusesAnotherOrigin()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkIdle","id":9,"body":{"op":"get"}}""",
            "https://evil.example.org/", Origin, () => new IdleState(1, false));
        Check.Equal("""{"id":9,"error":"refused"}""", outcome.ReplyJson);
    }

    [Test]
    public void GetWithoutAClockIsUnknown()
    {
        var outcome = ShellBridge.Handle("""{"handler":"chalkIdle","id":2,"body":{"op":"get"}}""", "https://chat.example.org/", Origin);
        Check.Equal("""{"id":2,"error":"unknown request"}""", outcome.ReplyJson);
    }

    [Test]
    public void PushHasThePageShape()
    {
        Check.Equal("""{"idle":{"idleMs":15000,"locked":false}}""", ShellBridge.IdlePush(new IdleState(15_000, false)));
    }
}
