using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;

// 151-2: the shell side of the bridge that Bridge/bridge.js starts in the page.
// There is no print request, because WebView2 prints by itself.
// The Mac app replaces window.print only because WKWebView cannot print.
namespace Chalk;

/// <summary>What the shell does after a request, besides the reply.</summary>
internal enum ShellAction { None, SwitchServer, Badge, Fullscreen, Quit, Theme, Frame, Window }

/// <summary>
/// The result of one request: the JSON reply, or null for no reply, and the action.
/// Count is the badge count for the action Badge.
/// Colors holds the colors for the action Theme.
/// Frame holds the request for the action Frame.
/// Window holds the request for the action Window.
/// </summary>
internal readonly record struct BridgeOutcome(string? ReplyJson, ShellAction Action, int Count = 0, TitleColors? Colors = null,
    FrameRequest? Frame = null, WindowRequest? Window = null);

/// <summary>Builds the page script and answers the requests that the script sends.</summary>
internal static partial class ShellBridge
{
    /// <summary>The name of the handler for the requests of the shell.</summary>
    public const string ShellHandler = "chalkShell";

    /// <summary>The name of the handler for the badge. The shim of navigator.setAppBadge uses it.</summary>
    public const string BadgeHandler = "chalkBadge";

    /// <summary>The name of the handler for the idle state. The member chalkDesktop.idle uses it.</summary>
    public const string IdleHandler = "chalkIdle";

    /// <summary>Returns the JSON message {idle: {idleMs, locked}}. It has no id, and bridge.js forwards it to the subscribers of chalkDesktop.idle.</summary>
    public static string IdlePush(IdleState state) => JsonSerializer.Serialize(new { idle = state.ToPage() });

    /// <summary>The name of the handler for the sound devices. The member chalkDesktop.audio uses it.</summary>
    public const string AudioHandler = "chalkAudio";

    /// <summary>Returns the JSON message {audio: {capture, render}}. It has no id, and bridge.js forwards it to the subscribers of chalkDesktop.audio.</summary>
    public static string AudioPush(AudioState state) => JsonSerializer.Serialize(new { audio = state.ToPage() });

    /// <summary>Returns the JSON message {frame: {compact, maximized, fullscreen}}. It has no id, and bridge.js forwards it to the subscribers of chalkDesktop.frame.</summary>
    public static string FramePush(FrameState state) => JsonSerializer.Serialize(new { frame = state.ToPage() });

    [GeneratedRegex("[^A-Za-z0-9.]")]
    private static partial Regex NotVersionChar();

    /// <summary>Returns the value of chalkDesktop.shell. It keeps only letters, digits, and dots of version, so a quote or a tag cannot reach the script.</summary>
    public static string ShellMark(string version) => "chalk-windows/" + NotVersionChar().Replace(version, "");

    /// <summary>
    /// Returns the text of bridge.js with the server origin and the mark filled in.
    /// Each value goes in as a JSON string, so the script text stays valid for any value.
    /// </summary>
    public static string Script(string serverOrigin, string version)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Chalk.Bridge.bridge.js")
            ?? throw new InvalidOperationException("bridge.js is not embedded");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd()
            .Replace("__CHALK_ORIGIN__", JsonSerializer.Serialize(serverOrigin))
            .Replace("__CHALK_SHELL__", JsonSerializer.Serialize(ShellMark(version)));
    }

    /// <summary>
    /// Answers one message of the page.
    /// The shell gets messages of the top-level document only, and bridge.js runs in the top frame only, so a message comes from the main frame.
    /// A message with no numeric id gets no reply.
    /// A source whose origin is not serverOrigin gets the error "refused".
    /// The request {handler: "chalkShell", body: {op: "switchServer"}} gets the reply true and the action SwitchServer.
    /// The requests {handler: "chalkShell", body: {op: "fullscreen"}} and {handler: "chalkShell", body: {op: "quit"}} get the reply true and the action Fullscreen or Quit.
    /// The request {handler: "chalkShell", body: {op: "theme", colors: [caption, text, border]}} gets the reply true and the action Theme, with the colors in Colors.
    /// If the colors are not three opaque rgb colors, the request gets the error "bad colors".
    /// The request {handler: "chalkBadge", body: {op: "badge", count: n}}, with an integer n, gets the reply true and the action Badge.
    /// The outcome then holds n limited by Badge.Clamp in Count.
    /// The request {handler: "chalkIdle", body: {op: "get"}} gets the reply {idleMs, locked} from readIdle.
    /// The request {handler: "chalkAudio", body: {op: "get"}} gets the reply {capture, render} from readAudio.
    /// The request {handler: "chalkShell", body: {op: "frame", compact, active}}, with two booleans, gets the reply true and the action Frame.
    /// The request {handler: "chalkShell", body: {op: "frameGet"}} gets the reply {compact, maximized, fullscreen} from readFrame.
    /// The request {handler: "chalkShell", body: {op: "window", action}}, with the action "minimize", "maximize", or "close", gets the reply true and the action Window.
    /// A frame or window request with other values gets the error "bad frame" or "bad window action".
    /// All other requests get the error "unknown request".
    /// </summary>
    /// <param name="readIdle">Returns the idle state now. If it is null, the request for the idle state is an unknown request.</param>
    /// <param name="readAudio">Returns the default sound devices now. If it is null, the request for the sound devices is an unknown request.</param>
    /// <param name="readFrame">Returns the frame state now. If it is null, the request frameGet is an unknown request.</param>
    public static BridgeOutcome Handle(string json, string? source, string serverOrigin, Func<IdleState>? readIdle = null, Func<AudioState>? readAudio = null,
        Func<FrameState>? readFrame = null)
    {
        long id;
        string? handler;
        JsonElement body;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("id", out var idElement)
                || idElement.ValueKind != JsonValueKind.Number
                || !idElement.TryGetInt64(out id)) return new(null, ShellAction.None);
            handler = root.TryGetProperty("handler", out var h) && h.ValueKind == JsonValueKind.String ? h.GetString() : null;
            body = root.TryGetProperty("body", out var b) ? b.Clone() : default;
        }
        catch (JsonException)
        {
            return new(null, ShellAction.None);
        }

        var origin = Uri.TryCreate(source, UriKind.Absolute, out var url) ? ServerAddress.Origin(url) : null;
        if (origin is null || origin != serverOrigin) return new(Error(id, "refused"), ShellAction.None);

        var operation = body.ValueKind == JsonValueKind.Object
            && body.TryGetProperty("op", out var op) && op.ValueKind == JsonValueKind.String ? op.GetString() : null;
        if (handler == ShellHandler && operation == "switchServer")
        {
            return new(Reply(id, true), ShellAction.SwitchServer);
        }
        if (handler == ShellHandler && operation == "fullscreen")
        {
            return new(Reply(id, true), ShellAction.Fullscreen);
        }
        if (handler == ShellHandler && operation == "quit")
        {
            return new(Reply(id, true), ShellAction.Quit);
        }
        if (handler == ShellHandler && operation == "theme")
        {
            return body.TryGetProperty("colors", out var colors) && TitleColors.Parse(colors) is TitleColors title
                ? new(Reply(id, true), ShellAction.Theme, Colors: title)
                : new(Error(id, "bad colors"), ShellAction.None);
        }
        if (handler == ShellHandler && operation == "frame")
        {
            return body.TryGetProperty("compact", out var compact) && compact.ValueKind is JsonValueKind.True or JsonValueKind.False
                && body.TryGetProperty("active", out var active) && active.ValueKind is JsonValueKind.True or JsonValueKind.False
                ? new(Reply(id, true), ShellAction.Frame, Frame: new FrameRequest(compact.GetBoolean(), active.GetBoolean()))
                : new(Error(id, "bad frame"), ShellAction.None);
        }
        if (handler == ShellHandler && operation == "frameGet" && readFrame is not null)
        {
            return new(Reply(id, readFrame().ToPage()), ShellAction.None);
        }
        if (handler == ShellHandler && operation == "window")
        {
            var action = body.TryGetProperty("action", out var a) && a.ValueKind == JsonValueKind.String ? a.GetString() : null;
            return FrameOption.Window(action) is WindowRequest window
                ? new(Reply(id, true), ShellAction.Window, Window: window)
                : new(Error(id, "bad window action"), ShellAction.None);
        }
        if (handler == BadgeHandler && operation == "badge"
            && body.TryGetProperty("count", out var count) && count.ValueKind == JsonValueKind.Number
            && count.TryGetInt64(out var n))
        {
            return new(Reply(id, true), ShellAction.Badge, Badge.Clamp(n));
        }
        if (handler == IdleHandler && operation == "get" && readIdle is not null)
        {
            return new(Reply(id, readIdle().ToPage()), ShellAction.None);
        }
        if (handler == AudioHandler && operation == "get" && readAudio is not null)
        {
            return new(Reply(id, readAudio().ToPage()), ShellAction.None);
        }
        return new(Error(id, "unknown request"), ShellAction.None);
    }

    /// <summary>Returns the JSON message {id, reply}.</summary>
    public static string Reply(long id, object? value) => JsonSerializer.Serialize(new { id, reply = value });

    /// <summary>Returns the JSON message {id, error}.</summary>
    public static string Error(long id, string error) => JsonSerializer.Serialize(new { id, error });
}
