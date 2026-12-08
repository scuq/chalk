// 151-5: page notifications as Windows toasts.
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Linq;
using Windows.UI.Notifications;

namespace Chalk;

/// <summary>The rules that turn a page notification into toast data.</summary>
internal static class ToastRules
{
    /// <summary>The toast group of all chalk toasts.</summary>
    public const string Group = "chalk";

    /// <summary>The longest tag that Windows accepts, in characters.</summary>
    public const int MaxTag = 64;

    /// <summary>
    /// Returns the toast XML with the title and, if body is not empty, the body.
    /// XElement escapes the text, so markup in the page text cannot change the toast.
    /// If silent is true, the toast has an audio element with silent set to true.
    /// The caller passes true for each chalk banner, because the page plays its own sound.
    /// </summary>
    public static string Xml(string title, string body, bool silent)
    {
        var binding = new XElement("binding", new XAttribute("template", "ToastGeneric"), new XElement("text", title));
        if (body.Length > 0) binding.Add(new XElement("text", body));
        var toast = new XElement("toast", new XElement("visual", binding));
        if (silent) toast.Add(new XElement("audio", new XAttribute("silent", "true")));
        return toast.ToString(SaveOptions.DisableFormatting);
    }

    /// <summary>
    /// Returns the toast tag for the tag of the page.
    /// A new toast with the same tag replaces the old one, as in a browser.
    /// If pageTag is null or empty, the result is "n" and the serial.
    /// Windows limits a tag to 64 characters.
    /// If pageTag is longer, the result is the first 64 hex characters of its SHA-256.
    /// </summary>
    public static string Tag(string? pageTag, long serial)
    {
        if (string.IsNullOrEmpty(pageTag)) return "n" + serial.ToString(System.Globalization.CultureInfo.InvariantCulture);
        if (pageTag.Length <= MaxTag) return pageTag;
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(pageTag)))[..MaxTag];
    }
}

/// <summary>Shows and closes Windows toasts for the app ID.</summary>
internal sealed class Toasts
{
    private readonly string appId;
    private readonly ToastNotifier? notifier;
    private readonly Dictionary<string, ToastNotification> live = [];

    public Toasts(string appId)
    {
        this.appId = appId;
        // One notifier for the app ID. If Windows refuses it, notifier stays null and Show returns false.
        // The code does not test ToastNotifier.Setting. For an unpackaged app it throws ELEMENT_NOT_FOUND (0x80070490), measured.
        // Windows applies the setting of the user by itself.
        try
        {
            notifier = ToastNotificationManager.CreateToastNotifier(appId);
        }
        catch (Exception e) when (e is COMException or UnauthorizedAccessException or ArgumentException)
        {
            notifier = null;
        }
    }

    /// <summary>
    /// Shows a toast and reports whether Windows took it.
    /// A click on the toast calls clicked.
    /// If the user dismisses the toast, Show calls dismissed. Other dismissals call nothing.
    /// </summary>
    public bool Show(string tag, string title, string body, bool silent, Action clicked, Action dismissed)
    {
        if (notifier is null) return false;
        try
        {
            var xml = new Windows.Data.Xml.Dom.XmlDocument();
            xml.LoadXml(ToastRules.Xml(title, body, silent));
            var toast = new ToastNotification(xml) { Tag = tag, Group = ToastRules.Group };
            toast.Activated += (_, _) => clicked();
            toast.Dismissed += (_, e) =>
            {
                if (e.Reason == ToastDismissalReason.UserCanceled) dismissed();
            };
            lock (live) live[tag] = toast;
            notifier.Show(toast);
            return true;
        }
        catch (Exception e) when (e is COMException or ArgumentException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>Removes the toast with this tag from the notification center. A tag that is not known does nothing.</summary>
    public void Close(string tag)
    {
        lock (live)
        {
            if (!live.Remove(tag)) return;
        }
        try
        {
            ToastNotificationManager.History.Remove(tag, ToastRules.Group, appId);
        }
        catch (Exception e) when (e is COMException or ArgumentException)
        {
        }
    }
}
