// 151-13: the compact title bar. The option is on by default (151-14). If the option is on, the main window has no title bar.
// The window keeps its title bar in fullscreen, and while the page does not claim the frame (no chalk header on screen, or a layout that cannot show the bar).
// The page header then moves the window, and the page draws the buttons minimize, maximize, and close.
using System.Text.Json.Nodes;

namespace Chalk;

/// <summary>What a window request of the page asks for.</summary>
internal enum WindowRequest { Minimize, Maximize, Close }

/// <summary>A frame request of the page: the stored option, and if the page shows the chalk header in a layout that can show the compact bar.</summary>
internal readonly record struct FrameRequest(bool Compact, bool Active);

/// <summary>The frame state that the page gets: the stored option, and the window state.</summary>
internal readonly record struct FrameState(bool Compact, bool Maximized, bool Fullscreen)
{
    /// <summary>Returns the object {compact, maximized, fullscreen} for the page.</summary>
    public object ToPage() => new { compact = Compact, maximized = Maximized, fullscreen = Fullscreen };
}

/// <summary>The rules of the compact title bar, without any window code.</summary>
internal static class FrameOption
{
    /// <summary>The settings key of the option.</summary>
    public const string CompactKey = "compactTitleBar";

    /// <summary>The height of the top resize edge in CSS pixels at 96 DPI. The window scales it by DeviceDpi.</summary>
    public const int TopEdge = 4;

    /// <summary>Returns the option. A missing value or a value that is not a boolean counts as on. Only a stored false is off.</summary>
    public static bool Compact(JsonNode? value) =>
        value is not JsonValue v || !v.TryGetValue<bool>(out var on) || on;

    /// <summary>
    /// Reports whether the window has no title bar.
    /// That is so only if the option is on, the page layout can show the compact bar, and the window is not fullscreen.
    /// </summary>
    public static bool Frameless(bool compact, bool active, bool fullscreen) => compact && active && !fullscreen;

    /// <summary>
    /// Returns the window request of the action string, or null for any other string.
    /// The strings are "minimize", "maximize", and "close".
    /// </summary>
    public static WindowRequest? Window(string? action) => action switch
    {
        "minimize" => WindowRequest.Minimize,
        "maximize" => WindowRequest.Maximize,
        "close" => WindowRequest.Close,
        _ => null,
    };
}
