using System.Text.Json.Nodes;
using Chalk.Update;

namespace Chalk.Tests;

// 151-9: tests of the update decision, the tray entries, the update source, and the Electron config.
internal sealed class UpdateDecisionTests
{
    private static readonly ReleaseInfo Latest = new("0.15.1", "https://github.com/scuq/chalk/releases/tag/v0.15.1");

    [Test]
    public void ANewerReleaseIsPreparedAndAnnouncedOnce()
    {
        Check.Equal(new UpdateDecision(DecisionKind.Prepare, true), UpdateDecision.Decide("0.15.0", Latest, null, null, false));
        Check.Equal(new UpdateDecision(DecisionKind.Prepare, false), UpdateDecision.Decide("0.15.0", Latest, null, "0.15.1", false));
        Check.Equal(new UpdateDecision(DecisionKind.Prepare, true), UpdateDecision.Decide("0.15.0", Latest, null, "0.15.1", true));
    }

    [Test]
    public void NoNewerReleaseIsSilentUnlessManual()
    {
        Check.Equal(DecisionKind.None, UpdateDecision.Decide("0.15.1", Latest, null, null, false).Kind);
        Check.Equal(DecisionKind.UpToDate, UpdateDecision.Decide("0.15.1", Latest, null, null, true).Kind);
        Check.Equal(DecisionKind.None, UpdateDecision.Decide("0.15.0", null, null, null, false).Kind);
    }

    [Test]
    public void ASkippedReleaseIsNotOfferedAgain()
    {
        Check.Equal(DecisionKind.None, UpdateDecision.Decide("0.15.0", Latest, "0.15.1", null, false).Kind);
        Check.Equal(DecisionKind.Skipped, UpdateDecision.Decide("0.15.0", Latest, "0.15.1", null, true).Kind);
        Check.Equal(DecisionKind.Prepare, UpdateDecision.Decide("0.15.0", Latest, "0.15.0", null, false).Kind);
    }

    [Test]
    public void TheMenuOffersOneUpdateEntryAndTheRollBack()
    {
        Check.Sequence(["Restart to update to 0.15.1", "Roll back to the previous version…"],
            UpdateMenu.Items("0.15.1", "0.15.1", true, false, true).Select(i => i.Text));
        Check.Sequence(["Update to 0.15.1…"], UpdateMenu.Items(null, "0.15.1", true, false, false).Select(i => i.Text));
        var check = UpdateMenu.Items(null, null, true, false, false);
        Check.Equal(UpdateAction.Check, check.Single().Action);
        Check.True(check.Single().Enabled);
        Check.True(!UpdateMenu.Items(null, null, true, true, false).Single().Enabled);
        Check.True(!UpdateMenu.Items(null, null, false, false, false).Single().Enabled);
    }

    [Test]
    public void ReleaseBuildsCheckOnlyWithAPlainVersion()
    {
#if !DEBUG
        Check.True(UpdateSource.ForThisBuild("0.15.0").Enabled);
        Check.True(UpdateSource.ForThisBuild("0.15.0").Key is { Length: 32 });
#endif
        Check.True(!UpdateSource.ForThisBuild("0.0.0-dev").Enabled);
    }
}

internal sealed class ElectronConfigTests
{
    private const string Config = """
        {"servers":[{"url":"https://a.cyberdyne.example/"},{"url":"https://b.cyberdyne.example/"},{"url":"ftp://c.cyberdyne.example/"},{"url":7},{"url":"https://a.cyberdyne.example"}],
         "last":"https://b.cyberdyne.example/","closeToTray":true,"bounds":{"width":800,"height":600}}
        """;

    [Test]
    public void ServersPutTheLastOneFirst()
    {
        Check.Sequence(["https://b.cyberdyne.example/", "https://a.cyberdyne.example/"],
            ElectronConfig.Servers(Config).Select(u => u.AbsoluteUri));
        Check.Equal(0, ElectronConfig.Servers("{").Count);
        Check.Equal(0, ElectronConfig.Servers("""{"servers":"x"}""").Count);
    }

    [Test]
    public void ImportRunsOnceAndOnlyIntoAnEmptyList()
    {
        var path = Path.Combine(Path.GetTempPath(), "chalk-electron-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            File.WriteAllText(path, Config);
            var store = new MemorySettings();
            Check.True(ElectronConfig.ImportServers(store, path));
            Check.Equal("https://b.cyberdyne.example/", ServerList.Load(store).Servers[0].AbsoluteUri);
            store.Set(ServerList.ListKey, null);
            Check.True(!ElectronConfig.ImportServers(store, path));

            var full = new MemorySettings();
            full.Set(ServerList.ListKey, new JsonArray("https://c.cyberdyne.example/"));
            Check.True(!ElectronConfig.ImportServers(full, path));
            Check.Equal(1, ServerList.Load(full).Servers.Count);

            Check.True(!ElectronConfig.ImportServers(new MemorySettings(), path + ".missing"));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Test]
    public void SkipKeepsTheOtherKeys()
    {
        var dir = LayoutTests.TempRoot();
        try
        {
            var path = Path.Combine(dir, "chalk-desktop", "desktop.json");
            ElectronConfig.Skip("0.15.1", path);
            Check.Equal("0.15.1", JsonNode.Parse(File.ReadAllText(path))!["skippedVersion"]!.GetValue<string>());
            File.WriteAllText(path, Config);
            ElectronConfig.Skip("0.15.2", path);
            var config = JsonNode.Parse(File.ReadAllText(path))!;
            Check.Equal("0.15.2", config["skippedVersion"]!.GetValue<string>());
            Check.Equal("0.15.2", config["notifiedVersion"]!.GetValue<string>());
            Check.Equal("https://b.cyberdyne.example/", config["last"]!.GetValue<string>());
            Check.Equal(800, config["bounds"]!["width"]!.GetValue<int>());
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [Test]
    public void AnElectronFolderHasAnAppArchive()
    {
        var dir = LayoutTests.TempRoot();
        try
        {
            Check.True(!ElectronConfig.IsElectron(dir));
            Directory.CreateDirectory(Path.Combine(dir, "resources"));
            File.WriteAllText(Path.Combine(dir, "resources", "app.asar"), "x");
            Check.True(ElectronConfig.IsElectron(dir));
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }
}
