using System.Drawing;

namespace Chalk.Tests;

internal sealed class ChildWindowTests
{
    private static readonly Rectangle[] Screens = [new(0, 0, 1920, 1040), new(1920, 0, 1280, 984)];

    [Test]
    public void SizeComesFromTheFeaturesAndIsClamped()
    {
        Check.Equal(new Size(400, 300), ChildWindowRules.ContentSize(true, 400, 300));
        Check.Equal(new Size(100, 8192), ChildWindowRules.ContentSize(true, 20, 90000));
    }

    [Test]
    public void NoSizeGivesTheDefault()
    {
        Check.Equal(ChildWindowRules.DefaultSize, ChildWindowRules.ContentSize(false, 400, 300));
        Check.Equal(ChildWindowRules.DefaultSize, ChildWindowRules.ContentSize(true, 0, 300));
    }

    [Test]
    public void PositionMustBeOnAScreen()
    {
        var size = new Size(400, 300);
        Check.Equal<Point?>(new Point(100, 100), ChildWindowRules.Position(true, 100, 100, size, Screens));
        Check.Equal<Point?>(new Point(2000, 50), ChildWindowRules.Position(true, 2000, 50, size, Screens));
        Check.Equal<Point?>(null, ChildWindowRules.Position(true, 5000, 50, size, Screens));
        Check.Equal<Point?>(null, ChildWindowRules.Position(false, 100, 100, size, Screens));
    }

    [Test]
    public void DocumentPipIsSwitchedOffOnce()
    {
        Check.Equal(BrowserArguments.NoDocumentPip, BrowserArguments.Join(null));
        Check.Equal("--remote-debugging-port=9222 " + BrowserArguments.NoDocumentPip, BrowserArguments.Join(" --remote-debugging-port=9222 "));
        var once = BrowserArguments.Join("--x");
        Check.Equal(once, BrowserArguments.Join(once));
    }
}
