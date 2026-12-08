// 151-1: the check that a typed address is a chalk server. This file follows ios/Shared/ServerProbe.swift.
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

namespace Chalk;

/// <summary>The five results of a server probe.</summary>
internal enum ServerAnswerKind { Chalk, NotChalk, Redirected, Unavailable, Unreachable }

/// <summary>
/// The result of a server probe.
/// Detail holds the other host for Redirected and the reason for Unreachable.
/// </summary>
internal readonly record struct ServerAnswer(ServerAnswerKind Kind, string? Detail = null)
{
    public static readonly ServerAnswer Chalk = new(ServerAnswerKind.Chalk);
    public static readonly ServerAnswer NotChalk = new(ServerAnswerKind.NotChalk);
    public static readonly ServerAnswer Unavailable = new(ServerAnswerKind.Unavailable);
    public static ServerAnswer Redirected(string other) => new(ServerAnswerKind.Redirected, other);
    public static ServerAnswer Unreachable(string reason) => new(ServerAnswerKind.Unreachable, reason);

    /// <summary>Returns the text for the user, or null if the answer is Chalk. The texts are the same as in the Mac app.</summary>
    public string? Message(string host) => Kind switch
    {
        ServerAnswerKind.Chalk => null,
        ServerAnswerKind.NotChalk => $"There is no chalk server at {host}.",
        ServerAnswerKind.Redirected => $"{host} redirects to {Detail}. Enter the address of the chalk server itself.",
        ServerAnswerKind.Unavailable => $"{host} is not available right now. Try again later.",
        _ => $"Could not reach {host} ({Detail}).",
    };
}

/// <summary>Asks a server if it is a chalk server.</summary>
internal static class ServerProbe
{
    /// <summary>The largest body, in bytes, that the probe accepts as a chalk answer.</summary>
    public const int MaxBytes = 64 * 1024;

    /// <summary>
    /// Decides what a response means. It does not use the network.
    /// A chalk answer has status 200 and a JSON object with a string rp_id and a Boolean open_registration.
    /// </summary>
    public static ServerAnswer Classify(int status, string? location, ReadOnlySpan<byte> body, Uri from)
    {
        if (status == 200)
        {
            if (body.Length > MaxBytes) return ServerAnswer.NotChalk;
            try
            {
                var reader = new Utf8JsonReader(body);
                using var doc = JsonDocument.ParseValue(ref reader);
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object) return ServerAnswer.NotChalk;
                if (!root.TryGetProperty("rp_id", out var rpId) || rpId.ValueKind != JsonValueKind.String
                    || string.IsNullOrEmpty(rpId.GetString())) return ServerAnswer.NotChalk;
                if (!root.TryGetProperty("open_registration", out var open)
                    || open.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return ServerAnswer.NotChalk;
                return ServerAnswer.Chalk;
            }
            catch (JsonException)
            {
                return ServerAnswer.NotChalk;
            }
        }
        if (status is >= 300 and < 400)
        {
            if (location is null || !Uri.TryCreate(from, location, out var target)) return ServerAnswer.NotChalk;
            var origin = ServerAddress.Origin(target);
            if (origin is null || origin == ServerAddress.Origin(from)) return ServerAnswer.NotChalk;
            return ServerAnswer.Redirected(ServerAddress.Label(target));
        }
        if (status is 401 or 403 or 407 or 408 or 425 or 429 or >= 500) return ServerAnswer.Unavailable;
        return ServerAnswer.NotChalk;
    }

    /// <summary>
    /// Returns the answer for a page that WebView2 loaded with an HTTP status, or null if the page is not a problem.
    /// The caller runs this check before it reads IsSuccess, because WebView2 reports a 4xx or 5xx page as a failed navigation.
    /// A page on another origin gives Redirected, and a status of 500 or more gives Unavailable.
    /// A 4xx status on the root path goes to <see cref="Classify"/>. A 4xx status on another path gives null.
    /// This method follows ServerProbe.pageProblem in ios/Shared/ServerProbe.swift.
    /// </summary>
    public static ServerAnswer? PageProblem(int status, Uri? url, Uri server)
    {
        if (url is null) return null;
        if (ServerAddress.Origin(url) != ServerAddress.Origin(server)) return ServerAnswer.Redirected(ServerAddress.Label(url));
        if (status >= 500) return ServerAnswer.Unavailable;
        if (status < 400 || url.AbsolutePath is not ("/" or "")) return null;
        return Classify(status, null, [], url);
    }

    /// <summary>
    /// Sends GET api/auth/config to server and returns the classified answer.
    /// A timeout or a network error gives Unreachable.
    /// </summary>
    public static async Task<ServerAnswer> AskAsync(Uri server)
    {
        var url = new Uri(server, "api/auth/config");
        using var handler = new SocketsHttpHandler
        {
            // The probe follows no redirect and keeps no cookie, so the answer comes from the address that the user typed.
            // The probe prevents a mistake, such as an address that is not a chalk server. It is not a security check.
            // The server pin does that job after the page loads.
            AllowAutoRedirect = false,
            UseCookies = false,
            ConnectTimeout = TimeSpan.FromSeconds(10),
        };
        using var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(15) };
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.CacheControl = new CacheControlHeaderValue { NoCache = true };
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
            var status = (int)response.StatusCode;
            var body = status == (int)HttpStatusCode.OK ? await ReadLimitedAsync(response) : [];
            return Classify(status, response.Headers.Location?.OriginalString, body, url);
        }
        catch (TaskCanceledException)
        {
            return ServerAnswer.Unreachable("timed out");
        }
        catch (HttpRequestException e)
        {
            return ServerAnswer.Unreachable(e.InnerException?.Message ?? e.Message);
        }
    }

    /// <summary>Reads the body and stops when it is longer than MaxBytes, so a large body is not read in full.</summary>
    private static async Task<byte[]> ReadLimitedAsync(HttpResponseMessage response)
    {
        await using var stream = await response.Content.ReadAsStreamAsync();
        var buffer = new MemoryStream();
        var chunk = new byte[8192];
        int read;
        while (buffer.Length <= MaxBytes && (read = await stream.ReadAsync(chunk)) > 0)
        {
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }
}
