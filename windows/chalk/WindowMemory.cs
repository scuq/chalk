using System.Drawing;
using System.Text.Json.Nodes;

// 151-2: the saved window position, size, and zoom. The settings file holds them under the keys "window" and "zoom".
namespace Chalk;

/// <summary>The bounds of the window and whether it is maximized.</summary>
internal readonly record struct WindowPlacement(Rectangle Bounds, bool Maximized)
{
    /// <summary>The settings key of the placement.</summary>
    public const string Key = "window";

    /// <summary>The settings key of the zoom factor.</summary>
    public const string ZoomKey = "zoom";

    /// <summary>The width in pixels that must lie on a working area for a restore.</summary>
    public const int MinVisibleWidth = 120;

    /// <summary>The height in pixels that must lie on a working area for a restore.</summary>
    public const int MinVisibleHeight = 60;

    /// <summary>Returns the placement as the JSON object that the settings file holds.</summary>
    public JsonObject ToJson() => new()
    {
        ["x"] = Bounds.X,
        ["y"] = Bounds.Y,
        ["width"] = Bounds.Width,
        ["height"] = Bounds.Height,
        ["maximized"] = Maximized,
    };

    /// <summary>Returns the placement in node, or null if node is not an object with four integers and a positive size.</summary>
    public static WindowPlacement? FromJson(JsonNode? node)
    {
        if (node is not JsonObject o) return null;
        try
        {
            var bounds = new Rectangle(
                o["x"]!.GetValue<int>(), o["y"]!.GetValue<int>(),
                o["width"]!.GetValue<int>(), o["height"]!.GetValue<int>());
            if (bounds.Width <= 0 || bounds.Height <= 0) return null;
            return new WindowPlacement(bounds, o["maximized"]?.GetValue<bool>() ?? false);
        }
        catch (Exception e) when (e is NullReferenceException or InvalidOperationException or FormatException)
        {
            return null;
        }
    }

    /// <summary>
    /// Returns saved, grown to at least minimum, or null if the window must use the default position.
    /// The result is null if saved is null.
    /// It is also null if less than 120 pixels by 60 pixels of the grown bounds lie on every working area.
    /// A saved window that a removed screen left out of view then gets the default position and not an invisible one.
    /// </summary>
    public static WindowPlacement? Restore(WindowPlacement? saved, IEnumerable<Rectangle> workingAreas, Size minimum)
    {
        if (saved is not WindowPlacement p) return null;
        var bounds = new Rectangle(p.Bounds.Location,
            new Size(Math.Max(p.Bounds.Width, minimum.Width), Math.Max(p.Bounds.Height, minimum.Height)));
        foreach (var area in workingAreas)
        {
            var visible = Rectangle.Intersect(area, bounds);
            if (visible.Width >= MinVisibleWidth && visible.Height >= MinVisibleHeight)
            {
                return p with { Bounds = bounds };
            }
        }
        return null;
    }

    /// <summary>Returns the zoom factor in node, or null if node is not a number from 0.25 to 5.</summary>
    public static double? Zoom(JsonNode? node)
    {
        try
        {
            var value = node?.GetValue<double>();
            return value is >= 0.25 and <= 5.0 ? value : null;
        }
        catch (Exception e) when (e is InvalidOperationException or FormatException)
        {
            return null;
        }
    }
}
