using System.Drawing;
using System.Text.Json.Nodes;

namespace Chalk.Tests;

internal sealed class TrayTests
{
    [Test]
    public void CloseToTrayDefaultsOn()
    {
        Check.True(TrayRules.CloseToTray(null));
        Check.True(TrayRules.CloseToTray(JsonValue.Create("no")));
        Check.True(TrayRules.CloseToTray(new JsonObject()));
        Check.True(TrayRules.CloseToTray(JsonValue.Create(true)));
        Check.True(!TrayRules.CloseToTray(JsonValue.Create(false)));
    }

    [Test]
    public void CloseToTraySurvivesTheStore()
    {
        var store = new MemorySettings();
        var model = new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk));
        Check.True(model.CloseToTray);
        model.CloseToTray = false;
        Check.True(!new AppModel(store, _ => Task.FromResult(ServerAnswer.Chalk)).CloseToTray);
    }

    [Test]
    public void OnlyAUserCloseHides()
    {
        Check.Equal(CloseAction.Hide, TrayRules.OnClose(CloseReason.UserClosing, quitting: false, closeToTray: true));
        Check.Equal(CloseAction.Close, TrayRules.OnClose(CloseReason.UserClosing, quitting: true, closeToTray: true));
        Check.Equal(CloseAction.Close, TrayRules.OnClose(CloseReason.UserClosing, quitting: false, closeToTray: false));
        Check.Equal(CloseAction.Close, TrayRules.OnClose(CloseReason.WindowsShutDown, quitting: false, closeToTray: true));
        Check.Equal(CloseAction.Close, TrayRules.OnClose(CloseReason.TaskManagerClosing, quitting: false, closeToTray: true));
        Check.Equal(CloseAction.Close, TrayRules.OnClose(CloseReason.ApplicationExitCall, quitting: false, closeToTray: true));
    }

    [Test]
    public void PipeIsPerSession()
    {
        Check.Equal("org.chalk.desktop.1", SingleInstance.PipeName(1));
        Check.True(SingleInstance.PipeName(1) != SingleInstance.PipeName(2));
        Check.True(SingleInstance.MutexName.StartsWith(@"Local\", StringComparison.Ordinal));
    }

    [Test]
    public void TheTrayIconHasTheSmallSize()
    {
        using var icon = Tray.AppIcon(new Size(16, 16));
        Check.Equal(16, icon.Width);
    }
}
