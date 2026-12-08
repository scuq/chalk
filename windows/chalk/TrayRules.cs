// 151-3: the rules for the tray and the close button.
using System.Text.Json.Nodes;

namespace Chalk;

/// <summary>What the shell does with a window that a close request reaches.</summary>
internal enum CloseAction
{
    // Cancel the close and hide the window.
    Hide,
    // Let the window close.
    Close,
}

/// <summary>The rules for the tray and the close button, without any window code.</summary>
internal static class TrayRules
{
    /// <summary>The settings key of the close-to-tray setting.</summary>
    public const string CloseToTrayKey = "closeToTray";

    /// <summary>Returns the close-to-tray setting. A missing value or a value that is not a boolean counts as on, the default of the Electron app.</summary>
    public static bool CloseToTray(JsonNode? value) =>
        value is JsonValue v && v.TryGetValue<bool>(out var on) ? on : true;

    /// <summary>
    /// Returns Hide only when the user closes the window, the app is not quitting, and the setting is on.
    /// Windows shutdown, Task Manager end task, and application exit all return Close.
    /// </summary>
    public static CloseAction OnClose(CloseReason reason, bool quitting, bool closeToTray) =>
        reason == CloseReason.UserClosing && !quitting && closeToTray ? CloseAction.Hide : CloseAction.Close;
}
