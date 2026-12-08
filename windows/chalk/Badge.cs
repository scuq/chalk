// 151-5: the unread badge on the taskbar button and in the tray tooltip.
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace Chalk;

/// <summary>What the unread badge shows: a count, or a dot.</summary>
internal static class Badge
{
    /// <summary>The count for "something new, no count". The page sends it with navigator.setAppBadge() and no argument, as on the Mac.</summary>
    public const int Dot = -1;

    /// <summary>The highest count.</summary>
    public const int Max = 999999;

    /// <summary>Returns count limited to the range from Dot to Max.</summary>
    public static int Clamp(long count) => count < Dot ? Dot : count > Max ? Max : (int)count;

    /// <summary>
    /// Returns the text in the badge.
    /// The result is null for 0 or less, an empty text (a plain dot) for Dot, "99+" above 99, and the number in all other cases.
    /// </summary>
    public static string? Label(int count) => count switch
    {
        Dot => "",
        <= 0 => null,
        > 99 => "99+",
        _ => count.ToString(System.Globalization.CultureInfo.InvariantCulture),
    };

    /// <summary>Returns the spoken description of the badge, or null if there is no badge.</summary>
    public static string? Description(int count) => count switch
    {
        Dot => "new activity",
        <= 0 => null,
        1 => "1 unread",
        _ => $"{count} unread",
    };

    /// <summary>Returns the tooltip text: the name and version, and the description if there is a badge.</summary>
    public static string Tooltip(string version, int count) =>
        Description(count) is string text ? $"chalk {version} — {text}" : $"chalk {version}";

    /// <summary>Returns a red circle with the white label of count. The caller owns the bitmap. size is the side of the bitmap in pixels, the small icon size.</summary>
    public static Bitmap Draw(int count, int size)
    {
        var label = Label(count) ?? "";
        var bitmap = new Bitmap(size, size, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
        using var g = Graphics.FromImage(bitmap);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        using var fill = new SolidBrush(Color.FromArgb(0xE5, 0x48, 0x4D));
        g.FillEllipse(fill, 0, 0, size - 1, size - 1);
        if (label.Length > 0)
        {
            var scale = label.Length switch { 1 => 0.68f, 2 => 0.56f, _ => 0.42f };
            using var font = new Font("Segoe UI", size * scale, FontStyle.Bold, GraphicsUnit.Pixel);
            using var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            g.DrawString(label, font, Brushes.White, new RectangleF(0, 0.5f, size, size), format);
        }
        return bitmap;
    }
}

/// <summary>
/// Sets the badge as an overlay icon on the taskbar button of a window.
/// It owns the handle of the icon that it set last.
/// </summary>
internal sealed class TaskbarOverlay : IDisposable
{
    private readonly ITaskbarList3? taskbar;
    private IntPtr icon;

    public TaskbarOverlay()
    {
        try
        {
            var type = Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11d0-958A-006097C9A090"));
            taskbar = type is null ? null : Activator.CreateInstance(type) as ITaskbarList3;
            taskbar?.HrInit();
        }
        catch (COMException)
        {
            taskbar = null;
        }
    }

    /// <summary>
    /// Shows the badge for count on the taskbar button of window, or removes the overlay if count has no label.
    /// It destroys the previous icon handle after it sets the new one.
    /// If the taskbar is not available or window is zero, it does nothing.
    /// </summary>
    public void Set(IntPtr window, int count)
    {
        if (taskbar is null || window == IntPtr.Zero) return;
        var previous = icon;
        icon = IntPtr.Zero;
        try
        {
            if (Badge.Label(count) is not null)
            {
                using var bitmap = Badge.Draw(count, SystemInformation.SmallIconSize.Width);
                icon = bitmap.GetHicon();
            }
            taskbar.SetOverlayIcon(window, icon, Badge.Description(count));
        }
        catch (COMException)
        {
        }
        finally
        {
            if (previous != IntPtr.Zero) DestroyIcon(previous);
        }
    }

    /// <summary>Destroys the icon handle that is still in use.</summary>
    public void Dispose()
    {
        if (icon != IntPtr.Zero) DestroyIcon(icon);
        icon = IntPtr.Zero;
    }

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);

    // Written by hand. The order of the methods up to SetOverlayIcon is the vtable order of ITaskbarList, ITaskbarList2, and ITaskbarList3. It must stay exact.
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList3
    {
        void HrInit();
        void AddTab(IntPtr window);
        void DeleteTab(IntPtr window);
        void ActivateTab(IntPtr window);
        void SetActiveAlt(IntPtr window);
        void MarkFullscreenWindow(IntPtr window, [MarshalAs(UnmanagedType.Bool)] bool fullscreen);
        void SetProgressValue(IntPtr window, ulong completed, ulong total);
        void SetProgressState(IntPtr window, int flags);
        void RegisterTab(IntPtr tab, IntPtr main);
        void UnregisterTab(IntPtr tab);
        void SetTabOrder(IntPtr tab, IntPtr insertBefore);
        void SetTabActive(IntPtr tab, IntPtr main, uint reserved);
        void ThumbBarAddButtons(IntPtr window, uint count, IntPtr buttons);
        void ThumbBarUpdateButtons(IntPtr window, uint count, IntPtr buttons);
        void ThumbBarSetImageList(IntPtr window, IntPtr imageList);
        void SetOverlayIcon(IntPtr window, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string? description);
    }
}
