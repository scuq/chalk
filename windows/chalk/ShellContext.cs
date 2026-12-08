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
    // 151-5: the toasts and the taskbar overlay. badge is the last count that a page window set.
    private readonly Toasts toasts = new(AppIdentity.AppId);
    private readonly TaskbarOverlay overlay = new();
    private readonly ShellHooks hooks;
    // One idle clock for the app. Each change pushes the state to the page window.
    private readonly SystemIdle idle = new();
    // 151-4b: one reader of the sound devices. It needs the UI context, so the constructor creates it.
    private readonly SystemAudio audio;
    // The claim is kept so the hand-over can release it before the new process starts.
    private readonly SingleInstance? instance;
    // 151-9: the updater. It adds its entries to the tray menu.
    private readonly Update.UpdateController updates;
    private int badge;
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
        // The hooks need the UI context before the first form exists, so the context is set here and not after Render.
        if (SynchronizationContext.Current is not WindowsFormsSynchronizationContext)
        {
            SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
        }
        var ui = SynchronizationContext.Current!;
        tray = new Tray(ShowWindow, SwitchServer, Quit);
        audio = new SystemAudio(ui);
        hooks = new ShellHooks(ShowWindow, SetBadge, toasts, idle.Read, audio.Read, ui, Quit);
        idle.Changed += () => mainForm?.PushIdle(idle.Read());
        audio.Changed += () => mainForm?.PushAudio(audio.Read());
        model.Changed += Render;
        Render();
        this.instance = instance;
        instance?.Listen(() => ui.Post(_ => ShowWindow(), null));
        var exe = Environment.ProcessPath ?? Application.ExecutablePath;
        updates = new Update.UpdateController(model.Store, Program.Version, exe, Update.UpdateSource.ForThisBuild(Program.Version), HandOver);
        updates.Changed += () => tray.SetUpdateItems(updates.MenuItems(), updates.Run);
        tray.SetUpdateItems(updates.MenuItems(), updates.Run);
        updates.Start();
    }

    // 151-9: retargets the shortcuts, releases the single-instance claim so the new process can claim it,
    // starts the new chalk.exe in its folder, and quits. Returns false if the start failed. The claim is then gone for this run.
    private bool HandOver(Update.VersionDir target)
    {
        AppIdentity.Retarget(target.Exe);
        instance?.Dispose();
        try
        {
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(target.Exe)
            {
                WorkingDirectory = target.Dir,
                UseShellExecute = false,
            });
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException)
        {
            return false;
        }
        Quit();
        return true;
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
                    mainForm = new MainForm(model, server, hooks);
                    mainForm.TaskbarButton += ApplyBadge;
                    mainForm.FormClosing += OnFormClosing;
                    mainForm.FormClosed += (_, _) => Closed(mainForm);
                    mainForm.Show();
                }
            }
            else
            {
                CloseMainForm();
                SetBadge(0);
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

    // Keeps count, shows it in the tray tooltip and on the taskbar button.
    // The server screen clears it, because that screen has no unread messages.
    private void SetBadge(int count)
    {
        badge = count;
        tray.SetTooltip(Badge.Tooltip(Program.Version, count));
        ApplyBadge();
    }

    // Sets the overlay of the page window again. It runs after a count change and after the taskbar button is created.
    private void ApplyBadge()
    {
        if (mainForm is { IsHandleCreated: true, IsDisposed: false }) overlay.Set(mainForm.Handle, badge);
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
        // The overlay owns an icon handle. Destroy it at exit.
        overlay.Dispose();
        // The idle clock owns a window and a timer. Dispose them at exit.
        idle.Dispose();
        // 151-4b: the sound device reader owns a COM notification callback and a timer. Dispose them at exit.
        audio.Dispose();
        // The updater owns a timer and an HTTP client. Dispose them at exit.
        updates.Dispose();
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

/// <summary>
/// What a page window can ask of the shell: show the window, set the badge count, show or close toasts, and read the idle state and the sound devices.
/// Quit does what the tray item Quit does. Ui is the UI synchronization context, for callbacks that come from other threads.
/// </summary>
internal sealed record ShellHooks(Action ShowWindow, Action<int> SetBadge, Toasts Toasts, Func<IdleState> ReadIdle, Func<AudioState> ReadAudio, SynchronizationContext Ui, Action Quit);
