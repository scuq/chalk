using System.Text;
using System.Text.Json;

namespace Chalk.Tests;

internal sealed class ServerScreenTests
{
    private const string Page = "https://shell.chalk.invalid/";

    [Test]
    public void ServesTheThreeFilesOnly()
    {
        var index = ServerScreenBridge.Resource(Page);
        Check.True(index is not null);
        Check.True(index!.Value.ContentType.StartsWith("text/html", StringComparison.Ordinal));
        Check.True(Encoding.UTF8.GetString(index.Value.Body).Contains("server.js"));
        Check.True(ServerScreenBridge.Resource(Page + "server.css")!.Value.ContentType.StartsWith("text/css", StringComparison.Ordinal));
        Check.True(ServerScreenBridge.Resource(Page + "server.js")!.Value.ContentType.StartsWith("text/javascript", StringComparison.Ordinal));
        Check.True(ServerScreenBridge.Resource(Page + "secret.txt") is null);
        Check.True(ServerScreenBridge.Resource("https://evil.example/server.js") is null);
        Check.True(ServerScreenBridge.Resource("http://shell.chalk.invalid/") is null);
    }

    [Test]
    public void ParsesTheCommands()
    {
        Check.Equal<ScreenCommand?>(new ScreenCommand.Ready(), ServerScreenBridge.Parse("""{"op":"ready"}""", Page));
        Check.Equal<ScreenCommand?>(new ScreenCommand.Connect("chat.example.org"), ServerScreenBridge.Parse("""{"op":"connect","address":"chat.example.org"}""", Page));
        Check.Equal<ScreenCommand?>(new ScreenCommand.Open(new Uri("https://chat.example.org/")), ServerScreenBridge.Parse("""{"op":"open","url":"https://chat.example.org/"}""", Page));
        Check.Equal<ScreenCommand?>(new ScreenCommand.Forget(new Uri("https://chat.example.org/")), ServerScreenBridge.Parse("""{"op":"forget","url":"https://chat.example.org/"}""", Page));
        Check.Equal<ScreenCommand?>(new ScreenCommand.CloseToTray(false), ServerScreenBridge.Parse("""{"op":"closeToTray","on":false}""", Page));
    }

    [Test]
    public void RefusesBadMessages()
    {
        Check.True(ServerScreenBridge.Parse("""{"op":"ready"}""", "https://chat.example.org/") is null);
        Check.True(ServerScreenBridge.Parse("""{"op":"ready"}""", "https://shell.chalk.invalid.evil.example/") is null);
        Check.True(ServerScreenBridge.Parse("not json", Page) is null);
        Check.True(ServerScreenBridge.Parse("""["ready"]""", Page) is null);
        Check.True(ServerScreenBridge.Parse("""{"op":"connect"}""", Page) is null);
        Check.True(ServerScreenBridge.Parse("""{"op":"open","url":"no url"}""", Page) is null);
        Check.True(ServerScreenBridge.Parse("""{"op":"closeToTray","on":"yes"}""", Page) is null);
        Check.True(ServerScreenBridge.Parse("""{"op":"delete"}""", Page) is null);
    }

    [Test]
    public void StateCarriesTheModel()
    {
        var store = new MemorySettings();
        var model = new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk));
        model.Open(new Uri("https://chat.example.org/"));
        model.ChooseServer();
        var state = JsonDocument.Parse(ServerScreenBridge.StateJson(model, "1.2.3")).RootElement.GetProperty("state");
        Check.Equal("https://chat.example.org/", state.GetProperty("servers")[0].GetProperty("url").GetString());
        Check.Equal("chat.example.org", state.GetProperty("servers")[0].GetProperty("label").GetString());
        Check.Equal(JsonValueKind.Null, state.GetProperty("message").ValueKind);
        Check.Equal(false, state.GetProperty("checking").GetBoolean());
        Check.Equal(true, state.GetProperty("closeToTray").GetBoolean());
        Check.Equal("1.2.3", state.GetProperty("version").GetString());
    }
}
