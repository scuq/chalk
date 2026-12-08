// 151-2: the rule that sorts a link target into one of four classes. This file follows ios/Shared/LinkRule.swift and desktop/src/links.ts.
namespace Chalk;

/// <summary>What the shell does with a link: load it in the window, open a child window, open the default browser, or block it.</summary>
internal enum LinkAction { InApp, Child, External, Deny }

/// <summary>Sorts a link target into a <see cref="LinkAction"/>.</summary>
internal static class LinkRule
{
    /// <summary>
    /// Returns the action for target.
    /// An empty target and about:blank give Child.
    /// An http or https target on the server origin gives InApp.
    /// Another http or https target, and a mailto target, give External.
    /// All other targets give Deny.
    /// </summary>
    public static LinkAction Classify(string target, string? serverOrigin)
    {
        if (target.Length == 0 || target == "about:blank") return LinkAction.Child;
        if (!Uri.TryCreate(target, UriKind.Absolute, out var url)) return LinkAction.Deny;
        var scheme = url.Scheme.ToLowerInvariant();
        if (scheme is "http" or "https")
        {
            var origin = ServerAddress.Origin(url);
            if (origin is null) return LinkAction.Deny;
            return serverOrigin is not null && origin == serverOrigin ? LinkAction.InApp : LinkAction.External;
        }
        return scheme == "mailto" ? LinkAction.External : LinkAction.Deny;
    }
}
