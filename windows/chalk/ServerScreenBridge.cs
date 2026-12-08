// 151-3b: the server screen is a page of the app. This file holds its files, its messages, and its state.
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Chalk;

/// <summary>A message that the server page sends to the shell.</summary>
internal abstract record ScreenCommand
{
    /// <summary>The page loaded and can receive the state.</summary>
    public sealed record Ready : ScreenCommand;
    /// <summary>The user asked to connect to the address that they typed. The address is not checked yet.</summary>
    public sealed record Connect(string Address) : ScreenCommand;
    /// <summary>The user picked a server of the list.</summary>
    public sealed record Open(Uri Url) : ScreenCommand;
    /// <summary>The user removed a server from the list.</summary>
    public sealed record Forget(Uri Url) : ScreenCommand;
    /// <summary>The user changed the tray check box. <c>On</c> is the new value.</summary>
    public sealed record CloseToTray(bool On) : ScreenCommand;
}

/// <summary>Serves the files of the server page, reads its messages, and writes the state that the shell sends to it.</summary>
internal static class ServerScreenBridge
{
    /// <summary>The origin of the page. The top-level domain <c>.invalid</c> is reserved (RFC 2606) and never resolves, so the page cannot come from the network. The app serves it from embedded resources through <c>WebResourceRequested</c>.</summary>
    public const string Origin = "https://shell.chalk.invalid";
    /// <summary>The <c>Content-Security-Policy</c> response header. The page can load only its own script and style.</summary>
    public const string Csp = "default-src 'none'; script-src 'self'; style-src 'self'";

    private static readonly Dictionary<string, (string Name, string Type)> Files = new()
    {
        ["/"] = ("index.html", "text/html; charset=utf-8"),
        ["/index.html"] = ("index.html", "text/html; charset=utf-8"),
        ["/server.css"] = ("server.css", "text/css; charset=utf-8"),
        ["/server.js"] = ("server.js", "text/javascript; charset=utf-8"),
    };

    /// <summary>Returns the embedded file for <paramref name="url"/> and its content type. Only the paths <c>/</c> (and <c>/index.html</c>), <c>/server.css</c>, and <c>/server.js</c> on the shell origin have a file. For all other URLs it returns null.</summary>
    public static (byte[] Body, string ContentType)? Resource(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return null;
        if (ServerAddress.Origin(uri) != Origin) return null;
        if (!Files.TryGetValue(uri.AbsolutePath, out var file)) return null;
        using var stream = typeof(ServerScreenBridge).Assembly.GetManifestResourceStream($"Chalk.ServerScreen.{file.Name}");
        if (stream is null) return null;
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return (copy.ToArray(), file.Type);
    }

    /// <summary>Returns the command in <paramref name="json"/>. If <paramref name="source"/> is not on the shell origin, or the message is malformed, it returns null.</summary>
    public static ScreenCommand? Parse(string json, string source)
    {
        if (!source.StartsWith(Origin + "/", StringComparison.Ordinal)) return null;
        JsonElement root;
        try
        {
            root = JsonDocument.Parse(json).RootElement;
        }
        catch (JsonException)
        {
            return null;
        }
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("op", out var op) || op.ValueKind != JsonValueKind.String) return null;
        return op.GetString() switch
        {
            "ready" => new ScreenCommand.Ready(),
            "connect" when Text(root, "address") is string address => new ScreenCommand.Connect(address),
            "open" when Url(root) is Uri url => new ScreenCommand.Open(url),
            "forget" when Url(root) is Uri url => new ScreenCommand.Forget(url),
            "closeToTray" when root.TryGetProperty("on", out var on) && on.ValueKind is JsonValueKind.True or JsonValueKind.False
                => new ScreenCommand.CloseToTray(on.GetBoolean()),
            _ => null,
        };
    }

    /// <summary>Returns the full state as JSON. The shell pushes it to the page after each change of the model.</summary>
    public static string StateJson(AppModel model, string version)
    {
        var servers = new JsonArray();
        foreach (var url in model.Servers.Servers)
        {
            servers.Add(new JsonObject { ["url"] = url.AbsoluteUri, ["label"] = ServerAddress.Label(url) });
        }
        var state = new JsonObject
        {
            ["servers"] = servers,
            ["message"] = model.Message,
            ["checking"] = model.Checking,
            ["closeToTray"] = model.CloseToTray,
            ["version"] = version,
        };
        return new JsonObject { ["state"] = state }.ToJsonString();
    }

    private static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static Uri? Url(JsonElement root) =>
        Text(root, "url") is string text && Uri.TryCreate(text, UriKind.Absolute, out var url) ? url : null;
}
