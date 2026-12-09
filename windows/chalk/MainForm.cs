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

    // 151-5: the serial for toasts of notifications that have no tag.
    private static long toastSerial;
    // Windows sends this message when it creates the taskbar button.
    private static readonly int TaskbarButtonCreated = RegisterWindowMessage("TaskbarButtonCreated");

    private readonly AppModel model;
    private readonly ShellHooks hooks;
    private readonly string serverOrigin;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };
    private readonly PageRecovery recovery = new();
    // The open child windows, for example the call pop-out. They close with this window.
    private readonly List<ChildForm> children = [];
    private readonly Stopwatch clock = Stopwatch.StartNew();
    // True after the first navigation succeeded. After it, only a failure to reach the server returns to the server screen (LoadRules).
    // A page problem that NavigationCompleted finds first (see PageProblem) also returns to it.
    private bool loaded;
    // The fullscreen state: F11 sets keyFullscreen, and the page sets pageFullscreen through the Fullscreen API.
    private bool keyFullscreen;
    private bool pageFullscreen;
    // The border style, window state, and normal bounds from before fullscreen. It is null if the window is not fullscreen.
    private Saved? saved;
    // The last window state that OnSizeChanged saw, so that it saves the placement only when the state changes.
    private FormWindowState lastState = FormWindowState.Normal;
    // 151-12: the colors of the title bar. The window keeps them, so a new handle gets them again.
    private TitleColors title = TitleColors.Default;
    // 151-13: true only while the page shows the chalk header in a layout that can show the compact bar. The page sets it, a new in-app navigation clears it, and the store does not keep it.
    private bool frameActive;
    // 151-13: true while the window has no title bar. ApplyFrame sets it.
    private bool frameless;

    public MainForm(AppModel model, Uri server, ShellHooks hooks)
    {
        this.model = model;
        this.hooks = hooks;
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

    /// <summary>Occurs when Windows creates the taskbar button of this window. The overlay icon must then be set again.</summary>
    public event Action? TaskbarButton;

    // The page must see visibilityState "hidden" in the tray and when minimized.
    // Otherwise chalk thinks the user watches an open chat and sends no banner. Measured: a hidden window reported "visible" and focus true.
    // The control must hide BEFORE the form hides. WinForms compares the effective visibility and does not pass a change to a child of a hidden form. Measured: IsVisible of the controller stayed True.
    protected override void SetVisibleCore(bool value)
    {
        if (!value) view.Visible = false;
        base.SetVisibleCore(value);
        if (value) SyncPageVisibility();
    }

    // The page gets keyboard focus again when the window is activated.
    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        if (view.Visible) view.Focus();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        SyncPageVisibility();
    }

    // Shows the control in a visible window that is not minimized, and hides it in all other cases.
    private void SyncPageVisibility()
    {
        if (Visible) view.Visible = WindowState != FormWindowState.Minimized;
    }

    // 151-12: removes the icon and the title text from the title bar. The bar has the theme colors from the start, so it is never white.
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        TitleBar.HideCaption(Handle);
        TitleBar.Apply(Handle, title);
        ApplyFrame();
    }

    // 151-12: sets the colors of the title bar, and paints all open child windows again.
    private void ApplyTheme(TitleColors colors)
    {
        title = colors;
        BackColor = colors.Caption;
        if (IsHandleCreated) TitleBar.Apply(Handle, colors);
        foreach (var child in children.ToList()) PaintChild(child);
    }

    /// <summary>151-13: returns the frame state for the page.</summary>
    private FrameState Frame() =>
        new(model.CompactTitleBar, WindowState == FormWindowState.Maximized, saved is not null);

    // 151-13: makes the frame match the option, the page layout, and fullscreen, and gives the new state to the page.
    // A normal window without a title bar keeps a top edge of FrameOption.TopEdge pixels at 96 DPI, scaled by DeviceDpi, in the caption color.
    // The user can drag this edge to resize the window.
    // SWP_FRAMECHANGED makes Windows send WM_NCCALCSIZE again.
    private void ApplyFrame()
    {
        if (!IsHandleCreated) return;
        frameless = FrameOption.Frameless(model.CompactTitleBar, frameActive, saved is not null);
        var edge = frameless && WindowState == FormWindowState.Normal ? (int)Math.Round(FrameOption.TopEdge * DeviceDpi / 96f) : 0;
        Padding = new Padding(0, edge, 0, 0);
        BackColor = title.Caption;
        _ = SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, SwpFrameChanged | SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate);
        PushToServerPage(ShellBridge.FramePush(Frame()));
    }

    // 151-13: runs a window request of the page. Close calls Form.Close, so the close-to-tray rule applies.
    private void RunWindowRequest(WindowRequest request)
    {
        switch (request)
        {
            case WindowRequest.Minimize:
                WindowState = FormWindowState.Minimized;
                break;
            case WindowRequest.Maximize:
                WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
                break;
            case WindowRequest.Close:
                Close();
                break;
        }
    }

    // Windows creates the taskbar button again each time the window is shown again, and the overlay is then gone.
    // 151-13: without a title bar, WM_NCCALCSIZE and WM_NCHITTEST work as in ChildForm.WndProc.
    protected override void WndProc(ref Message m)
    {
        if (frameless && m.Msg == WmNcCalcSize && m.WParam != IntPtr.Zero)
        {
            // The default handler puts the client area inside the frame. The code then restores the top of the client area, so only the caption goes away.
            // A maximized window keeps a top inset equal to the side inset, so the top does not go off the screen.
            var left = Marshal.ReadInt32(m.LParam, 0);
            var top = Marshal.ReadInt32(m.LParam, 4);
            base.WndProc(ref m);
            var inset = Marshal.ReadInt32(m.LParam, 0) - left;
            Marshal.WriteInt32(m.LParam, 4, WindowState == FormWindowState.Maximized ? top + inset : top);
            return;
        }
        if (frameless && m.Msg == WmNcHitTest)
        {
            base.WndProc(ref m);
            if (m.Result != HtClient) return;
            var edge = Padding.Top;
            var corner = (int)Math.Round(FrameRules.Corner * DeviceDpi / 96f);
            var screen = new Point(unchecked((short)(long)m.LParam), unchecked((short)((long)m.LParam >> 16)));
            m.Result = FrameRules.Hit(PointToClient(screen), ClientSize, edge, edge, corner) switch
            {
                FrameHit.Top => HtTop,
                FrameHit.TopLeft => HtTopLeft,
                FrameHit.TopRight => HtTopRight,
                _ => HtClient,
            };
            return;
        }
        base.WndProc(ref m);
        if (m.Msg == TaskbarButtonCreated) TaskbarButton?.Invoke();
    }

    /// <summary>Returns the shared WebView2 environment. The first call creates it, with the user data in AppPaths.WebViewData.</summary>
    public static Task<CoreWebView2Environment> Environment() =>
        environment ??= CoreWebView2Environment.CreateAsync(null, AppPaths.WebViewData, BrowserOptions());

    // The debug launcher sets WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS.
    // This method writes the joined switches to both the variable and the options, so that neither replaces the other.
    private static CoreWebView2EnvironmentOptions BrowserOptions()
    {
        const string variable = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        var arguments = BrowserArguments.Join(System.Environment.GetEnvironmentVariable(variable));
        System.Environment.SetEnvironmentVariable(variable, arguments);
        return new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = arguments };
    }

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
        // 151-13: an area with the CSS app-region: drag moves the window, as a title bar does.
        core.Settings.IsNonClientRegionSupportEnabled = true;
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
        core.NotificationReceived += OnNotification;
        core.ContainsFullScreenElementChanged += (_, _) =>
        {
            pageFullscreen = core.ContainsFullScreenElement;
            ApplyFullscreen();
        };
        core.Navigate(Server.AbsoluteUri);
        _ = model.VerifyAsync(Server);
    }

    /// <summary>Saves the placement of the window. A minimized or maximized window saves the bounds that it restores to.</summary>
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        SavePlacement();
        base.OnFormClosing(e);
    }

    // 151-10: the placement is also saved after each move or resize, so that a crash or a kill keeps the size.
    protected override void OnResizeEnd(EventArgs e)
    {
        base.OnResizeEnd(e);
        SavePlacement();
    }

    // 151-10: a change of the window state also saves the placement.
    protected override void OnSizeChanged(EventArgs e)
    {
        base.OnSizeChanged(e);
        if (WindowState != lastState)
        {
            lastState = WindowState;
            SavePlacement();
            // 151-13: the top edge and the maximize button of the page follow the window state.
            ApplyFrame();
        }
    }

    /// <summary>Saves the placement of the window. It saves nothing while the window is minimized, and in fullscreen it saves the placement from before fullscreen.</summary>
    private void SavePlacement()
    {
        if (!IsHandleCreated) return;
        WindowPlacement placement;
        if (saved is Saved before)
        {
            placement = new WindowPlacement(before.Bounds, before.State == FormWindowState.Maximized);
        }
        else
        {
            if (WindowState == FormWindowState.Minimized) return;
            var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            placement = new WindowPlacement(bounds, WindowState == FormWindowState.Maximized);
        }
        model.Store.Set(WindowPlacement.Key, placement.ToJson());
    }

    // The window settings that fullscreen changes.
    private readonly record struct Saved(FormBorderStyle Border, FormWindowState State, Rectangle Bounds);

    /// <summary>Switches fullscreen for F11. If fullscreen is on, it turns it off, and it also leaves page fullscreen.</summary>
    private void ToggleFullscreen()
    {
        if (keyFullscreen || pageFullscreen)
        {
            keyFullscreen = false;
            if (pageFullscreen) _ = view.CoreWebView2?.ExecuteScriptAsync("document.exitFullscreen && document.exitFullscreen()");
        }
        else
        {
            keyFullscreen = true;
        }
        ApplyFullscreen();
    }

    /// <summary>Makes the window match the fullscreen state: one borderless window over the whole screen of the window, or the saved placement again.</summary>
    private void ApplyFullscreen()
    {
        var want = keyFullscreen || pageFullscreen;
        if (want && saved is null)
        {
            saved = new Saved(FormBorderStyle, WindowState, WindowState == FormWindowState.Normal ? Bounds : RestoreBounds);
            var screen = Screen.FromControl(this).Bounds;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal;
            Bounds = screen;
        }
        else if (!want && saved is Saved before)
        {
            saved = null;
            FormBorderStyle = before.Border;
            Bounds = before.Bounds;
            WindowState = before.State;
        }
        ApplyFrame();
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

    /// <summary>Posts the idle state to the page, but only if the top document is on the server origin. A page on another origin never gets it.</summary>
    public void PushIdle(IdleState state) => PushToServerPage(ShellBridge.IdlePush(state));

    /// <summary>Posts the default sound devices to the page, but only if the top document is on the server origin.</summary>
    public void PushAudio(AudioState state) => PushToServerPage(ShellBridge.AudioPush(state));

    private void PushToServerPage(string json)
    {
        if (view.CoreWebView2 is { } core && core.Source is string source
            && Uri.TryCreate(source, UriKind.Absolute, out var url) && ServerAddress.Origin(url) == serverOrigin)
        {
            core.PostWebMessageAsJson(json);
        }
    }

    // The reply goes back through PostWebMessageAsJson. Switch server runs on the UI thread, after the handler returns.
    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var outcome = ShellBridge.Handle(args.WebMessageAsJson, args.Source, serverOrigin, hooks.ReadIdle, hooks.ReadAudio, Frame);
        if (outcome.ReplyJson is string reply) view.CoreWebView2.PostWebMessageAsJson(reply);
        if (outcome.Action == ShellAction.SwitchServer) BeginInvoke(model.ChooseServer);
        if (outcome.Action == ShellAction.Badge) hooks.SetBadge(outcome.Count);
        if (outcome.Action == ShellAction.Fullscreen) BeginInvoke(ToggleFullscreen);
        if (outcome.Action == ShellAction.Quit) BeginInvoke(hooks.Quit);
        if (outcome.Action == ShellAction.Theme && outcome.Colors is TitleColors colors) BeginInvoke(() => ApplyTheme(colors));
        if (outcome.Action == ShellAction.Frame && outcome.Frame is FrameRequest frame) BeginInvoke(() =>
        {
            model.CompactTitleBar = frame.Compact;
            frameActive = frame.Active;
            ApplyFrame();
        });
        if (outcome.Action == ShellAction.Window && outcome.Window is WindowRequest window) BeginInvoke(() => RunWindowRequest(window));
    }

    // An in-app navigation passes. All others stop here.
    // A redirect away from the server returns to the server screen with the redirect message.
    // An external link opens the default browser, and a denied link does nothing.
    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs args)
    {
        var action = LinkRule.Classify(args.Uri, serverOrigin);
        if (action == LinkAction.InApp)
        {
            // 151-14: only a new document load comes here. The new page has no chalk header yet, so the window gets its title bar back until the page claims the frame again.
            if (frameActive)
            {
                frameActive = false;
                ApplyFrame();
            }
            return;
        }
        args.Cancel = true;
        if (args.IsRedirected && Uri.TryCreate(args.Uri, UriKind.Absolute, out var target))
        {
            BeginInvoke(() => model.PageRefused(ServerAnswer.Redirected(ServerAddress.Label(target))));
            return;
        }
        if (action == LinkAction.External) OpenExternal(args.Uri);
    }

    // An in-app link loads in this window, an external link opens the default browser, and a denied link is blocked.
    // A Child link opens a ChildForm that shares the WebView2 environment.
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
                OpenChild(args);
                break;
        }
    }

    // The deferral holds the event while the child starts.
    // args.NewWindow must be set before the deferral completes.
    // If the start fails, the child closes and the page gets no window.
    private async void OpenChild(CoreWebView2NewWindowRequestedEventArgs args)
    {
        var deferral = args.GetDeferral();
        args.Handled = true;
        var child = new ChildForm(serverOrigin, args.WindowFeatures, OpenInApp);
        children.Add(child);
        child.FormClosed += (_, _) => children.Remove(child);
        // 151-12: a theme change reaches the pop-out through ApplyTheme. The pop-out also takes the colors again when it activates.
        child.Activated += (_, _) => PaintChild(child);
        PaintChild(child);
        child.Show();
        try
        {
            args.NewWindow = await child.Attach(await Environment());
        }
        catch (Exception ex) when (ex is COMException or InvalidOperationException)
        {
            child.Close();
        }
        finally
        {
            deferral.Complete();
        }
    }

    // Reads the theme colors from the main page and gives them to the child window.
    // It does nothing if the main page has no core yet. If the script fails, the child keeps its colors.
    private async void PaintChild(ChildForm child)
    {
        if (view.CoreWebView2 is not { } core) return;
        try
        {
            var colors = FrameColors.Parse(await core.ExecuteScriptAsync(FrameColors.Script));
            if (!child.IsDisposed) child.ApplyColors(colors);
        }
        catch (Exception ex) when (ex is COMException or InvalidOperationException)
        {
        }
    }

    // Loads an in-app link from a child window in the main window, and shows the main window.
    private void OpenInApp(string uri)
    {
        if (IsDisposed || view.CoreWebView2 is null) return;
        view.CoreWebView2.Navigate(uri);
        hooks.ShowWindow();
    }

    // The children close with the page window, for example on quit or on a server switch.
    // A hide to the tray does not close this form, so the children stay open, as in the Electron app.
    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        foreach (var child in children.ToList()) child.Close();
        base.OnFormClosed(e);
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
        if (LoadRules.ReturnsToServerScreen(loaded, args.WebErrorStatus))
        {
            model.LoadFailed(args.WebErrorStatus.ToString());
        }
    }

    // WebView2 gives each page notification to the app. Handled = true stops the toast of WebView2.
    // A notification from an origin that is not the server is refused.
    // A close request of the page closes the toast.
    // A click shows the window and reports the click, so the onclick of the page opens the right chat.
    // If the user dismisses the toast, the page gets a close report.
    // The page gets a show report only if Windows took the toast.
    private void OnNotification(object? sender, CoreWebView2NotificationReceivedEventArgs args)
    {
        args.Handled = true;
        if (!Uri.TryCreate(args.SenderOrigin, UriKind.Absolute, out var from) || ServerAddress.Origin(from) != serverOrigin) return;
        var notification = args.Notification;
        var tag = ToastRules.Tag(notification.Tag, Interlocked.Increment(ref toastSerial));
        var ui = hooks.Ui;
        notification.CloseRequested += (_, _) => hooks.Toasts.Close(tag);
        var shown = hooks.Toasts.Show(tag, notification.Title, notification.Body, notification.IsSilent,
            clicked: () => ui.Post(_ =>
            {
                hooks.ShowWindow();
                Report(notification.ReportClicked);
            }, null),
            dismissed: () => ui.Post(_ => Report(notification.ReportClosed), null));
        if (shown) Report(notification.ReportShown);
    }

    // Calls a report to the page. The page can be gone, so the errors are not passed on.
    private static void Report(Action report)
    {
        try
        {
            report();
        }
        catch (Exception e) when (e is COMException or InvalidOperationException or ObjectDisposedException)
        {
        }
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int RegisterWindowMessage(string name);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    private const int WmNcCalcSize = 0x0083;
    private const int WmNcHitTest = 0x0084;
    private const uint SwpNoSize = 0x0001, SwpNoMove = 0x0002, SwpNoZOrder = 0x0004, SwpNoActivate = 0x0010, SwpFrameChanged = 0x0020;
    private static readonly IntPtr HtClient = 1, HtTop = 12, HtTopLeft = 13, HtTopRight = 14;

    internal static void OpenExternal(string uri)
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
