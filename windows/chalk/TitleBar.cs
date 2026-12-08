// 151-12: the title bar of the main window takes the colors of the chalk theme.
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Chalk;

/// <summary>
/// The three theme colors of the native title bar.
/// Caption is the bar background (<c>--chalk-bg</c>), Text is the title (<c>--chalk-fg</c>), and Border is the window edge (<c>--chalk-border</c>).
/// </summary>
internal readonly record struct TitleColors(Color Caption, Color Text, Color Border)
{
    /// <summary>The green theme, the default of chalk. The window uses it until the page gives the theme colors.</summary>
    public static readonly TitleColors Default = new(Color.FromArgb(0x05, 0x08, 0x05), Color.FromArgb(0x8c, 0xff, 0xa8), Color.FromArgb(0x14, 0x3a, 0x25));

    /// <summary>
    /// Returns the colors from an array of three color strings in the order of the record, or null.
    /// It returns null if the value is not such an array, or if a color is not an opaque <c>rgb</c> or <c>rgba</c> color.
    /// </summary>
    public static TitleColors? Parse(JsonElement colors)
    {
        if (colors.ValueKind != JsonValueKind.Array || colors.GetArrayLength() != 3) return null;
        var parsed = colors.EnumerateArray()
            .Select((e) => e.ValueKind == JsonValueKind.String ? FrameColors.Rgb(e.GetString()) : null)
            .ToList();
        return parsed.All((c) => c is not null) ? new TitleColors(parsed[0]!.Value, parsed[1]!.Value, parsed[2]!.Value) : null;
    }

    /// <summary>
    /// Reports whether the caption is dark, so that Windows draws the dark frame and white caption buttons.
    /// The caption is dark if its relative luminance is below 0.5.
    /// </summary>
    public bool Dark => (0.2126 * Linear(Caption.R) + 0.7152 * Linear(Caption.G) + 0.0722 * Linear(Caption.B)) < 0.5;

    private static double Linear(int channel)
    {
        var c = channel / 255.0;
        return c <= 0.04045 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
    }
}

/// <summary>Sets the title bar colors of a window through DWM.</summary>
internal static class TitleBar
{
    /// <summary>
    /// Sets the dark mode, the caption color, the text color, and the border color of window.
    /// Windows 10 knows only the dark mode and ignores the three colors.
    /// </summary>
    public static void Apply(IntPtr window, TitleColors colors)
    {
        var dark = colors.Dark ? 1 : 0;
        _ = DwmSetWindowAttribute(window, DwmUseImmersiveDarkMode, ref dark, sizeof(int));
        var caption = ColorRef(colors.Caption);
        _ = DwmSetWindowAttribute(window, DwmCaptionColor, ref caption, sizeof(int));
        var text = ColorRef(colors.Text);
        _ = DwmSetWindowAttribute(window, DwmTextColor, ref text, sizeof(int));
        var border = ColorRef(colors.Border);
        _ = DwmSetWindowAttribute(window, DwmBorderColor, ref border, sizeof(int));
    }

    /// <summary>Removes the icon and the title text from the title bar. The taskbar and Alt+Tab keep both.</summary>
    public static void HideCaption(IntPtr window)
    {
        var options = new WtaOptions { Flags = WtncaNoDrawCaption | WtncaNoDrawIcon, Mask = WtncaNoDrawCaption | WtncaNoDrawIcon };
        _ = SetWindowThemeAttribute(window, WtaNonClient, ref options, (uint)Marshal.SizeOf<WtaOptions>());
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WtaOptions
    {
        public uint Flags;
        public uint Mask;
    }

    private const int WtaNonClient = 1;
    private const uint WtncaNoDrawCaption = 1, WtncaNoDrawIcon = 2;

    [DllImport("uxtheme.dll")]
    private static extern int SetWindowThemeAttribute(IntPtr window, int attribute, ref WtaOptions options, uint size);

    // COLORREF has the byte order 0x00BBGGRR, not the order of Color.
    private static int ColorRef(Color c) => c.R | (c.G << 8) | (c.B << 16);

    private const int DwmUseImmersiveDarkMode = 20;
    private const int DwmBorderColor = 34;
    private const int DwmCaptionColor = 35;
    private const int DwmTextColor = 36;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
