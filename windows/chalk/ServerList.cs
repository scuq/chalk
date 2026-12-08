// 151-1: the list of saved servers. This file follows ios/Shared/ServerList.swift.
using System.Text.Json.Nodes;

namespace Chalk;

/// <summary>
/// The saved servers, most recent first.
/// The list holds at most MaxCount entries, and each entry is a normalized origin.
/// </summary>
internal sealed class ServerList
{
    /// <summary>The largest number of servers in the list.</summary>
    public const int MaxCount = 20;
    /// <summary>The key of the list in the settings store.</summary>
    public const string ListKey = "servers";

    private readonly List<Uri> servers = [];

    /// <summary>Creates a list. The entries of initial are in display order, most recent first.</summary>
    public ServerList(IEnumerable<Uri>? initial = null)
    {
        if (initial is null) return;
        foreach (var url in initial.Reverse()) Remember(url);
    }

    /// <summary>The saved servers, most recent first.</summary>
    public IReadOnlyList<Uri> Servers => servers;

    /// <summary>The server to open at start with no server screen: the server opened last, as in the Electron app. It is null if the list is empty.</summary>
    public Uri? StartServer => servers.Count > 0 ? servers[0] : null;

    /// <summary>
    /// Puts url first in the list.
    /// It does nothing if Normalize rejects url. It removes an older entry for the same server, and it drops the oldest entries past MaxCount.
    /// </summary>
    public void Remember(Uri url)
    {
        var normal = ServerAddress.Normalize(url.AbsoluteUri);
        if (normal is null) return;
        servers.Remove(normal);
        servers.Insert(0, normal);
        if (servers.Count > MaxCount) servers.RemoveRange(MaxCount, servers.Count - MaxCount);
    }

    /// <summary>Removes url from the list.</summary>
    public void Forget(Uri url) => servers.Remove(url);

    /// <summary>Reads the list from store and skips every entry that is not an address.</summary>
    public static ServerList Load(ISettingsStore store)
    {
        var list = new ServerList();
        if (store.Get(ListKey) is JsonArray stored)
        {
            foreach (var node in stored.Reverse())
            {
                if (node?.GetValueKind() == System.Text.Json.JsonValueKind.String
                    && Uri.TryCreate(node.GetValue<string>(), UriKind.Absolute, out var url))
                {
                    list.Remember(url);
                }
            }
        }
        return list;
    }

    /// <summary>Writes the list to store.</summary>
    public void Save(ISettingsStore store)
    {
        var array = new JsonArray();
        foreach (var url in servers) array.Add(url.AbsoluteUri);
        store.Set(ListKey, array);
    }
}
