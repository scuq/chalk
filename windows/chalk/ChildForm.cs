// 151-6: the child window of the page, for example the call pop-out.
// The page opens it with window.open and an empty address. The window shares the WebView2 environment of the main window.
// 151-6c: the window has no title bar. A 12 px strip at the top moves it, the native sizing frame resizes it, and a close button shows in the top-right corner.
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

/// <summary>Names the part of the window that a point in the client area belongs to.</summary>
/// <remarks>
/// Client is the page. Caption moves the window. Top, TopLeft, and TopRight resize it from the top edge.
/// </remarks>
internal enum FrameHit { Client, Caption, Top, TopLeft, TopRight }

/// <summary>Holds the pure rules for the frame of a child window. All points are in client coordinates.</summary>
internal static class FrameRules
{
    // The constants are in CSS pixels at 96 DPI. The window scales them by DeviceDpi.

    /// <summary>The height of the top resize zone.</summary>
    public const int Border = 4;

    /// <summary>The height of the top strip. The strip moves the window and holds the close button.</summary>
    public const int Strip = 12;

    /// <summary>The width of the corner grip on each side of the top resize zone.</summary>
    public const int Corner = 14;

    /// <summary>The side of the square close button.</summary>
    public const int CloseSize = 28;

    /// <summary>The side of the square zone in the top-right corner where the close button shows.</summary>
    public const int CloseZone = 72;

    /// <summary>
    /// Returns the part of the window under the point p.
    /// A point below the strip, or above the client area, is Client.
    /// A point in the strip but below the border is Caption.
    /// A point in the border is TopLeft or TopRight within corner of a side, and Top elsewhere.
    /// </summary>
    public static FrameHit Hit(Point p, Size client, int border, int strip, int corner)
    {
        if (p.Y >= strip || p.Y < 0) return FrameHit.Client;
        if (p.Y >= border) return FrameHit.Caption;
        if (p.X < corner) return FrameHit.TopLeft;
        if (p.X >= client.Width - corner) return FrameHit.TopRight;
        return FrameHit.Top;
    }

    /// <summary>Reports whether the point p is in the square zone of the given side in the top-right corner.</summary>
    public static bool InCloseZone(Point p, Size client, int zone) =>
        p.X >= client.Width - zone && p.X < client.Width && p.Y >= 0 && p.Y < zone;
}

/// <summary>
/// The three theme colors of a child window frame.
/// Edge is the 1 px window edge and the strip (<c>--chalk-border</c>).
/// Button is the background of the close button (<c>--chalk-bg-elev</c>).
/// Text is the color of its symbol (<c>--chalk-fg</c>).
/// </summary>
internal readonly record struct FrameColors(Color Edge, Color Button, Color Text)
{
    /// <summary>The green palette of the Mac app and of the server screen. A window uses it until the page gives the theme colors.</summary>
    public static readonly FrameColors Default = new(Color.FromArgb(0x14, 0x3a, 0x25), Color.FromArgb(0x0a, 0x11, 0x0b), Color.FromArgb(0x8c, 0xff, 0xa8));

    /// <summary>
    /// A script for the main page. It returns an array of the three colors, in the order of the record.
    /// It reads each variable through the computed color of a hidden probe span, so every theme gives <c>rgb(r, g, b)</c>.
    /// </summary>
    public const string Script = """
        (() => {
          const probe = document.createElement("span");
          probe.style.display = "none";
          document.documentElement.append(probe);
          const read = (name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
          const colors = [read("--chalk-border"), read("--chalk-bg-elev"), read("--chalk-fg")];
          probe.remove();
          return colors;
        })()
        """;

    /// <summary>
    /// Returns the colors from the JSON that Script gave.
    /// It returns Default if the JSON is not an array of three <c>rgb</c> or <c>rgba</c> colors, or if a color is not opaque.
    /// </summary>
    public static FrameColors Parse(string? json)
    {
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(json ?? "");
            var items = doc.RootElement;
            if (items.ValueKind != System.Text.Json.JsonValueKind.Array || items.GetArrayLength() != 3) return Default;
            var colors = items.EnumerateArray().Select((e) => e.ValueKind == System.Text.Json.JsonValueKind.String ? Rgb(e.GetString()) : null).ToList();
            return colors.All((c) => c is not null) ? new FrameColors(colors[0]!.Value, colors[1]!.Value, colors[2]!.Value) : Default;
        }
        catch (System.Text.Json.JsonException)
        {
            return Default;
        }
    }

    internal static Color? Rgb(string? text)
    {
        var m = System.Text.RegularExpressions.Regex.Match(text ?? "", @"^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$");
        if (!m.Success) return null;
        if (m.Groups[4].Success && double.TryParse(m.Groups[4].Value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var alpha) && alpha < 1) return null;
        var parts = new[] { m.Groups[1], m.Groups[2], m.Groups[3] }.Select((g) => int.Parse(g.Value, System.Globalization.CultureInfo.InvariantCulture)).ToArray();
        return parts.All((v) => v <= 255) ? Color.FromArgb(parts[0], parts[1], parts[2]) : null;
    }
}

/// <summary>
/// A window for a page that the main page opened with window.open.
/// It has no bridge script, and it denies all permissions.
/// The page closes it with window.close, which arrives as WindowCloseRequested.
/// The window has no title bar. It keeps the native sizing frame, a thin top strip moves it, and a close button shows over the top-right corner of the page.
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
    private readonly Label close = new()
    {
        Text = "\u2715",
        TextAlign = ContentAlignment.MiddleCenter,
        Cursor = Cursors.Hand,
        Visible = false,
    };
    private readonly System.Windows.Forms.Timer hover = new() { Interval = 100 };
    private readonly int border;
    private readonly int strip;
    private readonly int corner;
    private readonly int closeZone;
    // The client size that the page asked for, plus the strip. OnHandleCreated restores it, because the new frame changes the client area.
    private readonly Size clientWanted;
    private FrameColors colors = FrameColors.Default;

    /// <summary>Creates the window. It scales the size and the position of the features by DeviceDpi, because the features are in CSS pixels.</summary>
    public ChildForm(string serverOrigin, CoreWebView2WindowFeatures features, Action<string> openInMain)
    {
        this.serverOrigin = serverOrigin;
        this.openInMain = openInMain;
        AutoScaleDimensions = new SizeF(96f, 96f);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "chalk";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var scale = DeviceDpi / 96f;
        border = (int)Math.Round(FrameRules.Border * scale);
        strip = (int)Math.Round(FrameRules.Strip * scale);
        corner = (int)Math.Round(FrameRules.Corner * scale);
        closeZone = (int)Math.Round(FrameRules.CloseZone * scale);
        Padding = new Padding(0, strip, 0, 0);
        var content = ChildWindowRules.ContentSize(features.HasSize, features.Width, features.Height);
        clientWanted = new Size((int)(content.Width * scale), (int)(content.Height * scale) + strip);
        ClientSize = clientWanted;
        MinimumSize = new Size(ChildWindowRules.MinSide, ChildWindowRules.MinSide);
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
        var closeSide = (int)Math.Round(FrameRules.CloseSize * scale);
        close.Size = new Size(closeSide, closeSide);
        close.Font = new Font("Segoe UI", closeSide * 0.5f, FontStyle.Regular, GraphicsUnit.Pixel);
        close.Click += (_, _) => Close();
        close.MouseEnter += (_, _) => close.ForeColor = Color.FromArgb(0xff, 0x52, 0x52);
        close.MouseLeave += (_, _) => close.ForeColor = colors.Text;
        ApplyColors(FrameColors.Default);
        Controls.Add(close);
        close.BringToFront();
        PlaceClose();
        // A timer reads the cursor, because the WebView2 control takes the mouse messages over the page, so the form gets no MouseMove there.
        hover.Tick += (_, _) => close.Visible = FrameRules.InCloseZone(PointToClient(Cursor.Position), ClientSize, closeZone);
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        PlaceClose();
    }

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        hover.Enabled = Visible;
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        hover.Dispose();
        base.OnFormClosed(e);
    }

    private void PlaceClose() => close.Location = new Point(ClientSize.Width - close.Width, strip);

    protected override void WndProc(ref Message m)
    {
        // WM_NCCALCSIZE: the default gives the client area inside the sizing frame.
        // The code then puts the top edge back, so only the caption and the top border go away.
        // The left, right, and bottom frame stay, with their resize zone outside the visible edge.
        // A maximized window keeps a top inset equal to the side inset, so the top does not go off the screen.
        if (m.Msg == WmNcCalcSize && m.WParam != IntPtr.Zero)
        {
            var left = Marshal.ReadInt32(m.LParam, 0);
            var top = Marshal.ReadInt32(m.LParam, 4);
            base.WndProc(ref m);
            var inset = Marshal.ReadInt32(m.LParam, 0) - left;
            Marshal.WriteInt32(m.LParam, 4, WindowState == FormWindowState.Maximized ? top + inset : top);
            return;
        }
        // WM_NCHITTEST: the default answers first. Only where it answers HTCLIENT does FrameRules.Hit
        // give the top resize zone, the move strip, or the page.
        if (m.Msg == WmNcHitTest)
        {
            base.WndProc(ref m);
            if (m.Result != HtClient) return;
            var screen = new Point(unchecked((short)(long)m.LParam), unchecked((short)((long)m.LParam >> 16)));
            m.Result = FrameRules.Hit(PointToClient(screen), ClientSize, border, strip, corner) switch
            {
                FrameHit.Caption => HtCaption,
                FrameHit.Top => HtTop,
                FrameHit.TopLeft => HtTopLeft,
                FrameHit.TopRight => HtTopRight,
                _ => HtClient,
            };
            return;
        }
        base.WndProc(ref m);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        var on = 1;
        _ = DwmSetWindowAttribute(Handle, DwmUseImmersiveDarkMode, ref on, sizeof(int));
        // Windows 11 rounds the corners of a window. The rule asks for square corners.
        var square = DwmCornerDoNotRound;
        _ = DwmSetWindowAttribute(Handle, DwmWindowCornerPreference, ref square, sizeof(int));
        PaintEdge();
        // SWP_FRAMECHANGED applies the new frame. The size change after it makes the client area the asked size plus the strip.
        _ = SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, SwpFrameChanged | SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate);
        Size += clientWanted - ClientSize;
    }

    // COLORREF has the byte order 0x00BBGGRR, not the order of Color.
    private static int ColorRef(Color c) => c.R | (c.G << 8) | (c.B << 16);

    /// <summary>Sets the colors of the window background, the close button, and (when the window has a handle) the DWM edge.</summary>
    public void ApplyColors(FrameColors next)
    {
        colors = next;
        BackColor = next.Edge;
        close.BackColor = next.Button;
        close.ForeColor = next.Text;
        if (IsHandleCreated) PaintEdge();
    }

    private void PaintEdge()
    {
        var color = ColorRef(colors.Edge);
        _ = DwmSetWindowAttribute(Handle, DwmBorderColor, ref color, sizeof(int));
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
    private const int DwmWindowCornerPreference = 33;
    private const int DwmCornerDoNotRound = 1;
    private const int DwmBorderColor = 34;
    private const int WmNcCalcSize = 0x0083;
    private const int WmNcHitTest = 0x0084;
    private const uint SwpNoSize = 0x0001, SwpNoMove = 0x0002, SwpNoZOrder = 0x0004, SwpNoActivate = 0x0010, SwpFrameChanged = 0x0020;
    private static readonly IntPtr HtClient = 1, HtCaption = 2, HtTop = 12, HtTopLeft = 13, HtTopRight = 14;

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
