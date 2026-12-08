// 151-1: the entry point. It checks for the WebView2 runtime and starts the shell.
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
        var model = new AppModel(new JsonSettingsStore(AppPaths.Settings));
        Application.Run(new ShellContext(model));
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
