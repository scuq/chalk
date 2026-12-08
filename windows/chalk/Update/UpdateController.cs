// 151-9: the update controller, the tray entries, and the update source. It wires the self-update core of 151-8 into the app.
// The rules follow ios/chalkMac/MacUpdateController.swift and desktop/src/main.ts.
using System.Text.Json.Nodes;

namespace Chalk.Update;

/// <summary>What a check does with the latest release.</summary>
internal enum DecisionKind
{
    None,
    UpToDate,
    Skipped,
    Prepare,
}

/// <summary>The outcome of one check. Announce is true if the dialog opens.</summary>
internal readonly record struct UpdateDecision(DecisionKind Kind, bool Announce)
{
    /// <summary>Decides what a check does for the latest release, the skipped version, and the notified version.</summary>
    public static UpdateDecision Decide(string current, ReleaseInfo? latest, string? skipped, string? notified, bool manual)
    {
        if (latest is null || !ReleaseRules.IsNewer(current, latest.Version)) return new(manual ? DecisionKind.UpToDate : DecisionKind.None, false);
        // The user rolled back from the skipped version. Only a manual check says so.
        if (latest.Version == skipped) return new(manual ? DecisionKind.Skipped : DecisionKind.None, false);
        // The dialog shows once for each version. A manual check always shows it.
        return new(DecisionKind.Prepare, manual || notified != latest.Version);
    }
}

/// <summary>The action of one update entry in the tray menu.</summary>
internal enum UpdateAction
{
    Restart,
    Download,
    Check,
    RollBack,
}

/// <summary>One update entry of the tray menu.</summary>
internal sealed record UpdateMenuItem(string Text, UpdateAction Action, bool Enabled);

/// <summary>The update entries of the tray menu. They match the menus of the Electron app and the Mac app.</summary>
internal static class UpdateMenu
{
    /// <summary>Returns the update entries: one of restart, download, or check, and the roll back entry if a previous version exists.</summary>
    public static List<UpdateMenuItem> Items(string? ready, string? available, bool enabled, bool checking, bool hasPrevious)
    {
        var items = new List<UpdateMenuItem>();
        // The check entry is unavailable while a check runs and when updates are off.
        if (ready is not null) items.Add(new($"Restart to update to {ready}", UpdateAction.Restart, true));
        else if (available is not null) items.Add(new($"Update to {available}…", UpdateAction.Download, true));
        else items.Add(new("Check for updates…", UpdateAction.Check, enabled && !checking));
        if (hasPrevious) items.Add(new("Roll back to the previous version…", UpdateAction.RollBack, true));
        return items;
    }
}

/// <summary>The release server, the download base, the signing key, and if this build checks for updates.</summary>
internal sealed record UpdateSource(string Api, string DownloadBase, byte[]? Key, bool Enabled)
{
    /// <summary>Returns the update source of this build.</summary>
    /// <remarks>A Release build checks only if the version is plain x.y.z, so a local build never checks.</remarks>
    public static UpdateSource ForThisBuild(string version)
    {
#if DEBUG
        // 151-9: a Debug build checks only if CHALK_UPDATE_API is set. CHALK_UPDATE_BASE and CHALK_UPDATE_KEY (hex) then point it at a test release.
        // These overrides do not exist in a Release build, so a command line or an environment cannot change the trusted key there.
        var api = Environment.GetEnvironmentVariable("CHALK_UPDATE_API");
        if (string.IsNullOrEmpty(api)) return new(ReleaseRules.LatestApi, ReleaseRules.DownloadBase, null, false);
        var key = Environment.GetEnvironmentVariable("CHALK_UPDATE_KEY");
        return new(api, Environment.GetEnvironmentVariable("CHALK_UPDATE_BASE") ?? ReleaseRules.DownloadBase,
            ReleaseRules.Hex(string.IsNullOrEmpty(key) ? ReleaseRules.ReleaseKeyHex : key), ReleaseRules.IsPlain(version));
#else
        // A Release build always uses the GitHub API, the GitHub download base, and the pinned key.
        return new(ReleaseRules.LatestApi, ReleaseRules.DownloadBase, ReleaseRules.Hex(ReleaseRules.ReleaseKeyHex), ReleaseRules.IsPlain(version));
#endif
    }
}

/// <summary>Checks for a new release, prepares it, and hands over to the new version.</summary>
internal sealed class UpdateController : IDisposable
{
    /// <summary>The settings key of the last version that opened the update dialog.</summary>
    public const string NotifiedKey = "updateNotifiedVersion";
    /// <summary>The settings key of the version the user rolled back from.</summary>
    public const string SkippedKey = "updateSkippedVersion";

    private readonly ISettingsStore store;
    private readonly string version;
    private readonly string exe;
    private readonly UpdateSource source;
    private readonly Func<VersionDir, bool> handOver;
    private readonly HttpClient http;
    private readonly System.Windows.Forms.Timer timer = new();
    private string? root;
    private bool preparing;

    /// <summary>Creates the controller. The handOver callback starts the given version and returns false if the start failed.</summary>
    public UpdateController(ISettingsStore store, string version, string exe, UpdateSource source, Func<VersionDir, bool> handOver)
    {
        this.store = store;
        this.version = version;
        this.exe = exe;
        this.source = source;
        this.handOver = handOver;
        http = Updater.NewClient(version);
    }

    /// <summary>Occurs when the menu entries change.</summary>
    public event Action? Changed;

    /// <summary>The release that a check found, or null.</summary>
    public ReleaseInfo? Available { get; private set; }
    /// <summary>The prepared version that waits for a restart, or null.</summary>
    public VersionDir? Ready { get; private set; }
    /// <summary>The previous version folder, or null if none exists.</summary>
    public VersionDir? Previous { get; private set; }
    /// <summary>Reports whether a check runs now.</summary>
    public bool Checking { get; private set; }
    /// <summary>Reports whether this build checks for updates.</summary>
    public bool Enabled => source.Enabled;

    /// <summary>Returns the update entries for the tray menu in the current state.</summary>
    public List<UpdateMenuItem> MenuItems() =>
        UpdateMenu.Items(Ready?.Version, Available?.Version, Enabled, Checking, Previous is not null);

    /// <summary>Runs the action of a tray entry.</summary>
    public void Run(UpdateAction action)
    {
        switch (action)
        {
            case UpdateAction.Restart:
                RestartToUpdate();
                break;
            case UpdateAction.Download:
                OpenDownload();
                break;
            case UpdateAction.Check:
                _ = Check(manual: true);
                break;
            case UpdateAction.RollBack:
                RollBack();
                break;
        }
    }

    /// <summary>Reads the state on disk and starts the check timer.</summary>
    public void Start()
    {
        if (!Enabled) return;
        root = UpdateLayout.InstallRoot(exe, UpdateLayout.FallbackRoot);
        if (root is not null)
        {
            // Cleanup treats the skipped version as the rejected one.
            UpdateLayout.Cleanup(root, version, Path.GetDirectoryName(exe)!, Get(SkippedKey));
            // A prepared update from an earlier run stays ready, so the menu offers it at once.
            Ready = UpdateLayout.FindPrepared(root, version);
            if (Ready is not null) Available = new ReleaseInfo(Ready.Version, Page(Ready.Version));
            Previous = UpdateLayout.Previous(root, version);
        }
        Changed?.Invoke();
        // 151-9: the first check runs after 20 s. Then a check runs every 24 h.
        timer.Interval = (int)ReleaseRules.FirstCheck.TotalMilliseconds;
        timer.Tick += async (_, _) =>
        {
            timer.Interval = (int)ReleaseRules.CheckEvery.TotalMilliseconds;
            await Check(manual: false);
        };
        timer.Start();
    }

    /// <summary>Returns the address of the release page for a version.</summary>
    public static string Page(string v) => $"https://github.com/scuq/chalk/releases/tag/v{v}";

    // Returns a string setting, or null if the key is missing or not a string.
    private string? Get(string key) =>
        store.Get(key) is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary>Checks for a new release. A manual check always shows a result dialog.</summary>
    public async Task Check(bool manual)
    {
        if (!Enabled)
        {
            if (manual) Inform("Updates are off", "This build of chalk does not check for updates.");
            return;
        }
        if (Ready is not null)
        {
            if (manual) OfferRestart(Ready.Version);
            return;
        }
        if (Checking || preparing) return;
        Checking = true;
        Changed?.Invoke();
        try
        {
            var latest = await Updater.FetchLatest(http, source.Api);
            if (latest is null)
            {
                if (manual) Inform("Could not check for updates", "The release server gave no usable answer. Try again later.");
                return;
            }
            var decision = UpdateDecision.Decide(version, latest, Get(SkippedKey), Get(NotifiedKey), manual);
            switch (decision.Kind)
            {
                case DecisionKind.UpToDate:
                    Inform("chalk is up to date", $"You have chalk {version}.");
                    return;
                case DecisionKind.Skipped:
                    Inform("chalk is up to date", $"You have chalk {version}. You rolled back from chalk {latest.Version}, so chalk does not offer it again.");
                    return;
                case DecisionKind.Prepare:
                    Available = latest;
                    Changed?.Invoke();
                    await Prepare(latest, decision.Announce);
                    return;
            }
        }
        finally
        {
            Checking = false;
            Changed?.Invoke();
        }
    }

    // Prepare unpacks and hashes the update. It runs on a worker thread so the window stays responsive.
    // A failed prepare is offered as a download with the reason.
    private async Task Prepare(ReleaseInfo latest, bool announce)
    {
        preparing = true;
        Prepared result;
        try
        {
            var env = new UpdateEnv
            {
                Http = http,
                ExePath = exe,
                FallbackRoot = UpdateLayout.FallbackRoot,
                PublicKey = source.Key,
                Arch = ReleaseRules.Arch(System.Runtime.InteropServices.RuntimeInformation.ProcessArchitecture),
                DownloadBase = source.DownloadBase,
                AcceptExe = Updater.DefaultAcceptExe(exe),
            };
            result = await Task.Run(() => Updater.Prepare(latest.Version, env));
        }
        finally
        {
            preparing = false;
        }
        if (result.Ok)
        {
            Ready = result.Ready;
            Changed?.Invoke();
            if (announce) OfferRestart(latest.Version);
        }
        else if (announce)
        {
            OfferDownload(latest, result.Reason);
        }
    }

    // The version is recorded first, so the dialog does not show again for it.
    private void OfferRestart(string v)
    {
        store.Set(NotifiedKey, v);
        if (Ask($"chalk {v} is ready to install",
                "It was downloaded and checked against the release key of chalk. Restart now to switch. Later keeps the entry in the tray menu.",
                "Restart now", "Later"))
        {
            RestartToUpdate();
        }
    }

    // The user installs the release by hand from the release page.
    private void OfferDownload(ReleaseInfo release, string reason)
    {
        store.Set(NotifiedKey, release.Version);
        var text = $"You have chalk {version}. Download opens the release page in your browser.\n\n(chalk could not install it by itself: {reason}.)";
        if (Ask($"chalk {release.Version} is available", text, "Download", "Later")) MainForm.OpenExternal(release.Url);
    }

    private void OpenDownload()
    {
        if (Available is not null) MainForm.OpenExternal(Available.Url);
    }

    private void RestartToUpdate()
    {
        if (Ready is null) return;
        if (!handOver(Ready))
        {
            Inform($"Could not start chalk {Ready.Version}", $"It is in {Ready.Dir}. Start chalk.exe from there, or download the release by hand.");
        }
    }

    // Rolls back to the previous version if the user agrees.
    private void RollBack()
    {
        var previous = Previous;
        if (previous is null) return;
        if (!Ask("Go back to the previous version of chalk?",
                $"chalk {version} will be removed and not offered again. The next release after it will be. Your settings and identity are untouched.",
                "Roll back and restart", "Cancel"))
        {
            return;
        }
        store.Set(SkippedKey, version);
        store.Set(NotifiedKey, version);
        // 151-9: if the previous folder is the Electron app, its desktop.json gets this version as skippedVersion.
        // Electron then does not offer this version again and removes its folder.
        if (ElectronConfig.IsElectron(previous.Dir))
        {
            try
            {
                ElectronConfig.Skip(version, ElectronConfig.FilePath);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // The roll back goes on if the file cannot be written.
            }
        }
        if (!handOver(previous)) Inform("Could not start the previous version", $"It is in {previous.Dir}.");
    }

    // Shows a dialog with two buttons. Returns true if the user selects the first.
    private static bool Ask(string heading, string text, string yes, string no)
    {
        var accept = new TaskDialogButton(yes);
        var page = new TaskDialogPage
        {
            Caption = "chalk",
            Heading = heading,
            Text = text,
            Icon = TaskDialogIcon.Information,
            Buttons = { accept, new TaskDialogButton(no) },
            DefaultButton = accept,
        };
        return TaskDialog.ShowDialog(page) == accept;
    }

    // Shows a dialog with an OK button.
    private static void Inform(string heading, string text)
    {
        TaskDialog.ShowDialog(new TaskDialogPage
        {
            Caption = "chalk",
            Heading = heading,
            Text = text,
            Icon = TaskDialogIcon.Information,
            Buttons = { TaskDialogButton.OK },
        });
    }

    /// <summary>Stops the timer and disposes the HTTP client.</summary>
    public void Dispose()
    {
        timer.Dispose();
        http.Dispose();
    }
}
