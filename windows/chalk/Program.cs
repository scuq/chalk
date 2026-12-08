// 151-1: the entry point. It checks for the WebView2 runtime and starts the shell.
// 151-3: it first claims the single instance.
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;

namespace Chalk;

/// <summary>Holds the entry point and the version of the app.</summary>
internal static class Program
{
    /// <summary>The page where the user downloads the WebView2 runtime.</summary>
    public const string RuntimeDownload = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        // Claim first. A second start signals the running app and exits before it does anything else.
        using var instance = SingleInstance.Claim();
        if (instance is null)
        {
            SingleInstance.SignalRunning();
            return;
        }
        // 151-5: set the app user model ID before any window, so that the windows and the toasts use it.
        AppIdentity.Claim();
        if (!RuntimePresent())
        {
            var choice = MessageBox.Show(
                "chalk needs the Microsoft Edge WebView2 Runtime, and this computer does not have it.\n\n" +
                "Open the download page?",
                "chalk", MessageBoxButtons.YesNo, MessageBoxIcon.Error);
            if (choice == DialogResult.Yes)
            {
                Process.Start(new ProcessStartInfo(RuntimeDownload) { UseShellExecute = true });
            }
            return;
        }
        var store = new JsonSettingsStore(AppPaths.Settings);
        // 151-9: import the servers of the Electron app once, before the model loads, so one imported server opens at start.
        Update.ElectronConfig.ImportServers(store, Update.ElectronConfig.FilePath);
        var model = new AppModel(store);
        Application.Run(new ShellContext(model, instance));
    }

    /// <summary>
    /// The version of the app, from the assembly, without the build metadata after the plus sign.
    /// The value is 0.0.0-dev if the assembly has no version.
    /// </summary>
    public static string Version { get; } =
        typeof(Program).Assembly
            .GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
            .OfType<System.Reflection.AssemblyInformationalVersionAttribute>()
            .FirstOrDefault()?.InformationalVersion.Split('+')[0] ?? "0.0.0-dev";

    /// <summary>Reports whether the WebView2 runtime is installed.</summary>
    private static bool RuntimePresent()
    {
        try
        {
            return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString());
        }
        catch (WebView2RuntimeNotFoundException)
        {
            return false;
        }
    }
}
