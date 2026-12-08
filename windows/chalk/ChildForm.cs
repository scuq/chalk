// 151-6: the child window of the page, for example the call pop-out.
// The page opens it with window.open and an empty address. The window shares the WebView2 environment of the main window.
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Chalk;

/// <summary>Holds the pure rules for the size and the position of a child window.</summary>
internal static class ChildWindowRules
{
    public const int MinSide = 100;
    public const int MaxSide = 8192;
    public static readonly Size DefaultSize = new(520, 680);

    /// <summary>
    /// Returns the inner size in CSS pixels from the width and height of the features string of window.open.
    /// A side is clamped to 100 through 8192, as <c>parseWindowFeatures</c> in <c>desktop/src/links.ts</c> does.
    /// Without a size, or with a side of 0, it returns DefaultSize (520 by 680), the default of Electron.
    /// </summary>
    public static Size ContentSize(bool hasSize, uint width, uint height) =>
        hasSize && width > 0 && height > 0
            ? new Size(Clamp(width), Clamp(height))
            : DefaultSize;

    /// <summary>
    /// Returns the top-left point for the window.
    /// It returns null, and the caller centers the window, if the features give no position or the point is on the working area of no screen.
    /// </summary>
    public static Point? Position(bool hasPosition, uint left, uint top, Size size, IReadOnlyList<Rectangle> workAreas)
    {
        if (!hasPosition || left > int.MaxValue || top > int.MaxValue) return null;
        var place = new Rectangle((int)left, (int)top, size.Width, size.Height);
        foreach (var area in workAreas)
        {
            if (area.Contains(place.Location)) return place.Location;
        }
        return null;
    }

    private static int Clamp(uint value) => (int)Math.Clamp(value, (uint)MinSide, (uint)MaxSide);
}

/// <summary>
/// A window for a page that the main page opened with window.open.
/// It has no bridge script, and it denies all permissions.
/// The page closes it with window.close, which arrives as WindowCloseRequested.
/// </summary>
/// <remarks>
/// An in-app link loads in the main window, and an external link opens the browser.
/// All other targets are blocked.
/// </remarks>
internal sealed class ChildForm : Form
{
    private readonly string serverOrigin;
    private readonly Action<string> openInMain;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };

    /// <summary>Creates the window. It scales the size and the position of the features by DeviceDpi, because the features are in CSS pixels.</summary>
    public ChildForm(string serverOrigin, CoreWebView2WindowFeatures features, Action<string> openInMain)
    {
        this.serverOrigin = serverOrigin;
        this.openInMain = openInMain;
        AutoScaleDimensions = new SizeF(96f, 96f);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "chalk";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.Black;
        var scale = DeviceDpi / 96f;
        var content = ChildWindowRules.ContentSize(features.HasSize, features.Width, features.Height);
        ClientSize = new Size((int)(content.Width * scale), (int)(content.Height * scale));
        var areas = Screen.AllScreens.Select((s) => s.WorkingArea).ToList();
        if (ChildWindowRules.Position(features.HasPosition, (uint)(features.Left * scale), (uint)(features.Top * scale), Size, areas) is Point at)
        {
            StartPosition = FormStartPosition.Manual;
            Location = at;
        }
        else
        {
            StartPosition = FormStartPosition.CenterScreen;
        }
        Controls.Add(view);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var on = 1;
        _ = DwmSetWindowAttribute(Handle, DwmUseImmersiveDarkMode, ref on, sizeof(int));
    }

    /// <summary>Starts WebView2 in the window and returns the core. The caller sets it as args.NewWindow.</summary>
    public async Task<CoreWebView2> Attach(CoreWebView2Environment environment)
    {
        await view.EnsureCoreWebView2Async(environment);
        var core = view.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
#if !DEBUG
        core.Settings.AreDevToolsEnabled = false;
#endif
        core.DocumentTitleChanged += (_, _) => Text = string.IsNullOrWhiteSpace(core.DocumentTitle) ? "chalk" : core.DocumentTitle;
        core.WindowCloseRequested += (_, _) => BeginInvoke(Close);
        core.NavigationStarting += OnNavigationStarting;
        core.NewWindowRequested += OnNewWindowRequested;
        core.PermissionRequested += (_, args) =>
        {
            args.State = CoreWebView2PermissionState.Deny;
            args.Handled = true;
        };
        return core;
    }

    // Only about:blank loads in the child. The opener writes the page into it. All other addresses go to Route.
    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs args)
    {
        if (args.Uri == "about:blank") return;
        args.Cancel = true;
        Route(args.Uri);
    }

    // The child opens no window of its own. The address of the request goes to Route.
    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs args)
    {
        args.Handled = true;
        Route(args.Uri);
    }

    // An in-app address loads in the main window, an external address opens the browser, and any other address is dropped.
    private void Route(string uri)
    {
        switch (LinkRule.Classify(uri, serverOrigin))
        {
            case LinkAction.InApp:
                BeginInvoke(() => openInMain(uri));
                break;
            case LinkAction.External:
                MainForm.OpenExternal(uri);
                break;
        }
    }

    private const int DwmUseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
