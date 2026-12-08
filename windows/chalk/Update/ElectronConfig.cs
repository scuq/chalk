// 151-9: the config file of the Electron app. The path and the keys follow desktop/src/config.ts.
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Chalk.Update;

/// <summary>Reads and writes desktop.json, the config file of the Electron app.</summary>
internal static class ElectronConfig
{
    /// <summary>The settings key that records the one-time server import.</summary>
    public const string ImportedKey = "electronServersImported";

    /// <summary>The path of desktop.json in the Electron user data folder, %APPDATA%\chalk-desktop.</summary>
    public static string FilePath =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "chalk-desktop", "desktop.json");

    /// <summary>Returns the servers in a desktop.json text: the last server first, then the others.</summary>
    /// <remarks>It drops each address that <c>ServerAddress.Normalize</c> refuses. A Release build refuses http.</remarks>
    public static List<Uri> Servers(string json)
    {
        var urls = new List<Uri>();
        JsonObject? config;
        try
        {
            config = JsonNode.Parse(json) as JsonObject;
        }
        catch (JsonException)
        {
            return urls;
        }
        if (config?["servers"] is JsonArray servers)
        {
            foreach (var entry in servers)
            {
                if (entry is not JsonObject o || o["url"] is not JsonValue v || !v.TryGetValue<string>(out var text)) continue;
                var url = ServerAddress.Normalize(text);
                if (url is not null && !urls.Contains(url)) urls.Add(url);
            }
        }
        if (config?["last"] is JsonValue lastValue && lastValue.TryGetValue<string>(out var lastText) &&
            ServerAddress.Normalize(lastText) is Uri last && urls.Remove(last))
        {
            urls.Insert(0, last);
        }
        return urls;
    }

    /// <summary>Copies the Electron servers into an empty server list and reports whether it did.</summary>
    /// <remarks>It runs once, so a later start does not import again. Call it before the model loads, so one imported server opens at start.</remarks>
    public static bool ImportServers(ISettingsStore store, string path)
    {
        if (store.Get(ImportedKey) is not null) return false;
        // The key is set before the import, so a failed import is not tried again.
        store.Set(ImportedKey, true);
        if (store.Get(ServerList.ListKey) is JsonArray { Count: > 0 }) return false;
        string text;
        try
        {
            text = File.ReadAllText(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
        var servers = Servers(text);
        if (servers.Count == 0) return false;
        new ServerList(servers).Save(store);
        return true;
    }

    /// <summary>Reports whether a version folder holds the Electron app.</summary>
    public static bool IsElectron(string dir) => File.Exists(Path.Combine(dir, "resources", "app.asar"));

    /// <summary>Records a version as skipped and notified in desktop.json, and keeps every other key.</summary>
    public static void Skip(string version, string path)
    {
        JsonObject config;
        try
        {
            config = JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            config = [];
        }
        config["skippedVersion"] = version;
        config["notifiedVersion"] = version;
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        // The write goes through a .tmp file and a move, so a failed write does not damage the old file.
        var temp = path + ".tmp";
        File.WriteAllText(temp, config.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        File.Move(temp, path, overwrite: true);
    }
}
