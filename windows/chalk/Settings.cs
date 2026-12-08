// 151-1: the settings store and the folders of the app.
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Chalk;

/// <summary>A store of JSON values by key. The tests use an in-memory store.</summary>
internal interface ISettingsStore
{
    /// <summary>Returns a copy of the value for key, or null if there is none.</summary>
    JsonNode? Get(string key);
    /// <summary>Saves a copy of value for key. A null value removes the key.</summary>
    void Set(string key, JsonNode? value);
}

/// <summary>
/// A settings store in one JSON file.
/// The store reads the file once, when it is created, and writes the whole file on each change.
/// </summary>
internal sealed class JsonSettingsStore : ISettingsStore
{
    private readonly string path;
    private readonly JsonObject values;

    public JsonSettingsStore(string path)
    {
        this.path = path;
        values = Read(path);
    }

    public JsonNode? Get(string key) => values[key]?.DeepClone();

    public void Set(string key, JsonNode? value)
    {
        if (value is null) values.Remove(key);
        else values[key] = value.DeepClone();
        Write();
    }

    /// <summary>Reads the file. A file that is missing, unreadable, or not a JSON object counts as empty.</summary>
    private static JsonObject Read(string path)
    {
        try
        {
            return JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return [];
        }
    }

    /// <summary>
    /// Writes the file.
    /// The text goes to a .tmp file first, and then a move replaces the real file.
    /// A crash while the write runs then does not leave a half-written settings file.
    /// </summary>
    private void Write()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + ".tmp";
        File.WriteAllText(temp, values.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        File.Move(temp, path, overwrite: true);
    }
}

/// <summary>The folders and files of the app, under %LOCALAPPDATA%\chalk.</summary>
internal static class AppPaths
{
    public static string Root { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "chalk");

    public static string Settings => Path.Combine(Root, "settings.json");

    /// <summary>The WebView2 user data folder.</summary>
    public static string WebViewData => Path.Combine(Root, "WebView2");
}
