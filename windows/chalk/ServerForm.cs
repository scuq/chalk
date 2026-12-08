// 151-1: the server screen. The texts are the same as in the Mac app (ios/Shared/ServerScreen.swift).
namespace Chalk;

/// <summary>The window where the user types a server address and picks a saved server.</summary>
internal sealed class ServerForm : Form
{
    private readonly AppModel model;
    private readonly Label prompt = new() { AutoSize = true };
    private readonly TextBox address = new() { PlaceholderText = "chat.example.org", Dock = DockStyle.Fill };
    private readonly Button connect = new() { AutoSize = true, Text = "connect" };
    private readonly Label message = new() { AutoSize = true, ForeColor = Color.Firebrick, MaximumSize = new Size(420, 0) };
    private readonly Label listTitle = new() { AutoSize = true, Text = "servers" };
    // The label is the label of the Electron picker page.
    private readonly CheckBox closeToTray = new()
    {
        AutoSize = true,
        Text = "keep chalk running in the tray when the window is closed",
        Margin = new Padding(0, 12, 0, 0),
    };
    private readonly FlowLayoutPanel list = new()
    {
        FlowDirection = FlowDirection.TopDown,
        WrapContents = false,
        AutoScroll = true,
        Dock = DockStyle.Fill,
    };

    public ServerForm(AppModel model)
    {
        this.model = model;
        AutoScaleDimensions = new SizeF(96f, 96f);
        AutoScaleMode = AutoScaleMode.Dpi;
        Text = "chalk";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(460, 440);
        MinimumSize = new Size(360, 320);
        Font = new Font("Segoe UI", 10f);
        AcceptButton = connect;

        var title = new Label { AutoSize = true, Text = "chalk", Font = new Font("Segoe UI", 20f, FontStyle.Bold) };
        var row = new TableLayoutPanel { ColumnCount = 2, Dock = DockStyle.Top, AutoSize = true };
        row.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        row.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        row.Controls.Add(address, 0, 0);
        row.Controls.Add(connect, 1, 0);

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            Padding = new Padding(20),
            ColumnCount = 1,
            RowCount = 7,
        };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(title, 0, 0);
        layout.Controls.Add(prompt, 0, 1);
        layout.Controls.Add(row, 0, 2);
        layout.Controls.Add(message, 0, 3);
        layout.Controls.Add(listTitle, 0, 4);
        layout.Controls.Add(list, 0, 5);
        layout.Controls.Add(closeToTray, 0, 6);
        Controls.Add(layout);

        connect.Click += async (_, _) => await model.ConnectAsync(address.Text);
        // Render sets the box from the model. Write only a real change, so that Render does not write back.
        closeToTray.CheckedChanged += (_, _) =>
        {
            if (closeToTray.Checked != model.CloseToTray) model.CloseToTray = closeToTray.Checked;
        };
    }

    /// <summary>Draws the state of the model: the prompt, the message, and the list of servers.</summary>
    public void Render()
    {
        prompt.Text = model.Servers.Servers.Count == 0 ? "server address" : "add a server";
        connect.Text = model.Checking ? "checking…" : "connect";
        connect.Enabled = !model.Checking;
        address.Enabled = !model.Checking;
        message.Text = model.Message ?? "";
        message.Visible = model.Message is not null;
        listTitle.Visible = model.Servers.Servers.Count > 0;
        closeToTray.Checked = model.CloseToTray;

        list.SuspendLayout();
        list.Controls.Clear();
        foreach (var url in model.Servers.Servers)
        {
            list.Controls.Add(Entry(url));
        }
        list.ResumeLayout();
    }

    /// <summary>Builds one row of the list, with a link that opens the server and a button that forgets it.</summary>
    private Control Entry(Uri url)
    {
        var label = ServerAddress.Label(url);
        var open = new LinkLabel { AutoSize = true, Text = label, Margin = new Padding(0, 6, 12, 6) };
        open.LinkClicked += (_, _) => model.Open(url);
        var forget = new Button
        {
            Text = "×",
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            MinimumSize = new Size(28, 0),
            AccessibleName = $"Forget {label}",
        };
        forget.Click += (_, _) => model.Forget(url);
        var entry = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = Padding.Empty };
        entry.Controls.Add(open);
        entry.Controls.Add(forget);
        return entry;
    }
}
