// 151-1: tests for ServerList and the settings store. They follow ios/SharedTests/ServerListTests.swift.
using System.Text.Json.Nodes;

namespace Chalk.Tests;

/// <summary>A settings store in memory, so that a test writes no file.</summary>
internal sealed class MemorySettings : ISettingsStore
{
    private readonly Dictionary<string, JsonNode> values = [];

    public JsonNode? Get(string key) => values.TryGetValue(key, out var value) ? value.DeepClone() : null;

    public void Set(string key, JsonNode? value)
    {
        if (value is null) values.Remove(key);
        else values[key] = value.DeepClone();
    }
}

/// <summary>Tests for the list of saved servers.</summary>
internal sealed class ServerListTests
{
    private static readonly Uri A = new("https://a.example.org/");
    private static readonly Uri B = new("https://b.example.org:8443/");
    private static readonly Uri C = new("https://c.example.org/");

    [Test]
    public void RememberPutsTheServerFirstWithoutDuplicates()
    {
        var list = new ServerList();
        list.Remember(A);
        list.Remember(B);
        list.Remember(A);
        Check.Sequence(new[] { A, B }, list.Servers);
    }

    [Test]
    public void RememberNormalizesAndRejectsBadAddresses()
    {
        var list = new ServerList();
        list.Remember(new Uri("https://A.Example.ORG:443/path?x=1"));
        list.Remember(new Uri("http://plain.example.org/"));
        Check.Sequence(new[] { A }, list.Servers);
    }

    [Test]
    public void ListKeepsAtMostMaxCount()
    {
        var list = new ServerList();
        for (var n = 0; n < ServerList.MaxCount + 5; n++) list.Remember(new Uri($"https://s{n}.example.org/"));
        Check.Equal(ServerList.MaxCount, list.Servers.Count);
        Check.Equal(new Uri($"https://s{ServerList.MaxCount + 4}.example.org/"), list.Servers[0]);
    }

    [Test]
    public void ForgetRemovesTheServer()
    {
        var list = new ServerList([A, B, C]);
        list.Forget(B);
        Check.Sequence(new[] { A, C }, list.Servers);
    }

    [Test]
    public void StartServerIsTheServerOpenedLast()
    {
        Check.Equal(null, new ServerList().StartServer);
        Check.Equal(A, new ServerList([A]).StartServer);
        Check.Equal(B, new ServerList([B, A]).StartServer);
        var list = new ServerList([A, B]);
        list.Remember(B);
        Check.Equal(B, list.StartServer);
    }

    [Test]
    public void SaveAndLoadKeepTheOrder()
    {
        var store = new MemorySettings();
        new ServerList([C, A, B]).Save(store);
        Check.Sequence(new[] { C, A, B }, ServerList.Load(store).Servers);
    }

    [Test]
    public void LoadSkipsEntriesThatAreNotAddresses()
    {
        var store = new MemorySettings();
        store.Set(ServerList.ListKey, new JsonArray("https://a.example.org/", 7, "not a url", "http://plain.example.org/"));
        Check.Sequence(new[] { A }, ServerList.Load(store).Servers);
    }

    [Test]
    public void ModelOpensTheLastServerAtStart()
    {
        var store = new MemorySettings();
        Check.Equal(null, new AppModel(store).Server);
        new ServerList([A]).Save(store);
        Check.Equal(A, new AppModel(store).Server);
        new ServerList([B, A]).Save(store);
        Check.Equal(B, new AppModel(store).Server);
    }

    [Test]
    public void ModelOpenAndChooseServer()
    {
        var model = new AppModel(new MemorySettings());
        model.Open(B);
        Check.Equal(B, model.Server);
        model.ChooseServer();
        Check.Equal(null, model.Server);
        Check.Sequence(new[] { B }, model.Servers.Servers);
    }

    [Test]
    public void JsonStoreSurvivesARestart()
    {
        var dir = Path.Combine(Path.GetTempPath(), "chalk-test-" + Guid.NewGuid().ToString("N"));
        try
        {
            var path = Path.Combine(dir, "settings.json");
            new ServerList([B, A]).Save(new JsonSettingsStore(path));
            Check.Sequence(new[] { B, A }, ServerList.Load(new JsonSettingsStore(path)).Servers);
            File.WriteAllText(path, "not json");
            Check.Equal(0, ServerList.Load(new JsonSettingsStore(path)).Servers.Count);
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
    }
}
