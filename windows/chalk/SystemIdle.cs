// 151-4: the idle and lock state of Windows for window.chalkDesktop.idle.
// The state has two values: the milliseconds since the last input, and a locked flag.
// The rules are in IdleRules, which has no Windows calls, so tests can run them.
// SystemIdle reads the Windows signals and tells the shell when the state can have changed.
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Chalk;

/// <summary>The idle state of the session: IdleMs is the time since the last keyboard or mouse input, and Locked is true if the session counts as locked.</summary>
internal readonly record struct IdleState(long IdleMs, bool Locked)
{
    /// <summary>Returns the state in the shape that the page gets: the keys idleMs and locked.</summary>
    public Dictionary<string, object> ToPage() => new() { ["idleMs"] = IdleMs, ["locked"] = Locked };
}

/// <summary>The rules that turn Windows values into an idle state. They make no Windows calls.</summary>
internal static class IdleRules
{
    /// <summary>The time between two timer pushes, in milliseconds.</summary>
    public const int PollMs = 15_000;

    /// <summary>The value of the WTSINFOEX session flags for a locked session (WTS_SESSIONSTATE_LOCK).</summary>
    public const int SessionLockedFlag = 0;

    /// <summary>The value of the WTSINFOEX session flags for an unlocked session (WTS_SESSIONSTATE_UNLOCK).</summary>
    public const int SessionUnlockedFlag = 1;

    /// <summary>The value of the WTSINFOEX session state for an active session (WTSActive).</summary>
    public const int SessionActiveState = 0;

    /// <summary>Returns the milliseconds from lastInputTicks to nowTicks.</summary>
    // Both values are 32-bit millisecond ticks that wrap after 49.7 days.
    // The unchecked subtraction stays correct across the wrap.
    public static long IdleMs(uint nowTicks, uint lastInputTicks) => unchecked(nowTicks - lastInputTicks);

    /// <summary>Reports whether the session counts as locked.</summary>
    /// <param name="sessionFlags">The WTSINFOEX session flags: 0 is locked, 1 is unlocked, and -1 or null is unknown.</param>
    /// <param name="sessionState">The WTSINFOEX session state, or null if the query failed.</param>
    /// <param name="eventLocked">True if the last WTS_SESSION_LOCK or WTS_SESSION_UNLOCK event was a lock.</param>
    /// <param name="displayOff">True if the console display is off.</param>
    // The checks run in this order: display off, a session state other than WTSActive (for example a
    // disconnected remote session), the session flags, and last the last session event.
    public static bool Locked(int? sessionFlags, int? sessionState, bool eventLocked, bool displayOff)
    {
        if (displayOff) return true;
        if (sessionState is int state && state != SessionActiveState) return true;
        return sessionFlags switch
        {
            SessionLockedFlag => true,
            SessionUnlockedFlag => false,
            _ => eventLocked,
        };
    }
}

/// <summary>
/// Reads the idle state of Windows and raises Changed when it can have changed.
/// It owns a hidden top-level window, a timer, and the power registrations, and Dispose releases them.
/// Use it on the UI thread only.
/// </summary>
// The window is not message-only, because a message-only window gets no broadcasts.
// It receives WM_WTSSESSION_CHANGE and WM_POWERBROADCAST with PBT_POWERSETTINGCHANGE.
// It registers GUID_CONSOLE_DISPLAY_STATE (value 0 is off) and GUID_SESSION_USER_PRESENCE.
// A change of user presence only raises Changed. It does not count as locked,
// because the page applies its own idle threshold to idleMs.
// A resume from standby raises Changed. A 15 s timer raises it too, as the Mac app does (ios/chalkMac/MacIdle.swift).
internal sealed class SystemIdle : NativeWindow, IDisposable
{
    private const int WmWtsSessionChange = 0x02B1;
    private const int WmPowerBroadcast = 0x0218;
    private const int PbtPowerSettingChange = 0x8013;
    private const int WtsSessionLock = 7;
    private const int WtsSessionUnlock = 8;
    private static readonly Guid ConsoleDisplayState = new("6FE69556-704A-47A0-8F24-C28D936FDA47");
    private static readonly Guid SessionUserPresence = new("3C0F4548-C03F-4C4D-B9F2-237EDE686376");

    private readonly System.Windows.Forms.Timer timer = new() { Interval = IdleRules.PollMs };
    private readonly List<IntPtr> powerRegistrations = [];
    private bool eventLocked;
    private bool displayOff;
    private bool registered;

    public SystemIdle()
    {
        CreateHandle(new CreateParams());
        registered = WTSRegisterSessionNotification(Handle, 0);
        foreach (var guid in new[] { ConsoleDisplayState, SessionUserPresence })
        {
            var g = guid;
            var registration = RegisterPowerSettingNotification(Handle, ref g, 0);
            if (registration != IntPtr.Zero) powerRegistrations.Add(registration);
        }
        SystemEvents.PowerModeChanged += OnPowerModeChanged;
        timer.Tick += (_, _) => Changed?.Invoke();
        timer.Start();
    }

    /// <summary>Raised on the UI thread when the idle state can have changed. Call Read to get the new state.</summary>
    public event Action? Changed;

    /// <summary>Returns the idle state now. If GetLastInputInfo fails, IdleMs is 0.</summary>
    public IdleState Read()
    {
        var info = new LastInputInfo { Size = (uint)Marshal.SizeOf<LastInputInfo>() };
        var idleMs = GetLastInputInfo(ref info) ? IdleRules.IdleMs((uint)System.Environment.TickCount, info.Time) : 0;
        var (flags, state) = SessionInfo();
        return new IdleState(idleMs, IdleRules.Locked(flags, state, eventLocked, displayOff));
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmWtsSessionChange)
        {
            var reason = m.WParam.ToInt32();
            if (reason == WtsSessionLock) eventLocked = true;
            if (reason == WtsSessionUnlock) eventLocked = false;
            Changed?.Invoke();
        }
        else if (m.Msg == WmPowerBroadcast && m.WParam.ToInt32() == PbtPowerSettingChange && m.LParam != IntPtr.Zero)
        {
            var setting = Marshal.PtrToStructure<PowerBroadcastSetting>(m.LParam);
            var value = setting.DataLength >= 4 ? Marshal.ReadInt32(m.LParam, Marshal.OffsetOf<PowerBroadcastSetting>(nameof(PowerBroadcastSetting.Data)).ToInt32()) : -1;
            if (setting.PowerSetting == ConsoleDisplayState) displayOff = value == 0;
            Changed?.Invoke();
        }
        base.WndProc(ref m);
    }

    private void OnPowerModeChanged(object? sender, PowerModeChangedEventArgs e)
    {
        if (e.Mode == PowerModes.Resume) Changed?.Invoke();
    }

    // Class 25 of WTSQuerySessionInformation is WTSSessionInfoEx. Level is at offset 0 and must be 1.
    // The union starts at offset 8, because WTSINFOEX_LEVEL1 holds LARGE_INTEGER fields.
    // SessionState is therefore at offset 12 and SessionFlags at offset 16.
    // The result is (null, null) if the query fails or the buffer has another layout.
    private static (int? Flags, int? State) SessionInfo()
    {
        if (!WTSQuerySessionInformation(IntPtr.Zero, -1, 25, out var buffer, out var bytes) || buffer == IntPtr.Zero) return (null, null);
        try
        {
            if (bytes < 20 || Marshal.ReadInt32(buffer, 0) != 1) return (null, null);
            return (Marshal.ReadInt32(buffer, 16), Marshal.ReadInt32(buffer, 12));
        }
        finally
        {
            WTSFreeMemory(buffer);
        }
    }

    public void Dispose()
    {
        timer.Dispose();
        SystemEvents.PowerModeChanged -= OnPowerModeChanged;
        foreach (var registration in powerRegistrations) UnregisterPowerSettingNotification(registration);
        powerRegistrations.Clear();
        if (registered) WTSUnRegisterSessionNotification(Handle);
        registered = false;
        DestroyHandle();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct LastInputInfo
    {
        public uint Size;
        public uint Time;
    }

    // Data is the first byte of the value. The value of both settings is a DWORD at offset 20.
    [StructLayout(LayoutKind.Sequential)]
    private struct PowerBroadcastSetting
    {
        public Guid PowerSetting;
        public uint DataLength;
        public byte Data;
    }

    [DllImport("user32.dll")]
    private static extern bool GetLastInputInfo(ref LastInputInfo info);

    [DllImport("wtsapi32.dll")]
    private static extern bool WTSRegisterSessionNotification(IntPtr window, int flags);

    [DllImport("wtsapi32.dll")]
    private static extern bool WTSUnRegisterSessionNotification(IntPtr window);

    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode)]
    private static extern bool WTSQuerySessionInformation(IntPtr server, int sessionId, int infoClass, out IntPtr buffer, out int bytes);

    [DllImport("wtsapi32.dll")]
    private static extern void WTSFreeMemory(IntPtr memory);

    [DllImport("user32.dll")]
    private static extern IntPtr RegisterPowerSettingNotification(IntPtr recipient, ref Guid setting, int flags);

    [DllImport("user32.dll")]
    private static extern bool UnregisterPowerSettingNotification(IntPtr handle);
}
