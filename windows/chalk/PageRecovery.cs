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

/// <summary>Decides which failed navigations return to the server screen.</summary>
internal static class LoadRules
{
    // 151-10: the statuses that mean the app cannot reach the server.
    private static readonly HashSet<Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus> Unreachable =
    [
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.CannotConnect,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.ConnectionReset,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.Disconnected,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.HostNameNotResolved,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.ServerUnreachable,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.Timeout,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.CertificateCommonNameIsIncorrect,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.CertificateExpired,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.CertificateIsInvalid,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.CertificateRevoked,
        Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.ClientCertificateContainsErrors,
    ];

    /// <summary>
    /// Reports whether a failed navigation returns to the server screen.
    /// Before the first successful load, every failure but a cancel returns.
    /// After it, only a failure to reach the server returns, as in the Electron app.
    /// </summary>
    public static bool ReturnsToServerScreen(bool loaded, Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus status) =>
        loaded ? Unreachable.Contains(status) : status != Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled;
}
