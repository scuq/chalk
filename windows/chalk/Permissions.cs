using Microsoft.Web.WebView2.Core;

// 151-2: the permissions that the page gets. The rule comes from desktop/src/permissions.ts.
namespace Chalk;

/// <summary>Decides which WebView2 permission requests the shell grants.</summary>
internal static class Permissions
{
    // Screen share has no entry here. WebView2 shows its own picker for getDisplayMedia.
    /// <summary>The permission kinds that the shell grants to the server origin.</summary>
    public static readonly IReadOnlySet<CoreWebView2PermissionKind> Granted = new HashSet<CoreWebView2PermissionKind>
    {
        CoreWebView2PermissionKind.Camera,
        CoreWebView2PermissionKind.Microphone,
        CoreWebView2PermissionKind.Notifications,
        CoreWebView2PermissionKind.ClipboardRead,
    };

    /// <summary>
    /// Reports whether the shell grants kind to the page at requestUri.
    /// The kind must be in <see cref="Granted"/>, and the origin of requestUri must equal serverOrigin.
    /// </summary>
    public static bool Allowed(CoreWebView2PermissionKind kind, string? requestUri, string serverOrigin)
    {
        if (!Granted.Contains(kind)) return false;
        return Uri.TryCreate(requestUri, UriKind.Absolute, out var url) && ServerAddress.Origin(url) == serverOrigin;
    }
}
