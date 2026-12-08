// 151-2: the limit on reloads after a render process failure. This file follows ios/Shared/PageRecovery.swift.
// The background part of the Swift file is not here, because a desktop window has no background state.
namespace Chalk;

/// <summary>What the shell does after a render process failure.</summary>
internal enum RecoveryAction { ReloadNow, GiveUp }

/// <summary>Counts render process failures of one window.</summary>
internal sealed class PageRecovery
{
    public const int Limit = 3;
    public static readonly TimeSpan Window = TimeSpan.FromSeconds(60);

    private readonly List<TimeSpan> times = [];

    /// <summary>
    /// Records a failure at the time now, as a time since the start of the clock, and returns the action.
    /// The third failure within <see cref="Window"/> returns GiveUp and clears the record.
    /// Any other failure returns ReloadNow.
    /// </summary>
    public RecoveryAction Terminated(TimeSpan now)
    {
        times.RemoveAll(t => now - t >= Window);
        times.Add(now);
        if (times.Count < Limit) return RecoveryAction.ReloadNow;
        times.Clear();
        return RecoveryAction.GiveUp;
    }
}
