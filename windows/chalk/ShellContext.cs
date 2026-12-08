// 151-1: the shell. It shows the server screen or the page window, as the model says.
// 151-3: the tray, hide on close, and the signal from a second start.
using System.Runtime.InteropServices;

namespace Chalk;

/// <summary>
/// Owns the windows of the app and shows the server screen or the page window as AppModel says.
/// The app exits when the user chooses Quit, or when the user closes a window and the tray setting is off.
/// A close with the setting on hides the window, and the tray icon stays.
/// </summary>
internal sealed class ShellContext : ApplicationContext
{
    private readonly AppModel model;
    private readonly Tray tray;
    private ServerForm? serverForm;
    private MainForm? mainForm;
    // True while Render swaps windows.
    // A form that Render closes must not count as a close by the user, because that would exit the app.
    private bool switching;
    // True from Quit on, so that no close hides a window any more.
    private bool quitting;

    public ShellContext(AppModel model, SingleInstance? instance)
    {
        this.model = model;
        tray = new Tray(ShowWindow, SwitchServer, Quit);
        model.Changed += Render;
        Render();
        // The UI synchronization context exists only after Render created the first form.
        var ui = SynchronizationContext.Current ?? throw new InvalidOperationException("no UI synchronization context");
        instance?.Listen(() => ui.Post(_ => ShowWindow(), null));
    }

    /// <summary>Shows the window that matches the model. A page window stays open if its server did not change.</summary>
    private void Render()
    {
        switching = true;
        try
        {
            if (model.Server is Uri server)
            {
                CloseServerForm();
                if (mainForm is null || mainForm.Server != server)
                {
                    CloseMainForm();
                    mainForm = new MainForm(model, server);
                    mainForm.FormClosing += OnFormClosing;
                    mainForm.FormClosed += (_, _) => Closed(mainForm);
                    mainForm.Show();
                }
            }
            else
            {
                CloseMainForm();
                if (serverForm is null)
                {
                    serverForm = new ServerForm(model);
                    serverForm.FormClosing += OnFormClosing;
                    serverForm.FormClosed += (_, _) => Closed(serverForm);
                    serverForm.Show();
                }
                serverForm.Render();
            }
        }
        finally
        {
            switching = false;
        }
    }

    // Hides the window instead of closing it, as TrayRules.OnClose says. A close that Render makes passes.
    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (switching || sender is not Form form) return;
        if (TrayRules.OnClose(e.CloseReason, quitting, model.CloseToTray) != CloseAction.Hide) return;
        e.Cancel = true;
        form.Hide();
    }

    /// <summary>Shows the window of the app, restores it if minimized, and brings it to the foreground.</summary>
    private void ShowWindow()
    {
        Form? form = (Form?)mainForm ?? serverForm;
        if (form is null || form.IsDisposed) return;
        if (!form.Visible) form.Show();
        // SW_RESTORE keeps a maximized window maximized. Form.WindowState = Normal would not.
        if (form.WindowState == FormWindowState.Minimized) ShowWindowNative(form.Handle, SwRestore);
        form.Activate();
        SetForegroundWindow(form.Handle);
    }

    /// <summary>Shows the server screen and brings its window to the foreground.</summary>
    private void SwitchServer()
    {
        model.ChooseServer();
        ShowWindow();
    }

    /// <summary>Closes all windows and exits the app, whatever the tray setting says.</summary>
    private void Quit()
    {
        quitting = true;
        mainForm?.Close();
        serverForm?.Close();
        ExitThread();
    }

    /// <summary>
    /// Forgets a closed window.
    /// It exits the app if no window is left, the close was not a window swap of Render, and the app is not quitting.
    /// A close by the user reaches this method only if TrayRules.OnClose returned Close.
    /// </summary>
    private void Closed(Form form)
    {
        if (form == mainForm) mainForm = null;
        if (form == serverForm) serverForm = null;
        if (!switching && !quitting && mainForm is null && serverForm is null) ExitThread();
    }

    // Removes the tray icon first. Otherwise it stays in the notification area until the mouse passes over it.
    protected override void ExitThreadCore()
    {
        tray.Dispose();
        base.ExitThreadCore();
    }

    private void CloseServerForm()
    {
        var form = serverForm;
        serverForm = null;
        form?.Close();
    }

    private void CloseMainForm()
    {
        var form = mainForm;
        mainForm = null;
        form?.Close();
    }

    // The value of SW_RESTORE.
    private const int SwRestore = 9;

    [DllImport("user32.dll", EntryPoint = "ShowWindow")]
    private static extern bool ShowWindowNative(IntPtr window, int command);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);
}
