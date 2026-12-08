// 151-1: the shell. It shows the server screen or the page window, as the model says.
namespace Chalk;

/// <summary>
/// Owns the windows of the app and shows the server screen or the page window as AppModel says.
/// The app exits when the user closes the last window.
/// </summary>
internal sealed class ShellContext : ApplicationContext
{
    private readonly AppModel model;
    private ServerForm? serverForm;
    private MainForm? mainForm;
    // True while Render swaps windows.
    // A form that Render closes must not count as a close by the user, because that would exit the app.
    private bool switching;

    public ShellContext(AppModel model)
    {
        this.model = model;
        model.Changed += Render;
        Render();
    }

    /// <summary>Shows the window that matches the model. A page window stays open if its server did not change.</summary>
    private void Render()
    {
        switching = true;
        try
        {
            if (model.Server is Uri server)
            {
                CloseServerForm();
                if (mainForm is null || mainForm.Server != server)
                {
                    CloseMainForm();
                    mainForm = new MainForm(model, server);
                    mainForm.FormClosed += (_, _) => Closed(mainForm);
                    mainForm.Show();
                }
            }
            else
            {
                CloseMainForm();
                if (serverForm is null)
                {
                    serverForm = new ServerForm(model);
                    serverForm.FormClosed += (_, _) => Closed(serverForm);
                    serverForm.Show();
                }
                serverForm.Render();
            }
        }
        finally
        {
            switching = false;
        }
    }

    /// <summary>Forgets a closed window. It exits the app if the user closed the last window.</summary>
    private void Closed(Form form)
    {
        if (form == mainForm) mainForm = null;
        if (form == serverForm) serverForm = null;
        if (!switching && mainForm is null && serverForm is null) ExitThread();
    }

    private void CloseServerForm()
    {
        var form = serverForm;
        serverForm = null;
        form?.Close();
    }

    private void CloseMainForm()
    {
        var form = mainForm;
        mainForm = null;
        form?.Close();
    }
}
