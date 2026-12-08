// 151-1: the page window. It shows the chalk page of the server in WebView2.
// 151-2: it also injects the bridge, applies the link and permission rules, recovers from process failures, and remembers the window.
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Chalk;

/// <summary>
/// A window with a WebView2 control that loads the page of one server.
/// It injects the bridge script, sorts links, grants permissions, reloads after a render process failure, and saves the placement and zoom.
/// Downloads need no code. The WebView2 default saves a file in the Downloads folder under a free name.
/// </summary>
internal sealed class MainForm : Form
{
    // One environment for all windows, so that they share the user data and the session.
    private static Task<CoreWebView2Environment>? environment;

    private readonly AppModel model;
    private readonly string serverOrigin;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };
    private readonly PageRecovery recovery = new();
    private readonly Stopwatch clock = Stopwatch.StartNew();
    // True after the first navigation succeeded. A later failed navigation does not return to the server screen.
    // A page problem that NavigationCompleted finds first (see PageProblem) does return to it.
    private bool loaded;

    public MainForm(AppModel model, Uri server)
    {
        this.model = model;
        Server = server;
        serverOrigin = ServerAddress.Origin(server)!;
        AutoScaleDimensions = new SizeF(96f, 96f);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "chalk";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1200, 800);
        MinimumSize = new Size(480, 360);
        Controls.Add(view);
        RestorePlacement();
    }

    /// <summary>The server that this window shows.</summary>
    public Uri Server { get; }

    /// <summary>Returns the shared WebView2 environment. The first call creates it, with the user data in AppPaths.WebViewData.</summary>
    public static Task<CoreWebView2Environment> Environment() =>
        environment ??= CoreWebView2Environment.CreateAsync(null, AppPaths.WebViewData);

    /// <summary>
    /// Starts WebView2 and loads the page.
    /// If WebView2 does not start, or the first navigation fails and is not a cancel, the model returns to the server screen.
    /// </summary>
    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            await view.EnsureCoreWebView2Async(await Environment());
        }
        catch (Exception ex) when (ex is WebView2RuntimeNotFoundException or COMException or InvalidOperationException)
        {
            model.LoadFailed(ex.Message);
            return;
        }
        var core = view.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
#if !DEBUG
        core.Settings.AreDevToolsEnabled = false;
#endif
        // The zoom factor is restored after the start and saved on each change.
        if (WindowPlacement.Zoom(model.Store.Get(WindowPlacement.ZoomKey)) is double zoom) view.ZoomFactor = zoom;
        view.ZoomFactorChanged += (_, _) => model.Store.Set(WindowPlacement.ZoomKey, view.ZoomFactor);

        await core.AddScriptToExecuteOnDocumentCreatedAsync(ShellBridge.Script(serverOrigin, Program.Version));
        core.WebMessageReceived += OnWebMessage;
        core.NavigationStarting += OnNavigationStarting;
        core.NewWindowRequested += OnNewWindowRequested;
        core.PermissionRequested += OnPermissionRequested;
        core.ProcessFailed += OnProcessFailed;
        core.DocumentTitleChanged += (_, _) => Text = string.IsNullOrWhiteSpace(core.DocumentTitle) ? "chalk" : core.DocumentTitle;
        core.NavigationCompleted += OnNavigationCompleted;
        core.Navigate(Server.AbsoluteUri);
        _ = model.VerifyAsync(Server);
    }

    /// <summary>Saves the placement of the window. A minimized or maximized window saves the bounds that it restores to.</summary>
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        model.Store.Set(WindowPlacement.Key, new WindowPlacement(bounds, WindowState == FormWindowState.Maximized).ToJson());
        base.OnFormClosing(e);
    }

    // Sets the saved bounds, and the maximized state, if enough of the window lies on a screen.
    private void RestorePlacement()
    {
        var saved = WindowPlacement.FromJson(model.Store.Get(WindowPlacement.Key));
        var areas = Screen.AllScreens.Select(s => s.WorkingArea);
        if (WindowPlacement.Restore(saved, areas, MinimumSize) is not WindowPlacement placement) return;
        StartPosition = FormStartPosition.Manual;
        Bounds = placement.Bounds;
        if (placement.Maximized) WindowState = FormWindowState.Maximized;
    }

    // The reply goes back through PostWebMessageAsJson. Switch server runs on the UI thread, after the handler returns.
    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var outcome = ShellBridge.Handle(args.WebMessageAsJson, args.Source, serverOrigin);
        if (outcome.ReplyJson is string reply) view.CoreWebView2.PostWebMessageAsJson(reply);
        if (outcome.Action == ShellAction.SwitchServer) BeginInvoke(model.ChooseServer);
    }

    // An in-app navigation passes. All others stop here.
    // A redirect away from the server returns to the server screen with the redirect message.
    // An external link opens the default browser, and a denied link does nothing.
    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs args)
    {
        var action = LinkRule.Classify(args.Uri, serverOrigin);
        if (action == LinkAction.InApp) return;
        args.Cancel = true;
        if (args.IsRedirected && Uri.TryCreate(args.Uri, UriKind.Absolute, out var target))
        {
            BeginInvoke(() => model.PageRefused(ServerAnswer.Redirected(ServerAddress.Label(target))));
            return;
        }
        if (action == LinkAction.External) OpenExternal(args.Uri);
    }

    // An in-app link loads in this window, an external link opens the default browser, and a denied link is blocked.
    // A Child link keeps the WebView2 default popup for now. Slice 151-6 replaces it with a child window that shares the environment.
    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs args)
    {
        switch (LinkRule.Classify(args.Uri, serverOrigin))
        {
            case LinkAction.InApp:
                args.Handled = true;
                view.CoreWebView2.Navigate(args.Uri);
                break;
            case LinkAction.External:
                args.Handled = true;
                OpenExternal(args.Uri);
                break;
            case LinkAction.Deny:
                args.Handled = true;
                break;
            case LinkAction.Child:
                break;
        }
    }

    // The profile saves a grant only. A denial is not saved, so the next request asks the rule again.
    private void OnPermissionRequested(object? sender, CoreWebView2PermissionRequestedEventArgs args)
    {
        var allowed = Permissions.Allowed(args.PermissionKind, args.Uri, serverOrigin);
        args.State = allowed ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
        args.SavesInProfile = allowed;
        args.Handled = true;
    }

    // A browser process exit stops the page. A render process exit or hang reloads the page.
    // Three of these within 60 s stop the page, as PageRecovery decides.
    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs args)
    {
        switch (args.ProcessFailedKind)
        {
            case CoreWebView2ProcessFailedKind.BrowserProcessExited:
                BeginInvoke(model.PageStopped);
                break;
            case CoreWebView2ProcessFailedKind.RenderProcessExited:
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive:
                if (recovery.Terminated(clock.Elapsed) == RecoveryAction.GiveUp) BeginInvoke(model.PageStopped);
                else view.CoreWebView2.Reload();
                break;
        }
    }

    // WebView2 reports a 4xx or 5xx page as a failed navigation.
    // The page problem check therefore runs before IsSuccess, or the status would reach the first-load rule as a plain error.
    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        var url = Uri.TryCreate(view.CoreWebView2.Source, UriKind.Absolute, out var source) ? source : null;
        if (args.HttpStatusCode > 0 && ServerProbe.PageProblem(args.HttpStatusCode, url, Server) is ServerAnswer problem)
        {
            model.PageRefused(problem);
            return;
        }
        if (args.IsSuccess)
        {
            loaded = true;
            return;
        }
        if (!loaded && args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
        {
            model.LoadFailed(args.WebErrorStatus.ToString());
        }
    }

    private static void OpenExternal(string uri)
    {
        try
        {
            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
        }
    }
}
