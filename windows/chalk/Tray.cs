// 151-3: the tray icon. The menu follows desktop/src/tray.ts.
namespace Chalk;

/// <summary>The notification-area icon of the app and its menu. It takes its actions as callbacks.</summary>
internal sealed class Tray : IDisposable
{
    private readonly NotifyIcon icon;
    private readonly ContextMenuStrip menu = new();
    private readonly ToolStripSeparator quitSeparator = new();
    private readonly List<ToolStripItem> updateItems = [];

    public Tray(Action show, Action switchServer, Action quit)
    {
        menu.Items.Add("Open chalk", null, (_, _) => show());
        menu.Items.Add("Switch server…", null, (_, _) => switchServer());
        menu.Items.Add(quitSeparator);
        menu.Items.Add("Quit chalk", null, (_, _) => quit());
        icon = new NotifyIcon
        {
            Icon = AppIcon(SystemInformation.SmallIconSize),
            Text = $"chalk {Program.Version}",
            ContextMenuStrip = menu,
            Visible = true,
        };
        // A left click shows the window. A right click opens the menu.
        icon.MouseClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) show();
        };
    }

    /// <summary>Sets the tooltip of the tray icon. NotifyIcon limits the text to 127 characters, so a longer text is cut.</summary>
    public void SetTooltip(string text) => icon.Text = text.Length > 127 ? text[..127] : text;

    /// <summary>Puts the update entries between the separator and Quit chalk, with their own separator, and replaces the previous entries.</summary>
    public void SetUpdateItems(IReadOnlyList<Update.UpdateMenuItem> items, Action<Update.UpdateAction> run)
    {
        foreach (var item in updateItems)
        {
            menu.Items.Remove(item);
            item.Dispose();
        }
        updateItems.Clear();
        if (items.Count == 0) return;
        var at = menu.Items.IndexOf(quitSeparator) + 1;
        foreach (var item in items)
        {
            var action = item.Action;
            var entry = new ToolStripMenuItem(item.Text, null, (_, _) => run(action)) { Enabled = item.Enabled };
            menu.Items.Insert(at++, entry);
            updateItems.Add(entry);
        }
        var separator = new ToolStripSeparator();
        menu.Items.Insert(at, separator);
        updateItems.Add(separator);
    }

    /// <summary>
    /// Returns the embedded chalk.ico at the given size.
    /// The icon comes from the resource because a scaled ExtractAssociatedIcon is blurry.
    /// </summary>
    public static Icon AppIcon(Size size)
    {
        using var stream = typeof(Tray).Assembly.GetManifestResourceStream("Chalk.chalk.ico")!;
        return new Icon(stream, size);
    }

    public void Dispose()
    {
        icon.Visible = false;
        icon.ContextMenuStrip?.Dispose();
        icon.Dispose();
    }
}
