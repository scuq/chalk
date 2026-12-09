// 151-1: the state of the app and the rules that move it between the server screen and the page.
// This file follows ios/Shared/AppModel.swift.
namespace Chalk;

/// <summary>
/// The state of the app: the open server, the saved servers, and the message for the server screen.
/// The model has no window code. It raises Changed after each change, and the shell draws the state.
/// </summary>
internal sealed class AppModel
{
    private readonly ISettingsStore store;
    private readonly Func<Uri, Task<ServerAnswer>> ask;
    // Counts the tries to open a server.
    // ConnectAsync and Open each add one. An answer from the network can arrive late.
    // If the count changed since the try started, the answer belongs to an old try and must not change the state.
    private int attempt;

    /// <summary>Creates the model and loads the saved servers. A test passes its own ask to replace the network probe.</summary>
    public AppModel(ISettingsStore store, Func<Uri, Task<ServerAnswer>>? ask = null)
    {
        this.store = store;
        this.ask = ask ?? ServerProbe.AskAsync;
        Servers = ServerList.Load(store);
        Server = Servers.StartServer;
    }

    /// <summary>Raised after each change of the state.</summary>
    public event Action? Changed;

    /// <summary>The server that the page window shows, or null if the server screen shows.</summary>
    public Uri? Server { get; private set; }
    public ServerList Servers { get; }
    /// <summary>The text that the server screen shows, or null if there is none.</summary>
    public string? Message { get; private set; }
    /// <summary>True while ConnectAsync waits for the probe.</summary>
    public bool Checking { get; private set; }

    /// <summary>Closes the open server, so that the server screen shows.</summary>
    public void ChooseServer()
    {
        Server = null;
        Message = null;
        Changed?.Invoke();
    }

    /// <summary>
    /// Checks the address that the user typed and opens it if it is a chalk server.
    /// Nothing is saved for an address that fails the check. The message then says why.
    /// </summary>
    public async Task ConnectAsync(string input)
    {
        if (Checking) return;
        var url = ServerAddress.Normalize(input);
        if (url is null)
        {
            Message = "That is not a server address chalk can open. Use https://host.";
            Changed?.Invoke();
            return;
        }
        var mine = ++attempt;
        Checking = true;
        Message = null;
        Changed?.Invoke();
        var answer = await ask(url);
        if (mine != attempt) return;
        Checking = false;
        if (answer == ServerAnswer.Chalk)
        {
            Open(url);
        }
        else
        {
            Message = answer.Message(ServerAddress.Label(url));
            Changed?.Invoke();
        }
    }

    /// <summary>
    /// Checks a server that is already open, after the page started to load.
    /// Only the answer NotChalk closes the server. An unreachable, redirected, or unavailable answer is not proof that the address is wrong, so the server stays open.
    /// An answer for a server that is no longer open is ignored.
    /// </summary>
    public async Task VerifyAsync(Uri url)
    {
        var answer = await ask(url);
        if (answer != ServerAnswer.NotChalk || Server != url) return;
        PageRefused(answer);
    }

    /// <summary>Closes the open server because the page refused to load, and shows the message for answer. The server stays in the list.</summary>
    public void PageRefused(ServerAnswer answer)
    {
        Message = answer.Message(Server is null ? "the server" : ServerAddress.Label(Server));
        Server = null;
        Changed?.Invoke();
    }

    /// <summary>Saves url, moves it to the front of the list, and opens it. It does nothing if Normalize rejects url.</summary>
    public void Open(Uri url)
    {
        if (ServerAddress.Normalize(url.AbsoluteUri) is null) return;
        attempt++;
        Checking = false;
        Servers.Remember(url);
        Servers.Save(store);
        Message = null;
        Server = Servers.Servers[0];
        Changed?.Invoke();
    }

    /// <summary>Removes url from the saved servers.</summary>
    public void Forget(Uri url)
    {
        Servers.Forget(url);
        Servers.Save(store);
        Changed?.Invoke();
    }

    /// <summary>The settings store of the app. The page window saves its placement and zoom here.</summary>
    public ISettingsStore Store => store;

    /// <summary>Tells if a close of the window hides it to the tray. It is stored in the settings, and a change raises Changed.</summary>
    public bool CloseToTray
    {
        get => TrayRules.CloseToTray(store.Get(TrayRules.CloseToTrayKey));
        set
        {
            store.Set(TrayRules.CloseToTrayKey, value);
            Changed?.Invoke();
        }
    }

    /// <summary>151-13: the compact title bar option, kept in the settings store. It is off by default.</summary>
    public bool CompactTitleBar
    {
        get => FrameOption.Compact(store.Get(FrameOption.CompactKey));
        set => store.Set(FrameOption.CompactKey, value);
    }

    /// <summary>Closes the open server because the page stopped repeatedly, and shows a message on the server screen.</summary>
    public void PageStopped()
    {
        Message = $"The page of {Server?.Host ?? "the server"} stopped repeatedly. Open the server to try again.";
        Server = null;
        Changed?.Invoke();
    }

    /// <summary>Closes the open server because the first navigation failed, and shows reason on the server screen.</summary>
    public void LoadFailed(string reason)
    {
        Message = $"Could not reach {Server?.Host ?? "the server"} ({reason}).";
        Server = null;
        Changed?.Invoke();
    }
}
