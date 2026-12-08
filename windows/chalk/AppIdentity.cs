// 151-5: the app user model ID and the Start menu shortcut that carries it.
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

namespace Chalk;

/// <summary>
/// The app user model ID. Windows shows the toasts of an unpackaged app only if a Start menu shortcut carries the same ID.
/// Release uses the ID and the shortcut name of the Electron app, so a shortcut of that app already serves.
/// Debug uses its own ID and name, so a dev build never changes the real shortcut.
/// </summary>
internal static class AppIdentity
{
#if DEBUG
    public const string AppId = "org.chalk.desktop.dev";
    public const string ShortcutName = "chalk dev.lnk";
#else
    public const string AppId = "org.chalk.desktop";
    public const string ShortcutName = "chalk.lnk";
#endif

    /// <summary>Returns the pathname of the shortcut in the given Start menu programs folder.</summary>
    public static string ShortcutPath(string startMenuPrograms) => Path.Combine(startMenuPrograms, ShortcutName);

    /// <summary>
    /// Sets the app user model ID of the process, which groups the taskbar buttons.
    /// Then it creates the Start menu shortcut with the same ID, only if the shortcut is missing.
    /// It never changes an existing shortcut. Retarget changes it on update.
    /// A failure to create the shortcut is not an error.
    /// </summary>
    public static void Claim()
    {
        _ = SetCurrentProcessExplicitAppUserModelID(AppId);
        try
        {
            var path = ShortcutPath(System.Environment.GetFolderPath(System.Environment.SpecialFolder.Programs));
            if (!File.Exists(path)) CreateShortcut(path, System.Environment.ProcessPath ?? Application.ExecutablePath, AppId);
        }
        catch (Exception e) when (e is COMException or IOException or UnauthorizedAccessException)
        {
        }
    }

    /// <summary>Points the shortcuts of the app at the given executable, so the next start from any of them opens the new version.</summary>
    /// <remarks>It creates or overwrites the Start menu shortcut. It overwrites the desktop shortcut and the taskbar pin only if they exist.</remarks>
    public static void Retarget(string target)
    {
        var places = new[]
        {
            (Path: ShortcutPath(System.Environment.GetFolderPath(System.Environment.SpecialFolder.Programs)), Always: true),
            (Path: ShortcutPath(System.Environment.GetFolderPath(System.Environment.SpecialFolder.DesktopDirectory)), Always: false),
            (Path: ShortcutPath(Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.ApplicationData),
                "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar")), Always: false),
        };
        foreach (var (path, always) in places)
        {
            try
            {
                if (always || File.Exists(path)) CreateShortcut(path, target, AppId);
            }
            catch (Exception e) when (e is COMException or IOException or UnauthorizedAccessException)
            {
            }
        }
    }

    private static void CreateShortcut(string path, string target, string appId)
    {
        var type = Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046"))
            ?? throw new COMException("no ShellLink class");
        var link = (IShellLinkW)Activator.CreateInstance(type)!;
        try
        {
            link.SetPath(target);
            link.SetWorkingDirectory(Path.GetDirectoryName(target) ?? "");
            link.SetDescription("chalk");
            var store = (IPropertyStore)link;
            // PKEY_AppUserModel_ID: format 9F4C2855-..., id 5. The value type 31 is VT_LPWSTR.
            var key = new PropertyKey(new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), 5);
            var value = new PropVariant { Type = 31, Pointer = Marshal.StringToCoTaskMemUni(appId) };
            try
            {
                store.SetValue(ref key, ref value);
                store.Commit();
            }
            finally
            {
                Marshal.FreeCoTaskMem(value.Pointer);
            }
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            ((IPersistFile)link).Save(path, true);
        }
        finally
        {
            Marshal.FinalReleaseComObject(link);
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    [StructLayout(LayoutKind.Sequential)]
    private struct PropertyKey(Guid format, uint id)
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
    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLinkW
    {
        void GetPath(IntPtr file, int size, IntPtr data, uint flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription(IntPtr name, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory(IntPtr directory, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string directory);
        void GetArguments(IntPtr arguments, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string arguments);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int command);
        void SetShowCmd(int command);
        void GetIconLocation(IntPtr path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr window, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IPropertyStore
    {
        void GetCount(out uint count);
        void GetAt(uint index, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }
}
