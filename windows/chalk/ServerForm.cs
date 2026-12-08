// 151-1: the server screen. The texts are the same as in the Mac app (ios/Shared/ServerScreen.swift).
// 151-3b: the screen is a page of the app in WebView2, with the design of the Mac server screen.
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Chalk;

/// <summary>The window where the user types a server address and picks a saved server.</summary>
internal sealed class ServerForm : Form
{
    // The page background color. It is also the color of the form and of the WebView2 control, so that no white flash shows before the page draws.
    private static readonly Color Ground = Color.FromArgb(0x05, 0x08, 0x05);

    private readonly AppModel model;
    private readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Ground };
    // True after the page sent ready. Before that, Render pushes nothing.
    private bool ready;

    public ServerForm(AppModel model)
    {
        this.model = model;
        AutoScaleDimensions = new SizeF(96f, 96f);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "chalk";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(520, 720);
        MinimumSize = new Size(380, 460);
        BackColor = Ground;
        Controls.Add(view);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        // Attribute 20 is DWMWA_USE_IMMERSIVE_DARK_MODE: a dark title bar.
        var on = 1;
        _ = DwmSetWindowAttribute(Handle, DwmUseImmersiveDarkMode, ref on, sizeof(int));
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            await view.EnsureCoreWebView2Async(await MainForm.Environment());
        }
        catch (Exception ex) when (ex is WebView2RuntimeNotFoundException or COMException or InvalidOperationException)
        {
            return;
        }
        // The page is not a browser: no context menu, no accelerator keys, no zoom, no status bar. DevTools stay on only in a Debug build.
        var core = view.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
#if !DEBUG
        core.Settings.AreDevToolsEnabled = false;
#endif
        core.AddWebResourceRequestedFilter(ServerScreenBridge.Origin + "/*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += OnResource;
        core.WebMessageReceived += OnMessage;
        // The page can go only to the shell origin. New windows are refused.
        core.NavigationStarting += (_, args) =>
        {
            if (!args.Uri.StartsWith(ServerScreenBridge.Origin + "/", StringComparison.Ordinal)) args.Cancel = true;
        };
        core.NewWindowRequested += (_, args) => args.Handled = true;
        core.Navigate(ServerScreenBridge.Origin + "/");
    }

    /// <summary>Draws the state of the model: the prompt, the message, and the list of servers. It pushes the state only after the page sent ready.</summary>
    public void Render()
    {
        if (ready) view.CoreWebView2.PostWebMessageAsJson(ServerScreenBridge.StateJson(model, Program.Version));
    }

    private void OnResource(object? sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        var environment = view.CoreWebView2.Environment;
        args.Response = ServerScreenBridge.Resource(args.Request.Uri) is var (body, type)
            ? environment.CreateWebResourceResponse(new MemoryStream(body), 200, "OK",
                $"Content-Type: {type}\r\nContent-Security-Policy: {ServerScreenBridge.Csp}\r\nCache-Control: no-store")
            : environment.CreateWebResourceResponse(null, 404, "Not Found", "");
    }

    private void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        // Open needs a server of the saved list. CloseToTray writes only a real change.
        switch (ServerScreenBridge.Parse(args.WebMessageAsJson, args.Source))
        {
            case ScreenCommand.Ready:
                ready = true;
                Render();
                break;
            case ScreenCommand.Connect connect:
                _ = model.ConnectAsync(connect.Address);
                break;
            case ScreenCommand.Open open when model.Servers.Servers.Contains(open.Url):
                model.Open(open.Url);
                break;
            case ScreenCommand.Forget forget:
                model.Forget(forget.Url);
                break;
            case ScreenCommand.CloseToTray tray when tray.On != model.CloseToTray:
                model.CloseToTray = tray.On;
                break;
        }
    }

    private const int DwmUseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
