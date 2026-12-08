// 151-6: the command-line switches of the WebView2 browser process.
namespace Chalk;

/// <summary>Builds the additional command-line switches for the WebView2 browser process.</summary>
internal static class BrowserArguments
{
    // WebView2 has documentPictureInPicture, but requestWindow opens a plain popup with an address bar.
    // The popup ignores the size that the page asks for (433 by 440 instead of 320 by 240).
    // The page then believes its window floats when it does not.
    // With the API off, the page uses its plain-window path (web/src/voice/pip.ts), which opens a child window.
    public const string NoDocumentPip = "--disable-blink-features=DocumentPictureInPictureAPI";

    /// <summary>Returns the existing switches with NoDocumentPip added once. It keeps every existing switch.</summary>
    public static string Join(string? existing)
    {
        var current = existing?.Trim() ?? "";
        if (current.Split(' ', StringSplitOptions.RemoveEmptyEntries).Contains(NoDocumentPip)) return current;
        return current.Length == 0 ? NoDocumentPip : current + " " + NoDocumentPip;
    }
}
