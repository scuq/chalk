// 151-4b: the sound devices of Windows for window.chalkDesktop.audio.
// The state holds the names of the default devices, for each flow (capture and render) and each role (console and communications).
// The rules are in AudioRules, which has no Windows calls, so tests can run them.
// SystemAudio reads Windows Core Audio and tells the shell when the devices can have changed.
using System.Runtime.InteropServices;

namespace Chalk;

/// <summary>The default sound devices by name. A null name means Windows has no active default device for that flow and role, or a Core Audio call failed.</summary>
internal readonly record struct AudioState(string? CaptureDefault, string? CaptureCommunications, string? RenderDefault, string? RenderCommunications)
{
    /// <summary>Returns the state in the shape that the page gets: {capture: {default, communications}, render: {default, communications}}.</summary>
    public Dictionary<string, object> ToPage() => new()
    {
        ["capture"] = new Dictionary<string, string?> { ["default"] = CaptureDefault, ["communications"] = CaptureCommunications },
        ["render"] = new Dictionary<string, string?> { ["default"] = RenderDefault, ["communications"] = RenderCommunications },
    };
}

/// <summary>The kinds of IMMNotificationClient callbacks.</summary>
internal enum AudioEvent { Added, Removed, StateChanged, DefaultChanged, PropertyChanged }

/// <summary>The rules that decide which Core Audio events reach the page. They make no Windows calls.</summary>
internal static class AudioRules
{
    /// <summary>The time that the shell waits after the last event before it pushes, in milliseconds.</summary>
    // One change of the default device raises up to three callbacks, one for each role.
    public const int SettleMs = 300;

    /// <summary>The EDataFlow value eRender.</summary>
    public const int Render = 0;

    /// <summary>The EDataFlow value eCapture.</summary>
    public const int Capture = 1;

    /// <summary>The ERole value eConsole. Chromium lists the console default as the "default" device.</summary>
    public const int Console = 0;

    /// <summary>The ERole value eMultimedia.</summary>
    public const int Multimedia = 1;

    /// <summary>The ERole value eCommunications. Chromium lists it as the "communications" device.</summary>
    public const int Communications = 2;

    /// <summary>The format id of PKEY_Device_FriendlyName.</summary>
    public static readonly Guid FriendlyNameFormat = new("A45C254E-DF1C-4EFD-8020-67D146A850E0");

    /// <summary>The property id of PKEY_Device_FriendlyName.</summary>
    public const uint FriendlyNameId = 14;

    /// <summary>Reports whether an event can change what the page sees.</summary>
    /// <param name="role">The ERole of a DefaultChanged event. Other events ignore it.</param>
    /// <param name="propertyFormat">The format id of the property key of a PropertyChanged event.</param>
    /// <param name="propertyId">The property id of the property key of a PropertyChanged event.</param>
    // The page knows the console and communications defaults only, so a change of the multimedia default does not count.
    // Windows changes many device properties often. Only a new friendly name changes a label that the page shows.
    public static bool Counts(AudioEvent kind, int role = Console, Guid propertyFormat = default, uint propertyId = 0) => kind switch
    {
        AudioEvent.DefaultChanged => role is Console or Communications,
        AudioEvent.PropertyChanged => propertyFormat == FriendlyNameFormat && propertyId == FriendlyNameId,
        _ => true,
    };
}

/// <summary>
/// Reads the default sound devices of Windows and raises Changed when they can have changed.
/// It owns the device enumerator, the notification client, and a timer, and Dispose releases them.
/// Create it and use it on the UI thread only.
/// </summary>
// Core Audio calls IMMNotificationClient on a thread of its own. A callback must not wait on a synchronization object.
// A callback must not call RegisterEndpointNotificationCallback or UnregisterEndpointNotificationCallback.
// The callback therefore only posts to the UI thread, so it returns at once and all reads happen on one thread. There the timer waits AudioRules.SettleMs for more events and then raises Changed.
// If the enumerator is not available, for example with the audio service stopped, Read returns an empty state and Changed never fires.
internal sealed class SystemAudio : IDisposable
{
    private const int DeviceStateActive = 1;
    private const int StgmRead = 0;
    private const ushort VtLpwstr = 31;

    private readonly SynchronizationContext ui;
    private readonly System.Windows.Forms.Timer settle = new() { Interval = AudioRules.SettleMs };
    private readonly IMMDeviceEnumerator? enumerator;
    // The client stays referenced here, because Core Audio holds only a COM reference to it.
    private readonly Client? client;
    private bool disposed;

    public SystemAudio(SynchronizationContext ui)
    {
        this.ui = ui;
        settle.Tick += (_, _) =>
        {
            settle.Stop();
            Changed?.Invoke();
        };
        try
        {
            enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
            var candidate = new Client(this);
            if (enumerator.RegisterEndpointNotificationCallback(candidate) == 0) client = candidate;
        }
        catch (COMException)
        {
            enumerator = null;
        }
    }

    /// <summary>Raised on the UI thread when the sound devices can have changed. Call Read to get the new state.</summary>
    public event Action? Changed;

    /// <summary>Returns the default devices now.</summary>
    public AudioState Read() => new(
        DefaultName(AudioRules.Capture, AudioRules.Console),
        DefaultName(AudioRules.Capture, AudioRules.Communications),
        DefaultName(AudioRules.Render, AudioRules.Console),
        DefaultName(AudioRules.Render, AudioRules.Communications));

    // Runs on the Core Audio thread.
    private void Event(AudioEvent kind, int role = AudioRules.Console, Guid propertyFormat = default, uint propertyId = 0)
    {
        if (!AudioRules.Counts(kind, role, propertyFormat, propertyId)) return;
        ui.Post(_ =>
        {
            if (disposed) return;
            settle.Stop();
            settle.Start();
        }, null);
    }

    // Returns null if Windows has no active default device for the flow and role, or if a call fails.
    private string? DefaultName(int flow, int role)
    {
        if (enumerator is null) return null;
        IMMDevice? device = null;
        IPropertyStore? store = null;
        try
        {
            if (enumerator.GetDefaultAudioEndpoint(flow, role, out device) != 0 || device is null) return null;
            if (device.GetState(out var state) != 0 || state != DeviceStateActive) return null;
            if (device.OpenPropertyStore(StgmRead, out store) != 0 || store is null) return null;
            var key = new PropertyKey(AudioRules.FriendlyNameFormat, AudioRules.FriendlyNameId);
            if (store.GetValue(ref key, out var value) != 0) return null;
            try
            {
                return value.Type == VtLpwstr && value.Pointer != IntPtr.Zero ? Marshal.PtrToStringUni(value.Pointer) : null;
            }
            finally
            {
                PropVariantClear(ref value);
            }
        }
        catch (COMException)
        {
            return null;
        }
        finally
        {
            if (store is not null) Marshal.ReleaseComObject(store);
            if (device is not null) Marshal.ReleaseComObject(device);
        }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        settle.Dispose();
        if (enumerator is not null)
        {
            if (client is not null) enumerator.UnregisterEndpointNotificationCallback(client);
            Marshal.ReleaseComObject(enumerator);
        }
    }

    // The notification client. Every callback returns S_OK.
    private sealed class Client(SystemAudio owner) : IMMNotificationClient
    {
        public int OnDeviceStateChanged(string? id, int state) { owner.Event(AudioEvent.StateChanged); return 0; }
        public int OnDeviceAdded(string? id) { owner.Event(AudioEvent.Added); return 0; }
        public int OnDeviceRemoved(string? id) { owner.Event(AudioEvent.Removed); return 0; }
        public int OnDefaultDeviceChanged(int flow, int role, string? id) { owner.Event(AudioEvent.DefaultChanged, role); return 0; }
        public int OnPropertyValueChanged(string? id, PropertyKey key) { owner.Event(AudioEvent.PropertyChanged, propertyFormat: key.Format, propertyId: key.Id); return 0; }
    }

    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PropVariant value);

    [StructLayout(LayoutKind.Sequential)]
    internal struct PropertyKey(Guid format, uint id)
    {
        public Guid Format = format;
        public uint Id = id;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PropVariant
    {
        public ushort Type;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public IntPtr Pointer;
        public IntPtr Pointer2;
    }

    // The COM interfaces are written by hand. The order of the methods is the order of the vtable and must stay exact.
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class MMDeviceEnumerator;

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        [PreserveSig] int RegisterEndpointNotificationCallback(IMMNotificationClient client);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IMMNotificationClient client);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int context, IntPtr parameters, out IntPtr result);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
        [PreserveSig] int Commit();
    }

    [ComImport, Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMNotificationClient
    {
        [PreserveSig] int OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string? id, int state);
        [PreserveSig] int OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string? id);
        [PreserveSig] int OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string? id);
        [PreserveSig] int OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string? id);
        [PreserveSig] int OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string? id, PropertyKey key);
    }
}
