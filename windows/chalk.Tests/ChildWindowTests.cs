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

internal sealed class FrameTests
{
    private static readonly Size Client = new(400, 300);

    private static FrameHit Hit(int x, int y) => FrameRules.Hit(new Point(x, y), Client, 4, 12, 14);

    [Test]
    public void TheTopEdgeResizes()
    {
        Check.Equal(FrameHit.Top, Hit(200, 0));
        Check.Equal(FrameHit.Top, Hit(200, 3));
    }

    [Test]
    public void TheTopCornersHaveALargerGrip()
    {
        Check.Equal(FrameHit.TopLeft, Hit(10, 1));
        Check.Equal(FrameHit.TopRight, Hit(390, 2));
    }

    [Test]
    public void TheTopStripMovesAndTheRestIsThePage()
    {
        Check.Equal(FrameHit.Caption, Hit(200, 8));
        Check.Equal(FrameHit.Caption, Hit(2, 8));
        Check.Equal(FrameHit.Client, Hit(200, 12));
        Check.Equal(FrameHit.Client, Hit(0, 150));
        Check.Equal(FrameHit.Client, Hit(399, 299));
    }

    [Test]
    public void CloseShowsOnlyInTheTopRightZone()
    {
        Check.True(FrameRules.InCloseZone(new Point(390, 10), Client, 72));
        Check.True(!FrameRules.InCloseZone(new Point(300, 10), Client, 72));
        Check.True(!FrameRules.InCloseZone(new Point(390, 100), Client, 72));
        Check.True(!FrameRules.InCloseZone(new Point(390, -5), Client, 72));
    }
}

internal sealed class FrameColorTests
{
    [Test]
    public void ComputedColorsAreRead()
    {
        var c = FrameColors.Parse("""["rgb(20, 58, 37)","rgb(10, 17, 11)","rgb(140, 255, 168)"]""");
        Check.Equal(Color.FromArgb(20, 58, 37), c.Edge);
        Check.Equal(Color.FromArgb(10, 17, 11), c.Button);
        Check.Equal(Color.FromArgb(140, 255, 168), c.Text);
        Check.Equal(Color.FromArgb(1, 2, 3), FrameColors.Parse("""["rgba(1, 2, 3, 1)","rgb(1,2,3)","rgb(1, 2, 3)"]""").Edge);
    }

    [Test]
    public void AnythingElseKeepsTheDefault()
    {
        Check.Equal(FrameColors.Default, FrameColors.Parse(null));
        Check.Equal(FrameColors.Default, FrameColors.Parse("null"));
        Check.Equal(FrameColors.Default, FrameColors.Parse("""["rgb(1, 2, 3)","rgb(1, 2, 3)"]"""));
        Check.Equal(FrameColors.Default, FrameColors.Parse("""["rgba(1, 2, 3, 0.5)","rgb(1, 2, 3)","rgb(1, 2, 3)"]"""));
        Check.Equal(FrameColors.Default, FrameColors.Parse("""["rgb(300, 2, 3)","rgb(1, 2, 3)","rgb(1, 2, 3)"]"""));
        Check.Equal(FrameColors.Default, FrameColors.Parse("""["#143a25","rgb(1, 2, 3)","rgb(1, 2, 3)"]"""));
        Check.Equal(FrameColors.Default, FrameColors.Parse("not json"));
    }
}
